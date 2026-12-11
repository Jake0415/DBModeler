/**
 * 항목 3자 비교 · 종속 규칙 · 고른 행 적용(T-P2-406r — BH-model-506 · 520 · 521 · 524 · Q-S3 · F-034).
 * 목업: recCompare 2304 ~ 2400 · cpCompare 2532 ~ · app.js checkpointPick 2315 · checkpointApply 2335.
 * - 행 = 보관본(또는 시점)이 바꿨고 지금 서버본에 아직 없는 항목. base ↔ copy가 다르고 server ↔ copy가 다를 때만(서버에 이미 같은 값은 뺌).
 *   보관 뒤 서버에서도 바뀐 항목(server ≠ base)은 ‘양쪽 다 바뀜’ — 기본 해제.
 * - 시점 비교는 base = server(지금 작업본) · copy = 시점 문서로 같은 함수를 쓴다(op: add 되살아남 · del 지운 항목으로 · mod 값 되돌림).
 * - 종속 규칙(pickRows — 화면이 체크할 때마다 · 적용 직전에 같은 함수): 고정점까지 전파.
 *   ① need의 행을 고르지 않았으면 이 행도 뺀다(새 엔터티에 딸린 속성 · 배치 · 관계 · 관계의 새 FK 속성 · 새 보기의 배치 · 메모)
 *   ② 지우는 엔터티로 가는 관계: 끝의 ‘지움’ 엔터티 행을 모두 골랐으면 함께 간다(forced). 하나라도 남으면 관계도 남고, 그 관계를 직접 고르지 않는 한(lone) 고른 엔터티도 뺀다.
 *   ③ F-034 묶음: 관계의 FK 짝 변경과 그 짝 속성의 물리명 · PK 변경은 한 묶음 — 하나를 고르면 함께, 하나라도 못 가면 함께 남김.
 * - 적용(applyRows)은 고른 행만 transactAtomic 한 번(갱신 1회). 지움은 제자리 지움(del 표시 — map.delete 없음), 관계 FK는 적용 뒤 살아 있는 속성 짝만(FK 연결 유지).
 */
import * as Y from 'yjs';
import {
  addAttr, addEntity, addMemo, addRelation, addView, attrsOf, deleteEntity, entitiesMap, isLive, memosMap, newId, relationsMap, transactAtomic, viewsMap,
  type AttrSnap, type DelMark, type EntitySnap, type LiveItems, type MemoSnap, type RelationSnap, type ViewSnap, type YMap,
} from '@neodb/model-doc';
import { docItems, idOf, kindOf, parseItem, subOf, type ItemKind } from './items';
import { ALL_VIEW } from '../edits';

export type RowOp = 'add' | 'del' | 'mod';
export interface Row {
  key: string;
  kind: ItemKind;
  /** 지금 서버본 기준 — add 서버에 없음(만듦 · 되살림) · del 지운 항목으로 · mod 값 바꿈 */
  op: RowOp;
  /** 사람이 읽는 이름(글자로만) */
  name: string;
  /** 양쪽 다 바뀜일 때 서버 쪽 이름(‘이름: A → B’ 표시) */
  nowName: string | null;
  /** 보관 뒤 서버에서도 바뀜 — 기본 해제 */
  both: boolean;
  /** 대상이 없어 적용할 수 없음(서버에서 지워진 엔터티의 속성 · 배치, 끝이 없는 관계) */
  dead: boolean;
  /** 이 행이 딸린 행(엔터티 · 관계 끝) */
  of: string[];
  /** 함께 골라야 하는 행 */
  need: string[];
  /** F-034 묶음 id(같은 값 = 함께) */
  group: string | null;
  /** 엔터티 지움 행 — 보관 뒤 서버에 새로 생겨 함께 지워질 관계 이름(TP2406r-07 — 있으면 양쪽 다 바뀜으로 기본 해제, 직접 골라야 적용) */
  guard: string[];
  /** guard 관계의 id(정렬) — 적용 직전 대조용(TP2406r-R1-04) */
  guardIds: string[];
  /** 바뀐 칸 이름(서버 값 ↔ 보관본 값) */
  fields: string[];
  base: string | null;
  to: string | null;
  now: string | null;
  /** 시점 비교 — 그 시점 뒤 이 항목을 바꾼 다른 사람 이름(‘남이 바꿈 · 이름’ — 기본 해제, BH-model-520) */
  by?: string[];
  /** 시점 비교 — 지운 항목에 보관된 값이 그 시점보다 나중(기본 해제) */
  keep?: boolean;
  /** 시점 비교 — 지운 항목을 되살린 뒤 그 시점 값으로 덮는 행(W:) */
  cover?: boolean;
}

