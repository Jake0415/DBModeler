import { sql } from 'drizzle-orm';
import { schema, type DbTx } from '@neodb/db';
import { APPR_REVIEW_STEPS, DICT_KIND_NAME, type ApprItemKind, type CheckProblem, type CheckType, type ClassFields, type DictBasketItem, type DictItemOp, type DictKind, type ReservationKey } from '@neodb/domain';
import { basketOrder, classProblems, parseDomName, reservationKeys, reserveNorm, type ClassCtx, type ClassEntry, type ClassRequest } from '@neodb/rules';
import { fail } from '../common/errors.js';
import type { CheckEnv } from '../dict/dict-check.ctx.js';
import type { ItemFinal } from './apply-recheck.js';
import type { ApplyProblem } from './apply.port.js';

/**
 * 도메인 분류 신청(T-P3-302 · SC-17) — 사전 신청의 항목 종류 class. 사전 다섯 종류와 표 · 칸이 달라(약어 · 적용 범위 · 제정차수가 없다) 여기서 따로 다룬다.
 * 판정은 @neodb/rules classProblems 하나 — 신청 · 승인 재검사가 같은 잠금 안에서 부른다.
 */
const DC = schema.domainClasses;

/** 결재 항목의 판정용 칸 — DictBasketItem에 분류를 더한 것 */
export type BasketItem = Omit<DictBasketItem, 'kind'> & { kind: ApprItemKind };
export const isDictItem = <T extends { kind: ApprItemKind }>(x: T): x is T & { kind: DictKind } => x.kind !== 'class';
export const APPR_ITEM_KIND_NAME: Readonly<Record<ApprItemKind, string>> = { ...DICT_KIND_NAME, class: '도메인분류' };

/** 예약 키 — 분류는 (class, 이름) 또는 (class, id · ver) */
export const itemReservation = (it: BasketItem): ReservationKey => ({ ...reservationKeys({ ...it, kind: 'word' }), kind: it.kind });

/** 의존 순서 — 사전은 rules basketOrder, 새 분류는 새 단어 뒤 · 도메인 앞, 분류의 변경 · 사용 중지는 맨 뒤 */
export function orderItems(items: readonly BasketItem[]): BasketItem[] {
  const dict: BasketItem[] = basketOrder(items.filter(isDictItem));
  const adds = items.filter((x) => !isDictItem(x) && x.op === 'add'), rest = items.filter((x) => !isDictItem(x) && x.op !== 'add');
  const at = dict.findLastIndex((x) => x.op === 'add' && x.kind === 'word') + 1;
  for (const d of dict) {
    const c = d.op === 'add' && d.kind === 'domain' ? adds.find((x) => d.name.startsWith(x.name)) : undefined;
    if (c) d.dep = [...(d.dep ?? []), c.name];
  }
  return [...dict.slice(0, at), ...adds, ...dict.slice(at), ...rest];
}

/** 이름이 생기거나 바뀌는 분류의 이름 잠금 — 이름은 기관 전체에서 겹치지 않아야 하는데 DB 고유 색인은 그룹 안만 막는다 */
export const classNameLocks = (items: ReadonlyArray<{ kind: ApprItemKind; op: DictItemOp; name: string; after?: Record<string, unknown> | null }>): string[] =>
  items.flatMap((x) => (x.kind !== 'class' || x.op === 'retire' ? [] : [nameLock(classFields(x.after).name ?? x.name)]));

const nameLock = (name: string) => `dict.class:${reserveNorm(name)}`;
const idLock = (id: string) => `dict.class-id:${id}`;
const strOf = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

/**
 * 반영 · 승인 재검사의 분류 단위 잠금(수정 1 · 01) — 분류를 바꾸거나 사용 중지하는 문서와 그 분류를 쓰는 도메인을 만드는 문서가 차례로 판정하게.
 * 분류 항목 = 지금 이름 · 새 이름 · id, 도메인 항목(추가 · 이름 변경) = 이름이 시작하는 분류 이름, 고른 분류(classId) = id. 잠금 전에 읽은 이름이 그사이 바뀌면 버전이 달라 prepareClassApply가 막는다.
 */
