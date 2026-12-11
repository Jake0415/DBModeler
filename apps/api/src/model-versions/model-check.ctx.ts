import { sql } from 'drizzle-orm';
import { readCandWords, type DbTx } from '@neodb/db';
import {
  APPR_REVIEW_STEPS, APPROVAL_SUBMIT_META_VER, MODEL_CHECK_GROUPS, defaultCheckPolicy,
  type ApprovalExItem, type ApprovalModelCheckAt, type ApprovalLinkedReqAt, type ApprovalModelSubmitMeta, type CheckDictEntry, type CheckKind, type CheckOpenItem, type CheckPolicy, type Dbms, type DictItemOp,
} from '@neodb/domain';
import {
  complianceJudgeOf, complianceOf, modelCheck, modelDiffCount, stdJudge, stdJudgeMap,
  type ComplianceJudge, type DdlExtra, type ModelCheckModel, type ModelCheckResult, type StdJudgeDict, type StdJudgeDoc, type StdJudgeRow,
} from '@neodb/rules';
import type { Db } from '../common/db.provider.js';
import { toCheckItem } from '../dict/dict-check.ctx.js';
import { modelOfBody } from '../outputs/basis.js';
import { toDdlExtra } from '@neodb/model-doc';

/**
 * 모델 검증 재검사 입력(T-P2-602 — 설계 §13.1 ② 신청 재검사 · §13.3 승인 재검사 ‘원본(스냅샷 · 사전)에서 다시 계산’). 판정은 @neodb/rules modelCheck · stdJudge 하나.
 * 여기서는 DB에서 판정 입력을 채운다:
 *  - 사전(stdJudge dict): 단어 전부 · 모델 속성 이름과 같은 용어 · 엔터티 이름과 같은 엔터티 용어(rules StdJudgeDict 주석 범위 — 이 범위만 읽어도 결과가 같다, 202b dict-check.ctx와 같은 꼴).
 *    삭제 보관 · 영구 삭제 로그는 비어 있다 — 사라진 용어(gone) 판정은 생기지 않는다(보고). 후보 대기열 단어(대기 · 신청 전환)는 db readCandWords(T-P3-202a — worker 판정과 같은 W-CAND).
 *  - 열린 신청: 결재 중 사전 문서의 반려되지 않은 추가 항목(단어 · 용어 · 엔터티 용어) — 판정 입력이라 문서 번호는 싣지 않는다(doc null).
 *  - 연결 신청 문서(extra.attrs[id].reqDoc · extra.entities[id].reqDoc): 사전 신청 문서만 — 단계 + 용어 · 엔터티 용어 추가 항목(종류 · 이름) + 항목별 반려된 이름.
 *  - 연결 용어(extra term): 이름이 같은 용어와 함께 id로도 읽는다(worker loadJudgeInput과 같은 규칙 — 표시 ok 확인은 rules stdJudge, TP2602s-03).
 *  - 검수 기준: 사본의 check_ver 판(지금 판은 defaultCheckPolicy v3 하나 — 다른 판이면 기본값으로 계산하고 exact false).
 *  - 물리 기준(phys)은 model-doc에 마지막 물리 반영본이 생기기 전까지 null(602a 결정 ② — sync 0건 · syncBasis none).
 */
type Q = Db | DbTx;

/**
 * 스냅샷 본문 → 판정 모델(F-572 · T-P2-602s). 신청 검증 · 승인 재검사 · 신청 기록이 모두 이 함수로 모델을 만든다.
 * 문서의 표준 표시(속성 s · reqDoc · exReason · term, 엔터티 reqDoc · term · uks, 관계 noFk)는 model-doc toDdlExtra로 extra에 넣는다
 * (worker 판정 투영 modelOfSnapshot과 같은 변환 — 둘 다 toDdlExtra를 그대로 부른다).
 * 본문에 이미 extra가 있으면(이전 판 · 직접 만든 사본) 그 위에 문서 표시를 항목 · 칸 단위로 덮는다 — 원본은 문서(§13).
 * 표시가 없는 속성은 extra에 나오지 않아 지금처럼 이름으로 판정한다.
 */