const ORDER: ItemKind[] = ['E', 'A', 'R', 'P', 'M', 'V'];
const ord = (a: Row, b: Row) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

const diffFields = (a: string | null, b: string | null): string[] => {
  const x = parseItem<Record<string, unknown>>(a) ?? {};
  const y = parseItem<Record<string, unknown>>(b) ?? {};
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].filter((k) => JSON.stringify(x[k]) !== JSON.stringify(y[k])).sort();
};

/** 이름 찾기 — 보관본 · 서버본 · base 차례 */
function namer(...docs: LiveItems[]) {
  const ent = new Map<string, EntitySnap>();
  const view = new Map<string, ViewSnap>();
  for (const d of [...docs].reverse()) {
    d.entities.forEach((e) => ent.set(e.id, e));
    d.views.forEach((v) => view.set(v.id, v));
  }
  const eName = (id: string) => ent.get(id)?.name || id;
  return { eName, vName: (id: string) => view.get(id)?.name || id };
}

function rowName(key: string, val: string | null, n: ReturnType<typeof namer>): string {
  const k = kindOf(key);
  if (k === 'E') return parseItem<EntitySnap>(val)?.name || n.eName(idOf(key));
  if (k === 'A') return `${n.eName(idOf(key))} · ${parseItem<AttrSnap>(val)?.name || subOf(key)}`;
  if (k === 'R') {
    const r = parseItem<RelationSnap>(val);
    return r ? r.name || `${n.eName(r.from)} → ${n.eName(r.to)}` : idOf(key);
  }
  if (k === 'P') return `${n.eName(subOf(key))} 배치 · ${n.vName(idOf(key))}`;
  if (k === 'M') return `메모 · ${(parseItem<MemoSnap>(val)?.text ?? '').slice(0, 20)}`;
  return `보기 · ${parseItem<ViewSnap>(val)?.name || idOf(key)}`;
}

/**
 * 3자 비교 행(보관본이 바꾼 것만). 시점 비교는 checkpointRows(지금, 시점) = compareRows(지금, 시점, 지금).
 * touched(TP2406r2-01) = 보관할 때 미확인 편집이 잡은 키 — 기준본과 값이 같아도(되돌림 편집) 서버가 다르면 행으로 보인다.
 */
