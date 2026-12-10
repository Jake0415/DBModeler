// @vitest-environment jsdom
// T-P2-G6F05 결재함 — G6 보강 실패 행: 검사 결과 포트(서버 미리 검사) · 요약 줄 · 항목으로 이동 · 카드 · 알림 문구.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderApp } from './render';
import { DECIDE, FORBIDDEN, doc, fakeAppr, hist, item, sentOf, type Canned, type FakeDoc } from './apprServer';
import { meOf } from './fixtures';
import { checkBody, toCheckItem, toItemChecks } from '../src/pages/approvals/checkPort';

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  localStorage.clear();
});

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s);
const panelText = () => $('#pn-doc')?.textContent ?? '';
const prob = (msg: string, lvl: 'block' | 'warn' = 'block') => ({ f: 'name', lvl, msg });
const checkOk = (results: Array<{ key: string; problems: unknown[] }>, policyVer = 3): Canned => ({ status: 200, body: { policyVer, blocking: results.some((r) => (r.problems as Array<{ lvl: string }>).some((p) => p.lvl === 'block')), results } });
const open = async (path: string, who: string, docs: FakeDoc[], checks: Canned[] = [], extra: Record<string, Canned[]> = {}) => {
  const f = fakeAppr(meOf(who), docs);
  f.queue.check = checks;
  Object.assign(f.queue, extra);
  const view = renderApp(path, f.responder, '2026-12-07');
  await waitFor(() => expect($('#boxes')?.children.length).toBeGreaterThan(0));
  return { f, view };
};
const tab = (name: string) => fireEvent.click($(`#pn-doc [data-tab="${name}"]`)!);

const W1 = item({ key: 'k1', name: '고객', abbr: 'CUST', after: { name: '고객', abbr: 'CUST', eng: 'Customer' } });
const W2 = item({ key: 'k2', name: '계좌', abbr: 'ACCT', seq: 2, after: { name: '계좌', abbr: 'ACCT' } });
const T1 = item({ key: 'k3', name: '고객명', abbr: 'CUST_NM', kind: 'term', seq: 3, after: { name: '고객명', abbr: 'CUST_NM', dom: '명V100' } });
const A = doc({ id: 'REQ-2026-0016', title: '고객 단어 신청', myTurn: true, actions: { ...DECIDE }, createdAt: '2026-12-07T01:00:00.000Z', items: [W1, W2, T1] });
const q = (d = A): FakeDoc[] => [{ doc: d, boxes: ['queue'] }];

describe('검사 결과 포트(D-036) — 순수 함수', () => {
  it('[BH-approvals-079] 항목 → 검사 입력: 바뀐 뒤 값(after) · 대상 ID · 용어 도메인(after.dom)', () => {
    expect(toCheckItem(T1)).toEqual({ key: 'k3', kind: 'term', op: 'add', name: '고객명', abbr: 'CUST_NM', dom: '명V100' });
    const chg = item({ key: 'c', name: '고객', abbr: 'CUST', op: 'change', itemId: 'W-1', after: { abbr: ' CST ', eng: 'Cust', description: '설명', synonyms: ['손님'], forbidden: ['거래처'], isFormat: true } });
    expect(toCheckItem(chg)).toEqual({ key: 'c', kind: 'word', op: 'change', id: 'W-1', name: '고객', abbr: 'CST', eng: 'Cust', desc: '설명', syn: ['손님'], forbid: ['거래처'], isFormat: true });
  });
  it('[BH-approvals-079][BH-approvals-085] 요청 본문 — 문서 ID(자기 문서의 결재 중 항목 제외) + 반려 · 반려 표시 항목은 뺀다', () => {
    const d = { ...A, items: [W1, { ...W2, status: 'rejected' as const }, T1] };
    const b = checkBody(d, new Set(['k3']));
    expect(b.docId).toBe('REQ-2026-0016');
    expect(b.items.map((x) => x.key)).toEqual(['k1']);
  });
  it('[BH-approvals-079][BH-approvals-082] 서버 결과 → 항목 순서 그대로 막는 문제 · 경고, 결과가 없으면 null', () => {
    const res = { policyVer: 3, blocking: true, results: [{ key: 'k1', problems: [prob('같은 약어 CUST가 이미 있음'), prob('형식단어 분류 없음', 'warn')] }, { key: 'k3', problems: [] }] };
    expect(toItemChecks(A, new Set(['k2']), res as never)).toEqual([
      { problems: ['같은 약어 CUST가 이미 있음'], warns: ['형식단어 분류 없음'], missing: false },
      { problems: [], warns: [], missing: false },
      { problems: [], warns: [], missing: false },
    ]);
    expect(toItemChecks(A, new Set(), null)).toBeNull();
  });
});

