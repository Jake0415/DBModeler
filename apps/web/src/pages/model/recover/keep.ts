/**
 * 406w 손잡이 → 복구 사본 저장소(T-P2-406r 할 일 2 — ERD-C · BH-model-030 · 032 ~ 035 · 130 · F-031 · D-040 ②).
 * 원칙(수정 1): 편집이 서버 ACK 또는 끝난 IndexedDB 쓰기로 증명되기 전에는 지우지도, 놓지도, ‘보관됨’이라 말하지도 않는다.
 * 보관 불변식(수정 3 · TP2406r-R2-01): ‘보관됨 · 이동 허용 · 사본 삭제(순변경 0)’는 그 작업을 마친 시점의 문서 변경 순번 = 그 작업이 기준으로 삼은 순번일 때만
 *   성립한다 — 판정은 settledAt(at) 하나. 쓰기 · 순변경 0으로 인한 삭제 모두 시작 순번을 기록하고, 끝났을 때 순번이 달라졌으면 최신 문서로 다시 보관한다
 *   (keepLatest — ROUNDS 안에 따라잡지 못하면 null = 실패: 이동 안 함 · 확인 창). 이동(flush) · 자동 보관 · markKept(띠 · 토스트가 보는 kept)가 모두 이 결과만 본다.
 * - 서버가 확인하지 않은 편집이 서버로 못 가는 상태(거부 · 잠김 · 저장 실패 · 끊김 중 편집 · 보관(parked))가 되면 바로 보관한다.
 *   온라인 ACK 대기(미확인 편집)도 PENDING_KEEP_MS 뒤 보관을 예약하고, 세션이 닫히기 전(destroy)에 아직 담지 못한 편집이 있으면 그 자리에서 떠서 쓴다.
 *   바뀐 항목이 0이면 만들지 않는다(F-031). 쓰기가 실패하면 markKept(false) + 실패 알림(‘저장 안 됨 · … 브라우저 보관도 실패’).
 * - 재연결 뒤 ACK로 서버 저장이 끝나면(unsaved 0) 그 보관본을 지운다 — takeClear()가 결과(목업 setOffline 1738 꼬리).
 * - 거부된 편집을 저장소에서 다시 보내지 않는다(D-040 ②) — 되살림은 복구 띠 [비교] · [적용]뿐.
 */
import { liveItems, toSnapshot, type LiveItems, type Snapshot } from '@neodb/model-doc';
import type { ModelSession, SessionState } from '../collabPort';
import { countChanged, docItems } from './items';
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
  /** 지금 보관할 것을 바로 쓴다(이동 · 탭 닫기 전) — 최신 편집까지 든 바뀐 항목 수(0 = 보관할 것 없음) · 실패 · 따라잡지 못함이면 null */
  flush(why?: string): Promise<number | null>;
  /** 진행 중인 쓰기 · 지우기가 끝날 때까지 */
  settle(): Promise<void>;
  /** 마지막 ACK 정리 — 보관본을 지웠나(지울 것이 없었으면 null) */
  takeClear(): Promise<boolean> | null;
  destroy(): void;
}

/** 온라인 ACK를 이만큼 기다려도 미확인 편집이 남으면 보관한다(ms) */
export const PENDING_KEEP_MS = 1000;
/** 최신 문서를 따라잡는 쓰기 반복 상한 */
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

/** 한 순간의 문서를 뜬 것 — 쓰기는 이것만 담는다 */
interface Cap {
  /** 뜬 순간의 문서 변경 순번 */
  at: number;
  base: Snapshot;
  update: Uint8Array;
  copy: Snapshot;
  /** 바뀐 항목 수(0 = 기준과 같음) */
  n: number;
}

