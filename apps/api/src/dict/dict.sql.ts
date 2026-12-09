import { DICT_KINDS, type DictKind } from '@neodb/domain';
import { escapeLike, type SearchClause, type SearchMatch } from '@neodb/rules';
import type { DictCursorKey, DictSearchQuery } from './dict.query.js';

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
function matchSql(m: SearchMatch, ph: (v: unknown) => string, h = ''): string {
  if (!COLS.has(m.col) || !OPS.has(m.op)) throw new Error(`검색 계획의 열 · 연산이 아닙니다: ${m.col} ${m.op}`);
  return `${h}${m.col} ${m.op} ${ph(m.pattern)}`;
}

/** 조건(단어 하나)이 맞았나 — 계획의 열 비교 OR(빈 값은 거짓) */
const clauseSql = (cl: SearchClause, ph: (v: unknown) => string, h: string): string =>
  `coalesce((${cl.any.map((m) => matchSql(m, ph, `${h}.`)).join(' or ')}), false)`;

/**
 * 단어 하나가 금칙어로 맞았나(목업 match1) — 이름 → 약어 → 영문 · 설명 → 이음동의어 → 금칙어 차례로 보아, 앞 칸에서 먼저 맞으면 금칙어가 아니다.
 * 비교는 목업 has와 같게 대소문자 무시 · 공백을 지운 값(search_extra와 같은 비교). 부분 일치 조건만(앞부분 · 초성 조건은 search_extra를 보지 않아 금칙어로 맞을 수 없다).
 */
function forbiddenSql(cl: SearchClause, ph: (v: unknown) => string, h: string): string | null {
  if (cl.mode !== 'contains' || cl.any.some((m) => m.col === 'chosung')) return null;
  const p = ph(`%${escapeLike(cl.word.replace(/\s+/g, ''))}%`);
  const one = (col: string) => `replace(coalesce(${h}.${col}, ''), ' ', '') ilike ${p}`;
  const arr = (col: string) => `exists (select 1 from unnest(${h}.${col}) v where replace(v, ' ', '') ilike ${p})`;
  // 금칙어 배열을 먼저 본다(T-P2-102b) — 대부분 빈 배열이라 바로 거짓으로 끝난다. 부작용 없는 참 · 거짓(널 없음) AND라 결과는 같다
  return `(${arr('forbidden')} and not (${['name', 'abbr', 'eng', 'description'].map(one).join(' or ')} or ${arr('synonyms')}))`;
}

/**
 * 순위(목업 dictionary.html 292 ~ 293줄, F-298 · D-032) — 0 금칙어로 맞음 → 1 이름 · 영문약어 정확 → 2 앞부분 → 3 부분. 같은 순위는 이름 길이 · 이름 · id.
 * 기준 글자 = 붙여 쓴 검색어(planSearch anyOf[0]의 단어). 초성만이면 초성 열로 정확 · 앞부분을 본다.
 * 금칙어 = 실제로 맞은 조건이 금칙어로 맞았을 때(목업 match — TP2102-01 · F-310): 붙여 쓴 검색어로 맞았으면 그 말이, 아니면(여러 단어 갈래로만 맞음)
 * 첫 단어가 금칙어로 맞아야 한다(목업 first). 판정은 forbiddenSql(이름 · 약어 · 영문 · 설명 · 이음동의어에서 먼저 맞으면 금칙어가 아니다).
 * 2글자 이하(앞부분 일치) 검색은 이름 · 약어로만 찾으므로 금칙어 순위가 없다(목업 isShort).
 */