export function compareRows(base: LiveItems, copy: LiveItems, server: LiveItems, touched: readonly string[] = []): Row[] {
  const B = docItems(base), C = docItems(copy), S = docItems(server);
  const T = new Set(touched);
  const n = namer(copy, server, base);
  const rows: Row[] = [];
  // 기준본 키 ∪ 화면 키 ∪ 잡은 키 — 추가 뒤 지워 두 쪽 어디에도 없는 항목도 서버에만 남았으면 ‘지움’ 행(TP2406r2-R1-01)
  for (const key of new Set([...Object.keys(B), ...Object.keys(C), ...T])) {
    if ((C[key] === B[key] && !T.has(key)) || S[key] === C[key]) continue;
    const kind = kindOf(key);
    const eid = kind === 'P' ? subOf(key) : kind === 'A' ? idOf(key) : null;
    // 엔터티를 지우는 보관본 — 그 속성 · 배치는 엔터티 행에 포함(목업 recItemCount 2265)
    if (eid && C[key] == null && C[`E:${eid}`] == null && (B[`E:${eid}`] != null || T.has(`E:${eid}`))) continue;
    const to = C[key] ?? null, now = S[key] ?? null;
    const op: RowOp = to == null ? 'del' : now == null ? 'add' : 'mod';
    const both = (S[key] ?? null) !== (B[key] ?? null);
    const showName = rowName(key, to ?? now ?? B[key] ?? null, n);
    const nowNm = both && now ? rowName(key, now, n) : null;
    rows.push({ key, kind, op, name: showName, nowName: nowNm && nowNm !== showName ? nowNm : null, both, dead: false, of: [], need: [], group: null, guard: [], guardIds: [], fields: diffFields(now, to), base: B[key] ?? null, to, now });
  }
  // TP2406r-07: 사본이 지우는 엔터티에 서버가 새로 이은 관계 — 엔터티를 지우면 함께 지워지므로 삭제 영향에 넣고, 확인(직접 고름) 전에는 적용하지 않는다
  for (const r of rows) {
    if (r.kind !== 'E' || r.op !== 'del') continue;
    const id = idOf(r.key);
    const fresh = server.relations.filter((x) => (x.from === id || x.to === id) && B[`R:${x.id}`] == null);
    r.guard = fresh.map((x) => x.name || `${n.eName(x.from)} → ${n.eName(x.to)}`);
    r.guardIds = fresh.map((x) => x.id).sort();
    if (r.guard.length) r.both = true;
  }
  const by = new Map(rows.map((r) => [r.key, r]));
  const addRow = (k: string) => by.get(k)?.op === 'add';
  /** 적용 뒤 그 항목이 살아 있나 — 서버에 있거나 만드는 행이 있음 */
  const lives = (k: string) => (S[k] != null && by.get(k)?.op !== 'del') || addRow(k);
  for (const r of rows) {
    if (r.op === 'del' && r.kind !== 'R') continue;
    const needs: string[] = [];
    const must: string[] = [];
    if (r.kind === 'A') must.push(`E:${idOf(r.key)}`);
    if (r.kind === 'P') must.push(`E:${subOf(r.key)}`, `V:${idOf(r.key)}`);
    if (r.kind === 'M') {
      const m = parseItem<MemoSnap>(r.to);
      // 전체 보기(all)는 늘 있다 — 문서에 views 항목이 없어도 대상 없음이 아니다(BH-login-018)
      if (m?.view && m.view !== ALL_VIEW) must.push(`V:${m.view}`);
    }
    if (r.kind === 'R') {
      const rel = parseItem<RelationSnap>(r.to ?? r.now);
      if (rel) {
        r.of = [`E:${rel.from}`, `E:${rel.to}`];
        if (r.op !== 'del') {
          must.push(`E:${rel.from}`, `E:${rel.to}`);
          for (const f of rel.fk) needs.push(`A:${rel.to}:${f.child}`, `A:${rel.from}:${f.parent}`);
        }
      }
    } else r.of = must.filter((k) => k[0] === 'E');
    for (const k of must) {
      if (addRow(k)) r.need.push(k);
      else if (!lives(k)) r.dead = true;
    }
    for (const k of needs) if (addRow(k)) r.need.push(k);
  }
  // ③ F-034 — 관계 FK 짝 변경 ↔ 그 짝 속성의 물리명 · PK 변경
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    const p = parent.get(k) ?? k;
    if (p === k) return k;
    const root = find(p);
    parent.set(k, root);
    return root;
  };
  const join = (a: string, b: string) => {
    const x = find(a), y = find(b);
    if (x !== y) parent.set(x < y ? y : x, x < y ? x : y);
  };
  for (const r of rows) {
    if (r.kind !== 'R' || r.op === 'del') continue;
    const c = parseItem<RelationSnap>(r.to), s = parseItem<RelationSnap>(r.now);
    if (!c) continue;
    const pairs = (x: RelationSnap | null) => new Set((x?.fk ?? []).map((f) => `${f.child}>${f.parent}`));
    const pc = pairs(c), ps = pairs(s);
    const changed = [...pc].filter((p) => !ps.has(p)).concat([...ps].filter((p) => !pc.has(p)));
    for (const p of changed) {
      const [child, par] = p.split('>') as [string, string];
      for (const ak of [`A:${c.to}:${child}`, `A:${c.from}:${par}`, ...(s ? [`A:${s.to}:${child}`, `A:${s.from}:${par}`] : [])]) {
        const a = by.get(ak);
        if (a && a.op === 'mod' && (a.fields.includes('phys') || a.fields.includes('pk'))) join(r.key, ak);
      }
    }
  }
  const groups = new Map<string, string[]>();
  for (const r of rows) if (parent.has(r.key) || [...parent.values()].includes(r.key)) groups.set(find(r.key), [...(groups.get(find(r.key)) ?? []), r.key]);
  for (const [g, ks] of groups) if (ks.length > 1) ks.forEach((k) => (by.get(k)!.group = g));
  return rows.sort(ord);
}

