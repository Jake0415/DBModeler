/**
 * 엑셀 일괄 판정 입력(T-P3-103) — rules classifyDictRow(s)의 ctx(DictBatchCtx)와 행 입력(DictRowInput)을 DB에서 채운다.
 * 보정 저장 · 계획 · 신청이 같은 함수로 다시 판정한다(07 E3 · §13.4 — 결재 재검사와 같은 checkItem). worker(T-P3-102) 판정과 같은 입력:
 * - 공통 검사 문맥 = dict loadCheckEnv(사전 · 결재 중 항목(docId 포함) · 정책 · 분류 · 그룹 · 타입), 정책 = 지금 검수 기준(rules-policy/policy-read)
 * - 짝지은 현재 항목(cur — ID 또는 이름+약어, rules pairDictRow) · 수정 예약(edits — dict.item_reservations res = edit, 문서 ID는 늘, 번호는 볼 수 있을 때만)
 * - 코드값: 코드 이름 → 사전 코드(길이 · 도메인 · 저장 값) · 버전 충돌 3방향 base = 그 버전을 바꾼 반영 항목의 before(appr.doc_items)
 * 사전 세대(dictRev) = model.judge_gens(kind dict).gen — 사전 표가 바뀌면 DB 트리거가 올린다.
 */
import { sql } from 'drizzle-orm';
import type { DbTx } from '@neodb/db';
import { canUserSeeDoc, checkCtxNarrower, classifyDictRow, domainNameOf, domainNamePrefix, pairDictRow, parseDomName, resumeMerged, type DictBatchCtx, type DictBatchKindR, type DictCodeMeta, type DictRowCurrent, type DictRowInput, type DictRowJudgement, type DictRowValuesR, type RulesCtx } from '@neodb/rules';
import { APPR_REVIEW_STEPS, POLICY_BASE_VER, type Actor, type CheckDictEntry, type CheckItem, type CheckPolicy, type CheckType } from '@neodb/domain';
import type { Db } from '../common/db.provider.js';
import { DOC_COLS, loadHist, toApprovalDoc, type DocRow } from '../approvals/approvals.sql.js';
import { hiddenCodeSystems } from '../dict/code-groups.js';
import { loadCheckEnv } from '../dict/dict-check.ctx.js';
import { loadCheckPolicy } from '../rules-policy/policy-read.js';
import { NO_CODE, hiddenCodeIds } from './dict-batch-visible.js';
import { schema } from '@neodb/db';
import { inArray } from 'drizzle-orm';

type Q = Db | DbTx;
const rowsOf = <T>(r: unknown) => (r as { rows: T[] }).rows;
/** 배열은 매개변수 하나로(TP3103-06 — 10만 행에서도 PostgreSQL 매개변수 한도 65,535를 넘지 않는다) */
const tarr = (xs: readonly string[]) => sql`${sql.param([...xs])}::text[]`;
const str = (v: unknown): string => (v === null || v === undefined ? '' : String(v));

/**
 * 기다리는 선행 문서 중 이미 끝난(검토 단계가 아닌) 문서 ID — 신청 ④-1(TP3114-03). 문서 ID 목록은 배열 매개변수 하나로 넘긴다
 * (F-1131: in 목록은 값마다 매개변수라 기다리는 문서가 65,535개를 넘으면 PostgreSQL 매개변수 한도에 걸렸다).
 * o.lock = 문서 행을 id 순서로 FOR SHARE(F-1131 남은 틈) — 확인한 상태가 신청 커밋까지 그대로다(전이는 문서 행 FOR UPDATE라 기다린다).
 *   결재 신청의 문서 잠금 자리(createDict o.docLock — §13.4 ④, 사전 행 · 세대보다 먼저)에서만 부른다.
 */
export async function endedWaitDocs(q: Q, ids: readonly string[], o: { lock?: boolean } = {}): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const D = schema.documents;
  if (o.lock) {
    const rows = await q.select({ id: D.id, step: D.step }).from(D).where(sql`${D.id} = any(${tarr(ids)})`).orderBy(D.id).for('share');
    const review = new Set<string>(APPR_REVIEW_STEPS);
    return new Set(rows.filter((d) => !review.has(d.step)).map((d) => d.id));
  }
  const rows = await q.select({ id: D.id }).from(D).where(sql`${D.id} = any(${tarr(ids)}) and ${D.step} <> all(${tarr(APPR_REVIEW_STEPS)})`);
  return new Set(rows.map((d) => d.id));
}

/** 지금 검수 기준 판 · 사전 세대 — 토큰 · 낡은 제출 판정(domain dictBatchStale)의 입력 */
export async function currentBasis(q: Q, o: { lock?: boolean } = {}): Promise<{ checkVer: number; dictRev: number }> {
  // lock = 세대 행을 공유 잠금으로(0016 정의자 함수 — 앱 계정은 FOR SHARE를 직접 걸 수 없다). 신청 트랜잭션이 커밋할 때까지 사전 반영의 세대 올리기가 기다린다
  // 잠금은 세대 행 전부라 새 검수 기준 저장(판정 세대 policy를 올림)도 기다린다 — 판은 잠근 뒤의 새 문장으로 읽는다
  if (o.lock) await q.execute(sql`select kind from model.judge_gens_share()`);
  // 판과 세대를 한 문장(한 스냅샷)에서
  const [g] = rowsOf<{ gen: string | null; ver: number | null }>(await q.execute(sql`select (select gen from model.judge_gens where kind = 'dict') as gen, (select max(ver) from policy.rule_policies) as ver`));
  return { checkVer: Number(g?.ver ?? POLICY_BASE_VER), dictRev: Number(g?.gen ?? 0) };
}

