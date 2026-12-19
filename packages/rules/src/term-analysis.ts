import {
  TERM_LIMITS, termRowKey,
  type CheckDictEntry, type CheckOpenItem, type StdAlignWizardPick, type TermAlt, type TermOptions, type TermPart, type TermRow, type TermTarget,
} from '@neodb/domain';
import { STD_NA_RULES, stdNaMatch } from './std-judge.js';

/**
 * 용어 자동분석(T-P3-601 · MD-56 — 목업 term-wizard.html segs · mkAlt · altsOf · judge · calcReg · applyRows). 순수 함수(DB · 시각 없음).
 * 목업과 다른 점: ① 도메인 추천은 고정 표(DOM_BY_LAST) 대신 이 영역의 표준 속성 관례 → 사전 용어 관례 ② 모델에서 배운 단어(MW)는 쓰지 않는다 — 표준 속성의 단어는 이미 사전에 있다.
 * 한 번 만든 어휘(termLexicon)를 모든 항목이 같이 쓴다.
 */

export interface TermSource {
  /** 단어 전부 + 이름을 볼 용어(종류 무관 — 단어만 쓴다) */
  dict: ReadonlyArray<CheckDictEntry & { src?: 'common' | 'org' }>;
  /** 사용 중인 용어 · 엔터티 용어 */
  terms: ReadonlyArray<{ id: string; kind: 'term' | 'entity-term'; name: string; abbr: string; domainId: string | null }>;
  domains: ReadonlyArray<{ id: string; name: string }>;
  /** 결재 중 신청 항목 — 볼 수 없는 문서는 doc null */
  open: readonly CheckOpenItem[];
  /** 이 영역 표준 속성의 도메인 관례(termDomainIndex) */
  areaDomains?: ReadonlyMap<string, string>;
}
interface TermHit { id: string; abbr: string; domainId: string | null }
export interface TermLexicon {
  word: ReadonlyMap<string, TermPart>;
  byAbbr: ReadonlyMap<string, readonly TermPart[]>;
  term: ReadonlyMap<string, TermHit>;
  openTerm: ReadonlyMap<string, string | null>;
  domainName: ReadonlyMap<string, string>;
  areaDomains: ReadonlyMap<string, string>;
  dictDomains: ReadonlyMap<string, string>;
  maxLen: number;
}

const kindKey = (kind: string, name: string) => `${kind}\u0000${name}`;

/** 이름의 끝 단어(가장 긴 것 — 이름 전체는 빼고) */
const lastWord = (name: string, lex: Pick<TermLexicon, 'word'>): string | null => {
  for (let i = 1; i < name.length; i++) if (lex.word.has(name.slice(i))) return name.slice(i);
  return null;
};
/** 끝 단어 → 가장 많이 쓴 도메인(같은 수면 먼저 나온 것) */
export function termDomainIndex(uses: ReadonlyArray<{ name: string; domainId: string | null }>, lex: Pick<TermLexicon, 'word'>): Map<string, string> {
  const count = new Map<string, Map<string, number>>();
  for (const u of uses) {
    const w = u.domainId ? lastWord(u.name, lex) : null;
    if (!w) continue;
    const m = count.get(w) ?? new Map<string, number>();
    m.set(u.domainId!, (m.get(u.domainId!) ?? 0) + 1);
    count.set(w, m);
  }
  return new Map([...count].map(([w, m]) => [w, [...m].reduce((a, b) => (b[1] > a[1] ? b : a))[0]]));
}

