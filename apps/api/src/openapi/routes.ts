import cookie from '@fastify/cookie';
import multipart from '@fastify/multipart';
import { RequestMethod } from '@nestjs/common';
import { MODULE_METADATA, METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { MetadataScanner, NestFactory, Reflector } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { DDL_BODY_LIMIT } from '../model-imports/ddl-body.js';
import { ACTOR_MISMATCH_CODE, ERROR_CODES, ERRORS, MODEL_DEF_LIMITS, needsActorHeader, type ErrorCode } from '@neodb/domain';
import { readPermMeta, type PermMark } from '../auth/perm-meta.js';
import { ERRORS_META } from '../common/error-meta.js';
import { MALFORMED_STATUSES } from '../common/error.filter.js';
import { REQUEST_ID_HEADER } from '../common/request-id.js';

/** 전역 접두어 — main.ts와 문서 내보내기가 같이 쓴다. 운영 점검 경로는 접두어 없이(문서에서도 뺀다) */
export const API_PREFIX = 'api/v1';
export const PREFIX_EXCLUDE = ['healthz', 'readyz'];

/**
 * DDL 올리기 경로의 본문 한도(Fastify bodyLimit, T-P5-102) — model-imports/ddl-body.ts DDL_BODY_LIMIT(JSON 이스케이프 최악 6배 + 여유, TP5102-04).
 * 한도 안에서 sql이 상한을 넘으면 서비스가, 한도를 넘으면 전역 예외 필터가 같은 413 VALIDATION_FILE_TOO_LARGE(계약)
 */
export const DDL_ROUTE = `/${API_PREFIX}/systems/:code/model-imports/ddl`;
export { DDL_BODY_LIMIT };

/** 앱 공통 설정(쿠키 · multipart · 전역 접두어) — main.ts · 문서 내보내기 · 등록 라우트 대조가 같이 쓴다 */
export async function configureApp(app: NestFastifyApplication): Promise<void> {
  await app.register(cookie);
  // 엑셀 정의서 올리기(T-P2-302)의 multipart 해석기 — 앱을 만들 때(Nest 초기화 전) 등록한다.
  // 모듈 onModuleInit에서 등록하면 Fastify 플러그인 순서가 바뀌어 본문 해석 오류(FST_ERR_CTP_*)가 전역 예외 필터를 지나지 않는다.
  // 본문을 미리 읽지 않고(req.parts) 한도는 올리기 경로가 정한다(UploadReceiver)
  await app.register(multipart, { limits: { fileSize: MODEL_DEF_LIMITS.fileBytes, files: 1, fields: 8, fieldSize: 1024, parts: 10 } });
  // DDL 올리기(T-P5-102)만 JSON 본문 한도를 넓힌다 — sql UTF-8 5MB(domain DDL_LIMITS) + 이스케이프 여유. 전역 한도(adapterOptions 2MB)는 그대로
  app.getHttpAdapter().getInstance().addHook('onRoute', (o) => {
    if (o.url === DDL_ROUTE && [o.method].flat().includes('POST')) o.bodyLimit = DDL_BODY_LIMIT;
  });
  // 모든 응답에 요청 ID(T-P1-16f) — 값은 genReqId(adapterOptions)가 정한 req.id, 오류 로그 · 5xx 본문과 같다
  app.getHttpAdapter().getInstance().addHook('onRequest', (req, reply, done) => {
    void reply.header(REQUEST_ID_HEADER, req.id);
    done();
  });
  app.setGlobalPrefix(API_PREFIX, { exclude: PREFIX_EXCLUDE });
}

/**
 * Fastify에 등록되지만 문서에 넣지 않는 라우트 — 명시 목록.
 * 1) 운영 점검(05 §0 — 접두어 없음 · ApiExcludeController) 2) GET 라우트마다 Fastify가 자동으로 만드는 HEAD(exposeHeadRoutes)
 */
export const UNDOCUMENTED_ROUTES: readonly string[] = ['GET /healthz', 'GET /readyz'];

/** @nestjs/swagger의 제외 표시(ApiExcludeController · ApiExcludeEndpoint) 메타데이터 키 */
const EXCLUDE_CONTROLLER = 'swagger/apiExcludeController';
const EXCLUDE_ENDPOINT = 'swagger/apiExcludeEndpoint';

const HTTP_METHODS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'] as const;

type Ctor = abstract new (...args: never[]) => unknown;

export interface RouteInfo {
  controller: Ctor;
  handler: (...args: unknown[]) => unknown;
  /** 핸들러 메서드 이름 */
  methodKey: string;
  /** 대문자 HTTP 메서드 */
  method: string;
  /** 문서 모양 경로(`/api/v1/x/{id}`) */
  path: string;
  /** x-perm — 가드 메타데이터에서 */
  perm: PermMark | undefined;
  /** x-errors — 가드 메타데이터 + 핸들러 @Errors, domain 목록 순서 */
  errors: ErrorCode[];
  /** 문서에서 빼는 라우트(운영 점검) */
  excluded: boolean;
}

/** Fastify에 실제 등록된 라우트 — 경로는 문서 모양(`:id` → `{id}`) */
export interface RegisteredRoute {
  method: string;
  path: string;
}

/** 모듈(과 가져온 모듈)의 컨트롤러 — 등록 순서대로 */
export function controllersOf(root: unknown): Ctor[] {
  const out: Ctor[] = [];
  const seen = new Set<unknown>();
  const walk = (m: unknown) => {
    if (!m || seen.has(m)) return;
    seen.add(m);
    const dyn = typeof m === 'object' ? (m as { module?: unknown; controllers?: Ctor[]; imports?: unknown[] }) : undefined;
    const cls = dyn?.module ?? m;
    const read = <T>(k: string): T[] => [...((Reflect.getMetadata(k, cls as object) as T[] | undefined) ?? []), ...(((dyn as Record<string, T[]> | undefined)?.[k]) ?? [])];
    for (const c of read<Ctor>(MODULE_METADATA.CONTROLLERS)) if (!out.includes(c)) out.push(c);
    for (const i of read<unknown>(MODULE_METADATA.IMPORTS)) walk(i);
  };
  walk(root);
  return out;
}

const trimSlashes = (p: string) => p.replace(/^\/+|\/+$/g, '');
const docPath = (p: string) => p.replace(/:(\w+)/g, '{$1}');
const asList = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : [v === undefined ? '' : String(v)]);
const errIndex = (c: ErrorCode) => ERROR_CODES.indexOf(c);