export async function classApplyLocks(tx: DbTx, items: readonly ClassItem[], finals: ReadonlyMap<string, ItemFinal>): Promise<string[]> {
  const keys = new Set(classNameLocks(items));
  const ids = items.flatMap((x) => (x.kind === 'class' && x.itemId ? [x.itemId] : []));
  if (ids.length) {
    const { rows } = await tx.execute<{ id: string; name: string }>(sql`select id, name from dict.domain_classes where id = any(${sql.param(ids)}::text[])`);
    for (const r of rows) keys.add(nameLock(r.name)).add(idLock(r.id));
  }
  const domains = items.filter((x) => x.kind === 'domain' && (x.op === 'add' || x.op === 'change'));
  if (domains.length) {
    const types = (await tx.execute<{ ab: string }>(sql`select ab from types.logical_types`)).rows as unknown as CheckType[];
    for (const x of domains) {
      // 반영할 최종 이름(computeFinals) — 추가는 항목 이름이고 신청 값 after.name이 아니다(수정 2 · 01)
      const name = finals.get(x.key)?.nameAbbr?.name, cls = name && parseDomName(name, types)?.cls;
      if (cls) keys.add(nameLock(cls));
      const id = strOf(x.after?.classId);
      if (id) keys.add(idLock(id));
    }
  }
  return [...keys];
}

/** 신청 값에서 분류의 칸만(앞뒤 공백 없이) */
export function classFields(after: Record<string, unknown> | null | undefined): Partial<ClassFields> {
  const out: Partial<ClassFields> = {};
  for (const k of ['name', 'fw', 'groupId', 'description'] as const) {
    const v = after?.[k];
    if (typeof v === 'string') out[k] = v.trim();
  }
  return out;
}

/** 분류의 연결 형식단어(SQL) — format_word, 없으면 이 분류를 가리키는 형식단어. c = domain_classes 별칭 */
export const classFwSql = sql.raw(`coalesce(c.format_word, (select w.name from dict.words w where w.domain_class_id = c.id and w.is_format and w.status = 'active' order by w.name, w.id limit 1), '')`);

export interface ClassItem { key: string; kind: ApprItemKind; op: DictItemOp; itemId?: string | null; itemVer?: number | null; name: string; after?: Record<string, unknown> | null; why?: string | null }

function requestOf(x: ClassItem): ClassRequest {
  const a = classFields(x.after);
  if (x.op === 'add') return { op: 'add', name: a.name ?? x.name, fw: a.fw ?? '', group: a.groupId ?? '', desc: a.description };
  if (x.op === 'change') return { op: 'change', id: x.itemId!, ...(a.name !== undefined ? { name: a.name } : {}), ...(a.fw !== undefined ? { fw: a.fw } : {}), ...(a.groupId !== undefined ? { group: a.groupId } : {}), ...(a.description !== undefined ? { desc: a.description } : {}) };
  return { op: 'retire', id: x.itemId!, why: x.why ?? '' };
}
/** 이 신청이 새로 쓰는 분류 이름(추가 · 이름 변경) */
const newName = (x: ClassItem): string | null => (x.op === 'add' ? classFields(x.after).name ?? x.name : x.op === 'change' ? classFields(x.after).name ?? null : null);

