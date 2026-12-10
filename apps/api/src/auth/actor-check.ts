import type { FastifyRequest } from 'fastify';
import { ACTOR_HEADER, isActorMethod, judgeActor, needsActorHeader, type ActorMismatchReason } from '@neodb/domain';

/**
 * 쓰기 요청 행위자 확인(F-721 · D-077 · T-P3-002) — 전역 가드(AppGuard)가 세션 확인 직후 · 권한 판정 전에 부른다.
 * 판정 규칙은 @neodb/domain(needsActorHeader · judgeActor)을 그대로 쓴다 — 여기서는 요청에서 헤더 값을 꺼내는 일만 한다.
 * 설정으로 끄지 않는다(D-077 — 끄면 보안이 낮아진다).
 */

const HEADER = ACTOR_HEADER.toLowerCase();
/** 같은 헤더가 둘 이상 — 값 문자열과 섞이지 않게 기호로 */
export const MULTIPLE_ACTOR: unique symbol = Symbol('multiple-actor');

/** 라우트 경로(Fastify `:id`) → 문서 경로 키(`{id}`) — domain 제외 목록은 문서 경로로 적혀 있다 */
const docPath = (url: string) => url.replace(/:(\w+)/g, '{$1}');

/**
 * 요청의 행위자 헤더 값 — 하나뿐일 때만 그 값. 같은 헤더가 여러 개(배열 · 원본 헤더에 둘 이상)이거나
 * 쉼표로 합쳐진 값(Node는 같은 이름 헤더를 ', '로 합친다)은 어느 계정인지 하나로 정할 수 없으므로 MULTIPLE_ACTOR(F-840).
 */
export function actorHeaderOf(req: Pick<FastifyRequest, 'headers' | 'raw'>): string | undefined | typeof MULTIPLE_ACTOR {
  const raw = req.raw?.rawHeaders ?? [];
  let seen = 0;
  for (let i = 0; i < raw.length; i += 2) if (raw[i]!.toLowerCase() === HEADER) seen++;
  if (seen > 1) return MULTIPLE_ACTOR;
  const v = req.headers[HEADER];
  if (Array.isArray(v)) return v.length === 1 ? v[0] : MULTIPLE_ACTOR;
  if (typeof v === 'string' && v.includes(',')) return MULTIPLE_ACTOR;
  return v;
}

/**
 * 이 요청을 거절할 이유 — 통과면 null. 대상 아님(GET · HEAD · 제외 operation)이면 null.
 * 헤더 없음 · 꼴 틀림 = missing, 다름 · 복수 = mismatch(detail.reason — 계정 id는 싣지 않는다).
 */
export function actorRejectReason(req: Pick<FastifyRequest, 'method' | 'headers' | 'raw' | 'routeOptions' | 'url'>, sessionUserId: string): ActorMismatchReason | null {
  if (!isActorMethod(req.method)) return null; // GET · HEAD · OPTIONS — 대상 아님
  // 등록된 라우트 경로(routeOptions.url — 경로 매개변수 자리 그대로)로 제외 목록을 본다. 없으면 요청 경로(물음표 앞)
  const path = docPath(req.routeOptions?.url ?? (req.url ?? '').split('?')[0]!);
  if (!needsActorHeader(req.method, path)) return null;
  const v = actorHeaderOf(req);
  if (v === MULTIPLE_ACTOR) return 'mismatch';
  return judgeActor(v, sessionUserId);
}
