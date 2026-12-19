/**
 * 표준 맞추기 BE 순수 계산(T-P2-503b) — 판정 · 처리 계산 자체는 @neodb/rules(stdJudge · alignActions · alignChanges · alignStale · judgeCounts) 하나.
 * 여기는 그 앞뒤만: 스냅샷 → 판정 입력 모델 · 도메인 → 모델 타입 · 제안 · 요약 · 고친 모델 · 재검토 합치기 · bulk 요청 · 투영 행 → 응답 행 · collab 실패 대응.
 */
import { createHash } from 'node:crypto';
import {
  STD_ALIGN_AMBIGUOUS, STD_ALIGN_MODEL_ACTIONS, STD_JUDGE_STATES, STD_REASON_LABEL,
  type AlignBasisPart, type CheckPolicy, type Dbms, type JudgeBasis, type JudgeGens, type JudgeHeadState, type StdAlignField, type StdAlignItemKind,
  type StdAlignReviewItem, type StdAlignSummary, type StdAlignWizardAction, type StdAlignWizardChange, type StdAlignWizardPick, type StdAlignValue, type StdAlignValues, type StdJudgeCode, type StdJudgeCounts, type StdJudgeState, type StdReason,
  type StdStatus,
} from '@neodb/domain';
import { toDdlExtra, type BatchFailure, type BatchRequest, type BatchReviewItem, type EntitySnap, type RelationSnap, type TermSig } from '@neodb/model-doc';
import {
  alignActions, alignAttrNow, alignAttrOwners, attrRuleProblems, firstBlock, stdJudge, stdNaMatch, type AlignAttrRef,type CheckCtxInput, type JudgeDictInput, type ModelCheckModel, type StdAlignTerm, type StdAlignType, type StdJudgeRow,
} from '@neodb/rules';
import type { AppError } from '../common/errors.js';
import { fail } from '../common/errors.js';
import { decomposeCached } from '../common/decompose-index.js';
import { collabFailureError } from '../model-imports/collab-apply.client.js';
import type { BulkAlignItem, BulkAlignPayload } from './bulk-payload.js';
import type { AlignSource } from './std-align-input.js';

type Snap = { entities: readonly EntitySnap[]; relations: readonly RelationSnap[] };
type Mut<T> = { -readonly [K in keyof T]: T[K] };

/** 감사 동작 이름 — 결과 불명 복구가 이 이름 + after.requestKey로 커밋 여부를 찾는다 */
export const ALIGN_AUDIT_ACT = '표준 맞추기 적용';
/** 요청한 화면 → 감사 동작 이름(되돌릴 시점 이름도 이것으로 — ‘… 직전’) */
export const ALIGN_ACTS: Readonly<Record<AlignSource, string>> = { align: ALIGN_AUDIT_ACT, wizard: '용어 자동분석 반영' };
/** 502 깨우기 채널(apps/worker judge/scan.ts JUDGE_WAKE_CHANNEL과 같은 문자열 — 시험으로 고정) */
export const JUDGE_WAKE_CHANNEL = 'neodb_judge_wake';
export const wakePayload = (areaId: string, ver: number): string => `${areaId}:${ver}`;

/**
 * 스냅샷(지운 항목 없음) → rules 판정 입력 모델. 표준 칸은 model-doc toDdlExtra(602m)로 extra에 싣는다.
 * 속성 도메인은 toDdlExtra가 extra.attrs[id].domain으로 싣는다. 속성 id는 엔터티 안에서만 고유하므로(D-057 — 겹친 id는 toDdlExtra가 뺀다) 겹친 id의 도메인은
 * 속성 자신의 domain 칸에 싣는다(F-052 — 다른 엔터티의 값이 섞이지 않게).
 */
export function modelOfSnapshot(snap: Snap): ModelCheckModel {
  const extra = toDdlExtra(snap) as Mut<NonNullable<ModelCheckModel['extra']>>;
  const seen = new Set<string>(), dup = new Set<string>();
  for (const e of snap.entities) for (const a of e.attrs) (seen.has(a.id) ? dup : seen).add(a.id);
  // F-1212 · TP6G7A2-03 — 겹친 id의 표준 표시(용어 · 상태 · 신청 문서 · 사유 · 후보)는 엔터티별로(엔터티 하나만 담아 toDdlExtra — collab bulk와 같은 읽기)
  const attrsBy: Record<string, NonNullable<NonNullable<ModelCheckModel['extra']>['attrs']>> = Object.create(null) as Record<string, never>;
  for (const e of snap.entities) {
    if (!e.attrs.some((a) => dup.has(a.id))) continue;
    const own = toDdlExtra({ entities: [e], relations: [] }).attrs;
    if (own) attrsBy[e.id] = own as NonNullable<NonNullable<ModelCheckModel['extra']>['attrs']>;
  }
  return {
    ...(Object.keys(attrsBy).length ? { attrsBy } : {}),
    entities: snap.entities.map((e) => ({
      id: e.id, name: e.name, phys: e.phys, desc: e.desc, ref: e.ref ? { area: e.ref.area, id: e.ref.id } : null,
      attrs: e.attrs.map((a) => ({ id: a.id, name: a.name, phys: a.phys, type: a.type, len: a.len, scale: a.scale, pk: a.pk, nn: a.nn, desc: a.desc, ...(dup.has(a.id) ? { domain: a.dom ?? null } : {}) })),
    })),
    relations: snap.relations.map((r) => ({ id: r.id, from: r.from, to: r.to, kind: r.kind, onDelete: r.onDelete, fk: r.fk.map((f) => ({ child: f.child, parent: f.parent })) })),
    ...(Object.keys(extra).length ? { extra } : {}),
  } as ModelCheckModel;
}

