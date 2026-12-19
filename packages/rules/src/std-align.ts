import {
  STD_ALIGN_FIELDS, STD_JUDGE_STATES, STD_JUDGE_TODO, alignWasMissing, alignWatch, alignWrites, judgeIdKey, judgeNameKey,
  type JudgeItemRefKind, type StdAlignAction, type StdAlignChange, type StdAlignField, type StdAlignFieldChange, type StdAlignItemKind, type StdAlignPick,
  type StdAlignSkip, type StdAlignWizardAction, type StdAlignWizardChange, type StdAlignWizardPick, type StdAlignValue, type StdAlignValues, type StdJudgeCounts, type StdJudgeState,
} from '@neodb/domain';
import { decomposeName } from './dict-check.js';
import { ownGet } from './own-keys.js';
import type { ModelCheckModel } from './model-check.js';
import type { StdJudgeDict, StdJudgeRow } from './std-judge.js';

/**
 * 표준 맞추기 순수 계산(T-P2-501 — 브라우저 · 서버 공통, 설계 §13.8). 미리보기(503) · 적용(503 → collab bulk) · 화면(504) · 투영(502)이 같은 함수를 쓴다.
 * - alignActions: 판정 행 → 고를 수 있는 처리(목업 standardize.html procOpts 253줄 + 일괄 줄 [예외로 표시] · [비대상으로 지정] 56 ~ 65줄)
 * - alignChanges: 고른 처리 → 바꿀 필드 전후 + 비교 필드 값(목업 model.html dbm-apply 2770 ~ 2785줄 · wcF 218줄)
 * - alignStale: 미리보기 당시 값 vs 지금 항목 — 그 행이 쓰는 필드만(목업 wcDiff · app.js staleFields 2472줄, 안정 id로만 찾음)
 * - judgeCounts: 상태별 수(목업 flowCounts 1860줄) · judgeRefs: 역참조 색인 키(§13.3 — 단어 → 용어 → 속성, 도메인 → 용어 → 속성)
 * 입력 모양: 항목 칸 중 model-doc에 아직 없는 것(용어 id · 도메인 id · 표준 상태 · 신청 문서 · 후보 · 사유)은 model.extra(DdlExtra — stdJudge와 같은 자리).
 */

/** 용어 · 엔터티 용어(사전 dict.terms · dict.entity_terms) — 도메인 · 코드 연결 포함 */
export interface StdAlignTerm {
  id: string;
  kind: 'term' | 'entity-term';
  name: string;
  abbr: string;
  domainId: string | null;
  codeId?: string | null;
  ver: number;
  status: 'active' | 'retired' | 'archived';
}

/** 모델 타입(논리 타입 축약 · 길이 · 소수) */
export interface StdAlignType { t: string | null; len: number | null; scale: number | null }

export interface StdAlignDict {
  terms: readonly StdAlignTerm[];
  /** 도메인 id → 모델 타입 — 시스템 타입 매핑(types.type_maps)을 거친 값을 호출 쪽(503)이 넘긴다. 없는 도메인은 타입을 바꾸지 않는다 */
  domainTypes: Readonly<Record<string, StdAlignType>>;
}

const isDel = (x: { del?: unknown }): boolean => x.del != null;
const norm = (v: StdAlignValue | undefined): StdAlignValue => (v === undefined || v === '' || v === false ? null : v);
const liveTerm = (t: StdAlignTerm): boolean => t.ver > 0 && t.status === 'active';

/**
 * 그 속성 id를 가진 엔터티 id(모델 차례 — 지운 엔터티 · 참조 엔터티는 뺀다). 속성 id는 엔터티 안에서만 고유하다(D-057) —
 * entityId 없는 옛 고름은 이것이 하나일 때만 그 엔터티로 처리한다(F-1212)
 */
export function alignAttrOwners(model: ModelCheckModel, itemId: string): string[] {
  return model.entities.filter((e) => !isDel(e) && !e.ref && e.attrs.some((a) => a.id === itemId)).map((e) => e.id);
}

/**
 * 항목의 지금 값(STD_ALIGN_FIELDS) — 안정 id로만 찾는다. 없음 · 지움 · 참조 엔터티 · 지운 엔터티 아래 속성이면 null(재검토 gone).
 * entityId를 주면 속성은 그 엔터티의 것만(F-1212 — alignAttrNow). 주지 않으면 처음 찾은 것(옛 호출)
 */
