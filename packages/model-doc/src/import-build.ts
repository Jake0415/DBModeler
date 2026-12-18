// 공용 가져오기 빌더(T-P2-403b 할 일 3 · F-417) — 초안 + 계획 → 주어진 문서 위에 한 Y 트랜잭션으로 쓴다.
// api 새 영역 경로(D-038 ③-㉠ — createDoc 위에)와 collab 기존 영역 경로(③-㉡ — collab 현재 문서의 작업용 사본 위에)가 같은 함수를 쓴다.
// 입력 타입은 필요한 칸만 적은 구조 타입이다 — @neodb/domain(ModelDefDraft · ModelDefPlan) · @neodb/rules(PlanEntity)를 가져오지 않는다(@neodb/domain은 속성 칸 파서만 — T-P3-802).
// 계획의 add 테이블 · revive 테이블 · new + take 관계만 쓴다. 살아 있는 기존 엔터티는 바꾸지 않는다(‘추가만’ — 목업 import-excel build M-4).
import * as Y from 'yjs';
import { attrCodeIdOf, attrSecurityFrom } from '@neodb/domain';
import { addEntity, addRelation, addView, attrsOf, entitiesMap, makeAttr, relationsMap, viewsMap, xDiffValue, type YMap } from './doc.js';
import { reviveEntity } from './deletion.js';
import { RESERVED_VIEWS } from './edits.js';
import { isLive } from './snapshot.js';
import { isDocStdStatus, newId as defaultNewId, type AttrInput, type DelMark, type DocStdStatus, type FkCand, type RelKind } from './schema.js';

/** 가져온 엔터티 분류 — 물리명 끝 _M → 기본(M) · _D → 내역(A) · _R → 관계(R) · 그 밖 → 코드 계열(K)(목업 import.html 155줄 · import-excel.html cls) */
export const importCls = (phys: string): 'M' | 'A' | 'R' | 'K' => (/_M$/.test(phys) ? 'M' : /_D$/.test(phys) ? 'A' : /_R$/.test(phys) ? 'R' : 'K');

/**
 * 가져온 엔터티 배치 — FK 깊이별 줄(목업 import.html 305 ~ 307줄 · import-excel.html 같은 줄). 깊이 L의 k번째(1부터):
 * 전체 보기 x = x0 + (k−1)·dx, y = (기존 맨 아래 + gap, 없으면 y0) + L·dy · 물리 보기 x = x0 + (k−1)·pdx, 같은 y. 기존 맨 아래 = 위치 있는 기존 엔터티 y + h의 최댓값
 */
export const IMPORT_DEPTH_LAYOUT = { x0: 60, y0: 60, dx: 380, dy: 300, pdx: 400, h: 260, gap: 40 } as const;

/** 이름 비교 정규형 — NFC · 앞뒤 공백 빼기 · 소문자(@neodb/rules lowName과 같은 정의 — collab 시험이 대조한다) */
export const importLowName = (s: string): string => s.normalize('NFC').trim().toLowerCase();

/**
 * 가져온 속성의 표준 판정(D-181 · D-182) — s = 목업 stdOf(n, p) 결과, term = s가 ok일 때 연결할 사용 용어 id(준수 판정 complianceMarkOf는 ok에 term이 있어야 인정).
 * comb · unreg에는 term이 없다.
 */
export interface ImportStdMark { s: DocStdStatus; term?: string }
/** 판정 맵 키 — 논리명 + 물리명(대소문자 무시, importLowName). 목업 import.html 145줄 stdOf(n, p)는 이름 · 물리명을 함께 본다(D-182) */
export const importStdKey = (logical: string, phys: string): string => `${logical}\u0000${importLowName(phys)}`;
/**
 * 가져오기 표준 판정이 낼 수 있는 값(T-P6-302 · F-1729) — 목업 stdOf(n, p)는 ok(용어 일치) · comb(단어 조합) · unreg(미등록)만 낸다.
 * ex(예외) · req(요청) · na(해당 없음)는 사람이 편집에서 다는 표시라 가져오기 본문에 오면 형식 거절.
 */
export const IMPORT_STD_STATUSES = ['ok', 'comb', 'unreg'] as const;
const isImportStdMark = (m: unknown): m is ImportStdMark => {
  if (!m || typeof m !== 'object' || Array.isArray(m)) return false;
  const { s, term } = m as { s?: unknown; term?: unknown };
  if (!isDocStdStatus(s) || !(IMPORT_STD_STATUSES as readonly string[]).includes(s)) return false;
  return term === undefined || (s === 'ok' && typeof term === 'string' && term.length > 0);
};
/** 판정 맵 검사(빌더 · collab 본문 검사가 같이 쓴다) — 값마다 { s, term? }, term은 ok에만 */
export const isImportStdMap = (o: unknown): o is Record<string, ImportStdMark> =>
  !!o && typeof o === 'object' && !Array.isArray(o) && Object.values(o as Record<string, unknown>).every(isImportStdMark);

