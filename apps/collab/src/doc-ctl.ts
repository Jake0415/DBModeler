// 문서(업무 영역 · 버전) 하나의 쓰기 주인(§13.1) — 쓰기 게이트 · 작업용 사본 검증 · 보정 트랜잭션 · 내구 저장 · 저장 ACK · 체크포인트.
// 스파이크 T-P1-14(spikes/collab-pin/src/collab.ts)의 결론을 제품 구조로 옮겼다 — 그대로 복사하지 않고 고정 · 탐침 · RPC(T-P2-602 몫)는 뺐다.
//
//  · 쓰기 구간(결론 1 · 11): 쓰기 메시지마다 beforeSync에서 구간에 들어가 afterHandleMessage에서 놓는다. 구간 안에서는 await · I/O가 없다.
//  · 통째 반영(결론 3): 사전 검사(incomplete) → 작업용 사본에 적용(보류가 남으면 거부) → 쓰기 검증(구조 · 참조 무결성)을 실제 문서에 적용하기 **전에**.
//  · 저장(결론 7 · 10 · 13): document.on('update')는 대기열에 넣기만(던지지 않음). 문서마다 한 줄 흐름 → 한 트랜잭션(갱신 + 항목 변경) → 커밋 뒤 ACK.
//  · 체크포인트(결론 8): periodic은 대기열이 빈 틱에 뜬 상태만, 저장 흐름을 막지 않게. 그 밖 종류는 대기열에 표시를 넣어 순번을 정확히 맞춘다.
import { randomUUID } from 'node:crypto';
import type { Connection, Document } from '@hocuspocus/server';
import * as Y from 'yjs';
import { seqConflict } from '@neodb/db';
import type { Actor, ModelCheckpointKind } from '@neodb/domain';
import {
  SCHEMA_VER, createDoc, entitiesMap, isLive, isSupportedSchemaVer, itemKeysOfTransaction, newIssuesSince, relationsMap, structureBaseline,
  type DelMark, type DocState, type Issue, type RejectReason, type ServerNotice, type StructureBaseline,
} from '@neodb/model-doc';
import { canEdit } from './access.js';
import type { CollabConfig } from './config.js';
import { hasPending, incomplete } from './complete.js';
import { RateGate } from './rate.js';
import { WriteSection, type SectionStats } from './section.js';
import type { Store, UpdateRow } from './store.js';

/** 연결 문맥 — onAuthenticate가 정하고, 회수 · 역할 변경 알림이 actor를 고친다 */
export interface Ctx {
  actor: Actor;
  userId: string;
  sessionId: string;
  /** 이 세션의 sess_rev */
  rev: number;
  expiresAt: number;
  areaId: string;
  ver: number;
  systemCode: string;
  /** 접속 때 DB에서 읽은 버전 상태 */
  state: DocState;
}
export type Conn = Connection<Ctx>;

/** 서버가 문서에 직접 쓰는 트랜잭션의 출처 — 보정(fix) · 적재(load) · 작업용 사본(trial · mirror) */
export const ORIGIN = { load: 'collab:load', fix: 'collab:fix', trial: 'collab:trial', mirror: 'collab:mirror', server: 'collab:server' } as const;

type UpdateEntry = { kind: 'update'; update: Uint8Array; conn: Conn | null; userId: string | null; batchId: string | null; keys: string[] };
type AckEntry = { kind: 'ack'; conn: Conn };
type CheckpointEntry = { kind: 'checkpoint'; cpKind: ModelCheckpointKind; label: string | null; by: string | null; state: Uint8Array; done: (seq: number | Error) => void };
type Entry = UpdateEntry | AckEntry | CheckpointEntry;

/**
 * 쓰기 구간을 쥔 것 — 쓰기 메시지 하나(conn) 또는 서버 쪽 일(conn = null).
 * accepted = 판정 통과 · changed = 작업용 사본이 바뀜 · entry = 실제 문서에 반영돼 대기열에 넣은 갱신 · kept = 문서를 붙듦 · fix = 보정할 관계 id
 */
