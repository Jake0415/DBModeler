// @vitest-environment jsdom
// T-P2-204 수정 4(재리뷰 3) — 제출 서명 = 보낼 본문 그대로(바구니 ID 포함, R3-01) · 미리 검사 결과 형식 = 계약 필수 칸 전부(R3-02)
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, configure, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderApp, type Responder } from './render';
import { fakeAuth } from './authServer';
import { meOf } from './fixtures';
import { fakeDict } from './dictServer';
import { fakeRequest } from './dictRequestServer';
import { renderPanel } from './panelHarness';
import { CHECK_RESULT_SHAPE, readCheckResult, rulesCheckPort } from '../src/pages/dictionary/request/check';
import { basketRequest, bodySig, requestSig } from '../src/pages/dictionary/request/submit';
import { EMPTY_BASKET, basketStorageKey, readBasket, writeBasket, type Basket, type BasketRow } from '../src/pages/dictionary/request/basket';

configure({ asyncUtilTimeout: 4000 });
afterEach(() => cleanup());
beforeEach(() => localStorage.clear());

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const bk = () => readBasket(localStorage, 'tmod');
const toastText = () => [...document.querySelectorAll('.toast')].map((t) => t.textContent ?? '').join(' | ');
type Ans = { status: number; body?: unknown };
function later<T>() {
  let open!: (v: T) => void;
  const p = new Promise<T>((r) => (open = r));
  return { p, open };
}
const otherTab = (fn: (b: Basket) => Basket) =>
  act(() => {
    writeBasket(localStorage, 'tmod', fn(bk()), new Date());
    window.dispatchEvent(new StorageEvent('storage', { key: basketStorageKey('tmod') }));
  });
const word = (key: string, name: string, abbr = 'AB'): BasketRow => ({ key, kind: 'word', op: 'add', name, abbr });
const READ_FAIL = '검사 결과를 읽지 못했습니다 — 다시 시도하세요';

function panel(items: BasketRow[], opts: { id?: string; me?: () => Ans | Promise<Ans> } = {}) {
  writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items, reason: '사유', ...(opts.id ? { id: opts.id } : {}) }, new Date());
  const f = fakeRequest((url) =>
    new URL(url, 'http://x').pathname === '/api/v1/auth/me' ? (opts.me ? opts.me() : { status: 200, body: meOf('tmod') }) : { status: 404, body: { code: 'NOT_FOUND', message: 'x. y. z' } },
  );
  renderPanel('tmod', f.responder, rulesCheckPort(null));
  return f;
}

describe('[R3-01] 제출 서명 = 보낼 본문 그대로(바구니 ID 포함)', () => {
  const snap = (id?: string): Basket => ({ ...EMPTY_BASKET, items: [word('a', '에이')], reason: '사유', dupWhy: '', ...(id ? { id } : {}) });
  it('서명은 보낼 본문(basketRequest) 결과의 정렬된 JSON — 바구니 ID만 달라도 달라진다', () => {
    expect(requestSig(snap('B1'))).toBe(bodySig(basketRequest(snap('B1'))));
    expect(basketRequest(snap('B1')).basket).toBe('B1');
    expect(requestSig(snap('B2'))).not.toBe(requestSig(snap('B1')));
    expect(requestSig(snap())).not.toBe(requestSig(snap('B1')));
    const dk = new Set(['a']);
    expect(requestSig(snap('B1'), dk)).toBe(bodySig(basketRequest(snap('B1'), dk)));
  });
  it('[TP2204-02] 검사 대기 중 바구니 ID만 바뀌면 그 누름은 올리지 않는다', async () => {
    const f = panel([word('a', '에이')], { id: 'B1' });
    const wait = later<Ans>();
    f.check = () => wait.p;
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect(f.checks.length).toBeGreaterThan(0));
    await otherTab((b) => ({ ...b, id: 'B2' }));
    await act(async () => wait.open({ status: 501, body: { code: 'SERVER_INTERNAL', message: 'x. y. z' } }));
    await new Promise((r) => setTimeout(r, 50));
    expect(f.sent).toHaveLength(0);
  });
  it('[TP2204-02] 사용자 확인 대기 중 바구니 ID가 지워지면 올리지 않고, 다시 누르면 그때 저장된 ID로 올린다', async () => {
    const me = later<Ans>();
    let first = true;
    const f = panel([word('a', '에이')], { id: 'B1', me: () => (first ? ((first = false), me.p) : { status: 200, body: meOf('tmod') }) });
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect(f.checks.length).toBeGreaterThan(0));
    await new Promise((r) => setTimeout(r, 30));
    await otherTab((b) => {
      const { id: _drop, ...rest } = b;
      return rest as Basket;
    });
    await act(async () => me.open({ status: 200, body: meOf('tmod') }));
    await new Promise((r) => setTimeout(r, 50));
    expect(f.sent).toHaveLength(0);
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect(f.sent).toHaveLength(1));
    const sentId = f.sent[0]!.body.basket;
    expect(sentId).toBeTruthy();
    expect(sentId).not.toBe('B1');
  });
  it('저장된 ID로 올린다 — 보낸 본문 = 누를 때 바구니로 만든 본문', async () => {
    const f = panel([word('a', '에이')], { id: 'B1' });
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect(f.sent).toHaveLength(1));
    expect(f.sent[0]!.body.basket).toBe('B1');
    expect(bodySig(f.sent[0]!.body)).toBe(requestSig({ ...EMPTY_BASKET, id: 'B1', items: [word('a', '에이')], reason: '사유' }, new Set()));
  });
});

