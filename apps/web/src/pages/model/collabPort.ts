/**
 * 공동 편집 연결 포트 — 화면은 이 포트로만 서버와 만난다(조정자 결정 ②).
 * - 화면은 로컬 Y.Doc 위에서 model-doc 원자 연산(edits.ts)으로만 편집하고, 연결 · 저장 · 잠김 · 접속자는 이 세션 값으로만 그린다.
 * - 구현 셋: hocusPort(실행 기본 — collab/hocusPort.ts: @hocuspocus/provider · 저장 ACK · 재연결 · 거부 처리 · F-393 유휴 만료 방지 요청, T-P2-406w)
 *   · memoryPort(시험 · 속도 측정 — 시드 · ACK 지연 · 다음 저장 실패 · readOnly · 가짜 접속자) · offlinePort(시험용 — 빈 문서 + 연결 끊김).
 * - 서버 약속(알림 · 거부 · 닫기 사유 · 문서 이름)은 @neodb/model-doc protocol.ts 한 곳 — T-P2-406w에서 로컬 사본을 지웠다.
 */
import * as Y from 'yjs';
import { createDoc, docName, fromSnapshot, toSnapshot, type BatchKind, type DocMeta, type DocState, type RejectReason, type Snapshot } from '@neodb/model-doc';
import { hocusPort } from './collab/hocusPort';

export { docName, parseDocName, parseNotice } from '@neodb/model-doc';
export type { DenyReason, DocState, RejectReason, ServerNotice } from '@neodb/model-doc';

/* ---------- 세션 값 ---------- */
export type ConnState = 'connecting' | 'online' | 'offline';
/** 저장 표시 4단계(02-flows 422줄) — ok 저장됨(서버) · run 저장 중 · kept 브라우저에 보관됨 · err 저장 안 됨. idle = 아직 쓸 것이 없음 */
export type SaveKind = 'idle' | 'ok' | 'run' | 'kept' | 'err';
export interface SaveState {
  kind: SaveKind;
  /** 마지막 서버 저장 시각(ok) */
  at: Date | null;
  /** 서버에 못 쓴 이유 — ‘서버 저장 실패’ · ‘연결 끊김’ · ‘버전 잠김’ … */
  why: string | null;
  /** [다시 시도]를 보일까(저장 실패만) */
  retry: boolean;
  /** 속도 측정 모드 — ‘속도 측정 · 저장 안 함’ */
  perf?: boolean;
}
/**
 * 이후 편집을 막는 이유(BH-model-032 ~ 035 · 426 · 428 · 429) — collab의 state 알림 · 닫기 사유를 화면 사유로 옮긴 것.
 * stale-tab 다른 탭 저장과 충돌(collab에서는 생기지 않음 — 병합) · review 확정 신청됨 · confirmed 확정됨 · next 확정되고 다음 버전 시작 · revoked 권한 회수 · area-gone 영역 삭제 · 사용 중지
 */
