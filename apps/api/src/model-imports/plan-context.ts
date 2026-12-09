// 계획 입력 읽기(T-P2-302) — 같은 시스템 영역들의 작업본 · 지운 항목 · 확정본(문서 재생) · DBMS · 타입 매핑 · 판정 근거.
// 투영(T-P2-502)이 없어 W1은 영역마다 latestCheckpoint + updatesAfter를 재생한다(조정자 판단 — 502 뒤 투영으로 바꾼다, followups).
// apps/worker/src/intake/plan-context.ts와 같은 내용(앱끼리 가져올 수 없음 — 공용 패키지로 옮기는 일은 followups). 순수 판정은 @neodb/rules planModelDef 하나.
import { and, asc, desc, eq, gt, isNull, lte, ne, sql } from 'drizzle-orm';
import * as Y from 'yjs';
import { latestCheckpoint, schema, updatesAfter, type Db, type DbTx } from '@neodb/db';
import type { Actor, Dbms, ImportBasis, LogicalType, Role, TypeMap } from '@neodb/domain';
import { entitiesMap, liveItems, type YMap } from '@neodb/model-doc';
import { canUser, defaultTypeRules, physType, systemTypeNames, typeFits, type PlanArea, type PlanAttr, type PlanDeletedEntity, type PlanEntity, type RulesCtx } from '@neodb/rules';

type Q = Db | DbTx;
const SYS = schema.systems, AREA = schema.areas, MV = schema.modelVersions, TM = schema.typeMaps, LT = schema.logicalTypes;
const U = schema.users, UR = schema.userRoles, US = schema.userSystems;

export interface DocState { doc: Y.Doc; seq: number }

/** 버전 문서 — 마지막 체크포인트 + 그 뒤 갱신. 아무것도 없으면(아직 열지 않은 새 버전) null */
export async function loadDoc(db: Q, areaId: string, ver: number): Promise<DocState | null> {
  const cp = await latestCheckpoint(db, areaId, ver);
  const ups = await updatesAfter(db, areaId, ver, cp?.seq ?? 0);
  if (!cp && !ups.length) return null;
  // 갱신을 하나씩 적용하면 갱신 수에 제곱으로 느려진다(측정: 엔터티 1000개 갱신 1000개 97초) — 먼저 합쳐 한 번에 적용(0.5초)
  const parts = [...(cp ? [new Uint8Array(cp.state)] : []), ...ups.map((u) => new Uint8Array(u.update))];
  const doc = new Y.Doc();
  Y.applyUpdate(doc, parts.length === 1 ? parts[0]! : Y.mergeUpdates(parts));
  return { doc, seq: ups.length ? ups[ups.length - 1]!.seq : cp!.seq };
}

/**
 * 버전 문서의 seq 시점(TP2403b-04 — 가져오기 취소 미리 보기를 연 순번) — 그 순번 이하의 마지막 체크포인트 + 그 뒤 seq까지의 갱신. 아무것도 없으면 null
 */
export async function loadDocAt(db: Q, areaId: string, ver: number, seq: number): Promise<Y.Doc | null> {
  const CPT = schema.ydocCheckpoints, YUT = schema.ydocUpdates;
  const [cp] = await db.select({ seq: CPT.seq, state: CPT.state }).from(CPT)
    .where(and(eq(CPT.areaId, areaId), eq(CPT.ver, ver), lte(CPT.seq, seq))).orderBy(desc(CPT.seq), asc(CPT.kind)).limit(1);
  const ups = await db.select({ update: YUT.update }).from(YUT)
    .where(and(eq(YUT.areaId, areaId), eq(YUT.ver, ver), gt(YUT.seq, cp?.seq ?? 0), lte(YUT.seq, seq))).orderBy(asc(YUT.seq));
  const parts = [...(cp ? [new Uint8Array(cp.state)] : []), ...ups.map((u) => new Uint8Array(u.update))];
  if (parts.length === 0) return null;
  const doc = new Y.Doc();
  Y.applyUpdate(doc, parts.length === 1 ? parts[0]! : Y.mergeUpdates(parts));
  return doc;
}

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function attrOf(a: YMap): PlanAttr {
  return { id: str(a.get('id')), phys: str(a.get('phys')), name: str(a.get('name')), type: typeof a.get('type') === 'string' ? (a.get('type') as string) : null, len: num(a.get('len')), scale: num(a.get('scale')), pk: a.get('pk') === true, nn: a.get('nn') === true, desc: str(a.get('desc')) };
}

