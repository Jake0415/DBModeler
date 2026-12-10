/**
 * 406w 손잡이 → 복구 사본 저장소(T-P2-406r 할 일 2 — ERD-C · BH-model-030 · 032 ~ 035 · 130 · F-031 · D-040 ②).
 * 원칙(수정 1): 편집이 서버 ACK 또는 끝난 IndexedDB 쓰기로 증명되기 전에는 지우지도, 놓지도, ‘보관됨’이라 말하지도 않는다.
 * 판정(수정 4 · TP2406r-R3-01 — 화면 rev가 아니라 세션의 미확인 편집과 사본 내용으로):
 *   - confirmedAll(): 세션의 미확인 편집 0 — 사본을 지워도 되는 유일한 근거. 지우는 순간(직렬 큐에서 차례가 왔을 때) 다시 본다.
 *   - covered(): 저장소에 실제로 남아 있는 이 탭의 사본이 지금 화면 내용을 담고 있나. ‘보관됨’ · 이동 허용 · 닫기 경로 건너뛰기는 이것만 본다.
 * 규칙(T-P2-406r2 수정 1 · TP2406r2-01 — 경우를 더하지 않고 규칙을 바꿈): 서버 ACK를 받지 못한 편집이 하나라도 있으면 순변경과 상관없이
 *   (기준본 = 마지막으로 서버가 확인한 상태, 내용 = 지금 화면, 잡은 항목 = 미확인 편집이 건드린 항목 키)을 쓴다. 되돌림 편집(값이 기준본과 같아짐)도
 *   잡은 항목으로 남아, 남은 편집이 서버에서 실패하면 복구 비교가 그 항목을 보인다. 순변경 0 건너뛰기는 미확인 편집 0일 때만이다.
 *   잡은 항목 = 이 탭의 로컬 트랜잭션이 실제로 바꾼 항목 키(transaction.changed — itemKeysOfTx, 수정 3 · TP2406r2-R1-01 · R2-01) — 미확인 편집 0이 되면 비운다.
 *   잡은 항목도 없는 미확인 편집(드묾)만 이동이 서버 확인을 잠깐 기다리고, 그래도 안 되면 실패(null — 이동 안 함 · 확인 창, 수정 1 원칙).
 * 직렬 큐(수정 4 · R3-02): IndexedDB 쓰기 · 사본 삭제 · ACK 정리를 한 줄(queue)로 차례로. 쓰기 도중 ACK가 오면 정리를 그 뒤에 예약하고, 정리 차례에 미확인 편집을 다시 본다.
 * - 서버로 못 가는 상태(거부 · 잠김 · 저장 실패 · 끊김 중 편집 · 보관(parked))면 바로 보관한다. 온라인 ACK 대기도 PENDING_KEEP_MS 뒤 보관을 예약하고,
 *   세션이 닫히기 전(destroy)에 지금 화면을 담은 사본이 없으면 그 자리에서 떠서 쓴다.
 *   바뀐 항목이 0이면 만들지 않는다(F-031). 쓰기가 실패하면 markKept(false) + 실패 알림(‘저장 안 됨 · … 브라우저 보관도 실패’).
 * - 재연결 뒤 ACK로 서버 저장이 끝나면(미확인 0) 그 보관본을 지운다 — takeClear()가 결과(목업 setOffline 1738 꼬리).
 * - 거부된 편집을 저장소에서 다시 보내지 않는다(D-040 ②) — 되살림은 복구 띠 [비교] · [적용]뿐.
 */
import * as Y from 'yjs';
import { liveItems, toSnapshot, type LiveItems, type Snapshot } from '@neodb/model-doc';
import { LOCAL, type ModelSession, type SessionState } from '../collabPort';
import { docItems, itemKeysOfTx, keptCount } from './items';
import { recoveryKey, type RecoverStore } from './store';

export interface KeepCtx {
  store: RecoverStore;
  user: string;
  area: string;
  areaName: string;
  ver: number;
  /** 저장소 쓰기가 실패했을 때(한 번 알림) */
  onFail?(): void;
}
export interface Keeper {
  /** 이 탭이 쓰는 복구 사본 키(띠는 이것을 뺀다) */
  readonly key: string;
  /** 지금 보관할 것을 바로 쓴다(이동 · 탭 닫기 전) — 지금 화면을 담은 사본의 바뀐 항목 수(0 = 서버가 모두 확인함) · 실패 · 담지 못함이면 null */
  flush(why?: string): Promise<number | null>;
  /** 진행 중인 쓰기 · 지우기가 끝날 때까지 */
  settle(): Promise<void>;
  /** 마지막 ACK 정리 — 보관본을 지웠나(지울 것이 없었으면 null) */
  takeClear(): Promise<boolean> | null;
  destroy(): void;
}

