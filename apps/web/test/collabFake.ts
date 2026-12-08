// 공동 편집 시험용 가짜 서버 + 가짜 provider(T-P2-406w 수정 1).
// 서버 계약은 apps/collab을 따른다 — server.ts 330 ~ 362(내용 없는 2단계 = 쓰기 가능이면 ACK만 · 조회 전용이면 아무것도 없음,
// 조회 전용 = reject read-only, 빈도 = rate-limited, 통째 반영 불가 = incomplete) · doc-ctl.ts 513 ~ 519(ACK는 커밋 뒤, 보낸 연결이 아직 있을 때만)
// · 577 ~ 593(저장 실패 = save-failed + 조회 전용, 복구 = 쌓인 ACK + 조회 전용 해제).
// 가짜 provider는 @hocuspocus/provider 4.9.0 순서를 흉내 낸다 — 끊긴 동안의 송신은 쌓았다가 연결되면 먼저 보내고, 서버 state → 서버 1단계(→ 2단계 응답) → 서버 2단계(synced).
import * as Y from 'yjs';
import * as encoding from 'lib0/encoding';
import type { DocState, RejectReason, ServerNotice } from '@neodb/model-doc';
import { parseWrite, type Feed, type LinkHandle } from '../src/pages/model/collab/session';

export function frame(name: string, type: number, sub: number, payload: Uint8Array): Uint8Array {
  const e = encoding.createEncoder();
  encoding.writeVarString(e, name);
  encoding.writeVarUint(e, type);
  encoding.writeVarUint(e, sub);
  encoding.writeVarUint8Array(e, payload);
  return encoding.toUint8Array(e);
}
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));

/** 소켓으로 나가려던 쓰기 하나 — dropped = 세션이 막음 */
export interface Attempt {
  kind: 'step2' | 'update';
  payload: Uint8Array;
  dropped: boolean;
}

export class FakeConn {
  open = false;
  /** 서버 쪽 연결 정체 — 다시 붙을 때마다 바뀐다(ACK는 보낸 그 연결에만) */
  epoch = 0;
  connects = 0;
  disconnects = 0;
  destroyed = false;
  /** provider가 끊긴 동안 쌓은 메시지(연결되면 먼저 나간다) */
  queued: Uint8Array[] = [];
  attempts: Attempt[] = [];
  readonly origin = { provider: true };
  readonly wire = new Y.Doc();
  constructor(
    readonly srv: FakeServer,
    readonly feed: Feed,
  ) {
    this.wire.on('update', (u: Uint8Array, o: unknown) => {
      if (o === this.origin) return;
      this.send(frame(srv.name, 0, 2, u));
    });
  }
  send(raw: Uint8Array) {
    if (!this.open) {
      this.queued.push(raw);
      return;
    }
    const w = parseWrite(raw, this.srv.name);
    const ok = this.feed.sent(raw);
    if (w) this.attempts.push({ ...w, dropped: !ok });
    if (!ok) return;
    if (w) this.srv.receive(this, w.kind, w.payload);
    this.feed.afterSent();
  }
  notice(n: ServerNotice) {
    if (this.open) this.feed.notice(n);
  }
  /** 보낸(막히지 않은) 쓰기 */
  get delivered(): Attempt[] {
    return this.attempts.filter((a) => !a.dropped);
  }
  handle(): LinkHandle {
    return {
      wire: this.wire,
      link: {
        connect: () => void (this.connects += 1),
        disconnect: () => {
          this.disconnects += 1;
          this.open = false;
        },
        destroy: () => {
          this.destroyed = true;
          this.open = false;
        },
        setLocal: () => {},
      },
      isRemote: (o) => o === this.origin,
    };
  }
}

