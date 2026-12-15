import { describe, expect, it } from 'vitest';
import { APPR_DENY_ERROR, TEST_ACCOUNTS, type Actor, type OrgPolicy } from '@neodb/domain';
import { APPR_TRANSITIONS, actorOf, apprTransition, approversFor, lineFor, matrixCtx, selfApprovalHasFinal, type ApprFlowDoc, type RulesCtx } from '@neodb/rules';

// T-P2-201 결재 전이표(설계 §13.4 · §5.2 · 02-flows §4.1) — 데이터 · 순수 함수만. 실행(API · 트랜잭션)은 202 · 203.
const base = TEST_ACCOUNTS.map((a) => actorOf(a));
/** 겸임 계정 — 신청자 · 1단계 승인자인 기관 담당자(최종 독립성) 사례 */
const tdo: Actor = { id: 'tdo', name: 'DA+기관 담당자', roles: ['da', 'owner'], systems: ['ERP'], status: 'active', kind: 'in' };
const tmo: Actor = { id: 'tmo', name: '모델러+기관 담당자', roles: ['modeler', 'owner'], systems: ['ERP'], status: 'active', kind: 'in' };
const users = [...base, tdo, tmo];
const ctxOf = (org: Partial<OrgPolicy> = {}, us: Actor[] = users): RulesCtx => ({ ...matrixCtx(us), org: { finalDict: true, finalModel: {}, ...org } });
const ctx = ctxOf();
const U = (id: string, us: Actor[] = users): Actor => {
  const u = us.find((x) => x.id === id);
  if (!u) throw new Error(id);
  return u;
};
const dictDoc = (o: Partial<ApprFlowDoc> = {}): ApprFlowDoc => ({
  id: 'D1', type: 'dict', step: 'da', req: 'tmod', line: ['da', 'final'], hist: [], rev: 3,
  items: [{ key: 'i1', status: 'pending' }, { key: 'i2', status: 'pending' }], ...o,
});
const modelDoc = (o: Partial<ApprFlowDoc> = {}): ApprFlowDoc => ({
  id: 'M1', type: 'model', step: 'da', req: 'tmod', area: 'e_hr', sysAt: { code: 'ERP' }, line: ['da', 'final'], hist: [], rev: 7, ...o,
});
const daDone = [{ step: 'da' as const, act: 'DA 승인', whoId: 'tda' }];
const deny = (r: ReturnType<typeof apprTransition>) => (r.ok ? 'ok' : r.reason);

