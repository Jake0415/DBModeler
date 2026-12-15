// 서브타입 칸 쓰기 검증(T-P5-403 — 계약 @neodb/domain model-w2 · 33 §4 · TP5402-03). 쓰기 검증(model-doc newIssuesSince) 다음에 부른다(동기 — 쓰기 구간 안).
// ① 이 갱신이 sub 칸을 바꾼 슈퍼타입마다 rules subtypeSaveBlock(하위 목록 self · missing · ref · taken · disc + 저장된 전략의 전제 noKids · noDisc · noPk)을 보고,
// ② (수정 1 TP5403-06) sub 칸은 그대로인 슈퍼타입도 — 전제가 보는 다른 칸(하위 엔터티 지움 · 슈퍼타입 PK · 구분 속성 · 다른 슈퍼타입의 하위 목록 등)이
//    바뀌어 이 갱신 **전에는 없던** 정의 문제(rules subtypeIssues)가 생기면 막는다(전부터 있던 문제 때문에 문서가 잠기지 않게).
// 첫 문제를 MODEL_SUBTYPE_INVALID(detail { entityId, reason })로 돌려준다.
// 하위 목록에서 지운 엔터티는 빠진 것으로 본다(지운 뒤 다른 사람이 전략만 바꿔도 막히지 않게) · 문서에 아예 없는 id는 missing.
import * as Y from 'yjs';
import { subtypeDefFrom, type SubtypeDef } from '@neodb/domain';
import { entitiesMap, isLive, liveItems, subtypeChangedIds, type StructureBaseline } from '@neodb/model-doc';
import { subtypeIssues, subtypeSaveBlock } from '@neodb/rules';

export interface SubtypeBlock { entityId: string; reason: string; msg: string }

/** 문서의 살아 있는 슈퍼타입마다 정의(지운 하위는 뺀 것) */
function supersOf(doc: Y.Doc): Array<{ id: string; def: SubtypeDef }> {
  const ents = entitiesMap(doc);
  const out: Array<{ id: string; def: SubtypeDef }> = [];
  ents.forEach((e, id) => {
    if (!isLive(e)) return;
    const raw = subtypeDefFrom(e.get('sub'));
    if (!raw) return;
    out.push({ id, def: { ...raw, kids: raw.kids.filter((k) => { const x = ents.get(k); return !(x instanceof Y.Map) || isLive(x); }) } });
  });
  return out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** 슈퍼타입마다 정의 문제 키(code:id) — 갱신 전 상태의 기준 */
function issueKeys(doc: Y.Doc): Map<string, Set<string>> {
  const sups = supersOf(doc);
  const out = new Map<string, Set<string>>();
  if (sups.length === 0) return out;
  const items = liveItems(doc).entities;
  for (const s of sups) {
    const sup = items.find((e) => e.id === s.id);
    if (sup) out.set(s.id, new Set(subtypeIssues(sup, s.def, items).map((i) => `${i.code}:${i.id}`)));
  }
  return out;
}

/** 기준선(갱신 전 작업용 사본)마다 한 번 — 갱신 전 정의 문제. 슈퍼타입이 없는 문서는 계산하지 않는다 */
const PRE = new WeakMap<StructureBaseline, Map<string, Set<string>>>();
export function subtypeBaseline(base: StructureBaseline, before: Y.Doc): void {
  if (!PRE.has(base)) PRE.set(base, base.subs && base.subs.size > 0 ? issueKeys(before) : new Map());
}

export function subtypeBlock(base: StructureBaseline, doc: Y.Doc): SubtypeBlock | null {
  const ids = subtypeChangedIds(base, doc);
  const sups = supersOf(doc);
  if (ids.length === 0 && sups.length === 0) return null;
  const items = liveItems(doc).entities;
  const byId = new Map(sups.map((s) => [s.id, s.def]));
  for (const id of ids) {
    const def = byId.get(id);
    const sup = items.find((e) => e.id === id);
    if (!def || !sup) continue; // 칸을 지운 갱신 · 형식 오류(앞의 쓰기 검증이 format으로 막는다)
    const block = subtypeSaveBlock(sup, def, items);
    if (block) return { entityId: block.detail.entityId, reason: block.detail.reason, msg: block.msg };
  }
  // ② sub 칸은 그대로인 슈퍼타입 — 이 갱신이 새로 만든 정의 문제만
  const pre = PRE.get(base);
  if (!pre) return null; // 갱신 전 기준을 뜨지 않은 호출 — 새로 생긴 문제인지 알 수 없다
  for (const s of sups) {
    if (ids.includes(s.id)) continue;
    const sup = items.find((e) => e.id === s.id);
    if (!sup) continue;
    const had = pre.get(s.id);
    const hit = subtypeIssues(sup, s.def, items).find((i) => !had?.has(`${i.code}:${i.id}`));
    if (hit) return { entityId: s.id, reason: hit.code, msg: hit.msg };
  }
  return null;
}
