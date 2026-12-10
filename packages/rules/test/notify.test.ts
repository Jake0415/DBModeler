import { describe, expect, it } from 'vitest';
import { TEST_ACCOUNTS, type Actor, type OrgPolicy } from '@neodb/domain';
import { actorOf, apprNotices, canSeeNotifyTarget, finishNotices, jobNotices, matrixCtx, restoreAllNotices, workDoneNotices, type NotifyApprDoc, type NotifyApprEvent, type RulesCtx } from '@neodb/rules';

// T-P3-701 알림 받는 사람 규칙 — 결재선 · 작업 완료 참조 · 전체 되돌리기 · 일괄 처리. 열람 권한이 없는 사람에게는 보내지 않는다(설계 §13.2).
const base = TEST_ACCOUNTS.map((a) => actorOf(a));
const ctxOf = (us: readonly Actor[] = base, org: Partial<OrgPolicy> = {}): RulesCtx => ({ ...matrixCtx(us), org: { finalDict: true, finalModel: {}, ...org } });
const ctx = ctxOf();
const u = (id: string) => base.find((x) => x.id === id)!;
const model = (o: Partial<NotifyApprDoc> = {}): NotifyApprDoc => ({ id: 'REQ-1', type: 'model', step: 'da', req: 'tmod', line: ['da', 'biz', 'final'], area: 'e_hr', sysAt: { code: 'ERP' }, title: '인사 v2', modelVer: 2, hist: [], cc: [], ...o });
const dict = (o: Partial<NotifyApprDoc> = {}): NotifyApprDoc => ({ id: 'REQ-2', type: 'dict', step: 'da', req: 'tmod', line: ['da', 'final'], title: '단어 3건', hist: [], cc: [], ...o });
const ev = (o: Partial<NotifyApprEvent>): NotifyApprEvent => ({ act: 'submit', from: null, to: 'da', actor: { id: 'tmod', name: '시험 모델러(외주)' }, reqName: '시험 모델러(외주)', ...o });
const DA = { id: 'tda', name: '시험 DA' };
const daHist = [{ step: 'da' as const, act: 'DA 승인', whoId: 'tda' }];
const by = (ns: ReturnType<typeof apprNotices>, kind: string) => ns.filter((n) => n.kind === kind);

