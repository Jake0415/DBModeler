// @vitest-environment jsdom
// 작성 상태(FB-3) 모델 화면 — 머리 배지 ‘v<n> · <작성 상태>’ · #work-done(표시 · 풀기) · 확인 창 · 저장 안 된 편집 · 편집 시작 확인 ·
// PUT …/work 실패 갈래(409 stale · 잠김 · 403) · 권한(숨김 · 흐리게 + 이유). 기준: 목업 model.html 44 · 324 ~ 344 (T-P2-G6F12c)
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { Area, WorkState } from '@neodb/api-client';
import * as Y from 'yjs';
import { liveItems } from '@neodb/model-doc';
import { renderApp } from './render';
import { area, fakeCatalog, sys } from './catalogServer';
import { meOf } from './fixtures';
import { emptySnapshot, installFlowFakes, resetFlowSize, sampleSnapshot, useMemoryPort } from './modelFixtures';
import type { MemoryPortOptions } from '../src/pages/model/collabPort';
import { WORK_FAIL, WORK_PENDING, WORK_STALE } from '../src/pages/model/workRules';
import { CATALOG_KEY } from '../src/pages/system/useCatalog';
import { applyIdentity } from '../src/session/sessionIdentity';

beforeAll(() => installFlowFakes());
let restores: Array<() => void> = [];
afterEach(() => {
  cleanup();
  resetFlowSize();
  restores.forEach((r) => r());
  restores = [];
  localStorage.clear();
});

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const toasts = () => [...document.querySelectorAll('#toasts .toast .tx')].map((t) => t.textContent);
const ERP = sys({ code: 'ERP', name: '통합ERP' });
const W = (st: WorkState['st'], rev: number, over: Partial<WorkState> = {}): WorkState => ({ ver: 3, st, rev, startAt: '2026-12-01T09:00:00.000Z', ...over });
const A = (over: Partial<Area> = {}, work: WorkState | null = null, state: Area['version']['state'] = 'edit') =>
  area({ id: 'a1', name: '인사관리', systemCode: 'ERP', version: { ver: 3, state, baseVer: 2, rev: 1, work }, ...over });

type Reply = { status: number; body: unknown };
async function open(a1: Area, o: { who?: string; port?: MemoryPortOptions; put?: (body: { st: string; expectRev: number }) => Reply | Promise<Reply>; area?: () => Area; areaReply?: () => Reply | Promise<Reply> } = {}) {
  const mp = useMemoryPort({ seed: sampleSnapshot(), ...o.port });
  restores.push(mp.restore);
  const f = fakeCatalog(meOf(o.who ?? 'tmod'), [ERP], [a1]);
  const puts: Array<{ st: string; expectRev: number }> = [];
  let areaReads = 0;
  const responder: typeof f.responder = async (url, init) => {
    const u = new URL(url, 'http://x');
    if (u.pathname === '/api/v1/areas/a1/versions/3/work' && init?.method === 'PUT') {
      const body = JSON.parse(String(init.body)) as { st: string; expectRev: number };
      puts.push(body);
      return o.put ? o.put(body) : { status: 200, body: W(body.st as WorkState['st'], body.expectRev + 1, body.st === 'done' ? { doneAt: '2026-12-09T01:00:00.000Z', by: 'tmod' } : {}) };
    }
    if (u.pathname === '/api/v1/areas/a1' && (!init?.method || init.method === 'GET')) {
      areaReads++;
      if (o.areaReply) return o.areaReply();
      if (o.area) return { status: 200, body: o.area() };
    }
    return f.responder(url, init);
  };
  const r = renderApp('/model?area=a1', responder);
  await waitFor(() => expect($('#world .react-flow__node') ?? $('#cv-start')).toBeTruthy());
  return { puts, control: mp.control, areaReads: () => areaReads, qc: r.queryClient, f };
}
/** arm() 뒤의 영역 GET 응답을 붙잡아 두었다가 open() 때 보낸다(늦게 도착하는 응답). 처음 화면을 여는 GET은 그대로 */
function gate() {
  let release: () => void = () => undefined;
  const p = new Promise<void>((r) => (release = r));
  let armed = false;
  return {
    arm: () => void (armed = true),
    wait: async (f: () => Reply): Promise<Reply> => (armed ? (await p, f()) : f()),
    open: async () => (release(), await p, await new Promise((r) => setTimeout(r, 0))),
  };
}
const btn = () => $<HTMLButtonElement>('#work-done');
const dlg = (name: string) => screen.queryByRole('dialog', { name });
const ver = () => $('#ver')!;