/** 문서 → 살아 있는 엔터티 · 지운 엔터티(지운 표식 del = { at, by, grp }) */
export function docEntities(doc: Y.Doc): { entities: PlanEntity[]; deleted: PlanDeletedEntity[] } {
  const entities: PlanEntity[] = liveItems(doc).entities.map((e) => ({
    id: e.id, phys: e.phys, name: e.name, desc: e.desc, ref: !!e.ref,
    attrs: e.attrs.map((a) => ({ id: a.id, phys: a.phys, name: a.name, type: a.type, len: a.len, scale: a.scale, pk: a.pk, nn: a.nn, desc: a.desc })),
  }));
  const deleted: PlanDeletedEntity[] = [];
  entitiesMap(doc).forEach((m) => {
    const del = m.get('del') as { at?: unknown } | null | undefined;
    if (!del || typeof del !== 'object') return;
    const attrs = m.get('attrs');
    const list: PlanAttr[] = [];
    if (attrs instanceof Y.Map) (attrs as Y.Map<YMap>).forEach((a) => { const d = a.get('del'); if (d === undefined || d === null || (typeof d === 'object' && (d as { grp?: unknown }).grp === (del as { grp?: unknown }).grp)) list.push(attrOf(a)); });
    deleted.push({ id: str(m.get('id')), phys: str(m.get('phys')), name: str(m.get('name')), desc: str(m.get('desc')), ref: !!m.get('ref'), attrs: list, delAt: str(del.at) });
  });
  deleted.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return { entities, deleted };
}

/**
 * 속성 타입 → 물리 타입(F-752). 표준 적용(std-align)은 속성 타입 칸에 논리 타입 축약(예 V · 길이 10)을 넣는다 — 계획 판정(관계 타입 계열 · 파일과 다른 점)은
 * 물리 타입(VARCHAR2 등)으로 비교하므로, 이 시스템 매핑으로 물리 타입 이름으로 바꾼다(길이 · 소수점은 그대로). 논리 타입이 아니거나 매핑이 없으면 그대로.
 */
export function physAttrConv(types: readonly LogicalType[], sys: { code: string; map: TypeMap }, dbms: string): (a: PlanAttr) => PlanAttr {
  const by = new Map(types.map((t) => [t.ab, t]));
  return (a) => {
    const lt = a.type ? by.get(a.type) : undefined;
    if (!lt) return a;
    const p = physType(lt, a.len, a.scale, dbms, { code: sys.code, rules: sys.map });
    return p.type ? { ...a, type: p.type.split('(')[0]!.trim() } : a;
  };
}
const physDoc = (d: { entities: PlanEntity[]; deleted: PlanDeletedEntity[] }, conv: (a: PlanAttr) => PlanAttr) => ({ entities: physEnts(d.entities, conv), deleted: physEnts(d.deleted, conv) });
const physEnts = <E extends PlanEntity>(es: E[], conv: (a: PlanAttr) => PlanAttr): E[] => es.map((e) => ({ ...e, attrs: e.attrs.map(conv) }));

/** 실행자(사용자 · 역할 · 담당 시스템) — catalog.service loadActor와 같은 모양 */
export async function loadActorRow(db: Q, id: string): Promise<(Actor & { sessRev: number }) | null> {
  const [r] = await db.select({
    u: U,
    roles: sql<Role[]>`coalesce((select array_agg(r.role) from ${UR} r where r.user_id = ${U.id}), '{}')`,
    systems: sql<string[]>`coalesce((select array_agg(y.system_code) from ${US} y where y.user_id = ${U.id}), '{}')`,
  }).from(U).where(eq(U.id, id));
  if (!r) return null;
  const u = r.u;
  return { id: u.id, name: u.name, roles: r.roles, systems: r.systems, status: u.status, kind: u.kind, until: u.until ?? undefined, viewScope: u.viewScope ?? undefined, pwTemp: u.pwTemp, sessRev: u.sessRev };
}

export const todayStr = (d = new Date()): string => d.toISOString().slice(0, 10);
export const rulesCtx = (areaSystem: Record<string, string> = {}): RulesCtx => ({ today: todayStr(), org: { finalDict: true, finalModel: {} }, users: [], systemOfArea: (a) => areaSystem[a] ?? null });

