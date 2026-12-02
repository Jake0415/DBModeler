// 이 worktree 전용 DB만 쓴다 — worktree 루트 `.env`의 DATABASE_URL(scripts/worktree-env.ps1이 배정).
// 개발 DB(neodb)나 환경 변수로 넘어온 다른 DB는 받지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SPIKE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const WORKTREE_ROOT = path.resolve(SPIKE_DIR, '..', '..');
export const SCHEMA = 'spike_collab';
export const SESSION_CHANNEL = 'spike_collab_session';

export interface AssignmentInput {
  /** worktree 루트(절대 경로) */
  root: string;
  /** worktree 루트 `.env` 내용(파일이 없으면 null) */
  envText: string | null;
  /** 배정 기록(<git 공용 디렉터리>/neodb-worktrees.json) 내용(파일이 없으면 null) */
  registryText: string | null;
}
export interface Assignment {
  db: string;
  url: string;
}

/** 배정 기록의 키 — scripts/worktree-env.ps1의 Get-NormPath와 같은 정규화(절대 경로 · 끝 구분자 제거 · 소문자) */
export function registryKey(root: string): string {
  return path
    .resolve(root)
    .replace(/[\\/]+$/, '')
    .toLowerCase();
}

/** `.env`의 DATABASE_URL이 가리키는 DB가 worktree 전용 DB인지 판정한다(파일을 읽지 않는 순수 함수). */
export function resolveAssignment(i: AssignmentInput): Assignment {
  if (i.envText === null) throw new Error(`worktree .env 없음(${i.root}) — scripts/worktree-env.ps1을 먼저 실행한다`);
  const m = i.envText.match(/^DATABASE_URL=(.+)$/m);
  if (!m) throw new Error(`worktree .env(${i.root})에 DATABASE_URL이 없다`);
  const url = m[1].trim();
  const db = decodeURIComponent(new URL(url).pathname.slice(1));
  // worktree 전용 DB 이름은 neodb_<작업>_<해시>. 개발 DB `neodb`에서는 돌리지 않는다.
  if (db === 'neodb' || !db.startsWith('neodb_')) {
    throw new Error(`worktree 전용 DB가 아니다(${db}) — 스파이크는 worktree 전용 DB(neodb_<작업>_<해시>)에서만 돈다`);
  }
  return { db, url };
}

export function assignment(): Assignment {
  const envFile = path.join(WORKTREE_ROOT, '.env');
  return resolveAssignment({ root: WORKTREE_ROOT, envText: fs.existsSync(envFile) ? fs.readFileSync(envFile, 'utf8') : null, registryText: null });
}

export function databaseUrl(): string {
  return assignment().url;
}
