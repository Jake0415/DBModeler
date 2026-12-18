import { and, asc, eq, gt, inArray, or, sql } from 'drizzle-orm';
import type { DbTx } from './audit.js';
import type { Db } from './index.js';
import { attrIdx, entityIdx, judgeDirty, judgeGens, judgeGone, judgeHeads, judgeRefs, type JUDGE_GEN_KINDS_DB, type JUDGE_HEAD_STATES_DB } from './schema-judge.js';

/**
 * 판정 투영 신선도 쓰기 도우미(T-P2-501 — 설계 §13.3 ‘오래된 작업 결과는 새 결과를 덮지 못한다’). 502 worker가 그대로 쓴다 — 이 규칙은 여기 한 곳.
 *
 * 원칙(수정 1 — TP2501-01 ~ 04): **모든 쓰기(full · items · markJudgeHead)는 같은 트랜잭션에서 머리를 잠그고, 작업 기준 전체(원본 종류 · 원본 seq/스냅샷 해시 + 세 세대 · 규칙 판)를
 * 견주어 더 오래된 작업이면 통째로 건너뛴다(skipped).**
 * - 유효 원본: 그 버전 상태(model.model_versions)가 정한다 — edit이면 작업본(work), review · confirmed이면 그 버전 스냅샷(snapshot_id의 해시)만.
 *   유효하지 않은 원본(제출 뒤 늦게 끝난 작업본 결과 · 이전 제출본 결과)은 어떤 쓰기도 하지 않는다. 버전 행은 FOR SHARE로 잡아 쓰는 동안 상태가 바뀌지 않게 한다.
 * - 기준 비교(@neodb/domain judgeBasisNewer와 같음): 세 세대 · 규칙 판(같은 원본 작업본끼리는 + 원본 seq)이 각각 지금 값 이상이고 하나라도 클 때만 ‘새것’.
 * - 행 단위: full도 지금 행 · 묘비 중 작업보다 앞선 기준이 하나라도 있으면 통째로 건너뛴다(items가 먼저 올린 행을 되돌리지 않음).
 * - 지움: items가 지운 항목은 묘비(judge_gone)에 지운 기준을 남겨, 늦게 온 옛 작업이 다시 넣지 못하게 한다(full이 갈아 끼우면 묘비도 지움).
 * - 머리: 상태 · 집계 · 세대 · 원본 seq를 한 문장에서 조건부로 함께 고친다(일부만 앞선 머리 없음).
 * 판정 계산 · 큐 · 재시도 · 영향 범위 재판정 · 바뀐 참조 정리는 502.
 */
export type JudgeDb = Db | DbTx;
type GenKind = (typeof JUDGE_GEN_KINDS_DB)[number];
export type JudgeGensNow = Record<GenKind, number>;
type HeadState = (typeof JUDGE_HEAD_STATES_DB)[number];

/** 작업 기준 — 그 판정을 계산한 원본 · 세대 · 규칙 판 */
export interface JudgeBasisInput {
  srcKind: 'work' | 'snap';
  /** 작업본 순번(work) — 확정본이면 null */
  srcSeq: number | null;
  /** 스냅샷 해시 64자(snap) — 작업본이면 null */
  snapHash: string | null;
  gens: JudgeGensNow;
  /** @neodb/domain JUDGE_RULES_VER */
  rulesVer: number;
}