/** 분류 항목의 문제(막음 · 경고) — items = 같은 신청의 항목 전부, env = 같은 트랜잭션에서 읽은 검사 문맥, excludeDocId = 다시 검사하는 문서 자신 */
export async function checkClassItems(tx: DbTx, items: readonly ClassItem[], env: CheckEnv, excludeDocId?: string): Promise<Map<string, CheckProblem[]>> {
  const mine = items.filter((x) => x.kind === 'class');
  const out = new Map<string, CheckProblem[]>();
  if (!mine.length) return out;
  // 신청 중을 먼저 읽는다 — 두 문장 사이에 다른 문서가 반영돼도(신청 중 → 분류) 둘 중 하나에는 보인다
  const { rows: open } = await tx.execute<{ name: string }>(sql`select coalesce(i.after->>'name', i.name) as name from appr.doc_items i join appr.documents d on d.id = i.doc_id
    where i.kind = 'class' and i.op in ('add', 'change') and i.status = 'pending' and d.type = 'dict' and d.step = any(${sql.param([...APPR_REVIEW_STEPS])}::text[])
      and (i.op = 'add' or i.after ? 'name') and d.id <> ${excludeDocId ?? ''}`);
  const { rows } = await tx.execute<{ id: string; src: 'common' | 'org'; name: string; grp: string; status: 'active' | 'retired'; description: string; fw: string }>(
    sql`select c.id, c.src, c.name, c.group_id as grp, c.status, c.description, ${classFwSql} as fw from dict.domain_classes c order by c.name, c.id`);
  const classes = rows.map((r): ClassEntry => ({ id: r.id, src: r.src, name: r.name, fw: r.fw, group: r.grp, status: r.status, desc: r.description }));
  const dict = env.ctx.dict;
  const words = [...dict.filter((w) => w.kind === 'word' && w.isFormat && w.status === 'active').map((w) => w.name),
    ...items.filter((x) => x.kind === 'word' && x.op === 'add' && x.after?.isFormat === true).map((x) => x.name.trim())];
  const types = env.ctx.types ?? [];
  // 도메인은 이 신청까지 반영한 뒤의 것으로 본다(수정 1 · 01) — 사용 중지 · 삭제는 빠지고 이름 변경 · 추가는 새 이름
  const domItems = items.filter((x) => x.kind === 'domain');
  const gone = new Set(domItems.filter((x) => x.op === 'retire' || x.op === 'delete').map((x) => x.itemId));
  const renamed = new Map(domItems.flatMap((x): Array<[string, string]> => { const n = strOf(x.after?.name); return x.op === 'change' && x.itemId && n ? [[x.itemId, n]] : []; }));
  const domNames = [
    ...dict.flatMap((d) => (d.kind !== 'domain' || d.status !== 'active' || gone.has(d.id) ? [] : [renamed.get(d.id) ?? d.name])),
    ...domItems.filter((x) => x.op === 'add').map((x) => x.name.trim()),
  ];
  const byClass = new Map<string, string[]>();
  for (const name of domNames) {
    const cls = parseDomName(name, types)?.cls;
    if (!cls) continue;
    const l = byClass.get(cls);
    if (l) l.push(name); else byClass.set(cls, [name]);
  }
  for (const x of mine) {
    // 이 신청의 도메인이 분류 id로 고른 것도 쓰는 것이다
    const picked = domItems.filter((y) => !!x.itemId && (y.op === 'add' || y.op === 'change') && strOf(y.after?.classId) === x.itemId).map((y) => strOf(y.after?.name) ?? y.name.trim());
    const ctx: ClassCtx = {
      classes, groups: (env.ctx.groups ?? []).map((g) => ({ id: g.id, active: g.active })), formatWords: words,
      pending: [...open.map((o) => o.name), ...mine.filter((y) => y !== x).map(newName).filter((n): n is string => !!n)],
      domainsOf: (n) => [...new Set([...(byClass.get(n) ?? []), ...picked])],
    };
    out.set(x.key, classProblems(requestOf(x), ctx));
  }
  return out;
}

/* ---------- 신청 — 지금 값 ---------- */

export interface ClassRow { id: string; ver: number; name: string; status: string; groupId: string; description: string; fw: string }
const rowSnap = (r: ClassRow): Record<string, unknown> => ({ ...r });

/** 변경 · 사용 중지 대상의 지금 행(공유 잠금) */
export async function lockClassRows(tx: DbTx, ids: readonly string[], mode: 'share' | 'update'): Promise<Map<string, ClassRow>> {
  const { rows } = await tx.execute<{ id: string; ver: number; name: string; status: string; grp: string; description: string; fw: string }>(
    sql`select c.id, c.ver, c.name, c.status, c.group_id as grp, c.description, ${classFwSql} as fw from dict.domain_classes c where c.id = any(${sql.param([...ids])}::text[]) order by c.id for ${sql.raw(mode)} of c`);
  return new Map(rows.map((r) => [r.id, { id: r.id, ver: Number(r.ver), name: r.name, status: r.status, groupId: r.grp, description: r.description, fw: r.fw }]));
}

/** 신청 이력의 ‘이전 값’ — 이름 · 버전 · 상태 + 바꾸는 칸 */
export const classBefore = (r: ClassRow, op: DictItemOp, fields: readonly string[]): Record<string, unknown> => ({
  name: r.name, ver: r.ver, status: r.status, ...(op === 'change' ? Object.fromEntries(fields.filter((f) => f in r).map((f) => [f, (r as unknown as Record<string, unknown>)[f]])) : {}),
});

