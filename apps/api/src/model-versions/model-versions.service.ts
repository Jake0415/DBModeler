import { createHash, randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import { insertAudit, isOpenDocKeyConflict, readTypeRuleVer, schema, workColsOf, workOfRow, type DbTx } from '@neodb/db';
import {
  ERRORS, apprDocKey, checkWorkSetBody, freezeExpiresAt, freezeStateOf, modelFreezeTtlSec, notifyOutbox, snapHashLabel, workAuditAct,
  type Actor, type AuditValues, type CcCandidateList, type ModelFreezeResult, type ModelNextVersionResult, type ModelSnapshotKind, type ModelSnapshotMeta,
  type ModelSubmitResult, type ModelUnfreezeReason, type ModelVersionState, type WorkState,
} from '@neodb/domain';
import { toSnapshot } from '@neodb/model-doc';
import { canUser, canUserSeeDoc, ccCandidatesOf, lineFor, lineGaps, planWorkSet, snapshotHash, startNextModelVersion, type ModelCheckModel, type PermId, type RulesCtx } from '@neodb/rules';
import { InjectDb, type Db } from '../common/db.provider.js';
import { AppError, fail } from '../common/errors.js';
import { putOutbox } from '../common/outbox.js';
import { histAt, loadDoc, loadHist, loadRulesCtx, nextApprDocId, toApprovalDoc } from '../approvals/approvals.sql.js';
import { areaFor, type AreaInfo, type SystemInfo } from '../outputs/basis.js';
import { COLLAB_RPC, CollabRpcError, type CollabRpc } from './collab-rpc.client.js';
import { blockedDetailOf, checkModelOf, physModelFor, runModelCheck, submitMetaOf, type ModelCheckRun } from './model-check.ctx.js';
import { loadCheckPolicy } from '../rules-policy/policy-read.js';
import { badFormat, encodeItemsCursor, parseItemsQuery, parseSnapshotQuery, parseSubmit, parseVer } from './model-versions-input.js';
import {
  baseBody, docAtSeq, docsOfSnapshots, metaOf, notifyVersion, openModelDocId, snapRow, snapRowsByHash, snapRowsByIds, versionRow, versionRows, type SnapRow, type VersionRow,
} from './model-versions.sql.js';
import { filterItemRows, snapshotItemRows, type SnapshotItemRow } from './snapshot-items.js';
import { checkBlocked, runSubmit, stdUnjudged } from './submit-flow.js';
import { docVisibleOf, snapshotDocAccess } from './visible-doc.js';
import { WORK_ACTION, WORK_AUDIT_WHY, workSetOutcome } from './work-state.js';

/** 쓰기 요청 출처 — 감사 IP · 세션 rev · 요청 id(collab RPC X-Request-Id) */
export interface WriteOrigin { ip: string | null; rev: number | null; requestId: string }

const MV = schema.modelVersions, SNAP = schema.snapshots, D = schema.documents, H = schema.docHistory, U = schema.users, AREA = schema.areas, SYS = schema.systems;

/**
 * 내부 고정 키(TP2602-02) — collab 고정 · DB freeze_key의 소유자 = 사용자 + 신청 시도. HTTP Idempotency-Key는 사용자별 범위라 원문을 그대로 쓰면
 * 두 사용자가 같은 키로 같은 고정을 나눠 갖고, 한쪽 실패가 다른 쪽 고정을 풀 수 있다. 사용자 · 키는 해시 앞 24자(추적용), 시도는 새 UUID(65자 — 계약 1 ~ 128자).
 */
export const freezeOwnerOf = (userId: string, key: string): string => `mv:${createHash('sha256').update(`${userId}\n${key}`).digest('hex').slice(0, 24)}:`;
export const freezeKeyOf = (userId: string, key: string, attempt: string = randomUUID()): string => `${freezeOwnerOf(userId, key)}${attempt}`;

export interface ModelVersionSummaryDto {
  ver: number; state: ModelVersionState; baseVer: number | null; rev: number;
  freeze: { state: 'open' | 'frozen' | 'expired'; seq: number; at: string; by: string; expiresAt: string } | null;
  snapshot: ModelSnapshotMeta | null; docId: string | null;
  /** 호출자가 docId 문서를 열람할 수 있나(F-741 · 계약 ModelVersionSummary.docVisible) */
  docVisible: boolean;
  /** 작성 상태 기록 — 없으면 null(계약 조각 model-work WorkVersionFields) */
  work: WorkState | null;
}
export interface SnapshotItemPageDto { items: SnapshotItemRow[]; nextCursor: string | null; total: number; snapshotHash: string; baseVer: number | null; baseHash: string | null }

/** 감사 act(apps/api audit/kinds.ts ACT_KIND에 종류를 더한다) */
export const SUBMIT_ACT = '확정 신청';
export const SUBMIT_FAIL_ACT = '확정 신청 실패 — 고정 해제';
export const TAKEOVER_ACT = '확정 신청 고정 이어받기';
export const NEXT_VERSION_ACT = '모델 작업 버전 시작';

/**
 * 호출자가 그 결재 문서를 볼 수 있나 — 결재 열람과 같은 판정(@neodb/rules canUserSeeDoc · 설계 §13.2: 결재 중 = 신청자 · 결재선 · 할당 업무 담당자 …).
 * 문서가 없거나 계정 행이 없으면 false.
 */
export async function canSeeDocId(db: Db | DbTx, viewerId: string, docId: string): Promise<boolean> {
  const d = await loadDoc(db, docId);
  if (!d) return false;
  const [{ ctx, users }, hist] = await Promise.all([loadRulesCtx(db), loadHist(db, [d.id])]);
  return canUserSeeDoc(ctx, users.get(viewerId), toApprovalDoc(d, hist.get(d.id) ?? []));
}

/**
 * 편집 중이 아닌 버전에 확정 신청(BH-model-358 · 목업 model.html 1525) — 진행 중 신청 문서가 있으면 409 CONFLICT_DUPLICATE
 * (문구 ‘이미 진행 중인 확정 신청 <문서>이 있습니다’ · detail { reason: in_review, docId, state: review }), 없으면 그대로 409 CONFLICT_STATE.
 * 문서 번호는 호출자가 그 문서를 볼 수 있을 때만(TPG6F10-01 — 같은 영역의 다른 모델러는 진행 중 문서를 못 본다): 못 보면 번호 없이
 * ‘이미 진행 중인 확정 신청이 있습니다’ · detail { reason: in_review, state: review }(코드는 그대로).
 */
async function notEditError(db: Db | DbTx, viewerId: string, areaId: string, ver: number, state: string | null, reason: 'not_edit' | 'open_doc' = 'not_edit'): Promise<AppError> {
  const docId = state === 'review' || reason === 'open_doc' ? await openModelDocId(db, areaId, ver) : null;
  if (docId) {
    if (await canSeeDocId(db, viewerId, docId))
      return new AppError(ERRORS.CONFLICT_DUPLICATE.status, 'CONFLICT_DUPLICATE', `이미 진행 중인 확정 신청 ${docId}이 있습니다`, undefined, { reason: 'in_review', docId, state: 'review' });
    return new AppError(ERRORS.CONFLICT_DUPLICATE.status, 'CONFLICT_DUPLICATE', '이미 진행 중인 확정 신청이 있습니다', undefined, { reason: 'in_review', state: 'review' });
  }
  return fail('CONFLICT_STATE', { action: '확정 신청' }, { detail: reason === 'open_doc' ? { reason } : { reason, state } });
}
/** 고정 해제 이유 → 감사 문구 */
export const UNFREEZE_WHY: Readonly<Record<ModelUnfreezeReason, string>> = {
  check_failed: '모델 검증 막음 · 표준 판정 실패',
  commit_failed: '사본 해시 불일치 · 커밋 실패',
  cancelled: '그사이 작업본 · 상태가 바뀜',
  expired: '고정 만료',
};

const iso = (d: Date | string) => (d instanceof Date ? d : new Date(d)).toISOString();
const STEP_NAME: Record<string, string> = { da: 'DA 승인', biz: '업무 검토', final: '최종 승인' };

interface Pre {
  expectedSeq: number; key: string; fkey: string; takeover: string | null; me: Actor; area: AreaInfo; system: SystemInfo; v: VersionRow;
  input: ReturnType<typeof parseSubmit>; origin: WriteOrigin;
}
interface Built { hash: string; body: Record<string, unknown>; model: ModelCheckModel }
interface Checked { detail: ReturnType<typeof blockedDetailOf>; stdJudged: boolean; run: ModelCheckRun }

/**
 * 모델 버전(T-P2-602) — 목록 · 확정 신청(고정 → 검증 → 커밋) · 사본 조회 · 제출 사본 항목 · 다음 작업 버전 · 참조자 후보.
 * 계약 조각 packages/api-client/contract/fragments/model-versions.openapi.json 그대로. 트랜잭션 주인 = modeling(설계 §13.5).
 * 권한: 가드(@Can) + 서비스 재검사(지금 DB의 사용자 · 영역 범위 — 범위 밖 403 FORBIDDEN_SCOPE). 결재 중 · 반려 · 회수 사본은 연결 결재 문서 열람(canUserSeeDoc),
 * 못 보면 404(존재를 숨김 — APPR_HIDDEN_ERROR). 확정본은 모델 열람 범위로(F-449).
 */
@Injectable()
export class ModelVersionsService {
  private readonly log = new Logger('ModelVersions');
  private readonly ttlSec = modelFreezeTtlSec(process.env.MODEL_FREEZE_TTL_SEC);

  constructor(@InjectDb() private readonly db: Db, @Inject(COLLAB_RPC) private readonly rpc: CollabRpc) {}

  /* ---------- 공통 ---------- */

  /** 지금 DB의 실행자 · 판정 입력 — 사용자 행이 없으면 403 FORBIDDEN_STALE_PERMISSION */
  private async who(q: Db | DbTx, actor: Actor): Promise<{ ctx: RulesCtx; me: Actor & { sessRev: number } }> {
    const { ctx, users } = await loadRulesCtx(q);
    const me = users.get(actor.id);
    if (!me) throw fail('FORBIDDEN_STALE_PERMISSION');
    return { ctx, me };
  }

  private async area(q: Db | DbTx, ctx: RulesCtx, me: Actor, areaId: string, pid: PermId, action: string, includeHeld = false) {
    return areaFor(q, { ctx, actor: me }, areaId, pid, action, includeHeld);
  }

  /** 멱등 키 차지 · 재생 전 범위 검사(@IdempotencyScope — F-351 꼴): 지금 DB의 계정으로 그 영역 권한 */
  async assertScope(actor: Actor, areaId: string, pid: PermId): Promise<void> {
    const { ctx, me } = await this.who(this.db, actor);
    await this.area(this.db, ctx, me, areaId, pid, pid === 'model.submit' ? '확정 신청' : '작업 버전을 시작');
  }

  /** sysCode = 그 영역의 시스템 코드(F-718 · 설계 §13.6 — 감사 행에 시스템 범위). 모든 버전 동작 감사가 영역을 안다 */
  private async audit(tx: DbTx, me: Actor, ip: string | null, a: { act: string; target: string; why: string; sysCode: string; before?: AuditValues | null; after?: AuditValues | null }, verb: string) {
    try {
      await insertAudit(tx, { actor: { id: me.id, name: me.name }, for: null, ip, kind: 'work', act: a.act, target: a.target, why: a.why, sysCode: a.sysCode, before: a.before ?? null, after: a.after ?? null });
    } catch {
      throw fail('SERVER_AUDIT_FAILED', { verb });
    }
  }

  /* ---------- 목록(modelVersionsList) ---------- */

  async list(actor: Actor, areaId: string): Promise<{ items: ModelVersionSummaryDto[]; latestConfirmed: number | null }> {
    const { ctx, me } = await this.who(this.db, actor);
    // 보관 중 영역도 조회 전용으로 열 수 있게 버전 목록을 준다(T-P6-405 · D-190 · BH-model-527)
    const { area } = await this.area(this.db, ctx, me, areaId, 'model.view', '모델을 조회', true);
    const vs = await versionRows(this.db, area.id);
    const ids = vs.map((v) => v.snapshotId).filter((x): x is string => !!x);
    const [snaps, docs] = await Promise.all([snapRowsByIds(this.db, ids), docsOfSnapshots(this.db, ids)]);
    const byId = new Map(snaps.map((s) => [s.id, s]));
    const now = new Date();
    const items = vs.map((v): ModelVersionSummaryDto => {
      const freeze = v.frozenSeq !== null && v.frozenAt && v.freezeExpiresAt && v.frozenBy
        ? { state: freezeStateOf(v, now), seq: Number(v.frozenSeq), at: iso(v.frozenAt), by: v.frozenBy, expiresAt: iso(v.freezeExpiresAt) }
        : null;
      const base = { ver: v.ver, state: v.state, baseVer: v.baseVer, rev: Number(v.rev), freeze, work: workOfRow(v) };
      const s = v.snapshotId ? byId.get(v.snapshotId) : undefined;
      if (!s) return { ...base, snapshot: null, docId: null, docVisible: false };
      // 사본 조회(getSnapshot)와 같은 규칙(TP2602-05 — snapshotDocAccess): 결재 중 제출 사본은 그 문서를 볼 수 있는 사람에게만(그 밖은 null — 화면은 마지막 확정본, §13.2 324),
      // 확정본은 모델 열람 범위로 사본 메타 · docId는 연결 문서 중 볼 수 있는 가장 최근 것(F-449)
      const access = snapshotDocAccess(ctx, me, { snapshotId: s.id, version: v, docs: docs.get(s.id) ?? [] });
      // docVisible(F-741) — 그 docId 문서를 호출자가 열람할 수 있나(링크 여부)
      return access
        ? { ...base, snapshot: metaOf(s), docId: access.docId, docVisible: docVisibleOf(ctx, me, docs.get(s.id) ?? [], access.docId) }
        : { ...base, snapshot: null, docId: null, docVisible: false };
    });
    const conf = vs.find((v) => v.state === 'confirmed');
    return { items, latestConfirmed: conf?.ver ?? null };
  }

  /* ---------- 사본 조회(modelVersionsGetSnapshot) ---------- */

  async getSnapshot(actor: Actor, areaId: string, rawVer: string, rawQ: Record<string, unknown>): Promise<{ meta: ModelSnapshotMeta; kind: ModelSnapshotKind; docId: string | null; body: Record<string, unknown> }> {
    const ver = parseVer(rawVer);
    const q = parseSnapshotQuery(rawQ);
    const { ctx, me } = await this.who(this.db, actor);
    const { area } = await this.area(this.db, ctx, me, areaId, 'model.view', '모델을 조회');
    const v = await versionRow(this.db, area.id, ver);
    if (!v) throw fail('NOT_FOUND');
    let cands: SnapRow[];
    if (q.snapshotId) {
      // ① 사본 id — 그 버전 것이 아니거나 같이 온 해시와 다르면 404
      const s = await snapRow(this.db, q.snapshotId);
      if (!s || s.areaId !== area.id || s.ver !== ver || (q.hash && s.hash !== q.hash)) throw fail('NOT_FOUND');
      cands = [s];
    } else if (q.hash) {
      // ② 해시만 — 열람할 수 있는 것 중 결재 중 > 확정 > 가장 최근
      cands = await snapRowsByHash(this.db, area.id, ver, q.hash);
    } else {
      // ③ 둘 다 없음 — 지금 스냅샷(review = 제출 사본, confirmed = 확정본), edit은 404(작업본은 WS /collab)
      if (v.state === 'edit' || !v.snapshotId) throw fail('NOT_FOUND');
      const s = await snapRow(this.db, v.snapshotId);
      if (!s) throw fail('NOT_FOUND');
      cands = [s];
    }
    const docs = await docsOfSnapshots(this.db, cands.map((s) => s.id));
    const RANK: Record<ModelSnapshotKind, number> = { review: 0, confirmed: 1, ended: 2 };
    const ok = cands
      .map((s, i) => {
        const access = snapshotDocAccess(ctx, me, { snapshotId: s.id, version: v, docs: docs.get(s.id) ?? [] });
        return access ? { s, kind: access.kind, docId: access.docId, i } : null;
      })
      .filter((x): x is NonNullable<typeof x> => !!x)
      .sort((a, b) => RANK[a.kind] - RANK[b.kind] || a.i - b.i);
    const pick = ok[0];
    if (!pick) throw fail('NOT_FOUND');
    return { meta: metaOf(pick.s), kind: pick.kind, docId: pick.docId, body: pick.s.body ?? {} };
  }

  /* ---------- 제출 사본 항목(approvalsListSnapshotItems) ---------- */

  async listSnapshotItems(actor: Actor, rawDocId: string, rawQ: Record<string, unknown>): Promise<SnapshotItemPageDto> {
    const q = parseItemsQuery(rawQ);
    const { ctx, me } = await this.who(this.db, actor);
    if (!canUser({ ...ctx, users: [] }, me, 'model.view')) throw fail('FORBIDDEN_STALE_PERMISSION');
    const d = rawDocId.length >= 1 && rawDocId.length <= 64 ? await loadDoc(this.db, rawDocId) : undefined;
    if (!d || d.type !== 'model') throw fail('NOT_FOUND');
    const hist = (await loadHist(this.db, [d.id])).get(d.id) ?? [];
    // 볼 수 없거나 사전 문서면 404(존재를 숨김) — 확정본 사본이어도 이 경로는 경로의 결재 문서로 판정(F-449는 modelVersionsGetSnapshot)
    if (!canUserSeeDoc(ctx, me, toApprovalDoc(d, hist))) throw fail('NOT_FOUND');
    const hashLabel = d.snapshotHash ? snapHashLabel(d.snapshotHash) : '';
    if (!d.snapshotId) return { items: [], nextCursor: null, total: 0, snapshotHash: hashLabel, baseVer: null, baseHash: null };
    const s = await snapRow(this.db, d.snapshotId);
    if (!s) throw fail('NOT_FOUND');
    const meta = { snapshotHash: snapHashLabel(s.hash), baseVer: s.baseVer, baseHash: s.baseHash ? snapHashLabel(s.baseHash) : null };
    // 이전 판(legacy) 사본은 본문이 빈 제출본 — 줄 없음
    if (s.origin === 'legacy') return { items: [], nextCursor: null, total: 0, ...meta };
    const base = await baseBody(this.db, s.areaId, { ver: s.baseVer, hash: s.baseHash });
    const rows = filterItemRows(snapshotItemRows(s.body, base), q);
    const page = rows.slice(q.offset, q.offset + q.limit);
    const next = q.offset + q.limit < rows.length ? encodeItemsCursor(q.offset + q.limit) : null;
    return { items: page, nextCursor: next, total: rows.length, ...meta };
  }

  /* ---------- 참조자 후보(modelVersionsListCcCandidates) ---------- */

  async ccCandidates(actor: Actor, areaId: string): Promise<CcCandidateList> {
    const { ctx, me } = await this.who(this.db, actor);
    const { area } = await this.area(this.db, ctx, me, areaId, 'model.submit', '참조자 후보를 조회');
    return ccCandidatesOf(ctx.users, me.id, area.systemCode);
  }

  /* ---------- 다음 작업 버전(modelVersionsStartNext) ---------- */

  async startNext(actor: Actor, areaId: string, rawVer: string, origin: WriteOrigin): Promise<ModelNextVersionResult> {
    const ver = parseVer(rawVer);
    return this.db.transaction(async (tx) => {
      const me = await this.freshActor(tx, actor, origin);
      const { ctx } = await loadRulesCtx(tx);
      const { area } = await this.area(tx, ctx, me, areaId, 'model.edit', '작업 버전을 시작');
      if (!canUser(ctx, me, 'model.edit', { area: area.id })) throw fail('FORBIDDEN_STALE_PERMISSION');
      // 영역마다 한 번에 하나(부분 고유 색인 model_versions_open_uq 경합 전에 줄 세움)
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`model:versions:${area.id}`}, 0))`);
      const vs = await versionRows(tx, area.id);
      const latest = vs[0];
      // F-505 — 경로 ver 행이 없으면 404(없는 확정본에서 시작할 수 없다 — not_confirmed + state confirmed를 함께 내지 않는다)
      if (!latest || !vs.some((v) => v.ver === ver)) throw fail('NOT_FOUND');
      const r = startNextModelVersion({ ver: latest.ver, state: latest.state, baseVer: latest.baseVer }, ver);
      if (r.kind === 'open') return { ver: r.ver, baseVer: r.baseVer, state: r.state, rev: Number(latest.rev), created: false };
      if (r.kind === 'create') {
        await tx.insert(MV).values({ areaId: area.id, ver: r.ver, state: r.state, baseVer: r.baseVer });
        await this.audit(tx, me, origin.ip, { sysCode: area.systemCode, act: NEXT_VERSION_ACT, target: `${area.name} v${r.ver}`, why: `확정본 v${r.baseVer}에서 다음 작업 버전을 시작`, after: { ver: r.ver, baseVer: r.baseVer } }, '작업 버전 시작');
        return { ver: r.ver, baseVer: r.baseVer, state: r.state, rev: 1, created: true };
      }
      throw fail('CONFLICT_STATE', { action: '작업 버전 시작' }, { detail: { reason: r.kind, ver: r.ver, state: r.state } });
    });
  }

  /**
   * 실행 직전 재검사(같은 트랜잭션) — 사용자 행 FOR SHARE 뒤 다시 읽기(approvals freshActor 꼴). 세션 rev가 다르면 401 SESSION_REVOKED,
   * 행이 없으면 403 FORBIDDEN_STALE_PERMISSION(권한 판정은 부르는 쪽이 영역 범위와 함께).
   */
  private async freshActor(tx: DbTx, actor: Actor, origin: WriteOrigin): Promise<Actor & { sessRev: number }> {
    await tx.select({ id: U.id }).from(U).where(eq(U.id, actor.id)).for('share');
    const { users } = await loadRulesCtx(tx);
    const u = users.get(actor.id);
    if (!u) throw fail('FORBIDDEN_STALE_PERMISSION');
    if (origin.rev === null || u.sessRev !== origin.rev) throw fail('SESSION_REVOKED', undefined, { detail: { reason: 'stale' } });
    return u;
  }

  /* ---------- 작성 상태 바꾸기(modelVersionsSetWork — FB-3) ---------- */

  /**
   * [작업 완료 표시] · [작업 완료 풀기](T-P2-G6F12b — 계약 조각 model-work, 목업 model.html 333 ~ 346). 한 트랜잭션: 영역 범위(403 · 404) → 버전 행 FOR UPDATE →
   * 실행자 재검사(세션 rev · model.edit · 영역 범위 — 지금 DB) → 영역 보관 · 삭제 다시 읽기 → @neodb/rules planWorkSet 하나로 판정 → 기록 + 감사(같은 트랜잭션).
   * 같은 expectRev로 동시에 오면 행 잠금으로 줄 서고 뒤 요청은 stale(409). 버전 행 rev는 올리지 않는다(작성 상태 rev는 따로).
   * 바뀌면 같은 트랜잭션에 outbox model.work(T-P3-702) — worker가 ‘작업 완료 표시’일 때만 알림(@neodb/rules workDoneNotices)을 만들고, 풀 때는 화면 갱신 신호만 보낸다.
   */
  async setWork(actor: Actor, areaId: string, rawVer: string, raw: unknown, origin: WriteOrigin): Promise<WorkState> {
    const ver = parseVer(rawVer);
    const body = checkWorkSetBody(raw);
    if (!body.ok) throw fail('VALIDATION_FORMAT', { label: '작성 상태' }, { field: body.field });
    const req = body.value;
    return this.db.transaction(async (tx) => {
      const pre = await this.who(tx, actor);
      const { area } = await this.area(tx, pre.ctx, pre.me, areaId, 'model.edit', WORK_ACTION);
      const v = await versionRow(tx, area.id, ver, 'update');
      if (!v) throw fail('NOT_FOUND');
      const me = await this.freshActor(tx, actor, origin);
      const { ctx } = await loadRulesCtx(tx);
      if (!canUser(ctx, me, 'model.edit', { area: area.id })) throw fail('FORBIDDEN_STALE_PERMISSION');
      // 잠근 뒤 영역을 다시 읽는다 — 그사이 보관(사용 중지) · 삭제
      const [a] = await tx.select({ off: AREA.off, deletedAt: AREA.deletedAt, owner: AREA.owner }).from(AREA).where(eq(AREA.id, area.id));
      const plan = planWorkSet(workOfRow(v), { state: v.state, archived: !!a?.off, deleted: !a || a.deletedAt !== null }, req, { ver, now: new Date().toISOString(), by: me.id });
      const out = workSetOutcome(plan, v.state);
      if (!out.write) return out.work;
      await tx.update(MV).set(workColsOf(out.work)).where(and(eq(MV.areaId, area.id), eq(MV.ver, ver)));
      await this.audit(tx, me, origin.ip, {
        sysCode: area.systemCode, act: workAuditAct(req.st), target: `${area.name} v${ver}`, why: WORK_AUDIT_WHY[req.st],
        before: { st: workOfRow(v)?.st ?? null, rev: v.workRev }, after: { st: out.work.st, rev: out.work.rev },
      }, WORK_ACTION);
      await putOutbox(tx, notifyOutbox('model.work', { areaId: area.id, ver, rev: out.work.rev, st: req.st, by: me.id, cause: 'set' }));
      return out.work;
    });
  }

  /* ---------- 확정 신청(modelVersionsSubmit) ---------- */

  async submit(actor: Actor, areaId: string, rawVer: string, key: string, raw: unknown, origin: WriteOrigin): Promise<ModelSubmitResult> {
    const ver = parseVer(rawVer);
    const input = parseSubmit(raw);
    return runSubmit<Pre, Built, Checked>({
      pre: () => this.submitPre(actor, areaId, ver, key, input, origin),
      freeze: async (p) => {
        const took = p.takeover ? await this.takeOver(p, p.takeover) : false;
        try {
          return await this.rpc.freeze({ areaId: p.area.id, ver: p.v.ver, key: p.fkey, by: p.me.id }, p.origin.requestId);
        } catch (e) {
          // 이어받은 DB 칸은 이 시도 것 — freeze가 실패하면 비운다(runSubmit은 ② 실패에 release를 부르지 않는다)
          if (took) await this.releaseFreeze(p, 'cancelled', e);
          throw e;
        }
      },
      refused: (p, e) => this.freezeRefused(p, e),
      record: (p, f) => this.recordFreeze(p, f),
      build: (p, f) => this.buildAt(p, f),
      check: async (p, _f, b) => {
        const run = await runModelCheck(this.db, b.model, await loadCheckPolicy(this.db), p.system.dbms, { areaId: p.area.id, phys: await physModelFor(this.db, p.area.id, b.body) });
        return { detail: blockedDetailOf(run.result), stdJudged: run.result.stdJudged, run };
      },
      commit: (p, f, b, c) => this.commitSubmit(p, f, b, c),
      release: (p, reason, err) => this.releaseFreeze(p, reason, err),
      unfreeze: async (p, reason) => {
        try {
          await this.rpc.unfreeze({ areaId: p.area.id, ver: p.v.ver, key: p.fkey, reason }, p.origin.requestId);
        } catch (e) {
          // 해제 실패는 고정 만료(D-040 ③ — MODEL_FREEZE_TTL_SEC)가 마지막 방어 — 사용자 응답은 원래 오류 그대로
          this.log.warn(`unfreeze(${reason}) 실패 — ${p.area.id} v${p.v.ver}: ${(e as Error).message}`);
        }
      },
    });
  }

  /** ① 미리 검사(트랜잭션 밖 읽기) */
  private async submitPre(actor: Actor, areaId: string, ver: number, key: string, input: ReturnType<typeof parseSubmit>, origin: WriteOrigin): Promise<Pre> {
    const { ctx, me } = await this.who(this.db, actor);
    const { area, system } = await this.area(this.db, ctx, me, areaId, 'model.submit', '확정 신청');
    const v = await versionRow(this.db, area.id, ver);
    if (!v) throw fail('NOT_FOUND');
    if (v.state !== 'edit') throw await notEditError(this.db, me.id, area.id, ver, v.state);
    if (Number(v.rev) !== input.expectedRev) throw fail('CONFLICT_STALE_REVISION', undefined, { detail: { rev: Number(v.rev) } });
    // 살아 있는 고정: 같은 사용자 · 같은 HTTP 키의 이전 시도 것이면 이어받고(TP2602-R1-01 — 멱등 인터셉터가 중단된 요청을 다시 차지해 이 요청이 왔다),
    // 그 밖(다른 사용자 · 다른 키)은 409
    let takeover: string | null = null;
    if (v.frozenSeq !== null && freezeStateOf(v, new Date()) === 'frozen') {
      if (!v.freezeKey?.startsWith(freezeOwnerOf(me.id, key))) throw fail('CONFLICT_FROZEN', undefined, { detail: { reason: 'frozen_other_key' } });
      takeover = v.freezeKey;
    }
    // 참조자 — 후보 규칙(rules ccCandidatesOf)으로 다시 판정, 후보 밖이면 400(조용히 빼지 않음)
    const ok = new Set(ccCandidatesOf(ctx.users, me.id, area.systemCode).items.map((c) => c.id));
    const bad = input.cc.filter((c) => !ok.has(c));
    if (bad.length) throw badFormat('cc', `참조자로 고를 수 없는 사용자입니다 — ${bad.join(', ')}`);
    return { expectedSeq: input.expectedSeq, key, fkey: freezeKeyOf(me.id, key), takeover, me, area, system, v, input, origin };
  }

  /**
   * 이전 시도의 고정 이어받기(TP2602-R1-01 · F-548) — ② freeze 직전(트랜잭션 밖 RPC 규칙 그대로).
   * DB freeze_key를 이전 시도 키 → 이 시도 키로 한 문장에서 바꾼다(순번 · 해시 · 시각 · 만료는 그대로 — 같은 고정을 이어받음).
   * 칸이 비는 순간이 없으니 그사이 다른 사용자 · 다른 키 요청은 미리 검사에서 409(RPC 없음). 이전 시도의 커밋은 키 대조로, DB 해제는 키 조건으로 막히고,
   * 해제는 'taken'으로 collab unfreeze도 보내지 않는다. NOTIFY frozen → collab이 DB를 다시 읽어 메모리 고정의 key를 새 키로 맞춘다(602c setFreeze).
   * 이어서 freeze(새 키)는 602c 규칙(DB 칸이 같은 key면 그 값 — 멱등)으로 같은 순번 · 해시를 돌려준다. 칸이 바뀌지 않았으면(이전 시도가 끝남) false.
   */
  private async takeOver(p: Pre, old: string): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx.update(MV).set({ freezeKey: p.fkey })
        .where(and(eq(MV.areaId, p.area.id), eq(MV.ver, p.v.ver), eq(MV.state, 'edit'), eq(MV.freezeKey, old))).returning({ seq: MV.frozenSeq, hash: MV.frozenHash });
      if (!row) return false;
      await notifyVersion(tx, { areaId: p.area.id, ver: p.v.ver, event: 'frozen', state: 'edit', seq: row.seq === null ? null : Number(row.seq), hash: row.hash, docId: null });
      await this.audit(tx, p.me, p.origin.ip, {
        sysCode: p.area.systemCode, act: TAKEOVER_ACT, target: `${p.area.name} v${p.v.ver}`, why: '같은 Idempotency-Key 재시도가 중단된 이전 신청 시도의 고정을 이어받음', after: { seq: row.seq === null ? null : Number(row.seq), by: 'retry_takeover' },
      }, '고정 이어받기');
      return true;
    });
  }

  /**
   * ② collab 거부(not_edit) — 미리 검사를 함께 통과한 두 신청 중 늦은 쪽(TPG6F10-03): 그사이 앞 신청이 커밋해 collab이 편집 상태가 아니라고 답한다.
   * 버전과 진행 중 문서를 다시 읽어 진행 중 신청이 있으면 미리 검사와 같은 응답(CONFLICT_DUPLICATE — 열람 판정 포함). 그 밖은 null(원래 변환 freezeError).
   */
  private async freezeRefused(p: Pre, e: CollabRpcError): Promise<AppError | null> {
    if (e.outcome.kind !== 'refused' || e.outcome.reason !== 'not_edit') return null;
    const v = await versionRow(this.db, p.area.id, p.v.ver);
    if (!v || v.state === 'edit') return null;
    const err = await notEditError(this.db, p.me.id, p.area.id, p.v.ver, v.state);
    return (err.getResponse() as { code?: string }).code === 'CONFLICT_DUPLICATE' ? err : null;
  }

  /** ③ 고정 칸 기록 + NOTIFY frozen(짧은 트랜잭션 — 조건부: edit · rev = expectedRev(TP2602-01 — 그사이 신청 · 회수) · 칸이 비었거나 같은 시도 · 만료) */
  private async recordFreeze(p: Pre, f: ModelFreezeResult): Promise<void> {
    const at = new Date(f.at);
    // 칸이 이미 이 시도 키면(이전 시도의 고정을 이어받음 — takeOver) DB 만료를 그대로 둔다(F-565 — 중단 · 재시도 사이 TTL이 바뀌어도 같은 고정의 만료는 움직이지 않음)
    const exp = freezeExpiresAt(at, this.ttlSec).toISOString();
    await this.db.transaction(async (tx) => {
      const upd = await tx.update(MV).set({
        frozenSeq: f.seq, frozenHash: f.hash, frozenAt: at, frozenBy: p.me.id, freezeKey: p.fkey,
        freezeExpiresAt: sql`case when ${MV.freezeKey} = ${p.fkey} and ${MV.freezeExpiresAt} is not null then ${MV.freezeExpiresAt} else ${exp}::timestamptz end`,
      }).where(and(eq(MV.areaId, p.area.id), eq(MV.ver, p.v.ver), eq(MV.state, 'edit'), eq(MV.rev, p.input.expectedRev),
        sql`(${MV.freezeKey} is null or ${MV.freezeKey} = ${p.fkey} or ${MV.freezeExpiresAt} <= now())`)).returning({ ver: MV.ver });
      if (!upd.length) {
        const cur = await versionRow(tx, p.area.id, p.v.ver);
        if (!cur || cur.state !== 'edit') throw await notEditError(tx, p.me.id, p.area.id, p.v.ver, cur?.state ?? null);
        if (Number(cur.rev) !== p.input.expectedRev) throw fail('CONFLICT_STALE_REVISION', undefined, { detail: { rev: Number(cur.rev) } });
        throw fail('CONFLICT_FROZEN', undefined, { detail: { reason: 'frozen_other_key' } });
      }
      await notifyVersion(tx, { areaId: p.area.id, ver: p.v.ver, event: 'frozen', state: 'edit', seq: f.seq, hash: f.hash, docId: null });
    });
  }

  /** ④ 고정 순번 문서 → 제출 사본(toSnapshot — 지운 항목 없음) · 해시(rules snapshotHash) */
  private async buildAt(p: Pre, f: ModelFreezeResult): Promise<Built> {
    const doc = await docAtSeq(this.db, p.area.id, p.v.ver, f.seq, p.fkey);
    const snap = toSnapshot(doc);
    const body = JSON.parse(JSON.stringify(snap)) as Record<string, unknown>;
    return { hash: snapshotHash(snap), body, model: checkModelOf(body) };
  }

  /** 고정 해제(DB) — 칸 비움 + NOTIFY unfrozen + 감사(이유별). 던지지 않는다 */
  private async releaseFreeze(p: Pre, reason: ModelUnfreezeReason, err: unknown): Promise<void | 'taken'> {
    const code = err instanceof AppError ? (err.getResponse() as { code?: string }).code ?? 'ERROR' : 'ERROR';
    try {
      return await this.db.transaction(async (tx) => {
        const upd = await tx.update(MV).set({ frozenSeq: null, frozenHash: null, frozenAt: null, frozenBy: null, freezeKey: null, freezeExpiresAt: null })
          .where(and(eq(MV.areaId, p.area.id), eq(MV.ver, p.v.ver), eq(MV.freezeKey, p.fkey))).returning({ ver: MV.ver });
        if (upd.length) await notifyVersion(tx, { areaId: p.area.id, ver: p.v.ver, event: 'unfrozen', state: 'edit', seq: null, hash: null, docId: null });
        await this.audit(tx, p.me, p.origin.ip, {
          sysCode: p.area.systemCode, act: SUBMIT_FAIL_ACT, target: `${p.area.name} v${p.v.ver}`, why: `${UNFREEZE_WHY[reason]} (${code})`, after: { reason, code },
        }, '신청 실패 기록');
        if (upd.length) return undefined;
        // 칸이 다른 신청 시도 것이면(같은 키 재시도가 이어받음) collab 고정도 그 시도 것 — unfreeze를 보내지 않는다
        const cur = await versionRow(tx, p.area.id, p.v.ver);
        return cur?.freezeKey && cur.freezeKey !== p.fkey ? 'taken' as const : undefined;
      });
    } catch (e) {
      this.log.warn(`고정 칸 비우기 실패(${reason}) — ${p.area.id} v${p.v.ver}: ${(e as Error).message}`);
    }
  }

  /** ⑥ 커밋 트랜잭션 — 사용자 재검사 → 결재선 → 사본 새 행 → 결재 문서 → 이력 → 버전 review → 감사 → outbox → NOTIFY review */
  private async commitSubmit(p: Pre, f: ModelFreezeResult, b: Built, c: Checked): Promise<ModelSubmitResult> {
    try {
      return await this.db.transaction(async (tx) => {
        // 업무 잠금 — 시스템 행(FOR SHARE) → 버전 행(리비전 · 고정이 이 시도의 것인지 — 키 · 순번 · 해시 · 만료, TP2602-01) → 실행자 사용자 행(FOR SHARE) → 신청번호.
        // 시스템을 먼저(TP3016-01) — 가져오기 쓰기(model-imports writeTx: 시스템 FOR NO KEY UPDATE → 묶음 → 버전) · 영역 만들기 · 시스템 고치기와 같은
        // 시스템 → 버전 순이라야 같은 버전의 가져오기 취소와 교착하지 않는다.
        // 사본 스키마 = 저장 트랜잭션 시점 시스템 스키마(F-746 — 미리 검사 때 읽은 값은 고정 ~ 저장 사이 변경과 어긋난다). FOR SHARE로 커밋까지 붙든다
        const [sysNow] = await tx.select({ schemaName: SYS.schemaName }).from(SYS).where(eq(SYS.code, p.area.systemCode)).for('share');
        const v = await versionRow(tx, p.area.id, p.v.ver, 'update');
        if (!v || v.state !== 'edit') throw await notEditError(tx, p.me.id, p.area.id, p.v.ver, v?.state ?? null);
        if (Number(v.rev) !== p.input.expectedRev) throw fail('CONFLICT_STALE_REVISION', undefined, { detail: { rev: Number(v.rev) } });
        if (v.freezeKey !== p.fkey) throw fail('CONFLICT_FROZEN', undefined, { detail: { reason: 'frozen_other_key' } });
        if (v.frozenSeq === null || Number(v.frozenSeq) !== f.seq || v.frozenHash !== f.hash) throw fail('CONFLICT_FROZEN', undefined, { detail: { reason: 'freeze_changed' } });
        if (freezeStateOf(v, new Date()) !== 'frozen') throw fail('CONFLICT_FROZEN', undefined, { detail: { reason: 'freeze_expired' } });
        // 실행자 재검사(세션 rev · 권한 · 영역 범위 — 지금 DB). 사용자 행(FOR SHARE)은 신청번호 잠금보다 먼저(F-1743 — 사전 신청과 같은 순서:
        // 실행자 행 → appr:doc-id). 번호 잠금을 쥔 채 IAM 회수가 잡은 사용자 행을 기다리면 그동안 모든 신청의 번호 발급이 멈춘다
        const me = await this.freshActor(tx, p.me, p.origin);
        await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${'appr:doc-id'}, 0))`);
        const { ctx, policy } = await loadRulesCtx(tx);
        if (!canUser(ctx, me, 'model.submit', { area: p.area.id })) throw fail('FORBIDDEN_STALE_PERMISSION');
        // F-1167 — 검사(③ 트랜잭션 밖)와 저장 사이에 검수 기준이 바뀌었으면 지금 기준으로 다시 검사한다. 기준 저장(rules-policy save — 배타 잠금)과
        // 공유 잠금으로 커밋까지 직렬화(이 잠금은 시스템 · 버전 · 사용자 행 뒤 — 기준 저장은 그 행들을 잡지 않아 교착하지 않는다)
        await tx.execute(sql`select pg_advisory_xact_lock_shared(hashtext(${'policy.rules'}))`);
        const polNow = await loadCheckPolicy(tx);
        let run = c.run;
        if (polNow.ver !== c.run.policy.ver) {
          run = await runModelCheck(tx, b.model, polNow, p.system.dbms, { areaId: p.area.id, savepoint: true, phys: await physModelFor(tx, p.area.id, b.body) });
          if (!run.result.stdJudged) throw stdUnjudged();
          if (run.result.block > 0) throw checkBlocked(blockedDetailOf(run.result));
        }
        // 영역 상태 다시 읽기(TP6202-02) — 업무 영역 정리(area-life: 영역 행 → 버전 행 FOR UPDATE → 이력 다시 모음)와 버전 행에서 직렬화된다.
        // 정리가 먼저 커밋했으면(사용 중지 · 삭제 보관) 신청하지 않는다 — ‘삭제 보관 + 결재 중’이 함께 커밋되지 않게.
        // 세션 · 권한 재검사 뒤에 본다(TP6202-RR1-02) — 영역 중지와 세션 회수가 함께 커밋됐으면 기존 계약대로 401 SESSION_REVOKED가 앞선다.
        // 버전 행 잠금(FOR UPDATE)은 이 트랜잭션 끝까지 쥐고 있으므로 직렬화는 그대로다
        const [ar] = await tx.select({ off: AREA.off, deletedAt: AREA.deletedAt }).from(AREA).where(eq(AREA.id, p.area.id));
        if (!ar || ar.deletedAt) throw fail('NOT_FOUND');
        if (ar.off) throw fail('CONFLICT_STATE', { action: '확정 신청' }, { detail: { reason: 'area_off' } });
        // 결재선 스냅샷 · 공백(사전 신청과 같은 규칙 — 업무 담당자가 할당돼 있으면 biz 단계)
        const line = lineFor(ctx, 'model', p.area.id);
        const gaps = lineGaps(ctx, { type: 'model', req: me.id, line, cc: p.input.cc, area: p.area.id, sysAt: { code: p.area.systemCode } });
        if (gaps.length) {
          throw new AppError(ERRORS.CONFLICT_STATE.status, 'CONFLICT_STATE',
            `모델 확정 신청을 처리할 ${gaps.map((s) => STEP_NAME[s] ?? s).join(' · ')} 담당자가 없습니다 — 신청하면 결재가 멈춥니다. Admin에게 담당 지정을 요청하세요`, undefined, { gaps });
        }
        // 비교 기준 = 직전 확정본(작업 버전의 base_ver) 사본 해시
        const baseV = v.baseVer !== null ? await versionRow(tx, p.area.id, v.baseVer) : null;
        const baseS = baseV?.state === 'confirmed' && baseV.snapshotId ? await snapRow(tx, baseV.snapshotId) : null;
        // 타입 규칙 판(T-P3-402 · D-110) = 지금 기관의 판(types.type_log) — 타입 · 매핑을 저장할 때마다 하나씩 오른다
        const [snap] = await tx.insert(SNAP).values({
          areaId: p.area.id, ver: v.ver, hash: b.hash, body: b.body, seq: f.seq, typeRulesVer: await readTypeRuleVer(tx),
          namingTemplateId: p.system.namingTemplateId, namingTemplateVer: p.system.namingTemplateVer, schemaName: sysNow?.schemaName ?? p.system.schemaName,
          baseVer: baseS ? baseS.ver : null, baseHash: baseS ? baseS.hash : null, origin: 'submit', checkVer: run.policy.ver, by: me.id,
        }).returning({ id: SNAP.id });
        const baseModel = baseS ? checkModelOf(baseS.body) : null;
        const meta = submitMetaOf(b.model, run, baseModel, p.system.dbms);
        const id = await nextApprDocId(tx);
        await tx.insert(D).values({
          id, type: 'model', step: 'da', line, systemCode: p.area.systemCode, policyVer: policy.ver, req: me.id, cc: p.input.cc,
          key: apprDocKey({ type: 'model', area: p.area.id }), area: p.area.id, modelVer: v.ver, title: p.input.title, why: p.input.why,
          snapshotId: snap!.id, snapshotHash: b.hash, submitMeta: meta as unknown as Record<string, unknown>,
        });
        await tx.insert(H).values({ docId: id, step: 'da', act: 'submit', who: me.id, why: p.input.why, at: histAt() });
        await tx.update(MV).set({
          state: 'review', snapshotId: snap!.id, frozenSeq: null, frozenHash: null, frozenAt: null, frozenBy: null, freezeKey: null, freezeExpiresAt: null,
          rev: sql`${MV.rev} + 1`, updatedAt: sql`now()`,
        }).where(and(eq(MV.areaId, p.area.id), eq(MV.ver, v.ver)));
        await this.audit(tx, me, p.origin.ip, {
          sysCode: p.area.systemCode, act: SUBMIT_ACT, target: `${p.input.title}(${id})`, why: p.input.why,
          after: { type: 'model', area: p.area.id, ver: v.ver, seq: f.seq, hash: snapHashLabel(b.hash), line: line.join(' → '), policyVer: policy.ver, checkVer: run.policy.ver },
        }, '확정 신청');
        await putOutbox(tx, { bizKey: `appr:${id}:1:notify`, topic: 'appr.notify', payload: { docId: id, act: 'submit', from: null, to: 'da', rev: 1, req: me.id } });
        await notifyVersion(tx, { areaId: p.area.id, ver: v.ver, event: 'review', state: 'review', seq: f.seq, hash: b.hash, docId: id });
        return { docId: id, snapshotId: snap!.id, snapshotHash: snapHashLabel(b.hash), frozenSeq: f.seq };
      });
    } catch (e) {
      if (e instanceof AppError) throw e;
      if (isOpenDocKeyConflict(e)) throw await notEditError(this.db, p.me.id, p.area.id, p.v.ver, null, 'open_doc');
      throw e;
    }
  }
}
