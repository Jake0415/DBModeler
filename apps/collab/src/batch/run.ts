// 서버 묶음 공통 흐름(T-P2-403b 할 일 2 · D-038 ③-㉡ · §13.1). 순서:
//  ① 형식 검사(본문 상한은 RPC 서버) → ② 문서 찾기 · 적재돼 있지 않으면 적재(연결 없는 문서도 — 직접 연결로 붙들고, 끝나면 놓아 유휴 내리기)
//  → ③ 쓰기 문 닫기 · 구간 · 저장 대기열 비우기(DocCtl.batchBegin) → ④ 종류 처리기가 작업용 사본에서 갱신 만들기 →
//     같은 게이트(통째 반영 incomplete · 쓰기 검증)로 검사 — 거부면 422 → ⑤ 한 DB 트랜잭션(tx.ts) →
//  ⑥ 커밋 뒤에만 실제 문서에 서버 묶음 출처로 반영 · 방송 + batch 알림 → 쓰기 문 열기.
// seqConflict(다른 쓰기 주인) = 그 문서 owner-conflict + 503. 그 밖 DB 오류 · 기한 넘김은 이 묶음만 되돌리고 503(재시도는 api 몫 — 자동 재시도 없음).
import { randomUUID } from 'node:crypto';
import * as Y from 'yjs';
import {
  BATCH_HTTP, checkpointStats, docName, itemKeysOfTransaction, newIssuesSince, parseBatchRequest, structureBaseline,
  type BatchErrorCode, type BatchFailure, type BatchKind, type BatchReply, type BatchRequest,
} from '@neodb/model-doc';
import { sql } from 'drizzle-orm';
import type { Db, DbTx } from '@neodb/db';
import type { CollabConfig } from '../config.js';
import { hasPending, incomplete } from '../complete.js';
import type { Ctx, DocCtl } from '../doc-ctl.js';
import type { RpcReply } from '../rpc/server.js';
import type { Store } from '../store.js';
import type { MoveHoldChange, MoveHolds } from '../move-hold.js';
import { runBatchTx, type BatchTxInput } from './tx.js';
import { secChangesBetween, splitInheritedSec } from '../sec-audit.js';
import { liveTypeUses, typeUsesOfTransaction, type TypeUse } from '../type-guard.js';
import { beginMoveIn, type MoveRefs } from './move-follow.js';
import { BatchError, CommitUnknownError, type BatchKindHandler, type BatchWhere, type BuildResult, type ExtraDocRef } from './types.js';

/** 이동 실행이 잡은 잠금 연결과 그 잠금의 검사 함수. */
export interface MoveWrite {
  leaseDb?: Pick<Db, 'transaction'>;
  leaseGuard(tx: DbTx): Promise<void>;
}
export type MoveTurn = (() => void) & { write?: MoveWrite };

export interface BatchDeps extends Partial<MoveWrite> {
  store: Store;
  cfg: CollabConfig;
  ctls: Map<string, DocCtl>;
  /** 문서를 적재(또는 이미 적재된 것)하고 직접 연결로 붙든다 — 놓으면 연결 수를 보고 내리기 판단 */
  openDoc(name: string, ctx: Ctx): Promise<{ disconnect(): Promise<void> }>;
  isShuttingDown(): boolean;
  kinds: Map<BatchKind, BatchKindHandler>;
  log(m: string): void;
  now?: () => number;
  /** 정상 종료 기한을 넘기면 취소(TP2403b-08) — 차례 · 쓰기 문 대기와 트랜잭션 단계 사이에서 되돌린다 */
  signal?: AbortSignal;
  /** 묶음 트랜잭션(시험이 커밋 결과 불명을 흉내 낸다) */
  runTx?: typeof runBatchTx;
  /** T-P5-103 영역 이동 중 막기(없으면 이동 묶음도 막기 없이 돈다 — 시험용) */
  moveHolds?: MoveHolds;
  /** (수정 2 TP5103-01) 미완료 원본 복구 — 같은 키 재요청 · 복구 실패 붙들기(move-recover.ts). 없으면 이어서 처리하지 않는다(시험용) */
  moveRecovery?: MoveRecoveryPort;
}

