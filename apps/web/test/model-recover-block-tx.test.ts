// T-P2-604f 수정 4 — 복구 사본 공유 막힘 표식(D-066)의 해제가 다른 탭의 새 표식을 지우지 않음(TP2604f-R3-01 · R2-01).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RECOVER_BLOCK_PREFIX, createRecoverStore, idbKv, recoveryKey } from '../src/pages/model/recover/store';
import { releaseIfServerEdit } from '../src/pages/model-confirm/hiddenGate';
import type { ModelVersionList } from '../src/pages/model-confirm/modelVersionsPort';
import { sampleSnapshot } from './modelFixtures';
import { ver } from './modelVersionsServer';

/**
 * 원시 IndexedDB 흉내 — 실제처럼 트랜잭션을 만든 순서대로 하나씩 실행한다(같은 저장소를 쓰는 트랜잭션은 겹쳐 돌지 않음).
 * 요청 결과는 onsuccess로 돌려주고, 트랜잭션 안에서 요청이 더 없으면 완료(oncomplete). 여러 탭 = 같은 흉내를 연 idbKv 여럿.
 * fake-indexeddb는 의존을 늘려야 해서(잠금 파일 — 계약 담당 범위) 쓰지 않는다.
 */
function serialIdb() {
  const data = new Map<string, unknown>();
  const log: string[] = [];
  let queue: Promise<void> = Promise.resolve();
  let seq = 0;
  const transaction = (_os: string, mode: IDBTransactionMode) => {
    const id = `${mode}#${(seq += 1)}`;
    const t: Record<string, unknown> & { oncomplete?: () => void } = {};
    let pending = 0;
    let started = false;
    let ended = false;
    const waiting: Array<() => void> = [];
    let release!: () => void;
    const done = new Promise<void>((r) => (release = r));
    const finishIfIdle = () =>
      queueMicrotask(() => {
        if (pending || ended) return;
        ended = true;
        log.push(`end:${id}`);
        t.oncomplete?.();
        release();
      });
    const req = <T,>(name: string, fn: () => T) => {
      const r: Record<string, unknown> & { onsuccess?: () => void } = {};
      pending += 1;
      const run = () => {
        log.push(`${name}:${id}`);
        r.result = fn();
        pending -= 1;
        r.onsuccess?.();
        finishIfIdle();
      };
      if (started) queueMicrotask(run);
      else waiting.push(run);
      return r as unknown as IDBRequest<T>;
    };
    const store = {
      get: (k: string) => req('get', () => structuredClone(data.get(k))),
      put: (v: unknown, k: string) => req('put', () => void data.set(k, structuredClone(v))),
      delete: (k: string) => req('delete', () => void data.delete(k)),
      getAllKeys: (range: { lower: string; upper: string }) => req('keys', () => [...data.keys()].filter((k) => k >= range.lower && k <= range.upper)),
    };
    t.objectStore = () => store;
    const prev = queue;
    queue = queue.then(() => done);
    void prev.then(() => {
      started = true;
      log.push(`start:${id}`);
      waiting.splice(0).forEach((run) => queueMicrotask(run));
      if (!pending) finishIfIdle();
    });
    return t;
  };
  const db = { createObjectStore: () => undefined, transaction };
  const factory = {
    open: () => {
      const r: Record<string, unknown> & { onupgradeneeded?: () => void; onsuccess?: () => void } = {};
      queueMicrotask(() => {
        r.result = db;
        r.onupgradeneeded?.();
        r.onsuccess?.();
      });
      return r;
    },
  } as unknown as IDBFactory;
  return { factory, data, log };
}

/** jsdom에는 IDBKeyRange가 없다 — 흉내의 getAllKeys가 읽는 모양(lower · upper)으로 */
const g = globalThis as unknown as { IDBKeyRange?: unknown };
const prevRange = g.IDBKeyRange;
beforeAll(() => {
  g.IDBKeyRange = { bound: (lower: string, upper: string) => ({ lower, upper }) };
});
afterAll(() => {
  g.IDBKeyRange = prevRange;
});

const AREA = 'a1';
const MARK = `${RECOVER_BLOCK_PREFIX}tmod:${AREA}:v3`;
const list = (state: 'edit' | 'review') => ({ items: [ver({ ver: 3, state, snapshot: null, docId: null })] }) as unknown as ModelVersionList;

