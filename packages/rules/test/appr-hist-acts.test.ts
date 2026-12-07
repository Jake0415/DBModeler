import { describe, expect, it } from 'vitest';
import { APPR_SYS_ACTS, apprActLabel, type ApprovalDoc, type DocHistoryEntry } from '@neodb/domain';
import { APPR_TRANSITIONS, actorOf, apprTransition, bizIds, daIds, matrixCtx, type ApprActInput, type ApprFlowDoc, type RulesCtx } from '@neodb/rules';
import { TEST_ACCOUNTS } from '@neodb/domain';

// T-P2-605a — 서버가 남기는 이력 act(attach_final · biz_unassigned)가 단계 승인자 판정(daIds · bizIds)과 전이표에 끼어들지 않는다.
// 이력 문구는 domain apprActLabel 그대로 쓴다 — 문구를 바꾸면 이 시험이 함께 깨진다.
const h = (step: DocHistoryEntry['step'], act: Parameters<typeof apprActLabel>[1], whoId: string, forId?: string): DocHistoryEntry => ({
  step, act: apprActLabel(step, act), whoId, ...(forId ? { forId } : {}),
});
const doc = (hist: DocHistoryEntry[], o: Partial<ApprovalDoc> = {}): ApprovalDoc => ({
  id: 'M1', type: 'model', step: 'final', req: 'tmulti', area: 'e_hr', sysAt: { code: 'ERP' }, line: ['da', 'biz', 'final'], hist, ...o,
});

describe('서버 이력 act와 단계 승인자(daIds · bizIds)', () => {
  it('[F-438][R-02] 자기 승인 + attach_final 행 — daIds = 승인자 한 명(같은 who의 단계 추가 행은 승인으로 세지 않음)', () => {
    // attach_final 행이 다른 사람(예: 시스템 · 잘못 기록된 대리)이어도 마지막 DA ‘승인’으로 잡히면 안 된다
    const d = doc([h('da', 'approve', 'tmulti'), h('da', 'attach_final', 'tmulti', 'tda')]);
    expect(daIds(d)).toEqual(['tmulti']);
    expect(bizIds(d)).toEqual([]);
  });

  it('[F-438][R-02] attach_final만 있고 DA 승인이 없으면 daIds는 비어 있다', () => {
    expect(daIds(doc([h('da', 'attach_final', 'tmulti')]))).toEqual([]);
  });

  it('[FB-7] biz_unassigned 행은 업무 검토 승인으로 세지 않는다 · DA 승인자 그대로', () => {
    const d = doc([h('da', 'approve', 'tda'), h('biz', 'biz_unassigned', 'tda')], { req: 'tmod', step: 'biz' });
    expect(bizIds(d)).toEqual([]);
    expect(daIds(d)).toEqual(['tda']);
    const d2 = doc([h('da', 'approve', 'tda'), h('biz', 'biz_unassigned', 'tda'), h('biz', 'approve', 'tbiz')], { req: 'tmod' });
    expect(bizIds(d2)).toEqual(['tbiz']);
    expect(daIds(d2)).toEqual(['tda']);
  });
});

describe('서버 이력 act는 요청 행위가 아니다', () => {
  const ctx: RulesCtx = { ...matrixCtx(TEST_ACCOUNTS.map((a) => actorOf(a))), org: { finalDict: true, finalModel: {} } };
  const tda = actorOf(TEST_ACCOUNTS.find((a) => a.id === 'tda')!);
  const flow: ApprFlowDoc = { id: 'M1', type: 'model', step: 'da', req: 'tmod', area: 'e_hr', sysAt: { code: 'ERP' }, line: ['da', 'final'], hist: [], rev: 1 };

  it('[F-438][FB-7] 전이표에 attach_final · biz_unassigned 행이 없다', () => {
    for (const a of APPR_SYS_ACTS) expect(APPR_TRANSITIONS.some((t) => (t.act as string) === a), a).toBe(false);
  });

  it('[F-438][FB-7] 요청 act로 들어오면 NOT_ALLOWED(전이 없음)', () => {
    for (const a of APPR_SYS_ACTS) {
      const r = apprTransition(ctx, flow, { act: a, rev: 1 } as unknown as ApprActInput, tda);
      expect(r.ok ? 'ok' : r.reason, a).toBe('NOT_ALLOWED');
    }
  });
});
