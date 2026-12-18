// @vitest-environment jsdom
// T-P2-406g 모델 화면 — 표 보기(PN-31G) · 사전 탭(PN-32) · 다이어그램 보기(DG-R01) · 트리 연동 · 트리 명령 · Ctrl+F. 가짜 catalog + 메모리 포트.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { liveItems, type Snapshot } from '@neodb/model-doc';
import { JUDGE_POLL_MAX, JUDGE_POLL_MS, docSigs } from '../src/pages/model/grid/gridModel';
import type { DictSearchItem } from '@neodb/api-client';
import { renderApp } from './render';
import { area, fakeCatalog, sys } from './catalogServer';
import { meOf } from './fixtures';
import { exitState } from '../src/session/sessionExit';
import { emptySnapshot, installFlowFakes, makePerfSnapshot, sampleSnapshot, useMemoryPort } from './modelFixtures';
import type { MemoryPortOptions } from '../src/pages/model/collabPort';
import { TREE_CMD_KEY, bridgeState, clearTree, publishTree, sendTree, stashTreeCmd } from '../src/shell/treeCmdBus';
import { ENT_MIME } from '../src/shell/ModelObjTree';
import { TERM_MIME } from '../src/pages/model/dict/DictTab';
import { REF_OTHER_SYS } from '../src/pages/model/refs/refImport';
import ELK from 'elkjs/lib/elk.bundled.js';
import { setLayoutEngineFactory, type LayoutEngine } from '../src/pages/model/canvas/layout';

beforeAll(() => installFlowFakes());
let restores: Array<() => void> = [];
afterEach(() => {
  cleanup();
  restores.forEach((r) => r());
  restores = [];
  localStorage.clear();
  sessionStorage.clear();
  publishTree(null);
});

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const $$ = (s: string) => [...document.querySelectorAll<HTMLElement>(s)];
const toasts = () => [...document.querySelectorAll('#toasts .toast .tx')].map((t) => t.textContent);
const toastBtn = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('#toasts .toast button')].find((b) => b.textContent === label)!;
const ERP = sys({ code: 'ERP', name: '통합ERP' });
const RQ = sys({ code: 'RQMS', name: '요구사항관리' });
const A1 = area({ id: 'a1', name: '인사관리', systemCode: 'ERP', version: { ver: 3, state: 'edit', baseVer: 2, rev: 1, work: null } });
const R1 = area({ id: 'r1', systemCode: 'RQMS', name: '요구사항', version: { ver: 1, state: 'edit', baseVer: null, rev: 1, work: null } });
const T = (id: string, name: string, abbr: string, dom: string | null, src: 'org' | 'common' = 'org'): DictSearchItem => ({ id, name, abbr, description: '', domainName: dom, kind: 'term', src, status: 'active', ver: 1 });
const TERMS = [T('t1', '고객등급', 'CUST_GRD', '코드C2'), T('t2', '고객등급명', 'CUST_GRD_NM', '명V100', 'common'), T('t5', '제출일자', 'SBMT_DT', null)];
const DOMS: DictSearchItem[] = [{ id: 'd-code2', name: '코드C2', abbr: '', description: '', domainName: null, kind: 'domain', src: 'org', status: 'active', ver: 1 }];

/** 보기 v1(주문만) · v2(비어 있음) · 예약 보기 phys */
const viewSnap = (): Snapshot =>
  sampleSnapshot({
    views: [
      ...sampleSnapshot().views,
      { id: 'v1', name: '주문 보기', imp: null, pos: [{ entity: 'e-ord', x: 40, y: 40 }] },
      { id: 'v2', name: '빈 보기', imp: null, pos: [] },
      { id: 'phys', name: '물리', imp: null, pos: [] },
    ],
  });

/** std = 서버 표준 판정(std-align) 속성 행 — 없으면 가짜 catalog 기본 응답 */
/** stdCalls = 표 보기 판정 조회 수(띠의 머리 조회 limit=1은 세지 않음) · stdFail = 이번 std-align 응답을 실패(error · 500) · 빈 목록(empty)으로 — null이면 정상 */
type GridOpen = { port?: MemoryPortOptions; std?: Array<{ itemId: string; entityId: string; s: string; sig?: () => string }>; stdCalls?: { n: number }; stdFail?: () => 'error' | 'empty' | null };
async function open(path: string, who = 'tmod', o: GridOpen = {}) {
  const mp = useMemoryPort({ seed: viewSnap(), ...o.port });
  restores.push(mp.restore);
  const f = fakeCatalog(meOf(who), [ERP, RQ], [A1, R1]);
  const base = f.responder;
  const responder: typeof base = async (url, init) => {
    const u = new URL(url, 'http://x');
    if (u.pathname === '/api/v1/dictionary/search') {
      const q = u.searchParams.get('q') ?? '';
      const kind = u.searchParams.get('kind');
      if (kind === 'domain') return { status: 200, body: { items: DOMS, mode: 'all', nextCursor: null, total: DOMS.length, totalCapped: false } };
      if (q === '많음') {
        const items = Array.from({ length: 80 }, (_, i) => T(`m${i}`, `많음${i}`, `MANY_${i}`, null));
        return { status: 200, body: { items, mode: 'contains', nextCursor: 'c', total: 13000, totalCapped: false } };
      }
      if (q === '상한') {
        // 서버 건수 상한(1,000) 도달 — total은 1,000에서 멈추고 totalCapped(F-765)
        const items = Array.from({ length: 80 }, (_, i) => T(`c${i}`, `상한${i}`, `CAP_${i}`, null));
        return { status: 200, body: { items, mode: 'contains', nextCursor: 'c', total: 1000, totalCapped: true } };
      }
      const items = TERMS.filter((t) => !q || t.name.includes(q) || t.abbr.includes(q.toUpperCase()));
      return { status: 200, body: { items, mode: 'contains', nextCursor: null, total: items.length, totalCapped: false } };
    }
    if (o.std && /^\/api\/v1\/areas\/[^/]+\/versions\/\d+\/std-align$/.test(u.pathname) && (o.stdCalls && u.searchParams.get('limit') !== '1' ? (o.stdCalls.n += 1) : 1)) {
      const fail = o.stdFail?.() ?? null;
      if (fail === 'error') return { status: 500, body: { code: 'INTERNAL', message: '실패' } };
      if (fail === 'empty') return { status: 200, body: { head: { state: 'fresh', basis: null, stale: false }, items: [], nextCursor: null } };
    }
    if (o.std && /^\/api\/v1\/areas\/[^/]+\/versions\/\d+\/std-align$/.test(u.pathname))
      return { status: 200, body: { head: { state: 'fresh', basis: null, stale: false }, items: o.std.map(({ sig, ...x }) => ({ ...x, kind: 'attr', st: x.s, code: 'X', cand: null, gone: false, xt: null, ...(sig ? { sig: sig() } : {}) })), nextCursor: null } };
    const seg = u.pathname.split('/');
    if (seg.length === 6 && seg[3] === 'dictionary') {
      const id = decodeURIComponent(seg[5]!);
      if (seg[4] === 'term' && id === 'tfail') return { status: 500, body: {} };
      if (seg[4] === 'term') return id === 't1' ? { status: 200, body: { id, kind: 'term', relations: { domain: { id: 'd-code2', name: '코드C2', abbr: '', kind: 'domain' } } } } : { status: 200, body: { id, kind: 'term', relations: { domain: null } } };
      if (seg[4] === 'domain') return { status: 200, body: { id, kind: 'domain', domain: { dataType: 'C', length: 2, scale: null } } };
    }
    return base(url, init);
  };
  const view = renderApp(path, responder);
  await waitFor(() => expect($('#world .react-flow__node') ?? $('#vempty') ?? $('#cv-start')).toBeTruthy());
  return { view, control: mp.control };
}
const docOf = (c: { session: { doc: import('yjs').Doc } | null }) => c.session!.doc;
const itemsOf = (c: Parameters<typeof docOf>[0]) => liveItems(docOf(c));
const nodeIds = () => $$('#world .react-flow__node [id^="n-"]').map((n) => n.id.slice(2));
/** 접힌 묶음(다이어그램 · 관계 · 지운 항목 · 용어 — T-P3-706)을 펼치고 행을 찾는다 */
const unfold = () => $$('#tr-obj .k-folder[aria-expanded="false"]').forEach((x) => fireEvent.click(x));
const row = (k: string) => {
  const find = () => $(`#tr-obj [data-k="${k}"]`);
  for (let i = 0; i < 3 && !find(); i++) unfold();
  return find()!;
};
const menuCmd = (k: string, cmd: string) => {
  fireEvent.contextMenu(row(k));
  return $(`#tr-ctx [data-cmd="${cmd}"]`)!;
};
const dt = (data: Record<string, string>) => ({ types: Object.keys(data), getData: (k: string) => data[k] ?? '', setData: () => {}, effectAllowed: 'all' });
/** 한글 조합 — 조합 중 입력은 무시, 조합이 끝나면 거름 */
function typeKo(el: HTMLInputElement, mid: string, done: string) {
  fireEvent.compositionStart(el);
  el.value = mid;
  el.dispatchEvent(Object.assign(new Event('input', { bubbles: true }), { isComposing: true }));
  return () => {
    el.value = done;
    fireEvent.compositionEnd(el);
  };
}