export type LockReason = 'stale-tab' | 'review' | 'confirmed' | 'next' | 'revoked' | 'expired' | 'role-changed' | 'area-gone';
export interface Participant {
  id: string;
  name: string;
  mode: 'edit' | 'view';
  /** 지금 편집 중인 엔터티 id */
  editing: string | null;
  /** 아바타 · 테두리 색(토큰 이름 — 예: var(--p-1)) */
  color: string;
}
export interface SessionState {
  conn: ConnState;
  save: SaveState;
  /** 포트가 정한 조회 전용(서버 readOnly · 연결 전 · 거부 뒤) — 이유 글 */
  readOnly: string | null;
  lock: { reason: LockReason; ver?: number } | null;
  /** 서버가 확인하지 않은 편집이 이 브라우저에 보관됐나(복구 사본 — 406w는 늘 false, 406r이 저장소를 붙이면 true) */
  kept: boolean;
  /**
   * 브라우저 보관이 실패로 확인됐나(TP2706f-01) — 보관 진행 중(쓰기 대기)은 false. 끊김 띠의 ‘이 화면에만’ 문구는 이것이 참일 때만.
   * 보관에 성공하거나 미확인 편집이 없어지면 풀린다.
   */
  keepFailed?: boolean;
  /** 서버가 아직 확인하지 않은 내 편집 수 */
  unsaved: number;
  /** 나를 뺀 접속자 */
  others: Participant[];
  /** 보냈지만 저장 ACK를 아직 받지 못한 쓰기 메시지 수(collab messages.ts의 쓰기 — 동기화 2단계 · 갱신) */
  pending?: number;
  /** 마지막 저장 ACK의 순번(서버 저장이 확인된 마지막 순번 — 603 신청 본문 expectedSeq) */
  ackSeq?: number;
  /**
   * 이 연결로 브라우저가 반영한 서버 저장 순번(collab seq 알림 — T-P2-406s · trackAppliedSeq). 첫 알림 전 · 새 provider(새 Y.Doc)면 null.
   * 시점 비교 · 되돌리기의 baseSeq(F-624) — null이면 되돌리기를 흐리게 둔다.
   */
  appliedSeq?: number | null;
  /**
   * 서버에 들어가지 못한 편집을 떼어 둔 Yjs 갱신(거부 · 잠김 · 저장 실패 — Y.encodeStateAsUpdate(로컬, 서버 상태 벡터)).
   * 406w는 메모리에만 둔다 — T-P2-406r이 이것을 복구 사본 저장소(IndexedDB)로 옮기고 kept를 true로 바꾼다.
   */
  held?: Uint8Array | null;
  /**
   * 결재 중 열람 범위 밖(collab 닫기 사유 review-hidden — T-P2-604f). 일반 잠금과 다른 사건:
   * 화면은 제출본을 즉시 내리고(빈 캔버스) 사본 · 결재 상세 캐시를 비우며, 복구 저장소는 이 문서의 사본을 지운다.
   */
  hidden?: boolean;
}
export interface ReconnectResult {
  /** 끊긴 동안 내 편집 수 */
  n: number;
  ok: boolean;
  why?: string;
}
/** 세션 사건 — 화면이 한 번씩 알릴 것(토스트 · 이동). 구독 전에 난 사건은 첫 구독 때 넘긴다 */
export type SessionEvent =
  /** 다시 연결됨(BH-model-130) — n = 다시 붙을 때 서버가 확인하지 않은 내 편집 수 · ok = 그 편집이 ACK까지 끝남 */
  | { t: 'reconnected'; n: number; ok: boolean; why?: string }
  /** 저장 실패 뒤 다시 저장됨(BH-model-031 — ‘저장했습니다’) */
  | { t: 'saved' }
  /** 쓰기 거부(BH-model-030 · ARCH-13.1) — 떼어 둔 편집은 다시 보내지 않는다(D-040 ② · F-105) */
  | { t: 'rejected'; reason: RejectReason; why: string }
  /** 로그인이 필요함(세션 없음 · 만료 · 회수 — 기존 인증 만료 경로 authRedirect로) */
  | { t: 'login'; code: 'AUTH_REQUIRED' | 'SESSION_EXPIRED' | 'SESSION_REVOKED' }
  /** 처음 열 때 문서가 없음(not-found — 없는 영역 · 조회 범위 밖, 존재 숨김) — 406의 403 오류 화면으로 */
  | { t: 'gone' }
  /** 서버 보정(합쳐져 생긴 참조 손상을 관계 제자리 지움으로 고침) — 내용은 갱신으로 함께 온다. 토스트 없음(확인 필요 7) */
  | { t: 'fixed'; ids: string[]; grp: string }
  /** 서버 묶음 반영(가져오기 · 가져오기 취소 · 표준 맞추기 · 작업본 되돌리기 — 종류는 model-doc BatchKind) — 화면 자리 없음, 406r · 707b가 쓴다 */
  | { t: 'batch'; kind: BatchKind; changeBatchId: string; seqTo: number };

