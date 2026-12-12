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
import { defaultCheckPolicy } from '@neodb/domain';
import { bkSetOf, codeProbs, colsOf, editProbs, emptyRows, freshState, GRID_KINDS, groupOfRow, itemOf, optsOf, rowFromItem, sugDom, tabOfParam, withSel, type ColCtx, type EditRow, type GridRow } from '../src/pages/dict-grid/grid';
import { vblank, valProbs } from '../src/pages/dict-grid/codeValues';
import { batchExtras, checkChunks, checkSigs } from '../src/pages/dict-grid/batch';
import { loadCodeGone, loadCodeLookup } from '../src/pages/model/code/codeLookup';
import { candidateArgs, codeGoneOf, linkedName } from '../src/pages/model/code/attrCodeRules';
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
    expect(batchExtras(items, true, ['D-1']).map((x) => x.key)).toEqual([]);
    expect(batchExtras(items, true, []).map((x) => x.key)).toEqual(['chg']);
  });

  type E = { row: BasketRow; it: { key: string; name: string; dom?: string; length?: number } };
  const ent = (key: string, kind: 'code' | 'domain' | 'word', o: { name?: string; was?: string; dom?: string; length?: number } = {}): E => ({
    row: { key, kind, op: kind === 'domain' ? 'change' : 'add', name: o.was ?? o.name ?? key } as BasketRow,
    it: { key, name: o.name ?? key, ...(o.dom ? { dom: o.dom } : {}), ...(o.length ? { length: o.length } : {}) },
  });
  it('[TP3048-02] 검사 서명 — 코드는 그 도메인의 변경(빼기 · 바꾸기)에 따라 달라지고, 다른 행은 그대로', () => {
    const code = ent('c', 'code', { dom: '코드C2' });
    const word = ent('w', 'word');
    const sig = (L: E[]) => checkSigs(L);
    const [c0, w0] = sig([code, word]);
    const [c1, w1] = sig([code, word, ent('d', 'domain', { name: '코드C2', length: 3 })]);
    expect(c1).not.toBe(c0);
    expect(w1).toBe(w0);
    expect(sig([code, word, ent('d', 'domain', { name: '코드C2', length: 4 })])[0]).not.toBe(c1);
    // 이름을 바꾸는 변경은 옛 이름 · 새 이름 모두, 관계없는 도메인은 아니다
    expect(sig([code, word, ent('d', 'domain', { name: '코드C9', was: '코드C2' })])[0]).not.toBe(c0);
    expect(sig([code, word, ent('d', 'domain', { name: '여부C1' })])[0]).toBe(c0);
  });
  it('[TP3048-03] 500건 경계 — 나눠도 코드와 그 도메인 변경이 같은 요청에 들어가고, 빠지는 행 · 넘치는 요청이 없다', () => {
    const dom = ent('d', 'domain', { name: '코드C2', length: 3 });
    const words = (n: number) => Array.from({ length: n }, (_, i) => ent(`w${i}`, 'word'));
    const keys = (L: E[][]) => L.map((c) => c.map((x) => x.it.key));
    // 상한까지는 한 요청 · 순서 그대로
    const exact = [...words(498), ent('c', 'code', { dom: '코드C2' }), dom];
    expect(checkChunks(exact, 500)).toEqual([exact]);
    for (const L of [
      [...words(499), ent('c', 'code', { dom: '코드C2' }), dom], // 501 — 코드가 500번째, 도메인이 501번째
      [...words(498), ent('c', 'code', { dom: '코드C2' }), ent('c2', 'code', { dom: '코드C2' }), dom],
      [dom, ...words(600), ent('c', 'code', { dom: '코드C2' })],
      [...Array.from({ length: 1200 }, (_, i) => ent(`c${i}`, 'code', { dom: '코드C2' })), dom],
    ]) {
      const out = keys(checkChunks(L, 500));
      expect(out.every((c) => c.length <= 500 && new Set(c).size === c.length)).toBe(true);
      expect(new Set(out.flat())).toEqual(new Set(L.map((x) => x.it.key)));
      for (const c of out) if (c.some((k) => k.startsWith('c'))) expect(c).toContain('d');
    }
  });
});

