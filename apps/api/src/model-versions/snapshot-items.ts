import { typeStr } from '@neodb/rules';

/**
 * 결재함 [제출 사본 항목] 줄(T-P2-602 — 계약 approvalsListSnapshotItems · 02-flows 561 · 목업 compOf 안정 id 짝짓기). 순수 함수.
 * 엔터티 이름 → 속성 순서로 한 줄씩. 참조 사본 엔터티(ref)는 뺀다. 지운 항목(del)은 없는 것으로 본다.
 * change = 비교 기준(그 사본에 기록한 직전 확정본 — base) 대비: 기준에 없으면 add · 칸이 다르면 change · 같으면 same,
 * 기준에만 있는 속성(엔터티째 지운 것 포함)은 기준 값으로 del 줄. 기준이 없으면 모두 add.
 * change 판정 칸 = 속성 칸 전부(타입은 typeStr로 정규화 — rules modelDiffCount와 같은 규칙) + 엔터티 이름 · 테이블명(줄에 보이는 칸).
 */
export interface SnapshotItemRow {
  entityId: string; entity: string; table: string; attrId: string; attr: string; column: string;
  type: string | null; len: number | null; scale: number | null; desc: string; change: 'add' | 'change' | 'del' | 'same';
  /** 바꾸기 전 값(F-748 · 계약 SnapshotItemRow.was) — change 행에만, 직전 확정본 짝과 다른 보이는 칸만. 다른 칸이 없으면(보이지 않는 칸만 바뀜) 싣지 않는다 */
  was?: SnapshotItemWas;
  /** 같은 컬럼명을 지우고 다시 추가(T-P3-004 · BH-approvals-166) — add 행인데 같은 엔터티 기준 쪽에 짝 없는 같은 물리명(대소문자 무시) 컬럼이 있다. 없으면 칸 없음 */
  readd?: true;
  /** 같은 테이블명을 지우고 다시 만듦(T-P3-004) — 새 엔터티인데 짝 없는 기준 엔터티에 같은 테이블명(대소문자 무시). 그 엔터티 모든 행 */
  tableReadd?: true;
  /** 엔터티 머리(F-754 · 목업 approvals.html 589줄) — 이 행 엔터티의 정의 · 엔터티 자체의 비교 결과 · change일 때 기준 짝 엔터티의 전 값 전체 */
  entityDesc: string;
  entityChange: 'add' | 'change' | 'del' | 'same';
  entityWas?: { entity: string; table: string; desc: string };
}
export type SnapshotItemWas = Partial<Pick<SnapshotItemRow, 'entity' | 'table' | 'attr' | 'column' | 'type' | 'len' | 'scale' | 'desc'>>;

type O = Record<string, unknown>;
interface Ent { id: string; name: string; phys: string; desc: string; ref: boolean; attrs: O[] }

const s = (v: unknown) => (typeof v === 'string' ? v : '');
const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const live = (x: unknown): x is O => !!x && typeof x === 'object' && ((x as O).del === undefined || (x as O).del === null);

function entitiesOf(body: O | null | undefined): Ent[] {
  const list = Array.isArray(body?.entities) ? (body!.entities as unknown[]) : [];
  return list.filter(live).map((e) => ({
    id: s(e.id), name: s(e.name), phys: s(e.phys), desc: s(e.desc), ref: !!e.ref,
    attrs: (Array.isArray(e.attrs) ? (e.attrs as unknown[]) : []).filter(live),
  }));
}

const canon = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.keys(v).sort().reduce<O>((o, k) => { const x = (v as O)[k]; if (x !== undefined) o[k] = canon(x); return o; }, {}) : v;

function attrSig(a: O, extra: O | undefined): string {
  const { del: _d, ...rest } = a;
  const norm = rest.type == null ? rest : { ...rest, type: typeStr({ type: s(rest.type), len: n(rest.len), scale: n(rest.scale) }), len: undefined, scale: undefined };
  return JSON.stringify(canon({ ...norm, x: extra }));
}

const extraAttrs = (body: O | null | undefined): Record<string, O> => {
  const ex = body?.extra as O | undefined;
  return (ex && typeof ex.attrs === 'object' && ex.attrs ? ex.attrs : {}) as Record<string, O>;
};

type EntHead = Pick<SnapshotItemRow, 'entityChange' | 'entityWas' | 'tableReadd'>;
const rowOf = (e: Ent, a: O, change: SnapshotItemRow['change'], head: EntHead = { entityChange: 'same' }): SnapshotItemRow => ({
  entityId: e.id, entity: e.name, table: e.phys, attrId: s(a.id), attr: s(a.name), column: s(a.phys),
  type: typeof a.type === 'string' && a.type ? a.type : null, len: n(a.len), scale: n(a.scale), desc: s(a.desc), change,
  ...(head.tableReadd ? { tableReadd: true as const } : {}), entityDesc: e.desc, entityChange: head.entityChange, ...(head.entityWas ? { entityWas: head.entityWas } : {}),
});
const lc = (v: string) => v.toLowerCase();

