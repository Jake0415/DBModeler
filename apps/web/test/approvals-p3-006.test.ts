// @vitest-environment jsdom
// T-P3-006 결재함 고도화 — [실행 취소](BH-approvals-131 · 132 · D-097) · 반려 표시 재검사를 서버로(F-828 · F-829) · 처리 직전 rev 바뀜 안내(F-708) ·
// J · K 빠른 연속(F-717) · 바뀐 칸 한글 이름(F-820) · 바구니 저장 실패 건수(F-702). 가짜 서버는 004 계약 조각(approvalsUndo · approvalsRecheck) 응답 모양.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderApp } from './render';
import { DECIDE, doc, fakeAppr, hist, item, sentOf, type FakeDoc } from './apprServer';
import { meOf } from './fixtures';
import type { ApiError } from '@neodb/api-client';
import { canOfferUndo, changedFields, takeVerified, undoFailure } from '../src/pages/approvals/apprRules';

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  localStorage.clear();
  vi.restoreAllMocks();
});

const loc = () => screen.getByTestId('location').textContent ?? '';
const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s);
const toastOf = (re: RegExp) => [...document.querySelectorAll<HTMLElement>('#toasts .toast')].find((t) => re.test(t.textContent ?? ''));
const open = async (path: string, who: string, docs: FakeDoc[]) => {
  const f = fakeAppr(meOf(who), docs);
  const view = renderApp(path, f.responder, '2026-12-07', undefined, { appApi: true });
  await waitFor(() => expect($('#boxes')?.children.length).toBeGreaterThan(0));
  return { f, view };
};

const A = doc({ id: 'REQ-2026-0016', title: '고객 단어 신청', myTurn: true, actions: { ...DECIDE }, createdAt: '2026-12-01T01:00:00.000Z' });
const B = doc({ id: 'REQ-2026-0011', title: '계좌 용어', myTurn: true, actions: { ...DECIDE }, createdAt: '2026-12-06T01:00:00.000Z' });
const C = doc({ id: 'REQ-2026-0012', title: '세 번째', myTurn: true, actions: { ...DECIDE }, createdAt: '2026-12-06T02:00:00.000Z' });
const queue = (): FakeDoc[] => [
  { doc: A, boxes: ['queue'] },
  { doc: B, boxes: ['queue'] },
];
const approveFromQueue = async () => {
  await waitFor(() => expect($('#btn-apr')?.textContent).toBe('승인'));
  fireEvent.click($('#btn-apr')!);
  fireEvent.click(within($('#mo-apr')!).getByRole('button', { name: '승인' }));
};