export interface JudgeHeadInput extends JudgeBasisInput {
  areaId: string;
  ver: number;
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
export interface JudgeRefInput { itemId: string; refKind: 'word' | 'term' | 'domain' | 'entity_term' | 'code'; refKey: string; /** 엔터티 id(0028 · F-776) */ entId?: string }
export interface JudgeWriteResult { written: number; skipped: number; headMoved: boolean }

interface BasisValues { srcSeq: number | null; dictGen: number; typeGen: number; policyGen: number; rulesVer: number }

/** a가 b보다 새것인가 — 모두 같거나 크고 하나라도 클 때만(같은 값 · 섞임은 거짓). 원본 seq는 둘 다 있을 때만 */
function newer(a: BasisValues, b: BasisValues): boolean {
  const pairs = basisPairs(a, b);
  return pairs.every(([x, y]) => x >= y) && pairs.some(([x, y]) => x > y);
}
/** a가 b보다 오래되지 않았나 — 모두 같거나 큼 */
const notOlder = (a: BasisValues, b: BasisValues): boolean => basisPairs(a, b).every(([x, y]) => x >= y);
function basisPairs(a: BasisValues, b: BasisValues): Array<[number, number]> {
  const pairs: Array<[number, number]> = [[a.dictGen, b.dictGen], [a.typeGen, b.typeGen], [a.policyGen, b.policyGen], [a.rulesVer, b.rulesVer]];
  if (a.srcSeq !== null && b.srcSeq !== null) pairs.push([a.srcSeq, b.srcSeq]);
  return pairs;
}
const sameSrc = (cur: { srcKind: string; snapHash: string | null }, h: JudgeBasisInput): boolean => cur.srcKind === h.srcKind && (cur.snapHash ?? null) === (h.snapHash ?? null);
const basisOf = (h: JudgeBasisInput): BasisValues => ({ srcSeq: h.srcSeq, dictGen: h.gens.dict, typeGen: h.gens.type, policyGen: h.gens.policy, rulesVer: h.rulesVer });
const rowBasis = (h: JudgeHeadInput) => ({ areaId: h.areaId, ver: h.ver, srcSeq: h.srcSeq, dictGen: h.gens.dict, typeGen: h.gens.type, policyGen: h.gens.policy });

/** 지금 세대(사전 · 타입 · 정책) */
export async function readJudgeGens(db: JudgeDb): Promise<JudgeGensNow> {
  const rows = await db.select({ kind: judgeGens.kind, gen: judgeGens.gen }).from(judgeGens);
  const out: JudgeGensNow = { dict: 0, type: 0, policy: 0 };
  for (const r of rows) out[r.kind] = r.gen;
  return out;
}

/**
 * 그 버전의 유효 원본인가 — edit = 작업본만, review · confirmed = 그 버전 스냅샷(snapshot_id) 해시와 같은 확정본만. 버전 행이 없으면 거짓.
 * 버전 행을 FOR SHARE로 잡는다(이 트랜잭션이 끝날 때까지 제출 · 반려로 상태가 바뀌지 않음). snapSeq = 지금 스냅샷의 고정 순번(있으면).
 */
async function validSource(tx: DbTx, areaId: string, ver: number, b: JudgeBasisInput): Promise<boolean> {
  const r = await tx.execute<{ state: string; hash: string | null }>(sql`
    select v.state, s.hash from model.model_versions v left join model.snapshots s on s.id = v.snapshot_id
    where v.area_id = ${areaId} and v.ver = ${ver} for share of v`);
  const v = r.rows[0];
  if (!v) return false;
  if (v.state === 'edit') return b.srcKind === 'work' && b.srcSeq !== null;
  return b.srcKind === 'snap' && v.hash !== null && v.hash === b.snapHash;
}

/** 그 버전 스냅샷 해시의 고정 순번(반려 뒤 작업본 결과가 제출 전 작업본보다 새것인지 견줄 때) */
async function snapSeqOf(tx: DbTx, areaId: string, ver: number, hash: string | null): Promise<number | null> {
  if (!hash) return null;
  const r = await tx.execute<{ seq: string }>(sql`select max(seq) seq from model.snapshots where area_id = ${areaId} and ver = ${ver} and hash = ${hash}`);
  const s = r.rows[0]?.seq;
  return s === null || s === undefined ? null : Number(s);
}

/**
 * 투영 쓰기 — 버전(FOR SHARE) · 머리(FOR UPDATE)를 잡고 작업 기준 전체를 견준다. 오래된 작업이면 통째로 skipped.
 * - full: 머리가 없으면 자리 머리(building)를 먼저 넣고 잠근다(첫 구축 동시성 — 둘째 작업자는 기다린 뒤 견줌, TP2501-08).
 *   같은 원본이면 머리보다 새것이어야 하고(머리가 fresh가 아니면 같은 기준도 — T-P2-502a), 원본이 바뀌었으면(작업본 ↔ 확정본 · 새 스냅샷 — 유효 원본 검사를 통과한 것만) 세대 · 규칙 판이 같거나 커야 한다
 *   (반려 뒤 작업본이면 원본 seq가 직전 스냅샷 순번 이상). 지금 행 · 묘비 중 작업보다 앞선 기준이 하나라도 있으면 skipped(TP2501-01).
 *   통과하면 그 영역 · 버전의 행 · 색인 · 묘비를 모두 갈아 끼우고 머리를 fresh(counts · built_at)로.
 * - items: 머리가 있어야 하고 원본(종류 · seq 비교 대상 · 해시) · 규칙 판이 머리와 같고, 작업 기준이 머리 기준보다 오래되지 않아야 한다(아니면 전부 skipped).
 *   항목마다 지금 행 · 묘비의 기준보다 새것이거나 둘 다 없을 때만 쓴다(그 항목 색인도 갈아 끼움). 머리 기준은 그대로 — 502가 영향 항목을 다 쓴 뒤 markJudgeHead로 올린다.
 *   opts.removeItemIds = 지워진 항목 — 같은 비교로 행 · 색인을 지우고 묘비에 지운 기준을 남긴다(TP2501-02).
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
  const none: JudgeWriteResult = { written: 0, skipped: total, headMoved: false };
  const at = and(eq(judgeHeads.areaId, head.areaId), eq(judgeHeads.ver, head.ver));
  const nb = basisOf(head);
  if (!(await validSource(tx, head.areaId, head.ver, head))) return none;

  if (mode === 'full') {
    const placeholder = {
      areaId: head.areaId, ver: head.ver, srcKind: head.srcKind, srcSeq: head.srcSeq, snapHash: head.snapHash, dictGen: 0, typeGen: 0, policyGen: 0,
      rulesVer: head.rulesVer, state: 'building' as const,
    };
    const created = await tx.insert(judgeHeads).values(placeholder).onConflictDoNothing().returning({ areaId: judgeHeads.areaId });
    const [cur] = await tx.select().from(judgeHeads).where(at).for('update');
    if (!cur) return none;
    if (!created.length) {
      const same = sameSrc(cur, head);
      // 같은 원본: 머리보다 새것이어야 한다. 단 머리가 fresh가 아니면(stale · failed · building) 같은 기준(오래되지 않음)의 다시 짓기도 쓴다(T-P2-502a — D-055 ②).
      // 머리 FOR UPDATE 안에서 판정하므로 같은 기준 두 작업이 함께 와도 먼저 쓴 쪽이 머리를 fresh로 만들고, 뒤 작업은 fresh를 보고 건너뛴다(행이 섞이지 않음).
      const sameOk = newer(nb, cur) || (cur.state !== 'fresh' && notOlder(nb, cur));
      if (same ? !sameOk : !notOlder({ ...nb, srcSeq: null }, { ...cur, srcSeq: null })) return none;
      if (!same && head.srcKind === 'work' && cur.srcKind === 'snap') {
        const seq = await snapSeqOf(tx, head.areaId, head.ver, cur.snapHash);
        if (seq !== null && (head.srcSeq ?? -1) < seq) return none;
      }
      // 행 단위 — items가 먼저 올린 행 · 묘비 중 이 작업보다 앞선 기준(세대 하나라도 · 같은 작업본이면 원본 seq)이 있으면 되돌리지 않는다
      const cmpSeq = same && head.srcKind === 'work';
      const ahead = (t: typeof attrIdx | typeof entityIdx | typeof judgeGone) =>
        tx.select({ itemId: t.itemId }).from(t).where(and(
          eq(t.areaId, head.areaId), eq(t.ver, head.ver),
          or(gt(t.dictGen, nb.dictGen), gt(t.typeGen, nb.typeGen), gt(t.policyGen, nb.policyGen), cmpSeq ? gt(t.srcSeq, nb.srcSeq ?? 0) : sql`false`),
        )).limit(1);
      for (const t of [attrIdx, entityIdx, judgeGone] as const) if ((await ahead(t)).length) return none;
    }
    await tx.update(judgeHeads).set({
      srcKind: head.srcKind, srcSeq: head.srcSeq, snapHash: head.snapHash, dictGen: head.gens.dict, typeGen: head.gens.type, policyGen: head.gens.policy,
      rulesVer: head.rulesVer, state: 'fresh', counts: head.counts ?? {}, errorCode: null, builtAt: sql`now()`, updatedAt: sql`now()`,
    }).where(at);
    const scope = (t: typeof attrIdx | typeof entityIdx | typeof judgeRefs | typeof judgeGone) => and(eq(t.areaId, head.areaId), eq(t.ver, head.ver));
    for (const t of [attrIdx, entityIdx, judgeRefs, judgeGone] as const) await tx.delete(t).where(scope(t));
    const rb = rowBasis(head);
    if (attrs.length) await tx.insert(attrIdx).values(attrs.map((r) => ({ ...r, ...rb })));
    if (ents.length) await tx.insert(entityIdx).values(ents.map((r) => ({ ...r, ...rb })));
    if (refs.length) await tx.insert(judgeRefs).values(refs.map((r) => ({ areaId: head.areaId, ver: head.ver, ...r })));
    return { written: attrs.length + ents.length, skipped: removes.length, headMoved: true };
  }

  const [cur] = await tx.select().from(judgeHeads).where(at).for('update');
  if (!cur || cur.rulesVer !== head.rulesVer || !sameSrc(cur, head) || !notOlder(nb, cur)) return none;
  const ids = [...attrs.map((r) => r.itemId), ...ents.map((r) => r.itemId), ...removes];
  if (!ids.length) return none;
  // 지금 행 · 묘비의 기준 — 속성 · 엔터티 두 표(같은 안정 id가 두 표에 함께 있지는 않다) + 묘비
  const scopeIds = (t: typeof attrIdx | typeof entityIdx | typeof judgeGone) => and(eq(t.areaId, head.areaId), eq(t.ver, head.ver), inArray(t.itemId, ids));
  const pick = (t: typeof attrIdx | typeof entityIdx | typeof judgeGone) => ({ itemId: t.itemId, srcSeq: t.srcSeq, dictGen: t.dictGen, typeGen: t.typeGen, policyGen: t.policyGen });
  const existing = new Map<string, BasisValues>();
  const tombs = new Map<string, BasisValues>();
  for (const t of [attrIdx, entityIdx] as const) {
    for (const r of await tx.select(pick(t)).from(t).where(scopeIds(t)).for('update')) existing.set(r.itemId, { ...r, rulesVer: head.rulesVer });
  }
  for (const r of await tx.select(pick(judgeGone)).from(judgeGone).where(scopeIds(judgeGone)).for('update')) tombs.set(r.itemId, { ...r, rulesVer: head.rulesVer });
  const ok = (id: string) => {
    const e = existing.get(id) ?? tombs.get(id);
    return !e || newer(nb, e);
  };
  const wa = attrs.filter((r) => ok(r.itemId));
  const we = ents.filter((r) => ok(r.itemId));
  const wr = removes.filter((id) => ok(id));
  const touched = [...wa.map((r) => r.itemId), ...we.map((r) => r.itemId), ...wr];
  if (touched.length) {
    const del = (t: typeof attrIdx | typeof entityIdx | typeof judgeRefs | typeof judgeGone) =>
      tx.delete(t).where(and(eq(t.areaId, head.areaId), eq(t.ver, head.ver), inArray(t.itemId, touched)));
    for (const t of [attrIdx, entityIdx, judgeRefs, judgeGone] as const) await del(t);
    const rb = rowBasis(head);
    if (wa.length) await tx.insert(attrIdx).values(wa.map((r) => ({ ...r, ...rb })));
    if (we.length) await tx.insert(entityIdx).values(we.map((r) => ({ ...r, ...rb })));
    if (wr.length) await tx.insert(judgeGone).values(wr.map((itemId) => ({ itemId, ...rb })));
    const keep = new Set([...wa.map((r) => r.itemId), ...we.map((r) => r.itemId)]);
    const rr = refs.filter((r) => keep.has(r.itemId));
    if (rr.length) await tx.insert(judgeRefs).values(rr.map((r) => ({ areaId: head.areaId, ver: head.ver, ...r })));
  }
  const written = touched.length;
  return { written, skipped: total - written, headMoved: false };
}

export interface JudgeHeadPatch {
  /** 이 고침을 낸 작업의 기준(필수) — 머리 기준보다 오래되었거나 원본 · 규칙 판이 다르면 아무것도 고치지 않는다 */
  basis: JudgeBasisInput;
  state?: HeadState;
  /** failed일 때 필수(검사 judge_heads_error_ck) — 다른 상태로 바꾸면 비운다 */
  errorCode?: string | null;
  /** 반영 기준을 올리는 표시(state fresh · 생략)만 쓴다 — stale · failed · building에서는 무시(기존 집계 보존) */
  counts?: Record<string, number>;
  /** fresh로 올릴 때(state fresh · 생략) built_at을 지금으로 — 다른 상태에서는 무시(기존 구축 시각 보존) */
  built?: boolean;
}

