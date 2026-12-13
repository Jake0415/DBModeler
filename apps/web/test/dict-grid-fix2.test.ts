// @vitest-environment jsdom
// T-P2-G6F04 수정 2 — 재리뷰 1 지적의 회귀 시험: 서명 없는 옛 바구니 표 저장본(R1-03) · 세대를 올리지 않던 길(R1-04) · [다시 불러오기] 권한(R1-05) ·
// 검사 중 행 바꾸기 · 처리 중 예외(R1-06) · 상세 조회 실패 · 넣을 때 다시 읽기(R1-07) · 500건 넘는 표 · 형식 상한을 넘는 행(R1-09) · 바구니 용어 약어(R1-10)
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, configure, fireEvent, screen, waitFor } from '@testing-library/react';
import { defaultCheckPolicy } from '@neodb/domain';
import type { DictItemDetail, DictSearchItem } from '@neodb/api-client';
import { permOf } from '@neodb/rules';
import { renderApp } from './render';
import { fakeAuth } from './authServer';
import { meOf } from './fixtures';
import { detailOf, fakeDict, searchItem } from './dictServer';
import { fakeRequest } from './dictRequestServer';
import { EMPTY_BASKET, readBasket, writeBasket, type BasketRow } from '../src/pages/dictionary/request/basket';
import { autoAbbr, bkSetOf, freshState, overLimit, rowFromItem, rowSig, untouched, usableBk, type BkSet, type GridRow, type GridState, type Lookup } from '../src/pages/dict-grid/grid';

configure({ asyncUtilTimeout: 4000 });
afterEach(() => cleanup());
beforeEach(() => localStorage.clear());

type Ans = { status: number; body?: unknown };
const later = <T,>() => {
  let open!: (v: T) => void;
  const p = new Promise<T>((r) => (open = r));
  return { p, open };
};
const PEND = [{ visible: true, docId: 'REQ-2026-0009', step: 'da', op: 'change', req: 'tda', reqName: '시험 DA' }];
const ITEMS: DictSearchItem[] = [
  searchItem({ id: 'W-1', kind: 'word', name: '고객', abbr: 'CUST', ver: 2 }),
  searchItem({ id: 'W-2', kind: 'word', name: '번호', abbr: 'NO', ver: 1 }),
  searchItem({ id: 'W-3', kind: 'word', name: '새말', abbr: 'NEW', ver: 1 }),
  searchItem({ id: 'T-1', kind: 'term', name: '고객번호', abbr: 'CUST_NO', domainName: '번호V20', ver: 3 }),
];
const W1 = detailOf('word', { id: 'W-1', name: '고객', abbr: 'CUST', ver: 2 });
const DETAILS: DictItemDetail[] = [W1, detailOf('word', { id: 'W-2', ver: 1 }), detailOf('term', { id: 'T-1', ver: 3 })];
type Check = NonNullable<ReturnType<typeof fakeRequest>['check']>;
const PASS: Check = (b) => ({ status: 200, body: { results: b.items.map((it) => ({ key: it.key, problems: [] })) } });
function open(path = '/dict-grid', o: { id?: string; check?: Check } = {}) {
  const d = fakeDict(fakeAuth(meOf(o.id ?? 'tmod')), ITEMS, DETAILS);
  const r = fakeRequest(d.responder);
  r.check = o.check ?? PASS;
  const view = renderApp(path, r.responder);
  return { d, r, view };
}
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s);
const $$ = <T extends Element = HTMLElement>(s: string) => [...document.querySelectorAll<T>(s)];
const cell = (label: string, row = 1) => screen.getByLabelText<HTMLInputElement>(`${label} ${row}행`);
const type = (label: string, v: string, row = 1) => fireEvent.change(cell(label, row), { target: { value: v } });
const toastText = () => $$('.toast').map((x) => x.textContent ?? '').join(' | ');
const ready = () => screen.findByRole('heading', { level: 1, name: '직접 등록' });
const tab = (k: string) => fireEvent.click(document.querySelector(`#ktabs [data-k="${k}"]`)!);
const bk = (id = 'tmod') => readBasket(localStorage, id).items;
const word = (key: string, name: string, abbr = 'AB'): BasketRow => ({ key, kind: 'word', op: 'add', name, abbr });
const store = (id: string, s: GridState) => localStorage.setItem(`neodb-grid-${id}`, JSON.stringify(s));
const stored = (id: string) => localStorage.getItem(`neodb-grid-${id}`) ?? '';
const tick = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));
const wrow = (rid: string, name: string, abbr: string): GridRow => ({ rid, v: { fmt: 'N', scope: '공통', name, abbr } });
/** 옛 코드가 남긴 저장본 꼴 — 행 서명(base)이 없다 */
const withoutBase = (B: BkSet): BkSet => JSON.parse(JSON.stringify({ ...B, base: undefined })) as BkSet;
const CHG: BasketRow = { key: 'k3', kind: 'word', op: 'change', id: 'W-1', ver: 2, name: '고객', chg: { 설명: ['a', '손님'] } };