export function alignItemNow(model: ModelCheckModel, kind: StdAlignItemKind, itemId: string, entityId?: string): StdAlignValues | null {
  const ex = model.extra ?? {};
  if (kind === 'attr' && entityId !== undefined) return alignAttrNow(model, { entityId, itemId });
  if (kind === 'entity') {
    const e = model.entities.find((x) => x.id === itemId);
    if (!e || isDel(e) || e.ref) return null;
    const x = ex.entities?.[e.id];
    return { name: norm(e.name), phys: norm(e.phys), term: norm(x?.term), s: x?.ex ? 'ex' : null, doc: norm(x?.reqDoc), why: norm(x?.exReason) };
  }
  for (const e of model.entities) {
    if (isDel(e) || e.ref) continue;
    const a = e.attrs.find((y) => y.id === itemId);
    if (!a) continue;
    if (isDel(a)) return null;
    return attrNow(a, attrExtra(model, e.id, a.id));
  }
  return null;
}

/** 그 엔터티의 그 속성의 표준 칸 — 엔터티별 값(attrsBy — 겹친 속성 id)이 먼저, 없으면 extra.attrs(F-1212). 자기 키만 읽는다 */
const attrExtra = (model: ModelCheckModel, entityId: string, attrId: string) =>
  ownGet(ownGet(model.attrsBy, entityId), attrId) ?? ownGet(model.extra?.attrs, attrId);

type ModelAttr = ModelCheckModel['entities'][number]['attrs'][number];
const attrNow = (a: ModelAttr, x: NonNullable<NonNullable<ModelCheckModel['extra']>['attrs']>[string] | undefined): StdAlignValues => ({
  name: norm(a.name), phys: norm(a.phys), t: norm(a.type), len: norm(a.len), scale: norm(a.scale), domain: norm(a.domain !== undefined ? a.domain : x?.domain), term: norm(x?.term),
  s: norm(x?.s), doc: norm(x?.reqDoc), cand: x?.cand ? true : null, why: norm(x?.s === 'na' ? x.naReason : x?.exReason),
});

/** 그 엔터티의 그 속성의 지금 값 — 속성 id가 다른 엔터티와 겹쳐도 섞이지 않는다. 없음 · 지움 · 참조 엔터티면 null */
export function alignAttrNow(model: ModelCheckModel, r: AlignAttrRef): StdAlignValues | null {
  const e = model.entities.find((x) => x.id === r.entityId);
  const a = e && !isDel(e) && !e.ref ? e.attrs.find((y) => y.id === r.itemId) : undefined;
  return a && !isDel(a) ? attrNow(a, attrExtra(model, r.entityId, a.id)) : null;
}

/**
 * 엔터티 행의 열린 엔터티 용어 신청을 기다리는 행인가 · 속성 행이 저장된 신청 연결 없이 열린 용어 신청으로 신청 중이 된 행인가(목업 toWait).
 * 연결 여부는 실제 신청 문서(reqDoc)로 본다 — 속성 표시 s req만 있고 reqDoc이 없으면 연결 전(F-601 · T-P2-503b 수정 2 03 · D-055 ⑧).
 */
function toWait(row: StdJudgeRow, model: ModelCheckModel): boolean {
  if (row.st !== 'req' || row.code !== 'T-WAIT') return false;
  const ex = model.extra ?? {};
  if (row.entRow) return !ex.entities?.[row.e]?.reqDoc;
  const x = ex.attrs?.[row.ai ?? ''];
  return !(x?.s === 'req' && x.reqDoc);
}

/**
 * 그 행에서 고를 수 있는 처리 — 목업 procOpts 순서 그대로 + 고를 수 있는 행(selectable)이면 일괄 줄 [예외로 표시](keep_ex) · [비대상으로 지정](mark_na — 속성만).
 * 고를 수 있는 행 = 사전에 있음 · 조합 가능 · 미등록 단어 · 검수 기준 위반 · 열린 신청을 기다리는 신청 중. 표준 · 예외 · 비대상 · 연결된 신청 중은 [].
 */