export interface Hold { conn: Conn | null; accepted: boolean; changed: boolean; entry: UpdateEntry | null; kept: boolean; fix: string[] }

/** 문서 상태의 문 — 403은 state ≠ edit이면 모두 조회 전용. 고정(pin) · review 결재선 연결 끊기는 T-P2-602(F-093)가 채운다 */
export interface VersionGate {
  readonly state: DocState;
  setState(state: DocState): Promise<void>;
  pin(): never;
  unpin(): never;
}

export interface DocStats {
  stored: number;
  acks: number;
  rejected: Record<string, number>;
  fixes: number;
  checkpoints: number;
  /** 자체 검사 — 판정 없이(또는 거부했는데) 반영된 연결 갱신 수. 0이어야 한다 */
  unjudged: number;
  /** 자체 검사 — 작업용 사본이 실제 문서와 어긋나 다시 만든 수. 0이어야 한다 */
  drift: number;
  serial: SectionStats;
}

const notice = (n: ServerNotice): string => JSON.stringify(n);
const MAX_BATCH = 500;

/** 연결마다 서버가 붙이는 id — 접속 직후 hello로 알린다(결론 14). 소켓 id가 아니다: 한 소켓에 같은 문서의 연결이 여럿 실릴 수 있다 */
const connIds = new WeakMap<object, string>();
export function connId(c: object): string {
  let id = connIds.get(c);
  if (id === undefined) { id = randomUUID(); connIds.set(c, id); }
  return id;
}

export type TrialResult =
  | { ok: true; changed: boolean; keys: string[]; fix: string[] }
  | { ok: false; reason: RejectReason; issues?: Issue[] };

export class DocCtl implements VersionGate {
  state: DocState;
  lastSeq = 0;
  checkpointSeq = 0;
  lastCheckpointAt = Date.now();
  /** 마지막 daily_first를 찍은 날(서버 시간대 YYYY-MM-DD) */
  dailyDay: string | null = null;
  /** 다른 쓰기 주인과 부딪혀 내려가는 중 — 쓰기 · 저장 중지 */
  dead = false;
  /** 정상 종료 중 — 모든 연결 조회 전용 */
  shuttingDown = false;
  /** 저장이 saveFailMs 넘게 실패 — 조회 전용 + save-failed */
  saveFailed = false;

  readonly stats: DocStats = {
    stored: 0, acks: 0, rejected: {}, fixes: 0, checkpoints: 0, unjudged: 0, drift: 0,
    serial: { entered: 0, waited: 0, maxWaiting: 0, waitMs: 0, waitMaxMs: 0, heldMs: 0, heldMaxMs: 0 },
  };

  private readonly queue: Entry[] = [];
  private flushing: Promise<void> | null = null;
  private failingSince: number | null = null;
  private failures = 0;
  private flushError: Error | null = null;
  private retryTimer: NodeJS.Timeout | null = null;
  private tickTimer: NodeJS.Timeout | null = null;
  private idleTimer: NodeJS.Timeout | null = null;
  /** 연결 없는 문서를 붙들던 시간이 끝났다(다음 내리기는 그대로 간다) */
  idleElapsed = false;
  private shadow = new Y.Doc();
  private baseline: StructureBaseline | null = null;
  private lastKeys: string[] = [];
  private readonly section = new WriteSection<Hold>(this.stats.serial);
  private readonly rates = new WeakMap<object, RateGate>();

  constructor(
    readonly name: string,
    readonly document: Document,
    readonly areaId: string,
    readonly ver: number,
    readonly systemCode: string,
    state: DocState,
    private readonly store: Store,
    private readonly cfg: CollabConfig,
    private readonly now: () => number = () => Date.now(),
  ) {
    this.state = state;
  }

