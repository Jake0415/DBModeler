// 화면 편집 공용 쓰기(T-P3-012 · F-467) — apps/web pages/model/edits.ts의 쓰기를 model-doc으로 올린 것(같은 동작 — 화면이 갈아타는 것은 015 · 022).
// 모든 쓰기는 transactAtomic(doc, fn, origin) 한 번 — 사본에서 끝까지 성공했을 때만 원래 문서에 갱신 하나로 반영된다(fn이 던지면 문서는 그대로).
// 지움은 맵에서 빼지 않고 del 표시(§13.1)만. 위치는 보기(views.pos)에만 — ‘전체’ 보기는 예약 id `all`, 없으면 처음 위치를 쓸 때 같은 갱신에서 만든다.
import * as Y from 'yjs';
import { addAttr, addEntity, addMemo, addView, attrsOf, entitiesMap, lastOrd, memosMap, viewsMap, type YMap } from './doc.js';
import { transactAtomic } from './atomic.js';
import type { AttrSecurity } from '@neodb/domain';
import { codeIdValue, isAttrSec, isTermSig, secValue, sigValue, strValue } from './mark-values.js';
import { canonicalize, entityOrder, isLive } from './snapshot.js';
import { newId, type AttrInput, type DelMark, type TermSig } from './schema.js';

/** ‘전체’ 보기의 예약 id · 이름(목업 2712줄 `{ id: 'all', n: '전체' }`) — 물리 배치(406c)는 `phys` */
export const ALL_VIEW = 'all';
export const RESERVED_VIEWS: Readonly<Record<string, string>> = Object.freeze({ all: '전체', phys: '물리' });
/** 새 엔터티 · 새 속성 기본값(목업 1862줄 새엔터티 · makeAttr 기본값) */
export const NEW_ENTITY_NAME = '새엔터티';
export const ATTR_DEFAULTS = Object.freeze({ phys: '', type: null, len: null, scale: null, pk: false, nn: false, dom: null, desc: '' });

function entityOf(w: Y.Doc, id: string): YMap {
  const e = entitiesMap(w).get(id);
  if (!isLive(e)) throw new Error(`엔터티 ${id}가 없습니다`);
  return e;
}
function attrOf(w: Y.Doc, eid: string, aid: string): YMap {
  entityOf(w, eid);
  const a = attrsOf(w, eid)?.get(aid);
  if (!isLive(a)) throw new Error(`속성 ${aid}가 없습니다`);
  return a;
}
function memoOf(w: Y.Doc, id: string): YMap {
  const m = memosMap(w).get(id);
  if (!isLive(m)) throw new Error(`메모 ${id}가 없습니다`);
  return m;
}
const mark = (by: string, at?: string, grp = newId()): DelMark => ({ at: at ?? new Date().toISOString(), by, grp });

/** 칸이 실제로 바뀔 때만 쓴다 — 바뀐 칸이 있었나(undefined 칸은 건너뜀) */
function patch(m: YMap, fields: Record<string, unknown>): boolean {
  let changed = false;
  for (const [k, v] of Object.entries(fields)) {
    if (v === undefined || m.get(k) === v) continue;
    m.set(k, v);
    changed = true;
  }
  return changed;
}

/** 보기의 위치 맵 — 예약 보기가 없으면 만든다(같은 사본 안) */
function posMap(w: Y.Doc, viewId: string): Y.Map<{ x: number; y: number }> {
  let v = viewsMap(w).get(viewId);
  if (!(v instanceof Y.Map)) {
    const name = Object.prototype.hasOwnProperty.call(RESERVED_VIEWS, viewId) ? RESERVED_VIEWS[viewId] : undefined; // TP3012-07 — 자체 키만(F-561)
    if (!name) throw new Error(`보기 ${viewId}가 없습니다`);
    addView(w, { id: viewId, name });
    v = viewsMap(w).get(viewId)!;
  }
  return v.get('pos') as Y.Map<{ x: number; y: number }>;
}

/** 다음 생성 순번 — 모든 엔터티(지운 것 포함)의 가장 큰 seq + 1(F-821 그린 순서) */
export function nextEntitySeq(doc: Y.Doc): number {
  let max = 0;
  entitiesMap(doc).forEach((e) => { const s = e instanceof Y.Map ? entityOrder(e) : null; if (s !== null && s > max) max = s; }); // 자동 순번(TP3012-R2-01)과도 겹치지 않게
  return Math.floor(max) + 1;
}

/* ---------- 엔터티 ---------- */
export interface CreateEntityInput { id?: string; name: string; phys?: string; x: number; y: number; view?: string; cls?: string | null }

