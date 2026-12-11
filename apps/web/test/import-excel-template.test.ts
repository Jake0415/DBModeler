// @vitest-environment jsdom
// 엑셀 정의서 가져오기 — 양식 내려받기와 감사(F-1135, T-P3-403). 목업 import-excel.html 60 ~ 63 · 221 ~ 231줄.
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeCatalog, sys, typeMap } from './catalogServer';
import { meOf } from './fixtures';
import { fakeImports } from './modelImportServer';
import { renderApp, type Responder } from './render';

const saved: Array<{ name: string; blob: Blob }> = [];
let audits: unknown[] = [];
type Audit = { status: number; body?: unknown };
function setup(id = 'tmod', audit: () => Audit | Promise<Audit> =() => ({ status: 204 })) {
  const cat = fakeCatalog(meOf(id), [sys({ code: 'ERP', name: '통합ERP' })]);
  cat.maps.ERP = typeMap('ERP', { rules: { V: [{ lo: 1, hi: null, t: 'NVARCHAR2(n)' }], N: [{ lo: 1, hi: 38, t: 'NUMBER(p,s)' }], T: [{ lo: 0, hi: 0, t: 'DATE' }] } });
  const imp = fakeImports(cat.responder);
  const responder: Responder = (url, init) => {
    if (new URL(url, 'http://x').pathname !== '/api/v1/audit/client-events') return imp.responder(url, init);
    audits.push(JSON.parse(String(init.body)));
    return audit();
  };
  renderApp('/import-excel?system=ERP', responder);
}
const button = () => screen.findByRole('button', { name: '양식 내려받기 (.xlsx)' });

beforeEach(() => {
  localStorage.clear();
  saved.length = 0;
  audits = [];
  let blob: Blob;
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (b: Blob) => ((blob = b), 'blob:x'), revokeObjectURL: () => {} }));
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    if (this.download) saved.push({ name: this.download, blob });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('양식 내려받기', () => {
  it('[BH-import-excel-005] 두 시트 파일 · 예시 타입 · 토스트, 그리고 감사 사건을 한 번 보낸다', async () => {
    setup();
    const b = await button();
    await waitFor(() => expect(document.querySelector('#xi-tpl-note')!.textContent).toBe('예시 타입: Oracle 19c 매핑(NVARCHAR2 · NUMBER · DATE)'));
    fireEvent.click(b);
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]!.name).toBe('테이블설계_양식_ERP.xlsx');
    const txt = await new Promise<string>((r) => {
      const f = new FileReader();
      f.onload = () => r(String(f.result));
      f.readAsText(saved[0]!.blob);
    });
    for (const x of ['name="테이블 설계"', 'name="작성가이드"', 'xl/worksheets/sheet2.xml', '참조 컬럼', '근무시간', '>NVARCHAR2<', '이 시스템(Oracle 19c) 매핑의 타입을 권합니다']) expect(txt).toContain(x);
    expect(audits).toEqual([{ event: 'import.template_download', system: 'ERP' }]);
    expect(document.querySelector('#toasts')!.textContent).toContain('양식을 내려받았습니다 — ‘테이블 설계’ 시트에 한 행씩 쓰세요');
  });
  it('감사가 저장된 뒤에만 파일이 나간다 — 실패하면 알리고 [다시 시도]로 받는다(조회만 하는 사람도)', async () => {
    let n = 0;
    setup('tview', () => (++n === 1 ? { status: 503, body: { code: 'SERVER_INTERNAL', message: 'x' } } : { status: 204 }));
    const b = await button();
    await waitFor(() => expect(b.hasAttribute('disabled')).toBe(false));
    fireEvent.click(b);
    const again = await screen.findByRole('button', { name: '다시 시도' });
    expect(document.querySelector('#toasts')!.textContent).toContain('양식을 내려받지 못했습니다');
    expect(saved).toHaveLength(0);
    fireEvent.click(again);
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(audits).toHaveLength(2);
  });
  it('감사 답을 기다리는 동안은 파일이 없고, 두 번 눌러도 한 번만 보낸다', async () => {
    let answer!: (x: { status: number }) => void;
    setup('tmod', () => new Promise((r) => (answer = r)));
    const b = await button();
    await waitFor(() => expect(b.hasAttribute('disabled')).toBe(false));
    fireEvent.click(b);
    fireEvent.click(b);
    await waitFor(() => expect(audits).toHaveLength(1));
    expect(saved).toHaveLength(0);
    answer({ status: 204 });
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(audits).toHaveLength(1);
  });
  it('감사가 거절되면(403) 서버 글을 알리고 파일은 나가지 않는다', async () => {
    setup('tmod', () => ({ status: 403, body: { code: 'FORBIDDEN_SCOPE', message: '담당 시스템 밖이라 할 수 없습니다' } }));
    const b = await button();
    await waitFor(() => expect(b.hasAttribute('disabled')).toBe(false));
    fireEvent.click(b);
    await waitFor(() => expect(document.querySelector('#toasts')!.textContent).toContain('담당 시스템 밖이라 할 수 없습니다'));
    expect(saved).toHaveLength(0);
  });
});