/** 어휘 — 사전 단어 · 결재 중 새 단어 · 새 단어로 지정한 조각(newWords: 이름 → 약어) */
export function termLexicon(src: TermSource, newWords: Readonly<Record<string, string>>): TermLexicon {
  const word = new Map<string, TermPart>();
  for (const x of src.dict) {
    if (x.kind !== 'word' || x.status === 'archived' || x.ver <= 0) continue;
    const cur = word.get(x.name);
    if (!cur || (cur.kind === 'bad' && x.status === 'active')) word.set(x.name, { w: x.name, abbr: x.abbr, kind: x.status === 'active' ? 'word' : 'bad', src: x.src ?? null, doc: null });
  }
  const openTerm = new Map<string, string | null>();
  for (const o of src.open) {
    if ((o.item.op ?? 'add') !== 'add') continue;
    if (o.item.kind === 'word') {
      if (word.get(o.item.name)?.kind !== 'word') word.set(o.item.name, { w: o.item.name, abbr: o.item.abbr ?? '', kind: 'pending', src: null, doc: o.doc });
    } else openTerm.set(kindKey(o.item.kind, o.item.name), o.doc);
  }
  for (const [w, abbr] of Object.entries(newWords)) if (!word.has(w)) word.set(w, { w, abbr, kind: 'new', src: null, doc: null });
  const byAbbr = new Map<string, TermPart[]>();
  let maxLen = 0;
  for (const p of word.values()) {
    byAbbr.set(p.abbr, [...(byAbbr.get(p.abbr) ?? []), p]);
    maxLen = Math.max(maxLen, p.w.length);
  }
  return {
    word, byAbbr, openTerm, maxLen,
    term: new Map(src.terms.map((t) => [kindKey(t.kind, t.name), { id: t.id, abbr: t.abbr, domainId: t.domainId }])),
    domainName: new Map(src.domains.map((d) => [d.id, d.name])),
    areaDomains: src.areaDomains ?? new Map(),
    dictDomains: termDomainIndex(src.terms.filter((t) => t.kind === 'term'), { word }),
  };
}

const unknownPart = (w: string): TermPart => ({ w, abbr: '', kind: 'unknown', src: null, doc: null });

/** 이름의 모든 나누기(60개까지) — 긴 단어부터, 모르는 글자는 다음 아는 단어까지 한 조각 */
function segments(name: string, lex: TermLexicon): TermPart[][] {
  const memo = new Map<string, TermPart[][]>();
  const go = (i: number, afterUnknown: boolean): TermPart[][] => {
    if (i >= name.length) return [[]];
    const key = `${i}|${afterUnknown}`;
    const done = memo.get(key);
    if (done) return done;
    const out: TermPart[][] = [];
    const put = (p: TermPart, rest: TermPart[][]) => { for (const r of rest) if (out.length < TERM_LIMITS.alts) out.push([p, ...r]); };
    for (let j = Math.min(name.length, i + lex.maxLen); j > i; j--) {
      const p = lex.word.get(name.slice(i, j));
      if (p) put(p, go(j, false));
    }
    if (!afterUnknown) for (let j = i + 1; j <= name.length; j++) {
      const w = name.slice(i, j);
      if (!lex.word.has(w)) put(unknownPart(w), go(j, true));
    }
    memo.set(key, out);
    return out;
  };
  return go(0, false);
}

/** 1음절 의심 — ‘명’과 단어 뒤 ‘자’는 뺀다 */
const suspects = (parts: readonly TermPart[]): string[] =>
  parts.filter((p, i) => p.kind !== 'unknown' && p.w.length === 1 && p.w !== '명' && !(p.w === '자' && i > 0 && parts[i - 1]!.kind !== 'unknown')).map((p) => p.w);

const termKind = (t: Pick<TermTarget, 'kind'>) => (t.kind === 'entity' ? 'entity-term' : 'term');

function domainOf(t: TermTarget, parts: readonly TermPart[], hit: TermHit | undefined, lex: TermLexicon): Pick<TermAlt, 'domainId' | 'domainBy'> {
  const none = { domainId: null, domainBy: null };
  if (t.kind === 'entity') return none;
  if (hit?.domainId) return { domainId: hit.domainId, domainBy: 'term' };
  if (t.st === 'ok' && t.domainId) return { domainId: t.domainId, domainBy: 'model' };
  const w = parts.at(-1)?.w ?? '';
  const area = lex.areaDomains.get(w), dict = lex.dictDomains.get(w);
  return area ? { domainId: area, domainBy: 'area' } : dict ? { domainId: dict, domainBy: 'dict' } : none;
}