const DATA_TYPE_AB: Readonly<Record<string, string>> = {
  CHAR: 'C', NCHAR: 'C', VARCHAR: 'V', VARCHAR2: 'V', NVARCHAR: 'V', NVARCHAR2: 'V', NUMERIC: 'N', NUMBER: 'N', DECIMAL: 'N', DATE: 'D', DATETIME: 'T', TIMESTAMP: 'T',
  CLOB: 'L', TEXT: 'L', BLOB: 'B',
};

/**
 * 도메인 → 모델 타입(논리 타입 축약 · 길이 · 소수 — model-doc 속성 칸). abs = 그 시스템 타입 매핑(systemTypeMap)에 있는 논리 타입.
 * 목업 parseDomName(app.js 524줄)처럼 도메인 이름 끝의 축약(최대 3자, 매핑에 있는 것)을 먼저 보고, 없으면 사전 데이터타입 원문(VARCHAR · NUMERIC …)으로 고른다.
 * 길이 · 소수는 사전 값, 없으면 이름의 숫자. 매핑에 없으면 null(타입을 바꾸지 않음 — rules StdAlignDict.domainTypes 주석).
 */
export function domainModelType(d: { name: string; dataType: string; length: number | null; scale: number | null }, abs: ReadonlySet<string>): StdAlignType | null {
  let ab: string | null = null;
  let nLen: number | null = null, nScale: number | null = null;
  const m = /^(.*?)([A-Z]+)(\d*)(?:[,_](\d+))?$/.exec(d.name.trim());
  if (m) {
    const run = m[2]!;
    for (let k = Math.min(3, run.length); k >= 1; k--) {
      const c = run.slice(-k);
      if (abs.has(c) && (m[1]! + run.slice(0, run.length - k)).trim()) { ab = c; break; }
    }
    if (ab) { nLen = m[3] ? Number(m[3]) : null; nScale = m[4] ? Number(m[4]) : null; }
  }
  if (!ab) {
    const b = DATA_TYPE_AB[d.dataType.toUpperCase().replace(/\(.*$/, '').trim()];
    if (b && abs.has(b)) ab = b;
  }
  if (!ab) return null;
  return { t: ab, len: d.length ?? nLen, scale: d.scale ?? nScale };
}

/**
 * 도메인 추정(U-14 — 목업 standardize.html 136 ~ 141줄 domFor, 용어 마법사와 같은 분류어 표 · 영역 관례). @neodb/rules에 같은 함수가 없어(parseDomName만 있음) 여기 둔다.
 * 이름 끝 분류어가 표에 없으면 null. 영역 관례 = 그 모델에서 표준(s ok) · 도메인이 있는 속성 중 같은 분류어로 끝나는 것의 도메인 최빈(같으면 먼저 나온 것) — 이미 사전 id.
 * 관례가 없으면 표의 도메인 이름을 지금 사전 id로(byName — 없으면 null).
 */
export const DOM_BY_LAST: ReadonlyArray<readonly [string, string]> = [
  ['전화번호', '전화번호V20'], ['일자', '연월일C8'], ['일시', '일시T'], ['년월', '연월C6'], ['명', '명V100'], ['ID', 'ID V10'], ['코드', '코드C2'], ['금액', '금액N15'], ['내용', '내용V1000'],
  ['순번', '일련번호N10'], ['여부', '여부C1'], ['번호', '번호V20'], ['수량', '수량N15'], ['시간', '시간N7'], ['일수', '일수N5'], ['주소', '주소V200'], ['이메일', '이메일V100'], ['율', '율N5'],
  ['단가', '금액N18'], ['액', '금액N15'],
];
const lastOf = (name: string) => DOM_BY_LAST.find(([x]) => name.endsWith(x));
export function estimateDomain(name: string, model: ModelCheckModel, byName: ReadonlyMap<string, string>): string | null {
  return domainEstimator(model, byName)(name);
}
/**
 * 도메인 추정기 — 영역 관례(분류어 → 가장 많이 쓴 도메인)를 모델 한 번 훑어 미리 센다(F-607 · TP2503b-R2-01: 목록 행마다 모델 전체 속성을 훑지 않게).
 * 결과는 estimateDomain과 같다: 분류어마다 처음 나온 순서의 도메인 중 가장 많은 것(같은 수면 먼저 나온 것), 없으면 분류어 표의 도메인 id.
 */
export function domainEstimator(model: ModelCheckModel, byName: ReadonlyMap<string, string>): (name: string) => string | null {
  const conv = new Map<string, Map<string, number>>();
  const ex = model.extra?.attrs ?? {};
  for (const e of model.entities) for (const a of e.attrs) {
    const x = ex[a.id];
    const last = x?.s === 'ok' && x.domain ? lastOf(a.name)?.[0] : undefined;
    if (!last || !x?.domain) continue;
    const m = conv.get(last) ?? new Map<string, number>();
    m.set(x.domain, (m.get(x.domain) ?? 0) + 1);
    conv.set(last, m);
  }
  const best = new Map<string, string>();
  for (const [last, m] of conv) {
    let b: string | null = null, n = 0;
    for (const [d, c] of m) if (c > n) { b = d; n = c; }
    if (b) best.set(last, b);
  }
  return (name) => {
    const hit = lastOf(name);
    if (!hit) return null;
    return best.get(hit[0]) ?? byName.get(hit[1]) ?? null;
  };
}
/** 추정에 쓰는 분류어 표의 도메인 이름 전부(사전 id 조회용) */
export const DOM_BY_LAST_NAMES: readonly string[] = [...new Set(DOM_BY_LAST.map(([, d]) => d))];

/** 제안 없음(목업 standardize.html 181줄 미등록 행 pr = { term: '', phys: '', dom: '' }) */
const NO_PROPOSAL = { termId: null, name: '', phys: '', domainId: null } as const;

/**
 * 제안(목록 · 이름 판정 행 아랫줄) — 연결 용어 · 같은 이름의 유효 용어면 그 용어, 아니면 분해 약어 + 추정 도메인(domainOf — U-14).
 * 미등록 단어 행(st unreg — W-UNREG · W-PEND · W-CAND)은 제안 없음(빈 값 — 목업 181줄). 그 밖의 행에서 분해 조각 가운데 약어가 없는 것(사전에 없는 단어)이 있으면
 * 물리명만 빈 값 — 사전에 없는 글자를 그대로 이어 ‘빙글_CD’ 같은 한글 물리명을 만들지 않는다(T-P2-505b · S-16 버그 3 · TP2505b-02).
 */
export function proposalOf(
  row: { kind: StdAlignItemKind; name: string; termId: string | null; st?: StdJudgeState | null }, terms: readonly StdAlignTerm[], ctx: CheckCtxInput, domainOf: (name: string) => string | null = () => null,
): { termId: string | null; name: string; phys: string; domainId: string | null } | null {
  if (row.st === 'unreg') return { ...NO_PROPOSAL };
  const tk = row.kind === 'entity' ? 'entity-term' : 'term';
  const live = (t: StdAlignTerm) => t.kind === tk && t.ver > 0 && t.status === 'active';
  const byName = terms.find((x) => live(x) && x.name === row.name);
  // 엔터티 ‘사전에 있음’(T-HAVE) 행은 판정이 같은 이름 사용 중 엔터티 용어로 낸 것 — 기존 연결(물리명이 다른 용어)이 아니라 그 용어를 제안 · 적용한다(BH-standardize-069 · G6F4-R1-01)
  const t = (row.kind === 'entity' && row.st === 'okapply' ? byName : undefined) ?? (row.termId ? terms.find((x) => x.id === row.termId && live(x)) : undefined) ?? byName;
  if (t) return { termId: t.id, name: t.name, phys: t.abbr, domainId: t.domainId };
  if (!row.name) return null;
  // 같은 ctx로 쪽의 행마다 부른다 — 분해 색인을 ctx마다 한 번(F-607 · F-749, 결과는 decomposeName과 같다)
  const parts = decomposeCached(row.name, ctx).parts;
  // TP2505b-02 — 약어 없는 조각이 있으면 물리명만 비운다(이름은 유지 — 엔터티 T-WAIT은 그 이름으로 진행 중 문서를 찾는다, 목업 156줄)
  const phys = parts.some((p) => !p.abbr) ? '' : parts.map((p) => p.abbr).join('_');
  return { termId: null, name: row.name, phys, domainId: row.kind === 'attr' ? domainOf(row.name) : null };
}

/** 바꿀 값(after)을 메모리 모델에 반영 — 요약 left(적용 뒤 다시 판정)용. 원본 모델은 바꾸지 않는다 */
export function applyChanges(model: ModelCheckModel, changes: readonly StdAlignWizardChange[]): ModelCheckModel {
  const ex = model.extra ?? {};
  const xa: Record<string, Record<string, unknown>> = Object.fromEntries(Object.entries(ex.attrs ?? {}).map(([k, v]) => [k, { ...v }]));
  const xe: Record<string, Record<string, unknown>> = Object.fromEntries(Object.entries(ex.entities ?? {}).map(([k, v]) => [k, { ...v }]));
  // 한 항목에 변경이 둘일 수 있다(예외로 둔 자식 FK + 부모 다시 연결의 타입 맞춤 — F-052): 칸을 합친다
  const by = new Map<string, Pick<StdAlignWizardChange, 'fields'>>();
  for (const c of changes) {
    if (c.skip || !Object.keys(c.fields).length) continue;
    const k = c.kind === 'attr' ? `attr:${c.entityId}:${c.itemId}` : `entity:${c.itemId}`;
    by.set(k, { fields: { ...by.get(k)?.fields, ...c.fields } });
  }
  const setX = (m: Record<string, unknown>, k: string, v: StdAlignValue) => { if (v === null || v === '' || v === false) delete m[k]; else m[k] = v; };
  const entities = model.entities.map((e) => {
    const ce = by.get(`entity:${e.id}`);
    const ne = { ...e, attrs: e.attrs.map((a) => ({ ...a })) };
    if (ce) {
      const f = ce.fields;
      const m = (xe[e.id] ??= {});
      if (f.phys) ne.phys = String(f.phys.after ?? '');
      if (f.term) setX(m, 'term', f.term.after);
      if (f.doc) setX(m, 'reqDoc', f.doc.after);
      if (f.s) setX(m, 'ex', f.s.after === 'ex' ? true : null);
      if (f.why) setX(m, 'exReason', f.why.after);
    }
    for (const a of ne.attrs) {
      const c = by.get(`attr:${e.id}:${a.id}`);
      if (!c) continue;
      const f = c.fields;
      const m = (xa[a.id] ??= {});
      if (f.name) a.name = String(f.name.after ?? '');
      if (f.phys) a.phys = String(f.phys.after ?? '');
      if (f.t) a.type = (f.t.after as string | null) ?? null;
      if (f.len) a.len = (f.len.after as number | null) ?? null;
      if (f.scale) a.scale = (f.scale.after as number | null) ?? null;
      if (f.domain && a.domain !== undefined) a.domain = (f.domain.after as string | null) ?? null;
      else if (f.domain) setX(m, 'domain', f.domain.after);
      if (f.term) setX(m, 'term', f.term.after);
      if (f.doc) setX(m, 'reqDoc', f.doc.after);
      if (f.cand) setX(m, 'cand', f.cand.after);
      if (f.s) setX(m, 's', f.s.after);
      const s = (f.s ? f.s.after : m.s) as string | undefined;
      if (f.why) { delete m.exReason; delete m.naReason; setX(m, s === 'na' ? 'naReason' : 'exReason', f.why.after); }
    }
    return ne;
  });
  const clean = (r: Record<string, Record<string, unknown>>) => Object.fromEntries(Object.entries(r).filter(([, v]) => Object.keys(v).length));
  const extra = { ...ex, attrs: clean(xa), entities: clean(xe) };
  return { ...model, entities, extra } as ModelCheckModel;
}

const isModelAction = (a: StdAlignWizardAction) => a === 'name_only' || (STD_ALIGN_MODEL_ACTIONS as readonly string[]).includes(a);
/** 모델을 실제로 바꾸는 변경(처리 계산됨 · 바뀌는 필드 있음 · 모델 바꾸는 처리) */
export const modelChangesOf = (changes: readonly StdAlignWizardChange[]): StdAlignWizardChange[] =>
  changes.filter((c) => !c.skip && isModelAction(c.action) && Object.keys(c.fields).length > 0);

/**
 * 요약(목업 352줄 · 417 ~ 431줄) — modelChanges = 바뀌는 필드가 있는 항목 · dictRequests = 용어 신청 묶음 · 분해 확인 후 용어 신청의 (이름 + 물리명) 중복 없는 수(같은 용어 두 곳 = 1, U-13) ·
 * candidates = 후보 등록 · physChanges = 물리명이 바뀌는 항목 · left = 적용 뒤 다시 판정한 남는 미준수(부르는 쪽이 계산해 넘긴다).
 */
export function summaryOf(changes: readonly StdAlignWizardChange[], picks: readonly StdAlignWizardPick[], left: number): StdAlignSummary {
  // F-1212 — 고름은 (엔터티, 속성)으로 찾는다. entityId 없는 고름(단위 시험 · 옛 호출)은 속성 id로
  const pickOf = new Map(picks.map((p) => [`${p.kind}:${p.entityId ?? '*'}:${p.itemId}:${p.action}`, p]));
  const req = new Set<string>();
  let candidates = 0;
  for (const c of changes) {
    if (c.skip) continue;
    const p = pickOf.get(`${c.kind}:${c.entityId}:${c.itemId}:${c.action}`) ?? pickOf.get(`${c.kind}:*:${c.itemId}:${c.action}`);
    if (c.action === 'request_term' || c.action === 'decompose_request') {
      const name = p?.proposal?.name ?? String(c.was.name ?? '');
      const phys = p?.proposal?.phys ?? '';
      req.add(`${c.kind}\u0000${name}\u0000${phys}`);
    }
    if (c.action === 'cand_register') candidates++;
  }
  const mc = modelChangesOf(changes);
  return { modelChanges: mc.length, dictRequests: req.size, candidates, left, physChanges: mc.filter((c) => c.fields.phys !== undefined).length };
}

/**
 * API 재검토 + collab 재검토(같은 대상은 하나 — API 것이 먼저, 필드 전후가 있음). collab 항목 id → itemId.
 * F-1212 — collab 항목은 속성 id만 준다: entsOf(종류, id) = 그 id로 보낸 항목의 엔터티들(엔터티는 자기 id). 같은 속성 id를 두 엔터티에 보냈으면
 * 어느 쪽인지 가릴 수 없어 둘 다 재검토로 둔다(적용됐다고 하지 않는다). 엔터티를 모르면 ''
 */
export function mergeReview(
  api: readonly StdAlignReviewItem[], collab: readonly BatchReviewItem[] = [], entsOf: (kind: StdAlignItemKind, id: string) => readonly string[] = () => [],
): StdAlignReviewItem[] {
  const out = [...api];
  const key = (kind: string, entityId: string, id: string) => `${kind}:${entityId}:${id}`;
  const seen = new Set(api.map((r) => key(r.kind, r.entityId, r.itemId)));
  for (const r of collab) {
    // 표준 맞추기 대상은 엔터티 · 속성만(503 공통 설계 — bulk payload items.kind = entity | attr). 관계 · 메모 · 보기(406kc)는 bulk가 바꾸지 않으므로 버린다
    if ((r.kind !== 'entity' && r.kind !== 'attr') || (r.why !== 'changed' && r.why !== 'gone')) continue;
    const ents = r.kind === 'entity' ? [r.id] : entsOf(r.kind, r.id);
    for (const entityId of ents.length ? ents : ['']) {
      const k = key(r.kind, entityId, r.id);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({ itemId: r.id, kind: r.kind, entityId, why: r.why });
    }
  }
  return out;
}

/**
 * collab이 보류(재검토)한 속성 id의 엔터티(F-1212 · TP6G7A2-04) — collab 재검토 항목은 속성 id만 준다. ents = 그 id로 보낸 엔터티들.
 * 하나면 그 엔터티. 둘 이상이면 묶음 직전(pre = seqFrom - 1) · 직후(post = seqTo) 작업본에서 그 속성이 바뀌지 않은(collab이 쓰지 않은 — 직후에 없으면 사라짐) 엔터티만.
 * 작업본이 없거나 가릴 수 없으면(모두 바뀜 · 모두 그대로) 보낸 엔터티 전부 — 적용됐다고 하지 않는다. 같은 묶음이면 언제 불러도 같은 답(재응답이 같다)
 */
export function heldEntities(ents: readonly string[], itemId: string, pre: ModelCheckModel | null, post: ModelCheckModel | null): string[] {
  if (ents.length < 2 || !pre || !post) return [...ents];
  const same = (entityId: string) => {
    const b = alignAttrNow(post, { entityId, itemId });
    return !b || JSON.stringify(alignAttrNow(pre, { entityId, itemId })) === JSON.stringify(b);
  };
  const held = ents.filter(same);
  return held.length && held.length < ents.length ? held : [...ents];
}

/**
 * 고름의 대상 엔터티를 정한다(F-1212) — entityId가 있으면 그대로, 엔터티 행은 자기 id. 없는 속성 고름(옛 web)은 그 속성 id를 가진 엔터티가
 * 하나면 그 엔터티 · 없으면 ''(뒤에서 gone) · 둘 이상이면 409 CONFLICT_STATE(field picks[i].entityId · detail { reason ambiguousItem, itemId, entityIds }) —
 * 조용히 첫 번째를 고르지 않는다.
 */
export function resolvePicks<P extends StdAlignWizardPick>(model: ModelCheckModel, picks: readonly P[], action = '표준 맞추기'): Array<P & { entityId: string }> {
  return picks.map((p, i) => {
    if (p.entityId !== undefined) return { ...p, entityId: p.entityId };
    if (p.kind === 'entity') return { ...p, entityId: p.itemId };
    const owners = alignAttrOwners(model, p.itemId);
    if (owners.length > 1) throw fail('CONFLICT_STATE', { action }, { field: `picks[${i}].entityId`, detail: { reason: STD_ALIGN_AMBIGUOUS, itemId: p.itemId, entityIds: owners } });
    return { ...p, entityId: owners[0] ?? '' };
  });
}

/** 멱등 근거 키 — `bulk:<areaId>:<ver>:<sha256(actorId:Idempotency-Key) 앞 32자>`(300자 이내 — 406k checkpointRestoreRequestKey와 같은 꼴) */
export function alignRequestKey(areaId: string, ver: number, actorId: string, idemKey: string): string {
  return `bulk:${areaId}:${ver}:${createHash('sha256').update(`${actorId}:${idemKey}`).digest('hex').slice(0, 32)}`;
}

/** 정렬한 JSON(객체 키 순서 무관) */
const stable = (v: unknown): string => Array.isArray(v) ? `[${v.map(stable).join(',')}]` : v && typeof v === 'object'
  ? `{${Object.keys(v as object).sort().map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`).join(',')}}` : JSON.stringify(v ?? null);
/**
 * 요청 지문(TP2503b-02 — 406kb 수정 1의 감사 after.fp와 같은 방식) — SHA-256(기준 + 고른 행, 객체 키 순서 무관). 묶음 감사 after.fp로 같은 트랜잭션에 남고,
 * 공용 멱등 기록이 없을 때(결과 불명 뒤 409로 키가 풀린 재시도) 기존 커밋과 견준다: 같으면 같은 결과 · 다르면 409 CONFLICT_DUPLICATE.
 */
/**
 * 변경값 계산(rules alignChanges) 입력 — 제안 물리명이 빈 값(약어 없는 단어 — proposalOf)이면 그 칸만 뺀 사본: afterOf가 지금 물리명을 유지한다(TP2505b-02).
 * 멱등 지문 · 재검토(was)는 받은 pick 그대로 쓴다(TP2505b-R1-01 — 빈 값과 생략은 다른 본문). 바꿀 것이 없는 pick은 같은 객체를 돌려준다.
 */
export function alignInputPicks<T extends StdAlignWizardPick>(picks: readonly T[]): T[] {
  return picks.map((p) => {
    if (p.proposal?.phys !== '') return p;
    const { phys: _drop, ...rest } = p.proposal;
    return { ...p, proposal: rest };
  });
}

export function alignFingerprint(basis: JudgeBasis, picks: readonly StdAlignWizardPick[], source: AlignSource = 'align'): string {
  // 표준 맞추기 지문은 예전 그대로(source를 넣지 않음) — 배포 전후 재시도가 어긋나지 않게
  return createHash('sha256').update(stable({ basis, picks, ...(source === 'align' ? {} : { source }) })).digest('hex');
}

/** 자식 FK 변경 → 함께 적용돼야 하는 속성(rules alignFkPlan needs) */
export type AlignNeeds = ReadonlyMap<StdAlignWizardChange, AlignAttrRef[]>;

/** bulk payload — 바꿀 항목마다 was(pick 그대로) · set(after만) */
export function bulkPayload(
  basis: JudgeBasis, changes: readonly StdAlignWizardChange[], wasOf: (c: StdAlignWizardChange) => StdAlignValues, needs: AlignNeeds = new Map(), source: AlignSource = 'align',
  sigs: ReadonlyMap<string, TermSig> = new Map(), termOf: (c: StdAlignWizardChange) => string | null = () => null,
): BulkAlignPayload {
  const items: BulkAlignItem[] = changes.map((c) => {
    const set = Object.fromEntries(Object.entries(c.fields).map(([k, v]) => [k, v!.after])) as Partial<Record<StdAlignField, StdAlignValue>>;
    // T-P6-302c · D-188 4항 보정 — 용어를 쓰는 항목(apply_term · relink 등)엔 그 용어의 참조 서명(적용 트랜잭션 안에서 읽은 판).
    // 수정 1(TP6302c-02): 같은 용어를 다시 적용해 term이 set에 없으면 termOf(지금 연결 용어)의 서명 — term을 지우는(null) 항목엔 없음
    const tid = typeof set.term === 'string' ? set.term : 'term' in set ? null : termOf(c);
    const sig = tid ? sigs.get(tid) : undefined;
    return {
      itemId: c.itemId, kind: c.kind, entityId: c.entityId, action: c.action, was: wasOf(c), set,
      ...(needs.get(c)?.length ? { needs: needs.get(c)! } : {}),
      ...(sig ? { sig } : {}),
    };
  });
  return { label: `${ALIGN_ACTS[source]} 직전 · ${items.length}건`, basis, items };
}

export interface BulkRequestInput {
  areaId: string; ver: number; areaName: string; sysCode: string; idemKey: string;
  actor: { id: string; name: string }; origin: { ip: string | null; rev: number | null; ua?: string | null; requestId?: string | null };
  basis: JudgeBasis; changes: readonly StdAlignWizardChange[]; wasOf: (c: StdAlignWizardChange) => StdAlignValues;
  source?: AlignSource;
  /** 자식 FK 변경이 기대는 속성(rules alignFkPlan needs) */
  needs?: AlignNeeds;
  /** (T-P6-302c) 용어 id → 참조 서명 — 적용 트랜잭션 안에서 readTermSigSources + termSigHash로 만든 것 */
  sigs?: ReadonlyMap<string, TermSig>;
  /** (T-P6-302c 수정 1) set에 term이 없는 항목의 서명 용어 id — apply_term · relink면 지금 연결 용어, 아니면 null */
  termOf?: (c: StdAlignWizardChange) => string | null;
  /** 요청 지문 · API 재검토 — 감사 after에 함께 남겨 결과 불명 뒤 재응답(지문 대조 · 같은 review)에 쓴다 */
  fp: string; review: readonly StdAlignReviewItem[];
}

/** collab 묶음 요청(kind bulk) — 기준 순번 = 미리보기 기준 순번, 업무 상태 기대값 없음, 감사 문구 · requestKey는 API가 만든다 */
export function bulkRequest(o: BulkRequestInput): BatchRequest<BulkAlignPayload> {
  const requestKey = alignRequestKey(o.areaId, o.ver, o.actor.id, o.idemKey);
  const payload = bulkPayload(o.basis, o.changes, o.wasOf, o.needs, o.source, o.sigs, o.termOf);
  // F-1212 · TP6G7A2-04 — 보낸 속성 id → 엔터티들(감사 after.ents). collab 재검토(속성 id만)의 엔터티를 처음 응답 · 재응답이 같은 근거로 정한다
  const ents: Record<string, string[]> = Object.create(null) as Record<string, string[]>;
  for (const x of payload.items) if (x.kind === 'attr') (Object.hasOwn(ents, x.itemId) ? ents[x.itemId]! : (ents[x.itemId] = [])).push(x.entityId);
  return {
    kind: 'bulk', requestKey, baseSeq: o.basis.srcSeq ?? 0,
    expect: { importBatchId: null, importBatchRev: null },
    actor: { id: o.actor.id, name: o.actor.name, sessRev: o.origin.rev ?? 0 },
    origin: { ip: o.origin.ip, ua: o.origin.ua ?? null, requestId: o.origin.requestId ?? null },
    audit: { act: ALIGN_ACTS[o.source ?? 'align'], kind: 'work', target: `${o.areaName} v${o.ver}`, why: `모델 변경 ${payload.items.length}건`, sysCode: o.sysCode, after: { requestKey, fp: o.fp, n: payload.items.length, apiReview: o.review.map((r) => ({ ...r })), ents: { ...ents } } as Record<string, unknown> },
    payload,
  };
}

/** 409 ALIGN_BASIS_CHANGED(detail = { changed, basis: 지금 기준 }) */
export const basisChangedError = (changed: AlignBasisPart[], basis: JudgeBasis): AppError => fail('ALIGN_BASIS_CHANGED', undefined, { detail: { changed, basis } });

/**
 * collab 실패 → api 오류 — 기존 대응(collabFailureError) 그대로, 단 이 operation의 x-errors 밖으로 나가는 둘만 바꾼다:
 * stale은 부르는 쪽이 지금 기준을 다시 읽어 ALIGN_BASIS_CHANGED로(세대가 그대로면 이 함수가 CONFLICT_STATE(collab_stale)), plan_changed(bulk에는 없음)도 CONFLICT_STATE.
 */
export function alignFailureError(status: number, f: BatchFailure | null): AppError {
  if (f?.code === 'stale' || f?.code === 'plan_changed') return fail('CONFLICT_STATE', { action: '적용' }, { detail: { reason: f.code === 'stale' ? 'collab_stale' : 'collab_plan_changed' } });
  return collabFailureError(status, f, '적용');
}

/* ---------- 목록(투영) ---------- */

/**
 * 지금 판정 행(미리보기 · 적용 · 건수) — 목록 · 머리 건수를 만드는 worker 투영과 같은 입력(사전 · 연결 문서 · 엔터티 용어)으로 rules stdJudge를 부른다:
 * 테이블명이 있는 엔터티 행(MD-54)도 여기서 나온다(F-711). 상태별 수는 rules judgeCounts(rows) — 두 앱이 같은 답인지는 test/std-align/entity-rows.test.ts.
 */
export function judgeRowsNow(model: ModelCheckModel, j: JudgeDictInput, o: { policy: CheckPolicy; dbms?: Dbms }): StdJudgeRow[] {
  return stdJudge(model, j.dict, { policy: o.policy, ...(o.dbms ? { dbms: o.dbms } : {}), docs: j.docs, entityTerms: j.terms });
}

/**
 * 목록 행의 어긴 규칙(F-637 ④) — P-RULE: 속성 = 판정이 본 첫 막음 규칙(rules attrRuleProblems), 엔터티 = 테이블명 사유(STD_REASON_LABEL).
 * X-NA-RULE: 맞은 비대상 규칙 이름(문구 없음). 그 밖은 null.
 */
export function ruleOf(r: Pick<ProjRow, 'kind' | 'code' | 'name' | 'phys' | 'reason'>, policy: CheckPolicy, dbms: Dbms): { name: string; msg: string } | null {
  if (r.code === 'X-NA-RULE') {
    const name = stdNaMatch(r);
    return name ? { name, msg: '' } : null;
  }
  if (r.code !== 'P-RULE') return null;
  if (r.kind === 'entity') return r.reason ? { name: STD_REASON_LABEL[r.reason], msg: STD_REASON_LABEL[r.reason] } : null;
  const p = firstBlock(attrRuleProblems(r, policy, dbms));
  return p ? { name: p.rule ?? '', msg: p.msg } : null;
}

export const zeroCounts = (): StdJudgeCounts => ({ ...Object.fromEntries(STD_JUDGE_STATES.map((s) => [s, 0])), total: 0, done: 0, todo: 0, left: 0 }) as StdJudgeCounts;
/** 머리 counts(jsonb) → 계약 모양(빠진 칸 0 · 정수만) */
export function countsOf(raw: Record<string, unknown> | null | undefined): StdJudgeCounts {
  const out = zeroCounts() as Record<string, number>;
  for (const k of Object.keys(out)) { const v = raw?.[k]; if (typeof v === 'number' && Number.isInteger(v) && v >= 0) out[k] = v; }
  return out as unknown as StdJudgeCounts;
}

export interface HeadRow { state: JudgeHeadState; srcSeq: number | null; dictGen: number; typeGen: number; policyGen: number; rulesVer: number; counts: Record<string, unknown> | null; builtAt: Date | null }

/** 투영 머리 → 응답 head. 없으면 building · basis null · counts 0 · stale true. stale = building · stale 또는 머리 세대 < 지금 세대(또는 규칙 판 < 지금 판) */
export function headOf(h: HeadRow | null, gens: JudgeGens, rulesVer: number) {
  if (!h) return { state: 'building' as const, basis: null, counts: zeroCounts(), builtAt: null, stale: true };
  const behind = h.dictGen < gens.dict || h.typeGen < gens.type || h.policyGen < gens.policy || h.rulesVer < rulesVer;
  return {
    state: h.state, basis: { srcSeq: h.srcSeq, dictGen: h.dictGen, typeGen: h.typeGen, policyGen: h.policyGen, rulesVer: h.rulesVer },
    counts: countsOf(h.counts), builtAt: h.builtAt ? h.builtAt.toISOString() : null, stale: h.state === 'building' || h.state === 'stale' || behind,
  };
}

/** 후보 상태를 겹쳐 볼 투영 행 — 미등록 · 후보 단어 행(W-UNREG · W-CAND)이고 단어(cand)가 있을 때만(D-129) */
export const candOverlayName = (r: Pick<ProjRow, 'kind' | 'code' | 'cand'>): string | null => (r.kind === 'attr' && (r.code === 'W-UNREG' || r.code === 'W-CAND') && r.cand ? r.cand : null);

/**
 * D-129 · MD-42 — 판정 투영을 읽을 때 그 단어의 지금 후보 상태를 겹친다(저장 값 · 판정 세대는 그대로 — D-109 ②, 엑셀 검증 무효 없음).
 * 신청 전환 중(converting) → W-PEND · 대기(open) → W-CAND(worker 판정 stdJudge와 같은 순서 — 승인 대기 먼저) ·
 * 등록 완료(done)만 있으면 저장 값 그대로(사전이 바뀌어 곧 다시 판정한다) · 후보 없음 · 반려 · 기존 표준어 안내 → W-UNREG.
 * st(unreg) · reason(셋 다 term_missing)은 바뀌지 않는다
 */
export function overlayCand<R extends ProjRow>(r: R, states: ReadonlyMap<string, ReadonlySet<string>>): R {
  const name = candOverlayName(r);
  if (!name) return r;
  const s = states.get(name);
  const code: StdJudgeCode = s?.has('converting') ? 'W-PEND' : s?.has('open') ? 'W-CAND' : s?.has('done') ? r.code : 'W-UNREG';
  return code === r.code ? r : { ...r, code };
}

/**
 * 응답 후보 상태 칸(candSt) — W-CAND = 그 이름 후보의 상태(대기가 있으면 대기) · W-PEND = 후보가 신청 전환 중일 때만 그 상태(후보에서 온 승인 대기 — 화면 ‘· 후보’),
 * 그 밖의 판정 · 후보 없음은 null(D-129 · T-P4-004b TP4004b-02 · 04)
 */
export function candStOf(code: StdJudgeCode, states: ReadonlySet<string> | undefined): string | null {
  if (!states?.size) return null;
  if (code === 'W-CAND') return states.has('open') ? 'open' : [...states][0]!;
  if (code === 'W-PEND') return states.has('converting') ? 'converting' : null;
  return null;
}

export interface ProjRow {
  kind: StdAlignItemKind; itemId: string; entityId: string; entityName: string; name: string; phys: string;
  t: string | null; len: number | null; scale: number | null; domainId: string | null; termId: string | null;
  st: StdJudgeState; code: StdJudgeCode; reason: StdReason | null; cand: string | null; s: StdStatus | null; gone: boolean; xt: string | null;
  /** 판정 입력 지문(T-P2-G6F26 — 투영 sig, 칸이 생기기 전 행은 null) */
  sig?: string | null;
}

/** 응답에 실을 수 있는 판정 입력 지문 — rules judge-sig 형식(SHA-256 앞 32자 소문자 16진수)만 */
export const isJudgeSig = (v: string | null | undefined): v is string => typeof v === 'string' && /^[0-9a-f]{32}$/.test(v);

/** 엔터티 행의 표준 상태 — 투영에 칸이 없어 판정에서 옮긴다(rules stdJudge 엔터티 행: 표준 · 신청 중 · 그 밖 조합 가능) */
const entityStatus = (st: StdJudgeState): StdStatus => (st === 'ok' ? 'ok' : st === 'req' ? 'req' : st === 'ex' ? 'ex' : st === 'na' ? 'na' : 'comb');

/**
 * 투영 행 → 판정 행 + 최소 모델(alignActions 입력). extra = 원본 스냅샷의 표준 표시(속성 s · 엔터티 reqDoc) — 신청 연결 여부(TP2503b-03).
 */
export function judgeRowOf(r: ProjRow, extra?: ModelCheckModel['extra']): { row: StdJudgeRow; model: ModelCheckModel } {
  const s = r.kind === 'entity' ? entityStatus(r.st) : (r.s ?? entityStatus(r.st));
  const row: StdJudgeRow = {
    e: r.entityId, ent: r.entityName, key: `${r.entityName}.${r.name}`, a: r.name, ai: r.kind === 'entity' ? null : r.itemId,
    ...(r.kind === 'entity' ? { entRow: true as const } : {}), st: r.st, code: r.code, ...(r.cand ? { cand: r.cand } : {}), s, ...(r.gone || r.code === 'T-GONE' ? { gone: true as const } : {}),
  };
  // 신청 연결 여부는 문서 표시(원본 스냅샷 → toDdlExtra — 속성 s · reqDoc · 엔터티 reqDoc)로 본다(TP2503b-03). 투영 s는 판정 결과라 연결 여부를 모른다.
  // 속성 연결 = 표시 s req + 실제 문서 reqDoc — rules alignActions가 직접 본다(F-601 · 예전 이 자리의 입력 정리는 뺐다)
  const model = { entities: [], relations: [], extra: extra ?? {} } as unknown as ModelCheckModel;
  return { row, model };
}

/** x — 응답에만 있는 칸(F-637): docId 신청 문서(열람할 수 있는 것만) · rule 어긴 규칙. candSt(W-CAND 후보 상태)는 부르는 쪽이 채운다 */
export function listRowOf(r: ProjRow, proposal: ReturnType<typeof proposalOf>, extra?: ModelCheckModel['extra'], x: { docId?: string | null; rule?: { name: string; msg: string } | null } = {}) {
  const { row, model } = judgeRowOf(r, extra);
  return {
    itemId: r.itemId, kind: r.kind, entityId: r.entityId, entityName: r.entityName, name: r.name, phys: r.phys, t: r.t, len: r.len, scale: r.scale,
    domainId: r.domainId, termId: r.termId, st: r.st, code: r.code, reason: r.reason, cand: r.cand, s: row.s, gone: row.gone === true, xt: r.xt,
    actions: alignActions(row, model), proposal, docId: x.docId ?? null, candSt: null as string | null, rule: x.rule ?? null,
    // 판정 입력 지문 — 투영이 판정과 같은 입력에서 저장한 값. 새 형식(해시 앞 32자 16진수)만 내보내고 그 밖(없음 · be12fd58 JSON 원문 —
    // 열람 불가 신청 문서 ID가 든 값)은 칸을 뺀다(TPG6F26-R1-01). 칸이 없는 행은 화면이 ‘지문 모름’(수정 3 규칙)으로 다룬다.
    ...(isJudgeSig(r.sig) ? { sig: r.sig } : {}),
  };
}
