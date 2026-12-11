/**
 * 데이터 타입 · 축약명 · 타입 요청 계약(T-P3-401 · SC-19) — 형 · 본문 파서 · 문구. 순수.
 * 기준: 목업 datatypes.html · assets/app.js 484 ~ 620줄, docs/ux/27-datatype-abbreviation.md §6 · §8. 결재를 거치지 않고 바로 반영된다.
 * 조각 = contract/fragments/datatypes.openapi.json(시스템별 매핑 읽기 · 저장은 catalog.openapi.json), 판정 = @neodb/rules datatype · type-map,
 * 표 = types.logical_types · type_maps · type_log · type_requests(0031).
 */
import { DBMS_LIST, SYSTEM_CODE_RE, TYPE_SCOPE_COMMON, type Dbms, type TypeArg, type TypeKind, type TypeStatus } from './catalog.js';
import type { NotifyText } from './notify.js';

export const TYPE_KINDS = ['std', 'add', 'dbms'] as const satisfies readonly TypeKind[];
export const TYPE_ARGS = ['n', 'p,s', 'f', ''] as const satisfies readonly TypeArg[];
export const TYPE_STATUSES = ['사용', '중지'] as const satisfies readonly TypeStatus[];
/** 화면 이름 — 목업 TYPE_KIND · TYPE_ARG · stTag */
export const TYPE_KIND_NAME: Readonly<Record<TypeKind, string>> = { std: '표준', add: '추가', dbms: 'DBMS 전용' };
export const TYPE_ARG_NAME: Readonly<Record<TypeArg, string>> = { n: '길이 (n)', 'p,s': '정밀도 · 소수점 (p,s)', f: '초 아래 자릿수 (0~9)', '': '없음' };
export const TYPE_STATUS_NAME: Readonly<Record<TypeStatus, string>> = { 사용: '사용', 중지: '사용 중지' };

/** 글자 수(목업 maxlength · 표 칸) · 상세에 싣는 직접 고른 속성 · 변경 기록 수 · 이력 한 쪽 */
export const TYPE_LIMITS = Object.freeze({ name: 30, phys: 60, description: 100, why: 500, where: 200, direct: 10, detailLog: 8, log: 50, logMax: 200 });
export const TYPE_AB_RE = /^[A-Z]{1,3}$/;
/** 아무것도 바꾸지 않았을 때의 타입 규칙 판(목업 typeVer 기본값) — types.type_log에 행이 없으면 이 판 */
export const TYPE_RULE_BASE_VER = 1;

/* ---------- 변경 기록 ---------- */

/** rename = 옮기면서 바뀐 도메인 이름(옮기기와 함께 적는 둘째 줄) · map = 시스템별 매핑 저장 · reject = 타입 요청 거절 */
export const TYPE_LOG_ACTS = ['add', 'edit', 'move', 'promote', 'stop', 'reuse', 'map', 'rename', 'reject'] as const;
export type TypeLogAct = (typeof TYPE_LOG_ACTS)[number];
export const TYPE_LOG_ACT_NAME: Readonly<Record<TypeLogAct, string>> = {
  add: '등록', edit: '수정', move: '새 축약명으로 옮기기', promote: '표준으로 올리기', stop: '사용 중지', reuse: '다시 사용', map: '시스템 매핑 저장', rename: '도메인 이름 변경(축약명 옮김)', reject: '요청 거절',
};
/** 타입 규칙 판을 하나 올리는 동작 — 물리 타입이 달라질 수 있는 것 모두(설계 §13.7: 산출물에 적은 판이 같으면 결과가 같다 → 매핑 저장도 올린다) */
export const TYPE_LOG_BUMPS: readonly TypeLogAct[] = ['add', 'edit', 'move', 'promote', 'stop', 'reuse', 'map'];
/** 감사 act — 목업 audit() `데이터 타입 — ${act}`, 도메인 이름은 사전 일이라 따로 */
export const typeAuditAct = (a: TypeLogAct): string => `${a === 'rename' ? '사전' : '데이터 타입'} — ${TYPE_LOG_ACT_NAME[a]}`;