export interface PickResult {
  keys: string[];
  forced: string[];
  dropped: string[];
  lone: string[];
  notes: Record<string, string>;
}

/** 고른 키를 종속 규칙에 맞춘다(목업 checkpointPick) — 창이 체크할 때마다 · 적용 직전에 같은 결과를 쓴다 */
export function pickRows(rows: readonly Row[], keys: Iterable<string>, opt: { lone?: readonly string[] } = {}): PickResult {
  const by = new Map(rows.map((r) => [r.key, r]));
  const S = new Set([...keys].filter((k) => by.has(k)));
  const forced = new Set<string>(), dropped = new Set<string>();
  const notes: Record<string, string> = {};
  const expl = new Set(opt.lone ?? []);
  const nm = (k: string) => by.get(k)?.name ?? k;
  const drop = (k: string, why: string) => {
    if (S.delete(k)) {
      dropped.add(k);
      forced.delete(k);
    }
    notes[k] = why;
  };
  const force = (k: string, why: string) => {
    if (!S.has(k)) {
      S.add(k);
      forced.add(k);
      dropped.delete(k);
    }
    notes[k] = why;
  };
  const missOf = (r: Row) => r.need.find((k) => by.has(k) && !S.has(k));
  const whyMiss = (k: string) => (by.get(k)!.kind === 'R' ? `관계 ‘${nm(k)}’이(가) 남아 함께 남김(FK 유지)` : `‘${nm(k)}’에 딸림 — 함께 남김`);
  const blocked = (r: Row) => r.dead || !!missOf(r);
  for (let turn = 0, moved = true, cap = rows.length * 4 + 50; moved && turn < cap; turn++) {
    moved = false;
    for (const r of rows) {
      if (r.dead && S.has(r.key)) {
        drop(r.key, '대상이 없어 옮길 수 없음');
        moved = true;
      }
      const miss = missOf(r);
      if (miss && S.has(r.key)) {
        drop(r.key, whyMiss(miss));
        moved = true;
      }
      if (r.kind === 'R' && r.op === 'del') {
        const delE = r.of.map((k) => by.get(k)).filter((e): e is Row => !!e && e.kind === 'E' && e.op === 'del');
        const on = delE.filter((e) => S.has(e.key));
        const stay = delE.find((e) => !S.has(e.key));
        if (delE.length && !stay) {
          if (!S.has(r.key)) {
            force(r.key, `‘${on[0]!.name}’와(과) 함께 지운 항목으로 갑니다(따로 남길 수 없음)`);
            moved = true;
          }
        } else if (stay) {
          if (S.has(r.key) && !expl.has(r.key)) {
            drop(r.key, `‘${stay.name}’을(를) 남겨 이 관계도 함께 남김(관계만 지우려면 이 행을 직접 고르세요)`);
            moved = true;
          }
          if (on.length && !S.has(r.key)) {
            on.forEach((e) => drop(e.key, `‘${stay.name}’을(를) 남겨 관계 ‘${r.name}’도 남습니다 — 그래서 함께 남김`));
            moved = true;
          }
        }
      }
    }
    const groups = new Map<string, Row[]>();
    for (const r of rows) if (r.group) groups.set(r.group, [...(groups.get(r.group) ?? []), r]);
    for (const ms of groups.values()) {
      if (!ms.some((m) => S.has(m.key))) continue;
      const bad = ms.find(blocked);
      for (const m of ms) {
        if (bad && S.has(m.key)) {
          drop(m.key, `‘${bad.name}’와(과) 함께 가야 해 함께 남김(FK 표시 · 물리명 · PK)`);
          moved = true;
        } else if (!bad && !S.has(m.key)) {
          force(m.key, `FK 연결이 함께 바뀌어 ‘${ms.find((x) => S.has(x.key))!.name}’와(과) 함께 옮깁니다`);
          moved = true;
        }
      }
    }
  }
  const lone = rows.filter((r) => r.kind === 'R' && r.op === 'del' && S.has(r.key) && r.of.some((k) => by.get(k)?.op === 'del' && !S.has(k))).map((r) => r.key);
  for (const k of Object.keys(notes)) if (!(forced.has(k) && S.has(k)) && !(dropped.has(k) && !S.has(k))) delete notes[k];
  for (const r of rows) {
    const miss = missOf(r);
    if (miss && !S.has(r.key) && !notes[r.key]) notes[r.key] = whyMiss(miss);
  }
  lone.forEach((k) => (notes[k] = '엔터티는 그대로 두고 이 관계만 지운 항목으로 보냅니다(자식 FK는 일반 속성으로 남음)'));
  return { keys: rows.filter((r) => S.has(r.key)).map((r) => r.key), forced: [...forced], dropped: [...dropped], lone, notes };
}

