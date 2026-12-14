import { describe, expect, it } from 'vitest';
import { APPR_HIDDEN_ERROR, DEFAULT_APPROVAL_POLICY, TEST_ACCOUNTS, type Actor, type ApprovalDoc, type LineStep, type OrgPolicy, type Step } from '@neodb/domain';
import { actorOf, canUserSeeDoc, docMatchesVisibility, docVisibility, matrixCtx, orgPolicyOf, type RulesCtx } from '@neodb/rules';

// T-P2-201 열람 판정 계약(설계 §13.2 · §5.2) — 목록 · 상세 · 검색 · 알림이 같은 답을 내도록 SQL로 내릴 수 있는 범위(docVisibility)가
// 문서 하나 판정(canUserSeeDoc)과 모든 시험 계정 × 문서 사례에서 같아야 한다. collab 구독 끊기(areaView)는 602.
const base = TEST_ACCOUNTS.map((a) => actorOf(a));
const ctxOf = (org: Partial<OrgPolicy> = {}, us: readonly Actor[] = base): RulesCtx => ({ ...matrixCtx(us), org: { finalDict: true, finalModel: {}, ...org } });

const STEPS_DICT: Step[] = ['da', 'final', 'done', 'rejected', 'withdrawn'];
const STEPS_MODEL: Step[] = ['da', 'biz', 'final', 'done', 'rejected', 'withdrawn'];
type H = NonNullable<ApprovalDoc['hist']>;
const HISTS: H[] = [
  [],
  [{ step: 'da', act: 'DA 승인', whoId: 'tda' }],
  [{ step: 'da', act: 'DA 승인', whoId: 'tda2', forId: 'tda' }],
  [{ step: 'da', act: 'DA 승인', whoId: 'tmulti', self: true }],
  [{ step: 'da', act: 'DA 승인', whoId: 'tda' }, { step: 'biz', act: '업무 검토 승인', whoId: 'tbiz' }],
  [{ step: 'final', act: '최종 반려', whoId: 'town' }],
];

/** 문서 사례 — 유형 × 단계 × 신청자 × 이력 × 참조 × 결재선 × 영역(시스템) */
function docs(): ApprovalDoc[] {
  const out: ApprovalDoc[] = [];
  let n = 0;
  for (const step of STEPS_DICT) for (const req of ['tmod', 'tmulti', 'tbiz', 'tda']) for (const hist of HISTS) for (const cc of [[], ['tview', 'taud']]) for (const line of [['da', 'final'], ['da']] as LineStep[][]) {
    out.push({ id: `D${n++}`, type: 'dict', step, req, hist, cc, line });
  }
  for (const step of STEPS_MODEL) for (const req of ['tmod', 'tmodin', 'tmulti']) for (const hist of HISTS) for (const cc of [[], ['tview']]) for (const line of [['da', 'final'], ['da', 'biz', 'final'], ['da']] as LineStep[][]) for (const area of ['e_hr', 'rq']) {
    out.push({ id: `M${n++}`, type: 'model', step, req, hist, cc, line, area, sysAt: { code: area === 'e_hr' ? 'ERP' : 'RQMS' } });
  }
  // 스냅샷 시스템이 없는 옛 모델 문서(영역 → 시스템으로 판정) · 시스템을 모르는 문서
  out.push({ id: 'MX1', type: 'model', step: 'done', req: 'tmod', area: 'e_hr' });
  out.push({ id: 'MX2', type: 'model', step: 'da', req: 'tmod', area: 'zz' });
  out.push({ id: 'MX3', type: 'model', step: 'done', req: 'tmod', area: 'zz', cc: ['taud'] });
  return out;
}

function compare(ctx: RulesCtx, label: string) {
  const all = docs();
  const bad: string[] = [];
  for (const u of ctx.users) {
    const v = docVisibility(ctx, u);
    for (const d of all) {
      const want = canUserSeeDoc(ctx, u, d);
      const got = docMatchesVisibility(v, d, ctx.systemOfArea);
      if (want !== got) bad.push(`${label} ${u.id} ${d.id}(${d.type} ${d.step} req=${d.req} line=${d.line?.join('>')}) want=${want}`);
    }
  }
  return { bad: bad.slice(0, 10), total: all.length * ctx.users.length };
}

