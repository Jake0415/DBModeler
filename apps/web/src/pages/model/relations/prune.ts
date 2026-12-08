/**
 * 참조 무결성 보정(TP2406c-01 · 설계 §13.1) — 사본 w 안에서 속성에 del을 붙인 뒤 같은 트랜잭션에서 부른다.
 * 살아 있는 관계의 fk 짝 중 지운(또는 없는) 자식 · 부모 속성을 가리키는 짝을 빼고 남은 짝으로 새 맵을 넣는다(map.delete 금지).
 * 짝이 남지 않으면 collab 보정 경로가 살아 있어야 할 관계 전체에 del을 붙이므로, 이 정리는 속성 지움마다 반드시 따라간다.
 */
import * as Y from 'yjs';
import { attrsOf, relationsMap, type YMap } from '@neodb/model-doc';

const liveAttr = (w: Y.Doc, eid: unknown, aid: string) => {
  if (typeof eid !== 'string') return false;
  const a = attrsOf(w, eid)?.get(aid);
  return a instanceof Y.Map && !a.get('del');
};
/** 뺀 짝 수 */
export function prunePairs(w: Y.Doc): number {
  let n = 0;
  relationsMap(w).forEach((r) => {
    if (!(r instanceof Y.Map) || r.get('del')) return;
    const fk = (r as YMap).get('fk');
    if (!(fk instanceof Y.Map)) return;
    const from = r.get('from'), to = r.get('to');
    const keep: Array<[string, string]> = [];
    let bad = 0;
    (fk as Y.Map<string>).forEach((p, c) => (liveAttr(w, to, c) && liveAttr(w, from, p) ? keep.push([c, p]) : bad++));
    if (!bad) return;
    const m = new Y.Map<string>();
    keep.forEach(([c, p]) => m.set(c, p));
    r.set('fk', m);
    n += bad;
  });
  return n;
}
