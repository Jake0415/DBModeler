// 시나리오 DB 점유 표시 단위 시험(TP113-06 · T-P1-13c) — e2e/fixtures/db-claim.ts
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { claimDb, readHolder, releaseDb } from '../../e2e/fixtures/db-claim';

let dir: string;
let lock: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'neodb-claim-'));
  lock = join(dir, 'db.lock');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** 살아 있는 다른 작업자 — 이 시험 프로세스의 부모(vitest 실행기) */
const OTHER = process.ppid;
const ME = process.pid;

describe('[TP113-06][T-P1-13c] 시나리오 DB 점유', () => {
  it('[TP113-06] 소유 정보를 쓰는 중인(빈) 점유 파일은 살아 있음으로 보고 지우지 않는다 — 기다린 뒤 병렬 초기화 오류', async () => {
    writeFileSync(lock, ''); // 다른 작업자가 파일을 만들고 아직 소유 정보를 쓰기 전
    await expect(claimDb({ lockFile: lock, file: 'b.spec.ts', waitMs: 300, pid: ME })).rejects.toThrow(/병렬 초기화/);
    expect(existsSync(lock)).toBe(true);
    expect(readFileSync(lock, 'utf8')).toBe('');
  });

  it('[TP113-06] 두 작업자가 동시에 점유하면 하나만 성공하고 다른 쪽은 기다린 뒤 병렬 초기화 오류', async () => {
    const r = await Promise.allSettled([
      claimDb({ lockFile: lock, file: 'a.spec.ts', waitMs: 300, pid: ME }),
      claimDb({ lockFile: lock, file: 'b.spec.ts', waitMs: 300, pid: OTHER }),
    ]);
    expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    const rej = r.filter((x): x is PromiseRejectedResult => x.status === 'rejected');
    expect(rej).toHaveLength(1);
    expect(String(rej[0]?.reason)).toMatch(/병렬 초기화/);
    const h = readHolder(lock)!;
    expect([ME, OTHER]).toContain(h.pid);
  });

  it('[TP113-06] 쓰기 전 끼어들기: 앞 작업자가 점유 파일을 게시하는 사이 뒤 작업자가 들어와도 둘 다 점유하지 못한다', async () => {
    let inner: Promise<void> | undefined;
    const outer = claimDb({
      lockFile: lock, file: 'a.spec.ts', waitMs: 300, pid: OTHER,
      // 게시 직전(소유 정보가 다 쓰였는지 아무도 모르는 때)에 다른 작업자가 점유를 시도한다
      onBeforePublish: () => {
        inner ??= claimDb({ lockFile: lock, file: 'b.spec.ts', waitMs: 300, pid: ME });
      },
    });
    const first = await Promise.allSettled([outer]);
    const results = [...first, ...(await Promise.allSettled([inner ?? Promise.reject(new Error('끼어들기 없음'))]))];
    expect(results.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    expect(String((results.find((x) => x.status === 'rejected') as PromiseRejectedResult).reason)).toMatch(/병렬 초기화/);
    expect(readHolder(lock)).not.toBeNull();
  });

  it('[TP113-06] 끝난 작업자가 남긴 점유는 거두고 점유한다', async () => {
    writeFileSync(lock, JSON.stringify({ pid: 2 ** 22 + 12345, file: 'old.spec.ts', at: 'x' }));
    await claimDb({ lockFile: lock, file: 'b.spec.ts', waitMs: 300, pid: ME });
    expect(readHolder(lock)).toMatchObject({ pid: ME, file: 'b.spec.ts' });
  });

  it('[TP113-06] 거두기 직전 점유 파일이 다른(살아 있는) 작업자 것으로 바뀌었으면 지우지 않는다', async () => {
    writeFileSync(lock, JSON.stringify({ pid: 2 ** 22 + 12345, file: 'old.spec.ts', at: 'x' }));
    const live = JSON.stringify({ pid: OTHER, file: 'live.spec.ts', at: 'y' });
    await expect(
      claimDb({
        lockFile: lock, file: 'b.spec.ts', waitMs: 300, pid: ME,
        // 끝난 작업자로 판단한 뒤 · 지우기 전에 다른 작업자가 거두고 새로 점유했다
        onBeforeReclaim: () => {
          rmSync(lock);
          writeFileSync(lock, live);
        },
      }),
    ).rejects.toThrow(/병렬 초기화/);
    expect(readFileSync(lock, 'utf8')).toBe(live);
  });

  it('[TP113-06] 풀기는 자기 점유만 지운다', async () => {
    writeFileSync(lock, JSON.stringify({ pid: OTHER, file: 'a', at: 'x' }));
    releaseDb(lock, ME);
    expect(existsSync(lock)).toBe(true);
    rmSync(lock);
    await claimDb({ lockFile: lock, file: 'b', pid: ME });
    releaseDb(lock, ME);
    expect(existsSync(lock)).toBe(false);
  });
});
