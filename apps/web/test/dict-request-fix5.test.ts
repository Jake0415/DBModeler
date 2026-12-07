// @vitest-environment jsdom
// T-P2-204 수정 5(재리뷰 4) — [R4-01] ID 없는 초안의 첫 누름에서 바구니 ID만 저장할 때 경고 배너 · 확인 상태를 지우지 않는다
// 목업 dictionary.html rq-go(686줄 ~): 경고는 첫 누름에 보여 주고, 다음 누름에 올린다(BH-dictionary-195)
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, configure, fireEvent, waitFor } from '@testing-library/react';
import { meOf } from './fixtures';
import { fakeRequest } from './dictRequestServer';
import { renderPanel } from './panelHarness';
import { rulesCheckPort } from '../src/pages/dictionary/request/check';
import { EMPTY_BASKET, basketStorageKey, readBasket, writeBasket, type Basket, type BasketRow } from '../src/pages/dictionary/request/basket';

configure({ asyncUtilTimeout: 4000 });
afterEach(() => cleanup());
beforeEach(() => localStorage.clear());

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const bk = () => readBasket(localStorage, 'tmod');
const word = (key: string, name: string, abbr = 'AB'): BasketRow => ({ key, kind: 'word', op: 'add', name, abbr });
const WARN = { policyVer: 1, blocking: false, results: [{ key: 'a', problems: [{ f: 'eng', msg: '영문명이 비었습니다', lvl: 'warn' }] }] };
const otherTab = (fn: (b: Basket) => Basket) =>
  act(() => {
    writeBasket(localStorage, 'tmod', fn(bk()), new Date());
    window.dispatchEvent(new StorageEvent('storage', { key: basketStorageKey('tmod') }));
  });

/** ID 없는 초안(복원한 바구니) + 미리 검사 경고가 캐시될 때까지 */
async function draftWithCachedWarn(items: BasketRow[] = [word('a', '에이')]) {
  writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items, reason: '사유' }, new Date());
  expect(bk().id).toBeUndefined();
  const f = fakeRequest((url) =>
    new URL(url, 'http://x').pathname === '/api/v1/auth/me' ? { status: 200, body: meOf('tmod') } : { status: 404, body: { code: 'NOT_FOUND', message: 'x. y. z' } },
  );
  f.check = () => ({ status: 200, body: WARN });
  renderPanel('tmod', f.responder, rulesCheckPort(null));
  // 입력이 멈춘 뒤(400ms) 미리 검사 한 번 — 그 결과가 화면 결과로 캐시된다
  await waitFor(() => expect(f.checks.length).toBeGreaterThan(0));
  await new Promise((r) => setTimeout(r, 30));
  return f;
}
const warnText = () => $('#rq-warn')?.textContent ?? '';

describe('[R4-01] 첫 누름 경고가 바구니 ID 저장으로 지워지지 않는다', () => {
  it('ID 없는 초안 + 경고 캐시 → 첫 누름 경고 표시(올리지 않음) · 두 번째 누름에 올린다', async () => {
    const f = await draftWithCachedWarn();
    const checksBefore = f.checks.length;
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect(warnText()).toContain('영문명이 비었습니다'));
    // 첫 누름이 바구니 ID를 저장했다 — 그 다시 읽기가 배너를 지우면 안 된다
    await waitFor(() => expect(bk().id).toBeTruthy());
    await new Promise((r) => setTimeout(r, 50));
    expect(warnText()).toContain('영문명이 비었습니다');
    expect(f.sent).toHaveLength(0);
    // 캐시된 결과를 썼다 — 누름이 검사를 다시 묻지 않는다
    expect(f.checks.length).toBe(checksBefore);
    const savedId = bk().id;
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect(f.sent).toHaveLength(1));
    expect(f.sent[0]!.body.basket).toBe(savedId);
  });

  it('행을 실제로 바꾸면 경고 · 확인 상태가 초기화된다 — 다음 누름은 다시 경고', async () => {
    const f = await draftWithCachedWarn();
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect(warnText()).toContain('영문명이 비었습니다'));
    await otherTab((b) => ({ ...b, items: b.items.map((x) => ({ ...x, abbr: 'ABX' })) }));
    await waitFor(() => expect($('#rq-warn')).toBeNull());
    // 미리 검사가 새 바구니로 다시 돈 뒤 누름 → 다시 경고(확인 상태도 지워졌다), 올리지 않음
    await new Promise((r) => setTimeout(r, 500));
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect(warnText()).toContain('영문명이 비었습니다'));
    await new Promise((r) => setTimeout(r, 50));
    expect(f.sent).toHaveLength(0);
  });

  it('바구니 ID만 바뀌면(다른 탭) 떠 있는 경고를 지우지 않는다', async () => {
    await draftWithCachedWarn();
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect(warnText()).toContain('영문명이 비었습니다'));
    await otherTab((b) => ({ ...b, id: 'B9' }));
    await new Promise((r) => setTimeout(r, 50));
    expect(warnText()).toContain('영문명이 비었습니다');
  });
});
