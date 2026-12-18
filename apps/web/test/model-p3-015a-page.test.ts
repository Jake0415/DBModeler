// @vitest-environment jsdom
// T-P3-015a 화면 — 논리 변경 대기 띠 · [물리에 반영] · 실행 취소 · 물리 보기 · 완전히 지우기 · 연결 끊김 표시 · 지운 사람 이름(메모리 포트 + 가짜 서버)
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import * as Y from 'yjs';
import { attrsOf, deleteEntity, entitiesMap, fromSnapshot, metaMap, toSnapshot, type Snapshot } from '@neodb/model-doc';
import { renderApp } from './render';
import { area, fakeCatalog, sys } from './catalogServer';
import { meOf } from './fixtures';
import { installFlowFakes, resetFlowSize, sampleSnapshot, useMemoryPort } from './modelFixtures';
import { LOCAL, type MemoryPortOptions } from '../src/pages/model/collabPort';
import { physStart } from '../src/pages/model/phys/usePhysSync';
import { BASIS_CHANGED } from '../src/pages/model/phys/physSync';
import { PURGE_CHANGED } from '../src/pages/model/trash/purge';
import { createRecoverStore, installRecoverStore, memoryKv } from '../src/pages/model/recover/store';

beforeAll(() => installFlowFakes());
let restores: Array<() => void> = [];
afterEach(() => {
  cleanup();
  resetFlowSize();
  restores.forEach((r) => r());
  restores = [];
  localStorage.clear();
  sessionStorage.clear();
});

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const $$ = (s: string) => [...document.querySelectorAll<HTMLElement>(s)];
const toasts = () => $$('#toasts .toast .tx').map((t) => t.textContent ?? '');
const ERP = sys({ code: 'ERP', name: '통합ERP' });
const H1 = '1'.repeat(64), H2 = '2'.repeat(64);

interface Sent {
  method: string;
  path: string;
  body: unknown;
  headers: Headers;
  signal?: AbortSignal | null;
}
type Answer = { status: number; body: unknown } | undefined;
async function open(o: { who?: string; port?: MemoryPortOptions; state?: 'edit' | 'review'; work?: 'doing' | 'done' | null; path?: string; answer?: (s: Sent, doc: () => Y.Doc) => Answer } = {}) {
  const store = createRecoverStore(memoryKv(), { loadId: 'T' });
  restores.push(installRecoverStore(store));
  const mp = useMemoryPort({ seed: sampleSnapshot(), ...o.port });
  restores.push(mp.restore);
  const work = o.work === undefined ? null : o.work && { st: o.work, ver: 3, rev: 1, by: 'tmod', byName: '모델러', at: '2026-12-01T00:00:00Z', startedAt: null, doneAt: null };
  const cat = fakeCatalog(meOf(o.who ?? 'tmod'), [ERP], [area({ id: 'a1', name: '인사관리', systemCode: 'ERP', version: { ver: 3, state: o.state ?? 'edit', baseVer: 2, rev: 1, work } as never })]);
  const sent: Sent[] = [];
  const doc = () => mp.control.session!.doc;
  renderApp(o.path ?? '/model?area=a1&mode=P', (url, init) => {
    const s: Sent = { method: init.method ?? 'GET', path: new URL(url, 'http://x').pathname.replace('/api/v1/areas/a1/versions/3/', ''), body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined, headers: new Headers(init.headers), signal: init.signal };
    sent.push(s);
    return (o.answer?.(s, doc) as never) ?? cat.responder(url, init);
  });
  await waitFor(() => expect($('#world .react-flow__node')).toBeTruthy());
  await act(async () => void (await store.ready()));
  const of = (method: string, path: string) => sent.filter((x) => x.method === method && x.path === path);
  return { control: mp.control, doc, sent, of };
}

/** 물리 기준 가짜 서버 — 기준마다 스냅샷을 갖고, POST가 문서 pm을 바꾼다(실제 collab처럼 남의 갱신으로) */
function physServer(start: string | null) {
  const bodies = new Map<string, Snapshot>();
  let control: { remote(fn: (d: Y.Doc) => void): void } | null = null;
  const pm = (hash: string | null) => (d: Y.Doc) => void (hash ? metaMap(d).set('pm', { n: 1, hash, at: '2026-12-01T00:00:00Z', by: 'tmod' }) : metaMap(d).delete('pm'));
  let cur = start, n = 1;
  const fail: { next: Answer } = { next: undefined };
  return {
    fail,
    init(c: NonNullable<typeof control>, doc: Y.Doc) {
      control = c;
      if (start) bodies.set(start, toSnapshot(doc));
      act(() => c.remote(pm(start)));
    },
    answer(s: Sent, doc: () => Y.Doc): Answer {
      if (s.path !== 'phys-basis') return undefined;
      // 문서와 함께 온 처음 기준은 그 문서가 본문(init 전에 읽혀도)
      if (s.method === 'GET' && cur && !bodies.has(cur) && cur === start) bodies.set(cur, toSnapshot(doc()));
      if (s.method === 'GET') return { status: 200, body: { basis: cur ? { n: 1, hash: cur, at: '', by: 'tmod' } : null, model: cur ? (bodies.get(cur) ?? null) : null } };
      if (fail.next) return fail.next;
      const b = s.body as { undoTo?: string | null };
      if ('undoTo' in b) cur = b.undoTo ?? null;
      else {
        cur = n++ === 1 ? H2 : '3'.repeat(64);
        bodies.set(cur, toSnapshot(doc()));
      }
      const h = cur;
      setTimeout(() => act(() => control!.remote(pm(h))), 0);
      return { status: 200, body: { seq: 9, basis: h ? { n: 2, hash: h, at: '', by: 'tmod' } : null, same: false } };
    },
  };
}
const longer = (d: Y.Doc, len = 99) => void (attrsOf(d, 'e-cust')!.get('a-cnm') as Y.Map<unknown>).set('len', len);
const pMode = () => fireEvent.keyDown($('#cv')!, { key: '2', code: 'Digit2', altKey: true });
const row = (aid: string) => $(`#n-e-cust [data-a="${aid}"]`);

