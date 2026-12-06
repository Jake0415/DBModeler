// T-P1-20 — trace:test 실행 중 변경 감시: git 이 무시하는 경로(한글 이름 포함)는 changedDuringRun 을 켜지 않는다(F-233)
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error — 스크립트(.mjs)는 타입 선언이 없다
import { changedTrackedFiles } from '../trace-test.mjs';

describe('[T-P1-20][F-233] changedTrackedFiles — git check-ignore -z 로 무시 경로를 거른다', () => {
  let root = '';
  const git = (...a: string[]) => spawnSync('git', a, { cwd: root, encoding: 'utf8' });
  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), 'neodb-ign-'));
    git('init', '-q');
    git('config', 'core.quotepath', 'true'); // 기본값(따옴표로 감싸기) — 이 설정에서도 맞게 걸러야 한다
    writeFileSync(join(root, '.gitignore'), 'test-results/\nplaywright-report/\n');
    mkdirSync(join(root, 'test-results', '로그인-화면-chromium'), { recursive: true });
    writeFileSync(join(root, 'test-results', '로그인-화면-chromium', 'trace.zip'), 'x');
    mkdirSync(join(root, 'src'), { recursive: true });
    writeFileSync(join(root, 'src', '한글 파일.ts'), 'a');
    writeFileSync(join(root, 'src', 'b.ts'), 'b');
    git('add', '.');
    git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'init');
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it('[T-P1-20][F-233] 한글 이름 test-results/ · playwright-report/ 쓰기는 거르고, 추적 대상(한글 포함) 변경은 남긴다', () => {
    const touched = [
      'test-results/로그인-화면-chromium/trace.zip',
      'test-results/로그인-화면-chromium',
      'test-results/지운-폴더-firefox/video.webm', // 실행 중 지워져 지금은 없는 경로
      'playwright-report/index.html',
      'src/한글 파일.ts',
      'src/b.ts',
      'node_modules/.vite/x.json',
    ];
    expect(changedTrackedFiles(touched, root)).toEqual(['src/한글 파일.ts', 'src/b.ts']);
  });

  it('[T-P1-20][F-233] 무시 경로만 바뀌면 빈 목록(changedDuringRun 꺼짐)', () => {
    expect(changedTrackedFiles(['test-results/한글/a.txt', 'playwright-report/data/b.zip', '.trace/runs/x/meta.json', '.git/index'], root)).toEqual([]);
    expect(changedTrackedFiles([], root)).toEqual([]);
  });
});