function makeAlt(parts: TermPart[], t: TermTarget, o: TermOptions, lex: TermLexicon, x: { fix?: [string, string] | null; edited?: boolean } = {}): TermAlt {
  const fix = x.fix ?? null;
  const of = (k: TermPart['kind']) => parts.filter((p) => p.kind === k);
  const [unknown, pending, bad, fresh] = [of('unknown'), of('pending'), of('bad'), of('new')];
  const sus = suspects(parts);
  const term = parts.map((p) => p.w).join('');
  const key = kindKey(termKind(t), term);
  const hit = unknown.length ? undefined : lex.term.get(key);
  const open = !unknown.length && !hit && lex.openTerm.has(key);
  const doc = open ? lex.openTerm.get(key)! : null;
  const abbrs = parts.map((p) => p.abbr || '?');
  const last = parts.at(-1);
  const suffix = t.kind === 'entity' && last && last.kind !== 'unknown' && Object.hasOwn(o.suffix, last.w) ? o.suffix[last.w] : undefined;
  if (suffix) abbrs[abbrs.length - 1] = suffix.replace(/^[_\W]+/u, '');
  const dom = domainOf(t, parts, hit, lex);

  let score = 100 - unknown.reduce((n, p) => n + 30 + 4 * (p.w.length - 1), 0) - 15 * sus.length - 8 * pending.length - 25 * bad.length - 5 * fresh.length
    - (o.prio === 'long' ? 3 : 1) * Math.max(0, parts.length - 1) - (fix ? 4 : 0) + (hit ? 5 : 0);
  if (o.prio !== 'long') score += 3 * parts.filter((p) => p.src === o.prio).length;

  const why: string[] = [];
  if (!unknown.length && !pending.length && !bad.length && !fresh.length) why.push(`단어 ${parts.length}개 모두 일치`);
  for (const p of unknown) why.push(`미등록 ‘${p.w}’`);
  for (const p of fresh) why.push(`새 단어 ‘${p.w}’`);
  for (const p of pending) why.push(`승인 대기 ‘${p.w}’${p.doc ? ` ${p.doc}` : ''}`);
  for (const p of bad) why.push(`사용 중지 단어 ‘${p.w}’`);
  for (const w of sus) why.push(`1음절 ‘${w}’ 의심`);
  if (fix) why.push(`끝 ‘${fix[0]}’→분류어 ‘${fix[1]}’ 보정`);
  if (hit) why.push(`사전 용어 ${hit.id}`);
  else if (open) why.push(doc ? `신청 중 ${doc}` : '신청 중');
  if (dom.domainBy === 'area' || dom.domainBy === 'dict') why.push(`끝 단어 ${last!.w}→${lex.domainName.get(dom.domainId!) ?? dom.domainId}(${dom.domainBy === 'area' ? '이 영역' : '사전 용어'} 관례)`);
  else if (t.kind === 'attr' && !hit && !unknown.length && !dom.domainId) why.push('분류어 없음 — 도메인 직접 지정');

  return {
    parts, term, phys: hit?.abbr || abbrs.join(o.sep), score: Math.max(0, Math.min(100, score)), why: why.join(' · '), unknown: unknown.map((p) => p.w), sus,
    termId: hit?.id ?? null, openDoc: doc, openHidden: open && !doc, ...dom, fix, edited: x.edited ?? false,
  };
}

/** 끝 조각 → 분류어 보정 후보(목업 CLASS_FIX) */
const CLASS_FIX: ReadonlyArray<[string, string]> = [['일', '일자'], ['시각', '일시'], ['NO', '번호']];
const sigOf = (a: Pick<TermAlt, 'parts'>) => a.parts.map((p) => p.w).join('\u0000');

/** 분해 대안 — 점수가 높은 순(60개까지). 물리명 기준이면 약어로 단어를 찾는다 */
export function termAlternatives(t: TermTarget, o: TermOptions, lex: TermLexicon): TermAlt[] {
  const out: TermAlt[] = [];
  if (o.basis === 'physical') {
    const tokens = o.sep ? t.phys.split(o.sep).filter(Boolean) : t.phys ? [t.phys] : [];
    if (!tokens.length) return [];
    let combos: TermPart[][] = [[]];
    for (const k of tokens) {
      const ps = lex.byAbbr.get(k) ?? [{ ...unknownPart(k), abbr: k }];
      combos = combos.flatMap((c) => ps.map((p) => [...c, p])).slice(0, TERM_LIMITS.alts);
    }
    out.push(...combos.map((ps) => makeAlt(ps, t, o, lex)));
  } else {
    const name = o.strip.reduce((s, ch) => s.split(ch).join(''), t.name);
    out.push(...segments(name, lex).filter((ps) => ps.length).map((ps) => makeAlt(ps, t, o, lex)));
    for (const fix of CLASS_FIX) {
      const [from, to] = fix;
      if (name.endsWith(from) && name !== from && !name.endsWith(to) && lex.word.has(to)) out.push(...segments(name.slice(0, -from.length) + to, lex).map((ps) => makeAlt(ps, t, o, lex, { fix })));
    }
  }
  const seen = new Set<string>();
  return out.sort((a, b) => b.score - a.score).filter((a) => !seen.has(sigOf(a)) && !!seen.add(sigOf(a))).slice(0, TERM_LIMITS.alts);
}

