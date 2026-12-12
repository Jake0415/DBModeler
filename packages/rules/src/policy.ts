import { POLICY_BASE_VER, POLICY_RULE_FIELDS, codeGroupLevel, defaultPolicyBody, privacyEncLevel, type CheckProblem, type FieldRule, type ModelInputRules, type PolicyBody, type PolicyRuleKind, type RuleLevel } from '@neodb/domain';
import { ruleCharsText } from './dict-check.js';
import { descJudge } from './model-rules.js';
import { canonicalJson, sha256Hex } from './snapshot-hash.js';

/**
 * 검수 기준(정책 판) 판정(T-P3-301 · SC-43) — 목업 app.js policyConflicts · offRules · rules.html diffs · impact와 같은 답(대조 시험 policy.test.ts). 순수.
 * 칸 · 항목 · 모델 판정은 이미 있는 함수(ruleProblems · checkItem · modelCheck · stdJudge)가 정책을 받는다 — checkPolicyOf({ ver, body })로 넘긴다.
 */

/** 지금 정책 — 판 · 저장 시각 · 저장한 사람(기본값이면 null) · 본문 */
export interface RulePolicy { ver: number; at: string | null; by: { id: string; name: string } | null; body: PolicyBody }
/** 저장된 행(없으면 null) → 정책. 없으면 판 3 = 기본값 */
export const policyOf = (row: RulePolicy | null): RulePolicy => row ?? { ver: POLICY_BASE_VER, at: null, by: null, body: defaultPolicyBody() };

/** 본문 지문 — 영향 미리보기와 저장이 같은 본문인지 견준다(칸 순서와 무관) */
export const policyBodyHash = (b: PolicyBody): string => sha256Hex(canonicalJson(b));

export const POL_KIND_NAME: Readonly<Record<PolicyRuleKind, string>> = { word: '단어', domain: '도메인', term: '용어', code: '코드', entity: '엔터티(모델)', attr: '속성(모델)' };
export const POL_FIELD_NAME: Readonly<Record<PolicyRuleKind, Readonly<Record<string, string>>>> = {
  word: { name: '단어명', abbr: '단어 영문약어명', eng: '영문명', desc: '설명' },
  domain: { name: '도메인명', desc: '설명' },
  term: { name: '용어명', abbr: '용어 영문약어명', desc: '설명' },
  code: { abbr: '영문 코드명', name: '코드명', value: '코드값', valueName: '코드값명' },
  entity: { name: '엔터티명', phys: '테이블명(물리)' },
  // naPattern = 표준 제외 규칙 이름 패턴(제안만 받는 칸 — @neodb/domain POLICY_NA_FIELD, T-P3-056)
  attr: { name: '속성명', phys: '컬럼명(물리)', naPattern: '표준 제외 규칙 이름 패턴' },
};

/**
 * 비대상 지정 창의 ‘같은 이름 패턴을 표준 제외 규칙에 추가 신청’(BH-standardize-035) — 고른 컬럼의 물리명(없으면 논리명)을 대문자로, 겹치지 않게 쉼표로.
 * 제안 값(want) 한도(500자)를 넘으면 잘라 버리지 않고 한도 안 묶음 여러 개로 나눈다(제안 여러 건 — TP3056-02).
 * 이름 하나가 혼자 한도를 넘으면 싣지 못하므로 tooLong으로 돌려 화면이 알린다. 와일드카드(*)로 넓히는 것은 DA가 [설정 › 표준 제외 규칙]에서 정한다.
 */
