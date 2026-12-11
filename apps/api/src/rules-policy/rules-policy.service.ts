import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, inArray, lt, or, sql } from 'drizzle-orm';
import { insertAudit, saveRulePolicy, schema, type DbTx } from '@neodb/db';
import {
  INT4_MAX, POLICY_AUDIT_ACTS, POLICY_AUDIT_TARGET, POLICY_BASE_VER, POLICY_LIMITS, checkPolicyDecideBody, checkPolicyImpactBody, checkPolicyProposalBody, checkPolicySaveBody, policyBodyFrom, policyProposalNo,
  type Actor, type AuditValues, type PolicyBody, type PolicyConflictReason, type PolicyProposalState, type PolicyRuleKind,
} from '@neodb/domain';
import {
  POL_FIELD_NAME, POL_KIND_NAME, canUser, policyBodyHash, policyChangeSummary, policyChanges, policyConflicts, policyNeedsAck, type PermId, type PolicyChange, type PolicyConflict, type RulePolicy,
} from '@neodb/rules';
import { baseCtx } from '../auth/guards.js';
import { DB, type Db } from '../common/db.provider.js';
import { fail } from '../common/errors.js';
import { badInput, encodePos, parseIfMatchInt, parsePage } from '../dict/page-input.js';
import { freshMe, freshWriter, type WriteOrigin } from '../dict-batch/dict-batch.sql.js';
import { loadRulePolicy, loadRulePolicyAt } from './policy-read.js';

/** 영향 미리보기 작업 깨우기 — worker judge/rules-impact.ts가 LISTEN한다(같은 이름) */
export const RULE_IMPACT_CHANNEL = 'neodb_rule_impact';
/** 저장끼리 차례로 세우는 잠금 — @neodb/db saveRulePolicy · DB 트리거 rule_policies_seq와 같은 열쇠 */
const POLICY_LOCK = 'policy.rules';
const BASE_WHAT = '기본 검수 기준';
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const NUL = String.fromCharCode(0);

const RP = schema.rulePolicies, RI = schema.ruleImpacts, PP = schema.ruleProposals, U = schema.users;
type Q = Db | DbTx;
export interface PersonDto { id: string; name: string | null }
export interface RulePolicyDto { ver: number; at: string | null; by: PersonDto | null; body: PolicyBody }
export interface RulePolicyVersionDto { ver: number; at: string | null; by: PersonDto | null; what: string; why: string; changes: PolicyChange[]; current: boolean }
/** 영향 결과(조각 PolicyImpactResult)에서 저장 판정에 쓰는 칸 — 나머지는 worker가 쓴 그대로 싣는다 */
type ImpactResult = Record<string, unknown> & { dict: { block: number }; attrs: { block: number } };
export interface PolicyImpactDto {
  id: string; baseVer: number; state: 'queued' | 'running' | 'done' | 'failed'; createdAt: string; doneAt: string | null;
  changes: PolicyChange[]; conflicts: PolicyConflict[]; needsAck: boolean | null; result: ImpactResult | null; errorCode: string | null;
}
export interface PolicyProposalDto {
  id: number; no: string; rev: number; k: PolicyRuleKind; f: string; label: string; baseVer: number; want: string; why: string; state: PolicyProposalState;
  by: PersonDto; at: string; doneBy: PersonDto | null; doneAt: string | null;
}

type Check<T> = { ok: true; value: T } | { ok: false; field: string };
const hasNul = (v: unknown): boolean => (typeof v === 'string' ? v.includes(NUL) : !!v && typeof v === 'object' && Object.values(v).some(hasNul));
/** 요청 본문 — 객체가 아니면 400 VALIDATION_MALFORMED, 칸이 틀리면 400 VALIDATION_FORMAT(field) */
function parsed<T>(raw: unknown, check: (v: unknown) => Check<T>): T {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw fail('VALIDATION_MALFORMED');
  const c = check(raw);
  if (!c.ok) throw badInput(c.field, '검수 기준');
  if (hasNul(raw)) throw badInput('body', '검수 기준');
  return c.value;
}
const state = (reason: PolicyConflictReason, more: Record<string, unknown> = {}) => fail('CONFLICT_STATE', { action: '처리' }, { detail: { reason, ...more } });
const needsAckOf = (changes: readonly PolicyChange[], r: ImpactResult): boolean => policyNeedsAck(changes, { dictBlock: r.dict.block, attrs: r.attrs.block });

