import { RequestMethod } from '@nestjs/common';
import { MODULE_METADATA, METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { Reflector } from '@nestjs/core';
import { ERROR_CODES, type ErrorCode } from '@neodb/domain';
import { readPermMeta, type PermMark } from '../auth/perm-meta.js';
import { ERRORS_META } from '../common/error-meta.js';

/** 전역 접두어 — main.ts와 문서 내보내기가 같이 쓴다. 운영 점검 경로는 접두어 없이(문서에서도 뺀다) */
export const API_PREFIX = 'api/v1';
export const PREFIX_EXCLUDE = ['healthz', 'readyz'];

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
const asList = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : [v === undefined ? '' : String(v)]);
const errIndex = (c: ErrorCode) => ERROR_CODES.indexOf(c);

/**
 * 가드에서 나는 오류(AppGuard 순서): 쓰기 요청의 출처 검사 → 세션 없음 · 만료 · 회수 → 변경 전용 세션 → 권한 id.
 * 가드 동작이 바뀌면 여기도 같이 바꾼다(시험이 가드 판정과 표시를 대조한다).
 */
function guardErrors(method: string, perm: PermMark | undefined, pwChangeAllowed: boolean): ErrorCode[] {
  const out: ErrorCode[] = [];
  if (method !== 'GET' && method !== 'HEAD') out.push('SESSION_ORIGIN_MISMATCH');
  if (perm === '@public') return out;
  out.push('AUTH_REQUIRED', 'SESSION_EXPIRED', 'SESSION_REVOKED');
  if (!pwChangeAllowed) out.push('SESSION_PASSWORD_CHANGE_REQUIRED');
  if (perm !== undefined && perm !== '@session') out.push('FORBIDDEN');
  return out;
}

/** 컨트롤러들의 라우트 — 경로 · 메서드는 Nest 라우터 메타데이터, 권한 표시는 가드와 같은 읽기 함수(readPermMeta) */
export function collectRoutes(controllers: readonly Ctor[], reflector = new Reflector()): RouteInfo[] {
  const routes: RouteInfo[] = [];
  for (const controller of controllers) {
    const proto = controller.prototype as Record<string, unknown>;
    const ctrlExcluded = (Reflect.getMetadata(EXCLUDE_CONTROLLER, controller) as boolean[] | undefined)?.[0] === true;
    for (const methodKey of Object.getOwnPropertyNames(proto)) {
      if (methodKey === 'constructor') continue;
      const handler = Object.getOwnPropertyDescriptor(proto, methodKey)?.value as RouteInfo['handler'] | undefined;
      if (typeof handler !== 'function' || Reflect.getMetadata(PATH_METADATA, handler) === undefined) continue;
      const method = RequestMethod[Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod] ?? 'GET';
      const { perm, pwChangeAllowed } = readPermMeta(reflector, [handler, controller as never]);
      const own = reflector.getAllAndMerge<ErrorCode[]>(ERRORS_META, [handler, controller as never]) ?? [];
      const errors = [...new Set([...guardErrors(method, perm, pwChangeAllowed), ...own])].sort((a, b) => errIndex(a) - errIndex(b));
      const excluded = ctrlExcluded || (Reflect.getMetadata(EXCLUDE_ENDPOINT, handler) as { disable?: boolean } | undefined)?.disable === true;
      for (const cp of asList(Reflect.getMetadata(PATH_METADATA, controller))) {
        for (const hp of asList(Reflect.getMetadata(PATH_METADATA, handler))) {
          const rel = [trimSlashes(cp), trimSlashes(hp)].filter(Boolean).join('/');
          const full = PREFIX_EXCLUDE.includes(rel) ? rel : [API_PREFIX, rel].filter(Boolean).join('/');
          routes.push({ controller, handler, methodKey, method, path: `/${full}`.replace(/:(\w+)/g, '{$1}'), perm, errors, excluded });
        }
      }
    }
  }
  return routes;
}

const sameMark = (a: unknown, b: unknown) =>
  Array.isArray(a) && Array.isArray(b) ? JSON.stringify([...a].sort()) === JSON.stringify([...b].sort()) : a === b;

/**
 * x-perm 대조 — 라우트(가드 메타데이터)와 문서 operation(메서드 + 경로)을 하나하나. 문제 줄 목록(없으면 빈 배열).
 * 표시 빠짐 · 값 다름 · 문서에 없는 라우트 · 앱에 없는 operation 모두 문제다.
 */
export function comparePerms(routes: readonly RouteInfo[], doc: { paths?: Record<string, unknown> }): string[] {
  const problems: string[] = [];
  const ops = new Map<string, Record<string, unknown>>();
  for (const [path, item] of Object.entries(doc.paths ?? {})) {
    for (const m of HTTP_METHODS) {
      const op = (item as Record<string, unknown> | null)?.[m];
      if (op && typeof op === 'object') ops.set(`${m.toUpperCase()} ${path}`, op as Record<string, unknown>);
    }
  }
  const matched = new Set<string>();
  for (const r of routes) {
    if (r.excluded) continue;
    const key = `${r.method} ${r.path}`;
    const op = ops.get(key);
    if (op) matched.add(key);
    if (r.perm === undefined) problems.push(`${key}: 가드 메타데이터(권한 표시)가 없습니다`);
    else if (!op) problems.push(`${key}: 문서에 없는 라우트입니다`);
    else if (!sameMark(op['x-perm'], r.perm)) problems.push(`${key}: x-perm 「${JSON.stringify(op['x-perm'] ?? null)}」이 가드의 「${JSON.stringify(r.perm)}」과 다릅니다`);
  }
  for (const key of ops.keys()) if (!matched.has(key)) problems.push(`${key}: 앱에 없는 operation입니다`);
  return problems;
}
