// 중지 타입 쓰기 막기(F-1176 · T-P6-G7B) — 타입 사용 중지 · 옮기기(api types.service write — types.rules 배타 자문 잠금)와 모델 저장이 겹쳐도
// 사용 중지한 논리 타입을 새로 쓰는 갱신이 저장되지 않게 한다.
//  · 쓰기 판정(DocCtl.trial): 이 갱신이 새로 쓰는 타입(typeUsesOfTransaction)을 DB에서 읽어(Store.retiredTypes) 중지면 거부 — CONFLICT_STATE · detail.reason 'retired'
//    (api 타입 중지 거절 CONFLICT_STATE · reason retired와 같은 코드 · 문구 TYPE_CONFLICT_MSG.retired).
//  · 저장 트랜잭션(Store.saveBatch): 판정 뒤 · 커밋 전에 중지가 커밋되는 틈 — types.rules를 공유 자문 잠금으로 잡고 다시 보고, 중지면 TypeRetiredError(아무것도 넣지 않음).
// ‘쓴다’ = 살아 있는 속성의 type 칸(축약)이 이 갱신에서 생김 · 바뀜 · 되살아남. 참조 사본(ref — 다른 영역 확정본 복사)은 새로 쓰는 것이 아니다(D-110 — 이미 쓰던 곳은 그대로).
// 수정 1 TP6G7B-02: dom 칸(도메인명)도 쓴다 — api usedAnywhere와 같은 규칙(type 축약 또는 parseDomName(dom)의 축약).
// 수정 2 TP6G7B-RR1-01: 기존 속성은 바뀐 칸만 본다(type만 바뀌면 type, dom만이면 dom). 새로 만들거나 되살린 속성은 두 칸 모두.
// 수정 1 TP6G7B-03: 서버 묶음(시점 되돌리기 · 가져오기 · 표준 맞추기 등)도 같은 판정을 묶음 트랜잭션에서 한다(batch/tx.ts).
import * as Y from 'yjs';
import { parseDomName } from '@neodb/rules';

/** 이 갱신이 새로 쓰는 타입 한 곳 — type 칸(축약) 또는 dom 칸(도메인명 — 축약은 parseDomName으로) */
export type TypeUse = { entityId: string; attrId: string; type: string } | { entityId: string; attrId: string; dom: string };

/** 판정 키 앞붙이 — dom 칸 값(축약 키 [A-Z]{1,3}와 겹치지 않음) */
export const DOM_USE = 'dom:';
/** 쓴 곳 하나의 판정 키 — type = 축약 그대로, dom = DOM_USE + 도메인명 */
export const typeUseKey = (u: TypeUse): string => ('type' in u ? u.type : `${DOM_USE}${u.dom}`);

/**
 * 판정 키 → 사용 중지한 타입 축약(아니면 null). types = 논리 타입 전부(상태 포함 — 도메인명 해석에 중지 타입도 쓴다).
 * 축약 키는 그 행, 도메인명은 parseDomName(api usedAnywhere와 같은 해석)의 축약 행. 표에 없음 · 해석 못 함 · 사용 = null
 */
