import {
  STD_ALIGN_FIELDS, STD_JUDGE_STATES, STD_JUDGE_TODO, alignWasMissing, alignWatch, alignWrites, judgeIdKey, judgeNameKey,
  type JudgeItemRefKind, type StdAlignAction, type StdAlignChange, type StdAlignField, type StdAlignFieldChange, type StdAlignItemKind, type StdAlignPick,
  type StdAlignSkip, type StdAlignValue, type StdAlignValues, type StdJudgeCounts, type StdJudgeState,
} from '@neodb/domain';
import { decomposeName } from './dict-check.js';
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

/** 항목의 지금 값(STD_ALIGN_FIELDS) — 안정 id로만 찾는다. 없음 · 지움 · 참조 엔터티 · 지운 엔터티 아래 속성이면 null(재검토 gone) */
export function alignItemNow(model: ModelCheckModel, kind: StdAlignItemKind, itemId: string): StdAlignValues | null {
  const ex = model.extra ?? {};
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
    const x = ex.attrs?.[a.id];
    return {
      name: norm(a.name), phys: norm(a.phys), t: norm(a.type), len: norm(a.len), scale: norm(a.scale), domain: norm(x?.domain), term: norm(x?.term),
      s: norm(x?.s), doc: norm(x?.reqDoc), cand: x?.cand ? true : null, why: norm(x?.s === 'na' ? x.naReason : x?.exReason),
    };
  }
  return null;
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

const findRow = (rows: readonly StdJudgeRow[], kind: StdAlignItemKind, itemId: string) =>
  rows.find((r) => (kind === 'entity' ? r.entRow === true && r.e === itemId : !r.entRow && r.ai === itemId));

const entityOf = (model: ModelCheckModel, kind: StdAlignItemKind, itemId: string): string =>
  kind === 'entity' ? itemId : (model.entities.find((e) => e.attrs.some((a) => a.id === itemId))?.id ?? '');

/** 처리 방법 → 쓸 값(after). 계산하지 못하면 까닭 */
function afterOf(p: StdAlignPick, now: StdAlignValues, dict: StdAlignDict): StdAlignValues | StdAlignSkip {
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
  return picks.map((p) => {
    const base = { itemId: p.itemId, kind: p.kind, entityId: entityOf(model, p.kind, p.itemId), action: p.action };
    const now = alignItemNow(model, p.kind, p.itemId);
    if (!now) return { ...base, fields: {}, was: {}, skip: 'gone' as const };
    const was = Object.fromEntries(alignWatch(p.kind, p.action).map((k) => [k, now[k] ?? null])) as StdAlignValues;
    const row = findRow(rows, p.kind, p.itemId);
    // 승인 완료(T-DONE) 행은 목록 처리가 없지만 띠 [반영]이 ‘용어 적용’으로 보낸다(목업 standardize.html 467 ~ 480 · D-082) — 그 조합만 허용
    const doneApply = row?.code === 'T-DONE' && p.action === 'apply_term';
    if (!row || (!doneApply && !alignActions(row, model).includes(p.action))) return { ...base, fields: {}, was, skip: 'not_allowed' as const };
    const after = afterOf(p, now, dict);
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
 * 건드리지 않는 것: 지운 관계 · 지운 항목 · 참조 엔터티 · 타입을 바꾸는 처리로 직접 고른 자식(그 고름이 우선) · 두 엔터티에 같은 id(어느 쪽인지 모름) ·
 * hold(id)가 참인 자식과 그 아래(동료가 그사이 바꿈 — 부르는 쪽이 재검토로 남긴다).
 */
export function alignFkChanges(model: ModelCheckModel, changes: readonly StdAlignChange[], hold: (itemId: string) => boolean = () => false): StdAlignChange[] {
  const count = new Map<string, number>();
  for (const e of model.entities) for (const a of e.attrs) count.set(a.id, (count.get(a.id) ?? 0) + 1);
  const kids = new Map<string, Array<{ entityId: string; itemId: string }>>();
  for (const r of model.relations) {
    if (isDel(r)) continue;
    for (const f of r.fk) kids.set(f.parent, [...(kids.get(f.parent) ?? []), { entityId: r.to, itemId: f.child }]);
  }
  const typed = (c: StdAlignChange) => c.kind === 'attr' && !c.skip && alignWrites('attr', c.action).includes('t');
  const seen = new Set(changes.filter(typed).map((c) => c.itemId));
  const out: StdAlignChange[] = [];
  for (const c of changes) {
    if (c.action !== 'relink' || !typed(c) || !FK_FIELDS.some((k) => c.fields[k])) continue;
    const want = Object.fromEntries(FK_FIELDS.map((k) => [k, c.fields[k] ? c.fields[k]!.after : (c.was[k] ?? null)])) as Record<(typeof FK_FIELDS)[number], StdAlignValue>;
    const todo = [c.itemId];
    for (let p = todo.shift(); p !== undefined; p = todo.shift()) {
      for (const k of kids.get(p) ?? []) {
        if (seen.has(k.itemId) || count.get(k.itemId) !== 1 || hold(k.itemId)) continue;
        seen.add(k.itemId);
        const now = alignItemNow(model, 'attr', k.itemId);
        if (!now) continue;
        todo.push(k.itemId);
        const fields: Partial<Record<StdAlignField, StdAlignFieldChange>> = {};
        for (const f of FK_FIELDS) if ((now[f] ?? null) !== want[f]) fields[f] = { before: now[f] ?? null, after: want[f] };
        if (!Object.keys(fields).length) continue;
        const was = Object.fromEntries(alignWatch('attr', 'relink').map((f) => [f, now[f] ?? null])) as StdAlignValues;
        out.push({ itemId: k.itemId, kind: 'attr', entityId: k.entityId, action: 'relink', fields, was });
      }
    }
  }
  return out;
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
export function alignStale(change: { kind?: StdAlignItemKind; action?: StdAlignAction; was?: StdAlignValues }, current: StdAlignValues | null): 'ok' | 'changed' | 'gone' {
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
