// @vitest-environment jsdom
// 공식 ERD 인쇄 전용 경로(T-P3-503 · D-095 ③ · D-096) — /print/erd/:exportId#rt=(fragment — F-1054) 는 셸 · 세션 없이 렌더 입력(render-input, 일회 토큰)만 받아 그린다.
// 가짜 서버는 501 계약 조각 exportsRenderInput 모양(+ D-096 model 칸) · 오류(401 missing · signature / 404 / 409 consumed · notRunning).
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import { ERD_RENDERER_VER, erdPageMm, type ErdRenderMeta } from '@neodb/domain';
import { renderApp } from './render';
import { fakeOutputs, installFetch, sentOf, uuidOf, type FakeOutputs } from './outputsServer';
import { PX_PER_MM, clearRenderInputCache, errorText, isPrintInput, layoutErd, type PrintErdInput, type PrintErdModel } from '../src/pages/print-erd/erdPrint';

type W = Window & { __erdReady?: ErdRenderMeta; __erdError?: { status: number; reason: string | null } };
const w = () => window as W;

const attr = (id: string, name: string, phys: string, pk = false, type: string | null = 'V', len: number | null = 10) => ({ id, name, phys, type, len, scale: null, pk, nn: pk, dom: null, desc: '', imp: null });
export const PRINT_MODEL: PrintErdModel = {
  entities: [
    { id: 'e1', name: '사원', phys: 'EMP', desc: '', ref: null, imp: null, attrs: [attr('a11', '사원번호', 'EMP_NO', true, 'N', 10), attr('a12', '사원명', 'EMP_NM'), attr('a13', '부서번호', 'DEPT_NO', false, 'N', 4)] },
    { id: 'e2', name: '부서', phys: 'DEPT', desc: '', ref: null, imp: null, attrs: [attr('a21', '부서번호', 'DEPT_NO', true, 'N', 4)] },
    { id: 'e3', name: '직급', phys: 'GRADE', desc: '', ref: null, imp: null, attrs: [attr('a31', '직급코드', 'GRD_CD', true)] },
  ],
  relations: [{ id: 'r1', from: 'e2', to: 'e1', kind: 'nonid', name: '소속', card: '0n', opt: 'must', onDelete: 'none', imp: null, fk: [{ child: 'a13', parent: 'a21' }] }],
  views: [
    { id: 'all', name: '전체', imp: null, pos: [{ entity: 'e1', x: 400, y: 80 }, { entity: 'e2', x: 40, y: 80 }, { entity: 'e3', x: 40, y: 400 }] },
    { id: 'phys', name: '물리', imp: null, pos: [{ entity: 'e1', x: 600, y: 120 }] },
  ],
  extra: { std: { e1: 'ok' } },
};
export const inputOf = (o: Partial<PrintErdInput> = {}): PrintErdInput => ({
  exportId: uuidOf(5),
  areaId: '3b1f6c2e-8d4a-4f0e-9a7b-1c2d3e4f5a6b',
  ver: 3,
  basis: 'confirmed',
  docId: 'AP-2026-0012',
  snapshotHash: `sha256:${'9f'.repeat(32)}`,
  entityIds: null,
  format: 'pdf',
  options: { paper: 'A3', orient: 'landscape', notation: 'logical' },
  titleBlock: [
    ['시스템 › 영역', '통합ERP › 인사관리'],
    ['버전', 'v3 · 확정 2026-12-01 · AP-2026-0012'],
    ['승인', '이DA, 최관리'],
  ],
  model: PRINT_MODEL,
  ...o,
});