/**
 * 전 값(F-748) — 짝(기준) 줄과 다른 보이는 칸만. 타입 · 길이 · 소수는 표기 정규화(typeStr)가 같으면 싣지 않는다(V(10) ↔ V + 10은 같은 값).
 * 이름 · 물리명을 함께 바꿔도 안정 id로 한 행이라 둘 다 담긴다(WR-17). 다른 칸이 없으면 undefined(계약 minProperties 1)
 */
function wasOf(now: SnapshotItemRow, prev: SnapshotItemRow): SnapshotItemWas | undefined {
  const w: SnapshotItemWas = {};
  for (const k of ['entity', 'table', 'attr', 'column', 'desc'] as const) if (now[k] !== prev[k]) w[k] = prev[k];
  if (typeStr({ type: now.type ?? '', len: now.len, scale: now.scale }) !== typeStr({ type: prev.type ?? '', len: prev.len, scale: prev.scale })) {
    for (const k of ['type', 'len', 'scale'] as const) if (now[k] !== prev[k]) (w as Record<string, unknown>)[k] = prev[k];
  }
  return Object.keys(w).length ? w : undefined;
}

const byName = (a: Ent, b: Ent) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function snapshotItemRows(body: O | null | undefined, base: O | null | undefined): SnapshotItemRow[] {
  const cur = entitiesOf(body).filter((e) => !e.ref);
  const hasBase = !!base;
  const prev = new Map(entitiesOf(base).filter((e) => !e.ref).map((e) => [e.id, e]));
  const xc = extraAttrs(body), xb = extraAttrs(base);
  const out: SnapshotItemRow[] = [];
  const gone = [...prev.values()].filter((p) => !cur.some((c) => c.id === p.id));
  const ents = [...cur, ...gone].sort(byName);
  for (const e of ents) {
    const c = cur.find((x) => x.id === e.id);
    const p = prev.get(e.id);
    if (!c) { for (const a of p!.attrs) out.push(rowOf(p!, a, 'del', { entityChange: 'del' })); continue; }
    const pAttrs = new Map((p?.attrs ?? []).map((a) => [s(a.id), a]));
    const entChanged = !!p && (p.name !== c.name || p.phys !== c.phys);
    // 엔터티 머리(F-754): 정의까지 견준다(속성 행 change 판정은 이름 · 테이블명만 — 줄에 보이는 칸)
    const head: EntHead = !hasBase || !p ? { entityChange: 'add' }
      : entChanged || p.desc !== c.desc ? { entityChange: 'change', entityWas: { entity: p.name, table: p.phys, desc: p.desc } } : { entityChange: 'same' };
    // 같은 테이블명을 지우고 다시 만듦 — 새 엔터티 + 짝 없는(지운) 기준 엔터티에 같은 테이블명
    if (hasBase && !p && c.phys && gone.some((g) => lc(g.phys) === lc(c.phys))) head.tableReadd = true;
    const ids = new Set(c.attrs.map((a) => s(a.id)));
    // 짝 없는(지운) 기준 컬럼의 물리명 — 같은 물리명을 새로 추가하면 재추가
    const goneCols = new Set((p?.attrs ?? []).filter((b) => !ids.has(s(b.id)) && s(b.phys)).map((b) => lc(s(b.phys))));
    for (const a of c.attrs) {
      const b = pAttrs.get(s(a.id));
      const change = !hasBase || !b ? 'add' : entChanged || attrSig(a, xc[s(a.id)]) !== attrSig(b, xb[s(b.id)]) ? 'change' : 'same';
      const row = rowOf(c, a, change, head);
      const was = change === 'change' ? wasOf(row, rowOf(p!, b!, 'same')) : undefined;
      const readd = change === 'add' && !!p && goneCols.has(lc(s(a.phys)));
      out.push({ ...row, ...(was ? { was } : {}), ...(readd ? { readd: true as const } : {}) });
    }
    for (const b of p?.attrs ?? []) if (!ids.has(s(b.id))) out.push(rowOf(c, b, 'del', head));
  }
  return out;
}

/** 찾기(엔터티 · 테이블 · 속성 · 컬럼 부분 일치, 대소문자 무시) · 변경분만 */
export function filterItemRows(rows: readonly SnapshotItemRow[], q: { q?: string; changed?: boolean }): SnapshotItemRow[] {
  const t = q.q?.trim().toLowerCase();
  return rows.filter((r) => (!q.changed || r.change !== 'same') && (!t || [r.entity, r.table, r.attr, r.column].some((x) => x.toLowerCase().includes(t))));
}
