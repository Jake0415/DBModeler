/**
 * 신청 제출(approvalsCreate — 목업 dictionary.html 686 ~ 710줄): 사유 검사 · 제목 · 본문 · 실패 해석.
 * 규칙 검사(같은 이름 · 금칙어 · 약어 겹침 · 분해 …)는 화면이 다시 만들지 않는다 — 서버 400 · 409 detail을 항목별로 보여 준다(D-036 · check.ts 포트).
 */
import { ROLE_NAME, type Role } from '@neodb/domain';
import { permOf } from '@neodb/rules';
import { APPR_REASON_MAX, APPR_REASON_MIN, type ApiError } from '@neodb/domain';
import type { ApprovalCreate, DictRequestItem } from '@neodb/api-client';
import { failureText } from '../../../session/failure';
import { actorRefused } from '../../../session/actor';
import { BASKET_KIND_NAME, orderRows, type Basket, type BasketRow } from './basket';
import { afterOf } from './values';

/** 사유 — 앞뒤 공백 제외 1 ~ 1,000자. 통과면 null */
export function checkReason(s: string): string | null {
  const n = s.trim().length;
  // 목업 rq-go data-needs-msg(193줄) — 사유 칸 안내는 한 문구
  if (n < APPR_REASON_MIN) return '신청 사유·중복 사유를 입력해야 올릴 수 있습니다';
  if (n > APPR_REASON_MAX) return `신청 사유는 ${APPR_REASON_MAX.toLocaleString('en-US')}자까지 입력할 수 있습니다`;
  return null;
}

/** 제목 — 종류 먼저(목업 226줄 · 사용성 B6): ‘단어·용어 제출 외 1건 등록’ */
export function requestTitle(rows: readonly BasketRow[]): string {
  const L = orderRows(rows);
  if (!L.length) return '';
  const kinds = [...new Set(L.map((r) => BASKET_KIND_NAME[r.kind]))].join('·');
  const act = L.every((r) => r.op === 'change') ? '변경' : L.every((r) => r.op === 'add') ? '등록' : '등록 · 변경';
  return `${kinds} ${L[0]!.name}${L.length > 1 ? ` 외 ${L.length - 1}건` : ''} ${act}`;
}

/** 변경 폼 칸 이름 → 상세 · 검색 줄 칸 이름 — 같은 값 일괄 변경 · 표 편집이 지금 값을 찾을 때 쓴다(신청 값 after는 values.ts afterOf가 만든다) */
export const FIELD_KEY: Readonly<Record<string, string>> = {
  단어명: 'name',
  용어명: 'name',
  엔터티명: 'name',
  도메인명: 'name',
  영문약어명: 'abbr',
  영문명: 'eng',
  설명: 'description',
  이음동의어: 'synonyms',
  금칙어: 'forbidden',
  형식단어: 'fmt',
  도메인: 'dom',
  '물리 타입': 'dataType',
  '허용 값': 'allowed',
  도메인그룹: 'group',
  '보안 속성': 'security',
  '법정 근거': 'privacyBasis',
};

/**
 * 도메인분류 항목 — 계약 ApprovalClassItem 그대로: 항목 키 없이 id · ver, 사용 중지는 사유.
 * 서버는 받지만 OpenAPI의 ApprovalCreate.items 형에는 아직 없어 형만 바꿔 넣는다.
 */
function classItem(r: BasketRow): DictRequestItem {
  const ref = r.op === 'add' ? {} : { id: r.id, ver: r.ver };
  return { kind: 'class', op: r.op, ...ref, name: r.name, ...(r.op === 'retire' ? { why: (r.why ?? '').trim() } : { after: afterOf(r) }) } as unknown as DictRequestItem;
}

