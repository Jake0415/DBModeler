import { runSeedTest } from '../test-accounts.js';

/**
 * npm run db:seed:test — 개발 · 시험 전용 계정을 만든다. 판정 · 본문은 src/test-accounts.ts(runSeedTest · seedTestAccounts):
 * 운영 거부 · `--test-accounts` 인자 · TEST_PASSWORD · 소유 주소(DATABASE_OWNER_URL)만 · 개발 DB(localhost:55432의 neodb · neodb_*)만.
 */
runSeedTest(process.argv, process.env).catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
