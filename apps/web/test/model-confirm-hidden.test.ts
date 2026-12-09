// @vitest-environment jsdom
// T-P2-604f 수정 1(TP2604f-01 · 02 · 03 · 05) — 실제 포트(hocusPort + 가짜 collab 서버)의 닫기 사유 review-hidden → 화면.
// 열람 거부는 일반 잠금과 다른 사건: 받는 즉시 제출본을 화면 · 메모리(세션) · 캐시 · 복구 저장소에서 걷어 내고, 확정본이 확인될 때까지 빈 캔버스.
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, waitFor } from '@testing-library/react';
import * as Y from 'yjs';
import { fromSnapshot, type MemoSnap, type Snapshot } from '@neodb/model-doc';
import type { Responder } from './render';
import { renderApp } from './render';
import { area, fakeCatalog, sys } from './catalogServer';
import { meOf } from './fixtures';
import { installFlowFakes, sampleSnapshot } from './modelFixtures';
import { AREA, AREA2, body, fakeVersions, meta, modelDoc, sentOf, snapshot, ver, type FakeVersions } from './modelVersionsServer';
import { installCollabPort } from '../src/pages/model/collabPort';
import { hocusPort, type LinkFactory } from '../src/pages/model/collab/hocusPort';
import { createRecoverStore, installRecoverStore, memoryKv, recoveryKey, RECOVER_BLOCK_PREFIX, type RecoverStore } from '../src/pages/model/recover/store';
import { releaseIfServerEdit } from '../src/pages/model-confirm/hiddenGate';
import type { ModelVersionList } from '../src/pages/model-confirm/modelVersionsPort';
import { FakeServer } from './collabFake';

beforeAll(() => installFlowFakes());
let restores: Array<() => void> = [];
afterEach(() => {
  cleanup();
  restores.forEach((r) => r());
  restores = [];
});

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const memoTexts = () => [...document.querySelectorAll<HTMLTextAreaElement>('.memo textarea')].map((t) => t.value);
const memo = (id: string, text: string): MemoSnap => ({ id, text, view: null, x: 600, y: 300, imp: null });
const ERP = sys({ code: 'ERP', name: '통합ERP' });
const A1 = area({ id: AREA, name: '인사관리', systemCode: 'ERP', version: { ver: 3, state: 'edit', baseVer: 2, rev: 1, work: null } });
const DOC2 = 'AP-2026-0012';
const DOC3 = 'AP-2026-0031';
const SUB = 'S06-제출본-메모';
const V2 = 'v2-확정본-메모';
/** 제출본(공동 편집 서버 내용 · v3 제출 사본) — 고객 + 제출본 메모 */
const subSnap = (): Snapshot => ({ ...sampleSnapshot({ meta: { systemCode: 'ERP', area: AREA, ver: 3 } }), memos: [memo('m-sub', SUB)] });

function deferred() {
  let open!: () => void;
  const promise = new Promise<void>((r) => (open = r));
  return { promise, open };
}