/** 기본 선택 — 양쪽 다 바뀜 · 대상 없음은 해제, 그 뒤 종속 규칙 */
export const defaultKeys = (rows: readonly Row[]): string[] => pickRows(rows, rows.filter((r) => !r.both && !r.dead).map((r) => r.key)).keys;

/** 사용자의 선택 — 고른 키 + 관계만 지우기로 직접 고른 관계(lone) */
export interface Picked {
  keys: string[];
  lone: string[];
}
/** 두 비교 사이에 이 행이 바뀌었나(없어짐 · 새로 생김 · 서버 값 · 양쪽 다 바뀜 · 대상 없음 · 삭제 영향 관계) */
export const rowMoved = (a: Row | undefined, b: Row | undefined): boolean =>
  !a || !b || a.now !== b.now || a.both !== b.both || a.dead !== b.dead || a.guardIds.join(',') !== b.guardIds.join(',');

/**
 * 선택 다시 맞추기 불변식(수정 3 · TP2406r-R2-02 · R2-03) — 띠(적용 직전 대조)와 창(다시 그리기)이 같이 쓴다.
 * - 사용자의 기존 선택(keys + lone)은 유지하고, 그사이 바뀐 행은 푼다.
 * - 바뀐 행을 종속 규칙이 다시 강제로 고르면(양끝 엔터티 삭제 → 관계 · F-034 묶음) 그렇게 만드는 묶음 전체를 함께 푼다 — 사용자가 다시 보기 전에는 바뀐 행이 적용되지 않는다.
 * - released = 실제로 풀린 사용자 선택 수(안내의 n).
 */