describe('머리 배지 #ver', () => {
  it('[BH-model-528][BH-model-534] 기록 없음 · 엔터티 0 = ‘v3 · 작업 전’(툴팁 확정본) · 엔터티가 있으면 ‘작업 중’', async () => {
    await open(A(), { port: { seed: emptySnapshot() } });
    await waitFor(() => expect(ver().textContent).toBe('v3 · 작업 전'));
    expect(ver().title).toBe('v2 확정본 기준');
    expect(ver().className).toContain('b-warning');
    cleanup();
    await open(A({}, W('doing', 1)));
    await waitFor(() => expect(ver().textContent).toBe('v3 · 작업 중'));
    expect(ver().title).toBe('v2 확정본 기준 · 작업 시작 2026-12-01');
  });
  it('[BH-model-528] 결재 중 · 확정이면 잠금 배지 · 버튼 없음', async () => {
    await open(A({}, W('done', 2), 'review'));
    await waitFor(() => expect(ver().textContent).toBe('v3 검토 중'));
    expect(btn()).toBeNull();
    cleanup();
    await open(A({}, null, 'confirmed'));
    await waitFor(() => expect(ver().textContent).toBe('v3 확정본'));
    expect(btn()).toBeNull();
  });
});

describe('#work-done', () => {
  it('[BH-model-530][BH-model-531] 작업 완료 표시 — 확인 창(엔터티 · 막는 항목 · 결재는 시작되지 않음) → PUT { done, expectRev 0 } → 배지 · 버튼 · 토스트', async () => {
    const { puts } = await open(A());
    await waitFor(() => expect(btn()!.textContent).toBe('작업 완료 표시'));
    expect(btn()!.title).toContain('확정 신청 전에 작업을 끝냈다고 표시합니다');
    fireEvent.click(btn()!);
    const d = dlg('작업 완료 표시')!;
    expect(d.textContent).toContain('엔터티');
    expect(d.textContent).toContain('준수율');
    expect(d.textContent).toContain('미준수');
    expect(d.textContent).toContain('확정 신청 때 막는 항목');
    expect(d.textContent).toContain('결재는 시작되지 않습니다 — [확정 신청]을 따로 하세요');
    // 취소 — 아무것도 안 함
    fireEvent.click(within(d).getByRole('button', { name: '취소' }));
    expect(dlg('작업 완료 표시')).toBeNull();
    expect(puts).toEqual([]);
    fireEvent.click(btn()!);
    fireEvent.click(within(dlg('작업 완료 표시')!).getByRole('button', { name: '작업 완료 표시' }));
    await waitFor(() => expect(ver().textContent).toBe('v3 · 작업 완료 · 결재 전'));
    expect(puts).toEqual([{ st: 'done', expectRev: 0 }]);
    expect(ver().className).toContain('b-violet');
    expect(ver().title).toContain('작업 완료 2026-12-09');
    expect(btn()!.textContent).toBe('작업 완료 풀기');
    expect(toasts()).toContain('v3 작업을 작업 완료로 표시했습니다 — 확정 신청은 따로 합니다');
  });
  it('[BH-model-533] 작업 완료 풀기 — 확인 없이 PUT { doing, expectRev = 지금 rev } → 작업 중 · [작업 완료 표시]', async () => {
    const { puts } = await open(A({}, W('done', 2, { doneAt: '2026-12-03T00:00:00.000Z' })));
    await waitFor(() => expect(btn()!.textContent).toBe('작업 완료 풀기'));
    expect(btn()!.title).toBe('작업 중으로 돌립니다');
    fireEvent.click(btn()!);
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(btn()!.textContent).toBe('작업 완료 표시'));
    expect(puts).toEqual([{ st: 'doing', expectRev: 2 }]);
    expect(ver().textContent).toBe('v3 · 작업 중');
    expect(toasts()).toContain('작업 중으로 돌렸습니다');
  });
  it('[BH-model-530] 서버에 저장되지 않은 편집 — 확인 창 없이 ‘저장된 뒤 작업 완료로 표시하세요’', async () => {
    const { puts, control } = await open(A());
    fireEvent.click($('#n-e-cust')!);
    control.failNextSave();
    fireEvent.keyDown($('#cv')!, { key: 'ArrowDown', shiftKey: true });
    await waitFor(() => expect($('#savest')!.textContent).toContain('저장 안 됨'));
    fireEvent.click(btn()!);
    expect(toasts()).toContain(WORK_PENDING);
    expect(dlg('작업 완료 표시')).toBeNull();
    expect(puts).toEqual([]);
  });
});

