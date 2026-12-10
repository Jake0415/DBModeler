/**
 * 엑셀 일괄 판정 입력(T-P3-103) — rules classifyDictRow(s)의 ctx(DictBatchCtx)와 행 입력(DictRowInput)을 DB에서 채운다.
 * 보정 저장 · 계획 · 신청이 같은 함수로 다시 판정한다(07 E3 · §13.4 — 결재 재검사와 같은 checkItem). worker(T-P3-102) 판정과 같은 입력:
 * - 공통 검사 문맥 = dict loadCheckEnv(사전 · 결재 중 항목(docId 포함) · 정책 · 분류 · 그룹 · 타입), 정책 판 = defaultCheckPolicy().ver
 * - 짝지은 현재 항목(cur — ID 또는 이름+약어, rules pairDictRow) · 수정 예약(edits — dict.item_reservations res = edit, 문서 ID는 늘, 번호는 볼 수 있을 때만)
 * - 코드값: 코드 이름 → 사전 코드(길이 · 도메인 · 저장 값) · 버전 충돌 3방향 base = 그 버전을 바꾼 반영 항목의 before(appr.doc_items)
 * 사전 세대(dictRev) = model.judge_gens(kind dict).gen — 사전 표가 바뀌면 DB 트리거가 올린다.
 */
import { sql } from 'drizzle-orm';
import type { DbTx } from '@neodb/db';
import { canUserSeeDoc, domainNameOf, pairDictRow, parseDomName, type DictBatchCtx, type DictBatchKindR, type DictCodeMeta, type DictRowCurrent, type DictRowInput, type DictRowValuesR, type RulesCtx } from '@neodb/rules';
import { defaultCheckPolicy, type Actor, type CheckDictEntry, type CheckItem, type CheckType } from '@neodb/domain';
import type { Db } from '../common/db.provider.js';
import { DOC_COLS, loadHist, toApprovalDoc, type DocRow } from '../approvals/approvals.sql.js';
import { loadCheckEnv } from '../dict/dict-check.ctx.js';
import { schema } from '@neodb/db';
import { inArray } from 'drizzle-orm';

type Q = Db | DbTx;
const rowsOf = <T>(r: unknown) => (r as { rows: T[] }).rows;
/** 배열은 매개변수 하나로(TP3103-06 — 10만 행에서도 PostgreSQL 매개변수 한도 65,535를 넘지 않는다) */
const tarr = (xs: readonly string[]) => sql`${sql.param([...xs])}::text[]`;
const str = (v: unknown): string => (v === null || v === undefined ? '' : String(v));

/** 지금 검수 기준 판 · 사전 세대 — 토큰 · 낡은 제출 판정(domain dictBatchStale)의 입력 */
export async function currentBasis(q: Q, o: { lock?: boolean } = {}): Promise<{ checkVer: number; dictRev: number }> {
  // lock = 세대 행을 공유 잠금으로(0016 정의자 함수 — 앱 계정은 FOR SHARE를 직접 걸 수 없다). 신청 트랜잭션이 커밋할 때까지 사전 반영의 세대 올리기가 기다린다
  const [g] = rowsOf<{ gen: string }>(await q.execute(o.lock
    ? sql`select gen from model.judge_gens_share() where kind = 'dict'`
    : sql`select gen from model.judge_gens where kind = 'dict'`));
  return { checkVer: defaultCheckPolicy().ver, dictRev: Number(g?.gen ?? 0) };
}

