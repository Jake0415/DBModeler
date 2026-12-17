// 시나리오 DB 초기화 잠금 — 실제 Postgres 동작(TP113-06 · T-P1-13c)
// 이 worktree 의 Postgres(.env DATABASE_URL)에서 관리 DB(postgres) 세션 advisory lock 을 잡고 겨룬다.
// 실제 시나리오 DB 의 키는 건드리지 않는다 — 시험마다 새 이름(‘<DB>__locktest_<임의>’)의 키를 쓴다(병렬로 도는 chromium-db 파일과 섞이지 않게).
// 수정 5(TP113-10): 시험이 띄우는 자식 명령은 모두 표시 파일만 쓰는 무해한 node 명령이다 — 실제 초기화 스크립트 · 실제 worktree DB 를 쓰지 않는다
//   (대상 DB 는 시험용 이름 — 존재하지 않는 DB 라 잘못 실행돼도 바꿀 것이 없다).
import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import pg from 'pg';
import { acquireDbLock, adminUrl, LOCK_LOST, LOCK_MISMATCH, PARALLEL_RESET, type DbLock } from './db-lock';
import { databaseUrl, dbName, readSeedUnder, resetDbUnder, urlForDb, type SeedState } from './scenario-db';
import { seedLegacyUnder } from './legacy-seed';
import { checkSeedAtEnd, TEARDOWN_BUSY } from './seed-teardown';

const url = databaseUrl();
const testDb = () => `${dbName(url)}__locktest_${randomUUID().slice(0, 8)}`;
const held: DbLock[] = [];
const take = async (db: string, owner: string, waitMs = 1_000) => {
  const l = await acquireDbLock({ url, db, owner, waitMs, pollMs: 100 });
  held.push(l);
  return l;
};
test.afterEach(async () => {
  await Promise.allSettled(held.splice(0).map((l) => l.release()));
});

test('[TP113-06][T-P1-13c] 두 접속이 같은 DB를 동시에 잡으면 하나만 잡고, 다른 쪽은 정한 시간 재시도 뒤 ‘병렬 초기화 — 설정 확인’으로 실패', async () => {
  const db = testDb();
  const t0 = Date.now();
  const r = await Promise.allSettled([take(db, 'A', 800), take(db, 'B', 800)]);
  const ok = r.filter((x) => x.status === 'fulfilled');
  const bad = r.filter((x): x is PromiseRejectedResult => x.status === 'rejected');
  expect(ok, '하나만 잡는다').toHaveLength(1);
  expect(bad).toHaveLength(1);
  const msg = String(bad[0].reason?.message);
  expect(msg).toContain(PARALLEL_RESET);
  expect(msg).toContain(db);
  // 쥔 쪽을 문구에 밝힌다(접속 pid · 이름)
  expect(msg).toMatch(/쥔 접속 pid \d+/);
  expect(Date.now() - t0, '정한 시간(0.8초)만큼 재시도한 뒤 실패').toBeGreaterThanOrEqual(750);
});

test('[TP113-06][T-P1-13c] 잠금을 쥔 접속이 강제로 끊기면(pg_terminate_backend — 작업자가 죽은 경우) 버려진 점유 처리 없이 바로 다시 잡힌다', async () => {
  const db = testDb();
  const holder = await take(db, '죽을 작업자');
  await expect(take(db, '기다리는 작업자', 300)).rejects.toThrow(PARALLEL_RESET);
  const admin = new pg.Client({ connectionString: adminUrl(url) });
  await admin.connect();
  try {
    const killed = (await admin.query<{ ok: boolean }>('SELECT pg_terminate_backend($1) AS ok', [holder.pid])).rows[0].ok;
    expect(killed).toBe(true);
  } finally {
    await admin.end();
  }
  const t0 = Date.now();
  const next = await take(db, '다음 작업자', 5_000);
  expect(next.pid).not.toBe(holder.pid);
  expect(Date.now() - t0, '바로 다시 잡힌다(접속이 끊기면 잠금이 풀린다)').toBeLessThan(2_000);
});