  // ── 적재 ─────────────────────────────────────────────────────────────────────

  /**
   * 적재(결론 9) = 마지막 체크포인트 + 그 뒤 갱신을 한 Y 트랜잭션으로 재생. 체크포인트 schema_ver가 지원 범위 밖이면 적재 거부(F-280과 같은 규칙).
   * 비어 있는 버전은 createDoc(meta) 상태를 seq 0 periodic으로 저장한다(조정자 판단 — 이전 확정본 복사는 T-P2-601).
   * 두 서버가 동시에 빈 버전을 적재하면 먼저 넣은 seq 0이 이긴다 — 넣은 뒤 다시 읽어 그 상태로 시작한다(자기 상태로 시작하면 갈라짐).
   */
  async load(): Promise<{ replayed: number; ms: number }> {
    const t0 = performance.now();
    let { cp, ups } = await this.store.load(this.areaId, this.ver);
    if (!cp && ups.length === 0) {
      const fresh = createDoc({ systemCode: this.systemCode, area: this.areaId, ver: this.ver });
      await this.store.insertCheckpoint(this.areaId, this.ver, { seq: 0, kind: 'periodic', label: null, by: null, state: Y.encodeStateAsUpdate(fresh), schemaVer: SCHEMA_VER });
      fresh.destroy();
      ({ cp, ups } = await this.store.load(this.areaId, this.ver));
    }
    if (cp && !isSupportedSchemaVer(cp.schemaVer)) throw { reason: 'load-failed', detail: `schema_ver ${cp.schemaVer}` };
    const doc = this.document;
    doc.transact(() => {
      if (cp) Y.applyUpdate(doc, cp.state);
      for (const u of ups) Y.applyUpdate(doc, u.update);
    }, ORIGIN.load);
    if (hasPending(doc)) throw { reason: 'load-failed', detail: '재생 뒤 보류가 남음' };
    this.lastSeq = ups.length ? ups[ups.length - 1]!.seq : (cp?.seq ?? 0);
    this.checkpointSeq = cp?.seq ?? 0;
    this.lastCheckpointAt = cp ? cp.at.getTime() : this.now();
    const daily = await this.store.lastDailyFirst(this.areaId, this.ver);
    this.dailyDay = daily ? dayOf(daily) : null;
    return { replayed: ups.length, ms: performance.now() - t0 };
  }

  /** 적재가 끝난 뒤(아직 연결 없음): 작업용 사본을 만들고 갱신 수신자를 건다 — 이 뒤의 갱신만 저장 대상이다 */
  attach(): void {
    this.cloneShadow();
    this.document.on('afterTransaction', (tr: Y.Transaction) => { this.lastKeys = itemKeysOfTransaction(tr); });
    this.document.on('update', (update: Uint8Array, origin: unknown) => this.onUpdate(update, origin));
    const every = Math.min(this.cfg.checkpointIntervalMs, 60_000);
    this.tickTimer = setInterval(() => this.maybePeriodic(), every);
    this.tickTimer.unref();
  }

  dispose(): void {
    if (this.tickTimer) clearInterval(this.tickTimer);
    if (this.retryTimer) clearTimeout(this.retryTimer);
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.shadow.destroy();
  }

  // ── 문 · 판정 ────────────────────────────────────────────────────────────────

  /** 이 연결이 지금 쓸 수 없으면 이유(쓸 수 있으면 null) — 메모리 판정(권한 영향 ③ ④) */
  blockReason(ctx: Ctx, today: string): 'read-only' | null {
    if (this.dead || this.shuttingDown || this.saveFailed) return 'read-only';
    return canEdit(ctx.actor, { systemCode: this.systemCode, state: this.state }, today) ? null : 'read-only';
  }

  connections(): Conn[] {
    return this.document.getConnections() as Conn[];
  }

