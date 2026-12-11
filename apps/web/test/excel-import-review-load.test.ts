// @vitest-environment jsdom
// 사전 엑셀 일괄 5단계 — 3만 행 적재 성능(T-P3-113): 표 높이 묶기(가상화) · 쪽마다 전체 행을 다시 훑지 않기 · 거르기 · 이어 받기 결과는 그대로.
// 시간이 아니라 그린 행 수 · 행을 읽은 횟수로 판정한다.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement, createRef } from 'react';
import { MemoryRouter } from 'react-router';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { batchOf, rowOf } from './dictBatchServer';
import { ReviewStep } from '../src/pages/excel-import/ReviewStep';
import type { DictBatchPort } from '../src/pages/excel-import/dictBatchPort';
import { ToastProvider } from '../src/shell/Toast';
import type { DictBatchRow } from '../src/pages/excel-import/types';

const PAGE = 1000;
/** 50행마다 오류 1행 */
const isErr = (n: number) => n % 50 === 0;
const rowsOf = (N: number): DictBatchRow[] =>
  Array.from({ length: N }, (_, i) => rowOf({ n: i + 1, ...(isErr(i + 1) ? { st: 'err', rule: 'T-SPACE', bad: 'name', why: '용어명에 공백' } : {}) }));

type Answer = { ok: true; status: number; data: unknown } | { ok: false; status: number; error: { code: string; message: string } };
/** 쪽 조회 가짜 포트 — hold(cursor)가 true면 release()할 때까지 답하지 않는다 */
function fakePort(rows: DictBatchRow[], o: { hold?: (from: number) => boolean; failOnce?: number } = {}) {
  const asked: Array<string | null> = [];
  const waits: Array<() => void> = [];
  let failed = false;
  const answer = (from: number): Answer => {
    if (o.failOnce === from && !failed) {
      failed = true;
      return { ok: false, status: 500, error: { code: 'SERVER_INTERNAL', message: '일시적인 오류입니다' } };
    }
    const items = rows.slice(from, from + PAGE);
    return { ok: true, status: 200, data: { items, total: rows.length, nextCursor: from + PAGE < rows.length ? String(from + PAGE) : null } };
  };
  const port = {
    rowsPage: (_id: string, cursor: string | null) => {
      asked.push(cursor);
      const from = Number(cursor ?? 0);
      return new Promise<Answer>((ok) => {
        if (o.hold?.(from)) waits.push(() => ok(answer(from)));
        else ok(answer(from));
      });
    },
  } as unknown as DictBatchPort;
  return { port, asked, release: () => waits.splice(0).forEach((w) => w()) };
}

const $ = <E extends HTMLElement = HTMLElement>(s: string) => document.querySelector<E>(s);
const drawn = () => [...document.querySelectorAll<HTMLElement>('#grid-body tr[data-n]')].map((t) => Number(t.dataset.n));
/** 표에 있는 행 수(그린 행 + 가상 자리) */
const inTable = () => Number($('table.x5grid')!.getAttribute('aria-rowcount')) - 1;
const settle = () =>
  act(async () => {
    for (let i = 0; i < 400; i++) await Promise.resolve();
  });

function show(port: DictBatchPort, N: number) {
  const err = Math.floor(N / 50);
  const batch = batchOf({ id: 'b-big', status: 'ready', state: '임시 저장', counts: { new: N - err, chg: 0, same: 0, waitSame: 0, waitDiff: 0, conflict: 0, pick: 0, pre: 0, err, missing: 0 } });
  return render(
    createElement(
      MemoryRouter,
      null,
      createElement(
        ToastProvider,
        null,
        createElement(ReviewStep, { kind: 'term', batch, port, canWrite: true, roReason: '', onBatch: () => {}, onHint: () => {}, handleAuth: () => false, chipsRef: createRef<HTMLDivElement>() }),
      ),
    ),
  );
}

