import { describe, expect, it } from 'vitest';
import { MULTIPLE_ACTOR, actorHeaderOf, actorRejectReason } from '../src/auth/actor-check.js';

// T-P3-002 단위 — 행위자 헤더 꺼내기 · 판정(F-721 · F-840). 판정 규칙 자체는 @neodb/domain(judgeActor · needsActorHeader) 시험이 덮는다.
type Req = Parameters<typeof actorRejectReason>[0];
const req = (o: { method?: string; url?: string; route?: string; headers?: Record<string, string | string[]>; raw?: string[] }): Req =>
  ({
    method: o.method ?? 'POST',
    url: o.url ?? '/api/v1/systems',
    routeOptions: o.route === undefined ? undefined : { url: o.route },
    headers: o.headers ?? {},
    raw: { rawHeaders: o.raw ?? [] },
  }) as unknown as Req;

describe('[F-721] actorHeaderOf — 헤더 값 하나만', () => {
  it('[F-721][F-873] 없음 → undefined · 하나 → 그 값 · 배열은 원소 수와 관계없이 그대로(domain judgeActor가 거절 — F-840)', () => {
    expect(actorHeaderOf(req({}))).toBeUndefined();
    expect(actorHeaderOf(req({ headers: { 'x-neodb-actor': 'u1' } }))).toBe('u1');
    expect(actorHeaderOf(req({ headers: { 'x-neodb-actor': ['u1'] } }))).toEqual(['u1']);
  });
  it('[F-840] 원본 헤더에 같은 이름 둘 이상(대소문자 무시) → MULTIPLE_ACTOR, 배열 · 쉼표 결합형은 값 그대로(judgeActor가 missing으로 거절)', () => {
    expect(actorHeaderOf(req({ headers: { 'x-neodb-actor': ['u1', 'u1'] } }))).toEqual(['u1', 'u1']);
    expect(actorHeaderOf(req({ headers: { 'x-neodb-actor': 'u1, u2' } }))).toBe('u1, u2');
    expect(actorHeaderOf(req({ headers: { 'x-neodb-actor': 'u1' }, raw: ['X-NeoDB-Actor', 'u1', 'x-neodb-actor', 'u1'] }))).toBe(MULTIPLE_ACTOR);
    expect(actorHeaderOf(req({ headers: { 'x-neodb-actor': 'u1' }, raw: ['X-NeoDB-Actor', 'u1', 'Cookie', 'a'] }))).toBe('u1');
  });
});

describe('[F-721] actorRejectReason — 대상 · 판정', () => {
  it('[F-721] GET · HEAD · OPTIONS는 대상 아님 — 헤더가 없어도 null', () => {
    for (const method of ['GET', 'HEAD', 'OPTIONS']) expect(actorRejectReason(req({ method }), 'u1')).toBeNull();
  });
  it('[F-721] 쓰기 4 메서드 — 없음 missing · 다름 mismatch · 같음 null', () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      expect(actorRejectReason(req({ method }), 'u1'), method).toBe('missing');
      expect(actorRejectReason(req({ method, headers: { 'x-neodb-actor': 'u2' } }), 'u1'), method).toBe('mismatch');
      expect(actorRejectReason(req({ method, headers: { 'x-neodb-actor': 'u1' } }), 'u1'), method).toBeNull();
    }
  });
  it('[F-840 · F-873] 복수 헤더(배열 — 원소 하나여도 · 쉼표 결합형 · 원본 헤더 둘 이상)는 같은 계정 값이어도 missing(domain judgeActor · 계약 문구)', () => {
    expect(actorRejectReason(req({ headers: { 'x-neodb-actor': ['u1', 'u1'] } }), 'u1')).toBe('missing');
    expect(actorRejectReason(req({ headers: { 'x-neodb-actor': ['u1'] } }), 'u1')).toBe('missing');
    expect(actorRejectReason(req({ headers: { 'x-neodb-actor': 'u1,u1' } }), 'u1')).toBe('missing');
    expect(actorRejectReason(req({ headers: { 'x-neodb-actor': 'u1' }, raw: ['x-neodb-actor', 'u1', 'X-NEODB-ACTOR', 'u1'] }), 'u1')).toBe('missing');
  });
  it('[F-721] 제외 operation(로그인 · 로그아웃)은 등록 라우트 경로로 판정 — 쿼리가 붙어도 · 비밀번호 변경은 대상', () => {
    expect(actorRejectReason(req({ route: '/api/v1/auth/logout', url: '/api/v1/auth/logout' }), 'u1')).toBeNull();
    expect(actorRejectReason(req({ url: '/api/v1/auth/login?x=1' }), 'u1')).toBeNull();
    expect(actorRejectReason(req({ route: '/api/v1/auth/password', url: '/api/v1/auth/password' }), 'u1')).toBe('missing');
  });
  it('[F-721] 경로 매개변수 자리(`:id`)는 문서 경로(`{id}`)로 바꿔 본다 — 제외 목록 밖이면 대상', () => {
    expect(actorRejectReason(req({ method: 'PUT', route: '/api/v1/areas/:areaId/versions/:ver/work', url: '/api/v1/areas/a/versions/1/work' }), 'u1')).toBe('missing');
  });
});
