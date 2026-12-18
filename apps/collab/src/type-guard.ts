// 중지 타입 쓰기 막기(F-1176 · T-P6-G7B) — 타입 사용 중지 · 옮기기(api types.service write — types.rules 배타 자문 잠금)와 모델 저장이 겹쳐도
// 사용 중지한 논리 타입을 새로 쓰는 갱신이 저장되지 않게 한다.
//  · 쓰기 판정(DocCtl.trial): 이 갱신이 새로 쓰는 타입(typeUsesOfTransaction)을 DB에서 읽어(Store.retiredTypes) 중지면 거부 — CONFLICT_STATE · detail.reason 'retired'
//    (api 타입 중지 거절 CONFLICT_STATE · reason retired와 같은 코드 · 문구 TYPE_CONFLICT_MSG.retired).
//  · 저장 트랜잭션(Store.saveBatch): 판정 뒤 · 커밋 전에 중지가 커밋되는 틈 — types.rules를 공유 자문 잠금으로 잡고 다시 보고, 중지면 TypeRetiredError(아무것도 넣지 않음).
// ‘쓴다’ = 살아 있는 속성의 type 칸(축약)이 이 갱신에서 생김 · 바뀜 · 되살아남. 참조 사본(ref — 다른 영역 확정본 복사)은 새로 쓰는 것이 아니다(D-110 — 이미 쓰던 곳은 그대로).
import * as Y from 'yjs';

/** 이 갱신이 새로 쓰는 타입 한 곳 */
export interface TypeUse { entityId: string; attrId: string; type: string }

const live = (m: Y.Map<unknown>): boolean => m.get('del') === undefined || m.get('del') === null;
const isRefCopy = (ent: Y.Map<unknown>): boolean => {
  const r = ent.get('ref');
  return typeof r === 'object' && r !== null;
};

/**
 * 트랜잭션 하나가 새로 쓰게 한 타입(afterTransaction 안에서 부른다). 새 엔터티 · 새 속성 맵 · 새 속성 · type 칸 바뀜 · 엔터티 · 속성 되살림(del 칸 바뀜).
 * 순서: 엔터티 id · 속성 id
 */
export function typeUsesOfTransaction(tr: Y.Transaction): TypeUse[] {
  const out = new Map<string, TypeUse>();
  const ents = tr.doc.getMap('entities');
  const put = (ent: Y.Map<unknown>, entityId: string, attr: unknown, attrId: string): void => {
    if (!(attr instanceof Y.Map) || !live(attr) || !live(ent) || isRefCopy(ent)) return;
    const t = attr.get('type');
    if (typeof t === 'string' && t !== '') out.set(`${entityId}\u0000${attrId}`, { entityId, attrId, type: t });
  };
  const all = (ent: unknown, entityId: string): void => {
    if (!(ent instanceof Y.Map)) return;
    const attrs: unknown = ent.get('attrs');
    if (attrs instanceof Y.Map) attrs.forEach((a, aid) => put(ent, entityId, a, aid));
  };
  for (const [type, subs] of tr.changed) {
    const m: unknown = type;
    if (m === ents) {
      for (const eid of subs) if (eid !== null) all(ents.get(eid), eid); // 새(또는 바꿔 둔) 엔터티 — 속성 전부
      continue;
    }
    if (!(m instanceof Y.Map) || !m._item || m._item.parentSub === null) continue;
    // 엔터티 맵 — 속성 맵을 새로 둠 · 되살림
    if (m._item.parent === ents) {
      if (subs.has('attrs') || subs.has('del') || subs.has('ref')) all(m, m._item.parentSub);
      continue;
    }
    // 속성 맵에 새 속성
    if (m._item.parentSub === 'attrs') {
      const ent: unknown = m._item.parent;
      if (ent instanceof Y.Map && ent._item?.parent === ents && ent._item.parentSub !== null) {
        for (const aid of subs) if (aid !== null) put(ent, ent._item.parentSub, m.get(aid), aid);
      }
      continue;
    }
    // 속성 하나 — type 칸 바뀜 · 되살림
    if (!subs.has('type') && !subs.has('del')) continue;
    const attrs: unknown = m._item.parent;
    if (!(attrs instanceof Y.Map) || !attrs._item || attrs._item.parentSub !== 'attrs') continue;
    const ent: unknown = attrs._item.parent;
    if (ent instanceof Y.Map && ent._item?.parent === ents && ent._item.parentSub !== null) put(ent, ent._item.parentSub, m, m._item.parentSub);
  }
  return [...out.values()].sort((a, b) => (a.entityId === b.entityId ? (a.attrId < b.attrId ? -1 : a.attrId > b.attrId ? 1 : 0) : a.entityId < b.entityId ? -1 : 1));
}

/** 쓴 타입 축약(중복 없음 · 정렬) */
export const typeAbsOf = (uses: readonly TypeUse[]): string[] => [...new Set(uses.map((u) => u.type))].sort();

/** 저장 트랜잭션이 중지 타입을 보고 거절함(F-1176) — 아무것도 넣기 전에 던지므로 커밋되지 않은 것이 분명하다 */
export class TypeRetiredError extends Error {
  constructor(readonly types: readonly string[]) {
    super(`사용 중지한 타입(${types.join(', ')})을 쓰는 갱신이라 저장을 거절함`);
    this.name = 'TypeRetiredError';
  }
}

/** api types.sql lockTypeRules와 같은 자문 잠금 키 — api는 배타(pg_advisory_xact_lock), 저장은 공유(pg_advisory_xact_lock_shared) */
export const TYPE_RULES_LOCK_KEY = 'types.rules';
