// @vitest-environment jsdom
// T-P5-406 — 모델 화면 공통 엔터티 라이브러리(RP-R03 · BH-model-548 ~ 552 · 562) · 시스템 컬럼 표시(BH-model-561).
// 기대 근거(목업 = 사양): docs/ux/mockups/model.html libState · libRow · w2Wire lib-reg · openLib(1337) · 2802 · 2804 · nodeHTML 624 · 1404, 33-w2-mockup §2 · §3-2 · §3-5.
// 가짜 서버(catalogServer)에 라이브러리 조회 · 등록 · 해제를 더한다. 실제 서버 흐름은 e2e/behaviors/p5-406-model-w2.spec.ts.
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { Snapshot } from '@neodb/model-doc';
import { renderApp } from './render';
import { area, fakeCatalog, sys } from './catalogServer';
import { meOf } from './fixtures';
import { installFlowFakes, resetFlowSize, sampleSnapshot, useMemoryPort } from './modelFixtures';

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
const A1 = area({ id: 'a1', name: '인사관리', systemCode: 'ERP', version: { ver: 3, state: 'edit', baseVer: 2, rev: 1, work: null } });
const A9 = area({ id: 'a9', name: '공통관리', systemCode: 'ERP', version: { ver: 2, state: 'edit', baseVer: 1, rev: 1, work: null } });
const base = sampleSnapshot();
const at = (id: string, name: string, phys: string, o: Record<string, unknown> = {}) => ({ id, name, phys, type: 'V', len: 10, scale: null, pk: false, nn: false, dom: null, desc: '', imp: null, ...o });
const SNAP: Snapshot = sampleSnapshot({
  entities: [
    { ...base.entities[0]!, lib: true },
    ...base.entities.slice(1),
    { id: 'e-ref', name: '공통코드', phys: 'CMN_CD', desc: '', ref: { area: 'a9', id: 'x1', ver: 1 }, imp: null, attrs: [at('r1', '코드', 'CD', { pk: true, nn: true })] },
    { id: 'e-ext', name: '외부연계', phys: 'EXT_M', desc: '', ref: null, imp: null, ty: 'external', attrs: [at('x1', '연계번호', 'LNK_NO', { pk: true })] },
  ] as Snapshot['entities'],
  views: [{ id: 'all', name: '전체', imp: null, pos: [{ entity: 'e-cust', x: 40, y: 40 }, { entity: 'e-ord', x: 400, y: 40 }, { entity: 'e-ref', x: 40, y: 400 }, { entity: 'e-ext', x: 400, y: 400 }] }] as Snapshot['views'],
});
type Row = { areaId: string; areaName: string; entityId: string; name: string; phys: string; base: number; reg: boolean; pending?: true; unreg?: true; uses: Array<{ areaId: string; areaName: string; ver: number; stale: boolean }>; stale: number };
const ROWS: Row[] = [
  { areaId: 'a9', areaName: '공통관리', entityId: 'x1', name: '공통코드', phys: 'CMN_CD', base: 2, reg: true, uses: [{ areaId: 'a1', areaName: '인사관리', ver: 1, stale: true }], stale: 1 },
  { areaId: 'a1', areaName: '인사관리', entityId: 'e-cust', name: '고객', phys: 'CUST', base: 2, reg: true, uses: [{ areaId: 'a5', areaName: '영업관리', ver: 2, stale: false }], stale: 0 },
  { areaId: 'a9', areaName: '공통관리', entityId: 'x2', name: '부서', phys: 'DEPT', base: 2, reg: true, uses: [], stale: 0 },
  { areaId: 'a9', areaName: '공통관리', entityId: 'x3', name: '직급', phys: 'GRD', base: 0, reg: false, pending: true, uses: [], stale: 0 },
  { areaId: 'a9', areaName: '공통관리', entityId: 'x4', name: '지점', phys: 'BRN', base: 2, reg: false, uses: [{ areaId: 'a5', areaName: '영업관리', ver: 1, stale: true }], stale: 1 },
  { areaId: 'a9', areaName: '공통관리', entityId: 'x5', name: '센터', phys: 'CTR', base: 2, reg: true, unreg: true, uses: [], stale: 0 },
];