/* ---------- 타입 요청 ---------- */

/** open 대기 · registered 등록 · rejected 거절 · withdrawn 요청자가 회수 */
export const TYPE_REQUEST_STATES = ['open', 'registered', 'rejected', 'withdrawn'] as const;
export type TypeRequestState = (typeof TYPE_REQUEST_STATES)[number];
export const TYPE_REQUEST_STATE_NAME: Readonly<Record<TypeRequestState, string>> = { open: '대기', registered: '등록', rejected: '거절', withdrawn: '회수' };
export const TYPE_REQUEST_ID_RE = /^TR-\d{4}-\d{4,}$/;
export const typeRequestNo = (year: number, seq: number): string => `TR-${year}-${String(seq).padStart(4, '0')}`;

/* ---------- 409 CONFLICT_STATE ---------- */

export const TYPE_CONFLICTS = [
  'in_use', 'in_use_ab', 'in_use_arg', 'unused', 'retired', 'status', 'moved', 'dbms_promote', 'std_promote', 'domain_exists', 'domain_reserved', 'domain_common', 'request_closed', 'request_system',
] as const;
export type TypeConflict = (typeof TYPE_CONFLICTS)[number];
/** 응답 message — 쓰는 곳 수는 싣지 않는다(볼 수 없는 것까지 센 서버 판정이라 수가 새지 않게 — R-28) */
export const TYPE_CONFLICT_MSG: Readonly<Record<TypeConflict, string>> = {
  in_use: '사용 중지하지 않았습니다. 쓰는 곳이 있습니다. 쓰는 곳을 먼저 정리하세요',
  in_use_ab: '저장하지 않았습니다. 쓰는 곳이 있는 축약명은 바꿀 수 없습니다. [새 축약명으로 옮기기]를 쓰세요',
  in_use_arg: '저장하지 않았습니다. 쓰는 곳이 있으면 인자를 바꿀 수 없습니다. 인자를 되돌리고 다시 저장하세요',
  unused: '옮기지 않았습니다. 쓰는 곳이 없는 타입입니다. [수정]에서 축약명을 바꾸세요',
  retired: '저장하지 않았습니다. 사용 중지한 타입입니다. 목록을 새로고침하세요',
  status: '저장하지 않았습니다. 이미 그 상태입니다. 목록을 새로고침하세요',
  moved: '저장하지 않았습니다. 옮긴 축약명은 다시 쓸 수 없습니다. 새 축약명을 쓰세요',
  dbms_promote: '표준으로 올리지 않았습니다. DBMS 전용 타입은 모든 DBMS의 물리 타입이 없습니다. 추가 타입으로 등록하세요',
  std_promote: '표준으로 올리지 않았습니다. 이미 표준 타입입니다. 목록을 새로고침하세요',
  domain_exists: '옮기지 않았습니다. 바뀔 도메인 이름이 이미 있습니다. 다른 축약명을 고르세요',
  domain_reserved: '옮기지 않았습니다. 이름이 바뀔 도메인이 결재 중입니다. 결재가 끝난 뒤 다시 하세요',
  domain_common: '옮기지 않았습니다. 공통표준 도메인의 이름은 기관에서 바꿀 수 없습니다. 추가 타입을 새로 등록하세요',
  request_closed: '처리하지 않았습니다. 이미 끝난 요청입니다. 목록을 새로고침하세요',
  request_system: '등록하지 않았습니다. 요청한 시스템에서 쓸 수 없는 적용 범위입니다. 기관 공통이나 그 시스템 전용으로 고르세요',
};

/* ---------- 요청 본문 ---------- */

