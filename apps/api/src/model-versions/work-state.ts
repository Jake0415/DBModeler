import { WORK_STALE_CODE, type Actor, type ApprovalDoc, type ModelVersionState, type WorkReviewStep, type WorkSetSt, type WorkState } from '@neodb/domain';
import { approversFor, type RulesCtx, type WorkSetPlan } from '@neodb/rules';
import type { DocRow } from '../approvals/approvals.sql.js';
import { fail } from '../common/errors.js';
import { REVIEW_STEPS, confirmingDocOf, type DocWithHist } from './visible-doc.js';

/**
 * 작성 상태(FB-3 · T-P2-G6F12b) — 판정 결과를 응답 · 읽기 칸으로 옮기는 순수 함수. 판정 자체는 @neodb/rules work-state(planWorkSet · workTouch) 하나.
 * 기준: 계약 조각 model-work.openapi.json · 목업 model.html 327 ~ 344 · app.js 1686(areaView) · system.html 115(sizeOf) · 설계 §13.2(목록 · 집계에도 같은 열람 필터).
 */

/** 오류 문구의 조치 이름(‘{action}하지 않았습니다’ · ‘모델러만 {action}할 수 있습니다’) */
export const WORK_ACTION = '작성 상태를 변경';
/** 감사 사유(목업 pushAudit why — 요약 수치는 화면 몫이라 서버는 뜻만 적는다) */
export const WORK_AUDIT_WHY: Readonly<Record<WorkSetSt, string>> = { done: '작업을 끝냈다고 표시(FB-3)', doing: '작업 중으로 돌림(FB-3)' };

/** 판정 → 200 본문과 기록 여부. deny · stale은 오류를 던진다(조각 WorkLockedConflict · WorkStaleConflict) */
export function workSetOutcome(plan: WorkSetPlan, state: ModelVersionState): { work: WorkState; write: boolean } {
  if (plan.kind === 'deny') {
    // 지운 영역은 있는지 드러내지 않는다(404). 결재 중은 잠금, 확정본 · 보관된 영역은 상태 충돌
    if (plan.reason === 'deleted') throw fail('NOT_FOUND');
    const detail = { reason: plan.reason, state };
    throw plan.reason === 'review' ? fail('LOCK_HELD', undefined, { detail }) : fail('CONFLICT_STATE', { action: WORK_ACTION }, { detail });
  }
  if (plan.kind === 'stale') throw fail(WORK_STALE_CODE, undefined, { detail: { work: plan.work } });
  return { work: plan.work, write: plan.kind === 'set' };
}

/** 테이블 수를 셀 기준 — 작업본 · 사본 하나 · 없음(0) */
export type TablesBasis = { kind: 'work' } | { kind: 'snap'; id: string } | { kind: 'none' };

/**
 * 호출자 열람 기준(설계 §13.2 · 목업 areaView) — 작업 버전은 작업본, 확정본은 그 버전 사본. 결재 중은 제출 사본을 볼 수 있는 사람(seen — 신청자 · 결재선)에게만
 * 제출 사본, 그 밖에는 마지막 확정본(없으면 없음 = 0). 제출 사본 수가 못 보는 사람에게 새지 않는다(TP2G6F12-01).
 */
export function tablesBasisOf(v: { state: ModelVersionState; snapshotId: string | null }, seen: boolean, lastConfirmedSnap: string | null): TablesBasis {
  if (v.state === 'edit') return { kind: 'work' };
  const id = v.state === 'confirmed' || seen ? v.snapshotId : lastConfirmedSnap;
  return id ? { kind: 'snap', id } : { kind: 'none' };
}

/** 살아 있는 엔터티 수 — 참조(ref) 제외(지운 것은 부르는 쪽이 이미 뺀 목록을 준다 — liveItems · 사본) */
export function liveTables(entities: unknown): number {
  if (!Array.isArray(entities)) return 0;
  return entities.filter((e) => !(e && typeof e === 'object' && (e as { ref?: unknown }).ref)).length;
}

export interface AreaWorkFields { tables: number; ownerName: string | null; reviewStep: WorkReviewStep | null; submittedAt: string | null }

/** 호출자가 그 영역의 모델을 볼 수 없을 때(model.view 없음 · 열람 범위 밖)의 값 — 수 0 · 나머지 비어 있음. 볼 수 없는 작업본 · 확정본 · 제출 사본의 수가 숫자로 나가지 않는다(TPG6F12B-01) */
export const HIDDEN_AREA_WORK: Readonly<AreaWorkFields> = Object.freeze({ tables: 0, ownerName: null, reviewStep: null, submittedAt: null });

const at = (d: DocRow | null) => (d ? new Date(d.createdAt).toISOString() : null);
const newest = (docs: readonly DocWithHist[]) => [...docs].sort((a, b) => new Date(b.row.createdAt).getTime() - new Date(a.row.createdAt).getTime() || (a.row.id < b.row.id ? 1 : -1))[0]?.row ?? null;

/** 결재 단계 · 신청 시각 — 결재 중은 진행 중 문서, 확정은 확정을 만든 문서(없으면 가장 최근 완료 문서), 작업 버전은 null */
export function reviewInfoOf(state: ModelVersionState, docs: readonly DocWithHist[]): { reviewStep: WorkReviewStep | null; submittedAt: string | null; reviewDoc: DocRow | null } {
  if (state === 'review') {
    const d = newest(docs.filter((x) => REVIEW_STEPS.includes(x.row.step)));
    return { reviewStep: d ? (d.step as WorkReviewStep) : null, submittedAt: at(d), reviewDoc: d };
  }
  if (state === 'confirmed') return { reviewStep: null, submittedAt: at(confirmingDocOf(docs) ?? newest(docs.filter((x) => x.row.step === 'done'))), reviewDoc: null };
  return { reviewStep: null, submittedAt: null, reviewDoc: null };
}

/**
 * ‘작업 완료 표시’ 알림을 받을 사람 — DA 승인 단계 결재자(@neodb/rules approversFor — 지금 신청하면 받을 사람) + 영역 담당(계정이 있을 때), 표시한 본인 제외
 * (목업 model.html 343: approversFor({ type: 'model', area, req: 나, step: 'da' }, 'da') ∪ 담당 − 나).
 */
export function workDoneNotifyTo(ctx: RulesCtx, o: { area: string; systemCode: string; owner: string | null; me: Actor }): string[] {
  const d: ApprovalDoc = { id: '', type: 'model', step: 'da', req: o.me.id, area: o.area, sysAt: { code: o.systemCode } };
  const to = new Set(approversFor(ctx, d, 'da').map((u) => u.id));
  if (o.owner && ctx.users.some((u) => u.id === o.owner)) to.add(o.owner);
  to.delete(o.me.id);
  return [...to].sort();
}
