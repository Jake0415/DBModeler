/**
 * 공통표준 신청 전 참조 검사(T-P3-602a) — 고른 행이 모두 반영된 뒤의 사전에서 이름으로 가리키는 분류 · 그룹 · 도메인 · 코드와 용어의 구성 단어가 사용 중인지.
 * 반영(worker common-apply)이 같은 것을 다시 보고 되돌린다 — 여기서는 결재가 끝난 뒤에야 실패하지 않게 미리 막는다.
 */
import { sql } from 'drizzle-orm';
import type { CommonKind } from '@neodb/domain';
import { splitWords } from '@neodb/rules';
import { publicValues, rowsOf, type Q, type RowRow } from './common-editions.sql.js';

const REFS: Readonly<Record<CommonKind, ReadonlyArray<readonly [key: string, kind: string, label: string]>>> = {
  word: [['domainClass', 'class', '도메인분류']],
  domain: [['domainClass', 'class', '도메인분류'], ['group', 'group', '도메인그룹']],
  code: [['domain', 'domain', '도메인']],
  term: [['domain', 'domain', '도메인'], ['code', 'code', '행정표준코드']],
};

export async function refProblems(q: Q, rows: readonly RowRow[]): Promise<Array<{ key: string; name: string; msg: string }>> {
  const gone = new Set(rows.filter((r) => r.change === 'retire').map((r) => `${r.kind}:${r.itemId}`));
  const names = new Map<string, Set<string>>();
  const put = (kind: string, name: string) => { const s = names.get(kind); if (s) s.add(name); else names.set(kind, new Set([name])); };
  for (const x of rowsOf<{ kind: string; id: string; name: string }>(await q.execute(sql`select 'word' as kind, id, name from dict.words where status = 'active'
    union all select 'domain', id, name from dict.domains where status = 'active' union all select 'code', id, name from dict.codes where status = 'active'
    union all select 'class', id, name from dict.domain_classes where status = 'active' union all select 'group', id, name from dict.domain_groups where status = 'active'`))) if (!gone.has(`${x.kind}:${x.id}`)) put(x.kind, x.name);
  const after = (r: RowRow): Record<string, unknown> =>
    r.change === 'change' ? Object.fromEntries(Object.entries(r.fields as Record<string, { after: unknown }>).map(([k, f]) => [k, f.after])) : publicValues(r.values);
  const live = rows.filter((r) => r.change !== 'retire').map((r) => ({ r, a: after(r) }));
  for (const { r, a } of live) if (r.change === 'add' || a.status === 'active') put(r.kind, r.name);

  const out: Array<{ key: string; name: string; msg: string }> = [];
  for (const { r, a } of live) {
    for (const [key, kind, label] of REFS[r.kind]) {
      const v = a[key];
      if (typeof v === 'string' && v && !names.get(kind)?.has(v)) out.push({ key: r.key, name: r.name, msg: `${label} '${v}'이(가) 사전에 없거나 사용 중지됨` });
    }
    if (r.kind === 'term' && (r.change === 'add' || typeof a.abbr === 'string') && !splitWords(r.name, (w) => names.get('word')?.has(w) === true)) {
      out.push({ key: r.key, name: r.name, msg: '구성 단어가 사전에 없거나 사용 중지됨' });
    }
  }
  return out;
}