export interface ImportColumn {
  phys: string; logical: string; t: string; len: string | null; scale: string | null; pk: boolean; required: boolean;
  defaultValue?: string | null; desc: string | null; fkCand?: FkCand | null;
}
export interface ImportTable {
  phys: string; logical: string; desc: string | null;
  logicalAlts?: ReadonlyArray<{ value: string }>; descAlts?: ReadonlyArray<{ value: string }>;
  columns: ImportColumn[];
}
export interface ImportPlanTable {
  phys: string;
  action: 'add' | 'skip' | 'revive' | 'exclude';
  revive: { source: 'deleted' | 'confirmed'; entityId: string } | null;
}
export interface ImportPlanRelation {
  child: string; parentKind: 'file' | 'target' | 'other'; parentPhys: string; parentAreaId: string | null; parentEntityId: string | null;
  columns: ReadonlyArray<{ col: string; parentCol: string }>; status: 'new' | 'skip'; take: boolean;
}
/** 다른 영역 · 확정본 엔터티(계획 입력 — @neodb/rules PlanEntity와 같은 모양의 필요한 칸) */
export interface ImportSourceEntity {
  id: string; phys: string; name: string; desc: string;
  /** sec · codeId(T-P3-802) — 확정본에서 되살릴 때 같은 id 속성에 옮긴다(호출자가 본문 값을 그대로 넘기고 여기서 domain 파서로 읽는다) */
  attrs: ReadonlyArray<{ id: string; phys: string; name: string; type: string | null; len: number | null; scale: number | null; pk: boolean; nn: boolean; desc: string; sec?: unknown; codeId?: unknown }>;
  /**
   * 확정본 엔터티의 분류 · 전체(all) · 물리(phys) 보기 위치(TP5G6F6-01 — 목업 import.html 276줄 확정본 복사). 확정본에서 되살릴 때만 쓴다:
   * 분류가 비었으면 물리명 접미사(importCls), 전체 보기 위치가 없으면 FK 깊이별 배치(목업 289줄 x == null)
   */
  cls?: string | null;
  pos?: { all?: { x: number; y: number } | null; phys?: { x: number; y: number } | null } | null;
}

export interface ImportInput {
  /** 가져오기 묶음 id(intake.batches.id) — 만든 항목의 imp */
  batchId: string;
  draft: { tables: ReadonlyArray<ImportTable> };
  plan: { tables: ReadonlyArray<ImportPlanTable>; relations: ReadonlyArray<ImportPlanRelation> };
  /** 다른 영역 부모(parentKind = other) — 키 `${영역 id}/${엔터티 id}` */
  otherEntities: Readonly<Record<string, ImportSourceEntity>> | ReadonlyMap<string, ImportSourceEntity>;
  /** 확정본에서 되살릴 엔터티(revive · source = confirmed) — 키 = 엔터티 id */
  reviveEntities?: Readonly<Record<string, ImportSourceEntity>> | ReadonlyMap<string, ImportSourceEntity>;
  /** 지움 표시의 시각 · 주체(파일에 없는 속성을 되살린 엔터티에서 지울 때) */
  by?: string;
  at?: string;
  /** id 발급기(시험이 정해진 id를 넣는다) */
  newId?: () => string;
  /**
   * 표준 판정(importStdKey(논리명, 물리명) → { s, term? } — 목업 import.html 253줄 attrOf s: stdOf(n, p)). 호출자(api)가 서버 판정 규칙으로 만든다.
   * 판정이 없는 컬럼은 s · term 칸을 쓰지 않는다. ok의 term은 속성 term(연결 용어 id — D-181)에 쓴다. 모르는 값이 있으면 쓰기 전에 던진다(문서 그대로)
   */
  std?: Readonly<Record<string, ImportStdMark>>;
  /** FK 깊이별 배치(IMPORT_DEPTH_LAYOUT)를 전체 · 물리 보기에 쓴다 — 기본 true. DB 카탈로그 가져오기는 가져온 테이블 보기 격자를 따로 쓰므로 false */
  place?: boolean;
}

/** 재검토 항목(§13.1 316줄) — 계획을 만든 뒤 대상이 바뀌어 그대로 적용할 수 없는 것. batch-protocol BatchReviewItem과 같은 모양 */
export interface ImportReviewItem { id: string; kind: 'entity' | 'attr' | 'relation'; why: 'changed' | 'gone' | 'same-name' | 'new-relation' }

