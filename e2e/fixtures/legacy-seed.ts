// 선택 시드 legacy 준비(T-P5-952 수정 1 · TP5952-01 · 03 / 수정 2 · TP5952-RR1-01) — BH-outputs-008(결재 문서 없는 이전 확정본, F-1275)은
// 화면 · API로 만들 수 없다. 공용 TEMPLATE(e2e:db:prepare · worktree TEMPLATE)에는 넣지 않고(빈 시스템 전제 · 호출자가 지정한 SEED_FIXTURES 를 덮지 않게),
// 그 시험이 시작할 때 이미 있는 시드 도구(@neodb/db seedFixtures)를 자식 프로세스(./legacy-seed-run.mjs)로 불러 시나리오 DB 에 넣는다.
// - 대상: 이 체크아웃의 시나리오 DB(DATABASE_URL)와 같은 DB 의 소유 주소(DATABASE_OWNER_URL)만 — 다르면 돌리지 않고 던진다.
// - 초기화 잠금 아래에서만(수정 2): 이 파일의 시작 훅(resetScenarioBeforeAll)이 잡은 DB 잠금의 DbLock.run 으로 띄운다 — 대상 DB · 잠금 키
//   일치 확인, 실행 전 · 후 잠금 확인, 실행 중 잠금을 잃으면 자식 트리째 끝냄, IPC 채널(부모 종료 감지 — ./parent-watch.mjs)이 초기화와 같다.
//   시드 도구는 한 트랜잭션이라 도중에 끝나면 남지 않는다. 커밋 뒤 복원 없이 작업자가 죽어도 다음 파일의 시작 훅이 TEMPLATE 에서 다시 만들고,
//   실행 끝 확인(globalTeardown)은 시드 지문(./scenario-db.ts — 시스템 LEGACY 흔적 포함)으로 남은 LEGACY 를 실패로 드러낸다.
// - 시나리오 DB 는 파일 끝(resetScenarioBeforeAll 종료 정리)에 TEMPLATE 에서 다시 만들어지므로 다음 파일에 남지 않는다.
// - 다시 불러도 같다(시스템 LEGACY 가 있으면 시드 도구가 건너뜀) — 관문 · worktree · ci:e2e 어느 경로든 같은 준비.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseEnv } from 'node:util';
import type { DbLock } from './db-lock';
import { databaseUrl, dbName, scenarioLock } from './scenario-db';

const ROOT = resolve(__dirname, '../..');
// 실행기 이름이 이 파일과 다르다 — 확장자 없는 import('./legacy-seed')가 실행기(.mjs)로 풀리지 않게(vite 해석 순서)
const RUNNER = join(__dirname, 'legacy-seed-run.mjs');

/** 시나리오 DB 의 소유 주소(환경 값 > .env) — 시나리오 DB 와 DB 이름이 다르면 던진다 */
export function legacyOwnerUrl(url = databaseUrl()): string {
  const owner = process.env.DATABASE_OWNER_URL ?? parseEnv(readFileSync(join(ROOT, '.env'), 'utf8')).DATABASE_OWNER_URL;
  if (!owner) throw new Error('.env에 DATABASE_OWNER_URL이 필요합니다(선택 시드 legacy 준비).');
  return sameDbOwner(url, owner);
}

/** 소유 주소의 DB 가 시나리오 DB 와 같아야 한다 — 직접 넘긴 owner 도 같은 검사(F-1726) */
function sameDbOwner(url: string, owner: string): string {
  const want = dbName(url);
  if (dbName(owner) !== want) throw new Error(`DATABASE_OWNER_URL 의 DB(${dbName(owner)})가 시나리오 DB(${want})와 다릅니다 — 선택 시드를 넣지 않습니다.`);
  return owner;
}

export interface LegacySeedOptions {
  /** 대상 시나리오 DB 주소(기본 = 이 체크아웃의 DATABASE_URL) — 잠근 DB 와 이름이 다르면 실행하지 않는다 */
  url?: string;
  /** 소유 주소(기본 = legacyOwnerUrl(url)) */
  owner?: string;
  /** 실행기 인자(기본 = [./legacy-seed-run.mjs]) — 회귀 시험은 [실행기, 대체 시드 모듈]로 실제 DB 를 건드리지 않는다 */
  args?: string[];
  onSpawn?: (pid: number) => void;
}

/** 잡은 초기화 잠금 아래에서 선택 시드 legacy 를 넣는다 — 잠금 불일치 · 유실이면 실행하지 않거나(실행 중이면 자식을 끝내고) 던진다 */
export async function seedLegacyUnder(l: DbLock, { url = databaseUrl(), owner, args = [RUNNER], onSpawn }: LegacySeedOptions = {}): Promise<string> {
  const env = { ...process.env, DATABASE_OWNER_URL: owner === undefined ? legacyOwnerUrl(url) : sameDbOwner(url, owner) };
  const r = await l.run('선택 시드 legacy 넣기', process.execPath, args, { targetDb: dbName(url), cwd: ROOT, env, onSpawn });
  if (r.code !== 0) throw new Error(`선택 시드 legacy 준비 실패(종료 코드 ${r.code}) — ${(r.stderr || r.stdout).trim()}`);
  return r.stdout.trim();
}

/** 이 파일의 시나리오 DB 에 선택 시드 legacy 를 넣는다(있으면 그대로) — resetScenarioBeforeAll 이 잡은 잠금 아래에서만 */
export async function ensureLegacySeed(): Promise<void> {
  await seedLegacyUnder(scenarioLock());
}