describe('표 보기 열기 · 닫기(PN-31G)', () => {
  it('[BH-model-098][BH-model-369][BH-model-370][PN-31G] [표] = 덮음 · 찾기 칸 초점 · 눌림 바뀜 · Esc = 닫고 [다이어그램]으로 초점', async () => {
    await open('/model?area=a1');
    const b = $('#b-grid')!;
    b.focus();
    fireEvent.click(b);
    await waitFor(() => expect($('#grid')).toBeTruthy());
    await waitFor(() => expect(document.activeElement).toBe($('#g-find')));
    expect(document.body.classList.contains('gridmode')).toBe(true);
    expect($('#b-grid')!.getAttribute('aria-pressed')).toBe('true');
    expect($('#vw [data-v="erd"]')!.getAttribute('aria-pressed')).toBe('false');
    fireEvent.keyDown($('#g-find')!, { key: 'Escape' });
    await waitFor(() => expect($('#grid')).toBeNull());
    expect(document.body.classList.contains('gridmode')).toBe(false);
    await waitFor(() => expect(document.activeElement).toBe($('#vw [data-v="erd"]')));
  });
  it('[BH-model-227][BH-model-369][BH-model-370] Ctrl+F = 표 보기 · [다이어그램으로 (Esc)] = 연 곳(캔버스)으로 초점 · 트리 안 Ctrl+F는 트리 몫', async () => {
    await open('/model?area=a1');
    fireEvent.keyDown(row('e:e-cust'), { key: 'f', ctrlKey: true });
    expect($('#grid')).toBeNull();
    $('#cv')!.focus();
    fireEvent.keyDown($('#cv')!, { key: 'f', ctrlKey: true });
    await waitFor(() => expect(document.activeElement).toBe($('#g-find')));
    fireEvent.click(screen.getByRole('button', { name: '다이어그램으로 (Esc)' }));
    await waitFor(() => expect(document.activeElement).toBe($('#cv')));
  });
  it('[BH-model-369][BH-model-370] 사전 탭이 열린 채 표를 열면 모델 탭(사전 칸 접힘) · 닫으면 사전 탭으로', async () => {
    await open('/model?area=a1');
    fireEvent.click($('#lt-d')!);
    expect($('#tp-dict')!.hidden).toBe(false);
    fireEvent.click($('#b-grid')!);
    await waitFor(() => expect($('#tp-dict')!.hidden).toBe(true));
    fireEvent.click($('#g-close')!);
    await waitFor(() => expect($('#tp-dict')!.hidden).toBe(false));
  });
  // G6F35: 사전 탭을 되돌리는 것은 상태만 — 초점은 열기 전 위치([표]는 보기 전환 안이라 [다이어그램]) · 사전 검색창이 가져가지 않는다(목업 closeGrid 1591 · 1592)
  it('[BH-model-370] 사전 탭이 열린 채 [표]로 열고 Esc로 닫으면 사전 탭은 돌아오고 초점은 [다이어그램](사전 검색창 아님)', async () => {
    await open('/model?area=a1');
    fireEvent.click($('#lt-d')!);
    await waitFor(() => expect($('#tp-dict')!.hidden).toBe(false));
    await act(async () => { await new Promise((r) => requestAnimationFrame(() => r(null))); });
    $('#b-grid')!.focus();
    fireEvent.click($('#b-grid')!);
    await waitFor(() => expect($('#tp-dict')!.hidden).toBe(true));
    fireEvent.keyDown($('#g-find')!, { key: 'Escape' });
    await waitFor(() => expect($('#tp-dict')!.hidden).toBe(false));
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(document.activeElement).toBe($('#vw [data-v="erd"]'));
  });
});

describe('표 보기 — 열 · 찾기 · 거르기 · 300행', () => {
  it('[BH-model-371][BH-model-457] 열 · PK 글자 · (FK) · 타입 세 열 · 상태 ‘—’ · 보안 빈 칸(목업 1604) · 개수', async () => {
    await open('/model?area=a1');
    fireEvent.click($('#b-grid')!);
    await waitFor(() => expect($('#grid')).toBeTruthy());
    expect($$('#grid thead th').map((t) => t.textContent)).toEqual(['', '상태', '엔터티', '속성명', '물리명', '타입', '길이', '소수점', '필수', '보안']);
    expect($('#g-count')!.textContent).toBe('5개');
    const cno = $('#grid tr[data-a="a-cno"]')!;
    expect(within(cno).getByText('PK').className).toBe('kc');
    expect($('#grid tr[data-a="a-ocno"]')!.textContent).toContain('(FK)');
    const amt = [...$('#grid tr[data-a="a-amt"]')!.querySelectorAll('td')].map((t) => t.textContent);
    expect(amt).toEqual(['', '—', '고객', '누적금액', 'ACC_AMT', 'N', '15', '2', '아니오', '']);
  });
  it('[BH-model-373][BH-model-374][BH-model-372] 찾기(한글 조합 중 그리지 않음) · 강조 · 찾은 행 · 없음 + [거르기 해제] · 계약 없는 칩은 흐리게', async () => {
    await open('/model?area=a1');
    fireEvent.click($('#b-grid')!);
    const f = await waitFor(() => $<HTMLInputElement>('#g-find')!);
    const end = typeKo(f, '버', '번호');
    expect($$('#grid tbody tr[data-a]').length).toBe(5);
    end();
    await waitFor(() => expect($$('#grid tbody tr[data-a]').length).toBe(3));
    expect($('#g-hits')!.textContent).toBe('찾은 행 3건');
    expect($$('#grid tbody mark').map((m) => m.textContent)).toEqual(['번호', '번호', '번호']);
    expect(document.activeElement).toBe(f);
    f.value = '없는말';
    fireEvent.input(f);
    await waitFor(() => expect($('#grid tr.none')!.textContent).toContain('조건에 맞는 속성이 없습니다.'));
    fireEvent.click(screen.getByRole('button', { name: '거르기 해제' }));
    await waitFor(() => expect($$('#grid tbody tr[data-a]').length).toBe(5));
    // G6F08: 거르기 칩은 모두 누를 수 있다(목업 1567) — 미준수 = 문서 표시 · 판정이 comb · unreg인 속성
    const bad = $('#grid [data-gf="bad"]')!;
    expect(bad.getAttribute('aria-disabled')).toBeNull();
    fireEvent.click(bad);
    expect(bad.getAttribute('aria-pressed')).toBe('true');
    // 시험 문서에는 표준 표시가 없고 판정 응답도 없어 맞는 행이 없다 — 없음 안내 + [거르기 해제]로 전체 5행
    await waitFor(() => expect($('#grid tr.none')!.textContent).toContain('조건에 맞는 속성이 없습니다.'));
    fireEvent.click(screen.getByRole('button', { name: '거르기 해제' }));
    await waitFor(() => expect($$('#grid tbody tr[data-a]').length).toBe(5));
  });
  it('[BH-model-375][PN-31G] 300 엔터티 — 300행만 · [다음 300개 보기] · 남은 수 · 누르면 300행 더', async () => {
    await openC('/model?area=a1', 'tmod', { port: { seed: makePerfSnapshot(300, 0, 'a1') } });
    const t0 = performance.now();
    fireEvent.click($('#b-grid')!);
    await waitFor(() => expect($$('#grid tbody tr[data-a]').length).toBe(300));
    const ms = performance.now() - t0;
    const total = itemsOf(useLastControl()).entities.reduce((n, e) => n + e.attrs.length, 0);
    expect($('#g-more')!.textContent).toBe(`다음 300개 보기`);
    expect($('.g-more .caption')!.textContent).toBe(`남은 ${total - 300}개 · 찾기나 거르기로 좁히면 빠릅니다`);
    fireEvent.click($('#g-more')!);
    await waitFor(() => expect($$('#grid tbody tr[data-a]').length).toBe(600));
    // 그리기 시간 기록(보고용 — jsdom 기준)
    console.info(`[perf] 300 엔터티 표 보기 첫 300행: ${ms.toFixed(0)}ms (속성 ${total}개)`);
  });
});

let lastControl: Parameters<typeof docOf>[0] | null = null;
const useLastControl = () => lastControl!;
async function openC(path: string, who = 'tmod', o: GridOpen = {}) {
  const r = await open(path, who, o);
  lastControl = r.control as never;
  return r;
}