/**
 * 머리 고치기 — 버전 행을 FOR SHARE로 잡아 유효 원본을 확인한 뒤(같은 트랜잭션 · 트랜잭션 안이면 저장점) 한 UPDATE 문으로 조건부: 머리와 같은 원본(종류 · 스냅샷 해시) ·
 * 같은 규칙 판이고 작업 기준(세 세대 · 작업본이면 원본 seq)이 머리 기준보다 오래되지 않을 때만 상태 · 오류 · counts · built_at을 함께 고친다(TP2501-04).
 * 반영 기준(세대 · 원본 seq)은 state가 fresh이거나 없을 때(영향 항목을 다 쓴 뒤)만 작업 기준으로 올린다 — stale · failed · building 표시는 상태만 바꾸고
 * 기준은 그대로 두어, 같은 기준의 full 재구축이 건너뛰어지지 않는다(TP2501-R1-01). counts · built도 같은 분기에서만 쓰고 그 밖의 상태에서는 무시한다.
 * 고쳤으면 true, 머리 없음 · 오래된 작업 · 원본 다름이면 false(아무것도 바꾸지 않음).
 * items 모드로 영향 항목을 다 쓴 뒤 세대를 올리거나, 세대가 오른 것을 본 worker가 stale · failed로 표시할 때 쓴다(그 작업 기준으로).
 */
