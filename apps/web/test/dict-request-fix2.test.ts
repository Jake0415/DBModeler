// @vitest-environment jsdom
// T-P2-204 수정 2(재리뷰 1) — 수정 1이 덜 막은 경로의 회귀 시험: 제출 성공 뒤 사유 · 직접 등록 담기(R1-01) · 마지막 대기 뒤 서명 재비교(R1-02) ·
// 미리 검사 상태 목록 · 자동 검사 401(R1-03) · 필터 안 선택 건수 · 10,000건 상한(R1-04) · 상세 확인 실패 제외(R1-05) · 바구니 반영 경합 · 규칙(R1-06)
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { DictCheckRequest, DictSearchItem } from '@neodb/api-client';
import { renderApp, type Responder } from './render';
import { fakeAuth } from './authServer';
import { meOf } from './fixtures';
import { detailOf, fakeDict, loadedRows, searchItem } from './dictServer';
import { createdDoc, fakeRequest } from './dictRequestServer';
import { renderPanel } from './panelHarness';
import { rulesCheckPort } from '../src/pages/dictionary/request/check';
import { EMPTY_BASKET, basketStorageKey, readBasket, writeBasket, type BasketRow } from '../src/pages/dictionary/request/basket';
import { reflectBasket, type Built } from '../src/pages/dict-grid/grid';

configure({ asyncUtilTimeout: 4000 });
afterEach(() => cleanup());
beforeEach(() => localStorage.clear());

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const bk = () => readBasket(localStorage, 'tmod');
const names = () => bk().items.map((x) => x.name);
const toastText = () => [...document.querySelectorAll('.toast')].map((t) => t.textContent ?? '').join(' | ');
type Ans = { status: number; body?: unknown };
function later<T>() {
  let open!: (v: T) => void;
  const p = new Promise<T>((r) => (open = r));
  return { p, open };
}
/** 다른 탭이 바구니를 바꿈(storage 이벤트까지) */
const otherTab = (fn: (b: ReturnType<typeof bk>) => ReturnType<typeof bk>) =>
  act(() => {
    writeBasket(localStorage, 'tmod', fn(bk()), new Date());
    window.dispatchEvent(new StorageEvent('storage', { key: basketStorageKey('tmod') }));
  });
/** 이벤트가 아직 오지 않은 저장(같은 순간 다른 탭이 씀) */
const silentWrite = (items: BasketRow[]) => writeBasket(localStorage, 'tmod', { ...bk(), items }, new Date());
const word = (key: string, name: string, abbr = 'AB'): BasketRow => ({ key, kind: 'word', op: 'add', name, abbr });
const loc = () => screen.getByTestId('location').textContent ?? '';

function panel(items: BasketRow[], opts: { me?: () => Ans | Promise<Ans> } = {}) {
  writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items, reason: '사유' }, new Date());
  const f = fakeRequest((url) =>
    new URL(url, 'http://x').pathname === '/api/v1/auth/me' ? (opts.me ? opts.me() : { status: 200, body: meOf('tmod') }) : { status: 404, body: { code: 'NOT_FOUND', message: 'x. y. z' } },
  );
  renderPanel('tmod', f.responder, rulesCheckPort(null));
  return f;
}
const ITEMS: DictSearchItem[] = [
  searchItem({ id: 'W-1', kind: 'word', name: '고객', abbr: 'CUST', description: '사람', ver: 2 }),
  searchItem({ id: 'W-3', kind: 'word', name: '주소', abbr: 'ADDR', description: '곳', ver: 1 }),
  searchItem({ id: 'T-1', kind: 'term', name: '고객번호', abbr: 'CUST_NO', domainName: '번호V20', description: '고객 번호', ver: 3 }),
];
const DETAILS = [detailOf('word', { id: 'W-1', name: '고객', abbr: 'CUST', ver: 2 }), detailOf('term', { id: 'T-1', ver: 3 })];
function page(path: string, opts: { check?: (b: DictCheckRequest) => Ans; items?: DictSearchItem[] } = {}) {
  const d = fakeDict(fakeAuth(meOf('tmod')), opts.items ?? ITEMS, DETAILS);
  const r = fakeRequest(d.responder as Responder);
  if (opts.check) r.check = opts.check;
  const view = renderApp(path, r.responder);
  return { d, r, view };
}

