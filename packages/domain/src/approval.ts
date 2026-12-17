/**
 * 결재 계약(T-P2-201) — 설계 01 §4.2 appr 표 · §5.2 상태 머신 · §13.2 열람 · §13.4 전이표 · 사전 항목 예약 · §13.5 outbox.
 * 판정 함수는 @neodb/rules(approval-flow · dict-reserve · appr-visibility · appr-policy), 표는 @neodb/db(schema-appr).
 * 이어받는 작업: 202(상태 머신 실행 · 열람 필터) · 203(최종 승인 트랜잭션 · outbox 쓰기) · 204(신청 화면) · 205(결재함 · 결재 정책 설정).
 */
import type { ErrorCode } from './errors.js';
import type { DictKind } from './dict.js';
import type { ApprItemKind } from './domain-group.js';
import type { DocType, LineStep, Step } from './index.js';

/* ---------- 상태 · 행위 ---------- */

/** 결재 중 단계 */
export const APPR_REVIEW_STEPS = ['da', 'biz', 'final'] as const satisfies readonly LineStep[];
/** 끝난 단계 */
export const APPR_DONE_STEPS = ['done', 'rejected', 'withdrawn'] as const satisfies readonly Step[];
export const APPR_STEPS = [...APPR_REVIEW_STEPS, ...APPR_DONE_STEPS] as const satisfies readonly Step[];
export const APPR_DOC_TYPES = ['dict', 'model'] as const satisfies readonly DocType[];

/**
 * 결재 행위 — 승인 · 반려 · 항목별 반려(사전만) · 회수(신청자) · 재검사 실패(승인 직전 재검사가 막음 — 반영 없이 이력만, §13.4)
 */
export const APPR_ACTS = ['approve', 'reject', 'reject_items', 'withdraw', 'recheck_fail'] as const;
export type ApprAct = (typeof APPR_ACTS)[number];

/**
 * 서버가 남기는 이력 act(T-P2-605a) — 사용자가 요청하는 행위가 아니라 전이표 · 요청 본문에는 없다. 결재 처리 트랜잭션이 이력에만 쓴다.
 *   attach_final    자기 승인으로 최종 단계를 붙였다(효과 line.attach_final — 그 승인과 같은 트랜잭션, step da · who = 승인자 · why = R-02 문구, F-438)
 *   biz_unassigned  업무 검토 단계로 넘어갔는데 결재할 수 있는 할당자(approversFor biz)가 0명(step biz · who = 그 전이를 만든 승인자, FB-7)
 *   final_unassigned 최종 승인 단계로 넘어갔는데 결재할 수 있는 사람(approversFor final)이 0명(step final · who = 그 전이를 만든 승인자 — 목업 approvals.html 917줄, BH-approvals-118, T-P2-G6F15)
 */
export const APPR_SYS_ACTS = ['attach_final', 'biz_unassigned', 'final_unassigned'] as const;
export type ApprSysAct = (typeof APPR_SYS_ACTS)[number];
/**
 * 결재에 영향이 없는 이력 act(T-P2-G6F15 · D-072) — 전이표에 없고 단계 · 상태 · rev를 바꾸지 않는다.
 *   handover 사업 종료 인계(T-P4-201 · F-1372 · D-135 ③ · 0038) — 사업 종료가 진행 중 신청을 인수자에게 넘길 때 남긴다. step = 그때 문서 단계 · who = 종료를 실행한 사람 · why = ‘인계 — 원래 신청자 … → 인수자 …’. forId는 쓰지 않는다(대리 뜻)
 *   comment  의견 남기기(POST /approvals/{id}/comments — 진행 중 사전 문서, 문서를 볼 수 있는 사람. step = 그때 문서 단계 · who = 쓴 사람 · why = 의견 글, 목업 approvals.html 699 · 731 ~ 732 · 768 ~ 776줄)
 */
