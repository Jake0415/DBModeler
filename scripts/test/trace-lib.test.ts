// T-P0-02 — 추적 입력 지문(inputsHash)에 목업 파일(docs/ux/mockups/**)이 들어가는지
import { afterEach, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
import { decisionStatus, inputFiles, inputsHash, isApproval, MOCKUP_DIR, taskIds } from '../trace-lib.mjs';

const made: string[] = [];
afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });

/** 추적 입력 최소 구성 — 원본 문서 1 · 행동 목록 1 · 목업(html · 하위 폴더 js · 이진 png) */
function fixture(files: Record<string, string | Buffer> = {}) {
  const base = mkdtempSync(join(tmpdir(), 'trace-lib-'));
  made.push(base);
  const all: Record<string, string | Buffer> = {
    'docs/ux/02-flows.md': '# 흐름\n',
    'docs/impl/trace/behaviors/home.json': '{"rows":[]}\n',
    'docs/ux/mockups/home.html': '<p>홈</p>\n',
    'docs/ux/mockups/assets/app.js': 'console.log(1);\n',
    'docs/ux/mockups/assets/mark.png': Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0xff]),
    ...files,
  };
  for (const [p, c] of Object.entries(all)) write(base, p, c);
  return base;
}
const write = (base: string, p: string, c: string | Buffer) => { mkdirSync(dirname(join(base, p)), { recursive: true }); writeFileSync(join(base, p), c); };
const git = (base: string, ...args: string[]) => execFileSync('git', ['-C', base, ...args], { stdio: 'pipe' });

describe('추적 입력 지문 — 목업 포함', () => {
  it('목업 폴더의 모든 파일이 하위 폴더까지 / 구분자로 입력 목록에 들어간다', () => {
    const base = fixture();
    const files: string[] = inputFiles(base);
    expect(MOCKUP_DIR).toBe('docs/ux/mockups');
    expect(files).toEqual([
      'docs/ux/02-flows.md',
      'docs/impl/trace/behaviors/home.json',
      'docs/ux/mockups/assets/app.js',
      'docs/ux/mockups/assets/mark.png',
      'docs/ux/mockups/home.html',
    ]);
  });

  it('목업 파일 순서는 만든 순서와 상관없이 경로 정렬로 고정된다', () => {
    const base = fixture({ 'docs/ux/mockups/z.html': 'z', 'docs/ux/mockups/a.html': 'a', 'docs/ux/mockups/assets/b.css': 'b' });
    const mock = (inputFiles(base) as string[]).filter((f) => f.startsWith('docs/ux/mockups/'));
    expect(mock).toEqual([...mock].sort());
    expect(mock[0]).toBe('docs/ux/mockups/a.html');
    expect(mock.at(-1)).toBe('docs/ux/mockups/z.html');
  });

  it('목업 파일 하나의 내용만 바뀌어도 지문이 바뀐다', () => {
    const base = fixture();
    const before = inputsHash(base);
    write(base, 'docs/ux/mockups/home.html', '<p>홈 </p>\n');
    expect(inputsHash(base)).not.toBe(before);
  });

  it('하위 폴더(assets/) 목업 파일이 바뀌어도 지문이 바뀐다', () => {
    const base = fixture();
    const before = inputsHash(base);
    write(base, 'docs/ux/mockups/assets/app.js', 'console.log(2);\n');
    expect(inputsHash(base)).not.toBe(before);
  });

  it('글 파일은 줄바꿈(CRLF/LF)만 다르면 지문이 같다', () => {
    const lf = fixture({ 'docs/ux/mockups/home.html': '<p>홈</p>\n<p>둘</p>\n', 'docs/ux/mockups/assets/mark.svg': '<svg>\n</svg>\n' });
    const crlf = fixture({ 'docs/ux/mockups/home.html': '<p>홈</p>\r\n<p>둘</p>\r\n', 'docs/ux/mockups/assets/mark.svg': '<svg>\r\n</svg>\r\n' });
    expect(inputsHash(crlf)).toBe(inputsHash(lf));
  });

  it('이진 파일(이미지)은 바이트 그대로 — 한 바이트만 바뀌어도, CRLF 바이트만 달라도 지문이 바뀐다', () => {
    const a = fixture();
    const b = fixture({ 'docs/ux/mockups/assets/mark.png': Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0xfe]) });
    const c = fixture({ 'docs/ux/mockups/assets/mark.png': Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0a, 0x1a, 0x0a, 0x00, 0xff]) });
    expect(inputsHash(b)).not.toBe(inputsHash(a));
    expect(inputsHash(c)).not.toBe(inputsHash(a));
  });

  it('git 저장소에서는 git이 무시하는 목업 폴더 파일이 지문에 들어가지 않는다(커밋 전 새 파일은 들어간다)', () => {
    const base = fixture({ '.gitignore': 'docs/ux/mockups/**/*.tmp\n' });
    git(base, 'init', '-q');
    const before = inputsHash(base);
    write(base, 'docs/ux/mockups/assets/scratch.tmp', '무시');
    expect(inputFiles(base)).not.toContain('docs/ux/mockups/assets/scratch.tmp');
    expect(inputsHash(base)).toBe(before);
    write(base, 'docs/ux/mockups/new.html', '<p>새 화면</p>');
    expect(inputFiles(base)).toContain('docs/ux/mockups/new.html');
    expect(inputsHash(base)).not.toBe(before);
  });

  it('git 기록에는 있지만 작업 폴더에서 지운 목업 파일은 목록에서 빠진다', () => {
    const base = fixture();
    git(base, 'init', '-q');
    git(base, 'add', '-A');
    rmSync(join(base, 'docs/ux/mockups/home.html'));
    expect(inputFiles(base)).not.toContain('docs/ux/mockups/home.html');
    expect(() => inputsHash(base)).not.toThrow();
  });

  it('기본 기준 폴더(저장소)에서 목업 파일 41개 이상이 들어간다', () => {
    const mock = (inputFiles() as string[]).filter((f) => f.startsWith('docs/ux/mockups/'));
    expect(mock.length).toBeGreaterThanOrEqual(41);
    expect(mock).toContain('docs/ux/mockups/assets/neodb-mark.svg');
    expect(mock.every((f) => !f.includes('\\'))).toBe(true);
  });
});