  /** 붙은 모든 연결의 조회 전용 여부를 지금 상태로 — 바뀐 연결에는 state 알림 */
  sweep(today: string): void {
    for (const c of this.connections()) {
      const ro = this.blockReason(c.context, today) !== null;
      if (c.readOnly !== ro) {
        c.readOnly = ro;
        c.sendStateless(notice({ t: 'state', state: this.state, readOnly: ro }));
      }
    }
  }

  stateNotice(c: Conn): ServerNotice {
    return { t: 'state', state: this.state, readOnly: c.readOnly };
  }

  /** 버전 상태를 바꾼다(연결 때 DB 값으로 맞춤 · 뒤에 602의 review 전환) — 쓰기 구간 안에서: 판정과 적용 사이에 문이 바뀌지 않는다 */
  async setState(state: DocState, today = todayOf(this.now())): Promise<void> {
    if (state === this.state) return;
    await this.door(() => { this.state = state; this.sweep(today); });
  }

  pin(): never { throw new Error('고정은 T-P2-602 몫입니다'); }
  unpin(): never { throw new Error('고정 해제는 T-P2-602 몫입니다'); }

  door<R>(fn: () => R): Promise<R> {
    return this.section.run({ conn: null, accepted: false, changed: false, entry: null, kept: false, fix: [] }, fn);
  }

  enter(conn: Conn): Hold | Promise<Hold> {
    return this.section.enter({ conn, accepted: false, changed: false, entry: null, kept: false, fix: [] });
  }

  /** 구간을 쥔 쓰기가 판정받기 전에 — 그 메시지가 적용될 문서가 이 문서이고 살아 있으면 놓을 때까지 붙든다(결론 12) */
  keep(hold: Hold, target: Document): boolean {
    if (target !== this.document || this.document.isDestroyed || this.dead) return false;
    this.document.addDirectConnection();
    hold.kept = true;
    return true;
  }

  leave(hold: Hold): void {
    if (!this.section.leave(hold) || !hold.kept) return;
    hold.kept = false;
    this.document.removeDirectConnection();
  }

  holdOf(conn: Conn): Hold | null {
    const h = this.section.holder;
    return h !== null && h.conn === conn ? h : null;
  }

  rateOf(conn: Conn): RateGate {
    let g = this.rates.get(conn);
    if (!g) {
      g = new RateGate({ perSec: this.cfg.ratePerSec, burst: this.cfg.rateBurst, strikes: this.cfg.rateStrikes, strikeWindowMs: this.cfg.rateStrikeWindowMs }, this.now);
      this.rates.set(conn, g);
    }
    return g;
  }

  countReject(why: string): void {
    this.stats.rejected[why] = (this.stats.rejected[why] ?? 0) + 1;
  }

  reject(conn: Conn, reason: RejectReason, issues?: Issue[]): void {
    this.countReject(reason);
    const sv = Buffer.from(Y.encodeStateVector(this.document)).toString('base64');
    conn.sendStateless(notice({ t: 'reject', reason, seq: this.lastSeq, sv, ...(issues ? { issues: issues.map((i) => ({ code: i.code, path: i.path })) } : {}) }));
  }

