import { readRulePolicy, readRulePolicyAt, type DbTx, type RulePolicyRow } from '@neodb/db';
import { checkPolicyOf, policyBodyFrom, type CheckPolicy } from '@neodb/domain';
import { policyOf, type RulePolicy } from '@neodb/rules';
import type { Db } from '../common/db.provider.js';

/**
 * 검수 기준 읽기(T-P3-302) — api에서 판정에 쓰는 정책은 모두 여기서 온다.
 * 판정 세대와 함께 쓸 때는 같은 스냅샷에서 부른다(세대를 먼저 읽으면 READ COMMITTED에서도 낡은 쪽으로만 어긋난다).
 */
type Q = Db | DbTx;
const toPolicy = (r: RulePolicyRow | null): RulePolicy => policyOf(r && { ...r, body: policyBodyFrom(r.body) });

/** 지금 판 — 저장한 적이 없으면 판 3(기본값) */
export async function loadRulePolicy(q: Q): Promise<RulePolicy> {
  return toPolicy(await readRulePolicy(q));
}

/** 그 판 — 없는 판은 null */
export async function loadRulePolicyAt(q: Q, ver: number): Promise<RulePolicy | null> {
  const r = await readRulePolicyAt(q, ver);
  return r === null ? null : toPolicy(r === 'base' ? null : r);
}

/** 판정 함수에 넘기는 지금 정책 */
export async function loadCheckPolicy(q: Q): Promise<CheckPolicy> {
  return checkPolicyOf(await loadRulePolicy(q));
}

/**
 * 검사 기록(check_ver)의 판 — 이미 낸 신청은 낸 때의 판으로 판정한다(05 §4-6).
 * null(기록 없음) · 0(검증 전)은 판이 아니므로 지금 판, exact = 그 판을 그대로 찾았는가.
 */
export async function checkPolicyAt(q: Q, ver: number | null | undefined): Promise<{ policy: CheckPolicy; exact: boolean }> {
  const at = ver ? await loadRulePolicyAt(q, ver) : null;
  return at ? { policy: checkPolicyOf(at), exact: true } : { policy: await loadCheckPolicy(q), exact: false };
}
