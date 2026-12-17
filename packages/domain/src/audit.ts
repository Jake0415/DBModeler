/**
 * 감사 쓰기 계약 — 입력 타입 · 같은 트랜잭션 규칙 · 바뀐 칸만 담는 도우미 (T-P1-03b)
 * 기준: 백엔드 구성안 §4.1(추가만 · 월 파티션 · 5년) · §13.5(감사는 업무 변경과 같은 트랜잭션) · §13.6(감사 행 칸)
 *
 * ## 같은 트랜잭션 규칙
 * 1. 감사 쓰기는 **업무 변경을 커밋하는 트랜잭션 핸들**로 한다 — 그래서 `AuditWriter.write`는 트랜잭션을 첫 인자로
 *    받고 기본값이 없다. 업무가 롤백되면 감사도 함께 사라지고, 감사 쓰기가 실패하면 업무도 커밋되지 않는다.
 *    로그인(세션 만들기 · 실패 횟수 초기화) · 비밀번호 변경(해시 · 임시 해제 · 세션 교체)도 예외 없이 같다.
 * 2. 예외 — 거부(denied) · 실패(failed) 결과: 같이 커밋되는 상태 변경이 있으면(로그인 실패 → 실패 횟수 · 잠금)
 *    그 트랜잭션에 쓴다. 업무 트랜잭션이 롤백되는 경우(권한 거부 403 · 업무 오류)는 롤백 **뒤에** 짧은 자체 트랜잭션으로
 *    쓴다 — 롤백되는 트랜잭션 안에 쓰면 기록이 함께 사라진다. 판정은 `auditTxFor`.
 * 3. 감사 행은 추가만 한다(UPDATE · DELETE 없음 — DB 권한 회수는 T-P1-17).
 */

/** 관리/업무 구분 — 감리 열람 범위(29 R-12) */
export const AUDIT_KINDS = ['admin', 'work'] as const;
export type AuditKind = (typeof AUDIT_KINDS)[number];

/** 결과 — 성공 · 권한 거부 · 실패 */
export const AUDIT_RESULTS = ['ok', 'denied', 'failed'] as const;
export type AuditResult = (typeof AUDIT_RESULTS)[number];

/** jsonb에 담기는 값 */
export type AuditValue = string | number | boolean | null | AuditValue[] | { [key: string]: AuditValue };
/** 전후 값 — 바뀐 칸만 (auditDiff로 만든다) */
export type AuditValues = { [key: string]: AuditValue };
/** auditDiff 입력 — undefined 칸은 없는 칸으로 본다 */
export type AuditRecord = { [key: string]: AuditValue | undefined };

/** 불변 실행자 ID + 당시 이름. 시스템 작업 · 로그인 전 실패는 null */
export interface AuditActor {
  id: string;
  name: string;
}

/** AuditService.write 입력 (설계 §13.6 감사 행) */
export interface AuditWriteInput {
  /** 행위 — 예: '로그인', '역할 변경' */
  act: string;
  /** 대상 키 — 기본 '' */
  target?: string;
  /** 사유 — 기본 '' */
  why?: string;
  /** 기본 'work' */
  kind?: AuditKind;
  /** 기본 'ok' */
  result?: AuditResult;
  actor: AuditActor | null;
  /** 대리였다면 원 담당자 ID */
  for?: string | null;
  /** 시스템 범위 — 감리 열람 범위 판정용 */
  sysCode?: string | null;
  ip?: string | null;
  /** 바뀐 칸의 이전 값 — 새로 만들기면 null */
  before?: AuditValues | null;
  /** 바뀐 칸의 새 값 — 지우기면 null */
  after?: AuditValues | null;
}

/**
 * 감사 쓰기 서명 — 트랜잭션 핸들 필수(기본값 없음). BE `AuditService`가 이 모양을 구현한다.
 * `Tx`는 DB 계층의 트랜잭션 타입(drizzle 트랜잭션)이다 — domain은 DB를 모른다.
 */
export interface AuditWriter<Tx> {
  write(tx: Tx, input: AuditWriteInput): Promise<void>;
}

/** 결과별 기본 트랜잭션 — business: 업무 변경과 같은 트랜잭션, own: 롤백 뒤 자체 트랜잭션 */
export type AuditTx = 'business' | 'own';
export const AUDIT_TX_RULE: Readonly<Record<AuditResult, AuditTx>> = { ok: 'business', denied: 'own', failed: 'own' };

/** 어느 트랜잭션에 쓸지 — 거부 · 실패라도 같이 커밋되는 상태 변경이 있으면 그 트랜잭션 */
export function auditTxFor(result: AuditResult, opts: { businessCommits: boolean }): AuditTx {
  if (result !== 'ok' && opts.businessCommits) return 'business';
  return AUDIT_TX_RULE[result];
}