/** 도메인 이름 후보 — 정책의 소수점 기호로 만든 이름, 다르면 쉼표로 만든 이름도(이미 있는 항목은 옛 기호 이름일 수 있다) */
const domainNames = (v: DictRowValuesR, pol: CheckPolicy | undefined): string[] => [...new Set([domainNameOf(v, pol), domainNameOf(v)])];
/** 행의 도메인 이름 — rules classifyDictRow(rowDomainName)가 정하는 이름과 같다: 이미 있는 항목이 허용 소수점 기호(',' · '_') 중 하나로 만든 같은 이름이면 그대로(F-1140 · TP6G6B67-01) */
const domainRowName = (x: DictRowInput, pol: CheckPolicy | undefined): string => {
  const cur = x.cur?.values.name;
  const kept = cur !== undefined && ([',', '_'] as const).some((s) => cur === domainNameOf(x.values, { naming: { scaleSep: s } as CheckPolicy['naming'] }));
  return kept ? cur : domainNameOf(x.values, pol);
};

/**
 * 사전 세대 gen 뒤에 바뀐 항목(TP3103-R1-04 — 409 rows의 ‘검증 시점 버전’ 비교). 묶음 행에는 검증 때 현재 버전 칸이 없으므로, 사전 표 트리거(0013 judge_touch)가
 * 세대마다 남기는 바뀐 항목 기록(model.judge_dirty — id:<항목 ID> · 이름 키)으로 검증 세대 뒤 버전이 바뀐 항목을 찾는다.
 * 돌려주는 것: 바뀐 항목 ID · 바뀐 이름(넘긴 이름 중). 기록이 정리돼(worker judge 스캔이 투영 워터마크 이하를 지운다) gen 뒤를 다 볼 수 없거나
 * 전체 표시(*)가 있으면 null — 부르는 쪽은 모든 행을 바뀐 것으로 본다(보수적으로).
 * 보존 확인(세대 · 가장 이른 기록)과 바뀐 키를 한 SQL 문(= 한 스냅샷)으로 읽는다(TP3103-R2-03): 문장을 나누면 그 사이에 정리가 커밋될 때
 * ‘기록이 남았다’고 판단한 뒤 빈 결과를 돌려준다(바뀐 행 · 빠짐 행이 409 rows에서 빠진다).
 */
export async function changedSince(q: Q, kind: DictBatchKindR, gen: number, ids: readonly string[], names: readonly string[]): Promise<{ ids: Set<string>; names: Set<string> } | null> {
  const [m] = rowsOf<{ lo: string | null; cur: string | null; star: boolean; ids: string[] | null; names: string[] | null }>(await q.execute(sql`
    with d as (select ref_key from model.judge_dirty where kind = 'dict' and ref_kind = ${kind} and gen > ${gen})
    select (select min(gen) from model.judge_dirty where kind = 'dict') as lo, (select gen from model.judge_gens where kind = 'dict') as cur,
      exists (select 1 from d where ref_key = '*') as star,
      array(select distinct substr(d.ref_key, 4) from d where d.ref_key = any(${tarr(ids.map((i) => `id:${i}`))})) as ids,
      array(select n.x from unnest(${tarr(names)}) as n(x) where model.judge_name_key(n.x) in (select ref_key from d)) as names`));
  if (Number(m?.cur ?? 0) <= gen) return { ids: new Set(), names: new Set() };
  if (m?.lo == null || Number(m.lo) > gen + 1 || m.star) return null;
  return { ids: new Set(m.ids ?? []), names: new Set(m.names ?? []) };
}

/** 판정에 넘길 저장 행 — dict_batch_rows에서 읽은 칸 */
export interface StoredRow {
  n: number; r: number | null; itemId: string | null; itemVer: number | null; values: DictRowValuesR;
  st: string; rule: string | null; bad: string | null; why: string; pick: number | null; choice: 'keep' | 'file' | 'unuse' | null; unuseWhy: string | null;
  /** 행의 three 칸 그대로 — 앞 판정의 자동 병합 기록(rules resumeMerged, TP3111-01) */
  three?: unknown;
  /** 새 항목으로 바꾼 행(rules dictRowNewItem — TP4002b-02) — 이름 + 약어로 다시 짝짓지 않는다 */
  newItem?: boolean;
  /** 도메인 영문약어명이 자동 계산 값(rules DictRowInput.abbrAuto — 보정 기록 표시로 정한다, TP4002b-03 · R03) */
  abbrAuto?: boolean;
  /** 도메인명을 다시 계산하지 않고 지금 값으로 판정(rules DictRowInput.keepName — 수정 제안 적용의 실행 취소, F-1390) */
  keepName?: boolean;
  /** 도메인명을 적힌 값 그대로 판정(rules DictRowInput.nameAsIs — TP4002c-01: 계산 값과 다르면 D-NAMERULE). 구성 칸을 싣는 편집만 끈다 */
  nameAsIs?: boolean;
  /** 같이 신청하는 다른 행의 검사 항목(rules DictRowInput.peers — 재검사 막힌 행 다시 판정, TP4002b-01) */
  peers?: DictRowInput['peers'];
}


/**
 * 도메인 지금 값 — 이름을 분류 · 타입 · 길이 · 소수점으로(rules parseDomName — 엑셀 칸과 같은 모양). worker(T-P3-102 dict-batch-ctx domainValues)와 같은 식이라
 * API 재판정과 worker 판정이 같은 비교 값을 쓴다(TP3103-09).
 */
