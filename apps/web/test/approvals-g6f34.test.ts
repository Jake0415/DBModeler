// @vitest-environment jsdom
// T-P2-G6F34 결재함 — G6 1회차 Playwright 실패(approvals-g6b10 · MS-approvals-4): 계약에 이미 있는 칸을 화면이 쓰지 않던 것.
//   목록 건수(ApprovalSummary.n — 목업 approvals.html 272줄 d.n) · 빈 대기함 갈래(ApprovalPage.handledAny — 273줄)
//   · 조회 재검사(ApprovalDetail.recheck — 서버가 문서 단위로 다시 돌린 값, D-072: 검사 API 권한을 넓히지 않는다)
//   · 영향 탭(ApprovalDetail.impact — 목업 481 ~ 510줄 impactOf · impact)
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, waitFor } from '@testing-library/react';
import type { ApprovalImpactItem } from '@neodb/api-client';
import { renderApp } from './render';
import { DECIDE, doc, fakeAppr, item, type FakeDoc } from './apprServer';
import { meOf } from './fixtures';
import { emptyView } from '../src/pages/approvals/apprRules';
import { modelRecheckFails, recheckResult } from '../src/pages/approvals/checkPort';
import { impactTotals, moreNames } from '../src/pages/approvals/impact';

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  localStorage.clear();
});

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s);
const open = async (path: string, who: string, docs: FakeDoc[], handledAny?: boolean) => {
  const f = fakeAppr(meOf(who), docs);
  if (handledAny !== undefined) f.handledAny = handledAny;
  renderApp(path, f.responder, '2026-12-07');
  await waitFor(() => expect($('#boxes')?.children.length).toBeGreaterThan(0));
  return f;
};
// 반려 표시 재검사 요청 수(approvalsRecheck — F-828에서 /dictionary/check를 대신함)
const checkCalls = (f: { sent: Array<{ url: string }> }) => f.sent.filter((s) => s.url.endsWith('/recheck')).length;

const W1 = item({ key: 'k1', name: '고객', abbr: 'CUST', after: { name: '고객', abbr: 'CUST' } });
const T1 = item({ key: 'k2', name: '고객명', abbr: 'CUST_NM', kind: 'term', seq: 2, after: { name: '고객명', abbr: 'CUST_NM', dom: '명V100' } });
const imp = (o: Partial<ApprovalImpactItem> & { key: string }): ApprovalImpactItem => ({ deps: [], isNew: false, use: 0, warn: [], ...o });

