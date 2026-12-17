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
  it('[BH-standardize-006] 표시 권한 — 그 자리에서(기다림 없이) 확인 · 소비 · 두 번째부터 거절 · 표지를 남기지 않음(TP6R06-RR1-01)', () => {
    const r = claimImport('T1');
    // 기다리는 틈이 없다 — 얻는 도중 화면을 떠나 소비만 되고 아무 탭도 못 보이는 경로가 없다
    expect(r).toBe(true);
    expect(importUsed('T1')).toBe(true);
    expect(claimImport('T1')).toBe(false);
    expect(Object.keys(localStorage).filter((k) => k !== KEY)).toEqual([]);
  });
  it('[BH-standardize-006] 표시 권한 — 공유 저장소에 소비를 남기지 못하면 얻지 못한다(저장소 없음 · 기록 실패 — TP6R06-RR1-02)', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
    expect(claimImport('S1')).toBe(false);
    expect(claimImport('S1')).toBe(false);
    vi.restoreAllMocks();
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    expect(claimImport('S2')).toBe(false);
    vi.restoreAllMocks();
    const ls = Object.getOwnPropertyDescriptor(window, 'localStorage')!;
    Object.defineProperty(window, 'localStorage', { configurable: true, get: () => { throw new Error('SecurityError'); } });
    try {
      expect(claimImport('S3')).toBe(false);
      expect(claimImport('S3')).toBe(false);
    } finally {
      Object.defineProperty(window, 'localStorage', ls);
    }
    // 쓰기 실패 · 저장소 없음은 아무것도 남기지 않는다(S2는 읽기만 실패 — 쓴 기록이 있어도 확인하지 못해 얻지 않음)
    expect(importUsed('S1') || importUsed('S3')).toBe(false);
  });
  it('[BH-standardize-006] 저장 실패는 넘어간다', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
    expect(() => markImportUsed('z')).not.toThrow();
    expect(importUsed('z')).toBe(false);
  });
});