export const APPR_NOTE_ACTS = ['comment', 'handover'] as const;
export type ApprNoteAct = (typeof APPR_NOTE_ACTS)[number];
/**
 * 처리 [실행 취소] 이력 act(T-P3-004 · BH-approvals-132 · F-690) — POST /approvals/{id}/undo가 남긴다. 전이표(APPR_TRANSITIONS)에 없고
 * 판정은 @neodb/rules apprUndo. step = 되돌려 돌아간 단계(그 결정의 단계) · who = 되돌린 사람(= 그 결정을 한 사람) · why = 되돌린 결정 문구(apprActLabel).
 * 되돌린 결정 행은 지우지 않는다(이력은 추가만) — 판정에 쓰는 이력은 @neodb/rules apprLiveHist로 undo 행과 그 결정 행을 함께 뺀다.
 */
export const APPR_UNDO_HIST_ACT = 'undo' as const;
/** 결재 이력 act 전체(appr.doc_history.act — DB는 신청 submit 하나 더) */
export const APPR_HIST_ACTS = [...APPR_ACTS, ...APPR_SYS_ACTS, ...APPR_NOTE_ACTS, APPR_UNDO_HIST_ACT] as const;
export type ApprHistAct = (typeof APPR_HIST_ACTS)[number];
/**
 * 결재 참여로 세는 이력 act(T-P2-G6F15 수정 1 · TPG6F15-01 · 07) — 사용자가 결재 행위로 남긴 행만.
 * 쓰는 곳 두 가지(한 곳에서 같은 묶음을 쓴다):
 *   ① 열람 판정의 ‘이미 처리한 사람’(@neodb/rules onLine — ApprovalDoc.hist에 넣는 행) · 결재함 ‘처리함’ 목록
 *   ② 목록 handledAny(빈 대기함 문구 갈래 — 목업 approvals.html 273줄)
 * 세지 않는 것: 의견 comment(목업은 d.comments에 따로 둔다 — 699 · 773줄, 열람 판정은 d.hist만 본다 — app.js 1679줄) · 신청 submit(신청자는 req로 판정) ·
 * 서버 이력 APPR_SYS_ACTS(같은 트랜잭션의 승인 행이 이미 참여를 만든다).
 */
export const APPR_PART_ACTS = ['approve', 'reject', 'reject_items', 'withdraw', 'recheck_fail'] as const satisfies readonly ApprAct[];
export type ApprPartAct = (typeof APPR_PART_ACTS)[number];
/** 이력 행의 act가 결재 참여로 세는 값인가(DB 값 그대로 — submit · comment · 서버 이력 · 모르는 값은 false) */
export const isApprPartAct = (act: string): act is ApprPartAct => (APPR_PART_ACTS as readonly string[]).includes(act);

/** attach_final 이력 사유(목업 approvals.html 903줄) */
export const APPR_ATTACH_FINAL_WHY = '자기 승인한 문서는 최종 승인을 거칩니다(R-02)';

/** 의견 글 최대 길이(목업 approvals.html 732줄 maxlength="200") */
export const APPR_COMMENT_MAX = 200;
/** 의견 글 정리 — 받은 글이 200자 이하이고 앞뒤 공백을 뺀 글이 1자 이상이면 그 글(뺀 것), 아니면 null(글자가 아닌 값 · 빈 값 · 공백만 · 넘침 — 400 VALIDATION_REQUIRED_INPUT). 조각 ApprovalCommentBody와 같은 판정 — 화면 · 서버가 함께 쓴다(목업 732줄 maxlength · 768줄 trim) */
export function apprCommentText(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  if (raw.length > APPR_COMMENT_MAX) return null;
  const t = raw.trim();
  return t.length >= 1 ? t : null;
}

/**
 * 승인 버튼이 막힌 이유(ApprovalDetail.approveBlock — 화면이 정책을 읽지 않고 문구를 가른다, BH-approvals-108 · T-P2-G6F15)
 *   self      내 신청인데 자기 승인 비허용 정책(org.selfAppr = false — @neodb/rules actSelf)
 *   no_final  자기 승인하려는데 신청자가 아닌 최종 승인 담당자가 없다(목업 904줄 ‘자기 승인은 신청자가 아닌 최종 승인자가 있을 때만 할 수 있습니다 — 다른 DA가 승인하거나 기관 담당자를 지정하세요’)
 */
export const APPR_APPROVE_BLOCKS = ['self', 'no_final'] as const;
export type ApprApproveBlock = (typeof APPR_APPROVE_BLOCKS)[number];

