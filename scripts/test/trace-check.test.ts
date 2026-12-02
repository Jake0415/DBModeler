// T-P0-03 — trace:check 판정: 태그 없는 시험의 실패 · 건너뜀 · 예상된 실패 · 끝 관문의 승인 대기 · 근거 없는 제외 · 목업 장치 제외 목록
import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
import { exemptEndGateRows, exemptStatus, mockupExemptRows, untaggedNonPassing } from '../trace-lib.mjs';

const base = join(process.cwd(), '__repo__');
const ids = new Set(['BH-home-001', 'MS-home-1']);

/** vitest JSON 보고 형식 — testResults[].name(절대 경로) · assertionResults[].title · status */
const vitest = (file: string, tests: Array<[string, string]>, fileStatus = 'passed', message = '') => ({
  name: 'vitest.json',
  json: { testResults: [{ name: join(base, file), status: fileStatus, message, assertionResults: tests.map(([title, status]) => ({ title, status })) }] },
});
type PwTest = { title: string; expectedStatus?: string; results?: Array<{ status: string }>; annotations?: Array<{ type: string }> };
/** Playwright JSON 보고 형식 — suites[].specs[](title · file: rootDir 기준) · tests[](expectedStatus · results · annotations) */
const playwright = (file: string, tests: PwTest[]) => ({
  name: 'playwright.json',
  json: {
    config: { rootDir: join(base, 'e2e') },
    suites: [{ title: file, suites: [{ title: '묶음', specs: tests.map((t) => ({ title: t.title, file, tests: [{ expectedStatus: t.expectedStatus ?? 'passed', results: t.results ?? [], annotations: t.annotations ?? [] }] })) }] }],
  },
});
const statuses = (list: Array<{ status: string }>) => list.map((x) => x.status);