async function open(path: string, who = 'tmod', o: { rows?: Row[]; unregFail?: number } = {}) {
  const mp = useMemoryPort({ seed: SNAP });
  restores.push(mp.restore);
  const f = fakeCatalog(meOf(who), [ERP], [A1, A9]);
  const sent: Array<{ method: string; path: string }> = [];
  renderApp(path, async (url, init) => {
    const u = new URL(url, 'http://x');
    const method = init.method ?? 'GET';
    if (u.pathname === '/api/v1/systems/ERP/entity-library') return { status: 200, body: { systemCode: 'ERP', rule: 'source-latest-confirmed-lib-flag', refCopy: 'full', items: o.rows ?? ROWS } };
    const m = /^\/api\/v1\/areas\/([^/]+)\/entity-library\/([^/]+)$/.exec(u.pathname);
    if (m) {
      sent.push({ method, path: u.pathname });
      if (method === 'DELETE' && o.unregFail) return { status: 409, body: { code: 'LIBRARY_IN_USE', message: '등록을 해제하지 않았습니다', detail: { count: o.unregFail, areas: [] } } };
      return { status: 200, body: { areaId: m[1], entityId: m[2], lib: method === 'PUT', state: method === 'PUT' ? 'pending' : 'unregistered' } };
    }
    return f.responder(url, init);
  });
  await waitFor(() => expect($('#world .react-flow__node')).toBeTruthy());
  return { f, sent };
}
async function entityTab(name: string) {
  await waitFor(() => expect($('#rp-title')!.textContent).toBe(name));
  fireEvent.click(screen.getByRole('tab', { name: '엔터티' }));
}
const libDlg = () => screen.findByRole('dialog', { name: /^공통 엔터티 라이브러리 — \d+개$/ });
const more = () => within($('#content .actions')!).getByRole('button', { name: '더 보기' });

describe('[RP-R03][BH-model-548][BH-model-549] 엔터티 탭 라이브러리 줄', () => {
  it('문서 lib + 최신 확정본 등록 → ‘등록됨 — v<n> 확정본’ · 사용처가 있으면 [등록 해제] 거부 토스트(서버에 보내지 않음)', async () => {
    const { sent } = await open('/model?area=a1&focus=e-cust');
    await entityTab('고객');
    await waitFor(() => expect($('#lib-st')!.textContent).toBe('공통 엔터티 라이브러리: 등록됨 — 다른 업무 영역이 v2 확정본에서 참조로 가져올 수 있습니다'));
    fireEvent.click($('#lib-reg')!);
    await waitFor(() => expect(toasts()).toContain('다른 업무 영역 1곳이 참조 중이라 등록을 해제할 수 없습니다 — [사용처]에서 참조하는 영역을 확인하세요'));
    expect(sent).toEqual([]);
  });
  it('서버가 사용처로 거부(409 LIBRARY_IN_USE)하면 그 수로 거부 토스트', async () => {
    await open('/model?area=a1&focus=e-cust', 'tmod', { rows: ROWS.filter((r) => r.entityId !== 'e-cust'), unregFail: 2 });
    await entityTab('고객');
    await waitFor(() => expect($('#lib-st')!.textContent).toContain('등록됨 확정 대기'));
    fireEvent.click($('#lib-reg')!);
    await waitFor(() => expect(toasts()).toContain('다른 업무 영역 2곳이 참조 중이라 등록을 해제할 수 없습니다 — [사용처]에서 참조하는 영역을 확인하세요'));
  });
  it('등록 안 됨 → [공통 엔터티로 등록] = PUT + 토스트 [실행 취소](= DELETE)', async () => {
    const { sent } = await open('/model?area=a1&focus=e-ord');
    await entityTab('주문');
    await waitFor(() => expect($('#lib-st')!.textContent).toBe('공통 엔터티 라이브러리: 등록 안 됨'));
    expect($('#lib-reg')!.textContent).toBe('공통 엔터티로 등록');
    fireEvent.click($('#lib-reg')!);
    await waitFor(() => expect(toasts()).toContain('‘주문’을(를) 공통 엔터티로 등록했습니다 — 이 영역이 확정되면 다른 업무 영역이 라이브러리에서 참조로 가져올 수 있습니다'));
    expect(sent).toEqual([{ method: 'PUT', path: '/api/v1/areas/a1/entity-library/e-ord' }]);
    fireEvent.click(screen.getByRole('button', { name: '실행 취소' }));
    await waitFor(() => expect(sent.at(-1)).toEqual({ method: 'DELETE', path: '/api/v1/areas/a1/entity-library/e-ord' }));
  });
  it('참조 엔터티에는 줄이 없고, 조회 역할(tview)은 등록 버튼 없음 · [사용처]는 있음', async () => {
    await open('/model?area=a1&focus=e-ref');
    await entityTab('공통코드');
    expect($('#lib-st')).toBeNull();
    cleanup();
    restores.forEach((r) => r());
    restores = [];
    await open('/model?area=a1&focus=e-ord', 'tview');
    await entityTab('주문');
    await waitFor(() => expect($('#lib-st')).toBeTruthy());
    expect($('#lib-reg')).toBeNull();
    expect($('#lib-use')).toBeTruthy();
  });
});