export async function markJudgeHead(tx: JudgeDb, areaId: string, ver: number, patch: JudgeHeadPatch): Promise<boolean> {
  const b = patch.basis;
  // 반영 기준(세대 · 원본 seq)은 실제로 반영한 표시(fresh · 상태 없음 = 영향 항목을 다 쓴 뒤)만 올린다 — stale · failed · building 표시는 상태만(TP2501-R1-01)
  const raise = patch.state === undefined || patch.state === 'fresh';
  const set: Record<string, unknown> = { updatedAt: sql`now()` };
  if (raise) Object.assign(set, { dictGen: b.gens.dict, typeGen: b.gens.type, policyGen: b.gens.policy, srcSeq: b.srcKind === 'work' ? b.srcSeq : null });
  if (patch.state !== undefined) {
    set.state = patch.state;
    set.errorCode = patch.state === 'failed' ? (patch.errorCode ?? 'SERVER_INTERNAL') : null;
  }
  // 집계 · 구축 시각도 반영한 표시만 — stale · failed · building에 넘긴 counts · built는 무시한다(TP2501-R1-01 수정 3).
  // 거부(오류)하지 않는 이유: 세대가 오른 것을 본 worker의 stale · failed 표시가 남은 인자 때문에 실패하면 머리가 fresh로 남아 더 나쁘다.
  if (raise && patch.counts) set.counts = patch.counts;
  if (raise && patch.built) set.builtAt = sql`now()`;
  const h = judgeHeads;
  const seqOk = b.srcKind === 'work' ? sql`${h.srcSeq} <= ${b.srcSeq ?? -1}` : sql`true`;
  // 버전 행을 FOR SHARE로 잡고 유효 원본을 본 뒤 같은 트랜잭션에서 조건부 갱신(TP2501-04 — 잠금 없는 EXISTS는 동시에 커밋된 제출을 놓친다). 트랜잭션 안이면 저장점
  return tx.transaction(async (t) => {
    if (!(await validSource(t, areaId, ver, b))) return false;
    const r = await t.update(h).set(set).where(and(
      eq(h.areaId, areaId), eq(h.ver, ver), eq(h.srcKind, b.srcKind), sql`${h.snapHash} is not distinct from ${b.snapHash}`, eq(h.rulesVer, b.rulesVer),
      sql`${h.dictGen} <= ${b.gens.dict}`, sql`${h.typeGen} <= ${b.gens.type}`, sql`${h.policyGen} <= ${b.gens.policy}`, seqOk,
    )).returning({ areaId: h.areaId });
    return r.length > 0;
  });
}

