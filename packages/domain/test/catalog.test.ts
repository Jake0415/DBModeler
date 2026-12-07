import { describe, expect, it } from 'vitest';
import { SYSTEM_CODE_RE } from '../src/catalog.js';

describe('[TP2401-01] SYSTEM_CODE_RE — 목업 settings.html 328 · 329줄 시스템 코드 형식', () => {
  it('[TP2401-01] 영문 대문자로 시작하는 대문자 · 숫자 2 ~ 10자만 허용(밑줄 · 11자 이상 · 소문자 거부)', () => {
    for (const ok of ['ERP', 'A1', 'RQMS', 'ABCDEFGHIJ']) expect(SYSTEM_CODE_RE.test(ok)).toBe(true);
    for (const bad of ['A_B', 'ABCDEFGHIJK', 'A', '1AB', 'erp', 'ERP-1', '전체', '']) expect(SYSTEM_CODE_RE.test(bad)).toBe(false);
  });
});
