import { and, asc, eq, gt, inArray, or, sql } from 'drizzle-orm';
import type { DbTx } from './audit.js';
import type { Db } from './index.js';
import { attrIdx, entityIdx, judgeDirty, judgeGens, judgeHeads, judgeRefs, type JUDGE_GEN_KINDS_DB, type JUDGE_HEAD_STATES_DB } from './schema-judge.js';

/**
 * 판정 투영 신선도 쓰기 도우미(T-P2-501 — 설계 §13.3 ‘오래된 작업 결과는 새 결과를 덮지 못한다’). 502 worker가 그대로 쓴다 — 이 규칙은 여기 한 곳.
 * 비교 규칙(@neodb/domain judgeBasisNewer와 같음): 새 값의 원본 seq · 세 세대 · 규칙 판이 각각 지금 값 이상이고 하나라도 클 때만 쓴다.
 * 원본 seq는 둘 다 작업본일 때만 비교한다(확정본끼리 · 원본 종류가 바뀌면 세대 · 규칙 판만 — 어느 원본을 쓸지는 502가 버전 상태로 정한다).
 * 판정 계산 · 큐 · 재시도 · 영향 범위 재판정 · 바뀐 참조 정리는 502.
 */
export type JudgeDb = Db | DbTx;
type GenKind = (typeof JUDGE_GEN_KINDS_DB)[number];
export type JudgeGensNow = Record<GenKind, number>;
type HeadState = (typeof JUDGE_HEAD_STATES_DB)[number];

export interface JudgeHeadInput {
  areaId: string;
  ver: number;
  srcKind: 'work' | 'snap';
  /** 작업본 순번(work) — 확정본이면 null */
  srcSeq: number | null;
  /** 스냅샷 해시 64자(snap) — 작업본이면 null */
  snapHash: string | null;
  gens: JudgeGensNow;
  /** @neodb/domain JUDGE_RULES_VER */
  rulesVer: number;
  /** @neodb/domain StdJudgeCounts — full 모드에서 머리에 쓴다 */
  counts?: Record<string, number>;
}

type Basis = 'areaId' | 'ver' | 'srcSeq' | 'dictGen' | 'typeGen' | 'policyGen';
/** 속성 투영 한 행(영역 · 버전 · 기준 칸은 머리 입력에서 채운다) */
export type JudgeAttrRow = Omit<typeof attrIdx.$inferInsert, Basis>;
/** 엔터티 투영 한 행 */
export type JudgeEntityRow = Omit<typeof entityIdx.$inferInsert, Basis>;
export interface JudgeRowsInput { attrs?: readonly JudgeAttrRow[]; entities?: readonly JudgeEntityRow[] }
/** 역참조 색인 한 줄(@neodb/rules judgeRefs 결과) */
export interface JudgeRefInput { itemId: string; refKind: 'word' | 'term' | 'domain' | 'entity_term' | 'code'; refKey: string }
export interface JudgeWriteResult { written: number; skipped: number; headMoved: boolean }

interface BasisValues { srcSeq: number | null; dictGen: number; typeGen: number; policyGen: number; rulesVer: number }

/** a가 b보다 새것인가 — 모두 같거나 크고 하나라도 클 때만(같은 값 · 섞임은 거짓) */
function newer(a: BasisValues, b: BasisValues): boolean {
  const pairs: Array<[number, number]> = [[a.dictGen, b.dictGen], [a.typeGen, b.typeGen], [a.policyGen, b.policyGen], [a.rulesVer, b.rulesVer]];
  if (a.srcSeq !== null && b.srcSeq !== null) pairs.push([a.srcSeq, b.srcSeq]);
  return pairs.every(([x, y]) => x >= y) && pairs.some(([x, y]) => x > y);
}

