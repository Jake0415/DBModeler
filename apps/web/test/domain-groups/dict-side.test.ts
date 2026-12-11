// @vitest-environment jsdom
// 사전 · 직접 등록 쪽의 분류 — 도메인 폼의 바구니 분류 · 바구니 줄 · 조회자 필터의 그룹 · 직접 등록 표의 그룹 칸
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { EMPTY_BASKET, type BasketRow } from '../../src/pages/dictionary/request/basket';
import { basketSnapshot, saveBasketNow } from '../../src/pages/dictionary/request/basketStore';
import { fakeDict, searchItem } from '../dictServer';
import { createdDoc, fakeRequest } from '../dictRequestServer';
import { renderApp } from '../render';
import { meOf } from '../fixtures';
import { dgServer } from './server';

beforeEach(() => localStorage.clear());
afterEach(cleanup);
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
const txt = (s: string) => ($(s)?.textContent ?? '').replace(/\s+/g, ' ').trim();
const add: BasketRow = { key: 'c1', kind: 'class', op: 'add', name: '비율', vals: { fw: '율', gid: 'G7', group: '빈그룹', desc: '' } };
const chg: BasketRow = { key: 'c2', kind: 'class', op: 'change', id: 'K09', ver: 1, name: '여부', chg: { 분류명: ['여부', '유무'] } };

function open(path: string, who = 'tmod', items: BasketRow[] = []) {
  saveBasketNow(who, { ...EMPTY_BASKET, items, reason: '사유' });
  const g = dgServer(meOf(who));
  const d = fakeDict({ responder: (u, i) => g.responder(u, i) }, [searchItem({ id: 'D-1', kind: 'domain', name: '코드C1', abbr: '' })], []);
  const r = fakeRequest(d.responder);
  renderApp(path, (u, i) => (/domain-groups|check-context/.test(u) ? g.responder(u, i) : r.responder(u, i)));
  return { g, r };
}

describe('사전 화면', () => {
  it('[BH-dictionary-144] 도메인 폼 — 고른 그룹의 사용 분류 + 바구니의 새 분류, 없으면 안내와 링크', async () => {
    open('/dictionary?req=domain', 'tmod', [add]);
    await waitFor(() => expect(txt('#dm-grp')).toContain('빈그룹'));
    expect($<HTMLSelectElement>('#dm-grp').value).toBe('코드');
    // 사용 중지 분류(구분)는 없다
    expect([...$<HTMLSelectElement>('#dm-fw').options].map((o) => o.value)).toEqual(['코드', '여부', '상태']);
    fireEvent.change($('#dm-grp'), { target: { value: '빈그룹' } });
    expect(txt('#dm-fw')).toBe('비율 · 형식단어 율 (바구니)');
    fireEvent.click($('[data-del="c1"]'));
    await waitFor(() => expect(txt('#dm-fw')).toBe('(이 그룹에 분류 없음)'));
    expect($('#dm-fw').closest('.field')!.textContent).toContain('분류가 없으면 도메인 그룹 · 분류에서 신청');
  });
  it('바구니 줄 — 종류 이름 · [고치기]는 도메인 그룹 · 분류 화면으로', async () => {
    open('/dictionary?basket=1', 'tmod', [add, chg]);
    await waitFor(() => expect(document.querySelectorAll('#q-body tr[data-key]').length).toBe(2));
    expect(txt('#q-body tr[data-key="c1"]')).toContain('신규 · 도메인분류');
    expect(txt('#q-body tr[data-key="c1"]')).toContain('율 · 빈그룹');
    expect($('[data-edit="c1"]')).toBeNull();
    fireEvent.click($('[data-edit="c2"]'));
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/domain-groups?sel=K09'));
  });
  it('신청하면 분류 행도 바구니에서 빠진다', async () => {
    const { r } = open('/dictionary?basket=1', 'tmod', [add, chg]);
    r.check = (b) => ({ status: 200, body: { policyVer: 3, blocking: false, results: b.items.map((it) => ({ key: it.key, problems: [] })) } });
    await waitFor(() => expect($<HTMLButtonElement>('#rq-go').disabled).toBe(false));
    fireEvent.click($('#rq-go'));
    await waitFor(() => expect(r.sent.length).toBe(1));
    expect((r.sent[0]!.body.items as unknown[]).length).toBe(2);
    expect(createdDoc(r.sent[0]!.body).title).toBe('도메인분류 비율 외 1건 등록 · 변경');
    await waitFor(() => expect(basketSnapshot('tmod').items).toEqual([]));
    expect(r.checks.flatMap((c) => c.items.map((i) => i.key)).includes('c2')).toBe(false);
  });
  it('조회자도 필터에서 기관이 더한 그룹을 고른다(F-984)', async () => {
    open('/dictionary?all=1', 'tview');
    await waitFor(() => expect($('#f-btn')).toBeTruthy());
    fireEvent.click($('#f-btn'));
    await waitFor(() => expect(txt('#f-pop')).toContain('빈그룹'));
  });
});

describe('직접 등록', () => {
  it('도메인 탭 — 분류를 쓰면 도메인그룹 칸에 그 그룹', async () => {
    open('/dict-grid?tab=domain', 'tmod', [add]);
    await waitFor(() => expect($('#ktabs [data-k="domain"]')).toBeTruthy());
    fireEvent.click($('#ktabs [data-k="domain"]'));
    const cell = screen.getByLabelText<HTMLInputElement>('도메인분류 1행');
    const row = cell.closest('tr')!;
    const at = [...document.querySelectorAll('#gh th')].findIndex((h) => h.textContent?.includes('도메인그룹'));
    const put = (v: string) => {
      fireEvent.change(cell, { target: { value: v } });
      fireEvent.blur(cell);
    };
    await waitFor(() => expect([...document.querySelectorAll('datalist option')].map((o) => (o as HTMLOptionElement).value)).toContain('상태'));
    put('상태');
    await waitFor(() => expect(row.cells[at]!.textContent).toBe('코드'));
    put('비율');
    await waitFor(() => expect(row.cells[at]!.textContent).toBe('빈그룹'));
  });
  it('바구니 표(바구니 열기)에서도 바구니의 새 분류를 안다', async () => {
    open('/dict-grid?mode=basket', 'tmod', [add, { key: 'd1', kind: 'domain', op: 'add', name: '비율N5', abbr: '', vals: { cls: '비율', dataType: 'N', len: '5' } }]);
    await waitFor(() => expect($('#ktabs [data-k="domain"]')).toBeTruthy());
    fireEvent.click($('#ktabs [data-k="domain"]'));
    const cell = await screen.findByLabelText<HTMLInputElement>('도메인분류 1행');
    await waitFor(() => expect(cell.value).toBe('비율'));
    const at = [...document.querySelectorAll('#gh th')].findIndex((h) => h.textContent?.includes('도메인그룹'));
    await waitFor(() => expect(cell.closest('tr')!.cells[at]!.textContent).toBe('빈그룹'));
  });
});
