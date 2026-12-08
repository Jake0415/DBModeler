/**
 * 406w 손잡이 → 복구 사본 저장소(T-P2-406r 할 일 2 — ERD-C · BH-model-030 · 032 ~ 035 · 130 · F-031 · D-040 ②).
 * 원칙(수정 1): 편집이 서버 ACK 또는 끝난 IndexedDB 쓰기로 증명되기 전에는 지우지도, 놓지도, ‘보관됨’이라 말하지도 않는다.
 * - 서버가 확인하지 않은 편집이 서버로 못 가는 상태(거부 · 잠김 · 저장 실패 · 끊김 중 편집 · 보관(parked))가 되면 세션의 keepSource(기준 서버본 + 떼어 둔 갱신)를 저장소에 쓴다.
 *   바뀐 항목이 0이면 만들지 않는다(F-031). 쓰기가 끝나고 그동안 편집이 더 없었을 때만 markKept(true)(TP2406r-05).
 *   쓰기가 실패하면 markKept(false) + 실패 알림(‘저장 안 됨 · … 브라우저 보관도 실패’).
 * - flush(이동 전)는 쓰는 동안 편집이 더 생기면 다시 써서 최신 편집까지 사본에 든 뒤에만 끝난다(TP2406r-02).
 * - 재연결 뒤 ACK로 서버 저장이 끝나면(unsaved 0) 그 보관본을 지운다 — takeClear()가 결과(목업 setOffline 1738 꼬리).
 * - 거부된 편집을 저장소에서 다시 보내지 않는다(D-040 ②) — 되살림은 복구 띠 [비교] · [적용]뿐.
 */
import { liveItems, toSnapshot, type LiveItems } from '@neodb/model-doc';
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

let openSeq = 0;
/** 서버로 못 가는 상태인가 — 저장 중(ACK 기다림)은 아니다 */
export const stuck = (s: SessionState): boolean => s.unsaved > 0 && (s.save.kind === 'err' || s.save.kind === 'kept' || s.conn === 'offline' || !!s.held);
/** 서버에 저장되지 않은 편집이 있나(이동 가로채기 — 보낸 수 > 0 또는 미확인) */
export const serverPending = (s: SessionState): boolean => s.unsaved > 0 || (s.pending ?? 0) > 0;
/** 저장이 확인된 서버본(TP2406r-03) — 미확인 편집이 있으면 그 기준본, 없으면 지금 문서 */
export function confirmedServer(session: ModelSession): LiveItems {
  return session.keepSource?.()?.base ?? liveItems(session.doc);
}
export function attachKeep(session: ModelSession, ctx: KeepCtx): Keeper {
  const key = recoveryKey(ctx.user, ctx.area, ctx.ver, `${ctx.store.loadId}${(++openSeq).toString(36)}`);
  /**
   * 문서 변경 순번(TP2406r-R1-01) — Y.Doc update마다 1씩. 상태 벡터는 del 표식 제거(되살리기) 같은 삭제만의 변경을 놓치므로 쓰지 않는다.
   * 이미 보관됨인데 새 편집이 오면 그 편집까지 담은 쓰기가 끝날 때까지 보관됨을 푼다.
   */
  let rev = 0;
  const onDocUpdate = () => {
    rev += 1;
    if (!dead && session.getState().kept) session.markKept?.(false);
  };
  session.doc.on('update', onDocUpdate);
  /** 저장소를 쓸 수 있나 — 확인 전 null */
  let usable: boolean | null = null;
  let wrote = false;
  let chain: Promise<unknown> = Promise.resolve();
  let clearP: Promise<boolean> | null = null;
  let dead = false;
  /** 마지막으로 끝난 쓰기가 담은 문서 변경 순번 */
  let wroteRev = -1;
  /** 쓰기 하나 — 실행 순간의 최신 문서를 담는다. 바뀐 항목 수 · 0(보관할 것 없음) · null(실패) */
  const write = (why: string): Promise<number | null> => {
    const run = async (): Promise<number | null> => {
      const src = session.keepSource?.();
      if (!src) return null;
      const at = rev;
      const copy = toSnapshot(session.doc);
      const n = countChanged(docItems(src.base), docItems(liveItems(session.doc)));
      if (!n) {
        // F-031 — 바뀐 항목 0이면 만들지 않는다. 이미 쓴 사본이 있으면(편집이 되돌려져 기준과 같아짐) 낡은 사본을 남기지 않는다
        if (wrote && (await ctx.store.del(ctx.user, key))) wrote = false;
        return 0;
      }
      const r = await ctx.store.save({ user: ctx.user, area: ctx.area, areaName: ctx.areaName, ver: ctx.ver, why, base: src.base, copy, update: src.update, key });
      if (r.ok) {
        wrote = true;
        wroteRev = at;
        // 끝난 쓰기가 최신 편집(삭제 포함)까지 담았을 때만 ‘보관됨’(TP2406r-05 · R1-01)
        if (!dead && at === rev && session.getState().unsaved > 0) session.markKept?.(true);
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
    const p = chain.then(run, run);
    chain = p;
    return p;
  };
  const whyOf = (s: SessionState) => s.save.why ?? (s.conn === 'offline' ? '연결 끊김' : '서버 미저장');
  let lastSig = '';
  const onState = (s: SessionState) => {
    if (dead || !session.keepSource || !usable) return;
    if (stuck(s)) {
      // 같은 상태 · 같은 편집 수면 다시 쓰지 않는다(markKept가 부르는 갱신 포함)
      const sig = `${s.unsaved}|${whyOf(s)}|${s.held?.length ?? 0}|${rev}`;
      if (sig === lastSig) return;
      lastSig = sig;
      void write(whyOf(s));
      return;
    }
    lastSig = '';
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
    async flush(why) {
      const s = session.getState();
      const w = why ?? (s.save.why ? s.save.why : '이동 전 보관');
      // 쓰는 동안 편집이 더 생기면 다시 쓴다 — 세 번 안에 따라잡지 못하면 실패(이동하지 않음)
      for (let i = 0; i < 3; i++) {
        const n = await write(w);
        if (n === null) return null;
        if (n === 0 || wroteRev === rev) return n;
      }
      return null;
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
      dead = true;
      off();
      session.doc.off('update', onDocUpdate);
    },
  };
}
