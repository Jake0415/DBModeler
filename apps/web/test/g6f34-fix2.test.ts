// @vitest-environment jsdom
// T-P2-G6F34 수정 2 — 재리뷰 1 막는 지적
//   R1-01(치명): 보완 바구니의 약어 중복 허용 사유(dupWhy)를 초안이 보관 · 불러오기 한다(?redo 자동 보관이 같은 글 칸 목록을 쓴다)
//   R1-02(높음): 반려 표시 뒤 POST 재검사도 상세 재검사처럼 원본 + 바뀐 칸 — 설명만 바꾼 용어 변경에 지금 도메인을 실어 보낸다
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, waitFor } from '@testing-library/react';
import { renderApp } from './render';
import { DECIDE, doc, fakeAppr, item } from './apprServer';
import { meOf } from './fixtures';
import { EMPTY_BASKET, type Basket, type BasketRow } from '../src/pages/dictionary/request/basket';
import { DRAFT_TEXTS, addDraft, draftBasket, readDrafts, writeDrafts } from '../src/pages/dictionary/request/drafts';
import { redoArchives } from '../src/pages/dictionary/request/redo';
import { checkBody, needCurDom } from '../src/pages/approvals/checkPort';

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  localStorage.clear();
});

describe('[TPG6F34-R1-01] 초안 — 중복 허용 사유 보관 · 불러오기', () => {
  const rows: BasketRow[] = [{ key: 'r1', kind: 'word', op: 'add', name: '고객', abbr: 'CUST', backDoc: 'REQ-2026-0009' }];
  it('[BH-dictionary-201] 중복 허용 사유만 고친 바구니 → 자동 보관 대상 → 보관한 초안을 불러오면 그 사유', () => {
    const cur: Basket = { ...EMPTY_BASKET, items: rows, reason: '원래 사유', dupWhy: '기존 시스템 약어 유지' };
    // 행 · 신청 사유는 원본 그대로, 중복 허용 사유만 고침 → 보관한다
    expect(redoArchives(cur, 'REQ-2026-0009', { items: rows, reason: '원래 사유' })).toBe(true);
    const L = addDraft([], '자동 보관', cur, new Date('2026-12-10T01:00:00Z'), 'd1');
    expect(writeDrafts(localStorage, 'u1', L)).toBe(true);
    const got = readDrafts(localStorage, 'u1')[0]!;
    expect(got.dupWhy).toBe('기존 시스템 약어 유지');
    expect(draftBasket(got)).toEqual({ items: rows, reason: '원래 사유', dupWhy: '기존 시스템 약어 유지' });
  });
  it('이 칸이 생기기 전 초안(dupWhy 없음)은 빈 사유로 불러온다', () => {
    expect(draftBasket({ id: 'd0', name: '옛 초안', at: '', items: rows, reason: '사유' }).dupWhy).toBe('');
  });
  it('초안 글 칸 = 바구니의 사용자 입력 칸 전부(행 · 시스템 칸 id · at 밖)', () => {
    const userTexts = Object.keys(EMPTY_BASKET).filter((k) => !['items', 'id', 'at'].includes(k)).sort();
    expect([...DRAFT_TEXTS].sort()).toEqual(userTexts);
  });
});