describe('열람 범위 — docVisibility ↔ canUserSeeDoc', () => {
  it('[ARCH-13.2] 기본 정책 — 시험 계정 전체 × 문서 사례에서 같은 답', () => {
    const r = compare(ctxOf(), '기본');
    expect(r.total).toBeGreaterThan(20000);
    expect(r.bad).toEqual([]);
  });

  it('[ARCH-13.2] 자기 승인 꺼짐 · 사전 최종 승인 꺼짐 · 시스템 최종 승인 꺼짐에서도 같은 답', () => {
    expect(compare(ctxOf({ selfAppr: false }), '자기승인꺼짐').bad).toEqual([]);
    expect(compare(ctxOf({ finalDict: false, finalModel: { ERP: false } }), '최종꺼짐').bad).toEqual([]);
  });

  it('[ARCH-13.2] 위임 — 대리인(같은 결재 역할)은 원 담당자가 처리할 수 있는 결재 중 문서를 본다(자기 승인 꺼짐 포함)', () => {
    const deleg = base.map((u) =>
      u.id === 'tda' ? { ...u, deleg: { to: 'tda2', from: '2026-11-01', until: '2026-12-31' } }
        : u.id === 'town' ? { ...u, deleg: { to: 'town2', from: '2026-11-01', until: '2026-12-31' } }
          : u.id === 'tmulti' ? { ...u, deleg: { to: 'tda', from: '2026-11-01', until: '2026-12-31' } } : u);
    // 업무 담당자 위임 — 같은 영역을 할당받은 다른 업무 담당자
    const biz2: Actor = { id: 'tbiz2', name: '업무2', roles: ['biz'], systems: ['ERP'], areas: ['e_hr'], status: 'active', kind: 'in' };
    const us = [...deleg.map((u) => (u.id === 'tbiz' ? { ...u, deleg: { to: 'tbiz2', from: '2026-11-01', until: '2026-12-31' } } : u)), biz2];
    expect(compare(ctxOf({}, us), '위임').bad).toEqual([]);
    expect(compare(ctxOf({ selfAppr: false }, us), '위임+자기승인꺼짐').bad).toEqual([]);
    // 대리인 tda2(RQMS 담당)는 위임 기간에 ERP 모델 결재 중 문서를 본다
    const ctx = ctxOf({}, us);
    const d: ApprovalDoc = { id: 'X', type: 'model', step: 'da', req: 'tmod', area: 'e_hr', sysAt: { code: 'ERP' }, line: ['da', 'final'], hist: [] };
    expect(docMatchesVisibility(docVisibility(ctx, us.find((u) => u.id === 'tda2')!), d, ctx.systemOfArea)).toBe(true);
    expect(docMatchesVisibility(docVisibility(ctxOf(), base.find((u) => u.id === 'tda2')!), d, ctx.systemOfArea)).toBe(false);
  });

  it('[ARCH-13.2] 위임 중 대리인의 조회 범위가 원 담당자 담당을 못 덮게 줄면 목록 · 상세 모두 대리 문서를 뺀다(TP4201-R01 · D-144 ②)', () => {
    // tda(ERP 담당) → tda2 위임. tda2 조회 범위를 담당 시스템(RQMS)으로 줄인다 — delegAgentFits 거짓
    const narrowed = base.map((u) =>
      u.id === 'tda' ? { ...u, deleg: { to: 'tda2', from: '2026-11-01', until: '2026-12-31' } }
        : u.id === 'tda2' ? { ...u, viewScope: 'sys' as const, systems: ['RQMS'] } : u);
    const ctx = ctxOf({}, narrowed);
    const agent = narrowed.find((u) => u.id === 'tda2')!;
    const d: ApprovalDoc = { id: 'X', type: 'model', step: 'da', req: 'tmod', area: 'e_hr', sysAt: { code: 'ERP' }, line: ['da', 'final'], hist: [] };
    expect(canUserSeeDoc(ctx, agent, d)).toBe(false);
    expect(docMatchesVisibility(docVisibility(ctx, agent), d, ctx.systemOfArea)).toBe(false);
    expect(compare(ctx, '대리범위축소').bad).toEqual([]);
    expect(compare(ctxOf({ selfAppr: false }, narrowed), '대리범위축소+자기승인꺼짐').bad).toEqual([]);
  });

  it('[ARCH-13.2] 결재 중 문서 = 신청자 · 결재선만 — 감리 · 조회만 · 관리자 · 참조자는 못 보고, 끝나면 조회 범위대로 본다', () => {
    const ctx = ctxOf();
    const seen = (id: string, d: ApprovalDoc) => docMatchesVisibility(docVisibility(ctx, base.find((u) => u.id === id)!), d, ctx.systemOfArea);
    const rev: ApprovalDoc = { id: 'R', type: 'model', step: 'final', req: 'tmod', area: 'e_hr', sysAt: { code: 'ERP' }, line: ['da', 'final'], cc: ['tview'], hist: [{ step: 'da', act: 'DA 승인', whoId: 'tda' }] };
    expect(['tmod', 'tda', 'town', 'town2', 'tmulti'].every((id) => seen(id, rev))).toBe(true);
    expect(['taud', 'tview', 'tadm', 'tmodin', 'tda2', 'tstop', 'texp'].some((id) => seen(id, rev))).toBe(false);
    const done = { ...rev, step: 'done' as const };
    expect(['taud', 'tview', 'tda2'].every((id) => seen(id, done))).toBe(true); // 감리 = 담당 시스템 · 참조자 · DA는 기관 범위
    expect(seen('tadm', done)).toBe(false);
    expect(seen('taud', { ...done, area: 'rq', sysAt: { code: 'RQMS' } })).toBe(false); // 감리는 담당 밖 시스템을 못 본다
  });

  it('[ARCH-13.2] 중지 · 기한 만료 계정은 아무 문서도 못 본다(kind none) · 숨긴 문서의 응답은 문서 종류마다 404 NOT_FOUND 하나', () => {
    const ctx = ctxOf();
    for (const id of ['tstop', 'texp']) expect(docVisibility(ctx, base.find((u) => u.id === id)!)).toEqual({ kind: 'none' });
    expect(docVisibility(ctx, undefined)).toEqual({ kind: 'none' });
    expect(APPR_HIDDEN_ERROR).toEqual({ dict: 'NOT_FOUND', model: 'NOT_FOUND' });
  });
});

describe('결재 정책 → RulesCtx.org(MD-41)', () => {
  it('[MD-41] 기관 정책(사전 최종 승인 · 자기 승인) + 시스템별 모델 최종 승인(catalog.systems.final_model) → OrgPolicy — 꺼진 시스템만 false로', () => {
    const org = orgPolicyOf({ ver: 3, finalDict: false, selfAppr: false }, [{ code: 'ERP', finalModel: false }, { code: 'RQMS', finalModel: true }]);
    expect(org).toEqual({ finalDict: false, selfAppr: false, finalModel: { ERP: false } });
    expect(orgPolicyOf(undefined, [])).toEqual({ finalDict: true, selfAppr: true, finalModel: {} });
    expect(DEFAULT_APPROVAL_POLICY).toEqual({ ver: 0, finalDict: true, selfAppr: true });
  });
});
