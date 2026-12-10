import type { LogicalType, TypeMap } from '@neodb/domain';
import { draftDiff, planModelDef, type ModelDefPlanInput, type ModelDefPlanResult, type PlanArea, type PlanAttr, type PlanEntity } from './model-def-plan.js';
import { physType } from './type-map.js';

/**
 * 가져오기 계획 문맥의 순수 부분(T-P3-011 · F-758) — apps/api model-imports/plan-context.ts · apps/worker intake/plan-context.ts에 같은 내용으로 있던 것.
 * DB 읽기(문서 재생 · 영역 목록)는 yjs가 필요해 앱에 남는다. 옮기는 일은 014.
 */

/**
 * 속성 타입 → 물리 타입(F-752) — 관계 타입 계열 판정은 물리 타입으로만 알 수 있으므로 논리 타입 축약(예 V)을 이 시스템 매핑의 물리 타입 이름으로 바꾼다
 * (길이 · 소수점은 그대로). 논리 타입이 아니거나 매핑이 없으면 그대로. 관계 판정에만 쓴다(TPG6F21-01 · 02).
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

const physEnts = <E extends PlanEntity>(es: readonly E[], conv: (a: PlanAttr) => PlanAttr): E[] => es.map((e) => ({ ...e, attrs: e.attrs.map(conv) }));

/** 영역의 작업본 · 지운 항목 · 확정본 속성 타입을 물리 타입으로(관계 판정용 사본) */
export const physArea = (a: PlanArea, conv: (x: PlanAttr) => PlanAttr): PlanArea => ({
  ...a,
  working: a.working && { ...a.working, entities: physEnts(a.working.entities, conv), deleted: physEnts(a.working.deleted, conv) },
  confirmed: a.confirmed && { ...a.confirmed, entities: physEnts(a.confirmed.entities, conv) },
});

/**
 * 계획(planModelDef) — 관계 타입 판정은 물리 타입 사본(relAreas)으로, 파일과 다른 점(fileDiff)은 원본 속성(areas)으로 다시 계산한다(TPG6F21-02 · 목업 import-excel 296).
 */
export function planModelDefCtx(input: Omit<ModelDefPlanInput, 'areas'>, ctx: { areas: PlanArea[]; relAreas: PlanArea[] }): ModelDefPlanResult {
  const res = planModelDef({ ...input, areas: ctx.relAreas });
  const orig = new Map<string, PlanEntity>();
  for (const a of ctx.areas) {
    for (const e of a.working?.entities ?? []) orig.set(`${a.areaId}/working/${e.id}`, e);
    for (const e of a.confirmed?.entities ?? []) orig.set(`${a.areaId}/confirmed/${e.id}`, e);
  }
  const T = new Map(input.draft.tables.map((t) => [t.phys, t]));
  const tables = res.plan.tables.map((t) => {
    const dt = T.get(t.phys);
    if (!dt || !t.matches.length) return t;
    return { ...t, matches: t.matches.map((m) => { const e = orig.get(`${m.areaId}/${m.source}/${m.entityId}`); return e && m.fileDiff ? { ...m, fileDiff: draftDiff(dt, e) } : m; }) };
  });
  return { ...res, plan: { ...res.plan, tables } };
}
