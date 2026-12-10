// T-P3-025 수정 1 — trace:test 의 git 판정 오류(TP3025-03)와 끝 관문의 느린 시험 포함 판정(T-P3-020 보고)
// git 명령이 실패하면 빈 출력을 ‘깨끗한 트리’로 믿지 않고 meta.gitErrors 에 남긴다 → trace:check end 관문이 막는다.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
import { gitRun, metaGitProblems, metaVitestLimitProblems } from '../trace-test.mjs';

const notRepo = mkdtempSync(join(tmpdir(), 'trace-git-'));
afterAll(() => rmSync(notRepo, { recursive: true, force: true }));

describe('gitRun — 종료 상태 · 실행 오류 확인(TP3025-03)', () => {
  it('저장소가 아닌 곳의 git status 는 빈 출력(깨끗함)이 아니라 오류', () => {
    const r = gitRun(['status', '--porcelain'], notRepo);
    expect(r.error).toMatch(/git status --porcelain 실패/);
    expect(r.out).toBe('');
  });

  it('종료 코드 ≠ 0 이면 stderr 를 이유에 붙인다', () => {
    const fake = () => ({ status: 128, stdout: '', stderr: 'fatal: not a git repository\n' });
    expect(gitRun(['rev-parse', 'HEAD'], notRepo, fake).error).toBe('git rev-parse HEAD 실패(종료 코드 128): fatal: not a git repository');
  });

  it('git 을 띄우지 못하면(실행 오류) 오류', () => {
    const fake = () => ({ status: null, stdout: '', stderr: '', error: new Error('spawn git ENOENT') });
    expect(gitRun(['status', '--porcelain'], notRepo, fake).error).toBe('git status --porcelain 실패(spawn git ENOENT)');
  });

  it('신호로 끝나면(status null) 오류', () => {
    const fake = () => ({ status: null, signal: 'SIGTERM', stdout: ' M a.ts\n', stderr: '' });
    expect(gitRun(['status', '--porcelain'], notRepo, fake).error).toMatch(/종료 코드 null/);
  });

  it('성공이면 출력(앞뒤 공백 제거) · 오류 없음', () => {
    const fake = () => ({ status: 0, stdout: ' M a.ts\n', stderr: '' });
    expect(gitRun(['status', '--porcelain'], notRepo, fake)).toEqual({ out: 'M a.ts', error: null });
  });

  it('이 저장소의 HEAD 는 읽힌다', () => {
    const r = gitRun(['rev-parse', 'HEAD']);
    expect(r.error).toBeNull();
    expect(r.out).toMatch(/^[0-9a-f]{40}$/);
  });
});

describe('metaGitProblems — 끝 관문이 git 판정 오류를 막는다', () => {
  const ok = { commit: 'a'.repeat(40), dirty: false, gitErrors: [] };
  it('오류 없고 commit · dirty 가 정상이면 문제 없음', () => {
    expect(metaGitProblems(ok)).toEqual([]);
  });
  it('gitErrors 가 있으면 하나씩 실패', () => {
    expect(metaGitProblems({ ...ok, gitErrors: ['git status --porcelain 실패(종료 코드 128)'] })).toEqual(['최근 실행의 git 판정 오류 — git status --porcelain 실패(종료 코드 128)']);
  });
  it('dirty 가 참 · 거짓이 아니면(판정 못함) 실패', () => {
    expect(metaGitProblems({ ...ok, dirty: null })).toEqual(['최근 실행의 작업 트리 상태(dirty)를 판정하지 못했다']);
  });
  it('commit 이 비었으면 실패', () => {
    expect(metaGitProblems({ ...ok, commit: '' })).toEqual(['최근 실행의 커밋(commit)을 판정하지 못했다']);
  });
  it('예전 meta(gitErrors 없음)는 commit · dirty 로만 판정', () => {
    expect(metaGitProblems({ commit: 'b'.repeat(40), dirty: false })).toEqual([]);
  });
});

describe('metaVitestLimitProblems — G6 · G7 은 느린 시험 포함 실행만(T-P3-020)', () => {
  it('includeSlow true 면 문제 없음', () => {
    expect(metaVitestLimitProblems({ vitestLimits: { maxWorkers: 2, includeSlow: true } })).toEqual([]);
  });
  it('includeSlow false 면 ‘느린 시험 빠짐’', () => {
    expect(metaVitestLimitProblems({ vitestLimits: { maxWorkers: 2, includeSlow: false } })[0]).toMatch(/^느린 시험 빠짐/);
  });
  it('기록이 없으면(예전 meta · vitestLimits 없음) 실패', () => {
    expect(metaVitestLimitProblems({})).toHaveLength(1);
    expect(metaVitestLimitProblems({ vitestLimits: { maxWorkers: 2 } })[0]).toMatch(/^느린 시험 빠짐/);
  });
});