describe('편집 시작 — 작업 완료를 풀까요?', () => {
  it('[BH-model-532] 작업 완료 버전에서 편집 → 확인 · 취소 = 그대로(편집 막음) · [작업 중으로 돌리기] = PUT doing · ‘하려던 편집을 다시 하세요’', async () => {
    const { puts } = await open(A({}, W('done', 4, { doneAt: '2026-12-03T00:00:00.000Z' })));
    fireEvent.click($('#n-e-cust')!);
    fireEvent.keyDown($('#cv')!, { key: 'ArrowDown', shiftKey: true });
    let d = dlg('작업 완료를 풀까요?')!;
    expect(d.textContent).toContain('v3 작업은 작업 완료로 표시돼 있습니다(2026-12-03). 고치면 작업 완료를 풀고 작업 중으로 돌아갑니다.');
    fireEvent.click(within(d).getByRole('button', { name: '취소' }));
    expect(ver().textContent).toBe('v3 · 작업 완료 · 결재 전');
    expect(puts).toEqual([]);
    fireEvent.keyDown($('#cv')!, { key: 'ArrowDown', shiftKey: true });
    d = dlg('작업 완료를 풀까요?')!;
    fireEvent.click(within(d).getByRole('button', { name: '작업 중으로 돌리기' }));
    await waitFor(() => expect(ver().textContent).toBe('v3 · 작업 중'));
    expect(puts).toEqual([{ st: 'doing', expectRev: 4 }]);
    expect(toasts()).toContain('작업 중으로 돌렸습니다 — 하려던 편집을 다시 하세요');
    // 이제는 편집이 막히지 않는다
    fireEvent.keyDown($('#cv')!, { key: 'ArrowDown', shiftKey: true });
    expect(dlg('작업 완료를 풀까요?')).toBeNull();
  });
});

describe('PUT 실패 갈래', () => {
  it('[BH-model-530] 409 CONFLICT_STALE_REVISION — ‘다른 곳에서 작성 상태가 바뀌었습니다’ + detail.work로 화면 값', async () => {
    await open(A(), { put: () => ({ status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: 'x', detail: { work: W('done', 5) } } }) });
    fireEvent.click(btn()!);
    fireEvent.click(within(dlg('작업 완료 표시')!).getByRole('button', { name: '작업 완료 표시' }));
    await waitFor(() => expect(toasts()).toContain(WORK_STALE));
    expect(ver().textContent).toBe('v3 · 작업 완료 · 결재 전');
    expect(btn()!.textContent).toBe('작업 완료 풀기');
  });
  it('[BH-model-530] 409 LOCK_HELD — 실패 문구 + 영역(버전 상태)을 다시 읽어 잠금 배지', async () => {
    let locked = false;
    const s = await open(A(), {
      put: () => ((locked = true), { status: 409, body: { code: 'LOCK_HELD', message: 'x', detail: { reason: 'review', state: 'review' } } }),
      area: () => A({}, null, locked ? 'review' : 'edit'),
    });
    const n0 = s.areaReads();
    fireEvent.click(btn()!);
    fireEvent.click(within(dlg('작업 완료 표시')!).getByRole('button', { name: '작업 완료 표시' }));
    await waitFor(() => expect(toasts()).toContain(WORK_FAIL));
    await waitFor(() => expect(ver().textContent).toBe('v3 검토 중'));
    expect(s.areaReads()).toBeGreaterThan(n0);
    expect(btn()).toBeNull();
  });
  it('[BH-model-530][R-17] 403 — 실패 알림 · 화면 값 그대로', async () => {
    await open(A({}, W('done', 2)), { put: () => ({ status: 403, body: { code: 'FORBIDDEN_SCOPE', message: 'x' } }) });
    fireEvent.click(btn()!);
    await waitFor(() => expect(toasts()).toContain(WORK_FAIL));
    expect(btn()!.textContent).toBe('작업 완료 풀기');
  });
  const heldPut = (reply: Reply) => {
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    return { release, put: async () => (await held, reply) };
  };
  it('[F-733][D-056] 계정이 바뀐 뒤 앞 화면이 보낸 PUT의 늦은 실패(403 · 409 잠김)는 알림을 띄우지 않고 영역을 다시 읽지 않는다', async () => {
    for (const reply of [
      { status: 403, body: { code: 'FORBIDDEN_SCOPE', message: 'x' } },
      { status: 409, body: { code: 'LOCK_HELD', message: 'x', detail: { reason: 'review', state: 'review' } } },
    ]) {
      const h = heldPut(reply);
      const s = await open(A({}, W('done', 2)), { put: h.put });
      await waitFor(() => expect(btn()!.textContent).toBe('작업 완료 풀기'));
      fireEvent.click(btn()!);
      await waitFor(() => expect(s.puts).toHaveLength(1));
      s.f.me = meOf('tmodin');
      act(() => {
        applyIdentity(s.qc, meOf('tmodin'));
      });
      await waitFor(() => expect($('#world .react-flow__node') ?? $('#cv-start')).toBeTruthy());
      const n0 = s.areaReads();
      await act(async () => {
        h.release();
        await new Promise((r) => setTimeout(r, 100));
      });
      expect(toasts()).not.toContain(WORK_FAIL);
      expect(s.areaReads()).toBe(n0);
      cleanup();
      restores.forEach((r) => r());
      restores = [];
    }
  });
  it('[F-733][D-056] 계정이 바뀐 뒤 늦게 온 PUT 성공도 알림(작업 중으로 돌렸습니다)을 띄우지 않는다', async () => {
    const h = heldPut({ status: 200, body: W('doing', 3) });
    const s = await open(A({}, W('done', 2)), { put: h.put });
    await waitFor(() => expect(btn()!.textContent).toBe('작업 완료 풀기'));
    fireEvent.click(btn()!);
    await waitFor(() => expect(s.puts).toHaveLength(1));
    s.f.me = meOf('tmodin');
    act(() => {
      applyIdentity(s.qc, meOf('tmodin'));
    });
    await act(async () => {
      h.release();
      await new Promise((r) => setTimeout(r, 100));
    });
    expect(toasts()).not.toContain('작업 중으로 돌렸습니다');
  });
  it('[F-733 ②][BH-model-533] 요청 진행 중 [작업 완료 풀기]를 여러 번 눌러도 PUT 1회', async () => {
    const h = heldPut({ status: 200, body: W('doing', 3) });
    const s = await open(A({}, W('done', 2)), { put: h.put });
    await waitFor(() => expect(btn()!.textContent).toBe('작업 완료 풀기'));
    fireEvent.click(btn()!);
    fireEvent.click(btn()!);
    await waitFor(() => expect(s.puts).toHaveLength(1));
    fireEvent.click(btn()!);
    await act(async () => {
      h.release();
      await new Promise((r) => setTimeout(r, 50));
    });
    await waitFor(() => expect(btn()!.textContent).toBe('작업 완료 표시'));
    expect(s.puts).toEqual([{ st: 'doing', expectRev: 2 }]);
    expect(toasts().filter((t) => t === '작업 중으로 돌렸습니다')).toHaveLength(1);
  });
});