export function alignActions(row: StdJudgeRow, model: ModelCheckModel): StdAlignAction[] {
  const wait = toWait(row, model);
  const own: StdAlignAction[] = row.gone || row.code === 'T-GONE' ? ['relink', 'request_term', 'keep_ex']
    : row.st === 'comb' ? (row.code === 'T-SUS' ? ['decompose_request', 'keep_ex'] : ['request_term', 'keep_ex'])
      : row.st === 'okapply' ? ['apply_term']
        : row.st === 'unreg' ? (row.code === 'W-PEND' ? ['wait_prior', 'keep_ex'] : ['cand_register', 'keep_ex'])
          : row.st === 'req' ? (wait ? ['wait_term', 'keep_ex'] : [])
            : row.st === 'rule' ? ['keep_ex'] : [];
  const selectable = (['comb', 'okapply', 'unreg', 'rule'] as StdJudgeState[]).includes(row.st) || wait;
  if (!selectable) return own;
  const out = [...own];
  if (!out.includes('keep_ex')) out.push('keep_ex');
  if (!row.entRow) out.push('mark_na');
  return out;
}

/** 판정 행 — 속성은 entityId를 주면 그 엔터티의 행만(F-1212) */
const findRow = (rows: readonly StdJudgeRow[], kind: StdAlignItemKind, itemId: string, entityId?: string) =>
  rows.find((r) => (kind === 'entity' ? r.entRow === true && r.e === itemId : !r.entRow && r.ai === itemId && (entityId === undefined || r.e === entityId)));

const entityOf = (model: ModelCheckModel, kind: StdAlignItemKind, itemId: string): string =>
  kind === 'entity' ? itemId : (model.entities.find((e) => e.attrs.some((a) => a.id === itemId))?.id ?? '');

/** 처리 방법 → 쓸 값(after). 계산하지 못하면 까닭 */
function afterOf(p: StdAlignWizardPick, now: StdAlignValues, dict: StdAlignDict): StdAlignValues | StdAlignSkip {
  const termKind = p.kind === 'entity' ? 'entity-term' : 'term';
  const typeOf = (domainId: string | null | undefined): Partial<StdAlignType> => (domainId && dict.domainTypes[domainId]) || {};
  const term = (): StdAlignTerm | undefined =>
    p.termId !== undefined
      ? dict.terms.find((t) => t.id === p.termId && t.kind === termKind && liveTerm(t))
      : dict.terms.find((t) => t.name === (p.proposal?.name ?? now.name) && t.kind === termKind && liveTerm(t));
  const why = p.why?.trim() ?? '';
  switch (p.action) {
    case 'apply_term':
    case 'relink': {
      if (p.action === 'relink' && p.termId === undefined) return 'no_term';
      const t = term();
      if (!t) return 'no_term';
      // 엔터티 용어 적용은 신청 연결도 지운다(승인 완료 T-DONE 행 — 목업 model.html 2750 delete e.reqDoc · TPG6F19-04). 다시 연결(relink)은 그대로
      if (p.kind === 'entity') return p.action === 'apply_term' ? { phys: t.abbr, term: t.id, doc: null } : { phys: t.abbr, term: t.id };
      const ty = typeOf(t.domainId);
      const base: StdAlignValues = { name: t.name, phys: t.abbr, t: ty.t ?? now.t, len: ty.t !== undefined ? ty.len : now.len, scale: ty.t !== undefined ? ty.scale : now.scale, domain: t.domainId, term: t.id };
      return p.action === 'apply_term' ? { ...base, s: 'ok', doc: null, cand: null } : base;
    }
    case 'wait_term': {
      if (!p.docId) return 'no_doc';
      const phys = p.proposal?.phys ?? now.phys;
      if (p.kind === 'entity') return { phys, doc: p.docId };
      const dom = p.proposal?.domainId;
      const ty = typeOf(dom);
      return {
        name: p.proposal?.name ?? now.name, phys, t: ty.t ?? now.t, len: ty.t !== undefined ? ty.len : now.len, scale: ty.t !== undefined ? ty.scale : now.scale,
        domain: dom ?? now.domain, s: 'req', doc: p.docId, cand: null,
      };
    }
    case 'name_only': {
      if (!p.proposal) return 'no_term';
      // 도메인 연결은 건드리지 않는다 — 다른 도메인이 이어져 있으면 타입도 그대로(그 도메인과 어긋나지 않게)
      const ty = typeOf(now.domain && now.domain !== p.proposal.domainId ? undefined : p.proposal.domainId);
      return { name: p.proposal.name, phys: p.proposal.phys ?? now.phys, t: ty.t ?? now.t, len: ty.t !== undefined ? ty.len : now.len, scale: ty.t !== undefined ? ty.scale : now.scale };
    }
    case 'keep_ex':
      if (!why) return 'no_why';
      return p.kind === 'entity' ? { s: 'ex', why } : { s: 'ex', cand: null, why };
    case 'mark_na':
      if (!why) return 'no_why';
      return { s: 'na', why };
    default:
      return {};
  }
}