describe('바꾸기 · 일괄 편집', () => {
  it('[BH-model-376][BH-model-377] [바꾸기…] → 보이는 행 논리명 바꾸기 = 한 갱신 · 실행 취소 토스트', async () => {
    const { control } = await openC('/model?area=a1');
    fireEvent.click($('#b-grid')!);
    const f = await waitFor(() => $<HTMLInputElement>('#g-find')!);
    fireEvent.click(screen.getByRole('button', { name: '바꾸기…' }));
    expect(($('#g-replace') as HTMLButtonElement).disabled).toBe(true);
    f.value = '번호';
    fireEvent.input(f);
    fireEvent.change($('#g-rep')!, { target: { value: 'NO' } });
    await waitFor(() => expect(($('#g-replace') as HTMLButtonElement).disabled).toBe(false));
    let tx = 0;
    docOf(control).on('afterTransaction', () => (tx += 1));
    fireEvent.click($('#g-replace')!);
    await waitFor(() => expect(toasts()).toContain('보이는 행 3건에서 ‘번호’ → ‘NO’로 바꿨습니다(숨긴 행은 그대로) — 표준 매칭을 다시 확인합니다'));
    expect(tx).toBe(1);
    expect(itemsOf(control).entities.flatMap((e) => e.attrs.map((a) => a.name))).toEqual(['고객NO', '고객명', '누적금액', '주문NO', '고객NO']);
    fireEvent.click(toastBtn('실행 취소'));
    await waitFor(() => expect(itemsOf(control).entities[0]!.attrs[0]!.name).toBe('고객번호'));
  });
  it('[BH-model-378][BH-model-379][BH-model-381][BH-model-383][BH-model-385] 선택 · 머리 중간 표시 · 일괄 줄 · 항목 없이 적용 · 필수 적용 · 선택 해제', async () => {
    const { control } = await openC('/model?area=a1');
    fireEvent.click($('#b-grid')!);
    await waitFor(() => expect($('#grid')).toBeTruthy());
    expect($('.gbulk')).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: '고객.고객명 선택' }));
    fireEvent.click(screen.getByRole('checkbox', { name: '주문.주문번호 선택' }));
    expect(($('#g-all') as HTMLInputElement).indeterminate).toBe(true);
    expect($('.gbulk .gscope')!.textContent).toBe('표시된 선택 2');
    expect($('.gbulk .gscope')!.title).toBe('고객.고객명, 주문.주문번호');
    expect($('.gbulk select#g-std')).toBeTruthy(); // G6F08: 일괄 ‘표준’(대상 · 비대상) 목록(목업 1575)
    fireEvent.click($('#g-apply')!);
    expect(toasts()).toContain('바꿀 항목을 고르세요');
    fireEvent.change($('#g-nn')!, { target: { value: '1' } });
    fireEvent.click($('#g-apply')!);
    await waitFor(() => expect(toasts()).toContain('2개 속성에 일괄 적용했습니다(고객.고객명, 주문.주문번호)'));
    const at = (id: string) => itemsOf(control).entities.flatMap((e) => e.attrs).find((a) => a.id === id)!;
    expect(at('a-cnm').nn).toBe(true);
    expect($('.gbulk')).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: '보이는 행 모두 선택' }));
    expect($('.gbulk .gscope')!.textContent).toBe('표시된 선택 5');
    fireEvent.click($('#g-clear')!);
    expect($('.gbulk')).toBeNull();
  });
  it('[TPG6F08-05][BH-model-372][BH-model-382] 서버 판정이 있는 행도 일괄 비대상 저장 뒤 표 상태 · [비대상] 거르기에 바로 나온다', async () => {
    const { control } = await openC('/model?area=a1', 'tmod', { std: [{ itemId: 'a-cnm', entityId: 'e-cust', s: 'comb' }] });
    fireEvent.click($('#b-grid')!);
    const dot = () => $('#grid tr[data-a="a-cnm"] .dot-i')?.getAttribute('title');
    await waitFor(() => expect(dot()).toBe('조합 가능'));
    fireEvent.click(screen.getByRole('checkbox', { name: '고객.고객명 선택' }));
    fireEvent.change($('#g-std')!, { target: { value: 'na' } });
    fireEvent.change($('#g-why')!, { target: { value: '메모' } });
    fireEvent.click($('#g-apply')!);
    await waitFor(() => expect(itemsOf(control).entities[0]!.attrs.find((a) => a.id === 'a-cnm')!.s).toBe('na'));
    await waitFor(() => expect(dot()).toBe('비대상'));
    fireEvent.click($('[data-gf="na"]')!);
    expect($$('#grid tbody tr').map((r) => r.getAttribute('data-a'))).toEqual(['a-cnm']);
  });
  it('[TPG6F08-R2-03][BH-model-372] ⑥ 판정을 기다리는 행이 있으면 표준 표시 없는 이름 목록이 그대로여도 판정을 다시 조회한다', async () => {
    const calls = { n: 0 };
    const { control } = await openC('/model?area=a1', 'tmod', { std: [{ itemId: 'a-cnm', entityId: 'e-cust', s: 'comb' }], stdCalls: calls });
    fireEvent.click($('#b-grid')!);
    const dot = () => $('#grid tr[data-a="a-cnm"] .dot-i')?.getAttribute('title');
    await waitFor(() => expect(dot()).toBe('조합 가능'));
    const bulk = (std: 'na' | 'in') => {
      fireEvent.click(screen.getByRole('checkbox', { name: '고객.고객명 선택' }));
      fireEvent.change($('#g-std')!, { target: { value: std } });
      if (std === 'na') fireEvent.change($('#g-why')!, { target: { value: '메모' } });
      fireEvent.click($('#g-apply')!);
    };
    bulk('na');
    await waitFor(() => expect(dot()).toBe('비대상'));
    await act(async () => new Promise((r) => setTimeout(r, 50)));
    const n1 = calls.n;
    // 비대상 → 대상(문서 표시 unreg) — 표시 없는 이름 목록은 그대로(고객명은 두 번 다 표시가 있음)
    bulk('in');
    await waitFor(() => expect(itemsOf(control).entities[0]!.attrs.find((a) => a.id === 'a-cnm')!.s).toBe('unreg'));
    await waitFor(() => expect(calls.n).toBeGreaterThan(n1));
    expect(dot()).toBe('미등록 단어');
  });
  it('[BH-model-372][TPG6F08-R3-01] 목록 행 sig — 지금 문서 지문과 다르면 문서 표시로 기다리며 다시 조회, 같아지면 서버 판정(T-P2-G6F26)', async () => {
    const calls = { n: 0 };
    let sig = 'STALE';
    const { control } = await openC('/model?area=a1', 'tmod', { std: [{ itemId: 'a-cnm', entityId: 'e-cust', s: 'ex', sig: () => sig }], stdCalls: calls });
    fireEvent.click($('#b-grid')!);
    const dot = () => $('#grid tr[data-a="a-cnm"] .dot-i')?.getAttribute('title');
    await waitFor(() => expect(calls.n).toBeGreaterThan(1));
    expect(dot()).not.toBe('예외');
    // 투영이 따라옴 — 지금 문서와 같은 지문
    sig = docSigs(itemsOf(control)).get('a-cnm')!;
    await waitFor(() => expect(dot()).toBe('예외'), { timeout: 6000 });
    fireEvent.click($('[data-gf="bad"]')!);
    expect($$('#grid tbody tr').map((r) => r.getAttribute('data-a'))).not.toContain('a-cnm');
  }, 15_000);
  it('[TPG6F26-04][F-769] 지문을 기다리는 중 조회 실패 · 빈 목록이 와도 기다림 · 재조회를 잇고, 지문이 같은 응답이 오면 서버 판정', async () => {
    const calls = { n: 0 };
    let sig = 'STALE';
    let fail: 'error' | 'empty' | null = null;
    const { control } = await openC('/model?area=a1', 'tmod', { std: [{ itemId: 'a-cnm', entityId: 'e-cust', s: 'ex', sig: () => sig }], stdCalls: calls, stdFail: () => fail });
    // 재조회 간격(3초)을 실제 시간으로 세 번 기다리면 9초 — 부하에서 시험 한도에 닿는다(T-P2-G6F33). TPG6F26-05처럼 가짜 시계로 정해진 만큼만 흘린다
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    try {
      const tick = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
      /** 가짜 시계를 step씩 흘리며 조건을 본다 — 최대 limit까지 */
      const until = async (ok: () => boolean, limit: number, step = 100) => {
        for (let t = 0; t < limit && !ok(); t += step) await tick(step);
      };
      // 대기 상한은 옛 시험(실제 시계 waitFor)과 같은 고정값 — 제품 상수(JUDGE_POLL_MS)를 따라 늘지 않는다(TPG6F33-01)
      const FIRST_LIMIT_MS = 1000; // 옛 waitFor 기본 상한
      const POLL_LIMIT_MS = 5000; // 옛 waitFor { timeout: 5000 }
      fireEvent.click($('#b-grid')!);
      const dot = () => $('#grid tr[data-a="a-cnm"] .dot-i')?.getAttribute('title');
      await until(() => calls.n > 1, FIRST_LIMIT_MS);
      expect(calls.n).toBeGreaterThan(1);
      // 투영을 다시 짓는 중 — 실패 한 번 · 빈 목록 한 번
      fail = 'error';
      const n1 = calls.n;
      await until(() => calls.n > n1, POLL_LIMIT_MS);
      expect(calls.n).toBeGreaterThan(n1);
      fail = 'empty';
      const n2 = calls.n;
      await until(() => calls.n > n2, POLL_LIMIT_MS);
      expect(calls.n).toBeGreaterThan(n2);
      expect(dot()).not.toBe('예외');
      // 투영이 따라옴 — 기다림이 이어져 있으므로 다음 재조회에서 서버 판정
      fail = null;
      sig = docSigs(itemsOf(control)).get('a-cnm')!;
      await until(() => dot() === '예외', POLL_LIMIT_MS);
      expect(dot()).toBe('예외');
    } finally {
      // 가짜 시계 동안 걸린 타이머가 다음 시험을 막지 않게 — 화면을 내리고 남은 타이머를 비운 뒤 실제 시계로(TPG6F26-05와 같다).
      // 정리 중 예외가 나도 실제 시계는 반드시 되돌린다(TPG6F33-04)
      try {
        cleanup();
        await vi.runOnlyPendingTimersAsync();
      } finally {
        vi.useRealTimers();
      }
    }
  }, 25_000);
  it('[TPG6F26-05][F-769] 재조회 상한은 기다림을 시작한 뒤 요청만 센다 — 첫 응답 + 재조회 5번 = 요청 6번에서 멈추고, 창 포커스 때 다시', async () => {
    const calls = { n: 0 };
    let sig = 'STALE';
    const { control } = await openC('/model?area=a1', 'tmod', { std: [{ itemId: 'a-cnm', entityId: 'e-cust', s: 'ex', sig: () => sig }], stdCalls: calls });
    const n0 = calls.n;
    // 재조회 간격(3초)을 실제 시간으로 기다리면 부하에서 흔들린다(F-786) — 가짜 시계로 정해진 만큼만 흘린다.
    // 타이머만 가짜로(React 스케줄러 · 마이크로태스크는 그대로) · 가짜 시계 동안은 waitFor(실제 타이머로 다시 확인)를 쓰지 않는다
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    try {
      const tick = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
      /** 가짜 시계를 step씩 흘리며 조건을 본다 — 최대 limit까지 */
      const until = async (ok: () => boolean, limit: number, step = 100) => {
        for (let t = 0; t < limit && !ok(); t += step) await tick(step);
      };
      fireEvent.click($('#b-grid')!);
      const dot = () => $('#grid tr[data-a="a-cnm"] .dot-i')?.getAttribute('title');
      // 첫 응답 + 재조회 5번(3초 간격) = 6번 — 상한보다 넉넉히 흘려 본다
      await until(() => calls.n - n0 >= 6, (JUDGE_POLL_MAX + 3) * JUDGE_POLL_MS);
      expect(calls.n - n0).toBe(6);
      // 멈췄다 — 재조회 간격 몇 번을 더 흘려도(옛 시험의 ‘4초 뒤’보다 길게) 6번 그대로
      for (let t = 0; t < (JUDGE_POLL_MAX + 1) * JUDGE_POLL_MS; t += 100) await tick(100); // 한 번에 크게 흘리면 그리기(상한 반영) 전에 옛 간격 타이머가 또 울린다 — 실제처럼 잘게
      expect(calls.n - n0).toBe(6);
      expect(dot()).not.toBe('예외');
      // 창 포커스 — 상한을 다시 세고 한 번 다시 조회(투영이 따라왔으면 서버 판정)
      sig = docSigs(itemsOf(control)).get('a-cnm')!;
      act(() => {
        window.dispatchEvent(new Event('focus'));
      });
      await until(() => dot() === '예외', 5000);
      expect(dot()).toBe('예외');
      // 포커스 때 다시 조회했다(그 뒤 지문이 맞아 열쇠가 바뀌면 상한을 새로 세며 재조회 — 목록에 없는 다른 문서 속성은 계속 기다림)
      expect(calls.n - n0).toBeGreaterThanOrEqual(7);
    } finally {
      // 가짜 시계 동안 걸린 타이머(토스트 · 일정 잡기 등 모듈 상태)가 남아 다음 시험을 막지 않게 — 화면을 내리고 남은 타이머를 비운 뒤 실제 시계로
      // 정리 중 예외가 나도 실제 시계는 반드시 되돌린다(TPG6F33-04)
      try {
        cleanup();
        await vi.runOnlyPendingTimersAsync();
      } finally {
        vi.useRealTimers();
      }
    }
  }, 40_000);
  it('[BH-model-378][BH-model-383] 도메인 일괄 = 도메인 · 타입 · 길이 한 번에', async () => {
    const { control } = await openC('/model?area=a1');
    fireEvent.click($('#b-grid')!);
    await waitFor(() => expect($('#grid')).toBeTruthy());
    fireEvent.click(screen.getByRole('checkbox', { name: '고객.고객명 선택' }));
    await waitFor(() => expect($$('#g-dom option').length).toBe(2));
    fireEvent.change($('#g-dom')!, { target: { value: '코드C2' } });
    fireEvent.click($('#g-apply')!);
    await waitFor(() => expect(toasts()).toContain('1개 속성에 일괄 적용했습니다(고객.고객명)'));
    expect(itemsOf(control).entities[0]!.attrs.find((a) => a.id === 'a-cnm')).toMatchObject({ dom: '코드C2', type: 'C', len: 2 });
  });
  it('[BH-model-378][BH-model-384] 선택은 속성을 따라감 · 숨겨진 선택 두 번 확인 · 그사이 값을 바꾸면 풀림', async () => {
    const { control } = await openC('/model?area=a1');
    fireEvent.click($('#b-grid')!);
    const f = await waitFor(() => $<HTMLInputElement>('#g-find')!);
    fireEvent.click(screen.getByRole('checkbox', { name: '고객.누적금액 선택' }));
    fireEvent.click(screen.getByRole('checkbox', { name: '주문.주문번호 선택' }));
    f.value = '번호';
    fireEvent.input(f);
    await waitFor(() => expect($('.gbulk .gscope')!.textContent).toBe('표시된 선택 1 · 숨겨진 선택 1'));
    expect((screen.getByRole('checkbox', { name: '주문.주문번호 선택' }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole('checkbox', { name: '고객.고객번호 선택' }) as HTMLInputElement).checked).toBe(false);
    fireEvent.change($('#g-nn')!, { target: { value: '1' } });
    fireEvent.click($('#g-apply-all')!);
    expect($('#g-apply-all')!.textContent).toBe('한 번 더 눌러 숨겨진 1개 포함 적용');
    fireEvent.change($('#g-nn')!, { target: { value: '0' } });
    expect($('#g-apply-all')!.textContent).toBe('숨겨진 1개 포함…');
    fireEvent.click($('#g-apply-all')!);
    fireEvent.click($('#g-apply-all')!);
    await waitFor(() => expect(toasts()).toContain('2개 속성에 일괄 적용했습니다(고객.누적금액, 주문.주문번호)'));
    expect(itemsOf(control).entities[1]!.attrs[0]!.nn).toBe(false);
  });
  it('[BH-model-386] 조회 전용 = 확인란 · 바꾸기 · 일괄 줄 없음 · 찾기는 됨', async () => {
    await open('/model?area=a1', 'tview');
    fireEvent.click($('#b-grid')!);
    const f = await waitFor(() => $<HTMLInputElement>('#g-find')!);
    expect($$('#grid input[type=checkbox]').length).toBe(0);
    expect(screen.queryByRole('button', { name: '바꾸기…' })).toBeNull();
    f.value = '고객';
    fireEvent.input(f);
    await waitFor(() => expect($$('#grid tbody tr[data-a]').length).toBe(3));
  });
});