describe('권한(R-17)', () => {
  it('[BH-model-530][R-17] model.edit 없음(tda · tview) = 숨김 · 배지는 보임', async () => {
    for (const who of ['tda', 'tview']) {
      await open(A(), { who });
      await waitFor(() => expect(ver().textContent).toBe('v3 · 작업 중'));
      expect(btn(), who).toBeNull();
      cleanup();
      restores.forEach((r) => r());
      restores = [];
    }
  });
  it('[BH-model-530][R-17] 사용 중지(보관)한 영역 = 흐리게 + 이유 · 누르면 이유만', async () => {
    const { puts } = await open(A({ off: true }));
    await waitFor(() => expect(btn()).not.toBeNull());
    expect(btn()!.getAttribute('aria-disabled')).toBe('true');
    expect(btn()!.className).toContain('disabled');
    const why = $('#work-done-why')!.textContent!;
    expect(why).toBe('사용 중지한 업무 영역이라 편집할 수 없습니다');
    act(() => void fireEvent.click(btn()!));
    expect(toasts()).toContain(why);
    expect(dlg('작업 완료 표시')).toBeNull();
    expect(puts).toEqual([]);
  });
});

describe('수정 1(T-P2-G6F12c 리뷰)', () => {
  it('[BH-model-530] TPG6F12C-01 확인 창을 연 뒤 엔터티 수가 같은 편집(이름)이 저장되면 [확인]해도 PUT 0회 · 다시 확인 안내', async () => {
    const { puts, control } = await open(A());
    await waitFor(() => expect(btn()!.textContent).toBe('작업 완료 표시'));
    fireEvent.click(btn()!);
    const d = dlg('작업 완료 표시')!;
    act(() => control.remote((doc) => (doc.getMap('entities').get('e-cust') as Y.Map<unknown>).set('name', '고객(수정)')));
    fireEvent.click(within(d).getByRole('button', { name: '작업 완료 표시' }));
    await waitFor(() => expect(toasts()).toContain('확인 창을 연 뒤 모델이나 작성 상태가 바뀌었습니다 — 최신 요약으로 다시 표시하세요'));
    expect(puts).toEqual([]);
    expect(ver().textContent).toBe('v3 · 작업 중');
  });
  it('[BH-model-532] TPG6F12C-02 다른 탭에서 완료로 바뀜 → 포커스 복귀 · 영역을 다시 읽어 맞춘 뒤 첫 편집 = 편집 시작 확인', async () => {
    let srv: WorkState | null = W('doing', 1);
    const s = await open(A({}, W('doing', 1)), { area: () => A({}, srv) });
    await waitFor(() => expect(ver().textContent).toBe('v3 · 작업 중'));
    srv = W('done', 2, { doneAt: '2026-12-08T00:00:00.000Z' });
    const n0 = s.areaReads();
    act(() => void window.dispatchEvent(new Event('focus')));
    await waitFor(() => expect(ver().textContent).toBe('v3 · 작업 완료 · 결재 전'));
    fireEvent.click($('#n-e-cust')!);
    fireEvent.keyDown($('#cv')!, { key: 'ArrowDown', shiftKey: true });
    await waitFor(() => expect(dlg('작업 완료를 풀까요?')).not.toBeNull());
    expect(s.areaReads()).toBeGreaterThan(n0);
    expect(dlg('작업 완료를 풀까요?')!.textContent).toContain('작업 완료로 표시돼 있습니다(2026-12-08)');
    expect(s.puts).toEqual([]);
  });
  it('[BH-model-532] TPG6F12C-02 보이게 될 때도 다시 읽고, 서버가 그대로 작업 중이면 확인 한 번 뒤 편집은 막히지 않음', async () => {
    const s = await open(A({}, W('doing', 1)), { area: () => A({}, W('doing', 1)) });
    await waitFor(() => expect(ver().textContent).toBe('v3 · 작업 중'));
    const n0 = s.areaReads();
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    await waitFor(() => expect(s.areaReads()).toBeGreaterThan(n0));
    const n1 = s.areaReads();
    fireEvent.click($('#n-e-cust')!);
    fireEvent.keyDown($('#cv')!, { key: 'ArrowDown', shiftKey: true });
    fireEvent.keyDown($('#cv')!, { key: 'ArrowDown', shiftKey: true });
    await waitFor(() => expect(s.control.saves).toBeGreaterThan(0));
    expect(dlg('작업 완료를 풀까요?')).toBeNull();
    expect(s.areaReads()).toBe(n1);
  });
  it('[BH-model-532] TPG6F12C-02 확인 중에 한 편집은 막지도 보류하지도 않고 바로 적용(D-078) · 확인은 한 번만', async () => {
    const g = gate();
    const s = await open(A({}, W('doing', 1)), { areaReply: () => g.wait(() => ({ status: 200, body: A({}, W('doing', 1)) })) });
    await waitFor(() => expect(ver().textContent).toBe('v3 · 작업 중'));
    const n0 = s.areaReads();
    g.arm();
    fireEvent.click($('#n-e-cust')!);
    act(() => void window.dispatchEvent(new Event('focus')));
    act(() => void window.dispatchEvent(new Event('focus')));
    fireEvent.keyDown($('#cv')!, { key: 'ArrowDown', shiftKey: true });
    fireEvent.keyDown($('#cv')!, { key: 'ArrowDown', shiftKey: true });
    await waitFor(() => expect(s.control.saves).toBeGreaterThan(0));
    await act(async () => g.open());
    expect(s.areaReads()).toBe(n0 + 1);
    expect(dlg('작업 완료를 풀까요?')).toBeNull();
    expect(toasts().some((t) => t?.includes('다시 하세요'))).toBe(false);
    expect(s.puts).toEqual([]);
  });
  it('[BH-model-530] TPG6F12C-03 세션 잠금(stale-tab · revoked · next · area-gone) 뒤 #work-done 없음', async () => {
    for (const reason of ['stale-tab', 'revoked', 'next', 'area-gone'] as const) {
      const { control } = await open(A());
      await waitFor(() => expect(btn()).not.toBeNull());
      act(() => control.lock(reason));
      await waitFor(() => expect(btn(), reason).toBeNull());
      cleanup();
      restores.forEach((r) => r());
      restores = [];
    }
  });
});

