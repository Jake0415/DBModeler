/**
 * API 계약 검사 — 순수 함수(파일 · 프로세스를 건드리지 않는다). 규칙: docs/arch/05-api-contract.md §3.
 * `npm run api:check -- <문서>` · `npm run api:generate`가 이 함수로 OpenAPI 문서를 검사한다.
 * 권한 id(PERMS) · 오류 코드(domain) · 공개/세션 전용 허용 목록은 ctx로 받는다 — 시험에서 바꿔 넣을 수 있게.
 */

import { ACTOR_EXEMPT_OPERATIONS, ACTOR_HEADER, ACTOR_METHODS, ACTOR_MISMATCH_CODE } from '@neodb/domain';

export const HTTP_METHODS =['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'] as const;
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

/** 공개 · 세션 전용 허용 목록의 한 줄 — 문서의 operation과 operationId · 메서드 · 경로 · 표시 넷이 모두 같아야 한다 */
export interface OpenOperation {
  readonly operationId: string;
  /** HTTP 메서드(대문자, 예 POST) */
  readonly method: Uppercase<HttpMethod>;
  /** 문서의 경로 키(예 /api/v1/auth/login) */
  readonly path: string;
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
  // C14 행위자 확인(F-721 · T-P3-001)은 문맥 칸이 없다 — 늘 DEFAULT_ACTOR_RULE로 켜져 있고 문맥 · 설정 · 환경변수로 끄거나 대상을 바꾸지 못한다.
  // 예외는 CLI 서버 문서 입력(DEFAULT_INPUT) 분기 한 곳(cli/shared.ts runCheck — rule 'C14' 위반만 걸러 냄 · D-092 덧붙임 2 · T-P3-002가 지운다)
}

/** C14 — 쓰기 operation(제외 목록 밖)이 가져야 하는 행위자 헤더 · 오류 코드 */
export interface ActorRule {
  /** 헤더 이름(대소문자 무시) */
  readonly header: string;
  /** 대상 메서드(대문자) */
  readonly methods: readonly string[];
  /** 거절 오류 코드 — x-errors에 있어야 한다(상태 칸은 C7이 본다) */
  readonly code: string;
  /** 제외 operation — 메서드(대문자) · 경로 키 */
  readonly exempt: readonly { readonly method: string; readonly path: string }[];
}

export const DEFAULT_ACTOR_RULE: ActorRule = { header: ACTOR_HEADER, methods: ACTOR_METHODS, code: ACTOR_MISMATCH_CODE, exempt: ACTOR_EXEMPT_OPERATIONS };

