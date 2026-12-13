import { describe, expect, it } from 'vitest';
import { schema } from '@neodb/db';
import { effectivePwDays, policyDto, readPolicy, sessionTiming, type PolicyRow } from '../../src/auth/auth-policy.js';
import { IDLE_MIN, idleMinOf } from '../../src/auth/session.service.js';

// T-P4-302 — 인증 방식 행 읽기 · 비밀번호 기한 일수 · 세션 남은 시간 값(MeAuthFields · AuthPolicy)
const row: PolicyRow = { mode: 'local', sso: null, breakGlassNets: [], pwDays: 90, idleMin: 30, warnMin: 5, rev: 0, updatedAt: null, updatedBy: null };
const dbOf = (rows: unknown[]) => ({ select: () => ({ from: (t: unknown) => ({ where: () => Object.assign(Promise.resolve(t === schema.authPolicy ? rows : []), { for: async () => rows }) }) }) });

describe('[T-P4-302] 인증 방식 행 · 기한 · 세션 값', () => {
  it('[BH-login-029] 비밀번호 기한 일수 — NEODB_PW_DAYS가 있으면 그것(1 ~ 365, 틀리면 기본 90), 없으면 행 값', () => {
    expect(effectivePwDays({ pwDays: 60 }, {})).toBe(60);
    expect(effectivePwDays({ pwDays: 60 }, { NEODB_PW_DAYS: '2' })).toBe(2);
    expect(effectivePwDays({ pwDays: 60 }, { NEODB_PW_DAYS: ' ' })).toBe(60);
    expect(effectivePwDays({ pwDays: 60 }, { NEODB_PW_DAYS: '999' })).toBe(90);
  });

  it('[BH-login-004] 세션 값 — 유휴 분은 세션 판정 값(30), 알림 분은 행 값이되 유휴보다 작게, 절대 만료는 세션 행 값', () => {
    const at = new Date('2026-12-13T03:00:00Z');
    expect(sessionTiming({ warnMin: 5 }, at)).toEqual({ idleMin: 30, warnMin: 5, absoluteExpiresAt: '2026-12-13T03:00:00.000Z' });
    expect(sessionTiming({ warnMin: 60 }, at).warnMin).toBe(29);
  });

  it('[BH-login-004] TP4302-09 유휴 분은 세션 판정과 응답이 같은 값 — SESSION_IDLE_MIN을 한 번 5 ~ 480(정수)으로 맞춰 둘 다 쓴다', () => {
    expect(idleMinOf('2')).toBe(5);
    expect(idleMinOf('600')).toBe(480);
    expect(idleMinOf('45.7')).toBe(45);
    expect(idleMinOf(undefined)).toBe(30);
    expect(idleMinOf('abc')).toBe(30);
    expect(sessionTiming({ warnMin: 5 }, new Date(0)).idleMin).toBe(IDLE_MIN);
  });

  it('행이 없으면 ID만 · rev 0, 있으면 저장 모양(IdP 주소 원문) · ID만이면 sso null', async () => {
    expect(await readPolicy(dbOf([]) as never)).toEqual(row);
    const r = {
      mode: 'sso', ssoProtocol: 'saml', ssoEntryUrl: 'https://IdP.test/sso', ssoIssuer: 'urn:x', ssoClientId: null, ssoSpEntityId: 'sp', ssoCertRef: 'file:/run/secrets/a', ssoClientSecretRef: null,
      ssoIdClaim: null, pwDays: 60, idleMin: 30, warnMin: 5, breakGlassNets: ['10.0.0.0/8'], rev: 3, updatedAt: new Date('2026-12-13T00:00:00Z'), updatedBy: 'adm',
    };
    const got = await readPolicy(dbOf([r]) as never, true);
    expect(got).toMatchObject({ mode: 'sso', rev: 3, updatedAt: '2026-12-13T00:00:00.000Z', breakGlassNets: ['10.0.0.0/8'], sso: { protocol: 'saml', entryUrl: 'https://IdP.test/sso', certRef: 'file:/run/secrets/a' } });
    expect((await readPolicy(dbOf([{ ...r, mode: 'local' }]) as never)).sso).toBeNull();
    expect(policyDto(got, {})).toMatchObject({ pwMin: 9, pwDays: 60, lockFails: 5, lockMin: 10, idleMin: 30, warnMin: 5, rev: 3 });
  });
});
