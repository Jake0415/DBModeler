/**
 * 406w 손잡이 → 복구 사본 저장소(T-P2-406r 할 일 2 — ERD-C · BH-model-030 · 032 ~ 035 · 130 · F-031 · D-040 ②).
 * - 서버가 확인하지 않은 편집이 서버로 못 가는 상태(거부 · 잠김 · 저장 실패 · 끊김 중 편집 · 보관(parked))가 되면 세션의 keepSource(기준 서버본 + 떼어 둔 갱신)를 저장소에 쓴다.
 *   바뀐 항목이 0이면 만들지 않는다(F-031). 저장소를 쓸 수 있으면 곧바로 markKept(true) — 저장 상태 ‘브라우저에 보관됨 · <이유>’ · #ban-off 보관 문구 · 토스트의 보관 갈래.
 *   쓰기가 실패하면 markKept(false) + 실패 알림(406w 문구 ‘저장 안 됨 · … 브라우저 보관도 실패’).
 * - 재연결 뒤 ACK로 서버 저장이 끝나면(unsaved 0) 그 보관본을 지운다 — takeClear()가 결과(목업 setOffline 1738 꼬리 ‘지웠습니다 / 지우지 못했습니다’).
 * - 거부된 편집을 저장소에서 다시 보내지 않는다(D-040 ②) — 되살림은 복구 띠 [비교] · [적용]뿐.
 */
import { liveItems, toSnapshot } from '@neodb/model-doc';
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
  /** 지금 보관할 것을 바로 쓴다(이동 · 탭 닫기 전) — 바뀐 항목 수(0 = 보관할 것 없음) · 실패면 null */
  flush(why?: string): Promise<number | null>;
  /** 마지막 ACK 정리 — 보관본을 지웠나(지울 것이 없었으면 null) */
  takeClear(): Promise<boolean> | null;
  destroy(): void;
}

let openSeq = 0;
/** 서버로 못 가는 상태인가 — 저장 중(ACK 기다림)은 아니다 */
export const stuck = (s: SessionState): boolean => s.unsaved > 0 && (s.save.kind === 'err' || s.save.kind === 'kept' || s.conn === 'offline' || !!s.held);
/** 서버에 저장되지 않은 편집이 있나(이동 가로채기 — 보낸 수 > 0 또는 미확인) */
export const serverPending = (s: SessionState): boolean => s.unsaved > 0 || (s.pending ?? 0) > 0;

export function attachKeep(session: ModelSession, ctx: KeepCtx): Keeper {
  const key = recoveryKey(ctx.user, ctx.area, ctx.ver, `${ctx.store.loadId}${(++openSeq).toString(36)}`);
  /** 저장소를 쓸 수 있나 — 확인 전 null(그동안은 보관됨으로 표시하지 않는다) */
  let usable: boolean | null = null;
  let wrote = false;
  let chain: Promise<unknown> = Promise.resolve();
  let clearP: Promise<boolean> | null = null;
  let dead = false;
  /** 지금 보관할 것 — 기준 · 보관본 · 갱신 · 바뀐 항목 수 */
  const source = () => {
    const src = session.keepSource?.();
    if (!src) return null;
    const copy = toSnapshot(session.doc);
    const n = countChanged(docItems(src.base), docItems(liveItems(session.doc)));
    return { ...src, copy, n };
  };
  const write = (why: string): Promise<number | null> => {
    const src = source();
    if (!src || !src.n) return Promise.resolve(src ? 0 : null);
    const run = () =>
      ctx.store.save({ user: ctx.user, area: ctx.area, areaName: ctx.areaName, ver: ctx.ver, why, base: src.base, copy: src.copy, update: src.update, key }).then((r) => {
        if (r.ok) {
          wrote = true;
          return r.n;
        }
        if (r.why === 'empty') return 0;
        if (usable) {
          usable = false;
          if (!dead) {
            session.markKept?.(false);
            ctx.onFail?.();
          }
        }
        return null;
      });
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
      const sig = `${s.unsaved}|${whyOf(s)}|${s.held?.length ?? 0}`;
      if (sig === lastSig) return;
      lastSig = sig;
      const src = source();
      if (!src || !src.n) return; // F-031 — 바뀐 항목 0이면 만들지 않는다
      if (usable && !s.kept) session.markKept?.(true);
      void write(whyOf(s));
      return;
    }
    lastSig = '';
    if (s.unsaved === 0 && wrote) {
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
    flush: (why) => {
      const s = session.getState();
      return write(why ?? (s.save.why ? s.save.why : '이동 전 보관')).then((n) => {
        if (n && !dead) session.markKept?.(true);
        return n;
      });
    },
    takeClear: () => {
      const p = clearP;
      clearP = null;
      return p;
    },
    destroy() {
      dead = true;
      off();
    },
  };
}