export function checkModelOf(body: Record<string, unknown> | null | undefined): ModelCheckModel {
  const m = modelOfBody(body) as unknown as ModelCheckModel;
  const entities = m.entities.filter((e) => e && typeof e === 'object').map((e) => ({ ...e, attrs: Array.isArray(e.attrs) ? e.attrs : [] }));
  // DocDdlExtra → DdlExtra 대입 — 두 모양이 어긋나면 여기서 타입 오류(구조 고정)
  const fromDoc: DdlExtra = toDdlExtra({ entities, relations: m.relations } as unknown as Parameters<typeof toDdlExtra>[0]);
  const extra = mergeExtra(m.extra, fromDoc);
  return { entities: m.entities, relations: m.relations, ...(extra ? { extra } : {}) };
}

/** 본문 extra 위에 문서 표시를 항목(id) · 칸 단위로 덮는다. 문서 표시가 없으면 본문 extra 그대로, 둘 다 비면 undefined */
export function mergeExtra(base: DdlExtra | undefined, doc: DdlExtra): DdlExtra | undefined {
  if (!Object.keys(doc).length) return base; // 문서 표시가 없으면 본문 extra 그대로(이전 판 본문 결과 불변)
  const out: Record<string, Record<string, object>> = {};
  for (const k of ['attrs', 'entities', 'relations'] as const) {
    const sec: Record<string, object> = { ...((base?.[k] ?? {}) as Record<string, object>) };
    for (const [id, v] of Object.entries((doc[k] ?? {}) as Record<string, object>)) sec[id] = { ...(sec[id] ?? {}), ...v };
    if (Object.keys(sec).length) out[k] = sec;
  }
  return Object.keys(out).length ? (out as DdlExtra) : undefined;
}
const tarr = (xs: readonly string[]) => sql`array[${sql.join(xs.map((x) => sql`${x}`), sql`, `)}]::text[]`;
const rowsOf = <T>(r: { rows: unknown[] }) => r.rows as T[];

/** 검수 기준 판 → 정책. 저장된 판은 지금 하나(v3) — 다른 판이면 기본값 + exact false(보고용) */
export function policyForCheckVer(ver: number | null | undefined): { policy: CheckPolicy; exact: boolean } {
  const p = defaultCheckPolicy();
  return { policy: p, exact: ver == null || ver === p.ver };
}

/** 살아 있는(지운 표시 없음) 엔터티 · 속성 이름 */
function namesOf(model: ModelCheckModel): { attrs: string[]; entities: string[]; docs: string[]; termIds: string[] } {
  const attrs = new Set<string>(), entities = new Set<string>(), docs = new Set<string>(), termIds = new Set<string>();
  for (const e of model.entities) {
    if (e.del != null || e.ref) continue;
    if (e.name) entities.add(e.name);
    for (const a of e.attrs) if (a.del == null && a.name) attrs.add(a.name);
  }
  for (const x of Object.values(model.extra?.attrs ?? {})) {
    if (x?.reqDoc) docs.add(x.reqDoc);
    if (x?.term) termIds.add(x.term);
  }
  for (const x of Object.values(model.extra?.entities ?? {})) {
    if (x?.reqDoc) docs.add(x.reqDoc);
    if (x?.term) termIds.add(x.term);
  }
  return { attrs: [...attrs], entities: [...entities], docs: [...docs], termIds: [...termIds] };
}