export interface BuiltImport {
  /** 이 묶음이 만든(되살린 것 포함) 항목의 안정 id — 가져오기 취소 대상 */
  createdIds: string[];
  /** 대상 영역의 기존 엔터티에 이은 관계 id(parentKind = target) */
  linkedRelIds: string[];
  counts: { tables: number; columns: number; relations: number; revived: number };
  /** 비어 있지 않으면 호출하는 쪽은 이 결과를 버린다(전부 아니면 무) */
  review: ImportReviewItem[];
}

const numOrNull = (s: string | null): number | null => (s != null && /^\d+$/.test(s) ? Number(s) : null);
const getOf = <T>(m: Readonly<Record<string, T>> | ReadonlyMap<string, T> | undefined, k: string): T | undefined =>
  m === undefined ? undefined : m instanceof Map ? m.get(k) : Object.prototype.hasOwnProperty.call(m, k) ? (m as Readonly<Record<string, T>>)[k] : undefined; // TP3012-07 — 자체 키만(F-561)

/** 초안 컬럼 → 속성 입력(F-417 — 기본값 · FK 후보 포함) */
function attrInput(c: ImportColumn, id: string, imp: string, ord: number, std?: ImportInput['std']): AttrInput {
  const m = getOf(std, importStdKey(c.logical, c.phys));
  return {
    id, name: c.logical, phys: c.phys, type: c.t || null, len: numOrNull(c.len), scale: numOrNull(c.scale), pk: c.pk, nn: c.required || c.pk,
    desc: c.desc ?? '', imp, ord, defaultValue: c.defaultValue ?? null, fkCand: c.fkCand ?? null,
    ...(m !== undefined ? { s: m.s } : {}), ...(m?.s === 'ok' && m.term ? { term: m.term } : {}),
  };
}
const xDiffOf = (t: ImportTable) => xDiffValue({ n: (t.logicalAlts ?? []).map((a) => a.value), d: (t.descAlts ?? []).map((a) => a.value) });

/**
 * 주어진 문서 위에서 한 Y 트랜잭션으로 가져오기를 쓴다. 바깥에 트랜잭션이 있으면 그 안에 합쳐진다.
 * 재검토 판정(review)은 쓰기 전에 문서를 보고 정한다 — 하나라도 있으면 아무것도 쓰지 않고 돌려준다.
 */
