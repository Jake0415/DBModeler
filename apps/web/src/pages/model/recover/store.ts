/**
 * 복구 사본 저장소(T-P2-406r — Q-S2 · ERD-C · ERD-08 · 목업 app.js 1970 ~ 2019).
 * - 서버가 확인하지 않은 편집을 이 브라우저(IndexedDB `neodb-recover`)에 보관한다 — 목업의 localStorage 대신 Q-S2의 IndexedDB. 서버 보관 없음(설계상 브라우저만).
 * - 키 = `dbm-recover:<사용자 id>:<영역 id>:v<버전>:<열기 id>`(목업 recoveryKey 1978). 다른 사용자의 사본은 읽지도 지우지도 않는다(키 접두사 + 값의 user 둘 다 본다).
 * - 만료 = 그 버전 확정 · 30일(RECOVER_DAYS) · 영역 없음. 결재 중(검토) 버전의 사본은 locked — 남기고 비교만.
 * - 바뀐 항목이 0이면 만들지 않는다(F-031). 저장 실패(쿼터 · 사생활 모드 · IndexedDB 없음)는 예외 없이 {ok:false}.
 * - 의존을 늘리지 않는다(확인 필요 7): 원시 IndexedDB를 얇게 감싼 어댑터 + 시험용 메모리 어댑터.
 */
import type { Snapshot } from '@neodb/model-doc';
import { countChanged, docItems, keptCount } from './items';
import type { LiveItems } from '@neodb/model-doc';

export const RECOVER_DAYS = 30;
export const RECOVER_PREFIX = 'dbm-recover:';
const DAY = 864e5;

export const recoveryKey = (user: string, area: string, ver: number, loadId: string): string => `${RECOVER_PREFIX}${user}:${area}:v${ver}:${loadId}`;
const userPrefix = (user: string) => `${RECOVER_PREFIX}${user}:`;
/** 열람 거부 표식(D-066) — 사본 키 접두와 겹치지 않는 별도 접두(목록 · 만료 정리에 섞이지 않음) */
export const RECOVER_BLOCK_PREFIX = 'dbm-recover-block:';
const blockKey = (user: string, area: string, ver: number) => `${RECOVER_BLOCK_PREFIX}${user}:${area}:v${ver}`;

/** 보관본 값 — base = 보관 시작 때 서버본 · copy = 보관본(base + 떼어 둔 편집) · update = 떼어 둔 Yjs 갱신 바이트(기록용 — 자동 재전송 없음, D-040 ②) */
export interface RecoverCopy {
  v: 1;
  key: string;
  user: string;
  area: string;
  areaName: string;
  ver: number;
  /** 보관한 시각(ms) */
  at: number;
  /** 보관 이유(저장 상태 문구 그대로 — ‘연결 끊김’ · ‘서버 저장 실패’ · ‘버전 잠김’ · ‘이동 전 보관’ …) */
  why: string;
  /** 보관할 때 바뀐 항목 수(띠 숫자는 열 때 지금 서버본과 다시 센다 — 524) */
  n: number;
  base: Snapshot;
  copy: Snapshot;
  update: Uint8Array;
  /** 미확인 편집이 잡은 항목 키 — 기준본과 값이 같아도 비교에 보인다(TP2406r2-01). 예전 사본은 없음 */
  touched?: string[];
}
export interface SaveInput {
  user: string;
  area: string;
  areaName: string;
  ver: number;
  why: string;
  base: Snapshot;
  copy: Snapshot;
  update: Uint8Array;
  /** 미확인 편집이 잡은 항목 키(TP2406r2-01) */
  touched?: string[];
  /** 같은 탭이 이미 만든 키(덮어쓰기) — 없으면 이 탭의 열기 id로 */
  key?: string;
}
export type SaveResult = { ok: true; key: string; n: number } | { ok: false; why: 'empty' | 'fail' };

/** 키-값 어댑터 — 실패하면 던진다(저장소가 잡아 ok:false로) */
export interface KvAdapter {
  get(key: string): Promise<unknown>;
  put(key: string, value: unknown): Promise<void>;
  del(key: string): Promise<void>;
  keys(prefix: string): Promise<string[]>;
  /**
   * 조회 → when(값) → 참이면 삭제를 한 번에(IndexedDB = readwrite 트랜잭션 하나 — 그 사이 다른 탭의 쓰기가 끼지 않음). 결과 = 지웠나.
   * 공유 막힘 표식 해제용(TP2604f-R3-01): 비교와 삭제가 따로면 그 사이 다른 탭이 쓴 새 표식까지 지운다.
   */
  delIf(key: string, when: (value: unknown) => boolean): Promise<boolean>;
}