export function naPatternChunks(rows: ReadonlyArray<{ phys: string | null; name: string }>, max = 500): { chunks: string[]; tooLong: string[] } {
  const chunks: string[] = [], tooLong: string[] = [], seen = new Set<string>();
  let cur = '';
  for (const r of rows) {
    const p = (r.phys?.trim() || r.name.trim()).toUpperCase();
    if (!p || seen.has(p)) continue;
    seen.add(p);
    if (p.length > max) { tooLong.push(p); continue; }
    if (cur && cur.length + 2 + p.length > max) { chunks.push(cur); cur = ''; }
    cur = cur ? `${cur}, ${p}` : p;
  }
  if (cur) chunks.push(cur);
  return { chunks, tooLong };
}
export const POL_LVL_NAME: Readonly<Record<RuleLevel, string>> = { block: '차단', warn: '경고', off: '미적용' };
/** 모델 입력 규칙의 등급 이름 */
export const POL_INPUT_LVL_NAME: Readonly<Record<RuleLevel, string>> = { block: '막음', warn: '경고', off: '끔' };
const CHAR_NAME = { hangul: '한글', upper: '영문 대문자', lower: '영문 소문자', digit: '숫자', space: '공백' } as const;
const CHAR_KEYS = Object.keys(CHAR_NAME) as Array<keyof typeof CHAR_NAME>;
const NAMING_LEVELS = [['composeLvl', '용어 약어 조합 일치'], ['endsWithFormatWordLvl', '형식단어 종결'], ['splitSuspectLvl', '1음절 분해 의심']] as const;

const KINDS = Object.keys(POLICY_RULE_FIELDS) as PolicyRuleKind[];
/** 칸 하나의 규칙 */
export function policyRule(b: PolicyBody, k: PolicyRuleKind, f: string): FieldRule | undefined {
  const g: Readonly<Record<string, FieldRule>> = k === 'entity' || k === 'attr' ? b.model[k] : b.fields[k];
  return Object.hasOwn(g, f) ? g[f] : undefined;
}

/* ---------- 글로 쓴 규칙 · 약어 ---------- */

/** 추가 조건 — ‘숫자로 시작 금지 · 예약어 금지’, 없으면 ‘—’ */
export const ruleExtraText = (r: FieldRule): string =>
  [r.noLeadDigit && '숫자로 시작 금지', r.noDoubleSep && '같은 특수문자 반복 금지', r.noReserved && '예약어 금지', r.min && `최소 ${r.min}자`].filter(Boolean).join(' · ') || '—';
/** 규칙 한 줄 — ‘6자 · 영문 대문자 · 숫자 · 차단’ */
export const ruleText = (r: FieldRule): string => `${r.max ? `${r.max}자` : '길이 제한 없음'} · ${ruleCharsText(r)} · ${POL_LVL_NAME[r.lvl]}`;

export const joinAbbr = (parts: readonly string[], b: Pick<PolicyBody, 'naming'>): string => parts.join(b.naming.sep);
/** 구분자가 없으면 나눌 수 없다(null) — 구성 단어로 다시 분해한다(decomposeName) */
export const splitAbbr = (abbr: string, b: Pick<PolicyBody, 'naming'>): string[] | null => (b.naming.sep ? abbr.split(b.naming.sep) : null);
/** 약어 표기 — 그 칸이 소문자를 허용하지 않을 때만 대문자로 */
export function abbrFor(v: string | null | undefined, r: FieldRule): string {
  const s = v ?? '';
  return r.chars && !r.chars.includes('lower') ? s.toUpperCase() : s;
}
/** 공통표준 항목은 기관의 형식 규칙으로 판정하지 않는다(‘기관 기준 예외’) */
export const policyExempt = (d: { src?: string } | null | undefined): boolean => d?.src === 'common';

/* ---------- 설정 충돌 · 끈 규칙 ---------- */

export interface PolicyConflict { lvl: 'block' | 'warn'; msg: string; k: PolicyRuleKind | null; f: string | null }
/** 따옴표 없이 쓸 수 있는 DB 식별자 기호 */
const PLAIN = ['_', '$', '#'];
const lacks = (r: FieldRule, c: string) => r.special !== 'all' && !r.special.includes(c);

