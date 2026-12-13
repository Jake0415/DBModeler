// 원자적 트랜잭션 — Yjs의 doc.transact는 중간에 오류가 나도 그 앞 변경을 되돌리지 않는다.
// 그래서 사본에서 먼저 실행하고, 끝까지 성공했을 때만 그 차이를 원래 문서에 갱신 하나로 적용한다.
//
// 사본은 **자기 clientID**(새 Y.Doc이 뽑은 값)로 쓴다(T-P4-305 · F-1248). 예전에는 원래 문서의 clientID를 빌렸는데, 사본의 차이를
// 원래 문서에 원격 갱신(applyUpdate — transaction.local 거짓)으로 넣으면 원래 문서 자신의 id로 된 항목이 밖에서 들어온 셈이라
// yjs가 ‘다른 클라이언트가 같은 id를 쓴다’ 경고를 찍고 원래 문서의 clientID를 새로 뽑았다(쓰기마다). 결과(사본마다 새 id 하나)는 같고
// 경고 · 원래 문서 id 바뀜만 없어진다. 원래 문서에 넣는 갱신은 그대로 원격 갱신이다(웹 recover/keep.ts는 출처 origin으로 본다).
import * as Y from 'yjs';

/**
 * fn(사본)을 실행하고 성공하면 원래 문서에 update 이벤트 한 번으로 반영한다. fn이 던지면 원래 문서는 그대로다.
 * fn은 반드시 넘겨받은 문서(사본)를 고쳐야 한다. origin은 원래 문서의 트랜잭션 origin(UndoManager · collab 구분용).
 */
export function transactAtomic<T>(doc: Y.Doc, fn: (work: Y.Doc) => T, origin?: unknown): T {
  const work = new Y.Doc({ gc: doc.gc });
  // 드물게 새로 뽑은 id가 원래 문서가 아는 id와 겹치면 다시 뽑는다(겹치면 사본 적재 때 같은 경고가 난다)
  const known = Y.decodeStateVector(Y.encodeStateVector(doc));
  while (known.has(work.clientID) || work.clientID === doc.clientID) work.clientID = Math.floor(Math.random() * 0x100000000) >>> 0;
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
