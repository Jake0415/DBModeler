// @vitest-environment jsdom
// 직접 등록 화면(SC-11 — 목업 dict-grid.html) · T-P2-G6F04: 용어 단어 분석 · 추천 도메인 · 도메인 탭 · 키보드 · 행 작업 · 자동 저장 ·
// 단축키 안내 · 조회 전용 · 바구니 표 · 붙여넣기 안내 · 고치기 방식
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, configure, fireEvent, screen, waitFor } from '@testing-library/react';
import type { DictItemDetail, DictSearchItem } from '@neodb/api-client';
import { permOf } from '@neodb/rules';
import { renderApp } from './render';
import { fakeAuth } from './authServer';
import { meOf } from './fixtures';
import { detailOf, fakeDict, searchItem } from './dictServer';
import { fakeRequest } from './dictRequestServer';
import { EMPTY_BASKET, readBasket, writeBasket, type BasketRow } from '../src/pages/dictionary/request/basket';

configure({ asyncUtilTimeout: 4000 });
afterEach(() => cleanup());
beforeEach(() => localStorage.clear());

const rel0 = { items: [], total: 0 };
const rels = (o: Partial<DictItemDetail['relations']> = {}): DictItemDetail['relations'] => ({ words: rel0, terms: rel0, domain: null, codes: rel0, ...o });
const ITEMS: DictSearchItem[] = [
  searchItem({ id: 'W-1', kind: 'word', name: '고객', abbr: 'CUST', ver: 2 }),
  searchItem({ id: 'W-2', kind: 'word', name: '번호', abbr: 'NO', ver: 1 }),
  searchItem({ id: 'D-1', kind: 'domain', name: '번호V20', abbr: '' }),
  searchItem({ id: 'D-2', kind: 'domain', name: '번호C10', abbr: '' }),
  searchItem({ id: 'T-1', kind: 'term', name: '고객번호', abbr: 'CUST_NO', domainName: '번호V20', ver: 3 }),
  searchItem({ id: 'C-1', kind: 'code', name: '상태코드', abbr: 'STAT', src: 'common' }),
];
const DETAILS: DictItemDetail[] = [
  detailOf('word', { id: 'W-1', name: '고객', abbr: 'CUST', ver: 2, word: { isFormat: false, domainClass: null, entityWord: false, entitySuffix: null }, relations: rels({ terms: { items: [{ id: 'T-1', kind: 'term', name: '고객번호', abbr: 'CUST_NO' }], total: 1 } }) }),
  detailOf('word', { id: 'W-2', ver: 1 }),
  // 쓰는 용어 수: 번호C10(5) > 번호V20(1) — 추천은 목록 순서가 아니라 쓰는 수
  detailOf('domain', { id: 'D-1', name: '번호V20', relations: rels({ terms: { items: [], total: 1 } }) }),
  detailOf('domain', { id: 'D-2', name: '번호C10', relations: rels({ terms: { items: [], total: 5 } }) }),
  detailOf('term', { id: 'T-1', ver: 3 }),
];
type Check = NonNullable<ReturnType<typeof fakeRequest>['check']>;
const PASS: Check = (b) => ({ status: 200, body: { results: b.items.map((it) => ({ key: it.key, problems: [] })) } });
function open(path = '/dict-grid', id = 'tmod', check: Check = PASS) {
  const d = fakeDict(fakeAuth(meOf(id)), ITEMS, DETAILS);
  const r = fakeRequest(d.responder);
  r.check = check;
  const view = renderApp(path, r.responder);
  return { d, r, view };
}
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s);
const $$ = <T extends Element = HTMLElement>(s: string) => [...document.querySelectorAll<T>(s)];
const cell = (label: string, row = 1) => screen.getByLabelText<HTMLInputElement>(`${label} ${row}행`);
const type = (label: string, v: string, row = 1) => fireEvent.change(cell(label, row), { target: { value: v } });
const toastText = () => $$('.toast').map((x) => x.textContent ?? '').join(' | ');
const toastBtn = (name: string) => $$<HTMLButtonElement>('.toast button').filter((b) => b.textContent === name).pop()!;
const ready = () => screen.findByRole('heading', { level: 1, name: '직접 등록' });
const tab = (k: string) => fireEvent.click($(`#ktabs [data-k="${k}"]`)!);
const bk = () => readBasket(localStorage, 'tmod').items;
const word = (key: string, name: string, abbr = 'AB'): BasketRow => ({ key, kind: 'word', op: 'add', name, abbr });
const paste = (el: Element, text: string) => fireEvent.paste(el, { clipboardData: { getData: () => text } });
const st = (i = 0) => $$('#gb tr.gr td.c-st')[i]!.textContent;

