import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, sql, type SQL } from 'drizzle-orm';
import { insertAudit, insertReservations, isOpenDocKeyConflict, reservationConflict, reservationRow, schema, writeOutbox, type DbTx } from '@neodb/db';
import {
  APPR_ATTACH_FINAL_WHY, APPR_DENY_ERROR, type ApprovalModelFields, APPR_DONE_STEPS, APPR_REVIEW_STEPS, ERRORS, apprActLabel, apprDocKey, type Actor, type ApprAct, type ApprDenyReason, type AuditValues,
  type DictBasketItem, type ReservationKey, type Step,
} from '@neodb/domain';
import {
  apprTransition, approversFor, basketOrder, canUser, canUserAct, canUserSeeDoc, docVisibility, lineFor, lineGaps, recheckTargets, reservationKeys, reservationKeyText,
  selfApprovalHasFinal, type ApprFlowDoc, type ApprTransitionResult, type PermId, type RulesCtx,
} from '@neodb/rules';
import { baseCtx } from '../auth/guards.js';
import { InjectDb, type Db } from '../common/db.provider.js';
import { AppError, fail } from '../common/errors.js';
import { KIND_TABLE } from '../dict/dict.sql.js';
import { APPR_APPLY, type ApplyProblem, type ApprApplyPort } from './apply.port.js';
import {
  badFormat, docIdOrNull, encodeCursor, parseActBody, parseApprovalCreate, parseIfMatch, parseListQuery, parsePolicyUpdate, requiredSelect, type ApprListQuery,
} from './approvals-input.js';
import {
  DOC_COLS, LIST_ORDER, afterCursor, loadDoc, loadHist, loadItems, loadPolicy, loadRulesCtx, modelFieldsOf, nextApprDocId, toApprovalDoc, visibilitySql, type DocRow, type HistRow, type ItemRow, type PolicyRow,
} from './approvals.sql.js';
import { APPR_ITEM_CHECK, isOpenClash, itemCheckFail, warnsOf, type ItemCheckPort } from './item-check.port.js';
import { APPR_MODEL_EFFECTS, type ModelEffectDoc, type ModelEffectsPort } from './model-effects.js';

/** 쓰기 요청의 출처 — 감사 IP와 이 요청 세션의 rev(세션이 없으면 null) */
export interface WriteOrigin { ip: string | null; rev: number | null }

const D = schema.documents, I = schema.docItems, H = schema.docHistory, R = schema.itemReservations, U = schema.users;
type ActKind = Exclude<ApprAct, 'recheck_fail'>;

/* ---------- 응답 모양(계약 조각 ApprovalSummary · ApprovalDetail · ApprovalPolicy) ---------- */

export interface ApprovalSummaryDto {
  id: string; type: 'dict' | 'model'; step: Step; title: string; req: string; reqName?: string;
  line: { steps: string[]; systemCode: string | null; policyVer: number }; area: string | null; createdAt: string; doneAt: string | null; rev: number; myTurn: boolean;
}
export interface ApprovalDetailDto extends ApprovalSummaryDto, Partial<ApprovalModelFields> {
  why: string; cc: string[];
  items: Array<{ key: string; seq: number; kind: string; op: string; itemId: string | null; itemVer: number | null; name: string; abbr: string; before: Record<string, unknown> | null; after: Record<string, unknown> | null; dep: string[]; status: string; rejectWhy: string | null }>;
  history: Array<{ at: string; step: Step; act: string; label: string; who: string; whoName?: string; forId: string | null; self: boolean; why: string; items: string[] }>;
  actions: { approve: boolean; reject: boolean; rejectItems: boolean; withdraw: boolean };
  /** 지금 단계를 처리할 수 있는 사람 수 — 끝난 문서는 null(사전 · 모델 모두) */
  stepApprovers: number | null;
}
export interface ApprovalPolicyDto { ver: number; finalDict: boolean; selfAppr: boolean; updatedAt: string | null; updatedBy: string | null }

const ACT_NAME: Record<ActKind, string> = { approve: '승인', reject: '반려', reject_items: '항목 반려', withdraw: '회수' };
/** 행위 → 가드가 본 권한 id(05 §1-1 OR) — 실행 직전 재검사도 같은 묶음 */
const ACT_PERMS: Record<ActKind, PermId[]> = {
  approve: ['appr.da', 'appr.biz', 'appr.final'], reject: ['appr.da', 'appr.biz', 'appr.final'], reject_items: ['appr.da', 'appr.final'], withdraw: ['dict.request', 'model.submit'],
};
const DONE = new Set<Step>(APPR_DONE_STEPS);
const STEP_NAME: Record<string, string> = { da: 'DA 승인', biz: '업무 검토', final: '최종 승인' };
/** 자기 승인인데 신청자가 아닌 최종 승인자가 없을 때 — 조각 approve 설명 · 목업 approvals.html 902 ~ 903줄 */
export const SELF_NO_FINAL_MSG = '자기 승인은 신청자가 아닌 최종 승인자가 있을 때만 할 수 있습니다 — 다른 DA가 승인하거나 기관 담당자를 지정하세요';
/** 자기 승인 비허용 정책에서 자기 문서 승인 — 목업 approvals.html 868줄 */
export const SELF_OFF_MSG = '자기 승인이 비허용으로 바뀌었습니다 — 승인하지 않았습니다. 같은 단계의 다른 결재자가 승인합니다';