/** 세대 · 규칙 판이 모두 같거나 큼(원본이 바뀐 경우 — 원본 seq는 비교하지 않는다) */
const notOlder = (a: BasisValues, b: BasisValues): boolean => a.dictGen >= b.dictGen && a.typeGen >= b.typeGen && a.policyGen >= b.policyGen && a.rulesVer >= b.rulesVer;
/** 원본이 바뀜 — 작업본 ↔ 확정본, 또는 다른 스냅샷(재신청). 이때 full은 세대가 같거나 크면 쓰고, items는 쓰지 않는다(전체 재구축 몫) */
const srcMoved = (cur: { srcKind: string; snapHash: string | null }, h: JudgeHeadInput): boolean => cur.srcKind !== h.srcKind || (h.srcKind === 'snap' && cur.snapHash !== h.snapHash);
const basisOf = (h: JudgeHeadInput): BasisValues => ({ srcSeq: h.srcSeq, dictGen: h.gens.dict, typeGen: h.gens.type, policyGen: h.gens.policy, rulesVer: h.rulesVer });
const rowBasis = (h: JudgeHeadInput) => ({ areaId: h.areaId, ver: h.ver, srcSeq: h.srcSeq, dictGen: h.gens.dict, typeGen: h.gens.type, policyGen: h.gens.policy });

/** 지금 세대(사전 · 타입 · 정책) */
export async function readJudgeGens(db: JudgeDb): Promise<JudgeGensNow> {
  const rows = await db.select({ kind: judgeGens.kind, gen: judgeGens.gen }).from(judgeGens);
  const out: JudgeGensNow = { dict: 0, type: 0, policy: 0 };
  for (const r of rows) out[r.kind] = r.gen;
  return out;
}

/**
 * 투영 쓰기 — 머리 행을 FOR UPDATE로 잡고 비교한다(같은 (영역, 버전)을 동시에 쓰는 worker는 차례로).
 * - full: 머리 기준보다 새것일 때만(머리가 없으면 그대로) 그 영역 · 버전의 행 · 색인을 모두 갈아 끼우고 머리를 fresh(counts · built_at)로. 아니면 전부 skipped.
 *   원본이 바뀐 경우(작업본 ↔ 확정본 · 다른 스냅샷)는 세대 · 규칙 판이 모두 같거나 크면 쓴다(원본 seq는 비교하지 않음).
 * - items: 머리가 있어야 하고 규칙 판 · 원본(종류 · 스냅샷 해시)이 머리와 같아야 한다(다르면 전체 재구축 몫 — 전부 skipped). 항목마다 지금 행의 기준(원본 seq · 세 세대)보다 새것이거나
 *   행이 없을 때만 쓰고(그 항목 색인도 갈아 끼움), 머리 기준은 그대로 — 502가 영향 항목을 다 쓴 뒤 markJudgeHead로 올린다.
 *   opts.removeItemIds = 지워진 항목(행 · 색인을 지운다 — 지움도 같은 비교).
 */
