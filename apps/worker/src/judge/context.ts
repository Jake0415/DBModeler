// 판정 입력 읽기(T-P2-502 — 설계 §13.3 · §13.8 ‘입력을 명시적으로’). 모델(작업본 · 확정본/제출본)과 사전 · 정책 · 신청 문서를 읽어
// @neodb/rules stdJudge 입력으로 만든다. 사전 읽기 규칙은 602 apps/api model-check.ctx.ts loadStdJudgeInput과 같다(앱끼리 가져올 수 없음 — 공용화는 F-558).
import { sql } from 'drizzle-orm';
import { APPR_REVIEW_STEPS, defaultCheckPolicy, type CheckDictEntry, type CheckItem, type CheckKind, type CheckOpenItem, type Dbms, type DictItemOp } from '@neodb/domain';
import type { Db, DbTx } from '@neodb/db';
import { toDdlExtra, toSnapshot, type Snapshot } from '@neodb/model-doc';
import type { DdlExtra, ModelCheckModel, StdAlignTerm, StdJudgeDict, StdJudgeDoc, StdJudgeOptions } from '@neodb/rules';
import { loadDoc } from '../intake/plan-context.js';

type Q = Db | DbTx;
const tarr = (xs: readonly string[]) => sql`array[${sql.join(xs.map((x) => sql`${x}`), sql`, `)}]::text[]`;
const rowsOf = <T>(r: { rows: unknown[] }) => r.rows as T[];

/**
 * 스냅샷(model-doc toSnapshot 결과 · model.snapshots.body) → rules ModelCheckModel. 모델 만들기는 이 함수 한 곳.
 * - 스냅샷은 이미 살아 있는 항목만(liveItems — 지운 항목 없음, §13.1 304줄).
 * - extra(표준 표시 속성 s · reqDoc · exReason · term, 엔터티 reqDoc · term · uks, 관계 noFk): model-doc toDdlExtra(F-572 · T-P2-602s) —
 *   api 확정 신청 검증(model-check.ctx checkModelOf)과 같은 변환이라 투영 code · reason이 신청 판정과 같다.
 *   본문에 이미 extra가 있으면(이전 판 · 직접 만든 사본) 그 위에 문서 표시를 항목 · 칸 단위로 덮는다. 표시가 없는 속성은 이름으로 판정한다.
 */
export function modelOfSnapshot(snap: Snapshot | Record<string, unknown> | null | undefined): ModelCheckModel {
  const b = (snap ?? {}) as Record<string, unknown>;
  const entities = (Array.isArray(b.entities) ? b.entities : []) as Array<Record<string, unknown>>;
  const relations = Array.isArray(b.relations) ? b.relations : [];
  const base = b.extra && typeof b.extra === 'object' ? (b.extra as DdlExtra) : undefined;
  const norm = entities.filter((e) => e && typeof e === 'object').map((e) => ({ ...e, attrs: Array.isArray(e.attrs) ? e.attrs : [] }));
  // DocDdlExtra → DdlExtra 대입 — 두 모양이 어긋나면 여기서 타입 오류(구조 고정)
  const fromDoc: DdlExtra = toDdlExtra({ entities: norm, relations } as unknown as Parameters<typeof toDdlExtra>[0]);
  const extra = mergeExtra(base, fromDoc);
  return { entities, relations, ...(extra ? { extra } : {}) } as unknown as ModelCheckModel;
}

/** 본문 extra 위에 문서 표시를 항목(id) · 칸 단위로 덮는다(api model-check.ctx mergeExtra와 같은 규칙 — 앱끼리 가져올 수 없음, 공용화 F-558). 비면 undefined */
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

/** 판정 원본 — 작업본(edit: 문서 재생 · 마지막 순번) 또는 확정본/제출본(review · confirmed: 그 버전 스냅샷 본문 · 해시) */
export interface JudgeSource {
  areaId: string;
  ver: number;
  systemCode: string;
  srcKind: 'work' | 'snap';
  srcSeq: number | null;
  snapHash: string | null;
  model: ModelCheckModel;
}

/**
 * 그 버전의 원본을 읽는다 — 버전 · 영역(삭제 보관 제외)이 없으면 null.
 * 작업본은 apps/worker intake plan-context.ts loadDoc(체크포인트 + 뒤 갱신 — F-419로 고치지 않고 가져다 씀) → toSnapshot. 문서가 아직 없으면 빈 모델 · 순번 0.
 * 확정본 · 제출본은 snapshots.body 그대로(제출 때 toSnapshot으로 만든 본문).
 */
