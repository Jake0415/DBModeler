/**
 * 공동 편집 세션 상태 기계(T-P2-406w) — provider 없이 시험할 수 있는 순수 부분.
 * 입력: 연결 상태 · 첫 동기화 · stateless 알림(ServerNotice) · 닫기 사유 · 나가려는 원시 메시지 · 서버 상태 벡터 · 로컬 편집 · 타이머
 * → 출력: SessionState · SessionEvent · 송신 허용 여부.
 *
 * 문서 셋(수정 1 — ‘서버에 들어가지 못한 편집’과 ‘재연결 때 보낼 문서’를 분리, 리뷰 TP2406w-02 ~ 05):
 * - ui: 화면이 고치는 문서(session.doc). 서버에서 온 갱신도 여기에 반영된다.
 * - wire: provider에 붙은 문서 — 실제로 보내기로 한 것 + 서버에서 온 것만. 끊김 · 잠김 · 저장 실패 · 거부 중의 편집은 wire로 넘기지 않는다
 *   (provider가 끊긴 동안 개별 갱신을 쌓았다가 동기화 응답보다 먼저 보내는 일이 없다 — 02).
 * - base: 영구 저장이 증명된 상태(서버에서 온 갱신 + 지금 연결에서 ACK된 프레임의 내용). held = ui − base — 삭제 집합도 base가 가진 것을 뺀다(04 · R1-02).
 * - 원칙(수정 2): 영구 저장을 증명할 수 없는 편집은 보관한다. 저장됨 · held 해제의 근거는 지금 연결에서 그 편집을 담은 프레임의 ACK뿐 — 상태 벡터 포함으로는 판정하지 않는다.
 *
 * 규칙(설계 §13.1 266 ~ 281 · 02-flows §5.6.1 · 목업 model.html saveData 390 ~ 418 · setOffline 1730 ~ 1740):
 * - 접속 완료 = 첫 동기화 + state 알림 둘 다. 처음 접속 전에는 편집을 막는다.
 * - 저장 표시: ACK를 받을 송신(동기화 2단계 포함)이 하나라도 남거나 확인 안 된 편집이 있으면 ‘저장 중’(01). 조회 전용 연결의 2단계는 보내지 않는다(서버가 ACK하지 않음).
 * - 끊김: 로컬 편집은 허용(ui에만), 재연결 때 서버 상태 벡터 기준으로 한 번만 보낸다 — 2단계 응답(이전 연결의 미확인 송신)을 먼저, 그 뒤 끊긴 동안의 편집을 갱신 하나로.
 * - 송신 차단: 지금 연결의 state(쓰기 허용)를 받기 전 · 잠김 · 저장 실패 · 거부 · 보관 · rate-limited 대기 · 조회 전용이면 2단계를 포함한 쓰기 메시지를 소켓으로 내보내지 않는다(03 · R1-01).
 *   provider의 2단계 응답을 막았으면 쓰기가 허용될 때 세션이 직접 보낸다(link.sendRaw).
 * - 거부(reject): 서버 상태 벡터로 떼어(held) 두고 끊는다 — 다시 보내지 않는다(D-040 ② · F-105). rate-limited만 새 wire로 서버본을 받고 떼어 둔 갱신을 한 번 적용(05 · D-051).
 * - 이전 연결의 미확인 송신은 다음 연결의 2단계가 싣고(삭제 집합 전체 + 서버에 없는 구조) 그 ACK로만 확인한다 — 서버가 이미 가진 내용의 ACK는 앞선 저장 뒤에 온다(server.ts 330 ~ 334).
 *   단, 저장 미룸 창의 기준 문서가 있으면 새 wire에서 선행 차이 한 프레임 뒤에 보류 편집을 원래 단위로 보낸다(rewire — T-P6-404 D-191).
 * - 장부(T-P6-404 수정 2): 송신은 emit 하나로만 — 프레임마다 실은 내 편집 수(k)를 한 번만 붙이고, ACK n개 = 장부 앞 n개(FIFO). 서버가 이미 가져 프레임이
 *   생기지 않은 편집은 앞 프레임의 ACK로 함께 정리(ride). wire 트랜잭션 안(afterSent · ACK)에서는 wire에 적용하지 않는다(pump — RR1-01 · 04).
 * - 저장 실패 중 끊기면 미확인 편집을 자동으로 다시 보내지 않고 보관(parked) — [다시 시도]에서만 다시 보낸다. 복구 알림(readOnly false)만으로는 저장됨이 아니다(06 · R1-04 · R1-05).
 * - rate 대기 중 생긴 편집은 보내지 않고 보관(R1-03).
 * - 타이머는 이 세션 하나가 갖는다(F-468).
 */
import * as Y from 'yjs';
import { toSnapshot, transactAtomic, type DenyReason, type DocState, type RejectReason, type ServerNotice } from '@neodb/model-doc';
import { COLLAB_ROLE_CHANGED } from '@neodb/domain';
import type { ModelSaveState } from '../../model-confirm/types';
import {
  LOCK_WHY,
  eventHub,
  type ConnState,
  type LockReason,
  type ModelSession,
  type OpenLocal,
  type Participant,
  type ReconnectResult,
  type SaveState,
  type SessionState,
} from '../collabPort';
import { createActivity } from './activity';

/** provider를 감싼 연결 — 재연결 시점은 세션이 정하므로 provider 자체 재시도는 쓰지 않는다 */
export interface Link {
  /** 지금 연결 시도 */
  connect(): void;
  /** 연결을 끊고 자동 재시도를 멈춘다 */
  disconnect(): void;
  destroy(): void;
  /** 인식 정보(내 선택 · 편집 중 엔터티) */
  setLocal(local: { selected: string | null; editing: string | null }): void;
  /** 원시 메시지를 소켓으로(세션이 만든 2단계 응답 — state를 받은 뒤 보낸다, R1-01) */
  sendRaw(raw: Uint8Array): void;
}
/** 연결 하나(provider + 그 문서 wire) */
export interface LinkHandle {
  link: Link;
  /** provider에 붙은 문서 — 처음엔 비어 있고 서버본을 받는다 */
  wire: Y.Doc;
  /** 이 wire 갱신이 서버에서 온 것인가(provider origin) */
  isRemote(origin: unknown): boolean;
  /** 내 편집 가능 여부(인식 정보 mode) */
  setMode?(mode: 'edit' | 'view'): void;
}
/** provider → 세션 입력 */
export interface Feed {
  status(s: 'connecting' | 'connected' | 'disconnected'): void;
  synced(): void;
  notice(n: ServerNotice): void;
  /** 이 연결로 반영한 서버 저장 순번이 커짐(seq 알림 — trackAppliedSeq onChange) */
  applied(seq: number): void;
  /** 연결 닫힘 · 인증 거부 — 사유 글(DenyReason, 네트워크 끊김이면 빈 글) */
  closed(reason: string): void;
  /** 소켓으로 나가려는 원시 메시지 — false면 내보내지 않는다(송신 차단) */
  sent(raw: Uint8Array): boolean;
  /** 메시지를 소켓으로 내보낸 뒤 */
  afterSent(): void;
  /** 서버의 동기화 1단계 — 서버 상태 벡터(Y.encodeStateVector) */
  serverSv(sv: Uint8Array): void;
  others(list: Participant[]): void;
}
export interface SessionInit {
  /** 화면 문서(ui) */
  doc: Y.Doc;
  name: string;
  /** 연결 하나를 만든다 — 처음 · rate-limited 재시도(새 wire) 때 부른다. feed는 그 연결 전용(이전 연결의 늦은 사건은 버린다) */
  makeLink(feed: Feed): LinkHandle;
  /** 열 때 화면이 받은 버전 상태 */
  openState?: DocState | null;
  touch?: OpenLocal['touch'];
}

