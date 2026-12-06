// 실행 끝 시드 확인(TP113-03 수정 3 · TP113-09 수정 4) — Playwright globalTeardown(playwright.config.ts).
// 모든 작업자가 끝난 뒤 시나리오 DB(.env DATABASE_URL)의 시드 계정 지문을 TEMPLATE(<DB>_tpl — 시드 스냅샷)과 비교하고, 다르면 던진다.
// 단독 실행 · 마지막 파일의 종료 정리도 이것으로 덮인다(파일 사이 넘겨받기 기록 없음). 오류는 결과 JSON 의 errors 로 잡히고
// ci:e2e 판정(scripts/ci-e2e-lib.mjs ‘전역 오류’)이 실패로 센다.
// TP113-09: 시나리오 파일과 같은 DB 초기화 잠금(./db-lock.ts)을 잡은 채 읽는다 — 같은 DB 를 쓰는 다음 실행이 그 사이 초기화하면 오판하므로.
// 짧게 기다려도 못 잡으면 ‘다른 실행이 사용 중 — 확인 못 함’으로 실패한다(통과로 세지 않는다). 읽기 · 비교 직전마다 잠금이 아직 내 것인지 본다.
import { acquireDbLock, LockBusyError, type DbLock } from './db-lock';
import { assertSeed, databaseUrl, dbName, readSeedState, urlForDb, type SeedState } from './scenario-db';

export const TEARDOWN_BUSY = '다른 실행이 사용 중 — 확인 못 함';

export interface EndCheckOptions {
  /** 시나리오 DB 주소(기본 .env DATABASE_URL) */
  url?: string;
  /** 대상 DB 이름(기본 = 주소의 DB) — 잠금 키도 이 이름 */
  db?: string;
  /** TEMPLATE 이름(기본 <DB>_tpl) */
  tpl?: string;
  /** 잠금을 기다리는 시간(ms) */
  waitMs?: number;
  /** 시드 계정 상태 읽기(기본 readSeedState) */
  read?: (url: string) => Promise<SeedState>;
}

/** 같은 DB 잠금을 잡고 대상 DB 와 TEMPLATE 지문을 읽어 비교한 뒤 푼다 — 못 잡으면 TEARDOWN_BUSY, 다르면 assertSeed 오류 */
export async function checkSeedAtEnd(o: EndCheckOptions = {}): Promise<void> {
  const url = o.url ?? databaseUrl();
  const db = o.db ?? dbName(url);
  // .mjs(import.meta)는 CommonJS 로 읽히는 이 파일에서 동적 import 로만
  const tpl = o.tpl ?? `${db}${(await import('../../scripts/e2e-db-reset-lib.mjs')).TPL_SUFFIX}`;
  const read = o.read ?? readSeedState;
  const waitMs = o.waitMs ?? 5_000;
  let lock: DbLock;
  try {
    lock = await acquireDbLock({ url, db, owner: '실행 끝 시드 확인(globalTeardown)', waitMs });
  } catch (e) {
    if (e instanceof LockBusyError) {
      throw new Error(`실행 끝 시드 확인: ${TEARDOWN_BUSY} — DB ${db} 의 초기화 잠금을 ${waitMs}ms 안에 잡지 못했다(${e.holder}). 이 실행의 시드 확인은 통과로 세지 않는다`);
    }
    throw e;
  }
  try {
    await lock.assertHeld('실행 끝 지문 읽기(대상 DB)');
    const now = await read(urlForDb(url, db));
    await lock.assertHeld('실행 끝 지문 읽기(TEMPLATE)');
    let seed: SeedState;
    try {
      seed = await read(urlForDb(url, tpl));
    } catch (e) {
      throw new Error(`실행 끝 시드 확인: TEMPLATE ${tpl} 을 읽지 못했다(${(e as Error).message}) — worktree 시드 뒤 npm run e2e:db:reset -- --snapshot`);
    }
    await lock.assertHeld('실행 끝 지문 비교');
    assertSeed(`실행 끝 시드 확인: DB ${db} 가 TEMPLATE ${tpl} 과 다르다(마지막 시험 파일의 종료 정리 확인)`, now, seed);
  } finally {
    await lock.release();
  }
}

export default async function seedTeardown(): Promise<void> {
  await checkSeedAtEnd();
}
