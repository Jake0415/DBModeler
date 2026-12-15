/**
 * 엔터티 다른 영역으로 옮기기(ERD-06 · T-P5-102) — 영향 목록 계산(순수). 판정(막는 조건)은 @neodb/domain entityMoveGate 하나.
 * 계약 조각 model-work-cross-area.openapi.json EntityMoveImpact · 목업 model.html askMove(영향 줄) 그대로:
 * 함께 옮겨지는 속성 수 · 자기 참조 관계, 끊기는 관계(이 영역에 남는 엔터티와의 관계), 일반 속성으로 남는 FK 속성(X-02),
 * 대상 영역에 있던 같은 엔터티 참조 사본(X-03 targetRef), 이 엔터티를 참조하는 다른 영역 — 따라감(작업 중) · 다음 버전(잠김 · 작업 완료).
 */
import type { MoveAreaState } from '@neodb/domain';

/** 문서에서 읽은 엔터티(model-doc liveItems — ref = 참조 사본의 원본 표시) */
export interface MoveDocEntity { id: string; name: string; phys: string; attrs: ReadonlyArray<{ id: string; name: string }>; ref: { area: string; id: string } | null }
/** 문서 관계 — from = 부모, to = 자식, fk = 자식 속성 → 부모 속성 */
export interface MoveDocRelation { id: string; from: string; to: string; fk: ReadonlyArray<{ child: string; parent: string }> }
export interface MoveDocItems { entities: readonly MoveDocEntity[]; relations: readonly MoveDocRelation[] }

export interface AreaRefDto { areaId: string; name: string }
export interface EntityMoveImpactDto {
  to: string;
  attrs: number;
  selfRelations: number;
  cutRelations: Array<{ relId: string; from: { id: string; name: string }; to: { id: string; name: string } }>;
  fkToPlain: Array<{ entityId: string; entityName: string; attrId: string; attrName: string }>;
  targetRef: { entityId: string } | null;
  refsFollow: AreaRefDto[];
  refsLater: AreaRefDto[];
}

/** 이 엔터티를 참조할 수 있는 다른 영역 — 작업본 항목 · 상태(따라감 / 다음 버전 판정) */
export interface OtherArea { state: MoveAreaState; items: MoveDocItems | null }

/** 다른 영역이 참조를 새 원본으로 바로 따라가나 — 작업 중(편집) · 작업 완료 아님 · 사용 중지 아님. 아니면 다음 버전에서 */
export const refFollowsNow = (s: MoveAreaState): boolean => s.lock === 'edit' && !s.workDone && !s.archived;

const byName = (a: AreaRefDto, b: AreaRefDto) => a.name.localeCompare(b.name, 'ko') || (a.areaId < b.areaId ? -1 : a.areaId > b.areaId ? 1 : 0);

/**
 * 영향 목록. src = 원본 작업본, entityId = 옮길 엔터티(원본 실체), tgt = 대상 영역 작업본(없으면 null),
 * others = 원본 · 대상이 아닌 같은 시스템 영역(호출자 열람 범위 안).
 */
export function moveImpact(o: { srcAreaId: string; src: MoveDocItems; entityId: string; toAreaId: string; tgt: MoveDocItems | null; others: readonly OtherArea[] }): EntityMoveImpactDto {
  const ent = new Map(o.src.entities.map((e) => [e.id, e]));
  const me = ent.get(o.entityId);
  if (!me) throw new Error(`원본에 엔터티가 없습니다: ${o.entityId}`);
  const nameOf = (id: string) => ent.get(id)?.name ?? id;
  let selfRelations = 0;
  const cutRelations: EntityMoveImpactDto['cutRelations'] = [];
  const fkToPlain: EntityMoveImpactDto['fkToPlain'] = [];
  for (const r of o.src.relations) {
    const touches = r.from === o.entityId || r.to === o.entityId;
    if (!touches) continue;
    if (r.from === o.entityId && r.to === o.entityId) { selfRelations += 1; continue; }
    cutRelations.push({ relId: r.id, from: { id: r.from, name: nameOf(r.from) }, to: { id: r.to, name: nameOf(r.to) } });
    // FK 속성은 자식(to) 쪽 — 관계가 끊겨도 속성은 일반 속성으로 남는다(X-02)
    const child = ent.get(r.to);
    for (const p of r.fk) {
      const a = child?.attrs.find((x) => x.id === p.child);
      if (child && a) fkToPlain.push({ entityId: child.id, entityName: child.name, attrId: a.id, attrName: a.name });
    }
  }
  const tref = o.tgt?.entities.find((e) => e.ref && e.ref.area === o.srcAreaId && e.ref.id === o.entityId) ?? null;
  const refsFollow: AreaRefDto[] = [], refsLater: AreaRefDto[] = [];
  for (const a of o.others) {
    if (a.state.areaId === o.srcAreaId || a.state.areaId === o.toAreaId) continue;
    if (!a.items?.entities.some((e) => e.ref && e.ref.area === o.srcAreaId && e.ref.id === o.entityId)) continue;
    (refFollowsNow(a.state) ? refsFollow : refsLater).push({ areaId: a.state.areaId, name: a.state.name });
  }
  return {
    to: o.toAreaId, attrs: me.attrs.length, selfRelations, cutRelations, fkToPlain,
    targetRef: tref ? { entityId: tref.id } : null, refsFollow: refsFollow.sort(byName), refsLater: refsLater.sort(byName),
  };
}