/** 서로 맞지 않는 설정 — block이 하나라도 있으면 저장하지 않는다 */
export function policyConflicts(b: PolicyBody): PolicyConflict[] {
  const out: PolicyConflict[] = [];
  const add = (lvl: PolicyConflict['lvl'], msg: string, k: PolicyRuleKind | null, f: string | null) => out.push({ lvl, msg, k, f });
  const sep = b.naming.sep, wa = b.fields.word.abbr, ta = b.fields.term.abbr;
  const physOf = (k: 'entity' | 'attr') => ({ r: b.model[k].phys, nm: POL_FIELD_NAME[k].phys! });
  if (sep && ta.lvl !== 'off' && lacks(ta, sep)) add('block', `단어 구분자 ‘${sep}’를 용어 영문약어명이 허용하지 않습니다 — 모든 용어 영문약어명이 차단됩니다`, 'term', 'abbr');
  for (const k of ['entity', 'attr'] as const) {
    const { r, nm } = physOf(k);
    if (!sep || r.lvl === 'off' || !lacks(r, sep)) continue;
    if (PLAIN.includes(sep)) add('block', `단어 구분자 ‘${sep}’를 ${nm}이 허용하지 않습니다`, k, 'phys');
    else add('warn', `단어 구분자 ‘${sep}’는 DB에서 따옴표가 필요해 ${nm}에는 쓸 수 없습니다 — 용어 영문약어명에만 쓰이고, 물리명은 ‘_’로 이어야 표준 맞추기 · DDL을 통과합니다`, null, null);
  }
  if (ta.lvl !== 'off' && ta.chars) {
    const miss = (wa.chars ?? CHAR_KEYS).filter((c) => c !== 'space' && !ta.chars!.includes(c));
    if (miss.length) add('block', `단어 영문약어명은 ${miss.map((c) => CHAR_NAME[c]).join(' · ')}를 허용하지만 용어 영문약어명은 허용하지 않습니다 — 이 단어가 들어간 용어는 모두 차단됩니다`, 'term', 'abbr');
  }
  if (ta.lvl !== 'off' && (wa.special === 'all' ? ta.special !== 'all' : wa.special.some((c) => lacks(ta, c)))) add('block', '단어 영문약어명에서 허용한 특수문자를 용어 영문약어명이 허용하지 않습니다', 'term', 'abbr');
  if (wa.max && ta.max && wa.max * 4 + 3 > ta.max) add('warn', `단어 영문약어명 ${wa.max}자 × 4개 + 구분자 3자 = ${wa.max * 4 + 3}자 — 용어 영문약어명 최대 길이 ${ta.max}자를 넘을 수 있습니다`, 'term', 'abbr');
  // 소수점 기호(F-1186) — 이름은 그 기호로 만들어지므로 도메인명이 허용하지 않으면 소수 도메인이 모두 걸린다(domain.name.chars). 목업에는 없는 충돌
  const dn = b.fields.domain.name, dot = b.naming.scaleSep;
  if (dn.lvl !== 'off' && lacks(dn, dot)) add(dn.lvl, `도메인 소수점 구분자 ‘${dot}’를 도메인명이 허용하지 않습니다 — ${dn.lvl === 'block' ? '소수점이 있는 도메인이 모두 차단됩니다' : '소수점이 있는 도메인마다 경고가 나옵니다'}`, 'domain', 'name');
  const [dbName, dbMax] = b.dbms === 'postgresql' ? ['PostgreSQL', 63] : ['Oracle', 30];
  for (const k of ['entity', 'attr'] as const) {
    const { r, nm } = physOf(k);
    if (r.lvl === 'off') continue;
    const quoted = [
      ...(r.special === 'all' ? ['특수문자 전체'] : r.special.filter((c) => !PLAIN.includes(c))),
      ...(r.chars == null ? ['문자 제한 없음'] : r.chars.filter((c) => c === 'space' || c === 'hangul').map((c) => CHAR_NAME[c])),
    ];
    if (quoted.length) add('block', `${nm}에 따옴표가 필요한 문자(${quoted.join(' · ')})를 허용했습니다 — 물리명에는 쓸 수 없습니다`, k, 'phys');
    if (r.max && r.max > dbMax) add('warn', `${nm} ${r.max}자는 ${dbName} 상한 ${dbMax}자보다 깁니다`, k, 'phys');
  }
  if (ta.max && ta.max > dbMax) add('warn', `용어 영문약어명 ${ta.max}자는 대상 DB 상한 ${dbMax}자보다 깁니다 — 컬럼명으로 쓸 때 잘립니다`, 'term', 'abbr');
  return out;
}