describe('[R1-01] 바구니 쓰기는 최신 바구니 위에', () => {
  it('[TP2204-01][BH-dictionary-193] 제출 대기 중 다른 탭이 담은 행 · 고친 사유는 성공 뒤에도 남는다', async () => {
    const f = panel([word('a', '에이')]);
    const wait = later<Ans>();
    f.queue.push(wait.p);
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect(f.sent).toHaveLength(1));
    await otherTab((b) => ({ ...b, items: [...b.items, word('z', '제트')], reason: '새 사유', dupWhy: '새 중복 사유' }));
    await act(async () => wait.open({ status: 201, body: createdDoc(f.sent[0]!.body) }));
    await waitFor(() => expect(names()).toEqual(['제트']));
    expect(bk().reason).toBe('새 사유');
    expect(bk().dupWhy).toBe('새 중복 사유');
  });
  it('[TP2204-01][SC-11] 직접 등록 신규 담기 — 그리기 시점 바구니로 덮지 않는다', async () => {
    page('/dict-grid', { check: (b) => ({ status: 200, body: { results: b.items.map((it) => ({ key: it.key, problems: [] })) } }) });
    await screen.findByRole('heading', { level: 1, name: '직접 등록' });
    fireEvent.click(document.querySelector('#ktabs [data-k="word"]')!); // 첫 탭은 도메인분류(목업 fresh — F-1325) → 단어 탭으로
    fireEvent.paste(screen.getByLabelText('단어명 1행'), { clipboardData: { getData: () => '제출\tSBMT\n' } });
    await waitFor(() => expect($('#b-send-t')!.textContent).toBe('정상 행 바구니에 담기 (1)'));
    silentWrite([word('x', '엑스')]);
    fireEvent.click($('#b-send')!);
    await waitFor(() => expect(names()).toEqual(['엑스', '제출']));
  });
  it('[TP2204-01][SC-11] 직접 등록 변경 담기 — 그리기 시점 바구니로 덮지 않는다', async () => {
    page('/dict-grid?mode=edit', { check: (b) => ({ status: 200, body: { results: b.items.map((it) => ({ key: it.key, problems: [] })) } }) });
    await screen.findByRole('heading', { level: 1, name: '직접 등록' });
    fireEvent.change(screen.getByLabelText('고칠 항목 찾기 — 이름, 영문약어명, 초성'), { target: { value: '고객' } });
    fireEvent.click(await screen.findByLabelText('고객 선택'));
    fireEvent.click($('#b-pick')!);
    fireEvent.change(await screen.findByLabelText('설명 1행'), { target: { value: '바뀐 설명' } });
    await waitFor(() => expect($('#b-send-t')!.textContent).toBe('변경 행 바구니에 담기 (1)'));
    silentWrite([word('x', '엑스')]);
    fireEvent.click($('#b-send')!);
    await waitFor(() => expect(names()).toHaveLength(2));
    expect(names()[0]).toBe('엑스');
  });
});

describe('[R1-02] 마지막 대기 뒤 최신 바구니로 다시 비교', () => {
  it('[TP2204-02][BH-dictionary-195][BH-dictionary-012] 사용자 확인(authGetMe) 대기 중 바구니가 바뀌면 올리지 않고 새 누름을 기다린다', async () => {
    const me = later<Ans>();
    let first = true;
    const f = panel([word('a', '에이')], { me: () => (first ? ((first = false), me.p) : { status: 200, body: meOf('tmod') }) });
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect(f.checks.length).toBeGreaterThan(0));
    await new Promise((r) => setTimeout(r, 30));
    await otherTab((b) => ({ ...b, items: [...b.items, word('z', '제트')] }));
    await act(async () => me.open({ status: 200, body: meOf('tmod') }));
    await new Promise((r) => setTimeout(r, 50));
    expect(f.sent).toHaveLength(0);
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect(f.sent).toHaveLength(1));
    expect(f.sent[0]!.body.items.map((x) => x.name)).toEqual(['에이', '제트']);
  });
  it('[TP2204-02][BH-dictionary-195] 검사 대기 중 행 사유(why)가 바뀌면 그 누름은 올리지 않는다 — 서명에 why · ver', async () => {
    const f = panel([{ key: 'r', kind: 'word', op: 'retire', id: 'W-1', ver: 2, name: '고객', why: '안 씀' }]);
    const wait = later<Ans>();
    f.check = () => wait.p;
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect(f.checks).toHaveLength(1));
    await otherTab((b) => ({ ...b, items: b.items.map((x) => ({ ...x, why: '다른 이유', ver: 3 })) }));
    await act(async () => wait.open({ status: 501, body: { code: 'SERVER_INTERNAL', message: 'x. y. z' } }));
    await new Promise((r) => setTimeout(r, 50));
    expect(f.sent).toHaveLength(0);
  });
});