/**
 * 고른 처리 → 항목마다 바꿀 필드 전후(fields — 실제로 바뀌는 것만) + 비교 필드의 지금 값(was — 적용 요청에 그대로 돌려보냄).
 * rows = 같은 model · 사전으로 낸 stdJudge 결과(처리 허용 판단), dict = 용어(도메인 · 코드 연결) + 도메인 → 모델 타입(시스템 타입 매핑을 거친 값).
 * 계산하지 못한 고름은 skip(gone · not_allowed · no_term · no_doc · no_why)을 달고 fields는 빈 객체 — 적용하지 않는다.
 */
export function alignChanges(rows: readonly StdJudgeRow[], model: ModelCheckModel, dict: StdAlignDict, picks: readonly StdAlignPick[]): StdAlignChange[] {
  // 승인 완료(T-DONE) 행은 목록 처리가 없지만 띠 [반영]이 ‘용어 적용’으로 보낸다(목업 standardize.html 467 ~ 480 · D-082) — 그 조합만 허용
  return changesOf(rows, model, dict, picks, (row, p) => (row.code === 'T-DONE' && p.action === 'apply_term') || (alignActions(row, model) as readonly StdAlignWizardAction[]).includes(p.action));
}

/**
 * 용어 자동분석 ⑤에서 그 행에 할 수 있는 처리(T-P3-601) — 사용자가 분해를 골라 용어를 정했으므로, 지금 이름으로는 사전에 없는 행도 고른 용어 · 신청으로 맞출 수 있다.
 * 표준 · 예외 · 직접 지정한 비대상 · 연결된 신청 중은 [](판정이 바뀌었으면 적용하지 않는다).
 */
export function wizardActions(row: StdJudgeRow, model: ModelCheckModel): StdAlignWizardAction[] {
  if (row.code === 'T-DONE') return ['apply_term'];
  // 규칙으로만 비대상인 행(X-NA-RULE)은 분석 조건에서 규칙을 바꿔 다룰 수 있다(BH-term-wizard-021)
  if (!(['comb', 'okapply', 'unreg', 'rule'] as StdJudgeState[]).includes(row.st) && row.code !== 'X-NA-RULE' && !toWait(row, model)) return [];
  return ['apply_term', 'wait_term', 'name_only', ...(row.entRow ? [] : (['mark_na'] as const))];
}

/** 용어 자동분석 ⑤의 변경 — alignChanges와 같은 계산 · 같은 필드, 허용 판단만 wizardActions. 용어 적용은 고른 용어(termId)가 있어야 한다 */
export function wizardChanges(rows: readonly StdJudgeRow[], model: ModelCheckModel, dict: StdAlignDict, picks: readonly StdAlignWizardPick[]): StdAlignWizardChange[] {
  return changesOf(rows, model, dict, picks, (row, p) => wizardActions(row, model).includes(p.action), (p) => (p.action === 'apply_term' && p.termId === undefined ? 'no_term' : null));
}

function changesOf<P extends StdAlignWizardPick>(
  rows: readonly StdJudgeRow[], model: ModelCheckModel, dict: StdAlignDict, picks: readonly P[],
  allow: (row: StdJudgeRow, p: P) => boolean, need: (p: P) => StdAlignSkip | null = () => null,
): Array<Omit<StdAlignChange, 'action'> & { action: P['action'] }> {
  return picks.map((p) => {
    // F-1212 — 속성은 고름의 entityId(있으면)로만 찾는다(엔터티는 자기 id)
    const ent = p.kind === 'attr' ? p.entityId : undefined;
    const base = { itemId: p.itemId, kind: p.kind, entityId: ent ?? entityOf(model, p.kind, p.itemId), action: p.action };
    const now = alignItemNow(model, p.kind, p.itemId, ent);
    if (!now) return { ...base, fields: {}, was: {}, skip: 'gone' as const };
    const was = Object.fromEntries(alignWatch(p.kind, p.action).map((k) => [k, now[k] ?? null])) as StdAlignValues;
    const row = findRow(rows, p.kind, p.itemId, ent);
    if (!row || !allow(row, p)) return { ...base, fields: {}, was, skip: 'not_allowed' as const };
    const after = need(p) ?? afterOf(p, now, dict);
    if (typeof after === 'string') return { ...base, fields: {}, was, skip: after };
    const fields: Partial<Record<StdAlignField, StdAlignFieldChange>> = {};
    for (const k of alignWrites(p.kind, p.action)) {
      const b = now[k] ?? null;
      const a = norm(after[k]);
      if (a !== b) fields[k] = { before: b, after: a };
    }
    return { ...base, fields, was };
  });
}

