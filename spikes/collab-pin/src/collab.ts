// collab 서버(스파이크) — Hocuspocus 4 + Yjs. 설계 §13.1 · §13.2 · §13.6을 흉내 낸다.
//
//  · 내구 저장: 문서에 반영된 갱신을 차례대로 증가 순번(seq)으로 ydoc_updates에 넣는다(문서마다 쓰는 흐름 하나).
//  · 저장 ACK: 커밋된 뒤에만 그 연결에 { ack, seq, n }을 보낸다.
//  · 체크포인트: 대기 갱신이 0인 순간의 상태 = 정확히 그 순번까지의 상태. 재시작 = 체크포인트 + 이후 갱신 재생.
//  · 접속 판정: 세션 유효 × 열람 범위 × 검토 상태. 세션은 메시지마다 다시 본다(회수 · 만료).
//  · 쓰기 게이트: beforeSync 훅에서 판정하고 connection.readOnly로 반영을 막는다(Hocuspocus는 훅 뒤에 readOnly 검사 → 적용을 한다 — MessageReceiver.readSyncMessage).
//  · 쓰기 구간(문서별 직렬화 — src/section.ts): Hocuspocus는 beforeSync를 기다린(await) 뒤에 적용하므로 '판정'과 '적용' 사이에 마이크로태스크 경계가 있고,
//    같은 틱에 온 다른 연결의 메시지가 그 사이에서 돈다. 그래서 쓰기 메시지(SyncStep2 · Update)마다 beforeSync에서 구간에 들어가 afterHandleMessage에서 놓는다 —
//    한 쓰기의 '게이트 · 사본 판정 → 실제 적용 → 확인'이 끝나기 전에는 이 문서의 다른 쓰기 판정이 시작되지 않는다. 문 여닫기(고정 · 해제 · review)도 같은 구간에서 한다:
//    판정과 적용 사이에 문이 닫히거나 열리지 않는다. 그래서 고정이 문을 닫은 뒤로는 어떤 쓰기도 문서에 들어가지 않고, 닫기 전에 받기로 한 쓰기는 모두 대기열에 있다.
//    구간은 반드시 풀린다: 구간 안에서 던지면 그 자리에서 놓고, 그 밖에는 Hocuspocus 4.9.0이 메시지마다 try/finally로 부르는 afterHandleMessage가 놓는다(Connection.processMessages).
//    받는 쓰기형은 SyncStep2 · Update뿐이다 — 그 밖의 Sync 하위형은 판정하지도(작업용 사본에 닿지 않는다) 적용하지도 않고 그 연결을 끊는다.
//    구간을 쥔 쓰기는 문서도 붙든다(DocCtl.keep): Hocuspocus는 닫힌 연결의 큐에 남은 메시지를 계속 처리하는데 문서 내리기는 다른 닫힌 연결의 큐를 기다리지 않는다.
//    그래서 판정 전에 '그 메시지가 적용될 문서가 이 문서이고 살아 있는가'를 보고, 구간을 놓을 때까지 내려가지 않게 붙든다 —
//    '반영함'이라고 답한 쓰기는 언제나 수신자(저장 · 방송)가 붙은 살아 있는 문서에 적용된 것이다. 내려간 문서로 온 쓰기는 판정 없이 버린다(답하지 않는다).
//  · 고정(확정 신청): 문 닫기 → 대기 갱신 저장 → 고정 순번 · 상태 해시 → DB 커밋. 실패하면 문을 다시 연다.
//  · 통째 반영: 쓰기 메시지는 빠짐없이 반영될 수 있을 때만 받는다 — 실제 문서에 적용하기 **전에** 묶음 전체를 검증한다.
//    일부만 반영되고 나머지가 Yjs 보류 칸(pendingStructs · pendingDs)에 남는 갱신은 통째로 거부한다: 그 묶음에서 반영 0 · 저장 0 · 방송 0 · ACK 0
//    (설계 §13.1 ‘거부의 뜻’ 1). 검증은 두 단계다 — (1) 사전 검사(incomplete): 서버에 없는 편집에 기댄 갱신을 구조체 · 삭제 범위별로 걸러 낸다
//    (2) 작업용 사본(DocCtl.shadow — 실제 문서와 언제나 같은 상태인 문서 사본)에 통째로 적용해 본다(trial): 사전 검사가 못 보는 경우
//    (묶음 안에서 서로 기대는 구조체)까지 Yjs 자신이 판정한다. 사본에서 보류가 남으면 거부하고 사본을 실제 문서에서 다시 만든다.
//    저장 ACK · 상태 해시 · 체크포인트가 가리키는 것은 언제나 '보류 없는 문서'다.
import { randomUUID } from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { Server, isTransactionOrigin } from '@hocuspocus/server';
import type { Connection, Document } from '@hocuspocus/server';
import pg from 'pg';
import * as Y from 'yjs';
import { assertAssignedDatabase, makePool } from './db.ts';
import { SCHEMA, SESSION_CHANNEL, databaseUrl } from './env.ts';
import { SCHEMA_VER, stateHash } from './model.ts';
import type { ClientRequest, DenyReason, DocStats, DocStatus, ErrorBody, LoadInfo, PendingCount, PinBody, RejectReason, ServerNotice, StatusBody } from './protocol.ts';
import { WriteSection } from './section.ts';

export interface CollabOptions {
  wsPort: number;
  rpcPort: number;
  /** 갱신 하나(SyncStep2 · Update)의 크기 상한(바이트) */
  maxUpdateBytes: number;
  /** 마지막 체크포인트 뒤 이만큼 쌓이고 조용해지면 주기 체크포인트 */
  checkpointEvery: number;
  /** 회수 알림을 받으면 그 세션의 연결을 바로 끊는다 */
  revokeSweep: boolean;
}

type Scope = 'view' | 'edit';
/** 연결 문맥 — onAuthenticate가 정한다 */
interface Ctx {
  token: string;
  userId: string;
  scope: Scope;
}
type Conn = Connection<Ctx>;
/** 저장 대기 항목. update가 null이면 "내용이 이미 있던 쓰기 메시지"(ACK만 필요). */
interface Entry {
  update: Uint8Array | null;
  conn: Conn | null;
  userId: string | null;
}
/**
 * 쓰기 구간을 쥔 것 — 쓰기 메시지 하나(conn = 보낸 연결) 또는 문 여닫기(conn = null).
 * accepted = 판정을 통과했는가(받기로 했는가) — 통과한 메시지의 갱신만 실제 문서에 반영돼야 한다
 * changed = 작업용 사본에 적용해 봤을 때 사본이 바뀌었는가(새 내용이 있었는가) · entry = 그 메시지가 실제 문서에 반영돼 대기열에 넣은 갱신
 * kept = 이 쓰기가 구간을 놓을 때까지 문서가 내려가지 않게 붙들었는가(DocCtl.keep) — 놓을 때 푼다
 */
interface Hold {
  conn: Conn | null;
  accepted: boolean;
  changed: boolean;
  entry: Entry | null;
  kept: boolean;
}
interface Session {
  userId: string;
  expiresAt: number;
  revoked: boolean;
}
interface Reply {
  code: number;
  body: object;
}

const SYNC_STEP1 = 0;
const SYNC_STEP2 = 1;
const SYNC_UPDATE = 2;
const MAX_BATCH = 500;

const notice = (n: ServerNotice): string => JSON.stringify(n);
const ok = (body: object): Reply => ({ code: 200, body });

