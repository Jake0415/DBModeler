/**
 * 표준 맞추기 판정 입력 읽기(T-P2-503b) — 문서 · 세대 · 사전 · 타입 매핑 · 정책.
 * 미리보기 · 적용은 이 모든 것을 **한 REPEATABLE READ 트랜잭션**에서 읽는다(502와 같은 이유 — 기준과 데이터가 어긋나지 않게, 설계 §13.3 ‘원본에서 다시 계산’).
 * 사전(stdJudge dict)은 602 loadStdJudgeInput을 그대로 쓴다(D-055 ③). 처리 계산 사전(rules StdAlignDict)은 여기서: 이름 · id로 고른 용어 · 엔터티 용어 + 도메인 → 모델 타입.
 */
import { and, eq, inArray, ne, sql, type SQL } from 'drizzle-orm';
import { readCandWords, readJudgeDictRows, readJudgeGens, schema, type DbTx } from '@neodb/db';
import { APPR_REVIEW_STEPS, JUDGE_RULES_VER, type Actor, type JudgeBasis, type StdAlignWizardPick } from '@neodb/domain';
import { toSnapshot } from '@neodb/model-doc';
import { DOC_COLS, loadHist, loadRulesCtx, toApprovalDoc, type DocRow } from '../approvals/approvals.sql.js';
import { alignItemNow, canUserSeeDoc, judgeDictNames, judgeDictOf, type CheckCtxInput, type ModelCheckModel, type JudgeDictInput, type StdAlignDict, type StdAlignTerm } from '@neodb/rules';
import type { Db } from '../common/db.provider.js';
import { loadDoc, loadDocAt, systemTypeMap } from '../model-imports/plan-context.js';
import { foreignItem, loadStdJudgeInput } from '../model-versions/model-check.ctx.js';
import { domainModelType, modelOfSnapshot } from './std-align-calc.js';

type Q = Db | DbTx;
const MV = schema.modelVersions, SYS = schema.systems;
const rowsOf = <T>(r: { rows: unknown[] }) => r.rows as T[];
const tarr = (xs: readonly string[]) => sql`${sql.param([...xs])}::text[]`;

export interface VersionRow { state: 'edit' | 'review' | 'confirmed'; frozenSeq: number | null; freezeExpiresAt: Date | null; snapshotId: string | null }

export async function versionRow(db: Q, areaId: string, ver: number): Promise<VersionRow | null> {
  const [v] = await db.select({ state: MV.state, frozenSeq: MV.frozenSeq, freezeExpiresAt: MV.freezeExpiresAt, snapshotId: MV.snapshotId }).from(MV).where(and(eq(MV.areaId, areaId), eq(MV.ver, ver)));
  return v ?? null;
}

export async function systemDbms(db: Q, code: string): Promise<string> {
  const [s] = await db.select({ dbms: SYS.dbms }).from(SYS).where(eq(SYS.code, code));
  return s?.dbms ?? 'Oracle';
}

/** 작업본 최신(체크포인트 + 뒤 갱신) → 판정 입력 모델 · 순번. 문서가 아직 없으면 빈 모델 · 순번 0 */
export async function loadWorkModel(db: Q, areaId: string, ver: number): Promise<{ model: ModelCheckModel; seq: number; /** 스냅샷 본문 그대로(문서가 없으면 빈 본문) — 확정 신청과 같은 검사에 쓴다 */ body: Record<string, unknown> }> {
  const d = await loadDoc(db, areaId, ver);
  if (!d) return { model: { entities: [], relations: [] } as unknown as ModelCheckModel, seq: 0, body: {} };
  try {
    const snap = toSnapshot(d.doc);
    return { model: modelOfSnapshot(snap), seq: d.seq, body: snap as unknown as Record<string, unknown> };
  } finally {
    d.doc.destroy();
  }
}

/** 그 순번 시점의 작업본(F-052 — 미리보기를 본 때의 자식 FK 값). 없으면 빈 모델 */
export async function loadWorkModelAt(db: Q, areaId: string, ver: number, seq: number): Promise<ModelCheckModel> {
  const doc = await loadDocAt(db, areaId, ver, seq);
  if (!doc) return { entities: [], relations: [] } as unknown as ModelCheckModel;
  try {
    return modelOfSnapshot(toSnapshot(doc));
  } finally {
    doc.destroy();
  }
}

/* ---------- 시스템 범위(R-28) — 기관 공통 + 그 시스템 전용만 보인다 ---------- */

