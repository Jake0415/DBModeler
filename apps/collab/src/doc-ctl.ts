// 문서(업무 영역 · 버전) 하나의 쓰기 주인(§13.1) — 쓰기 게이트 · 작업용 사본 검증 · 보정 트랜잭션 · 내구 저장 · 저장 ACK · 체크포인트.
// 스파이크 T-P1-14(spikes/collab-pin/src/collab.ts)의 결론을 제품 구조로 옮겼다 — 그대로 복사하지 않고 탐침은 뺐다. 고정(pin/unpin)은 T-P2-602c.
//
//  · 쓰기 구간(결론 1 · 11): 쓰기 메시지마다 beforeSync에서 구간에 들어가 afterHandleMessage에서 놓는다. 구간 안에서는 await · I/O가 없다.
//  · 통째 반영(결론 3): 사전 검사(incomplete) → 작업용 사본에 적용(보류가 남으면 거부) → 쓰기 검증(구조 · 참조 무결성)을 실제 문서에 적용하기 **전에**.
//  · 저장(결론 7 · 10 · 13): document.on('update')는 대기열에 넣기만(던지지 않음). 문서마다 한 줄 흐름 → 한 트랜잭션(갱신 + 항목 변경) → 커밋 뒤 ACK.
//  · 체크포인트(결론 8): periodic은 대기열이 빈 틱에 뜬 상태만, 저장 흐름을 막지 않게. 그 밖 종류는 대기열에 표시를 넣어 순번을 정확히 맞춘다.
import { randomUUID } from 'node:crypto';
import type { Connection, Document } from '@hocuspocus/server';
import * as Y from 'yjs';
import type { Actor, ModelCheckpointKind } from '@neodb/domain';
import {
  SCHEMA_VER, checkpointStats, createDoc, docFromBase, entitiesMap, isLive, isSupportedSchemaVer, itemKeysOfTransaction, newIssuesSince, relationsMap, structureBaseline, toSnapshot,
  type CheckpointStatsValue, type DelMark, type DenyReason, type DocState, type Issue, type RefSource, type RejectDetail, type RejectReason, type ServerNotice, type StructureBaseline,
} from '@neodb/model-doc';
import { subtypeBaseline, subtypeBlock } from './subtype-check.js';
import { snapshotHash } from '@neodb/rules';
import { canEdit } from './access.js';
import type { CollabConfig } from './config.js';
import { hasPending, incomplete } from './complete.js';
import { RateGate } from './rate.js';
import { moveTouchedEntities } from './move-hold.js';
import { newRefAreas, refWants, type RefWant } from './ref-source.js';
import { WriteSection, type SectionStats } from './section.js';
import { asContent } from './send-gate.js';
import type { SecAuditOf, Store, UpdateRow } from './store.js';
import { AreaClosedError } from './area-state.js';
import { secChangesOfTransaction, type SecChange } from './sec-audit.js';
import { TypeRetiredError, typeAbsOf, typeUseKey, typeUsesOfTransaction, type TypeUse } from './type-guard.js';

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
  /** 등록 전 재판정을 통과한 문서 인스턴스(수정 3 TP2403R2-01) — 등록 · 메시지 처리 때 같은 인스턴스인지 본다. 재판정 전에는 없음 */
  doc?: Document;
  /** 이 연결이 열람 확인을 받은 review 회차(DocCtl.reviewEpoch) — 다르면 메시지 처리 전에 다시 판정(TP2602c-R1-01 · 02) */
  reviewOk?: number;
  /** 접속 때 읽은 영역이 삭제(30일 보관) 상태(T-P6-405) — 적재할 때 DocCtl.deleted로 옮긴다 */
  deleted?: boolean;
  /** 접속 때 읽은 영역이 사용 중지 상태(T-P6-407 · D-194 ①) — 적재할 때 DocCtl.off로 옮긴다 */
  off?: boolean;
}
export type Conn = Connection<Ctx>;

/** 서버가 문서에 직접 쓰는 트랜잭션의 출처 — 보정(fix) · 적재(load) · 작업용 사본(trial · mirror) */
export const ORIGIN = { load: 'collab:load', fix: 'collab:fix', trial: 'collab:trial', mirror: 'collab:mirror', server: 'collab:server', batch: 'collab:batch' } as const;

/** group = 같은 커밋에 함께 들어가야 하는 갱신 묶음(사용자 갱신 + 그 보정) — 저장 묶음을 나눌 때 가르지 않는다 */
type UpdateEntry = { kind: 'update'; update: Uint8Array; conn: Conn | null; userId: string | null; batchId: string | null; keys: string[]; sec?: SecAuditOf; types?: string[]; group?: number };
type AckEntry = { kind: 'ack'; conn: Conn };
/** p = 진행 중인 넣기(기한을 넘겨도 끝날 때까지 이것을 기다린다 — 다시 시도가 새 쿼리를 열어 공유 풀을 점유하지 않게, 수정 3 TP2403R2-02) */
type CheckpointEntry = { kind: 'checkpoint'; cpKind: ModelCheckpointKind; label: string | null; by: string | null; state: Uint8Array; stats: CheckpointStatsValue | null; done: (seq: number | Error) => void; p?: Promise<Error | null> };
type Entry = UpdateEntry | AckEntry | CheckpointEntry;

/**
 * 쓰기 구간을 쥔 것 — 쓰기 메시지 하나(conn) 또는 서버 쪽 일(conn = null).
 * accepted = 판정 통과 · changed = 작업용 사본이 바뀜 · entry = 실제 문서에 반영돼 대기열에 넣은 갱신 · kept = 문서를 붙듦 · fix = 보정할 관계 id
 */
export interface Hold { conn: Conn | null; accepted: boolean; changed: boolean; entry: UpdateEntry | null; kept: boolean; fix: string[] }

/**
 * 고정 정보(T-P2-602c · D-040 ①) — source memory = collab이 고정하고 API가 아직 DB 칸을 쓰지 않음(짧은 구간 · 메모리 만료로 스스로 풂),
 * db = model_versions 고정 칸이 근거(만료 정리 · NOTIFY로 풀림)
 */
export interface FreezeInfo { key: string; seq: number; at: string; hash: string; by: string; source: 'memory' | 'db' }
export type PinOutcome = { ok: true; seq: number; at: string; hash: string } | { ok: false; reason: 'frozen_other_key' | 'not_edit' };
export type UnpinOutcome = { ok: true; seq: number; at: string } | { ok: false; reason: 'not_frozen' | 'key_mismatch' };

/**
 * 문서 상태의 문 — state ≠ edit이면 모두 조회 전용. 고정(pin) 중에는 편집 권한이 있어도 쓰기를 frozen으로 거부(T-P2-602c).
 * review 결재선 아닌 연결 끊기는 freeze/service.ts(NOTIFY 반응)가 한다.
 */
