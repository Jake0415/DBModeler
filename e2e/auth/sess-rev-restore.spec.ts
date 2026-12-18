// DB 복원 뒤 세션 회수 표(T-P6-G6R3 항목 1 — G6 1회차 p4-g6s5-confirm:70 · rbac/p4-matrix:98 의 401 SESSION_REVOKED 후보 원인)
// - 파일 시작 · 끝의 TEMPLATE 복원(DROP … WITH (FORCE))은 DB 의 sess_rev 를 시드 값으로 되돌린다. 살아 있는 API 의 메모리 회수 표(SessRevTable)는
//   앞에서 본 더 큰 rev 를 쥔 채다 — 수신 연결이 다시 붙어 다시 읽기(resync)를 끝내기 전에는 그 옛 값으로 빠른 거부한다(설계상 허용 —
//   apps/api/src/common/sess-rev.listener.ts 상태 표 S · session.service.ts resolve 의 seen 경로).
// - 그래서 복원 도우미(scenario-db.ts)는 복원 뒤 API 수신 연결이 **복원된 DB 에서** 다시 읽기를 끝낼 때까지 기다린 뒤 넘긴다.
//   이 시험은 복원 직후 바로 로그인해 두 번 요청한다 — 기다리지 않으면 두 번째 요청이 401 SESSION_REVOKED 로 거부된다.
import { expect, test } from '@playwright/test';
import pg from 'pg';
import { apiLoginAs } from '../fixtures/p4-307-data';
import { databaseUrl, resetScenarioBeforeAll, restoreSeed } from '../fixtures/scenario-db';

resetScenarioBeforeAll();

const WHO = 'town2';

async function revOf(id: string): Promise<number> {
  const c = new pg.Client({ connectionString: databaseUrl() });
  await c.connect();
  try {
    const r = await c.query<{ rev: number }>('select sess_rev as rev from iam.users where id = $1', [id]);
    return Number(r.rows[0].rev);
  } finally {
    await c.end();
  }
}

async function bumpRev(id: string): Promise<void> {
  const c = new pg.Client({ connectionString: databaseUrl() });
  await c.connect();
  try {
    const r = await c.query('update iam.users set sess_rev = sess_rev + 1 where id = $1', [id]);
    if (r.rowCount !== 1) throw new Error(`${id} rev 올리기 — ${r.rowCount}행`);
  } finally {
    await c.end();
  }
}

test('[T-P6-G6R3] DB 복원 직후 새로 로그인한 세션은 두 번째 요청도 통과한다 — API 회수 표가 복원 전 rev 로 빠른 거부하지 않는다', async ({ baseURL }) => {
  test.setTimeout(240_000);
  const seedRev = await revOf(WHO);

  // 1) 복원 전: rev 를 시드보다 올리고 그 값으로 로그인 · 요청 — API 회수 표에 seedRev + 1 이 들어간다(resolve 의 observe)
  await bumpRev(WHO);
  const before = await apiLoginAs(baseURL!, WHO);
  try {
    expect((await before.get('/api/v1/auth/me')).status(), '복원 전 세션').toBe(200);
  } finally {
    await before.dispose();
  }

  // 2) 복원 — DB 의 rev 가 시드 값으로 돌아간다
  await restoreSeed();
  expect(await revOf(WHO), '복원 뒤 DB rev = 시드').toBe(seedRev);

  // 3) 복원 직후 바로 로그인 · 두 번 요청 — 두 번째는 seen 경로(회수 표)로 판정된다
  const after = await apiLoginAs(baseURL!, WHO);
  try {
    const r1 = await after.get('/api/v1/auth/me');
    expect(r1.status(), `복원 뒤 첫 요청 ${await r1.text()}`).toBe(200);
    const r2 = await after.get('/api/v1/auth/me');
    expect(r2.status(), `복원 뒤 두 번째 요청 ${await r2.text()}`).toBe(200);
  } finally {
    await after.dispose();
  }
});
