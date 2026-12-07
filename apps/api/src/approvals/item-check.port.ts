import { Injectable } from '@nestjs/common';
import type { DbTx } from '@neodb/db';
import type { Actor, CheckProblem } from '@neodb/domain';
import { hasBlocking, type RulesCtx } from '@neodb/rules';
import { fillCodeValues, loadCheckEnv, runChecks, toCheckItem } from '../dict/dict-check.ctx.js';
import { fail } from '../common/errors.js';
import type { DictRequestItemInput } from './approvals-input.js';

/**
 * 신청 검사 포트(D-036, T-P2-202b) — 사전 신청 항목의 rules 신청 검사(checkItem — 목업 app.js 1183줄)를 부르는 곳은 여기 하나.
 * 미리 검사(POST /dictionary/check)와 같은 ctx 조립(dict/dict-check.ctx.ts — F-362 종류 기준 · F-365 공통 표준 막음)을 같은 트랜잭션으로 읽는다.
 * 부르는 시점: 신청 트랜잭션 안, 예약 키 잠금 · 실행자 재검사 뒤 · INSERT 전. 반영 직전 재검사(203 APPR_APPLY — apply.service)도 같은 포트를 쓴다(T-P2-203b · F-378 — 최종 값 · 반영 시점 ctx · excludeDocId).
 */
export const APPR_ITEM_CHECK = Symbol('APPR_ITEM_CHECK');

export interface ItemCheckResult {
  /** 문서 안 항목 키 */
  key: string;
  /** 그 항목의 문제 전부(막음 · 경고 — 막는 항목만 돌려준다) */
  problems: CheckProblem[];
}

export interface ItemCheckPort {
  /**
   * 막는 문제가 있는 항목만(없으면 빈 배열). 경고(📝 사유로 허용)만 있는 항목은 넣지 않는다.
   * me = 열람 판정할 실행자(재검사로 읽은 지금 DB 값) · ctx = 판정 입력 · excludeDocId = 다시 검사하는 문서 자신(반영 재검사)
   */
  check(tx: DbTx, me: Actor, ctx: RulesCtx, items: readonly DictRequestItemInput[], excludeDocId?: string): Promise<ItemCheckResult[]>;
}

/** rules checkItem 구현 — 신청 · 반영 재검사 */
@Injectable()
export class RulesItemCheck implements ItemCheckPort {
  async check(tx: DbTx, me: Actor, ctx: RulesCtx, items: readonly DictRequestItemInput[], excludeDocId?: string): Promise<ItemCheckResult[]> {
    const checks = items.map((it) => toCheckItem({ ...it, itemId: it.itemId ?? null }));
    await fillCodeValues(tx, checks);
    const env = await loadCheckEnv(tx, me, ctx, checks, excludeDocId);
    return runChecks(checks, env).filter((r) => hasBlocking(r.problems));
  }
}

/**
 * 막음 → 400 VALIDATION_FORMAT(approvalsCreate x-errors 안 — 새 코드 없음). field items, detail = { reason(사람이 읽는 요약), items: [{ key, problems }] }.
 * 문구는 미리 검사 결과와 같다(결재 중 문서 번호도 열람 판정을 거친 값).
 */
export function itemCheckFail(blocked: readonly ItemCheckResult[]) {
  const reason = blocked.map((b) => `${b.key}: ${b.problems.filter((p) => p.lvl === 'block').map((p) => p.msg).join(', ')}`).join(' · ');
  return fail('VALIDATION_FORMAT', { label: '신청 항목' }, { field: 'items', detail: { reason, items: blocked.map((b) => ({ key: b.key, problems: b.problems })) } });
}