describe('직접 등록 — 용어 단어 분석', () => {
  it('[SC-11][BH-dict-grid-020][BH-dict-grid-021][BH-dict-grid-022][BH-dict-grid-028] 칩 · 약어 자동 채움 · 미등록 오류 · [단어 탭에 추가]', async () => {
    open();
    await ready();
    tab('term');
    type('용어명', '고객번호가');
    await waitFor(() => expect($$('#gb .anl .wchip').map((x) => x.textContent)).toEqual(['고객CUST', '번호NO', '가 · 미등록']));
    await waitFor(() => expect(cell('영문약어명').value).toBe('CUST_NO_?'));
    expect($('#gb .msg.er')!.textContent).toBe('용어명 미등록 단어: 가 — 단어 탭에 같이 작성하세요');
    expect(st()).toMatch(/^오류 \d+$/);
    fireEvent.click($('#gb [data-addw="가"]')!);
    expect(toastText()).toContain('단어 탭에 ‘가’ 행을 추가했습니다 — 영문약어명을 채우세요');
    // 작성 중인 단어 — 약어가 비어 경고
    await waitFor(() => expect($$('#gb .anl .wchip.nw').map((x) => x.textContent)).toEqual(['가약어 미입력· 작성 중']));
    expect($$('#gb .msg.wn').map((x) => x.textContent)).toContain('용어명 작성 중인 단어의 영문약어명이 비어 있음: 가');
    expect($('#ktabs [data-k="word"] .n')!.textContent).toBe('1');
    fireEvent.click(toastBtn('단어 탭으로'));
    await waitFor(() => expect($('#ktabs [data-k="word"]')!.getAttribute('aria-selected')).toBe('true'));
    expect(cell('단어명').value).toBe('가');
  });
  it('[SC-11][BH-dict-grid-028] 이미 단어 탭에 있는 조각이면 그 알림', async () => {
    open();
    await ready();
    tab('word'); // 첫 탭은 도메인분류(목업 fresh — F-1325) → 단어 탭으로
    type('단어명', '가');
    tab('term');
    type('용어명', '가나');
    await waitFor(() => expect($('#gb [data-addw="나"]')).not.toBeNull());
    fireEvent.click($('#gb [data-addw="나"]')!);
    tab('word');
    expect(cell('단어명', 2).value).toBe('나');
    type('단어명', '', 2);
    type('단어명', '나', 3);
    tab('term');
    // 화면에 남아 있는 조각 버튼이 없으므로(이제 작성 중 단어) 용어명을 바꿔 다시 만든다
    type('용어명', '가다');
    await waitFor(() => expect($('#gb [data-addw="다"]')).not.toBeNull());
    tab('word');
    type('단어명', '다', 2);
    tab('term');
    await waitFor(() => expect($$('#gb .anl .wchip.nw')).toHaveLength(2));
  });
  it('[SC-11][BH-dict-grid-021][BH-dict-grid-026] 약어를 직접 쓰면 멈추고 비우면 다시 따라간다 · 추천 도메인(가장 많이 쓰는 도메인) 흐린 예시 → Tab으로 확정', async () => {
    open();
    await ready();
    tab('term');
    type('용어명', '고객번호');
    await waitFor(() => expect(cell('영문약어명').value).toBe('CUST_NO'));
    await waitFor(() => expect(cell('도메인').getAttribute('placeholder')).toBe('번호C10'));
    expect($$('#gb .msg.wn').map((x) => x.textContent)).toContain('도메인 추천 도메인 번호C10(끝 단어의 분류) — 도메인 칸에서 Tab · Enter로 확정하거나 다른 값을 쓰세요');
    type('영문약어명', 'MY');
    type('용어명', '고객');
    await waitFor(() => expect($$('#gb .anl .wchip').map((x) => x.textContent)).toEqual(['고객CUST']));
    expect(cell('영문약어명').value).toBe('MY');
    type('영문약어명', '');
    await waitFor(() => expect(cell('영문약어명').value).toBe('CUST'));
    type('용어명', '고객번호');
    await waitFor(() => expect(cell('도메인').getAttribute('placeholder')).toBe('번호C10'));
    fireEvent.keyDown(cell('도메인'), { key: 'Tab' });
    await waitFor(() => expect(cell('도메인').value).toBe('번호C10'));
    // 도메인 칸: 글자를 쳐서 Enter — 목록의 첫 맞는 값
    type('도메인', '번호V');
    fireEvent.keyDown(cell('도메인'), { key: 'Enter' });
    await waitFor(() => expect(cell('도메인').value).toBe('번호V20'));
    expect($$('#dl-dom option').map((o) => o.getAttribute('value'))).toEqual(expect.arrayContaining(['번호V20', '번호C10']));
  });
  it('[SC-11][BH-dict-grid-026] 도메인을 비운 채 담으면 추천값으로 담긴다', async () => {
    open();
    await ready();
    tab('term');
    type('용어명', '고객번호');
    await waitFor(() => expect(cell('도메인').getAttribute('placeholder')).toBe('번호C10'));
    await waitFor(() => expect($('#b-send-t')!.textContent).toBe('정상 행 바구니에 담기 (1)'));
    fireEvent.click($('#b-send')!);
    await waitFor(() => expect(bk()).toHaveLength(1));
    expect(bk()[0]).toMatchObject({ kind: 'term', name: '고객번호', abbr: 'CUST_NO', dom: '번호C10', parts: ['고객', '번호'] });
  });
  it('[SC-11][BH-dict-grid-029] 엔터티 용어 — 물리명 자동 · 분류어 칩', async () => {
    open();
    await ready();
    tab('entity-term');
    expect($$('#gh th').map((x) => x.textContent)).toEqual(['상태', '#', '엔터티명', '물리명', '적용 범위', '설명', '행 작업']);
    expect($('#gh th[data-auto]')!.getAttribute('data-auto')).toBe('자동');
    type('엔터티명', '고객');
    await waitFor(() => expect($('#gb tr.gr .calc')!.textContent).toBe('CUST'));
    await waitFor(() => expect($$('#gb .anl .wchip').map((x) => x.textContent)).toEqual(['고객CUST']));
  });
});

