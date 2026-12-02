import { readFileSync } from 'node:fs';
import { inspect } from 'node:util';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_DATABASE_URL, createDb, describeDbTarget, formatDbError } from '../src/index.js';

// T-P1-03b 재발 방지 — migrate · seed가 .env를 읽지 않아 개발 DB(neodb)에 붙은 사고. 추적 ID 없음
describe('마이그레이션 · 시드 대상 DB 알림', () => {
  it('DATABASE_URL이 있으면 그 DB · 호스트를 비밀번호 없이 알린다', () => {
    const line = describeDbTarget({ DATABASE_URL: 'postgres://neodb:secret-pw@localhost:55432/neodb_wt_abc' });
    expect(line).toBe('대상 DB: neodb_wt_abc (localhost:55432, DATABASE_URL)');
    expect(line).not.toContain('secret-pw');
  });

  it('DATABASE_URL이 없으면 기본값(개발 DB neodb)에 붙는다고 경고한다', () => {
    expect(DEFAULT_DATABASE_URL.endsWith('/neodb')).toBe(true);
    expect(describeDbTarget({})).toBe(
      '대상 DB: neodb (localhost:55432, DATABASE_URL 없음 — 기본값인 개발 DB입니다. 작업 worktree라면 .env를 확인하세요)');
  });

  it('migrate · seed 스크립트는 루트 .env를 읽는다(seed:test와 같은 방식)', () => {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { scripts: Record<string, string> };
    for (const name of ['migrate', 'seed', 'seed:test']) {
      expect(pkg.scripts[name], name).toMatch(/node --env-file-if-exists=\.\.\/\.\.\/\.env dist\/scripts\//);
    }
  });
});

// 리뷰 TP103b-04 — 형식이 틀린 DATABASE_URL을 new URL이 ERR_INVALID_URL로 거부하면, 그 오류의 input 속성에 원문(비밀번호 포함)이
// 담겨 console.error로 찍혔다. 오류 · 로그 어디에도 비밀번호 · 원문이 남지 않아야 한다.
describe('DB 주소 비밀 값 — 오류 · 로그에 남기지 않는다', () => {
  const PW = 'Pw-s3cret-91';
  const BAD = `postgres://neodb:${PW}@local host:55432/neodb_x`; // 호스트에 빈칸 — new URL이 거부한다
  const GOOD = `postgres://neodb:${PW}@db.internal:55432/neodb_x`;
  const everything = (v: unknown) => inspect(v, { depth: 10, showHidden: true, getters: true });
  const thrown = (fn: () => unknown): unknown => { try { fn(); } catch (e) { return e; } throw new Error('던지지 않았습니다'); };

  afterEach(() => { vi.restoreAllMocks(); });

  it('describeDbTarget: 잘못된 주소는 원문 없이 거부한다(메시지 · 스택 · 숨은 속성 · cause 모두)', () => {
    const e = thrown(() => describeDbTarget({ DATABASE_URL: BAD }));
    expect(e).toBeInstanceOf(Error);
    expect((e as Error).message).toMatch(/DATABASE_URL 형식이 올바르지 않습니다/);
    expect(everything(e)).not.toContain(PW);
    expect(everything(e)).not.toContain('local host');
  });

  it('createDb: 잘못된 주소는 연결 풀을 만들기 전에 원문 없이 거부한다', () => {
    const e = thrown(() => createDb(BAD, 1));
    expect((e as Error).message).toMatch(/DATABASE_URL 형식이 올바르지 않습니다/);
    expect(everything(e)).not.toContain(PW);
  });

  it('formatDbError: 오류 · 원인 사슬에 섞인 주소 원문 · 비밀번호를 가리고, 호스트 · DB 이름 · 코드는 남긴다', () => {
    const cause = Object.assign(new Error(`password authentication failed (${PW})`), { code: '28P01', detail: `url=${GOOD}` });
    const e = new Error(`연결 실패: ${GOOD}`, { cause });
    const out = formatDbError(e, { DATABASE_URL: GOOD });
    expect(out).not.toContain(PW);
    expect(out).toContain('postgres://neodb:***@db.internal:55432/neodb_x');
    expect(out).toContain('28P01');
    expect(out).toContain('password authentication failed (***)');
    // 형식이 틀린 주소 — 원문 통째로 · 비밀번호 모두 가린다. 오류의 input 같은 다른 속성은 찍지 않는다
    const bad = Object.assign(new TypeError('Invalid URL'), { code: 'ERR_INVALID_URL', input: BAD });
    const out2 = formatDbError(bad, { DATABASE_URL: BAD });
    expect(out2).not.toContain(PW);
    expect(out2).toContain('ERR_INVALID_URL');
    expect(formatDbError(new Error(`x ${PW} y`), { DATABASE_URL: BAD })).not.toContain(PW);
    expect(formatDbError('문자열 오류', {})).toContain('문자열 오류');
  });

  it.each(['migrate', 'seed'])('%s 스크립트: 잘못된 DATABASE_URL로 실패해도 로그에 비밀번호가 없다(종료 코드 1)', async (name) => {
    const saved = process.env.DATABASE_URL;
    process.env.DATABASE_URL = BAD;
    const logs: unknown[][] = [];
    vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => { logs.push(a); });
    vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => { logs.push(a); });
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    try {
      await import(`../src/scripts/${name}.ts`);
      await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(1), { timeout: 10_000 });
    } finally {
      if (saved === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = saved;
    }
    const text = logs.map((a) => a.map((x) => (typeof x === 'string' ? x : everything(x))).join(' ')).join('\n');
    expect(text).toMatch(/DATABASE_URL 형식이 올바르지 않습니다/);
    expect(text).not.toContain(PW);
  });
});