export function reconcilePick(prev: Picked, prevRows: readonly Row[], nowRows: readonly Row[]): Picked & { released: number } {
  const was = new Map(prevRows.map((r) => [r.key, r]));
  const by = new Map(nowRows.map((r) => [r.key, r]));
  const moved = new Set(nowRows.filter((r) => rowMoved(was.get(r.key), r)).map((r) => r.key));
  let keep = prev.keys.filter((k) => by.has(k) && !moved.has(k));
  const lone = prev.lone.filter((k) => by.has(k) && !moved.has(k));
  /** 바뀐 행 b를 강제로 고르게 만드는 행들 */
  const forcers = (b: Row): string[] => {
    const out = new Set<string>();
    if (b.kind === 'R' && b.op === 'del') b.of.forEach((k) => by.get(k)?.kind === 'E' && by.get(k)!.op === 'del' && out.add(k));
    if (b.group) nowRows.forEach((r) => r.group === b.group && r.key !== b.key && out.add(r.key));
    return [...out];
  };
  let res = pickRows(nowRows, keep, { lone });
  for (let i = 0, cap = nowRows.length + 1; i < cap; i++) {
    const bad = res.keys.filter((k) => moved.has(k));
    if (!bad.length) break;
    const cut = new Set(bad.flatMap((k) => forcers(by.get(k)!)));
    const next = keep.filter((k) => !cut.has(k));
    // 강제한 행을 찾지 못하면(다른 규칙) 남은 선택을 모두 푼다 — 바뀐 행이 확인 없이 적용되지 않게
    keep = next.length < keep.length ? next : [];
    res = pickRows(nowRows, keep, { lone });
  }
  const on = new Set(res.keys);
  return { keys: res.keys, lone: lone.filter((k) => on.has(k)), released: prev.keys.filter((k) => !on.has(k)).length };
}

/* ---------- 적용 ---------- */
const ENT_OPT = ['xDiff', 'reqDoc', 'term', 'ix', 'uks'] as const;
const ATTR_OPT = ['defaultValue', 'fkCand', 's', 'reqDoc', 'exReason', 'term', 'sec', 'codeId'] as const;
const REL_OPT = ['xg', 'noFk'] as const;

function setFields(m: YMap, v: Record<string, unknown>, fixed: readonly string[], optional: readonly string[]) {
  for (const k of fixed) {
    const x = v[k] === undefined ? null : v[k];
    if (JSON.stringify(m.get(k) ?? null) !== JSON.stringify(x)) m.set(k, x);
  }
  for (const k of optional) {
    if (v[k] === undefined) {
      if (m.has(k)) m.delete(k);
    } else if (JSON.stringify(m.get(k)) !== JSON.stringify(v[k])) m.set(k, v[k]);
  }
}
const revive = (m: YMap) => {
  if (m.get('del') !== undefined) m.delete('del');
};

export interface ApplyResult {
  done: string[];
  skip: string[];
}
/** 고른 행만 copy 값으로(transactAtomic 한 번 — 실패하면 문서 그대로). keys는 pickRows로 다시 맞춘다 */
export function applyRows(doc: Y.Doc, rows: readonly Row[], keys: Iterable<string>, ctx: { by: string; origin?: unknown; lone?: readonly string[] }): ApplyResult {
  const final = new Set(pickRows(rows, keys, { lone: ctx.lone }).keys);
  const want = rows.filter((r) => final.has(r.key));
  const skip = [...keys].filter((k) => !final.has(k));
  const order: ItemKind[] = ['V', 'E', 'A', 'R', 'P', 'M'];
  want.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  const done: string[] = [];
  transactAtomic(
    doc,
    (w) => {
      const mark: DelMark = { at: new Date().toISOString(), by: ctx.by, grp: newId() };
      for (const r of want) if (put(w, r, mark)) done.push(r.key);
      else skip.push(r.key);
    },
    ctx.origin,
  );
  return { done, skip };
}

