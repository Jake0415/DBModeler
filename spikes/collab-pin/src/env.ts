// 이 worktree 전용 DB만 쓴다 — worktree 루트 `.env`의 DATABASE_URL(scripts/worktree-env.ps1이 배정).
// 개발 DB(neodb)나 환경 변수로 넘어온 다른 DB는 받지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SPIKE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SCHEMA = 'spike_collab';
export const SESSION_CHANNEL = 'spike_collab_session';

export function databaseUrl(): string {
  const envFile = path.resolve(SPIKE_DIR, '..', '..', '.env');
  if (!fs.existsSync(envFile)) throw new Error(`worktree .env 없음: ${envFile} — scripts/worktree-env.ps1을 먼저 실행한다`);
  const m = fs.readFileSync(envFile, 'utf8').match(/^DATABASE_URL=(.+)$/m);
  if (!m) throw new Error(`${envFile}에 DATABASE_URL이 없다`);
  const url = m[1].trim();
  const db = decodeURIComponent(new URL(url).pathname.slice(1));
  // worktree 전용 DB 이름은 neodb_<작업>_<해시>. 개발 DB `neodb`에서는 돌리지 않는다.
  if (db === 'neodb' || !db.startsWith('neodb_')) {
    throw new Error(`worktree 전용 DB가 아니다(${db}) — 스파이크는 worktree 전용 DB(neodb_<작업>_<해시>)에서만 돈다`);
  }
  return url;
}