export function buildImport(doc: Y.Doc, input: ImportInput): BuiltImport {
  const nid = input.newId ?? defaultNewId;
  for (const [n, m] of Object.entries(input.std ?? {})) if (!isImportStdMap({ [n]: m })) throw new Error(`모르는 표준 판정입니다: ${n.replace('\u0000', ' / ')} → ${JSON.stringify(m)}`);
  const created: string[] = [];
  const linked: string[] = [];
  const review = new Map<string, ImportReviewItem>();
  const flag = (id: string, kind: ImportReviewItem['kind'], why: ImportReviewItem['why']) => { if (!review.has(id)) review.set(id, { id, kind, why }); };
  const want = new Map(input.plan.tables.filter((t) => t.action === 'add' || t.action === 'revive').map((t) => [importLowName(t.phys), t]));
  const tables = input.draft.tables.filter((t) => want.has(importLowName(t.phys)));
  const ents = entitiesMap(doc);

  // ── 재검토(쓰기 전) ──
  const liveByName = new Map<string, string>();
  ents.forEach((e, id) => { if (isLive(e)) { const k = importLowName(String(e.get('phys') ?? '')); if (k && !liveByName.has(k)) liveByName.set(k, id); } });
  for (const t of tables) {
    const p = want.get(importLowName(t.phys))!;
    const same = liveByName.get(importLowName(t.phys));
    if (p.action === 'add' && same !== undefined) flag(same, 'entity', 'same-name');
    if (p.action === 'revive' && p.revive) {
      const e = ents.get(p.revive.entityId);
      if (p.revive.source === 'deleted') {
        if (!(e instanceof Y.Map)) flag(p.revive.entityId, 'entity', 'gone');
        else if (isLive(e)) flag(p.revive.entityId, 'entity', 'changed');
      } else {
        if (e !== undefined) flag(p.revive.entityId, 'entity', 'changed');
        else if (!getOf(input.reviveEntities, p.revive.entityId)) flag(p.revive.entityId, 'entity', 'gone');
      }
      if (same !== undefined && same !== p.revive.entityId) flag(same, 'entity', 'same-name');
    }
  }
  const takes = input.plan.relations.filter((r) => r.status === 'new' && r.take);
  for (const r of takes) {
    if (r.parentKind !== 'target') continue;
    const pe = r.parentEntityId ? ents.get(r.parentEntityId) : undefined;
    if (!r.parentEntityId || !isLive(pe)) { flag(r.parentEntityId ?? `${r.child}>${r.parentPhys}`, 'entity', 'gone'); continue; }
    const pa = liveAttrsByName(pe);
    for (const c of r.columns) if (!pa.has(importLowName(c.parentCol))) flag(r.parentEntityId, 'entity', 'changed');
  }
  if (review.size > 0) {
    return { createdIds: [], linkedRelIds: [], counts: { tables: 0, columns: 0, relations: 0, revived: 0 }, review: [...review.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)) };
  }

  // ── 쓰기(한 Y 트랜잭션) ──
  /** 물리명(정규형) → { 엔터티 id, 컬럼 물리명(정규형) → 속성 id, 초안 테이블 } */
  const placed = new Map<string, { id: string; attrs: Map<string, string>; t: ImportTable }>();
  let columns = 0, relations = 0, revived = 0;
  /** 지운 항목에서 되살린 엔터티 → 지울 때의 삭제 묶음(grp) — 함께 지운 관계 되살리기(keepBack) 판정용 */
  const delGrp = new Map<string, string>();
  /** 배치할 엔터티(목업 fresh — 새로 만든 것 · 전체 보기 위치가 없는 되살린 것 · 참조 사본) — 초안 순서 */
  const fresh: string[] = [];
  doc.transact(() => {
    for (const t of tables) {
      const p = want.get(importLowName(t.phys))!;
      columns += t.columns.length;
      if (p.action === 'revive' && p.revive) {
        if (p.revive.source === 'deleted') { const g = (ents.get(p.revive.entityId)?.get('del') as DelMark | undefined)?.grp; if (g) delGrp.set(p.revive.entityId, g); }
        const id = p.revive.source === 'deleted' ? reviveDeleted(doc, p.revive.entityId, t, input, nid) : reviveConfirmed(doc, getOf(input.reviveEntities, p.revive.entityId)!, t, input, nid);
        const attrs = new Map<string, string>();
        attrsOf(doc, id)!.forEach((a, aid) => { if (isLive(a)) attrs.set(importLowName(String(a.get('phys') ?? '')), aid); });
        created.push(id, ...attrs.values());
        placed.set(importLowName(t.phys), { id, attrs, t });
        // 지운 항목은 전체 위치가 없을 때만 배치하고, 확정본은 보기별로 빈 위치를 채운다(TP5G6F6-RR2-01 · RR1-01)
        if (!viewPos(doc, 'all')?.has(id) || (p.revive.source === 'confirmed' && !viewPos(doc, 'phys')?.has(id))) fresh.push(id);
        revived += 1;
        continue;
      }
      const attrs = new Map<string, string>();
      const inputs = t.columns.map((c, i) => { const aid = nid(); attrs.set(importLowName(c.phys), aid); created.push(aid); return attrInput(c, aid, input.batchId, i + 1, input.std); });
      const id = addEntity(doc, { id: nid(), name: t.logical, phys: t.phys, desc: t.desc ?? '', cls: importCls(t.phys), imp: input.batchId, attrs: inputs, xDiff: xDiffOf(t) });
      created.push(id);
      placed.set(importLowName(t.phys), { id, attrs, t });
      fresh.push(id);
    }
    const refs = new Map<string, { id: string; attrs: Map<string, string> }>();
    const refOf = (r: ImportPlanRelation) => {
      const key = `${r.parentAreaId}/${r.parentEntityId}`;
      const had = refs.get(key);
      if (had) return had;
      const src = getOf(input.otherEntities, key);
      if (!src || !r.parentAreaId || !r.parentEntityId) return null;
      const attrs = new Map<string, string>();
      const inputs: AttrInput[] = src.attrs.map((a, i) => {
        const aid = nid();
        attrs.set(importLowName(a.phys), aid);
        created.push(aid);
        return { id: aid, name: a.name, phys: a.phys, type: a.type, len: a.len, scale: a.scale, pk: a.pk, nn: a.nn, desc: a.desc, imp: input.batchId, ord: i + 1 };
      });
      const id = addEntity(doc, { id: nid(), name: src.name, phys: src.phys, desc: src.desc, ref: { area: r.parentAreaId, id: r.parentEntityId }, imp: input.batchId, attrs: inputs });
      created.push(id);
      fresh.push(id);
      const ref = { id, attrs };
      refs.set(key, ref);
      return ref;
    };
    const reused = new Set<string>();
    for (const r of takes) {
      const child = placed.get(importLowName(r.child));
      if (!child) continue;
      let parent: { id: string; attrs: Map<string, string> } | null = null;
      if (r.parentKind === 'file') parent = placed.get(importLowName(r.parentPhys)) ?? null;
      else if (r.parentKind === 'other') parent = refOf(r);
      else if (r.parentEntityId) parent = { id: r.parentEntityId, attrs: liveAttrsByName(ents.get(r.parentEntityId)) };
      if (!parent) continue;
      const fk = r.columns.map((c) => ({ child: child.attrs.get(importLowName(c.col)), parent: parent!.attrs.get(importLowName(c.parentCol)) }))
        .filter((x): x is { child: string; parent: string } => !!x.child && !!x.parent);
      if (fk.length !== r.columns.length) continue;
      const cols = r.columns.map((c) => child.t.columns.find((x) => importLowName(x.phys) === importLowName(c.col))!);
      const self = r.parentKind === 'file' && parent.id === child.id;
      const kind: RelKind = self ? 'nonid' : cols.every((c) => c.pk) ? 'id' : 'nonid';
      const opt = self ? 'may' : cols.every((c) => c.required || c.pk) ? 'must' : 'may';
      const name = self && cols.some((c) => /^상위/.test(c.logical)) ? '상위' : '';
      // 살아 있는 같은 관계(같은 부모 · 자식 · FK 짝 — 26 §8 ‘이미 있음’)가 있으면 건너뛴다: 되살리거나 새로 만들지 않고, 기존 관계의 imp · 취소 대상도 그대로(TP2707f-03)
      if (sameRelation(doc, parent.id, child.id, fk, true, reused)) continue;
      // W-3 · WR-06(26 §8-2 · 목업 import-excel build): 같은 부모 · 자식 · FK 짝의 지운 관계가 있으면 그 id로 되살린다 — 없으면 새 id
      const old = sameRelation(doc, parent.id, child.id, fk, false, reused);
      let rid: string;
      if (old) {
        reused.add(old.id);
        old.r.delete('del');
        old.r.set('kind', kind);
        old.r.set('opt', opt);
        old.r.set('card', '0n');
        old.r.set('imp', input.batchId);
        if (!String(old.r.get('name') ?? '')) old.r.set('name', name);
        rid = old.id;
      } else rid = addRelation(doc, { id: nid(), from: parent.id, to: child.id, kind, name, opt, imp: input.batchId, fk });
      created.push(rid);
      if (r.parentKind === 'target') linked.push(rid);
      relations += 1;
    }
    if (delGrp.size > 0) keepBack(doc, delGrp, new Set([...placed.values()].map((x) => x.id)), reused, input.batchId, created, linked);
    if (input.place !== false && fresh.length > 0) placeByDepth(doc, fresh);
  });
  return { createdIds: created, linkedRelIds: linked, counts: { tables: tables.length, columns, relations, revived }, review: [] };
}