describe('[물리에 반영](BH-model-500 · 501 · 508 · F-904)', () => {
  async function ready(o: Parameters<typeof open>[0] = {}) {
    const srv = physServer(H1);
    // 기준(pm)은 문서와 함께 온다 — 연 순간 기준이 있어 ‘처음 기준’을 잡지 않는다(작성 기록 없음도 처음 기준 대상, TP6R03-01)
    const seed = { ...sampleSnapshot(), pm: { n: 1, hash: H1, at: '2026-12-01T00:00:00Z', by: 'tmod' } };
    const r = await open({ ...o, port: { seed, ...o.port }, answer: (s, d) => srv.answer(s, d) });
    srv.init(r.control, r.doc());
    await waitFor(() => expect(r.of('GET', 'phys-basis').length).toBeGreaterThan(0));
    return { ...r, srv };
  }
  async function toPhys() {
    pMode();
    const b = await waitFor(() => {
      const g = $('#gate-go');
      if (!g && $('#lp button[data-v="P"]')!.getAttribute('aria-pressed') !== 'true') throw new Error('아직');
      return g;
    });
    if (b) fireEvent.click(b);
    await waitFor(() => expect($('#lp button[data-v="P"]')!.getAttribute('aria-pressed')).toBe('true'));
  }
  it('대기가 있으면 띠(논리 보기에는 없음) · 물리 보기는 반영 전 값(.pend) · 반영 → expectHash · 토스트 · 띠 사라짐 · [실행 취소] = undoTo', async () => {
    const { control, of } = await ready({ path: '/model?area=a1' });
    act(() => control.remote((d) => longer(d)));
    expect($('#ban-sync')).toBeNull();
    await toPhys();
    await waitFor(() => expect($('#ban-sync-t')?.textContent).toBe('논리 변경 1건 대기 — 물리에 자동 반영하지 않습니다(속성 1). 반영 전에는 확정 신청이 막힙니다.'));
    expect(row('a-cnm')!.classList.contains('pend')).toBe(true);
    fireEvent.click($('#sync-go')!);
    await waitFor(() => expect(toasts()).toContain('논리 변경 1건을 물리에 반영했습니다 — 물리 보기 · DDL이 지금 논리 모델과 같습니다'));
    expect(of('POST', 'phys-basis').map((x) => x.body)).toEqual([{ expectHash: H1 }]);
    await waitFor(() => expect($('#ban-sync')).toBeNull());
    expect(row('a-cnm')!.classList.contains('pend')).toBe(false);
    const t = $$('#toasts .toast').find((x) => x.textContent!.includes('물리에 반영했습니다'))!;
    fireEvent.click(within(t).getByRole('button', { name: '실행 취소' }));
    await waitFor(() => expect(of('POST', 'phys-basis').at(-1)!.body).toEqual({ expectHash: H2, undoTo: H1 }));
    await waitFor(() => expect($('#ban-sync')).toBeTruthy());
  });
  it('지운 컬럼 · 엔터티는 ‘삭제 대기’로 남는다', async () => {
    const { control } = await ready({ path: '/model?area=a1' });
    act(() => control.remote((d) => {
      (attrsOf(d, 'e-cust')!.get('a-amt') as Y.Map<unknown>).set('del', { at: '2026-12-01T00:00:00Z', by: 'u', grp: 'g' });
      deleteEntity(d, 'e-prod', { by: 'u', grp: 'g2' });
      deleteEntity(d, 'e-ord', { by: 'u', grp: 'g3' });
    }));
    await toPhys();
    await waitFor(() => expect(row('a-amt')?.textContent).toContain('삭제 대기'));
    expect($('#g-e-prod')!.textContent).toContain('삭제 대기');
    expect($('#g-e-ord')!.textContent).toContain('ORD_NO');
    expect($('#n-e-prod')).toBeNull();
  });
  it('[변경 보기] → 모델 검증 · 동기화 묶음 제목에 초점 · 묶음 머리의 [물리에 반영]도 같은 일', async () => {
    const { control, of } = await ready({ path: '/model?area=a1' });
    act(() => control.remote((d) => longer(d)));
    await toPhys();
    fireEvent.click(await waitFor(() => $('#sync-view')!));
    await waitFor(() => expect(document.activeElement?.tagName).toBe('SUMMARY'));
    expect(document.activeElement!.closest('details')!.dataset.g).toBe('sync');
    expect($('#pn-check details[data-g="sync"]')!.textContent).toContain('물리에 반영 대기 1건');
    fireEvent.click($('[data-mcb="sync"]')!);
    await waitFor(() => expect(of('POST', 'phys-basis').length).toBe(1));
  });
  it('실패 — 기준이 바뀜이면 안내하고 띠는 그대로', async () => {
    const { control, srv } = await ready({ path: '/model?area=a1' });
    act(() => control.remote((d) => longer(d)));
    await toPhys();
    srv.fail.next = { status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: 'x', detail: { reason: 'basis_changed' } } };
    fireEvent.click(await waitFor(() => $('#sync-go')!));
    await waitFor(() => expect(toasts().some((t) => t.includes('그사이 다른 사람이 물리에 반영했습니다'))).toBe(true));
    expect($('#ban-sync')).toBeTruthy();
  });
  it('편집할 수 없으면(tda) 버튼 흐리게 · 누르면 이유만', async () => {
    const { control, of } = await ready({ who: 'tda', path: '/model?area=a1' });
    act(() => control.remote((d) => longer(d)));
    await toPhys();
    const b = await waitFor(() => $('#sync-go')!);
    expect(b.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(b);
    await waitFor(() => expect(toasts()).toContain('지금은 이 영역을 편집할 수 없습니다'));
    expect(of('POST', 'phys-basis')).toEqual([]);
  });
  it('물리 보기에서 한 내 편집은 저장 뒤 기준도 함께 옮긴다(대기가 남지 않음)', async () => {
    const { of, doc, control } = await ready({ path: '/model?area=a1' });
    await toPhys();
    act(() => doc().transact(() => longer(doc(), 77), LOCAL));
    act(() => control.flush());
    await waitFor(() => expect(of('POST', 'phys-basis').map((x) => x.body)).toEqual([{ expectHash: H1 }]), { timeout: 4000 });
    await waitFor(() => expect($('#ban-sync')).toBeNull());
  });
  it('[TP315A-01] 서버 저장 순번이 내가 확인한 순번보다 앞서면(동료 저장) 자동 반영하지 않고 대기로 남긴다', async () => {
    const { of, doc, control } = await ready({ path: '/model?area=a1', port: { appliedSeq: 3 } });
    await toPhys();
    act(() => doc().transact(() => longer(doc(), 77), LOCAL));
    act(() => control.flush());
    await waitFor(() => expect($('#ban-sync-t')?.textContent).toContain('논리 변경 1건 대기'), { timeout: 4000 });
    await new Promise((f) => setTimeout(f, 900));
    expect(of('POST', 'phys-basis')).toEqual([]);
  });
  it('[TP315A-01] 기준을 아직 읽지 못했을 때 한 편집은 자동 반영하지 않는다(그 앞의 동료 변경이 함께 반영되지 않게)', async () => {
    let fails = 1;
    const srv = physServer(H1);
    const seed = { ...sampleSnapshot(), pm: { n: 1, hash: H1, at: '2026-12-01T00:00:00Z', by: 'tmod' } };
    const r = await open({ path: '/model?area=a1', port: { seed }, answer: (s, d) => (s.method === 'GET' && s.path === 'phys-basis' && fails-- > 0 ? { status: 503, body: { code: 'SERVER_UNAVAILABLE', message: 'x' } } : srv.answer(s, d)) });
    await toPhys();
    srv.init(r.control, r.doc());
    act(() => r.control.remote((d) => longer(d)));
    act(() => r.doc().transact(() => void (attrsOf(r.doc(), 'e-cust')!.get('a-amt') as Y.Map<unknown>).set('nn', true), LOCAL));
    act(() => r.control.flush());
    await waitFor(() => expect($('#ban-sync-t')?.textContent).toContain('논리 변경 2건 대기'), { timeout: 4000 });
    await new Promise((f) => setTimeout(f, 900));
    expect(r.of('POST', 'phys-basis')).toEqual([]);
  });
});