export function rankSql(q: DictSearchQuery, ph: (v: unknown) => string, h = 'h'): string {
  if (q.plan.mode === 'all') return '0';
  const first = q.plan.anyOf[0]![0]!;
  const word = first.word;
  const chosungOnly = first.any.length === 1 && first.any[0]!.col === 'chosung';
  const pre = `${escapeLike(word)}%`;
  if (chosungOnly) return `case when ${h}.chosung = ${ph(word)} then 1 when ${h}.chosung like ${ph(pre)} then 2 else 3 end`;
  // match=name(TPG6F24-02)은 이름만 보므로 순위도 이름만 — 정확 → 앞부분 → 포함
  if (q.plan.match === 'name') return `case when ${h}.name = ${ph(word)} then 1 when ${h}.name like ${ph(pre)} then 2 else 3 end`;
  const up = word.toUpperCase();
  const exact = `${h}.name = ${ph(word)} or ${h}.abbr = ${ph(up)}`;
  const prefix = `${h}.name like ${ph(pre)} or ${h}.abbr like ${ph(`${escapeLike(up)}%`)}`;
  // match=contains(D-085)는 이름 · 약어만 보므로 금칙어로 맞을 수 없다 — 정확 → 앞부분 → 포함
  if (q.plan.mode === 'prefix' || q.plan.match === 'contains') return `case when ${exact} then 1 when ${prefix} then 2 else 3 end`;
  const fbWhole = forbiddenSql(first, ph, h);
  const firstWord = q.plan.anyOf[1]?.[0];
  const fbFirst = firstWord ? forbiddenSql(firstWord, ph, h) : null;
  const whole = clauseSql(first, ph, h);
  const forbidden = !firstWord ? fbWhole
    : [fbWhole && `(${whole} and ${fbWhole})`, fbFirst && `(not ${whole} and ${fbFirst})`].filter(Boolean).join(' or ') || null;
  const zero = forbidden ? `when ${forbidden} then 0 ` : '';
  return `case ${zero}when ${exact} then 1 when ${prefix} then 2 else 3 end`;
}

const kindsOf = (q: DictSearchQuery): readonly DictKind[] => (q.kind === 'all' ? DICT_KINDS : [q.kind]);

/** 표 하나의 행 — 목록 칸 + 순위에 쓰는 칸(초성 · 금칙어) */
function selectOf(kind: DictKind, where: string[], rankCols = false): string {
  const { table, domainCol } = KIND_TABLE[kind];
  const w = where.length ? ` where ${where.join(' and ')}` : '';
  const extra = rankCols ? ', eng, synonyms, search_extra' : '';
  return `select '${kind}'::text as kind, id, src, status, name, abbr, chosung, forbidden${extra}, ${domainCol ?? 'null::text'} as domain_id, description, ver from dict.${table}${w}`;
}

/**
 * 빈 검색 키셋(TP2102-02) — 표마다 PK가 따로라 (name, id)만으로는 전역 유일하지 않아 정렬 (name, id, kind)로 끝에 종류를 붙인다.
 * 종류를 정렬에 바로 넣으면 표마다 (name, id) 색인 병합 뒤 앞 쪽 전체(1만 건까지)를 다시 정렬한다(EXPLAIN: page 200 74 → 116ms) — pageWindow로 피한다.
 * 종류는 표마다 상수라 표 하나의 조건은 (name, id) 색인으로 풀린다: 앞 종류 · 같은 종류 = (name, id) > (이름, id) · 뒤 종류 = (name, id) >= (이름, id).
 * 종류 비교는 글자 순(DICT_KINDS 값은 첫 글자가 모두 달라 DB 정렬 규칙과 같다).
 */
function keysetOf(kind: DictKind, after: DictCursorKey, ph: (v: unknown) => string): string {
  return `(name, id) ${kind > after.kind ? '>=' : '>'} (${ph(after.name)}, ${ph(after.id)})`;
}

/**
 * 한 쪽 창(TP2102-02) — 같은 (name, id) 묶음은 표 수(n)보다 클 수 없다(표마다 PK). 그래서 색인 순서 (name, id)로
 * [OFFSET − e, OFFSET + 쪽 + e) (e = min(n − 1, OFFSET) 앞 · n − 1 뒤)만 잘라 오고 그 안에서만 (name, id, kind)로 다시 정렬해 e건 뒤부터 한 쪽을 고른다.
 * 앞 경계에 걸친 묶음은 OFFSET 앞에 다 들어가고(묶음 길이 ≤ n) 뒤 경계에 걸친 묶음은 뒤 여유분 안에 다 들어오므로, 고른 행은 전체를 (name, id, kind)로 정렬한 것과 같다.
 * T-P2-102b(F-333): 가지(표)마다 `order by name, id limit 창 끝`을 붙인다 — 창 끝 = OFFSET + 쪽 + n − 1이라 창에 드는 행은 어느 표에서든 그 표의 앞 창 끝 건 안에 있다.
 * 가지마다 LIMIT이 있어야 플래너가 (name, id) 색인 순서 병합(Merge Append)을 고른다. 없으면 키셋 조건(행 비교)이 있을 때 표 전체를 읽어 정렬했다
 * (EXPLAIN: 공통표준 1.66만 cursor ‘고객’ 195ms — 행 비교는 색인 안에서도 행마다 다시 비교하고, 한글 비교는 en_US 정렬 규칙에서 한 번에 수 µs).
 */
