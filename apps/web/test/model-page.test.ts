// @vitest-environment jsdom
// 모델 화면(SC-31) — 가짜 catalog + 메모리 포트로 영역 고르기 · 머리 · 권한(9계정) · 편집(엔터티 · 이름 · 속성 · 지움 · 메모 · 되돌리기) ·
// 포트 상태(저장 · 실패 · 잠김 · 끊김 · 접속자) · 자동 배치 · 표시 단계 · 밀도 · HTML 글자 · 300 넘음 띠.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { createElement } from 'react';
import { render } from '@testing-library/react';
import ELK from 'elkjs/lib/elk.bundled.js';
import { liveItems } from '@neodb/model-doc';
import type { DictSearchItem } from '@neodb/api-client';
import { renderApp } from './render';
import { area, fakeCatalog, sys } from './catalogServer';
import { meOf } from './fixtures';
import { installFlowFakes, makePerfSnapshot, resetFlowSize, sampleSnapshot, setFlowSize, useMemoryPort } from './modelFixtures';
import { setLayoutEngineFactory, type LayoutEngine } from '../src/pages/model/canvas/layout';
import { IeMarkers } from '../src/pages/model/canvas/markers';
import { SYS_RO as SYS_RO_MSG } from '../src/pages/model/system/SystemView';
import type { MemoryPortOptions } from '../src/pages/model/collabPort';
import { createRecoverStore, installRecoverStore, memoryKv } from '../src/pages/model/recover/store';
import { AREA_MOVED, AREA_MOVED_RO } from '../src/pages/model/ModelPage';

beforeAll(() => installFlowFakes());
let restores: Array<() => void> = [];
afterEach(() => {
  cleanup();
  resetFlowSize();
  restores.forEach((r) => r());
  restores = [];
  localStorage.clear();
  vi.useRealTimers();
});

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const loc = () => screen.getByTestId('location').textContent;
const toasts = () => [...document.querySelectorAll('#toasts .toast .tx')].map((t) => t.textContent);
const ERP = sys({ code: 'ERP', name: '통합ERP' });
const RQ = sys({ code: 'RQMS', name: '요구사항관리' });
const A1 = area({ id: 'a1', name: '인사관리', systemCode: 'ERP', version: { ver: 3, state: 'edit', baseVer: 2, rev: 1, work: null } });
const TERMS: DictSearchItem[] = [
  { id: 't1', name: '고객등급', abbr: 'CUST_GRD', description: '', domainName: '코드C2', kind: 'term', src: 'org', status: 'active', ver: 1 },
  { id: 't2', name: '고객등급명', abbr: 'CUST_GRD_NM', description: '', domainName: '명V100', kind: 'term', src: 'common', status: 'active', ver: 1 },
  // 도메인 없는 용어(상세 정상 · 연관 도메인 없음) · 상세 조회가 실패하는 용어(TP2406R1-03)
  { id: 't3', name: '거래구분', abbr: 'TRD_SE', description: '', domainName: null, kind: 'term', src: 'org', status: 'active', ver: 1 },
  { id: 't4', name: '거래코드', abbr: 'TRD_CD', description: '', domainName: '코드C2', kind: 'term', src: 'org', status: 'active', ver: 1 },
];

type OpenOpts = {
  port?: MemoryPortOptions;
  areas?: ReturnType<typeof area>[];
  systems?: ReturnType<typeof sys>[];
  setup?: (f: ReturnType<typeof fakeCatalog>) => void;
  strict?: boolean;
  /** 엔터티 용어 검색 응답을 늦출 때 — 이 약속이 풀릴 때 응답 */
  entityGate?: Promise<void>;
  /** 검색어마다 엔터티 용어 응답을 늦출 때(TP2406R1-01) */
  entityDelay?: (q: string) => Promise<void> | undefined;
  /** 도메인 상세 응답을 늦출 때(id마다 — TP2406R1-02) */
  domainDelay?: (id: string) => Promise<void> | undefined;
  /** 용어 상세 조회 실패(500)로 둘 용어 id — 바꾸면 다음 요청부터 반영 */
  failTerms?: Set<string>;
  /** 도메인 상세 조회 실패(500)로 둘 도메인 id — domainDelay 뒤에 본다(TP2406c-R3-01) */
  failDomains?: Set<string>;
  /** 속성 용어 검색 응답을 늦출 때(검색어마다 — TP2406R2-02) */
  termDelay?: (q: string) => Promise<void> | undefined;
  /** 서버 표준 판정(std-align) 속성 행 — 부를 때마다 지금 값(F-759) */
  std?: () => Array<{ itemId: string; entityId: string; s: string }>;
  /** 속성 용어 검색 요청을 볼 때(검색어 · 취소 신호 — F-770) */
  termSeen?: (q: string, signal: AbortSignal | null | undefined) => void;
};
const ENT_TERMS: DictSearchItem[] = [
  { id: 'et1', name: '배송기본', abbr: 'DLV_B', description: '', domainName: null, kind: 'entity-term', src: 'org', status: 'active', ver: 1 },
  { id: 'et2', name: '배송이력', abbr: 'DLV_H', description: '', domainName: null, kind: 'entity-term', src: 'org', status: 'active', ver: 1 },
  { id: 'et3', name: '배송폐기', abbr: 'DLV_X', description: '', domainName: null, kind: 'entity-term', src: 'org', status: 'retired', ver: 2 },
];
const DOMAIN_OF: Record<string, string> = { t1: 'd-code2', t2: 'd-name100', t4: 'd-code2' };
const DOMAINS: Record<string, { dataType: string; length: number | null; scale: number | null; security?: Record<string, unknown>; target?: string }> = { 'd-code2': { dataType: 'C', length: 2, scale: null }, 'd-name100': { dataType: 'V', length: 100, scale: null } };
/** 속성 탭 도메인 목록(kind=domain 검색 — TPG6F08-04) */
const DOM_ITEMS: DictSearchItem[] = [{ id: 'd-name100', name: '명V100', abbr: '', description: '', domainName: null, kind: 'domain', src: 'org', status: 'active', ver: 1 }];
async function open(path: string, who = 'tmod', o: OpenOpts = {}) {
  const mp = useMemoryPort({ seed: sampleSnapshot(), ...o.port });
  restores.push(mp.restore);
  const f = fakeCatalog(meOf(who), o.systems ?? [ERP, RQ], o.areas ?? [area({ id: 'a0', systemCode: 'ERP', name: '보관', off: true }), A1, area({ id: 'r1', systemCode: 'RQMS', name: '요구사항' })]);
  o.setup?.(f);
  const base = f.responder;
  const responder: typeof base = async (url, init) => {
    const u = new URL(url, 'http://x');
    if (o.std && u.pathname.endsWith('/std-align'))
      return { status: 200, body: { head: { state: 'fresh', basis: null, stale: false }, items: o.std().map((x) => ({ ...x, kind: 'attr', st: x.s, code: 'X', cand: null, gone: false, xt: null })), nextCursor: null } };
    if (u.pathname === '/api/v1/dictionary/search') {
      const q = u.searchParams.get('q') ?? '';
      const kind = u.searchParams.get('kind');
      if (kind === 'domain') return { status: 200, body: { items: DOM_ITEMS, mode: 'all', nextCursor: null, total: DOM_ITEMS.length } };
      if (kind === 'entity-term' && o.entityGate) await o.entityGate;
      if (kind === 'entity-term') await o.entityDelay?.(q);
      else {
        o.termSeen?.(q, init?.signal);
        await o.termDelay?.(q);
      }
      const items = kind === 'entity-term' ? ENT_TERMS.filter((t) => t.name.includes(q)) : TERMS.filter((t) => t.name.includes(q));
      return { status: 200, body: { items, mode: 'contains', nextCursor: null, total: items.length } };
    }
    // 용어 상세 → 연관 도메인 → 도메인 상세(타입 · 길이 · 소수점 — TP2406-07)
    const seg = u.pathname.split('/'); // ['', 'api', 'v1', 'dictionary', kind, id]
    if (seg.length === 6 && seg[3] === 'dictionary' && (seg[4] === 'term' || seg[4] === 'domain')) {
      const id = decodeURIComponent(seg[5]!);
      if (seg[4] === 'term' && o.failTerms?.has(id)) return { status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } };
      if (seg[4] === 'term' && id === 't3') return { status: 200, body: { id, kind: 'term', relations: { domain: null } } };
      if (seg[4] === 'domain') await o.domainDelay?.(id);
      if (seg[4] === 'domain' && o.failDomains?.has(id)) return { status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } };
      if (seg[4] === 'term') return DOMAIN_OF[id] ? { status: 200, body: { id, kind: 'term', relations: { domain: { id: DOMAIN_OF[id], name: DOMAIN_OF[id], abbr: '', kind: 'domain' } } } } : { status: 404, body: { code: 'NOT_FOUND', message: 'x' } };
      const d = DOMAINS[id];
      return d ? { status: 200, body: { id, kind: 'domain', ...(d.target ? { scope: 'system', targetSystem: d.target } : { scope: 'common', targetSystem: null }), domain: d } } : { status: 404, body: { code: 'NOT_FOUND', message: 'x' } };
    }
    return base(url, init);
  };
  const view = renderApp(path, responder, undefined, undefined, { strict: o.strict });
  return { f, view, control: mp.control };
}
const ready = () => waitFor(() => expect($('#world .react-flow__node') ?? $('#cv-start')).toBeTruthy());
const docOf = (c: { session: { doc: import('yjs').Doc } | null }) => c.session!.doc;
const node = (id: string) => $(`#n-${id}`)!;
const cv = () => $('#cv')!;
const key = (k: string, o: Record<string, unknown> = {}) => fireEvent.keyDown(cv(), { key: k, ...o });

describe('주소 · 머리(SC-31)', () => {
  it('[BH-model-001][SC-31] area 없음 = 편집할 수 있는 첫 영역(보관함 영역 건너뜀)', async () => {
    await open('/model', 'tmod');
    await waitFor(() => expect(loc()).toBe('/model?area=a1'));
  });
  // F-469: 모르는 영역 = 404는 기관 전체 조회 계정만(범위 제한 계정 tmod는 403 — 아래 '없는 영역 판정')
  it('[BH-model-001] 모르는 area = 첫 영역으로(기관 전체 조회 계정)', async () => {
    await open('/model?area=zz', 'tmodin');
    await waitFor(() => expect(loc()).toBe('/model?area=a1'));
  });
  it('[BH-model-025][BH-model-028][BH-model-024][BH-model-026] 머리 — 영역 이름 · 브라우저 제목 · 버전 배지 · 경로 · 영역 화면', async () => {
    await open('/model?area=a1');
    await ready();
    expect($('h1')!.textContent).toBe('인사관리');
    expect(document.title).toBe('모델 · 인사관리 · NeoDB');
    expect($('#ver')!.textContent).toBe('v3 · 작업 중');
    expect($('#ver')!.title).toBe('v2 확정본 기준');
    expect($('#crumb-sys')!.getAttribute('href')).toBe('/system?system=ERP');
    const anav = $('.anav')!;
    expect(within(anav).getByRole('link', { name: '모델' }).getAttribute('aria-current')).toBe('page');
    expect(within(anav).getByRole('link', { name: 'DDL' }).getAttribute('href')).toBe('/ddl?area=a1');
  });
  it('[BH-model-039][BH-model-040][BH-model-041][BH-model-044] [⋯] 메뉴 — 첫 항목 포커스 · 가져오기 두 링크 · 비교 항목 없음 · Esc 닫힘', async () => {
    await open('/model?area=a1');
    await ready();
    const btn = screen.getByRole('button', { name: '더 보기' });
    fireEvent.click(btn);
    const first = screen.getByRole('menuitem', { name: '모델 엑셀 가져오기' });
    expect(document.activeElement).toBe(first);
    expect(first.getAttribute('href')).toBe('/import-excel?area=a1');
    expect(screen.getByRole('menuitem', { name: 'DDL 가져오기' }).getAttribute('href')).toBe('/import?area=a1');
    expect(screen.queryByRole('menuitem', { name: /비교/ })).toBeNull();
    fireEvent.keyDown(first, { key: 'Escape' });
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(btn);
  });
  it('[BH-model-009] ?focus=&attr= — 선택 · 패널 · 속성 행 강조', async () => {
    await open('/model?area=a1&focus=e-cust&attr=2');
    await ready();
    await waitFor(() => expect(node('e-cust').className).toContain('sel'));
    expect($('#rp-title')!.textContent).toBe('고객');
    expect($('tr[data-a="a-cnm"]')!.className).toBe('hl');
    expect($('#sel-info')!.textContent).toBe('선택: 고객');
  });
  // T-P2-G6F35: 목업 app.js 3424 ~ 3433(dbm-canvas-select — ai가 있으면 그 엔터티를 펼치고 ‘|a:’ 속성 행을 고름)
  it('[BH-model-264] 속성을 고르면 모델 트리가 그 엔터티를 펼쳐 그 속성 행을 선택 · 다른 속성으로 옮기면 따라감 · 엔터티만 고르면 엔터티 행', async () => {
    await open('/model?area=a1&focus=e-cust&attr=2');
    await ready();
    const selRow = () => [...document.querySelectorAll<HTMLElement>('[role="tree"] [role="treeitem"][aria-selected="true"]')];
    await waitFor(() => expect(selRow().map((r) => r.dataset.k)).toEqual(['a:a-cnm']));
    expect(selRow()[0]!.textContent).toContain('고객명');
    fireEvent.keyDown($('tr[data-a="a-cnm"]')!, { key: 'ArrowDown' });
    await waitFor(() => expect(selRow().map((r) => r.dataset.k)).toEqual([`a:${$('tr.hl')!.dataset.a}`]));
    expect($('tr.hl')!.dataset.a).not.toBe('a-cnm');
    cleanup();
    await open('/model?area=a1&focus=e-cust');
    await ready();
    await waitFor(() => expect(selRow().map((r) => r.dataset.k)).toEqual(['e:e-cust']));
  });
  // F-469: 403을 직접 주입하지 않는다 — 가짜 catalog가 실제 areaGate(lookupDenyCode)처럼 판정한다(tmod = 외주 · 담당 ERP → RQMS 영역은 범위 밖)
  // D-070 3(G6F09): 범위 밖(403)도 없는 영역(404)과 같은 처리 — 오류 화면 대신 첫 영역 + 안내(존재를 구분해 보이지 않음)
  it('[BH-model-001][D-070] 조회 범위 밖 영역 = 편집할 수 있는 첫 영역 + 안내 토스트', async () => {
    await open('/model?area=r1', 'tmod');
    await waitFor(() => expect(loc()).toBe('/model?area=a1'));
    await waitFor(() => expect(toasts()).toContain(AREA_MOVED));
  });
});

describe('없는 영역 판정(F-469 — 실제 areaGate와 같게)', () => {
  it('[F-469][BH-model-001] 범위 제한 계정(tmod 외주)이 모르는 영역 uuid를 열면 서버는 403(존재를 알리지 않음) — 화면은 범위 밖과 같게 첫 영역 + 안내', async () => {
    let f!: ReturnType<typeof fakeCatalog>;
    await open('/model?area=00000000-0000-4000-8000-000000000000', 'tmod', { setup: (x) => (f = x) });
    expect(((await f.responder('/api/v1/areas/00000000-0000-4000-8000-000000000000', { method: 'GET' })) as { status: number }).status).toBe(403);
    await waitFor(() => expect(loc()).toBe('/model?area=a1'));
    await waitFor(() => expect(toasts()).toContain(AREA_MOVED));
  });
  it('[F-469][BH-model-001] 감리(taud)도 모르는 영역은 오류 화면이 아니라 볼 수 있는 첫 영역', async () => {
    await open('/model?area=00000000-0000-4000-8000-000000000000', 'taud');
    await waitFor(() => expect(loc()).toMatch(/^\/model\?area=/));
    expect(loc()).not.toContain('/error');
  });
  it('[D-070][BH-model-001][TPG6F09-06] 편집할 수 있는 영역이 없는 계정(taud) — 볼 수 있는 첫 영역(a1)으로 · 조회 전용 · 안내는 조회 전용 문구', async () => {
    await open('/model?area=00000000-0000-4000-8000-000000000000', 'taud', { areas: [A1, area({ id: 'r1', systemCode: 'RQMS', name: '요구사항' })] });
    await waitFor(() => expect(loc()).toBe('/model?area=a1'));
    await waitFor(() => expect(toasts()).toContain(AREA_MOVED_RO));
    expect(toasts()).not.toContain(AREA_MOVED);
    await waitFor(() => expect($('#savest')!.textContent).toBe('조회 전용'));
  });
  it('[F-469][BH-model-001] 기관 전체 조회 계정(tmodin 내부)이 모르는 영역 uuid를 열면 404 → 모르는 영역 = 편집할 수 있는 첫 영역 · 담당 밖 시스템 영역도 열림', async () => {
    const UNKNOWN = '00000000-0000-4000-8000-000000000000';
    let f!: ReturnType<typeof fakeCatalog>;
    await open(`/model?area=${UNKNOWN}`, 'tmodin', { setup: (x) => (f = x) });
    await waitFor(() => expect(loc()).toBe('/model?area=a1'));
    expect(((await f.responder(`/api/v1/areas/${UNKNOWN}`, { method: 'GET' })) as { status: number }).status).toBe(404);
    cleanup();
    await open('/model?area=r1', 'tmodin');
    await ready();
    expect(loc()).toBe('/model?area=r1');
  });
});