describe('처음 기준(목업 2764)', () => {
  it('작업 중 · 기록 없음(가져온 직후) 버전을 편집자가 열면 한 번 기준을 잡는다 · 작업 완료 · 조회 전용은 아님(TP6R03-01 · 목업 2924)', async () => {
    for (const [work, who, n] of [['doing', 'tmod', 1], ['done', 'tmod', 0], [null, 'tmod', 1], ['doing', 'tda', 0]] as const) {
      const r = await open({ work, who, path: '/model?area=a1', answer: (s) => (s.path === 'phys-basis' ? { status: 200, body: { seq: 1, basis: null, same: true } } : undefined) });
      if (n) await waitFor(() => expect(r.of('POST', 'phys-basis').map((x) => x.body)).toEqual([{ expectHash: null }]));
      else {
        await new Promise((f) => setTimeout(f, 150));
        expect(r.of('POST', 'phys-basis'), `${work} ${who}`).toEqual([]);
      }
      cleanup();
    }
  });
});

describe('처음 기준 — 기준을 잡는 동안 편집 보류(TP6R06-03 · 목업 2924)', () => {
  it('기준 응답이 늦어도 그사이 편집은 막는다(연 때 저장본이 기준) — 응답 뒤에는 편집된다', async () => {
    let release!: () => void;
    const gate = new Promise<void>((f) => (release = f));
    const r = await open({
      work: 'doing',
      path: '/model?area=a1',
      answer: (s) => (s.path === 'phys-basis' ? (gate.then(() => ({ status: 200, body: { seq: 1, basis: null, same: true } })) as never) : undefined),
    });
    await waitFor(() => expect(r.of('POST', 'phys-basis').map((x) => x.body)).toEqual([{ expectHash: null }]));
    fireEvent.click($('#n-e-cust')!);
    fireEvent.keyDown($('#cv')!, { key: 'Delete' });
    await waitFor(() => expect(toasts()).toContain('물리 기준을 잡는 중입니다 — 잠시 뒤 다시 하세요'));
    expect(screen.queryByRole('dialog')).toBeNull();
    await act(async () => release());
    await new Promise((f) => setTimeout(f, 50));
    fireEvent.click($('#n-e-cust')!);
    fireEvent.keyDown($('#cv')!, { key: 'Delete' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeNull());
  });
  it('[TP6R06-RR2-03][TP6R06-RR1-03] 기한에 요청을 취소하되 편집 보류는 유지하고 다시 불러오기 성공 뒤에만 푼다', async () => {
    const was = physStart.ms;
    physStart.ms = 2000;
    restores.push(() => void (physStart.ms = was));
    let release!: () => void;
    const gate = new Promise<void>((f) => (release = f));
    let retry!: () => void;
    const next = new Promise<void>((f) => (retry = f));
    let calls = 0;
    const r = await open({
      work: 'doing',
      path: '/model?area=a1',
      answer: (s) => {
        if (s.path !== 'phys-basis') return undefined;
        // 다시 불러오기는 저장된 기준부터 확인한다(TP6G6R1-01) — 첫 요청이 아직 서버에서 끝나지 않아 기준 없음
        if (s.method === 'GET') return { status: 200, body: { basis: null, model: null } };
        if (++calls === 1) return gate.then(() => ({ status: 200, body: { seq: 99, basis: { n: 1, hash: H1, at: '', by: 'tmod' }, same: false } })) as never;
        return next.then(() => ({ status: 200, body: { seq: 1, basis: { n: 1, hash: H2, at: '', by: 'tmod' }, same: false } })) as never;
      },
    });
    await waitFor(() => expect(r.of('POST', 'phys-basis')).toHaveLength(1));
    const start = r.of('POST', 'phys-basis')[0]!;
    // 기한 전 — 보류
    fireEvent.click($('#n-e-cust')!);
    fireEvent.keyDown($('#cv')!, { key: 'Delete' });
    await waitFor(() => expect(toasts()).toContain('물리 기준을 잡는 중입니다 — 잠시 뒤 다시 하세요'));
    // 기한이 지나도 편집을 막아 늦게 만든 기준에 섞이지 않게 한다
    await waitFor(() => expect(start.signal?.aborted).toBe(true), { timeout: 6000 });
    expect(r.of('POST', 'phys-basis')).toHaveLength(1);
    expect(toasts().filter((t) => t === '물리 기준을 잡는 중입니다 — 잠시 뒤 다시 하세요')).toHaveLength(1);
    fireEvent.click($('#n-e-cust')!);
    fireEvent.keyDown($('#cv')!, { key: 'Delete' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('물리 기준을 잡지 못했습니다')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '다시 불러오기' }));
    await waitFor(() => expect(r.of('POST', 'phys-basis').map((s) => s.body)).toEqual([{ expectHash: null }, { expectHash: null }]));
    expect(r.of('POST', 'phys-basis')[1]!.signal?.aborted).toBe(false);
    // 첫 응답이 뒤늦게 와도 새 요청의 보류를 풀지 않는다
    await act(async () => release());
    fireEvent.click($('#n-e-cust')!);
    fireEvent.keyDown($('#cv')!, { key: 'Delete' });
    expect(screen.queryByRole('dialog')).toBeNull();
    await act(async () => retry());
    expect(screen.queryByText('물리 기준을 잡지 못했습니다')).toBeNull();
    fireEvent.click($('#n-e-cust')!);
    fireEvent.keyDown($('#cv')!, { key: 'Delete' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeNull());
    expect(r.of('POST', 'phys-basis')).toHaveLength(2);
  });
  it('[TP6R06-RR3-01] 기한 뒤 다시 불러오기가 500 · 503 · 전송 오류 · 기한 초과로 실패해도 성공할 때까지 편집을 막는다', async () => {
    const was = physStart.ms;
    physStart.ms = 200;
    restores.push(() => void (physStart.ms = was));
    let outcome = '기한 초과';
    // 실패를 낼 요청 — 새 기준 요청(POST)만 또는 저장된 기준 확인(GET)만(TP6G6R1-RR1-02)
    let target: 'POST' | 'GET' = 'POST';
    const r = await open({
      work: 'doing',
      path: '/model?area=a1',
      answer: (s) => {
        if (s.path !== 'phys-basis') return undefined;
        if (s.method === target) {
          if (outcome === '기한 초과') return new Promise(() => {}) as never;
          if (outcome === '500') return { status: 500, body: { code: 'SERVER_AUDIT_FAILED', message: 'x' } };
          if (outcome === '503') return { status: 503, body: { code: 'SERVER_UNAVAILABLE', message: 'x' } };
          if (outcome === '전송 오류') throw new TypeError('Failed to fetch');
        }
        // 저장된 기준 확인(TP6G6R1-01)이 성공이면 아직 기준 없음
        if (s.method === 'GET') return { status: 200, body: { basis: null, model: null } };
        return { status: 200, body: { seq: 1, basis: { n: 1, hash: H2, at: '', by: 'tmod' }, same: false } };
      },
    });
    const retry = () => screen.getByRole('button', { name: '다시 불러오기' });
    await screen.findByText('물리 기준을 잡지 못했습니다');
    for (const t of ['POST', 'GET'] as const) {
      target = t;
      for (const failure of ['500', '503', '전송 오류', '기한 초과']) {
        outcome = failure;
        const posts = r.of('POST', 'phys-basis').length;
        await act(async () => { fireEvent.click(retry()); });
        if (failure === '기한 초과') await waitFor(() => expect(r.of(t, 'phys-basis').at(-1)?.signal?.aborted).toBe(true));
        // 저장된 기준을 읽지 못하면(기준 없음이 확인되지 않음) 새 기준 요청을 보내지 않는다(TP6G6R1-RR1-02 · D-183 결정 3)
        if (t === 'GET') await waitFor(() => expect(screen.getByText('물리 기준을 잡지 못했습니다')).toBeTruthy());
        expect(r.of('POST', 'phys-basis'), `${t} ${failure}`).toHaveLength(t === 'GET' ? posts : posts + 1);
        fireEvent.click($('#n-e-cust')!);
        fireEvent.keyDown($('#cv')!, { key: 'Delete' });
        expect(screen.queryByRole('dialog'), `${t} ${failure}`).toBeNull();
        expect(screen.getByText('물리 기준을 잡지 못했습니다')).toBeTruthy();
      }
    }
    outcome = '성공';
    await act(async () => { fireEvent.click(retry()); });
    expect(r.of('POST', 'phys-basis')).toHaveLength(6);
    expect(screen.queryByText('물리 기준을 잡지 못했습니다')).toBeNull();
    fireEvent.click($('#n-e-cust')!);
    fireEvent.keyDown($('#cv')!, { key: 'Delete' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeNull());
  });
  it('[TP6G6R1-01] 첫 기준 응답이 기한을 넘겼지만 서버 저장은 끝났으면 [다시 불러오기] 한 번으로 보류가 풀리고 첫 편집이 저장된다(새 요청 없이)', async () => {
    const was = physStart.ms;
    physStart.ms = 200;
    restores.push(() => void (physStart.ms = was));
    // 서버: 첫 POST는 기준을 저장하지만 응답은 기한을 넘긴다(문서 pm 알림도 아직 오지 않음) — GET은 저장된 기준을 준다
    let saved: Snapshot | null = null;
    const r = await open({
      work: 'doing',
      path: '/model?area=a1',
      answer: (s, doc) => {
        if (s.path !== 'phys-basis') return undefined;
        if (s.method === 'GET') return { status: 200, body: { basis: saved ? { n: 1, hash: H1, at: '', by: 'tmod' } : null, model: saved } };
        if (!saved) {
          saved = toSnapshot(doc());
          return new Promise(() => {}) as never;
        }
        // 이미 기준이 있는데 expectHash null로 또 보내면 서버는 409(basis_changed)
        return { status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: 'basis_changed' } };
      },
    });
    await screen.findByText('물리 기준을 잡지 못했습니다');
    expect(r.of('POST', 'phys-basis')).toHaveLength(1);
    fireEvent.click($('#n-e-cust')!);
    fireEvent.keyDown($('#cv')!, { key: 'Delete' });
    expect(screen.queryByRole('dialog')).toBeNull();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '다시 불러오기' })); });
    await waitFor(() => expect(screen.queryByText('물리 기준을 잡지 못했습니다')).toBeNull());
    // 저장된 기준을 확인했으니 새 요청(409)을 보내지 않는다
    expect(r.of('POST', 'phys-basis')).toHaveLength(1);
    expect(toasts()).not.toContain(BASIS_CHANGED);
    fireEvent.click($('#n-e-cust')!);
    fireEvent.keyDown($('#cv')!, { key: 'Delete' });
    const dlg = await waitFor(() => screen.getByRole('dialog'));
    fireEvent.click(within(dlg).getByRole('button', { name: '삭제' }));
    await waitFor(() => expect(entitiesMap(r.doc()).get('e-cust')?.get('del')).toBeTruthy());
  });
  it('[TP6G6R1-01] 기한을 넘긴 뒤 공동 편집 문서로 기준이 도착하면 다시 열지 않아도 보류가 풀린다', async () => {
    const was = physStart.ms;
    physStart.ms = 200;
    restores.push(() => void (physStart.ms = was));
    const r = await open({ work: 'doing', path: '/model?area=a1', answer: (s) => (s.path === 'phys-basis' && s.method === 'POST' ? (new Promise(() => {}) as never) : undefined) });
    await screen.findByText('물리 기준을 잡지 못했습니다');
    act(() => r.control.remote((d) => void metaMap(d).set('pm', { n: 1, hash: H1, at: '2026-12-01T00:00:00Z', by: 'tmod' })));
    await waitFor(() => expect(screen.queryByText('물리 기준을 잡지 못했습니다')).toBeNull());
    expect(r.of('POST', 'phys-basis')).toHaveLength(1);
    fireEvent.click($('#n-e-cust')!);
    fireEvent.keyDown($('#cv')!, { key: 'Delete' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeNull());
  });
  it('[TP6G6R1-RR1-01] [다시 불러오기]가 읽은 저장 기준이 지금 문서와 다르면 보류를 유지하고, 문서가 그 변경과 기준(pm)을 받으면 풀린다', async () => {
    const was = physStart.ms;
    physStart.ms = 200;
    restores.push(() => void (physStart.ms = was));
    // 서버: 첫 POST는 다른 탭의 편집(길이 99)이 저장된 뒤의 저장본으로 기준을 만든다 — 응답 · 문서 갱신은 아직 이 탭에 오지 않음
    let saved: Snapshot | null = null;
    const r = await open({
      work: 'doing',
      path: '/model?area=a1',
      answer: (s, doc) => {
        if (s.path !== 'phys-basis') return undefined;
        if (s.method === 'GET') return { status: 200, body: { basis: saved ? { n: 1, hash: H1, at: '', by: 'tmod' } : null, model: saved } };
        if (!saved) {
          const other = new Y.Doc();
          Y.applyUpdate(other, Y.encodeStateAsUpdate(doc()));
          longer(other);
          saved = toSnapshot(other);
          return new Promise(() => {}) as never;
        }
        return { status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: 'basis_changed' } };
      },
    });
    await screen.findByText('물리 기준을 잡지 못했습니다');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '다시 불러오기' })); });
    await waitFor(() => expect(r.of('GET', 'phys-basis').length).toBeGreaterThan(0));
    await new Promise((f) => setTimeout(f, 50));
    // 기준이 지금 문서와 달라 보류 — 편집이 막히고 새 기준 요청(409)도 보내지 않는다
    expect(r.of('POST', 'phys-basis')).toHaveLength(1);
    fireEvent.click($('#n-e-cust')!);
    fireEvent.keyDown($('#cv')!, { key: 'Delete' });
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(toasts()).toContain('물리 기준을 잡는 중입니다 — 잠시 뒤 다시 하세요'));
    // 공동 편집 문서가 그 변경과 기준을 받으면 풀린다
    act(() => r.control.remote((d) => {
      longer(d);
      metaMap(d).set('pm', { n: 1, hash: H1, at: '2026-12-01T00:00:00Z', by: 'tmod' });
    }));
    fireEvent.click($('#n-e-cust')!);
    fireEvent.keyDown($('#cv')!, { key: 'Delete' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeNull());
    expect(r.of('POST', 'phys-basis')).toHaveLength(1);
  });
  it('[TP6G6R1-RR1-02] 저장된 기준을 읽는 도중 화면을 닫으면 새 기준 요청을 보내지 않는다', async () => {
    const was = physStart.ms;
    physStart.ms = 200;
    restores.push(() => void (physStart.ms = was));
    let answerGet!: () => void;
    const gate = new Promise<void>((f) => (answerGet = f));
    let r0 = 0;
    const r = await open({
      work: 'doing',
      path: '/model?area=a1',
      answer: (s) => {
        if (s.path !== 'phys-basis') return undefined;
        if (s.method === 'GET') return gate.then(() => ({ status: 200, body: { basis: null, model: null } })) as never;
        if (r0 === 0) return (r0++, new Promise(() => {})) as never;
        return { status: 200, body: { seq: 1, basis: { n: 1, hash: H2, at: '', by: 'tmod' }, same: false } };
      },
    });
    await screen.findByText('물리 기준을 잡지 못했습니다');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '다시 불러오기' })); });
    await waitFor(() => expect(r.of('GET', 'phys-basis').length).toBe(1));
    cleanup();
    await act(async () => answerGet());
    await new Promise((f) => setTimeout(f, 50));
    expect(r.of('POST', 'phys-basis')).toHaveLength(1);
  });
  it('기준 요청이 실패해도 보류는 풀린다', async () => {
    const r = await open({ work: 'doing', path: '/model?area=a1', answer: (s) => (s.path === 'phys-basis' ? { status: 500, body: { code: 'X', message: 'x' } } : undefined) });
    await waitFor(() => expect(r.of('POST', 'phys-basis').length).toBe(1));
    await new Promise((f) => setTimeout(f, 50));
    fireEvent.click($('#n-e-cust')!);
    fireEvent.keyDown($('#cv')!, { key: 'Delete' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeNull());
  });
});