describe('결재선 알림', () => {
  it('[MD-27] 신청 — 지금 차례(담당 시스템 DA)에게만. 담당 밖 DA · 임시 비밀번호 DA · 신청자 · 기관 담당자에게는 없다', () => {
    const ns = apprNotices(ctx, model(), ev({}));
    expect(ns).toHaveLength(1);
    expect(ns[0]).toMatchObject({ kind: 'appr', title: 'REQ-1 모델 확정 — DA 승인 차례', target: { t: 'doc' } });
    expect(ns[0]!.to).toEqual(['tda', 'tmulti']);
    expect(apprNotices(ctx, dict(), ev({}))[0]!.to).toEqual(['tda', 'tda2', 'tmulti']); // 사전 신청은 기관 전체 DA
    // 자기 승인 자격이 있는 신청자도 자기 신청 알림은 받지 않는다(목업 app.js 229줄)
    expect(apprNotices(ctx, dict({ req: 'tmulti' }), ev({ actor: { id: 'tmulti', name: '겸임' } }))[0]!.to).toEqual(['tda', 'tda2']);
  });

  it('[MD-27] 승인 → 다음 차례에게 ‘차례’, 신청자에게 ‘결과’ — 업무 검토 · 최종', () => {
    const b = apprNotices(ctx, model({ step: 'biz', hist: daHist }), ev({ act: 'approve', from: 'da', to: 'biz', actor: DA }));
    expect(by(b, 'appr')).toMatchObject([{ to: ['tbiz'], title: 'REQ-1. 업무 검토 차례' }]);
    expect(by(b, 'res')).toMatchObject([{ to: ['tmod'], title: 'REQ-1 DA 승인됨. 업무 검토 대기' }]);
    const f = apprNotices(ctx, model({ step: 'final', line: ['da', 'final'], hist: daHist }), ev({ act: 'approve', from: 'da', to: 'final', actor: DA }));
    expect(by(f, 'appr')).toMatchObject([{ to: ['town', 'town2'], title: 'REQ-1. 최종 승인 차례' }]);
    expect(by(f, 'res')[0]!.to).toEqual(['tmod']);
  });

  it('[MD-27] 늦게 전달돼 문서가 이미 다음 단계로 갔으면 ‘차례’ 알림은 만들지 않는다(결과 알림은 남는다)', () => {
    const ns = apprNotices(ctx, model({ step: 'rejected', hist: daHist }), ev({ act: 'approve', from: 'da', to: 'biz', actor: DA }));
    expect(ns.map((n) => n.kind)).toEqual(['res']);
    expect(apprNotices(ctx, model({ step: 'withdrawn' }), ev({}))).toEqual([]);
  });

  it('[MD-27] 반려 · 항목 반려 · 의견은 신청자에게, 자기가 한 처리는 자기에게 알리지 않는다', () => {
    expect(apprNotices(ctx, dict({ step: 'rejected' }), ev({ act: 'reject', from: 'da', to: 'rejected', actor: DA, why: '중복' }))).toMatchObject([{ to: ['tmod'], kind: 'res', title: 'REQ-2 반려됨. 보완 필요', body: '중복' }]);
    expect(apprNotices(ctx, dict(), ev({ act: 'reject_items', from: 'da', to: 'da', actor: DA, items: [{ name: '고객', why: '중복' }] }))).toMatchObject([{ to: ['tmod'], title: 'REQ-2 항목 1건이 반려되어 바구니로 돌아갔습니다' }]);
    expect(apprNotices(ctx, dict(), ev({ act: 'comment', from: 'da', to: 'da', actor: DA, text: '확인' }))).toMatchObject([{ to: ['tmod'], title: 'REQ-2에 의견이 달렸습니다' }]);
    expect(apprNotices(ctx, dict(), ev({ act: 'comment', from: 'da', to: 'da', actor: { id: 'tmod', name: 'x' }, text: '확인' }))).toEqual([]);
    expect(apprNotices(ctx, dict({ step: 'withdrawn' }), ev({ act: 'withdraw', from: 'da', to: 'withdrawn' }))).toEqual([]);
    expect(apprNotices(ctx, dict(), ev({ act: 'recheck_fail', from: 'da', to: 'da', actor: DA }))).toEqual([]);
  });

  it('[MD-27] 실행 취소 — 돌아간 단계의 다른 결재자에게 차례, 신청자에게 결과', () => {
    const ns = apprNotices(ctx, dict(), ev({ act: 'undo', from: 'rejected', to: 'da', actor: DA }));
    expect(by(ns, 'appr')[0]!.to).toEqual(['tda2', 'tmulti']);
    expect(by(ns, 'res')).toMatchObject([{ to: ['tmod'], title: 'REQ-2 실행 취소. DA 승인 대기' }]);
  });

  it('[MD-27] 끝난 문서 — 참조자는 끝난 뒤에만(결재 중에는 열람할 수 없다), 사전 반영으로 쓰던 항목이 바뀌면 모델러 전원에게 공지 하나', () => {
    expect(by(apprNotices(ctx, dict({ cc: ['tview'] }), ev({})), 'cc')).toEqual([]);
    const ns = apprNotices(ctx, dict({ step: 'done', cc: ['tview', 'tmod'], hist: daHist }), ev({ act: 'approve', from: 'final', to: 'done', actor: { id: 'town', name: '기관' }, applied: 3, rejected: 0, changed: ['고객', '주문'] }));
    expect(by(ns, 'cc')).toMatchObject([{ to: ['tview'], title: '참조: REQ-2 단어 3건', body: '시험 모델러(외주) 신청 · 완료', href: '/approvals?box=cc&doc=REQ-2' }]); // 신청자는 결과로 이미 받는다
    expect(by(ns, 'res')[0]!.title).toBe('REQ-2 반영됨 — 반영 3');
    expect(by(ns, 'sys')).toMatchObject([{ title: 'REQ-2 사전 반영. 사용 중인 항목 2건 변경', body: '고객, 주문 · 사용하는 모델은 [표준 맞추기]에서 다시 판정', href: '/standardize', target: { t: 'org' } }]);
    expect(by(ns, 'sys')[0]!.to).toEqual(['tmod', 'tmodin', 'tmulti']); // 중지 · 기한 만료 모델러 제외
    expect(by(apprNotices(ctx, dict({ step: 'done' }), ev({ act: 'approve', from: 'final', to: 'done', actor: DA, applied: 1 })), 'sys')).toEqual([]);
  });
});