function stateOf(t: TermTarget, a: TermAlt | undefined, naRules: readonly string[]): Pick<TermRow, 'state' | 'auto' | 'rule' | 'actionable'> {
  const r = (state: TermRow['state'], actionable: boolean, x: { auto?: boolean; rule?: string | null } = {}) => ({ state, actionable, auto: x.auto ?? false, rule: x.rule ?? null });
  if (t.st === 'ex') return r('ex', false);
  if (t.st === 'ok') return r('std', false);
  if (t.st === 'req') return r('req', true);
  const rule = t.kind === 'attr' ? stdNaMatch(t, naRules) : null;
  if (rule) return r('na', true, { auto: true, rule });
  if (t.st === 'na') return t.code === 'X-NA-RULE' ? r(judged(a), true) : r('na', false);
  return a?.termId ? r('std', true) : r(judged(a), true);
}
/** 표준이 아닌 항목의 상태(고른 분해 기준) */
function judged(a: TermAlt | undefined): 'unknown' | 'suspect' | 'comb' {
  return !a || a.unknown.length || a.parts.some((p) => p.kind === 'bad') ? 'unknown' : a.sus.length ? 'suspect' : 'comb';
}

/**
 * 분석 — 대상마다 한 행. chosen = 행 열쇠 → 고른 분해(조각 글자). 있던 대안이면 맨 앞으로, 없던 나누기면 직접 고친 대안으로 앞에 더한다.
 * 미준수만(range todo)이면 표준 · 예외 · 비대상을 빼되 비대상 규칙에 맞는 항목은 남긴다(BH-term-wizard-015 · 목업 491줄).
 * 신청 중은 남긴다 — ④에서 신청하면 바로 이 판정이 되는데, 빼면 ⑤에서 문서에 잇지 못한다.
 */
export function analyzeTerms(targets: readonly TermTarget[], o: TermOptions, lex: TermLexicon, chosen: Readonly<Record<string, readonly string[]>> = {}): TermRow[] {
  const naRules = o.naRules ?? STD_NA_RULES;
  const out: TermRow[] = [];
  for (const t of targets) {
    if (t.kind === 'entity' && !o.entityRows) continue;
    if (o.range === 'todo' && ['ok', 'ex', 'na'].includes(t.st) && !(t.kind === 'attr' && stdNaMatch(t, naRules))) continue;
    const key = termRowKey(t);
    let alts = termAlternatives(t, o, lex);
    const pick = Object.hasOwn(chosen, key) ? chosen[key]! : null;
    if (pick?.length) {
      const sig = pick.join('\u0000');
      const at = alts.find((a) => sigOf(a) === sig) ?? makeAlt(pick.map((w) => lex.word.get(w) ?? unknownPart(w)), t, o, lex, { edited: true });
      alts = [at, ...alts.filter((a) => sigOf(a) !== sig)];
    }
    out.push({ ...t, key, ...stateOf(t, alts[0], naRules), alts: alts.slice(0, o.max), altTotal: alts.length });
  }
  return out;
}

/* ---------- ④ 용어 등록 ---------- */