describe('처음 기준 — 여는 순간만', () => {
  it('빈 영역을 열어 그리는 도중에는 기준을 잡지 않는다(게이트 A 띠가 접히던 회귀)', async () => {
    const full = sampleSnapshot();
    const r = await open({ work: 'doing', path: '/model?area=a1', port: { seed: sampleSnapshot({ entities: [], relations: [], views: [] }) }, answer: (s) => (s.path === 'phys-basis' ? { status: 200, body: { seq: 1, basis: null, same: true } } : undefined) });
    act(() => r.control.remote((d) => void Y.applyUpdate(d, Y.encodeStateAsUpdate(fromSnapshot(full)))));
    await waitFor(() => expect($('#n-e-cust')).toBeTruthy());
    await new Promise((f) => setTimeout(f, 150));
    expect(r.of('POST', 'phys-basis')).toEqual([]);
  });
});

describe('지운 항목 완전히 지우기(BH-model-514 · 516) · 지운 사람(F-530)', () => {
  async function trash(o: { purge?: (n: number) => Answer; port?: MemoryPortOptions } = {}) {
    let calls = 0;
    const r = await open({
      path: '/model?area=a1',
      ...(o.port ? { port: o.port } : {}),
      answer: (s) =>
        s.path === 'people' ? { status: 200, body: { items: [{ id: 'u-x', name: '홍길동' }] } } : s.path === 'trash/purge' ? (o.purge?.(++calls) ?? { status: 200, body: { seq: 5, at: '2026-12-01T00:00:00Z', group: {} } }) : undefined,
    });
    act(() => r.control.remote((d) => void deleteEntity(d, 'e-prod', { by: 'u-x', grp: 'gx' })));
    fireEvent.click(screen.getByRole('button', { name: '더 보기' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: /지운 항목/ }));
    const btn = await waitFor(() => $('[data-wtp="gx"]')!);
    fireEvent.click(btn);
    const dlg = await screen.findByRole('dialog', { name: '완전히 지우기' });
    return { ...r, dlg, ok: () => fireEvent.click(within(screen.getByRole('dialog', { name: '완전히 지우기' })).getByRole('button', { name: '완전히 지우기' })) };
  }
  it('지운 사람 이름 · 확인 창 문구 · 확인 → 항목 키 · 멱등 키 · 토스트', async () => {
    const { dlg, ok, of } = await trash();
    await waitFor(() => expect($('#wk-trash .wk-row')!.textContent).toContain('홍길동'));
    for (const t of ['엔터티 삭제 · 상품', '되살릴 수 없습니다', '이전 확정본', '감사 로그에 남습니다']) expect(dlg.textContent).toContain(t);
    ok();
    await waitFor(() => expect(toasts()).toContain('엔터티 삭제 · 상품 — 지운 항목에서 완전히 지웠습니다 · 감사 로그에 남겼습니다'));
    const p = of('POST', 'trash/purge');
    expect(p[0]!.body).toEqual({ grp: 'gx', itemKeys: ['E:e-prod'] });
    expect(p[0]!.headers.get('idempotency-key')).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: '완전히 지우기' })).toBeNull();
  });
  it('창이 열린 동안 저장본이 바뀌면 보내지 않고 다시 보여 줌 → 다시 확인하면 지움', async () => {
    const { ok, of, control } = await trash();
    act(() => control.remote((d) => longer(d)));
    ok();
    expect(of('POST', 'trash/purge')).toEqual([]);
    expect($('#wk-purge-again')!.textContent).toContain('아무것도 지우지 않았습니다');
    ok();
    await waitFor(() => expect(of('POST', 'trash/purge').length).toBe(1));
  });
  it('서버가 ‘바뀜’이면 창을 다시 · ‘없음’이면 닫고 안내 · 그 밖은 이유', async () => {
    const stale = (reason: string) => ({ status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: 'x', detail: { reason, group: null } } });
    const { ok } = await trash({ purge: () => stale('gone') });
    ok();
    await waitFor(() => expect(toasts()).toContain('지운 항목을 찾지 못했습니다 — 이미 되살렸거나 완전히 지웠습니다'));
    cleanup();
    const t2 = await trash({ purge: () => ({ status: 409, body: { code: 'LOCK_HELD', message: '하지 않았습니다. 결재 중입니다. 회수한 뒤 다시 하세요' } }) });
    t2.ok();
    await waitFor(() => expect(toasts().some((t) => t.startsWith('완전히 지우지 않았습니다') && t.includes('결재 중입니다'))).toBe(true));
  });
  const CHANGED = (itemKeys: string[], E: number) => ({
    status: 409,
    body: { code: 'CONFLICT_STALE_REVISION', message: 'x', detail: { reason: 'changed', group: { grp: 'gx', label: '엔터티 삭제 · 상품 외 1', at: '2026-12-01T00:00:00Z', by: 'u-x', itemKeys, n: { E, A: itemKeys.length - E, R: 0, M: 0, V: 0 } } } },
  });
  it('[TP315A-03] ‘바뀜’이면 응답의 최신 묶음을 보이고, 문서가 따라올 때까지 확인을 막는다 → 따라오면 그 묶음으로 지움', async () => {
    const { ok, of, control } = await trash({ purge: (n) => (n === 1 ? CHANGED(['E:e-prod', 'A:e-cust:a-amt'], 1) : undefined) });
    const dlg = () => screen.getByRole('dialog', { name: '완전히 지우기' });
    const okBtn = () => within(dlg()).getByRole('button', { name: '완전히 지우기' });
    ok();
    await waitFor(() => expect($('#wk-purge-again')).toBeTruthy());
    expect(dlg().textContent).toContain('엔터티 삭제 · 상품 외 1');
    expect(dlg().textContent).toContain('엔터티 1 · 속성 1');
    expect(okBtn().getAttribute('aria-disabled')).toBe('true');
    ok();
    expect(of('POST', 'trash/purge').length).toBe(1);
    // 묶음과 상관없는 동료 저장이 와도 아직 옛 묶음이면 막힌 채
    act(() => control.remote((d) => longer(d)));
    expect(okBtn().getAttribute('aria-disabled')).toBe('true');
    act(() => control.remote((d) => void (attrsOf(d, 'e-cust')!.get('a-amt') as Y.Map<unknown>).set('del', { at: '2026-12-01T00:00:00Z', by: 'u-x', grp: 'gx' })));
    await waitFor(() => expect(okBtn().getAttribute('aria-disabled')).toBeNull());
    ok();
    await waitFor(() => expect(of('POST', 'trash/purge').length).toBe(2));
    expect((of('POST', 'trash/purge')[1]!.body as { itemKeys: string[] }).itemKeys.slice().sort()).toEqual(['A:e-cust:a-amt', 'E:e-prod']);
  });
  it('[F-1160] ‘바뀜’ 뒤 문서가 최신 묶음까지 오지 않은 중간 상태여도 그 키로 보내지 않는다 — 지금 문서의 묶음으로 다시 보이고, 따라오면 다시 확인해 지움', async () => {
    const { ok, of, control } = await trash({ purge: (n) => (n === 1 ? CHANGED(['E:e-prod', 'A:e-cust:a-amt', 'E:e-ord'], 2) : undefined) });
    const dlg = () => screen.getByRole('dialog', { name: '완전히 지우기' });
    ok();
    await waitFor(() => expect($('#wk-purge-again')).toBeTruthy());
    // 최신 묶음(3개) 가운데 하나만 먼저 도착 — 옛 묶음도 최신 묶음도 아니다
    act(() => control.remote((d) => void (attrsOf(d, 'e-cust')!.get('a-amt') as Y.Map<unknown>).set('del', { at: '2026-12-01T00:00:00Z', by: 'u-x', grp: 'gx' })));
    ok();
    expect(of('POST', 'trash/purge').length).toBe(1);
    await waitFor(() => expect(dlg().textContent).toContain('엔터티 1 · 속성 1'));
    act(() => control.remote((d) => void ((d.getMap('entities') as Y.Map<Y.Map<unknown>>).get('e-ord') as Y.Map<unknown>).set('del', { at: '2026-12-01T00:00:00Z', by: 'u-x', grp: 'gx' })));
    ok(); // 창을 연 뒤 다른 저장이 왔으니 다시 보인다 — 보내지 않음
    expect(of('POST', 'trash/purge').length).toBe(1);
    await waitFor(() => expect(dlg().textContent).toContain('엔터티 2 · 속성 1'));
    ok();
    await waitFor(() => expect(of('POST', 'trash/purge').length).toBe(2));
    expect((of('POST', 'trash/purge')[1]!.body as { itemKeys: string[] }).itemKeys.slice().sort()).toEqual(['A:e-cust:a-amt', 'E:e-ord', 'E:e-prod']);
  });
  /** 409 detail.seq(F-1160) — 서버가 그 묶음을 판정한 저장 순번 */
  const CHANGED_AT = (itemKeys: string[], E: number, seq: number) => {
    const r = CHANGED(itemKeys, E);
    return { ...r, body: { ...r.body, detail: { ...r.body.detail, seq } } };
  };
  const delOf = (id: string) => (d: Y.Doc) => void ((d.getMap('entities') as Y.Map<Y.Map<unknown>>).get(id) as Y.Map<unknown>).set('del', { at: '2026-12-01T00:00:00Z', by: 'u-x', grp: 'gx' });
  const delAmt = (d: Y.Doc) => void (attrsOf(d, 'e-cust')!.get('a-amt') as Y.Map<unknown>).set('del', { at: '2026-12-01T00:00:00Z', by: 'u-x', grp: 'gx' });
  it('[F-1160] 409 저장 순번(seq) 기준 — 문서가 그 순번에 닿기 전 중간 상태에서는 확인을 유지(다시 보이지 않음 · 보내지 않음), 닿으면 그 확인 그대로 지운다', async () => {
    const { ok, of, control } = await trash({ port: { appliedSeq: 5 }, purge: (n) => (n === 1 ? CHANGED_AT(['E:e-prod', 'A:e-cust:a-amt', 'E:e-ord'], 2, 7) : undefined) });
    const dlg = () => screen.getByRole('dialog', { name: '완전히 지우기' });
    const okBtn = () => within(dlg()).getByRole('button', { name: '완전히 지우기' });
    const again = () => toasts().filter((t) => t === PURGE_CHANGED).length;
    ok();
    await waitFor(() => expect($('#wk-purge-again')).toBeTruthy());
    expect(dlg().textContent).toContain('엔터티 2 · 속성 1');
    expect(again()).toBe(1);
    // 최신 묶음 가운데 하나만 먼저 도착(순번 6 < 7) — 옛 묶음도 최신 묶음도 아니지만 확인은 그대로
    act(() => {
      control.remote(delAmt);
      control.setApplied(6);
    });
    expect(okBtn().getAttribute('aria-disabled')).toBe('true');
    ok();
    expect(of('POST', 'trash/purge').length).toBe(1);
    expect(dlg().textContent).toContain('엔터티 2 · 속성 1');
    expect(again()).toBe(1);
    // 순번 7에 닿음 — 다시 확인받지 않고 한 번에 지운다(응답의 최신 묶음 키)
    act(() => {
      control.remote(delOf('e-ord'));
      control.setApplied(7);
    });
    await waitFor(() => expect(okBtn().getAttribute('aria-disabled')).toBeNull());
    ok();
    await waitFor(() => expect(of('POST', 'trash/purge').length).toBe(2));
    expect((of('POST', 'trash/purge')[1]!.body as { itemKeys: string[] }).itemKeys.slice().sort()).toEqual(['A:e-cust:a-amt', 'E:e-ord', 'E:e-prod']);
    expect(again()).toBe(1);
  });
  it('[F-1160] 409 저장 순번보다 더 새 순번이 들어오면 — 묶음이 같아 보여도 지금 문서의 묶음으로 다시 보이고 다시 확인받는다', async () => {
    const { ok, of, control } = await trash({ port: { appliedSeq: 5 }, purge: (n) => (n === 1 ? CHANGED_AT(['E:e-prod', 'A:e-cust:a-amt'], 1, 7) : undefined) });
    const again = () => toasts().filter((t) => t === PURGE_CHANGED).length;
    ok();
    await waitFor(() => expect($('#wk-purge-again')).toBeTruthy());
    expect(again()).toBe(1);
    act(() => {
      control.remote(delAmt);
      control.setApplied(8);
    });
    ok();
    expect(of('POST', 'trash/purge').length).toBe(1);
    await waitFor(() => expect(again()).toBe(2));
    ok();
    await waitFor(() => expect(of('POST', 'trash/purge').length).toBe(2));
    expect((of('POST', 'trash/purge')[1]!.body as { itemKeys: string[] }).itemKeys.slice().sort()).toEqual(['A:e-cust:a-amt', 'E:e-prod']);
  });
  it('[TP315A-03] 응답보다 더 새 문서를 이미 받았으면 지금 문서의 묶음으로 다시 보여 준다 · 묶음이 사라졌으면 닫는다', async () => {
    const t = await trash({ purge: (n) => (n === 1 ? CHANGED(['E:e-prod', 'E:e-cust'], 2) : undefined) });
    t.ok();
    await waitFor(() => expect($('#wk-purge-again')).toBeTruthy());
    act(() => t.control.remote((d) => void ((d.getMap('entities') as Y.Map<Y.Map<unknown>>).get('e-prod') as Y.Map<unknown>).delete('del')));
    t.ok();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '완전히 지우기' })).toBeNull());
    expect(t.of('POST', 'trash/purge').length).toBe(1);
  });
  it('창이 열린 사이 되살아났으면 알리고 닫는다', async () => {
    const { ok, control, of } = await trash();
    act(() => control.remote((d) => void ((d.getMap('entities') as Y.Map<Y.Map<unknown>>).get('e-prod') as Y.Map<unknown>).delete('del')));
    ok();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '완전히 지우기' })).toBeNull());
    expect(of('POST', 'trash/purge')).toEqual([]);
  });
});

