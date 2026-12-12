/**
 * 공통표준 신청 전 참조 검사(T-P3-602a) — 고른 행이 모두 반영된 뒤의 사전에서 이름으로 가리키는 분류 · 그룹 · 도메인 · 코드와 용어의 구성 단어가 사용 중인지.
 * 다른 문서에서 승인 대기 중인 신규 항목은 checkItem과 같게 — 구성 단어 · 단어의 분류 · 용어의 코드는 접수하고(반영 때 다시 본다), 용어 · 코드의 도메인과 도메인의 분류는 막는다.
 * 반영(worker common-apply)이 같은 것을 다시 보고 되돌린다 — 여기서는 결재가 끝난 뒤에야 실패하지 않게 미리 막는다.
 */
import { sql } from 'drizzle-orm';
import { APPR_REVIEW_STEPS, type CommonKind } from '@neodb/domain';
import { splitWords } from '@neodb/rules';
import { publicValues, rowsOf, tarr, type Q, type RowRow } from './common-editions.sql.js';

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

  // 다른 문서에서 승인 대기 중인 신규 단어 · 분류 · 코드(공통표준 신청은 하나뿐이라 여기 걸리는 것은 모두 다른 문서)
  const waiting = new Set(rowsOf<{ kind: string; name: string }>(await q.execute(sql`select i.kind, i.name from appr.doc_items i join appr.documents d on d.id = i.doc_id
    where d.type = 'dict' and d.step = any(${tarr(APPR_REVIEW_STEPS)}) and i.status <> 'rejected' and i.op = 'add' and i.kind in ('word', 'class', 'code')`)).map((x) => `${x.kind}:${x.name}`));
  const pendingOk = (r: RowRow, kind: string, name: string) => ((r.kind === 'word' && kind === 'class') || (r.kind === 'term' && kind === 'code')) && waiting.has(`${kind}:${name}`);

  const out: Array<{ key: string; name: string; msg: string }> = [];
  for (const { r, a } of live) {
    for (const [key, kind, label] of REFS[r.kind]) {
      const v = a[key];
      if (typeof v === 'string' && v && !names.get(kind)?.has(v) && !pendingOk(r, kind, v)) out.push({ key: r.key, name: r.name, msg: `${label} '${v}'이(가) 사전에 없거나 사용 중지됨` });
    }
    if (r.kind === 'term' && (r.change === 'add' || typeof a.abbr === 'string') && !splitWords(r.name, (w) => names.get('word')?.has(w) === true || waiting.has(`word:${w}`))) {
      out.push({ key: r.key, name: r.name, msg: '구성 단어가 사전에 없거나 사용 중지됨' });
    }
  }
  out.push(...(await retireInUse(q, rows, live)));
  return out;
}

/**
 * 같은 묶음에서 폐기하는 단어 · 도메인을 계속 쓰는 공통 용어(F-1225) — 묶음에 없는(바뀌지 않은) 용어와, 설명처럼 다른 칸만 바뀌어 도메인 · 구성 단어가 그대로인 용어.
 * 반영이 끝난 뒤 사용 중지 단어 · 도메인을 가리키는 용어가 남지 않게 신청 때 막는다. 같은 묶음에서 그 용어도 폐기하거나, 도메인(domain) · 영문약어(abbr — 구성 단어를 다시 나눔)를 바꾸면 통과.
 * 문제는 폐기 행에 단다(바뀌지 않은 용어는 묶음 행이 없다).
 */
async function retireInUse(q: Q, rows: readonly RowRow[], live: ReadonlyArray<{ r: RowRow; a: Record<string, unknown> }>): Promise<Array<{ key: string; name: string; msg: string }>> {
  const ret = (kind: CommonKind) => rows.filter((r) => r.change === 'retire' && r.kind === kind && r.itemId);
  const words = ret('word'), domains = ret('domain');
  if (!words.length && !domains.length) return [];
  const goneTerms = new Set(rows.filter((r) => r.change === 'retire' && r.kind === 'term').map((r) => r.itemId));
  const changed = new Map(live.filter(({ r }) => r.kind === 'term' && r.change === 'change' && r.itemId).map(({ r, a }) => [r.itemId!, a]));
  const terms = rowsOf<{ id: string; name: string; domain_id: string | null; word_ids: string[] }>(await q.execute(sql`
    select id, name, domain_id, word_ids from dict.terms where src = 'common' and status = 'active'
      and (domain_id = any(${tarr(domains.map((r) => r.itemId!))}) or word_ids && ${tarr(words.map((r) => r.itemId!))}) order by name, id`));
  const out: Array<{ key: string; name: string; msg: string }> = [];
  for (const t of terms) {
    if (goneTerms.has(t.id)) continue;
    const a = changed.get(t.id);
    for (const d of domains) {
      if (t.domain_id === d.itemId && typeof a?.domain !== 'string') out.push({ key: d.key, name: d.name, msg: `용어 '${t.name}'이(가) 이 도메인을 쓰고 있어 폐기할 수 없음 — 용어도 폐기하거나 도메인을 바꾸세요` });
    }
    for (const w of words) {
      if (t.word_ids.includes(w.itemId!) && typeof a?.abbr !== 'string') out.push({ key: w.key, name: w.name, msg: `용어 '${t.name}'이(가) 이 단어로 구성돼 폐기할 수 없음 — 용어도 폐기하거나 고치세요` });
    }
  }
  return out;
}
