/**
 * 엑셀 일괄 왕복 확인(T-P3-902 · 목업 excel-import 5단계 ?verify) — 신청해 반영된 제출 행이 낸 칸만 지금 사전과 견준다.
 * 무엇을 견줄지는 rules dictVerifySent, 어떻게 견줄지는 rules dictBatchVerify. 여기는 DB에서 행 · 지금 사전 값을 읽는 일만.
 */
import { sql } from 'drizzle-orm';
import type { DbTx } from '@neodb/db';
import type { DictBatchVerify } from '@neodb/domain';
import { dictBatchVerify, dictDataTypeOfAb, dictVerifySent, parseDomName, type DictRowValuesR, type DictVerifyRow, type DictVerifySent } from '@neodb/rules';
import type { Db } from '../common/db.provider.js';
import { loadLives } from '../dict/dict-life.js';
import { loadCurrent } from './dict-batch-ctx.js';
import { hiddenCodeIds, isHiddenRow, type HiddenRows } from './dict-batch-visible.js';
import { allRows, rowValues, type BatchRow } from './dict-batch.sql.js';

type Q = Db | DbTx;
const rowsOf = <T>(r: unknown) => (r as { rows: T[] }).rows;
const tarr = (xs: readonly string[]) => sql`${sql.param([...xs])}::text[]`;
type Current = DictVerifyRow['current'];

/**
 * result = 견준 결과(견줄 행이 하나도 없으면 null), hidden = 볼 수 없어 뺀 행 수.
 * hide = 이 사람에게 숨길 코드의 시스템(R-28) — 그 시스템 전용이 된 코드에 반영된 행은 값도 수도 내지 않는다. h = 저장된 행의 가림(규칙 A) — 그 행도 같다.
 */
export async function verifyBatch(q: Q, b: BatchRow, docId: string, hide: readonly string[], h: HiddenRows | null): Promise<{ result: DictBatchVerify | null; hidden: number }> {
  // 신규 항목은 doc_items에 item_id가 없고 반영이 after.id에 사전 id를 남긴다(apply.service markApplied)
  const items = rowsOf<{ key: string; id: string | null }>(await q.execute(sql`select key, coalesce(item_id, after->>'id') as id from appr.doc_items where doc_id = ${docId} and status = 'applied'`));
  const idOf = new Map(items.map((x) => [x.key, x.id]));
  const saved = await allRows(q, b.id);
  const gone = new Set(saved.filter((r) => isHiddenRow(h, r)).map((r) => r.n));
  const rows = saved.map((r) => ({
    n: r.n, r: r.r, st: r.st, itemId: r.itemId, itemVer: r.itemVer, curVer: null, values: rowValues(r), choice: r.choice, pick: r.pick, unuseWhy: r.unuseWhy, old: (r.old as Record<string, string> | null) ?? null,
  }));
  const all = dictVerifySent(b.kind, rows, new Set(idOf.keys())).map((x): DictVerifySent => ({ ...x, itemId: idOf.get(x.key) ?? x.itemId }));
  const off = await hiddenCodeIds(q, hide, idsOf(all));
  const sent = all.filter((x) => !gone.has(x.n) && (!x.itemId || !off.has(x.itemId)));
  const hidden = all.length - sent.length;
  if (!sent.length) return { result: null, hidden };
  const now = b.kind === 'code' ? await codeValuesNow(q, sent) : b.kind === 'domain' ? await domainsNow(q, sent) : await itemsNow(q, b.kind, sent);
  return { result: dictBatchVerify(b.kind, sent.map(({ key: _key, ...x }) => ({ ...x, current: now(x) }))), hidden };
}

type Row = Pick<DictVerifySent, 'itemId' | 'values'>;
const idsOf = (xs: ReadonlyArray<Pick<Row, 'itemId'>>): string[] => [...new Set(xs.flatMap((x) => (x.itemId ? [x.itemId] : [])))];