describe('수정 2(T-P2-G6F12c 재리뷰 1)', () => {
  const nameOf = (c: { session: { doc: Y.Doc } | null }) => liveItems(c.session!.doc).entities.find((e) => e.id === 'e-cust')!.name;
  const STALE_ASK = '확인 창을 연 뒤 모델이나 작성 상태가 바뀌었습니다 — 최신 요약으로 다시 표시하세요';
  it('[BH-model-530] TPG6F12C-R1-01 확인 창을 연 뒤 삭제만 있는 공동 편집(속성 삭제) → [확인]해도 PUT 0회 · 다시 확인 안내', async () => {
    const { puts, control } = await open(A());
    await waitFor(() => expect(btn()!.textContent).toBe('작업 완료 표시'));
    fireEvent.click(btn()!);
    const d = dlg('작업 완료 표시')!;
    act(() => control.remote((doc) => ((doc.getMap('entities').get('e-cust') as Y.Map<unknown>).get('attrs') as Y.Map<unknown>).delete('a-amt')));
    fireEvent.click(within(d).getByRole('button', { name: '작업 완료 표시' }));
    await waitFor(() => expect(toasts()).toContain(STALE_ASK));
    expect(puts).toEqual([]);
    expect(ver().textContent).toBe('v3 · 작업 중');
  });
  it('[BH-model-530] TPG6F12C-R1-02 포커스 GET(rev 2)이 늦게 오고 그 사이 PUT 결과(rev 3)가 반영되면 배지 · 버튼은 PUT 결과 그대로', async () => {
    const g = gate();
    let srv = W('doing', 1);
    const s = await open(A({}, W('doing', 1)), {
      areaReply: () => g.wait(() => ({ status: 200, body: A({}, srv) })),
      put: () => ({ status: 200, body: W('done', 3, { doneAt: '2026-12-09T01:00:00.000Z', by: 'tmod' }) }),
    });
    await waitFor(() => expect(ver().textContent).toBe('v3 · 작업 중'));
    g.arm();
    srv = W('doing', 2);
    act(() => void window.dispatchEvent(new Event('focus')));
    fireEvent.click(btn()!);
    fireEvent.click(within(dlg('작업 완료 표시')!).getByRole('button', { name: '작업 완료 표시' }));
    await waitFor(() => expect(ver().textContent).toBe('v3 · 작업 완료 · 결재 전'));
    await act(async () => g.open());
    await act(async () => new Promise((r) => setTimeout(r, 20)));
    expect(ver().textContent).toBe('v3 · 작업 완료 · 결재 전');
    expect(btn()!.textContent).toBe('작업 완료 풀기');
    expect(s.puts).toEqual([{ st: 'done', expectRev: 1 }]);
  });
  async function renameDuringCheck(server: WorkState) {
    const g = gate();
    let srv = W('doing', 1);
    const s = await open(A({}, W('doing', 1)), { areaReply: () => g.wait(() => ({ status: 200, body: A({}, srv) })) });
    await waitFor(() => expect(ver().textContent).toBe('v3 · 작업 중'));
    fireEvent.click($('#n-e-cust')!);
    fireEvent.keyDown($('#cv')!, { key: 'F2' });
    const inp = screen.getByRole('combobox', { name: '엔터티 이름' }) as HTMLInputElement;
    fireEvent.change(inp, { target: { value: '회원' } });
    g.arm();
    srv = server;
    act(() => void window.dispatchEvent(new Event('focus')));
    fireEvent.keyDown(inp, { key: 'Enter' });
    // 확인 중이어도 막지 않는다 — 화면이 아는 작성 상태(작업 중)로 판정해 바로 저장(D-078)
    expect(nameOf(s.control)).toBe('회원');
    expect(dlg('작업 완료를 풀까요?')).toBeNull();
    await act(async () => g.open());
    return s;
  }
  it('[BH-model-532] TPG6F12C-R1-03 확인 중 Enter로 확정한 이름 — 바로 저장 · 서버가 작업 중이면 안내 없음', async () => {
    const s = await renameDuringCheck(W('doing', 1));
    await act(async () => new Promise((r) => setTimeout(r, 20)));
    expect(nameOf(s.control)).toBe('회원');
    expect(dlg('작업 완료를 풀까요?')).toBeNull();
    expect(toasts().some((t) => t?.includes('다시 하세요'))).toBe(false);
    expect(s.puts).toEqual([]);
  });
  it('[BH-model-532] TPG6F12C-R1-03 확인 중 확정한 이름은 그대로 저장 · 응답이 작업 완료면 화면을 맞추고 그 뒤 편집에 편집 시작 확인', async () => {
    const s = await renameDuringCheck(W('done', 2, { doneAt: '2026-12-08T00:00:00.000Z' }));
    await waitFor(() => expect(ver().textContent).toBe('v3 · 작업 완료 · 결재 전'));
    expect(nameOf(s.control)).toBe('회원');
    expect(dlg('작업 완료를 풀까요?')).toBeNull();
    fireEvent.keyDown($('#cv')!, { key: 'ArrowDown', shiftKey: true });
    await waitFor(() => expect(dlg('작업 완료를 풀까요?')).not.toBeNull());
    expect(s.puts).toEqual([]);
  });
  it('[BH-model-532] TPG6F12C-R2-01 작업 완료로 알던 화면 — 확인 중 F2는 기다리지 않고 바로 편집 시작 확인(목업 workAsk) · [취소] = 편집 없음', async () => {
    const g = gate();
    let srv = W('done', 2, { doneAt: '2026-12-08T00:00:00.000Z' });
    const s = await open(A({}, srv), { areaReply: () => g.wait(() => ({ status: 200, body: A({}, srv) })) });
    await waitFor(() => expect(ver().textContent).toBe('v3 · 작업 완료 · 결재 전'));
    g.arm();
    srv = W('doing', 3);
    act(() => void window.dispatchEvent(new Event('focus')));
    fireEvent.click($('#n-e-cust')!);
    fireEvent.keyDown($('#cv')!, { key: 'F2' });
    const d = await waitFor(() => dlg('작업 완료를 풀까요?')!);
    expect(screen.queryByRole('combobox', { name: '엔터티 이름' })).toBeNull();
    fireEvent.click(within(d).getByRole('button', { name: '취소' }));
    await act(async () => g.open());
    await waitFor(() => expect(ver().textContent).toBe('v3 · 작업 중'));
    expect(nameOf(s.control)).toBe('고객');
    expect(dlg('작업 완료를 풀까요?')).toBeNull();
    expect(s.puts).toEqual([]);
  });
  it('[BH-model-532] TPG6F12C-R1-04 포커스 재확인 GET이 네트워크 오류 · 403이면 편집 화면 그대로 · 다음 편집 저장', async () => {
    const fails: Array<() => Reply> = [
      () => {
        throw new TypeError('Failed to fetch');
      },
      () => ({ status: 403, body: { code: 'FORBIDDEN_SCOPE', message: '권한이 없습니다', detail: { perm: 'model.view' } } }),
    ];
    for (const fail of fails) {
      let armed = false;
      const s = await open(A({}, W('doing', 1)), { areaReply: () => (armed ? fail() : { status: 200, body: A({}, W('doing', 1)) }) });
      await waitFor(() => expect(ver().textContent).toBe('v3 · 작업 중'));
      armed = true;
      const n0 = s.areaReads();
      act(() => void window.dispatchEvent(new Event('focus')));
      await waitFor(() => expect(s.areaReads()).toBeGreaterThan(n0));
      await act(async () => new Promise((r) => setTimeout(r, 20)));
      expect($('#cv')).not.toBeNull();
      expect(ver().textContent).toBe('v3 · 작업 중');
      fireEvent.click($('#n-e-cust')!);
      fireEvent.keyDown($('#cv')!, { key: 'ArrowDown', shiftKey: true });
      await waitFor(() => expect(s.control.saves).toBeGreaterThan(0));
      cleanup();
      restores.forEach((r) => r());
      restores = [];
    }
  });
});