test('[TP113-06][T-P1-13c] 풀면 다음 작업자가 바로 잡고, 키는 DB 이름별이라 다른 DB의 잠금과 섞이지 않는다', async () => {
  const db = testDb();
  const other = testDb();
  const a = await take(db, 'A');
  const b = await take(other, '다른 worktree DB');
  expect(b.pid).not.toBe(a.pid);
  await a.release();
  const c = await take(db, 'C', 500);
  expect(c.db).toBe(db);
});

// ── TP113-06 수정 4: 잠금 유실 뒤 계속 실행하지 않는다 ──
const fakeState = (fp: string): SeedState => ({ fingerprint: fp, accounts: {} });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
async function terminate(pid: number): Promise<void> {
  const admin = new pg.Client({ connectionString: adminUrl(url) });
  await admin.connect();
  try {
    const ok = (await admin.query<{ ok: boolean }>('SELECT pg_terminate_backend($1) AS ok', [pid])).rows[0].ok;
    expect(ok, '잠금 접속을 끊었다').toBe(true);
  } finally {
    await admin.end();
  }
}

test('[TP113-06] 기존 작업자가 살아 있는데 잠금 접속이 끊기면 실행 중 명령은 중단되고 다음 DB 단계는 던지며, 두 번째 작업자가 잠금을 얻어 진행한다', async () => {
  const db = testDb();
  const first = await take(db, '첫 작업자');
  const marker = join(tmpdir(), `neodb-locktest-${randomUUID()}.txt`);
  // 실행 중인 초기화 명령(psql · docker exec 자리) — 3초 뒤 표시 파일을 쓰는 자식 프로세스
  let childPid = 0;
  const spawnedAt = Date.now();
  const outcome = first
    .run('초기화(시험용 명령)', process.execPath, ['-e', `setTimeout(() => require('fs').writeFileSync(${JSON.stringify(marker)}, 'ran'), 3000)`], {
      targetDb: db,
      onSpawn: (pid) => (childPid = pid),
    })
    .then(
      () => '끝까지 실행',
      (e: Error) => e,
    );
  await expect.poll(() => childPid, { timeout: 2_000 }).toBeGreaterThan(0);
  await sleep(200);
  await terminate(first.pid);
  const t0 = Date.now();
  const out = await outcome;
  // 첫 작업자: 실행 중 명령이 잠금 유실로 중단된다(3초를 다 채우지 않는다)
  expect(out, '실행 중 명령이 잠금 유실 오류로 끝난다').toBeInstanceOf(Error);
  expect(String((out as Error).message)).toContain(LOCK_LOST);
  expect(Date.now() - t0, '유실을 알자마자 중단').toBeLessThan(2_000);
  await expect.poll(() => alive(childPid), { timeout: 2_000, message: '자식 프로세스가 죽었다' }).toBe(false);
  await sleep(Math.max(0, spawnedAt + 3_500 - Date.now()));
  expect(existsSync(marker), '중단된 명령은 표시 파일을 쓰지 못했다').toBe(false);
  // 첫 작업자의 다음 DB 단계(restoreSeed · 지문 비교 자리)는 실행하지 않고 던진다
  expect(first.lost, '유실 표시').toMatch(/./);
  await expect(first.assertHeld('restoreSeed')).rejects.toThrow(LOCK_LOST);
  const marker2 = `${marker}.2`;
  await expect(first.run('지문 비교(시험용 명령)', process.execPath, ['-e', `require('fs').writeFileSync(${JSON.stringify(marker2)}, 'ran')`], { targetDb: db })).rejects.toThrow(LOCK_LOST);
  expect(existsSync(marker2), '유실 뒤 다음 단계 명령은 시작하지 않는다').toBe(false);
  // 두 번째 작업자: 잠금을 얻어 진행한다
  const second = await take(db, '두 번째 작업자', 5_000);
  await second.assertHeld('초기화');
  expect(second.lost).toBeNull();
  const r = await second.run('초기화(시험용 명령)', process.execPath, ['-e', 'process.stdout.write("ok")'], { targetDb: db });
  expect(r.code).toBe(0);
  expect(r.stdout).toBe('ok');
});

