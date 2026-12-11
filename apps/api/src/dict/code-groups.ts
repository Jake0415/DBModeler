import { sql } from 'drizzle-orm';
import type { DbTx } from '@neodb/db';
import { attrCodeIdOf, type Actor } from '@neodb/domain';
import { codeGroupCandidates, visibleSystems, type CodeGroupLookup, type CodeGroupRow, type ModelCheckModel, type RulesCtx } from '@neodb/rules';
import type { Db } from '../common/db.provider.js';

/**
 * 모델 컬럼의 코드 그룹(T-P3-902 · MD-32) — 연결 후보와 모델 검증(opts.codes)이 보는 사전.
 * 기관 공통 + 그 시스템 전용만 읽는다: 남의 시스템 전용 코드 · 도메인 · 용어의 이름은 id를 적었어도 새지 않는다(R-28, domain-security와 같은 기준).
 */
type Q = Db | DbTx;
const rowsOf = <T>(r: unknown) => (r as { rows: T[] }).rows;
const arr = (xs: readonly string[]) => sql`${sql.param([...xs])}::text[]`;
/** 표 별칭 t의 행이 그 시스템에서 볼 수 있는 것인가 — sys가 null이면 기관 공통만 */
const seenBy = (t: string, sys: string | null) => sql`(${sql.raw(t)}.scope = 'common' or ${sql.raw(t)}.target_system = ${sys})`;

/* ---------- 열람 ---------- */

/** 이 사람에게 숨길 코드의 시스템(R-28) — 시스템 전용 코드는 그 시스템의 모델을 볼 수 있는 사람(model.view)만 본다. 보통(기관 범위)은 빈 목록 */
export async function hiddenCodeSystems(q: Q, ctx: RulesCtx, me: Actor | undefined): Promise<string[]> {
  const all = rowsOf<{ s: string }>(await q.execute(sql`select distinct target_system as s from dict.codes where scope = 'system'`)).map((x) => x.s);
  const seen = new Set(visibleSystems(ctx, me, 'model.view', all));
  return all.filter((s) => !seen.has(s));
}

/**
 * 이 코드들 가운데 이 사람이 볼 수 없는 것이 있나 — 사전 상세(dict.service detail)의 404와 같은 판정(시스템 전용이고 그 시스템을 볼 수 없음).
 * 신청이 ID로 원본을 읽기 전에 본다(A-1 · T-P3-055): 볼 수 없는 코드는 없는 코드와 같게 404.
 */
export async function hidesCode(q: Q, ctx: RulesCtx, me: Actor | undefined, ids: readonly string[]): Promise<boolean> {
  if (!ids.length) return false;
  const hide = await hiddenCodeSystems(q, ctx, me);
  if (!hide.length) return false;
  const [r] = rowsOf<{ n: number }>(await q.execute(sql`select count(*)::int as n from dict.codes where scope = 'system' and target_system = any(${arr(hide)}) and id = any(${arr(ids)})`));
  return Number(r?.n ?? 0) > 0;
}

/* ---------- 후보 ---------- */

export interface CodeGroupDto {
  id: string; name: string; abbr: string; src: 'common' | 'org'; scope: 'common' | 'system'; targetSystem: string | null;
  domain: { id: string; name: string } | null; valueCount: number; match: 'domain' | 'term' | 'other';
}

/** 연결 후보 — sys = 호출자가 볼 수 있는 시스템(아니면 null — 공통 코드만). 순서 · 거르기는 rules codeGroupCandidates */
export async function loadCodeGroups(q: Q, x: { sys: string | null; domain?: string; term?: string; q?: string }): Promise<CodeGroupDto[]> {
  const codes = rowsOf<CodeGroupRow & { src: 'common' | 'org'; valueCount: number }>(await q.execute(sql`
    select c.id, c.name, c.abbr, c.src, c.status, c.scope, c.target_system as "targetSystem", m.id as "domainId", m.name as "domainName",
      (select count(*)::int from dict.code_values v where v.code_id = c.id and v.status = 'active') as "valueCount"
    from dict.codes c left join dict.domains m on m.id = c.domain_id and ${seenBy('m', x.sys)}
    where c.status = 'active' and ${seenBy('c', x.sys)}`));
  let domainId: string | null = null, termCodeId: string | null = null;
  if (x.term) {
    const [t] = rowsOf<{ domain_id: string; code_id: string | null }>(await q.execute(sql`select t.domain_id, t.code_id from dict.terms t where t.id = ${x.term} and ${seenBy('t', x.sys)}`));
    domainId = t?.domain_id ?? null;
    termCodeId = t?.code_id ?? null;
  } else if (x.domain) {
    const [d] = rowsOf<{ id: string }>(await q.execute(sql`select d.id from dict.domains d where (d.id = ${x.domain} or d.name = ${x.domain}) and ${seenBy('d', x.sys)} order by d.id = ${x.domain} desc, d.status, d.id limit 1`));
    domainId = d?.id ?? null;
  }
  // 조건을 줬는데 사전에 없으면 ‘맞는 코드가 없는 것’ — 조건이 없을 때처럼 나머지를 모두 내지 않는다
  if ((x.term || x.domain) && !domainId) domainId = '-';
  return codeGroupCandidates(codes, { domainId, termCodeId, system: x.sys ?? '', q: x.q }).map((c): CodeGroupDto => ({
    id: c.id, name: c.name, abbr: c.abbr, src: c.src, scope: c.scope, targetSystem: c.targetSystem,
    domain: c.domainId ? { id: c.domainId, name: c.domainName ?? c.domainId } : null, valueCount: Number(c.valueCount), match: c.match,
  }));
}

