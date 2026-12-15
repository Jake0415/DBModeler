// 서브타입 칸 쓰기 검증(T-P5-403 — 계약 @neodb/domain model-w2 · 33 §4 · TP5402-03). 쓰기 검증(model-doc newIssuesSince) 다음에 부른다(동기 — 쓰기 구간 안).
// 이 갱신이 sub 칸을 바꾼 슈퍼타입마다 rules subtypeSaveBlock(하위 목록 self · missing · ref · taken · disc + 저장된 전략의 전제 noKids · noDisc · noPk)을 보고,
// 첫 문제를 MODEL_SUBTYPE_INVALID(detail { entityId, reason })로 돌려준다. 하위 엔터티를 지우거나 다른 칸을 고친 갱신은 대상이 아니다(스냅샷이 kids를 거른다).
// 하위 목록에서 지운 엔터티는 빠진 것으로 본다(지운 뒤 다른 사람이 전략만 바꿔도 막히지 않게) · 문서에 아예 없는 id는 missing.
import * as Y from 'yjs';
import { subtypeDefFrom } from '@neodb/domain';
import { entitiesMap, isLive, liveItems, subtypeChangedIds, type StructureBaseline } from '@neodb/model-doc';
import { subtypeSaveBlock } from '@neodb/rules';

export interface SubtypeBlock { entityId: string; reason: string; msg: string }

export function subtypeBlock(base: StructureBaseline, doc: Y.Doc): SubtypeBlock | null {
  const ids = subtypeChangedIds(base, doc);
  if (ids.length === 0) return null;
  const ents = entitiesMap(doc);
  const items = liveItems(doc).entities;
  for (const id of ids) {
    const raw = subtypeDefFrom(ents.get(id)?.get('sub'));
    const sup = items.find((e) => e.id === id);
    if (!raw || !sup) continue; // 칸을 지운 갱신 · 형식 오류(앞의 쓰기 검증이 format으로 막는다)
    const def = { ...raw, kids: raw.kids.filter((k) => { const e = ents.get(k); return !(e instanceof Y.Map) || isLive(e); }) };
    const block = subtypeSaveBlock(sup, def, items);
    if (block) return { entityId: block.detail.entityId, reason: block.detail.reason, msg: block.msg };
  }
  return null;
}