export const domainValues = (name: string, desc: string, types: readonly CheckType[]): DictRowValuesR => {
  const p = parseDomName(name, types);
  return { name, dg: p?.cls ?? '', type: p?.ab ?? '', len: p?.len ?? '', scale: p?.sc ?? '', desc };
};

/** 종류별 현재 사전 행 → 비교 칸 값 */
export async function loadCurrent(q: Q, kind: DictBatchKindR, ids: readonly string[], names: readonly string[], types: readonly CheckType[]): Promise<Array<DictRowCurrent & { name: string; abbr: string; status: string }>> {
  if (!ids.length && !names.length) return [];
  const where = sql`(t.id = any(${tarr(ids)}) or t.name = any(${tarr(names)}))`;
  type R = { id: string; ver: number; name: string; abbr: string; status: string; eng?: string; description?: string; dom?: string | null };
  const q1 = kind === 'word' ? sql`select t.id, t.ver, t.name, t.abbr, t.status, t.eng, t.description from dict.words t where ${where}`
    : kind === 'domain' ? sql`select t.id, t.ver, t.name, t.abbr, t.status, t.description from dict.domains t where ${where}`
      : kind === 'term' ? sql`select t.id, t.ver, t.name, t.abbr, t.status, t.description, m.name as dom from dict.terms t left join dict.domains m on m.id = t.domain_id where ${where}`
        : sql`select t.id, t.ver, t.name, t.abbr, t.status from dict.codes t where ${where}`;
  return rowsOf<R>(await q.execute(q1)).map((r) => {
    const v: DictRowValuesR = kind === 'word' ? { name: r.name, abbr: r.abbr, eng: str(r.eng), desc: str(r.description) }
      : kind === 'domain' ? domainValues(r.name, str(r.description), types)
        : kind === 'term' ? { name: r.name, abbr: r.abbr, dom: str(r.dom), desc: str(r.description) }
          : { grp: r.name };
    return { id: r.id, ver: Number(r.ver), values: v, name: r.name, abbr: r.abbr, status: r.status };
  });
}

/**
 * 코드 이름 → 사전 코드(코드값 파일 판정 — 길이 · 도메인 · 저장 값). id · ver는 결재 항목(코드 변경)에 쓴다.
 * 저장 값은 사용 중인 값만(worker와 같은 갈래 — 미사용 값은 판정 · 신청 목록에 넣지 않는다, TP3103-02). parents = 저장 값의 상위 코드값(신청 목록 병합 때 보존).
 */
async function loadCodes(q: Q, grps: readonly string[], hide: readonly string[]): Promise<{ codes: Record<string, DictCodeMeta>; ids: Record<string, { id: string; ver: number }>; parents: Record<string, Record<string, string | null>>; kept: KeptParents; retired: RetiredVals }> {
  const codes: Record<string, DictCodeMeta> = {};
  const ids: Record<string, { id: string; ver: number }> = {};
  const parents: Record<string, Record<string, string | null>> = {};
  const kept: Record<string, KeptParent[]> = {};
  const retired = new Map<string, Map<string, string>>();
  if (!grps.length) return { codes, ids, parents, kept, retired };
  const cs = rowsOf<{ id: string; ver: number; name: string; dom: string | null; len: number | null; data_type: string | null; allowed: string | null; own_type: string | null; own_length: number | null }>(await q.execute(
    sql`select c.id, c.ver, c.name, c.own_type, c.own_length, m.name as dom, m.length as len, m.data_type, m.allowed from dict.codes c left join dict.domains m on m.id = c.domain_id where c.name = any(${tarr(grps)}) and c.status = 'active' and not (c.scope = 'system' and c.target_system = any(${tarr(hide)})) order by c.id`));
  // 미사용 값도 읽는다(TP3103-R1-02) — 판정 저장 값(vals)에는 사용 중인 값만, 미사용 값은 retired로 따로(judgeBatchRows가 신규로 두지 않는다)
  const vals = cs.length
    ? rowsOf<{ code_id: string; value: string; meaning: string; sort: number; parent_value: string | null; status: string }>(await q.execute(
      sql`select code_id, value, meaning, sort, parent_value, status from dict.code_values where code_id = any(${tarr(cs.map((c) => c.id))}) order by code_id, sort, value`))
    : [];
  const byCode = new Map<string, typeof vals>();
  for (const v of vals) { const a = byCode.get(v.code_id) ?? []; a.push(v); byCode.set(v.code_id, a); }
  for (const c of cs) {
    if (codes[c.name]) continue;
    const all = byCode.get(c.id) ?? [];
    const vs = all.filter((v) => v.status === 'active');
    codes[c.name] = { id: c.id, len: c.len ?? null, ...(c.dom ? { dom: c.dom, dataType: c.data_type ?? '', allowed: c.allowed ?? '' } : {}), ownType: c.own_type, ownLength: c.own_length, vals: vs.map((v) => ({ v: v.value, nm: v.meaning, ord: Number(v.sort) })) };
    ids[c.name] = { id: c.id, ver: Number(c.ver) };
    parents[c.name] = Object.fromEntries(vs.map((v) => [v.value, v.parent_value ?? null]));
    const off = all.filter((v) => v.status !== 'active');
    if (off.length) retired.set(c.name, new Map(off.map((v) => [v.value, v.meaning])));
    kept[c.name] = keptParents(vs, off);
  }
  return { codes, ids, parents, kept, retired };
}

