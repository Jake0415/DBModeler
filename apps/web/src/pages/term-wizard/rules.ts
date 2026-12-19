/**
 * 용어 자동분석 마법사(SC-35) 순수 규칙 — 주소 · 분석 조건 · 화면 글 · ④ 항목 · ⑤ 행 · 그사이 바뀜 · 저장 본문.
 * 분해 · 점수 · 상태는 서버(rules analyzeTerms)가 준 것만 쓴다. 문구는 목업 term-wizard.html 그대로.
 */
import { defaultTermOptions, TERM_DRAFT_LIMITS, TERM_LIMITS, type StdAlignField, type StdAlignValue, type StdAlignValues, type StdAlignWizardChange, type TermAlt, type TermDraft, type TermOptions, type TermPart, type TermRow, type TermState } from '@neodb/domain';
import { STD_NA_RULES, termRequests, type termPicks } from '@neodb/rules';
import type { BandStep } from '../standardize/band';
import { HANDOFF_KEY } from './handoff';
import { itemKey } from './port';

export const STEPS = ['대상 선택', '분석 결과', '단어 구성', '용어 등록', '모델 반영'] as const;
export type Step = TermDraft['step'];

/* ---------- 주소 ---------- */

export interface WizSearch {
  area: string | null;
  from: 'standardize' | 'model';
  /** 모델 맥락 — 엔터티 · 속성(id 또는 이름) */
  e: string;
  a: string;
  ents: string[];
  rows: string | null;
  auto: boolean;
  resume: boolean;
  basis: TermOptions['basis'];
  range: TermOptions['range'];
}
export function parseWizSearch(search: string): WizSearch {
  const q = new URLSearchParams(search);
  return {
    area: q.get('area') || null,
    from: ['standardize', 'std'].includes(q.get('from') ?? '') ? 'standardize' : 'model',
    e: q.get('e') ?? '',
    a: q.get('a') ?? '',
    ents: (q.get('ents') ?? '').split(',').filter(Boolean),
    rows: q.get('rows') || null,
    auto: q.get('auto') === '1',
    resume: q.get('resume') === '1',
    basis: q.get('basis') === 'p' ? 'physical' : 'logical',
    range: q.get('range') === 'all' ? 'all' : 'todo',
  };
}
/** 표준 맞추기에서 넘긴 행(E:엔터티 | A:엔터티.속성, @s = 세션 저장) → 행 열쇠. 넘긴 것이 없으면 null */
export function handoffKeys(rows: string | null, areaId: string): string[] | null {
  if (!rows) return null;
  let list = rows.split('|');
  if (rows === '@s') {
    try {
      const h = JSON.parse(sessionStorage.getItem(HANDOFF_KEY) ?? 'null') as { area?: unknown; rows?: unknown } | null;
      if (h?.area !== areaId || !Array.isArray(h.rows)) return null;
      list = h.rows.filter((x): x is string => typeof x === 'string');
    } catch {
      return null;
    }
  }
  return list.flatMap((k) => {
    const id = k.slice(2);
    if (k.startsWith('E:') && id) return [`entity:${id}:${id}`];
    const at = id.indexOf('.');
    return k.startsWith('A:') && at > 0 ? [`attr:${id.slice(0, at)}:${id.slice(at + 1)}`] : [];
  });
}

/* ---------- ① 분석 조건 ---------- */

