import { type CanActivate, type ExecutionContext, Injectable, createParamDecorator } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyRequest } from 'fastify';
import { ROLE_NAME, type Actor } from '@neodb/domain';
import { canUser, permOf, type RulesCtx } from '@neodb/rules';
import { denied, unauth } from '../common/errors.js';
import { readPermMeta } from './perm-meta.js';
import { SESSION_COOKIE, SessionService, todayStr, type SessionInfo } from './session.service.js';

declare module 'fastify' {
  interface FastifyRequest { session?: SessionInfo | null }
}

/** 권한 표시 키 · 데코레이터는 perm-meta.ts 한 곳에 — 여기서는 다시 내보내기만(기존 import 경로 유지) */
export { CAN, Can, PUBLIC, Public, PW_CHANGE_OK, PwChangeAllowed } from './perm-meta.js';

export const CurrentActor = createParamDecorator((_: unknown, ctx: ExecutionContext): Actor => {
  const req = ctx.switchToHttp().getRequest<FastifyRequest>();
  return req.session!.actor;
});

/** 판정 입력 — B0은 사용자 목록 · 영역 없이(결재 판정은 B1 approval 모듈이 전체 입력으로 다시) */
export const baseCtx = (): RulesCtx => ({ today: todayStr(), org: { finalDict: true, finalModel: {} }, users: [], systemOfArea: () => null });

/**
 * 전역 가드 한 개:
 * 1) 세션 확인(@Public 제외) 2) 쓰기 요청은 같은 출처만(CSRF — 쿠키 세션) 3) 임시 비밀번호 세션은 변경만 4) @Can 권한
 */
@Injectable()
export class AppGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly sessions: SessionService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<FastifyRequest>();
    // 권한 표시는 OpenAPI 내보내기(x-perm)와 같은 읽기 함수로(05 §4-1 2)
    const { perm, pwChangeAllowed } = readPermMeta(this.reflector, [ctx.getHandler(), ctx.getClass()]);
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      const origin = req.headers.origin;
      if (origin && new URL(origin).host !== req.headers.host) throw denied('다른 출처의 요청은 받지 않습니다');
    }
    if (perm === '@public') return true;
    const token = req.cookies?.[SESSION_COOKIE];
    req.session = await this.sessions.resolve(token);
    if (!req.session) throw unauth();
    if (req.session.pwChangeOnly && !pwChangeAllowed) throw denied('임시 비밀번호를 먼저 바꾸세요');
    // '@session' · 표시 없음(undefined)은 세션만 확인한다
    if (perm !== undefined && perm !== '@session' && !canUser(baseCtx(), req.session.actor, perm)) {
      const p = permOf(perm);
      const who = p.roles.filter((r) => r !== '*').map((r) => ROLE_NAME[r as keyof typeof ROLE_NAME]).join(' · ');
      throw denied(`${who}만 할 수 있습니다 — ${p.n}`);
    }
    return true;
  }
}