/**
 * 이 갱신을 지금 문서에 적용하면 빠짐없이 반영되는가 — 안 되면 걸리는 이유(되면 null). 적용하기 전에 본다.
 * Yjs가 적용할 때 보는 것(integrateStructs · readAndApplyDeleteSet)과 같은 조건을 구조체 · 삭제 범위마다 확인한다:
 *  · 작성자마다 clock이 문서가 가진 데서 끊김 없이 이어져야 한다(건너뜀(Skip) 구조체는 내용이 없다)
 *  · 구조체가 기대는 것(왼쪽 · 오른쪽 기준 위치, 부모)이 문서에 있거나 이 갱신 안에 있어야 한다 — 작성자가 달라도
 *  · 삭제 대상이 문서에 있거나 이 갱신 안에 있어야 한다
 * 하나라도 어긋나면 Yjs는 그 부분을 보류 칸에 쌓고 나머지만 반영한다 — 그런 갱신은 통째로 받지 않는다.
 * 보지 않는 것: 구조체끼리 서로 기대는 경우(순환 — 정상 클라이언트는 만들지 않는다). 조건을 각각 통과하지만 Yjs는 어느 것도
 * 먼저 반영하지 못해 보류한다. 그 경우는 이 검사 다음에 작업용 사본에 적용해 보는 단계(DocCtl.trial)가 잡는다 — 역시 실제 문서에 적용하기 전이다.
 * 이 검사를 먼저 두는 이유: 흔한 경우(거부된 편집 위에 계속 쓰는 클라이언트)를 사본을 건드리지 않고 걸러, 사본을 다시 만드는 일을 드물게 한다.
 */
function incomplete(doc: Y.Doc, update: Uint8Array): string | null {
  const { structs, ds } = Y.decodeUpdate(update);
  /** 작성자별: 이 갱신까지 반영했을 때의 끝 clock */
  const end = new Map<number, number>();
  const stateOf = (client: number) => end.get(client) ?? Y.getState(doc.store, client);
  for (const s of structs) {
    if (!(s instanceof Y.Item) && !(s instanceof Y.GC)) continue; // 건너뜀 — 뒤 구조체가 이어지지 않으면 바로 아래에서 걸린다
    const { client, clock } = s.id;
    const have = stateOf(client);
    if (clock > have) return `작성자 ${client}의 편집 ${have} ~ ${clock - 1}이 없다`;
    end.set(client, Math.max(have, clock + s.length));
  }
  for (const s of structs) {
    if (!(s instanceof Y.Item)) continue;
    // 같은 작성자의 것에는 자기보다 앞선 것에만 기댈 수 있다
    const known = (id: Y.ID | null) => id === null || (id.client === s.id.client ? id.clock < s.id.clock : id.clock < stateOf(id.client));
    const parent: unknown = s.parent;
    if (!known(s.origin) || !known(s.rightOrigin) || (parent instanceof Y.ID && !known(parent))) {
      return `작성자 ${s.id.client}의 편집 ${s.id.clock}이 기대는 편집이 없다`;
    }
  }
  for (const [client, ranges] of ds.clients) {
    for (const r of ranges) if (r.clock + r.len > stateOf(client)) return `삭제 대상(작성자 ${client}의 편집 ${r.clock} ~ ${r.clock + r.len - 1})이 없다`;
  }
  return null;
}

/** 문서의 보류 칸에 쌓인 것 — 구조체 수 · 삭제 범위 수 */
function pendingOf(doc: Y.Doc): PendingCount {
  const { pendingStructs, pendingDs } = doc.store;
  return {
    structs: pendingStructs === null ? 0 : Y.decodeUpdateV2(pendingStructs.update).structs.filter((s) => s instanceof Y.Item || s instanceof Y.GC).length,
    ds: pendingDs === null ? 0 : [...Y.decodeUpdateV2(pendingDs).ds.clients.values()].reduce((sum, ranges) => sum + ranges.length, 0),
  };
}
const hasPending = (doc: Y.Doc): boolean => doc.store.pendingStructs !== null || doc.store.pendingDs !== null;

/** 작업용 사본에 적용하는 트랜잭션의 출처 표시(사본은 이 서버만 쓴다) */
const TRIAL = 'trial';
const MIRROR = 'mirror';

/**
 * 서버가 문서 연결(Connection)마다 붙이는 id — 접속 직후 그 연결에 알려 주고(hello), 상태 RPC의 connectionList · 탐침 응답에 같은 값으로 보인다.
 * 소켓 id가 아니다: 한 소켓에 같은 문서의 연결이 여럿 실릴 수 있다. 프로세스를 다시 띄워도 겹치지 않게 무작위 값을 쓴다.
 */
const connIds = new WeakMap<Conn, string>();
function connId(c: Conn): string {
  let id = connIds.get(c);
  if (id === undefined) {
    id = randomUUID();
    connIds.set(c, id);
  }
  return id;
}

/** 세션 흉내 — 접속 때는 DB를 읽고, 메시지마다는 메모리만 본다(게이트는 동기여야 한다). 회수는 NOTIFY로 들어온다. */
class Sessions {
  private readonly pool: pg.Pool;
  private readonly cache = new Map<string, Session>();
  private readonly revokedTokens = new Set<string>();

  constructor(pool: pg.Pool) {
    this.pool = pool;
  }

  get revokedCount(): number {
    return this.revokedTokens.size;
  }

  async load(token: string): Promise<Session | null> {
    const r = await this.pool.query(`SELECT user_id, expires_at, revoked_at FROM ${SCHEMA}.sessions WHERE token = $1`, [token]);
    const row = r.rows[0];
    if (!row) return null;
    // 읽는 사이에 회수 알림이 먼저 왔을 수 있다 — 회수는 되돌아가지 않는다
    const s: Session = {
      userId: row.user_id,
      expiresAt: (row.expires_at as Date).getTime(),
      revoked: row.revoked_at !== null || this.revokedTokens.has(token),
    };
    this.cache.set(token, s);
    return s;
  }

  invalid(token: string): DenyReason | null {
    const s = this.cache.get(token);
    if (!s) return 'session-invalid';
    if (s.revoked) return 'session-revoked';
    if (s.expiresAt <= Date.now()) return 'session-expired';
    return null;
  }

  markRevoked(token: string): void {
    this.revokedTokens.add(token);
    const s = this.cache.get(token);
    if (s) s.revoked = true;
  }
}

/** 문서(업무 영역 · 버전) 하나의 쓰기 주인 */
class DocCtl {
  readonly name: string;
  readonly doc: Document;
  private readonly pool: pg.Pool;
  private readonly checkpointEvery: number;

  status: DocStatus = 'edit';
  /** 고정 절차가 도는 중(아직 DB에 pinned로 남기 전) — 이때부터 쓰기를 받지 않는다 */
  pinning = false;
  pinSeq: number | null = null;
  pinHash: string | null = null;
  pinKey: string | null = null;
  pinnedAt: string | null = null;
  applicant: string | null = null;
  approvers: string[] = [];

  /** 내구 저장된 마지막 순번 */
  lastSeq = 0;
  checkpointSeq = 0;
  readonly queue: Entry[] = [];
  private flushing: Promise<void> | null = null;
  private flushError: Error | null = null;
  /**
   * 작업용 사본 — 쓰기 메시지를 실제 문서에 적용하기 전에 통째로 적용해 보는 문서. 실제 문서와 언제나 같은 상태다:
   * 적재가 끝난 때 실제 문서에서 만들고(initShadow), 그 뒤 실제 문서에 반영된 갱신을 그대로 따라 적용한다(onUpdate).
   * 적용해 본 묶음이 보류를 남기면 그 흔적을 지우려고 실제 문서에서 다시 만든다.
   * '언제나 같은 상태'는 쓰기 구간이 지킨다: 사본에 적용해 본 묶음이 실제 문서에 적용될 때까지 다른 쓰기 판정이 사본을 보지 못한다.
   */
  private shadow = new Y.Doc();