/** 신청 본문(계약 ApprovalCreate) — 의존 순서, 변경은 바뀐 칸만, 약어 중복 사유는 새 단어에 */
/** dupKeys = 약어 중복 사유를 실을 행(비슷한 약어 경고가 있는 행 — F-374). 없으면 새 단어 모두 */
export function requestBody(rows: readonly BasketRow[], why: string, dupWhy: string, basket: string, dupKeys?: ReadonlySet<string>): ApprovalCreate {
  const dup = dupWhy.trim();
  const items = orderRows(rows).map((r): DictRequestItem => {
    if (r.kind === 'class') return classItem(r);
    const o: DictRequestItem = { key: r.key, kind: r.kind, op: r.op, name: r.name };
    if (r.op !== 'add') {
      if (r.id !== undefined) o.itemId = r.id;
      if (r.ver !== undefined) o.itemVer = r.ver;
    }
    // 약어: 신규 = 신청 값, 변경 · 사용 중지 · 삭제 = 지금 약어(서버 toCheckItem · finalNameAbbr의 ‘신청 때 값’ — 없으면 ‘영문약어명이 비어 있음’으로 막힌다). 바뀐 약어는 after.abbr
    if (r.abbr !== undefined) o.abbr = r.abbr;
    if (r.op === 'add') {
      if (r.dom) o.dom = r.dom;
      if (r.parts?.length) o.parts = r.parts;
      // 목업 itemsOut: 비슷한 약어 항목의 사유는 ‘약어 중복 허용 — {사유}’(BH-dictionary-182)
      if (dup && r.kind === 'word' && (!dupKeys || dupKeys.has(r.key))) o.dupReason = `약어 중복 허용 — ${dup}`;
    }
    const a = afterOf(r);
    if (a) o.after = a as DictRequestItem['after'];
    return o;
  });
  return { type: 'dict', basket, title: requestTitle(rows), why: why.trim(), items };
}

/** 바구니 스냅숏 → 보낼 신청 본문 — 그 시점 저장된 바구니 ID · 행 · 사유 그대로(R3-01). 제출이 보내는 본문과 서명은 모두 이 함수의 결과다 */
export type SubmitSnap = Pick<Basket, 'id' | 'items' | 'reason' | 'dupWhy'>;
export const basketRequest = (snap: SubmitSnap, dupKeys?: ReadonlySet<string>): ApprovalCreate => requestBody(snap.items, snap.reason, snap.dupWhy, snap.id ?? '', dupKeys);