describe('untaggedNonPassing — 태그 없는 시험의 실패 · 건너뜀 · 예상된 실패', () => {
  it('태그 없는 시험이 모두 통과면 문제 없음', () => {
    const results = [vitest('packages/a/test/a.test.ts', [['더하기', 'passed'], ['빼기', 'passed']]), playwright('home.spec.ts', [{ title: '홈 열기', results: [{ status: 'passed' }] }])];
    expect(untaggedNonPassing({ results, ids, base })).toEqual([]);
  });

  it('vitest 태그 없는 실패 · 건너뜀 · todo 는 제목 · 파일 · 상태로 나온다', () => {
    const results = [vitest('packages/a/test/a.test.ts', [['깨짐', 'failed'], ['건너뜀', 'skipped'], ['할 일', 'todo'], ['통과', 'passed']])];
    expect(untaggedNonPassing({ results, ids, base })).toEqual([
      { runner: 'vitest', file: 'packages/a/test/a.test.ts', title: '깨짐', status: 'failed' },
      { runner: 'vitest', file: 'packages/a/test/a.test.ts', title: '건너뜀', status: 'skipped' },
      { runner: 'vitest', file: 'packages/a/test/a.test.ts', title: '할 일', status: 'todo' },
    ]);
  });

  it('추적표 행 ID 태그가 있는 시험은 대상이 아니다(행 판정이 본다) — 실패여도 목록에 없다', () => {
    const results = [vitest('packages/a/test/a.test.ts', [['[BH-home-001] 태그 있음 실패', 'failed'], ['[MS-home-1] fixme', 'skipped']])];
    expect(untaggedNonPassing({ results, ids, base })).toEqual([]);
  });

  it('추적표에 없는 태그만 단 시험(예: 리뷰 ID)은 태그 없는 시험으로 본다', () => {
    const results = [vitest('scripts/test/x.test.ts', [['[TP002-01] 리뷰 재현', 'failed']])];
    expect(statuses(untaggedNonPassing({ results, ids, base }))).toEqual(['failed']);
  });

  it('vitest 파일 자체가 실패(불러오기 오류 — 시험 결과 없음)면 파일 실패로 나온다', () => {
    const results = [vitest('apps/api/test/b.test.ts', [], 'failed', 'Cannot find module x')];
    expect(untaggedNonPassing({ results, ids, base })).toEqual([
      { runner: 'vitest', file: 'apps/api/test/b.test.ts', title: '(파일 실패) Cannot find module x', status: 'file-failed' },
    ]);
  });

  it('vitest it.fails 는 JSON 에서 passed 로 보이므로 정적 선언(fails · fail)으로 예상된 실패를 잡는다', () => {
    const decls = [
      { file: 'packages/a/test/a.test.ts', title: '예상 실패', mods: ['fails'] },
      { file: 'e2e/home.spec.ts', title: '표시 실패', mods: ['fail'] },
      { file: 'packages/a/test/a.test.ts', title: '보통', mods: [] },
      { file: 'packages/a/test/a.test.ts', title: '동시', mods: ['concurrent'] },
      { file: 'packages/a/test/a.test.ts', title: '[BH-home-001] 태그 있음', mods: ['fails'] },
    ];
    expect(untaggedNonPassing({ decls, ids, base })).toEqual([
      { runner: 'static', file: 'packages/a/test/a.test.ts', title: '예상 실패', status: 'expected-fail' },
      { runner: 'static', file: 'e2e/home.spec.ts', title: '표시 실패', status: 'expected-fail' },
    ]);
  });

  it('정적 skip · todo · fixme 선언도 잡고, 실행 결과와 같은 시험(파일 · 제목)은 한 번만 센다', () => {
    const decls = [
      { file: 'packages/a/test/a.test.ts', title: '건너뜀', mods: ['skip'] },
      { file: 'packages/a/test/a.test.ts', title: '할 일', mods: ['todo'] },
      { file: 'e2e/home.spec.ts', title: '고칠 것', mods: ['fixme'] },
    ];
    const results = [vitest('packages/a/test/a.test.ts', [['건너뜀', 'skipped']])];
    expect(untaggedNonPassing({ results, decls, ids, base })).toEqual([
      { runner: 'vitest', file: 'packages/a/test/a.test.ts', title: '건너뜀', status: 'skipped' },
      { runner: 'static', file: 'packages/a/test/a.test.ts', title: '할 일', status: 'todo' },
      { runner: 'static', file: 'e2e/home.spec.ts', title: '고칠 것', status: 'fixme' },
    ]);
  });

  it('Playwright: 실패 · timedOut · interrupted · skipped · fixme · 결과 없음 · expectedStatus failed', () => {
    const results = [playwright('home.spec.ts', [
      { title: '실패', results: [{ status: 'failed' }] },
      { title: '시간 초과', results: [{ status: 'timedOut' }] },
      { title: '중단', results: [{ status: 'interrupted' }] },
      { title: '건너뜀', expectedStatus: 'skipped', results: [{ status: 'skipped' }] },
      { title: '고칠 것', expectedStatus: 'skipped', results: [{ status: 'skipped' }], annotations: [{ type: 'fixme' }] },
      { title: '결과 없음', results: [] },
      { title: '예상 실패', expectedStatus: 'failed', results: [{ status: 'failed' }] },
      { title: '재시도 통과', results: [{ status: 'failed' }, { status: 'passed' }] },
    ])];
    const out = untaggedNonPassing({ results, ids, base });
    expect(out.map((x: { title: string; status: string }) => `${x.title}:${x.status}`)).toEqual([
      '실패:failed', '시간 초과:timedOut', '중단:interrupted', '건너뜀:skipped', '고칠 것:fixme', '결과 없음:skipped', '예상 실패:expected-fail',
    ]);
    expect(out[0]).toMatchObject({ runner: 'playwright', file: 'e2e/home.spec.ts' });
  });

  it('Playwright 태그 있는 fixme(배정 단계가 뒤인 MS)는 대상이 아니다', () => {
    const results = [playwright('states.spec.ts', [{ title: '[MS-home-1] @tda 상태', expectedStatus: 'skipped', results: [{ status: 'skipped' }], annotations: [{ type: 'fixme' }] }])];
    expect(untaggedNonPassing({ results, ids, base })).toEqual([]);
  });

  it('입력이 없으면 빈 목록', () => {
    expect(untaggedNonPassing({ ids, base })).toEqual([]);
  });
});

