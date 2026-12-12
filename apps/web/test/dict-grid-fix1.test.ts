// @vitest-environment jsdom
// T-P2-G6F04 수정 1 — 리뷰 지적 02 ~ 08의 회귀 시험: 계정이 바뀌면 초안을 새 계정 키에 쓰지 않음(02) · 고친 행만 바구니에 반영(03) ·
// 늦게 온 응답이 지금 화면을 바꾸지 않음(04) · 조회 전용은 초안을 못 바꾸고 검사 요청 없음(05) · 서버 판정이 끝난 결과로 담기(06) ·
// 진행 중 신청 항목은 고칠 수 없음(07) · 주소의 ?tab= · ?mode= 가 ?ids= 보다 우선(08)
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, configure, fireEvent, screen, waitFor } from '@testing-library/react';
import type { DictItemDetail, DictSearchItem } from '@neodb/api-client';
import { permOf } from '@neodb/rules';
import { renderApp, type Responder } from './render';
import { fakeAuth } from './authServer';
import { meOf } from './fixtures';
import { detailOf, fakeDict, searchItem } from './dictServer';
import { fakeRequest } from './dictRequestServer';
import { ME_QUERY_KEY } from '../src/session/SessionGate';
import { EMPTY_BASKET, readBasket, writeBasket, type BasketRow } from '../src/pages/dictionary/request/basket';
import { bkSetOf, blankRow, editable, freshState, rowSig } from '../src/pages/dict-grid/grid';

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
  searchItem({ id: 'T-1', kind: 'term', name: '고객번호', abbr: 'CUST_NO', domainName: '번호V20', ver: 3 }),
];
const DETAILS: DictItemDetail[] = [detailOf('word', { id: 'W-1', name: '고객', abbr: 'CUST', ver: 2 }), detailOf('word', { id: 'W-2', ver: 1, pending: PEND }), detailOf('term', { id: 'T-1', ver: 3 })];
type Check = NonNullable<ReturnType<typeof fakeRequest>['check']>;
const PASS: Check = (b) => ({ status: 200, body: { results: b.items.map((it) => ({ key: it.key, problems: [] })) } });
function open(path = '/dict-grid', o: { id?: string; check?: Check; meNow?: () => string } = {}) {
  const auth = fakeAuth(meOf(o.id ?? 'tmod'));
  const authR: Responder = (url, init) => (o.meNow && new URL(url, 'http://x').pathname === '/api/v1/auth/me' ? { status: 200, body: meOf(o.meNow()) } : auth.responder(url, init));
  const d = fakeDict({ responder: authR }, ITEMS, DETAILS);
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
const stored = (id: string) => localStorage.getItem(`neodb-grid-${id}`) ?? '';
const tick = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));

describe('[TPG6F04-02] 계정이 바뀌면 초안이 새 계정 키로 넘어가지 않는다', () => {
  it('[TPG6F04-02][SC-11][BH-dict-grid-004] 같은 경로에서 /auth/me가 다른 계정을 주면 새 계정 저장본으로 다시 시작 · 이전 계정 키는 그대로', async () => {
    let who = 'tmod';
    const { view } = open('/dict-grid', { meNow: () => who });
    await ready();
    tab('word'); // 첫 탭은 도메인분류(목업 fresh — F-1325) → 단어 탭으로
    type('단어명', '비밀초안');
    await waitFor(() => expect(stored('tmod')).toContain('비밀초안'));
    who = 'tda';
    await act(() => view.queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY }));
    // 새 계정 = 새 상태 — 첫 탭 도메인분류(목업 fresh — F-1325) → 단어 탭으로
    await waitFor(() => expect($('#ktabs [data-k="class"]')!.getAttribute('aria-selected')).toBe('true'));
    tab('word');
    await waitFor(() => expect(cell('단어명').value).toBe(''));
    await tick(50);
    expect(stored('tda')).not.toContain('비밀초안');
    expect(stored('tmod')).toContain('비밀초안');
    expect($('#restore-banner')).toBeNull();
  });
});