export async function writeJudgeRows(
  tx: DbTx,
  head: JudgeHeadInput,
  rows: JudgeRowsInput,
  refs: readonly JudgeRefInput[],
  mode: 'full' | 'items',
  opts: { removeItemIds?: readonly string[] } = {},
): Promise<JudgeWriteResult> {
  const attrs = rows.attrs ?? [];
  const ents = rows.entities ?? [];
  const removes = opts.removeItemIds ?? [];
  const total = attrs.length + ents.length + removes.length;
  const at = and(eq(judgeHeads.areaId, head.areaId), eq(judgeHeads.ver, head.ver));
  const [cur] = await tx.select().from(judgeHeads).where(at).for('update');
  const nb = basisOf(head);

  if (mode === 'full') {
    if (cur && !(srcMoved(cur, head) ? notOlder(nb, { ...cur, srcSeq: null }) : newer(nb, cur))) {
      return { written: 0, skipped: total, headMoved: false };
    }
    const values = {
      srcKind: head.srcKind, srcSeq: head.srcSeq, snapHash: head.snapHash, dictGen: head.gens.dict, typeGen: head.gens.type, policyGen: head.gens.policy,
      rulesVer: head.rulesVer, state: 'fresh' as const, counts: head.counts ?? {}, errorCode: null, builtAt: sql`now()`, updatedAt: sql`now()`,
    };
    if (cur) await tx.update(judgeHeads).set(values).where(at);
    else await tx.insert(judgeHeads).values({ areaId: head.areaId, ver: head.ver, ...values });
    const scope = (t: typeof attrIdx | typeof entityIdx | typeof judgeRefs) => and(eq(t.areaId, head.areaId), eq(t.ver, head.ver));
    await tx.delete(attrIdx).where(scope(attrIdx));
    await tx.delete(entityIdx).where(scope(entityIdx));
    await tx.delete(judgeRefs).where(scope(judgeRefs));
    const rb = rowBasis(head);
    if (attrs.length) await tx.insert(attrIdx).values(attrs.map((r) => ({ ...r, ...rb })));
    if (ents.length) await tx.insert(entityIdx).values(ents.map((r) => ({ ...r, ...rb })));
    if (refs.length) await tx.insert(judgeRefs).values(refs.map((r) => ({ areaId: head.areaId, ver: head.ver, ...r })));
    return { written: attrs.length + ents.length, skipped: removes.length, headMoved: true };
  }

  if (!cur || cur.rulesVer !== head.rulesVer || srcMoved(cur, head)) return { written: 0, skipped: total, headMoved: false };
  const ids = [...attrs.map((r) => r.itemId), ...ents.map((r) => r.itemId), ...removes];
  if (!ids.length) return { written: 0, skipped: 0, headMoved: false };
  // 지금 행의 기준 — 속성 · 엔터티 두 표에서(같은 안정 id가 두 표에 함께 있지는 않다)
  const scopeIds = (t: typeof attrIdx | typeof entityIdx) => and(eq(t.areaId, head.areaId), eq(t.ver, head.ver), inArray(t.itemId, ids));
  const pick = (t: typeof attrIdx | typeof entityIdx) => ({ itemId: t.itemId, srcSeq: t.srcSeq, dictGen: t.dictGen, typeGen: t.typeGen, policyGen: t.policyGen });
  const existing = new Map<string, BasisValues>();
  for (const t of [attrIdx, entityIdx] as const) {
    for (const r of await tx.select(pick(t)).from(t).where(scopeIds(t)).for('update')) existing.set(r.itemId, { ...r, rulesVer: head.rulesVer });
  }
  const ok = (id: string) => {
    const e = existing.get(id);
    return !e || newer(nb, e);
  };
  const wa = attrs.filter((r) => ok(r.itemId));
  const we = ents.filter((r) => ok(r.itemId));
  const wr = removes.filter((id) => existing.has(id) && ok(id));
  const touched = [...wa.map((r) => r.itemId), ...we.map((r) => r.itemId), ...wr];
  if (touched.length) {
    const del = (t: typeof attrIdx | typeof entityIdx | typeof judgeRefs) => tx.delete(t).where(and(eq(t.areaId, head.areaId), eq(t.ver, head.ver), inArray(t.itemId, touched)));
    await del(attrIdx);
    await del(entityIdx);
    await del(judgeRefs);
    const rb = rowBasis(head);
    if (wa.length) await tx.insert(attrIdx).values(wa.map((r) => ({ ...r, ...rb })));
    if (we.length) await tx.insert(entityIdx).values(we.map((r) => ({ ...r, ...rb })));
    const keep = new Set([...wa.map((r) => r.itemId), ...we.map((r) => r.itemId)]);
    const rr = refs.filter((r) => keep.has(r.itemId));
    if (rr.length) await tx.insert(judgeRefs).values(rr.map((r) => ({ areaId: head.areaId, ver: head.ver, ...r })));
  }
  const written = wa.length + we.length + wr.length;
  return { written, skipped: total - written, headMoved: false };
}

export interface JudgeHeadPatch {
  state?: HeadState;
  /** failed일 때 필수(검사 judge_heads_error_ck) — 다른 상태로 바꾸면 비운다 */
  errorCode?: string | null;
  gens?: JudgeGensNow;
  srcSeq?: number;
  counts?: Record<string, number>;
  /** fresh로 올릴 때 built_at을 지금으로 */
  built?: boolean;
}

/**
 * 머리 고치기 — 상태 · 오류 · counts, 세대 · 원본 seq는 **올리기만**(GREATEST — 늦게 온 호출이 머리를 되돌리지 못함). 머리가 없으면 false.
 * items 모드로 영향 항목을 다 쓴 뒤 세대를 올리거나, 세대가 오른 것을 본 worker가 stale · failed로 표시할 때 쓴다.
 */
