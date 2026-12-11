/**
 * 저장된 코드값 행의 열람(R-28 · T-P3-902 수정 2) — 판정한 뒤 보는 사람이 볼 수 없게 된 전용 코드의 행은 **없는 코드와 같은 모양**(err · 같은 문구)이고,
 * 사전 값으로 만든 ‘빠짐’ 행은 없는 행이다. 목록 · 거르기 · 전체 수 · 집계 · 고치기 · 오류 가이드 · 보정본이 모두 여기를 거친다. 파일에 적힌 값은 올린 사람 것이라 그대로 둔다.
 * 저장된 행은 고치지 않는다 — 다시 볼 수 있게 되면 저장된 판정이 그대로 보인다.
 */
import { sql, type SQL } from 'drizzle-orm';
import type { DbTx, schema } from '@neodb/db';
import type { Actor } from '@neodb/domain';
import type { DictBatchKindR, RulesCtx } from '@neodb/rules';
import type { Db } from '../common/db.provider.js';
import { hiddenCodeSystems } from '../dict/code-groups.js';

type Q = Db | DbTx;
type Row = typeof schema.dictBatchRows.$inferSelect;
const rowsOf = <T>(r: unknown) => (r as { rows: T[] }).rows;
const tarr = (xs: readonly string[]) => sql`${sql.param([...xs])}::text[]`;

/** 사전에 없는 코드 행의 문구 — rules judgeCode와 같은 글(시험이 견준다) */
const NO_CODE_WHY = '사전에 없는 코드입니다 — 새 코드는 [표준 신청]에서 먼저 신청하세요';

/** 가릴 행 — grps = 행에 저장된 코드 이름 그대로, ids = ‘빠짐’ 행의 코드 항목 ID */
export interface HiddenRows { grps: string[]; ids: string[] }

/** 이 사람에게 가릴 행이 이 묶음에 없으면 null */
export async function hiddenRows(q: Q, rctx: RulesCtx, me: Actor, b: { id: string; kind: DictBatchKindR }): Promise<HiddenRows | null> {
  const hide = b.kind === 'code' ? await hiddenCodeSystems(q, rctx, me) : [];
  if (!hide.length) return null;
  const rows = rowsOf<{ grp: string | null; id: string | null }>(await q.execute(sql`select distinct grp, item_id as id from intake.dict_batch_rows where batch_id = ${b.id}`));
  const nameOf = (r: { grp: string | null }) => (r.grp ?? '').trim();
  const codes = rowsOf<{ id: string; name: string; hid: boolean; active: boolean }>(await q.execute(sql`
    select c.id, c.name, (c.scope = 'system' and c.target_system = any(${tarr(hide)})) as hid, c.status = 'active' as active from dict.codes c
    where c.id = any(${tarr([...new Set(rows.flatMap((r) => (r.id ? [r.id] : [])))])}) or c.name = any(${tarr([...new Set(rows.map(nameOf))])})`));
  const ids = new Set(codes.filter((c) => c.hid).map((c) => c.id)), names = new Set(codes.filter((c) => c.hid).map((c) => c.name));
  const open = new Set(codes.filter((c) => !c.hid && c.active).map((c) => c.name));
  const grps = rows.filter((r) => !open.has(nameOf(r)) && (names.has(nameOf(r)) || (r.id && ids.has(r.id)))).flatMap((r) => (r.grp !== null ? [r.grp] : []));
  return ids.size || grps.length ? { grps: [...new Set(grps)], ids: [...ids] } : null;
}

const isGone = (h: HiddenRows | null, r: Pick<Row, 'st' | 'itemId' | 'grp'>): boolean => !!h && r.st === 'missing' && (h.grps.includes(r.grp ?? '') || h.ids.includes(r.itemId ?? ''));

/** 보여 줄 행 — 저장된 행을 이 사람이 보는 모양으로 */
export function shownRows<T extends Row>(h: HiddenRows | null, rows: readonly T[]): T[] {
  if (!h) return [...rows];
  const grps = new Set(h.grps);
  return rows.filter((r) => !isGone(h, r)).map((r) => (r.grp !== null && grps.has(r.grp)
    ? { ...r, itemId: null, itemVer: null, st: 'err', rule: 'X-CHECK', bad: 'grp', why: NO_CODE_WHY, probs: null, old: null, three: null, cands: null, doc: null, warn: null, word: null } : r));
}

/** 보이는 분류(표 dict_batch_rows의 SQL — shownRows와 같은 판정) */
export const shownSt = (h: HiddenRows | null): SQL<Row['st']> => (h ? sql<Row['st']>`case when grp = any(${tarr(h.grps)}) then 'err' else st end` : sql<Row['st']>`st`);
/** 보이는 행만 */
export const shownOnly = (h: HiddenRows | null): SQL | undefined =>
  (h ? sql`not (st = 'missing' and (coalesce(grp = any(${tarr(h.grps)}), false) or coalesce(item_id = any(${tarr(h.ids)}), false)))` : undefined);
