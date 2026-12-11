/**
 * 관계 · FK 계획기(순수) — 목업 model.html fkPlan 844 ~ 887 · idLoop/loopMsg 842 · 843 · mnPlan 2148 · relCols/relOf/syncUk/cascadeChain 2918 ~ 2945 · makeRel 2946.
 * 목업은 속성 객체에 fk · fkg · fkp 표시를 달았지만, 문서(model-doc)는 FK를 관계의 fk 짝(child → parent)으로만 안다.
 * 그래서 ‘이 관계가 이미 그 키를 나른다’ = 관계 fk 짝에 그 부모 키가 있음, ‘다른 관계의 FK’ = 다른 관계 fk 짝의 child.
 * 계획(PlanRow)은 해소 창이 그대로 그리고, 확정하면 toFkPlan으로 model-doc FkPlan(안정 id · 미리보기 expect)을 만들어 applyFkPlan 한 번에 적용한다(M-1 · LG-R07).
 */
import * as Y from 'yjs';
import { attrExpect, newId, type AttrSnap, type EntitySnap, type FkPair, type FkPlan, type FkPlanRow, type LiveItems, type PlanIssue, type RelKind, type RelationInput, type RelationSnap } from '@neodb/model-doc';

export type RelType = 'nonid' | 'id' | 'one' | 'mn';
export const REL_LABEL: Record<RelType, string> = { nonid: '1:N 비식별', id: '1:N 식별', one: '1:1', mn: 'M:N' };
export const KCARD: Record<string, string> = { '0n': '0개 이상', '1n': '1개 이상', '01': '0~1개', '1': '정확히 1개' };
export const KOPT: Record<string, string> = { must: '반드시 있다', may: '없어도 된다' };
export const DELS: Record<string, string> = { none: '자식이 있으면 막기 (기본 · NO ACTION)', cascade: '자식 행도 지우기 (CASCADE)', setnull: '자식의 FK를 비우기 (SET NULL)' };

/** 계획에 쓰는 관계 — 문서의 관계 또는 아직 만들지 않은 관계(id는 미리 발급) */
export interface RelLike {
  id: string;
  from: string;
  to: string;
  kind: RelKind;
  fk: FkPair[];
  opt?: string;
  name?: string;
}
/** 자식에 내려보낼 부모 키 — 문서에 있는 속성(id) 또는 이 계획의 앞 행이 만드는 속성(id = null, up = 그 행) */
export interface KeyRef {
  id: string | null;
  name: string;
  phys: string;
  type: string | null;
  len: number | null;
  scale: number | null;
  dom: string | null;
  desc: string;
  pk: boolean;
  /** 확정 때 이 키의 타입 · 길이 · 소수 · 도메인을 덮어쓸 속성(FK 짝 바꾸기 — 부모 키). 미리보기 기준 비교에도 쓴다(TP2406c-02) */
  fit?: FitRef;
}
export interface FitRef {
  ent: string;
  attr: string;
}
export interface Seed {
  rel: RelLike;
  key: AttrSnap;
  /** key 타입 · 길이 · 소수 · 도메인의 출처 — 확정 때 같은 트랜잭션에서 key가 이 속성 값으로 바뀐다 */
  fit?: FitRef;
  /** FK로 쓸 자식 속성을 정해 둠(FK 후보 — 목업 fkPlan seeds x). 걸리는 것이 없으면 창에서 묻지 않는다 */
  x?: AttrSnap;
}
export interface Choice {
  choice?: 'use' | 'new';
  newN?: string;
}
export interface PlanRow {
  key: string;
  rel: RelLike;
  parent: EntitySnap;
  child: EntitySnap;
  k: KeyRef;
  /** 겹친 자식 속성(논리명 또는 물리명이 같음) */
  x: AttrSnap | null;
  self: boolean;
  idr: boolean;
  twin: boolean;
  /** 창에서 물을 행 */
  clash: boolean;
  canUse: boolean;
  why: string;
  def: 'use' | 'new';
  choice: 'auto' | 'new' | 'use';
  newN: string;
  newP: string;
  err: string;
  depth: number;
  /** 식별 관계로 이어진 행이면 앞 행 key */
  up: string | null;
  res: { name: string; phys: string };
}
export interface PlanResult {
  rows: PlanRow[];
  fail: string | null;
}
export interface PlanOpts {
  /** 아직 문서에 없는 엔터티(M:N 교차 엔터티) */
  ents?: Record<string, EntitySnap>;
  /** 계획에 함께 넣을 관계(만들 관계 — 순환 판정에도 쓴다) */
  rels?: RelLike[];
  /** 계획에서 뺄 관계(M:N 해소로 지울 관계) */
  drop?: string[];
}