describe('순수 함수', () => {
  it('[BH-approvals-027] 대기함이 비었고 처리 이력이 있으면 ‘처리할 결재를 모두 마쳤습니다’ + 내 신청 보기(필터가 있으면 필터 문구가 먼저)', () => {
    expect(emptyView('queue', 0, false, true)).toEqual({ kind: 'done', head: '처리할 결재를 모두 마쳤습니다', rest: '', clear: false, mine: true });
    expect(emptyView('queue', 0, false, false)).toEqual({ kind: 'done', head: '지금 처리할 결재가 없습니다', rest: '새 신청이 들어오면 알림으로 알려 드립니다.', clear: false });
    expect(emptyView('queue', 0, true, true)).toEqual({ kind: 'none', head: '필터에 맞는 대기 문서가 없습니다', rest: '', clear: true });
    expect(emptyView('mine', 0, false, true)).toEqual({ kind: 'none', head: '필터에 맞는 문서가 없습니다', rest: '', clear: false });
  });
  it('[BH-approvals-046] 사전 조회 재검사(recheck) → 검사 결과 꼴(판 · 막음 여부 · 항목별 문제)', () => {
    const r = recheckResult({ rulesVer: 5, items: [{ key: 'k1', problems: [] }, { key: 'k2', problems: [{ f: 'abbr', lvl: 'block', msg: '약어 겹침' }] }] });
    expect(r).toEqual({ policyVer: 5, blocking: true, results: [{ key: 'k1', problems: [] }, { key: 'k2', problems: [{ f: 'abbr', lvl: 'block', msg: '약어 겹침' }] }] });
    expect(recheckResult({ rulesVer: 2, items: [{ key: 'k1', problems: [{ f: 'name', lvl: 'warn', msg: '비슷함' }] }] }).blocking).toBe(false);
  });
  it('[BH-approvals-047] 모델 조회 재검사 → 막음 수(없으면 null — 요약 줄 검사 칸을 그리지 않음)', () => {
    const groups = { name: { block: 0, warn: 0 }, std: { block: 0, warn: 0 }, struct: { block: 0, warn: 0 }, sync: { block: 0, warn: 0 } };
    expect(modelRecheckFails(doc({ id: 'M', type: 'model', recheck: { rulesVer: 3, model: { block: 0, warn: 2, groups } } }))).toBe(0);
    expect(modelRecheckFails(doc({ id: 'M', type: 'model', recheck: { rulesVer: 3, model: { block: 4, warn: 0, groups } } }))).toBe(4);
    expect(modelRecheckFails(doc({ id: 'M', type: 'model' }))).toBeNull();
    expect(modelRecheckFails(doc({ id: 'D', recheck: { rulesVer: 3, items: [] } }))).toBeNull();
  });
  it('[BH-approvals-087] 영향 합계(모델 컬럼 · 기대는 항목 · 주의 행 수) · 이름 6개 넘으면 ‘외 n건’', () => {
    expect(impactTotals([imp({ key: 'a', use: 2, deps: ['x'] }), imp({ key: 'b', use: 1, warn: ['w1', 'w2'] }), imp({ key: 'c', deps: ['y', 'z'] })])).toEqual({ use: 3, deps: 3, warn: 1 });
    expect(moreNames(['a', 'b'])).toBe('a, b');
    expect(moreNames(['1', '2', '3', '4', '5', '6', '7', '8'])).toBe('1, 2, 3, 4, 5, 6 외 2건');
  });
});

