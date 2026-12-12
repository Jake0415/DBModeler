/**
 * 저장된 코드값 행의 열람(R-28 · T-P3-902 수정 2 · 3) — 판정한 뒤 보는 사람이 볼 수 없게 된 전용 코드의 행은 **없는 코드와 같은 모양**(err · 같은 문구)이고,
 * 사전 값으로 만든 ‘빠짐’ 행은 없는 행이다. 목록 · 거르기 · 전체 수 · 집계 · 고치기 · 계획 · 오류 가이드 · 보정본 · 왕복 확인이 모두 여기를 거친다. 파일에 적힌 값은 올린 사람 것이라 그대로 둔다.
 * 저장된 행은 고치지 않는다 — 다시 볼 수 있게 되면 저장된 판정이 그대로 보인다.
 *
 * **규칙 A(가리는 조건 — 여기 하나)**: 저장된 item_id가 있으면 그 코드만 본다 — 못 보는 코드면 이름이 무엇이든 가리고(같은 이름의 공개 코드가 있어도), 볼 수 있는 코드면
 * 이름이 못 보는 코드에만 맞아도 가리지 않는다(TP3055 재리뷰 3 신규 02 — 그 판정은 공개 코드로 했다. 이름으로 다시 찾으면 같은 이름의 전용 코드가 있느냐 없느냐로
 * 보이는 행 · 신청 응답이 갈려 숨긴 코드의 존재가 드러난다). 저장된 item_id가 없는 행(판정에 쓴 코드가 없던 행)만 코드 이름이 못 보는 코드에만 맞을 때 가린다.
 * TS는 isHiddenRow, SQL은 hiddenSql — 같은 HiddenRows로 같은 조건. 저장된 item_id = 그 판정에 쓴 코드(worker 검증 · 고치기가 그렇게 저장한다)라 이 조건으로 충분하다.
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

/** 사전에 없는 코드 행의 판정 — rules judgeCode와 같은 글(시험이 견준다) */
export const NO_CODE = { rule: 'X-CHECK', bad: 'grp', why: '사전에 없는 코드입니다 — 새 코드는 [표준 신청]에서 먼저 신청하세요' } as const;

/** 가릴 행 — ids = 못 보는 코드의 ID, grps = 저장된 항목이 없는 행의 코드 이름 중 못 보는 코드에만 맞는 것(행에 저장된 글 그대로) */
export interface HiddenRows { grps: string[]; ids: string[] }

/** 넘긴 코드 ID 중 숨길 시스템(hide)의 전용 코드 */
export async function hiddenCodeIds(q: Q, hide: readonly string[], ids: ReadonlyArray<string | null>): Promise<Set<string>> {
  const want = [...new Set(ids.filter((x): x is string => !!x))];
  if (!hide.length || !want.length) return new Set();
  return new Set(rowsOf<{ id: string }>(await q.execute(sql`select id from dict.codes where scope = 'system' and target_system = any(${tarr(hide)}) and id = any(${tarr(want)})`)).map((x) => x.id));
}

/** 이 사람에게 가릴 행이 이 묶음에 없으면 null */
export async function hiddenRows(q: Q, rctx: RulesCtx, me: Actor, b: { id: string; kind: DictBatchKindR }): Promise<HiddenRows | null> {
  const hide = b.kind === 'code' ? await hiddenCodeSystems(q, rctx, me) : [];
  if (!hide.length) return null;
  const rows = rowsOf<{ grp: string | null; id: string | null }>(await q.execute(sql`select distinct grp, item_id as id from intake.dict_batch_rows where batch_id = ${b.id}`));
  const nameOf = (grp: string | null) => (grp ?? '').trim();
  // 이름으로 가리는 것은 저장된 항목이 없는 행만(규칙 A) — 항목이 있는 행의 이름은 보지 않는다
  const unpaired = rows.filter((r) => r.id === null);
  const codes = rowsOf<{ name: string; hid: boolean; active: boolean }>(await q.execute(sql`
    select c.name, (c.scope = 'system' and c.target_system = any(${tarr(hide)})) as hid, c.status = 'active' as active from dict.codes c
    where c.name = any(${tarr([...new Set(unpaired.map((r) => nameOf(r.grp)))])})`));
  const ids = await hiddenCodeIds(q, hide, rows.map((r) => r.id));
  const names = new Set(codes.filter((c) => c.hid).map((c) => c.name)), open = new Set(codes.filter((c) => !c.hid && c.active).map((c) => c.name));
  const grps = unpaired.flatMap(({ grp }) => (grp !== null && names.has(nameOf(grp)) && !open.has(nameOf(grp)) ? [grp] : []));
  return ids.size || grps.length ? { grps: [...new Set(grps)], ids: [...ids] } : null;
}

