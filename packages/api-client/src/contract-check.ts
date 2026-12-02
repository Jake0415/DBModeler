/**
 * API 계약 검사 — 순수 함수(파일 · 프로세스를 건드리지 않는다). 규칙: docs/arch/05-api-contract.md §3.
 * `npm run api:check -- <문서>` · `npm run api:generate`가 이 함수로 OpenAPI 문서를 검사한다.
 * 권한 id(PERMS)와 오류 코드(domain)는 ctx로 받는다 — 시험에서 바꿔 넣을 수 있게.
 */

export const HTTP_METHODS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'] as const;
export type HttpMethod = (typeof HTTP_METHODS)[number];

/** 로그인 없이 부르는 엔드포인트(로그인 · 비밀번호 찾기 등) */
export const PUBLIC_PERM = '@public';
/** 로그인만 있으면 되는 엔드포인트(내 정보 · 로그아웃 등) — 권한 id 없음 */
export const SESSION_PERM = '@session';
export const API_PREFIX = '/api/v1/';
/**
 * operationId 이름 규칙 — 소문자로 시작하는 camelCase({모듈}{동사}{대상}, 예 dictionaryListTerms).
 * 약어도 한 단어처럼(getHtml · userId), 숫자는 단어 끝에(areasGetV2). 생성기가 타입 이름(`{Id}Data`)을
 * 첫 글자만 대문자로 바꿔 만들도록 — 연속 대문자 · 숫자 뒤 소문자는 생성기가 다르게 바꿔(getHTML → GetHtml) 표가 어긋난다.
 */
export const OPERATION_ID_PATTERN = /^[a-z]+(?:[A-Z](?:[a-z]+|(?=[0-9]|$))|[0-9]+(?=[A-Z]|$))*$/;

export interface ContractContext {
  /** packages/rules PERM_IDS */
  permIds: readonly string[];
  /** packages/domain ERROR_CODES */
  errorCodes: readonly string[];
  /** 오류 코드 → 기본 HTTP 상태(packages/domain httpStatusOf) */
  statusOf: (code: string) => number;
}

export interface ContractViolation {
  /** 어디 — `GET /api/v1/x (operationId)` 또는 `문서` */
  where: string;
  /** 무엇이 틀렸는지(한국어) */
  reason: string;
}