/** 자식 FK가 부모 키와 같아야 하는 칸 */
const FK_FIELDS = ['t', 'len', 'scale', 'domain'] as const satisfies readonly StdAlignField[];

/**
 * 다시 연결(relink)의 자식 FK 전파(T-P3-046 · F-052 — D-005 F4-05-N2). 속성의 타입 · 길이 · 소수 · 도메인이 바뀌면 그 속성을 부모 키로 쓰는 자식 FK
 * (관계 fk — 여러 단계)도 같은 값으로 맞추는 변경을 더한다. changes = alignChanges 결과. 자식 변경은 처리 relink(쓰는 칸 안) · was = 자식의 지금 값(alignWatch 전부)이라
 * 미리보기 영향 목록 · 동료 편집 보호(alignStale)를 고른 행과 똑같이 지난다. 이름 · 물리명 · 용어 연결은 바꾸지 않는다.
 * 건드리지 않는 것: 지운 관계 · 지운 항목 · 참조 엔터티 · 타입을 바꾸는 처리로 직접 고른 자식(그 고름이 우선).
 * 바꾸지 않고 review로 돌려주는 것(그 아래도): 자식을 물고 있는 부모들의 목표 타입 · 도메인이 서로 다른 자식 · hold가 참인 자식(동료가 그사이 바꿈 — 부르는 쪽이 정한다).
 * 속성은 (엔터티 id, 속성 id) 짝으로만 가린다 — 속성 id는 엔터티 안에서만 고유하다. 색인은 부를 때마다 한 번 만든다.
 */
export interface AlignAttrRef { entityId: string; itemId: string }
export interface AlignFkPlan {
  /** 자식 FK 변경(부모에 가까운 것부터) */
  changes: StdAlignChange[];
  /** 자식 변경 → 함께 적용돼야 하는 바로 위의 바뀌는 속성 — 하나라도 적용하지 못하면 이 자식도(그 아래도 차례로) 적용하지 않는다 */
  needs: Map<StdAlignChange, AlignAttrRef[]>;
  /** 바꾸지 않고 재검토로 남길 자식 */
  review: AlignAttrRef[];
  /** 다시 연결한 부모마다 — sig = 전파 경로(관계로 이어진 짝 · 충돌)의 서명, members = 경로에 든 자식 */
  groups: Map<string, { sig: string; members: AlignAttrRef[] }>;
}
export const alignAttrKey = (r: AlignAttrRef): string => `${r.entityId}\u0000${r.itemId}`;

type FkValues = Record<(typeof FK_FIELDS)[number], StdAlignValue>;
const fkSig = (v: FkValues): string => JSON.stringify(FK_FIELDS.map((k) => v[k]));
const fkValues = (v: StdAlignValues): FkValues => Object.fromEntries(FK_FIELDS.map((k) => [k, v[k] ?? null])) as FkValues;

/** 살아 있는 속성 색인 · FK 이음(부모 ↔ 자식). 참조 엔터티의 속성은 값만(바꾸지 않음) */
function fkGraph(model: ModelCheckModel) {
  const attrs = new Map<string, AlignAttrRef & { now: StdAlignValues; fixed: boolean }>();
  for (const e of model.entities) {
    if (isDel(e)) continue;
    for (const a of e.attrs) {
      if (isDel(a)) continue;
      const ref = { entityId: e.id, itemId: a.id };
      attrs.set(alignAttrKey(ref), { ...ref, now: attrNow(a, attrExtra(model, e.id, a.id)), fixed: !!e.ref });
    }
  }
  const kids = new Map<string, string[]>(), parents = new Map<string, string[]>();
  const push = (m: Map<string, string[]>, k: string, v: string) => { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]); };
  for (const r of model.relations) {
    if (isDel(r)) continue;
    for (const f of r.fk) {
      const p = alignAttrKey({ entityId: r.from, itemId: f.parent }), c = alignAttrKey({ entityId: r.to, itemId: f.child });
      if (p === c || !attrs.has(p) || !attrs.has(c)) continue;
      push(kids, p, c);
      push(parents, c, p);
    }
  }
  return { attrs, kids, parents };
}