/** (TP6301-RR1-01) 트랜잭션 본문이 끝난 뒤 커밋 전에 guard를 같은 트랜잭션으로 부르는 db */
export function leaseGuarded(db: Pick<Db, 'transaction'>, guard: (tx: DbTx) => Promise<void>): Pick<Db, 'transaction'> {
  const transaction = (<T>(fn: (tx: DbTx) => Promise<T>) => db.transaction(async (tx) => {
    const r = await fn(tx);
    await guard(tx);
    return r;
  })) as Db['transaction'];
  return { transaction };
}

/** runMove가 쓰는 미완료 복구 포트(move-recover.ts MoveRecovery가 구현) */
export interface MoveRecoveryPort {
  /** 이 이동을 이 프로세스가 처리 중 — 주기 처리 · 문서 열기가 건너뛴다. 돌려준 함수로 끝 */
  begin(moveKey: string): MoveTurn | Promise<MoveTurn>;
  /** 이 이동 키의 미완료 복구 또는 되돌리기 커밋과 처음 실패 응답 */
  pending(moveKey: string): Promise<PendingMove | null>;
  /** 실행자 재판정(원본 영역의 시스템 기준) — 통과면 null */
  judge(areaId: string, actor: BatchRequest['actor']): Promise<'revoked' | 'forbidden' | null>;
  /** 시스템 복구를 이어서 한다 */
  recover(p: PendingMove, write?: MoveWrite): Promise<RecoverOutcome>;
  /** 복구 실패 — 원본 막기를 기한 없이 붙든다 */
  keep(moveKey: string): void;
  /** (F-1616) 다른 인스턴스가 처리 중일 수 있는 미완료 이동 — 되돌리지 않고 열린 원본 문서에 막기만 건다 */
  hold?(p: PendingMove): unknown;
  rememberFailure(moveKey: string, outBatchId: string, actor: BatchRequest['actor'], failure: RpcReply): Promise<void>;
}

/** 미완료 복구 기록 — 근거는 빼기 묶음 행(change_batches kind move · request_key move:<이동 키>:out) */
export interface PendingMove { moveKey: string; areaId: string; ver: number; outBatchId: string; by: string; byName?: string; fp: string | null; at: Date; failure?: RpcReply; revertBatchId?: string | null;
  /** (F-1616) 빼기 뒤 COLLAB_MOVE_RECOVER_AGE_MS가 지났는가(DB 시계) — false면 다른 인스턴스가 아직 처리 중일 수 있다. 없으면(나이를 묻지 않은 조회) 지난 것으로 본다 */
  aged?: boolean }
/** recovered = 되돌리기 커밋 · resolved = 넣기 커밋 · failed = 미완료(막기 유지) */
export type RecoverOutcome = 'recovered' | 'resolved' | 'failed';

/** (T-P5-103) 커밋 뒤 이동 막기 등록 · 해제 + 그 문서 접속자에게 moving 알림 */
export function applyMoveHold(deps: Pick<BatchDeps, 'ctls' | 'moveHolds'>, mh: BuildResult['moveHold']): void {
  if (!mh || !deps.moveHolds) return;
  const changes = 'release' in mh
    ? deps.moveHolds.release(mh.key)
    : deps.moveHolds.hold(mh.key, mh.docs.map((d) => ({ name: docName(d.areaId, d.ver), entity: d.entity, keys: d.keys })), mh.ttlMs);
  notifyMoveHold(deps, changes);
}

export function notifyMoveHold(deps: Pick<BatchDeps, 'ctls'>, changes: readonly MoveHoldChange[]): void {
  for (const c of changes) {
    const ctl = deps.ctls.get(c.name);
    if (ctl && !ctl.dead) ctl.broadcast({ t: 'moving', entity: c.entity, on: c.on, moveKey: c.moveKey });
  }
}

/** (T-P5-103) 처리기가 요청한 다른 문서를 읽는다 — 적재(또는 적재된 것)한 상태의 복제. 없는 영역 · 버전은 빠진다 */
/** 남은 기한 · 종료 신호(F-1668) — 넘었거나 취소됐으면 BatchError('unavailable') */
export interface BatchLimit { deadline: number; now: () => number; signal?: AbortSignal }