export interface VersionGate {
  readonly state: DocState;
  readonly frozen: FreezeInfo | null;
  setState(state: DocState): Promise<void>;
  pin(key: string, by: string): Promise<PinOutcome>;
  unpin(key: string): Promise<UnpinOutcome>;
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
/** 문서 내용(항목 id)을 담은 서버 알림 — broadcastContent로만 방송한다(F-553) */
export type ContentNotice = Extract<ServerNotice, { t: 'fixed' }>;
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
  /** wants = 막는 문제가 모두 참조 사본의 원본 새 판 갱신이다 — 이 원본을 읽어 다시 판정하면 받을 수도 있다(T-P3-041) */
  | { ok: false; reason: RejectReason; issues?: Issue[]; wants?: RefWant[]; detail?: RejectDetail; areas?: string[]; types?: string[] };
// types = F-1176 이 갱신이 새로 쓰는 타입 중 상태를 모르는 것 — 읽어(Store.retiredTypes) 다시 판정하라
// areas = D-175 새 참조 사본의 원본 영역 — 그 시스템을 읽어(Store.areaSystems) 다시 판정하라(같은 시스템 판정의 근거)

/** D-175 같은 시스템이 아닌(또는 확인할 수 없는) 새 참조 사본 — 설정 켬의 새 참조 거부와 같은 코드(ref-modified) */
const crossSystemIssue = (id: string): Issue => ({ code: 'ref-modified', path: `entities.${id}`, message: '참조 사본은 같은 시스템 영역의 엔터티만 가리킬 수 있습니다' });

export class DocCtl implements VersionGate {
  state: DocState;
  lastSeq = 0;
  /** 첫 동기화 응답 뒤 반영 순번 알림을 받은 연결 — announceSeq는 이 연결에만(TP2406s-01) */
  private readonly seqReady = new WeakSet<Conn>();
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
  /** 삭제(30일 보관) 영역(T-P6-405 · D-190) — 모든 연결 조회 전용. 열기 경로(server.ts)가 DB에서 읽어 맞춘다 — 연결 재판정은 풀지 못한다 */
  deleted = false;
  /** 사용 중지 영역(T-P6-407 · D-194 ① — 목업 · domain areaOpenNotice('off')와 같이 조회 전용). deleted와 같이 DB가 근거 — 연결 재판정은 풀지 못한다 */
  off = false;
  /** 확정 신청 고정(T-P2-602c) — 있으면 쓰기를 frozen으로 거부 */
  frozen: FreezeInfo | null = null;
  /** review로 바뀔 때마다 1씩 — 연결의 열람 확인(Ctx.reviewOk)이 이 값과 같아야 review 문서의 메시지를 처리한다 */
  reviewEpoch = 0;
  /** 고정을 시작했지만 아직 순번 · 해시를 만들지 못함(대기열 저장 중) — 이 동안에도 쓰기는 frozen으로 거부 */
  freezing: string | null = null;
  private pinning: { key: string; p: Promise<PinOutcome> } | null = null;
  /** T-P5-103 영역 이동 중 막기 — 바뀐 항목 키 가운데 막힌 것이 있으면 참(서버가 MoveHolds로 붙인다). 없으면 막지 않는다 */
  moveGuard: ((keys: readonly string[]) => boolean) | null = null;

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
  /** 마지막 트랜잭션이 바꾼 보안 칸(T-P5-407 F-1688 — 사용자 갱신이면 저장과 함께 감사) */
  private lastSec: SecChange[] = [];
  /** 마지막 트랜잭션이 새로 쓴 논리 타입 축약(F-1176) — 사람의 갱신이면 저장 트랜잭션이 중지 여부를 잠가 다시 본다 */
  private lastTypes: string[] = [];
  private readonly section = new WriteSection<Hold>(this.stats.serial);
  private readonly rates = new WeakMap<object, RateGate>();
  /** 보정이 따르는 쓰기 — 사용자 갱신 · 보정 갱신을 모았다가 unstage에서 한 묶음(같은 커밋 · 연속 seq)으로 대기열에 넣는다 */
  private staging: UpdateEntry[] | null = null;
  private nextGroup = 1;
  /** 진행 중인 저장 시도 — 끝날 때까지 같은 묶음으로 기다린다(멈춘 저장 위에 새 저장을 겹쳐 보내지 않음) */
  /**
   * 진행 중인 저장 시도 — 커밋 결과가 확정될 때까지 **최초 묶음의 순번 범위 · 바이트를 그대로** 둔다(수정 2 TP2403-R1-05). 새 갱신은 다음 묶음.
   * phase: pending = 저장 결과를 기다림 · verify = 오류로 끝나 커밋 여부를 DB에서 확인해야 함 · retry = 커밋되지 않음이 확인돼 같은 묶음을 다시 보냄
   */
  private attempt: {
    first: number; n: number; rows: UpdateRow[]; phase: 'pending' | 'verify' | 'retry'; p: Promise<Error | null> | null; err: Error | null; at: number;
    /** 진행 중인 확인 조회 — 기한을 넘겨도 끝날 때까지 이것을 다시 기다린다(새 조회를 열지 않는다 · 수정 3 TP2403R2-02) */
    v: Promise<{ seq: number; update: Buffer }[] | Error> | null;
  } | null = null;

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
    // F-495: 적재는 풀 공통 기한이 아니라 적재 기한 안에서 시도마다 기한 · 문장 취소면 다시
    const opt = { timeoutMs: this.cfg.loadTimeoutMs, attemptMs: this.cfg.dbStatementTimeoutMs };
    let { cp, ups } = await this.store.load(this.areaId, this.ver, opt);
    if (!cp && ups.length === 0) {
      // 새 작업 버전(T-P2-602c 할 일 6 — 605가 확정 때 ver + 1 행을 만든다): 직전 확정본 스냅샷 본문으로 시작한다. 없으면(첫 버전) createDoc(meta)
      const meta = { systemCode: this.systemCode, area: this.areaId, ver: this.ver };
      const base = this.state === 'edit' ? await this.store.baseSnapshot(this.areaId, this.ver) : null;
      let fresh: Y.Doc;
      try {
        fresh = base ? docFromBase(base, meta) : createDoc(meta);
      } catch (e) {
        throw { reason: 'load-failed', detail: `직전 확정본으로 새 버전을 시작할 수 없음 — ${(e as Error).message}` }; // 체크포인트를 남기지 않는다(TP2602c-03)
      }
      await this.store.insertCheckpoint(this.areaId, this.ver, { seq: 0, kind: 'periodic', label: null, by: null, state: Y.encodeStateAsUpdate(fresh), schemaVer: SCHEMA_VER });
      fresh.destroy();
      ({ cp, ups } = await this.store.load(this.areaId, this.ver, opt));
    }
    if (cp && !isSupportedSchemaVer(cp.schemaVer)) throw { reason: 'load-failed', detail: `schema_ver ${cp.schemaVer}` };
    const doc = this.document;
    // F-420: 하나씩 적용하면 갱신 수에 제곱으로 느려진다 — 체크포인트 + 갱신을 먼저 합쳐 한 번에(api loadDoc과 같은 방식)
    const merged = replayUpdate(cp?.state ?? null, ups.map((u) => u.update));
    if (merged) doc.transact(() => { Y.applyUpdate(doc, merged); }, ORIGIN.load);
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
    this.document.on('afterTransaction', (tr: Y.Transaction) => { this.lastKeys = itemKeysOfTransaction(tr); this.lastSec = secChangesOfTransaction(tr, { trustRefCopies: this.cfg.checkNewRefs === true }); this.lastTypes = typeAbsOf(typeUsesOfTransaction(tr)); });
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

