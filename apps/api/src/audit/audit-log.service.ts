import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import { and, desc, eq, gte, inArray, lt, lte, or, sql, type SQL } from 'drizzle-orm';
import { insertAudit, schema } from '@neodb/db';
import { ATTR_SECURITY_AUDIT, AUDIT_EXPORT_MAX, ROLE_NAME, apiError, attrSecurityFrom, auditExportPartRange, auditExportParts, type Actor, type AttrSecurity, type AuditExportTooManyDetail } from '@neodb/domain';
import { permOf } from '@neodb/rules';
import { baseCtx } from '../auth/guards.js';
import { InjectDb, type Db } from '../common/db.provider.js';
import { AppError, fail } from '../common/errors.js';
import { csvCell } from '../dict/dict-history.service.js';
import { attachment } from '../dict-batch/xlsx-write.js';
import { erdRenderSecret } from '../outputs/render-token.js';
import { ACT_STEP, APPR_APPROVE_AUDIT_ACTS, APPR_AUDIT_ACTS, actsOfKind, auditDocCompletes, auditKindsOf, auditPurgeOf, kindOfAct, type AuditKindInput, type AuditListKind, type AuditPurgeTail } from './kinds.js';
import { auditFilterFingerprint, encodeAuditCursor, escapeLike, periodStart, type AuditListQuery, type AuditPeriod } from './query.js';
import { searchNorm } from './search-norm.js';
import { DOC_ID, auditScopeDto, auditScopeSql } from './scope.js';
import { auditScopeFilter, auditScopeOf, type AuditScopeR } from '@neodb/rules';

const t = schema.auditEvents;

/** 내보내기 감사 act(kinds.ts 종류 set — 사전 변경 내역 내려받기와 같은 자리) · 한 번에 내보내는 최대 행 수 */
export const AUDIT_EXPORT_ACT = '내려받기 — 감사 로그';
// 한 번 최대 행 수는 @neodb/domain 한 곳(F-1421 — 넘을 때 422 AUDIT_EXPORT_TOO_MANY · part 나눠 받기, T-P6-201)
export { AUDIT_EXPORT_MAX };

const partOutOfRange = () => fail('VALIDATION_FORMAT', { label: '나눠 받기 순번(part)' }, { field: 'part' });
/** part 질의 — 없으면 null, 1 이상 정수(글자 그대로 — ‘01’ · ‘1.0’ · 음수는 400 VALIDATION_FORMAT field part). 상한(parts)은 맞은 행 수를 센 뒤 서비스가 본다 */
export function parseAuditExportPart(raw: unknown): number | null {
  if (raw === undefined) return null;
  if (typeof raw !== 'string' || !/^[1-9]\d{0,8}$/.test(raw)) throw partOutOfRange();
  return Number(raw);
}

/**
 * 나눠 받기 기준점(TP6201-01 · RR1-01) — `<id 상한>.<기준 시각 ms>.<서명>`. 첫 요청(part 없음 · part=1)이 그때의 감사 id 최댓값 · 서버 시각으로 정하고
 * 응답 머리(X-Audit-Export-Anchor — 422 포함)로 준다. 나머지 조각은 같은 기준점을 실어 보낸다: 모든 조각이 id ≤ 상한 · 같은 기간 시작(기준 시각)으로
 * 같은 집합을 나눈다 — 조각 사이에 감사 행(내보내기 감사 포함)이 늘어도 경계가 밀리지 않는다.
 * 서명 = HMAC-SHA256(서버 비밀에서 파생한 기준점 전용 키, [id 상한 · 기준 시각 · 정규화한 필터(기간 · 종류 · 검색 단어 · 내용 · 대상) · 요청한 사람 ·
 * 조회 범위(scope)]) base64url — 다른 필터 · 다른 사람 · 다른 범위에 붙이거나 값을 바꾸면 400 VALIDATION_FORMAT(field anchor).
 * 범위 판정(scope)은 조각마다 그대로 다시 건다.
 */
