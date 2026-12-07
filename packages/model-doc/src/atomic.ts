// 원자적 트랜잭션 — Yjs의 doc.transact는 중간에 오류가 나도 그 앞 변경을 되돌리지 않는다.
// 그래서 같은 clientID의 사본에서 먼저 실행하고, 끝까지 성공했을 때만 그 차이를 원래 문서에 갱신 하나로 적용한다.
import * as Y from 'yjs';

/**
 * fn(사본)을 실행하고 성공하면 원래 문서에 update 이벤트 한 번으로 반영한다. fn이 던지면 원래 문서는 그대로다.
 * fn은 반드시 넘겨받은 문서(사본)를 고쳐야 한다. origin은 원래 문서의 트랜잭션 origin(UndoManager · collab 구분용).
 */
export function transactAtomic<T>(doc: Y.Doc, fn: (work: Y.Doc) => T, origin?: unknown): T {
  const work = new Y.Doc({ gc: doc.gc });
  work.clientID = doc.clientID;
  Y.applyUpdate(work, Y.encodeStateAsUpdate(doc));
  const sv = Y.encodeStateVector(doc);
  let changed = false;
  work.on('update', () => { changed = true; });
  let out!: T;
  work.transact(() => { out = fn(work); });
  if (changed) Y.applyUpdate(doc, Y.encodeStateAsUpdate(work, sv), origin);
  work.destroy();
  return out;
}
