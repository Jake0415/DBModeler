// T-P2-G6F36 수정 2 — 트리 판정 재조회 상한(TPG6F36-R1-01): 실패한 조회도 5회 상한에 센다.
import { describe, expect, it } from 'vitest';
import { treeJudgePoll } from '../src/pages/model/views/useModelG';

const data = new Map();
const waiting = () => 1;

describe('treeJudgePoll — 트리 판정 재조회 간격', () => {
  it('판정을 기다리는 속성이 있고 상한 전이면 3초마다 다시 읽는다', () => {
    expect(treeJudgePoll({ data, dataUpdateCount: 1, errorUpdateCount: 0 }, waiting)).toBe(3_000);
  });

  it('기다리는 속성이 없으면 멈춘다', () => {
    expect(treeJudgePoll({ data, dataUpdateCount: 1, errorUpdateCount: 0 }, () => 0)).toBe(false);
  });

  it('데이터가 없으면(첫 조회 실패) 폴링하지 않는다', () => {
    expect(treeJudgePoll({ data: undefined, dataUpdateCount: 0, errorUpdateCount: 3 }, waiting)).toBe(false);
  });

  it('성공 조회 5회면 멈춘다', () => {
    expect(treeJudgePoll({ data, dataUpdateCount: 5, errorUpdateCount: 0 }, waiting)).toBe(false);
  });

  it('첫 조회 뒤 재조회가 계속 예외로 끝나도 5회 뒤 멈춘다(dataUpdateCount는 1에 머묾)', () => {
    // 재조회를 흉내 낸다 — 성공 1회 뒤 매번 실패(errorUpdateCount만 증가)
    const st = { data, dataUpdateCount: 1, errorUpdateCount: 0 };
    let polls = 0;
    while (treeJudgePoll(st, waiting) !== false && polls < 100) {
      polls += 1;
      st.errorUpdateCount += 1;
    }
    expect(polls).toBe(4);
    expect(st.dataUpdateCount + st.errorUpdateCount).toBe(5);
  });

  it('성공 · 실패가 섞여도 합이 5면 멈춘다', () => {
    expect(treeJudgePoll({ data, dataUpdateCount: 2, errorUpdateCount: 3 }, waiting)).toBe(false);
    expect(treeJudgePoll({ data, dataUpdateCount: 2, errorUpdateCount: 2 }, waiting)).toBe(3_000);
  });
});