test('[TP113-06] 잠금이 살아 있으면 단계 확인(같은 잠금 접속의 pg_locks — 내 backend pid · 키)이 통과하고, 실패한 명령은 종료 코드를 돌려준다', async () => {
  const db = testDb();
  const l = await take(db, '작업자');
  await l.assertHeld('초기화');
  const r = await l.run('실패하는 명령', process.execPath, ['-e', 'process.stderr.write("bad"); process.exit(3)'], { targetDb: db });
  expect(r.code).toBe(3);
  expect(r.stderr).toBe('bad');
  // 풀고 나면 내 잠금이 아니다 — 단계 확인이 던진다
  await l.release();
  await expect(l.assertHeld('restoreSeed')).rejects.toThrow(LOCK_LOST);
});

// 실제 초기화 스크립트 대신 표시 파일만 쓰는 무해한 명령(TP113-10) — 회귀로 잘못 실행돼도 DB 를 건드리지 않는다
const markerCmd = () => {
  const marker = join(tmpdir(), `neodb-locktest-${randomUUID()}.txt`);
  return { marker, cmd: process.execPath, args: ['-e', `require('fs').writeFileSync(${JSON.stringify(marker)}, 'ran')`] };
};

test('[TP113-06][TP113-10] 시나리오 fixture 의 DB 단계(초기화 · 지문 읽기)는 잠금을 잃었으면 DB 를 건드리기 전에 던진다 — 시험용 DB 이름 · 무해한 명령으로', async () => {
  const db = testDb();
  const l = await take(db, '잃을 작업자');
  await terminate(l.pid);
  await expect.poll(() => l.lost, { timeout: 2_000 }).not.toBeNull();
  const m = markerCmd();
  await expect(resetDbUnder(l, { url: urlForDb(url, db), cmd: m.cmd, args: m.args })).rejects.toThrow(LOCK_LOST);
  expect(existsSync(m.marker), '잃은 뒤 초기화 명령을 띄우지 않는다').toBe(false);
  const reads: string[] = [];
  await expect(readSeedUnder(l, urlForDb(url, db), async (u) => (reads.push(u), fakeState('x')))).rejects.toThrow(LOCK_LOST);
  expect(reads, '잃은 뒤 지문을 읽지 않는다').toEqual([]);
});

test('[TP113-10] 초기화 대상 DB 가 잠근 DB(키)와 다르면 명령을 띄우기 전에 던진다 — 시험용 키로 실제 worktree DB 를 초기화하지 않는다', async () => {
  const db = testDb();
  const l = await take(db, '시험용 키 작업자');
  // 기본 대상(이 worktree 의 실제 시나리오 DB) — 명령은 무해한 대체 명령이라 회귀해도 DB 는 그대로
  const m = markerCmd();
  await expect(resetDbUnder(l, { cmd: m.cmd, args: m.args })).rejects.toThrow(LOCK_MISMATCH);
  await expect(resetDbUnder(l, { cmd: m.cmd, args: m.args })).rejects.toThrow(dbName(url));
  const m2 = markerCmd();
  await expect(l.run('초기화(다른 DB)', m2.cmd, m2.args, { targetDb: testDb() })).rejects.toThrow(LOCK_MISMATCH);
  const reads: string[] = [];
  await expect(readSeedUnder(l, url, async (u) => (reads.push(u), fakeState('x')))).rejects.toThrow(LOCK_MISMATCH);
  expect([existsSync(m.marker), existsSync(m2.marker)], '어느 명령도 띄우지 않았다').toEqual([false, false]);
  expect(reads, '다른 DB 지문을 읽지 않았다').toEqual([]);
  // 불일치는 잠금 유실이 아니다 — 잠금은 그대로 내 것이고, 같은 DB 대상이면 실행한다
  expect(l.lost).toBeNull();
  const m3 = markerCmd();
  await resetDbUnder(l, { url: urlForDb(url, db), cmd: m3.cmd, args: m3.args });
  expect(existsSync(m3.marker), '대상이 같으면 실행').toBe(true);
});