export async function loadStdJudgeInput(db: Q, model: ModelCheckModel): Promise<{ dict: StdJudgeDict; docs: Record<string, StdJudgeDoc> }> {
  const n = namesOf(model);
  const words = rowsOf<{ id: string; name: string; abbr: string; ver: number; status: 'active' | 'retired'; syn: string[]; forbid: string[]; is_format: boolean; cls: string | null }>(
    await db.execute(sql`select w.id, w.name, w.abbr, w.ver, w.status, w.synonyms as syn, w.forbidden as forbid, w.is_format, c.name as cls
      from dict.words w left join dict.domain_classes c on c.id = w.domain_class_id`));
  const terms = n.attrs.length || n.termIds.length ? rowsOf<{ id: string; name: string; abbr: string; ver: number; status: 'active' | 'retired' }>(
    await db.execute(sql`select id, name, abbr, ver, status from dict.terms where name = any(${tarr(n.attrs)}) or id = any(${tarr(n.termIds)})`)) : [];
  const ents = n.entities.length || n.termIds.length ? rowsOf<{ id: string; name: string; abbr: string; ver: number; status: 'active' | 'retired' }>(
    await db.execute(sql`select id, name, abbr, ver, status from dict.entity_terms where name = any(${tarr(n.entities)}) or id = any(${tarr(n.termIds)})`)) : [];
  const entries: CheckDictEntry[] = [
    ...words.map((w) => ({ id: w.id, kind: 'word' as const, name: w.name, abbr: w.abbr, ver: Number(w.ver), status: w.status, syn: w.syn, forbid: w.forbid, isFormat: w.is_format, ...(w.cls ? { cls: w.cls } : {}) })),
    ...terms.map((t) => ({ id: t.id, kind: 'term' as const, name: t.name, abbr: t.abbr, ver: Number(t.ver), status: t.status })),
    ...ents.map((t) => ({ id: t.id, kind: 'entity-term' as const, name: t.name, abbr: t.abbr, ver: Number(t.ver), status: t.status })),
  ];
  const openRows = rowsOf<{ key: string; kind: CheckKind; op: DictItemOp; item_id: string | null; name: string; abbr: string; after: Record<string, unknown> | null }>(
    await db.execute(sql`select i.key, i.kind, i.op, i.item_id, i.name, i.abbr, i.after from appr.doc_items i join appr.documents d on d.id = i.doc_id
      where d.type = 'dict' and d.step = any(${tarr(APPR_REVIEW_STEPS)}) and i.status <> 'rejected' and i.op = 'add' and i.kind in ('word', 'term', 'entity-term')
      order by d.created_at, d.id, i.seq`));
  const open: CheckOpenItem[] = openRows.map((r) => ({ doc: null, item: toCheckItem({ key: r.key, kind: r.kind, op: r.op, itemId: r.item_id, name: r.name, abbr: r.abbr, after: r.after }) }));
  const docs: Record<string, StdJudgeDoc> = {};
  if (n.docs.length) {
    // 사전 신청 문서만(type = 'dict') · 용어 · 엔터티 용어 추가 항목(반려 포함) — 연결 확인은 rules stdJudge(TP2602s-01).
    // 이름은 사전 항목 변환(toCheckItem)을 그대로 거친다(after.name 우선 · JS trim — TP2602s-R1-01), 반려는 그 항목의 상태로
    type DocItemRow = { key: string; kind: CheckKind; op: DictItemOp; item_id: string | null; name: string; abbr: string | null; after: Record<string, unknown> | null; status: string };
    const ds = rowsOf<{ id: string; step: string; items: DocItemRow[] }>(await db.execute(sql`select d.id, d.step,
      coalesce((select json_agg(json_build_object('key', i.key, 'kind', i.kind, 'op', i.op, 'item_id', i.item_id, 'name', i.name, 'abbr', i.abbr, 'after', i.after, 'status', i.status) order by i.seq)
        from appr.doc_items i where i.doc_id = d.id and i.op = 'add' and i.kind in ('term', 'entity-term')), '[]'::json) as items
      from appr.documents d where d.id = any(${tarr(n.docs)}) and d.type = 'dict'`));
    for (const d of ds) docs[d.id] = { step: d.step, items: d.items.map((r) => ({ kind: r.kind, name: toCheckItem({ key: r.key, kind: r.kind, op: r.op, itemId: r.item_id, name: r.name, abbr: r.abbr ?? '', after: r.after }).name, ...(r.status === 'rejected' ? { rejected: true } : {}) })) };
  }
  return { dict: { entries, open, cands: await readCandWords(db) }, docs };
}

export interface ModelCheckRun { result: ModelCheckResult; rows: StdJudgeRow[]; policy: CheckPolicy }

/**
 * 재검사 한 번 — 사전을 읽지 못하면(오류) 표준 판정 없이(judge null → stdJudged false) 결과를 돌려준다. 막을지는 부르는 쪽(신청: 503 · 승인: 재검사 실패).
 * editing false(신청 · 승인 — sync 항목은 block).
 */
export async function runModelCheck(db: Q, model: ModelCheckModel, policy: CheckPolicy, dbms?: Dbms, o: { savepoint?: boolean } = {}): Promise<ModelCheckRun> {
  let rows: StdJudgeRow[] = [];
  let judged = false;
  try {
    // savepoint — 바깥 트랜잭션 안에서 부를 때(승인 재검사): 문장 오류가 트랜잭션 전체를 실패 상태로 두지 않게 세이브포인트로 되돌린다(TP2602-04)
    const { dict, docs } = o.savepoint ? await (db as DbTx).transaction((sp) => loadStdJudgeInput(sp, model)) : await loadStdJudgeInput(db, model);
    rows = stdJudge(model, dict, { policy, ...(dbms ? { dbms } : {}), docs });
    judged = true;
  } catch {
    judged = false;
  }
  const result = modelCheck(model, { policy, judge: judged ? stdJudgeMap(rows) : null, phys: null, editing: false, ...(dbms ? { dbms } : {}) });
  return { result, rows, policy };
}