export function attachKeep(session: ModelSession, ctx: KeepCtx): Keeper {
  const key = recoveryKey(ctx.user, ctx.area, ctx.ver, `${ctx.store.loadId}${(++openSeq).toString(36)}`);
  /**
   * 문서 변경 순번(TP2406r-R1-01) — Y.Doc update마다 1씩. 상태 벡터는 del 표식 제거(되살리기) 같은 삭제만의 변경을 놓치므로 쓰지 않는다.
   * 이미 보관됨인데 새 편집이 오면 그 편집까지 담은 쓰기가 끝날 때까지 보관됨을 푼다.
   */
  let rev = 0;
  /** 보관 불변식(R2-01) — 그 작업이 기준으로 삼은 순번이 지금 순번과 같은가(그 사이 편집 없음) */
  const settledAt = (at: number): boolean => at === rev;
  /** 저장소를 쓸 수 있나 — 확인 전 null */
  let usable: boolean | null = null;
  let wrote = false;
  let chain: Promise<unknown> = Promise.resolve();
  let clearP: Promise<boolean> | null = null;
  let dead = false;
  /** 마지막으로 끝난 쓰기가 담은 문서 변경 순번 */
  let wroteRev = -1;
  let pendT: ReturnType<typeof setTimeout> | null = null;

  const capture = (): Cap | null => {
    const src = session.keepSource?.();
    if (!src) return null;
    return { at: rev, base: src.base, update: src.update, copy: toSnapshot(session.doc), n: countChanged(docItems(src.base), docItems(liveItems(session.doc))) };
  };
  /** 뜬 문서 하나를 저장소에 — 바뀐 항목 수 · 0(보관할 것 없음 — 낡은 사본은 지움) · null(실패) */
  const persist = async (c: Cap, why: string): Promise<number | null> => {
    if (!c.n) {
      // F-031 — 바뀐 항목 0이면 만들지 않는다. 이미 쓴 사본이 있으면(편집이 되돌려져 기준과 같아짐) 낡은 사본을 남기지 않는다
      if (wrote && (await ctx.store.del(ctx.user, key))) wrote = false;
      return 0;
    }
    const r = await ctx.store.save({ user: ctx.user, area: ctx.area, areaName: ctx.areaName, ver: ctx.ver, why, base: c.base, copy: c.copy, update: c.update, key });
    if (r.ok) {
      wrote = true;
      wroteRev = c.at;
      return r.n;
    }
    if (r.why === 'empty') return 0;
    if (!dead) session.markKept?.(false);
    if (usable !== false) {
      usable = false;
      if (!dead) ctx.onFail?.();
    }
    return null;
  };
  /** 쓰기 하나(차례대로) — 뜬 문서(cap)가 없으면 실행 순간의 최신 문서를 뜬다. 결과와 그 쓰기의 기준 순번 */
  const write = (why: string, cap?: Cap): Promise<{ n: number | null; at: number }> => {
    const run = async () => {
      const c = cap ?? capture();
      if (!c) return { n: null, at: rev };
      return { n: await persist(c, why), at: c.at };
    };
    const p = chain.then(run, run);
    chain = p;
    return p;
  };
  /** 최신 문서까지 보관 — 끝났을 때 순번이 달라졌으면 다시 쓴다. 따라잡은 결과만 ‘보관됨’ · 이동 허용 */
  const keepLatest = async (why: string): Promise<number | null> => {
    for (let i = 0; i < ROUNDS; i++) {
      const d = await write(why);
      if (d.n === null) return null;
      if (settledAt(d.at)) {
        if (!dead && d.n > 0 && session.getState().unsaved > 0) session.markKept?.(true);
        return d.n;
      }
    }
    return null;
  };

  const whyOf = (s: SessionState) => s.save.why ?? (s.conn === 'offline' ? '연결 끊김' : '서버 미저장');
  /** 온라인 ACK 대기 — 확인이 늦으면 보관을 예약한다(ACK 없이 세션이 닫혀도 편집이 남게) */
  const schedulePending = (s: SessionState) => {
    if (pendT || dead || !session.keepSource || !serverPending(s) || stuck(s)) return;
    pendT = setTimeout(() => {
      pendT = null;
      const t = session.getState();
      if (dead || !usable || !serverPending(t) || stuck(t) || settledAt(wroteRev)) return;
      void keepLatest('서버 확인 대기');
    }, PENDING_KEEP_MS);
  };
  const onDocUpdate = () => {
    rev += 1;
    if (dead) return;
    if (session.getState().kept) session.markKept?.(false);
    schedulePending(session.getState());
  };
  session.doc.on('update', onDocUpdate);
  let lastSig = '';
  const onState = (s: SessionState) => {
    if (dead || !session.keepSource || !usable) return;
    if (stuck(s)) {
      // 같은 상태 · 같은 편집 수면 다시 쓰지 않는다(markKept가 부르는 갱신 포함)
      const sig = `${s.unsaved}|${whyOf(s)}|${s.held?.length ?? 0}|${rev}`;
      if (sig === lastSig) return;
      lastSig = sig;
      void keepLatest(whyOf(s));
      return;
    }
    lastSig = '';
    if (s.unsaved > 0) return schedulePending(s);
    if (s.unsaved === 0 && wrote) {
      // 서버 ACK로 증명됨 — 그때만 지운다
      wrote = false;
      const del = () => ctx.store.del(ctx.user, key);
      clearP = chain.then(del, del);
      chain = clearP;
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
      return keepLatest(why ?? (s.save.why ? s.save.why : '이동 전 보관'));
    },
    settle: () => chain.then(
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
      // 세션이 닫히기 전 — 아직 사본에 담지 못한 미확인 편집이 있으면 지금 떠서 쓴다(ACK 대기 · 예약 전 닫힘)
      if (usable !== false && !settledAt(wroteRev) && serverPending(session.getState())) {
        const c = capture();
        if (c && (c.n > 0 || wrote)) void write('화면 닫기 전 보관', c);
      }
      dead = true;
      if (pendT) clearTimeout(pendT);
      pendT = null;
      off();
      session.doc.off('update', onDocUpdate);
    },
  };
}