describe('결재 전이 — 거부(먼저)', () => {
  it('[ARCH-13.4] rev가 다르면 STALE_REVISION(409 CONFLICT_STALE_REVISION) — 경합은 문서 rev 비교', () => {
    const r = apprTransition(ctx, dictDoc(), { act: 'approve', rev: 2 }, U('tda'));
    expect(deny(r)).toBe('STALE_REVISION');
    expect(APPR_DENY_ERROR.STALE_REVISION).toBe('CONFLICT_STALE_REVISION');
  });

  it('[ARCH-13.4] 끝난 문서(done · rejected · withdrawn)는 어떤 행위도 FINISHED(409 CONFLICT_STATE)', () => {
    for (const step of ['done', 'rejected', 'withdrawn'] as const) {
      for (const act of ['approve', 'reject', 'reject_items', 'withdraw', 'recheck_fail'] as const) {
        const who = act === 'withdraw' ? U('tmod') : U('tda');
        expect(deny(apprTransition(ctx, dictDoc({ step }), { act, rev: 3, why: '사유', items: ['i1'] }, who)), `${step} ${act}`).toBe('FINISHED');
      }
    }
    expect(APPR_DENY_ERROR.FINISHED).toBe('CONFLICT_STATE');
  });

  it('[ARCH-13.4] 요청이 본 단계와 지금 단계가 다르면 STEP_MISMATCH(409 CONFLICT_STATE)', () => {
    expect(deny(apprTransition(ctx, dictDoc({ step: 'final', hist: daDone }), { act: 'approve', rev: 3, step: 'da' }, U('town')))).toBe('STEP_MISMATCH');
    expect(APPR_DENY_ERROR.STEP_MISMATCH).toBe('CONFLICT_STATE');
  });

  it('[ARCH-13.4] 전이표에 없는 조합은 NOT_ALLOWED — 모델 문서 항목별 반려', () => {
    expect(deny(apprTransition(ctx, modelDoc(), { act: 'reject_items', rev: 7, why: '사유', items: ['x'] }, U('tda')))).toBe('NOT_ALLOWED');
  });

  it('[ARCH-13.4][MD-01] 결재선 밖 · 임시 비밀번호 · 중지 · 담당 밖 DA는 NOT_ACTOR(403 FORBIDDEN)', () => {
    for (const id of ['tmod', 'tmodin', 'town', 'tadm', 'taud', 'tview', 'tdatmp', 'tstop', 'tbiz']) {
      expect(deny(apprTransition(ctx, dictDoc(), { act: 'approve', rev: 3 }, U(id))), id).toBe('NOT_ACTOR');
    }
    // 모델 문서는 담당 시스템만 — tda2(RQMS)는 ERP 모델 1단계를 못 한다
    expect(deny(apprTransition(ctx, modelDoc(), { act: 'approve', rev: 7 }, U('tda2')))).toBe('NOT_ACTOR');
    expect(APPR_DENY_ERROR.NOT_ACTOR).toBe('FORBIDDEN');
  });

  it('[ARCH-13.4] 자기 승인 꺼짐 — 신청자 겸 DA(tmulti)는 자기 문서 1단계를 못 한다(NOT_ACTOR), 켜짐이면 할 수 있다', () => {
    const d = dictDoc({ req: 'tmulti' });
    expect(deny(apprTransition(ctxOf({ selfAppr: false }), d, { act: 'approve', rev: 3, why: '자기 승인 사유' }, U('tmulti')))).toBe('NOT_ACTOR');
    expect(deny(apprTransition(ctxOf({ selfAppr: true }), d, { act: 'approve', rev: 3, why: '자기 승인 사유' }, U('tmulti')))).toBe('ok');
    expect(deny(apprTransition(ctx, d, { act: 'approve', rev: 3, why: '자기 승인 사유' }, U('tmulti')))).toBe('ok'); // 없으면 허용
  });

  it('[ARCH-13.4] 최종 독립성 — 신청자인 기관 담당자 · 1단계 승인자인 기관 담당자는 최종 승인 · 반려를 못 한다', () => {
    const byReq = modelDoc({ req: 'tmo', step: 'final', hist: daDone });
    const byDa = modelDoc({ step: 'final', hist: [{ step: 'da', act: 'DA 승인', whoId: 'tdo' }] });
    for (const act of ['approve', 'reject'] as const) {
      expect(deny(apprTransition(ctx, byReq, { act, rev: 7, why: '사유' }, U('tmo'))), act).toBe('NOT_ACTOR');
      expect(deny(apprTransition(ctx, byDa, { act, rev: 7, why: '사유' }, U('tdo'))), act).toBe('NOT_ACTOR');
      expect(deny(apprTransition(ctx, byDa, { act, rev: 7, why: '사유' }, U('town'))), act).toBe('ok');
    }
  });

  it('[ARCH-13.4] 회수는 신청자만 — 남(DA · 기관 담당자)의 회수는 NOT_REQUESTER(403 FORBIDDEN)', () => {
    for (const id of ['tda', 'town', 'tadm']) expect(deny(apprTransition(ctx, dictDoc(), { act: 'withdraw', rev: 3 }, U(id))), id).toBe('NOT_REQUESTER');
    // 신청자라도 중지 · 기한 만료된 계정은 회수하지 못한다
    for (const id of ['tstop', 'texp']) expect(deny(apprTransition(ctx, dictDoc({ req: id }), { act: 'withdraw', rev: 3 }, U(id))), id).toBe('NOT_REQUESTER');
    expect(APPR_DENY_ERROR.NOT_REQUESTER).toBe('FORBIDDEN');
  });

  it('[ARCH-13.4][MD-01] 반려 · 항목별 반려는 사유 필수(앞뒤 공백 제외 1 ~ 1,000자) — 없으면 REASON_REQUIRED(400)', () => {
    for (const why of [undefined, '', '   ', 'x'.repeat(1001)]) {
      expect(deny(apprTransition(ctx, dictDoc(), { act: 'reject', rev: 3, ...(why === undefined ? {} : { why }) }, U('tda'))), String(why?.length)).toBe('REASON_REQUIRED');
      expect(deny(apprTransition(ctx, dictDoc(), { act: 'reject_items', rev: 3, items: ['i1'], ...(why === undefined ? {} : { why }) }, U('tda')))).toBe('REASON_REQUIRED');
    }
    expect(deny(apprTransition(ctx, dictDoc(), { act: 'reject', rev: 3, why: 'x'.repeat(1000) }, U('tda')))).toBe('ok');
    expect(APPR_DENY_ERROR.REASON_REQUIRED).toBe('VALIDATION_REQUIRED_INPUT');
  });

  it('[ARCH-13.4] 항목별 반려 — 항목 없음 ITEMS_REQUIRED · 문서에 없거나 이미 반려된 항목 ITEMS_UNKNOWN', () => {
    expect(deny(apprTransition(ctx, dictDoc(), { act: 'reject_items', rev: 3, why: '사유', items: [] }, U('tda')))).toBe('ITEMS_REQUIRED');
    expect(deny(apprTransition(ctx, dictDoc(), { act: 'reject_items', rev: 3, why: '사유' }, U('tda')))).toBe('ITEMS_REQUIRED');
    expect(deny(apprTransition(ctx, dictDoc(), { act: 'reject_items', rev: 3, why: '사유', items: ['zz'] }, U('tda')))).toBe('ITEMS_UNKNOWN');
    const d = dictDoc({ items: [{ key: 'i1', status: 'rejected' }, { key: 'i2', status: 'pending' }] });
    expect(deny(apprTransition(ctx, d, { act: 'reject_items', rev: 3, why: '사유', items: ['i1'] }, U('tda')))).toBe('ITEMS_UNKNOWN');
  });

  it('[ARCH-13.4] 판정 순서 — rev 어긋남이 끝난 문서 · 권한보다 먼저(다시 읽으라는 답)', () => {
    expect(deny(apprTransition(ctx, dictDoc({ step: 'done' }), { act: 'approve', rev: 1 }, U('tview')))).toBe('STALE_REVISION');
    expect(deny(apprTransition(ctx, dictDoc({ step: 'done' }), { act: 'approve', rev: 3 }, U('tview')))).toBe('FINISHED');
  });
});

