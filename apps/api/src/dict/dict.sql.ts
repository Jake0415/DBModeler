import { DICT_KINDS, type DictKind } from '@neodb/domain';
import { escapeLike, type SearchMatch } from '@neodb/rules';
import type { DictSearchQuery } from './dict.query.js';

/**
 * 사전 검색 SQL(T-P2-102) — 규칙(planSearch · planPage) 계획을 packages/db dict-search-perf.integration.ts의 참고 SQL(searchSql)과
 * 같은 구조로 옮긴다: 5개 표 UNION ALL(종류 필터 = 표 고르기 · 출처 필터 = src 조건) + 목록 + 상한 건수를 한 문장으로.
 * 열 이름 · 비교 연산은 계획이 준 것만(name · abbr · chosung · search_extra / like · ilike) — 값은 모두 자리표시($n).
 */

/** 종류 → 표(dict 스키마) · 도메인 연결 열(용어 · 코드만) */
export const KIND_TABLE: Record<DictKind, { table: string; domainCol: string | null }> = {
  word: { table: 'words', domainCol: null },
  domain: { table: 'domains', domainCol: null },
  term: { table: 'terms', domainCol: 'domain_id' },
  'entity-term': { table: 'entity_terms', domainCol: null },
  code: { table: 'codes', domainCol: 'domain_id' },
};

const COLS = new Set(['name', 'abbr', 'chosung', 'search_extra']);
const OPS = new Set(['like', 'ilike']);

export interface SqlText { text: string; values: unknown[] }

/** 자리표시 — 같은 값은 같은 번호(참고 SQL과 같음) */
function binder() {
  const values: unknown[] = [];
  const ph = (v: unknown): string => {
    const i = values.indexOf(v);
    if (i >= 0) return `$${i + 1}`;
    values.push(v);
    return `$${values.length}`;
  };
  return { values, ph };
}

/** 열 비교 하나 — 계획이 준 열 · 연산만 받는다(그 밖이면 프로그램 오류) */
function matchSql(m: SearchMatch, ph: (v: unknown) => string): string {
  if (!COLS.has(m.col) || !OPS.has(m.op)) throw new Error(`검색 계획의 열 · 연산이 아닙니다: ${m.col} ${m.op}`);
  return `${m.col} ${m.op} ${ph(m.pattern)}`;
}

/**
 * 순위(목업 dictionary.html 292 ~ 293줄, F-298 · D-032) — 0 금칙어로 맞음 → 1 이름 · 영문약어 정확 → 2 앞부분 → 3 부분. 같은 순위는 이름 길이 · 이름 · id.
 * 기준 글자 = 붙여 쓴 검색어(planSearch anyOf[0]의 단어). 초성만이면 초성 열로 정확 · 앞부분을 본다.
 * 금칙어 = 금칙어 하나가 검색어를 품고(공백을 지우고 · 대소문자 무시 — search_extra와 같은 비교) 이름 · 약어로는 맞지 않을 때(목업 match1: 이름 · 약어가 먼저).
 * 2글자 이하(앞부분 일치) 검색은 이름 · 약어로만 찾으므로 금칙어 순위가 없다(목업 isShort).
 */
export function rankSql(q: DictSearchQuery, ph: (v: unknown) => string, h = 'h'): string {
  if (q.plan.mode === 'all') return '0';
  const first = q.plan.anyOf[0]![0]!;
  const word = first.word;
  const chosungOnly = first.any.length === 1 && first.any[0]!.col === 'chosung';
  const pre = `${escapeLike(word)}%`;
  if (chosungOnly) return `case when ${h}.chosung = ${ph(word)} then 1 when ${h}.chosung like ${ph(pre)} then 2 else 3 end`;
  const up = word.toUpperCase();
  const exact = `${h}.name = ${ph(word)} or ${h}.abbr = ${ph(up)}`;
  const prefix = `${h}.name like ${ph(pre)} or ${h}.abbr like ${ph(`${escapeLike(up)}%`)}`;
  if (q.plan.mode === 'prefix') return `case when ${exact} then 1 when ${prefix} then 2 else 3 end`;
  const sub = `%${escapeLike(word.replace(/\s+/g, ''))}%`;
  const forbidden = `exists (select 1 from unnest(${h}.forbidden) f where replace(f, ' ', '') ilike ${ph(sub)}) and not (${h}.name ilike ${ph(sub)} or ${h}.abbr ilike ${ph(sub)})`;
  return `case when ${forbidden} then 0 when ${exact} then 1 when ${prefix} then 2 else 3 end`;
}