/**
 * 다른 문서(이동 원본 · 대상) 읽기. limit이 있으면 조회 전체(대상 행 조회 · 문서 적재 포함)를 묶음의 남은 기한 · 종료 신호와 경합시킨다(F-1668 —
 * 대상 쓰기 차례를 잡은 채 기다리므로 원본 조회가 늦어도 후속 쓰기가 묶이지 않게). 먼저 끝나면 BatchError('unavailable') — 늦게 끝난 조회는 다음 문서를
 * 읽지 않고 이미 읽은 복제는 버린다.
 */
export async function readExtraDocs(deps: BatchDeps, refs: readonly ExtraDocRef[], limit?: BatchLimit): Promise<Map<string, Y.Doc>> {
  if (!limit) return readDocs(deps, refs, () => false);
  const left = (): number => {
    if (limit.signal?.aborted) throw new BatchError('unavailable', {}, 'collab 종료 중 — 묶음 취소');
    const ms = limit.deadline - limit.now();
    if (ms <= 0) throw new BatchError('unavailable', {}, '묶음 기한을 넘김');
    return Math.max(1, Math.floor(Math.min(ms, 2_147_483_647)));
  };
  const first = left();
  let cut = false;
  let stop = (): void => undefined;
  const guard = new Promise<never>((_resolve, reject) => {
    const expire = (): void => reject(new BatchError('unavailable', {}, '묶음 기한을 넘김'));
    const cancel = (): void => reject(new BatchError('unavailable', {}, 'collab 종료 중 — 묶음 취소'));
    const timer = setTimeout(expire, first);
    limit.signal?.addEventListener('abort', cancel, { once: true });
    stop = () => { clearTimeout(timer); limit.signal?.removeEventListener('abort', cancel); };
  });
  // F-1674: 타이머만 믿지 않는다 — 조회마다(앞 · 뒤) · 반환 직전에 남은 기한 · 종료 신호를 다시 본다(이벤트 루프가 밀려 타이머가 늦거나 신호가 이벤트 없이 바뀐 경우)
  const work = readDocs(deps, refs, () => cut, () => { left(); });
  try {
    const out = await Promise.race([work, guard]);
    left(); // 넘었으면 아래 catch가 읽은 복제를 버린다
    return out;
  } catch (e) {
    cut = true;
    void work.then((m) => { for (const d of m.values()) d.destroy(); }, () => undefined);
    throw e;
  } finally {
    stop();
  }
}

async function readDocs(deps: BatchDeps, refs: readonly ExtraDocRef[], cut: () => boolean, check: () => void = () => undefined): Promise<Map<string, Y.Doc>> {
  const out = new Map<string, Y.Doc>();
  try {
    await readEach(deps, refs, cut, check, out);
  } catch (e) {
    for (const d of out.values()) d.destroy();
    throw e;
  }
  return out;
}

async function readEach(deps: BatchDeps, refs: readonly ExtraDocRef[], cut: () => boolean, check: () => void, out: Map<string, Y.Doc>): Promise<void> {
  for (const r of refs) {
    const name = docName(r.areaId, r.ver);
    if (out.has(name)) continue;
    if (cut()) break;
    check();
    const t = await deps.store.readTarget(r.areaId, r.ver);
    if (cut()) continue;
    check();
    if (!t) continue;
    const conn = await deps.openDoc(name, { areaId: r.areaId, ver: r.ver, systemCode: t.systemCode, state: t.state } as Ctx);
    try {
      check();
      const ctl = deps.ctls.get(name);
      if (!ctl || ctl.dead) continue;
      const d = new Y.Doc();
      Y.applyUpdate(d, ctl.encodeState());
      out.set(name, d);
    } finally {
      void conn.disconnect().catch(() => undefined);
    }
  }
}