/** 규칙 A(TS) */
export const isHiddenRow = (h: HiddenRows | null, r: Pick<Row, 'itemId' | 'grp'>): boolean =>
  !!h && (r.itemId !== null ? h.ids.includes(r.itemId) : r.grp !== null && h.grps.includes(r.grp));
/**
 * 규칙 A 중 저장된 항목 ID로 가린 행 — 이름이 같은 다른 코드가 있든 없든 결과가 같다. 신청 판정(선행 검사 · 바뀐 행 · 409 rows)은 이것만 따로 센다.
 * 이름으로 가린 행(저장된 항목 없음 = 판정에 쓴 코드가 없던 행)은 보이는 모양(없는 코드)도, 재판정도(못 보는 코드는 판정에 넣지 않는다) 동명 전용 코드 유무와 상관없이
 * 같으므로 신청 판정에서는 보통 행처럼 센다 — 따로 빼면 동명 전용 코드가 있을 때만 빠져 그 존재가 드러난다(TP3055 재리뷰 4 신규 04)
 */
export const isIdHidden = (h: HiddenRows | null, r: Pick<Row, 'itemId'>): boolean => !!h && r.itemId !== null && h.ids.includes(r.itemId);

/**
 * 이름별 이 사람이 볼 수 있는 코드 ID(상태와 상관없이 — 판정 ctx의 코드와 같은 열람 조건). 코드값 행의 ‘검증 뒤 바뀐 행’을 이름 기록 대신 이 ID의 변경 기록으로 찾는다:
 * 이름 기록(judge_name_key)은 못 보는 동명 코드의 변경도 담아 409 rows로 그 존재가 드러난다(TP3055 재리뷰 4 신규 04)
 */
export async function visibleCodeIdsByName(q: Q, hide: readonly string[], names: readonly string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (!names.length) return out;
  const rs = rowsOf<{ id: string; name: string }>(await q.execute(sql`
    select c.id, c.name from dict.codes c where c.name = any(${tarr(names)}) and not (c.scope = 'system' and c.target_system = any(${tarr(hide)})) order by c.id`));
  for (const r of rs) out.set(r.name, [...(out.get(r.name) ?? []), r.id]);
  return out;
}

/** 규칙 A(SQL — 표 dict_batch_rows) */
const hiddenSql = (h: HiddenRows): SQL => sql`(case when item_id is not null then item_id = any(${tarr(h.ids)}) else coalesce(grp = any(${tarr(h.grps)}), false) end)`;

/** 보여 줄 행 — 저장된 행을 이 사람이 보는 모양으로 */
export function shownRows<T extends Row>(h: HiddenRows | null, rows: readonly T[]): T[] {
  if (!h) return [...rows];
  return rows.flatMap((r) => {
    if (!isHiddenRow(h, r)) return [r];
    return r.st === 'missing' ? [] : [{ ...r, ...NO_CODE, itemId: null, itemVer: null, st: 'err', probs: null, old: null, three: null, cands: null, doc: null, warn: null, word: null }];
  });
}

/** 보이는 분류(표 dict_batch_rows의 SQL — shownRows와 같은 판정) */
export const shownSt = (h: HiddenRows | null): SQL<Row['st']> => (h ? sql<Row['st']>`case when ${hiddenSql(h)} then 'err' else st end` : sql<Row['st']>`st`);
/** 보이는 행만 */
export const shownOnly = (h: HiddenRows | null): SQL | undefined => (h ? sql`not (st = 'missing' and ${hiddenSql(h)})` : undefined);
