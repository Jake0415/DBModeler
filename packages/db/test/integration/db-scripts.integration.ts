import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { inspect } from 'node:util';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { pinnedPostgresImage } from '../../../../apps/api/test/integration/pg.js';

// T-P1-03b migrate · seed 스크립트를 실제 DB(Testcontainers)로 돌린다 — 성공 경로와 로그에 비밀번호가 없는지(리뷰 TP103b-04). 추적 ID 없음.
// 스크립트는 import하면 곧바로 main()을 돈다 — DATABASE_URL을 컨테이너 주소로 바꾸고, console · process.exit를 가로챈다.

const PW = 'Scr1pt-pw-77';

describe('migrate · seed 스크립트 — 실제 DB', () => {
  let container: StartedPostgreSqlContainer;
  let saved: string | undefined;
  const logs: string[] = [];

  beforeAll(async () => {
    container = await new PostgreSqlContainer(pinnedPostgresImage())
      .withDatabase('neodb_scripts').withUsername('neodb').withPassword(PW).start();
    saved = process.env.DATABASE_URL;
    process.env.DATABASE_URL = container.getConnectionUri();
  });
  afterAll(async () => {
    if (saved === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = saved;
    await container?.stop();
  });
  afterEach(() => { vi.restoreAllMocks(); });

  function capture() {
    logs.length = 0;
    const keep = (...a: unknown[]) => { logs.push(a.map((x) => (typeof x === 'string' ? x : inspect(x, { depth: 10, showHidden: true }))).join(' ')); };
    vi.spyOn(console, 'log').mockImplementation(keep);
    vi.spyOn(console, 'error').mockImplementation(keep);
    return vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
  }

  it('migrate: 대상 DB를 비밀번호 없이 알리고 마이그레이션을 적용한다', async () => {
    const exit = capture();
    await import('../../src/scripts/migrate.ts');
    await vi.waitFor(() => expect(logs).toContain('마이그레이션을 적용했습니다'), { timeout: 60_000 });
    expect(logs[0]).toMatch(/^대상 DB: neodb_scripts \(.+, DATABASE_URL\)$/);
    expect(logs.join('\n')).not.toContain(PW);
    expect(exit).not.toHaveBeenCalled();
  }, 90_000);

  it('seed: 최초 관리자를 만들고(감사 행 포함) 로그에 DB 비밀번호가 없다', async () => {
    const exit = capture();
    await import('../../src/scripts/seed.ts');
    await vi.waitFor(() => expect(logs.join('\n')).toMatch(/최초 관리자 admin를 만들었습니다/), { timeout: 60_000 });
    expect(logs.join('\n')).not.toContain(PW);
    expect(exit).not.toHaveBeenCalled();
  }, 90_000);
});