describe('[TPG6F04-R1-03] 서명 없는 옛 바구니 표 저장본은 쓰지 않는다', () => {
  it('[TPG6F04-R1-03][BH-dict-grid-084] 서명이 없으면 쓸 수 없는 저장본 · 서명을 모르는 행은 고친 행으로 보지 않는다', () => {
    const B = bkSetOf([word('k1', '에이')], 'at', undefined, new Map());
    expect(usableBk(B)).toBe(true);
    const old = withoutBase(B);
    expect(usableBk(old)).toBe(false);
    expect(usableBk(null)).toBe(false);
    const r = B.rows.word[0]!;
    expect(untouched(B, r)).toBe(true);
    expect(untouched(old, r)).toBe(true); // 서명을 모름 → 바구니의 지금 값 유지
    r.v.eng = 'A';
    expect(untouched(B, r)).toBe(false);
    expect(untouched(B, { ...r, bkey: undefined })).toBe(false); // 표에 새로 쓴 행
  });
  it('[TPG6F04-R1-03][SC-11][BH-dict-grid-084] 옛 저장본(서명 없음)을 다시 열면 바구니에서 새로 읽고, 손대지 않은 행은 반영 때 덮어쓰지 않는다', async () => {
    // 옛 코드가 남긴 저장본: 바구니 시각은 같고(그래서 그대로 다시 쓰였다) 행 서명이 없으며 표의 값은 옛 값(OLD)
    const T0 = new Date('2026-12-09T00:00:00.000Z');
    const old = withoutBase(bkSetOf([word('k1', '에이', 'OLD')], T0.toISOString(), undefined, new Map()));
    store('tmod', { ...freshState(), mode: 'basket', bk: old });
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [word('k1', '에이', 'ZZ')] }, T0);
    open();
    await screen.findByText('바구니 1건을 표로 열었습니다');
    tab('word'); // 첫 탭은 도메인분류(목업 fresh — F-1325) → 단어 탭으로
    expect(cell('영문약어명').value).toBe('ZZ');
    fireEvent.click($('#b-send')!);
    await waitFor(() => expect(toastText()).toContain('바구니에 반영했습니다 — 고침 0 · 새로 0 · 뺌 0'));
    expect(bk()[0]!.abbr).toBe('ZZ');
  });
});

describe('[TPG6F04-R1-04] 화면 상태를 바꾸는 동작은 모두 편집 세대를 올린다', () => {
  it('[TPG6F04-R1-04][SC-11][BH-dict-grid-005] 바구니 상세를 기다리는 중 [비우기] — 늦은 응답이 바구니 방식으로 되돌리지 않는다', async () => {
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [CHG] }, new Date());
    const s = freshState();
    s.rows.word.push(wrow('r1', '남은초안', 'LEFT'));
    store('tmod', s);
    const { d } = open();
    await ready();
    const slow = later<Ans>();
    d.queue.item = [slow.p];
    fireEvent.click($('#mode [data-mode="basket"]')!);
    await tick(20);
    fireEvent.click($('#b-restore-clear')!);
    await act(async () => slow.open({ status: 200, body: W1 }));
    await tick(30);
    expect($('#crumb')!.textContent).toBe('기관 사전 · 신규 작성');
  });
  it('[TPG6F04-R1-04][SC-11][BH-dict-grid-074] ?ids= 상세를 기다리는 중 종류 탭만 바꿔도 늦은 응답이 탭을 덮지 않는다', async () => {
    const slow = later<Ans>();
    const d = fakeDict(fakeAuth(meOf('tmod')), ITEMS, DETAILS);
    d.queue.item = [slow.p];
    const r = fakeRequest(d.responder);
    r.check = PASS;
    renderApp('/dict-grid?ids=T-1', r.responder);
    await ready();
    fireEvent.click($('#ktabs [data-k="domain"]')!);
    await act(async () => slow.open({ status: 200, body: DETAILS[2] }));
    await waitFor(() => expect($('#ktabs [data-k="term"] .n')!.textContent).toBe('1'));
    expect($('#ktabs [data-k="domain"]')!.getAttribute('aria-selected')).toBe('true');
  });
});

