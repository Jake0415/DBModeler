/**
 * 모델 편집 — 모든 쓰기는 transactAtomic(doc, fn, LOCAL) 한 번 안에서(조정자 결정 ④). fn은 사본(work)을 고치고, 성공했을 때만 원래 문서에 갱신 하나로 반영된다.
 * - 고칠 값 함수(이름 · 칸 · 속성/메모 지움 · 위치)는 model-doc에 없어 여기서 Y.Map 칸(schema.ts 이름 그대로)을 직접 쓴다 — 계약 후보(보고).
 * - 지움은 맵에서 빼지 않고 del 표시(DelMark — §13.1)만. map.delete 금지.
 * - 위치: 엔터티에는 x · y가 없고 보기(views.pos)에만 있다 — ‘전체’ 보기는 예약 id `all`(조정자 결정 ⑥). 없으면 처음 위치를 쓸 때 같은 트랜잭션에서 만든다.
 * - 되돌리기: Y.UndoManager(trackedOrigins = LOCAL만 — 사용자별 되돌리기, BH-model-118 ~ 120), 50건까지.
 */
import * as Y from 'yjs';
import {
  addAttr,
  addEntity,
  addMemo,
  addView,
  attrsOf,
  deleteEntity,
  entitiesMap,
  lastOrd,
  memosMap,
  newId,
  nextEntitySeq,
  relationsMap,
  setAttr as docSetAttr,
  setAttrs as docSetAttrs,
  setEntityKeys,
  setEntityStd,
  transactAtomic,
  viewsMap,
  type AttrInput,
  type AttrPatch as DocAttrPatch,
  type DelMark,
  type DeleteResult,
  type IndexSnap,
  type YMap,
} from '@neodb/model-doc';
import { LOCAL, REF_REFRESH } from './collabPort';

/** 속성의 지금 값 지문 — 비동기 적용 전 · 후를 비교해 그 사이 다른 편집(원격 포함)이 있었는지 본다(TP2406R1-02). 없거나 지웠으면 null */
export function attrStamp(doc: Y.Doc, eid: string, aid: string): string | null {
  const e = entitiesMap(doc).get(eid) as YMap | undefined;
  const a = (e?.get('attrs') as YMap | undefined)?.get(aid) as YMap | undefined;
  if (!a || a.get('del')) return null;
  return JSON.stringify(a.toJSON());
}

/** ‘전체’ 보기의 예약 id · 이름(목업 2712줄 `{ id: 'all', n: '전체' }`) — 물리 배치(406c)는 `phys` */
export const ALL_VIEW = 'all';
export const RESERVED_VIEWS: Record<string, string> = { all: '전체', phys: '물리' };
export const UNDO_MAX = 50;

const run = <T>(doc: Y.Doc, fn: (w: Y.Doc) => T): T => transactAtomic(doc, fn, LOCAL);

function entityOf(w: Y.Doc, id: string): YMap {
  const e = entitiesMap(w).get(id);
  if (!(e instanceof Y.Map) || e.get('del')) throw new Error(`엔터티 ${id}가 없습니다`);
  return e;
}
function attrOf(w: Y.Doc, eid: string, aid: string): YMap {
  const a = attrsOf(w, eid)?.get(aid);
  if (!(a instanceof Y.Map) || a.get('del')) throw new Error(`속성 ${aid}가 없습니다`);
  return a;
}
const mark = (by: string, grp = newId()): DelMark => ({ at: new Date().toISOString(), by, grp });

/** 칸이 실제로 바뀔 때만 쓴다 — 바뀐 칸이 있었나 */
function patch(m: YMap, fields: Record<string, unknown>): boolean {
  let changed = false;
  for (const [k, v] of Object.entries(fields)) {
    if (v === undefined || m.get(k) === v) continue;
    m.set(k, v);
    changed = true;
  }
  return changed;
}

/** 보기의 위치 맵 — 예약 보기가 없으면 만든다(같은 사본 안 — 바깥 transactAtomic에 합쳐진다) */
function posMap(w: Y.Doc, viewId: string): Y.Map<{ x: number; y: number }> {
  let v = viewsMap(w).get(viewId);
  if (!(v instanceof Y.Map)) {
    const name = RESERVED_VIEWS[viewId];
    if (!name) throw new Error(`보기 ${viewId}가 없습니다`);
    addView(w, { id: viewId, name });
    v = viewsMap(w).get(viewId)!;
  }
  return v.get('pos') as Y.Map<{ x: number; y: number }>;
}

