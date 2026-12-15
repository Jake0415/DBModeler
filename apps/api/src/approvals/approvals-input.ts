import { APPR_BOXES, APPR_COMMENT_MAX, APPR_DOC_TYPES, APPR_REASON_MAX, ERRORS, apprCommentText, APPR_STEPS, DICT_ITEM_OPS, DICT_KINDS, checkApprovalClassItem, type ApprAct, type ApprBox, type ApprItemKind, type DictItemOp, type DictKind, type DocType, type LineStep, type Step } from '@neodb/domain';
import { OPS_GOAL_FIELDS, parseOpsGoal, type OpsGoal } from '@neodb/domain';
import { AppError, fail } from '../common/errors.js';
import type { CandLink } from '../candidates/candidate-links.js';
import { normalizeSecurityAfter, pickAfter } from './apply.sql.js';
import { classFields } from './class-items.js';

/**
 * approvals 요청 해석(T-P2-202) — 계약 조각 스키마(ApprovalCreate · DictRequestItem · ApprovalActBody · ApprovalRejectBody ·
 * ApprovalRejectItemsBody · ApprovalWithdrawBody · ApprovalPolicyUpdate)와 목록 질의대로.
 * 오류: 필수 칸 400 VALIDATION_REQUIRED_INPUT/SELECT · 형식 400 VALIDATION_FORMAT · 모양이 틀린 본문 400 VALIDATION_MALFORMED(모두 field).
 * 사유는 앞뒤 공백을 뺀 1 ~ 1,000자(공백만 = 빈 사유 400 VALIDATION_REQUIRED_INPUT · field why). 결재 행위의 사유 필수 여부는 전이표(apprTransition)가 정한다.
 */
const LABEL: Record<string, string> = {
  type: '문서 종류', basket: '바구니', title: '제목', why: '사유', cc: '참조자', items: '항목', candLinks: '후보 연결', step: '단계', finalDict: '사전 신청 최종 승인', selfAppr: '자기 승인',
  key: '항목 키', kind: '항목 종류', op: '신청 동작', itemId: '항목 ID', itemVer: '항목 버전', name: '이름', abbr: '영문약어', dom: '도메인', parts: '구성 단어',
  dupReason: '중복 허용 사유', after: '신청 값', exclude: '제외 항목', 'If-Match': 'If-Match', 'Idempotency-Key': 'Idempotency-Key', box: '결재함', cursor: '커서', limit: '건수',
};
const label = (f: string) => LABEL[f.replace(/^items\[\d+\]\./, '')] ?? f;
export const malformed = (field?: string) => fail('VALIDATION_MALFORMED', undefined, field ? { field } : {});
export const required = (field: string) => fail('VALIDATION_REQUIRED_INPUT', { label: label(field) }, { field });
export const requiredSelect = (field: string) => fail('VALIDATION_REQUIRED_SELECT', { label: label(field) }, { field });
export const badFormat = (field: string, reason?: string) => fail('VALIDATION_FORMAT', { label: label(field) }, { field, ...(reason ? { detail: { reason } } : {}) });

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
function body(v: unknown, allowed: readonly string[], prefix = ''): Obj {
  if (!isObj(v)) throw malformed(prefix ? prefix.replace(/\.$/, '') : undefined);
  for (const k of Object.keys(v)) if (!allowed.includes(k)) throw malformed(`${prefix}${k}`);
  return v;
}
/** 글자 칸 — 없으면 undefined, 글자가 아니면 400 형식, 앞뒤 공백 정리 · NUL 거부 · 상한 */
function str(o: Obj, k: string, max: number, field = k): string | undefined {
  const v = o[k];
  if (v === undefined) return undefined;
  if (typeof v !== 'string' || v.includes('\u0000')) throw badFormat(field);
  const t = v.trim();
  if (t.length > max) throw badFormat(field, `${max}자까지`);
  return t;
}
function need(o: Obj, k: string, max: number, field = k): string {
  const v = str(o, k, max, field);
  if (!v) throw required(field);
  return v;
}
function strList(o: Obj, k: string, maxItems: number, field = k): string[] | undefined {
  const v = o[k];
  if (v === undefined) return undefined;
  if (!Array.isArray(v) || v.length > maxItems || v.some((x) => typeof x !== 'string' || !x.trim() || x.length > 200 || x.includes('\u0000'))) throw badFormat(field);
  return [...new Set((v as string[]).map((x) => x.trim()))];
}
function bool(o: Obj, k: string): boolean {
  const v = o[k];
  if (v === undefined) throw requiredSelect(k);
  if (typeof v !== 'boolean') throw badFormat(k);
  return v;
}
function step(o: Obj): LineStep | undefined {
  const v = o.step;
  if (v === undefined) return undefined;
  if (v !== 'da' && v !== 'biz' && v !== 'final') throw badFormat('step');
  return v;
}