/** 422 detail(@neodb/domain ModelCheckBlockedDetail) — rules 결과에서 계약 칸만 */
export const blockedDetailOf = (r: ModelCheckResult) => ({ block: r.block, warn: r.warn, items: r.items, stdJudged: r.stdJudged, syncBasis: r.syncBasis });

const ex = (model: ModelCheckModel) => model.extra?.attrs ?? {};

/**
 * 신청 시점 검사 수(BH-model-535 · 목업 model.html 1524줄 check: modelCheck(copy)) — 합계 block · warn와 묶음(struct · std · name · sync)별 { block, warn }을
 * **같은 결과(items)에서** 센다: 묶음 합 = 합계(@neodb/domain parseApprovalModelSubmitMeta는 합이 어긋나면 기록 전체를 버린다 — F-734).
 */
export function checkAtOf(r: Pick<ModelCheckResult, 'items'>, rulesVer: number): ApprovalModelCheckAt {
  const out: ApprovalModelCheckAt = { block: 0, warn: 0, rulesVer };
  for (const g of MODEL_CHECK_GROUPS) out[g] = { block: 0, warn: 0 };
  for (const it of r.items) {
    const c = out[it.grp]!;
    if (it.lvl === 'block') { c.block++; out.block++; } else { c.warn++; out.warn++; }
  }
  return out;
}

/**
 * 신청 시점 기록(appr.documents.submit_meta — @neodb/domain ApprovalModelSubmitMeta, 0012). 표시용 — 승인 판정은 제출 사본 재검사.
 * rate · bad = rules complianceOf(판정 = 문서 표시 complianceJudgeOf — 모델 화면 · 산출물과 같은 입력, TPG6F29-03), 평가 대상이 하나도 없으면(rate null) 100으로 둔다(미준수 0).
 * exList = 표준 예외(extra.attrs[id].s = ex) 위치 · 항목 · 사유, linkedReqs = 신청 중(판정 st = req) 행, diffCount = 비교 기준 확정본 대비(없으면 null).
 */
export function submitMetaOf(model: ModelCheckModel, run: ModelCheckRun, base: ModelCheckModel | null, dbms: Dbms): ApprovalModelSubmitMeta {
  // 표시용 준수율(TPG6F29-03 · D-089) — 모델 화면 · 산출물과 같은 입력: 제출 사본의 문서 표시(checkModelOf가 병합한 extra.attrs[].s)를 complianceJudgeOf로.
  // 자동 비대상은 complianceOf가 비대상 규칙으로 뺀다(MD-55). 승인 판정(막기)은 run(stdJudge 재검사) 그대로.
  const judge: Record<string, ComplianceJudge> = complianceJudgeOf(model.extra);
  const p = run.policy;
  const comp = complianceOf(model, judge, { ver: p.ver, dbms, fields: p.fields, naming: p.naming as unknown as Record<string, unknown>, model: p.model as never });
  const exList: ApprovalExItem[] = [];
  const linkedReqs: ApprovalLinkedReqAt[] = [];
  const X = ex(model);
  for (const e of model.entities) {
    if (e.del != null || e.ref) continue;
    for (const a of e.attrs) {
      if (a.del != null) continue;
      const m = X[a.id];
      if (m?.s === 'ex') exList.push({ at: e.name || e.id, item: a.name || a.id, why: m.exReason ?? '' });
    }
  }
  for (const r of run.rows) {
    if (r.st !== 'req') continue;
    const reqDoc = r.ai ? X[r.ai]?.reqDoc : model.extra?.entities?.[r.e]?.reqDoc;
    linkedReqs.push({ item: r.entRow ? r.ent : r.key, entityId: r.e, attrId: r.ai, docId: reqDoc ?? null });
  }
  return {
    v: APPROVAL_SUBMIT_META_VER,
    check: checkAtOf(run.result, p.ver),
    rate: comp.rate ?? 100,
    bad: comp.bad,
    exList,
    linkedReqs,
    diffCount: base ? modelDiffCount(base, model) : null,
  };
}
