import { setImmediate as nextTurn } from 'node:timers/promises';
import {
  TERM_DRAFT_LIMITS, TERM_LIMITS, TERM_ROW_KEY_RE, parseTermDraft, parseTermOptions, termRowKey, type TermDraft, type TermOptions, type TermRow, type TermTarget,
} from '@neodb/domain';
import { STD_NA_RULES, analyzeTerms, type ModelCheckModel, type StdJudgeRow, type TermLexicon } from '@neodb/rules';
import { fail } from '../common/errors.js';

/**
 * 용어 자동분석 서버의 순수 계산(T-P3-602b) — 요청 검사 · 판정 행 → 분석 대상 · 나눠 계산. 분해 · 점수 · 상태는 @neodb/rules term-analysis 하나.
 */
type O = Record<string, unknown>;
const isObj = (v: unknown): v is O => !!v && typeof v === 'object' && !Array.isArray(v);
const bad = (field: string, label = '분석 조건') => fail('VALIDATION_FORMAT', { label }, { field });

/** DB(text · jsonb)에 넣을 수 없는 글자 — NUL · 짝이 없는 대리 문자 */
function unstorable(v: unknown): boolean {
  if (typeof v === 'string') return v.includes('\0') || /\p{Surrogate}/u.test(v);
  if (Array.isArray(v)) return v.some(unstorable);
  return isObj(v) && Object.entries(v).some(([k, x]) => unstorable(k) || unstorable(x));
}

/* ---------- 요청 ---------- */

export interface AnalysisRequest {
  /** 적지 않은 단어 연결자(sep)는 검수 기준의 기호 */
  optionsWith(sep: string): TermOptions;
  entities: ReadonlySet<string> | null;
  rowKeys: ReadonlySet<string> | null;
  chosen: Record<string, string[]>;
}

const KEYS = new Set(['options', 'entities', 'rowKeys', 'chosen']);
const ROW_KEYS_MAX = 5000;

export function parseAnalysisRequest(raw: unknown): AnalysisRequest {
  if (!isObj(raw)) throw bad('options');
  const extra = Object.keys(raw).find((k) => !KEYS.has(k));
  if (extra) throw bad(extra);
  const read = (sep: string) => parseTermOptions(raw.options, sep);
  const first = read('_');
  if (!first.ok) throw bad(first.field === 'options' ? 'options' : `options.${first.field}`);
  if (unstorable(raw.options)) throw bad('options');
  const list = (field: 'entities' | 'rowKeys', max: number, ok: (s: string) => boolean): Set<string> | null => {
    const v = raw[field];
    if (v === undefined) return null;
    if (!Array.isArray(v) || !v.length || v.length > max || !v.every((x) => typeof x === 'string' && ok(x))) throw bad(field, '분석할 항목');
    return new Set(v as string[]);
  };
  const entities = list('entities', TERM_LIMITS.entities, (s) => s.length <= 64);
  const rowKeys = list('rowKeys', ROW_KEYS_MAX, (s) => TERM_ROW_KEY_RE.test(s));
  const chosen = raw.chosen === undefined ? {} : raw.chosen;
  const word = (x: unknown) => typeof x === 'string' && x.length >= 1 && x.length <= 100 && !unstorable(x);
  if (!isObj(chosen) || Object.keys(chosen).length > ROW_KEYS_MAX
    || !Object.entries(chosen).every(([k, v]) => TERM_ROW_KEY_RE.test(k) && Array.isArray(v) && v.length <= TERM_LIMITS.parts && v.every(word))) throw bad('chosen', '고른 분해');
  return {
    entities, rowKeys, chosen: chosen as Record<string, string[]>,
    optionsWith: (sep) => { const o = read(sep); return o.ok ? o.value : first.value; },
  };
}