/* ---------- 엔터티 ---------- */
export function createEntity(doc: Y.Doc, input: { name: string; phys?: string; x: number; y: number; view?: string }): string {
  return run(doc, (w) => {
    // 생성 순번(seq) — 화면 · 트리가 그린 순서로 낸다(F-821)
    const id = addEntity(w, { name: input.name, phys: input.phys ?? '', seq: nextEntitySeq(w) });
    posMap(w, input.view ?? ALL_VIEW).set(id, { x: input.x, y: input.y });
    return id;
  });
}

/** 이름 바꾸기 — 같은 이름 · 빈 값이면 쓰지 않고 false(BH-model-158 · 173) */
export function renameEntity(doc: Y.Doc, id: string, name: string, phys?: string): boolean {
  const n = name.trim();
  if (!n) return false;
  return run(doc, (w) => patch(entityOf(w, id), { name: n, phys }));
}

export function setEntityDesc(doc: Y.Doc, id: string, desc: string): boolean {
  return run(doc, (w) => patch(entityOf(w, id), { desc }));
}

/** 엔터티 용어 신청 표시(602m EntitySnap.reqDoc — G6F08 BH-model-152 · 181 · 250) */
export function setEntityReqDoc(doc: Y.Doc, id: string, reqDoc: string): void {
  run(doc, (w) => setEntityStd(w, id, { reqDoc }));
}

/** 직접 추가 인덱스 목록 통째로 쓰기(602m EntitySnap.ix — G6F08 BH-model-293) */
export function setEntityIx(doc: Y.Doc, id: string, ix: readonly IndexSnap[]): void {
  run(doc, (w) => setEntityKeys(w, id, { ix }));
}
/** UK 묶음(T-P5-406 · BH-model-554 — 속성 id 목록마다 UNIQUE 하나, 고른 순서) */
export function setEntityUks(doc: Y.Doc, id: string, uks: ReadonlyArray<readonly string[]>): void {
  run(doc, (w) => setEntityKeys(w, id, { uks }));
}

/** 엔터티 지움 = model-doc deleteEntity(제자리 del + 닿은 관계 같은 grp · childFk keep/delete — BH-model-512 · 513) */
export function removeEntity(doc: Y.Doc, id: string, by: string, childFk: 'keep' | 'delete'): DeleteResult {
  return run(doc, (w) => deleteEntity(w, id, { by, childFk }));
}

/* ---------- 속성 ---------- */
/** G6F08: 표준 상태 s · 비대상 사유 naReason · 기본값 defaultValue를 더했다(빈 글자 = 스냅샷에 나오지 않음 — 지운 것과 같다) */
export type AttrPatch = Partial<Pick<Required<AttrInput>, 'name' | 'phys' | 'type' | 'len' | 'scale' | 'pk' | 'nn' | 'dom' | 'desc'>> & {
  s?: NonNullable<AttrInput['s']>;
  term?: string;
  cand?: true;
  naReason?: string;
  defaultValue?: string;
  /** T-P3-803 개인정보 직접 지정 · 코드 그룹 연결 — null이면 칸을 지운다 */
  sec?: DocAttrPatch['sec'];
  codeId?: DocAttrPatch['codeId'];
  /** T-P6-302d 연결 당시 참조 서명(D-188 4항 — term과 함께) — null이면 칸을 지운다 */
  sig?: DocAttrPatch['sig'];
};

/** 속성 추가 — 끝 순번(lastOrd + 1) */
export function addAttribute(doc: Y.Doc, eid: string, input: AttrInput): string {
  return run(doc, (w) => {
    const attrs = attrsOf(w, eid);
    if (!attrs || entitiesMap(w).get(eid)?.get('del')) throw new Error(`엔터티 ${eid}가 없습니다`);
    return addAttr(w, eid, { ...input, ord: lastOrd(attrs) + 1 });
  });
}

/** 속성 칸 쓰기 — 바뀐 칸이 없으면 갱신 없이 false. model-doc 것을 쓴다(sec · codeId는 null이면 칸을 지우고 형식이 틀리면 던진다) */
export function setAttr(doc: Y.Doc, eid: string, aid: string, p: AttrPatch): boolean {
  return docSetAttr(doc, eid, aid, p as DocAttrPatch, LOCAL);
}