function put(w: Y.Doc, r: Row, mark: DelMark): boolean {
  const id = idOf(r.key);
  switch (r.kind) {
    case 'E': {
      const m = entitiesMap(w).get(id);
      if (r.op === 'del') {
        if (!(m instanceof Y.Map) || !isLive(m)) return true;
        return deleteEntity(w, id, { by: mark.by, at: mark.at, grp: mark.grp, childFk: 'keep' }).ok;
      }
      const v = parseItem<EntitySnap>(r.to)!;
      if (m instanceof Y.Map) {
        revive(m);
        setFields(m, v as unknown as Record<string, unknown>, ['name', 'phys', 'desc', 'ref', 'imp'], ENT_OPT);
      } else addEntity(w, { ...v, attrs: [] });
      return true;
    }
    case 'A': {
      const attrs = attrsOf(w, id);
      const e = entitiesMap(w).get(id);
      if (!attrs || !isLive(e)) return false;
      const a = attrs.get(subOf(r.key));
      if (r.op === 'del') {
        if (a instanceof Y.Map && isLive(a)) a.set('del', mark);
        return true;
      }
      const v = parseItem<AttrSnap>(r.to)!;
      if (a instanceof Y.Map) {
        revive(a);
        setFields(a, v as unknown as Record<string, unknown>, ['name', 'phys', 'type', 'len', 'scale', 'pk', 'nn', 'dom', 'desc', 'imp'], ATTR_OPT);
      } else addAttr(w, id, { ...v });
      return true;
    }
    case 'R': {
      const m = relationsMap(w).get(id);
      if (r.op === 'del') {
        if (m instanceof Y.Map && isLive(m)) m.set('del', mark);
        return true;
      }
      const v = parseItem<RelationSnap>(r.to)!;
      if (!isLive(entitiesMap(w).get(v.from)) || !isLive(entitiesMap(w).get(v.to))) return false;
      // FK 연결 유지 — 적용 뒤 살아 있는 속성 짝만(F-034 둘째)
      const fk = v.fk.filter((f) => isLive(attrsOf(w, v.to)?.get(f.child)) && isLive(attrsOf(w, v.from)?.get(f.parent)));
      if (m instanceof Y.Map) {
        revive(m);
        setFields(m, v as unknown as Record<string, unknown>, ['from', 'to', 'kind', 'name', 'card', 'opt', 'onDelete', 'imp'], REL_OPT);
        const fm = m.get('fk');
        const map = fm instanceof Y.Map ? (fm as Y.Map<string>) : new Y.Map<string>();
        if (!(fm instanceof Y.Map)) m.set('fk', map);
        const next = new Map(fk.map((f) => [f.child, f.parent]));
        [...map.keys()].forEach((c) => {
          if (!next.has(c)) map.delete(c);
        });
        next.forEach((p, c) => {
          if (map.get(c) !== p) map.set(c, p);
        });
      } else addRelation(w, { ...v, fk });
      return true;
    }
    case 'P': {
      const vm = viewsMap(w).get(id);
      const pos = vm instanceof Y.Map && isLive(vm) ? vm.get('pos') : undefined;
      if (!(pos instanceof Y.Map)) return false;
      const eid = subOf(r.key);
      if (r.op === 'del') {
        if (pos.has(eid)) pos.delete(eid); // 배치는 항목이 아니라 위치 값 — 보기에서 뺀다
        return true;
      }
      if (!isLive(entitiesMap(w).get(eid))) return false;
      const p = parseItem<{ x: number; y: number }>(r.to)!;
      pos.set(eid, { x: p.x, y: p.y });
      return true;
    }
    case 'M': {
      const m = memosMap(w).get(id);
      if (r.op === 'del') {
        if (m instanceof Y.Map && isLive(m)) m.set('del', mark);
        return true;
      }
      const v = parseItem<MemoSnap>(r.to)!;
      if (m instanceof Y.Map) {
        revive(m);
        setFields(m, v as unknown as Record<string, unknown>, ['text', 'view', 'x', 'y', 'imp'], []);
      } else addMemo(w, v);
      return true;
    }
    case 'V': {
      const m = viewsMap(w).get(id);
      if (r.op === 'del') {
        if (m instanceof Y.Map && isLive(m)) m.set('del', mark);
        return true;
      }
      const v = parseItem<ViewSnap>(r.to)!;
      if (m instanceof Y.Map) {
        revive(m);
        setFields(m, v as unknown as Record<string, unknown>, ['name', 'imp'], []);
      } else addView(w, { id: v.id, name: v.name, imp: v.imp, pos: [] });
      return true;
    }
  }
}

/** 시점 비교 행(지금 작업본 ↔ 시점) — 같은 비교 · 종속 규칙 */
export const checkpointRows = (now: LiveItems, cp: LiveItems): Row[] => compareRows(now, cp, now);