describe('수정 3(T-P2-G6F12c 재리뷰 2 · D-078)', () => {
  const KEY = [...CATALOG_KEY, 'area', 'a1'];
  const DONE3 = W('done', 3, { doneAt: '2026-12-09T02:00:00.000Z', by: 'tmod' });
  const tick = () => act(async () => new Promise((r) => setTimeout(r, 20)));
  /** 포커스 뒤 첫 영역 GET만 붙잡아 두었다가 release() 때 late를 보낸다 — 그 뒤 GET(페이지 조회)은 바로 fresh */
  async function lateFocusGet(late: Area, fresh: Area) {
    let release: () => void = () => undefined;
    const held = new Promise<void>((r) => (release = r));
    let armed = false;
    let n = 0;
    const s = await open(A({}, W('doing', 1)), {
      areaReply: async () => {
        if (!armed) return { status: 200, body: A({}, W('doing', 1)) };
        n++;
        if (n === 1) return (await held, { status: 200, body: late });
        return { status: 200, body: fresh };
      },
    });
    await waitFor(() => expect(ver().textContent).toBe('v3 · 작업 중'));
    armed = true;
    act(() => void window.dispatchEvent(new Event('focus')));
    await waitFor(() => expect(n).toBe(1));
    await act(async () => s.qc.invalidateQueries({ queryKey: KEY }));
    return { s, release: async () => (release(), await tick()) };
  }
  it('[BH-model-532] TPG6F12C-R2-04 늦은 포커스 GET(rev 2)이 그 사이 페이지 조회가 캐시에 넣은 더 새 작성 상태(rev 3)를 캐시 · 화면 모두 덮지 않음', async () => {
    const { s, release } = await lateFocusGet(A({}, W('doing', 2)), A({}, DONE3));
    await waitFor(() => expect(ver().textContent).toBe('v3 · 작업 완료 · 결재 전'));
    await release();
    expect(s.qc.getQueryData<Area>(KEY)!.version.work!.rev).toBe(3);
    expect(ver().textContent).toBe('v3 · 작업 완료 · 결재 전');
    expect(btn()!.textContent).toBe('작업 완료 풀기');
  });
  it('[BH-model-532] TPG6F12C-R2-04 늦은 포커스 GET(v3)이 그 사이 페이지 조회가 캐시에 넣은 다른 버전(v4)을 덮지 않음', async () => {
    const v4 = A({ version: { ver: 4, state: 'edit', baseVer: 3, rev: 1, work: W('doing', 1, { ver: 4 }) } });
    const { s, release } = await lateFocusGet(A({}, W('doing', 2)), v4);
    await waitFor(() => expect(s.qc.getQueryData<Area>(KEY)!.version.ver).toBe(4));
    await release();
    expect(s.qc.getQueryData<Area>(KEY)!.version.ver).toBe(4);
    await waitFor(() => expect(ver().textContent).toBe('v4 · 작업 중'));
  });
  it('[BH-model-530] TPG6F12C-R2-05 늦게 온 PUT 성공 응답(rev 2 · 작업 완료)이 그 사이 포커스 GET이 맞춘 더 새 작성 상태(rev 3 · 작업 중)를 되돌리지 않음', async () => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((r) => (release = r));
    let srv = W('doing', 1);
    const s = await open(A({}, W('doing', 1)), {
      area: () => A({}, srv),
      put: async () => (await held, { status: 200, body: W('done', 2, { doneAt: '2026-12-09T01:00:00.000Z', by: 'tmod' }) }),
    });
    await waitFor(() => expect(ver().textContent).toBe('v3 · 작업 중'));
    fireEvent.click(btn()!);
    fireEvent.click(within(dlg('작업 완료 표시')!).getByRole('button', { name: '작업 완료 표시' }));
    await waitFor(() => expect(s.puts).toHaveLength(1));
    srv = W('doing', 3);
    const n0 = s.areaReads();
    act(() => void window.dispatchEvent(new Event('focus')));
    await waitFor(() => expect(s.areaReads()).toBeGreaterThan(n0));
    await tick();
    release();
    await tick();
    expect(ver().textContent).toBe('v3 · 작업 중');
    expect(btn()!.textContent).toBe('작업 완료 표시');
  });
});