describe('자기 승인 · 회수 — 독립 최종 승인자 · 사유 (수정 1: TP2201-01 · 02)', () => {
  /** 목업 approvals.html 902줄 자기 승인 판정을 그대로 옮긴 것(대조용) — DA 승인 이력을 넣은 뒤 업무 검토 · 최종 승인자 조합 */
  function mockSelfOk(c: RulesCtx, d: ApprFlowDoc, me: Actor): boolean {
    const h1 = [...(d.hist ?? []), { step: 'da' as const, act: 'DA 승인', whoId: me.id }];
    const L1 = (d.line ?? ['da']).includes('final') ? (d.line ?? ['da', 'final']) : [...(d.line ?? ['da']), 'final' as const];
    const bzs = (d.line ?? []).includes('biz') ? approversFor(c, { ...d, line: L1, step: 'biz', hist: h1 }, 'biz').filter((u) => u.id !== me.id) : [null];
    return bzs.some((b) =>
      approversFor(c, { ...d, line: L1, hist: [...h1, ...(b ? [{ step: 'biz' as const, act: '업무 검토 승인', whoId: b.id }] : [])] }, 'final').some((u) => u.id !== me.id && (!b || u.id !== b.id)),
    );
  }
  const noOwner = users.filter((u) => !u.roles.includes('owner'));
  const why = '자기 승인 사유';

  it('[ARCH-13.4] 신청자가 아닌 최종 승인자가 없으면 자기 승인 거부(NOT_ACTOR · 403 FORBIDDEN) — 최종 단계가 이미 있어도 · 없어도 (29 R-02)', () => {
    for (const line of [['da', 'final'], ['da']] as const) {
      const d = dictDoc({ req: 'tmulti', line: [...line] });
      const c = ctxOf({ finalDict: line.length === 2 }, noOwner);
      expect(deny(apprTransition(c, d, { act: 'approve', rev: 3, why }, U('tmulti', noOwner))), line.join()).toBe('NOT_ACTOR');
      expect(selfApprovalHasFinal(c, d, U('tmulti', noOwner))).toBe(false);
    }
    // 유일한 기관 담당자가 신청자 자신(DA + 기관 담당자) — 자기 승인할 수 없다
    const onlyTdo = [...noOwner, tdo];
    expect(deny(apprTransition(ctxOf({}, onlyTdo), dictDoc({ req: 'tdo' }), { act: 'approve', rev: 3, why }, U('tdo', onlyTdo)))).toBe('NOT_ACTOR');
    // 다른 기관 담당자가 있으면 된다
    expect(deny(apprTransition(ctx, dictDoc({ req: 'tdo' }), { act: 'approve', rev: 3, why }, U('tdo')))).toBe('ok');
    // 남의 문서를 승인하는 DA는 이 검사와 상관없다(최종 승인자가 없어도 결재선대로)
    expect(deny(apprTransition(ctxOf({}, noOwner), dictDoc(), { act: 'approve', rev: 3 }, U('tda', noOwner)))).toBe('ok');
  });

  it('[ARCH-13.4] 모델 자기 승인 — 업무 검토자 · 최종 승인자가 서로 다른 사람으로 끝까지 가야 한다(F7-07), 업무 검토자가 유일한 최종 승인자면 거부', () => {
    const tbo: Actor = { id: 'tbo', name: '업무+기관 담당자', roles: ['biz', 'owner'], systems: ['ERP'], areas: ['e_hr'], status: 'active', kind: 'in' };
    const only = [...noOwner.filter((u) => u.id !== 'tbiz'), tbo];
    const c = ctxOf({}, only);
    const line = lineFor(c, 'model', 'e_hr');
    expect(line).toEqual(['da', 'biz', 'final']);
    expect(deny(apprTransition(c, modelDoc({ req: 'tmulti', line }), { act: 'approve', rev: 7, why }, U('tmulti', only)))).toBe('NOT_ACTOR');
    const ok = [...only, U('town')];
    expect(deny(apprTransition(ctxOf({}, ok), modelDoc({ req: 'tmulti', line }), { act: 'approve', rev: 7, why }, U('tmulti', ok)))).toBe('ok');
  });

  it('[ARCH-13.4] 목업 판정(approvals.html 902줄)과 같은 결과 — 사용자 구성 × 문서 × 결재선 전 칸 대조', () => {
    const tbo: Actor = { id: 'tbo', name: '업무+기관 담당자', roles: ['biz', 'owner'], systems: ['ERP'], areas: ['e_hr'], status: 'active', kind: 'in' };
    const sets: Record<string, Actor[]> = {
      all: users,
      noOwner,
      onlyTdo: [...noOwner, tdo],
      onlyTown2: [...noOwner, U('town2')],
      bizOwnerOnly: [...noOwner.filter((u) => u.id !== 'tbiz'), tbo],
      bizOwnerPlus: [...noOwner, tbo],
      stoppedOwner: [...noOwner, { ...U('town'), status: 'stopped' }],
    };
    let yes = 0;
    let no = 0;
    for (const [name, us] of Object.entries(sets)) {
      const c = ctxOf({}, us);
      for (const req of ['tmulti', 'tdo'].filter((id) => us.some((u) => u.id === id))) {
        const me = U(req, us);
        const docs = [dictDoc({ req }), dictDoc({ req, line: ['da'] }), modelDoc({ req, line: lineFor(c, 'model', 'e_hr') }), modelDoc({ req, line: ['da'] })];
        for (const d of docs) {
          const want = mockSelfOk(c, d, me);
          if (want) yes++;
          else no++;
          const label = `${name} ${req} ${d.type} ${(d.line ?? []).join('>')}`;
          expect(selfApprovalHasFinal(c, d, me), label).toBe(want);
          expect(deny(apprTransition(c, d, { act: 'approve', rev: d.rev, why }, me)), label).toBe(want ? 'ok' : 'NOT_ACTOR');
        }
      }
    }
    expect(yes).toBeGreaterThan(0);
    expect(no).toBeGreaterThan(0);
  });

  it('[ARCH-13.4][MD-01] 자기 승인 · 회수는 사유 필수(공백만 = 빈 사유) — 없으면 REASON_REQUIRED(400 VALIDATION_REQUIRED_INPUT), 남의 문서 승인은 사유 선택', () => {
    for (const w of [undefined, '', '   ', 'x'.repeat(1001)]) {
      const input = w === undefined ? {} : { why: w };
      expect(deny(apprTransition(ctx, dictDoc({ req: 'tmulti' }), { act: 'approve', rev: 3, ...input }, U('tmulti'))), `self ${w?.length}`).toBe('REASON_REQUIRED');
      expect(deny(apprTransition(ctx, dictDoc(), { act: 'withdraw', rev: 3, ...input }, U('tmod'))), `withdraw ${w?.length}`).toBe('REASON_REQUIRED');
    }
    expect(APPR_DENY_ERROR.REASON_REQUIRED).toBe('VALIDATION_REQUIRED_INPUT');
    expect(deny(apprTransition(ctx, dictDoc({ req: 'tmulti' }), { act: 'approve', rev: 3, why: ' 사유 ' }, U('tmulti')))).toBe('ok');
    expect(deny(apprTransition(ctx, dictDoc(), { act: 'withdraw', rev: 3, why: '잘못 신청' }, U('tmod')))).toBe('ok');
    expect(deny(apprTransition(ctx, dictDoc(), { act: 'approve', rev: 3 }, U('tda')))).toBe('ok');
    // 판정 순서 — 행위자 확인이 사유보다 먼저(남의 회수는 사유가 없어도 NOT_REQUESTER)
    expect(deny(apprTransition(ctx, dictDoc(), { act: 'withdraw', rev: 3 }, U('tda')))).toBe('NOT_REQUESTER');
    expect(deny(apprTransition(ctxOf({ selfAppr: false }), dictDoc({ req: 'tmulti' }), { act: 'approve', rev: 3 }, U('tmulti')))).toBe('NOT_ACTOR');
    // 이력에는 앞뒤 공백을 뺀 사유
    expect(apprTransition(ctx, dictDoc(), { act: 'withdraw', rev: 3, why: ' 잘못 신청 ' }, U('tmod'))).toMatchObject({ ok: true, hist: { why: '잘못 신청' } });
  });
});