describe('사전 탭(PN-32)', () => {
  it('[BH-model-070][BH-model-071][BH-model-072][BH-model-073][BH-model-074][PN-32][F-765] 탭 · 초점 · 80건 문구 · 없음 · 배지 · 칩 하나만', async () => {
    await open('/model?area=a1');
    fireEvent.click($('#lt-d')!);
    await waitFor(() => expect($('#dict-q')).toBeTruthy());
    expect($('#lt-d')!.getAttribute('aria-selected')).toBe('true');
    const q = $<HTMLInputElement>('#dict-q')!;
    fireEvent.change(q, { target: { value: '고객' } });
    await waitFor(() => expect($$('#dict .dict-item').length).toBe(2));
    const it2 = $$('#dict .dict-item')[1]!;
    expect(it2.querySelector('.l1')!.textContent).toBe('고객등급명공통');
    expect(it2.querySelector('.l2')!.textContent).toBe('CUST_GRD_NM · 명V100');
    fireEvent.change(q, { target: { value: '많음' } });
    await waitFor(() => expect($('.dict-more')!.textContent).toBe('13,000건 중 80건 — 이름이나 약어를 더 입력하세요'));
    expect($$('#dict .dict-item').length).toBe(80);
    // [F-765] 상한 도달이면 ‘1,000건 중’이 아니라 ‘1,000건 이상 중’
    fireEvent.change(q, { target: { value: '상한' } });
    await waitFor(() => expect($('.dict-more')!.textContent).toBe('1,000건 이상 중 80건 — 이름이나 약어를 더 입력하세요'));
    fireEvent.change(q, { target: { value: '없는말' } });
    await waitFor(() => expect($('#dict')!.textContent).toBe('‘없는말’에 맞는 표준 용어가 없습니다 — 아래 [후보 등록]으로 후보 큐에 올리세요.'));
    fireEvent.click(screen.getByRole('button', { name: '단어' }));
    expect(screen.getByRole('button', { name: '단어' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: '용어' }).getAttribute('aria-pressed')).toBe('false');
  });
  it('[BH-model-075][BH-model-076][BH-model-077][MD-50] 끌어 놓기 — 놓기 상태 · 엔터티 위 = 속성 추가(도메인 타입) · 밖 = 안내', async () => {
    const { control } = await openC('/model?area=a1');
    fireEvent.click($('#lt-d')!);
    fireEvent.change($('#dict-q')!, { target: { value: '고객등급' } });
    await waitFor(() => expect($$('#dict .dict-item').length).toBe(2));
    fireEvent.dragStart($$('#dict .dict-item')[0]!, { dataTransfer: dt({}) });
    expect($('#cv')!.classList.contains('dropping')).toBe(true);
    const data = dt({ [TERM_MIME]: JSON.stringify(TERMS[0]) });
    fireEvent.dragOver($('#n-e-prod')!, { dataTransfer: data });
    expect($('#n-e-prod')!.classList.contains('drop')).toBe(true);
    fireEvent.drop($('#n-e-prod')!, { dataTransfer: data });
    await waitFor(() => expect(toasts()).toContain('‘고객등급’을 상품에 속성으로 추가했습니다 · CUST_GRD'));
    expect(itemsOf(control).entities.find((e) => e.id === 'e-prod')!.attrs).toMatchObject([{ name: '고객등급', phys: 'CUST_GRD', dom: '코드C2', type: 'C', len: 2 }]);
    expect($('#cv')!.classList.contains('dropping')).toBe(false);
    expect($('#sel-info')!.textContent).toBe('선택: 상품');
    fireEvent.drop($('#cv')!, { dataTransfer: data });
    expect(toasts()).toContain('엔터티 위에 놓으세요');
  });
  describe('T-P6-302d — 참조 서명 기록(F-696 · D-188 4항)', () => {
    const S1 = { term: 't1', words: ['w-cust', 'w-grd'], dom: 'd-code2', h: '1'.repeat(64) };
    const S5 = { term: 't5', words: ['w-sbmt', 'w-dt'], cls: 'c-dt', h: '5'.repeat(64) };
    const prodAttrs = (c: Parameters<typeof itemsOf>[0]) => itemsOf(c).entities.find((e) => e.id === 'e-prod')!.attrs;
    const dropTerm = (t: unknown) => {
      const data = dt({ [TERM_MIME]: JSON.stringify(t) });
      fireEvent.dragOver($('#n-e-prod')!, { dataTransfer: data });
      fireEvent.drop($('#n-e-prod')!, { dataTransfer: data });
    };
    it('끌어 놓기 — sig 있는 용어 = 속성 sig · 없음 · 틀린 형식 = sig 칸 없음', async () => {
      const { control } = await openC('/model?area=a1');
      fireEvent.click($('#lt-d')!);
      dropTerm({ ...TERMS[0], sig: S1 });
      await waitFor(() => expect(prodAttrs(control)).toHaveLength(1));
      expect(prodAttrs(control)[0]).toMatchObject({ name: '고객등급', term: 't1', s: 'ok', sig: S1 });
      dropTerm(TERMS[0]);
      await waitFor(() => expect(prodAttrs(control)).toHaveLength(2));
      dropTerm({ ...TERMS[0], sig: { term: 't1', h: '' } });
      await waitFor(() => expect(prodAttrs(control)).toHaveLength(3));
      expect(prodAttrs(control).slice(1).map((a) => [a.term, a.sig])).toEqual([['t1', undefined], ['t1', undefined]]);
    });
    it('사전 탭 고르기(Enter) — 검색 결과의 sig = 속성 sig · sig 없는 결과 = 칸 없음', async () => {
      const t5 = TERMS[2] as { sig?: unknown };
      t5.sig = S5;
      restores.push(() => void delete t5.sig);
      const { control } = await openC('/model?area=a1');
      fireEvent.click($('#lt-d')!);
      fireEvent.click(row('e:e-prod'));
      fireEvent.change($('#dict-q')!, { target: { value: '제출' } });
      await waitFor(() => expect($$('#dict .dict-item').length).toBe(1));
      fireEvent.keyDown($$('#dict .dict-item')[0]!, { key: 'Enter' });
      await waitFor(() => expect(prodAttrs(control)).toHaveLength(1));
      expect(prodAttrs(control)[0]).toMatchObject({ name: '제출일자', term: 't5', sig: S5 });
      delete t5.sig;
      fireEvent.change($('#dict-q')!, { target: { value: '고객등급명' } });
      await waitFor(() => expect($$('#dict .dict-item').length).toBe(1));
      fireEvent.keyDown($$('#dict .dict-item')[0]!, { key: 'Enter' });
      await waitFor(() => expect(prodAttrs(control)).toHaveLength(2));
      expect(prodAttrs(control)[1]).toMatchObject({ name: '고객등급명', term: 't2' });
      expect(prodAttrs(control)[1]!.sig).toBeUndefined();
    });
  });
  it('[BH-model-076][PN-32] 키보드 대안 — 용어에서 Enter = 선택한 엔터티에 추가 · 선택 없으면 안내', async () => {
    const { control } = await openC('/model?area=a1');
    fireEvent.click($('#lt-d')!);
    fireEvent.change($('#dict-q')!, { target: { value: '제출' } });
    await waitFor(() => expect($$('#dict .dict-item').length).toBe(1));
    fireEvent.keyDown($$('#dict .dict-item')[0]!, { key: 'Enter' });
    expect(toasts()).toContain('속성을 추가할 엔터티를 먼저 고르세요 — 캔버스에서 엔터티를 고른 뒤 Enter');
    fireEvent.click(row('e:e-ord'));
    fireEvent.keyDown($$('#dict .dict-item')[0]!, { key: 'Enter' });
    await waitFor(() => expect(itemsOf(control).entities.find((e) => e.id === 'e-ord')!.attrs.map((a) => a.name)).toContain('제출일자'));
  });
  it('[BH-model-081][BH-model-083][BH-model-084][BH-model-085][BH-model-086] 바구니 · 사전 엑셀 일괄 · 용어 자동분석', async () => {
    await open('/model?area=a1');
    fireEvent.click($('#lt-d')!);
    await waitFor(() => expect($('#dict-bk')).toBeTruthy());
    fireEvent.click($('#dict-bk')!);
    expect(toasts()).toContain('담을 용어를 검색창에 입력하세요');
    fireEvent.change($('#dict-q')!, { target: { value: '고객등급' } });
    await waitFor(() => expect($$('#dict .dict-item').length).toBe(2));
    fireEvent.click($('#dict-bk')!);
    expect(toasts()).toContain('‘고객등급’은 이미 사전에 있습니다 — 끌어다 놓아 쓰세요');
    fireEvent.change($('#dict-q')!, { target: { value: '배송일자' } });
    await waitFor(() => expect($('#dict')!.textContent).toContain('배송일자'));
    fireEvent.click($('#dict-bk')!);
    await waitFor(() => expect(toasts()).toContain('‘배송일자’를 바구니에 담았습니다 · 바구니 1건'));
    expect(JSON.parse(localStorage.getItem(`neodb-basket-${meOf('tmod').id}`)!).items[0]).toMatchObject({ kind: 'term', op: 'add', name: '배송일자', from: '모델 인사관리' });
    fireEvent.click($('#dict-bk')!);
    // G6F08: 담기는 분해 문맥을 읽은 뒤(비동기) 안내한다
    await waitFor(() => expect(toasts()).toContain('‘배송일자’은 이미 바구니에 있습니다'));
    expect(screen.getByRole('link', { name: '사전 엑셀 일괄' }).getAttribute('href')).toBe('/excel-import');
    expect($('#dict-wiz')!.getAttribute('href')).toBe('/term-wizard?area=a1&from=model');
    fireEvent.click(row('e:e-cust'));
    expect($('#dict-wiz')!.getAttribute('href')).toBe('/term-wizard?area=a1&from=model&ents=e-cust&e=e-cust');
    expect($('#dict-cand')!.getAttribute('aria-disabled')).toBeNull();
  });
  it.each(['tview', 'town', 'taud', 'tadm'])('[BH-model-082] %s = dict.request 없음 → 바구니 막음 토스트', async (who) => {
    await open('/model?area=a1', who);
    fireEvent.click($('#lt-d')!);
    fireEvent.change($('#dict-q')!, { target: { value: '배송일자' } });
    await waitFor(() => expect($('#dict')!.textContent).toContain('배송일자'));
    fireEvent.click($('#dict-bk')!);
    expect(toasts()).toContain('사전 신청 권한이 없습니다 — [후보 등록]을 쓰세요');
  });
  it.each(['tview', 'taud'])('[BH-model-079] %s = 편집 권한 없음 → [후보 등록]은 등록하지 않고 편집 불가 이유 토스트(목업 model.html 223 guard)', async (who) => {
    await open('/model?area=a1', who);
    fireEvent.click($('#lt-d')!);
    fireEvent.change($('#dict-q')!, { target: { value: '배송일자' } });
    await waitFor(() => expect($('#dict')!.textContent).toContain('배송일자'));
    fireEvent.click($('#dict-cand')!);
    expect(toasts().some((t) => /^모델 편집은 .+ 역할만 할 수 있습니다$/.test(t ?? ''))).toBe(true);
    expect(toasts().some((t) => (t ?? '').includes('후보로 등록했습니다'))).toBe(false);
  });
  it('[BH-model-078] 빈 검색창에서 [후보 등록] → ‘후보로 올릴 단어를 검색창에 입력하세요’(목업 model.html 222)', async () => {
    await open('/model?area=a1');
    fireEvent.click($('#lt-d')!);
    await waitFor(() => expect($('#dict-cand')).toBeTruthy());
    fireEvent.click($('#dict-cand')!);
    expect(toasts()).toContain('후보로 올릴 단어를 검색창에 입력하세요');
  });
});