describe('[RP-R03][BH-model-550][BH-model-551][BH-model-552][BH-model-562] 라이브러리 창', () => {
  it('열 때 원본 새 확정본 토스트 + [라이브러리 열기] → 표 · 배지 · 동작 칸 · Esc는 [더 보기]로', async () => {
    await open('/model?area=a1&focus=e-ord');
    await waitFor(() => expect(toasts()).toContain('공통 엔터티 1개(공통코드)의 원본에 새 확정본이 있습니다 — 갱신하면 속성이 새 확정본으로 바뀝니다'));
    fireEvent.click(screen.getByRole('button', { name: '라이브러리 열기' }));
    const d = await libDlg();
    expect(d.getAttribute('aria-labelledby')).toBeTruthy();
    expect(within(d).getByRole('heading').textContent).toBe(`공통 엔터티 라이브러리 — ${ROWS.length}개`);
    const row = (k: string) => d.querySelector(`tr[data-lib="${k}"]`)!;
    const cells = (k: string) => [...row(k).querySelectorAll('td')].map((c) => c.textContent);
    expect(cells('a9|x1')).toEqual(['공통코드 CMN_CD', '공통관리', 'v2', '인사관리 v1 갱신 필요', '알림 1곳', '원본 v2로 갱신']);
    expect(cells('a1|e-cust')[5]).toBe('이 영역의 원본');
    expect(cells('a9|x2')[5]).toBe('참조로 가져오기');
    expect(cells('a9|x3')[5]).toBe('확정 대기');
    expect(cells('a9|x4')).toEqual(['지점 BRN 등록 해제됨', '공통관리', 'v2', '영업관리 v1 갱신 필요', '알림 1곳', '새로 가져올 수 없음']);
    expect(cells('a9|x5')[0]).toBe('센터 CTR 해제 대기');
    fireEvent.keyDown(d, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /^공통 엔터티 라이브러리/ })).toBeNull());
    expect(document.activeElement).toBe(more());
  });
  it('더 보기 › 공통 엔터티 라이브러리 · [사용처]로 열면 그 행 강조 · 막힘(확정본)이면 [참조로 가져오기] 흐리게 + 누르면 창 아래 이유', async () => {
    await open('/model?area=a1&focus=e-cust');
    fireEvent.click(more());
    fireEvent.click(await screen.findByRole('menuitem', { name: '공통 엔터티 라이브러리' }));
    let d = await libDlg();
    fireEvent.click(within(d).getByRole('button', { name: '닫기' }));
    await entityTab('고객');
    fireEvent.click($('#lib-use')!);
    d = await libDlg();
    expect(d.querySelector('tr[data-lib="a1|e-cust"]')!.className).toContain('hl');
    fireEvent.click(within(d).getByRole('button', { name: '닫기' }));
  });
  it('[T-P5-408][F-1689][D-173] 공통 행 = 다른 행과 같은 모양 — 원본 영역 ‘공통’ · 원본 확정본 vN · 사용처 vN(‘공통 영역 기준’ 없음, 목업 409)', async () => {
    const rows = [
      { areaId: 'a-cmn', areaName: '공통', entityId: 'c1', name: '부서기본', phys: 'DEPT_B', base: 2, reg: true, uses: [{ areaId: 'a5', areaName: '영업관리', ver: 2, stale: false }], stale: 0 },
      // 계약에 남은 호환 칸(common) — 서버는 싣지 않지만 와도 판 번호로 보인다
      { areaId: '_common', areaName: '공통', entityId: 'c2', name: '공통코드기본', phys: 'CMN_CD_B', base: 2, reg: true, common: true, uses: [{ areaId: 'a5', areaName: '영업관리', ver: 2, stale: false, common: true }], stale: 0 },
    ] as unknown as Row[];
    await open('/model?area=a1&focus=e-ord', 'tmod', { rows });
    fireEvent.click(more());
    fireEvent.click(await screen.findByRole('menuitem', { name: '공통 엔터티 라이브러리' }));
    const d = await libDlg();
    const cells = (k: string) => [...d.querySelector(`tr[data-lib="${k}"]`)!.querySelectorAll('td')].map((c) => c.textContent);
    expect(cells('a-cmn|c1')).toEqual(['부서기본 DEPT_B', '공통', 'v2', '영업관리 v2', '—', '참조로 가져오기']);
    expect(cells('_common|c2').slice(1, 4)).toEqual(['공통', 'v2', '영업관리 v2']);
    expect(d.textContent).not.toContain('공통 영역 기준');
  });
  it('빈 라이브러리 = 안내 글', async () => {
    await open('/model?area=a1&focus=e-ord', 'tmod', { rows: [] });
    fireEvent.click(more());
    fireEvent.click(await screen.findByRole('menuitem', { name: '공통 엔터티 라이브러리' }));
    const d = await screen.findByRole('dialog', { name: '공통 엔터티 라이브러리 — 0개' });
    await waitFor(() => expect(d.querySelector('#libd-empty')!.textContent).toBe('등록된 공통 엔터티가 없습니다 — 엔터티 탭의 [공통 엔터티로 등록]으로 등록합니다'));
  });
  it('조회 역할(tview) — 동작 단추 없음, 열 때 토스트 없음', async () => {
    await open('/model?area=a1&focus=e-ord', 'tview');
    fireEvent.click(more());
    fireEvent.click(await screen.findByRole('menuitem', { name: '공통 엔터티 라이브러리' }));
    const d = await libDlg();
    await waitFor(() => expect(d.querySelectorAll('tbody tr')).toHaveLength(ROWS.length));
    expect(within(d.querySelector('tbody')!).queryAllByRole('button')).toHaveLength(0);
    expect(toasts().some((t) => t?.includes('새 확정본이 있습니다'))).toBe(false);
  });
});