const ITEM_REF_KINDS = ['word', 'term', 'domain', 'entity_term', 'code'] as const;
/** 정규식 특수문자 가리기(단어 이름을 글자 그대로 찾는다) */
const reEsc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, (c) => `\\${c}`);
/**
 * 분해와 무관한 판정 코드 — @neodb/rules stdJudge에서 저장된 표준 표시(extra s = ok · ex · na)로 정해져 decomposeName에 닿지 않는 행(OK · T-DONE · T-GONE · X-EX · X-NA).
 * 그 밖의 판정 행(T-HAVE okapply · T-WAIT req · T-COMB · T-SUS · W-* · P-RULE · E-NAME 등)은 분해 결과나 이름 조회에 기대므로 단어 바뀜의 영향 범위에 든다(TP2501-06).
 */
const NON_DECOMPOSE_CODES = ['OK', 'T-DONE', 'T-GONE', 'X-EX', 'X-NA'] as const;

/** 단어를 정규식 하나로 이을 수 있는 수 — 넘으면(큰 사전 신청) 이름의 부분 글자를 단어 표에서 찾는다. 1,000개면 수 초, 5,000개면 PostgreSQL이 거부한다(T-P3-114) */
const WORD_REGEX_MAX = 200;
/**
 * 대소문자를 접은 글자(대문자 → 소문자). 글자 하나씩(문맥 없는) 규칙 — JS toLowerCase는 Σ를 낱말 끝이면 ς, 아니면 σ로 내려
 * 조각과 전체 이름의 접기가 달라지므로 시그마 세 글자(σ · ς · Σ)는 모두 σ로 모은다(F-1125 · TP3114-01).
 */
