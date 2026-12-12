// T-P2-406r 순수 부분 — 복구 사본 저장소(메모리 어댑터) · 항목 3자 비교 · 종속 규칙 · 적용 · 지운 묶음 · 작업본 시점 포트.
import { describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { addEntity, deleteEntity, entitiesMap, fromSnapshot, liveItems, toSnapshot, type Snapshot } from '@neodb/model-doc';
import { sampleSnapshot } from './modelFixtures';
import { RECOVER_DAYS, createRecoverStore, idbKv, installRecoverStore, memoryKv, recoverState, recoverStore, recoveryKey } from '../src/pages/model/recover/store';
import { confirmSaveOf, heldUpdate } from '../src/pages/model/collab/session';

/** 원시 IndexedDB 흉내(저장소 하나 · get · put · delete · getAllKeys(범위)) — fake-indexeddb 의존 없이 어댑터 경로만 확인 */
function fakeIdb(o: { failOpen?: boolean } = {}): IDBFactory {
  const data = new Map<string, unknown>();
  const req = <T,>(fn: () => T) => {
    const r: Record<string, unknown> = {};
    queueMicrotask(() => {
      r.result = fn();
    });
    return r as unknown as IDBRequest<T>;
  };
  const tx = () => {
    const t: Record<string, unknown> = {};
    const store = {
      get: (k: string) => req(() => data.get(k)),
      put: (v: unknown, k: string) => req(() => void data.set(k, structuredClone(v))),
      delete: (k: string) => req(() => void data.delete(k)),
      getAllKeys: (range: { lower: string; upper: string }) => req(() => [...data.keys()].filter((k) => k >= range.lower && k <= range.upper)),
    };
    t.objectStore = () => store;
    queueMicrotask(() => queueMicrotask(() => (t.oncomplete as () => void)()));
    return t;
  };
  return {
    open: () => {
      const r: Record<string, unknown> = {};
      queueMicrotask(() => {
        if (o.failOpen) return (r.onerror as () => void)();
        r.result = { createObjectStore: () => undefined, transaction: tx };
        (r.onupgradeneeded as () => void)();
        (r.onsuccess as () => void)();
      });
      return r;
    },
  } as unknown as IDBFactory;
}
import { docItems } from '../src/pages/model/recover/items';
import { applyRows, compareRows, defaultKeys, pickRows, reconcilePick } from '../src/pages/model/recover/compare';
import { delGroups, restoreTrash } from '../src/pages/model/trash/groups';
import { historyCompare, memoryCheckpointPort } from '../src/pages/model/history/checkpointPort';
import { memoryPort, type ModelSession, type SessionState } from '../src/pages/model/collabPort';
import { PENDING_KEEP_MS, attachKeep } from '../src/pages/model/recover/keep';
import { leaveBlocks } from '../src/pages/model/recover/leave';
import { placeAt, unplace } from '../src/pages/model/views/viewOps';
import { exitState } from '../src/session/sessionExit';

/** put을 열쇠가 풀릴 때까지 늦추는 메모리 어댑터 */
function gatedKv() {
  const kv = memoryKv();
  let open: () => void = () => {};
  let gate: Promise<void> | null = null;
  const put = kv.put.bind(kv);
  kv.put = async (k, v) => {
    if (gate) await gate;
    return put(k, v);
  };
  return {
    kv,
    hold() {
      gate = new Promise((r) => (open = r));
    },
    release() {
      gate = null;
      open();
    },
  };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('수정 1 — 보관 증명 · 만료 근거 · 이동 판정(TP2406r-01 · 02 · 04 · 05 · 07)', () => {
  const offlineSession = () => {
    const port = memoryPort({ seed: sampleSnapshot(), conn: 'offline' });
    const s = port.open('model:a1:3', { systemCode: 'ERP', area: 'a1', ver: 3 }, null);
    const edit = (desc: string) => s.doc.transact(() => (s.doc.getMap('entities').get('e-cust') as Y.Map<unknown>).set('desc', desc));
    return { s, edit };
  };

  it('[TP2406r-05][ERD-C] 보관됨은 사본 쓰기가 끝난 뒤에만 — 쓰는 중에는 아니다', async () => {
    const g = gatedKv();
    const store = createRecoverStore(g.kv, { loadId: 'K' });
    const { s, edit } = offlineSession();
    const k = attachKeep(s, { store, user: 'u1', area: 'a1', areaName: '인사관리', ver: 3 });
    await tick();
    g.hold();
    edit('하나');
    await tick();
    expect(s.getState().kept).toBe(false);
    expect(s.getState().save.kind).toBe('err');
    g.release();
    await k.settle();
    expect(s.getState().kept).toBe(true);
    expect(s.getState().save.kind).toBe('kept');
    k.destroy();
  });

  it('[TP2406r-05] 쓰기 실패 = 보관됨 아님 · 저장 안 됨 그대로 · 실패 알림 한 번', async () => {
    const kv = memoryKv();
    const store = createRecoverStore(kv, { loadId: 'K' });
    const { s, edit } = offlineSession();
    let fails = 0;
    const k = attachKeep(s, { store, user: 'u1', area: 'a1', areaName: '인사관리', ver: 3, onFail: () => (fails += 1) });
    await tick();
    kv.fail = true;
    edit('하나');
    await k.settle();
    expect(s.getState().kept).toBe(false);
    expect(s.getState().save.kind).toBe('err');
    expect(fails).toBe(1);
    k.destroy();
  });

  it('[TP2406r-05] markKept(false)는 이미 보관됨이던 저장 상태도 저장 안 됨으로 되돌린다', async () => {
    const { s, edit } = offlineSession();
    edit('하나');
    s.markKept!(true);
    expect(s.getState().save.kind).toBe('kept');
    s.markKept!(false);
    expect(s.getState().save.kind).toBe('err');
  });

  it('[TP2406r-R1-01][BH-model-503] 쓰는 동안 지운 항목을 되살려도(상태 벡터 그대로) 사본에 들어간 뒤에야 flush가 끝난다', async () => {
    const g = gatedKv();
    const store = createRecoverStore(g.kv, { loadId: 'K' });
    const port = memoryPort({ seed: sampleSnapshot(), conn: 'offline' });
    const s = port.open('model:a1:3', { systemCode: 'ERP', area: 'a1', ver: 3 }, null);
    const k = attachKeep(s, { store, user: 'u1', area: 'a1', areaName: '인사관리', ver: 3 });
    await tick();
    s.doc.transact(() => (s.doc.getMap('entities').get('e-cust') as Y.Map<unknown>).set('desc', '다른 편집'));
    deleteEntity(s.doc, 'e-prod', { by: 'u1', grp: 'g1' });
    await k.settle();
    expect((await store.list('u1'))[0]!.copy.entities.map((e) => e.id)).not.toContain('e-prod');
    g.hold();
    const p = k.flush('이동 전 보관');
    await tick();
    restoreTrash(s.doc, 'g1'); // del 표식 제거 — 새 구조가 없어 상태 벡터가 그대로
    g.release();
    expect(await p).toBeGreaterThan(0);
    const L = await store.list('u1');
    expect(L[0]!.copy.entities.map((e) => e.id)).toContain('e-prod');
    k.destroy();
  });

  it('[TP2406r-R1-01][ERD-C] 이미 보관됨 + 새 편집 = 그 쓰기가 끝날 때까지 보관됨이 아니다', async () => {
    const g = gatedKv();
    const store = createRecoverStore(g.kv, { loadId: 'K' });
    const { s, edit } = offlineSession();
    const k = attachKeep(s, { store, user: 'u1', area: 'a1', areaName: '인사관리', ver: 3 });
    await tick();
    edit('하나');
    await k.settle();
    expect(s.getState().kept).toBe(true);
    g.hold();
    edit('둘');
    await tick();
    expect(s.getState().kept).toBe(false);
    expect(s.getState().save.kind).toBe('err');
    g.release();
    await k.settle();
    expect(s.getState().kept).toBe(true);
    k.destroy();
  });

  it('[TP2406r-02][BH-model-503] 쓰는 동안 생긴 편집도 사본에 들어간 뒤에야 flush가 끝난다', async () => {
    const g = gatedKv();
    const store = createRecoverStore(g.kv, { loadId: 'K' });
    const { s, edit } = offlineSession();
    const k = attachKeep(s, { store, user: 'u1', area: 'a1', areaName: '인사관리', ver: 3 });
    await tick();
    edit('하나');
    await k.settle();
    g.hold();
    const p = k.flush('이동 전 보관');
    await tick();
    edit('둘'); // 쓰기 대기 중 편집
    g.release();
    expect(await p).toBeGreaterThan(0);
    const L = await store.list('u1');
    expect(L[0]!.copy.entities.find((e) => e.id === 'e-cust')!.desc).toBe('둘');
    k.destroy();
  });

  it('[TP2406r-R2-01][BH-model-503] 서버 기준값으로 되돌린 뒤 이동 — 사본 쓰기 · 삭제 중 새 편집이 오면 최신 사본을 보관한 뒤에야 flush가 끝난다', async () => {
    const kv = memoryKv();
    const del = kv.del.bind(kv);
    const put = kv.put.bind(kv);
    let gate: Promise<void> | null = null;
    let open: () => void = () => {};
    kv.del = async (k) => {
      if (gate) await gate;
      return del(k);
    };
    // TP2406r2-01 규칙 뒤에는 되돌림(순변경 0)도 미확인 편집이라 바로 쓴다 — 그 쓰기도 막아 ‘저장소 작업 중 새 편집’ 상황을 그대로 만든다
    kv.put = async (k, v) => {
      if (gate) await gate;
      return put(k, v);
    };
    const store = createRecoverStore(kv, { loadId: 'K' });
    // 온라인 ACK 대기(자동 쓰기 예약 전) — 이동 전 보관(flush)만 사본을 쓰고 지운다
    const port = memoryPort({ seed: sampleSnapshot(), ackDelay: 60_000 });
    const s = port.open('model:a1:3', { systemCode: 'ERP', area: 'a1', ver: 3 }, null);
    const edit = (desc: string) => s.doc.transact(() => (s.doc.getMap('entities').get('e-cust') as Y.Map<unknown>).set('desc', desc));
    const orig = (s.doc.getMap('entities').get('e-cust') as Y.Map<unknown>).get('desc') as string;
    const k = attachKeep(s, { store, user: 'u1', area: 'a1', areaName: '인사관리', ver: 3 });
    await tick();
    edit('하나');
    expect(await k.flush('탭 닫기 전 보관')).toBe(1);
    expect(await store.list('u1')).toHaveLength(1);
    edit(orig); // 서버 기준값으로 되돌림 — 순변경 0
    gate = new Promise((r) => (open = r));
    const p = k.flush('이동 전 보관'); // 낡은 사본 삭제(대기)
    await tick();
    expect(s.getState().save.kind).toBe('run');
    edit('셋'); // 삭제가 끝나기 전 새 편집
    gate = null;
    open();
    const n = await p;
    expect(n).toBeGreaterThan(0);
    const L = await store.list('u1');
    expect(L).toHaveLength(1);
    expect(L[0]!.copy.entities.find((e) => e.id === 'e-cust')!.desc).toBe('셋');
    k.destroy();
  });

  it('[TP2406r-R2-01][ERD-C] 온라인 ACK 대기 중 새 편집 — 확인 없이 세션이 닫혀도 사본에 남는다', async () => {
    const store = createRecoverStore(memoryKv(), { loadId: 'K' });
    const port = memoryPort({ seed: sampleSnapshot(), ackDelay: 60_000 });
    const s = port.open('model:a1:3', { systemCode: 'ERP', area: 'a1', ver: 3 }, null);
    const k = attachKeep(s, { store, user: 'u1', area: 'a1', areaName: '인사관리', ver: 3 });
    await tick();
    s.doc.transact(() => (s.doc.getMap('entities').get('e-cust') as Y.Map<unknown>).set('desc', 'ACK 대기 편집'));
    expect(s.getState().save.kind).toBe('run');
    // ModelPage 정리 순서 그대로 — 보관 손잡이 정리 뒤 세션 닫기
    k.destroy();
    s.close();
    await k.settle();
    const L = await store.list('u1');
    expect(L).toHaveLength(1);
    expect(L[0]!.copy.entities.find((e) => e.id === 'e-cust')!.desc).toBe('ACK 대기 편집');
  });

  it('[TP2406r-R2-01][ERD-C] 온라인 ACK 대기가 길어지면 자동 보관이 예약된다 · ACK가 오면 지운다', async () => {
    vi.useFakeTimers();
    try {
      const store = createRecoverStore(memoryKv(), { loadId: 'K' });
      const port = memoryPort({ seed: sampleSnapshot(), ackDelay: 60_000 });
      const s = port.open('model:a1:3', { systemCode: 'ERP', area: 'a1', ver: 3 }, null);
      const k = attachKeep(s, { store, user: 'u1', area: 'a1', areaName: '인사관리', ver: 3 });
      await vi.advanceTimersByTimeAsync(0);
      s.doc.transact(() => (s.doc.getMap('entities').get('e-cust') as Y.Map<unknown>).set('desc', '대기'));
      await vi.advanceTimersByTimeAsync(PENDING_KEEP_MS + 10);
      await k.settle();
      expect((await store.list('u1')).map((c) => c.copy.entities.find((e) => e.id === 'e-cust')!.desc)).toEqual(['대기']);
      await vi.advanceTimersByTimeAsync(60_000); // ACK
      await k.settle();
      expect(s.getState().unsaved).toBe(0);
      expect(await store.list('u1')).toEqual([]);
      k.destroy();
    } finally {
      vi.useRealTimers();
    }
  });

  /** 부분 ACK 세션 — 편집(갱신)마다 서버 확인을 하나씩(ackOne) 받는다. 서버 기준본(base)만 바뀌고 화면 문서는 그대로(session.ts 347 부분 ACK) */
  const partialSession = () => {
    const ui = fromSnapshot(sampleSnapshot());
    const base = new Y.Doc();
    Y.applyUpdate(base, Y.encodeStateAsUpdate(ui));
    const q: Uint8Array[] = [];
    const subs = new Set<(s: SessionState) => void>();
    let keptOn = false;
    let state = { conn: 'online', save: { kind: 'ok', at: null, why: null, retry: false }, readOnly: null, lock: null, kept: false, unsaved: 0, others: [], pending: 0 } as unknown as SessionState;
    const set = (p: Partial<SessionState>) => {
      if (!q.length) keptOn = false;
      state = { ...state, ...p, unsaved: q.length, pending: q.length, kept: keptOn };
      subs.forEach((f) => f(state));
    };
    const run = { kind: 'run', at: null, why: null, retry: false } as SessionState['save'];
    ui.on('update', (u: Uint8Array) => {
      q.push(u);
      set({ save: run });
    });
    const s = {
      doc: ui,
      name: 'model:a1:3',
      getState: () => state,
      subscribe(fn: (s: SessionState) => void) {
        subs.add(fn);
        return () => subs.delete(fn);
      },
      // 실제 세션과 같이 ui − base(확인된 삭제를 뺀 삭제 집합 — session heldUpdate)
      keepSource: () => (q.length ? { base: toSnapshot(base), update: heldUpdate(ui, base) } : null),
      markKept(k: boolean) {
        keptOn = k && q.length > 0;
        set({});
      },
    } as unknown as ModelSession;
    const edit = (desc: string) => ui.transact(() => (ui.getMap('entities').get('e-cust') as Y.Map<unknown>).set('desc', desc));
    const ackOne = () => {
      Y.applyUpdate(base, q.shift()!);
      set({ save: q.length ? run : { kind: 'ok', at: new Date(), why: null, retry: false } });
    };
    /** 다른 엔터티 설명 편집(두 항목 순서 시험 — R4-01) */
    const editOf = (id: string, desc: string) => ui.transact(() => (ui.getMap('entities').get(id) as Y.Map<unknown>).set('desc', desc));
    return {
      s,
      edit,
      editOf,
      base: () => toSnapshot(base),
      ackOne,
      ackAll: () => {
        while (q.length) ackOne();
      },
      /** 남은 편집의 서버 저장 실패 */
      failRest: () => set({ save: { kind: 'err', at: null, why: '서버 저장 실패', retry: true } }),
      baseDesc: () => liveItems(base).entities.find((e) => e.id === 'e-cust')!.desc,
    };
  };
  /** put · del을 열쇠가 풀릴 때까지 늦추는 메모리 어댑터 */
  const gatedAll = () => {
    const kv = memoryKv();
    const put = kv.put.bind(kv), del = kv.del.bind(kv);
    let gate: Promise<void> | null = null;
    let open: () => void = () => {};
    kv.put = async (k, v) => {
      if (gate) await gate;
      return put(k, v);
    };
    kv.del = async (k) => {
      if (gate) await gate;
      return del(k);
    };
    return {
      kv,
      hold: () => void (gate = new Promise((r) => (open = r))),
      release: () => {
        gate = null;
        open();
      },
    };
  };
  const descOf = (c: { copy: Snapshot }) => c.copy.entities.find((e) => e.id === 'e-cust')!.desc;

  it('[TP2406r-R3-01][BH-model-503] A → B → A 편집 · 첫 A ACK → 이동 중 B ACK → 이동은 사본을 남긴 뒤에만 · 마지막 A 저장 실패해도 복구 사본이 있다', async () => {
    const g = gatedAll();
    const store = createRecoverStore(g.kv, { loadId: 'K' });
    const P = partialSession();
    const k = attachKeep(P.s, { store, user: 'u1', area: 'a1', areaName: '인사관리', ver: 3 });
    await tick();
    P.edit('A');
    P.edit('B');
    P.edit('A');
    expect(await k.flush('탭 닫기 전 보관')).toBe(1);
    P.ackOne(); // 첫 A — 서버 기준본 = 화면(순변경 0) · 미확인 2
    expect(P.baseDesc()).toBe('A');
    g.hold();
    const p = k.flush('이동 전 보관');
    await tick();
    P.ackOne(); // 이동 처리 중 B ACK — 서버 기준본만 B
    expect(P.baseDesc()).toBe('B');
    g.release();
    const n = await p;
    expect(n).not.toBe(0); // 0 = ‘보관할 것 없음’으로 이동 — 마지막 A를 잃는다
    P.failRest(); // 마지막 A 서버 저장 실패
    await k.settle();
    const L = await store.list('u1');
    if (n === null) return k.destroy(); // 이동 막힘(확인 창)도 허용 — 화면에 편집이 남는다
    expect(L.map(descOf)).toEqual(['A']);
    const server = clone(L[0]!.copy);
    server.entities.find((e) => e.id === 'e-cust')!.desc = 'B';
    expect(compareRows(L[0]!.base, L[0]!.copy, server).map((r) => r.key)).toEqual(['E:e-cust']);
    k.destroy();
  });

  it('[TP2406r-R3-01][ERD-C] 같은 순서로 이동 뒤 화면이 닫혀도(닫기 경로) 지금 미확인 편집을 담은 사본이 남는다', async () => {
    const g = gatedAll();
    const store = createRecoverStore(g.kv, { loadId: 'K' });
    const P = partialSession();
    const k = attachKeep(P.s, { store, user: 'u1', area: 'a1', areaName: '인사관리', ver: 3 });
    await tick();
    P.edit('A');
    P.edit('B');
    P.edit('A');
    await k.flush('탭 닫기 전 보관');
    P.ackOne();
    g.hold();
    const p = k.flush('이동 전 보관');
    await tick();
    P.ackOne();
    g.release();
    await p;
    k.destroy(); // ModelPage 정리 순서 — 손잡이 정리 뒤 세션 닫기
    await k.settle();
    const L = await store.list('u1');
    expect(L.map(descOf)).toEqual(['A']);
    // 사본을 서버본(B — 마지막 A 실패)과 비교하면 A가 옮길 행으로 보인다(복구할 수 있는 사본)
    const server = clone(L[0]!.copy);
    server.entities.find((e) => e.id === 'e-cust')!.desc = 'B';
    expect(compareRows(L[0]!.base, L[0]!.copy, server).map((r) => r.key)).toEqual(['E:e-cust']);
  });

  it('[TP2406r-R3-02][ERD-C] 첫 자동 보관 쓰기 도중 최종 ACK — 쓰기가 끝난 뒤 사본을 지운다', async () => {
    vi.useFakeTimers();
    try {
      const g = gatedAll();
      const store = createRecoverStore(g.kv, { loadId: 'K' });
      const P = partialSession();
      const k = attachKeep(P.s, { store, user: 'u1', area: 'a1', areaName: '인사관리', ver: 3 });
      await vi.advanceTimersByTimeAsync(0);
      P.edit('A');
      g.hold();
      await vi.advanceTimersByTimeAsync(PENDING_KEEP_MS + 10); // 자동 보관 쓰기 시작(대기)
      P.ackAll(); // 쓰기 도중 최종 ACK
      g.release();
      await k.settle();
      await vi.advanceTimersByTimeAsync(0);
      await k.settle();
      expect(await store.list('u1')).toEqual([]);
      k.destroy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('[TP2406r-R3-02][ERD-C] 쓰기 도중 ACK 뒤 새 편집 — 정리 시점에 미확인 편집이 있으면 사본을 남긴다', async () => {
    vi.useFakeTimers();
    try {
      const g = gatedAll();
      const store = createRecoverStore(g.kv, { loadId: 'K' });
      const P = partialSession();
      const k = attachKeep(P.s, { store, user: 'u1', area: 'a1', areaName: '인사관리', ver: 3 });
      await vi.advanceTimersByTimeAsync(0);
      P.edit('A');
      g.hold();
      await vi.advanceTimersByTimeAsync(PENDING_KEEP_MS + 10);
      P.ackAll();
      P.edit('B'); // ACK 뒤 새 미확인 편집
      g.release();
      await k.settle();
      await vi.advanceTimersByTimeAsync(PENDING_KEEP_MS + 10); // 예약 보관이 최신(B)으로 다시 쓴다
      await k.settle();
      expect((await store.list('u1')).map(descOf)).toEqual(['B']);
      k.destroy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('[TP2406r-R4-01][BH-model-503] (X=0, Y=0) → Y=1 → X=1 → X=0 보관 · Y=1 · X=1만 ACK → 이동은 기준본 X=1로 다시 보관한 뒤 · 마지막 X=0 실패해도 복구 비교에 X가 있다', async () => {
    const store = createRecoverStore(memoryKv(), { loadId: 'K' });
    const P = partialSession();
    const X0 = (P.s.doc.getMap('entities').get('e-cust') as Y.Map<unknown>).get('desc') as string;
    const k = attachKeep(P.s, { store, user: 'u1', area: 'a1', areaName: '인사관리', ver: 3 });
    await tick();
    P.editOf('e-ord', 'Y=1');
    P.editOf('e-cust', 'X=1');
    P.editOf('e-cust', X0);
    expect(await k.flush('탭 닫기 전 보관')).toBe(1); // 사본(기준본 X=0 · Y=0, 내용 X=0 · Y=1)
    P.ackOne();
    P.ackOne(); // 서버 기준본 X=1 · Y=1, 마지막 X=0만 미확인
    expect(P.baseDesc()).toBe('X=1');
    const n = await k.flush('이동 전 보관');
    expect(n).toBeGreaterThan(0);
    P.failRest(); // 마지막 X=0 실패 — 서버본 = 기준본 X=1 · Y=1
    await k.settle();
    const L = await store.list('u1');
    expect(L).toHaveLength(1);
    expect(L[0]!.base.entities.find((e) => e.id === 'e-cust')!.desc).toBe('X=1');
    expect(compareRows(L[0]!.base, L[0]!.copy, P.base()).map((r) => r.key)).toContain('E:e-cust');
    k.destroy();
  });

  it('[F-628][TP2406r2-01][BH-model-505] 부분 ACK — 확인된 편집(Y · e-ord)의 항목은 다른 편집(X · e-cust) ACK가 남아도 잡은 항목(touched)에서 빠진다', async () => {
    const store = createRecoverStore(memoryKv(), { loadId: 'K' });
    const P = partialSession();
    const k = attachKeep(P.s, { store, user: 'u1', area: 'a1', areaName: '인사관리', ver: 3 });
    await tick();
    P.editOf('e-ord', 'Y=1');
    P.editOf('e-cust', 'X=1');
    P.ackOne(); // Y=1만 확인 — X=1은 미확인
    expect(P.s.getState().unsaved).toBe(1);
    expect(await k.flush('이동 전 보관')).toBe(1);
    await k.settle();
    const L = await store.list('u1');
    expect(L).toHaveLength(1);
    expect(L[0]!.touched).toEqual(['E:e-cust']);
    // 동료가 확인된 항목(e-ord)을 고쳐도 복구 비교에 되돌릴 후보로 나오지 않는다
    const server = P.base();
    server.entities.find((e) => e.id === 'e-ord')!.desc = '동료가 고침';
    expect(compareRows(L[0]!.base, L[0]!.copy, server, L[0]!.touched).map((r) => r.key)).toEqual(['E:e-cust']);
    k.destroy();
  });
  it('[F-628] 지우기만 한 미확인 편집도 잡은 항목에 남는다(확인 전) · 확인되면 빠진다', async () => {
    const store = createRecoverStore(memoryKv(), { loadId: 'K' });
    const P = partialSession();
    const k = attachKeep(P.s, { store, user: 'u1', area: 'a1', areaName: '인사관리', ver: 3 });
    await tick();
    expect(P.baseDesc()).not.toBe(''); // 지울 설명이 있다
    P.s.doc.transact(() => (P.s.doc.getMap('entities').get('e-cust') as Y.Map<unknown>).delete('desc')); // 지우기만(구조를 만들지 않음)
    P.editOf('e-ord', 'Y=1');
    expect(await k.flush('이동 전 보관')).toBe(2);
    await k.settle();
    expect((await store.list('u1'))[0]!.touched).toEqual(['E:e-cust', 'E:e-ord']);
    P.ackOne(); // 지우기 확인
    expect(P.s.getState().unsaved).toBe(1);
    expect(await k.flush('이동 전 보관')).toBe(1);
    await k.settle();
    const L = await store.list('u1');
    expect(L).toHaveLength(1);
    expect(L[0]!.touched).toEqual(['E:e-ord']);
    k.destroy();
  });

  /** A 사본 → 최종 ACK로 삭제 시작(대기) → B → A 편집 · B만 ACK — 기준본 B · 화면 A · 미확인 1 */
  const deletingThenEdits = async () => {
    const g = gatedAll();
    const store = createRecoverStore(g.kv, { loadId: 'K' });
    const P = partialSession();
    const k = attachKeep(P.s, { store, user: 'u1', area: 'a1', areaName: '인사관리', ver: 3 });
    await tick();
    P.edit('A');
    expect(await k.flush('탭 닫기 전 보관')).toBe(1);
    g.hold();
    P.ackAll(); // 최종 ACK — 사본 삭제 시작(대기)
    await tick();
    P.edit('B');
    P.edit('A');
    P.ackOne(); // B만 ACK
    expect(P.baseDesc()).toBe('B');
    return { g, store, P, k };
  };

  it('[TP2406r-R4-02][BH-model-503] 사본 삭제 중 B → A 편집 · B만 ACK — 이동은 새 사본 쓰기 뒤에만 · 삭제가 새 사본을 지우지 않는다', async () => {
    const { g, store, P, k } = await deletingThenEdits();
    let done = false;
    const p = k.flush('이동 전 보관').then((n) => ((done = true), n));
    await tick();
    expect(done).toBe(false); // 지워지는 중인 사본으로 이동을 허용하지 않는다
    g.release();
    const n = await p;
    expect(n).toBeGreaterThan(0);
    P.failRest(); // 마지막 A 저장 실패
    await k.settle();
    const L = await store.list('u1');
    expect(L.map(descOf)).toEqual(['A']);
    expect(compareRows(L[0]!.base, L[0]!.copy, P.base()).map((r) => r.key)).toEqual(['E:e-cust']);
    k.destroy();
  });

  it('[TP2406r-R4-02][ERD-C] 같은 순서에서 화면이 닫히면(닫기 경로) 삭제 뒤에 새 사본을 쓴다', async () => {
    const { g, store, P, k } = await deletingThenEdits();
    k.destroy(); // 세션이 닫히기 전 — (서버 기준본 B, 화면 A)를 떠서 삭제 뒤에 쓰기 예약
    g.release();
    await k.settle();
    const L = await store.list('u1');
    expect(L.map(descOf)).toEqual(['A']);
    expect(compareRows(L[0]!.base, L[0]!.copy, P.base()).map((r) => r.key)).toEqual(['E:e-cust']);
  });

  /** 초기 Z → A 보관 → 최종 ACK로 사본 삭제 시작(대기) — 삭제가 끝나기 전 상태를 돌려준다 */
  const keptThenDeleting = async () => {
    const g = gatedAll();
    const store = createRecoverStore(g.kv, { loadId: 'K' });
    const P = partialSession();
    const z = P.baseDesc();
    const k = attachKeep(P.s, { store, user: 'u1', area: 'a1', areaName: '인사관리', ver: 3 });
    await tick();
    P.edit('A');
    expect(await k.flush('탭 닫기 전 보관')).toBe(1);
    g.hold();
    P.ackAll(); // 최종 ACK — 사본 삭제 시작(대기)
    await tick();
    return { g, store, P, k, z };
  };

  it('[TP2406r-R5-01][ERD-C] 삭제 중 B → C → B · 첫 B만 ACK(순변경 0)에서 닫으면 삭제 뒤에 (서버 확인 기준본 B, 화면 B, 잡은 항목)을 쓴다 · 서버가 C까지만 받아도 다시 열면 B가 비교에 있다', async () => {
    const { g, store, P, k } = await keptThenDeleting();
    P.edit('B');
    P.edit('C');
    P.edit('B');
    P.ackOne(); // 첫 B만 ACK — 기준본 B = 화면 B(순변경 0) · 미확인 2(C · B)
    expect(P.baseDesc()).toBe('B');
    expect(P.s.getState().unsaved).toBe(2);
    k.destroy(); // 닫기 — 삭제가 끝나기 전
    g.release(); // 삭제 끝
    await k.settle();
    P.ackOne(); // 서버에 C까지 반영
    P.failRest(); // 마지막 B는 저장 실패
    expect(P.baseDesc()).toBe('C');
    const L = await store.list('u1');
    expect(L.map(descOf)).toEqual(['B']);
    expect(L[0]!.base.entities.find((e) => e.id === 'e-cust')!.desc).toBe('B'); // 기준본 = 마지막으로 서버가 확인한 상태(TP2406r2-01 규칙)
    expect(L[0]!.touched).toContain('E:e-cust');
    const rows = compareRows(L[0]!.base, L[0]!.copy, P.base(), L[0]!.touched);
    expect(rows.map((r) => r.key)).toEqual(['E:e-cust']);
    expect(rows[0]!.to).toContain('"desc":"B"');
    expect(rows[0]!.now).toContain('"desc":"C"');
  });

  it('[TP2406r2-01][ERD-C] Z → A 보관 · 삭제 중 Z → C → Z · 첫 Z만 ACK에서 닫으면(기준본 = 화면 = 사본 기준본 = Z) 미확인 편집을 담은 사본을 쓴다 · 서버가 C에서 멈춰도 복구 비교에 Z가 나온다', async () => {
    const { g, store, P, k, z } = await keptThenDeleting();
    P.edit(z);
    P.edit('C');
    P.edit(z);
    P.ackOne(); // 첫 Z만 ACK — 기준본 Z = 화면 Z · 미확인 2(C · Z)
    expect(P.baseDesc()).toBe(z);
    expect(P.s.getState().unsaved).toBe(2);
    k.destroy();
    g.release();
    await k.settle();
    P.ackOne(); // 서버 C에서 멈춤
    P.failRest();
    expect(P.baseDesc()).toBe('C');
    const L = await store.list('u1');
    expect(L.map(descOf)).toEqual([z]);
    const rows = compareRows(L[0]!.base, L[0]!.copy, P.base(), L[0]!.touched);
    expect(rows.map((r) => r.key)).toEqual(['E:e-cust']);
    expect(rows[0]!.to).toContain(`"desc":"${z}"`);
    expect(rows[0]!.now).toContain('"desc":"C"');
  });

  it('[TP2406r2-R1-01][ERD-C] 엔터티 추가 → ACK 전 삭제 → 닫기(기준본 · 화면 어디에도 없음) → 서버에 추가만 저장 → 복구 비교에 그 엔터티 ‘지움’ 행', async () => {
    const store = createRecoverStore(memoryKv(), { loadId: 'K' });
    const P = partialSession();
    const k = attachKeep(P.s, { store, user: 'u1', area: 'a1', areaName: '인사관리', ver: 3 });
    await tick();
    const id = addEntity(P.s.doc, { name: '임시', attrs: [{ name: '번호' }] as never });
    deleteEntity(P.s.doc, id, { by: 'u1', grp: 'gtmp' });
    expect(liveItems(P.s.doc).entities.some((e) => e.id === id)).toBe(false);
    expect(P.s.getState().unsaved).toBe(2);
    k.destroy();
    await k.settle();
    P.ackOne(); // 서버에 추가만
    P.failRest(); // 삭제는 실패
    expect(liveItems(fromSnapshot(P.base())).entities.some((e) => e.id === id)).toBe(true);
    const L = await store.list('u1');
    expect(L).toHaveLength(1);
    expect(L[0]!.touched).toContain(`E:${id}`);
    const rows = compareRows(L[0]!.base, L[0]!.copy, P.base(), L[0]!.touched);
    expect(rows.map((r) => [r.key, r.op])).toEqual([[`E:${id}`, 'del']]); // 속성 행은 엔터티 지움 행에 포함
  });

  it('[TP2406r2-R1-01][ERD-C] 기존 보기에 기존 엔터티 배치 → ACK 전 빼기 → 닫기 → 서버에 배치만 저장 → 복구 비교에 배치(P:) ‘지움’ 행', async () => {
    const store = createRecoverStore(memoryKv(), { loadId: 'K' });
    const P = partialSession();
    const k = attachKeep(P.s, { store, user: 'u1', area: 'a1', areaName: '인사관리', ver: 3 });
    await tick();
    placeAt(P.s.doc, 'all', 'e-prod', 800, 40);
    expect(unplace(P.s.doc, 'all', 'e-prod')).toBe(true); // 배치 키가 보기 맵에서 사라진다(Y.Map.delete)
    expect(P.s.getState().unsaved).toBe(2);
    k.destroy();
    await k.settle();
    P.ackOne(); // 서버에 배치만
    P.failRest(); // 빼기는 실패
    expect(P.base().views[0]!.pos.some((p) => p.entity === 'e-prod')).toBe(true);
    const L = await store.list('u1');
    expect(L).toHaveLength(1);
    expect(L[0]!.touched).toEqual(['P:all:e-prod']); // 트랜잭션이 실제로 바꾼 키만
    const rows = compareRows(L[0]!.base, L[0]!.copy, P.base(), L[0]!.touched);
    expect(rows.map((r) => [r.key, r.op])).toEqual([['P:all:e-prod', 'del']]);
  });

  it('[TP2406r2-R2-01][ERD-C] 같은 보기에서 A 위치만 옮기면 잡은 항목은 A의 배치 키뿐 — 이미 지운 B의 배치는 들지 않고, 동료가 B를 되살려도 B 배치 행이 없다', async () => {
    const store = createRecoverStore(memoryKv(), { loadId: 'K' });
    const P = partialSession();
    placeAt(P.s.doc, 'all', 'e-prod', 800, 40);
    deleteEntity(P.s.doc, 'e-prod', { by: 'u2', grp: 'gp' }); // B = 지운 항목 · 배치는 보기 맵에 남는다
    P.ackAll();
    const k = attachKeep(P.s, { store, user: 'u1', area: 'a1', areaName: '인사관리', ver: 3 });
    await tick();
    placeAt(P.s.doc, 'all', 'e-cust', 120, 80); // A 위치만 옮김
    k.destroy();
    await k.settle();
    P.failRest(); // 옮김 저장 실패
    const L = await store.list('u1');
    expect(L).toHaveLength(1);
    expect(L[0]!.touched).toEqual(['P:all:e-cust']);
    // 동료가 B를 되살림 — 서버에 B와 그 배치가 다시 보인다
    const server = clone(P.base());
    server.entities.push(sampleSnapshot().entities.find((e) => e.id === 'e-prod')!);
    server.views[0]!.pos.push({ entity: 'e-prod', x: 800, y: 40 });
    const rows = compareRows(L[0]!.base, L[0]!.copy, server, L[0]!.touched);
    expect(rows.map((r) => r.key)).toEqual(['P:all:e-cust']);
  });

  it('[TP2406r2-01][ERD-C] 미확인 편집이 모두 서버에 가면(서버 = 화면) 잡은 항목이 있어도 비교 행이 없다', async () => {
    const { g, store, P, k, z } = await keptThenDeleting();
    P.edit(z);
    P.edit('C');
    P.edit(z);
    P.ackOne();
    k.destroy();
    g.release();
    await k.settle();
    P.ackAll(); // 모두 저장
    const L = await store.list('u1');
    expect(compareRows(L[0]!.base, L[0]!.copy, P.base(), L[0]!.touched)).toEqual([]);
  });

  it('[TP2406r-R5-01][ERD-C] 삭제 중 화면이 삭제 예정 사본 내용과 같아도(B → A · ACK 없음) 닫으면 삭제 뒤에 다시 쓴다 — B만 저장돼도 A를 복구할 수 있다', async () => {
    const { g, store, P, k } = await keptThenDeleting();
    P.edit('B');
    P.edit('A'); // 화면 A = 삭제 예정 사본 내용 · 기준본 A(순변경 0) · 미확인 2
    expect(P.baseDesc()).toBe('A');
    k.destroy();
    g.release();
    await k.settle();
    P.ackOne(); // 서버 B
    P.failRest(); // 마지막 A 실패
    const L = await store.list('u1');
    expect(L.map(descOf)).toEqual(['A']);
    expect(L[0]!.base.entities.find((e) => e.id === 'e-cust')!.desc).toBe('A'); // 서버 확인 상태
    expect(compareRows(L[0]!.base, L[0]!.copy, P.base(), L[0]!.touched).map((r) => r.key)).toEqual(['E:e-cust']);
  });

  it('[TP2406r-R5-01][TP2406r2-01][BH-model-503] 삭제 중 순변경 0으로 되돌린 채 이동 — 삭제를 기다린 뒤 미확인 편집을 담은 사본을 쓰고 나서야 이동한다', async () => {
    const { g, store, P, k } = await keptThenDeleting();
    P.edit('B');
    P.edit('C');
    P.edit('B');
    P.ackOne();
    let done = false;
    const p = k.flush('이동 전 보관').then((n) => ((done = true), n));
    await tick();
    expect(done).toBe(false);
    g.release();
    expect(await p).toBeGreaterThan(0); // (서버 확인 B, 화면 B, 잡은 항목) 사본이 남은 뒤
    P.ackOne(); // 서버 C에서 멈춤
    P.failRest();
    await k.settle();
    const L = await store.list('u1');
    expect(L.map(descOf)).toEqual(['B']);
    expect(compareRows(L[0]!.base, L[0]!.copy, P.base(), L[0]!.touched).map((r) => r.key)).toEqual(['E:e-cust']);
    k.destroy();
  });

  it('[TP2406r-04][BH-model-511] 다른 버전 사본은 확정 근거가 없으면 남긴다(v3 탭이 v4 사본을 지우지 않음)', async () => {
    const NOWX = Date.now();
    expect(recoverState({ at: NOWX, ver: 4 }, { now: NOWX, version: EDIT })).toBe('locked');
    const kv = memoryKv();
    const st = createRecoverStore(kv, { loadId: 'K' });
    const base = sampleSnapshot();
    const copy = clone(base);
    copy.memos = [];
    await st.save({ user: 'u1', area: 'a1', areaName: '', ver: 4, why: '', base, copy, update: new Uint8Array() });
    await st.save({ user: 'u1', area: 'a1', areaName: '', ver: 2, why: '', base, copy, update: new Uint8Array(), key: recoveryKey('u1', 'a1', 2, 'Z') });
    expect(await st.purge('u1', 'a1', () => EDIT)).toBe(1); // v2(확정 v2 이하)만
    expect((await st.list('u1')).map((c) => c.ver)).toEqual([4]);
  });

  it('[TP2406r-01][TP2406r-09] 이동 판정 — 같은 문서(영역 · 버전)만 통과, 영역 전환 · 뒤로 가기는 가로챔, 세션 종료 표지는 통과', () => {
    const cur = { pathname: '/model', search: '?area=a1' };
    const nx = (search: string, pathname = '/model', state: unknown = null) => ({ pathname, search, state });
    expect(leaveBlocks(true, { currentLocation: cur, nextLocation: nx('?area=a1&focus=e-cust'), historyAction: 'PUSH' })).toBe(false);
    expect(leaveBlocks(true, { currentLocation: cur, nextLocation: nx('?area=a2'), historyAction: 'PUSH' })).toBe(true);
    expect(leaveBlocks(true, { currentLocation: cur, nextLocation: nx('', '/mypage'), historyAction: 'POP' })).toBe(true);
    expect(leaveBlocks(true, { currentLocation: cur, nextLocation: nx('?area=a1', '/model'), historyAction: 'POP' })).toBe(false);
    expect(leaveBlocks(true, { currentLocation: cur, nextLocation: nx('', '/login', exitState(null)), historyAction: 'PUSH' })).toBe(false);
    expect(leaveBlocks(false, { currentLocation: cur, nextLocation: nx('?area=a2'), historyAction: 'PUSH' })).toBe(false);
  });

  it('[BH-model-503] 이동 판정 — 시스템 전체 ERD(?sys=1&area=<지금 영역>)는 영역이 같아도 다른 문서라 가로챔(S-19 ④ 트리 링크)', () => {
    const cur = { pathname: '/model', search: '?area=a1' };
    const nx = (search: string) => ({ pathname: '/model', search, state: null });
    expect(leaveBlocks(true, { currentLocation: cur, nextLocation: nx('?sys=1&area=a1'), historyAction: 'PUSH' })).toBe(true);
    expect(leaveBlocks(true, { currentLocation: cur, nextLocation: nx('?sys=1'), historyAction: 'PUSH' })).toBe(true);
    // 시스템 ERD 화면에서 영역으로 돌아오는 이동은 편집 문서가 없어 원래 가로채지 않음(pending false) — 판정만: 다른 문서
    expect(leaveBlocks(true, { currentLocation: { pathname: '/model', search: '?sys=1&area=a1' }, nextLocation: nx('?area=a1'), historyAction: 'PUSH' })).toBe(true);
  });

  it('[TP2406r-07][BH-model-506] 사본이 지운 엔터티에 동료가 새로 이은 관계 = 삭제 영향에 포함 · 기본 해제(확인 전 적용 안 함)', () => {
    const base = sampleSnapshot();
    const copy = clone(base);
    copy.entities = copy.entities.filter((e) => e.id !== 'e-prod');
    const server = clone(base);
    server.relations.push({ id: 'r-new', from: 'e-cust', to: 'e-prod', kind: 'nonid', name: '구매하다', card: '0n', opt: 'must', onDelete: 'none', imp: null, fk: [] });
    const rows = compareRows(base, copy, server);
    const e = rows.find((r) => r.key === 'E:e-prod')!;
    expect(e.op).toBe('del');
    expect(e.guard).toEqual(['구매하다']);
    expect(e.both).toBe(true);
    expect(defaultKeys(rows)).toEqual([]);
  });

  it('[TP2406r-R2-02][BH-model-506] 재대조 — 관계만 지우기(lone) 선택은 그대로, 다른 행만 바뀌면 그 행만 풀고 n = 실제 해제 수', () => {
    const base = sampleSnapshot();
    const copy = clone(base);
    copy.entities = copy.entities.filter((e) => e.id !== 'e-ord');
    copy.relations = [];
    copy.memos[0]!.text = '메모(내 것)';
    const prevRows = compareRows(base, copy, base);
    // 사용자: 엔터티는 남기고 관계만 지움 + 메모
    const p0 = pickRows(prevRows, ['R:r-co', 'M:m-1'], { lone: ['R:r-co'] });
    expect(p0.keys).toEqual(['R:r-co', 'M:m-1']);
    const server = clone(base);
    server.memos[0]!.text = '메모(동료)';
    const nowRows = compareRows(base, copy, server);
    const r = reconcilePick({ keys: p0.keys, lone: ['R:r-co'] }, prevRows, nowRows);
    expect(r.keys).toEqual(['R:r-co']);
    expect(r.lone).toEqual(['R:r-co']);
    expect(r.released).toBe(1);
    // 바뀐 행이 없으면 그대로 · n = 0
    expect(reconcilePick({ keys: p0.keys, lone: ['R:r-co'] }, prevRows, prevRows)).toEqual({ keys: p0.keys, lone: ['R:r-co'], released: 0 });
  });

  it('[TP2406r-R2-03][BH-model-506] 재대조 — 양끝 엔터티 삭제 + 관계를 고른 뒤 동료가 관계를 고치면 묶음 전체가 풀리고 적용에 그 관계가 없다', () => {
    const base = sampleSnapshot();
    const copy = clone(base);
    copy.entities = copy.entities.filter((e) => e.id !== 'e-cust' && e.id !== 'e-ord');
    copy.relations = [];
    copy.memos[0]!.text = '메모(내 것)';
    const prevRows = compareRows(base, copy, base);
    const k0 = defaultKeys(prevRows);
    expect(k0).toEqual(expect.arrayContaining(['E:e-cust', 'E:e-ord', 'R:r-co', 'M:m-1']));
    const server = clone(base);
    server.relations[0]!.name = '주문하다(동료)';
    const nowRows = compareRows(base, copy, server);
    const r = reconcilePick({ keys: k0, lone: [] }, prevRows, nowRows);
    expect(r.keys).not.toContain('R:r-co');
    expect(r.keys).not.toContain('E:e-cust');
    expect(r.keys).not.toContain('E:e-ord');
    expect(r.keys).toContain('M:m-1');
    expect(r.released).toBe(k0.length - r.keys.length);
    expect(r.released).toBeGreaterThanOrEqual(1);
    // 다시 고르지 않고 적용 — 동료가 고친 관계는 그대로
    const doc = fromSnapshot(server);
    applyRows(doc, nowRows, r.keys, { by: 'u1', lone: r.lone });
    const live = liveItems(doc);
    expect(live.relations.map((x) => x.id)).toContain('r-co');
    expect(live.memos[0]!.text).toBe('메모(내 것)');
  });
});

const clone = (s: Snapshot): Snapshot => JSON.parse(JSON.stringify(s)) as Snapshot;
const DAY = 864e5;
const NOW = Date.UTC(2026, 11, 8, 3, 0, 0);
const EDIT = { ver: 3, state: 'edit' as const, baseVer: 2 };

describe('복구 사본 저장소', () => {
  const base = sampleSnapshot();
  const copy = (() => {
    const c = clone(base);
    c.entities[0]!.name = '고객(바뀜)';
    c.entities[0]!.attrs[1]!.phys = 'CUST_NAME';
    return c;
  })();
  const input = (o: Partial<{ user: string; ver: number; at: number }> = {}) => ({ user: o.user ?? 'u1', area: 'a1', areaName: '인사관리', ver: o.ver ?? 3, why: '연결 끊김', base, copy, update: new Uint8Array([1, 2]) });

  it('[Q-S2][ERD-C] 키는 dbm-recover:<사용자>:<영역>:v<버전>:<열기 id> · 값에 바뀐 항목 수 · base · update', async () => {
    const kv = memoryKv();
    const st = createRecoverStore(kv, { now: () => NOW, loadId: 'L1' });
    expect(recoveryKey('u1', 'a1', 3, 'L1')).toBe('dbm-recover:u1:a1:v3:L1');
    const r = await st.save(input());
    expect(r).toEqual({ ok: true, key: 'dbm-recover:u1:a1:v3:L1', n: 2 });
    const v = await st.get('u1', 'dbm-recover:u1:a1:v3:L1');
    expect(v).toMatchObject({ v: 1, user: 'u1', area: 'a1', areaName: '인사관리', ver: 3, at: NOW, why: '연결 끊김', n: 2 });
    expect(v!.base.entities[0]!.name).toBe('고객');
    expect([...v!.update]).toEqual([1, 2]);
  });

  it('[F-031] 바뀐 항목이 0이면 보관본을 만들지 않는다', async () => {
    const kv = memoryKv();
    const st = createRecoverStore(kv, { now: () => NOW, loadId: 'L1' });
    const r = await st.save({ ...input(), copy: base });
    expect(r).toEqual({ ok: false, why: 'empty' });
    expect(await st.list('u1')).toEqual([]);
  });

  it('[Q-S2] 저장 실패(쿼터 · 사생활 모드)는 예외 없이 ok:false · 다른 사용자 사본은 읽지도 지우지도 않는다', async () => {
    const kv = memoryKv();
    const st = createRecoverStore(kv, { now: () => NOW, loadId: 'L1' });
    kv.fail = true;
    await expect(st.save(input())).resolves.toEqual({ ok: false, why: 'fail' });
    kv.fail = false;
    await st.save(input({ user: 'u2' }));
    const k2 = 'dbm-recover:u2:a1:v3:L1';
    expect(await st.get('u1', k2)).toBeNull();
    expect(await st.del('u1', k2)).toBe(false);
    expect(await st.list('u1')).toEqual([]);
    expect((await st.list('u2')).map((x) => x.key)).toEqual([k2]);
  });

  it('[BH-model-511][Q-S2] 만료 = 확정 · 30일 · 영역 없음 — 결재 중은 locked로 남기고 비교만', async () => {
    const c = { at: NOW - DAY, ver: 3 };
    expect(recoverState(c, { now: NOW, version: EDIT })).toBe('ok');
    expect(recoverState(c, { now: NOW, version: { ...EDIT, state: 'review' } })).toBe('locked');
    expect(recoverState(c, { now: NOW, version: { ...EDIT, state: 'confirmed' } })).toBe('expired');
    expect(recoverState({ at: NOW - DAY, ver: 2 }, { now: NOW, version: EDIT })).toBe('expired');
    expect(recoverState({ at: NOW - (RECOVER_DAYS + 1) * DAY, ver: 3 }, { now: NOW, version: EDIT })).toBe('expired');
    expect(recoverState(c, { now: NOW, version: null })).toBe('expired');
  });

  it('[BH-model-505][Q-S3] 서버본이 base와 다르면 changed', () => {
    const server = clone(base);
    server.entities[2]!.name = '상품(동료)';
    const c = { at: NOW, ver: 3, base };
    expect(recoverState(c, { now: NOW, version: EDIT, server: base })).toBe('ok');
    expect(recoverState(c, { now: NOW, version: EDIT, server })).toBe('changed');
  });

  it('[BH-model-511] purge(area)는 이 사용자 · 이 영역의 만료 사본만 지운다', async () => {
    const kv = memoryKv();
    let now = NOW - 40 * DAY;
    const old = createRecoverStore(kv, { now: () => now, loadId: 'OLD' });
    await old.save(input());
    now = NOW;
    const st = createRecoverStore(kv, { now: () => now, loadId: 'NEW' });
    await st.save(input());
    await st.save({ ...input(), area: 'a9' });
    await createRecoverStore(kv, { now: () => NOW - 40 * DAY, loadId: 'X' }).save(input({ user: 'u2' }));
    const n = await st.purge('u1', 'a1', () => EDIT);
    expect(n).toBe(1);
    expect((await st.list('u1')).map((x) => x.key).sort()).toEqual(['dbm-recover:u1:a1:v3:NEW', 'dbm-recover:u1:a9:v3:NEW']);
    expect(await st.list('u2')).toHaveLength(1);
  });

  it('[BH-model-506] rebase — 남은 항목 0이면 지우고 0, 아니면 n을 고친다', async () => {
    const st = createRecoverStore(memoryKv(), { now: () => NOW, loadId: 'L1' });
    const { key } = (await st.save(input())) as { key: string };
    expect(await st.rebase('u1', key, 1)).toBe(1);
    expect((await st.get('u1', key))!.n).toBe(1);
    expect(await st.rebase('u1', key, 0)).toBe(0);
    expect(await st.get('u1', key)).toBeNull();
  });
});

describe('IndexedDB 어댑터 · 지금 저장소 · 603 값', () => {
  it('[Q-S2] 원시 IndexedDB 어댑터 — 저장 · 읽기 · 목록 · 지우기 · ready', async () => {
    const g = globalThis as unknown as { IDBKeyRange?: unknown };
    const prev = g.IDBKeyRange;
    g.IDBKeyRange = { bound: (lower: string, upper: string) => ({ lower, upper }) };
    try {
      const st = createRecoverStore(idbKv(fakeIdb()), { now: () => NOW, loadId: 'I' });
      expect(await st.ready()).toBe(true);
      const base = sampleSnapshot();
      const copy = clone(base);
      copy.memos[0]!.text = '바뀜';
      const r = await st.save({ user: 'u1', area: 'a1', areaName: '인사관리', ver: 3, why: '연결 끊김', base, copy, update: new Uint8Array([9]) });
      expect(r).toEqual({ ok: true, key: 'dbm-recover:u1:a1:v3:I', n: 1 });
      expect((await st.list('u1', 'a1')).map((c) => c.n)).toEqual([1]);
      expect(await st.del('u1', 'dbm-recover:u1:a1:v3:I')).toBe(true);
      expect(await st.list('u1')).toEqual([]);
    } finally {
      g.IDBKeyRange = prev;
    }
  });

  it('[Q-S2] IndexedDB를 열 수 없으면(사생활 모드 · 없음) ready false · 저장 ok:false · 목록 빈 값', async () => {
    for (const kv of [idbKv(fakeIdb({ failOpen: true })), idbKv(undefined)]) {
      const st = createRecoverStore(kv, { now: () => NOW, loadId: 'I' });
      expect(await st.ready()).toBe(false);
      const base = sampleSnapshot();
      const copy = clone(base);
      copy.memos = [];
      expect(await st.save({ user: 'u1', area: 'a1', areaName: '', ver: 3, why: '', base, copy, update: new Uint8Array() })).toEqual({ ok: false, why: 'fail' });
      expect(await st.list('u1')).toEqual([]);
      expect(await st.get('u1', 'dbm-recover:u1:a1:v3:I')).toBeNull();
      expect(await st.del('u1', 'dbm-recover:u1:a1:v3:I')).toBe(false);
    }
  });

  it('[ERD-C] installRecoverStore로 바꿔 끼우고 되돌린다', () => {
    const mine = createRecoverStore(memoryKv());
    const back = installRecoverStore(mine);
    expect(recoverStore()).toBe(mine);
    back();
    expect(recoverStore()).not.toBe(mine);
  });

  it('[BH-model-509] 603 꽂는 자리 — 이 탭 보관(kept) + 이 버전의 다른 보관본 수', () => {
    const s = { conn: 'online' as const, save: { kind: 'ok' as const, at: null, why: null, retry: false }, readOnly: null, lock: null, kept: true, unsaved: 1, others: [] };
    expect(confirmSaveOf(s, 2).localCopies).toBe(3);
    expect(confirmSaveOf({ ...s, kept: false }).localCopies).toBe(0);
  });
});

describe('항목 3자 비교 · 종속 규칙', () => {
  it('[BH-model-506][BH-model-524][Q-S3] 보관본이 바꾼 것만 · 서버에 이미 같은 값은 뺌 · 양쪽 다 바뀜은 기본 해제', () => {
    const base = sampleSnapshot();
    const copy = clone(base);
    copy.entities[0]!.desc = '보관본 설명';
    copy.entities[2]!.name = '상품(내 것)';
    copy.memos[0]!.text = '메모(보관본)';
    const server = clone(base);
    server.entities[2]!.name = '상품(동료)';
    server.memos[0]!.text = '메모(보관본)'; // 서버에 이미 같은 값
    const rows = compareRows(base, copy, server);
    expect(rows.map((r) => r.key).sort()).toEqual(['E:e-cust', 'E:e-prod']);
    const prod = rows.find((r) => r.key === 'E:e-prod')!;
    expect(prod.both).toBe(true);
    expect(prod.nowName).toBe('상품(동료)');
    expect(defaultKeys(rows)).toEqual(['E:e-cust']);
  });

  it('[BH-model-524][BH-model-506] 새 엔터티 행을 빼면 딸린 속성 · 배치 · 관계 행도 빠지고 이유가 붙는다', () => {
    const base = sampleSnapshot();
    const copy = clone(base);
    copy.entities.push({ id: 'e-new', name: '배송', phys: 'DLV', desc: '', ref: null, imp: null, attrs: [{ id: 'a-dno', name: '배송번호', phys: 'DLV_NO', type: 'V', len: 10, scale: null, pk: true, nn: true, dom: null, desc: '', imp: null }] });
    copy.relations.push({ id: 'r-od', from: 'e-ord', to: 'e-new', kind: 'nonid', name: '배송하다', card: '0n', opt: 'must', onDelete: 'none', imp: null, fk: [] });
    copy.views[0]!.pos.push({ entity: 'e-new', x: 800, y: 40 });
    const rows = compareRows(base, copy, base);
    expect(rows.map((r) => r.key).sort()).toEqual(['A:e-new:a-dno', 'E:e-new', 'P:all:e-new', 'R:r-od']);
    const all = defaultKeys(rows);
    expect(all).toHaveLength(4);
    const p = pickRows(rows, all.filter((k) => k !== 'E:e-new'));
    expect(p.keys).toEqual([]);
    expect(p.dropped.sort()).toEqual(['A:e-new:a-dno', 'P:all:e-new', 'R:r-od']);
    expect(p.notes['A:e-new:a-dno']).toContain('배송');
  });

  it('[BH-model-506] 지우는 엔터티와 그 관계 — 엔터티를 남기면 관계도 남고, 둘 다 고르면 함께 간다', () => {
    const base = sampleSnapshot();
    const copy = clone(base);
    copy.entities = copy.entities.filter((e) => e.id !== 'e-ord');
    copy.relations = [];
    copy.views[0]!.pos = copy.views[0]!.pos.filter((p) => p.entity !== 'e-ord');
    const rows = compareRows(base, copy, base);
    // 속성 · 배치 행은 엔터티 지움에 포함(따로 행 없음)
    expect(rows.map((r) => r.key).sort()).toEqual(['E:e-ord', 'R:r-co']);
    expect(pickRows(rows, ['E:e-ord']).keys.sort()).toEqual(['E:e-ord', 'R:r-co']);
    const onlyRel = pickRows(rows, ['R:r-co']);
    expect(onlyRel.keys).toEqual([]);
    expect(pickRows(rows, ['R:r-co'], { lone: ['R:r-co'] }).keys).toEqual(['R:r-co']);
  });

  it('[F-034] FK 표시 떼기 + 물리명 변경이 섞인 행은 함께 강제 선택', () => {
    const base = sampleSnapshot();
    const copy = clone(base);
    copy.relations[0]!.fk = [];
    copy.entities[1]!.attrs[1]!.phys = 'CUST_NO_OLD';
    const rows = compareRows(base, copy, base);
    expect(rows.map((r) => r.key).sort()).toEqual(['A:e-ord:a-ocno', 'R:r-co']);
    const p = pickRows(rows, ['A:e-ord:a-ocno']);
    expect(p.keys.sort()).toEqual(['A:e-ord:a-ocno', 'R:r-co']);
    expect(p.forced).toEqual(['R:r-co']);
    expect(pickRows(rows, ['R:r-co']).keys.sort()).toEqual(['A:e-ord:a-ocno', 'R:r-co']);
  });

  it('[F-034] 복합 PK 맞바꿈 뒤 부분 적용해도 FK 연결은 살아 있는 속성만 가리킨다', () => {
    const base = sampleSnapshot();
    base.entities[0]!.attrs[1]!.pk = true; // 복합 PK(고객번호 · 고객명)
    const copy = clone(base);
    copy.entities[0]!.attrs[0]!.pk = false; // 맞바꿈: 고객번호 PK 해제
    copy.relations[0]!.fk = [{ child: 'a-ocno', parent: 'a-cnm' }];
    const rows = compareRows(base, copy, base);
    const p = pickRows(rows, ['A:e-cust:a-cno']);
    expect(p.keys.sort()).toEqual(['A:e-cust:a-cno', 'R:r-co']);
    const doc = fromSnapshot(base);
    applyRows(doc, rows, p.keys, { by: 'u1' });
    const s = liveItems(doc);
    const parentIds = new Set(s.entities[0]!.attrs.map((a) => a.id));
    expect(s.relations[0]!.fk).toEqual([{ child: 'a-ocno', parent: 'a-cnm' }]);
    expect(s.relations[0]!.fk.every((f) => parentIds.has(f.parent))).toBe(true);
    expect(s.entities[0]!.attrs.find((a) => a.id === 'a-cno')!.pk).toBe(false);
  });

  it('[BH-model-506][Q-S3] 적용 = 고른 행만 갱신 1회 · 지움은 제자리 지움(del 표시)', () => {
    const base = sampleSnapshot();
    const copy = clone(base);
    copy.entities[0]!.desc = '보관본 설명';
    copy.entities[2]!.name = '상품(내 것)';
    copy.entities.push({ id: 'e-new', name: '배송', phys: 'DLV', desc: '', ref: null, imp: null, attrs: [{ id: 'a-dno', name: '배송번호', phys: 'DLV_NO', type: 'V', len: 10, scale: null, pk: true, nn: true, dom: null, desc: '', imp: null }] });
    copy.memos = [];
    const doc = fromSnapshot(base);
    const rows = compareRows(base, copy, liveItems(doc));
    let updates = 0;
    doc.on('update', () => (updates += 1));
    const keys = ['E:e-cust', 'E:e-new', 'A:e-new:a-dno', 'M:m-1'];
    const r = applyRows(doc, rows, keys, { by: 'u1' });
    expect(updates).toBe(1);
    expect(r.done.sort()).toEqual([...keys].sort());
    const s = liveItems(doc);
    expect(s.entities.find((e) => e.id === 'e-cust')!.desc).toBe('보관본 설명');
    expect(s.entities.find((e) => e.id === 'e-prod')!.name).toBe('상품'); // 고르지 않은 행은 그대로
    expect(s.entities.find((e) => e.id === 'e-new')!.attrs.map((a) => a.id)).toEqual(['a-dno']);
    expect(s.memos).toEqual([]);
    // 맵에서 지우지 않는다(제자리 지움)
    expect(doc.getMap('memos').has('m-1')).toBe(true);
  });

  it('[BH-model-506] 대상이 없어진 행(서버에서 엔터티를 지움)은 적용하지 않는다', () => {
    const base = sampleSnapshot();
    const copy = clone(base);
    copy.entities[1]!.attrs[0]!.name = '주문번호(바뀜)';
    const doc = fromSnapshot(base);
    deleteEntity(doc, 'e-ord', { by: 'u2' });
    const rows = compareRows(base, copy, liveItems(doc));
    expect(rows[0]!.dead).toBe(true);
    expect(defaultKeys(rows)).toEqual([]);
    expect(applyRows(doc, rows, ['A:e-ord:a-ono'], { by: 'u1' }).done).toEqual([]);
  });

  it('[ERD-08] 항목 키 — E · A · R · P · M · V', () => {
    const it0 = docItems(sampleSnapshot());
    expect(Object.keys(it0).sort()).toEqual(['A:e-cust:a-amt', 'A:e-cust:a-cnm', 'A:e-cust:a-cno', 'A:e-ord:a-ocno', 'A:e-ord:a-ono', 'E:e-cust', 'E:e-ord', 'E:e-prod', 'M:m-1', 'P:all:e-cust', 'P:all:e-ord', 'R:r-co', 'V:all']);
  });
});

describe('지운 항목 묶음', () => {
  const twoGroups = () => {
    const doc = fromSnapshot(sampleSnapshot());
    deleteEntity(doc, 'e-prod', { by: 'u1', at: '2026-12-08T01:00:00.000Z', grp: 'g1' });
    deleteEntity(doc, 'e-cust', { by: 'u2', at: '2026-12-08T02:00:00.000Z', grp: 'g2' });
    return doc;
  };
  it('[BH-model-514][W-2] grp로 묶은 목록 — 최근 순 · 대표 이름 · 개수 · 지운 사람(나 · 접속자 이름 · 다른 사용자)', () => {
    const g = delGroups(twoGroups(), { me: 'u1', names: () => undefined });
    expect(g.map((x) => x.grp)).toEqual(['g2', 'g1']);
    expect(g[0]).toMatchObject({ label: '엔터티 삭제 · 고객', byName: '다른 사용자', n: { E: 1, A: 0, R: 1, M: 0, V: 0 } });
    expect(g[1]).toMatchObject({ label: '엔터티 삭제 · 상품', byName: '나' });
    expect(delGroups(twoGroups(), { me: 'u1', names: (id) => (id === 'u2' ? '박설계' : undefined) })[0]!.byName).toBe('박설계');
    expect(delGroups(fromSnapshot(sampleSnapshot()), { me: 'u1' })).toEqual([]);
  });

  it('[BH-model-515][W-2] 되살리기 = 같은 id · 갱신 1회 · 끝이 지워진 관계는 kept로 남김', () => {
    const doc = twoGroups();
    // 관계 r-co는 g2(고객)와 함께 지워졌다. 주문도 따로 지우면 g2 되살릴 때 관계 끝이 없다
    deleteEntity(doc, 'e-ord', { by: 'u1', grp: 'g3' });
    let n = 0;
    doc.on('update', () => (n += 1));
    const r = restoreTrash(doc, 'g2', 'L');
    expect(n).toBe(1);
    expect(r.restored).toEqual(['e-cust']);
    expect(r.kept).toEqual([{ id: 'r-co', kind: 'relation', reason: 'end-deleted' }]);
    expect(liveItems(doc).entities.map((e) => e.id)).toContain('e-cust');
    expect((entitiesMap(doc).get('e-cust') as Y.Map<unknown>).get('id')).toBe('e-cust');
  });
});

describe('작업본 시점 포트(가짜)', () => {
  it('[BH-model-519][W-4] 목록 = 종류 · 수 · 시각 · 사람 + 끝에 확정본', async () => {
    const snap = sampleSnapshot();
    const port = memoryCheckpointPort([
      { id: 'c1', kind: 'before_import', at: '2026-12-08T01:00:00.000Z', by: 'u1', byName: '김모델', label: '엑셀 가져오기 직전', doc: snap },
      { id: 'c0', kind: 'confirmed', at: null, by: null, byName: null, label: 'v2 확정본', doc: snap },
    ]);
    const L = await port.list('a1', 3);
    expect(L.map((c) => c.kindLabel)).toEqual(['가져오기 직전', 'v2 확정본']);
    expect(L[0]!.n).toEqual({ E: 3, A: 5, R: 1 });
    expect((await port.get('a1', 3, 'c1'))!.label).toBe('엑셀 가져오기 직전');
    expect(await port.get('a1', 3, 'nope')).toBeNull();
  });

  it('[BH-model-520][BH-model-521][W-5] 시점 비교 행 = 되살아남 · 지운 항목으로 · 값 되돌림 — 고른 것만 되돌린다', async () => {
    const cp = sampleSnapshot();
    const doc = fromSnapshot(cp);
    deleteEntity(doc, 'e-prod', { by: 'u1', grp: 'gx' });
    const t = doc.getMap('entities').get('e-cust') as Y.Map<unknown>;
    doc.transact(() => t.set('name', '고객(지금)'));
    doc.transact(() => {
      const ys = toSnapshot(doc);
      void ys;
    });
    const port = memoryCheckpointPort([{ id: 'c1', kind: 'daily_first', at: '2026-12-08T01:00:00.000Z', by: 'u1', byName: '김모델', label: '하루 첫 저장', doc: cp }]);
    const got = (await port.get('a1', 3, 'c1'))!;
    const { rows } = historyCompare(got, doc, 'u1');
    expect(rows.map((r) => [r.key, r.op])).toEqual(expect.arrayContaining([['E:e-cust', 'mod'], ['E:e-prod', 'add']]));
    const r = await port.restore({ area: 'a1', ver: 3, cp: got, baseSeq: 0, keys: ['E:e-prod'], doc, by: 'u1' });
    expect(r).toEqual({ ok: true, n: 1 });
    const s = liveItems(doc);
    expect(s.entities.map((e) => e.id)).toContain('e-prod');
    expect(s.entities.find((e) => e.id === 'e-cust')!.name).toBe('고객(지금)');
    expect(port.restored).toEqual([{ keys: ['E:e-prod'], all: false }]);
  });
});

describe('복구 비교 — 새 메모(G6F09 · BH-login-018)', () => {
  it('[BH-login-018] 연결 끊김 중 전체 보기에 쓴 새 메모 — 전체 보기(all)는 늘 있으니 ‘대상 없음’이 아니고 기본으로 골라진다', () => {
    const base = sampleSnapshot({ views: [], memos: [] });
    const copy = sampleSnapshot({ views: [], memos: [{ id: 'm-new', text: '끊김 중 메모', view: 'all', x: 300, y: 200, imp: null }] });
    const rows = compareRows(liveItems(fromSnapshot(base)), liveItems(fromSnapshot(copy)), liveItems(fromSnapshot(base)));
    const m = rows.find((r) => r.key === 'M:m-new')!;
    expect(m.op).toBe('add');
    expect(m.dead, '전체 보기 메모는 대상 없음이 아님').toBe(false);
    expect(defaultKeys(rows)).toContain('M:m-new');
  });
  it('[BH-login-018] 지워진 사용자 보기에 붙은 새 메모는 여전히 ‘대상 없음’', () => {
    const base = sampleSnapshot({ views: [], memos: [] });
    const copy = sampleSnapshot({ views: [], memos: [{ id: 'm-gone', text: '없는 보기', view: 'v-gone', x: 1, y: 1, imp: null }] });
    const rows = compareRows(liveItems(fromSnapshot(base)), liveItems(fromSnapshot(copy)), liveItems(fromSnapshot(base)));
    expect(rows.find((r) => r.key === 'M:m-gone')!.dead).toBe(true);
  });
});