/** 끈 규칙 이름 — 준수율 옆 ‘미적용 규칙 n개’(수는 compliance offRuleCount와 같다) */
export function offRules(b: PolicyBody): string[] {
  const out: string[] = [];
  for (const k of KINDS) for (const f of POLICY_RULE_FIELDS[k]) if (policyRule(b, k, f)!.lvl === 'off') out.push(k === 'entity' || k === 'attr' ? POL_FIELD_NAME[k][f]! : `${POL_KIND_NAME[k]} ${POL_FIELD_NAME[k][f]}`);
  for (const [key, n] of NAMING_LEVELS) if (b.naming[key] === 'off') out.push(n);
  if (b.model.entitySuffixLvl === 'off') out.push('엔터티 분류어 종결');
  return out;
}

/* ---------- 바뀐 것 ---------- */

/** 규칙 하나의 차이 — k: 규칙 종류 · naming 명명 · sfx 분류어 · input 모델 입력 */
export interface PolicyChange { k: PolicyRuleKind | 'naming' | 'sfx' | 'input'; f: string; label: string; from: string; to: string }

export function policyChanges(a: PolicyBody, b: PolicyBody): PolicyChange[] {
  const out: PolicyChange[] = [];
  const put = (k: PolicyChange['k'], f: string, label: string, from: string, to: string, changed = from !== to) => { if (changed) out.push({ k, f, label, from, to }); };
  for (const k of KINDS)
    for (const f of POLICY_RULE_FIELDS[k]) {
      const x = policyRule(a, k, f)!, y = policyRule(b, k, f)!;
      put(k, f, `${POL_KIND_NAME[k]} · ${POL_FIELD_NAME[k][f]}`, ruleText(x), ruleText(y), canonicalJson(x) !== canonicalJson(y));
    }
  const sep = (s: string) => s || '없음';
  const sfx = (p: PolicyBody) => p.model.entitySuffix.map((x) => `${x.w}→${x.a}`).join(' ');
  const A = a.modelInput, B = b.modelInput;
  put('naming', 'sep', '단어 구분자', sep(a.naming.sep), sep(b.naming.sep));
  for (const [key, n] of NAMING_LEVELS) put('naming', key, n, POL_LVL_NAME[a.naming[key]], POL_LVL_NAME[b.naming[key]]);
  put('naming', 'scaleSep', '도메인 소수점 구분자', a.naming.scaleSep, b.naming.scaleSep);
  put('naming', 'entitySuffixLvl', '엔터티 분류어 종결', POL_LVL_NAME[a.model.entitySuffixLvl], POL_LVL_NAME[b.model.entitySuffixLvl]);
  put('sfx', '', '엔터티 분류어 · 접미어', sfx(a), sfx(b));
  put('naming', 'dbms', '대상 DBMS', a.dbms, b.dbms);
  put('input', 'defEmpty', '모델 입력 · 정의 비어 있음', POL_INPUT_LVL_NAME[A.defEmpty], POL_INPUT_LVL_NAME[B.defEmpty]);
  put('input', 'defShort', '모델 입력 · 이름과 같음 · 짧음', POL_INPUT_LVL_NAME[A.defShort], POL_INPUT_LVL_NAME[B.defShort]);
  put('input', 'minLen', '모델 입력 · 최소 글자 수', `${A.minLen}자`, `${B.minLen}자`);
  put('input', 'privacyEnc', '모델 입력 · 고유식별 · 민감정보 암호화 없음', POL_INPUT_LVL_NAME[privacyEncLevel(a)], POL_INPUT_LVL_NAME[privacyEncLevel(b)]);
  put('input', 'codeGroup', '모델 입력 · 코드 그룹 도메인 다름', POL_INPUT_LVL_NAME[codeGroupLevel(a)], POL_INPUT_LVL_NAME[codeGroupLevel(b)]);
  return out;
}