describe('[TPG6F04-R1-05] 조회 전용은 저장된 미반영 표를 바꾸지 못한다', () => {
  it('[TPG6F04-R1-05][SC-11][BH-dict-grid-003][BH-dict-grid-083] [다시 불러오기]는 흐리게 + 이유, 저장본은 그대로', async () => {
    writeBasket(localStorage, 'tview', { ...EMPTY_BASKET, items: [word('k1', '에이')] }, new Date());
    const B = bkSetOf(bk('tview'), readBasket(localStorage, 'tview').at, undefined, new Map());
    B.rows.word[0]!.v.eng = '미반영';
    store('tview', { ...freshState(), mode: 'basket', bk: B });
    const before = stored('tview');
    open('/dict-grid', { id: 'tview' });
    await screen.findByText('바구니 1건을 표로 열었습니다');
    tab('word'); // 첫 탭은 도메인분류(목업 fresh — F-1325) → 단어 탭으로
    const b = $('#b-bk-reload')!;
    expect(b.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(b);
    expect(toastText()).toContain(`조회 전용 — 사전 신청 권한(${permOf('dict.request').n})이 없습니다`);
    await tick(100);
    expect(cell('영문명').value).toBe('미반영');
    fireEvent.click($('#mode [data-mode="new"]')!);
    await tick(50);
    expect(stored('tview')).toBe(before); // 조회 전용은 저장본에 아무것도 쓰지 않는다
  });
});

describe('[TPG6F04-R1-06] 검사 중에는 표를 바꾸지 못하고, 처리 중 예외도 알린 뒤 잠금을 푼다', () => {
  it('[TPG6F04-R1-06][SC-11][BH-dict-grid-078] 판정을 기다리는 동안 [행 삭제] · [모두 지우기]는 먹지 않는다 — 담긴 것 = 표에 남은 것', async () => {
    const slow = later<Ans>();
    const { r } = open('/dict-grid', { check: () => slow.p });
    await ready();
    tab('word'); // 첫 탭은 도메인분류(목업 fresh — F-1325) → 단어 탭으로
    type('단어명', '가나');
    type('영문약어명', 'GN');
    type('단어명', '다라', 2);
    type('영문약어명', 'DR', 2);
    fireEvent.click($('#b-send')!);
    await tick(250);
    const del = screen.getAllByRole<HTMLButtonElement>('button', { name: '행 삭제' })[1]!;
    expect([del.disabled, $<HTMLButtonElement>('#b-clear')!.disabled, $<HTMLButtonElement>('#b-add1')!.disabled]).toEqual([true, true, true]);
    fireEvent.click(del);
    fireEvent.click($('#b-clear')!);
    expect(toastText()).not.toContain('지웠습니다');
    expect(cell('단어명', 2).value).toBe('다라');
    const body = r.checks[r.checks.length - 1]!;
    await act(async () => slow.open(PASS(body) as Ans));
    await waitFor(() => expect(bk().map((x) => x.name)).toEqual(['가나', '다라']));
    expect($$('#gb tr.gr.locked')).toHaveLength(2);
  });
  it('[TPG6F04-R1-06][SC-11][BH-dict-grid-078] 응답을 처리하다 예외가 나면 알리고 잠금을 푼다', async () => {
    open('/dict-grid', { check: () => ({ status: 200, body: { nope: true } }) });
    await ready();
    tab('word'); // 첫 탭은 도메인분류(목업 fresh — F-1325) → 단어 탭으로
    type('단어명', '가나');
    type('영문약어명', 'GN');
    fireEvent.click($('#b-send')!);
    await waitFor(() => expect(toastText()).toContain('사전 검사를 하지 못했습니다 — 다시 시도하세요'));
    await waitFor(() => expect($<HTMLButtonElement>('#mode [data-mode="edit"]')!.disabled).toBe(false));
    expect(cell('단어명').disabled).toBe(false);
    expect(bk()).toEqual([]);
  });
});

describe('[TPG6F04-R1-07] 상세를 읽지 못한 항목은 고를 수 없고, 넣을 때 고른 항목만 다시 읽는다', () => {
  it('[TPG6F04-R1-07][SC-11][BH-dict-grid-065][BH-dict-grid-066] 상세 조회 실패 — 고를 수 없음 + 이유 · 건수에서 빠짐 · [다시 확인]으로 다시 시도', async () => {
    const { d } = open('/dict-grid?mode=edit');
    await ready();
    const ck = await screen.findByLabelText<HTMLInputElement>('새말 선택');
    expect(ck.disabled).toBe(true);
    expect(ck.closest('tr')!.textContent).toContain('확인 실패');
    await waitFor(() => expect($('#list-live')!.textContent).toBe('2건'));
    d.details['word/W-3'] = detailOf('word', { id: 'W-3', name: '새말', abbr: 'NEW', ver: 1 });
    fireEvent.click(screen.getByRole('button', { name: '새말 다시 확인' }));
    await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>('새말 선택').disabled).toBe(false));
    await waitFor(() => expect($('#list-live')!.textContent).toBe('3건'));
  });
  it('[TPG6F04-R1-07][SC-11][BH-dict-grid-068] [고칠 항목 추가] — 고른 항목의 상세를 다시 읽어 그사이 생긴 진행 중 신청을 뺀다', async () => {
    const { d } = open('/dict-grid?mode=edit');
    await ready();
    fireEvent.click(await screen.findByLabelText('고객 선택'));
    fireEvent.click(screen.getByLabelText('번호 선택'));
    const n = d.gets.length;
    d.details['word/W-1'] = { ...W1, pending: PEND };
    fireEvent.click($('#b-pick')!);
    await waitFor(() => expect(toastText()).toContain('고칠 수 없는 항목은 넣지 않았습니다: W-1(REQ-2026-0009 신청 중)'));
    await waitFor(() => expect($$('#gb tr.gr')).toHaveLength(1));
    expect(cell('단어명').value).toBe('번호');
    expect(d.gets.slice(n).sort()).toEqual(['word/W-1', 'word/W-2']); // 고른 항목만
  });
});