/** 신청 값(after)의 적용 범위가 다른 시스템 전용인가 — 판정 입력(model-check.ctx loadStdJudgeInput)과 같은 함수 하나(G6F4-01) */
export { foreignItem };

/** 다른 시스템 전용 사전 항목 — `종류:id`. 영구 삭제된 것은 결재 기록에 남은 범위로 본다 */
async function foreignIds(db: Q, system: string): Promise<Set<string>> {
  const of = (kind: string, table: string) => sql`select ${kind}::text as kind, id from ${sql.raw(`dict.${table}`)} where scope = 'system' and target_system <> ${system}`;
  const gone = (col: string) => sql`${sql.raw(`i.${col}`)}->>'scope' = 'system' and btrim(${sql.raw(`i.${col}`)}->>'targetSystem') <> ${system}`;
  const rows = rowsOf<{ kind: string; id: string }>(await db.execute(sql`
    ${of('word', 'words')} union all ${of('term', 'terms')} union all ${of('entity-term', 'entity_terms')} union all ${of('domain', 'domains')}
    union all select i.kind, i.item_id from appr.doc_items i join dict.purge_log p on p.kind = i.kind and p.item_id = i.item_id where i.status = 'applied' and ((${gone('before')}) or (${gone('after')}))`));
  return new Set(rows.map((r) => `${r.kind}:${r.id}`));
}

/** 용어 자동분석의 판정 입력 — 다른 시스템 전용 항목 · 신청은 처음부터 없는 것으로 본다(있고 없음에 따라 판정이 달라지지 않게) */
export async function scopedJudgeInput(db: Q, model: ModelCheckModel, system: string): Promise<JudgeDictInput> {
  const r = await readJudgeDictRows(db, judgeDictNames(model));
  const foreign = await foreignIds(db, system);
  const mine = (kind: string) => (x: { id: string }) => !foreign.has(`${kind}:${x.id}`);
  const item = (x: { after: Record<string, unknown> | null }) => !foreignItem(x.after, system);
  return judgeDictOf({
    words: r.words.filter(mine('word')), terms: r.terms.filter(mine('term')), entityTerms: r.entityTerms.filter(mine('entity-term')),
    deleted: r.deleted.filter((d) => !foreign.has(`${d.kind}:${d.itemId}`)), open: r.open.filter(item), docs: r.docs.map((d) => ({ ...d, items: d.items.filter(item) })), cands: await readCandWords(db),
  });
}

/** 제안 도메인 — 이 시스템에서 쓸 수 없는 것(다른 시스템 전용 · 없는 도메인)은 적지 않은 것으로 */
export async function checkProposalDomains<P extends StdAlignWizardPick>(db: Q, picks: readonly P[], system: string): Promise<P[]> {
  const ids = [...new Set(picks.map((p) => p.proposal?.domainId).filter((x): x is string => !!x))];
  if (!ids.length) return [...picks];
  const rows = rowsOf<{ id: string }>(await db.execute(sql`select id from dict.domains where id = any(${tarr(ids)}) and (scope = 'common' or target_system = ${system})`));
  const ok = new Set(rows.map((r) => r.id));
  return picks.map((p) => {
    if (!p.proposal?.domainId || ok.has(p.proposal.domainId)) return p;
    const { domainId: _drop, ...proposal } = p.proposal;
    return { ...p, proposal };
  });
}

/**
 * 처리 계산 사전 — 이름(모델 · 고른 행 제안) · id(고른 용어 · 연결 용어)로 고른 용어 · 엔터티 용어, 그 도메인들의 모델 타입(시스템 매핑에 있는 논리 타입만).
 * 다른 시스템 전용 용어는 늘 뺀다(F-1209 — align도 no_term). scoped(용어 자동분석)는 그런 도메인에 이어진 용어의 도메인도 가린다(noDomain = 그 용어 id).
 */