describe('[TPG6F04-03] 바구니 반영은 표에서 실제로 고친 행만', () => {
  it('[TPG6F04-03][BH-dict-grid-084] 불러올 때 값 서명 — 고치지 않은 행은 같고 고치면 달라진다', () => {
    const B = bkSetOf([word('k1', '에이'), { key: 'k3', kind: 'word', op: 'change', id: 'W-1', ver: 2, name: '고객', chg: { 설명: ['a', '손님'] } }], 'at', undefined, new Map([['W-1', DETAILS[0]!]]));
    expect(B.base).toEqual({ k1: rowSig(B.rows.word[0]!), k3: rowSig(B.edit[0]!) });
    B.rows.word[0]!.v.eng = 'A';
    B.edit[0]!.cur['설명'] = '다름';
    expect(B.base!.k1).not.toBe(rowSig(B.rows.word[0]!));
    expect(B.base!.k3).not.toBe(rowSig(B.edit[0]!));
    expect(rowSig(blankRow('word'))).toBe(JSON.stringify({ fmt: 'N', scope: '공통' }));
    expect(freshState().bk).toBeNull();
  });
  it('[TPG6F04-03][SC-11][BH-dict-grid-084] 다른 탭에서 고친 행은 표에서 손대지 않았으면 덮어쓰지 않는다 · 표에서 고친 행만 바뀐다', async () => {
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [word('k1', '에이'), word('k2', '비')] }, new Date());
    open('/dict-grid?mode=basket');
    await screen.findByText('바구니 2건을 표로 열었습니다');
    tab('word'); // 첫 탭은 도메인분류(목업 fresh — F-1325) → 단어 탭으로
    // 다른 탭이 k1의 약어를 고쳤다
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [word('k1', '에이', 'ZZ'), word('k2', '비')] }, new Date());
    type('영문명', 'Bee', 2);
    await waitFor(() => expect($('#b-send-t')!.textContent).toBe('바구니에 반영 (2)'));
    fireEvent.click($('#b-send')!);
    await waitFor(() => expect(toastText()).toContain('바구니에 반영했습니다 — 고침 1 · 새로 0 · 뺌 0'));
    expect(bk().map((x) => [x.key, x.abbr, x.vals?.eng ?? ''])).toEqual([
      ['k1', 'ZZ', ''],
      ['k2', 'AB', 'Bee'],
    ]);
  });
});