/** 저장할 분석 — domain parseTermDraft + 크기 · 저장할 수 없는 글자. 받은 그대로 돌려준다(적지 않은 조건을 기본값으로 굳히지 않는다) */
export function parseDraftBody(raw: unknown): TermDraft {
  const p = parseTermDraft(raw);
  if (!p.ok) throw bad(p.field, '저장할 분석');
  if (Buffer.byteLength(JSON.stringify(raw)) > TERM_DRAFT_LIMITS.bytes || unstorable(raw)) throw bad('body', '저장할 분석');
  return raw as TermDraft;
}

/* ---------- 대상 ---------- */

/** 판정에 넘길 모델 — 이름이 아주 길면 잘라 넘긴다(단어 분해가 이름 길이 × 사전 크기만큼 돈다). 원본은 바꾸지 않는다 */
export function shortNames(m: ModelCheckModel): ModelCheckModel {
  const cut = <T extends { name: string }>(x: T): T => (x.name.length > TERM_LIMITS.name ? { ...x, name: x.name.slice(0, TERM_LIMITS.name) } : x);
  return { ...m, entities: m.entities.map((e) => ({ ...cut(e), attrs: e.attrs.map(cut) })) };
}

/** 표준 판정 행 → 분석 대상. domains = 이 영역에서 볼 수 있는 도메인 id(그 밖의 연결은 싣지 않는다 — R-28) */
export function targetsOf(
  model: ModelCheckModel, rows: readonly StdJudgeRow[], o: { entities: ReadonlySet<string> | null; rowKeys: ReadonlySet<string> | null; entityRows: boolean }, domains: ReadonlySet<string>,
): TermTarget[] {
  const ents = new Map(model.entities.map((e) => [e.id, { e, attrs: new Map(e.attrs.map((a) => [a.id, a])) }]));
  const out: TermTarget[] = [];
  for (const r of rows) {
    const x = ents.get(r.e);
    if (!x || (o.entities && !o.entities.has(r.e))) continue;
    const item = r.entRow ? x.e : x.attrs.get(r.ai ?? '');
    if (!item || (r.entRow && !o.entityRows)) continue;
    const dom = r.entRow ? undefined : model.extra?.attrs?.[item.id]?.domain;
    const t: TermTarget = {
      kind: r.entRow ? 'entity' : 'attr', entityId: r.e, itemId: item.id, entityName: x.e.name, name: item.name, phys: item.phys ?? '', st: r.st, code: r.code, domainId: dom && domains.has(dom) ? dom : null,
    };
    if (!o.rowKeys || o.rowKeys.has(termRowKey(t))) out.push(t);
  }
  return out;
}

/**
 * 진행 중 신청의 순서 — rules termLexicon은 같은 이름이면 뒤의 것을 쓴다. 볼 수 있는 문서 중 가장 먼저 올린 것이 남게 한다(입력 = 올린 순).
 */
export const orderOpen = <T>(open: readonly T[], seen: (x: T) => boolean): T[] => [...open.filter((x) => !seen(x)), ...open.filter(seen).reverse()];

/* ---------- 계산 ---------- */

/** ‘*’ 비교 — 정규식 되짚기 없이(사용자가 적은 규칙이라 별표가 많아도 멈추지 않게). rules stdNaMatch와 같은 답 */
function globMatch(value: string, rule: string): boolean {
  const p = rule.trim().toLowerCase(), v = value.trim().toLowerCase();
  if (!p) return false;
  const parts = p.split('*');
  if (parts.length === 1) return v === p;
  const head = parts[0]!, tail = parts[parts.length - 1]!;
  // 줄이 바뀌는 이름은 맞지 않는다(정규식 ‘.’과 같게)
  if (!/^.*$/.test(v) || v.length < head.length + tail.length || !v.startsWith(head) || !v.endsWith(tail)) return false;
  let at = head.length;
  for (const mid of parts.slice(1, -1)) {
    const i = v.indexOf(mid, at);
    if (i < 0) return false;
    at = i + mid.length;
  }
  return at <= v.length - tail.length;
}
/** 맞는 비대상 규칙 — 물리명 먼저(rules stdNaMatch와 같은 순서) */
export function naRuleOf(t: { name: string; phys: string }, rules: readonly string[]): string | null {
  return rules.find((r) => globMatch(t.phys, r)) ?? rules.find((r) => globMatch(t.name, r)) ?? null;
}