const live = (m: unknown): boolean => isLive(m);

/** 보기의 위치 맵 — 보기가 없으면 undefined */
function viewPos(doc: Y.Doc, viewId: string): Y.Map<{ x: number; y: number }> | undefined {
  const v = viewsMap(doc).get(viewId);
  const m = v instanceof Y.Map ? v.get('pos') : undefined;
  return m instanceof Y.Map ? (m as Y.Map<{ x: number; y: number }>) : undefined;
}
/** 예약 보기(전체 · 물리)의 위치 맵 — 없으면 만든다(edits posMap과 같은 규칙) */
function reservedPos(doc: Y.Doc, viewId: 'all' | 'phys'): Y.Map<{ x: number; y: number }> {
  const had = viewPos(doc, viewId);
  if (had) return had;
  addView(doc, { id: viewId, name: RESERVED_VIEWS[viewId]! });
  return viewPos(doc, viewId)!;
}

/**
 * FK 깊이별 배치(목업 import.html 305 ~ 307줄): 깊이 = 살아 있는 관계(자기 참조 빼고)의 부모 쪽으로 가장 긴 사슬 길이(고리는 0에서 끊는다).
 * 맨 아래 = 살아 있는 엔터티 가운데 전체 보기 위치가 있는 것의 y + h 최댓값. fresh의 전체 · 물리 보기 위치 중 빈 보기만 쓴다(TP5G6F6-RR1-01).
 */