describe('exemptStatus — 제외 행의 근거', () => {
  const row = (o: Record<string, unknown>) => ({ id: 'BH-home-009', kind: 'BH', verify: 'exempt', ...o });
  const never = () => { throw new Error('결정이 없으면 결정 상태를 묻지 않는다'); };

  it('결정 ID 없는 목업 장치(BH · 사유 목업)는 제외', () => {
    expect(exemptStatus(row({ exemptReason: '목업 전용 데모 기능' }), never)).toBe('exempt');
  });
  it('결정 ID 없는 그 밖의 제외는 근거 없음 — 화면 동작이라도 사유가 목업이 아니면', () => {
    expect(exemptStatus(row({ exemptReason: 'W3 기능' }), never)).toBe('exempt-no-decision');
    expect(exemptStatus(row({ kind: 'REQ', exemptReason: '목업 전용' }), never)).toBe('exempt-no-decision');
  });
  it('verify exempt-no-decision 은 그대로 근거 없음', () => {
    expect(exemptStatus(row({ verify: 'exempt-no-decision', decision: 'Q-2' }), () => 'approved')).toBe('exempt-no-decision');
  });
  it('결정이 붙은 목업 장치 행은 그 결정 상태로 — 승인 · 대기 · 없음', () => {
    const r = row({ exemptReason: '목업 전용 데모 기능', decision: 'Q-4' });
    expect(exemptStatus(r, () => 'approved')).toBe('exempt');
    expect(exemptStatus(r, () => 'pending')).toBe('exempt-pending');
    expect(exemptStatus(r, () => 'missing')).toBe('exempt-no-decision');
  });
  it('결정 상태 함수는 행의 결정 ID 로 부른다', () => {
    const seen: string[] = [];
    exemptStatus(row({ decision: 'D-007' }), (d: string) => { seen.push(d); return 'approved'; });
    expect(seen).toEqual(['D-007']);
  });
});

describe('exemptEndGateRows — 끝 관문에서 막는 승인 대기 · 근거 없는 제외', () => {
  const rows = [
    { id: 'A', phase: 'P1', status: 'exempt-pending' },
    { id: 'B', phase: 'P2', status: 'exempt-pending' },
    { id: 'C', phase: 'P1', status: 'exempt-no-decision' },
    { id: 'D', phase: 'P1', status: 'exempt' },
    { id: 'E', status: 'exempt-pending' },
    { id: 'F', phase: 'P1', status: 'passed' },
    { id: 'G', phase: 'P6', status: 'exempt-no-decision' },
  ];
  const idsOf = (list: Array<{ id: string }>) => list.map((r) => r.id);

  it('P1 끝: 범위(P1) 행의 승인 대기 · 근거 없음만 — 범위 밖 단계(P2 · P6)와 단계 없는 행은 무시', () => {
    expect(idsOf(exemptEndGateRows(rows, 'P1'))).toEqual(['A', 'C']);
  });
  it('P2 끝: P1 ~ P2 행', () => {
    expect(idsOf(exemptEndGateRows(rows, 'P2'))).toEqual(['A', 'B', 'C']);
  });
  it('P6 끝: 모든 단계 + 단계 없는 행의 승인 대기도', () => {
    expect(idsOf(exemptEndGateRows(rows, 'P6'))).toEqual(['A', 'B', 'C', 'E', 'G']);
  });
});

describe('mockupExemptRows — 목업 장치 제외 목록(결정 ID 없음 + 사유 목업)', () => {
  it('BH · verify exempt · 결정 없음 · 사유에 목업인 행만', () => {
    const rows = [
      { id: 'BH-a-1', kind: 'BH', verify: 'exempt', exemptReason: '목업 전용 데모 기능', screen: 'a' },
      { id: 'BH-a-2', kind: 'BH', verify: 'exempt', exemptReason: '목업 안내', decision: 'Q-4', screen: 'a' },
      { id: 'BH-a-3', kind: 'BH', verify: 'exempt', exemptReason: 'W3 기능', screen: 'a' },
      { id: 'BH-a-4', kind: 'BH', verify: 'e2e', screen: 'a' },
      { id: 'REQ-1', kind: 'REQ', verify: 'exempt', exemptReason: '목업' },
      { id: 'BH-a-5', kind: 'BH', verify: 'exempt-no-decision', exemptReason: '목업' },
    ];
    expect(mockupExemptRows(rows).map((r: { id: string }) => r.id)).toEqual(['BH-a-1']);
  });
});