export function alignFkPlan(model: ModelCheckModel, changes: readonly StdAlignChange[], hold: (r: AlignAttrRef) => boolean = () => false): AlignFkPlan {
  const plan: AlignFkPlan = { changes: [], needs: new Map(), review: [], groups: new Map() };
  const picked = changes.filter((c) => c.kind === 'attr' && !c.skip && alignWrites('attr', c.action).includes('t'));
  const isRoot = (c: StdAlignChange) => c.action === 'relink' && FK_FIELDS.some((k) => c.fields[k]);
  if (!picked.some(isRoot)) return plan;
  const g = fkGraph(model);
  /** 직접 고른 속성의 적용 뒤 값 */
  const fixed = new Map(picked.map((c) => [alignAttrKey(c), fkValues({ ...c.was, ...Object.fromEntries(FK_FIELDS.flatMap((k) => (c.fields[k] ? [[k, c.fields[k]!.after]] : []))) })]));
  /** 닿은 자식 → 목표 값(서명 → 값) */
  const wants = new Map<string, Map<string, FkValues>>();
  const reach = new Map<string, { edges: string[]; seen: Set<string> }>();
  for (const c of picked.filter(isRoot)) {
    const root = alignAttrKey(c), want = fixed.get(root)!, sig = fkSig(want);
    const edges: string[] = [], seen = new Set<string>(), todo = [root];
    for (let i = 0; i < todo.length; i++) {
      for (const k of g.kids.get(todo[i]!) ?? []) {
        if (fixed.has(k) || g.attrs.get(k)!.fixed) continue;
        edges.push(JSON.stringify([todo[i], k]));
        if (seen.has(k)) continue;
        seen.add(k);
        todo.push(k);
        const w = wants.get(k);
        if (w) w.set(sig, want); else wants.set(k, new Map([[sig, want]]));
      }
    }
    reach.set(root, { edges, seen });
  }
  // 목표가 갈리는 자식 — 다시 연결한 부모끼리 다르거나, 바뀌지 않는 다른 부모가 다른 값을 가진다
  const clash = new Set<string>();
  for (const [k, w] of wants) {
    const [sig] = w.keys();
    const off = (p: string) => !wants.has(p) && fkSig(fixed.get(p) ?? fkValues(g.attrs.get(p)!.now)) !== sig;
    if (w.size > 1 || (g.parents.get(k) ?? []).some(off)) clash.add(k);
  }
  for (const [root, r] of reach) {
    plan.groups.set(root, {
      sig: JSON.stringify([[...r.edges].sort(), [...r.seen].filter((k) => clash.has(k)).sort()]),
      members: [...r.seen].map((k) => ({ entityId: g.attrs.get(k)!.entityId, itemId: g.attrs.get(k)!.itemId })),
    });
  }
  /** 그 자식들과 닿은 아래 전부(Set은 도는 동안 더한 것도 돈다) */
  const below = (from: Iterable<string>): Set<string> => {
    const out = new Set(from);
    for (const k of out) for (const c of g.kids.get(k) ?? []) if (wants.has(c)) out.add(c);
    return out;
  };
  const split = below(clash);
  const stop = below([...split, ...[...wants.keys()].filter((k) => hold(g.attrs.get(k)!))]);
  const changed = new Set<string>();
  for (const [k, w] of wants) {
    const { entityId, itemId, now } = g.attrs.get(k)!;
    const cur = fkSig(fkValues(now));
    if (stop.has(k)) {
      // 부모끼리 갈린 자식과 그 아래는 지금 값과 상관없이 남긴다
      if (split.has(k) || [...w.keys()].some((s) => s !== cur)) plan.review.push({ entityId, itemId });
      continue;
    }
    const [want] = w.values();
    const fields: Partial<Record<StdAlignField, StdAlignFieldChange>> = {};
    for (const f of FK_FIELDS) if ((now[f] ?? null) !== want![f]) fields[f] = { before: now[f] ?? null, after: want![f] };
    if (!Object.keys(fields).length) continue;
    const was = Object.fromEntries(alignWatch('attr', 'relink').map((f) => [f, now[f] ?? null])) as StdAlignValues;
    const change: StdAlignChange = { itemId, kind: 'attr', entityId, action: 'relink', fields, was };
    plan.changes.push(change);
    changed.add(k);
  }
  // 바로 위의 바뀌는 속성만 담는다(전부 담으면 긴 경로에서 요청이 길이의 제곱으로 커진다 — 연쇄 보류는 collab이 한다). 바뀌지 않는 속성은 지나 올라간다
  for (const c of plan.changes) {
    const self = alignAttrKey(c), up = new Set<string>(), walk = new Set<string>([self]);
    for (const x of walk) {
      for (const p of g.parents.get(x) ?? []) {
        if (p !== self && (reach.has(p) || changed.has(p))) up.add(p);
        else if (wants.has(p)) walk.add(p);
      }
    }
    plan.needs.set(c, [...up].map((x) => ({ entityId: g.attrs.get(x)!.entityId, itemId: g.attrs.get(x)!.itemId })));
  }
  return plan;
}