const fold = (s: string) => s.toUpperCase().toLowerCase().replace(/ς/g, 'σ');
/** 접은 글자 → 그 글자로 접히는 BMP 글자들(한 글자로 접히는 것만) — 처음 쓸 때 한 번 만든다 */
let foldClasses: Map<string, string[]> | undefined;
function foldClassOf(f: string): readonly string[] {
  if (!foldClasses) {
    foldClasses = new Map();
    for (let cp = 0; cp <= 0xffff; cp++) {
      if (cp >= 0xd800 && cp <= 0xdfff) continue;
      const c = String.fromCharCode(cp);
      const k = fold(c);
      if (k === c || [...k].length !== 1) continue; // 대소문자 변형이 없거나 여러 글자로 접히는 글자(ß → ss 등)는 묶음에 넣지 않는다
      const l = foldClasses.get(k);
      if (l) l.push(c);
      else foldClasses.set(k, [c]);
    }
  }
  return foldClasses.get(f) ?? [];
}
/**
 * 이름 ~* 에 넣을 단어 정규식 — 글자마다 JS 접기(fold)로 같은 글자가 되는 변형을 묶음([οΟ] · [σςΣ] · [kKK])으로, 나머지는 글자 그대로(reEsc).
 * DB 로캘에 기대지 않는다(TP6G6B8-01): 개발 DB는 로캘 C라 ~*가 ASCII 밖 글자의 대소문자를 접지 않고, libc 로캘도 ς와 σ를 다르게 본다(F-1125).
 * 넓게 고르는 쪽은 다시 판정만 늘 뿐 안전하다. 여러 글자로 접히는 글자(ß ↔ ss)는 글자 그대로만.
 */