export async function readJudgeSource(db: Q, areaId: string, ver: number): Promise<JudgeSource | null> {
  const [v] = rowsOf<{ state: 'edit' | 'review' | 'confirmed'; system_code: string; hash: string | null; body: Record<string, unknown> | null }>(await db.execute(sql`
    select v.state, a.system_code, s.hash, s.body from model.model_versions v join catalog.areas a on a.id = v.area_id and a.deleted_at is null
    left join model.snapshots s on s.id = v.snapshot_id where v.area_id = ${areaId} and v.ver = ${ver}`));
  if (!v) return null;
  if (v.state === 'edit') {
    const d = await loadDoc(db, areaId, ver);
    return { areaId, ver, systemCode: v.system_code, srcKind: 'work', srcSeq: d?.seq ?? 0, snapHash: null, model: modelOfSnapshot(d ? toSnapshot(d.doc) : null) };
  }
  if (!v.hash) return null;
  return { areaId, ver, systemCode: v.system_code, srcKind: 'snap', srcSeq: null, snapHash: v.hash, model: modelOfSnapshot(v.body) };
}

/** 살아 있는(지운 표시 없음 · 참조 아님) 엔터티 · 속성 이름 · 연결 신청 문서 · 연결 용어 id(extra) */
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

const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);
const strs = (v: unknown): string[] | undefined => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : undefined);
/**
 * 결재 중 사전 신청 항목 → 검사 항목 — apps/api dict-check.ctx toCheckItem과 같은 규칙(변경 항목은 after의 이름 · 약어, 앞뒤 공백 다듬음 · after 칸 이름 바꿈).
 * 열린 신청은 단어 · 용어 · 엔터티 용어 추가만 읽으므로 코드 칸(codeScope · sys)은 없다.
 */
export function openItemOf(r: { key: string; kind: CheckKind; op: DictItemOp; item_id: string | null; name: string; abbr: string | null; after: Record<string, unknown> | null }): CheckItem {
  const a = r.after ?? {};
  const out: CheckItem = { key: r.key, kind: r.kind, op: r.op, name: str(a.name)?.trim() || r.name, abbr: str(a.abbr)?.trim() || (r.abbr ?? '') };
  if (r.item_id) out.id = r.item_id;
  const dom = str(a.dom); if (dom) out.dom = dom;
  const eng = str(a.eng); if (eng !== undefined) out.eng = eng;
  const desc = str(a.description); if (desc !== undefined) out.desc = desc;
  const syn = strs(a.synonyms); if (syn) out.syn = syn;
  const forbid = strs(a.forbidden); if (forbid) out.forbid = forbid;
  if (typeof a.isFormat === 'boolean') out.isFormat = a.isFormat;
  return out;
}

export interface JudgeInput {
  dict: StdJudgeDict;
  opts: StdJudgeOptions;
  /** judgeRefs · 투영 term_id · domain_id에 쓰는 용어(속성 = 용어, 엔터티 = 엔터티 용어) */
  terms: StdAlignTerm[];
}

/**
 * 사전 · 정책 읽기 — 602 loadStdJudgeInput과 같은 규칙(대응표는 완료 보고):
 * - 단어 전부 · 모델 속성 이름과 같은 용어(+ extra 연결 용어 id) · 엔터티 이름과 같은 엔터티 용어. 삭제 보관 · 영구 삭제 로그 · 후보 대기열은 표가 없어(P3) 빈 목록.
 * - 열린 신청: 결재 중(APPR_REVIEW_STEPS) 사전 문서의 반려되지 않은 추가(op add) 항목(단어 · 용어 · 엔터티 용어) — 문서 번호는 싣지 않는다(doc null).
 * - 연결 신청 문서(extra reqDoc): 사전 신청 문서만 — 단계 + 용어 · 엔터티 용어 추가 항목(종류 · 이름) + 항목별 반려된 이름.
 * - 검수 기준: defaultCheckPolicy(602 policyForCheckVer와 같음 — appr.org_policies는 결재 정책(finalDict · selfAppr)만이라 검수 기준 칸이 없다). dbms = 시스템 DBMS.
 * - 비대상 규칙: 기본(STD_NA_RULES — 저장 표가 없다).
 * 읽기 오류는 그대로 던진다 — 빈 사전으로 판정해 전부 미등록으로 덮지 않는다(할 일 6).
 */