/** 여러 속성 칸 쓰기 — 한 transactAtomic(한 갱신 · 한 되돌리기 단위 — T-P2-406g 표 보기 바꾸기 · 일괄 편집). 없거나 지운 속성은 건너뛴다. 돌려준 값 = 바뀐 속성 수 */
export function setAttrs(doc: Y.Doc, list: ReadonlyArray<{ eid: string; aid: string; patch: AttrPatch }>): number {
  return docSetAttrs(doc, list as ReadonlyArray<{ eid: string; aid: string; patch: DocAttrPatch }>, LOCAL);
}

/** 같은 묶음(식별자끼리 · 일반끼리) 안에서 한 칸 위/아래 — 순번을 맞바꾼다. 끝이면 'edge'(BH-model-266) */
export function moveAttr(doc: Y.Doc, eid: string, aid: string, dir: -1 | 1): 'moved' | 'edge' {
  return run(doc, (w) => {
    const attrs = attrsOf(w, eid)!;
    const me = attrOf(w, eid, aid);
    const pk = me.get('pk') === true;
    const list: YMap[] = [];
    attrs.forEach((a) => {
      if (!a.get('del') && (a.get('pk') === true) === pk) list.push(a);
    });
    const ord = (a: YMap) => Number(a.get('ord') ?? 0);
    list.sort((x, y) => ord(x) - ord(y) || (String(x.get('id')) < String(y.get('id')) ? -1 : 1));
    const i = list.indexOf(me);
    const other = list[i + dir];
    if (!other) return 'edge';
    const a = ord(me), b = ord(other);
    if (a === b) {
      me.set('ord', b + dir * 0.5);
    } else {
      me.set('ord', b);
      other.set('ord', a);
    }
    return 'moved';
  });
}

/** 속성 지움 = del 표시. 돌려준 값은 지움 묶음(grp) */
export function deleteAttr(doc: Y.Doc, eid: string, aid: string, by: string): string {
  return run(doc, (w) => {
    const m = mark(by);
    attrOf(w, eid, aid).set('del', m);
    return m.grp;
  });
}

/* ---------- 메모 ---------- */
/** by = 작성자 이름(머리 ‘메모 · <이름>’ — 목업 model.html 636 · 1905 by: ME.name, BH-model-211) */
export function createMemo(doc: Y.Doc, input: { text: string; x: number; y: number; view: string | null; by?: string | null }): string {
  return run(doc, (w) => addMemo(w, input));
}
function memoOf(w: Y.Doc, id: string): YMap {
  const m = memosMap(w).get(id);
  if (!(m instanceof Y.Map) || m.get('del')) throw new Error(`메모 ${id}가 없습니다`);
  return m;
}
/** 본문 — 바뀌었을 때만(BH-model-212) */
export function setMemoText(doc: Y.Doc, id: string, text: string): boolean {
  return run(doc, (w) => patch(memoOf(w, id), { text }));
}
export function moveMemo(doc: Y.Doc, id: string, x: number, y: number): boolean {
  return run(doc, (w) => patch(memoOf(w, id), { x, y }));
}
export function deleteMemo(doc: Y.Doc, id: string, by: string): void {
  run(doc, (w) => memoOf(w, id).set('del', mark(by)));
}

/* ---------- 위치 ---------- */
/** 여러 엔터티 위치를 갱신 하나로(끌기 끝 · 자동 배치 · Shift+방향키) */
export function setPositions(doc: Y.Doc, viewId: string, pos: ReadonlyMap<string, { x: number; y: number }>): void {
  if (!pos.size) return;
  run(doc, (w) => {
    const m = posMap(w, viewId);
    for (const [id, p] of pos) {
      const cur = m.get(id);
      if (!cur || cur.x !== p.x || cur.y !== p.y) m.set(id, { x: p.x, y: p.y });
    }
  });
}

/* ---------- 되돌리기 ---------- */
/** 이 탭(LOCAL) 편집만 따라가는 되돌리기 — 한 편집 = 한 건(captureTimeout 0), 50건까지 */
export function createUndo(doc: Y.Doc): Y.UndoManager {
  const um = new Y.UndoManager([entitiesMap(doc), relationsMap(doc), viewsMap(doc), memosMap(doc)], { trackedOrigins: new Set([LOCAL]), captureTimeout: 0 });
  um.on('stack-item-added', () => {
    while (um.undoStack.length > UNDO_MAX) um.undoStack.shift();
  });
  return um;
}