describe('직접 등록 — 도메인 탭 · 목록 칸', () => {
  it('[SC-11][BH-dict-grid-017][BH-dict-grid-018][BH-dict-grid-042] 타입 한 글자 · 길이/소수점 흐림 · 도메인명/물리 타입 자동', async () => {
    open();
    await ready();
    tab('domain');
    const ty = () => cell('타입') as unknown as HTMLSelectElement;
    fireEvent.keyDown(ty(), { key: 'n' });
    await waitFor(() => expect(ty().value).toBe('N'));
    expect([cell('길이').disabled, cell('소수점').disabled]).toEqual([false, false]);
    type('길이', '15');
    type('소수점', '2');
    expect($$('#gb tr.gr .calc').slice(0, 2).map((x) => x.textContent)).toEqual(['N15,2', 'NUMBER(15,2)']);
    fireEvent.change(ty(), { target: { value: 'V' } });
    expect([cell('소수점').disabled, cell('소수점').value]).toEqual([true, '']);
    fireEvent.keyDown(ty(), { key: 'D' });
    await waitFor(() => expect([cell('길이').disabled, cell('길이').value]).toEqual([true, '']));
    expect($$('#gb tr.gr .calc').slice(0, 2).map((x) => x.textContent)).toEqual(['D', 'DATE']);
    fireEvent.keyDown(ty(), { key: 'q' });
    expect(ty().value).toBe('D');
  });
  it('[SC-11][BH-dict-grid-035][BH-dict-grid-085] 목록 칸 — 이름을 쳐서 고르고(Enter = 첫 맞는 값), 없는 값을 두고 떠나면 오류, 비우면 기본값', async () => {
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [{ key: 'd', kind: 'domain', op: 'add', name: '코드C3', abbr: '' }] }, new Date());
    open();
    await ready();
    tab('domain');
    await waitFor(() => expect($$('#dls datalist option').map((o) => `${o.getAttribute('value')}${o.textContent}`)).toEqual(expect.arrayContaining(['번호', '코드(바구니)'])));
    const cls = () => cell('도메인분류');
    act(() => cls().focus());
    type('도메인분류', '번');
    expect(cls().value).toBe('번');
    fireEvent.keyDown(cls(), { key: 'Enter' });
    await waitFor(() => expect(cls().value).toBe('번호'));
    act(() => cls().focus());
    type('도메인분류', '없는분류');
    expect($('#gb td.cc.er')).toBeNull(); // 입력 중인 칸은 떠날 때 판정
    fireEvent.focusOut(cls());
    await waitFor(() => expect($('#gb .msg.er')!.textContent).toBe('도메인분류 선택할 수 없는 값 ‘없는분류’ — 목록에서 고르세요'));
    expect(cls().value).toBe('없는분류');
    // 적용 범위: 비우고 떠나면 기본값(기관 공통)
    const sc = () => cell('적용 범위');
    expect(sc().value).toBe('기관 공통');
    act(() => sc().focus());
    type('적용 범위', '');
    fireEvent.focusOut(sc());
    await waitFor(() => expect(sc().value).toBe('기관 공통'));
  });
});

