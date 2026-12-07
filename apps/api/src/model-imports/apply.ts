/**
 * 가져오기 적용 — 초안 + 계획 → 모델 문서 변경(T-P2-302 할 일 8, D-038).
 * ㉠ 새 영역(W1 기본): 영역 · 모델 버전 행이 같은 트랜잭션에서 처음 생겨 collab 방이 있을 수 없다 → API가 createDoc + 추가 상태를
 *    seq 0 before_import 체크포인트 · seq 1 갱신으로 직접 쓴다(쓰기 주인 원칙의 좁은 예외 — D-038 ③-㉠). collab은 방을 열 때 체크포인트부터 읽는다.
 * ㉡ 기존 영역 · 항목 단위 취소: collab만 쓴다 → ModelApplyPort(403b 끝점 어댑터). 403b 전에는 포트가 없어 409 CONFLICT_STATE.
 */
import * as Y from 'yjs';
import type { ModelDefDraft, ModelDefDraftTable, ModelDefPlan, PlanRelation } from '@neodb/domain';
import { addEntity, addRelation, createDoc, newId, type AttrInput, type RelKind } from '@neodb/model-doc';
import { lowName, type PlanEntity } from '@neodb/rules';

/** 적용 결과 — 만든 항목 id(가져오기 취소 대상) · 기존 항목에 이은 관계 id · 수 */
export interface BuiltImport {
  createdIds: string[];
  linkedRelIds: string[];
  counts: { tables: number; columns: number; relations: number; revived: number };
}

/** 기존 영역 묶음 적용 요청(403b 끝점 입력 — 같은 게이트 · before_import · 한 Y 트랜잭션 · change_batches) */
export interface ModelApplyBatch {
  batchId: string;
  kind: 'import_excel';
  fileHash: string;
  by: string;
  /** 적용할 Y 갱신(서버가 최신 작업본 위에서 만든 것이 아니라, collab이 자기 문서에 같은 함수로 다시 만든다 — 그래서 초안 · 계획을 넘긴다) */
  draft: ModelDefDraft;
  plan: ModelDefPlan;
}

/**
 * collab 쓰기 주인 이음매(T-P2-403b가 구현) — apply(areaId, ver, baseSeq, batch) → 적용한 순번 구간.
 * 403b 끝점 요구: POST {collab}/internal/areas/{areaId}/versions/{ver}/batches · 본문 { baseSeq, batch } ·
 * 응답 200 { seqFrom, seqTo, changeBatchId, createdIds, linkedRelIds } · 409 = 계획을 만든 뒤 작업본이 바뀜(PLAN_CHANGED) · 423 = 결재 중.
 */
export interface ModelApplyPort {
  apply(areaId: string, ver: number, baseSeq: number, batch: ModelApplyBatch): Promise<{ seqFrom: number; seqTo: number; changeBatchId: string; createdIds: string[]; linkedRelIds: string[] }>;
  /** 항목 단위 가져오기 취소(grp = 묶음 id 제자리 지움 + before_restore · restore 묶음) */
  undo(areaId: string, ver: number, seq: number, o: { changeBatchId: string; alsoRemove: string[]; /** 최종 삭제 집합(미리 보기와 같은 계산, TP2302-R1-03) */ removeIds: string[]; by: string }): Promise<{ seqFrom: number; seqTo: number; changeBatchId: string }>;
}

export const MODEL_APPLY_PORT = Symbol('MODEL_APPLY_PORT');

const numOrNull = (s: string | null): number | null => (s != null && /^\d+$/.test(s) ? Number(s) : null);

/**
 * 새 영역 문서 — 빈 문서(meta) 상태(체크포인트 seq 0)와 가져온 내용 갱신(seq 1). 계획의 add 테이블 · new · take 관계만.
 * 부모: file = 같은 파일 테이블 · other = 다른 영역 확정본 엔터티 → 참조 엔터티(ref = { area, id })를 하나씩 만들어 잇는다.
 * otherEntities = 다른 영역 부모 엔터티(계획 입력의 확정본 — 속성을 참조 엔터티로 옮긴다).
 */
