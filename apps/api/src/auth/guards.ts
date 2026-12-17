import { type CanActivate, type ExecutionContext, Injectable, createParamDecorator } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { ERRORS, ROLE_NAME, type Actor, type ActorMismatchDetail } from '@neodb/domain';
import { canUser, permOf, type RulesCtx } from '@neodb/rules';
import { AppError, fail } from '../common/errors.js';
import { armRequestDeadline } from '../common/request-deadline.js';
import { actorRejectReason } from './actor-check.js';
import { isPassiveSession } from './passive-session.js';
import { permIdsOf, readPermMeta } from './perm-meta.js';
import { SESSION_COOKIE, SessionService, effectivePwDays, todayStr, type SessionInfo } from './session.service.js';

declare module 'fastify' {
  interface FastifyRequest { session?: SessionInfo | null }
}

/** 권한 표시 키 · 데코레이터는 perm-meta.ts 한 곳에 — 여기서는 다시 내보내기만(기존 import 경로 유지) */
export { CAN, Can, DENY_DETAIL, DenyDetail, PUBLIC, Public, PW_CHANGE_OK, PwChangeAllowed } from './perm-meta.js';

/** Origin의 host가 요청 host와 같은가 — 해석할 수 없는 Origin(예: 'null')은 다른 출처로 본다 */
const sameHost = (origin: string, host: string | undefined): boolean => {
  try { return new URL(origin).host === host; } catch { return false; }
};

export const CurrentActor = createParamDecorator((_: unknown, ctx: ExecutionContext): Actor => {
  const req = ctx.switchToHttp().getRequest<FastifyRequest>();
  return req.session!.actor;
});

/** 판정 입력 — B0은 사용자 목록 · 영역 없이(결재 판정은 B1 approval 모듈이 전체 입력으로 다시) */
export const baseCtx = (): RulesCtx => ({ today: todayStr(), org: { finalDict: true, finalModel: {} }, users: [], systemOfArea: () => null });

/**
 * 전역 가드 한 개:
 * 1) 쓰기 요청은 같은 출처만(CSRF — 쿠키 세션) 2) 세션 확인(@Public 제외) 3) 쓰기 요청 행위자 확인(F-721 — 409, 제외: 로그인 · 로그아웃)
 * 4) 임시 비밀번호 세션은 변경만 5) @Can 권한
 * 거부는 모두 domain 오류 코드(F-138) — 상태(401 · 403)와 허용 · 거부 판정은 그대로다.
 */
@Injectable()
export class AppGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly sessions: SessionService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<FastifyRequest>();
    // 권한 표시는 OpenAPI 내보내기(x-perm)와 같은 읽기 함수로(05 §4-1 2)
    const { perm, pwChangeAllowed, crossSiteForm, denyDetail, denyBy, deadlineMs } = readPermMeta(this.reflector, [ctx.getHandler(), ctx.getClass()]);
    // 출처 검사 제외는 공개 경로의 CrossSiteForm 표시(SAML ACS — IdP 사이트의 폼 POST)뿐이다(readPermMeta가 공개일 때만 true)
    if (req.method !== 'GET' && req.method !== 'HEAD' && !crossSiteForm) {
      const origin = req.headers.origin;
      if (origin && !sameHost(origin, req.headers.host)) throw fail('SESSION_ORIGIN_MISMATCH');
    }
    if (perm === '@public') return true;
    const token = req.cookies?.[SESSION_COOKIE];
    // 요청 마감(@RequestDeadline — 상태 API 2초, TP6201-RR1-03): 수신 시각부터 센 마감 안에서 세션을 확인한다(넘으면 503 · 진행 중 질의 취소)
    const deadlineAt = armRequestDeadline(deadlineMs, req, () => ctx.switchToHttp().getResponse<FastifyReply>());
    // 사람이 한 활동이 아닌 요청(SSE 연결)은 유휴 시각을 늘리지 않는다(T-P3-702)
    const opts = { ...(isPassiveSession(ctx) ? { touch: false } : {}), ...(deadlineAt != null ? { deadlineAt } : {}) };
    const r = await this.sessions.resolve(token, opts);
    // 401 셋(판정 ①): 쿠키 없음 AUTH_REQUIRED · 유휴 · 절대 만료 · 행 없음 · 계정 사용 기한 지남 SESSION_EXPIRED · 회수 · 중지 SESSION_REVOKED
    if ('reason' in r) throw fail(r.reason);
    req.session = r.session;
    // 행위자 확인(F-721 · D-077 · T-P3-002) — 인증 직후 · 변경 전용 세션 · 권한 판정 전: 쓰기 요청의 행위자 헤더 ≠ 세션 계정(또는 없음 · 복수)이면
    // 쓰기 전에 409. 앞 계정 권한으로 판정되거나 403 이유로 새 계정 권한이 드러나지 않게 먼저 본다. 설정으로 끄지 않는다
    const actorReason = actorRejectReason(req, r.session.actor.id);
    if (actorReason) throw fail('SESSION_ACTOR_MISMATCH', undefined, { detail: { reason: actorReason } satisfies ActorMismatchDetail });
    // 변경 전용 세션 — 임시 비밀번호면 SESSION_PASSWORD_CHANGE_REQUIRED, 아니면 비밀번호 기한 지남(로그인 pwChangeReason expired)이라 SESSION_PASSWORD_EXPIRED(TP4302-06)
    if (req.session.pwChangeOnly && !pwChangeAllowed) {
      if (req.session.actor.pwTemp) throw fail('SESSION_PASSWORD_CHANGE_REQUIRED');
      throw fail('SESSION_PASSWORD_EXPIRED', { days: effectivePwDays(req.session.policy) });
    }
    // '@session' · 표시 없음(undefined)은 세션만 확인한다
    // 권한 id 배열(05 §1-1 OR)은 그중 하나라도 있으면 통과 — 어느 것이 맞는지는 서비스가 대상 상태로 다시 판정(T-P2-202)
    const pids = permIdsOf(perm);
    const actor = req.session.actor;
    if (pids.length && !pids.some((pid) => canUser(baseCtx(), actor, pid))) {
      // 계약이 역할별 403 사유를 정한 operation(DenyBy — F-1806)은 그 사유로. 허용 · 거부 판정은 위 그대로다
      const own = denyBy?.(actor);
      if (own) throw own;
      const p = permOf(pids[0]!);
      const who = [...new Set(pids.flatMap((pid) => permOf(pid).roles).filter((r) => r !== '*'))].map((r) => ROLE_NAME[r as keyof typeof ROLE_NAME]).join(' · ');
      // 문구는 서버 글자 그대로 — domain error.permission.forbidden({roles}만 {action}할 수 있습니다)에 PERMS 명사구가 맞지 않는다(판정 ② · F-177). 배열이면 이름은 첫 id
      throw new AppError(ERRORS.FORBIDDEN.status, 'FORBIDDEN', `${who}만 할 수 있습니다 — ${p.n}`, undefined, { perm, ...(denyDetail ?? {}) });
    }
    return true;
  }
}