export interface WizForm {
  basis: TermOptions['basis'];
  range: TermOptions['range'];
  max: number;
  prio: TermOptions['prio'];
  sep: string;
  strip: string;
  suffix: string;
  na: string;
  entityRows: boolean;
}
/** 분석 조건 → 입력 칸 */
export function formFrom(o: TermOptions): WizForm {
  return {
    basis: o.basis, range: o.range, max: o.max, prio: o.prio, sep: o.sep, entityRows: o.entityRows,
    strip: o.strip.map((c) => (c === ' ' ? '공백' : c)).join(' '),
    suffix: Object.entries(o.suffix).map(([w, s]) => `${w} = ${s}`).join('\n'),
    na: (o.naRules ?? STD_NA_RULES).join('\n'),
  };
}
export const formOf = (sep: string): WizForm => formFrom(defaultTermOptions(sep));
const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);
/** 입력 칸 → 분석 조건 */
export function optionsOf(f: WizForm, newWords: Readonly<Record<string, string>>): TermOptions {
  const suffix = lines(f.suffix).flatMap((l): Array<[string, string]> => {
    const [w, s, ...rest] = l.split('=').map((x) => x.trim());
    return w && s && !rest.length ? [[w, s]] : [];
  });
  const na = lines(f.na).slice(0, TERM_LIMITS.naRules);
  return {
    basis: f.basis, range: f.range, max: f.max, prio: f.prio, sep: f.sep, entityRows: f.entityRows,
    strip: [...new Set(f.strip.split(/\s+/).flatMap((t) => (t === '공백' ? [' '] : [...t])))].slice(0, TERM_LIMITS.strip),
    suffix: Object.fromEntries(suffix.slice(0, TERM_LIMITS.suffix)),
    naRules: na.join('\n') === STD_NA_RULES.join('\n') ? null : na,
    newWords: { ...newWords },
  };
}

/* ---------- ② ③ ---------- */

export const STATE: Readonly<Record<TermState, { cls: string; label: string }>> = {
  std: { cls: 'b-success', label: '이미 표준' },
  req: { cls: '', label: '신청 중' },
  comb: { cls: 'b-info', label: '조합 가능' },
  unknown: { cls: 'b-warning', label: '미등록 단어 포함' },
  suspect: { cls: 'b-danger', label: '1음절 의심' },
  na: { cls: '', label: '비대상' },
  ex: { cls: 'b-ex', label: '예외' },
};
/** 칩 · 요약에 나오는 상태 — ‘신청 중’(목업에 없는 상태)은 있을 때만 */
export const statesOf = (rows: readonly TermRow[]): TermState[] =>
  (Object.keys(STATE) as TermState[]).filter((k) => k !== 'req' || rows.some((r) => r.state === 'req'));

export function whyOf(r: TermRow, basis: TermOptions['basis']): string {
  const a = r.alts[0];
  if (r.state === 'na') return r.auto ? `비대상 규칙 ${r.rule} 일치` : '비대상';
  if (r.state === 'ex') return '예외';
  if (r.state === 'std' && !r.actionable) return `모델에서 표준 판정${a ? ` · ${a.why}` : ''}`;
  return a ? a.why : `분해 후보 없음${basis === 'physical' ? ' — 물리명 없음' : ''}`;
}
export const typeLabel = (t: string | null | undefined, len: number | null | undefined, scale: number | null | undefined): string =>
  t ? `${t}${len == null ? '' : `(${len}${scale == null ? '' : `,${scale}`})`}` : '';

/** 조각 배지 — 색 · 글 · 설명 */
export function partLook(p: TermPart): { cls: string; text: string; tip: string } {
  const src = p.src === 'common' ? '공통' : p.src === 'org' ? '기관' : '';
  const look = {
    unknown: { cls: 'b-warning tw-unk', text: `(미등록) ${p.w}`, tip: '미등록 조각' },
    pending: { cls: '', text: `${p.w} · 신청 중`, tip: '승인 대기 단어' },
    bad: { cls: 'b-danger', text: p.w, tip: '사용 불가 단어' },
    new: { cls: 'b-violet', text: `${p.w} · 새 단어`, tip: '새 단어' },
    word: { cls: p.src === 'common' ? 'b-success' : 'b-info', text: p.w, tip: `${src} 단어` },
  }[p.kind];
  return { ...look, tip: `${look.tip}${p.abbr && p.kind !== 'unknown' ? ` · ${p.abbr}` : ''}` };
}
/** 화면에 늘어놓는 대안 — 직접 고친 것이 먼저, 다음은 점수순(고른 것을 앞으로 옮기지 않아 자리가 흔들리지 않는다) */
export const altList = (r: TermRow): TermAlt[] => [...r.alts].sort((a, b) => Number(b.edited) - Number(a.edited) || b.score - a.score);
export const wordsOf = (a: TermAlt): string[] => a.parts.map((p) => p.w);
export const editWords = (a: TermAlt, i: number, w: string): string[] => a.parts.map((p, k) => (k === i ? w : p.w));
export const rowName = (r: TermRow): string => `${r.entityName}.${r.kind === 'entity' ? '테이블명' : r.name}`;