async function setup(who: string, o: { seedStore?: (st: RecoverStore) => Promise<void> } = {}) {
  let srv: FakeServer | null = null;
  const factory: LinkFactory = ({ name, feed }) => {
    srv ??= new FakeServer(name, (d) => Y.applyUpdate(d, Y.encodeStateAsUpdate(fromSnapshot(subSnap()))));
    return srv.makeLink(feed());
  };
  restores.push(installCollabPort(hocusPort({ link: factory, url: () => 'ws://x/collab' })));
  const kv = memoryKv();
  const store = createRecoverStore(kv, { loadId: 'T' });
  restores.push(installRecoverStore(store));
  await o.seedStore?.(store);
  // 이 사람은 처음엔 결재선(v3 제출 사본 · 결재 문서를 봄) — 그 뒤 결재선에서 빠져 열람 거부를 받는다
  const fv: FakeVersions = fakeVersions(meOf(who), {
    versions: [ver({ ver: 3, state: 'review', snapshot: meta({ ver: 3 }), docId: DOC3 }), ver({ ver: 2, state: 'confirmed', snapshot: meta({ ver: 2 }), docId: DOC2 })],
    latestConfirmed: 2,
    snapshots: [
      { snap: snapshot({ meta: meta({ ver: 3 }), kind: 'review', docId: DOC3, body: subSnap() as unknown as Record<string, unknown> }) },
      { snap: snapshot({ meta: meta({ ver: 2 }), kind: 'confirmed', docId: DOC2, body: { ...body(), memos: [memo('m-v2', V2)] } }) },
    ],
    docs: [{ doc: modelDoc({ id: DOC3, step: 'da', req: 'tmod2' }), visible: true }, { doc: modelDoc({ id: DOC2, step: 'done' }), visible: true }],
  });
  const cat = fakeCatalog(meOf(who), [ERP], [A1]);
  const holds: { list: ReturnType<typeof deferred> | null; listFail: boolean; snap3: ReturnType<typeof deferred> | null; snap3Calls: number; snap2Fail: boolean } = { list: null, listFail: false, snap3: null, snap3Calls: 0, snap2Fail: false };
  const responder: Responder = async (url, init) => {
    const p = new URL(url, 'http://x').pathname;
    if (p === `/api/v1/areas/${AREA}/versions` && holds.list) await holds.list.promise;
    if (p === `/api/v1/areas/${AREA}/versions` && holds.listFail) return { status: 503, body: { code: 'SERVER_UNAVAILABLE', message: '잠시 뒤 다시' } };
    if (p === `/api/v1/areas/${AREA}/versions/2/snapshot` && holds.snap2Fail) return { status: 503, body: { code: 'SERVER_UNAVAILABLE', message: '잠시 뒤 다시' } };
    if (p === `/api/v1/areas/${AREA}/versions/3/snapshot`) holds.snap3Calls += 1;
    if (p === `/api/v1/areas/${AREA}/versions/3/snapshot` && holds.snap3) await holds.snap3.promise;
    if (/^\/api\/v1\/areas\/[^/]+\/versions/.test(p) || p.startsWith('/api/v1/approvals')) return fv.responder(url, init);
    return cat.responder(url, init);
  };
  const view = renderApp(`/model?area=${AREA}`, responder);
  await waitFor(() => expect(srv?.last.connects).toBe(1));
  const s = () => srv!;
  act(() => s().accept());
  await waitFor(() => expect(memoTexts()).toEqual([SUB]));
  /** 서버가 이 연결을 결재 중 열람 범위 밖으로 닫는다 — 다음 목록은 이 사람에게 v3 사본 · 문서를 숨긴다 */
  const hide = () => {
    fv.versions[0] = ver({ ver: 3, state: 'review', snapshot: null, docId: null });
    fv.docs[0]!.visible = false;
    act(() => s().close(s().last, 'review-hidden'));
  };
  return { view, fv, store, kv, holds, srv: s, hide, qc: view.queryClient };
}

/** 이 영역의 그 종류 질의 중 데이터를 가진 것 */
const cached = (qc: ReturnType<typeof renderApp>['queryClient'], prefix: string) => qc.getQueryCache().findAll({ queryKey: [prefix, AREA] }).filter((q) => q.state.data != null);
const cacheText = (qc: ReturnType<typeof renderApp>['queryClient']) => JSON.stringify(qc.getQueryCache().getAll().map((q) => q.state.data ?? null));