/** 민감 칸 — 바뀐 것만 알리고 값은 남기지 않는다 */
export const AUDIT_REDACTED = '(가림)';
/**
 * 민감 키 — 키를 소문자로 바꾸고 `_` · `-`를 뺀 뒤, 이 목록(같은 방식으로 바꾼 것)과 같거나 그것으로 끝나면 민감 칸.
 * 예: pw_hash · PW_HASH · password_hash · newPassword · accessToken · refresh_token · clientSecret.
 * 저장 경계(packages/db auditRow)도 같은 규칙으로 한 번 더 가린다 — 둘이 같은지는 packages/db/test/audit.test.ts가 확인한다.
 */
export const AUDIT_REDACT_KEYS: readonly string[] = ['pwHash', 'password', 'passwordHash', 'token', 'secret'];

const normKey = (k: string) => k.toLowerCase().replace(/[_-]/g, '');
const SECRET_SUFFIXES = AUDIT_REDACT_KEYS.map(normKey);

/** 감사에 값을 남기지 않을 키인가(대소문자 · `_` · `-` 변형, 접미 포함) */
export function isAuditSecretKey(key: string): boolean {
  const k = normKey(key);
  return k.length > 0 && SECRET_SUFFIXES.some((s) => k.endsWith(s));
}

/** 깊이 상관없이(배열 안 객체 포함) 민감 칸 값을 AUDIT_REDACTED로 바꾼 사본. 입력은 바꾸지 않는다 */
export function auditRedact(v: AuditValues): AuditValues;
export function auditRedact(v: AuditValue): AuditValue;
export function auditRedact(v: AuditValue): AuditValue {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map((x) => auditRedact(x));
  const out: AuditValues = {};
  for (const [k, x] of Object.entries(v)) if (x !== undefined) out[k] = isAuditSecretKey(k) ? AUDIT_REDACTED : auditRedact(x);
  return out;
}

function same(a: AuditValue, b: AuditValue): boolean {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => same(v, b[i] as AuditValue));
  const oa = a as { [k: string]: AuditValue };
  const ob = b as { [k: string]: AuditValue };
  const ka = Object.keys(oa).filter((k) => oa[k] !== undefined);
  const kb = Object.keys(ob).filter((k) => ob[k] !== undefined);
  return ka.length === kb.length && ka.every((k) => k in ob && same(oa[k] as AuditValue, ob[k] as AuditValue));
}

function defined(r: AuditRecord): AuditValues {
  const out: AuditValues = {};
  for (const [k, v] of Object.entries(r)) if (v !== undefined) out[k] = v;
  return auditRedact(out);
}

/**
 * 전후 값에서 바뀐 칸만 남긴다. 같은 값 칸은 빼고, 바뀐 것이 없으면 null(전후를 담지 않는다).
 * 새로 만들기 = before null, 지우기 = after null. 민감 칸(isAuditSecretKey — 깊이 · 배열 안 포함)은 값 대신 AUDIT_REDACTED.
 * 비교는 가리기 전 값으로 한다(민감 칸만 바뀌어도 바뀐 칸으로 남는다).
 */
export function auditDiff(
  before: AuditRecord | null,
  after: AuditRecord | null,
): { before: AuditValues | null; after: AuditValues | null } | null {
  if (before === null && after === null) return null;
  if (before === null) return { before: null, after: defined(after!) };
  if (after === null) return { before: defined(before), after: null };
  const b: AuditValues = {};
  const a: AuditValues = {};
  let changed = false;
  for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const vb = before[k];
    const va = after[k];
    if (vb === undefined && va === undefined) continue;
    if (vb !== undefined && va !== undefined && same(vb, va)) continue;
    changed = true;
    if (vb !== undefined) b[k] = vb;
    if (va !== undefined) a[k] = va;
  }
  return changed ? { before: auditRedact(b), after: auditRedact(a) } : null;
}

/**
 * 감사 로그 내보내기 한 번의 최대 행 수(F-195 · D-150 — apps/api 상수를 옮김) · 나눠 받기(F-1421 — T-P6-102 계약 자리, 구현은 201 · 401).
 * 계약: 맞은 행이 상한을 넘고 part가 없으면 422 AUDIT_EXPORT_TOO_MANY detail { total, max, parts } — 화면은 안내 문구 + [n번째 받기]를 보인다.
 * part = 1 ~ parts(최근 순 — 1번째가 가장 최근 1만 행). parts 밖이면 400 VALIDATION_FORMAT(field part). 각 조각 내보내기는 따로 감사(필터 · 행 수 · 몇 번째).
 */
export const AUDIT_EXPORT_MAX = 10_000;
export interface AuditExportTooManyDetail { total: number; max: number; parts: number }
export const auditExportParts = (total: number): number => Math.max(1, Math.ceil(total / AUDIT_EXPORT_MAX));
export function auditExportPartRange(part: number): { offset: number; limit: number } {
  if (!Number.isInteger(part) || part < 1) throw new RangeError(`part는 1 이상 정수: ${part}`);
  return { offset: (part - 1) * AUDIT_EXPORT_MAX, limit: AUDIT_EXPORT_MAX };
}