/** 사유 — 앞뒤 공백 제외 1 ~ 1,000자(공백만이면 빈 사유) */
export const reasonOf = (o: Obj, k = 'why'): string => need(o, k, APPR_REASON_MAX);

/* ---------- 신청 ---------- */

export interface DictRequestItemInput {
  key: string; kind: ApprItemKind; op: DictItemOp; itemId?: string; itemVer?: number; name: string; abbr: string;
  dom?: string; parts?: string[]; dupReason?: string; after?: Record<string, unknown>;
  /** 분류 사용 중지의 사유(doc_items.why) */
  why?: string;
}
export interface ApprovalCreateInput { type: 'dict'; basket: string; title: string; why: string; cc: string[]; items: DictRequestItemInput[]; area: string | null; /** 신청으로 전환하는 후보(T-P3-202a · D-109) — 없으면 빈 목록과 같다 */ candLinks?: CandLink[] }

const AREA_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ITEM_KEYS = ['key', 'kind', 'op', 'itemId', 'itemVer', 'name', 'abbr', 'dom', 'parts', 'dupReason', 'after'] as const;

/** 분류 신청 한 줄(@neodb/domain ApprovalClassItem + 문서 안 항목 키 key — 없으면 차례로 붙인다). 업무 판정은 신청 트랜잭션의 classProblems */
function parseClassItem(v: Obj, i: number): DictRequestItemInput {
  const p = `items[${i}].`;
  const { key: _key, ...item } = v;
  const key = v.key === undefined ? `class-${i + 1}` : need(v, 'key', 64, `${p}key`);
  const c = checkApprovalClassItem(item);
  if (!c.ok) throw badFormat(`${p}${c.field}`);
  if (JSON.stringify(item).includes('\\u0000')) throw badFormat(`${p}name`);
  const x = c.value;
  return {
    key, kind: 'class', op: x.op, name: x.name.trim(), abbr: '',
    ...(x.op !== 'add' ? { itemId: x.id.trim(), itemVer: x.ver } : {}), ...(x.op === 'retire' ? { why: x.why.trim() } : { after: classFields(x.after as Record<string, unknown>) }),
  };
}

