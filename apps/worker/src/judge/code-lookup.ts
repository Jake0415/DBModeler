// 모델 컬럼의 코드 그룹(T-P3-902 · MD-32) — 모델 검증 입력(rules modelCheck opts.codes)과 역참조(judge_refs). 사전 범위는 API dict/code-groups loadCodeLookup과 같다
// (기관 공통 + 그 시스템 전용 — R-28. 앱끼리 가져올 수 없어 따로 둔다).
import { sql } from 'drizzle-orm';
import type { Db, DbTx, JudgeRefInput } from '@neodb/db';
import { attrCodeIdOf, judgeIdKey } from '@neodb/domain';
import type { CodeGroupLookup, ModelCheckModel } from '@neodb/rules';

type Q = Db | DbTx;
type Dom = { id: string; name: string };
const rowsOf = <T>(r: unknown) => (r as { rows: T[] }).rows;

/** 그 시스템에서 볼 수 있는 코드 · 도메인 · 용어 전부 — 작업 하나에 한 번 */
export async function loadCodeLookup(q: Q, systemCode: string): Promise<CodeGroupLookup> {
  const seen = (t: string) => sql`(${sql.raw(t)}.scope = 'common' or ${sql.raw(t)}.target_system = ${systemCode})`;
  const codes = new Map(rowsOf<NonNullable<ReturnType<CodeGroupLookup['code']>>>(await q.execute(sql`select c.id, c.name, c.status, c.domain_id as "domainId", m.name as "domainName"
    from dict.codes c left join dict.domains m on m.id = c.domain_id and ${seen('m')} where ${seen('c')}`)).map((c) => [c.id, c]));
  const doms = rowsOf<Dom>(await q.execute(sql`select d.id, d.name from dict.domains d where ${seen('d')} order by d.status desc, d.id desc`));
  const byId = new Map(doms.map((d) => [d.id, d])), byName = new Map(doms.map((d) => [d.name, d]));
  const terms = new Map(rowsOf<{ t: string; d: string | null }>(await q.execute(sql`select t.id as t, t.domain_id as d from dict.terms t where ${seen('t')}`)).map((x) => [x.t, x.d ? byId.get(x.d) ?? null : null]));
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
