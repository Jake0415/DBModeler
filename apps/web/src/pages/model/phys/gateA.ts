/**
 * 게이트 A(PN-35 · PH-R02) — 물리로 가기 전 점검. 테이블명 미정 · 컬럼 미매핑 · 타입 미정(physType NO_MAP) · 명명 템플릿 경고(physName warn).
 * 등급은 모두 ‘경고’(01 §11.1 · F-009) — 막지 않는다. 504 모델 검증이 구조 묶음에 이 목록을 다시 쓴다(내보냄).
 * 목업 gateRows 2205 · drawGate 2615.
 */
import { physName } from '@neodb/rules';
import type { AttrSnap, EntitySnap, LiveItems } from '@neodb/model-doc';
import { physTypeOf, type Mode, type PhysCtx } from './physView';

export type GateCode = 'table' | 'attr' | 'naming';
export interface GateRow {
  code: GateCode;
  entity: EntitySnap;
  attr: AttrSnap | null;
  /** 컬럼 물리명 없음(테이블명 미정 포함) */
  unmapped: boolean;
  /** 타입 미정(NO_MAP) */
  untyped: boolean;
  label: string;
  level: 'warning';
}
export interface GateResult {
  rows: GateRow[];
  count: number;
  unmapped: number;
  untyped: number;
}

export function gateA(items: LiveItems, ctx: PhysCtx): GateResult {
  const rows: GateRow[] = [];
  for (const e of items.entities) {
    if (e.ref) continue;
    if (!e.phys) rows.push({ code: 'table', entity: e, attr: null, unmapped: true, untyped: false, label: '테이블명 미정', level: 'warning' });
    else {
      const w = physName(ctx.naming.table, { entityStdName: e.phys }, ctx.dbms).warn;
      if (w) rows.push({ code: 'naming', entity: e, attr: null, unmapped: false, untyped: false, label: `명명 템플릿 — ${w}`, level: 'warning' });
    }
    for (const a of e.attrs) {
      const um = !a.phys, tn = physTypeOf(a, ctx).missing;
      if (um || tn) rows.push({ code: 'attr', entity: e, attr: a, unmapped: um, untyped: tn, label: [um ? '미매핑' : '', tn ? '타입 미정' : ''].filter(Boolean).join('·'), level: 'warning' });
    }
  }
  return { rows, count: rows.length, unmapped: rows.filter((r) => r.unmapped).length, untyped: rows.filter((r) => r.untyped).length };
}

/** 띠 글(131) — 굵은 머리 · 나머지 */
export function gateBannerParts(g: GateResult, mode: Mode): [string, string] {
  if (!g.count) return ['게이트 A · 통과', ' — 물리 반영 전 점검에서 남은 경고가 없습니다.'];
  return [`게이트 A · 경고 ${g.count}`, ` — 미매핑 ${g.unmapped} · 타입 미정 ${g.untyped}. ${mode === 'A' ? '물리에 반영하기 전에 고칠 항목입니다 — [다음 미매핑으로]로 차례로 보세요.' : '진행은 막지 않습니다.'}`];
}
export const gateBannerText = (g: GateResult, mode: Mode) => gateBannerParts(g, mode).join('');
/** 패널 맨 위 띠(335) */
export const gatePanelText = (n: number) =>
  n ? `물리 반영 전 점검(게이트 A) — 테이블명 · 미매핑 · 타입 미정 경고 ${n}건이 아래 표준 · 구조에 있습니다. 진행은 막지 않습니다.` : '물리 반영 전 점검(게이트 A) — 남은 경고가 없습니다.';
/** 엔터티의 미매핑 수(다음 미매핑으로 — 132) */
export const unmappedIn = (g: GateResult, eid: string) => g.rows.filter((r) => r.entity.id === eid && (r.unmapped || r.untyped)).length;
