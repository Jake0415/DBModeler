// @vitest-environment jsdom
// T-P3-048 — 사전 화면 남은 것: 내 신청 중의 새 이름 행(F-1043) · 도메인 행 형식(BH-dictionary-043) · 더 보기 메뉴(020) · 사용처 경고(109)
// · 표로 등록 코드값(F-1216) · 코드 그룹 도메인 찾기(F-1217)
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ApiClient, DictSearchItem } from '@neodb/api-client';
import { renderApp } from './render';
import { fakeAuth } from './authServer';
import { meOf } from './fixtures';
import { fakeDict, searchItem } from './dictServer';
import { chgNote } from '../src/pages/dictionary/request/cascade';
import { codeProbs, editProbs, type EditRow, type GridRow } from '../src/pages/dict-grid/grid';
import { vblank, valProbs } from '../src/pages/dict-grid/codeValues';
import { batchExtras } from '../src/pages/dict-grid/batch';
import { loadCodeLookup } from '../src/pages/model/code/codeLookup';
import { candidateArgs, linkedName } from '../src/pages/model/code/attrCodeRules';
import type { BasketRow } from '../src/pages/dictionary/request/basket';

configure({ asyncUtilTimeout: 4000 });
afterEach(() => cleanup());
beforeEach(() => localStorage.clear());

const ADD = searchItem({ id: 'add:REQ-2026-0009:a', kind: 'word', name: '새싹', abbr: 'SPRT', ver: 0, pending: true, pendingMine: true, pendingDoc: 'REQ-2026-0009' } as Partial<DictSearchItem> as never);
const DOM = searchItem({ id: 'D-1', kind: 'domain', name: '코드C2', domainFormat: '코드 · CHAR(2)' } as Partial<DictSearchItem> as never);
const open = () => {
  const auth = fakeAuth(meOf('tmod'));
  const d = fakeDict(auth, [ADD, DOM], []);
  return { d, v: renderApp('/dictionary?all=1', d.responder) };
};
const tr = (k: string) => document.querySelector<HTMLElement>(`tr[data-id="${k}"]`);