describe('검사 결과 탭 · 요약 줄 — 서버 미리 검사 연결', () => {
  it('[BH-approvals-046][BH-approvals-079][BH-approvals-083] 막는 문제 없음 — 요약 줄 ‘검사 통과’, 표 ‘통과’, ‘승인할 때마다 … 다시 검사합니다.’', async () => {
    const { f } = await open('/approvals', 'tda', q(), [checkOk([{ key: 'k1', problems: [] }, { key: 'k2', problems: [] }, { key: 'k3', problems: [] }])]);
    await waitFor(() => expect($('.sumline')?.textContent).toContain('검사 통과'));
    expect($('.sumline')?.textContent).toContain('확인할 항목 3건');
    const sent = sentOf(f, 'POST', '/api/v1/dictionary/check');
    expect((sent[0]!.body as { docId: string; items: Array<{ key: string }> }).docId).toBe('REQ-2026-0016');
    expect((sent[0]!.body as { items: Array<{ key: string }> }).items.map((x) => x.key)).toEqual(['k1', 'k2', 'k3']);
    tab('check');
    const tds = [...document.querySelectorAll('#dp-check tbody tr')].map((tr) => tr.querySelectorAll('td')[2]!.textContent);
    expect(tds).toEqual(['통과', '통과', '통과']);
    expect($('#dp-check thead')?.textContent).toBe('항목구분현재 사전 기준');
    expect(panelText()).toContain('승인할 때마다(DA·최종) 현재 사전 기준으로 다시 검사합니다.');
    expect(panelText()).not.toContain('준비 중');
  });
  it('[BH-approvals-046][BH-approvals-079][BH-approvals-080][BH-approvals-082][BH-approvals-083] 실패 — 요약 줄 ‘검사 실패 1건’ 버튼 → 검사 결과 탭, ‘1건 + 문제’ · 경고 · 실패 안내, 이름 버튼 → 항목 탭 · 거르기 풀림 · 강조 · [이 항목 반려] 포커스', async () => {
    await open('/approvals', 'tda', q(), [checkOk([{ key: 'k1', problems: [] }, { key: 'k2', problems: [prob('같은 약어 ACCT가 이미 있음'), prob('형식단어 분류 없음', 'warn')] }, { key: 'k3', problems: [] }])]);
    const btn = await screen.findByRole('button', { name: '검사 실패 1건' });
    // 항목 탭에서 거르기로 실패 행을 숨겨 둔다
    fireEvent.change($('#itf-q')!, { target: { value: '고객' } });
    expect($('.it-row[data-key="k2"]')).toBeNull();
    expect($('.it-row[data-key="k1"] .badge.b-danger')).toBeNull();
    fireEvent.click(btn);
    expect($('#dt-check')?.getAttribute('aria-selected')).toBe('true');
    const row = [...document.querySelectorAll('#dp-check tbody tr')][1]!;
    expect(row.querySelectorAll('td')[2]!.textContent).toContain('1건');
    expect(row.querySelectorAll('td')[2]!.textContent).toContain('같은 약어 ACCT가 이미 있음');
    expect(row.querySelector('.u-warning')?.textContent).toMatch(/경고 1 · 형식단어 분류 없음/);
    expect(panelText()).toContain('1건 실패. DA 승인과 최종 승인 모두 이 검사를 다시 하며, 실패가 있으면 승인하지 않고 이력에 남깁니다. 반려해 보완을 요청하세요.');
    fireEvent.click(screen.getByRole('button', { name: '계좌 — 항목 탭에서 보기' }));
    expect($('#dt-items')?.getAttribute('aria-selected')).toBe('true');
    await waitFor(() => expect($('.it-row[data-key="k2"]')?.classList.contains('flash')).toBe(true));
    expect($<HTMLInputElement>('#itf-q')?.value).toBe('');
    expect($('.it-row[data-key="k2"] .badge.b-danger')?.textContent).toBe('검사 실패');
    await waitFor(() => expect(document.activeElement?.getAttribute('data-rej')).toBe('k2'));
  });
  it('[BH-approvals-081] ‘검수 기준: 신청 시점 … · 현재 vN’ + [기준 보기](/rules) — 신청 시점 판 칸이 없으면 ‘기록 없음’, 바뀜 안내 · 비교 링크 없음', async () => {
    await open('/approvals', 'tda', q(), [checkOk([{ key: 'k1', problems: [] }, { key: 'k2', problems: [] }, { key: 'k3', problems: [] }], 4)]);
    await waitFor(() => expect($('.sumline')?.textContent).toContain('검사 통과'));
    tab('check');
    expect($('#dp-check')?.textContent).toContain('검수 기준: 신청 시점 기록 없음 · 현재 v4');
    expect(screen.getByRole('link', { name: '기준 보기' }).getAttribute('href')).toBe('/rules');
    expect(panelText()).not.toContain('신청 뒤 기준이 바뀌어');
    expect(screen.queryByRole('link', { name: '무엇이 바뀌었나' })).toBeNull();
  });
  it('[BH-approvals-085] 반려 표시가 바뀌면 남은 항목만 다시 검사한다 — 모두 표시하면 ‘검사할 항목이 없습니다.’(검사 요청 없음)', async () => {
    const one = doc({ ...A, items: [W1] });
    const { f } = await open('/approvals', 'tda', q(one), [checkOk([{ key: 'k1', problems: [] }])]);
    await waitFor(() => expect($('.sumline')?.textContent).toContain('검사 통과'));
    fireEvent.click($('[data-rej="k1"]')!);
    fireEvent.change($('#rej-in')!, { target: { value: '사유' } });
    fireEvent.keyDown($('#rej-in')!, { key: 'Enter' });
    await waitFor(() => expect($('[data-unrej="k1"]')).not.toBeNull());
    tab('check');
    expect($('#dp-check')?.textContent).toBe('검사할 항목이 없습니다.');
    expect(sentOf(f, 'POST', '/api/v1/dictionary/check').length).toBe(1);
  });
  it('[BH-approvals-046] 검사 권한이 없는 결재자(403) — 요약 줄에 검사 칸을 그리지 않고 표는 ‘검사 제외’ + 이유(‘준비 중’ 문구 없음)', async () => {
    await open('/approvals', 'town', q(), [FORBIDDEN]);
    await waitFor(() => expect(panelText()).toContain('확인할 항목 3건'));
    tab('check');
    await waitFor(() => expect($('#dp-check tbody')?.textContent).toContain('검사 제외 · 검사 결과를 불러오지 못했습니다'));
    expect($('.sumline')?.textContent).not.toMatch(/검사 (통과|실패)/);
    expect(panelText()).not.toContain('준비 중');
  });
});

const toastText = () => [...document.querySelectorAll('#toasts [role]')].map((t) => t.textContent ?? '').join(' | ');

describe('문서 상세 — 항목 카드 · 사유 칸', () => {
  it('[BH-approvals-056] 용어 카드 둘째 줄 — 약어 · 도메인(after.dom) · 영문명', async () => {
    await open('/approvals', 'tda', q());
    await waitFor(() => expect($('.it-row[data-key="k3"]')).not.toBeNull());
    expect($('.it-row[data-key="k3"] .it-l2')?.textContent).toBe('CUST_NM · 명V100');
    expect($('.it-row[data-key="k1"] .it-l2')?.textContent).toBe('CUST · Customer');
  });
  it('[BH-approvals-057] 이전 결재에서 반려된 항목 — 반려 태그 + 사유 + ‘반려자 · 단계’(처리 이력 reject_items 행에서)', async () => {
    const d = doc({
      ...A,
      step: 'final',
      line: { ...A.line, steps: ['da', 'final'] },
      items: [W1, { ...W2, status: 'rejected', rejectWhy: '중복 의심' }],
      history: [hist({ act: 'reject_items', step: 'da', who: 'tda', whoName: '시험 DA', why: '중복 의심', items: ['k2'] }), hist({ act: 'approve', step: 'da' })],
    });
    await open('/approvals', 'town', q(d));
    await waitFor(() => expect($('.it-row[data-key="k2"]')).not.toBeNull());
    const l3 = $('.it-row[data-key="k2"] .it-l3')!;
    expect(l3.querySelector('.badge.b-danger')?.textContent).toBe('반려');
    expect(l3.querySelector('.rej-why')?.textContent).toBe('중복 의심');
    expect(l3.querySelector('.faint')?.textContent).toBe('시험 DA · DA');
    expect($('.it-row[data-key="k1"] .it-l3')).toBeNull();
  });
  it('[BH-approvals-066] 사유 칸에서 Esc · [취소] — 칸이 닫히고 [이 항목 반려]에 포커스', async () => {
    await open('/approvals', 'tda', q());
    await waitFor(() => expect($('[data-rej="k1"]')).not.toBeNull());
    fireEvent.click($('[data-rej="k1"]')!);
    expect(document.activeElement?.id).toBe('rej-in');
    fireEvent.keyDown($('#rej-in')!, { key: 'Escape' });
    expect($('#rej-in')).toBeNull();
    await waitFor(() => expect(document.activeElement?.getAttribute('data-rej')).toBe('k1'));
    fireEvent.click($('[data-rej="k2"]')!);
    fireEvent.click($('[data-rej-no="k2"]')!);
    await waitFor(() => expect(document.activeElement?.getAttribute('data-rej')).toBe('k2'));
  });
  it('[BH-approvals-071] 다른 결재자가 그 단계를 처리한 뒤 들어온 반려 Enter — ‘지금 역할로는 이 문서의 항목을 반려할 수 없습니다’ · 반려 표시 없음', async () => {
    const { f } = await open('/approvals', 'tda', q());
    await waitFor(() => expect($('[data-rej="k1"]')).not.toBeNull());
    fireEvent.click($('[data-rej="k1"]')!);
    fireEvent.change($('#rej-in')!, { target: { value: '늦게 들어온 반려' } });
    // 다른 탭의 결재자가 DA 단계를 승인했다 — 서버 상세는 이미 최종 승인 단계 · 내 버튼 없음
    Object.assign(f.docs[0]!.doc, { step: 'final', rev: 2, myTurn: false, actions: { approve: false, reject: false, rejectItems: false, withdraw: false } });
    fireEvent.keyDown($('#rej-in')!, { key: 'Enter' });
    await waitFor(() => expect(toastText()).toContain('지금 역할로는 이 문서의 항목을 반려할 수 없습니다'));
    expect($('[data-unrej]')).toBeNull();
    expect($('.it-l3')).toBeNull();
    expect(sessionStorage.length).toBe(0);
  });
});