/** 지금 계정의 이름 — 지워진 계정은 맵에 없다 */
async function personsOf(q: Q, ids: ReadonlyArray<string | null | undefined>): Promise<(id: string) => PersonDto> {
  const want = [...new Set(ids.filter((x): x is string => !!x))];
  const names = new Map(want.length ? (await q.select({ id: U.id, name: U.name }).from(U).where(inArray(U.id, want))).map((u) => [u.id, u.name]) : []);
  return (id) => ({ id, name: names.get(id) ?? null });
}
const policyDto = (p: RulePolicy, person: (id: string) => PersonDto): RulePolicyDto => ({ ver: p.ver, at: p.at, by: p.by && person(p.by.id), body: p.body });

/**
 * 검수 기준(T-P3-302 · SC-43) — 계약 조각 rules.openapi.json. 보기 dict.view, 고치기 rules.edit(가드 + 지금 DB로 재검사).
 * 저장 차례: 권한 → 본문(400) → If-Match(409 CONFLICT_STALE_REVISION) → 상태(409 CONFLICT_STATE). 판 · 감사는 한 트랜잭션이고,
 * 판정 세대 policy는 DB 트리거(0030 judge_touch)가 같은 트랜잭션에서 올린다 — worker 훑기가 모든 모델을 다시 판정한다.
 */
@Injectable()
export class RulesPolicyService {
  constructor(@Inject(DB) private readonly db: Db) {}

  private guard(actor: Actor, perm: PermId): void {
    if (!canUser(baseCtx(), actor, perm)) throw fail('FORBIDDEN');
  }

  private async audit(tx: DbTx, me: Actor, origin: WriteOrigin, a: { act: string; why: string; before?: AuditValues; after: AuditValues }): Promise<void> {
    try {
      await insertAudit(tx, { actor: { id: me.id, name: me.name }, ip: origin.ip, kind: 'admin', act: a.act, target: POLICY_AUDIT_TARGET, why: a.why, sysCode: null, before: a.before ?? null, after: a.after });
    } catch {
      throw fail('SERVER_AUDIT_FAILED', { verb: a.act });
    }
  }

  /* ---------- 조회 ---------- */

  async get(actor: Actor): Promise<RulePolicyDto> {
    this.guard(actor, 'dict.view');
    const p = await loadRulePolicy(this.db);
    return policyDto(p, await personsOf(this.db, [p.by?.id]));
  }

  async getVersion(actor: Actor, rawVer: string): Promise<RulePolicyDto> {
    this.guard(actor, 'dict.view');
    if (!/^\d{1,10}$/.test(rawVer) || Number(rawVer) < POLICY_BASE_VER || Number(rawVer) > INT4_MAX) throw badInput('ver', '검수 기준 판');
    const p = await loadRulePolicyAt(this.db, Number(rawVer));
    if (!p) throw fail('NOT_FOUND');
    return policyDto(p, await personsOf(this.db, [p.by?.id]));
  }

  async listVersions(actor: Actor, q: Record<string, unknown>): Promise<{ items: RulePolicyVersionDto[]; nextCursor: string | null }> {
    this.guard(actor, 'dict.view');
    const { limit, pos } = parsePage(q);
    const now = (await loadRulePolicy(this.db)).ver;
    const rows = await this.db.select({ ver: RP.ver, at: RP.createdAt, by: RP.createdBy, what: RP.what, why: RP.why, changes: RP.changes }).from(RP)
      .where(pos === null ? undefined : lt(RP.ver, pos)).orderBy(desc(RP.ver)).limit(limit + 1);
    const person = await personsOf(this.db, rows.map((r) => r.by));
    const all: RulePolicyVersionDto[] = rows.map((r) => ({ ver: r.ver, at: r.at.toISOString(), by: person(r.by), what: r.what, why: r.why, changes: r.changes as PolicyChange[], current: r.ver === now }));
    // 마지막 줄은 늘 기본 판
    if (pos === null || pos > POLICY_BASE_VER) all.push({ ver: POLICY_BASE_VER, at: null, by: null, what: BASE_WHAT, why: '', changes: [], current: now === POLICY_BASE_VER });
    const items = all.slice(0, limit);
    return { items, nextCursor: all.length > limit ? encodePos(items.at(-1)!.ver) : null };
  }