function parseItem(v: unknown, i: number): DictRequestItemInput {
  const p = `items[${i}].`;
  if (isObj(v) && v.kind === 'class') return parseClassItem(v, i);
  const o = body(v, ITEM_KEYS, p);
  const key = need(o, 'key', 64, `${p}key`);
  if (o.kind === undefined || o.kind === '') throw requiredSelect(`${p}kind`);
  if (typeof o.kind !== 'string' || !(DICT_KINDS as readonly string[]).includes(o.kind)) throw badFormat(`${p}kind`);
  if (o.op === undefined || o.op === '') throw requiredSelect(`${p}op`);
  if (typeof o.op !== 'string' || !(DICT_ITEM_OPS as readonly string[]).includes(o.op)) throw badFormat(`${p}op`);
  const op = o.op as DictItemOp;
  const out: DictRequestItemInput = { key, kind: o.kind as DictKind, op, name: need(o, 'name', 200, `${p}name`), abbr: str(o, 'abbr', 200, `${p}abbr`) ?? '' };
  if (op === 'add') {
    if (o.itemId !== undefined || o.itemVer !== undefined) throw badFormat(o.itemId !== undefined ? `${p}itemId` : `${p}itemVer`, '추가 항목에는 항목 ID · 버전이 없습니다');
  } else {
    out.itemId = need(o, 'itemId', 64, `${p}itemId`);
    if (o.itemVer === undefined) throw required(`${p}itemVer`);
    if (!Number.isInteger(o.itemVer) || (o.itemVer as number) < 1) throw badFormat(`${p}itemVer`);
    out.itemVer = o.itemVer as number;
  }
  const dom = str(o, 'dom', 200, `${p}dom`);
  if (dom) out.dom = dom;
  const parts = strList(o, 'parts', 30, `${p}parts`);
  if (parts) out.parts = parts;
  const dupReason = str(o, 'dupReason', APPR_REASON_MAX, `${p}dupReason`);
  if (dupReason) out.dupReason = dupReason;
  if (o.after !== undefined) {
    if (!isObj(o.after)) throw badFormat(`${p}after`);
    out.after = o.after;
  }
  return out;
}

export function parseApprovalCreate(v: unknown): ApprovalCreateInput {
  const o = body(v, ['type', 'basket', 'title', 'why', 'cc', 'items', 'area', 'candLinks']);
  if (o.type === undefined || o.type === '') throw requiredSelect('type');
  // 이 operation은 사전만(모델 확정 문서는 modeling — T-P2-601)
  if (o.type !== 'dict') throw badFormat('type', '사전 신청(dict)만 받습니다');
  const basket = need(o, 'basket', 128);
  const title = need(o, 'title', 200);
  const why = reasonOf(o);
  const cc = strList(o, 'cc', 20) ?? [];
  if (o.items === undefined) throw requiredSelect('items');
  if (!Array.isArray(o.items)) throw badFormat('items');
  if (!o.items.length) throw requiredSelect('items');
  if (o.items.length > 1000) throw badFormat('items', '1,000건까지');
  const items = o.items.map(parseItem);
  const seen = new Set<string>();
  items.forEach((it, i) => {
    if (seen.has(it.key)) throw badFormat(`items[${i}].key`, '같은 항목 키가 두 번 있습니다');
    seen.add(it.key);
  });
  // D-039 — after 형식(반영 때 사전 칸에 넣을 수 있는가 — apply.sql pickAfter와 같은 판정)을 신청 때 막는다(마지막 승인 반영에서야 실패하지 않게)
  items.forEach((it, i) => {
    const bad = it.kind === 'class' ? undefined : pickAfter(it.kind, it.after).problems[0];
    if (bad) throw new AppError(400, 'VALIDATION_FORMAT', `신청 값 형식이 맞지 않습니다 — ${bad}`, `items[${i}].after.${bad}`);
    // T-P3-804 — 도메인 보안 값: 새 칸(구분)을 옛 칸과 함께 남긴다(결재 화면의 전후 · 반영이 같은 값)
    if (it.kind !== 'class' && it.after) it.after = normalizeSecurityAfter(it.kind, it.after, it.op);
  });
  // 업무 영역(F-729 · BH-approvals-163) — 선택 칸. 형식이 틀리면 범위 밖 · 없는 영역과 같은 400 VALIDATION_FORMAT(field area)
  if (o.area !== undefined && (typeof o.area !== 'string' || !AREA_UUID_RE.test(o.area))) throw badFormat('area');
  const area = typeof o.area === 'string' ? o.area.toLowerCase() : null;
  return { type: 'dict', basket, title, why, cc, items, area, candLinks: parseCandLinks(o.candLinks, seen) };
}

