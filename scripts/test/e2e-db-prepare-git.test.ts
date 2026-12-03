// T-P1-11a 수정 1(리뷰 TP111A-01) — 실제 git 으로 e2e:db:prepare 실행 허용 판정을 확인한다.
// 임시 폴더에 저장소(main 체크아웃 · 다른 브랜치 · worktree)를 만들고 스크립트 두 파일을 복사해 --dry-run 으로만 돌린다.
// --dry-run 은 git 밖의 명령(Docker · npm)을 부르지 않으므로 이 시험은 어떤 DB 도 건드리지 않는다. 실제 실행(인자 없음)은 여기서 돌리지 않는다.
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const SCRIPTS = fileURLToPath(new URL('..', import.meta.url));
let tmp = '';
// 이 시험을 돌리는 환경의 GIT_* · DB 주소는 물려주지 않는다(시험이 정한 값만)
const baseEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(GIT_|DATABASE_)/i.test(k)));
// 저장소 만들기용 — 사용자 전역 · 시스템 git 설정에 흔들리지 않게(임시 저장소 전용)
const fixtureEnv = () => ({
  ...baseEnv(), GIT_CONFIG_GLOBAL: path.join(tmp, 'empty.gitconfig'), GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 'fixture', GIT_AUTHOR_EMAIL: 'fixture@example.invalid', GIT_COMMITTER_NAME: 'fixture', GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
});
function git(cwd: string, ...args: string[]) {
  const r = spawnSync('git', args, { cwd, env: fixtureEnv(), encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} 실패: ${r.stderr}`);
  return r.stdout;
}
function makeRepo(name: string, branch: string) {
  const dir = path.join(tmp, name);
  mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  for (const f of ['e2e-db-prepare.mjs', 'e2e-db-prepare-lib.mjs']) copyFileSync(path.join(SCRIPTS, f), path.join(dir, 'scripts', f));
  git(dir, 'init', '-q', '-b', branch);
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'init');
  return dir;
}
/** --dry-run 만 — 표준 출력과 종료 코드 */
function dryRun(dir: string, env: Record<string, string | undefined> = baseEnv(), cwd = dir) {
  const r = spawnSync(process.execPath, [path.join(dir, 'scripts', 'e2e-db-prepare.mjs'), '--dry-run'], { cwd, env, encoding: 'utf8' });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}

let main = '';
let feature = '';
let wt = '';
beforeAll(() => {
  tmp = mkdtempSync(path.join(tmpdir(), 'neodb-gate-git-'));
  writeFileSync(path.join(tmp, 'empty.gitconfig'), '');
  main = makeRepo('main', 'main');
  feature = makeRepo('feature', 'feature');
  wt = path.join(tmp, 'wt');
  git(main, 'worktree', 'add', '-q', '-b', 'wt', wt);
}, 60_000);
afterAll(() => { if (tmp) rmSync(tmp, { recursive: true, force: true }); });

describe('TP111A-01 실제 git — e2e:db:prepare --dry-run 판정', () => {
  it('main 체크아웃의 main 브랜치는 허용', () => {
    const r = dryRun(main);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/실행 판정: 허용/);
    expect(r.out).not.toMatch(/거부/);
  }, 30_000);

  it('[다른 브랜치] main 체크아웃이라도 다른 브랜치면 실제 실행은 거부된다고 적는다', () => {
    const r = dryRun(feature);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/실제 실행은 거부된다 — .*main 브랜치.*feature/);
  }, 30_000);

  it('[worktree] worktree 는 실제 실행이 거부된다고 적는다(다른 폴더에서 불러도 스크립트 위치로 판정)', () => {
    const r = dryRun(wt, baseEnv(), main);
    expect(r.out).toMatch(/실제 실행은 거부된다 — .*worktree/);
  }, 30_000);

  it('[GIT_DIR] 상속된 GIT_DIR · GIT_WORK_TREE 가 main 저장소를 가리켜도 worktree 의 스크립트는 거부된다', () => {
    const r = dryRun(wt, { ...baseEnv(), GIT_DIR: path.join(main, '.git'), GIT_WORK_TREE: main, GIT_COMMON_DIR: path.join(main, '.git') });
    expect(r.out).toMatch(/실제 실행은 거부된다 — .*worktree/);
  }, 30_000);
});
