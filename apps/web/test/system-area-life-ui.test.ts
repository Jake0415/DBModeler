// @vitest-environment jsdom
// 시스템 홈 업무 영역 정리 창(T-P6-402 수정 1) — 가짜 서버로 옮기기 · 복제 · 모두 처리의 오류 갈래와 창 · 입력 상태
// - TP6402-04: 503 area_doc_pending은 실행 전 막힘(포트 미구성 문구)과 결과 확인 대기(근거 없음 포함)를 나눈다
// - TP6402-05: 고른 대상 = 미리보기 응답 대상일 때만 실행
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { AreaArchiveItem, AreaBulkPlan, AreaMovePreview } from '@neodb/api-client';
import { renderApp, type Responder } from './render';
import { area, fakeCatalog, sentOf, sys } from './catalogServer';
import { meOf } from './fixtures';
import {
  CONFIRM_REQUIRED,
  DOC_NOT_STARTED_MSG,
  LIFE_FAIL,
  deleteDoneText,
  docPendingText,
  docUnsettledText,
  offDoneText,
  purgeDoneText,
  reqDoneText,
  restoreDoneText,
  reviveDoneText,
} from '../src/pages/system/areaLife';

afterEach(() => cleanup());

const ERP = sys({ code: 'ERP', name: '통합ERP', schema: 'ERP' });
const RQMS = sys({ code: 'RQMS', name: '요구사항관리', schema: 'RQMS', dbms: 'PostgreSQL' });
const NOMO = sys({ code: 'NOMO', name: '무담당시스템', schema: 'NOMO' });
const A1 = area({ id: 'a1', name: '인사관리' });
const UNSETTLED_MSG = '작업본 반영 결과를 아직 확인하지 못했습니다 — 잠시 뒤 다시 확인하세요';
const pending = (message: string) => ({ status: 503, body: { code: 'SERVER_UNAVAILABLE', message, detail: { reason: 'area_doc_pending' } } });
type Ans = { status: number; body: unknown };

function preview(target: string, over: Partial<AreaMovePreview> = {}): AreaMovePreview {
  return {
    areaId: 'a1', cloneWhy: null, deny: null, mode: 'move', name: '인사관리', noModeler: false,
    refsIn: [], refsKeep: 0, refsLost: 0, refsOut: [], refsRelink: [], rev: 1, target,
    // 서버는 가장 최근 등록 먼저 — 화면은 뒤집어 보인다
    targets: [{ code: 'NOMO', dbms: 'Oracle 19c', name: '무담당시스템' }, { code: 'RQMS', dbms: 'PostgreSQL 16', name: '요구사항관리' }],
    typeBlocked: [], typeChanges: target === 'RQMS' ? 3 : 0,
    ...over,
  } as AreaMovePreview;
}
const plan = (target: string): AreaBulkPlan => ({
  from: 'ERP', owners: [], planHash: `h-${target}`, target,
  rows: [{ action: 'clone', areaId: 'a1', name: '인사관리', order: 1, refsKeep: 0, refsLost: 0, skipWhy: null, typeChanges: 0, why: '확정본' }],
});

