// @vitest-environment jsdom
// T-P2-204 수정 1(Sol 리뷰) — 막는 실패 9건의 회귀 시험: 바구니 경합(01) · 제출 이중 누름(02) · 미리 검사 401/403(04) · 변경 행 다시 고치기(06) ·
// 선택 건수와 일괄 대상(07) · 일괄 대상 제한(08) · 바구니 표 편집(09) · 입력 중 즉시 검사(10) · 같은 값 일괄 변경 검사(11)
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { DictCheckRequest, DictSearchItem } from '@neodb/api-client';
import { renderApp, type Responder } from './render';
import { fakeAuth } from './authServer';
import { denyTextOf, meOf } from './fixtures';
import { detailOf, fakeDict, loadedRows, searchItem } from './dictServer';
import { fakeRequest } from './dictRequestServer';
import { renderPanel } from './panelHarness';
import { rulesCheckPort } from '../src/pages/dictionary/request/check';
import { EMPTY_BASKET, basketStorageKey, readBasket, writeBasket, type BasketRow } from '../src/pages/dictionary/request/basket';

configure({ asyncUtilTimeout: 4000 });
afterEach(() => cleanup());
beforeEach(() => localStorage.clear());

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const names = () => readBasket(localStorage, 'tmod').items.map((x) => x.name);
const toastText = () => [...document.querySelectorAll('.toast')].map((t) => t.textContent ?? '').join(' | ');
const ok = (body: { items: Array<{ key: string }> }) => ({ status: 200, body: { policyVer: 3, blocking: false, results: body.items.map((x) => ({ key: x.key, problems: [] })) } });
/** 정해 둔 때 풀리는 응답 */
function later<T>() {
  let open!: (v: T) => void;
  const p = new Promise<T>((r) => (open = r));
  return { p, open };
}
/** 다른 탭이 바구니를 바꿈 */
const otherTab = (items: BasketRow[]) =>
  act(() => {
    const cur = readBasket(localStorage, 'tmod');
    writeBasket(localStorage, 'tmod', { ...cur, items }, new Date());
    window.dispatchEvent(new StorageEvent('storage', { key: basketStorageKey('tmod') }));
  });
const word = (key: string, name: string): BasketRow => ({ key, kind: 'word', op: 'add', name, abbr: 'AB' });

function panel(items: BasketRow[], reason = '사유') {
  writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items, reason }, new Date());
  const f = fakeRequest((url) => (new URL(url, 'http://x').pathname === '/api/v1/auth/me' ? { status: 200, body: meOf('tmod') } : { status: 404, body: { code: 'NOT_FOUND', message: 'x. y. z' } }));
  renderPanel('tmod', f.responder, rulesCheckPort(null));
  return f;
}

describe('[TP2204-01] 바구니 경합 — 응답 시점 바구니에 그 행만', () => {
  it('[TP2204-01][MD-13] 담기 검사 대기 중 다른 탭이 담고 뺀 것을 잃거나 되살리지 않는다', async () => {
    const f = panel([word('y', '와이')]);
    const wait = later<{ status: number; body?: unknown }>();
    f.check = () => wait.p;
    fireEvent.change($('#wd-name')!, { target: { value: '에이' } });
    fireEvent.change($('#wd-abbr')!, { target: { value: 'AA' } });
    fireEvent.click($('#add-word')!);
    await waitFor(() => expect(f.checks).toHaveLength(1));
    await otherTab([word('x', '엑스')]); // 와이를 빼고 엑스를 담음
    await act(async () => wait.open(ok(f.checks[0]! as never)));
    await waitFor(() => expect(names()).toEqual(['엑스', '에이']));
  });
  it('[TP2204-01][MD-13][BH-dictionary-193] 제출 대기 중 담은 행은 성공 뒤에도 남는다(제출한 행 키만 뺌)', async () => {
    const f = panel([word('a', '에이')]);
    const wait = later<{ status: number; body?: unknown }>();
    f.queue.push(wait.p);
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect(f.sent).toHaveLength(1));
    await otherTab([word('a', '에이'), word('z', '제트')]);
    const { createdDoc } = await import('./dictRequestServer');
    await act(async () => wait.open({ status: 201, body: createdDoc(f.sent[0]!.body) }));
    await waitFor(() => expect(names()).toEqual(['제트']));
  });
});