/** 시험 · IndexedDB가 없을 때의 메모리 어댑터 — fail = 다음 쓰기부터 실패(쿼터 흉내) */
export function memoryKv(): KvAdapter & { fail: boolean; data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  const kv = {
    fail: false,
    data,
    async get(k: string) {
      return data.get(k);
    },
    async put(k: string, v: unknown) {
      if (kv.fail) throw new Error('quota');
      data.set(k, structuredClone(v));
    },
    async del(k: string) {
      if (kv.fail) throw new Error('quota');
      data.delete(k);
    },
    async keys(prefix: string) {
      return [...data.keys()].filter((k) => k.startsWith(prefix));
    },
    /** 조회 · 판정 · 삭제가 await 없이 이어져 다른 쓰기가 끼지 않는다 */
    async delIf(k: string, when: (value: unknown) => boolean) {
      if (kv.fail) throw new Error('quota');
      if (!when(data.get(k))) return false;
      data.delete(k);
      return true;
    },
  };
  return kv;
}

const DB = 'neodb-recover';
const OS = 'copies';
/** 원시 IndexedDB 어댑터(저장소 하나 · 키 = 복구 사본 키). 열 수 없으면(사생활 모드 · 없음) 모든 호출이 던진다 */
export function idbKv(idb: IDBFactory | undefined = typeof indexedDB === 'undefined' ? undefined : indexedDB): KvAdapter {
  let dbp: Promise<IDBDatabase> | null = null;
  const open = () =>
    (dbp ??= new Promise<IDBDatabase>((res, rej) => {
      if (!idb) return rej(new Error('indexedDB 없음'));
      const r = idb.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(OS);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error ?? new Error('indexedDB 열기 실패'));
    }).catch((e: unknown) => {
      dbp = null;
      throw e;
    }));
  const run = <T,>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) =>
    open().then(
      (db) =>
        new Promise<T>((res, rej) => {
          const tx = db.transaction(OS, mode);
          const q = fn(tx.objectStore(OS));
          tx.oncomplete = () => res(q.result);
          tx.onerror = tx.onabort = () => rej(tx.error ?? new Error('indexedDB 쓰기 실패'));
        }),
    );
  return {
    get: (k) => run('readonly', (s) => s.get(k)),
    put: (k, v) => run('readwrite', (s) => s.put(v, k)).then(() => undefined),
    del: (k) => run('readwrite', (s) => s.delete(k)).then(() => undefined),
    keys: (prefix) => run('readonly', (s) => s.getAllKeys(IDBKeyRange.bound(prefix, `${prefix}￿`))).then((ks) => ks.map(String)),
    // 한 readwrite 트랜잭션 안에서 get → 판정 → delete(조회 결과 콜백에서 같은 트랜잭션에 삭제 요청을 붙인다 — 트랜잭션이 끝나기 전).
    // 같은 저장소의 다른 readwrite 트랜잭션(다른 탭의 표식 쓰기)은 이 트랜잭션 앞이나 뒤에만 실행된다
    delIf: (k, when) =>
      open().then(
        (db) =>
          new Promise<boolean>((res, rej) => {
            const tx = db.transaction(OS, 'readwrite');
            const s = tx.objectStore(OS);
            let gone = false;
            const q = s.get(k);
            q.onsuccess = () => {
              if (!when(q.result)) return;
              s.delete(k);
              gone = true;
            };
            tx.oncomplete = () => res(gone);
            tx.onerror = tx.onabort = () => rej(tx.error ?? new Error('indexedDB 쓰기 실패'));
          }),
      ),
  };
}

export type RecoverStateName = 'ok' | 'changed' | 'locked' | 'expired';
export interface VersionInfo {
  ver: number;
  state: 'edit' | 'review' | 'confirmed';
  baseVer: number | null;
}
/**
 * 보관본 상태(목업 recState 2009 ~ 2014) — expired(그 버전 확정 · 30일 · 영역 없음) · locked(결재 중 — 비교만) · changed(서버본이 base와 다름 — 비교 먼저) · ok(바로 적용 가능).
 * version = 이 영역의 지금 작업 버전(없으면 영역 없음). server = 지금 서버본(없으면 changed 판정을 하지 않음)
 */