/** 온라인 ACK를 이만큼 기다려도 미확인 편집이 남으면 보관한다(ms) */
export const PENDING_KEEP_MS = 1000;
/** 이동 전 보관이 서버 확인을 기다리는 최대 시간(ms) — 담을 근거가 없을 때만 */
export const LEAVE_WAIT_MS = 2000;
/** 지금 화면을 따라잡는 쓰기 반복 상한 */
const ROUNDS = 3;

let openSeq = 0;
/** 서버로 못 가는 상태인가 — 저장 중(ACK 기다림)은 아니다 */
export const stuck = (s: SessionState): boolean => s.unsaved > 0 && (s.save.kind === 'err' || s.save.kind === 'kept' || s.conn === 'offline' || !!s.held);
/** 서버에 저장되지 않은 편집이 있나(이동 가로채기 — 보낸 수 > 0 또는 미확인) */
export const serverPending = (s: SessionState): boolean => s.unsaved > 0 || (s.pending ?? 0) > 0;
/** 저장이 확인된 서버본(TP2406r-03) — 미확인 편집이 있으면 그 기준본, 없으면 지금 문서 */
export function confirmedServer(session: ModelSession): LiveItems {
  return session.keepSource?.()?.base ?? liveItems(session.doc);
}

/** 한 순간의 화면을 뜬 것 — 쓰기는 이것만 담는다 */
interface Cap {
  base: Snapshot;
  update: Uint8Array;
  copy: Snapshot;
  /** 화면 내용 서명(covered 비교) */
  sig: string;
  /** 미확인 편집이 잡은 항목 키(TP2406r2-01) */
  touched: string[];
  /** 기준본 대비 바뀐 항목 수 + 값은 같아도 잡은 항목 수(0 = 담을 것 없음) */
  n: number;
}

/** 로컬 트랜잭션 하나 — 잡은 항목 키 · 만든 구조 범위([client, from, to)) · 지운 범위(F-628) */
interface TxMark {
  keys: string[];
  ins: Array<[number, number, number]>;
  del: Array<[number, number, number]>;
}
function markOf(tr: Y.Transaction, keys: string[]): TxMark {
  const ins: TxMark['ins'] = [];
  tr.afterState.forEach((to, client) => {
    const from = tr.beforeState.get(client) ?? 0;
    if (to > from) ins.push([client, from, to]);
  });
  const del: TxMark['del'] = [];
  tr.deleteSet.clients.forEach((items, client) => items.forEach((d) => del.push([client, d.clock, d.clock + d.len])));
  return { keys, ins, del };
}
/**
 * 아직 확인되지 않은 트랜잭션 — 만든 구조가 있으면 그 구조가 보관 바이트에 남았나(같은 트랜잭션의 지우기는 같은 갱신으로 함께 확인된다),
 * 지우기만 했으면 그 지운 범위가 보관 바이트의 삭제 집합에 남았나.
 */
function unconfirmed(marks: readonly TxMark[], held: ReturnType<typeof Y.decodeUpdate>): TxMark[] {
  const overlap = (a: number, b: number, c: number, d: number) => a < d && c < b;
  const hasIns = ([client, from, to]: [number, number, number]) => held.structs.some((s) => s.id.client === client && overlap(from, to, s.id.clock, s.id.clock + s.length));
  const hasDel = ([client, from, to]: [number, number, number]) => (held.ds.clients.get(client) ?? []).some((d) => overlap(from, to, d.clock, d.clock + d.len));
  return marks.filter((m) => (m.ins.length ? m.ins.some(hasIns) : m.del.some(hasDel)));
}