export async function markJudgeHead(tx: JudgeDb, areaId: string, ver: number, patch: JudgeHeadPatch): Promise<boolean> {
  const set: Record<string, unknown> = { updatedAt: sql`now()` };
  if (patch.state !== undefined) {
    set.state = patch.state;
    set.errorCode = patch.state === 'failed' ? (patch.errorCode ?? 'SERVER_INTERNAL') : null;
  }
  if (patch.gens) {
    set.dictGen = sql`greatest(${judgeHeads.dictGen}, ${patch.gens.dict})`;
    set.typeGen = sql`greatest(${judgeHeads.typeGen}, ${patch.gens.type})`;
    set.policyGen = sql`greatest(${judgeHeads.policyGen}, ${patch.gens.policy})`;
  }
  if (patch.srcSeq !== undefined) set.srcSeq = sql`case when ${judgeHeads.srcKind} = 'work' then greatest(${judgeHeads.srcSeq}, ${patch.srcSeq}) else ${judgeHeads.srcSeq} end`;
  if (patch.counts) set.counts = patch.counts;
  if (patch.built) set.builtAt = sql`now()`;
  const r = await tx.update(judgeHeads).set(set).where(and(eq(judgeHeads.areaId, areaId), eq(judgeHeads.ver, ver))).returning({ areaId: judgeHeads.areaId });
  return r.length > 0;
}

/**
 * 바뀐 참조 → 영향 항목(역참조 색인). word · term · domain · entity_term · code = judge_refs의 (ref_kind, ref_key) 색인,
 * type_map sys:<시스템> = 그 시스템 영역의 모든 속성(attr_idx — catalog.areas.system_code), type_map * = 모든 속성.
 * policy(*)는 전체 재판정이라 여기서 풀지 않는다(502가 머리 목록으로 재구축).
 */
export async function affectedItems(db: JudgeDb, refs: readonly { refKind: string; refKey: string }[]): Promise<Array<{ areaId: string; ver: number; itemId: string }>> {
  const item = refs.filter((r) => ['word', 'term', 'domain', 'entity_term', 'code'].includes(r.refKind));
  const sys = refs.filter((r) => r.refKind === 'type_map');
  const out = new Map<string, { areaId: string; ver: number; itemId: string }>();
  const put = (r: { areaId: string; ver: number; itemId: string }) => out.set(`${r.areaId}|${r.ver}|${r.itemId}`, r);
  if (item.length) {
    const cond = or(...item.map((r) => and(eq(judgeRefs.refKind, r.refKind as JudgeRefInput['refKind']), eq(judgeRefs.refKey, r.refKey))));
    const rows = await db.selectDistinct({ areaId: judgeRefs.areaId, ver: judgeRefs.ver, itemId: judgeRefs.itemId }).from(judgeRefs).where(cond);
    rows.forEach(put);
  }
  if (sys.length) {
    const all = sys.some((r) => r.refKey === '*');
    const codes = sys.filter((r) => r.refKey.startsWith('sys:')).map((r) => r.refKey.slice(4));
    if (all || codes.length) {
      const rows = await db.execute<{ area_id: string; ver: number; item_id: string }>(
        all
          ? sql`select a.area_id, a.ver, a.item_id from model.attr_idx a`
          : sql`select a.area_id, a.ver, a.item_id from model.attr_idx a join catalog.areas c on c.id = a.area_id where c.system_code in (${sql.join(codes.map((c) => sql`${c}`), sql`, `)})`,
      );
      for (const r of rows.rows) put({ areaId: r.area_id, ver: Number(r.ver), itemId: r.item_id });
    }
  }
  return [...out.values()].sort((a, b) => (a.areaId + a.ver + a.itemId).localeCompare(b.areaId + b.ver + b.itemId));
}

/** 그 세대보다 뒤에 바뀐 참조(종류마다 gens[kind]보다 큰 세대) — 세대 · 종류 · 키 순 */
export async function dirtySince(db: JudgeDb, gens: JudgeGensNow): Promise<Array<{ kind: GenKind; gen: number; refKind: string; refKey: string }>> {
  return db
    .select({ kind: judgeDirty.kind, gen: judgeDirty.gen, refKind: judgeDirty.refKind, refKey: judgeDirty.refKey })
    .from(judgeDirty)
    .where(or(and(eq(judgeDirty.kind, 'dict'), gt(judgeDirty.gen, gens.dict)), and(eq(judgeDirty.kind, 'type'), gt(judgeDirty.gen, gens.type)), and(eq(judgeDirty.kind, 'policy'), gt(judgeDirty.gen, gens.policy))))
    .orderBy(asc(judgeDirty.kind), asc(judgeDirty.gen), asc(judgeDirty.refKind), asc(judgeDirty.refKey));
}