describe('[TP2204-02] 제출 이중 누름', () => {
  it('[TP2204-02][BH-dictionary-195] 검사 대기 중 두 번 눌러도 경고 확인 없이 제출되지 않는다 · 대기 중 버튼 비활성', async () => {
    const f = panel([word('a', '에이')]);
    const wait = later<{ status: number; body?: unknown }>();
    f.check = () => wait.p;
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect(f.checks).toHaveLength(1));
    expect($<HTMLButtonElement>('#rq-go')!.disabled).toBe(true);
    fireEvent.click($('#rq-go')!);
    await act(async () => wait.open({ status: 200, body: { policyVer: 3, blocking: false, results: [{ key: 'a', problems: [{ f: 'abbr', msg: '경고 하나', lvl: 'warn' }] }] } }));
    await waitFor(() => expect($('#rq-warn')?.textContent).toContain('경고 1건 — 확인했으면 한 번 더 누르세요'));
    expect($('#rq-go')!.textContent).toBe('경고 확인 후 신청하기');
    await new Promise((r) => setTimeout(r, 30));
    expect(f.sent).toHaveLength(0);
    f.check = (b) => ({ status: 200, body: { policyVer: 3, blocking: false, results: b.items.map((x) => ({ key: x.key, problems: [{ f: 'abbr', msg: '경고 하나', lvl: 'warn' }] })) } });
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect(f.sent).toHaveLength(1));
  });
});

const ITEMS: DictSearchItem[] = [
  searchItem({ id: 'W-1', kind: 'word', name: '고객', abbr: 'CUST', description: '사람', ver: 2 }),
  searchItem({ id: 'W-2', kind: 'word', name: '번호', abbr: 'NO', description: '숫자', ver: 1 }),
  searchItem({ id: 'T-1', kind: 'term', name: '고객번호', abbr: 'CUST_NO', domainName: '번호V20', description: '고객 번호', ver: 3 }),
  searchItem({ id: 'D-1', kind: 'domain', name: '번호V20', abbr: '', description: '번호', ver: 1 }),
];
const DETAILS = [
  detailOf('word', { id: 'W-1', name: '고객', abbr: 'CUST', ver: 2, relations: { words: { items: [], total: 0 }, terms: { items: [], total: 3 }, domain: null, codes: { items: [], total: 0 } } }),
  detailOf('word', { id: 'W-2', name: '번호', abbr: 'NO', ver: 1, pending: [{ visible: true, docId: 'REQ-2026-0009', step: 'da', op: 'change', req: 'tda', reqName: '시험 DA' }] }),
  detailOf('term', { id: 'T-1', ver: 3 }),
  detailOf('domain', { id: 'D-1', name: '번호V20', ver: 1 }),
];
function page(path: string, opts: { check?: (b: DictCheckRequest) => { status: number; body?: unknown }; items?: DictSearchItem[] } = {}) {
  const d = fakeDict(fakeAuth(meOf('tmod')), opts.items ?? ITEMS, DETAILS);
  const r = fakeRequest(d.responder as Responder);
  if (opts.check) r.check = opts.check;
  const view = renderApp(path, r.responder);
  return { d, r, view };
}
const loc = () => screen.getByTestId('location').textContent ?? '';

describe('[TP2204-04] 미리 검사 401 · 403', () => {
  it('[TP2204-04][PN-12] 401 — 세션 종료 표지와 함께 로그인으로, 신청하지 않음', async () => {
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [word('a', '에이')], reason: '사유' }, new Date());
    const { r, view } = page('/dictionary?all=1&basket=1', { check: () => ({ status: 401, body: { code: 'SESSION_EXPIRED', message: 'x. y. z' } }) });
    await screen.findByRole('complementary', { name: '바구니 · 신청하기' });
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect(loc()).toMatch(/^\/login\?/));
    expect((view.router.state.location.state as { sessionExit?: boolean } | null)?.sessionExit).toBe(true);
    expect(r.sent).toHaveLength(0);
  });
  it('[TP2204-04][PN-12][BH-dictionary-198] 403 — 권한 문구로 막고 신청하지 않음', async () => {
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [word('a', '에이')], reason: '사유' }, new Date());
    const { r } = page('/dictionary?all=1&basket=1', { check: () => ({ status: 403, body: { code: 'FORBIDDEN', message: 'x. y. z' } }) });
    await screen.findByRole('complementary', { name: '바구니 · 신청하기' });
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect([...document.querySelectorAll('.toast .tx')].map((t) => t.textContent)).toContain(denyTextOf('dict.request')));
    expect(r.sent).toHaveLength(0);
  });
});