/* ---------- ④ 용어 등록 ---------- */

export type Tag = { cls: string; text: string };
export interface RegItem {
  key: string;
  kind: 'word' | 'term' | 'entity-term';
  label: '단어' | '용어' | '엔터티 용어' | '미등록 단어';
  name: string;
  abbr: string;
  /** 도메인 이름(없으면 —) */
  dom: string;
  parts: TermPart[];
  /** 나온 행 */
  at: TermRow[];
  where: string;
  unknown: boolean;
  /** 신청 중 — 고를 수 없음 */
  open: boolean;
  tag: Tag;
  /** 처음 체크 */
  on: boolean;
}
export interface RegCtx {
  domains: Readonly<Record<string, { name: string }>>;
  suggest: Readonly<Record<string, string>>;
  inBasket(kind: RegItem['kind'], name: string): boolean;
  /** 후보 이름 → 상태 이름 */
  cands: ReadonlyMap<string, string>;
}
/** 포함한 행 → 신청할 것(새 단어 → 용어 → 미등록 단어) */
export function regList(rows: readonly TermRow[], ctx: RegCtx): RegItem[] {
  const q = termRequests(rows);
  const by = new Map(rows.map((r) => [r.key, r]));
  const item = (x: Pick<RegItem, 'key' | 'kind' | 'label' | 'name' | 'abbr' | 'dom'> & { at: string[]; parts?: TermPart[]; openTag?: string | null }): RegItem => {
    const { openTag = null, at: keys, ...rest } = x;
    const at = keys.flatMap((k) => by.get(k) ?? []);
    const unknown = x.label === '미등록 단어';
    const basket = !unknown && ctx.inBasket(x.kind, x.name);
    const cand = ctx.cands.get(x.name);
    const tag: Tag = openTag ? { cls: '', text: openTag } : basket ? { cls: 'b-info', text: '바구니에 있음' } : cand ? { cls: '', text: `후보 ${cand}` } : unknown ? { cls: 'b-warning', text: '미등록 — 후보만 가능' } : { cls: '', text: '등록 전' };
    return {
      ...rest, parts: x.parts ?? [], at, unknown, tag, open: !!openTag, on: !openTag && !basket && !cand,
      where: `${at.slice(0, 3).map(rowName).join(', ')}${at.length > 3 ? ` 외 ${at.length - 3}곳` : ''}`,
    };
  };
  return [
    ...q.words.map((w) => item({ key: w.key, kind: 'word', label: '단어', name: w.name, abbr: w.abbr, dom: '—', at: w.at })),
    ...q.terms.map((t) => {
      // 같은 이름이라도 행마다 나누기가 다를 수 있다 — 약어 · 도메인 · 조각을 대표 행 하나(엔터티 용어면 테이블명 행)의 분해에서
      const at = t.at.flatMap((k) => by.get(k) ?? []);
      const alt = (t.kind === 'entity-term' ? at.find((r) => r.kind === 'entity') : at[0])?.alts[0];
      const domainId = alt ? alt.domainId : t.domainId;
      return item({
        key: t.key, kind: t.kind, label: t.kind === 'term' ? '용어' : '엔터티 용어', name: t.name, abbr: alt?.phys ?? t.abbr, at: t.at,
        dom: t.kind === 'entity-term' ? '엔터티 용어' : (domainId && ctx.domains[domainId]?.name) || '—',
        parts: alt?.parts ?? [], openTag: t.openDoc ? `신청 중 · ${t.openDoc}` : t.openHidden ? '신청 중' : null,
      });
    }),
    ...q.unknown.map((u) => item({ key: u.key, kind: 'word', label: '미등록 단어', name: u.name, abbr: ctx.suggest[u.name] ?? '', dom: '—', at: u.at })),
  ];
}
export function regSum(rows: readonly TermRow[], L: readonly RegItem[]) {
  const live = rows.filter((r) => r.actionable && r.state !== 'na' && r.alts[0]).map((r) => r.alts[0]!);
  const n = (f: (x: RegItem) => boolean) => L.filter(f).length;
  return {
    word: n((x) => x.label === '단어'),
    term: n((x) => x.kind !== 'word'),
    unknown: n((x) => x.unknown),
    have: live.filter((a) => a.termId).length,
    blocked: live.filter((a) => !a.termId && (a.unknown.length || a.parts.some((p) => p.kind === 'bad'))).length,
  };
}

