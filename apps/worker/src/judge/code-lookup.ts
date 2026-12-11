// 모델 컬럼의 코드 그룹(T-P3-902 · MD-32) — 모델 검증 입력(rules modelCheck opts.codes)과 역참조(judge_refs). 사전 범위는 API dict/code-groups loadCodeLookup과 같다
// (기관 공통 + 그 시스템 전용 — R-28. 앱끼리 가져올 수 없어 따로 둔다).
import { sql } from 'drizzle-orm';
import type { Db, DbTx, JudgeRefInput } from '@neodb/db';
import { attrCodeIdOf, judgeIdKey } from '@neodb/domain';
import type { CodeGroupLookup, ModelCheckModel } from '@neodb/rules';

type Q = Db | DbTx;
type Dom = { id: string; name: string };
const rowsOf = <T>(r: unknown) => (r as { rows: T[] }).rows;

const textOf = (o: object | undefined, k: string): string[] => {
  const v = o && Object.hasOwn(o, k) ? (o as Record<string, unknown>)[k] : null;
  return typeof v === 'string' && v ? [v] : [];
};
/** 살아 있는 엔터티(참조 제외)의 살아 있는 속성 중 코드 그룹을 연결한 것 */
const linkedAttrs = (model: ModelCheckModel) => model.entities.filter((e) => e.del == null && !e.ref).flatMap((e) => e.attrs.filter((a) => a.del == null && attrCodeIdOf(a)));

/** 이 모델이 연결한 코드 · 도메인 · 용어 중 그 시스템에서 볼 수 있는 것 — 연결이 하나도 없으면 읽지 않는다(수정 1 · 06) */
export async function loadCodeLookup(q: Q, systemCode: string, model: ModelCheckModel): Promise<CodeGroupLookup> {
  const linked = linkedAttrs(model);
  if (!linked.length) return { code: () => null, domain: () => null, term: () => null };
  const arr = (xs: readonly string[]) => sql`${sql.param([...new Set(xs)])}::text[]`;
  const codeIds = linked.map((a) => attrCodeIdOf(a)!), domKeys = linked.flatMap((a) => textOf(a, 'dom'));
  const termIds = linked.flatMap((a) => [...textOf(a, 'term'), ...textOf(model.extra?.attrs?.[a.id], 'term')]);
  const seen = (t: string) => sql`(${sql.raw(t)}.scope = 'common' or ${sql.raw(t)}.target_system = ${systemCode})`;
  const codes = new Map(rowsOf<NonNullable<ReturnType<CodeGroupLookup['code']>>>(await q.execute(sql`select c.id, c.name, c.status, c.domain_id as "domainId", m.name as "domainName"
    from dict.codes c left join dict.domains m on m.id = c.domain_id and ${seen('m')} where c.id = any(${arr(codeIds)}) and ${seen('c')}`)).map((c) => [c.id, c]));
  const doms = domKeys.length
    ? rowsOf<Dom>(await q.execute(sql`select d.id, d.name from dict.domains d where (d.id = any(${arr(domKeys)}) or d.name = any(${arr(domKeys)})) and ${seen('d')} order by d.status desc, d.id desc`)) : [];
  const byId = new Map(doms.map((d) => [d.id, d])), byName = new Map(doms.map((d) => [d.name, d]));
  const terms = new Map((termIds.length
    ? rowsOf<{ t: string; id: string | null; name: string | null }>(await q.execute(sql`select t.id as t, d.id, d.name from dict.terms t left join dict.domains d on d.id = t.domain_id and ${seen('d')} where t.id = any(${arr(termIds)}) and ${seen('t')}`)) : [])
    .map((x) => [x.t, x.id ? { id: x.id, name: x.name ?? x.id } : null]));
  return { code: (id) => codes.get(id) ?? null, domain: (x) => byId.get(x) ?? byName.get(x) ?? null, term: (id) => terms.get(id) ?? null };
}

/** 속성이 연결한 코드 그룹(`codeId` 칸)의 역참조 — 살아 있는 속성만. 열쇠(속성 id, 종류, 키)가 같은 줄은 처음 것만(rules judgeRefs와 같은 규칙), 이미 있는 줄은 빼고 돌려준다 */
export function attrCodeRefs(model: ModelCheckModel, have: readonly JudgeRefInput[]): JudgeRefInput[] {
  const k = (r: JudgeRefInput) => JSON.stringify([r.itemId, r.refKind, r.refKey]);
  const seen = new Set(have.map(k));
  return model.entities.filter((e) => e.del == null && !e.ref).flatMap((e) => e.attrs.filter((a) => a.del == null).flatMap((a): JudgeRefInput[] => {
    const id = attrCodeIdOf(a);
    if (!id) return [];
    const r: JudgeRefInput = { itemId: a.id, refKind: 'code', refKey: judgeIdKey(id), entId: e.id };
    return seen.has(k(r)) ? [] : (seen.add(k(r)), [r]);
  }));
}
