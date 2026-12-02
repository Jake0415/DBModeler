/**
 * API 계약 검사 — 순수 함수(파일 · 프로세스를 건드리지 않는다). 규칙: docs/arch/05-api-contract.md §3.
 * `npm run api:check -- <문서>` · `npm run api:generate`가 이 함수로 OpenAPI 문서를 검사한다.
 * 권한 id(PERMS) · 오류 코드(domain) · 공개/세션 전용 허용 목록은 ctx로 받는다 — 시험에서 바꿔 넣을 수 있게.
 */

export const HTTP_METHODS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'] as const;
export type HttpMethod = (typeof HTTP_METHODS)[number];

/** 로그인 없이 부르는 엔드포인트(로그인 전 흐름만) — 허용 목록에 있는 operation만 */
export const PUBLIC_PERM = '@public';
/** 로그인만 있으면 되는 엔드포인트(자기 자신 대상만) — 권한 id 없음, 허용 목록에 있는 operation만 */
export const SESSION_PERM = '@session';
export type OpenPerm = typeof PUBLIC_PERM | typeof SESSION_PERM;
/** 공개 · 세션 전용 허용 목록 파일(저장소 기준 경로) — 바꾸면 보고에 ‘권한 영향 있음’ */
export const OPEN_OPERATIONS_PATH = 'packages/api-client/contract/open-operations.json';
export const API_PREFIX = '/api/v1/';
/**
 * operationId 이름 규칙 — 소문자로 시작하는 camelCase({모듈}{동사}{대상}, 예 dictionaryListTerms).
 * 약어도 한 단어처럼(getHtml · userId), 숫자는 단어 끝에(areasGetV2). 생성기가 타입 이름(`{Id}Data`)을
 * 첫 글자만 대문자로 바꿔 만들도록 — 연속 대문자 · 숫자 뒤 소문자는 생성기가 다르게 바꿔(getHTML → GetHtml) 표가 어긋난다.
 */
export const OPERATION_ID_PATTERN = /^[a-z]+(?:[A-Z](?:[a-z]+|(?=[0-9]|$))|[0-9]+(?=[A-Z]|$))*$/;

/** 공개 · 세션 전용 허용 목록의 한 줄 */
export interface OpenOperation {
  readonly operationId: string;
  readonly perm: OpenPerm;
  /** 권한 id 없이 부르는 이유 한 줄 */
  readonly reason: string;
}

export interface ContractContext {
  /** packages/rules PERM_IDS */
  permIds: readonly string[];
  /** packages/domain ERROR_CODES */
  errorCodes: readonly string[];
  /** 오류 코드 → 기본 HTTP 상태(packages/domain httpStatusOf) */
  statusOf: (code: string) => number;
  /** 공개 · 세션 전용 허용 목록(contract/open-operations.json) — 여기 있는 operation만 "@public" · "@session"을 쓴다 */
  openOperations: readonly OpenOperation[];
}