describe('[TPG6F04-04] 늦게 온 응답이 지금 화면을 바꾸지 않는다', () => {
  it('[TPG6F04-04][SC-11][BH-dict-grid-006] 바구니 상세가 늦게 와도 그사이 고른 작성 방식을 되돌리지 않는다', async () => {
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [{ key: 'k3', kind: 'word', op: 'change', id: 'W-1', ver: 2, name: '고객', chg: { 설명: ['a', '손님'] } }] }, new Date());
    const { d } = open();
    await ready();
    tab('word'); // 첫 탭은 도메인분류(목업 fresh — F-1325) → 단어 탭으로
    await screen.findByLabelText('단어명 3행');
    const slow = later<Ans>();
    d.queue.item = [slow.p];
    fireEvent.click($('#mode [data-mode="basket"]')!);
    await tick(20);
    fireEvent.click($('#mode [data-mode="new"]')!);
    type('단어명', '쓰는중');
    await act(async () => slow.open({ status: 200, body: DETAILS[0] }));
    await tick(30);
    expect($('#crumb')!.textContent).toBe('기관 사전 · 신규 작성');
    expect(cell('단어명').value).toBe('쓰는중');
    // 다시 누르면 열린다
    fireEvent.click($('#mode [data-mode="basket"]')!);
    await waitFor(() => expect($('#crumb')!.textContent).toBe('기관 사전 · 바구니 표 편집'));
  });
  it('[TPG6F04-04][SC-11][BH-dict-grid-074] ?ids= 상세가 늦게 와도 그사이 바꾼 작성 방식 · 탭을 되돌리지 않고 고칠 목록에만 넣는다', async () => {
    const slow = later<Ans>();
    const auth = fakeAuth(meOf('tmod'));
    const d = fakeDict(auth, ITEMS, DETAILS);
    d.queue.item = [slow.p];
    const r = fakeRequest(d.responder);
    r.check = PASS;
    renderApp('/dict-grid?ids=T-1', r.responder);
    await ready();
    expect($('#crumb')!.textContent).toBe('기관 사전 · 기존 항목 고치기');
    fireEvent.click($('#mode [data-mode="new"]')!);
    await screen.findByLabelText('단어명 1행');
    type('단어명', '쓰는중');
    await act(async () => slow.open({ status: 200, body: DETAILS[2] }));
    await tick(30);
    expect($('#crumb')!.textContent).toBe('기관 사전 · 신규 작성');
    expect($('#ktabs [data-k="word"]')!.getAttribute('aria-selected')).toBe('true');
    expect(cell('단어명').value).toBe('쓰는중');
    fireEvent.click($('#mode [data-mode="edit"]')!);
    await waitFor(() => expect($('#ktabs [data-k="term"] .n')!.textContent).toBe('1'));
  });
  it('[TPG6F04-04][SC-11][BH-dict-grid-081] 바구니를 읽는 동안에는 칸을 잠근다(읽기 전 표에 쓴 값이 덮이지 않게)', async () => {
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [{ key: 'k3', kind: 'word', op: 'change', id: 'W-1', ver: 2, name: '고객', chg: { 설명: ['a', '손님'] } }] }, new Date());
    const slow = later<Ans>();
    const d = fakeDict(fakeAuth(meOf('tmod')), ITEMS, DETAILS);
    d.queue.item = [slow.p];
    const r = fakeRequest(d.responder);
    r.check = PASS;
    renderApp('/dict-grid?mode=basket', r.responder);
    await ready();
    // 첫 탭은 도메인분류(목업 fresh — F-1325) — 읽는 동안 잠금은 지금 보이는 표(도메인분류)에서 확인
    await screen.findByLabelText('분류명 3행');
    expect($$<HTMLInputElement>('#gb .gi').every((x) => x.disabled)).toBe(true);
    await act(async () => slow.open({ status: 200, body: DETAILS[0] }));
    await screen.findByText('바구니 1건을 표로 열었습니다');
    tab('word'); // 담긴 단어 행은 단어 탭에
    expect(cell('설명').disabled).toBe(false);
  });
});