/* ---------- ⑤ 모델 반영 ---------- */

/** 표준 맞추기 목록에서 읽은 지금 타입 */
export interface ItemType { t: string | null; len: number | null; scale: number | null }
type Pick1 = ReturnType<typeof termPicks>[number];
interface Pair { cur: string; next: string }
export interface ApplyRow {
  key: string;
  row: TermRow;
  pick: Pick1['pick'];
  change: StdAlignWizardChange | null;
  res: 'ok' | 'req' | 'name' | 'na';
  label: string;
  cls: string;
  sub: string | null;
  name: Pair;
  phys: Pair;
  type: Pair;
  /** 처음 체크 */
  on: boolean;
  /** 서버가 계산하지 못한 까닭(없어진 대상은 ‘그사이 바뀜’에서) */
  skip: string | null;
}
const SKIP_WHY: Readonly<Record<string, string>> = { not_allowed: '지금은 이 처리를 할 수 없습니다', no_term: '연결할 용어가 없습니다', no_doc: '신청 문서를 찾을 수 없습니다', no_why: '사유가 없습니다' };
const str = (v: StdAlignValue | undefined) => (v == null ? '' : String(v));
const num = (v: StdAlignValue | undefined) => (typeof v === 'number' ? v : null);

/** 포함한 행 중 모델이 바뀌는 것. changes = 미리보기(읽기 전 · 조회 전용이면 null — 제안값으로 보인다). changes · types 열쇠 = itemKey(종류, 엔터티, 속성 — F-1212) */
export function applyRows(rows: readonly TermRow[], picks: readonly Pick1[], changes: ReadonlyMap<string, StdAlignWizardChange> | null, types: ReadonlyMap<string, ItemType>): ApplyRow[] {
  const by = new Map(rows.map((r) => [r.key, r]));
  return picks.flatMap((p): ApplyRow[] => {
    const row = by.get(p.key)!;
    const c = changes?.get(itemKey(p.pick)) ?? null;
    if (c && !c.skip && !Object.keys(c.fields).length) return [];
    const alt = row.alts[0];
    const bad = !alt || alt.unknown.length > 0 || alt.parts.some((x) => x.kind === 'bad');
    const look = {
      apply_term: { res: 'ok', label: '표준', cls: 'b-success' },
      wait_term: { res: 'req', label: `신청 중 · ${p.pick.docId}`, cls: '' },
      mark_na: { res: 'na', label: '비대상', cls: 'b-end' },
      name_only: bad ? { res: 'name', label: '미등록 유지', cls: 'b-warning' } : { res: 'name', label: '조합 가능(신청 전)', cls: 'b-info' },
    }[p.pick.action as 'apply_term' | 'wait_term' | 'mark_na' | 'name_only'] as Pick<ApplyRow, 'res' | 'label' | 'cls'>;
    const pair = (k: StdAlignField, cur: string, guess = cur): Pair => {
      const f = c?.fields[k];
      return f ? { cur: str(f.before), next: str(f.after) } : { cur, next: c ? cur : guess };
    };
    const na = p.pick.action === 'mark_na';
    const t0 = types.get(itemKey(row));
    const now = (k: 't' | 'len' | 'scale') => c?.fields[k]?.before ?? t0?.[k] ?? null;
    const next = (k: 't' | 'len' | 'scale') => { const f = c?.fields[k]; return f ? f.after : now(k); };
    const type = (g: typeof now) => (row.kind === 'entity' ? '' : typeLabel(str(g('t')), num(g('len')), num(g('scale'))));
    return [{
      key: p.key, row, pick: p.pick, change: c, ...look, on: p.on,
      sub: na ? `자동분석 비대상 규칙 ${row.rule}` : null,
      name: row.kind === 'entity' ? { cur: row.name, next: row.name } : pair('name', row.name, na || !alt ? row.name : alt.term),
      phys: pair('phys', row.phys, na || bad ? row.phys : alt.phys),
      type: { cur: type(now), next: type(next) },
      skip: c?.skip && c.skip !== 'gone' ? (SKIP_WHY[c.skip] ?? c.skip) : null,
    }];
  });
}
export function modelSum(L: readonly ApplyRow[], on: (x: ApplyRow) => boolean, stale: (x: ApplyRow) => boolean) {
  const O = L.filter(on);
  const n = (r: ApplyRow['res']) => O.filter((x) => x.res === r).length;
  const kept = L.filter((x) => stale(x) && !on(x)).length;
  return { on: O.length, ok: n('ok'), req: n('req'), name: n('name'), na: n('na'), skip: L.length - O.length - kept, kept };
}