describe('[R3-02] 미리 검사 결과 형식 = 계약 필수 칸 전부', () => {
  type Shape = 'string' | 'integer' | 'boolean' | { enum: string[] } | { array: Shape } | { obj: Record<string, Shape> };
  it('손 목록(CHECK_RESULT_SHAPE) = dict-changes OpenAPI DictCheckResult의 required를 따라간 꼴', () => {
    const doc = JSON.parse(readFileSync(resolve(process.cwd(), 'packages/api-client/contract/fragments/dict-changes.openapi.json'), 'utf8')) as {
      components: { schemas: Record<string, Record<string, unknown>> };
    };
    const S = doc.components.schemas;
    const deref = (s: Record<string, unknown>): Record<string, unknown> => (typeof s.$ref === 'string' ? deref(S[s.$ref.split('/').pop()!]!) : s);
    const shapeOf = (raw: Record<string, unknown>): Shape => {
      const s = deref(raw);
      if (s.type === 'object') {
        const props = s.properties as Record<string, Record<string, unknown>>;
        return { obj: Object.fromEntries(((s.required as string[]) ?? []).map((k) => [k, shapeOf(props[k]!)])) };
      }
      if (s.type === 'array') return { array: shapeOf(s.items as Record<string, unknown>) };
      if (Array.isArray(s.enum)) return { enum: s.enum as string[] };
      return s.type as Shape;
    };
    expect(CHECK_RESULT_SHAPE).toEqual(shapeOf(S.DictCheckResult!));
  });

  const good = () => ({ policyVer: 3, blocking: false, results: [{ key: 'a', problems: [{ f: 'abbr', msg: '경고', lvl: 'warn' }] }] });
  type G = ReturnType<typeof good>;
  const cases: Array<[string, (g: G) => unknown]> = [
    ['policyVer 없음', ({ policyVer: _x, ...g }) => g],
    ['policyVer가 글', (g) => ({ ...g, policyVer: '3' })],
    ['policyVer가 정수 아님', (g) => ({ ...g, policyVer: 1.5 })],
    ['blocking 없음', ({ blocking: _x, ...g }) => g],
    ['blocking이 불리언 아님', (g) => ({ ...g, blocking: 'false' })],
    ['항목 key가 글 아님', (g) => ({ ...g, results: [{ ...g.results[0]!, key: 1 }] })],
    ['항목 problems 없음', (g) => ({ ...g, results: [{ key: 'a' }] })],
    ['문제 f 없음', (g) => ({ ...g, results: [{ key: 'a', problems: [{ msg: '경고', lvl: 'warn' }] }] })],
    ['문제 lvl이 block · warn 밖', (g) => ({ ...g, results: [{ key: 'a', problems: [{ f: 'abbr', msg: '경고', lvl: 'error' }] }] })],
    ['문제 lvl 없음', (g) => ({ ...g, results: [{ key: 'a', problems: [{ f: 'abbr', msg: '경고' }] }] })],
    ['문제 msg가 글 아님', (g) => ({ ...g, results: [{ key: 'a', problems: [{ f: 'abbr', msg: 7, lvl: 'warn' }] }] })],
    ['문제가 객체 아님', (g) => ({ ...g, results: [{ key: 'a', problems: ['x'] }] })],
  ];
  it('readCheckResult — 필수 칸이 다 맞으면 통과, 하나라도 틀리면 null', () => {
    expect(readCheckResult(good())).toEqual(good());
    expect(readCheckResult({ ...good(), extra: 1, results: [{ key: 'a', problems: [{ f: 'name', msg: 'm', lvl: 'block', rule: 'r', ver: 2 }] }] })).not.toBeNull();
    for (const [label, mk] of cases) expect(readCheckResult(mk(good())), label).toBeNull();
  });
  for (const [label, mk] of cases) {
    it(`[TP2204-04] 제출 — ${label}이면 막고 ‘${READ_FAIL}’`, async () => {
      writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [word('a', '에이')], reason: '사유' }, new Date());
      const d = fakeDict(fakeAuth(meOf('tmod')), [], []);
      const f = fakeRequest(d.responder as Responder);
      f.check = () => ({ status: 200, body: mk(good()) });
      renderApp('/dictionary?basket=1', f.responder);
      await screen.findByRole('complementary', { name: '바구니 · 신청하기' });
      fireEvent.click($('#rq-go')!);
      await waitFor(() => expect(toastText()).toContain(READ_FAIL));
      await new Promise((r) => setTimeout(r, 30));
      expect(f.sent).toHaveLength(0);
    });
  }
});