/** 활동 요청(F-393) 결과 — api-client ApiResult 중 필요한 모양 */
export type TouchResult = { ok: true; status: number } | { ok: false; status: number; error: { code: string } };
/** 포트를 열 때 화면이 넘기는 나 · 연 시점 상태 · 활동 요청 */
export interface OpenLocal {
  id: string;
  name: string;
  /** 열 때 화면이 받은 버전 상태 — 이것이 edit였는데 서버 state가 바뀌면 잠금(BH-model-033) */
  state?: DocState;
  /** 세션 유휴 만료를 늦추는 인증된 요청(api-client authGetMe) — 401이면 로그인으로 */
  touch?: () => Promise<TouchResult>;
}
export interface ModelSession {
  readonly doc: Y.Doc;
  readonly name: string;
  getState(): SessionState;
  subscribe(fn: (s: SessionState) => void): () => void;
  /** 내 선택 · 편집 중 엔터티를 다른 접속자에게(인식 정보) */
  setLocal(local: { selected: string | null; editing: string | null }): void;
  reconnect(): Promise<ReconnectResult>;
  /** [다시 시도] — 서버 저장을 다시(실제 포트는 즉시 재연결 · 재동기화, 결과는 사건 saved로) */
  retry(): boolean;
  /** 사용자 활동(편집 · 포인터 · 키) — 최대 5분에 한 번 인증된 요청으로 세션 유휴 만료를 늦춘다(F-393) */
  onActivity(): void;
  /** 세션 사건 구독 */
  onEvent(fn: (e: SessionEvent) => void): () => void;
  /** 복구 사본 손잡이(T-P2-406r) — 서버가 확인하지 않은 편집(없으면 null): 기준 서버본 + 떼어 둔 Yjs 갱신 */
  keepSource?(): { base: Snapshot; update: Uint8Array } | null;
  /**
   * 복구 사본 저장소에 보관했다(true) · 보관됨이 아니다(false) — 저장 상태 ‘브라우저에 보관됨’ · kept.
   * failed = 쓰기가 실패로 확인됨(keepFailed). false만 오고 failed가 없으면(새 편집으로 보관본이 낡음 — 다시 쓰는 중) 실패 표지는 그대로 둔다.
   */
  markKept?(kept: boolean, failed?: boolean): void;
  /**
   * 저장 미룸(F-1770 · 목업 model.html 417 holdSave) — 켜면 편집은 문서에 그대로 반영되지만 서버로 보내지 않고(저장 중으로 남음),
   * 끄면 쌓인 편집을 한 번에 보낸다. 중복 속성 해소 창이 열린 동안 켠다(쓰기는 막지 않음).
   */
  deferSave?(on: boolean): void;
  close(): void;
}
export interface CollabPort {
  open(name: string, meta: DocMeta, local: OpenLocal | null): ModelSession;
}

/** 화면이 여는 문서 이름 — 정규형(model-doc docName). 형식 밖 id는 그대로 넘겨 실제 포트가 not-found로 처리한다(서버의 존재 숨김과 같은 답) */
export function sessionName(areaId: string, ver: number): string {
  try {
    return docName(areaId, ver);
  } catch {
    return `model:${areaId}:${ver}`;
  }
}

/** 이 탭의 편집 표시(Y 트랜잭션 origin) — 되돌리기는 이것만 따라간다(사용자별 되돌리기) */
export const LOCAL: { readonly tab: string } = { tab: 'local' };
/** 이 탭의 참조 사본 갱신(T-P3-042 · F-1144) — 내 편집이지만 되돌리기는 따라가지 않는다(옛 판으로 되돌리면 서버가 ref-modified로 거절해 탭이 읽기 전용이 된다) */
export const REF_REFRESH: { readonly tab: string } = { tab: 'ref-refresh' };
/** 이 탭의 편집(되돌리기 포함)인가 — transactAtomic이 갱신을 적용해 쓰므로 tx.local로는 알 수 없다 */
export const isMine = (origin: unknown): boolean => origin === LOCAL || origin === REF_REFRESH || origin instanceof Y.UndoManager;
/** 다른 접속자의 편집(시험 · 흉내) */
export const REMOTE: { readonly tab: string } = { tab: 'remote' };

