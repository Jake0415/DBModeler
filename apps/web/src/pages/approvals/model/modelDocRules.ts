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
}
/** 서버 순서(엔터티 이름 → 속성 순서) 그대로 이어진 같은 엔터티를 묶는다 */
export function groupRows(rows: readonly SnapshotItemRow[]): SnapGroup[] {
  const out: SnapGroup[] = [];
  for (const r of rows) {
    const last = out[out.length - 1];
    if (last && last.entityId === r.entityId) last.rows.push(r);
    else out.push({ entityId: r.entityId, entity: r.entity, table: r.table, change: null, rows: [r] });
  }
  for (const g of out) {
    const c = g.rows[0]!.change;
    g.change = (c === 'add' || c === 'del') && g.rows.every((r) => r.change === c) ? c : null;
  }
  return out;
}

/** 직전 확정본 사본의 속성 값(앞 값) */
export interface BaseAttr {
  entity: string;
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
      m.set(a.id, { entity: str(e.name), attr: str(a.name), column: str(a.phys), type: typeof a.type === 'string' ? a.type : null, len: num(a.len), scale: num(a.scale), desc: str(a.desc) });
    }
  }
  return m;
}

/** 표 칸 — 속성 · 컬럼 · 타입 · 길이 · 소수점 · 설명 */
export type CellKey = 'attr' | 'column' | 'type' | 'len' | 'scale' | 'desc';
export const CELL_KEYS: readonly CellKey[] = ['attr', 'column', 'type', 'len', 'scale', 'desc'];
export const cellText = (v: string | number | null): string => (v === null || v === '' ? '' : String(v));

export const typeText = (x: { type: string | null; len: number | null; scale: number | null }): string =>
  `${x.type ?? ''}${x.len != null ? `(${x.len}${x.scale != null ? `,${x.scale}` : ''})` : ''}`;
const summary = (x: { attr: string; column: string; type: string | null; len: number | null; scale: number | null }) => [x.attr, x.column, typeText(x)].filter(Boolean).join(' · ');

/**
 * 서버가 준 바꾸기 전 값(G6F23 change.was — 보이는 칸 중 직전 확정본과 다른 칸만, F-748 · BH-model-468).
 * change 행에 칸이 하나라도 있으면 새 값에 그 칸만 되돌린 앞 값, 없으면 null(옛 응답 — 직전 확정본 사본과 견준다)
 */
export function wasAttr(r: SnapshotItemRow): BaseAttr | null {
  const w = r.change === 'change' ? r.was : undefined;
  if (!w || !Object.keys(w).length) return null;
  const pick = <K extends CellKey>(k: K): BaseAttr[K] => (k in w ? (w[k] as BaseAttr[K]) : r[k]);
  return { entity: w.entity ?? r.entity, attr: pick('attr'), column: pick('column'), type: pick('type'), len: pick('len'), scale: pick('scale'), desc: pick('desc') };
}
/** 직전 확정본 사본을 읽어야 하는가 — was 없는 change 행이 있을 때만 */
export const needsBase = (rows: readonly SnapshotItemRow[]): boolean => rows.some((r) => r.change === 'change' && !wasAttr(r));

const KIND: Readonly<Record<Exclude<SnapshotItemChange, 'same'>, string>> ={ add: '추가', change: '변경', del: '삭제' };
/** MO-26 비교 줄 — [구분, 대상, 앞(v기준), 뒤(v신청)] */
export function diffRows(rows: readonly SnapshotItemRow[], base: ReadonlyMap<string, BaseAttr>): Array<[string, string, string, string]> {
  return rows
    .filter((r) => r.change !== 'same')
    .map((r) => {
      const k = r.change as Exclude<SnapshotItemChange, 'same'>;
      const b = wasAttr(r) ?? base.get(r.attrId);
      const before = k === 'add' ? '—' : b ? summary(b) : k === 'del' ? summary(r) : '—';
      const after = k === 'del' ? '—' : summary(r);
      return [KIND[k], `${r.entity}.${r.attr}`, before, after];
    });
}