describe('결재 전이 — 허용', () => {
  it('[ARCH-13.4][MD-41] 사전 · 최종 승인 있음 — DA 승인 → final(알림), 최종 승인 → done(반영 · 예약 해제 · 알림)', () => {
    const r = apprTransition(ctx, dictDoc(), { act: 'approve', rev: 3 }, U('tda'));
    expect(r).toMatchObject({ ok: true, from: 'da', to: 'final', rev: 4, effects: ['notify'], self: false, forId: null, hist: { step: 'da', act: 'DA 승인', whoId: 'tda' } });
    const f = apprTransition(ctx, dictDoc({ step: 'final', hist: daDone }), { act: 'approve', rev: 3 }, U('town'));
    expect(f).toMatchObject({ ok: true, from: 'final', to: 'done', effects: ['dict.apply', 'reservations.release', 'notify'], hist: { act: '기관 담당자 승인' } }); // F-1465 — 목업 STEP_ROLE.final
  });

  it('[ARCH-13.4][MD-41] 사전 · 최종 승인 없음(finalDict false) — DA 승인 → done(반영)', () => {
    const c = ctxOf({ finalDict: false });
    const line = lineFor(c, 'dict');
    expect(line).toEqual(['da']);
    const r = apprTransition(c, dictDoc({ line }), { act: 'approve', rev: 3 }, U('tda'));
    expect(r).toMatchObject({ ok: true, to: 'done', line: ['da'], effects: ['dict.apply', 'reservations.release', 'notify'] });
  });

  it('[ARCH-13.4] 자기 승인 — 최종 승인 없는 결재선이면 최종 단계를 자동 부착(line.attach_final), 있으면 그대로 final', () => {
    const c = ctxOf({ finalDict: false, selfAppr: true });
    const r = apprTransition(c, dictDoc({ req: 'tmulti', line: ['da'] }), { act: 'approve', rev: 3, why: '자기 승인 사유' }, U('tmulti'));
    expect(r).toMatchObject({ ok: true, to: 'final', line: ['da', 'final'], self: true, effects: ['line.attach_final', 'notify'] });
    const r2 = apprTransition(ctx, dictDoc({ req: 'tmulti' }), { act: 'approve', rev: 3, why: '자기 승인 사유' }, U('tmulti'));
    expect(r2).toMatchObject({ ok: true, to: 'final', line: ['da', 'final'], self: true, effects: ['notify'] });
  });

  it('[ARCH-13.4] 모델 — 업무 담당자가 할당된 영역은 da → biz → final → done, 마지막 승인은 model.confirm · 버전 confirmed', () => {
    const line = lineFor(ctx, 'model', 'e_hr');
    expect(line).toEqual(['da', 'biz', 'final']);
    const a = apprTransition(ctx, modelDoc({ line }), { act: 'approve', rev: 7 }, U('tda'));
    expect(a).toMatchObject({ ok: true, to: 'biz', effects: ['notify'] });
    const b = apprTransition(ctx, modelDoc({ line, step: 'biz', hist: daDone }), { act: 'approve', rev: 7 }, U('tbiz'));
    expect(b).toMatchObject({ ok: true, to: 'final', hist: { act: '업무 담당자 승인' } }); // domain apprActLabel(F-1509 · D-159 ⑭ — 목업 STEP_ROLE.biz)
    const f = apprTransition(ctx, modelDoc({ line, step: 'final', hist: [...daDone, { step: 'biz', act: '업무 검토 승인', whoId: 'tbiz' }] }), { act: 'approve', rev: 7 }, U('town'));
    expect(f).toMatchObject({ ok: true, to: 'done', effects: ['model.confirm', 'notify'], modelVersion: 'confirmed' });
  });

  it('[ARCH-13.4] 모델 — 시스템 최종 승인 꺼짐(finalModel[ERP] false · 업무 검토 없음)이면 DA 승인 → done', () => {
    const us = users.filter((u) => u.id !== 'tbiz');
    const c = ctxOf({ finalModel: { ERP: false } }, us);
    const line = lineFor(c, 'model', 'e_hr');
    expect(line).toEqual(['da']);
    expect(apprTransition(c, modelDoc({ line }), { act: 'approve', rev: 7 }, U('tda', us))).toMatchObject({ ok: true, to: 'done', effects: ['model.confirm', 'notify'] });
  });

  it('[ARCH-13.4] 반려 — 사전은 예약 해제, 모델은 버전 edit 복귀(versionTransition과 같은 결과) · 어느 단계든', () => {
    expect(apprTransition(ctx, dictDoc(), { act: 'reject', rev: 3, why: '중복' }, U('tda'))).toMatchObject({
      ok: true, to: 'rejected', rev: 4, effects: ['reservations.release', 'notify'], hist: { act: '반려', why: '중복' },
    });
    expect(apprTransition(ctx, modelDoc({ step: 'final', hist: daDone }), { act: 'reject', rev: 7, why: '보완' }, U('town'))).toMatchObject({
      ok: true, to: 'rejected', effects: ['model.version_edit', 'notify'], modelVersion: 'edit', hist: { act: '반려' },
    });
  });

  it('[ARCH-13.4] 회수 — 진행 중 어느 단계든 신청자만, 모델은 버전 edit 복귀', () => {
    for (const step of ['da', 'final'] as const) {
      expect(apprTransition(ctx, dictDoc({ step, hist: step === 'final' ? daDone : [] }), { act: 'withdraw', rev: 3, why: '회수 사유' }, U('tmod'))).toMatchObject({
        ok: true, to: 'withdrawn', effects: ['reservations.release', 'notify'], hist: { act: '회수', whoId: 'tmod' },
      });
    }
    const line = lineFor(ctx, 'model', 'e_hr');
    expect(apprTransition(ctx, modelDoc({ line, step: 'biz', hist: daDone }), { act: 'withdraw', rev: 7, why: '회수 사유' }, U('tmod'))).toMatchObject({
      ok: true, to: 'withdrawn', effects: ['model.version_edit', 'notify'], modelVersion: 'edit',
    });
  });

  it('[ARCH-13.4][MD-14] 항목별 반려 — 그 항목 예약만 해제 · 의존 항목 재검사 · 문서는 같은 단계, 남은 항목이 없으면 문서 반려', () => {
    const r = apprTransition(ctx, dictDoc(), { act: 'reject_items', rev: 3, why: '약어 중복', items: ['i1'] }, U('tda'));
    expect(r).toMatchObject({ ok: true, to: 'da', rev: 4, rejectedItems: ['i1'], effects: ['reservations.release_items', 'dict.recheck_dependents', 'notify'], hist: { act: '항목 반려', items: ['i1'] } });
    const all = apprTransition(ctx, dictDoc(), { act: 'reject_items', rev: 3, why: '전부', items: ['i1', 'i2'] }, U('tda'));
    expect(all).toMatchObject({ ok: true, to: 'rejected', rejectedItems: ['i1', 'i2'], effects: ['reservations.release', 'notify'] });
  });

  it('[ARCH-13.4] 재검사 실패 — 반영 없이 이력만(같은 단계 · rev 그대로 · 부수 효과 없음)', () => {
    const r = apprTransition(ctx, dictDoc({ step: 'final', hist: daDone }), { act: 'recheck_fail', rev: 3, why: '단어가 폐기됨' }, U('town'));
    expect(r).toMatchObject({ ok: true, from: 'final', to: 'final', rev: 3, effects: [], hist: { act: '재검사 실패. 승인 취소' } }); // [BH-approvals-115] 목업 approvals.html 898줄 글자
  });

  it('[ARCH-13.4] 위임 — 대리인이 처리하면 forId = 원 담당자', () => {
    const delegUsers = users.map((u) => (u.id === 'tda' ? { ...u, deleg: { to: 'tda2', from: '2026-11-01', until: '2026-12-31' } } : u));
    const c = ctxOf({}, delegUsers);
    const r = apprTransition(c, modelDoc(), { act: 'approve', rev: 7 }, U('tda2', delegUsers));
    expect(r).toMatchObject({ ok: true, to: 'final', forId: 'tda', hist: { whoId: 'tda2', forId: 'tda' } });
  });
});

