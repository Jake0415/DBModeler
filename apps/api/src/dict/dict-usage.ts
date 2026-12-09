import { sql } from 'drizzle-orm';
import type { DbTx } from '@neodb/db';
import { judgeIdKey, judgeNameKey, type Actor, type DictKind } from '@neodb/domain';
import { visibleSystems, type RulesCtx } from '@neodb/rules';
import type { Db } from '../common/db.provider.js';

/**
 * 사전 항목 사용처(T-P2-G6F11 — 목업 app.js usageOf · dictionary.html usageHtml ‘위치 › 엔터티 · 컬럼’).
 * 원천 = 판정 투영(설계 §13.3 — model.judge_refs 역참조 색인 → attr_idx · entity_idx). 투영은 조회용이라 삭제 제한 같은 판정은 원본에서 다시 한다.
 * - 키: 항목 id(judgeIdKey) + 용어 · 엔터티 용어는 이름 키도(같은 이름을 쓰는 속성 — 목업 byName). 색인 judge_refs_ref_idx(ref_kind, ref_key)를 탄다.
 * - 영역마다 **가장 새 버전**의 투영만(작업본이 있으면 작업본) · 지운 영역 제외.
 * - 열람: 조회 범위(model.view) 밖 시스템의 행은 뺀다 — 건수에도 세지 않아 존재가 드러나지 않는다(§13.2 · R-11).
 */
export interface DictUsage {
  /** attr = 모델 속성(컬럼) · entity = 엔터티(테이블) */
  kind: 'attr' | 'entity';
  systemCode: string;
  areaId: string;
  areaName: string;
  ver: number;
  entityId: string;
  entityName: string;
  /** 속성 id(엔터티 행은 엔터티 id) */
  itemId: string;
  name: string;
  phys: string;
}
export interface DictUsageList { items: DictUsage[]; total: number }

/** 사전 종류 → 역참조 색인 종류(model.judge_refs.ref_kind) */
const REF_KIND: Record<DictKind, string> = { word: 'word', term: 'term', domain: 'domain', 'entity-term': 'entity_term', code: 'code' };
/** 이름으로도 거는 종류 — 용어 이름 = 속성 이름, 엔터티 용어 이름 = 엔터티 이름 */
const BY_NAME: ReadonlySet<DictKind> = new Set<DictKind>(['term', 'entity-term']);

/** 상세에 싣는 사용처 최대 건수(total은 볼 수 있는 전체 수) */
export const USAGE_MAX = 50;

type Row = { kind: 'attr' | 'entity'; system_code: string; area_id: string; area_name: string; ver: number; ent_id: string; ent_name: string | null; item_id: string; name: string; phys: string };

export function usageKeys(kind: DictKind, item: { id: string | null; name: string }): string[] {
  return [...(item.id ? [judgeIdKey(item.id)] : []), ...(BY_NAME.has(kind) && item.name ? [judgeNameKey(item.name)] : [])];
}

/**
 * 사용처 목록 — 볼 수 있는 시스템의 행만(위치 순: 시스템 · 영역 · 엔터티 · 이름). limit을 넘는 행은 total에만 센다.
 */
export async function loadUsages(q: Db | DbTx, ctx: RulesCtx, actor: Actor, kind: DictKind, item: { id: string | null; name: string }, limit = USAGE_MAX): Promise<DictUsageList> {
  const keys = usageKeys(kind, item);
  if (!keys.length) return { items: [], total: 0 };
  const r = await q.execute(sql`
    with latest as (
      select h.area_id, max(h.ver) as ver from model.judge_heads h group by h.area_id
    ), hit as (
      select distinct r.area_id, r.ver, r.item_id
      from model.judge_refs r join latest l on l.area_id = r.area_id and l.ver = r.ver
      where r.ref_kind = ${REF_KIND[kind]} and r.ref_key = any(${sql.param(keys)}::text[])
    )
    select x.kind, ar.system_code, x.area_id, ar.name as area_name, x.ver, x.ent_id, x.ent_name, x.item_id, x.name, x.phys
    from (
      select 'attr' as kind, a.area_id, a.ver, a.ent_id, e.name as ent_name, a.item_id, a.name, a.phys
      from hit h join model.attr_idx a on a.area_id = h.area_id and a.ver = h.ver and a.item_id = h.item_id
        left join model.entity_idx e on e.area_id = a.area_id and e.ver = a.ver and e.item_id = a.ent_id
      union all
      select 'entity', e.area_id, e.ver, e.item_id, e.name, e.item_id, e.name, e.phys
      from hit h join model.entity_idx e on e.area_id = h.area_id and e.ver = h.ver and e.item_id = h.item_id
    ) x join catalog.areas ar on ar.id = x.area_id and ar.deleted_at is null
    order by ar.system_code, ar.name, x.area_id, x.ent_name, x.name, x.item_id`);
  const rows = (r as unknown as { rows: Row[] }).rows;
  const vis = new Set(visibleSystems(ctx, actor, 'model.view', [...new Set(rows.map((x) => x.system_code))]));
  const seen = rows.filter((x) => vis.has(x.system_code));
  return {
    total: seen.length,
    items: seen.slice(0, limit).map((x) => ({
      kind: x.kind, systemCode: x.system_code, areaId: x.area_id, areaName: x.area_name, ver: Number(x.ver), entityId: x.ent_id, entityName: x.ent_name ?? '',
      itemId: x.item_id, name: x.name, phys: x.phys,
    })),
  };
}

/** 사용처 수만(영향 탭 · 삭제 경고) — 여러 항목을 한 번에. 볼 수 있는 시스템의 행만 센다 */
export async function countUsages(q: Db | DbTx, ctx: RulesCtx, actor: Actor, items: ReadonlyArray<{ kind: DictKind; id: string | null; name: string }>): Promise<number[]> {
  const out: number[] = [];
  for (const it of items) out.push((await loadUsages(q, ctx, actor, it.kind, it, 0)).total);
  return out;
}