const IDLE: SaveState = { kind: 'idle', at: null, why: null, retry: false };

/** 구독 전에 난 사건을 모아 두었다가 첫 구독에 넘기는 사건 통로 */
export function eventHub(): { emit(e: SessionEvent): void; on(fn: (e: SessionEvent) => void): () => void; clear(): void } {
  const fns = new Set<(e: SessionEvent) => void>();
  let early: SessionEvent[] = [];
  return {
    emit(e) {
      if (!fns.size) early.push(e);
      else [...fns].forEach((f) => f(e));
    },
    on(fn) {
      fns.add(fn);
      const q = early;
      early = [];
      q.forEach((e) => fn(e));
      return () => fns.delete(fn);
    },
    clear() {
      fns.clear();
      early = [];
    },
  };
}

/* ---------- 메모리 포트 ---------- */
export interface MemoryPortOptions {
  /** 세션 반영 순번(appliedSeq) — 기본 0(메모리 서버는 늘 다 반영). null = 첫 seq 알림 전 흉내 */
  appliedSeq?: number | null;
  /** 시드 — 스냅숏 또는 문서를 채우는 함수 */
  seed?: Snapshot | ((doc: Y.Doc) => void);
  /** 저장 ACK 지연(ms) — 0이면 바로(같은 틱) */
  ackDelay?: number;
  conn?: ConnState;
  readOnly?: string | null;
  others?: Participant[];
  /** 서버에 못 쓴 편집을 이 브라우저에 보관할 수 있나(복구 사본 — 기본 아니오: 보관은 406r) */
  canKeep?: boolean;
  /** 속도 측정 — 저장하지 않고 ‘속도 측정 · 저장 안 함’ */
  perf?: boolean;
}
/** 시험 · 흉내용 조작 */
export interface MemoryControl {
  session: ModelSession | null;
  failNextSave(): void;
  setConn(c: ConnState): void;
  lock(reason: LockReason, ver?: number): void;
  setOthers(list: Participant[]): void;
  setReadOnly(why: string | null): void;
  /** 다른 사람의 편집(되돌리기 기록에 들어가지 않음) */
  remote(fn: (doc: Y.Doc) => void): void;
  /** 이 연결이 반영한 서버 저장 순번이 바뀜(collab seq 알림 흉내 — appliedSeq) */
  setApplied(seq: number | null): void;
  /** ACK 지연을 기다리는 저장을 지금 끝낸다 */
  flush(): void;
  /** 서버가 받은 저장 수 */
  saves: number;
}

const hhmmOf = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
export { hhmmOf };

export const LOCK_WHY: Record<LockReason, string> = {
  'stale-tab': '다른 탭 저장과 충돌',
  review: '버전 잠김',
  confirmed: '버전 잠김',
  next: '버전 잠김',
  revoked: '권한 변경',
  expired: '사용 기한 지남',
  'role-changed': '권한 변경',
  'area-gone': '영역 정리됨',
};

