import { Injectable } from '@nestjs/common';
import type { DbTx } from '@neodb/db';
import type { Actor, CheckPolicy, CheckProblem } from '@neodb/domain';
import { hasBlocking, type RulesCtx } from '@neodb/rules';
import { fillCodeValues, loadCheckEnv, runChecks, runChecksYielding, toCheckItem, type CheckInput } from '../dict/dict-check.ctx.js';
import { fail } from '../common/errors.js';
import type { DictRequestItemInput } from './approvals-input.js';
import { checkClassItems } from './class-items.js';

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
   * me = 열람 판정할 실행자(재검사로 읽은 지금 DB 값) · ctx = 판정 입력 · excludeDocId = 다시 검사하는 문서 자신(반영 재검사) · policy = 검수 기준(없으면 지금 판)
   * common = 공통표준 신청(T-P3-602a) — 공통 항목만 바꿀 수 있고 기관의 형식 · 명명 규칙은 보지 않는다
   * excel = 엑셀 일괄 묶음 문서(batch_id 있음)의 신청 · 조회 · 반영 재검사 — rules ctx.groupRef(그룹만 연결 허용, F-1205 · TP6G7C1-RR1-01). 일반 신청은 끔
   */
  check(tx: DbTx, me: Actor, ctx: RulesCtx, items: readonly DictRequestItemInput[], excludeDocId?: string, policy?: CheckPolicy, common?: boolean, excel?: boolean): Promise<ItemCheckResult[]>;
  /** 모든 항목의 문제 전부(막음 · 경고) — 신청이 경고를 문서에 남길 때 쓴다(T-P2-G6F11, 목업 dictionary.html 700줄 warnAtSubmit) */
  checkAll(tx: DbTx, me: Actor, ctx: RulesCtx, items: readonly DictRequestItemInput[], excludeDocId?: string, policy?: CheckPolicy, common?: boolean, excel?: boolean): Promise<ItemCheckResult[]>;
}

const same = (c: CheckInput): CheckInput => c;
/** 공통표준 도메인은 분류 · 그룹을 이름으로 싣는다(원본 칸) */
const withCommonRefs = (c: CheckInput, after?: Record<string, unknown> | null): CheckInput =>
  c.kind !== 'domain' ? c : { ...c, ...(after?.domainClass ? { cls: String(after.domainClass) } : {}), ...(after?.group ? { dg: String(after.group) } : {}) };

/** rules checkItem 구현 — 신청 · 반영 재검사 */
@Injectable()
export class RulesItemCheck implements ItemCheckPort {
  async check(tx: DbTx, me: Actor, ctx: RulesCtx, items: readonly DictRequestItemInput[], excludeDocId?: string, policy?: CheckPolicy, common?: boolean, excel?: boolean): Promise<ItemCheckResult[]> {
    return (await this.checkAll(tx, me, ctx, items, excludeDocId, policy, common, excel)).filter((r) => hasBlocking(r.problems));
  }
  async checkAll(tx: DbTx, me: Actor, ctx: RulesCtx, items: readonly DictRequestItemInput[], excludeDocId?: string, policy?: CheckPolicy, common = false, excel = false): Promise<ItemCheckResult[]> {
    const checks = items.map((it) => (common ? withCommonRefs : same)(toCheckItem({ ...it, itemId: it.itemId ?? null }), it.after));
    await fillCodeValues(tx, checks);
    const env = await loadCheckEnv(tx, me, ctx, checks, excludeDocId, policy);
    if (common) env.ctx.common = true;
    // 엑셀 묶음 문서만 그룹만 연결을 허용한다(엑셀 판정과 같은 문맥 — TP6G7C1-RR1-01)
    if (excel) env.ctx.groupRef = true;
    // 공통표준은 한 번에 수만 건이라 응답을 막지 않게 나눠 돈다
    const out = common ? await runChecksYielding(checks, env) : runChecks(checks, env);
    if (!items.some((it) => it.kind === 'class')) return out;
    // 분류는 rules classProblems로(변경 · 사용 중지 · 그룹이 다른 같은 이름까지) — 묶음(새 분류를 쓰는 새 도메인 등)은 위에서 함께 봤다
    const cls = await checkClassItems(tx, items, env, excludeDocId);
    return out.map((r) => ({ key: r.key, problems: cls.get(r.key) ?? r.problems }));
  }
}

/**
 * ‘다른 신청이 같은 이름을 먼저 올림’ 막음(rules checkItem 332줄 — 볼 수 있으면 ‘REQ-…에서 같은 이름을 신청 중’, 못 보면 ‘같은 이름으로 다른 신청이 진행 중입니다’).
 * 형식 오류가 아니라 다른 신청과의 충돌이다 — 신청은 이것을 409 CONFLICT_DUPLICATE로 낸다(BH-dictionary-198).
 */
export const isOpenClash = (p: CheckProblem): boolean => p.lvl === 'block' && p.f === 'name' && (/에서 같은 이름을 신청 중$/.test(p.msg) || /^같은 이름의 분류 .* 신청 중이거나 바구니에 담았습니다$/.test(p.msg) ||p.msg === '같은 이름으로 다른 신청이 진행 중입니다');

/** 신청 시점 경고(막음 없는 항목의 경고 문구 — 목업 warnAtSubmit [{ name, problems }]) — 항목 키 → 문구 목록 */
export function warnsOf(results: readonly ItemCheckResult[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const r of results) {
    const msgs = r.problems.filter((p) => p.lvl === 'warn').map((p) => p.msg);
    if (msgs.length) out.set(r.key, msgs);
  }
  return out;
}

/**
 * 막음 → 400 VALIDATION_FORMAT(approvalsCreate x-errors 안 — 새 코드 없음). field items, detail = { reason(사람이 읽는 요약), items: [{ key, problems }] }.
 * 문구는 미리 검사 결과와 같다(결재 중 문서 번호도 열람 판정을 거친 값).
 */
export function itemCheckFail(blocked: readonly ItemCheckResult[]) {
  const reason = blocked.map((b) => `${b.key}: ${b.problems.filter((p) => p.lvl === 'block').map((p) => p.msg).join(', ')}`).join(' · ');
  return fail('VALIDATION_FORMAT', { label: '신청 항목' }, { field: 'items', detail: { reason, items: blocked.map((b) => ({ key: b.key, problems: b.problems })) } });
}
