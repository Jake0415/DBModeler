// 선택 시드 legacy 준비(T-P5-952 수정 1 · TP5952-01 · 03) — BH-outputs-008(결재 문서 없는 이전 확정본, F-1275)은 화면 · API로 만들 수 없다.
// 공용 TEMPLATE(e2e:db:prepare · worktree TEMPLATE)에는 넣지 않고(빈 시스템 전제 · 호출자가 지정한 SEED_FIXTURES 를 덮지 않게),
// 그 시험이 시작할 때 이미 있는 시드 도구(@neodb/db seedFixtures)를 자식 프로세스(./legacy-seed.mjs)로 불러 시나리오 DB 에 넣는다.
// - 대상: 이 체크아웃의 시나리오 DB(DATABASE_URL)와 같은 DB 의 소유 주소(DATABASE_OWNER_URL)만 — 다르면 돌리지 않고 던진다.
// - 시나리오 DB 는 파일 끝(resetScenarioBeforeAll 종료 정리)에 TEMPLATE 에서 다시 만들어지므로 다음 파일에 남지 않는다.
// - 다시 불러도 같다(시스템 LEGACY 가 있으면 시드 도구가 건너뜀) — 관문 · worktree · ci:e2e 어느 경로든 같은 준비.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { databaseUrl, dbName } from './scenario-db';

const ROOT = resolve(__dirname, '../..');
const RUNNER = join(__dirname, 'legacy-seed.mjs');

/** 시나리오 DB 의 소유 주소(환경 값 > .env) — 시나리오 DB 와 DB 이름이 다르면 던진다 */
export function legacyOwnerUrl(): string {
  const owner = process.env.DATABASE_OWNER_URL ?? parseEnv(readFileSync(join(ROOT, '.env'), 'utf8')).DATABASE_OWNER_URL;
  if (!owner) throw new Error('.env에 DATABASE_OWNER_URL이 필요합니다(선택 시드 legacy 준비).');
  const want = dbName(databaseUrl());
  if (dbName(owner) !== want) throw new Error(`DATABASE_OWNER_URL 의 DB(${dbName(owner)})가 시나리오 DB(${want})와 다릅니다 — 선택 시드를 넣지 않습니다.`);
  return owner;
}

/** 시나리오 DB 에 선택 시드 legacy 를 넣는다(있으면 그대로) — 실패하면 시드 도구의 오류 문구로 던진다 */
export function ensureLegacySeed(): void {
  const r = spawnSync(process.execPath, [RUNNER], { cwd: ROOT, env: { ...process.env, DATABASE_OWNER_URL: legacyOwnerUrl() }, encoding: 'utf8', windowsHide: true, timeout: 60_000 });
  if (r.status !== 0) throw new Error(`선택 시드 legacy 준비 실패(종료 코드 ${r.status ?? r.signal}) — ${(r.stderr || r.stdout || String(r.error ?? '')).trim()}`);
}