export interface OperationEntry {
  method: Uppercase<HttpMethod>;
  path: string;
  op: Record<string, unknown>;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

/** 문서의 operation을 경로 · 메서드 순서대로(문서에 적힌 순서) 뽑는다 */
export function listOperations(doc: unknown): OperationEntry[] {
  if (!isObj(doc) || !isObj(doc.paths)) return [];
  const out: OperationEntry[] = [];
  for (const [path, item] of Object.entries(doc.paths)) {
    if (!isObj(item)) continue;
    for (const m of HTTP_METHODS) {
      const op = item[m];
      if (isObj(op)) out.push({ method: m.toUpperCase() as Uppercase<HttpMethod>, path, op });
    }
  }
  return out;
}

/** `#/components/responses/X` 같은 문서 안 참조를 한 단계 따라간다 */
function deref(doc: Obj, v: unknown): unknown {
  if (!isObj(v) || typeof v.$ref !== 'string' || !v.$ref.startsWith('#/')) return v;
  let cur: unknown = doc;
  for (const seg of v.$ref.slice(2).split('/')) cur = isObj(cur) ? cur[seg.replaceAll('~1', '/').replaceAll('~0', '~')] : undefined;
  return cur;
}

/** 오류 응답 예시에 적힌 code 값들 — content의 example · examples.*.value */
function exampleCodes(doc: Obj, response: unknown): string[] {
  const r = deref(doc, response);
  if (!isObj(r) || !isObj(r.content)) return [];
  const codes: string[] = [];
  for (const media of Object.values(r.content)) {
    if (!isObj(media)) continue;
    const values: unknown[] = [media.example];
    if (isObj(media.examples)) {
      for (const ex of Object.values(media.examples)) {
        const e = deref(doc, ex);
        values.push(isObj(e) ? e.value : undefined);
      }
    }
    for (const value of values) if (isObj(value) && typeof value.code === 'string') codes.push(value.code);
  }
  return codes;
}

/** 응답 표에 그 HTTP 상태를 받는 칸이 있는가 — 정확한 값 · `4XX` 같은 범위 · default */
const hasStatus = (responses: Obj, status: number) =>
  Object.hasOwn(responses, String(status)) || Object.hasOwn(responses, `${String(status)[0]}XX`) || Object.hasOwn(responses, 'default');

const isErrorStatus = (key: string) => key === 'default' || /^[45]/.test(key);

/** OpenAPI 문서를 계약 규칙으로 검사한다. 위반이 없으면 빈 배열 */
export function checkContract(doc: unknown, ctx: ContractContext): ContractViolation[] {
  if (!isObj(doc)) return [{ where: '문서', reason: 'JSON 객체가 아닙니다' }];
  const v: ContractViolation[] = [];
  const perms = new Set(ctx.permIds);
  const codes = new Set(ctx.errorCodes);

  if (typeof doc.openapi !== 'string' || !doc.openapi.startsWith('3.1.')) {
    v.push({ where: '문서', reason: `openapi 판이 3.1.x가 아닙니다(받은 값: ${JSON.stringify(doc.openapi ?? null)})` });
  }
  const ops = listOperations(doc);
  if (ops.length === 0) {
    v.push({ where: '문서', reason: 'operation이 하나도 없습니다 — 빈 문서입니다' });
    return v;
  }

  const seenIds = new Map<string, string>();
  for (const { method, path, op } of ops) {
    const id = typeof op.operationId === 'string' ? op.operationId : undefined;
    const where = `${method} ${path}${id ? ` (${id})` : ''}`;
    const add = (reason: string) => v.push({ where, reason });

    if (!path.startsWith(API_PREFIX)) add(`경로가 ${API_PREFIX}로 시작하지 않습니다(운영 점검 경로는 문서에서 뺀다)`);

    // operationId
    if (id === undefined) add('operationId가 없습니다');
    else if (!OPERATION_ID_PATTERN.test(id)) add(`operationId 「${id}」가 이름 규칙(소문자로 시작하는 camelCase · 약어도 한 단어처럼 · 숫자는 단어 끝)에 맞지 않습니다`);
    else if (seenIds.has(id)) add(`operationId 「${id}」가 「${seenIds.get(id)}」와 겹칩니다`);
    else seenIds.set(id, `${method} ${path}`);

    // x-perm
    const perm = op['x-perm'];
    if (perm === undefined) add(`x-perm이 없습니다 — 권한 id를 적거나, 공개면 "${PUBLIC_PERM}", 로그인만 필요하면 "${SESSION_PERM}"`);
    else if (typeof perm === 'string') {
      if (perm !== PUBLIC_PERM && perm !== SESSION_PERM && !perms.has(perm)) add(`x-perm 「${perm}」은 packages/rules PERMS에 없는 권한 id입니다`);
    } else if (Array.isArray(perm)) {
      if (perm.length === 0) add('x-perm이 빈 배열입니다 — 권한 id를 하나 이상 적습니다');
      for (const p of perm) if (typeof p !== 'string' || !perms.has(p)) add(`x-perm 배열의 「${String(p)}」은 packages/rules PERMS에 없는 권한 id입니다`);
    } else add('x-perm 값의 모양이 틀렸습니다 — 권한 id 문자열 · 권한 id 배열 · "@public" · "@session" 중 하나');

    // x-errors
    const errors = op['x-errors'];
    const responses = isObj(op.responses) ? op.responses : {};
    let listed: Set<string> | undefined;
    if (errors === undefined) add('x-errors가 없습니다 — 이 operation이 돌려줄 수 있는 오류 코드를 적습니다(없으면 [])');
    else if (!Array.isArray(errors) || errors.some((e) => typeof e !== 'string')) add('x-errors는 오류 코드 문자열 배열이어야 합니다');
    else {
      listed = new Set(errors as string[]);
      for (const code of errors as string[]) {
        if (!codes.has(code)) add(`x-errors 「${code}」는 packages/domain 오류 코드가 아닙니다`);
        else if (!hasStatus(responses, ctx.statusOf(code))) add(`x-errors 「${code}」(HTTP ${ctx.statusOf(code)})에 맞는 응답 ${ctx.statusOf(code)}이 responses에 없습니다`);
      }
    }

    // 성공 응답 · 오류 응답 예시
    if (!Object.keys(responses).some((k) => /^2/.test(k))) add('성공 응답(2xx)이 없습니다');
    for (const [status, response] of Object.entries(responses)) {
      if (!isErrorStatus(status)) continue;
      for (const code of exampleCodes(doc, response)) {
        if (!codes.has(code)) add(`${status} 응답 예시 code 「${code}」는 packages/domain 오류 코드가 아닙니다`);
        else if (/^\d+$/.test(status) && ctx.statusOf(code) !== Number(status)) add(`${status} 응답 예시 code 「${code}」의 HTTP 상태는 ${ctx.statusOf(code)}입니다`);
        else if (listed && !listed.has(code)) add(`${status} 응답 예시 code 「${code}」가 x-errors에 없습니다`);
      }
    }
  }
  return v;
}

/** 위반 목록 → 한국어 여러 줄 */
export function formatViolations(violations: readonly ContractViolation[]): string {
  return [`계약 검사 실패 — ${violations.length}건`, ...violations.map((x) => `- ${x.where}: ${x.reason}`)].join('\n');
}
