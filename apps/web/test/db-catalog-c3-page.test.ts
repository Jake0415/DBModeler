// @vitest-environment jsdom
// DB 카탈로그 C3 화면(T-P5-210) — 모델 비교 ‘DB에만 있는 테이블’ 상자 · 가져오기 창 · 삭제한 시스템 보관. 기대 = 목업 db-catalog.html(C3) · 12-c3-contract.
// 계약 모양의 가짜 서버(db-catalog-server)로 실제 앱을 그린다. 실제 서버 판정 · 쓰기는 E2E(e2e/behaviors/p5-210-db-catalog-c3.spec.ts).
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { candsKey } from '../src/pages/db-catalog/queries';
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
/** 보관 화면 영역(머리 · 안내 띠 · 본문)의 글 — 위치 표시(src=SRC-OLDS-OP)는 빼고 본다 */
const archText = () => ['.page-header', '#dc-sysw', '#dc-body'].map((s) => text(s)).join(' ');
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
    s.queue['GET /api/v1/dbcat/snapshots/CAT-RQMS-OP-2/import-candidates'] = [{ status: 503, body: { code: 'SERVER_UNAVAILABLE', message: 'x' } }];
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

  describe('후보 = 서버 dbcatListImportCandidates 그대로(F-1665 · T-P5-216)', () => {
    const CAND = 'GET /api/v1/dbcat/snapshots/CAT-RQMS-OP-2/import-candidates';
    const cand = (t: string, o: Partial<{ s: string; cm: string; total: number; dup: string }> = {}) => ({ key: `${o.s ?? 'RQMS'}.${t}`, s: o.s ?? 'RQMS', t, cm: o.cm ?? '', total: o.total ?? 3, dup: o.dup ?? '' });

    it('[BH-db-catalog-063] 서버가 뺀 테이블(사용 중지 영역 · 결재 중 작업본에 있음)은 판에 있어도 상자에 없고, 같은 이름 뒤 스키마는 서버 이유로 흐린 줄 — 화면이 판 목록 · 비교로 다시 계산하지 않음', async () => {
      const dup = '같은 이름이 앞 스키마 RQMS에 있어 그 테이블만 가져옵니다';
      const s = erp('tmod', { cands: [cand('PRJ_M', { cm: '프로젝트', total: 6 }), cand('PRJ_M', { s: 'HIST', total: 4, dup }), cand('TMP_LOG')] });
      renderApp('/db-catalog?system=ERP&tab=match', s.responder);
      await boxReady();
      // 판 TABLE PRJ_MBR_D는 서버 후보에 없다(같은 시스템 다른 영역 — 열람 밖 · 사용 중지 · 결재 중 포함) → 상자에 없음
      expect(rows('#dc-dbonly').map((r) => r.slice(1))).toEqual([
        ['RQMS.PRJ_M', '프로젝트', '6'],
        [`HIST.PRJ_M ${dup}`, '없음', '4'],
        ['RQMS.TMP_LOG', '없음', '3'],
      ]);
      expect(text('#dc-dbonly h3')).toContain('DB에만 있는 테이블 2개');
      const boxes = $$('#dc-dbonly input[type=checkbox]') as HTMLInputElement[];
      expect(boxes.map((b) => [b.dataset.imk, b.disabled, b.title])).toEqual([
        ['RQMS.PRJ_M', false, ''],
        ['HIST.PRJ_M', true, dup],
        ['RQMS.TMP_LOG', false, ''],
      ]);
      // 업무 영역 이름은 응답에 없다 — 상자에도 없음(열람 밖 영역 이름 숨김)
      expect(text('#dc-dbonly')).not.toMatch(/인사|결재중/);
      // 후보는 서버 operation 한 번 — 판 테이블 전부 · 작업본 기준 비교를 받아 계산하지 않는다
      await waitFor(() => expect(s.sent.filter((x) => x.path.endsWith('/import-candidates'))).toHaveLength(1));
      expect(s.sent.some((x) => x.path.endsWith('/tables'))).toBe(false);
      expect(s.sent.some((x) => x.path.endsWith('/match') && x.query.get('basis') === 'work')).toBe(false);
    });

    it('[BH-db-catalog-063] 서버 후보가 비면 상자를 그리지 않는다(목업 dbOnlyBox — T.length 0이면 빈 글) · 오류 안내도 없음', async () => {
      const s = erp('tmod', { cands: [] });
      // 빈 응답이 화면에 반영된 순간을 잡는다 — 후보 응답을 붙잡아 두고, 받기 전 · 받은 뒤를 따로 본다(TP5216-03)
      let release!: (r: { status: number; body: unknown }) => void;
      s.queue[CAND] = [new Promise((res) => (release = res))];
      const { queryClient } = renderApp('/db-catalog?system=ERP&tab=match', s.responder);
      const st = () => queryClient.getQueryState(candsKey('CAT-RQMS-OP-2'));
      await waitFor(() => expect(s.sent.some((x) => x.path.endsWith('/import-candidates'))).toBe(true));
      await waitFor(() => expect($('#dc-basis')).toBeTruthy());
      expect(st()?.status).toBe('pending');
      release({ status: 200, body: { items: [] } });
      // 빈 응답이 도착해 반영된 뒤에 단언한다(받기 전에도 통과하는 시험이 되지 않게)
      await waitFor(() => expect(st()?.status).toBe('success'));
      expect(st()?.data).toEqual([]);
      await act(async () => {});
      expect(s.sent.filter((x) => x.path.endsWith('/import-candidates'))).toHaveLength(1);
      expect($('#dc-basis')).toBeTruthy();
      expect($('#dc-dbonly')).toBeNull();
      expect($('#dc-dbonly-fail')).toBeNull();
    });

    it('[BH-db-catalog-063] 후보를 받은 뒤 다시 받기가 503 · 404로 실패하면 캐시 후보 대신 오류 안내(TP5216-01)', async () => {
      for (const [st, retry] of [[503, true], [404, false]] as const) {
        const s = erp('tmod');
        renderApp('/db-catalog?system=ERP&tab=match', s.responder);
        await boxReady();
        s.queue[CAND] = [{ status: st, body: { code: st === 404 ? 'NOT_FOUND' : 'SERVER_UNAVAILABLE', message: 'x' } }];
        fireEvent.click($('#dt-collect')!);
        await waitFor(() => expect($('#dc-basis')).toBeNull());
        fireEvent.click($('#dt-match')!);
        await waitFor(() => expect(text('#dc-dbonly-fail h3')).toBe('DB에만 있는 테이블을 불러오지 못했습니다'));
        expect($('#dc-dbonly')).toBeNull();
        expect(!!$('#dc-dbonly-retry')).toBe(retry);
        cleanup();
      }
    });

    it('[BH-db-catalog-002] 후보 조회가 200 뒤 403 → 권한이 돌아온 뒤 다시 들어오면 이전 403으로 막지 않고 후보를 다시 받아 표시(TP5216-02)', async () => {
      const s = erp('tmod');
      const { go } = renderApp('/db-catalog?system=ERP&tab=match', s.responder);
      await boxReady();
      // 같은 방문 안 다시 받기에서 403 → 접근 거부(캐시에는 앞 후보와 403이 함께 남는다)
      s.queue[CAND] = [{ status: 403, body: { code: 'FORBIDDEN_SCOPE', message: '이 시스템을 볼 권한이 없습니다' } }];
      fireEvent.click($('#dt-collect')!);
      await waitFor(() => expect($('#dc-basis')).toBeNull());
      fireEvent.click($('#dt-match')!);
      await waitFor(() => expect($('#dc-gate')).toBeTruthy());
      // 권한 복구(다음 조회 200) → 다른 화면에 갔다가 다시 들어온다
      go('/');
      await waitFor(() => expect($('#dc-gate')).toBeNull());
      const n = s.sent.filter((x) => x.path.endsWith('/import-candidates')).length;
      go('/db-catalog?system=ERP&tab=match');
      await boxReady();
      expect($('#dc-gate')).toBeNull();
      expect(s.sent.filter((x) => x.path.endsWith('/import-candidates')).length).toBe(n + 1);
    });

    it('[BH-db-catalog-002] 후보 조회 403(볼 권한 회수 · 범위 밖) → 상자 숨김 + 페이지 접근 거부 화면', async () => {
      const s = erp('tmod');
      s.queue[CAND] = [{ status: 403, body: { code: 'FORBIDDEN_SCOPE', message: '이 시스템을 볼 권한이 없습니다' } }];
      renderApp('/db-catalog?system=ERP&tab=match', s.responder);
      await waitFor(() => expect($('#dc-gate')).toBeTruthy());
      expect($('#dc-dbonly')).toBeNull();
      expect($('#dc-dbonly-fail')).toBeNull();
    });

    it('[BH-db-catalog-063] 후보 조회 404(판 없음) → 다시 시도 없이 안내', async () => {
      const s = erp('tmod');
      s.queue[CAND] = [{ status: 404, body: { code: 'NOT_FOUND', message: '없음' } }];
      renderApp('/db-catalog?system=ERP&tab=match', s.responder);
      await waitFor(() => expect(text('#dc-dbonly-fail h3')).toBe('DB에만 있는 테이블을 불러오지 못했습니다'));
      expect(text('#dc-dbonly-fail')).toContain('이 판을 찾을 수 없습니다 — 판 목록을 새로 고치세요');
      expect($('#dc-dbonly-retry')).toBeNull();
    });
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

  it('[BH-db-catalog-072] 이전 방문의 보관 조회 403이 캐시에 남아도 다시 열면 접근 거부로 고정하지 않는다 — 이번에 새로 난 403에만(F-1667)', async () => {
    const s = erp('tadm', { archived: [ARCH] });
    s.queue['GET /api/v1/dbcat/archive/snapshots/CAT-OLDS-OP-1/tables'] = [{ status: 403, body: { code: 'DBCAT_ARCHIVE_FORBIDDEN', message: 'x' } }];
    renderApp('/db-catalog?archive=1&tab=tables&src=SRC-OLDS-OP', s.responder);
    await waitFor(() => expect(text('#dc-gate .et')).toBe('삭제한 시스템의 카탈로그 보관은 Admin · 감리만 봅니다'));
    // 권한이 돌아온 뒤(다음 조회는 200) 같은 앱에서 다시 연다 — 캐시에는 앞 403이 남아 있다
    fireEvent.click($('#dc-gate-back')!);
    await waitFor(() => expect($('#dc-arch')).toBeTruthy());
    fireEvent.click($('#dc-arch')!);
    await waitFor(() => expect($$('#dc-tabs [role=tab]')).toHaveLength(2));
    fireEvent.click($$('#dc-tabs [role=tab]')[1]!);
    await waitFor(() => expect($('tr[data-t]')).toBeTruthy());
    expect($('#dc-gate')).toBeNull();
    expect($('#dc-tabs')).toBeTruthy();
  });

  it('[BH-db-catalog-072] 원천 목록이 200 뒤 403으로 캐시에 남아도 다시 열 때 새 응답 전에 거부 화면을 띄우지 않는다(TP5216-04 · F-1667)', async () => {
    const s = erp('tadm', { archived: [ARCH] });
    const SRCS = 'GET /api/v1/dbcat/archive/sources';
    const { go } = renderApp('/db-catalog?archive=1&tab=hist&src=SRC-OLDS-OP', s.responder);
    await waitFor(() => expect($$('#dc-tabs [role=tab]')).toHaveLength(2));
    // 두 번째 방문: 원천 목록 403 → 거부(캐시에 앞 목록과 403이 함께 남는다)
    s.queue[SRCS] = [{ status: 403, body: { code: 'DBCAT_ARCHIVE_FORBIDDEN', message: 'x' } }];
    go('/db-catalog?system=ERP');
    await waitFor(() => expect($('#dc-arch')).toBeTruthy());
    go('/db-catalog?archive=1&tab=hist&src=SRC-OLDS-OP');
    await waitFor(() => expect(text('#dc-gate .et')).toBe('삭제한 시스템의 카탈로그 보관은 Admin · 감리만 봅니다'));
    // 세 번째 방문(권한 복구): 응답을 붙잡아 두고 받는 중 화면을 본다
    let release!: (r: { status: number; body: unknown }) => void;
    s.queue[SRCS] = [new Promise((res) => (release = res))];
    go('/db-catalog?system=ERP');
    await waitFor(() => expect($('#dc-arch')).toBeTruthy());
    const n = s.sent.filter((x) => x.path === '/api/v1/dbcat/archive/sources').length;
    go('/db-catalog?archive=1&tab=hist&src=SRC-OLDS-OP');
    await waitFor(() => expect(s.sent.filter((x) => x.path === '/api/v1/dbcat/archive/sources')).toHaveLength(n + 1));
    expect($('#dc-gate')).toBeNull();
    expect($('#dc-src')).toBeTruthy();
    // 받는 중에는 캐시에 남은 보관 원천명 · 스키마를 그리지 않는다 — 받는 중 표시만(C3 §1 · TP5216-05)
    expect(document.body.textContent).not.toContain('구 민원관리');
    expect(archText()).not.toContain('OLDS');
    expect($$('#dc-src option')).toHaveLength(0);
    expect($('#dc-pane [aria-busy=true]')).toBeTruthy();
    expect($('table.dc-hist')).toBeNull();
    release({ status: 200, body: { items: [ARCH] } });
    await waitFor(() => expect(rows('table.dc-hist')[0]?.[0]).toBe('CAT-OLDS-OP-1'));
    expect($('#dc-gate')).toBeNull();
    expect(text('#dc-src option')).toBe('구 민원관리(OLDS) · 운영 · OLDS');
  });

  it('[BH-db-catalog-072] 원천 목록 403이 캐시에 남은 채 다시 열고 이번에도 403이면 — 받는 중에도 보관 자료를 그리지 않고 응답 뒤 접근 거부(TP5216-05 · C3 §1)', async () => {
    const s = erp('tadm', { archived: [ARCH] });
    const SRCS = 'GET /api/v1/dbcat/archive/sources';
    const DENY = { status: 403, body: { code: 'DBCAT_ARCHIVE_FORBIDDEN', message: 'x' } };
    const { go } = renderApp('/db-catalog?archive=1&tab=hist&src=SRC-OLDS-OP', s.responder);
    await waitFor(() => expect($$('#dc-tabs [role=tab]')).toHaveLength(2));
    s.queue[SRCS] = [DENY];
    go('/db-catalog?system=ERP');
    await waitFor(() => expect($('#dc-arch')).toBeTruthy());
    go('/db-catalog?archive=1&tab=hist&src=SRC-OLDS-OP');
    await waitFor(() => expect(text('#dc-gate .et')).toBe('삭제한 시스템의 카탈로그 보관은 Admin · 감리만 봅니다'));
    // 권한은 여전히 없다 — 다시 열면 응답을 붙잡아 두고 받는 중 화면을 본다
    let release!: (r: { status: number; body: unknown }) => void;
    s.queue[SRCS] = [new Promise((res) => (release = res))];
    go('/db-catalog?system=ERP');
    await waitFor(() => expect($('#dc-arch')).toBeTruthy());
    const n = s.sent.filter((x) => x.path === '/api/v1/dbcat/archive/sources').length;
    go('/db-catalog?archive=1&tab=hist&src=SRC-OLDS-OP');
    await waitFor(() => expect(s.sent.filter((x) => x.path === '/api/v1/dbcat/archive/sources')).toHaveLength(n + 1));
    expect(document.body.textContent).not.toContain('구 민원관리');
    expect(archText()).not.toContain('OLDS');
    expect($('table.dc-hist')).toBeNull();
    release(DENY);
    await waitFor(() => expect(text('#dc-gate .et')).toBe('삭제한 시스템의 카탈로그 보관은 Admin · 감리만 봅니다'));
    expect(document.body.textContent).not.toContain('구 민원관리');
    expect($('#dc-src')).toBeNull();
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