export const eqi = (x: unknown, y: unknown) => String(x ?? '').trim().toLowerCase() === String(y ?? '').trim().toLowerCase();
const hasPhys = (p: string) => !!p && p !== '—';
/** 타입 계열(문자 · 숫자 · 날짜) — 논리 타입 축약(V · C · N · D …) 또는 물리 타입 이름 */
export function tFam(t: string | null): string {
  const b = String(t ?? '').toUpperCase();
  if (!b || b === '—') return '';
  if (/^(N|I|F|DEC|NUM|INT|FLOAT|DOUBLE|REAL)/.test(b)) return 'N';
  if (/^(D|DT|TS|TM|DATE|TIME)/.test(b)) return 'D';
  if (/^(V|C|CL|T|S|CHAR|CLOB|TEXT|STRING)/.test(b)) return 'C';
  return b;
}
export const keyOf = (a: AttrSnap): KeyRef => ({ id: a.id, name: a.name, phys: a.phys, type: a.type, len: a.len, scale: a.scale, dom: a.dom, desc: a.desc, pk: a.pk });

/** 모든 관계(문서 + 계획) — 지울 관계는 뺌 */
function allRels(items: LiveItems, o: PlanOpts): RelLike[] {
  const drop = new Set(o.drop ?? []);
  const extra = (o.rels ?? []).filter((r) => !items.relations.some((x) => x.id === r.id));
  return [...items.relations.filter((r) => !drop.has(r.id)), ...extra];
}
/** 자식 관계(재귀 포함 · M:N 제외) — 목업 childRels */
export const childRelsOf = (rels: RelLike[], eid: string) => rels.filter((r) => r.from === eid && r.kind !== 'mn');

/** 식별 관계 from → to가 고리 위에 있나 — to에서 식별 관계를 따라 from으로 돌아오면 true(목업 idLoop) */
export function idLoop(rels: RelLike[], from: string, to: string): boolean {
  const seen = new Set<string>();
  const st = [to];
  while (st.length) {
    const id = st.pop()!;
    if (id === from) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const x of childRelsOf(rels, id)) if (x.kind === 'id' && x.from !== x.to) st.push(x.to);
  }
  return false;
}
export const loopMsg = (p?: string, c?: string, g?: string) =>
  `식별 관계가 돌아옵니다(${[p, c, g ?? p].filter(Boolean).join(' → ')} …) — 키를 끝없이 내려보내게 되어 계획을 만들지 못했습니다. 아무것도 바꾸지 않았습니다 — 순환하는 관계 하나를 비식별로 바꾼 뒤 다시 하세요`;

/**
 * 부모 키를 자식에 내려보내는 계획(목업 fkPlan) — 겹침(논리명 또는 물리명, 대소문자 무시)이 있으면 그 행은 창에서 묻는다(clash).
 * 식별 관계는 키를 자식 PK에 넣고 손자 · 재귀 관계로 이어 간다(깊이 제한 없음 — 고리면 fail).
 */
