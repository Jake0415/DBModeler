import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  ACTOR_EXEMPT_OPERATIONS,
  ACTOR_HEADER,
  ACTOR_HEADER_REQUIRED,
  ACTOR_ID_MAX,
  ACTOR_METHODS,
  ACTOR_MISMATCH_CODE,
  ACTOR_MISMATCH_REASONS,
  ERRORS,
  MESSAGES,
  apiError,
  checkMessage,
  checkMessageForm,
  httpStatusOf,
  isActorExempt,
  isActorId,
  isActorMethod,
  isErrorCode,
  judgeActor,
  needsActorHeader,
} from '../src/index.js';

/** 쓰기 요청 행위자 확인 계약(T-P3-001 · F-721 · D-077) */
const OPEN = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../api-client/contract/open-operations.json'), 'utf8')) as {
  operations: Array<{ operationId: string; method: string; path: string; perm: string }>;
};
/** T-P4-301 auth-sso 조각의 공개 operation(앱 문서에 실리기 전 — 302가 open-operations.json으로 옮긴다) */
const AUTH_SSO_OPEN = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../api-client/test/fixtures/auth-sso.open-operations.json'), 'utf8')) as typeof OPEN;

describe('행위자 확인 오류 코드', () => {
  it('[F-721] SESSION_ACTOR_MISMATCH = 세션 영역 · 409 · error.session.actorMismatch · 근거 D-077 · F-721', () => {
    expect(isErrorCode('SESSION_ACTOR_MISMATCH')).toBe(true);
    expect(ACTOR_MISMATCH_CODE).toBe('SESSION_ACTOR_MISMATCH');
    const def = ERRORS.SESSION_ACTOR_MISMATCH;
    expect(def.area).toBe('session');
    expect(def.status).toBe(409);
    expect(httpStatusOf('SESSION_ACTOR_MISMATCH')).toBe(409);
    expect(def.key).toBe('error.session.actorMismatch');
    expect(def.basis).toContain('D-077');
    expect(def.basis).toContain('F-721');
  });

  it('[F-721] 문구는 실패 형식 세 문장 — 화면을 연 뒤 계정이 바뀌었음을 알리고 새로 읽기를 안내한다', () => {
    const def = MESSAGES['error.session.actorMismatch'];
    expect(def.kind).toBe('failure');
    expect(checkMessage('error.session.actorMismatch')).toEqual([]);
    const e = apiError('SESSION_ACTOR_MISMATCH', undefined, { detail: { reason: 'mismatch' } });
    expect(e.code).toBe('SESSION_ACTOR_MISMATCH');
    expect(checkMessageForm(e.message, 'failure')).toEqual([]);
    expect(e.message.split('. ')).toHaveLength(3);
    expect(e.message).not.toContain('다른 탭'); // TP103-01 — 서버는 탭을 알 수 없다
    expect(e.message).toContain('계정');
    expect(e.detail).toEqual({ reason: 'mismatch' });
  });
});

