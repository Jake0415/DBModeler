/**
 * 속성 표 보기(PN-31G · T-P2-406g) 순수 판정 — 목업 model.html renderGrid 1546 ~ 1582 · 일괄 편집 1592 ~ 1631.
 * - 표준 상태 = 서버 판정(std-align 행의 s)이 있으면 그것, 없으면 문서의 표시(AttrSnap.s — 602m). 미준수 = comb · unreg, 비대상 = na(목업 gpass 1542).
 * - 보안 칸은 아직 AttrSnap에 없다 — [보안] 칩은 누를 수 있고(목업) 맞는 행이 없다.
 * - 선택은 속성 id를 따라간다(행이 옮겨져도 다른 속성으로 바뀌지 않음 — BH-model-378).
 */
import type { AttrSnap, EntitySnap, LiveItems } from '@neodb/model-doc';
import type { Layout } from '../canvas/toFlow';
import type { AttrPatch } from '../edits';

export const GRID_PAGE = 300;
export type GridFilter = 'all' | 'bad' | 'sec' | 'na';
/** 속성 id → 표준 상태(서버 판정) */
export type StdOf = ReadonlyMap<string, string>;
/** 행의 표준 상태 — 서버 판정 우선, 없으면 문서 표시 */
export const stdOf = (a: AttrSnap, judge?: StdOf): string | undefined => judge?.get(a.id) ?? a.s;
/**
 * 아직 유효한 서버 판정만 — 판정을 받을 때의 문서 표시(sAt)와 지금 표시가 다르면(로컬 일괄 비대상 등) 판정이 갱신될 때까지 문서 표시를 쓴다(TPG6F08-05).
 * 상태 열과 거르기가 같은 값을 보도록 둘 다 이 결과를 쓴다.
 */
export function freshJudge(judge: StdOf, sAt: ReadonlyMap<string, string | undefined>, items: LiveItems): Map<string, string> {
  const out = new Map<string, string>();
  for (const e of items.entities) for (const a of e.attrs) {
    const j = judge.get(a.id);
    if (j !== undefined && sAt.get(a.id) === a.s) out.set(a.id, j);
  }
  return out;
}
/**
 * 판정을 받을 때의 문서 표시(freshJudge의 sAt) — 다시 받은 판정 값이 앞 조회와 같으면(아직 갱신 안 됨) 앞 기준을 잇는다.
 * 로컬 표시가 바뀌어 다시 조회해도 서버가 아직 옛 판정을 주면 문서 표시가 이긴다(TPG6F08-05).
 */
export function judgeBase(byId: StdOf, items: LiveItems, prev?: { byId: StdOf; sAt: ReadonlyMap<string, string | undefined> } | null): Map<string, string | undefined> {
  const out = new Map<string, string | undefined>();
  for (const e of items.entities)
    for (const a of e.attrs) {
      const keep = prev && prev.sAt.has(a.id) && prev.byId.has(a.id) && prev.byId.get(a.id) === byId.get(a.id);
      out.set(a.id, keep ? prev.sAt.get(a.id) : a.s);
    }
  return out;
}
/** 거르기 통과(목업 gpass 1542) */
export function gridPass(a: AttrSnap, filter: GridFilter, judge?: StdOf): boolean {
  const s = stdOf(a, judge);
  if (filter === 'bad') return s === 'comb' || s === 'unreg';
  if (filter === 'sec') return !!(a as AttrSnap & { sec?: string }).sec;
  if (filter === 'na') return s === 'na';
  return true;
}
export interface GridRow {
  e: EntitySnap;
  a: AttrSnap;
  fk: boolean;
}

