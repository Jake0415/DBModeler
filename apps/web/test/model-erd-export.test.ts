// @vitest-environment jsdom
// 모델 화면 ERD 이미지 내보내기(T-P3-033 — 목업 model.html 35 ~ 44 · 2657 ~ 2704줄): 메뉴 · 그림(SVG · PNG · PDF) · 감사 뒤 저장 · 막음 · 공식 산출물.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import type { Edge, Node } from '@xyflow/react';
import { renderApp, type Responder } from './render';
import { area, fakeCatalog, sys } from './catalogServer';
import { meOf } from './fixtures';
import { installFlowFakes, resetFlowSize, sampleSnapshot, useMemoryPort } from './modelFixtures';
import { pdfOf, pictureOf, rasterScale, svgBlob, svgOf, toBlob } from '../src/pages/model/export/erdImage';
import { meta, modelDoc, snapshot, ver } from './modelVersionsServer';
import { denyOf, erdNameOf } from '../src/pages/model/export/useErdExport';

beforeAll(() => installFlowFakes());
let restores: Array<() => void> = [];
let saved: Array<{ name: string; blob: Blob }> = [];
beforeEach(() => {
  saved = [];
  let last: Blob | null = null;
  URL.createObjectURL = vi.fn((b: Blob) => ((last = b), 'blob:x')) as unknown as typeof URL.createObjectURL;
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    if (this.download) saved.push({ name: this.download, blob: last! });
  });
});
afterEach(() => {
  cleanup();
  resetFlowSize();
  restores.forEach((r) => r());
  restores = [];
  localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const toasts = () => [...document.querySelectorAll('#toasts .toast .tx')].map((t) => t.textContent);
const read = (b: Blob) => b.text();
const A1_ID = '0e9b3c1a-1111-4222-8333-444455556666';
const A2_ID = '0e9b3c1a-1111-4222-8333-444455558888';
const EXP_ID = '0e9b3c1a-1111-4222-8333-444455557777';
const EVENTS = '/api/v1/audit/client-events';
type Over = (u: URL, init: RequestInit) => { status: number; body?: unknown } | Response | Promise<{ status: number; body?: unknown }> | undefined;

async function open(o: { who?: string; baseVer?: number | null; over?: Over; sysCode?: string; snap?: string; state?: 'edit' | 'review' } = {}) {
  const mp = useMemoryPort({ seed: sampleSnapshot() });
  restores.push(mp.restore);
  const a = area({ id: A1_ID, name: '인사 · 급여', systemCode: o.sysCode ?? 'ERP', version: { ver: 3, state: o.state ?? 'edit', baseVer: o.baseVer ?? null, rev: 1, work: null } });
  const f = fakeCatalog(meOf(o.who ?? 'tmod'), [sys({ code: 'ERP', name: '통합ERP' }), sys({ code: 'RQMS', name: '요구사항관리' })], [a, area({ id: A2_ID, name: '다른 영역', systemCode: 'ERP' })]);
  const sent: Array<{ method: string; path: string; body: unknown }> = [];
  const responder: Responder = async (url, init) => {
    const u = new URL(url, 'http://x');
    sent.push({ method: init.method ?? 'GET', path: u.pathname, body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined });
    const r = o.over?.(u, init);
    if (r) return r;
    if (u.pathname === EVENTS) return { status: 204 };
    return f.responder(url, init);
  };
  const { go } = renderApp(`/model?area=${A1_ID}${o.snap ? `&snap=${o.snap}` : ''}`, responder);
  await waitFor(() => expect($('#world .react-flow__node')).toBeTruthy());
  return { go, sent, events: () => sent.filter((s) => s.path === EVENTS) };
}
const menuOpen = () => $('#expmenu')!.classList.contains('open');
const openMenu = () => {
  fireEvent.click($('#b-export')!);
  expect(menuOpen()).toBe(true);
};
/** 풀어 줄 때까지 기다리는 응답 */
function gate<T>() {
  let open!: (v: T) => void;
  const wait = new Promise<T>((ok) => (open = ok));
  return { wait, open };
}
/** 늦은 응답의 뒷일이 다 돌 때까지 — ‘일어나지 않음’ 단언 전에 */
const settle = () => act(() => new Promise<void>((ok) => setTimeout(ok, 80)));
/** 다른 업무 영역으로 바꾼다 — 앞 편집기가 내려간 뒤까지 */
async function leaveTo(t: Awaited<ReturnType<typeof open>>, to: string) {
  t.go(to);
  await waitFor(() => expect(screen.getByTestId('location').textContent).toBe(to));
  await settle();
}
const press = (box: string, name: string) => fireEvent.click([...document.querySelectorAll<HTMLButtonElement>(`${box} button`)].find((b) => b.textContent === name)!);
const on = (box: string) => [...document.querySelectorAll(`${box} button.on`)].map((b) => b.textContent);

describe('내보내기 메뉴', () => {
  it('[BH-model-042] ⋯ ‘이미지로 내보내기’ → ⋯ 메뉴가 닫히고 내보내기 메뉴가 열림', async () => {
    await open();
    const more = screen.getByRole('button', { name: '더 보기' });
    fireEvent.click(more);
    const mi = $('#mi-export')!;
    expect(mi.textContent).toBe('이미지로 내보내기');
    fireEvent.mouseDown(mi);
    fireEvent.click(mi);
    expect(more.getAttribute('aria-expanded')).toBe('false');
    expect(menuOpen()).toBe(true);
    expect($('#b-export')!.getAttribute('aria-expanded')).toBe('true');
  });
  it('[BH-model-046] [내보내기 ▾] — 열고 닫힘 · 밖 누름 · Esc · [취소]면 닫힘 · 안을 누르면 그대로', async () => {
    await open();
    openMenu();
    fireEvent.click($('#b-export')!);
    expect(menuOpen()).toBe(false);
    openMenu();
    fireEvent.mouseDown($('#ex-scope')!);
    expect(menuOpen()).toBe(true);
    fireEvent.mouseDown($('#cv')!);
    expect(menuOpen()).toBe(false);
    openMenu();
    fireEvent.keyDown($('#cv')!, { key: 'Escape' });
    expect(menuOpen()).toBe(false);
    openMenu();
    fireEvent.click($('#ex-cancel')!);
    expect(menuOpen()).toBe(false);
  });
  it('[BH-model-047] 범위 · 형식 — 처음은 보이는 영역 · PNG, 누른 것 하나만 켜짐', async () => {
    await open();
    openMenu();
    expect([on('#ex-scope'), on('#ex-fmt')]).toEqual([['보이는 영역'], ['PNG']]);
    press('#ex-scope', '전체');
    press('#ex-fmt', 'SVG');
    expect([on('#ex-scope'), on('#ex-fmt')]).toEqual([['전체'], ['SVG']]);
    press('#ex-fmt', 'PDF');
    expect(on('#ex-fmt')).toEqual(['PDF']);
  });
  it('[BH-model-049] 확정본이 없는 영역 — ‘공식 산출물’ 비활성 + 설명', async () => {
    await open({ baseVer: null });
    openMenu();
    expect($<HTMLInputElement>('#ex-official')!.disabled).toBe(true);
    expect($('#ex-official-t')!.textContent).toBe('이 업무 영역에는 아직 확정본이 없어 공식 산출물을 만들 수 없습니다');
  });
  it('확정본이 있으면 — ‘공식 산출물’을 켜면 범위가 전체 · 표제란 미리보기, 끄면 숨김', async () => {
    await open({
      baseVer: 2,
      over: (u) => {
        if (u.pathname.endsWith('/versions')) return { status: 200, body: { latestConfirmed: 2, items: [{ ver: 3, state: 'edit', baseVer: 2, rev: 1, docId: null, freeze: null, snapshot: null }, { ver: 2, state: 'confirmed', baseVer: 1, rev: 1, docId: 'REQ-1', docVisible: true, freeze: null, snapshot: null }] } };
        if (u.pathname === '/api/v1/approvals/REQ-1') return { status: 200, body: { id: 'REQ-1', history: [{ act: 'submit', at: '2026-11-01T01:00:00Z', step: 'da', who: 'tmod' }, { act: 'approve', at: '2026-11-02T03:00:00Z', step: 'da', who: 'tda', whoName: '김디에이' }, { act: 'approve', at: '2026-11-03T03:00:00Z', step: 'final', who: 'town', whoName: '박기관' }] } };
        return undefined;
      },
    });
    openMenu();
    expect($('#ex-official-t')!.textContent).toBe('확정본(v2) 배치 기준 · 표제란에 버전·확정일·승인자');
    expect($('#ex-title')).toBeNull();
    fireEvent.click($('#ex-official')!);
    expect(on('#ex-scope')).toEqual(['전체']);
    // 공식 산출물은 전체로만 — ‘보이는 영역’은 이유와 함께 흐리게
    press('#ex-scope', '보이는 영역');
    expect(on('#ex-scope')).toEqual(['전체']);
    expect($('#ex-title-1')!.textContent).toBe('통합ERP › 인사 · 급여 · 논리 ERD');
    await waitFor(() => expect($('#ex-title-2')!.textContent).toBe('v2 · 확정 2026-11-03 · 승인 김디에이, 박기관 · REQ-1'));
    fireEvent.click($('#ex-official')!);
    expect($('#ex-title')).toBeNull();
  });
});

describe('화면 그림 내보내기', () => {
  it('[BH-model-050] 전체 · SVG — 감사(model.erd_export)가 먼저, 성공하면 저장 + 토스트', async () => {
    let savedAtAudit = -1;
    const t = await open({ over: (u) => (u.pathname === EVENTS ? ((savedAtAudit = saved.length), { status: 204 }) : undefined) });
    openMenu();
    press('#ex-scope', '전체');
    press('#ex-fmt', 'SVG');
    fireEvent.click($('#ex-go')!);
    expect(menuOpen()).toBe(false);
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(savedAtAudit).toBe(0);
    expect(t.events()).toEqual([{ method: 'POST', path: EVENTS, body: { event: 'model.erd_export', areaId: A1_ID, ver: 3, scope: 'area', format: 'svg', mode: 'logical' } }]);
    expect(saved[0]!.name).toBe('통합ERP_인사_급여_논리_ERD.svg');
    expect(saved[0]!.blob.type).toBe('image/svg+xml');
    const svg = new DOMParser().parseFromString(await read(saved[0]!.blob), 'image/svg+xml');
    expect(svg.querySelector('parsererror')).toBeNull();
    for (const e of sampleSnapshot().entities) expect([...svg.querySelectorAll('text')].map((x) => x.textContent), e.name).toContain(e.name);
    expect(toasts()).toContain('전체 · SVG로 내보냈습니다 — 통합ERP_인사_급여_논리_ERD.svg');
  });
  it('[BH-model-050] 감사에 남기지 못하면 저장하지 않고 안내', async () => {
    await open({ over: (u) => (u.pathname === EVENTS ? { status: 500, body: { code: 'SERVER_AUDIT_FAILED', message: 'x' } } : undefined) });
    openMenu();
    press('#ex-fmt', 'SVG');
    fireEvent.click($('#ex-go')!);
    await waitFor(() => expect(toasts().some((x) => x!.startsWith('ERD를 내보내지 않았습니다'))).toBe(true));
    expect(saved).toEqual([]);
  });
  it('그림을 만들지 못하면 감사도 저장도 하지 않는다', async () => {
    vi.stubGlobal('Image', class { onerror: (() => void) | null = null; set src(_: string) { setTimeout(() => this.onerror?.()); } });
    const t = await open();
    openMenu();
    fireEvent.click($('#ex-go')!);
    await waitFor(() => expect(toasts()).toContain('ERD 그림을 만들지 못해 내보내지 않았습니다 — 범위를 줄이거나 SVG로 다시 해 보세요'));
    expect([t.events(), saved]).toEqual([[], []]);
  });
  it('[BH-model-051] 서버 403 FORBIDDEN_SCOPE도 같은 안내 · 저장하지 않음', async () => {
    await open({ over: (u) => (u.pathname === EVENTS ? { status: 403, body: { code: 'FORBIDDEN_SCOPE', message: '서버' } } : undefined) });
    openMenu();
    press('#ex-fmt', 'SVG');
    fireEvent.click($('#ex-go')!);
    await waitFor(() => expect(toasts()).toContain('담당 시스템의 ERD만 내보낼 수 있습니다'));
    expect(saved).toEqual([]);
  });
  it('[BH-model-051] 담당 시스템이 아닌 모델러 — 요청 없이 막음', async () => {
    const t = await open({ who: 'tmodin', sysCode: 'RQMS' });
    openMenu();
    fireEvent.click($('#ex-go')!);
    expect(menuOpen()).toBe(false);
    await waitFor(() => expect(toasts()).toEqual(['담당 시스템의 ERD만 내보낼 수 있습니다']));
    expect([t.events(), saved]).toEqual([[], []]);
  });
  it('[BH-model-052] 내보내기 역할 없음(Admin만) — 요청 없이 막음', async () => {
    const t = await open({ who: 'tadm' });
    openMenu();
    fireEvent.click($('#ex-go')!);
    await waitFor(() => expect(toasts()).toEqual(['ERD 내보내기는 모델러 · DA · 기관 담당자 · 감리만 할 수 있습니다']));
    expect([t.events(), saved]).toEqual([[], []]);
  });
  it.each([['다른 영역', `/model?area=${A2_ID}`], ['다른 화면', '/']])('[TP3033-01] 감사 응답을 기다리는 동안 %s(으)로 떠나면 저장 · 토스트 없음', async (_n, to) => {
    const g = gate<{ status: number }>();
    const t = await open({ over: (u) => (u.pathname === EVENTS ? g.wait : undefined) });
    openMenu();
    press('#ex-fmt', 'SVG');
    fireEvent.click($('#ex-go')!);
    await waitFor(() => expect(t.events()).toHaveLength(1));
    await leaveTo(t, to);
    g.open({ status: 204 });
    await settle();
    expect(saved).toEqual([]);
    expect(toasts().filter((x) => x!.includes('내보냈습니다'))).toEqual([]);
  });
  it('[TP3033-01] 그림을 만드는 동안 영역을 바꾸면 감사도 저장도 하지 않는다', async () => {
    const g = gate<void>();
    let started = false;
    vi.stubGlobal('Image', class { onload: (() => void) | null = null; set src(_: string) { started = true; void g.wait.then(() => this.onload?.()); } });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => ({ fillRect() {}, drawImage() {} })) as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb: BlobCallback) => cb(new Blob(['x'], { type: 'image/png' })));
    const t = await open();
    openMenu();
    fireEvent.click($('#ex-go')!);
    await waitFor(() => expect(started).toBe(true));
    await leaveTo(t, `/model?area=${A2_ID}`);
    g.open();
    await settle();
    expect([t.events(), saved]).toEqual([[], []]);
  });
  describe('[TP3033-02] 감사 버전 = 캔버스가 그린 버전', () => {
    const go = async (t: Awaited<ReturnType<typeof open>>) => {
      openMenu();
      press('#ex-scope', '전체');
      press('#ex-fmt', 'SVG');
      fireEvent.click($('#ex-go')!);
      await waitFor(() => expect(saved).toHaveLength(1));
      return t.events().map((e) => (e.body as { ver: number }).ver);
    };
    const body = { ...sampleSnapshot() } as unknown as Record<string, unknown>;
    const serve = (cur: 'edit' | 'review'): Over => (u) => {
      const v2 = snapshot({ meta: meta({ ver: 2, areaId: A1_ID }), kind: 'confirmed', docId: 'REQ-2', body });
      if (u.pathname === `/api/v1/areas/${A1_ID}/versions`) return { status: 200, body: { latestConfirmed: 2, items: [ver({ ver: 3, state: cur }), ver({ ver: 2, state: 'confirmed', docId: 'REQ-2', snapshot: v2.meta })] } };
      if (u.pathname === `/api/v1/areas/${A1_ID}/versions/2/snapshot`) return { status: 200, body: v2 };
      if (u.pathname === '/api/v1/approvals/REQ-2') return { status: 200, body: modelDoc({ id: 'REQ-2', area: A1_ID, step: 'done' }) };
      return undefined;
    };
    it('?snap= v2 확정본 사본(작업본 v3) → ver 2', async () => {
      expect(await go(await open({ baseVer: 2, snap: 'REQ-2', over: serve('edit') }))).toEqual([2]);
    });
    it('결재 중 v3을 볼 수 없어 마지막 확정본 v2를 그림 → ver 2', async () => {
      expect(await go(await open({ baseVer: 2, state: 'review', over: serve('review') }))).toEqual([2]);
    });
    it('작업본 → ver 3', async () => {
      expect(await go(await open({ baseVer: 2, over: serve('edit') }))).toEqual([3]);
    });
    it('그린 모델이 없는 사본(열 수 없음) → 요청 · 저장 없이 안내', async () => {
      const mp = useMemoryPort();
      restores.push(mp.restore);
      const f = fakeCatalog(meOf('tmod'), [sys({ code: 'ERP', name: '통합ERP' })], [area({ id: A1_ID, name: '인사', version: { ver: 3, state: 'edit', baseVer: 2, rev: 1, work: null } })]);
      const events: string[] = [];
      renderApp(`/model?area=${A1_ID}&snap=NONE`, (url, init) => {
        const u = new URL(url, 'http://x');
        if (u.pathname === EVENTS) events.push(url);
        return (serve('edit')(u, init) as { status: number } | undefined) ?? (u.pathname.startsWith('/api/v1/approvals/') ? { status: 404, body: { code: 'NOT_FOUND', message: 'x' } } : f.responder(url, init));
      });
      await waitFor(() => expect(document.body.textContent).toContain('작업본을 대신 보여 주지 않습니다'));
      openMenu();
      press('#ex-fmt', 'SVG');
      fireEvent.click($('#ex-go')!);
      await waitFor(() => expect(toasts()).toContain('ERD를 내보내지 않았습니다 — 화면에 그려진 모델이 없습니다'));
      expect([events, saved]).toEqual([[], []]);
    });
  });
  it('세션이 끝났으면(401) 로그인으로', async () => {
    await open({ over: (u) => (u.pathname === EVENTS ? { status: 401, body: { code: 'SESSION_EXPIRED', message: 'x' } } : undefined) });
    openMenu();
    press('#ex-fmt', 'SVG');
    fireEvent.click($('#ex-go')!);
    await waitFor(() => expect(screen.getByTestId('location').textContent).toMatch(/^\/login\?.*expired=1/));
    expect(saved).toEqual([]);
  });
});

