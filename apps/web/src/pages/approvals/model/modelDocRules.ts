/**
 * 결재함 모델 확정 문서 — 순수 판정(목업 approvals.html 461 ~ 477 · 514 ~ 600 · 605 ~ 632 · 700 ~ 717줄).
 * 링크 줄 · 바닥 링크 · 제출 사본 항목 묶음 · 변경 배지 · 직전 확정본 사본 색인 · MO-26 비교 줄.
 * 변경 판정은 서버 change 그대로(화면이 다시 짝짓지 않음 — 601 계약), 앞 값만 직전 확정본 사본(baseVer · baseHash)에서 읽는다.
 */
import type { ApprovalDetail } from '@neodb/api-client';
import type { SnapshotItemChange, SnapshotItemRow } from '../../model-confirm/modelVersionsPort';
import { isLive } from '../apprRules';

const q = (d: Pick<ApprovalDetail, 'id' | 'area'>) => `area=${encodeURIComponent(d.area ?? '')}&snap=${encodeURIComponent(d.id)}`;

export interface LinkView {
  label: string;
  to: string;
}
/** 머리 링크 줄(BH-approvals-048) — 비교 버튼 글은 diffLabel */
export function modelLinks(d: Pick<ApprovalDetail, 'id' | 'area' | 'step'>, ver: number | null): LinkView[] {
  const L: LinkView[] = [
    { label: ver ? `v${ver} 모델 보기` : '모델 보기', to: `/model?${q(d)}` },
    { label: '산출물', to: `/outputs?${q(d)}` },
  ];
  if (d.step !== 'done') L.push({ label: `DDL${isLive(d.step) ? ' (검토용)' : ''}`, to: `/ddl?${q(d)}` });
  return L;
}
export const diffLabel = (base: number | null): string => (base ? `v${base} 대비 변경` : '직전 확정본 대비 변경');

/** 완료 문서 바닥(BH-approvals-097) */
export function doneLinks(d: Pick<ApprovalDetail, 'id' | 'area'>, ver: number | null): Array<LinkView & { primary: boolean }> {
  return [
    { label: '이 확정본으로 DDL', to: `/ddl?${q(d)}`, primary: false },
    { label: ver ? `v${ver} 확정본 보기` : '확정본 보기', to: `/model?${q(d)}`, primary: true },
  ];
}
export const modelHref = (d: Pick<ApprovalDetail, 'id' | 'area'>) => `/model?${q(d)}`;

export const CHANGE_BADGE: Readonly<Partial<Record<SnapshotItemChange, [string, string]>>> = { add: ['b-success', '추가'], change: ['b-info', '변경'], del: ['b-danger', '삭제'] };

export interface SnapGroup {
  entityId: string;
  entity: string;
  table: string;
  /** 묶음 배지 — 속성 줄이 모두 추가 · 모두 삭제일 때만(서버가 엔터티 변경을 따로 주지 않는다) */
  change: SnapshotItemChange | null;
  rows: SnapshotItemRow[];
  /** 엔터티명 · 테이블명이 바뀌었으면 그 전 값(목업 approvals.html 589 ‘엔터티명 · 테이블명 바뀜 (v(N-1): …)’) */
  was?: { entity?: string; table?: string };
  /** 같은 테이블명을 지우고 다시 만듦 — 통째 추가 묶음의 테이블명이 통째 삭제 묶음의 테이블명과 같음(목업 approvals.html 571 reE · 590) */
  re: boolean;
}
const PU = (s: string) => s.trim().toUpperCase();
/** 같은 컬럼명을 지우고 다시 추가한 줄(attrId) — 같은 엔터티에서 추가 줄의 컬럼명이 삭제 줄의 컬럼명과 같음. 통째 추가 · 삭제 묶음은 짝이 없어 보지 않는다(목업 approvals.html 575 · 591) */
export function reRows(g: SnapGroup): Set<string> {
  if (g.change) return new Set();
  const gone = new Set(g.rows.filter((r) => r.change === 'del' && r.column.trim()).map((r) => PU(r.column)));
  return new Set(g.rows.filter((r) => r.change === 'add' && r.column.trim() && gone.has(PU(r.column))).map((r) => r.attrId));
}
/** 서버 순서(엔터티 이름 → 속성 순서) 그대로 이어진 같은 엔터티를 묶는다. 엔터티명 · 테이블명 전 값은 change 행의 바뀐 칸(was · 직전 확정본 사본)에서 */
export function groupRows(rows: readonly SnapshotItemRow[], base?: ReadonlyMap<string, BaseAttr> | null): SnapGroup[] {
  const out: SnapGroup[] = [];
  for (const r of rows) {
    const last = out[out.length - 1];
    if (last && last.entityId === r.entityId) last.rows.push(r);
    else out.push({ entityId: r.entityId, entity: r.entity, table: r.table, change: null, rows: [r], re: false });
  }
  for (const g of out) {
    const c = g.rows[0]!.change;
    g.change = (c === 'add' || c === 'del') && g.rows.every((r) => r.change === c) ? c : null;
    for (const r of g.rows) {
      const f = changedFields(r, base);
      if (!f || (!('entity' in f) && !('table' in f))) continue;
      g.was = { ...('entity' in f ? { entity: cellText(f.entity ?? null) } : {}), ...('table' in f ? { table: cellText(f.table ?? null) } : {}) };
      break;
    }
  }
  const goneTables = new Set(out.filter((g) => g.change === 'del' && g.table.trim()).map((g) => PU(g.table)));
  for (const g of out) g.re = g.change === 'add' && !!g.table.trim() && goneTables.has(PU(g.table));
  return out;
}