// 쪽 사이 시간이 시험 결과를 바꾸지 않게 타이머를 멈춰 둔다(묶어 그리는 간격은 advance로만 지난다)
beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('그리는 행(T-P3-113)', () => {
  it('[BH-excel-import-058] 표 상자의 높이가 풀려 전체 행 높이로 늘어나도 화면 높이보다 많이 그리지 않는다', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(3000 * 36);
    const f = fakePort(rowsOf(3000));
    show(f.port, 3000);
    await settle();
    expect(inTable()).toBe(3000);
    expect(drawn().length).toBeLessThanOrEqual(Math.ceil(window.innerHeight / 36) + 10);
  });

  it('[T-P3-117][BH-excel-import-041] 아래로 스크롤한 뒤 거르면 행이 줄어도 표가 비지 않고 끝 행을 그린다 — 풀면 다시 전체', async () => {
    const f = fakePort(rowsOf(3000));
    show(f.port, 3000);
    await settle();
    const box = $('#grid-scroll')!;
    box.scrollTop = 2900 * 36;
    fireEvent.scroll(box);
    expect(drawn()).toContain(2905);
    fireEvent.click($('#chips [data-f="err"]')!);
    expect(inTable()).toBe(60);
    expect(drawn()).toContain(3000);
    // 위 자리 + 그린 행이 걸러진 전체 높이를 넘지 않는다(브라우저가 스크롤을 줄여 맞춘다)
    const pad = [...document.querySelectorAll<HTMLElement>('#grid-body tr.vpad')].reduce((s, t) => s + parseInt(t.style.height, 10), 0);
    expect(pad + drawn().length * 36).toBe(60 * 36);
    fireEvent.click($('#chips [data-f=""]')!);
    expect(inTable()).toBe(3000);
    expect(drawn().length).toBeGreaterThan(20);
  });

  it('[BH-excel-import-058] 화면 감싸개(.xi2)가 본문 높이에 묶인다 — 5단계는 표만, 나머지 단계는 단계 안에서 스크롤', () => {
    const style = document.createElement('style');
    style.textContent = readFileSync(resolve(__dirname, '../src/pages/excel-import/excel-import.css'), 'utf8');
    document.head.appendChild(style);
    const box = document.createElement('div');
    box.innerHTML = '<div class="xi2" id="w"><section class="stepview on" data-step="2" id="s2"></section><section class="stepview on" data-step="5" id="s5"></section></div>';
    document.body.appendChild(box);
    const w = getComputedStyle(document.getElementById('w')!);
    expect([w.display, w.flexDirection, w.flexGrow, w.minHeight]).toEqual(['flex', 'column', '1', '0px']);
    expect(getComputedStyle(document.getElementById('s2')!).overflow).toBe('auto');
    expect(getComputedStyle(document.getElementById('s5')!).overflow).not.toBe('auto');
    style.remove();
    box.remove();
  });
});