describe('[실행 취소] — 대기함에서 승인 · 반려한 직후 알림(F-690)', () => {
  it('[BH-approvals-131][BH-approvals-132] 승인 직후 알림의 [실행 취소] → POST /undo(If-Match = 결정 뒤 rev · 행위자 헤더) → 그 문서를 결정 전 단계로 다시 연다', async () => {
    const { f } = await open('/approvals', 'tda', queue());
    await approveFromQueue();
    await screen.findByText(/다음 문서\(REQ-2026-0011\)를 열었습니다/);
    await waitFor(() => expect(loc()).toBe('/approvals?sel=REQ-2026-0011'));
    const t = toastOf(/다음 문서/)!;
    fireEvent.click(within(t).getByRole('button', { name: '실행 취소' }));
    await waitFor(() => expect(sentOf(f, 'POST', '/api/v1/approvals/REQ-2026-0016/undo').length).toBe(1));
    const s = sentOf(f, 'POST', '/api/v1/approvals/REQ-2026-0016/undo')[0]!;
    expect(s.headers.get('if-match')).toBe('2');
    expect(s.headers.get('x-neodb-actor') ?? s.headers.get('X-NeoDB-Actor')).toBe('tda');
    await waitFor(() => expect(loc()).toBe('/approvals?sel=REQ-2026-0016'));
    // 결정 전 단계(DA 승인 — 승인 버튼이 다시 보임)
    await waitFor(() => expect($('#pn-doc')?.textContent).toContain('REQ-2026-0016'));
    await waitFor(() => expect($('#btn-apr')?.textContent).toBe('승인'));
    expect(f.docs[0]!.doc.step).toBe('da');
  });
  it('[BH-approvals-132] 반려 직후 알림에도 [실행 취소] — 되돌리면 반려 전 단계', async () => {
    const { f } = await open('/approvals', 'tda', queue());
    const rb = await screen.findByRole('button', { name: '반려' });
    fireEvent.click(rb);
    fireEvent.change($('#rej-why')!, { target: { value: '약어 확인 필요' } });
    fireEvent.click(within($('#mo-reject')!).getByRole('button', { name: '반려' }));
    await screen.findByText(/^반려했습니다.* · 다음 문서\(REQ-2026-0011\)를 열었습니다$/);
    fireEvent.click(within(toastOf(/^반려했습니다/)!).getByRole('button', { name: '실행 취소' }));
    await waitFor(() => expect(f.docs[0]!.doc.step).toBe('da'));
    await waitFor(() => expect(loc()).toBe('/approvals?sel=REQ-2026-0016'));
  });
  it('[BH-approvals-132] 409 UNDO_LATER → 서버 문구를 알림(info) · UNDO_CHANGED → 서버 문구(danger)', async () => {
    const { f } = await open('/approvals', 'tda', [...queue(), { doc: C, boxes: ['queue'] }]);
    f.queue.undo = [
      { status: 409, body: { code: 'CONFLICT_STATE', message: '이후에 다른 결재를 처리해 이 결정은 되돌릴 수 없습니다', detail: { undo: 'UNDO_LATER' } } },
      { status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: '그사이 다른 화면에서 바뀐 내용이 있어 되돌리지 않았습니다', detail: { undo: 'UNDO_CHANGED' } } },
    ];
    await approveFromQueue();
    await screen.findByText(/다음 문서\(REQ-2026-0011\)를 열었습니다/);
    fireEvent.click(within(toastOf(/다음 문서\(REQ-2026-0011\)/)!).getByRole('button', { name: '실행 취소' }));
    const later = await screen.findByText('이후에 다른 결재를 처리해 이 결정은 되돌릴 수 없습니다');
    expect(later.closest('.toast')?.getAttribute('role')).toBe('status');
    // 둘째 문서 승인 → 그 알림의 [실행 취소] → 그사이 바뀜
    await approveFromQueue();
    await screen.findByText(/다음 문서\(REQ-2026-0012\)를 열었습니다/);
    fireEvent.click(within(toastOf(/다음 문서\(REQ-2026-0012\)/)!).getByRole('button', { name: '실행 취소' }));
    const changed = await screen.findByText('그사이 다른 화면에서 바뀐 내용이 있어 되돌리지 않았습니다');
    expect(changed.closest('.toast')?.getAttribute('role')).toBe('alert');
    expect(loc()).toBe('/approvals?sel=REQ-2026-0012');
  });
  it('[BH-approvals-131] D-097 — 최종 승인(완료) 결정의 알림에는 [실행 취소]가 없다', async () => {
    const F = doc({ id: 'REQ-2026-0010', step: 'final', myTurn: true, actions: { ...DECIDE }, history: [hist({ act: 'approve', step: 'da' })] });
    await open('/approvals', 'town', [{ doc: F, boxes: ['queue'] }]);
    await approveFromQueue();
    const t = await screen.findByText(/^최종 승인[.].*대기함을 모두 처리했습니다$/);
    expect(within(t.closest('.toast') as HTMLElement).queryByRole('button', { name: '실행 취소' })).toBeNull();
  });
  it('[BH-approvals-131] 대기함이 아닌 상자에서 처리하면 [실행 취소]를 붙이지 않는다(목업 948줄 box === queue)', async () => {
    await open('/approvals?box=all&sel=REQ-2026-0016', 'tda', queue());
    await approveFromQueue();
    const t = await screen.findByText(/^DA 승인[.]/);
    expect(within(t.closest('.toast') as HTMLElement).queryByRole('button', { name: '실행 취소' })).toBeNull();
  });
});