/** 재응답한 묶음이 열린 문서에 없다(문서 순번이 그 묶음보다 뒤처짐) — 메모리가 DB보다 뒤라 무효화한다(TP2403b-01) */
export function dropIfBehind(deps: Pick<BatchDeps, 'ctls' | 'log'>, name: string, reply: Pick<BatchReply, 'seqTo'>, tag: string): void {
  const ctl = deps.ctls.get(name);
  if (!ctl || ctl.dead || ctl.lastSeq >= reply.seqTo) return;
  deps.log(`${tag} — 재응답한 묶음(순번 ${reply.seqTo})이 열린 문서(순번 ${ctl.lastSeq})에 없음 — 문서 무효화`);
  ctl.invalidate(`재응답한 묶음 순번 ${reply.seqTo} > 문서 순번 ${ctl.lastSeq}`);
}

/** 그 문서에 진행 중인 묶음이 있으면 쓰기 문이 열릴 때까지(기한 · 종료 취소까지) 기다린다 — 열렸거나 없으면 true */
export async function gateOpened(deps: Pick<BatchDeps, 'ctls' | 'now' | 'signal'>, name: string, deadline: number): Promise<boolean> {
  const now = deps.now ?? Date.now;
  for (;;) {
    const gate = deps.ctls.get(name)?.writeGate;
    if (!gate) return true;
    const left = deadline - now();
    if (left <= 0 || deps.signal?.aborted) return false;
    let timer: NodeJS.Timeout | undefined;
    let onAbort: (() => void) | undefined;
    try {
      await Promise.race([gate, new Promise<void>((r) => { const wake = (): void => r(); timer = setTimeout(wake, left); onAbort = wake; deps.signal?.addEventListener('abort', wake, { once: true }); })]);
    } finally {
      clearTimeout(timer);
      if (onAbort) deps.signal?.removeEventListener('abort', onAbort);
    }
  }
}

/**
 * 계획 전 재응답 조회(TP2406kc-06) — 조회 전체가 묶음의 남은 기한 · 종료 신호 안에서 끝나거나 BatchError('unavailable')(503)다(403b §4 · R1-02).
 *  - DB 쪽: 처리기의 문장마다 그 직전에 statement_timeout · lock_timeout = 남은 시간을 다시 건다 — 문장 합계도 기한을 넘지 못한다.
 *    다음 문장 전 · 조회가 끝난 뒤에도 기한 · 종료 신호를 다시 보고, 넘었으면 트랜잭션 안에서 던져 되돌린다.
 *  - 응답 쪽: 조회 전체(연결 얻기 포함)를 기한 타이머 · 종료 신호와 경합시킨다 — 먼저 오면 늦게 끝나는 조회를 기다리지 않고 503.
 *    남은 조회는 걸린 문장 기한(≤ 남은 시간) 안에 끝나 되돌려지고 연결을 놓는다. 커밋 뒤 결과를 돌려주기 전에 한 번 더 본다(늦은 200 금지).
 */
export async function replayWithin(
  db: Db, h: BatchKindHandler, req: BatchRequest, at: BatchWhere, deadline: number, now: () => number, signal?: AbortSignal,
): Promise<BatchReply | null> {
  const left = (): number => {
    if (signal?.aborted) throw new BatchError('unavailable', {}, 'collab 종료 중 — 묶음 취소');
    const ms = deadline - now();
    if (ms <= 0) throw new BatchError('unavailable', {}, '묶음 기한을 넘김');
    return Math.max(1, Math.floor(Math.min(ms, 2_147_483_647)));
  };
  left();
  let stop = (): void => undefined;
  const cut = new Promise<never>((_resolve, reject) => {
    const expire = (): void => reject(new BatchError('unavailable', {}, '묶음 기한을 넘김'));
    const cancel = (): void => reject(new BatchError('unavailable', {}, 'collab 종료 중 — 묶음 취소'));
    const timer = setTimeout(expire, left());
    signal?.addEventListener('abort', cancel, { once: true });
    stop = () => { clearTimeout(timer); signal?.removeEventListener('abort', cancel); };
  });
  const run = db.transaction(async (tx) => {
    const limit = async (): Promise<void> => {
      const ms = left();
      await tx.execute(sql.raw(`set local statement_timeout = ${ms}; set local lock_timeout = ${ms}`));
      // SET LOCAL 응답을 기다리는 사이 넘었거나 취소됐으면(이미 503으로 답했을 수 있다) 다음 문장을 내지 않고 되돌린다(R3-01)
      left();
    };
    await limit();
    const execute = (async (q: Parameters<DbTx['execute']>[0]) => { await limit(); return tx.execute(q); }) as DbTx['execute'];
    const guarded = new Proxy(tx, {
      get(t, p) {
        if (p === 'execute') return execute;
        const v: unknown = Reflect.get(t, p, t);
        return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(t) : v;
      },
    });
    const r = await h.replay(guarded, req, at);
    left();
    return r;
  });
  // 기한 · 종료로 먼저 답한 뒤 늦게 끝나는 조회의 거부(되돌림)는 여기서 삼킨다
  run.catch(() => undefined);
  try {
    const r = await Promise.race([run, cut]);
    left();
    return r;
  } finally {
    stop();
  }
}