/** 이만큼 계산하면 다른 요청에 차례를 넘긴다 */
const TURN_MS = 20;
/** 한 번에 판정할 속성 수 */
const JUDGE_ATTRS = 200;

/** 표준 판정을 엔터티 묶음으로 나눠 부른다 — 판정은 엔터티끼리 서로 보지 않는다(엔터티 사이 같은 속성 id의 표시는 toDdlExtra가 이미 뺀다) */
export async function judgeInChunks(model: ModelCheckModel, judge: (part: ModelCheckModel) => readonly StdJudgeRow[]): Promise<StdJudgeRow[]> {
  const out: StdJudgeRow[] = [];
  let from = 0, attrs = 0;
  for (let i = 0; i < model.entities.length; i++) {
    attrs += model.entities[i]!.attrs.length;
    if (attrs < JUDGE_ATTRS && i < model.entities.length - 1) continue;
    if (from) await nextTurn();
    out.push(...judge({ ...model, entities: model.entities.slice(from, i + 1) }));
    from = i + 1;
    attrs = 0;
  }
  return out;
}

/**
 * rules analyzeTerms를 조금씩 나눠 부른다. 결과는 한 번에 부른 것과 같다(행 순서 포함). 다른 점은 세 가지 —
 * 비대상 규칙은 여기서 맞춰 보고(globMatch) rules에는 ‘맞음(*)’ · ‘규칙 없음’만 넘긴다 · 200자를 넘는 이름은 나누지 않는다(대안 0개) ·
 * ‘미준수만’이어도 신청 중인 항목은 남긴다(목업 491줄 — ④에서 신청하면 바로 이 판정이 되는데, 빼면 ⑤에서 문서에 잇지 못한다).
 */
export async function analyzeInChunks(targets: readonly TermTarget[], o: TermOptions, lex: TermLexicon, chosen: Readonly<Record<string, readonly string[]>>): Promise<TermRow[]> {
  const rules = o.naRules ?? STD_NA_RULES;
  const cut = (s: string) => (s.length > TERM_LIMITS.name ? '' : s);
  const out: TermRow[] = [];
  let turn = performance.now();
  for (const t of targets) {
    if (performance.now() - turn > TURN_MS) { await nextTurn(); turn = performance.now(); }
    const rule = t.kind === 'attr' ? naRuleOf(t, rules) : null;
    const range = t.st === 'req' ? 'all' : o.range;
    const [row] = analyzeTerms([{ ...t, name: cut(t.name), phys: cut(t.phys) }], { ...o, range, naRules: rule === null ? [] : ['*'] }, lex, chosen);
    if (row) out.push({ ...row, name: t.name, phys: t.phys, rule: row.rule === null ? null : rule });
  }
  return out;
}

/** 볼 수 없는 문서에서 신청 중인 단어가 조각이면 ‘신청 중(번호 숨김)’으로 표시한다 — 약어 · 번호는 싣지 않는다 */
export const markHidden = (rows: readonly TermRow[], words: ReadonlySet<string>): TermRow[] =>
  rows.map((r) => ({ ...r, alts: r.alts.map((a) => (a.unknown.some((w) => words.has(w)) ? { ...a, openHidden: true } : a)) }));

/** 행이 쓰는 도메인 id */
export const usedDomainIds = (rows: readonly TermRow[]): string[] => [...new Set(rows.flatMap((r) => [r.domainId, ...r.alts.map((a) => a.domainId)]).filter((x): x is string => !!x))];
/** 미등록 조각 이름 */
export const unknownNames = (rows: readonly TermRow[]): string[] => [...new Set(rows.flatMap((r) => r.alts.flatMap((a) => a.unknown)))].filter((w) => !unstorable(w));
