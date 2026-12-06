// 실행 끝 시드 확인(TP113-03 수정 3) — Playwright globalTeardown(playwright.config.ts).
// 모든 작업자가 끝난 뒤 시나리오 DB(.env DATABASE_URL)의 시드 계정 지문을 TEMPLATE(<DB>_tpl — 시드 스냅샷)과 비교하고, 다르면 던진다.
// 단독 실행 · 마지막 파일의 종료 정리도 이것으로 덮인다(파일 사이 넘겨받기 기록 없음). 오류는 결과 JSON 의 errors 로 잡히고
// ci:e2e 판정(scripts/ci-e2e-lib.mjs ‘전역 오류’)이 실패로 센다.
import { assertSeed, databaseUrl, dbName, readSeedState, urlForDb } from './scenario-db';

export default async function seedTeardown(): Promise<void> {
  // .mjs(import.meta)는 CommonJS 로 읽히는 이 파일에서 동적 import 로만 — scenario-db.ts 의 resetDb 와 같다
  const { TPL_SUFFIX } = await import('../../scripts/e2e-db-reset-lib.mjs');
  const url = databaseUrl();
  const db = dbName(url);
  const tpl = `${db}${TPL_SUFFIX}`;
  const now = await readSeedState(url);
  let seed;
  try {
    seed = await readSeedState(urlForDb(url, tpl));
  } catch (e) {
    throw new Error(`실행 끝 시드 확인: TEMPLATE ${tpl} 을 읽지 못했다(${(e as Error).message}) — worktree 시드 뒤 npm run e2e:db:reset -- --snapshot`);
  }
  assertSeed(`실행 끝 시드 확인: DB ${db} 가 TEMPLATE ${tpl} 과 다르다(마지막 시험 파일의 종료 정리 확인)`, now, seed);
}