beforeEach(() => {
  clearRenderInputCache();
  delete w().__erdReady;
  delete w().__erdError;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function serve(setup: (f: FakeOutputs) => void) {
  const f = fakeOutputs(null);
  setup(f);
  installFetch(f);
  return f;
}
const RT = 'tok.n.1.sig';
const PATH = `/print/erd/${uuidOf(5)}#rt=${RT}`;

describe('공식 ERD 인쇄 — 배치(순수)', () => {
  it('[OUT-R04] 선택한 테이블(entityIds)만 · 두 끝이 다 있는 관계선만 · 논리 표기 = 이름', () => {
    const l = layoutErd(inputOf({ entityIds: ['e1', 'e3'] }));
    expect(l.boxes.map((b) => b.id)).toEqual(['e1', 'e3']);
    expect(l.lines).toEqual([]);
    expect(l.boxes[0]!.title).toBe('사원');
    expect(l.boxes[0]!.rows).toEqual([{ key: true, text: '사원번호' }, { key: false, text: '사원명' }, { key: false, text: '부서번호' }]);
    const all = layoutErd(inputOf());
    expect(all.boxes.map((b) => b.id)).toEqual(['e1', 'e2', 'e3']);
    expect(all.lines.map((x) => [x.id, x.label, x.ends.start, x.ends.end])).toEqual([['r1', '소속', 'm-one', 'm-many0']]);
    // 배치는 보기 all 자리 그대로
    expect(all.boxes.map((b) => [b.x, b.y])).toEqual([[400, 80], [40, 80], [40, 400]]);
  });
  it('물리 표기 — 물리명 · ‘물리명 타입’, 배치는 보기 phys(옮기지 않은 엔터티는 논리 자리)', () => {
    const l = layoutErd(inputOf({ options: { paper: 'A3', orient: 'landscape', notation: 'physical' } }));
    expect(l.boxes[0]!.title).toBe('EMP');
    expect(l.boxes[0]!.rows[0]).toEqual({ key: true, text: 'EMP_NO N(10)' });
    expect(l.boxes.map((b) => [b.x, b.y])).toEqual([[600, 120], [40, 80], [40, 400]]);
  });
  it('용지 · 방향 → 쪽 크기 · 메타(PDF는 픽셀 없음, PNG · SVG는 96dpi 픽셀) · 그림 칸에 맞춰 줄임(키우지 않음)', () => {
    const a3 = layoutErd(inputOf());
    expect(a3.meta).toEqual({ pages: 1, paper: 'A3', orient: 'landscape', widthMm: 420, heightMm: 297, widthPx: null, heightPx: null, rendererVer: ERD_RENDERER_VER });
    expect(a3.scale).toBe(1);
    const png = layoutErd(inputOf({ format: 'png', options: { paper: 'A4', orient: 'portrait', notation: 'logical' } }));
    expect(png.meta).toMatchObject({ paper: 'A4', orient: 'portrait', widthMm: 210, heightMm: 297, widthPx: Math.round(210 * PX_PER_MM), heightPx: Math.round(297 * PX_PER_MM) });
    expect(erdPageMm('A4', 'portrait')).toEqual({ widthMm: png.meta.widthMm, heightMm: png.meta.heightMm });
    // 넓은 배치는 그림 칸 너비에 맞춰 줄인다
    const wide = layoutErd(inputOf({ format: 'svg', options: { paper: 'A4', orient: 'portrait', notation: 'logical' }, model: { ...PRINT_MODEL, views: [{ id: 'all', name: '전체', imp: null, pos: [{ entity: 'e1', x: 3000, y: 0 }, { entity: 'e2', x: 0, y: 0 }, { entity: 'e3', x: 0, y: 300 }] }] } }));
    expect(wide.scale).toBeLessThan(1);
    expect(wide.bounds.w * wide.scale).toBeLessThanOrEqual(wide.page.widthPx - 2 * 10 * PX_PER_MM + 0.001);
  });
  it('[D-099] 렌더 입력 model.extra(계약 ErdRenderModel) — null · 객체는 그대로 받고, 없음 · 배열은 계약 밖', () => {
    const ok = inputOf();
    expect(isPrintInput(ok)).toBe(true);
    expect(isPrintInput(inputOf({ model: { ...PRINT_MODEL, extra: null } }))).toBe(true);
    const { extra: _x, ...noExtra } = PRINT_MODEL;
    expect(isPrintInput({ ...ok, model: noExtra })).toBe(false);
    expect(isPrintInput({ ...ok, model: { ...PRINT_MODEL, extra: [] } })).toBe(false);
  });
});

describe('공식 ERD 인쇄 — 화면(/print/erd/:exportId#rt=)', () => {
  it('[OUT-R04] 셸 · 로그인 없이 렌더 입력을 한 번 받아 그림 · 표제란 · @page 용지 → window.__erdReady = 메타', async () => {
    const f = serve((g) => {
      g.renders[uuidOf(5)] = { rt: RT, input: inputOf({ entityIds: ['e1', 'e2'] }), state: 'running' };
    });
    renderApp(PATH, f.responder, undefined, undefined, { strict: true });
    await waitFor(() => expect(w().__erdReady).toBeTruthy());
    expect(w().__erdReady).toEqual({ pages: 1, paper: 'A3', orient: 'landscape', widthMm: 420, heightMm: 297, widthPx: null, heightPx: null, rendererVer: ERD_RENDERER_VER });
    // 세션 확인(/auth/me) · 셸 없이 — 렌더 입력 한 번(StrictMode에서도 토큰은 한 번만 쓴다)
    expect(sentOf(f, 'GET', '/api/v1/auth/me')).toHaveLength(0);
    expect(sentOf(f, 'GET', `/api/v1/exports/${uuidOf(5)}/render-input`)).toHaveLength(1);
    expect(document.querySelector('.app-nav, nav.nav, #nav')).toBeNull();
    const svg = document.querySelector('svg#erd')!;
    expect(svg.getAttribute('width')).toBe('420mm');
    expect(svg.getAttribute('height')).toBe('297mm');
    expect([...svg.querySelectorAll('g.ent .ent-t')].map((t) => t.textContent)).toEqual(['사원', '부서']);
    expect(svg.querySelectorAll('path.rel')).toHaveLength(1);
    expect(svg.querySelector('path.rel')!.getAttribute('marker-end')).toBe('url(#m-many0)');
    expect([...svg.querySelectorAll('g.title-block text')].map((t) => t.textContent)).toEqual(['시스템 › 영역', '통합ERP › 인사관리', '버전', 'v3 · 확정 2026-12-01 · AP-2026-0012', '승인', '이DA, 최관리']);
    expect(w().__erdError).toBeUndefined();
  });
  it('[TP3503-02] CSP style-src self — <style> 요소 · 마크업 style 없음, 관계선 · 상자 · 끝 모양은 표현 속성, 용지 @page는 CSSOM(구성 스타일시트)', async () => {
    const f = serve((g) => {
      g.renders[uuidOf(5)] = { rt: RT, input: inputOf({ options: { paper: 'A4', orient: 'portrait', notation: 'logical' } }), state: 'running' };
    });
    renderApp(PATH, f.responder);
    await waitFor(() => expect(w().__erdReady).toBeTruthy());
    expect(document.querySelectorAll('style')).toHaveLength(0);
    expect(document.querySelectorAll('[style]')).toHaveLength(0);
    const svg = document.querySelector('svg#erd')!;
    // F-1035(502와 약속): 뿌리 표시 · id는 그대로
    expect(svg.hasAttribute('data-erd-root')).toBe(true);
    const rel = svg.querySelector('path.rel')!;
    expect([rel.getAttribute('fill'), rel.getAttribute('stroke'), rel.getAttribute('stroke-width')]).toEqual(['none', '#333', '1.2']);
    const box = svg.querySelector('g.ent rect')!;
    expect([box.getAttribute('fill'), box.getAttribute('stroke')]).toEqual(['#fff', '#333']);
    expect(svg.querySelector('g.ent .ent-t')!.getAttribute('font-size')).toBe('13');
    expect(svg.getAttribute('font-family')).toBe('sans-serif');
    // 끝 모양(marker)도 CSS 변수 없이 — 직렬화한 SVG 파일에서도 선이 보이게
    expect([...svg.querySelectorAll('marker path, marker circle')].every((m) => m.getAttribute('stroke') === '#333')).toBe(true);
    expect(svg.outerHTML).not.toContain('var(--');
    const rules = document.adoptedStyleSheets.flatMap((s) => [...s.cssRules].map((r) => r.cssText));
    expect(rules.join('\n')).toContain('size: 210mm 297mm');
    // 다른 화면으로 나가면(언마운트) 용지 규칙을 뗀다
    cleanup();
    expect(document.adoptedStyleSheets.flatMap((s) => [...s.cssRules].map((r) => r.cssText)).join('\n')).not.toContain('@page');
  });
  it('[TP3503-01][F-1054] 토큰 노출 막기 — rt는 주소 fragment(#rt=)에서 읽고 즉시 주소 · 기록에서 지우며, render-input은 헤더 X-NeoDB-Render-Token(쿼리 없음) · no-referrer · 문서 referrer 정책 no-referrer', async () => {
    const f = serve((g) => {
      g.renders[uuidOf(5)] = { rt: RT, input: inputOf(), state: 'running' };
    });
    window.history.replaceState(null, '', `${PATH.replace('#', '?keep=1#')}&x=1`);
    expect(window.location.hash).toBe(`#rt=${RT}&x=1`);
    const spy = vi.fn(globalThis.fetch);
    vi.stubGlobal('fetch', spy);
    renderApp(PATH, f.responder);
    await waitFor(() => expect(w().__erdReady).toBeTruthy());
    expect(window.location.href).not.toContain(RT);
    expect(window.location.hash).toBe('#x=1');
    // 다른 쿼리 · fragment 값은 그대로
    expect(window.location.search).toBe('?keep=1');
    expect(window.location.pathname).toBe(`/print/erd/${uuidOf(5)}`);
    const call = spy.mock.calls.find((c) => String(c[0]).includes('/render-input'))!;
    expect(String(call[0])).toBe(`/api/v1/exports/${uuidOf(5)}/render-input`);
    expect(call[1]).toMatchObject({ referrerPolicy: 'no-referrer', credentials: 'omit', cache: 'no-store' });
    expect(new Headers(call[1]!.headers).get('X-NeoDB-Render-Token')).toBe(RT);
    expect(document.querySelector<HTMLMetaElement>('meta[name="referrer"]')!.content).toBe('no-referrer');
    window.history.replaceState(null, '', '/');
  });
  it('[F-1054] 옛 쿼리 주소(?rt=)는 토큰으로 쓰지 않는다 — 401 missing(요청 안 함) · 주소에서 지운다', async () => {
    const f = serve((g) => {
      g.renders[uuidOf(5)] = { rt: RT, input: inputOf(), state: 'running' };
    });
    const old = `/print/erd/${uuidOf(5)}?rt=${RT}`;
    window.history.replaceState(null, '', old);
    renderApp(old, f.responder);
    await waitFor(() => expect(w().__erdError).toEqual({ status: 401, reason: 'missing' }));
    expect(f.sent.filter((s) => s.url.includes('/render-input'))).toHaveLength(0);
    expect(window.location.href).not.toContain(RT);
    window.history.replaceState(null, '', '/');
  });
  it.each([
    ['rt 없음 → 401 missing(요청 안 함)', `/print/erd/${uuidOf(5)}`, 401, 'missing', 0],
    ['서명 틀림 → 401 signature', `/print/erd/${uuidOf(5)}#rt=bad`, 401, 'signature', 1],
    ['없는 산출물 → 404', `/print/erd/${uuidOf(6)}#rt=${RT}`, 404, 'notFound', 1],
  ] as const)('%s — 화면 문구 · window.__erdError(그리지 않음)', async (_n, path, status, reason, calls) => {
    const f = serve((g) => {
      g.renders[uuidOf(5)] = { rt: RT, input: inputOf(), state: 'running' };
    });
    renderApp(path, f.responder);
    await waitFor(() => expect(w().__erdError).toEqual({ status, reason }));
    expect(screen.getByRole('alert').textContent).toBe(status === 401 ? '인쇄 토큰이 없거나 맞지 않거나 만료되었습니다 — 산출물 화면에서 다시 만드세요' : '이 산출물이 없습니다');
    expect(w().__erdReady).toBeUndefined();
    expect(document.querySelector('svg#erd')).toBeNull();
    expect(f.sent.filter((s) => s.url.includes('/render-input'))).toHaveLength(calls);
  });
  it('이미 쓴 토큰 · running 아님 → 409(그리지 않음)', async () => {
    const f = serve((g) => {
      g.renders[uuidOf(5)] = { rt: RT, input: inputOf(), state: 'consumed' };
      g.renders[uuidOf(7)] = { rt: RT, input: inputOf(), state: 'queued' };
    });
    renderApp(PATH, f.responder);
    await waitFor(() => expect(w().__erdError).toEqual({ status: 409, reason: 'consumed' }));
    expect(screen.getByRole('alert').textContent).toBe('이미 그렸거나 만드는 중이 아닌 산출물입니다 — 산출물 화면에서 다시 만드세요');
    cleanup();
    delete w().__erdError;
    renderApp(`/print/erd/${uuidOf(7)}#rt=${RT}`, f.responder);
    await waitFor(() => expect(w().__erdError).toEqual({ status: 409, reason: 'notRunning' }));
  });
  it('[F-1785] 렌더 입력 크기 초과(500 response_too_large — F-1747) → 초과 전용 문구 · 그리지 않음 · 다시 부르지 않음', async () => {
    const f = serve((g) => {
      g.renders[uuidOf(5)] = { rt: RT, input: inputOf(), state: 'running' };
      // 실제 라우트처럼 크기 초과는 직렬화 뒤 500(json-gzip.ts maybeGzipJson) — 토큰은 이미 소비됐다
      g.queue.renderInput = [{ status: 500, body: { code: 'SERVER_INTERNAL', message: '처리하지 못했습니다', detail: { reason: 'response_too_large', bytes: 67108865, maxBytes: 67108864 } } }];
    });
    renderApp(PATH, f.responder);
    await waitFor(() => expect(w().__erdError).toEqual({ status: 500, reason: 'response_too_large' }));
    expect(screen.getByRole('alert').textContent).toBe('렌더 입력이 크기 상한을 넘었습니다 — 같은 모델로 다시 만들어도 넘으므로 산출물 화면에서 범위(엔터티)를 줄여 다시 만드세요');
    expect(w().__erdReady).toBeUndefined();
    expect(document.querySelector('svg#erd')).toBeNull();
    expect(f.sent.filter((s) => s.url.includes('/render-input'))).toHaveLength(1);
  });
  it('[F-1785] 크기 초과 문구는 그 이유일 때만 — 다른 500은 종전 불러오기 실패 문구', () => {
    expect(errorText({ status: 500, reason: 'response_too_large' })).toBe('렌더 입력이 크기 상한을 넘었습니다 — 같은 모델로 다시 만들어도 넘으므로 산출물 화면에서 범위(엔터티)를 줄여 다시 만드세요');
    expect(errorText({ status: 500, reason: null })).toBe('렌더 입력을 불러오지 못했습니다');
    expect(errorText({ status: 409, reason: 'consumed' })).toBe('이미 그렸거나 만드는 중이 아닌 산출물입니다 — 산출물 화면에서 다시 만드세요');
  });
  it('모델 본문이 없는 응답(계약 밖)은 그리지 않고 오류', async () => {
    const f = serve((g) => {
      const { model: _m, ...rest } = inputOf();
      g.renders[uuidOf(5)] = { rt: RT, input: rest, state: 'running' };
    });
    renderApp(PATH, f.responder);
    await waitFor(() => expect(w().__erdError).toEqual({ status: 200, reason: 'invalid' }));
    expect(screen.getByRole('alert').textContent).toBe('렌더 입력이 올바르지 않아 그리지 않았습니다');
  });
  it('네트워크 실패 → status 0 · network', async () => {
    const f = serve((g) => {
      g.queue.renderInput = ['network'];
    });
    renderApp(PATH, f.responder);
    await waitFor(() => expect(w().__erdError).toEqual({ status: 0, reason: 'network' }));
    expect(screen.getByRole('alert').textContent).toBe('렌더 입력을 불러오지 못했습니다');
  });
});

