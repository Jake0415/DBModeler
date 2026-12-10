import { Injectable } from '@nestjs/common';
import { and, eq, inArray, isNull, sql, type SQL } from 'drizzle-orm';
import { schema, type DbTx } from '@neodb/db';
import { parseGlobalSearchQuery, type Actor, type GlobalSearchDocHit, type GlobalSearchModelHit, type GlobalSearchPage, type GlobalSearchResult } from '@neodb/domain';
import { canUser, docVisibility, globalSearchLike, searchVersionOf, type RulesCtx, type SearchVersion } from '@neodb/rules';
import { InjectDb, type Db } from '../common/db.provider.js';
import { LIST_ORDER, DOC_COLS, afterCursor, loadRulesCtx, visibilitySql } from '../approvals/approvals.sql.js';
import { deny } from '../model-imports/access.js';
import { REVIEW_STEPS } from '../model-versions/visible-doc.js';
import { badField, decodeDocCursor, decodeModelCursor, encodeDocCursor, encodeModelCursor, type DocCursor } from './search-cursor.js';

const D = schema.documents, MV = schema.modelVersions, AREA = schema.areas, SYS = schema.systems;

/**
 * 전체 검색(T-P3-014a — 계약 조각 search.openapi.json · 설계 §13.2). 결재 문서 = 이 사람이 볼 수 있는 문서만(docVisibility → WHERE),
 * 모델 = 볼 수 있는 영역마다 버전 하나(searchVersionOf)의 판정 투영(entity_idx · attr_idx).
 * 열람 필터는 모두 쪽 제한 · nextCursor 계산 전에(SQL 조건으로) 건다 — 숨은 결과는 개수 · 커서 어디에도 나타나지 않는다.
 */
@Injectable()
export class SearchService {
  constructor(@InjectDb() private readonly db: Db) {}