test('[TP113-06] 지문을 읽는 사이 잠금을 잃으면 읽은 지문을 버리고 던진다(최종 지문 읽기 뒤에도 잠금 확인 — afterAll 실패)', async () => {
  const db = testDb();
  const l = await take(db, '읽는 중 잃을 작업자');
  await expect(
    readSeedUnder(l, urlForDb(url, db), async () => {
      await terminate(l.pid);
      return fakeState('읽는 사이 바뀐 DB');
    }),
  ).rejects.toThrow(/초기화 잠금 유실.*지문 읽은 뒤/);
  // 대조: 잠금이 살아 있으면 읽은 지문을 돌려준다
  const db2 = testDb();
  const l2 = await take(db2, '살아 있는 작업자');
  await expect(readSeedUnder(l2, urlForDb(url, db2), async () => fakeState('ok'))).resolves.toEqual(fakeState('ok'));
});

test('[TP113-06] 자식 명령은 IPC 채널을 붙여 띄운다 — 초기화 자식이 부모 종료를 감지하는 통로(./parent-watch.mjs)', async () => {
  const db = testDb();
  const l = await take(db, '작업자');
  const r = await l.run('채널 확인', process.execPath, ['-e', 'process.stdout.write(process.channel ? "ipc" : "none"); process.disconnect?.()'], { targetDb: db });
  expect(r.code).toBe(0);
  expect(r.stdout).toBe('ipc');
});

// ── TP5952-RR1-01: 선택 시드 legacy 실행기도 같은 잠금의 run 으로만 돈다(T-P5-952 수정 2) ──
// 실제 시드 도구 대신 표시 파일만 쓰는 대체 시드 모듈을 실행기 인자로 넘긴다 — 대상 DB 는 시험용 이름(없는 DB)이라 DB 에 쓰지 않는다.
function fakeSeedModule(): { mod: string; started: string; committed: string } {
  const dir = mkdtempSync(join(tmpdir(), 'neodb-legacy-lock-'));
  const started = join(dir, 'started');
  const committed = join(dir, 'committed');
  const mod = join(dir, 'fake-seed.mjs');
  writeFileSync(
    mod,
    `import { writeFileSync } from 'node:fs';\nexport async function seedFixtures() { writeFileSync(${JSON.stringify(started)}, 'ok'); await new Promise((r) => setTimeout(r, 3000)); writeFileSync(${JSON.stringify(committed)}, 'ok'); return ['legacy']; }\n`,
  );
  return { mod, started, committed };
}
const LEGACY_RUNNER = join(__dirname, 'legacy-seed-run.mjs');

test('[TP5952-RR1-01] 선택 시드 중 잠금 접속이 끊기면 실행기는 프로세스 트리째 끝나고(커밋 자리 표시 없음) LOCK_LOST 로 던진다', async () => {
  const db = testDb();
  const l = await take(db, '선택 시드 작업자');
  const f = fakeSeedModule();
  let childPid = 0;
  const target = urlForDb(url, db);
  const outcome = seedLegacyUnder(l, { url: target, owner: target, args: [LEGACY_RUNNER, f.mod], onSpawn: (pid) => (childPid = pid) }).then(
    () => '끝까지 실행',
    (e: Error) => e,
  );
  await expect.poll(() => existsSync(f.started), { timeout: 10_000, message: '시드 시작' }).toBe(true);
  await terminate(l.pid);
  const out = await outcome;
  expect(out, '실행 중 시드가 잠금 유실 오류로 끝난다').toBeInstanceOf(Error);
  expect(String((out as Error).message)).toContain(LOCK_LOST);
  await expect.poll(() => alive(childPid), { timeout: 2_000, message: '실행기 프로세스가 죽었다' }).toBe(false);
  await sleep(3_500);
  expect(existsSync(f.committed), '중단된 시드는 커밋 자리 표시를 쓰지 못했다').toBe(false);
});