/** 분류 신청이 가리키는 그룹 행(공유 잠금) */
export async function lockClassGroups(tx: DbTx, items: ReadonlyArray<{ kind: ApprItemKind; after?: Record<string, unknown> | null }>): Promise<void> {
  const groups = [...new Set(items.filter((x) => x.kind === 'class').map((x) => classFields(x.after).groupId).filter((g): g is string => !!g))].sort();
  if (groups.length) await tx.execute(sql`select id from dict.domain_groups where id = any(${sql.param(groups)}::text[]) order by id for share`);
}

/* ---------- 반영 ---------- */

/** 반영할 분류 항목이 쓰는 그룹 · 대상 행을 잡는다(그룹 → 분류 — 그룹 사용 중지(dict.group)와 겹치지 않게). 대상이 없거나 버전이 다르면 문제로 */
export async function prepareClassApply(tx: DbTx, items: readonly ClassItem[]): Promise<{ rows: Map<string, ClassRow>; problems: ApplyProblem[] }> {
  const mine = items.filter((x) => x.kind === 'class');
  if (!mine.length) return { rows: new Map(), problems: [] };
  await lockClassGroups(tx, mine);
  const rows = await lockClassRows(tx, mine.flatMap((x) => (x.itemId ? [x.itemId] : [])), 'update');
  const problems: ApplyProblem[] = [];
  for (const x of mine) {
    if (x.op === 'add') continue;
    const r = rows.get(x.itemId!);
    if (!r) problems.push({ key: x.key, message: `대상 분류 ${x.itemId}가 사전에 없음` });
    else if (r.ver !== x.itemVer) problems.push({ key: x.key, message: `다른 변경이 먼저 반영됨 — 신청 때 V${x.itemVer} · 지금 V${r.ver}` });
  }
  return { rows, problems };
}

const ORG_CLASS = { prefix: 'DC-O', width: 3 } as const;
/** 새 기관 분류 id — 채번 잠금(dict.org_id:class)은 lockApply가 먼저 잡는다 */
export const CLASS_ID_LOCK = 'dict.org_id:class';
async function nextClassId(tx: DbTx): Promise<string> {
  const { rows } = await tx.execute<{ n: number }>(sql`select coalesce(max(substring(id from ${ORG_CLASS.prefix.length + 1}::int)::int), 0)::int + 1 as n from dict.domain_classes where id ~ ${`^${ORG_CLASS.prefix}[0-9]+$`}`);
  return `${ORG_CLASS.prefix}${String(rows[0]!.n).padStart(ORG_CLASS.width, '0')}`;
}

/** 분류 항목 하나를 반영 — 새 행 V1 또는 ver + 1. before · after = 결재 이력에 남기는 행 */
export async function applyClassItem(tx: DbTx, x: ClassItem, rows: ReadonlyMap<string, ClassRow>): Promise<{ id: string; ver: number; before: Record<string, unknown> | null; after: Record<string, unknown> }> {
  const f = classFields(x.after);
  const set = { ...(f.name !== undefined ? { name: f.name } : {}), ...(f.groupId !== undefined ? { groupId: f.groupId } : {}), ...(f.description !== undefined ? { description: f.description } : {}), ...(f.fw !== undefined ? { formatWord: f.fw } : {}) };
  const was = x.itemId ? rows.get(x.itemId) : undefined;
  let id: string;
  if (x.op === 'add') {
    id = await nextClassId(tx);
    await tx.insert(DC).values({ id, src: 'org', name: f.name ?? x.name, groupId: f.groupId!, description: f.description ?? '', formatWord: f.fw ?? null });
  } else {
    id = x.itemId!;
    const got = await tx.update(DC).set({ ...(x.op === 'retire' ? { status: 'retired' as const } : set), ver: sql`${DC.ver} + 1` }).where(sql`${DC.id} = ${id} and ${DC.ver} = ${x.itemVer!}`).returning({ id: DC.id });
    if (!got.length) throw fail('CONFLICT_STALE_REVISION', undefined, { detail: { items: [x.key] } });
  }
  const now = (await lockClassRows(tx, [id], 'update')).get(id)!;
  return { id, ver: now.ver, before: was ? rowSnap(was) : null, after: rowSnap(now) };
}