const loc = () => screen.getByTestId('location').textContent ?? '';

describe('목록 · 띠 · 막다른 곳', () => {
  it('[BH-approvals-011] 새 신청 띠 — 1단계를 내가 처리할 수 없으면 ‘1단계 담당 n명에게 알렸습니다.’(stepApprovers), 모르면 인원 없이', async () => {
    const mine = doc({ id: 'REQ-2026-0030', title: '내 신청', req: 'tmod', reqName: '시험 모델러', stepApprovers: 3 });
    await open('/approvals?new=1&doc=REQ-2026-0030', 'tmod', [{ doc: mine, boxes: ['mine'] }]);
    await waitFor(() => expect($('#new-banner')?.textContent).toBe('REQ-2026-0030 신청됨. 내 신청. 1단계 담당 3명에게 알렸습니다.'));
    cleanup();
    await open('/approvals?new=1&doc=REQ-2026-0030', 'tmod', [{ doc: { ...mine, stepApprovers: null }, boxes: ['mine'] }]);
    await waitFor(() => expect($('#new-banner')?.textContent).toBe('REQ-2026-0030 신청됨. 내 신청. 1단계 담당에게 알렸습니다.'));
  });
  it('[BH-approvals-043] 막다른 곳 [내 신청으로] — 상자를 바꾸고 첫 문서를 연다(대기함이 아니어도)', async () => {
    const m1 = doc({ id: 'REQ-2026-0041', title: '내 신청 하나', req: 'tmod', createdAt: '2026-12-01T01:00:00.000Z' });
    const m2 = doc({ id: 'REQ-2026-0042', title: '내 신청 둘', req: 'tmod', createdAt: '2026-12-05T01:00:00.000Z' });
    await open('/approvals?box=cc&doc=REQ-2099-0001', 'tmod', [{ doc: m1, boxes: ['mine'] }, { doc: m2, boxes: ['mine'] }]);
    fireEvent.click(await screen.findByRole('button', { name: '내 신청으로' }));
    await waitFor(() => expect(loc()).toBe('/approvals?sel=REQ-2026-0041'));
    expect($('[data-box="mine"]')?.getAttribute('aria-pressed')).toBe('true');
  });
  it('[BH-approvals-006] 상자 버튼은 대기함만 첫 문서를 자동으로 연다 — 내 신청 버튼은 열지 않는다', async () => {
    const m1 = doc({ id: 'REQ-2026-0041', title: '내 신청 하나', req: 'tda' });
    await open('/approvals', 'tda', [...q(), { doc: m1, boxes: ['mine'] }]);
    await waitFor(() => expect(loc()).toBe('/approvals?sel=REQ-2026-0016'));
    fireEvent.click($('[data-box="mine"]')!);
    await waitFor(() => expect(document.querySelectorAll('#rows tr[data-id]').length).toBe(1));
    expect(loc()).toBe('/approvals?box=mine');
  });
});

/* ---------- 바닥 · 알림 · 연결 용어 신청 ---------- */
import { footView, transitionFailure } from '../src/pages/approvals/apprRules';
import { resultActions, resultText, returnRows } from '../src/pages/approvals/ApprovalsPage';
import { AREA, fakeVersions, modelDoc } from './modelVersionsServer';
import { basketSnapshot } from '../src/pages/dictionary/request/basketStore';

const NONE = { approve: false, reject: false, rejectItems: false, withdraw: false };
const LINK = (docId: string | null, step: string | null, item = '부서.부서코드') => ({ attrId: 'a1', entityId: 'e1', item, docId, step }) as never;
const M1 = modelDoc({ id: 'AP-2026-0031', step: 'final', req: 'tmod', myTurn: true, actions: { ...DECIDE, rejectItems: false }, linkedReqs: [LINK('REQ-2026-0090', 'da')] });
const openModel = async (who: string, d: typeof M1, path = `/approvals?doc=${d.id}`) => {
  const a = fakeAppr(meOf(who), [{ doc: d, boxes: ['queue'] }]);
  const f = fakeVersions(meOf(who), { versions: [], snapshots: [], items: {} }, a.responder);
  renderApp(path, f.responder, '2026-12-08');
  await waitFor(() => expect($('#pn-doc h2')?.textContent).toBeTruthy());
  return { a, f };
};

