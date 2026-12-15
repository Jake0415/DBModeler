// @vitest-environment jsdom
// T-P5-207 수정 1(TP5207-01) — 서버 403(dbcat.view 회수 · 조회 범위 밖)을 일반 오류로 바꾸지 않는다.
// DBMS 비교 패널 · 시스템 홈 ‘DB 카탈로그’ 칸 · 산출물 카탈로그 카드 모두 권한 안내 + 액션 비활성(05-c2 §7 · dbcatGetAreaSummary 계약 ‘없으면 403 FORBIDDEN(화면은 ‘DB 카탈로그를 볼 권한이 없습니다’ 안내)’).
import { afterEach, describe, expect, it } from 'vitest';
import { createElement as h, type ReactNode } from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { createApiClient } from '@neodb/api-client';
import { ApiContext } from '../src/context';
import { DbmsCmpPanel } from '../src/pages/ddl/DbmsCmpPanel';
import { DbcatCell } from '../src/pages/system/DbcatCell';
import { CatOutCards } from '../src/pages/outputs/CatOutCards';
import { CAT_DENIED, CatFetchError, isCatDenied } from '../src/pages/system/catLinks';

afterEach(cleanup);

type Ans = { status: number; body: unknown };
const FORBID: Ans = { status: 403, body: { code: 'FORBIDDEN', message: 'DB 카탈로그를 볼 권한이 없습니다' } };
const FAIL: Ans = { status: 500, body: { code: 'SERVER_INTERNAL', message: '서버 오류' } };
const SRCS: Ans = {
  status: 200,
  body: {
    items: [{ id: 'SRC-ERP-OP', systemCode: 'ERP', env: '운영', dbms: 'Oracle', schemas: ['ERP'], status: '사용', method: 'file', ex: { tables: [], cols: [], views: true }, exIsDefault: true, snapCount: 1, lastSnap: { id: 'CAT-ERP-OP-1', seq: 1, collectedAt: '2026-12-10T00:00:00Z' }, rev: 1, createdAt: '2026-12-01T00:00:00Z', createdBy: null, updatedAt: '2026-12-01T00:00:00Z', updatedBy: null }],
    picked: 'SRC-ERP-OP',
  },
};

function mount(ui: ReactNode, answer: (path: string) => Ans) {
  const fetchFn: typeof fetch = async (input) => {
    const a = answer(new URL(String(input), 'http://x').pathname);
    return new Response(JSON.stringify(a.body), { status: a.status, headers: { 'content-type': 'application/json' } });
  };
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(h(ApiContext.Provider, { value: createApiClient({ fetch: fetchFn }) }, h(QueryClientProvider, { client: qc }, h(MemoryRouter, null, ui))));
}
const panel = () => h(DbmsCmpPanel, { open: true, areaId: 'a1', sys: { code: 'ERP', name: '통합ERP' }, canCat: true, confVer: 1, ver: 2, onClose: () => {}, onAlter: () => {} });
const cell = () => h('dl', null, h(DbcatCell, { code: 'ERP' }));
const cards = () => h(CatOutCards, { code: 'ERP' });
const tbody = () => document.querySelector('#cmp-tbl tbody')!;

describe('403 판정 도우미', () => {
  it('403만 권한 없음 — 다른 상태 · 다른 오류는 아님', () => {
    expect(isCatDenied(new CatFetchError(403, 'x'))).toBe(true);
    expect(isCatDenied(new CatFetchError(500, 'x'))).toBe(false);
    expect(isCatDenied(new Error('x'))).toBe(false);
    expect(isCatDenied(null)).toBe(false);
    expect(CAT_DENIED).toBe('DB 카탈로그를 볼 권한이 없습니다');
  });
});