/** 미리보기 당시 값(was)과 지금 값이 다른 필드 — was에 있는 필드만 견준다(빈 문자열 · null · 없음 · false는 같은 값) */
export function alignStaleFields(was: StdAlignValues | undefined, current: StdAlignValues): Partial<Record<StdAlignField, StdAlignFieldChange>> {
  const out: Partial<Record<StdAlignField, StdAlignFieldChange>> = {};
  for (const k of STD_ALIGN_FIELDS) {
    if (!was || !Object.hasOwn(was, k)) continue;
    const b = norm(was[k]);
    const a = norm(current[k]);
    if (a !== b) out[k] = { before: b, after: a };
  }
  return out;
}

/**
 * 적용 직전 재검토(§13.1 316줄) — current = alignItemNow(최신본)로 찾은 같은 안정 id의 값(없으면 null = gone).
 * 그 행의 비교 필드(was)가 그대로면 ok — 원본 seq가 달라도(다른 항목 · 다른 필드의 저장은 재검토로 보내지 않는다, WR-16).
 * 처리 방법을 아는 변경(kind · action — 미리보기 change · 적용 pick)은 비교 필드(alignWatch) 전체를 견준다: was에서 빠진 필드가 있으면 견줄 수 없으므로 changed(TP2501-07 —
 * 적용 요청은 그 전에 alignWasMissing으로 400을 돌려준다, 이 판정은 그래도 지나온 값에 대한 안전장치).
 */
export function alignStale(change: { kind?: StdAlignItemKind; action?: StdAlignWizardAction; was?: StdAlignValues }, current: StdAlignValues | null): 'ok' | 'changed' | 'gone' {
  if (!current) return 'gone';
  if (change.kind && change.action && alignWasMissing({ kind: change.kind, action: change.action, was: change.was }).length) return 'changed';
  return Object.keys(alignStaleFields(change.was, current)).length ? 'changed' : 'ok';
}

/** 상태별 수 — 목업 flowCounts(left = 미등록 + 조합 가능 + 기준 위반) · SC-34 ‘할 일’(todo = + 사전에 있음) · done = T-DONE 행 */
export function judgeCounts(rows: readonly StdJudgeRow[]): StdJudgeCounts {
  const by = Object.fromEntries(STD_JUDGE_STATES.map((s) => [s, 0])) as Record<StdJudgeState, number>;
  for (const r of rows) by[r.st] += 1;
  return { ...by, total: rows.length, done: rows.filter((r) => r.code === 'T-DONE').length, todo: STD_JUDGE_TODO.reduce((n, s) => n + by[s], 0), left: by.unreg + by.comb + by.rule };
}

/** 역참조 색인 한 줄(model.judge_refs) */
export interface JudgeRef { itemId: string; refKind: JudgeItemRefKind; refKey: string; /** 그 항목의 엔터티 id(엔터티 행은 자기 id — T-P3-011 · F-776) */ entId: string }