describe('바닥 — 자기 승인 흐림 · 연결 용어 신청 막음', () => {
  it('[BH-approvals-094] 자기 승인 비허용 — 신청자이자 DA인 사람에게 [자기 승인]을 흐리게(aria-disabled + 이유), 누르면 이유 알림', async () => {
    const mine = doc({ ...A, req: 'tmulti', reqName: '시험 겸임', myTurn: false, actions: { ...NONE, withdraw: true } });
    const v = footView(mine, meOf('tmulti'), '2026-12-07', {});
    expect(v.right).toEqual({ kind: 'selfoff', zone: 'DA로서', reject: null });
    // DA 권한이 없는 신청자(모델러)는 지금처럼 차례 안내
    expect(footView({ ...mine, req: 'tmod' }, meOf('tmod'), '2026-12-07', {}).right).toEqual({ kind: 'text', text: '지금은 DA 차례입니다 · 내 역할로는 조회만 가능' });
    await open('/approvals?box=mine&doc=REQ-2026-0016', 'tmulti', [{ doc: mine, boxes: ['mine'] }]);
    const b = await screen.findByRole('button', { name: '자기 승인' });
    expect(b.getAttribute('aria-disabled')).toBe('true');
    expect(b.getAttribute('title')).toBe('자기 승인이 비허용으로 설정돼 있습니다 — 같은 단계의 다른 결재자가 승인합니다(설정 › 기관 › 자기 승인)');
    fireEvent.click(b);
    await waitFor(() => expect(toastText()).toContain('자기 승인이 비허용으로 설정돼 있습니다'));
    expect($('#mo-self')).toBeNull();
  });
  it('[BH-approvals-108] 자기 승인 허용 · 신청자가 아닌 최종 승인자 없음(approveBlock no_final) — [자기 승인] → 창(사유) → 서버 거부 문구 알림 · 승인 안 됨', async () => {
    // 목업 approvals.html 904: 창에서 [사유 남기고 승인]을 눌러야 판정 — 흐린 ‘비허용’ 버튼이 아니다
    const mine = doc({ ...A, req: 'tmulti', reqName: '시험 겸임', myTurn: false, approveBlock: 'no_final', actions: { ...NONE, withdraw: true } });
    expect(footView(mine, meOf('tmulti'), '2026-12-07', {}).right).toMatchObject({ kind: 'decide', zone: 'DA로서', approve: '자기 승인', self: true, reject: null });
    // 반려 · 항목 반려는 할 수 있는 경우(서버 actions 그대로) — 승인 단추도 함께
    const rj = { ...mine, actions: { ...NONE, reject: true, rejectItems: true, withdraw: true } };
    expect(footView(rj, meOf('tmulti'), '2026-12-07', {}).right).toMatchObject({ kind: 'decide', approve: '자기 승인', self: true, reject: '반려' });
    expect(footView(rj, meOf('tmulti'), '2026-12-07', { k1: '사유' }).right).toMatchObject({ kind: 'decide', reject: '문서 전체 반려', self: true });
    const msg = '자기 승인은 신청자가 아닌 최종 승인자가 있을 때만 할 수 있습니다 — 다른 DA가 승인하거나 기관 담당자를 지정하세요';
    const { f } = await open('/approvals?box=mine&doc=REQ-2026-0016', 'tmulti', [{ doc: mine, boxes: ['mine'] }], [], { approve: [{ status: 403, body: { code: 'FORBIDDEN', message: msg } }] });
    const b = await screen.findByRole('button', { name: '자기 승인' });
    expect(b.getAttribute('aria-disabled')).toBeNull();
    fireEvent.click(b);
    await waitFor(() => expect($('#mo-self')).not.toBeNull());
    fireEvent.change($('#self-why')!, { target: { value: '최종 승인자 없음 자기 승인' } });
    fireEvent.click(within($('#mo-self')!).getByRole('button', { name: '사유 남기고 승인' }));
    await waitFor(() => expect(toastText()).toContain(msg));
    expect(sentOf(f, 'POST', '/api/v1/approvals/REQ-2026-0016/approve')).toHaveLength(1);
  });
  it('[BH-approvals-095] 확정 단계 + 진행 중 연결 용어 신청 — 빨간 글 · [반려] · 흐린 [승인](disabled + 툴팁)', () => {
    const v = footView(M1, meOf('town'), '2026-12-08', {});
    expect(v.right).toEqual({ kind: 'blocked', text: 'REQ-2026-0090 완료 전에는 확정할 수 없습니다', reject: '반려', approve: '승인', tip: '연결 용어 신청이 끝나야 확정할 수 있습니다' });
    // DA 단계(최종 있음)는 확인 표시 뒤 넘길 수 있다 — 막지 않는다
    expect(footView({ ...M1, step: 'da' }, meOf('tda'), '2026-12-08', {}).right.kind).toBe('decide');
    // 끝난 연결 신청은 막지 않는다
    expect(footView({ ...M1, linkedReqs: [LINK('REQ-2026-0090', 'done')] }, meOf('town'), '2026-12-08', {}).right.kind).toBe('decide');
  });
  it('[BH-approvals-095][BH-approvals-113] 화면 — 바닥 흐린 승인 · 단축키 A는 ‘연결된 용어 신청이 아직 진행 중이라 …’ + [REQ 열기]', async () => {
    await openModel('town', M1);
    await waitFor(() => expect($('.rp-foot')?.textContent).toContain('REQ-2026-0090 완료 전에는 확정할 수 없습니다'));
    const apr = screen.getByRole('button', { name: '승인' }) as HTMLButtonElement;
    expect(apr.disabled).toBe(true);
    expect(apr.title).toBe('연결 용어 신청이 끝나야 확정할 수 있습니다');
    fireEvent.keyDown(document.body, { key: 'a' });
    await waitFor(() => expect(toastText()).toContain('연결된 용어 신청이 아직 진행 중이라 확정할 수 없습니다. REQ-2026-0090. 먼저 처리하거나 신청자에게 보완을 요청하세요'));
    expect(screen.getByRole('button', { name: 'REQ-2026-0090 열기' })).toBeTruthy();
    expect($('#mo-apr')).toBeNull();
  });
  it('[BH-approvals-077] 모델 문서 항목 탭 — ‘연결된 용어 신청 n’ 표(속성 · 신청 링크 · 단계) + DA 단계 안내', async () => {
    await openModel('tda', { ...M1, step: 'da' });
    await waitFor(() => expect(panelText()).toContain('연결된 용어 신청 1'));
    const tr = $('#dp-items table[data-linked] tbody tr')!;
    expect([...tr.querySelectorAll('td')].map((t) => t.textContent)).toEqual(['부서.부서코드', 'REQ-2026-0090', 'DA 승인']);
    expect(tr.querySelector('a')?.getAttribute('href')).toBe('/approvals?doc=REQ-2026-0090');
    expect(panelText()).toContain('진행 중인 용어 신청이 있습니다. DA 단계는 확인 표시 후 넘길 수 있지만, 최종 승인(확정)은 연결 신청이 모두 완료돼야 합니다. 반려·회수된 신청이 있으면 승인할 수 없습니다.');
  });
  it('[BH-approvals-102][BH-approvals-103] 승인 창 — 진행 중 연결 용어 신청 확인 체크(열 때마다 해제), 체크 없이 승인하면 오류 · 보내지 않음', async () => {
    const { a } = await openModel('tda', { ...M1, step: 'da' });
    fireEvent.click(await screen.findByRole('button', { name: '승인' }));
    const ack = screen.getByRole('checkbox', { name: '진행 중인 용어 신청 1건(REQ-2026-0090)을 확인했습니다. 반려되면 확정본에서 다시 맞춰야 합니다' }) as HTMLInputElement;
    expect(ack.checked).toBe(false);
    fireEvent.click($('#mo-apr .btn.primary')!);
    await waitFor(() => expect(toastText()).toContain('진행 중인 연결 용어 신청을 확인했다고 표시해야 승인할 수 있습니다'));
    expect(sentOf(a, 'POST', '/api/v1/approvals/AP-2026-0031/approve').length).toBe(0);
    fireEvent.click(ack);
    fireEvent.keyDown($('#mo-apr')!, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: '승인' }));
    expect((screen.getByRole('checkbox') as HTMLInputElement).checked).toBe(false);
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click($('#mo-apr .btn.primary')!);
    await waitFor(() => expect(sentOf(a, 'POST', '/api/v1/approvals/AP-2026-0031/approve').length).toBe(1));
  });
});