function placeByDepth(doc: Y.Doc, fresh: readonly string[]): void {
  const L = IMPORT_DEPTH_LAYOUT;
  const parents = new Map<string, string[]>();
  relationsMap(doc).forEach((r) => {
    if (!live(r)) return;
    const f = String(r.get('from')), t = String(r.get('to'));
    if (f === t) return;
    const ps = parents.get(t);
    if (ps) ps.push(f); else parents.set(t, [f]);
  });
  const lvl = new Map<string, number>();
  /**
   * 목업 depth(id, seen)와 같은 값을 명시적 스택으로(TP5G6F6-03 — 긴 FK 사슬에서 재귀가 스택을 넘지 않게): 부모를 순서대로 보고,
   * 기억한 깊이가 있으면 그 값 · 지나는 길(seen)에 있으면 0(기억하지 않음) · 아니면 내려간다. 끝난 노드 = 부모가 없으면 0, 있으면 1 + 최댓값
   */
  const depth = (root: string): number => {
    const had = lvl.get(root);
    if (had !== undefined) return had;
    const seen = new Set<string>([root]);
    const stack: Array<{ id: string; ps: readonly string[]; i: number; best: number }> = [{ id: root, ps: parents.get(root) ?? [], i: 0, best: 0 }];
    let out = 0;
    while (stack.length > 0) {
      const f = stack[stack.length - 1]!;
      if (f.i < f.ps.length) {
        const p = f.ps[f.i++]!;
        const h = lvl.get(p);
        if (h !== undefined) f.best = Math.max(f.best, h);
        else if (!seen.has(p)) { seen.add(p); stack.push({ id: p, ps: parents.get(p) ?? [], i: 0, best: 0 }); }
        continue;
      }
      const d = f.ps.length ? 1 + f.best : 0;
      lvl.set(f.id, d);
      stack.pop();
      const up = stack[stack.length - 1];
      if (up) up.best = Math.max(up.best, d); else out = d;
    }
    return out;
  };
  // 맨 아래 — 전체 보기 위치가 이미 있는 살아 있는 엔터티(물리 보기만 비어 fresh에 든 되살린 것 포함 — 그 전체 위치는 그대로 남는다)
  const all = viewPos(doc, 'all');
  let top = 0;
  entitiesMap(doc).forEach((e, id) => {
    const p = all?.get(id);
    if (live(e) && p && typeof p.y === 'number') top = Math.max(top, p.y + L.h);
  });
  const y0 = top ? top + L.gap : L.y0;
  const allPos = reservedPos(doc, 'all'), physPos = reservedPos(doc, 'phys');
  /** 보기별 깊이 L의 k 세기 — 빈 보기만 채우므로(TP5G6F6-RR1-01) 보기마다 따로 센다 */
  const cntAll = new Map<number, number>(), cntPhys = new Map<number, number>();
  const nextK = (cnt: Map<number, number>, d: number): number => { const k = (cnt.get(d) ?? 0) + 1; cnt.set(d, k); return k; };
  for (const id of fresh) {
    const needAll = !allPos.has(id), needPhys = !physPos.has(id);
    if (!needAll && !needPhys) continue;
    const d = depth(id);
    const y = y0 + d * L.dy;
    if (needAll) allPos.set(id, { x: L.x0 + (nextK(cntAll, d) - 1) * L.dx, y });
    if (needPhys) physPos.set(id, { x: L.x0 + (nextK(cntPhys, d) - 1) * L.pdx, y });
  }
}

/** FK 짝 집합의 비교 열쇠(자식 속성 id>부모 속성 id, 정렬) */
const fkKey = (pairs: Iterable<readonly [string, string]>): string => [...pairs].map(([c, p]) => `${c}>${p}`).sort().join('|');

/**
 * 지운 관계 중 같은 부모 · 자식 · FK 짝(속성 id — 되살린 속성은 물리명으로 짝지어 원래 id를 쓰므로 같다)인 것 — 다시 가져오기 되살리기(F-501 · S-20).
 * 같은 두 테이블 사이 FK가 둘이어도 짝으로 갈린다(WR-06). alive = true면 살아 있는 같은 관계(이번 묶음에 되살린 것 포함 — TP2707f-03),
 * false면 지운 관계 중 이번 묶음에 아직 쓰지 않은(used 밖) 것. 없으면 null.
 */
function sameRelation(doc: Y.Doc, from: string, to: string, fk: ReadonlyArray<{ child: string; parent: string }>, alive: boolean, used: ReadonlySet<string>): { id: string; r: YMap } | null {
  const want = fkKey(fk.map((x) => [x.child, x.parent] as const));
  let hit: { id: string; r: YMap } | null = null;
  relationsMap(doc).forEach((r, id) => {
    if (hit || live(r) !== alive || (!alive && used.has(id)) || r.get('from') !== from || r.get('to') !== to) return;
    const m = r.get('fk');
    if (m instanceof Y.Map && fkKey((m as Y.Map<string>).entries()) === want) hit = { id, r };
  });
  return hit;
}

/**
 * 함께 지운 관계 되살리기(목업 import-excel keepBack · assets/app.js modelRestore ‘엔터티만 되살릴 때 같은 grp 관계’ — TP2707f-01).
 * 지운 항목에서 되살린 엔터티(delGrp)와 같은 삭제 묶음(grp)으로 지운 관계 중 파일 관계가 쓰지 않은 것을, 양 끝이 살아 있고 FK 속성이 살아 있으면
 * (자식이 이번 파일로 채운 엔터티가 아니면 같은 grp로 함께 지운 자식 FK 속성도 함께 되살려) 같은 id로 되살리고 이 묶음(imp · createdIds)에 담는다.
 * FK 속성이 다른 살아 있는 관계에 이미 쓰이면(파일이 그 컬럼을 다른 부모에 이음) 지운 채 둔다. 자식을 되살렸고 부모가 이 가져오기 밖이면 기존 부모 연결(linked).
 */