export interface PlanContext {
  areas: PlanArea[];
  dbms: Dbms;
  dbmsLabel: string;
  typeNames: string[];
  basis: ImportBasis;
  /** 대상 작업본(기존 영역) — 새 영역은 null */
  target: { ver: number; seq: number; state: 'edit' | 'review' | 'confirmed' } | null;
  /** 다른 영역 문서 재생 시간(ms) — 측정 보고 */
  replayMs: number;
}

/** 시스템 타입 매핑(저장된 규칙 + 기본) — catalog.service typeMapOf와 같은 계산 */
export async function systemTypeMap(db: Q, code: string, dbms: string): Promise<{ map: TypeMap; rev: number | null; types: LogicalType[] }> {
  const [m] = await db.select({ rules: TM.rules, rev: TM.rev }).from(TM).where(eq(TM.systemCode, code));
  const types = (await db.select().from(LT).orderBy(asc(LT.ab))).map((r) => ({
    ab: r.ab, name: r.name, arg: r.arg, kind: r.kind, scope: r.scope, status: r.status, ...(r.dbms ? { dbms: r.dbms } : {}),
    ...(r.phys ? { phys: r.phys as LogicalType['phys'] } : {}), description: r.description,
  })) as LogicalType[];
  const stored = (m?.rules ?? {}) as TypeMap;
  const map: TypeMap = {};
  const fit = types.filter((x) => typeFits(x, code, dbms));
  for (const t of fit) map[t.ab] = stored[t.ab] ?? defaultTypeRules(dbms, t);
  return { map, rev: m ? m.rev : null, types: fit };
}

/**
 * 계획 입력 — viewer = 계획을 계산하는 사람(올린 사람). 범위 밖 영역은 visible false(이름은 문구에 넣지 않는다).
 * targetAreaId = 기존 영역(새 영역은 null). 시스템이 없으면 null.
 */
export async function loadPlanContext(db: Q, o: { systemCode: string; targetAreaId: string | null; viewer: Actor | null; now?: () => number }): Promise<PlanContext | null> {
  const now = o.now ?? Date.now;
  const [s] = await db.select({ dbms: SYS.dbms, ver: SYS.dbmsVersion, tid: SYS.namingTemplateId, tver: SYS.namingTemplateVer }).from(SYS).where(eq(SYS.code, o.systemCode));
  if (!s) return null;
  const tm = await systemTypeMap(db, o.systemCode, s.dbms);
  const rows = await db.select({ id: AREA.id, name: AREA.name }).from(AREA).where(and(eq(AREA.systemCode, o.systemCode), isNull(AREA.deletedAt))).orderBy(asc(AREA.name), asc(AREA.id));
  const ctx = rulesCtx(Object.fromEntries(rows.map((r) => [r.id, o.systemCode])));
  const conv = physAttrConv(tm.types, { code: o.systemCode, map: tm.map }, s.dbms);
  const t0 = now();
  const areas: PlanArea[] = [];
  let target: PlanContext['target'] = null;
  for (const a of rows) {
    const [open] = await db.select({ ver: MV.ver, state: MV.state }).from(MV).where(and(eq(MV.areaId, a.id), ne(MV.state, 'confirmed'))).limit(1);
    const [conf] = await db.select({ ver: MV.ver }).from(MV).where(and(eq(MV.areaId, a.id), eq(MV.state, 'confirmed'))).orderBy(desc(MV.ver)).limit(1);
    const w = open ? await loadDoc(db, a.id, open.ver) : null;
    const c = conf ? await loadDoc(db, a.id, conf.ver) : null;
    areas.push({
      areaId: a.id, name: a.name, visible: !!o.viewer && canUser(ctx, o.viewer, 'model.view', { area: a.id }),
      working: open ? { ver: open.ver, ...(w ? physDoc(docEntities(w.doc), conv) : { entities: [], deleted: [] }) } : null,
      confirmed: conf ? { ver: conf.ver, entities: c ? physEnts(docEntities(c.doc).entities, conv) : [] } : null,
    });
    if (a.id === o.targetAreaId) {
      if (open) target = { ver: open.ver, seq: w?.seq ?? 0, state: open.state };
      else if (conf) target = { ver: conf.ver, seq: c?.seq ?? 0, state: 'confirmed' };
    }
  }
  return {
    areas, dbms: s.dbms, dbmsLabel: `${s.dbms} ${s.ver}`.trim(), typeNames: systemTypeNames(tm.map),
    basis: { namingTemplateId: s.tid, namingTemplateVer: s.tver, typeMapRev: tm.rev, editionVer: null, rulesVer: null, dictRev: null },
    target, replayMs: now() - t0,
  };
}