describe('실행 · 알림', () => {
  it('[BH-approvals-116] 모든 항목을 반려 표시한 채 단축키 A — ‘모든 항목이 반려돼 승인할 수 없습니다. 문서 반려로 처리하세요’', async () => {
    const one = doc({ ...A, items: [W1] });
    const { f } = await open('/approvals', 'tda', q(one));
    await waitFor(() => expect($('[data-rej="k1"]')).not.toBeNull());
    fireEvent.click($('[data-rej="k1"]')!);
    fireEvent.change($('#rej-in')!, { target: { value: '사유' } });
    fireEvent.keyDown($('#rej-in')!, { key: 'Enter' });
    await waitFor(() => expect($('#btn-rejall')).not.toBeNull());
    fireEvent.keyDown($('#rows tr[data-id]')!, { key: 'a' });
    await waitFor(() => expect(toastText()).toContain('모든 항목이 반려돼 승인할 수 없습니다. 문서 반려로 처리하세요'));
    expect(sentOf(f, 'POST', '/api/v1/approvals/REQ-2026-0016/approve').length).toBe(0);
  });
  it('[BH-approvals-112] 다른 탭에서 로그인 사용자가 바뀐 뒤 실행 — 처리하지 않고 ‘다른 탭에서 사용자가 바뀌었습니다(지금 이름) …’ + [새로고침]', async () => {
    const { f } = await open('/approvals', 'tda', q());
    fireEvent.click(await screen.findByRole('button', { name: '승인' }));
    f.me = meOf('tmulti');
    fireEvent.click($('#mo-apr .btn.primary')!);
    await waitFor(() => expect(toastText()).toContain(`다른 탭에서 사용자가 바뀌었습니다(지금 ${meOf('tmulti').name}) — 새로고침한 뒤 다시 처리하세요`));
    expect(screen.getByRole('button', { name: '새로고침' })).toBeTruthy();
    expect(sentOf(f, 'POST', '/api/v1/approvals/REQ-2026-0016/approve').length).toBe(0);
  });
  it('[BH-approvals-114] 모델 문서 재검사 실패(409 detail.recheck) — 모델 문구 ‘제출된 모델에 미준수 n건 …’(사전 문구 아님)', () => {
    const e = { code: 'CONFLICT_STATE', message: '승인하지 않았습니다.', detail: { recheck: [{ key: 'std', message: 'x' }, { key: 'std', message: 'y' }] } } as never;
    const c = { kind: 'approve' as const, doc: M1, me: meOf('town'), nowStep: 'final' as const };
    expect(transitionFailure({ status: 409, error: e }, c)).toEqual({ kind: 'toast', text: '재검사 실패. 제출된 모델에 미준수 2건이 있어 승인하지 않았습니다. 이력에 남겼습니다', refetch: true });
    expect(transitionFailure({ status: 409, error: e }, { ...c, doc: A })).toEqual({ kind: 'toast', text: '재검사 실패 2건. 사전에 반영하지 않았습니다. [검사 결과] 탭과 이력을 확인하고 반려하세요', refetch: true });
  });
  it('[BH-approvals-119][BH-approvals-123][BH-approvals-127][BH-approvals-129] 결과 알림 문구 · 단추', () => {
    const old = item({ key: 'o', name: '기존', op: 'change', itemId: 'W-9' });
    const d = doc({ ...A, items: [W1, old] });
    expect(resultText('withdraw', d, { ...d, step: 'withdrawn' }, 0).text).toBe('회수했습니다 · 사전 항목 1건의 ‘진행 중’을 풀었습니다');
    expect(resultText('withdraw', doc({ ...A, items: [W1] }), { ...d, step: 'withdrawn' }, 0).text).toBe('회수했습니다');
    // 바구니로 돌려보냄 문구는 실제로 돌려보낸 건수(returned)가 있을 때만(TPG6F05-01)
    expect(resultText('reject', d, { ...d, step: 'rejected' }, 0, 2).text).toBe('반려했습니다. 신청자에게 의견과 함께 알렸습니다 · 항목 2건을 신청자 바구니로 돌려보냄 · 사전 항목 1건의 ‘진행 중’을 풀었습니다');
    expect(resultText('reject', d, { ...d, step: 'rejected' }, 0).text).toBe('반려했습니다. 신청자에게 의견과 함께 알렸습니다 · 사전 항목 1건의 ‘진행 중’을 풀었습니다');
    expect(resultText('approve', d, { ...d, step: 'final', stepApprovers: 1 }, 1, 1).text).toBe('DA 승인. 최종 승인 담당자 1명에게 알렸습니다 · 항목 1건 반려(신청자 바구니로 1건 돌려보냄)');
    expect(resultText('approve', d, { ...d, step: 'final', stepApprovers: 1 }, 1).text).toBe('DA 승인. 최종 승인 담당자 1명에게 알렸습니다 · 항목 1건 반려');
    // 대기함에서 처리한 알림에는 [이 확정본으로 DDL]만(목업 950 ~ 956줄)
    expect(resultActions('approve', M1, { ...M1, step: 'done' as const, ver: 1 }, true)).toEqual([{ label: '이 확정본으로 DDL', to: `/ddl?area=${AREA}&snap=AP-2026-0031` }]);
    const done = { ...M1, step: 'done' as const, ver: 1 };
    expect(resultText('approve', M1, done, 0)).toEqual({ text: '최종 승인. 확정본(v1)이 만들어졌습니다. 모델 화면에서 다음 작업 버전을 시작할 수 있습니다', type: 'success' });
    expect(resultActions('approve', M1, done)).toEqual([
      { label: '확정본 보기', to: `/model?area=${AREA}&snap=AP-2026-0031` },
      { label: '이 확정본으로 DDL', to: `/ddl?area=${AREA}&snap=AP-2026-0031` },
    ]);
    expect(resultActions('withdraw', d, { ...d, step: 'withdrawn' })).toEqual([{ label: '보완해서 다시 신청', to: '/dictionary?redo=REQ-2026-0016' }]);
    expect(resultActions('withdraw', M1, { ...M1, step: 'withdrawn' })).toEqual([{ label: '모델 열기', to: `/model?area=${AREA}` }]);
    expect(resultActions('approve', d, { ...d, step: 'final' })).toEqual([]);
  });
  it('[BH-approvals-123][BH-approvals-127] 반려 항목 → 신청자 바구니 행(같은 브라우저 저장) — 문서 반려는 전부, 항목 반려는 그 항목만', async () => {
    const old = item({ key: 'o', name: '기존', abbr: 'OLD', op: 'change', itemId: 'W-9', itemVer: 2, before: { abbr: 'OLD' }, after: { abbr: 'NEW' } });
    const d = doc({ ...A, req: 'tmod', items: [W1, old] });
    expect(returnRows(d, ['o']).map((r) => [r.name, r.op, r.id])).toEqual([['기존', 'change', 'W-9']]);
    expect(returnRows(d, null).map((r) => r.name)).toEqual(['고객', '기존']);
    const { f } = await open('/approvals', 'tda', q(d));
    fireEvent.click(await screen.findByRole('button', { name: '반려' }));
    fireEvent.change($('#rej-why')!, { target: { value: '보완 필요' } });
    fireEvent.click($('#mo-reject .btn.danger')!);
    await waitFor(() => expect(sentOf(f, 'POST', '/api/v1/approvals/REQ-2026-0016/reject').length).toBe(1));
    // TPG6F05-01: 결재자 브라우저에서 다른 신청자의 바구니는 읽지도 쓰지도 않는다 — 알림에도 돌려보냄 문구가 없다
    await waitFor(() => expect(toastText()).toContain('반려했습니다. 신청자에게 의견과 함께 알렸습니다'));
    expect(localStorage.getItem('neodb-basket-tmod')).toBeNull();
    expect(toastText()).not.toContain('바구니로 돌려보냄');
  });
  it('[BH-approvals-127][TPG6F05-01] 처리한 사람이 신청자 본인이면 내 바구니로 돌려보내고 알림에 실제 건수를 쓴다', async () => {
    const d = doc({ ...A, req: 'tmulti', reqName: '시험 겸임', items: [W1, W2] });
    const { f } = await open('/approvals', 'tmulti', q(d));
    fireEvent.click(await screen.findByRole('button', { name: '반려' }));
    fireEvent.change($('#rej-why')!, { target: { value: '다시 낼게요' } });
    fireEvent.click($('#mo-reject .btn.danger')!);
    await waitFor(() => expect(sentOf(f, 'POST', '/api/v1/approvals/REQ-2026-0016/reject').length).toBe(1));
    await waitFor(() => expect(basketSnapshot('tmulti').items.map((r) => r.name)).toEqual(['고객', '계좌']));
    expect(toastText()).toContain('항목 2건을 신청자 바구니로 돌려보냄');
  });
  it('[BH-approvals-163] 완료된 용어 신청(업무 영역에서 낸 것)을 신청자(model.edit)가 열면 초록 띠 + [표준 맞추기에서 반영], 남의 문서 · model.edit 없으면 숨김', async () => {
    const t = doc({ ...A, id: 'REQ-2026-0050', step: 'done', req: 'tmod', area: AREA, myTurn: false, actions: NONE, items: [{ ...T1, status: 'applied' }] });
    const o1 = await open('/approvals?box=mine&doc=REQ-2026-0050', 'tmod', [{ doc: t, boxes: ['mine'] }], [], { area: [{ status: 200, body: { id: AREA, name: '통합', systemCode: 'ERP' } }] });
    void o1;
    await waitFor(() => expect($('#pn-doc .banner.success')?.textContent).toContain('승인된 용어를 모델에 반영하세요.'));
    expect(screen.getByRole('link', { name: '표준 맞추기에서 반영' }).getAttribute('href')).toBe(`/standardize?area=${AREA}&f=todo`);
    cleanup();
    await open('/approvals?box=cc&doc=REQ-2026-0050', 'tda', [{ doc: t, boxes: ['cc'] }]);
    await waitFor(() => expect(panelText()).toContain('고객 단어 신청'));
    expect(panelText()).not.toContain('승인된 용어를 모델에 반영하세요.');
  });
});

