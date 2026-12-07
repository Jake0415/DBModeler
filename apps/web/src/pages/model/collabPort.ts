// 403 protocol.ts 대기 — T-P2-406w
/**
 * 공동 편집 연결 포트 — 화면은 이 포트로만 서버와 만난다(조정자 결정 ②). 403(apps/collab) 병합 전이라 실제 서버 연결은 없다.
 * - 화면은 로컬 Y.Doc 위에서 model-doc 원자 연산(edits.ts)으로만 편집하고, 연결 · 저장 · 잠김 · 접속자는 이 세션 값으로만 그린다.
 * - 구현 둘: memoryPort(시험 · 성능 — 시드 · ACK 지연 · 다음 저장 실패 · readOnly · 가짜 접속자) · offlinePort(406w 전 실행 기본 — 빈 문서 + 연결 끊김).
 * - 실제 서버(@hocuspocus/provider · ACK · 재연결 · 거부 처리 · F-393 유휴 만료 방지 요청)는 T-P2-406w.
 * 아래 ServerNotice · RejectReason · DenyReason은 403 지시서 11번(protocol.ts)의 이름을 그대로 최소로 옮긴 것 — 406w가 model-doc 것으로 바꾼다.
 */
import * as Y from 'yjs';
import { createDoc, fromSnapshot, type DocMeta, type Snapshot } from '@neodb/model-doc';

/* ---------- 403 protocol.ts 최소 사본 ---------- */
export type RejectReason = 'read-only' | 'update-too-large' | 'rate-limited' | 'incomplete' | 'invalid';
/** 연결 닫기 사유(provider에는 코드 없이 사유 글만 온다) */
export type DenyReason = 'unauthorized' | 'expired' | 'revoked' | 'forbidden' | 'not-found' | 'owner-conflict' | 'server-shutdown' | 'unsupported-sync-type';
export type VersionState = 'edit' | 'review' | 'confirmed';
export type ServerNotice =
  | { t: 'hello'; conn: string }
  | { t: 'ack'; seq: number; n: number }
  | { t: 'reject'; reason: RejectReason; seq: number }
  | { t: 'fixed'; ids: string[] }
  | { t: 'save-failed' }
  | { t: 'state'; state: VersionState; ver?: number };

/** 문서 이름 — 403과 같은 꼴 `model:<areaId>:<ver>` */
export const docName = (areaId: string, ver: number): string => `model:${areaId}:${ver}`;

/* ---------- 세션 값 ---------- */
export type ConnState = 'connecting' | 'online' | 'offline';
/** 저장 표시 4단계(02-flows 422줄) — ok 저장됨(서버) · run 저장 중 · kept 브라우저에 보관됨 · err 저장 안 됨. idle = 아직 쓸 것이 없음 */
export type SaveKind = 'idle' | 'ok' | 'run' | 'kept' | 'err';
export interface SaveState {
  kind: SaveKind;
  /** 마지막 서버 저장 시각(ok) */
  at: Date | null;
  /** 서버에 못 쓴 이유 — ‘서버 저장 실패’ · ‘연결 끊김’ · ‘다른 탭 저장과 충돌’ … */
  why: string | null;
  /** [다시 시도]를 보일까(저장 실패만) */
  retry: boolean;
  /** 속도 측정 모드 — ‘속도 측정 · 저장 안 함’ */
  perf?: boolean;
}
/**
 * 이후 편집을 막는 이유(BH-model-032 ~ 035 · 426 · 428 · 429) — 403의 state 알림 · 닫기 사유를 화면 사유로 옮긴 것.
 * stale-tab 다른 탭 저장과 충돌 · review 확정 신청됨 · confirmed 확정됨 · next 확정되고 다음 버전 시작 · revoked 권한 회수 · area-gone 영역 삭제 · 사용 중지
 */
export type LockReason = 'stale-tab' | 'review' | 'confirmed' | 'next' | 'revoked' | 'area-gone';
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
  /** 포트가 정한 조회 전용(서버 readOnly) — 이유 글 */
  readOnly: string | null;
  lock: { reason: LockReason; ver?: number } | null;
  /** 서버가 확인하지 않은 편집이 이 브라우저에 보관됐나(복구 사본 — 지금은 포트가 kept를 줄 때만) */
  kept: boolean;
  /** 서버가 아직 확인하지 않은 내 편집 수 */
  unsaved: number;
  /** 나를 뺀 접속자 */
  others: Participant[];
}
export interface ReconnectResult {
  /** 끊긴 동안 내 편집 수 */
  n: number;
  ok: boolean;
  why?: string;
}
export interface ModelSession {
  readonly doc: Y.Doc;
  readonly name: string;
  getState(): SessionState;
  subscribe(fn: (s: SessionState) => void): () => void;
  /** 내 선택 · 편집 중 엔터티를 다른 접속자에게(인식 정보) */
  setLocal(local: { selected: string | null; editing: string | null }): void;
  reconnect(): Promise<ReconnectResult>;
  /** [다시 시도] — 서버 저장을 다시 */
  retry(): boolean;
  /** 사용자 활동 — 세션 유휴 만료를 늦추는 주기 요청의 자리(F-393 — 실제 요청은 406w) */
  onActivity(): void;
  close(): void;
}
export interface CollabPort {
  open(name: string, meta: DocMeta, local: unknown): ModelSession;
}

