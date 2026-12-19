import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, isNull, sql, type SQL } from 'drizzle-orm';
import { insertAudit, insertReservations, isOpenDocKeyConflict, reservationConflict, reservationRow, schema, type DbTx } from '@neodb/db';
import {
  APPR_ATTACH_FINAL_WHY, APPR_DENY_ERROR, PROXY_DENY_TEXT, ROLE_NAME, OPS_GOAL_AUDIT_ACT, opsGoalAuditWhy, APPR_UNDO_ACTS, APPR_UNDO_HIST_ACT, type ApprovalModelFields, APPR_DONE_STEPS, APPR_REVIEW_STEPS, COMMON_DOC_KEY, ERRORS, MODEL_CHECK_GROUPS, apprActLabel, apprDocKey, type Actor, type ApprAct, type ApprApproveBlock,
  type ApprDenyReason, type AuditValues, type CheckProblem, type Dbms, type DictBasketItem, type DictItemOp, type DictKind, type ErrorCode, type ModelCheckGroup, type ModelCheckItem, type ReservationKey, type Step,
} from '@neodb/domain';
import {
  apprLiveHist, apprRecheckKeys, apprStats, apprTransition, apprUndo, approversFor, canUser, canUserAct, canUserSeeDoc, docVisibility, lineFor, lineGaps, proxyDeny, recheckTargets, reservationKeyText,
  // 결재 집계용 단계 진입 시각(TP4107-01) — 이 파일의 stepEnteredAt(TP4202-R02 — 실행 취소 복귀를 재진입으로)과 이름이 겹쳐 별칭
  stepEnteredAt as rulesStepEnteredAt,
  policyLoosenWhat, policyUpdateLoosening, selfApprovalHasFinal, type ApprFlowDoc, type ApprStats, type ApprTransitionResult, type PermId, type RulesCtx,
} from '@neodb/rules';
import { baseCtx } from '../auth/guards.js';
import { InjectDb, type Db } from '../common/db.provider.js';
import { AppError, fail } from '../common/errors.js';
import { KIND_TABLE } from '../dict/dict.sql.js';
import { hidesCode } from '../dict/code-groups.js';
import { APPR_APPLY, type ApplyProblem, type ApprApplyPort } from './apply.port.js';
import { AFTER_BATCH_SUB_KEY, AFTER_SERVER_KEYS, AFTER_WARN_KEY, beforeFields } from './apply.sql.js';
import {
  badFormat, docIdOrNull, encodeCursor, parseActBody, parseApprovalCreate, parseCommentBody, parseIfMatch, parseListQuery, parsePolicyUpdate, parseRecheckBody, RECHECK_UNKNOWN_MSG, required, requiredSelect, type ApprListQuery, type ApprovalCreateInput, type DictRequestItemInput,
} from './approvals-input.js';
import { dbNow, isDeadlock, isOpIdUsedConflict, laterDecisionOf, opIdUsedError, undoError, undoRevOf, undoTargetOf } from './undo.js';
import {
  DOC_COLS, LIST_ORDER, afterCursor, docCounts, handledAnyOf, histAt, loadDoc, loadDocSnapshot, loadHist, loadItems, loadPolicy, loadRulesCtx, modelFieldsOf, nextApprDocId, toApprovalDoc, visibilitySql, type DocRow, type HistRow, type ItemRow, type PolicyRow,
} from './approvals.sql.js';
import { classBefore, classNameLocks, isDictItem, itemReservation, lockClassGroups, lockClassRows, orderItems, type BasketItem } from './class-items.js';
import { APPR_ITEM_CHECK, isOpenClash, itemCheckFail, warnsOf, type ItemCheckPort } from './item-check.port.js';
import { APPR_MODEL_EFFECTS, type ModelEffectDoc, type ModelEffectsPort } from './model-effects.js';
import { docImpact, type DocImpact } from './doc-impact.js';
import { loadStatDocs, parseStatsQuery } from './appr-stats.sql.js';
import { putOutbox } from '../common/outbox.js';
import { markDictDocHeadsStale } from './judge-stale.js';
import { loadLives } from '../dict/dict-life.js';
import { maskHistorySystems } from '../dict/history-mask.js';
import { loadCheckPolicy } from '../rules-policy/policy-read.js';
import { lockBuckets, RESERVE_LOCK_CLASS } from './lock-buckets.js';
import { checkModelOf, physModelFor, runModelCheck } from '../model-versions/model-check.ctx.js';
import { assertCandLinksAllowed, checkCandLinks, convertCands, lockLinkedCands } from '../candidates/candidate-links.js';
import { loadBatchRefs, type ApprovalBatchRefDto } from '../dict-batch/dict-batch.refs.js';
import { isApplying, loadCommonRefs, type ApprovalCommonDto } from '../common-editions/common-editions.refs.js';
import { createAdminRequest, notifyPolicyChanged, pendingOf, type PendingAdminRequestDto } from '../org/org-store.js';
import { IAM_USERS_LOCK_KEY } from '../iam/users.service.js';

/** 쓰기 요청의 출처 — 감사 IP와 이 요청 세션의 rev(세션이 없으면 null) */
export interface WriteOrigin { ip: string | null; rev: number | null }

const D = schema.documents, I = schema.docItems, H = schema.docHistory, R = schema.itemReservations, U = schema.users;
type ActKind = Exclude<ApprAct, 'recheck_fail'>;

/* ---------- 응답 모양(계약 조각 ApprovalSummary · ApprovalDetail · ApprovalPolicy) ---------- */

export interface ApprovalSummaryDto {
  id: string; type: 'dict' | 'model'; step: Step; title: string; req: string; reqName?: string;
  line: { steps: string[]; systemCode: string | null; policyVer: number }; area: string | null; createdAt: string; doneAt: string | null; rev: number; myTurn: boolean;
  /** 지금 단계에 들어온 시각 — 진행 중 문서만(rules stepEnteredAt, TP4107-01 · D-139) */
  stepAt?: string;
  /** 건수 — 사전 = 신청 항목 수 · 모델 = 제출 사본의 엔터티 수(T-P2-G6F16) */
  n: number;
  /** 엑셀 일괄 문서의 묶음(T-P3-103 · 계약 ApprovalBatchRef) — 바구니 · 모델 문서는 칸 없음 */
  batch?: ApprovalBatchRefDto | null;
  /** 공통표준 신청 문서의 묶음 · 반영 상태(T-P3-602a · 계약 ApprovalCommon) — 그 밖은 칸 없음 */
  common?: ApprovalCommonDto | null;
}
export interface ApprovalHistoryDto { at: string; step: Step; act: string; label: string; who: string; whoName?: string; forId: string | null; forName?: string | null; self: boolean; why: string; items: string[] }
/** 조회 재검사(ApprovalDetail.recheck) — 사전 문서 = items, 모델 문서 = model(둘을 함께 싣지 않는다) */
export type ApprovalRecheckDto =
  | { rulesVer: number; items: Array<{ key: string; problems: CheckProblem[] }> }
  | { rulesVer: number; model: { block: number; warn: number; groups: Record<ModelCheckGroup, { block: number; warn: number }>; rows: Array<Record<string, unknown>>; stdJudged: boolean; syncBasis: string } };
/** 조회 재검사에 싣는 모델 문제 줄 상한(수는 block · warn · groups가 기준 — 조각 ApprovalRecheckModel.rows) */
export const RECHECK_ROWS_MAX = 200;
/** 조회 재검사에 실을 문제 줄 — ‘표준 연결 끊김’(attrGone)을 앞에 둔다(화면이 이 줄로 ‘신청 뒤 삭제된 표준 n건’을 세므로 상한에 잘리지 않게, BH-approvals-173) */
export const recheckRows = (items: readonly ModelCheckItem[]): ModelCheckItem[] =>
  [...items.filter((i) => i.code === 'attrGone'), ...items.filter((i) => i.code !== 'attrGone')].slice(0, RECHECK_ROWS_MAX);
/** 공통표준 신청 문서의 상세에 싣는 항목 수(수만 건 — 전체 수는 n, 나머지는 commonBatchesListRows) */
export const COMMON_ITEMS_MAX = 1000;
export interface ApprovalDetailDto extends ApprovalSummaryDto, Partial<ApprovalModelFields> {
  why: string; cc: string[];
  items: Array<{ key: string; seq: number; kind: string; op: string; itemId: string | null; itemVer: number | null; name: string; abbr: string; before: Record<string, unknown> | null; after: Record<string, unknown> | null; dep: string[]; status: string; rejectWhy: string | null; why?: string }>;
  history: ApprovalHistoryDto[];
  /** 자기 승인 조건 때문에 승인이 막힌 이유(조건이 맞을 때만) */
  approveBlock?: ApprApproveBlock;
  /** 사전 문서만 — 영향 · 신청 시점 경고 */
  impact?: DocImpact[];
  warnAtSubmit?: Array<{ key: string; name: string; problems: string[] }>;
  /** 진행 중 문서만 — 오늘 검수 기준으로 다시 돌린 조회 재검사 */
  recheck?: ApprovalRecheckDto;
  /** 모델 문서만 — 신청 시점 검수 기준 판 */
  rulesVerAtSubmit?: number | null;
  actions: { approve: boolean; reject: boolean; rejectItems: boolean; withdraw: boolean };
  /** 지금 단계를 처리할 수 있는 사람 수 — 끝난 문서는 null(사전 · 모델 모두) */
  stepApprovers: number | null;
}
export interface ApprovalPolicyDto { ver: number; finalDict: boolean; selfAppr: boolean; updatedAt: string | null; updatedBy: string | null; goalPct: number; slaDays: number }

const ACT_NAME: Record<ActKind, string> = { approve: '승인', reject: '반려', reject_items: '항목 반려', withdraw: '회수' };
/** 행위 → 가드가 본 권한 id(05 §1-1 OR) — 실행 직전 재검사도 같은 묶음 */
const ACT_PERMS: Record<ActKind, PermId[]> = {
  approve: ['appr.da', 'appr.biz', 'appr.final'], reject: ['appr.da', 'appr.biz', 'appr.final'], reject_items: ['appr.da', 'appr.final'], withdraw: ['dict.request', 'model.submit', 'dict.common'],
};
const DONE = new Set<Step>(APPR_DONE_STEPS);
/** 신청 항목이 ID로 가리키는 원본(단어 · 도메인 · 용어 · 엔터티 용어 · 코드)이 사전 표에 모두 있나 — 없으면 숨긴 코드와 같은 404(TP3055-01). 분류(class)는 도메인 그룹 쪽이 따로 본다 */
async function sourcesExist(q: Db | DbTx, items: ReadonlyArray<{ kind: string; op: string; itemId?: string }>): Promise<boolean> {
  const byKind = new Map<DictKind, Set<string>>();
  for (const x of items) if (x.op !== 'add' && x.itemId && Object.hasOwn(KIND_TABLE, x.kind)) byKind.set(x.kind as DictKind, (byKind.get(x.kind as DictKind) ?? new Set()).add(x.itemId));
  for (const [kind, ids] of byKind) {
    const { rows } = await q.execute<{ n: number }>(sql`select count(*)::int as n from ${sql.raw(`dict.${KIND_TABLE[kind].table}`)} where id = any(${sql.param([...ids])}::text[])`);
    if (Number(rows[0]?.n ?? 0) !== ids.size) return false;
  }
  return true;
}
/** 신청 항목이 ID로 가리키는 코드 — 원본 열람 판정(A-1)에 */
const codeIdsOf = (items: ReadonlyArray<{ kind: string; op: string; itemId?: string }>): string[] =>
  [...new Set(items.flatMap((x) => (x.kind === 'code' && x.op !== 'add' && x.itemId ? [x.itemId] : [])))];
const STEP_NAME: Record<string, string> = { da: 'DA 승인', biz: '업무 검토', final: '최종 승인' };
/** 자기 승인인데 신청자가 아닌 최종 승인자가 없을 때 — 조각 approve 설명 · 목업 approvals.html 902 ~ 903줄 */
export const SELF_NO_FINAL_MSG = '자기 승인은 신청자가 아닌 최종 승인자가 있을 때만 할 수 있습니다 — 다른 DA가 승인하거나 기관 담당자를 지정하세요';
/** 자기 승인 비허용 정책에서 자기 문서 승인 — 목업 approvals.html 868줄 */
export const SELF_OFF_MSG = '자기 승인이 비허용으로 바뀌었습니다 — 승인하지 않았습니다. 같은 단계의 다른 결재자가 승인합니다';

/** 먼저 들어온 다른 신청과 겹침 — 목업 dictionary.html 702줄 문구 그대로. 409 CONFLICT_DUPLICATE(approvalsCreate x-errors 안 — 새 코드 없음), detail.items = 겹친 항목 키 */
export function submitClash(names: readonly string[], keys: readonly string[]): AppError {
  return new AppError(ERRORS.CONFLICT_DUPLICATE.status, 'CONFLICT_DUPLICATE', `다른 신청이 먼저 들어왔습니다 — ${names.join(', ')}. 그 항목을 바구니에서 빼고 다시 신청하세요`, 'items', { items: [...keys] });
}
const versText = (v: { submit: number; now: number }) => `신청 v${v.submit} · 판정 v${v.now}`;
/** 모델 문서 재검사 실패 이력 사유(F-841 — 목업 approvals.html 895 ~ 896줄). 미동기화 나눔은 화면 알림(apps/web apprRules transitionFailure)과 같은 규칙 — 검증 묶음 grp(F-1222) */
export function modelRecheckWhy(problems: readonly ApplyProblem[]): string {
  const sync = problems.filter((p) => p.grp === 'sync').length;
  const rest = problems.length - sync;
  return `제출 모델 ${[rest ? `미준수 ${rest}건` : '', sync ? `논리 · 물리 미동기화 ${sync}건` : ''].filter(Boolean).join(' · ')}`;
}
/**
 * 분류 항목은 요청에 key가 없다(계약 ApprovalClassItem) — 항목 오류의 detail.items에서 그 항목만 key 대신 요청 items의 순번(0부터)을 싣는다.
 * 400 = { index, problems }(사전 항목은 { key, problems } 그대로), 409 = 순번 숫자(사전 항목은 key 글자 그대로).
 */