describe('작업 완료 참조 · 전체 되돌리기 · 일괄 처리', () => {
  const area = { areaId: 'e_hr', areaName: '인사관리', live: { systemCode: 'ERP' }, owner: 'tmodin', ver: 2, byName: '시험 모델러(외주)' };
  it('[BH-model-531] 이 영역 DA 결재 후보 + 영역 담당 — 본인 · 담당 밖 DA · 중지된 담당은 제외', () => {
    expect(workDoneNotices(ctx, { ...area, by: 'tmod' })).toMatchObject([{ to: ['tda', 'tmodin', 'tmulti'], kind: 'cc', title: '인사관리 v2 작업 완료 — 확정 신청 전', target: { t: 'area', areaId: 'e_hr', live: { systemCode: 'ERP' } } }]);
    expect(workDoneNotices(ctx, { ...area, owner: 'tstop', by: 'tmod' })[0]!.to).toEqual(['tda', 'tmulti']);
    expect(workDoneNotices(ctx, { ...area, owner: 'tmod', by: 'tmod' })[0]!.to).not.toContain('tmod');
  });

  it('[BH-model-531] 담당이 그 시스템을 볼 수 없는 외주면 보내지 않는다(열람 권한)', () => {
    const out: Actor = { ...u('tmod'), id: 'tout', systems: ['RQMS'] };
    expect(workDoneNotices(ctxOf([...base, out]), { ...area, owner: 'tout', by: 'tmod' })[0]!.to).not.toContain('tout');
  });

  it('[BH-model-522] 접속 중인 공동 편집자 가운데 편집 권한이 있는 사람에게만 — 접속하지 않은 모델러 · 조회만 하는 접속자 · 중지 · 기한 만료 · 본인 제외(TP3701-02)', () => {
    const all = base.map((x) => x.id);
    expect(restoreAllNotices(ctx, { ...area, editors: ['tmodin', 'tmodin', 'tmod', 'tview', 'tda', 'tstop', 'texp', 'nobody'], by: 'tmod', label: '어제', applied: 7 })).toMatchObject([{ to: ['tmodin'] }]);
    expect(restoreAllNotices(ctx, { ...area, editors: [], by: 'tmod', label: '어제', applied: 7 })).toEqual([]);
    expect(restoreAllNotices(ctx, { ...area, editors: all, by: 'tmod', label: '어제', applied: 7 })).toMatchObject([{ to: ['tbiz', 'tmodin', 'tmulti'], kind: 'rev', title: '인사관리 v2 — 작업본 전체 되돌리기' }]);
    const rq: Actor = { ...u('tmodin'), id: 'trq', systems: ['RQMS'] };
    expect(restoreAllNotices(ctxOf([...base, rq]), { ...area, editors: [...all, 'trq'], by: 'tmod', label: '어제', applied: 7 })[0]!.to).not.toContain('trq');
    expect(restoreAllNotices(ctxOf([u('tmod')]), { ...area, editors: all, by: 'tmod', label: '어제', applied: 7 })).toEqual([]);
  });

  it('[MD-27] 일괄 처리 완료는 올린 사람에게만 — 중지된 계정이면 없음', () => {
    const j = { job: 'dict_batch' as const, id: 'x', ok: true, name: 'a.xlsx' };
    expect(jobNotices(ctx, { ...j, by: 'tmod' })).toMatchObject([{ to: ['tmod'], kind: 'job', target: { t: 'own' } }]);
    expect(jobNotices(ctx, { ...j, by: 'tstop' })).toEqual([]);
  });
});

