import { APPR_REVIEW_STEPS, DICT_KINDS, type DictKind } from '@neodb/domain';
import { COMMON_CODE_RULE, compactSpaces, dictChangeSince, escapeLike, SEARCH_SPACE_CLASS, type SearchClause, type SearchMatch, type SearchPlan } from '@neodb/rules';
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

/** 자리표시 — 값을 묶어 번호를 돌려준다. cast = 그 자리의 SQL 형(::numeric 등 — 글자 비교와 다른 형으로 쓰는 자리) */
export type Ph = (v: unknown, cast?: string) => string;

/**
 * 자리표시 — 같은 값 · 같은 형은 같은 번호(참고 SQL과 같음).
 * 형이 다르면 같은 글자여도 따로 묶는다(TP3008-01 — q=8&fcha=8이 한 $n을 like(글자) · ::numeric으로 함께 쓰면 PostgreSQL 연산자 오류).
 */
function binder() {
  const values: unknown[] = [];
  const casts: string[] = [];
  const ph: Ph = (v, cast = '') => {
    const i = values.findIndex((x, j) => x === v && casts[j] === cast);
    if (i >= 0) return `$${i + 1}`;
    values.push(v);
    casts.push(cast);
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
  const p = ph(`%${escapeLike(compactSpaces(cl.word))}%`);
  // 공백 = 목업 JS \s와 같은 집합(F-371 · F-400 — @neodb/rules SEARCH_SPACE_CLASS: NBSP · U+3000 등 포함, PostgreSQL \s는 로캘에 따라 NBSP를 뺀다)
  const sp = ph(SEARCH_SPACE_CLASS);
  const one = (col: string) => `regexp_replace(coalesce(${h}.${col}, ''), ${sp}, '', 'g') ilike ${p}`;
  const arr = (col: string) => `exists (select 1 from unnest(${h}.${col}) v where regexp_replace(v, ${sp}, '', 'g') ilike ${p})`;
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
  // F-767 — 부분 일치(mode contains)는 ILIKE로 찾으므로 순위도 대소문자 무시로 본다(정확 = ILIKE 이스케이프 값, 앞부분 = ILIKE 값%).
  // 대소문자만 다른 정확 · 앞부분 일치가 포함 순위(3)로 내려가지 않게. 앞부분 일치 검색(mode prefix — LIKE)은 그대로
  const ci = q.plan.mode === 'contains';
  const eq = ci ? 'ilike' : '=';
  const lk = ci ? 'ilike' : 'like';
  const exactPat = (s: string) => (ci ? escapeLike(s) : s);
  // match=name(TPG6F24-02)은 이름만 보므로 순위도 이름만 — 정확 → 앞부분 → 포함
  if (q.plan.match === 'name') return `case when ${h}.name ${eq} ${ph(exactPat(word))} then 1 when ${h}.name ${lk} ${ph(pre)} then 2 else 3 end`;
  const up = word.toUpperCase();
  const exact = `${h}.name ${eq} ${ph(exactPat(word))} or ${h}.abbr ${eq} ${ph(exactPat(up))}`;
  const prefix = `${h}.name ${lk} ${ph(pre)} or ${h}.abbr ${lk} ${ph(`${escapeLike(up)}%`)}`;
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

/**
 * 검색 문맥(T-P3-008) — 필터 조건 중 호출자 · 시각 · 사용처에 따라 갈리는 값.
 * me = 내 신청(st mine · needFix) · now = 변경일(since) 기준 시각 · used = 호출자가 볼 수 있는 모델에서 쓰는 참조 키(‘역참조 종류|키’ — st unused, dict-usage loadUsedRefKeys)
 */
/** 진행 중 추가 신청의 항목 하나 — 아직 사전에 없어 검색 행의 칸을 신청 값에서 만든다(F-1043) */
export interface PendingAdd {
  id: string; kind: DictKind; name: string; abbr: string; chosung: string; eng: string; description: string; synonyms: string[]; forbidden: string[];
  domain_id: string | null; scope: 'common' | 'system'; target_system: string | null; updated_at: string;
  /** 신청 문서 — 검색 항목 pendingDoc */
  doc: string;
}
export interface SearchEnv { me: string; now: Date; used: readonly string[]; /** match=list(T-P4-002 · TP4001-01) — 칸별 일치(@neodb/rules listMatchName)로 거른 공통 코드 id. 있으면 코드 표만 이 id로 거르고 다른 표는 고르지 않는다 */ listIds?: readonly string[]; /** 이 사람에게 숨길 시스템 전용 코드의 시스템(T-P3-902 · R-28) — 없으면 모두 보인다 */ hideCodes?: readonly string[]; /** 내 신청 중(st mine)에 함께 보일 새 이름 — 내가 올린 진행 중 추가 신청(F-1043) */ adds?: readonly PendingAdd[] }
export const NO_SEARCH_ENV: SearchEnv = { me: '', now: new Date(0), used: [] };

/** 결재 중 단계(상수 — SQL 글자로 넣는다) */
const REVIEW_STEPS = `(${APPR_REVIEW_STEPS.map((s) => `'${s}'`).join(', ')})`;
/** 역참조 종류(model.judge_refs.ref_kind — dict-usage refKind와 같음) */
const refKindOf = (kind: DictKind): string => (kind === 'entity-term' ? 'entity_term' : kind);
/** 이름 참조 키(@neodb/domain judgeNameKey와 같은 정규화 — NFC · 앞뒤 공백 · 탭 · 줄바꿈 제거 · 라틴 대문자만 소문자) */
const nameKeySql = (t: string): string =>
  `translate(btrim(normalize(${t}.name, NFC), E' \\t\\n\\r'), 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz')`;

/**
 * 필터 팝오버 조건(T-P3-008 · F-305 · F-819 — 목업 dictionary.html 283 ~ 287줄 필터, @neodb/rules parseSearchConditions 결과) → 표 하나의 조건.
 * null = 이 종류는 조건에 맞는 항목이 없다(표를 고르지 않는다 — dg · flen은 도메인 · 용어 · 코드만, fdom은 용어만).
 * 숫자 값은 글자로 넘겨 형을 붙인다(같은 값의 쪽 · 건수 자리표시와 형 추론이 엇갈리지 않게).
 */
/**
 * JS String.prototype.trim이 지우는 문자(WhiteSpace + LineTerminator — ECMAScript §12.2 · §12.3)를 SQL 정규식 묶음으로(F-1527).
 * btrim은 ASCII 공백만 지워 탭이 붙은 ‘-’가 목록에서는 표기 없음, 필터에서는 빠지는 어긋남이 있었다.
 */
const JS_TRIM_CLASS = '[\\t\\n\\u000b\\f\\r \\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff]';
/** 소관기관 칸 정규화(normalizeOrg와 같은 순서 — NFC 뒤 앞뒤 공백) */
export const orgTrimSql = (col: string): string => `regexp_replace(normalize(coalesce(${col}, ''), NFC), '^${JS_TRIM_CLASS}+|${JS_TRIM_CLASS}+$', '', 'g')`;

export function condSql(kind: DictKind, q: DictSearchQuery, env: SearchEnv, ph: Ph): string[] | null {
  const c = q.cond;
  const { table: t, domainCol } = KIND_TABLE[kind];
  const out: string[] = [];
  // 원본 폐기(목업 fdisc · it.disc = 공통표준 원본에서 미사용 — 공통 항목의 retired) — 기본은 뺀다(계약 disc 0 · 생략)
  if (!c.disc) out.push(`not (${t}.src = 'common' and ${t}.status = 'retired')`);
  if (kind === 'code' && env.hideCodes?.length) out.push(`not (${t}.scope = 'system' and ${t}.target_system = any(${ph(env.hideCodes)}::text[]))`);
  // 공통 행정표준코드 목록(T-P4-002 · F-1262 — kind=code · src=common에만 값이 온다): 소관기관('-' = 표기 없음) · 원문 일부/전체 · 칸별 일치(match=list — 쪽 · 건수 전에)
  if (kind === 'code') {
    const cc = q.common;
    // 공백 정리 = 목록 칸 · 집계(dict.service normalizeOrg — NFC 뒤 JS trim)와 같게(F-1527): 탭 · 줄바꿈 · 전각 공백까지 앞뒤에서 지운다
    if (cc?.org) out.push(cc.org === COMMON_CODE_RULE.orgNone ? `${orgTrimSql(`${t}.org_name`)} in ('', '-')` : `${orgTrimSql(`${t}.org_name`)} = ${ph(cc.org)}`);
    if (cc?.part) out.push(cc.part === 'p' ? `${t}.partial` : `not ${t}.partial`);
    if (env.listIds) out.push(`${t}.id = any(${ph(env.listIds)}::text[])`);
  } else if (env.listIds) return null;
  const viaDomain = (cond: string): string | null =>
    kind === 'domain' ? cond.replaceAll('dd.', `${t}.`) : domainCol ? `exists (select 1 from dict.domains dd where dd.id = ${t}.${domainCol} and ${cond})` : null;
  if (c.dg) {
    const s = viaDomain(`dd.group_id = ${ph(c.dg)}`);
    if (!s) return null;
    out.push(s);
  }
  if (c.flen) {
    const s = viaDomain(`dd.length between ${ph(String(c.flen.lo), 'int')}::int and ${ph(String(c.flen.hi), 'int')}::int`);
    if (!s) return null;
    out.push(s);
  }
  if (c.fdom) {
    if (kind !== 'term') return null;
    // 연결 = 반영된 사용 중 도메인(목업 dictionary.html 284 · app.js 1648 knownDomains — ver > 0 · 사용, TP3008-03): 사용 중지 도메인을 참조하면 미연결
    out.push(`${c.fdom === 'y' ? '' : 'not '}exists (select 1 from dict.domains dd where dd.id = ${t}.domain_id and dd.status = 'active')`);
  }
  // 적용 범위(@neodb/rules scopeFilterMatches) — only-sys = 시스템 전용만, 시스템 코드 = 그 시스템 전용 + 기관 공통
  if (c.fscope) out.push(c.fscope === 'only-sys' ? `${t}.scope = 'system'` : `(${t}.scope = 'common' or ${t}.target_system = ${ph(c.fscope)})`);
  // 제정 차수(@neodb/rules enactRoundNo — 원문 앞 숫자, 0 · 숫자 없음은 빠진다: n ≥ 1이라 같음으로 충분)
  if (c.fcha !== null) out.push(`substring(${t}.enact_round from '^[0-9]+')::numeric = ${ph(String(c.fcha), 'numeric')}::numeric`);
  if (c.since) out.push(`${t}.updated_at >= ${ph(dictChangeSince(String(c.since) as '7' | '30', env.now)!.toISOString(), 'timestamptz')}::timestamptz`);
  const pend = (more: string) =>
    `exists (select 1 from dict.item_reservations rr join appr.documents ad on ad.id = rr.doc_id where rr.res = 'edit' and rr.kind = '${kind}' and rr.item_id = ${t}.id and ad.step in ${REVIEW_STEPS}${more})`;
  if (c.st === 'retired') out.push(`${t}.status = 'retired'`);
  else if (c.st === 'pending') out.push(pend(''));
  else if (c.st === 'mine') out.push(pend(` and ad.req = ${ph(env.me)}`));
  else if (c.st === 'needFix') {
    out.push(`exists (select 1 from appr.doc_items di join appr.documents ad on ad.id = di.doc_id where di.kind = '${kind}' and di.item_id = ${t}.id and di.status = 'rejected' and ad.req = ${ph(env.me)} and ad.step in ${REVIEW_STEPS})`);
  } else if (c.st === 'unused') {
    // 안 씀 = 유효인데 호출자가 볼 수 있는 모델에서 쓰지 않음(검색 항목 use 0과 같은 규칙 — 용어 · 엔터티 용어는 이름 키도)
    const rk = refKindOf(kind);
    const u = ph(env.used);
    const byName = kind === 'term' || kind === 'entity-term' ? ` or '${rk}|name:' || ${nameKeySql(t)} = any(${u}::text[])` : '';
    out.push(`${t}.status = 'active' and not ('${rk}|id:' || ${t}.id = any(${u}::text[])${byName})`);
  }
  // 삭제 보관(V0 — 폐기 행 + 반영된 삭제 항목, @neodb/rules dictLifeOf)은 검색어가 있을 때만 목록에 나온다(BH-dictionary-033)
  if (q.plan.mode === 'all') out.push(`not (${t}.status = 'retired' and exists (select 1 from appr.doc_items dx where dx.kind = '${kind}' and dx.item_id = ${t}.id and dx.op = 'delete' and dx.status = 'applied'))`);
  return out;
}

/**
 * 내 신청 중(st mine)의 새 이름(F-1043 · BH-dictionary-039) — 사전 표와 같은 칸의 행. 검색어 · 출처(기관) · 적용 범위 · 변경일(신청 시각) 조건을 건다.
 * 도메인 연결(fdom)은 신청 값의 도메인이 사용 중인 사전 도메인인지로 본다. 도메인 그룹 · 길이 · 제정 차수 조건이면 넣지 않는다.
 */
function addsOf(kind: DictKind, q: DictSearchQuery, env: SearchEnv, where: string[], ph: Ph, rankCols = false, updated = false): string | null {
  const c = q.cond;
  if (c.st !== 'mine' || q.src === 'common' || c.dg || c.flen || c.fcha !== null) return null;
  const L = (env.adds ?? []).filter((x) => x.kind === kind);
  if (!L.length) return null;
  const w = [...where];
  if (c.fscope) w.push(c.fscope === 'only-sys' ? `scope = 'system'` : `(scope = 'common' or target_system = ${ph(c.fscope)})`);
  if (c.since) w.push(`updated_at >= ${ph(dictChangeSince(String(c.since) as '7' | '30', env.now)!.toISOString(), 'timestamptz')}::timestamptz`);
  if (c.fdom) w.push(`${c.fdom === 'y' ? '' : 'not '}exists (select 1 from dict.domains dd where dd.id = a.domain_id and dd.status = 'active')`);
  const extra = (rankCols ? ', eng, synonyms, search_extra' : '') + (updated ? ', updated_at' : '');
  return `select '${kind}'::text as kind, id, 'org'::text as src, 'active'::text as status, name, abbr, chosung, forbidden${extra}, domain_id, description, 0 as ver from (
    select j.*, dict.search_extra_of(j.eng, j.description, j.synonyms, j.forbidden) as search_extra from jsonb_to_recordset(${ph(JSON.stringify(L), 'jsonb')}::jsonb)
      as j(id text, name text, abbr text, chosung text, eng text, description text, synonyms text[], forbidden text[], domain_id text, scope text, target_system text, updated_at timestamptz)) a${w.length ? ` where ${w.join(' and ')}` : ''}`;
}

/** 표 하나의 행 — 목록 칸 + 순위에 쓰는 칸(초성 · 금칙어) · 최근 변경 순이면 변경일 */
function selectOf(kind: DictKind, where: string[], rankCols = false, updated = false): string {
  const { table, domainCol } = KIND_TABLE[kind];
  const w = where.length ? ` where ${where.join(' and ')}` : '';
  const extra = (rankCols ? ', eng, synonyms, search_extra' : '') + (updated ? ', updated_at' : '');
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
export function buildSearchSql(q: DictSearchQuery, env: SearchEnv = NO_SEARCH_ENV): SqlText {
  const { values, ph } = binder();
  const srcCond = q.src === 'all' ? [] : [`src = ${ph(q.src)}`];
  // 종류마다 필터 조건(T-P3-008) — 조건에 맞을 수 없는 종류는 표를 고르지 않는다. 남은 종류가 없으면 빈 결과
  const picked = kindsOf(q).map((k) => [k, condSql(k, q, env, ph)] as const).filter((x): x is readonly [DictKind, string[]] => x[1] !== null);
  if (!picked.length) return { text: `select 0 as counted, '[]'::json as rows`, values: [] };
  const kinds = picked.map(([k]) => k);
  const condOf = new Map(picked);
  if (q.cond.sort === 'recent') return recentSql(q, env, picked, srcCond, values, ph);
  if (q.plan.mode === 'all') {
    const countOf = kinds.map((k) => {
      const w = [...srcCond, ...condOf.get(k)!];
      return `select 1 from dict.${KIND_TABLE[k].table}${w.length ? ` where ${w.join(' and ')}` : ''}`;
    });
    const count = [...countOf, ...kinds.flatMap((k) => addsOf(k, q, env, [], ph) ?? []).map((s) => `select 1 from (${s}) a`)].join(' union all ');
    const after = q.after;
    const branches = kinds.map((k) => selectOf(k, [...srcCond, ...condOf.get(k)!, ...(after ? [keysetOf(k, after, ph)] : [])]));
    branches.push(...kinds.flatMap((k) => addsOf(k, q, env, after ? [keysetOf(k, after, ph)] : [], ph) ?? []));
    const inner = pageWindow(branches, q.page.kind === 'offset' ? q.page.offset : 0, q.page.limit + 1, branches.length, ph);
    return { text: `select (select count(*)::int from (${count}) c) as counted, ${pageRows(inner, 'x.name, x.id, x.kind')} as rows`, values };
  }
  const plan = q.plan;
  const where = planWhere(plan, ph);
  const union = [...kinds.map((k) => selectOf(k, [`(${where})`, ...srcCond, ...condOf.get(k)!], true)), ...kinds.flatMap((k) => addsOf(k, q, env, [`(${where})`], ph, true) ?? [])].join('\n  union all ');
  const offset = q.page.kind === 'offset' ? q.page.offset : 0;
  // 총건수 상한 안에서만 넘긴다 — 상한 뒤 쪽은 빈 목록(D-032)
  const limit = Math.max(0, Math.min(q.page.limit, plan.countCap - offset));
  const capPh = ph(plan.countCap + 1);
  const page = rankedPage(() => rankSql(q, ph), offset, limit, ph);
  const text = `with hits as (\n  ${union}\n)${page.ctes}
select (select count(*)::int from (select 1 from hits limit ${capPh}) c) as counted, ${page.rows} as rows`;
  return { text, values };
}

/** 검색어 계획의 조건 — 갈래(anyOf) OR · 갈래 안 단어 AND · 단어 안 열 비교 OR */
const planWhere = (plan: Extract<SearchPlan, { anyOf: unknown }>, ph: (v: unknown) => string): string =>
  plan.anyOf.map((conj) => `(${conj.map((cl) => `(${cl.any.map((m) => matchSql(m, ph)).join(' or ')})`).join(' and ')})`).join(' or ');

/**
 * 최근 변경 순(sort=recent — T-P3-008, 목업 빈 검색 ‘최근 변경’ · BH-dictionary-031 · 032): 변경일 내림차순 · id · 종류, OFFSET 쪽(cursor 없음 — nextCursor null).
 * 건수 = 빈 검색은 정확히 · 검색어가 있으면 상한 + 1건까지(순위 검색과 같음). 필터 · 출처 조건은 같은 것을 쓴다.
 */
function recentSql(q: DictSearchQuery, env: SearchEnv, picked: ReadonlyArray<readonly [DictKind, string[]]>, srcCond: string[], values: unknown[], ph: Ph): SqlText {
  const plan = q.plan.mode === 'all' ? null : q.plan;
  const where = plan ? [`(${planWhere(plan, ph)})`] : [];
  const union = [...picked.map(([k, cond]) => selectOf(k, [...where, ...srcCond, ...cond], false, true)), ...picked.flatMap(([k]) => addsOf(k, q, env, where, ph, false, true) ?? [])].join('\n  union all ');
  const offset = q.page.kind === 'offset' ? q.page.offset : 0;
  const limit = plan ? Math.max(0, Math.min(q.page.limit, plan.countCap - offset)) : q.page.limit;
  const counted = plan ? `select 1 from hits limit ${ph(plan.countCap + 1)}` : 'select 1 from hits';
  const inner = `select * from hits order by updated_at desc, id, kind offset ${ph(offset)} limit ${ph(limit)}`;
  const text = `with hits as (\n  ${union}\n)
select (select count(*)::int from (${counted}) c) as counted, ${pageRows(inner, 'x.updated_at desc, x.id, x.kind')} as rows`;
  return { text, values };
}