describe('행위자 헤더 · 대상 규칙', () => {
  it('[F-721] 헤더 이름 · 대상 메서드(POST · PUT · PATCH · DELETE) · 헤더 없으면 거절(상수)', () => {
    expect(ACTOR_HEADER).toBe('X-NeoDB-Actor');
    expect([...ACTOR_METHODS]).toEqual(['POST', 'PUT', 'PATCH', 'DELETE']);
    expect(ACTOR_HEADER_REQUIRED).toBe(true);
    for (const m of ['post', 'PUT', 'patch', 'DELETE']) expect(isActorMethod(m)).toBe(true);
    for (const m of ['GET', 'head', 'OPTIONS', 'TRACE']) expect(isActorMethod(m)).toBe(false);
    expect([...ACTOR_MISMATCH_REASONS]).toEqual(['missing', 'mismatch']);
  });

  it('[F-721] 제외 목록 = 로그인 · 로그아웃(이유 있음) — 비밀번호 변경은 대상, 허용 목록 판정이 모두 끝났다', () => {
    // T-P4-301: 비상 로그인 · SAML 돌아오기(조각 허용 목록 — 302가 앱 문서 · open-operations.json으로 옮긴다)
    expect(ACTOR_EXEMPT_OPERATIONS.map((e) => e.operationId)).toEqual(['authLogin', 'authLogout', 'authBreakGlass', 'authSsoSamlAcs']);
    for (const e of ACTOR_EXEMPT_OPERATIONS) expect(e.reason.trim().length).toBeGreaterThan(0);
    // 제외 항목은 허용 목록의 operation과 메서드 · 경로가 같다(지운 · 옮긴 operation이 제외로 남지 않게)
    for (const e of ACTOR_EXEMPT_OPERATIONS) {
      const o = [...OPEN.operations, ...AUTH_SSO_OPEN.operations].find((x) => x.operationId === e.operationId);
      expect(o, e.operationId).toBeDefined();
      expect([o!.method, o!.path]).toEqual([e.method, e.path]);
    }
    // 허용 목록의 쓰기 operation 중 제외가 아닌 것 = 대상(비밀번호 변경 · 알림 읽음 · 알림 설정 저장 · 내 소속 변경 요청 · 그 요청 회수 — D-130 ①, 자기 자신 대상 쓰기)
    // T-P4-201: 내 위임 지정 · 끝내기 · 내 역할 변경 요청 · 그 요청 회수도 대상이다 — 세션 계정 자신을 바꾸는 쓰기라
    // 다른 탭에서 계정이 바뀌었으면 새 계정의 위임 · 역할 요청이 만들어진다(비밀번호 변경과 같은 이유). 제외 목록(로그인 · 로그아웃 · 비상 로그인 · SAML 돌아오기)은 그대로.
    // T-P4-203b: 내 세션 종료 · 내 프로필 저장도 대상이다 — 같은 이유(다른 탭에서 계정이 바뀌었으면 새 계정의 세션 · 프로필이 바뀐다). 서버 세션 가드가 검사(auth/guards.ts actorRejectReason)
    const writes = OPEN.operations.filter((o) => isActorMethod(o.method));
    expect(writes.filter((o) => needsActorHeader(o.method, o.path)).map((o) => o.operationId)).toEqual([
      'authChangePassword',
      'iamEndMyDelegation',
      'iamEndMySession',
      'iamSetMyDelegation',
      'iamSetMyProfile',
      'notifyMarkRead',
      'notifySetPrefs',
      'orgCreateMyProfileRequest',
      'orgCreateMyRoleRequest',
      'orgWithdrawMyProfileRequest',
      'orgWithdrawMyRoleRequest',
    ]);
    expect(needsActorHeader('GET', '/api/v1/auth/me')).toBe(false);
    expect(needsActorHeader('POST', '/api/v1/auth/login')).toBe(false);
    expect(needsActorHeader('post', '/api/v1/auth/logout')).toBe(false);
    expect(isActorExempt('GET', '/api/v1/auth/login')).toBe(false);
    expect(needsActorHeader('PUT', '/api/v1/areas/{areaId}/versions/{ver}/work')).toBe(true);
    expect(needsActorHeader('DELETE', '/api/v1/x')).toBe(true);
  });

  it('[F-721] 헤더 값 꼴 — 1 ~ 128자 보이는 ASCII만', () => {
    expect(isActorId('u-1')).toBe(true);
    expect(isActorId('a'.repeat(ACTOR_ID_MAX))).toBe(true);
    for (const bad of ['', ' ', 'a b', 'a'.repeat(ACTOR_ID_MAX + 1), '계정', 'a\nb', null, undefined, 1]) expect(isActorId(bad)).toBe(false);
  });

  it('[F-721] 서버 판정 — 같으면 통과, 다르면 mismatch, 없거나 꼴이 틀리면 missing(거절)', () => {
    expect(judgeActor('u-1', 'u-1')).toBeNull();
    expect(judgeActor('u-2', 'u-1')).toBe('mismatch');
    expect(judgeActor(undefined, 'u-1')).toBe('missing');
    expect(judgeActor(null, 'u-1')).toBe('missing');
    expect(judgeActor('', 'u-1')).toBe('missing');
    expect(judgeActor('a b', 'u-1')).toBe('missing');
  });

  it('[F-840] 복수 헤더는 거절(missing) — 배열(같은 헤더 여러 번)과 쉼표로 합친 값 모두. 같은 값이 겹쳐도 거절', () => {
    expect(judgeActor(['u-1', 'u-1'], 'u-1')).toBe('missing');
    expect(judgeActor(['u-1'], 'u-1')).toBe('missing');
    expect(judgeActor([], 'u-1')).toBe('missing');
    expect(judgeActor('u-1,u-1', 'u-1')).toBe('missing');
    expect(judgeActor('u-1, u-2', 'u-1')).toBe('missing');
    expect(judgeActor('u-2,u-1', 'u-1')).toBe('missing');
    expect(isActorId('a,b')).toBe(false);
    expect(judgeActor('u-1', 'u-1')).toBeNull();
  });
});
