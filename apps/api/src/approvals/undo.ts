import { sql } from 'drizzle-orm';
import type { DbTx } from '@neodb/db';
import { APPR_OP_ID_USED, APPR_OP_ID_USED_MSG, APPR_UNDO_DENY_ERROR, APPR_UNDO_MSG, ERRORS, type ApprAct, type ApprUndoDenyReason, type LineStep } from '@neodb/domain';
import { apprUndoWithItems, type ApprUndoTarget } from '@neodb/rules';
import { AppError } from '../common/errors.js';
import { APPR_REV_ACTS, type HistRow } from './approvals.sql.js';

/**
 * 처리 [실행 취소](T-P3-005 · BH-approvals-131 · 132 · F-690 · D-097) — 판정 입력을 이력에서 만든다. 판정은 @neodb/rules apprUndo.
 * 이력에는 rev 칸이 없다 — 문서 rev는 rev 이력 행(APPR_REV_ACTS)만 올리므로(신청 = rev 1) 결정 뒤 rev = 1 + 그 행까지의 rev 행 수.
 * 되돌릴 대상 = 이 문서의 **마지막 사용자 결정**(rev 행 + 재검사 실패 — TP3005-03). 재검사 실패는 rev를 올리지 않지만 사용자 결정이므로,
 * 마지막이 재검사 실패면(앞 단계 승인 뒤 최종 승인 재검사가 막힘 등) 그 act 그대로 넘겨 apprUndo가 UNDO_NONE으로 거른다(조각 approvalsUndo ‘재검사 실패는 되돌리지 않는다’).
 * 마지막 결정이 승인 · 반려가 아니면(항목별 반려 · 회수 · 실행 취소)도 같다.
 */
const REV_ACTS = new Set<string>(APPR_REV_ACTS);
const USER_DECISION_ACTS = new Set<string>([...APPR_REV_ACTS, 'recheck_fail']);

export function undoTargetOf(hist: readonly HistRow[]): (ApprUndoTarget & { id: number }) | null {
  let at = -1;
  hist.forEach((h, i) => { if (USER_DECISION_ACTS.has(h.act)) at = i; });
  if (at < 0) return null;
  const rev = 1 + hist.slice(0, at + 1).filter((h) => REV_ACTS.has(h.act)).length;
  const h = hist[at]!;
  // 반려 표시와 함께 한 승인(TP3004-R1-02): 같은 처리 id(op_id) · 같은 사람 · 같은 단계의 reject_items 항목 — 따로 끝낸 반려는 넣지 않는다
  const withItems = h.act === 'approve'
    // 결정은 이력 행 id(doc_history.id)로 찾는다(T-P3-004 수정 4 — R3-01: 값으로 다시 찾지 않는다). 이력 rows에도 id를 싣는다
    ? apprUndoWithItems(hist.map((y) => ({ id: Number(y.id), act: y.act, whoId: y.who, step: y.step, opId: y.opId ?? null, items: y.items })), Number(h.id))
    : [];
  return {
    forId: h.forId,
    ...(withItems.length ? { withItems } : {}),
    code: h.act as ApprAct,
    step: h.step as LineStep,
    whoId: h.who,
    at: h.at instanceof Date ? h.at : new Date(h.at),
    rev,
    // 그 결정(자기 승인)과 같은 트랜잭션의 서버 이력 attach_final(F-438) — 결정 뒤 · 같은 사람
    attachedFinal: hist.slice(at + 1).some((x) => x.act === 'attach_final' && x.who === h.who),
    id: Number(h.id ?? 0),
  };
}

/** If-Match — 없으면 400(부르는 쪽 parseIfMatch), 숫자가 아니면 어느 rev와도 같지 않으므로 -1(판정 순서대로 UNDO_CHANGED — 계약 x-errors에 VALIDATION_FORMAT 없음) */
export function undoRevOf(v: string): number {
  const t = v.trim().replace(/^W\//, '').replace(/^"(.*)"$/, '$1');
  return /^\d{1,15}$/.test(t) ? Number(t) : -1;
}

/** 거부 이유 → 오류(코드 APPR_UNDO_DENY_ERROR · 문구 APPR_UNDO_MSG · detail.undo = 이유 — 조각 approvalsUndo 예시) */
export function undoError(reason: ApprUndoDenyReason): AppError {
  const code = APPR_UNDO_DENY_ERROR[reason];
  return new AppError(ERRORS[code].status, code, APPR_UNDO_MSG[reason], undefined, { undo: reason });
}

/** 이 사람이 그 결정 뒤에 다른 문서에서 결정한 이력이 있다(UNDO_LATER — 목업 approvals.html 832줄 undoTok: 마지막 결정만 되돌린다) */
export async function laterDecisionOf(tx: DbTx, who: string, docId: string, afterId: number): Promise<boolean> {
  const r = await tx.execute<{ later: boolean }>(sql`select exists (select 1 from appr.doc_history h where h.who = ${who} and h.doc_id <> ${docId} and h.id > ${afterId}
    and h.act in ('approve', 'reject', 'reject_items', 'withdraw')) as later`);
  return r.rows[0]?.later === true;
}

/** DB 시각(결정 시각 at과 같은 시계 — 앱 서버 시계 차이로 5분 판정이 흔들리지 않게) */
export async function dbNow(tx: DbTx): Promise<Date> {
  const r = await tx.execute<{ now: Date | string }>(sql`select clock_timestamp() as now`);
  const v = r.rows[0]!.now;
  return v instanceof Date ? v : new Date(v);
}

/** 처리 id 재사용(TP3004-R2-01) — 409 CONFLICT_STATE · detail.reason OP_ID_USED · 문구 APPR_OP_ID_USED_MSG(조각 approvalsApprove · RejectItems 409 예시 opIdUsed) */
export function opIdUsedError(): AppError {
  return new AppError(ERRORS.CONFLICT_STATE.status, 'CONFLICT_STATE', APPR_OP_ID_USED_MSG, undefined, { reason: APPR_OP_ID_USED });
}

/** 교착 감지(SQLSTATE 40P01 — 트랜잭션 전부 롤백) — drizzle이 감싼 오류는 cause까지 본다. 잠금 순서(§13.4) 밖 경합의 안전망(TP3005-R1-01) */
export function isDeadlock(err: unknown): boolean {
  return [err, (err as { cause?: unknown } | undefined)?.cause].some((e) => (e as { code?: string } | undefined)?.code === '40P01');
}

/** 결정 행 처리 id 유일 색인 위반(0026 doc_history_op_uq · 23505) — drizzle이 감싼 오류는 cause까지 본다 */
export function isOpIdUsedConflict(err: unknown): boolean {
  for (const e of [err, (err as { cause?: unknown } | undefined)?.cause]) {
    const x = e as { code?: string; constraint?: string } | undefined;
    if (x?.code === '23505' && x.constraint === 'doc_history_op_uq') return true;
  }
  return false;
}