/* ---------- 그사이 바뀜(WC-02) ---------- */

const FIELD_LABEL: Readonly<Record<StdAlignField, string>> = { name: '논리명', phys: '물리명', t: '타입', len: '길이', scale: '소수점', domain: '도메인', term: '용어', s: '표준 상태', doc: '신청 문서', cand: '후보 연결', why: '사유' };
const S_LABEL: Readonly<Record<string, string>> = { ok: '표준', ex: '예외', na: '비대상', req: '신청 중', comb: '조합 가능', unreg: '미등록' };
/** 분석 때 본 값 */
export interface Base {
  values: StdAlignValues;
  st: TermRow['st'];
  /** 분석 때의 타입을 안다 — 판정 목록 순번이 분석과 다르면 모른다 */
  typed: boolean;
}
export interface Stale { gone: boolean; fields: Array<{ key: StdAlignField; label: string; was: string; now: string }>; sig: string }
export function baseOf(rows: readonly TermRow[], types: ReadonlyMap<string, ItemType> | null): Map<string, Base> {
  return new Map(rows.map((r) => {
    const t = r.kind === 'attr' ? types?.get(itemKey(r)) : undefined;
    return [r.key, { st: r.st, typed: r.kind !== 'attr' || !!t, values: { name: r.name, phys: r.phys, ...(t ? { t: t.t, len: t.len, scale: t.scale } : {}) } }];
  }));
}
const norm = (v: StdAlignValue | undefined) => (v === '' || v === false || v === undefined ? null : v);
const show = (k: StdAlignField, v: StdAlignValue | undefined) => (norm(v) === null ? '없음' : k === 's' ? (S_LABEL[String(v)] ?? String(v)) : String(v));
/** 분석 때 값 ↔ 지금 값(미리보기 was — 그 처리가 쓰는 칸) */
export function staleOf(base: Base, c: StdAlignWizardChange): Stale | null {
  if (c.skip === 'gone') return { gone: true, fields: [], sig: 'gone' };
  const keys = Object.keys(c.was) as StdAlignField[];
  const fields = keys.filter((k) => Object.hasOwn(base.values, k) && norm(base.values[k]) !== norm(c.was[k])).map((k) => ({ key: k, label: FIELD_LABEL[k], was: show(k, base.values[k]), now: show(k, c.was[k]) }));
  // 분석 때 타입을 모르는데 타입을 덮어쓰면 — 확인하게 한다
  if (!base.typed && (['t', 'len', 'scale'] as const).some((k) => c.fields[k])) {
    const v = (k: 't' | 'len' | 'scale') => c.was[k] ?? c.fields[k]?.before;
    fields.push({ key: 't', label: FIELD_LABEL.t, was: '분석 때 값 모름', now: typeLabel(str(v('t')), num(v('len')), num(v('scale'))) || '없음' });
  }
  // 표준 상태는 처음에 판정으로만 안다 — 그사이 예외 · 비대상이 된 것을 잡는다
  const s = c.was.s;
  if (!Object.hasOwn(base.values, 's') && (s === 'ex' || s === 'na') && base.st !== s) fields.push({ key: 's', label: FIELD_LABEL.s, was: base.st === 'req' ? '신청 중' : '미준수', now: show('s', s) });
  return fields.length ? { gone: false, fields, sig: JSON.stringify(fields.map((f) => [f.key, f.now])) } : null;
}
/** 처음 본 미리보기 값을 분석 때 값에 더한다(목록에 없던 칸 — 표준 상태 · 신청 문서 …) */
export const learnBase = (base: Base, c: StdAlignWizardChange): Base => ({ ...base, values: { ...c.was, ...base.values } });

