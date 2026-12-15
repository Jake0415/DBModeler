// @vitest-environment jsdom
// DB 카탈로그 C3 화면(T-P5-210) — 모델 비교 ‘DB에만 있는 테이블’ 상자 · 가져오기 창 · 삭제한 시스템 보관. 기대 = 목업 db-catalog.html(C3) · 12-c3-contract.
// 계약 모양의 가짜 서버(db-catalog-server)로 실제 앱을 그린다. 실제 서버 판정 · 쓰기는 E2E(e2e/behaviors/p5-210-db-catalog-c3.spec.ts).
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { area } from './catalogServer';
import { SNAPS, fakeDbcat, src } from './db-catalog-server';
import { renderApp } from './render';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const $$ = (s: string, root: ParentNode = document) => [...root.querySelectorAll<HTMLElement>(s)];
const text = (s: string) => $(s)?.textContent ?? '';
const toasts = () => text('#toasts');
const loc = () => screen.getByTestId('location').textContent ?? '';
const q = () => new URLSearchParams(loc().split('?')[1] ?? '');
const rows = (s: string) => $$(`${s} tbody tr`).map((r) => $$('td', r).map((d) => d.textContent?.trim()));

beforeEach(() => {
  localStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const ERP_SRC = src({ id: 'SRC-ERP-OP', systemCode: 'ERP', schemas: ['RQMS'], snapCount: 2, lastSnap: { id: 'CAT-RQMS-OP-2', seq: 2, collectedAt: SNAPS[0]!.collectedAt } });
const erp = (id: string, extra: Parameters<typeof fakeDbcat>[1] = {}) =>
  fakeDbcat(id, {
    sources: { ERP: [ERP_SRC] },
    snaps: { 'SRC-ERP-OP': SNAPS },
    areas: [area({ id: 'a1', name: '인사', version: { ver: 2, state: 'edit', baseVer: 1, rev: 1, work: null } }), area({ id: 'a2', name: '결재중', version: { ver: 1, state: 'review', baseVer: null, rev: 1, work: null } })],
    ...extra,
  });
const boxReady = () => waitFor(() => expect($('#dc-dbonly')).toBeTruthy());

describe('④ DB에만 있는 테이블(C3 §3)', () => {
  it('[BH-db-catalog-063][BH-db-catalog-066][BH-db-catalog-068] 고르기 → 창(영역 · 서버 판정 · 건수) → 확인 → 같은 키 재시도 → 완료 화면', async () => {
    const s = erp('tmod');
    renderApp('/db-catalog?system=ERP&tab=match', s.responder);
    await boxReady();
    // 후보 = 판 TABLE 전부(모델 물리명 없음) — 뷰 V_PRJ 뺌
    expect(text('#dc-dbonly h3')).toBe('DB에만 있는 테이블 3개 — 모델(어느 업무 영역의 작업본 · 확정본)에도 없는 테이블 · 뷰와 제외 규칙에 걸린 것은 뺌');
    expect(rows('#dc-dbonly').map((r) => r[1])).toEqual(['PRJ_M', 'PRJ_MBR_D', 'TMP_LOG']);
    expect($('#dc-imp')!.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click($('#dc-imp')!);
    await waitFor(() => expect(toasts()).toContain('가져올 테이블을 고르세요'));
    fireEvent.click(screen.getByRole('checkbox', { name: 'PRJ_M 고르기' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'PRJ_MBR_D 고르기' }));
    await waitFor(() => expect(text('#dc-imp')).toBe('모델로 가져오기 (2)'));
    fireEvent.click($('#dc-imp')!);
    await waitFor(() => expect($('#pn-dc.open h2')?.textContent).toBe('모델로 가져오기'));
    await waitFor(() =>
      expect($$('#im-area option').map((o) => [o.textContent, (o as HTMLOptionElement).disabled])).toEqual([
        ['인사 v2', false],
        ['결재중 v1 — 결재 중에는 바꿀 수 없습니다 — 신청을 회수한 뒤 하세요', true],
      ]),
    );
    await waitFor(() => expect(text('#im-counts')).toBe('2추가0건너뜀0뺌0관계'));
    expect(rows('#im-rows')).toEqual([
      ['PRJ_M', '프로젝트', '6', '추가'],
      ['PRJ_MBR_D', '프로젝트 구성원', '5', '추가'],
    ]);
    const pv = s.sent.find((x) => x.path.endsWith('/import-preview'))!;
    expect(pv.body).toEqual({ areaId: 'a1', tables: ['RQMS.PRJ_M', 'RQMS.PRJ_MBR_D'] });
    // 응답 유실 → 같은 키로 다시
    s.queue['POST /api/v1/dbcat/snapshots/CAT-RQMS-OP-2/import'] = ['network'];
    fireEvent.click($('#im-go')!);
    fireEvent.click(within(await screen.findByRole('dialog', { name: '모델로 가져오기' })).getByRole('button', { name: '가져오기' }));
    await waitFor(() => expect(text('#im-err')).toBe('응답을 받지 못했습니다 — 다시 누르면 같은 요청으로 결과를 확인합니다(두 번 가져오지 않습니다)'));
    fireEvent.click($('#im-go')!);
    fireEvent.click(within(await screen.findByRole('dialog', { name: '모델로 가져오기' })).getByRole('button', { name: '가져오기' }));
    await waitFor(() => expect(text('#im-done-t')).toBe('가져왔습니다 — 인사 v2 작업 중'));
    const runs = s.sent.filter((x) => x.path.endsWith('/import'));
    expect(runs).toHaveLength(2);
    expect(runs[1]!.headers.get('idempotency-key')).toBe(runs[0]!.headers.get('idempotency-key'));
    expect(runs[0]!.body).toEqual({ areaId: 'a1', tables: ['RQMS.PRJ_M', 'RQMS.PRJ_MBR_D'], sig: 'SIG-1', rev: 7 });
    expect(toasts()).toContain('테이블 2개를 ‘인사’에 가져왔습니다 — 감사 로그에 남았습니다');
    expect($('#im-std')!.getAttribute('href')).toBe('/standardize?area=a1&from=import&imp=IMP-1');
    expect($('#im-hist')!.getAttribute('href')).toBe('/import?area=a1');
    fireEvent.keyDown($('#pn-dc')!, { key: 'Escape' });
    await waitFor(() => expect($('#pn-dc.open')).toBeNull());
  });

  it('[BH-db-catalog-069] 실행 409 STALE → 문구 + 창 다시 계산, 403 → 권한 문구', async () => {
    const s = erp('tmod');
    renderApp('/db-catalog?system=ERP&tab=match', s.responder);
    await boxReady();
    fireEvent.click(screen.getByRole('checkbox', { name: 'PRJ_M 고르기' }));
    fireEvent.click($('#dc-imp')!);
    await waitFor(() => expect(text('#im-counts')).toContain('1추가'));
    const n0 = s.sent.filter((x) => x.path.endsWith('/import-preview')).length;
    const url = 'POST /api/v1/dbcat/snapshots/CAT-RQMS-OP-2/import';
    s.queue[url] = [{ status: 409, body: { code: 'DBCAT_IMPORT_STALE', message: 'x', detail: { rev: 8 } } }, { status: 403, body: { code: 'FORBIDDEN_STALE_PERMISSION', message: 'x' } }];
    for (const want of ['그사이 모델이나 판이 바뀌어 가져올 대상이 달라졌습니다 — 다시 확인한 뒤 누르세요', '권한이 바뀌어 이 작업을 할 수 없습니다 — 화면을 새로 고치세요']) {
      fireEvent.click($('#im-go')!);
      fireEvent.click(within(await screen.findByRole('dialog', { name: '모델로 가져오기' })).getByRole('button', { name: '가져오기' }));
      await waitFor(() => expect(text('#im-err')).toBe(want));
    }
    expect(s.sent.filter((x) => x.path.endsWith('/import-preview')).length).toBeGreaterThan(n0);
    // 미리보기 422(가져올 것 0) → 흐린 [가져오기] + 이유
    s.queue['POST /api/v1/dbcat/snapshots/CAT-RQMS-OP-2/import-preview'] = [{ status: 422, body: { code: 'DBCAT_IMPORT_EMPTY', message: 'x' } }];
    fireEvent.change($('#im-area')!, { target: { value: 'a1' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'PRJ_MBR_D 고르기' }));
    await waitFor(() => expect(text('#im-why')).toBe('가져올 테이블이 없습니다(모두 건너뜀 · 뺌)'));
    expect($('#im-go')!.getAttribute('aria-disabled')).toBe('true');
    // 고른 것을 모두 풀면 창을 닫는다
    fireEvent.click(screen.getByRole('checkbox', { name: 'PRJ_M 고르기' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'PRJ_MBR_D 고르기' }));
    await waitFor(() => expect($('#pn-dc.open')).toBeNull());
  });

  const go = async () => {
    fireEvent.click($('#im-go')!);
    fireEvent.click(within(await screen.findByRole('dialog', { name: '모델로 가져오기' })).getByRole('button', { name: '가져오기' }));
  };
  const IMP = 'POST /api/v1/dbcat/snapshots/CAT-RQMS-OP-2/import';
  const PV = 'POST /api/v1/dbcat/snapshots/CAT-RQMS-OP-2/import-preview';

  it('[BH-db-catalog-068] 창을 연 채 판을 바꾸면 창 · 확인 대화상자를 닫는다 — 옛 판 계획으로 실행하지 않음(TP5210-01)', async () => {
    const s = erp('tmod');
    renderApp('/db-catalog?system=ERP&tab=match', s.responder);
    await boxReady();
    fireEvent.click(screen.getByRole('checkbox', { name: 'PRJ_M 고르기' }));
    fireEvent.click($('#dc-imp')!);
    await waitFor(() => expect(text('#im-counts')).toContain('1추가'));
    fireEvent.click($('#im-go')!);
    await screen.findByRole('dialog', { name: '모델로 가져오기' });
    fireEvent.change($('#dc-snap')!, { target: { value: 'CAT-RQMS-OP-1' } });
    await waitFor(() => expect(q().get('snap')).toBe('CAT-RQMS-OP-1'));
    await waitFor(() => expect($('#pn-dc.open')).toBeNull());
    expect(screen.queryByRole('dialog', { name: '모델로 가져오기' })).toBeNull();
    expect(s.sent.some((x) => x.path.endsWith('/import'))).toBe(false);
  });

  it('[BH-db-catalog-069] 거절된 계획(409 최신 아님 · 422 빈 계획 · 403)은 다시 누를 수 없다 · STALE 재계산 중에는 확인 창이 열리지 않는다(TP5210-03)', async () => {
    const s = erp('tmod');
    renderApp('/db-catalog?system=ERP&tab=match', s.responder);
    await boxReady();
    fireEvent.click(screen.getByRole('checkbox', { name: 'PRJ_M 고르기' }));
    fireEvent.click($('#dc-imp')!);
    await waitFor(() => expect(text('#im-counts')).toContain('1추가'));
    // STALE → 재계산이 끝날 때까지 흐림 · 확인 창 없음
    let release: (v: { status: number; body?: unknown }) => void = () => {};
    s.queue[IMP] = [{ status: 409, body: { code: 'DBCAT_IMPORT_STALE', message: 'x', detail: { rev: 8 } } }];
    s.queue[PV] = [new Promise((res) => (release = res))];
    await go();
    await waitFor(() => expect(text('#im-err')).toBe('그사이 모델이나 판이 바뀌어 가져올 대상이 달라졌습니다 — 다시 확인한 뒤 누르세요'));
    expect($('#im-go')!.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click($('#im-go')!);
    expect(screen.queryByRole('dialog', { name: '모델로 가져오기' })).toBeNull();
    const plan2 = { status: 200, body: { areaId: 'a1', areaName: '인사', counts: { add: 1, skip: 0, out: 0, rels: 0, fkOnly: 0 }, rels: [], rev: 8, sig: 'SIG-2', snapshotId: 'CAT-RQMS-OP-2', sourceId: 'SRC-ERP-OP', systemCode: 'ERP', tables: [{ key: 'RQMS.PRJ_M', s: 'RQMS', t: 'PRJ_M', cm: '프로젝트', cols: 6, verdict: 'add', why: null }], ver: 2 } };
    release(plan2);
    await waitFor(() => expect($('#im-go')!.getAttribute('aria-disabled')).toBeNull());
    // 거절(재계산 없음) → 그 계획으로는 다시 누를 수 없다
    for (const [st, code, want] of [
      [409, 'DBCAT_SNAPSHOT_NOT_LATEST', '최신 판에서만 가져올 수 있습니다 — 판을 최신으로 바꾸세요'],
      [422, 'DBCAT_IMPORT_EMPTY', '가져올 테이블이 없습니다(모두 건너뜀 · 뺌)'],
      [403, 'FORBIDDEN_STALE_PERMISSION', '권한이 바뀌어 이 작업을 할 수 없습니다 — 화면을 새로 고치세요'],
    ] as const) {
      s.queue[IMP] = [{ status: st, body: { code, message: 'x' } }];
      await go();
      await waitFor(() => expect(text('#im-err')).toBe(want));
      expect($('#im-go')!.getAttribute('aria-disabled')).toBe('true');
      fireEvent.click($('#im-go')!);
      expect(screen.queryByRole('dialog', { name: '모델로 가져오기' })).toBeNull();
      // 다음 거절을 보려고 새 계획을 받는다(고른 것 바꿨다 되돌림)
      fireEvent.click(screen.getByRole('checkbox', { name: 'PRJ_MBR_D 고르기' }));
      await waitFor(() => expect(text('#im-counts')).toContain('2추가'));
      fireEvent.click(screen.getByRole('checkbox', { name: 'PRJ_MBR_D 고르기' }));
      await waitFor(() => expect($('#im-go')!.getAttribute('aria-disabled')).toBeNull());
    }
    expect(s.sent.filter((x) => x.path.endsWith('/import'))).toHaveLength(4);
  });

  it('[BH-db-catalog-068] 응답 유실 → 같은 키 재전송이 409 처리 중(idempotency_in_progress) → 계획 · 키 유지 → 다시 누르면 첫 결과(TP5210-08)', async () => {
    const s = erp('tmod');
    renderApp('/db-catalog?system=ERP&tab=match', s.responder);
    await boxReady();
    fireEvent.click(screen.getByRole('checkbox', { name: 'PRJ_M 고르기' }));
    fireEvent.click($('#dc-imp')!);
    await waitFor(() => expect(text('#im-counts')).toContain('1추가'));
    s.queue[IMP] = ['network', { status: 409, body: { code: 'CONFLICT_DUPLICATE', message: 'x', detail: { reason: 'idempotency_in_progress' } } }];
    await go();
    await waitFor(() => expect(text('#im-err')).toBe('응답을 받지 못했습니다 — 다시 누르면 같은 요청으로 결과를 확인합니다(두 번 가져오지 않습니다)'));
    await go();
    await waitFor(() => expect(text('#im-err')).toBe('앞서 보낸 가져오기를 아직 처리하고 있습니다 — 잠시 뒤 다시 누르면 같은 요청으로 결과를 확인합니다(두 번 가져오지 않습니다)'));
    // 계획을 막지 않는다 — 같은 계획으로 다시 누를 수 있다
    expect($('#im-go')!.getAttribute('aria-disabled')).toBeNull();
    await go();
    await waitFor(() => expect(text('#im-done-t')).toBe('가져왔습니다 — 인사 v2 작업 중'));
    const runs = s.sent.filter((x) => x.path.endsWith('/import'));
    expect(runs).toHaveLength(3);
    const k0 = runs[0]!.headers.get('idempotency-key');
    expect(k0).toBeTruthy();
    for (const r of runs) {
      expect(r.headers.get('idempotency-key')).toBe(k0);
      expect(r.body).toEqual(runs[0]!.body);
    }
    expect(runs[0]!.body).toEqual({ areaId: 'a1', tables: ['RQMS.PRJ_M'], sig: 'SIG-1', rev: 7 });
  });

  it('[BH-db-catalog-066][BH-db-catalog-063] 미리보기 · 후보 조회 실패 → 안내 + [다시 시도](TP5210-04)', async () => {
    const s = erp('tmod');
    s.queue['GET /api/v1/dbcat/snapshots/CAT-RQMS-OP-2/tables'] = [{ status: 503, body: { code: 'SERVER_UNAVAILABLE', message: 'x' } }];
    renderApp('/db-catalog?system=ERP&tab=match', s.responder);
    await waitFor(() => expect(text('#dc-dbonly-fail')).toContain('DB에만 있는 테이블을 불러오지 못했습니다'));
    fireEvent.click($('#dc-dbonly-retry')!);
    await waitFor(() => expect(text('#dc-dbonly h3')).toContain('DB에만 있는 테이블 3개'));
    s.queue[PV] = [{ status: 503, body: { code: 'SERVER_UNAVAILABLE', message: 'x' } }];
    fireEvent.click(screen.getByRole('checkbox', { name: 'PRJ_M 고르기' }));
    fireEvent.click($('#dc-imp')!);
    await waitFor(() => expect(text('#im-why .caption')).toBe('가져오기 계획을 받지 못했습니다 — [다시 시도]를 누르세요'));
    expect(text('#im-retry')).toBe('다시 시도');
    expect(text('#im-why')).not.toContain('같은 요청');
    expect($('#im-go')!.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click($('#im-retry')!);
    await waitFor(() => expect(text('#im-counts')).toContain('1추가'));
    expect($('#im-go')!.getAttribute('aria-disabled')).toBeNull();
  });

  it('[BH-db-catalog-064][BH-db-catalog-065] 역할 없음 → 숨김 + 안내 · 최신 판이 아님 → 흐림 + 이유', async () => {
    renderApp('/db-catalog?system=ERP&tab=match', erp('town').responder);
    await boxReady();
    expect($$('#dc-dbonly input[type=checkbox]')).toHaveLength(0);
    expect($('#dc-imp')).toBeNull();
    expect(text('#dc-improle')).toBe('모델로 가져오기는 이 시스템 업무 영역의 편집 권한이 있는 사람(모델러 · 업무 담당자)이 합니다.');
    cleanup();
    renderApp('/db-catalog?system=ERP&tab=match&snap=CAT-RQMS-OP-1', erp('tmod').responder);
    await boxReady();
    expect(text('#dc-impwhy')).toBe('최신 판에서만 가져올 수 있습니다 — 판을 최신으로 바꾸세요');
    expect($<HTMLInputElement>('#dc-dbonly input[type=checkbox]')!.disabled).toBe(true);
  });
});

describe('삭제한 시스템 보관(C3 §4)', () => {
  const ARCH = { id: 'SRC-OLDS-OP', systemCode: 'OLDS', sysName: '구 민원관리', env: '운영' as const, dbms: 'Oracle' as const, schemas: ['OLDS'], snapCount: 1, lastSnap: null, archivedAt: '2026-12-01T03:00:00.000Z' };

  it('[BH-db-catalog-070][BH-db-catalog-071] Admin — 머리 버튼 → 보관 화면(제목 · 배지 · 원천 · 안내 띠 · 탭 2개 · 판 · 테이블 상세)', async () => {
    renderApp('/db-catalog?system=ERP', erp('tadm', { archived: [ARCH] }).responder);
    await waitFor(() => expect($('#dc-arch')).toBeTruthy());
    fireEvent.click($('#dc-arch')!);
    await waitFor(() => expect(text('h1')).toBe('DB 카탈로그 보관'));
    expect(text('#dc-sys')).toBe('삭제한 시스템 보관 · 읽기 전용');
    await waitFor(() => expect(text('#dc-src option')).toBe('구 민원관리(OLDS) · 운영 · OLDS'));
    expect(text('#dc-archw')).toMatch(/^영구 삭제한 시스템 ‘구 민원관리’\(OLDS\)의 카탈로그입니다 — 2026-12-01 영구 삭제\. 읽기 전용 보관입니다/);
    expect($$('#dc-tabs [role=tab]').map((t) => t.textContent)).toEqual(['수집 이력 1', '테이블 · 컬럼']);
    expect($('#dc-arch')).toBeNull();
    await waitFor(() => expect(q().get('archive')).toBe('1'));
    await waitFor(() => expect(rows('table.dc-hist')[0]?.[0]).toBe('CAT-OLDS-OP-1'));
    expect(text('.listhead')).toContain('보관(읽기 전용)');
    fireEvent.click($('[data-view="CAT-OLDS-OP-1"]')!);
    await waitFor(() => expect(q().get('tab')).toBe('tables'));
    await waitFor(() => expect($('tr[data-t]')).toBeTruthy());
    fireEvent.click($('tr[data-t]')!);
    await waitFor(() => expect($('#pn-dc.open')).toBeTruthy());
    fireEvent.keyDown($('#pn-dc')!, { key: 'Escape' });
    await waitFor(() => expect($('#pn-dc.open')).toBeNull());
    fireEvent.keyDown($('#dt-tables')!, { key: 'Home' });
    await waitFor(() => expect(q().get('tab')).toBe('hist'));
  });

  it('[BH-db-catalog-072] 연 뒤 권한이 회수되면 이력 · 판 비교 · 테이블 조회 403도 같은 안내 화면(TP5210-05)', async () => {
    for (const path of ['GET /api/v1/dbcat/archive/sources/SRC-OLDS-OP/snapshots', 'GET /api/v1/dbcat/archive/snapshots/CAT-OLDS-OP-1/tables', 'GET /api/v1/dbcat/archive/snapshots/CAT-OLDS-OP-1/table']) {
      const s = erp('tadm', { archived: [ARCH] });
      s.queue[path] = [{ status: 403, body: { code: 'DBCAT_ARCHIVE_FORBIDDEN', message: 'x' } }];
      const tab = path.endsWith('/snapshots') ? 'hist' : 'tables';
      const sel = path.endsWith('/table') ? '&sel=OLDS.CV_M' : '';
      renderApp(`/db-catalog?archive=1&tab=${tab}&src=SRC-OLDS-OP${sel}`, s.responder);
      await waitFor(() => expect(text('#dc-gate .et')).toBe('삭제한 시스템의 카탈로그 보관은 Admin · 감리만 봅니다'), { timeout: 3000 });
      expect($('#dc-src')).toBeNull();
      expect($('#dc-tabs')).toBeNull();
      cleanup();
    }
  });

  it('[BH-db-catalog-071] 보관 원천이 없으면 ‘보관된 카탈로그가 없습니다’', async () => {
    renderApp('/db-catalog?archive=1', erp('taud').responder);
    await waitFor(() => expect(text('#dc-pane .et')).toBe('보관된 카탈로그가 없습니다'));
    expect(text('#dc-pane .caption')).toBe('영구 삭제한 시스템에 수집 원천 · 판이 있었으면 여기에 남습니다.');
  });

  it('[BH-db-catalog-072] Admin · 감리가 아니면 안내만 — 원천 조회를 부르지 않음 · 머리 버튼 숨김', async () => {
    const s = erp('tmod', { archived: [ARCH] });
    renderApp('/db-catalog?archive=1', s.responder);
    await waitFor(() => expect(text('#dc-gate .et')).toBe('삭제한 시스템의 카탈로그 보관은 Admin · 감리만 봅니다'));
    expect(text('#dc-gate-back')).toBe('DB 카탈로그로');
    expect($('#dc-src')).toBeNull();
    expect(s.sent.some((x) => x.path.includes('/archive/'))).toBe(false);
  });
});
