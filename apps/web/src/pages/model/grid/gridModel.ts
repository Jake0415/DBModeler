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
/** 저장 상태 — seq = 서버가 확인한 이 탭의 마지막 순번(ACK), waiting = 아직 확인 안 된 편집이 있음 */
export interface SaveSeq {
  seq: number;
  waiting: boolean;
}
/**
 * 표를 연 뒤 표준 표시(s)가 바뀐 속성 — need = 서버 판정이 그 변경을 반영했다고 볼 판정 기준 순번(basis.srcSeq 하한), null = 저장 확인 전.
 * seen = 마지막으로 본 문서 표시.
 */
export interface StdMarks {
  seen: ReadonlyMap<string, string | undefined>;
  need: ReadonlyMap<string, number | null>;
}
/**
 * 표준 표시 변경 추적(TPG6F08-05 · R1-07) — 표시가 바뀐 속성은 저장 확인 전 null, 저장이 확인되면 max(ACK 순번, 앞 판정 기준 + 1)
 * (내 편집이면 ACK 순번 = 그 변경 순번, 다른 편집자 변경이면 앞 판정 다음 순번부터). 같은 입력이면 같은 결과(두 번 렌더에도 안전).
 */
export function trackStd(prev: StdMarks | null, items: LiveItems, save: SaveSeq, lastSrc: number | null): StdMarks {
  const seen = new Map<string, string | undefined>();
  const need = new Map<string, number | null>(prev?.need ?? []);
  for (const e of items.entities)
    for (const a of e.attrs) {
      seen.set(a.id, a.s);
      if (prev && prev.seen.has(a.id) && prev.seen.get(a.id) !== a.s) need.set(a.id, null);
    }
  if (!save.waiting) {
    const at = Math.max(save.seq, (lastSrc ?? 0) + 1);
    for (const [id, n] of need) if (n === null) need.set(id, at);
  }
  return { seen, need };
}
/**
 * 아직 유효한 서버 판정만 — 표를 연 뒤 표시가 바뀐 속성은 판정 기준 순번(basis.srcSeq)이 그 변경에 닿아야 서버 판정을 쓴다(값이 앞 판정과 같아도).
 * 그 전에는 문서 표시. 상태 열과 거르기가 같은 값을 보도록 둘 다 이 결과를 쓴다.
 */
export function freshJudge(judge: StdOf, src: number | null, marks: StdMarks): Map<string, string> {
  const out = new Map<string, string>();
  for (const [id, j] of judge) {
    if (!marks.need.has(id)) {
      out.set(id, j);
      continue;
    }
    const n = marks.need.get(id);
    if (n != null && src != null && src >= n) out.set(id, j);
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
