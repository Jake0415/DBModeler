/**
 * 물리 값(순수 · T-P2-406c) — 문서에는 논리 값과 위치만 있고 물리 값은 그릴 때 계산한다(조정자 결정 ③ · M-8).
 * 컬럼 타입 = packages/rules physType(논리 타입, 길이, 소수점, 시스템 DBMS, 시스템 매핑) — 매핑 없음(NO_MAP)은 ‘— 타입 미정’(PH-R02 · PH-R04).
 * 제약 · 인덱스 이름 = namesFor(시스템 명명 템플릿)(PH-R03 — 목업 consRows 1177 ~ 1195). 테이블명 = 엔터티 물리명(없으면 ‘— 미매핑’).
 */
import type { LogicalType, NamingTemplate, TypeMap } from '@neodb/domain';
import type { SystemTypeMap } from '@neodb/api-client';
import { namesFor, physType } from '@neodb/rules';
import type { AttrSnap, EntitySnap, LiveItems, RelationSnap } from '@neodb/model-doc';
import type { PhysOf } from '../registry';
import { fkMissing, relCols, ukOf } from '../relations/relOps';

export interface PhysCtx {
  dbms: string;
  naming: NamingTemplate;
  /** 시스템 타입 매핑(catalog useTypeMap) — 아직 없으면 null(모든 타입 미정) */
  map: SystemTypeMap | null;
  /** 매핑을 다 읽었나(읽는 중이면 false — 물리로 가지 않음) */
  ready?: boolean;
}
export const UNMAPPED = '— 미매핑';
export const UNTYPED = '— 타입 미정';

export interface PhysTypeCell {
  type: string;
  len: string;
  scale: string;
  /** 전체 물리 타입(예 VARCHAR2(10)) */
  full: string;
  missing: boolean;
  warn: string;
}
const NONE: PhysTypeCell = { type: UNTYPED, len: '', scale: '', full: '', missing: true, warn: '매핑 없음' };

export function physTypeOf(a: AttrSnap, ctx: PhysCtx): PhysTypeCell {
  if (!a.type || !ctx.map) return NONE;
  const lt = ctx.map.types.find((t) => t.ab === a.type);
  if (!lt) return NONE;
  // API 형(dbms null 허용) → 도메인 형(없으면 undefined)
  const logical = { ...lt, dbms: lt.dbms ?? undefined } as LogicalType;
  const r = physType(logical, a.len, a.scale, ctx.dbms, { code: ctx.map.systemCode, rules: ctx.map.rules as TypeMap });
  if (r.reason === 'NO_MAP' || !r.type) return NONE;
  const m = /^([^(]+?)\s*(?:\(\s*([^,)]+)\s*(?:,\s*([^)]+))?\))?$/.exec(r.type);
  return { type: m?.[1] ?? r.type, len: m?.[2] ?? '', scale: m?.[3] ?? '', full: r.type, missing: false, warn: r.warn };
}

/** 406 EntityNode 물리 6칸 값(hooks.physOf) */
export function makePhysOf(ctx: PhysCtx): PhysOf {
  return (a) => {
    const t = physTypeOf(a, ctx);
    return { name: a.phys || UNMAPPED, type: t.type, len: t.missing ? '' : t.len, scale: t.missing ? '' : t.scale };
  };
}

export interface ConsRow {
  kind: 'PK' | 'UK' | 'FK' | 'IX';
  name: string;
  cols: string;
  note: string;
  warn?: boolean;
}
const colsOf = (list: AttrSnap[]) => list.map((a) => a.phys || a.name).join(', ');
const DEL_NOTE: Record<string, string> = { cascade: 'CASCADE', setnull: 'SET NULL' };

/**
 * 물리 FK 성립 판정(목업 fkOf — 관계 패널 · 제약 탭 · DDL이 함께 쓴다, TP2406c-09) — 논리 짝(fkMissing)이 맞아도
 * 부모 · 자식 테이블 물리명, 부모 PK 물리명, 자식 FK 컬럼 물리명 중 하나라도 없으면 ‘FK 누락’. null = 성립.
 */
export function physFkMissing(items: LiveItems, r: RelationSnap): string | null {
  if (r.kind === 'mn') return null;
  const p = items.entities.find((x) => x.id === r.from), c = items.entities.find((x) => x.id === r.to);
  if (!p || !c) return null;
  // 목업 fkOf 순서(app.js 766 ~ 768): 테이블 물리명 → 부모 PK 없음 → 부모 PK 물리명 → 짝(BH-model-188)
  if (!p.phys || !c.phys) return `${c.phys ? p.name : c.name} 테이블 물리명 없음`;
  const pk = p.attrs.filter((a) => a.pk);
  if (!pk.length) return `${p.name} PK 없음`;
  if (pk.some((a) => !a.phys)) return `${p.name} PK 물리명 없음`;
  const why = fkMissing(items, r);
  if (why) return why;
  const cols = pk.map((k) => c.attrs.find((a) => a.id === r.fk.find((f) => f.parent === k.id)?.child));
  const have = cols.filter((a) => a?.phys).length;
  if (have === pk.length) return null;
  return have ? `부모 PK ${pk.length}개 중 ${have}개만 대응 — 나머지 컬럼 지정 필요` : 'FK 컬럼 물리명 없음';
}

