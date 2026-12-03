// T-P0-01 — trace:test · trace:check 의 러너 종료 코드 판정(scripts/trace-runner.mjs)
// 실제 vitest · Playwright 를 다시 띄우지 않는다(재귀 실행 금지) — 판정 함수만 직접 부른다.
import { describe, expect, it } from 'vitest';
// @ts-expect-error — 스크립트(.mjs)는 타입 선언이 없다
import { metaRunnerProblems, runnerVerdict } from '../trace-runner.mjs';

describe('runnerVerdict — trace:test 의 러너 판정', () => {
  it('모든 러너가 0 으로 끝나고 결과 파일이 있으면 통과', () => {
    const v = runnerVerdict({ integration: 0, vitest: 0, playwright: 0 }, { integration: true, vitest: true, playwright: true });
    expect(v.ok).toBe(true);
    expect(v.problems).toEqual([]);
  });

  it('vitest 종료 코드 1 이면 실패 · 러너 이름과 종료 코드를 알린다', () => {
    const v = runnerVerdict({ integration: 0, vitest: 1, playwright: 0 }, { integration: true, vitest: true, playwright: true });
    expect(v.ok).toBe(false);
    expect(v.problems).toEqual(['vitest 종료 코드 1']);
  });

  it('playwright 종료 코드 1 이면 실패(vitest 는 통과)', () => {
    const v = runnerVerdict({ integration: 0, vitest: 0, playwright: 1 }, { integration: true, vitest: true, playwright: true });
    expect(v.ok).toBe(false);
    expect(v.problems).toEqual(['playwright 종료 코드 1']);
  });

  it('-1(러너를 띄우지 못함)은 실행 실패로 알린다', () => {
    const v = runnerVerdict({ integration: 0, vitest: -1 }, { integration: true, vitest: false });
    expect(v.ok).toBe(false);
    expect(v.problems).toContain('vitest 실행 실패(종료 코드 -1)');
  });

  it('종료 코드 null(신호로 끝남)도 실패', () => {
    const v = runnerVerdict({ integration: 0, vitest: null }, { integration: true, vitest: true });
    expect(v.ok).toBe(false);
    expect(v.problems).toEqual(['vitest 종료 코드 null(신호로 끝남)']);
  });

  it('종료 코드 0 이어도 결과 파일이 없으면 실패', () => {
    const v = runnerVerdict({ integration: 0, vitest: 0 }, { integration: true, vitest: false });
    expect(v.ok).toBe(false);
    expect(v.problems).toEqual(['vitest 결과 파일 없음']);
  });

  it('Playwright 러너가 없으면(설정 파일 없음) 실패가 아니다', () => {
    const v = runnerVerdict({ integration: 0, vitest: 0 }, { integration: true, vitest: true });
    expect(v.ok).toBe(true);
    expect(v.problems).toEqual([]);
  });

  it('러너가 여럿 실패하면 모두 알린다', () => {
    const v = runnerVerdict({ integration: 0, vitest: 1, playwright: 2 }, { integration: true, vitest: true, playwright: false });
    expect(v.ok).toBe(false);
    expect(v.problems).toEqual(['vitest 종료 코드 1', 'playwright 종료 코드 2', 'playwright 결과 파일 없음']);
  });

  it('vitest 실행 기록이 없으면 실패(필수 러너)', () => {
    const v = runnerVerdict({}, {});
    expect(v.ok).toBe(false);
    expect(v.problems).toEqual(['vitest 실행 기록 없음', 'integration 실행 기록 없음']);
  });
});

describe('metaRunnerProblems — trace:check end 관문의 meta 판정', () => {
  const base = { state: 'done', runners: { integration: 0, vitest: 0 }, runnerResults: { integration: true, vitest: true }, runnersOk: true };

  it('러너 모두 0 · runnersOk true 면 문제 없음', () => {
    expect(metaRunnerProblems(base)).toEqual([]);
  });

  it('러너 종료 코드 ≠ 0 이면 러너 이름 · 종료 코드로 실패', () => {
    expect(metaRunnerProblems({ ...base, runners: { integration: 0, vitest: 0, playwright: 1 }, runnerResults: { integration: true, vitest: true, playwright: true }, runnersOk: false }))
      .toEqual(['러너 실패 — playwright 종료 코드 1']);
  });

  it('runnersOk false 면 종료 코드가 모두 0 이어도 실패', () => {
    const p = metaRunnerProblems({ ...base, runnersOk: false });
    expect(p).toHaveLength(1);
    expect(p[0]).toMatch(/runnersOk/);
  });

  it('runnerResults 의 결과 파일 없음을 이유로 알린다', () => {
    expect(metaRunnerProblems({ ...base, runnerResults: { integration: true, vitest: false }, runnersOk: false }))
      .toEqual(['러너 실패 — vitest 결과 파일 없음']);
  });

  it('예전 meta(runnersOk · runnerResults 없음) — runners 값이 0 이면 통과', () => {
    expect(metaRunnerProblems({ state: 'done', runners: { integration: 0, vitest: 0 } })).toEqual([]);
  });

  it('예전 meta — runners 값이 ≠ 0 이면 실패', () => {
    expect(metaRunnerProblems({ state: 'done', runners: { integration: 0, vitest: 1 } })).toEqual(['러너 실패 — vitest 종료 코드 1']);
  });

  it('runners 기록이 아예 없으면 실패', () => {
    expect(metaRunnerProblems({ state: 'done' })).toEqual(['최근 실행에 러너 종료 코드 기록(runners)이 없다']);
  });
});