/**
 * 이력 문구 — @neodb/rules daIds · bizIds가 ‘승인’(취소 · 실패 · 단계 추가 아님)으로 단계 승인자를 찾는다. 바꾸면 그 정규식도 함께.
 * attach_final 문구에는 ‘승인’이 들어 있어(목업 903줄) rules가 ‘단계 추가’로 거른다.
 * final_unassigned 문구(‘최종 승인 담당자 없음 — …’)에도 ‘승인’이 있지만 step이 final이라 da · biz 승인자 찾기에 걸리지 않는다(daIds · bizIds는 step da · biz 행만 본다).
 */
export function apprActLabel(step: Step | undefined, act: ApprHistAct): string {
  const s = step === 'biz' ? '업무 검토' : step === 'final' ? '최종' : 'DA';
  switch (act) {
    case 'approve':
      // 최종 단계 = 목업 approvals.html 905줄 `${stepRole(d.step)} 승인` · app.js 49줄 STEP_ROLE.final ‘기관 담당자’(F-1465) — 대리면 화면이 apprProxySuffix를 붙인다
      // 업무 검토 단계 = 목업 STEP_ROLE.biz ‘업무 담당자’ + ‘승인’(F-1509 · D-159 ⑭ — 목업이 사양). rules daIds · bizIds는 단계 + ‘승인’ 글자로 찾으므로 판정은 같다
      return step === 'final' ? '기관 담당자 승인' : step === 'biz' ? '업무 담당자 승인' : `${s} 승인`;
    case 'reject':
      return '반려'; // 목업 approvals.html 940줄 글자 그대로(F-1439) — 단계 접두 없음, 대리면 화면이 apprProxySuffix(‘ (대리 — 원 담당자)’)를 붙인다. ‘승인’이 없어 daIds · bizIds에 걸리지 않는다
    case 'reject_items':
      return '항목 반려';
    case 'withdraw':
      return '회수';
    case 'recheck_fail':
      return '재검사 실패. 승인 취소'; // 목업 approvals.html 898 ~ 899줄 글자 그대로(BH-approvals-115) — rules NOT_STEP_APPROVAL(취소 · 실패)이 단계 승인에서 거른다
    case 'attach_final':
      return '자기 승인 — 최종 승인 단계 추가';
    case 'biz_unassigned':
      return '업무 검토 담당자 없음 — 할당 필요';
    case 'final_unassigned':
      return '최종 승인 담당자 없음 — 담당 지정 필요';
    case 'comment':
      return '의견';
    case 'handover':
      return '인계';
    case 'undo':
      return '실행 취소'; // ‘취소’가 들어 있어 rules NOT_STEP_APPROVAL이 단계 승인에서 거른다
  }
}

/* ---------- 처리 [실행 취소](T-P3-004 · BH-approvals-131 · 132 · F-690 · F-358) ---------- */

/** 되돌릴 수 있는 결정 — 대기함에서 한 승인 · 반려(목업 approvals.html 948줄). 항목별 반려 · 회수 · 재검사 실패는 되돌리지 않는다 */
export const APPR_UNDO_ACTS = ['approve', 'reject'] as const satisfies readonly ApprAct[];
export type ApprUndoAct = (typeof APPR_UNDO_ACTS)[number];
/**
 * 결정 뒤 되돌릴 수 있는 시간(초). 목업은 알림이 떠 있는 동안만 버튼이 있고 시간 제한 문구가 없다 —
 * 서버는 오래된 결정을 되돌리지 않도록 5분으로 막는다(T-P3-004 결정 — 조정자 확인 필요로 보고).
 */
export const APPR_UNDO_WINDOW_SEC = 300;

/**
 * 실행 취소 거부 이유(@neodb/rules apprUndo 판정 순서)
 *   UNDO_NONE        이 문서의 마지막 결정이 승인 · 반려가 아님(되돌릴 결정 없음)
 *   UNDO_NOT_DECIDER 그 결정을 한 사람이 아님
 *   UNDO_FORBIDDEN   지금은 원래 결정 단계를 처리할 수 없음 — 권한 · 담당 범위 · 위임(대리였으면 같은 원 담당자의 위임, 직접이었으면 직접 자격)을
 *                    트랜잭션 안에서 다시 검사(@neodb/rules canUserAct · TP3004-01 · 설계 §13.2 · §13.4). 문서를 계속 볼 수 있어도 403
 *   UNDO_LATER       이후에 다른 결재를 처리함(목업 832줄 — 마지막 결정만 되돌린다)
 *   UNDO_CHANGED     그사이 문서 · 같은 데이터가 바뀜(If-Match · 결정 뒤 rev · 함께 반려한 항목이 지금 반려가 아님 · 예약 다시 잡기 충돌 · 모델 버전이 edit에서 바뀜 — 목업 834줄)
 *   UNDO_EXPIRED     APPR_UNDO_WINDOW_SEC가 지남
 *   UNDO_APPLIED     마지막 승인으로 반영된 문서(done — 사전 반영 · 모델 확정은 되돌리지 않는다)
 */
