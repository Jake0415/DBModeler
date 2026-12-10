// @vitest-environment jsdom
// 정의서 가져오기 공용 매핑 줄(T-P3-107) — 서버 읽기 결과 SheetMapping(rules mapHeaders)을 사전 엑셀 일괄 ‘열 매핑 확인’과 같은 요약 줄로.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import type { SheetMapping } from '@neodb/api-client';
import { MODEL_DEF_HEADER_SPEC } from '@neodb/domain';
import { mapHeaders } from '@neodb/rules';
import { renderApp } from './render';
import { meOf } from './fixtures';
import { area, fakeCatalog, sys } from './catalogServer';
import { fakeImports, uploadFetch, xlsx, type FakeImports } from './modelImportServer';
import { mapNotes } from '../src/pages/import-excel/MapSum';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** 서버와 같은 공용 매핑으로 시트 결과를 만든다 */
const sheetOf = (sheet: string, headers: string[]): SheetMapping => {
  const m = mapHeaders(headers, MODEL_DEF_HEADER_SPEC);
  return { sheet, data: true, columns: m.columns, missing: m.missing, req: m.req, legacy: m.legacy };
};
const FULL = ['테이블 물리명', '컬럼 물리명', '컬럼 논리명', '컬럼 타입'];

function setup(prep: (f: FakeImports) => void) {
  const cat = fakeCatalog(meOf('tmod'), [sys({ code: 'ERP', name: '통합ERP' })], [area({ id: 'e_hr', name: '인사관리' })]);
  const imp = fakeImports(cat.responder);
  prep(imp);
  vi.stubGlobal('fetch', uploadFetch(imp.responder));
  renderApp('/import-excel?system=ERP', imp.responder);
  return imp;
}
const $ = (s: string) => document.querySelector<HTMLElement>(s);
async function toPreview() {
  const input = await waitFor(() => {
    const el = $('#xi-file') as HTMLInputElement | null;
    if (!el) throw new Error('파일 칸 없음');
    return el;
  });
  Object.defineProperty(input, 'files', { value: [xlsx()], configurable: true });
  fireEvent.change(input);
  await waitFor(() => expect($('#steps [aria-current="step"]')?.textContent).toContain('가져올 위치'));
  fireEvent.click($('#xi-next')!);
  await waitFor(() => expect($('#steps [aria-current="step"]')?.textContent).toContain('검사 · 미리보기'));
}

describe('[SC-36a] 정의서 가져오기 — 공용 매핑 요약 줄', () => {
  it('[SC-36a] ③ 미리보기 위 — 시트마다 ‘{시트} | 필수 항목 n/m 연결 | 알림’ · ‘머리글 이름으로 자동 연결했습니다’', async () => {
    setup((f) => {
      f.sheets = [sheetOf('테이블 설계', [...FULL, '담당자', '컬럼 물리명']), sheetOf('작성가이드', [])];
      f.sheets[1]!.data = false;
    });
    await toPreview();
    await waitFor(() => expect($('#xi-map')).not.toBeNull());
    const rows = [...document.querySelectorAll('#xi-map .mapsum')];
    expect(rows.map((r) => r.getAttribute('data-sheet'))).toEqual(['테이블 설계']);
    expect(rows[0]!.textContent).toBe('테이블 설계필수 항목 4/4 연결겹친 열 1 ‘컬럼 물리명’ 열은 앞 열과 같은 항목이라 읽지 않습니다가져오지 않음 1 ‘담당자’ 열은 가져오지 않습니다');
    expect([...rows[0]!.querySelectorAll('.badge')].map((b) => b.className)).toEqual(['badge b-warning', 'badge b-info']);
    expect($('#xi-map')!.textContent).toContain('머리글 이름으로 자동 연결했습니다(위치로 연결하지 않음).');
  });

  it('[SC-36a] 매핑 결과가 없는 묶음(서버 sheets 빈 목록)에는 줄을 그리지 않는다', async () => {
    setup(() => undefined);
    await toPreview();
    await waitFor(() => expect(screen.getByText(/검사 · 미리보기/, { selector: 'h2' })).toBeTruthy());
    expect($('#xi-map')).toBeNull();
  });
});

describe('[SC-36a] mapNotes — 공용 매핑 결과 → 알림 배지', () => {
  it('[SC-36a] 모두 연결 · 남는 열 없음 → 알림 없음', () => {
    expect(mapNotes(sheetOf('s', FULL))).toEqual([]);
  });
  it('[SC-36a] 빠진 필수 — 이름(명세 라벨)으로', () => {
    const s = sheetOf('s', ['테이블 물리명', '컬럼 물리명']);
    expect(s.req).toBe('2/4');
    expect(mapNotes(s)).toEqual([{ badge: '빠진 필수 2', tone: 'warning', text: '‘컬럼 논리명’, ‘컬럼 타입’ 열이 없습니다' }]);
  });
  it('[SC-36a] 예전 양식 · 빈 머리글 열은 가져오지 않음으로 세지 않는다', () => {
    const s = { ...sheetOf('s', [...FULL, '']), legacy: true };
    expect(mapNotes(s)).toEqual([{ badge: '예전 양식', tone: 'info', text: '표준용어 · 원천 열은 가져오지 않습니다' }]);
  });
});