describe('[TPG6F04-05] 조회 전용 — 저장 초안을 바꾸지 못하고 검사 요청을 보내지 않는다', () => {
  it('[TPG6F04-05][SC-11][BH-dict-grid-003][BH-dict-grid-005] [비우기]는 흐리게 + 이유, 초안은 그대로, dictionaryCheckItems 0회', async () => {
    const s = freshState();
    s.rows.word.push({ rid: 'r1', v: { fmt: 'N', scope: '공통', name: '남은초안', abbr: 'LEFT' } });
    localStorage.setItem('neodb-grid-tview', JSON.stringify(s));
    const { r } = open('/dict-grid', { id: 'tview' });
    await ready();
    expect($('#restore-t')!.textContent).toContain('이전에 쓰던 1행을 불러왔습니다');
    tab('word'); // 첫 탭은 도메인분류(목업 fresh — F-1325) → 단어 탭으로
    const b = $('#b-restore-clear')!;
    expect(b.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(b);
    expect(toastText()).toContain(`조회 전용 — 사전 신청 권한(${permOf('dict.request').n})이 없습니다`);
    await tick(400);
    expect(cell('단어명').value).toBe('남은초안');
    expect(stored('tview')).toContain('남은초안');
    expect($('#restore-banner')).not.toBeNull();
    expect(r.checks).toHaveLength(0);
  });
});

describe('[TPG6F04-06] 담기 · 반영은 최신 입력에 대한 서버 판정이 끝난 결과로', () => {
  it('[TPG6F04-06][SC-11][BH-dict-grid-078][BH-dict-grid-079] 늦게 온 ‘막음’ 판정 — 기다렸다가 담지 않는다', async () => {
    const slow = later<Ans>();
    const { r } = open('/dict-grid', { check: () => slow.p });
    await ready();
    tab('word'); // 첫 탭은 도메인분류(목업 fresh — F-1325) → 단어 탭으로
    type('단어명', '제출');
    type('영문약어명', 'SBMT');
    fireEvent.click($('#b-send')!);
    await tick(300);
    expect(bk()).toEqual([]);
    const body = r.checks[r.checks.length - 1]!;
    await act(async () => slow.open({ status: 200, body: { results: body.items.map((it) => ({ key: it.key, problems: [{ f: 'name', lvl: 'block', msg: "같은 이름 '제출'이 사전에 있음" }] })) } }));
    await waitFor(() => expect(toastText()).toContain('담을 행이 없습니다 — 오류 1행을 먼저 고치세요'));
    expect(bk()).toEqual([]);
    await waitFor(() => expect(cell('단어명').disabled).toBe(false)); // 담기지 않았으니 잠금이 풀린다
    expect($('#gb td.c-st')!.textContent).toBe('오류 1');
  });
  it('[TPG6F04-06][SC-11][BH-dict-grid-081] 담기가 판정을 기다리는 동안 칸 · 작성 방식을 잠그고, 끝난 뒤 연 바구니 표에는 담긴 행이 있다', async () => {
    const slow = later<Ans>();
    const { r } = open('/dict-grid', { check: () => slow.p });
    await ready();
    tab('word'); // 첫 탭은 도메인분류(목업 fresh — F-1325) → 단어 탭으로
    type('단어명', '제출');
    type('영문약어명', 'SBMT');
    fireEvent.click($('#b-send')!);
    await tick(250);
    expect($$<HTMLButtonElement>('#mode button').every((b) => b.disabled)).toBe(true);
    expect($$<HTMLInputElement>('#gb .gi').every((x) => x.disabled)).toBe(true);
    expect($('#crumb')!.textContent).toBe('기관 사전 · 신규 작성');
    const body = r.checks[r.checks.length - 1]!;
    await act(async () => slow.open(PASS(body) as Ans));
    await waitFor(() => expect($<HTMLButtonElement>('#mode [data-mode="basket"]')!.disabled).toBe(false));
    fireEvent.click($('#mode [data-mode="basket"]')!);
    await screen.findByText('바구니 1건을 표로 열었습니다');
    expect(bk().map((x) => x.name)).toEqual(['제출']);
    expect(cell('단어명').value).toBe('제출');
  });
  it('[TPG6F04-06][TPG6F04-R1-06][SC-11][BH-dict-grid-078] 판정을 기다리는 사이에는 칸 입력을 받지 않는다 — 요청 때 값 그대로 담긴다', async () => {
    const slow = later<Ans>();
    const { r } = open('/dict-grid', { check: () => slow.p });
    await ready();
    tab('word'); // 첫 탭은 도메인분류(목업 fresh — F-1325) → 단어 탭으로
    type('단어명', '제출');
    type('영문약어명', 'SBMT');
    fireEvent.click($('#b-send')!);
    await tick(20);
    type('영문약어명', 'SB');
    const body = r.checks[r.checks.length - 1]!;
    await act(async () => slow.open(PASS(body) as Ans));
    await waitFor(() => expect(bk().map((x) => [x.name, x.abbr])).toEqual([['제출', 'SBMT']]));
    expect(cell('영문약어명').value).toBe('SBMT');
  });
  it('[TPG6F04-06][SC-11][BH-dict-grid-078] 검사 요청이 실패하면 담지 않고 알린다', async () => {
    open('/dict-grid', { check: () => ({ status: 500, body: { code: 'SERVER_INTERNAL', message: 'x. y. z' } }) });
    await ready();
    tab('word'); // 첫 탭은 도메인분류(목업 fresh — F-1325) → 단어 탭으로
    type('단어명', '제출');
    type('영문약어명', 'SBMT');
    fireEvent.click($('#b-send')!);
    await waitFor(() => expect(toastText()).toContain('사전 검사를 하지 못했습니다 — 다시 시도하세요'));
    expect(bk()).toEqual([]);
    expect(cell('단어명').disabled).toBe(false);
  });
  it('[TPG6F04-06][SC-11][BH-dict-grid-084] 바구니 반영도 검사가 실패하면 하지 않는다', async () => {
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [word('k1', '에이')] }, new Date());
    open('/dict-grid?mode=basket', { check: () => ({ status: 500, body: { code: 'SERVER_INTERNAL', message: 'x. y. z' } }) });
    await screen.findByText('바구니 1건을 표로 열었습니다');
    tab('word'); // 첫 탭은 도메인분류(목업 fresh — F-1325) → 단어 탭으로
    type('영문약어명', 'NEW');
    fireEvent.click($('#b-send')!);
    await waitFor(() => expect(toastText()).toContain('사전 검사를 하지 못했습니다 — 다시 시도하세요'));
    expect(bk()[0]!.abbr).toBe('AB');
  });
});