export interface AlignDict extends StdAlignDict { noDomain: ReadonlySet<string> }
export async function loadAlignDict(db: Q, model: ModelCheckModel, picks: readonly StdAlignWizardPick[], systemCode: string, dbms: string, scoped = false): Promise<AlignDict> {
  const names = new Set<string>(), ids = new Set<string>(), domIds = new Set<string>();
  for (const e of model.entities) {
    if (e.name) names.add(e.name);
    for (const a of e.attrs) if (a.name) names.add(a.name);
  }
  for (const x of Object.values(model.extra?.attrs ?? {})) if (x?.term) ids.add(x.term);
  for (const x of Object.values(model.extra?.entities ?? {})) if (x?.term) ids.add(x.term);
  for (const p of picks) {
    if (p.termId) ids.add(p.termId);
    if (p.proposal?.name) names.add(p.proposal.name);
    if (p.proposal?.domainId) domIds.add(p.proposal.domainId);
  }
  let terms = await alignTerms(db, [...names], [...ids]);
  const noDomain = new Set<string>();
  // 다른 시스템 전용 용어는 표준 맞추기(align)도 용어 자동분석처럼 없는 용어(no_term)로 본다(F-1209 · D-115) — 이름 · 연결이 남의 모델로 새지 않게
  const foreign = await foreignIds(db, systemCode);
  terms = terms.filter((t) => !foreign.has(`${t.kind}:${t.id}`));
  if (scoped) {
    terms = terms.map((t) => {
      if (!foreign.has(`domain:${t.domainId}`)) return t;
      noDomain.add(t.id);
      return { ...t, domainId: null };
    });
  }
  for (const t of terms) if (t.domainId) domIds.add(t.domainId);
  return { terms, noDomain, domainTypes: await domainTypes(db, [...domIds], systemCode, dbms) };
}

export async function alignTerms(db: Q, names: readonly string[], ids: readonly string[]): Promise<StdAlignTerm[]> {
  if (!names.length && !ids.length) return [];
  const t = rowsOf<{ id: string; name: string; abbr: string; domain_id: string; code_id: string | null; ver: number; status: StdAlignTerm['status'] }>(await db.execute(sql`
    select id, name, abbr, domain_id, code_id, ver, status from dict.terms where name = any(${tarr(names)}) or id = any(${tarr(ids)})`));
  const e = rowsOf<{ id: string; name: string; abbr: string; ver: number; status: StdAlignTerm['status'] }>(await db.execute(sql`
    select id, name, abbr, ver, status from dict.entity_terms where name = any(${tarr(names)}) or id = any(${tarr(ids)})`));
  return [
    ...t.map((r) => ({ id: r.id, kind: 'term' as const, name: r.name, abbr: r.abbr, domainId: r.domain_id, codeId: r.code_id, ver: Number(r.ver), status: r.status })),
    ...e.map((r) => ({ id: r.id, kind: 'entity-term' as const, name: r.name, abbr: r.abbr, domainId: null, ver: Number(r.ver), status: r.status })),
  ];
}

/** 도메인 id → 이 시스템의 모델 타입 */
export async function domainTypes(db: Q, ids: readonly string[], systemCode: string, dbms: string): Promise<StdAlignDict['domainTypes']> {
  if (!ids.length) return {};
  const rows = rowsOf<{ id: string; name: string; data_type: string; length: number | null; scale: number | null }>(await db.execute(sql`
    select id, name, data_type, length, scale from dict.domains where id = any(${tarr(ids)})`));
  const abs = new Set(Object.keys((await systemTypeMap(db, systemCode, dbms)).map));
  const out: Record<string, { t: string | null; len: number | null; scale: number | null }> = {};
  for (const r of rows) {
    const ty = domainModelType({ name: r.name, dataType: r.data_type, length: r.length === null ? null : Number(r.length), scale: r.scale === null ? null : Number(r.scale) }, abs);
    if (ty) out[r.id] = ty;
  }
  return out;
}

/** 지금 기준 — 작업본 순번 · 세 세대 · 판정 규칙 판 */
export async function basisNow(db: Q, srcSeq: number | null): Promise<JudgeBasis> {
  const g = await readJudgeGens(db);
  return { srcSeq, dictGen: g.dict, typeGen: g.type, policyGen: g.policy, rulesVer: JUDGE_RULES_VER };
}

/** 표준 맞추기 판정 입력 — system을 주면 다른 시스템 전용 엔터티 용어 신청은 빼고 본다(투영 · 문서 연결 단계와 같은 범위, G6F4-01) */
export const judgeInput = (db: Q, model: ModelCheckModel, system?: string): Promise<JudgeDictInput> => loadStdJudgeInput(db, model, system);
export const ctxOf = (j: JudgeDictInput): CheckCtxInput => ({ dict: j.dict.entries, open: j.dict.open ?? [] });