/** 변경 이력 ‘내용’ — 한 건이면 전 → 후, 여럿이면 ‘… 외 n곳’ */
export function policyChangeSummary(ch: readonly PolicyChange[]): string {
  const c = ch[0];
  if (!c) return '';
  return ch.length === 1 ? `${c.label}: ${c.from} → ${c.to}` : `${c.label} 외 ${ch.length - 1}곳`;
}

/* ---------- 저장 전 영향 ---------- */

/** 항목 하나(사전 · 신청 · 속성)의 영향 — block 새로 막힘 · warn 새로 경고 · pass 새로 통과 · null 그대로. a · b = 지금 · 새 기준의 판정 */
export function impactShift(a: readonly Pick<CheckProblem, 'lvl'>[], b: readonly Pick<CheckProblem, 'lvl'>[]): 'block' | 'warn' | 'pass' | null {
  const has = (ps: readonly Pick<CheckProblem, 'lvl'>[], l: 'block' | 'warn') => ps.some((p) => p.lvl === l);
  const was = has(a, 'block'), now = has(b, 'block');
  if (now) return was ? null : 'block';
  if (has(b, 'warn') && !has(a, 'warn')) return 'warn';
  return was ? 'pass' : null;
}

/** 단어 구분자를 바꿀 때 — 다시 검사할 기관 용어 수 · 새 구분자로 이으면 약어가 같아지는 용어 쌍(예시 3). 이름은 바꾸지 않는다 */
export function separatorImpact(terms: ReadonlyArray<{ name: string; abbr: string }>, from: string, to: string): { terms: number; clashes: number; examples: Array<{ abbr: string; a: string; b: string }> } {
  const out = { terms: 0, clashes: 0, examples: [] as Array<{ abbr: string; a: string; b: string }> };
  if (from === to) return out;
  const seen = new Map<string, string>();
  for (const t of terms) {
    if (!t.abbr || t.abbr === '—') continue;
    if (!from || t.abbr.includes(from)) out.terms++;
    const abbr = from ? t.abbr.split(from).join(to) : t.abbr;
    const first = seen.get(abbr);
    if (first === undefined) seen.set(abbr, t.name);
    else {
      out.clashes++;
      if (out.examples.length < 3) out.examples.push({ abbr, a: first, b: t.name });
    }
  }
  return out;
}

/** 정의 · 설명 한 칸 — 걸리면 등급과 이유, 아니면 null. 모델 검증(modelCheck)과 같은 descJudge */
export function descLevel(name: string, desc: string | null | undefined, r: ModelInputRules): { lvl: 'block' | 'warn'; why: 'empty' | 'same' | 'short' } | null {
  const why = descJudge(name, desc, r.minLen);
  if (why === 'ok') return null;
  if (why === 'empty') return { lvl: r.defEmpty, why };
  return r.defShort === 'off' ? null : { lvl: r.defShort, why };
}

/** 저장 전에 ‘영향을 확인했습니다’가 필요한가 — 구분자 변경 또는 새로 막히는 사전 항목 + 속성이 20건을 넘을 때 */
export const policyNeedsAck = (ch: readonly PolicyChange[], n: { dictBlock: number; attrs: number }): boolean => ch.some((c) => c.k === 'naming' && c.f === 'sep') || n.dictBlock + n.attrs > 20;