describe('[TPG6F04-R1-09] 서버 상한을 넘는 표도 정상 행은 처리한다', () => {
  it('[TPG6F04-R1-09][BH-dict-grid-079] 형식 상한(길이 · 개수)을 넘는 칸', () => {
    expect(overLimit({ name: 'x'.repeat(200), desc: 'y'.repeat(4000), syn: Array.from({ length: 50 }, () => 'z'.repeat(100)) })).toEqual([]);
    expect(overLimit({ name: 'x'.repeat(201) })).toEqual([{ f: 'name', lvl: 'block', msg: '200자까지 쓸 수 있습니다 — 지금 201자' }]);
    expect(overLimit({ name: '가', desc: 'y'.repeat(4001), dom: 'd'.repeat(101) }).map((p) => p.f)).toEqual(['desc', 'dom']);
    expect(overLimit({ name: '가', syn: Array.from({ length: 51 }, () => 'a') })).toEqual([{ f: 'syn', lvl: 'block', msg: '50개까지 쓸 수 있습니다 — 지금 51개' }]);
    expect(overLimit({ name: '가', forbid: ['b'.repeat(101)] })).toEqual([{ f: 'forbid', lvl: 'block', msg: '한 개에 100자까지 쓸 수 있습니다' }]);
  });
  it('[TPG6F04-R1-09][SC-11][BH-dict-grid-078] 501행 — 500건씩 나눠 검사하고 모두 담는다', { timeout: 40_000 }, async () => {
    const s = freshState();
    for (let i = 0; i < 501; i++) s.rows.word.push(wrow(`r${i}`, `대량${i}`, `BK${i}`));
    store('tmod', s);
    const sizes: number[] = [];
    open('/dict-grid', {
      check: (b) => {
        sizes.push(b.items.length);
        return b.items.length > 500 ? { status: 400, body: { code: 'VALIDATION_FORMAT', message: '검사하지 않았습니다. 항목은 한 번에 1 ~ 500건입니다. 나눠서 검사하세요', field: 'items' } } : PASS(b);
      },
    });
    await ready();
    await waitFor(() => expect($('#b-send-t')!.textContent).toBe('정상 행 바구니에 담기 (501)'), { timeout: 20_000 });
    fireEvent.click($('#b-send')!);
    // F-761 · F-830: 부하에서 500/501로 한 번씩 실패(재현 안 됨 — 동시 4 web 전체 · 이 파일 반복 모두 통과). 담기는 한 번에 동기로
    //   쓰이므로(addRows → localStorage) 빠진 1건은 그 순간 ‘err’ · ‘sent’ 판정이었다는 뜻 — 다음 실패에서 원인이 보이게 빠진 행 · 알림 · 검사 요청 크기를 남긴다.
    const missing = () => {
      const got = new Set(bk().map((x) => x.name));
      return Array.from({ length: 501 }, (_, i) => `대량${i}`).filter((n) => !got.has(n));
    };
    await waitFor(() => expect(bk(), `빠진 행 ${missing().slice(0, 5).join(',')} · 알림 ${toastText()} · 검사 요청 ${sizes.join('/')}`).toHaveLength(501), { timeout: 20_000 });
    expect(Math.max(...sizes)).toBeLessThanOrEqual(500);
  });
  it('[F-701][TPG6F04-R1-09][SC-11][BH-dict-grid-078] 501행 — 한 묶음만 실패해도 담지 않고, 두 번째 묶음의 막음 판정은 그 행에 붙어 그 행만 남는다', { timeout: 40_000 }, async () => {
    const s = freshState();
    for (let i = 0; i < 501; i++) s.rows.word.push(wrow(`r${i}`, `대량${i}`, `BK${i}`));
    store('tmod', s);
    let mode: 'fail' | 'block' = 'fail';
    const calls: Array<{ n: number; ok: boolean }> = [];
    open('/dict-grid', {
      check: (b) => {
        const second = b.items.some((it) => it.key === 'r500');
        // 첫 묶음(500건)은 늘 통과, 두 번째 묶음(1건 — r500)만 실패하거나 막음 판정
        const fail = second && mode === 'fail';
        calls.push({ n: b.items.length, ok: !fail });
        if (fail) return { status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } };
        if (second) return { status: 200, body: { results: b.items.map((it) => ({ key: it.key, problems: it.key === 'r500' ? [{ f: 'name', lvl: 'block', msg: '두 번째 묶음 막음' }] : [] })) } };
        return PASS(b);
      },
    });
    await ready();
    tab('word'); // 첫 탭은 도메인분류(목업 fresh — F-1325) → 단어 탭으로
    await waitFor(() => expect(calls.length).toBeGreaterThanOrEqual(2), { timeout: 20_000 });
    fireEvent.click($('#b-send')!);
    // 한 묶음만 실패 — 성공한 묶음(500건)도 담지 않는다
    await waitFor(() => expect(toastText()).toContain('사전 검사를 하지 못했습니다 — 다시 시도하세요'), { timeout: 20_000 });
    const bad = calls.filter((c) => !c.ok).map((c) => c.n);
    expect(bad.length).toBeGreaterThanOrEqual(2); // 배경 검사 · 담기 때 검사 — 실패는 언제나 두 번째 묶음(1건)뿐
    expect(bad.every((n) => n === 1)).toBe(true);
    expect(calls.filter((c) => c.ok).every((c) => c.n === 500)).toBe(true);
    expect(bk()).toHaveLength(0);
    // 이번에는 두 번째 묶음이 r500을 막는다 — 그 행만 남고 나머지 500건은 담긴다
    mode = 'block';
    fireEvent.click($('#b-send')!);
    await waitFor(() => expect(bk()).toHaveLength(500), { timeout: 20_000 });
    expect(bk().map((x) => x.name)).not.toContain('대량500');
    expect(toastText()).toContain('500건을 바구니에 담았습니다 · 오류 1행은 남겨 두었습니다');
    await waitFor(() => expect($$('#gb tr.gr td.c-st').map((x) => x.textContent).filter((t) => t?.startsWith('오류'))).toEqual(['오류 1']));
    expect($('#gb .msg.er')!.textContent).toContain('두 번째 묶음 막음');
  });
  it('[TPG6F04-R1-09][SC-11][BH-dict-grid-078][BH-dict-grid-079] 상한을 넘는 행은 보내지 않고 그 행만 오류 — 정상 행은 담긴다', async () => {
    const long = 'x'.repeat(201);
    const s = freshState();
    s.rows.word.push(wrow('r1', '정상', 'OK'), wrow('r2', '정상둘', 'OKB'));
    s.rows.word[1]!.v.eng = long;
    store('tmod', s);
    const sent: string[][] = [];
    open('/dict-grid', {
      check: (b) => {
        sent.push(b.items.map((it) => it.name));
        return b.items.some((it) => (it.eng ?? '').length > 200) ? { status: 400, body: { code: 'VALIDATION_FORMAT', message: 'x. y. z', field: 'items[1].eng' } } : PASS(b);
      },
    });
    await ready();
    tab('word'); // 첫 탭은 도메인분류(목업 fresh — F-1325) → 단어 탭으로
    await waitFor(() => expect($$('#gb tr.gr td.c-st').map((x) => x.textContent)).toEqual(['정상', '오류 1']));
    expect($('#gb .msg.er')!.textContent).toBe('영문명 200자까지 쓸 수 있습니다 — 지금 201자');
    fireEvent.click($('#b-send')!);
    await waitFor(() => expect(bk().map((x) => x.name)).toEqual(['정상']));
    expect(toastText()).toContain('1건을 바구니에 담았습니다 · 오류 1행은 남겨 두었습니다');
    expect(sent.flat()).not.toContain('정상둘');
  });
});