/* ---------- 이어서 하기 ---------- */

export interface DraftInput {
  step: Step; maxStep: Step; ver: number; options: TermOptions; entities: string[]; rows: readonly TermRow[];
  /** 사용자가 바꾼 포함 · 고른 나누기 · ⑤ · ④ 체크(행 열쇠 · 요청 열쇠) */
  inc: Readonly<Record<string, boolean>>; chosen: Readonly<Record<string, string[]>>; apply: Readonly<Record<string, boolean>>; requests: Readonly<Record<string, boolean>>;
  filter: TermState | null; listAll: boolean; current: string | null; docIds: string[];
}
export const included = (r: TermRow, inc: Readonly<Record<string, boolean>>): boolean => r.actionable && (inc[r.key] ?? true);
/** 저장 본문 — 열쇠만(이름 없음). 행이 많으면 한도까지 — 고친 행부터 */
export function draftOf(d: DraftInput): TermDraft {
  const touched = (r: TermRow) => Object.hasOwn(d.inc, r.key) || Object.hasOwn(d.chosen, r.key) || Object.hasOwn(d.apply, r.key);
  const list = [...d.rows.filter(touched), ...d.rows.filter((r) => !touched(r))].slice(0, TERM_DRAFT_LIMITS.rows);
  const rows: TermDraft['rows'] = {};
  for (const r of list) rows[r.key] = { inc: included(r, d.inc), ...(d.chosen[r.key] ? { words: d.chosen[r.key]! } : {}), ...(Object.hasOwn(d.apply, r.key) ? { apply: d.apply[r.key]! } : {}) };
  return {
    v: 2, step: d.step, maxStep: Math.max(d.step, d.maxStep) as Step, ver: d.ver, options: d.options, entities: d.entities.slice(0, TERM_DRAFT_LIMITS.rows), rows,
    requests: Object.fromEntries(Object.entries(d.requests).slice(0, TERM_DRAFT_LIMITS.rows)), filter: d.filter, listAll: d.listAll, current: d.current, docIds: d.docIds.slice(-TERM_DRAFT_LIMITS.docs),
  };
}

/* ---------- ‘처음 표준화’ 띠 ---------- */

/** 표준 맞추기 띠를 이 화면 기준으로 — ②는 [표준 맞추기] 버튼, ③은 여기서 한다 */
export function wizBandSteps(b: { steps: BandStep[] }, areaId: string): BandStep[] {
  return b.steps.map((s) => ({
    ...s,
    acts: s.acts.map((a) => {
      if (s.n === 3 && a.t === 'btn' && a.href.startsWith('/term-wizard')) return { t: 'note' as const, text: '아래에서 용어를 만들어 신청합니다' };
      if (s.n === 2 && a.t === 'note' && a.text.startsWith('아래 목록')) return { t: 'btn' as const, href: `/standardize?area=${encodeURIComponent(areaId)}&f=todo`, label: '표준 맞추기', primary: false };
      return a;
    }),
  }));
}
