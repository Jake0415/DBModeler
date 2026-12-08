// 통째 반영 사전 검사(스파이크 T-P1-14 결론 3 · collab.ts 95줄 incomplete 이식).
// 이 갱신을 지금 문서에 적용하면 빠짐없이 반영되는가 — 안 되면 이유(되면 null). Yjs가 적용할 때 보는 조건을 구조체 · 삭제 범위마다 확인한다:
//  · 작성자마다 clock이 문서가 가진 데서 끊김 없이 이어져야 한다
//  · 구조체가 기대는 것(왼쪽 · 오른쪽 기준 위치, 부모)이 문서나 이 갱신 안에 있어야 한다 — 작성자가 달라도
//  · 삭제 대상이 문서나 이 갱신 안에 있어야 한다
// 어긋나면 Yjs는 그 부분을 보류 칸에 쌓고 나머지만 반영한다 — 그런 갱신은 통째로 받지 않는다. 구조체끼리 서로 기대는 경우(순환)는
// 이 검사 다음의 작업용 사본 적용(DocCtl.trial)이 잡는다.
import * as Y from 'yjs';

export function incomplete(doc: Y.Doc, update: Uint8Array): string | null {
  const { structs, ds } = Y.decodeUpdate(update);
  const end = new Map<number, number>();
  const stateOf = (client: number) => end.get(client) ?? Y.getState(doc.store, client);
  for (const s of structs) {
    if (!(s instanceof Y.Item) && !(s instanceof Y.GC)) continue;
    const { client, clock } = s.id;
    const have = stateOf(client);
    if (clock > have) return `작성자 ${client}의 편집 ${have} ~ ${clock - 1}이 없다`;
    end.set(client, Math.max(have, clock + s.length));
  }
  for (const s of structs) {
    if (!(s instanceof Y.Item)) continue;
    const known = (id: Y.ID | null) => id === null || (id.client === s.id.client ? id.clock < s.id.clock : id.clock < stateOf(id.client));
    const parent: unknown = s.parent;
    if (!known(s.origin) || !known(s.rightOrigin) || (parent instanceof Y.ID && !known(parent))) {
      return `작성자 ${s.id.client}의 편집 ${s.id.clock}이 기대는 편집이 없다`;
    }
  }
  for (const [client, ranges] of ds.clients) {
    for (const r of ranges) if (r.clock + r.len > stateOf(client)) return `삭제 대상(작성자 ${client}의 편집 ${r.clock} ~ ${r.clock + r.len - 1})이 없다`;
  }
  return null;
}

/** 문서의 보류 칸에 쌓인 것이 있는가 */
export const hasPending = (doc: Y.Doc): boolean => doc.store.pendingStructs !== null || doc.store.pendingDs !== null;