describe('권한 — 9계정(R-17)', () => {
  it.each(['tmod', 'tbiz', 'tmulti'])('[BH-model-095][R-17] %s = 편집 도구가 보이고 눌림', async (who) => {
    await open('/model?area=a1', who);
    await ready();
    expect(screen.getByRole('button', { name: /엔터티/ }).getAttribute('aria-disabled')).toBeNull();
    expect($('#b-undo')).toBeTruthy();
    expect($('#savest')!.textContent).toMatch(/^저장됨\(서버\)/);
  });
  it.each(['tda', 'town', 'taud', 'tview', 'tadm'])('[BH-model-096][BH-model-128][BH-model-037][R-17] %s = 편집 도구 숨김 · 띠 없음 · 머리 ‘조회 전용’ + 이유', async (who) => {
    await open('/model?area=a1', who);
    await ready();
    expect(screen.queryByRole('button', { name: /엔터티/ })).toBeNull();
    for (const id of ['b-layout', 'b-undo', 'b-redo']) expect($(`#${id}`)).toBeNull();
    expect($('#ban-view')).toBeNull();
    expect($('#savest')!.textContent).toBe('조회 전용');
    expect($('#savest')!.title).toMatch(/^조회 전용 — 모델 편집은 모델러 · 업무 담당자 역할만 할 수 있습니다 · 지금 역할: /);
  });
  it('[BH-model-095][BH-model-127][BH-model-432][T-P2-407f D6] tmodin이 담당 밖 시스템 = 흐리게 + 툴팁 이유 · 띠 + 요청 링크 · 눌러도 이유 토스트', async () => {
    await open('/model?area=r1', 'tmodin');
    await ready();
    const b = $('#b-layout')!;
    expect(b.getAttribute('aria-disabled')).toBe('true');
    expect(b.title).toBe('자동 배치 — 담당 시스템이 아니라 편집할 수 없습니다');
    await waitFor(() => expect($('#ban-view')!.textContent).toContain('조회 전용 — 내 담당 시스템(통합ERP)에 요구사항관리가 없습니다.'));
    expect(within($('#ban-view')!).getByRole('link', { name: '담당 시스템 추가 요청' }).getAttribute('href')).toBe('/mypage?req=sys&sys=RQMS');
    fireEvent.click(b);
    await waitFor(() => expect(toasts()).toContain('담당 시스템에 요구사항관리가 없어 조회만 할 수 있습니다'));
    expect($('[role="dialog"]')).toBeNull();
  });
  it('[F-600] 안내 띠 순서 = 목업 BAN(연결 끊김 → 조회 전용) — 끊김 띠가 조회 전용 띠보다 위', async () => {
    const { control } = await open('/model?area=r1', 'tmodin');
    await ready();
    await waitFor(() => expect($('#ban-view')).toBeTruthy());
    act(() => control.setConn('offline'));
    await waitFor(() => expect($('#ban-off')).toBeTruthy());
    const ids = [...document.querySelectorAll('.banner[id^="ban-"]')].map((b) => b.id);
    expect(ids.indexOf('ban-off')).toBeGreaterThanOrEqual(0);
    expect(ids.indexOf('ban-off')).toBeLessThan(ids.indexOf('ban-view'));
  });
  it('[BH-model-003][BH-model-095] 사용 중지 영역 — 열 때 토스트 · 도구 흐리게(이유)', async () => {
    await open('/model?area=a0', 'tmod');
    await ready();
    await waitFor(() => expect(toasts()).toContain('사용 중지한 업무 영역입니다 — 조회 전용 · 다시 쓰려면 시스템 홈 보관함에서 [다시 사용]'));
    expect($('#b-layout')!.title).toBe('자동 배치 — 사용 중지한 업무 영역이라 편집할 수 없습니다');
  });
  it('[BH-model-097][BH-model-430][BH-model-037] 확정본 = 흐리게 · ‘v3 확정본 · 조회 전용’ · 키보드 편집도 이유 토스트', async () => {
    await open('/model?area=a1', 'tmod', { areas: [{ ...A1, version: { ver: 3, state: 'confirmed', baseVer: 2, rev: 1, work: null } }] });
    await ready();
    expect($('#savest')!.textContent).toBe('v3 확정본 · 조회 전용');
    expect($('#b-undo')!.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(node('e-cust'));
    key('Delete');
    await waitFor(() => expect(toasts()).toContain('확정본은 고칠 수 없습니다 — [v4 작업 시작]으로 다음 작업 버전을 여세요'));
    expect($('[role="dialog"]')).toBeNull();
  });
  it('[BH-model-480] 편집할 수 없는 사용자의 빈 모델 = 시작 단추 없이 안내만', async () => {
    await open('/model?area=a1', 'tview', { port: { seed: sampleSnapshot({ entities: [], relations: [], views: [], memos: [] }) } });
    await ready();
    expect($('#cv-start')!.textContent).toBe('아직 엔터티가 없습니다');
  });
});

describe('편집 — 엔터티 · 속성 · 메모 · 되돌리기', () => {
  it('[BH-model-479][BH-model-088][BH-model-150][BH-model-153][LG-R02] 빈 모델 시작 → [직접 그리기] · Enter = 가운데 · 이름 확정 = 엔터티 1건 + 식별자 입력 행', async () => {
    const { control } = await open('/model?area=a1', 'tmod', { port: { seed: sampleSnapshot({ entities: [], relations: [], views: [], memos: [] }) } });
    await ready();
    expect($('#cv-start')!.textContent).toContain('아직 엔터티가 없습니다 — 어떻게 시작할까요?');
    expect(screen.getByRole('link', { name: '모델 엑셀로 시작' }).getAttribute('href')).toBe('/import-excel?area=a1');
    fireEvent.click(screen.getByRole('button', { name: '직접 그리기' }));
    expect($('#hint')!.textContent).toBe('엔터티를 놓을 곳을 클릭하세요 · Enter = 보이는 곳 가운데 · Esc 취소');
    key('Enter');
    const inp = await waitFor(() => screen.getByRole('combobox', { name: '엔터티 이름' }));
    fireEvent.change(inp, { target: { value: '배송' } });
    fireEvent.keyDown(inp, { key: 'Enter' });
    await waitFor(() => expect(liveItems(docOf(control)).entities.map((e) => e.name)).toEqual(['배송']));
    expect(toasts()).toContain('‘배송’ 엔터티를 만들었습니다 — 식별자를 입력하세요 · 엔터티 용어는 [표준 맞추기]에서 신청합니다');
    expect(screen.getByPlaceholderText('식별자 입력 · Enter')).toBeTruthy();
    expect($('#cv-start')).toBeNull();
  });
  it('[BH-model-151][BH-model-154] 사전 엔터티 용어 = 물리명 채움 · 빈 이름 = 추가 취소', async () => {
    const { control } = await open('/model?area=a1');
    await ready();
    fireEvent.doubleClick($('.react-flow__pane')!);
    let inp = await waitFor(() => screen.getByRole('combobox', { name: '엔터티 이름' }));
    fireEvent.keyDown(inp, { key: 'Enter' });
    await waitFor(() => expect(toasts()).toContain('엔터티 추가를 취소했습니다'));
    fireEvent.doubleClick($('.react-flow__pane')!);
    inp = await waitFor(() => screen.getByRole('combobox', { name: '엔터티 이름' }));
    fireEvent.change(inp, { target: { value: '배송기본' } });
    fireEvent.keyDown(inp, { key: 'Enter' });
    await waitFor(() => expect(liveItems(docOf(control)).entities.find((e) => e.name === '배송기본')?.phys).toBe('DLV_B'));
    expect(toasts()).toContain('엔터티 용어 ‘배송기본’을 적용했습니다 · DLV_B — 식별자를 입력하세요');
  });
  it('[BH-model-157][BH-model-158][BH-model-159][BH-model-160][BH-model-069] F2 이름 바꾸기 · Esc 되돌림 · 조합 중 Enter 무시 · 선택 글', async () => {
    const { control } = await open('/model?area=a1');
    await ready();
    fireEvent.click(node('e-cust'));
    expect($('#sel-info')!.textContent).toBe('선택: 고객');
    key('F2');
    let inp = screen.getByRole('combobox', { name: '엔터티 이름' }) as HTMLInputElement;
    expect(inp.value).toBe('고객');
    fireEvent.change(inp, { target: { value: '회원' } });
    fireEvent.keyDown(inp, { key: 'Escape' });
    expect(liveItems(docOf(control)).entities[0]!.name).toBe('고객');
    key('F2');
    inp = screen.getByRole('combobox', { name: '엔터티 이름' }) as HTMLInputElement;
    fireEvent.change(inp, { target: { value: '회원' } });
    fireEvent.keyDown(inp, { key: 'Enter', isComposing: true, keyCode: 229 });
    expect(liveItems(docOf(control)).entities[0]!.name).toBe('고객');
    fireEvent.keyDown(inp, { key: 'Enter' });
    expect(liveItems(docOf(control)).entities[0]!.name).toBe('회원');
    expect(toasts()).toContain('이름을 바꿨습니다 · 엔터티 용어를 다시 확인합니다');
  });
  it('[BH-model-161][BH-model-163][BH-model-164][BH-model-165][BH-model-171][BH-model-172] 속성 추가 — 자동완성 ↑↓ · 용어 적용 · 다음 행 이어 열림 · Esc 버림', async () => {
    const { control } = await open('/model?area=a1');
    await ready();
    fireEvent.click(node('e-ord'));
    key('Enter');
    let inp = screen.getByRole('combobox', { name: '속성 이름' });
    fireEvent.change(inp, { target: { value: '고객등' } });
    await waitFor(() => expect(within(screen.getByRole('listbox', { name: '용어 제안' })).getAllByRole('option')[0]!.textContent).toContain('고객등급'));
    expect(within(screen.getByRole('listbox', { name: '용어 제안' })).getAllByRole('option').map((o) => o.textContent)).toContain('단어 후보 등록 — ‘고객등’');
    fireEvent.keyDown(inp, { key: 'Enter' });
    const ord = () => liveItems(docOf(control)).entities.find((e) => e.id === 'e-ord')!;
    await waitFor(() => expect(ord().attrs.at(-1)).toMatchObject({ name: '고객등급', phys: 'CUST_GRD', dom: '코드C2', type: 'C', len: 2, scale: null }));
    expect(toasts()).toContain('‘고객등급’ 용어를 적용했습니다 · CUST_GRD · C(2)');
    inp = screen.getByRole('combobox', { name: '속성 이름' });
    fireEvent.keyDown(inp, { key: 'Escape' });
    expect(screen.queryByRole('combobox', { name: '속성 이름' })).toBeNull();
    expect(ord().attrs).toHaveLength(3);
  });
  describe('용어 적용 토스트의 도메인 보안 속성(목업 model.html 1716)', () => {
    const PII = ' · 도메인 보안 속성(개인정보) 상속';
    const sec = (o: Record<string, unknown>) => ({ personal: true, encrypted: false, encryptMethod: '', privacyKind: 'general', privacyBasis: '', ...o });
    const base = { ...DOMAINS['d-code2']! };
    afterEach(() => {
      DOMAINS['d-code2'] = { ...base };
    });
    /** e-ord에 ‘고객등급’을 더하거나(at 없음) 속성 at의 이름을 바꿔 적용한 뒤의 토스트 */
    async function apply(d: Partial<(typeof DOMAINS)[string]>, at?: string) {
      DOMAINS['d-code2'] = { ...base, ...d };
      await open('/model?area=a1');
      await ready();
      if (at) fireEvent.doubleClick(node('e-ord').querySelector(`[data-a="${at}"]`)!);
      else {
        fireEvent.click(node('e-ord'));
        key('Enter');
      }
      const inp = screen.getByRole('combobox', { name: '속성 이름' });
      fireEvent.change(inp, { target: { value: '고객등급' } });
      await waitFor(() => expect(within(screen.getByRole('listbox', { name: '용어 제안' })).getAllByRole('option')[0]!.textContent).toContain('CUST_GRD'));
      fireEvent.keyDown(inp, { key: 'Enter' });
      await waitFor(() => expect(toasts().join('\n')).toContain('‘고객등급’ 용어를 적용했습니다'));
      return toasts().join('\n');
    }
    it.each([
      ['일반 개인정보(암호화 없음)', sec({})],
      ['고유식별정보 · 양방향', sec({ privacyKind: 'unique', encrypted: true, encryptMethod: '양방향' })],
      ['구분이 없는 옛 개인정보', sec({ privacyKind: undefined })],
    ])('[BH-model-165] %s 도메인 — 약어 뒤에 ‘도메인 보안 속성(개인정보) 상속’', async (_n, security) => {
      expect(await apply({ security })).toContain(`‘고객등급’ 용어를 적용했습니다 · CUST_GRD${PII} · C(2)`);
    });
    it.each([
      ['보안 속성 없음', { security: sec({ personal: false, privacyKind: 'none' }) }],
      ['개인정보가 아닌 암호화만', { security: sec({ personal: false, privacyKind: 'none', encrypted: true, encryptMethod: '양방향' }) }],
      ['다른 시스템 전용 도메인(이 모델은 상속하지 않음)', { security: sec({}), target: 'RQMS' }],
    ])('[BH-model-165] %s — 개인정보 문구 없음', async (_n, d) => {
      const t = await apply(d);
      expect(t).toContain('‘고객등급’ 용어를 적용했습니다 · CUST_GRD · C(2)');
      expect(t).not.toContain('개인정보');
    });
    it('[BH-model-165][BH-model-166] FK 속성 — 용어의 보안 속성을 상속하지 않으므로 개인정보 문구 없이 ‘FK라 타입·도메인·보안 속성은 부모를 따릅니다’(목업 1717 — F-1294)', async () => {
      const t = await apply({ security: sec({}) }, 'a-ocno');
      expect(t).toContain('· CUST_GRD · FK라 타입·도메인·보안 속성은 부모를 따릅니다');
      expect(t).not.toContain(PII);
    });
  });
  it('[BH-model-169][BH-model-162][BH-model-173] 그대로 입력 = 미준수 토스트 · 행 두 번 클릭 = 이름 칸(바꾸지 않으면 그대로)', async () => {
    const { control } = await open('/model?area=a1');
    await ready();
    fireEvent.click(node('e-ord'));
    key('Insert');
    const inp = screen.getByRole('combobox', { name: '속성 이름' });
    fireEvent.change(inp, { target: { value: '배송메모' } });
    fireEvent.keyDown(inp, { key: 'Enter', shiftKey: true });
    expect(toasts()).toContain('용어 없이 입력했습니다 — 미준수로 집계됩니다');
    expect(screen.queryByRole('combobox', { name: '속성 이름' })).toBeNull();
    const before = liveItems(docOf(control));
    fireEvent.doubleClick(node('e-ord').querySelector('[data-a="a-ono"]')!);
    const ren = screen.getByRole('combobox', { name: '속성 이름' }) as HTMLInputElement;
    expect(ren.value).toBe('주문번호');
    fireEvent.keyDown(ren, { key: 'Enter' });
    expect(liveItems(docOf(control))).toEqual(before);
  });
  it('[BH-model-216][BH-model-218][BH-model-512][BH-model-513][BH-model-219] Delete = 확인 창(관계 수 · FK 목록 · 두 선택 · 되돌리기 안내) · FK도 삭제 · Esc = 그대로', async () => {
    const { control } = await open('/model?area=a1');
    await ready();
    fireEvent.click(node('e-cust'));
    key('Delete');
    let dlg = screen.getByRole('dialog');
    expect(within(dlg).getByRole('heading').textContent).toBe('‘고객’을 삭제할까요?');
    expect(dlg.textContent).toContain('함께 지워질 관계 1개');
    expect(dlg.textContent).toContain('주문.고객번호');
    expect(dlg.textContent).toContain('되돌리기 — 이 버전을 확정하기 전까지 지운 항목(트리 · 더 보기)에서 같은 id로 되살릴 수 있습니다');
    expect((within(dlg).getByRole('radio', { name: '일반 속성으로 남기기 · 기본' }) as HTMLInputElement).checked).toBe(true);
    expect(document.activeElement).toBe(within(dlg).getByRole('button', { name: '삭제' }));
    fireEvent.keyDown(dlg, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(liveItems(docOf(control)).entities).toHaveLength(3);
    key('Delete');
    dlg = screen.getByRole('dialog');
    fireEvent.click(within(dlg).getByRole('radio', { name: 'FK 속성도 삭제' }));
    fireEvent.click(within(dlg).getByRole('button', { name: '삭제' }));
    const it2 = liveItems(docOf(control));
    expect(it2.entities.map((e) => e.id)).toEqual(['e-ord', 'e-prod']);
    expect(it2.entities[0]!.attrs.map((a) => a.id)).toEqual(['a-ono']);
    expect(toasts()).toContain('‘고객’을 삭제했습니다 · 관계 1 · FK 1 삭제');
    expect(node('e-cust')).toBeNull();
  });
  it('[BH-model-118][BH-model-119][BH-model-120] 되돌리기 · 다시 실행 · 토스트 [실행 취소]는 마지막 편집일 때만', async () => {
    const { control } = await open('/model?area=a1');
    await ready();
    fireEvent.click($('#b-undo')!);
    expect(toasts()).toContain('되돌릴 내 편집이 없습니다');
    fireEvent.click(node('e-cust'));
    key('Delete');
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '삭제' }));
    const undoBtn = () => screen.getAllByRole('button', { name: '실행 취소' }).at(-1)!;
    const btn = undoBtn();
    fireEvent.click(node('e-ord'));
    key('F2');
    const inp = screen.getByRole('combobox', { name: '엔터티 이름' });
    fireEvent.change(inp, { target: { value: '주문서' } });
    fireEvent.keyDown(inp, { key: 'Enter' });
    fireEvent.click(btn);
    expect(toasts()).toContain('이후에 다른 편집이 있어 이 작업만 따로 되돌릴 수 없습니다 — Ctrl+Z로 차례대로 되돌리세요');
    key('z', { ctrlKey: true });
    expect(toasts()).toContain('내 편집 1건을 되돌렸습니다 · 다른 사람의 편집은 그대로입니다');
    expect(liveItems(docOf(control)).entities.find((e) => e.id === 'e-ord')!.name).toBe('주문');
    key('y', { ctrlKey: true });
    expect(toasts()).toContain('되돌린 편집을 다시 실행했습니다');
    expect(liveItems(docOf(control)).entities.find((e) => e.id === 'e-ord')!.name).toBe('주문서');
  });
  it('[BH-model-093][BH-model-211][BH-model-212][BH-model-214] 메모 도구 · 본문 저장 · × 지움', async () => {
    const { control } = await open('/model?area=a1');
    await ready();
    key('m');
    expect($('#hint')!.textContent).toBe('메모를 놓을 곳을 클릭하세요');
    fireEvent.click($('.react-flow__pane')!);
    await waitFor(() => expect(liveItems(docOf(control)).memos).toHaveLength(2));
    // 211 — 새 메모 머리 ‘메모 · <내 이름>’(목업 model.html 636 · 1905 by: ME.name) — 작성자는 문서 메모 by 칸에
    const made = liveItems(docOf(control)).memos.find((m) => m.id !== 'm-1')!;
    expect(made.by).toBe(meOf('tmod').name);
    expect($(`#m-${made.id} .mh`)!.textContent).toContain(`메모 · ${meOf('tmod').name}`);
    const body = within($('#m-m-1')!).getByRole('textbox', { name: '메모 본문' });
    fireEvent.change(body, { target: { value: '검토 메모 수정' } });
    fireEvent.blur(body);
    expect(liveItems(docOf(control)).memos.find((m) => m.id === 'm-1')!.text).toBe('검토 메모 수정');
    fireEvent.click(within($('#m-m-1')!).getByRole('button', { name: '메모 삭제' }));
    expect(toasts()).toContain('메모를 삭제했습니다 · Ctrl+Z');
    expect(liveItems(docOf(control)).memos.find((m) => m.id === 'm-1')).toBeUndefined();
  });
  it('[BH-model-087][BH-model-226][BH-model-228] V · Esc = 선택 도구 · 한 글자 단축키를 끈 사용자는 동작 안 함', async () => {
    await open('/model?area=a1');
    await ready();
    key('e');
    expect(cv().className).toContain('tool-entity');
    key('Escape');
    expect(cv().className).toContain('tool-select');
    localStorage.setItem('neodb-single-keys', '0');
    key('e');
    expect(cv().className).toContain('tool-select');
  });
  it('[BH-model-221][BH-model-224][BH-model-220] 방향키 = 가까운 엔터티로 · 없으면 읽기 글 · Shift+2 선택 없음 안내 · 탭은 엔터티 하나에', async () => {
    await open('/model?area=a1');
    await ready();
    expect(node('e-cust').tabIndex).toBe(0);
    expect(node('e-ord').tabIndex).toBe(-1);
    key('@', { shiftKey: true, code: 'Digit2' });
    expect(toasts()).toContain('맞출 엔터티를 먼저 고르세요 · 전체 맞춤은 Shift+1');
    fireEvent.focus(node('e-cust'));
    expect(node('e-cust').className).toContain('sel');
    key('ArrowRight');
    expect(node('e-ord').className).toContain('sel');
    key('ArrowRight');
    expect($('#cv-live')!.textContent).toBe('오른쪽에 엔터티가 없습니다');
  });
  it('[BH-model-222][BH-model-140] Shift+방향키 = 16px 옮김(갱신 1건)', async () => {
    const { control } = await open('/model?area=a1');
    await ready();
    fireEvent.click(node('e-cust'));
    key('ArrowRight', { shiftKey: true });
    expect(liveItems(docOf(control)).views[0]!.pos.find((p) => p.entity === 'e-cust')).toEqual({ entity: 'e-cust', x: 56, y: 40 });
  });
  it('[BH-model-497] HTML 같은 글자는 글자 그대로(해석 안 함)', async () => {
    const evil = '<img src=x onerror=alert(1)>';
    const s = sampleSnapshot();
    s.entities[0]!.name = evil;
    s.entities[0]!.attrs[1]!.name = evil;
    s.memos[0]!.text = evil;
    await open('/model?area=a1', 'tmod', { port: { seed: s } });
    await ready();
    expect(node('e-cust').querySelector('.title')!.textContent).toBe(evil);
    expect(node('e-cust').textContent).toContain(evil);
    expect(document.querySelector('#world img')).toBeNull();
  });
});