describe('반려 표시 재검사를 서버로(F-828 · F-829)', () => {
  const W1 = item({ key: 'k1', name: '고객', abbr: 'CUST' });
  const T1 = item({ key: 'k2', name: '고객번호', kind: 'term', op: 'change', itemId: 't-1', itemVer: 3, before: { description: '옛 설명' }, after: { description: '새 설명' }, seq: 2 });
  const pass = { rulesVer: 4, items: [{ key: 'k1', problems: [] }, { key: 'k2', problems: [] }] };
  const mark = async (key: string) => {
    fireEvent.click($(`[data-rej="${key}"]`)!);
    fireEvent.change($('#rej-in')!, { target: { value: '사유' } });
    fireEvent.keyDown($('#rej-in')!, { key: 'Enter' });
    await waitFor(() => expect($(`[data-unrej="${key}"]`)).not.toBeNull());
  };
  it('[BH-approvals-085] 반려 표시 → POST /approvals/{id}/recheck {exclude} 한 번 — 사전 상세 조회 · /dictionary/check 없음, 받은 결과로 ‘검사 실패 n건’', async () => {
    const d = doc({ id: 'REQ-2026-0021', myTurn: true, actions: { ...DECIDE }, items: [W1, T1], recheck: pass });
    const { f } = await open('/approvals?sel=REQ-2026-0021', 'tda', [{ doc: d, boxes: ['queue'] }]);
    await waitFor(() => expect($('.sumline')?.textContent).toContain('검사 통과'));
    expect(sentOf(f, 'POST', '/api/v1/approvals/REQ-2026-0021/recheck').length).toBe(0);
    f.queue.recheck = [{ status: 200, body: { rulesVer: 4, items: [{ key: 'k2', problems: [{ f: 'name', lvl: 'block', msg: '단어 고객이 사전에 없음' }] }] } }];
    await mark('k1');
    await waitFor(() => expect($('.sumline')?.textContent).toContain('검사 실패 1건'));
    const sent = sentOf(f, 'POST', '/api/v1/approvals/REQ-2026-0021/recheck');
    expect(sent.length).toBe(1);
    expect(sent[0]!.body).toEqual({ exclude: ['k1'] });
    expect(f.sent.some((s) => s.url.includes('/dictionary/'))).toBe(false);
  });
  it('[BH-approvals-085] 재검사 실패 → 옛 통과 표시를 지우고 ‘검사 제외’, 반려 표시를 바꾸면 다시 요청', async () => {
    const d = doc({ id: 'REQ-2026-0022', myTurn: true, actions: { ...DECIDE }, items: [W1, T1, item({ key: 'k3', name: '계좌', seq: 3 })], recheck: { rulesVer: 4, items: [...pass.items, { key: 'k3', problems: [] }] } });
    const { f } = await open('/approvals?sel=REQ-2026-0022', 'tda', [{ doc: d, boxes: ['queue'] }]);
    await waitFor(() => expect($('.sumline')?.textContent).toContain('검사 통과'));
    f.queue.recheck = [{ status: 500, body: { code: 'SERVER_INTERNAL', message: '오류' } }];
    await mark('k1');
    await waitFor(() => expect(sentOf(f, 'POST', '/api/v1/approvals/REQ-2026-0022/recheck').length).toBe(1));
    await waitFor(() => expect($('.sumline')?.textContent).not.toMatch(/검사 (통과|실패)/));
    fireEvent.click($('#pn-doc [data-tab="check"]')!);
    await waitFor(() => expect($('#dp-check tbody')?.textContent).toContain('검사 제외 · 검사 결과를 불러오지 못했습니다'));
    fireEvent.click($('#pn-doc [data-tab="items"]')!);
    await mark('k2');
    await waitFor(() => expect(sentOf(f, 'POST', '/api/v1/approvals/REQ-2026-0022/recheck').length).toBe(2));
    expect(sentOf(f, 'POST', '/api/v1/approvals/REQ-2026-0022/recheck')[1]!.body).toEqual({ exclude: ['k1', 'k2'] });
  });
  it('[BH-approvals-046] 상세에 재검사 칸이 없는 열람자 — 서버 재검사(dict.view)로 받는다(신청 권한 없어도), 받는 동안은 ‘검사하는 중’', async () => {
    const d = doc({ id: 'REQ-2026-0023', step: 'final', myTurn: true, actions: { ...DECIDE }, items: [W1, T1] });
    const f = fakeAppr(meOf('town'), [{ doc: d, boxes: ['queue'] }]);
    let release: (v: { status: number; body: unknown }) => void = () => {};
    f.queue.recheck = [new Promise((r) => (release = r))];
    renderApp('/approvals?sel=REQ-2026-0023', f.responder, '2026-12-07');
    await waitFor(() => expect($('#pn-doc [data-tab="check"]')).not.toBeNull());
    fireEvent.click($('#pn-doc [data-tab="check"]')!);
    await waitFor(() => expect($('#dp-check tbody')?.textContent).toContain('검사하는 중'));
    expect(sentOf(f, 'POST', '/api/v1/approvals/REQ-2026-0023/recheck')[0]!.body).toEqual({ exclude: [] });
    release({ status: 200, body: pass });
    await waitFor(() => expect($('.sumline')?.textContent).toContain('검사 통과'));
  });
});