describe('다이어그램 보기(DG-R01)', () => {
  it('[BH-model-114][DG-R01] 목록 ‘이름 · 엔터티 수’ · 예약 보기 phys 거름 · 편집 가능하면 ‘＋ 새 보기…’ · 조회 전용은 없음', async () => {
    await open('/model?area=a1');
    expect($$('#viewsel option').map((o) => o.textContent)).toEqual(['전체 · 3', '주문 보기 · 1', '빈 보기 · 0', '＋ 새 보기…']);
    cleanup();
    await open('/model?area=a1', 'tview');
    expect($$('#viewsel option').map((o) => o.textContent)).toEqual(['전체 · 3', '주문 보기 · 1', '빈 보기 · 0']);
  });
  it('[BH-model-115][BH-model-414] 고르면 그 보기 엔터티만 · 보기에 없는 선택 풀림 · 기억 · ‘보기 … 열림’', async () => {
    await open('/model?area=a1');
    fireEvent.click(row('e:e-cust'));
    expect($('#sel-info')!.textContent).toBe('선택: 고객');
    fireEvent.change($('#viewsel')!, { target: { value: 'v1' } });
    await waitFor(() => expect(nodeIds()).toEqual(['e-ord']));
    expect($('#sel-info')!.textContent).toBe('선택 없음');
    expect(localStorage.getItem(`neodb-model-view-${meOf('tmod').id}-a1`)).toBe('v1');
    expect($('#view-live')!.textContent).toBe('보기 주문 보기 열림');
  });
  it('[BH-model-011] ?view= 열기 · 기억한 보기 · 지운(없는) 보기는 전체', async () => {
    await open('/model?area=a1&view=v1');
    expect(nodeIds()).toEqual(['e-ord']);
    cleanup();
    localStorage.setItem(`neodb-model-view-${meOf('tmod').id}-a1`, 'v1');
    await open('/model?area=a1');
    expect(($('#viewsel') as HTMLSelectElement).value).toBe('v1');
    cleanup();
    await open('/model?area=a1&view=gone');
    expect(($('#viewsel') as HTMLSelectElement).value).toBe('all');
    expect(nodeIds().sort()).toEqual(['e-cust', 'e-ord', 'e-prod']);
  });
  it('[BH-model-116] 빈 보기 안내(목업 3150줄 — 참조 문장 포함, T-P2-G6F01)', async () => {
    await open('/model?area=a1&view=v2');
    expect($('#vempty')!.textContent).toBe('‘빈 보기’ 보기가 비어 있습니다왼쪽 트리에서 엔터티를 이 캔버스로 끌어 놓으면 배치됩니다.다른 업무 영역의 엔터티를 끌어 놓으면 참조로 가져옵니다');
  });
  it('[BH-model-117][BH-model-412] ‘＋ 새 보기…’ — 빈 이름 · 겹침 오류(aria-invalid) · 만들기 = 선택 엔터티로 보기 · 열기 · 실행 취소', async () => {
    const { control } = await openC('/model?area=a1');
    fireEvent.click(row('e:e-cust'));
    fireEvent.change($('#viewsel')!, { target: { value: '__new' } });
    const pop = await waitFor(() => screen.getByRole('dialog', { name: '새 보기' }));
    const inp = within(pop).getByRole('textbox', { name: '보기 이름' }) as HTMLInputElement;
    expect(inp.value).toBe('보기 3');
    expect(document.activeElement).toBe(inp);
    fireEvent.change(inp, { target: { value: ' ' } });
    fireEvent.keyDown(inp, { key: 'Enter' });
    expect(inp.getAttribute('aria-invalid')).toBe('true');
    expect(toasts()).toContain('보기 이름을 입력하세요');
    fireEvent.change(inp, { target: { value: '주문 보기' } });
    fireEvent.click(within(pop).getByRole('button', { name: '만들기' }));
    expect(toasts()).toContain('‘주문 보기’ 보기가 이미 있습니다');
    fireEvent.change(inp, { target: { value: '고객 보기' } });
    fireEvent.click(within(pop).getByRole('button', { name: '만들기' }));
    await waitFor(() => expect(toasts()).toContain('‘고객 보기’ 보기를 만들었습니다 · 엔터티 1개'));
    const v = itemsOf(control).views.find((x) => x.name === '고객 보기')!;
    expect(v.pos.map((p) => p.entity)).toEqual(['e-cust']);
    await waitFor(() => expect(($('#viewsel') as HTMLSelectElement).value).toBe(v.id));
    expect(itemsOf(control).entities.length).toBe(3);
  });
  it('[BH-model-412][BH-model-413] 트리 보기 메뉴 — 복제 · 이름 바꾸기 · 보기 삭제(지금 보기면 전체로) · Esc 닫기', async () => {
    const { control } = await openC('/model?area=a1&view=v1');
    fireEvent.click(menuCmd('v:v1', 'vdup'));
    let pop = await waitFor(() => screen.getByRole('dialog', { name: '‘주문 보기’ 복제' }));
    expect((within(pop).getByRole('textbox') as HTMLInputElement).value).toBe('주문 보기 복사');
    fireEvent.keyDown(within(pop).getByRole('textbox'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(menuCmd('v:v1', 'vren'));
    pop = await waitFor(() => screen.getByRole('dialog', { name: '보기 이름 바꾸기' }));
    fireEvent.change(within(pop).getByRole('textbox'), { target: { value: '주문 그림' } });
    fireEvent.keyDown(within(pop).getByRole('textbox'), { key: 'Enter' });
    await waitFor(() => expect(toasts()).toContain('보기 이름을 ‘주문 그림’(으)로 바꿨습니다'));
    fireEvent.click(menuCmd('v:v1', 'delete'));
    pop = await waitFor(() => screen.getByRole('dialog', { name: '보기 삭제' }));
    expect(pop.textContent).toContain('‘주문 그림’ 보기를 지울까요?엔터티와 관계는 그대로 남고, 이 보기의 배치(엔터티 1개 · 위치 · 숨긴 관계선)만 지운 항목으로 갑니다 — 이 버전을 확정하기 전까지 되살릴 수 있습니다.');
    fireEvent.click(within(pop).getByRole('button', { name: '보기 삭제' }));
    await waitFor(() => expect(toasts()).toContain('‘주문 그림’ 보기를 지웠습니다 · 엔터티는 그대로입니다 — 지운 항목에서 되살릴 수 있습니다'));
    // 목업 3182 — [실행 취소] · [지운 항목 보기]
    expect([...document.querySelectorAll('#toasts .toast button')].map((b) => b.textContent)).toEqual(expect.arrayContaining(['실행 취소', '지운 항목 보기']));
    expect(itemsOf(control).views.some((v) => v.id === 'v1')).toBe(false);
    expect(($('#viewsel') as HTMLSelectElement).value).toBe('all');
    expect(itemsOf(control).entities.length).toBe(3);
    expect($('#tr-ctx [data-cmd="vren"]')).toBeNull();
    fireEvent.click(menuCmd('v:all', 'vren'));
    expect(toasts()).toContain('전체 보기는 이름을 바꿀 수 없습니다');
  });
  it('[BH-model-405][BH-model-406] 보기에 배치…(확인란 · 전체 제외) · 보기에서 빼기 · 전체 보기 막음', async () => {
    const { control } = await openC('/model?area=a1');
    fireEvent.click(menuCmd('e:e-cust', 'unplace'));
    expect(toasts()).toContain('전체 보기에서는 뺄 수 없습니다 — 엔터티를 지우려면 [삭제]를 쓰세요');
    fireEvent.click(menuCmd('e:e-cust', 'place'));
    const pop = await waitFor(() => screen.getByRole('dialog', { name: '‘고객’ 배치할 보기' }));
    expect(within(pop).getAllByRole('checkbox').map((c) => (c as HTMLInputElement).value)).toEqual(['v1', 'v2']);
    expect(pop.textContent).toContain('전체 보기에는 늘 있습니다. 빼도 엔터티는 지워지지 않습니다.');
    fireEvent.click(within(pop).getAllByRole('checkbox')[1]!);
    fireEvent.click(within(pop).getByRole('button', { name: '적용' }));
    await waitFor(() => expect(toasts()).toContain('‘고객’ — 보기 1곳에 배치'));
    expect(itemsOf(control).views.find((v) => v.id === 'v2')!.pos.map((p) => p.entity)).toEqual(['e-cust']);
    fireEvent.change($('#viewsel')!, { target: { value: 'v2' } });
    await waitFor(() => expect(nodeIds()).toEqual(['e-cust']));
    fireEvent.click(menuCmd('e:e-cust', 'unplace'));
    await waitFor(() => expect(toasts()).toContain('‘고객’을 ‘빈 보기’ 보기에서 뺐습니다 · 엔터티와 관계는 그대로입니다'));
    expect(itemsOf(control).entities.length).toBe(3);
    fireEvent.click(menuCmd('e:e-cust', 'unplace'));
    expect(toasts()).toContain('이 보기에 없습니다');
  });
});

describe('모델 트리 연동 · 끌어 놓기', () => {
  it('[BH-model-387][BH-model-391] 트리 엔터티 · 속성 행 = 캔버스 선택 · 패널 속성 행 강조 · 캔버스 선택 → 트리 표시', async () => {
    await open('/model?area=a1');
    fireEvent.click(row('e:e-ord'));
    expect($('#sel-info')!.textContent).toBe('선택: 주문');
    expect(row('e:e-ord').getAttribute('aria-selected')).toBe('true');
    fireEvent.click(row('e:e-cust').querySelector('.ttw')!);
    fireEvent.click(row('a:a-cnm'));
    await waitFor(() => expect($('.rpanel tr[data-a="a-cnm"]')?.className).toBe('hl'));
    expect(row('a:a-cnm').getAttribute('aria-selected')).toBe('true');
    // 391 — 캔버스에서 같은 엔터티(고객)를 고르면 트리에서 고른 속성은 그대로(목업 app.js 3479)
    fireEvent.click($('#n-e-cust')!);
    await new Promise((r) => setTimeout(r, 50));
    expect(row('a:a-cnm').getAttribute('aria-selected')).toBe('true');
    expect($('.rpanel tr[data-a="a-cnm"]')?.className).toBe('hl');
    fireEvent.click($('#n-e-prod')!);
    await waitFor(() => expect(row('e:e-prod').getAttribute('aria-selected')).toBe('true'));
  });
  it('[BH-model-388][BH-model-389] 지금 보기에 없는 엔터티 = 패널 + 토스트 + [전체 보기에서 열기] · 보기 행 = 그 보기 열기', async () => {
    await open('/model?area=a1&view=v1');
    fireEvent.click(row('e:e-cust'));
    expect(toasts()).toContain('‘고객’은 지금 보기(주문 보기)에 없습니다 — 트리에서 캔버스로 끌어 놓으면 배치됩니다');
    expect($('#sel-info')!.textContent).toBe('선택: 고객');
    fireEvent.click(toastBtn('전체 보기에서 열기'));
    await waitFor(() => expect(($('#viewsel') as HTMLSelectElement).value).toBe('all'));
    fireEvent.click(row('v:v2'));
    await waitFor(() => expect(($('#viewsel') as HTMLSelectElement).value).toBe('v2'));
  });
  it('[BH-model-390] ‘사용처 (관계)’ = 2.4초 강조 · 토스트', async () => {
    await open('/model?area=a1');
    fireEvent.click(menuCmd('e:e-ord', 'used'));
    expect(toasts()).toContain('‘주문’ — 부모 1: 고객 · 자식 0: 없음 — 캔버스에 강조했습니다');
    expect($('#n-e-ord')!.classList.contains('thl')).toBe(true);
    expect($('#n-e-cust')!.classList.contains('thl')).toBe(true);
    await waitFor(() => expect($('#n-e-ord')!.classList.contains('thl')).toBe(false), { timeout: 3500 });
  });
  it('[BH-model-389] 트리 용어 · 도메인 행 = 사전 탭을 그 이름으로 검색', async () => {
    await open('/model?area=a1');
    act(() => void sendTree({ type: 'select', area: 'a1', kind: 'term', id: null, term: '고객등급' }));
    await waitFor(() => expect(($('#dict-q') as HTMLInputElement).value).toBe('고객등급'));
    expect($('#tp-dict')!.hidden).toBe(false);
  });
  it('[BH-model-392][BH-model-393][BH-model-394][BH-model-396] 트리 엔터티 끌기 = 놓기 상태 · 다른 보기에 배치(8px 격자) · 전체 보기 · 이미 있음 · 다른 시스템 영역', async () => {
    const { control } = await openC('/model?area=a1&view=v1');
    fireEvent.dragStart(row('e:e-cust'), { dataTransfer: dt({}) });
    // 트리 엔터티 끌기 = #cv.placing(사전 끌기의 dropping과 다름 — 목업 model.html 3240)
    expect($('#cv')!.classList.contains('placing')).toBe(true);
    expect($('#cv')!.classList.contains('dropping')).toBe(false);
    const data = dt({ [ENT_MIME]: JSON.stringify({ area: 'a1', id: 'e-cust' }) });
    fireEvent.drop($('#cv')!, { dataTransfer: data, clientX: 101, clientY: 203 });
    await waitFor(() => expect(toasts()).toContain('‘고객’을 ‘주문 보기’ 보기에 배치했습니다 · 엔터티는 하나라 어느 보기에서 고쳐도 같이 바뀝니다'));
    const p = itemsOf(control).views.find((v) => v.id === 'v1')!.pos.find((x) => x.entity === 'e-cust')!;
    expect(p.x % 8).toBe(0);
    expect(p.y % 8).toBe(0);
    await waitFor(() => expect(nodeIds().sort()).toEqual(['e-cust', 'e-ord']));
    fireEvent.drop($('#cv')!, { dataTransfer: data });
    expect(toasts()).toContain('‘고객’은 이미 이 보기에 있습니다');
    fireEvent.drop($('#cv')!, { dataTransfer: dt({ [ENT_MIME]: JSON.stringify({ area: 'r1', id: 'x' }) }) });
    // 다른 시스템(RQMS) 영역 엔터티 = 참조할 수 없음(T-P5-105 · BH-model-396)
    await waitFor(() => expect(toasts()).toContain(REF_OTHER_SYS));
    fireEvent.change($('#viewsel')!, { target: { value: 'all' } });
    fireEvent.drop($('#cv')!, { dataTransfer: data });
    expect(toasts()).toContain('전체 보기에는 모든 엔터티가 있습니다 — 다른 보기를 열고 끌어 놓으면 그 보기에 배치됩니다');
  });
});

describe('트리 객체 명령 · 이어받기(R-17)', () => {
  it('[BH-model-387][BH-model-400][BH-model-406][BH-model-411] 관계 행 = 자식 엔터티의 관계 탭 · 새 관계 = 관계 도구 · 흐린 항목은 메뉴를 닫지 않고 이유 · 관계 삭제 = 관계 패널 확인 띠', async () => {
    await open('/model?area=a1');
    fireEvent.click(row('r:r-co'));
    await waitFor(() => expect($('#rp-title')!.textContent).toBe('주문'));
    await waitFor(() => expect($('#rpt-rels')!.getAttribute('aria-selected')).toBe('true'));
    fireEvent.click(menuCmd('rgrp', 'newrel'));
    await waitFor(() => expect($('#cv')!.className).toContain('tool-rel'));
    fireEvent.keyDown($('#cv')!, { key: 'Escape' });
    // 전체 보기에서 ‘보기에서 빼기’ — 흐리게 + 이유(접근 이름에도), 눌러도 메뉴 유지 · 이유 토스트
    const un = menuCmd('e:e-cust', 'unplace');
    expect(un.getAttribute('aria-disabled')).toBe('true');
    expect(un.textContent).toContain('사용할 수 없음: 전체 보기에서는 뺄 수 없습니다');
    fireEvent.click(un);
    expect($('#tr-ctx')).toBeTruthy();
    expect(toasts()).toContain('전체 보기에서는 뺄 수 없습니다 — 엔터티를 지우려면 [삭제]를 쓰세요');
    fireEvent.keyDown($('#tr-ctx')!, { key: 'Escape' });
    expect($('#tr-ctx')).toBeNull();
    fireEvent.click(menuCmd('r:r-co', 'delrel'));
    await waitFor(() => expect($('#rel-pend')).toBeTruthy());
    // 키보드: 관계 행 Delete = 관계 삭제 · 지운 항목 행 = 지운 항목 패널
    fireEvent.keyDown(row('r:r-co'), { key: 'Delete' });
    await waitFor(() => expect($('#rel-pend')).toBeTruthy());
  });
  it('[BH-model-390][BH-model-512][BH-model-514] 지운 항목 묶음 행 → 지운 항목 패널 · 용어 사용 엔터티 강조 토스트(조사 포함)', async () => {
    const { control } = await openC('/model?area=a1');
    fireEvent.click(menuCmd('e:e-prod', 'delete'));
    const dlg = await waitFor(() => screen.getByRole('dialog'));
    fireEvent.click(within(dlg).getByRole('button', { name: '삭제' }));
    await waitFor(() => expect(row('xgrp').getAttribute('aria-label')).toBe('지운 항목 1'));
    unfold();
    const x = $$('#tr-obj .k-trash')[0]!;
    expect(x.getAttribute('aria-label')).toContain('엔터티 삭제 · 상품');
    fireEvent.click(x);
    await waitFor(() => expect($('#pn-work')).toBeTruthy());
    expect(itemsOf(control).entities.some((e) => e.id === 'e-prod')).toBe(false);
  });
  it('[BH-model-399] 새 엔터티 = 표 닫고 엔터티 도구 + 안내', async () => {
    await open('/model?area=a1');
    fireEvent.click($('#b-grid')!);
    await waitFor(() => expect($('#grid')).toBeTruthy());
    fireEvent.click(menuCmd('egrp', 'newent'));
    await waitFor(() => expect($('#grid')).toBeNull());
    expect($('#cv')!.className).toContain('tool-entity');
    expect(toasts()).toContain('캔버스에서 엔터티를 놓을 곳을 클릭하세요 · Enter = 보이는 곳 가운데 · Esc 취소');
  });
  it('[BH-model-401][BH-model-402][BH-model-403] 이름 바꾸기(캔버스 입력 칸) · 속성 추가(새 입력 행) · 엔터티 삭제 확인 · 속성 삭제', async () => {
    const { control } = await openC('/model?area=a1');
    fireEvent.click(menuCmd('e:e-ord', 'rename'));
    await waitFor(() => expect($('#n-e-ord input.ren-in')).toBeTruthy());
    fireEvent.keyDown($('#n-e-ord input.ren-in')!, { key: 'Escape' });
    fireEvent.click(menuCmd('e:e-ord', 'addattr'));
    await waitFor(() => expect($('#n-e-ord .attr-in')).toBeTruthy());
    fireEvent.keyDown($('#n-e-ord .attr-in')!, { key: 'Escape' });
    fireEvent.click(menuCmd('e:e-prod', 'delete'));
    await waitFor(() => expect(screen.getByRole('dialog')).toBeTruthy());
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /취소/ }));
    fireEvent.click(row('e:e-cust').querySelector('.ttw')!);
    fireEvent.click(menuCmd('a:a-amt', 'delete'));
    await waitFor(() => expect(toasts()).toContain('‘누적금액’을 삭제했습니다'));
    expect(itemsOf(control).entities[0]!.attrs.map((a) => a.id)).toEqual(['a-cno', 'a-cnm']);
    fireEvent.click(menuCmd('a:a-cno', 'delete'));
    // 속성 표의 같은 확인 띠(#key-pend · .ag-pend — 트리와 속성 표가 한 곳, BH-model-403)
    const band = await waitFor(() => {
      const b = document.querySelector('#rp #key-pend, #rp .ag-pend');
      expect(b).toBeTruthy();
      return b!;
    });
    expect(band.textContent).toContain('자식 FK');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('[BH-model-416][BH-model-418] 실행 순간 대상 없음 · 이 화면에서 처리하지 않는 명령', async () => {
    await open('/model?area=a1');
    act(() => void sendTree({ type: 'cmd', cmd: { cmd: 'rename', area: 'a1', id: 'gone' } }));
    expect(toasts()).toContain('이 객체를 찾지 못했습니다 — 이름이 바뀌었거나 삭제됐습니다');
    act(() => void sendTree({ type: 'cmd', cmd: { cmd: 'rename', area: 'a1', id: 'e-cust', akey: { n: '옛이름', p: 'OLD' } } }));
    expect(toasts()).toContain('‘옛이름’ 속성을 찾지 못해 실행하지 않았습니다');
    // ‘다른 영역으로 옮기기…’는 T-P5-105에서 옮기기 창으로 처리 — 처리하지 않는 명령은 모르는 명령으로
    act(() => void sendTree({ type: 'cmd', cmd: { cmd: 'nosuch', area: 'a1', id: 'e-cust' } }));
    expect(toasts()).toContain('이 명령은 이 화면에서 실행할 수 없습니다');
    expect(sendTree({ type: 'cmd', cmd: { cmd: 'rename', area: 'zz', id: 'e-cust' } })).toBe(false);
  });
  it('[BH-model-417][R-17] 다른 화면에서 고른 명령 — 15초 안 · 같은 사용자 · 같은 영역이면 도착 후 한 번', async () => {
    stashTreeCmd({ cmd: 'addattr', area: 'a1', id: 'e-ord' }, meOf('tmod').id);
    await open('/model?area=a1');
    await waitFor(() => expect($('#n-e-ord .attr-in')).toBeTruthy());
    expect(sessionStorage.getItem(TREE_CMD_KEY)).toBeNull();
  });
  it('[BH-model-417] 다른 사용자 · 다른 영역 · 15초 지남 = 실행 안 함 · 작업본에서 속성을 못 찾으면 문구', async () => {
    stashTreeCmd({ cmd: 'addattr', area: 'a1', id: 'e-ord' }, 'someone-else');
    await open('/model?area=a1');
    await new Promise((r) => setTimeout(r, 350));
    expect($('#n-e-ord .attr-in')).toBeNull();
    cleanup();
    stashTreeCmd({ cmd: 'addattr', area: 'a1', id: 'e-ord' }, meOf('tmod').id, Date.now() - 15_001);
    await open('/model?area=a1');
    await new Promise((r) => setTimeout(r, 350));
    expect($('#n-e-ord .attr-in')).toBeNull();
    cleanup();
    stashTreeCmd({ cmd: 'rename', area: 'a1', id: 'e-cust', akey: { n: '옛이름', p: 'OLD' } }, meOf('tmod').id);
    await open('/model?area=a1');
    await waitFor(() => expect(toasts()).toContain('작업본에서 ‘옛이름’ 속성을 찾지 못해 실행하지 않았습니다'));
  });
});

describe('권한 — 9계정(R-17 · 406과 같은 표)', () => {
  it.each(['tmod', 'tbiz', 'tmulti'])('[BH-model-386][R-17] %s = 트리 편집 명령 켜짐 · 표 편집 줄 있음', async (who) => {
    await open('/model?area=a1', who);
    fireEvent.contextMenu(row('e:e-cust'));
    expect($('#tr-ctx [data-cmd="rename"]')!.getAttribute('aria-disabled')).toBeNull();
    fireEvent.click($('#b-grid')!);
    await waitFor(() => expect($('#g-all')).toBeTruthy());
  });
  it.each(['tda', 'town', 'taud', 'tview', 'tadm'])('[BH-model-386][R-17] %s = 트리 편집 명령 숨김 · 표 편집 줄 없음 · ‘＋ 새 보기…’ 없음', async (who) => {
    await open('/model?area=a1', who);
    fireEvent.contextMenu(row('e:e-cust'));
    expect($('#tr-ctx [data-cmd="rename"]')).toBeNull();
    expect($('#tr-ctx [data-cmd="fit"]')).toBeTruthy();
    fireEvent.click($('#b-grid')!);
    await waitFor(() => expect($('#grid')).toBeTruthy());
    expect($('#g-all')).toBeNull();
    expect($$('#viewsel option').some((o) => o.textContent === '＋ 새 보기…')).toBe(false);
  });
  it('[BH-model-386][R-17] tmodin 담당 밖 = 트리 편집 명령 흐리게 + 이유 · 눌러도 이유 토스트', async () => {
    await open('/model?area=r1', 'tmodin');
    fireEvent.contextMenu(row('e:e-cust'));
    const b = $('#tr-ctx [data-cmd="rename"]')!;
    expect(b.getAttribute('aria-disabled')).toBe('true');
    expect(b.title).toBe('담당 시스템이 아니라 편집할 수 없습니다');
    fireEvent.click(b);
    expect(toasts()).toContain('담당 시스템이 아니라 편집할 수 없습니다');
  });
  it('[F-785][BH-model-406] 트리 메뉴의 흐린 항목을 누르면 메뉴는 열린 채 · 그 항목에 초점(목업 app.js 3396 b.focus())', async () => {
    await open('/model?area=r1', 'tmodin');
    fireEvent.contextMenu(row('e:e-cust'));
    const b = $('#tr-ctx [data-cmd="rename"]')!;
    expect(b.getAttribute('aria-disabled')).toBe('true');
    // 다른 항목에 초점이 있던 상태에서 흐린 항목 클릭(합성 클릭은 초점을 옮기지 않는다)
    ($('#tr-ctx [data-cmd]:not([aria-disabled])') ?? document.body).focus();
    fireEvent.click(b);
    expect($('#tr-ctx')).toBeTruthy();
    expect(document.activeElement).toBe(b);
  });
});

describe('수정 1 — 리뷰 지적(TP2406g-01 ~ 05)', () => {
  const vpos = (c: Parameters<typeof itemsOf>[0], v: string) => itemsOf(c).views.find((x) => x.id === v)!.pos;
  it('[BH-model-115][BH-model-393][DG-R01][TP2406g-01] 사용자 보기 자동 배치 = 그 보기 엔터티만 · Shift+방향키는 보기 밖 엔터티를 보기에 넣지 않음', async () => {
    restores.push(setLayoutEngineFactory(async () => new ELK() as unknown as LayoutEngine));
    const { control } = await open('/model?area=a1&view=v1');
    fireEvent.click($('#b-layout')!);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '자동 배치 적용' }));
    await waitFor(() => expect(toasts()).toContain('계층 자동 배치를 적용했습니다 · 모든 접속자에게 반영 · Ctrl+Z로 되돌리기'));
    expect(toasts()).toContain('자동 배치 계산 중 — 엔터티 1개 · 별도 작업자에서 계산해 편집은 막지 않습니다');
    expect(vpos(control, 'v1').map((p) => p.entity)).toEqual(['e-ord']);
    expect(nodeIds()).toEqual(['e-ord']);
    // 트리에서 보기 밖 엔터티를 고른 뒤 캔버스에서 Shift+방향키 — 보기 소속은 그대로
    fireEvent.click(row('e:e-cust'));
    expect($('#sel-info')!.textContent).toBe('선택: 고객');
    fireEvent.keyDown($('#cv')!, { key: 'ArrowRight', shiftKey: true });
    expect(vpos(control, 'v1').map((p) => p.entity)).toEqual(['e-ord']);
    expect(nodeIds()).toEqual(['e-ord']);
    // 보기 안 엔터티는 그대로 16px 이동
    fireEvent.click(row('e:e-ord'));
    const x0 = vpos(control, 'v1')[0]!.x;
    fireEvent.keyDown($('#cv')!, { key: 'ArrowRight', shiftKey: true });
    expect(vpos(control, 'v1')).toMatchObject([{ entity: 'e-ord', x: x0 + 16 }]);
  });
  it('[BH-model-403][TP2406g-02] 트리 속성 행 삭제 = 그 행의 속성(이름 · 물리명이 같은 첫 속성이 아님)', async () => {
    const seed = viewSnap();
    const cust = seed.entities.find((e) => e.id === 'e-cust')!;
    cust.attrs.push({ ...cust.attrs.find((a) => a.id === 'a-cnm')!, id: 'a-dup' });
    const { control } = await openC('/model?area=a1', 'tmod', { port: { seed } });
    fireEvent.click(row('e:e-cust').querySelector('.ttw')!);
    fireEvent.click(menuCmd('a:a-dup', 'delete'));
    await waitFor(() => expect(toasts()).toContain('‘고객명’을 삭제했습니다'));
    expect(itemsOf(control).entities.find((e) => e.id === 'e-cust')!.attrs.map((a) => a.id)).toEqual(['a-cno', 'a-cnm', 'a-amt']);
  });
  it('[BH-model-417][R-17][TP2406g-03] 다른 화면 트리에서 고른 명령 → 모델 화면 도착 후 실행(StrictMode)', async () => {
    const mp = useMemoryPort({ seed: viewSnap() });
    restores.push(mp.restore);
    const f = fakeCatalog(meOf('tmod'), [ERP, RQ], [A1, R1]);
    const v = renderApp('/model?area=a1', f.responder, undefined, undefined, { strict: true });
    await waitFor(() => expect($('#world .react-flow__node')).toBeTruthy());
    v.go('/system');
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/system'));
    // 모델 화면을 떠나도 마지막 영역의 객체 행은 남는다(사전 탭은 모델 화면에서만)
    await waitFor(() => expect(row('e:e-ord')).toBeTruthy());
    expect($('#lt-d')).toBeNull();
    fireEvent.click(menuCmd('e:e-ord', 'addattr'));
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/model?area=a1&focus=e-ord'));
    await waitFor(() => expect($('#n-e-ord .attr-in')).toBeTruthy());
    expect(sessionStorage.getItem(TREE_CMD_KEY)).toBeNull();
  });
  it('[BH-model-417][TP2406g-03] 남은 객체 행은 올린 사용자에게만', async () => {
    await open('/model?area=a1');
    cleanup();
    const f = fakeCatalog(meOf('tview'), [ERP, RQ], [A1, R1]);
    renderApp('/system', f.responder);
    await waitFor(() => expect($('#tr-tree')).toBeTruthy());
    expect($('#tr-obj')).toBeNull();
  });
  it('[MD-50][BH-model-076][TP2406g-04] 폐기 용어를 끌어 놓으면 약어 · 도메인 없이 이름만 · 도메인 조회 실패면 속성을 추가하지 않음', async () => {
    const { control } = await openC('/model?area=a1');
    const attrsOf = () => itemsOf(control).entities.find((e) => e.id === 'e-prod')!.attrs;
    const retired: DictSearchItem = { ...T('t9', '폐기말', 'OLD_W', '코드C2'), status: 'retired' };
    fireEvent.drop($('#n-e-prod')!, { dataTransfer: dt({ [TERM_MIME]: JSON.stringify(retired) }) });
    await waitFor(() => expect(attrsOf()).toHaveLength(1));
    expect(attrsOf()[0]).toMatchObject({ name: '폐기말', phys: '', dom: null, type: null });
    expect(toasts()).toContain('‘폐기말’ 용어는 폐기돼 약어 · 도메인 없이 이름만 추가했습니다 — 미준수로 집계됩니다');
    const fail = T('tfail', '실패말', 'FAIL_W', '코드C2');
    fireEvent.drop($('#n-e-prod')!, { dataTransfer: dt({ [TERM_MIME]: JSON.stringify(fail) }) });
    await waitFor(() => expect(toasts()).toContain('‘실패말’ 용어의 도메인을 읽지 못해 속성을 추가하지 않았습니다 — 다시 시도하세요'));
    expect(attrsOf()).toHaveLength(1);
    expect(toasts().some((t) => t?.startsWith('‘실패말’을 상품에 속성으로 추가했습니다'))).toBe(false);
  });
  it('[BH-model-369][BH-model-370][PN-31G][TP2406g-05] 표 모드 — [다이어그램]·[표]는 툴바 직계(숨김 규칙 밖) · 캔버스 본체 inert · 닫으면 [다이어그램]으로 초점', async () => {
    await open('/model?area=a1');
    fireEvent.click($('#b-grid')!);
    await waitFor(() => expect($('#grid')).toBeTruthy());
    // model.css: body.gridmode .cv-toolbar > :not(#vw) { display:none } — #vw가 툴바 직계여야 남는다
    expect($('#vw')!.parentElement).toBe($('.cv-toolbar'));
    expect($('#world')!.hasAttribute('inert')).toBe(true);
    expect($('#cv')!.tabIndex).toBe(-1);
    fireEvent.click($('#vw [data-v="erd"]')!);
    await waitFor(() => expect($('#grid')).toBeNull());
    expect($('#world')!.hasAttribute('inert')).toBe(false);
    expect($('#cv')!.tabIndex).toBe(0);
    await waitFor(() => expect(document.activeElement).toBe($('#vw [data-v="erd"]')));
  });
});