/* ---------- 되돌리기 안전 확인(TP2406-03) ---------- */
export type UndoCheck = 'ok' | 'none' | 'remote' | 'refresh';
export interface RemoteGuard {
  /** 맨 위 되돌리기(다시 실행) 항목을 지금 되돌려도 되나 — 그 항목이 닿은 엔터티 · 관계 · 메모 · 보기를 그 뒤 다른 사람이 고쳤으면 remote · 내가 참조를 갱신했으면 refresh(F-1144) */
  check(kind: 'undo' | 'redo'): UndoCheck;
  destroy(): void;
}

/** 변경이 닿은 최상위 항목 키(e:엔터티 · r:관계 · m:메모 · v:보기 id) */
function touchedKeys(doc: Y.Doc, changed: Map<Y.AbstractType<unknown>, unknown>): Set<string> {
  const tops = new Map<unknown, string>([
    [entitiesMap(doc), 'e'],
    [relationsMap(doc), 'r'],
    [memosMap(doc), 'm'],
    [viewsMap(doc), 'v'],
  ]);
  const out = new Set<string>();
  for (const [type, ev] of changed) {
    let t: Y.AbstractType<unknown> = type;
    let child: Y.AbstractType<unknown> | null = null;
    while (t._item && t._item.parent) {
      child = t;
      t = t._item.parent as Y.AbstractType<unknown>;
    }
    const pre = tops.get(t);
    if (!pre) continue;
    if (child?._item?.parentSub) out.add(`${pre}:${child._item.parentSub}`);
    else {
      // 최상위 맵 자체의 키 변경(항목 추가 · 제거)
      const keys = (ev as Array<{ keysChanged?: Set<string> }> | Set<string | null> | undefined) ?? [];
      for (const e of keys as Iterable<unknown>) {
        if (typeof e === 'string') out.add(`${pre}:${e}`);
        // 조상 목록에는 깊은 변경의 사건도 들어 있다 — 최상위 맵이 대상인 사건의 키만
        else if (e && typeof e === 'object' && 'keysChanged' in e && (e as unknown as { target: unknown }).target === t) (e as { keysChanged: Set<string> }).keysChanged.forEach((k) => out.add(`${pre}:${k}`));
      }
    }
  }
  return out;
}

/** 맵 칸의 마지막 값 — 지워진 맵(되돌리기가 되살릴 관계)도 읽는다 */
const lastValue = (t: Y.Map<unknown>, key: string): unknown => t._map.get(key)?.content.getContent().at(-1);
const RESTORE_PEEK = { tab: 'undo-peek' };

/**
 * 이 되돌리기(다시 실행) 항목이 지운 속성을 가리키는 FK 짝을 되살리나(F-1144) — 서버가 끊어진 FK로 거절하면 탭이 읽기 전용이 된다.
 * 항목이 되살릴 것(deletions)에서 FK 짝 칸을, 되살아날 관계(del 표시를 지우는 항목)에서 지금 FK 짝을 모아, 양 끝 속성이 지운 채로 남는지 본다.
 * 같은 항목이 속성의 del 표시도 지우면 함께 되살아나므로 괜찮다. 문서는 바꾸지 않는다.
 */