/** 이 탭의 편집 표시(Y 트랜잭션 origin) — 되돌리기는 이것만 따라간다(사용자별 되돌리기) */
export const LOCAL: { readonly tab: string } = { tab: 'local' };
/** 다른 접속자의 편집(시험 · 흉내) */
export const REMOTE: { readonly tab: string } = { tab: 'remote' };

const IDLE: SaveState = { kind: 'idle', at: null, why: null, retry: false };

/* ---------- 메모리 포트 ---------- */
export interface MemoryPortOptions {
  /** 시드 — 스냅숏 또는 문서를 채우는 함수 */
  seed?: Snapshot | ((doc: Y.Doc) => void);
  /** 저장 ACK 지연(ms) — 0이면 바로(같은 틱) */
  ackDelay?: number;
  conn?: ConnState;
  readOnly?: string | null;
  others?: Participant[];
  /** 서버에 못 쓴 편집을 이 브라우저에 보관할 수 있나(복구 사본 — 기본 아니오: 보관은 이 작업 밖) */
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
  /** ACK 지연을 기다리는 저장을 지금 끝낸다 */
  flush(): void;
  /** 서버가 받은 저장 수 */
  saves: number;
}

const hhmmOf = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
export { hhmmOf };

const LOCK_WHY: Record<LockReason, string> = {
  'stale-tab': '다른 탭 저장과 충돌',
  review: '버전 잠김',
  confirmed: '버전 잠김',
  next: '버전 잠김',
  revoked: '권한 변경',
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
      };
      const subs = new Set<(s: SessionState) => void>();
      const set = (p: Partial<SessionState>) => {
        state = { ...state, ...p };
        subs.forEach((f) => f(state));
      };
      let failNext = false;
      let timer: ReturnType<typeof setTimeout> | null = null;
      let hiddenOthers: Participant[] = state.others;
      /** 서버가 확인하지 못한 편집 — 보관할 수 있으면 kept, 아니면 err */
      const hold = (why: string, retry: boolean) => {
        const kept = !!opts.canKeep;
        set({ kept, save: { kind: kept ? 'kept' : 'err', at: state.save.at, why, retry } });
      };
      const land = () => {
        timer = null;
        if (failNext) {
          failNext = false;
          hold('서버 저장 실패', true);
          return;
        }
        control.saves += 1;
        set({ unsaved: 0, kept: false, save: { kind: 'ok', at: new Date(), why: null, retry: false } });
      };
      const save = () => {
        if (opts.perf) return;
        if (state.lock) return hold(LOCK_WHY[state.lock.reason], false);
        if (state.conn !== 'online') return hold('연결 끊김', false);
        set({ save: { kind: 'run', at: state.save.at, why: null, retry: false } });
        if (!opts.ackDelay) land();
        else timer = setTimeout(land, opts.ackDelay);
      };
      const onUpdate = (_u: Uint8Array, origin: unknown) => {
        if (origin === REMOTE) return;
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
          const n = state.unsaved;
          set({ conn: 'online', others: hiddenOthers });
          if (!n) {
            if (state.save.kind !== 'ok') set({ save: { kind: 'ok', at: state.save.at ?? new Date(), why: null, retry: false } });
            return { n, ok: true };
          }
          save();
          if (timer) land();
          const ok = state.save.kind === 'ok';
          return ok ? { n, ok } : { n, ok, why: state.save.why ?? '서버 저장 실패' };
        },
        retry() {
          save();
          if (timer) land();
          return state.save.kind === 'ok';
        },
        onActivity() {},
        close() {
          doc.off('update', onUpdate);
          if (timer) clearTimeout(timer);
          subs.clear();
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

/* ---------- 오프라인 포트(406w 전 실행 기본) ---------- */
/** 서버 연결이 아직 없다 — 빈 문서 + 연결 끊김(#ban-off). 편집은 화면에만 있고 서버에 쓰지 않는다 */
export function offlinePort(): CollabPort {
  return { open: (name, meta) => memoryPort({ conn: 'offline' }).open(name, meta, null) };
}

/* ---------- 지금 쓰는 포트 ---------- */
let current: CollabPort = offlinePort();
/** 화면이 여는 포트 — 406w가 실제 서버 포트로 바꾼다. 시험 · 속도 측정은 memoryPort를 끼운다 */
export const collabPort = (): CollabPort => current;
export function installCollabPort(p: CollabPort): () => void {
  const prev = current;
  current = p;
  return () => {
    current = prev;
  };
}