  /** 이 연결이 지금 쓸 수 없으면 이유(쓸 수 있으면 null) — 메모리 판정(권한 영향 ③ ④). 편집 권한이 있는데 고정 중이면 frozen */
  blockReason(ctx: Ctx, today: string): 'read-only' | 'frozen' | null {
    if (this.dead || this.shuttingDown || this.saveFailed || this.deleted || this.off) return 'read-only';
    if (!canEdit(ctx.actor, { systemCode: this.systemCode, state: this.state }, today)) return 'read-only';
    return this.isFrozen ? 'frozen' : null;
  }

  // ── 읽기 문 · 서버가 닫은 연결(TP2602c-01) ──────────────────────────────────

  private reads: { p: Promise<void>; n: number; open: () => void } | null = null;
  private readonly closed = new WeakMap<object, string>();

  /** 열람 판정 중이면 끝날 때까지 기다릴 약속 — 메시지 처리(읽기 포함) 전에 기다린다(server.ts beforeHandleMessage) */
  get readGate(): Promise<void> | null { return this.reads?.p ?? null; }

  /** 읽기 문을 닫는다(review 전환 판정 동안) — 돌려준 함수로 연다. 겹쳐 닫으면 모두 열 때 열린다 */
  blockReads(): () => void {
    if (this.reads) this.reads.n++;
    else { let open!: () => void; const p = new Promise<void>((r) => { open = r; }); this.reads = { p, n: 1, open }; }
    const r = this.reads;
    let done = false;
    return () => {
      if (done) return;
      done = true;
      if (--r.n === 0) { if (this.reads === r) this.reads = null; r.open(); }
    };
  }

  /**
   * 서버가 연결을 닫는다 — 닫는 중에 이미 받은 메시지가 처리되지 않게 사유를 남기고(closedReason — 처음 것) 조회 전용으로 둔다
   * (쓰기 판정 직후 Hocuspocus가 반영하기 전에 닫혀도 반영하지 않게 — TP3013-02)
   */
  closeConn(c: Conn, code: number, reason: DenyReason): void {
    if (!this.closed.has(c)) this.closed.set(c, reason);
    c.readOnly = true;
    c.close({ code, reason });
  }

  closedReason(c: Conn): DenyReason | null {
    return (this.closed.get(c) as DenyReason | undefined) ?? null;
  }

  /** 고정 중(고정 시작 ~ 해제) */
  get isFrozen(): boolean { return this.frozen !== null || this.freezing !== null; }

  connections(): Conn[] {
    return this.document.getConnections() as Conn[];
  }

  /** 접속 중인 사람 id(중복 없음) */
  userIds(): string[] {
    return [...new Set(this.connections().map((c) => c.context.userId))];
  }

  /** 붙은 모든 연결의 조회 전용 여부를 지금 상태로 — 바뀐 연결에는 state 알림(all = 상태 · 고정이 바뀌어 모든 연결에) */
  sweep(today: string, all = false): void {
    for (const c of this.connections()) {
      const ro = this.blockReason(c.context, today) !== null;
      if (c.readOnly !== ro || all) {
        c.readOnly = ro;
        c.sendStateless(notice(this.stateNotice(c)));
      }
    }
  }

  /**
   * 영역 정리 상태를 DB 값으로 맞춘다(T-P6-407 · D-194 ② — 알림 · 쓰기 때 다시 읽은 값). null = 영역 행 없음(영구 삭제) → 조회 전용.
   * 바뀌었으면 붙은 연결의 조회 전용을 다시 판정해 바뀐 연결에 state 알림을 보내고 true
   */
  applyAreaState(s: { off: boolean; deleted: boolean } | null, today = todayOf(this.now())): boolean {
    const off = s ? s.off : true;
    const deleted = s ? s.deleted : true;
    if (this.off === off && this.deleted === deleted) return false;
    this.off = off;
    this.deleted = deleted;
    // 정리 이유(areaClosed)가 바뀌었으므로 조회 전용이 그대로인 연결에도 알린다(F-1837 · BH-model-035)
    this.sweep(today, true);
    return true;
  }

  /** 영역 정리 이유(F-1837) — 삭제(영구 삭제 포함)가 먼저, 그다음 사용 중지(시스템 정리 포함). 정리 아님이면 undefined */
  get areaClosedWhy(): 'off' | 'deleted' | undefined {
    return this.deleted ? 'deleted' : this.off ? 'off' : undefined;
  }

  stateNotice(c: Conn): ServerNotice {
    const closed = this.areaClosedWhy;
    return { t: 'state', state: this.state, readOnly: c.readOnly, frozen: this.isFrozen, ...(closed ? { areaClosed: closed } : {}) };
  }

  /**
   * 버전 상태를 바꾼다(DB 값으로 맞춤 · NOTIFY review · edit · confirmed) — 쓰기 구간 안에서: 판정과 적용 사이에 문이 바뀌지 않는다.
   * edit가 아니면 고정 칸은 비어 있다(0009 model_versions_freeze_edit_ck) — 메모리 고정도 버린다.
   */
  async setState(state: DocState, today = todayOf(this.now())): Promise<void> {
    if (state === this.state && (state === 'edit' || this.frozen === null)) return;
    await this.door(() => {
      if (state === 'review' && this.state !== 'review') this.reviewEpoch++; // 새 결재 중 — 연결마다 열람 확인을 다시 받는다(TP2602c-R1-01 · 02)
      this.state = state;
      if (state !== 'edit') this.frozen = null;
      this.sweep(today, true);
    });
  }

  /**
   * 확정 신청 고정(§13.1 ① · D-040 ①) — 쓰기 구간 안에서 고정 표시(이후 쓰기 = frozen 거부) → 저장 대기열을 끝까지 내구 저장 →
   * 고정 순번 = 마지막 내구 순번 · 해시 = 그 순번 문서의 snapshotHash(toSnapshot) → submit 체크포인트(label = key). 같은 key는 같은 답(멱등).
   * 서버 묶음 중이면 묶음이 끝난 뒤에 고정한다(쓰기 문). 저장이 실패하면 고정을 풀고 던진다(RPC는 503 — API가 다시 시도).
   */
  async pin(key: string, by: string, today = todayOf(this.now()), pendingMove?: () => Promise<boolean>): Promise<PinOutcome> {
    if (this.frozen) return this.frozen.key === key ? pinned(this.frozen) : { ok: false, reason: 'frozen_other_key' };
    if (this.pinning) return this.pinning.key === key ? this.pinning.p : { ok: false, reason: 'frozen_other_key' };
    if (this.state !== 'edit') return { ok: false, reason: 'not_edit' };
    if (this.dead) throw new Error('문서가 내려가는 중입니다');
    const p = this.doPin(key, by, today, pendingMove);
    this.pinning = { key, p };
    try {
      return await p;
    } finally {
      if (this.pinning?.p === p) this.pinning = null;
    }
  }