describe('열람 거부(review-hidden) → 화면(T-P2-604f 수정 1)', () => {
  it('[BH-model-008][TP2604f-01][TP2604f-03] 받는 즉시 제출본을 DOM · 캐시에서 내리고 빈 캔버스 — 목록 재조회가 끝나면 마지막 확정본 v2만', async () => {
    const t = await setup('tda');
    await waitFor(() => expect(cached(t.qc, 'model-review-doc').length).toBeGreaterThan(0));
    await waitFor(() => expect(cacheText(t.qc)).toContain(SUB));
    t.holds.list = deferred();
    t.hide();
    // 재조회 중: 제출본 DOM 없음 · 빈 캔버스 · 공동 편집 연결 다시 붙지 않음 · 사본(제출본 본문) · 결재 상세 캐시 없음
    await waitFor(() => expect(memoTexts()).toEqual([]));
    expect(document.body.innerHTML).not.toContain(SUB);
    expect($('#n-e-cust')).toBeNull();
    expect(cached(t.qc, 'model-review-doc')).toHaveLength(0);
    expect(cacheText(t.qc)).not.toContain(SUB);
    await new Promise((r) => setTimeout(r, 50));
    expect(t.srv().last.connects).toBe(1);
    expect(memoTexts()).toEqual([]);
    // 목록이 오면 마지막 확정본(v2) 조회 전용
    act(() => t.holds.list!.open());
    await waitFor(() => expect($('#ver')!.textContent).toBe('v2 확정본'));
    await waitFor(() => expect(memoTexts()).toEqual([V2]));
    expect(document.body.innerHTML).not.toContain(SUB);
    expect(cacheText(t.qc)).not.toContain(SUB);
  });

  it('[TP2604f-03] 거부 때 진행 중이던 제출본 사본 응답이 늦게 와도 캐시를 다시 채우지 않는다', async () => {
    const t = await setup('tda');
    // 목록을 다시 읽게 해(잠금 전환과 같은 길) v3 제출 사본 조회를 진행 중으로 만든다
    t.holds.snap3 = deferred();
    const first = t.holds.snap3Calls;
    await act(async () => {
      await t.qc.invalidateQueries({ queryKey: ['model-versions', AREA] });
    });
    await waitFor(() => expect(t.holds.snap3Calls).toBeGreaterThan(first));
    const before = t.holds.snap3Calls;
    t.hide();
    await waitFor(() => expect($('#ver')!.textContent).toBe('v2 확정본'));
    act(() => t.holds.snap3!.open());
    await new Promise((r) => setTimeout(r, 50));
    expect(cacheText(t.qc)).not.toContain(SUB);
    expect(document.body.innerHTML).not.toContain(SUB);
    // 거부 뒤에는 v3 제출 사본을 다시 묻지 않는다
    expect(t.holds.snap3Calls).toBe(before);
  });

  it('[TP2604f-01] 일반 잠금(state: review)이 먼저 와도 review-hidden은 따로 처리 — 재조회 실패면 빈 캔버스 유지 · 다시 시도해 확정본', async () => {
    const t = await setup('tda');
    act(() => t.srv().setState('review'));
    await waitFor(() => expect($('#ver')!.textContent).not.toBe(''));
    t.holds.listFail = true;
    t.hide();
    await waitFor(() => expect(memoTexts()).toEqual([]));
    const n = sentOf(t.fv, 'GET', `/api/v1/areas/${AREA}/versions`).length;
    await new Promise((r) => setTimeout(r, 100));
    expect(memoTexts()).toEqual([]);
    expect(document.body.innerHTML).not.toContain(SUB);
    t.holds.listFail = false;
    await waitFor(() => expect(memoTexts()).toEqual([V2]), { timeout: 6000 });
    expect(sentOf(t.fv, 'GET', `/api/v1/areas/${AREA}/versions`).length).toBeGreaterThanOrEqual(n);
  }, 10_000);

  it('[TP2604f-01][BH-model-008] 목록은 왔는데 확정본 사본 조회가 일시 오류(503)면 ‘열람 제한’으로 굳히지 않고 빈 캔버스 · 다시 시도해 확정본', async () => {
    const t = await setup('tda');
    t.holds.snap2Fail = true;
    t.hide();
    await waitFor(() => expect(memoTexts()).toEqual([]));
    await new Promise((r) => setTimeout(r, 200));
    expect(memoTexts()).toEqual([]);
    expect($('#ver')?.textContent ?? '').not.toBe('열람 제한');
    expect(document.body.innerHTML).not.toContain(SUB);
    t.holds.snap2Fail = false;
    await waitFor(() => expect($('#ver')!.textContent).toBe('v2 확정본'), { timeout: 6000 });
    await waitFor(() => expect(memoTexts()).toEqual([V2]));
  }, 10_000);

  it('[TP2604f-02][TP2604f-R1-01][D-066] 거부 즉시 이 영역 · 버전 복구 사본 읽기 · 띠를 막고(저장 실패로 보지 않음 · 새 보관 없음) 사본은 남김 — 반려로 편집 가능해지면 다시 읽힘', async () => {
    const base = subSnap();
    const copy = { ...base, memos: [...base.memos, memo('m-old', '예전 보관')] };
    const k3 = recoveryKey('tmod', AREA, 3, 'OLD1');
    const t = await setup('tmod', {
      seedStore: async (st) => {
        await st.save({ user: 'tmod', area: AREA, areaName: '인사관리', ver: 3, why: '연결 끊김', base, copy, update: new Uint8Array([1]), key: k3 });
        await st.save({ user: 'tmod', area: AREA2, areaName: '급여', ver: 3, why: '연결 끊김', base, copy, update: new Uint8Array([1]), key: recoveryKey('tmod', AREA2, 3, 'OLD2') });
      },
    });
    // 거부 전: 복구 띠가 예전 사본을 보여 줌
    await waitFor(() => expect($('#rec-cmp')).not.toBeNull());
    // 서버가 확인하지 않는 편집 하나
    act(() => (t.srv().deferAcks = true));
    fireEvent.click($('#n-e-cust')!);
    fireEvent.keyDown($('#cv')!, { key: 'ArrowDown', shiftKey: true });
    t.hide();
    // 같은 동기 구간에서 막힘 — 저장소 읽기(get · list)가 이 영역 · v3 사본을 주지 않음. 다른 영역 사본은 그대로
    expect(await t.store.list('tmod', AREA)).toEqual([]);
    expect(await t.store.get('tmod', k3)).toBeNull();
    expect(await t.store.list('tmod', AREA2)).toHaveLength(1);
    await waitFor(() => expect($('#rec-cmp')).toBeNull());
    expect(document.body.innerHTML).not.toContain('예전 보관');
    // 사본은 지우지 않음(Q-S2) · 다른 탭(같은 저장소의 새 저장소 객체)도 표식으로 같은 판정
    expect(t.kv.data.has(k3)).toBe(true);
    const other = createRecoverStore(t.kv, { loadId: 'TAB2' });
    expect(await other.list('tmod', AREA)).toEqual([]);
    // 저장 실패 표시를 띄우지 않고, 시간이 지나도 이 세션은 새로 보관하지 않음
    expect($('#savest')?.textContent ?? '').not.toContain('저장 안 됨');
    await new Promise((r) => setTimeout(r, 1300));
    expect([...t.kv.data.keys()].filter((k) => k.startsWith(`dbm-recover:tmod:${AREA}:v3:`))).toEqual([k3]);
    expect(document.body.innerHTML).not.toContain(SUB);
    // 반려 — v3이 다시 편집 가능(edit)이 되면 막힘이 풀려 다시 읽힘(다른 탭 판정 포함)
    t.fv.versions[0] = ver({ ver: 3, state: 'edit', snapshot: null, docId: null });
    await act(async () => {
      await t.qc.invalidateQueries({ queryKey: ['model-versions', AREA] });
    });
    await waitFor(async () => expect((await t.store.list('tmod', AREA)).map((c) => c.key)).toEqual([k3]));
    expect((await other.list('tmod', AREA)).map((c) => c.key)).toEqual([k3]);
  });
});