export function recoverState(c: { at: number; ver: number; base?: Snapshot }, ctx: { now: number; version: VersionInfo | null; server?: LiveItems }): RecoverStateName {
  const v = ctx.version;
  if (!v) return 'expired';
  // 만료는 근거가 있을 때만(TP2406r-04): 보관 기간 지남 · 그 버전이 확정됨(확정 기준 버전 이하 · 지금 버전이 확정본)
  if (ctx.now - c.at > RECOVER_DAYS * DAY) return 'expired';
  if ((v.baseVer !== null && c.ver <= v.baseVer) || (c.ver === v.ver && v.state === 'confirmed')) return 'expired';
  // 다른 버전이고 확정 여부를 모르면 남긴다 — 비교만
  if (c.ver !== v.ver || v.state !== 'edit') return 'locked';
  if (ctx.server && c.base && countChanged(docItems(c.base), docItems(ctx.server)) > 0) return 'changed';
  return 'ok';
}

const okCopy = (v: unknown, user: string, key: string): v is RecoverCopy => {
  if (!v || typeof v !== 'object') return false;
  const x = v as Partial<RecoverCopy>;
  return x.v === 1 && x.user === user && x.key === key && typeof x.area === 'string' && Number.isInteger(x.ver) && typeof x.at === 'number' && !!x.base && !!x.copy && Array.isArray(x.base.entities) && Array.isArray(x.copy.entities);
};

export interface RecoverStore {
  readonly loadId: string;
  /** 저장소를 쓸 수 있나(IndexedDB 열기 — 사생활 모드 · 없음이면 false) */
  ready(): Promise<boolean>;
  save(i: SaveInput): Promise<SaveResult>;
  get(user: string, key: string): Promise<RecoverCopy | null>;
  /** 이 사용자의 사본(영역을 주면 그 영역만) — 최근 순 */
  list(user: string, area?: string): Promise<RecoverCopy[]>;
  del(user: string, key: string): Promise<boolean>;
  /** 서버 저장이 확인된 항목을 뺀 뒤 남은 항목 수 — 0이면 지우고 0, 지우지 못하면 -1 */
  rebase(user: string, key: string, left: number): Promise<number>;
  /** 이 사용자 · 이 영역의 만료 사본을 지운 수(511) */
  purge(user: string, area: string, versionOf: (c: RecoverCopy) => VersionInfo | null): Promise<number>;
  /**
   * 열람 거부(review-hidden · D-066): 이 영역 · 버전 사본의 읽기(get · list)를 막는다 — 사본은 지우지 않는다(Q-S2 보관 그대로).
   * 이 탭은 부르는 즉시(동기) 막히고, 표식을 저장소에도 써서 다른 탭 · 새로 연 화면도 같은 판정. 결과 = 표식을 썼나
   */
  block(user: string, area: string, ver: number): Promise<boolean>;
  /** 이 영역 · 버전이 막힌 시각(이 탭 · 저장소 표식 중 늦은 것) — 막힘 없음 · 표식을 못 읽음 = null */
  blockedAt(user: string, area: string, ver: number): Promise<number | null>;
  /**
   * 편집 가능으로 돌아옴(반려 · 회수) — since(그 판정 근거인 서버 요청을 보낸 시각)보다 먼저 생긴 막힘만 푼다.
   * 그 요청 도중 · 뒤에 다시 막혔으면(재제출 뒤 거부) 그대로 둔다. 공유 표식은 조회 · 비교 · 삭제를 트랜잭션 하나로(kv.delIf — 다른 탭의 새 표식을 지우지 않음).
   * 직접 부르지 않는다 — 판정은 hiddenGate.releaseIfServerEdit 한 곳.
   */
  unblock(user: string, area: string, ver: number, since: number): Promise<void>;
}