  private async doPin(key: string, by: string, today: string, pendingMove?: () => Promise<boolean>): Promise<PinOutcome> {
    // 묶음 중이면 끝난 뒤(잠금 순서 — 묶음 쓰기 문 → 쓰기 구간). 문이 열린 것과 고정 표시를 같은 구간 안에서 확인한다
    for (;;) {
      for (let g = this.writeGate; g !== null; g = this.writeGate) await g;
      const r = await this.door((): 'busy' | 'not_edit' | 'ok' => {
        if (this.gate !== null) return 'busy';
        if (this.state !== 'edit') return 'not_edit';
        this.freezing = key;
        this.sweep(today, true);
        return 'ok';
      });
      if (r === 'not_edit') return { ok: false, reason: 'not_edit' };
      if (r === 'ok') break;
    }
    try {
      // 앞선 빼기 묶음이 쓰기 문을 놓았고 새 빼기는 freezing에서 막힌다.
      if (await pendingMove?.()) return { ok: false, reason: 'not_edit' };
      await this.flush();
      if (this.dead) throw new Error('문서가 내려가는 중입니다');
      const seq = this.lastSeq;
      const hash = snapshotHash(toSnapshot(this.document));
      const cpSeq = await this.checkpoint('submit', { label: key, by });
      if (cpSeq !== seq) throw new Error(`고정 중 순번이 바뀜(${seq} → ${cpSeq})`);
      const info: FreezeInfo = { key, seq, at: new Date(this.now()).toISOString(), hash, by, source: 'memory' };
      // 그사이 DB 칸(같은 key)을 이미 받아 들였으면 그것을 따른다
      if (this.frozen === null) this.frozen = info;
      this.freezing = null;
      return this.frozen.key === key ? pinned(this.frozen) : { ok: false, reason: 'frozen_other_key' };
    } finally {
      if (this.freezing === key) await this.door(() => { this.freezing = null; this.sweep(today, true); });
    }
  }

  /** 고정 해제(§13.1 ③) — 같은 key만. 진행 중인 같은 key 고정은 끝나기를 기다린 뒤 푼다(시간 초과 뒤 cancelled). 쓰기 재개 + 모든 연결에 frozen:false */
  async unpin(key: string, today = todayOf(this.now())): Promise<UnpinOutcome> {
    if (this.pinning && this.pinning.key === key) await this.pinning.p.catch(() => undefined);
    const f = this.frozen;
    if (!f) return { ok: false, reason: 'not_frozen' };
    if (f.key !== key) return { ok: false, reason: 'key_mismatch' };
    await this.door(() => { if (this.frozen?.key === key) { this.frozen = null; this.sweep(today, true); } });
    return { ok: true, seq: f.seq, at: new Date(this.now()).toISOString() };
  }

  /** DB 고정 칸으로 맞춘다(적재 · NOTIFY · 만료) — null이면 고정 없음. 바뀌었으면 참 */
  async setFreeze(info: FreezeInfo | null, today = todayOf(this.now())): Promise<boolean> {
    return this.door(() => {
      const cur = this.frozen;
      if (cur === null && info === null) return false;
      if (cur && info && cur.key === info.key && cur.seq === info.seq && cur.hash === info.hash && cur.source === info.source) return false;
      const was = this.isFrozen;
      this.frozen = info;
      if (this.isFrozen !== was) this.sweep(today, true);
      return true;
    });
  }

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

  reject(conn: Conn, reason: RejectReason, issues?: Issue[], detail?: RejectDetail): void {
    this.countReject(reason);
    const sv = Buffer.from(Y.encodeStateVector(this.document)).toString('base64');
    conn.sendStateless(notice({ t: 'reject', reason, seq: this.lastSeq, sv, ...(issues ? { issues: issues.map((i) => ({ code: i.code, path: i.path })) } : {}), ...(detail ? { detail } : {}) }));
  }