export const APPR_UNDO_DENY_REASONS = ['UNDO_NONE', 'UNDO_NOT_DECIDER', 'UNDO_FORBIDDEN', 'UNDO_LATER', 'UNDO_CHANGED', 'UNDO_EXPIRED', 'UNDO_APPLIED'] as const;
export type ApprUndoDenyReason = (typeof APPR_UNDO_DENY_REASONS)[number];
export const APPR_UNDO_DENY_ERROR: Readonly<Record<ApprUndoDenyReason, ErrorCode>> = {
  UNDO_NONE: 'CONFLICT_STATE',
  UNDO_NOT_DECIDER: 'FORBIDDEN',
  UNDO_FORBIDDEN: 'FORBIDDEN',
  UNDO_LATER: 'CONFLICT_STATE',
  UNDO_CHANGED: 'CONFLICT_STALE_REVISION',
  UNDO_EXPIRED: 'CONFLICT_STATE',
  UNDO_APPLIED: 'CONFLICT_STATE',
};
/** 거부 문구 — UNDO_LATER · UNDO_CHANGED는 목업 approvals.html 832 · 834줄 글자 그대로(화면은 받은 message를 알림으로 보인다) */
export const APPR_UNDO_MSG: Readonly<Record<ApprUndoDenyReason, string>> = {
  UNDO_NONE: '되돌릴 결정이 없습니다 — 문서를 새로 읽은 뒤 확인하세요',
  UNDO_NOT_DECIDER: '이 결정을 처리한 사람만 실행 취소할 수 있습니다',
  UNDO_FORBIDDEN: '지금은 이 결재 단계를 처리할 권한이 없어 되돌릴 수 없습니다',
  UNDO_LATER: '이후에 다른 결재를 처리해 이 결정은 되돌릴 수 없습니다',
  UNDO_CHANGED: '그사이 다른 화면에서 바뀐 내용이 있어 되돌리지 않았습니다',
  UNDO_EXPIRED: '실행 취소할 수 있는 시간(5분)이 지나 되돌리지 않았습니다',
  UNDO_APPLIED: '최종 승인으로 이미 반영된 결정은 되돌릴 수 없습니다',
};

/**
 * 처리 id(opId) 재사용 거부(TP3004-R2-01) — 한 처리 id는 결정(승인 · 반려) 하나에만 묶인다.
 * 같은 문서에서 이미 결정 이력 행이 쓴 opId로 승인 · 항목별 반려를 요청하면 409 CONFLICT_STATE · detail.reason = APPR_OP_ID_USED · 문구 APPR_OP_ID_USED_MSG
 * (DB 0026 doc_history_op_uq가 결정 행을 한 번 더 막는다 — 23505). 화면은 처리마다 새 UUID를 만든다.
 */
export const APPR_OP_ID_USED = 'OP_ID_USED' as const;
export const APPR_OP_ID_USED_MSG = '처리하지 않았습니다. 이 처리 id로는 이미 결재를 처리했습니다. 문서를 새로 읽은 뒤 다시 하세요';

/* ---------- 반영 영향(F-366 — MD-11) ---------- */

/**
 * 사전 반영 때의 영향 한 줄(막지 않음 — MD-11) — 쓰는 용어가 있는 단어 · 도메인의 변경 · 사용 중지. 반영 포트(ApplyResult.impacts)가 돌려주고
 * 감사 · dict.applied outbox에 담는다(apps/api apply-recheck ApplyImpact와 같은 칸 — T-P3-005가 그 타입을 이것으로 바꾼다).
 */
