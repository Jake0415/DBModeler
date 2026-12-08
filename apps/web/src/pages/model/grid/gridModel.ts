/**
 * 속성 표 보기(PN-31G · T-P2-406g) 순수 판정 — 목업 model.html renderGrid 1546 ~ 1582 · 일괄 편집 1592 ~ 1631.
 * - 표준 판정(‘상태’ · 미준수) · 보안 · 표준 비대상은 AttrSnap에 칸이 없다(504 · 계약 몫) — 그 거르기는 빈 목록, 열은 ‘—’.
 * - 선택은 속성 id를 따라간다(행이 옮겨져도 다른 속성으로 바뀌지 않음 — BH-model-378).
 */
import type { AttrSnap, EntitySnap, LiveItems } from '@neodb/model-doc';
import type { Layout } from '../canvas/toFlow';
import type { AttrPatch } from '../edits';

export const GRID_PAGE = 300;
export type GridFilter = 'all' | 'bad' | 'sec' | 'na';
export interface GridRow {
  e: EntitySnap;
  a: AttrSnap;
  fk: boolean;
}

/** 거르기 · 찾기를 지난 행 전부(그리는 것은 앞 limit행) */
export function gridRows(items: LiveItems, o: { filter: GridFilter; find: string; layout: Layout }): GridRow[] {
  if (o.filter !== 'all') return [];
  const fk = new Set(items.relations.flatMap((r) => r.fk.map((p) => p.child)));
  const f = o.find, F = f.toUpperCase();
  const out: GridRow[] = [];
  for (const e of items.entities)
    for (const a of e.attrs) if (!f || a.name.includes(f) || (o.layout === 'A' && a.phys.includes(F))) out.push({ e, a, fk: fk.has(a.id) });
  return out;
}

export const gridCount = (n: number, total: number, filter: GridFilter): string => (filter === 'all' ? `${n}개` : `${n}개 / 전체 ${total}개`);

/** 찾은 말 강조 조각 */
export function marks(text: string, q: string): Array<{ t: string; m: boolean }> {
  if (!q || !text.includes(q)) return [{ t: text, m: false }];
  const out: Array<{ t: string; m: boolean }> = [];
  text.split(q).forEach((s, i) => {
    if (i) out.push({ t: q, m: true });
    if (s) out.push({ t: s, m: false });
  });
  return out;
}

export interface AttrWrite {
  eid: string;
  aid: string;
  patch: AttrPatch;
  label: string;
}

/** 보이는 행(참조 엔터티 제외) 논리명 바꾸기 계획(BH-model-377) */
export function replacePlan(rows: readonly GridRow[], find: string, rep: string): Array<{ eid: string; aid: string; name: string }> {
  if (!find) return [];
  return rows.filter((r) => !r.e.ref && r.a.name.includes(find)).map((r) => ({ eid: r.e.id, aid: r.a.id, name: r.a.name.split(find).join(rep) }));
}

export interface BulkValues {
  /** 도메인 이름(‘’ = 유지) */
  dom: string;
  /** ‘1’ 예 · ‘0’ 아니오 · ‘’ 유지 */
  nn: '' | '1' | '0';
}
export interface DomainFields {
  type: string | null;
  len: number | null;
  scale: number | null;
}

/** 일괄 계획 — 바꿀 항목이 없으면 오류, 참조 엔터티 속성은 빼고 센다(BH-model-381 · 383) */
export function bulkPlan(scope: readonly string[], items: LiveItems, v: BulkValues, dt?: DomainFields | null): { error: string } | { targets: AttrWrite[]; skipRef: number } {
  if (!v.dom && !v.nn) return { error: '바꿀 항목을 고르세요' };
  const where = new Map<string, { e: EntitySnap; a: AttrSnap }>();
  for (const e of items.entities) for (const a of e.attrs) where.set(a.id, { e, a });
  const patch: AttrPatch = {};
  if (v.dom) Object.assign(patch, { dom: v.dom }, dt ? { type: dt.type, len: dt.len, scale: dt.scale } : {});
  if (v.nn) patch.nn = v.nn === '1';
  const targets: AttrWrite[] = [];
  let skipRef = 0;
  for (const id of scope) {
    const w = where.get(id);
    if (!w) continue;
    if (w.e.ref) {
      skipRef += 1;
      continue;
    }
    targets.push({ eid: w.e.id, aid: w.a.id, patch, label: `${w.e.name}.${w.a.name}` });
  }
  return { targets, skipRef };
}

/** 두 번 확인 서명 — 선택이나 값이 바뀌면 확인이 풀린다(BH-model-384) */
export const applySig = (sel: readonly string[], v: BulkValues): string => `${[...sel].sort().join(',')}|${v.dom}|${v.nn}`;