/** 후보 연결(조각 candidates ApprovalCreateCandFields) — 100건까지 · 후보마다 한 번 · 이 신청의 항목 키만. 틀리면 400 VALIDATION_FORMAT(field candLinks) */
function parseCandLinks(v: unknown, itemKeys: ReadonlySet<string>): CandLink[] {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > 100) throw badFormat('candLinks');
  const links = v.map((x): CandLink => {
    if (!isObj(x) || Object.keys(x).some((k) => k !== 'candId' && k !== 'itemKey') || typeof x.candId !== 'string' || !AREA_UUID_RE.test(x.candId) || typeof x.itemKey !== 'string') throw badFormat('candLinks');
    const itemKey = x.itemKey.trim();
    if (!itemKeys.has(itemKey)) throw badFormat('candLinks');
    return { candId: x.candId.toLowerCase(), itemKey };
  });
  if (new Set(links.map((l) => l.candId)).size !== links.length) throw badFormat('candLinks');
  return links;
}

/* ---------- 결재 행위 ---------- */

/** opId = 처리 id(선택 · TP3004-R1-02 — 반려 표시 + 승인을 한 번의 처리로 할 때 두 요청에 같은 UUID. 이력 op_id로 남긴다 · 소문자) */
export interface ApprActBodyInput { step?: LineStep; why?: string; items?: string[]; opId?: string }

/**
 * 행위별 본문 — 모양(모르는 칸 · 형식 · 길이)만 여기서 본다. 사유 필수 · 항목 필수는 판정 순서(rev → 끝남 → 단계 → 전이표 → 행위자 → 사유 → 항목)를 지키려고
 * 전이표(apprTransition — REASON_REQUIRED · ITEMS_REQUIRED)가 판정한다. 공백만인 사유는 빈 사유('')로 넘긴다.
 */
export function parseActBody(act: Exclude<ApprAct, 'recheck_fail'>, v: unknown): ApprActBodyInput {
  const allowed = act === 'withdraw' ? ['why'] : act === 'reject_items' ? ['step', 'why', 'items', 'opId'] : act === 'approve' ? ['step', 'why', 'opId'] : ['step', 'why'];
  const o = body(v ?? {}, allowed);
  const s = step(o);
  const why = str(o, 'why', APPR_REASON_MAX);
  const items = act === 'reject_items' ? strList(o, 'items', 1000) : undefined;
  // 처리 id — uuid 형식이 아니면 400 VALIDATION_FORMAT(field opId — 조각 ApprovalActBody · ApprovalRejectItemsBody)
  if (o.opId !== undefined && (typeof o.opId !== 'string' || !AREA_UUID_RE.test(o.opId))) throw badFormat('opId');
  const opId = typeof o.opId === 'string' ? o.opId.toLowerCase() : undefined;
  return { ...(s ? { step: s } : {}), ...(why !== undefined ? { why } : {}), ...(items ? { items } : {}), ...(opId ? { opId } : {}) };
}

/* ---------- 의견(approvalsComment — T-P2-G6F16) ---------- */

const NUL = String.fromCharCode(0);
const commentFail = (message: string) => new AppError(ERRORS.VALIDATION_REQUIRED_INPUT.status, 'VALIDATION_REQUIRED_INPUT', message, 'text');
/**
 * 의견 본문(조각 ApprovalCommentBody) → 저장할 글(앞뒤 공백을 뺀 값). 판정은 @neodb/domain apprCommentText 하나(화면과 같은 함수):
 * 길이는 **받은 글 그대로 UTF-16 단위 200**(목업 maxlength와 같은 단위 — 스키마 maxLength의 코드 포인트 수와 이모지 경계에서 다르다, F-695. 이모지 101자는 스키마를 지나도 400).
 * 오류는 계약 x-errors 안의 코드만: 빈 값 · 공백만 · 칸 없음 · 넘침 = 400 VALIDATION_REQUIRED_INPUT(field text — 조각 응답 예시 문구 그대로),
 * 모양이 틀린 본문(객체 아님 · 모르는 칸 · 글자가 아닌 text) · NUL 문자(PostgreSQL text에 저장할 수 없다) = 400 VALIDATION_MALFORMED(field text).
 */