/**
 * 신청 연결 문서만(F-749 · 재리뷰 1 R1-03) — 연결 판정(서비스 liveLinks)은 판정 입력 가운데 docs만 쓴다(사전 단어 · 열린 신청은 일부러 비워 넘긴다).
 * judgeInput은 연결 후보 한 건에도 사전 단어 전부 · 열린 신청 · 후보를 읽었다 — 여기서는 모델이 가리키는 연결 문서(reqDoc)만 읽는다.
 * 문서 SQL · 모양은 @neodb/db readJudgeDictRows의 docs와 같고, 변환도 같은 judgeDictOf를 거친다.
 */
export async function linkedDocsOf(db: Q, model: ModelCheckModel): Promise<JudgeDictInput['docs']> {
  const ids = judgeDictNames(model).docs;
  if (!ids.length) return {};
  const r = await db.execute(sql`
    select d.id, d.step, coalesce((
      select json_agg(json_build_object('key', i.key, 'kind', i.kind, 'op', i.op, 'itemId', i.item_id, 'name', i.name, 'abbr', i.abbr, 'after', i.after, 'status', i.status) order by i.seq)
      from appr.doc_items i where i.doc_id = d.id and i.op = 'add' and i.kind in ('term', 'entity-term')), '[]'::json) as items
    from appr.documents d where d.id = any(${sql.param(ids)}::text[]) and d.type = 'dict' order by d.id`);
  type Rows = Parameters<typeof judgeDictOf>[0]['docs'];
  return judgeDictOf({ words: [], terms: [], entityTerms: [], deleted: [], open: [], docs: r.rows as unknown as Rows }).docs;
}

/** 문서를 보는 사람 · 모델의 시스템 */
export interface WaitScope { actor: Actor; system: string }

/**
 * 이어질 수 있는 신청 항목 — 목록(openTermDocs) · 미리보기 · 적용(checkWaitDocs)이 같이 쓰는 조건 하나(T-P3-602b 수정 2).
 * 진행 중(APPR_REVIEW_STEPS) 사전 신청 · 추가(op add) · 반려 안 된 항목 · 호출자가 볼 수 있는 문서(TPCB1-01 · 설계 §13.2 — 결재 상세와 같은 canUserSeeDoc) ·
 * 다른 시스템 전용이 아닌 용어(단어는 이어지지 않고 번호만 보이므로 범위를 묻지 않는다). 먼저 올린 순(created_at, id — loadStdJudgeInput 열린 신청 순서와 같음).
 */
async function waitItems(db: Q, who: WaitScope, where: SQL): Promise<Array<{ docId: string; kind: OpenDocKind; name: string }>> {
  const D = schema.documents, I = schema.docItems;
  const rows = await db.select({ docId: D.id, kind: I.kind, name: I.name, after: I.after }).from(I).innerJoin(D, eq(D.id, I.docId))
    .where(and(eq(D.type, 'dict'), inArray(D.step, [...APPR_REVIEW_STEPS]), eq(I.op, 'add'), ne(I.status, 'rejected'), inArray(I.kind, ['term', 'entity-term', 'word']), where))
    .orderBy(D.createdAt, D.id);
  // TPCB1-R1-01 — 지금 DB의 계정으로만 판정. 인증 뒤 계정이 사라졌으면 아무것도 보이지 않는다
  const seen = await liveVisibleDocs(db, who.actor, rows.map((r) => r.docId));
  return rows.filter((r) => seen.has(r.docId) && (r.kind === 'word' || !foreignItem(r.after, who.system))).map((r) => ({ docId: r.docId, kind: r.kind as OpenDocKind, name: r.name }));
}

/**
 * 신청 중 용어로 맞춤(wait_term)의 docId 확인(TP2503b-04 · D-055 ⑧) — 진행 중(APPR_REVIEW_STEPS) 사전 신청 문서이고, 대상 종류(속성 = term · 엔터티 = entity-term)의
 * 같은 이름(제안 이름, 없으면 대상의 지금 이름) 추가 항목을 반려되지 않은 채 품을 때만 인정한다. 아니면 그 고름의 docId를 빼서 rules alignChanges가 skip no_doc을 낸다.
 * 판정 기준은 602s 수정 1(D-057 ① — rules std-judge 연결 신청 확인)과 같다. 602s가 병합되면 그 공용 함수로 바꾼다(TODO 602s: rules 연결 신청 판정 함수).
 * 호출자가 볼 수 없는 문서 · 다른 시스템 전용 항목도 없는 문서와 같게 본다(T-P3-602b 수정 1 — 요청의 source는 호출자가 고르므로 화면과 상관없이).
 */