const fail = (code: BatchErrorCode, extra: Omit<BatchFailure, 'code'> = {}): RpcReply => ({ status: BATCH_HTTP[code], body: { code, ...extra } });
const ok = (r: BatchReply): RpcReply => ({ status: 200, body: r });

export async function runBatch(deps: BatchDeps, areaId: string, ver: number, body: unknown, requestId: string | null): Promise<RpcReply> {
  const now = deps.now ?? Date.now;
  const req = parseBatchRequest(body);
  if (!req) return fail('bad_request', { message: '요청 형식이 계약과 다릅니다' });
  if (requestId && !req.origin.requestId) req.origin.requestId = requestId;
  const h = deps.kinds.get(req.kind);
  if (!h) return fail('bad_request', { message: `처리할 수 없는 묶음 종류입니다: ${req.kind}` });
  if (deps.isShuttingDown()) return fail('unavailable', { message: 'collab 종료 중' });
  const tag = `[collab] 묶음 ${req.kind} ${areaId}:${ver} ${req.requestKey}${req.origin.requestId ? ` (${req.origin.requestId})` : ''}`;
  try {
    const target = await deps.store.readTarget(areaId, ver);
    if (!target) return fail('not_found');
    // 빠른 멱등 재응답 · 업무 상태 확인(종결 상태는 바뀌지 않는다 — 묶음 트랜잭션 안에서 잠근 뒤 다시 본다). 묶음 행 rev가 다르면 문서를 보기 전에 409 stale
    // F-602: 이 조회도 묶음 기한 · 종료 신호 안에서(replayWithin) — 잠긴 표를 기다리느라 api 호출 기한을 넘기지 않게
    const fast: BatchKindHandler = {
      ...h,
      async replay(tx, r0, at0) {
        const r = await h.replay(tx, r0, at0);
        if (r) return r;
        try {
          await h.check(tx, r0, { areaId, ver, changeBatchId: '', at: '' });
        } catch (e) {
          // TP2503c-02: 같은 키의 첫 묶음이 위 조회 뒤 커밋되고 그 뒤 업무 상태(예: 판정 세대)가 바뀌었을 수 있다 — stale로 끝내기 전에 첫 결과를 다시 본다(문장마다 새 스냅샷)
          if (e instanceof BatchError && e.code === 'stale') {
            const again = await h.replay(tx, r0, at0);
            if (again) return again;
          }
          throw e;
        }
        return null;
      },
    };
    const replay = await replayWithin(deps.store.db, fast, req, { areaId, ver }, now() + deps.cfg.batchTimeoutMs, now, deps.signal);
    const name = docName(areaId, ver);
    // 문서 밖 자료 미리 읽기(T-P2-406kc — 예: 되돌릴 시점 상태). 재응답이면 읽지 않는다
    let prepared = !replay && h.prepare ? await h.prepare(deps.store.db, req, { areaId, ver }) : undefined;
    // T-P5-103 다른 문서(이동 원본 · 대상)를 build 전에 읽는다 — prepared = { base, docs }
    if (!replay && h.extraDocs && !h.prepareTx) {
      prepared = { base: prepared, docs: await readExtraDocs(deps, h.extraDocs(req), { deadline: now() + deps.cfg.batchTimeoutMs, now, signal: deps.signal }) };
    }
    if (replay) {
      // 최초 요청이 DB 커밋 뒤 아직 문서에 반영하기 전일 수 있다(§13.1 — 커밋 → 반영 → 쓰기 문 열기). 진행 중인 묶음이 쓰기 문을 놓은 뒤에만
      // 순번을 본다(TP2403b-R1-01). 기한 안에 안 열리면 그 묶음이 스스로 반영 · 무효화를 끝내므로 문서는 건드리지 않는다
      if (await gateOpened(deps, name, now() + deps.cfg.batchTimeoutMs)) dropIfBehind(deps, name, replay, tag);
      else deps.log(`${tag} — 재응답: 진행 중인 묶음이 기한 안에 끝나지 않아 문서 순번 확인을 그 묶음에 맡김`);
      return ok(replay);
    }
    if (target.state === 'confirmed') return fail('confirmed');
    if (target.state !== 'edit') return fail('locked');
    if (deps.signal?.aborted) return fail('unavailable', { message: 'collab 종료 중' });
    const conn = await deps.openDoc(name, { areaId, ver, systemCode: target.systemCode, state: target.state } as Ctx);
    try {
      const ctl = deps.ctls.get(name);
      if (!ctl || ctl.dead) return fail('unavailable', { message: '문서를 받을 수 없는 상태' });
      const deadline = now() + deps.cfg.batchTimeoutMs;
      let end: () => void;
      let refs: MoveRefs | undefined;
      try {
        if (req.kind === 'move_in' && Array.isArray(req.audit.after?.refsFollow) && req.audit.after.refsFollow.length) {
          refs = await beginMoveIn(deps, ctl, req, deadline);
          end = refs.end;
        } else end = await ctl.batchBegin(deadline, deps.signal);
      } catch (e) {
        deps.log(`${tag} — 시작 못 함: ${(e as Error).message}`);
        return fail('unavailable', { message: (e as Error).message });
      }
      try {
        // 확정 신청 고정 중(T-P2-602c — DB 칸이면 적재 때 · 메모리 고정이면 pin이 표시) — 묶음은 받지 않는다(423 locked). 고정은 쓰기 문이 열린 뒤에만 시작하므로
        // 여기(문을 닫고 구간 · 대기열을 비운 뒤)서 고정이 아니면 이 묶음이 끝날 때까지 고정되지 않는다
        // 시스템 복구(move_revert — TP5103-01)는 고정 중에도 원본을 되살린다 — 같은 트랜잭션에서 고정을 무효화(rev + 1 — tx.ts freezeVoidSql · 수정 2 TP5103-06)
        if (ctl.isFrozen && !h.systemRecovery) return fail('locked', { message: '확정 신청 고정 중 — 고정이 풀린 뒤 다시' });
        return await apply(deps, ctl, h, req, areaId, ver, deadline, now, tag, prepared, refs);
      } finally {
        end();
      }
    } finally {
      void conn.disconnect().catch(() => undefined);
    }
  } catch (e) {
    if (e instanceof BatchError) return fail(e.code, { ...(e.extra.review ? { review: e.extra.review } : {}), ...(e.extra.issues ? { issues: e.extra.issues } : {}), message: e.message });
    deps.log(`${tag} — 실패: ${(e as Error).message}`);
    return fail('unavailable', { message: 'collab 처리 실패 — 다시 시도' });
  }
}

