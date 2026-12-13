import 'reflect-metadata';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { schema } from '@neodb/db';
import { apiError } from '@neodb/domain';

// 비밀번호 검증 · 해시 생성 함수 호출을 센다 — 실제 Argon2는 그대로 돈다(호출과 끝난 순서만 기록)
const order: string[] = [];
vi.mock('@node-rs/argon2', async (orig) => {
  const m = await orig<typeof import('@node-rs/argon2')>();
  return { ...m, verify: vi.fn(m.verify), hash: vi.fn(async (...a: Parameters<typeof m.hash>) => { const h = await m.hash(...a); order.push('hash-done'); return h; }) };
});
const argon = await import('@node-rs/argon2');
const realVerify = (await vi.importActual<typeof import('@node-rs/argon2')>('@node-rs/argon2')).verify;
const { AuthController } = await import('../src/auth/auth.controller.js');
const { DB } = await import('../src/common/db.provider.js');
const { SessionService } = await import('../src/auth/session.service.js');
const { AuditService } = await import('../src/common/audit.service.js');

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

  beforeAll(() => ctl.onModuleInit()); // 기동 때 더미 해시를 만든다(Nest가 요청 전에 부른다)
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

// T-P1-F138 수정 2 — TPF138-01 ①: 더미 해시는 기동 때(요청을 받기 전에) 만든다. 준비에 실패하면 기동이 실패한다(app.init이 거절)
describe('[TPF138-01] 더미 해시 — 기동 때 미리 만든다', () => {
  const hash = vi.mocked(argon.hash);
  const verify = vi.mocked(argon.verify);
  let app: NestFastifyApplication | undefined;
  afterEach(async () => { await app?.close().catch(() => undefined); app = undefined; hash.mockClear(); verify.mockClear(); order.length = 0; });

  const build = async () => {
    const db = { select: () => ({ from: () => ({ where: async () => { order.push('select'); return []; } }) }), transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn({}) };
    class LoginOnly {}
    Module({ controllers: [AuthController], providers: [{ provide: DB, useValue: db }, { provide: SessionService, useValue: { recordLoginFailure: async () => null } }, { provide: AuditService, useValue: { write: async () => undefined } }] })(LoginOnly);
    app = await NestFactory.create<NestFastifyApplication>(LoginOnly, new FastifyAdapter(), { logger: false });
    hash.mockClear(); order.length = 0;
    return app;
  };

  it('[TPF138-01] 기동(app.init) 안에서 해시 생성이 끝나고, 기동 직후 첫 없는 ID 요청은 해시를 새로 만들지 않고 그 해시로 검증만 한다', async () => {
    const a = await build();
    await a.init();
    await a.getHttpAdapter().getInstance().ready();
    expect(hash).toHaveBeenCalledTimes(1);
    expect(order).toEqual(['hash-done']); // 요청을 받기 전에 끝났다
    const made = await hash.mock.results[0]!.value;
    const r = await a.inject({ method: 'POST', url: '/auth/login', payload: { id: 'no-such-id', password: 'Wrong!pass1' } });
    expect(r.statusCode).toBe(401);
    expect(r.json()).toEqual(apiError('AUTH_INVALID_CREDENTIALS'));
    expect(hash).toHaveBeenCalledTimes(1); // 요청 중에 새로 만들지 않았다
    expect(order).toEqual(['hash-done', 'select']);
    expect(verify).toHaveBeenCalledWith(made, 'Wrong!pass1');
  });

  it('[TPF138-01] 해시 준비가 실패하면 기동이 실패한다(요청을 받는 반쯤 준비된 상태가 없다)', async () => {
    const a = await build();
    hash.mockRejectedValueOnce(new Error('argon2 unavailable'));
    await expect(a.init()).rejects.toThrow('argon2 unavailable');
  });
});

