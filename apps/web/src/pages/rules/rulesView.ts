/**
 * 검수 기준 화면의 순수 규칙 — 목업 rules.html의 예시 · 값 검사 · 직접 입력. 판정 · 충돌 · 차이는 @neodb/rules 그대로 쓴다.
 */
import { checkPolicyBody, checkPolicyOf, type PolicyBody, type PolicyRuleKind, type RuleCharClass } from '@neodb/domain';
import type { RulePolicy } from '@neodb/api-client';
import { modelRuleProblems, policyChanges, policyRule, ruleProblems } from '@neodb/rules';

export const DICT_KINDS = ['word', 'domain', 'term', 'code'] as const;
export const MODEL_KINDS = ['entity', 'attr'] as const;
export const isDictKind = (k: string): k is (typeof DICT_KINDS)[number] => (DICT_KINDS as readonly string[]).includes(k);
/** 필수 칸(목업 REQ) — 필수 검사는 늘 차단이라 표시만 한다 */
export const REQUIRED: Readonly<Record<PolicyRuleKind, readonly string[]>> = {
  word: ['name', 'abbr'], domain: ['name'], term: ['name', 'abbr'], code: ['abbr', 'name', 'value', 'valueName'], entity: ['name', 'phys'], attr: ['name', 'phys'],
};
export const CHARS: ReadonlyArray<[RuleCharClass, string]> = [['hangul', '한글'], ['upper', '영문 대문자'], ['lower', '영문 소문자'], ['digit', '숫자'], ['space', '공백']];
export const SYMBOLS: ReadonlyArray<[string, string]> = [['_', '밑줄'], ['-', '하이픈'], ['/', '빗금'], [',', '쉼표'], ['.', '마침표'], ['(', '여는 괄호'], [')', '닫는 괄호'], ['&', '앰퍼샌드']];

export const rowId = (k: string, f: string): string => `${k}-${f}`;

/* ---------- 값 검사 ---------- */

const SAMPLE: Readonly<Record<string, string>> = {
  'word-abbr': 'QLTRVW', 'word-name': '품질검토', 'term-abbr': 'RISK_GRD_CD', 'term-name': '리스크등급코드', 'domain-name': '금액N18,2', 'attr-phys': 'RISK_GRD_CD', 'entity-phys': 'RISK_M', 'code-abbr': 'RISK_GRD',
};
export const sampleOf = (k: string, f: string): string => SAMPLE[rowId(k, f)] ?? '';
export const examplesOf = (f: string): readonly string[] =>
  f === 'abbr' ? ['custNo', 'CUST-NO', 'TABLE', '1ST_DT'] : f === 'phys' ? ['CUST-NO', 'custNo', 'ORDER', '고객번호'] : f === 'name' ? ['고객 번호', '고객(주)', 'e메일'] : ['예시 값', 'A/B'];

export interface TryResult { cls: 'ok' | 'wn' | 'no'; text: string }
/** 값 하나를 그 기준으로 판정 — 신청 · 표준 맞추기와 같은 함수 */
export function tryResult(k: PolicyRuleKind, f: string, v: string, p: { ver: number; body: PolicyBody }): TryResult {
  if (!v.trim()) return { cls: 'ok', text: '—' };
  const pol = checkPolicyOf(p);
  const ps = isDictKind(k) ? ruleProblems(k, f, v, pol) : modelRuleProblems(k, f as 'name' | 'phys', policyRule(p.body, k, f), v, p.ver, p.body.dbms);
  const of = (lvl: 'block' | 'warn') => ps.filter((x) => x.lvl === lvl).map((x) => x.msg.replace(/\(검수 기준 v\d+\)/, '')).join(' / ');
  const block = of('block'), warn = of('warn');
  if (block) return { cls: 'no', text: `차단 · ${block}` };
  if (warn) return { cls: 'wn', text: `경고 · ${warn}` };
  return { cls: 'ok', text: policyRule(p.body, k, f)?.lvl === 'off' ? '미적용' : '통과' };
}

/* ---------- 특수문자 직접 입력 ---------- */

export function addSymbols(special: readonly string[], raw: string): { special: string[]; added: string[]; notes: string[] } {
  const half = raw.normalize('NFKC');
  const added: string[] = [], skip: string[] = [];
  for (const c of Array.from(half)) {
    if (/\s/.test(c)) continue;
    if (!/^[\p{P}\p{S}]$/u.test(c)) skip.push(c);
    else if (!special.includes(c) && !added.includes(c)) added.push(c);
  }
  const notes: string[] = [];
  if (half !== raw) notes.push('전각 문자를 반각으로 바꿨습니다');
  if (skip.length) notes.push(`문자 · 숫자(${skip.slice(0, 4).join(' ')})는 제외했습니다 — 허용 문자에서 선택하세요`);
  return { special: [...special, ...added], added, notes };
}

/* ---------- 본문 ---------- */

/** 보낼 본문 — 분류어 빈 줄은 뺀다(계약 PolicyBody.entitySuffix) */
export const cleanBody = (b: PolicyBody): PolicyBody => ({ ...b, model: { ...b.model, entitySuffix: b.model.entitySuffix.filter((x) => x.w || x.a) } });