describe('막힘 해제는 서버에서 새로 받은 목록으로만(T-P2-604f 수정 3 · TP2604f-R2-01)', () => {
  it('[TP2604f-R2-01][TP2604f-R4-01][F-640][D-066] 다른 탭이 이전 edit 목록 캐시를 가진 채 다시 들어와도 서버 응답 전에는 풀지 않음 · 응답이 review면 계속 막힘 · edit(반려)이면 그때 풀림', async () => {
    let srv: FakeServer | null = null;
    const factory: LinkFactory = ({ name, feed }) => {
      srv ??= new FakeServer(name, (d) => Y.applyUpdate(d, Y.encodeStateAsUpdate(fromSnapshot(subSnap()))));
      return srv.makeLink(feed());
    };
    restores.push(installCollabPort(hocusPort({ link: factory, url: () => 'ws://x/collab' })));
    const kv = memoryKv();
    const tabA = createRecoverStore(kv, { loadId: 'TABA' });
    const tabB = createRecoverStore(kv, { loadId: 'TABB' });
    restores.push(installRecoverStore(tabB));
    const base = subSnap();
    const k3 = recoveryKey('tmod', AREA, 3, 'OLD1');
    await tabB.save({ user: 'tmod', area: AREA, areaName: '인사관리', ver: 3, why: '연결 끊김', base, copy: { ...base, memos: [...base.memos, memo('m-old', '예전 보관')] }, update: new Uint8Array([1]), key: k3 });
    const mark = `${RECOVER_BLOCK_PREFIX}tmod:${AREA}:v3`;
    const fv = fakeVersions(meOf('tmod'), {
      versions: [ver({ ver: 3, state: 'edit', snapshot: null, docId: null }), ver({ ver: 2, state: 'confirmed', snapshot: meta({ ver: 2 }), docId: DOC2 })],
      latestConfirmed: 2,
      snapshots: [{ snap: snapshot({ meta: meta({ ver: 2 }), kind: 'confirmed', docId: DOC2, body: { ...body(), memos: [memo('m-v2', V2)] } }) }],
      docs: [{ doc: modelDoc({ id: DOC2, step: 'done' }), visible: true }],
    });
    const cat = fakeCatalog(meOf('tmod'), [ERP], [A1]);
    let hold: ReturnType<typeof deferred> | null = null;
    let listDone = 0;
    /** 목록 요청의 Cache-Control — 해제 판정 요청만 브라우저 HTTP 캐시를 거치지 않음(no-store) */
    const listCache: string[] = [];
    let holdNoStore: ReturnType<typeof deferred> | null = null;
    /** 붙잡힌 캐시 우회 요청의 Cache-Control */
    const heldNoStore: string[] = [];
    const responder: Responder = async (url, init) => {
      const p = new URL(url, 'http://x').pathname;
      if (p === `/api/v1/areas/${AREA}/versions`) {
        const cc = new Headers(init?.headers).get('cache-control') ?? '';
        listCache.push(cc);
        if (hold) await hold.promise;
        // F-640: 캐시 우회(no-store) 요청만 붙잡기 — 해제를 일으킨 응답이 어느 요청의 것인지 가르려고
        if (holdNoStore && cc.includes('no-store')) {
          heldNoStore.push(cc);
          await holdNoStore.promise;
        }
        const r = await fv.responder(url, init);
        listDone += 1;
        return r;
      }
      if (/^\/api\/v1\/areas\/[^/]+\/versions/.test(p) || p.startsWith('/api/v1/approvals')) return fv.responder(url, init);
      return cat.responder(url, init);
    };
    // 탭 B: v3이 편집 중(edit)일 때 모델 화면을 열어 둠 — 버전 목록(edit)이 캐시에 남는다
    const view = renderApp(`/model?area=${AREA}`, responder);
    await waitFor(() => expect(srv?.last.connects).toBe(1));
    act(() => srv!.accept());
    await waitFor(() => expect($('#rec-cmp')).not.toBeNull());
    view.go('/error');
    // 그 사이 v3 제출(review) · 탭 A가 열람 거부를 받아 공유 표식을 씀
    fv.versions[0] = ver({ ver: 3, state: 'review', snapshot: null, docId: null });
    expect(await tabA.block('tmod', AREA, 3)).toBe(true);
    const before = listDone;
    hold = deferred();
    // ① 탭 B가 이전 edit 캐시를 가진 채 모델 화면에 다시 들어옴 — 서버 응답 전: 표식 그대로 · get · list가 사본을 주지 않음
    view.go(`/model?area=${AREA}`);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 80));
    });
    expect(kv.data.has(mark)).toBe(true);
    expect(await tabB.list('tmod', AREA)).toEqual([]);
    expect(await tabB.get('tmod', k3)).toBeNull();
    expect(listDone).toBe(before);
    // ② 서버 응답이 review — 계속 막힘
    const held = hold;
    hold = null;
    await act(async () => {
      held.open();
      await new Promise((r) => setTimeout(r, 80));
    });
    expect(listDone).toBeGreaterThan(before);
    expect(kv.data.has(mark)).toBe(true);
    expect(await tabB.list('tmod', AREA)).toEqual([]);
    expect($('#rec-cmp')).toBeNull();
    // ③ 반려 — 서버 응답이 같은 버전 edit이면 그때 풀려 사본이 다시 읽힘(공유 표식도 지워져 새로 연 탭도 읽음)
    fv.versions[0] = ver({ ver: 3, state: 'edit', snapshot: null, docId: null });
    // F-640(TP2604f-R4-01): 캐시 우회 요청만 붙잡아 두면 보통 조회(머리글 없음)가 edit을 받아도 풀리지 않는다
    holdNoStore = deferred();
    const plainBefore = listCache.filter((c) => c === '').length;
    const doneBefore = listDone;
    await act(async () => {
      await view.queryClient.invalidateQueries({ queryKey: ['model-versions', AREA] });
    });
    await waitFor(() => expect(heldNoStore.length).toBeGreaterThan(0));
    await waitFor(() => expect(listDone).toBeGreaterThan(doneBefore));
    expect(listCache.filter((c) => c === '').length).toBeGreaterThan(plainBefore);
    expect(kv.data.has(mark)).toBe(true);
    expect(await tabB.list('tmod', AREA)).toEqual([]);
    // 붙잡은 캐시 우회 요청을 놓으면 그 edit 응답으로 풀린다 — 해제를 일으킨 요청의 머리글 = no-store · no-cache
    expect(heldNoStore.every((c) => c.includes('no-store') && c.includes('no-cache'))).toBe(true);
    const nsHold = holdNoStore;
    holdNoStore = null;
    await act(async () => {
      nsHold.open();
    });
    await waitFor(async () => expect((await tabB.list('tmod', AREA)).map((c) => c.key)).toEqual([k3]));
    expect(kv.data.has(mark)).toBe(false);
    expect((await createRecoverStore(kv, { loadId: 'TABC' }).list('tmod', AREA)).map((c) => c.key)).toEqual([k3]);
    // 해제 판정 요청은 HTTP 캐시를 거치지 않는 머리글로 · 화면의 보통 목록 조회는 그대로
    expect(listCache.filter((c) => c.includes('no-store') && c.includes('no-cache')).length).toBeGreaterThan(0);
    expect(listCache.filter((c) => c === '').length).toBeGreaterThan(0);
    // 탭 A의 메모리 막힘은 탭 A 화면이 스스로 서버 목록으로 확인할 때만 풀린다(다른 탭 판정으로 풀지 않음)
    expect(await tabA.list('tmod', AREA)).toEqual([]);
  });

  it('[TP2604f-R2-01][D-066] 해제 판정 함수 — 막힘이 없으면 목록을 읽지 않음 · 목록 실패 · 다른 버전 · review면 유지 · 요청 도중 다시 막히면 유지', async () => {
    const kv = memoryKv();
    let t = 1000;
    const st = createRecoverStore(kv, { loadId: 'U', now: () => t });
    const mark = `${RECOVER_BLOCK_PREFIX}tmod:${AREA}:v3`;
    const list = (state: 'edit' | 'review', v = 3) => ({ items: [ver({ ver: v, state, snapshot: null, docId: null })] }) as unknown as ModelVersionList;
    let calls = 0;
    const fetchOf = (r: () => Promise<ModelVersionList>) => () => {
      calls += 1;
      return r();
    };
    // 막힘 없음 — 요청하지 않음
    expect(await releaseIfServerEdit(fetchOf(async () => list('edit')), st, 'tmod', AREA, 3, () => t)).toBe(false);
    expect(calls).toBe(0);
    await st.block('tmod', AREA, 3);
    t = 2000;
    for (const r of [async () => Promise.reject(new Error('503')), async () => list('review'), async () => list('edit', 4)]) {
      expect(await releaseIfServerEdit(fetchOf(r), st, 'tmod', AREA, 3, () => t)).toBe(false);
      expect(kv.data.has(mark)).toBe(true);
    }
    // 요청 도중 다시 막힘(재제출 뒤 거부) — 요청 시작보다 늦은 막힘은 풀지 않음
    const again = fetchOf(async () => {
      t = 3000;
      await st.block('tmod', AREA, 3);
      return list('edit');
    });
    expect(await releaseIfServerEdit(again, st, 'tmod', AREA, 3, () => 2500)).toBe(false);
    expect(kv.data.has(mark)).toBe(true);
    expect(await st.list('tmod', AREA)).toEqual([]);
    // 서버가 같은 버전 edit — 풀림
    expect(await releaseIfServerEdit(fetchOf(async () => list('edit')), st, 'tmod', AREA, 3, () => 4000)).toBe(true);
    expect(kv.data.has(mark)).toBe(false);
  });
});