export async function checkWaitDocs<P extends StdAlignWizardPick>(db: Q, model: ModelCheckModel, picks: readonly P[], who: WaitScope): Promise<P[]> {
  const ids = [...new Set(picks.filter((p) => p.action === 'wait_term' && p.docId).map((p) => p.docId!))];
  if (!ids.length) return [...picks];
  const ok = new Set((await waitItems(db, who, inArray(schema.documents.id, ids))).map((r) => JSON.stringify([r.docId, r.kind, r.name])));
  return picks.map((p) => {
    if (p.action !== 'wait_term' || !p.docId) return p;
    // 재리뷰 04 — 엔터티는 적용 뒤에도 이름이 그대로(wait_term은 phys · doc만 씀)라 지금 이름으로, 속성은 제안 이름(없으면 지금 이름)으로 견준다
    const now = String(alignItemNow(model, p.kind, p.itemId, p.kind === 'attr' ? p.entityId : undefined)?.name ?? '');
    const name = p.kind === 'entity' ? now : (p.proposal?.name ?? now);
    if (ok.has(JSON.stringify([p.docId, p.kind === 'entity' ? 'entity-term' : 'term', name]))) return p;
    const { docId: _skip, ...rest } = p;
    return rest as P;
  });
}

/** 열린 신청 찾기 키 — 종류(term · entity-term · 승인 대기 단어 word) + 이름 */
export type OpenDocKind = 'term' | 'entity-term' | 'word';
export const openDocKey = (kind: OpenDocKind, name: string): string => JSON.stringify([kind, name]);

/**
 * 진행 중 용어 신청 문서(F-610 — 목록 wait_term 행의 doc) — 같은 종류 · 같은 이름의 이어질 수 있는 신청(waitItems) 중 먼저 올린 것.
 * 없으면 그 키는 비운다(존재 숨김). 키 = openDocKey
 */
export async function openTermDocs(db: Q, who: WaitScope, keys: ReadonlyArray<{ kind: OpenDocKind; name: string }>): Promise<Map<string, string>> {
  const names = [...new Set(keys.map((k) => k.name).filter(Boolean))];
  if (!names.length) return new Map();
  const out = new Map<string, string>();
  for (const r of await waitItems(db, who, inArray(schema.docItems.name, names))) {
    const k = openDocKey(r.kind, r.name);
    if (!out.has(k)) out.set(k, r.docId);
  }
  return out;
}

/**
 * 진행 중(APPR_REVIEW_STEPS) 사전 신청 문서 중 호출자가 볼 수 있는 id(F-740 — 신청에 연결된 행의 doc). 판정은 openTermDocs와 같다(지금 DB의 계정 · canUserSeeDoc).
 * 끝난 문서(완료 · 반려 · 회수)는 빠진다 — 목업 T-ENDED 행은 wait 없음. ended = 끝난 문서도(목록 행 docId — T-ENDED · T-DONE, F-948).
 */
export async function liveVisibleDocs(db: Q, actor: Actor, ids: readonly string[], o: { ended?: boolean } = {}): Promise<Set<string>> {
  const want = [...new Set(ids.filter(Boolean))];
  if (!want.length) return new Set();
  const D = schema.documents;
  const rows = (await db.select(DOC_COLS).from(D).where(and(inArray(D.id, want), eq(D.type, 'dict'), o.ended ? undefined : inArray(D.step, [...APPR_REVIEW_STEPS])))) as DocRow[];
  if (!rows.length) return new Set();
  const { ctx, users } = await loadRulesCtx(db);
  const me = users.get(actor.id);
  if (!me) return new Set();
  const hist = await loadHist(db, rows.map((r) => r.id));
  return new Set(rows.filter((r) => canUserSeeDoc(ctx, me, toApprovalDoc(r, hist.get(r.id) ?? []))).map((r) => r.id));
}

/** 도메인 이름 → 지금 사전 id(도메인 추정 표 이름 — U-14) */
export async function domainIdsByName(db: Q, names: readonly string[]): Promise<Map<string, string>> {
  if (!names.length) return new Map();
  const rows = rowsOf<{ id: string; name: string }>(await db.execute(sql`select id, name from dict.domains where name = any(${tarr(names)}) and status = 'active' order by id`));
  const out = new Map<string, string>();
  for (const r of rows) if (!out.has(r.name)) out.set(r.name, r.id);
  return out;
}