export interface DictApplyImpact {
  /** 문서 안 항목 키 */
  key: string;
  kind: DictKind;
  /** 반영된 사전 항목 ID */
  itemId: string;
  name: string;
  /** 이 항목에 기대는 항목 수 */
  dependents: number;
  /** 기대는 항목 이름(앞 몇 개) */
  names: string[];
}

/**
 * 부수 효과 이름 — 전이표가 돌려주고 실행은 트랜잭션 주인(203 · 202)이 같은 트랜잭션에서 한다.
 *   dict.apply                사전 반영(새 항목 V1 · 기존 항목 버전 +1 · 변경 내역) — 사전 문서 마지막 승인
 *   model.confirm             모델 버전 review → confirmed — 모델 문서 마지막 승인(601 · 605)
 *   reservations.release      문서의 사전 항목 예약 모두 해제(끝남 · 반려 · 회수)
 *   reservations.release_items 반려한 항목의 예약만 해제(부분 반려)
 *   dict.recheck_dependents   반려 항목에 기대던 같은 문서 항목 다시 검사(MD-14 의존)
 *   model.version_edit        모델 버전 review → edit(반려 · 회수 — versionTransition과 같은 결과)
 *   line.attach_final         자기 승인 → 최종 단계 자동 부착(29 R-02)
 *   notify                    알림 outbox 행(topic appr.notify)
 * 실행 취소(T-P3-004 — @neodb/rules apprUndo가 돌려준다):
 *   line.detach_final         자기 승인으로 붙인 최종 단계를 뗀다(line.attach_final의 반대)
 *   reservations.restore      반려로 풀린 사전 항목 예약을 다시 잡는다(충돌하면 UNDO_CHANGED — 트랜잭션 롤백)
 *   model.version_review      모델 버전 edit → review(반려 되돌림 — 그사이 버전이 바뀌었으면 UNDO_CHANGED)
 *   items.restore             반려 표시와 함께 한 승인 되돌림: 같은 처리(이력 op_id가 같음 — TP3004-R1-02)에서 반려한 항목(restoredItems)을 대기(pending)로 — 반려 사유 · 반려한 사람 · 때를 비운다
 *                             (목업 approvals.html 830 ~ 836 · 903 ~ 910줄 — 결정 전 상태 전체 복원, TP3004-02)
 *   reservations.restore_items 그 항목들의 예약만 다시 잡는다(reservations.release_items의 반대 — 그사이 다른 신청이 잡았으면 UNDO_CHANGED · 롤백)
 */
export const APPR_EFFECTS = [
  'dict.apply',
  'model.confirm',
  'reservations.release',
  'reservations.release_items',
  'dict.recheck_dependents',
  'model.version_edit',
  'line.attach_final',
  'notify',
  'line.detach_final',
  'reservations.restore',
  'model.version_review',
  'items.restore',
  'reservations.restore_items',
] as const;
export type ApprEffect = (typeof APPR_EFFECTS)[number];

/**
 * 전이 거부 이유 → 오류 코드. 판정 순서는 @neodb/rules apprTransition 설명.
 *   NOT_ALLOWED    전이표에 없는 조합(예: 모델 문서 항목별 반려 · 사전 문서 업무 검토)
 *   STALE_REVISION If-Match rev가 지금 문서 rev와 다름(경합)
 *   FINISHED       끝난 문서(done · rejected · withdrawn)에 행위
 *   STEP_MISMATCH  요청이 본 단계와 지금 단계가 다름
 *   NOT_REQUESTER  회수는 신청자만
 *   NOT_ACTOR      이 단계를 처리할 수 없는 사람(canUserAct — 자기 승인 · 위임 · 독립성 · 자기 승인인데 신청자 아닌 최종 승인자 없음)
 *   REASON_REQUIRED 사유 필수 행위(반려 · 항목별 반려 · 회수 · 자기 승인)인데 사유 없음 · 공백만(1 ~ 1,000자)
 *   ITEMS_REQUIRED 항목별 반려인데 항목 없음
 *   ITEMS_UNKNOWN  문서에 없거나 이미 반려된 항목
 */
export const APPR_DENY_REASONS = [
  'NOT_ALLOWED',
  'STALE_REVISION',
  'FINISHED',
  'STEP_MISMATCH',
  'NOT_REQUESTER',
  'NOT_ACTOR',
  'REASON_REQUIRED',
  'ITEMS_REQUIRED',
  'ITEMS_UNKNOWN',
] as const;
export type ApprDenyReason = (typeof APPR_DENY_REASONS)[number];