describe('수정 4(T-P2-G6F12c 재리뷰 3)', () => {
  it('[BH-model-530] TPG6F12C-R3-01 PUT 뒤 화면이 그대로면 409 detail.work = null(기록 없음)도 그대로 반영 — 배지 · 버튼 · 재시도 expectRev 0', async () => {
    const { puts } = await open(A({}, W('done', 2, { doneAt: '2026-12-03T00:00:00.000Z' })), {
      put: (b) =>
        b.expectRev === 2
          ? { status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: 'x', detail: { work: null } } }
          : { status: 200, body: W(b.st as WorkState['st'], 1) },
    });
    await waitFor(() => expect(btn()!.textContent).toBe('작업 완료 풀기'));
    fireEvent.click(btn()!);
    await waitFor(() => expect(toasts()).toContain(WORK_STALE));
    expect(ver().textContent).toBe('v3 · 작업 중');
    expect(ver().title).toBe('v2 확정본 기준');
    expect(btn()!.textContent).toBe('작업 완료 표시');
    fireEvent.click(btn()!);
    fireEvent.click(within(dlg('작업 완료 표시')!).getByRole('button', { name: '작업 완료 표시' }));
    await waitFor(() => expect(puts).toHaveLength(2));
    expect(puts).toEqual([
      { st: 'doing', expectRev: 2 },
      { st: 'done', expectRev: 0 },
    ]);
  });
});

