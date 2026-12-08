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
import { createRecoverStore, installRecoverStore, memoryKv, recoveryKey, type RecoverStore } from '../src/pages/model/recover/store';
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
const A1 = area({ id: AREA, name: '인사관리', systemCode: 'ERP', version: { ver: 3, state: 'edit', baseVer: 2, rev: 1 } });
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
  const holds: { list: ReturnType<typeof deferred> | null; listFail: boolean; snap3: ReturnType<typeof deferred> | null; snap3Calls: number } = { list: null, listFail: false, snap3: null, snap3Calls: 0 };
  const responder: Responder = async (url, init) => {
    const p = new URL(url, 'http://x').pathname;
    if (p === `/api/v1/areas/${AREA}/versions` && holds.list) await holds.list.promise;
    if (p === `/api/v1/areas/${AREA}/versions` && holds.listFail) return { status: 503, body: { code: 'SERVER_UNAVAILABLE', message: '잠시 뒤 다시' } };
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
  return { view, fv, store, holds, srv: s, hide, qc: view.queryClient };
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

  it('[TP2604f-02] 미확인 편집이 있어도 저장 실패로 보지 않음 — 복구 저장을 멈추고 이 문서(영역 · v3)의 복구 사본을 모두 지움(다른 영역 사본은 그대로)', async () => {
    const base = subSnap();
    const copy = { ...base, memos: [...base.memos, memo('m-old', '예전 보관')] };
    const t = await setup('tmod', {
      seedStore: async (st) => {
        await st.save({ user: 'tmod', area: AREA, areaName: '인사관리', ver: 3, why: '연결 끊김', base, copy, update: new Uint8Array([1]), key: recoveryKey('tmod', AREA, 3, 'OLD1') });
        await st.save({ user: 'tmod', area: AREA2, areaName: '급여', ver: 3, why: '연결 끊김', base, copy, update: new Uint8Array([1]), key: recoveryKey('tmod', AREA2, 3, 'OLD2') });
      },
    });
    expect((await t.store.list('tmod', AREA)).map((c) => c.ver)).toEqual([3]);
    // 서버가 확인하지 않는 편집 하나
    act(() => (t.srv().deferAcks = true));
    fireEvent.click($('#n-e-cust')!);
    fireEvent.keyDown($('#cv')!, { key: 'ArrowDown', shiftKey: true });
    t.hide();
    await waitFor(async () => expect(await t.store.list('tmod', AREA)).toEqual([]));
    expect(await t.store.list('tmod', AREA2)).toHaveLength(1);
    // 저장 실패 표시 · 보관 안내를 띄우지 않고, 시간이 지나도 다시 보관하지 않는다
    expect($('#savest')?.textContent ?? '').not.toContain('저장 안 됨');
    await new Promise((r) => setTimeout(r, 1300));
    expect(await t.store.list('tmod', AREA)).toEqual([]);
    expect(document.body.innerHTML).not.toContain(SUB);
  });
});
