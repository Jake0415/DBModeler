import type { DbTx } from '@neodb/db';
import type { Actor, ApprItemKind, ApprItemStatus, DictApplyImpact, DictItemOp, ModelCheckGroup } from '@neodb/domain';
import type { RulesCtx } from '@neodb/rules';

/**
 * 반영 포트(T-P2-202 ↔ T-P2-203 경계) — 사전 문서의 마지막 승인(전이표 lastEffects에 dict.apply)에서 상태 머신(approvals.service)이 부른다.
 *
 * 전제 조건(부르는 쪽 = 202가 보장):
 *   1. 같은 트랜잭션 핸들(tx) — 포트는 트랜잭션을 열거나 커밋하지 않는다. 포트가 던지면 문서 전이 · 이력 · 감사 · outbox까지 모두 롤백된다.
 *   2. 문서 행 업무 잠금을 이미 잡았다(SELECT … FROM appr.documents WHERE id = $1 FOR UPDATE).
 *   3. 실행자 재검사(사용자 행 FOR SHARE 뒤 다시 읽기 — 세션 rev · 권한)와 apprTransition 판정이 끝났다(허용 · to = done).
 *   4. 문서는 아직 쓰지 않았다(step · rev 그대로) — 포트가 recheck_fail을 돌려주면 202는 반영 없이 recheck_fail 이력만 남기고
 *      409 CONFLICT_STATE(detail.recheck = problems)로 끝낸다(단계 · rev 그대로, 그 이력 · 감사는 커밋).
 *
 * 나눔:
 *   202(부르는 쪽): 문서 step = done · done_at · rev + 1 · 승인 이력 · 승인 감사 · appr.notify outbox(업무 키 appr:<문서>:<rev>:notify).
 *   203(포트 구현 — apply.service.ts · apply.sql.ts): 반영 직전 재검사(항목 버전 · 의존 · checkItem) · 사전 표 쓰기(새 항목 V1 · 기존 항목 버전 + 1 · 변경 내역) ·
 *     항목 status = applied · 그 문서 예약 해제(dict.item_reservations 삭제) · 반영 감사 · dict.applied outbox.
 *   예약 해제는 성공(ok)일 때만 203이 한다 — recheck_fail이면 예약을 그대로 둔다(문서가 아직 결재 중).
 *
 * 바인딩: approvals.module.ts의 { provide: APPR_APPLY, useClass: … } 한 줄. 지금은 apply.stub.ts(T-P2-203 전 임시 — 500).
 */
export const APPR_APPLY = Symbol('APPR_APPLY');

/** 반영할 문서 — 잠근 문서 행 그대로(전이 전 값) */
export interface ApplyDoc {
  id: string;
  type: 'dict' | 'model';
  /** 전이 전 rev(포트가 쓰는 outbox 업무 키는 전이 뒤 rev = rev + 1 기준을 권장 — appr:<문서>:<rev+1>:applied) */
  rev: number;
  req: string;
  /** 결재 정책 판(신청 당시 스냅샷) */
  policyVer: number;
  /** 엑셀 일괄 묶음 문서(batch_id 있음) — 반영 재검사도 엑셀 판정과 같은 문맥(그룹만 연결 허용, TP6G7C1-RR1-01). 없으면 일반 신청 */
  excel?: boolean;
}

/** 반영할 항목 — 의존 순서(seq)대로, 항목별 반려(rejected)된 항목도 함께 준다(포트는 pending만 반영) */
export interface ApplyItem {
  key: string;
  seq: number;
  kind: ApprItemKind;
  op: DictItemOp;
  itemId: string | null;
  itemVer: number | null;
  name: string;
  abbr: string;
  dep: string[];
  after: Record<string, unknown> | null;
  status: ApprItemStatus;
  /** 분류 사용 중지의 사유 — 그 밖은 null */
  why?: string | null;
}

export interface ApplyInput {
  doc: ApplyDoc;
  items: ApplyItem[];
  /** 마지막 승인자(재검사가 끝난 실행자) */
  actor: Actor;
  /** 반영 시점 판정 입력(같은 트랜잭션에서 실행자 재검사 때 읽은 지금 정책 — 신청 때 판 아님). 반영 직전 신청 검사(APPR_ITEM_CHECK)가 쓴다(T-P2-203b) */
  ctx: RulesCtx;
  /** 대리 처리면 원 담당자 */
  forId: string | null;
  /** 감사 IP */
  ip: string | null;
  /** 트랜잭션 기준 시각(문서 done_at과 같은 값) */
  now: Date;
}

export interface ApplyProblem {
  /** 문서 안 항목 키 */
  key: string;
  /** 사람이 읽는 문구(목업 ‘재검사 실패. 승인 취소’ 이력 why에 들어간다) */
  message: string;
  /** 모델 문서만: 모델 검증 결과의 묶음(struct · std · name · sync) — 미준수 · 미동기화 나눔의 기준(F-1222). 검증 전에 막힌 문제(사본 없음 · 사전 못 읽음)에는 없다 */
  grp?: ModelCheckGroup;
}

/** 재검사 결과 — rulesVer = 판정에 실제로 쓴 검수 기준 판(응답 · 이력 · 감사가 이 값을 쓴다. 기준을 읽기 전에 막혔으면 없음) */
export interface ApplyRecheck { problems: ApplyProblem[]; rulesVer?: number }

export type ApplyResult =
  // impacts = 반영 영향(F-366 · MD-11 — 막지 않음 · 감사 · dict.applied outbox에 담는다. 칸 = @neodb/domain DictApplyImpact)
  | { ok: true; applied: Array<{ key: string; itemId: string; ver: number }>; impacts: DictApplyImpact[]; rulesVer?: number }
  | ({ ok: false; reason: 'recheck_fail' } & ApplyRecheck);

export interface ApprApplyPort {
  /** 사전 문서 마지막 승인 반영 — 같은 트랜잭션(tx). 모델 문서(model.confirm)는 602 · 605 몫이라 부르지 않는다 */
  applyFinal(tx: DbTx, input: ApplyInput): Promise<ApplyResult>;
  /**
   * 반영 없이 재검사만(T-P2-G6F11 — BH-approvals-115, 목업 approvals.html 485줄 ‘승인할 때마다(DA·최종) 현재 사전 기준으로 다시’): 마지막이 아닌 승인(DA · 업무 검토)이 부른다.
   * applyFinal의 ① ~ ②와 같은 잠금 · 같은 판정 — 문제 목록(없으면 빈 배열). 아무것도 쓰지 않는다.
   */
  recheck(tx: DbTx, input: ApplyInput): Promise<ApplyRecheck>;
}