export function planFk(items: LiveItems, seeds: Seed[], ch: ReadonlyMap<string, Choice>, o: PlanOpts = {}): PlanResult {
  const rels = allRels(items, o);
  const get = (id: string): EntitySnap | undefined => o.ents?.[id] ?? items.entities.find((e) => e.id === id);
  const rows: PlanRow[] = [];
  let fail: string | null = null;
  const q: Array<{ rel: RelLike; k: KeyRef; fx?: string; depth: number; up: PlanRow | null; path: string[] }> = seeds.map((s) => ({ rel: s.rel, k: s.fit ? { ...keyOf(s.key), fit: s.fit } : keyOf(s.key), fx: s.x?.id, depth: 0, up: null, path: [s.rel.id] }));
  const seen = new Set<string>();
  const taken = new Map<string, Array<{ n: string; p: string }>>();
  const usedX = new Map<string, PlanRow>();
  while (q.length) {
    const { rel, k, fx, depth, up, path } = q.shift()!;
    const c = get(rel.to), p = get(rel.from);
    // G6F08: FK 제외 관계(602m noFk — ‘FK를 걸지 않음’)는 부모 키를 받지 않는다(BH-model-303 손자 영향 목록 · 304)
    if (!c || !p || c.ref || (rel as { noFk?: string | null }).noFk) continue;
    if (rows.length >= 2000) {
      fail = 'FK를 내려보낼 곳이 너무 많아(2,000개 초과) 계획을 만들지 못했습니다 — 아무것도 바꾸지 않았습니다';
      break;
    }
    const kp = hasPhys(k.phys);
    const key = `${rel.id}|${up ? up.key : ''}|${kp ? k.phys : k.name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const self = rel.from === rel.to, idr = rel.kind === 'id' && !self;
    // 이 관계가 이미 그 키를 나른다
    if (k.id && rel.fk.some((f) => f.parent === k.id)) continue;
    if (!taken.has(c.id)) taken.set(c.id, []);
    const mine = taken.get(c.id)!;
    // 정해 둔 FK 후보(fx)가 먼저 — 재귀 관계의 역할 컬럼일 수도 있다(목업 fkPlan 887줄)
    const cand = fx && fx !== k.id ? c.attrs.find((a) => a.id === fx) : undefined;
    const x = cand ?? (self ? null : (kp && c.attrs.find((a) => a.id !== k.id && eqi(a.phys, k.phys))) || null) ?? c.attrs.find((a) => a.id !== k.id && eqi(a.name, k.name)) ?? null;
    const twin = !x && !self && mine.some((t) => eqi(t.n, k.name) || (kp && eqi(t.p, k.phys)));
    const clash = self || !!x || twin;
    const held = x ? usedX.get(x.id) : undefined;
    const owner = x ? rels.find((y) => y.id !== rel.id && y.to === c.id && y.kind !== 'mn' && y.fk.some((f) => f.child === x.id)) : undefined;
    const matePair = x ? rel.fk.find((f) => f.child === x.id && f.parent !== k.id) : undefined;
    const mate = matePair ? p.attrs.find((a) => a.id === matePair.parent) : undefined;
    if (idr && idLoop(rels, rel.from, rel.to)) fail = fail ?? loopMsg(p.name, c.name);
    const why =
      self && !x
        ? '재귀 관계는 자기 식별자를 그대로 쓸 수 없습니다 — 역할명(상위○○)이 필요합니다'
        : twin
          ? '이 창의 다른 관계가 같은 이름의 컬럼을 만듭니다 — 역할명이 필요합니다'
          : mate
            ? `이 관계에서 이미 부모 키 ‘${mate.name}’의 짝입니다 — 한 속성은 부모 키 하나만 받습니다`
            : held
              ? `이 창에서 부모 키 ‘${held.k.name}’이(가) 이미 이 속성을 쓰기로 했습니다 — 한 속성은 부모 키 하나만 받습니다`
              : owner
                ? `${get(owner.from)?.name ?? '다른'} → ${c.name} 관계의 FK입니다 — 한 컬럼은 관계 하나의 FK만 됩니다`
                : x && x.pk && !idr
                  ? `${c.name}의 식별자(PK)입니다 — 비식별 관계의 FK로 쓸 수 없습니다`
                  : '';
    const canUse = !!x && !why;
    const fam = !!x && (!tFam(x.type) || !tFam(k.type) || tFam(x.type) === tFam(k.type));
    const forced = !!cand && x === cand;
    const def: 'use' | 'new' = canUse && x && (forced || (kp && eqi(x.phys, k.phys) && fam)) ? 'use' : 'new';
    // 걸리는 것이 없는 FK 후보는 묻지 않는다(BH-model-482)
    const quiet = forced && canUse && fam;
    const usedN = (n: string) => c.attrs.some((a) => eqi(a.name, n)) || mine.some((t) => eqi(t.n, n));
    const usedP = (pn: string) => hasPhys(pn) && (c.attrs.some((a) => eqi(a.phys, pn)) || mine.some((t) => eqi(t.p, pn)));
    const sug = (bn: string, bp: string): [string, string] => {
      let i = 1, nn = bn, pp = bp;
      while (usedN(nn) || usedP(pp)) {
        i++;
        nn = bn + i;
        pp = hasPhys(bp) ? `${bp}_${i}` : bp;
      }
      return [nn, pp];
    };
    const [sn, sp] = clash ? sug((self ? '상위' : '원') + k.name, kp ? (self ? 'UPR_' : 'ORG_') + k.phys : '') : [k.name, kp ? k.phys : ''];
    const st = ch.get(key) ?? {};
    const choice: PlanRow['choice'] = quiet ? 'use' : !clash ? 'auto' : st.choice === 'use' && canUse ? 'use' : st.choice === 'new' ? 'new' : def;
    const newN = st.newN ?? sn;
    let err = '';
    if (choice === 'new') {
      const v = newN.trim();
      err = !v ? '이름을 입력하세요' : c.attrs.some((a) => eqi(a.name, v)) ? `${c.name}에 이미 있는 이름입니다` : mine.some((t) => eqi(t.n, v)) ? '이 창의 다른 새 이름과 겹칩니다' : '';
    }
    const res = choice === 'use' && x ? { name: x.name, phys: x.phys } : { name: choice === 'auto' ? k.name : newN.trim(), phys: choice === 'auto' ? (kp ? k.phys : '') : sp };
    if (choice !== 'use') mine.push({ n: res.name, p: res.phys });
    const row: PlanRow = { key, rel, parent: p, child: c, k, x, self, idr, twin, clash: clash && !quiet, canUse, why, def, choice, newN, newP: sp, err, depth, up: up ? up.key : null, res };
    if (choice === 'use' && x) usedX.set(x.id, row);
    rows.push(row);
    if (idr) {
      const had = choice === 'use' && !!x && x.pk;
      const carried: KeyRef = choice === 'use' && x ? { ...keyOf(x), type: k.type, len: k.len, scale: k.scale, dom: k.dom, pk: true } : { ...k, id: null, name: res.name, phys: res.phys, pk: true };
      for (const r2 of childRelsOf(rels, c.id)) {
        if (r2.id === rel.id) continue;
        if (had && x && r2.fk.some((f) => f.parent === x.id)) continue;
        if (path.includes(r2.id)) {
          fail = fail ?? loopMsg(p.name, c.name, get(r2.to)?.name);
          continue;
        }
        q.push({ rel: r2, k: carried, depth: depth + 1, up: row, path: [...path, r2.id] });
      }
    }
  }
  return { rows, fail };
}
export const needRows = (rows: PlanRow[]) => rows.filter((w) => w.clash);

/** 창의 ‘전 → 후’ 문구(목업 chg) */
export function changeText(w: PlanRow): string {
  const x = w.x!, k = w.k;
  const L: string[] = [];
  const tt = (t: string | null, l: number | null, s: number | null) => (t ? `${t}${l !== null ? `(${l}${s !== null ? `,${s}` : ''})` : ''}` : '미정');
  if (tt(x.type, x.len, x.scale) !== tt(k.type, k.len, k.scale)) L.push(`타입 · 길이 ${tt(x.type, x.len, x.scale)} → ${tt(k.type, k.len, k.scale)}`);
  if ((x.dom ?? '') !== (k.dom ?? '')) L.push(`도메인 ${x.dom || '없음'} → ${k.dom || '없음'}`);
  const nb = x.nn || x.pk, na = w.idr || (w.rel.opt ?? 'must') === 'must';
  if (!w.self && nb !== na) L.push(`필수 ${nb ? '예' : '아니오'} → ${na ? '예' : '아니오'}`);
  if (w.idr && !x.pk) L.push('식별자(PK)에 들어감');
  return L.length ? L.join(' · ') : '바뀌는 값 없음 — FK 표시만 붙습니다';
}

/**
 * 고른 계획 → model-doc FkPlan(안정 id · 미리보기 expect). expectDoc = 미리보기 기준 문서(같은 트랜잭션 안에서 만들 때는 그 사본).
 * auto · new 행이 만드는 속성 id는 여기서 한 번만 발급한다(BH-model-468).
 */
export function toFkPlan(expectDoc: Y.Doc, rows: PlanRow[], relations: Array<RelationInput & { id: string }> = [], idGen: () => string = newId): FkPlan {
  const made = new Map<string, string>();
  const out: FkPlanRow[] = rows.map((w) => {
    const parent: FkPlanRow['parent'] = w.k.id ? { attr: w.k.id, expect: attrExpect(expectDoc, w.rel.from, w.k.id) } : { attr: made.get(w.up ?? '') ?? '' };
    const nn = !w.self && (w.idr || (w.rel.opt ?? 'must') === 'must');
    const base = { relation: w.rel.id, parent, pk: w.idr || undefined, nn };
    if (w.choice === 'use' && w.x) {
      made.set(w.key, w.x.id);
      return { ...base, choice: 'use', use: { attr: w.x.id, expect: attrExpect(expectDoc, w.rel.to, w.x.id) } };
    }
    const id = idGen();
    made.set(w.key, id);
    return { ...base, choice: w.choice === 'new' ? 'new' : 'auto', make: { id, name: w.res.name, phys: w.res.phys } };
  });
  return { relations, rows: out };
}

/** PlanIssue → 창의 그 행 오류 문구 */
export function issueText(i: PlanIssue): string {
  switch (i.code) {
    case 'stale':
      return '모델이 그사이 바뀌었습니다 — 항목을 다시 확인하고 확정하세요';
    case 'clash':
      return '그사이 이름 또는 물리명이 같은 속성이 생겼습니다 — 다른 이름을 고르세요';
    case 'taken':
      return '이미 다른 관계의 FK입니다 — 한 컬럼은 관계 하나의 FK만 됩니다';
    case 'gone':
      return '엔터티 또는 속성이 그사이 지워졌습니다 — 창을 닫고 다시 하세요';
    default:
      return i.message;
  }
}
export interface PlanStats {
  n: number;
  use: number;
  neu: number;
  auto: number;
}
export const statsOf = (rows: PlanRow[]): PlanStats => ({ n: rows.length, use: rows.filter((w) => w.choice === 'use').length, neu: rows.filter((w) => w.choice === 'new').length, auto: rows.filter((w) => w.choice === 'auto').length });

/* ---------- 관계 만들기(목업 makeRel) ---------- */
export type CreateOutcome =
  | { t: 'ref-child'; msg: string }
  | { t: 'loop'; msg: string }
  | { t: 'mn'; rel: RelationInput & { id: string } }
  | { t: 'nokey'; rel: RelationInput & { id: string } }
  | { t: 'plan'; rel: RelationInput & { id: string }; seeds: Seed[]; twin: RelationSnap | null };

export function relationCreate(items: LiveItems, from: string, to: string, kind: RelType, id: string = newId()): CreateOutcome | null {
  const parent = items.entities.find((e) => e.id === from), child = items.entities.find((e) => e.id === to);
  if (!parent || !child) return null;
  if (child.ref) return { t: 'ref-child', msg: '다른 영역에서 참조한 엔터티는 자식이 될 수 없습니다 — 원본 영역에서 수정하세요' };
  const self = from === to;
  const k: RelKind = self ? 'nonid' : kind;
  const rel = { id, from, to, kind: k, name: self ? '상위' : '', card: kind === 'one' && !self ? '1' : '0n', opt: self ? 'may' : 'must', onDelete: 'none', fk: [] as FkPair[] };
  if (kind === 'mn' && !self) return { t: 'mn', rel };
  if (k === 'id' && idLoop(items.relations, from, to)) return { t: 'loop', msg: loopMsg(parent.name, child.name) };
  const pk = parent.attrs.filter((a) => a.pk);
  if (!pk.length) return { t: 'nokey', rel };
  const rl: RelLike = { id, from, to, kind: k, fk: [], opt: rel.opt, name: rel.name };
  return { t: 'plan', rel, seeds: pk.map((key) => ({ rel: rl, key })), twin: items.relations.find((x) => x.from === from && x.to === to) ?? null };
}
/** 만들 관계를 부모의 관계로 함께 보며(순환 판정) 계획 */
export const createOpts = (o: Extract<CreateOutcome, { t: 'plan' }>): PlanOpts => ({ rels: [{ ...o.rel, fk: [] }] });

export function createdToast(pn: string, cn: string, st: PlanStats, idr: boolean, uk: boolean): string {
  return `${pn} → ${cn} 관계 · FK ${st.n}개${st.use ? `(기존 속성 사용 ${st.use})` : ' 추가'}${idr ? ' (자식 식별자)' : ''}${st.neu ? ` · 새 이름 ${st.neu}개 — 표준 맞추기에서 용어를 확인하세요` : ''}${uk ? ' · 1:1 보장 UK' : ''}`;
}

/* ---------- 관계의 FK 컬럼 · 상태(목업 relCols · relOf · syncUk) ---------- */
export const relCols = (items: LiveItems, r: RelationSnap): AttrSnap[] => {
  const c = items.entities.find((e) => e.id === r.to);
  if (!c || r.kind === 'mn') return [];
  return r.fk.map((f) => c.attrs.find((a) => a.id === f.child)).filter((a): a is AttrSnap => !!a);
};
export function relOf(items: LiveItems, r: RelationSnap): { card: string; opt: string; del: string } {
  return { card: r.card || (r.kind === 'one' ? '1' : '0n'), opt: r.kind === 'id' ? 'must' : r.opt || (relCols(items, r).some((a) => a.nn) ? 'must' : 'may'), del: r.onDelete || 'none' };
}
/** 1:1 · 0..1 보장 UK 컬럼(자식 PK가 정확히 그 컬럼이면 없음) — 문서에 UK 칸이 없어 그릴 때 계산 */
export function ukOf(items: LiveItems, r: RelationSnap): string[] | null {
  const c = items.entities.find((e) => e.id === r.to);
  if (!c) return null;
  const rc = relCols(items, r);
  if (!['1', '01'].includes(relOf(items, r).card) || !rc.length) return null;
  const pk = c.attrs.filter((a) => a.pk);
  const pkOnly = pk.length > 0 && pk.every((a) => rc.includes(a));
  return pkOnly ? null : rc.map((a) => a.phys || a.name);
}
/** 부모 식별자 중 FK 짝이 없는 것이 있나(fk-incomplete) */
export function fkMissing(items: LiveItems, r: RelationSnap): string | null {
  if (r.kind === 'mn') return null;
  const p = items.entities.find((e) => e.id === r.from);
  if (!p) return null;
  const pk = p.attrs.filter((a) => a.pk);
  if (!pk.length) return `${p.name}에 식별자가 없습니다(FK 대기)`;
  const paired = new Set(r.fk.map((f) => f.parent));
  const miss = pk.filter((a) => !paired.has(a.id));
  return miss.length ? `${miss.map((a) => a.name).join(', ')}의 짝이 없습니다` : null;
}
/** SET NULL은 이 관계의 FK가 모두 비울 수 있을 때만 */
export const nullable = (items: LiveItems, r: RelationSnap) => relOf(items, r).opt === 'may' && relCols(items, r).every((a) => !a.pk && !a.nn);

const liveFk = (items: LiveItems, x: RelationSnap) => x.from !== x.to && x.kind !== 'mn' && !fkMissing(items, x);
export function cascadeChain(items: LiveItems, r: RelationSnap, seen = new Set<string>()): string[] {
  const out: string[] = [];
  if (seen.has(r.to) || !liveFk(items, r)) return out;
  seen.add(r.to);
  out.push(r.to);
  for (const x of items.relations) if (x.from === r.to && x.onDelete === 'cascade' && liveFk(items, x)) out.push(...cascadeChain(items, x, seen));
  return out;
}
export function cascadeBlockers(items: LiveItems, r: RelationSnap): { under: string[]; sib: string[] } {
  const ids = new Set(cascadeChain(items, r));
  const under = new Set<string>(), sib = new Set<string>();
  for (const x of items.relations) {
    if (x.id === r.id || !liveFk(items, x) || (x.onDelete || 'none') !== 'none') continue;
    if (ids.has(x.from)) under.add(x.to);
    else if (x.from === r.from) sib.add(x.to);
  }
  return { under: [...under], sib: [...sib] };
}

/** 부모 키가 닿는 자식 FK(식별 관계는 손자까지) — 목업 pkReach */
export function pkReach(items: LiveItems, eid: string, aid: string, seen = new Set<string>()): Array<{ ent: EntitySnap; attr: AttrSnap; rel: RelationSnap }> {
  const out: Array<{ ent: EntitySnap; attr: AttrSnap; rel: RelationSnap }> = [];
  for (const r of items.relations) {
    if (r.from !== eid || r.kind === 'mn') continue;
    const c = items.entities.find((e) => e.id === r.to);
    if (!c || c.ref) continue;
    for (const f of r.fk) {
      if (f.parent !== aid) continue;
      const x = c.attrs.find((a) => a.id === f.child);
      const sk = `${r.id}|${f.child}`;
      if (!x || seen.has(sk)) continue;
      seen.add(sk);
      out.push({ ent: c, attr: x, rel: r });
      if (x.pk && r.from !== r.to) out.push(...pkReach(items, c.id, x.id, seen));
    }
  }
  return out;
}

/* ---------- M:N 해소(목업 mnPlan) ---------- */
export function mnPlan(items: LiveItems, r: RelationSnap): { name: string; phys: string; cols: string[]; wait: string[] } | null {
  const a = items.entities.find((e) => e.id === r.from), b = items.entities.find((e) => e.id === r.to);
  if (!a || !b) return null;
  const base = (s: string) => s.replace(/(기본|내역|이력|정보)$/, ''), stem = (p: string) => p.replace(/_(M|D|H|C|R|L)$/, '');
  let n = `${base(a.name)}${base(b.name)}관계`, p = `${stem(a.phys)}_${stem(b.phys)}_R`;
  let i = 2;
  while (items.entities.some((e) => e.name === n || e.phys === p)) {
    n = `${base(a.name)}${base(b.name)}관계${i}`;
    p = `${stem(a.phys)}_${stem(b.phys)}_R${i}`;
    i++;
  }
  return { name: n, phys: p, cols: [...a.attrs.filter((k) => k.pk), ...b.attrs.filter((k) => k.pk)].map((k) => k.name), wait: [a, b].filter((e) => !e.attrs.some((k) => k.pk)).map((e) => e.name) };
}

/** 관계 탭 · 목록의 종류 글(목업 299) */
export const relKindText = (r: RelationSnap) => REL_LABEL[r.kind as RelType] ?? r.kind;

/* ---------- 해소 창 미리보기 기준(TP2406c-03) ---------- */
/** 창을 열 때 문서 사본 — 확정 때 사용자가 본 값과 지금 문서를 비교하는 기준 */
export function cloneDoc(doc: Y.Doc): Y.Doc {
  const d = new Y.Doc({ gc: doc.gc });
  Y.applyUpdate(d, Y.encodeStateAsUpdate(doc));
  return d;
}
type SeenKey = 'name' | 'phys' | 'type' | 'len' | 'scale' | 'pk' | 'dom' | 'nn' | 'ord' | 'desc';
/* 계획 적용(model-doc applyFkPlan)이 읽거나 덮어쓰는 칸 — fkplan.ts parentNeed · useNeed와 같은 범위(TP2406c-03) */
const BASE_SEEN: SeenKey[] = ['name', 'phys', 'type', 'len', 'scale', 'pk', 'dom'];
const FIT_SEEN: SeenKey[] = ['type', 'len', 'scale', 'dom'];
const sameAttr = (base: Y.Doc, now: Y.Doc, eid: string, aid: string, keys: SeenKey[]) => {
  const a = attrExpect(base, eid, aid);
  if (!a) return true; // 창을 열 때 없던 것(계획이 만드는 엔터티 · 속성) — 비교할 미리보기 없음
  const b = attrExpect(now, eid, aid);
  return !!b && keys.every((k) => a[k] === b[k]);
};
/**
 * 미리보기 기준(base)과 지금 문서(now)가 다른 행 — 행 key → 오류 문구. 계획이 읽거나 덮어쓰는 칸만:
 * 부모 키 = 이름 · 물리명 · 타입 · 길이 · 소수 · PK · 도메인(+ 새로 만드는 행은 설명), 사용할 속성 = 같은 칸 + 필수(+ PK에 넣으면 순번),
 * 키 타입 출처(fit — FK 짝 바꾸기의 부모 키) = 타입 · 길이 · 소수 · 도메인
 */
export function staleRows(base: Y.Doc, now: Y.Doc, rows: PlanRow[]): Map<string, string> {
  const out = new Map<string, string>();
  const msg = issueText({ code: 'stale' } as PlanIssue);
  for (const w of rows) {
    const x = w.choice === 'use' ? w.x : null;
    const pkeys: SeenKey[] = x ? BASE_SEEN : [...BASE_SEEN, 'desc'];
    const ukeys: SeenKey[] = [...BASE_SEEN, 'nn', ...(w.idr && x && !x.pk ? (['ord'] as const) : [])];
    const bad =
      (w.k.id && !sameAttr(base, now, w.rel.from, w.k.id, pkeys)) ||
      (w.k.fit && !sameAttr(base, now, w.k.fit.ent, w.k.fit.attr, FIT_SEEN)) ||
      (x && !sameAttr(base, now, w.rel.to, x.id, ukeys));
    if (bad) out.set(w.key, msg);
  }
  return out;
}
/** 씨앗의 부모 키를 지금 문서 값으로(PK 표시는 씨앗 그대로 — PK 켜기는 같은 트랜잭션에서 켠다) */
export function rebaseSeeds(items: LiveItems, seeds: Seed[]): Seed[] {
  return seeds.map((s) => {
    const cur = items.entities.find((e) => e.id === s.rel.from)?.attrs.find((a) => a.id === s.key.id);
    if (!cur) return s;
    const f = s.fit && items.entities.find((e) => e.id === s.fit!.ent)?.attrs.find((a) => a.id === s.fit!.attr);
    return { ...s, key: { ...cur, ...(f ? { type: f.type, len: f.len, scale: f.scale, dom: f.dom } : {}), pk: s.key.pk } };
  });
}