export function buildNewAreaDoc(o: {
  systemCode: string; areaId: string; ver: number; batchId: string;
  draft: ModelDefDraft; plan: ModelDefPlan; otherEntities: ReadonlyMap<string, PlanEntity>;
}): { before: Uint8Array; update: Uint8Array; built: BuiltImport } {
  const doc = createDoc({ systemCode: o.systemCode, area: o.areaId, ver: o.ver });
  const before = Y.encodeStateAsUpdate(doc);
  const sv = Y.encodeStateVector(doc);
  const created: string[] = [];
  const applied = new Set(o.plan.tables.filter((t) => t.action === 'add').map((t) => t.phys));
  const tables = o.draft.tables.filter((t) => applied.has(t.phys));
  /** 물리명 → { 엔터티 id, 컬럼 물리명(소문자) → 속성 id } */
  const ents = new Map<string, { id: string; attrs: Map<string, string>; t: ModelDefDraftTable }>();
  let columns = 0;
  for (const t of tables) {
    const attrs = new Map<string, string>();
    const inputs: AttrInput[] = t.columns.map((c, i) => {
      const id = newId();
      attrs.set(lowName(c.phys), id);
      created.push(id);
      return { id, name: c.logical, phys: c.phys, type: c.t || null, len: numOrNull(c.len), scale: numOrNull(c.scale), pk: c.pk, nn: c.required || c.pk, desc: c.desc ?? '', imp: o.batchId, ord: i + 1 };
    });
    columns += inputs.length;
    const id = addEntity(doc, { id: newId(), name: t.logical, phys: t.phys, desc: t.desc ?? '', imp: o.batchId, attrs: inputs });
    created.push(id);
    ents.set(lowName(t.phys), { id, attrs, t });
  }
  const refs = new Map<string, { id: string; attrs: Map<string, string> }>();
  const refOf = (r: PlanRelation) => {
    const key = `${r.parentAreaId}/${r.parentEntityId}`;
    let ref = refs.get(key);
    if (ref) return ref;
    const src = o.otherEntities.get(key);
    if (!src || !r.parentAreaId || !r.parentEntityId) return null;
    const attrs = new Map<string, string>();
    const inputs: AttrInput[] = src.attrs.map((a, i) => {
      const id = newId();
      attrs.set(lowName(a.phys), id);
      created.push(id);
      return { id, name: a.name, phys: a.phys, type: a.type, len: a.len, scale: a.scale, pk: a.pk, nn: a.nn, desc: a.desc, imp: o.batchId, ord: i + 1 };
    });
    const id = addEntity(doc, { id: newId(), name: src.name, phys: src.phys, desc: src.desc, ref: { area: r.parentAreaId, id: r.parentEntityId }, imp: o.batchId, attrs: inputs });
    created.push(id);
    ref = { id, attrs };
    refs.set(key, ref);
    return ref;
  };
  let relations = 0;
  for (const r of o.plan.relations) {
    if (r.status !== 'new' || !r.take) continue;
    const child = ents.get(lowName(r.child));
    if (!child) continue;
    const parent = r.parentKind === 'file' ? ents.get(lowName(r.parentPhys)) ?? null : r.parentKind === 'other' ? refOf(r) : null;
    if (!parent) continue;
    const fk = r.columns.map((c) => ({ child: child.attrs.get(lowName(c.col)), parent: parent.attrs.get(lowName(c.parentCol)) })).filter((p): p is { child: string; parent: string } => !!p.child && !!p.parent);
    if (fk.length !== r.columns.length) continue;
    const cols = r.columns.map((c) => child.t.columns.find((x) => lowName(x.phys) === lowName(c.col))!);
    const self = r.parentKind === 'file' && parent.id === child.id;
    const kind: RelKind = self ? 'nonid' : cols.every((c) => c.pk) ? 'id' : 'nonid';
    const opt = self ? 'may' : cols.every((c) => c.required || c.pk) ? 'must' : 'may';
    const name = self && cols.some((c) => /^상위/.test(c.logical)) ? '상위' : '';
    created.push(addRelation(doc, { id: newId(), from: parent.id, to: child.id, kind, name, opt, imp: o.batchId, fk }));
    relations += 1;
  }
  return { before, update: Y.encodeStateAsUpdate(doc, sv), built: { createdIds: created, linkedRelIds: [], counts: { tables: tables.length, columns, relations, revived: 0 } } };
}
