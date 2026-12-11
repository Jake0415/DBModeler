// @vitest-environment jsdom
// TPG6F34-07: 사전 목록 머리 체크(모두 고르기) — 고른 단어 · 도메인의 상세(삭제 가능 여부, 목업 dictionary.html 336 ~ 337줄)를 읽을 때 동시 요청은 6건까지
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, configure, fireEvent, waitFor } from '@testing-library/react';
import { renderApp } from './render';
import { fakeAuth } from './authServer';
import { meOf } from './fixtures';
import { fakeDict, loadedRows, searchItem } from './dictServer';
import { DETAIL_LIMIT, makeLimit } from '../src/pages/dictionary/limit';

configure({ asyncUtilTimeout: 8000 });
class FakeIO {
  observe() {}
  disconnect() {}
  unobserve() {}
}
beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('IntersectionObserver', FakeIO);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const tick = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('[TPG6F34-07] 동시 요청 상한', () => {
  it('makeLimit — 상한을 넘지 않고 모두 끝난다 · 취소한 일은 시작하지 않는다', async () => {
    const limit = makeLimit(3);
    let now = 0;
    let max = 0;
    let started = 0;
    const job = async () => {
      started++;
      now++;
      max = Math.max(max, now);
      await tick(5);
      now--;
      return 1;
    };
    const ac = new AbortController();
    ac.abort();
    const off = limit(job, ac.signal).catch((e: unknown) => (e as Error).name);
    const all = await Promise.all(Array.from({ length: 20 }, () => limit(job)));
    expect(all).toHaveLength(20);
    expect(max).toBe(3);
    expect(await off).toBe('AbortError');
    expect(started).toBe(20);
  });

  // F-825: 대기열에 들어간 뒤(앞 일이 자리를 차지한 동안) 취소된 일은 차례가 와도 시작하지 않는다
  it('makeLimit — 줄을 선 뒤 취소된 일은 차례가 와도 시작하지 않고 AbortError, 뒤 일은 이어서 시작한다', async () => {
    const limit = makeLimit(1);
    const ran: string[] = [];
    let release: () => void = () => {};
    const first = limit(() => new Promise<string>((r) => (release = () => r('a'))).then((v) => (ran.push(v), v)));
    const ac = new AbortController();
    const queued = limit(async () => (ran.push('b'), 'b'), ac.signal).catch((e: unknown) => (e as Error).name);
    const after = limit(async () => (ran.push('c'), 'c'));
    await tick(0);
    expect(ran).toEqual([]); // 첫 일이 자리를 차지 — 둘은 줄에서 기다린다
    ac.abort();
    release();
    expect(await first).toBe('a');
    expect(await queued).toBe('AbortError');
    expect(await after).toBe('c');
    expect(ran).toEqual(['a', 'c']); // 취소된 b는 시작하지 않았다
  });

  // T-P3-115: 취소된 대기를 하나씩 되부르면(재귀) 대기열 길이만큼 호출 스택이 깊어져 RangeError로 멈춘다
  it('[T-P3-115] makeLimit — 줄을 선 1만 건이 한꺼번에 취소돼도 모두 AbortError로 끝나고, 뒤에 남은 일이 이어서 시작한다', async () => {
    const COUNT = 10_000;
    const limit = makeLimit(1);
    let release: () => void = () => {};
    const first = limit(() => new Promise<string>((r) => (release = () => r('a'))));
    const ac = new AbortController();
    let started = 0;
    const names: Record<string, number> = {};
    for (let i = 0; i < COUNT; i++) {
      limit(async () => void started++, ac.signal).catch((e: unknown) => {
        const n = (e as Error).name;
        names[n] = (names[n] ?? 0) + 1;
      });
    }
    const ran: string[] = [];
    void limit(async () => ran.push('b'));
    void limit(async () => ran.push('c'));
    const thrown: unknown[] = [];
    const onThrown = (e: unknown) => thrown.push(e);
    process.on('unhandledRejection', onThrown);
    try {
      ac.abort();
      release();
      expect(await first).toBe('a');
      await tick(50);
    } finally {
      process.off('unhandledRejection', onThrown);
    }
    expect(thrown).toEqual([]);
    expect(names).toEqual({ AbortError: COUNT });
    expect(started).toBe(0);
    expect(ran).toEqual(['b', 'c']);
  });

  it('[T-P3-115] makeLimit — 일이 동기로 던져도 그 일만 실패하고 자리가 새지 않아 뒤 일이 이어서 시작한다', async () => {
    const limit = makeLimit(1);
    const boom = (m: string) => () => {
      throw new Error(m);
    };
    const msg = (e: unknown) => (e as Error).message;
    const out: string[] = [];
    const put = (v: string) => out.push(v);
    void limit<string>(boom('x')).then(put, (e: unknown) => put(msg(e))); // 바로 시작
    void limit<string>(boom('y')).then(put, (e: unknown) => put(msg(e))); // 줄을 섰다가 시작
    void limit(async () => 'z').then(put, (e: unknown) => put(msg(e)));
    await tick(50);
    expect(out).toEqual(['x', 'y', 'z']);
  });

  it('[BH-dictionary-076] 머리 체크로 단어 40건을 고르면 상세 요청은 동시 6건 이하로 나가고 모두 받는다', async () => {
    const words = Array.from({ length: 40 }, (_, i) => searchItem({ id: `W-${100 + i}`, kind: 'word', name: `단어${i}`, abbr: `W${i}` }));
    const d = fakeDict(fakeAuth(meOf('tmod')), words, []);
    let now = 0;
    let max = 0;
    let seen = 0;
    renderApp('/dictionary?all=1', async (url, init) => {
      if (/^\/api\/v1\/dictionary\/word\/W-\d+$/.test(new URL(url, 'http://x').pathname)) {
        seen++;
        now++;
        max = Math.max(max, now);
        await tick(10);
        now--;
      }
      return d.responder(url, init);
    });
    await waitFor(() => expect(loadedRows()).toBe(40));
    fireEvent.click(document.querySelector('#ck-all')!);
    await waitFor(() => expect(seen).toBe(40));
    expect(max).toBeGreaterThan(1);
    expect(max).toBeLessThanOrEqual(DETAIL_LIMIT);
  });
});