/** 재연결 지연(ms) — 1 · 2 · 4 · 8 · 16 · 30초, 그 뒤 30초 */
export const BACKOFF: readonly number[] = [1000, 2000, 4000, 8000, 16000, 30000];

/** 포트 조회 전용 이유 — 흐린 도구 툴팁 끝 · 편집을 막는 토스트(runtimeBlock) 글 */
export const RO = {
  connecting: '서버와 연결하는 중입니다 — 연결되면 편집할 수 있습니다',
  start: '서버가 이 연결을 조회 전용으로 열었습니다 — 편집 권한을 확인하세요',
  changed: '편집 권한이 바뀌었습니다 — 새로고침하세요',
  saveFailed: '서버 저장 실패로 잠시 조회 전용입니다 — 서버가 복구되면 다시 편집할 수 있습니다',
  rateWait: '서버가 잠시 쓰기를 늦추고 있습니다 — 다시 연결해 저장하는 동안 기다려 주세요',
  rejected: '이 탭에서는 더 편집할 수 없습니다 — 새로고침하세요',
} as const;

/** ui에 반영하는 서버 갱신의 origin(화면 되돌리기 · 미저장 수에 들어가지 않음) */
export const FROM_SERVER: { readonly tab: string } = { tab: 'server' };
/** wire로 넘기는 내 편집의 origin(provider가 갱신 메시지로 보낸다) */
const OUT = { tab: 'out' };

const MSG_SYNC = 0;
const MSG_SYNC_REPLY = 4;
const SYNC_STEP2 = 1;
const SYNC_UPDATE = 2;
const MAX_UPDATE_BYTES = 1 << 20; // apps/collab config.ts 기본 상한

/** wire에 일부만 적용되면 그 프레임 ACK로 전체를 확인할 수 없다. 구조 · 참조 · 삭제 대상부터 확인한다(complete.ts). */
function missingClient(wire: Y.Doc, update: Uint8Array): number | null {
  const { structs, ds } = Y.decodeUpdate(update);
  const end = new Map<number, number>();
  const have = (client: number) => end.get(client) ?? Y.getState(wire.store, client);
  for (const s of structs) {
    if (s instanceof Y.Skip) continue;
    const { client, clock } = s.id;
    if (clock > have(client)) return client;
    end.set(client, Math.max(have(client), clock + s.length));
  }
  for (const s of structs) {
    if (!(s instanceof Y.Item)) continue;
    for (const id of [s.origin, s.rightOrigin, s.parent]) {
      if (id instanceof Y.ID && id.clock >= have(id.client)) return id.client;
    }
  }
  for (const [client, ranges] of ds.clients) {
    if (ranges.some((r) => r.clock + r.len > have(client))) return client;
  }
  return null;
}

/** 이 문서의 쓰기 메시지 — collab messages.ts isWriteMessage와 같은 뜻(Sync · SyncReply의 동기화 2단계 · 갱신) + 실린 Yjs 갱신 */
export function parseWrite(raw: Uint8Array, name: string): { kind: 'step2' | 'update'; payload: Uint8Array } | null {
  let i = 0;
  const uint = (): number => {
    let n = 0,
      mult = 1;
    for (;;) {
      if (i >= raw.length) return -1;
      const b = raw[i++]!;
      n += (b & 0x7f) * mult;
      if (b < 0x80) return n;
      mult *= 128;
    }
  };
  const len = uint();
  if (len < 0 || i + len > raw.length) return null;
  const doc = new TextDecoder().decode(raw.subarray(i, i + len));
  i += len;
  if (doc !== name) return null;
  const type = uint();
  if (type !== MSG_SYNC && type !== MSG_SYNC_REPLY) return null;
  const sub = uint();
  const kind = sub === SYNC_STEP2 ? 'step2' : sub === SYNC_UPDATE ? 'update' : null;
  if (!kind) return null;
  const n = uint();
  const payload = n >= 0 && i + n <= raw.length ? raw.slice(i, i + n) : new Uint8Array([0, 0]);
  return { kind, payload };
}
/** 쓰기 메시지 종류만 */
export function writeKind(raw: Uint8Array, name: string): 'step2' | 'update' | null {
  return parseWrite(raw, name)?.kind ?? null;
}

const fromB64 = (s: string): Uint8Array => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** 서버에 들어가지 못한 편집 — Y.encodeStateAsUpdate(로컬, 서버 상태 벡터(base64)) */
export function heldSince(doc: Y.Doc, sv: string | Uint8Array | null): Uint8Array {
  return sv === null ? Y.encodeStateAsUpdate(doc) : Y.encodeStateAsUpdate(doc, typeof sv === 'string' ? fromB64(sv) : sv);
}

const varUint = (out: number[], n: number) => {
  while (n >= 0x80) {
    out.push((n % 128) | 0x80);
    n = Math.floor(n / 128);
  }
  out.push(n);
};
type Ranges = Map<number, Array<{ clock: number; len: number }>>;
/** Yjs V1 삭제 집합 인코딩(yjs writeDeleteSet과 같은 바이트 — 클라이언트 내림차순 · 범위 순서 그대로) */
function encodeDs(ds: Ranges): Uint8Array {
  const out: number[] = [];
  varUint(out, ds.size);
  for (const [client, items] of [...ds.entries()].sort((a, b) => b[0] - a[0])) {
    varUint(out, client);
    varUint(out, items.length);
    for (const it of items) {
      varUint(out, it.clock);
      varUint(out, it.len);
    }
  }
  return Uint8Array.from(out);
}
/** a − b(클라이언트별 [clock, clock+len) 범위 빼기) */
function minusRanges(a: Ranges, b: Ranges): Ranges {
  const out: Ranges = new Map();
  for (const [client, items] of a) {
    const cut = b.get(client) ?? [];
    const keep: Array<{ clock: number; len: number }> = [];
    for (const it of items) {
      let pieces = [{ s: it.clock, e: it.clock + it.len }];
      for (const c of cut) {
        const cs = c.clock,
          ce = c.clock + c.len;
        pieces = pieces.flatMap((p) => (ce <= p.s || cs >= p.e ? [p] : [...(cs > p.s ? [{ s: p.s, e: cs }] : []), ...(ce < p.e ? [{ s: ce, e: p.e }] : [])]));
      }
      for (const p of pieces) keep.push({ clock: p.s, len: p.e - p.s });
    }
    if (keep.length) out.set(client, keep);
  }
  return out;
}
/**
 * 보관 바이트(R1-02) = ui − base: 구조는 base 상태 벡터 밖의 것, 삭제 집합은 base가 이미 가진 삭제(ACK로 확인된 삭제 · 원격 삭제)를 뺀 것.
 * Y.encodeStateAsUpdate는 ui 삭제 집합 전체를 붙이므로 끝의 삭제 집합을 바꿔 붙인다(바이트가 예상과 다르면 안전하게 전체를 돌려준다).
 */
