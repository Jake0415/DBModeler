// collab 서버 조립 — Hocuspocus 4.9.0(`new Server({...})`) + 세션 쿠키 인증 · 접속 판정 · 쓰기 게이트 · 내구 저장 · /healthz · 정상 종료.
// 시험이 포트 0으로 띄울 수 있게 함수로 둔다(main.ts가 환경 변수로 부른다).
//
// 훅 계약(Hocuspocus 4.9.0 — test/hooks.contract.test.ts가 고정):
//  · onAuthenticate(연결 때 = 가드): 쿠키 neodb_sid → 세션 → 문서 이름 → 영역 · 버전 → model.view / model.edit 판정. 거부 사유는 DenyReason.
//  · beforeHandleMessage(메시지마다 = 서비스 재검사, 메모리만): 세션 만료 · 회수 · 열람 범위.
//  · beforeSync(쓰기 메시지마다, 쓰기 구간 진입): 재검사 → 크기 → 빈도 → 통째 반영 → 쓰기 검증 → 통과만 적용 · 방송.
//  · afterHandleMessage(메시지마다 try/finally로 불림): 적용 확인 · 보정 트랜잭션 · 구간 해제.
//  · onChange 훅은 쓰지 않는다(던지면 프로세스가 죽는다 — 결론 13).
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Socket } from 'node:net';
import { Server, type Document, type Hocuspocus } from '@hocuspocus/server';
import * as Y from 'yjs';
import { createDb } from '@neodb/db';
import { parseDocName, type DenyReason, type ServerNotice } from '@neodb/model-doc';
import { collabCloseReason } from '@neodb/rules';
import { canView, judgeAccess, rulesCtx } from './access.js';
import { originAllowed } from './auth/origin.js';
import { RevocationListener, type UserState } from './auth/revocation.js';
import { SESSION_COOKIE, judgeSession, loadSession, loadSessionById, parseCookie, toActor, todayStr, userDenyReason, userRevoked, type SessionRow } from './auth/session.js';
import { COLLAB_DB_POOL_MAX, dbUrlWithTimeout, type CollabConfig } from './config.js';
import { RefReadLimit } from './ref-read-limit.js';
import { hasPending } from './complete.js';
import { DocCtl, connId, type Conn, type Ctx } from './doc-ctl.js';
import type { FoundSource, RefWant } from './ref-source.js';
import { Store } from './store.js';
import { batchRoute } from './batch/route.js';
import { stopBatches } from './batch/shutdown.js';
import { defaultBatchKinds } from './batch/kinds/index.js';
import { notifyMoveHold } from './batch/run.js';
import { moveRoute } from './batch/move-run.js';
import { areaHoldRoute } from './batch/area-hold.js';
import { MoveRecovery, pgMoveLocks } from './batch/move-recover.js';
import { MoveHolds } from './move-hold.js';
import type { BatchKindHandler } from './batch/types.js';
import { readSecrets, startRpc, type RpcServer } from './rpc/server.js';
import { areaStateRoute } from './area-state.js';
import { editRoutes } from './edit/route.js';
import type { EditDeps } from './edit/run.js';
import { settleEntityTerms } from './edit/settle.js';
import { freezeRoutes } from './freeze/route.js';
import { FreezeService } from './freeze/service.js';
import { StateListener } from './freeze/listener.js';
import { SYNC_STEP1, SYNC_STEP2, SYNC_UPDATE, isWriteMessage } from './messages.js';
import { gateSends, type SendGate } from './send-gate.js';

export { isWriteMessage };


const notice = (n: ServerNotice): string => JSON.stringify(n);
/** 세션 · 사람 단위로 닫는 이유(F-1239) — 회수 · 중지 · 로그아웃 = session-revoked, 사용 기한 지남 = account-expired */
type GoneReason = Extract<DenyReason, 'session-revoked' | 'account-expired'>;
const deny = (reason: DenyReason, code = 4403): { code: number; reason: DenyReason } => ({ code, reason });

export interface CollabServer {
  /** 실제로 연 포트 */
  port: number;
  url: string;
  hocuspocus: Hocuspocus<Ctx>;
  store: Store;
  revocation: RevocationListener;
  /** 적재된 문서(문서 이름 → 제어) */
  ctls: Map<string, DocCtl>;
  /**
   * /healthz 판정 — DB 응답 + LISTEN 연결 둘(회수 · 버전 상태) 살아 있음 + 내리는 중 아님.
   * rpc = 내부 RPC가 떠 있는가(비밀 파일이 없으면 띄우지 않는다 — 운영 설정 누락을 숨기지 않고 여기 false로 보인다. 편집 연결은 그대로라 ok에는 넣지 않음)
   */
  health(): Promise<{ ok: boolean; db: boolean; listener: boolean; stateListener: boolean; rpc: boolean; shuttingDown: boolean; docs: number }>;
  /** 정상 종료 — 새 연결 거부 · /healthz 503 → 조회 전용 → 대기열 저장 · 마지막 periodic → server-shutdown으로 닫기. 저장 못 한 갱신 수 */
  shutdown(): Promise<{ unsaved: number; ms: number }>;
  /** 내부 RPC(api → collab) — 실제로 연 포트 · 주소(T-P2-403b 묶음 적용 · 602c 고정). 비밀 파일이 없으면 null */
  rpc: RpcServer | null;
  rpcUrl: string | null;
  /** 확정 신청 고정 · 버전 상태 반응 · 만료 정리(T-P2-602c) */
  freeze: FreezeService;
  stateListener: StateListener;
  /** 미완료 영역 이동 원본 복구(T-P5-103 수정 2 TP5103-01) — 주기 처리 · 문서 열기 · 같은 키 재요청 */
  moveRecovery: MoveRecovery;
}

export interface CollabOptions {
  /** 묶음 종류 처리기를 더하거나 바꾼다(T-P2-503 bulk · 시험용 종류) */
  kinds?: readonly BatchKindHandler[];
}

