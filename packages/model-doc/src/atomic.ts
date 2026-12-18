// 원자적 트랜잭션 — Yjs의 doc.transact는 중간에 오류가 나도 그 앞 변경을 되돌리지 않는다.
// 그래서 사본에서 먼저 실행하고, 끝까지 성공했을 때만 그 차이를 원래 문서에 갱신 하나로 적용한다.
//
// 사본은 **자기 clientID**(새로 뽑은 값)로 쓴다(T-P4-305 · F-1248). 예전에는 원래 문서의 clientID를 빌렸는데, 사본의 차이를
// 원래 문서에 원격 갱신(applyUpdate — transaction.local 거짓)으로 넣으면 원래 문서 자신의 id로 된 항목이 밖에서 들어온 셈이라
// yjs가 ‘다른 클라이언트가 같은 id를 쓴다’ 경고를 찍고 원래 문서의 clientID를 새로 뽑았다(쓰기마다). 결과(쓰기마다 새 id 하나)는 같고
// 경고 · 원래 문서 id 바뀜만 없어진다. 원래 문서에 넣는 갱신은 그대로 원격 갱신이다(웹 recover/keep.ts는 출처 origin으로 본다).
//
// 갱신분만(T-P6-302 · F-1247): 예전에는 쓰기마다 원래 문서 전체를 인코딩해 새 사본에 적재하고(encodeStateAsUpdate(doc)),
// 사본 전체의 차이(삭제 집합 전체 포함)를 다시 인코딩했다 — 문서 크기에 비례(300엔터티 p95 약 140ms, D-117).
// 이제 사본을 문서마다 하나 두고, 원래 문서의 update 이벤트(그 트랜잭션의 갱신분)를 받아 사본을 따라가게 한다. 쓰기는
// 사본의 트랜잭션 하나가 낸 update(그 쓰기의 갱신분)만 원래 문서에 적용한다. 결과 문서는 예전과 같다(같은 항목 · 같은 삭제).
// - fn이 던지면 사본은 이미 일부 바뀌었으므로 버린다(다음 쓰기에서 전체 적재로 다시 만든다) — 원래 문서는 그대로(원자성 유지).
// - 원래 문서의 트랜잭션이 아직 끝나지 않았거나(바깥 doc.transact 안) 정리 중(관찰자 · update 이벤트 처리 안)이면
//   사본이 받지 못한 갱신이 있을 수 있다 → 그때만 예전 방식(전체 적재 사본)으로 한다.
// - 문서를 닫으면(destroy) 사본도 닫는다. 사본은 WeakMap이라 문서가 사라지면 같이 사라진다.
// - 대가: 문서마다 사본 하나만큼 메모리, 원래 문서의 갱신마다 사본에 한 번 더 적용(갱신분 크기에 비례).
import * as Y from 'yjs';

interface Shadow { work: Y.Doc; off: () => void }
const shadows = new WeakMap<Y.Doc, Shadow>();

function dropShadow(doc: Y.Doc): void {
  const s = shadows.get(doc);
  if (!s) return;
  shadows.delete(doc);
  s.off();
  s.work.destroy();
}

function shadowOf(doc: Y.Doc): Y.Doc {
  const s = shadows.get(doc);
  if (s) return s.work;
  const work = new Y.Doc({ gc: doc.gc });
  Y.applyUpdate(work, Y.encodeStateAsUpdate(doc));
  const onUpdate = (u: Uint8Array): void => { Y.applyUpdate(work, u); };
  const onDestroy = (): void => { dropShadow(doc); };
  doc.on('update', onUpdate);
  doc.on('destroy', onDestroy);
  shadows.set(doc, { work, off: () => { doc.off('update', onUpdate); doc.off('destroy', onDestroy); } });
  return work;
}

/** 원래 문서에 끝나지 않은(사본에 아직 가지 않은) 트랜잭션이 있는가 — 트랜잭션 안 또는 정리(관찰자 · update 이벤트) 중 */
function busy(doc: Y.Doc): boolean {
  const d = doc as unknown as { _transaction: unknown; _transactionCleanups: unknown[] };
  return d._transaction !== null || d._transactionCleanups.length > 0;
}

/** 사본 clientID를 새로 뽑는다 — 원래 문서(= 사본)가 아는 id · 원래 문서의 id와 겹치지 않게 */
function freshClientId(doc: Y.Doc, work: Y.Doc): void {
  const known = Y.decodeStateVector(Y.encodeStateVector(doc));
  const old = work.clientID;
  do work.clientID = Math.floor(Math.random() * 0x100000000) >>> 0;
  while (known.has(work.clientID) || work.clientID === doc.clientID || work.clientID === old);
}

/** 예전 방식 — 전체를 적재한 새 사본에서 실행하고 차이를 적용(원래 문서가 바쁠 때만) */
function transactFull<T>(doc: Y.Doc, fn: (work: Y.Doc) => T, origin?: unknown): T {
  const work = new Y.Doc({ gc: doc.gc });
  const known = Y.decodeStateVector(Y.encodeStateVector(doc));
  while (known.has(work.clientID) || work.clientID === doc.clientID) work.clientID = Math.floor(Math.random() * 0x100000000) >>> 0;
  Y.applyUpdate(work, Y.encodeStateAsUpdate(doc));
  const sv = Y.encodeStateVector(doc);
  let changed = false;
  work.on('update', () => { changed = true; });
  try {
    let out!: T;
    work.transact(() => { out = fn(work); });
    if (changed) Y.applyUpdate(doc, Y.encodeStateAsUpdate(work, sv), origin);
    return out;
  } finally {
    work.destroy();
  }
}

/**
 * fn(사본)을 실행하고 성공하면 원래 문서에 update 이벤트 한 번으로 반영한다. fn이 던지면 원래 문서는 그대로다.
 * fn은 반드시 넘겨받은 문서(사본)를 고쳐야 한다. origin은 원래 문서의 트랜잭션 origin(UndoManager · collab 구분용).
 */
export function transactAtomic<T>(doc: Y.Doc, fn: (work: Y.Doc) => T, origin?: unknown): T {
  if (busy(doc)) return transactFull(doc, fn, origin);
  const work = shadowOf(doc);
  freshClientId(doc, work);
  const ups: Uint8Array[] = [];
  const onUp = (u: Uint8Array): void => { ups.push(u); };
  work.on('update', onUp);
  let out!: T;
  try {
    work.transact(() => { out = fn(work); });
  } catch (e) {
    work.off('update', onUp);
    dropShadow(doc); // 사본은 일부 바뀌었을 수 있다 — 버리고 다음 쓰기에서 다시 만든다
    throw e;
  }
  work.off('update', onUp);
  if (ups.length) Y.applyUpdate(doc, ups.length === 1 ? ups[0]! : Y.mergeUpdates(ups), origin);
  return out;
}