interface Hooks {
  preview?: (target: string | null) => Ans | Promise<Ans>;
  move?: () => Ans;
  clone?: () => Ans;
  bulkRun?: () => Ans | Promise<Ans>;
}
function setup(h: Hooks, path = '/system?system=ERP&area=a1&act=move') {
  const f = fakeCatalog(meOf('tadm'), [ERP, RQMS, NOMO], [A1]);
  const responder: Responder = (url, init) => {
    const u = new URL(url, 'http://x');
    const m = init.method ?? 'GET';
    if (u.pathname === '/api/v1/areas/a1/move-preview') {
      f.sent.push({ url, method: m, body: undefined, headers: new Headers(init.headers) });
      const t = u.searchParams.get('target');
      return h.preview ? h.preview(t) : { status: 200, body: preview(t ?? 'NOMO') };
    }
    const pick = (k: keyof Hooks, fn?: () => Ans | Promise<Ans>) => {
      f.sent.push({ url, method: m, body: init.body ? JSON.parse(String(init.body)) : undefined, headers: new Headers(init.headers) });
      return fn ? fn() : { status: 500, body: { code: 'SERVER_ERROR', message: k } };
    };
    if (u.pathname === '/api/v1/areas/a1/move' && m === 'POST') return pick('move', h.move);
    if (u.pathname === '/api/v1/areas/a1/clone' && m === 'POST') return pick('clone', h.clone);
    if (u.pathname === '/api/v1/systems/ERP/areas/bulk' && m === 'POST') return pick('bulkRun', h.bulkRun);
    if (u.pathname === '/api/v1/systems/ERP/areas/bulk-plan') {
      f.sent.push({ url, method: m, body: undefined, headers: new Headers(init.headers) });
      return { status: 200, body: { ...plan(u.searchParams.get('target') ?? 'NOMO'), owners: [{ id: 'tmod', name: '시험 모델러' }] } };
    }
    return f.responder(url, init);
  };
  const { queryClient } = renderApp(path, responder);
  return { ...f, queryClient };
}
const dlg = (name: RegExp | string) => screen.findByRole('dialog', { name });
const goBtn = () => document.getElementById('am-go') as HTMLButtonElement;
const posts = (f: ReturnType<typeof fakeCatalog>, p: string) => sentOf(f, 'POST', p).length;
const areaReads = (f: ReturnType<typeof fakeCatalog>) => sentOf(f, 'GET', '/api/v1/systems/ERP/areas').length;
const toastText = (t: string) => screen.findByText(t, { selector: '.toast *' });

describe('(TP6402-05) 대상을 바꾼 직후 — 미리보기가 새 대상 것이 아니면 실행 못 함', () => {
  it('새 대상 응답이 늦는 동안 [옮기기] 비활성 · 눌러도 요청 없음, 응답이 오면 켜짐', async () => {
    let release: (a: Ans) => void = () => undefined;
    const f = setup({
      preview: (t) => (t === 'RQMS' ? new Promise<Ans>((r) => (release = r)) : { status: 200, body: preview(t ?? 'NOMO') }),
    });
    await dlg('다른 시스템으로 옮기기');
    await waitFor(() => expect(goBtn().disabled).toBe(false));
    fireEvent.change(document.getElementById('am-sys')!, { target: { value: 'RQMS' } });
    await waitFor(() => expect((document.getElementById('am-sys') as HTMLSelectElement).value).toBe('RQMS'));
    expect(goBtn().disabled, '이전 대상(NOMO) 미리보기로는 실행하지 않는다').toBe(true);
    fireEvent.click(goBtn());
    await new Promise((r) => setTimeout(r, 30));
    expect(posts(f, '/api/v1/areas/a1/move')).toBe(0);
    release({ status: 200, body: preview('RQMS') });
    await waitFor(() => expect(goBtn().disabled).toBe(false));
    expect(document.getElementById('am-impact')!.textContent).toContain('컬럼 타입 3개를');
  });
});

