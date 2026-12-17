// @vitest-environment jsdom
// [BH-standardize-006] 가져오기 요약 한 번만(목업 standardize.html 118 ~ 123 · F-017) — 소비 기록
import { afterEach, describe, expect, it, vi } from 'vitest';
import { claimImport, importUsed, markImportUsed } from '../../src/pages/standardize/importOnce';

const KEY = 'neodb-std-imp-used';
afterEach(() => {
  localStorage.removeItem(KEY);
  vi.restoreAllMocks();
});

describe('importOnce', () => {
  it('[BH-standardize-006] 소비 전 false → 소비 뒤 true · 여러 번 남겨도 하나', () => {
    expect(importUsed('a')).toBe(false);
    markImportUsed('a');
    markImportUsed('a');
    expect(importUsed('a')).toBe(true);
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual(['a']);
  });
  it('[BH-standardize-006] 최근 50개만 남긴다 · 깨진 저장값은 빈 목록', () => {
    for (let i = 0; i < 55; i++) markImportUsed(`i${i}`);
    expect(importUsed('i0')).toBe(false);
    expect(importUsed('i54')).toBe(true);
    localStorage.setItem(KEY, '{bad');
    expect(importUsed('i54')).toBe(false);
    localStorage.setItem(KEY, '{"x":1}');
    expect(importUsed('x')).toBe(false);
  });
  it('[BH-standardize-006] 표시 권한 — 잠금(navigator.locks) 안에서 한 번만 얻는다 · 두 탭이 동시에 물어도 하나만(TP6R06-02)', async () => {
    let tail = Promise.resolve();
    const request = vi.fn((_n: string, fn: () => Promise<boolean>) => {
      const r = tail.then(() => new Promise<void>((ok) => setTimeout(ok, 5))).then(fn);
      tail = r.then(() => undefined);
      return r;
    });
    vi.stubGlobal('navigator', { ...navigator, locks: { request } });
    const got = await Promise.all([claimImport('L1'), claimImport('L1')]);
    expect(got.filter(Boolean)).toHaveLength(1);
    expect(request).toHaveBeenCalledTimes(2);
    expect(request.mock.calls[0]![0]).toBe('neodb-std-imp-used:L1');
    expect(importUsed('L1')).toBe(true);
    expect(await claimImport('L1')).toBe(false);
    vi.unstubAllGlobals();
  });
  it('[BH-standardize-006] 표시 권한 — 잠금이 없으면 저장소 표지로 한 곳만 · 오래된 표지는 무시 · 이미 소비면 거절(TP6R06-02)', async () => {
    expect('locks' in navigator).toBe(false);
    const got = await Promise.all([claimImport('T1'), claimImport('T1')]);
    expect(got).toEqual([true, false]);
    expect(importUsed('T1')).toBe(true);
    expect(localStorage.getItem('neodb-std-imp-used-own:T1')).toBeNull();
    expect(await claimImport('T1')).toBe(false);
    // 다른 탭이 표지를 남긴 채 사라졌다(5초 넘음) — 무시하고 얻는다
    localStorage.setItem('neodb-std-imp-used-own:T2', `x|${Date.now() - 6000}`);
    expect(await claimImport('T2')).toBe(true);
    // 다른 탭이 지금 얻는 중 — 거절
    localStorage.setItem('neodb-std-imp-used-own:T3', `x|${Date.now()}`);
    expect(await claimImport('T3')).toBe(false);
    localStorage.removeItem('neodb-std-imp-used-own:T3');
  });
  it('[BH-standardize-006] 표시 권한 — 기다리는 사이 다른 탭이 표지를 덮으면 진다(TP6R06-02)', async () => {
    const p = claimImport('T4');
    localStorage.setItem('neodb-std-imp-used-own:T4', `other|${Date.now()}`);
    expect(await p).toBe(false);
    expect(importUsed('T4')).toBe(false);
    localStorage.removeItem('neodb-std-imp-used-own:T4');
  });
  it('[BH-standardize-006] 저장 실패는 넘어간다', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
    expect(() => markImportUsed('z')).not.toThrow();
    expect(importUsed('z')).toBe(false);
  });
});