/** 단어 · 용어 — 삭제 보관은 사전에 없는 것과 같다 */
async function itemsNow(q: Q, kind: 'word' | 'term', sent: readonly Row[]): Promise<(x: Row) => Current> {
  const ids = idsOf(sent);
  const cur = new Map((await loadCurrent(q, kind, ids, [], [])).map((c) => [c.id, c]));
  const lives = await loadLives(q, ids.map((id) => ({ kind, id })));
  return ({ itemId }) => {
    const c = itemId ? cur.get(itemId) : undefined;
    return c && lives.get(`${kind}:${c.id}`) !== 'archived' ? { itemId: c.id, retired: c.status === 'retired', values: c.values } : null;
  };
}

/** 도메인 — 이름을 풀지 않고 저장된 타입 · 길이 · 소수 길이 · 그룹(분류)으로(수정 1 · 03). 이름은 그대로여도 이 칸들은 따로 바뀔 수 있다 */
async function domainsNow(q: Q, sent: readonly Row[]): Promise<(x: Row) => Current> {
  const ids = idsOf(sent);
  const cur = new Map(rowsOf<{ id: string; name: string; status: string; description: string; data_type: string; length: number | null; scale: number | null; grp: string | null; cls: string | null }>(await q.execute(sql`
    select d.id, d.name, d.status, d.description, d.data_type, d.length, d.scale, g.name as grp, c.name as cls
    from dict.domains d left join dict.domain_classes c on c.id = d.class_id left join dict.domain_groups g on g.id = coalesce(d.group_id, c.group_id) where d.id = any(${tarr(ids)})`)).map((d) => [d.id, d]));
  const abs = rowsOf<{ ab: string }>(await q.execute(sql`select ab from types.logical_types`));
  const lives = await loadLives(q, ids.map((id) => ({ kind: 'domain' as const, id })));
  return ({ itemId, values: v }) => {
    const d = itemId ? cur.get(itemId) : undefined;
    if (!d || lives.get(`domain:${d.id}`) === 'archived') return null;
    // 파일의 ‘도메인그룹’ 칸은 분류(도메인명 앞부분) 또는 그룹 이름 — 둘 중 하나와 같으면 같다. 이어 준 것이 없으면 이름에만 있다
    const dg = (v.dg ?? '').trim(), stored = [d.grp, d.cls].filter((x): x is string => !!x);
    // 같은 타입의 축약명(N) · 표준 이름(NUMERIC)은 같다
    const ty = (v.type ?? '').trim(), std = (x: string) => dictDataTypeOfAb(x) ?? x.toUpperCase();
    const values: DictRowValuesR = {
      name: d.name, desc: d.description, len: String(d.length ?? ''), scale: String(d.scale ?? ''),
      type: ty && std(ty) === std(d.data_type.trim()) ? ty : d.data_type,
      dg: stored.includes(dg) ? dg : stored[0] ?? parseDomName(d.name, abs)?.cls ?? '',
    };
    return { itemId: d.id, retired: d.status === 'retired', values };
  };
}

/** 코드값 — 그 값 한 줄. 코드나 값이 없거나 사용 중지면 없는 것 */
async function codeValuesNow(q: Q, sent: readonly Row[]): Promise<(x: Row) => Current> {
  const got = rowsOf<{ code_id: string; name: string; value: string; meaning: string; sort: number }>(await q.execute(sql`
    select v.code_id, c.name, v.value, v.meaning, v.sort from dict.code_values v join dict.codes c on c.id = v.code_id
    where v.status = 'active' and c.status = 'active' and v.code_id = any(${tarr(idsOf(sent))})`));
  const cur = new Map(got.map((g) => [`${g.code_id}\u0000${g.value}`, g]));
  return ({ itemId, values }) => {
    const g = cur.get(`${itemId}\u0000${(values.v ?? '').trim()}`);
    return g ? { itemId: g.code_id, retired: false, values: { grp: g.name, v: g.value, nm: g.meaning, ord: String(g.sort) } } : null;
  };
}