// 같은 파일(trace-lib.mjs)의 나머지 공용 함수 — 기준 폴더 인자로 fixture에서 확인(바꾼 파일 줄 커버리지)
describe('추적 공용 함수 — 작업 ID · 사람 결정', () => {
  it('작업 ID는 표의 ID 열에서만 뽑는다(설명 문장 · ID 열 없는 표는 빼고, 접미 글자 허용)', () => {
    const base = fixture({
      'docs/impl/01-task-list.md': [
        '설명 문장의 T-P9-99 는 작업이 아니다.',
        '| ID | 작업 |', '|---|---|', '| T-P0-01 | 하나 |', '| T-P1-11a | 둘 |', '| 아님 | 셋 |',
        '',
        '| 이름 | 참조 |', '|---|---|', '| T-P8-01 | ID 열 없음 |',
      ].join('\r\n'),
    });
    expect([...taskIds(base)].sort()).toEqual(['T-P0-01', 'T-P1-11a']);
  });

  it('사람 결정 상태 — 없음 · 계획 절 · Q-n 응답 칸 · D-nnn 응답 줄 · 모르는 형식', () => {
    const base = fixture({
      'docs/impl/progress.md': ['| ID | 질문 | 응답 |', '|---|---|---|', '| Q-1 | 묻기 | 확인 — 좋다 |', '| Q-2 | 묻기 | 대기 |'].join('\n'),
      'docs/impl/decisions/D-001-범위.md': '# D-001\n- 응답: 승인\n',
      'docs/impl/decisions/D-002-보류.md': '# D-002\n- 응답: 보류\n',
    });
    expect(decisionStatus(null, base)).toBe('none');
    expect(decisionStatus('계획 §15', base)).toBe('approved');
    expect(decisionStatus('Q-1', base)).toBe('approved');
    expect(decisionStatus('Q-2', base)).toBe('pending');
    expect(decisionStatus('Q-3', base)).toBe('missing');
    expect(decisionStatus('D-001', base)).toBe('approved');
    expect(decisionStatus('D-002', base)).toBe('pending');
    expect(decisionStatus('D-003', base)).toBe('missing');
    expect(decisionStatus('X-1', base)).toBe('missing');
  });

  it('decisions 폴더가 없으면 D-nnn 은 missing', () => {
    expect(decisionStatus('D-001', fixture())).toBe('missing');
  });

  it('승인 판정 — 확인 · 승인 · 제외로 시작하고 대기 · 보류 · 뒤집기 등이 없을 때만', () => {
    expect(isApproval('확인')).toBe(true);
    expect(isApproval('제외 — 목업 장치')).toBe(true);
    expect(isApproval('승인 대기')).toBe(false);
    expect(isApproval('확인 (확인 · 뒤집기 중 택1)')).toBe(false);
    expect(isApproval('보류')).toBe(false);
  });
});