export const AUDIT_EXPORT_ANCHOR_HEADER = 'X-Audit-Export-Anchor';
export interface AuditExportAnchor { upto: string; at: Date; sig?: string }
/** 기준 시각이 이보다 오래되면 거절(나눠 받기는 한 번에 이어서 받는다) */
const ANCHOR_MAX_AGE_MS = 24 * 3_600_000;
const anchorBad = () => fail('VALIDATION_FORMAT', { label: '나눠 받기 기준점(anchor)' }, { field: 'anchor' });

/** 프로세스 임시 키 — 서버 비밀이 없을 때만(운영에서 ERD_RENDER_SECRET 없음). 그때는 다른 api 인스턴스 · 재시작 뒤 조각이 400(다시 받기) */
let fallbackKey: Buffer | null = null;
/**
 * 기준점 서명 키 — 기존 서버 비밀(ERD_RENDER_SECRET · 개발 · 시험은 erdRenderSecret이 DATABASE_URL에서 끌어낸 값)에서 용도 라벨로 파생(같은 키를 두 용도에 쓰지 않는다).
 * 비밀 값은 로그 · 응답 · 오류에 싣지 않는다.
 */
export function auditAnchorKey(env: Record<string, string | undefined> = process.env): Buffer {
  const base = erdRenderSecret(env);
  if (base) return createHmac('sha256', base).update('neodb/audit-export-anchor/v1').digest();
  return (fallbackKey ??= randomBytes(32));
}
/** 기준점이 묶이는 것 — 정규화한 필터 · 요청한 사람 · 조회 범위 */
export interface AuditAnchorBinding { q: Pick<AuditListQuery, 'period' | 'kind' | 'words' | 'act' | 'target'>; actorId: string; scope: unknown }
const anchorSig = (upto: string, atMs: number, b: AuditAnchorBinding, key: Buffer): string =>
  createHmac('sha256', key)
    .update(JSON.stringify(['audit-export-anchor/v1', upto, atMs, b.q.period, b.q.kind ?? '', b.q.words, b.q.act ?? '', b.q.target ?? '', b.actorId, b.scope]))
    .digest('base64url');
export const formatAuditExportAnchor = (a: AuditExportAnchor, b: AuditAnchorBinding, key: Buffer = auditAnchorKey()): string =>
  `${a.upto}.${a.at.getTime()}.${anchorSig(a.upto, a.at.getTime(), b, key)}`;
/** 서명 확인(시간 일정 비교) — 같은 필터 · 사람 · 범위에서 서버가 낸 값일 때만 true */
export function verifyAuditExportAnchor(a: AuditExportAnchor, b: AuditAnchorBinding, key: Buffer = auditAnchorKey()): boolean {
  if (!a.sig) return false;
  const want = Buffer.from(anchorSig(a.upto, a.at.getTime(), b, key));
  const got = Buffer.from(a.sig);
  return got.length === want.length && timingSafeEqual(got, want);
}
/** anchor 질의 — 없으면 null. 꼴(숫자.숫자.서명 43자) · 기준 시각(지금부터 24시간 안 · 미래 1분 안)이 틀리면 400 VALIDATION_FORMAT(field anchor). 서명은 서비스가 필터 · 범위와 함께 본다 */
export function parseAuditExportAnchor(raw: unknown, now: Date = new Date()): AuditExportAnchor | null {
  if (raw === undefined) return null;
  const m = typeof raw === 'string' ? /^(0|[1-9]\d{0,18})\.([1-9]\d{0,15})\.([A-Za-z0-9_-]{43})$/.exec(raw) : null;
  if (!m) throw anchorBad();
  const at = Number(m[2]);
  if (at > now.getTime() + 60_000 || at < now.getTime() - ANCHOR_MAX_AGE_MS) throw anchorBad();
  return { upto: m[1]!, at: new Date(at), sig: m[3]! };
}

