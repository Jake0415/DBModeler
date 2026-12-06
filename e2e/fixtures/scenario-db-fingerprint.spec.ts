// 시드 계정 지문 — 무엇이 바뀌면 다르고 무엇은 같은지(D-014 통합 고침 · T-P1-13 × T-P1-13s)
// T-P1-13s 초기화는 TEMPLATE 복제 뒤 tdatmp 의 임시 비밀번호 기한(pw_temp_until)만 ‘지금 + 기한’으로 새로 고친다 — 그 한 칸은 지문에서 뺀다.
// tdatmp 기한 자체는 e2e/auth/temp-pw-template-expired.spec.ts 가 따로 검사한다. 다른 계정의 기한 · tdatmp 의 다른 열은 그대로 지문에 든다.
// 이 시험은 이 worktree 시나리오 DB 에서 트랜잭션 안에서만 바꾸고 항상 ROLLBACK 한다 — 커밋되는 변경은 없다.
import { expect, test } from '@playwright/test';
import pg from 'pg';
import { databaseUrl, seedFingerprint } from './scenario-db';

/** 트랜잭션 안에서 sql 을 실행한 뒤의 지문과 그 전 지문 — 끝나면 ROLLBACK */
async function fingerprintsAround(sql: string): Promise<{ before: string; after: string; changed: number }> {
  const c = new pg.Client({ connectionString: databaseUrl() });
  await c.connect();
  try {
    await c.query('BEGIN');
    const before = await seedFingerprint(c);
    const changed = (await c.query(sql)).rowCount ?? 0;
    const after = await seedFingerprint(c);
    return { before, after, changed };
  } finally {
    await c.query('ROLLBACK').catch(() => undefined);
    await c.end();
  }
}

test('[T-P1-13][TP113-03] 지문은 tdatmp 의 임시 비밀번호 기한(pw_temp_until)이 바뀌어도 같다 — T-P1-13s 초기화의 기한 새로 고침', async () => {
  const r = await fingerprintsAround(`UPDATE iam.users SET pw_temp_until = now() + interval '7 hours' WHERE id = 'tdatmp'`);
  expect(r.changed, 'tdatmp 행이 있어야 한다(시드 시험 계정)').toBe(1);
  expect(r.after).toBe(r.before);
});

test('[T-P1-13][TP113-03] 지문은 다른 계정의 임시 비밀번호 기한이 바뀌면 다르다', async () => {
  const r = await fingerprintsAround(
    `UPDATE iam.users SET pw_temp_until = coalesce(pw_temp_until, now()) + interval '7 hours' WHERE id = (SELECT min(id) FROM iam.users WHERE id <> 'tdatmp')`,
  );
  expect(r.changed).toBe(1);
  expect(r.after).not.toBe(r.before);
});

test('[T-P1-13][TP113-03] 지문은 tdatmp 의 다른 열(상태 · 임시 비밀번호 여부 · 실패 횟수)이 바뀌면 다르다', async () => {
  for (const set of [`status = 'stopped'`, 'pw_temp = NOT pw_temp', 'fails = fails + 1']) {
    const r = await fingerprintsAround(`UPDATE iam.users SET ${set} WHERE id = 'tdatmp'`);
    expect(r.changed, set).toBe(1);
    expect(r.after, set).not.toBe(r.before);
  }
});