describe('[TP5207-01] DBMS 비교 패널 — 서버 403', () => {
  it('[BH-ddl-029] 원천 목록 403 → 권한 없음 안내 · [DB 카탈로그에서 자세히] · [모델 변경분 ALTER] 흐리게(다시 시도 없음)', async () => {
    mount(panel(), (p) => (p.endsWith('/dbcat/sources') ? FORBID : FAIL));
    await waitFor(() => expect(tbody().textContent).toBe('DB 카탈로그를 볼 권한이 없어 비교 결과를 보여 줄 수 없습니다'));
    expect(screen.queryByRole('button', { name: '다시 시도' })).toBeNull();
    expect(document.querySelector('#cmp-detail')!.getAttribute('aria-disabled')).toBe('true');
    expect(document.querySelector('#cmp-detail')!.getAttribute('title')).toBe(CAT_DENIED);
    expect(document.querySelector('#cmp-alter')!.getAttribute('aria-disabled')).toBe('true');
    expect(document.querySelector('#cmp-alter')!.getAttribute('title')).toBe(CAT_DENIED);
  });
  it('[BH-ddl-029] 영역 요약 403(범위 밖) → 같은 안내 · 두 버튼 흐리게', async () => {
    mount(panel(), (p) => (p.endsWith('/dbcat/sources') ? SRCS : p.endsWith('/dbcat/summary') ? FORBID : FAIL));
    await waitFor(() => expect(tbody().textContent).toBe('DB 카탈로그를 볼 권한이 없어 비교 결과를 보여 줄 수 없습니다'));
    expect(document.querySelector('#cmp-detail')!.getAttribute('aria-disabled')).toBe('true');
    expect(document.querySelector('#cmp-alter')!.getAttribute('aria-disabled')).toBe('true');
  });
  it('500은 일반 오류(다시 시도) — 403과 구분', async () => {
    mount(panel(), () => FAIL);
    expect(await screen.findByRole('button', { name: '다시 시도' })).toBeTruthy();
    expect(document.querySelector('#cmp-detail')!.getAttribute('aria-disabled')).toBeNull();
  });
  it('[BH-ddl-029][BH-ddl-030] 판 있음 — 앞 6행 · 외 n건 · 영역 미배정, 비교 결과를 받은 뒤에만 [모델 변경분 ALTER] 누를 수 있음', async () => {
    const rows = Array.from({ length: 6 }, (_, i) => ({ area: 'a1', areaName: '인사', t: `T${i}`, s: 'ERP', c: 'C', kind: i ? 'model' : 'diff', mt: 'V(1)', dt: i ? '' : 'V(2)', items: i ? [] : ['길이'] }));
    const SUMM: Ans = { status: 200, body: { sourceId: 'SRC-ERP-OP', snapshotId: 'CAT-ERP-OP-1', basis: 'conf', used: { area: 'a1', name: '인사', ver: 1, label: 'v1 확정본', basis: 'conf', seq: null }, counts: { model: 7, db: 0, diff: 1 }, rate: 20, rows } };
    const MATCH: Ans = { status: 200, body: { rows: [{ ...rows[0], area: null, kind: 'db' }, { ...rows[0], area: null, kind: 'db' }] } };
    let altered = 0;
    mount(
      h(DbmsCmpPanel, { open: true, areaId: 'a1', sys: { code: 'ERP', name: '통합ERP' }, canCat: true, confVer: 1, ver: 2, onClose: () => {}, onAlter: () => altered++ }),
      (p) => (p.endsWith('/dbcat/sources') ? SRCS : p.endsWith('/dbcat/summary') ? SUMM : p.endsWith('/match') ? MATCH : FAIL),
    );
    await waitFor(() => expect(document.querySelectorAll('#cmp-tbl tbody tr:not(.er)')).toHaveLength(6));
    expect(document.querySelector('#cmp-tbl tbody tr td:last-child')!.textContent).toBe('다름 길이');
    await waitFor(() => expect([...document.querySelectorAll('#cmp-tbl tbody tr.er')].map((x) => x.textContent)).toEqual(['외 2건 — [DB 카탈로그에서 자세히]', '영역 미배정(DB에만 있는 테이블) 컬럼 2개는 DB 카탈로그의 시스템 단위에서 봅니다']));
    const alter = document.querySelector<HTMLButtonElement>('#cmp-alter')!;
    expect(alter.getAttribute('aria-disabled')).toBeNull();
    alter.click();
    expect(altered).toBe(1);
  });
  it('[F-1644] 판 조회가 끝나기 전에는 [모델 변경분 ALTER] 흐리게', () => {
    mount(panel(), (p) => (p.endsWith('/dbcat/sources') ? SRCS : FAIL));
    expect(document.querySelector('#cmp-alter')!.getAttribute('aria-disabled')).toBe('true');
  });
});

describe('[TP5207-01] 시스템 홈 ‘DB 카탈로그’ 칸 — 서버 403', () => {
  it('[BH-system-075] 403 → ‘DB 카탈로그를 볼 권한이 없습니다’(불러오지 못함 아님) · 링크 없음', async () => {
    mount(cell(), () => FORBID);
    await waitFor(() => expect(document.querySelector('#k-cat')!.textContent).toBe(CAT_DENIED));
    expect(document.querySelectorAll('#k-cat a')).toHaveLength(0);
  });
  it('500 → ‘불러오지 못함’', async () => {
    mount(cell(), () => FAIL);
    await waitFor(() => expect(document.querySelector('#k-cat')!.textContent).toBe('불러오지 못함'));
  });
});