describe('표로 등록 — 도메인분류 탭', () => {
  const cls: GridRow = { rid: 'c1', v: { name: '상태', group: 'G-A', fw: '상태', desc: '설명' } };
  const ctx = (): ColCtx => ({
    lk: { pol: defaultCheckPolicy(), words: new Map(), wordCls: new Map(), fmtWords: new Set(['코드', '번호']), groups: [{ id: 'G-A', name: '그룹가' }], domains: ['코드C2', '상태C1'], domUse: new Map(), classes: [], basket: [], scopes: [['공통', '기관 공통']] },
    rows: { ...emptyRows(), class: [cls], word: [{ rid: 'w', v: { name: '상태', abbr: 'ST', fmt: 'Y' } }, { rid: 'w2', v: { name: '고객', abbr: 'CU', fmt: 'N' } }] },
  });
  it('[BH-dict-grid-013] 첫 탭 · 열 — 분류명 · 도메인그룹(사용 그룹) · 연결 형식단어(사전 + 작성 중) · 설명', () => {
    expect(GRID_KINDS[0]).toEqual(['class', '도메인분류']);
    expect(tabOfParam('class')).toBe('class');
    expect(freshState().rows.class).toEqual([]);
    const cols = colsOf('class', ctx());
    expect(cols.map((c) => c.l)).toEqual(['분류명', '도메인그룹', '연결 형식단어', '설명']);
    expect(optsOf(cols[1]!, null)).toEqual([['', '선택'], ['G-A', '그룹가']]);
    expect(optsOf(cols[2]!, null)).toEqual([['', '선택'], ['번호', '번호'], ['코드', '코드'], ['상태', '상태 (작성 중)']]);
  });
  it('[BH-dict-grid-014] 형식단어가 아닌 단어는 ‘선택할 수 없는 값’이 아니라 검사 문구로 짚는다', () => {
    const r: GridRow = { rid: 'x', v: { name: '가', group: '', fw: '고객' } };
    const ps = [{ f: 'fw', lvl: 'block' as const, msg: "'고객'은 형식단어가 아님" }];
    expect(withSel(colsOf('class', ctx()), r, false, ps, null)).toEqual(ps);
  });
  it('[BH-dict-grid-013] 분류 행 ↔ 바구니 행 · 도메인 표의 분류 고르기 · 그룹 · 추천 도메인이 작성 중인 분류를 안다', () => {
    const c = ctx();
    const it0 = itemOf('class', { ...cls, bkey: 'k1' }, c);
    expect(it0).toMatchObject({ key: 'k1', kind: 'class', op: 'add', name: '상태', vals: { fw: '상태', gid: 'G-A', group: '그룹가', desc: '설명' } });
    expect(rowFromItem(it0)!.v).toEqual(cls.v);
    expect(bkSetOf([it0], 'x', undefined, new Map())).toMatchObject({ keys: ['k1'], skip: 0 });
    expect(optsOf(colsOf('domain', c)[0]!, null)).toContainEqual(['상태', '상태 (작성 중)']);
    expect(groupOfRow(c.lk, { rid: 'd', v: { cls: '상태' } }, c.rows.class)).toEqual({ group: '그룹가', gid: 'G-A' });
    expect(sugDom('상태', c.rows, c.lk)).toBe('상태C1');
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
  it('[F-1233] 연결 코드가 404면 다른 조회가 실패해도(전체 조회 실패 — look 없음) 후보 캐시의 이름을 쓰지 않는다', async () => {
    const api = {
      call: async (_op: string, x: { path?: { kind: string; id: string } }) => {
        if (x.path?.id === 'C-OK') return { ok: true, status: 200, data: { id: 'C-OK', name: '있음', scope: 'common', relations: { domain: null } } };
        if (x.path?.id === 'C-HRM') return { ok: true, status: 200, data: { id: 'C-HRM', name: '남의것', scope: 'system', targetSystem: 'HRM', relations: { domain: null } } };
        if (x.path?.id === 'C-ERR') return { ok: false, status: 500, error: {} };
        if (x.path?.id === 'C-BAD') return { ok: false, status: 400, error: {} };
        return { ok: false, status: 404, error: {} };
      },
    } as unknown as ApiClient;
    // 전체 조회는 C-ERR 하나 때문에 실패한다(F-1233의 틈)
    await expect(loadCodeLookup(api, { codes: ['C-GONE', 'C-ERR'], terms: [], doms: [] })).rejects.toThrow();
    expect(await loadCodeGone(api, 'C-GONE', 'RQMS')).toBe(true);
    expect(await loadCodeGone(api, 'C-BAD', 'RQMS')).toBe(true);
    expect(await loadCodeGone(api, 'C-HRM', 'RQMS')).toBe(true);
    expect(await loadCodeGone(api, 'C-HRM', 'HRM')).toBe(false);
    expect(await loadCodeGone(api, 'C-OK', 'RQMS')).toBe(false);
    await expect(loadCodeGone(api, 'C-ERR', 'RQMS')).rejects.toThrow();
    // 화면 판정 — 전체 조회가 없어도(null) 따로 확인한 사라짐이면 사라짐
    expect(codeGoneOf('C-GONE', null, true)).toBe(true);
    expect(codeGoneOf('C-GONE', null, undefined)).toBe(false);
    expect(codeGoneOf('C-GONE', { code: () => null }, undefined)).toBe(true);
    expect(codeGoneOf('C-OK', { code: () => ({ name: '있음' }) }, false)).toBe(false);
    expect(codeGoneOf(null, null, true)).toBe(false);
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