export async function loadJudgeInput(db: Q, model: ModelCheckModel, systemCode: string): Promise<JudgeInput> {
  const n = namesOf(model);
  const [sys] = rowsOf<{ dbms: Dbms }>(await db.execute(sql`select dbms from catalog.systems where code = ${systemCode}`));
  const words = rowsOf<{ id: string; name: string; abbr: string; ver: number; status: 'active' | 'retired'; syn: string[]; forbid: string[]; is_format: boolean; cls: string | null }>(
    await db.execute(sql`select w.id, w.name, w.abbr, w.ver, w.status, w.synonyms as syn, w.forbidden as forbid, w.is_format, c.name as cls
      from dict.words w left join dict.domain_classes c on c.id = w.domain_class_id`));
  type TermRow = { id: string; name: string; abbr: string; ver: number; status: 'active' | 'retired'; domain_id: string | null; code_id: string | null };
  const terms = n.attrs.length || n.termIds.length ? rowsOf<TermRow>(await db.execute(sql`select id, name, abbr, ver, status, domain_id, code_id from dict.terms
      where name = any(${tarr(n.attrs)}) or id = any(${tarr(n.termIds)})`)) : [];
  const ents = n.entities.length || n.termIds.length ? rowsOf<Omit<TermRow, 'domain_id' | 'code_id'>>(await db.execute(sql`select id, name, abbr, ver, status from dict.entity_terms
      where name = any(${tarr(n.entities)}) or id = any(${tarr(n.termIds)})`)) : [];
  const entries: CheckDictEntry[] = [
    ...words.map((w) => ({ id: w.id, kind: 'word' as const, name: w.name, abbr: w.abbr, ver: Number(w.ver), status: w.status, syn: w.syn, forbid: w.forbid, isFormat: w.is_format, ...(w.cls ? { cls: w.cls } : {}) })),
    ...terms.map((t) => ({ id: t.id, kind: 'term' as const, name: t.name, abbr: t.abbr, ver: Number(t.ver), status: t.status })),
    ...ents.map((t) => ({ id: t.id, kind: 'entity-term' as const, name: t.name, abbr: t.abbr, ver: Number(t.ver), status: t.status })),
  ];
  const openRows = rowsOf<{ key: string; kind: CheckKind; op: DictItemOp; item_id: string | null; name: string; abbr: string | null; after: Record<string, unknown> | null }>(
    await db.execute(sql`select i.key, i.kind, i.op, i.item_id, i.name, i.abbr, i.after from appr.doc_items i join appr.documents d on d.id = i.doc_id
      where d.type = 'dict' and d.step = any(${tarr(APPR_REVIEW_STEPS)}) and i.status <> 'rejected' and i.op = 'add' and i.kind in ('word', 'term', 'entity-term')
      order by d.created_at, d.id, i.seq`));
  const open: CheckOpenItem[] = openRows.map((r) => ({ doc: null, item: openItemOf(r) }));
  const docs: Record<string, StdJudgeDoc> = {};
  if (n.docs.length) {
    // 사전 신청 문서만(type = 'dict') · 용어 · 엔터티 용어 추가 항목(반려 포함) — 연결 확인은 rules stdJudge(TP2602s-01).
    // 이름은 사전 항목 변환(openItemOf)을 그대로 거친다(after.name 우선 · JS trim — TP2602s-R1-01), 반려는 그 항목의 상태로
    type DocItemRow = { key: string; kind: CheckKind; op: DictItemOp; item_id: string | null; name: string; abbr: string | null; after: Record<string, unknown> | null; status: string };
    const ds = rowsOf<{ id: string; step: string; items: DocItemRow[] }>(await db.execute(sql`select d.id, d.step,
      coalesce((select json_agg(json_build_object('key', i.key, 'kind', i.kind, 'op', i.op, 'item_id', i.item_id, 'name', i.name, 'abbr', i.abbr, 'after', i.after, 'status', i.status) order by i.seq)
        from appr.doc_items i where i.doc_id = d.id and i.op = 'add' and i.kind in ('term', 'entity-term')), '[]'::json) as items
      from appr.documents d where d.id = any(${tarr(n.docs)}) and d.type = 'dict'`));
    for (const d of ds) docs[d.id] = { step: d.step, items: d.items.map((r) => ({ kind: r.kind, name: openItemOf(r).name, ...(r.status === 'rejected' ? { rejected: true } : {}) })) };
  }
  const policy = defaultCheckPolicy();
  return {
    dict: { entries, open, purged: [], cands: [] },
    opts: { policy, ...(sys ? { dbms: sys.dbms } : {}), docs },
    terms: [
      ...terms.map((t) => ({ id: t.id, kind: 'term' as const, name: t.name, abbr: t.abbr, domainId: t.domain_id, codeId: t.code_id, ver: Number(t.ver), status: t.status })),
      ...ents.map((t) => ({ id: t.id, kind: 'entity-term' as const, name: t.name, abbr: t.abbr, domainId: null, ver: Number(t.ver), status: t.status })),
    ],
  };
}