  /* ---------- 저장 ---------- */

  async save(actor: Actor, ifMatch: string | undefined, raw: unknown, origin: WriteOrigin): Promise<{ policy: RulePolicyDto; what: string; changes: PolicyChange[] }> {
    this.guard(actor, 'rules.edit');
    const input = parsed(raw, checkPolicySaveBody);
    const expectVer = parseIfMatchInt(ifMatch);
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${POLICY_LOCK}))`);
      const { me } = await freshWriter(tx, actor, origin, ['rules.edit']);
      const now = await loadRulePolicy(tx);
      if (now.ver !== expectVer) throw fail('CONFLICT_STALE_REVISION', undefined, { detail: { ver: now.ver } });
      const conflicts = policyConflicts(input.body);
      if (conflicts.some((c) => c.lvl === 'block')) throw state('conflicts', { conflicts: conflicts.filter((c) => c.lvl === 'block') });
      const changes = policyChanges(now.body, input.body);
      if (!changes.length) throw state('same');
      // 내가 만든 · 같은 판과 견준 · 같은 본문의 · 끝난 미리보기만
      const [seen] = await tx.select({ result: RI.result }).from(RI)
        .where(and(eq(RI.id, input.impactId), eq(RI.createdBy, me.id), eq(RI.baseVer, now.ver), eq(RI.bodyHash, policyBodyHash(input.body)), eq(RI.state, 'done')));
      if (!seen?.result) throw state('impact');
      if (needsAckOf(changes, seen.result as ImpactResult) && !input.ack) throw state('ack');

      const what = policyChangeSummary(changes);
      const r = await saveRulePolicy(tx, { expectVer, body: input.body as unknown as Record<string, unknown>, changes, what, why: input.why, by: me.id, byName: me.name });
      if (!r.ok) throw fail('CONFLICT_STALE_REVISION', undefined, { detail: { ver: r.ver } });
      await this.audit(tx, me, origin, {
        act: POLICY_AUDIT_ACTS.save(r.ver), why: input.why ? `${what} — ${input.why}` : what, before: { ver: now.ver },
        after: { ver: r.ver, changes: changes.map((c) => `${c.label}: ${c.from} → ${c.to}`).join(' · ').slice(0, 2000) },
      });
      return { policy: { ver: r.ver, at: r.at, by: { id: me.id, name: me.name }, body: input.body }, what, changes };
    });
  }

  /* ---------- 저장 전 영향 ---------- */

  /** 멱등 키 차지 · 재생 전 — 권한을 잃은 사람에게 저장된 응답을 다시 주지 않는다 */
  async assertEditor(actor: Actor): Promise<void> {
    await freshMe(this.db, actor, ['rules.edit']);
  }
  /** 같은 것 — 변경 제안(로그인한 모두) */
  async assertViewer(actor: Actor): Promise<void> {
    await freshMe(this.db, actor, ['dict.view']);
  }

  async startImpact(actor: Actor, raw: unknown, origin: WriteOrigin): Promise<PolicyImpactDto> {
    this.guard(actor, 'rules.edit');
    const { body } = parsed(raw, checkPolicyImpactBody);
    return this.db.transaction(async (tx) => {
      const { me } = await freshWriter(tx, actor, origin, ['rules.edit']);
      const now = await loadRulePolicy(tx);
      await tx.delete(RI).where(lt(RI.createdAt, sql`now() - interval '1 day'`));
      const [row] = await tx.insert(RI).values({ baseVer: now.ver, body: body as unknown as Record<string, unknown>, bodyHash: policyBodyHash(body), createdBy: me.id }).returning();
      // 알림은 커밋될 때 나간다
      await tx.execute(sql`select pg_notify(${RULE_IMPACT_CHANNEL}, ${row!.id})`);
      return this.impactDto(row!, now.body);
    });
  }

  async getImpact(actor: Actor, id: string): Promise<PolicyImpactDto> {
    this.guard(actor, 'rules.edit');
    if (!UUID.test(id)) throw badInput('id');
    const { me } = await freshMe(this.db, actor, ['rules.edit']);
    const [row] = await this.db.select().from(RI).where(and(eq(RI.id, id), eq(RI.createdBy, me.id)));
    const base = row && (await loadRulePolicyAt(this.db, row.baseVer));
    if (!base) throw fail('NOT_FOUND');
    return this.impactDto(row, base.body);
  }

  private impactDto(row: typeof RI.$inferSelect, base: PolicyBody): PolicyImpactDto {
    const body = policyBodyFrom(row.body), changes = policyChanges(base, body), result = row.result as ImpactResult | null;
    return {
      id: row.id, baseVer: row.baseVer, state: row.state, createdAt: row.createdAt.toISOString(), doneAt: row.doneAt?.toISOString() ?? null,
      changes, conflicts: policyConflicts(body), needsAck: result && needsAckOf(changes, result), result, errorCode: row.errorCode,
    };
  }

  /* ---------- 변경 제안 ---------- */

  async listProposals(actor: Actor): Promise<{ items: PolicyProposalDto[] }> {
    this.guard(actor, 'dict.view');
    const { me } = await freshMe(this.db, actor, ['dict.view']);
    const mine = eq(PP.createdBy, me.id);
    const rows = await this.db.select().from(PP).where(canUser(baseCtx(), me, 'rules.edit') ? or(eq(PP.state, 'open'), mine) : mine).orderBy(desc(PP.id)).limit(POLICY_LIMITS.limitMax);
    return { items: await this.proposalDtos(this.db, rows) };
  }

  async propose(actor: Actor, raw: unknown, origin: WriteOrigin): Promise<PolicyProposalDto> {
    this.guard(actor, 'dict.view');
    const p = parsed(raw, checkPolicyProposalBody);
    return this.db.transaction(async (tx) => {
      const { me } = await freshWriter(tx, actor, origin, ['dict.view']);
      const now = await loadRulePolicy(tx);
      const [row] = await tx.insert(PP).values({ ...p, baseVer: now.ver, createdBy: me.id, createdByName: me.name }).returning();
      const [dto] = await this.proposalDtos(tx, [row!]);
      await this.audit(tx, me, origin, { act: POLICY_AUDIT_ACTS.propose, why: p.why, after: { no: dto!.no, rule: dto!.label, want: p.want } });
      return dto!;
    });
  }

  async decideProposal(actor: Actor, rawId: string, ifMatch: string | undefined, raw: unknown, origin: WriteOrigin): Promise<PolicyProposalDto> {
    this.guard(actor, 'rules.edit');
    const input = parsed(raw, checkPolicyDecideBody);
    const rev = parseIfMatchInt(ifMatch);
    if (!/^[1-9]\d{0,14}$/.test(rawId)) throw badInput('id');
    return this.db.transaction(async (tx) => {
      const [cur] = await tx.select().from(PP).where(eq(PP.id, Number(rawId))).for('update');
      const { me } = await freshWriter(tx, actor, origin, ['rules.edit']);
      if (!cur) throw fail('NOT_FOUND');
      if (cur.rev !== rev) throw fail('CONFLICT_STALE_REVISION', undefined, { detail: { rev: cur.rev } });
      if (cur.state !== 'open') throw state('decided');
      const [row] = await tx.update(PP).set({ state: input.state, rev: cur.rev + 1, doneAt: sql`now()`, doneBy: me.id, doneByName: me.name }).where(eq(PP.id, cur.id)).returning();
      const [dto] = await this.proposalDtos(tx, [row!]);
      await this.audit(tx, me, origin, { act: POLICY_AUDIT_ACTS.decide(input.state), why: cur.why, before: { state: 'open' }, after: { no: dto!.no, rule: dto!.label, want: cur.want, state: input.state } });
      return dto!;
    });
  }

  private async proposalDtos(q: Q, rows: ReadonlyArray<typeof PP.$inferSelect>): Promise<PolicyProposalDto[]> {
    const person = await personsOf(q, rows.flatMap((r) => [r.createdBy, r.doneBy]));
    return rows.map((r) => ({
      id: r.id, no: policyProposalNo(r.id), rev: r.rev, k: r.k, f: r.f, label: `${POL_KIND_NAME[r.k]} · ${POL_FIELD_NAME[r.k][r.f] ?? r.f}`, baseVer: r.baseVer, want: r.want, why: r.why, state: r.state,
      by: person(r.createdBy), at: r.createdAt.toISOString(), doneBy: r.doneBy === null ? null : person(r.doneBy), doneAt: r.doneAt?.toISOString() ?? null,
    }));
  }
}