/** 사용 중 값의 상위(그 위까지) 중 미사용 값 — 신청 목록에 미사용 그대로 남긴다(빠지면 ‘상위 값이 목록에 없음’으로 막힌다, T-P3-902 수정 1) */
export interface KeptParent { value: string; meaning: string; sort: number; parentValue: string | null }
export type KeptParents = Readonly<Record<string, readonly KeptParent[]>>;
function keptParents(live: ReadonlyArray<{ parent_value: string | null }>, off: ReadonlyArray<{ value: string; meaning: string; sort: number; parent_value: string | null }>): KeptParent[] {
  const byValue = new Map(off.map((v) => [v.value, v]));
  const out = new Map<string, KeptParent>();
  for (const x of live) {
    for (let v = byValue.get(x.parent_value ?? ''); v && !out.has(v.value); v = byValue.get(v.parent_value ?? '')) {
      out.set(v.value, { value: v.value, meaning: v.meaning, sort: Number(v.sort), parentValue: v.parent_value ?? null });
    }
  }
  return [...out.values()];
}

/** 코드 이름 → 미사용 코드값(값 → 코드값명) */
export type RetiredVals = ReadonlyMap<string, ReadonlyMap<string, string>>;

/**
 * 행 판정(rules classifyDictRows) + 미사용 코드값(TP3103-R1-02 · 07 §7.2 — 명시적 재활성화만). 옛 파일에 남은 미사용 값은 rules가 저장 값에서 못 찾아
 * 신규로 판정하고, 신청되면 반영(apply codeValues)이 다시 사용 중으로 바꾼다. 그래서 그런 행은 신청 대상에서 뺀다: 코드값명이 같으면 동일(바뀐 것 없음),
 * 다르면 오류(코드값 칸 — 미사용 값은 다시 쓰려면 사전에서 재활성화). 이미 오류(길이 · 중복 등)인 행은 그대로.
 */
export function judgeBatchRows(inputs: readonly DictRowInput[], ctx: DictBatchCtx, retired: RetiredVals = new Map()): DictRowJudgement[] {
  const it = judgeRowsNarrow(inputs, ctx);
  let x = it.next();
  while (!x.done) x = it.next();
  return withRetired(inputs, x.value, retired);
}
/** 미사용 코드값 갈래 — judgeBatchRows 주석 */
function withRetired(inputs: readonly DictRowInput[], js: DictRowJudgement[], retired: RetiredVals): DictRowJudgement[] {
  if (!retired.size) return js;
  return js.map((j, i) => {
    const x = inputs[i]!;
    if (x.kind !== 'code' || j.st === 'err') return j;
    const nm = retired.get((x.values.grp ?? '').trim())?.get((x.values.v ?? '').trim());
    if (nm === undefined) return j;
    const base = { ...j, old: null, three: null, cands: null, probs: null, warn: null, waitDoc: null, doc: null, word: null };
    return nm === (x.values.nm ?? '')
      ? { ...base, st: 'same', rule: null, bad: null, why: '미사용 코드값 — 바뀐 것 없음(신청하지 않음, 다시 쓰려면 사전에서 재활성화)' }
      : { ...base, st: 'err', rule: 'X-CHECK', bad: 'v', why: `미사용 코드값 '${(x.values.v ?? '').trim()}' — 다시 쓰려면 사전에서 재활성화한 뒤 고치세요` };
  });
}

/** judgeBatchRows와 같은 결과 — 묶음이 클 때(계획 · 신청의 전체 재판정) 50ms마다 이벤트 루프에 양보한다(T-P3-114) */
export async function judgeBatchRowsYielding(inputs: readonly DictRowInput[], ctx: DictBatchCtx, retired: RetiredVals = new Map()): Promise<DictRowJudgement[]> {
  const it = judgeRowsNarrow(inputs, ctx);
  let t = performance.now();
  for (;;) {
    const x = it.next();
    if (x.done) return withRetired(inputs, x.value, retired);
    if (performance.now() - t > 50) {
      await new Promise((ok) => setImmediate(ok));
      t = performance.now();
    }
  }
}

/**
 * rules classifyDictRows와 같은 판정을 한 행씩(T-P3-114) — 다른 점은 행마다 그 행이 볼 사전 · 결재 중 항목만 넘기는 것뿐(rules checkCtxNarrower).
 * 전체를 넘기면 행 수 × (사전 + 결재 중 항목)이라, 3만 행 문서가 결재 중일 때 다음 3만 행 판정이 몇 분 동안 API를 멈춘다.
 * 파일 안 겹침(X-DUPID · X-NAMEDUP · CV-DUP)은 classifyDictRows와 같은 순서 · 같은 문구 — dict-batch-judge.test.ts가 결과를 견준다.
 */