function keepBack(doc: Y.Doc, delGrp: ReadonlyMap<string, string>, placedIds: ReadonlySet<string>, used: Set<string>, batchId: string, created: string[], linked: string[]): void {
  const ents = entitiesMap(doc), rels = relationsMap(doc);
  const fkUsed = new Set<string>();
  rels.forEach((r) => { const m = r.get('fk'); if (live(r) && m instanceof Y.Map) (m as Y.Map<string>).forEach((_p, c) => fkUsed.add(`${String(r.get('to'))}:${c}`)); });
  rels.forEach((r, id) => {
    if (live(r) || used.has(id)) return;
    const g = (r.get('del') as DelMark | undefined)?.grp, from = String(r.get('from')), to = String(r.get('to'));
    if (!g || (delGrp.get(from) !== g && delGrp.get(to) !== g)) return;
    const pe = ents.get(from), ce = ents.get(to), m = r.get('fk');
    if (!live(pe) || !live(ce) || !(m instanceof Y.Map) || m.size === 0) return;
    const pa = pe!.get('attrs') as Y.Map<YMap>, ca = ce!.get('attrs') as Y.Map<YMap>;
    const back: string[] = [];
    for (const [c, p] of (m as Y.Map<string>).entries()) {
      const a = ca.get(c);
      if (!live(pa.get(p)) || !a || fkUsed.has(`${to}:${c}`)) return;
      if (!live(a)) { if (delGrp.has(to) || (a.get('del') as DelMark | undefined)?.grp !== g) return; back.push(c); }
    }
    for (const c of back) ca.get(c)!.delete('del');
    r.delete('del');
    r.set('imp', batchId);
    used.add(id);
    for (const c of m.keys()) fkUsed.add(`${to}:${c}`);
    created.push(id, ...back);
    if (delGrp.has(to) && !placedIds.has(from)) linked.push(id);
  });
}

/** 살아 있는 속성: 물리명(정규형) → 속성 id */
function liveAttrsByName(e: unknown): Map<string, string> {
  const out = new Map<string, string>();
  const am = e instanceof Y.Map ? e.get('attrs') : undefined;
  if (am instanceof Y.Map) (am as Y.Map<YMap>).forEach((a, aid) => { if (isLive(a)) out.set(importLowName(String(a.get('phys') ?? '')), aid); });
  return out;
}

/**
 * revive · deleted — 같은 id를 되살리고 파일 컬럼으로 맞춘다(목업 import-excel revive): 같은 물리명 속성은 id를 지키고 칸을 파일 값으로,
 * 없으면 새 속성, 파일에 없는 살아 있는 속성은 새 grp로 지운다(‘다시 가져오기 · 파일에 없는 속성’). 이름 · 설명 · xDiff는 파일 값.
 * 관계는 파일에서 다시 잇되, 같은 부모 · 자식 · FK 짝의 지운 관계는 같은 id로 되살린다(deletedRelation — F-501). 모델 문서의 FK 연결은 관계의 fk 짝이라
 * 목업의 WR-06 속성 FK 표식(fk · fkg · fkp · del.unfk) 옮기기는 따로 없다. reviveEntity가 관계를 함께 되살리지 않으므로 목업 keepBack(함께 돌아온 관계)도 해당 없음.
 */
function reviveDeleted(doc: Y.Doc, id: string, t: ImportTable, input: ImportInput, nid: () => string): string {
  const e = entitiesMap(doc).get(id)!;
  const am = e.get('attrs') as Y.Map<YMap>;
  // 파일 컬럼과 같은 물리명의 지운 속성도 함께 되살린다(목업: 엔터티 + 원하는 컬럼의 속성 키로 modelRestore)
  const wanted = new Set(t.columns.map((c) => importLowName(c.phys)));
  reviveEntity(doc, id);
  am.forEach((a: YMap) => { if (!live(a) && wanted.has(importLowName(String(a.get('phys') ?? '')))) a.delete('del'); });
  fitColumns(doc, id, t, input, nid, true);
  if (!e.get('cls')) e.set('cls', importCls(t.phys)); // 목업 import.html 280줄 — 분류가 있으면 둔다
  return id;
}