  /**
   * 쓰기 메시지를 실제 문서에 적용하기 전에 판정(동기 — 구간 안). 순서: 사전 검사 → 작업용 사본에 통째로 적용 → 쓰기 검증.
   * 검증: 사본에서 새로 생긴 손상만 본다. 관계 끝 손상(dangling-relation · dangling-fk) 가운데 **그 관계를 이 갱신이 건드리지 않은 것**은
   * 각각 유효한 갱신이 합쳐져 생긴 손상이다(엔터티 지움 ‖ 그 엔터티에 관계 이음) — 거부하지 않고 적용 직후 보정한다(§13.1 ‘거부’ 3).
   * 받지 않으면 사본을 실제 문서에서 다시 만든다(실제 문서에는 손대지 않음).
   */
  trial(update: Uint8Array): TrialResult {
    if (incomplete(this.document, update) !== null) return { ok: false, reason: 'incomplete' };
    const base = (this.baseline ??= structureBaseline(this.shadow));
    let changed = false;
    let keys: string[] = [];
    const seen = (): void => { changed = true; };
    const tx = (tr: Y.Transaction): void => { if (tr.origin === ORIGIN.trial) keys = itemKeysOfTransaction(tr); };
    this.shadow.on('update', seen);
    this.shadow.on('afterTransaction', tx);
    try {
      Y.applyUpdate(this.shadow, update, ORIGIN.trial);
    } catch {
      this.rebuildShadow();
      return { ok: false, reason: 'invalid' };
    } finally {
      this.shadow.off('update', seen);
      this.shadow.off('afterTransaction', tx);
    }
    if (hasPending(this.shadow)) { this.rebuildShadow(); return { ok: false, reason: 'incomplete' }; }
    if (!changed) return { ok: true, changed, keys, fix: [] };
    const issues = newIssuesSince(base, this.shadow);
    const fix = new Set<string>();
    const blocking: Issue[] = [];
    for (const i of issues) {
      const rel = /^relations\.([^.]+)\./.exec(i.path)?.[1];
      if ((i.code === 'dangling-relation' || i.code === 'dangling-fk') && rel !== undefined && !keys.includes(rel)) fix.add(rel);
      else blocking.push(i);
    }
    if (blocking.length) { this.rebuildShadow(); return { ok: false, reason: blocking[0]!.code, issues: blocking }; }
    this.baseline = null;
    return { ok: true, changed, keys, fix: [...fix].sort() };
  }

  /**
   * 보정 트랜잭션(§13.1 ‘거부’ 3) — 합쳐져 생긴 참조 손상의 관계를 제자리 지움. grp = 끊어진 끝 엔터티의 지움 grp(같이 되살아나게),
   * 끝 엔터티가 맵에 없으면 새 grp. 서버 출처로 같은 저장 흐름을 지나 user_id = null로 기록된다. 쓰기 구간 안에서 부른다.
   */
  applyFix(rels: readonly string[]): { grp: string; ids: string[] }[] {
    const doc = this.document;
    const byGrp = new Map<string, string[]>();
    doc.transact(() => {
      const ents = entitiesMap(doc), rmap = relationsMap(doc);
      for (const id of rels) {
        const r = rmap.get(id);
        if (!isLive(r)) continue;
        const ends: unknown[] = [r.get('from'), r.get('to')].map((x) => ents.get(String(x)));
        const deadEnd = ends.find((e) => !isLive(e));
        const attrsOk = ends.every((e) => isLive(e));
        if (attrsOk && !this.fkDangling(r)) continue; // 그사이 고쳐졌다
        const grp = (deadEnd instanceof Y.Map ? (deadEnd.get('del') as DelMark | undefined)?.grp : undefined) ?? randomUUID();
        r.set('del', { at: new Date(this.now()).toISOString(), by: 'collab', grp } satisfies DelMark);
        byGrp.set(grp, [...(byGrp.get(grp) ?? []), id]);
      }
    }, ORIGIN.fix);
    const out = [...byGrp].map(([grp, ids]) => ({ grp, ids: ids.sort() }));
    this.stats.fixes += out.reduce((n, g) => n + g.ids.length, 0);
    return out;
  }

  private fkDangling(r: Y.Map<unknown>): boolean {
    const fk = r.get('fk');
    if (!(fk instanceof Y.Map)) return false;
    const ents = entitiesMap(this.document);
    const attrsOf = (e: unknown) => (e instanceof Y.Map && e.get('attrs') instanceof Y.Map ? (e.get('attrs') as Y.Map<unknown>) : null);
    const child = attrsOf(ents.get(String(r.get('to')))), parent = attrsOf(ents.get(String(r.get('from'))));
    let bad = false;
    (fk as Y.Map<unknown>).forEach((p, c) => { if (!child?.has(c) || !parent?.has(String(p))) bad = true; });
    return bad;
  }