/** 엔터티 만들기 + 보기 위치(한 갱신). 생성 순번(seq)을 끝 번호로 준다 — liveItems가 그린 순서로 낸다(F-821) */
export function createEntity(doc: Y.Doc, input: CreateEntityInput, origin?: unknown): string {
  return transactAtomic(doc, (w) => {
    const id = addEntity(w, { id: input.id, name: input.name, phys: input.phys ?? '', seq: nextEntitySeq(w), cls: input.cls ?? null });
    posMap(w, input.view ?? ALL_VIEW).set(id, { x: input.x, y: input.y });
    return id;
  }, origin);
}

/** 이름 바꾸기 — 앞뒤 공백을 뺀 이름이 비면 쓰지 않고 false, 같은 값이면 갱신 없이 false(BH-model-158 · 173) */
export function renameEntity(doc: Y.Doc, id: string, name: string, phys?: string, origin?: unknown): boolean {
  const n = name.trim();
  if (!n) return false;
  return transactAtomic(doc, (w) => patch(entityOf(w, id), { name: n, phys }), origin);
}

export function setEntityDesc(doc: Y.Doc, id: string, desc: string, origin?: unknown): boolean {
  return transactAtomic(doc, (w) => patch(entityOf(w, id), { desc }), origin);
}

/** 엔터티 분류(목업 e.c) — null · 빈 값이면 칸을 지운다. 바뀌었나 */
export function setEntityCls(doc: Y.Doc, id: string, cls: string | null, origin?: unknown): boolean {
  const v = strValue(cls, 'cls');
  return transactAtomic(doc, (w) => {
    const e = entityOf(w, id);
    if (v === undefined) { if (!e.has('cls')) return false; e.delete('cls'); return true; }
    return patch(e, { cls: v });
  }, origin);
}

/* ---------- 속성 ---------- */
/** 속성 칸 고치기 — 이름 · 물리명 · 타입 · PK · 필수 · 도메인 · 설명 + 표준 상태 · 용어 · 비대상 사유 · 기본값(화면 AttrPatch와 같은 칸) */
export type AttrPatch = Partial<Pick<Required<AttrInput>, 'name' | 'phys' | 'type' | 'len' | 'scale' | 'pk' | 'nn' | 'dom' | 'desc'>> & {
  s?: NonNullable<AttrInput['s']>;
  term?: string;
  naReason?: string;
  defaultValue?: string;
  /** T-P3-802 개인정보 직접 지정 · 코드 그룹 연결 — null(codeId는 빈 글도)이면 키를 지운다 */
  sec?: AttrSecurity | null;
  codeId?: string | null;
  /** T-P6-302b 연결 당시 참조 서명(D-188 4항 — term과 함께 쓴다, 연결 해제 = null) — null이면 키를 지운다 */
  sig?: TermSig | null;
};

type OwnKey = 'sec' | 'codeId' | 'sig';
type OwnVal = AttrSecurity | TermSig | string | undefined;
/** sec · codeId · sig를 쓸 값으로(형식이 틀리면 던짐 — 문서는 그대로). 객체 값은 내용이 같으면 쓰지 않도록 따로 본다 */
interface AttrFields { plain: Record<string, unknown>; own: ReadonlyArray<readonly [OwnKey, OwnVal]> }
function attrFieldsOf(p: AttrPatch): AttrFields {
  const { sec, codeId, sig, ...plain } = p;
  const own: Array<readonly [OwnKey, OwnVal]> = [];
  if (sec !== undefined) own.push(['sec', secValue(sec)]);
  if (codeId !== undefined) own.push(['codeId', codeIdValue(codeId)]);
  if (sig !== undefined) own.push(['sig', sigValue(sig)]);
  return { plain, own };
}
function sameOwn(a: YMap, k: string, v: unknown): boolean {
  if (v === undefined) return !a.has(k);
  const cur = a.get(k);
  return cur === v || ((isAttrSec(cur) || isTermSig(cur)) && canonicalize(cur) === canonicalize(v));
}
/** 속성 칸 쓰기 — 바뀐 칸이 있었나 */
function patchAttr(a: YMap, f: AttrFields): boolean {
  let changed = patch(a, f.plain);
  for (const [k, v] of f.own) {
    if (sameOwn(a, k, v)) continue;
    if (v === undefined) a.delete(k); else a.set(k, v);
    changed = true;
  }
  return changed;
}

/** 속성 추가 — 끝 순번(lastOrd + 1), 없는 칸은 ATTR_DEFAULTS */
export function addAttribute(doc: Y.Doc, eid: string, input: AttrInput, origin?: unknown): string {
  return transactAtomic(doc, (w) => {
    entityOf(w, eid);
    return addAttr(w, eid, { ...input, ord: lastOrd(attrsOf(w, eid)!) + 1 });
  }, origin);
}