function* judgeRowsNarrow(inputs: readonly DictRowInput[], ctx: DictBatchCtx): Generator<void, DictRowJudgement[]> {
  const narrow = checkCtxNarrower({ dict: ctx.dict, open: ctx.open ?? [] });
  const at = new Map(ctx.dict.map((x, i) => [x, i] as const)), openAt = new Map((ctx.open ?? []).map((x, i) => [x, i] as const));
  const merge = <T>(lists: readonly T[][], pos: ReadonlyMap<T, number>): T[] => [...new Set(lists.flat())].sort((a, b) => pos.get(a)! - pos.get(b)!);
  const rowCtx = (x: DictRowInput): DictBatchCtx => {
    if (x.kind === 'code') return ctx;
    // 3방향 병합은 칸마다 파일 · 지금 · 기준본 값 중 하나를 고르므로 세 값의 후보를 합친다.
    // 도메인은 계산 이름과 저장된 이름이 다를 수 있어(금액N15,2 ↔ 금액N15_2) 둘 다 본다 — 병합하면 저장된 이름이 검사 이름이 된다(TP3114-02)
    const namesOf = (v: DictRowValuesR) => (x.kind === 'domain' ? [...new Set([...domainNames(v, ctx.policy), v.name ?? ''])] : [v.name ?? '']);
    const ns = [x.values, ...(x.cur ? [x.cur.values] : []), ...(x.base ? [x.base] : [])]
      .flatMap((v) => namesOf(v).map((name) => narrow({ kind: x.kind, name, abbr: v.abbr, dom: v.dom })))
      // 도메인 영문약어명 = 분류(도메인 그룹) 단어 약어 + 끝(rules classifyDictRow — F-1351) — 분류 단어도 본다(worker DictIndex와 같은 범위)
      .concat(x.kind === 'domain' && (x.values.dg ?? '').trim() ? [narrow({ kind: 'word', name: (x.values.dg ?? '').trim() })] : [])
      // 적힌 도메인명의 분류 단어(TP4002c-01 — 이름이 계산 값과 다르면 약어를 그 단어로, rules domainNamePrefix)
      .concat(x.kind === 'domain' && domainNamePrefix((x.values.name ?? '').trim(), x.values, ctx.policy) ? [narrow({ kind: 'word', name: domainNamePrefix((x.values.name ?? '').trim(), x.values, ctx.policy) })] : []);
    return ns.length === 1 ? { ...ctx, dict: ns[0]!.dict, open: ns[0]!.open } : { ...ctx, dict: merge(ns.map((n) => n.dict), at), open: merge(ns.map((n) => n.open), openAt) };
  };
  const twins = new Map<string, { first: DictRowInput; second: DictRowInput | null }>();
  for (const x of inputs) {
    if (!x.itemId) continue;
    const t = twins.get(x.itemId);
    if (!t) twins.set(x.itemId, { first: x, second: null });
    else if (!t.second) t.second = x;
  }
  const names = new Set<string>();
  const codeSeen = new Map<string, { r: number | null; nm: string }>();
  const out: DictRowJudgement[] = [];
  for (const x of inputs) {
    const t = x.itemId ? twins.get(x.itemId)! : null;
    let fileRule = x.fileRule ?? null;
    if (!fileRule && t?.second) fileRule = { rule: 'X-DUPID', bad: 'id', why: `같은 항목 ID(${x.itemId})가 ${(t.first === x ? t.second : t.first).r ?? '—'}행에도 있음 — 행 복사?` };
    if (x.kind === 'code') {
      const key = `${(x.values.grp ?? '').trim()}\u0000${(x.values.v ?? '').trim()}`;
      const j = classifyDictRow({ ...x, fileRule }, ctx, codeSeen.get(key) ?? null);
      if (j.st !== 'err') codeSeen.set(key, { r: x.r, nm: x.values.nm ?? '' });
      out.push(j);
    } else {
      const nameKey = (x.kind === 'domain' ? domainRowName(x, ctx.policy) : (x.values.name ?? '')).trim();
      if (!fileRule && !x.cur && nameKey && names.has(nameKey)) {
        out.push(classifyDictRow({ ...x, fileRule: { rule: 'X-NAMEDUP', bad: 'name', why: '같이 작성 중인 행과 이름이 겹침' } }, ctx));
      } else {
        const j = classifyDictRow({ ...x, fileRule }, rowCtx(x));
        if (nameKey && j.st !== 'err') names.add(nameKey);
        out.push(j);
      }
    }
    yield;
  }
  return out;
}

/** 저장 행마다 짝지은 사전 항목 — rules pairDictRow에 같은 ID(ID가 있으면) 또는 같은 이름의 항목만 넘긴다(행 수 × 항목 수로 훑지 않게, T-P3-114) */
export function pairRows(kind: DictBatchKindR, rows: ReadonlyArray<{ itemId: string | null; values: DictRowValuesR; newItem?: boolean }>, entries: readonly CheckDictEntry[], pol?: CheckPolicy): Array<CheckDictEntry | null> {
  const byId = new Map<string, CheckDictEntry[]>(), byName = new Map<string, CheckDictEntry[]>();
  const put = (m: Map<string, CheckDictEntry[]>, k: string, e: CheckDictEntry) => { const l = m.get(k); if (l) l.push(e); else m.set(k, [e]); };
  for (const e of entries) { put(byId, e.id, e); put(byName, e.name, e); }
  return rows.map((r) => {
    if (r.itemId) return pairDictRow({ kind, itemId: r.itemId, values: r.values }, byId.get(r.itemId) ?? []).entry;
    // 새 항목으로 바꾼 행(TP4002b-02 · BH-excel-import-087) — 지운 ID를 이름 + 약어로 되붙이지 않는다
    if (r.newItem) return null;
    for (const name of pairNames(kind, r.values, pol)) {
      const hit = pairDictRow({ kind, itemId: null, values: kind === 'domain' ? { ...r.values, name } : r.values }, byName.get(name) ?? []).entry;
      if (hit) return hit;
    }
    return null;
  });
}

/** 같은 항목 ID의 수정 예약(TP3101-01) — 자기 문서(excludeDocId)는 뺀다. 번호는 실행자가 그 문서를 볼 수 있을 때만 */
async function loadEdits(q: Q, me: Actor, rctx: RulesCtx, kind: DictBatchKindR, ids: readonly string[], excludeDocId?: string): Promise<Record<string, { docId: string; doc: string | null }>> {
  if (!ids.length) return {};
  const rs = rowsOf<{ item_id: string; doc_id: string }>(await q.execute(
    sql`select item_id, doc_id from dict.item_reservations where res = 'edit' and kind = ${kind} and item_id = any(${tarr(ids)})`)).filter((r) => r.doc_id !== excludeDocId);
  if (!rs.length) return {};
  const docIds = [...new Set(rs.map((r) => r.doc_id))];
  const D = schema.documents;
  const docs = (await q.select(DOC_COLS).from(D).where(inArray(D.id, docIds))) as DocRow[];
  const hist = await loadHist(q, docIds);
  const seen = new Map(docs.map((d) => [d.id, canUserSeeDoc(rctx, me, toApprovalDoc(d, hist.get(d.id) ?? []))]));
  return Object.fromEntries(rs.map((r) => [r.item_id, { docId: r.doc_id, doc: seen.get(r.doc_id) ? r.doc_id : null }]));
}