describe('처리 이력', () => {
  it('[BH-approvals-123] 항목 반려 이력 줄 — ‘항목 n건 반려’(반려한 항목 수)', async () => {
    const d = doc({ ...A, items: [W1, { ...W2, status: 'rejected', rejectWhy: '중복' }], history: [hist({ act: 'reject_items', step: 'da', why: '중복', items: ['k2'], label: '항목 반려' })] });
    await open('/approvals', 'tda', q(d));
    await waitFor(() => expect($('[data-tab="hist"]')).not.toBeNull());
    tab('hist');
    expect($('#dp-hist')?.textContent).toContain('항목 1건 반려');
  });
});

import { changedOf } from '../src/pages/approvals/model/useModelDocInfo';
describe('모델 문서 사본 정보', () => {
  it('[BH-approvals-159] 직전 확정본이 없으면(v1) 짝지을 대상이 없어 변경 0 — 서버가 전부 ‘추가’로 세어도(목업 siRows: !prev → same)', () => {
    expect(changedOf({ baseVer: null, total: 5 })).toBe(0);
    expect(changedOf({ baseVer: 1, total: 7 })).toBe(7);
    expect(changedOf(null)).toBeNull();
  });
});

/* ---------- 수정 1(리뷰 TPG6F05-01 ~ 06 · 10) ---------- */
import { act } from '@testing-library/react';
import { confirmsModel } from '../src/pages/approvals/apprRules';

const later = () => {
  let go!: (v: { status: number; body?: unknown }) => void;
  const p = new Promise<{ status: number; body?: unknown }>((r) => (go = r));
  return { p, go };
};
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const aprSent = (f: { sent: Array<{ url: string; method: string }> }) => f.sent.filter((s) => s.method === 'POST' && s.url.includes('/approve')).length;

describe('[TPG6F05-02] 세션 확인 · 창 · 연속 클릭', () => {
  it('[BH-approvals-112] /auth/me가 실패하면 처리 요청을 보내지 않고 알린다(통신 · 5xx)', async () => {
    const { f } = await open('/approvals', 'tda', q());
    fireEvent.click(await screen.findByRole('button', { name: '승인' }));
    f.queue.me = ['network'];
    fireEvent.click($('#mo-apr .btn.primary')!);
    await waitFor(() => expect(toastText()).toContain('로그인 상태를 확인하지 못해 처리하지 않았습니다'));
    f.queue.me = [{ status: 500, body: { code: 'INTERNAL', message: 'x' } }];
    fireEvent.click($('#mo-apr .btn.primary')!);
    await settle();
    expect(aprSent(f)).toBe(0);
  });
  it('[BH-approvals-112] 세션 확인을 기다리는 동안 Esc로 창을 닫으면 요청이 나가지 않는다', async () => {
    const { f } = await open('/approvals', 'tda', q());
    fireEvent.click(await screen.findByRole('button', { name: '승인' }));
    const w = later();
    f.queue.me = [w.p];
    fireEvent.click($('#mo-apr .btn.primary')!);
    fireEvent.keyDown($('#mo-apr')!, { key: 'Escape' });
    await waitFor(() => expect($('#mo-apr')).toBeNull());
    w.go({ status: 200, body: meOf('tda') });
    await settle();
    expect(aprSent(f)).toBe(0);
  });
  it('[BH-approvals-112] 연속 클릭에도 세션 확인 · 처리 요청은 한 번', async () => {
    const { f } = await open('/approvals', 'tda', q());
    fireEvent.click(await screen.findByRole('button', { name: '승인' }));
    const before = f.sent.filter((s) => s.url.includes('/auth/me')).length;
    const b = $('#mo-apr .btn.primary')!;
    fireEvent.click(b);
    fireEvent.click(b);
    await waitFor(() => expect(aprSent(f)).toBe(1));
    await settle();
    expect(aprSent(f)).toBe(1);
    expect(f.sent.filter((s) => s.url.includes('/auth/me')).length - before).toBe(1);
  });
});