export interface TermRequests {
  /** key = 저장한 분석(TermDraft.requests)의 열쇠 — 그 조각 · 용어가 처음 나온 자리(이름 없이) */
  words: Array<{ key: string; name: string; abbr: string; at: string[] }>;
  /** openDoc 신청 중 문서 · openHidden 신청 중이지만 번호를 볼 수 없음 — 둘 다 고를 수 없다 */
  terms: Array<{ key: string; kind: 'term' | 'entity-term'; name: string; abbr: string; domainId: string | null; parts: string[]; openDoc: string | null; openHidden: boolean; at: string[] }>;
  /** 후보 큐로 보낼 미등록 조각 */
  unknown: Array<{ key: string; name: string; at: string[] }>;
}
/** 포함한 행의 고른 분해로 신청할 것을 모은다 — 같은 제안명에 테이블명이 하나라도 있으면 엔터티 용어(BH-term-wizard-048). 사전에 있는 용어는 뺀다 */
export function termRequests(rows: readonly TermRow[]): TermRequests {
  const words = new Map<string, TermRequests['words'][number]>(), terms = new Map<string, TermRequests['terms'][number]>(), unknown = new Map<string, TermRequests['unknown'][number]>();
  const add = <T extends { at: string[] }>(m: Map<string, T>, k: string, mk: () => T, at: string): T => {
    const v = m.get(k) ?? mk();
    if (!v.at.includes(at)) v.at.push(at);
    m.set(k, v);
    return v;
  };
  for (const r of rows) {
    const a = r.alts[0];
    if (!a || !r.actionable || r.state === 'na') continue;
    for (const [i, p] of a.parts.entries()) {
      if (p.kind === 'new') add(words, p.w, () => ({ key: `word:${r.key}:${i}`, name: p.w, abbr: p.abbr, at: [] }), r.key);
      if (p.kind === 'unknown') add(unknown, p.w, () => ({ key: `unknown:${r.key}:${i}`, name: p.w, at: [] }), r.key);
    }
    if (a.termId || a.unknown.length || a.parts.some((p) => p.kind === 'bad')) continue;
    const t = add(terms, a.term, (): TermRequests['terms'][number] => ({ key: `term:${r.key}`, kind: 'term', name: a.term, abbr: a.phys, domainId: a.domainId, parts: a.parts.map((p) => p.w), openDoc: a.openDoc, openHidden: a.openHidden, at: [] }), r.key);
    if (r.kind === 'entity' && t.kind === 'term') Object.assign(t, { kind: 'entity-term', abbr: a.phys, domainId: null, openDoc: a.openDoc, openHidden: a.openHidden });
  }
  return { words: [...words.values()], terms: [...terms.values()], unknown: [...unknown.values()] };
}

/* ---------- ⑤ 모델 반영 ---------- */

/**
 * 포함한 행 → 표준 맞추기 고름(요청 source wizard). 바뀌는 것이 없는 행은 뺀다. on = 처음 체크 — ‘이름만 맞춤’은 끈다(BH-term-wizard-063).
 * docOf = 방금 신청한 문서(용어 이름 → 신청번호) — 분석한 뒤 ④에서 신청한 것을 바로 잇는다.
 */
export function termPicks(rows: readonly TermRow[], docOf: Readonly<Record<string, string>> = {}): Array<{ key: string; pick: StdAlignWizardPick; on: boolean }> {
  const out: Array<{ key: string; pick: StdAlignWizardPick; on: boolean }> = [];
  for (const r of rows) {
    if (!r.actionable) continue;
    // F-1212 — 서버가 (entityId, itemId) 쌍으로 대상을 찾게 행의 엔터티를 늘 싣는다
    const base = { itemId: r.itemId, kind: r.kind, entityId: r.entityId };
    const push = (pick: Omit<StdAlignWizardPick, 'itemId' | 'kind'>, on = true) => out.push({ key: r.key, pick: { ...base, ...pick }, on });
    if (r.state === 'na') { push({ action: 'mark_na', why: `비대상 규칙 ${r.rule} 일치` }); continue; }
    const a = r.alts[0];
    if (!a) continue;
    if (a.termId) { push({ action: 'apply_term', termId: a.termId }); continue; }
    const proposal = { name: a.term, phys: a.phys, ...(a.domainId ? { domainId: a.domainId } : {}) };
    const docId = a.openDoc ?? (Object.hasOwn(docOf, a.term) ? docOf[a.term] : undefined);
    if (docId) { push({ action: 'wait_term', docId, proposal }); continue; }
    if (a.unknown.length || a.parts.some((p) => p.kind === 'bad')) {
      if (r.kind === 'attr' && a.term !== r.name) push({ action: 'name_only', proposal: { name: a.term } }, false);
    } else if ((r.kind === 'attr' && a.term !== r.name) || a.phys !== r.phys) push({ action: 'name_only', proposal }, false);
  }
  return out;
}