async function apply(
  deps: BatchDeps, ctl: DocCtl, h: BatchKindHandler, req: NonNullable<ReturnType<typeof parseBatchRequest>>,
  areaId: string, ver: number, deadline: number, now: () => number, tag: string, prepared?: unknown, refs?: MoveRefs,
): Promise<RpcReply> {
  // TP2406kc-06: 쓰기 차례를 얻은 뒤 계획을 만들기 전에 같은 요청 키의 첫 결과를 다시 본다 — 겹친 요청이 첫 요청이 바꾼 문서로 계획을 다시 만들지 않게
  const early = await replayWithin(deps.store.db, h, req, { areaId, ver }, deadline, now, deps.signal);
  if (early) { dropIfBehind(deps, ctl.name, early, tag); return ok(early); }
  // T-P5-103 원본 저장 확인(move_out) — 요청이 본 순번 뒤 저장된 편집이 있으면(관련 없는 편집이라도) 409 stale
  if (h.strictBaseSeq && req.baseSeq !== ctl.lastSeq) return fail('stale', { message: `source_unsaved — 요청 순번 ${req.baseSeq} · 문서 순번 ${ctl.lastSeq}` });
  const build = (data: unknown) => planBatch(deps, ctl, h, req, areaId, ver, deadline, now, tag, data);
  let plan!: { input: BatchTxInput; applied: () => RpcReply };
  let input: Parameters<typeof runBatchTx>[0];
  const prepareTx = h.prepareTx;
  if (prepareTx) {
    // TP5403-07: 대기 중 다른 이동이 원본에서 빠지고 대상에 도착할 수 있다. 원본의 지움 표시도 쓰기 차례를 얻은 뒤 읽는다.
    // F-1668: 대상 쓰기 차례를 잡은 채 기다리므로 묶음의 남은 기한 · 종료 신호 안에서만(넘으면 503 — finally가 쓰기 차례를 푼다)
    const docs = h.extraDocs ? await readExtraDocs(deps, h.extraDocs(req), { deadline, now, signal: deps.signal }) : undefined;
    input = {
      db: deps.store.db, areaId, ver, req, handler: h, deadline, now, signal: deps.signal, versions: refs?.versions,
      async plan(tx) {
        const result = build({ base: await prepareTx(tx, req, { areaId, ver }), docs });
        if ('status' in result) {
          const failure = result.body as BatchFailure;
          throw new BatchError(failure.code, failure, failure.message);
        }
        plan = result;
        if (refs) plan.input.moveRefs = { versions: refs.versions, write: refs.prepare(plan.input.built.createdIds[0]!, planBatch) };
        return plan.input;
      },
    };
  } else {
    const result = build(prepared);
    if ('status' in result) return result;
    plan = result;
    input = plan.input;
  }
  if (deps.leaseGuard) input = { ...input, db: leaseGuarded(deps.leaseDb ?? input.db, deps.leaseGuard) };
  let res;
  try {
    res = await (deps.runTx ?? runBatchTx)(input);
  } catch (e) {
    if (e instanceof CommitUnknownError) {
      // 커밋 결과가 불명이면 쓰기 문을 닫은 채 저장 행을 확인한다. 같은 커밋에 든 참조도 함께 반영하거나 무효화한다.
      const committed = await deps.store.batchCommitted(plan.input.ctx.changeBatchId).catch(() => null);
      if (committed !== true) {
        deps.log(`${tag} — 커밋 결과 불명(${e.message}) → ${committed === false ? '저장 행 없음' : '확인 실패'}, 문서 무효화`);
        ctl.invalidate('서버 묶음 커밋 결과 불명');
        refs?.invalidate();
        return fail('unavailable', { message: 'collab 커밋 결과 불명 — 다시 시도' });
      }
      deps.log(`${tag} — 커밋 결과 불명 → 저장 행 확인됨, 반영`);
    } else {
      if (e instanceof BatchError && e.extra.ownerConflict) ctl.ownerConflict();
      if (!(e instanceof BatchError)) deps.log(`${tag} — 트랜잭션 되돌림: ${(e as Error).message}`);
      throw e;
    }
  }
  if (res?.kind === 'replayed') { dropIfBehind(deps, ctl.name, res.reply, tag); return ok(res.reply); }
  refs?.publish();
  return plan.applied();
}