// T-P1-F138 수정 2 — TPF138-01 ②: 로그인 실패 응답(AUTH_INVALID_CREDENTIALS)은 요청을 받은 때부터 최소 응답 시간(바닥)이 지난 뒤에 나간다.
// 갈래마다 다른 비용(실제 계정만 실패 횟수 UPDATE + 감사 INSERT)이 바닥 안에서 끝나면 응답 시각이 같다 — 가짜 시계로 판정
describe('[TPF138-01] 로그인 실패 응답 — 최소 응답 시간 바닥', () => {
  const FLOOR = 400;
  const verify = vi.mocked(argon.verify);
  let rows: unknown[];
  const recordLoginFailure = vi.fn();
  const audit = { write: vi.fn() };
  const db = {
    // 인증 방식 행(T-P4-302 — iam.auth_policy)은 없음(ID만) — 사용자 행 읽기만 시간이 든다
    select: () => ({ from: (t: unknown) => ({ where: async () => { if (t === schema.authPolicy) return []; vi.advanceTimersByTime(3); return rows; } }) }),
    // 세션 만들기 직전 정책 재확인(TP4302-05 — 공유 잠금 + 인증 방식 행 다시 읽기)도 같은 가짜로
    transaction: async (fn: (tx: unknown) => Promise<unknown>) => { vi.advanceTimersByTime(2); return fn({ execute: async () => [], select: db.select }); },
  };
  const req = { ip: '10.0.0.1', cookies: {}, headers: {} } as never;
  const res = { setCookie: vi.fn() } as never;
  let ctl: InstanceType<typeof AuthController>;
  const prevFloor = process.env.AUTH_FAIL_FLOOR_MS;

  beforeAll(async () => {
    process.env.AUTH_FAIL_FLOOR_MS = String(FLOOR);
    ctl = new AuthController(db as never, { recordLoginFailure, startLogin: async () => ({ token: 't' }) } as never, audit as never);
    await (ctl as unknown as { onModuleInit?: () => Promise<void> }).onModuleInit?.();
    vi.useFakeTimers({ now: new Date('2026-12-04T00:00:00Z') });
  });
  afterAll(() => {
    vi.useRealTimers();
    verify.mockImplementation(realVerify);
    if (prevFloor === undefined) delete process.env.AUTH_FAIL_FLOOR_MS; else process.env.AUTH_FAIL_FLOOR_MS = prevFloor;
  });
  beforeEach(() => {
    // 검증 비용 30ms — 실제 계정 실패에만 실패 기록(UPDATE 1행) 5ms + 감사 INSERT 20ms가 더 붙는다
    verify.mockImplementation(async (_h, pw) => { vi.advanceTimersByTime(30); return pw === 'Right!pass1'; });
    recordLoginFailure.mockImplementation(async (_tx: unknown, u: { sessRev: number }) => { vi.advanceTimersByTime(5); return u.sessRev >= 0 && (rows[0] as { auth?: string } | undefined)?.auth === 'local' ? { locked: false } : null; });
    audit.write.mockImplementation(async () => { vi.advanceTimersByTime(20); });
  });

  /** 로그인 한 번 — 요청 시각부터 응답이 나간 시각까지(가짜 시계 ms)와 결과 */
  const timed = async (id: string, password: string) => {
    const t0 = Date.now();
    let at = -1;
    const p = ctl.login({ id, password }, req, res).then((v) => v, (e: { getResponse(): unknown }) => e.getResponse()).finally(() => { at = Date.now(); });
    await vi.runAllTimersAsync();
    return { result: await p, ms: at - t0 };
  };
  const local = { id: 'kim', name: '김', auth: 'local', pwHash: '$argon2id$v=19$m=19456,t=2,p=1$c2FsdHNhbHQ$aGFzaGhhc2hoYXNo', status: 'active', fails: 0, sessRev: 0, pwTemp: false, pwAt: null, until: null, lockUntil: null };
  const sso = { ...local, id: 'sso-1', auth: 'sso', pwHash: null };

  it('[TPF138-01] 없는 ID · 틀린 비밀번호(실패 기록 + 감사) · SSO 계정 · 빈 칸 — 모두 요청 뒤 정확히 바닥 시각에 같은 401 본문', async () => {
    const out: Record<string, number> = {};
    for (const [name, r, id, pw] of [['없는 ID', [], 'no-such-id', 'Wrong!pass1'], ['틀린 비밀번호', [local], 'kim', 'Wrong!pass1'], ['SSO', [sso], 'sso-1', 'Wrong!pass1'], ['빈 칸', [], 'kim', '']] as const) {
      rows = [...r];
      const t = await timed(id, pw);
      expect(t.result, name).toEqual(apiError('AUTH_INVALID_CREDENTIALS'));
      out[name] = t.ms;
    }
    expect(audit.write).toHaveBeenCalledTimes(1); // 실제 계정 실패에만 감사(비용이 다른 갈래가 실제로 있었다)
    expect(out).toEqual({ '없는 ID': FLOOR, '틀린 비밀번호': FLOOR, 'SSO': FLOOR, '빈 칸': FLOOR });
  });

  it('[TPF138-01] 바닥보다 오래 걸린 실패는 더 기다리지 않는다 · 성공(로그인함)에는 바닥이 없다', async () => {
    rows = [local];
    audit.write.mockImplementationOnce(async () => { vi.advanceTimersByTime(FLOOR + 100); });
    const slow = await timed('kim', 'Wrong!pass1');
    expect(slow).toEqual({ result: apiError('AUTH_INVALID_CREDENTIALS'), ms: 3 + 30 + 2 + 5 + FLOOR + 100 });
    rows = [local];
    const ok = await timed('kim', 'Right!pass1');
    expect(ok.result).toEqual({ ok: true, pwChangeRequired: false, pwChangeReason: null, pwDays: 90 });
    expect(ok.ms).toBeLessThan(FLOOR);
  });
});