describe('(TP6402-04) 503 area_doc_pending — 실행 전 막힘과 결과 확인 대기', () => {
  it('[옮기기] 실행 전 막힘 — ‘아무것도 바꾸지 않았습니다’ · 창 · 대상 그대로 · 버튼 다시 켬', async () => {
    const f = setup({ move: () => pending(DOC_NOT_STARTED_MSG) });
    await dlg('다른 시스템으로 옮기기');
    await waitFor(() => expect(goBtn().disabled).toBe(false));
    fireEvent.click(goBtn());
    expect(await toastText(docPendingText('move'))).toBeTruthy();
    expect(screen.getByRole('dialog', { name: '다른 시스템으로 옮기기' })).toBeTruthy();
    expect((document.getElementById('am-sys') as HTMLSelectElement).value).toBe('NOMO');
    await waitFor(() => expect(goBtn().disabled).toBe(false));
    expect(posts(f, '/api/v1/areas/a1/move')).toBe(1);
  });
  it('[옮기기] 결과 확인 대기 — ‘결과를 확인해 주세요’ · 창 닫고 목록 다시 읽음(다시 실행하게 두지 않음)', async () => {
    const f = setup({ move: () => pending(UNSETTLED_MSG) });
    await dlg('다른 시스템으로 옮기기');
    await waitFor(() => expect(goBtn().disabled).toBe(false));
    const before = areaReads(f);
    fireEvent.click(goBtn());
    expect(await toastText(docUnsettledText('move'))).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '다른 시스템으로 옮기기' })).toBeNull());
    await waitFor(() => expect(areaReads(f)).toBeGreaterThan(before));
  });
  it('[복제] 실행 전 막힘 — 창 · 복제본 이름 입력 그대로', async () => {
    const f = setup({ preview: (t) => ({ status: 200, body: preview(t ?? 'NOMO', { mode: 'clone', cloneWhy: '확정본' }) }), clone: () => pending(DOC_NOT_STARTED_MSG) });
    await dlg('다른 시스템으로 복제');
    await waitFor(() => expect(goBtn().disabled).toBe(false));
    fireEvent.change(document.getElementById('am-name')!, { target: { value: '인사관리 사본' } });
    fireEvent.click(goBtn());
    expect(await toastText(docPendingText('clone'))).toBeTruthy();
    expect((document.getElementById('am-name') as HTMLInputElement).value).toBe('인사관리 사본');
    await waitFor(() => expect(goBtn().disabled).toBe(false));
    expect(posts(f, '/api/v1/areas/a1/clone')).toBe(1);
  });
  it('[복제] 근거 없는 503(다른 문구) — 결과 확인 안내 · 창 닫음', async () => {
    setup({ preview: (t) => ({ status: 200, body: preview(t ?? 'NOMO', { mode: 'clone', cloneWhy: '확정본' }) }), clone: () => pending('') });
    await dlg('다른 시스템으로 복제');
    await waitFor(() => expect(goBtn().disabled).toBe(false));
    fireEvent.click(goBtn());
    expect(await toastText(docUnsettledText('clone'))).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '다른 시스템으로 복제' })).toBeNull());
  });

  const openBulk = async (h: Hooks) => {
    const f = setup(h, '/system?system=ERP');
    fireEvent.click(await screen.findByRole('button', { name: '사용 중인 영역 모두 옮기기 · 복제' }));
    await dlg('사용 중인 업무 영역 모두 다른 시스템으로');
    const go = () => document.getElementById('bk-go') as HTMLButtonElement;
    await waitFor(() => expect(go().disabled).toBe(false));
    fireEvent.click(go());
    await waitFor(() => expect(go().textContent).toBe('1개 처리 확인'));
    return { f, go, plans: () => sentOf(f, 'GET', '/api/v1/systems/ERP/areas/bulk-plan').length };
  };
  it('[모두 처리] 실행 전 막힘 — 안내 · 확인 단계 풀고 계획 다시 계산', async () => {
    const { go, plans } = await openBulk({ bulkRun: () => pending(DOC_NOT_STARTED_MSG) });
    const n = plans();
    fireEvent.click(go());
    expect(await toastText(docPendingText('bulk'))).toBeTruthy();
    await waitFor(() => expect(go().textContent).toBe('모두 처리'));
    await waitFor(() => expect(plans()).toBeGreaterThan(n));
  });
  it('[모두 처리] 결과 확인 대기 — 확인 단계를 풀지 않고 계획도 다시 읽지 않음 · 실행 버튼 잠금 · 창 안 안내', async () => {
    const { f, go, plans } = await openBulk({ bulkRun: () => pending(UNSETTLED_MSG) });
    const n = plans();
    fireEvent.click(go());
    expect(await toastText(docUnsettledText('bulk'))).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain(docUnsettledText('bulk'));
    expect(go().disabled).toBe(true);
    expect(go().textContent).toBe('1개 처리 확인');
    await new Promise((r) => setTimeout(r, 30));
    expect(plans()).toBe(n);
    fireEvent.click(go());
    expect(posts(f, '/api/v1/systems/ERP/areas/bulk')).toBe(1);
  });
  // (TP6402-RR1-02) 요청 중 · 결과 불명 — 대상 · 실행 옵션 잠금, 제출한 계획 · 확인 단계를 창을 닫을 때까지 유지
  const sel = () => document.getElementById('bk-sys') as HTMLSelectElement;
  const offBox = () => document.getElementById('bk-off') as HTMLInputElement;
  it.each(['제출한 대상 제외', '조회 실패'])('[TP6402-RR2-01][BH-system-061] 결과 불명 뒤 대상 목록 재조회 완료(%s) — 창 · 선택 · 옵션 · 확인 문구 · 계획 · 안내 유지', async (scenario) => {
    let release: (a: Ans) => void = () => undefined;
    let reads = 0;
    const { f, go, plans } = await openBulk({
      preview: () => ++reads === 1 ? { status: 200, body: preview('NOMO') } : new Promise<Ans>((r) => (release = r)),
      bulkRun: () => pending(UNSETTLED_MSG),
    });
    const owners = () => document.getElementById('bk-own-on') as HTMLInputElement;
    fireEvent.click(offBox());
    fireEvent.click(owners());
    const warning = document.getElementById('bk-warn')!.textContent;
    const rows = document.getElementById('bk-rows')!.textContent;
    expect(warning).toContain('한 번 더 누르면 1개 영역을 무담당시스템(으)로 처리합니다');
    expect(rows).toContain('인사관리');
    const n = plans();
    // 잠그기 직전 시작된 재조회가 결과 불명 안내 뒤에 도착한다.
    const queryKey = ['catalog', 'areas', 'ERP', 'bulk-targets', 'a1'];
    const refresh = f.queryClient.refetchQueries({ queryKey });
    await waitFor(() => expect(reads).toBe(2));
    fireEvent.click(go());
    expect((await screen.findByRole('alert')).textContent).toContain(docUnsettledText('bulk'));
    expect(sentOf(f, 'POST', '/api/v1/systems/ERP/areas/bulk')[0]?.body).toMatchObject({ target: 'NOMO', planHash: 'h-NOMO', owners: false, offOriginals: false });
    await act(async () => {
      release(scenario === '조회 실패'
        ? { status: 500, body: { code: 'SERVER_ERROR', message: '목록 조회 실패' } }
        : { status: 200, body: preview('RQMS', { targets: preview('RQMS').targets.filter((s) => s.code !== 'NOMO') }) });
      await refresh;
      await new Promise((r) => setTimeout(r, 0)); // React Query의 변경 알림 반영
    });
    expect(f.queryClient.getQueryState(queryKey)?.status).toBe(scenario === '조회 실패' ? 'error' : 'success');
    expect(screen.queryByRole('dialog', { name: '사용 중인 업무 영역 모두 다른 시스템으로' })).not.toBeNull();
    expect(sel().value).toBe('NOMO');
    expect(sel().selectedOptions[0]?.textContent).toBe('무담당시스템 · Oracle 19c');
    expect(sel().disabled).toBe(true);
    expect(offBox().checked).toBe(false);
    expect(owners().checked).toBe(false);
    expect(owners().disabled).toBe(true);
    expect(go().textContent).toBe('1개 처리 확인');
    expect(go().disabled).toBe(true);
    expect(document.getElementById('bk-warn')!.textContent).toBe(warning);
    expect(document.getElementById('bk-rows')!.textContent).toBe(rows);
    expect(plans()).toBe(n);
    expect(screen.getByRole('alert').textContent).toContain(docUnsettledText('bulk'));
  });
  it('[모두 처리] 결과 불명 뒤 대상을 바꾸려 해도 — 대상 · 옵션 잠금 · 계획 조회 수 · 확인 단계 · 안내 그대로', async () => {
    const { go, plans } = await openBulk({ bulkRun: () => pending(UNSETTLED_MSG) });
    fireEvent.click(go());
    expect(await toastText(docUnsettledText('bulk'))).toBeTruthy();
    const n = plans();
    expect(sel().disabled, '대상 잠금').toBe(true);
    expect(offBox().disabled, '원본 사용 중지 옵션 잠금').toBe(true);
    fireEvent.change(sel(), { target: { value: 'RQMS' } });
    await new Promise((r) => setTimeout(r, 30));
    expect(plans(), '새 계획 조회 없음').toBe(n);
    expect(go().textContent, '확인 단계 유지').toBe('1개 처리 확인');
    expect(screen.getByRole('alert').textContent).toContain(docUnsettledText('bulk'));
    expect(document.getElementById('bk-warn')!.textContent, '제출한 계획의 경고 유지').not.toBe('');
  });
  it('[모두 처리] 요청 중 대상을 바꾸려 해도 — 계획 조회 수 · 확인 단계 그대로, 결과 불명 안내는 제출한 계획에', async () => {
    let release: (a: Ans) => void = () => undefined;
    const { f, go, plans } = await openBulk({ bulkRun: () => new Promise<Ans>((r) => (release = r)) });
    fireEvent.click(go());
    await waitFor(() => expect(posts(f, '/api/v1/systems/ERP/areas/bulk')).toBe(1));
    const n = plans();
    expect(sel().disabled, '요청 중 대상 잠금').toBe(true);
    expect(offBox().disabled, '요청 중 옵션 잠금').toBe(true);
    fireEvent.change(sel(), { target: { value: 'RQMS' } });
    await new Promise((r) => setTimeout(r, 30));
    expect(plans(), '요청 중 새 계획 조회 없음').toBe(n);
    expect(go().textContent).toBe('1개 처리 확인');
    release(pending(UNSETTLED_MSG));
    expect(await toastText(docUnsettledText('bulk'))).toBeTruthy();
    expect(sel().value, '제출한 대상 그대로').toBe('NOMO');
    expect(plans()).toBe(n);
    expect(go().textContent).toBe('1개 처리 확인');
  });
});

