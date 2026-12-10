// @vitest-environment jsdom
// T-P2-G6F10 수정 1(TPG6F10-02) — [v<n+1> 작업 시작] 연결: D-070 1(확정 때 자동 생성 없음 → 명시 시작) · 목업 model.html 2857 ~ 2865 nextBtn
// 흐림이 풀림 · 누르면 modelVersionsStartNext 한 번(Idempotency-Key) · 결과 알림 · 그 영역 작업본 주소로 · 실패(403 · 409 · 네트워크)는 이유 알림 · 권한(model.edit) 숨김 · 흐리게
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { formatMessage } from '@neodb/domain';
import { meOf } from './fixtures';
import { renderConfirm } from './modelConfirmHarness';
import { AREA, err, fakeVersions, meta, modelDoc, sentOf, ver, type FakeVersions } from './modelVersionsServer';
import type { Responder } from './render';
import { buttonView, editAccess, nextOutcome, type ButtonInput } from '../src/pages/model-confirm/confirmRules';
import { createElement } from 'react';
import { useArea } from '../src/pages/ddl/AreaHead';
import { sessionName } from '../src/pages/model/collabPort';
import { area as areaOf } from './catalogServer';

const TODAY = '2026-12-08';
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const btn = () => $<HTMLButtonElement>('#confirm-btn');
const toastText = () => [...document.querySelectorAll('#toasts [role]')].map((t) => t.textContent ?? '').join(' | ');
const loc = () => screen.getByTestId('location').textContent ?? '';
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const NEXT = `/api/v1/areas/${AREA}/versions/3/next`;

/** 참이면 영역 조회(areasGet)가 500 — 작업 시작 뒤 재조회 실패(F-747) */
let areaFail = false;
/** 확정 v3만 있는 영역 — /next는 reply가 답한다(보낸 요청은 f.sent에 남김) */
function confirmedArea(reply: (n: number) => { status: number; body?: unknown } | Promise<{ status: number; body?: unknown }> | 'network') {
  let n = 0;
  const fb: Responder = async (url, init) => {
    const path = new URL(url, 'http://x').pathname;
    if (path === NEXT && (init.method ?? 'GET') === 'POST') {
      f.sent.push({ url, method: 'POST', body: undefined, headers: new Headers(init.headers) });
      const r = await reply(++n);
      if (r === 'network') throw new TypeError('Failed to fetch');
      if (r.status === 200 || r.status === 201) f.versions = [ver({ ver: 4, baseVer: 3 }), ...f.versions];
      return r;
    }
    // 영역 조회(areasGet) — 화면(ModelPage)은 이 응답의 version.ver로 공동 편집 세션을 연다
    if (path === `/api/v1/areas/${AREA}` && (init.method ?? 'GET') === 'GET') {
      f.sent.push({ url, method: 'GET', body: undefined, headers: new Headers(init.headers) });
      if (areaFail) return { status: 500, body: { code: 'INTERNAL', message: 'x' } };
      const v = f.versions[0]!;
      return { status: 200, body: areaOf({ id: AREA, version: { ver: v.ver, state: v.state, baseVer: v.baseVer ?? null, rev: 1, work: null } }) };
    }
    return { status: 404, body: { code: 'NOT_FOUND', message: 'x' } };
  };
  const f: FakeVersions = fakeVersions(
    meOf('tmod'),
    { versions: [ver({ ver: 3, state: 'confirmed', snapshot: meta({ ver: 3 }), docId: 'AP-2026-0012' })], docs: [{ doc: modelDoc({ id: 'AP-2026-0012', step: 'done' }), visible: true }] },
    fb,
  );
  return f;
}
/** ModelPage와 같은 영역 조회(useArea)로 열 세션 이름 — ModelPage 179줄 port.open(sessionName(area.id, area.version.ver)) */
function SessionProbe() {
  const a = useArea(AREA);
  return createElement('output', { 'data-testid': 'session' }, a.data ? sessionName(a.data.id, a.data.version.ver) : '');
}
const session = () => screen.getByTestId('session').textContent ?? '';
const open = async (who: string, f: FakeVersions, host?: NonNullable<Parameters<typeof renderConfirm>[2]>['host']) => {
  renderConfirm(meOf(who, TODAY), f.responder, { path: `/model?area=${AREA}&snap=AP-2026-0012`, extra: createElement(SessionProbe), ...(host ? { host } : {}) });
  await waitFor(() => expect(sentOf(f, 'GET', `/api/v1/areas/${AREA}/versions`).length).toBeGreaterThan(0));
  await settle();
};
const OK = (created: boolean) => ({ status: created ? 201 : 200, body: { ver: 4, baseVer: 3, state: 'edit', rev: 1, created } });