describe('행 받기(T-P3-113)', () => {
  it('[T-P3-117] 행을 받다가 닫혀 요청이 취소(AbortError)돼도 처리되지 않은 오류가 없다 — 취소가 아닌 예외는 그대로 드러난다', async () => {
    const seen: unknown[] = [];
    const on = (e: unknown) => seen.push(e);
    const old = process.listeners('unhandledRejection');
    process.removeAllListeners('unhandledRejection');
    process.on('unhandledRejection', on);
    const tick = () => new Promise((r) => setImmediate(r));
    try {
      const port = {
        rowsPage: (_i: string, _c: string | null, _n: number, signal: AbortSignal) =>
          new Promise((_ok, no) => signal.addEventListener('abort', () => no(new DOMException('취소', 'AbortError')))),
      } as unknown as DictBatchPort;
      const v = show(port, 3000);
      await settle();
      v.unmount();
      await settle();
      await tick();
      await tick();
      expect(seen).toEqual([]);
      const boom = new Error('다른 오류');
      show({ rowsPage: () => Promise.reject(boom) } as unknown as DictBatchPort, 3000);
      await settle();
      await tick();
      await tick();
      expect(seen).toEqual([boom]);
      // 화면을 떠날 때와 진짜 오류가 겹치면 — 취소 신호가 있어도 AbortError가 아니면 드러난다(리뷰 1 · 03)
      const late = new Error('떠날 때 겹친 오류');
      const w = show(
        { rowsPage: (_i: string, _c: string | null, _n: number, signal: AbortSignal) => new Promise((_ok, no) => signal.addEventListener('abort', () => no(late))) } as unknown as DictBatchPort,
        3000,
      );
      await settle();
      w.unmount();
      await settle();
      await tick();
      await tick();
      expect(seen).toEqual([boom, late]);
    } finally {
      process.removeListener('unhandledRejection', on);
      for (const l of old) process.on('unhandledRejection', l);
    }
  });

  it('[SC-13] 3만 행 30쪽 — 행을 훑는 횟수가 쪽 수에 비례하지 않는다', async () => {
    const N = 30_000;
    let reads = 0;
    const rows = rowsOf(N).map((r) => {
      const st = r.st;
      return Object.defineProperty({ ...r }, 'st', { enumerable: true, get: () => (reads++, st) }) as DictBatchRow;
    });
    // 쪽마다 따로 그려지게 하나씩 푼다(한 act 안이면 React가 갱신을 합친다)
    const f = fakePort(rows, { hold: () => true });
    show(f.port, N);
    for (let i = 0; i < 30; i++) {
      await settle();
      f.release();
    }
    await settle();
    expect(f.asked.length).toBe(30);
    expect(inTable()).toBe(N);
    expect($('#rows-loading')).toBeNull();
    // 훑기 한 번 = 상태를 열 번 안팎 읽는다. 쪽마다 다시 훑으면(30쪽) 행마다 100번을 넘는다
    expect(reads / N).toBeLessThan(20);
  });

  it('첫 쪽은 바로 보이고, 뒤 쪽은 진행 문구를 쪽마다 올리며 간격을 두고 묶어 넣는다', async () => {
    let gate = false;
    const f = fakePort(rowsOf(4000), { hold: (from) => from === 1000 || (gate && from >= 2000) || from === 3000 });
    gate = true;
    show(f.port, 4000);
    await settle();
    expect(inTable()).toBe(1000);
    f.release();
    await settle();
    expect($('#rows-loading')!.textContent).toContain('2000 / 4000');
    expect(inTable()).toBe(1000);
    f.release();
    await settle();
    expect($('#rows-loading')!.textContent).toContain('3000 / 4000');
    expect(inTable()).toBe(1000);
    act(() => vi.advanceTimersByTime(1000));
    expect(inTable()).toBe(3000);
    // 마지막 쪽은 기다리지 않는다
    f.release();
    await settle();
    expect($('#rows-loading')).toBeNull();
    expect(inTable()).toBe(4000);
  });

  it('[BH-excel-import-041] 받는 중에 거르면 받은 행에서 바로 걸러지고, 나머지가 오면 같은 조건으로 더해진다', async () => {
    const f = fakePort(rowsOf(2000), { hold: (from) => from === 1000 });
    show(f.port, 2000);
    await settle();
    fireEvent.click($('#chips [data-f="err"]')!);
    expect(inTable()).toBe(20);
    expect(drawn().slice(0, 3)).toEqual([50, 100, 150]);
    expect($('#errbar [data-rule="T-SPACE"]')!.textContent).toContain('20');
    f.release();
    await settle();
    expect(inTable()).toBe(40);
    expect($('#errbar [data-rule="T-SPACE"]')!.textContent).toContain('40');
    fireEvent.click($('#chips [data-f=""]')!);
    expect(inTable()).toBe(2000);
  });

  it('[TP3113-01][BH-excel-import-056] 중간 쪽이 표에 들어가기 전에 F8을 눌러도 표에 있는 오류 행으로만 간다', async () => {
    const f = fakePort(rowsOf(3000), { hold: (from) => from > 0 });
    show(f.port, 3000);
    await settle();
    // 표에 있는 마지막 오류(1000)까지
    for (let i = 0; i < 20; i++) fireEvent.keyDown(document.body, { key: 'F8' });
    expect($('#pn-row h2')!.textContent).toContain('1001행');
    f.release();
    await settle();
    expect($('#rows-loading')!.textContent).toContain('2000 / 3000');
    fireEvent.keyDown(document.body, { key: 'F8' });
    // 다음 오류 1050은 아직 표에 없다 — 표의 첫 오류로 돌아가고 선택 · 패널 · 포커스가 같은 행
    expect($('#grid-body tr.sel')!.dataset.n).toBe('50');
    expect($('#pn-row h2')!.textContent).toContain('51행');
    expect(document.activeElement).toBe($('#grid-body tr[data-n="50"] td[data-f="name"]'));
    // 표에 들어온 뒤에는 이어서 다음 쪽 오류로
    act(() => vi.advanceTimersByTime(1000));
    for (let i = 0; i < 20; i++) fireEvent.keyDown(document.body, { key: 'F8' });
    expect($('#grid-body tr.sel')!.dataset.n).toBe('1050');
    expect(document.activeElement).toBe($('#grid-body tr[data-n="1050"] td[data-f="name"]'));
  });

  it('[TP3113-02][BH-excel-import-041] 중간 쪽이 표에 들어가기 전에 거르면 표 · 규칙 건수가 같은 행을 센다', async () => {
    const f = fakePort(rowsOf(3000), { hold: (from) => from > 0 });
    show(f.port, 3000);
    await settle();
    f.release();
    await settle();
    expect($('#rows-loading')!.textContent).toContain('2000 / 3000');
    fireEvent.click($('#chips [data-f="err"]')!);
    expect(inTable()).toBe(20);
    expect($('#errbar [data-rule="T-SPACE"]')!.textContent).toMatch(/ 20$/);
    act(() => vi.advanceTimersByTime(1000));
    expect(inTable()).toBe(40);
    expect($('#errbar [data-rule="T-SPACE"]')!.textContent).toMatch(/ 40$/);
  });

  it('[TP3113-02] 중간 쪽이 표에 들어가기 전에 떠나면 기다리던 반영을 버리고 더 받지 않는다', async () => {
    const f = fakePort(rowsOf(4000), { hold: (from) => from > 0 });
    const view = show(f.port, 4000);
    await settle();
    f.release();
    await settle();
    expect(vi.getTimerCount()).toBe(1);
    expect(f.asked).toEqual([null, '1000', '2000']);
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
    f.release();
    await settle();
    expect(f.asked).toEqual([null, '1000', '2000']);
  });

  it('[TP3105-05] 중간 쪽이 실패하면 받은 행을 바로 모두 보이고, [다시 시도]는 그 쪽부터 — 겹치거나 빠지는 행이 없다', async () => {
    const f = fakePort(rowsOf(5000), { failOnce: 3000 });
    show(f.port, 5000);
    await settle();
    expect($('#rows-failed')!.textContent).toContain('3000 / 5000행만 받았습니다');
    expect(inTable()).toBe(3000);
    fireEvent.click($('#rows-retry')!);
    await settle();
    expect(f.asked).toEqual([null, '1000', '2000', '3000', '3000', '4000']);
    expect($('#rows-failed')).toBeNull();
    expect(inTable()).toBe(5000);
    // 행 번호 순서 — 화면마다 내려가며 그린 행을 모으면 1 ~ 5000이 차례로 한 번씩
    const sc = $('#grid-scroll')!;
    const seen: number[] = [];
    for (let top = 0; top < 5000; top += 25) {
      act(() => {
        sc.scrollTop = top * 36;
        fireEvent.scroll(sc);
      });
      const ns = drawn();
      expect(ns).toEqual(ns.map((_, i) => ns[0]! + i));
      seen.push(...ns.filter((n) => n > (seen.at(-1) ?? 0)));
    }
    expect(seen).toEqual(Array.from({ length: 5000 }, (_, i) => i + 1));
  });
});