describe('열람 판정 · 설정', () => {
  it('[ARCH-13.2] 보낼 때도 볼 때도 같은 판정 — 결재 중 문서는 결재선 · 신청자만, 영역은 조회 범위 안만', () => {
    const d = model();
    const doc = { t: 'doc' as const, doc: d };
    for (const [id, ok] of [['tmod', true], ['tda', true], ['tbiz', true], ['tda2', false], ['tview', false], ['taud', false], ['tmodin', false]] as const) expect(canSeeNotifyTarget(ctx, u(id), doc), id).toBe(ok);
    const area = { t: 'area' as const, areaId: 'e_hr', live: { systemCode: 'RQMS' } };
    expect(canSeeNotifyTarget(ctx, u('tmodin'), area)).toBe(true); // 내부 — 기관 전체
    expect(canSeeNotifyTarget(ctx, u('tmod'), area)).toBe(false); // 외주 — 담당 시스템만
    for (const t of [{ t: 'own' as const }, { t: 'org' as const }, doc, area]) for (const x of ['tstop', 'texp']) expect(canSeeNotifyTarget(ctx, u(x), t), `${x} ${t.t}`).toBe(false);
    expect(canSeeNotifyTarget(ctx, undefined, { t: 'org' })).toBe(false);
    expect(canSeeNotifyTarget(ctx, u('tmod'), { t: 'doc', doc: null })).toBe(false); // 문서를 찾지 못함
  });

  it('[ARCH-13.2] 지워진 영역 — 받는 사람도 보는 사람도 없다, 시스템을 옮긴 영역은 지금 시스템으로 판정한다(TP3701-01)', () => {
    const gone = { t: 'area' as const, areaId: 'e_hr', live: null };
    for (const x of base) expect(canSeeNotifyTarget(ctx, x, gone), x.id).toBe(false);
    const a = { areaId: 'e_hr', areaName: '인사관리', live: null, ver: 2, by: 'tmod', byName: 'x' };
    expect(workDoneNotices(ctx, { ...a, owner: 'tmodin' })).toEqual([]);
    expect(restoreAllNotices(ctx, { ...a, editors: ['tmodin', 'tmulti'], label: '어제', applied: 1 })).toEqual([]);
    expect(finishNotices(ctx, [{ to: ['tmodin', 'tda'], kind: 'cc', title: 't', body: '', href: '/x', target: gone }], 'k', new Map())).toEqual([]);
    // ERP → RQMS로 옮긴 영역: ERP 담당 외주는 더 볼 수 없고, RQMS 담당 DA가 받는다
    const moved = { ...a, live: { systemCode: 'RQMS' } };
    expect(canSeeNotifyTarget(ctx, u('tmod'), { t: 'area', areaId: 'e_hr', live: moved.live })).toBe(false);
    expect(workDoneNotices(ctx, { ...moved, owner: 'tmod', by: 'tmodin' })[0]!.to).toEqual(['tda2']);
  });

  it('[ARCH-13.2] 마무리 — 볼 수 없는 사람 · 앱 알림을 끈 사람을 빼고 사람마다 한 줄, 중복 막기 키를 붙인다', () => {
    const n = { to: ['tview', 'tda', 'tda', 'tmulti', 'nobody'], kind: 'cc' as const, title: 't', body: 'b', href: '/x', target: { t: 'doc' as const, doc: model() } };
    const rows = finishNotices(ctx, [n], 'k:1', new Map([['tmulti', { appOff: ['cc' as const], mailOff: [] }]]));
    expect(rows).toEqual([{ userId: 'tda', kind: 'cc', eventKey: 'k:1#cc', title: 't', body: 'b', href: '/x', targetKind: 'doc', docId: 'REQ-1', areaId: null, systemCode: 'ERP' }]);
    const must = finishNotices(ctx, [{ ...n, kind: 'appr' as const }], 'k:1', new Map([['tmulti', { appOff: ['appr' as never], mailOff: [] }]]));
    expect(must.map((r) => r.userId)).toEqual(['tda', 'tmulti']);
    expect(finishNotices(ctx, [{ ...n, to: ['tmod'], target: { t: 'area', areaId: 'e_hr', live: { systemCode: 'ERP' } } }], 'k', new Map())[0]).toMatchObject({ targetKind: 'area', docId: null, areaId: 'e_hr', systemCode: 'ERP' });
  });
});