/**
 * 버전 충돌 base(TP3103-01) — 기준본 버전(파일 숨김 열 itemVer)의 값. 반영 이력(appr.doc_items applied)에서 반영 직전 값 before의 ver가 기준본 버전인 항목을 찾는다
 * (반영 뒤 item_ver는 새 버전이라 그 칸으로는 찾지 않는다). 비교 칸을 모두 before에서 복원한다 — 단어 이름 · 약어 · 영문명 · 설명, 도메인 이름에서 계산한 칸 · 설명,
 * 용어 이름 · 약어 · 도메인(before.domainId → 기준본 시점 이름, TP3103-R1-01) · 설명. 이력이 없으면 base 없음(3방향 병합을 하지 않는다).
 */
async function loadBases(q: Q, kind: DictBatchKindR, want: ReadonlyArray<{ id: string; ver: number }>, types: readonly CheckType[], baselineId: string | null): Promise<Map<string, DictRowValuesR>> {
  const out = new Map<string, DictRowValuesR>();
  if (!want.length || kind === 'code') return out;
  // 용어의 도메인 이름 기준값 = 내려받을 때 파일에 쓴 값(TP3103-R3-01 · D-101 — 07 §E2 칸 단위 병합). 기준본 기록의 scope.domNames
  // { 도메인 ID: 파일의 도메인 칸 }을 기준본 버전의 before.domainId로 찾는다. 이력에서 다시 만들지 않는다(내려받기 시각 기록과 행 조회 사이의 개명 ·
  // 이름 재사용에도 파일 값과 같다). 맵에 그 도메인이 없으면(파일 행과 맞지 않는 버전) 기준값 없음 — 3방향 병합을 하지 않는다.
  const domNames = kind === 'term' && baselineId ? await loadDomNames(q, baselineId) : null;
  // 맵 없는 옛 기준본(D-101 전 기록)만 이력 방식(TP3103-R1-01 · R2-01): 기준본 시각 뒤 처음 반영된 그 도메인 변경의 before.name(= 그 시각 이름),
  // 그 뒤 도메인 변경이 없으면 지금 이름. 기준본 시각 = 내려받기 기록(intake.dict_baselines.at).
  // 기준본 기록이 없는 묶음(숨김 열 기준본 없음)만 용어 변경 반영 직전(그 문서의 도메인 before 먼저)으로 본다.
  const after = baselineId
    ? sql`dd.done_at > (select bl.at from intake.dict_baselines bl where bl.id = ${baselineId})`
    : sql`(di.doc_id = i.doc_id or dd.done_at > td.done_at)`;
  const order = baselineId ? sql`dd.done_at, di.doc_id` : sql`(di.doc_id = i.doc_id) desc, dd.done_at, di.doc_id`;
  const histDom = sql`coalesce(
          (select di.before->>'name' from appr.doc_items di join appr.documents dd on dd.id = di.doc_id
            where di.kind = 'domain' and di.item_id = i.before->>'domainId' and di.status = 'applied' and di.before is not null and ${after}
            order by ${order} limit 1),
          (select d.name from dict.domains d where d.id = i.before->>'domainId'))`;
  const rs = rowsOf<{ item_id: string; bver: number; before: Record<string, unknown>; name: string; abbr: string; dom: string | null }>(await q.execute(
    sql`select i.item_id, (i.before->>'ver')::int as bver, i.before, i.name, i.abbr, ${domNames ? sql`null::text` : histDom} as dom
      from appr.doc_items i join appr.documents td on td.id = i.doc_id
        join unnest(${tarr(want.map((w) => w.id))}, ${sql.param(want.map((w) => w.ver))}::int[]) as w(id, ver)
        on i.item_id = w.id and (i.before->>'ver')::int = w.ver
      where i.kind = ${kind} and i.status = 'applied' and i.before is not null`));
  for (const g of rs) {
    const b = g.before;
    const name = str(b.name) || g.name;
    let dom = g.dom ?? '';
    if (domNames) {
      const did = str(b.domainId);
      if (did && !Object.hasOwn(domNames, did)) continue;
      dom = did ? domNames[did]! : '';
    }
    const v: DictRowValuesR = kind === 'word' ? { name, abbr: str(b.abbr) || g.abbr, eng: str(b.eng), desc: str(b.description) }
      : kind === 'domain' ? domainValues(name, str(b.description), types)
        : { name, abbr: str(b.abbr) || g.abbr, dom, desc: str(b.description) };
    out.set(`${g.item_id}:${Number(g.bver)}`, v);
  }
  return out;
}

/** 기준본 기록의 용어 도메인 이름 맵(scope.domNames — 내려받을 때 파일에 쓴 값, D-101). 없으면(옛 기준본) null */
async function loadDomNames(q: Q, baselineId: string): Promise<Record<string, string> | null> {
  const [r] = rowsOf<{ m: unknown }>(await q.execute(sql`select scope->'domNames' as m from intake.dict_baselines where id = ${baselineId}`));
  const m = r?.m;
  if (!m || typeof m !== 'object' || Array.isArray(m)) return null;
  return Object.fromEntries(Object.entries(m as Record<string, unknown>).filter((e): e is [string, string] => typeof e[1] === 'string'));
}