/** 파일 첫 줄 필터 · 칸 이름(목업 audit.html PN · KN) */
const AUDIT_PERIOD_NAME: Record<AuditPeriod, string> = { '30': '최근 30일', '365': '최근 1년', all: '전체 기간' };
const AUDIT_KIND_NAME: Record<string, string> = { self: '자기 승인', purge: '영구 삭제', appr: '결재', role: '역할·권한', set: '설정', dict: '사전 반영', model: '모델 확정' };
const AUDIT_RESULT_NAME: Record<string, string> = { ok: '성공', denied: '거부', failed: '실패' };
const AUDIT_EXPORT_HEAD = ['시각(UTC)', '사용자', '아이디', '종류', '내용', '대상', '사유', '구분', '결과', '대리(원 담당자)', '시스템', 'IP', '문서 종류', '문서 단계', '내용 보충'];
/** 문서 종류 · 단계 이름(목업 app.js STEP_NAME) — CSV 칸 */
const AUDIT_DOC_TYPE_NAME: Record<string, string> = { dict: '사전', model: '모델' };
const AUDIT_DOC_STEP_NAME: Record<string, string> = { da: 'DA 승인', biz: '업무 검토', final: '최종 승인', done: '완료', withdrawn: '회수됨', rejected: '반려됨' };