describe('공식 산출물', () => {
  const exp = (status: string) => ({ id: EXP_ID, kind: 'erd', status, fileName: '서버이름.png' });
  function official(o: { create?: () => { status: number; body: unknown }; states?: string[]; file?: () => Response } = {}): Over {
    const states = [...(o.states ?? ['done'])];
    return (u, init) => {
      if (u.pathname === `/api/v1/areas/${A1_ID}/exports` && init.method === 'POST') return o.create?.() ?? { status: 202, body: exp('queued') };
      if (u.pathname === `/api/v1/exports/${EXP_ID}`) return { status: 200, body: exp(states.length > 1 ? states.shift()! : states[0]!) };
      return undefined;
    };
  }
  const go = () => {
    openMenu();
    fireEvent.click($('#ex-official')!);
    fireEvent.click($('#ex-go')!);
  };
  const stubFile = (r: () => Response | Promise<Response>) => {
    const real = globalThis.fetch;
    vi.stubGlobal('fetch', vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => (String(url) === `/api/v1/exports/${EXP_ID}/file` ? r() : real(url, init))));
  };
  it('[BH-model-050] 산출물 API(ERD · 확정본)로 만들고 내려받기 — 클라이언트 감사는 보내지 않음(서버가 남김)', async () => {
    stubFile(() => new Response('PNGDATA', { status: 200, headers: { 'content-disposition': `attachment; filename="x.png"; filename*=UTF-8''${encodeURIComponent('인사 · 급여_ERD_v2.png')}` } }));
    const t = await open({ baseVer: 2, over: official({ states: ['running', 'done'] }) });
    go();
    await waitFor(() => expect(saved).toHaveLength(1), { timeout: 4000 });
    expect(t.sent.find((s) => s.method === 'POST' && s.path.endsWith('/exports'))!.body).toEqual({ kind: 'erd', format: 'png', basis: 'confirmed', ver: 2, erd: { notation: 'logical' } });
    // TP3033-03: 저장 이름 = 서버가 준 이름(감사 대상 · 산출물 화면과 같다)
    expect(saved[0]!.name).toBe('인사 · 급여_ERD_v2.png');
    expect(await read(saved[0]!.blob)).toBe('PNGDATA');
    expect(t.events()).toEqual([]);
    expect(toasts()).toContain('공식 산출물(v2 확정본 배치·표제란) 전체 · PNG로 내보냈습니다 — 인사 · 급여_ERD_v2.png');
  });
  it('[TP3033-03] 파일 응답에 이름이 없으면 산출물 행의 이름', async () => {
    stubFile(() => new Response('X', { status: 200 }));
    await open({ baseVer: 2, over: official() });
    go();
    await waitFor(() => expect(saved.map((x) => x.name)).toEqual(['서버이름.png']));
  });
  it('[TP3033-01] 파일 응답을 기다리는 동안 영역을 바꾸면 저장 · 토스트 없음', async () => {
    const g = gate<Response>();
    let asked = false;
    stubFile(() => ((asked = true), g.wait));
    const t = await open({ baseVer: 2, over: official() });
    go();
    await waitFor(() => expect(asked).toBe(true));
    await leaveTo(t, `/model?area=${A2_ID}`);
    g.open(new Response('PNGDATA', { status: 200 }));
    await settle();
    expect(saved).toEqual([]);
    expect(toasts().filter((x) => x!.includes('내보냈습니다'))).toEqual([]);
  });
  it('만들기 실패(failed) · 파일 받기 실패 — 저장하지 않고 안내', async () => {
    await open({ baseVer: 2, over: official({ states: ['failed'] }) });
    go();
    await waitFor(() => expect(toasts()).toContain('공식 ERD를 만들지 못했습니다 — 다시 내보내 보세요'));
    expect(saved).toEqual([]);
  });
  it('[BH-model-051] 만들기 403 — 같은 안내', async () => {
    await open({ baseVer: 2, over: official({ create: () => ({ status: 403, body: { code: 'FORBIDDEN_SCOPE', message: '서버' } }) }) });
    go();
    await waitFor(() => expect(toasts()).toContain('담당 시스템의 ERD만 내보낼 수 있습니다'));
    expect(saved).toEqual([]);
  });
  it('서버가 개인정보 사유를 요구하면 사유 창 → 사유를 실어 다시 만든다(R-14)', async () => {
    stubFile(() => new Response('X', { status: 200 }));
    let n = 0;
    const t = await open({ baseVer: 2, over: official({ create: () => (n++ ? { status: 202, body: exp('queued') } : { status: 400, body: { code: 'VALIDATION_REQUIRED_INPUT', message: 'x', field: 'reason', detail: { piiCount: 2 } } }) }) });
    go();
    const box = await screen.findByLabelText(/사유/);
    fireEvent.change(box, { target: { value: '감리 제출' } });
    fireEvent.click(screen.getByRole('button', { name: '확인' }));
    await waitFor(() => expect(saved).toHaveLength(1));
    const posts = t.sent.filter((s) => s.method === 'POST' && s.path.endsWith('/exports'));
    expect(posts).toHaveLength(2);
    expect(posts[1]!.body).toMatchObject({ reason: '감리 제출' });
  });
});