describe('[TP2204-06] 변경 행 다시 고치기', () => {
  it('[TP2204-06][MD-15][BH-dictionary-180] 바구니 변경 행 [고치기] → 앞서 담은 값으로 변경 폼', async () => {
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [{ key: 'c', kind: 'word', op: 'change', id: 'W-1', ver: 2, name: '고객', abbr: 'CUST', chg: { 설명: ['고객을 구별하는 번호', '손님'] } }] }, new Date());
    page('/dictionary?all=1&basket=1');
    fireEvent.click(await screen.findByRole('button', { name: '고객 고치기' }));
    await screen.findByText('바꾸고 싶은 칸만 고치세요 — 바뀐 칸만 신청에 담깁니다.');
    expect(($('#chg-body textarea') as HTMLTextAreaElement).value).toBe('손님');
  });
  it('[TP2204-06][MD-15][BH-dictionary-105] 상세에서 다시 열면 기존 변경값 복원 · 한 칸 더 고쳐도 앞 변경이 남는다', async () => {
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [{ key: 'c', kind: 'word', op: 'change', id: 'W-1', ver: 2, name: '고객', abbr: 'CUST', chg: { 설명: ['고객을 구별하는 번호', '손님'] } }] }, new Date());
    page('/dictionary?all=1&sel=word%2FW-1');
    fireEvent.click(await screen.findByRole('button', { name: '변경 담기' }));
    await screen.findByText('바꾸고 싶은 칸만 고치세요 — 바뀐 칸만 신청에 담깁니다.');
    expect(($('#chg-body textarea') as HTMLTextAreaElement).value).toBe('손님');
    fireEvent.change(within($('#chg-body')!).getByLabelText('영문명'), { target: { value: 'Client' } });
    fireEvent.click($('#cf-ok')!);
    await waitFor(() => expect(Object.keys(readBasket(localStorage, 'tmod').items[0]!.chg ?? {}).sort()).toEqual(['설명', '영문명']));
  });
  it('[TP2204-06][MD-15] 도메인 변경 폼 — 물리 타입 · 보안 속성 칸(목업 EDIT_FIELDS)', async () => {
    page('/dictionary?all=1&sel=domain%2FD-1');
    fireEvent.click(await screen.findByRole('button', { name: '변경 담기' }));
    await screen.findByText('바꾸고 싶은 칸만 고치세요 — 바뀐 칸만 신청에 담깁니다.');
    expect(within($('#chg-body')!).getByLabelText('물리 타입')).toBeTruthy();
    expect(within($('#chg-body')!).getByLabelText('보안 속성').tagName).toBe('SELECT');
  });
});

describe('[TP2204-07] 선택 건수와 일괄 대상', () => {
  const rowsReady = (n: number) => waitFor(() => expect(loadedRows()).toBe(n));
  it('[TP2204-07][MD-16][BH-dictionary-063][BH-dictionary-067] 필터로 숨은 선택도 일괄 대상 — 표시 건수와 담은 건수가 같다', async () => {
    page('/dictionary?all=1');
    await rowsReady(4);
    fireEvent.click($('[data-ck="word/W-1"]')!);
    fireEvent.click($('[data-ck="term/T-1"]')!);
    fireEvent.click(screen.getByRole('button', { name: /^단어/ }));
    await rowsReady(2);
    await waitFor(() => expect($('#bulk-n')!.textContent).toBe('2건 선택(필터로 숨은 1건 포함)'));
    fireEvent.click(screen.getByRole('button', { name: '사용 중지 담기' }));
    await waitFor(() => expect(names().sort()).toEqual(['고객', '고객번호']));
  });
  it('[TP2204-07][MD-16][BH-dictionary-064] 보이는 행을 모두 고르면 [필터에 맞는 전체 n건 고르기]', async () => {
    // 머리 체크는 이미 그려진 앞 500행만(목업 326 ~ 335줄 L-10) — 목록을 그릴 때 3쪽 600행까지 읽어 두고, 누른 뒤에는 읽지 않는다(TPG6F03-07)
    const many = Array.from({ length: 705 }, (_, i) => searchItem({ id: `W-${100 + i}`, kind: 'word', name: `단어${i}`, abbr: `W${i}` }));
    page('/dictionary?all=1', { items: many });
    await waitFor(() => expect(Number($('#rows')!.getAttribute('data-loaded'))).toBe(600));
    fireEvent.click($('#ck-all')!);
    expect($('#bulk-n')!.textContent).toBe('500건 선택');
    const all = await screen.findByRole('button', { name: '필터에 맞는 전체 705건 고르기' });
    fireEvent.click(all);
    await waitFor(() => expect($('#bulk-n')!.textContent).toBe('705건 선택(필터로 숨은 105건 포함)'));
    expect(toastText()).toContain('필터에 맞는 기관 항목 705건을 골랐습니다 — 화면에 그리지 않은 항목도 포함됩니다');
  });
});