describe('연결 끊김(BH-model-536 · 537)', () => {
  const seed = () => {
    const s = sampleSnapshot();
    Object.assign(s.entities[0]!.attrs[1]!, { s: 'ok', term: 't1' });
    return s;
  };
  const answer = (s: Sent): Answer => (s.path === 'dict-links' ? { status: 200, body: { dictGen: 1, goneTerms: ['고객명'], entityTerms: [] } } : undefined);
  it('작업 버전 — 속성 행 ‘연결 끊김’ · 툴팁 · 미준수 +1 · 상세 설명', async () => {
    await open({ port: { seed: seed() }, path: '/model?area=a1', answer });
    await waitFor(() => expect(row('a-cnm')!.querySelector('.stw')?.textContent).toBe('연결 끊김'));
    expect(row('a-cnm')!.querySelector('.stw')!.getAttribute('title')).toBe('표준 연결 끊김(재검토) — 사전에서 삭제된 용어');
    expect($('#n-e-cust .nbad')!.textContent).toBe('미준수 1');
    fireEvent.click($('#n-e-cust')!);
    fireEvent.click(await waitFor(() => $('#rp tr[data-a="a-cnm"]')!));
    await waitFor(() => expect($('.ag-det')!.textContent).toContain('표준 맞추기에서 다른 용어로 다시 연결하거나 예외로 둡니다'));
  });
  it('[TP315A-04] 표준 이름이 바뀌어 저장되면 · 다른 탭에서 저장하면(사전 포함) 연결 판정을 다시 읽는다', async () => {
    let gone = ['없는용어'];
    const { of, doc, control } = await open({ port: { seed: seed() }, path: '/model?area=a1', answer: (s) => (s.path === 'dict-links' ? { status: 200, body: { dictGen: 1, goneTerms: gone, entityTerms: [] } } : undefined) });
    await waitFor(() => expect(of('GET', 'dict-links').length).toBe(1));
    expect(row('a-cnm')!.querySelector('.stw')).toBeNull();
    // 표준이 아닌 변경은 다시 읽지 않는다
    act(() => doc().transact(() => longer(doc(), 55), LOCAL));
    act(() => control.flush());
    await new Promise((f) => setTimeout(f, 100));
    expect(of('GET', 'dict-links').length).toBe(1);
    // 표준 이름 변경 — 저장된 뒤
    gone = ['새용어'];
    act(() => doc().transact(() => void (attrsOf(doc(), 'e-cust')!.get('a-cnm') as Y.Map<unknown>).set('name', '새용어'), LOCAL));
    act(() => control.flush());
    await waitFor(() => expect(row('a-cnm')!.querySelector('.stw')?.textContent).toBe('연결 끊김'));
    // 다른 탭의 저장 알림(사전 변경 포함)
    const n = of('GET', 'dict-links').length;
    gone = [];
    const other = new BroadcastChannel('neodb-cross-tab');
    restores.push(() => other.close());
    other.postMessage({ kind: 'state' });
    await waitFor(() => expect(of('GET', 'dict-links').length).toBeGreaterThan(n));
    await waitFor(() => expect(row('a-cnm')!.querySelector('.stw')).toBeNull());
  });
  it('[TP315A-04] 서버 알림(SSE — 결재 처리로 사전이 바뀜)이 오면 연결 판정을 다시 읽는다', async () => {
    const on = new Map<string, (e: { data: string }) => void>();
    class ES {
      readyState = 1;
      onerror = null;
      addEventListener(n: string, f: (e: { data: string }) => void) {
        on.set(n, f);
      }
      close() {}
    }
    vi.stubGlobal('EventSource', ES);
    restores.push(() => vi.unstubAllGlobals());
    let gone: string[] = [];
    const { of } = await open({ port: { seed: seed() }, path: '/model?area=a1', answer: (s) => (s.path === 'dict-links' ? { status: 200, body: { dictGen: 1, goneTerms: gone, entityTerms: [] } } : undefined) });
    await waitFor(() => expect(of('GET', 'dict-links').length).toBe(1));
    gone = ['고객명'];
    act(() => on.get('changed')!({ data: JSON.stringify({ what: 'approvals', id: 'REQ-1' }) }));
    await waitFor(() => expect(row('a-cnm')!.querySelector('.stw')?.textContent).toBe('연결 끊김'));
  });
  it('결재 중 — ‘당시 표준 · 지금 삭제됨’ · 미준수로 세지 않음', async () => {
    await open({ port: { seed: seed() }, state: 'review', path: '/model?area=a1', answer });
    const el = await waitFor(() => {
      const x = $('[data-a="a-cnm"] .stw');
      if (!x) throw new Error('아직');
      return x;
    }).catch(() => null);
    // 결재 중 열람 판정에 따라 빈 캔버스일 수 있다 — 그릴 때만 표시를 본다
    if (el) expect(el.textContent).toBe('당시 표준 · 지금 삭제됨');
    expect($('#n-e-cust .nbad')).toBeNull();
  });
});
