import { readCandWords, readJudgeDictRows, readPhysBasis, type DbTx } from '@neodb/db';
import { sql } from 'drizzle-orm';
import {
  APPROVAL_SUBMIT_META_VER, MODEL_CHECK_GROUPS, isSnapshotHash,
  type ApprovalExItem, type ApprovalModelCheckAt, type ApprovalLinkedReqAt, type ApprovalModelSubmitMeta, type CheckPolicy, type Dbms, type PhysBasisInfo,
} from '@neodb/domain';
import {
  complianceJudgeByEnt, complianceOf, judgeDictNames, judgeDictOf, modelCheck, modelDiffCount, stdJudge, stdJudgeMap,
  type CodeGroupLookup, type DdlExtra, type DomainSecurityLookup, type JudgeDictInput, type ModelCheckModel, type ModelCheckResult, type StdJudgeRow,
} from '@neodb/rules';
import type { Db } from '../common/db.provider.js';
import { loadCodeLookup } from '../dict/code-groups.js';
import { loadDomainSecurity } from '../dict/domain-security.js';
import { modelOfBody } from '../outputs/basis.js';
import { isPhysBasis, toDdlExtra } from '@neodb/model-doc';

/**
 * 모델 검증 재검사 입력(T-P2-602 — 설계 §13.1 ② 신청 재검사 · §13.3 승인 재검사 ‘원본(스냅샷 · 사전)에서 다시 계산’). 판정은 @neodb/rules modelCheck · stdJudge 하나.
 * 여기서는 DB에서 판정 입력을 채운다:
 *  - 사전(stdJudge dict): 단어 전부 · 모델 속성 이름과 같은 용어 · 엔터티 이름과 같은 엔터티 용어(rules StdJudgeDict 주석 범위 — 이 범위만 읽어도 결과가 같다, 202b dict-check.ctx와 같은 꼴).
 *    삭제가 승인된 용어는 사라진 용어(gone — T-GONE, F-809).
 *  - 열린 신청: 결재 중 사전 문서의 반려되지 않은 추가 항목(단어 · 용어 · 엔터티 용어) — 판정 입력이라 문서 번호는 싣지 않는다(doc null).
 *  - 연결 신청 문서(extra.attrs[id].reqDoc · extra.entities[id].reqDoc): 사전 신청 문서만 — 단계 + 용어 · 엔터티 용어 추가 항목(종류 · 이름) + 항목별 반려된 이름.
 *  - 연결 용어(extra term): 이름이 같은 용어와 함께 id로도 읽는다(worker loadJudgeInput과 같은 규칙 — 표시 ok 확인은 rules stdJudge, TP2602s-03).
 *  - 검수 기준: 부르는 쪽이 넘긴다(rules-policy/policy-read) — 신청 검증은 지금 판, 승인 재검사는 사본의 check_ver 판.
 *  - 물리 기준(phys): 본문 pm이 가리키는 마지막 [물리에 반영] 저장본(physModelFor — F-481 · F-689). 반영한 적이 없으면 null(sync 0건 · syncBasis none).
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

/** 신청 값(after)의 적용 범위가 다른 시스템 전용인가(R-28 — 기관 공통 + 그 시스템 전용만 보인다). std-align context(waitItems · scopedJudgeInput)와 worker judge context가 같은 규칙 */
export function foreignItem(after: Record<string, unknown> | null | undefined, system: string): boolean {
  const s = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  return s(after?.scope) === 'system' && s(after?.targetSystem) !== system;
}

/**
 * 열린 신청 중 다른 시스템 전용 엔터티 용어는 판정에서 뺀다(T-P3-G6F4 수정 1 · G6F4-01) — 테이블명 행의 ‘신청 중’(T-WAIT)이 문서 연결 단계(waitItems)와 같은 범위로.
 * 속성 용어(term) 판정은 이번 범위 밖이라 그대로 둔다(예전과 같음).
 */
export function scopeOpenEntityTerms<T extends { kind: string; after: Record<string, unknown> | null }>(open: readonly T[], system: string): T[] {
  return open.filter((r) => r.kind !== 'entity-term' || !foreignItem(r.after, system));
}

/** 판정 입력 — worker(judge/context loadJudgeInput)와 같은 공용 함수(F-558). terms = 용어 · 엔터티 용어(stdJudge entityTerms). system = 모델의 시스템(주면 열린 엔터티 용어 신청을 그 범위로) */
export async function loadStdJudgeInput(db: Q, model: ModelCheckModel, system?: string): Promise<JudgeDictInput> {
  const rows = await readJudgeDictRows(db, judgeDictNames(model));
  return judgeDictOf({ ...rows, ...(system ? { open: scopeOpenEntityTerms(rows.open, system) } : {}), cands: await readCandWords(db) });
}