export interface TypeUpdateBody {
  ab: string;
  name: string;
  arg: TypeArg;
  /** 빈 칸은 싣지 않는다 — 그 DBMS는 ‘매핑 없음’ */
  phys: Partial<Record<Dbms, string>>;
  description: string;
  why: string;
}
export interface TypeCreateBody extends TypeUpdateBody {
  kind: TypeKind;
  /** DBMS 전용일 때만 */
  dbms: Dbms | null;
  scope: string;
  /** 타입 요청에서 [등록하기] — 같은 트랜잭션에서 요청을 닫는다 */
  requestId: string | null;
  /** 화면이 본 그 요청의 rev — requestId가 있으면 필수, 없으면 null. 그사이 바뀌었으면 409 CONFLICT_STALE_REVISION */
  requestRev: number | null;
}
export interface TypeMoveBody { to: string; why: string }
export interface TypeStatusBody { status: TypeStatus; why: string }
export interface TypeRequestBody { system: string; phys: string; where: string; why: string }
export type TypeImpactBody =
  | { act: 'add'; kind: TypeKind; dbms: Dbms | null; scope: string; phys: Partial<Record<Dbms, string>> }
  | { act: 'edit'; ab: string; phys: Partial<Record<Dbms, string>> }
  | { act: 'move' | 'promote'; ab: string; to: string }
  | { act: 'stop'; ab: string };

type Check<T> = { ok: true; value: T } | { ok: false; field: string };
type Read = (v: unknown, o: Readonly<Record<string, unknown>>) => unknown;
const BAD = Symbol('bad');
const text = (max: number, empty = false): Read => (v) => (typeof v !== 'string' || v.trim().length > max || (!empty && !v.trim()) ? BAD : v.trim());
const oneOf = (xs: readonly unknown[]): Read => (v) => (xs.includes(v) ? v : BAD);
const match = (re: RegExp): Read => (v) => (typeof v === 'string' && re.test(v) ? v : BAD);
/** 칸을 하나씩 읽는다 — 모르는 칸이 있거나 하나라도 틀리면 그 칸 이름 */
function readBody<T>(v: unknown, spec: Readonly<Record<string, Read>>): Check<T> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return { ok: false, field: 'body' };
  const o = v as Record<string, unknown>;
  const x = Object.keys(o).find((k) => !Object.hasOwn(spec, k));
  if (x) return { ok: false, field: x };
  const out: Record<string, unknown> = {};
  for (const [k, read] of Object.entries(spec)) {
    const r = read(o[k], o);
    if (r === BAD) return { ok: false, field: k };
    out[k] = r;
  }
  return { ok: true, value: out as T };
}
const phys: Read = (v) => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return BAD;
  const out: Partial<Record<Dbms, string>> = {};
  for (const [d, t] of Object.entries(v)) {
    if (!(DBMS_LIST as readonly string[]).includes(d) || typeof t !== 'string' || t.trim().length > TYPE_LIMITS.phys) return BAD;
    if (t.trim()) out[d as Dbms] = t.trim();
  }
  return out;
};
const ab = match(TYPE_AB_RE);
const why = text(TYPE_LIMITS.why);
const UPDATE = { ab, name: text(TYPE_LIMITS.name), arg: oneOf(TYPE_ARGS), phys, description: text(TYPE_LIMITS.description, true), why };
const TARGET: Readonly<Record<string, Read>> = {
  kind: oneOf(TYPE_KINDS),
  dbms: (v, o) => (o.kind === 'dbms' ? ((DBMS_LIST as readonly unknown[]).includes(v) ? v : BAD) : v == null ? null : BAD),
  scope: (v, o) => (v === TYPE_SCOPE_COMMON || (o.kind !== 'std' && typeof v === 'string' && SYSTEM_CODE_RE.test(v)) ? v : BAD),
};

/** POST /types 본문 — 축약명 길이 · 겹침은 rules typeCreateProblems */
export const checkTypeCreateBody = (v: unknown): Check<TypeCreateBody> =>
  readBody(v, { ...TARGET, ...UPDATE, requestId: (x) => (x == null ? null : typeof x === 'string' && TYPE_REQUEST_ID_RE.test(x) ? x : BAD), requestRev: (x, o) => (o.requestId == null ? (x == null ? null : BAD) : Number.isSafeInteger(x) && (x as number) >= 1 ? x : BAD) });