describe('속성 표(우측 패널 — LG-R01)', () => {
  it('[BH-model-251][BH-model-264][BH-model-266][BH-model-267][BH-model-261][BH-model-260] 열 · ↑↓ 선택 · Alt+↓ 순서 · N 필수 · PK 필수 잠김 이유', async () => {
    const { control } = await open('/model?area=a1&focus=e-cust&attr=2');
    await ready();
    await waitFor(() => expect($('tr[data-a="a-cnm"]')!.className).toBe('hl'));
    const row = (id: string) => $(`tr[data-a="${id}"]`)!;
    expect(row('a-cno').textContent).toContain('CUST_NO');
    expect((within(row('a-cno')).getByRole('checkbox', { name: '고객번호 필수' }) as HTMLInputElement).disabled).toBe(true);
    expect(within(row('a-cno')).getByRole('checkbox', { name: '고객번호 필수' }).title).toBe('PK는 항상 필수입니다');
    fireEvent.keyDown(row('a-cnm'), { key: 'n' });
    expect(liveItems(docOf(control)).entities[0]!.attrs[1]!.nn).toBe(true);
    fireEvent.keyDown(row('a-cnm'), { key: 'ArrowDown', altKey: true });
    expect(liveItems(docOf(control)).entities[0]!.attrs.map((a) => a.id)).toEqual(['a-cno', 'a-amt', 'a-cnm']);
    fireEvent.keyDown(row('a-cnm'), { key: 'ArrowDown', altKey: true });
    expect(toasts()).toContain('일반 속성은 일반 속성끼리 순서를 바꿉니다 — 맨 아래입니다');
    fireEvent.keyDown(row('a-cnm'), { key: 'ArrowUp' });
    expect(row('a-amt').className).toBe('hl');
  });
  it('[BH-model-269][BH-model-274] 영향 없는 속성 Delete = 바로 지움 + [실행 취소] · FK 속성은 확인 띠 · Esc 닫음', async () => {
    const { control } = await open('/model?area=a1&focus=e-ord&attr=2');
    await ready();
    await waitFor(() => expect($('tr[data-a="a-ocno"]')!.className).toBe('hl'));
    fireEvent.keyDown($('tr[data-a="a-ocno"]')!, { key: 'Delete' });
    const band = screen.getByRole('alert');
    expect(band.textContent).toContain('‘고객번호’를 삭제할까요?');
    fireEvent.keyDown(band, { key: 'Escape' });
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.keyDown($('tr[data-a="a-ocno"]')!, { key: 'ArrowUp' });
    await waitFor(() => expect($('tr[data-a="a-ono"]')!.className).toBe('hl'));
    expect(liveItems(docOf(control)).entities.find((e) => e.id === 'e-ord')!.attrs).toHaveLength(2);
    fireEvent.click(node('e-cust'));
    await waitFor(() => expect($('tr[data-a="a-cnm"]')).toBeTruthy());
    fireEvent.click($('tr[data-a="a-cnm"]')!);
    fireEvent.keyDown($('tr[data-a="a-cnm"]')!, { key: 'Delete' });
    expect(toasts()).toContain('‘고객명’을 삭제했습니다');
    expect(liveItems(docOf(control)).entities[0]!.attrs.map((a) => a.id)).toEqual(['a-cno', 'a-amt']);
  });
  it('[BH-model-280][BH-model-281][BH-model-285][BH-model-289] 길이 숫자 검사 · 정의는 칸 밖에서 저장 · Esc 되돌림', async () => {
    const { control } = await open('/model?area=a1&focus=e-cust&attr=3');
    await ready();
    const len = await waitFor(() => screen.getByLabelText('길이') as HTMLInputElement);
    fireEvent.change(len, { target: { value: '1a' } });
    fireEvent.blur(len);
    expect(toasts()).toContain('길이는 숫자로 입력하세요');
    expect(len.value).toBe('15');
    fireEvent.change(len, { target: { value: '18' } });
    fireEvent.blur(len);
    expect(liveItems(docOf(control)).entities[0]!.attrs[2]!.len).toBe(18);
    const desc = screen.getByLabelText(/^정의/) as HTMLTextAreaElement;
    fireEvent.change(desc, { target: { value: '버릴 글' } });
    fireEvent.keyDown(desc, { key: 'Escape' });
    fireEvent.blur(desc);
    expect(liveItems(docOf(control)).entities[0]!.attrs[2]!.desc).toBe('');
    fireEvent.change(desc, { target: { value: '누적 금액' } });
    fireEvent.blur(desc);
    expect(liveItems(docOf(control)).entities[0]!.attrs[2]!.desc).toBe('누적 금액');
  });
  it('[BH-model-284][BH-model-253][BH-model-455] 조회 전용 = 입력 칸 · [속성 추가] 없음 · 정의는 글 · 타입 등록 안내는 편집자만', async () => {
    await open('/model?area=a1&focus=e-prod', 'tview');
    await ready();
    await waitFor(() => expect($('#rp-title')!.textContent).toBe('상품'));
    expect($('#rp-add')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: '엔터티' }));
    expect($('#ent-desc')!.textContent).toBe('없음');
  });
  it('[BH-model-284][BH-model-454] 편집자 — 맞는 타입 없을 때 안내(모델러 = DA에게 요청) · 엔터티 정의 저장', async () => {
    const { control } = await open('/model?area=a1&focus=e-cust&attr=1');
    await ready();
    await waitFor(() => expect(screen.getByLabelText('도메인')).toBeTruthy());
    expect(document.querySelector('.ag-det')!.textContent).toMatch(/맞는 타입이 없으면 (DA에게 타입 추가를 요청하세요|타입 추가 요청)/);
    fireEvent.click(screen.getByRole('tab', { name: '엔터티' }));
    const d = screen.getByLabelText('정의') as HTMLTextAreaElement;
    fireEvent.change(d, { target: { value: '고객 정보' } });
    fireEvent.blur(d);
    expect(liveItems(docOf(control)).entities[0]!.desc).toBe('고객 정보');
  });
  it('[BH-model-239][BH-model-240][BH-model-243][BH-model-247] 패널 닫기 · [패널] 탭 · 영역 요약 · 탭 ←→', async () => {
    await open('/model?area=a1', 'tmod', { port: { others: [{ id: 'u2', name: '홍설계', mode: 'edit', editing: 'e-ord', color: 'var(--p-1)' }] } });
    await ready();
    expect($('#rp')).toBeNull(); // 1920보다 좁으면 선택 없을 때 접힘(BH-model-242)
    fireEvent.click($('#rp-tab')!);
    expect($('#rp-title')!.textContent).toBe('업무 영역 요약');
    expect($('#rp')!.textContent).toContain('홍설계 · 편집 중 — 주문');
    fireEvent.click(screen.getByRole('button', { name: '패널 닫기' }));
    expect($('#rp')).toBeNull();
    fireEvent.click($('#rp-tab')!);
    expect($('#rp')).toBeTruthy();
    fireEvent.click(node('e-cust'));
    const t1 = screen.getByRole('tab', { name: '속성 3' });
    fireEvent.keyDown(t1, { key: 'ArrowRight' });
    // G6F08: 속성 다음 탭 = 보안(목업 1222 탭 순서 — BH-model-246)
    expect(screen.getByRole('tab', { name: '보안' }).getAttribute('aria-selected')).toBe('true');
  });
});

