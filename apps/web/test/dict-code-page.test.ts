// @vitest-environment jsdom
// 코드 · 코드값 신청 화면(T-P3-903) — 종류 칩 · 폼 · 규격 없으면 흐림(F-1184) · 담기 → 신청 본문 · 고치기 · 변경 폼(전후 비교 · 상위 값 보존) · 복사해서 신규
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, configure, fireEvent, screen, waitFor } from '@testing-library/react';
import type { DictItemDetail, DictSearchItem } from '@neodb/api-client';
import { renderApp, type Responder } from './render';
import { fakeAuth } from './authServer';
import { meOf } from './fixtures';
import { detailOf, fakeDict, searchItem } from './dictServer';
import { fakeRequest } from './dictRequestServer';
import { readBasket } from '../src/pages/dictionary/request/basket';

configure({ asyncUtilTimeout: 4000 });
afterEach(() => cleanup());
beforeEach(() => localStorage.clear());

const ITEMS: DictSearchItem[] = [
  searchItem({ id: 'C-O001', kind: 'code', src: 'org', name: '산출물유형', abbr: 'DLVRBL_TY', ver: 2, domainName: '코드C2' }),
  searchItem({ id: 'D-1', kind: 'domain', name: '코드C2', abbr: '', ver: 1 }),
  searchItem({ id: 'D-2', kind: 'domain', name: '코드C3', abbr: '', ver: 1 }),
  searchItem({ id: 'D-3', kind: 'domain', name: '명V100', abbr: '', ver: 1 }),
];
const v = (value: string, meaning: string, sort: number, parentValue: string | null = null) => ({ value, meaning, sort, parentValue, status: 'active' as const, validFrom: null, validTo: null });
const rel0 = { items: [], total: 0 };
const CODE = detailOf('code', {
  id: 'C-O001', src: 'org', name: '산출물유형', abbr: 'DLVRBL_TY', eng: '', description: '', ver: 2, scope: 'common', targetSystem: null,
  code: { codeType: '기관', values: [v('01', '문서', 1), v('02', '코드', 2, '01')], scope: 'common', targetSystem: null, structure: 'tree', orgName: '', partial: false },
  relations: { words: rel0, terms: rel0, domain: { id: 'D-1', kind: 'domain', name: '코드C2', abbr: '' }, codes: rel0 },
} as unknown as Partial<DictItemDetail>);

function server() {
  const auth = fakeAuth(meOf('tmod'));
  const d = fakeDict({ responder: auth.responder }, ITEMS, [CODE]);
  const r = fakeRequest(d.responder);
  r.check = (b) => ({ status: 200, body: { policyVer: 1, blocking: false, results: b.items.map((it) => ({ key: it.key, problems: [] })) } });
  const responder: Responder = (url, init) => {
    if (new URL(url, 'http://x').pathname === '/api/v1/systems' && (init.method ?? 'GET') === 'GET') return { status: 200, body: { items: [{ code: 'RQMS', name: '요구사항관리' }], nextCursor: null } };
    return r.responder(url, init);
  };
  return { r, responder };
}
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s);
const type = (id: string, x: string) => fireEvent.change($(`#${id}`)!, { target: { value: x } });
const toastText = () => [...document.querySelectorAll('.toast')].map((x) => x.textContent ?? '').join(' | ');
const qRow = (name: string) => [...document.querySelectorAll('#q-body tr[data-key]')].find((x) => x.textContent?.includes(name));
async function open(path = '/dictionary?req=code') {
  const s = server();
  renderApp(path, s.responder);
  await screen.findByRole('complementary', { name: '바구니 · 신청하기' });
  return s;
}
const domReady = () => waitFor(() => expect($<HTMLSelectElement>('#cd-dom')!.value).toBe('코드C2'));