describe('[R1-03] 미리 검사 응답 상태', () => {
  it('[TP2204-04] 409 · 400은 일시 장애가 아니다 — 응답 문구로 막고 올리지 않는다', async () => {
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [word('a', '에이')], reason: '사유' }, new Date());
    const { r: f } = page('/dictionary?all=1&basket=1', { check: () => ({ status: 409, body: { code: 'CONFLICT_STATE', message: '검사 정책이 바뀌었습니다. 다시 여세요' } }) });
    await screen.findByRole('complementary', { name: '바구니 · 신청하기' });
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect(toastText()).toContain('검사 정책이 바뀌었습니다. 다시 여세요'));
    await new Promise((r) => setTimeout(r, 30));
    expect(f.sent).toHaveLength(0);
  });
  it('[TP2204-04] 담기 검사 400 — 담지 않고 응답 문구', async () => {
    page('/dictionary?all=1&req=word', { check: () => ({ status: 400, body: { code: 'VALIDATION_FORMAT', message: '검사 요청 형식이 틀렸습니다' } }) });
    await screen.findByRole('complementary', { name: '바구니 · 신청하기' });
    fireEvent.change($('#wd-name')!, { target: { value: '에이' } });
    fireEvent.change($('#wd-abbr')!, { target: { value: 'AA' } });
    fireEvent.click($('#add-word')!);
    await waitFor(() => expect(toastText()).toContain('검사 요청 형식이 틀렸습니다'));
    expect(names()).toEqual([]);
  });
  it('[TP2204-04][PN-12] 자동 미리 검사(입력 멈춤 뒤)가 401이면 누르지 않아도 세션 종료 흐름', async () => {
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [word('a', '에이')], reason: '사유' }, new Date());
    const { r, view } = page('/dictionary?all=1&basket=1', { check: () => ({ status: 401, body: { code: 'SESSION_EXPIRED', message: 'x. y. z' } }) });
    await screen.findByRole('complementary', { name: '바구니 · 신청하기' });
    await waitFor(() => expect(loc()).toMatch(/^\/login\?/));
    expect((view.router.state.location.state as { sessionExit?: boolean } | null)?.sessionExit).toBe(true);
    expect(r.sent).toHaveLength(0);
  });
});