describe('사전 목록', () => {
  it('[F-1043][BH-dictionary-039] 승인 전 새 이름 행 — 신청 중 표시 · 고를 수 없음 · 누르면 상세가 아니라 그 결재 문서로', async () => {
    const { d, v } = open();
    await waitFor(() => expect(tr('word/add:REQ-2026-0009:a')).toBeTruthy());
    const row = tr('word/add:REQ-2026-0009:a')!;
    expect(within(row).getByText('내 신청')).toBeTruthy();
    expect(within(row).queryByText('유효')).toBeNull();
    expect(row.querySelector<HTMLInputElement>('input[type=checkbox]')!.disabled).toBe(true);
    fireEvent.click(row);
    await waitFor(() => expect(v.calls.some((c) => c.url.includes('/approvals'))).toBe(true));
    expect(d.gets).toEqual([]);
    expect(v.calls.some((c) => c.url.includes('/dictionary/word/'))).toBe(false);
  });
  it('[BH-dictionary-043] 도메인 행의 ‘도메인 / 형식’ 칸 = {그룹} · 타입(길이)', async () => {
    open();
    await waitFor(() => expect(tr('domain/D-1')).toBeTruthy());
    expect(within(tr('domain/D-1')!).getByText('코드 · CHAR(2)')).toBeTruthy();
  });
  it('[BH-dictionary-020] 더 보기 — 링크 셋 · 바깥 클릭 · Esc(버튼으로 포커스)', async () => {
    open();
    const b = await screen.findByRole('button', { name: '더 보기' });
    fireEvent.click(b);
    expect(b.getAttribute('aria-expanded')).toBe('true');
    const links = within(document.querySelector<HTMLElement>('#more-menu')!).getAllByRole('menuitem');
    expect(links.map((x) => [x.textContent, x.getAttribute('href')])).toEqual([['사전 엑셀 일괄', '/excel-import'], ['변경 내역', '/dict-history'], ['업로드 이력', '/uploads']]);
    fireEvent.click(document.body);
    expect(b.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(b);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(b.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(b);
  });
});

describe('변경 폼', () => {
  it('[BH-dictionary-109] 도메인 · 물리 타입을 바꾸면 사용처 수 경고, 사용처가 없으면 없음', () => {
    const note = (label: string, use?: number) => chgNote({ kind: 'term', name: '고객번호', abbr: 'X' }, label, '코드C2', { clash: false, terms: [], eunNeun: () => '은', use });
    expect(note('도메인', 3)).toBe('사용처 3곳의 타입이 바뀝니다 — 승인 뒤 모델에서 재검토');
    expect(note('물리 타입', 1)).toBe('사용처 1곳의 타입이 바뀝니다 — 승인 뒤 모델에서 재검토');
    expect(note('도메인', 0)).toBe('');
    expect(note('도메인')).toBe('');
    expect(note('설명', 3)).toBe('');
  });
});

describe('표로 등록 — 코드값(F-1216)', () => {
  const vals = [{ ...vblank(), v: '123', nm: '세 자' }];
  const row: GridRow = { rid: 'r1', v: { scope: '공통', ctype: '자체', name: '시험', abbr: 'X', dom: '코드C2' }, vals };
  const dict = [{ id: 'D', kind: 'domain' as const, name: '코드C2', abbr: '', ver: 1, status: 'active' as const, dataType: 'CHAR', length: 2 }];
  it('[F-1216] 서버가 통과시킨 값을 화면이 캐시 규격으로 다시 막지 않는다 — 새 행 · 고칠 행 · 값 줄', () => {
    expect(codeProbs(row, [], dict).some((p) => p.f === 'vals')).toBe(true);
    expect(codeProbs(row, [], dict, true)).toEqual([]);
    const er = { rid: 'e', id: 'C-1', k: 'code', oname: '시험', ver: 1, abbr: 'X', dom: '코드C2', use: 0, terms: [], orig: { 코드값: '' }, cur: { 코드값: '123 세 자' }, vals, spec: '코드C2' } as EditRow;
    expect(editProbs(er, [], dict).some((p) => p.f === 'vals')).toBe(true);
    expect(editProbs(er, [], dict, true)).toEqual([]);
    expect(valProbs(vals, '코드C2', dict).size).toBe(1);
    expect(valProbs(vals, '코드C2', dict, true).size).toBe(0);
    // 빈 값 · 중복은 판정 뒤에도 그대로 짚는다
    expect(valProbs([...vals, { ...vblank(), v: '', nm: '이름만' }], '코드C2', dict, true).size).toBe(1);
  });
  it('[F-1216] 바구니의 도메인 변경도 표의 검사에 넣는다 — 표에서 고치는 중인 같은 항목은 빼고', () => {
    const b = (o: Partial<BasketRow>): BasketRow => ({ key: 'k', kind: 'domain', op: 'change', name: '코드C2', ...o }) as BasketRow;
    const items = [b({ key: 'chg', id: 'D-1' }), b({ key: 'add', op: 'add' }), b({ key: 'cls', kind: 'class', op: 'add' }), b({ key: 'del', op: 'retire', id: 'D-3' }), b({ key: 'w', kind: 'word', op: 'change', id: 'W-1' })];
    expect(batchExtras(items, false, []).map((x) => x.key)).toEqual(['chg', 'add', 'cls']);
    expect(batchExtras(items, false, ['D-1']).map((x) => x.key)).toEqual(['add', 'cls']);
    // 바구니 표 — 표에 올라온 행은 빼고, 표에 올리지 못한 변경은 넣는다
    expect(batchExtras(items, true, ['D-1']).map((x) => x.key)).toEqual(['cls']);
    expect(batchExtras(items, true, []).map((x) => x.key)).toEqual(['chg', 'cls']);
  });
});

describe('컬럼의 코드 그룹(F-1216 · F-1217)', () => {
  it('[F-1216] 사전에 있을 수 없는 긴 글 · 제어 문자는 잘라 묻지 않는다 — 다른 도메인으로 바뀌지 않게', () => {
    expect(candidateArgs({ dom: '코드C2' })).toEqual({ args: { domain: '코드C2' }, unknown: false });
    expect(candidateArgs({ dom: '코드C2', term: 'T-1' })).toEqual({ args: { term: 'T-1' }, unknown: false });
    expect(candidateArgs({})).toEqual({ args: {}, unknown: false });
    expect(candidateArgs({ dom: `코드C2${' '.repeat(125)}뒤` })).toEqual({ args: {}, unknown: true });
    expect(candidateArgs({ dom: `코드${String.fromCharCode(0)}C2` })).toEqual({ args: {}, unknown: true });
  });
  it('[F-1217] 확인해 보니 사전에 없는(못 보는) 코드는 후보 캐시의 이름을 쓰지 않는다', () => {
    const cache = [{ id: 'C-1', name: '산출물유형' }];
    expect(linkedName('C-1', null, cache)).toBe('산출물유형');
    expect(linkedName('C-1', { code: () => null }, cache)).toBe('C-1');
    expect(linkedName('C-1', { code: () => ({ name: '새 이름' }) }, cache)).toBe('새 이름');
  });
  it('[F-1217] 속성의 도메인 칸이 도메인 ID여도 찾는다 — 이름 검색에 없으면 상세로', async () => {
    const asked: string[] = [];
    const api = {
      call: async (op: string, x: { path?: { kind: string; id: string } }) => {
        asked.push(op + (x.path ? `:${x.path.kind}/${x.path.id}` : ''));
        if (op === 'dictionarySearchItems') return { ok: true, status: 200, data: { items: [] } };
        if (x.path?.id === 'D-O001') return { ok: true, status: 200, data: { id: 'D-O001', name: '여부C1', scope: 'common', relations: { domain: null } } };
        if (x.path?.id === 'D-O009') return { ok: true, status: 200, data: { id: 'D-O009', name: '남의것', scope: 'system', targetSystem: 'HRM', relations: { domain: null } } };
        if (x.path?.id === 'D-ERR') return { ok: false, status: 500, error: {} };
        return { ok: false, status: 404, error: {} };
      },
    } as unknown as ApiClient;
    const look = await loadCodeLookup(api, { codes: [], terms: [], doms: ['D-O001', 'D-O009', '없는이름', '..'], sys: 'RQMS' });
    expect(look!.domain('D-O001')).toEqual({ id: 'D-O001', name: '여부C1' });
    expect(look!.domain('D-O009')).toBeNull();
    expect(look!.domain('없는이름')).toBeNull();
    // 경로를 바꿀 수 있는 글은 상세로 묻지 않는다
    expect(asked).not.toContain('dictionaryGetItem:domain/..');
    await expect(loadCodeLookup(api, { codes: [], terms: [], doms: ['D-ERR'] })).rejects.toThrow();
  });
});