export class FakeServer {
  doc = new Y.Doc();
  /** 영구 저장된 것(저장 실패 중에는 doc보다 뒤처진다) */
  persisted = new Y.Doc();
  state: DocState = 'edit';
  /** 이 계정이 조회 전용(model.edit 없음) */
  roUser = false;
  /** 영구 저장이 실패 중(쓰기는 메모리에 받고 ACK를 쌓는다 — doc-ctl 저장 재시도) */
  failing = false;
  /** save-failed를 알린 뒤 — 조회 전용(server.ts 124 saveFailed) */
  roFail = false;
  seq = 0;
  conns: FakeConn[] = [];
  heldAcks: Array<{ conn: FakeConn; epoch: number; n: number }> = [];
  /** 커밋 뒤 ACK를 흉내 — 켜면 flush 때까지 ACK를 늦춘다 */
  deferAcks = false;
  deferred: Array<{ conn: FakeConn; epoch: number }> = [];
  /** 다음 쓰기를 이 사유로 거부(검증 · 크기 등 서버 판정) */
  rejectNext: RejectReason | null = null;
  rateLimitNext = false;
  /** 다음 쓰기를 네트워크에서 잃음(서버에 닿지 않음) */
  loseNext = false;
  rejects: RejectReason[] = [];
  constructor(
    readonly name: string,
    seed?: (d: Y.Doc) => void,
  ) {
    if (seed) {
      seed(this.doc);
      Y.applyUpdate(this.persisted, Y.encodeStateAsUpdate(this.doc));
    }
  }
  /** 세션 makeLink 자리 */
  readonly makeLink = (feed: Feed): LinkHandle => {
    const c = new FakeConn(this, feed);
    this.conns.push(c);
    return c.handle();
  };
  get last(): FakeConn {
    return this.conns.at(-1)!;
  }
  ro(): boolean {
    return this.roUser || this.roFail || this.state !== 'edit';
  }
  /** 연결 받아 줌 — 쌓인 송신 → state → 서버 1단계(클라이언트 2단계 응답) → 서버 2단계(synced) */
  accept(conn: FakeConn = this.last) {
    conn.open = true;
    conn.epoch += 1;
    conn.feed.status('connected');
    for (const q of conn.queued.splice(0)) conn.send(q);
    conn.notice({ t: 'state', state: this.state, readOnly: this.ro() });
    conn.feed.serverSv(Y.encodeStateVector(this.doc));
    conn.send(frame(this.name, 0, 1, Y.encodeStateAsUpdate(conn.wire, Y.encodeStateVector(this.doc))));
    Y.applyUpdate(conn.wire, Y.encodeStateAsUpdate(this.doc, Y.encodeStateVector(conn.wire)), conn.origin);
    conn.feed.synced();
  }
  close(conn: FakeConn, reason: string) {
    conn.open = false;
    conn.feed.closed(reason);
  }
  receive(conn: FakeConn, kind: 'step2' | 'update', payload: Uint8Array) {
    if (this.loseNext) {
      this.loseNext = false;
      return;
    }
    if (kind === 'step2' && Y.snapshotContainsUpdate(Y.snapshot(this.doc), payload)) {
      if (!this.ro()) this.ack(conn);
      return;
    }
    if (this.ro()) return this.reject(conn, 'read-only');
    if (this.rejectNext) {
      const r = this.rejectNext;
      this.rejectNext = null;
      return this.reject(conn, r);
    }
    if (this.rateLimitNext) {
      this.rateLimitNext = false;
      return this.reject(conn, 'rate-limited');
    }
    const trial = new Y.Doc();
    Y.applyUpdate(trial, Y.encodeStateAsUpdate(this.doc));
    Y.applyUpdate(trial, payload);
    const pending = trial.store.pendingStructs !== null || trial.store.pendingDs !== null;
    trial.destroy();
    if (pending) return this.reject(conn, 'incomplete');
    Y.applyUpdate(this.doc, payload, 'srv');
    for (const o of this.conns) if (o !== conn && o.open) Y.applyUpdate(o.wire, payload, o.origin);
    this.ack(conn);
  }
  private ack(conn: FakeConn) {
    if (this.failing) {
      this.heldAcks.push({ conn, epoch: conn.epoch, n: 1 });
      return;
    }
    if (this.deferAcks) {
      this.deferred.push({ conn, epoch: conn.epoch });
      return;
    }
    this.commit(conn, conn.epoch, 1);
  }
  private commit(conn: FakeConn, epoch: number, n: number) {
    Y.applyUpdate(this.persisted, Y.encodeStateAsUpdate(this.doc));
    this.seq += 1;
    if (conn.open && conn.epoch === epoch) conn.feed.notice({ t: 'ack', seq: this.seq, n });
  }
  /** 늦춘 ACK를 n개(없으면 모두) 보낸다 */
  flush(n = Infinity) {
    for (const d of this.deferred.splice(0, n)) this.commit(d.conn, d.epoch, 1);
  }
  /** 다른 사람의 편집 — 서버 문서에 반영하고 열린 연결에 방송 */
  remote(fn: (d: Y.Doc) => void) {
    const sv = Y.encodeStateVector(this.doc);
    fn(this.doc);
    const u = Y.encodeStateAsUpdate(this.doc, sv);
    Y.applyUpdate(this.persisted, u);
    for (const o of this.conns) if (o.open) Y.applyUpdate(o.wire, u, o.origin);
  }
  private reject(conn: FakeConn, reason: RejectReason) {
    this.rejects.push(reason);
    conn.notice({ t: 'reject', reason, seq: this.seq, sv: b64(Y.encodeStateVector(this.doc)) });
  }
  /** 저장 실패 — save-failed + 조회 전용(ACK는 쌓는다) */
  fail() {
    this.failing = true;
    this.roFail = true;
    for (const c of this.conns) {
      c.notice({ t: 'save-failed' });
      c.notice({ t: 'state', state: this.state, readOnly: true });
    }
  }
  /** 복구 — 쌓인 ACK는 보낸 연결이 아직 있을 때만, 조회 전용 해제 */
  recover() {
    this.failing = false;
    this.roFail = false;
    Y.applyUpdate(this.persisted, Y.encodeStateAsUpdate(this.doc));
    for (const h of this.heldAcks.splice(0)) this.commit(h.conn, h.epoch, h.n);
    for (const c of this.conns) c.notice({ t: 'state', state: this.state, readOnly: this.ro() });
  }
  /** 서버 재시작 — 영구 저장되지 않은 것을 잃음 */
  restart() {
    this.doc = new Y.Doc();
    Y.applyUpdate(this.doc, Y.encodeStateAsUpdate(this.persisted));
    this.failing = false;
    this.roFail = false;
    this.heldAcks = [];
  }
  setState(s: DocState) {
    this.state = s;
    for (const c of this.conns) c.notice({ t: 'state', state: s, readOnly: this.ro() });
  }
}