describe('그림 만들기(erdImage)', () => {
  const ent = (id: string, name: string, attrs: Array<Record<string, unknown>>) => ({ id, name, phys: `P_${id}`, desc: '', ref: null, imp: null, attrs });
  const attr = (id: string, name: string, o: Record<string, unknown> = {}) => ({ id, name, phys: `P_${id}`, type: 'V', len: 10, scale: null, pk: false, nn: false, ...o });
  const node = (e: ReturnType<typeof ent>, x: number, y: number, fk = ''): Node => ({ id: e.id, type: 'entity', position: { x, y }, data: { entity: e, layout: 'L', fk } as never });
  const E1 = ent('e1', '고객', [attr('a1', '고객번호', { pk: true })]);
  const E2 = ent('e2', '주문 <&>', [attr('a2', '주문번호', { pk: true }), attr('a3', '고객번호')]);
  const nodes: Node[] = [node(E1, 0, 0), node(E2, 600, 0, 'a3'), { id: 'memo:m1', type: 'memo', position: { x: 0, y: 400 }, data: { memo: { id: 'm1', text: '메모 글' } } as never }, { id: '__new', type: 'entity', position: { x: 0, y: 0 }, data: { entity: ent('__new', '', []) } as never }];
  const edges: Edge[] = [{ id: 'r1', source: 'e1', target: 'e2', data: { rel: { id: 'r1', from: 'e1', to: 'e2', name: '가지다', kind: 'nonid' }, ends: { start: 'm-one', end: 'm-many0', dashed: true, warn: null } } as never }];
  const textOf = (svg: string) => [...new DOMParser().parseFromString(svg, 'image/svg+xml').querySelectorAll('text')].map((t) => t.textContent);

  it('[BH-model-050] 전체 — 모든 상자 · 관계선 · 메모가 그림 틀 안에, 이름 입력 중인 임시 상자는 뺀다', () => {
    const p = pictureOf(nodes, edges, { layout: 'L', rect: null });
    expect(p.boxes.map((b) => b.id)).toEqual(['e1', 'e2']);
    for (const b of [...p.boxes, ...p.memos]) {
      expect(b.x >= p.frame.x && b.y >= p.frame.y && b.x + b.w <= p.frame.x + p.frame.w && b.y + b.h <= p.frame.y + p.frame.h, b.id).toBe(true);
    }
    const svg = svgOf(p);
    expect(textOf(svg)).toEqual(expect.arrayContaining(['고객', '주문 <&>', 'PK 주문번호', 'FK 고객번호', '가지다', '메모 글']));
    expect(svg).toContain('url(#m-many0)');
    expect(svg).toContain('stroke-dasharray');
    // CSP style-src 'self' · 홀로 선 파일 — style 속성 · 화면 CSS 변수에 기대지 않는다
    expect(svg).not.toMatch(/style=|var\(--/);
  });
  it('[BH-model-050] 보이는 영역 — 틀 = 화면에 보이는 자리, 밖의 엔터티는 파일에 담지 않는다', () => {
    const p = pictureOf(nodes, edges, { layout: 'L', rect: { x: -10, y: -10, w: 400, h: 200 } });
    expect(p.frame).toEqual({ x: -10, y: -10, w: 400, h: 200 });
    expect(p.boxes.map((b) => b.id)).toEqual(['e1']);
    expect(p.memos).toEqual([]);
    // 밖으로 나가는 관계선은 틀에서 잘린 채 보인다
    expect(p.lines.map((l) => l.id)).toEqual(['r1']);
    expect(svgOf(p)).toContain('viewBox="-10 -10 400 200"');
    expect(svgOf(p)).not.toContain('주문번호');
  });
  it('물리 · 통합 보기 — 물리명 · 타입 줄', () => {
    expect(textOf(svgOf(pictureOf(nodes, [], { layout: 'P', rect: null })))).toEqual(expect.arrayContaining(['P_e1', 'PK P_a1 V(10)']));
    expect(textOf(svgOf(pictureOf(nodes, [], { layout: 'A', rect: null })))).toEqual(expect.arrayContaining(['고객 · P_e1', 'PK 고객번호 · P_a1 V(10)']));
  });
  it('빈 캔버스도 흰 그림 하나 · 제어 문자는 지운다(잘못된 XML이 되지 않게)', () => {
    const p = pictureOf([], [], { layout: 'L', rect: null });
    expect(p.frame.w).toBeGreaterThan(0);
    const bad = svgOf(pictureOf([node(ent('e9', `가${String.fromCharCode(1)}나${String.fromCharCode(0xd800)}`, []), 0, 0)], [], { layout: 'L', rect: null }));
    expect(new DOMParser().parseFromString(bad, 'image/svg+xml').querySelector('parsererror')).toBeNull();
    expect(textOf(bad)).toContain('가나');
  });
  it('배율 — 보통 2배, 큰 그림은 브라우저 캔버스 한도 안으로', () => {
    expect(rasterScale(800, 600)).toBe(2);
    const s = rasterScale(40_000, 2_000);
    expect(40_000 * s).toBeLessThanOrEqual(8192);
    const t = rasterScale(8_000, 8_000);
    expect(8_000 * t * 8_000 * t).toBeLessThanOrEqual(32_000_001);
  });
  it('PDF — 한 쪽 · JPEG 한 장 · xref 자리가 실제 자리와 같다', async () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]);
    const b = pdfOf(jpeg, { w: 400, h: 200, pw: 800, ph: 400 });
    expect(b.type).toBe('application/pdf');
    const bytes = new Uint8Array(await b.arrayBuffer());
    const s = new TextDecoder('latin1').decode(bytes);
    expect(s.startsWith('%PDF-1.4')).toBe(true);
    expect(s).toContain('/MediaBox [0 0 300 150]');
    expect(s).toContain('/Width 800 /Height 400');
    const start = Number(/startxref\n(\d+)\n%%EOF/.exec(s)![1]);
    expect(s.slice(start, start + 4)).toBe('xref');
    const offs = [...s.slice(start).matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]));
    expect(offs).toHaveLength(5);
    offs.forEach((o, i) => expect(s.slice(o, o + 7)).toBe(`${i + 1} 0 obj`));
    // PDF 쪽 크기 상한 14,400pt
    expect(new TextDecoder('latin1').decode(await pdfOf(jpeg, { w: 40_000, h: 400, pw: 8, ph: 8 }).arrayBuffer())).toContain('/MediaBox [0 0 14400 144]');
  });
  it('[BH-model-050] 형식별 파일 — PNG · PDF는 흰 바탕 캔버스에 그려서', async () => {
    const drawn: string[] = [];
    vi.stubGlobal('Image', class { onload: (() => void) | null = null; private s = ''; get src() { return this.s; } set src(v: string) { this.s = v; setTimeout(() => this.onload?.()); } });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => ({ set fillStyle(v: string) { drawn.push(v); }, fillRect: () => drawn.push('fill'), drawImage: (i: { src: string }) => drawn.push(i.src.slice(0, 18)) })) as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, cb: BlobCallback, type?: string) { cb(new Blob(['x'], { type: type! })); });
    const p = pictureOf(nodes, edges, { layout: 'L', rect: null });
    expect((await toBlob(p, 'png')).type).toBe('image/png');
    expect(drawn).toEqual(['#fff', 'fill', 'data:image/svg+xml']);
    expect((await toBlob(p, 'pdf')).type).toBe('application/pdf');
    expect((await toBlob(p, 'svg')).type).toBe('image/svg+xml');
    expect(svgBlob('<svg/>').type).toBe('image/svg+xml');
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb: BlobCallback) => cb(null));
    await expect(toBlob(p, 'png')).rejects.toThrow();
  });
});

describe('문구 · 파일 이름', () => {
  it('[BH-model-050] 파일 이름 — 보기마다 논리 · 물리 · 논리물리통합', () => {
    expect(['L', 'P', 'A'].map((l) => erdNameOf('통합ERP', '인사 관리', l as 'L', 'png'))).toEqual(['통합ERP_인사_관리_논리_ERD.png', '통합ERP_인사_관리_물리_ERD.png', '통합ERP_인사_관리_논리물리통합_ERD.png']);
  });
  it('[BH-model-051][BH-model-052] 막음 문구 — 모델러면 담당 시스템, 아니면 역할', () => {
    expect(denyOf(['modeler'])).toBe('담당 시스템의 ERD만 내보낼 수 있습니다');
    expect(denyOf(['admin'])).toBe('ERD 내보내기는 모델러 · DA · 기관 담당자 · 감리만 할 수 있습니다');
    expect(denyOf([])).toBe('ERD 내보내기는 모델러 · DA · 기관 담당자 · 감리만 할 수 있습니다');
  });
});