describe('(TP6402-03) [BH-system-073] 사용 중지한 시스템 — 상세는 200(삭제만 404)이라 목록에 없음으로 알아챈다', () => {
  const loc = () => screen.getByTestId('location').textContent;
  const off = (who: string, dbcat?: (code: string) => Ans) => {
    const f = fakeCatalog(meOf(who), [ERP, RQMS], [A1, area({ id: 'r1', systemCode: 'RQMS', name: '요구사항' })]);
    f.life.RQMS = { state: 'off', deletedAt: null, deletedByName: null, purgeAt: null };
    const responder: Responder = (url, init) => {
      const p = /^\/api\/v1\/systems\/([^/]+)\/dbcat\/sources$/.exec(new URL(url, 'http://x').pathname);
      if (p && dbcat) return dbcat(decodeURIComponent(p[1]!));
      return f.responder(url, init);
    };
    renderApp('/system?system=RQMS', responder);
    return f;
  };
  const src = (code: string, name: string, o: { off?: boolean; deleted?: boolean }) => ({ status: 200, body: { items: [], perms: { archive: false, source: false }, picked: null, sys: { code, name, dbms: 'PostgreSQL', off: !!o.off, deleted: !!o.deleted } } });
  it('설정 권한자(tadm) — 그 시스템 홈 그대로: 사용 중지 안내 · [시스템 설정에서 다시 사용], 영역 표 없음', async () => {
    off('tadm');
    expect(await screen.findByRole('link', { name: '시스템 설정에서 다시 사용' })).toBeTruthy();
    expect(screen.getByRole('note').textContent).toContain('사용 중지한 시스템입니다 — 업무 영역을 열거나 만들 수 없습니다.');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('요구사항관리');
    expect(document.querySelector('#areas')).toBeNull();
  });
  it('그 밖의 역할(tmodin · dbcat.view + 조회 범위) — 다른 시스템으로 바뀌고 이름 있는 알림', async () => {
    off('tmodin', (c) => src(c, '요구사항관리', { off: true }));
    await waitFor(() => expect(loc()).toBe('/system?system=ERP'));
    expect(await toastText('요청한 시스템 ‘요구사항관리’은(는) 사용 중지됨 — 지금은 ‘통합ERP’을(를) 엽니다')).toBeTruthy();
  });
  it('DB 카탈로그 근거를 못 받으면(403 · 오류) 이름 없이 알리고 옮긴다', async () => {
    off('tmodin', () => ({ status: 403, body: { code: 'FORBIDDEN', message: 'x' } }));
    await waitFor(() => expect(loc()).toBe('/system?system=ERP'));
    expect(await toastText('요청한 시스템은 사용 중지됨 — 지금은 ‘통합ERP’을(를) 엽니다')).toBeTruthy();
  });
  it('사용 중인 시스템은 목록에 있으면 그대로 연다(옮기지 않음)', async () => {
    const f = fakeCatalog(meOf('tmodin'), [ERP, RQMS], [A1, area({ id: 'r1', systemCode: 'RQMS', name: '요구사항' })]);
    renderApp('/system?system=RQMS', f.responder);
    await screen.findByRole('heading', { level: 1, name: '요구사항관리' });
    await waitFor(() => expect(document.querySelector('#area-r1')).not.toBeNull());
    expect(loc()).toBe('/system?system=RQMS');
  });
});