/** 이름(짝짓기 · 이름 검사) — 도메인은 계산 이름(소수점 기호 = 정책), 코드는 코드 이름 */
export const rowName = (kind: DictBatchKindR, v: DictRowValuesR, pol?: CheckPolicy): string => ((kind === 'code' ? v.grp : kind === 'domain' ? (v.name || domainNameOf(v, pol)) : v.name) ?? '').trim();
/** 짝지을 이름 후보 — 도메인은 정책 이름 · 쉼표 이름 순 */
/** 적힌 도메인명이 계산 값과 다를 수 있어(TP4002c-01 — 적힌 이름 그대로 판정) 계산 이름도 뒤에 본다 — 구성 칸 편집 · 수정 제안이 계산 이름으로 판정할 때 그 이름의 지금 항목 · 결재 중 항목을 읽는다 */
const pairNames = (kind: DictBatchKindR, v: DictRowValuesR, pol?: CheckPolicy): string[] => (kind === 'domain'
  ? [...new Set([...(v.name?.trim() ? [v.name.trim()] : []), ...domainNames(v, pol).map((n) => n.trim())])]
  : [rowName(kind, v, pol)]);

/**
 * 판정 ctx + 행 입력. rows = 다시 판정할 저장 행(파일에서 빠짐 행은 빼고 넘긴다 — 기준본 비교는 하지 않는다).
 * fileRule: 저장 행의 대표 규칙이 파일 규칙(X-ZERO · X-DUPID)이고 그 칸을 고치지 않았으면 그대로 남는다(changed = 이번에 바꾼 칸).
 */