export function createRecoverStore(kv: KvAdapter, opts: { now?: () => number; loadId?: string } = {}): RecoverStore {
  const now = opts.now ?? Date.now;
  const loadId = opts.loadId ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  /** 이 탭에서 막은 것(동기 판정) · 막은 시각 — 저장소 표식이 늦거나 실패해도 이 탭은 막힌다 */
  const blockedHere = new Map<string, number>();
  /** 저장소 표식이 생긴 시각 — 시각 없는 표식은 0(어떤 서버 응답보다 앞섬) · 표식 없음 undefined */
  const markAt = (m: unknown): number | undefined => (m === undefined ? undefined : typeof (m as { at?: unknown } | null)?.at === 'number' ? (m as { at: number }).at : 0);
  const isBlocked = async (c: RecoverCopy): Promise<boolean> => {
    const k = blockKey(c.user, c.area, c.ver);
    if (blockedHere.has(k)) return true;
    try {
      return (await kv.get(k)) !== undefined;
    } catch {
      return false;
    }
  };
  /** 저장소의 사본 그대로(막힘 판정 없음) — 만료 정리(purge)용 */
  const rawGet = async (user: string, key: string): Promise<RecoverCopy | null> => {
    if (!key.startsWith(userPrefix(user))) return null;
    try {
      const v = await kv.get(key);
      return okCopy(v, user, key) ? v : null;
    } catch {
      return null;
    }
  };
  const get = async (user: string, key: string): Promise<RecoverCopy | null> => {
    const v = await rawGet(user, key);
    return v && !(await isBlocked(v)) ? v : null;
  };
  const del = async (user: string, key: string): Promise<boolean> => {
    if (!key.startsWith(userPrefix(user))) return false;
    try {
      const v = await kv.get(key);
      if (v && typeof v === 'object' && (v as { user?: unknown }).user !== user) return false;
      await kv.del(key);
      return (await kv.get(key)) === undefined;
    } catch {
      return false;
    }
  };
  const list = async (user: string, area?: string, raw = false): Promise<RecoverCopy[]> => {
    let keys: string[] = [];
    try {
      keys = await kv.keys(area ? `${userPrefix(user)}${area}:` : userPrefix(user));
    } catch {
      return [];
    }
    const out: RecoverCopy[] = [];
    for (const k of keys) {
      const v = raw ? await rawGet(user, k) : await get(user, k);
      if (v) out.push(v);
    }
    return out.sort((a, b) => b.at - a.at);
  };
  let readyP: Promise<boolean> | null = null;
  return {
    loadId,
    ready: () =>
      (readyP ??= kv.keys(RECOVER_PREFIX).then(
        () => true,
        () => {
          readyP = null;
          return false;
        },
      )),
    async save(i) {
      const n = keptCount(docItems(i.base), docItems(i.copy), i.touched);
      if (!n) return { ok: false, why: 'empty' };
      const key = i.key ?? recoveryKey(i.user, i.area, i.ver, loadId);
      if (!key.startsWith(userPrefix(i.user))) return { ok: false, why: 'fail' };
      const v: RecoverCopy = { v: 1, key, user: i.user, area: i.area, areaName: i.areaName, ver: i.ver, at: now(), why: i.why, n, base: i.base, copy: i.copy, update: i.update, ...(i.touched?.length ? { touched: i.touched } : {}) };
      try {
        await kv.put(key, v);
        return (await kv.get(key)) === undefined ? { ok: false, why: 'fail' } : { ok: true, key, n };
      } catch {
        return { ok: false, why: 'fail' };
      }
    },
    get,
    list: (user, area) => list(user, area),
    del,
    async rebase(user, key, left) {
      if (left <= 0) return (await del(user, key)) ? 0 : -1;
      const v = await get(user, key);
      if (!v) return 0;
      try {
        await kv.put(key, { ...v, n: left });
      } catch {
        /* 숫자만 못 고침 — 사본은 그대로 */
      }
      return left;
    },
    async purge(user, area, versionOf) {
      let n = 0;
      for (const c of await list(user, area, true)) if (recoverState(c, { now: now(), version: versionOf(c) }) === 'expired' && (await del(user, c.key))) n += 1;
      return n;
    },
    async block(user, area, ver) {
      const k = blockKey(user, area, ver);
      const at = now();
      blockedHere.set(k, at);
      try {
        await kv.put(k, { at });
        return true;
      } catch {
        return false;
      }
    },
    async blockedAt(user, area, ver) {
      const k = blockKey(user, area, ver);
      const here = blockedHere.get(k);
      let shared: number | undefined;
      try {
        shared = markAt(await kv.get(k));
      } catch {
        shared = undefined;
      }
      if (here === undefined && shared === undefined) return null;
      return Math.max(here ?? 0, shared ?? 0);
    },
    async unblock(user, area, ver, since) {
      const k = blockKey(user, area, ver);
      const here = blockedHere.get(k);
      if (here !== undefined && here < since) blockedHere.delete(k);
      try {
        // 조회 · 시각 비교 · 삭제를 트랜잭션 하나로(TP2604f-R3-01) — 표식 시각 < 요청을 보낸 시각일 때만. 같은 ms는 지우지 않는다(보수적)
        await kv.delIf(k, (m) => {
          const at = markAt(m);
          return at !== undefined && at < since;
        });
      } catch {
        /* 표식이 남으면 다음 서버 응답 때 다시 판정한다 */
      }
    },
  };
}

/* ---------- 지금 쓰는 저장소 ---------- */
let current: RecoverStore | null = null;
/** 화면이 쓰는 저장소 — 기본 IndexedDB. 처음 부를 때 만든다 */
export const recoverStore = (): RecoverStore => (current ??= createRecoverStore(idbKv()));
/** 시험이 메모리 저장소를 끼운다 — 돌려준 함수로 원래대로 */
export function installRecoverStore(s: RecoverStore): () => void {
  const prev = current;
  current = s;
  return () => {
    current = prev;
  };
}