describe('수정 5(T-P2-G6F12c 재리뷰 4)', () => {
  const tick = () => act(async () => new Promise((r) => setTimeout(r, 20)));
  it('[BH-model-530] TPG6F12C-R4-01 PUT 대기 중 포커스 GET이 같은 작성 상태(done rev 2)를 돌려줘도 화면은 그대로 — 이어 온 409 detail.work = null을 그대로 반영 · 재시도 expectRev 0', async () => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((r) => (release = r));
    const done2 = () => W('done', 2, { doneAt: '2026-12-03T00:00:00.000Z' });
    const s = await open(A({}, done2()), {
      area: () => A({}, done2()),
      put: async (b) =>
        b.expectRev === 2
          ? (await held, { status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: 'x', detail: { work: null } } })
          : { status: 200, body: W(b.st as WorkState['st'], 1) },
    });
    await waitFor(() => expect(btn()!.textContent).toBe('작업 완료 풀기'));
    fireEvent.click(btn()!);
    await waitFor(() => expect(s.puts).toHaveLength(1));
    const n0 = s.areaReads();
    act(() => void window.dispatchEvent(new Event('focus')));
    await waitFor(() => expect(s.areaReads()).toBeGreaterThan(n0));
    await tick();
    release();
    await waitFor(() => expect(toasts()).toContain(WORK_STALE));
    expect(ver().textContent).toBe('v3 · 작업 중');
    expect(btn()!.textContent).toBe('작업 완료 표시');
    fireEvent.click(btn()!);
    fireEvent.click(within(dlg('작업 완료 표시')!).getByRole('button', { name: '작업 완료 표시' }));
    await waitFor(() => expect(s.puts).toHaveLength(2));
    expect(s.puts).toEqual([
      { st: 'doing', expectRev: 2 },
      { st: 'done', expectRev: 0 },
    ]);
  });
});
