// @vitest-environment jsdom
// T-P2-G6F34 수정 3 — 재리뷰 2 막는 지적
//   R2-01(높음): 용어 상세가 200이어도 relations.domain에서 도메인 이름을 못 얻으면 → 검사 제외(POST 0회, 옛 통과 지움)
//   R2-02(높음 · 회귀): 지금 도메인 조회 대상을 ‘도메인이 필요하고 바뀐 칸에 도메인이 없는 용어’로 좁힌다(엔터티 용어 · after.dom 있는 용어 · 단어 제외),
//     동시 조회 6건 상한(makeLimit), 반려 표시를 다시 바꾸면 이전 묶음의 남은 조회 취소, 같은 항목은 한 번만 조회
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, waitFor } from '@testing-library/react';
import type { ApprovalItem } from '@neodb/api-client';
import { renderApp } from './render';
import { DECIDE, doc, fakeAppr, item, type FakeAppr } from './apprServer';
import { meOf } from './fixtures';
import { curDomIds, curDomMap, needCurDom } from '../src/pages/approvals/checkPort';

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  localStorage.clear();
});

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s);
const W1 = item({ key: 'k1', name: '고객', abbr: 'CUST', after: { name: '고객', abbr: 'CUST' } });
const W2 = item({ key: 'w2', name: '주소', abbr: 'ADDR', after: { name: '주소', abbr: 'ADDR' } });
/** 설명만 바꾼 기존 용어(after에 도메인 없음) — 지금 도메인이 필요하다 */
const term = (n: number, o: Partial<ApprovalItem> = {}) =>
  item({ key: `t${n}`, name: `용어${n}`, abbr: `T${n}`, kind: 'term', op: 'change', itemId: `T-${String(n).padStart(6, '0')}`, itemVer: 1, seq: n + 1, after: { description: `설명${n}` }, ...o });
const ENT = item({ key: 'e1', name: '고객', abbr: 'CUST', kind: 'entity-term', op: 'change', itemId: 'E-000001', itemVer: 1, seq: 2, after: { description: '고객 엔터티' } });
const detail = (id: string, dom: string | null) => ({
  status: 200,
  body: {
    id,
    kind: 'term',
    name: id,
    relations: { domain: dom ? { id: 'D-1', kind: 'domain', name: dom, abbr: '' } : null, words: { total: 0, items: [] }, terms: { total: 0, items: [] }, codes: { total: 0, items: [] } },
  },
});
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
/** 응답을 붙잡아 두는 차례 응답 n개 — 풀기 전까지 그 요청은 끝나지 않는다 */
function held(n: number) {
  const open: Array<(v: { status: number; body?: unknown }) => void> = [];
  const list = Array.from({ length: n }, () => new Promise<{ status: number; body?: unknown }>((res) => open.push(res)));
  return { list, open };
}