// 수정 2(TP5207-01 남음) — 한 번 성공한 뒤 재조회가 403이면 React Query가 이전 데이터를 유지한다. 403 안내가 캐시보다 먼저.
describe('[TP5207-01] 성공 뒤 재조회 403 — 캐시 대신 권한 안내', () => {
  const SYS_SUM: Ans = {
    status: 200,
    body: { source: { id: 'SRC-ERP-OP', env: '운영', status: '사용' }, snapshot: { id: 'CAT-ERP-OP-1', seq: 1, collectedAt: '2026-12-10T00:00:00Z' }, days: 5, stale: false, match: { rate: 40, same: 4, total: 10 }, conform: { rate: 30, ok: 3, judged: 10 } },
  };
  const OUTS: Ans = {
    status: 200,
    body: { items: [
      { kind: 'dbcat-match', title: 'm', rate: 40, sourceId: 'SRC-ERP-OP', snapshotId: 'CAT-ERP-OP-1', summary: '일치율 40%' },
      { kind: 'dbcat-conform', title: 'c', rate: 30, sourceId: 'SRC-ERP-OP', snapshotId: 'CAT-ERP-OP-1', summary: '준수율 30%' },
    ] },
  };
  function mountRe(ui: ReactNode, first: (path: string) => Ans) {
    let deny = false;
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const fetchFn: typeof fetch = async (input) => {
      const p = new URL(String(input), 'http://x').pathname;
      const a = deny ? FORBID : first(p);
      return new Response(JSON.stringify(a.body), { status: a.status, headers: { 'content-type': 'application/json' } });
    };
    render(h(ApiContext.Provider, { value: createApiClient({ fetch: fetchFn }) }, h(QueryClientProvider, { client: qc }, h(MemoryRouter, null, ui))));
    return async () => {
      deny = true;
      await qc.invalidateQueries();
    };
  }
  it('[BH-system-075] 시스템 홈 칸 — 요약 성공 뒤 재조회 403 → 권한 안내 · 비교 · 준수 링크 없음', async () => {
    const revoke = mountRe(cell(), () => SYS_SUM);
    await waitFor(() => expect(document.querySelectorAll('#k-cat a')).toHaveLength(2));
    await revoke();
    await waitFor(() => expect(document.querySelector('#k-cat')!.textContent).toBe(CAT_DENIED));
    expect(document.querySelectorAll('#k-cat a')).toHaveLength(0);
  });
  it('[BH-ddl-029] DBMS 비교 패널 — 비교 성공 뒤 재조회 403 → 권한 안내 · 두 버튼 흐리게', async () => {
    const rows = [{ area: 'a1', areaName: '인사', t: 'T0', s: 'ERP', c: 'C', kind: 'diff', mt: 'V(1)', dt: 'V(2)', items: ['길이'] }];
    const SUMM: Ans = { status: 200, body: { sourceId: 'SRC-ERP-OP', snapshotId: 'CAT-ERP-OP-1', basis: 'conf', used: { area: 'a1', name: '인사', ver: 1, label: 'v1 확정본', basis: 'conf', seq: null }, counts: { model: 1, db: 0, diff: 1 }, rate: 20, rows } };
    const revoke = mountRe(panel(), (p) => (p.endsWith('/dbcat/sources') ? SRCS : p.endsWith('/dbcat/summary') ? SUMM : { status: 200, body: { rows: [] } }));
    await waitFor(() => expect(document.querySelector('#cmp-alter')!.getAttribute('aria-disabled')).toBeNull());
    await revoke();
    await waitFor(() => expect(tbody().textContent).toBe('DB 카탈로그를 볼 권한이 없어 비교 결과를 보여 줄 수 없습니다'));
    expect(document.querySelector('#cmp-detail')!.getAttribute('aria-disabled')).toBe('true');
    expect(document.querySelector('#cmp-alter')!.getAttribute('aria-disabled')).toBe('true');
    expect(document.querySelector('#cmp-alter')!.getAttribute('title')).toBe(CAT_DENIED);
  });
  it('[BH-outputs-033] 산출물 카드 — 목록 성공 뒤 재조회 403 → 권한 안내 · 링크 흐리게', async () => {
    const revoke = mountRe(cards(), () => OUTS);
    await waitFor(() => expect(document.querySelector('#catm-c')!.textContent).toBe('일치율 40%'));
    await revoke();
    await waitFor(() => expect(document.querySelector('#catm-c')!.textContent).toBe('DB 카탈로그를 볼 권한이 없어 산출물을 볼 수 없습니다'));
    for (const id of ['#catm-a', '#catc-a']) {
      expect(document.querySelector(id)!.getAttribute('href')).toBeNull();
      expect(document.querySelector(id)!.getAttribute('aria-disabled')).toBe('true');
    }
  });
});

describe('[TP5207-01] 산출물 카탈로그 카드 — 서버 403', () => {
  it('[BH-outputs-033] 403 → 두 카드에 권한 안내 · 링크 흐리게(주소 없음 · aria-disabled)', async () => {
    mount(cards(), () => FORBID);
    await waitFor(() => expect(document.querySelector('#catm-c')!.textContent).toBe('DB 카탈로그를 볼 권한이 없어 산출물을 볼 수 없습니다'));
    expect(document.querySelector('#catc-c')!.textContent).toBe('DB 카탈로그를 볼 권한이 없어 산출물을 볼 수 없습니다');
    for (const id of ['#catm-a', '#catc-a']) {
      const a = document.querySelector(id)!;
      expect(a.getAttribute('href')).toBeNull();
      expect(a.getAttribute('aria-disabled')).toBe('true');
      expect(a.getAttribute('title')).toBe(CAT_DENIED);
    }
  });
  it('500 → 기본 설명 · 링크 그대로(권한 안내 아님)', async () => {
    mount(cards(), () => FAIL);
    await waitFor(() => expect(document.querySelector('#catm-a')!.getAttribute('href')).toBe('/db-catalog?system=ERP&tab=match'));
    expect(document.querySelector('#catm-c')!.textContent).toContain('모델과 실제 DB 구조의 일치율');
  });
});