/** at을 DB 정밀도(마이크로초) 그대로 UTC 글자로 — 커서가 밀리초로 잘려 같은 밀리초의 행을 빠뜨리거나 겹치지 않게 */
const AT_TEXT = sql<string>`to_char(${t.at} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

/** 순번은 글자로 읽는다 — bigint를 number로 읽으면 2^53을 넘는 값이 바뀐다(TP106-04) */
const ID_TEXT = sql<string>`${t.id}::text`;

/** 검색 칸 — 사용자(이름 · 아이디) · 내용(act) · 대상 · 사유. 목업 r.txt = [who, kind, tgt, what, why].
 * 검색어와 같은 정규화(NFC · 전각 → 반각 · 소문자) + 공백 지우기를 칸에도 건다(TP106-03 · search-norm.ts) */
const SEARCH_COLUMNS = [t.actorName, t.actorId, t.act, t.target, t.why].map((f) => searchNorm.column(f));

export interface AuditListItem {
  id: string;
  at: string;
  actor: { id: string | null; name: string | null };
  act: string;
  target: string;
  why: string;
  /** 종류(목업 칩) — 대응 없는 act는 null(전체에서만) */
  kind: AuditListKind | null;
  /** 관리 / 업무 구분(감사 행 kind) */
  category: 'admin' | 'work';
  result: 'ok' | 'denied' | 'failed';
  /** 대리였다면 원 담당자 ID */
  for: string | null;
  sysCode: string | null;
  ip: string | null;
  /** 바뀐 칸 이름(전후 값은 목록에 넣지 않는다) */
  changed: string[];
  /** 이 행이 드는 종류 칩 전부(첫 값 = kind) — 결재 이력은 결재 · 자기 승인 · 모델 확정 · 사전 반영에 함께 든다(목업 audit.html 53줄, F-1449) */
  kinds: AuditListKind[];
  /** 결재 기록이면 그 문서(대상 끝 ‘(문서 id)’) — 종류 · 지금 단계(F-1450). 아니면 null */
  doc: AuditDocRef | null;
  /** 문서를 승인 완료로 끝낸 결정이고 문서가 지금도 완료 — 화면 꼬리 ‘ · 확정본’(모델) · ‘ · 사전 반영’(사전) (BH-audit-005) */
  docCompletes: boolean;
  /** 영구 삭제 행이면 ‘(종류) 항목 영구 삭제 · 근거 REQ-…’ 자료(BH-audit-008). 근거 문서가 보는 사람 범위 밖이면 docId null */
  purge: AuditPurgeTail | null;
  /**
   * 보안 속성 직접 지정 · 되돌림 행(ATTR_SECURITY_AUDIT)이면 이전 → 새 보안 값(구분 · 암호화 · 법정 근거 · 사유 — 없음 = 도메인 상속), 아니면 null
   * (T-P5-407 수정 1 TP5407-03 · BH-model-557 — 감사 화면이 전후 값을 보인다. 다른 행의 전후 값은 여전히 싣지 않는다)
   */
  sec: { before: AttrSecurity | null; after: AttrSecurity | null } | null;
}

export interface AuditDocRef {
  id: string;
  type: 'dict' | 'model';
  step: string;
}

export interface AuditListPage {
  items: AuditListItem[];
  nextCursor: string | null;
  counts: {
    /** 기간 안 전체(보는 사람 범위 안) */
    inPeriod: number;
    /** 기간 안에서 종류 · 검색까지 맞은 수 */
    matched: number;
    /** 기간보다 오래된 기록 수(목업 ‘더 오래된 기록 n건’) — 전체 기간이면 0 */
    older: number;
  };
  /** 보는 사람의 조회 범위(iam-me 조각 AuditViewScope — x-adds-to AuditEventPage) */
  scope: { kind: 'all' | 'auditor'; systems: string[] | null };
}

/** 한 단어가 한 칸 안에서 맞는다 — 칸은 공백을 지운 정규화 값이라 띄어쓰기 차이를 흡수한다(목업 listMatch) */
function wordCond(word: string): SQL {
  const pat = `%${escapeLike(word)}%`;
  return or(...SEARCH_COLUMNS.map((c) => sql`${c} like ${pat} escape '\\'`))!;
}

/** 검색 — 단어 모두(AND), 여러 단어면 붙여 쓴 말도(‘고객 번호’로 ‘고객번호’) */
function searchCond(words: string[]): SQL | undefined {
  if (!words.length) return undefined;
  const all = and(...words.map(wordCond))!;
  return words.length > 1 ? or(wordCond(words.join('')), all) : all;
}

const actIn = (acts: readonly string[]): SQL => (acts.length ? inArray(t.act, [...acts]) : sql`false`);
/** 대상 끝 ‘(문서 id)’에 맞는 결재 문서가 조건을 만족한다 */
const docWhere = (cond: SQL): SQL => sql`exists (select 1 from appr.documents d where d.id = ${DOC_ID} and ${cond})`;

/** 감사 행위가 일어난 단계 — kinds.ts auditActStep과 같은 규칙(실행 취소 = after.step · 그 밖 before.step → after.step → 행위 종류 표 ACT_STEP) */
const ACT_STEP_SQL = sql`(case when ${t.act} = '결재 실행 취소' then ${t.after}->>'step' else coalesce(${t.before}->>'step', ${t.after}->>'step', ${JSON.stringify(ACT_STEP)}::jsonb->>${t.act}) end)`;
/**
 * 승인 행이 문서를 완료로 끝낸 결정인가(문서 d가 지금 완료라는 조건과 함께) — kinds.ts auditDocCompletes와 같은 규칙:
 * after.step = done, 또는 공통표준 반영 대기 승인(after.apply = queued)이고 그 뒤 문서 rev가 그대로(worker가 rev를 바꾸지 않고 done으로 끝낸다 — TP4APL-01)
 */
const DOC_DONE_BY_ROW = sql`(${t.after}->>'step' = 'done' or (${t.after}->>'apply' = 'queued' and d.rev::text = ${t.after}->>'rev'))`;

/**
 * 종류 칩 조건 — kinds.ts auditKindsOf와 같은 규칙(목업 audit.html 53줄):
 * appr = 결재 감사 act 전부(자기 승인 포함) · self = 자기 승인 · model = 표의 모델 act + 모델 문서의 최종 단계 · ‘확정’ 결재 기록 ·
 * dict = 표의 사전 act + 사전 문서를 승인 완료로 끝낸 승인(문서가 지금도 완료) · 그 밖 = 표 그대로
 */
function kindCond(kind: AuditListKind | null): SQL | undefined {
  if (!kind) return undefined;
  if (kind === 'appr') return actIn(APPR_AUDIT_ACTS);
  if (kind === 'model') {
    return or(actIn(actsOfKind('model')), and(actIn(APPR_AUDIT_ACTS), or(sql`${ACT_STEP_SQL} = 'final'`,sql`${t.act} like '%확정%'`), docWhere(sql`d.type = 'model'`)));
  }
  if (kind === 'dict') {
    return or(actIn(actsOfKind('dict')), and(actIn(APPR_APPROVE_AUDIT_ACTS), docWhere(sql`d.type = 'dict' and d.step = 'done' and ${DOC_DONE_BY_ROW}`)));
  }
  return actIn(actsOfKind(kind));
}

/** 행의 결재 문서(대상 끝 ‘(문서 id)’) — 종류 · 지금 단계 */
const DOC_JSON = sql<AuditDocRef | null>`(select json_build_object('id', d.id, 'type', d.type, 'step', d.step, 'rev', d.rev) from appr.documents d where d.id = ${DOC_ID})`;
/** 영구 삭제 근거 문서(before.docId)의 단계 · 시스템 — 감리 범위 판정용(응답에 싣지 않는다) */
const PURGE_DOC_JSON = sql<{ step: string; sys: string | null } | null>`(case when ${t.act} = '영구 삭제' then (select json_build_object('step', d.step, 'sys', d.system_code) from appr.documents d where d.id = ${t.before}->>'docId') end)`;
const asJson = <T>(v: unknown): T | null => (v == null ? null : typeof v === 'string' ? (JSON.parse(v) as T) : (v as T));

/** 목록 · 내보내기가 같은 칸으로 읽는다 */
const ROW_SELECT = {
  id: ID_TEXT, at: AT_TEXT, actorId: t.actorId, actorName: t.actorName, forId: t.forId, act: t.act, target: t.target, why: t.why,
  sysCode: t.sysCode, kind: t.kind, result: t.result, ip: t.ip, before: t.before, after: t.after, doc: DOC_JSON, purgeDoc: PURGE_DOC_JSON,
};

/**
 * 근거 문서 번호를 보는 사람에게 보여도 되는가 — 전체 범위는 그대로, 감리는 근거 문서가 감리 범위(승인 완료 · 담당 시스템 · 시스템 없는 사전)일 때만.
 * 결재 기록 행 자체는 auditScopeSql이 감리 범위 안 문서만 남기므로 doc은 따로 거르지 않는다.
 */
function purgeDocVisible(scope: AuditScopeR, d: { step: string; sys: string | null } | null): boolean {
  const f = auditScopeFilter(scope);
  if (f === null) return true;
  if (f === 'none' || !d) return false;
  return (f.docSteps as string[]).includes(d.step) && (d.sys === null || f.systems === 'all' || f.systems.includes(d.sys));
}

type RawRow = { [K in keyof typeof ROW_SELECT]: unknown } & { id: string; at: string; actorId: string | null; actorName: string | null; forId: string | null; act: string; target: string; why: string; sysCode: string | null; kind: 'admin' | 'work'; result: 'ok' | 'denied' | 'failed'; ip: string | null; before: object | null; after: object | null };

function toItem(r: RawRow, scope: AuditScopeR): AuditListItem {
  // rev는 판정에만(공통표준 반영 대기 승인 — auditDocCompletes) — 응답 doc은 계약대로 id · type · step
  const raw = asJson<AuditDocRef & { rev?: number | string | null }>(r.doc);
  const doc: AuditDocRef | null = raw && { id: raw.id, type: raw.type, step: raw.step };
  const k: AuditKindInput = { act: r.act, doc: doc && { ...doc, ...(raw?.rev != null ? { rev: Number(raw.rev) } : {}) }, before: r.before, after: r.after };
  const purge = auditPurgeOf(k);
  return {
    id: r.id, at: r.at, actor: { id: r.actorId, name: r.actorName }, act: r.act, target: r.target, why: r.why,
    kind: kindOfAct(r.act), category: r.kind, result: r.result, for: r.forId, sysCode: r.sysCode, ip: r.ip, changed: changedKeys(r.before, r.after),
    kinds: auditKindsOf(k), doc, docCompletes: auditDocCompletes(k),
    purge: purge && purge.docId && !purgeDocVisible(scope, asJson(r.purgeDoc)) ? { ...purge, docId: null } : purge,
    sec: secOf(r),
  };
}

const SEC_ACTS: readonly string[] = [ATTR_SECURITY_AUDIT.set, ATTR_SECURITY_AUDIT.reset];
/** 보안 감사 행의 전후 값 — before.sec · after.sec(collab sec-audit.ts가 쓴 모양)를 계약 모양으로 다시 읽는다 */
function secOf(r: RawRow): AuditListItem['sec'] {
  if (!SEC_ACTS.includes(r.act)) return null;
  const pick = (v: object | null) => attrSecurityFrom(asJson<Record<string, unknown>>(v)?.sec);
  return { before: pick(r.before), after: pick(r.after) };
}

/** CSV ‘내용 보충’ — 화면 꼬리와 같은 글(확정본 · 사전 반영 · ‘(종류) 항목 영구 삭제 · 근거 …’) */
function tailText(i: AuditListItem): string {
  if (i.docCompletes && i.doc) return i.doc.type === 'model' ? '확정본' : '사전 반영';
  if (i.purge) return `${i.purge.itemKindName ?? ''} 항목 영구 삭제 · 근거 ${i.purge.docId ?? '—'}`.trim();
  return '';
}

/** 키 순서와 무관한 JSON 글(객체 키는 정렬, 배열 순서는 그대로) — 바뀐 칸 비교용 */
const stableJson = (v: unknown): string => {
  if (v === undefined) return 'undefined';
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(stableJson).join(',')}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${stableJson(o[k])}`).join(',')}}`;
};

/**
 * 바뀐 칸 이름(F-1386 · BH-settings-005) — before · after 키 가운데 값이 실제로 다른 칸만(한쪽에만 있는 칸은 바뀐 칸).
 * 서비스가 같은 값까지 함께 넘겨도(예: 기관 정보 name · dictName) 바꾸지 않은 칸은 빠진다.
 */
export const changedKeys = (before: object | null, after: object | null): string[] => {
  const b = (before ?? {}) as Record<string, unknown>;
  const a = (after ?? {}) as Record<string, unknown>;
  return [...new Set([...Object.keys(b), ...Object.keys(a)])]
    .filter((k) => !Object.hasOwn(b, k) || !Object.hasOwn(a, k) || stableJson(b[k]) !== stableJson(a[k]))
    .sort();
};

/** 감사 로그 목록(읽기만 — 앱 계정은 audit에 SELECT · INSERT만). 감사 로그를 보는 행위는 기록하지 않는다 */
@Injectable()
export class AuditLogService {
  constructor(@InjectDb() private readonly db: Db) {}

  /** 서비스 재검사 — 가드(@Can('audit.view'))를 지나도 실행 직전에 다시(설계 §3 · §7). 목록 · 내보내기가 같은 판정(rules auditScopeOf) */
  private scopeOf(actor: Actor, action: string): AuditScopeR {
    const scope = auditScopeOf(baseCtx(), actor);
    if (scope.kind === 'none') {
      const who = permOf('audit.view').roles.map((r) => ROLE_NAME[r as keyof typeof ROLE_NAME]).join(' · ');
      const e = apiError('FORBIDDEN', { roles: who, action });
      throw new AppError(HttpStatus.FORBIDDEN, e.code, e.message);
    }
    return scope;
  }

  /** 목록 · 내보내기 공통 조건 — 범위 · 기간 · 종류 · 검색(같은 함수라 내보내기 행 = 목록 행) */
  private conds(scope: AuditScopeR, q: Pick<AuditListQuery, 'period' | 'kind' | 'words'> & Partial<Pick<AuditListQuery, 'act' | 'target'>>, now: Date) {
    const from = periodStart(q.period, now);
    // 기간은 at 하한 조건으로만 — 월 파티션 가지치기(하한보다 오래된 파티션을 읽지 않는다).
    // 상한 없음 — 서버 시각 뒤 기록도 숨기지 않는다(그래서 미리 만든 다음 달 같은 서버 시각 뒤 파티션은 읽는다 — 빈 파티션은 비용이 거의 없다)
    // 보는 사람 범위(T-P4-202 · F-003) — 전체는 조건 없음, 감리는 rules auditScopeFilter(관리 기록 · 담당 밖 · 승인 완료 아닌 문서 기록 제외)
    const inScope = auditScopeSql(scope);
    // 조건이 하나도 없을 수 있다(전체 범위 · 전체 기간)
    const inPeriod = and(inScope, from ? gte(t.at, from) : undefined);
    // 정확 일치(F-1529) — 내용 · 대상 글자 그대로(범위 · 기간 · 종류 · 검색과 AND)
    const matched = and(inPeriod, kindCond(q.kind), searchCond(q.words), q.act ? eq(t.act, q.act) : undefined, q.target ? eq(t.target, q.target) : undefined);
    return { from, inScope, inPeriod, matched };
  }

  /**
   * 감사 로그 내보내기(F-195 · T-P4-202 · D-150) — 목록과 같은 쿼리(기간 · 종류 · 검색) · 같은 범위 판정 · 같은 순서(최근 순), 커서 없이 맞은 행 전부(AUDIT_EXPORT_MAX까지).
   * 파일 첫 줄에 필터(목업 audit.html L-12 ‘파일 첫 줄에 기록’). 내보내기 자체를 감사에 남긴 뒤에만 파일을 준다(누가 · 어떤 필터 · 행 수).
   */
  /**
   * 내보내기(F-195 · D-150) + 나눠 받기(F-1421 · T-P6-201): 맞은 행 수와 그 조각을 한 시점(반복 읽기)에서. part 없음 + 상한 초과 = 422 AUDIT_EXPORT_TOO_MANY detail { total, max, parts },
   * part가 parts 밖 = 400 VALIDATION_FORMAT(field part). 조각마다 따로 감사(몇 번째 · 몇 개 중).
   */
  async exportCsv(
    actor: Actor, q: AuditListQuery, qText: string, ip: string | null, part: number | null = null, now: Date = new Date(),
    o: { anchor?: AuditExportAnchor | null; onAnchor?: (a: string) => void } = {},
  ): Promise<{ body: string; disposition: string; rows: number; anchor: string }> {
    const scope = this.scopeOf(actor, '감사 로그 내보내기');
    // 2번째 이후 조각은 첫 요청의 기준점이 있어야 같은 집합을 나눈다(TP6201-01)
    if (part != null && part > 1 && !o.anchor) throw anchorBad();
    // 기준점은 서버가 이 필터 · 이 사람 · 이 범위로 낸 것만(TP6201-RR1-01) — 다른 필터에 붙이거나 값을 바꾸면 400
    const bind: AuditAnchorBinding = { q: { period: q.period, kind: q.kind, words: q.words, act: q.act, target: q.target }, actorId: actor.id, scope: auditScopeDto(scope) };
    const key = auditAnchorKey();
    if (o.anchor && !verifyAuditExportAnchor(o.anchor, bind, key)) throw anchorBad();
    const { rows, total, anchor } = await this.db.transaction(
      async (tx) => {
        const a: AuditExportAnchor = o.anchor ?? { upto: String((await tx.select({ m: sql<string>`coalesce(max(${t.id}), 0)::text` }).from(t))[0]!.m), at: now };
        const anchorText = formatAuditExportAnchor(a, bind, key);
        o.onAnchor?.(anchorText);
        // 기간 시작은 기준 시각으로, 집합은 id ≤ 상한으로 고정(조각마다 같은 조건)
        const matched = and(this.conds(scope, q, a.at).matched, lte(t.id, sql`${a.upto}::bigint`));
        const n = (await tx.select({ n: sql<number>`count(*)::int` }).from(t).where(matched))[0]!.n;
        const parts = auditExportParts(n);
        if (part == null && n > AUDIT_EXPORT_MAX) throw fail('AUDIT_EXPORT_TOO_MANY', { total: n, max: AUDIT_EXPORT_MAX, parts }, { detail: { total: n, max: AUDIT_EXPORT_MAX, parts } satisfies AuditExportTooManyDetail });
        if (part != null && part > parts) throw partOutOfRange();
        const r = auditExportPartRange(part ?? 1);
        const list = await tx.select(ROW_SELECT).from(t).where(matched).orderBy(desc(t.at), desc(t.id)).limit(r.limit).offset(r.offset);
        return { rows: list.map((x) => toItem(x as RawRow, scope)), total: n, anchor: anchorText };
      },
      { isolationLevel: 'repeatable read', accessMode: 'read only' },
    );
    const parts = auditExportParts(total);
    const sd = auditScopeDto(scope);
    const flt = [
      AUDIT_PERIOD_NAME[q.period], q.kind && `종류 ${AUDIT_KIND_NAME[q.kind]}`, qText && `검색 ‘${qText}’`,
      q.act && `내용 ‘${q.act}’`, q.target && `대상 ‘${q.target}’`,
      sd.kind === 'auditor' && `감리 범위(${sd.systems ? sd.systems.join(' · ') : '기관 전체'} · 승인 완료 문서)`,
      part != null && `${parts}개 중 ${part}번째(전체 ${total}건)`,
    ].filter(Boolean).join(' · ');
    try {
      await this.db.transaction((tx) => insertAudit(tx, {
        actor: { id: actor.id, name: actor.name }, ip, ...exportRecordScope(scope), act: AUDIT_EXPORT_ACT, target: `감사 로그 ${rows.length}건`, why: flt, before: null,
        after: { filter: flt, rows: rows.length, scope: sd.kind, ...(part != null ? { part, parts, total, anchor } : {}) },
      }));
    } catch {
      throw fail('SERVER_AUDIT_FAILED', { verb: '내보내기' });
    }
    const lines = rows.map((r) => [
      r.at, r.actor.name ?? '', r.actor.id ?? '', r.kinds.map((k) => AUDIT_KIND_NAME[k]).join(' · '), r.act, r.target, r.why, r.category === 'admin' ? '관리' : '업무',
      AUDIT_RESULT_NAME[r.result] ?? r.result, r.for ?? '', r.sysCode ?? '', r.ip ?? '',
      r.doc ? AUDIT_DOC_TYPE_NAME[r.doc.type] ?? r.doc.type : '', r.doc ? AUDIT_DOC_STEP_NAME[r.doc.step] ?? r.doc.step : '', tailText(r),
    ]);
    const body = `\ufeff${[csvCell(`필터: ${flt}`), ...[AUDIT_EXPORT_HEAD, ...lines].map((l) => l.map(csvCell).join(','))].join('\r\n')}\r\n`;
    const tail = part != null ? `_${part}-${parts}` : '';
    return { body, disposition: attachment(`감사로그_${AUDIT_PERIOD_NAME[q.period].replace(/ /g, '')}_${rows.length}건${tail}.csv`), rows: rows.length, anchor };
  }

  async list(actor: Actor, q: AuditListQuery, now: Date = new Date()): Promise<AuditListPage> {
    const scope = this.scopeOf(actor, '감사 로그 조회');
    const { from, inScope, inPeriod, matched } = this.conds(scope, q, now);
    const page = q.cursor ? and(matched, sql`(${t.at}, ${t.id}) < (${q.cursor.at}::timestamptz, ${q.cursor.id}::bigint)`)! : matched;

    // 목록과 수를 한 시점에서 — 읽기 전용 · 반복 읽기 트랜잭션
    return this.db.transaction(
      async (tx) => {
        const rows = await tx
          .select(ROW_SELECT)
          .from(t)
          .where(page)
          .orderBy(desc(t.at), desc(t.id))
          .limit(q.limit + 1);
        const count = async (w: SQL | undefined) => (await tx.select({ n: sql<number>`count(*)::int` }).from(t).where(w))[0]!.n;
        const counts = {
          inPeriod: await count(inPeriod),
          matched: await count(matched),
          older: from ? await count(and(inScope, lt(t.at, from))) : 0,
        };
        const more = rows.length > q.limit;
        const items = rows.slice(0, q.limit).map((r) => toItem(r as RawRow, scope));
        const last = items[items.length - 1];
        return { items, nextCursor: more && last ? encodeAuditCursor({ at: last.at, id: last.id, f: auditFilterFingerprint(q) }) : null, counts, scope: auditScopeDto(scope) };
      },
      { isolationLevel: 'repeatable read', accessMode: 'read only' },
    );
  }
}

/**
 * 내보내기 감사 기록의 열람 범위 = 내보낸 사람의 조회 범위(TP4202-R01 · R-12 · F-003) — 검색어 · 건수가 더 좁은 감리에게 새지 않게.
 * 전체 범위(기관 관리)의 내보내기 = 기관 관리 기록(admin, 감리 조회 제외 — F-003과 같은 규칙).
 * 감리 한 시스템 범위 = 그 시스템 코드(auditScopeSql이 그 시스템을 담당하는 감리에게만 보인다).
 * 감리 여러 시스템 · 기관 전체 범위 = sys_code 한 칸으로 ‘담당 ⊇ 범위’를 나타낼 수 없으므로 기관 관리 기록(감리에게 숨김 — 새지 않는 쪽).
 */
function exportRecordScope(scope: AuditScopeR): { kind: 'admin' | 'work'; sysCode: string | null } {
  if (scope.kind === 'auditor' && scope.systems !== 'all' && scope.systems.length === 1) return { kind: 'work', sysCode: scope.systems[0]! };
  return { kind: 'admin', sysCode: null };
}