/** 제약 · 인덱스 탭(물리 · 통합) — 테이블명이 없으면 경고만 */
/** 테이블 이름(명명 템플릿 — consOf의 UK 이름 머리와 같다, T-P5-406 [+ UK] 창) */
export const tableOf = (e: EntitySnap, ctx: PhysCtx): string => namesFor(ctx.naming, { entityStdName: e.phys, parents: [], indexCount: 0 }, ctx.dbms).find((n) => n.kind === 'table')!.name;
/** 다음 엔터티 UK 이름 — 살아 있는 속성이 남은 UK 묶음 수 + 1(consOf 차례와 같다) */
export const nextUkName = (e: EntitySnap, ctx: PhysCtx): string => `${tableOf(e, ctx)}_UK${(e.uks ?? []).filter((u) => u.some((id) => e.attrs.some((a) => a.id === id))).length + 1}`;
export function consOf(items: LiveItems, e: EntitySnap, ctx: PhysCtx): { warn: string | null; rows: ConsRow[] } {
  if (!e.phys) return { warn: '테이블 물리명이 정해지지 않아 제약조건 이름을 만들 수 없습니다 — 게이트 A 경고', rows: [] };
  const byId = (id: string) => items.entities.find((x) => x.id === id);
  const fks = items.relations.filter((r) => r.to === e.id && r.kind !== 'mn');
  const ok = fks.filter((r) => !r.noFk && !physFkMissing(items, r));
  const names = namesFor(ctx.naming, { entityStdName: e.phys, parents: ok.map((r) => byId(r.from)?.phys ?? ''), indexCount: ok.length }, ctx.dbms);
  const table = names.find((n) => n.kind === 'table')!.name;
  const fkNames = names.filter((n) => n.kind === 'fk');
  const ixNames = names.filter((n) => n.kind === 'index');
  const rows: ConsRow[] = [{ kind: 'PK', name: names.find((n) => n.kind === 'pk')!.name, cols: colsOf(e.attrs.filter((a) => a.pk)), note: '인덱스 자동' }];
  // 엔터티 UK 묶음(EntitySnap.uks — 목업 consRows 1184 · app.js 789 e.uk): PK 다음, 살아 있는 속성만. 1:1 관계 UK와 같은 열이면 한 번만(G6F35)
  for (const u of e.uks ?? []) {
    const list = u.map((id) => e.attrs.find((a) => a.id === id)).filter((a): a is AttrSnap => !!a);
    if (list.length) rows.push({ kind: 'UK', name: `${table}_UK${rows.filter((x) => x.kind === 'UK').length + 1}`, cols: colsOf(list), note: '' });
  }
  fks.forEach((r) => {
    const u = ukOf(items, r);
    if (u && rows.some((x) => x.kind === 'UK' && x.cols === u.join(', '))) return;
    if (u) rows.push({ kind: 'UK', name: `${table}_UK${rows.filter((x) => x.kind === 'UK').length + 1}`, cols: u.join(', '), note: '' });
  });
  fks.forEach((r) => {
    // FK 제외(602m noFk — 목업 consRows 1182: f.st === 'ex' → ‘FK 제외’ · 이유 · 경고 아님)가 누락보다 먼저(edgeFk와 같은 순서)
    if (r.noFk) return rows.push({ kind: 'FK', name: 'FK 제외', cols: '—', note: r.noFk });
    const why = physFkMissing(items, r);
    if (why) return rows.push({ kind: 'FK', name: 'FK 누락', cols: '—', note: why, warn: true });
    const i = ok.indexOf(r);
    const p = byId(r.from);
    rows.push({ kind: 'FK', name: fkNames[i]!.name, cols: colsOf(relCols(items, r)), note: `→ ${p?.phys || p?.name || ''}${r.from === r.to ? ' (재귀)' : ''}${DEL_NOTE[r.onDelete] ? ` · ON DELETE ${DEL_NOTE[r.onDelete]}` : ''}` });
  });
  ok.forEach((r, i) => rows.push({ kind: 'IX', name: ixNames[i]!.name, cols: colsOf(relCols(items, r)), note: 'FK 인덱스' }));
  return { warn: null, rows };
}

/** 모델 트리의 물리 제약 행(PK · FK · UK · 인덱스) — 이름은 제약 탭과 같은 consOf(명명 템플릿) */
export const treeCons = (items: LiveItems, sys: Pick<PhysCtx, 'dbms' | 'naming'>) =>
  items.entities.flatMap((e) =>
    e.ref ? [] : consOf(items, e, { dbms: sys.dbms, naming: sys.naming, map: null, ready: true }).rows.filter((c) => !c.warn).map((c) => ({ kind: c.kind, name: c.name, ent: e.id })),
  );
/** 모델 트리의 관계 행 */
export const treeRels = (items: LiveItems) =>
  items.relations.map((r) => ({ from: r.from, to: r.to, id: r.id, name: r.name, kind: r.kind, miss: r.noFk ? null : physFkMissing(items, r), noFk: !!r.noFk, fkAttrs: r.fk.map((f) => f.child) }));

/** 관계의 FK 제약 이름(관계 패널 · 통합 관계선) — 없으면 null */
export function fkNameOf(items: LiveItems, r: RelationSnap, ctx: PhysCtx): string | null {
  const c = items.entities.find((x) => x.id === r.to);
  if (!c || r.kind === 'mn' || physFkMissing(items, r)) return null;
  const ok = items.relations.filter((x) => x.to === c.id && x.kind !== 'mn' && !physFkMissing(items, x));
  if (!c.phys) return null;
  const rows = consOf(items, c, ctx).rows.filter((x) => x.kind === 'FK' && !x.warn);
  return rows[ok.findIndex((x) => x.id === r.id)]?.name ?? null;
}

/* ---------- 보기(논리 · 물리 · 통합) ---------- */
export type Mode = 'L' | 'P' | 'A';
export const modeKey = (uid: string, area: string) => `neodb-model-mode-${uid}-${area}`;
export const parseMode = (v: string | null | undefined): Mode | null => (v === 'L' || v === 'P' || v === 'A' ? v : null);