afterEach(() => {
  cleanup();
  areaFail = false;
});

describe('순수 판정 — [v<n+1> 작업 시작] 버튼 · 결과 문구', () => {
  const base = (o: Partial<ButtonInput> = {}): ButtonInput => ({
    access: { state: 'show' }, demo: false, entityCount: 3, save: { serverSeq: 1, unsaved: null, localCopies: 0, syncPending: 0, offline: false }, flowbandPrimary: false,
    cur: ver({ ver: 3, state: 'confirmed', docId: 'AP-2026-0012' }), view: { kind: 'confirmed', ver: 3, docId: 'AP-2026-0012', snapshot: null }, reviewMine: null, block: 0, ...o,
  });
  it('[BH-model-060] 흐림이 풀림 — 주 버튼 · action next · 경로 ver = 보는 확정 버전', () => {
    expect(buttonView(base({ edit: { state: 'show' } }))).toMatchObject({ label: 'v4 작업 시작', primary: true, dim: null, action: 'next', ver: 3, ariaLabel: 'v4 작업 시작' });
  });
  it('[BH-model-060][R-17] 권한은 model.edit — 역할 없음 숨김 · 담당 밖 · 기한 지남 흐리게 + 이유 · 예시 · 세션 잠금 흐리게', () => {
    expect(editAccess(meOf('tmod', TODAY), 'ERP', TODAY)).toEqual({ state: 'show' });
    expect(editAccess(meOf('tbiz', TODAY), 'ERP', TODAY)).toEqual({ state: 'show' });
    for (const who of ['tda', 'tview', 'town', 'tadm']) expect(editAccess(meOf(who, TODAY), 'ERP', TODAY), who).toEqual({ state: 'hidden' });
    expect(editAccess(meOf('tmod', TODAY), 'RQMS', TODAY)).toEqual({ state: 'dim', reason: '담당 시스템이 아니라 작업 버전을 시작할 수 없습니다' });
    expect(editAccess(meOf('texp', TODAY), 'ERP', TODAY).state).toBe('dim');
    expect(buttonView(base({ edit: { state: 'hidden' } })).kind).toBe('hidden');
    expect(buttonView(base({ edit: { state: 'dim', reason: '담당 밖' } }))).toMatchObject({ dim: '담당 밖', action: 'none', ariaLabel: 'v4 작업 시작 (불가: 담당 밖)' });
    expect(buttonView(base({ edit: { state: 'show' }, demo: true }))).toMatchObject({ dim: '예시 화면에서는 작업 버전을 시작할 수 없습니다', action: 'none' });
    // TPG6F10-R1-01: 옛 버전의 세션 잠금(확정 · 결재 중 알림)은 다음 버전 시작을 막지 않는다 — 막는 것은 권한 · 예시 · 다음 버전 있음(D-070 1)
    expect(buttonView(base({ edit: { state: 'show' }, lock: '확정된 버전은 편집할 수 없습니다', lockKey: 'confirmed:3' }))).toMatchObject({ dim: null, action: 'next', ver: 3 });
    for (const k of ['review:3', 'next:4']) expect(buttonView(base({ edit: { state: 'show' }, lock: 'x', lockKey: k })), k).toMatchObject({ dim: null, action: 'next' });
    // TPG6F10-R2-01: 권한 회수 · 다른 탭 저장 · 영역 없음 · 사유를 모르는 잠금은 그대로 흐리게 + 이유
    for (const k of ['revoked:', 'stale-tab:', 'area-gone:', null])
      expect(buttonView(base({ edit: { state: 'show' }, lock: '편집 권한이 바뀌었습니다', lockKey: k })), String(k)).toMatchObject({ dim: '편집 권한이 바뀌었습니다', action: 'none', ariaLabel: 'v4 작업 시작 (불가: 편집 권한이 바뀌었습니다)' });
    // edit을 주지 않으면 access로 판정(옛 호출)
    expect(buttonView(base({ access: { state: 'hidden' } })).kind).toBe('hidden');
  });
  it('[BH-model-061] 결과 문구 — 만듦 성공 · 이미 있음 안내 · 실패 이유', () => {
    expect(nextOutcome({ ok: true, status: 201, data: { ver: 4, baseVer: 3, state: 'edit', rev: 1, created: true } }, 3)).toEqual({ ok: true, go: true, type: 'success', text: 'v4 작업 버전을 시작했습니다 — v3 확정본을 기준으로 변경을 기록합니다' });
    expect(nextOutcome({ ok: true, status: 200, data: { ver: 4, baseVer: 3, state: 'edit', rev: 2, created: false } }, 3)).toMatchObject({ ok: true, type: 'info', text: '이미 v4 작업 버전이 시작돼 있습니다 — 그 버전을 엽니다' });
    const bad = (status: number, code: string, detail?: unknown) => nextOutcome({ ok: false, status, error: { code, message: 'x', ...(detail ? { detail } : {}) } } as never, 3);
    expect(bad(403, 'FORBIDDEN_SCOPE')).toMatchObject({ ok: false, go: false, text: '담당 시스템이 아니라 작업 버전을 시작할 수 없습니다', refetch: true, settled: true });
    expect(bad(403, 'FORBIDDEN')).toMatchObject({ text: '작업 버전을 시작할 권한이 없습니다 — 담당 시스템의 모델러 · 업무 담당자만 시작합니다' });
    expect(bad(403, 'FORBIDDEN_STALE_PERMISSION')).toMatchObject({ text: formatMessage('error.permission.changed') });
    expect(bad(409, 'CONFLICT_STATE', { reason: 'not_confirmed' })).toMatchObject({ text: '작업 버전을 시작하지 않았습니다 — 그사이 버전 상태가 바뀌었습니다. 새로고침해서 최신 상태를 확인하세요', refetch: true });
    expect(bad(404, 'NOT_FOUND').text).toContain('그사이 버전 상태가 바뀌었습니다');
    // TPG6F10-R1-03: stale(다른 탭에서 더 새 버전) = 목업 startNextVersion { ok: false, ver } → 안내 후 최신 버전으로(go)
    expect(bad(409, 'CONFLICT_STATE', { reason: 'stale', ver: 5, state: 'edit' })).toMatchObject({ ok: false, go: true, type: 'info', text: '이미 v5 작업 버전이 시작돼 있습니다 — 그 버전을 엽니다', refetch: true, settled: true });
    expect(bad(409, 'CONFLICT_STATE', { reason: 'stale' })).toMatchObject({ go: false, text: expect.stringContaining('그사이 버전 상태가 바뀌었습니다') });
    expect(bad(409, 'CONFLICT_DUPLICATE', { reason: 'idempotency_in_progress' })).toMatchObject({ type: 'info', settled: false });
    expect(bad(0, 'NETWORK')).toMatchObject({ settled: false, type: 'danger' });
    expect(bad(0, 'NETWORK').text.startsWith('작업 버전을 시작하지 않았습니다')).toBe(true);
    expect(nextOutcome({ ok: false, status: 400, error: { code: 'VALIDATION_FORMAT', message: '가. 나. 다' } } as never, 3).text).toBe('가. 나. 다');
  });
});