// T-P1-27 수정 1 — TP127-01: 5회째 실패로 잠기면 감사는 act ‘계정 잠김’ · 대상 ‘이름 (아이디)’ · 사유 ‘비밀번호 5회 실패’(목업 login.html 84줄, BH-login-011)
describe('[BH-login-011] 로그인 잠김 — 감사 기록 문구', () => {
  const verify = vi.mocked(argon.verify);
  let rows: unknown[];
  const recordLoginFailure = vi.fn();
  const tx = { tx: true };
  const db = {
    select: () => ({ from: () => ({ where: async () => rows }) }),
    transaction: async (fn: (t: unknown) => Promise<unknown>) => fn(tx),
  };
  const audit = { write: vi.fn(async () => undefined) };
  const ctl = new AuthController(db as never, { recordLoginFailure } as never, audit as never);
  const req = { ip: '10.0.0.9', cookies: {}, headers: {} } as never;
  const res = { setCookie: vi.fn() } as never;
  const kim = { id: 'kim', name: '김민수', auth: 'local', pwHash: '$argon2id$v=19$m=19456,t=2,p=1$c2FsdHNhbHQ$aGFzaGhhc2hoYXNo', status: 'active', fails: 4, sessRev: 0, pwTemp: false, until: null, lockUntil: null };
  const login = () => ctl.login({ id: 'kim', password: 'Wrong!pass1' }, req, res).then(() => 'ok', (e: { getResponse(): unknown }) => e.getResponse());

  beforeAll(() => ctl.onModuleInit());
  beforeEach(() => { recordLoginFailure.mockReset(); audit.write.mockClear(); verify.mockImplementation(async () => false); });
  afterAll(() => { verify.mockImplementation(realVerify); });

  it('[BH-login-011] 5회째 실패로 잠김 — 같은 트랜잭션에서 act ‘계정 잠김’ · target ‘김민수 (kim)’ · why ‘비밀번호 5회 실패’ · 거절로 한 건', async () => {
    rows = [kim];
    recordLoginFailure.mockResolvedValueOnce({ locked: true });
    expect(await login()).toEqual(apiError('AUTH_INVALID_CREDENTIALS'));
    expect(recordLoginFailure).toHaveBeenCalledWith(tx, kim, 5, expect.any(Number));
    expect(audit.write).toHaveBeenCalledTimes(1);
    expect(audit.write).toHaveBeenCalledWith(
      { actorId: 'kim', actorName: '김민수', act: '계정 잠김', target: '김민수 (kim)', why: '비밀번호 5회 실패', kind: 'admin', result: 'denied', ip: '10.0.0.9' },
      tx,
    );
  });

  it('[BH-login-011] 잠기지 않은 실패 — act ‘로그인 실패’ · 대상 · 사유 없음', async () => {
    rows = [{ ...kim, fails: 1 }];
    recordLoginFailure.mockResolvedValueOnce({ locked: false });
    expect(await login()).toEqual(apiError('AUTH_INVALID_CREDENTIALS'));
    expect(audit.write).toHaveBeenCalledTimes(1);
    expect(audit.write).toHaveBeenCalledWith({ actorId: 'kim', actorName: '김민수', act: '로그인 실패', kind: 'admin', result: 'denied', ip: '10.0.0.9' }, tx);
  });
});