describe('[R1-04] 필터에 맞는 전체 고르기', () => {
  const rowsReady = (n: number) => waitFor(() => expect(loadedRows()).toBe(n));
  it('[TP2204-07][BH-dictionary-064] 다른 필터에서 고른 항목은 세지 않는다 — 버튼이 숨지 않는다', async () => {
    const terms = Array.from({ length: 10 }, (_, i) => searchItem({ id: `T-${100 + i}`, kind: 'term', name: `용어${i}`, abbr: `T${i}` }));
    const words = Array.from({ length: 505 }, (_, i) => searchItem({ id: `W-${100 + i}`, kind: 'word', name: `단어${i}`, abbr: `W${i}` }));
    page('/dictionary?all=1', { items: [...terms, ...words] });
    await rowsReady(200);
    fireEvent.click(screen.getByRole('button', { name: /^용어/ }));
    await rowsReady(10);
    fireEvent.click($('#ck-all')!);
    fireEvent.click(screen.getByRole('button', { name: /^단어/ }));
    await rowsReady(200);
    fireEvent.click($('#ck-all')!);
    await screen.findByRole('button', { name: '필터에 맞는 전체 505건 고르기' });
  });
  it('[F-384][TP2204-07][BH-dictionary-064] 두 출처에서 기관 항목을 모두 고른 뒤 출처를 기관으로 좁혀도 — 같은 기관 결과이므로 선택을 세고 버튼이 다시 보이지 않는다', async () => {
    const common = Array.from({ length: 5 }, (_, i) => searchItem({ id: `C-${100 + i}`, kind: 'word', name: `공통${i}`, abbr: `C${i}`, src: 'common' }));
    const words = Array.from({ length: 505 }, (_, i) => searchItem({ id: `W-${100 + i}`, kind: 'word', name: `단어${i}`, abbr: `W${i}` }));
    page('/dictionary?all=1', { items: [...common, ...words] });
    await rowsReady(200);
    fireEvent.click($('#ck-all')!);
    fireEvent.click(await screen.findByRole('button', { name: '필터에 맞는 전체 505건 고르기' }));
    await waitFor(() => expect($('#bulk-n')!.textContent).toMatch(/^505건 선택/));
    expect($('#bk-allf')).toBeNull();
    // 출처를 기관으로 좁힌다
    fireEvent.click(screen.getByRole('button', { name: '필터' }));
    const pop = screen.getByRole('dialog', { name: '상세 필터' });
    fireEvent.click(within(pop).getByRole('button', { name: '공통' }));
    await waitFor(() => expect(loc()).toContain('src=%EA%B8%B0%EA%B4%80'));
    await rowsReady(200);
    await waitFor(() => expect($('#bulk-n')!.textContent).toMatch(/^505건 선택/));
    await new Promise((r) => setTimeout(r, 100));
    expect($('#bk-allf')).toBeNull();
  });
  it('[TP2204-07][BH-dictionary-064] 20쪽에서 멈추지 않고 10,000건 상한까지 — 상한이면 안내', async () => {
    const many = Array.from({ length: 10_050 }, (_, i) => searchItem({ id: `W-${100 + i}`, kind: 'word', name: `단어${i}`, abbr: `W${i}` }));
    page('/dictionary?all=1', { items: many });
    await rowsReady(200);
    fireEvent.click($('#ck-all')!);
    fireEvent.click(await screen.findByRole('button', { name: '필터에 맞는 전체 10,050건 고르기' }));
    await waitFor(() => expect($('#bulk-n')!.textContent).toMatch(/^10000건 선택/));
    expect(toastText()).toContain('앞 10,000건만 골랐습니다');
  }, 30_000);
});

describe('[R1-05] 일괄 사용 중지 · 삭제 상세 확인 실패', () => {
  it('[TP2204-08][BH-dictionary-061] 상세를 못 읽은 항목은 담지 않고 ‘확인 실패’로 제외', async () => {
    page('/dictionary?all=1');
    await waitFor(() => expect(loadedRows()).toBe(3));
    fireEvent.click($('[data-ck="word/W-3"]')!); // 상세 없음(404)
    fireEvent.click($('[data-ck="term/T-1"]')!);
    fireEvent.click(screen.getByRole('button', { name: '사용 중지 담기' }));
    await waitFor(() => expect(names()).toEqual(['고객번호']));
    expect(toastText()).toContain('주소: 확인 실패');
  });
});

describe('[R1-06] 바구니 반영은 반영 순간의 바구니 위에', () => {
  it('[BH-dict-grid-084] 다른 곳에서 빠진 원래 행 키는 되살리지 않는다', () => {
    const r = reflectBasket([], ['k1'], new Map<string, Built>([['k1', word('k1', '에이', 'AA')]]), []);
    expect(r.items).toEqual([]);
    expect(r).toMatchObject({ upd: 0, rm: 0, add: 0 });
  });
  it('[BH-dict-grid-084] 이미 담긴 같은 이름 · 종류의 새 행은 건너뛰고 알린다', () => {
    const r = reflectBasket([word('k1', '에이', 'AA')], [], new Map(), [word('tmp', '에이', 'AA')]);
    expect(r.items.map((x) => x.key)).toEqual(['k1']);
    expect(r.dup).toBe(1);
  });
  it('[BH-dict-grid-084] 오류가 있는 변경 행은 바구니의 원래 내용을 그대로 둔다', () => {
    const chg: BasketRow = { key: 'k3', kind: 'word', op: 'change', id: 'W-1', ver: 2, name: '고객', abbr: 'CUST', chg: { 설명: ['사람', '손님'] } };
    const r = reflectBasket([chg], ['k3'], new Map<string, Built>([['k3', 'keep']]), []);
    expect(r.items).toEqual([chg]);
    expect(r).toMatchObject({ upd: 0, rm: 0 });
  });
});