describe('직접 등록 — 키보드 · 행 작업', () => {
  it('[SC-11][BH-dict-grid-038][BH-dict-grid-039][BH-dict-grid-042] Tab · Shift+Tab 이동, Enter는 Tab을 시작한 열의 다음 행, 형식단어 한 글자', async () => {
    open();
    await ready();
    tab('word'); // 첫 탭은 도메인분류(목업 fresh — F-1325) → 단어 탭으로
    await screen.findByLabelText('단어명 3행');
    act(() => cell('단어명').focus());
    fireEvent.keyDown(cell('단어명'), { key: 'Tab' });
    expect(document.activeElement).toBe(cell('영문약어명'));
    fireEvent.keyDown(cell('영문약어명'), { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(cell('단어명'));
    fireEvent.keyDown(cell('단어명'), { key: 'Tab' });
    fireEvent.keyDown(cell('영문약어명'), { key: 'Enter' });
    expect(document.activeElement).toBe(cell('단어명', 2));
    fireEvent.keyDown(cell('형식단어'), { key: 'y' });
    await waitFor(() => expect(cell('형식단어').value).toBe('Y'));
    // 한글 조합 중 Enter는 넘기지 않는다
    fireEvent.keyDown(cell('단어명', 3), { key: 'Enter', keyCode: 229 });
    expect(screen.queryByLabelText('단어명 4행')).toBeNull();
    // 영문약어명은 떠날 때 대문자
    type('영문약어명', 'ab');
    fireEvent.blur(cell('영문약어명'));
    await waitFor(() => expect(cell('영문약어명').value).toBe('AB'));
  });
  it('[SC-11][BH-dict-grid-043][BH-dict-grid-044] 행 번호 칸 — 클릭 · Enter · Space로 선택/해제, Delete는 빈 행만 지움', async () => {
    open();
    await ready();
    tab('word'); // 첫 탭은 도메인분류(목업 fresh — F-1325) → 단어 탭으로
    await screen.findByLabelText('단어명 3행');
    const no = (i: number) => $(`#gb .c-no[data-no="${i}"]`)!;
    fireEvent.click(no(0));
    expect(no(0).parentElement!.classList.contains('sel')).toBe(true);
    expect(no(0).parentElement!.getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(no(1), { key: 'Enter' });
    expect([no(0).parentElement!.classList.contains('sel'), no(1).parentElement!.classList.contains('sel')]).toEqual([false, true]);
    fireEvent.keyDown(no(1), { key: ' ' });
    expect(no(1).parentElement!.classList.contains('sel')).toBe(false);
    type('단어명', '내용');
    fireEvent.keyDown(no(0), { key: 'Delete' });
    expect(toastText()).toContain('내용이 있는 행은 행 끝의 삭제 버튼으로 지우세요');
    fireEvent.keyDown(no(1), { key: 'Backspace' });
    await waitFor(() => expect($$('#gb tr.gr')).toHaveLength(2));
    expect(document.activeElement).toBe(no(1));
  });
  it('[SC-11][BH-dict-grid-046][BH-dict-grid-047][BH-dict-grid-048] 행 삭제 + 실행 취소 · 담긴 행 잠금 · [다시 고치기]', async () => {
    open();
    await ready();
    tab('word'); // 첫 탭은 도메인분류(목업 fresh — F-1325) → 단어 탭으로
    type('단어명', '제출');
    type('영문약어명', 'SBMT');
    fireEvent.click(screen.getAllByRole('button', { name: '행 삭제' })[0]!);
    expect(toastText()).toContain('1행을 지웠습니다');
    expect(cell('단어명').value).toBe('');
    fireEvent.click(toastBtn('실행 취소'));
    await waitFor(() => expect(cell('단어명').value).toBe('제출'));
    await waitFor(() => expect($('#b-send-t')!.textContent).toBe('정상 행 바구니에 담기 (1)'));
    fireEvent.click($('#b-send')!);
    await waitFor(() => expect(st()).toBe('담김'));
    expect($('#gb tr.gr')!.classList.contains('locked')).toBe(true);
    expect(cell('단어명').disabled).toBe(true);
    expect($('#cnt')!.textContent).toContain('담김 1');
    expect($('#bk-n')!.textContent).toBe('1');
    fireEvent.click(screen.getByRole('button', { name: '다시 고치기' }));
    await waitFor(() => expect(cell('단어명').disabled).toBe(false));
    expect(toastText()).toContain('바구니에서 뺐습니다 — 고친 뒤 다시 담으세요');
    expect(bk()).toEqual([]);
    // 이미 빠진 행이면 그 알림
    fireEvent.click($('#b-send')!);
    await waitFor(() => expect(st()).toBe('담김'));
    writeBasket(localStorage, 'tmod', EMPTY_BASKET, new Date());
    fireEvent.click(screen.getByRole('button', { name: '다시 고치기' }));
    await waitFor(() => expect(toastText()).toContain('바구니에 없던 행입니다(이미 신청했거나 비웠음) — 다시 고칠 수 있습니다'));
  });
  it('[SC-11][BH-dict-grid-004][BH-dict-grid-005][BH-dict-grid-080] 자동 저장 복원 안내 · [비우기] · [모두 지우기] — 실행 취소로 되살림', async () => {
    const a = open();
    await ready();
    tab('word'); // 첫 탭은 도메인분류(목업 fresh — F-1325) → 단어 탭으로
    type('단어명', '저장');
    fireEvent.click($('#b-clear')!);
    expect(toastText()).toContain('작성 중인 행을 모두 지웠습니다');
    await waitFor(() => expect(cell('단어명').value).toBe(''));
    fireEvent.click(toastBtn('실행 취소'));
    await waitFor(() => expect(cell('단어명').value).toBe('저장'));
    a.view.unmount();
    cleanup();
    open();
    await ready();
    expect($('#restore-t')!.textContent).toBe(`이전에 쓰던 1행을 불러왔습니다 — 자동 저장(이 브라우저 · ${meOf('tmod').name})`);
    expect(cell('단어명').value).toBe('저장');
    fireEvent.click($('#b-restore-clear')!);
    await waitFor(() => expect($('#restore-banner')).toBeNull());
    expect(toastText()).toContain('이전에 쓰던 행을 비웠습니다');
    // 복원은 단어 탭에서 열렸으므로(위 단어명 단언) [비우기]가 첫 탭 도메인분류를 고르는지 먼저 확인(TP4003b-02)
    await waitFor(() => expect($('#ktabs [data-k="class"]')!.getAttribute('aria-selected')).toBe('true'));
    expect($('#ktabs [data-k="word"]')!.getAttribute('aria-selected')).toBe('false');
    expect(screen.getByLabelText('분류명 1행')).toBeTruthy();
    tab('word'); // [비우기]는 새 상태로 — 첫 탭 도메인분류(목업 b-restore-clear → fresh())
    await waitFor(() => expect(cell('단어명').value).toBe(''));
    fireEvent.click(toastBtn('실행 취소'));
    await waitFor(() => expect(cell('단어명').value).toBe('저장'));
  });
  it('[F-1236][BH-dict-grid-008] ← · →는 보고 있는 탭 기준(포커스가 다른 탭에 있어도) — 목업 ktabs(02-flows 변경 기록 2026-12-13)', async () => {
    localStorage.clear();
    open();
    await ready();
    tab('word'); // 첫 탭은 도메인분류(목업 fresh — F-1325) → 단어 탭으로
    await waitFor(() => expect($('#ktabs [data-k="word"]')!.getAttribute('aria-selected')).toBe('true'));
    // 보고 있는 탭은 단어, 포커스는 용어 탭 — → 는 단어 다음(도메인)
    const term = $('#ktabs [data-k="term"]')!;
    term.focus();
    fireEvent.keyDown(term, { key: 'ArrowRight' });
    await waitFor(() => expect($('#ktabs [data-k="domain"]')!.getAttribute('aria-selected')).toBe('true'));
    expect(document.activeElement).toBe($('#ktabs [data-k="domain"]'));
  });
  it('[SC-11][BH-dict-grid-008][BH-dict-grid-012][BH-dict-grid-006] 종류 탭 ← → 순환 · 단축키 안내 열고 닫기 · 작성 방식 바꾸면 붙여넣기 안내 닫힘', async () => {
    open();
    await ready();
    tab('word'); // 첫 탭은 도메인분류(목업 fresh — F-1325) → 단어 탭으로
    fireEvent.keyDown($('#ktabs')!, { key: 'ArrowLeft' }); // 단어 → 도메인분류(첫 탭)
    await waitFor(() => expect($('#ktabs [data-k="class"]')!.getAttribute('aria-selected')).toBe('true'));
    fireEvent.keyDown($('#ktabs')!, { key: 'ArrowLeft' }); // 처음에서 ← 끝으로
    await waitFor(() => expect($('#ktabs [data-k="code"]')!.getAttribute('aria-selected')).toBe('true'));
    expect(document.activeElement).toBe($('#ktabs [data-k="code"]'));
    fireEvent.keyDown($('#ktabs')!, { key: 'ArrowRight' }); // 끝에서 → 처음으로
    await waitFor(() => expect($('#ktabs [data-k="class"]')!.getAttribute('aria-selected')).toBe('true'));
    fireEvent.keyDown($('#ktabs')!, { key: 'ArrowRight' });
    await waitFor(() => expect($('#ktabs [data-k="word"]')!.getAttribute('aria-selected')).toBe('true'));
    fireEvent.keyDown($('#ktabs')!, { key: 'a' });
    expect($('#khint')!.textContent).toContain('형식단어는 Y/N만 씁니다');
    const tg = $('#kb-tg')!;
    fireEvent.click(tg);
    expect([tg.getAttribute('aria-expanded'), $('#kb-help')!.classList.contains('open')]).toEqual(['true', true]);
    fireEvent.keyDown($('#kb-help')!, { key: 'Escape' });
    expect($('#kb-help')!.classList.contains('open')).toBe(false);
    fireEvent.click(tg);
    fireEvent.click(document.body);
    await waitFor(() => expect($('#kb-help')!.classList.contains('open')).toBe(false));
    fireEvent.click(tg);
    fireEvent.keyDown(tg, { key: 'Escape' });
    expect(tg.getAttribute('aria-expanded')).toBe('false');
    paste(cell('단어명'), '가\tGA\n');
    await waitFor(() => expect($('#paste-banner')).not.toBeNull());
    fireEvent.click($('#mode [data-mode="edit"]')!);
    await waitFor(() => expect($('#crumb')!.textContent).toBe('기관 사전 · 기존 항목 고치기'));
    expect($('#paste-banner')).toBeNull();
    expect($('#gbar')).toBeNull();
    expect(($('#qk') as unknown as HTMLSelectElement).value).toBe('word');
    fireEvent.click($('#mode [data-mode="new"]')!);
    await waitFor(() => expect($('#gbar')).not.toBeNull());
  });
});

describe('직접 등록 — 조회 전용', () => {
  it('[SC-11][BH-dict-grid-003] 권한 이름은 PERMS에서 · 흐린 버튼을 누르면 이유 알림 · 붙여넣기 무시', async () => {
    open('/dict-grid', 'tview');
    await ready();
    tab('word'); // 첫 탭은 도메인분류(목업 fresh — F-1325) → 단어 탭으로
    const why = `조회 전용 — 사전 신청 권한(${permOf('dict.request').n})이 없습니다`;
    for (const id of ['#b-add1', '#b-add5', '#b-clear', '#b-send']) {
      expect($(id)!.getAttribute('aria-disabled')).toBe('true');
      fireEvent.click($(id)!);
    }
    expect($$('.toast').filter((x) => x.textContent?.includes(why)).length).toBeGreaterThan(0);
    await screen.findByLabelText('단어명 3행');
    expect($$('#gb tr.gr')).toHaveLength(3);
    paste(cell('단어명'), '가\tGA\n');
    expect($('#paste-banner')).toBeNull();
    fireEvent.click($('#mode [data-mode="edit"]')!);
    await waitFor(() => expect($('#b-pick')!.getAttribute('aria-disabled')).toBe('true'));
    fireEvent.click($('#b-pick')!);
    await waitFor(() => expect($$('#eres input[type="checkbox"]').length).toBeGreaterThan(0));
    expect($$<HTMLInputElement>('#eres input[type="checkbox"]').every((x) => x.disabled)).toBe(true);
  });
});

describe('직접 등록 — 붙여넣기 안내', () => {
  it('[SC-11][BH-dict-grid-050][BH-dict-grid-051][BH-dict-grid-053][BH-dict-grid-056] 목록 값 변환 · 넘친 칸 · 노란 안내 · [× 닫기]', async () => {
    open();
    await ready();
    tab('word'); // 첫 탭은 도메인분류(목업 fresh — F-1325) → 단어 탭으로
    paste(cell('형식단어'), 'y\n아니오\n모름');
    await waitFor(() => expect($('#paste-t')!.textContent).toBe('3행 붙임 · 선택 값 오류 1칸 — 목록에 없는 값은 그대로 두고 오류로 표시했습니다'));
    expect($('#paste-banner')!.className).toBe('banner warning');
    expect([cell('형식단어').value, cell('형식단어', 2).value, cell('형식단어', 3).value]).toEqual(['Y', 'N', '모름']);
    expect($('#b-paste-err')).not.toBeNull();
    fireEvent.click($('#b-paste-err')!);
    expect(document.activeElement).toBe(cell('형식단어', 3));
    fireEvent.click($('#b-paste-x')!);
    expect($('#paste-banner')).toBeNull();
    expect(cell('형식단어', 3).value).toBe('모름');
    paste(cell('설명', 2), '설명값\t넘침1\t넘침2\t넘침3\t넘침4');
    await waitFor(() => expect($('#paste-t')!.textContent).toContain('범위를 넘친 4칸(‘넘침1’, ‘넘침2’, ‘넘침3’ 외 1) — 표의 마지막 열을 넘어 넣지 않았습니다'));
    // 한 줄 글(탭 · 줄바꿈 없음)은 그냥 붙는다
    fireEvent.click($('#b-paste-x')!);
    paste(cell('단어명'), '한줄');
    expect($('#paste-banner')).toBeNull();
  });
  it('[SC-11][BH-dict-grid-054] 오류 칸이 없으면 [첫 오류로]가 없다 · 용어 탭 붙여넣기는 바로 분석', async () => {
    open();
    await ready();
    tab('term');
    paste(cell('용어명'), '고객번호\tCUST_NO\t번호V20\n');
    await waitFor(() => expect($$('#gb .anl .wchip').map((x) => x.textContent)).toEqual(['고객CUST', '번호NO']));
    expect(cell('영문약어명').value).toBe('CUST_NO');
    expect($('#paste-banner')!.className).toBe('banner info');
    await waitFor(() => expect($('#b-paste-err')).toBeNull());
    tab('domain');
    paste(cell('타입'), '날짜\n숫자\n');
    await waitFor(() => expect([cell('타입').value, cell('타입', 2).value]).toEqual(['D', 'N']));
    expect(cell('길이').disabled).toBe(true);
    expect($$('#gb tr.gr .calc').slice(0, 2).map((x) => x.textContent)).toEqual(['D', 'DATE']);
  });
});

describe('직접 등록 — 바구니 표', () => {
  it('[SC-11][BH-dict-grid-081][BH-dict-grid-082][BH-dict-grid-083][BH-dict-grid-084] 빈 바구니 안내 · 새 행 반영 · 보기 바꾸기 · [다시 불러오기] + 실행 취소', async () => {
    open('/dict-grid?mode=basket');
    await screen.findByText('바구니가 비어 있습니다');
    expect($('#bk-t')!.textContent).toBe('바구니가 비어 있습니다 — 표에 새로 쓴 뒤 [바구니에 반영]하면 담깁니다');
    expect($('#b-send-t')!.textContent).toBe('바구니에 반영 (0)');
    expect($('#b-send')!.getAttribute('aria-disabled')).toBeNull();
    tab('word'); // 첫 탭은 도메인분류(목업 fresh — F-1325) → 단어 탭으로
    await screen.findByLabelText('단어명 1행'); // 빈 표에는 빈 행 3개가 곧 붙는다
    type('단어명', '제출');
    type('영문약어명', 'SBMT');
    await waitFor(() => expect($('#b-send-t')!.textContent).toBe('바구니에 반영 (1)'));
    expect($('#cnt')!.textContent).toContain('바구니 표 · 정상 1');
    fireEvent.click($('#b-send')!);
    await waitFor(() => expect(bk().map((x) => x.name)).toEqual(['제출']));
    expect(toastText()).toContain('바구니에 반영했습니다 — 고침 0 · 새로 1 · 뺌 0');
    await screen.findByText('바구니 1건을 표로 열었습니다');
    expect($$('#bview button').map((b) => b.textContent)).toEqual(['추가 항목 1', '변경 항목 0']);
    type('영문명', 'Submit');
    fireEvent.click($('#b-bk-reload')!);
    await waitFor(() => expect(toastText()).toContain('바구니를 다시 불러왔습니다 — 반영하지 않은 표의 고침은 버렸습니다'));
    await waitFor(() => expect(cell('영문명').value).toBe(''));
    fireEvent.click(toastBtn('실행 취소'));
    await waitFor(() => expect(cell('영문명').value).toBe('Submit'));
    fireEvent.click($('#bview [data-v="edit"]')!);
    await screen.findByText(/위에서 검색해 고칠 단어를 고르고/);
    // 바구니 표의 고치기 보기에서 찾아 넣기
    fireEvent.click(await screen.findByLabelText('고객 선택'));
    fireEvent.click($('#b-pick')!);
    await waitFor(() => expect(toastText()).toContain('1건을 고칠 행으로 넣었습니다 — 바꾼 칸만 변경 신청이 됩니다 · [바구니에 반영]하면 바구니에 더해집니다'));
    type('설명', '바뀜');
    fireEvent.click($('#b-send')!);
    await waitFor(() => expect(bk().map((x) => x.op)).toEqual(['add', 'change']));
    fireEvent.click($('#mode [data-mode="new"]')!);
    fireEvent.click($('#mode [data-mode="basket"]')!);
    await waitFor(() => expect($('#crumb')!.textContent).toBe('기관 사전 · 바구니 표 편집'));
  });
  it('[SC-11][BH-dict-grid-081][BH-dict-grid-084] 표에 보이지 않는 행은 그대로 · 행을 지우면 반영 때 빠짐 · 오류 행은 원래 내용 유지', async () => {
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [word('k1', '에이'), word('k2', '비'), { key: 'k9', kind: 'word', op: 'retire', id: 'W-2', ver: 1, name: '번호' }] }, new Date());
    open('/dict-grid?mode=basket', 'tmod', (b) => ({ status: 200, body: { results: b.items.map((it) => ({ key: it.key, problems: it.name === '나쁨' ? [{ f: 'name', lvl: 'block', msg: '허용되지 않은 문자' }] : [] })) } }));
    await screen.findByText('바구니 2건을 표로 열었습니다');
    tab('word'); // 첫 탭은 도메인분류(목업 fresh — F-1325) → 단어 탭으로
    expect($('#bk-t')!.textContent).toContain('표에 보이지 않는 1건(사용 중지 · 삭제 · 자동 연쇄 용어 변경 등)은 그대로 둡니다');
    fireEvent.click(screen.getAllByRole('button', { name: '행 삭제' })[1]!);
    expect(toastText()).toContain('2행을 지웠습니다 — [바구니에 반영]하면 바구니에서도 빠집니다');
    type('단어명', '나쁨');
    await waitFor(() => expect(st()).toBe('오류 1'));
    fireEvent.click($('#b-send')!);
    await waitFor(() => expect(bk().map((x) => x.key)).toEqual(['k1', 'k9']));
    expect(bk()[0]!.name).toBe('에이');
    expect(toastText()).toContain('고침 0 · 새로 0 · 뺌 1 · 오류 1행은 바구니의 원래 내용 유지');
  });
});

describe('직접 등록 — 기존 항목 고치기', () => {
  it('[SC-11][BH-dict-grid-064][BH-dict-grid-065][BH-dict-grid-067][BH-dict-grid-072][BH-dict-grid-073] 종류 거르기 · 체크 고르기 · ‘추가됨’ · 연쇄 용어 안내 · [목록에서 빼기]', async () => {
    open('/dict-grid?mode=edit');
    await ready();
    expect($$('#qk option').map((o) => o.textContent)).toEqual(['전체 종류', '단어', '용어', '엔터티 용어', '도메인', '코드 · 코드값']);
    expect($$('.eres thead th').map((x) => x.textContent)).toEqual(['', 'ID', '종류', '이름', '영문약어명', '사용처', '']);
    await screen.findByLabelText('고객 선택');
    fireEvent.click($('#b-pick')!);
    expect(toastText()).toContain('찾기 결과에서 고칠 항목을 고르세요');
    fireEvent.click(screen.getByLabelText('고객 선택'));
    fireEvent.click(screen.getByLabelText('번호 선택'));
    expect($('#b-pick')!.textContent).toBe('고칠 항목 추가 (2)');
    fireEvent.click(screen.getByLabelText('번호 선택'));
    expect($('#b-pick')!.textContent).toBe('고칠 항목 추가 (1)');
    fireEvent.click($('#b-pick')!);
    await waitFor(() => expect($$('#gb tr.gr')).toHaveLength(1));
    expect(toastText()).toContain('1건을 고칠 행으로 넣었습니다 — 바꾼 칸만 변경 신청이 됩니다');
    expect($('#eres .badge.b-info')!.textContent).toBe('추가됨');
    expect(screen.getByLabelText<HTMLInputElement>('고객 선택').disabled).toBe(true);
    expect(st()).toBe('변경 없음');
    // 단어 약어를 바꾸면 그 단어를 쓰는 용어도 함께
    type('영문약어명', 'CST');
    await waitFor(() => expect($('#gb .anl')!.textContent).toBe('이 단어를 쓰는 용어 1건도 함께 바뀝니다 — 같은 신청에 자동으로 들어갑니다고객번호CUST_NO → CST_NO'));
    type('단어명', '손님');
    await waitFor(() => expect($$('#gb .msg.wn').map((x) => x.textContent)).toContain('단어명 과거 이름으로 남습니다 · 사용처 1곳 재검토'));
    expect($('#gb .anl .wchip')!.textContent).toBe('고객번호 → 손님번호CUST_NO → CST_NO');
    // 종류 거르기 — 코드는 공통 원문이라 보기만
    fireEvent.change($('#qk')!, { target: { value: 'code' } });
    await waitFor(() => expect($('#eres .badge.b-end')!.textContent).toBe('조회 전용'));
    expect(screen.getByLabelText<HTMLInputElement>('상태코드 선택').disabled).toBe(true);
    fireEvent.change($('#qk')!, { target: { value: 'entity' } });
    await waitFor(() => expect($('#eres')!.textContent).toBe('필터에 맞는 고칠 수 있는 항목이 없습니다 (신청 중 · 공통 · 삭제 보관 제외)'));
    tab('term');
    await waitFor(() => expect(($('#qk') as unknown as HTMLSelectElement).value).toBe('term'));
    tab('word');
    fireEvent.click(screen.getByRole('button', { name: '목록에서 빼기' }));
    await screen.findByText(/위에서 검색해 고칠 단어를 고르고 \[고칠 항목 추가\]를 누르세요/);
  });
  it('[SC-11][BH-dict-grid-074][BH-dict-grid-052] ?ids= — 고칠 수 없는 항목은 이유와 함께 알림 · 행이 모자란 붙여넣기는 넣지 않고 안내', async () => {
    open('/dict-grid?ids=W-1,C-9,T-1&tab=word');
    await ready();
    await waitFor(() => expect(toastText()).toContain('고칠 수 없는 항목은 넣지 않았습니다: C-9(없음)'));
    await waitFor(() => expect($('#ktabs [data-k="word"]')!.getAttribute('aria-selected')).toBe('true'));
    expect($('#ktabs [data-k="term"] .n')!.textContent).toBe('1');
    paste(await screen.findByLabelText('설명 1행'), '첫 줄\t\n둘째 줄\t\n셋째 줄\t');
    await waitFor(() => expect($('#paste-t')!.textContent).toContain('고칠 행이 모자라 넣지 못한 2행(‘둘째 줄’, ‘셋째 줄’) — 고칠 항목을 먼저 추가하세요'));
    expect(cell('설명').value).toBe('첫 줄');
    expect($('#cnt')!.textContent).toContain('변경 행 · 정상 1');
    fireEvent.click($('#b-clear')!);
    expect(toastText()).toContain('고치기 목록을 비웠습니다');
    fireEvent.click(toastBtn('실행 취소'));
    await waitFor(() => expect($$('#gb tr.gr')).toHaveLength(1));
  });
});