export function heldUpdate(ui: Y.Doc, base: Y.Doc): Uint8Array {
  const full = Y.encodeStateAsUpdate(ui, Y.encodeStateVector(base));
  // F-568: 대기 삭제 · 구조가 있으면 Yjs가 갱신에 합쳐(mergeUpdates) 끝의 삭제 집합이 ui 삭제 집합과 다르다 — 꼬리가 우연히 맞아도 바꿔 붙이지 않고 전체를
  if (ui.store.pendingDs !== null || ui.store.pendingStructs !== null) return full;
  const uiDs = Y.createDeleteSetFromStructStore(ui.store).clients as unknown as Ranges;
  const tail = encodeDs(uiDs);
  if (tail.length > full.length || tail.some((b, i) => full[full.length - tail.length + i] !== b)) return full;
  const ds = encodeDs(minusRanges(uiDs, Y.createDeleteSetFromStructStore(base.store).clients as unknown as Ranges));
  const r = new Uint8Array(full.length - tail.length + ds.length);
  r.set(full.subarray(0, full.length - tail.length));
  r.set(ds, full.length - tail.length);
  return r;
}
/** 동기화 2단계 메시지 — [문서 이름][Sync 0][2단계 1][갱신] */
export function step2Frame(name: string, payload: Uint8Array): Uint8Array {
  const out: number[] = [];
  const nb = new TextEncoder().encode(name);
  varUint(out, nb.length);
  out.push(...nb, 0, 1);
  varUint(out, payload.length);
  const r = new Uint8Array(out.length + payload.length);
  r.set(out);
  r.set(payload, out.length);
  return r;
}

/** 603 꽂는 자리(ModelConfirmHost.save) — ACK 기준 저장 상태(603 509 흐리게 이유의 근거) */
export function confirmSaveOf(s: SessionState, copies = 0): ModelSaveState {
  const waiting = s.unsaved > 0 || (s.pending ?? 0) > 0;
  return {
    serverSeq: s.ackSeq ?? 0,
    unsaved: waiting ? (s.save.why ?? (s.save.kind === 'run' ? '저장 중' : '서버 미저장')) : null,
    // 이 탭의 보관본(kept) + 이 버전의 다른 브라우저 보관본(T-P2-406r 복구 띠 — 603 509 이유의 둘째 갈래)
    localCopies: (s.kept ? 1 : 0) + copies,
    syncPending: null,
    offline: s.conn !== 'online',
  };
}

const DENY_LOGIN: Partial<Record<DenyReason, 'AUTH_REQUIRED' | 'SESSION_EXPIRED'>> = { 'session-invalid': 'AUTH_REQUIRED', 'session-expired': 'SESSION_EXPIRED' };

/**
 * 보낸 쓰기 하나(장부 — queue · inflight, T-P6-404 수정 2). ACK는 프레임 단위 FIFO(doc-ctl.ts 747 ~ 751)라 프레임마다 제 몫만 센다.
 * - kind: step2 = 동기화 2단계 · pre = 창을 열기 전(또는 창과 무관한) 편집 · retry = rate-limited 재시도 · deferred = 창 연 뒤 보류 편집 한 단위
 * - k = 이 프레임이 실은 내 편집 수 · ride = 이 프레임 뒤에 보냈지만 서버가 이미 가져 프레임이 생기지 않은 편집 수(이 프레임 ACK로 함께 정리 — RR1-04)
 * - payload = 실린 Yjs 갱신(그 프레임의 ACK가 오면 base에) · unit = 보류 편집의 원래 갱신 · extra = 이 2단계가 대신 확인받는 이전 연결의 송신
 * - stage = 새 wire가 이 2단계 전후로 받은 서버 갱신 — 이 2단계의 ACK(앞선 저장 뒤)로 base에 넣는다(RR1-02)
 */
interface Sent {
  kind: 'step2' | 'pre' | 'retry' | 'deferred';
  k: number;
  ride?: number;
  payload: Uint8Array;
  unit?: Uint8Array;
  extra?: Sent[];
  stage?: Uint8Array[];
}
/** 지금 wire에 적용하는 내 송신 하나 — provider가 낸 프레임(sent)에 k · 종류를 한 번만 붙인다 */
interface Arm {
  k: number;
  kind: Exclude<Sent['kind'], 'step2'>;
  unit?: Uint8Array;
  /** wire가 갱신을 냈다(provider가 보냈거나 대기열에 넣음) */
  emitted: boolean;
  /** 소켓으로 나간 프레임에 붙었다 */
  used: boolean;
  payload?: Uint8Array;
}
/** extra까지 펼친 장부 */
const flat = (l: Sent[]): Sent[] => l.flatMap((s) => [s, ...flat(s.extra ?? [])]);