export const APPR_DENY_ERROR: Readonly<Record<ApprDenyReason, ErrorCode>> = {
  NOT_ALLOWED: 'CONFLICT_STATE',
  STALE_REVISION: 'CONFLICT_STALE_REVISION',
  FINISHED: 'CONFLICT_STATE',
  STEP_MISMATCH: 'CONFLICT_STATE',
  NOT_REQUESTER: 'FORBIDDEN',
  NOT_ACTOR: 'FORBIDDEN',
  REASON_REQUIRED: 'VALIDATION_REQUIRED_INPUT',
  ITEMS_REQUIRED: 'VALIDATION_REQUIRED_SELECT',
  ITEMS_UNKNOWN: 'VALIDATION_FORMAT',
};

/** 사유 길이(MD-01 — 1 ~ 1,000자, 앞뒤 공백 제외) */
export const APPR_REASON_MIN = 1;
export const APPR_REASON_MAX = 1000;

/** 항목 상태 — 대기 · 항목별 반려 · 반영됨 */
export const APPR_ITEM_STATUS = ['pending', 'rejected', 'applied'] as const;
export type ApprItemStatus = (typeof APPR_ITEM_STATUS)[number];

/** 결재함 탭 — 대기함(내 차례) · 내 신청 · 참조함 · 전체(볼 수 있는 문서 — 끝난 문서는 조회 범위) */
export const APPR_BOXES = ['queue', 'mine', 'cc', 'all'] as const;
export type ApprBox = (typeof APPR_BOXES)[number];

/**
 * 볼 수 없는 문서의 응답 — 문서 종류마다 한 가지(§13.2). 결재 중 문서의 존재 자체를 숨기므로 403이 아니라 404 NOT_FOUND:
 * 403(FORBIDDEN_SCOPE)이면 ‘그 번호의 문서가 결재 중’이라는 사실이 드러나고, 없는 번호(404)와 구별된다.
 */
export const APPR_HIDDEN_ERROR: Readonly<Record<DocType, ErrorCode>> = { dict: 'NOT_FOUND', model: 'NOT_FOUND' };

/**
 * 같은 key 진행 중 문서는 하나(부분 고유 색인) — 모델 = 영역마다 하나, 사전 = 같은 바구니 · 엑셀 묶음 두 번 제출 막음.
 * 엑셀 일괄(T-P3-101) = `dict:batch:<업로드 번호>:<부분>` — 목업 REQ-2026-0016 key 'batch:UP-2026-0007:0'. W1은 묶음마다 문서 하나(부분 0, 07 §4 신청 단위).
 * 반려 · 회수 뒤 재신청은 같은 키의 새 문서(진행 중이 아니므로 색인에 걸리지 않음).
 */
export function apprDocKey(k: { type: 'model'; area: string } | { type: 'dict'; basket: string } | { type: 'dict'; batch: string; part: number }): string {
  if (k.type === 'model') return `model:${k.area}`;
  return 'batch' in k ? `dict:batch:${k.batch}:${k.part}` : `dict:${k.basket}`;
}

/* ---------- 결재 정책(MD-41) ---------- */

/** 기관 결재 정책 한 판 — appr.org_policies 행. 모델 최종 승인은 시스템별(catalog.systems.final_model) */
export interface ApprovalPolicy {
  /** 정책 판(1부터, 저장마다 +1) — 결재선 스냅샷의 policy_ver */
  ver: number;
  /** 사전 신청 최종 승인 사용 */
  finalDict: boolean;
  /** 자기 승인 허용(허용하면 최종 승인 자동 부착 — 29 R-02) */
  selfAppr: boolean;
}

/** 정책이 하나도 저장되지 않았을 때 — 사전 최종 승인 사용 · 자기 승인 허용(목업 getOrg 기본) */
export const DEFAULT_APPROVAL_POLICY: Readonly<ApprovalPolicy> = Object.freeze({ ver: 0, finalDict: true, selfAppr: true });

/* ---------- 사전 신청 항목 · 예약(§13.4 · MD-01 ~ 05 · MD-14) ---------- */