export function memoryPort(opts: MemoryPortOptions = {}): CollabPort & { control: MemoryControl } {
  const control: MemoryControl = {
    session: null,
    saves: 0,
    failNextSave: () => {},
    setConn: () => {},
    lock: () => {},
    setOthers: () => {},
    setReadOnly: () => {},
    remote: () => {},
    setApplied: () => {},
    flush: () => {},
  };
  const port = {
    control,
    open(name: string, meta: DocMeta): ModelSession {
      const doc = typeof opts.seed === 'object' ? fromSnapshot(opts.seed) : createDoc(meta);
      if (typeof opts.seed === 'function') opts.seed(doc);
      let state: SessionState = {
        conn: opts.conn ?? 'online',
        save: opts.perf ? { ...IDLE, kind: 'run', perf: true } : opts.conn === 'offline' ? IDLE : { kind: 'ok', at: new Date(), why: null, retry: false },
        readOnly: opts.readOnly ?? null,
        lock: null,
        kept: false,
        unsaved: 0,
        others: opts.conn === 'offline' ? [] : (opts.others ?? []),
        // 메모리 서버는 문서를 함께 쓰므로 늘 다 반영됨 — 시험이 null(동기화 전)을 흉내 낼 수 있게 옵션
        appliedSeq: opts.appliedSeq === undefined ? 0 : opts.appliedSeq,
      };
      const subs = new Set<(s: SessionState) => void>();
      const events = eventHub();
      // 닫힌 세션은 아무것도 하지 않는다 — 타이머를 새로 만들지도, 구독자를 부르지도 않는다(F-468)
      let closed = false;
      const set = (p: Partial<SessionState>) => {
        if (closed) return;
        state = { ...state, ...p };
        subs.forEach((f) => f(state));
      };
      let failNext = false;
      /** 저장 미룸(deferSave) — 편집은 받되 저장하지 않고 저장 중으로 둔다 */
      let deferred = false;
      let timer: ReturnType<typeof setTimeout> | null = null;
      let hiddenOthers: Participant[] = state.others;
      /** 서버가 확인한 상태(복구 사본의 기준 — 406r keepSource) */
      const base = new Y.Doc();
      Y.applyUpdate(base, Y.encodeStateAsUpdate(doc));
      let keptOn = false;
      /** 서버가 확인하지 못한 편집 — 보관할 수 있으면 kept, 아니면 err */
      const hold = (why: string, retry: boolean) => {
        const kept = !!opts.canKeep || keptOn;
        set({ kept, save: { kind: kept ? 'kept' : 'err', at: state.save.at, why, retry } });
      };
      /** upto = 예약할 때까지의 갱신 · n = 그때의 미저장 수 — ACK는 그것만 확인한다(창을 연 뒤 편집은 창이 닫혀 보낼 때까지 미확인, TP6404-03) */
      const land = (upto: Uint8Array = Y.encodeStateAsUpdate(doc, Y.encodeStateVector(base)), n = state.unsaved) => {
        timer = null;
        if (closed) return;
        if (failNext) {
          failNext = false;
          hold('서버 저장 실패', true);
          return;
        }
        control.saves += 1;
        Y.applyUpdate(base, upto);
        const left = Math.max(0, state.unsaved - n);
        if (left > 0) return set({ unsaved: left, save: { kind: 'run', at: new Date(), why: null, retry: false } });
        keptOn = false;
        set({ unsaved: 0, kept: false, keepFailed: false, save: { kind: 'ok', at: new Date(), why: null, retry: false } });
      };
      const save = () => {
        if (opts.perf || closed) return;
        if (state.lock) return hold(LOCK_WHY[state.lock.reason], false);
        if (state.conn !== 'online') return hold('연결 끊김', false);
        set({ save: { kind: 'run', at: state.save.at, why: null, retry: false } });
        if (deferred) return;
        if (timer) clearTimeout(timer);
        timer = null;
        if (!opts.ackDelay) land();
        else {
          const upto = Y.encodeStateAsUpdate(doc, Y.encodeStateVector(base));
          const n = state.unsaved;
          timer = setTimeout(() => land(upto, n), opts.ackDelay);
        }
      };
      const onUpdate = (u: Uint8Array, origin: unknown) => {
        if (origin === REMOTE) return Y.applyUpdate(base, u);
        set({ unsaved: state.unsaved + 1 });
        save();
      };
      doc.on('update', onUpdate);
      const session: ModelSession = {
        doc,
        name,
        getState: () => state,
        subscribe(fn) {
          subs.add(fn);
          return () => subs.delete(fn);
        },
        setLocal() {},
        async reconnect() {
          if (closed) return { n: 0, ok: false, why: '닫힌 화면' };
          const n = state.unsaved;
          set({ conn: 'online', others: hiddenOthers });
          let r: ReconnectResult;
          if (!n) {
            if (state.save.kind !== 'ok') set({ save: { kind: 'ok', at: state.save.at ?? new Date(), why: null, retry: false } });
            r = { n, ok: true };
          } else {
            save();
            if (timer) {
              clearTimeout(timer);
              land();
            }
            const ok = state.save.kind === 'ok';
            r = ok ? { n, ok } : { n, ok, why: state.save.why ?? '서버 저장 실패' };
          }
          events.emit({ t: 'reconnected', ...r });
          return r;
        },
        retry() {
          if (closed) return false;
          save();
          if (timer) {
            clearTimeout(timer);
            land();
          }
          const ok = state.save.kind === 'ok';
          if (ok) events.emit({ t: 'saved' });
          return ok;
        },
        onActivity() {},
        onEvent: (fn) => events.on(fn),
        keepSource() {
          if (closed || !state.unsaved) return null;
          return { base: toSnapshot(base), update: Y.encodeStateAsUpdate(doc, Y.encodeStateVector(base)) };
        },
        markKept(kept, failed) {
          keptOn = kept && state.unsaved > 0;
          const k = state.save.kind;
          set({ kept: keptOn, keepFailed: !kept && state.unsaved > 0 && (failed === true || !!state.keepFailed), save: keptOn && k === 'err' ? { ...state.save, kind: 'kept' } : !keptOn && k === 'kept' ? { ...state.save, kind: 'err' } : state.save });
        },
        deferSave(on) {
          if (closed || deferred === on) return;
          deferred = on;
          // 풀면 미루는 동안 쌓인 편집을 한 번에 저장(목업 977 close — savePending이면 dirty)
          if (!on && state.unsaved > 0) save();
        },
        close() {
          if (closed) return;
          closed = true;
          base.destroy();
          doc.off('update', onUpdate);
          if (timer) clearTimeout(timer);
          timer = null;
          subs.clear();
          events.clear();
          control.session = null;
          doc.destroy();
        },
      };
      control.session = session;
      control.failNextSave = () => {
        failNext = true;
      };
      control.setConn = (c) => {
        if (c !== 'online') hiddenOthers = state.others;
        set({ conn: c, others: c === 'online' ? hiddenOthers : [] });
        if (c === 'offline' && state.unsaved) hold('연결 끊김', false);
      };
      control.lock = (reason, ver) => {
        set({ lock: ver === undefined ? { reason } : { reason, ver } });
        if (state.unsaved) hold(LOCK_WHY[reason], false);
      };
      control.setOthers = (list) => {
        hiddenOthers = list;
        if (state.conn === 'online') set({ others: list });
      };
      control.setReadOnly = (why) => set({ readOnly: why });
      control.remote = (fn) => doc.transact(() => fn(doc), REMOTE);
      control.setApplied = (seq) => set({ appliedSeq: seq });
      control.flush = () => {
        if (timer) {
          clearTimeout(timer);
          land();
        }
      };
      return session;
    },
  };
  return port;
}

/* ---------- 오프라인 포트(시험용) ---------- */
/** 서버 연결 없음 — 빈 문서 + 연결 끊김(#ban-off). 편집은 화면에만 있고 서버에 쓰지 않는다 */
export function offlinePort(): CollabPort {
  return { open: (name, meta) => memoryPort({ conn: 'offline' }).open(name, meta, null) };
}

/* ---------- 지금 쓰는 포트 ---------- */
/** 기본 = 실제 collab 서버 포트. 처음 부를 때 만든다(가져오기만으로 WebSocket을 열지 않게 — 여는 것은 open 때) */
let current: CollabPort | null = null;
/** 화면이 여는 포트 — 시험 · 속도 측정은 memoryPort를 끼운다 */
export const collabPort = (): CollabPort => (current ??= hocusPort());
export function installCollabPort(p: CollabPort): () => void {
  const prev = current;
  current = p;
  return () => {
    current = prev;
  };
}