describe('결재함 후속(F-708 · F-717 · F-820 · F-702)', () => {
  it('[F-708] 창을 연 뒤 문서 rev가 바뀌면 처리하지 않고 ‘문서가 바뀌어 처리하지 않았습니다’ 안내', async () => {
    const { f, view } = await open('/approvals', 'tda', queue());
    await waitFor(() => expect($('#btn-apr')?.textContent).toBe('승인'));
    fireEvent.click($('#btn-apr')!);
    await waitFor(() => expect($('#mo-apr')).not.toBeNull());
    act(() => view.queryClient.setQueryData(['approvals', 'doc', 'tda', 'REQ-2026-0016'], { ...A, rev: 7 }));
    fireEvent.click(within($('#mo-apr')!).getByRole('button', { name: '승인' }));
    await screen.findByText('REQ-2026-0016 문서가 바뀌어 처리하지 않았습니다. 최신 내용을 확인한 뒤 다시 처리하세요');
    expect(sentOf(f, 'POST', '/api/v1/approvals/REQ-2026-0016/approve').length).toBe(0);
  });
  it('[F-717] J 직후 곧바로 K — 한 행 내려갔다가 제자리(두 행 올라가지 않음)', async () => {
    await open('/approvals', 'tda', [...queue(), { doc: C, boxes: ['queue'] }]);
    await waitFor(() => expect(loc()).toBe('/approvals?sel=REQ-2026-0016'));
    act(() => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', bubbles: true }));
    });
    await waitFor(() => expect(loc()).toBe('/approvals?sel=REQ-2026-0011'));
    act(() => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', bubbles: true }));
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', bubbles: true }));
    });
    await waitFor(() => expect(loc()).toBe('/approvals?sel=REQ-2026-0011'));
  });
  it('[F-820] 바뀐 칸 이름은 한글(설명 · 영문약어명 · 물리 타입 · 보안 속성 · 코드값)', () => {
    expect(changedFields(item({ key: 'a', name: 'x', op: 'change', kind: 'term', before: { description: '옛', abbr: 'A' }, after: { description: '새', abbr: 'A' } }))).toEqual([{ label: '설명', before: '옛', after: '새' }]);
    expect(changedFields(item({ key: 'b', name: 'y', op: 'change', kind: 'domain', before: { dataType: 'VARCHAR', length: 10 }, after: { dataType: 'VARCHAR', length: 20 } }))).toEqual([{ label: '물리 타입', before: 'VARCHAR(10)', after: 'VARCHAR(20)' }]);
    expect(changedFields(item({ key: 'c', name: 'z', op: 'change', kind: 'word', before: { name: '고객' }, after: { name: '손님', synonyms: ['고객님'] } }))).toEqual([
      { label: '단어명', before: '고객', after: '손님' },
      { label: '이음동의어', before: '', after: '고객님' },
    ]);
    expect(changedFields(item({ key: 'd', name: 'w', op: 'change', kind: 'domain', before: { personal: false }, after: { personal: true, encrypted: true, encryptMethod: '단방향' } }))[0]).toEqual({ label: '보안 속성', before: '없음', after: '개인정보 · 암호화(단방향)' });
    expect(changedFields(item({ key: 'e', name: 'v', op: 'change', kind: 'code', before: { values: [{ value: 'A', meaning: '가' }] }, after: { values: [{ value: 'A', meaning: '가' }, { value: 'B', meaning: '나' }] } }))[0]!.label).toBe('코드값');
    expect(changedFields(item({ key: 'f', name: 'u', op: 'change', kind: 'word', before: { zz: 1 }, after: { zz: 2 } }))[0]!.label).toBe('zz');
    expect(changedFields(item({ key: 'g', name: 'u', op: 'add', after: { description: 'x' } }))).toEqual([]);
  });
  it('[F-820] 상세 항목 카드에 영문 키(description) 대신 ‘설명’', async () => {
    const T1 = item({ key: 'k2', name: '고객번호', kind: 'term', op: 'change', itemId: 't-1', before: { description: '옛 설명' }, after: { description: '새 설명' } });
    await open('/approvals?box=all&sel=REQ-2026-0030', 'tda', [{ doc: doc({ id: 'REQ-2026-0030', items: [T1] }), boxes: ['all'] }]);
    await waitFor(() => expect($('#pn-doc .fk')?.textContent).toBe('설명'));
  });
  it('[F-702] 신청자 본인 바구니 저장이 실패하면(용량 초과) ‘n건 돌려보냄’을 알리지 않는다', async () => {
    const MINE = doc({ id: 'REQ-2026-0040', req: 'tda', myTurn: true, actions: { ...DECIDE } });
    await open('/approvals?box=all&sel=REQ-2026-0040', 'tda', [{ doc: MINE, boxes: ['mine', 'queue'] }]);
    const rb = await screen.findByRole('button', { name: '반려' });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string) {
      if (k.includes('basket')) throw new DOMException('full', 'QuotaExceededError');
    });
    fireEvent.click(rb);
    fireEvent.change($('#rej-why')!, { target: { value: '다시' } });
    fireEvent.click(within($('#mo-reject')!).getByRole('button', { name: '반려' }));
    const t = await screen.findByText(/^반려했습니다[.]/);
    expect(t.textContent).not.toContain('돌려보냄');
  });
});