describe('[TPG6F04-R1-10] 바구니에서 연 용어의 약어', () => {
  const POL = defaultCheckPolicy();
  const lk: Lookup = {
    pol: POL,
    words: new Map([
      ['고객', { abbr: 'CUST', ok: true }],
      ['번호', { abbr: 'NO', ok: true }],
    ]),
    wordCls: new Map(),
    fmtWords: new Set(),
    domains: [],
    domUse: new Map(),
    basket: [],
    scopes: [],
  };
  const SEP = POL.naming.sep;
  const term = (abbr: string): BasketRow => ({ key: 't', kind: 'term', op: 'add', name: '고객번호', abbr, dom: '번호V20' });
  it('[TPG6F04-R1-10][BH-dict-grid-021] 불러온 약어가 단어 조합과 같으면 용어명을 고칠 때 새 약어를 따라가고, 직접 넣은 약어는 그대로', () => {
    const auto = rowFromItem(term(`CUST${SEP}NO`))!;
    expect(auto.abbrT).toBeUndefined();
    expect(auto.ld).toEqual({ name: '고객번호', abbr: `CUST${SEP}NO` });
    // 손대지 않은 행은 건드리지 않는다(서명이 그대로 — 고친 행이 되지 않음)
    const sig = rowSig(auto);
    expect(autoAbbr(auto, new Map(), lk, SEP)).toBeNull();
    expect(rowSig(auto)).toBe(sig);
    auto.v.name = '고객';
    auto.an = '고객';
    expect(autoAbbr(auto, new Map(), lk, SEP)).toBe('CUST');
    const own = rowFromItem(term('MY_OWN'))!;
    own.v.name = '고객';
    own.an = '고객';
    expect(autoAbbr(own, new Map(), lk, SEP)).toBeNull();
    // 새로 쓴 행 — 분석이 끝난 이름의 조합, 이름을 비우면 약어도 비움, 직접 쓴 약어는 그대로
    const fresh: GridRow = { rid: 'n', v: { name: '고객번호' }, an: '고객번호' };
    expect(autoAbbr(fresh, new Map(), lk, SEP)).toBe(`CUST${SEP}NO`);
    expect(autoAbbr({ ...fresh, an: '고객' }, new Map(), lk, SEP)).toBeNull();
    expect(autoAbbr({ rid: 'n', v: { name: ' ' } }, new Map(), lk, SEP)).toBe('');
    expect(autoAbbr({ ...fresh, abbrT: true }, new Map(), lk, SEP)).toBeNull();
  });
  it('[TPG6F04-R1-10][SC-11][BH-dict-grid-021][BH-dict-grid-084] 바구니 표에서 용어명을 고치면 약어가 따라가고, 손대지 않은 용어는 반영해도 그대로', async () => {
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [term('CUST_NO'), { ...term('MY_OWN'), key: 't2', name: '번호고객' }] }, new Date());
    open('/dict-grid?mode=basket&tab=term');
    await screen.findByText('바구니 2건을 표로 열었습니다');
    await waitFor(() => expect($$('#gb .anl').length).toBe(2));
    expect([cell('영문약어명').value, cell('영문약어명', 2).value]).toEqual(['CUST_NO', 'MY_OWN']);
    type('용어명', '고객');
    await waitFor(() => expect(cell('영문약어명').value).toBe('CUST'));
    expect(cell('영문약어명', 2).value).toBe('MY_OWN');
  });
});