describe('[TPG6F04-07] 고칠 수 없는 항목은 고칠 목록에 들어가지 않는다', () => {
  it('[TPG6F04-07][BH-dict-grid-064] 자격 함수 하나 — 진행 중 신청이 있으면 고칠 수 없다', () => {
    expect(editable({ src: 'org', ver: 1, kind: 'word', pending: [] })).toBe(true);
    expect(editable({ src: 'org', ver: 1, kind: 'word', pending: PEND })).toBe(false);
    expect(editable({ src: 'common', ver: 1, kind: 'word', pending: [] })).toBe(false);
  });
  it('[TPG6F04-07][SC-11][BH-dict-grid-074] ?ids= — 진행 중 신청 항목은 사유와 함께 빼고 나머지만', async () => {
    open('/dict-grid?ids=W-1,W-2');
    await ready();
    await waitFor(() => expect(toastText()).toContain('고칠 수 없는 항목은 넣지 않았습니다: W-2(REQ-2026-0009 신청 중)'));
    expect($$('#gb tr.gr')).toHaveLength(1);
    expect(cell('단어명').value).toBe('고객');
  });
  it('[TPG6F04-07][SC-11][BH-dict-grid-065][BH-dict-grid-066] 찾기 결과 — 진행 중 신청 항목은 보이지 않고 건수에도 들어가지 않는다', async () => {
    open('/dict-grid?mode=edit');
    await ready();
    await screen.findByLabelText('고객 선택');
    await waitFor(() => expect(screen.queryByLabelText('번호 선택')).toBeNull());
    expect($$('#eres tr input[type="checkbox"]')).toHaveLength(1);
    await waitFor(() => expect($('#list-live')!.textContent).toBe('1건'));
  });
});

describe('[TPG6F04-08] 주소에 명시한 탭 · 방식이 ?ids= 보다 우선', () => {
  it('[TPG6F04-08][SC-11][BH-dict-grid-075] ?ids=W-1&tab=term — 첫 ID(단어)와 달라도 용어 탭에 머문다', async () => {
    open('/dict-grid?ids=W-1&tab=term');
    await ready();
    await waitFor(() => expect($('#ktabs [data-k="word"] .n')!.textContent).toBe('1'));
    await tick(30);
    expect($('#ktabs [data-k="term"]')!.getAttribute('aria-selected')).toBe('true');
    expect(($('#qk') as unknown as HTMLSelectElement).value).toBe('term');
  });
  it('[TPG6F04-08][SC-11][BH-dict-grid-075] ?ids=W-1&mode=new — 고칠 목록에는 넣되 신규 작성으로 연다', async () => {
    open('/dict-grid?ids=T-1&mode=new');
    await ready();
    await tick(100);
    expect($('#crumb')!.textContent).toBe('기관 사전 · 신규 작성');
    fireEvent.click($('#mode [data-mode="edit"]')!);
    await waitFor(() => expect($('#ktabs [data-k="term"] .n')!.textContent).toBe('1'));
  });
  it('[TPG6F04-08][SC-11][BH-dict-grid-074] 탭을 명시하지 않으면 첫 ID의 종류 탭', async () => {
    open('/dict-grid?ids=T-1');
    await ready();
    await waitFor(() => expect($('#ktabs [data-k="term"]')!.getAttribute('aria-selected')).toBe('true'));
    expect(cell('용어명').value).toBe('고객번호');
  });
});