export async function loadBatchJudge(
  q: Q, me: Actor, rctx: RulesCtx, kind: DictBatchKindR, rows: readonly StoredRow[],
  /** by = 묶음 주인(없으면 me) — 코드는 주인과 보는 사람이 지금 둘 다 볼 수 있는 것만 읽는다(R-28: 못 보는 전용 코드는 없는 코드와 같다) */
  o: { by?: string; excludeDocId?: string; changed?: ReadonlyMap<number, ReadonlySet<string>>; extraIds?: readonly string[]; baselineId?: string | null;
    /** 묶음 ID — 묶음의 일부 행만 다시 판정할 때(칸 고치기) 다른 행의 코드값도 코드의 fileVals에 넣는다 */
    fileOf?: string } = {},
): Promise<{ ctx: DictBatchCtx; inputs: DictRowInput[]; codeIds: Record<string, { id: string; ver: number }>; codeParents: Record<string, Record<string, string | null>>; codeKept: KeptParents; retired: RetiredVals; cur: Map<string, DictRowCurrent> }> {
  const pol = await loadCheckPolicy(q);
  const checks: CheckItem[] = rows.flatMap((r) => [r.values].flatMap((v) => pairNames(kind, v, pol).map((name): CheckItem => ({ kind, name, abbr: (v.abbr ?? '').trim() }))));
  const env = await loadCheckEnv(q, me, rctx, checks, undefined, pol);
  const ids = [...new Set([...rows.map((r) => r.itemId).filter((x): x is string => !!x), ...(o.extraIds ?? [])])];
  const names = [...new Set(rows.filter((r) => !r.itemId).flatMap((r) => pairNames(kind, r.values, pol)).filter(Boolean))];
  const curRows = kind === 'code' ? [] : await loadCurrent(q, kind, ids, names, env.ctx.types ?? []);
  const entries: CheckDictEntry[] = curRows.map((c) => ({ id: c.id, kind, name: c.name, abbr: c.abbr, ver: c.ver, status: c.status as 'active' | 'retired' }));
  const curById = new Map(curRows.map((c) => [c.id, { id: c.id, ver: c.ver, values: c.values } satisfies DictRowCurrent]));
  const owner = o.by && o.by !== me.id ? rctx.users.find((u) => u.id === o.by) : me;
  const hide = kind === 'code' ? [...new Set([...(await hiddenCodeSystems(q, rctx, me)), ...(owner === me ? [] : await hiddenCodeSystems(q, rctx, owner))])] : [];
  const hidden = await hiddenCodeIds(q, hide, rows.map((r) => r.itemId));
  const { codes, ids: codeIds, parents: codeParents, kept: codeKept, retired } = kind === 'code'
    ? await loadCodes(q, [...new Set(rows.map((r) => (r.values.grp ?? '').trim()).filter(Boolean))], hide)
    : { codes: {}, ids: {}, parents: {}, kept: {}, retired: new Map() as RetiredVals };
  // (fileOf = 묶음 ID면) 묶음의 다른 행(파일에서 빠짐 행 빼고) — 코드값 fileVals에 넣는다(아래, 판정 입력을 만든 뒤)
  const fileRows = kind === 'code' && o.fileOf && Object.keys(codes).length
    ? rowsOf<{ n: number; grp: string | null; v: string | null; nm: string | null; rule: string | null; bad: string | null; why: string | null; item_id: string | null }>(await q.execute(sql`select n, grp, v, nm, rule, bad, why, item_id
        from intake.dict_batch_rows where batch_id = ${o.fileOf} and st not in ('missing', 'out') and n <> all(${sql.param(rows.map((r) => r.n))}::int[]) and grp = any(${tarr(Object.keys(codes))})`))
    : [];
  const hiddenFile = fileRows.length ? await hiddenCodeIds(q, hide, fileRows.map((x) => x.item_id)) : new Set<string>();
  const edits = await loadEdits(q, me, rctx, kind, [...curById.keys()], o.excludeDocId);
  const paired = kind === 'code' ? rows.map(() => null) : pairRows(kind, rows, entries, pol);
  const bases = await loadBases(q, kind, rows.flatMap((r, i) => {
    const c = paired[i] ? curById.get(paired[i]!.id) : undefined;
    return c && r.itemVer != null && r.itemVer < c.ver ? [{ id: c.id, ver: r.itemVer }] : [];
  }), env.ctx.types ?? [], o.baselineId ?? null);
  const inputs = rows.map((r, i): DictRowInput => {
    const c = paired[i] ? curById.get(paired[i]!.id) ?? null : null;
    // 규칙 B(R-28 · T-P3-902 수정 3) — 코드값 행의 앞 판정 문구(X-ZERO에는 코드의 자릿수가 들어 있다)는 코드 칸이 그대로이고 규칙 A(dict-batch-visible)로 가려지지 않는 행에서만 다시 쓴다.
    // 코드 칸을 바꿨으면 앞 판정은 버리고 처음부터, 가려지는 행(저장된 항목이 못 보는 코드)은 이름이 같은 공개 코드가 있어도 없는 코드로. 이름만 못 보는 행은 codes에 없어 judgeCode가 없는 코드로 판정한다
    const regrouped = kind === 'code' && !!o.changed?.get(r.n)?.has('grp');
    const gone = !regrouped && r.itemId !== null && hidden.has(r.itemId);
    const seen = kind !== 'code' || (!regrouped && !gone && !!codes[(r.values.grp ?? '').trim()]);
    const keepRule = seen && r.rule && (r.rule === 'X-ZERO' || (r.rule === 'X-DUPID' && kind !== 'code')) && !(r.bad && o.changed?.get(r.n)?.has(r.bad));
    return resumeMerged({
      // 코드값 행의 항목 ID는 코드 그룹 ID라 한 그룹의 행이 모두 같다 — X-DUPID로 보지 않게 비운다(worker 1차 읽기와 같은 규칙, T-P3-117). 같은 그룹 · 같은 값은 CV-DUP가 잡는다
      kind, n: r.n, r: r.r, values: r.values, itemId: kind === 'code' ? null : r.itemId, itemVer: r.itemVer, cur: c,
      base: c && r.itemVer != null ? bases.get(`${c.id}:${r.itemVer}`) ?? null : null,
      choice: r.choice, pick: r.pick, fileRule: gone ? NO_CODE : keepRule && r.rule ? { rule: r.rule, bad: r.bad ?? '', why: r.why } : null,
      ...(r.abbrAuto ? { abbrAuto: true } : {}), ...(r.keepName ? { keepName: true } : {}), ...(r.nameAsIs ? { nameAsIs: true } : {}), ...(r.peers ? { peers: r.peers } : {}),
    }, r.three);
  });
  if (kind === 'code') {
    // 코드마다 신청에 들어가는 묶음의 코드값(rules DictCodeMeta.fileVals, T-P3-G6F1) — 파일이 덮지 않는 저장 값의 검수 기준 위반은 그룹 오류(worker 판정과 같은 범위).
    // 다시 판정할 행 + 묶음의 다른 행. 자기 검사에서 오류인 행은 신청에서 빠져 저장 값을 덮지 못한다(재리뷰 1 · G6F1-01)
    const others = fileRows.map((x): DictRowInput => ({
      kind: 'code', n: x.n, r: null, values: { grp: x.grp ?? '', v: x.v ?? '', nm: x.nm ?? '' },
      fileRule: x.item_id && hiddenFile.has(x.item_id) ? NO_CODE : x.rule === 'X-ZERO' ? { rule: x.rule, bad: x.bad ?? '', why: x.why ?? '' } : null,
    }));
    setCodeFileVals(codes, env.ctx, [...inputs, ...others]);
  }
  const known = new Set(env.ctx.dict.map((d) => `${d.kind}:${d.id}`));
  const ctx: DictBatchCtx = { ...env.ctx, dict: [...env.ctx.dict, ...entries.filter((e) => !known.has(`${e.kind}:${e.id}`))], codes, edits };
  return { ctx, inputs, codeIds, codeParents, codeKept, retired, cur: curById };
}

/**
 * 코드마다 신청에 들어가는 행의 코드값 → codes[코드].fileVals(T-P3-G6F1 · 재리뷰 1 01 — worker setCodeFileVals와 같은 규칙).
 * 자기 검사(파일 규칙 · 규격 · 글자 규칙)만 보려고 그룹 오류는 끈 ctx(저장 값 전부를 덮은 것으로)로 rules classifyDictRow 하나로 판정한다.
 */
function setCodeFileVals(codes: Record<string, DictCodeMeta>, base: DictBatchCtx, rows: readonly DictRowInput[]): void {
  const selfCtx = new Map<string, DictBatchCtx>();
  const by = new Map<string, Set<string>>();
  for (const x of rows) {
    const g = (x.values.grp ?? '').trim();
    const m = codes[g];
    if (!m) continue;
    let sc = selfCtx.get(g);
    if (!sc) selfCtx.set(g, (sc = { ...base, codes: { [g]: { ...m, fileVals: new Set(m.vals.map((v) => v.v)) } } }));
    if (classifyDictRow(x, sc).st === 'err') continue;
    const s = by.get(g) ?? new Set<string>();
    s.add((x.values.v ?? '').trim());
    by.set(g, s);
  }
  for (const g of Object.keys(codes)) codes[g]!.fileVals = by.get(g) ?? new Set();
}