  broadcast(n: ServerNotice): void {
    this.document.broadcastStateless(notice(n));
  }

  /** 오늘 첫 저장 직전 상태(daily_first) — 받기로 한 쓰기를 적용하기 직전, 구간 안에서 부른다 */
  markDailyFirst(today: string): void {
    if (this.dailyDay === today) return;
    this.dailyDay = today;
    this.queue.push({ kind: 'checkpoint', cpKind: 'daily_first', label: null, by: null, state: Y.encodeStateAsUpdate(this.document), done: () => undefined });
  }

  // ── 저장 ─────────────────────────────────────────────────────────────────────

  /** 문서에 반영된 갱신 — 동기로 대기열에 넣기만 한다(던지지 않는다 — 결론 13) */
  private onUpdate(update: Uint8Array, origin: unknown): void {
    try {
      const o = origin as { source?: string; connection?: Conn } | null;
      const conn = o && typeof o === 'object' && o.source === 'connection' ? (o.connection ?? null) : null;
      const held = conn === null ? null : this.holdOf(conn);
      const hold = held !== null && held.accepted ? held : null;
      if (conn !== null && hold === null) this.stats.unjudged++;
      if (origin !== ORIGIN.load) {
        Y.applyUpdate(this.shadow, update, ORIGIN.mirror);
        this.baseline = null;
        if (hasPending(this.shadow)) this.drifted();
      }
      const entry: UpdateEntry = { kind: 'update', update, conn: hasPending(this.document) ? null : conn, userId: conn ? conn.context.userId : null, batchId: null, keys: this.lastKeys };
      this.lastKeys = [];
      if (hold !== null) hold.entry = entry;
      this.enqueue(entry);
    } catch (e) {
      console.error('[collab] 갱신 수신 처리 실패', this.name, (e as Error).message);
    }
  }

  /** 서버가 이미 가진 내용의 쓰기 — 앞선 갱신이 저장된 뒤 ACK만 */
  enqueueAck(conn: Conn): void {
    this.enqueue({ kind: 'ack', conn });
  }

  private enqueue(e: Entry): void {
    if (this.dead) return;
    this.queue.push(e);
    this.kick();
  }

  /** 대기열의 갱신 수(저장 안 된 것) */
  get pendingUpdates(): number {
    return this.queue.filter((e) => e.kind === 'update').length;
  }

  private kick(): void {
    if (this.flushing !== null || this.queue.length === 0 || this.retryTimer !== null || this.dead) return;
    // 끝난 뒤 다시 본다 — run의 마지막 검사와 finally 사이에 들어온 항목이 멈춰 있지 않게
    this.flushing = this.run().finally(() => { this.flushing = null; this.kick(); });
  }

