// @vitest-environment jsdom
// T-P5-215 — 가져오기 이력 ‘종류’ 칸: 이력 항목의 kind로 표시(목업 import.html 389 KIND = { excel: '모델 엑셀', ddl: 'DDL' } · 416 모르는 값은 글자 그대로).
// DB 카탈로그 가져오기(kind dbcat — C3 §3 · C3-5)는 목업대로 ‘DDL’.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, waitFor } from '@testing-library/react';
import type { Area, ModelImportHistoryEntry } from '@neodb/api-client';
import { renderApp } from './render';
import { meOf } from './fixtures';
import { area, fakeCatalog, sys } from './catalogServer';
import { fakeImports, histEntry, uploadFetch } from './modelImportServer';
import { importKindLabel } from '../src/pages/import-excel/Done';

const AREAS: Area[] = [area({ id: 'e_hr', name: '인사관리' })];

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('가져오기 이력 ‘종류’ 칸(T-P5-215)', () => {
  it('[TP5215-01] 종류 글자 — model_def = 모델 엑셀 · ddl = DDL · dbcat = DDL · 모르는 값 = 글자 그대로', () => {
    expect(importKindLabel('model_def')).toBe('모델 엑셀');
    expect(importKindLabel('ddl')).toBe('DDL');
    expect(importKindLabel('dbcat')).toBe('DDL');
    expect(importKindLabel('other' as ModelImportHistoryEntry['kind'])).toBe('other');
    // F-1673 — 매핑 객체의 상속 속성 이름이어도 글자 그대로(직접 정의된 키만 조회)
    for (const k of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) expect(importKindLabel(k as ModelImportHistoryEntry['kind'])).toBe(k);
  });

  it('[TP5215-02] 이력 표 — 엑셀 · DDL · DB 카탈로그 가져오기 행마다 종류 칸이 출처대로', async () => {
    const cat = fakeCatalog(meOf('tmod'), [sys({ code: 'ERP', name: '통합ERP' })], AREAS);
    const imp = fakeImports(cat.responder);
    imp.history = [
      histEntry({ id: 'imp-x', kind: 'model_def', fileName: '인사.xlsx' }),
      histEntry({ id: 'imp-d', kind: 'ddl', fileName: 'hr.sql' }),
      histEntry({ id: 'imp-c', kind: 'dbcat', fileName: 'DB 카탈로그 3' }),
    ];
    vi.stubGlobal('fetch', uploadFetch(imp.responder));
    renderApp('/import-excel?system=ERP&area=e_hr', imp.responder);
    const kindOf = (file: string) =>
      [...document.querySelectorAll<HTMLTableRowElement>('#xi-hist tbody tr')].find((tr) => tr.cells[2]?.textContent?.includes(file))?.cells[1]?.textContent;
    await waitFor(() => expect(kindOf('인사.xlsx')).toBe('모델 엑셀'));
    expect(kindOf('hr.sql')).toBe('DDL');
    expect(kindOf('DB 카탈로그 3')).toBe('DDL');
  });
});