export async function startCollab(cfg: CollabConfig, log: (msg: string) => void = (m) => console.info(m), opts: CollabOptions = {}): Promise<CollabServer> {
  // DB 작업 실행 기한(수정 4 TP2403R3-02) — 연결마다 statement_timeout. 기한을 넘긴 문장은 서버가 취소하고(57014) 그 약속은 오류로 끝난다 →
  // 저장 흐름은 멈춘 확인 조회 · 체크포인트 넣기를 비우고 같은 순번 범위 · 같은 체크포인트로 다시 시도한다(동시 확인 조회 1 이하는 그대로).
  // F-495: 연결 시작 매개변수로 싣는다 — 연결마다 SET을 보내고 실패를 삼키면 그 연결이 기한 없이 쓰였다. 이제 값이 틀리면 연결이 실패해 풀이 버린다
  const { db, pool } = createDb(dbUrlWithTimeout(cfg.databaseUrl, cfg.dbStatementTimeoutMs), COLLAB_DB_POOL_MAX);
  const store = new Store(db, pool);
  // (T-P6-302 · F-1143) 참조 사본 갱신의 원본 읽기 — 프로세스 전체 동시 수 상한(넘치면 차례 대기, 대기열 가득 · 기한 넘김은 load-failed)
  const refReads = new RefReadLimit({ max: cfg.refReadMax, waitMs: cfg.refReadWaitMs, queueMax: cfg.refReadQueueMax });
  // (TP6301-03 · F-1616) 이동 키 DB 잠금 전용 풀 — 이동 하나가 끝날 때까지 연결 하나를 쥐므로 묶음 트랜잭션 풀과 나눈다(동시 이동이 묶음 연결을 다 차지하지 않게)
  const lockPool = createDb(dbUrlWithTimeout(cfg.databaseUrl, cfg.dbStatementTimeoutMs), 8).pool;
  const ctls = new Map<string, DocCtl>();
  /** 회수 알림으로 다시 읽은 사용자 상태(메시지마다 재검사에 쓴다) */
  const users = new Map<string, UserState>();
  let shuttingDown = false;
  /** 내부 RPC — 비밀 파일이 없으면 null(아래에서 띄운다) */
  let rpc: RpcServer | null = null;

  /**
   * 세션 회수 · 세션 행 삭제로 닫을 때의 이유(T-P4-305 · F-1239) — 마지막으로 읽은 사용자가 사용 기한 지남(중지 아님)이면 account-expired,
   * 그 밖(회수 rev · 중지 · 로그아웃 · 사용자 없음 · 아직 안 읽음)은 session-revoked. worker 만료 처리(D-148)는 rev + 1 · 세션 행 삭제를 함께 하므로
   * 어느 길(알림 · 세션 행 감시)로 먼저 보아도 같은 이유가 나가게 둘 다 이 함수를 쓴다. 닫는 코드는 둘 다 4401.
   */
  const goneWhy = (userId: string, today: string): GoneReason => {
    const u = users.get(userId)?.user;
    return u ? userDenyReason(u, today) ?? 'session-revoked' : 'session-revoked';
  };
  const revoked = (ctx: Ctx, today: string): boolean => {
    const s = users.get(ctx.userId);
    if (!s) return false;
    return s.user === null || s.user.sessRev !== ctx.rev || userRevoked(s.user, today);
  };

  /**
   * 이 연결을 닫을 이유(F-804) — 세션 회수와 ‘역할이 바뀌었지만 여전히 편집할 수 있음’을 @neodb/rules collabCloseReason으로 가른다. 닫지 않으면 null.
   * ctx.actor = 연결이 알던 사용자(회수된 연결의 것은 고치지 않는다).
   */
  const closeReason = (ctx: Ctx, systemCode: string, today: string): GoneReason | 'role-changed' | null => {
    const s = users.get(ctx.userId);
    if (!s) return null;
    const r = collabCloseReason(rulesCtx(today), { was: ctx.actor, now: s.user ? toActor(s.user) : null, revChanged: s.user?.sessRev !== ctx.rev, system: systemCode });
    if (r === 'session-revoked') return goneWhy(ctx.userId, today);
    return r ?? (revoked(ctx, today) ? goneWhy(ctx.userId, today) : null);
  };

  function onUserChanged(s: UserState): void {
    users.set(s.userId, s);
    const today = todayStr();
    for (const ctl of ctls.values()) {
      let touched = false;
      for (const c of ctl.connections()) {
        if (c.context.userId !== s.userId) continue;
        const why = closeReason(c.context, ctl.systemCode, today);
        if (why) { ctl.closeConn(c, 4401, why); continue; }
        // 역할 · 담당 변경 — 다음 판정부터
        if (s.user) c.context.actor = toActor(s.user);
        if (!canView(c.context.actor, ctl.systemCode, today)) { ctl.closeConn(c, 4404, 'not-found'); continue; }
        touched = true;
      }
      if (touched) ctl.sweep(today);
      // 결재 중 문서 — 역할 · 담당이 바뀌면 열람 범위도 다시 본다(T-P2-602c)
      if (touched && ctl.state === 'review') void freeze.reviewCheck(ctl, today).catch(() => undefined);
    }
  }
  const revocation = new RevocationListener(pool, onUserChanged);

  // ── 확정 신청 고정 · 버전 상태 알림 · 만료 정리(T-P2-602c) ──
  const freeze = new FreezeService({ store, cfg, ctls, log, openDoc: (name, ctx) => hocuspocus.openDirectConnection(name, ctx) });
  const stateListener = new StateListener(pool, (p) => freeze.onNotice(p), () => { void freeze.resyncAll(); });

  // 정상 종료 기한을 넘긴 묶음 취소(TP2403b-08) — 차례 · 쓰기 문 대기와 트랜잭션 단계 사이에서 되돌린다
  const batchAbort = new AbortController();
  /** 진행 중인 용어 신청 정리(F-943) — 정상 종료가 문서 · 풀을 정리하기 전에 끝나기를 기다린다 */
  const settling = new Set<Promise<number>>();
  /** 작업본을 고치는 서버 명령(묶음 · 완전히 지우기 · 물리에 반영 · 용어 신청 정리)이 함께 쓰는 것 */
  const edits: EditDeps = {
    store, cfg, ctls, log,
    isShuttingDown: () => shuttingDown,
    signal: batchAbort.signal,
    openDoc: (name, ctx) => hocuspocus.openDirectConnection(name, ctx),
  };
  /** T-P5-103 엔터티 영역 이동 중 막기 — 묶음 move_out이 걸고 move_in · move_revert가 푼다. 기한이 지나면 주기 정리가 풀고 알린다 */
  const moveHolds = new MoveHolds(cfg.moveHoldMs);
  const moveTimer = setInterval(() => notifyMoveHold({ ctls }, moveHolds.expire()), Math.min(5_000, cfg.moveHoldMs));
  moveTimer.unref?.();
  /** (수정 2 TP5103-01) 미완료 이동 원본 복구 — 묶음 종류 등록표가 정해진 뒤(RPC 시작 전) 만든다 */
  let moveRecovery: MoveRecovery | null = null;

  /**
   * 등록 전 재판정(수정 2 TP2403-R1-02 · 수정 3) — onAuthenticate 안에서 문서를 먼저 적재한 **뒤** 세션 유효성과 사용자 권한(회수 rev · 중지 · 기한 · 역할 · 담당)을
   * **한 문장(sessions ⨝ users = 한 스냅샷)**으로 다시 읽어 판정한다. 두 조회로 나누면 그 사이에 끝난 로그아웃(세션 행 삭제 · rev 그대로)을 놓치고,
   * 방금 기록한 확인 시각 때문에 초기 동기화 읽기도 다음 세션 검사 전까지 허용된다. 확인 시각은 조회를 보내기 **전** 시각으로 둔다(그 뒤의 로그아웃은 다음 검사가 본다).
   * 판정은 재판정한 그 문서 인스턴스(doc)에 대해서만 — 그사이 문서가 바뀌었으면 닫는다. 조회가 실패하면 닫는다(fail closed).
   * 이 판정이 끝나기 전에는 Hocuspocus가 연결을 등록하지 않으므로 그 연결의 메시지는 처리되지 않고(인증 전 대기열) 방송도 받지 않는다.
   */
  async function verifyFresh(ctx: Ctx, documentName: string, doc: Document): Promise<{ readOnly: boolean }> {
    if (goneSessions.has(ctx.sessionId)) throw deny(goneWhy(ctx.userId, todayStr()), 4401);
    const checkedAt = Date.now();
    let row: SessionRow | null;
    try {
      row = await loadSessionById(pool, ctx.sessionId);
    } catch {
      throw deny('session-invalid', 4401);
    }
    if (!row || row.userId !== ctx.userId) {
      // 세션 행이 사라졌다 — 만료 처리(D-148)가 알림보다 먼저 보였을 수 있으니 캐시가 아니라 DB에서 사용자를 다시 읽어 이유를 정한다(TP4305-01). 못 읽으면 캐시 그대로
      await revocation.refresh(ctx.userId).catch(() => undefined);
      const why = goneWhy(ctx.userId, todayStr());
      closeSession(ctx.sessionId, why);
      throw deny(why, 4401);
    }
    users.set(ctx.userId, { userId: ctx.userId, user: row.user });
    const today = todayStr();
    const v = judgeSession(ctx.sessionId, row, Date.now(), today, cfg.sessionIdleMin);
    if ('reason' in v) throw deny(v.reason, 4401);
    if (row.rev !== ctx.rev || revoked(ctx, today)) throw deny(goneWhy(ctx.userId, today), 4401);
    sessionChecked.set(ctx.sessionId, checkedAt);
    ctx.actor = v.actor;
    ctx.expiresAt = v.expiresAt;
    const ctl = ctls.get(documentName);
    if (!ctl || ctl.document !== doc || doc.isDestroyed) throw deny('load-failed', 4500); // 재판정한 인스턴스가 아니다
    // 버전 상태는 메모리 값이 아니라 DB를 다시 읽어 판정한다(TP2602c-01 — 알림이 늦어도 새 접속은 초기 동기화 전에 DB 상태 · 열람 권한으로).
    // 메모리와 다르면 문서도 DB로 맞춘다(열린 연결 포함 — review면 열람 재검사). DB를 읽지 못하면 거부(fail closed)
    // DB 행과 메모리가 같아질 때까지(resync가 기다리는 동안 바뀔 수 있다 — TP2602c-R1-01) 다시 읽고, 마지막에 읽은 최신 상태로 판정한다. 세 번 안에 맞지 않으면 거부
    let vrow: Awaited<ReturnType<Store['readVersion']>> = null;
    for (let i = 0; ; i++) {
      try {
        vrow = await store.readVersion(ctx.areaId, ctx.ver, { held: true }); // 삭제 보관 영역도 읽는다 — 조회 전용(T-P6-405)
      } catch {
        throw deny('load-failed', 4500);
      }
      if (!vrow) throw deny('not-found', 4404);
      // DB가 근거 — 되살렸으면 풀리고, 지웠거나 사용 중지면 모든 연결 조회 전용(blockReason · T-P6-407 — 바뀌었으면 열린 연결에도 알림)
      ctl.applyAreaState({ deleted: vrow.deleted === true, off: vrow.off === true }, today);
      if (vrow.state === ctl.state && !(vrow.state === 'edit' && (vrow.freezeKey !== null) !== (ctl.frozen?.source === 'db'))) break;
      if (i >= 2) throw deny('load-failed', 4500);
      await freeze.resync(documentName);
    }
    const a = judgeAccess(ctx.actor, { systemCode: ctx.systemCode, state: vrow.state }, today);
    if ('deny' in a) throw deny('not-found', 4404);
    // 결재 중(review) — 신청자 · 결재선만(§13.2 · T-P2-602c). 조회 범위 안이라 존재는 숨기지 않고 review-hidden(화면은 마지막 확정본).
    // 확인한 회차(reviewEpoch)를 연결에 남긴다 — 그 뒤 회차가 바뀌면 메시지 처리 전(beforeSync)에 다시 판정
    if (vrow.state === 'review') {
      const epoch = ctl.reviewEpoch;
      let ok: boolean;
      try { ok = await freeze.canSee(ctx.areaId, ctx.ver, ctx.userId); } catch { throw deny('load-failed', 4500); }
      if (!ok) throw deny('review-hidden', 4403);
      if (ctl.reviewEpoch === epoch) ctx.reviewOk = epoch;
    }
    return { readOnly: a.readOnly || ctl.state !== 'edit' || ctl.dead || ctl.shuttingDown || ctl.saveFailed || ctl.deleted || ctl.off };
  }

  /**
   * 연결별 접속 문(TP2602c-R1-01 · 02) — 메시지(동기화 읽기 포함)를 처리하기 직전에 부른다(beforeSync). 끝은 동기 확인이다:
   * review 전환 판정 중이면 기다리고 · 서버가 닫은 연결이면 거부 · review인데 이 회차 열람 확인이 없으면 DB로 판정(볼 수 없으면 닫고 거부, DB 오류도 닫음 — fail closed).
   * 판정에서 기다렸으면 처음부터 다시 본다 — 돌아올 때는 기다림 없이 확인한 직후다.
   */
  async function admit(ctl: DocCtl, c: Conn, ctx: Ctx): Promise<void> {
    for (;;) {
      for (let g = ctl.readGate; g !== null; g = ctl.readGate) await g;
      const gone = ctl.closedReason(c);
      if (gone) { ctl.countReject(gone); throw deny(gone, gone === 'load-failed' ? 4500 : 4403); }
      if (ctl.state !== 'review' || ctx.reviewOk === ctl.reviewEpoch) return;
      const epoch = ctl.reviewEpoch;
      let ok = false;
      try { ok = await freeze.canSee(ctx.areaId, ctx.ver, ctx.userId); } catch { ctl.closeConn(c, 4500, 'load-failed'); continue; }
      if (!ok) { ctl.closeConn(c, 4403, 'review-hidden'); continue; }
      if (ctl.reviewEpoch === epoch) ctx.reviewOk = epoch;
    }
  }

  /**
   * 보내는 순간의 문(TP2602c-R2-01) — 막는 근거. 훅(admit)은 이른 거부이고, 문서 내용은 연결의 마지막 출구에서 동기로 다시 본다:
   * 닫은 연결 · 문서에서 떨어진 연결 = 버림 · 열람 판정 중(읽기 문) · review인데 이 회차 확인 없음 = 붙듦(admit으로 판정 → 볼 수 없으면 review-hidden으로 닫고 거부로 셈).
   * 메모리 값 비교만 한다(DB 조회는 붙든 뒤 admit에서만).
   */
  /** 동기화 읽기(SyncStep1)를 받아 응답 뒤 반영 순번 알림을 보낼 연결(T-P2-406s) */
  const seqAfterSync = new WeakSet<Conn>();
  const MAX_HELD = 1024;
  function sendGateOf(ctl: DocCtl): SendGate<Conn> {
    return {
      verdict(c) {
        if (ctl.closedReason(c) !== null || !c.document.hasConnection(c)) return 'drop';
        if (ctl.readGate !== null) return 'hold';
        if (ctl.state === 'review' && c.context.reviewOk !== ctl.reviewEpoch) return 'hold';
        return 'send';
      },
      settle: (c) => admit(ctl, c, c.context),
      dropped: () => { ctl.countReject('send-blocked'); },
      overflow: (c) => { ctl.closeConn(c, 4500, 'load-failed'); },
      maxHeld: MAX_HELD,
    };
  }
  /** 문서에 연결이 등록되는 순간(Connection 생성자 — 첫 send인 인식 정보 전) send를 감싼다 */
  function gateDocSends(ctl: DocCtl, document: Document): void {
    const gate = sendGateOf(ctl);
    const add = document.addConnection.bind(document);
    document.addConnection = (conn) => {
      const r = add(conn);
      gateSends(conn as Conn, gate);
      return r;
    };
  }

  // ── 재판정 중인 연결(수정 3 TP2403R2-01): 문서 이름 → 수. 등록 전이라 getConnectionsCount()에 잡히지 않지만 문서를 쓰는 중으로 센다 ──
  // 이 수가 0이 아니면 문서를 내리지 않는다(거부된 연결 · 다른 연결의 닫힘이 내리려 해도). 통과한 연결은 등록(마이크로태스크)이 끝날 때까지 붙든다.
  const verifying = new Map<string, number>();
  const holdVerify = (name: string): void => { verifying.set(name, (verifying.get(name) ?? 0) + 1); };
  const dropVerify = (name: string): void => {
    const n = (verifying.get(name) ?? 1) - 1;
    if (n <= 0) verifying.delete(name); else verifying.set(name, n);
  };
  /** 재판정이 끝난 뒤 — 문서를 쓰는 연결도, 재판정 중인 연결도 없으면 내린다 */
  const unloadIfUnused = (doc: Document): void => {
    if (doc.isDestroyed || doc.getConnectionsCount() > 0 || verifying.has(doc.name)) return;
    void hocuspocus.unloadDocument(doc);
  };
  /** 연결이 재판정한 그 인스턴스에 붙어 있는가(재판정 전 연결은 없음 — 인증 중) */
  const sameInstance = (ctx: Ctx, document: Document): boolean => ctx.doc === undefined || ctx.doc === document;

  // ── 세션 행 감시(수정 1 TP2403-01): API 로그아웃 · 토큰 교체는 세션 행만 지우고 rev를 바꾸지 않는다 ──
  // 쓰기 메시지는 매번 · 그 밖은 sessionCheckMs마다 세션 행이 남아 있는지 본다. 없으면 그 세션의 모든 연결을 session-revoked로 닫는다.
  const sessionChecked = new Map<string, number>();
  const goneSessions = new Set<string>();
  function closeSession(sessionId: string, why: GoneReason = 'session-revoked'): void {
    goneSessions.add(sessionId);
    sessionChecked.delete(sessionId);
    for (const ctl of ctls.values()) for (const c of ctl.connections()) if (c.context.sessionId === sessionId) ctl.closeConn(c, 4401, why);
  }
  async function sessionStillThere(sessionId: string, userId: string): Promise<boolean> {
    if (goneSessions.has(sessionId)) return false;
    const live = await store.liveSessions([sessionId]);
    if (!live.has(sessionId)) {
      // 회수(역할 변경)는 세션 행도 지운다 — 알림보다 먼저 보았으면 사용자를 다시 읽어 닫는 이유를 맞춘다(F-804)
      // worker 만료 처리(D-148)도 세션 행을 지운다 — 다시 읽은 사용자가 기한 지남이면 account-expired(F-1239)
      await revocation.refresh(userId);
      closeSession(sessionId, goneWhy(userId, todayStr()));
      return false;
    }
    sessionChecked.set(sessionId, Date.now());
    return true;
  }
  /**
   * 쓰기 차례(쓰기 문 · 쓰기 구간)를 기다린 뒤 적용 바로 앞의 재판정(TP3013-02) — 동기(메모리만). 기다리는 사이 서버가 닫았거나 세션 · 역할이 회수됐으면 던진다.
   * 사용자가 스스로 끊은 연결은 자격이 그대로면 버리지 않는다(이미 보낸 편집). 그런 연결은 알림이 actor를 고치지 못하므로 최신 역할 · 담당을 여기서 맞춘다.
   */
  function assertLive(ctl: DocCtl, c: Conn, ctx: Ctx, today: string): void {
    const why = ctl.closedReason(c) ?? closeReason(ctx, ctl.systemCode, today)
      ?? (goneSessions.has(ctx.sessionId) ? goneWhy(ctx.userId, today) : ctx.expiresAt <= Date.now() ? 'session-expired' : null);
    if (why) { ctl.countReject(why); throw deny(why, 4401); }
    const u = users.get(ctx.userId)?.user;
    if (u) ctx.actor = toActor(u);
    if (!canView(ctx.actor, ctl.systemCode, today)) { ctl.countReject('not-found'); throw deny('not-found', 4404); }
  }
  const sessionTimer = setInterval(() => {
    const ids = new Map<string, string>();
    for (const ctl of ctls.values()) for (const c of ctl.connections()) ids.set(c.context.sessionId, c.context.userId);
    if (ids.size === 0) return;
    store.liveSessions([...ids.keys()]).then((live) => {
      const now = Date.now();
      for (const [id, userId] of ids) { if (live.has(id)) sessionChecked.set(id, now); else void revocation.refresh(userId).catch(() => undefined).then(() => closeSession(id, goneWhy(userId, todayStr()))); }
    }).catch(() => undefined); // DB를 못 읽으면 다음 주기에(쓰기 메시지는 매번 확인하므로 그쪽에서 막힌다)
  }, cfg.sessionCheckMs);
  sessionTimer.unref();
  async function health() {
    const down = shuttingDown;
    const dbOk = down ? false : await store.ping();
    return { ok: !down && !shuttingDown && dbOk && revocation.alive && stateListener.alive, db: dbOk, listener: revocation.alive, stateListener: stateListener.alive, rpc: rpc !== null, shuttingDown: down || shuttingDown, docs: ctls.size };
  }
  await revocation.start();
  await stateListener.start();

  const server = new Server<Ctx>({
    port: cfg.port,
    address: cfg.host,
    quiet: true,
    stopOnSignals: false,
    // 저장은 onStoreDocument가 아니라 문서마다 한 줄 흐름 — 디바운스는 내리기 판단만 늦추므로 짧게
    debounce: 50,
    maxDebounce: 200,
    websocketOptions: { maxPayload: cfg.maxPayload },

    async onRequest({ request, response }: { request: IncomingMessage; response: ServerResponse }) {
      const path = (request.url ?? '').split('?')[0];
      if (path === '/healthz') {
        const h = await health();
        response.writeHead(h.ok ? 200 : 503, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify({ status: h.ok ? 'ok' : 'unavailable', ...h }));
      } else {
        response.writeHead(404, { 'Content-Type': 'text/plain' });
        response.end('not found');
      }
      throw null; // 기본 응답을 쓰지 않는다
    },

    async onUpgrade({ request, socket }: { request: IncomingMessage; socket: Socket }) {
      const origin = request.headers.origin;
      if (shuttingDown || !originAllowed(origin, request.headers.host)) {
        socket.write(shuttingDown ? 'HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n' : 'HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
        socket.destroy();
        throw null;
      }
    },

    async onAuthenticate({ requestHeaders, documentName, connectionConfig, instance, request, socketId }) {
      if (shuttingDown) throw deny('server-shutdown', 4503);
      const token = parseCookie(requestHeaders.get('cookie'), SESSION_COOKIE);
      const today = todayStr();
      const checkedAt = Date.now();
      const row = token ? await loadSession(pool, token) : null;
      const v = judgeSession(token, row, Date.now(), today, cfg.sessionIdleMin);
      if ('reason' in v) throw deny(v.reason, 4401);
      const name = parseDocName(documentName);
      // 삭제(30일 보관) 영역도 열람 범위 안이면 연다 — 조회 전용(T-P6-405 · D-190 · BH-model-527)
      const target = name ? await store.readTarget(name.areaId, name.ver, { held: true }) : null;
      const a = judgeAccess(v.actor, target, today);
      if ('deny' in a || !name || !target) throw deny('not-found', 4404);
      revocation.track(v.actor.id);
      sessionChecked.set(row!.sessionId, checkedAt);
      const ctx: Ctx = {
        actor: v.actor, userId: v.actor.id, sessionId: row!.sessionId, rev: v.rev, expiresAt: v.expiresAt,
        areaId: name.areaId, ver: name.ver, systemCode: target.systemCode, state: target.state, deleted: target.deleted, off: target.off,
      };
      // 문서를 먼저 적재한다(등록은 아직) — 적재에 걸리는 시간 동안 온 회수 · 로그아웃 · 역할 변경을 아래 재판정이 본다.
      // 재판정 중에는 이 문서를 쓰는 중으로 센다(수정 3 TP2403R2-01 — 다른 연결이 거부돼도 내리지 않는다).
      // 수정 4(TP2403R3-01): 센 수는 한 번만 푼다 — 재판정 반환 · 예외 · 인증 소켓 종료 · 재판정 기한 중 먼저 오는 것. 그 뒤 도착한 결과로는 등록하지 않는다
      holdVerify(documentName);
      let doc: Document | undefined;
      let released = false;
      let unwatch = (): void => undefined;
      const release = (): void => {
        if (!released) { released = true; dropVerify(documentName); unwatch(); }
        if (doc) unloadIfUnused(doc); // 이 연결 때문에 적재한 문서 — 쓰는 연결도 재판정 중인 연결도 없으면 내린다(등록됐으면 아무 일 없음)
      };
      unwatch = onSocketClose(request, release);
      try {
        doc = await instance.createDocument(documentName, request, socketId, connectionConfig, ctx);
        if (released) throw deny('session-invalid', 4401); // 적재 중에 소켓이 닫혔다
        const v = await deadline(verifyFresh(ctx, documentName, doc), cfg.authVerifyTimeoutMs);
        if (v === TIMED_OUT || released) throw deny('session-invalid', 4401); // 기한 넘김 · 그사이 소켓 종료 — 늦은 결과는 버린다(fail closed)
        connectionConfig.readOnly = v.readOnly;
      } catch (e) {
        release();
        throw e;
      }
      ctx.doc = doc;
      // 등록(인증 응답 → 같은 인스턴스 돌려받기 → 연결 추가)은 마이크로태스크로 끝난다 — 그 뒤에 푼다. 등록되지 못했으면 내린다
      setImmediate(release);
      return ctx;
    },

    async onLoadDocument({ document, documentName, context }) {
      const ctx = context as Ctx;
      // 재판정을 통과한 연결이 등록하면서 새 인스턴스를 적재하려 한다 — 그 인스턴스는 판정하지 않았으므로 받지 않는다(수정 3 TP2403R2-01)
      if (ctx.doc !== undefined) throw deny('load-failed', 4500);
      const ctl = new DocCtl(documentName, document, ctx.areaId, ctx.ver, ctx.systemCode, ctx.state, store, cfg);
      ctl.moveGuard = (keys) => moveHolds.blocked(documentName, keys) !== null; // T-P5-103 이동 중 막기
      ctl.deleted = ctx.deleted === true; // 삭제 보관 영역 — 첫 연결 등록 전부터 조회 전용(T-P6-405)
      ctl.off = ctx.off === true; // 사용 중지 영역도 같다(T-P6-407 · D-194 ①)
      gateDocSends(ctl, document); // 보내는 순간의 문(TP2602c-R2-01) — 첫 연결 등록 전에
      try {
        const r = await ctl.load();
        log(`[collab] 적재 ${documentName} — 재생 ${r.replayed}건 · ${r.ms.toFixed(0)}ms · 순번 ${ctl.lastSeq}`);
      } catch (e) {
        ctl.dispose();
        const why = (e as { reason?: string; detail?: string; message?: string });
        log(`[collab] 적재 실패 ${documentName} — ${why.detail ?? why.message ?? String(e)}`);
        throw deny('load-failed', 4500);
      }
      ctls.set(documentName, ctl);
      // 고정 칸 · 상태는 DB가 근거(D-040 ① · §13.1 재시작 안전) — 적재 때 버전 행을 다시 읽어 고정 · 상태를 맞춘다. 못 읽으면 적재 실패(fail closed)
      try {
        await freeze.apply(ctl, await store.readVersion(ctx.areaId, ctx.ver, { held: ctl.deleted }));
      } catch (e) {
        ctls.delete(documentName);
        ctl.dispose();
        log(`[collab] 적재 실패 ${documentName} — 버전 상태를 읽을 수 없음(${(e as Error).message})`);
        throw deny('load-failed', 4500);
      }
    },

    async afterLoadDocument({ documentName, document }) {
      const ctl = ctls.get(documentName);
      if (ctl && ctl.document === document) {
        ctl.attach();
        // 원본 문서를 열 때 그 영역 · 판의 미완료 이동 복구를 막고 이어서 처리(TP5103-01 — 적재를 기다리게 하지 않는다)
        if (moveRecovery && !shuttingDown) void moveRecovery.onOpen(ctl.areaId, ctl.ver);
      }
    },

    async connected({ connection, documentName, context }) {
      const ctl = ctls.get(documentName);
      const c = connection as Conn;
      // 재판정은 등록 전(onAuthenticate)에 끝났다. 그 뒤 알림 처리가 이미 이 연결을 닫을 목록에 넣으므로 여기서는 메모리만 다시 본다
      const ctx0 = context as Ctx;
      const today0 = todayStr();
      const why0 = closeReason(ctx0, ctx0.systemCode, today0) ?? (goneSessions.has(ctx0.sessionId) ? goneWhy(ctx0.userId, today0) : null);
      if (why0) { c.close({ code: 4401, reason: why0 }); return; }
      if (!sameInstance(ctx0, c.document) || !ctl || ctl.document !== c.document) { c.close({ code: 4500, reason: 'load-failed' }); return; }
      // 이 연결에만: 서버가 붙인 연결 id(결론 14)
      c.sendStateless(notice({ t: 'hello', conn: connId(c) }));
      if (!ctl) return;
      ctl.cancelIdle();
      // 버전 상태는 문서별 메모리(적재 · 알림 때 DB로 맞춤). 접속 때 읽은 값과 다르면 DB를 다시 읽는다 — 접속 때 값으로 덮지 않는다(늦게 온 옛 값이 review를 되돌리지 않게)
      if (ctl.state !== ctx0.state) await freeze.resync(documentName);
      c.readOnly = ctl.blockReason(c.context, todayStr()) !== null;
      c.sendStateless(notice(ctl.stateNotice(c)));
      // 편집할 수 있는 사람이 열었다 — 반려 · 회수로 끝난 엔터티 용어 신청의 미승인 물리명을 정리한다(F-943). 접속은 기다리지 않는다(실패는 로그만)
      if (!c.readOnly && !shuttingDown) {
        const p = settleEntityTerms(edits, ctl, c).finally(() => { settling.delete(p); });
        settling.add(p);
      }
    },

    // ── 메시지마다 자격 확인(§13.6 · 권한 영향 ④) — 메모리만 본다 ──
    async beforeHandleMessage({ connection, context, document, documentName, update }) {
      const ctx = context as Ctx;
      const today = todayStr();
      if (!sameInstance(ctx, document)) throw deny('load-failed', 4500); // 재판정하지 않은 인스턴스(수정 3 TP2403R2-01)
      const why = closeReason(ctx, ctx.systemCode, today) ?? (goneSessions.has(ctx.sessionId) ? goneWhy(ctx.userId, today) : null);
      if (why) throw deny(why, 4401);
      if (ctx.expiresAt <= Date.now()) throw deny('session-expired', 4401);
      const ctl = ctls.get(documentName);
      if (ctl) {
        // review 전환 열람 판정 중이면 끝날 때까지 이 문서의 메시지(읽기 포함)를 처리하지 않는다 · 그 판정이 닫은 연결이면 버린다(TP2602c-01)
        for (let g = ctl.readGate; g !== null; g = ctl.readGate) await g;
        const gone = ctl.closedReason(connection as Conn);
        if (gone) throw deny(gone, 4403);
      }
      if (ctl && !canView(ctx.actor, ctl.systemCode, today)) throw deny('not-found', 4404);
      // 세션 행(로그아웃 · 토큰 교체) — 쓰기 메시지는 매번, 그 밖은 확인한 지 sessionCheckMs가 지났을 때. 쓰기 구간 밖이라 기다려도 된다
      const stale = Date.now() - (sessionChecked.get(ctx.sessionId) ?? 0) > cfg.sessionCheckMs;
      if ((stale || isWriteMessage(update)) && !(await sessionStillThere(ctx.sessionId, ctx.userId))) throw deny(closeReason(ctx, ctx.systemCode, today) ?? goneWhy(ctx.userId, today), 4401);
      // 안전망(T-P6-407 · D-194 ②) — 쓰기 메시지마다 영역 정리 상태를 DB로 다시 본다: api 알림이 없거나(COLLAB_RPC_URL 없음 · collab 꺼짐) 늦어도
      // 사용 중지 · 삭제 뒤의 쓰기는 이어지는 쓰기 판정(beforeSync blockReason)이 read-only로 거부한다. 영역 행 기본 키 한 번 — 쓰기마다 하는 세션 행 확인과 같은 비용.
      // 이것은 빠른 거절이다 — 이 확인과 저장 사이에 정리가 커밋되면 저장 트랜잭션(Store.saveBatch 영역 행 FOR SHARE)이 거절한다(최종 판단 · TP6407-01)
      if (ctl && isWriteMessage(update)) {
        let s: Awaited<ReturnType<Store['readAreaState']>>;
        try { s = await store.readAreaState(ctl.areaId); } catch { throw deny('load-failed', 4500); } // 못 읽으면 거부(fail closed)
        ctl.applyAreaState(s, todayStr());
      }
    },

    // ── 쓰기 게이트 ──
    async beforeSync({ connection, context, document, documentName, type, payload }) {
      const ctl = ctls.get(documentName);
      const c = connection as Conn;
      const ctx = context as Ctx;
      if (!ctl) throw deny('load-failed', 4500);
      if (ctl.dead) throw deny('owner-conflict', 4409);
      // 최종 판정(§13.2 · TP2602c-R1-01 · 02) — 동기화 응답을 만들기 전 마지막 기다림 자리. 이 뒤 읽기(SyncStep1) 응답까지 기다림이 없다
      await admit(ctl, c, ctx);
      let today = todayStr();
      if (type === SYNC_STEP1) {
        c.readOnly = ctl.blockReason(ctx, today) !== null;
        seqAfterSync.add(c); // 동기화 응답(SyncStep2) 뒤 afterHandleMessage가 반영 순번을 보낸다(T-P2-406s)
        return; // 읽기 — 구간에 들어가지 않는다
      }
      if (type !== SYNC_STEP2 && type !== SYNC_UPDATE) {
        ctl.countReject('unsupported-sync-type');
        throw deny('unsupported-sync-type', 4400);
      }
      /** 이 메시지만 받지 않는다 — readOnly라 Hocuspocus가 반영하지 않는다(반영 · 저장 · 방송 · ACK 없음). afterHandleMessage가 되돌린다 */
      const refuse = (reason: Parameters<DocCtl['reject']>[1], issues?: Parameters<DocCtl['reject']>[2], detail?: Parameters<DocCtl['reject']>[3]): void => {
        c.readOnly = true;
        ctl.reject(c, reason, issues, detail);
      };
      const sessionGone = async (): Promise<boolean> => !(await sessionStillThere(ctx.sessionId, ctx.userId));
      const goneDeny = () => { const t = todayStr(); return deny(ctl.closedReason(c) ?? closeReason(ctx, ctl.systemCode, t) ?? goneWhy(ctx.userId, t), 4401); };
      // 참조 사본을 원본 새 판으로 바꾸는 갱신(T-P3-041)만 두 번 돈다 — 첫 판정이 알려 준 원본을 쓰기 구간 **밖에서** 읽고 처음부터 다시 판정한다.
      // 그동안 다른 연결의 쓰기는 지나가고, 이 연결의 뒤 메시지는 Hocuspocus가 이 메시지를 끝낼 때까지 기다린다(한 사람의 편집 차례는 그대로).
      let found: FoundSource[] | null = null;
      // D-175 새 참조 사본의 원본 영역 → 시스템(한 번 읽음) · 원본을 읽는 동안 문서를 붙들었는가
      let areaSys: Map<string, string> | undefined;
      // F-1176 이 갱신이 새로 쓰는 타입 → 사용 중지인가(읽은 것만 — 모르는 타입이 나오면 그것만 더 읽는다)
      let typeRetired: Map<string, boolean> | undefined;
      let held = false;
      // 서버 묶음 중이면 끝날 때까지 기다린다(T-P2-403b — 묶음 기한 안에 열린다). 기다린 뒤 문서가 내려갔으면 닫는다
      // 기다렸으면 세션 행을 다시 본다(알림 없는 로그아웃 — TP3013-02). 그 조회 동안 다음 묶음이 문을 닫았으면 다시 기다린다
      const waitGate = async (): Promise<void> => {
        while (ctl.writeGate !== null) {
          await ctl.writeGate;
          if (ctl.dead) throw deny('owner-conflict', 4409);
          if (await sessionGone()) throw goneDeny();
        }
      };
      try {
        for (;;) {
          await waitGate();
          if (ctl.dead) throw deny('owner-conflict', 4409);
          const entering = ctl.enter(c);
          const hold = entering instanceof Promise ? await entering : entering;
          today = todayStr();
          let wants: RefWant[] = [];
          let areas: string[] | null = null;
          let types: string[] | null = null;
          try {
            if (!ctl.keep(hold, document)) throw deny('load-failed', 4500);
            assertLive(ctl, c, ctx, today); // 마지막 기다림 뒤 — 여기부터 적용까지 기다림이 없다
            // 새 내용이 없는 동기화 응답(SyncStep2)은 쓰기가 아니다 — 판정 · 빈도에 세지 않는다
            if (type === SYNC_STEP2 && Y.snapshotContainsUpdate(Y.snapshot(document), payload)) {
              c.readOnly = ctl.blockReason(ctx, today) !== null;
              if (!c.readOnly) hold.accepted = true;
              return;
            }
            // 1) 재검사(권한 ③ ④)
            const blocked = ctl.blockReason(ctx, today);
            if (blocked !== null) return refuse(blocked); // read-only · frozen(고정 중 — T-P2-602c)
            // 2) 크기 상한
            if (payload.byteLength > cfg.maxUpdateBytes) return refuse('update-too-large');
            // 3) 빈도 상한 — 메시지마다 한 번(원본을 읽고 다시 도는 것은 세지 않는다)
            if (!held) {
              const rate = ctl.rateOf(c).take();
              if (rate === 'close') { ctl.countReject('rate-limited'); throw deny('rate-limited', 4429); }
              if (rate === 'limited') return refuse('rate-limited');
            }
            // 4) 통째 반영 · 5) 쓰기 검증(작업용 사본) — 원본 영역을 지금 볼 수 있는 원본만 근거로 쓴다
            // 새 참조 사본(참조 가져오기 — T-P5-103)도 같은 근거로 판정한다. 같은 시스템 판정은 설정과 상관없이 collab도 늘 한다(D-175 — areaSys)
            const t = ctl.trial(payload, found?.filter((f) => canView(ctx.actor, f.systemCode, today)).map((f) => f.source), areaSys, typeRetired);
            if (t.ok) {
              if (t.changed) ctl.markDailyFirst(today);
              if (t.fix.length > 0) ctl.stage(); // 사용자 갱신 + 보정을 한 저장으로(수정 1 TP2403-04)
              c.readOnly = false;
              hold.accepted = true;
              hold.changed = t.changed;
              hold.fix = t.fix;
              return;
            }
            if (t.areas) areas = t.areas; // D-175 새 참조 사본의 원본 영역 시스템을 읽고 처음부터 다시 판정
            else if (t.types) types = t.types; // F-1176 새로 쓰는 타입의 상태를 읽고 처음부터 다시 판정
            else if (!t.wants) return refuse(t.reason, t.issues, t.detail); // detail = MODEL_SUBTYPE_INVALID { entityId, reason }(T-P5-403)
            else wants = t.wants;
          } catch (e) {
            ctl.leave(hold);
            throw e;
          }
          if (!held) { document.addDirectConnection(); held = true; } // 읽는 동안 문서를 붙든다(편집자가 나가도 내리지 않게)
          ctl.leave(hold);
          if (types !== null) {
            // F-1176 타입 상태 — 잠그지 않는 조회(최종 판단은 저장 트랜잭션의 공유 자문 잠금). 읽은 것은 이 메시지의 다음 판정에 쓴다
            try {
              typeRetired = new Map([...(typeRetired ?? []), ...(await store.retiredTypes(types))]);
            } catch {
              ctl.countReject('load-failed');
              throw deny('load-failed', 4500);
            }
            // 조회를 기다리는 동안 끝난 세션을 DB에서 다시 본다(TP3013-02 · 수정 1 TP5412-02와 같음)
            if (await sessionGone()) throw goneDeny();
            continue;
          }
          if (areas !== null) {
            // D-175 같은 시스템 판정 근거 — 영역 → 시스템 한 번 조회(본문 · 권한은 읽지 않음). 한 메시지에 한 번만(다음 판정은 areaSys로)
            try {
              areaSys = await store.areaSystems(areas);
            } catch {
              ctl.countReject('load-failed');
              throw deny('load-failed', 4500);
            }
            // 수정 1 TP5412-02: 조회를 기다리는 동안 끝난 세션(폐기 · 강제 로그아웃 — 알림 없음)을 DB에서 다시 본다 — 끝났으면 저장 · ACK 없이 닫는다(TP3013-02)
            if (await sessionGone()) throw goneDeny();
            continue;
          }
          found = [];
          // 원본과 이 사람의 **지금** 권한을 한 스냅샷에서 읽는다(TP3041-01). 읽는 동안 서버 묶음이 문을 닫았으면 기다린 뒤 다시 읽는다 — 옛 권한으로 적용하지 않게
          do {
            await waitGate();
            let r: Awaited<ReturnType<Store['refSources']>>;
            try {
              r = await refReads.run(() => store.refSources(wants, ctx.sessionId, (u, sys) => canView(toActor(u), sys, todayStr())));
            } catch {
              ctl.countReject('load-failed');
              throw deny('load-failed', 4500);
            }
            if (r.session === null || r.session.userId !== ctx.userId) {
              await sessionGone(); // 사용자를 다시 읽어 닫는 이유를 맞추고 그 세션의 연결을 닫는다(F-804)
              throw goneDeny();
            }
            onUserChanged({ userId: ctx.userId, user: r.session.user }); // 알림보다 먼저 본 권한 — 아래 assertLive · blockReason이 이것으로 판정한다
            found = r.found;
          } while (ctl.writeGate !== null);
          // 스냅샷의 세션은 조회를 시작한 때의 것 — 그 뒤 커밋된 로그아웃(회수 알림이 적용보다 늦음)을 적용 전에 DB에서 다시 본다(F-1148 · TP6G6B3-02).
          // 이 뒤 적용까지는 waitGate(기다리면 다시 봄)와 메모리 판정(assertLive)뿐이다
          if (await sessionGone()) throw goneDeny();
        }
      } finally {
        if (held) {
          document.removeDirectConnection();
          setImmediate(() => unloadIfUnused(document)); // 적용이 끝난 뒤 — 쓰는 연결이 없으면 내린다
        }
      }
    },

    async afterHandleMessage({ connection, context, document, documentName }) {
      const ctl = ctls.get(documentName);
      const c = connection as Conn | undefined;
      // 첫 동기화(SyncStep1 읽기) 응답은 이미 보냈다(Hocuspocus readSyncStep1 → send) — 그 뒤 같은 연결 순서로 지금 저장 순번(T-P2-406s)
      if (ctl && c && seqAfterSync.delete(c) && ctl.document === document) ctl.sendSeq(c);
      const hold = ctl && c ? ctl.holdOf(c) : null;
      if (!ctl || !hold || !c) return;
      try {
        if (!hold.accepted) return;
        if (hasPending(document)) {
          // 자체 검사(일어나면 안 됨): 사본에서는 빠짐없이 반영된 묶음이 실제 문서에 보류를 남겼다 — 보류를 버리고 사본을 다시 만들고 연결을 끊는다
          document.store.pendingStructs = null;
          document.store.pendingDs = null;
          ctl.drifted();
          c.close({ code: 4500, reason: 'load-failed' });
          return;
        }
        if (hold.fix.length > 0) {
          for (const g of ctl.applyFix(hold.fix)) ctl.broadcastContent({ t: 'fixed', ids: g.ids, grp: g.grp }); // 관계 id를 담는다 — 보내는 문을 지난다(F-553)
        }
        if (hold.entry !== null) return; // 반영됨 — 저장 뒤 ACK
        if (hold.changed) { ctl.drifted(); return; } // 자체 검사: 사본만 앞섰다
        ctl.enqueueAck(c); // 서버가 이미 가진 내용 — 앞선 갱신 저장 뒤 ACK만
      } finally {
        ctl.unstage();
        ctl.leave(hold);
        c.readOnly = ctl.blockReason(context as Ctx, todayStr()) !== null;
      }
    },

    async beforeUnloadDocument({ documentName, document }) {
      const ctl = ctls.get(documentName);
      if (!ctl || ctl.document !== document || ctl.dead) return;
      // 서버 묶음 중에는 내리지 않는다 — 묶음이 끝나면(직접 연결을 놓을 때) 다시 부른다
      if (ctl.batchActive) throw {};
      // 대기열을 비운다 — 실패하면 던져서 문서를 메모리에 남긴다(다시 시도는 저장 흐름이).
      // F-395: 재시도가 성공해 대기열이 비면 그때 연결이 없고 재판정 중도 아니면 다시 내린다(연결이 다시 생겼으면 내리지 않음)
      try {
        await ctl.flush();
      } catch (e) {
        ctl.retryUnloadWhenSaved(() => { void hocuspocus.unloadDocument(document); }, () => !document.isDestroyed && document.getConnectionsCount() === 0 && !verifying.has(documentName));
        throw e;
      }
      await ctl.maybePeriodic(true);
      // 재판정 중인 연결이 있으면 내리지 않는다(수정 3 TP2403R2-01) — 기다린 뒤에 본다(Hocuspocus는 이 훅 다음에 기다림 없이 내린다). 재판정이 끝나면 unloadIfUnused가 다시 부른다
      if (verifying.has(documentName)) throw {};
      if (!shuttingDown && cfg.unloadIdleMs > 0 && !ctl.idleElapsed) {
        ctl.holdIdle(() => { void hocuspocus.unloadDocument(document); });
        throw {}; // 이번 내리기는 멈춘다 — unloadIdleMs 뒤 다시
      }
    },

    async afterUnloadDocument({ documentName }) {
      const ctl = ctls.get(documentName);
      if (ctl && ctl.document.isDestroyed) {
        ctl.dispose();
        ctls.delete(documentName);
      }
    },
  });
  const hocuspocus = server.hocuspocus;

  // ── 인증 소켓 종료 알림(수정 4 TP2403R3-01) ──
  // 등록 전 연결은 Hocuspocus 훅(onDisconnect)이 없다 — 공개 API handleConnection이 만든 연결의 handleClose(소켓 close 때 서버 통합이 부른다)를 감싸
  // 그 연결 요청(onAuthenticate의 request와 같은 객체)에 걸린 함수를 부른다. 인증 시간 초과(terminate)도 소켓을 닫으므로 handleClose로 온다.
  const closeWatch = new WeakMap<object, Set<() => void>>();
  const closedRequests = new WeakSet<object>();
  const handleConnection = hocuspocus.handleConnection.bind(hocuspocus);
  hocuspocus.handleConnection = (incoming, request, defaultContext) => {
    const cc = handleConnection(incoming, request, defaultContext);
    const handleClose = cc.handleClose.bind(cc);
    cc.handleClose = (event) => {
      closedRequests.add(request);
      const fns = closeWatch.get(request);
      closeWatch.delete(request);
      try { handleClose(event); } finally { for (const f of fns ?? []) f(); }
    };
    return cc;
  };
  function onSocketClose(request: object, fn: () => void): () => void {
    if (closedRequests.has(request)) { queueMicrotask(fn); return () => undefined; }
    let fns = closeWatch.get(request);
    if (!fns) closeWatch.set(request, (fns = new Set()));
    const set = fns;
    set.add(fn);
    return () => { set.delete(fn); };
  }
  await server.listen();
  const port = server.address.port;
  log(`[collab] 듣는 중 ${cfg.host}:${port}`);

  // ── 내부 RPC(T-P2-403b 묶음 적용 · 602c freeze가 같은 서버에 경로를 더한다) ──
  const kinds = defaultBatchKinds();
  for (const k of opts.kinds ?? []) kinds.set(k.kind, k);
  const recovery = new MoveRecovery({ ...edits, kinds, moveHolds }, { locks: pgMoveLocks(lockPool) });
  moveRecovery = recovery;
  // 비밀 파일이 없으면 RPC를 띄우지 않는다(infra 98 · 211 — 운영 설정 누락을 숨기지 않음: /healthz rpc false + 로그). 편집 연결은 그대로
  if (readSecrets(cfg.rpcSecretFile).length === 0) {
    log(`[collab] 내부 RPC 비밀 파일을 읽을 수 없습니다(${cfg.rpcSecretFile}) — 내부 RPC(묶음 적용 · 확정 신청 고정)를 띄우지 않습니다`);
  } else {
    rpc = await startRpc({
      host: cfg.rpcHost, port: cfg.rpcPort, secretFile: cfg.rpcSecretFile, log,
      routes: [batchRoute({ ...edits, kinds, moveHolds }), moveRoute({ ...edits, kinds, moveHolds, moveRecovery: recovery }), areaHoldRoute({ ...edits, moveHolds }), areaStateRoute({ ctls, store, log }), ...editRoutes(edits), ...freezeRoutes(freeze, () => shuttingDown, log)],
    });
    log(`[collab] 내부 RPC 듣는 중 ${cfg.rpcHost}:${rpc.port}`);
  }
  freeze.startSweeper();
  recovery.start(cfg.moveRecoverMs, Math.min(5_000, cfg.moveHoldMs)); // F-1609 · F-1617 막기 DB 대조는 막기 기한 정리와 같은 주기

  async function shutdown(): Promise<{ unsaved: number; ms: number }> {
    const t0 = Date.now();
    const deadline = t0 + cfg.shutdownMs;
    const left = () => Math.max(0, deadline - Date.now());
    shuttingDown = true;
    clearInterval(sessionTimer);
    clearInterval(moveTimer);
    recovery.stop();
    // 새 묶음은 503, 진행 중인 묶음은 끝내거나(커밋 · 반영) 되돌린 뒤 저장 흐름을 비운다(TP2403b-08).
    // 종료 기한 안에 끝나지 않으면 취소 신호로 되돌리고, 되돌림(또는 커밋 · 반영)이 확인될 때까지 기다린 뒤에만 문서 · 풀을 정리한다.
    // 취소 뒤 남는 일은 묶음 기한(문장마다 statement_timeout = 남은 시간) · 적재 기한 안에서 끝난다 — 그 합에 여유를 더한 만큼만 기다린다(멈춤 방지).
    freeze.stop();
    if (rpc) {
      rpc.stopAccepting();
      await stopBatches(rpc, () => batchAbort.abort(), left(), log, cfg.batchTimeoutMs + cfg.loadTimeoutMs + 5_000);
      await rpc.close(0);
    }
    // 용어 신청 정리(F-943)도 커밋 · 반영 또는 되돌림까지 기다린다 — 취소하면 차례 대기는 바로 빠지고, 시작한 트랜잭션은 문장 기한 안에 끝난다
    batchAbort.abort();
    await Promise.all(settling);
    const today = todayStr();
    for (const ctl of ctls.values()) { ctl.shuttingDown = true; ctl.sweep(today); }
    const saved = await within(Promise.all([...ctls.values()].map(async (ctl) => { await ctl.flush(); await ctl.maybePeriodic(true); })), Math.max(left(), 1_000));
    const unsaved = [...ctls.values()].reduce((n, c) => n + c.pendingUpdates, 0);
    if (!saved || unsaved > 0) log(`[collab] 종료 — 저장하지 못한 갱신 ${unsaved}건(클라이언트가 ACK 없는 편집을 다시 보낸다)`);
    for (const ctl of ctls.values()) {
      ctl.cancelIdle();
      for (const c of ctl.connections()) c.close({ code: 4503, reason: 'server-shutdown' });
    }
    await within(server.destroy(), left());
    await revocation.stop().catch(() => undefined);
    await stateListener.stop().catch(() => undefined);
    await within(pool.end(), Math.max(left(), 500));
    await within(lockPool.end(), Math.max(left(), 500));
    return { unsaved, ms: Date.now() - t0 };
  }

  return { port, url: `ws://127.0.0.1:${port}`, hocuspocus, store, revocation, ctls, health, shutdown, rpc, rpcUrl: rpc ? `http://127.0.0.1:${rpc.port}` : null, freeze, stateListener, moveRecovery: recovery };
}

const TIMED_OUT = Symbol('timed-out');
/** 정한 시간 안에 끝나면 그 값, 넘기면 TIMED_OUT(늦게 끝난 결과 · 오류는 버린다). 오류는 그대로 던진다 */
async function deadline<T>(p: Promise<T>, ms: number): Promise<T | typeof TIMED_OUT> {
  let timer: NodeJS.Timeout | undefined;
  p.catch(() => undefined); // 기한 뒤의 거부가 처리되지 않은 거부로 남지 않게
  try {
    return await Promise.race([p, new Promise<typeof TIMED_OUT>((r) => { timer = setTimeout(() => r(TIMED_OUT), ms); })]);
  } finally {
    clearTimeout(timer);
  }
}

/** 정한 시간 안에 끝나면 true(실패해도 끝난 것) */
async function within(p: Promise<unknown>, ms: number): Promise<boolean> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([p.then(() => true, () => true), new Promise<boolean>((r) => { timer = setTimeout(() => r(false), ms); })]);
  } finally {
    clearTimeout(timer);
  }
}

export type { Document };