/** 직전 확정본 사본의 속성 값(앞 값) */
export interface BaseAttr {
  entity: string;
  table: string;
  attr: string;
  column: string;
  type: string | null;
  len: number | null;
  scale: number | null;
  desc: string;
}
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const num = (v: unknown): number | null => (typeof v === 'number' ? v : null);
/** 사본 본문(model-doc Snapshot — entities[].attrs[]) → 속성 id 색인. 모양이 틀린 곳은 건너뛴다 */
export function baseIndex(body: unknown): Map<string, BaseAttr> {
  const m = new Map<string, BaseAttr>();
  const ents = (body as { entities?: unknown } | null)?.entities;
  if (!Array.isArray(ents)) return m;
  for (const e of ents as Array<Record<string, unknown>>) {
    if (!e || e.ref) continue;
    const attrs = Array.isArray(e.attrs) ? (e.attrs as Array<Record<string, unknown>>) : [];
    for (const a of attrs) {
      if (typeof a?.id !== 'string') continue;
      m.set(a.id, { entity: str(e.name), table: str(e.phys), attr: str(a.name), column: str(a.phys), type: typeof a.type === 'string' ? a.type : null, len: num(a.len), scale: num(a.scale), desc: str(a.desc) });
    }
  }
  return m;
}

/** 사본 본문의 표준 예외 속성 수(목업 approvals.html 467 — 제출 모델 E[].a[].s === 'ex', 참조 엔터티 제외). 모양이 틀리면 null */
export function exCount(body: unknown): number | null {
  const ents = (body as { entities?: unknown } | null)?.entities;
  if (!Array.isArray(ents)) return null;
  let n = 0;
  for (const e of ents as Array<Record<string, unknown>>) {
    if (!e || e.ref || !Array.isArray(e.attrs)) continue;
    for (const a of e.attrs as Array<Record<string, unknown>>) if (a?.s === 'ex') n++;
  }
  return n;
}

/** 재추가 색인 키 — 속성 id는 엔터티별(validate.ts:125)이라 (엔터티, 속성)으로 묶는다(TP3023-R1-01 · 목업 approvals.html 572 ~ 575 같은 엔터티 안 판정) */
export const reKey = (entityId: string, attrId: string): string => `${entityId}\u0000${attrId}`;

/**
 * 재추가 판정 색인(TP3023-02 · 목업 approvals.html 566 ~ 591 siRows — 전체 비교 뒤 찾기 · 변경분만을 적용) — 찾기 · 페이지 나누기 **전** 전체 행에서 구한다.
 * attrs = ‘재추가’ 배지 줄(reKey(entityId, attrId)), ents = ‘같은 테이블명을 지우고 다시 만듦’ 묶음(entityId)
 */
export function reIndex(rows: readonly SnapshotItemRow[]): { attrs: Set<string>; ents: Set<string> } {
  const attrs = new Set<string>();
  const ents = new Set<string>();
  for (const g of groupRows(rows)) {
    for (const id of reRows(g)) attrs.add(reKey(g.entityId, id));
    if (g.re) ents.add(g.entityId);
  }
  return { attrs, ents };
}

/** 표 칸 — 속성 · 컬럼 · 타입 · 길이 · 소수점 · 설명 */
export type CellKey = 'attr' | 'column' | 'type' | 'len' | 'scale' | 'desc';
export const CELL_KEYS: readonly CellKey[] = ['attr', 'column', 'type', 'len', 'scale', 'desc'];
export const cellText = (v: string | number | null): string => (v === null || v === '' ? '' : String(v));

export const typeText = (x: { type: string | null; len: number | null; scale: number | null }): string =>
  `${x.type ?? ''}${x.len != null ? `(${x.len}${x.scale != null ? `,${x.scale}` : ''})` : ''}`;
/** 컬럼 · 타입 한 칸(목업 app.js 1780 `${p} ${tyS}`) */
const physText = (x: { column: string; type: string | null; len: number | null; scale: number | null }) => [x.column, typeText(x)].filter(Boolean).join(' ');
const summary = (x:{ attr: string; column: string; type: string | null; len: number | null; scale: number | null }) => [x.attr, x.column, typeText(x)].filter(Boolean).join(' · ');