describe('[TP2204-08] 일괄 대상 제한', () => {
  it('[TP2204-08][MD-16][MD-10][BH-dictionary-061][BH-dictionary-097] 참조로 삭제가 막힌 항목 · 진행 중 항목은 빼고 이유를 알린다', async () => {
    page('/dictionary?all=1');
    await waitFor(() => expect(loadedRows()).toBe(4));
    fireEvent.click($('[data-ck="word/W-1"]')!);
    fireEvent.click($('[data-ck="word/W-2"]')!);
    fireEvent.click($('[data-ck="term/T-1"]')!);
    fireEvent.click(screen.getByRole('button', { name: '삭제 담기' }));
    await waitFor(() => expect(names()).toEqual(['고객번호']));
    expect(toastText()).toContain('고객: 용어 3개가 이 단어를 써서 삭제할 수 없습니다(사용 중지를 쓰세요)');
    expect(toastText()).toContain('번호: REQ-2026-0009 진행 중');
  });
});

describe('[TP2204-09] 바구니 표 편집', () => {
  // 고칠 행의 원래 값은 사전의 지금 값(목업 loadBasket — editRowOf(사전 항목)에 바구니의 바뀐 값을 얹는다)
  const ORIG_DESC = '고객을 구별하는 번호';
  it('[TP2204-09][SC-11][BH-dict-grid-082][BH-dict-grid-084] 신규 행 삭제는 바구니에서도 빠지고, 변경 행을 고치면 바구니 변경값이 바뀐다', async () => {
    writeBasket(
      localStorage,
      'tmod',
      {
        ...EMPTY_BASKET,
        items: [word('k1', '에이'), word('k2', '비'), { key: 'k3', kind: 'word', op: 'change', id: 'W-1', ver: 2, name: '고객', abbr: 'CUST', chg: { 설명: ['사람', '손님'] } }],
      },
      new Date(),
    );
    page('/dict-grid?mode=basket', { check: (b) => ({ status: 200, body: { results: b.items.map((it) => ({ key: it.key, problems: [] })) } }) });
    await screen.findByText(/바구니 3건을 표로 열었습니다/);
    fireEvent.click(document.querySelector('#ktabs [data-k="word"]')!); // 첫 탭은 도메인분류(목업 fresh — F-1325) → 단어 탭으로
    fireEvent.click(screen.getAllByRole('button', { name: '행 삭제' })[1]!);
    fireEvent.click(screen.getByRole('button', { name: '변경 항목 1' }));
    fireEvent.change(await screen.findByLabelText('설명 1행'), { target: { value: '고객님' } });
    fireEvent.click($('#b-send')!);
    await waitFor(() => expect(readBasket(localStorage, 'tmod').items.map((x) => x.key).sort()).toEqual(['k1', 'k3']));
    expect(readBasket(localStorage, 'tmod').items.find((x) => x.key === 'k3')!.chg).toEqual({ 설명: [ORIG_DESC, '고객님'] });
  });
  it('[TP2204-09][SC-11][BH-dict-grid-084] 변경 행의 바꾼 값을 원래대로 돌리면 바구니에서 빠진다', async () => {
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [{ key: 'k3', kind: 'word', op: 'change', id: 'W-1', ver: 2, name: '고객', abbr: 'CUST', chg: { 설명: ['사람', '손님'] } }] }, new Date());
    page('/dict-grid?mode=basket', { check: (b) => ({ status: 200, body: { results: b.items.map((it) => ({ key: it.key, problems: [] })) } }) });
    await screen.findByText(/바구니 1건을 표로 열었습니다/);
    expect($('#bview [data-v="edit"]')!.getAttribute('aria-pressed')).toBe('true');
    fireEvent.change(await screen.findByLabelText('설명 1행'), { target: { value: ORIG_DESC } });
    await waitFor(() => expect($('#gb td.c-st')!.textContent).toBe('변경 없음'));
    fireEvent.click($('#b-send')!);
    await waitFor(() => expect(readBasket(localStorage, 'tmod').items).toEqual([]));
  });
});

