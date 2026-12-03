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

interface RegistryEntry {
  name?: string;
  db?: string;
}

/**
 * 이 worktree가 써도 되는 DB를 판정한다(파일을 읽지 않는 순수 함수).
 * `.env`의 DATABASE_URL이 가리키는 DB가 (1) worktree 전용 이름(neodb_<작업>_<해시>)이고
 * (2) scripts/worktree-env.ps1의 배정 기록에서 **이 worktree 경로에** 배정된 DB와 같을 때만 그 DB를 돌려준다.
 * 이름 앞머리만 보면 다른 worktree의 DB(neodb_…)도 통과하므로, 배정 기록으로 '이 worktree의 것'임을 확인한다.
 */
export function resolveAssignment(i: AssignmentInput): Assignment {
  if (i.envText === null) throw new Error(`worktree .env 없음(${i.root}) — scripts/worktree-env.ps1을 먼저 실행한다`);
  const m = i.envText.match(/^DATABASE_URL=(.+)$/m);
  if (!m) throw new Error(`worktree .env(${i.root})에 DATABASE_URL이 없다`);
  const url = m[1].trim();
  const db = decodeURIComponent(new URL(url).pathname.slice(1));
  // worktree 전용 DB 이름은 neodb_<작업>_<해시>. 개발 DB `neodb`에서는 돌리지 않는다. 이름이 빠진 URL은 pg가 다른 DB로 붙는다.
  if (!/^neodb_[a-z0-9_]+$/.test(db)) {
    throw new Error(`worktree 전용 DB가 아니다(${db || '이름 없음'}) — 스파이크는 worktree 전용 DB(neodb_<작업>_<해시>)에서만 돈다`);
  }
  if (i.registryText === null) throw new Error(`배정 기록(neodb-worktrees.json)이 없다 — ${db}가 이 worktree(${i.root})의 DB라는 근거가 없다. scripts/worktree-env.ps1을 먼저 실행한다`);
  const registry = JSON.parse(i.registryText.replace(/^\uFEFF/, '')) as Record<string, RegistryEntry>;
  const key = registryKey(i.root);
  const mine = registry[key];
  if (!mine || typeof mine.db !== 'string') throw new Error(`배정 기록에 이 worktree(${key})가 없다 — ${db}가 이 worktree의 DB라는 근거가 없다`);
  const owners = Object.keys(registry).filter((k) => k !== key && registry[k]?.db === db);
  if (mine.db !== db) {
    const whose = owners.length > 0 ? ` 그 DB는 다른 worktree(${owners.join(', ')})에 배정돼 있다.` : '';
    throw new Error(`.env의 DB(${db})가 이 worktree의 배정(${mine.db})과 다르다.${whose} 스파이크를 돌리지 않는다`);
  }
  if (owners.length > 0) throw new Error(`DB ${db}가 다른 worktree(${owners.join(', ')})에도 배정돼 있다 — 스파이크를 돌리지 않는다`);
  return { db, url };
}

/** 배정 기록 파일: <git 공용 디렉터리>/neodb-worktrees.json. worktree의 `.git`은 파일(gitdir: …)이고 그 안의 commondir가 공용 디렉터리를 가리킨다. */
export function registryPath(root: string): string {
  const dotGit = path.join(root, '.git');
  if (!fs.existsSync(dotGit)) throw new Error(`git 작업 폴더가 아니다(${root})`);
  let gitDir = dotGit;
  if (!fs.statSync(dotGit).isDirectory()) {
    const m = fs.readFileSync(dotGit, 'utf8').match(/^gitdir:\s*(.+)$/m);
    if (!m) throw new Error(`${dotGit}에서 gitdir를 읽지 못했다`);
    gitDir = path.resolve(root, m[1].trim());
  }
  const commonFile = path.join(gitDir, 'commondir');
  const common = fs.existsSync(commonFile) ? path.resolve(gitDir, fs.readFileSync(commonFile, 'utf8').trim()) : gitDir;
  return path.join(common, 'neodb-worktrees.json');
}

/** 실제 파일(.env · 배정 기록)을 읽어 판정한다. 부를 때마다 다시 읽는다 — 도중에 .env가 바뀌어도 옛 값을 쓰지 않는다. */
export function assignment(): Assignment & { root: string; envFile: string; registryFile: string } {
  const envFile = path.join(WORKTREE_ROOT, '.env');
  const registryFile = registryPath(WORKTREE_ROOT);
  const read = (file: string) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null);
  return { ...resolveAssignment({ root: WORKTREE_ROOT, envText: read(envFile), registryText: read(registryFile) }), root: WORKTREE_ROOT, envFile, registryFile };
}

export function databaseUrl(): string {
  return assignment().url;
}
