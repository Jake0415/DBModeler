/**
 * 엑셀 일괄 왕복 확인(T-P3-902 · 목업 excel-import 5단계 ?verify) — 신청해 반영된 제출 행이 낸 칸만 지금 사전과 견준다.
 * 무엇을 견줄지는 rules dictVerifySent, 어떻게 견줄지는 rules dictBatchVerify. 여기는 DB에서 행 · 지금 사전 값을 읽는 일만.
 */
import { sql } from 'drizzle-orm';
import type { DbTx } from '@neodb/db';
import type { CheckType, DictBatchVerify } from '@neodb/domain';
import { dictBatchVerify, dictVerifySent, type DictVerifyRow, type DictVerifySent } from '@neodb/rules';
import { loadLives } from '../dict/dict-life.js';
import { loadCurrent } from './dict-batch-ctx.js';
import { allRows, rowValues, type BatchRow } from './dict-batch.sql.js';

const rowsOf = <T>(r: unknown) => (r as { rows: T[] }).rows;
const tarr = (xs: readonly string[]) => sql`${sql.param([...xs])}::text[]`;
type Current = DictVerifyRow['current'];

/** 반영된 행이 하나도 없으면 null */
export async function verifyBatch(tx: DbTx, b: BatchRow, docId: string): Promise<DictBatchVerify | null> {
  // 신규 항목은 doc_items에 item_id가 없고 반영이 after.id에 사전 id를 남긴다(apply.service markApplied)
  const items = rowsOf<{ key: string; id: string | null }>(await tx.execute(sql`select key, coalesce(item_id, after->>'id') as id from appr.doc_items where doc_id = ${docId} and status = 'applied'`));
  const idOf = new Map(items.map((x) => [x.key, x.id]));
  const rows = (await allRows(tx, b.id)).map((r) => ({
    n: r.n, r: r.r, st: r.st, itemId: r.itemId, itemVer: r.itemVer, curVer: null, values: rowValues(r), choice: r.choice, pick: r.pick, unuseWhy: r.unuseWhy, old: (r.old as Record<string, string> | null) ?? null,
  }));
  const sent = dictVerifySent(b.kind, rows, new Set(idOf.keys())).map((x): DictVerifySent => ({ ...x, itemId: idOf.get(x.key) ?? x.itemId }));
  if (!sent.length) return null;
  const now = b.kind === 'code' ? await codeValuesNow(tx, sent) : await itemsNow(tx, b.kind, sent);
  return dictBatchVerify(b.kind, sent.map(({ key: _key, ...x }) => ({ ...x, current: now(x) })));
}

type Row = Pick<DictVerifySent, 'itemId' | 'values'>;

/** 단어 · 도메인 · 용어 — 삭제 보관은 사전에 없는 것과 같다 */
async function itemsNow(tx: DbTx, kind: 'word' | 'domain' | 'term', sent: readonly Row[]): Promise<(x: Row) => Current> {
  const ids = [...new Set(sent.flatMap((x) => (x.itemId ? [x.itemId] : [])))];
  const types = kind === 'domain' ? rowsOf<CheckType>(await tx.execute(sql`select ab, name as n, arg, status = '사용' as active, scope from types.logical_types order by ab`)) : [];
  const cur = new Map((await loadCurrent(tx, kind, ids, [], types)).map((c) => [c.id, c]));
  const lives = await loadLives(tx, ids.map((id) => ({ kind, id })));
  return ({ itemId }) => {
    const c = itemId ? cur.get(itemId) : undefined;
    return c && lives.get(`${kind}:${c.id}`) !== 'archived' ? { itemId: c.id, retired: c.status === 'retired', values: c.values } : null;
  };
}

/** 코드값 — 그 값 한 줄. 코드나 값이 없거나 사용 중지면 없는 것 */
async function codeValuesNow(tx: DbTx, sent: readonly Row[]): Promise<(x: Row) => Current> {
  const ids = [...new Set(sent.flatMap((x) => (x.itemId ? [x.itemId] : [])))];
  const got = rowsOf<{ code_id: string; name: string; value: string; meaning: string; sort: number }>(await tx.execute(sql`
    select v.code_id, c.name, v.value, v.meaning, v.sort from dict.code_values v join dict.codes c on c.id = v.code_id
    where v.status = 'active' and c.status = 'active' and v.code_id = any(${tarr(ids)})`));
  const cur = new Map(got.map((g) => [`${g.code_id}\u0000${g.value}`, g]));
  return ({ itemId, values }) => {
    const g = cur.get(`${itemId}\u0000${(values.v ?? '').trim()}`);
    return g ? { itemId: g.code_id, retired: false, values: { grp: g.name, v: g.value, nm: g.meaning, ord: String(g.sort) } } : null;
  };
}
