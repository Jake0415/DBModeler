import type { CheckDictEntry, CheckItem, CheckKind, CheckOpenItem, DictItemOp, DictKind } from '@neodb/domain';
import type { ModelCheckModel } from './model-check.js';
import type { StdAlignTerm } from './std-align.js';
import type { StdJudgeDict, StdJudgeDoc } from './std-judge.js';

/**
 * 판정 입력 조립(T-P3-011 — F-558 · F-809). 사전 읽기가 api(model-check.ctx loadStdJudgeInput) · worker(judge/context loadJudgeInput)에 따로 있던 것을 한 곳으로:
 *   judgeDictNames(모델) → @neodb/db readJudgeDictRows(db, names) → judgeDictOf(rows) → stdJudge(model, dict, { docs, entityTerms: terms, … }).
 * 순수 함수 — DB는 @neodb/db judge-dict.ts가 행만 읽는다(db 패키지는 rules를 import하지 않으므로 행 모양은 여기 JudgeDictRows와 구조가 같다).
 *
 * 삭제된 용어(FB-4 · MD-51 — 연결 끊김): 삭제 신청이 승인돼도 사전 행은 폐기(retired)로 남는다(영구 삭제 전 — apps/api apply.sql changeSet).
 * 그래서 사전 상태만으로는 ‘사용 중지’와 가를 수 없고, 반영된(status applied) 삭제 항목(appr.doc_items op delete)이 원천이다(rows.deleted):
 *   사전에 행이 남아 있으면 그 항목을 삭제 보관(archived)으로, 행이 없으면(영구 삭제) 이름을 purged로 넣는다. 다시 쓰이게 된(active) 항목은 읽는 쪽이 뺀다.
 */
export interface JudgeDictNames { attrs: string[]; entities: string[]; docs: string[]; termIds: string[] }

export interface JudgeWordRow { id: string; name: string; abbr: string; ver: number; status: 'active' | 'retired'; syn: string[]; forbid: string[]; isFormat: boolean; cls: string | null }
export interface JudgeTermRow { id: string; name: string; abbr: string; ver: number; status: 'active' | 'retired'; domainId: string | null; codeId: string | null }
export type JudgeEntityTermRow = Omit<JudgeTermRow, 'domainId' | 'codeId'>;
/** 반영된 삭제 항목 — exists = 사전에 행이 남아 있음(폐기), 아니면 영구 삭제 */
export interface JudgeDeletedRow { kind: 'term' | 'entity-term'; itemId: string; name: string; exists: boolean }
export interface JudgeItemRow { key: string; kind: CheckKind; op: DictItemOp; itemId: string | null; name: string; abbr: string | null; after: Record<string, unknown> | null }
export interface JudgeDocRow { id: string; step: string; items: ReadonlyArray<JudgeItemRow & { status: string }> }
export interface JudgeDictRows {
  words: readonly JudgeWordRow[];
  terms: readonly JudgeTermRow[];
  entityTerms: readonly JudgeEntityTermRow[];
  deleted: readonly JudgeDeletedRow[];
  /** 결재 중 사전 문서의 반려되지 않은 추가 항목(단어 · 용어 · 엔터티 용어) */
  open: readonly JudgeItemRow[];
  /** 연결 신청 문서(사전 신청만 — 용어 · 엔터티 용어 추가 항목) */
  docs: readonly JudgeDocRow[];
  /** 후보 대기열 단어 이름(대기 · 신청 전환 — T-P3-201 @neodb/db readCandWords). 없으면 빈 목록 */
  cands?: readonly string[];
}

/** 이 모델을 판정하려면 사전에서 읽어야 할 이름 · id — 살아 있는(지움 · 참조 아님) 엔터티 · 속성 이름, 표시의 연결 신청 문서 · 용어 id */
export function judgeDictNames(model: ModelCheckModel): JudgeDictNames {
  const attrs = new Set<string>(), entities = new Set<string>(), docs = new Set<string>(), termIds = new Set<string>();
  for (const e of model.entities) {
    if (e.del != null || e.ref) continue;
    if (e.name) entities.add(e.name);
    for (const a of e.attrs) if (a.del == null && a.name) attrs.add(a.name);
  }
  for (const x of [...Object.values(model.extra?.attrs ?? {}), ...Object.values(model.extra?.entities ?? {})]) {
    if (x?.reqDoc) docs.add(x.reqDoc);
    if (x?.term) termIds.add(x.term);
  }
  return { attrs: [...attrs], entities: [...entities], docs: [...docs], termIds: [...termIds] };
}