/** revive · confirmed — 확정본 엔터티의 id로 넣는다. 같은 물리명 확정본 속성의 id를 지키고, 확정본에만 있는 속성은 이 작업본에 없던 것이라 넣지 않는다 */
function reviveConfirmed(doc: Y.Doc, src: ImportSourceEntity, t: ImportTable, input: ImportInput, nid: () => string): string {
  const byName = new Map(src.attrs.map((a) => [importLowName(a.phys), a]));
  const used = new Set<string>();
  const inputs = t.columns.map((c, i): AttrInput => {
    const k = importLowName(c.phys);
    const keep = byName.get(k);
    if (keep === undefined || used.has(keep.id)) return attrInput(c, nid(), input.batchId, i + 1, input.std);
    used.add(keep.id);
    // 개인정보 직접 지정 · 코드 그룹 연결(T-P3-802)은 엑셀에 없는 값 — 지운 항목에서 되살릴 때처럼 그 속성의 값을 지킨다
    return { ...attrInput(c, keep.id, input.batchId, i + 1, input.std), sec: attrSecurityFrom(keep.sec), codeId: attrCodeIdOf(keep) };
  });
  // 목업 276 · 280줄 — 확정본 엔터티를 복사하므로 분류 · 위치는 확정본 값, 분류가 비었을 때만 물리명 접미사(TP5G6F6-01)
  const cls = typeof src.cls === 'string' && src.cls.trim() ? src.cls : importCls(t.phys);
  const id = addEntity(doc, { id: src.id, name: t.logical, phys: t.phys, desc: t.desc ?? '', cls, imp: input.batchId, attrs: inputs, xDiff: xDiffOf(t) });
  const all = xyOf(src.pos?.all), phys = xyOf(src.pos?.phys);
  if (all) reservedPos(doc, 'all').set(id, all);
  if (phys) reservedPos(doc, 'phys').set(id, phys);
  return id;
}

/** 위치 값 — x · y가 유한한 수일 때만(계약 밖 본문 값은 버린다) */
const xyOf = (p: unknown): { x: number; y: number } | null => {
  if (!p || typeof p !== 'object') return null;
  const { x, y } = p as { x?: unknown; y?: unknown };
  return typeof x === 'number' && Number.isFinite(x) && typeof y === 'number' && Number.isFinite(y) ? { x, y } : null;
};

function fitColumns(doc: Y.Doc, id: string, t: ImportTable, input: ImportInput, nid: () => string, trashExtra: boolean): void {
  const e = entitiesMap(doc).get(id)!;
  const am = e.get('attrs') as Y.Map<YMap>;
  const live = new Map<string, string>();
  am.forEach((a, aid) => { if (isLive(a)) { const k = importLowName(String(a.get('phys') ?? '')); if (!live.has(k)) live.set(k, aid); } });
  const used = new Set<string>();
  t.columns.forEach((c, i) => {
    const k = importLowName(c.phys);
    const keep = live.get(k);
    const v = attrInput(c, keep ?? nid(), input.batchId, i + 1, input.std);
    if (keep !== undefined) {
      if (v.s !== undefined) am.get(keep)!.set('s', v.s); // 목업 import.html 280줄 v.s = stdOf(v.n, v.p) — 오늘 사전으로 다시(판정이 없으면 그대로)
      if (v.term !== undefined) am.get(keep)!.set('term', v.term); // D-181 — ok면 그 용어에 연결(comb · unreg는 있던 연결을 건드리지 않는다)
      used.add(keep);
      const a = am.get(keep)!;
      // 문서에 붙기 전(prelim) Y.Map은 get이 값을 주지 않으므로 칸 값을 직접 만든다 — makeAttr과 같은 기본값
      const fields: Record<string, unknown> = {
        name: v.name, phys: v.phys ?? '', type: v.type ?? null, len: v.len ?? null, scale: v.scale ?? null, pk: v.pk ?? false, nn: v.nn ?? false,
        desc: v.desc ?? '', ord: i + 1, imp: v.imp ?? null,
        defaultValue: v.defaultValue ? v.defaultValue : undefined, fkCand: v.fkCand ? { table: v.fkCand.table, column: v.fkCand.column ?? null } : undefined,
      };
      for (const [key, nv] of Object.entries(fields)) { if (nv === undefined) a.delete(key); else a.set(key, nv); }
    } else {
      const [aid, m] = makeAttr(v, i + 1);
      used.add(aid);
      am.set(aid, m);
    }
  });
  if (trashExtra) {
    const mark: DelMark = { at: input.at ?? new Date().toISOString(), by: input.by ?? 'import', grp: nid() };
    am.forEach((a, aid) => { if (isLive(a) && !used.has(aid)) a.set('del', mark); });
  }
  e.set('name', t.logical);
  e.set('phys', t.phys);
  e.set('desc', t.desc ?? '');
  e.set('imp', input.batchId);
  const x = xDiffOf(t);
  if (x) e.set('xDiff', x); else e.delete('xDiff');
}