/**
 * 가드에서 나는 오류(AppGuard 순서): 쓰기 요청의 출처 검사 → 세션 없음 · 만료 · 회수 → 쓰기 요청 행위자 확인(F-721) → 변경 전용 세션 → 권한 id.
 * 가드 동작이 바뀌면 여기도 같이 바꾼다(시험이 가드 판정과 표시를 대조한다).
 */
function guardErrors(method: string, perm: PermMark | undefined, pwChangeAllowed: boolean, path: string, crossSiteForm = false): ErrorCode[] {
  const out: ErrorCode[] = [];
  // 출처 검사 제외(SAML ACS — perm-meta CrossSiteForm, T-P4-302)
  if (method !== 'GET' && method !== 'HEAD' && !crossSiteForm) out.push('SESSION_ORIGIN_MISMATCH');
  if (perm === '@public') return out;
  out.push('AUTH_REQUIRED', 'SESSION_EXPIRED', 'SESSION_REVOKED');
  if (actorChecked(method, perm, path)) out.push(ACTOR_MISMATCH_CODE);
  // 변경 전용 세션 — 임시 비밀번호 · 비밀번호 기한 지남(T-P4-302 TP4302-06)
  if (!pwChangeAllowed) out.push('SESSION_PASSWORD_CHANGE_REQUIRED', 'SESSION_PASSWORD_EXPIRED');
  if (perm !== undefined && perm !== '@session') out.push('FORBIDDEN');
  return out;
}

/**
 * 가드가 행위자 확인(F-721)을 하는 라우트인가 — 세션 라우트(@public 밖)의 쓰기 요청 중 domain 제외 목록(로그인 · 로그아웃) 밖.
 * 문서는 이 라우트에 행위자 헤더 parameter(#/components/parameters/ActorId) · x-errors SESSION_ACTOR_MISMATCH · 409를 적는다.
 */