/** PUT /types/{ab} 본문 — 종류 · 대상 DBMS · 적용 범위는 바꿀 수 없다(BH-datatypes-022) */
export const checkTypeUpdateBody = (v: unknown): Check<TypeUpdateBody> => readBody(v, UPDATE);
/** POST /types/{ab}/move · /promote 본문 */
export const checkTypeMoveBody = (v: unknown): Check<TypeMoveBody> => readBody(v, { to: ab, why });
/** POST /types/{ab}/status 본문 */
export const checkTypeStatusBody = (v: unknown): Check<TypeStatusBody> => readBody(v, { status: oneOf(TYPE_STATUSES), why });
/** POST /type-requests 본문 */
export const checkTypeRequestBody = (v: unknown): Check<TypeRequestBody> =>
  readBody(v, { system: match(SYSTEM_CODE_RE), phys: text(TYPE_LIMITS.phys), where: text(TYPE_LIMITS.where, true), why });
/** POST /type-requests/{id}/reject 본문 */
export const checkTypeWhyBody = (v: unknown): Check<{ why: string }> => readBody(v, { why });

const IMPACT: Readonly<Record<string, Readonly<Record<string, Read>>>> = { add: { ...TARGET, phys }, edit: { ab, phys }, move: { ab, to: ab }, promote: { ab, to: ab }, stop: { ab } };
/** POST /type-impacts 본문 — act마다 받는 칸이 다르다 */
export function checkTypeImpactBody(v: unknown): Check<TypeImpactBody> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return { ok: false, field: 'body' };
  const act = (v as Record<string, unknown>).act;
  if (typeof act !== 'string' || !Object.hasOwn(IMPACT, act)) return { ok: false, field: 'act' };
  return readBody(v, { act: oneOf([act]), ...IMPACT[act] });
}

/** GET /type-log 쿼리 — cursor = 앞 응답의 nextCursor(기록 id) */
export function parseTypeLogQuery(p: Readonly<Record<string, unknown>>): Check<{ limit: number; cursor: number | null }> {
  const int = (v: unknown) => (typeof v === 'string' && /^[1-9]\d{0,14}$/.test(v) ? Number(v) : null);
  const limit = p.limit === undefined ? TYPE_LIMITS.log : int(p.limit);
  if (limit === null || limit > TYPE_LIMITS.logMax) return { ok: false, field: 'limit' };
  const cursor = p.cursor === undefined ? null : int(p.cursor);
  return p.cursor !== undefined && cursor === null ? { ok: false, field: 'cursor' } : { ok: true, value: { limit, cursor } };
}

/* ---------- 알림 문구(종류 dict) — 목업 datatypes.html 223 · 315 · 330줄 ---------- */

type Req = { id: string; phys: string; why: string };
const HREF = '/datatypes#reqs';
/** 요청 → 처리할 수 있는 DA */
export const typeRequestedText = (r: Req, byName: string, sysName: string): NotifyText => ({ title: `타입 추가 요청 ${r.id} — ${byName}: ${r.phys}`, body: `${sysName} · ${r.why}`, href: HREF });
/** 등록 → 요청자 */
export const typeRegisteredText = (r: Pick<Req, 'id'>, t: { ab: string; name: string }, sysName: string): NotifyText => ({
  title: `타입 추가 요청 ${r.id} 등록됨 — ${t.ab} ${t.name}`,
  body: `${sysName}에서 쓸 수 있습니다. 모델의 도메인 칸 목록에서 고르세요`,
  href: HREF,
});
/** 거절 → 요청자 */
export const typeRejectedText = (r: Pick<Req, 'id'>, why: string): NotifyText => ({ title: `타입 추가 요청 ${r.id} 거절`, body: why, href: HREF });