  async global(actor: Actor, raw: Record<string, unknown>): Promise<GlobalSearchResult> {
    const p = parseGlobalSearchQuery(raw);
    if (!p.ok) throw badField(p.field, p.code);
    const { q, groups, limit, cursor } = p.query;
    if (q.includes('\0')) throw badField('q'); // PostgreSQL 글에 넣을 수 없는 글자
    const like = globalSearchLike(q)!;
    const docAt = cursor !== null && groups[0] === 'doc' ? decodeDocCursor(cursor) : null;
    const modelAt = cursor !== null && groups[0] === 'model' ? decodeModelCursor(cursor) : 0;
    return this.db.transaction(async (tx) => {
      const { ctx, users } = await loadRulesCtx(tx);
      const me = users.get(actor.id);
      if (!me || !canUser(ctx, me, 'model.view')) throw deny('FORBIDDEN', '검색', 'model.view');
      return {
        docs: groups.includes('doc') ? await this.docs(tx, ctx, me, like, limit.doc, docAt) : null,
        models: groups.includes('model') ? await this.models(tx, ctx, me, like, limit.model, modelAt) : null,
      };
    }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
  }

  /** 결재 문서 — 최근 순(created_at · id 내림차순) */
  private async docs(tx: DbTx, ctx: RulesCtx, me: Actor, like: string, limit: number, at: DocCursor | null): Promise<GlobalSearchPage<GlobalSearchDocHit>> {
    const rows = await tx.select({ id: D.id, title: D.title, type: D.type, step: D.step, createdUs: DOC_COLS.createdUs }).from(D)
      .where(and(visibilitySql(docVisibility(ctx, me)), sql`(${D.id} ilike ${like} or ${D.title} ilike ${like})`, at ? afterCursor(at) : undefined))
      .orderBy(...LIST_ORDER).limit(limit + 1);
    const page = rows.slice(0, limit);
    const last = page[page.length - 1];
    return { items: page.map(({ id, title, type, step }) => ({ id, title, type, step })), nextCursor: rows.length > limit && last ? encodeDocCursor({ at: last.createdUs, id: last.id }) : null };
  }

  /** 볼 수 있는 영역 → 찾을 버전 하나(rules searchVersionOf). 결재 중 버전은 그 문서를 볼 수 있을 때만 */
  private async versions(tx: DbTx, ctx: RulesCtx, me: Actor): Promise<Array<{ areaId: string; ver: number }>> {
    const areas = (await tx.select({ id: AREA.id }).from(AREA).innerJoin(SYS, eq(SYS.code, AREA.systemCode)).where(and(isNull(AREA.deletedAt), isNull(SYS.deletedAt))))
      .map((a) => a.id).filter((id) => canUser(ctx, me, 'model.view', { area: id }));
    if (!areas.length) return [];
    const rows = await tx.select({ areaId: MV.areaId, ver: MV.ver, state: MV.state }).from(MV).where(inArray(MV.areaId, areas));
    const seenDocs = rows.some((r) => r.state === 'review')
      ? await tx.selectDistinct({ area: D.area, ver: D.modelVer }).from(D).where(and(eq(D.type, 'model'), inArray(D.step, [...REVIEW_STEPS]), visibilitySql(docVisibility(ctx, me))))
      : [];
    const seen = new Set(seenDocs.map((d) => `${d.area}|${d.ver}`));
    const byArea = new Map<string, SearchVersion[]>();
    for (const r of rows) byArea.set(r.areaId, [...(byArea.get(r.areaId) ?? []), { ver: r.ver, state: r.state, seen: seen.has(`${r.areaId}|${r.ver}`) }]);
    const out: Array<{ areaId: string; ver: number }> = [];
    for (const [areaId, vs] of byArea) {
      const ver = searchVersionOf(vs);
      if (ver !== null) out.push({ areaId, ver });
    }
    return out;
  }

  /** 모델 — 영역 이름 · 영역 id · 엔터티 이름 · 엔터티 id · 엔터티 줄 먼저 · 속성 이름 · 속성 id(글자 코드 순 — DB 정렬 규칙과 상관없이 같은 순서) */
  private async models(tx: DbTx, ctx: RulesCtx, me: Actor, like: string, limit: number, offset: number): Promise<GlobalSearchPage<GlobalSearchModelHit>> {
    const vs = await this.versions(tx, ctx, me);
    if (!vs.length) return { items: [], nextCursor: null };
    const arr = (xs: readonly unknown[], type: SQL) => sql`array[${sql.join(xs.map((x) => sql`${x}`), sql`, `)}]::${type}[]`;
    const c = sql`collate "C"`;
    const { rows } = await tx.execute<GlobalSearchModelHit & Record<string, unknown>>(sql`
      with v as (select t.area_id, t.ver, a.name as area_name, a.system_code
        from unnest(${arr(vs.map((x) => x.areaId), sql`uuid`)}, ${arr(vs.map((x) => x.ver), sql`int`)}) as t(area_id, ver) join catalog.areas a on a.id = t.area_id)
      select x."areaId", x."areaName", x."systemCode", x.ver, x."entityId", x."entityName", x."entityPhys", x."attrId", x."attrName", x."attrPhys" from (
        select v.area_id as "areaId", v.area_name as "areaName", v.system_code as "systemCode", v.ver, e.item_id as "entityId", e.name as "entityName", e.phys as "entityPhys",
          null::text as "attrId", null::text as "attrName", null::text as "attrPhys", 0 as k
        from v join model.entity_idx e on e.area_id = v.area_id and e.ver = v.ver where e.name ilike ${like} or e.phys ilike ${like}
        union all
        select v.area_id, v.area_name, v.system_code, v.ver, e.item_id, e.name, e.phys, t.item_id, t.name, t.phys, 1
        from v join model.attr_idx t on t.area_id = v.area_id and t.ver = v.ver join model.entity_idx e on e.area_id = t.area_id and e.ver = t.ver and e.item_id = t.ent_id
        where t.name ilike ${like} or t.phys ilike ${like}
      ) x
      order by x."areaName" ${c}, x."areaId", x."entityName" ${c}, x."entityId" ${c}, x.k, x."attrName" ${c}, x."attrId" ${c}
      limit ${limit + 1} offset ${offset}`);
    return { items: rows.slice(0, limit).map((r) => ({ ...r, ver: Number(r.ver) })), nextCursor: rows.length > limit ? encodeModelCursor(offset + limit) : null };
  }
}
