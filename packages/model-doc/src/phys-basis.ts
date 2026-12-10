// 물리 반영 기준 pm(T-P3-012 · F-454 · F-481 · F-559) — [물리에 반영] = ‘지금 모델을 물리 모델 기준으로 삼는다’.
// 문서에 물리 모델 사본을 넣지 않는다: meta.pm에 반영 순번 · 그 시점 스냅샷 해시 · 체크포인트 id만 적고,
// 스냅샷 본문은 서버가 체크포인트로 저장한다(013 · 014). 재검사(modelCheck opts.phys)는 그 스냅샷을 physModelOf로 바꿔 넘긴다.
import type * as Y from 'yjs';
import { metaMap } from './doc.js';
import { isFilledStr, isPhysBasis } from './mark-values.js';
import { physBasisCopy, toSnapshot } from './snapshot.js';
import { toDdlExtra, type DocDdlExtra } from './std-marks.js';
import type { EntitySnap, PhysBasis, RelationSnap, Snapshot } from './schema.js';

/** 문서의 물리 반영 기준 — 반영한 적이 없거나 형식이 틀리면 null */
export function physBasisOf(doc: Y.Doc): PhysBasis | null {
  const v = metaMap(doc).get('pm');
  return isPhysBasis(v) ? physBasisCopy(v) : null;
}

/**
 * [물리에 반영]할 스냅샷 — 지금 문서의 toSnapshot에서 pm을 뺀 것(반영 기준이 자기 자신을 가리키지 않게).
 * 호출자(collab · 서버)는 이 값을 체크포인트로 저장하고 sha256(canonicalize(이 값))을 hash로 reflectToPhys에 넘긴다.
 */
export function physSnapshotOf(doc: Y.Doc): Snapshot {
  const { pm: _pm, ...snap } = toSnapshot(doc);
  return snap;
}

export interface PhysReflectInput {
  /** physSnapshotOf 정규화 문자열의 해시(호출자 계산 — model-doc에 Node 모듈 금지) */
  hash: string;
  by: string;
  at?: string;
  /** 그 스냅샷을 담은 체크포인트 id(서버가 저장했으면) */
  ckpt?: string | null;
}

/** [물리에 반영] 실행 — meta.pm을 한 Y 트랜잭션으로 쓴다(반영 순번 = 이전 + 1). 형식이 틀리면 던지고 문서는 그대로 */
export function reflectToPhys(doc: Y.Doc, input: PhysReflectInput, origin?: unknown): PhysBasis {
  if (!isFilledStr(input.hash) || !isFilledStr(input.by)) throw new Error('물리 반영 기준은 hash · by가 있어야 합니다');
  if (input.ckpt !== undefined && input.ckpt !== null && !isFilledStr(input.ckpt)) throw new Error('ckpt는 비지 않은 글이어야 합니다');
  const prev = physBasisOf(doc);
  const pm: PhysBasis = { n: (prev?.n ?? 0) + 1, hash: input.hash, at: input.at ?? new Date().toISOString(), by: input.by };
  if (input.ckpt) pm.ckpt = input.ckpt;
  if (!isFilledStr(pm.at)) throw new Error('at은 비지 않은 글이어야 합니다');
  doc.transact(() => { metaMap(doc).set('pm', pm); }, origin);
  return physBasisCopy(pm);
}

/**
 * 물리 기준 모델(rules modelCheck opts.phys에 넘길 모양 — ModelCheckModel과 구조가 같다, rules 타입은 가져오지 않음).
 * 반영 시점 스냅샷(체크포인트 본문)에서 엔터티 · 관계 + 판정 칸(toDdlExtra)을 꺼낸다.
 */
export interface PhysModelInput { entities: EntitySnap[]; relations: RelationSnap[]; extra?: DocDdlExtra }

export function physModelOf(snap: { entities: readonly EntitySnap[]; relations: readonly RelationSnap[] }): PhysModelInput {
  const extra = toDdlExtra(snap);
  const out: PhysModelInput = { entities: [...snap.entities], relations: [...snap.relations] };
  if (Object.keys(extra).length) out.extra = extra;
  return out;
}