/** 본문 서명 = 키를 정렬한 JSON — 같은 값이면 칸 순서와 상관없이 같은 글 */
export const bodySig = (v: ApprovalCreate): string =>
  JSON.stringify(v, (_k, x: unknown) => (isRec(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x));
/**
 * 제출 서명 = 보낼 본문(basketRequest 결과) 그대로의 정렬된 JSON — 칸을 따로 고르거나 빼지 않는다(R2-02 · R3-01, 바구니 ID 포함).
 * dupKeys(약어 중복 사유를 실을 행)는 검사 결과가 정하므로, 결과가 나오기 전 비교는 생략(= 모든 새 단어 — 사유 글의 변경은 잡는다)하고 본문을 만들 때는 같은 dupKeys로 양쪽을 만든다.
 */
export const requestSig = (snap: SubmitSnap, dupKeys?: ReadonlySet<string>): string => bodySig(basketRequest(snap, dupKeys));

/** 실패 해석 — text = 토스트 · 경고, marks = 항목 키별 표시, field = 칸(why …), retry = 같은 키로 다시 시도, auth = 401(로그인으로) */
export interface SubmitFailure {
  text: string;
  marks: Record<string, string>;
  field?: string;
  retry: boolean;
  auth?: boolean;
  /** 행위자 거절(409 SESSION_ACTOR_MISMATCH) — 셸이 다시 확인 · 안내, 화면은 보이지 않는다(TP3003-02) */
  quiet?: true;
}

export const MARK_DUP = '다른 신청이 진행 중';
export const MARK_STALE = '사전이 바뀌었습니다 — 다시 불러오기';
/**
 * 사전 신청 권한이 없을 때의 안내 — 권한표(PERMS) dict.request의 이름(n) · 허용 역할(roles)과 역할 이름(ROLE_NAME)에서 만든다.
 * 조회 전용 바구니 · 서버 검사 403 · 신청 403이 모두 이 한 글을 쓴다(TPG6F03-R1-08 — 권한표가 바뀌면 함께 바뀐다).
 */
export function requestDenyText(): string {
  const p = permOf('dict.request');
  return `‘${p.n}’ 권한이 없습니다 — ${p.roles.map((r) => ROLE_NAME[r as Role] ?? r).join(' · ')}만 할 수 있습니다`;
}
const STALE_TEXT = '신청하지 않았습니다. 그사이 사전 항목이 바뀌었습니다. 표시한 항목을 빼고 다시 담으세요';
const GAP_TEXT = '신청하지 않았습니다. 다른 DA가 없어 결재가 멈춥니다. 기관 담당자에게 DA 지정을 요청하세요';

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
/**
 * 실패한 항목 [행 키, 이유] — 사전 항목은 key, 도메인분류는 요청 items의 순번(계약에 key가 없다 — 요청 순서 = orderRows).
 * 409 = key 글자 · 순번 숫자, 400 = { key 또는 index, problems }
 */
function failedItems(e: ApiError, rows: readonly BasketRow[]): Array<[string, string?]> {
  if (!isRec(e.detail) || !Array.isArray(e.detail.items)) return [];
  const sent = orderRows(rows);
  return e.detail.items.flatMap((x: unknown): Array<[string, string?]> => {
    const at = isRec(x) ? (x.key ?? x.index) : x;
    const key = typeof at === 'number' ? sent[at]?.key : at;
    if (typeof key !== 'string') return [];
    const ps: unknown[] = isRec(x) && Array.isArray(x.problems) ? x.problems : [];
    const p = ps.find((y) => isRec(y) && y.lvl !== 'warn' && typeof y.msg === 'string') as { msg: string } | undefined;
    return [p ? [key, p.msg] : [key]];
  });
}
const cause = (msg: string) => {
  const p = msg.split(/\.\s+/);
  return p.length >= 3 ? p[1]! : msg;
};

export function submitFailure(status: number, e: ApiError, rows: readonly BasketRow[]): SubmitFailure {
  const failed = failedItems(e, rows).filter(([k]) => rows.some((r) => r.key === k));
  const marksOf = (m: string, own = false) => Object.fromEntries(failed.map(([k, msg]) => [k, (own && msg) || m]));
  if (status === 0 || status >= 500) return { text: failureText('신청', e), marks: {}, retry: true };
  if (status === 401) return { text: '', marks: {}, retry: false, auth: true };
  // 업무 409(중복 · 낡은 리비전 · 상태)보다 앞에서
  if (actorRefused({ status, error: e })) return { text: '', marks: {}, retry: false, quiet: true };
  if (status === 403) return { text: requestDenyText(), marks: {}, retry: false };
  if (status === 409 && e.code === 'CONFLICT_DUPLICATE') {
    if (!failed.length) return { text: e.message, marks: {}, retry: false, ...(e.field ? { field: e.field } : {}) };
    const names = rows.filter((r) => failed.some(([k]) => k === r.key)).map((r) => r.name);
    return { text: `다른 신청이 먼저 들어왔습니다 — ${names.join(', ')}. 그 항목을 바구니에서 빼고 다시 신청하세요`, marks: marksOf(MARK_DUP), retry: false };
  }
  if (status === 409 && e.code === 'CONFLICT_STALE_REVISION') return { text: STALE_TEXT, marks: marksOf(MARK_STALE), retry: false };
  if (status === 409 && e.code === 'CONFLICT_STATE') return { text: GAP_TEXT, marks: {}, retry: false };
  if (status === 400) return { text: e.message, marks: marksOf(cause(e.message), true), retry: false, ...(e.field ? { field: e.field } : {}) };
  return { text: failureText('신청', e), marks: {}, retry: false };
}