describe('결재함 화면', () => {
  it('[BH-approvals-023] 목록 ‘건수’ 열 = 요약 n(없으면 —)', async () => {
    await open('/approvals?box=mine', 'tmod', [
      { doc: doc({ id: 'REQ-2026-0001', n: 3 }), boxes: ['mine'] },
      { doc: doc({ id: 'REQ-2026-0002' }), boxes: ['mine'] },
    ]);
    await waitFor(() => expect($('#rows tr[data-id="REQ-2026-0001"]')).not.toBeNull());
    expect($('#rows tr[data-id="REQ-2026-0001"] td:nth-child(7)')?.textContent).toBe('3');
    expect($('#rows tr[data-id="REQ-2026-0002"] td:nth-child(7)')?.textContent).toBe('—');
    // 신청일 = 목업 d.date 형식 MM/DD HH:mm(app.js 191줄 ‘11/17 15:02’)
    expect($('#rows tr[data-id="REQ-2026-0001"] td:nth-child(8)')?.textContent).toMatch(/^12\/05 \d\d:00$/);
  });
  it('[BH-approvals-027] handledAny면 빈 대기함 ‘처리할 결재를 모두 마쳤습니다’ + [내 신청 보기] → 내 신청 상자', async () => {
    await open('/approvals', 'town', [], true);
    await waitFor(() => expect($('#rows tr.er')?.textContent).toContain('처리할 결재를 모두 마쳤습니다'));
    const a = $<HTMLAnchorElement>('#rows tr.er a')!;
    expect(a.textContent).toBe('내 신청 보기');
    fireEvent.click(a);
    await waitFor(() => expect($('#boxes [aria-pressed="true"]')?.textContent).toContain('내 신청'));
  });
  it('[BH-approvals-028] handledAny가 false면 ‘지금 처리할 결재가 없습니다’', async () => {
    await open('/approvals', 'town2', [], false);
    await waitFor(() => expect($('#rows tr.er')?.textContent).toContain('지금 처리할 결재가 없습니다'));
    expect($('#rows tr.er a')).toBeNull();
  });
  it('[BH-approvals-046] 문서에 조회 재검사가 있으면 검사 API를 부르지 않고 그 결과로 ‘검사 통과’(권한 없는 열람자 403 없음 — MS-approvals-4)', async () => {
    const d = doc({ id: 'REQ-2026-0016', step: 'final', myTurn: true, actions: { ...DECIDE }, items: [W1, T1], recheck: { rulesVer: 4, items: [{ key: 'k1', problems: [] }, { key: 'k2', problems: [] }] } });
    const f = await open('/approvals?sel=REQ-2026-0016', 'town', [{ doc: d, boxes: ['queue'] }]);
    await waitFor(() => expect($('.sumline')?.textContent).toContain('검사 통과'));
    expect(checkCalls(f)).toBe(0);
  });
  it('[BH-approvals-046] 조회 재검사에 막는 문제가 있으면 ‘검사 실패 1건’', async () => {
    const d = doc({ id: 'REQ-2026-0017', myTurn: true, actions: { ...DECIDE }, items: [W1, T1], recheck: { rulesVer: 4, items: [{ key: 'k1', problems: [] }, { key: 'k2', problems: [{ f: 'abbr', lvl: 'block', msg: '약어 겹침' }] }] } });
    const f = await open('/approvals?sel=REQ-2026-0017', 'tda', [{ doc: d, boxes: ['queue'] }]);
    await waitFor(() => expect($('.sumline')?.textContent).toContain('검사 실패 1건'));
    expect(checkCalls(f)).toBe(0);
  });
  it('[BH-approvals-053][BH-approvals-087] 항목 있는 사전 문서 — ‘영향’ 탭: 합계 줄 · 신규 0곳 · 사용처 n곳 · 기대는 용어 · 주의', async () => {
    const d = doc({
      id: 'REQ-2026-0018',
      myTurn: true,
      actions: { ...DECIDE },
      items: [W1, T1],
      recheck: { rulesVer: 4, items: [] },
      impact: [imp({ key: 'k1', isNew: true, deps: ['고객명 (이 신청)'] }), imp({ key: 'k2', use: 2, warn: ['이름·약어·규격이 바뀜 — 사용처 다시 판정 필요'] })],
    });
    await open('/approvals?sel=REQ-2026-0018', 'tda', [{ doc: d, boxes: ['queue'] }]);
    await waitFor(() => expect($('#pn-doc [data-tab="impact"]')).not.toBeNull());
    const tabs = [...document.querySelectorAll('#pn-doc [role="tab"]')].map((x) => x.textContent?.replace(/\s+/g, ' ').trim());
    expect(tabs).toEqual(['항목 2', '검사 결과', '영향', '처리 이력 1']);
    fireEvent.click($('#pn-doc [data-tab="impact"]')!);
    const pane = $('#pn-doc [role="tabpanel"]')!;
    expect([...pane.querySelectorAll('.mline > span')].map((x) => x.textContent)).toEqual(['2모델 컬럼', '1기대는 항목', '1주의']);
    const rows = [...pane.querySelectorAll('[role="listitem"]')].map((x) => x.textContent ?? '');
    expect(rows[0]).toContain('단어 추가');
    expect(rows[0]).toContain('신규 — 사용하는 모델 컬럼 0곳');
    expect(rows[0]).toContain('이 단어를 쓰는 용어 1건 — 고객명 (이 신청)');
    expect(rows[1]).toContain('사용하는 모델 컬럼 2곳');
    expect(rows[1]).toContain('이름·약어·규격이 바뀜 — 사용처 다시 판정 필요');
    expect(rows[1]).not.toContain('이 단어를 쓰는 용어');
  });
  it('[BH-approvals-053] 영향 칸이 없거나 항목이 없는 문서는 영향 탭이 없다', async () => {
    const d = doc({ id: 'REQ-2026-0019', items: [W1], recheck: { rulesVer: 4, items: [] } });
    await open('/approvals?sel=REQ-2026-0019', 'tda', [{ doc: d, boxes: ['all'] }]);
    await waitFor(() => expect($('#pn-doc [data-tab="items"]')).not.toBeNull());
    expect($('#pn-doc [data-tab="impact"]')).toBeNull();
  });
});