describe('화면 — [v<n+1> 작업 시작] 누르기', () => {
  it('[BH-model-060][BH-model-061] 흐리지 않음 → 누르면 호출 1회(Idempotency-Key) · 성공 알림 · 작업본 주소로 · 버전 목록 다시 읽기', async () => {
    const f = confirmedArea(() => OK(true));
    await open('tmod', f);
    await waitFor(() => expect(btn()?.textContent).toBe('v4 작업 시작'));
    expect(btn()!.getAttribute('aria-disabled')).toBeNull();
    expect(btn()!.className).toContain('primary');
    const lists = sentOf(f, 'GET', `/api/v1/areas/${AREA}/versions`).length;
    fireEvent.click(btn()!);
    await waitFor(() => expect(toastText()).toContain('v4 작업 버전을 시작했습니다 — v3 확정본을 기준으로 변경을 기록합니다'));
    const sent = sentOf(f, 'POST', NEXT);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.headers.get('idempotency-key')).toMatch(/.+/);
    await waitFor(() => expect(loc()).toBe(`/model?area=${AREA}`));
    expect(sentOf(f, 'GET', `/api/v1/areas/${AREA}/versions`).length).toBeGreaterThan(lists);
  });
  it('[BH-model-062] 누르는 중 두 번 눌러도 한 번만 보냄 · 이미 있음(200 created false)은 안내 후 그 버전으로', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const f = confirmedArea(async () => { await gate; return OK(false); });
    await open('tmod', f);
    await waitFor(() => expect(btn()?.textContent).toBe('v4 작업 시작'));
    fireEvent.click(btn()!);
    fireEvent.click(btn()!);
    await waitFor(() => expect(btn()!.getAttribute('aria-busy')).toBe('true'));
    fireEvent.click(btn()!);
    release();
    await waitFor(() => expect(toastText()).toContain('이미 v4 작업 버전이 시작돼 있습니다 — 그 버전을 엽니다'));
    expect(sentOf(f, 'POST', NEXT)).toHaveLength(1);
    await waitFor(() => expect(loc()).toBe(`/model?area=${AREA}`));
  });
  it('[BH-model-060] 실패 — 403 범위 밖 · 409 not_confirmed · 네트워크: 이유 알림 · 주소 그대로 · 네트워크 뒤 다시 누르면 같은 키', async () => {
    const replies = [err(403, 'FORBIDDEN_SCOPE', 'x'), err(409, 'CONFLICT_STATE', 'x', { reason: 'not_confirmed', ver: 4, state: 'edit' }), 'network' as const, 'network' as const];
    const f = confirmedArea((n) => replies[n - 1]!);
    await open('tmod', f);
    await waitFor(() => expect(btn()?.textContent).toBe('v4 작업 시작'));
    const start = loc();
    fireEvent.click(btn()!);
    await waitFor(() => expect(toastText()).toContain('담당 시스템이 아니라 작업 버전을 시작할 수 없습니다'));
    await waitFor(() => expect(btn()!.getAttribute('aria-busy')).toBeNull());
    fireEvent.click(btn()!);
    await waitFor(() => expect(toastText()).toContain('그사이 버전 상태가 바뀌었습니다'));
    await waitFor(() => expect(btn()!.getAttribute('aria-busy')).toBeNull());
    fireEvent.click(btn()!);
    await waitFor(() => expect(sentOf(f, 'POST', NEXT)).toHaveLength(3));
    await waitFor(() => expect(btn()!.getAttribute('aria-busy')).toBeNull());
    fireEvent.click(btn()!);
    await waitFor(() => expect(sentOf(f, 'POST', NEXT)).toHaveLength(4));
    const keys = sentOf(f, 'POST', NEXT).map((s) => s.headers.get('idempotency-key'));
    expect(keys[0]).not.toBe(keys[1]);
    expect(keys[2]).toBe(keys[3]);
    expect(loc()).toBe(start);
  });
  it('[BH-model-061] TPG6F10-R1-02 — 성공 뒤 영역 조회를 다시 읽어 새 버전(응답 ver) 세션을 연다(주소만이 아니라)', async () => {
    const f = confirmedArea(() => OK(true));
    await open('tmod', f);
    await waitFor(() => expect(session()).toBe(sessionName(AREA, 3)));
    await waitFor(() => expect(btn()?.textContent).toBe('v4 작업 시작'));
    fireEvent.click(btn()!);
    await waitFor(() => expect(loc()).toBe(`/model?area=${AREA}`));
    await waitFor(() => expect(session()).toBe(sessionName(AREA, 4)));
  });
  it('[F-747][BH-model-061] 성공 뒤 영역 재조회가 실패하면 삼키지 않는다 — 실제 재조회 요청 · 실패 이유 알림 · 옛 버전 세션으로 옮기지 않음(주소 그대로)', async () => {
    const f = confirmedArea(() => {
      areaFail = true; // 작업 시작은 성공, 그 뒤 영역 조회만 실패
      return OK(true);
    });
    await open('tmod', f);
    await waitFor(() => expect(btn()?.textContent).toBe('v4 작업 시작'));
    const start = loc();
    const gets = sentOf(f, 'GET', `/api/v1/areas/${AREA}`).length;
    fireEvent.click(btn()!);
    await waitFor(() => expect(toastText()).toContain('v4 작업 버전을 시작했습니다'));
    await waitFor(() => expect(toastText()).toContain('업무 영역 정보를 다시 읽지 못해 작업 버전을 열지 못했습니다 — 잠시 뒤 다시 누르세요'));
    expect(sentOf(f, 'GET', `/api/v1/areas/${AREA}`).length).toBeGreaterThan(gets); // 실제로 다시 읽었다
    await waitFor(() => expect(btn()!.getAttribute('aria-busy')).toBeNull());
    expect(loc()).toBe(start);
    expect(session()).toBe(sessionName(AREA, 3));
  });
  it('[BH-model-060] TPG6F10-R1-01 — 확정 알림으로 잠긴 탭(옛 버전 세션 잠금)에서도 버튼 활성 · 누르면 호출 1회', async () => {
    const f = confirmedArea(() => OK(true));
    await open('tmod', f, { lock: '확정된 버전은 편집할 수 없습니다', lockKey: 'confirmed:3' });
    await waitFor(() => expect(btn()?.textContent).toBe('v4 작업 시작'));
    expect(btn()!.getAttribute('aria-disabled')).toBeNull();
    fireEvent.click(btn()!);
    await waitFor(() => expect(toastText()).toContain('v4 작업 버전을 시작했습니다'));
    expect(sentOf(f, 'POST', NEXT)).toHaveLength(1);
  });
  it('[BH-model-060][R-17] TPG6F10-R2-01 — 권한 회수 잠금(revoked) · 다른 탭 저장 잠금(stale-tab)은 흐리게 + 이유 · 눌러도 호출 0회', async () => {
    const cases = [
      { lock: '편집 권한이 바뀌었습니다 — 새로고침한 뒤 확인하세요', lockKey: 'revoked:' },
      { lock: '다른 탭에서 이 버전을 먼저 저장했습니다 — 새로고침한 뒤 신청하세요', lockKey: 'stale-tab:' },
    ];
    for (const host of cases) {
      const f = confirmedArea(() => OK(true));
      await open('tmod', f, host);
      await waitFor(() => expect(btn()?.textContent).toBe('v4 작업 시작'));
      expect(btn()!.getAttribute('aria-disabled'), host.lockKey).toBe('true');
      fireEvent.click(btn()!);
      await waitFor(() => expect(toastText()).toContain(host.lock));
      await settle();
      expect(sentOf(f, 'POST', NEXT), host.lockKey).toHaveLength(0);
      expect(loc()).toBe(`/model?area=${AREA}&snap=AP-2026-0012`);
      cleanup();
    }
  });
  it('[BH-model-062] TPG6F10-R1-03 — 409 stale(다른 탭에서 더 새 버전) → 안내 후 최신 버전(응답 ver)을 연다', async () => {
    const f = confirmedArea(() => {
      f.versions = [ver({ ver: 5, baseVer: 4 }), ver({ ver: 4, state: 'confirmed', baseVer: 3 }), ...f.versions];
      return err(409, 'CONFLICT_STATE', 'x', { reason: 'stale', ver: 5, state: 'edit' });
    });
    await open('tmod', f);
    await waitFor(() => expect(btn()?.textContent).toBe('v4 작업 시작'));
    fireEvent.click(btn()!);
    await waitFor(() => expect(toastText()).toContain('이미 v5 작업 버전이 시작돼 있습니다 — 그 버전을 엽니다'));
    await waitFor(() => expect(loc()).toBe(`/model?area=${AREA}`));
    await waitFor(() => expect(session()).toBe(sessionName(AREA, 5)));
    expect(sentOf(f, 'POST', NEXT)).toHaveLength(1);
  });
  it('[BH-model-060][R-17] 권한 — DA는 숨김 · 담당 밖 모델러는 흐리게 + 이유(누르면 같은 문구, 보내지 않음)', async () => {
    const f = confirmedArea(() => OK(true));
    await open('tda', f);
    await waitFor(() => expect($('#ver')).not.toBeNull());
    expect(btn()).toBeNull();
    cleanup();
    const g = confirmedArea(() => OK(true));
    renderConfirm(meOf('tmod', TODAY), g.responder, { path: `/model?area=${AREA}&snap=AP-2026-0012`, host: { systemCode: 'RQMS' } });
    await waitFor(() => expect(btn()?.textContent).toBe('v4 작업 시작'));
    expect(btn()!.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(btn()!);
    await waitFor(() => expect(toastText()).toContain('담당 시스템이 아니라 작업 버전을 시작할 수 없습니다'));
    expect(sentOf(g, 'POST', NEXT)).toHaveLength(0);
  });
});