test('[TP5952-RR1-01] 선택 시드 대상 DB 가 잠근 DB 와 다르면 실행기를 띄우지 않고 LOCK_MISMATCH 로 던진다', async () => {
  const l = await take(testDb(), '선택 시드 작업자');
  const f = fakeSeedModule();
  const other = urlForDb(url, testDb());
  let spawned = 0;
  await expect(seedLegacyUnder(l, { url: other, owner: other, args: [LEGACY_RUNNER, f.mod], onSpawn: (pid) => (spawned = pid) })).rejects.toThrow(LOCK_MISMATCH);
  // 대상 DB 불일치는 실행기 호출 전에 판정된다 — 거부 직후 onSpawn 0회 확인(고정 대기 없음, TP6602-02와 같은 꼴)
  expect(spawned, '실행기를 띄우지 않았다(onSpawn 0회)').toBe(0);
  expect(existsSync(f.started), '시드를 시작하지 않았다').toBe(false);
});

test('[F-1726][TP5952-RR2-01] 선택 시드에 owner 를 직접 넘겨도 owner DB 가 대상 DB 와 다르면 실행기를 띄우지 않고 던진다', async () => {
  const db = testDb();
  const l = await take(db, '선택 시드 작업자');
  const f = fakeSeedModule();
  const target = urlForDb(url, db);
  const otherOwner = urlForDb(url, testDb());
  let spawned = 0;
  await expect(seedLegacyUnder(l, { url: target, owner: otherOwner, args: [LEGACY_RUNNER, f.mod], onSpawn: (pid) => (spawned = pid) })).rejects.toThrow(
    `DATABASE_OWNER_URL 의 DB(${dbName(otherOwner)})가 시나리오 DB(${db})와 다릅니다`,
  );
  // TP6602-02: owner 불일치는 실행기 호출 전에 판정된다 — 실행기가 떴다면 onSpawn 이 이미 불렸으므로 거부 직후 바로 확인(고정 대기 없음)
  expect(spawned, '실행기를 띄우지 않았다(onSpawn 0회)').toBe(0);
  expect(existsSync(f.started), '시드를 시작하지 않았다').toBe(false);
});

// ── TP113-09: 실행 끝 시드 확인도 같은 DB 잠금을 잡고 읽는다 ──

test('[TP113-09] 다른 실행이 잠금을 쥐고 있으면 실행 끝 확인은 짧게 기다린 뒤 ‘다른 실행이 사용 중 — 확인 못 함’으로 실패한다(통과로 세지 않음)', async () => {
  const db = testDb();
  await take(db, '다른 실행');
  const reads: string[] = [];
  const t0 = Date.now();
  await expect(
    checkSeedAtEnd({ url, db, tpl: `${db}_tpl`, waitMs: 400, read: async (u) => (reads.push(u), fakeState('x')) }),
  ).rejects.toThrow(TEARDOWN_BUSY);
  expect(Date.now() - t0, '짧게 기다린다').toBeLessThan(3_000);
  expect(reads, '잠금 없이 DB 를 읽지 않는다').toEqual([]);
});

test('[TP113-09] 실행 끝 확인은 잠금을 쥔 채 대상 DB 와 TEMPLATE 지문을 읽어 비교하고, 같든 다르든 끝나면 푼다', async () => {
  const db = testDb();
  const tpl = `${db}_tpl`;
  const heldDuringRead: boolean[] = [];
  const reader = (fps: Record<string, string>) => async (u: string) => {
    // 읽는 동안 다른 쪽은 그 DB 잠금을 못 잡는다
    heldDuringRead.push(await take(db, '끼어드는 실행', 0).then(() => false, (e: Error) => e.message.includes(PARALLEL_RESET)));
    return fakeState(fps[dbName(u)]);
  };
  await checkSeedAtEnd({ url, db, tpl, waitMs: 1_000, read: reader({ [db]: 'same', [tpl]: 'same' }) });
  expect(heldDuringRead, '대상 DB · TEMPLATE 두 번 모두 잠금을 쥐고 읽었다').toEqual([true, true]);
  const after = await take(db, '다음 실행', 0);
  await after.release();
  heldDuringRead.length = 0;
  await expect(checkSeedAtEnd({ url, db, tpl, waitMs: 1_000, read: reader({ [db]: 'dirty', [tpl]: 'seed' }) })).rejects.toThrow(/TEMPLATE .* 과 다르다/);
  expect(heldDuringRead).toEqual([true, true]);
  const after2 = await take(db, '다음 실행', 0);
  expect(after2.db).toBe(db);
});