describe('[TPG6F34-R2-02] 지금 도메인 조회 대상 — 도메인이 필요하고 바뀐 칸에 도메인이 없는 용어만', () => {
  it('순수 함수 — 엔터티 용어(ST-R06 도메인 없음) · after.dom 있는 용어 · 단어는 빼고, 같은 항목은 한 번만', () => {
    const T1 = term(1);
    const T2 = term(2, { after: { dom: '명V100' } });
    const T3 = term(3, { key: 't3b', itemId: 'T-000001' }); // T1과 같은 항목
    const d = { items: [W1, ENT, T1, T2, T3] };
    const need = needCurDom(d, new Set());
    expect(need.map((x) => x.key)).toEqual(['t1', 't3b']);
    expect(curDomIds(need)).toEqual(['T-000001']);
    expect(needCurDom(d, new Set(['t1', 't3b']))).toEqual([]);
    // 받은 값 → 항목 key별 지금 도메인(같은 항목은 같은 값)
    expect(curDomMap(need, ['T-000001'], ['명V100'])).toEqual({ t1: '명V100', t3b: '명V100' });
    expect(curDomMap([], [], [])).toEqual({});
  });
  it('[TPG6F34-R2-01] 순수 함수 — 받는 중(undefined) · 확정 못 함(null · 빈 이름)이 하나라도 있으면 null(검사 제외)', () => {
    const need = [term(1), term(2)];
    const ids = curDomIds(need);
    expect(curDomMap(need, ids, ['명V100', undefined])).toBeNull();
    expect(curDomMap(need, ids, ['명V100', null])).toBeNull();
    expect(curDomMap(need, ids, ['명V100', ''])).toBeNull();
    expect(curDomMap(need, ids, ['명V100', '번호V20'])).toEqual({ t1: '명V100', t2: '번호V20' });
  });

  it('[BH-approvals-085] 엔터티 용어 · 도메인을 바꾼 용어만 있으면 반려 표시 뒤 상세 GET 0회로 바로 다시 검사', async () => {
    const T2 = term(2, { after: { dom: '명V100' } });
    const d = doc({ id: 'REQ-2026-0041', myTurn: true, actions: { ...DECIDE }, items: [W1, ENT, T2], recheck: pass(['k1', 'e1', 't2']) });
    const f = fakeAppr(meOf('tda'), [{ doc: d, boxes: ['queue'] }]);
    f.queue.check = [checkOk(['e1', 't2'])];
    renderApp('/approvals?sel=REQ-2026-0041', f.responder, '2026-12-07');
    await waitFor(() => expect($('.sumline')?.textContent).toContain('검사 통과'));
    mark('k1');
    await waitFor(() => expect(posts(f).length).toBe(1));
    expect(gets(f)).toEqual([]);
    const sent = JSON.stringify(posts(f)[0]!.body);
    expect(sent).toContain('명V100');
    expect(sent).not.toContain('"k1"');
    await waitFor(() => expect($('.sumline')?.textContent).toContain('검사 통과'));
  });

  it('필요한 용어 하나가 실패하면 전체 검사 제외(POST 0회) — 엔터티 용어는 조회하지 않는다', async () => {
    const d = doc({ id: 'REQ-2026-0042', myTurn: true, actions: { ...DECIDE }, items: [W1, ENT, term(1), term(2)], recheck: pass(['k1', 'e1', 't1', 't2']) });
    const f = fakeAppr(meOf('tda'), [{ doc: d, boxes: ['queue'] }]);
    f.queue.item = [detail('T-000001', '명V100'), { status: 500, body: { code: 'INTERNAL', message: 'x' } }];
    renderApp('/approvals?sel=REQ-2026-0042', f.responder, '2026-12-07');
    await waitFor(() => expect($('.sumline')?.textContent).toContain('검사 통과'));
    mark('k1');
    await waitFor(() => expect(gets(f).length).toBe(2));
    await waitFor(() => expect($('.sumline')?.textContent).not.toMatch(/검사 (통과|실패)/));
    await tick();
    expect(gets(f).every((s) => s.url.includes('/dictionary/term/'))).toBe(true);
    expect(posts(f).length).toBe(0);
  });

  it('동시 조회는 6건까지 — 앞 조회가 끝나는 대로 나머지를 차례로, 다 받으면 한 번 다시 검사', async () => {
    const T = Array.from({ length: 10 }, (_, i) => term(i + 1));
    const d = doc({ id: 'REQ-2026-0043', myTurn: true, actions: { ...DECIDE }, items: [W1, ...T], recheck: pass(['k1', ...T.map((t) => t.key)]) });
    const f = fakeAppr(meOf('tda'), [{ doc: d, boxes: ['queue'] }]);
    const h = held(10);
    f.queue.item = h.list;
    f.queue.check = [checkOk(T.map((t) => t.key))];
    renderApp('/approvals?sel=REQ-2026-0043', f.responder, '2026-12-07');
    await waitFor(() => expect($('.sumline')?.textContent).toContain('검사 통과'));
    mark('k1');
    await waitFor(() => expect(gets(f).length).toBe(6));
    await tick();
    expect(gets(f).length).toBe(6);
    // 하나 끝나면 하나 더
    h.open[0]!(detail('T-000001', '명V100'));
    await waitFor(() => expect(gets(f).length).toBe(7));
    await tick();
    expect(gets(f).length).toBe(7);
    for (let i = 1; i < 10; i++) h.open[i]!(detail(`T-${String(i + 1).padStart(6, '0')}`, '명V100'));
    await waitFor(() => expect(posts(f).length).toBe(1));
    expect(gets(f).length).toBe(10);
    await waitFor(() => expect($('.sumline')?.textContent).toContain('검사 통과'));
  });

  it('반려 표시를 다시 바꾸면 빠진 항목의 남은(차례를 기다리는) 조회는 시작하지 않고, 이미 받은 항목은 다시 조회하지 않는다', async () => {
    const T = Array.from({ length: 8 }, (_, i) => term(i + 1));
    const d = doc({ id: 'REQ-2026-0044', myTurn: true, actions: { ...DECIDE }, items: [W1, W2, ...T], recheck: pass(['k1', 'w2', ...T.map((t) => t.key)]) });
    const f = fakeAppr(meOf('tda'), [{ doc: d, boxes: ['queue'] }]);
    const h = held(6);
    f.queue.item = h.list;
    f.queue.check = [checkOk(['w2', ...T.slice(0, 6).map((t) => t.key)]), checkOk(T.slice(0, 6).map((t) => t.key))];
    renderApp('/approvals?sel=REQ-2026-0044', f.responder, '2026-12-07');
    await waitFor(() => expect($('.sumline')?.textContent).toContain('검사 통과'));
    mark('k1');
    await waitFor(() => expect(gets(f).length).toBe(6));
    // 차례를 기다리는 t7 · t8을 반려 표시 → 그 조회는 나가지 않는다
    mark('t7');
    mark('t8');
    await waitFor(() => expect($('[data-rej="t7"]') ?? $('[data-rej="t8"]')).toBeNull());
    await tick();
    expect(gets(f).length).toBe(6);
    for (let i = 0; i < 6; i++) h.open[i]!(detail(`T-${String(i + 1).padStart(6, '0')}`, '명V100'));
    await waitFor(() => expect(posts(f).length).toBe(1));
    await tick();
    expect(gets(f).length).toBe(6);
    expect(gets(f).some((s) => /T-00000[78]/.test(s.url))).toBe(false);
    // 단어 하나 더 반려 표시 → 받은 도메인으로 바로 다시 검사(상세 다시 조회 없음)
    mark('w2');
    await waitFor(() => expect(posts(f).length).toBe(2));
    expect(gets(f).length).toBe(6);
  });
});

describe('[TPG6F34-R2-01] 상세 200인데 도메인 이름이 없음 → 검사 제외', () => {
  it('relations.domain이 없으면 POST 0회 · 옛 통과 표시를 지운다', async () => {
    const d = doc({ id: 'REQ-2026-0045', myTurn: true, actions: { ...DECIDE }, items: [W1, term(1)], recheck: pass(['k1', 't1']) });
    const f = fakeAppr(meOf('tda'), [{ doc: d, boxes: ['queue'] }]);
    f.queue.item = [detail('T-000001', null)];
    f.queue.check = [checkOk(['t1'])];
    renderApp('/approvals?sel=REQ-2026-0045', f.responder, '2026-12-07');
    await waitFor(() => expect($('.sumline')?.textContent).toContain('검사 통과'));
    mark('k1');
    await waitFor(() => expect(gets(f).length).toBe(1));
    await waitFor(() => expect($('.sumline')?.textContent).not.toMatch(/검사 (통과|실패)/));
    await tick();
    expect(posts(f).length).toBe(0);
  });
});