/** 영역의 시스템 코드(없으면 null) */
async function areaSystem(db: Q, areaId: string): Promise<string | null> {
  const r = await db.execute(sql`select system_code from catalog.areas where id = ${areaId}::uuid`);
  return ((r.rows as Array<{ system_code: string }>)[0]?.system_code) ?? null;
}

/** 스냅샷 본문의 물리 반영 기준(pm) → 계약 PhysBasis. 없거나 모양이 계약과 다르면 null */
export function basisOfBody(body: Record<string, unknown> | null | undefined): PhysBasisInfo | null {
  const pm = body?.pm;
  return isPhysBasis(pm) && isSnapshotHash(pm.hash) ? { n: pm.n, hash: pm.hash, at: pm.at, by: pm.by } : null;
}

/** 본문이 가리키는 마지막 [물리에 반영] 물리 모델(model.phys_bases) — 반영한 적이 없거나 저장본이 없으면 null(물리 비교 없음 — syncBasis none) */
export async function physModelFor(db: Q, areaId: string, body: Record<string, unknown> | null | undefined): Promise<ModelCheckModel | null> {
  const b = basisOfBody(body);
  const snap = b ? await readPhysBasis(db, areaId, b.hash) : null;
  return snap ? checkModelOf(snap) : null;
}

export interface ModelCheckRun { result: ModelCheckResult; rows: StdJudgeRow[]; policy: CheckPolicy }

/**
 * 재검사 한 번 — 사전을 읽지 못하면(오류) 표준 판정 없이(judge null → stdJudged false) 결과를 돌려준다. 막을지는 부르는 쪽(신청: 503 · 승인: 재검사 실패).
 * editing false(신청 · 승인 — sync 항목은 block).
 * areaId(T-P3-804 · 902) — 개인정보 검사(privEnc · privDirect)의 도메인 보안 값과 코드 그룹 검사(codeDom · codeGone)의 사전 범위. 빠뜨리면 신청 · 조회 · 승인의 결과가 달라지므로 필수다.
 */
export async function runModelCheck(db: Q, model: ModelCheckModel, policy: CheckPolicy, dbms: Dbms | undefined, o: { areaId: string; savepoint?: boolean; phys?: ModelCheckModel | null }): Promise<ModelCheckRun> {
  let rows: StdJudgeRow[] = [];
  let judged = false;
  let privacy: DomainSecurityLookup | null = null;
  let codes: CodeGroupLookup | null = null;
  try {
    // savepoint — 바깥 트랜잭션 안에서 부를 때(승인 재검사): 문장 오류가 트랜잭션 전체를 실패 상태로 두지 않게 세이브포인트로 되돌린다(TP2602-04)
    const load = async (q: Q) => ({ ...(await loadStdJudgeInput(q, model, (await areaSystem(q, o.areaId)) ?? undefined)), look: await loadDomainSecurity(q, o.areaId), codeLook: await loadCodeLookup(q, o.areaId, model) });
    const { dict, docs, look, codeLook } = o.savepoint ? await (db as DbTx).transaction(load) : await load(db);
    privacy = look;
    codes = codeLook;
    rows = stdJudge(model, dict, { policy, ...(dbms ? { dbms } : {}), docs });
    judged = true;
  } catch {
    judged = false;
  }
  const result = modelCheck(model, { policy, judge: judged ? stdJudgeMap(rows) : null, phys: o.phys ?? null, privacy, codes, editing: false, ...(dbms ? { dbms } : {}) });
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
 * rate · bad = rules complianceOf(판정 = 문서 표시 complianceJudgeOf — 모델 화면 · 산출물과 같은 입력, TPG6F29-03), 평가 대상이 하나도 없으면 null(미산정 — F-792).
 * exList = 표준 예외(extra.attrs[id].s = ex) 위치 · 항목 · 사유, linkedReqs = 신청 중(판정 st = req) 행, diffCount = 비교 기준 확정본 대비(없으면 null).
 */
export function submitMetaOf(model: ModelCheckModel, run: ModelCheckRun, base: ModelCheckModel | null, dbms: Dbms): ApprovalModelSubmitMeta {
  // 표시용 준수율(TPG6F29-03 · D-089) — 모델 화면 · 산출물과 같은 입력: 제출 사본의 문서 표시(checkModelOf가 병합한 extra.attrs[].s)를 complianceJudgeByEnt로(삭제된 용어는 보지 않는다 — 당시 표준, BH-model-537).
  // 자동 비대상은 complianceOf가 비대상 규칙으로 뺀다(MD-55). 승인 판정(막기)은 run(stdJudge 재검사) 그대로.
  const p = run.policy;
  const comp = complianceOf(model, {}, { ver: p.ver, dbms, fields: p.fields, naming: p.naming as unknown as Record<string, unknown>, model: p.model as never }, undefined, { byEnt: complianceJudgeByEnt(model) });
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
    rate: comp.rate,
    bad: comp.bad,
    exList,
    linkedReqs,
    diffCount: base ? modelDiffCount(base, model) : null,
  };
}