/** 판정에 넘길 저장 행 — dict_batch_rows에서 읽은 칸 */
export interface StoredRow {
  n: number; r: number | null; itemId: string | null; itemVer: number | null; values: DictRowValuesR;
  st: string; rule: string | null; bad: string | null; why: string; pick: number | null; choice: 'keep' | 'file' | 'unuse' | null; unuseWhy: string | null;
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
async function loadCurrent(q: Q, kind: DictBatchKindR, ids: readonly string[], names: readonly string[], types: readonly CheckType[]): Promise<Array<DictRowCurrent & { name: string; abbr: string; status: string }>> {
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
async function loadCodes(q: Q, grps: readonly string[]): Promise<{ codes: Record<string, DictCodeMeta>; ids: Record<string, { id: string; ver: number }>; parents: Record<string, Record<string, string | null>> }> {
  const codes: Record<string, DictCodeMeta> = {};
  const ids: Record<string, { id: string; ver: number }> = {};
  const parents: Record<string, Record<string, string | null>> = {};
  if (!grps.length) return { codes, ids, parents };
  const cs = rowsOf<{ id: string; ver: number; name: string; dom: string | null; len: number | null }>(await q.execute(
    sql`select c.id, c.ver, c.name, m.name as dom, m.length as len from dict.codes c left join dict.domains m on m.id = c.domain_id where c.name = any(${tarr(grps)}) and c.status = 'active' order by c.id`));
  const vals = cs.length
    ? rowsOf<{ code_id: string; value: string; meaning: string; sort: number; parent_value: string | null }>(await q.execute(
      sql`select code_id, value, meaning, sort, parent_value from dict.code_values where code_id = any(${tarr(cs.map((c) => c.id))}) and status = 'active' order by code_id, sort, value`))
    : [];
  const byCode = new Map<string, typeof vals>();
  for (const v of vals) { const a = byCode.get(v.code_id) ?? []; a.push(v); byCode.set(v.code_id, a); }
  for (const c of cs) {
    if (codes[c.name]) continue;
    const vs = byCode.get(c.id) ?? [];
    codes[c.name] = { id: c.id, len: c.len ?? null, ...(c.dom ? { dom: c.dom } : {}), vals: vs.map((v) => ({ v: v.value, nm: v.meaning, ord: Number(v.sort) })) };
    ids[c.name] = { id: c.id, ver: Number(c.ver) };
    parents[c.name] = Object.fromEntries(vs.map((v) => [v.value, v.parent_value ?? null]));
  }
  return { codes, ids, parents };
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
 * 용어 이름 · 약어 · 도메인(before.domainId → 이름) · 설명. 이력이 없으면 base 없음(3방향 병합을 하지 않는다).
 */
async function loadBases(q: Q, kind: DictBatchKindR, want: ReadonlyArray<{ id: string; ver: number }>, types: readonly CheckType[]): Promise<Map<string, DictRowValuesR>> {
  const out = new Map<string, DictRowValuesR>();
  if (!want.length || kind === 'code') return out;
  const rs = rowsOf<{ item_id: string; bver: number; before: Record<string, unknown>; name: string; abbr: string; dom: string | null }>(await q.execute(
    sql`select i.item_id, (i.before->>'ver')::int as bver, i.before, i.name, i.abbr, (select d.name from dict.domains d where d.id = i.before->>'domainId') as dom
      from appr.doc_items i join unnest(${tarr(want.map((w) => w.id))}, ${sql.param(want.map((w) => w.ver))}::int[]) as w(id, ver)
        on i.item_id = w.id and (i.before->>'ver')::int = w.ver
      where i.kind = ${kind} and i.status = 'applied' and i.before is not null`));
  for (const g of rs) {
    const b = g.before;
    const name = str(b.name) || g.name;
    const v: DictRowValuesR = kind === 'word' ? { name, abbr: str(b.abbr) || g.abbr, eng: str(b.eng), desc: str(b.description) }
      : kind === 'domain' ? domainValues(name, str(b.description), types)
        : { name, abbr: str(b.abbr) || g.abbr, dom: g.dom ?? '', desc: str(b.description) };
    out.set(`${g.item_id}:${Number(g.bver)}`, v);
  }
  return out;
}

/** 이름(짝짓기 · 이름 검사) — 도메인은 계산 이름, 코드는 코드 이름 */
export const rowName = (kind: DictBatchKindR, v: DictRowValuesR): string => ((kind === 'code' ? v.grp : kind === 'domain' ? (v.name || domainNameOf(v)) : v.name) ?? '').trim();

/**
 * 판정 ctx + 행 입력. rows = 다시 판정할 저장 행(파일에서 빠짐 행은 빼고 넘긴다 — 기준본 비교는 하지 않는다).
 * fileRule: 저장 행의 대표 규칙이 파일 규칙(X-ZERO · X-DUPID)이고 그 칸을 고치지 않았으면 그대로 남는다(changed = 이번에 바꾼 칸).
 */
export async function loadBatchJudge(
  q: Q, me: Actor, rctx: RulesCtx, kind: DictBatchKindR, rows: readonly StoredRow[],
  o: { excludeDocId?: string; changed?: ReadonlyMap<number, ReadonlySet<string>>; extraIds?: readonly string[] } = {},
): Promise<{ ctx: DictBatchCtx; inputs: DictRowInput[]; codeIds: Record<string, { id: string; ver: number }>; codeParents: Record<string, Record<string, string | null>>; cur: Map<string, DictRowCurrent> }> {
  const checks: CheckItem[] = rows.map((r) => ({ kind, name: rowName(kind, r.values), abbr: (r.values.abbr ?? '').trim() }));
  const env = await loadCheckEnv(q, me, rctx, checks);
  const ids = [...new Set([...rows.map((r) => r.itemId).filter((x): x is string => !!x), ...(o.extraIds ?? [])])];
  const names = [...new Set(rows.filter((r) => !r.itemId).map((r) => rowName(kind, r.values)).filter(Boolean))];
  const curRows = kind === 'code' ? [] : await loadCurrent(q, kind, ids, names, env.ctx.types ?? []);
  const entries: CheckDictEntry[] = curRows.map((c) => ({ id: c.id, kind, name: c.name, abbr: c.abbr, ver: c.ver, status: c.status as 'active' | 'retired' }));
  const curById = new Map(curRows.map((c) => [c.id, { id: c.id, ver: c.ver, values: c.values } satisfies DictRowCurrent]));
  const { codes, ids: codeIds, parents: codeParents } = kind === 'code' ? await loadCodes(q, [...new Set(rows.map((r) => (r.values.grp ?? '').trim()).filter(Boolean))]) : { codes: {}, ids: {}, parents: {} };
  const edits = await loadEdits(q, me, rctx, kind, [...curById.keys()], o.excludeDocId);
  const paired = rows.map((r) => (kind === 'code' ? null : pairDictRow({ kind, itemId: r.itemId, values: r.values }, entries).entry));
  const bases = await loadBases(q, kind, rows.flatMap((r, i) => {
    const c = paired[i] ? curById.get(paired[i]!.id) : undefined;
    return c && r.itemVer != null && r.itemVer < c.ver ? [{ id: c.id, ver: r.itemVer }] : [];
  }), env.ctx.types ?? []);
  const inputs = rows.map((r, i): DictRowInput => {
    const c = paired[i] ? curById.get(paired[i]!.id) ?? null : null;
    const keepRule = r.rule && (r.rule === 'X-ZERO' || r.rule === 'X-DUPID') && !(r.bad && o.changed?.get(r.n)?.has(r.bad));
    return {
      kind, n: r.n, r: r.r, values: r.values, itemId: r.itemId, itemVer: r.itemVer, cur: c,
      base: c && r.itemVer != null ? bases.get(`${c.id}:${r.itemVer}`) ?? null : null,
      choice: r.choice, pick: r.pick, fileRule: keepRule && r.rule ? { rule: r.rule, bad: r.bad ?? '', why: r.why } : null,
    };
  });
  const ctx: DictBatchCtx = { ...env.ctx, dict: [...env.ctx.dict, ...entries.filter((e) => !env.ctx.dict.some((d) => d.id === e.id && d.kind === e.kind))], codes, edits };
  return { ctx, inputs, codeIds, codeParents, cur: curById };
}