const wordRe = (w: string) => Array.from(w, (c) => {
  const f = fold(c);
  const vs = [...new Set([c, ...([...f].length === 1 ? [f, ...foldClassOf(f)] : [])])].sort();
  // 변형이 둘 이상인 글자는 대소문자가 있는 문자뿐이라 묶음 안 특수문자(] \ ^ -)가 들어오지 않는다
  return vs.length > 1 ? `[${vs.join('')}]` : reEsc(c);
}).join('');

/**
 * 단어 하나라도 품은 이름(T-P3-114) — 이름 ~* 단어(대소문자 무시 부분 문자열)와 같은 판정.
 * 이름마다 부분 글자를 단어 표(Set)에서 찾는다(이름 수 × 이름 길이² — 단어 수와 무관). 글자 그대로 품었으면 확정,
 * 대소문자를 접어야 같은 것은 PostgreSQL의 ~*에 다시 물어 확정한다(접는 규칙이 DB 로캘을 따르게). 2,000개마다 이벤트 루프에 양보한다.
 */
async function namesWithWord(db: JudgeDb, names: ReadonlySet<string>, words: readonly string[]): Promise<Set<string>> {
  const exact = new Set(words);
  const folded = new Map<string, string[]>();
  for (const w of words) {
    const f = fold(w);
    const l = folded.get(f);
    if (l) l.push(w);
    else folded.set(f, [w]);
  }
  const lens = (keys: Iterable<string>) => [...new Set(Array.from(keys, (k) => k.length))];
  const exactLens = lens(exact), foldedLens = lens(folded.keys());
  /** s의 부분 글자 중 표에 있는 것 */
  function* parts(s: string, sizes: readonly number[], has: (x: string) => boolean): Generator<string> {
    for (const n of sizes) for (let i = 0; i + n <= s.length; i++) {
      const x = s.slice(i, i + n);
      if (has(x)) yield x;
    }
  }
  const out = new Set<string>();
  const askName: string[] = [], askRe: string[] = [];
  let seen = 0;
  for (const name of names) {
    if (++seen % 2000 === 0) await new Promise((ok) => setImmediate(ok));
    if (!parts(name, exactLens, (x) => exact.has(x)).next().done) { out.add(name); continue; }
    for (const x of new Set(parts(fold(name), foldedLens, (p) => folded.has(p)))) for (const w of folded.get(x)!) { askName.push(name); askRe.push(wordRe(w)); }
  }
  if (askName.length) {
    const r = await db.execute<{ n: string }>(sql`select distinct n from unnest(${sql.param(askName)}::text[], ${sql.param(askRe)}::text[]) u(n, re) where n ~* re`);
    for (const x of r.rows) out.add(x.n);
  }
  return out;
}

/**
 * 바뀐 참조 → 영향 항목(역참조 색인).
 * - word · term · domain · entity_term · code (id: · name: 키) = judge_refs의 (ref_kind, ref_key) 색인.
 * - 같은 종류 * (사전 표 TRUNCATE — 트리거가 문장 단위로 남김) = 그 종류 키를 하나라도 건 모든 항목(TP2501-05).
 * - word name:<단어> = + 이름(속성 · 엔터티)에 그 단어를 부분 문자열로 품은 항목(TP2501-06 — 단어 추가 · 이름 바꿈은 최장 일치 분해를 바꿀 수 있는데,
 *   지금 분해로 나온 조각 키만으로는 걸리지 않는다). 판정 행 중 저장 표시로 정한 행(NON_DECOMPOSE_CODES)과 판정 행 없는 엔터티를 뺀 모든 행 — 이름 ~* 단어(대소문자 무시 · 넓게 고르는 쪽은 다시 판정만 늘 뿐 안전), 단어 여럿은 정규식 하나로 한 번에.
 * - type_map sys:<시스템> = 그 시스템 영역의 모든 속성(attr_idx — catalog.areas.system_code), type_map * = 모든 속성.
 * policy(*)는 전체 재판정이라 여기서 풀지 않는다(502가 머리 목록으로 재구축).
 */