function pageWindow(branches: string[], offset: number, take: number, n: number, ph: (v: unknown) => string): string {
  const lead = Math.min(offset, n - 1);
  // 표 하나면 병합이 없다 — 가지 LIMIT 없이 바깥 ORDER BY · LIMIT이 곧 색인 순서(한 SELECT에 ORDER BY를 두 번 둘 수도 없다)
  const union = branches.length === 1 ? branches[0]! : ((end) => branches.map((b) => `(${b} order by name, id limit ${end})`).join(' union all '))(ph(offset + take + n - 1));
  const off = offset > 0 ? ` offset ${ph(offset - lead)}` : '';
  const lim = ph(lead + take + n - 1); // 자리표시 번호가 글 순서를 따르게
  const leadSql = lead > 0 ? ` offset ${ph(lead)}` : '';
  return `select * from (${union} order by name, id${off} limit ${lim}) w order by name, id, kind${leadSql} limit ${ph(take)}`;
}

/** 목록 행 JSON — 도메인 이름은 한 쪽 행에만 붙인다(전체 결과에 조인하지 않는다) */
const pageRows = (inner: string, order: string) =>
  `coalesce((select json_agg(json_build_object('id', x.id, 'kind', x.kind, 'src', x.src, 'status', x.status, 'name', x.name, 'abbr', x.abbr,
    'domainName', d.name, 'description', x.description, 'ver', x.ver) order by ${order}) from (${inner}) x left join dict.domains d on d.id = x.domain_id), '[]'::json)`;

/**
 * 검색어 한 쪽(T-P2-102b) — 순위 순 (rk, nlen, name, id)의 [offset, offset + limit) 행. 결과는 hits 전체를 그 순서로 정렬해 자른 것과 같다.
 * - 이름 비교가 비싸다: DB 정렬 규칙(en_US.utf8, glibc)은 한글 글자 비교에 한 번 수 µs가 든다(C 정렬의 30 ~ 100배 — 공통표준 200행 정렬 17 ~ 27ms).
 *   그래서 이름 비교 횟수를 줄인다(순서 · 정렬 규칙은 그대로).
 * - ① 순위 · 이름 길이(정수)만으로 쪽 첫 행 · 끝 행의 (rk, nlen)을 찾는다(lo · hi — 정수 정렬이라 싸다). 쪽에 드는 행은 lo ≤ (rk, nlen) ≤ hi 안에만 있다.
 * - ② 그 후보만 C 정렬(바이트 순 — 싸다) 열쇠 PRESORT로 먼저 늘어놓고, 진짜 순서(기본 정렬 규칙)는 row_number 창 함수의 정렬이 정한다. 정렬은 입력이 이미
 *   정렬돼 있으면 한 번 훑고(이웃 비교 n − 1번) 끝나므로 두 순서가 같으면 싸고, 다르면 그 (rk, nlen) 묶음만 다시 정렬한다 — 결과는 늘 기본 정렬 규칙 순서.
 * - ③ lo보다 앞 행 수만큼 건너뛰고(rn) limit건. 목록 JSON도 rn 순(정수)으로 묶는다.
 */
/**
 * 기본 정렬 규칙(en_US.utf8) 순서를 흉내 내는 C 정렬 열쇠 — 정확할 필요는 없다(틀린 묶음은 창 함수 정렬이 다시 정렬). 같은 길이 안에서
 * glibc는 한글 글자를 1단계 비교에서 빼고 보므로(한글만인 이름이 먼저, 그 밖은 영문 · 숫자 글자 순) 한글을 지운 글자(소문자) → 이름 바이트 순 → id.
 * 공통표준 1.66만 건 전체에서 (이름 길이, 이 열쇠)와 (이름 길이, 기본 정렬 규칙) 순서가 한 건도 다르지 않다(T-P2-102b 측정).
 */
const PRESORT = `lower(regexp_replace(r.name, '[가-힣]', '', 'g')) collate "C", r.name collate "C", r.id collate "C"`;

