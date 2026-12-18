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
/** 한 배치의 저장 행(내용 있는 갱신) 상한 — apps/collab doc-ctl.ts MAX_BATCH(F-929) */
export const MAX_BATCH = 500;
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
  /** 이 연결이 인식 정보로 보낸 마지막 내 선택 · 편집 중 엔터티(setLocal) */
  local: { selected: string | null; editing: string | null } | null = null;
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
        setLocal: (l) => {
          this.local = l;
        },
        sendRaw: (raw) => this.send(raw),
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
  /**
   * 저장 대기열(doc-ctl 493 ~ 518) — 받은 쓰기 · 이미 가진 내용의 ACK 자리가 순서대로. 커밋은 대기열 앞에서부터 배치로,
   * ACK는 커밋된 배치의 송신 연결이 아직 있을 때만(연결 정체 epoch). 실패 중이면 쌓인다.
   */
  pending: Array<{ conn: FakeConn; epoch: number; payload: Uint8Array; content: boolean }> = [];
  /**
   * 저장 중(또는 실패해 재시도 중)인 배치의 크기 — doc-ctl run()의 attempt.n(F-567 · F-569). 저장을 시작하는 순간 대기열 앞 전부로 정해지고,
   * 그 뒤에 온 쓰기는 이 배치에 끼지 않는다(다음 배치). null = 저장 중인 배치 없음.
   */
  private inflight: number | null = null;
  /** 커밋 뒤 ACK를 흉내 — 켜면 flush 때까지 커밋을 늦춘다 */
  deferAcks = false;
  /** 다음 쓰기를 이 사유로 거부(검증 · 크기 등 서버 판정) */
  rejectNext: RejectReason | null = null;
  rateLimitNext = false;
  /** 갱신 1건 크기 상한 — 넘으면 update-too-large 거부(apps/collab server.ts 574 maxUpdateBytes) */
  maxUpdateBytes = Infinity;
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
  /**
   * stateLate = Hocuspocus ClientConnection이 대기 프레임(동기화)을 connected 훅(state 알림)보다 먼저 처리하는 순서 — state가 synced 뒤에 온다
   */
  accept(conn: FakeConn = this.last, o: { stateLate?: boolean } = {}) {
    conn.open = true;
    conn.epoch += 1;
    conn.feed.status('connected');
    for (const q of conn.queued.splice(0)) conn.send(q);
    const state = () => conn.notice({ t: 'state', state: this.state, readOnly: this.ro() });
    if (!o.stateLate) state();
    conn.feed.serverSv(Y.encodeStateVector(this.doc));
    conn.send(frame(this.name, 0, 1, Y.encodeStateAsUpdate(conn.wire, Y.encodeStateVector(this.doc))));
    Y.applyUpdate(conn.wire, Y.encodeStateAsUpdate(this.doc, Y.encodeStateVector(conn.wire)), conn.origin);
    conn.feed.synced();
    if (o.stateLate) state();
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
      if (!this.ro()) this.ack(conn, payload, false);
      return;
    }
    if (payload.byteLength > this.maxUpdateBytes) return this.reject(conn, 'update-too-large');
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
    // 서버가 이미 가진 내용의 일반 갱신 — 반영 · 방송 · 저장 행 없이 앞선 갱신 저장 뒤 ACK만(server.ts afterHandleMessage → enqueueAck, F-929)
    if (Y.snapshotContainsUpdate(Y.snapshot(this.doc), payload)) return this.ack(conn, payload, false);
    Y.applyUpdate(this.doc, payload, 'srv');
    for (const o of this.conns) if (o !== conn && o.open) Y.applyUpdate(o.wire, payload, o.origin);
    this.ack(conn, payload, true);
  }
  /** 대기열에 넣는다(content = 저장 행이 되는 갱신 · false = 이미 가진 내용의 ACK 자리) — 저장 중인 배치가 없으면 지금 대기열로 배치를 시작 */
  private ack(conn: FakeConn, payload: Uint8Array, content: boolean) {
    this.pending.push({ conn, epoch: conn.epoch, payload, content });
    // 대기열이 비어 있었다면(시험이 pending을 비운 경우 포함) 저장 중인 배치도 없다 — 이 쓰기로 새 배치
    if (this.inflight === null || this.pending.length === 1) this.inflight = this.batchSize();
    if (!this.failing && !this.deferAcks) this.flush();
  }
  /**
   * 저장 중인 배치를 커밋(영구 저장)하고 ACK — doc-ctl run() 671 ~ 695. 순번은 내용 있는 갱신만 세고,
   * ACK는 그 배치에서 연결마다 한 번(n = 그 연결 몫 · seq = 배치 끝 순번), 보낸 그 연결(epoch)이 아직 있을 때만. before = ACK 전에 할 일(복구 알림 recovered)
   * 남은 대기열이 있으면 그 전부로 다음 배치를 시작한다.
   */
  private commitBatch(before?: () => void) {
    const batch = this.pending.splice(0, Math.min(this.inflight ?? 0, this.pending.length));
    this.inflight = this.pending.length ? this.batchSize() : null;
    for (const e of batch) if (e.content) Y.applyUpdate(this.persisted, e.payload);
    this.seq += batch.filter((e) => e.content).length;
    before?.();
    const per = new Map<FakeConn, number>();
    for (const e of batch) if (e.conn.open && e.conn.epoch === e.epoch) per.set(e.conn, (per.get(e.conn) ?? 0) + 1);
    for (const [c, k] of per) c.feed.notice({ t: 'ack', seq: this.seq, n: k });
  }
  /** 대기열 앞에서 다음 배치 크기 — 저장 행(내용 있는 갱신)이 MAX_BATCH개 차면 끊는다(doc-ctl run() 660 ~ 665, F-929) */
  private batchSize(): number {
    let n = 0;
    let rows = 0;
    while (n < this.pending.length && rows < MAX_BATCH) {
      if (this.pending[n]!.content) rows++;
      n++;
    }
    return n;
  }
  /** 늦춘 커밋을 배치 n개만큼(없으면 대기열이 빌 때까지) — 배치 경계는 서버가 정한다(호출자 개수로 자르지 않음) */
  flush(batches = Infinity) {
    if (this.failing) return;
    for (let i = 0; i < batches && this.inflight !== null; i++) this.commitBatch();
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
  /**
   * 복구 — 재시도가 실패한 그 배치(경계는 첫 시도 때 정해짐)를 커밋하면 doc-ctl 687 recovered()(조회 전용 해제 알림)가 그 배치의 ACK(694)보다 먼저 간다.
   * 실패 중 쌓인 나머지는 다음 배치 — deferAcks면 다음 flush까지(그 전에 restart하면 잃음), 아니면 이어서 커밋.
   */
  recover() {
    this.failing = false;
    const release = () => {
      this.roFail = false;
      for (const c of this.conns) c.notice({ t: 'state', state: this.state, readOnly: this.ro() });
    };
    if (this.inflight === null) return release();
    this.commitBatch(release);
    if (!this.deferAcks) this.flush();
  }
  /** 서버 재시작 — 영구 저장되지 않은 것을 잃음 */
  restart() {
    this.doc = new Y.Doc();
    Y.applyUpdate(this.doc, Y.encodeStateAsUpdate(this.persisted));
    this.failing = false;
    this.roFail = false;
    this.deferAcks = false;
    this.pending = [];
    this.inflight = null;
  }
  setState(s: DocState) {
    this.state = s;
    for (const c of this.conns) c.notice({ t: 'state', state: s, readOnly: this.ro() });
  }
  /** 영역 정리 알림(F-1837 · collab applyAreaState) — 모든 연결 조회 전용 + 정리 이유 */
  closeArea(why: 'off' | 'deleted') {
    for (const c of this.conns) c.notice({ t: 'state', state: this.state, readOnly: true, areaClosed: why });
  }
}