/** 속성 칸 쓰기 — 바뀐 칸이 없으면 갱신 없이 false(F-478 집계 근거) */
export function setAttr(doc: Y.Doc, eid: string, aid: string, p: AttrPatch, origin?: unknown): boolean {
  // 바뀔 칸이 없으면 사본도 만들지 않는다
  const f = attrFieldsOf(p);
  const cur = attrsOf(doc, eid)?.get(aid);
  if (isLive(cur) && isLive(entitiesMap(doc).get(eid)) && Object.entries(f.plain).every(([k, v]) => v === undefined || cur.get(k) === v) && f.own.every(([k, v]) => sameOwn(cur, k, v))) return false;
  return transactAtomic(doc, (w) => patchAttr(attrOf(w, eid, aid), f), origin);
}

/** 여러 속성 칸 쓰기 — 한 갱신(한 되돌리기 단위). 없거나 지운 속성은 건너뛴다. 돌려준 값 = 바뀐 속성 수 */
export function setAttrs(doc: Y.Doc, list: ReadonlyArray<{ eid: string; aid: string; patch: AttrPatch }>, origin?: unknown): number {
  if (!list.length) return 0;
  return transactAtomic(doc, (w) => {
    let n = 0;
    for (const x of list) {
      const a = attrsOf(w, x.eid)?.get(x.aid);
      if (!isLive(a) || !isLive(entitiesMap(w).get(x.eid))) continue;
      if (patchAttr(a, attrFieldsOf(x.patch))) n += 1;
    }
    return n;
  }, origin);
}

/** 같은 묶음(식별자끼리 · 일반끼리) 안에서 한 칸 위/아래 — 순번을 맞바꾼다. 끝이면 'edge'(BH-model-266) */
export function moveAttr(doc: Y.Doc, eid: string, aid: string, dir: -1 | 1, origin?: unknown): 'moved' | 'edge' {
  return transactAtomic(doc, (w) => {
    const attrs = attrsOf(w, eid)!;
    const me = attrOf(w, eid, aid);
    const pk = me.get('pk') === true;
    const list: YMap[] = [];
    attrs.forEach((a) => { if (isLive(a) && (a.get('pk') === true) === pk) list.push(a); });
    const ord = (a: YMap) => Number(a.get('ord') ?? 0);
    list.sort((x, y) => ord(x) - ord(y) || (String(x.get('id')) < String(y.get('id')) ? -1 : 1));
    const other = list[list.indexOf(me) + dir];
    if (!other) return 'edge';
    const a = ord(me), b = ord(other);
    if (a === b) me.set('ord', b + dir * 0.5);
    else { me.set('ord', b); other.set('ord', a); }
    return 'moved';
  }, origin);
}

/** 속성 지움 = del 표시. 돌려준 값은 지움 묶음(grp) */
export function deleteAttr(doc: Y.Doc, eid: string, aid: string, by: string, origin?: unknown): string {
  return transactAtomic(doc, (w) => {
    const m = mark(by);
    attrOf(w, eid, aid).set('del', m);
    return m.grp;
  }, origin);
}

/* ---------- 메모 ---------- */
/** 메모 만들기 — by = 작성자(목업 m.by — 머리에 ‘메모 · 작성자’) */
export function createMemo(doc: Y.Doc, input: { id?: string; text: string; x: number; y: number; view: string | null; by?: string | null }, origin?: unknown): string {
  return transactAtomic(doc, (w) => addMemo(w, input), origin);
}
/** 본문 — 바뀌었을 때만(BH-model-212) */
export function setMemoText(doc: Y.Doc, id: string, text: string, origin?: unknown): boolean {
  return transactAtomic(doc, (w) => patch(memoOf(w, id), { text }), origin);
}
export function moveMemo(doc: Y.Doc, id: string, x: number, y: number, origin?: unknown): boolean {
  return transactAtomic(doc, (w) => patch(memoOf(w, id), { x, y }), origin);
}
export function deleteMemo(doc: Y.Doc, id: string, by: string, origin?: unknown): void {
  transactAtomic(doc, (w) => { memoOf(w, id).set('del', mark(by)); }, origin);
}

/* ---------- 위치 ---------- */
/** 여러 엔터티 위치를 갱신 하나로(끌기 끝 · 자동 배치 · Shift+방향키) — 같은 위치는 쓰지 않는다 */
export function setPositions(doc: Y.Doc, viewId: string, pos: ReadonlyMap<string, { x: number; y: number }>, origin?: unknown): void {
  if (!pos.size) return;
  transactAtomic(doc, (w) => {
    const m = posMap(w, viewId);
    for (const [id, p] of pos) {
      const cur = m.get(id);
      if (!cur || cur.x !== p.x || cur.y !== p.y) m.set(id, { x: p.x, y: p.y });
    }
  }, origin);
}