/** 신청 동작 — 추가(신규) · 변경 · 미사용 · 삭제 */
export const DICT_ITEM_OPS = ['add', 'change', 'retire', 'delete'] as const;
export type DictItemOp = (typeof DICT_ITEM_OPS)[number];

/** 사전 신청 한 항목(바구니 · 직접 등록 · 엑셀) — 판정에 필요한 칸만 */
export interface DictBasketItem {
  /** 문서 안 항목 키 */
  key: string;
  kind: DictKind;
  op: DictItemOp;
  /** 변경 · 미사용 · 삭제: 대상 항목 ID */
  id?: string;
  /** 변경 · 미사용 · 삭제: 읽을 때의 항목 버전(기대 버전) */
  ver?: number;
  name: string;
  /** 영문약어(도메인은 빈 문자열) */
  abbr?: string;
  /** 용어: 도메인 이름 */
  dom?: string;
  /** 용어 · 엔터티 용어: 분해한 단어 이름들(분석 결과 — 같은 신청의 새 단어 의존 판정) */
  parts?: string[];
  /** basketOrder가 채움 — 같은 신청 안에서 먼저 판정할 항목 이름(‘함께 신청한 ○○ 다음에 판정’) */
  dep?: string[];
}

/**
 * 예약 키 — 수정(변경 · 미사용 · 삭제) = 항목 ID + 기대 버전, 신규 = 종류 + 정규화 이름 + 정규화 약어.
 * 신규 키에 약어를 넣는 이유(MD-01): 단어명 · 약어가 둘 다 같으면 막고(⛔), 한쪽만 같으면 사유와 함께 허용(📝)이므로
 * 이름만으로 고유 제약을 걸면 허용해야 할 ‘이름 같고 약어 다른’ 신청이 막힌다. 둘 다 같은 경우만 DB가 막는다.
 */
export type ReservationKey =
  | { res: 'edit'; kind: ApprItemKind; itemId: string; expectedVer: number }
  | { res: 'new'; kind: ApprItemKind; nameKey: string; abbrKey: string };

/* ---------- outbox(§13.5) ---------- */

/** topic — 받는 쪽 처리기는 worker outbox.dispatch의 topic별 자리. W1은 처리기 없음(전달 표시만). intake.read = 엑셀 정의서 읽기 작업 넘기기(T-P2-301 수정 2 · 302 처리기). model.work · model.restore_all · job.done = 알림(T-P3-701 notify.ts — 본문 · 업무 키 notifyOutbox) */
/** auth.break_glass = 관리자 비상 로그인 공지(T-P4-301 notify.ts), org.admin_request = 관리 변경 확인 요청 메일(T-P4-301 mail.ts AdminRequestNotifyPayload · N-07 — 303 처리기). 공통 엔터티 원본 새 확정본(model.lib_changed — notify.ts LIB_CHANGED_TOPIC)은 404가 발행 · 처리기와 함께 더했다(TP5402-01 · 0046) */
export const OUTBOX_TOPICS = ['appr.notify', 'dict.applied', 'intake.read', 'model.work', 'model.restore_all', 'job.done', 'auth.break_glass', 'org.admin_request', 'model.lib_changed', 'ops.alert'] as const;
export type OutboxTopic = (typeof OUTBOX_TOPICS)[number];

/** outbox 행 쓰기 입력 — bizKey가 같으면 두 번째는 쓰지 않는다(중복 억제) */
export interface OutboxWrite {
  /** 업무 키 — 예 `appr:<문서>:<rev>:notify` */
  bizKey: string;
  topic: OutboxTopic;
  payload: Record<string, unknown>;
}

/** 행 전달 시도 상한 — 넘으면 실패 목록(failed_at) */
export const OUTBOX_MAX_ATTEMPTS = 5;
export const OUTBOX_RETRY_BASE_SEC = 30;
export const OUTBOX_RETRY_MAX_SEC = 3600;

/** 다음 시도까지 지연 초 — 30 × 2^(시도 − 1), 최대 1시간 */
export const outboxRetryDelaySec = (attempts: number): number =>
  Math.min(OUTBOX_RETRY_MAX_SEC, OUTBOX_RETRY_BASE_SEC * 2 ** Math.max(0, attempts - 1));