  /** 대기열을 차례대로 저장 — 문서마다 한 번에 하나(순번 = 반영 순서). 던지지 않는다 */
  private async run(): Promise<void> {
    while (this.queue.length > 0 && !this.dead) {
      const head = this.queue[0]!;
      if (head.kind === 'checkpoint') {
        try {
          await this.store.insertCheckpoint(this.areaId, this.ver, { seq: this.lastSeq, kind: head.cpKind, label: head.label, by: head.by, state: head.state, schemaVer: SCHEMA_VER });
        } catch (e) {
          if (this.failed(e)) head.done(e as Error);
          return;
        }
        this.queue.shift();
        this.stats.checkpoints++;
        this.checkpointSeq = this.lastSeq;
        this.lastCheckpointAt = this.now();
        this.recovered();
        head.done(this.lastSeq);
        continue;
      }
      let n = 0, rowsN = 0;
      while (n < this.queue.length && this.queue[n]!.kind !== 'checkpoint' && rowsN < MAX_BATCH) {
        if (this.queue[n]!.kind === 'update') rowsN++;
        n++;
      }
      const batch = this.queue.slice(0, n) as (UpdateEntry | AckEntry)[];
      const first = this.lastSeq + 1;
      const rows: UpdateRow[] = [];
      for (const e of batch) if (e.kind === 'update') rows.push({ seq: first + rows.length, userId: e.userId, batchId: e.batchId, update: e.update, keys: e.keys });
      if (rows.length > 0) {
        try {
          await this.store.saveBatch(this.areaId, this.ver, rows);
        } catch (e) {
          this.failed(e);
          return;
        }
        this.lastSeq = first + rows.length - 1;
        this.stats.stored += rows.length;
      }
      this.queue.splice(0, n);
      this.recovered();
      // 저장 ACK — 커밋된 뒤에만
      const per = new Map<Conn, number>();
      for (const e of batch) if (e.conn) per.set(e.conn, (per.get(e.conn) ?? 0) + 1);
      for (const [conn, k] of per) {
        this.stats.acks += k;
        if (this.document.hasConnection(conn)) conn.sendStateless(notice({ t: 'ack', seq: this.lastSeq, n: k }));
      }
    }
    this.maybePeriodic();
  }

  /** 저장 실패 처리 — 다른 쓰기 주인이면 true를 돌려주지 않고 내린다. 그 밖은 순서를 지켜 지수 대기 뒤 다시(ACK 없음). 계속 실패면 조회 전용 */
  private failed(e: unknown): boolean {
    if (seqConflict(e)) {
      this.ownerConflict();
      return true;
    }
    this.flushError = e as Error;
    this.failures++;
    if (this.failures === 1) console.error(`[collab] 저장 실패 — ${this.name}: ${(e as Error).message}(다시 시도, ACK 보류)`);
    this.failingSince ??= this.now();
    const delay = Math.min(this.cfg.retryMaxMs, this.cfg.retryBaseMs * 2 ** Math.min(this.failures - 1, 16));
    this.retryTimer = setTimeout(() => { this.retryTimer = null; this.kick(); }, delay);
    this.retryTimer.unref();
    if (!this.saveFailed && this.now() - this.failingSince >= this.cfg.saveFailMs) {
      this.saveFailed = true;
      this.sweep(todayOf(this.now()));
      this.broadcast({ t: 'save-failed' });
    }
    return false;
  }

  private recovered(): void {
    this.flushError = null;
    this.failures = 0;
    this.failingSince = null;
    if (this.saveFailed) {
      this.saveFailed = false;
      this.sweep(todayOf(this.now()));
    }
  }

  /** 다른 쓰기 주인(결론 10) — 이 문서의 쓰기 · 저장을 멈추고 연결을 owner-conflict로 닫는다(다시 붙으면 DB에서 새로 적재) */
  ownerConflict(): void {
    if (this.dead) return;
    this.dead = true;
    const lost = this.pendingUpdates;
    this.queue.length = 0;
    console.error(`[collab] 쓰기 주인 충돌 — ${this.name} 문서를 내린다(저장 안 된 갱신 ${lost}건은 클라이언트가 다시 보낸다)`);
    this.cancelIdle();
    for (const c of this.connections()) c.close({ code: 4409, reason: 'owner-conflict' });
  }

  /** 지금까지 반영된 갱신이 모두 내구 저장될 때까지. 저장이 실패하고 있으면 던진다 */
  async flush(): Promise<void> {
    for (;;) {
      if (this.dead) return;
      if (this.flushing !== null) await this.flushing;
      if (this.flushError !== null) throw this.flushError;
      if (this.queue.length === 0) return;
      this.kick();
      if (this.flushing === null) throw this.flushError ?? new Error('저장 흐름이 멈춤');
    }
  }

  // ── 체크포인트 ──────────────────────────────────────────────────────────────