  readonly stats: DocStats = {
    stored: 0,
    acks: 0,
    leakedWrites: 0,
    rejected: { pinned: 0, whilePinning: 0, review: 0, readOnly: 0, tooLarge: 0, outOfSync: 0, unsupported: 0 },
    stashed: 0,
    shadow: { trials: 0, rejected: 0, rebuilds: 0, rebuildMs: 0, rebuildMaxMs: 0, drift: 0 },
    serial: { entered: 0, waited: 0, maxWaiting: 0, waitMs: 0, waitMaxMs: 0, heldMs: 0, heldMaxMs: 0, unjudged: 0 },
    closed: { session: 0, review: 0 },
    checkpoints: 0,
  };
  /**
   * 쓰기 구간 — 이 문서에서 한 번에 하나만: 쓰기 메시지의 '게이트 · 사본 판정 → 실제 적용 → 확인', 그리고 문 여닫기.
   * 쥔 것(Hold)이 지금 처리 중인 쓰기 메시지다(연결마다 메시지는 차례로 처리되고, 문서에서는 구간이 한 번에 하나만 들인다).
   */
  private readonly section = new WriteSection<Hold>(this.stats.serial);

  constructor(name: string, doc: Document, pool: pg.Pool, checkpointEvery: number) {
    this.name = name;
    this.doc = doc;
    this.pool = pool;
    this.checkpointEvery = checkpointEvery;
  }

  /**
   * 쓰기 메시지 하나가 구간에 들어간다 — 비어 있으면 그 자리에서, 아니면 앞선 것들이 놓을 때까지 줄을 선 뒤에(온 순서대로).
   * 돌려받은 것은 leave로 놓는다: 판정 중에 던지면 그 자리에서, 아니면 그 메시지의 afterHandleMessage에서.
   */
  enter(conn: Conn): Hold | Promise<Hold> {
    return this.section.enter({ conn, accepted: false, changed: false, entry: null, kept: false });
  }

  /**
   * 구간을 쥔 쓰기 메시지가 판정받기 전에 부른다. target = 그 메시지가 적용될 문서(Hocuspocus가 그 연결에 묶어 둔 문서).
   * 이 ctl의 문서가 바로 그 문서이고 살아 있으면, 그 쓰기가 구간을 놓을 때까지 내려가지 않게 붙들고 true. 이미 내려갔거나 다른 문서면 false(판정하지 않는다).
   * 왜: Hocuspocus 4.9.0은 닫힌 연결의 큐에 남은 메시지를 계속 처리하는데, 문서 내리기(unloadDocument)는 '다른' 닫힌 연결의 큐를 기다리지 않는다.
   * 보지 않으면 내려간 문서로 온 쓰기를 판정하고, 붙들지 않으면 판정과 적용 사이에 문서가 내려간다 — 어느 쪽이든 갱신이 수신자 없는(destroy된) 문서에 적용돼
   * 저장 · 방송되지 않는데 '반영함' 답은 나간다.
   * 붙드는 법: Hocuspocus가 내릴지 볼 때 세는 직접 연결 수를 하나 올린다. 내리기 직전의 재확인(shouldUnloadDocument)과 destroy가 한 동기 구간이므로
   * 올려 둔 동안에는 내려가지 않는다. 구간은 한 I/O 이벤트의 마이크로태스크 안에서 끝나므로 붙드는 시간도 그만큼이다 —
   * 그사이 미뤄진 내리기는 그 닫힌 연결 자신의 끊김 처리(자기 큐가 다 끝난 뒤에 돈다)가 다시 시작한다.
   */
  keep(hold: Hold, target: Document): boolean {
    if (target !== this.doc || this.doc.isDestroyed) return false;
    this.doc.addDirectConnection();
    hold.kept = true;
    return true;
  }

  leave(hold: Hold): void {
    if (!this.section.leave(hold) || !hold.kept) return;
    hold.kept = false;
    this.doc.removeDirectConnection();
  }

  /** 이 연결의 쓰기 메시지가 지금 구간을 쥐고 있으면 그것(아니면 null) */
  holdOf(conn: Conn): Hold | null {
    const hold = this.section.holder;
    return hold !== null && hold.conn === conn ? hold : null;
  }

  /**
   * 문 여닫기(고정 · 해제 · review) — 쓰기 구간 안에서 동기로 한다. 받기로 판정하고 아직 적용 중인 쓰기가 있으면 그 적용이 끝난 뒤에 돈다:
   * 문이 닫힐 때 받기로 한 쓰기는 모두 실제 문서 · 대기열에 있고, 거부한 메시지가 '반영 안 함' 답을 받기 전에 문이 열려 반영되는 일도 없다.
   */
  door<R>(fn: () => R): Promise<R> {
    return this.section.run({ conn: null, accepted: false, changed: false, entry: null, kept: false }, fn);
  }

  /** 이 연결이 지금 쓸 수 없는 이유(쓸 수 있으면 null) */
  blockReason(ctx: Ctx): 'pinned' | 'review' | 'read-only' | null {
    if (this.pinning || this.status === 'pinned') return 'pinned';
    if (this.status === 'review') return 'review';
    return ctx.scope === 'edit' ? null : 'read-only';
  }

  /** 붙어 있는 모든 연결의 읽기 전용 여부를 지금 상태로 맞춘다 — 동기 */
  sweep(): void {
    for (const c of this.doc.getConnections() as Conn[]) c.readOnly = this.blockReason(c.context) !== null;
  }

  onLine(userId: string): boolean {
    return userId === this.applicant || this.approvers.includes(userId);
  }

  countReject(why: RejectReason): void {
    if (why === 'pinned') {
      this.stats.rejected.pinned++;
      // 문은 닫았지만 고정이 아직 DB에 남지 않은 동안 처리한 쓰기 — 고정과 실제로 겨룬 것
      if (this.pinning) this.stats.rejected.whilePinning++;
    } else if (why === 'review') this.stats.rejected.review++;
    else if (why === 'read-only') this.stats.rejected.readOnly++;
    else if (why === 'too-large') this.stats.rejected.tooLarge++;
    else this.stats.rejected.outOfSync++;
  }

  stateNotice(): ServerNotice {
    return { t: 'state', status: this.pinning ? 'pinned' : this.status, pinSeq: this.pinSeq, pinHash: this.pinHash };
  }

  broadcast(n: ServerNotice): void {
    this.doc.broadcastStateless(notice(n));
  }

  /** 문서에 반영된 갱신(Y 'update' 이벤트) — 동기로 대기열에 넣는다 */
  onUpdate(update: Uint8Array, origin: unknown): void {
    const conn = isTransactionOrigin(origin) && origin.source === 'connection' ? (origin.connection as Conn) : null;
    // 자체 검사: 문이 닫힌 뒤에 반영된 갱신이 있으면 게이트가 샌 것이다
    if (this.pinning || this.status !== 'edit') this.stats.leakedWrites++;
    // 자체 검사: 연결에서 온 갱신은 '구간을 쥐고 판정을 통과한 그 메시지'의 것이어야 한다 — 아니면 판정 없이(또는 거부했는데) 반영된 것이다
    const held = conn === null ? null : this.holdOf(conn);
    const hold = held !== null && held.accepted ? held : null;
    if (conn !== null && hold === null) this.stats.serial.unjudged++;
    // 작업용 사본도 같은 갱신을 받는다. 쓰기 메시지에서 온 갱신은 사본이 이미 갖고 있어(적용해 봤다) 바뀌는 것이 없고,
    // 그 밖의 경로로 반영된 갱신은 여기서 사본에 들어간다 — 사본은 실제 문서보다 뒤처지지 않는다.
    Y.applyUpdate(this.shadow, update, MIRROR);
    if (hasPending(this.shadow)) this.drifted(); // 자체 검사: 실제 문서에 반영된 갱신이 사본에는 다 얹히지 않았다
    // 자체 검사(일어나면 안 된다): 이 갱신을 낳은 메시지가 실제 문서에 보류를 남겼으면(afterHandleMessage가 세고 연결을 끊는다)
    // 반영된 부분은 저장하되 저장 ACK 대상에서 뺀다. 보류 여부는 이 이벤트가 날 때 이미 정해져 있다(같은 트랜잭션 안에서 쌓인다).
    const entry: Entry = { update, conn: conn !== null && hasPending(this.doc) ? null : conn, userId: conn ? conn.context.userId : null };
    if (hold !== null) hold.entry = entry;
    this.enqueue(entry);
  }