describe('[TPG6F34-02][TPG6F34-06] 반려 표시 · 권한과 사전 검사', () => {
  const checkOk = (results: Array<{ key: string; problems: Array<{ f: string; lvl: string; msg: string }> }>) => ({ status: 200, body: { rulesVer: 4, items: results } });
  const pass = { rulesVer: 4, items: [{ key: 'k1', problems: [] }, { key: 'k2', problems: [] }] };
  const mark = async (key: string) => {
    fireEvent.click($(`[data-rej="${key}"]`)!);
    fireEvent.change($('#rej-in')!, { target: { value: '사유' } });
    fireEvent.keyDown($('#rej-in')!, { key: 'Enter' });
    await waitFor(() => expect($(`[data-unrej="${key}"]`)).not.toBeNull());
  };
  it('[BH-approvals-085] 신규 단어에 반려 표시 — 서버 재검사(반려 전 통과)를 버리고 반려 표시를 반영한 묶음으로 다시 검사한다', async () => {
    const d = doc({ id: 'REQ-2026-0021', myTurn: true, actions: { ...DECIDE }, items: [W1, T1], recheck: pass });
    const f = fakeAppr(meOf('tda'), [{ doc: d, boxes: ['queue'] }]);
    f.queue.recheck = [checkOk([{ key: 'k2', problems: [{ f: 'name', lvl: 'block', msg: '단어 고객이 사전에 없음' }] }])];
    renderApp('/approvals?sel=REQ-2026-0021', f.responder, '2026-12-07');
    await waitFor(() => expect($('.sumline')?.textContent).toContain('검사 통과'));
    expect(checkCalls(f)).toBe(0);
    await mark('k1');
    await waitFor(() => expect($('.sumline')?.textContent).toContain('검사 실패 1건'));
    const sent = f.sent.filter((s) => s.url.endsWith('/recheck'));
    expect(sent.length).toBe(1);
    expect(sent[0]!.body).toEqual({ exclude: ['k1'] });
  });
  it('[BH-approvals-085] 반려 표시 뒤 다시 검사를 못 받으면 옛 통과 표시를 지운다', async () => {
    const d = doc({ id: 'REQ-2026-0022', myTurn: true, actions: { ...DECIDE }, items: [W1, T1], recheck: pass });
    const f = fakeAppr(meOf('tda'), [{ doc: d, boxes: ['queue'] }]);
    f.queue.recheck = [{ status: 500, body: { code: 'INTERNAL', message: '오류' } }];
    renderApp('/approvals?sel=REQ-2026-0022', f.responder, '2026-12-07');
    await waitFor(() => expect($('.sumline')?.textContent).toContain('검사 통과'));
    await mark('k1');
    await waitFor(() => expect(checkCalls(f)).toBe(1));
    await waitFor(() => expect($('.sumline')?.textContent).not.toMatch(/검사 (통과|실패)/));
  });
  it('[BH-approvals-046] 신청 권한(dict.request)이 없는 열람자 · 재검사 칸 없음 — 서버 재검사(POST /recheck)가 거절되면 표는 ‘검사 제외’, /dictionary/check는 부르지 않는다', async () => {
    const d = doc({ id: 'REQ-2026-0023', step: 'final', myTurn: true, actions: { ...DECIDE }, items: [W1, T1] });
    const f = fakeAppr(meOf('town'), [{ doc: d, boxes: ['queue'] }]);
    f.queue.recheck = [{ status: 403, body: { code: 'FORBIDDEN', message: '권한 없음' } }];
    renderApp('/approvals?sel=REQ-2026-0023', f.responder, '2026-12-07');
    await waitFor(() => expect($('#pn-doc')?.textContent).toContain('확인할 항목 2건'));
    fireEvent.click($('#pn-doc [data-tab="check"]')!);
    await waitFor(() => expect($('#dp-check tbody')?.textContent).toContain('검사 제외'));
    expect($('.sumline')?.textContent).not.toMatch(/검사 (통과|실패)/);
    expect(checkCalls(f)).toBe(1);
    expect(f.sent.some((s) => s.url.includes('/dictionary/check'))).toBe(false);
  });
});
