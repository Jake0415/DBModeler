/** 이전 판 보기 · 차수 사이 비교(T-P3-602a) — 판마다 보관한 공통 항목(dict.edition_items). 공통 항목뿐이라 열람 범위를 가르지 않는다 */
import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { Actor, CommonCurrentItem, CommonKind } from '@neodb/domain';
import { commonCompare, type CommonCompareRow } from '@neodb/rules';
import { InjectDb, type Db } from '../common/db.provider.js';
import { fail } from '../common/errors.js';
import { freshMe } from '../dict-batch/dict-batch.sql.js';
import { badFormat, encodeCursor, parseCompare, parseEditionItems } from './common-editions-input.js';
import { rowsOf } from './common-editions.sql.js';

export interface EditionItemDto { id: string; kind: CommonKind; name: string; abbr: string; retired: boolean; values: Record<string, unknown> }
/** 비교 결과 보관 — 보관한 판은 바뀌지 않으므로 다음 쪽에서 다시 견주지 않는다 */
const CACHE_MAX = 4;

@Injectable()
export class CommonEditionItemsService {
  private readonly compared = new Map<string, Promise<CommonCompareRow[]>>();
  constructor(@InjectDb() private readonly db: Db) {}

  /** 보관이 끝난 판의 차수 — 없으면 404 */
  private async round(ver: string): Promise<number> {
    const [e] = rowsOf<{ round: number }>(await this.db.execute(sql`select round from dict.common_editions where ver = ${ver} and archived_n is not null`));
    if (!e) throw fail('NOT_FOUND');
    return Number(e.round);
  }

  async listItems(actor: Actor, rawVer: string, raw: Record<string, unknown>): Promise<{ items: EditionItemDto[]; nextCursor: string | null }> {
    const q = parseEditionItems(rawVer, raw);
    await freshMe(this.db, actor, ['dict.view']);
    const round = await this.round(q.ver);
    const like = `%${q.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const rows = rowsOf<EditionItemDto>(await this.db.execute(sql`select item_id as id, kind, name, abbr, retired, data as values from dict.edition_items
      where edition_ver = ${q.ver} and kind = ${q.kind}
        ${q.retired ? sql`` : sql`and not retired`}
        ${q.q ? sql`and (name ilike ${like} or abbr ilike ${like})` : sql``}
        ${q.enacted ? sql`and data ->> 'enactRound' like ${`${round}차%`}` : sql``}
        ${q.cursor ? sql`and (name, item_id) > (${q.cursor[0]!}, ${q.cursor[1]!})` : sql``}
      order by name, item_id limit ${q.limit + 1}`));
    const items = rows.slice(0, q.limit), last = items[items.length - 1];
    return { items, nextCursor: rows.length > q.limit && last ? encodeCursor([last.name, last.id]) : null };
  }

  async compare(actor: Actor, raw: Record<string, unknown>): Promise<{ counts: { add: number; change: number; retire: number }; items: CommonCompareRow[]; nextCursor: string | null }> {
    const q = parseCompare(raw);
    await freshMe(this.db, actor, ['dict.view']);
    const [from, to] = [await this.round(q.from), await this.round(q.to)];
    if (from >= to) throw badFormat('to', { reason: '앞선 차수에서 뒤 차수로 견줍니다' });
    const rows = (await this.diff(q.from, q.to)).filter((r) => !q.kind || r.kind === q.kind);
    const counts = { add: 0, change: 0, retire: 0 };
    for (const r of rows) counts[r.change]++;
    const list = q.change ? rows.filter((r) => r.change === q.change) : rows;
    const end = q.at + q.limit;
    return { counts, items: list.slice(q.at, end), nextCursor: end < list.length ? encodeCursor([String(end)]) : null };
  }

  private diff(from: string, to: string): Promise<CommonCompareRow[]> {
    const key = `${from}|${to}`;
    const hit = this.compared.get(key);
    if (hit) return hit;
    const run = (async () => commonCompare(await this.archived(from), await this.archived(to)))();
    this.compared.set(key, run);
    run.catch(() => this.compared.delete(key));
    if (this.compared.size > CACHE_MAX) this.compared.delete(this.compared.keys().next().value!);
    return run;
  }
  private async archived(ver: string): Promise<CommonCurrentItem[]> {
    return rowsOf<CommonCurrentItem>(await this.db.execute(sql`select item_id as id, 0 as ver, kind, name, abbr, retired, data as values from dict.edition_items where edition_ver = ${ver} order by kind, name, item_id`));
  }
}