describe('새 코드 폼', () => {
  it('?req=code — ‘코드 · 코드값’ 칩이 켜지고 폼이 보인다. 도메인은 코드 · 여부 · 구분만', async () => {
    await open();
    expect($('button.chip[data-rq="code"]')!.textContent).toBe('코드 · 코드값');
    expect($('button.chip[data-rq="code"]')!.getAttribute('aria-pressed')).toBe('true');
    expect($('.rq-form[data-rq="code"]')!.hasAttribute('hidden')).toBe(false);
    await domReady();
    expect([...$('#cd-dom')!.querySelectorAll('option')].map((o) => o.textContent)).toEqual(['코드C2', '코드C3', '(도메인 없이 자체 규격)']);
  });

  it('담기 → 신규 · 코드 줄(약어 · 코드값 n개) → 검사 본문에 코드값, [고치기]로 폼에 돌아온다', async () => {
    const { r } = await open();
    await domReady();
    type('cd-name', '시험코드');
    type('cd-abbr', 'zqcd');
    type('cd-scope', 'common');
    type('cd-vals', '01 하나\n02 둘 (미사용)');
    expect($('#cd-chk')!.textContent).toBe('코드값 2개 · 길이 · 중복 정상');
    fireEvent.click($('#add-code')!);
    await waitFor(() => expect(qRow('시험코드')?.textContent).toContain('ZQCD · 코드값 2개'));
    expect(qRow('시험코드')!.textContent).toContain('신규 · 코드');
    expect(r.checks[0]!.items[0]).toMatchObject({ kind: 'code', dom: '코드C2', codeScope: 'common', vals: [{ v: '01', nm: '하나' }, { v: '02', nm: '둘' }] });
    expect(readBasket(localStorage, 'tmod').items[0]!.codeVals![1]).toMatchObject({ value: '02', status: 'retired' });
    fireEvent.click(qRow('시험코드')!.querySelector('[data-edit]')!);
    await waitFor(() => expect($<HTMLTextAreaElement>('#cd-vals')!.value).toBe('01 하나\n02 둘 (미사용)'));
    expect($<HTMLInputElement>('#cd-abbr')!.value).toBe('ZQCD');
  });

  it('[BH-dictionary-127] 코드명이 비면 알림 + 칸 오류 · 포커스', async () => {
    await open();
    await domReady();
    fireEvent.click($('#add-code')!);
    await waitFor(() => expect(toastText()).toContain('코드명을 입력하세요'));
    expect($('#cd-name')!.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe($('#cd-name'));
  });

  it('F-1184: 자체 규격에 길이가 없으면 [바구니에 담기]가 흐리고 이유, 쓰면 켜진다', async () => {
    await open();
    await domReady();
    type('cd-dom', '@own');
    expect($('#add-code')!.getAttribute('aria-disabled')).toBe('true');
    expect($('#add-code')!.getAttribute('title')).toBe('자체 규격의 길이를 1 ~ 4,000 정수로 쓰세요');
    type('cd-len', '2');
    expect($('#add-code')!.getAttribute('aria-disabled')).toBeNull();
  });

  it('F-1184: 규격 없는 코드가 바구니에 있으면(예: 옛 바구니) [신청하기]가 흐리고 이유', async () => {
    localStorage.setItem('neodb-basket-tmod', JSON.stringify({ items: [{ key: 'a', kind: 'code', op: 'add', name: '옛코드', abbr: 'OLD', codeVals: [{ value: '1', meaning: '가', sort: 1 }] }], reason: '사유', dupWhy: '', at: '' }));
    await open();
    expect($<HTMLButtonElement>('#rq-go')!.disabled).toBe(true);
    expect(document.querySelector('.needs-msg')!.textContent).toContain('코드 ‘옛코드’에 도메인도 자체 규격');
  });
});

describe('코드 변경 · 복사', () => {
  it('[변경 담기] — 코드값을 줄로 고치면 전후가 보이고 상위 값이 남는다', async () => {
    const s = server();
    renderApp('/dictionary?all=1&sel=code%2FC-O001', s.responder);
    fireEvent.click(await screen.findByRole('button', { name: '변경 담기' }));
    const area = await waitFor(() => $<HTMLTextAreaElement>('[data-l="코드값"] textarea')!);
    expect(area.value).toBe('01 문서\n02 코드');
    fireEvent.change(area, { target: { value: '01 문서\n02 프로그램\n99 기타' } });
    expect($('[data-l="코드값"] [data-msg]')!.textContent).toBe('변경 02 코드 → 02 프로그램추가 99 기타');
    fireEvent.click($('#cf-ok')!);
    await waitFor(() => expect(qRow('산출물유형')).toBeTruthy());
    expect(qRow('산출물유형')!.textContent).toContain('02 코드 → 02 프로그램');
    expect(readBasket(localStorage, 'tmod').items[0]!.codeVals).toMatchObject([{ value: '01' }, { value: '02', parentValue: '01', meaning: '프로그램' }, { value: '99' }]);
    // 다시 고치면 담아 둔 값으로 열린다
    fireEvent.click(qRow('산출물유형')!.querySelector('[data-edit]')!);
    await waitFor(() => expect($<HTMLTextAreaElement>('[data-l="코드값"] textarea')!.value).toBe('01 문서\n02 프로그램\n99 기타'));
  });

  it('잘못된 코드값은 바구니에 담지 않는다', async () => {
    const s = server();
    renderApp('/dictionary?all=1&sel=code%2FC-O001', s.responder);
    fireEvent.click(await screen.findByRole('button', { name: '변경 담기' }));
    const area = await waitFor(() => $<HTMLTextAreaElement>('[data-l="코드값"] textarea')!);
    fireEvent.change(area, { target: { value: '01 문서\n01 코드' } });
    fireEvent.click($('#cf-ok')!);
    await waitFor(() => expect(toastText()).toContain('코드값 중복: 01'));
    expect(readBasket(localStorage, 'tmod').items).toEqual([]);
  });

  it('[복사해서 신규] — 코드 폼에 값이 들어온다', async () => {
    const s = server();
    renderApp('/dictionary?all=1&sel=code%2FC-O001', s.responder);
    fireEvent.click(await screen.findByRole('button', { name: '복사해서 신규' }));
    await waitFor(() => expect($<HTMLInputElement>('#cd-name')?.value).toBe('산출물유형'));
    expect($<HTMLTextAreaElement>('#cd-vals')!.value).toBe('01 문서\n02 코드');
    expect($<HTMLSelectElement>('#cd-scope')!.value).toBe('common');
  });
});