describe('[TPG6F05-03] 반려 표시 직전 확인', () => {
  const markOpen = (k: string, why: string) => {
    fireEvent.click($(`[data-rej="${k}"]`)!);
    fireEvent.change($('#rej-in')!, { target: { value: why } });
    fireEvent.keyDown($('#rej-in')!, { key: 'Enter' });
  };
  it('[BH-approvals-071] 상세 조회가 403 · 통신 실패면 표시하지 않고 알린다', async () => {
    const { f } = await open('/approvals', 'tda', q());
    await waitFor(() => expect($('[data-rej="k1"]')).not.toBeNull());
    f.queue.get = [FORBIDDEN];
    markOpen('k1', '사유');
    await waitFor(() => expect(toastText()).toContain('문서 상태를 확인하지 못해 반려 표시하지 않았습니다'));
    expect($('[data-unrej]')).toBeNull();
    f.queue.get = ['network'];
    markOpen('k1', '사유');
    await settle();
    expect($('[data-unrej]')).toBeNull();
    expect(sessionStorage.length).toBe(0);
  });
  it('[BH-approvals-071] 연달아 두 항목을 표시해도(응답이 늦게 와도) 앞 표시가 남는다', async () => {
    const { f } = await open('/approvals', 'tda', q());
    await waitFor(() => expect($('[data-rej="k1"]')).not.toBeNull());
    const a = later();
    const b = later();
    f.queue.get = [a.p, b.p];
    markOpen('k1', '하나');
    markOpen('k2', '둘');
    const body = { status: 200, body: f.docs[0]!.doc };
    b.go(body);
    a.go(body);
    await waitFor(() => expect($('[data-unrej="k1"]')).not.toBeNull());
    await waitFor(() => expect($('[data-unrej="k2"]')).not.toBeNull());
    expect(JSON.parse(sessionStorage.getItem(sessionStorage.key(0)!)!).m).toEqual({ k1: '하나', k2: '둘' });
  });
  it('[BH-approvals-071] 문서를 바꾼 뒤 온 옛 응답은 버린다 · 그 항목이 이미 반려됐으면 표시하지 않는다', async () => {
    const B2 = doc({ id: 'REQ-2026-0011', title: '계좌 용어', myTurn: true, actions: { ...DECIDE }, createdAt: '2026-12-06T01:00:00.000Z' });
    const { f } = await open('/approvals?sel=REQ-2026-0016', 'tda', [...q(), { doc: B2, boxes: ['queue'] }]);
    await waitFor(() => expect($('#pn-doc h2')?.textContent).toBe('고객 단어 신청'));
    await waitFor(() => expect($('[data-rej="k1"]')).not.toBeNull());
    const a = later();
    f.queue.get = [a.p];
    markOpen('k1', '옛 문서');
    fireEvent.click($('#rows tr[data-id="REQ-2026-0011"]')!);
    await waitFor(() => expect($('#pn-doc h2')?.textContent).toBe('계좌 용어'));
    a.go({ status: 200, body: f.docs[0]!.doc });
    await settle();
    expect(Object.keys(sessionStorage).map((k) => `${k}=${sessionStorage.getItem(k)}`)).toEqual([]);
    expect($('[data-unrej]')).toBeNull();
    // 같은 문서 — 다른 결재자가 그 항목을 먼저 반려했다
    f.docs[1]!.doc.items = f.docs[1]!.doc.items.map((it) => (it.key === 'k1' ? { ...it, status: 'rejected', rejectWhy: '먼저' } : it));
    f.docs[1]!.doc.rev = 2;
    markOpen('k1', '늦음');
    await waitFor(() => expect(toastText()).toContain('지금 역할로는 이 문서의 항목을 반려할 수 없습니다'));
    expect($('[data-unrej]')).toBeNull();
  });
});

describe('[TPG6F05-04] 자기 승인으로 붙는 최종 단계', () => {
  const DA1 = modelDoc({ id: 'AP-2026-0040', step: 'da', req: 'tmulti', myTurn: true, line: { policyVer: 1, steps: ['da'], systemCode: 'ERP' }, actions: { ...DECIDE, rejectItems: false }, linkedReqs: [LINK('REQ-2026-0090', 'da')] });
  it('[BH-approvals-095][R-02] 결재선이 DA 한 단계인 모델 문서 + 진행 중 연결 신청 — 자기 승인은 막지 않는다(최종 단계가 붙어 확정이 아니다), 남의 승인은 막는다', () => {
    expect(confirmsModel(DA1, true)).toBe(false);
    expect(confirmsModel(DA1, false)).toBe(true);
    expect(confirmsModel({ ...DA1, line: { ...DA1.line, steps: ['da', 'final'] } }, false)).toBe(false);
    const mine = footView(DA1, meOf('tmulti'), '2026-12-08', {}).right;
    expect(mine).toMatchObject({ kind: 'decide', self: true, approve: '자기 승인' });
    expect(footView({ ...DA1, req: 'tmod' }, meOf('tda'), '2026-12-08', {}).right.kind).toBe('blocked');
  });
  it('[BH-approvals-102][BH-approvals-103] 그 자기 승인 창에는 확인 체크가 있고, 체크하면 승인 요청이 나간다', async () => {
    const { a } = await openModel('tmulti', DA1 as never);
    fireEvent.click(await screen.findByRole('button', { name: '자기 승인' }));
    fireEvent.change($('#self-why')!, { target: { value: '급함' } });
    fireEvent.click($('#mo-self .btn.primary')!);
    await waitFor(() => expect(toastText()).toContain('진행 중인 연결 용어 신청을 확인했다고 표시해야 승인할 수 있습니다'));
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click($('#mo-self .btn.primary')!);
    await waitFor(() => expect(sentOf(a, 'POST', '/api/v1/approvals/AP-2026-0040/approve').length).toBe(1));
  });
});

describe('[TPG6F05-05][TPG6F05-06] 검사 요청 · 응답', () => {
  it('[BH-approvals-079] 코드 신청 — 코드값 · 적용 범위 · 대상 시스템을 검사 계약 모양으로 싣는다', () => {
    const c = item({ key: 'c1', name: '상태코드', abbr: 'STAT_CD', kind: 'code', after: { name: '상태코드', abbr: 'STAT_CD', scope: ' system ', targetSystem: ' ERP ', values: [{ value: ' 01 ', meaning: ' 정상 ' }, { value: '02' }, { nope: 1 }] } });
    expect(toCheckItem(c)).toEqual({ key: 'c1', kind: 'code', op: 'add', name: '상태코드', abbr: 'STAT_CD', codeScope: 'system', sys: 'ERP', vals: [{ v: '01', nm: '정상' }, { v: '02', nm: '' }] });
    // 코드가 아닌 종류에는 싣지 않는다
    expect(toCheckItem(item({ key: 'w', name: '단어', after: { scope: 'system', values: [{ value: '1' }] } }))).toEqual({ key: 'w', kind: 'word', op: 'add', name: '단어', abbr: '' });
  });
  it('[BH-approvals-046][BH-approvals-079] 응답에 없는 항목은 ‘통과’가 아니다 — 행은 ‘검사 결과 없음’, 요약 줄에 ‘검사 통과’를 쓰지 않는다', async () => {
    expect(toItemChecks(A, new Set(), { policyVer: 3, blocking: false, results: [{ key: 'k1', problems: [] }] } as never)!.map((r) => r.missing)).toEqual([false, true, true]);
    await open('/approvals', 'tda', q(), [checkOk([])]);
    await waitFor(() => expect($('.sumline')?.textContent).toContain('검사 결과 없음'));
    expect($('.sumline')?.textContent).not.toContain('검사 통과');
    tab('check');
    const tds = [...document.querySelectorAll('#dp-check tbody tr')].map((tr) => tr.querySelectorAll('td')[2]!.textContent);
    expect(tds).toEqual(['검사 결과 없음', '검사 결과 없음', '검사 결과 없음']);
    expect($('#dp-check')?.textContent).not.toContain('통과');
  });
});