export const actorChecked = (method: string, perm: PermMark | undefined, path: string) => perm !== '@public' && needsActorHeader(method, path);

/** 본문을 받는 요청인가 — Fastify는 GET · HEAD 밖의 요청에서 본문을 해석한다(깨진 본문 · 너무 큼 · 형식 다름) */
const takesBody = (method: string) => method !== 'GET' && method !== 'HEAD';

/**
 * 전역 예외 필터에서 나는 오류(TPF138-06) — 어느 라우트든 처리하지 못한 예외는 500 SERVER_INTERNAL,
 * 본문을 받는 요청은 본문 해석 오류가 VALIDATION_MALFORMED(400 · 413 · 415, 판정 ④). 필터 동작이 바뀌면 여기도 같이 바꾼다.
 */
function filterErrors(method: string): ErrorCode[] {
  return takesBody(method) ? ['VALIDATION_MALFORMED', 'SERVER_INTERNAL'] : ['SERVER_INTERNAL'];
}

/** 오류 code가 그 라우트에서 나갈 수 있는 HTTP 상태 — 보통 domain 상태 하나, 본문을 받는 요청의 VALIDATION_MALFORMED는 400 · 413 · 415 */
export function errorStatuses(code: ErrorCode, method: string): number[] {
  return code === 'VALIDATION_MALFORMED' && takesBody(method) ? [...MALFORMED_STATUSES] : [ERRORS[code].status];
}

/**
 * 컨트롤러들의 라우트 — 경로 · 메서드는 Nest 라우터 메타데이터, 권한 표시는 가드와 같은 읽기 함수(readPermMeta).
 * 핸들러는 Nest와 같은 MetadataScanner로 찾는다(부모 클래스에서 물려받은 핸들러 포함). 경로 계산이 Nest와 어긋나지 않는지는
 * registeredRoutes(Fastify에 실제 등록된 것) ↔ 문서 ↔ 이 목록 대조가 확인한다.
 */
export function collectRoutes(controllers: readonly Ctor[], reflector = new Reflector()): RouteInfo[] {
  const routes: RouteInfo[] = [];
  const scanner = new MetadataScanner();
  for (const controller of controllers) {
    const proto = controller.prototype as Record<string, unknown>;
    const ctrlExcluded = (Reflect.getMetadata(EXCLUDE_CONTROLLER, controller) as boolean[] | undefined)?.[0] === true;
    for (const methodKey of scanner.getAllMethodNames(proto)) {
      const handler = proto[methodKey] as RouteInfo['handler'] | undefined;
      if (typeof handler !== 'function' || Reflect.getMetadata(PATH_METADATA, handler) === undefined) continue;
      const method = RequestMethod[Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod] ?? 'GET';
      const { perm, pwChangeAllowed, crossSiteForm } = readPermMeta(reflector, [handler, controller as never]);
      const own = reflector.getAllAndMerge<ErrorCode[]>(ERRORS_META, [handler, controller as never]) ?? [];
      const excluded = ctrlExcluded || (Reflect.getMetadata(EXCLUDE_ENDPOINT, handler) as { disable?: boolean } | undefined)?.disable === true;
      for (const cp of asList(Reflect.getMetadata(PATH_METADATA, controller))) {
        for (const hp of asList(Reflect.getMetadata(PATH_METADATA, handler))) {
          const rel = [trimSlashes(cp), trimSlashes(hp)].filter(Boolean).join('/');
          const full = PREFIX_EXCLUDE.includes(rel) ? rel : [API_PREFIX, rel].filter(Boolean).join('/');
          const path = docPath(`/${full}`);
          const errors = [...new Set([...guardErrors(method, perm, pwChangeAllowed, path, crossSiteForm), ...own, ...filterErrors(method)])].sort((a, b) => errIndex(a) - errIndex(b));
          routes.push({ controller, handler, methodKey, method, path, perm, errors, excluded });
        }
      }
    }
  }
  return routes;
}

type DocLike = { paths?: Record<string, unknown> };