describe('전이표 데이터', () => {
  it('[ARCH-13.4] 문서 유형 × 단계 × 행위 → 다음 · 행위자 · 필수 사유 · 실패 결과 · 부수 효과(전체)', () => {
    const rows = APPR_TRANSITIONS.map((t) => `${t.type}:${t.step}:${t.act} ${t.actor} → ${t.next}${t.why ? ' 사유' : ''}${t.selfWhy ? ' 자기 승인 사유' : ''} 실패=${t.failure} [${t.effects.join(',')}]${t.lastEffects ? ` 마지막[${t.lastEffects.join(',')}]` : ''}`);
    expect(rows).toEqual([
      'dict:da:approve line → next 자기 승인 사유 실패=recheck_fail [notify] 마지막[dict.apply,reservations.release,notify]',
      'dict:da:reject line → rejected 사유 실패=deny [reservations.release,notify]',
      'dict:da:reject_items line → same 사유 실패=deny [reservations.release_items,dict.recheck_dependents,notify]',
      'dict:da:withdraw requester → withdrawn 사유 실패=deny [reservations.release,notify]',
      'dict:da:recheck_fail line → same 실패=deny []',
      'dict:final:approve line → next 자기 승인 사유 실패=recheck_fail [notify] 마지막[dict.apply,reservations.release,notify]',
      'dict:final:reject line → rejected 사유 실패=deny [reservations.release,notify]',
      'dict:final:reject_items line → same 사유 실패=deny [reservations.release_items,dict.recheck_dependents,notify]',
      'dict:final:withdraw requester → withdrawn 사유 실패=deny [reservations.release,notify]',
      'dict:final:recheck_fail line → same 실패=deny []',
      'model:da:approve line → next 자기 승인 사유 실패=recheck_fail [notify] 마지막[model.confirm,notify]',
      'model:da:reject line → rejected 사유 실패=deny [model.version_edit,notify]',
      'model:da:withdraw requester → withdrawn 사유 실패=deny [model.version_edit,notify]',
      'model:da:recheck_fail line → same 실패=deny []',
      'model:biz:approve line → next 자기 승인 사유 실패=recheck_fail [notify] 마지막[model.confirm,notify]',
      'model:biz:reject line → rejected 사유 실패=deny [model.version_edit,notify]',
      'model:biz:withdraw requester → withdrawn 사유 실패=deny [model.version_edit,notify]',
      'model:biz:recheck_fail line → same 실패=deny []',
      'model:final:approve line → next 자기 승인 사유 실패=recheck_fail [notify] 마지막[model.confirm,notify]',
      'model:final:reject line → rejected 사유 실패=deny [model.version_edit,notify]',
      'model:final:withdraw requester → withdrawn 사유 실패=deny [model.version_edit,notify]',
      'model:final:recheck_fail line → same 실패=deny []',
    ]);
  });
});