export function withItemIndex(e: unknown, items: ReadonlyArray<{ key: string; kind: string }>): unknown {
  if (!(e instanceof AppError)) return e;
  const { code, message, field, detail } = e.getResponse() as { code: ErrorCode; message: string; field?: string; detail?: { items?: unknown } };
  const at = new Map(items.flatMap((x, i): Array<[string, number]> => (x.kind === 'class' ? [[x.key, i]] : [])));
  if (!at.size || !Array.isArray(detail?.items)) return e;
  const list = (detail.items as Array<string | { key: string }>).map((x) => {
    if (typeof x === 'string') return at.get(x) ?? x;
    const { key, ...rest } = x;
    return at.has(key) ? { index: at.get(key)!, ...rest } : x;
  });
  return new AppError(e.getStatus(), code, message, field, { ...detail, items: list });
}
/** 섞인 막음(400) 안에서 예약만 겹친 항목의 이유 — 409 문구(목업 dictionary.html 702줄)와 같은 말 */
export const RESERVED_CLASH_MSG = '다른 신청이 먼저 들어왔습니다 — 이 항목을 바구니에서 빼고 다시 신청하세요';
/** 삭제 보관 항목의 변경 · 사용 중지 · 삭제 신청(T-P3-202b) */
const ARCHIVED_PROBLEM = { f: 'name', msg: '삭제 보관된 항목이라 변경 · 사용 중지 · 삭제를 신청할 수 없음', lvl: 'block' as const };
/** 의견 남기기 열람 권한 — 목록 · 상세와 같은 묶음(새 권한 id 없음, D-072) */
const VIEW_PERMS: PermId[] = ['dict.view', 'model.view'];
/** 대기함 한 번에 읽는 후보 문서 수(F-357) — 쪽 + 1건이 차면 멈춘다. 쪽이 더 크면 쪽 + 1 */
export const QUEUE_CHUNK = 100;
/** 결재함 집계를 볼 수 있는 권한(그중 하나 — 컨트롤러 @Can과 같은 묶음) */
const STATS_PERMS: readonly PermId[] = ['appr.da', 'appr.final', 'settings'];
/** 최종 승인 차례인데 결재할 수 있는 사람이 0명일 때의 이력 사유(목업 approvals.html 919줄 토스트와 같은 말) */
export const FINAL_UNASSIGNED_WHY = '결재할 수 있는 최종 승인자가 없어 결재가 멈춰 있습니다 — Admin에게 담당 지정을 요청하세요';
/** 계약 ApprovalCheckProblem(닫힌 스키마)의 칸만 */
const PROBLEM_KEYS = ['f', 'msg', 'lvl', 'rule', 'k', 'field', 'ver'] as const;
const problemOf = (p: CheckProblem): CheckProblem => Object.fromEntries(PROBLEM_KEYS.filter((k) => (p as unknown as Record<string, unknown>)[k] !== undefined).map((k) => [k, (p as unknown as Record<string, unknown>)[k]])) as unknown as CheckProblem;
const strOf = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);
/** 저장된 문서 항목 → 신청 검사 입력(신청 때 after에 함께 저장한 dom · parts · dupReason을 다시 꺼낸다) */
export function recheckInputOf(x: Pick<ItemRow, 'key' | 'kind' | 'op' | 'itemId' | 'itemVer' | 'name' | 'abbr' | 'after'> & { why?: string | null }): DictRequestItemInput {
  const a = publicAfter(x.after) ?? {};
  const parts = Array.isArray(a.parts) ? a.parts.filter((p): p is string => typeof p === 'string') : [];
  const dom = strOf(a.dom), dupReason = strOf(a.dupReason);
  return {
    key: x.key, kind: x.kind, op: x.op, name: x.name, abbr: x.abbr, after: a,
    ...(x.itemId ? { itemId: x.itemId } : {}), ...(x.itemVer ? { itemVer: x.itemVer } : {}), ...(dom ? { dom } : {}), ...(parts.length ? { parts } : {}), ...(dupReason ? { dupReason } : {}), ...(x.why ? { why: x.why } : {}),
  };
}
/** 실행 취소 감사 act(조각 approvalsUndo 설명 — ‘결재 실행 취소’) */
export const UNDO_AUDIT_ACT = '결재 실행 취소';
/** 반려 표시 재검사 409 — 조각 approvalsRecheck 예시 문구 */
export const RECHECK_STATE_MSG = '검사하지 않았습니다. 결재 중인 사전 신청 문서만 다시 검사할 수 있습니다';
/** 자기 승인 감사 종류(목업 approvals.html 143줄 — ‘사유는 결재 이력과 감사 로그에 ‘자기 승인’으로 남습니다’) */
export const SELF_APPROVE_AUDIT = '자기 승인';
/**
 * 재검사 실패 감사 before · after(TP4APL-R01 · BH-audit-004) — 재검사한 단계 · rev. 전이가 없어 둘 다 같은 값이다.
 * before만 남기면 AuditListItem.changed가 step · rev를 바뀐 칸으로 보인다 — 같은 값을 둘 다 두어 바뀐 칸 없음(changed = [])
 */
export const recheckFailAudit = (d: { step: string; rev: number | string }) => ({ before: { step: d.step, rev: Number(d.rev) }, after: { step: d.step, rev: Number(d.rev) } });
/** doc_items.after에만 두는 서버 칸 — 응답 after에는 싣지 않는다(닫힌 계약. 최상위 warnAtSubmit 노출은 계약 작업 G6F15 뒤) */
export { AFTER_WARN_KEY };
/** 응답용 after — 서버 칸(warnAtSubmit)을 뺀다 */
export function publicAfter(after: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!after || !AFTER_SERVER_KEYS.some((k) => k in after)) return after;
  return Object.fromEntries(Object.entries(after).filter(([k]) => !AFTER_SERVER_KEYS.includes(k)));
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
/** 지금 단계 진입 시각(TP4107-01) — 결재 집계(appr-stats.sql loadStatDocs)와 같은 입력: 실행 취소한 결정을 뺀 이력 + rules stepEnteredAt */
const stepAtOf = (d: DocRow, hist: readonly HistRow[]): string =>
  rulesStepEnteredAt({ line: d.line, step: d.step, createdAt: iso(d.createdAt)!, hist: apprLiveHist(hist.map((h) => ({ ...h, whoId: h.who }))).map((h) => ({ step: h.step, act: h.act, at: iso(h.at)! })) });
const notFound = () => fail('NOT_FOUND');
const forbidden = (msg: string, detail?: unknown) => new AppError(ERRORS.FORBIDDEN.status, 'FORBIDDEN', msg, undefined, detail);

/**
 * 전이 거부 이유 → 오류(APPR_DENY_ERROR 코드 그대로 — 새 코드 없음). 행위자 거부(NOT_ACTOR)는 자기 승인 사유를 골라 목업 문구로.
 * 자기 승인 사유(o.block)는 상세 approveBlock과 **같은 함수**(ApprovalsService.approveBlockOf)의 결과를 그대로 받는다(TPG6F16-03 — 상세에 막힘 표시가 없으면
 * 실행도 자기 승인 문구를 내지 않는다. 예: 최종 승인 권한만 가진 신청자가 자기 문서의 DA 단계를 승인하면 단계 문구).
 * 판정 순서는 apprTransition(rev → 끝남 → 단계 → 전이표 → 행위자 → 사유 → 항목).
 */