/* ---------- 사용 중지 · 삭제 · 요청 · 보관함 · 모두 처리 성공 (창 흐름 — 수정 1에서 화면 시험 보강) ---------- */
const archItem = (o: Partial<AreaArchiveItem>): AreaArchiveItem => ({
  at: '2026-12-02T01:00:00.000Z', byName: '시험 Admin', description: '', expired: false, id: 'x', leftText: null, name: 'x', purgeDate: null, rev: 1,
  state: 'off', systemCode: 'ERP', ver: 1, verState: 'confirmed', why: '중복', ...o,
});
const OFF_ITEM = archItem({ id: 'x-off', name: '옛인사', state: 'off', why: '중복 정리' });
const DEL_ITEM = archItem({ id: 'x-del', name: '옛회계', state: 'deleted', verState: 'edit', purgeDate: '2027-01-01', leftText: '14일 남음' });
function setupLife(who: string, o: { kind?: 'off' | 'delete'; cleanup?: () => Ans; path?: string; bulkRun?: () => Ans } = {}) {
  const f = fakeCatalog(meOf(who), [ERP, RQMS, NOMO], [area({ id: 'a1', name: '인사관리', owner: 'tmod', ownerName: '시험 모델러(외주)' })]);
  const kind = o.kind ?? 'off';
  const responder: Responder = (url, init) => {
    const u = new URL(url, 'http://x');
    const m = init.method ?? 'GET';
    const rec = () => f.sent.push({ url, method: m, body: init.body ? JSON.parse(String(init.body)) : undefined, headers: new Headers(init.headers) });
    const c = /^\/api\/v1\/areas\/([^/]+)\/(cleanup|cleanup-requests|restore|revive|purge)$/.exec(u.pathname);
    if (c && m === 'GET' && c[2] === 'cleanup') {
      rec();
      return { status: 200, body: { areaId: c[1], deny: null, kind, name: '인사관리', purgeDate: '2027-01-02', rev: 1, use: { confirmed: kind === 'off', docs: kind === 'off' ? 1 : 0, ents: 2, refBy: [], review: false } } };
    }
    if (c && m === 'POST') {
      rec();
      if (c[2] === 'cleanup') return o.cleanup ? o.cleanup() : { status: 200, body: { purgeDate: '2027-01-02' } };
      if (c[2] === 'cleanup-requests') return { status: 200, body: { kind, message: 'ok', to: 1 } };
      return { status: 200, body: {} };
    }
    if (u.pathname === '/api/v1/systems/ERP/areas/archive') return { status: 200, body: { deleted: [DEL_ITEM], holdDays: 30, off: [OFF_ITEM] } };
    if (u.pathname === '/api/v1/areas/a1/move-preview') return { status: 200, body: preview(u.searchParams.get('target') ?? 'NOMO') };
    if (u.pathname === '/api/v1/systems/ERP/areas/bulk-plan') return { status: 200, body: plan(u.searchParams.get('target') ?? 'NOMO') };
    if (u.pathname === '/api/v1/systems/ERP/areas/bulk' && m === 'POST') {
      rec();
      return o.bulkRun ? o.bulkRun() : { status: 200, body: { left: 0, relinked: 1, rows: [{ areaId: 'a1', name: '인사관리', openId: 'c1', result: 'ok', text: '복제' }] } };
    }
    return f.responder(url, init);
  };
  renderApp(o.path ?? '/system?system=ERP&area=a1&act=off', responder);
  return f;
}

