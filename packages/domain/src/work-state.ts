/**
 * 작성 상태(FB-3) 계약 — T-P2-G6F12. 기준: 목업 app.js 694(WORK_NAME) · 703 ~ 719(workState · workLabel · workSet · workTouch) ·
 * model.html 44 · 327 ~ 344(#work-done · 확인 창 · 감사) · system.html 39 · 150 ~ 152(영역 카드 배지 · 상태 칩).
 * 모델러가 ‘작업을 끝냈다’고 표시하는 값이다(강제 아님 — 확정 신청하면 잠금이 우선해 자동으로 작업 완료로 보인다).
 * 판정(지금 상태 · 합친 이름 · 바꿀 수 있는가 · 다음 기록)은 @neodb/rules work-state — 여기는 형 · 값 목록 · 이름 · 본문 검사만(순수).
 */
import type { APPR_REVIEW_STEPS } from './approval.js';
import type { ErrorCode } from './errors.js';

/** 작성 상태 — 작업 전 · 작업 중 · 작업 완료 */
export const WORK_STS = ['todo', 'doing', 'done'] as const;
export type WorkSt = (typeof WORK_STS)[number];

/** 요청으로 바꿀 수 있는 값 — 작업 전(todo)은 기록이 없을 때만 나오는 추정 값이라 쓰지 않는다(목업 workSet은 doing · done만 부른다) */
export const WORK_SET_STS = ['doing', 'done'] as const satisfies readonly WorkSt[];
export type WorkSetSt = (typeof WORK_SET_STS)[number];

/** 한 배지로 합친 값(목업 workLabel) — 작성 상태 셋 + 잠금 둘(review 검토 중 · confirmed 확정). 시스템 홈 상태 칩의 data-ws와 같다 */
export const WORK_LABEL_STS = [...WORK_STS, 'review', 'confirmed'] as const;
export type WorkLabelSt = (typeof WORK_LABEL_STS)[number];

/** 목업 WORK_NAME(app.js 694) */
export const WORK_NAME: Readonly<Record<WorkSt, string>> = { todo: '작업 전', doing: '작업 중', done: '작업 완료' };

/** 시스템 홈 상태 칩 이름(system.html 39 — ‘전체’ 칩은 값 없음) */
export const WORK_CHIP_NAME: Readonly<Record<WorkLabelSt, string>> = { todo: '작업 전', doing: '작업 중', done: '작업 완료 · 결재 전', review: '검토 중', confirmed: '확정' };

/** 결재 단계(검토 중 배지의 괄호 안) */
export type WorkReviewStep = (typeof APPR_REVIEW_STEPS)[number];
/** 목업 STEP_NAME(app.js 209) 가운데 결재 중 단계 */
export const WORK_REVIEW_STEP_NAME: Readonly<Record<WorkReviewStep, string>> = { da: 'DA 승인', biz: '업무 검토', final: '최종 승인' };

/**
 * 작성 상태 기록 — 모델 버전(영역, ver)마다 하나(model.model_versions work_* 칸). 기록이 없으면 null(= 엔터티 수로 추정).
 * rev는 바뀔 때마다 + 1(F3-06 — 다른 곳에서 바뀜 판정). startAt = 처음 기록한 때, doneAt · by = 작업 완료로 표시한 때 · 사람(풀면 지운다).
 * 시각은 ISO 8601(date-time) 글자.
 */
export interface WorkState {
  ver: number;
  st: WorkSt;
  rev: number;
  startAt?: string;
  doneAt?: string;
  by?: string;
}

/** PUT /api/v1/areas/{areaId}/versions/{ver}/work 본문 — expectRev = 화면이 본 work.rev(기록 없음이면 0) */
export interface WorkSetRequest {
  st: WorkSetSt;
  expectRev: number;
}

/** 바꾸지 않는 이유(@neodb/rules canSetWork) — 삭제 · 보관(사용 중지)된 영역, 결재 중 · 확정 버전 */
export const WORK_SET_DENY_REASONS = ['deleted', 'archived', 'review', 'confirmed'] as const;
export type WorkSetDenyReason = (typeof WORK_SET_DENY_REASONS)[number];

/** expectRev가 지금 rev와 다를 때의 오류 코드(409) — 화면 문구는 ‘다른 곳에서 작성 상태가 바뀌었습니다 …’(model.html 335) */
export const WORK_STALE_CODE = 'CONFLICT_STALE_REVISION' as const satisfies ErrorCode;

/** 감사 act(model.html 327 · 336 · 344 pushAudit 문구 그대로 — apps/api audit kinds에 BE가 더한다, 대상 = ‘<영역 이름> v<ver>’) */
export const WORK_AUDIT_ACTS = { done: '작업 완료 표시', doing: '작업 완료 풀기' } as const satisfies Record<WorkSetSt, string>;

export function workAuditAct(st: WorkSetSt): string {
  return WORK_AUDIT_ACTS[st];
}

export const isWorkSt = (v: unknown): v is WorkSt => typeof v === 'string' && (WORK_STS as readonly string[]).includes(v);
export const isWorkSetSt = (v: unknown): v is WorkSetSt => typeof v === 'string' && (WORK_SET_STS as readonly string[]).includes(v);

export type WorkSetBodyCheck = { ok: true; value: WorkSetRequest } | { ok: false; field: string };

/** 요청 본문 검사 — 틀린 첫 칸 이름을 돌려준다(400 VALIDATION_FORMAT field). 정의에 없는 칸도 거부(조각 additionalProperties false) */
export function checkWorkSetBody(body: unknown): WorkSetBodyCheck {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, field: 'body' };
  const b = body as Record<string, unknown>;
  if (!isWorkSetSt(b.st)) return { ok: false, field: 'st' };
  if (typeof b.expectRev !== 'number' || !Number.isSafeInteger(b.expectRev) || b.expectRev < 0) return { ok: false, field: 'expectRev' };
  const extra = Object.keys(b).find((k) => k !== 'st' && k !== 'expectRev');
  if (extra !== undefined) return { ok: false, field: extra };
  return { ok: true, value: { st: b.st, expectRev: b.expectRev } };
}
