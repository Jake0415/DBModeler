// 범위 거부(403 FORBIDDEN_SCOPE)의 시스템 코드 → 오류 화면 &scope=(F-1260 · D-123 ⑤ · TP4203-01, 목업 app.js 994 · ddl.html 87 · outputs.html 98)
import { describe, expect, it } from 'vitest';
import { authRedirect, deniedSystem, forbiddenPath } from '../src/session/authRedirect';

const qs = (to: string) => new URLSearchParams(to.slice(to.indexOf('?') + 1));

describe('deniedSystem — 서버가 돌려준 사용자 입력 코드만', () => {
  it('[TP4203-01] FORBIDDEN_SCOPE + detail.systemCode(꼴 맞음)만 코드, 그 밖은 undefined', () => {
    expect(deniedSystem({ code: 'FORBIDDEN_SCOPE', detail: { systemCode: 'SCM' } })).toBe('SCM');
    expect(deniedSystem({ code: 'FORBIDDEN_SCOPE' })).toBeUndefined();
    expect(deniedSystem({ code: 'FORBIDDEN_SCOPE', detail: { systemCode: 'x y&z' } })).toBeUndefined();
    expect(deniedSystem({ code: 'FORBIDDEN', detail: { systemCode: 'SCM' } })).toBeUndefined();
  });
});

describe('forbiddenPath · authRedirect의 scope', () => {
  it('[TP4203-01] forbiddenPath(need, what, scope) → &scope=, 꼴이 틀린 코드는 버린다', () => {
    expect(qs(forbiddenPath('n', 'w', 'SCM')).get('scope')).toBe('SCM');
    expect(qs(forbiddenPath('n', 'w', 'a&b')).has('scope')).toBe(false);
    expect(qs(forbiddenPath('n', 'w')).has('scope')).toBe(false);
  });
  it('[F-1769] 빈 문자열 scope = 범위 거부 · 코드 모름 → 빈 &scope=(오류 화면 범위 문구 + [마이페이지] · [홈으로])', () => {
    expect(qs(forbiddenPath('n', 'w', '')).get('scope')).toBe('');
  });
  it('[TP4203-01] 403 FORBIDDEN_SCOPE + 코드 → need · what 주소와 기본 403 주소 모두 &scope=', () => {
    const e = { code: 'FORBIDDEN_SCOPE', message: 'm', detail: { systemCode: 'SCM' } };
    const a = authRedirect(403, e, null, { need: '이 시스템 조회 범위', what: '공급망' })!;
    expect(qs(a.to).get('scope')).toBe('SCM');
    expect(qs(a.to).get('need')).toBe('이 시스템 조회 범위');
    const b = authRedirect(403, e, null)!;
    expect(b.to).toBe('/error?code=403&scope=SCM');
    expect(authRedirect(403, { code: 'FORBIDDEN', message: 'm', detail: { systemCode: 'SCM' } }, null)!.to).toBe('/error?code=403');
  });
});