describe('사용 중지 · 삭제(30일 보관) 창', () => {
  it('[BH-system-047][BH-system-048] 사유 없이 → 칸 오류 · 알림, 사유 넣고 [사용 중지] → 요청 본문 · 완료 알림 · 창 닫힘', async () => {
    const f = setupLife('tadm');
    const d = await dlg('‘인사관리’ 사용 중지');
    await waitFor(() => expect((document.getElementById('ao-go') as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(document.getElementById('ao-go')!);
    expect(await toastText('사유를 입력하세요')).toBeTruthy();
    expect(document.getElementById('ao-why')!.getAttribute('aria-invalid')).toBe('true');
    expect(posts(f, '/api/v1/areas/a1/cleanup')).toBe(0);
    fireEvent.change(document.getElementById('ao-why')!, { target: { value: '중복 영역 정리' } });
    fireEvent.click(document.getElementById('ao-go')!);
    expect(await toastText(offDoneText('인사관리'))).toBeTruthy();
    expect(sentOf(f, 'POST', '/api/v1/areas/a1/cleanup')[0]!.body).toEqual({ kind: 'off', why: '중복 영역 정리' });
    await waitFor(() => expect(d.isConnected).toBe(false));
  });
  it('[BH-system-049] 이력 없는 영역 — [삭제(30일 보관)] → 완료 알림(되살릴 날짜)', async () => {
    setupLife('tadm', { kind: 'delete' });
    await dlg('‘인사관리’ 삭제(30일 보관)');
    await waitFor(() => expect((document.getElementById('ao-go') as HTMLButtonElement).disabled).toBe(false));
    fireEvent.change(document.getElementById('ao-why')!, { target: { value: '잘못 만듦' } });
    fireEvent.click(document.getElementById('ao-go')!);
    expect(await toastText(deleteDoneText('인사관리', '2027-01-02'))).toBeTruthy();
  });
  it('실행 중 실패 — 목업 실패 알림 · 창 그대로', async () => {
    setupLife('tadm', { cleanup: () => ({ status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: 'x' } }) });
    await dlg('‘인사관리’ 사용 중지');
    await waitFor(() => expect((document.getElementById('ao-go') as HTMLButtonElement).disabled).toBe(false));
    fireEvent.change(document.getElementById('ao-why')!, { target: { value: '중복' } });
    fireEvent.click(document.getElementById('ao-go')!);
    expect(await toastText(LIFE_FAIL.off)).toBeTruthy();
    expect(screen.getByRole('dialog', { name: '‘인사관리’ 사용 중지' })).toBeTruthy();
  });
});

describe('[BH-system-068] 담당 모델러 — Admin에게 정리 요청 창', () => {
  it('사유 없이 → 오류, 사유 넣고 [요청 보내기] → 요청 본문 · 완료 알림', async () => {
    const f = setupLife('tmod', { kind: 'delete' });
    await dlg('‘인사관리’ 삭제 요청');
    fireEvent.click(screen.getByRole('button', { name: '요청 보내기' }));
    expect(await toastText('사유를 입력하세요')).toBeTruthy();
    fireEvent.change(document.getElementById('ar-why')!, { target: { value: '중복 생성' } });
    fireEvent.click(screen.getByRole('button', { name: '요청 보내기' }));
    expect(await toastText(reqDoneText('인사관리', 'delete'))).toBeTruthy();
    expect(sentOf(f, 'POST', '/api/v1/areas/a1/cleanup-requests')[0]!.body).toEqual({ why: '중복 생성' });
  });
});

describe('보관함 — 다시 사용 · 되살리기 · 영구 삭제', () => {
  const openArch = async () => {
    const f = setupLife('tadm', { path: '/system?system=ERP' });
    await waitFor(() => expect(document.getElementById('arch-x-off')).not.toBeNull());
    return f;
  };
  it('[BH-system-055] [다시 사용] → If-Match · 완료 알림', async () => {
    const f = await openArch();
    fireEvent.click(within(document.getElementById('arch-x-off')!).getByRole('button', { name: /다시 사용/ }));
    expect(await toastText(restoreDoneText('옛인사'))).toBeTruthy();
    expect(sentOf(f, 'POST', '/api/v1/areas/x-off/restore')[0]!.headers.get('if-match')).toBe('1');
  });
  it('[BH-system-069] [되살리기] → 완료 알림', async () => {
    await openArch();
    fireEvent.click(within(document.getElementById('arch-x-del')!).getByRole('button', { name: /되살리기/ }));
    expect(await toastText(reviveDoneText('옛회계'))).toBeTruthy();
  });
  it('[BH-system-070] [영구 삭제] — 확인 칸 없이 → 오류, 확인 후 → 요청(confirm) · 완료 알림', async () => {
    const f = await openArch();
    fireEvent.click(within(document.getElementById('arch-x-del')!).getByRole('button', { name: '영구 삭제' }));
    await dlg('‘옛회계’ 영구 삭제');
    fireEvent.click(document.getElementById('ap-go')!);
    await waitFor(() => expect(document.getElementById('ap-e')!.textContent).toBe(CONFIRM_REQUIRED));
    expect(posts(f, '/api/v1/areas/x-del/purge')).toBe(0);
    fireEvent.click(document.getElementById('ap-ok')!);
    fireEvent.click(document.getElementById('ap-go')!);
    expect(await toastText(purgeDoneText('옛회계'))).toBeTruthy();
    expect(sentOf(f, 'POST', '/api/v1/areas/x-del/purge')[0]!.body).toEqual({ confirm: true });
  });
});

describe('[BH-system-062][BH-system-063][BH-system-064] 모두 처리 — 두 번째 클릭 결과', () => {
  it('결과 머리 · 열기 링크 · [닫기]', async () => {
    const f = setupLife('tadm', { path: '/system?system=ERP' });
    fireEvent.click(await screen.findByRole('button', { name: '사용 중인 영역 모두 옮기기 · 복제' }));
    await dlg('사용 중인 업무 영역 모두 다른 시스템으로');
    const go = () => document.getElementById('bk-go') as HTMLButtonElement;
    await waitFor(() => expect(go().disabled).toBe(false));
    fireEvent.click(go());
    await waitFor(() => expect(go().textContent).toBe('1개 처리 확인'));
    fireEvent.click(go());
    await waitFor(() => expect(document.getElementById('bk-res-t')!.textContent).toBe('처리 결과 — 완료 1 · 실패 0 · 건너뜀 0'));
    expect(sentOf(f, 'POST', '/api/v1/systems/ERP/areas/bulk')[0]!.body).toMatchObject({ target: 'NOMO', planHash: 'h-NOMO', offOriginals: true });
    fireEvent.click(screen.getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '사용 중인 업무 영역 모두 다른 시스템으로' })).toBeNull());
  });
});
