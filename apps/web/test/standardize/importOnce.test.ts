// @vitest-environment jsdom
// [BH-standardize-006] 가져오기 요약 한 번만(목업 standardize.html 118 ~ 123 · F-017) — 소비 기록
import { afterEach, describe, expect, it, vi } from 'vitest';
import { importUsed, markImportUsed } from '../../src/pages/standardize/importOnce';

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
  it('[BH-standardize-006] 저장 실패는 넘어간다', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
    expect(() => markImportUsed('z')).not.toThrow();
    expect(importUsed('z')).toBe(false);
  });
});