const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);
const strs = (v: unknown): string[] | undefined => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : undefined);

/** 신청 항목 → 검사 항목 — 변경 항목은 신청 값(after)의 이름 · 약어(앞뒤 공백 다듬음). 판정이 읽는 칸만 */
export function judgeOpenItem(r: JudgeItemRow): CheckItem {
  const a = r.after ?? {};
  const out: CheckItem = { key: r.key, kind: r.kind, op: r.op, name: str(a.name)?.trim() || r.name, abbr: str(a.abbr)?.trim() || (r.abbr ?? '') };
  if (r.itemId) out.id = r.itemId;
  const dom = str(a.dom); if (dom) out.dom = dom;
  const eng = str(a.eng); if (eng !== undefined) out.eng = eng;
  const desc = str(a.description); if (desc !== undefined) out.desc = desc;
  const syn = strs(a.synonyms); if (syn) out.syn = syn;
  const forbid = strs(a.forbidden); if (forbid) out.forbid = forbid;
  if (typeof a.isFormat === 'boolean') out.isFormat = a.isFormat;
  return out;
}

export interface JudgeDictInput {
  dict: StdJudgeDict;
  docs: Record<string, StdJudgeDoc>;
  /** 용어 · 엔터티 용어(judgeRefs · stdJudge entityTerms · 투영 term_id) */
  terms: StdAlignTerm[];
}

/** 읽은 행 → stdJudge 입력 */
export function judgeDictOf(rows: JudgeDictRows): JudgeDictInput {
  const gone = new Set(rows.deleted.filter((d) => d.exists).map((d) => `${d.kind}|${d.itemId}`));
  const statusOf = (kind: 'term' | 'entity-term', t: { id: string; status: 'active' | 'retired' }): StdAlignTerm['status'] =>
    t.status === 'retired' && gone.has(`${kind}|${t.id}`) ? 'archived' : t.status;
  const entry = (kind: DictKind, t: JudgeEntityTermRow, status: CheckDictEntry['status']): CheckDictEntry => ({ id: t.id, kind, name: t.name, abbr: t.abbr, ver: Number(t.ver), status });
  const entries: CheckDictEntry[] = [
    ...rows.words.map((w) => ({ ...entry('word', w, w.status), syn: [...w.syn], forbid: [...w.forbid], isFormat: w.isFormat, ...(w.cls ? { cls: w.cls } : {}) })),
    ...rows.terms.map((t) => entry('term', t, statusOf('term', t))),
    ...rows.entityTerms.map((t) => entry('entity-term', t, statusOf('entity-term', t))),
  ];
  // 문서 번호는 싣지 않는다(doc null) — 판정 입력이지 열람이 아니다
  const open: CheckOpenItem[] = rows.open.map((r) => ({ doc: null, item: judgeOpenItem(r) }));
  const docs: Record<string, StdJudgeDoc> = {};
  for (const d of rows.docs) docs[d.id] = { step: d.step, items: d.items.map((r) => ({ kind: r.kind, name: judgeOpenItem(r).name, ...(r.status === 'rejected' ? { rejected: true } : {}) })) };
  return {
    dict: { entries, open, purged: [...new Set(rows.deleted.filter((d) => d.kind === 'term' && !d.exists).map((d) => d.name))], cands: [...(rows.cands ?? [])] },
    docs,
    terms: [
      ...rows.terms.map((t): StdAlignTerm => ({ id: t.id, kind: 'term', name: t.name, abbr: t.abbr, domainId: t.domainId, codeId: t.codeId, ver: Number(t.ver), status: statusOf('term', t) })),
      ...rows.entityTerms.map((t): StdAlignTerm => ({ id: t.id, kind: 'entity-term', name: t.name, abbr: t.abbr, domainId: null, ver: Number(t.ver), status: statusOf('entity-term', t) })),
    ],
  };
}