describe('[PH-R05][BH-model-561] 시스템 컬럼 표시', () => {
  it('물리 보기 노드 ‘시스템 컬럼 <n> · …’ · 제외 유형 노드 · 논리 보기에는 없음', async () => {
    await open('/model?area=a1&focus=e-ord');
    expect(document.querySelector('#n-e-ord .sysc')).toBeNull();
    fireEvent.click($('#lp [data-v="P"]')!);
    const go = $('#gate-go');
    if (go) fireEvent.click(go);
    await waitFor(() => expect(document.querySelector('#n-e-ord .sysc')!.textContent).toBe('시스템 컬럼 4 · REG_DT · REGR_ID · MDFCN_DT · MDFR_ID'));
    expect(document.querySelector('#n-e-ref .sysc')).toBeNull();
  });
  it('[TP5406-07] 이미 열린 모델 — 다른 탭이 세트를 바꿔 쓰면(crossTab state) 다시 읽어 노드가 새 세트를 따른다', async () => {
    const { f } = await open('/model?area=a1&focus=e-ord');
    fireEvent.click($('#lp [data-v="P"]')!);
    const go = $('#gate-go');
    if (go) fireEvent.click(go);
    await waitFor(() => expect(document.querySelector('#n-e-ord .sysc')!.textContent).toBe('시스템 컬럼 4 · REG_DT · REGR_ID · MDFCN_DT · MDFR_ID'));
    f.cols = { ...f.cols, cols: f.cols.cols.slice(0, -1), rev: f.cols.rev + 1 };
    const bc = new BroadcastChannel('neodb-cross-tab');
    bc.postMessage({ kind: 'state' });
    await waitFor(() => expect(document.querySelector('#n-e-ord .sysc')!.textContent).toBe('시스템 컬럼 3 · REG_DT · REGR_ID · MDFCN_DT'));
    bc.close();
  });
});