describe('수정 2 — 재리뷰 지적(TP2406g-01 · 05 · R1-01)', () => {
  const vpos = (c: Parameters<typeof itemsOf>[0], v: string) => itemsOf(c).views.find((x) => x.id === v)!.pos;
  it('[BH-model-115][BH-model-393][DG-R01][TP2406g-01] 자동 배치 계산 중 보기에서 뺀 엔터티는 완료 때 다시 넣지 않음', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    restores.push(
      setLayoutEngineFactory(async () => {
        const elk = new ELK();
        return { layout: async (g) => (await gate, elk.layout(g)) } as LayoutEngine;
      }),
    );
    const { control } = await openC('/model?area=a1&view=v1');
    fireEvent.click($('#b-layout')!);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '자동 배치 적용' }));
    await waitFor(() => expect(toasts()).toContain('자동 배치 계산 중 — 엔터티 1개 · 별도 작업자에서 계산해 편집은 막지 않습니다'));
    fireEvent.click(menuCmd('e:e-ord', 'unplace'));
    await waitFor(() => expect(toasts()).toContain('‘주문’을 ‘주문 보기’ 보기에서 뺐습니다 · 엔터티와 관계는 그대로입니다'));
    expect(vpos(control, 'v1')).toEqual([]);
    await act(async () => release());
    await waitFor(() => expect(toasts()).toContain('배치할 엔터티가 이 보기에 남아 있지 않아 위치는 그대로입니다'));
    expect(vpos(control, 'v1')).toEqual([]);
    expect(toasts()).not.toContain('계층 자동 배치를 적용했습니다 · 모든 접속자에게 반영 · Ctrl+Z로 되돌리기');
  });
  it('[BH-model-369][PN-31G][TP2406g-05] 빈 모델 표 모드 — 표가 덮은 시작 안내(가져오기 링크 · [직접 그리기])도 탭 순서에서 빠짐', async () => {
    await open('/model?area=a1', 'tmod', { port: { seed: emptySnapshot() } });
    expect($('#cv-start-draw')).toBeTruthy();
    expect($('#cv-start')!.closest('[inert]')).toBeNull();
    fireEvent.click($('#b-grid')!);
    await waitFor(() => expect($('#grid')).toBeTruthy());
    const els = $$('#cv-start a, #cv-start button');
    expect(els.length).toBe(3);
    for (const el of els) expect(el.closest('[inert]')).toBeTruthy();
    fireEvent.click($('#vw [data-v="erd"]')!);
    await waitFor(() => expect($('#grid')).toBeNull());
    expect($('#cv-start')!.closest('[inert]')).toBeNull();
  });
  it('[R-11][TP2406g-R1-01] 남은 객체 행은 지금 조회 범위 안 영역만 — 범위가 줄어든 같은 계정에는 보이지 않음', async () => {
    await open('/model?area=a1');
    cleanup();
    const f = fakeCatalog({ ...meOf('tmod'), systems: ['RQMS'] }, [ERP, RQ], [A1, R1]);
    renderApp('/system', f.responder);
    await waitFor(() => expect($('#tr-tree')).toBeTruthy());
    expect($('#tr-obj')).toBeNull();
  });
  it('[R-11][TP2406g-R1-01] 세션이 끝나면(로그아웃 · 401) 남은 객체 행을 비움 — 같은 계정으로 다시 들어와도 보이지 않음', async () => {
    await open('/model?area=a1');
    cleanup();
    exitState(null);
    const f = fakeCatalog(meOf('tmod'), [ERP, RQ], [A1, R1]);
    renderApp('/system', f.responder);
    await waitFor(() => expect($('#tr-tree')).toBeTruthy());
    expect($('#tr-obj')).toBeNull();
  });
  it('[TP2406g-R1-01] 로그인 성공 때 부르는 clearTree = 남은 트리 자료 · 이어받을 명령을 비움', async () => {
    await open('/model?area=a1');
    cleanup();
    stashTreeCmd({ cmd: 'addattr', area: 'a1', id: 'e-ord' }, 'tmod');
    expect(bridgeState().data?.area).toBe('a1');
    clearTree();
    expect(bridgeState().data).toBeNull();
    expect(sessionStorage.getItem(TREE_CMD_KEY)).toBeNull();
  });
});