export function denyError(reason: ApprDenyReason, o: { act: ActKind; block?: ApprApproveBlock; step: Step; rev: number }): AppError {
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
      if (o.act === 'approve' && o.block === 'self') return forbidden(SELF_OFF_MSG, { reason, self: true });
      if (o.act === 'approve' && o.block === 'no_final') return forbidden(SELF_NO_FINAL_MSG, { reason, self: true });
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
 * 쓰기 순서(T-P2-404 수정 2 교훈): 업무 잠금 → 실행자 재검사(사용자 행 FOR SHARE 뒤 다시 읽기) → 판정 → 쓰기.
 * 업무 잠금 순서 — 설계 §13.4, 결재 문서를 건드리는 모든 경로(신청 · 재신청 · 모델 확정 신청 · 승인 · 반려 · 항목별 반려 · 회수 · 실행 취소)가 이 한 순서(TP3005-01 · R1-01):
 *   ① 사전 예약 키 · 바구니(doc:{key}) 권고 잠금(버킷 — 버킷 번호 순서) → ② 시스템 행(FOR SHARE — 모델 확정 신청) → ③ 모델 버전 행(FOR UPDATE)
 *   → ③' 실행자 사용자 행(FOR SHARE — 재검사, recheckActor · freshActor) → ④ 신청번호(appr:doc-id) · 결재 문서 행(FOR UPDATE)
 *   F-1743: 신청번호를 잡는 두 경로(사전 신청 submitDict · 모델 확정 신청 model-versions commitSubmit) 모두 실행자 행 → 신청번호 순서다. IAM 회수(사용자 행 UPDATE)는
 *   신청번호를 잡지 않으므로, 번호를 쥔 채 회수가 잡은 사용자 행을 기다리는 쪽이 없다(번호 발급이 회수 동안 멈추지 않고, 회수 뒤 신청은 재검사에서 401 · 403).
 *   → ⑤ 그 뒤 반영 포트 · 모델 효과 포트의 잠금(사전 행 · 판정 머리 — 이미 잡은 버전 행은 다시 잡아도 바로 통과).
 *   문서 행을 쥔 채 앞 단계(예약 · 버전)를 기다리지 않는다 — 그러면 앞 단계를 쥔 채 문서를 기다리는 쪽과 교착해 409 대신 500이 난다.
 *   그래서 전이 · 실행 취소는 잠그지 않고 문서를 한 번 읽어(어느 버전 · 바구니인지) 앞 단계를 먼저 잡은 뒤 문서 행을 잠근다.
 *   안전망: 그래도 교착(40P01)이 나면 500이 아니라 계약의 409(전이 = CONFLICT_STALE_REVISION, 실행 취소 = UNDO_CHANGED)로 — 전부 롤백이라 다시 하면 된다.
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

  /** 신청 본문 area 재검사(F-729 · D-082) — 살아 있고 사용 중인 영역 + canUser model.view(영역 → 시스템 · 열람 범위). 아니면 400 VALIDATION_FORMAT field area(존재를 드러내지 않음) */
  private async assertRequestArea(q: Db | DbTx, ctx: RulesCtx, me: Actor, areaId: string): Promise<void> {
    const A = schema.areas;
    const found = q.select({ id: A.id }).from(A).where(and(eq(A.id, areaId), isNull(A.deletedAt), eq(A.off, false)));
    const [a] = 'rollback' in q ? await found.for('share') : await found; // 트랜잭션 안이면 영역 행을 잡는다(재생 전 검사는 잠그지 않음)
    if (!a || !canUser(ctx, me, 'model.view', { area: a.id })) throw badFormat('area', '이 업무 영역에서는 신청할 수 없습니다');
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
  /** 예약 키 · 바구니 업무 잠금 — 버킷으로 묶어 한 문장에서(F-1016: 10만 항목도 잠금 LOCK_BUCKETS개까지). 신청 · 실행 취소가 같은 버킷을 쓴다. 한 트랜잭션에서 한 번만 부른다(교착 없음) */
  private async lockReservations(tx: DbTx, keys: ReadonlyArray<ReservationKey>, docKey: string, more: readonly string[] = []) {
    await lockBuckets(tx, RESERVE_LOCK_CLASS, [...keys.map(reservationLockText), `doc:${docKey}`, ...more]);
  }

  private async audit(tx: DbTx, actor: Actor, origin: WriteOrigin, a: { act: string; target: string; why: string; forId?: string | null; kind?: 'admin' | 'work'; before?: AuditValues | null; after?: AuditValues | null }, verb: string) {
    try {
      await insertAudit(tx, { actor: { id: actor.id, name: actor.name }, for: a.forId ?? null, ip: origin.ip, kind: a.kind ?? 'work', act: a.act, target: a.target, why: a.why, sysCode: null, before: a.before ?? null, after: a.after ?? null });
    } catch {
      throw fail('SERVER_AUDIT_FAILED', { verb });
    }
  }

  /**
   * 대리 처리 거절(BH-approvals-111 · TP4202-03) — 나에게 위임한 적 있는 원 담당자(끝난 위임 포함 · 최근 순) 가운데 이 문서를 볼 수 있는 사람이 있으면
   * 그 위임으로 이 단계를 대리할 수 없는 이유(rules proxyDeny)를 403으로. 해당 없으면 null(부르는 쪽이 원래 404 · 403).
   * 위임을 받은 적 없는 사람에게는 늘 null — 일반 문서의 존재 숨김은 그대로다. 판정 입력(ctx)은 사용자 잠금 뒤에 읽은 것.
   * 실제 대리 맥락만(TP4202-R02): 위임의 유효 구간[max(등록 시각, 시작일 0시 KST), min(끝낸 시각, 끝 날 다음 0시 KST)]이 문서가 지금 단계에 들어온 뒤(entered ~ 지금)와 겹칠 때만 —
   * 위임이 끝난 뒤 그 단계에 들어온 문서는 대리인이 한 번도 대리할 수 없었으므로 대리 거절이 아니라 없는 문서와 같은 404(존재 숨김)다.
   */
  private async proxyDenyError(tx: DbTx, ctx: RulesCtx, me: Actor, flow: ApprFlowDoc, step: Step, entered: SQL): Promise<AppError | null> {
    const start = sql`greatest(created_at, date_from::timestamp at time zone 'Asia/Seoul')`;
    const end = sql`least(coalesce(ended_at, 'infinity'::timestamptz), (date_until + 1)::timestamp at time zone 'Asia/Seoul')`;
    const rows = (await tx.execute(sql`select user_id from iam.delegations
      where to_id = ${me.id} and ${start} < ${end} and ${start} <= now() and ${end} > ${entered}
      group by user_id order by max(created_at) desc`)).rows as Array<{ user_id: string }>;
    for (const { user_id: origId } of rows) {
      const orig = ctx.users.find((u) => u.id === origId);
      if (!orig || !canUserSeeDoc(ctx, orig, flow)) continue;
      const why = proxyDeny(ctx, me, origId, flow, step);
      if (!why) continue;
      const roles = me.roles.map((x) => ROLE_NAME[x]).join(' · ') || '역할 없음';
      return forbidden(`지금 역할(${roles})로는 ${flow.id}의 ${STEP_NAME[step] ?? step} 단계를 처리할 수 없습니다 — ${PROXY_DENY_TEXT[why]}`, { reason: why, step });
    }
    return null;
  }

  private flowDoc(d: DocRow, hist: readonly HistRow[], items: readonly ItemRow[]): ApprFlowDoc {
    return { ...toApprovalDoc(d, hist), rev: d.rev, items: items.map((x) => ({ key: x.key, status: x.status })) };
  }

  private summary(ctx: RulesCtx, me: Actor, d: DocRow, hist: readonly HistRow[], names: Map<string, string>, n: number, batch?: ApprovalBatchRefDto, common?: ApprovalCommonDto): ApprovalSummaryDto {
    const doc = toApprovalDoc(d, hist);
    const reqName = names.get(d.req);
    return {
      id: d.id, type: d.type, step: d.step, title: d.title, req: d.req, ...(reqName ? { reqName } : {}),
      line: { steps: [...d.line], systemCode: d.systemCode, policyVer: d.policyVer }, area: d.area,
      createdAt: iso(d.createdAt)!, doneAt: iso(d.doneAt), rev: Number(d.rev),
      myTurn: (APPR_REVIEW_STEPS as readonly Step[]).includes(d.step) && canUserAct(ctx, me, doc, d.step),
      ...((APPR_REVIEW_STEPS as readonly Step[]).includes(d.step) ? { stepAt: stepAtOf(d, hist) } : {}),
      n,
      ...(batch ? { batch } : {}),
      ...(common ? { common } : {}),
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
    const [hist, allItems] = await Promise.all([loadHist(q, [d.id]).then((m) => m.get(d.id) ?? []), loadItems(q, d.id)]);
    const common = (await loadCommonRefs(q, [d])).get(d.id);
    const items = common ? allItems.slice(0, COMMON_ITEMS_MAX) : allItems;
    // 화면에 내는 항목 전후의 적용 범위 시스템 코드 — 사전 이력과 같은 가림(TP4207b-02 · D-115: 조회 범위 밖 코드 = null). 검사 · 영향 판정은 원본(items) 그대로
    const shown = await maskHistorySystems(q, me, items);
    // 지금 단계 처리 가능 인원(목업 approversFor(d, d.step).length — 끝난 문서는 null) · 모델 문서 칸(F-519 — 연결 사전 문서는 열람 판정을 통과한 것만, TP2602a2-01)
    const stepApprovers = (APPR_REVIEW_STEPS as readonly Step[]).includes(d.step) ? approversFor(ctx, toApprovalDoc(d, hist), d.step).length : null;
    const model = d.type === 'model' ? await modelFieldsOf(q, ctx, me, d) : {};
    const flow = this.flowDoc(d, hist, allItems);
    // 반영 중이면 아무것도 할 수 없다(처리하면 409 applying)
    const actions = isApplying(common) ? { approve: false, reject: false, rejectItems: false, withdraw: false } : this.actionsOf(ctx, me, flow);
    const block =this.approveBlockOf(ctx, me, flow, actions.approve);
    const live = (APPR_REVIEW_STEPS as readonly Step[]).includes(d.step);
    // 선택 칸(T-P2-G6F16 — 이 문서를 볼 수 있는 사람에게만: 부르는 쪽이 열람 판정을 끝낸 뒤에만 detail을 부른다)
    const snap = d.type === 'model' ? await loadDocSnapshot(q, d.snapshotId) : undefined;
    const n = d.type === 'dict' ? allItems.length : (await docCounts(q, [d.id])).get(d.id) ?? 0;
    // 공통표준 문서 — 잘린 묶음으로는 검사하지 않고(같이 올린 단어 · 도메인이 빠져 없다고 나온다), 영향은 항목마다 세지 않는다(commonBatchesListRows uses)
    const recheck = !live || items.length < allItems.length ? undefined : d.type === 'dict' ? await this.dictRecheck(q, ctx, me, d, items) : snap ? await this.modelRecheck(q, snap) : undefined;
    const extra = d.type === 'dict'
      // 사전 문서 신청 시점 검수 기준 판(BH-approvals-081 사전 부분 — 0022 check_ver, 기록 없는 옛 문서는 null = ‘신청 시점 기록 없음’)
      ? { warnAtSubmit: warnAtSubmitOf(items), ...(items.length && !common ? { impact:await docImpact(q, ctx, me, items) } : {}), rulesVerAtSubmit: d.checkVer ?? null }
      : { rulesVerAtSubmit: snap?.checkVer ?? null };
    return {
      ...this.summary(ctx, me, d, hist, names, n, (await loadBatchRefs(q, me, [d])).get(d.id), common),
      ...(isApplying(common) ? { myTurn: false } : {}),
      ...model,
      ...extra,
      ...(recheck ? { recheck } : {}),
      ...(block ? { approveBlock: block } : {}),
      stepApprovers,
      why: d.why, cc: [...d.cc],
      items: shown.map((x) => ({ key: x.key, seq: x.seq, kind: x.kind, op: x.op, itemId: x.itemId, itemVer: x.itemVer, name: x.name, abbr: x.abbr, before: x.before, after: publicAfter(x.after), dep: [...x.dep], status: x.status, rejectWhy: x.rejectWhy, ...(x.why ? { why: x.why } : {}) })),
      history: hist.map((h) => this.histDto(h, names)),
      actions,
    };
  }

  private histDto(h: HistRow, names: Map<string, string>): ApprovalHistoryDto {
    const whoName = names.get(h.who);
    // 대리 처리면 원 담당자 이름(T-P4-202 · BH-approvals-089 · 124 — 화면 = label + domain apprProxySuffix(forName))
    const forName = h.forId ? (names.get(h.forId) ?? h.forId) : null;
    return {
      at: iso(h.at)!, step: h.step, act: h.act, label: h.act === 'submit' ? '신청' : apprActLabel(h.step, h.act), who: h.who, ...(whoName ? { whoName } : {}),
      forId: h.forId, ...(h.forId ? { forName } : {}), self: h.self, why: h.why, items: [...h.items],
    };
  }

  /**
   * approveBlock(조각 ApprovalDetail.approveBlock — BH-approvals-108): 진행 중 · DA 단계 · 내 신청 · 그 단계 승인 권한이 있는데 **자기 승인 조건 하나 때문에만** 승인할 수 없을 때.
   * ‘자기 승인 조건만 빼면 처리할 수 있는가’를 실행과 같은 함수로 본다 — 자기 승인을 허용으로 둔 판정 입력에서 canUserAct가 참이어야 한다(권한 · 범위 · 계정 상태).
   * 그다음 값은 실행(apprTransition)의 판정 순서 그대로: 비허용 정책이면 self, 허용인데 selfApprovalHasFinal이 false면 no_final(결과를 그대로 쓴다).
   */
  approveBlockOf(ctx: RulesCtx, me: Actor, flow: ApprFlowDoc, canApprove: boolean): ApprApproveBlock | undefined {
    if (canApprove || flow.step !== 'da' || flow.req !== me.id) return undefined;
    if (!ACT_PERMS.approve.some((p) => canUser(baseCtx(), me, p))) return undefined;
    const allowed: RulesCtx = { ...ctx, org: { ...ctx.org, selfAppr: true } };
    if (!canUserAct(allowed, me, flow, 'da')) return undefined;
    if (ctx.org.selfAppr === false) return 'self';
    return selfApprovalHasFinal(ctx, flow, me) ? undefined : 'no_final';
  }

  /**
   * 사전 문서 조회 재검사(조각 ApprovalRecheckDict) — 신청 검사 포트(APPR_ITEM_CHECK — 미리 검사 · 신청 · 반영 재검사와 같은 함수)를 서버 안에서 부른다.
   * 검사 API(POST /dictionary/check)의 권한은 넓히지 않는다 — 이 문서의 결과만, 이 문서를 볼 수 있는 사람에게(D-072). 다른 진행 중 문서의 번호는 포트가 호출자 열람 판정으로 가린다.
   * 항목별 반려된 항목은 뺀다(목업 checkDictDoc). 항목이 없는 문서는 칸을 내지 않는다. 읽기만(이력 · 상태를 바꾸지 않는다).
   */
  private async dictRecheck(q: Db | DbTx, ctx: RulesCtx, me: Actor, d: DocRow, items: readonly ItemRow[], keys?: readonly string[]): Promise<ApprovalRecheckDto | undefined> {
    if (!items.length) return undefined;
    // keys = 반려 표시 재검사(F-828)가 고른 항목(apprRecheckKeys — 반려되지 않고 제외 목록에 없는 항목, 문서 순서)
    const pick = keys ? new Set(keys) : null;
    const live = items.filter((x) => (pick ? pick.has(x.key) : x.status !== 'rejected'));
    // 오늘의 검수 기준으로(조각 rulesVer) — 승인 재검사(apply.service)와 같은 판
    const pol = await loadCheckPolicy(q);
    const res = live.length ? await this.itemCheck.checkAll(q as DbTx, me, ctx, live.map(recheckInputOf), d.id, pol, !!d.commonBatchId, !!d.batchId) : [];
    const by = new Map(res.map((r) => [r.key, r.problems]));
    return { rulesVer: pol.ver, items: live.map((x) => ({ key: x.key, problems: (by.get(x.key) ?? []).map(problemOf) })) };
  }

  /**
   * 모델 문서 조회 재검사(조각 ApprovalRecheckModelDoc) — 제출 사본(지금 작업본 아님)을 **오늘** 검수 기준으로 rules modelCheck에 넣은 결과.
   * 승인 재검사(model-effects recheckBeforeConfirm — 같은 최신 판)와 같은 변환 · 같은 함수(checkModelOf · runModelCheck)를 쓴다. 문제 줄은 RECHECK_ROWS_MAX까지.
   */
  private async modelRecheck(q: Db | DbTx, snap: { areaId: string; body: Record<string, unknown>; dbms: string | null }): Promise<ApprovalRecheckDto> {
    const policy = await loadCheckPolicy(q);
    const run = await runModelCheck(q, checkModelOf(snap.body), policy, (snap.dbms ?? undefined) as Dbms | undefined, { areaId: snap.areaId, ...('rollback' in q ? { savepoint: true } : {}), phys: await physModelFor(q, snap.areaId, snap.body) });
    const r = run.result;
    const groups = Object.fromEntries(MODEL_CHECK_GROUPS.map((g) => [g, { block: 0, warn: 0 }])) as Record<ModelCheckGroup, { block: number; warn: number }>;
    for (const i of r.items) groups[i.grp][i.lvl] += 1;
    const sum = (k: 'block' | 'warn') => MODEL_CHECK_GROUPS.reduce((t, g) => t + groups[g][k], 0);
    return {
      rulesVer: policy.ver,
      model: {
        block: sum('block'), warn: sum('warn'), groups,
        rows: recheckRows(r.items).map((i) => ({ grp: i.grp, code: i.code, lvl: i.lvl, e: i.e ?? null, en: i.en ?? null, ai: i.ai ?? null, a: i.a ?? null, msg: i.msg, ...(i.sync !== undefined ? { sync: i.sync } : {}), ...(i.rel !== undefined ? { rel: i.rel } : {}) })),
        stdJudged: r.stdJudged, syncBasis: r.syncBasis,
      },
    };
  }

  /* ---------- 신청(approvalsCreate) ---------- */

  /**
   * 멱등 키 대상 범위 검사(F-351 — 공용 인터셉터가 차지 · 재생 전에 부른다, @IdempotencyScope): 신청 대상 문서 종류의 신청 권한을 지금 DB의 계정으로.
   * 지금 계약은 사전(dict) 신청만 받으므로 dict.request(기관 전체)만 본다 — type이 틀린 본문(예: model)은 범위 검사를 지나 파서가 400 VALIDATION_FORMAT(TP2202-R1-02).
   * 모델 신청(model.submit · 담당 시스템)은 601에서 계약과 함께 넣는다. 없으면 403 FORBIDDEN_STALE_PERMISSION
   * (계약 x-errors 안의 코드 — 사전 신청은 기관 범위라 FORBIDDEN_SCOPE가 생기지 않는다). 권한을 잃은 계정이 같은 키로 저장된 201을 다시 받지 못한다.
   */
  async assertCreateScope(actor: Actor, raw: unknown): Promise<void> {
    const { ctx, users } = await loadRulesCtx(this.db);
    const me = users.get(actor.id);
    if (!me || !canUser(baseCtx(), me, 'dict.request')) throw fail('FORBIDDEN_STALE_PERMISSION');
    // 신청 영역(F-735 · TPG6F19-01) — 재생 전에도 트랜잭션 안과 같은 검사. 열람 범위를 잃었거나 영역이 지워지거나 사용 중지면 저장된 201 대신 400(field area).
    // 본문이 형식에 맞지 않으면 여기서는 넘긴다(재생은 처음과 같은 본문만 — 처리기의 파서가 400)
    let input: ApprovalCreateInput;
    try { input = parseApprovalCreate(raw); } catch { return; }
    const { area } = input;
    // 볼 수 없게 된 코드를 고친 신청은 저장된 201도 다시 주지 않는다(A-1)
    // 없는 원본도 같은 404(TP3055-01) — 이미 쓴 키를 다른 본문으로 보내는 경로(키 충돌 409)보다 먼저, 처리기와 같은 판정
    if (!(await sourcesExist(this.db, input.items)) || (await hidesCode(this.db, ctx, me, codeIdsOf(input.items)))) throw fail('NOT_FOUND');
    assertCandLinksAllowed(ctx, me, input.candLinks); // 후보 전환은 cand.decide(D-109 1) — 권한을 잃었으면 저장된 201도 다시 주지 않는다
    if (area) await this.assertRequestArea(this.db, ctx, me, area);
  }

  async create(actor: Actor, raw: unknown, origin: WriteOrigin): Promise<ApprovalDetailDto> {
    const input = parseApprovalCreate(raw);
    try {
      return await this.createDict(actor, input, origin, { docKey: apprDocKey({ type: 'dict', basket: input.basket }), dupLabel: '바구니 신청', dupField: 'basket' });
    } catch (e) {
      throw withItemIndex(e, input.items);
    }
  }

  /**
   * 사전 신청 한 건(공개 명령 — 설계 §13.4 · §13.5: 결재 문서는 approval 소유). 바구니 신청(create)과 엑셀 일괄 신청(T-P3-103 dict-batch submit)이 같이 쓴다.
   * o.tx가 있으면 부르는 쪽 트랜잭션 안에서(엑셀 일괄 — 묶음을 잠그고 토큰 · 재판정을 끝낸 뒤) 같은 잠금 · 재검사 · 예약 · 쓰기를 한다.
   * o.batch = appr.documents batch_id · batch_part(엑셀 일괄 문서), o.docKey = 같은 키 진행 중 문서 하나(domain apprDocKey).
   * o.afterRowLock = 수정 대상 사전 행 잠금(⑤ FOR SHARE) 직후, 버전 판정 전에 부른다(엑셀 일괄 신청의 사전 세대 재확인 — TP3103-R2-02 · §13.4 행 잠금 → 세대).
   *   잠금을 기다리는 동안 반영이 커밋됐으면 여기서 부르는 쪽 계약의 오류(409 DICT_BATCH_CHANGED + rows)를 던진다 — 버전 어긋남(CONFLICT_STALE_REVISION)보다 먼저.
   * o.docLock = 다른 결재 문서 행 잠금 자리(§13.4 ④ — 예약 · 실행자 행 뒤, 분류 그룹 · 사전 행(⑤) · 세대보다 먼저). 엑셀 일괄 신청이 보류 행이 기다리는
   *   선행 문서를 FOR SHARE로 잡아 커밋까지 끝나지 않게 한다(F-1131). 전이(승인 · 반려 · 회수)는 문서 행 FOR UPDATE 뒤에 사전 행 · 세대를 잡으므로,
   *   문서를 이보다 늦게(사전 행 · 세대를 쥔 채) 기다리면 교착이 된다.
   */
  async createDict(
    actor: Actor, input: ApprovalCreateInput, origin: WriteOrigin,
    o: { docKey: string; dupLabel: string; dupField: string; batch?: { id: string; part: number; sub?: Record<string, number> }; tx?: DbTx; afterRowLock?: (tx: DbTx) => Promise<void>; docLock?: (tx: DbTx) => Promise<void> },
  ): Promise<ApprovalDetailDto> {
    return this.submitDict(actor, input, origin, { ...o, done: (tx, ctx, me, d, names) => this.detail(tx, ctx, me, d, names) });
  }

  /**
   * 공통표준 신청(T-P3-602a — common-editions submit만 부른다): 공통 항목을 바꾸는 유일한 신청이라 권한이 dict.common이고 검사가 ctx.common이다.
   * 항목이 수만 건이라 순서(신규 단어 → 도메인 → 코드 → 용어 → 변경 → 폐기)와 이전 값(before)은 부르는 쪽이 정하고, 상세를 만들지 않는다.
   */
  async createCommon(
    actor: Actor, input: ApprovalCreateInput, origin: WriteOrigin,
    o: { batchId: string; before: ReadonlyMap<string, Record<string, unknown>>; tx: DbTx; afterRowLock: (tx: DbTx) => Promise<void> },
  ): Promise<{ id: string }> {
    return this.submitDict(actor, input, origin, {
      docKey: COMMON_DOC_KEY, dupLabel: '공통표준 신청', dupField: 'batch', common: { batchId: o.batchId, before: o.before }, tx: o.tx, afterRowLock: o.afterRowLock, done: (_tx, _ctx, _me, d) => Promise.resolve({ id: d.id }),
    });
  }

  private async submitDict<T>(
    actor: Actor, input: ApprovalCreateInput, origin: WriteOrigin,
    o: {
      docKey: string; dupLabel: string; dupField: string; batch?: { id: string; part: number; sub?: Record<string, number> }; common?: { batchId: string; before: ReadonlyMap<string, Record<string, unknown>> };
      tx?: DbTx; afterRowLock?: (tx: DbTx) => Promise<void>; docLock?: (tx: DbTx) => Promise<void>; done:(tx: DbTx, ctx: RulesCtx, me: Actor, d: DocRow, names: Map<string, string>) => Promise<T>;
    },
  ): Promise<T> {
    const asked = input.items.map((it): BasketItem => ({
      key: it.key, kind: it.kind, op: it.op, name: it.name, abbr: it.abbr,
      ...(it.itemId ? { id: it.itemId } : {}), ...(it.itemVer ? { ver: it.itemVer } : {}), ...(it.dom ? { dom: it.dom } : {}), ...(it.parts ? { parts: it.parts } : {}),
    }));
    const ordered = o.common ? asked : orderItems(asked);
    const dupDoc = () => (o.common ? fail('CONFLICT_STATE', { action: '신청' }, { detail: { reason: 'open' } }) : fail('CONFLICT_DUPLICATE', { label: o.dupLabel }, { field: o.dupField }));
    const byKey = new Map(input.items.map((x) => [x.key, x]));
    const keys = ordered.map((it) => ({ it, k: itemReservation(it) }));
    // 같은 신청 안에서 같은 예약 키가 두 번이면 DB 고유 제약 전에 400(어느 항목인지 알려 준다)
    const seen = new Map<string, string>();
    for (const { it, k } of keys) {
      const t = reservationLockText(k);
      if (seen.has(t)) throw badFormat('items', `같은 항목을 두 번 신청했습니다 — ${seen.get(t)} · ${it.key}`);
      seen.set(t, it.key);
    }
    const docKey = o.docKey;

    const run = async (tx: DbTx): Promise<T> => {
        // ① 업무 잠금 — 예약 키 · 바구니(버킷 번호 순서 — 교착 없음) → 신청번호. 실행자 행을 잡기 전에(고유 색인 대기 중 IAM 회수를 막지 않게 — 404 수정 2)
        await this.lockReservations(tx, keys.map(({ k }) => k), docKey, classNameLocks(input.items));
        // 신청번호 잠금(appr:doc-id)은 ⑦ 번호 발급 직전에 잡는다(F-381) — 검사 데이터 조회 · 최대 1,000항목 판정 동안 다른 바구니 신청이 기다리지 않게
        // ①-1 전환할 후보 행(T-P3-202a) — 사전 행(⑤)보다 먼저 잡는다(후보 처리는 후보 → 문서 · 사전 행 순)
        const links = input.candLinks ?? [];
        await lockLinkedCands(tx, links);
        // ② 실행자 재검사 — 후보 전환(candLinks)이면 cand.decide도(D-109 1 — 아니면 403이고 신청도 만들지 않는다)
        const { ctx, me, policy, names } = await this.recheckActor(tx, actor, origin, [o.common ? 'dict.common' : 'dict.request']);
        // ②-0 원본 열람(A-1 · R-28) — ID로 고른 원본이 없거나(TP3055-01) 볼 수 없는 시스템 전용 코드면 사전 상세와 같은 404.
        //      예약 겹침 · 버전 검사보다 먼저 — 없는 ID가 409가 되면 응답 코드로 숨긴 코드의 존재가 드러난다
        if (!(await sourcesExist(tx, input.items)) || (await hidesCode(tx, ctx, me, codeIdsOf(input.items)))) throw fail('NOT_FOUND');
        assertCandLinksAllowed(ctx, me, links);
        const linked = await checkCandLinks(tx, links, input.items.filter(isDictItem));
        // ②-1 업무 영역(F-729 · D-082) — 신청자가 그 영역을 볼 수 있어야 한다(model.view + 열람 범위). 없음 · 지움 · 사용 중지 · 범위 밖은 같은 400(존재를 드러내지 않음)
        if (input.area) await this.assertRequestArea(tx, ctx, me, input.area);
        // ③ 결재선 스냅샷 · 공백(R-06 — 자기 승인 정책 · 최종 독립성까지 lineGaps가 함께 본다)
        const line = lineFor(ctx, 'dict');
        const gaps = lineGaps(ctx, { type: 'dict', req: me.id, line, cc: input.cc });
        if (gaps.length) {
          throw new AppError(ERRORS.CONFLICT_STATE.status, 'CONFLICT_STATE',
            `사전 신청을 처리할 ${gaps.map((s) => STEP_NAME[s] ?? s).join(' · ')} 담당자가 없습니다 — 신청하면 결재가 멈춥니다. Admin에게 담당 지정을 요청하세요`, undefined, { gaps });
        }
        // ④ 같은 바구니 진행 중
        const [open] = await tx.select({ id: D.id }).from(D).where(and(eq(D.key, docKey), inArray(D.step, [...APPR_REVIEW_STEPS])));
        if (open) throw dupDoc();
        // ④-1 부르는 쪽의 다른 결재 문서 행 잠금(F-1131 — §13.4 ④ 자리: 분류 그룹 · 사전 행 · 세대보다 먼저)
        if (o.docLock) await o.docLock(tx);
        // ⑤ 다른 진행 중 신청이 예약한 항목 · 수정 항목 버전
        //    예약 겹침은 바로 던지지 않는다 — ⑥의 형식 · 규칙 막음과 함께 판정한다(TPG6F11-04, 목업 dictionary.html 693 ~ 702줄: 막음이 먼저, 충돌은 그 다음)
        const dup = await this.reservedKeys(tx, keys);
        // 분류가 들어갈 그룹을 먼저 잡는다(그룹 → 분류) — 이 사이에 그룹이 사용 중지되지 않게(T-P3-302)
        await lockClassGroups(tx, input.items);
        const { stale, before } = await this.editState(tx, keys.filter(({ k }) => k.res === 'edit').map(({ it, k }) => {
          const src = byKey.get(it.key);
          const fields = [...Object.keys(src?.after ?? {}), ...(src?.dom ? ['dom'] : [])];
          return { key: it.key, op: it.op, k: k as Extract<ReservationKey, { res: 'edit' }>, fields };
        }));
        for (const [key, was] of o.common?.before ?? []) if (before.has(key)) before.set(key, { ...was, ...before.get(key)! });
        if (o.afterRowLock) await o.afterRowLock(tx);
        if (stale.length && !dup.length) throw fail('CONFLICT_STALE_REVISION', undefined, { field: 'items', detail: { items: stale } });
        // ⑥ 신청 검사(D-036 · T-P2-202b — rules checkItem, 미리 검사와 같은 ctx · 같은 트랜잭션). 예약 겹침 · 버전(409, 계약 그대로) 뒤에 —
        //    막음이면 400 VALIDATION_FORMAT(field items, detail.items = 항목별 문제 — approvalsCreate x-errors 안, 새 코드 없음)
        //    단, 막음이 ‘다른 신청이 같은 이름을 먼저 올림’뿐인 항목은 형식 오류가 아니라 충돌 — 409 CONFLICT_DUPLICATE(BH-dictionary-198)
        // 삭제 보관(V0) 항목은 복원 · 변경이 없다(T-P3-202b · MD-24) — 변경 · 사용 중지 · 삭제 신청을 막는다
        const edits = input.items.flatMap((x) => (x.op !== 'add' && x.itemId && x.kind !== 'class' ? [{ kind: x.kind, id: x.itemId }] : []));
        const lives = await loadLives(tx, edits);
        const archived = new Set(input.items.filter((x) => x.op !== 'add' && lives.get(`${x.kind}:${x.itemId}`) === 'archived').map((x) => x.key));
        // 검수 기준은 한 번만 읽어 검사와 기록(check_ver)이 같은 판이게 한다
        const checkPolicy = await loadCheckPolicy(tx);
        const checked = (await this.itemCheck.checkAll(tx, me, ctx, input.items, undefined, checkPolicy, !!o.common, !!o.batch)).map((r) => (archived.has(r.key) ? { ...r, problems: [...r.problems, ARCHIVED_PROBLEM] } : r));
        const blocked = checked.filter((r) => r.problems.some((p) => p.lvl === 'block'));
        // 형식 · 규칙 막음(‘같은 항목 신청 중’이 아닌 막음)이 하나라도 있으면 400 — 예약 겹침이 함께 있어도(TPG6F11-04)
        //   이때 예약만 겹친 항목(수정 대상 — 신청 검사에는 안 잡힌다)도 같은 400의 항목 목록에 ‘다른 신청이 먼저’ 이유로 싣는다(TPG6F11-R1-02 — 화면이 항목마다 이유를 보인다)
        if (blocked.some((b) => b.problems.some((p) => p.lvl === 'block' && !isOpenClash(p)))) {
          const byBlocked = new Map(blocked.map((b) => [b.key, b]));
          const dupSet = new Set(dup);
          throw itemCheckFail(input.items.flatMap((x) => {
            const b = byBlocked.get(x.key);
            if (b) return [b];
            return dupSet.has(x.key) ? [{ key: x.key, problems: [{ f: 'name', msg: RESERVED_CLASH_MSG, lvl: 'block' as const }] }] : [];
          }));
        }
        // 남은 막음은 모두 ‘다른 신청이 먼저’ — 예약 겹침(같은 이름 · 약어 / 같은 수정 대상) + 같은 이름 신청 중. 항목 순서대로 한 번씩
        const clashSet = new Set([...dup, ...blocked.map((b) => b.key)]);
        const clashKeys = input.items.map((x) => x.key).filter((k) => clashSet.has(k));
        if (clashKeys.length) throw submitClash(clashKeys.map((k) => byKey.get(k)?.name ?? k), clashKeys);
        if (stale.length) throw fail('CONFLICT_STALE_REVISION', undefined, { field: 'items', detail: { items: stale } });
        // 신청 시점 경고(막음 없이 통과한 항목의 경고 — BH-dictionary-197). 문서 항목 after.warnAtSubmit에 남긴다(마이그레이션 없음 — dupReason과 같은 자리)
        const warns = warnsOf(checked);
        // ⑦ 쓰기 — 문서 · 항목 · 예약 · 신청 이력 · 감사 · 알림 outbox(한 트랜잭션)
        //    신청번호 잠금은 여기서(F-381). 이 잠금을 쥔 쪽은 뒤에 쓰기만 남아 앞 단계 잠금(예약 버킷 · 후보 · 분류 그룹 · 사전 행)을 기다리지 않는다 —
        //    같은 버킷 · 같은 행은 ①에서 이미 줄을 섰고, 모델 확정 신청(시스템 → 버전 → 신청번호)도 신청번호 뒤에는 실행자 행 FOR SHARE · 쓰기뿐이라 교착이 없다
        await this.lockText(tx, 'appr:doc-id');
        // ⑦-0 번호 잠금 뒤 실행자 재검사(T-P6-206 · MD-43) — 잠금을 기다리는 동안 역할 · 세션이 회수됐으면 403 · 401(롤백 — 번호 · 감사 없음).
        //      ②와 같은 판정 경로: 실행자 권한 묶음 + 후보 전환(cand.decide) + 업무 영역(model.view). 쓰기는 ② 판정 그대로
        const now = await this.recheckActor(tx, actor, origin, [o.common ? 'dict.common' : 'dict.request']);
        assertCandLinksAllowed(now.ctx, now.me, links);
        if (input.area) await this.assertRequestArea(tx, now.ctx, now.me, input.area);
        const id = await this.nextDocId(tx);
        // 신청 시점 검수 기준 판(BH-approvals-081 · D-073 · F-693, 0022) — 신청 검사(loadCheckEnv)가 쓴 검사 정책 판과 같은 값
        await tx.insert(D).values({ id, type: 'dict', step: 'da', line, systemCode: null, policyVer: policy.ver, checkVer: checkPolicy.ver, req: me.id, cc: input.cc, key: docKey, area: input.area, title: input.title, why: input.why, ...(o.batch ? { batchId: o.batch.id, batchPart: o.batch.part } : {}), ...(o.common ? { commonBatchId: o.common.batchId } : {}) });
        // 항목 · 예약은 1,000개씩(TP3103-06 — 엑셀 일괄 10만 항목도 매개변수 한도 안에서)
        const itemRows = ordered.map((it, i) => {
          const src = byKey.get(it.key)!;
          return {
            docId: id, key: it.key, seq: i + 1, kind: it.kind, op: it.op, itemId: it.id ?? null, itemVer: it.ver ?? null, name: it.name, abbr: it.abbr ?? '',
            // 입력 after의 예약 칸(warnAtSubmit)은 버린다 — 신청 시점 경고는 서버 검사 결과로만(TPG6F11-08)
            after: { ...(publicAfter(src.after ?? null) ?? {}), ...(src.dom ? { dom: src.dom } : {}), ...(src.parts ? { parts: src.parts } : {}), ...(src.dupReason ? { dupReason: src.dupReason } : {}), ...(warns.has(it.key) ? { [AFTER_WARN_KEY]: warns.get(it.key)! } : {}), ...(i === 0 && o.batch?.sub ? { [AFTER_BATCH_SUB_KEY]: o.batch.sub } : {}) },
            before: before.get(it.key) ?? null, dep: it.dep ?? [], why: src.why ?? null,
          };
        });
        for (let c = 0; c < itemRows.length; c += 1000) await tx.insert(I).values(itemRows.slice(c, c + 1000));
        await this.writeReservations(tx, id, keys);
        await tx.insert(H).values({ docId: id, step: 'da', act: 'submit', who: me.id, why: input.why, at: histAt() });
        await this.audit(tx, me, origin, {
          act: '신청', target: `${input.title}(${id})`, why: input.why,
          after: { type: 'dict', basket: input.basket, items: ordered.length, line: line.join(' → '), policyVer: policy.ver },
        }, '신청');
        await convertCands(tx, ctx, me, origin, id, input.why, linked);
        await putOutbox(tx, { bizKey: `appr:${id}:1:notify`, topic: 'appr.notify', payload: { docId: id, act: 'submit', from: null, to: 'da', rev: 1, req: me.id } });
        const d = (await loadDoc(tx, id))!;
        return o.done(tx, ctx, me, d, names);
    };
    try {
      return o.tx ? await run(o.tx) : await this.db.transaction(run);
    } catch (e) {
      if (e instanceof AppError) throw e;
      // 잠금 밖 경합(다른 경로가 같은 키를 예약)의 마지막 방어 — DB 고유 제약 · 버전 트리거
      if (isOpenDocKeyConflict(e)) throw dupDoc();
      const c = reservationConflict(e);
      if (c === 'duplicate') throw fail('CONFLICT_DUPLICATE', { label: '진행 중 신청 항목' }, { field: 'items', detail: { items: [] } });
      if (c === 'stale') throw fail('CONFLICT_STALE_REVISION', undefined, { field: 'items', detail: { items: [] } });
      throw e;
    }
  }

  /** 다른 신청이 이미 예약한 항목 키(이 신청 안의 항목 키) */
  private async reservedKeys(tx: DbTx, keys: ReadonlyArray<{ it: BasketItem; k: ReservationKey }>): Promise<string[]> {
    // 키 목록은 배열 매개변수로(TP3103-06 — 항목이 많아도 매개변수 한도 안에서)
    const ed = keys.flatMap(({ k }) => (k.res === 'edit' ? [k] : []));
    const nw = keys.flatMap(({ k }) => (k.res === 'new' ? [k] : []));
    const conds: SQL[] = [];
    if (ed.length) conds.push(sql`(${R.res} = 'edit' and (${R.kind}, ${R.itemId}) in (select * from unnest(${sql.param(ed.map((k) => k.kind))}::text[], ${sql.param(ed.map((k) => k.itemId))}::text[])))`);
    if (nw.length) {
      conds.push(sql`(${R.res} = 'new' and (${R.kind}, ${R.nameKey}, ${R.abbrKey}) in (select * from unnest(${sql.param(nw.map((k) => k.kind))}::text[], ${sql.param(nw.map((k) => k.nameKey))}::text[], ${sql.param(nw.map((k) => k.abbrKey))}::text[])))`);
    }
    if (!conds.length) return [];
    const rows = await tx.select({ res: R.res, kind: R.kind, itemId: R.itemId, nameKey: R.nameKey, abbrKey: R.abbrKey }).from(R).where(sql.join(conds, sql` or `));
    const taken = new Set(rows.map((r) => (r.res === 'edit' ? `edit:${r.kind}:${r.itemId}` : `new:${r.kind}:${r.nameKey}:${r.abbrKey}`)));
    return keys.filter(({ k }) => taken.has(k.res === 'edit' ? `edit:${k.kind}:${k.itemId}` : `new:${k.kind}:${k.nameKey}:${k.abbrKey}`)).map(({ it }) => it.key);
  }

  /** 수정 항목의 지금 버전 — 다르거나 없으면 stale, 같으면 이전 값(before: 이름 · 약어 · 버전 · 상태 + 신청 값에 든 칸의 지금 값 — G6F37 PN-21) */
  private async editState(tx: DbTx, edits: ReadonlyArray<{ key: string; op: string; k: Extract<ReservationKey, { res: 'edit' }>; fields: readonly string[] }>) {
    const stale: string[] = [];
    const before = new Map<string, Record<string, unknown>>();
    for (const kind of [...new Set(edits.map((e) => e.k.kind))]) {
      const group = edits.filter((e) => e.k.kind === kind);
      if (kind === 'class') {
        const cur = await lockClassRows(tx, group.map((g) => g.k.itemId), 'share');
        for (const g of group) {
          const r = cur.get(g.k.itemId);
          if (!r || r.ver !== g.k.expectedVer) stale.push(g.key);
          else before.set(g.key, classBefore(r, g.op as DictItemOp, g.fields));
        }
        continue;
      }
      const { rows } = await tx.execute<{ id: string; ver: number; name: string; abbr: string; status: string; j: Record<string, unknown>; dom_name: string | null }>(
        sql`select t.id, t.ver, t.name, t.abbr, t.status, to_jsonb(t) as j, (select dd.name from dict.domains dd where dd.id = to_jsonb(t)->>'domain_id') as dom_name
            from ${sql.raw(`dict.${KIND_TABLE[kind].table}`)} t where t.id = any(${sql.param(group.map((g) => g.k.itemId))}::text[]) for share of t`);
      const cur = new Map(rows.map((r) => [r.id, r]));
      for (const g of group) {
        const r = cur.get(g.k.itemId);
        if (!r || Number(r.ver) !== g.k.expectedVer) stale.push(g.key);
        else before.set(g.key, { name: r.name, abbr: r.abbr, ver: Number(r.ver), status: r.status, ...beforeFields(kind, g.op, g.fields, r.j ?? {}, r.dom_name) });
      }
    }
    return { stale, before };
  }

  /** 신청번호 REQ-<연도>-<4자리 이상> — 'appr:doc-id' 권고 잠금 안에서(목업 nextDocId) */
  private async nextDocId(tx: DbTx): Promise<string> {
    return nextApprDocId(tx);
  }

  /* ---------- 결재함 집계(MD-37 — T-P3-702) ---------- */

  /** DA · 기관 담당자 · Admin — 지금 DB의 계정으로 다시 본다. 볼 수 있는 문서만 센다(appr-stats.sql.ts) */
  async getStats(actor: Actor, raw: Record<string, unknown>): Promise<ApprStats> {
    const q = parseStatsQuery(raw);
    const { ctx, users } = await loadRulesCtx(this.db);
    const me = users.get(actor.id);
    if (!me || !STATS_PERMS.some((p) => canUser(baseCtx(), me, p))) throw fail('FORBIDDEN_STALE_PERMISSION');
    const names = new Map([...users.values()].map((u) => [u.id, u.name]));
    // 결재 기한 = 지금 최신 정책 판의 운영 목표 하나를 진행 중 문서 모두에(D-144 ⑥ · 목업 app.js 2708줄)
    const { slaDays } = await loadPolicy(this.db);
    return apprStats(await loadStatDocs(this.db, ctx, me, names), { ...q, now: new Date(), slaDays });
  }

  /* ---------- 목록 · 상세(R-07) ---------- */

  async list(actor: Actor, raw: Record<string, unknown>): Promise<{ items: ApprovalSummaryDto[]; nextCursor: string | null; handledAny: boolean }> {
    const q = parseListQuery(raw);
    const { ctx, users } = await loadRulesCtx(this.db);
    const me = users.get(actor.id);
    // 서비스 재검사 — 지금 DB의 계정으로(중지 · 기한 지남이면 docVisibility = none → 빈 목록이 아니라 가드와 같은 403)
    if (!me || !(['dict.view', 'model.view'] as const).some((p) => canUser(baseCtx(), me, p))) throw fail('FORBIDDEN_STALE_PERMISSION');
    const names = new Map([...users.values()].map((u) => [u.id, u.name]));
    const where = this.listWhere(ctx, me, q);
    // 빈 대기함 문구 갈래(BH-approvals-027) — 쪽 · 필터 · box와 상관없이 같은 값(EXISTS 한 번)
    const handledAny = await handledAnyOf(this.db, me.id);
    if (q.box !== 'queue') {
      const rows = (await this.db.select(DOC_COLS).from(D).where(and(...where, ...(q.cursor ? [afterCursor(q.cursor)] : []))).orderBy(...LIST_ORDER).limit(q.limit + 1)) as DocRow[];
      const page = rows.slice(0, q.limit);
      const [hist, counts, refs, common] = await Promise.all([loadHist(this.db, page.map((r) => r.id)), docCounts(this.db, page.map((r) => r.id)), loadBatchRefs(this.db, me, page), loadCommonRefs(this.db, page)]);
      const last = page[page.length - 1];
      return { items: page.map((d) => this.summary(ctx, me, d, hist.get(d.id) ?? [], names, counts.get(d.id) ?? 0, refs.get(d.id), common.get(d.id))), nextCursor: rows.length > q.limit && last ? encodeCursor(last.createdUs, last.id) : null, handledAny };
    }
    // 대기함 = 지금 단계를 내가 처리할 수 있는 문서(canUserAct — 위임 · 자기 승인 정책 포함, R-06). SQL로 열람 · 결재 중을 거른 뒤 판정 → 쪽 나눔
    //   F-357: 후보 문서 · 이력을 전부 읽지 않는다 — 목록 순서(LIST_ORDER) 그대로 커서 뒤부터 조각(QUEUE_CHUNK)씩 읽어 판정하고, 쪽 + 1건이 차면 멈춘다.
    //   커서는 SQL 키셋(afterCursor — all · mine · cc와 같은 조건)이라 예전 ‘전부 읽고 커서 자리 찾기’와 같은 쪽 · 같은 다음 커서다
    const mine: DocRow[] = [];
    const hist = new Map<string, HistRow[]>();
    let after = q.cursor ?? null;
    const chunk = Math.max(QUEUE_CHUNK, q.limit + 1);
    for (;;) {
      const rows = (await this.db.select(DOC_COLS).from(D).where(and(...where, ...(after ? [afterCursor(after)] : []))).orderBy(...LIST_ORDER).limit(chunk)) as DocRow[];
      const h = await loadHist(this.db, rows.map((r) => r.id));
      for (const d of rows) {
        if (!canUserAct(ctx, me, toApprovalDoc(d, h.get(d.id) ?? []), d.step)) continue;
        mine.push(d);
        hist.set(d.id, h.get(d.id) ?? []);
        if (mine.length > q.limit) break;
      }
      const last = rows[rows.length - 1];
      if (mine.length > q.limit || rows.length < chunk || !last) break;
      after = { at: last.createdUs, id: last.id };
    }
    const page = mine.slice(0, q.limit);
    const last = page[page.length - 1];
    const [counts, refs, common] = await Promise.all([docCounts(this.db, page.map((r) => r.id)), loadBatchRefs(this.db, me, page), loadCommonRefs(this.db, page)]);
    return { items: page.map((d) => this.summary(ctx, me, d, hist.get(d.id) ?? [], names, counts.get(d.id) ?? 0, refs.get(d.id), common.get(d.id))), nextCursor: mine.length > q.limit && last ? encodeCursor(last.createdUs, last.id) : null, handledAny };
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

  /* ---------- 의견(approvalsComment — D-072) ---------- */

  /**
   * 의견 남기기 — 이력 한 행(act comment · step = 그때 문서 단계)만 붙인다. 단계 · 상태 · rev를 바꾸지 않는다(If-Match 없음 — 진행 중인 다른 사람의 승인 · 반려를 깨지 않는다).
   * 판정 순서(조각): 404(없음 · 볼 수 없음 — 지금 DB의 실행자로 canUserSeeDoc) → 401 · 403(재검사) → 409(끝난 문서 · 모델 문서) → 400(의견 글).
   * 문서 행을 잠근 뒤 판정한다 — 끝나는 전이(회수 · 반려 · 마지막 승인)와 겹쳐도 끝난 문서에 의견이 붙지 않는다. 감사는 같은 트랜잭션(결재 감사와 같은 방식).
   * 쓴 사람이 신청자가 아니면 알림 outbox 한 건(업무 키 = 이력 행 id — 의견마다 하나).
   */
  async comment(actor: Actor, rawId: string, raw: unknown, origin: WriteOrigin): Promise<ApprovalHistoryDto> {
    const id = docIdOrNull(rawId);
    if (!id) throw notFound();
    return this.db.transaction(async (tx) => {
      const d = await loadDoc(tx, id, true);
      if (!d) throw notFound();
      const { ctx, me: fresh, names, denied } = await this.freshActor(tx, actor, origin, VIEW_PERMS);
      const hist = (await loadHist(tx, [d.id])).get(d.id) ?? [];
      if (!fresh || !canUserSeeDoc(ctx, fresh, toApprovalDoc(d, hist))) throw notFound();
      if (denied) throw denied;
      const me = fresh;
      if (d.type !== 'dict' || DONE.has(d.step)) throw fail('CONFLICT_STATE', { action: '의견 남기기' }, { detail: { reason: d.type !== 'dict' ? 'NOT_ALLOWED' : 'FINISHED', step: d.step } });
      const text = parseCommentBody(raw);
      const [row] = await tx.insert(H).values({ docId: d.id, step: d.step, act: 'comment', who: me.id, why: text, at: histAt() }).returning({ id: H.id, at: H.at });
      await this.audit(tx, me, origin, { act: apprActLabel(d.step, 'comment'), target: `${d.title}(${d.id})`, why: text, after: { step: d.step, rev: Number(d.rev) } }, '의견 기록');
      if (me.id !== d.req) {
        await putOutbox(tx, {
          bizKey: `appr:${d.id}:comment:${row!.id}`, topic: 'appr.notify',
          // 알림 글 = ‘{신청번호}에 의견이 달렸습니다’ · ‘{이름} · {의견 앞 60자}’(목업 774줄 — 문구 조립은 받는 쪽)
          payload: { docId: d.id, act: 'comment', from: d.step, to: d.step, rev: Number(d.rev), req: d.req, by: me.id, byName: me.name, text: text.slice(0, 60), recipients: [d.req] },
        });
      }
      return this.histDto({ docId: d.id, at: row!.at, step: d.step, act: 'comment', who: me.id, forId: null, self: false, why: text, items: [] }, names);
    });
  }

  /* ---------- 반려 표시 재검사(approvalsRecheck — F-828) ---------- */

  /**
   * 제외 항목(화면의 반려 · 반려 표시)을 뺀 나머지 항목을 지금 사전 기준으로 다시 검사 — 상세 조회 재검사(dictRecheck)와 같은 포트 · 같은 입력(원본 = 사전 지금 값 + 변경 칸 = 신청 after).
   * 판정 순서: 400 본문 모양 → 401 · 403(지금 DB 계정 — dict.view) → 404(없음 · 볼 수 없음) → 409(모델 · 끝난 문서) → 400(문서에 없는 키, field exclude). 읽기만(이력 · 감사 없음).
   */
  async recheck(actor: Actor, rawId: string, raw: unknown): Promise<ApprovalRecheckDto> {
    const exclude = parseRecheckBody(raw);
    const id = docIdOrNull(rawId);
    const { ctx, users } = await loadRulesCtx(this.db);
    const me = users.get(actor.id);
    if (!me || !canUser(baseCtx(), me, 'dict.view')) throw fail('FORBIDDEN_STALE_PERMISSION');
    const d = id ? await loadDoc(this.db, id) : undefined;
    if (!d) throw notFound();
    const hist = (await loadHist(this.db, [d.id])).get(d.id) ?? [];
    if (!canUserSeeDoc(ctx, me, toApprovalDoc(d, hist))) throw notFound();
    if (d.type !== 'dict' || DONE.has(d.step)) throw new AppError(ERRORS.CONFLICT_STATE.status, 'CONFLICT_STATE', RECHECK_STATE_MSG, undefined, { reason: d.type !== 'dict' ? 'NOT_ALLOWED' : 'FINISHED', step: d.step });
    const items = await loadItems(this.db, d.id);
    const k = apprRecheckKeys(items, exclude);
    if (!k.ok) throw new AppError(ERRORS.VALIDATION_FORMAT.status, 'VALIDATION_FORMAT', RECHECK_UNKNOWN_MSG, 'exclude', { unknown: k.unknown });
    return (await this.dictRecheck(this.db, ctx, me, d, items, k.keys)) ?? { rulesVer: (await loadCheckPolicy(this.db)).ver, items: [] };
  }

  /* ---------- 처리 [실행 취소](approvalsUndo — BH-approvals-131 · 132 · F-690 · D-097) ---------- */

  /**
   * 내가 방금 한 승인 · 반려를 결정 전 단계로 — ‘앞으로 가는 변경’(rev + 1 · 이력 undo 한 줄 · 지운 행 없음). 판정 = @neodb/rules apprUndo(5분 · done 거부).
   * 쓰기 순서는 전이(act)와 같다: 업무 잠금(§13.4 한 순서 — 클래스 주석) → 실행자 재검사(결재 권한 묶음) → 열람 판정(못 보면 404) → 판정 → 쓰기.
   * 효과: 승인 = 알림(자기 승인으로 붙인 최종 단계 떼기 — line), 사전 반려 = 예약 다시 잡기(충돌 · 버전 바뀜이면 UNDO_CHANGED · 롤백),
   * 모델 반려 = 버전 edit → review(그사이 편집 · 다시 신청이면 UNDO_CHANGED · 롤백). 같은 바구니 · 영역 문서가 그사이 열렸으면(documents_key_open_uq) UNDO_CHANGED.
   */
  async undo(actor: Actor, rawId: string, ifMatch: string | undefined, origin: WriteOrigin): Promise<ApprovalDetailDto> {
    const id = docIdOrNull(rawId);
    if (ifMatch === undefined || !ifMatch.trim()) throw required('If-Match');
    const rev = undoRevOf(ifMatch!);
    if (!id) throw notFound();
    try {
      return await this.db.transaction(async (tx) => {
        // ① 업무 잠금 — 재신청(create · 모델 확정 신청)과 같은 순서(TP3005-01 · 설계 §13.4): 사전 = 예약 키 · 바구니 권고 잠금(정렬) / 모델 = 버전 행(되돌릴 결정과 관계없이 — 전이 act와 같은 쪽, TP3005-R1-01) → 그다음 문서 행.
        //    문서 행을 먼저 잡고 예약 · 버전을 기다리면 같은 바구니 · 영역의 재신청(예약 · 버전 → 문서 고유 색인)과 교착해 409 대신 500이 난다.
        const pre = await loadDoc(tx, id);
        if (!pre) throw notFound();
        const held = await this.undoLocks(tx, pre);
        const d = await loadDoc(tx, id, true);
        if (!d) throw notFound();
        const { ctx, me: fresh, names, denied } = await this.freshActor(tx, actor, origin, ACT_PERMS.approve);
        const [hist, items] = await Promise.all([loadHist(tx, [d.id]).then((m) => m.get(d.id) ?? []), loadItems(tx, d.id)]);
        const flow = this.flowDoc(d, hist, items);
        if (!fresh || !canUserSeeDoc(ctx, fresh, flow)) throw notFound();
        if (denied) throw denied;
        this.assertNotApplying((await loadCommonRefs(tx, [d])).get(d.id), '실행 취소');
        const me = fresh;
        const last = undoTargetOf(hist);
        const later = last && last.whoId === me.id ? await laterDecisionOf(tx, me.id, d.id, last.id) : false;
        const decided = hist.some((h) => h.who === me.id && (APPR_UNDO_ACTS as readonly string[]).includes(h.act));
        const r = apprUndo(ctx, flow, last, { rev }, me, { now: await dbNow(tx), laterDecision: later, decided });
        if (!r.ok) throw undoError(r.reason);
        // 잠그기 전에 읽은 문서와 지금이 달라 필요한 업무 잠금을 잡지 않았으면(잠금 사이 결정이 바뀜) 그사이 바뀜 — 순서를 거스르는 늦은 잠금은 하지 않는다
        if (r.effects.includes('model.version_review') && !held.version) throw undoError('UNDO_CHANGED');
        // ① 문서 — 결정 단계로 · rev + 1 · 끝남 시각 지움(반려 되돌림)
        const upd = await tx.update(D).set({ step: r.to, line: r.line, rev: sql`${D.rev} + 1`, updatedAt: sql`now()`, doneAt: null })
          .where(and(eq(D.id, d.id), eq(D.rev, Number(d.rev)))).returning({ rev: D.rev });
        if (!upd.length) throw undoError('UNDO_CHANGED');
        // ② 효과
        if (r.effects.includes('reservations.restore')) await this.restoreReservations(tx, ctx, me, d.id, items);
        // 반려 표시와 함께 한 승인 되돌림(TP3004-02): 같은 처리에서 반려한 항목을 대기로(사유 · 사람 · 때 비움) + 그 항목 예약만 다시
        const back = r.restoredItems ?? [];
        if (r.effects.includes('items.restore') && back.length) {
          await tx.update(I).set({ status: 'pending', rejectWhy: null, rejectedBy: null, rejectedAt: null }).where(and(eq(I.docId, d.id), inArray(I.key, back)));
        }
        if (r.effects.includes('reservations.restore_items') && back.length) await this.restoreReservations(tx, ctx, me, d.id, items, back);
        if (r.effects.includes('model.version_review') && !(await this.model.backToReview(tx, this.modelDoc(d)))) throw undoError('UNDO_CHANGED');
        // 사전 문서가 다시 진행 중 — 그 이름을 참조하는 영역 판정 투영을 stale로(반려 때와 같은 함수, F-704)
        if (d.type === 'dict' && (r.undone === 'reject' || back.length)) await markDictDocHeadsStale(tx, items);
        // ③ 이력 · 감사 · 알림 — 이력 시각 = 문서 잠금을 얻은 뒤 지금(histAt, TP4202-R02): 단계 재진입 시각이라 잠금 대기 중 확정된 위임 종료보다 뒤여야 한다
        await tx.insert(H).values({ docId: d.id, step: r.hist.step, act: r.hist.code, who: me.id, why: r.hist.why, items: r.hist.items ?? [], at: histAt() });
        await this.audit(tx, me, origin, {
          act: UNDO_AUDIT_ACT, target: `${d.title}(${d.id})`, why: r.hist.why,
          before: { step: d.step, rev: Number(d.rev), line: d.line.join(' → ') },
          after: { step: r.to, rev: r.rev, line: r.line.join(' → '), undone: r.undone, ...(r.effects.includes('line.detach_final') ? { detachFinal: true } : {}), ...(back.length ? { items: back.join(', ') } : {}) },
        }, '실행 취소');
        if (r.effects.includes('notify')) {
          await putOutbox(tx, { bizKey: `appr:${d.id}:${r.rev}:notify`, topic: 'appr.notify', payload: { docId: d.id, act: APPR_UNDO_HIST_ACT, undone: r.undone, from: r.from, to: r.to, rev: r.rev, req: d.req } });
        }
        const nd = (await loadDoc(tx, d.id))!;
        return this.detail(tx, ctx, me, nd, names);
      });
    } catch (e) {
      if (e instanceof AppError) throw e;
      // 잠금 밖 경합의 마지막 방어 — 같은 바구니 · 영역의 다른 진행 중 문서 · 예약 고유 제약 · 수정 항목 버전 트리거
      // 교착(40P01)도 — 잠금 순서(§13.4) 밖 경합의 안전망(TP3005-R1-01). 전부 롤백
      if (isOpenDocKeyConflict(e) || reservationConflict(e) || isDeadlock(e)) throw undoError('UNDO_CHANGED');
      throw e;
    }
  }

  /**
   * 실행 취소의 업무 잠금(TP3005-01) — 문서 행보다 먼저, 재신청과 같은 순서로 잡는다.
   * 사전 문서: 그 문서 모든 항목의 예약 키 + 바구니(doc:{key}) 권고 잠금(lockReservations — create와 같은 버킷 · 같은 순서, 교착 없음).
   *   어떤 결정을 되돌릴지와 관계없이 같은 집합(반려 = 대기 항목 예약 복원, 반려 표시 + 승인 = 그 항목 예약 복원 — 모두 이 문서 항목의 부분집합).
   * 모델 문서: 버전 행 FOR UPDATE(되돌릴 결정과 관계없이 — 전이 act · 모델 확정 신청 commitSubmit과 같은 버전 → 문서 순서, TP3005-R1-01).
   */
  private async undoLocks(tx: DbTx, d: DocRow): Promise<{ version: boolean }> {
    if (d.type === 'dict') {
      const items = await loadItems(tx, d.id);
      await this.lockReservations(tx, items.map((x) => itemReservation(this.basketItem(x))), d.key, classNameLocks(items));
      return { version: false };
    }
    return { version: await this.lockModelVersion(tx, d) };
  }

  /** 모델 문서의 (영역, 버전) 행 FOR UPDATE — 문서 행보다 먼저(§13.4 ③). 모델 문서가 아니거나 버전이 없으면 잡지 않는다(false) */
  private async lockModelVersion(tx: DbTx, d: DocRow): Promise<boolean> {
    if (d.type !== 'model' || !d.area || d.modelVer === null) return false;
    await tx.execute(sql`select 1 from model.model_versions where area_id = ${d.area}::uuid and ver = ${d.modelVer} for update`);
    return true;
  }

  private basketItem(x: ItemRow): BasketItem {
    return { key: x.key, kind: x.kind, op: x.op, name: x.name, abbr: x.abbr, ...(x.itemId ? { id: x.itemId } : {}), ...(x.itemVer ? { ver: x.itemVer } : {}) };
  }

  /**
   * 반려로 풀린 예약을 다시 잡는다(반려되지 않은 항목만 — 항목별 반려된 항목은 그때 풀린 그대로). 다른 신청이 잡았으면 UNDO_CHANGED.
   * 권고 잠금은 undoLocks가 문서 행보다 먼저 잡았다(같은 트랜잭션 — 다시 부르면 바로 통과).
   */
  private async restoreReservations(tx: DbTx, ctx: RulesCtx, me: Actor, docId: string, items: readonly ItemRow[], only?: readonly string[]) {
    const back = items.filter((x) => (only ? only.includes(x.key) : x.status === 'pending'));
    const keys = back.map((x) => {
      const it = this.basketItem(x);
      return { it, k: itemReservation(it) };
    });
    if (!keys.length) return;
    if ((await this.reservedKeys(tx, keys)).length) throw undoError('UNDO_CHANGED');
    // 분류는 예약만으로 모자라다(T-P3-302 수정 1 · 02) — 풀려 있던 동안 그룹이 사용 중지되거나 다른 신청이 그 이름을 쓸 수 있다(이름 변경은 예약 키가 다르다).
    //   그룹 행을 잡고(사용 중지와 차례로) 신청 때와 같은 검사를 다시 한다
    const classes = new Set(back.filter((x) => x.kind === 'class').map((x) => x.key));
    if (classes.size) {
      const live = items.filter((x) => x.status === 'pending' || only?.includes(x.key));
      await lockClassGroups(tx, live);
      const blocked = await this.itemCheck.check(tx, me, ctx, live.map(recheckInputOf), docId, await loadCheckPolicy(tx));
      if (blocked.some((b) => classes.has(b.key))) throw undoError('UNDO_CHANGED');
    }
    await this.writeReservations(tx, docId, keys);
  }

  /** 예약 쓰기(신청 · 실행 취소) — 1,000개씩(TP3103-06 · TP3112-03 — 항목이 많아도 매개변수 한도 안에서) */
  private async writeReservations(tx: DbTx, docId: string, keys: ReadonlyArray<{ it: BasketItem; k: ReservationKey }>) {
    const rows = keys.map(({ it, k }) => reservationRow(docId, it.key, k));
    for (let c = 0; c < rows.length; c += 1000) await insertReservations(tx, rows.slice(c, c + 1000));
  }

  /* ---------- 전이(승인 · 반려 · 항목별 반려 · 회수) ---------- */

  async act(actor: Actor, rawId: string, act: ActKind, ifMatch: string | undefined, raw: unknown, origin: WriteOrigin): Promise<ApprovalDetailDto> {
    const id = docIdOrNull(rawId);
    const rev = parseIfMatch(ifMatch);
    const body = parseActBody(act, raw);
    if (!id) throw notFound();
    const out = await this.db.transaction(async (tx): Promise<{ ok: ApprovalDetailDto } | { recheck: ApplyProblem[]; rulesVerAtSubmit?: number; rulesVer?: number }> => {
      // ⓪ 사용자 잠금(공유) — 29-rbac-r2:88 ‘위임 종료 · 원 담당자 자격 변경과 결재가 같은 잠금 규칙’(TP4202-02).
      //    위임 등록 · 끝내기(me.service) · 역할 · 담당 · 중지(users.service) · 역할 변경 반영(admin-requests) · 사업 종료(org)는 모두 같은 키를 배타로 먼저 잡는다.
      //    결재는 공유로 맨 앞에서(문서 · 버전 잠금보다 먼저 — 사업 종료가 배타 잠금 뒤 문서를 잡으므로 순서가 같아야 교착이 없다) 잡고,
      //    판정 입력(위임 · 원 담당자 자격)은 ② 잠금 뒤에 읽는다 → 먼저 커밋된 위임 끝 · 자격 변경이 보이고, 결재가 커밋되기 전에는 그것들이 기다린다
      await tx.execute(sql`select pg_advisory_xact_lock_shared(${IAM_USERS_LOCK_KEY}::bigint)`);
      // ① 업무 잠금 — §13.4 한 순서(클래스 주석): 모델 문서는 버전 행 → 문서 행(TP3005-R1-01 — 실행 취소 · 모델 확정 신청과 같은 쪽).
      //    문서 행을 먼저 잡고 모델 효과 포트에서 버전을 기다리면, 버전을 쥔 채 문서를 기다리는 실행 취소와 교착한다
      const pre = await loadDoc(tx, id);
      if (!pre) throw notFound();
      await this.lockModelVersion(tx, pre);
      const d = await loadDoc(tx, id, true);
      if (!d) throw notFound();
      // ② 실행자 재검사(잠금 뒤 — 대기 중 권한 회수 · 세션 회수가 보인다). 거부는 ③ 열람 판정 뒤에 던진다
      const { ctx, me: fresh, names, denied } = await this.freshActor(tx, actor, origin, ACT_PERMS[act]);
      const [hist, items] = await Promise.all([loadHist(tx, [d.id]).then((m) => m.get(d.id) ?? []), loadItems(tx, d.id)]);
      const flow = this.flowDoc(d, hist, items);
      // ③ 볼 수 없으면(지금 DB의 실행자 기준) 재검사 결과와 관계없이 없는 문서와 같은 404 — 403 · 401은 볼 수 있는 문서에서만(§13.2 · R-07, TP2202-02).
      //    예외: 나에게 위임했던 원 담당자가 볼 수 있는 문서면 대리 처리 요청이다 — 위임이 끝나 열람 자격도 사라졌어도 존재 숨김이 아니라 403 + 대리 거절 사유(BH-approvals-111 · TP4202-03)
      if (!fresh) throw notFound();
      if (!canUserSeeDoc(ctx, fresh, flow)) throw (!denied && (await this.proxyDenyError(tx, ctx, fresh, flow, d.step as Step, stepEnteredSql(d, hist)))) || notFound();
      if (denied) throw denied;
      const me = fresh;
      this.assertNotApplying((await loadCommonRefs(tx, [d])).get(d.id), ACT_NAME[act]);
      // ④ 판정 — 위임 · 자기 승인 · 최종 독립성은 지금 정책 · 지금 사용자로 다시
      const r = apprTransition(ctx, flow, { act, rev, ...(body.step ? { step: body.step } : {}), ...(body.why !== undefined ? { why: body.why } : {}), ...(body.items ? { items: body.items } : {}) }, me);
      if (!r.ok) {
        // 자기 승인 사유 = 상세 approveBlock과 같은 함수 · 같은 입력(지금 정책 · 지금 사용자 · 이 문서). 승인은 방금 거부됐으므로 canApprove = false(TPG6F16-03)
        const block = act === 'approve' ? this.approveBlockOf(ctx, me, flow, false) : undefined;
        // 차례가 아님(NOT_ACTOR)이고 자기 승인 사유가 아니면 — 대리 처리였는지 보고 대리 거절 사유로(위임 끝 · 원 담당자 자격 변경 · 재위임, BH-approvals-111)
        if (r.reason === 'NOT_ACTOR' && !block) {
          const px = await this.proxyDenyError(tx, ctx, me, flow, d.step as Step, stepEnteredSql(d, hist));
          if (px) throw px;
        }
        throw denyError(r.reason, { act, ...(block ? { block } : {}), step: d.step, rev: Number(d.rev) });
      }
      // ④-1 처리 id 한 번(TP3004-R2-01) — 이 문서에서 이미 결정(승인 · 반려) 행이 쓴 opId면 409 OP_ID_USED(쓰기 없음). DB 0026 doc_history_op_uq가 한 번 더 막는다(아래 catch)
      if (body.opId && hist.some((h) => (h.act === 'approve' || h.act === 'reject') && h.opId === body.opId)) throw opIdUsedError();
      /** 재검사 실패 — 반영 · 전이 없이 이력(recheck_fail) · 감사만 남긴다(단계 · rev 그대로, 목업 ‘재검사 실패. 승인 취소’) */
      const recheckFail = async (problems: ApplyProblem[], rulesVer: number | undefined) => {
        const vers = await this.rulesVers(tx, d, rulesVer);
        const head = vers ? `${versText(vers)} — ` : '';
        const detail = `${head}${problems.map((p) => `${p.key}: ${p.message}`).join(' · ') || '재검사 실패'}`.slice(0, 1000);
        // 모델 문서 이력은 화면 알림과 같은 요약(F-841 — 목업 approvals.html 895줄). 무엇이 막았는지는 감사에 그대로 남긴다
        const why = d.type === 'model' && problems.length ? `${head}${modelRecheckWhy(problems)}` : detail;
        await tx.insert(H).values({ docId: d.id, step: d.step, act: 'recheck_fail', who: me.id, forId: r.forId, self: r.self, why, at: histAt() });
        // 재검사한 단계(TP4APL-02 — 감사 목록 모델 확정 칩 · 행위 단계 판정). 단계 · rev는 그대로라 before = after(TP4APL-R01 — 바뀐 칸 없음)
        await this.audit(tx, me, origin, { act: '재검사 실패', target: `${d.title}(${d.id})`, why: detail, forId: r.forId, ...recheckFailAudit(d) }, '재검사 기록');
        return { recheck: problems, ...(vers ? { rulesVerAtSubmit: vers.submit, rulesVer: vers.now } : {}) };
      };
      const applyInput = () => ({
        doc: { id: d.id, type: d.type, rev: Number(d.rev), req: d.req, policyVer: d.policyVer, ...(d.batchId ? { excel: true } : {}) },
        items: items.map((x) => ({ key: x.key, seq: x.seq, kind: x.kind, op: x.op, itemId: x.itemId, itemVer: x.itemVer, name: x.name, abbr: x.abbr, dep: [...x.dep], after: publicAfter(x.after), status: x.status, why: x.why })),
        actor: me, ctx, forId: r.forId, ip: origin.ip, now: new Date(),
      });
      // ④-2 마지막이 아닌 승인(DA · 업무 검토)도 지금 기준으로 재검사(BH-approvals-114 · 115 — 목업 approvals.html 485줄 ‘승인할 때마다(DA·최종) 현재 사전 기준으로 다시’)
      // judged = 재검사에 실제로 쓴 검수 기준 판 — 기록할 때 다시 읽지 않는다(그사이 새 판이 저장될 수 있다 · T-P3-302 수정 2)
      let judged: number | undefined;
      // 공통표준 신청(T-P3-602a) — 수만 건이라 한 번에 재검사하고, 마지막 승인은 이력만 남긴 뒤 worker가 반영한다
      if (act === 'approve' && d.commonBatchId) {
        const last = r.effects.includes('dict.apply');
        const chk = last ? { problems: [], rulesVer: undefined } : await this.commonRecheck(tx, ctx, me, d, items);
        if (chk.problems.length) return recheckFail(chk.problems, chk.rulesVer);
        if (last) await this.queueCommonApply(tx, d, r, me, origin, body.opId);
        else await this.write(tx, d, r, me, origin, items, ctx, body.opId, chk.rulesVer);
        return { ok: await this.detail(tx, ctx, me, (await loadDoc(tx, d.id))!, names) };
      }
      if (act === 'approve' && d.type === 'dict' && !r.effects.includes('dict.apply')) {
        const chk = await this.apply.recheck(tx, applyInput());
        if (chk.problems.length) return recheckFail(chk.problems, chk.rulesVer);
        judged = chk.rulesVer;
      }
      if (act === 'approve' && d.type === 'model' && !r.effects.includes('model.confirm')) {
        const chk = await this.model.recheckBeforeConfirm(tx, this.modelDoc(d));
        if (!chk.ok) return recheckFail(chk.problems, chk.rulesVer);
        judged = chk.rulesVer;
      }
      // ⑤ 마지막 승인 — 반영 포트(같은 트랜잭션). 재검사 실패면 반영 없이 이력만(단계 · rev 그대로)
      if (r.effects.includes('dict.apply')) {
        const res = await this.apply.applyFinal(tx, applyInput());
        if (!res.ok) return recheckFail(res.problems, res.rulesVer);
        judged = res.rulesVer;
      }
      // ⑤-2 모델 문서 부수 효과 — 포트(같은 트랜잭션 · 문서 잠금 뒤, 던지면 전부 롤백). 마지막 승인은 재검사 자리를 먼저(실패면 사전과 같은 recheck_fail)
      if (r.effects.includes('model.confirm')) {
        const mdoc = this.modelDoc(d);
        const chk = await this.model.recheckBeforeConfirm(tx, mdoc);
        if (!chk.ok) return recheckFail(chk.problems, chk.rulesVer);
        judged = chk.rulesVer;
        await this.model.confirm(tx, mdoc, me.id);
      } else if (r.effects.includes('model.version_edit')) {
        await this.model.backToEdit(tx, this.modelDoc(d), act === 'withdraw' ? 'withdraw' : 'reject');
      }
      await this.write(tx, d, r, me, origin, items, ctx, body.opId, judged);
      const nd = (await loadDoc(tx, d.id))!;
      return { ok: await this.detail(tx, ctx, me, nd, names) };
    }).catch((e: unknown) => {
      // 같은 opId 결정이 동시에 둘 — 검사(④-1)를 함께 지난 진 쪽은 0026 doc_history_op_uq 23505 → 같은 409 OP_ID_USED(TP3004-R2-01)
      if (isOpIdUsedConflict(e)) throw opIdUsedError();
      // 안전망(TP3005-R1-01): 잠금 순서 밖 경합으로 교착이 나도 500이 아니라 409 — 전부 롤백됐으니 다시 읽고 하면 된다
      if (isDeadlock(e)) throw fail('CONFLICT_STALE_REVISION');
      throw e;
    });
    if ('recheck' in out) throw fail('CONFLICT_STATE', { action: '승인' }, { detail: out });
    return out.ok;
  }

  /** 공통표준 반영 중(worker 대기 · 실행)이면 이 문서를 처리하지 않는다 */
  private assertNotApplying(common: ApprovalCommonDto | undefined, action: string): void {
    if (isApplying(common)) throw fail('CONFLICT_STATE', { action },{ detail: { reason: 'applying' } });
  }

  /** 공통표준 신청의 중간 승인 재검사 — 수정 대상의 버전(한 번에)과 신청 검사. 반영 때 worker가 다시 본다 */
  private async commonRecheck(tx: DbTx, ctx: RulesCtx, me: Actor, d: DocRow, items: readonly ItemRow[]): Promise<{ problems: ApplyProblem[]; rulesVer: number }> {
    const live = items.filter((x) => x.status === 'pending');
    const edits = live.flatMap((x) => (x.itemId ? [{ key: x.key, op: x.op, fields: [], k: { res: 'edit' as const, kind: x.kind, itemId: x.itemId, expectedVer: x.itemVer! } }] : []));
    const { stale } = await this.editState(tx, edits);
    const pol = await loadCheckPolicy(tx);
    const blocked = await this.itemCheck.check(tx, me, ctx, live.map(recheckInputOf), d.id, pol, true);
    return {
      rulesVer: pol.ver,
      problems: [
        ...stale.map((key) => ({ key, message: '다른 변경이 먼저 반영되었습니다' })),
        ...blocked.map((b) => ({ key: b.key, message: b.problems.filter((p) => p.lvl === 'block').map((p) => p.msg).join(', ') })),
      ],
    };
  }

  /** 공통표준 신청의 마지막 승인 — 이력 · 감사 · 반영 대기. 단계는 그대로 두고 worker(intake.common_apply)가 반영을 끝내며 done으로 옮긴다 */
  private async queueCommonApply(tx: DbTx, d: DocRow, r: Extract<ApprTransitionResult, { ok: true }>, me: Actor, origin: WriteOrigin, opId?: string): Promise<void> {
    const upd = await tx.update(D).set({ rev: sql`${D.rev} + 1`, updatedAt: sql`now()` }).where(and(eq(D.id, d.id), eq(D.rev, Number(d.rev)))).returning({ rev: D.rev });
    const B = schema.commonBatches;
    const [b] = await tx.update(B).set({ applyState: 'queued', applyRun: sql`${B.applyRun} + 1`, applyDone: 0, applyError: null, updatedAt: sql`now()` })
      .where(and(eq(B.id, d.commonBatchId!), inArray(B.applyState, ['none', 'failed']))).returning({ run: B.applyRun });
    if (!upd.length || !b) throw fail('CONFLICT_STALE_REVISION', undefined, { detail: { rev: Number(d.rev) } });
    const why = r.hist.why ?? '';
    await tx.insert(H).values({ docId: d.id, step: r.from, act: 'approve', who: me.id, forId: r.forId, self: r.self, why, items: [], opId: opId ?? null, at: histAt() });
    await this.audit(tx, me, origin, {
      act: r.self ? SELF_APPROVE_AUDIT : r.hist.act, target: `${d.title}(${d.id})`, why, forId: r.forId,
      before: { step: d.step, rev: Number(d.rev) }, after: { step: d.step, rev: Number(upd[0]!.rev), apply: 'queued', run: b.run, ...(r.self ? { self: true } : {}) },
    }, ACT_NAME.approve);
    await putOutbox(tx, { bizKey: `commonbatch:${d.commonBatchId}:apply:${b.run}`, topic: 'intake.read', payload: { commonBatchId: d.commonBatchId, run: b.run } });
  }

  /** 신청 때의 검수 기준 판과 재검사에 쓴 판(31 §5 ‘신청 vA · 판정 vB’) — 같거나, 신청 때 기록이 없거나, 판정하지 않았으면 null */
  private async rulesVers(tx: DbTx, d: DocRow, now: number | undefined): Promise<{ submit: number; now: number } | null> {
    if (now === undefined) return null;
    const submit = d.type === 'dict' ? d.checkVer : (await loadDocSnapshot(tx, d.snapshotId))?.checkVer;
    return submit && submit !== now ? { submit, now } : null;
  }

  private modelDoc(d: DocRow): ModelEffectDoc {
    return { id: d.id, area: d.area, modelVer: d.modelVer, snapshotId: d.snapshotId, snapshotHash: d.snapshotHash };
  }

  /** 허용된 전이 쓰기 — 문서(rev 조건) · 항목 · 예약 · 이력(+ 서버 이력 attach_final · biz_unassigned) · 감사 · outbox */
  private async write(tx: DbTx, d: DocRow, r: Extract<ApprTransitionResult, { ok: true }>, me: Actor, origin: WriteOrigin, items: readonly ItemRow[], ctx: RulesCtx, opId?: string, judged?: number) {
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
      // 다시 볼 항목은 이름 의존(dep)만으로 정한다 — 종류는 보지 않는다(분류도 함께)
      const basket = items.filter((x) => x.status === 'pending').map((x) => ({ key: x.key, kind: x.kind as DictBasketItem['kind'], op: x.op, name: x.name, abbr: x.abbr, ...(x.dep.length ? { dep: [...x.dep] } : {}) }));
      recheck = recheckTargets(basket, r.rejectedItems);
    }
    await tx.insert(H).values({ docId: d.id, step: r.from, act: r.act, who: me.id, forId: r.forId, self: r.self, why, items: r.rejectedItems ?? [],
      // 처리 id(TP3004-R1-02) — 반려 표시 + 승인을 한 번의 처리로 한 두 요청의 같은 opId. 승인 · 항목별 반려만(그 밖은 본문에서 받지 않는다)
      opId: opId ?? null, at: histAt() });
    // 자기 승인으로 최종 단계를 붙였으면 승인 이력 다음에 서버 이력(F-438 · 목업 903줄 — 같은 트랜잭션, step da · who = 승인자)
    if (r.effects.includes('line.attach_final')) {
      await tx.insert(H).values({ docId: d.id, step: 'da', act: 'attach_final', who: me.id, forId: r.forId, self: true, why: APPR_ATTACH_FINAL_WHY, at: histAt() });
    }
    const vers = r.act === 'approve' ? await this.rulesVers(tx, d, judged) : null;
    await this.audit(tx, me, origin, {
      // 자기 승인은 감사 종류를 따로(BH-approvals-107 — 목업 143줄). 이력 act는 approve 그대로(self 표시)
      act: r.act === 'approve' && r.self ? SELF_APPROVE_AUDIT : r.hist.act, target: `${d.title}(${d.id})`, why, forId: r.forId,
      before: { step: d.step, rev: Number(d.rev), line: d.line.join(' → ') },
      after: {
        step: r.to, rev: r.rev, line: r.line.join(' → '),
        ...(vers ? { rulesVer: versText(vers) } : {}), ...(r.self ? { self: true } : {}), ...(r.effects.includes('line.attach_final') ? { attachFinal: apprActLabel('da', 'attach_final') } : {}),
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
        await tx.insert(H).values({ docId: d.id, step: 'biz', act: 'biz_unassigned', who: me.id, why: unassigned, at: histAt() });
        await this.audit(tx, me, origin, { act: apprActLabel('biz', 'biz_unassigned'), target: `${d.title}(${d.id})`, why: unassigned, after: { step: 'biz', area: d.area ?? '' } }, '할당 필요 기록');
      }
    }
    // 최종 승인 차례(BH-approvals-118 · 목업 917줄) — 넘어간 뒤의 문서로 결재할 수 있는 최종 승인자를 센다. 0명이면 ‘담당 지정 필요’ 이력 + 감사(같은 트랜잭션)
    if (r.to === 'final') {
      const hist = (await loadHist(tx, [d.id])).get(d.id) ?? [];
      if (!approversFor(ctx, toApprovalDoc({ ...d, step: 'final', line: r.line }, hist), 'final').length) {
        await tx.insert(H).values({ docId: d.id, step: 'final', act: 'final_unassigned', who: me.id, why: FINAL_UNASSIGNED_WHY, at: histAt() });
        await this.audit(tx, me, origin, { act: apprActLabel('final', 'final_unassigned'), target: `${d.title}(${d.id})`, why: FINAL_UNASSIGNED_WHY, after: { step: 'final', systemCode: d.systemCode ?? '' } }, '담당 지정 필요 기록');
      }
    }
    // 사전 문서가 끝나거나(회수 · 반려 · 마지막 승인) 항목이 반려되면 그 이름을 참조하는 영역의 판정 투영을 같은 트랜잭션에서 stale로(F-704 — judge-stale.ts)
    if (d.type === 'dict' && (done || r.rejectedItems?.length)) await markDictDocHeadsStale(tx, items);
    if (r.effects.includes('notify')) {
      await putOutbox(tx, {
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
    return { ver: p.ver, finalDict: p.finalDict, selfAppr: p.selfAppr, updatedAt: iso(p.updatedAt), updatedBy: p.updatedBy, goalPct: p.goalPct, slaDays: p.slaDays };
  }

  async getPolicy(actor: Actor): Promise<ApprovalPolicyDto> {
    const { users } = await loadRulesCtx(this.db);
    const me = users.get(actor.id);
    if (!me || !canUser(baseCtx(), me, 'settings')) throw fail('FORBIDDEN_STALE_PERMISSION');
    return this.policyDto(await loadPolicy(this.db));
  }

  /**
   * 저장 = 새 판(ver + 1). If-Match = 읽을 때 받은 ver. 바뀐 것이 없으면 저장 · 감사 없이 지금 값.
   * **느슨해지는 변경(사전 최종 승인 끄기 · 자기 승인 허용)은 두 사람 확인(R-01 · T-P4-102)** — rules policyUpdateLoosening(지금 정책, 본문)으로
   * 조이기 · 그 밖 칸(applyNow)은 새 판으로 바로, 느슨해지는 칸은 관리 변경 확인 요청(org createAdminRequest — 같은 트랜잭션)으로. 응답 adminRequest.
   * 확인할 기관 담당자(나 말고)가 없으면 409 no_confirmer — 트랜잭션 전체를 되돌려 아무것도 저장하지 않는다. 잠금 순서는 org 확인과 같다(정책 → 시스템 표).
   */
  async updatePolicy(actor: Actor, ifMatch: string | undefined, raw: unknown, origin: WriteOrigin): Promise<ApprovalPolicyDto & { adminRequest: PendingAdminRequestDto | null }> {
    const ver = parseIfMatch(ifMatch, 0);
    const input = parsePolicyUpdate(raw);
    return this.db.transaction(async (tx) => {
      await this.lockText(tx, 'appr:policy');
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('catalog.systems'))`);
      const { me, ctx } = await this.recheckActor(tx, actor, origin, ['settings']);
      const cur = await loadPolicy(tx);
      if (cur.ver !== ver) throw fail('CONFLICT_STALE_REVISION', undefined, { detail: { rev: cur.ver } });
      const { loosen, applyNow } = policyUpdateLoosening({ ...ctx.org, finalDict: cur.finalDict, selfAppr: cur.selfAppr }, { finalDict: input.finalDict, selfAppr: input.selfAppr });
      const now = { ...input, finalDict: applyNow.finalDict, selfAppr: applyNow.selfAppr !== false };
      const changes = policyAudits(cur, now);
      // 운영 목표(F-1357 · D-144 ⑥) — 세지는 · 느슨해지는 쪽이 없어 바로 새 판에. 결재 기한은 저장 즉시 진행 중 문서 모두에(통계가 최신 판 하나로 센다)
      const goal = { goalPct: input.goal.goalPct ?? cur.goalPct, slaDays: input.goal.slaDays ?? cur.slaDays };
      const goalWhy = opsGoalAuditWhy({ goalPct: cur.goalPct, slaDays: cur.slaDays }, goal);
      if (!changes.length && !loosen && !goalWhy) return { ...this.policyDto(cur), adminRequest: null };
      if (changes.length || goalWhy) {
        const next = cur.ver + 1;
        await tx.insert(schema.orgPolicies).values({ ver: next, finalDict: now.finalDict, selfAppr: now.selfAppr, ...goal, why: input.why, createdBy: me.id });
        if (goalWhy) {
          await this.audit(tx, me, origin, {
            act: OPS_GOAL_AUDIT_ACT, target: '기관·시스템 설정', why: `${goalWhy} — ${input.why}`, kind: 'admin',
            before: { ver: cur.ver, goalPct: cur.goalPct, slaDays: cur.slaDays }, after: { ver: next, ...goal },
          }, '결재 정책 저장');
        }
        for (const c of changes) {
          await this.audit(tx, me, origin, {
            act: c.act, target: '기관·시스템 설정', why: `${c.why} — ${input.why}`, kind: 'admin',
            before: { ver: cur.ver, finalDict: cur.finalDict, selfAppr: cur.selfAppr }, after: { ver: next, finalDict: now.finalDict, selfAppr: now.selfAppr },
          }, '결재 정책 저장');
        }
        // 결재선 · 자기 승인이 바로 바뀌면 다른 기관 담당자에게 알림(BH-settings-039 · 목업 501 — 운영 목표만이면 알리지 않음).
        // 본문 = 즉시 적용된 변경 전부(목업 494 ~ 501 changes — 운영 목표 · 자기 승인 · 결재선 순, TP4G6S7-05)
        if (changes.length) await notifyPolicyChanged(tx, ctx, me.id, `policy:${next}`, [...(goalWhy ? [goalWhy] : []), ...changes.map((c) => c.why)]);
      }
      let adminRequest: PendingAdminRequestDto | null = null;
      if (loosen) {
        const sysName = Object.fromEntries((await tx.select({ code: schema.systems.code, name: schema.systems.name }).from(schema.systems)).map((x) => [x.code, x.name]));
        const { row } = await createAdminRequest(tx, ctx, me, origin, {
          kind: 'policy_loosen', target: null, title: `결재 정책 — ${policyLoosenWhat(loosen, sysName)}`, why: input.why,
          before: { ...loosen.before }, after: { ...loosen.after }, action: '결재 정책을 저장',
        });
        adminRequest = pendingOf(row);
      }
      return { ...this.policyDto(await loadPolicy(tx)), adminRequest };
    });
  }
}

/**
 * 문서가 지금 단계에 (다시) 들어온 시각(TP4202-R02) — 이력을 뒤에서부터 보아 단계를 옮긴 마지막 이력, 없으면 첫 이력(신청) · 문서 생성 시각.
 * 단계를 옮긴 이력 = ① 다른 단계에서 한 처리(승인 · 반려 · 회수는 처리한 단계로 기록 — 그 처리로 지금 단계에 왔다)
 *   ② 실행 취소(복귀한 단계로 기록 — 다른 단계 · 같은 단계(반려 되돌림) 모두 그 단계 재진입).
 * 같은 단계에 남는 이력(의견 · 재검사 실패 · 인계 · 할당 필요)은 건너뛴다.
 */
export function stepEnteredAt(d: { step: string; createdAt: Date }, hist: readonly HistRow[]): Date {
  return stepEnteredRow(d, hist)?.at ?? d.createdAt;
}
/** 단계 진입 이력 행(stepEnteredAt과 같은 규칙) — 이력이 없으면 undefined(문서 생성 시각) */
export function stepEnteredRow(d: { step: string }, hist: readonly HistRow[]): HistRow | undefined {
  for (let i = hist.length - 1; i >= 0; i--) if (hist[i]!.step !== d.step || hist[i]!.act === APPR_UNDO_HIST_ACT) return hist[i]!;
  return hist[0];
}
/**
 * 단계 진입 시각을 DB 값 그대로 읽는 SQL 식(TP4202-R02) — JavaScript Date는 밀리초로 잘려, 같은 밀리초 안에서 먼저 끝난 위임(ended_at — 마이크로초)도
 * 겹친 것으로 판정된다. 비교는 SQL 안에서 timestamptz끼리(proxyDenyError). 이력 id가 없는 행(DB에서 읽지 않은 입력)만 Date 값으로.
 */
export function stepEnteredSql(d: { id: string; step: string }, hist: readonly HistRow[]): SQL {
  const h = stepEnteredRow(d, hist);
  if (h?.id != null) return sql`(select at from appr.doc_history where id = ${h.id})`;
  if (h) return sql`${h.at.toISOString()}::timestamptz`;
  return sql`(select created_at from appr.documents where id = ${d.id})`;
}
