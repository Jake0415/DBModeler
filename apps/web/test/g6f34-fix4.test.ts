// @vitest-environment jsdom
// T-P2-G6F34 수정 4 — 재리뷰 3 막는 지적
//   R3-01(높음 · 회귀): 지금 도메인 조회가 일시적으로 실패(GET 500)하면 그 실패를 성공값(null)으로 캐시하지 않는다.
//     확정한 도메인 이름은 다시 쓰고, 실패한 조회는 다음 반려 표시 변경 때 다시 조회한다.
//     200인데 도메인 이름이 없음은 서버가 확정한 값이라 캐시한다(검사 제외 유지 — 다시 조회하지 않는다).
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, waitFor } from '@testing-library/react';
import type { ApprovalItem } from '@neodb/api-client';
import { renderApp } from './render';
import { DECIDE, doc, fakeAppr, item, type FakeAppr } from './apprServer';
import { meOf } from './fixtures';

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  localStorage.clear();
});

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s);
const W1 = item({ key: 'k1', name: '고객', abbr: 'CUST', after: { name: '고객', abbr: 'CUST' } });
const W2 = item({ key: 'w2', name: '주소', abbr: 'ADDR', after: { name: '주소', abbr: 'ADDR' } });
const W3 = item({ key: 'w3', name: '번호', abbr: 'NO', after: { name: '번호', abbr: 'NO' } });
/** 설명만 바꾼 기존 용어(after에 도메인 없음) — 지금 도메인이 필요하다 */
const term = (n: number, o: Partial<ApprovalItem> = {}) =>
  item({ key: `t${n}`, name: `용어${n}`, abbr: `T${n}`, kind: 'term', op: 'change', itemId: `T-${String(n).padStart(6, '0')}`, itemVer: 1, seq: n + 1, after: { description: `설명${n}` }, ...o });
const detail = (id: string, dom: string | null) => ({
  status: 200,
  body: {
    id,
    kind: 'term',
    name: id,
    relations: { domain: dom ? { id: 'D-1', kind: 'domain', name: dom, abbr: '' } : null, words: { total: 0, items: [] }, terms: { total: 0, items: [] }, codes: { total: 0, items: [] } },
  },
});
const FAIL = { status: 500, body: { code: 'INTERNAL', message: 'x' } };
const pass = (keys: string[]) => ({ rulesVer: 4, items: keys.map((key) => ({ key, problems: [] })) });
const checkOk = (keys: string[]) => ({ status: 200, body: { policyVer: 4, blocking: false, results: keys.map((key) => ({ key, problems: [] })) } });
const gets = (f: FakeAppr) => f.sent.filter((s) => s.method === 'GET' && /\/dictionary\/(term|entity-term|word|domain)\//.test(s.url));
const posts = (f: FakeAppr) => f.sent.filter((s) => s.url.includes('/dictionary/check'));
const mark = (key: string) => {
  fireEvent.click($(`[data-rej="${key}"]`)!);
  fireEvent.change($('#rej-in')!, { target: { value: '사유' } });
  fireEvent.keyDown($('#rej-in')!, { key: 'Enter' });
};
const tick = (ms = 60) => new Promise((r) => setTimeout(r, ms));

describe('[TPG6F34-R3-01] 지금 도메인 조회 실패는 캐시하지 않는다', () => {
  it('첫 조회 500 → 검사 제외 → 반려 표시 변경 → 다시 조회 200 → 재검사 POST 1회 · 결과 표시', async () => {
    const d = doc({ id: 'REQ-2026-0046', myTurn: true, actions: { ...DECIDE }, items: [W1, W2, term(1)], recheck: pass(['k1', 'w2', 't1']) });
    const f = fakeAppr(meOf('tda'), [{ doc: d, boxes: ['queue'] }]);
    f.queue.item = [FAIL, detail('T-000001', '명V100')];
    f.queue.check = [checkOk(['t1'])];
    renderApp('/approvals?sel=REQ-2026-0046', f.responder, '2026-12-07');
    await waitFor(() => expect($('.sumline')?.textContent).toContain('검사 통과'));
    mark('k1');
    await waitFor(() => expect(gets(f).length).toBe(1));
    await waitFor(() => expect($('.sumline')?.textContent).not.toMatch(/검사 (통과|실패)/));
    await tick();
    expect(posts(f).length).toBe(0);
    // 서버가 복구된 뒤 다른 항목을 반려 표시 → 실패했던 조회를 다시 한다
    mark('w2');
    await waitFor(() => expect(gets(f).length).toBe(2));
    await waitFor(() => expect(posts(f).length).toBe(1));
    const sent = JSON.stringify(posts(f)[0]!.body);
    expect(sent).toContain('"t1"');
    expect(sent).toContain('명V100');
    await waitFor(() => expect($('.sumline')?.textContent).toContain('검사 통과'));
    await tick();
    expect(gets(f).length).toBe(2);
  });

  it('확정한 도메인 이름은 다시 조회하지 않고, 실패한 용어만 다시 조회한다', async () => {
    const d = doc({ id: 'REQ-2026-0047', myTurn: true, actions: { ...DECIDE }, items: [W1, W2, term(1), term(2)], recheck: pass(['k1', 'w2', 't1', 't2']) });
    const f = fakeAppr(meOf('tda'), [{ doc: d, boxes: ['queue'] }]);
    f.queue.item = [detail('T-000001', '명V100'), FAIL, detail('T-000002', '명V100')];
    f.queue.check = [checkOk(['t1', 't2'])];
    renderApp('/approvals?sel=REQ-2026-0047', f.responder, '2026-12-07');
    await waitFor(() => expect($('.sumline')?.textContent).toContain('검사 통과'));
    mark('k1');
    await waitFor(() => expect(gets(f).length).toBe(2));
    await waitFor(() => expect($('.sumline')?.textContent).not.toMatch(/검사 (통과|실패)/));
    await tick();
    expect(posts(f).length).toBe(0);
    mark('w2');
    await waitFor(() => expect(posts(f).length).toBe(1));
    expect(gets(f).length).toBe(3);
    expect(gets(f)[2]!.url).toContain('T-000002');
    await waitFor(() => expect($('.sumline')?.textContent).toContain('검사 통과'));
  });

  it('200인데 도메인 이름이 없음은 확정 값이라 반려 표시를 바꿔도 다시 조회하지 않는다(검사 제외 유지)', async () => {
    const d = doc({ id: 'REQ-2026-0048', myTurn: true, actions: { ...DECIDE }, items: [W1, W2, W3, term(1)], recheck: pass(['k1', 'w2', 'w3', 't1']) });
    const f = fakeAppr(meOf('tda'), [{ doc: d, boxes: ['queue'] }]);
    f.queue.item = [detail('T-000001', null), detail('T-000001', '명V100')];
    f.queue.check = [checkOk(['t1'])];
    renderApp('/approvals?sel=REQ-2026-0048', f.responder, '2026-12-07');
    await waitFor(() => expect($('.sumline')?.textContent).toContain('검사 통과'));
    mark('k1');
    await waitFor(() => expect(gets(f).length).toBe(1));
    await waitFor(() => expect($('.sumline')?.textContent).not.toMatch(/검사 (통과|실패)/));
    mark('w2');
    await waitFor(() => expect($('[data-rej="w2"]')).toBeNull());
    await tick();
    expect(gets(f).length).toBe(1);
    expect(posts(f).length).toBe(0);
    expect($('.sumline')?.textContent).not.toMatch(/검사 (통과|실패)/);
  });
});
