// T-P0-02 — 추적 입력 지문(inputsHash)에 목업 파일(docs/ux/mockups/**)이 들어가는지 · 수정 1: git 목록 조회 실패 시 폴더 순회로 대신하지 않는다
import { afterEach, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
import { decisionStatus, flowsScreenRows, inputFiles, inputsHash, isApproval, MOCKUP_DIR, taskIds } from '../trace-lib.mjs';

const made: string[] = [];
afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });

/** 추적 입력 최소 구성 — 원본 문서 1 · 행동 목록 1 · 목업(html · 하위 폴더 js · 이진 png).
 *  기본은 git 저장소(`git init`만 — 목업 목록은 git 기준이라 커밋 전 새 파일도 들어간다). git: false = 저장소가 아닌 폴더 */
function fixture(files: Record<string, string | Buffer> = {}, { git: repo = true } = {}) {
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
  if (repo) git(base, 'init', '-q');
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

// [TP002-01] 회귀 — 저장소에서 git 목록 조회가 실패하면 예전에는 오류를 숨기고 폴더 순회로 바꿔 git이 무시하는 파일까지 지문에 넣었다
describe('[TP002-01] git 목록 조회 실패 — 폴더 순회로 대신하지 않고 지문 계산을 실패시킨다', () => {
  const IGNORED = 'docs/ux/mockups/assets/scratch.tmp';
  /** git이 무시하는 임시 파일이 목업 폴더에 있는 기준 폴더 */
  const withIgnored = (opts?: { git?: boolean }) => fixture({ '.gitignore': 'docs/ux/mockups/**/*.tmp\n', [IGNORED]: '무시' }, opts);
  const failure = (fn: () => unknown) => { try { fn(); } catch (e) { return e as Error; } throw new Error('실패하지 않고 값을 돌려줬다'); };

  it('[TP002-01] 저장소인데 git 실행이 실패하면(잘못된 .git) 무시 대상 파일이 든 지문을 만들지 않고 명령 · 종료 코드 · stderr를 보여 준다', () => {
    const base = withIgnored({ git: false });
    writeFileSync(join(base, '.git'), `gitdir: ${join(base, '없는-git-디렉터리')}\n`);
    const e = failure(() => inputsHash(base));
    expect(e.message).toContain('git -C');
    expect(e.message).toContain('ls-files -z -co --exclude-standard -- docs/ux/mockups');
    expect(e.message).toMatch(/종료 코드: 128/);
    expect(e.message).toMatch(/stderr: fatal: \S/); // stderr 앞부분(문구는 git 판마다 다르다 — 예: gitfile does not point to a valid repository)
    expect(e.message).toContain('폴더 순회로 대신하지 않는다');
    expect(() => inputFiles(base)).toThrow(/목업 목록을 git으로 읽지 못해/);
  });

  it('[TP002-01] git 실행 파일을 찾지 못하면(실행 실패) 종료 코드 없음 · 원인과 함께 실패한다', () => {
    const base = withIgnored();
    const saved = process.env.PATH;
    process.env.PATH = join(base, '없는-경로');
    let e: Error;
    try { e = failure(() => inputsHash(base)); } finally { process.env.PATH = saved; }
    expect(e.message).toMatch(/목업 목록을 git으로 읽지 못해/);
    expect(e.message).toMatch(/종료 코드: 없음\(실행 실패 — ENOENT\)/);
  });

  it('[TP002-01] git 저장소가 아닌 기준 폴더(.git 없음)도 폴더 순회 없이 실패한다', () => {
    const base = withIgnored({ git: false });
    expect(() => inputsHash(base)).toThrow(/git 저장소 최상위가 아니다\(\.git 없음\)/);
    expect(() => inputFiles(base)).toThrow(/\.git 없음/);
  });

  it('[TP002-01] 정상 git 경로는 그대로 — 무시 파일은 빠지고, 같은 입력이면 같은 지문', () => {
    const base = withIgnored();
    expect(inputFiles(base)).not.toContain(IGNORED);
    expect(inputsHash(base)).toMatch(/^[0-9a-f]{64}$/);
    expect(inputsHash(base)).toBe(inputsHash(base));
    rmSync(join(base, IGNORED));
    expect(inputsHash(base)).toBe(inputsHash(withIgnored()));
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

  it('[F-871] 단계별 작업 목록(docs/impl/p<n>-task-list.md)의 ‘작업 ID’ 열도 작업 ID로 읽는다', () => {
    const base = fixture({
      'docs/impl/01-task-list.md': ['| ID | 작업 |', '|---|---|', '| T-P2-01 | 하나 |'].join('\n'),
      'docs/impl/p3-task-list.md': [
        '설명 문장의 T-P3-999 는 작업이 아니다.',
        '| 작업 ID | 제목 | 묶음 |', '|---|---|---|', '| T-P3-001 | 계약 | ⓪ |', '| T-P3-705 | 단축키 | ⑦ |',
        '', '| 항목 | 값 |', '|---|---|', '| T-P3-998 | ID 열 없음 |',
      ].join('\r\n'),
      'docs/impl/p3-task-list.draft.md': ['| 작업 ID | 제목 |', '|---|---|', '| T-P3-997 | 이름 형식 밖 |'].join('\n'),
    });
    expect([...taskIds(base)].sort()).toEqual(['T-P2-01', 'T-P3-001', 'T-P3-705']);
    // 단계 작업 목록도 추적 입력 — 바뀌면 지문이 바뀐다
    expect(inputFiles(base)).toContain('docs/impl/p3-task-list.md');
    expect(inputFiles(base)).not.toContain('docs/impl/p3-task-list.draft.md');
  });

  it('[TP3035-01] 단계별 작업 목록은 ‘작업 ID’ 열만 — 일반 ‘ID’ 열 표 · HTML 주석 안의 표는 읽지 않는다', () => {
    const base = fixture({
      'docs/impl/01-task-list.md': ['| ID | 작업 |', '|---|---|', '| T-P2-01 | 하나 |', '<!--', '| ID | 작업 |', '|---|---|', '| T-P2-99 | 주석 |', '-->'].join('\n'),
      'docs/impl/p3-task-list.md': [
        '| 작업 ID | 제목 |', '|---|---|', '| T-P3-001 | 계약 |',
        '', '| ID | 참고 |', '|---|---|', '| T-P3-996 | 일반 ID 열 |',
        '', '<!-- 옛 표', '| 작업 ID | 제목 |', '|---|---|', '| T-P3-995 | 주석 안 |', '-->',
        '<!-- | 작업 ID | 한 줄 주석 | -->',
      ].join('\r\n'),
    });
    expect([...taskIds(base)].sort()).toEqual(['T-P2-01', 'T-P3-001']);
  });

  it('[F-871] 단계별 작업 목록이 없으면 01-task-list만 읽는다', () => {
    const base = fixture({ 'docs/impl/01-task-list.md': ['| ID | 작업 |', '|---|---|', '| T-P1-01 | 하나 |'].join('\n') });
    expect([...taskIds(base)]).toEqual(['T-P1-01']);
  });

  it('[F-898] 02-flows 화면 행은 ‘1. 화면 목록’ 표의 정의 행에서만 — 변경 기록 표 · 본문 언급은 행을 만들지 않는다', () => {
    const md = [
      '# 흐름', '본문에서 MO-99 를 말한다.',
      '## 1. 화면 목록', '',
      '| ID | 화면 | 형태 |', '|---|---|---|',
      '| **SC-10** | 사전 — 통합 검색 | 목록 |',
      '| PN-50 · **SC-51** | 사용자 메뉴 · 마이페이지 | 패널 |',
      '| PN-31G | 표 보기 | 패널 |',
      '| MD-20 | 결재선 모델 | 규칙 |',
      '', '**뺀 화면**: SC-77 은 W2', '',
      '## 3. 사전 관리 흐름', '### 3.1 SC-10 통합 검색 → PN-11 상세',
      '| SC-12 사용자 | 설명 |', '|---|---|', '| SC-13 가져오기 | 단계 |',
      '## 변경 기록 — P3 목업 정정 묶음', '| 무엇 | 왜 | 영향 화면 |', '|---|---|---|', '| 변경 창 제목 | 근거 | MO-26 변경 창 |',
      '| SC-36a 앞뒤 잇기 | 근거 | SC-36a |',
    ].join('\r\n');
    expect(flowsScreenRows(md)).toEqual([
      { id: 'SC-10', title: '사전 — 통합 검색' },
      { id: 'PN-50', title: '사용자 메뉴 · 마이페이지' },
      { id: 'SC-51', title: '사용자 메뉴 · 마이페이지' },
      { id: 'PN-31G', title: '표 보기' },
      { id: 'UI-MD-20', title: '결재선 모델' },
    ]);
  });

  it('[TP3035-02] 화면 목록 절 안의 별도 표 설명 셀 · HTML 주석은 행을 만들지 않는다 — 화면 목록 표(머리 줄 ~ 표 끝)의 ID 열만', () => {
    const md = [
      '## 1. 화면 목록', '',
      '| ID | 화면 | 형태 |', '|---|---|---|',
      '| SC-10 | 사전 — 통합 검색 | 목록 |',
      '| 설명 SC-97 | 첫 칸 ID 아님 | 목록 |',
      '', '<!--', '| SC-98 | 주석 안 화면 | 목록 |', '-->',
      '', '| 항목 | 설명 |', '|---|---|', '| 참고 SC-99 언급 | 별도 표 설명 셀 |', '| SC-96 | 별도 표 첫 칸 |',
    ].join('\n');
    expect(flowsScreenRows(md)).toEqual([{ id: 'SC-10', title: '사전 — 통합 검색' }]);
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