export function parseCommentBody(v: unknown): string {
  const o = body(v, ['text']);
  const raw = o.text;
  if (raw === undefined || raw === null) throw commentFail('의견을 입력해야 합니다');
  if (typeof raw !== 'string' || raw.includes(NUL)) throw malformed('text');
  const text = apprCommentText(raw);
  if (text === null) throw commentFail(raw.length > APPR_COMMENT_MAX ? `의견은 ${APPR_COMMENT_MAX}자까지 입력할 수 있습니다` : '의견을 입력해야 합니다');
  return text;
}

/* ---------- 반려 표시 재검사(F-828 · 조각 ApprovalRecheckBody) ---------- */

/** 검사하지 않았습니다 — 조각 approvalsRecheck 400 예시 문구 */
export const RECHECK_UNKNOWN_MSG = '검사하지 않았습니다. 문서에 없는 항목이 있습니다. 문서를 새로 읽은 뒤 다시 하세요';
const RECHECK_EXCLUDE_MAX = 1000;
const RECHECK_KEY_MAX = 64;
/** { exclude: string[] } — 배열 아님 · 칸 · 길이 · 중복 · 개수 위반은 400 VALIDATION_FORMAT(field exclude), 본문 모양이 틀리면 VALIDATION_MALFORMED */
export function parseRecheckBody(v: unknown): string[] {
  const o = body(v, ['exclude']);
  const ex = o.exclude;
  if (ex === undefined) throw badFormat('exclude');
  if (!Array.isArray(ex) || ex.length > RECHECK_EXCLUDE_MAX) throw badFormat('exclude');
  if (ex.some((k) => typeof k !== 'string' || !k || k.length > RECHECK_KEY_MAX || k.includes('\u0000'))) throw badFormat('exclude');
  if (new Set(ex).size !== ex.length) throw badFormat('exclude', '같은 항목 키가 두 번 있습니다');
  return ex as string[];
}

/* ---------- 결재 정책 ---------- */

/** goal = 운영 목표(F-1357 · OpsGoalUpdate — 선택 칸, 없는 칸은 그대로) */
export interface PolicyUpdateInput { finalDict: boolean; selfAppr: boolean; why: string; goal: Partial<OpsGoal> }
export function parsePolicyUpdate(v: unknown): PolicyUpdateInput {
  const o = body(v, ['finalDict', 'selfAppr', 'why', ...OPS_GOAL_FIELDS]);
  const g = parseOpsGoal(o);
  if (!g.ok) {
    // BH-settings-029 · iam-users 조각 OpsGoalFields — 틀린 운영 목표 칸 전부(칸마다 같은 판정 parseOpsGoal), field = 첫 칸
    const fields = OPS_GOAL_FIELDS.filter((f) => o[f] !== undefined && !parseOpsGoal({ [f]: o[f] }).ok);
    throw new AppError(400, g.code, g.message, g.field, { fields });
  }
  return { finalDict: bool(o, 'finalDict'), selfAppr: bool(o, 'selfAppr'), why: reasonOf(o), goal: g.value };
}

/* ---------- 머리 ---------- */