export function attachKeep(session: ModelSession, ctx: KeepCtx): Keeper {
  const key = recoveryKey(ctx.user, ctx.area, ctx.ver, `${ctx.store.loadId}${(++openSeq).toString(36)}`);
  /** 화면 내용 서명 — 삭제(del 표식) 포함 살아 있는 항목 전체 */
  const sigOf = (items: Parameters<typeof docItems>[0]) => JSON.stringify(docItems(items));
  /** 저장소에 실제로 남아 있는 이 탭의 사본(기준본 · 기준본 서명 · 내용 서명) — 지우면 null */
  let held: { base: Snapshot; baseSig: string; sig: string; touched: ReadonlySet<string> } | null = null;
  /** 큐에 든(예약 · 진행 중) 사본 삭제 수 — 0이 아니면 그 사본은 근거가 아니다(R4-02) */
  let dropping = 0;
  /** 미확인 편집이 실제로 바꾼 항목 키 — 이 탭의 로컬 트랜잭션마다 더하고, 미확인 편집 0이면 비운다(TP2406r2-01 · 수정 3 R1-01 · R2-01) */
  const tkeys = new Set<string>();
  /**
   * 트랜잭션마다 잡은 항목 키와 그 트랜잭션이 만든 구조 범위 · 지운 범위(F-628) — 부분 ACK로 확인된 트랜잭션의 키는 잡은 항목에서 뺀다.
   * 확인 여부 = 그 범위가 아직 보관 바이트(keepSource.update = ui − 서버 확인 기준본)에 있나.
   */
  let marks: TxMark[] = [];
  /** 저장소를 쓸 수 있나 — 확인 전 null */
  let usable: boolean | null = null;
  let dead = false;
  /** 열람 거부(review-hidden)로 걷어 냄 — 쓰기를 더 하지 않는다(TP2604f-02) */
  let purged = false;
  let pendT: ReturnType<typeof setTimeout> | null = null;
  let clearP: Promise<boolean> | null = null;
  /** 큐에 든(끝나지 않은) 쓰기 수 · ACK 정리를 이미 큐에 넣었나 */
  let writing = 0;
  let clearing = false;

  /** 판정 ① 미확인 편집 0 — 사본을 지워도 된다 */
  const confirmedAll = (): boolean => session.getState().unsaved === 0;
  /**
   * 판정 ② 덮였나(수정 5 · R4-01 · R4-02) — 복구 사본의 뜻은 (기준본, 내용) 쌍이다. 넷 다 참일 때만:
   * ㉠ 저장소에 이 탭 사본이 있고 ㉡ 그 사본의 삭제가 예약 · 진행 중이 아니며 ㉢ 사본 내용 = 지금 화면 ㉣ 사본 기준본 = 지금 세션의 서버 기준본(같은 서명).
   * 덧붙여(TP2406r2-01) 지금 미확인 편집이 잡은 항목을 사본이 모두 들고 있어야 한다.
   */
  const covered = (): boolean => {
    if (!held || dropping > 0) return false;
    const src = session.keepSource?.();
    if (!src || held.sig !== sigOf(liveItems(session.doc)) || held.baseSig !== sigOf(src.base)) return false;
    const h = held;
    return touchedOf().every((k) => h.touched.has(k));
  };
  /** 지금 미확인 편집이 잡은 항목 키 — 트랜잭션이 실제로 바꾼 키만(추가 뒤 지워 기준본 · 화면에 없는 항목 · 지운 배치 키 포함, 같은 보기의 다른 배치는 빼고) */
  const touchedOf = (): string[] => {
    const src = session.keepSource?.();
    if (!src || !marks.length) return [...tkeys].sort();
    let live: TxMark[];
    try {
      live = unconfirmed(marks, Y.decodeUpdate(src.update));
    } catch {
      return [...tkeys].sort(); // 읽을 수 없으면 줄이지 않는다(되돌릴 후보를 잃지 않게)
    }
    return [...new Set(live.flatMap((m) => m.keys))].sort();
  };

  /** 직렬 큐 — 쓰기 · 삭제 · ACK 정리를 들어온 차례대로 하나씩 */
  let queue: Promise<unknown> = Promise.resolve();
  const enqueue = <T,>(job: () => Promise<T>): Promise<T> => {
    const p = queue.then(job, job);
    queue = p;
    return p;
  };

  /** 지금 (서버 확인 기준본, 화면, 잡은 항목)을 뜬다 — 미확인 편집이 있으면 순변경 0이어도 잡은 항목으로 n > 0(TP2406r2-01) */
  const capture = (): Cap | null => {
    const src = session.keepSource?.();
    if (!src) return null;
    const live = liveItems(session.doc);
    const touched = touchedOf();
    return { base: src.base, update: src.update, copy: toSnapshot(session.doc), sig: sigOf(live), touched, n: keptCount(docItems(src.base), docItems(live), touched) };
  };
  const failKeep = () => {
    if (!dead) session.markKept?.(false, true);
    if (usable !== false) {
      usable = false;
      if (!dead) ctx.onFail?.();
    }
  };
  /** 쓰기 하나(큐) — 바뀐 항목 수 · null(실패) */
  const write = (c: Cap, why: string): Promise<number | null> => {
    writing += 1;
    return enqueue(async () => {
      try {
        if (purged) return null;
        const r = await ctx.store.save({ user: ctx.user, area: ctx.area, areaName: ctx.areaName, ver: ctx.ver, why, base: c.base, copy: c.copy, update: c.update, touched: c.touched, key });
        if (r.ok) {
          held = { base: c.base, baseSig: sigOf(c.base), sig: c.sig, touched: new Set(c.touched) };
          return r.n;
        }
        if (r.why !== 'empty') failKeep();
        return r.why === 'empty' ? 0 : null;
      } finally {
        writing -= 1;
      }
    });
  };
  /** 사본 정리(큐) — 차례가 왔을 때 미확인 편집이 0일 때만 지운다. 지웠나(지울 것 없음 · 미확인 남음 = false) */
  const dropIfConfirmed = (): Promise<boolean> => {
    // 예약한 순간부터 끝날 때까지 이 사본은 덮였다는 근거가 아니다(R4-02). 다시 보관 쓰기는 큐에서 이 삭제 뒤에 선다
    dropping += 1;
    return enqueue(async () => {
      try {
        if (!held || !confirmedAll()) return false;
        const ok = await ctx.store.del(ctx.user, key);
        // 지우는 동안 새 편집이 와도 지운 사본은 그 편집을 담지 않았다 — held만 비우고 다음 보관이 (서버 기준본, 화면, 잡은 항목)으로 다시 쓴다
        if (ok) held = null;
        return ok;
      } finally {
        dropping -= 1;
      }
    });
  };
  /** 상태가 바뀔 때까지(ACK · 실패) 기다린다 — 최대 ms */
  const waitChange = (ms: number) =>
    new Promise<void>((res) => {
      const t = setTimeout(done, ms);
      const off = session.subscribe(done);
      function done() {
        clearTimeout(t);
        off();
        res();
      }
    });
  /**
   * 지금 화면을 담은 사본을 남긴다(또는 서버가 모두 확인함을 본다) — 0 = 미확인 0(사본 정리) · n = 지금 화면을 담은 사본 · null = 담지 못함.
   * wait: 담을 것이 없을 때(미확인 편집이 잡은 항목도 없음) 서버 확인을 기다릴 시간(이동 전 보관).
   */
  const keepLatest = async (why: string, wait = 0): Promise<number | null> => {
    const until = Date.now() + wait;
    for (let i = 0; i < ROUNDS; ) {
      // 판정은 큐가 비워진 뒤에 — 예약 · 진행 중인 삭제 · 쓰기의 결과를 보고 정한다(R4-02)
      if (writing > 0 || dropping > 0) {
        await queue.then(
          () => undefined,
          () => undefined,
        );
        continue;
      }
      if (confirmedAll()) {
        await dropIfConfirmed();
        if (confirmedAll()) return 0;
        continue;
      }
      if (covered()) {
        if (!dead) session.markKept?.(true);
        return keptCount(docItems(held!.base), docItems(liveItems(session.doc)), [...held!.touched]) || 1;
      }
      const c = capture();
      if (!c) return null;
      if (c.n > 0) {
        i += 1;
        const n = await write(c, why);
        if (n === null) return null;
        continue; // 끝난 뒤 covered · confirmedAll로 다시 판정
      }
      // 미확인 편집은 있는데 담을 것이 없음(잡은 항목도 없음) — ‘보관할 것 없음’이라 하지 않고 서버 확인을 기다린다
      const left = until - Date.now();
      if (left <= 0 || stuck(session.getState())) return null;
      await waitChange(left);
    }
    return covered() ? 1 : null;
  };

  const whyOf = (s: SessionState) => s.save.why ?? (s.conn === 'offline' ? '연결 끊김' : '서버 미저장');
  /** 온라인 ACK 대기 — 확인이 늦으면 보관을 예약한다(ACK 없이 세션이 닫혀도 편집이 남게) */
  const schedulePending = (s: SessionState) => {
    if (pendT || dead || !session.keepSource || s.unsaved === 0 || stuck(s)) return;
    pendT = setTimeout(() => {
      pendT = null;
      const t = session.getState();
      if (dead || !usable || t.unsaved === 0 || stuck(t) || covered()) return;
      void keepLatest('서버 확인 대기');
    }, PENDING_KEEP_MS);
  };
  const onDocUpdate = () => {
    if (dead) return;
    if (session.getState().kept && !covered()) session.markKept?.(false);
    schedulePending(session.getState());
  };
  session.doc.on('update', onDocUpdate);
  /** 이 탭의 로컬 편집이 실제로 바꾼 항목 키(원격 · 서버 반영은 빼고) — 원자 편집(transactAtomic)은 LOCAL 출처의 applyUpdate라 tr.local이 거짓이어서 출처로도 본다 */
  const onTr = (tr: Y.Transaction) => {
    if (dead || !(tr.local || tr.origin === LOCAL)) return;
    const keys = itemKeysOfTx(tr);
    if (!keys.length) return;
    for (const k of keys) tkeys.add(k);
    marks.push(markOf(tr, keys));
  };
  session.doc.on('afterTransaction', onTr);
  let lastSig = '';
  /**
   * 열람 거부(review-hidden — TP2604f-02 · R1-01 · D-066): 이 세션의 새 보관 쓰기를 멈추고(예약 · 큐에 든 쓰기도 purged로 건너뜀),
   * 이 영역 · 버전 사본의 읽기를 저장소에서 즉시 막는다(store.block — 같은 동기 구간). 사본은 지우지 않는다 — 서버에 못 간 자기 편집을 잃지 않게(Q-S2 보관 그대로).
   */
  const purge = (): Promise<void> => {
    purged = true;
    dead = true;
    if (pendT) clearTimeout(pendT);
    pendT = null;
    off();
    session.doc.off('update', onDocUpdate);
    session.doc.off('afterTransaction', onTr); // destroy와 같은 정리(406r2 잡은 항목 수집 — purge 뒤 destroy는 dead라 그냥 돌아간다)
    const p = ctx.store.block(ctx.user, ctx.area, ctx.ver).then(
      () => undefined,
      () => undefined,
    );
    return p;
  };
  let purgeP: Promise<void> | null = null;
  const onState = (s: SessionState) => {
    if (s.hidden && !purged) {
      purgeP = purge();
      return;
    }
    if (s.unsaved === 0) {
      // 미확인 편집 0 — 잡은 항목을 비운다
      tkeys.clear();
      marks = [];
    }
    if (dead || !session.keepSource || !usable) return;
    if (stuck(s)) {
      // 같은 상태 · 같은 화면이면 다시 쓰지 않는다(markKept가 부르는 갱신 포함)
      const sig = `${s.unsaved}|${whyOf(s)}|${s.held?.length ?? 0}|${sigOf(liveItems(session.doc))}`;
      if (sig === lastSig) return;
      lastSig = sig;
      void keepLatest(whyOf(s));
      return;
    }
    lastSig = '';
    if (s.unsaved > 0) return schedulePending(s);
    // 서버 ACK로 증명됨 — 정리는 큐 차례(진행 중인 쓰기 뒤)에, 그때 미확인 편집을 다시 보고 지운다(R3-02)
    if ((held || writing > 0) && !clearing) {
      clearing = true;
      clearP = dropIfConfirmed();
      void clearP.finally(() => (clearing = false));
    }
  };
  const off = session.subscribe(onState);
  void ctx.store.ready().then((ok) => {
    usable = ok;
    if (ok) onState(session.getState());
  });
  return {
    key,
    flush(why) {
      const s = session.getState();
      return keepLatest(why ?? (s.save.why ? s.save.why : '이동 전 보관'), LEAVE_WAIT_MS);
    },
    settle: () => (purgeP ?? Promise.resolve()).then(() => queue).then(
      () => undefined,
      () => undefined,
    ),
    takeClear: () => {
      const p = clearP;
      clearP = null;
      return p;
    },
    destroy() {
      if (dead) return;
      if (session.getState().hidden) {
        purgeP ??= purge();
        return;
      }
      // 세션이 닫히기 전 — 미확인 편집이 있으면 (서버 확인 기준본, 화면, 잡은 항목)을 지금 떠 두고, 덮이지 않았으면 큐(예약된 삭제 뒤)에 쓰기로 넣는다(R4-02 · TP2406r2-01)
      if (usable !== false && !confirmedAll() && !covered()) {
        const c = capture();
        if (c && c.n > 0) void write(c, '화면 닫기 전 보관');
      }
      dead = true;
      if (pendT) clearTimeout(pendT);
      pendT = null;
      off();
      session.doc.off('update', onDocUpdate);
      session.doc.off('afterTransaction', onTr);
    },
  };
}