export async function affectedItems(db: JudgeDb, refs: readonly { refKind: string; refKey: string }[]): Promise<Array<{ areaId: string; ver: number; itemId: string }>> {
  const isItem = (k: string): k is JudgeRefInput['refKind'] => (ITEM_REF_KINDS as readonly string[]).includes(k);
  const item = refs.filter((r) => isItem(r.refKind) && r.refKey !== '*');
  const allKinds = [...new Set(refs.filter((r) => isItem(r.refKind) && r.refKey === '*').map((r) => r.refKind as JudgeRefInput['refKind']))];
  const wordNames = [...new Set(refs.filter((r) => r.refKind === 'word' && r.refKey.startsWith('name:')).map((r) => r.refKey.slice(5)).filter((w) => w.length > 0))];
  const sys = refs.filter((r) => r.refKind === 'type_map');
  const out = new Map<string, { areaId: string; ver: number; itemId: string }>();
  const put = (r: { areaId: string; ver: number; itemId: string }) => out.set(`${r.areaId}|${r.ver}|${r.itemId}`, r);
  const sel = { areaId: judgeRefs.areaId, ver: judgeRefs.ver, itemId: judgeRefs.itemId };
  if (item.length) {
    // 배열 매개변수 두 개로(T-P3-114) — OR로 이으면 이름 3만 개에서 스택 깊이 · 매개변수 한도를 넘는다
    const cond = sql`(${judgeRefs.refKind}, ${judgeRefs.refKey}) in (select k, v from unnest(${sql.param(item.map((r) => r.refKind))}::text[], ${sql.param(item.map((r) => r.refKey))}::text[]) u(k, v))`;
    (await db.selectDistinct(sel).from(judgeRefs).where(cond)).forEach(put);
  }
  if (allKinds.length) (await db.selectDistinct(sel).from(judgeRefs).where(inArray(judgeRefs.refKind, allKinds))).forEach(put);
  if (wordNames.length > WORD_REGEX_MAX) {
    for (const t of ['attr_idx', 'entity_idx'] as const) {
      const rows = (await db.execute<{ area_id: string; ver: number; item_id: string; name: string }>(sql`
        select area_id, ver, item_id, name from ${sql.raw(`model.${t}`)} where code is not null and code <> all(${sql.param([...NON_DECOMPOSE_CODES])}::text[])`)).rows;
      const hit = await namesWithWord(db, new Set(rows.map((r) => r.name)), wordNames);
      for (const r of rows) if (hit.has(r.name)) put({ areaId: r.area_id, ver: Number(r.ver), itemId: r.item_id });
    }
  } else if (wordNames.length) {
    // 단어 여럿을 정규식 하나(대소문자 무시 ~*)로 — 행마다 한 번만 견준다(200개 ILIKE OR보다 빠름)
    const re = `(${wordNames.map(wordRe).join('|')})`;
    const fixed = sql.join(NON_DECOMPOSE_CODES.map((x) => sql`${x}`), sql`, `);
    for (const t of ['attr_idx', 'entity_idx'] as const) {
      const rows = await db.execute<{ area_id: string; ver: number; item_id: string }>(sql`
        select area_id, ver, item_id from ${sql.raw(`model.${t}`)} where code is not null and code not in (${fixed}) and name ~* ${re}`);
      for (const r of rows.rows) put({ areaId: r.area_id, ver: Number(r.ver), itemId: r.item_id });
    }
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