/** 문서 operation — `메서드 경로` → operation */
function docOperations(doc: DocLike): Map<string, Record<string, unknown>> {
  const ops = new Map<string, Record<string, unknown>>();
  for (const [path, item] of Object.entries(doc.paths ?? {})) {
    for (const m of HTTP_METHODS) {
      const op = (item as Record<string, unknown> | null)?.[m];
      if (op && typeof op === 'object') ops.set(`${m.toUpperCase()} ${path}`, op as Record<string, unknown>);
    }
  }
  return ops;
}

/**
 * x-perm 대조 — 라우트(가드 메타데이터)와 문서 operation(메서드 + 경로)을 하나하나. 문제 줄 목록(없으면 빈 배열).
 * 권한 표시 없음 · 값 다름 · 문서에 없는 라우트 · 앱에 없는 operation 모두 문제다. x-perm은 단일 값끼리 · 배열(05 §1-1 OR 판정)끼리
 * 원소 · 순서가 모두 같을 때만 같다(단일 값과 한 칸 배열은 다르다).
 */
export function comparePerms(routes: readonly RouteInfo[], doc: DocLike): string[] {
  const problems: string[] = [];
  const ops = docOperations(doc);
  const matched = new Set<string>();
  for (const r of routes) {
    if (r.excluded) continue;
    const key = `${r.method} ${r.path}`;
    const op = ops.get(key);
    if (op) matched.add(key);
    // 가드는 표시 없는 라우트를 세션만으로 판정한다(지금 동작) — 문서 계약에서는 빠진 표시라 따로 실패시킨다
    if (r.perm === undefined) problems.push(`${key}: 권한 표시 없음 — @Public · @Can · @SessionOnly 중 하나를 붙이세요(가드는 지금 세션만 확인합니다)`);
    else if (!op) problems.push(`${key}: 문서에 없는 라우트입니다`);
    else if (JSON.stringify(op['x-perm'] ?? null) !== JSON.stringify(r.perm)) problems.push(`${key}: x-perm 「${JSON.stringify(op['x-perm'] ?? null)}」이 가드의 「${JSON.stringify(r.perm)}」과 다릅니다`);
  }
  for (const key of ops.keys()) if (!matched.has(key)) problems.push(`${key}: 앱에 없는 operation입니다`);
  return problems;
}

/**
 * 앱을 포트 없이 init(preview — provider · DB 연결 없음)해 Nest가 Fastify에 실제 등록한 라우트를 모은다
 * (상속 핸들러 · 모듈 경로 · 버전 · 전역 접두어가 모두 반영된 결과).
 */
export async function registeredRoutes(module: object, setup: (app: NestFastifyApplication) => unknown = configureApp): Promise<RegisteredRoute[]> {
  const adapter = new FastifyAdapter();
  const out: RegisteredRoute[] = [];
  adapter.getInstance().addHook('onRoute', (o) => {
    for (const m of [o.method].flat()) out.push({ method: String(m).toUpperCase(), path: docPath(o.url) });
  });
  const app = await NestFactory.create<NestFastifyApplication>(module, adapter, { preview: true, logger: false, abortOnError: false });
  try {
    await setup(app);
    await app.init();
  } finally {
    await app.close();
  }
  return out;
}

/**
 * 등록 라우트 ↔ 문서 operation(메서드 + 경로) 대조 — 문제 줄 목록(없으면 빈 배열).
 * 제외는 UNDOCUMENTED_ROUTES와 GET이 있는 경로의 HEAD(Fastify 자동)뿐이다.
 */
export function compareRegistered(registered: readonly RegisteredRoute[], doc: DocLike): string[] {
  const keys = new Set(registered.map((r) => `${r.method} ${r.path}`));
  const documented = (k: string) => !UNDOCUMENTED_ROUTES.includes(k) && !(k.startsWith('HEAD ') && keys.has(`GET ${k.slice(5)}`));
  const ops = docOperations(doc);
  const problems: string[] = [];
  for (const k of keys) if (documented(k) && !ops.has(k)) problems.push(`${k}: Fastify에 등록됐는데 문서에 없습니다`);
  for (const k of ops.keys()) if (!keys.has(k)) problems.push(`${k}: 문서에 있는데 Fastify에 등록되지 않았습니다`);
  return problems;
}