/** 먼저 들어온 다른 신청과 겹침 — 목업 dictionary.html 702줄 문구 그대로. 409 CONFLICT_DUPLICATE(approvalsCreate x-errors 안 — 새 코드 없음), detail.items = 겹친 항목 키 */
export function submitClash(names: readonly string[], keys: readonly string[]): AppError {
  return new AppError(ERRORS.CONFLICT_DUPLICATE.status, 'CONFLICT_DUPLICATE', `다른 신청이 먼저 들어왔습니다 — ${names.join(', ')}. 그 항목을 바구니에서 빼고 다시 신청하세요`, 'items', { items: [...keys] });
}
/** 섞인 막음(400) 안에서 예약만 겹친 항목의 이유 — 409 문구(목업 dictionary.html 702줄)와 같은 말 */
export const RESERVED_CLASH_MSG = '다른 신청이 먼저 들어왔습니다 — 이 항목을 바구니에서 빼고 다시 신청하세요';
/** 자기 승인 감사 종류(목업 approvals.html 143줄 — ‘사유는 결재 이력과 감사 로그에 ‘자기 승인’으로 남습니다’) */
export const SELF_APPROVE_AUDIT = '자기 승인';
/** doc_items.after에만 두는 서버 칸 — 응답 after에는 싣지 않는다(닫힌 계약. 최상위 warnAtSubmit 노출은 계약 작업 G6F15 뒤) */
export const AFTER_WARN_KEY = 'warnAtSubmit';
/** 응답용 after — 서버 칸(warnAtSubmit)을 뺀다 */
export function publicAfter(after: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!after || !(AFTER_WARN_KEY in after)) return after;
  const { [AFTER_WARN_KEY]: _warn, ...rest } = after;
  return rest;
}
/**
 * 신청 시점 경고 목록(목업 createDoc warnAtSubmit [{ name, problems }]) — 문서 항목에 저장한 값에서. 반려된 항목도 그대로(신청 당시 기록).
 * 지금은 응답에 싣지 않는다 — ApprovalDetail.warnAtSubmit 칸이 계약(G6F15)에 생기면 detail()이 이 함수 결과를 싣는다.
 */
export function warnAtSubmitOf(items: ReadonlyArray<{ key: string; name: string; after: Record<string, unknown> | null }>): Array<{ key: string; name: string; problems: string[] }> {
  return items.flatMap((x) => {
    const w = x.after?.[AFTER_WARN_KEY];
    const problems = Array.isArray(w) ? w.filter((m): m is string => typeof m === 'string') : [];
    return problems.length ? [{ key: x.key, name: x.name, problems }] : [];
  });
}

const iso = (d: Date | string | null): string | null => (d === null ? null : d instanceof Date ? d.toISOString() : new Date(d).toISOString());
const notFound = () => fail('NOT_FOUND');
const forbidden = (msg: string, detail?: unknown) => new AppError(ERRORS.FORBIDDEN.status, 'FORBIDDEN', msg, undefined, detail);

/**
 * 전이 거부 이유 → 오류(APPR_DENY_ERROR 코드 그대로 — 새 코드 없음). 행위자 거부(NOT_ACTOR)는 자기 승인 사유를 골라 목업 문구로.
 * 판정 순서는 apprTransition(rev → 끝남 → 단계 → 전이표 → 행위자 → 사유 → 항목).
 */
export function denyError(reason: ApprDenyReason, o: { act: ActKind; self: boolean; selfOff: boolean; selfHasFinal: boolean; step: Step; rev: number }): AppError {
  const code = APPR_DENY_ERROR[reason];
  switch (reason) {
    case 'STALE_REVISION':
      return fail(code, undefined, { detail: { rev: o.rev } });
    case 'NOT_ALLOWED':
    case 'FINISHED':
    case 'STEP_MISMATCH':
      return fail(code, { action: ACT_NAME[o.act] }, { detail: { reason, step: o.step } });
    case 'NOT_REQUESTER':
      return forbidden('신청자만 회수할 수 있습니다', { reason });
    case 'NOT_ACTOR':
      if (o.act === 'approve' && o.self && o.selfOff) return forbidden(SELF_OFF_MSG, { reason, self: true });
      if (o.act === 'approve' && o.self && !o.selfHasFinal) return forbidden(SELF_NO_FINAL_MSG, { reason, self: true });
      return forbidden(`지금 단계(${STEP_NAME[o.step] ?? o.step})를 처리할 수 있는 결재자만 ${ACT_NAME[o.act]}할 수 있습니다`, { reason });
    case 'REASON_REQUIRED':
      return fail(code, { label: '사유' }, { field: 'why' });
    case 'ITEMS_REQUIRED':
      return requiredSelect('items');
    case 'ITEMS_UNKNOWN':
      return badFormat('items', '문서에 없거나 이미 반려된 항목입니다');
  }
}

/** 결재 정책 감사 — 목업 settings.html 495 · 496줄(자기 승인 · 결재선 따로) */
export function policyAudits(before: { finalDict: boolean; selfAppr: boolean }, after: { finalDict: boolean; selfAppr: boolean }): Array<{ act: string; why: string }> {
  const out: Array<{ act: string; why: string }> = [];
  if (before.selfAppr !== after.selfAppr) out.push({ act: '설정 변경 — 자기 승인', why: `자기 승인: ${before.selfAppr ? '허용' : '비허용'} → ${after.selfAppr ? '허용' : '비허용'}` });
  if (before.finalDict !== after.finalDict) out.push({ act: '설정 변경 — 결재선', why: `결재선: 사전 최종 승인 ${after.finalDict ? '켬' : '끔'}` });
  return out;
}

/** 예약 키 업무 잠금 이름 — DB 고유 제약과 같은 칸(수정 = 종류 · 항목 ID, 신규 = 종류 · 이름 · 약어) */
export const reservationLockText = (k: ReservationKey) => `res:${k.kind}:${reservationKeyText(k)}`;

/**
 * 결재(T-P2-202) — 상태 머신 · 트랜잭션 주인(설계 §13.5): 전이 · 이력 · 감사 · outbox · 예약 해제를 한 트랜잭션.
 * 쓰기 순서(T-P2-404 수정 2 교훈): 업무 잠금(문서 행 FOR UPDATE · 예약 키 권고 잠금) → 실행자 재검사(사용자 행 FOR SHARE 뒤 다시 읽기) → 판정 → 쓰기.
 * 볼 수 없는 문서는 404(APPR_HIDDEN_ERROR). 마지막 승인의 사전 반영은 반영 포트(APPR_APPLY — 203)가 같은 트랜잭션에서.
 */