/** 쓰기 문을 닫은 문서에서 검증한 갱신과 커밋 뒤에만 부를 반영 함수를 만든다. */
export function planBatch(
  deps: BatchDeps, ctl: DocCtl, h: BatchKindHandler, req: BatchRequest,
  areaId: string, ver: number, deadline: number, now: () => number, tag: string, prepared?: unknown,
): { input: BatchTxInput; applied: () => RpcReply } | RpcReply {
  const changeBatchId = randomUUID();
  const ctx = { areaId, ver, changeBatchId, at: new Date(now()).toISOString() };
  // ④ 작업용 사본에서 갱신 만들기 — 실제 문서는 커밋 뒤에만 바뀐다
  const before = ctl.encodeState();
  const copy = new Y.Doc();
  try {
    Y.applyUpdate(copy, before);
    const base = structureBaseline(copy);
    const sv = Y.encodeStateVector(copy);
    const cpStats = checkpointStats(copy);
    const keys = new Set<string>();
    copy.on('afterTransaction', (tr: Y.Transaction) => { for (const k of itemKeysOfTransaction(tr)) keys.add(k); });
    // 수정 1 TP6G7B-03: 묶음이 새로 쓰는 타입(type · dom 칸) — 묶음 트랜잭션이 types.rules 공유 잠금 아래에서 중지 여부를 본다(옮기기 · 복제만 하는 묶음은 빼고)
    const typeSeen: TypeUse[] = [];
    if (!h.keepsTypes) copy.on('afterTransaction', (tr: Y.Transaction) => { typeSeen.push(...typeUsesOfTransaction(tr)); });
    let built;
    try {
      built = h.build(copy, req, ctx, prepared);
    } catch (e) {
      if (e instanceof BatchError) throw e;
      return fail('rejected', { message: `묶음을 만들 수 없습니다 — ${(e as Error).message}` });
    }
    if (built.review.length > 0) return fail('plan_changed', { review: built.review });
    const update = Y.encodeStateAsUpdate(copy, sv);
    // 같은 게이트(403 — 사용자 쓰기와 같은 판정): 통째 반영 · 쓰기 검증(새로 생긴 손상 — 서버 묶음은 보정 없이 모두 거부)
    if (incomplete(ctl.document, update) !== null || hasPending(copy)) return fail('rejected', { issues: [{ code: 'incomplete', path: '' }] });
    const issues = newIssuesSince(base, copy, built.validate);
    if (issues.length > 0) return fail('rejected', { issues: issues.map((i) => ({ code: i.code, path: i.path })) });
    // 수정 1 TP5407-02 — 묶음 전후 보안 값이 바뀐 속성(체크포인트 되돌림 등이 덮어쓴 sec) — 묶음 거래가 속성마다 보안 감사를 남긴다
    const prior = new Y.Doc();
    let sec;
    try {
      Y.applyUpdate(prior, before);
      // F-1701 — 이동이 승계한 엔터티(실체화한 참조 사본)의 보안 값은 속성 보안 감사가 아니라 이동 감사 행(auditAfter.secInherited)에만
      const split = splitInheritedSec(secChangesBetween(prior, copy), built.secInherited);
      sec = split.direct;
      if (split.inherited.length > 0) built.auditAfter = { ...(built.auditAfter ?? {}), secInherited: split.inherited };
    } finally {
      prior.destroy();
    }
    // ⑤ 한 DB 트랜잭션
    const cpSeq = ctl.lastSeq, seq = cpSeq + 1;
    const applied = (): RpcReply => {
      // ⑥ 커밋 뒤에만 실제 문서에 반영(대기열에 다시 넣지 않음) · 방송 · batch 알림
      ctl.applyBatch(update, seq, cpSeq, { t: 'batch', kind: req.kind, changeBatchId, seqTo: seq, ...(built.notice?.mode ? { mode: built.notice.mode } : {}) });
      applyMoveHold(deps, built.moveHold); // T-P5-103 이동 막기 — 커밋 뒤에만
      deps.log(`${tag} — 반영 순번 ${seq} · 묶음 ${changeBatchId}`);
      return ok({ seqFrom: seq, seqTo: seq, changeBatchId, createdIds: built.createdIds, linkedRelIds: built.linkedRelIds, replayed: false, ...(built.applied !== undefined ? { applied: built.applied } : {}), ...(built.skipped ? { review: built.skipped } : {}), ...(built.areaDoc ? { areaDoc: built.areaDoc } : {}) });
    };
    const typeUses = liveTypeUses(copy, typeSeen);
    const input = { db: deps.store.db, areaId, ver, req, handler: h, ctx, built, update, keys: [...keys], sec, seq, cpSeq, cpState: before, cpStats, editors: () => ctl.userIds(), deadline, now, signal: deps.signal, memFrozen: ctl.isFrozen, ...(typeUses.length > 0 ? { typeUses } : {}) };
    return { input, applied };
  } finally {
    copy.destroy();
  }
}