/** 거르기 · 찾기를 지난 행 전부(그리는 것은 앞 limit행) */
export function gridRows(items: LiveItems, o: { filter: GridFilter; find: string; layout: Layout; judge?: StdOf }): GridRow[] {
  const fk = new Set(items.relations.flatMap((r) => r.fk.map((p) => p.child)));
  const f = o.find, F = f.toUpperCase();
  const out: GridRow[] = [];
  for (const e of items.entities)
    for (const a of e.attrs) if (gridPass(a, o.filter, o.judge) && (!f || a.name.includes(f) || (o.layout === 'A' && a.phys.includes(F)))) out.push({ e, a, fk: fk.has(a.id) });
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

/** 보이는 행(참조 엔터티 제외) 논리명 바꾸기 계획(BH-model-377) — 이름이 바뀌면 표준 상태는 조합 가능(comb), 비대상은 그대로(목업 1605) */
export function replacePlan(rows: readonly GridRow[], find: string, rep: string): Array<{ eid: string; aid: string; name: string; s: 'comb' | 'na' }> {
  if (!find) return [];
  return rows
    .filter((r) => !r.e.ref && r.a.name.includes(find))
    .map((r) => ({ eid: r.e.id, aid: r.a.id, name: r.a.name.split(find).join(rep), s: r.a.s === 'na' ? 'na' : 'comb' }));
}

export interface BulkValues {
  /** 도메인 이름(‘’ = 유지) */
  dom: string;
  /** ‘1’ 예 · ‘0’ 아니오 · ‘’ 유지 */
  nn: '' | '1' | '0';
  /** 표준 — ‘in’ 대상 · ‘na’ 비대상 · ‘’ 유지(목업 1575 g-std) */
  std?: '' | 'in' | 'na';
  /** 비대상 사유(std = na일 때 필수) */
  why?: string;
}
/** 비대상 사유 없이 적용(목업 1613) */
export const NA_WHY = '비대상 사유를 입력하세요 — 확정 결재에서 DA가 검토합니다';
export interface DomainFields {
  type: string | null;
  len: number | null;
  scale: number | null;
}

/** 일괄 계획 — 바꿀 항목이 없으면 오류, 참조 엔터티 속성은 빼고 센다(BH-model-381 · 383) */
export function bulkPlan(scope: readonly string[], items: LiveItems, v: BulkValues, dt?: DomainFields | null): { error: string } | { targets: AttrWrite[]; skipRef: number } {
  if (!v.dom && !v.nn && !v.std) return { error: '바꿀 항목을 고르세요' };
  if (v.std === 'na' && !(v.why ?? '').trim()) return { error: NA_WHY };
  const where = new Map<string, { e: EntitySnap; a: AttrSnap }>();
  for (const e of items.entities) for (const a of e.attrs) where.set(a.id, { e, a });
  const patch: AttrPatch = {};
  if (v.dom) Object.assign(patch, { dom: v.dom }, dt ? { type: dt.type, len: dt.len, scale: dt.scale } : {});
  if (v.nn) patch.nn = v.nn === '1';
  if (v.std === 'na') Object.assign(patch, { s: 'na', naReason: (v.why ?? '').trim() });
  const targets: AttrWrite[] = [];
  let skipRef = 0;
  for (const id of scope) {
    const w = where.get(id);
    if (!w) continue;
    if (w.e.ref) {
      skipRef += 1;
      continue;
    }
    // 표준 ‘대상’ = 비대상이던 속성만 미등록으로 되돌리고 사유를 지운다(목업 1618)
    const own: AttrPatch = v.std === 'in' && w.a.s === 'na' ? { ...patch, s: 'unreg', naReason: '' } : patch;
    targets.push({ eid: w.e.id, aid: w.a.id, patch: own, label: `${w.e.name}.${w.a.name}` });
  }
  return { targets, skipRef };
}

/** 두 번 확인 서명 — 선택이나 값이 바뀌면 확인이 풀린다(BH-model-384) */
export const applySig = (sel: readonly string[], v: BulkValues): string => `${[...sel].sort().join(',')}|${v.dom}|${v.nn}|${v.std ?? ''}|${v.why ?? ''}`;