  /** 작업용 사본을 실제 문서의 지금 상태로 (다시) 만든다 — 문서 크기에 비례한다. 걸린 시간(ms)을 돌려준다. 실제 문서에는 보류가 없어야 한다. */
  private cloneShadow(): number {
    const t0 = performance.now();
    const next = new Y.Doc();
    Y.applyUpdate(next, Y.encodeStateAsUpdate(this.doc), MIRROR);
    this.shadow.destroy();
    this.shadow = next;
    return performance.now() - t0;
  }

  /** 적재가 끝난 문서에서 작업용 사본을 처음 만든다 — 이 뒤로 실제 문서에 반영되는 갱신은 onUpdate가 사본에도 적용한다 */
  initShadow(): number {
    return this.cloneShadow();
  }

  private rebuildShadow(): void {
    const ms = this.cloneShadow();
    const s = this.stats.shadow;
    s.rebuilds++;
    s.rebuildMs += ms;
    s.rebuildMaxMs = Math.max(s.rebuildMaxMs, ms);
  }

  /** 자체 검사에 걸렸다: 작업용 사본이 실제 문서와 어긋났다 — 센 뒤 실제 문서에서 다시 만든다 */
  drifted(): void {
    this.stats.shadow.drift++;
    this.rebuildShadow();
  }

  /**
   * 쓰기 메시지를 작업용 사본에 통째로 적용해 본다 — 실제 문서에 적용하기 전에(동기).
   *  · 빠짐없이 반영되면 { ok: true, changed }: 사본은 그 갱신을 가진 채 남는다(실제 문서가 같은 틱에 같은 갱신을 받는다). changed = 새 내용이 있었는가
   *  · 일부라도 보류로 남으면 { ok: false }: 받지 않는다. 사본에 남은 흔적(반영된 일부 · 보류분)은 실제 문서에서 다시 만들어 지운다
   * 판정하는 것은 Yjs 자신이다(사본과 실제 문서가 같은 상태이므로 실제 문서에 적용했을 때와 같은 결과가 난다).
   */
  trial(update: Uint8Array): { ok: boolean; changed: boolean } {
    this.stats.shadow.trials++;
    let changed = false;
    const seen = (): void => {
      changed = true;
    };
    this.shadow.on('update', seen);
    try {
      Y.applyUpdate(this.shadow, update, TRIAL);
    } catch (e) {
      // 읽히기는 하지만 적용 도중 던지는 갱신 — 사본이 어디까지 바뀌었는지 모르므로 다시 만들고, 던진다(이 연결은 끊긴다)
      this.shadow.off('update', seen);
      this.rebuildShadow();
      throw e;
    }
    this.shadow.off('update', seen);
    if (!hasPending(this.shadow)) return { ok: true, changed };
    this.stats.shadow.rejected++;
    this.rebuildShadow();
    return { ok: false, changed: false };
  }

  shadowHash(): string {
    return stateHash(this.shadow);
  }

  dispose(): void {
    this.shadow.destroy();
  }

  enqueue(e: Entry): void {
    this.queue.push(e);
    this.kick();
  }

  private kick(): void {
    if (this.flushing !== null || this.queue.length === 0) return;
    this.flushing = this.run().finally(() => {
      this.flushing = null;
    });
  }

  /** 대기열을 차례대로 저장한다. 문서마다 한 번에 하나만 돈다(순번 = 반영 순서). 실패해도 던지지 않고 다시 시도한다. */
  private async run(): Promise<void> {
    while (this.queue.length > 0) {
      const batch = this.queue.splice(0, MAX_BATCH);
      const rows = batch.filter((e) => e.update !== null);
      if (rows.length > 0) {
        const first = this.lastSeq + 1;
        try {
          await this.pool.query(
            `INSERT INTO ${SCHEMA}.ydoc_updates (doc, seq, user_id, update)
             SELECT $1, t.seq, t.user_id, t.update
             FROM unnest($2::bigint[], $3::text[], $4::bytea[]) AS t(seq, user_id, update)`,
            [this.name, rows.map((_, i) => first + i), rows.map((e) => e.userId), rows.map((e) => Buffer.from(e.update as Uint8Array))],
          );
        } catch (e) {
          // 저장 실패: 순서를 지켜 되돌려 놓고 잠시 뒤 다시. 그동안 ACK는 나가지 않는다('저장 중'으로 남는다).
          this.queue.unshift(...batch);
          this.flushError = e as Error;
          setTimeout(() => this.kick(), 250).unref();
          return;
        }
        this.lastSeq = first + rows.length - 1;
        this.stats.stored += rows.length;
      }
      this.flushError = null;
      // 저장 ACK — 커밋된 뒤에만
      const per = new Map<Conn, number>();
      for (const e of batch) if (e.conn) per.set(e.conn, (per.get(e.conn) ?? 0) + 1);
      for (const [conn, n] of per) {
        this.stats.acks += n;
        if (this.doc.hasConnection(conn)) conn.sendStateless(notice({ t: 'ack', seq: this.lastSeq, n }));
      }
      // 체크포인트 쓰기는 저장 흐름을 막지 않는다(기다리면 그동안 고정의 '대기 갱신 저장'도 같이 밀린다 — 측정으로 확인)
      // 고정 중에는 건너뛴다 — 곧 같은 순번의 submit 체크포인트가 찍힌다.
      if (!this.pinning && this.queue.length === 0 && this.lastSeq - this.checkpointSeq >= this.checkpointEvery) void this.checkpoint();
    }
  }

  /** 지금까지 반영된 갱신이 모두 내구 저장될 때까지. 저장이 실패하고 있으면 던진다. */
  async flush(): Promise<void> {
    for (;;) {
      if (this.flushing !== null) await this.flushing;
      if (this.flushError !== null) throw this.flushError;
      if (this.queue.length === 0) return;
      this.kick();
    }
  }

  /**
   * 주기 체크포인트. 대기열이 빈 것을 확인한 바로 그 틱에 상태를 뜨므로(첫 await 전) state는 정확히 lastSeq까지의 상태다.
   * 실패해도 편집 저장을 막지 않는다(다음 기회에 다시). 던지지 않는다.
   */
  private async checkpoint(): Promise<void> {
    if (hasPending(this.doc)) return; // 보류가 섞인 상태는 뜨지 않는다(encodeStateAsUpdate는 보류분까지 싣는다) — 자체 검사에서 걸러져 생기지 않는다
    const seq = this.lastSeq;
    const state = Buffer.from(Y.encodeStateAsUpdate(this.doc));
    this.checkpointSeq = seq;
    try {
      await this.pool.query(
        `INSERT INTO ${SCHEMA}.ydoc_checkpoints (doc, seq, kind, state, schema_ver) VALUES ($1, $2, 'periodic', $3, $4) ON CONFLICT DO NOTHING`,
        [this.name, seq, state, SCHEMA_VER],
      );
      this.stats.checkpoints++;
    } catch {
      // 다음 주기에 다시
    }
  }
}