/** If-Match — 읽을 때 받은 rev(정책은 ver — 0 허용). 따옴표 · W/ 허용 */
export function parseIfMatch(v: string | undefined, min = 1): number {
  if (v === undefined || !v.trim()) throw required('If-Match');
  const t = v.trim().replace(/^W\//, '').replace(/^"(.*)"$/, '$1');
  if (!/^\d{1,15}$/.test(t) || Number(t) < min) throw badFormat('If-Match');
  return Number(t);
}

/* ---------- 목록 ---------- */

export const LIST_LIMIT_DEFAULT = 50;
export const LIST_LIMIT_MAX = 200;
export interface ApprListQuery { box: ApprBox; type?: DocType; step?: Step; limit: number; cursor: { at: string; id: string } | null }

/** 목록 질의 — 깨지면 400 VALIDATION_FORMAT(조각 approvalsList x-errors) */
export function parseListQuery(q: Record<string, unknown>): ApprListQuery {
  for (const k of Object.keys(q)) if (!['box', 'type', 'step', 'limit', 'cursor'].includes(k)) throw badFormat(k);
  const one = (k: string, list: readonly string[]): string | undefined => {
    const v = q[k];
    if (v === undefined || v === '') return undefined;
    if (typeof v !== 'string' || !list.includes(v)) throw badFormat(k);
    return v;
  };
  const box = (one('box', APPR_BOXES) ?? 'queue') as ApprBox;
  const type = one('type', APPR_DOC_TYPES) as DocType | undefined;
  const st = one('step', APPR_STEPS) as Step | undefined;
  let limit = LIST_LIMIT_DEFAULT;
  if (q.limit !== undefined) {
    if (typeof q.limit !== 'string' || !/^\d{1,4}$/.test(q.limit)) throw badFormat('limit');
    limit = Number(q.limit);
    if (limit < 1 || limit > LIST_LIMIT_MAX) throw badFormat('limit');
  }
  let cursor: ApprListQuery['cursor'] = null;
  if (q.cursor !== undefined && q.cursor !== '') {
    if (typeof q.cursor !== 'string') throw badFormat('cursor');
    cursor = decodeCursor(q.cursor);
  }
  return { box, ...(type ? { type } : {}), ...(st ? { step: st } : {}), limit, cursor };
}

/**
 * 커서 = 그 페이지 마지막 문서의 (신청 시각, 신청번호) — 정렬(신청 시각 최신 → 번호 큰 것)의 다음부터.
 * 시각은 DB 마이크로초 그대로(UTC ISO, 소수 6자리 — DocRow.createdUs). 밀리초로 줄이면 같은 밀리초의 문서가 다음 쪽에서 빠진다(TP2202-01).
 */
export const encodeCursor = (at: string, id: string) => Buffer.from(JSON.stringify({ a: at, i: id }), 'utf8').toString('base64url');
const CURSOR_AT = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})\.(\d{6})Z$/;
/**
 * 커서 해석 — 시각은 소수 정확히 6자리만(문자열 비교 = 시각 비교, DocRow.createdUs와 같은 모양).
 * 옛 밀리초 커서(.123Z)는 받지 않는다(TP2202-R1-01) — .123000Z로 맞추면 실제 경계가 .123456Z일 때 .123001Z 문서가 빠진다.
 * 결재 API는 배포 전이라 옛 커서를 가진 클라이언트가 없다. 계약(approvalsList x-errors)에 맞춰 400 VALIDATION_FORMAT(field cursor).
 */
export function decodeCursor(c: string): { at: string; id: string } {
  try {
    const v = JSON.parse(Buffer.from(c, 'base64url').toString('utf8')) as unknown;
    const m = isObj(v) && typeof v.a === 'string' ? CURSOR_AT.exec(v.a) : null;
    if (m && isObj(v) && typeof v.i === 'string' && v.i.length >= 1 && v.i.length <= 64 && !Number.isNaN(Date.parse(`${m[1]}Z`))) {
      return { at: `${m[1]}.${m[2]}Z`, id: v.i };
    }
  } catch { /* 아래에서 400 */ }
  throw badFormat('cursor');
}

/** 경로의 신청번호 — 1 ~ 64자가 아니면 없는 문서와 같게(404) */
export const docIdOrNull = (id: string): string | null => (id.length >= 1 && id.length <= 64 && !id.includes('\u0000') ? id : null);