/**
 * 역참조 색인 키(§13.3) — 판정 행마다 그 판정이 기대는 사전 항목. 사전이 바뀌면 judge_dirty의 같은 키로 영향 항목만 다시 판정한다(502 · 503 같은 함수).
 * 속성: 이름 = 용어 이름 키 · 구성 단어 이름 키(+ 사전에 있는 단어 id) · 연결 용어(extra term, 없으면 같은 이름의 유효 용어) id · 그 용어의 도메인 · 코드 id · extra 도메인 id.
 * 엔터티: 엔터티 용어 이름 · id · 구성 단어 — 판정 행과 상관없이 살아 있는(지움 · 참조 아님) 엔터티마다(테이블명이 있어 행이 없는 엔터티 포함, TPG6F11-02).
 * 미등록 단어는 id가 없어 이름 키로만 걸린다. 지운 항목 · 참조 엔터티 · 판정 행이 없는 속성은 키 없음.
 * o.key — 겹침을 없애는 열쇠: item(기본 — 지금 judge_refs 기본 키, 같은 속성 id는 첫 엔터티 것만) · entity(엔터티마다 — 저장 열쇠에 ent_id가 들어간 뒤, F-776).
 */
export function judgeRefs(rows: readonly StdJudgeRow[], model: ModelCheckModel, dict: StdJudgeDict, terms: readonly StdAlignTerm[] = [], o: { key?: 'item' | 'entity' } = {}): JudgeRef[] {
  const out: JudgeRef[] = [];
  const seen = new Set<string>();
  let entId = '';
  const add = (itemId: string, refKind: JudgeItemRefKind, refKey: string) => {
    const k = `${o.key === 'entity' ? `${entId}\u0000` : ''}${itemId}\u0000${refKind}\u0000${refKey}`;
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ itemId, refKind, refKey, entId });
  };
  const ctx = { dict: dict.entries, open: dict.open ?? [] };
  const wordIds = new Map<string, string[]>();
  for (const x of dict.entries) if (x.kind === 'word') wordIds.set(x.name, [...(wordIds.get(x.name) ?? []), x.id]);
  const words = (itemId: string, name: string) => {
    for (const part of decomposeName(name, ctx, []).parts) {
      add(itemId, 'word', judgeNameKey(part.w));
      for (const id of wordIds.get(part.w) ?? []) add(itemId, 'word', judgeIdKey(id));
    }
  };
  const ex = model.extra ?? {};
  // 엔터티 — 판정 행이 있든 없든(테이블명이 있으면 stdJudge가 엔터티 행을 내지 않는다) 살아 있는 엔터티마다(TPG6F11-02):
  // 엔터티 용어 사용처(BH-dictionary-215)와 ‘엔터티 용어 · 단어가 바뀌면 그 엔터티를 다시 판정’이 테이블명 있는 엔터티에도 걸린다
  for (const e of model.entities) {
    if (e.del != null || e.ref) continue;
    entId = e.id;
    add(e.id, 'entity_term', judgeNameKey(e.name));
    const tid = ex.entities?.[e.id]?.term;
    const t = tid !== undefined ? terms.find((x) => x.id === tid) : terms.find((x) => x.kind === 'entity-term' && x.name === e.name && liveTerm(x));
    if (tid !== undefined) add(e.id, 'entity_term', judgeIdKey(tid));
    if (t) add(e.id, 'entity_term', judgeIdKey(t.id));
    words(e.id, e.name);
  }
  for (const r of rows) {
    if (r.entRow || r.ai === null) continue;
    const a = model.entities.find((x) => x.id === r.e)?.attrs.find((y) => y.id === r.ai);
    if (!a) continue;
    const x = ex.attrs?.[a.id];
    entId = r.e;
    add(a.id, 'term', judgeNameKey(a.name));
    const t = x?.term !== undefined ? terms.find((y) => y.id === x.term) : terms.find((y) => y.kind === 'term' && y.name === a.name && liveTerm(y));
    if (x?.term !== undefined) add(a.id, 'term', judgeIdKey(x.term));
    if (t) {
      add(a.id, 'term', judgeIdKey(t.id));
      if (t.domainId) add(a.id, 'domain', judgeIdKey(t.domainId));
      if (t.codeId) add(a.id, 'code', judgeIdKey(t.codeId));
    }
    if (x?.domain) add(a.id, 'domain', judgeIdKey(x.domain));
    words(a.id, a.name);
  }
  return out;
}