describe('[TP2204-10] 입력 중 즉시 검사', () => {
  it('[TP2204-10][BH-dictionary-137] 단어 폼 — 담기를 누르기 전에 입력하는 동안 칸 규칙 위반을 폼 아래에', async () => {
    panel([]);
    fireEvent.change($('#wd-name')!, { target: { value: '제출' } });
    fireEvent.change($('#wd-abbr')!, { target: { value: 'submits' } });
    await waitFor(() => expect($('#wd-err')!.textContent).toMatch(/영문약어명.*검수 기준 v3/));
  });
});

describe('[TP2204-11] 같은 값 일괄 변경 검사', () => {
  it('[TP2204-11][MD-16][BH-dictionary-070][BH-dictionary-071] 영문약어명 규칙을 어기는 행은 이유와 함께 빼고 통과 행만', async () => {
    page('/dictionary?all=1');
    await waitFor(() => expect(loadedRows()).toBe(4));
    fireEvent.click($('[data-ck="word/W-1"]')!);
    fireEvent.click($('[data-ck="word/W-2"]')!);
    fireEvent.click(screen.getByRole('button', { name: '같은 값 일괄 변경…' }));
    await screen.findByRole('dialog', { name: '같은 값 일괄 변경' });
    fireEvent.change($('#same-f')!, { target: { value: '영문약어명' } });
    fireEvent.change($('#same-m')!, { target: { value: 'suf' } });
    fireEvent.change($('#same-v')!, { target: { value: 'XYZ' } });
    // CUST + XYZ = 7자(단어 약어 6자 초과) → 제외, NO + XYZ = 통과
    await waitFor(() => expect($('#same-n')!.textContent).toBe('1 · 제외 1'));
    expect($('#same-prev')!.textContent).toMatch(/6자 초과.*제외/);
    fireEvent.click($('#same-go')!);
    await waitFor(() => expect(names()).toEqual(['번호']));
  });
  it('[TPG6F34-04][BH-dictionary-070] 이름 변경 — 사전에 이미 있는 이름으로 바꾸는 행은 자기 자신을 뺀 사전 대조로 막혀 빠진다', async () => {
    const CX = {
      dict: [
        { id: 'W-1', kind: 'word', name: '고객', abbr: 'CUST', ver: 2, status: 'active', syn: [], forbid: [] },
        { id: 'W-2', kind: 'word', name: '번호', abbr: 'NO', ver: 1, status: 'active', syn: [], forbid: [] },
        { id: 'W-9', kind: 'word', name: '계좌', abbr: 'ACCT', ver: 1, status: 'active', syn: [], forbid: [] },
      ],
      open: [],
      classes: [],
      groups: [],
      types: [],
      sysName: {},
    };
    const d = fakeDict(fakeAuth(meOf('tmod')), ITEMS, DETAILS);
    const r = fakeRequest(d.responder as Responder);
    const ctxCalls: string[] = [];
    renderApp('/dictionary?all=1', (url, init) => {
      if (new URL(url, 'http://x').pathname === '/api/v1/dictionary/check-context') return (ctxCalls.push(url), { status: 200, body: CX });
      return r.responder(url, init);
    });
    await waitFor(() => expect(loadedRows()).toBe(4));
    fireEvent.click($('[data-ck="word/W-1"]')!);
    fireEvent.click($('[data-ck="word/W-2"]')!);
    fireEvent.click(screen.getByRole('button', { name: '같은 값 일괄 변경…' }));
    await screen.findByRole('dialog', { name: '같은 값 일괄 변경' });

    fireEvent.change($('#same-f')!, { target: { value: '단어명' } });
    fireEvent.change($('#same-v')!, { target: { value: '계좌' } });
    // 두 행 모두 사전의 ‘계좌’(W-9)와 같은 이름 → 제외
    await waitFor(() => expect($('#same-n')!.textContent).toBe('0 · 제외 2'));
    expect($('#same-go')!.getAttribute('aria-disabled') === 'true' || ($('#same-go') as HTMLButtonElement).disabled).toBe(true);
    // 자기 자신은 대조에서 빠진다 — ‘고객’으로 바꾸면 W-1은 바뀌지 않아 빠지고, W-2만 W-1과 겹쳐 제외
    fireEvent.change($('#same-v')!, { target: { value: '고객' } });
    await waitFor(() => expect($('#same-n')!.textContent).toBe('0 · 제외 1'));
    // 사전에 없는 이름이면 담긴다
    fireEvent.change($('#same-v')!, { target: { value: '거래' } });
    await waitFor(() => expect($('#same-n')!.textContent).toBe('2'));
    expect(ctxCalls.length).toBeGreaterThan(0);
  });
});