function revivesBrokenFk(doc: Y.Doc, top: Y.UndoManager['undoStack'][number]): boolean {
  /** 이 항목이 지울 칸(되돌리면 사라질 삽입) — 되살아난 적이 있으면 마지막 것 */
  const undone = new Set<Y.Item>();
  const pairs: Array<{ rel: Y.Map<unknown>; child: string; parent: string }> = [];
  doc.transact((tx) => {
    Y.iterateDeletedStructs(tx, top.insertions, (s) => {
      if (!(s instanceof Y.Item)) return;
      let it: Y.Item = s;
      while (it.redone) it = Y.getItem(doc.store, it.redone) as Y.Item;
      undone.add(it);
    });
    Y.iterateDeletedStructs(tx, top.deletions, (s) => {
      // 같은 편집 안에서 만들고 지운 칸은 Yjs가 되살리지 않는다
      if (!(s instanceof Y.Item) || !s.parentSub || !(s.parent instanceof Y.Map) || Y.isDeleted(top.insertions, s.id)) return;
      const fkItem = s.parent._item;
      if (fkItem?.parentSub !== 'fk' || !(fkItem.parent instanceof Y.Map)) return;
      pairs.push({ rel: fkItem.parent, child: s.parentSub, parent: String(s.content.getContent().at(-1)) });
    });
  }, RESTORE_PEEK);
  relationsMap(doc).forEach((r) => {
    const del = r._map.get('del');
    const fk = r.get('fk');
    if (del && !del.deleted && undone.has(del) && fk instanceof Y.Map) fk.forEach((parent, child) => pairs.push({ rel: r, child, parent: String(parent) }));
  });
  const staysDeleted = (eid: unknown, aid: string): boolean => {
    const a = typeof eid === 'string' ? attrsOf(doc, eid)?.get(aid) : undefined;
    const del = a instanceof Y.Map && a.get('del') ? a._map.get('del') : undefined;
    return !!del && !undone.has(del);
  };
  return pairs.some((p) => staysDeleted(lastValue(p.rel, 'from'), p.parent) || staysDeleted(lastValue(p.rel, 'to'), p.child));
}

/**
 * 되돌리기 항목마다 닿은 키 · 시점을 적고, 내 편집 · 되돌리기가 아닌(다른 사람) 변경이 닿은 키의 시점을 따로 적는다.
 * 되돌리기는 Yjs가 그 항목의 삽입을 통째로 지우므로, 그 뒤 다른 사람이 같은 항목에 더한 것까지 지워질 수 있다 — 그럴 때는 되돌리지 않는다.
 */
export function remoteGuard(doc: Y.Doc, um: Y.UndoManager): RemoteGuard {
  let seq = 0;
  const remoteAt = new Map<string, number>();
  const refreshAt = new Map<string, number>();
  const onAdded = (e: { stackItem: { meta: Map<string, unknown> }; changedParentTypes: Map<Y.AbstractType<unknown>, Y.YEvent<never>[]> }) => {
    const prev = e.stackItem.meta.get('keys') as Set<string> | undefined;
    const keys = touchedKeys(doc, e.changedParentTypes as unknown as Map<Y.AbstractType<unknown>, unknown>);
    prev?.forEach((k) => keys.add(k));
    e.stackItem.meta.set('keys', keys);
    e.stackItem.meta.set('seq', seq);
  };
  const onTx = (tx: Y.Transaction) => {
    seq += 1;
    if (tx.origin === LOCAL || tx.origin === um) return;
    if (tx.origin === REF_REFRESH) {
      for (const k of touchedKeys(doc, tx.changed as unknown as Map<Y.AbstractType<unknown>, unknown>)) {
        refreshAt.set(k, seq);
      }
      return;
    }
    for (const k of touchedKeys(doc, tx.changed as unknown as Map<Y.AbstractType<unknown>, unknown>)) {
      remoteAt.set(k, seq);
      // 다른 사람이 건 관계는 양 끝 엔터티에도 닿은 것 — 그 엔터티를 만든 내 되돌리기가 관계를 매달린 채로 남기지 않게(F-474 — 서버 dangling-relation 거부)
      if (k.startsWith('r:')) {
        const r = relationsMap(doc).get(k.slice(2));
        if (r instanceof Y.Map) for (const end of [r.get('from'), r.get('to')]) if (typeof end === 'string') remoteAt.set('e:' + end, seq);
      }
    }
  };
  um.on('stack-item-added', onAdded as never);
  doc.on('afterTransaction', onTx);
  return {
    check(kind) {
      const st = kind === 'undo' ? um.undoStack : um.redoStack;
      const top = st[st.length - 1];
      if (!top) return 'none';
      const keys = (top.meta.get('keys') as Set<string> | undefined) ?? new Set<string>();
      const at = (top.meta.get('seq') as number | undefined) ?? 0;
      for (const k of keys) if ((remoteAt.get(k) ?? -1) > at) return 'remote';
      for (const k of keys) if ((refreshAt.get(k) ?? -1) > at) return 'refresh';
      if (revivesBrokenFk(doc, top)) return 'refresh';
      return 'ok';
    },
    destroy() {
      um.off('stack-item-added', onAdded as never);
      doc.off('afterTransaction', onTx);
    },
  };
}