/* ---------- 모델 검증 ---------- */

export interface CodeLookupRows {
  codes: ReadonlyArray<Pick<CodeGroupRow, 'id' | 'name' | 'status' | 'domainId' | 'domainName'>>;
  domains: ReadonlyArray<{ id: string; name: string }>;
  terms: ReadonlyArray<{ id: string; domainId: string | null; domainName: string | null }>;
}
/** 읽은 행 → rules CodeGroupLookup */
export function codeLookupOf(rows: CodeLookupRows): CodeGroupLookup {
  const codes = new Map(rows.codes.map((c) => [c.id, c]));
  const byName = new Map([...rows.domains].reverse().map((d) => [d.name, d]));
  const byId = new Map(rows.domains.map((d) => [d.id, d]));
  const terms = new Map(rows.terms.map((t) => [t.id, t.domainId ? { id: t.domainId, name: t.domainName ?? t.domainId } : null]));
  return { code: (id) => codes.get(id) ?? null, domain: (x) => byId.get(x) ?? byName.get(x) ?? null, term: (id) => terms.get(id) ?? null };
}

const ownStr = (o: object | undefined, k: string): string[] => {
  const v = o && Object.hasOwn(o, k) ? (o as Record<string, unknown>)[k] : null;
  return typeof v === 'string' && v ? [v] : [];
};

/** 이 모델이 연결한 코드 그룹을 검사할 사전 — 연결이 하나도 없으면 읽지 않는다. 범위는 그 영역의 시스템(사람마다 결과가 달라지지 않게) */
export async function loadCodeLookup(q: Q, areaId: string, model: ModelCheckModel): Promise<CodeGroupLookup> {
  const linked = model.entities.filter((e) => e.del == null && !e.ref).flatMap((e) => e.attrs.filter((a) => a.del == null && attrCodeIdOf(a)));
  if (!linked.length) return codeLookupOf({ codes: [], domains: [], terms: [] });
  const ids = [...new Set(linked.map((a) => attrCodeIdOf(a)!))];
  const doms = [...new Set(linked.flatMap((a) => ownStr(a, 'dom')))];
  const terms = [...new Set(linked.flatMap((a) => [...ownStr(a, 'term'), ...ownStr(model.extra?.attrs?.[a.id], 'term')]))];
  const [s] = rowsOf<{ system_code: string }>(await q.execute(sql`select system_code from catalog.areas where id = ${areaId}::uuid`));
  const sys = s?.system_code ?? null;
  return codeLookupOf({
    codes: rowsOf(await q.execute(sql`select c.id, c.name, c.status, c.domain_id as "domainId", m.name as "domainName"
      from dict.codes c left join dict.domains m on m.id = c.domain_id and ${seenBy('m', sys)} where c.id = any(${arr(ids)}) and ${seenBy('c', sys)}`)),
    domains: !doms.length ? [] : rowsOf(await q.execute(sql`select d.id, d.name from dict.domains d where (d.id = any(${arr(doms)}) or d.name = any(${arr(doms)})) and ${seenBy('d', sys)} order by d.status, d.id`)),
    terms: !terms.length ? [] : rowsOf(await q.execute(sql`select t.id, d.id as "domainId", d.name as "domainName"
      from dict.terms t left join dict.domains d on d.id = t.domain_id and ${seenBy('d', sys)} where t.id = any(${arr(terms)}) and ${seenBy('t', sys)}`)),
  });
}
