import { describe, expect, it, vi } from 'vitest';

// TP4002-02 — 결재선 계산(ctx.org)과 문서 · 감사에 남기는 policyVer는 같은 조회에서 얻은 정책 판 하나여야 한다(설계 §13.4 결재선 스냅샷).
// 두 조회 사이에 정책이 바뀐 상황을 흉내 낸다: 판정 문맥 조회(loadJudgeOrgRows)는 판 1, 그 뒤 최신 정책 조회(latestApprovalPolicy)는 판 2를 돌려준다.
const state = { latestCalls: 0 };
vi.mock('@neodb/db', async (orig) => {
  const real = await orig<typeof import('@neodb/db')>();
  return {
    ...real,
    loadJudgeOrgRows: vi.fn(async () => ({ policy: { ver: 1, finalDict: false, selfAppr: false }, systems: [], areas: [] })),
    loadJudgeActors: vi.fn(async () => []),
    latestApprovalPolicy: vi.fn(async () => { state.latestCalls += 1; return { ver: 2, finalDict: true, selfAppr: true }; }),
  };
});

const { loadRulesCtx } = await import('../../src/approvals/approvals.sql.js');

/** 정책 판 메타(작성 시각 · 작성자) 조회만 받는 가짜 db — select().from().where() → [] */
const fakeDb = { select: () => ({ from: () => ({ where: async () => [] }) }) } as never;

describe('[TP4002-02] loadRulesCtx — 결재선 계산과 기록이 같은 정책 판', () => {
  it('두 조회 사이에 정책이 바뀌어도 policy.ver · finalDict · selfAppr는 ctx를 만든 판(1)과 같다', async () => {
    const { ctx, policy } = await loadRulesCtx(fakeDb);
    expect(policy).toMatchObject({ ver: 1, finalDict: false, selfAppr: false });
    expect(ctx.org).toMatchObject({ finalDict: false, selfAppr: false });
    expect(state.latestCalls).toBe(0);
  });
});