const kindsOf = (q: DictSearchQuery): readonly DictKind[] => (q.kind === 'all' ? DICT_KINDS : [q.kind]);

/** 표 하나의 행 — 목록 칸 + 순위에 쓰는 칸(초성 · 금칙어) */
function selectOf(kind: DictKind, where: string[]): string {
  const { table, domainCol } = KIND_TABLE[kind];
  const w = where.length ? ` where ${where.join(' and ')}` : '';
  return `select '${kind}'::text as kind, id, src, status, name, abbr, chosung, forbidden, ${domainCol ?? 'null::text'} as domain_id, description, ver from dict.${table}${w}`;
}

/** 목록 행 JSON — 도메인 이름은 한 쪽 행에만 붙인다(전체 결과에 조인하지 않는다) */
const pageRows = (inner: string, order: string) =>
  `coalesce((select json_agg(json_build_object('id', x.id, 'kind', x.kind, 'src', x.src, 'status', x.status, 'name', x.name, 'abbr', x.abbr,
    'domainName', d.name, 'description', x.description, 'ver', x.ver) order by ${order}) from (${inner}) x left join dict.domains d on d.id = x.domain_id), '[]'::json)`;

/**
 * 검색 질의 한 문장 — 결과 열: counted(정수) · rows(JSON 배열).
 * - 빈 검색: 정확한 건수(상한 없음) + 이름 · id 순 한 쪽(OFFSET 또는 키셋 (name, id) > 커서). 한 쪽은 limit + 1건(다음 쪽 있음 판정).
 *   표마다 (name, id) 색인(*_sort)이 있어 UNION ALL + ORDER BY + LIMIT이 병합 정렬로 끝난다.
 * - 검색어: hits(5개 표 UNION ALL — 계획의 OR/AND 조건) → 건수는 (상한 + 1)건까지만 · 한 쪽은 순위 순 OFFSET(총건수 상한 안 — 그 뒤는 빈 쪽).
 */
export function buildSearchSql(q: DictSearchQuery): SqlText {
  const { values, ph } = binder();
  const srcCond = q.src === 'all' ? [] : [`src = ${ph(q.src)}`];
  const kinds = kindsOf(q);
  if (q.plan.mode === 'all') {
    const count = kinds.map((k) => `select 1 from dict.${KIND_TABLE[k].table}${srcCond.length ? ` where ${srcCond.join(' and ')}` : ''}`).join(' union all ');
    const keyset = q.page.kind === 'keyset' ? [`(name, id) > (${ph(q.page.after.name)}, ${ph(q.page.after.id)})`] : [];
    const union = kinds.map((k) => selectOf(k, [...srcCond, ...keyset])).join(' union all ');
    const offset = q.page.kind === 'offset' ? ` offset ${ph(q.page.offset)}` : '';
    const inner = `${union} order by name, id${offset} limit ${ph(q.page.limit + 1)}`;
    return { text: `select (select count(*)::int from (${count}) c) as counted, ${pageRows(inner, 'x.name, x.id')} as rows`, values };
  }
  const plan = q.plan;
  const where = plan.anyOf.map((conj) => `(${conj.map((cl) => `(${cl.any.map((m) => matchSql(m, ph)).join(' or ')})`).join(' and ')})`).join(' or ');
  const union = kinds.map((k) => selectOf(k, [`(${where})`, ...srcCond])).join('\n  union all ');
  const offset = q.page.kind === 'offset' ? q.page.offset : 0;
  // 총건수 상한 안에서만 넘긴다 — 상한 뒤 쪽은 빈 목록(D-032)
  const limit = Math.max(0, Math.min(q.page.limit, plan.countCap - offset));
  const capPh = ph(plan.countCap + 1);
  const inner = `select h.*, ${rankSql(q, ph)} as rk, char_length(h.name) as nlen from hits h order by rk, nlen, h.name, h.id offset ${ph(offset)} limit ${ph(limit)}`;
  const text = `with hits as (\n  ${union}\n)
select (select count(*)::int from (select 1 from hits limit ${capPh}) c) as counted, ${pageRows(inner, 'x.rk, x.nlen, x.name, x.id')} as rows`;
  return { text, values };
}