  /**
   * periodic(결론 8) — 대기열이 빈 틱에만, 마지막 체크포인트 뒤 checkpointEvery 갱신 또는 checkpointIntervalMs 경과. 저장 흐름을 막지 않는다(기다리지 않음).
   * force = 갱신이 하나라도 있으면(내리기 · 종료 전).
   */
  maybePeriodic(force = false): Promise<void> {
    if (this.dead || this.queue.length > 0 || this.flushError !== null || hasPending(this.document)) return Promise.resolve();
    const since = this.lastSeq - this.checkpointSeq;
    if (since <= 0) return Promise.resolve();
    if (!force && since < this.cfg.checkpointEvery && this.now() - this.lastCheckpointAt < this.cfg.checkpointIntervalMs) return Promise.resolve();
    const seq = this.lastSeq, prev = this.checkpointSeq;
    const state = Y.encodeStateAsUpdate(this.document);
    this.checkpointSeq = seq;
    this.lastCheckpointAt = this.now();
    return this.store.insertCheckpoint(this.areaId, this.ver, { seq, kind: 'periodic', label: null, by: null, state, schemaVer: SCHEMA_VER })
      .then(() => { this.stats.checkpoints++; })
      .catch(() => { if (this.checkpointSeq === seq) this.checkpointSeq = prev; });
  }

  /**
   * 시점 체크포인트(before_import · before_bulk · before_restore · submit · daily_first) — 지금 문서 상태를 대기열 순서대로 그 순번에 남긴다.
   * 호출 경로는 T-P2-301 · 503 · 602(지금은 내부 함수 + 시험). manual(이름 붙이기)은 W2. 저장된 순번을 돌려준다.
   */
  checkpoint(kind: Exclude<ModelCheckpointKind, 'manual' | 'periodic'>, opts: { label?: string | null; by?: string | null } = {}): Promise<number> {
    if (this.dead) return Promise.reject(new Error('문서가 내려가는 중입니다'));
    if (hasPending(this.document)) return Promise.reject(new Error('보류가 남은 문서는 체크포인트를 뜨지 않습니다'));
    return new Promise<number>((resolve, reject) => {
      this.enqueue({
        kind: 'checkpoint', cpKind: kind, label: opts.label ?? null, by: opts.by ?? null, state: Y.encodeStateAsUpdate(this.document),
        done: (r) => (r instanceof Error ? reject(r) : resolve(r)),
      });
    });
  }

  // ── 연결 없는 문서 붙들기 ────────────────────────────────────────────────────

  /** 마지막 연결이 떠난 뒤 unloadIdleMs 동안 붙든다 — 끝나면 unload를 부른다 */
  holdIdle(unload: () => void): void {
    if (this.idleTimer) return;
    this.document.addDirectConnection();
    this.idleTimer = setTimeout(() => {
      this.idleTimer = null;
      this.document.removeDirectConnection();
      this.idleElapsed = true;
      unload();
    }, this.cfg.unloadIdleMs);
    this.idleTimer.unref();
  }

  /** 붙들던 것을 놓는다(새 연결이 붙음 · 종료 · 충돌) */
  cancelIdle(): void {
    this.idleElapsed = false;
    if (!this.idleTimer) return;
    clearTimeout(this.idleTimer);
    this.idleTimer = null;
    this.document.removeDirectConnection();
  }

  // ── 작업용 사본 ─────────────────────────────────────────────────────────────

  private cloneShadow(): void {
    const next = new Y.Doc();
    Y.applyUpdate(next, Y.encodeStateAsUpdate(this.document), ORIGIN.mirror);
    this.shadow.destroy();
    this.shadow = next;
    this.baseline = null;
  }

  private rebuildShadow(): void {
    this.cloneShadow();
  }

  drifted(): void {
    this.stats.drift++;
    this.cloneShadow();
  }
}

export const dayOf = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const todayOf = (ms: number): string => dayOf(new Date(ms));