describe('G6F09 수정 1 — 리뷰 지적(TPG6F09-01 · 04)', () => {
  /** 같은 두 엔터티(고객 → 주문)를 잇는 관계 둘 — 두 번째(r-co2)의 FK 컬럼은 ‘배송고객번호’ */
  const twoRels = (): Snapshot => {
    const s = viewSnap();
    const ord = s.entities.find((e) => e.id === 'e-ord')!;
    ord.attrs.push({ ...ord.attrs.find((a) => a.id === 'a-ocno')!, id: 'a-dcno', name: '배송고객번호', phys: 'DLV_CUST_NO' });
    s.relations.push({ ...s.relations[0]!, id: 'r-co2', name: '배송하다', fk: [{ child: 'a-dcno', parent: 'a-cno' }] });
    return s;
  };
  it('[BH-model-411][TPG6F09-01] 같은 끝점 관계 둘 — 두 번째 관계 행의 메뉴 · Delete 대상 = 두 번째 관계(끝점이 같은 첫 관계가 아님)', async () => {
    await open('/model?area=a1', 'tmod', { port: { seed: twoRels() } });
    fireEvent.click(menuCmd('r:r-co2', 'delrel'));
    await waitFor(() => expect($('#rel-pend')).toBeTruthy());
    expect($('#rel-pend')!.textContent).toContain('이 관계의 컬럼 1개 (배송고객번호)');
    fireEvent.keyDown($('#rel-pend')!, { key: 'Escape' });
    await waitFor(() => expect($('#rel-pend')).toBeNull());
    fireEvent.keyDown(row('r:r-co2'), { key: 'Delete' });
    await waitFor(() => expect($('#rel-pend')).toBeTruthy());
    expect($('#rel-pend')!.textContent).toContain('이 관계의 컬럼 1개 (배송고객번호)');
    fireEvent.keyDown($('#rel-pend')!, { key: 'Escape' });
    await waitFor(() => expect($('#rel-pend')).toBeNull());
    // 첫 관계 행은 첫 관계(FK 컬럼 1개)
    fireEvent.click(menuCmd('r:r-co', 'delrel'));
    await waitFor(() => expect($('#rel-pend')).toBeTruthy());
    expect($('#rel-pend')!.textContent).toContain('이 관계의 컬럼 1개 (고객번호)');
  });
  it('[BH-model-404][TPG6F09-04] 지운 항목 패널이 열린 채 트리 속성 ‘위로’ = 패널을 닫고 속성 표의 같은 동작으로 실행', async () => {
    const { control } = await openC('/model?area=a1');
    act(() => void sendTree({ type: 'cmd', cmd: { cmd: 'trashopen', area: 'a1', kind: 'trash' } }));
    await waitFor(() => expect($('#pn-work')).toBeTruthy());
    fireEvent.click(row('e:e-cust').querySelector('.ttw')!);
    fireEvent.click(menuCmd('a:a-amt', 'up'));
    await waitFor(() => expect(itemsOf(control).entities.find((e) => e.id === 'e-cust')!.attrs.map((a) => a.id)).toEqual(['a-cno', 'a-amt', 'a-cnm']));
    expect($('#pn-work')).toBeNull();
    expect($('#rp')).toBeTruthy();
  });
  it('[F-763][BH-model-404] 모델 검증 패널이 열린 채 트리 속성 ‘위로’ = 검증 패널을 닫고(목업 showRP) 속성 표의 같은 동작으로 실행', async () => {
    const { control } = await openC('/model?area=a1&check=1');
    await waitFor(() => expect($('#pn-check')).toBeTruthy());
    fireEvent.click(row('e:e-cust').querySelector('.ttw')!);
    fireEvent.click(menuCmd('a:a-amt', 'up'));
    await waitFor(() => expect(itemsOf(control).entities.find((e) => e.id === 'e-cust')!.attrs.map((a) => a.id)).toEqual(['a-cno', 'a-amt', 'a-cnm']));
    expect($('#pn-check')).toBeNull();
    expect($('#rp')).toBeTruthy();
  });
  it('[BH-model-411][TPG6F09-04] 지금 보기에 없는 관계의 관계 삭제 = 전체 보기로 바꾼 뒤 그 관계 패널의 확인 띠', async () => {
    await open('/model?area=a1&view=v1');
    await waitFor(() => expect(nodeIds()).toEqual(['e-ord']));
    fireEvent.click(menuCmd('r:r-co', 'delrel'));
    await waitFor(() => expect($('#rel-pend')).toBeTruthy());
    await waitFor(() => expect(nodeIds()).toContain('e-cust'));
    expect(nodeIds()).toContain('e-ord');
  });
});
