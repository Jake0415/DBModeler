// @vitest-environment jsdom
// T-P5-005 — 설정 › 시스템 탭 후속: F-1511(409 뒤 ‘서버 값 확인 못 함’을 시스템 컬럼 행에 표시) · F-1520(버리고 이동 · 페이지가 내려간 뒤 늦은 409가 감시를 남기지 않음) ·
// BH-settings-047([영향 미리보기] — D-159 ⑨: 이미 있는 naming-preview API로, 목업 settings.html 102줄 ‘대상 DBMS’ 행 버튼).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderApp } from './render';
import { meOf } from './fixtures';
import { area, fakeCatalog, sentOf, sys } from './catalogServer';
import { sysColumnsKey } from '../src/pages/settings/system/SysLife';
import { SysDrafts } from '../src/pages/settings/system/sysDrafts';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const ERP = sys({ code: 'ERP', name: '통합ERP', description: '전사', rev: 3 });
const hide = () => screen.getByLabelText('논리 모델에는 표시하지 않음') as HTMLInputElement;
const toasts = () => [...document.querySelectorAll('.toasts .toast .tx')].map((t) => t.textContent ?? '');
const COLS = { hideInLogical: true, codeTableRegOnly: false };

describe('SysDrafts — 늦은 409 감시(F-1520)', () => {
  it('버리고 이동(clear) 뒤 늦게 온 409 — 확인 못 함으로 두지 않고, 다시 읽기 감시는 걸자마자 끝낸다', () => {
    const d = new SysDrafts();
    d.editCols(COLS, { ...COLS, hideInLogical: false });
    expect(d.submitCols({ ...COLS, hideInLogical: false })).toBe(true);
    d.clear();
    d.failCols(null, true);
    expect(d.colsUnverified).toBe(false);
    const stop = vi.fn();
    d.watchCols(stop);
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it('페이지가 내려가면(dispose) 걸린 감시를 끝내고, 그 뒤 등록하는 감시도 바로 끝낸다 — 다시 올라오면(revive) 평소대로', () => {
    const d = new SysDrafts();
    d.editCols(COLS, { ...COLS, hideInLogical: false });
    d.submitCols({ ...COLS, hideInLogical: false });
    d.failCols(null, true);
    expect(d.colsUnverified).toBe(true);
    const first = vi.fn();
    d.watchCols(first);
    expect(first).not.toHaveBeenCalled();
    d.dispose();
    expect(first).toHaveBeenCalledTimes(1);
    expect(d.colsUnverified).toBe(false);
    const late = vi.fn();
    d.failCols(null, true);
    d.watchCols(late);
    expect(late).toHaveBeenCalledTimes(1);
    expect(d.colsUnverified).toBe(false);
    d.revive();
    d.editCols(COLS, { ...COLS, codeTableRegOnly: true });
    d.submitCols({ ...COLS, codeTableRegOnly: true });
    d.failCols(null, true);
    expect(d.colsUnverified).toBe(true);
  });

  it('확인 못 함이 풀리면(다시 읽기 성공 · 되돌리기) 구독자에게 알린다 — 화면 표시가 사라지게(F-1511)', () => {
    const d = new SysDrafts();
    const sub = vi.fn();
    d.subscribe(sub);
    d.editCols(COLS, { ...COLS, hideInLogical: false });
    d.submitCols({ ...COLS, hideInLogical: false });
    d.failCols(null, true);
    sub.mockClear();
    d.verifyCols({ ...COLS, codeTableRegOnly: true });
    expect(d.colsUnverified).toBe(false);
    expect(sub).toHaveBeenCalled();
  });
});

describe('시스템 컬럼 행 — 409 뒤 서버 값 확인 못 함 표시(F-1511)', () => {
  it('409 → 다시 읽기 실패면 행에 ‘서버 값을 아직 확인하지 못했습니다’, 다시 읽기가 성공하면 사라진다', async () => {
    const f = fakeCatalog(meOf('tadm'), [ERP], [area({ id: 'a1', name: '인사관리' })]);
    const ctl = { failGet: false };
    const view = renderApp('/settings?sys=ERP#sys', async (url, init) => {
      const path = new URL(url, 'http://x').pathname;
      if ((init.method ?? 'GET') === 'GET' && path === '/api/v1/system-columns' && ctl.failGet) return { status: 500, body: { code: 'SERVER_INTERNAL', message: '서버 오류' } };
      return f.responder(url, init);
    });
    await waitFor(() => expect(hide().checked).toBe(true));
    // 다른 관리자가 그사이 저장(rev 올라감) → 이 화면의 저장은 409
    f.cols = { ...f.cols, codeTableRegOnly: !f.cols.codeTableRegOnly, rev: f.cols.rev + 1 };
    fireEvent.click(hide());
    ctl.failGet = true;
    fireEvent.click(document.querySelector('#sb-save')!);
    await waitFor(() => expect(sentOf(f, 'PUT', '/api/v1/system-columns')).toHaveLength(1));
    await waitFor(() => expect(document.querySelector('#col-unverified')?.textContent).toBe('서버 값을 아직 확인하지 못했습니다 — 다시 읽기에 성공하면 이 표시가 사라집니다'));
    ctl.failGet = false;
    await act(async () => {
      await view.queryClient.refetchQueries({ queryKey: sysColumnsKey() });
    });
    await waitFor(() => expect(document.querySelector('#col-unverified')).toBeNull());
  });
});

describe('[영향 미리보기] — BH-settings-047(D-159 ⑨)', () => {
  const PREVIEW = {
    dbms: 'Oracle',
    before: ERP.naming,
    after: ERP.naming,
    rows: [
      { sample: 0, kind: 'table', before: 'DLVRBL_M', after: 'TB_DLVRBL_M', changed: true, warn: null },
      { sample: 0, kind: 'pk', before: 'DLVRBL_M_PK', after: 'DLVRBL_M_PK', changed: false, warn: null },
      { sample: 1, kind: 'table', before: 'RQRM_D', after: 'TB_RQRM_D', changed: true, warn: '이름이 30자를 넘습니다' },
    ],
  };
  it('[BH-settings-047] 대상 DBMS 행 [영향 미리보기] → 지금 편집 중인 템플릿으로 미리보기(표본 없이 — 서버가 고름) · 바뀌는 이름만 표 · 건수', async () => {
    const f = fakeCatalog(meOf('tadm'), [ERP], [area({ id: 'a1', name: '인사관리' })]);
    const impact: unknown[] = [];
    renderApp('/settings?sys=ERP#sys', (url, init) => {
      const b = init.body ? (JSON.parse(String(init.body)) as { samples?: unknown }) : null;
      if (url.includes('/naming-preview') && b && b.samples === undefined) {
        impact.push(b);
        return { status: 200, body: PREVIEW };
      }
      return f.responder(url, init);
    });
    await waitFor(() => expect(document.querySelector('#nm-table')).not.toBeNull());
    fireEvent.change(document.querySelector('#nm-table')!, { target: { value: 'TB_%(EntityStdName)%(ClassSuffix)' } });
    fireEvent.click(screen.getByRole('button', { name: '영향 미리보기' }));
    const dlg = await screen.findByRole('dialog', { name: '영향 미리보기 — 명명 템플릿' });
    expect(impact).toEqual([{ template: { ...ERP.naming, table: 'TB_%(EntityStdName)%(ClassSuffix)' } }]);
    expect(within(dlg).getByText('표본 2개 중 이름이 바뀌는 대상 2개')).toBeTruthy();
    const rows = [...dlg.querySelectorAll('tbody tr')].map((r) => [...r.querySelectorAll('td')].map((c) => c.textContent));
    expect(rows).toEqual([
      ['테이블', 'DLVRBL_M', 'TB_DLVRBL_M', ''],
      ['테이블', 'RQRM_D', 'TB_RQRM_D', '이름이 30자를 넘습니다'],
    ]);
    fireEvent.click(within(dlg).getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('[BH-settings-047] 바뀌는 이름이 없으면 · 표본이 없으면 그 안내, 잘못된 템플릿이면 부르지 않고 오류', async () => {
    const f = fakeCatalog(meOf('tadm'), [ERP], [area({ id: 'a1', name: '인사관리' })]);
    let answer: unknown = { ...PREVIEW, rows: [PREVIEW.rows[1]] };
    let impactN = 0;
    renderApp('/settings?sys=ERP#sys', (url, init) => {
      if (url.includes('/naming-preview') && init.body && (JSON.parse(String(init.body)) as { samples?: unknown }).samples === undefined) {
        impactN += 1;
        return { status: 200, body: answer };
      }
      return f.responder(url, init);
    });
    await waitFor(() => expect(document.querySelector('#nm-table')).not.toBeNull());
    fireEvent.click(screen.getByRole('button', { name: '영향 미리보기' }));
    let dlg = await screen.findByRole('dialog', { name: '영향 미리보기 — 명명 템플릿' });
    expect(dlg.textContent).toContain('표본 1개 중 이름이 바뀌는 대상이 없습니다');
    expect(dlg.querySelector('table')).toBeNull();
    fireEvent.click(within(dlg).getByRole('button', { name: '닫기' }));
    answer = { ...PREVIEW, rows: [] };
    fireEvent.click(screen.getByRole('button', { name: '영향 미리보기' }));
    dlg = await screen.findByRole('dialog', { name: '영향 미리보기 — 명명 템플릿' });
    expect(dlg.textContent).toContain('미리볼 표본이 없습니다');
    fireEvent.click(within(dlg).getByRole('button', { name: '닫기' }));
    // 영향 미리보기 요청 = 표본 없이 보낸 것(행 안 미리보기 카드는 표본을 보낸다)
    const impactCalls = () => impactN;
    const n = impactCalls();
    expect(n).toBe(2);
    fireEvent.change(document.querySelector('#nm-table')!, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: '영향 미리보기' }));
    await waitFor(() => expect(toasts().some((t) => t.startsWith('영향을 미리볼 수 없습니다 — '))).toBe(true));
    expect(impactCalls()).toBe(n);
  });
});