function rankedPage(rankExpr: () => string, offset: number, limit: number, ph: (v: unknown) => string): { ctes: string; rows: string } {
  // 빈 쪽이면 순위 식도 만들지 않는다(자리표시 값만 남으면 bind 개수가 어긋난다)
  if (limit <= 0) return { ctes: '', rows: `'[]'::json` };
  const ctes = `,
r as materialized (select h.*, ${rankExpr()} as rk, char_length(h.name) as nlen from hits h),
b as (select lo.rk as lo_rk, lo.nlen as lo_nlen, hi.rk as hi_rk, hi.nlen as hi_nlen from (select 1) z
  left join lateral (select rk, nlen from r order by rk, nlen offset ${ph(offset)} limit 1) lo on true
  left join lateral (select rk, nlen from r order by rk, nlen offset ${ph(offset + limit - 1)} limit 1) hi on true),
p as (select c.*, row_number() over (order by c.rk, c.nlen, c.name, c.id) as rn
  from (select r.* from r, b where (r.rk, r.nlen) >= (b.lo_rk, b.lo_nlen) and (b.hi_rk is null or (r.rk, r.nlen) <= (b.hi_rk, b.hi_nlen))
    order by r.rk, r.nlen, ${PRESORT} offset 0) c)`;
  const inner = `select p.* from p where p.rn > ${ph(offset)} - (select count(*) from r, b where (r.rk, r.nlen) < (b.lo_rk, b.lo_nlen)) order by p.rn limit ${ph(limit)}`;
  return { ctes, rows: pageRows(inner, 'x.rn') };
}

/**
 * 검색 질의 한 문장 — 결과 열: counted(정수) · rows(JSON 배열).
 * - 빈 검색: 정확한 건수(상한 없음) + 이름 · id · 종류 순 한 쪽(OFFSET 또는 키셋 (name, id, kind) > 커서 — keysetOf). 한 쪽은 limit + 1건(다음 쪽 있음 판정).
 *   표마다 (name, id) 색인(*_sort)이 있어 가지별 LIMIT + UNION ALL + ORDER BY + LIMIT이 색인 순서 병합(Merge Append)으로 끝나고, 종류 정렬은 작은 창 안에서만(pageWindow).
 * - 검색어: hits(5개 표 UNION ALL — 계획의 OR/AND 조건) → 건수는 (상한 + 1)건까지만 · 한 쪽은 순위 순 OFFSET(총건수 상한 안 — 그 뒤는 빈 쪽, rankedPage).
 */
export function buildSearchSql(q: DictSearchQuery): SqlText {
  const { values, ph } = binder();
  const srcCond = q.src === 'all' ? [] : [`src = ${ph(q.src)}`];
  const kinds = kindsOf(q);
  if (q.plan.mode === 'all') {
    const count = kinds.map((k) => `select 1 from dict.${KIND_TABLE[k].table}${srcCond.length ? ` where ${srcCond.join(' and ')}` : ''}`).join(' union all ');
    const after = q.after;
    const branches = kinds.map((k) => selectOf(k, [...srcCond, ...(after ? [keysetOf(k, after, ph)] : [])]));
    const inner = pageWindow(branches,q.page.kind === 'offset' ? q.page.offset : 0, q.page.limit + 1, kinds.length, ph);
    return { text: `select (select count(*)::int from (${count}) c) as counted, ${pageRows(inner, 'x.name, x.id, x.kind')} as rows`, values };
  }
  const plan = q.plan;
  const where = plan.anyOf.map((conj) => `(${conj.map((cl) => `(${cl.any.map((m) => matchSql(m, ph)).join(' or ')})`).join(' and ')})`).join(' or ');
  const union = kinds.map((k) => selectOf(k, [`(${where})`, ...srcCond], true)).join('\n  union all ');
  const offset = q.page.kind === 'offset' ? q.page.offset : 0;
  // 총건수 상한 안에서만 넘긴다 — 상한 뒤 쪽은 빈 목록(D-032)
  const limit = Math.max(0, Math.min(q.page.limit, plan.countCap - offset));
  const capPh = ph(plan.countCap + 1);
  const page = rankedPage(() => rankSql(q, ph), offset, limit, ph);
  const text = `with hits as (\n  ${union}\n)${page.ctes}
select (select count(*)::int from (select 1 from hits limit ${capPh}) c) as counted, ${page.rows} as rows`;
  return { text, values };
}