describe('속성 표 · 자동완성 · 확대 — 더', () => {
  it('[BH-model-267][BH-model-276][BH-model-278][BH-model-279][BH-model-266] Space = PK · 상세 단추(위로 · 이름 · 삭제) · 표준 외 타입 = 도메인 비움', async () => {
    const { control } = await open('/model?area=a1&focus=e-cust&attr=2');
    await ready();
    await waitFor(() => expect($('tr[data-a="a-cnm"]')!.className).toBe('hl'));
    const cust = () => liveItems(docOf(control)).entities[0]!;
    // G6F08: 상세의 도메인 칸(#ag-dom — 목업 agDetail 1042) — 표준 외 타입 값은 ‘@<약어>’
    const type = screen.getByLabelText('도메인') as HTMLSelectElement;
    expect([...type.querySelectorAll('optgroup')].map((g) => g.label)).toEqual(['표준 도메인', '추가 · DBMS 전용 타입 — 표준 외']);
    fireEvent.change(type, { target: { value: '@JS' } });
    expect(cust().attrs[1]).toMatchObject({ type: 'JS', dom: null });
    expect(toasts().join('|')).toContain('‘고객명’ 타입을 JS(JSON)로 골랐습니다 — 표준 외 타입 · ');
    fireEvent.click(screen.getByRole('button', { name: '아래로' }));
    expect(cust().attrs.map((a) => a.id)).toEqual(['a-cno', 'a-amt', 'a-cnm']);
    fireEvent.click(screen.getByRole('button', { name: '위로' }));
    expect(cust().attrs.map((a) => a.id)).toEqual(['a-cno', 'a-cnm', 'a-amt']);
    fireEvent.keyDown($('tr[data-a="a-cnm"]')!, { key: ' ' });
    expect(cust().attrs.find((a) => a.id === 'a-cnm')).toMatchObject({ pk: true, nn: true });
    fireEvent.click(screen.getByRole('button', { name: '이름' }));
    const ren = screen.getByRole('combobox', { name: '속성 이름' }) as HTMLInputElement;
    expect(ren.value).toBe('고객명');
    fireEvent.change(ren, { target: { value: '회원명' } });
    fireEvent.blur(ren);
    expect(cust().attrs.find((a) => a.id === 'a-cnm')!.name).toBe('회원명');
    // 406c: PK로 켜면 자식(주문)에 FK가 퍼지므로, 지울 때는 FK만 끊기 확인 띠(BH-model-270)를 거친다
    fireEvent.click(screen.getByRole('button', { name: '삭제' }));
    expect(screen.getByRole('alert').textContent).toContain('이 PK를 받은 자식 FK 1개는 FK만 풀리고 속성은 남습니다');
    fireEvent.click(within(screen.getByRole('alert')).getByRole('button', { name: '확인' }));
    expect(cust().attrs.find((a) => a.id === 'a-cnm')).toBeUndefined();
  });
  it('[BH-model-168][BH-model-164] ‘비슷한 용어 n개 보기’ → 목록 바뀜 · ‘← 돌아가기’', async () => {
    await open('/model?area=a1');
    await ready();
    fireEvent.click(node('e-ord'));
    key('Enter');
    const inp = screen.getByRole('combobox', { name: '속성 이름' });
    fireEvent.change(inp, { target: { value: '고객등급x' } });
    const lb = () => screen.getByRole('listbox', { name: '용어 제안' });
    await waitFor(() => expect(within(lb()).getByText('비슷한 용어 2개 보기')).toBeTruthy());
    fireEvent.mouseDown(within(lb()).getByText('비슷한 용어 2개 보기'));
    await waitFor(() => expect(within(lb()).getByText('← ‘고객등급x’ 포함 용어로 돌아가기')).toBeTruthy());
    expect(within(lb()).getAllByRole('option')).toHaveLength(3);
    for (let i = 0; i < 3; i++) fireEvent.keyDown(inp, { key: 'ArrowDown' });
    fireEvent.keyDown(inp, { key: 'Enter' });
    await waitFor(() => expect(within(lb()).getByText('＋ ‘고객등급x’ 그대로 입력(미준수로 집계)')).toBeTruthy());
    fireEvent.mouseDown(within(lb()).getByText('단어 후보 등록 — ‘고객등급x’'));
    await waitFor(() => expect(node('e-ord').textContent).toContain('고객등급x'));
  });
  it('[BH-model-223][BH-model-225][BH-model-232][BH-model-236] Shift+1 맞춤 · Ctrl+- 축소 · Ctrl+0 · 미니맵 다시 펼침', async () => {
    await open('/model?area=a1');
    await ready();
    key('-', { ctrlKey: true });
    expect($('#zl')!.textContent).toBe('83%');
    key('0', { ctrlKey: true });
    expect($('#zl')!.textContent).toBe('100%');
    key('!', { shiftKey: true, code: 'Digit1' });
    expect($('#zl')!.textContent).not.toBe('');
    fireEvent.click($('#zo')!);
    fireEvent.click($('#zfit')!);
    fireEvent.click(screen.getByRole('button', { name: '미니맵 접기' }));
    fireEvent.click($('#mini-open')!);
    expect($('#cv-mini')).toBeTruthy();
    expect(localStorage.getItem('neodb-mini-tmod')).toBe('1');
  });
  it('[BH-model-224][BH-model-213][BH-model-140] Shift+2 선택 맞춤 · 엔터티 머리 끌기 = 놓을 때 한 번 저장 · 메모 머리 끌기', async () => {
    const { control } = await open('/model?area=a1');
    await ready();
    fireEvent.click(node('e-cust'));
    key('@', { shiftKey: true, code: 'Digit2' });
    expect(toasts()).not.toContain('맞출 엔터티를 먼저 고르세요 · 전체 맞춤은 Shift+1');
    key('0', { ctrlKey: true });
    let n = 0;
    docOf(control).on('update', () => n++);
    const head = node('e-cust').querySelector('.nh')!;
    fireEvent.pointerDown(head, { button: 0, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(window, { clientX: 30, clientY: 20 });
    fireEvent.pointerMove(window, { clientX: 61, clientY: 33 });
    expect(n).toBe(0);
    fireEvent.pointerUp(window);
    expect(n).toBe(1);
    expect(liveItems(docOf(control)).views[0]!.pos.find((p) => p.entity === 'e-cust')).toEqual({ entity: 'e-cust', x: 104, y: 72 });
    const mh = $('#m-m-1 .mh')!;
    fireEvent.pointerDown(mh, { button: 0, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(window, { clientX: 16, clientY: 8 });
    fireEvent.pointerUp(window);
    expect(liveItems(docOf(control)).memos[0]).toMatchObject({ x: 56, y: 408 });
  });
  it('[BH-model-139] 조회 전용에서 머리 끌기 = 엔터티는 그대로', async () => {
    const { control } = await open('/model?area=a1', 'tview');
    await ready();
    const before = liveItems(docOf(control));
    fireEvent.pointerDown(node('e-cust').querySelector('.nh')!, { button: 0, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(window, { clientX: 50, clientY: 50 });
    fireEvent.pointerUp(window);
    expect(liveItems(docOf(control))).toEqual(before);
  });
});

describe('토스트 단추', () => {
  it('[BH-model-120] 토스트 [실행 취소]는 누르면 닫히고 동작 · 머무는 동안 멈춤 · 위험 토스트는 [닫기]', async () => {
    const { control } = await open('/model?area=a1');
    await ready();
    fireEvent.click(node('e-prod'));
    key('Delete');
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '삭제' }));
    const t = $('#toasts .toast')!;
    fireEvent.mouseEnter(t);
    fireEvent.mouseLeave(t);
    fireEvent.focus(t);
    fireEvent.blur(t);
    fireEvent.click(within(t).getByRole('button', { name: '실행 취소' }));
    expect(liveItems(docOf(control)).entities.map((e) => e.id)).toContain('e-prod');
    expect(t.isConnected).toBe(false);
    act(() => control.lock('stale-tab'));
    const d = await waitFor(() => screen.getByRole('alert'));
    fireEvent.click(within(d).getByRole('button', { name: '닫기' }));
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('포트 상태 — 저장 · 잠김 · 끊김 · 접속자', () => {
  it('[BH-model-029][BH-model-030][BH-model-031] 저장 중 → 저장됨 · 실패 = 상태 + [다시 시도] + 토스트 · 다시 시도 성공', async () => {
    const { control } = await open('/model?area=a1', 'tmod', { port: { ackDelay: 30 } });
    await ready();
    fireEvent.click(node('e-cust'));
    key('Shift' as string);
    key('ArrowDown', { shiftKey: true });
    expect($('#savest')!.textContent).toBe('저장 중');
    await waitFor(() => expect($('#savest')!.textContent).toMatch(/^저장됨\(서버\) · \d\d:\d\d$/));
    control.failNextSave();
    key('ArrowDown', { shiftKey: true });
    await waitFor(() => expect($('#savest')!.textContent).toContain('저장 안 됨 · 서버 저장 실패'));
    expect(toasts()).toContain('서버에 저장하지 못했습니다 — 편집은 화면에 있고 이 브라우저에도 보관하지 못했습니다 — 편집은 이 화면에만 있습니다. [다시 시도]를 누르세요');
    fireEvent.click($('#save-retry')!);
    expect(toasts()).toContain('저장했습니다');
    expect($('#savest')!.textContent).toMatch(/^저장됨\(서버\)/);
  });
  it('[BH-model-032][BH-model-429] 다른 탭 충돌 = 토스트 + [새로고침] · 이후 편집은 이유 토스트로 막힘', async () => {
    const { control } = await open('/model?area=a1');
    await ready();
    act(() => control.lock('stale-tab'));
    await waitFor(() => expect(toasts().some((t) => t!.startsWith('다른 탭에서 이 버전을 먼저 저장했습니다'))).toBe(true));
    fireEvent.click(node('e-cust'));
    key('F2');
    expect(toasts()).toContain('다른 탭에서 이 버전을 먼저 저장했습니다 — 덮어쓰지 않도록 편집을 막았습니다. 새로고침하세요');
    expect(screen.queryByRole('combobox', { name: '엔터티 이름' })).toBeNull();
  });
  it('[BH-model-033][BH-model-034][BH-model-035][BH-model-426][BH-model-428] 확정 · 권한 회수 · 영역 정리 알림 문구', async () => {
    const { control } = await open('/model?area=a1', 'tmod', { port: { canKeep: true, ackDelay: 60000 } });
    await ready();
    fireEvent.click(node('e-cust'));
    key('ArrowDown', { shiftKey: true });
    expect($('#savest')!.textContent).toBe('저장 중');
    act(() => control.lock('next', 4));
    await waitFor(() => expect(toasts()).toContain('v3은 다른 탭에서 확정되고 v4 작업이 시작됐습니다 — 이 탭의 편집은 저장하지 않았습니다'));
    expect($('#savest')!.textContent).toBe('브라우저에 보관됨 · 버전 잠김');
    key('Delete');
    expect(toasts()).toContain('이 업무 영역의 상태가 바뀌었습니다(v3은 확정됨 · 지금 v4 작업 중) — 최신 상태로 다시 여세요');
    act(() => control.lock('revoked'));
    await waitFor(() => expect(toasts()).toContain('편집 권한이 회수되어 이 탭의 편집은 서버에 저장하지 않았습니다 — 이 브라우저에 복구 사본으로 보관했습니다(마이페이지 › 복구 사본)'));
    act(() => control.lock('area-gone'));
    await waitFor(() => expect(toasts()).toContain('이 업무 영역이 다른 곳에서 삭제되거나 사용 중지되어 서버에 저장하지 않았습니다 — 편집은 이 브라우저에 보관했습니다'));
  });
  it('[BH-model-129][BH-model-130] 연결 끊김 = 위험 띠 + [다시 연결] · 접속자 글 · 다시 연결 토스트', async () => {
    const { control } = await open('/model?area=a1', 'tmod', { port: { others: [{ id: 'u2', name: '홍설계', mode: 'edit', editing: null, color: 'var(--p-1)' }] } });
    await ready();
    act(() => control.setConn('offline'));
    expect($('#ban-off')!.textContent).toContain('연결 끊김');
    expect($('#avcap')!.textContent).toBe('연결 끊김 · 로컬 보관 중');
    fireEvent.click(node('e-cust'));
    key('ArrowDown', { shiftKey: true });
    expect($('#savest')!.textContent).toBe('저장 안 됨 · 연결 끊김');
    fireEvent.click(screen.getByRole('button', { name: '다시 연결' }));
    await waitFor(() => expect(toasts()).toContain('다시 연결했습니다 — 끊긴 동안의 내 편집 1건을 서버에 저장했습니다'));
    expect($('#ban-off')).toBeNull();
    expect($('#avcap')!.textContent).toBe('2명 접속 · 2명 편집');
  });
  it('[BH-model-038][BH-model-145][BH-model-146] 접속자 아바타 · 편집 중 태그 · 다른 사람이 더한 속성 표시 + 토스트(내 되돌리기에 안 들어감)', async () => {
    const others = [
      { id: 'u2', name: '홍설계', mode: 'edit' as const, editing: 'e-cust', color: 'var(--p-1)' },
      { id: 'u3', name: '박설계', mode: 'view' as const, editing: null, color: 'var(--p-2)' },
    ];
    const { control } = await open('/model?area=a1', 'tmod', { port: { others } });
    await ready();
    expect($('#avcap')!.textContent).toBe('3명 접속 · 2명 편집');
    expect([...document.querySelectorAll('#av-list .av')].map((a) => (a as HTMLElement).title)).toEqual(['시험 모델러(외주) · 편집 중', '홍설계 · 편집 중', '박설계 · 조회']);
    expect(node('e-cust').querySelector('.rtag')!.textContent).toBe('홍설계 편집 중');
    act(() =>
      control.remote((d) => {
        const Y = (d.getMap('entities').get('e-cust') as import('yjs').Map<unknown>).get('attrs') as import('yjs').Map<unknown>;
        const m = new (Y.constructor as new () => import('yjs').Map<unknown>)();
        m.set('id', 'a-new');
        m.set('name', '등급');
        m.set('phys', 'GRD');
        m.set('ord', 9);
        Y.set('a-new', m);
      }),
    );
    await waitFor(() => expect(toasts()).toContain('홍설계가 ‘고객’에 ‘등급’을 추가했습니다'));
    expect(node('e-cust').querySelector('[data-a="a-new"]')!.className).toContain('new');
    fireEvent.click($('#b-undo')!);
    expect(toasts()).toContain('되돌릴 내 편집이 없습니다');
    fireEvent.click(node('e-cust'));
    await waitFor(() => expect($('#rp')!.textContent).toContain('홍설계가 이 엔터티를 편집 중입니다. 같이 고칠 수 있고, 같은 칸을 동시에 고치면 마지막 입력이 남습니다.'));
  });
});

describe('자동 배치 · 표시 · 크기', () => {
  it('[BH-model-105][BH-model-106] 확인 창(접속자 수) → 적용 = 위치 갱신 1건 · 토스트', async () => {
    restores.push(setLayoutEngineFactory(async () => new ELK() as unknown as LayoutEngine));
    const { control } = await open('/model?area=a1', 'tmod', { port: { others: [{ id: 'u2', name: '홍설계', mode: 'edit', editing: null, color: 'x' }] } });
    await ready();
    fireEvent.click($('#b-layout')!);
    const dlg = screen.getByRole('dialog');
    expect(within(dlg).getByRole('heading').textContent).toBe('계층 자동 배치');
    expect(dlg.textContent).toContain('엔터티 위치를 계층에 맞춰 다시 놓습니다. 접속 중인 1명(홍설계)의 화면도 같이 바뀝니다. 적용 뒤 Ctrl+Z로 되돌릴 수 있습니다.');
    let n = 0;
    docOf(control).on('update', () => n++);
    fireEvent.click(within(dlg).getByRole('button', { name: '자동 배치 적용' }));
    await waitFor(() => expect(toasts()).toContain('계층 자동 배치를 적용했습니다 · 모든 접속자에게 반영 · Ctrl+Z로 되돌리기'));
    expect(toasts()).toContain('자동 배치 계산 중 — 엔터티 3개 · 별도 작업자에서 계산해 편집은 막지 않습니다');
    expect(n).toBe(1);
  });
  it('[BH-model-107] 계산 중 [취소] = 위치 그대로(갱신 0) · 단추 ‘배치 계산 중…’', async () => {
    const stop = vi.fn();
    restores.push(setLayoutEngineFactory(async () => ({ layout: () => new Promise(() => {}), terminate: stop })));
    const { control } = await open('/model?area=a1');
    await ready();
    fireEvent.click($('#b-layout')!);
    let n = 0;
    docOf(control).on('update', () => n++);
    fireEvent.click(screen.getByRole('button', { name: '자동 배치 적용' }));
    await waitFor(() => expect($('#b-layout')!.textContent).toBe('배치 계산 중…'));
    fireEvent.click(screen.getByRole('button', { name: '취소' }));
    await waitFor(() => expect(toasts()).toContain('자동 배치를 취소했습니다 — 위치는 그대로입니다'));
    expect(stop).toHaveBeenCalled();
    expect(n).toBe(0);
  });
  it('[BH-model-183][BH-model-230][BH-model-231] 표시 단계 고정 = #world 클래스 · [+] · 배율 글자', async () => {
    await open('/model?area=a1');
    await ready();
    fireEvent.change($('#lodsel')!, { target: { value: 'low' } });
    await waitFor(() => expect($('#world')!.className).toContain('lod-low'));
    fireEvent.change($('#lodsel')!, { target: { value: 'mid' } });
    await waitFor(() => expect($('#world')!.className).toContain('lod-mid'));
    fireEvent.click($('#zi')!);
    expect($('#zl')!.textContent).toBe('120%');
    fireEvent.click($('#zl')!);
    expect($('#zl')!.textContent).toBe('100%');
  });
  // F-470: 캔버스 폭을 시험에서 바꾼다(ResizeObserver 가짜 너비) — 900px 미만이면 미니맵이 저절로 접힌다
  it('[F-470][BH-model-237] 캔버스 폭 899 = 미니맵 저절로 접힘 · [미니맵] 툴팁 · 눌러서 펼침', async () => {
    setFlowSize({ width: 899, height: 800 });
    await open('/model?area=a1');
    await ready();
    await waitFor(() => expect($('#mini-open')).toBeTruthy());
    expect($('#cv-mini')).toBeNull();
    expect($('#mini-open')!.getAttribute('title')).toBe('캔버스가 좁아 미니맵을 접었습니다 — 눌러서 펼치기');
    fireEvent.click($('#mini-open')!);
    expect($('#cv-mini')).toBeTruthy();
  });
  it('[F-470][BH-model-237] 캔버스 폭 900(경계) = 미니맵 펼친 채', async () => {
    setFlowSize({ width: 900, height: 800 });
    await open('/model?area=a1');
    await ready();
    expect($('#cv-mini')).toBeTruthy();
    expect($('#mini-open')).toBeNull();
  });
  it('[BH-model-233][BH-model-234][BH-model-236] 범례 [ⓘ] 열고 Esc = 닫힘 · 포커스 복귀 · 미니맵 접기 기억', async () => {
    await open('/model?area=a1');
    await ready();
    fireEvent.click($('#lg-open')!);
    const lg = screen.getByRole('region', { name: '범례' });
    // 목업 131줄(T-P2-G6F01) — 관계 끝은 그림 + 라벨
    for (const t of ['관계 끝', '정확히 1', '0~1', '1 이상', '0 이상']) expect(lg.textContent).toContain(t);
    fireEvent.keyDown(lg, { key: 'Escape' });
    expect(screen.queryByRole('region', { name: '범례' })).toBeNull();
    expect(document.activeElement).toBe($('#lg-open'));
    expect(localStorage.getItem('neodb-legend-tmod')).toBe('0');
    fireEvent.click(screen.getByRole('button', { name: '미니맵 접기' }));
    expect($('#mini-open')).toBeTruthy();
    expect(localStorage.getItem('neodb-mini-tmod')).toBe('0');
  });
  it('[BH-model-461] 캔버스 밀도 저장값을 문서 뿌리에', async () => {
    localStorage.setItem('neodb-cv-density', 'compact');
    await open('/model?area=a1');
    await ready();
    expect(document.documentElement.dataset.cvDensity).toBe('compact');
  });
  it('[BH-model-135][BH-model-121] 엔터티 300개를 넘으면 #ban-big(막지 않음) · 띠 2건이면 [외 n건]', async () => {
    const { control } = await open('/model?area=a1', 'tmod', { port: { seed: makePerfSnapshot(301, 10, 'a1') } });
    await ready();
    expect($('#ban-big')!.textContent).toBe('엔터티 301개 — 업무 영역 권장 상한 300개를 넘었습니다. 계속 편집할 수 있지만 화면이 느려질 수 있습니다. 영역을 나누는 것을 검토하세요.');
    act(() => control.setConn('offline'));
    expect($('#ban-off')).toBeTruthy();
    expect($('#ban-big')!.classList.contains('fold'), '접힌 띠는 숨김(목업 .fold)').toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /^안내 2건 모두 펼치기 — 접힌 안내: 영역 크기/ }));
    expect($('#ban-big')!.classList.contains('fold')).toBe(false);
    expect(screen.getByRole('button', { name: '안내 접기' })).toBeTruthy();
    expect(localStorage.getItem('neodb-ban-open-tmod')).toBe('1');
  });
  it('[BH-model-185][LG-R05] IE 끝 모양 4종 marker', () => {
    const { container } = render(createElement(IeMarkers));
    expect([...container.querySelectorAll('marker')].map((m) => m.id)).toEqual(['m-many', 'm-one', 'm-many0', 'm-one0']);
  });
});

describe('수정 1 — 리뷰 TP2406-01 ~ 07', () => {
  it('[TP2406-01][MD-50][BH-model-118] StrictMode(effect 두 번)에서도 캔버스 갱신 · 되돌리기가 동작', async () => {
    const { control } = await open('/model?area=a1', 'tmod', { strict: true });
    await ready();
    fireEvent.click(node('e-cust'));
    key('F2');
    const inp = screen.getByRole('combobox', { name: '엔터티 이름' });
    fireEvent.change(inp, { target: { value: '회원' } });
    fireEvent.keyDown(inp, { key: 'Enter' });
    await waitFor(() => expect(node('e-cust').querySelector('.title')!.textContent).toBe('회원'));
    key('z', { ctrlKey: true });
    expect(toasts()).toContain('내 편집 1건을 되돌렸습니다 · 다른 사람의 편집은 그대로입니다');
    await waitFor(() => expect(node('e-cust').querySelector('.title')!.textContent).toBe('고객'));
    expect(liveItems(docOf(control)).entities[0]!.name).toBe('고객');
  });
  it('[TP2406-02][BH-model-120][BH-model-428] 잠긴 뒤 토스트 [실행 취소]는 문서를 바꾸지 않는다', async () => {
    const { control } = await open('/model?area=a1');
    await ready();
    fireEvent.click(node('e-prod'));
    key('Delete');
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '삭제' }));
    const btn = screen.getAllByRole('button', { name: '실행 취소' }).at(-1)!;
    act(() => control.lock('revoked'));
    fireEvent.click(btn);
    expect(liveItems(docOf(control)).entities.map((e) => e.id)).not.toContain('e-prod');
    expect(toasts()).toContain('편집 권한이 바뀌었습니다(다른 탭에서 역할 · 담당 시스템이 회수됨) — 새로고침하면 조회 전용으로 열립니다');
  });
  it('[TP2406-02][BH-model-156] 사전을 기다리는 사이 잠기면 새 엔터티를 만들지 않는다', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const { control } = await open('/model?area=a1', 'tmod', { entityGate: gate });
    await ready();
    fireEvent.doubleClick($('.react-flow__pane')!);
    const inp = await waitFor(() => screen.getByRole('combobox', { name: '엔터티 이름' }));
    fireEvent.change(inp, { target: { value: '배송' } });
    fireEvent.keyDown(inp, { key: 'Enter' });
    act(() => control.lock('stale-tab'));
    await act(async () => {
      release();
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(liveItems(docOf(control)).entities.map((e) => e.name)).not.toContain('배송');
  });
  it('[TP2406-02][BH-model-106] 배치 계산 중 잠기면 결과를 쓰지 않는다', async () => {
    let finish!: (g: unknown) => void;
    restores.push(setLayoutEngineFactory(async () => ({ layout: (g: unknown) => new Promise((r) => (finish = () => r(g))) }) as unknown as LayoutEngine));
    const { control } = await open('/model?area=a1');
    await ready();
    fireEvent.click($('#b-layout')!);
    fireEvent.click(screen.getByRole('button', { name: '자동 배치 적용' }));
    await waitFor(() => expect(finish).toBeTypeOf('function'));
    let n = 0;
    docOf(control).on('update', () => n++);
    act(() => control.lock('revoked'));
    await act(async () => {
      finish(null);
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(n).toBe(0);
  });
  it('[TP2406-03][BH-model-118] 내가 만든 엔터티에 다른 사람이 속성을 더한 뒤 되돌리기 = 되돌리지 않고 안내', async () => {
    const { control } = await open('/model?area=a1');
    await ready();
    fireEvent.doubleClick($('.react-flow__pane')!);
    const inp = await waitFor(() => screen.getByRole('combobox', { name: '엔터티 이름' }));
    fireEvent.change(inp, { target: { value: '배송' } });
    fireEvent.keyDown(inp, { key: 'Enter' });
    await waitFor(() => expect(liveItems(docOf(control)).entities.some((e) => e.name === '배송')).toBe(true));
    const id = liveItems(docOf(control)).entities.find((e) => e.name === '배송')!.id;
    fireEvent.keyDown(screen.getByPlaceholderText('식별자 입력 · Enter'), { key: 'Escape' });
    act(() =>
      control.remote((d) => {
        const attrs = (d.getMap('entities').get(id) as import('yjs').Map<unknown>).get('attrs') as import('yjs').Map<unknown>;
        const m = new (attrs.constructor as new () => import('yjs').Map<unknown>)();
        m.set('id', 'a-remote');
        m.set('name', '배송번호');
        m.set('ord', 1);
        attrs.set('a-remote', m);
      }),
    );
    key('z', { ctrlKey: true });
    expect(toasts()).toContain('다른 사람이 그 뒤에 같은 항목을 고쳐 이 편집은 되돌리지 않았습니다 — 그 항목을 직접 고치세요');
    expect(liveItems(docOf(control)).entities.find((e) => e.id === id)!.attrs.map((a) => a.id)).toEqual(['a-remote']);
  });
  it('[TP2406-04][BH-model-107] 계산 중 영역을 바꾸면 늦은 결과는 이전 문서에 쓰지 않고 작업자를 끝낸다 · 정상 완료도 작업자를 끝낸다', async () => {
    let finish!: (g: unknown) => void;
    const stop = vi.fn();
    restores.push(setLayoutEngineFactory(async () => ({ layout: (g: unknown) => new Promise((r) => (finish = () => r(g))), terminate: stop }) as unknown as LayoutEngine));
    const a2 = area({ id: 'a2', name: '급여', systemCode: 'ERP' });
    const { control, view } = await open('/model?area=a1', 'tmod', { areas: [A1, a2] });
    await ready();
    const old = docOf(control);
    let n = 0;
    old.on('update', () => n++);
    fireEvent.click($('#b-layout')!);
    fireEvent.click(screen.getByRole('button', { name: '자동 배치 적용' }));
    await waitFor(() => expect(finish).toBeTypeOf('function'));
    await view.go('/model?area=a2');
    await waitFor(() => expect($('h1')!.textContent).toBe('급여'));
    expect(stop).toHaveBeenCalled();
    await act(async () => {
      finish({ children: [{ id: 'e-cust', x: 500, y: 500 }] });
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(n).toBe(0);
    // 정상 완료
    stop.mockClear();
    await ready();
    fireEvent.click($('#b-layout')!);
    fireEvent.click(screen.getByRole('button', { name: '자동 배치 적용' }));
    await waitFor(() => expect($('#b-layout')!.textContent).toBe('배치 계산 중…'));
    await act(async () => {
      finish({ children: [] });
      await new Promise((r) => setTimeout(r, 20));
    });
    await waitFor(() => expect(toasts()).toContain('계층 자동 배치를 적용했습니다 · 모든 접속자에게 반영 · Ctrl+Z로 되돌리기'));
    expect(stop).toHaveBeenCalled();
  });
  it('[TP2406-05][BH-model-001] 첫 시스템이 편집 불가여도 다음 시스템의 편집할 수 있는 영역으로', async () => {
    await open('/model', 'tmod', { systems: [RQ, ERP], areas: [area({ id: 'r1', systemCode: 'RQMS', name: '요구사항' }), A1] });
    await waitFor(() => expect(loc()).toBe('/model?area=a1'));
  });
  it('[TP2406-05][BH-model-001] 편집할 수 있는 첫 시스템에 편집할 영역이 없으면(보관함뿐) 다음 시스템의 영역으로', async () => {
    await open('/model', 'tmod', {
      systems: [ERP, RQ],
      areas: [area({ id: 'a0', systemCode: 'ERP', name: '보관', off: true }), area({ id: 'r1', systemCode: 'RQMS', name: '요구사항' })],
      setup: (f) => f.me!.systems.push('RQMS'),
    });
    await waitFor(() => expect(loc()).toBe('/model?area=r1'));
  });
  it('[TP2406-05][BH-model-001] 편집할 수 있는 영역이 없으면 볼 수 있는 첫 영역 · 영역이 없으면 빈 상태', async () => {
    await open('/model', 'tview', { systems: [RQ, ERP], areas: [area({ id: 'r1', systemCode: 'RQMS', name: '요구사항' }), A1] });
    await waitFor(() => expect(loc()).toBe('/model?area=r1'));
    cleanup();
    await open('/model', 'tmod', { areas: [] });
    await waitFor(() => expect(screen.getByText('열 수 있는 업무 영역이 없습니다')).toBeTruthy());
  });
  it('[TP2406-06][BH-model-149][BH-model-151] 새 엔터티 이름 입력 중 엔터티 용어 제안 → ↓ Enter = 이름 · 물리명 채우고 식별자 입력으로', async () => {
    const { control } = await open('/model?area=a1');
    await ready();
    fireEvent.doubleClick($('.react-flow__pane')!);
    const inp = await waitFor(() => screen.getByRole('combobox', { name: '엔터티 이름' }));
    fireEvent.change(inp, { target: { value: '배송' } });
    const lb = await waitFor(() => screen.getByRole('listbox', { name: '엔터티 용어 제안' }));
    // F-475: 폐기된 엔터티 용어(배송폐기)는 제안 목록에서 뺀다
    expect(within(lb).getAllByRole('option').map((o) => o.textContent)).toEqual(['배송기본DLV_B', '배송이력DLV_H']);
    fireEvent.keyDown(inp, { key: 'ArrowDown' });
    fireEvent.keyDown(inp, { key: 'ArrowDown' });
    fireEvent.keyDown(inp, { key: 'Enter' });
    await waitFor(() => expect(liveItems(docOf(control)).entities.find((e) => e.name === '배송이력')?.phys).toBe('DLV_H'));
    expect(screen.getByPlaceholderText('식별자 입력 · Enter')).toBeTruthy();
    expect(toasts()).toContain('엔터티 용어 ‘배송이력’을 적용했습니다 · DLV_H — 식별자를 입력하세요');
  });
  it('[TP2406-06][BH-model-154] 제안 목록이 열린 채 Esc = 추가 취소', async () => {
    await open('/model?area=a1');
    await ready();
    fireEvent.doubleClick($('.react-flow__pane')!);
    const inp = await waitFor(() => screen.getByRole('combobox', { name: '엔터티 이름' }));
    fireEvent.change(inp, { target: { value: '배송' } });
    await waitFor(() => screen.getByRole('listbox', { name: '엔터티 용어 제안' }));
    fireEvent.keyDown(inp, { key: 'Escape' });
    expect(toasts()).toContain('엔터티 추가를 취소했습니다');
    expect(screen.queryByRole('combobox', { name: '엔터티 이름' })).toBeNull();
  });
  it('[TP2406-07][BH-model-165] 기존 속성에 용어를 적용하면 도메인 타입 · 길이 · 소수점으로 바뀐다(이전 값이 남지 않음)', async () => {
    const { control } = await open('/model?area=a1');
    await ready();
    fireEvent.doubleClick(node('e-cust').querySelector('[data-a="a-amt"]')!);
    const inp = screen.getByRole('combobox', { name: '속성 이름' });
    fireEvent.change(inp, { target: { value: '고객등급명' } });
    await waitFor(() => expect(within(screen.getByRole('listbox', { name: '용어 제안' })).getAllByRole('option')[0]!.textContent).toContain('CUST_GRD_NM'));
    fireEvent.keyDown(inp, { key: 'Enter' });
    await waitFor(() => expect(liveItems(docOf(control)).entities[0]!.attrs.find((a) => a.id === 'a-amt')).toMatchObject({ name: '고객등급명', phys: 'CUST_GRD_NM', dom: '명V100', type: 'V', len: 100, scale: null }));
  });
});

describe('수정 2 — 재리뷰 TP2406R1-01 ~ 03', () => {
  const gateOf = () => {
    let release!: () => void;
    const p = new Promise<void>((r) => (release = r));
    return { p, release };
  };
  it('[TP2406R1-01][BH-model-149] 입력을 바꾸면 이전 후보는 바로 사라지고 늦은 응답은 버린다 — 이전 후보로 확정되지 않음', async () => {
    const slow = gateOf();
    const { control } = await open('/model?area=a1', 'tmod', { entityDelay: (q) => (q === '주문' ? slow.p : undefined) });
    await ready();
    fireEvent.doubleClick($('.react-flow__pane')!);
    const inp = await waitFor(() => screen.getByRole('combobox', { name: '엔터티 이름' }));
    fireEvent.change(inp, { target: { value: '배송' } });
    await waitFor(() => screen.getByRole('listbox', { name: '엔터티 용어 제안' }));
    fireEvent.change(inp, { target: { value: '주문' } });
    expect(screen.queryByRole('listbox', { name: '엔터티 용어 제안' })).toBeNull();
    fireEvent.keyDown(inp, { key: 'Enter' });
    await act(async () => {
      slow.release();
      await new Promise((r) => setTimeout(r, 200));
    });
    const e = liveItems(docOf(control)).entities.find((x) => x.name === '주문' && x.id !== 'e-ord');
    expect(e).toMatchObject({ name: '주문', phys: '' });
    expect(liveItems(docOf(control)).entities.some((x) => x.phys === 'DLV_B')).toBe(false);
  });
  it('[TP2406R1-01][BH-model-151][F-475] 폐기된 엔터티 용어는 제안에 없고 · 같은 이름을 입력해도 약어를 저장하지 않는다', async () => {
    const { control } = await open('/model?area=a1');
    await ready();
    fireEvent.doubleClick($('.react-flow__pane')!);
    const inp = await waitFor(() => screen.getByRole('combobox', { name: '엔터티 이름' }));
    fireEvent.change(inp, { target: { value: '배송폐기' } });
    // 응답(120ms 지연 뒤)이 와도 폐기 용어만 있으면 목록을 열지 않는다
    await act(async () => {
      await new Promise((r) => setTimeout(r, 300));
    });
    expect(screen.queryByRole('listbox', { name: '엔터티 용어 제안' })).toBeNull();
    fireEvent.keyDown(inp, { key: 'Enter' });
    await waitFor(() => expect(liveItems(docOf(control)).entities.some((x) => x.name === '배송폐기')).toBe(true));
    expect(liveItems(docOf(control)).entities.find((x) => x.name === '배송폐기')!.phys).toBe('');
  });
  it('[TP2406R1-02][BH-model-171] 새 속성 둘 — 앞 속성의 도메인 응답이 늦어도 확정한 순서 · 값 그대로', async () => {
    const slow = gateOf();
    const { control } = await open('/model?area=a1', 'tmod', { domainDelay: (id) => (id === 'd-code2' ? slow.p : undefined) });
    await ready();
    fireEvent.click(node('e-ord'));
    key('Enter');
    const pick = async (q: string, abbr: string) => {
      const inp = screen.getByRole('combobox', { name: '속성 이름' });
      fireEvent.change(inp, { target: { value: q } });
      await waitFor(() => expect(within(screen.getByRole('listbox', { name: '용어 제안' })).getAllByRole('option')[0]!.textContent).toContain(abbr));
      fireEvent.keyDown(inp, { key: 'Enter' });
    };
    await pick('고객등급', 'CUST_GRD');
    await pick('고객등급명', 'CUST_GRD_NM');
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    await act(async () => {
      slow.release();
      await new Promise((r) => setTimeout(r, 50));
    });
    const ord = () => liveItems(docOf(control)).entities.find((e) => e.id === 'e-ord')!;
    await waitFor(() => expect(ord().attrs).toHaveLength(4));
    expect(ord().attrs.slice(2).map((a) => [a.name, a.type, a.len])).toEqual([
      ['고객등급', 'C', 2],
      ['고객등급명', 'V', 100],
    ]);
  });
  it('[TP2406R1-02] 기존 속성 — 도메인을 기다리는 사이 다른 편집이 있으면 적용하지 않고 안내', async () => {
    const slow = gateOf();
    const { control } = await open('/model?area=a1', 'tmod', { domainDelay: (id) => (id === 'd-code2' ? slow.p : undefined) });
    await ready();
    fireEvent.doubleClick(node('e-cust').querySelector('[data-a="a-amt"]')!);
    const inp = screen.getByRole('combobox', { name: '속성 이름' });
    fireEvent.change(inp, { target: { value: '고객등급' } });
    await waitFor(() => expect(within(screen.getByRole('listbox', { name: '용어 제안' })).getAllByRole('option')[0]!.textContent).toContain('CUST_GRD'));
    fireEvent.keyDown(inp, { key: 'Enter' });
    act(() => control.remote((d) => (((d.getMap('entities').get('e-cust') as import('yjs').Map<unknown>).get('attrs') as import('yjs').Map<import('yjs').Map<unknown>>).get('a-amt')!.set('name', '남이고침'))));
    await act(async () => {
      slow.release();
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(liveItems(docOf(control)).entities[0]!.attrs.find((a) => a.id === 'a-amt')).toMatchObject({ name: '남이고침', type: 'N', len: 15, scale: 2 });
    expect(toasts()).toContain('그 사이 이 속성이 바뀌어 ‘고객등급’ 용어를 적용하지 않았습니다 — 다시 고르세요');
  });
  it('[TP2406R1-03][BH-model-165] 용어 상세 조회 실패 = 속성을 바꾸지 않고 오류 토스트 + [다시 시도] → 성공하면 적용', async () => {
    const failTerms = new Set(['t4']);
    const { control } = await open('/model?area=a1', 'tmod', { failTerms });
    await ready();
    fireEvent.doubleClick(node('e-cust').querySelector('[data-a="a-amt"]')!);
    const inp = screen.getByRole('combobox', { name: '속성 이름' });
    fireEvent.change(inp, { target: { value: '거래코드' } });
    await waitFor(() => expect(within(screen.getByRole('listbox', { name: '용어 제안' })).getAllByRole('option')[0]!.textContent).toContain('TRD_CD'));
    fireEvent.keyDown(inp, { key: 'Enter' });
    const alert = await waitFor(() => screen.getByRole('alert'));
    expect(alert.textContent).toContain('‘거래코드’ 용어의 도메인을 읽지 못해 속성을 바꾸지 않았습니다');
    const amt = () => liveItems(docOf(control)).entities[0]!.attrs.find((a) => a.id === 'a-amt')!;
    expect(amt()).toMatchObject({ name: '누적금액', phys: 'ACC_AMT', type: 'N', len: 15, scale: 2 });
    failTerms.clear();
    fireEvent.click(within(alert).getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(amt()).toMatchObject({ name: '거래코드', phys: 'TRD_CD', dom: '코드C2', type: 'C', len: 2, scale: null }));
  });
  it('[TP2406R1-03] 도메인 없는 용어(정상 응답) = 이름 · 물리명 적용, 타입 · 길이는 그대로', async () => {
    const { control } = await open('/model?area=a1');
    await ready();
    fireEvent.doubleClick(node('e-cust').querySelector('[data-a="a-amt"]')!);
    const inp = screen.getByRole('combobox', { name: '속성 이름' });
    fireEvent.change(inp, { target: { value: '거래구분' } });
    await waitFor(() => expect(within(screen.getByRole('listbox', { name: '용어 제안' })).getAllByRole('option')[0]!.textContent).toContain('TRD_SE'));
    fireEvent.keyDown(inp, { key: 'Enter' });
    await waitFor(() => expect(liveItems(docOf(control)).entities[0]!.attrs.find((a) => a.id === 'a-amt')).toMatchObject({ name: '거래구분', phys: 'TRD_SE', dom: null, type: 'N', len: 15, scale: 2 }));
    expect(toasts()).toContain('‘거래구분’ 용어를 적용했습니다 · TRD_SE');
  });
});

describe('수정 3 — 재리뷰 2 TP2406R2-01', () => {
  const gateOf = () => {
    let release!: () => void;
    const p = new Promise<void>((r) => (release = r));
    return { p, release };
  };
  /** 엔터티 eid에 새 속성 입력을 열고 — 용어를 고르면(abbr) 첫 후보로, 아니면 입력한 이름 그대로 확정 */
  const addAttr = async (eid: string, name: string, abbr?: string) => {
    fireEvent.click(node(eid));
    key('Enter');
    const inp = await waitFor(() => screen.getByRole('combobox', { name: '속성 이름' }));
    fireEvent.change(inp, { target: { value: name } });
    // G6F08: 처음부터 첫 행이 골라진 상태(목업 acIdx 0) — Enter가 첫 용어를 고른다
    if (abbr) await waitFor(() => expect(within(screen.getByRole('listbox', { name: '용어 제안' })).getAllByRole('option')[0]!.textContent).toContain(abbr));
    fireEvent.keyDown(inp, { key: 'Enter', shiftKey: true });
  };
  const attrsOf = (d: import('yjs').Doc, eid: string) => liveItems(d).entities.find((e) => e.id === eid)!.attrs;
  it('[TP2406R2-01][BH-model-169] 다른 엔터티의 도메인 조회가 늦어도 용어 없는 직접 입력은 바로 문서에 반영', async () => {
    const slow = gateOf();
    const { control } = await open('/model?area=a1', 'tmod', { domainDelay: (id) => (id === 'd-code2' ? slow.p : undefined) });
    await ready();
    await addAttr('e-ord', '고객등급', 'CUST_GRD');
    await addAttr('e-cust', '비고');
    // A(주문)의 도메인 응답은 아직 — B(고객)는 기다리지 않는다
    expect(attrsOf(docOf(control), 'e-cust').map((a) => a.name)).toContain('비고');
    expect(attrsOf(docOf(control), 'e-ord').map((a) => a.name)).not.toContain('고객등급');
    await act(async () => {
      slow.release();
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(attrsOf(docOf(control), 'e-ord').find((a) => a.name === '고객등급')).toMatchObject({ phys: 'CUST_GRD', type: 'C', len: 2 });
  });
  it('[TP2406R2-01][BH-model-169] 조회를 기다리는 중 영역을 옮겨도 직접 입력은 남고 · 기다리던 속성은 이름 · 물리명만 반영하고 안내', async () => {
    const slow = gateOf();
    const a2 = area({ id: 'a2', name: '급여', systemCode: 'ERP' });
    const { control, view } = await open('/model?area=a1', 'tmod', { areas: [A1, a2], domainDelay: (id) => (id === 'd-code2' ? slow.p : undefined) });
    await ready();
    const old = docOf(control);
    const saves = control.saves;
    await addAttr('e-ord', '고객등급', 'CUST_GRD');
    await addAttr('e-cust', '비고');
    await view.go('/model?area=a2');
    await waitFor(() => expect($('h1')!.textContent).toBe('급여'));
    expect(attrsOf(old, 'e-cust').map((a) => a.name)).toContain('비고');
    expect(attrsOf(old, 'e-ord').find((a) => a.name === '고객등급')).toMatchObject({ phys: 'CUST_GRD', dom: '코드C2', type: null, len: null });
    expect(control.saves).toBeGreaterThanOrEqual(saves + 2);
    expect(toasts()).toContain('도메인을 기다리던 속성 1개는 타입 · 길이 없이 반영했습니다 — 속성 상세에서 고르세요');
    // 늦게 온 응답은 닫힌 문서에 다시 쓰지 않는다
    let n = 0;
    old.on('update', () => n++);
    await act(async () => {
      slow.release();
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(n).toBe(0);
  });
  it('[TP2406r-R1-01][BH-model-503] 서버 미저장 편집 없이 속성 입력만 대기 중이어도 이동을 가로채 확정 · 보관한 뒤 이동', async () => {
    const store = createRecoverStore(memoryKv(), { loadId: 'T' });
    restores.push(installRecoverStore(store));
    const slow = gateOf();
    const { view } = await open('/model?area=a1', 'tmod', { port: { ackDelay: 100000 }, domainDelay: (id) => (id === 'd-code2' ? slow.p : undefined) });
    await ready();
    await act(async () => {
      await store.ready();
    });
    await addAttr('e-ord', '고객등급', 'CUST_GRD'); // 도메인 응답을 기다리는 입력 — 문서에는 아직 없음
    await view.go('/mypage');
    await waitFor(() => expect(loc()).toBe('/mypage'));
    const L = await store.list('tmod', 'a1');
    expect(L).toHaveLength(1);
    expect(L[0]!.copy.entities.find((e) => e.id === 'e-ord')!.attrs.map((a) => a.name)).toContain('고객등급');
    slow.release();
  });
  it('[TP2406R2-01][BH-model-171] 같은 엔터티 — 앞 속성이 조회를 기다리면 뒤의 직접 입력도 그 뒤에 (순서 유지)', async () => {
    const slow = gateOf();
    const { control } = await open('/model?area=a1', 'tmod', { domainDelay: (id) => (id === 'd-code2' ? slow.p : undefined) });
    await ready();
    await addAttr('e-ord', '고객등급', 'CUST_GRD');
    await addAttr('e-ord', '비고');
    expect(attrsOf(docOf(control), 'e-ord').map((a) => a.name)).not.toContain('비고');
    await act(async () => {
      slow.release();
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(attrsOf(docOf(control), 'e-ord').slice(-2).map((a) => a.name)).toEqual(['고객등급', '비고']);
  });
  it('[TP2406c-R1-01][BH-model-169] 조회를 기다리는 중 시스템 전체(조회 전용)를 열면 확정한 입력은 보존 — 닫은 뒤 다시 검사해 반영', async () => {
    const slow = gateOf();
    const { control } = await open('/model?area=a1', 'tmod', { domainDelay: (id) => (id === 'd-code2' ? slow.p : undefined) });
    await ready();
    await addAttr('e-ord', '고객등급', 'CUST_GRD');
    fireEvent.click($('#b-sys')!);
    await waitFor(() => expect($('#sysview')).toBeTruthy());
    await act(async () => {
      slow.release();
      await new Promise((r) => setTimeout(r, 50));
    });
    // 멈춘 동안에는 쓰지 않는다
    expect(attrsOf(docOf(control), 'e-ord').map((a) => a.name)).not.toContain('고객등급');
    fireEvent.click($('#b-sys')!);
    await waitFor(() => expect($('#sysview')).toBeNull());
    await waitFor(() => expect(attrsOf(docOf(control), 'e-ord').find((a) => a.name === '고객등급')).toMatchObject({ phys: 'CUST_GRD', type: 'C', len: 2 }));
  });
  /** 시스템 전체를 연 채로 그 안에서 다른 영역(급여)을 연다 — 쓰기 멈춤이 풀리기 전에 화면이 닫히는 경로 */
  const openFromSys = async (id: string, name: string) => {
    const card = await waitFor(() => {
      const c = document.querySelector<HTMLElement>(`#sysview .sys-area[data-area="${id}"]`);
      expect(c).toBeTruthy();
      return c!;
    });
    fireEvent.click(within(card).getByText('열기'));
    await waitFor(() => expect($('h1')!.textContent).toBe(name));
  };
  it('[TP2406c-R1-01][BH-model-169] 조회 응답 뒤 시스템 전체(멈춤)에서 다른 영역을 열어도 확정한 입력은 받은 도메인 그대로 반영', async () => {
    const slow = gateOf();
    const a2 = area({ id: 'a2', name: '급여', systemCode: 'ERP' });
    const { control } = await open('/model?area=a1', 'tmod', { areas: [A1, a2], domainDelay: (id) => (id === 'd-code2' ? slow.p : undefined) });
    await ready();
    const old = docOf(control);
    await addAttr('e-ord', '고객등급', 'CUST_GRD');
    fireEvent.click($('#b-sys')!);
    await waitFor(() => expect($('#sysview')).toBeTruthy());
    await act(async () => {
      slow.release();
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(attrsOf(old, 'e-ord').map((a) => a.name)).not.toContain('고객등급');
    await openFromSys('a2', '급여');
    expect(attrsOf(old, 'e-ord').find((a) => a.name === '고객등급')).toMatchObject({ phys: 'CUST_GRD', dom: '코드C2', type: 'C', len: 2 });
    expect(toasts()).not.toContain(SYS_RO_MSG);
  });
  it('[TP2406c-R1-01][BH-model-169] 조회를 기다리며 시스템 전체(멈춤)에서 다른 영역을 열어도 이름 · 물리명은 반영하고 안내', async () => {
    const slow = gateOf();
    const a2 = area({ id: 'a2', name: '급여', systemCode: 'ERP' });
    const { control } = await open('/model?area=a1', 'tmod', { areas: [A1, a2], domainDelay: (id) => (id === 'd-code2' ? slow.p : undefined) });
    await ready();
    const old = docOf(control);
    await addAttr('e-ord', '고객등급', 'CUST_GRD');
    fireEvent.click($('#b-sys')!);
    await waitFor(() => expect($('#sysview')).toBeTruthy());
    await openFromSys('a2', '급여');
    expect(attrsOf(old, 'e-ord').find((a) => a.name === '고객등급')).toMatchObject({ phys: 'CUST_GRD', dom: '코드C2', type: null, len: null });
    expect(toasts()).toContain('도메인을 기다리던 속성 1개는 타입 · 길이 없이 반영했습니다 — 속성 상세에서 고르세요');
  });
  it('[TP2406c-R1-01][TP2406-02] 멈춘 동안 권한이 회수된 뒤 다른 영역을 열면 쓰지 않고 몇 개를 반영하지 못했는지 알린다', async () => {
    const slow = gateOf();
    const a2 = area({ id: 'a2', name: '급여', systemCode: 'ERP' });
    const { control } = await open('/model?area=a1', 'tmod', { areas: [A1, a2], domainDelay: (id) => (id === 'd-code2' ? slow.p : undefined) });
    await ready();
    const old = docOf(control);
    await addAttr('e-ord', '고객등급', 'CUST_GRD');
    fireEvent.click($('#b-sys')!);
    await waitFor(() => expect($('#sysview')).toBeTruthy());
    act(() => control.lock('revoked'));
    await openFromSys('a2', '급여');
    expect(attrsOf(old, 'e-ord').map((a) => a.name)).not.toContain('고객등급');
    expect(toasts()).toContain('편집 권한이 바뀌었습니다(다른 탭에서 역할 · 담당 시스템이 회수됨) — 새로고침하면 조회 전용으로 열립니다 — 기다리던 속성 1개를 반영하지 못했습니다');
  });
});

describe('수정 4 — 재리뷰 3 TP2406c-R3-01: 쓰기 멈춤 중 도메인 조회 상태(대기 · 성공 · 실패) × 멈춤 해제 / 다른 영역', () => {
  const gateOf = () => {
    let release!: () => void;
    const p = new Promise<void>((r) => (release = r));
    return { p, release };
  };
  const attrsOf = (d: import('yjs').Doc, eid: string) => liveItems(d).entities.find((e) => e.id === eid)!.attrs;
  /** 기존 속성(고객 · 누적금액)을 용어로 바꿔 확정 */
  const editAmt = async (name: string, abbr: string) => {
    fireEvent.doubleClick(node('e-cust').querySelector('[data-a="a-amt"]')!);
    const inp = screen.getByRole('combobox', { name: '속성 이름' });
    fireEvent.change(inp, { target: { value: name } });
    await waitFor(() => expect(within(screen.getByRole('listbox', { name: '용어 제안' })).getAllByRole('option')[0]!.textContent).toContain(abbr));
    fireEvent.keyDown(inp, { key: 'Enter' });
  };
  /** 새 속성(주문)을 용어로 확정 */
  const addOrd = async (name: string, abbr: string) => {
    fireEvent.click(node('e-ord'));
    key('Enter');
    const inp = await waitFor(() => screen.getByRole('combobox', { name: '속성 이름' }));
    fireEvent.change(inp, { target: { value: name } });
    await waitFor(() => expect(within(screen.getByRole('listbox', { name: '용어 제안' })).getAllByRole('option')[0]!.textContent).toContain(abbr));
    fireEvent.keyDown(inp, { key: 'Enter', shiftKey: true });
  };
  const openSys = async () => {
    fireEvent.click($('#b-sys')!);
    await waitFor(() => expect($('#sysview')).toBeTruthy());
  };
  const closeSys = async () => {
    fireEvent.click($('#b-sys')!);
    await waitFor(() => expect($('#sysview')).toBeNull());
  };
  const openFromSys = async (id: string, name: string) => {
    const card = await waitFor(() => {
      const c = document.querySelector<HTMLElement>(`#sysview .sys-area[data-area="${id}"]`);
      expect(c).toBeTruthy();
      return c!;
    });
    fireEvent.click(within(card).getByText('열기'));
    await waitFor(() => expect($('h1')!.textContent).toBe(name));
  };
  const settle = (g: { release: () => void }) =>
    act(async () => {
      g.release();
      await new Promise((r) => setTimeout(r, 50));
    });
  const AMT0 = { name: '누적금액', phys: 'ACC_AMT', type: 'N', len: 15, scale: 2 };
  const a2 = area({ id: 'a2', name: '급여', systemCode: 'ERP' });

  it('[TP2406c-R3-01][TP2406R1-03] 실패 × 다른 영역 — 멈춘 동안 조회가 실패하면 기존 속성 · 새 속성 모두 쓰지 않고 실패를 안내', async () => {
    const slow = gateOf();
    const failDomains = new Set<string>();
    const { control } = await open('/model?area=a1', 'tmod', { areas: [A1, a2], failDomains, domainDelay: (id) => (id === 'd-code2' ? slow.p : undefined) });
    await ready();
    const old = docOf(control);
    await editAmt('고객등급', 'CUST_GRD');
    await addOrd('거래코드', 'TRD_CD');
    const ord0 = attrsOf(old, 'e-ord').length;
    await openSys();
    failDomains.add('d-code2');
    await settle(slow);
    await openFromSys('a2', '급여');
    // 이름 · 물리명 · 타입 · 길이 · 소수점 모두 그대로 · 새 속성도 만들지 않는다
    expect(attrsOf(old, 'e-cust').find((a) => a.id === 'a-amt')).toMatchObject(AMT0);
    expect(attrsOf(old, 'e-ord')).toHaveLength(ord0);
    expect(toasts()).toContain('‘고객등급’ · ‘거래코드’ 용어의 도메인을 읽지 못해 속성 2개를 바꾸지 않았습니다 — 영역을 다시 열어 시도하세요');
    expect(toasts().some((t) => t?.includes('타입 · 길이 없이 반영했습니다'))).toBe(false);
  });
  it('[TP2406c-R3-01][TP2406R1-03] 실패 × 같은 영역 멈춤 해제 — 속성은 그대로 + 오류 토스트 · [다시 시도]', async () => {
    const slow = gateOf();
    const failDomains = new Set<string>();
    const { control } = await open('/model?area=a1', 'tmod', { failDomains, domainDelay: (id) => (id === 'd-code2' ? slow.p : undefined) });
    await ready();
    await editAmt('고객등급', 'CUST_GRD');
    await openSys();
    failDomains.add('d-code2');
    await settle(slow);
    await closeSys();
    const alert = await waitFor(() => screen.getByRole('alert'));
    expect(alert.textContent).toContain('‘고객등급’ 용어의 도메인을 읽지 못해 속성을 바꾸지 않았습니다');
    expect(attrsOf(docOf(control), 'e-cust').find((a) => a.id === 'a-amt')).toMatchObject(AMT0);
    failDomains.clear();
    fireEvent.click(within(alert).getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(attrsOf(docOf(control), 'e-cust').find((a) => a.id === 'a-amt')).toMatchObject({ name: '고객등급', phys: 'CUST_GRD', type: 'C', len: 2, scale: null }));
  });
  it('[TP2406c-R3-01] 대기 × 같은 영역 멈춤 해제 — 멈춤이 먼저 풀리고 응답이 나중에 와도 받은 도메인으로 반영', async () => {
    const slow = gateOf();
    const { control } = await open('/model?area=a1', 'tmod', { domainDelay: (id) => (id === 'd-code2' ? slow.p : undefined) });
    await ready();
    await editAmt('고객등급', 'CUST_GRD');
    await openSys();
    await closeSys();
    expect(attrsOf(docOf(control), 'e-cust').find((a) => a.id === 'a-amt')).toMatchObject(AMT0);
    await settle(slow);
    await waitFor(() => expect(attrsOf(docOf(control), 'e-cust').find((a) => a.id === 'a-amt')).toMatchObject({ name: '고객등급', phys: 'CUST_GRD', type: 'C', len: 2, scale: null }));
  });
  it('[TP2406c-R3-01] 성공 × 다른 영역(기존 속성) — 받은 타입 · 길이 · 소수점으로 반영 · ‘타입 없이’ 안내 없음', async () => {
    const slow = gateOf();
    const { control } = await open('/model?area=a1', 'tmod', { areas: [A1, a2], domainDelay: (id) => (id === 'd-code2' ? slow.p : undefined) });
    await ready();
    const old = docOf(control);
    await editAmt('고객등급', 'CUST_GRD');
    await openSys();
    await settle(slow);
    expect(attrsOf(old, 'e-cust').find((a) => a.id === 'a-amt')).toMatchObject(AMT0);
    await openFromSys('a2', '급여');
    expect(attrsOf(old, 'e-cust').find((a) => a.id === 'a-amt')).toMatchObject({ name: '고객등급', phys: 'CUST_GRD', type: 'C', len: 2, scale: null });
    expect(toasts().some((t) => t?.includes('타입 · 길이 없이 반영했습니다') || t?.includes('도메인을 읽지 못해'))).toBe(false);
  });
  it('[TP2406c-R3-01] 대기 × 다른 영역(기존 속성) — 이름 · 물리명 반영 · 타입 · 길이는 비우고 안내', async () => {
    const slow = gateOf();
    const { control } = await open('/model?area=a1', 'tmod', { areas: [A1, a2], domainDelay: (id) => (id === 'd-code2' ? slow.p : undefined) });
    await ready();
    const old = docOf(control);
    await editAmt('고객등급', 'CUST_GRD');
    await openSys();
    await openFromSys('a2', '급여');
    expect(attrsOf(old, 'e-cust').find((a) => a.id === 'a-amt')).toMatchObject({ name: '고객등급', phys: 'CUST_GRD', type: null, len: null, scale: null });
    expect(toasts()).toContain('도메인을 기다리던 속성 1개는 타입 · 길이 없이 반영했습니다 — 속성 상세에서 고르세요');
  });
});

describe('수정 3 — 넘김 TP2406R2-02 (F-476)', () => {
  it('[TP2406R2-02][BH-model-168] ‘비슷한 용어 보기’ 응답 전에 검색어를 바꾸면 늦은 응답은 버린다 — 이전 후보가 다시 보이지 않음', async () => {
    let release!: () => void;
    let hold: Promise<void> | null = null;
    await open('/model?area=a1', 'tmod', { termDelay: (q) => (q === '고객' ? (hold ?? undefined) : undefined) });
    await ready();
    fireEvent.click(node('e-ord'));
    key('Enter');
    const inp = screen.getByRole('combobox', { name: '속성 이름' });
    fireEvent.change(inp, { target: { value: '고객등급x' } });
    const lb = () => screen.getByRole('listbox', { name: '용어 제안' });
    await waitFor(() => expect(within(lb()).getByText('비슷한 용어 2개 보기')).toBeTruthy());
    hold = new Promise<void>((r) => (release = r));
    fireEvent.mouseDown(within(lb()).getByText('비슷한 용어 2개 보기'));
    fireEvent.change(inp, { target: { value: '거래x' } });
    await waitFor(() => expect(within(lb()).getByText('비슷한 용어 2개 보기')).toBeTruthy());
    await act(async () => {
      release();
      await new Promise((r) => setTimeout(r, 50));
    });
    const texts = within(lb()).getAllByRole('option').map((o) => o.textContent ?? '');
    expect(texts.some((t) => t.includes('고객등급'))).toBe(false);
    expect(texts.some((t) => t.includes('돌아가기'))).toBe(false);
    expect(texts).toContain('단어 후보 등록 — ‘거래x’');
  });
  it('[F-770][BH-model-168] 비슷한 용어 — 건수를 센 묶음을 목록 열기에 그대로(재조회 없음) · 입력이 바뀌면 진행 중 조각 요청 취소', async () => {
    const seen: Array<{ q: string; signal: AbortSignal | null | undefined }> = [];
    const hold = new Promise<void>(() => {});
    await open('/model?area=a1', 'tmod', { termSeen: (q, signal) => seen.push({ q, signal }), termDelay: (q) => (q === '주문' || q === '문x' ? hold : undefined) });
    await ready();
    fireEvent.click(node('e-ord'));
    key('Enter');
    const inp = screen.getByRole('combobox', { name: '속성 이름' });
    fireEvent.change(inp, { target: { value: '고객등급x' } });
    const lb = () => screen.getByRole('listbox', { name: '용어 제안' });
    await waitFor(() => expect(within(lb()).getByText('비슷한 용어 2개 보기')).toBeTruthy());
    const before = seen.length;
    fireEvent.mouseDown(within(lb()).getByText('비슷한 용어 2개 보기'));
    await waitFor(() => expect(within(lb()).getByText('← ‘고객등급x’ 포함 용어로 돌아가기')).toBeTruthy());
    expect(seen.length).toBe(before);
    // 응답이 오지 않는 조각(‘주문’ · ‘문x’)을 기다리는 사이 입력을 바꾸면 그 요청들은 취소된다
    fireEvent.change(inp, { target: { value: '주문x' } });
    await waitFor(() => expect(seen.filter((s) => s.q === '주문' || s.q === '문x').length).toBeGreaterThanOrEqual(2));
    const slow = seen.filter((s) => s.q === '주문' || s.q === '문x');
    expect(slow.every((s) => s.signal && !s.signal.aborted)).toBe(true);
    fireEvent.change(inp, { target: { value: '거래' } });
    await waitFor(() => expect(slow.every((s) => s.signal?.aborted)).toBe(true));
  });
});

describe('수정 4 — 재리뷰 3 TP2406R3-01 · 02', () => {
  const gateOf = () => {
    let release!: () => void;
    const p = new Promise<void>((r) => (release = r));
    return { p, release };
  };
  const pickOnAmt = async (q: string, abbr: string) => {
    fireEvent.doubleClick(node('e-cust').querySelector('[data-a="a-amt"]')!);
    const inp = screen.getByRole('combobox', { name: '속성 이름' });
    fireEvent.change(inp, { target: { value: q } });
    await waitFor(() => expect(within(screen.getByRole('listbox', { name: '용어 제안' })).getAllByRole('option')[0]!.textContent).toContain(abbr));
    fireEvent.keyDown(inp, { key: 'Enter' });
  };
  it('[TP2406R3-01][BH-model-169] 기존 속성(타입 · 길이 있음)에 용어 확정 뒤 조회 중 영역 이동 — 이름 · 물리명 · 도메인명 반영, 타입 · 길이 · 소수점은 비움', async () => {
    const slow = gateOf();
    const a2 = area({ id: 'a2', name: '급여', systemCode: 'ERP' });
    const { control, view } = await open('/model?area=a1', 'tmod', { areas: [A1, a2], domainDelay: (id) => (id === 'd-code2' ? slow.p : undefined) });
    await ready();
    const old = docOf(control);
    expect(liveItems(old).entities[0]!.attrs.find((a) => a.id === 'a-amt')).toMatchObject({ type: 'N', len: 15, scale: 2 });
    await pickOnAmt('고객등급', 'CUST_GRD');
    await view.go('/model?area=a2');
    await waitFor(() => expect($('h1')!.textContent).toBe('급여'));
    expect(liveItems(old).entities[0]!.attrs.find((a) => a.id === 'a-amt')).toMatchObject({ name: '고객등급', phys: 'CUST_GRD', dom: '코드C2', type: null, len: null, scale: null });
    expect(toasts()).toContain('도메인을 기다리던 속성 1개는 타입 · 길이 없이 반영했습니다 — 속성 상세에서 고르세요');
    slow.release();
  });
  it('[TP2406R3-02] 기다리는 사이 다른 편집으로 건너뛴 속성은 반영 수에 넣지 않고 따로 안내', async () => {
    const slow = gateOf();
    const a2 = area({ id: 'a2', name: '급여', systemCode: 'ERP' });
    const { control, view } = await open('/model?area=a1', 'tmod', { areas: [A1, a2], domainDelay: (id) => (id === 'd-code2' ? slow.p : undefined) });
    await ready();
    const old = docOf(control);
    await pickOnAmt('고객등급', 'CUST_GRD');
    act(() => control.remote((d) => (((d.getMap('entities').get('e-cust') as import('yjs').Map<unknown>).get('attrs') as import('yjs').Map<import('yjs').Map<unknown>>).get('a-amt')!.set('name', '남이고침'))));
    await view.go('/model?area=a2');
    await waitFor(() => expect($('h1')!.textContent).toBe('급여'));
    expect(liveItems(old).entities[0]!.attrs.find((a) => a.id === 'a-amt')).toMatchObject({ name: '남이고침', type: 'N', len: 15, scale: 2 });
    const ts = toasts();
    expect(ts.some((t) => t.startsWith('도메인을 기다리던 속성'))).toBe(false);
    expect(ts).toContain('기다리는 사이 다른 편집이 있던 속성 1개는 반영하지 않았습니다 — 다시 입력하세요');
    slow.release();
  });
  it('[F-478] 값이 이미 모두 같은 속성에 같은 용어를 다시 확정 · 조회 중 떠남 = 바뀐 것이 없으면 반영 수에 넣지 않는다', async () => {
    const slow = gateOf();
    const a2 = area({ id: 'a2', name: '급여', systemCode: 'ERP' });
    const { control, view } = await open('/model?area=a1', 'tmod', { areas: [A1, a2], domainDelay: (id) => (id === 'd-code2' ? slow.p : undefined) });
    await ready();
    const old = docOf(control);
    // 떠날 때 쓰는 값(이름 · 물리명 · 도메인 이름 · 표준 표시, 타입 · 길이 · 소수점 비움)과 이미 똑같게
    act(() =>
      control.remote((d) => {
        const a = ((d.getMap('entities').get('e-cust') as import('yjs').Map<unknown>).get('attrs') as import('yjs').Map<import('yjs').Map<unknown>>).get('a-amt')!;
        for (const [k, v] of Object.entries({ name: '고객등급', phys: 'CUST_GRD', dom: '코드C2', type: null, len: null, scale: null, s: 'ok', term: 't1' })) a.set(k, v);
      }),
    );
    await pickOnAmt('고객등급', 'CUST_GRD');
    await view.go('/model?area=a2');
    await waitFor(() => expect($('h1')!.textContent).toBe('급여'));
    expect(liveItems(old).entities[0]!.attrs.find((a) => a.id === 'a-amt')).toMatchObject({ name: '고객등급', phys: 'CUST_GRD', type: null });
    expect(toasts().some((t) => t!.startsWith('도메인을 기다리던 속성'))).toBe(false);
    slow.release();
  });
});

describe('시스템 바꾸기 — 영역 주소(TP2407f-R1-03)', () => {
  it('[TP2407f-R1-03][D-054] /model?area=<RQMS 영역> — 트리의 지금 시스템 = 화면이 연 영역의 시스템(요구사항관리)', async () => {
    await open('/model?area=r1', 'tmodin');
    await ready();
    fireEvent.click(screen.getByRole('button', { name: '시스템 바꾸기' }));
    const items = () => [...document.querySelectorAll<HTMLAnchorElement>('.tsys .menu.open a.mi')];
    await waitFor(() => expect(items()).toHaveLength(2));
    expect(items().filter((a) => a.getAttribute('aria-current') === 'true').map((a) => a.querySelector('span')!.textContent)).toEqual(['요구사항관리']);
  });
});

describe('G6F08 — 속성 이름을 용어로(FK · PK)', () => {
  it('[BH-model-167][BH-model-175] PK 이름을 용어로 바꿔 물리명 · 타입이 달라지면 자식 FK도 같은 물리명 · 타입 · 도메인 + 토스트, 용어 = 표준 표시 ok', async () => {
    const { control } = await open('/model?area=a1&focus=e-cust&attr=1');
    await ready();
    fireEvent.click(screen.getByRole('button', { name: '이름' }));
    const inp = screen.getByRole('combobox', { name: '속성 이름' });
    fireEvent.change(inp, { target: { value: '고객등급' } });
    await waitFor(() => expect(within(screen.getByRole('listbox', { name: '용어 제안' })).getAllByRole('option')[0]!.textContent).toContain('CUST_GRD'));
    fireEvent.keyDown(inp, { key: 'Enter' });
    const it = () => liveItems(docOf(control));
    await waitFor(() => expect(it().entities.find((e) => e.id === 'e-cust')!.attrs[0]).toMatchObject({ name: '고객등급', phys: 'CUST_GRD', type: 'C', len: 2, s: 'ok' }));
    await waitFor(() => expect(it().entities.find((e) => e.id === 'e-ord')!.attrs.find((a) => a.id === 'a-ocno')).toMatchObject({ phys: 'CUST_GRD', type: 'C', len: 2, dom: '코드C2' }));
    await waitFor(() => expect(toasts()).toContain('자식 FK 1개도 CUST_GRD(으)로 맞췄습니다'));
  });
  it('[BH-model-166] FK 이름을 용어로 — 이름 · 물리명만 새 용어, 타입 · 도메인은 그대로 + 토스트 끝 ‘· FK라 타입·도메인은 부모를 따릅니다’', async () => {
    const { control } = await open('/model?area=a1&focus=e-ord&attr=2');
    await ready();
    const before = liveItems(docOf(control)).entities.find((e) => e.id === 'e-ord')!.attrs.find((a) => a.id === 'a-ocno')!;
    fireEvent.click(screen.getByRole('button', { name: '이름' }));
    const inp = screen.getByRole('combobox', { name: '속성 이름' });
    fireEvent.change(inp, { target: { value: '고객등급' } });
    await waitFor(() => expect(within(screen.getByRole('listbox', { name: '용어 제안' })).getAllByRole('option')[0]!.textContent).toContain('CUST_GRD'));
    fireEvent.keyDown(inp, { key: 'Enter' });
    await waitFor(() => expect(liveItems(docOf(control)).entities.find((e) => e.id === 'e-ord')!.attrs.find((a) => a.id === 'a-ocno')).toMatchObject({ name: '고객등급', phys: 'CUST_GRD', type: before.type, len: before.len, dom: before.dom }));
    await waitFor(() => expect(toasts().join('|')).toContain('· FK라 타입·도메인·보안 속성은 부모를 따릅니다'));
  });
});

describe('G6F08 수정 1 — PK 전파 한 단위 · 조회 뒤 최신 문서', () => {
  const gate = () => {
    let release!: () => void;
    const p = new Promise<void>((r) => (release = r));
    return { p, release };
  };
  const at = (c: Parameters<typeof docOf>[0], eid: string, aid: string) => liveItems(docOf(c)).entities.find((e) => e.id === eid)!.attrs.find((a) => a.id === aid)!;
  it('[TPG6F08-01][BH-model-167] PK 용어 변경 + 자식 FK 전파 = 한 편집 — 실행 취소 한 번에 부모 · 자식 둘 다 돌아감', async () => {
    const { control } = await open('/model?area=a1&focus=e-cust&attr=1');
    await ready();
    fireEvent.click(screen.getByRole('button', { name: '이름' }));
    const inp = screen.getByRole('combobox', { name: '속성 이름' });
    fireEvent.change(inp, { target: { value: '고객등급' } });
    await waitFor(() => expect(within(screen.getByRole('listbox', { name: '용어 제안' })).getAllByRole('option')[0]!.textContent).toContain('CUST_GRD'));
    fireEvent.keyDown(inp, { key: 'Enter' });
    await waitFor(() => expect(at(control, 'e-ord', 'a-ocno')).toMatchObject({ phys: 'CUST_GRD', type: 'C', len: 2 }));
    expect(at(control, 'e-cust', 'a-cno')).toMatchObject({ name: '고객등급', phys: 'CUST_GRD' });
    key('z', { ctrlKey: true });
    expect(toasts()).toContain('내 편집 1건을 되돌렸습니다 · 다른 사람의 편집은 그대로입니다');
    expect(at(control, 'e-cust', 'a-cno')).toMatchObject({ name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10, dom: '번호V10' });
    expect(at(control, 'e-ord', 'a-ocno')).toMatchObject({ phys: 'CUST_NO', type: 'V', len: 10, dom: '번호V10' });
  });
  it('[TPG6F08-04][BH-model-262] 도메인 조회 중 FK 짝이 풀리면 그 자식에는 쓰지 않는다(응답 뒤 최신 문서 기준)', async () => {
    const slow = gate();
    const { control } = await open('/model?area=a1&focus=e-cust&attr=1', 'tmod', { domainDelay: (id) => (id === 'd-name100' ? slow.p : undefined) });
    await ready();
    const s = (await waitFor(() => $('#ag-dom'))) as HTMLSelectElement;
    await waitFor(() => expect([...s.options].map((o) => o.value)).toContain('명V100'));
    fireEvent.change(s, { target: { value: '명V100' } });
    act(() => control.remote((d) => ((d.getMap('relations').get('r-co') as import('yjs').Map<unknown>).get('fk') as import('yjs').Map<string>).delete('a-ocno')));
    await act(async () => slow.release());
    await waitFor(() => expect(at(control, 'e-cust', 'a-cno')).toMatchObject({ dom: '명V100', type: 'V', len: 100 }));
    expect(at(control, 'e-ord', 'a-ocno')).toMatchObject({ dom: '번호V10', type: 'V', len: 10 });
  });
  it('[TPG6F08-04] 도메인 조회 중 그 속성이 다른 편집으로 바뀌면 쓰지 않고 안내', async () => {
    const slow = gate();
    const { control } = await open('/model?area=a1&focus=e-cust&attr=1', 'tmod', { domainDelay: (id) => (id === 'd-name100' ? slow.p : undefined) });
    await ready();
    const s = (await waitFor(() => $('#ag-dom'))) as HTMLSelectElement;
    await waitFor(() => expect([...s.options].map((o) => o.value)).toContain('명V100'));
    fireEvent.change(s, { target: { value: '명V100' } });
    act(() => control.remote((d) => (((d.getMap('entities').get('e-cust') as import('yjs').Map<unknown>).get('attrs') as import('yjs').Map<import('yjs').Map<unknown>>).get('a-cno')!.set('len', 12))));
    await act(async () => slow.release());
    await waitFor(() => expect(toasts()).toContain('그 사이 ‘고객번호’ 속성이 바뀌어 도메인을 바꾸지 않았습니다 — 다시 고르세요'));
    expect(at(control, 'e-cust', 'a-cno')).toMatchObject({ dom: '번호V10', len: 12 });
    expect(at(control, 'e-ord', 'a-ocno')).toMatchObject({ dom: '번호V10', len: 10 });
  });
  it('[F-759][BH-model-262] 도메인 조회 중 서버 판정만 표준(ok)으로 바뀌면 응답 뒤 최신 판정으로 막는다(조회 시작 때 판정을 쓰지 않음)', async () => {
    const slow = gate();
    let rows: Array<{ itemId: string; entityId: string; s: string }> = [{ itemId: 'a-cno', entityId: 'e-cust', s: 'unreg' }];
    const { control, view } = await open('/model?area=a1&focus=e-cust&attr=1', 'tmod', { std: () => rows, domainDelay: (id) => (id === 'd-name100' ? slow.p : undefined) });
    await ready();
    const s = (await waitFor(() => $('#ag-dom'))) as HTMLSelectElement;
    await waitFor(() => expect([...s.options].map((o) => o.value)).toContain('명V100'));
    fireEvent.change(s, { target: { value: '명V100' } });
    // 조회를 기다리는 사이 서버 판정만 바뀜(문서는 그대로) — 판정 다시 읽기
    rows = [{ itemId: 'a-cno', entityId: 'e-cust', s: 'ok' }];
    await act(async () => {
      await view.queryClient.invalidateQueries({ queryKey: ['std-align'] });
    });
    // 새 판정이 화면(속성 행 점)에 그려진 뒤 응답을 푼다
    await waitFor(() => expect(document.querySelector('.dot-i.s-ok')).toBeTruthy());
    await act(async () => slow.release());
    await waitFor(() => expect(toasts()).toContain('표준 용어가 도메인을 정합니다 — 바꾸려면 용어를 바꾸거나 예외로 등록하세요'));
    expect(at(control, 'e-cust', 'a-cno')).toMatchObject({ dom: '번호V10', type: 'V', len: 10 });
  });
});

describe('G6F08 — 속성 상세 · 제약 탭 · 영역 요약', () => {
  const seedStd = () => {
    const s = sampleSnapshot();
    const cust = s.entities.find((e) => e.id === 'e-cust')!;
    return sampleSnapshot({ entities: [{ ...cust, reqDoc: 'AP-9', attrs: cust.attrs.map((a) => (a.id === 'a-cnm' ? { ...a, s: 'unreg' as const, cand: true as const } : a)) }, ...s.entities.filter((e) => e.id !== 'e-cust')] });
  };
  it('[BH-model-277][BH-model-276][BH-model-251][BH-model-250] 미등록 속성 = 상태 점 · ‘· 후보’ · 표준 문장 · [표준 맞추기 · 용어 자동분석 · 예외로 유지] → 예외 기록, 엔터티 용어 신청 중 배지', async () => {
    const { control } = await open('/model?area=a1&focus=e-cust&attr=2', 'tmod', { port: { seed: seedStd() } });
    await ready();
    const row = $('tr[data-a="a-cnm"]')!;
    expect(row.querySelector('.dot-i.s-unreg')!.getAttribute('title')).toBe('미등록 단어');
    expect(row.textContent).toContain('· 후보');
    expect(row.getAttribute('aria-label')).toBe('고객명, 미등록 단어');
    expect($('#rp')!.textContent).toContain('엔터티 용어 신청 중');
    expect($('#rp')!.textContent).toMatch(/분류어 ‘기본’ → _M/);
    const det = $('.ag-det')!;
    expect(det.textContent).toContain('사전에 없는 단어가 있습니다 — 후보로 올리거나 예외로 남기세요');
    expect(within(det as HTMLElement).getByRole('link', { name: '표준 맞추기' }).getAttribute('href')).toContain('/standardize?area=a1&f=todo&e=e-cust&a=a-cnm');
    expect(within(det as HTMLElement).getByRole('link', { name: '용어 자동분석' }).getAttribute('href')).toBe('/term-wizard?area=a1&from=model&ents=e-cust&e=e-cust&a=a-cnm');
    fireEvent.click(within(det as HTMLElement).getByRole('button', { name: '예외로 유지' }));
    const dlg = screen.getByRole('dialog');
    fireEvent.change(within(dlg).getByRole('textbox'), { target: { value: '외부 연계 이름' } });
    fireEvent.click(within(dlg).getByRole('button', { name: /예외 기록/ }));
    await waitFor(() => expect(liveItems(docOf(control)).entities.find((e) => e.id === 'e-cust')!.attrs.find((a) => a.id === 'a-cnm')).toMatchObject({ s: 'ex', exReason: '외부 연계 이름' }));
    expect(toasts().join('|')).toContain('예외로 기록했습니다');
  });
  it('[BH-model-289][BH-model-456][PH-R04] 기본값 — 문자 타입은 따옴표, Esc는 되돌림 · 숫자 타입은 숫자만 · 길이 · 소수점 dt/dd', async () => {
    const { control } = await open('/model?area=a1&focus=e-cust&attr=2');
    await ready();
    const dl = $('.ag-det dl')!;
    expect([...dl.querySelectorAll('dt')].map((x) => x.textContent)).toContain('길이 · 소수점');
    const def = $('#ag-def') as HTMLInputElement;
    fireEvent.change(def, { target: { value: 'N' } });
    fireEvent.blur(def);
    const cnm = () => liveItems(docOf(control)).entities.find((e) => e.id === 'e-cust')!.attrs.find((a) => a.id === 'a-cnm')!;
    await waitFor(() => expect(cnm().defaultValue).toBe("'N'"));
    expect(toasts().join('|')).toContain("문자 타입이라 따옴표를 붙여 'N'(으)로 저장했습니다");
    fireEvent.change(def, { target: { value: '버림' } });
    fireEvent.keyDown(def, { key: 'Escape' });
    expect(def.value).toBe("'N'");
    // 숫자 타입(누적금액 N) — 숫자만
    fireEvent.click($('tr[data-a="a-amt"]')!);
    await waitFor(() => expect($('.ag-det .ag-h')!.textContent).toContain('누적금액'));
    const def2 = $('#ag-def') as HTMLInputElement;
    fireEvent.change(def2, { target: { value: 'abc' } });
    def2.focus();
    fireEvent.keyDown(def2, { key: 'Enter' });
    await waitFor(() => expect(toasts().join('|')).toContain('숫자만 넣을 수 있습니다'));
    expect(liveItems(docOf(control)).entities.find((e) => e.id === 'e-cust')!.attrs.find((a) => a.id === 'a-amt')!.defaultValue).toBeUndefined();
  });
  it('[BH-model-262][BH-model-263] 도메인 칸 — FK는 고정 + 자물쇠 + 이유, 도메인을 비우면 (없음) 토스트', async () => {
    const { control } = await open('/model?area=a1&focus=e-ord&attr=2');
    await ready();
    const fix = $('tr[data-a="a-ocno"] td.ag-d .ag-fix')!;
    expect(fix.getAttribute('title')).toBe('FK는 부모 PK의 도메인을 따릅니다');
    expect(fix.querySelector('svg.lock')).toBeTruthy();
    expect($('#ag-dom-why')!.textContent).toContain('FK는 부모 PK의 도메인을 따릅니다');
    fireEvent.click($('tr[data-a="a-ono"]')!);
    const sel = (await waitFor(() => $('tr[data-a="a-ono"] select.ag-sel'))) as HTMLSelectElement;
    expect(sel.getAttribute('aria-label')).toBe('주문번호 도메인');
    // 고객(부모) 고객번호에 도메인을 두고 비우기 — PK면 자식 FK도
    fireEvent.click(node('e-cust'));
    fireEvent.click(await waitFor(() => $('tr[data-a="a-cno"]')!));
    const s2 = (await waitFor(() => $('#ag-dom'))) as HTMLSelectElement;
    fireEvent.change(s2, { target: { value: '' } });
    expect(liveItems(docOf(control)).entities.find((e) => e.id === 'e-cust')!.attrs[0]!.dom).toBeNull();
  });
  it('[BH-model-293][BH-model-291][BH-model-246][BH-model-244] 제약 탭 [+ 인덱스] = <테이블>_IX90 · 직접 추가 행 · 보안 탭 · 영역 요약 미준수 엔터티', async () => {
    const { control } = await open('/model?area=a1&mode=A&focus=e-cust', 'tmod', { port: { seed: seedStd() } });
    await ready();
    // 부제 분류 = 문서 분류 그대로(목업 1402 ‘분류 ’ + e.c — TP5405-03 이름 추정 없음). 이 시드의 고객은 분류 칸이 없다
    expect($('.rp-sub')!.textContent).toBe('CUST · 분류 ');
    fireEvent.click(screen.getByRole('tab', { name: '보안' }));
    expect($('#rpp-sec')!.textContent).toContain('도메인의 보안 속성을 상속합니다');
    fireEvent.click(screen.getByRole('tab', { name: '제약·인덱스' }));
    fireEvent.click(screen.getByRole('button', { name: '+ 인덱스' }));
    await waitFor(() => expect(liveItems(docOf(control)).entities.find((e) => e.id === 'e-cust')!.ix).toEqual([{ n: 'CUST_IX90', c: ['a-cnm'] }]));
    expect(toasts()).toContain('인덱스를 추가했습니다 · 이름은 명명 템플릿을 따릅니다');
    await waitFor(() => expect($('#rpp-cons tr[data-kind="IX"]:last-child')!.textContent).toContain('CUST_IX90'));
    expect(screen.getByRole('link', { name: '이름은 명명 템플릿을 따릅니다' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '패널 닫기' }));
    fireEvent.click($('#rp-tab')!);
    fireEvent.keyDown(document.body, { key: 'Escape' });
  });
});

describe('T-P6-302d — 자동완성 확정 때 참조 서명 기록(F-696 · D-188 4항)', () => {
  const S1 = { term: 't1', words: ['w-cust', 'w-grd'], dom: 'd-code2', h: '1'.repeat(64) };
  const S2 = { term: 't2', words: ['w-cust', 'w-grd', 'w-nm'], dom: 'd-name100', cls: 'c-nm', grp: 'g-1', h: '2'.repeat(64) };
  /** 이 시험 동안만 검색 결과 용어에 sig를 싣는다(틀린 형식도 — 끝나면 되돌림) */
  const withSig = (id: string, sig: unknown) => {
    const t = TERMS.find((x) => x.id === id)! as { sig?: unknown };
    t.sig = sig;
    restores.push(() => void delete t.sig);
  };
  const attrOf = (c: Parameters<typeof docOf>[0], eid: string, aid: string) => liveItems(docOf(c)).entities.find((e) => e.id === eid)!.attrs.find((a) => a.id === aid)!;
  const pick = async (inp: HTMLElement, q: string, abbr: string) => {
    fireEvent.change(inp, { target: { value: q } });
    await waitFor(() => expect(within(screen.getByRole('listbox', { name: '용어 제안' })).getAllByRole('option')[0]!.textContent).toContain(abbr));
    fireEvent.keyDown(inp, { key: 'Enter' });
  };

  it('기존 속성 — 용어 연결 = 그 sig · 다른 용어로 다시 연결 = 새 sig · 틀린 형식 sig 용어 = sig 지움', async () => {
    withSig('t1', S1);
    withSig('t2', S2);
    withSig('t4', { term: 't4' }); // h 없음 — 형식 틀림
    const { control } = await open('/model?area=a1');
    await ready();
    const edit = () => {
      fireEvent.doubleClick(node('e-cust').querySelector('[data-a="a-amt"]')!);
      return screen.getByRole('combobox', { name: '속성 이름' });
    };
    await pick(edit(), '고객등급명', 'CUST_GRD_NM');
    await waitFor(() => expect(attrOf(control, 'e-cust', 'a-amt')).toMatchObject({ term: 't2', s: 'ok', sig: S2 }));
    await pick(edit(), '고객등급', 'CUST_GRD');
    await waitFor(() => expect(attrOf(control, 'e-cust', 'a-amt')).toMatchObject({ term: 't1', phys: 'CUST_GRD', sig: S1 }));
    await pick(edit(), '거래코드', 'TRD_CD');
    await waitFor(() => expect(attrOf(control, 'e-cust', 'a-amt')).toMatchObject({ term: 't4', phys: 'TRD_CD' }));
    expect(attrOf(control, 'e-cust', 'a-amt').sig).toBeUndefined();
  });

  it('새 속성 — sig 있는 용어 = 그 sig · sig 없는 용어 = sig 칸 없음', async () => {
    withSig('t1', S1);
    const { control } = await open('/model?area=a1');
    await ready();
    fireEvent.click(node('e-ord'));
    key('Enter');
    const ord = () => liveItems(docOf(control)).entities.find((e) => e.id === 'e-ord')!;
    await pick(screen.getByRole('combobox', { name: '속성 이름' }), '고객등급', 'CUST_GRD');
    await waitFor(() => expect(ord().attrs.at(-1)).toMatchObject({ name: '고객등급', term: 't1', sig: S1 }));
    await pick(screen.getByRole('combobox', { name: '속성 이름' }), '거래구분', 'TRD_SE');
    await waitFor(() => expect(ord().attrs.at(-1)).toMatchObject({ name: '거래구분', term: 't3', s: 'ok' }));
    expect(ord().attrs.at(-1)!.sig).toBeUndefined();
    fireEvent.keyDown(screen.getByRole('combobox', { name: '속성 이름' }), { key: 'Escape' });
  });
});