/** 두 탭(같은 IndexedDB) — 시각은 각자 정해 준다 */
async function twoTabs() {
  const idb = serialIdb();
  const clock = { a: 0, b: 0 };
  const tabA = createRecoverStore(idbKv(idb.factory), { loadId: 'TA', now: () => clock.a });
  const tabB = createRecoverStore(idbKv(idb.factory), { loadId: 'TB', now: () => clock.b });
  const base = sampleSnapshot();
  const k3 = recoveryKey('tmod', AREA, 3, 'OLD1');
  const memo = { id: 'm-old', text: '예전 보관', view: null, x: 0, y: 0, imp: null };
  expect((await tabA.save({ user: 'tmod', area: AREA, areaName: '인사관리', ver: 3, why: '연결 끊김', base, copy: { ...base, memos: [...base.memos, memo] }, update: new Uint8Array([1]), key: k3 })).ok).toBe(true);
  // 처음 거부 — 탭 B가 1000에 표식을 씀(탭 A에는 메모리 막힘 없음)
  clock.b = 1000;
  expect(await tabB.block('tmod', AREA, 3)).toBe(true);
  const markAt = () => (idb.data.get(MARK) as { at?: number } | undefined)?.at;
  return { idb, clock, tabA, tabB, k3, markAt };
}

describe('공유 막힘 표식 해제 — 조회 · 시각 비교 · 조건부 삭제는 readwrite 트랜잭션 하나(TP2604f-R3-01)', () => {
  it('[TP2604f-R3-01][D-066] ① 탭 A 해제 트랜잭션 진행 중 탭 B가 새 표식을 쓰면 새 표식은 남는다(사본 계속 막힘)', async () => {
    const t = await twoTabs();
    t.idb.log.length = 0;
    // 탭 A: 2000에 보낸 edit 응답으로 해제 시작 · 같은 순간 탭 B: 재제출 뒤 다시 거부(3000)
    t.clock.b = 3000;
    const pA = t.tabA.unblock('tmod', AREA, 3, 2000);
    const pB = t.tabB.block('tmod', AREA, 3);
    await Promise.all([pA, pB]);
    expect(t.markAt()).toBe(3000);
    // 탭 A의 조회와 삭제 사이에 탭 B의 쓰기가 끼지 않음 — 한 트랜잭션(readwrite) 안에서 조회 · 삭제
    const ends = t.idb.log.filter((l) => l.startsWith('end:'));
    const aTx = t.idb.log.find((l) => l.startsWith('get:'))?.split(':')[1] ?? '';
    expect(aTx.startsWith('readwrite')).toBe(true);
    expect(t.idb.log.filter((l) => l.endsWith(`:${aTx}`)).map((l) => l.split(':')[0])).toEqual(['start', 'get', 'delete', 'end']);
    expect(ends).toHaveLength(2);
    const fresh = createRecoverStore(idbKv(t.idb.factory), { loadId: 'TC' });
    expect(await fresh.list('tmod', AREA)).toEqual([]);
    expect(await fresh.get('tmod', t.k3)).toBeNull();
  });

  it('[TP2604f-R3-01] 탭 B의 새 표식이 먼저 들어가면 해제가 비교에서 멈춘다 · 같은 ms 표식도 지우지 않는다', async () => {
    const t = await twoTabs();
    t.clock.b = 3000;
    const pB = t.tabB.block('tmod', AREA, 3);
    const pA = t.tabA.unblock('tmod', AREA, 3, 2000);
    await Promise.all([pA, pB]);
    expect(t.markAt()).toBe(3000);
    await t.tabA.unblock('tmod', AREA, 3, 3000);
    expect(t.markAt()).toBe(3000);
  });
});

describe('해제 근거 = 표식보다 뒤에 보낸 edit 요청(TP2604f-R2-01 남은 부분)', () => {
  it('[TP2604f-R2-01] ② edit 요청을 보낸 뒤 기록된 표식은 그 응답으로 지우지 않는다', async () => {
    const t = await twoTabs();
    let now = 2000;
    const fetchList = async () => {
      // 요청을 보낸(2000) 뒤 탭 B가 다시 거부(2500) — 그 뒤 서버가 edit이라 답해도(재제출 전 판정) 새 표식은 남는다
      t.clock.b = 2500;
      await t.tabB.block('tmod', AREA, 3);
      now = 2600;
      return list('edit');
    };
    expect(await releaseIfServerEdit(fetchList, t.tabA, 'tmod', AREA, 3, () => now)).toBe(false);
    expect(t.markAt()).toBe(2500);
    expect(await createRecoverStore(idbKv(t.idb.factory), { loadId: 'TC' }).list('tmod', AREA)).toEqual([]);
  });

  it('[TP2604f-R2-01] ③ 요청 전 표식 + 새 edit 응답이면 지워지고 사본이 다시 읽힌다', async () => {
    const t = await twoTabs();
    expect(await releaseIfServerEdit(async () => list('edit'), t.tabA, 'tmod', AREA, 3, () => 2000)).toBe(true);
    expect(t.idb.data.has(MARK)).toBe(false);
    expect((await createRecoverStore(idbKv(t.idb.factory), { loadId: 'TC' }).list('tmod', AREA)).map((c) => c.key)).toEqual([t.k3]);
  });
});