describe('[TPG6F05-10] 표준 맞추기 띠 — 문서 영역 기준 편집 권한', () => {
  const T = doc({ ...A, id: 'REQ-2026-0050', step: 'done', req: 'tmod', area: AREA, myTurn: false, actions: NONE, items: [{ ...T1, status: 'applied' }] });
  it('[BH-approvals-163] 그 영역의 시스템을 맡지 않은 모델러 · 영역을 읽지 못한 계정에는 띠를 보이지 않는다', async () => {
    await open('/approvals?box=mine&doc=REQ-2026-0050', 'tmod', [{ doc: T, boxes: ['mine'] }], [], { area: [{ status: 200, body: { id: AREA, name: '다른 시스템 영역', systemCode: 'HRM' } }] });
    await waitFor(() => expect(panelText()).toContain('고객 단어 신청'));
    await settle();
    expect(panelText()).not.toContain('승인된 용어를 모델에 반영하세요.');
    cleanup();
    await open('/approvals?box=mine&doc=REQ-2026-0050', 'tmod', [{ doc: T, boxes: ['mine'] }], [], { area: [FORBIDDEN] });
    await waitFor(() => expect(panelText()).toContain('고객 단어 신청'));
    await settle();
    expect(panelText()).not.toContain('승인된 용어를 모델에 반영하세요.');
  });
  it('[TP3023-03][BH-approvals-163] 같은 영역에 model.edit가 있어도 신청자 본인이 아니면 띠를 보이지 않는다(목업 approvals.html 722 d.req === ME.id)', async () => {
    const { f } = await open('/approvals?doc=REQ-2026-0050', 'tmodin', [{ doc: T, boxes: ['all'] }], [], { area: [{ status: 200, body: { id: AREA, name: '통합', systemCode: 'ERP' } }] });
    await waitFor(() => expect(panelText()).toContain('고객 단어 신청'));
    await settle();
    expect(panelText()).not.toContain('승인된 용어를 모델에 반영하세요.');
    // 띠를 그리지 않으니 영역도 읽지 않는다
    expect(sentOf(f, 'GET', `/api/v1/areas/${AREA}`).length).toBe(0);
  });
});

/* ---------- 수정 2(재리뷰 1 — 02 · 03) ---------- */
describe('[TPG6F05-R1-02] 처리 요청 직전 확인', () => {
  it('[BH-approvals-112] 세션 확인을 기다리는 동안 같은 문서의 단계가 바뀐 상세가 도착하면 처리 요청을 보내지 않는다', async () => {
    const { f } = await open('/approvals', 'tda', q());
    await waitFor(() => expect($('[data-rej="k1"]')).not.toBeNull());
    // 반려 표시 확인 조회를 늦춰 둔다 — 이 응답이 ‘단계가 바뀐 상세’로 도착한다
    const g = later();
    f.queue.get = [g.p];
    fireEvent.click($('[data-rej="k1"]')!);
    fireEvent.change($('#rej-in')!, { target: { value: '사유' } });
    fireEvent.keyDown($('#rej-in')!, { key: 'Enter' });
    fireEvent.click(screen.getByRole('button', { name: '승인' }));
    const w = later();
    f.queue.me = [w.p];
    fireEvent.click($('#mo-apr .btn.primary')!);
    g.go({ status: 200, body: { ...f.docs[0]!.doc, step: 'final', rev: 2, myTurn: false, actions: NONE } });
    await waitFor(() => expect($('#mo-apr')).toBeNull());
    w.go({ status: 200, body: meOf('tda') });
    await settle();
    expect(aprSent(f)).toBe(0);
    expect(f.sent.filter((s) => s.method === 'POST' && s.url.includes('/approvals/')).length).toBe(0);
  });
  it('[BH-approvals-112] /auth/me가 200이어도 pwChangeRequired면 처리 요청을 보내지 않고 비밀번호 변경 흐름(로그인)으로 넘긴다', async () => {
    const { f } = await open('/approvals', 'tda', q());
    fireEvent.click(await screen.findByRole('button', { name: '승인' }));
    f.queue.me = [{ status: 200, body: { ...meOf('tda'), pwChangeRequired: true } }];
    fireEvent.click($('#mo-apr .btn.primary')!);
    await waitFor(() => expect(loc().startsWith('/login?from=')).toBe(true));
    await settle();
    expect(aprSent(f)).toBe(0);
  });
});

describe('[TPG6F05-R1-03] 늦게 온 옛 상세', () => {
  it('[BH-approvals-071] 조회 A(먼저 보냄 · 늦게 도착 · 항목 대기) · 조회 B(나중 보냄 · 먼저 도착 · 항목 반려됨) — 화면 · 표시 저장 모두 B 기준', async () => {
    const { f } = await open('/approvals', 'tda', q());
    await waitFor(() => expect($('[data-rej="k1"]')).not.toBeNull());
    const a = later();
    const b = later();
    f.queue.get = [a.p, b.p];
    const mark = () => {
      fireEvent.click($('[data-rej="k1"]')!);
      fireEvent.change($('#rej-in')!, { target: { value: '표시' } });
      fireEvent.keyDown($('#rej-in')!, { key: 'Enter' });
    };
    mark();
    mark();
    const old = structuredClone(f.docs[0]!.doc);
    const fresh = { ...old, rev: 2, items: old.items.map((it) => (it.key === 'k1' ? { ...it, status: 'rejected' as const, rejectWhy: '다른 결재자가 먼저' } : it)) };
    b.go({ status: 200, body: fresh });
    await waitFor(() => expect($('.it-row[data-key="k1"] .rej-why')?.textContent).toBe('다른 결재자가 먼저'));
    a.go({ status: 200, body: old });
    await settle();
    expect($('.it-row[data-key="k1"] .rej-why')?.textContent).toBe('다른 결재자가 먼저');
    expect($('[data-unrej]')).toBeNull();
    expect(Object.keys(sessionStorage)).toEqual([]);
    expect($('[data-rej="k1"]')).toBeNull();
  });
});