@Injectable()
export class ApprovalsService {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(APPR_APPLY) private readonly apply: ApprApplyPort,
    @Inject(APPR_ITEM_CHECK) private readonly itemCheck: ItemCheckPort,
    @Inject(APPR_MODEL_EFFECTS) private readonly model: ModelEffectsPort,
  ) {}

  /* ---------- 공통 ---------- */

  /**
   * 실행 직전 재검사(같은 트랜잭션, 업무 잠금 뒤) — 실행자 사용자 행을 FOR SHARE로 잠근 뒤 새 문장으로 다시 읽는다(catalog recheckActor와 같은 방식).
   * 세션 rev가 다르면 401 SESSION_REVOKED, 권한 묶음(OR) 중 하나도 없으면 403 FORBIDDEN_STALE_PERMISSION. 판정 입력(RulesCtx)은 이 뒤에 읽는다.
   */
  private async recheckActor(tx: DbTx, actor: Actor, origin: WriteOrigin, pids: readonly PermId[]): Promise<{ ctx: RulesCtx; me: Actor; policy: PolicyRow; names: Map<string, string> }> {
    const r = await this.freshActor(tx, actor, origin, pids);
    if (r.denied) throw r.denied;
    return { ctx: r.ctx, me: r.me!, policy: r.policy, names: r.names };
  }

  /**
   * 재검사 입력만 읽고 거부는 돌려준다(던지지 않음) — 전이(act)가 열람 판정을 먼저 한 뒤 던지게(TP2202-02: 못 보는 문서는 재검사 결과와 관계없이 404).
   * me = 지금 DB의 실행자(사용자 행이 없으면 undefined).
   */
  private async freshActor(tx: DbTx, actor: Actor, origin: WriteOrigin, pids: readonly PermId[]) {
    await tx.select({ id: U.id }).from(U).where(eq(U.id, actor.id)).for('share');
    const { ctx, policy, users } = await loadRulesCtx(tx);
    const u = users.get(actor.id);
    const me: Actor | undefined = u;
    const denied: AppError | null = !u || origin.rev === null || u.sessRev !== origin.rev
      ? fail('SESSION_REVOKED', undefined, { detail: { reason: 'stale' } })
      : !pids.some((p) => canUser(baseCtx(), me, p)) ? fail('FORBIDDEN_STALE_PERMISSION') : null;
    return { ctx, me, policy, denied, names: new Map([...users.values()].map((u) => [u.id, u.name])) };
  }

  private async lockText(tx: DbTx, text: string) {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${text}, 0))`);
  }

  private async audit(tx: DbTx, actor: Actor, origin: WriteOrigin, a: { act: string; target: string; why: string; forId?: string | null; kind?: 'admin' | 'work'; before?: AuditValues | null; after?: AuditValues | null }, verb: string) {
    try {
      await insertAudit(tx, { actor: { id: actor.id, name: actor.name }, for: a.forId ?? null, ip: origin.ip, kind: a.kind ?? 'work', act: a.act, target: a.target, why: a.why, sysCode: null, before: a.before ?? null, after: a.after ?? null });
    } catch {
      throw fail('SERVER_AUDIT_FAILED', { verb });
    }
  }

  private flowDoc(d: DocRow, hist: readonly HistRow[], items: readonly ItemRow[]): ApprFlowDoc {
    return { ...toApprovalDoc(d, hist), rev: d.rev, items: items.map((x) => ({ key: x.key, status: x.status })) };
  }

  private summary(ctx: RulesCtx, me: Actor, d: DocRow, hist: readonly HistRow[], names: Map<string, string>): ApprovalSummaryDto {
    const doc = toApprovalDoc(d, hist);
    const reqName = names.get(d.req);
    return {
      id: d.id, type: d.type, step: d.step, title: d.title, req: d.req, ...(reqName ? { reqName } : {}),
      line: { steps: [...d.line], systemCode: d.systemCode, policyVer: d.policyVer }, area: d.area,
      createdAt: iso(d.createdAt)!, doneAt: iso(d.doneAt), rev: Number(d.rev),
      myTurn: (APPR_REVIEW_STEPS as readonly Step[]).includes(d.step) && canUserAct(ctx, me, doc, d.step),
    };
  }

  /**
   * 상세 actions — 쓰기 경로와 같은 조건: 행위 권한 묶음(ACT_PERMS — 가드 · 실행 직전 재검사) + apprTransition을 쓰기 없이 돌린 결과.
   * 화면 버튼 — 실행 때 다시 판정. 사유 칸은 있다고 보고 판정(TP2202-03: 신청 권한을 잃은 신청자의 회수 버튼은 false)
   */
  actionsOf(ctx: RulesCtx, me: Actor, flow: ApprFlowDoc) {
    const tryAct = (act: ActKind, items?: string[]) =>
      ACT_PERMS[act].some((p) => canUser(baseCtx(), me, p)) && apprTransition(ctx, flow, { act, rev: flow.rev, why: '확인', ...(items ? { items } : {}) }, me).ok;
    const firstPending = (flow.items ?? []).find((x) => x.status === 'pending')?.key;
    return { approve: tryAct('approve'), reject: tryAct('reject'), rejectItems: firstPending ? tryAct('reject_items', [firstPending]) : false, withdraw: tryAct('withdraw') };
  }

  private async detail(q: Db | DbTx, ctx: RulesCtx, me: Actor, d: DocRow, names: Map<string, string>): Promise<ApprovalDetailDto> {
    const [hist, items] = await Promise.all([loadHist(q, [d.id]).then((m) => m.get(d.id) ?? []), loadItems(q, d.id)]);
    // 지금 단계 처리 가능 인원(목업 approversFor(d, d.step).length — 끝난 문서는 null) · 모델 문서 칸(F-519 — 연결 사전 문서는 열람 판정을 통과한 것만, TP2602a2-01)
    const stepApprovers = (APPR_REVIEW_STEPS as readonly Step[]).includes(d.step) ? approversFor(ctx, toApprovalDoc(d, hist), d.step).length : null;
    const model = d.type === 'model' ? await modelFieldsOf(q, ctx, me, d) : {};
    return {
      ...this.summary(ctx, me, d, hist, names),
      ...model,
      stepApprovers,
      why: d.why, cc: [...d.cc],
      items: items.map((x) => ({ key: x.key, seq: x.seq, kind: x.kind, op: x.op, itemId: x.itemId, itemVer: x.itemVer, name: x.name, abbr: x.abbr, before: x.before, after: publicAfter(x.after), dep: [...x.dep], status: x.status, rejectWhy: x.rejectWhy })),
      history: hist.map((h) => {
        const whoName = names.get(h.who);
        return {
          at: iso(h.at)!, step: h.step, act: h.act, label: h.act === 'submit' ? '신청' : apprActLabel(h.step, h.act), who: h.who, ...(whoName ? { whoName } : {}),
          forId: h.forId, self: h.self, why: h.why, items: [...h.items],
        };
      }),
      actions: this.actionsOf(ctx, me, this.flowDoc(d, hist, items)),
    };
  }

  /* ---------- 신청(approvalsCreate) ---------- */

  /**
   * 멱등 키 대상 범위 검사(F-351 — 공용 인터셉터가 차지 · 재생 전에 부른다, @IdempotencyScope): 신청 대상 문서 종류의 신청 권한을 지금 DB의 계정으로.
   * 지금 계약은 사전(dict) 신청만 받으므로 dict.request(기관 전체)만 본다 — type이 틀린 본문(예: model)은 범위 검사를 지나 파서가 400 VALIDATION_FORMAT(TP2202-R1-02).
   * 모델 신청(model.submit · 담당 시스템)은 601에서 계약과 함께 넣는다. 없으면 403 FORBIDDEN_STALE_PERMISSION
   * (계약 x-errors 안의 코드 — 사전 신청은 기관 범위라 FORBIDDEN_SCOPE가 생기지 않는다). 권한을 잃은 계정이 같은 키로 저장된 201을 다시 받지 못한다.
   */
  async assertCreateScope(actor: Actor, _raw: unknown): Promise<void> {
    const { users } = await loadRulesCtx(this.db);
    const me = users.get(actor.id);
    if (!me || !canUser(baseCtx(), me, 'dict.request')) throw fail('FORBIDDEN_STALE_PERMISSION');
  }

  async create(actor: Actor, raw: unknown, origin: WriteOrigin): Promise<ApprovalDetailDto> {
    const input = parseApprovalCreate(raw);
    const ordered = basketOrder(input.items.map((it): DictBasketItem => ({
      key: it.key, kind: it.kind, op: it.op, name: it.name, abbr: it.abbr,
      ...(it.itemId ? { id: it.itemId } : {}), ...(it.itemVer ? { ver: it.itemVer } : {}), ...(it.dom ? { dom: it.dom } : {}), ...(it.parts ? { parts: it.parts } : {}),
    })));
    const byKey = new Map(input.items.map((x) => [x.key, x]));
    const keys = ordered.map((it) => ({ it, k: reservationKeys(it) }));
    // 같은 신청 안에서 같은 예약 키가 두 번이면 DB 고유 제약 전에 400(어느 항목인지 알려 준다)
    const seen = new Map<string, string>();
    for (const { it, k } of keys) {
      const t = reservationLockText(k);
      if (seen.has(t)) throw badFormat('items', `같은 항목을 두 번 신청했습니다 — ${seen.get(t)} · ${it.key}`);
      seen.set(t, it.key);
    }
    const docKey = apprDocKey({ type: 'dict', basket: input.basket });
    const locks = [...new Set([...keys.map(({ k }) => reservationLockText(k)), `doc:${docKey}`])].sort();

    try {
      return await this.db.transaction(async (tx) => {
        // ① 업무 잠금 — 예약 키(정렬 순서 — 교착 없음) → 바구니 → 신청번호. 실행자 행을 잡기 전에(고유 색인 대기 중 IAM 회수를 막지 않게 — 404 수정 2)
        for (const t of locks) await this.lockText(tx, t);
        await this.lockText(tx, 'appr:doc-id');
        // ② 실행자 재검사
        const { ctx, me, policy, names } = await this.recheckActor(tx, actor, origin, ['dict.request']);
        // ③ 결재선 스냅샷 · 공백(R-06 — 자기 승인 정책 · 최종 독립성까지 lineGaps가 함께 본다)
        const line = lineFor(ctx, 'dict');
        const gaps = lineGaps(ctx, { type: 'dict', req: me.id, line, cc: input.cc });
        if (gaps.length) {
          throw new AppError(ERRORS.CONFLICT_STATE.status, 'CONFLICT_STATE',
            `사전 신청을 처리할 ${gaps.map((s) => STEP_NAME[s] ?? s).join(' · ')} 담당자가 없습니다 — 신청하면 결재가 멈춥니다. Admin에게 담당 지정을 요청하세요`, undefined, { gaps });
        }
        // ④ 같은 바구니 진행 중
        const [open] = await tx.select({ id: D.id }).from(D).where(and(eq(D.key, docKey), inArray(D.step, [...APPR_REVIEW_STEPS])));
        if (open) throw fail('CONFLICT_DUPLICATE', { label: '바구니 신청' }, { field: 'basket' });
        // ⑤ 다른 진행 중 신청이 예약한 항목 · 수정 항목 버전
        //    예약 겹침은 바로 던지지 않는다 — ⑥의 형식 · 규칙 막음과 함께 판정한다(TPG6F11-04, 목업 dictionary.html 693 ~ 702줄: 막음이 먼저, 충돌은 그 다음)
        const dup = await this.reservedKeys(tx, keys);
        const { stale, before } = await this.editState(tx, keys.filter(({ k }) => k.res === 'edit').map(({ it, k }) => ({ key: it.key, k: k as Extract<ReservationKey, { res: 'edit' }> })));
        if (stale.length && !dup.length) throw fail('CONFLICT_STALE_REVISION', undefined, { field: 'items', detail: { items: stale } });
        // ⑥ 신청 검사(D-036 · T-P2-202b — rules checkItem, 미리 검사와 같은 ctx · 같은 트랜잭션). 예약 겹침 · 버전(409, 계약 그대로) 뒤에 —
        //    막음이면 400 VALIDATION_FORMAT(field items, detail.items = 항목별 문제 — approvalsCreate x-errors 안, 새 코드 없음)
        //    단, 막음이 ‘다른 신청이 같은 이름을 먼저 올림’뿐인 항목은 형식 오류가 아니라 충돌 — 409 CONFLICT_DUPLICATE(BH-dictionary-198)
        const checked = await this.itemCheck.checkAll(tx, me, ctx, input.items);
        const blocked = checked.filter((r) => r.problems.some((p) => p.lvl === 'block'));
        // 형식 · 규칙 막음(‘같은 항목 신청 중’이 아닌 막음)이 하나라도 있으면 400 — 예약 겹침이 함께 있어도(TPG6F11-04)
        //   이때 예약만 겹친 항목(수정 대상 — 신청 검사에는 안 잡힌다)도 같은 400의 항목 목록에 ‘다른 신청이 먼저’ 이유로 싣는다(TPG6F11-R1-02 — 화면이 항목마다 이유를 보인다)
        if (blocked.some((b) => b.problems.some((p) => p.lvl === 'block' && !isOpenClash(p)))) {
          const byBlocked = new Map(blocked.map((b) => [b.key, b]));
          throw itemCheckFail(input.items.flatMap((x) => {
            const b = byBlocked.get(x.key);
            if (b) return [b];
            return dup.includes(x.key) ? [{ key: x.key, problems: [{ f: 'name', msg: RESERVED_CLASH_MSG, lvl: 'block' as const }] }] : [];
          }));
        }
        // 남은 막음은 모두 ‘다른 신청이 먼저’ — 예약 겹침(같은 이름 · 약어 / 같은 수정 대상) + 같은 이름 신청 중. 항목 순서대로 한 번씩
        const clashKeys = input.items.map((x) => x.key).filter((k) => dup.includes(k) || blocked.some((b) => b.key === k));
        if (clashKeys.length) throw submitClash(clashKeys.map((k) => byKey.get(k)?.name ?? k), clashKeys);
        if (stale.length) throw fail('CONFLICT_STALE_REVISION', undefined, { field: 'items', detail: { items: stale } });
        // 신청 시점 경고(막음 없이 통과한 항목의 경고 — BH-dictionary-197). 문서 항목 after.warnAtSubmit에 남긴다(마이그레이션 없음 — dupReason과 같은 자리)
        const warns = warnsOf(checked);
        // ⑦ 쓰기 — 문서 · 항목 · 예약 · 신청 이력 · 감사 · 알림 outbox(한 트랜잭션)
        const id = await this.nextDocId(tx);
        await tx.insert(D).values({ id, type: 'dict', step: 'da', line, systemCode: null, policyVer: policy.ver, req: me.id, cc: input.cc, key: docKey, area: null, title: input.title, why: input.why });
        await tx.insert(I).values(ordered.map((it, i) => {
          const src = byKey.get(it.key)!;
          return {
            docId: id, key: it.key, seq: i + 1, kind: it.kind, op: it.op, itemId: it.id ?? null, itemVer: it.ver ?? null, name: it.name, abbr: it.abbr ?? '',
            // 입력 after의 예약 칸(warnAtSubmit)은 버린다 — 신청 시점 경고는 서버 검사 결과로만(TPG6F11-08)
            after: { ...(publicAfter(src.after ?? null) ?? {}), ...(src.dom ? { dom: src.dom } : {}), ...(src.parts ? { parts: src.parts } : {}), ...(src.dupReason ? { dupReason: src.dupReason } : {}), ...(warns.has(it.key) ? { [AFTER_WARN_KEY]: warns.get(it.key)! } : {}) },
            before: before.get(it.key) ?? null, dep: it.dep ?? [],
          };
        }));
        await insertReservations(tx, keys.map(({ it, k }) => reservationRow(id, it.key, k)));
        await tx.insert(H).values({ docId: id, step: 'da', act: 'submit', who: me.id, why: input.why });
        await this.audit(tx, me, origin, {
          act: '신청', target: `${input.title}(${id})`, why: input.why,
          after: { type: 'dict', basket: input.basket, items: ordered.length, line: line.join(' → '), policyVer: policy.ver },
        }, '신청');
        await writeOutbox(tx, { bizKey: `appr:${id}:1:notify`, topic: 'appr.notify', payload: { docId: id, act: 'submit', from: null, to: 'da', rev: 1, req: me.id } });
        const d = (await loadDoc(tx, id))!;
        return this.detail(tx, ctx, me, d, names);
      });
    } catch (e) {
      if (e instanceof AppError) throw e;
      // 잠금 밖 경합(다른 경로가 같은 키를 예약)의 마지막 방어 — DB 고유 제약 · 버전 트리거
      if (isOpenDocKeyConflict(e)) throw fail('CONFLICT_DUPLICATE', { label: '바구니 신청' }, { field: 'basket' });
      const c = reservationConflict(e);
      if (c === 'duplicate') throw fail('CONFLICT_DUPLICATE', { label: '진행 중 신청 항목' }, { field: 'items', detail: { items: [] } });
      if (c === 'stale') throw fail('CONFLICT_STALE_REVISION', undefined, { field: 'items', detail: { items: [] } });
      throw e;
    }
  }

  /** 다른 신청이 이미 예약한 항목 키(이 신청 안의 항목 키) */
  private async reservedKeys(tx: DbTx, keys: ReadonlyArray<{ it: DictBasketItem; k: ReservationKey }>): Promise<string[]> {
    const conds: SQL[] = keys.map(({ k }) => (k.res === 'edit'
      ? sql`(${R.res} = 'edit' and ${R.kind} = ${k.kind} and ${R.itemId} = ${k.itemId})`
      : sql`(${R.res} = 'new' and ${R.kind} = ${k.kind} and ${R.nameKey} = ${k.nameKey} and ${R.abbrKey} = ${k.abbrKey})`));
    if (!conds.length) return [];
    const rows = await tx.select({ res: R.res, kind: R.kind, itemId: R.itemId, nameKey: R.nameKey, abbrKey: R.abbrKey }).from(R).where(sql.join(conds, sql` or `));
    const taken = new Set(rows.map((r) => (r.res === 'edit' ? `edit:${r.kind}:${r.itemId}` : `new:${r.kind}:${r.nameKey}:${r.abbrKey}`)));
    return keys.filter(({ k }) => taken.has(k.res === 'edit' ? `edit:${k.kind}:${k.itemId}` : `new:${k.kind}:${k.nameKey}:${k.abbrKey}`)).map(({ it }) => it.key);
  }

  /** 수정 항목의 지금 버전 — 다르거나 없으면 stale, 같으면 이전 값(before: 이름 · 약어 · 버전 · 상태) */
  private async editState(tx: DbTx, edits: ReadonlyArray<{ key: string; k: Extract<ReservationKey, { res: 'edit' }> }>) {
    const stale: string[] = [];
    const before = new Map<string, Record<string, unknown>>();
    for (const kind of [...new Set(edits.map((e) => e.k.kind))]) {
      const group = edits.filter((e) => e.k.kind === kind);
      const { rows } = await tx.execute<{ id: string; ver: number; name: string; abbr: string; status: string }>(
        sql`select id, ver, name, abbr, status from ${sql.raw(`dict.${KIND_TABLE[kind].table}`)} where id = any(${sql`array[${sql.join(group.map((g) => sql`${g.k.itemId}`), sql`, `)}]::text[]`}) for share`);
      const cur = new Map(rows.map((r) => [r.id, r]));
      for (const g of group) {
        const r = cur.get(g.k.itemId);
        if (!r || Number(r.ver) !== g.k.expectedVer) stale.push(g.key);
        else before.set(g.key, { name: r.name, abbr: r.abbr, ver: Number(r.ver), status: r.status });
      }
    }
    return { stale, before };
  }

  /** 신청번호 REQ-<연도>-<4자리 이상> — 'appr:doc-id' 권고 잠금 안에서(목업 nextDocId) */
  private async nextDocId(tx: DbTx): Promise<string> {
    return nextApprDocId(tx);
  }

  /* ---------- 목록 · 상세(R-07) ---------- */

  async list(actor: Actor, raw: Record<string, unknown>): Promise<{ items: ApprovalSummaryDto[]; nextCursor: string | null }> {
    const q = parseListQuery(raw);
    const { ctx, users } = await loadRulesCtx(this.db);
    const me = users.get(actor.id);
    // 서비스 재검사 — 지금 DB의 계정으로(중지 · 기한 지남이면 docVisibility = none → 빈 목록이 아니라 가드와 같은 403)
    if (!me || !(['dict.view', 'model.view'] as const).some((p) => canUser(baseCtx(), me, p))) throw fail('FORBIDDEN_STALE_PERMISSION');
    const names = new Map([...users.values()].map((u) => [u.id, u.name]));
    const where = this.listWhere(ctx, me, q);
    if (q.box !== 'queue') {
      const rows = (await this.db.select(DOC_COLS).from(D).where(and(...where, ...(q.cursor ? [afterCursor(q.cursor)] : []))).orderBy(...LIST_ORDER).limit(q.limit + 1)) as DocRow[];
      const page = rows.slice(0, q.limit);
      const hist = await loadHist(this.db, page.map((r) => r.id));
      const last = page[page.length - 1];
      return { items: page.map((d) => this.summary(ctx, me, d, hist.get(d.id) ?? [], names)), nextCursor: rows.length > q.limit && last ? encodeCursor(last.createdUs, last.id) : null };
    }
    // 대기함 = 지금 단계를 내가 처리할 수 있는 문서(canUserAct — 위임 · 자기 승인 정책 포함, R-06). SQL로 열람 · 결재 중을 거른 뒤 판정 → 쪽 나눔
    const rows = (await this.db.select(DOC_COLS).from(D).where(and(...where)).orderBy(...LIST_ORDER)) as DocRow[];
    const hist = await loadHist(this.db, rows.map((r) => r.id));
    const mine = rows.filter((d) => canUserAct(ctx, me, toApprovalDoc(d, hist.get(d.id) ?? []), d.step));
    let from = 0;
    if (q.cursor) {
      // (시각 마이크로초, 번호) 키셋 — createdUs와 커서 시각은 같은 고정 폭 UTC ISO라 문자열 비교 = 시각 비교
      const c = q.cursor;
      from = mine.findIndex((d) => d.createdUs < c.at || (d.createdUs === c.at && d.id < c.id));
      if (from < 0) from = mine.length;
    }
    const page = mine.slice(from, from + q.limit);
    const last = page[page.length - 1];
    return { items: page.map((d) => this.summary(ctx, me, d, hist.get(d.id) ?? [], names)), nextCursor: from + q.limit < mine.length && last ? encodeCursor(last.createdUs, last.id) : null };
  }

  /** 목록 WHERE — 모든 탭이 열람 범위(docVisibility → SQL) 안에서. 볼 수 없는 문서는 빠지고 건수에도 안 센다(목업 BOX 188줄) */
  listWhere(ctx: RulesCtx, me: Actor, q: Pick<ApprListQuery, 'box' | 'type' | 'step'>): SQL[] {
    const where: SQL[] = [visibilitySql(docVisibility(ctx, me))];
    if (q.box === 'mine') where.push(sql`${D.req} = ${me.id}`);
    if (q.box === 'cc') where.push(sql`${me.id} = any(${D.cc})`);
    if (q.box === 'queue') where.push(inArray(D.step, [...APPR_REVIEW_STEPS]) as SQL);
    if (q.type) where.push(eq(D.type, q.type) as SQL);
    if (q.step) where.push(eq(D.step, q.step) as SQL);
    return where;
  }

  async get(actor: Actor, rawId: string): Promise<ApprovalDetailDto> {
    const id = docIdOrNull(rawId);
    const { ctx, users } = await loadRulesCtx(this.db);
    const me = users.get(actor.id);
    if (!me || !(['dict.view', 'model.view'] as const).some((p) => canUser(baseCtx(), me, p))) throw fail('FORBIDDEN_STALE_PERMISSION');
    const d = id ? await loadDoc(this.db, id) : undefined;
    if (!d) throw notFound();
    const hist = (await loadHist(this.db, [d.id])).get(d.id) ?? [];
    // 볼 수 없는 문서 = 없는 문서와 같은 404(APPR_HIDDEN_ERROR — 403이면 ‘결재 중’이 드러난다)
    if (!canUserSeeDoc(ctx, me, toApprovalDoc(d, hist))) throw notFound();
    return this.detail(this.db, ctx, me, d, new Map([...users.values()].map((u) => [u.id, u.name])));
  }

  /* ---------- 전이(승인 · 반려 · 항목별 반려 · 회수) ---------- */

  async act(actor: Actor, rawId: string, act: ActKind, ifMatch: string | undefined, raw: unknown, origin: WriteOrigin): Promise<ApprovalDetailDto> {
    const id = docIdOrNull(rawId);
    const rev = parseIfMatch(ifMatch);
    const body = parseActBody(act, raw);
    if (!id) throw notFound();
    const out = await this.db.transaction(async (tx): Promise<{ ok: ApprovalDetailDto } | { recheck: ApplyProblem[] }> => {
      // ① 업무 잠금 — 문서 행
      const d = await loadDoc(tx, id, true);
      if (!d) throw notFound();
      // ② 실행자 재검사(잠금 뒤 — 대기 중 권한 회수 · 세션 회수가 보인다). 거부는 ③ 열람 판정 뒤에 던진다
      const { ctx, me: fresh, names, denied } = await this.freshActor(tx, actor, origin, ACT_PERMS[act]);
      const [hist, items] = await Promise.all([loadHist(tx, [d.id]).then((m) => m.get(d.id) ?? []), loadItems(tx, d.id)]);
      const flow = this.flowDoc(d, hist, items);
      // ③ 볼 수 없으면(지금 DB의 실행자 기준) 재검사 결과와 관계없이 없는 문서와 같은 404 — 403 · 401은 볼 수 있는 문서에서만(§13.2 · R-07, TP2202-02)
      if (!fresh || !canUserSeeDoc(ctx, fresh, flow)) throw notFound();
      if (denied) throw denied;
      const me = fresh;
      // ④ 판정 — 위임 · 자기 승인 · 최종 독립성은 지금 정책 · 지금 사용자로 다시
      const r = apprTransition(ctx, flow, { act, rev, ...(body.step ? { step: body.step } : {}), ...(body.why !== undefined ? { why: body.why } : {}), ...(body.items ? { items: body.items } : {}) }, me);
      if (!r.ok) {
        const self = me.id === d.req;
        throw denyError(r.reason, { act, self, selfOff: ctx.org.selfAppr === false, selfHasFinal: self ? selfApprovalHasFinal(ctx, flow, me) : true, step: d.step, rev: Number(d.rev) });
      }
      /** 재검사 실패 — 반영 · 전이 없이 이력(recheck_fail) · 감사만 남긴다(단계 · rev 그대로, 목업 ‘재검사 실패. 승인 취소’) */
      const recheckFail = async (problems: ApplyProblem[]) => {
        const why = problems.map((p) => `${p.key}: ${p.message}`).join(' · ').slice(0, 1000) || '재검사 실패';
        await tx.insert(H).values({ docId: d.id, step: d.step, act: 'recheck_fail', who: me.id, forId: r.forId, self: r.self, why });
        await this.audit(tx, me, origin, { act: '재검사 실패', target: `${d.title}(${d.id})`, why, forId: r.forId }, '재검사 기록');
        return { recheck: problems };
      };
      const applyInput = () => ({
        doc: { id: d.id, type: d.type, rev: Number(d.rev), req: d.req, policyVer: d.policyVer },
        items: items.map((x) => ({ key: x.key, seq: x.seq, kind: x.kind, op: x.op, itemId: x.itemId, itemVer: x.itemVer, name: x.name, abbr: x.abbr, dep: [...x.dep], after: publicAfter(x.after), status: x.status })),
        actor: me, ctx, forId: r.forId, ip: origin.ip, now: new Date(),
      });
      // ④-2 마지막이 아닌 승인(DA · 업무 검토)도 지금 기준으로 재검사(BH-approvals-114 · 115 — 목업 approvals.html 485줄 ‘승인할 때마다(DA·최종) 현재 사전 기준으로 다시’)
      if (act === 'approve' && d.type === 'dict' && !r.effects.includes('dict.apply')) {
        const problems = await this.apply.recheck(tx, applyInput());
        if (problems.length) return recheckFail(problems);
      }
      if (act === 'approve' && d.type === 'model' && !r.effects.includes('model.confirm')) {
        const chk = await this.model.recheckBeforeConfirm(tx, this.modelDoc(d));
        if (!chk.ok) return recheckFail(chk.problems);
      }
      // ⑤ 마지막 승인 — 반영 포트(같은 트랜잭션). 재검사 실패면 반영 없이 이력만(단계 · rev 그대로)
      if (r.effects.includes('dict.apply')) {
        const res = await this.apply.applyFinal(tx, applyInput());
        if (!res.ok) return recheckFail(res.problems);
      }
      // ⑤-2 모델 문서 부수 효과 — 포트(같은 트랜잭션 · 문서 잠금 뒤, 던지면 전부 롤백). 마지막 승인은 재검사 자리를 먼저(실패면 사전과 같은 recheck_fail)
      if (r.effects.includes('model.confirm')) {
        const mdoc = this.modelDoc(d);
        const chk = await this.model.recheckBeforeConfirm(tx, mdoc);
        if (!chk.ok) return recheckFail(chk.problems);
        await this.model.confirm(tx, mdoc);
      } else if (r.effects.includes('model.version_edit')) {
        await this.model.backToEdit(tx, this.modelDoc(d), act === 'withdraw' ? 'withdraw' : 'reject');
      }
      await this.write(tx, d, r, me, origin, items, ctx);
      const nd = (await loadDoc(tx, d.id))!;
      return { ok: await this.detail(tx, ctx, me, nd, names) };
    });
    if ('recheck' in out) throw fail('CONFLICT_STATE', { action: '승인' }, { detail: { recheck: out.recheck } });
    return out.ok;
  }

  private modelDoc(d: DocRow): ModelEffectDoc {
    return { id: d.id, area: d.area, modelVer: d.modelVer, snapshotId: d.snapshotId, snapshotHash: d.snapshotHash };
  }

  /** 허용된 전이 쓰기 — 문서(rev 조건) · 항목 · 예약 · 이력(+ 서버 이력 attach_final · biz_unassigned) · 감사 · outbox */
  private async write(tx: DbTx, d: DocRow, r: Extract<ApprTransitionResult, { ok: true }>, me: Actor, origin: WriteOrigin, items: readonly ItemRow[], ctx: RulesCtx) {
    const done = DONE.has(r.to);
    const upd = await tx.update(D).set({
      step: r.to, line: r.line, rev: sql`${D.rev} + 1`, updatedAt: sql`now()`, doneAt: done ? sql`now()` : null,
    }).where(and(eq(D.id, d.id), eq(D.rev, Number(d.rev)))).returning({ rev: D.rev });
    if (!upd.length) throw fail('CONFLICT_STALE_REVISION', undefined, { detail: { rev: Number(d.rev) } });
    const why = r.hist.why ?? '';
    let recheck: string[] = [];
    if (r.rejectedItems?.length) {
      await tx.update(I).set({ status: 'rejected', rejectWhy: why, rejectedBy: me.id, rejectedAt: sql`now()` }).where(and(eq(I.docId, d.id), inArray(I.key, r.rejectedItems)));
    }
    // 예약 해제 — 반려 · 회수(끝남)만 202. 마지막 승인 성공(dict.apply)의 해제는 반영 포트(203) 몫(apply.port.ts ‘나눔’, TP2202-06)
    if (r.effects.includes('reservations.release') && !r.effects.includes('dict.apply')) await tx.delete(R).where(eq(R.docId, d.id));
    else if (r.effects.includes('reservations.release_items') && r.rejectedItems?.length) await tx.delete(R).where(and(eq(R.docId, d.id), inArray(R.itemKey, r.rejectedItems)));
    if (r.effects.includes('dict.recheck_dependents') && r.rejectedItems?.length) {
      const basket: DictBasketItem[] = items.filter((x) => x.status === 'pending').map((x) => ({ key: x.key, kind: x.kind, op: x.op, name: x.name, abbr: x.abbr, ...(x.dep.length ? { dep: [...x.dep] } : {}) }));
      recheck = recheckTargets(basket, r.rejectedItems);
    }
    await tx.insert(H).values({ docId: d.id, step: r.from, act: r.act, who: me.id, forId: r.forId, self: r.self, why, items: r.rejectedItems ?? [] });
    // 자기 승인으로 최종 단계를 붙였으면 승인 이력 다음에 서버 이력(F-438 · 목업 903줄 — 같은 트랜잭션, step da · who = 승인자)
    if (r.effects.includes('line.attach_final')) {
      await tx.insert(H).values({ docId: d.id, step: 'da', act: 'attach_final', who: me.id, forId: r.forId, self: true, why: APPR_ATTACH_FINAL_WHY });
    }
    await this.audit(tx, me, origin, {
      // 자기 승인은 감사 종류를 따로(BH-approvals-107 — 목업 143줄). 이력 act는 approve 그대로(self 표시)
      act: r.act === 'approve' && r.self ? SELF_APPROVE_AUDIT : r.hist.act, target: `${d.title}(${d.id})`, why, forId: r.forId,
      before: { step: d.step, rev: Number(d.rev), line: d.line.join(' → ') },
      after: {
        step: r.to, rev: r.rev, line: r.line.join(' → '),
        ...(r.self ? { self: true } : {}), ...(r.effects.includes('line.attach_final') ? { attachFinal: '자기 승인 — 최종 승인 단계 추가' } : {}),
        ...(r.rejectedItems ? { items: r.rejectedItems.join(', ') } : {}), ...(recheck.length ? { recheck: recheck.join(', ') } : {}),
      },
    }, ACT_NAME[r.act as ActKind] ?? r.act);
    // 업무 검토 차례(FB-7 · 목업 908 ~ 911줄) — 넘어간 뒤의 문서로 결재할 수 있는 업무 담당자를 센다. 0명이면 ‘할당 필요’ 이력 + 감사(같은 트랜잭션)
    let bizTo: string[] | null = null;
    if (r.to === 'biz') {
      const hist = (await loadHist(tx, [d.id])).get(d.id) ?? [];
      bizTo = approversFor(ctx, toApprovalDoc({ ...d, step: 'biz', line: r.line }, hist), 'biz').map((u) => u.id);
      if (!bizTo.length) {
        const unassigned = '이 업무 영역에 결재할 수 있는 업무 담당자가 없어 결재가 멈춰 있습니다 — Admin에게 할당을 요청하세요';
        await tx.insert(H).values({ docId: d.id, step: 'biz', act: 'biz_unassigned', who: me.id, why: unassigned });
        await this.audit(tx, me, origin, { act: apprActLabel('biz', 'biz_unassigned'), target: `${d.title}(${d.id})`, why: unassigned, after: { step: 'biz', area: d.area ?? '' } }, '할당 필요 기록');
      }
    }
    if (r.effects.includes('notify')) {
      await writeOutbox(tx, {
        bizKey: `appr:${d.id}:${r.rev}:notify`, topic: 'appr.notify',
        payload: {
          docId: d.id, act: r.act, from: r.from, to: r.to, rev: r.rev, req: d.req, ...(r.rejectedItems ? { items: r.rejectedItems } : {}), ...(recheck.length ? { recheck } : {}),
          // 받을 사람 — 업무 검토 차례면 결재할 수 있는 업무 담당자들(0명이면 빈 배열 — 신청자 req에게만). 문구는 화면 몫
          ...(bizTo ? { recipients: bizTo } : {}),
        },
      });
    }
  }

  /* ---------- 결재 정책(MD-41) ---------- */

  private policyDto(p: PolicyRow): ApprovalPolicyDto {
    return { ver: p.ver, finalDict: p.finalDict, selfAppr: p.selfAppr, updatedAt: iso(p.updatedAt), updatedBy: p.updatedBy };
  }

  async getPolicy(actor: Actor): Promise<ApprovalPolicyDto> {
    const { users } = await loadRulesCtx(this.db);
    const me = users.get(actor.id);
    if (!me || !canUser(baseCtx(), me, 'settings')) throw fail('FORBIDDEN_STALE_PERMISSION');
    return this.policyDto(await loadPolicy(this.db));
  }

  /**
   * 저장 = 새 판(ver + 1). If-Match = 읽을 때 받은 ver. 느슨해지는 변경(자기 승인 켜기 · 사전 최종 승인 끄기)의 두 사람 확인(admin.confirm)은 P4 —
   * 지금은 바로 적용 + 감사(D-033과 같은 처리). 바뀐 것이 없으면 저장 · 감사 없이 지금 값.
   */
  async updatePolicy(actor: Actor, ifMatch: string | undefined, raw: unknown, origin: WriteOrigin): Promise<ApprovalPolicyDto> {
    const ver = parseIfMatch(ifMatch, 0);
    const input = parsePolicyUpdate(raw);
    return this.db.transaction(async (tx) => {
      await this.lockText(tx, 'appr:policy');
      const { me } = await this.recheckActor(tx, actor, origin, ['settings']);
      const cur = await loadPolicy(tx);
      if (cur.ver !== ver) throw fail('CONFLICT_STALE_REVISION', undefined, { detail: { rev: cur.ver } });
      const changes = policyAudits(cur, input);
      if (!changes.length) return this.policyDto(cur);
      const next = cur.ver + 1;
      await tx.insert(schema.orgPolicies).values({ ver: next, finalDict: input.finalDict, selfAppr: input.selfAppr, why: input.why, createdBy: me.id });
      for (const c of changes) {
        await this.audit(tx, me, origin, {
          act: c.act, target: '기관·시스템 설정', why: `${c.why} — ${input.why}`, kind: 'admin',
          before: { ver: cur.ver, finalDict: cur.finalDict, selfAppr: cur.selfAppr }, after: { ver: next, finalDict: input.finalDict, selfAppr: input.selfAppr },
        }, '결재 정책 저장');
      }
      return this.policyDto(await loadPolicy(tx));
    });
  }
}