  /**
   * 쓰기 메시지를 실제 문서에 적용하기 전에 판정(동기 — 구간 안). 순서: 사전 검사 → 작업용 사본에 통째로 적용 → 쓰기 검증.
   * 검증: 사본에서 새로 생긴 손상만 본다. 관계 끝 손상(dangling-relation · dangling-fk) 가운데 **그 관계를 이 갱신이 건드리지 않은 것**은
   * 각각 유효한 갱신이 합쳐져 생긴 손상이다(엔터티 지움 ‖ 그 엔터티에 관계 이음) — 거부하지 않고 적용 직후 보정한다(§13.1 ‘거부’ 3).
   * 받지 않으면 사본을 실제 문서에서 다시 만든다(실제 문서에는 손대지 않음).
   * refSources = 서버가 원본 확정본에서 읽은 원본(T-P3-041) — 이것과 같은 참조 사본 갱신만 통과. 없으면 거부하면서 읽을 원본(wants)을 알려 준다.
   */
  trial(update: Uint8Array, refSources?: readonly RefSource[], areaSystems?: ReadonlyMap<string, string>, typeRetired?: ReadonlyMap<string, boolean>): TrialResult {
    if (incomplete(this.document, update) !== null) return { ok: false, reason: 'incomplete' };
    const base = (this.baseline ??= structureBaseline(this.shadow));
    subtypeBaseline(base, this.shadow); // 수정 1 TP5403-06 — 갱신 전 서브타입 정의 문제(기준선마다 한 번)
    let changed = false;
    let keys: string[] = [];
    let touched: string[] = [];
    let uses: TypeUse[] = [];
    const seen = (): void => { changed = true; };
    const tx = (tr: Y.Transaction): void => {
      if (tr.origin !== ORIGIN.trial) return;
      keys = itemKeysOfTransaction(tr);
      uses = typeUsesOfTransaction(tr); // F-1176 새로 쓰는 타입
      if (this.moveGuard) touched = moveTouchedEntities(tr, keys); // TP5103-03 좌표 · 관계 끝의 엔터티
    };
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
    // T-P5-103 영역 이동 중인 엔터티(속성 · 관계 포함)를 건드린 쓰기는 받지 않는다(move-hold.ts) — 항목 키 + 좌표 · 관계 끝의 엔터티(수정 1 TP5103-03)
    if (this.moveGuard?.(touched.length ? [...keys, ...touched] : keys)) { this.rebuildShadow(); return { ok: false, reason: 'moving' }; }
    // D-175(951 P5A-2) 새 참조 사본의 원본 시스템 = 이 문서의 시스템 — 권한 규칙이라 설정(COLLAB_CHECK_NEW_REFS)과 상관없이 늘 본다.
    // 근거(areaSystems = 원본 영역 → 시스템, 지운 영역 없음)가 없으면 읽을 영역을 알려 주고, 모르는 영역 · 형식이 틀린 영역은 같은 시스템이라 볼 수 없어 거부한다
    const fresh = newRefAreas(base, this.shadow);
    if (fresh.length > 0) {
      const ask = [...new Set(fresh.flatMap((f) => (f.area === null ? [] : [f.area])))];
      if (!areaSystems && ask.length > 0) { this.rebuildShadow(); return { ok: false, reason: 'ref-modified', areas: ask }; }
      const cross = fresh.filter((f) => f.area === null || areaSystems?.get(f.area.toLowerCase()) !== this.systemCode);
      if (cross.length > 0) { this.rebuildShadow(); return { ok: false, reason: 'ref-modified', issues: cross.map((f) => crossSystemIssue(f.id)) }; }
    }
    // T-P5-103 새 참조 사본(참조 가져오기)은 서버가 읽은 원본 확정본과 같을 때만(newRefs — 설정 COLLAB_CHECK_NEW_REFS) — 근거는 wants → refSources로 다시 판정
    const issues = newIssuesSince(base, this.shadow, { refSources, newRefs: this.cfg.checkNewRefs === true });
    const fix = new Set<string>();
    const blocking: Issue[] = [];
    for (const i of issues) {
      const rel = /^relations\.([^.]+)\./.exec(i.path)?.[1];
      if ((i.code === 'dangling-relation' || i.code === 'dangling-fk') && rel !== undefined && !keys.includes(rel)) fix.add(rel);
      else blocking.push(i);
    }
    if (blocking.length) {
      const wants = refSources ? [] : refWants(base, this.shadow, blocking); // 사본을 다시 만들기 전에
      this.rebuildShadow();
      return { ok: false, reason: blocking[0]!.code, issues: blocking, ...(wants.length ? { wants } : {}) };
    }
    // T-P5-403 서브타입 칸을 바꾼 갱신 — 하위 목록 · 전략 전제(rules subtypeSaveBlock)를 어기면 MODEL_SUBTYPE_INVALID(detail entityId · reason)
    const sub = subtypeBlock(base, this.shadow);
    if (sub) {
      this.rebuildShadow();
      return { ok: false, reason: 'MODEL_SUBTYPE_INVALID', detail: { entityId: sub.entityId, reason: sub.reason } };
    }
    // F-1176 사용 중지한 타입을 새로 쓰는 갱신 — api 타입 중지 거절과 같은 CONFLICT_STATE · reason retired. 상태를 모르는 타입이 있으면 읽고 다시 판정
    if (uses.length > 0) {
      const unknown = typeAbsOf(uses).filter((ab) => !typeRetired?.has(ab));
      if (unknown.length > 0) { this.rebuildShadow(); return { ok: false, reason: 'CONFLICT_STATE', types: unknown }; }
      const bad = uses.find((u) => typeRetired?.get(typeUseKey(u)) === true); // type 칸 · dom 칸(수정 1 TP6G7B-02)
      if (bad) { this.rebuildShadow(); return { ok: false, reason: 'CONFLICT_STATE', detail: { entityId: bad.entityId, reason: 'retired' } }; }
    }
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
        const endsOk = ends.every((e) => isLive(e));
        const fk = endsOk ? this.fkProblem(r) : { bad: false, grp: undefined };
        if (endsOk && !fk.bad) continue; // 그사이 고쳐졌다
        const grp = (deadEnd instanceof Y.Map ? (deadEnd.get('del') as DelMark | undefined)?.grp : undefined) ?? fk.grp ?? randomUUID();
        r.set('del', { at: new Date(this.now()).toISOString(), by: 'collab', grp } satisfies DelMark);
        byGrp.set(grp, [...(byGrp.get(grp) ?? []), id]);
      }
    }, ORIGIN.fix);
    const out = [...byGrp].map(([grp, ids]) => ({ grp, ids: ids.sort() }));
    this.stats.fixes += out.reduce((n, g) => n + g.ids.length, 0);
    return out;
  }

  /**
   * FK 짝이 살아 있지 않은 속성을 가리키는가 — 검증(model-doc checkStructure)과 같은 기준(수정 1 TP2403-03: 맵에 없음 또는 제자리 지움).
   * grp = 끊어진 끝 속성의 지움 grp(있으면 — 그 속성을 되살리면 관계도 함께 되살아나게)
   */
  private fkProblem(r: Y.Map<unknown>): { bad: boolean; grp: string | undefined } {
    const fk = r.get('fk');
    if (!(fk instanceof Y.Map)) return { bad: false, grp: undefined };
    const ents = entitiesMap(this.document);
    const attrsOf = (e: unknown) => (e instanceof Y.Map && e.get('attrs') instanceof Y.Map ? (e.get('attrs') as Y.Map<unknown>) : null);
    const child = attrsOf(ents.get(String(r.get('to')))), parent = attrsOf(ents.get(String(r.get('from'))));
    let bad = false;
    let grp: string | undefined;
    const check = (a: unknown): void => {
      if (isLive(a)) return;
      bad = true;
      grp ??= a instanceof Y.Map ? (a.get('del') as DelMark | undefined)?.grp : undefined;
    };
    (fk as Y.Map<unknown>).forEach((p, c) => { check(child?.get(c)); check(parent?.get(String(p))); });
    return { bad, grp };
  }

  /**
   * 반영 순번 알림 방송(T-P2-406s) — 쌓인 Y 갱신 방송(flushDelay 묶음)을 먼저 내보낸 뒤 seq 알림. 같은 WS 순서라 받는 쪽은 ‘Y 갱신 → seq’로 받는다.
   * 내용 알림처럼 보내는 문을 지난다(asContent) — 닫은 연결 · 문서에서 떨어진 연결은 버리고, 열람 판정 중이면 앞의 내용과 함께 순서대로 붙든다.
   * 첫 동기화 응답(SyncStep2)이 송신 큐에 들어간 연결에만(TP2406s-01) — 등록 뒤 첫 동기화 전 연결은 등록 전 방송분을 아직 못 받았다. 그 연결의 첫 seq는 sendSeq.
   */
  announceSeq(): void {
    this.document.flush();
    const n = notice({ t: 'seq', seq: this.lastSeq });
    for (const c of this.connections()) if (this.seqReady.has(c) && this.closedReason(c) === null) asContent(() => c.sendStateless(n));
  }

  /** 반영 순번 알림을 그 연결에만(첫 동기화 응답 직후) — 이 뒤로 그 연결은 announceSeq를 받는다. 서버가 닫은 연결(review-hidden 등)에는 보내지 않는다 */
  sendSeq(c: Conn): void {
    if (this.closedReason(c) !== null) return;
    this.seqReady.add(c);
    this.document.flush();
    const n = notice({ t: 'seq', seq: this.lastSeq });
    asContent(() => c.sendStateless(n));
  }

  /** 내용 없는 알림 방송(save-failed · batch 등) — 문서 내용을 담는 알림은 broadcastContent로(F-553) */
  broadcast(n: Exclude<ServerNotice, ContentNotice>): void {
    this.document.broadcastStateless(notice(n));
  }

  /** 문서 내용(항목 id)을 담은 알림 방송 — 보내는 문(send-gate)이 연결마다 열람 판정을 거친다(F-553 · TP2602c-R3-01) */
  broadcastContent(n: ContentNotice): void {
    asContent(() => this.document.broadcastStateless(notice(n)));
  }

  /** 오늘 첫 저장 직전 상태(daily_first) — 받기로 한 쓰기를 적용하기 직전, 구간 안에서 부른다 */
  markDailyFirst(today: string): void {
    if (this.dailyDay === today) return;
    this.dailyDay = today;
    this.queue.push({ kind: 'checkpoint', cpKind: 'daily_first', label: null, by: null, state: Y.encodeStateAsUpdate(this.document), stats: checkpointStats(this.document), done: () => undefined });
  }

  // ── 저장 ─────────────────────────────────────────────────────────────────────

  /** 문서에 반영된 갱신 — 동기로 대기열에 넣기만 한다(던지지 않는다 — 결론 13) */
  private onUpdate(update: Uint8Array, origin: unknown): void {
    try {
      // 서버 묶음(T-P2-403b) — 묶음 트랜잭션이 이미 내구 저장했다. 대기열에 다시 넣지 않고 작업용 사본만 맞춘다(순번은 applyBatch가 앞당김).
      // 보안 감사도 묶음 거래가 이미 남겼다(batch/tx.ts — 수정 1 TP5407-02) — 여기 모은 lastSec은 버린다
      if (origin === ORIGIN.batch) {
        Y.applyUpdate(this.shadow, update, ORIGIN.mirror);
        this.baseline = null;
        this.lastKeys = [];
        this.lastSec = [];
        this.lastTypes = [];
        if (hasPending(this.shadow)) this.drifted();
        return;
      }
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
      // 사람의 갱신이 바꾼 보안 칸만 감사(서버 보정 · 적재는 사람의 직접 지정이 아님)
      if (conn !== null && this.lastSec.length > 0) entry.sec = { changes: this.lastSec, actor: { id: conn.context.actor.id, name: conn.context.actor.name }, sysCode: this.systemCode };
      if (conn !== null && this.lastTypes.length > 0) entry.types = this.lastTypes; // F-1176 사람의 갱신이 새로 쓴 타입 — 저장 트랜잭션이 잠가 다시 본다
      this.lastKeys = [];
      this.lastSec = [];
      this.lastTypes = [];
      if (hold !== null) hold.entry = entry;
      if (this.staging !== null) this.staging.push(entry);
      else this.enqueue(entry);
    } catch (e) {
      console.error('[collab] 갱신 수신 처리 실패', this.name, (e as Error).message);
    }
  }

  /** 보정이 따르는 쓰기를 받기로 했다(구간 안, 적용 전) — 그 쓰기와 보정 갱신을 모은다 */
  stage(): void {
    this.staging ??= [];
  }

  /** 모은 갱신을 한 묶음으로 대기열에 넣는다(afterHandleMessage — 보정 뒤, 던져도 finally에서) */
  unstage(): void {
    const g = this.staging;
    this.staging = null;
    if (!g || g.length === 0) return;
    const group = this.nextGroup++;
    for (const e of g) e.group = group;
    this.queue.push(...g);
    this.kick();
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
        const at = this.now();
        head.p ??= this.store.insertCheckpoint(this.areaId, this.ver, { seq: this.lastSeq, kind: head.cpKind, label: head.label, by: head.by, state: head.state, schemaVer: SCHEMA_VER, stats: head.stats })
          .then(() => null, (e: unknown) => e as Error);
        const r = await settle(head.p, this.cfg.saveOpTimeoutMs);
        if (r.done) head.p = undefined; // 끝난 시도만 버린다 — 멈춘 시도는 다음에 같은 것을 기다린다
        if (!r.done || r.value !== null) {
          if (!r.done) this.failingSince ??= at;
          this.failed(r.done ? r.value! : new Error(`체크포인트 저장이 ${this.cfg.saveOpTimeoutMs}ms 안에 끝나지 않음`));
          return;
        }
        this.queue.shift();
        this.stats.checkpoints++;
        this.checkpointSeq = this.lastSeq;
        this.lastCheckpointAt = this.now();
        this.recovered();
        head.done(this.lastSeq);
        this.savedHook();
        continue;
      }
      // 진행 중인 시도가 있으면 그 묶음 그대로(대기열 앞은 성공 전까지 바뀌지 않는다)
      let n: number;
      if (this.attempt) n = this.attempt.n;
      else {
        n = 0;
        let rowsN = 0;
        const groupOf = (i: number) => { const e = this.queue[i]; return e && e.kind === 'update' ? e.group : undefined; };
        while (n < this.queue.length && this.queue[n]!.kind !== 'checkpoint') {
          const g = groupOf(n);
          if (rowsN >= MAX_BATCH && (g === undefined || g !== groupOf(n - 1))) break; // 묶음(group)은 가르지 않는다
          if (this.queue[n]!.kind === 'update') rowsN++;
          n++;
        }
      }
      const batch = this.queue.slice(0, n) as (UpdateEntry | AckEntry)[];
      const first = this.lastSeq + 1;
      if (!this.attempt) {
        const rows: UpdateRow[] = [];
        for (const e of batch) if (e.kind === 'update') rows.push({ seq: first + rows.length, userId: e.userId, batchId: e.batchId, update: e.update, keys: e.keys, ...(e.sec ? { sec: e.sec } : {}), ...(e.types ? { types: e.types } : {}) });
        if (rows.length > 0) {
          this.attempt = { first, n, rows, phase: 'retry', p: null, err: null, at: this.now(), v: null };
        }
      }
      const committed = this.attempt !== null;
      if (this.attempt) {
        const rowsN = this.attempt.rows.length;
        const r = await this.commitAttempt();
        if (r === 'conflict') { this.ownerConflict(); return; }
        if (r instanceof AreaClosedError) { this.areaClosed(r); return; }
        // F-1176 판정 뒤 · 커밋 전에 타입이 사용 중지됨 — 거절된 편집이 남은 메모리 문서를 내린다(다시 붙어 다시 보내면 쓰기 판정이 CONFLICT_STATE로 거부)
        if (r instanceof TypeRetiredError) { this.invalidate(r.message); return; }
        if (r !== 'ok') { this.failed(r); return; }
        this.lastSeq = first + rowsN - 1;
        this.stats.stored += rowsN;
      }
      this.queue.splice(0, n);
      this.recovered();
      this.savedHook();
      // 저장 ACK — 커밋된 뒤에만
      const per = new Map<Conn, number>();
      for (const e of batch) if (e.conn) per.set(e.conn, (per.get(e.conn) ?? 0) + 1);
      for (const [conn, k] of per) {
        this.stats.acks += k;
        if (this.document.hasConnection(conn)) conn.sendStateless(notice({ t: 'ack', seq: this.lastSeq, n: k }));
      }
      if (committed) this.announceSeq(); // 반영 순번 — 저장이 끝난 순번만(T-P2-406s)
    }
    this.maybePeriodic();
  }

  /**
   * 진행 중인 저장 시도의 결과(TP2403-07 · 수정 2). 단계마다 saveOpTimeoutMs 기한 — 넘으면 실패로 세고(멈춘 시점부터 saveFailMs) 시도는 그대로 둔다.
   *  · retry → 같은 묶음(같은 순번 · 바이트)을 보낸다 → pending
   *  · pending → 성공이면 커밋됨. 오류면 커밋 여부가 불명확할 수 있으므로(커밋 뒤 연결 끊김 · 늦게 커밋된 앞 시도) verify
   *  · verify → 같은 순번 범위를 다시 읽는다(수정 2 TP2403-R1-04: 이 조회에도 기한). 같은 바이트가 모두 있으면 커밋됨 · 다른 내용이 있으면 다른 쓰기 주인 ·
   *    아무것도 없으면 커밋 안 됨 → retry. 조회가 실패 · 멈추면 verify에 머문다(묶음을 버리지 않는다 — 그래야 늦게 확인된 커밋을 경합으로 잘못 보지 않는다).
   *    멈춘 조회는 다시 열지 않고 끝날 때까지 같은 조회를 기다린다(수정 3 TP2403R2-02 — 공유 풀 점유 1 이하).
   *    끝나지 않는 조회는 없다 — 풀 연결마다 statement_timeout(COLLAB_DB_STATEMENT_TIMEOUT_MS)이 있어 서버가 취소하고 오류로 끝난다 → 비우고 같은 범위로 다시(수정 4 TP2403R3-02)
   */
  private async commitAttempt(): Promise<'ok' | 'conflict' | Error> {
    const a = this.attempt!;
    const ms = this.cfg.saveOpTimeoutMs;
    if (a.phase === 'retry') {
      a.p = this.store.saveBatch(this.areaId, this.ver, a.rows).then(() => null, (e: unknown) => e as Error);
      a.phase = 'pending';
      a.at = this.now();
    }
    if (a.phase === 'pending') {
      const r = await settle(a.p!, ms);
      if (!r.done) {
        this.failingSince ??= a.at;
        return new Error(`저장이 ${ms}ms 안에 끝나지 않음(결과를 계속 기다림)`);
      }
      if (r.value === null) { this.attempt = null; return 'ok'; }
      // 영역 정리로 거절 — 트랜잭션 안에서 아무것도 넣기 전에 던졌으므로 커밋되지 않은 것이 분명하다(확인 조회 · 다시 시도 없음)
      if (r.value instanceof AreaClosedError || r.value instanceof TypeRetiredError) { this.attempt = null; return r.value; }
      a.phase = 'verify';
      a.err = r.value;
    }
    const at = this.now();
    // 멈춘 확인 조회가 있으면 새로 열지 않고 그것을 기다린다(조회가 공유 풀 연결을 붙든 채 쌓이지 않게 — 동시 확인 조회는 문서마다 1개 이하)
    a.v ??= this.store.readUpdates(this.areaId, this.ver, a.first, a.first + a.rows.length - 1).then((rows) => rows, (e: unknown) => e as Error);
    const v = await settle(a.v, ms);
    if (v.done) a.v = null;
    if (!v.done || v.value instanceof Error) {
      this.failingSince ??= at;
      return v.done ? (v.value as Error) : new Error(`커밋 확인 조회가 ${ms}ms 안에 끝나지 않음`);
    }
    const got = v.value;
    const same = got.length === a.rows.length && got.every((g, i) => g.seq === a.first + i && Buffer.compare(g.update, Buffer.from(a.rows[i]!.update)) === 0);
    if (same) { this.attempt = null; return 'ok'; }
    if (got.length > 0) { this.attempt = null; return 'conflict'; }
    a.phase = 'retry'; // 커밋되지 않았다 — 같은 묶음으로 다시
    return a.err ?? new Error('저장 실패');
  }

  /** 저장 실패 처리 — 순서를 지켜 지수 대기 뒤 다시(ACK 없음). saveFailMs 넘게(진행 중인 멈춘 저장 포함) 실패면 조회 전용 + save-failed */
  private failed(e: unknown): boolean {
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

  /**
   * 저장 트랜잭션이 영역 정리(사용 중지 · 삭제 · 영구 삭제)로 거절했다(TP6407-01 · D-194 ② 최종 판단) — ACK 없음.
   * 잠근 행의 값으로 다시 판정해 붙은 연결을 조회 전용으로 바꾸고(state 알림), 거절된 편집이 남은 메모리 문서는 DB와 달라졌으므로 내린다
   * (다시 붙으면 DB 문서를 받는다 — 되살리기 · 다시 사용 뒤 그 위에 쓴 갱신이 빠진 편집에 기대지 않게)
   */
  private areaClosed(e: AreaClosedError): void {
    this.applyAreaState(e.state);
    this.invalidate(e.message);
  }

  /** 다른 쓰기 주인(결론 10) — 이 문서의 쓰기 · 저장을 멈추고 연결을 owner-conflict로 닫는다(다시 붙으면 DB에서 새로 적재) */
  ownerConflict(): void {
    this.drop(`쓰기 주인 충돌 — ${this.name} 문서를 내린다`);
  }

  /**
   * 메모리 문서가 DB와 같다고 확신할 수 없다(TP2403b-01 — 서버 묶음 커밋 결과 불명 · 재응답한 묶음이 문서에 없음) — 문서를 내려 다음 접속에서 DB로 다시 적재한다.
   * 연결은 owner-conflict(4409)와 같은 규칙으로 끊는다(클라이언트는 다시 붙어 DB 상태를 받고, ACK 없는 편집을 다시 보낸다).
   */
  invalidate(why: string): void {
    this.drop(`${this.name} 문서를 무효화한다 — ${why}. DB에서 다시 적재`);
  }

  private drop(msg: string): void {
    if (this.dead) return;
    this.dead = true;
    const lost = this.pendingUpdates;
    this.queue.length = 0;
    this.attempt = null;
    this.staging = null;
    console.error(`[collab] ${msg}(저장 안 된 갱신 ${lost}건은 클라이언트가 다시 보낸다)`);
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
    // 보정 묶음을 모으는 중(stage ~ 대기열)에는 뜨지 않는다 — 문서에는 사용자 갱신이 이미 있는데 대기열에는 아직 없어 순번과 어긋난다(수정 2 TP2403-R1-03)
    if (this.dead || this.staging !== null || this.queue.length > 0 || this.attempt !== null || this.flushError !== null || hasPending(this.document)) return Promise.resolve();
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
      void this.door(() => {
        this.enqueue({
          kind: 'checkpoint', cpKind: kind, label: opts.label ?? null, by: opts.by ?? null, state: Y.encodeStateAsUpdate(this.document), stats: checkpointStats(this.document),
          done: (r) => (r instanceof Error ? reject(r) : resolve(r)),
        });
      });
    });
  }

  // ── 서버 묶음(T-P2-403b) ─────────────────────────────────────────────────────

  /** 쓰기 문 — 서버 묶음 중에는 닫힌다. 쓰기 메시지는 쓰기 구간에 들어가기 전에 이 약속을 기다린다(잠금 순서 4) */
  get writeGate(): Promise<void> | null { return this.gate?.p ?? null; }
  get batchActive(): boolean { return this.gate !== null; }
  private gate: { p: Promise<void>; open: () => void } | null = null;
  /** 묶음 차례(문서마다 한 번에 하나) */
  private batchTail: Promise<void> = Promise.resolve();

  /**
   * 묶음 시작 — 차례를 기다린 뒤 쓰기 문을 닫고, 구간을 쥔 쓰기가 끝나고(보정 묶음 포함) 저장 대기열이 빌 때까지 기다린다.
   * 그래서 검증 기준 상태 = 저장 순번 = 메모리 반영 순서가 하나다. deadline(ms 시각)을 넘기거나 저장이 실패하면 문을 열고 던진다.
   * 돌려준 함수(end)를 반드시 부른다.
   */
  async batchBegin(deadline: number, signal?: AbortSignal): Promise<() => void> {
    let release!: () => void;
    const prev = this.batchTail;
    this.batchTail = new Promise<void>((r) => { release = r; });
    const left = (): number => Math.max(0, deadline - this.now());
    const turn = await settle(prev, left(), signal);
    // 차례를 못 얻고 나가도 뒤 묶음은 앞 묶음(prev)이 끝날 때까지 기다리게 잇는다(TP2403b-02 — 대기 B가 시간 초과로 빠져도 C가 진행 중인 A를 앞지르지 않음)
    if (!turn.done) { void prev.then(release); throw new BatchWaitError(signal?.aborted ? 'collab 종료 중 — 묶음 취소' : '앞 묶음이 기한 안에 끝나지 않음'); }
    let open!: () => void;
    const p = new Promise<void>((r) => { open = r; });
    this.gate = { p, open };
    let ended = false;
    const end = (): void => {
      if (ended) return;
      ended = true;
      if (this.gate?.p === p) this.gate = null;
      open(); // 이 문을 기다리던 쓰기는 언제나 풀어 준다
      release();
      this.savedHook();
    };
    try {
      if (this.dead) throw new BatchWaitError('문서가 내려가는 중');
      const door = await settle(this.door(() => undefined).then(() => null, (e: unknown) => e as Error), left(), signal);
      if (!door.done) throw new BatchWaitError('쓰기 구간이 기한 안에 비지 않음');
      // 저장이 실패 중이면 재시도가 성공할 때까지(기한 안) 기다린다 — 묶음은 대기열이 빈 뒤에만 시작한다
      const drain = async (): Promise<Error | null> => {
        for (;;) {
          try { await this.flush(); return null; } catch (e) {
            if (left() <= 0 || this.dead) return e as Error;
            await new Promise((r) => setTimeout(r, Math.min(left(), 25)));
          }
        }
      };
      const fl = await settle(drain(), left(), signal);
      if (!fl.done) throw new BatchWaitError('저장 대기열이 기한 안에 비지 않음');
      if (fl.value) throw new BatchWaitError(`저장 실패 — ${fl.value.message}`);
      if (this.dead || this.staging !== null || this.queue.length > 0 || hasPending(this.document)) throw new BatchWaitError('문서가 묶음을 받을 수 없는 상태');
    } catch (e) {
      end();
      throw e;
    }
    return end;
  }

  /** 지금 문서 상태(묶음 직전 체크포인트용) */
  encodeState(): Uint8Array { return Y.encodeStateAsUpdate(this.document); }

  /**
   * 묶음 트랜잭션이 커밋된 뒤에만 — 실제 문서에 서버 묶음 출처로 반영하고 순번을 앞당긴다(대기열에 다시 넣지 않음).
   * 연결에는 Hocuspocus가 갱신을 방송하고, batch 알림을 따로 보낸다.
   */
  applyBatch(update: Uint8Array, seq: number, checkpointSeq: number, notice: Extract<ServerNotice, { t: 'batch' }>): void {
    Y.applyUpdate(this.document, update, ORIGIN.batch);
    this.lastSeq = seq;
    this.checkpointSeq = checkpointSeq;
    this.lastCheckpointAt = this.now();
    this.stats.stored += 1;
    this.document.flush(); // 묶음 Y 갱신을 batch · seq 알림보다 먼저(T-P2-406s)
    this.broadcast(notice);
    this.announceSeq();
  }

  /** 서버 명령(완전히 지우기 · 물리에 반영 — T-P3-013)이 커밋된 뒤에만 — applyBatch와 같지만 시점 체크포인트 · 묶음 알림이 없다 */
  applyServer(update: Uint8Array, seq: number): void {
    Y.applyUpdate(this.document, update, ORIGIN.batch);
    this.lastSeq = seq;
    this.stats.stored += 1;
    this.announceSeq();
  }

  // ── 유휴 내리기 재예약(F-395) ────────────────────────────────────────────────

  private whenSaved: (() => void) | null = null;

  /**
   * 내리기 전 저장(flush)이 실패해 문서가 메모리에 남았다 — 저장 흐름의 재시도가 성공해 대기열이 비면(묶음 중이면 끝난 뒤) idle()을 보고
   * 참이면(연결 0 · 재판정 중 아님) unload()를 부른다. 30초 넘는 실패(save-failed)는 403 규칙대로 붙든다(재시도가 성공할 때까지 부르지 않음).
   */
  retryUnloadWhenSaved(unload: () => void, idle: () => boolean): void {
    this.whenSaved = () => { if (!this.dead && idle()) unload(); };
  }

  private savedHook(): void {
    const f = this.whenSaved;
    if (f === null || this.queue.length > 0 || this.attempt !== null || this.flushError !== null || this.gate !== null) return;
    this.whenSaved = null;
    f();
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

const pinned = (f: FreezeInfo): PinOutcome => ({ ok: true, seq: f.seq, at: f.at, hash: f.hash });

/** 직전 확정본 본문 → 새 작업 버전의 seq 0 문서 — @neodb/model-doc로 옮김(api outputs의 열지 않은 작업본 해석과 같은 함수 · T-P3-052 수정 2). 기존 가져오기 경로 유지 */
export { docFromBase };

/** 묶음 시작을 기다리다 실패 — 묶음 끝점은 503으로 답한다 */
export class BatchWaitError extends Error {}

/**
 * 재생할 갱신 하나(F-420) — 체크포인트 상태 + 그 뒤 갱신을 Y.mergeUpdates로 합친다(하나씩 적용과 같은 결과 · 갱신 수에 선형).
 * 아무것도 없으면 null, 하나면 그대로.
 */
export function replayUpdate(checkpoint: Uint8Array | null, updates: readonly Uint8Array[]): Uint8Array | null {
  const parts = [...(checkpoint ? [new Uint8Array(checkpoint)] : []), ...updates.map((u) => new Uint8Array(u))];
  if (parts.length === 0) return null;
  return parts.length === 1 ? parts[0]! : Y.mergeUpdates(parts);
}

/** 약속이 ms 안에 끝나면 그 값(p는 거절하지 않는 약속이어야 한다). signal이 취소되면 끝나지 않은 것으로 */
async function settle<T>(p: Promise<T>, ms: number, signal?: AbortSignal): Promise<{ done: true; value: T } | { done: false }> {
  let timer: NodeJS.Timeout | undefined;
  let onAbort: (() => void) | undefined;
  try {
    if (signal?.aborted) return { done: false };
    return await Promise.race([
      p.then((value) => ({ done: true as const, value })),
      new Promise<{ done: false }>((r) => {
        timer = setTimeout(() => r({ done: false }), ms);
        if (signal) { onAbort = () => r({ done: false }); signal.addEventListener('abort', onAbort, { once: true }); }
      }),
    ]);
  } finally {
    clearTimeout(timer);
    if (signal && onAbort) signal.removeEventListener('abort', onAbort);
  }
}

export const dayOf = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const todayOf = (ms: number): string => dayOf(new Date(ms));
