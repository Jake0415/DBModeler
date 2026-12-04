import 'reflect-metadata';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiError } from '@neodb/domain';

// 비밀번호 검증 함수 호출을 센다 — 실제 Argon2 검증은 그대로 돈다(호출만 기록)
vi.mock('@node-rs/argon2', async (orig) => {
  const m = await orig<typeof import('@node-rs/argon2')>();
  return { ...m, verify: vi.fn(m.verify) };
});
const argon = await import('@node-rs/argon2');
const { AuthController } = await import('../src/auth/auth.controller.js');

// T-P1-F138 수정 1 — TPF138-01: 없는 ID · SSO 계정도 같은 매개변수의 Argon2 검증을 거친다(처리 시간으로 계정 유무를 드러내지 않는다, 14 §8 시도 제한)
describe('[TPF138-01] 로그인 실패 경로 — 계정이 없거나 SSO여도 비밀번호 검증과 실패 기록 문장을 똑같이 거친다', () => {
  const verify = vi.mocked(argon.verify);
  let rows: unknown[];
  const recordLoginFailure = vi.fn(async () => null);
  const db = {
    select: () => ({ from: () => ({ where: async () => rows }) }),
    transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn({ tx: true }),
  };
  const audit = { write: vi.fn(async () => undefined) };
  const ctl = new AuthController(db as never, { recordLoginFailure } as never, audit as never);
  const req = { ip: '10.0.0.1', cookies: {}, headers: {} } as never;
  const res = { setCookie: vi.fn() } as never;
  const login = (id: string) => ctl.login({ id, password: 'Wrong!pass1' }, req, res).then(() => 'ok', (e: { getResponse(): unknown }) => e.getResponse());

  beforeEach(() => { verify.mockClear(); recordLoginFailure.mockClear(); audit.write.mockClear(); });

  it('없는 ID — 더미 해시로 verify를 한 번 부르고(argon2id 같은 매개변수), 실패 기록 문장도 같은 트랜잭션 모양으로 보낸다 · 401 같은 본문', async () => {
    rows = [];
    expect(await login('no-such-id')).toEqual(apiError('AUTH_INVALID_CREDENTIALS'));
    expect(verify).toHaveBeenCalledTimes(1);
    const [h, pw] = verify.mock.calls[0]!;
    expect(String(h)).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(pw).toBe('Wrong!pass1');
    expect(recordLoginFailure).toHaveBeenCalledTimes(1);
    expect(audit.write).not.toHaveBeenCalled(); // 0행 — 감사 없음
  });

  it('SSO 계정 · 비밀번호 없는 계정 — 저장된 해시 대신 더미 해시로 verify를 부른다 · 401 같은 본문', async () => {
    for (const u of [{ id: 'sso-1', auth: 'sso', pwHash: null, status: 'active', fails: 0, sessRev: 0 }, { id: 'nopw', auth: 'local', pwHash: null, status: 'active', fails: 0, sessRev: 0 }]) {
      verify.mockClear(); recordLoginFailure.mockClear();
      rows = [u];
      expect(await login(u.id)).toEqual(apiError('AUTH_INVALID_CREDENTIALS'));
      expect(verify, u.id).toHaveBeenCalledTimes(1);
      expect(String(verify.mock.calls[0]![0])).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
      expect(recordLoginFailure, u.id).toHaveBeenCalledTimes(1);
    }
  });
});