/** 보낼 수 없는 본문이면 이유 */
export function bodyError(b: PolicyBody): string | null {
  const r = checkPolicyBody(b);
  if (r.ok) return null;
  return r.field === 'model.entitySuffix' ? '분류어와 테이블 접미어를 모두 입력하고 같은 분류어는 한 번만 쓰세요' : `값을 확인하세요(${r.field})`;
}

type Raw = Record<string, unknown>;
const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
type Sfx = PolicyBody['model']['entitySuffix'];
const abbrOf = (rows: Sfx, w: string): string | undefined => rows.find((x) => x.w === w)?.a;

/** 분류어 — 행(분류어 이름)마다 내가 고치거나 더하거나 지운 것만 얹는다. 덜 쓴 줄 · 겹쳐 쓴 줄은 그대로 남긴다 */
function pickSuffixes(base: Sfx, mine: Sfx, next: Sfx): Sfx {
  const touched = (w: string) => abbrOf(base, w) !== abbrOf(mine, w);
  const out = next.flatMap((x) => (touched(x.w) ? mine.filter((m) => m.w === x.w) : [x]));
  for (const m of mine) if (!out.includes(m) && (!m.w || touched(m.w) || mine.filter((x) => x.w === m.w).length > 1) && !(abbrOf(out, m.w) === m.a && m.w)) out.push(m);
  return out;
}
/** 허용 문자 · 특수문자 — 내가 켠 것 · 끈 것만 */
function pickSet(base: readonly unknown[], mine: readonly unknown[], next: readonly unknown[]): unknown[] {
  const out = [...next.filter((x) => mine.includes(x) || !base.includes(x)), ...mine.filter((x) => !base.includes(x) && !next.includes(x))];
  return out.every((x) => CHAR_ORDER.includes(x)) ? CHAR_ORDER.filter((x) => out.includes(x)) : out;
}
const CHAR_ORDER: readonly unknown[] = CHARS.map(([c]) => c);

function pick(base: unknown, mine: unknown, next: unknown): unknown {
  if (isObj(base) && isObj(mine) && isObj(next)) return Object.fromEntries(Object.keys(next).map((k) => [k, k === 'entitySuffix' ? pickSuffixes(base[k] as Sfx, mine[k] as Sfx, next[k] as Sfx) : pick(base[k], mine[k], next[k])]));
  if (Array.isArray(base) && Array.isArray(mine) && Array.isArray(next)) return pickSet(base, mine, next);
  return same(mine, base) ? next : mine;
}
/** 다른 사람이 저장한 새 기준(next) 위에 내가 고친 칸 · 행(base → mine)만 얹는다 */
export const rebase = (base: PolicyBody, mine: PolicyBody, next: PolicyBody): PolicyBody => structuredClone(pick(base, mine, next)) as PolicyBody;

/** 같은 칸을 서로 다르게 고쳤나 */
function clash(base: unknown, mine: unknown, next: unknown): boolean {
  if (isObj(base) && isObj(mine) && isObj(next)) return Object.keys(next).some((k) => clash(base[k], mine[k], next[k]));
  if (Array.isArray(base) && Array.isArray(mine) && Array.isArray(next)) return false;
  return !same(base, mine) && !same(base, next) && !same(mine, next);
}
/** 나와 다른 사람이 같은 칸 · 같은 분류어 행을 서로 다르게 고친 규칙 이름 — 이어서 고치면 내 값이 남는다 */
export function bothChanged(base: PolicyBody, mine: PolicyBody, next: PolicyBody): string[] {
  const theirs = policyChanges(base, next);
  return policyChanges(base, mine).flatMap((c) => {
    const t = theirs.find((x) => x.label === c.label);
    if (!t) return [];
    if (c.k === 'sfx') {
      const [b, m, n] = [base, mine, next].map((p) => p.model.entitySuffix) as [Sfx, Sfx, Sfx];
      return [...new Set([...b, ...m, ...n].map((x) => x.w))].filter((w) => w && clash(abbrOf(b, w), abbrOf(m, w), abbrOf(n, w))).map((w) => `엔터티 분류어 ‘${w}’`);
    }
    const hit = c.k === 'naming' || c.k === 'input' ? c.to !== t.to : clash(policyRule(base, c.k, c.f), policyRule(mine, c.k, c.f), policyRule(next, c.k, c.f));
    return hit ? [c.label] : [];
  });
}

/* ---------- 글 ---------- */

const p2 = (n: number) => String(n).padStart(2, '0');
/** YYYY-MM-DD HH:mm(이 기기 시간대). 없으면 — */
export function stamp(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
}
/** 변경자 — 저장한 적이 없으면 공통표준 기본값, 지워진 계정은 — */
export const byText = (by: { id: string; name: string | null } | null): string => (by ? (by.name ?? '—') : '공통표준 기본값');
export const whenText = (p: Pick<RulePolicy, 'at' | 'by'>): string => `적용 ${stamp(p.at)} · ${byText(p.by)}`;
