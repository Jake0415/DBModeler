// 검수 기준 읽기(T-P3-302) — worker에서 판정에 쓰는 정책은 모두 여기서 온다(apps/api rules-policy/policy-read와 같은 규칙 — 앱끼리 가져올 수 없다).
// 판정 세대(readJudgeGens)와 함께 쓰는 곳(판정 짓기 · 엑셀 검증)은 같은 REPEATABLE READ 트랜잭션에서 부른다.
import { readRulePolicy, readRulePolicyAt, type Db, type DbTx, type RulePolicyRow } from '@neodb/db';
import { checkPolicyOf, policyBodyFrom, type CheckPolicy } from '@neodb/domain';
import { policyOf, type RulePolicy } from '@neodb/rules';

type Q = Db | DbTx;
const toPolicy = (r: RulePolicyRow | null): RulePolicy => policyOf(r && { ...r, body: policyBodyFrom(r.body) });

/** 지금 판 — 저장한 적이 없으면 판 3(기본값) */
export const loadCheckPolicy = async (q: Q): Promise<CheckPolicy> => checkPolicyOf(toPolicy(await readRulePolicy(q)));

/** 그 판 — 없는 판은 null */
export async function loadRulePolicyAt(q: Q, ver: number): Promise<RulePolicy | null> {
  const r = await readRulePolicyAt(q, ver);
  return r === null ? null : toPolicy(r === 'base' ? null : r);
}

/** 검사 기록(check_ver)의 판 — null · 0은 판이 아니므로 지금 판 */
export async function checkPolicyAt(q: Q, ver: number | null | undefined): Promise<CheckPolicy> {
  const at = ver ? await loadRulePolicyAt(q, ver) : null;
  return at ? checkPolicyOf(at) : loadCheckPolicy(q);
}