export function retiredOfKeys(keys: readonly string[], types: ReadonlyArray<{ ab: string; status: string }>): Map<string, string | null> {
  const status = new Map(types.map((t) => [t.ab, t.status]));
  const out = new Map<string, string | null>();
  for (const k of keys) {
    const ab = k.startsWith(DOM_USE) ? parseDomName(k.slice(DOM_USE.length), types)?.ab : k;
    const s = ab === undefined ? undefined : status.get(ab);
    out.set(k, ab !== undefined && s !== undefined && s !== '사용' ? ab : null);
  }
  return out;
}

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
  // only = 기존 속성에서 바뀐 칸만(수정 2 TP6G7B-RR1-01 — D-110대로 옛 중지 축약명이 남은 속성에서 다른 칸만 바꿔도 거절하지 않게). 없음 = 새로 만들거나 되살린 속성 — 두 칸 모두
  const put = (ent: Y.Map<unknown>, entityId: string, attr: unknown, attrId: string, only?: { type: boolean; dom: boolean }): void => {
    if (!(attr instanceof Y.Map) || !live(attr) || !live(ent) || isRefCopy(ent)) return;
    const t = attr.get('type');
    if ((only?.type ?? true) && typeof t === 'string' && t !== '') out.set(`${entityId}\u0000${attrId}\u0000t`, { entityId, attrId, type: t });
    const d = attr.get('dom');
    if ((only?.dom ?? true) && typeof d === 'string' && d !== '') out.set(`${entityId}\u0000${attrId}\u0000u`, { entityId, attrId, dom: d });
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
    // 속성 하나 — type · dom 칸 바뀜(바뀐 칸만) · 되살림(두 칸 모두)
    if (!subs.has('type') && !subs.has('dom') && !subs.has('del')) continue;
    const attrs: unknown = m._item.parent;
    if (!(attrs instanceof Y.Map) || !attrs._item || attrs._item.parentSub !== 'attrs') continue;
    const ent: unknown = attrs._item.parent;
    const only = subs.has('del') ? undefined : { type: subs.has('type'), dom: subs.has('dom') };
    if (ent instanceof Y.Map && ent._item?.parent === ents && ent._item.parentSub !== null) put(ent, ent._item.parentSub, m, m._item.parentSub, only);
  }
  // 순서: 엔터티 id · 속성 id · type 먼저
  return [...out.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, u]) => u);
}

/**
 * 여러 트랜잭션에서 모은 쓴 곳 중 지금 문서에도 그대로 남은 것만(중복 없음 · 순서 유지) — 서버 묶음(run.ts planBatch)이 작업용 사본에서 모은 뒤 부른다.
 * 묶음 안에서 나중에 지우거나 값을 바꾼 속성은 빠진다(나중 값은 그 트랜잭션에서 따로 모인다)
 */
export function liveTypeUses(doc: Y.Doc, uses: readonly TypeUse[]): TypeUse[] {
  const seen = new Set<string>();
  const out: TypeUse[] = [];
  for (const u of uses) {
    const k = `${u.entityId}\u0000${u.attrId}\u0000${typeUseKey(u)}`;
    if (seen.has(k)) continue;
    seen.add(k);
    const ent: unknown = doc.getMap('entities').get(u.entityId);
    if (!(ent instanceof Y.Map) || !live(ent) || isRefCopy(ent)) continue;
    const attrs: unknown = ent.get('attrs');
    const attr: unknown = attrs instanceof Y.Map ? attrs.get(u.attrId) : undefined;
    if (!(attr instanceof Y.Map) || !live(attr)) continue;
    if ('type' in u ? attr.get('type') === u.type : attr.get('dom') === u.dom) out.push(u);
  }
  return out;
}

/** 서버 묶음이 사용 중지한 타입을 쓸 때의 거절 이유(BatchFailure issues[].code — path = entities.<엔터티>.attrs.<속성>). api collabFailureError가 detail.reason retired로 바꾼다 */
export const TYPE_RETIRED_ISSUE = 'type_retired';

/** 쓴 곳의 판정 키(typeUseKey — 중복 없음 · 정렬) */
export const typeAbsOf = (uses: readonly TypeUse[]): string[] => [...new Set(uses.map(typeUseKey))].sort();

/** 저장 트랜잭션이 중지 타입을 보고 거절함(F-1176) — 아무것도 넣기 전에 던지므로 커밋되지 않은 것이 분명하다 */
export class TypeRetiredError extends Error {
  constructor(readonly types: readonly string[]) {
    super(`사용 중지한 타입(${types.join(', ')})을 쓰는 갱신이라 저장을 거절함`);
    this.name = 'TypeRetiredError';
  }
}

/** api types.sql lockTypeRules와 같은 자문 잠금 키 — api는 배타(pg_advisory_xact_lock), 저장은 공유(pg_advisory_xact_lock_shared) */
export const TYPE_RULES_LOCK_KEY = 'types.rules';