describe('순수 함수 — 실행 취소 · 확인 조회 순번', () => {
  it('[BH-approvals-131] canOfferUndo — 대기함의 승인 · 자기 승인 · 반려만, 최종 승인 반영(done)은 아님(D-097)', () => {
    expect(canOfferUndo('approve', 'queue', { step: 'final' })).toBe(true);
    expect(canOfferUndo('self', 'queue', { step: 'final' })).toBe(true);
    expect(canOfferUndo('reject', 'queue', { step: 'rejected' })).toBe(true);
    expect(canOfferUndo('approve', 'queue', { step: 'done' })).toBe(false);
    expect(canOfferUndo('withdraw', 'queue', { step: 'withdrawn' })).toBe(false);
    expect(canOfferUndo('approve', 'all', { step: 'final' })).toBe(false);
  });
  it('[BH-approvals-132] undoFailure — 409 · 403 · 404는 서버 문구(LATER만 info), 401 세션 · 행위자 거절 · 5xx 일반 문구', () => {
    const e = (status: number, code: string, message: string, detail?: unknown) => ({ status, error: { code, message, ...(detail ? { detail } : {}) } as ApiError });
    expect(undoFailure(e(409, 'CONFLICT_STATE', '실행 취소할 수 있는 시간(5분)이 지나 되돌리지 않았습니다', { undo: 'UNDO_EXPIRED' }))).toEqual({ kind: 'toast', text: '실행 취소할 수 있는 시간(5분)이 지나 되돌리지 않았습니다', type: 'danger' });
    expect(undoFailure(e(409, 'CONFLICT_STATE', 'x', { undo: 'UNDO_LATER' }))).toMatchObject({ type: 'info' });
    expect(undoFailure(e(403, 'FORBIDDEN', '이 결정을 처리한 사람만 실행 취소할 수 있습니다'))).toMatchObject({ kind: 'toast', text: '이 결정을 처리한 사람만 실행 취소할 수 있습니다' });
    // 004 수정 1 — 원래 단계 권한을 잃으면 403(UNDO_FORBIDDEN) · 서버 문구 그대로
    expect(undoFailure(e(403, 'FORBIDDEN', '지금은 이 결재 단계를 처리할 권한이 없어 되돌릴 수 없습니다', { undo: 'UNDO_FORBIDDEN' }))).toEqual({ kind: 'toast', text: '지금은 이 결재 단계를 처리할 권한이 없어 되돌릴 수 없습니다', type: 'danger' });
    expect(undoFailure(e(401, 'AUTH_REQUIRED', 'x'))).toEqual({ kind: 'session' });
    expect(undoFailure(e(409, 'SESSION_ACTOR_MISMATCH', 'x'))).toEqual({ kind: 'actor' });
    const s = undoFailure(e(500, 'SERVER_INTERNAL', '내부'));
    expect(s.kind === 'toast' && s.text.startsWith('되돌리지 못했습니다')).toBe(true);
  });
  it('[F-708] takeVerified — rev가 높으면 받고 낮으면 버림, 같은 rev는 나중 요청만', () => {
    expect(takeVerified(null, { rev: 1 }, 1, 0)).toBe(true);
    expect(takeVerified({ rev: 2 }, { rev: 3 }, 1, 5)).toBe(true);
    expect(takeVerified({ rev: 3 }, { rev: 2 }, 9, 0)).toBe(false);
    expect(takeVerified({ rev: 3 }, { rev: 3 }, 2, 1)).toBe(true);
    expect(takeVerified({ rev: 3 }, { rev: 3 }, 1, 2)).toBe(false);
  });
});