export function createSession(init: SessionInit): { session: ModelSession; feed: Feed } {
  const ui = init.doc;
  const { name } = init;
  const base = new Y.Doc();
  const subs = new Set<(s: SessionState) => void>();
  const events = eventHub();
  let state: SessionState = {
    conn: 'connecting',
    save: { kind: 'idle', at: null, why: null, retry: false },
    readOnly: RO.connecting,
    lock: null,
    kept: false,
    unsaved: 0,
    others: [],
    pending: 0,
    ackSeq: 0,
    appliedSeq: null,
    held: null,
  };

  /* 내부 값 */
  let closed = false;
  /** 거부 · 로그인 · 문서 없음 · 권한 회수 — 다시 붙지 않는다 */
  let ended = false;
  /** rate 대기 중에 생긴 편집을 보관하고 편집 · 송신을 막음(R1-03) */
  let lost = false;
  let holdUnsent = false;
  /** 저장 실패 중 끊겼다 — 미확인 편집을 자동으로 다시 보내지 않고 보관([다시 시도]로만, R1-04 · R1-05) */
  let parked = false;
  /** [다시 시도]를 눌렀다 — 그 재연결의 끊김으로 다시 보관하지 않는다 */
  let retryArmed = false;
  /** 지금 연결에서 2단계 응답을 아직 못 보냄(state 전 · 막힘) — 허용되면 세션이 직접 보낸다 */
  let needStep2 = false;
  let serverSvRaw: Uint8Array | null = null;
  let online = false;
  let synced = false;
  let stateSeen = false;
  let everOnline = false;
  /** 지금 연결에서 보낸 쓰기(ACK 순서) */
  let queue: Sent[] = [];
  /** 이전 연결에서 보냈지만 ACK를 못 받은 쓰기 — 다음 연결의 2단계 응답이 싣고(삭제 집합 전체 + 서버에 없는 구조), 그 ACK로만 확인 */
  let inflight: Sent[] = [];
  /** wire로 넘기지 않은(끊김 · 차단 중) 내 편집 수 */
  let unsent = 0;
  let unsaved = 0;
  /** review-hidden으로 끝남 — 이 세션의 제출본은 보관하지 않는다(TP2604f-02) */
  let hiddenNow = false;
  /** 지금 wire에 적용 중인 내 송신(emit) — sent가 프레임에 붙인다 */
  let arm: Arm | null = null;
  /** pump 도는 중 — wire 트랜잭션 안(afterSent · ACK)에서 다시 wire에 적용하지 않는다(RR1-01) */
  let pumping = false;
  /** rate-limited 재시도 프레임(rateHeld)이 실을 내 편집 수 */
  let retryK = 0;
  /** 새로 만든 wire가 첫 2단계 ACK 전까지 받은 서버 갱신 — null이면 base에 바로(RR1-02) */
  let stage: Uint8Array[] | null = null;
  /** 지금 연결에서 2단계 응답을 내보냈(또는 막았)나 — 끊긴 동안의 편집은 그 뒤에 보낸다 */
  let step2Done = false;
  let saveFailed = false;
  /**
   * 영역 복구로 보관한 편집의 송신 차단(TP6G7B-RR1-03) — 미확인 편집이 남아 있는 동안은 [다시 시도](retry)로만 푼다.
   * 켜져 있는 동안 saveFailed도 유지한다(화면 = 저장 실패 · [다시 시도])
   */
  let restoreHold = false;
  /**
   * 저장 실패 당시 확인되지 않은 내 편집(ui − base) — 그 편집을 담은 프레임의 ACK로 base가 덮을 때까지 기억한다.
   * 복구 알림(readOnly:false)은 새 편집의 쓰기만 다시 허용하고 이것을 지우지 않는다 — 남아 있는 채 끊기면 보관(R2-01)
   */
  let failHeld: Uint8Array | null = null;
  /** 저장 실패를 보였다 — 다시 저장되면 ‘저장했습니다’ */
  let announceSaved = false;
  let docState: DocState | null = null;
  let serverRO: boolean | null = null;
  const baseline: DocState | null = init.openState ?? null;
  let roStart = false;
  let attempt = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let wasOffline = false;
  /** 재연결 동기화를 시작할 때 확인되지 않은 내 편집 수(재연결 문구의 n) */
  let reconnN: number | null = null;
  let waitN: number | null = null;
  let waiters: Array<(r: ReconnectResult) => void> = [];
  /** rate-limited 재시도: 대기 중(편집 · 송신 막음) · 새 wire에 한 번 적용할 갱신 · 한 번 썼나 */
  let rateWait = false;
  let rateHeld: Uint8Array | null = null;
  let rateRetried = false;
  /** 새 wire의 첫 2단계 응답 — 이전 송신은 rateHeld에 들어 있으므로 여기에 세지 않는다 */
  let fresh = false;
  let others: Participant[] = [];

  const activity = createActivity({
    touch: init.touch,
    now: () => Date.now(),
    onDenied: (code) => {
      if (closed || ended) return;
      events.emit({ t: 'login', code });
    },
  });

  /** 복구 사본 저장소에 보관됨(T-P2-406r markKept) — 서버가 확인하지 않은 편집이 없어지면 저절로 풀린다 */
  let keptOn = false;
  /** 브라우저 보관이 실패로 확인됨(TP2706f-01 keepFailed) — 보관 성공 · 미확인 편집 없음이면 풀린다 */
  let keepFail = false;
  const set = (p: Partial<SessionState>) => {
    if (closed) return;
    state = { ...state, ...p, unsaved, pending: queue.length };
    if (keptOn && unsaved === 0 && !state.held) keptOn = false;
    if (keepFail && unsaved === 0 && !state.held) keepFail = false;
    state = { ...state, keepFailed: keepFail };
    // 보관됨이면 ‘저장 안 됨’ 대신 ‘브라우저에 보관됨 · <이유>’(02-flows 422 · BH-model-030 · 032 ~ 035의 보관 갈래)
    // 보관이 풀리면(쓰기 실패 · 서버 확인) ‘보관됨’도 ‘저장 안 됨’으로 되돌린다(TP2406r-05)
    const k = state.save.kind;
    state = { ...state, kept: keptOn, save: keptOn && k === 'err' ? { ...state.save, kind: 'kept' } : !keptOn && k === 'kept' ? { ...state.save, kind: 'err' } : state.save };
    subs.forEach((f) => f(state));
  };
  const save = (kind: SaveState['kind'], why: string | null = null, retry = false, at: Date | null = state.save.at): SaveState => ({ kind, at, why, retry });
  const clearTimer = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  /** ui − base에 서버가 잃은 선행 변경도 보관한다. 덮어쓰기 · 삭제 전 값은 pre에만 남아 있다. */
  const heldNow = () => {
    const mine = heldUpdate(ui, base);
    return parked && pre ? Y.mergeUpdates([heldSince(pre, Y.encodeStateVector(handle.wire)), mine]) : mine;
  };
  /** 실린 것을 base에 — 대신 확인받은 이전 송신(그 송신이 대신 확인받던 것까지) 먼저 */
  const applySent = (s: Sent) => {
    for (const x of s.extra ?? []) applySent(x);
    // 새 wire가 받아 둔 서버 갱신 — 이 2단계 ACK는 앞선 저장 뒤에 오므로 이제 확인된 서버 상태(doc-ctl.ts 747)
    for (const u of s.stage ?? []) Y.applyUpdate(base, u);
    if (s.stage && s.stage === stage) stage = null;
    Y.applyUpdate(base, s.payload);
  };
  /** 그 프레임의 ACK가 왔다 — 실린 것(과 대신 확인받은 이전 송신)을 base에 · 제 몫(k)과 뒤따라 정리된 몫(ride)을 미저장에서 뺀다 */
  const confirm = (list: Sent[]) => {
    for (const s of list) {
      applySent(s);
      unsaved = Math.max(0, unsaved - s.k - (s.ride ?? 0));
    }
    // 저장 실패 당시 편집이 모두 ACK로 확인됐으면 자동 송신 차단을 푼다(R2-01)
    if (failHeld && (unsaved === 0 || Y.snapshotContainsUpdate(Y.snapshot(base), failHeld))) failHeld = null;
    // 영역 복구 뒤 지연 ACK로 모두 저장되면 다시 보낼 편집이 없다(TP6G7B-RR2-01).
    if (restoreHold && unsaved === 0) {
      restoreHold = false;
      saveFailed = false;
    }
  };

  /** 송신 차단 — 쓰기 메시지를 소켓으로 내보내지 않는다(03) */
  /** 지금 연결의 state(쓰기 허용)를 받기 전에도 막는다(R1-01) */
  const blocked = () => ended || lost || parked || rateWait || saveFailed || restoreHold || state.lock !== null || serverRO !== false;
  /**
   * 저장 미룸(deferSave — 중복 속성 해소 창, F-1770) — 창을 연 뒤 새로 생긴 내 편집만 붙잡는다. 그 전의 것(rate-limited 재시도 rateHeld ·
   * 끊긴 동안의 unsent · 진행 중 송신)은 미룸과 무관하게 지금 길 그대로 복구 · 전송된다(TP6404-01)
   */
  let deferred = false;
  /**
   * 창을 연 뒤의 내 편집 — 원래 갱신 단위 그대로 순서대로(TP6404-02: 합치지 않는다 — 각 갱신은 만들 때 이미 서버 상한 이하,
   * 관계 · FK 확정 한 트랜잭션 = 한 갱신이라 원자성 유지). 창을 닫으면 pump가 하나씩 프레임으로 보내고, 그 사이 막히면(끊김 등) 남은 것은 다시 보낼 수 있을 때 이어서.
   * ACK 전에 끊긴 보류 프레임은 새 연결의 2단계에 합쳐 싣지 않고(rewire — 새 wire) 이 목록 앞으로 되돌려 다시 하나씩(RR1-03)
   */
  let waitList: Uint8Array[] = [];
  /**
   * 창을 열 때 또는 빈 창을 닫을 때의 문서 — 보류 편집이 있으면 이후의 원격 갱신은 그 편집을 참조할 수 있어 섞지 않는다(RR4-02).
   * 창이 닫히고 목록이 비고 ACK 안 된 보류 프레임도 없을 때만 버린다(rewire 뒤 pre 재전송에 필요 — pre 시계 < 보류 시계라 pre 재전송이 먼저)
   */
  let pre: Y.Doc | null = null;
  /** 새 wire에서는 내 미송신 편집이 없어도 창 전 문서의 차이를 먼저 확인한다(RR4-03). */
  let needsPre = false;
  /** 지금 내 편집을 wire로 넘겨 보낼 수 있나 */
  const canForward = () => online && step2Done && !blocked();
  /** 미룸과 무관한(창을 열기 전) 내 편집의 기준 문서 */
  const preDoc = () => pre ?? ui;

  /* ---------- 연결(wire) ---------- */
  let gen = 0;
  let handle: LinkHandle;
  let offWire = () => {};
  const makeLink = () => {
    gen += 1;
    const my = gen;
    const guard =
      <A extends unknown[], R>(f: (...a: A) => R, dflt: R) =>
      (...a: A): R =>
        closed || my !== gen ? dflt : f(...a);
    const f: Feed = {
      status: guard((s: 'connecting' | 'connected' | 'disconnected') => feed.status(s), undefined),
      synced: guard(() => feed.synced(), undefined),
      notice: guard((n: ServerNotice) => feed.notice(n), undefined),
      applied: guard((seq: number) => feed.applied(seq), undefined),
      closed: guard((r: string) => feed.closed(r), undefined),
      sent: guard((raw: Uint8Array) => feed.sent(raw), false),
      afterSent: guard(() => feed.afterSent(), undefined),
      serverSv: guard((sv: Uint8Array) => feed.serverSv(sv), undefined),
      others: guard((l: Participant[]) => feed.others(l), undefined),
    };
    // 새 provider = 새 Y.Doc — 그 연결의 seq 알림을 받을 때까지 반영 순번을 모른다(F-624)
    if (state.appliedSeq !== null) set({ appliedSeq: null });
    handle = init.makeLink(f);
    const wire = handle.wire;
    const onWire = (u: Uint8Array, origin: unknown) => {
      if (closed) return;
      if (!handle.isRemote(origin)) {
        // 내 송신이 갱신을 냈다 — provider가 보냈거나(sent) 소켓이 닫혀 대기열에 넣었다
        if (origin === OUT && arm) {
          arm.emitted = true;
          arm.payload ??= u;
        }
        return;
      }
      // 서버에서 온 것 — 서버가 가진 것이므로 base에도(새 wire의 첫 2단계 ACK 전이면 stage에 두었다가 그 ACK로)
      if (stage) stage.push(u);
      else Y.applyUpdate(base, u);
      Y.applyUpdate(ui, u, FROM_SERVER);
    };
    wire.on('update', onWire);
    offWire = () => wire.off('update', onWire);
  };
  const dropLink = () => {
    offWire();
    handle.link.destroy();
  };

  /**
   * 내 송신 하나를 wire에 적용한다 — 송신 경로는 여기 하나(T-P6-404 수정 2). 적용 결과:
   * 소켓으로 나감(sent가 장부에 넣음) · 소켓이 닫혀 provider 대기열로(다음 연결의 2단계가 실음 — inflight) · 서버가 이미 가져 갱신이 생기지 않음(settle — RR1-04)
   */
  const emit = (u: Uint8Array, k: number, kind: Arm['kind'], unit?: Uint8Array) => {
    const a: Arm = { k, kind, ...(unit ? { unit } : {}), emitted: false, used: false };
    arm = a;
    try {
      // 05: rate-limited 재시도는 떼어 둔 갱신을 한 번에(transactAtomic)
      if (kind === 'retry') transactAtomic(handle.wire, (w) => Y.applyUpdate(w, u), OUT);
      else Y.applyUpdate(handle.wire, u, OUT);
    } finally {
      if (arm === a) arm = null;
    }
    if (a.used) return;
    if (a.emitted) inflight.push({ kind, k, payload: a.payload ?? u, ...(unit ? { unit } : {}) });
    else if (!handle.wire.store.pendingStructs && !handle.wire.store.pendingDs && Y.snapshotContainsUpdate(Y.snapshot(handle.wire), u)) settle(k);
    else {
      // 프레임이 없어도 적용이 끝나지 않았다면 원래 장부에 돌려놓고 저장 실패 안내를 유지한다.
      if (kind === 'deferred') waitList.unshift(u);
      else if (kind === 'retry') {
        rateHeld = u;
        retryK = k;
      } else unsent += k;
      parked = true;
      failWait('서버 저장 실패');
    }
  };
  /**
   * 보낼 것이 서버에 이미 있어 프레임이 생기지 않았다 — 앞서 보낸 마지막 프레임의 ACK로 함께 정리(ride). 앞서 보낸 것이 모두 ACK됐으면
   * (이 연결의 2단계까지) 이 갱신이 맞춘 서버 내용은 이미 저장된 것 — 바로 뺀다(RR1-04)
   */
  const settle = (k: number) => {
    const tail = queue.at(-1);
    if (tail) tail.ride = (tail.ride ?? 0) + k;
    else unsaved = Math.max(0, unsaved - k);
    pump();
  };

  /** D-191: 첫 동기화와 개별 갱신을 포함한 창 전 차이 하나가 검증 단위다. 보류 편집은 여기에 섞지 않는다. */
  const restorePre = () => {
    const wire = handle.wire;
    if (wire.store.pendingStructs || wire.store.pendingDs) return false;
    if (!needsPre && !rateHeld && !unsent) return true;
    const sv = Y.encodeStateVector(wire);
    const u = rateHeld ? Y.diffUpdate(rateHeld, sv) : heldSince(preDoc(), sv);
    if (u.byteLength > MAX_UPDATE_BYTES || missingClient(wire, u) !== null) return false;
    if (needsPre && unsaved) set({ held: heldNow() });
    // 동기 ACK · 거부로 장부가 바뀌기 전에 선행 프레임의 몫만 넘긴다.
    const k = rateHeld ? retryK : unsent;
    needsPre = false;
    if (rateHeld) retryK = 0;
    else unsent = 0;
    emit(u, k, rateHeld ? 'retry' : 'pre');
    return wire === handle.wire;
  };

  /**
   * 보낼 수 있는 것을 순서대로 프레임 하나씩 보낸다(RR1-01 — flushUnsent · drainWait를 대신): rate-limited 재시도(rateHeld) →
   * 끊긴 동안 · 막힌 동안의 편집(pre 기준 서버에 없는 것 하나로) → 창이 닫혔으면 보류 편집을 원래 단위로 하나씩(TP6404-02 — 합치지 않는다).
   * wire 트랜잭션 안(afterSent · ACK)에서 불리면 아무것도 하지 않는다 — 바깥 pump가 이어서 보내므로 프레임이 겹치거나 합쳐지지 않는다.
   * 창이 닫히고 보류 편집이 모두 확인되면 기준 문서(pre)를 버린다
   */
  const pump = (immediate?: Uint8Array) => {
    if (pumping || closed || ended) return;
    pumping = true;
    try {
      while (canForward()) {
        const retry = rateHeld !== null;
        const next = !retry && !unsent && !deferred ? waitList[0] : undefined;
        if (!retry && (!unsent || holdUnsent) && !next && !immediate) break;
        const ready = restorePre();
        if (!canForward()) break;
        const unit = next ?? immediate;
        if (!ready || (unit && missingClient(handle.wire, unit) !== null)) {
          if (immediate) unsent += 1;
          parked = true;
          failWait('서버 저장 실패');
          break;
        }
        if (retry) {
          rateHeld = null;
          // 대기 중 편집은 재시도에 섞지 않고 보관(R1-03 · D-051 ②)
          holdUnsent = unsent > 0;
          if (holdUnsent) lost = true;
        } else if (next) {
          const u = waitList.shift()!;
          emit(u, 1, 'deferred', u);
        } else if (immediate) {
          emit(immediate, 1, 'pre');
          immediate = undefined;
        }
      }
      if (pre && !needsPre && !deferred && waitList.length === 0 && !flat([...queue, ...inflight]).some((s) => s.kind === 'deferred')) {
        pre.destroy();
        pre = null;
      }
    } finally {
      pumping = false;
    }
  };

  /**
   * 연결을 다시 세울 때 확인 안 된 송신을 정리한다(goOffline · retry · rateRetry). 불변식: wire는 확인 안 된 보류 프레임을 새 연결의 2단계로 들고 가지 않는다(RR1-03).
   * - reconnect이고 창 전 기준 문서가 없으면 옛 길 — 그 wire를 그대로 두고 다음 2단계가 싣는다(inflight)
   * - 아니면 새 wire: 보류 프레임은 원래 단위로 waitList 앞에, 나머지 몫은 pre 재전송(reconnect — unsent) 또는 재시도 프레임(rate — retryK)으로
   */
  const rewire = (mode: 'reconnect' | 'rate') => {
    const all = [...inflight, ...queue];
    queue = [];
    const frames = flat(all);
    const def = frames.filter((s) => s.kind === 'deferred');
    if (mode === 'reconnect' && !pre && !def.length) {
      inflight = all;
      return;
    }
    inflight = [];
    // 앞 연결에서 복원하지 못한 선행 변경(창 기준 문서를 이미 버렸어도 — TP6406-01)도 새 연결에서 다시 복원한다
    needsPre = needsPre || pre !== null;
    waitList = [...def.map((s) => s.unit!), ...waitList];
    const resendK = all.reduce((a, s) => a + s.k + (s.ride ?? 0), 0) - def.reduce((a, s) => a + s.k, 0);
    if (mode === 'reconnect') unsent += resendK;
    else {
      retryK = resendK + unsent;
      unsent = 0;
    }
    fresh = true;
    stage ??= [];
    dropLink();
    makeLink();
  };

  /** 지금 연결이 쓰기를 허용하면 막아 둔 2단계 응답을 세션이 직접 보낸다(R1-01) — 이전 송신의 삭제 집합 전체 + 서버에 없는 구조를 싣는다 */
  const trySendStep2 = () => {
    if (!needStep2 || !serverSvRaw || !stateSeen || blocked()) return;
    needStep2 = false;
    handle.link.sendRaw(step2Frame(name, Y.encodeStateAsUpdate(handle.wire, serverSvRaw)));
  };

  const report = (r: ReconnectResult) => {
    waitN = null;
    wasOffline = false;
    const ws = waiters;
    waiters = [];
    ws.forEach((fn) => fn(r));
    events.emit({ t: 'reconnected', ...r });
  };
  const failWait = (why: string) => {
    if (waitN !== null) report({ n: waitN, ok: false, why });
  };

  const roText = (): string | null => {
    if ((ended || lost) && !state.lock) return RO.rejected;
    if (parked && !state.lock) return RO.saveFailed; // 잠금이 우선 — 잠금 안내는 화면 판정이(R3-01)
    if (!everOnline) return RO.connecting;
    if (rateWait || rateHeld) return RO.rateWait;
    if (docState && docState !== 'edit') return null; // 잠금(lock) 또는 처음부터 조회 전용 — 화면 판정이 이유를 갖는다
    if (serverRO) return saveFailed ? RO.saveFailed : roStart ? RO.start : RO.changed;
    return null;
  };

  /** 저장 표시 · 저장 완료 전환을 다시 정한다 */
  const refresh = (p: Partial<SessionState> = {}) => {
    if (ended) return set(p);
    if (lost) return set({ held: heldNow(), save: save('err', '대기 중 편집 보관'), readOnly: RO.rejected, ...p });
    // 잠금이 보관(parked)보다 우선 — 잠금 사유 · [다시 시도] 없음, 보관 · 송신 차단은 그대로(R3-01)
    if (state.lock) return set(unsaved > 0 ? { save: save('err', LOCK_WHY[state.lock.reason]), ...p } : p);
    if (parked) return set({ held: heldNow(), save: save('err', '서버 저장 실패', true), readOnly: RO.saveFailed, ...p });
    if (saveFailed) return set({ save: save('err', '서버 저장 실패', true), readOnly: roText(), ...p });
    // rate-limited 재시도 중 — 다시 연결해 저장하는 중(끊김 아님)
    if (rateWait || rateHeld) return set({ save: save('run'), readOnly: roText(), ...p });
    if (!online) return set(unsaved > 0 ? { save: save('err', (state.save.kind === 'err' || state.save.kind === 'kept') && state.save.why ? state.save.why : '연결 끊김', state.save.retry), ...p } : p);
    if (rateWait || rateHeld || queue.length > 0 || unsaved > 0) return set({ save: save('run'), readOnly: roText(), ...p });
    // 모두 서버가 가짐
    const wasRun = state.save.kind !== 'ok';
    rateRetried = false;
    set({ save: wasRun ? save('ok', null, false, new Date()) : state.save, held: null, readOnly: roText(), ...p });
    if (announceSaved) {
      announceSaved = false;
      events.emit({ t: 'saved' });
    }
    if (waitN !== null) report({ n: waitN, ok: true });
  };

  const goOnline = () => {
    online = true;
    attempt = 0;
    clearTimer();
    const first = !everOnline;
    everOnline = true;
    // 조회 전용 연결의 2단계 응답은 서버가 ACK하지 않는다 — 편집이 실리지 않은 것은 기다리지 않는다
    if (serverRO) queue = queue.filter((s) => s.k + (s.ride ?? 0) > 0 || s.stage);
    set({ conn: 'online', others, readOnly: roText() });
    trySendStep2();
    pump();
    if (!first && wasOffline) {
      const n = reconnN ?? unsaved;
      reconnN = null;
      if (parked && n > 0) report({ n, ok: false, why: state.lock ? LOCK_WHY[state.lock.reason] : '서버 저장 실패' }); // 다시 붙었지만 보관한 편집은 보내지 않음
      else if (n === 0) report({ n: 0, ok: true });
      else if (unsaved === 0) report({ n, ok: true });
      else waitN = n;
    }
    refresh();
  };

  const goOffline = (why = '연결 끊김') => {
    const was = online;
    online = false;
    synced = false;
    stateSeen = false;
    step2Done = false;
    serverSvRaw = null;
    needStep2 = false;
    reconnN = null;
    handle.link.disconnect();
    // 지금 연결에서 ACK를 못 받은 송신은 다음 연결의 2단계 응답으로(보류 프레임이 있으면 새 wire로 하나씩 — rewire) — 저장 실패 중 끊겼으면 자동으로 다시 보내지 않고 보관
    rewire('reconnect');
    if ((saveFailed || failHeld) && unsaved > 0 && !retryArmed) parked = true;
    wasOffline = wasOffline || was || waitN !== null;
    failWait(why);
    set({ conn: 'offline', others: [] });
    refresh(unsaved > 0 || why !== '연결 끊김' ? { save: save('err', why, saveFailed) } : {});
    schedule();
  };

  const schedule = (ms?: number, fn?: () => void) => {
    if (closed || ended || timer) return;
    const delay = ms ?? BACKOFF[Math.min(attempt, BACKOFF.length - 1)]!;
    attempt += 1;
    timer = setTimeout(() => {
      timer = null;
      if (closed || ended) return;
      (fn ?? (() => handle.link.connect()))();
    }, delay);
  };

  const end = (p: Partial<SessionState> = {}) => {
    ended = true;
    online = false;
    clearTimer();
    handle.link.disconnect();
    queue = [];
    set({ others: [], ...p, readOnly: p.lock ? null : RO.rejected });
  };

  const lockNow = (reason: LockReason): Partial<SessionState> => (unsaved > 0 ? { lock: { reason }, held: heldNow(), save: save('err', LOCK_WHY[reason]) } : { lock: { reason } });

  const lockWhy = (): string => (state.lock ? LOCK_WHY[state.lock.reason] : docState && docState !== 'edit' ? '버전 잠김' : saveFailed ? '서버 저장 실패' : '권한 변경');

  const onDeny = (reason: string) => {
    const login = DENY_LOGIN[reason as DenyReason];
    if (login) {
      end();
      events.emit({ t: 'login', code: login });
      return;
    }
    if (reason === 'session-revoked') {
      failWait(LOCK_WHY.revoked);
      end(lockNow('revoked'));
      return;
    }
    if (reason === 'account-expired') {
      // 사용 기한 지남(T-P4-305 · F-1239) — 회수와 같이 편집을 멈추고 다시 붙지 않는다(다시 붙어도 열리지 않음). 문구만 사용 기한용
      failWait(LOCK_WHY.expired);
      end(lockNow('expired'));
      return;
    }
    if (reason === COLLAB_ROLE_CHANGED) {
      // 역할 · 담당이 바뀌었지만 편집 역할은 남음(BH-model-427 · F-804) — 회수와 같이 편집을 멈추고 다시 붙지 않는다(다시 붙으면 세션 거부로 로그인 화면이 된다)
      failWait(LOCK_WHY['role-changed']);
      end(lockNow('role-changed'));
      return;
    }
    if (reason === 'not-found') {
      if (!everOnline) {
        end();
        events.emit({ t: 'gone' });
        return;
      }
      failWait(LOCK_WHY['area-gone']);
      end(lockNow('area-gone'));
      return;
    }
    if (reason === 'review-hidden') {
      // 결재 중 열람 범위 밖(T-P2-604f · BH-model-008 · TP2604f-02) — 저장 실패가 아니라 열람 거부다. 다시 붙지 않고,
      // 미확인 편집을 보관 대상으로 두지 않는다(held · 저장 실패 표시 없음 · keepSource null). hidden = 화면 · 복구 저장소가 제출본을 걷어 내는 신호
      failWait(LOCK_WHY.review);
      hiddenNow = true;
      inflight = [];
      unsaved = 0;
      end({ lock: { reason: 'review' }, hidden: true, held: null, unsaved: 0, pending: 0 });
      return;
    }
    goOffline(reason === 'unsupported-sync-type' ? '서버 동기화 오류' : '연결 끊김');
  };

  /** 05: 새 wire(새 provider)로 서버본을 받고 떼어 둔 갱신을 한 번 적용 */
  const rateRetry = () => {
    rateRetried = true;
    rateWait = true;
    // 대기 중 새로 생긴 편집을 재시도에 섞지 않도록 거부 시점의 문서를 고정한다.
    rateHeld = Y.encodeStateAsUpdate(preDoc());
    online = false;
    synced = false;
    stateSeen = false;
    step2Done = false;
    serverSvRaw = null;
    needStep2 = false;
    wasOffline = false;
    clearTimer();
    rewire('rate');
    // 표시 · 복구 사본은 확인 안 된 것 전부(ui − base) — 재시도 프레임(held)은 창 전 편집만 싣지만 보류 편집도 보관 대상(RR1-02)
    refresh({ held: heldNow(), readOnly: RO.rateWait });
    schedule(BACKOFF[1], () => {
      rateWait = false; // 새 연결의 2단계 응답 · 확인을 허용 — 편집은 적용이 끝날 때까지 rateHeld로 막는다
      handle.link.connect();
    });
  };

  const onNotice = (n: ServerNotice) => {
    switch (n.t) {
      case 'hello':
        return;
      case 'ack': {
        set({ ackSeq: n.seq });
        confirm(queue.splice(0, n.n));
        pump();
        // 떼어 둔 held(저장 실패 · 잠금 때)를 최신 ACK 기준으로 줄인다 — 부분 ACK로 저장된 편집이 복구 사본에 남지 않게(F-628 · TP3022-01)
        refresh(state.held && unsaved > 0 && !ended && !rateHeld ? { held: heldNow() } : {});
        return;
      }
      case 'reject': {
        if (n.reason === 'rate-limited' && !rateRetried && online) {
          rateRetry();
          return;
        }
        const held = heldSince(ui, n.sv);
        // CONFLICT_STATE = 사용 중지한 타입을 쓰는 편집(F-1176 — collab이 api 타입 중지 거절과 같은 코드로 거부)
        const why = n.reason === 'read-only' ? lockWhy() : n.reason === 'CONFLICT_STATE' ? '사용 중지한 타입' : '저장 실패';
        failWait(why);
        end({ held, save: save('err', why) });
        events.emit({ t: 'rejected', reason: n.reason as RejectReason, why });
        return;
      }
      case 'save-failed':
        saveFailed = true;
        failHeld = unsaved > 0 ? heldNow() : null; // ui − base는 앞서 기억한 미확인 편집을 포함한다
        announceSaved = true;
        failWait('서버 저장 실패');
        refresh({ held: heldNow() });
        return;
      case 'state': {
        const prevRO = serverRO;
        docState = n.state;
        serverRO = n.readOnly;
        if (!everOnline) roStart = n.readOnly;
        else if (prevRO === false && n.readOnly) roStart = false;
        stateSeen = true;
        // 영역 정리 = 조회 전용 + 알려진 정리 이유(off · deleted)일 때만(수정 1 TP6G7B-05 — 모르는 값 · 쓰기 허용과 함께 온 값은 기존 readOnly 처리)
        const areaClosed = n.readOnly && (n.areaClosed === 'off' || n.areaClosed === 'deleted');
        if (state.lock?.reason === 'area-gone' && !ended && !areaClosed && !n.readOnly && n.state === 'edit') {
          // 되살리기 · 다시 사용(수정 1 TP6G7B-04 · D-194 ② 열린 연결 재판정) — 쓰기가 다시 허용되면 같은 탭의 영역 잠금을 푼다.
          // 미확인 편집이 있으면 보관본(held)은 그대로 두고, 정리 전에 막힌 편집은 자동으로 다시 보내지 않는다 — 저장 실패와 같은 [다시 시도] 흐름(failHeld)
          if (unsaved > 0) {
            restoreHold = true; // 이후 상태 알림으로 풀리지 않는 송신 차단(RR1-03)
            saveFailed = true;
            failHeld = heldNow();
            announceSaved = true;
            set({ lock: null });
            refresh({ held: heldNow() });
          } else {
            saveFailed = false;
            set({ lock: null, readOnly: roText() });
          }
        } else if (areaClosed && everOnline && !state.lock) {
          // 열린 뒤 영역이 다른 곳에서 사용 중지 · 삭제됨(F-1837 · BH-model-035 · D-194) — collab은 조회 전용으로 알린다. 미확인 편집은 보관 대상(서버에 쓰지 않음).
          // 처음 접속부터 정리된 영역은 잠김이 아니라 조회 전용으로 연다(BH-model-527)
          failWait(LOCK_WHY['area-gone']);
          set({ ...lockNow('area-gone'), readOnly: null });
        } else if (n.state !== 'edit' && (baseline ?? 'edit') === 'edit' && !state.lock && (everOnline || baseline === 'edit')) {
          failWait(LOCK_WHY[n.state]);
          set({ ...lockNow(n.state), readOnly: null });
        } else {
          // 쓰기 허용 = 서버가 복구됨 — 그것만으로 미확인 편집을 저장됐다고 보지 않는다(각 프레임의 ACK로만, R1-05).
          // 실패 당시 편집의 차단(failHeld)은 그대로 — 그 ACK 전에 끊기면 보관하고 [다시 시도]로만 다시 보낸다(R2-01)
          // 영역 복구로 보관한 편집(restoreHold)은 이 알림으로 풀지 않는다(RR1-03)
          if (n.state === 'edit' && !n.readOnly && !restoreHold) saveFailed = false;
          set({ readOnly: roText() });
        }
        if (!online && synced && stateSeen && !ended) goOnline();
        else if (online) {
          trySendStep2();
          pump();
          refresh();
        }
        return;
      }
      case 'fixed':
        events.emit({ t: 'fixed', ids: n.ids, grp: n.grp });
        return;
      case 'batch':
        events.emit({ t: 'batch', kind: n.kind, changeBatchId: n.changeBatchId, seqTo: n.seqTo });
        return;
    }
  };

  const feed: Feed = {
    status(s) {
      if (closed || ended) return;
      if (s === 'connecting' && !everOnline) set({ conn: 'connecting' });
    },
    synced() {
      if (closed || ended) return;
      synced = true;
      if (!online && stateSeen) goOnline();
    },
    notice(n) {
      if (closed || ended) return;
      onNotice(n);
    },
    applied(seq) {
      if (closed) return;
      set({ appliedSeq: seq });
    },
    closed(reason) {
      if (closed || ended) return;
      if (!reason && !online && timer) return;
      onDeny(reason);
    },
    serverSv(sv) {
      if (closed) return;
      serverSvRaw = sv;
      if (wasOffline && reconnN === null) reconnN = unsaved;
    },
    sent(raw) {
      if (closed || ended) return false;
      const w = parseWrite(raw, name);
      if (!w) return true; // 인증 · 1단계 · 인식 정보는 그대로
      if (w.kind === 'step2') {
        // state(쓰기 허용)를 받기 전 · 막힘이면 내보내지 않는다 — 허용되면 세션이 직접 보낸다(R1-01 · 03)
        if (!stateSeen || blocked()) {
          needStep2 = true;
          set({});
          return false;
        }
        needStep2 = false;
        step2Done = true;
        retryArmed = false;
        // 이전 연결의 미확인 송신은 이 2단계가 싣는다(삭제 집합 전체 + 서버에 없는 구조) — 이 프레임의 ACK로만 확인(R1-04)
        // 새 wire(rewire)면 이 2단계는 ACK 전용(k=0) — 다시 보낼 몫은 뒤의 재시도 · pre 재전송 · 보류 프레임이 싣는다. 새 wire가 받는 서버 갱신(stage)은 이 ACK로 base에
        const extra = fresh ? [] : inflight;
        inflight = [];
        fresh = false;
        queue.push({ kind: 'step2', k: extra.reduce((a, s) => a + s.k + (s.ride ?? 0), 0), payload: w.payload, extra, ...(stage ? { stage } : {}) });
        set({});
        return true;
      }
      if (blocked()) return false;
      // 지금 emit의 프레임이면 그 몫 · 종류를 한 번만 붙인다 — 그 밖의 프레임(provider 대기열 · 같은 적용의 둘째 프레임)은 몫 0
      const a = arm && !arm.used ? arm : null;
      if (a) a.used = true;
      queue.push({ kind: a?.kind ?? 'pre', k: a?.k ?? 0, payload: w.payload, ...(a?.unit ? { unit: a.unit } : {}) });
      set({});
      return true;
    },
    afterSent() {
      if (closed || ended) return;
      // 2단계 응답을 내보낸 뒤 — 끊긴 동안의 편집을 그 뒤에 보낸다(02). pump 중(내 송신의 afterSent)이면 바깥 pump가 이어서
      if (online) {
        pump();
        refresh();
      }
    },
    others(list) {
      if (closed) return;
      others = list;
      if (online) set({ others: list });
    },
  };

  const onUpdate = (u: Uint8Array, origin: unknown) => {
    if (closed || origin === FROM_SERVER) return;
    unsaved += 1;
    activity.poke();
    // 창을 연 뒤(또는 창을 닫았지만 붙잡은 편집이 남은 동안 — 순서 유지) 편집은 원래 갱신 단위로 붙잡는다
    const immediate = !pre && canForward() && !rateHeld && !unsent && !pumping;
    if (pre) waitList.push(u);
    else if (!immediate) unsent += 1;
    pump(immediate ? u : undefined);
    refresh();
  };
  ui.on('update', onUpdate);

  const connectNow = () => {
    clearTimer();
    attempt = 0;
    online = false;
    synced = false;
    stateSeen = false;
    step2Done = false;
    serverSvRaw = null;
    needStep2 = false;
    handle.link.connect();
  };

  const session: ModelSession = {
    doc: ui,
    name,
    getState: () => state,
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    setLocal(l) {
      if (!closed) handle.link.setLocal(l);
    },
    reconnect() {
      if (closed || ended || lost) return Promise.resolve({ n: unsaved, ok: false, why: state.save.why ?? '서버 미저장' });
      if (online) return Promise.resolve({ n: 0, ok: true });
      return new Promise<ReconnectResult>((res) => {
        waiters.push(res);
        wasOffline = true;
        connectNow();
      });
    },
    retry() {
      if (closed || ended || lost) return false;
      // 사용자가 다시 보내라고 했다 — 보관(parked)을 풀고 미확인 송신을 새 연결의 2단계로
      parked = false;
      restoreHold = false; // 영역 복구로 보관한 편집도 사용자 요청으로만 다시 보낸다(RR1-03)
      retryArmed = true;
      handle.link.disconnect();
      rewire('reconnect');
      connectNow();
      return false;
    },
    onActivity() {
      if (!closed) activity.poke();
    },
    onEvent: (fn) => events.on(fn),
    keepSource() {
      // 복구 사본 손잡이(T-P2-406r) — 영구 저장이 증명되지 않은 편집(ui − base)과 그 기준 서버본. state.held는 표시용 — 늘 지금 ui − base(RR1-02)
      if (closed || hiddenNow || unsaved === 0) return null;
      return { base: toSnapshot(base), update: heldNow() };
    },
    markKept(kept, failed) {
      keptOn = kept && unsaved > 0;
      keepFail = !kept && (unsaved > 0 || !!state.held) && (failed === true || keepFail);
      set({});
    },
    deferSave(on) {
      if (closed || deferred === on) return;
      deferred = on;
      // 보류 편집과 미확인 보류 프레임이 없으면 창을 열 때와 닫을 때 모두 그때까지 받은 원격 변경을 포함한다(RR5-01 · TP6406-RR2-01).
      if (!waitList.length && !flat([...queue, ...inflight]).some((s) => s.kind === 'deferred')) {
        pre?.destroy();
        pre = new Y.Doc();
        Y.applyUpdate(pre, Y.encodeStateAsUpdate(ui));
      }
      // needsPre는 유지한다. pump가 편집 전 기준을 먼저 복원하고 이후 편집은 별도 프레임으로 보낸다(D-191 ③).
      if (!on) pump();
      refresh();
    },
    close() {
      if (closed) return;
      closed = true;
      pre?.destroy();
      pre = null;
      waitList = [];
      clearTimer();
      activity.stop();
      ui.off('update', onUpdate);
      subs.clear();
      events.clear();
      waiters = [];
      dropLink();
      ui.destroy();
      base.destroy();
    },
  };

  makeLink();
  handle!.link.connect();
  return { session, feed };
}

export type { ConnState };