export async function startCollab(opts: CollabOptions): Promise<{ wsPort: number; rpcPort: number }> {
  const pool = makePool(6);
  await assertAssignedDatabase(pool); // 이 worktree에 배정된 DB에 붙었는지 — 아니면 뜨지 않는다
  const sessions = new Sessions(pool);
  const ctls = new Map<string, DocCtl>();
  const loads = new Map<string, LoadInfo>();
  const loadStarted = new Map<string, number>();
  const denied: Record<string, number> = {};

  // ── 회수 전파: LISTEN/NOTIFY(§13.6) ────────────────────────────────────────
  const listener = new pg.Client({ connectionString: databaseUrl() });
  await listener.connect();
  await listener.query(`LISTEN ${SESSION_CHANNEL}`);
  listener.on('notification', (m) => {
    if (!m.payload?.startsWith('revoke:')) return;
    const token = m.payload.slice('revoke:'.length);
    sessions.markRevoked(token);
    if (!opts.revokeSweep) return; // 끄면 그 연결의 다음 메시지 수신 때 끊긴다(beforeHandleMessage)
    for (const ctl of ctls.values()) {
      for (const c of ctl.doc.getConnections() as Conn[]) {
        if (c.context.token !== token) continue;
        ctl.stats.closed.session++;
        c.close({ code: 4401, reason: 'session-revoked' satisfies DenyReason });
      }
    }
  });
  listener.on('error', (e) => console.error('[listener]', e.message));

  async function readDocState(doc: string): Promise<{ status: DocStatus; applicant: string | null; approvers: string[]; row: Record<string, unknown> | null }> {
    const r = await pool.query(`SELECT * FROM ${SCHEMA}.doc_state WHERE doc = $1`, [doc]);
    const row = r.rows[0] ?? null;
    return { status: row?.status ?? 'edit', applicant: row?.applicant ?? null, approvers: row?.approvers ?? [], row };
  }

  const server = new Server<Ctx>({
    port: opts.wsPort,
    address: '127.0.0.1',
    quiet: true,
    stopOnSignals: false,
    debounce: 200,
    maxDebounce: 1000,
    // 전송 단계의 굳은 상한(인증 전에도 적용). 갱신 크기 상한은 아래 beforeSync에서 사유를 붙여 거부한다.
    websocketOptions: { maxPayload: Math.max(opts.maxUpdateBytes * 4, 1 << 20) },

    // ── 접속 판정 = 세션 유효 × 열람 범위 × 검토 상태(§13.2) ─────────────────
    async onAuthenticate({ token, documentName, connectionConfig }) {
      const fail: (reason: DenyReason) => never = (reason) => {
        denied[reason] = (denied[reason] ?? 0) + 1;
        throw { reason };
      };
      const s = await sessions.load(token);
      if (s === null) return fail('session-invalid');
      if (s.revoked) return fail('session-revoked');
      if (s.expiresAt <= Date.now()) return fail('session-expired');
      const acc = await pool.query(`SELECT scope FROM ${SCHEMA}.access WHERE user_id = $1 AND doc = $2`, [s.userId, documentName]);
      if (acc.rowCount !== 1) return fail('not-found'); // 열람 범위 밖 — 없는 문서와 같은 답
      const scope = acc.rows[0].scope as Scope;
      const ctl = ctls.get(documentName);
      const state = ctl ? { status: ctl.status, applicant: ctl.applicant, approvers: ctl.approvers } : await readDocState(documentName);
      if (state.status === 'review' && s.userId !== state.applicant && !state.approvers.includes(s.userId)) return fail('review-not-on-line');
      // 여기서 정한 값은 접속 시점의 안내일 뿐이다 — 쓰기 여부는 메시지마다 beforeSync가 다시 판정한다.
      connectionConfig.readOnly = !(scope === 'edit' && state.status === 'edit' && !(ctl?.pinning ?? false));
      return { token, userId: s.userId, scope } satisfies Ctx;
    },

    // ── 적재: 가장 가까운 체크포인트 + 이후 갱신 재생. 고정 여부는 doc_state로 복구 ─────
    async onLoadDocument({ document, documentName }) {
      const t0 = performance.now();
      await pool.query(`INSERT INTO ${SCHEMA}.doc_state (doc) VALUES ($1) ON CONFLICT (doc) DO NOTHING`, [documentName]);
      const state = await readDocState(documentName);
      const cp = await pool.query(`SELECT seq, state FROM ${SCHEMA}.ydoc_checkpoints WHERE doc = $1 ORDER BY seq DESC LIMIT 1`, [documentName]);
      const checkpointSeq: number = cp.rows[0]?.seq ?? 0;
      const checkpointBytes: number = cp.rows[0]?.state.byteLength ?? 0;
      const ups = await pool.query(`SELECT seq, update FROM ${SCHEMA}.ydoc_updates WHERE doc = $1 AND seq > $2 ORDER BY seq`, [documentName, checkpointSeq]);
      const t1 = performance.now();
      let lastSeq = checkpointSeq;
      let replayedBytes = 0;
      // 한 트랜잭션으로 재생한다. 하나씩 적용하면 갱신마다 'update' 이벤트가 나고 Hocuspocus가 그것을 방송 버퍼에 모아
      // 적재 끝에 mergeUpdates로 합친다 — 갱신 2만 건에서 초 단위가 된다(측정). 한 트랜잭션이면 이벤트는 한 번이다.
      document.transact(() => {
        if (cp.rows[0]) Y.applyUpdate(document, cp.rows[0].state);
        for (const r of ups.rows) {
          Y.applyUpdate(document, r.update);
          lastSeq = r.seq;
          replayedBytes += r.update.byteLength;
        }
      }, 'load');
      const t2 = performance.now();
      const ctl = new DocCtl(documentName, document, pool, opts.checkpointEvery);
      ctl.lastSeq = lastSeq;
      ctl.checkpointSeq = checkpointSeq;
      ctl.status = state.status;
      ctl.applicant = state.applicant;
      ctl.approvers = state.approvers;
      if (state.row && state.status !== 'edit') {
        ctl.pinSeq = state.row.pin_seq as number;
        ctl.pinHash = state.row.pin_hash as string;
        ctl.pinKey = state.row.pin_key as string;
        ctl.pinnedAt = (state.row.pinned_at as Date).toISOString();
      }
      ctls.set(documentName, ctl);
      loads.set(documentName, { ms: 0, fetchMs: t1 - t0, applyMs: t2 - t1, checkpointSeq, checkpointBytes, replayed: ups.rows.length, replayedBytes, shadowMs: 0 });
      loadStarted.set(documentName, t0);
    },

    async afterLoadDocument({ document, documentName }) {
      const info = loads.get(documentName);
      const ctl = ctls.get(documentName);
      if (ctl) {
        // 작업용 사본을 만들고, 같은 틱에 갱신 수신을 건다 — 이 사이에 문서가 바뀔 틈이 없다(아직 붙은 연결이 없다).
        // 적재(재생)가 끝난 뒤부터의 갱신만 저장 대상이고, 그 갱신은 사본에도 적용된다.
        const shadowMs = ctl.initShadow();
        if (info) info.shadowMs = shadowMs;
        document.on('update', (update: Uint8Array, origin: unknown) => ctl.onUpdate(update, origin));
      }
      // 적재 시간 = onLoadDocument 시작 → 여기(Hocuspocus가 적재분을 방송 버퍼에서 비우고 · 작업용 사본을 만든 뒤)
      if (info) info.ms = performance.now() - (loadStarted.get(documentName) ?? performance.now());
    },

    async connected({ connection, documentName }) {
      // 이 연결에만: 서버가 붙인 연결 id — 클라이언트는 이 값으로 '그 연결'을 서버 관측값(상태 RPC의 connectionList · 탐침 응답)과 대조한다
      connection.sendStateless(notice({ t: 'hello', conn: connId(connection) }));
      const ctl = ctls.get(documentName);
      if (ctl) connection.sendStateless(notice(ctl.stateNotice()));
    },

    // ── 탐침: 요청이 들어온 그 연결로만 답한다 — 그 연결의 id · 응답하는 순간의 서버 문서 해시 ──
    // 이 훅은 던지지 않는다: Hocuspocus는 stateless 처리를 기다리지 않아(MessageReceiver) 여기서 던진 것을 받아 줄 곳이 없다. 모르는 요청 · 읽을 수 없는 요청은 흘려 보낸다.
    async onStateless({ connection, documentName, payload }) {
      try {
        const ctl = ctls.get(documentName);
        const req = JSON.parse(payload) as Partial<ClientRequest> | null;
        if (!ctl || req === null || typeof req !== 'object' || req.t !== 'probe' || typeof req.nonce !== 'string' || req.nonce.length > 64) return;
        const conn = connection as Conn;
        // 이미 떼어 낸 연결에는 답하지 않는다 — 응답을 받았다는 것이 '그 연결이 지금 서버에 붙어 있다'는 뜻이 되게
        if (!ctl.doc.hasConnection(conn)) return;
        conn.sendStateless(
          notice({ t: 'probe', nonce: req.nonce, conn: connId(conn), userId: conn.context.userId, hash: stateHash(ctl.doc), status: ctl.pinning ? 'pinned' : ctl.status, seq: ctl.lastSeq }),
        );
      } catch {
        // 읽을 수 없는 요청 — 답하지 않는다
      }
    },

    // ── 메시지 수신마다 자격 확인(§13.6) — 동기(메모리만 본다) ────────────────
    async beforeHandleMessage({ context, documentName }) {
      const why = sessions.invalid(context.token);
      if (why === null) return;
      const ctl = ctls.get(documentName);
      if (ctl) ctl.stats.closed.session++;
      throw { code: 4401, reason: why }; // Hocuspocus가 이 사유로 문서 연결을 끊는다
    },

    // ── 쓰기 게이트 — 쓰기 메시지는 문서의 쓰기 구간에 들어가 판정받고, 구간을 쥔 채 적용된다(놓는 것은 afterHandleMessage) ──
    // 구간에 들어간 뒤로는 await가 없다: 판정(게이트 · 사전 검사 · 사본)은 한 번에 끝나고, 그 결과대로 Hocuspocus가 적용한다.
    async beforeSync({ connection, context, document, documentName, type, payload }) {
      const ctl = ctls.get(documentName);
      if (!ctl) throw { code: 4500, reason: 'doc-not-loaded' };
      if (type === SYNC_STEP1) {
        connection.readOnly = ctl.blockReason(context) !== null;
        return; // 읽기 — 구간에 들어가지 않는다
      }
      if (type !== SYNC_STEP2 && type !== SYNC_UPDATE) {
        // 서버가 받는 쓰기형이 아니다. 판정하지 않는다 — 작업용 사본에 닿게 하면, 실제 문서에는 적용되지 않는(Hocuspocus가 모르는 하위형으로 던진다) 내용이
        // 사본에만 남아 다른 연결의 판정을 틀리게 한다. 적용하지도 않는다. 그 연결을 끊는다.
        ctl.stats.rejected.unsupported++;
        throw { code: 4400, reason: 'unsupported-sync-type' satisfies DenyReason };
      }
      if (payload.byteLength > opts.maxUpdateBytes) {
        ctl.countReject('too-large');
        connection.sendStateless(notice({ t: 'reject', reason: 'too-large', seq: ctl.lastSeq }));
        throw { code: 4413, reason: 'update-too-large' satisfies DenyReason };
      }
      // 여기서부터 쓰기 구간 — 앞선 쓰기(다른 연결의 것 포함)의 '판정 → 적용 → 확인'과 문 여닫기가 끝난 뒤에 들어간다.
      // 기다리는 동안 문서 상태가 바뀌었을 수 있으므로 게이트는 들어간 뒤에 본다.
      const entering = ctl.enter(connection);
      const hold = entering instanceof Promise ? await entering : entering;
      try {
        // 닫힌 연결의 큐에 남아 있던 쓰기일 수 있다(Hocuspocus는 연결을 닫을 때 그 연결의 큐를 비우지 않는다). 그사이 문서가 내려갔으면 —
        // 또는 같은 이름으로 다른 문서가 올라와 이 ctl이 그 메시지가 적용될 문서의 것이 아니면 — 판정하지 않는다: 적용될 살아 있는 문서가 없다.
        // 살아 있으면 이 쓰기가 구간을 놓을 때까지 문서를 붙든다: 판정한 그 문서에, 수신자(저장 · 방송)가 붙어 있는 채로 적용된다.
        if (!ctl.keep(hold, document)) throw { code: 4500, reason: 'doc-not-loaded' };
        let why: RejectReason | null = ctl.blockReason(context);
        connection.readOnly = why !== null;
        // 통째로 반영될 수 없는 갱신(Update · 재접속 동기화 묶음 SyncStep2)은 통째로 받지 않는다 — 실제 문서에 적용하기 전에 묶음 전체를 본다:
        // 사전 검사(서버에 없는 편집에 기댄 갱신)를 통과하면 작업용 사본에 통째로 적용해 본다(묶음 안에서 서로 기대는 구조체까지 Yjs가 판정).
        // 구간 안이므로 사본 = 실제 문서다(앞선 쓰기는 모두 실제 문서에 적용됐다) — 사본의 판정이 곧 실제 문서에 적용했을 때의 결과다.
        let changed = false;
        if (why === null) {
          const tried = incomplete(document, payload) === null ? ctl.trial(payload) : null;
          if (tried?.ok) changed = tried.changed;
          else {
            why = 'out-of-sync';
            connection.readOnly = true; // 이 메시지만 — afterHandleMessage가 되돌린다
          }
        }
        if (why !== null) {
          // 새 내용이 없는 동기화 응답(SyncStep2)은 쓰기가 아니다
          if (type === SYNC_STEP2 && Y.snapshotContainsUpdate(Y.snapshot(document), payload)) return;
          ctl.countReject(why);
          connection.sendStateless(notice({ t: 'reject', reason: why, seq: ctl.lastSeq }));
          return; // readOnly라서 Hocuspocus가 반영하지 않고 SyncStatus(false)를 돌려준다. 저장 · 방송 · 저장 ACK도 없다.
        }
        hold.accepted = true;
        hold.changed = changed;
      } catch (e) {
        // 판정 중에 던졌다(내려간 문서 · 읽을 수 없는 갱신 · 적용 도중 던지는 갱신) — 적용은 일어나지 않는다. 구간을 여기서 놓는다(Hocuspocus가 이 연결을 끊는다)
        ctl.leave(hold);
        throw e;
      }
    },

    // ── 쓰기 메시지의 끝 — 적용 결과를 확인하고 구간을 놓는다. Hocuspocus는 메시지 처리가 던져도 이 훅을 부른다(try/finally) ──
    async afterHandleMessage({ connection, context, document, documentName }) {
      const ctl = ctls.get(documentName);
      const hold = ctl?.holdOf(connection);
      // 구간을 쥔 메시지가 아니다: 읽기 · 그 밖의 메시지형 · 구간에 들기 전에 끊긴 것 · 판정 중에 던져 이미 놓은 것
      if (!ctl || !hold) return;
      try {
        // 거부한 메시지: Hocuspocus가 '반영 안 함'으로 답했다(반영된 것이 있었다면 onUpdate가 unjudged로 셌다)
        if (!hold.accepted) return;
        if (hasPending(document)) {
          // 자체 검사(일어나면 안 된다): 작업용 사본에서는 빠짐없이 반영된 묶음이 실제 문서에는 보류를 남겼다 — 사본이 문서와 달랐다는 뜻이다.
          // 반영된 부분은 이미 문서 · 대기열에 있다(되돌릴 수 없다 — 저장되고 방송된다). 저장 ACK는 보내지 않고(onUpdate가 뺐다),
          // 보류분은 버리고(남겨 두면 체크포인트 · 동기화 응답에 섞여 나간다), 사본을 다시 만들고, 이 연결을 끊어 클라이언트가 다시 맞추게 한다.
          ctl.stats.stashed++;
          document.store.pendingStructs = null;
          document.store.pendingDs = null;
          ctl.drifted();
          connection.close({ code: 4500, reason: 'partial-apply' });
          return;
        }
        if (hold.entry !== null) return; // 반영됨 — 대기열에 들어갔고 저장 뒤 ACK가 나간다
        if (hold.changed) {
          // 자체 검사(일어나면 안 된다): 사본은 새 내용을 받았는데 실제 문서에는 반영되지 않았다 — 사본이 앞서 있다.
          // Hocuspocus가 '반영 안 함'으로 답했으므로 저장 ACK는 보내지 않는다. 사본을 실제 문서에서 다시 만든다.
          ctl.drifted();
          return;
        }
        // 서버가 이미 가진 내용(중복 · 빈 동기화 응답): 앞선 갱신이 저장된 뒤 ACK만 보낸다
        ctl.enqueue({ update: null, conn: connection, userId: context.userId });
      } finally {
        // 구간을 놓는다 — 줄에 선 다음 쓰기가 이어서 판정받는다(넘겨받은 쪽은 다음 마이크로태스크에 깨어난다).
        // 같은 자리에서, 이 메시지에만 걸었던 읽기 전용(out-of-sync)을 문서 상태에 맞게 되돌린다.
        ctl.leave(hold);
        connection.readOnly = ctl.blockReason(context) !== null;
      }
    },

    async beforeUnloadDocument({ documentName }) {
      // 내려가기 전에 대기 갱신을 모두 저장한다. 실패하면 던져서 문서를 메모리에 남긴다.
      await ctls.get(documentName)?.flush();
    },

    async afterUnloadDocument({ documentName }) {
      ctls.get(documentName)?.dispose();
      ctls.delete(documentName);
    },
  });
  await server.listen();

  // ── 내부 RPC(API → collab) ───────────────────────────────────────────────
  const chains = new Map<string, Promise<unknown>>();
  /** 문서마다 고정 · 해제 · review 전환을 차례로 */
  function exclusive<T>(doc: string, fn: () => Promise<T>): Promise<T> {
    const next = (chains.get(doc) ?? Promise.resolve()).then(fn, fn);
    chains.set(
      doc,
      next.catch(() => undefined),
    );
    return next;
  }
  /** 문서를 적재해 두고(접속이 없어도) 일한다 */
  async function withDoc<T>(doc: string, fn: (ctl: DocCtl) => Promise<T>): Promise<T> {
    const direct = await server.hocuspocus.openDirectConnection(doc);
    try {
      const ctl = ctls.get(doc);
      if (!ctl) throw new Error('doc-not-loaded');
      return await fn(ctl);
    } finally {
      await direct.disconnect();
    }
  }
  async function tx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      const out = await fn(c);
      await c.query('COMMIT');
      return out;
    } catch (e) {
      await c.query('ROLLBACK').catch(() => undefined);
      throw e;
    } finally {
      c.release();
    }
  }

  /** 고정(확정 신청 1단계): 새 쓰기 거부 → 대기 갱신 저장 → 고정 순번 · 상태 해시 → DB 커밋. 실패하면 해제. */
  function pin(doc: string, key: string): Promise<Reply> {
    return exclusive(doc, () =>
      withDoc(doc, async (ctl) => {
        if (ctl.status !== 'edit') {
          if (ctl.pinKey !== key) return { code: 409, body: { error: `already-${ctl.status}` } satisfies ErrorBody };
          // 같은 멱등 키 — 응답을 못 받은 API의 재요청. 같은 결과를 돌려준다.
          return ok({ seq: ctl.pinSeq as number, hash: ctl.pinHash as string, pending: pendingOf(ctl.doc), at: ctl.pinnedAt as string, replay: true, ms: { flush: 0, hash: 0, commit: 0, total: 0 } } satisfies PinBody);
        }
        const t0 = performance.now();
        try {
          // 1) 문을 닫는다 — 쓰기 구간 안에서(동기). 받기로 판정하고 아직 적용 중인 쓰기가 있으면 그 적용이 끝난 뒤에 닫힌다:
          //    닫힌 때 받기로 한 쓰기는 모두 실제 문서 · 대기열에 있고, 이 뒤로 문서에 반영되는 쓰기는 없다(새로 붙는 연결도 beforeSync에서 막힌다).
          await ctl.door(() => {
            ctl.pinning = true;
            ctl.sweep();
          });
          // 2) 문이 닫히기 전에 반영된 갱신을 모두 내구 저장한다
          await ctl.flush();
          const t1 = performance.now();
          const seq = ctl.lastSeq;
          // 3) 고정 순번의 상태 해시 · 제출 체크포인트 — 문이 닫혀 있으므로 메모리 문서 = 순번 seq까지의 상태.
          //    해시는 반영된 내용만 본다. 보류가 있으면 '해시가 가리키는 상태'와 '체크포인트에 실리는 것'이 달라지므로 고정하지 않는다.
          const pending = pendingOf(ctl.doc);
          if (pending.structs + pending.ds > 0) throw new Error(`문서에 보류가 남아 있다(구조체 ${pending.structs} · 삭제 ${pending.ds})`);
          const hash = stateHash(ctl.doc);
          const state = Buffer.from(Y.encodeStateAsUpdate(ctl.doc));
          const t2 = performance.now();
          // 4) 고정을 DB에 남긴다(재시작 안전) — 한 트랜잭션
          const at = await tx(async (c) => {
            const r = await c.query(
              `UPDATE ${SCHEMA}.doc_state SET status = 'pinned', pin_seq = $2, pin_hash = $3, pin_key = $4, pinned_at = now()
               WHERE doc = $1 AND status = 'edit' RETURNING pinned_at`,
              [doc, seq, hash, key],
            );
            if (r.rowCount !== 1) throw new Error('doc_state가 edit이 아니다');
            await c.query(
              `INSERT INTO ${SCHEMA}.ydoc_checkpoints (doc, seq, kind, state, schema_ver) VALUES ($1, $2, 'submit', $3, $4) ON CONFLICT DO NOTHING`,
              [doc, seq, state, SCHEMA_VER],
            );
            return (r.rows[0].pinned_at as Date).toISOString();
          });
          const t3 = performance.now();
          // 자체 검사: 문을 닫은 뒤로 대기열에 들어온 것이 없어야 한다
          if (ctl.queue.length > 0 || ctl.lastSeq !== seq) ctl.stats.leakedWrites += Math.max(1, ctl.queue.length);
          ctl.status = 'pinned';
          ctl.pinSeq = seq;
          ctl.pinHash = hash;
          ctl.pinKey = key;
          ctl.pinnedAt = at;
          ctl.checkpointSeq = seq;
          ctl.pinning = false;
          ctl.broadcast(ctl.stateNotice());
          return ok({ seq, hash, pending, at, replay: false, ms: { flush: t1 - t0, hash: t2 - t1, commit: t3 - t2, total: t3 - t0 } } satisfies PinBody);
        } catch (e) {
          // 5) 실패 → 해제. 커밋 결과를 모를 수 있으므로(응답 유실) DB를 다시 읽어 정한다.
          try {
            const now = await readDocState(doc);
            if (now.status === 'pinned' && now.row?.pin_key === key) {
              ctl.status = 'pinned';
              ctl.pinSeq = now.row.pin_seq as number;
              ctl.pinHash = now.row.pin_hash as string;
              ctl.pinKey = key;
              ctl.pinnedAt = (now.row.pinned_at as Date).toISOString();
              ctl.pinning = false;
              ctl.broadcast(ctl.stateNotice());
              return ok({ seq: ctl.pinSeq, hash: ctl.pinHash, pending: pendingOf(ctl.doc), at: ctl.pinnedAt, replay: true, ms: { flush: 0, hash: 0, commit: 0, total: performance.now() - t0 } } satisfies PinBody);
            }
          } catch {
            // DB 상태를 확인하지 못했다 — 문을 닫은 채 둔다(열어 두는 쪽이 더 위험하다). 다음 고정 · 해제 요청이 다시 정한다.
            return { code: 500, body: { error: `pin-failed-state-unknown: ${(e as Error).message}`, released: false } satisfies ErrorBody };
          }
          // 문을 다시 연다 — 여는 것도 쓰기 구간에서: 거부한 메시지가 '반영 안 함' 답을 받기 전에 문이 열려 반영되는 일이 없다
          await ctl.door(() => {
            ctl.pinning = false;
            ctl.sweep();
          });
          ctl.broadcast(ctl.stateNotice());
          return { code: 500, body: { error: `pin-failed: ${(e as Error).message}`, released: true } satisfies ErrorBody };
        }
      }),
    );
  }

  /** 해제(검증 · 커밋 실패): 편집을 재개한다 */
  function release(doc: string, key: string): Promise<Reply> {
    return exclusive(doc, () =>
      withDoc(doc, async (ctl) => {
        if (ctl.pinning) {
          // 앞선 고정이 DB 상태를 확인하지 못하고 문을 닫아 둔 경우 — DB가 edit이면 문을 연다
          const now = await readDocState(doc);
          if (now.status !== 'edit') return { code: 409, body: { error: `state-${now.status}` } satisfies ErrorBody };
          await ctl.door(() => {
            ctl.pinning = false;
            ctl.sweep();
          });
          ctl.broadcast(ctl.stateNotice());
          return ok({ released: true });
        }
        if (ctl.status === 'edit') return ok({ released: false });
        if (ctl.status !== 'pinned' || ctl.pinKey !== key) return { code: 409, body: { error: `not-pinned-by-key(${ctl.status})` } satisfies ErrorBody };
        const r = await pool.query(
          `UPDATE ${SCHEMA}.doc_state SET status = 'edit', pin_seq = NULL, pin_hash = NULL, pin_key = NULL, pinned_at = NULL
           WHERE doc = $1 AND status = 'pinned' AND pin_key = $2`,
          [doc, key],
        );
        if (r.rowCount !== 1) return { code: 409, body: { error: 'doc_state가 이 키로 고정돼 있지 않다' } satisfies ErrorBody };
        // 문을 연다 — 쓰기 구간에서(동기)
        await ctl.door(() => {
          ctl.status = 'edit';
          ctl.pinSeq = ctl.pinHash = ctl.pinKey = ctl.pinnedAt = null;
          ctl.sweep();
        });
        ctl.broadcast(ctl.stateNotice());
        return ok({ released: true });
      }),
    );
  }

  /** 커밋 성공(버전 상태 review): 결재선 · 신청자가 아닌 연결을 끊는다(§13.2). 남은 연결은 읽기 전용. */
  function review(doc: string, key: string, applicant: string, approvers: string[]): Promise<Reply> {
    return exclusive(doc, () =>
      withDoc(doc, async (ctl) => {
        if (ctl.status === 'review' && ctl.pinKey === key) return ok({ closed: 0 });
        if (ctl.status !== 'pinned' || ctl.pinKey !== key) return { code: 409, body: { error: `not-pinned-by-key(${ctl.status})` } satisfies ErrorBody };
        const r = await pool.query(
          `UPDATE ${SCHEMA}.doc_state SET status = 'review', applicant = $3, approvers = $4 WHERE doc = $1 AND status = 'pinned' AND pin_key = $2`,
          [doc, key, applicant, approvers],
        );
        if (r.rowCount !== 1) return { code: 409, body: { error: 'doc_state가 이 키로 고정돼 있지 않다' } satisfies ErrorBody };
        // 상태를 바꾸고 연결을 정리한다 — 쓰기 구간에서(동기). 문은 고정 때부터 닫혀 있다
        const closed = await ctl.door(() => {
          ctl.status = 'review';
          ctl.applicant = applicant;
          ctl.approvers = approvers;
          let n = 0;
          for (const c of ctl.doc.getConnections() as Conn[]) {
            if (ctl.onLine(c.context.userId)) {
              c.readOnly = true;
              continue;
            }
            c.close({ code: 4403, reason: 'review-not-on-line' satisfies DenyReason });
            ctl.stats.closed.review++;
            n++;
          }
          return n;
        });
        ctl.broadcast(ctl.stateNotice());
        return ok({ closed });
      }),
    );
  }

  async function status(doc: string, load: boolean, withHash: boolean): Promise<Reply> {
    const serverInfo = { revokedSessions: sessions.revokedCount, denied };
    const body = (ctl: DocCtl): StatusBody => {
      const conns = ctl.doc.getConnections() as Conn[];
      const connectionsByUser: Record<string, number> = {};
      for (const c of conns) connectionsByUser[c.context.userId] = (connectionsByUser[c.context.userId] ?? 0) + 1;
      return {
        doc,
        loaded: true,
        status: ctl.status,
        pinSeq: ctl.pinSeq,
        pinHash: ctl.pinHash,
        pinKey: ctl.pinKey,
        lastSeq: ctl.lastSeq + ctl.queue.filter((e) => e.update !== null).length,
        durableSeq: ctl.lastSeq,
        hash: withHash ? stateHash(ctl.doc) : null,
        shadowHash: withHash ? ctl.shadowHash() : null,
        pending: pendingOf(ctl.doc),
        connections: conns.length,
        connectionsByUser,
        connectionList: conns.map((c) => ({ id: connId(c), userId: c.context.userId, readOnly: c.readOnly })),
        readOnlyConnections: conns.filter((c) => c.readOnly).length,
        stats: ctl.stats,
        load: loads.get(doc) ?? null,
        server: serverInfo,
      };
    };
    const loaded = ctls.get(doc);
    if (loaded) return ok(body(loaded));
    if (load) return ok(await withDoc(doc, async (ctl) => body(ctl)));
    const st = await readDocState(doc);
    const seq = await pool.query(`SELECT coalesce(max(seq), 0) AS seq FROM ${SCHEMA}.ydoc_updates WHERE doc = $1`, [doc]);
    return ok({
      doc,
      loaded: false,
      status: st.status,
      pinSeq: (st.row?.pin_seq as number | null) ?? null,
      pinHash: (st.row?.pin_hash as string | null) ?? null,
      pinKey: (st.row?.pin_key as string | null) ?? null,
      lastSeq: seq.rows[0].seq,
      durableSeq: seq.rows[0].seq,
      hash: null,
      shadowHash: null,
      pending: null,
      connections: 0,
      connectionsByUser: {},
      connectionList: [],
      readOnlyConnections: 0,
      stats: null,
      load: loads.get(doc) ?? null,
      server: serverInfo,
    } satisfies StatusBody);
  }

  async function shutdown(): Promise<void> {
    // 정상 종료: 연결을 닫으면 문서가 내려가면서(beforeUnloadDocument) 대기 갱신을 저장한다
    await Promise.race([server.destroy(), new Promise((r) => setTimeout(r, 5_000))]);
    await Promise.all([...ctls.values()].map((c) => c.flush().catch(() => undefined)));
    await listener.end().catch(() => undefined);
    await pool.end().catch(() => undefined);
    process.exit(0);
  }

  const readJson = (req: http.IncomingMessage): Promise<Record<string, unknown>> =>
    new Promise((resolve, reject) => {
      let raw = '';
      req.setEncoding('utf8');
      req.on('data', (s: string) => (raw += s));
      req.on('end', () => {
        try {
          resolve(raw ? JSON.parse(raw) : {});
        } catch (e) {
          reject(e);
        }
      });
      req.on('error', reject);
    });

  async function route(req: http.IncomingMessage): Promise<Reply> {
    const url = new URL(req.url ?? '/', 'http://collab.internal');
    const b = req.method === 'POST' ? await readJson(req) : {};
    const doc = String(b.doc ?? url.searchParams.get('doc') ?? '');
    switch (`${req.method} ${url.pathname}`) {
      case 'GET /status':
        return status(doc, url.searchParams.get('load') === '1', url.searchParams.get('hash') === '1');
      case 'POST /pin':
        return pin(doc, String(b.key));
      case 'POST /release':
        return release(doc, String(b.key));
      case 'POST /review':
        return review(doc, String(b.key), String(b.applicant), (b.approvers as string[]) ?? []);
      case 'POST /shutdown':
        setImmediate(() => void shutdown());
        return ok({});
      default:
        return { code: 404, body: { error: 'not-found' } satisfies ErrorBody };
    }
  }

  const rpc = http.createServer((req, res) => {
    route(req)
      .catch((e: unknown): Reply => ({ code: 500, body: { error: (e as Error)?.message ?? String(e) } satisfies ErrorBody }))
      .then((r) => res.writeHead(r.code, { 'content-type': 'application/json' }).end(JSON.stringify(r.body)));
  });
  await new Promise<void>((resolve) => rpc.listen(opts.rpcPort, '127.0.0.1', resolve));

  return { wsPort: server.address.port, rpcPort: (rpc.address() as AddressInfo).port };
}