export interface ContractViolation {
  /** 어디 — `GET /api/v1/x (operationId)` · `경로 /api/v1/x` · `참조 #/…` · `허용 목록` · `문서` */
  where: string;
  /** 'C14' = 행위자 확인 위반 — CLI 서버 문서 입력 분기만 이 표시로 걸러 낸다(D-092 덧붙임 2) */
  rule?: 'C14';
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

/** 참조를 따라간 한 걸음 — 적힌 $ref와 그것이 가리킨 값 */
interface RefStep {
  ref: string;
  target: unknown;
}
type Resolved = { ok: true; value: unknown; via: RefStep[] } | { ok: false; reason: string };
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

/**
 * 참조를 끝까지 따라간다(참조가 아니면 그대로) — 지나온 걸음(via)도 함께. 문서 밖 · 포인터 아님 · 없는 곳 · 연쇄 순환이면 이유.
 * 가리킨 곳의 하위를 거쳐 돌아오는 순환은 auditRefs(findLoops)가 따로 잡는다.
 */
function resolve(doc: Obj, node: unknown): Resolved {
  let cur = node;
  const via: RefStep[] = [];
  while (hasRef(cur)) {
    const ref = cur.$ref;
    const first = via[0]?.ref;
    if (typeof ref !== 'string') return { ok: false, reason: `${first !== undefined ? `$ref 「${first}」를 따라가다 만난 ` : ''}$ref 값이 문자열이 아닙니다` };
    const at = first === undefined ? `$ref 「${ref}」` : `$ref 「${first}」를 따라가다 「${ref}」`;
    if (!ref.startsWith('#')) return { ok: false, reason: `${at}는 문서 밖 참조입니다 — 문서 안 참조(#/…)만 씁니다(외부 파일 · URL 금지)` };
    if (!ref.startsWith('#/')) return { ok: false, reason: `${at}는 JSON 포인터(#/…)가 아닙니다` };
    if (via.some((s) => s.ref === ref)) return { ok: false, reason: `$ref 「${first}」가 순환합니다(${[...via.map((s) => s.ref), ref].join(' → ')})` };
    const target = pointerGet(doc, ref);
    if (target === MISSING) return { ok: false, reason: `${at}가 가리키는 곳이 문서에 없습니다` };
    via.push({ ref, target });
    cur = target;
  }
  return { ok: true, value: cur, via };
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

/** 참조 자리 — $ref가 적힌 객체와 그 위치(JSON 포인터) */
interface RefSite {
  pointer: string;
  node: Obj;
}
/** 문서를 한 번 훑은 결과 — 참조 자리(문서 순서)와, 방문한 노드마다 그 노드 · 하위에 있는 참조 자리의 범위(sites의 [from, to)) */
interface RefScan {
  sites: RefSite[];
  span: Map<object, readonly [number, number]>;
}

/** 문서의 모든 참조 자리(글자 그대로의 데이터 밖)를 모은다 */
function scanRefs(doc: Obj): RefScan {
  const sites: RefSite[] = [];
  const span = new Map<object, readonly [number, number]>();
  const visit = (node: unknown, pointer: string, names: boolean): void => {
    if (typeof node !== 'object' || node === null || span.has(node)) return;
    const from = sites.length;
    span.set(node, [from, from]); // 같은 객체를 다시 만나도(메모리 안 순환) 한 번만
    if (Array.isArray(node)) node.forEach((x, i) => visit(x, `${pointer}/${i}`, false));
    else {
      const o = node as Obj;
      if (!names && hasRef(o)) sites.push({ pointer, node: o });
      for (const [key, child] of Object.entries(o)) {
        if (!names && (key === '$ref' || isLiteral(key, child))) continue;
        visit(child, `${pointer}/${escapePointer(key)}`, !names && NAME_MAPS.has(key));
      }
    }
    span.set(node, [from, sites.length]);
  };
  visit(doc, '', false);
  return { sites, span };
}

/**
 * 가리킨 곳의 하위(속성 · 항목 · 조합 …)를 거쳐 처음 참조로 돌아오는 순환(재귀 구조)을 찾는다.
 * 참조 자리 사이의 그래프(자리 → 그 참조가 가리킨 곳과 그 하위에 있는 참조 자리)를 깊이 우선으로 한 번씩만 돌면서,
 * **방문 중인 경로**로 돌아오는 자리를 순환으로 알린다 — 자리마다 한 번 방문하므로 순환이 있어도 끝난다(재귀 호출 없음).
 * 풀리지 않는 자리(sound = false — 연쇄 순환 포함)는 이미 알렸으므로 그래프에서 뺀다.
 */
function findLoops(doc: Obj, { sites, span }: RefScan, sound: readonly boolean[]): ContractViolation[] {
  const out: ContractViolation[] = [];
  const refs = sites.map((s) => String(s.node.$ref));
  const depth = new Int32Array(sites.length).fill(-1); // 방문 중인 경로에서의 깊이(경로 밖이면 -1)
  const done = new Uint8Array(sites.length);
  const path: { site: number; next: number; to: number }[] = [];
  const enter = (site: number): void => {
    depth[site] = path.length;
    const target = pointerGet(doc, refs[site] ?? '');
    const [from, to] = (typeof target === 'object' && target !== null ? span.get(target) : undefined) ?? [0, 0];
    let back = -1; // 가리킨 곳 아래의 자리 가운데 방문 중인 경로에 있는 가장 가까운 자리(가장 짧은 순환)
    for (let j = from; j < to; j++) back = Math.max(back, depth[j] ?? -1);
    if (back >= 0) {
      const loop = [site, ...path.slice(back).map((f) => f.site), site].map((i) => refs[i]);
      out.push({
        where: `참조 #${sites[site]?.pointer}`,
        reason: `$ref 「${refs[site]}」가 순환합니다(${loop.join(' → ')}) — 가리킨 곳의 하위(속성 · 항목 · 조합 등)에서 다시 이 참조로 돌아옵니다. 재귀 구조는 쓰지 않습니다`,
      });
    }
    path.push({ site, next: from, to });
  };
  const fresh = (j: number) => sound[j] === true && done[j] === 0 && (depth[j] ?? -1) < 0;
  for (let root = 0; root < sites.length; root++) {
    if (!fresh(root)) continue;
    enter(root);
    for (let top = path.at(-1); top !== undefined; top = path.at(-1)) {
      while (top.next < top.to && !fresh(top.next)) top.next++;
      if (top.next < top.to) enter(top.next++);
      else {
        path.pop();
        depth[top.site] = -1;
        done[top.site] = 1;
      }
    }
  }
  return out;
}

/** 문서의 모든 $ref(글자 그대로의 데이터 밖)를 끝까지 풀어 본다 — 못 풀면 그 자리(#/…)와 이유. 하위를 거쳐 돌아오는 순환도 위반 */
function auditRefs(doc: Obj): ContractViolation[] {
  const out: ContractViolation[] = [];
  const scan = scanRefs(doc);
  const sound = scan.sites.map((s) => {
    const r = resolve(doc, s.node);
    if (!r.ok) out.push({ where: `참조 #${s.pointer}`, reason: r.reason });
    return r.ok;
  });
  out.push(...findLoops(doc, scan, sound));
  return out;
}

// ── operation 모으기 — Path Item $ref도 푼다 ─────────────────────────────

function collectOperations(doc: Obj): { ops: OperationEntry[]; violations: ContractViolation[] } {
  const ops: OperationEntry[] = [];
  const violations: ContractViolation[] = [];
  /** $ref와 operation을 함께 적은 Path Item — 여러 경로가 같은 자리를 지나도 한 번만 알린다 */
  const flagged = new Set<object>();
  const together = (where: string, item: unknown): void => {
    if (!hasRef(item) || flagged.has(item)) return;
    const local = HTTP_METHODS.filter((m) => isObj(item[m]));
    if (local.length === 0) return;
    flagged.add(item);
    violations.push({ where, reason: `Path Item $ref와 같은 자리에 operation(${local.join(' · ')})을 함께 적었습니다 — OpenAPI에서 동작이 정해지지 않습니다. 한 곳에만 적습니다` });
  };
  for (const [path, raw] of Object.entries(isObj(doc.paths) ? doc.paths : {})) {
    const where = `경로 ${path}`;
    const r = resolve(doc, raw);
    if (!r.ok) continue; // 못 푸는 참조는 auditRefs가 알린다
    if (!isObj(r.value)) {
      violations.push({ where, reason: 'Path Item이 객체가 아닙니다' });
      continue;
    }
    // 연쇄의 모든 Path Item — 시작(경로 자리) · 가운데 · 끝. 어느 자리든 $ref와 함께 적은 operation은 위반이고, 숨지 못하게 검사 대상에도 넣는다
    const links: [string, unknown][] = [[where, raw], ...r.via.map((s): [string, unknown] => [`참조 ${s.ref}`, s.target])];
    for (const [at, item] of links) {
      together(at, item);
      for (const m of HTTP_METHODS) {
        const op = isObj(item) ? item[m] : undefined;
        if (isObj(op)) ops.push({ method: m.toUpperCase() as Uppercase<HttpMethod>, path, op });
      }
    }
  }
  // 경로가 참조하지 않는 components.pathItems 항목도 같은 규칙(§1 — 어디든)
  const shared = isObj(doc.components) && isObj(doc.components.pathItems) ? doc.components.pathItems : {};
  for (const [name, item] of Object.entries(shared)) together(`참조 #/components/pathItems/${escapePointer(name)}`, item);
  return { ops, violations };
}

/** 문서의 operation을 경로 · 메서드 순서대로(문서에 적힌 순서) 뽑는다 — Path Item $ref는 끝까지 풀어서(연쇄의 자리마다, 시작 → 끝 순서) */
export function listOperations(doc: unknown): OperationEntry[] {
  return isObj(doc) ? collectOperations(doc).ops : [];
}

// ── 공개 · 세션 전용 허용 목록 ─────────────────────────────

const UPPER_METHODS: readonly string[] = HTTP_METHODS.map((m) => m.toUpperCase());

function openEntryProblem(e: unknown, n: string, ids: ReadonlySet<string>): string | undefined {
  if (!isObj(e)) return `${n}: { operationId, method, path, perm, reason } 객체가 아닙니다`;
  const id = e.operationId;
  if (typeof id !== 'string' || !OPERATION_ID_PATTERN.test(id)) return `${n}: operationId가 이름 규칙에 맞는 문자열이 아닙니다`;
  if (e.perm !== PUBLIC_PERM && e.perm !== SESSION_PERM) return `${n}(${id}): perm은 "${PUBLIC_PERM}" · "${SESSION_PERM}" 중 하나입니다`;
  if (typeof e.method !== 'string' || !UPPER_METHODS.includes(e.method)) return `${n}(${id}): method는 ${UPPER_METHODS.join(' · ')} 중 하나(대문자)입니다`;
  if (typeof e.path !== 'string' || !e.path.startsWith('/')) return `${n}(${id}): path는 /로 시작하는 문서 경로 문자열입니다`;
  if (typeof e.reason !== 'string' || e.reason.trim() === '') return `${n}(${id}): reason(이유 한 줄)이 비었습니다`;
  if (ids.has(id)) return `${n}(${id}): operationId가 목록에 이미 있습니다`;
  return undefined;
}

/** 허용 목록 파일 내용(`{ operations: [{ operationId, method, path, perm, reason }] }`) → 항목 · 위반. 틀린 항목은 쓰지 않는다 */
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
      const ok = e as unknown as OpenOperation;
      ids.add(ok.operationId);
      entries.push({ operationId: ok.operationId, method: ok.method, path: ok.path, perm: ok.perm, reason: ok.reason });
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

/**
 * 지원 전 구역(C13 · F-112) — webhooks · callbacks 안의 operation은 검사(C3 ~ C12) · 생성 대상이 아니라
 * 검사를 거치지 않은 operation 통로가 된다. 지원할 때까지 있으면(비어 있어도) 위반
 */
const unsupported = (key: 'webhooks' | 'callbacks') =>
  `${key}는 아직 지원하지 않습니다(지원 전) — 그 안의 operation은 검사 · 생성 대상이 아니라 검사를 거치지 않은 operation 통로가 됩니다. 지원할 때까지 문서에 적지 않습니다`;

/** OpenAPI 문서를 계약 규칙으로 검사한다. 위반이 없으면 빈 배열 */
export function checkContract(doc: unknown, ctx: ContractContext): ContractViolation[] {
  if (!isObj(doc)) return [{ where: '문서', reason: 'JSON 객체가 아닙니다' }];
  const v: ContractViolation[] = [];
  const perms = new Set(ctx.permIds);
  const codes = new Set(ctx.errorCodes);
  const open = new Map(ctx.openOperations.map((e) => [e.operationId, e]));
  const actorRule = DEFAULT_ACTOR_RULE; // 문맥 값을 보지 않는다(TP3001-02)

  if (typeof doc.openapi !== 'string' || !doc.openapi.startsWith('3.1.')) {
    v.push({ where: '문서', reason: `openapi 판이 3.1.x가 아닙니다(받은 값: ${JSON.stringify(doc.openapi ?? null)})` });
  }
  v.push(...auditRefs(doc));
  if (Object.hasOwn(doc, 'webhooks')) v.push({ where: '문서', reason: unsupported('webhooks') });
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
    if (Object.hasOwn(op, 'callbacks')) add(unsupported('callbacks'));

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
      else {
        if (listed.perm !== perm) add(`x-perm 「${perm}」이 허용 목록의 「${listed.perm}」과 다릅니다`);
        // 메서드 · 경로도 대조 — operationId · 표시만 두고 메서드 · 경로를 바꿔 공개 범위를 넓히지 못하게(F-114)
        if (listed.method !== method || listed.path !== path) {
          add(`「${perm}」 operation의 메서드 · 경로(${method} ${path})가 허용 목록의 「${listed.method} ${listed.path}」와 다릅니다 — 공개 · 세션 operation의 메서드 · 경로를 바꾸면 허용 목록도 같이 바꿉니다(목록 변경 = 보고에 ‘권한 영향 있음’)`);
        }
      }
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

    // C14 행위자 확인(F-721) — 쓰기 operation(제외 목록 밖)은 거절 코드 · 헤더 parameter(필수 header)를 가진다
    const addC14 = (reason: string) => v.push({ where, reason, rule: 'C14' });
    if (actorRule.methods.includes(method) && !actorRule.exempt.some((e) => e.method === method && e.path === path)) {
      if (errorList !== undefined && !errorList.has(actorRule.code)) {
        addC14(`쓰기 operation은 행위자 확인 거절 코드 「${actorRule.code}」를 x-errors에 가져야 합니다(F-721 — 헤더 계정 ≠ 세션 계정이면 쓰기 전에 거절)`);
      }
      // F-838 — 거절 본문을 받을 응답은 409 칸 그 자체여야 한다(4XX · default 범위 응답은 C7 hasStatus를 통과하지만 거절 본문을 정하지 않는다)
      const status = String(ctx.statusOf(actorRule.code));
      if (errorList?.has(actorRule.code) && !Object.prototype.hasOwnProperty.call(responses, status)) {
        addC14(`쓰기 operation은 행위자 확인 거절 응답 responses['${status}']를 직접 가져야 합니다(F-838 — 4XX · default 범위 응답만으로는 안 됨)`);
      }
      const params = Array.isArray(op.parameters) ? op.parameters : [];
      const header = actorRule.header.toLowerCase();
      const hasHeader = params.some((p) => {
        const r = resolve(doc, p);
        return r.ok && isObj(r.value) && r.value.in === 'header' && r.value.required === true && typeof r.value.name === 'string' && r.value.name.toLowerCase() === header;
      });
      if (!hasHeader) addC14(`쓰기 operation은 행위자 헤더 parameter 「${actorRule.header}」(in: header · required: true — #/components/parameters/ActorId)를 가져야 합니다(F-721)`);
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