export interface ContractViolation {
  /** 어디 — `GET /api/v1/x (operationId)` · `경로 /api/v1/x` · `참조 #/…` · `허용 목록` · `문서` */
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

// ── $ref — 문서 안 참조(#/…)만, 끝까지 푼다 ─────────────────────────────

type Resolved = { ok: true; value: unknown } | { ok: false; reason: string };
const MISSING = Symbol('missing');
const hasRef = (v: unknown): v is Obj => isObj(v) && Object.hasOwn(v, '$ref');

/** `#/a/b~1c` → 문서 안 값, 없으면 MISSING(RFC 6901 — % 인코딩을 먼저 풀고 ~1 → / · ~0 → ~) */
function pointerGet(doc: Obj, ref: string): unknown {
  let path: string;
  try {
    path = decodeURIComponent(ref.slice(2));
  } catch {
    return MISSING;
  }
  let cur: unknown = doc;
  for (const raw of path.split('/')) {
    const seg = raw.replaceAll('~1', '/').replaceAll('~0', '~');
    if (Array.isArray(cur) && /^(0|[1-9]\d*)$/.test(seg) && Number(seg) < cur.length) cur = cur[Number(seg)];
    else if (isObj(cur) && Object.hasOwn(cur, seg)) cur = cur[seg];
    else return MISSING;
  }
  return cur;
}

/** 참조를 끝까지 따라간다(참조가 아니면 그대로). 문서 밖 · 포인터 아님 · 없는 곳 · 순환이면 이유 */
function resolve(doc: Obj, node: unknown): Resolved {
  let cur = node;
  const chain: string[] = [];
  while (hasRef(cur)) {
    const ref = cur.$ref;
    if (typeof ref !== 'string') return { ok: false, reason: `${chain.length > 0 ? `$ref 「${chain[0]}」를 따라가다 만난 ` : ''}$ref 값이 문자열이 아닙니다` };
    const at = chain.length === 0 ? `$ref 「${ref}」` : `$ref 「${chain[0]}」를 따라가다 「${ref}」`;
    if (!ref.startsWith('#')) return { ok: false, reason: `${at}는 문서 밖 참조입니다 — 문서 안 참조(#/…)만 씁니다(외부 파일 · URL 금지)` };
    if (!ref.startsWith('#/')) return { ok: false, reason: `${at}는 JSON 포인터(#/…)가 아닙니다` };
    if (chain.includes(ref)) return { ok: false, reason: `$ref 「${chain[0]}」가 순환합니다(${[...chain, ref].join(' → ')})` };
    chain.push(ref);
    const target = pointerGet(doc, ref);
    if (target === MISSING) return { ok: false, reason: `${at}가 가리키는 곳이 문서에 없습니다` };
    cur = target;
  }
  return { ok: true, value: cur };
}

/** 이름 표 — 바로 아래 키는 이름이라(속성 이름 · 상태 · 미디어 형식 …) 키워드로 보지 않는다 */
const NAME_MAPS = new Set([
  'paths', 'webhooks', 'schemas', 'responses', 'parameters', 'examples', 'requestBodies', 'headers', 'securitySchemes', 'links', 'callbacks',
  'pathItems', 'content', 'encoding', 'variables', 'properties', 'patternProperties', '$defs', 'definitions', 'dependentSchemas',
]);
/** 글자 그대로의 데이터(예시 · 기본값 · 확장) — 그 안의 $ref는 참조가 아니다. JSON Schema `examples`는 배열일 때만 */
const isLiteral = (key: string, value: unknown) =>
  key.startsWith('x-') || (key === 'examples' ? Array.isArray(value) : ['example', 'value', 'default', 'const', 'enum'].includes(key));
const escapePointer = (key: string) => key.replaceAll('~', '~0').replaceAll('/', '~1');

/** 문서의 모든 $ref(글자 그대로의 데이터 밖)를 끝까지 풀어 본다 — 못 풀면 그 자리(#/…)와 이유 */
function auditRefs(doc: Obj): ContractViolation[] {
  const out: ContractViolation[] = [];
  const seen = new WeakSet<object>();
  const visit = (node: unknown, pointer: string, names: boolean): void => {
    if (typeof node !== 'object' || node === null || seen.has(node)) return;
    seen.add(node);
    if (Array.isArray(node)) {
      node.forEach((x, i) => visit(x, `${pointer}/${i}`, false));
      return;
    }
    const o = node as Obj;
    if (!names && hasRef(o)) {
      const r = resolve(doc, o);
      if (!r.ok) out.push({ where: `참조 #${pointer}`, reason: r.reason });
    }
    for (const [key, child] of Object.entries(o)) {
      if (!names && (key === '$ref' || isLiteral(key, child))) continue;
      visit(child, `${pointer}/${escapePointer(key)}`, !names && NAME_MAPS.has(key));
    }
  };
  visit(doc, '', false);
  return out;
}

// ── operation 모으기 — Path Item $ref도 푼다 ─────────────────────────────

function collectOperations(doc: Obj): { ops: OperationEntry[]; violations: ContractViolation[] } {
  const ops: OperationEntry[] = [];
  const violations: ContractViolation[] = [];
  if (!isObj(doc.paths)) return { ops, violations };
  for (const [path, raw] of Object.entries(doc.paths)) {
    const where = `경로 ${path}`;
    const r = resolve(doc, raw);
    if (!r.ok) continue; // 못 푸는 참조는 auditRefs가 알린다
    if (!isObj(r.value)) {
      violations.push({ where, reason: 'Path Item이 객체가 아닙니다' });
      continue;
    }
    const items = [r.value];
    if (r.value !== raw && isObj(raw)) {
      const local = HTTP_METHODS.filter((m) => isObj(raw[m]));
      if (local.length > 0) violations.push({ where, reason: `Path Item $ref와 같은 자리에 operation(${local.join(' · ')})을 함께 적었습니다 — OpenAPI에서 동작이 정해지지 않습니다. 한 곳에만 적습니다` });
      items.push(raw);
    }
    for (const item of items) {
      for (const m of HTTP_METHODS) {
        const op = item[m];
        if (isObj(op)) ops.push({ method: m.toUpperCase() as Uppercase<HttpMethod>, path, op });
      }
    }
  }
  return { ops, violations };
}

/** 문서의 operation을 경로 · 메서드 순서대로(문서에 적힌 순서) 뽑는다 — Path Item $ref는 끝까지 풀어서 */
export function listOperations(doc: unknown): OperationEntry[] {
  return isObj(doc) ? collectOperations(doc).ops : [];
}

// ── 공개 · 세션 전용 허용 목록 ─────────────────────────────

function openEntryProblem(e: unknown, n: string, ids: ReadonlySet<string>): string | undefined {
  if (!isObj(e)) return `${n}: { operationId, perm, reason } 객체가 아닙니다`;
  const id = e.operationId;
  if (typeof id !== 'string' || !OPERATION_ID_PATTERN.test(id)) return `${n}: operationId가 이름 규칙에 맞는 문자열이 아닙니다`;
  if (e.perm !== PUBLIC_PERM && e.perm !== SESSION_PERM) return `${n}(${id}): perm은 "${PUBLIC_PERM}" · "${SESSION_PERM}" 중 하나입니다`;
  if (typeof e.reason !== 'string' || e.reason.trim() === '') return `${n}(${id}): reason(이유 한 줄)이 비었습니다`;
  if (ids.has(id)) return `${n}(${id}): operationId가 목록에 이미 있습니다`;
  return undefined;
}

/** 허용 목록 파일 내용(`{ operations: [{ operationId, perm, reason }] }`) → 항목 · 위반. 틀린 항목은 쓰지 않는다 */
export function parseOpenOperations(raw: unknown): { entries: OpenOperation[]; violations: ContractViolation[] } {
  const where = '허용 목록';
  if (!isObj(raw) || !Array.isArray(raw.operations)) return { entries: [], violations: [{ where, reason: '{ "operations": [ … ] } 모양이 아닙니다' }] };
  const entries: OpenOperation[] = [];
  const violations: ContractViolation[] = [];
  const ids = new Set<string>();
  raw.operations.forEach((e: unknown, i) => {
    const problem = openEntryProblem(e, `${i + 1}번째 항목`, ids);
    if (problem !== undefined) violations.push({ where, reason: problem });
    else {
      const ok = e as { operationId: string; perm: OpenPerm; reason: string };
      ids.add(ok.operationId);
      entries.push({ operationId: ok.operationId, perm: ok.perm, reason: ok.reason });
    }
  });
  return { entries, violations };
}

// ── 오류 응답 ─────────────────────────────

/** 응답 표에 그 HTTP 상태를 받는 칸이 있는가 — 정확한 값 · `4XX` 같은 범위 · default */
const hasStatus = (responses: Obj, status: number) =>
  Object.hasOwn(responses, String(status)) || Object.hasOwn(responses, `${String(status)[0]}XX`) || Object.hasOwn(responses, 'default');

const isErrorStatus = (key: string) => key === 'default' || /^[45]/.test(key);

/** 응답 상태 키와 오류 코드의 HTTP 상태가 맞지 않으면 그 설명 — 정확한 상태는 같음 · 범위(4XX)는 같은 계열 · default는 4xx/5xx */
function statusMismatch(key: string, status: number): string | undefined {
  if (/^\d+$/.test(key)) return status === Number(key) ? undefined : `HTTP 상태는 ${status}입니다`;
  if (key === 'default') return status >= 400 && status <= 599 ? undefined : `HTTP 상태(${status})가 4xx · 5xx가 아닙니다`;
  return Math.floor(status / 100) === Number(key[0]) ? undefined : `HTTP 상태(${status})가 ${key} 계열이 아닙니다`;
}

/** 오류 응답의 예시들 — [이름, 값] (media의 example · examples.*.value, $ref는 끝까지) + 모양 위반 */
function errorSamples(doc: Obj, status: string, response: Obj): { samples: [string, unknown][]; problems: string[] } {
  const samples: [string, unknown][] = [];
  const problems: string[] = [];
  if (!isObj(response.content)) return { samples, problems };
  for (const [mt, rawMedia] of Object.entries(response.content)) {
    const rm = resolve(doc, rawMedia);
    if (!rm.ok || !isObj(rm.value)) continue;
    const media = rm.value;
    if (Object.hasOwn(media, 'example')) samples.push([`${mt} example`, media.example]);
    if (!Object.hasOwn(media, 'examples')) continue;
    if (!isObj(media.examples)) {
      problems.push(`${status} 응답(${mt})의 examples는 이름 → 예시 객체 표여야 합니다`);
      continue;
    }
    for (const [name, rawEx] of Object.entries(media.examples)) {
      const re = resolve(doc, rawEx);
      if (re.ok) samples.push([`${mt} examples.${name}`, isObj(re.value) ? re.value.value : undefined]);
    }
  }
  return { samples, problems };
}

/** OpenAPI 문서를 계약 규칙으로 검사한다. 위반이 없으면 빈 배열 */
export function checkContract(doc: unknown, ctx: ContractContext): ContractViolation[] {
  if (!isObj(doc)) return [{ where: '문서', reason: 'JSON 객체가 아닙니다' }];
  const v: ContractViolation[] = [];
  const perms = new Set(ctx.permIds);
  const codes = new Set(ctx.errorCodes);
  const open = new Map(ctx.openOperations.map((e) => [e.operationId, e]));

  if (typeof doc.openapi !== 'string' || !doc.openapi.startsWith('3.1.')) {
    v.push({ where: '문서', reason: `openapi 판이 3.1.x가 아닙니다(받은 값: ${JSON.stringify(doc.openapi ?? null)})` });
  }
  v.push(...auditRefs(doc));
  const { ops, violations: pathViolations } = collectOperations(doc);
  v.push(...pathViolations);
  if (ops.length === 0) {
    v.push({ where: '문서', reason: 'operation이 하나도 없습니다 — 빈 문서입니다' });
    return v;
  }

  const seenIds = new Map<string, string>();
  const docIds = new Set<string>();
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
    if (id !== undefined) docIds.add(id);

    // x-perm — 공개 · 세션 표시는 허용 목록에 있는 operation만(표시만 붙여 권한 검사를 피하지 못하게)
    const perm = op['x-perm'];
    const listed = id !== undefined ? open.get(id) : undefined;
    if (perm === undefined) add(`x-perm이 없습니다 — 권한 id를 적거나, 공개면 "${PUBLIC_PERM}", 로그인만 필요하면 "${SESSION_PERM}"(둘 다 허용 목록에 있는 operation만)`);
    else if (perm === PUBLIC_PERM || perm === SESSION_PERM) {
      if (listed === undefined) add(`x-perm 「${perm}」은 공개 · 세션 전용 허용 목록(${OPEN_OPERATIONS_PATH})에 있는 operation만 씁니다 — 공개는 로그인 전 흐름, 세션은 자기 자신 대상만. 목록에 넣으면 보고에 ‘권한 영향 있음’`);
      else if (listed.perm !== perm) add(`x-perm 「${perm}」이 허용 목록의 「${listed.perm}」과 다릅니다`);
    } else {
      if (listed !== undefined) add(`허용 목록에는 「${listed.perm}」으로 있는데 x-perm이 권한 id입니다 — 목록에서 빼거나 표시를 맞춥니다`);
      if (typeof perm === 'string') {
        if (!perms.has(perm)) add(`x-perm 「${perm}」은 packages/rules PERMS에 없는 권한 id입니다`);
      } else if (Array.isArray(perm)) {
        if (perm.length === 0) add('x-perm이 빈 배열입니다 — 권한 id를 하나 이상 적습니다');
        for (const p of perm) if (typeof p !== 'string' || !perms.has(p)) add(`x-perm 배열의 「${String(p)}」은 packages/rules PERMS에 없는 권한 id입니다`);
      } else add('x-perm 값의 모양이 틀렸습니다 — 권한 id 문자열 · 권한 id 배열 · "@public" · "@session" 중 하나');
    }

    // x-errors
    const errors = op['x-errors'];
    const responses = isObj(op.responses) ? op.responses : {};
    let errorList: Set<string> | undefined;
    if (errors === undefined) add('x-errors가 없습니다 — 이 operation이 돌려줄 수 있는 오류 코드를 적습니다(없으면 [])');
    else if (!Array.isArray(errors) || errors.some((e) => typeof e !== 'string')) add('x-errors는 오류 코드 문자열 배열이어야 합니다');
    else {
      errorList = new Set(errors as string[]);
      for (const code of errors as string[]) {
        if (!codes.has(code)) add(`x-errors 「${code}」는 packages/domain 오류 코드가 아닙니다`);
        else if (!hasStatus(responses, ctx.statusOf(code))) add(`x-errors 「${code}」(HTTP ${ctx.statusOf(code)})에 맞는 응답 ${ctx.statusOf(code)}이 responses에 없습니다`);
      }
    }

    // 성공 응답 · 오류 응답 예시($ref는 끝까지 — 못 푸는 참조는 auditRefs가 알린다)
    if (!Object.keys(responses).some((k) => /^2/.test(k))) add('성공 응답(2xx)이 없습니다');
    for (const [status, rawResponse] of Object.entries(responses)) {
      const rr = resolve(doc, rawResponse);
      if (!rr.ok) continue;
      if (!isObj(rr.value)) {
        add(`${status} 응답이 객체가 아닙니다`);
        continue;
      }
      if (!isErrorStatus(status)) continue;
      const { samples, problems } = errorSamples(doc, status, rr.value);
      problems.forEach(add);
      for (const [label, value] of samples) {
        const code = isObj(value) && typeof value.code === 'string' ? value.code : undefined;
        if (code === undefined) {
          add(`${status} 응답 예시(${label})에 code 문자열이 없습니다 — 오류 예시는 { code, message } 모양입니다`);
          continue;
        }
        const mismatch = codes.has(code) ? statusMismatch(status, ctx.statusOf(code)) : undefined;
        if (!codes.has(code)) add(`${status} 응답 예시 code 「${code}」는 packages/domain 오류 코드가 아닙니다`);
        else if (mismatch !== undefined) add(`${status} 응답 예시 code 「${code}」의 ${mismatch}`);
        else if (errorList && !errorList.has(code)) add(`${status} 응답 예시 code 「${code}」가 x-errors에 없습니다`);
      }
    }
  }

  // 목록에 있는데 문서에 없는 operation — 남겨 두면 같은 이름으로 새로 만든 operation이 목록 diff 없이 공개된다
  for (const e of ctx.openOperations) {
    if (!docIds.has(e.operationId)) {
      v.push({ where: '허용 목록', reason: `「${e.operationId}」(${e.perm})는 문서에 없는 operation입니다 — 지운 operation이면 목록에서도 뺍니다(남겨 두면 같은 이름의 새 operation이 목록 변경 없이 공개됩니다)` });
    }
  }
  return v;
}

/** 위반 목록 → 한국어 여러 줄 */
export function formatViolations(violations: readonly ContractViolation[]): string {
  return [`계약 검사 실패 — ${violations.length}건`, ...violations.map((x) => `- ${x.where}: ${x.reason}`)].join('\n');
}