describe('[TPG6F34-R1-02] 반려 표시 뒤 재검사 — 원본 + 바뀐 칸', () => {
  const W1 = item({ key: 'k1', name: '고객', abbr: 'CUST', after: { name: '고객', abbr: 'CUST' } });
  // 설명만 바꾼 기존 용어(after에 도메인 없음)
  const T2 = item({ key: 'k2', name: '고객명', abbr: 'CUST_NM', kind: 'term', op: 'change', itemId: 'T-000123', itemVer: 3, seq: 2, after: { description: '고객의 이름' } });
  it('순수 함수 — 바뀌지 않은 도메인은 지금 값으로 싣는다', () => {
    const d = { id: 'REQ-2026-0031', items: [W1, T2] };
    expect(needCurDom(d, new Set(['k1'])).map((x) => x.key)).toEqual(['k2']);
    expect(needCurDom(d, new Set(['k2']))).toEqual([]);
    const b = checkBody(d, new Set(['k1']), { k2: '명V100' });
    expect(b.items).toEqual([{ key: 'k2', kind: 'term', op: 'change', id: 'T-000123', name: '고객명', abbr: 'CUST_NM', dom: '명V100', desc: '고객의 이름' }]);
    // 도메인을 바꾼 변경은 바뀐 값 그대로
    const T3 = item({ ...T2, key: 'k3', after: { dom: '명V200' } });
    expect(checkBody({ id: 'x', items: [T3] }, new Set(), { k3: '명V100' }).items[0]!.dom).toBe('명V200');
  });
  it('[BH-approvals-085] 설명만 바꾼 용어 + 다른 항목 반려 표시 → 지금 도메인을 실어 다시 검사(도메인 막음 없음)', async () => {
    const pass = { rulesVer: 4, items: [{ key: 'k1', problems: [] }, { key: 'k2', problems: [] }] };
    const d = doc({ id: 'REQ-2026-0031', myTurn: true, actions: { ...DECIDE }, items: [W1, T2], recheck: pass });
    const f = fakeAppr(meOf('tda'), [{ doc: d, boxes: ['queue'] }]);
    f.queue.item = [{ status: 200, body: { id: 'T-000123', kind: 'term', name: '고객명', relations: { domain: { id: 'D-1', kind: 'domain', name: '명V100', abbr: '' }, words: { total: 0, items: [] }, terms: { total: 0, items: [] }, codes: { total: 0, items: [] } } } }];
    f.queue.check = [{ status: 200, body: { policyVer: 4, blocking: false, results: [{ key: 'k2', problems: [] }] } }];
    renderApp('/approvals?sel=REQ-2026-0031', f.responder, '2026-12-07');
    const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s);
    await waitFor(() => expect($('.sumline')?.textContent).toContain('검사 통과'));
    fireEvent.click($('[data-rej="k1"]')!);
    fireEvent.change($('#rej-in')!, { target: { value: '사유' } });
    fireEvent.keyDown($('#rej-in')!, { key: 'Enter' });
    await waitFor(() => expect(f.sent.filter((s) => s.url.includes('/dictionary/check')).length).toBe(1));
    const sent = JSON.stringify(f.sent.find((s) => s.url.includes('/dictionary/check')));
    expect(sent).toContain('명V100');
    expect(sent).not.toContain('"k1"');
    expect(f.sent.some((s) => s.url.includes('/dictionary/term/T-000123'))).toBe(true);
    await waitFor(() => expect($('.sumline')?.textContent).toContain('검사 통과'));
  });
  it('지금 도메인을 못 읽으면 검사를 보내지 않고 옛 통과 표시를 지운다(틀린 ‘도메인이 비어 있음’ 대신 검사 제외)', async () => {
    const pass = { rulesVer: 4, items: [{ key: 'k1', problems: [] }, { key: 'k2', problems: [] }] };
    const d = doc({ id: 'REQ-2026-0032', myTurn: true, actions: { ...DECIDE }, items: [W1, T2], recheck: pass });
    const f = fakeAppr(meOf('tda'), [{ doc: d, boxes: ['queue'] }]);
    renderApp('/approvals?sel=REQ-2026-0032', f.responder, '2026-12-07');
    const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s);
    await waitFor(() => expect($('.sumline')?.textContent).toContain('검사 통과'));
    fireEvent.click($('[data-rej="k1"]')!);
    fireEvent.change($('#rej-in')!, { target: { value: '사유' } });
    fireEvent.keyDown($('#rej-in')!, { key: 'Enter' });
    await waitFor(() => expect(f.sent.some((s) => s.url.includes('/dictionary/term/'))).toBe(true));
    await waitFor(() => expect($('.sumline')?.textContent).not.toMatch(/검사 (통과|실패)/));
    expect(f.sent.filter((s) => s.url.includes('/dictionary/check')).length).toBe(0);
  });
});
