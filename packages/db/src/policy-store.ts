import { desc, eq, sql } from 'drizzle-orm';
import type { DbTx } from './audit.js';
import type { Db } from './index.js';
import { POLICY_BASE_VER_DB, rulePolicies } from './schema-policy.js';

/** 검수 기준 판 저장 도우미(T-P3-301). 본문 모양 · 차이 계산은 @neodb/domain · rules 몫 — 여기서는 저장한 그대로 돌려준다(읽는 쪽이 policyBodyFrom) */
type Q = Db | DbTx;
/** @neodb/rules RulePolicy에서 body만 저장한 그대로인 모양 */
export interface RulePolicyRow { ver: number; at: string; by: { id: string; name: string }; body: Record<string, unknown> }
const toRow = (r: typeof rulePolicies.$inferSelect): RulePolicyRow => ({ ver: r.ver, at: r.createdAt.toISOString(), by: { id: r.createdBy, name: r.createdByName }, body: r.body });

/**
 * 지금 판 — 저장한 적이 없으면 null(= 판 3, rules policyOf(null)).
 * 판정과 함께 쓸 때는 판정 세대(readJudgeGens)와 같은 트랜잭션 스냅샷에서 읽는다 — 따로 읽으면 새 세대에 옛 기준으로 판정한 결과가 저장될 수 있다.
 */
export async function readRulePolicy(db: Q): Promise<RulePolicyRow | null> {
  const [r] = await db.select().from(rulePolicies).orderBy(desc(rulePolicies.ver)).limit(1);
  return r ? toRow(r) : null;
}

/** 그 판 — 기본 판(3)은 null이 아니라 'base', 없는 판은 null */
export async function readRulePolicyAt(db: Q, ver: number): Promise<RulePolicyRow | 'base' | null> {
  if (ver === POLICY_BASE_VER_DB) return 'base';
  const [r] = await db.select().from(rulePolicies).where(eq(rulePolicies.ver, ver)).limit(1);
  return r ? toRow(r) : null;
}

export interface SaveRulePolicyInput {
  /** 화면이 고치기 시작한 판(If-Match) */
  expectVer: number;
  body: Record<string, unknown>;
  changes: ReadonlyArray<{ k: string; f: string; label: string; from: string; to: string }>;
  what: string;
  why: string;
  by: string;
  byName: string;
}
export type SaveRulePolicyOutcome = { ok: true; ver: number; at: string } | { ok: false; ver: number };

/**
 * 새 판 저장 — 부르는 쪽 트랜잭션 안에서(감사와 함께 커밋). 자문 잠금으로 저장끼리 차례로 세운 뒤 지금 판이 expectVer일 때만 넣는다.
 * ok: false면 아무것도 바꾸지 않았다(ver = 지금 판 → 409 CONFLICT_STALE_REVISION). READ COMMITTED에서 부른다(잠금 뒤의 최신을 보게).
 */
export async function saveRulePolicy(tx: DbTx, x: SaveRulePolicyInput): Promise<SaveRulePolicyOutcome> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('policy.rules'))`);
  const now = (await readRulePolicy(tx))?.ver ?? POLICY_BASE_VER_DB;
  if (now !== x.expectVer) return { ok: false, ver: now };
  const [r] = await tx
    .insert(rulePolicies)
    .values({ ver: now + 1, body: x.body, changes: [...x.changes], what: x.what, why: x.why, createdBy: x.by, createdByName: x.byName })
    .returning({ ver: rulePolicies.ver, at: rulePolicies.createdAt });
  return { ok: true, ver: r!.ver, at: r!.at.toISOString() };
}