/**
 * 서버가 준 바꾸기 전 값(G6F23 change.was — 보이는 칸 중 직전 확정본과 다른 칸만, F-748 · BH-model-468).
 * change 행에 칸이 하나라도 있으면 새 값에 그 칸만 되돌린 앞 값, 없으면 null(옛 응답 — 직전 확정본 사본과 견준다)
 */
export function wasAttr(r: SnapshotItemRow): BaseAttr | null {
  const w = r.change === 'change' ? r.was : undefined;
  if (!w || !Object.keys(w).length) return null;
  const pick = <K extends CellKey>(k: K): BaseAttr[K] => (k in w ? (w[k] as BaseAttr[K]) : r[k]);
  return { entity: w.entity ?? r.entity, table: w.table ?? r.table, attr: pick('attr'), column: pick('column'), type: pick('type'), len: pick('len'), scale: pick('scale'), desc: pick('desc') };
}
type FieldKey = CellKey | 'entity' | 'table';
const FIELD_KEYS: readonly FieldKey[] = ['entity', 'table', ...CELL_KEYS];
/**
 * change 행의 바뀐 칸과 그 앞 값 — 서버 was가 있으면 그대로, 없으면 직전 확정본 사본과 다른 칸만(TPG6F25-01).
 * change 행이 아니거나 견줄 앞 값이 없으면 null
 */
export function changedFields(r: SnapshotItemRow, base?: ReadonlyMap<string, BaseAttr> | null): Partial<Record<FieldKey, string | number | null>> | null {
  if (r.change !== 'change') return null;
  if (r.was && Object.keys(r.was).length) return r.was;
  const b = base?.get(r.attrId);
  if (!b) return null;
  const out: Partial<Record<FieldKey, string | number | null>> = {};
  for (const k of FIELD_KEYS) if (cellText(b[k]) !== cellText(r[k])) out[k] = b[k];
  return out;
}
/** 직전 확정본 사본을 읽어야 하는가 — was 없는 change 행이 있을 때만 */
export const needsBase = (rows: readonly SnapshotItemRow[]): boolean => rows.some((r) => r.change === 'change' && !wasAttr(r));

const KIND: Readonly<Record<Exclude<SnapshotItemChange, 'same'>, string>> ={ add: '추가', change: '변경', del: '삭제' };
/**
 * MO-26 비교 줄 — [구분, 대상, 앞(v기준), 뒤(v신청)]. change 행은 바뀐 칸의 실제 전 · 후만(TPG6F25-01 · 목업 app.js 1772 ~ 1773):
 * 엔터티명 · 물리명(테이블명)은 엔터티마다 한 줄, 속성 칸(이름 · 컬럼 · 타입)은 요약 한 줄, 설명은 따로 한 줄
 */
export function diffRows(rows: readonly SnapshotItemRow[], base: ReadonlyMap<string, BaseAttr>): Array<[string, string, string, string]> {
  const out: Array<[string, string, string, string]> = [];
  const seen = new Set<string>();
  const t = (v: string | number | null | undefined) => cellText(v ?? null) || '(빈 값)';
  for (const r of rows) {
    if (r.change === 'same') continue;
    const k = r.change as Exclude<SnapshotItemChange, 'same'>;
    const f = changedFields(r, base);
    if (f) {
      const n = out.length;
      for (const [fk, label] of [['entity', '엔터티명'], ['table', '물리명']] as const) {
        if (!(fk in f) || seen.has(`${r.entityId}:${fk}`)) continue;
        seen.add(`${r.entityId}:${fk}`);
        out.push(['변경', `${r.entity} (${label})`, t(f[fk]), t(r[fk])]);
      }
      // 목업 app.js 1780: 논리명은 ‘(논리명)’ 줄로 따로, 컬럼명 · 타입이 바뀐 때만 ‘컬럼 타입’ 줄(F-774 — 논리명만 바뀌면 컬럼 · 타입을 반복하지 않음)
      if ('attr' in f) out.push(['변경', `${r.entity}.${r.attr} (논리명)`, t(f.attr), t(r.attr)]);
      if ((['column', 'type', 'len', 'scale'] as const).some((x) => x in f)) {
        const old = { ...r, ...f } as BaseAttr;
        out.push(['변경', `${r.entity}.${r.attr}`, physText(old), physText(r)]);
      }
      if ('desc' in f) out.push(['변경', `${r.entity}.${r.attr} (설명)`, t(f.desc), t(r.desc)]);
      // 보이는 칸이 하나도 다르지 않은 change 행(이 행에 없는 칸이 바뀜)도 빠뜨리지 않는다 — 엔터티명 · 물리명 줄로 이미 보인 행은 빼고
      if (out.length === n && !('entity' in f) && !('table' in f)) out.push(['변경', `${r.entity}.${r.attr}`, summary(r), summary(r)]);
      continue;
    }
    const b = base.get(r.attrId);
    const before = k === 'add' ? '—' : b ? summary(b) : k === 'del' ? summary(r) : '—';
    out.push([KIND[k], `${r.entity}.${r.attr}`, before, k === 'del' ? '—' : summary(r)]);
  }
  return out;
}
