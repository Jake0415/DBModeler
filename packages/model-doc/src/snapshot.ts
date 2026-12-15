// liveItems · toSnapshot · fromSnapshot · canonicalize (§13.1 — 지운 항목은 스냅샷 · 제출본 해시 · DDL에서 제외)
import * as Y from 'yjs';
import { attrCodeIdOf, attrSecurityFrom, subtypeDefFrom } from '@neodb/domain';
import { addAttr, addEntity, addMemo, addRelation, addView, attrsOf, entitiesMap, initDoc, memosMap, metaMap, relationsMap, viewsMap, type YMap } from './doc.js';
import {
  REL_KINDS, SCHEMA_VER, isDocStdStatus, isSupportedSchemaVer,
  type AttrSnap, type DocMeta, type EntityRef, type EntitySnap, type LiveItems, type MemoSnap, type PhysBasis, type RelKind, type RelationSnap, type Snapshot, type ViewSnap,
} from './schema.js';
import { HIDE_PREFIX, isFilledStr, isIndexList, isLvValue, isOrderNum, isPhysBasis, isRefVer, isTermSig, isTyValue, isUkList, sigValue } from './mark-values.js';

const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : d);
const strOrNull = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const numOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const num = (v: unknown): number => numOrNull(v) ?? 0;
const byId = <T extends { id: string }>(a: T, b: T): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** del 표시가 붙지 않은 항목인가(형식이 틀린 del도 지운 것으로 본다 — 쓰기 검증이 따로 거부). */
export function isLive(m: unknown): m is YMap {
  return m instanceof Y.Map && (m.get('del') === undefined || m.get('del') === null);
}

function liveMaps(map: Y.Map<YMap>): YMap[] {
  const out: YMap[] = [];
  map.forEach((m) => { if (isLive(m)) out.push(m); });
  return out;
}

const strList = (v: unknown): string[] | null => (Array.isArray(v) && v.every((x) => typeof x === 'string') ? [...(v as string[])] : null);

type AttrExtra = Pick<AttrSnap, 'defaultValue' | 'fkCand' | 's' | 'reqDoc' | 'exReason' | 'term' | 'cand' | 'naReason' | 'sig' | 'sec' | 'codeId'>;

/** 비지 않은 글 칸들 — 형식이 틀리거나 비면 칸 없음 */
function filled<K extends string>(m: YMap, keys: readonly K[]): Partial<Record<K, string>> {
  const out: Partial<Record<K, string>> = {};
  for (const k of keys) { const v = m.get(k); if (isFilledStr(v)) out[k] = v; }
  return out;
}

/** F-417 · T-P2-602m 선택 칸 — 형식이 맞을 때만 읽는다(없거나 틀리면 칸 없음) */
function attrExtra(a: YMap): AttrExtra {
  const out: AttrExtra = filled(a, ['reqDoc', 'exReason', 'term', 'naReason'] as const);
  if (a.get('cand') === true) out.cand = true;
  const s = a.get('s');
  if (isDocStdStatus(s)) out.s = s;
  const dv = a.get('defaultValue');
  if (typeof dv === 'string' && dv !== '') out.defaultValue = dv;
  const fc = a.get('fkCand') as { table?: unknown; column?: unknown } | null | undefined;
  if (fc && typeof fc === 'object' && typeof fc.table === 'string') out.fkCand = { table: fc.table, column: typeof fc.column === 'string' ? fc.column : null };
  const sig = a.get('sig');
  if (isTermSig(sig)) out.sig = sigValue(sig);
  return Object.assign(out, secCodeOf(a.get('sec'), a.get('codeId')));
}

/** T-P3-802 개인정보 직접 지정 · 코드 그룹 연결 — 읽기는 domain 파서만(모르는 값 = 칸 없음) */
function secCodeOf(sec: unknown, codeId: unknown): Pick<AttrSnap, 'sec' | 'codeId'> {
  const s = attrSecurityFrom(sec), c = attrCodeIdOf({ codeId });
  return { ...(s ? { sec: s } : {}), ...(c ? { codeId: c } : {}) };
}

function xDiffOf(e: YMap): Pick<EntitySnap, 'xDiff'> {
  const x = e.get('xDiff') as { n?: unknown; d?: unknown } | null | undefined;
  if (!x || typeof x !== 'object') return {};
  const n = strList(x.n), d = strList(x.d);
  return n && d && (n.length || d.length) ? { xDiff: { n, d } } : {};
}

function attrSnap(a: YMap): AttrSnap & { ord: number } {
  return {
    ...attrExtra(a),
    id: str(a.get('id')), name: str(a.get('name')), phys: str(a.get('phys')),
    type: strOrNull(a.get('type')), len: numOrNull(a.get('len')), scale: numOrNull(a.get('scale')),
    pk: a.get('pk') === true, nn: a.get('nn') === true, dom: strOrNull(a.get('dom')), desc: str(a.get('desc')), imp: strOrNull(a.get('imp')),
    ord: num(a.get('ord')),
  };
}

/** T-P2-602m 엔터티 선택 칸 — ix · uks는 살아 있는 속성 id만 남기고 빈 열 · 묶음은 뺀다(지운 속성을 확정본 · DDL에 넣지 않음) */
type EntityExtra = Pick<EntitySnap, 'reqDoc' | 'term' | 'ix' | 'uks' | 'ex' | 'exReason' | 'cls' | 'sig' | 'lv' | 'ty' | 'sub' | 'lib'>;
function entityExtra(e: YMap, live: ReadonlySet<string>): EntityExtra {
  const out: EntityExtra = filled(e, ['reqDoc', 'term', 'exReason', 'cls'] as const);
  const sig = e.get('sig');
  if (isTermSig(sig)) out.sig = sigValue(sig);
  // T-P5-403 W2 칸 — 형식이 맞을 때만(틀리면 칸 없음). sub의 kids는 엔터티 하나만으로는 살았는지 모르므로 liveItems가 거른다 · disc는 지운 속성이면 null
  const lv = e.get('lv'), ty = e.get('ty');
  if (isLvValue(lv)) out.lv = lv;
  if (isTyValue(ty)) out.ty = ty;
  if (e.get('lib') === true) out.lib = true;
  const sub = subtypeDefFrom(e.get('sub'));
  if (sub) out.sub = sub.disc !== null && !live.has(sub.disc) ? { ...sub, disc: null } : sub;
  if (e.get('ex') === true) out.ex = true;
  const ix = e.get('ix');
  if (isIndexList(ix)) {
    const list = ix.map((x) => ({ n: x.n, c: x.c.filter((id) => live.has(id)) })).filter((x) => x.c.length > 0);
    if (list.length) out.ix = list;
  }
  const uks = e.get('uks');
  if (isUkList(uks)) {
    const list = uks.map((g) => g.filter((id) => live.has(id))).filter((g) => g.length > 0);
    if (list.length) out.uks = list;
  }
  return out;
}

function refOf(e: YMap): EntityRef | null {
  const ref = e.get('ref') as { area?: unknown; id?: unknown; ver?: unknown } | null | undefined;
  if (!ref || typeof ref !== 'object') return null;
  return isRefVer(ref.ver) ? { area: str(ref.area), id: str(ref.id), ver: ref.ver } : { area: str(ref.area), id: str(ref.id) };
}

/**
 * 엔터티 맵 하나 → 표준 표시 · 선택 칸까지 형식을 검사해 읽은 값(T-P3-012 F-703 — liveItems와 같은 읽기).
 * 형식이 틀린 선택 칸은 칸 없음, 지운 속성은 빼고 ord · id 순. 지운 엔터티인지는 보지 않는다(readEntityById가 본다).
 */
/** 생성 순번 칸(F-821 · TP3012-03 같은 꼴) — 칸이 있는 엔터티만(옛 엔터티는 칸 없음 — 해시 호환) */
const seqOf = (e: YMap): { seq?: number } => { const v = e.get('seq'); return isOrderNum(v) ? { seq: v } : {}; };
export function readEntity(e: YMap): EntitySnap {
  const attrs = e.get('attrs');
  const list = attrs instanceof Y.Map ? liveMaps(attrs as Y.Map<YMap>).map(attrSnap) : [];
  list.sort((x, y) => x.ord - y.ord || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  return {
    id: str(e.get('id')), name: str(e.get('name')), phys: str(e.get('phys')), desc: str(e.get('desc')),
    ref: refOf(e),
    imp: strOrNull(e.get('imp')),
    attrs: list.map(({ ord: _ord, ...rest }) => rest),
    ...xDiffOf(e),
    ...entityExtra(e, new Set(list.map((a) => a.id))),
    ...seqOf(e),
  };
}

/** 문서의 살아 있는 엔터티 하나(F-703) — 없거나 지웠으면 null */
export function readEntityById(doc: Y.Doc, id: string): EntitySnap | null {
  const e = entitiesMap(doc).get(id);
  return isLive(e) ? readEntity(e) : null;
}

/**
 * 순서 칸(엔터티 seq · 보기 ord) 정렬 — 칸이 없는 항목이 먼저(id 순), 그다음 칸이 있는 항목(값 · id 순).
 * 칸 없는 옛 문서는 지금처럼 id 순이다(T-P3-012 F-821 · F-694).
 */
export function byOrder<T extends { id: string }>(order: (x: T) => number | null): (a: T, b: T) => number {
  return (a, b) => {
    const x = order(a), y = order(b);
    if (x === null && y !== null) return -1;
    if (x !== null && y === null) return 1;
    return (x !== null && y !== null ? x - y : 0) || byId(a, b);
  };
}
/**
 * 자동 순번 칸(TP3012-R2-01) — 순서 칸 없는 옛 스냅샷(배열이 id 순이 아님)을 fromSnapshot이 복원할 때 그 배열 순서를 지키려고
 * **그 항목에만** 매기는 순번(엔터티 autoSeq · 보기 autoOrd). 명시 칸(seq · ord)과 따로 둔다.
 * - 정렬은 명시 칸 → 없으면 자동 칸(entityOrder · viewOrder). 새 순번(nextEntitySeq · createView)도 자동 칸 다음 번호.
 * - 스냅샷: 살아 있는 항목에 명시 칸이 하나도 없으면 자동 칸은 내지 않는다(배열 순서로 전달 — 옛 확정본 해시가 왕복에서 그대로).
 *   명시 칸이 하나라도 있으면(복원 뒤 새로 만들거나 옮긴 항목) 자동 칸도 그 값으로 낸다 — 다시 복원해도 순서가 그대로.
 * - 문서 메타에 표시를 두지 않는다(수정 2의 seqAuto · ordAuto 메타 표시는 없앴다 — 문서 전체에 걸려 새 항목 순번까지 빠졌다).
 *   항목 칸이라 공동 편집 동기화 · 저장 뒤 다시 불러오기에서도 모든 클라이언트가 같은 스냅샷을 낸다.
 */
export const AUTO_SEQ = 'autoSeq';
export const AUTO_ORD = 'autoOrd';
const orderOf = (m: YMap, key: string): number | null => { const v = m.get(key); return isOrderNum(v) ? v : null; };
/** 엔터티 정렬 순번 — 생성 순번(seq), 없으면 자동 순번(autoSeq), 둘 다 없으면 null(앞에 id 순) */
export const entityOrder = (e: YMap): number | null => orderOf(e, 'seq') ?? orderOf(e, AUTO_SEQ);
/** 보기 정렬 순번 — 순서(ord), 없으면 자동 순번(autoOrd), 둘 다 없으면 null(앞에 id 순) */
export const viewOrder = (v: YMap): number | null => orderOf(v, 'ord') ?? orderOf(v, AUTO_ORD);

/** 엔터티 정렬(F-821 — 화면 docView가 liveItems와 같은 순서를 내도록 내보낸다). 문서에서 각 엔터티의 생성 순번(seq)을 찾는다 */
export function sortEntities<T extends { id: string }>(doc: Y.Doc, list: T[]): T[] {
  const ents = entitiesMap(doc);
  const seq = new Map(list.map((x) => { const e = ents.get(x.id); return [x.id, e instanceof Y.Map ? entityOrder(e) : null] as const; }));
  return list.sort(byOrder((x) => seq.get(x.id) ?? null));
}

/** 지운 항목을 뺀 살아 있는 항목 — 엔터티는 생성 순번(seq — 없으면 앞에 id 순) · 보기는 순서(ord — 같은 방식) · 관계 · 메모는 id 순서, 속성은 ord · id 순서. */
export function liveItems(doc: Y.Doc): LiveItems {
  const ents = liveMaps(entitiesMap(doc)).map((e) => ({ id: str(e.get('id')), s: readEntity(e), o: entityOrder(e) }));
  // TP3012-R2-01: 명시 seq가 하나라도 있으면 자동 순번도 seq로(섞인 채 칸이 빠지면 다시 복원할 때 순서를 잃는다), 없으면 배열 순서로만
  const seqOut = ents.some((x) => x.s.seq !== undefined);
  const entities = ents.sort(byOrder((x) => x.o)).map((x) => { if (seqOut && x.s.seq === undefined && x.o !== null) x.s.seq = x.o; return x.s; });
  const liveAttr = new Map(entities.map((e) => [e.id, new Set(e.attrs.map((a) => a.id))]));
  // T-P5-403: 서브타입 하위 목록은 살아 있는 엔터티만(지운 엔터티는 빠지고, 되살리면 문서 칸에서 돌아온다)
  for (const e of entities) if (e.sub && e.sub.kids.some((k) => !liveAttr.has(k))) e.sub = { ...e.sub, kids: e.sub.kids.filter((k) => liveAttr.has(k)) };
  const relations: RelationSnap[] = liveMaps(relationsMap(doc)).map((r) => {
    const from = str(r.get('from')), to = str(r.get('to'));
    const fkMap = r.get('fk');
    const fk: { child: string; parent: string }[] = [];
    if (fkMap instanceof Y.Map) {
      (fkMap as Y.Map<unknown>).forEach((parent, child) => {
        // 지운 속성을 가리키는 짝은 확정본에 넣지 않는다
        if (typeof parent === 'string' && liveAttr.get(to)?.has(child) && liveAttr.get(from)?.has(parent)) fk.push({ child, parent });
      });
    }
    fk.sort((x, y) => (x.child < y.child ? -1 : x.child > y.child ? 1 : 0));
    const kind = r.get('kind');
    return {
      id: str(r.get('id')), from, to, kind: (REL_KINDS as readonly unknown[]).includes(kind) ? (kind as RelKind) : 'nonid',
      name: str(r.get('name')), card: str(r.get('card')), opt: str(r.get('opt')), onDelete: str(r.get('onDelete')),
      imp: strOrNull(r.get('imp')), fk,
      ...filled(r, ['xg', 'noFk'] as const),
    };
  }).sort(byId);
  const liveRel = new Set(relations.map((r) => r.id));
  const viewList = liveMaps(viewsMap(doc)).map((v) => {
    const posMap = v.get('pos');
    const pos: ViewSnap['pos'] = [];
    if (posMap instanceof Y.Map) {
      (posMap as Y.Map<unknown>).forEach((p, entity) => {
        if (liveAttr.has(entity) && p && typeof p === 'object') pos.push({ entity, x: num((p as { x: unknown }).x), y: num((p as { y: unknown }).y) });
      });
    }
    pos.sort((x, y) => (x.entity < y.entity ? -1 : x.entity > y.entity ? 1 : 0));
    // 숨긴 관계선(T-P3-012) — 살아 있는 관계만(지운 관계를 가리키는 숨김은 빠진다 — 되살리면 다시 숨김)
    const hide: string[] = [];
    for (const [k, val] of v.entries()) if (k.startsWith(HIDE_PREFIX) && val === true && liveRel.has(k.slice(HIDE_PREFIX.length))) hide.push(k.slice(HIDE_PREFIX.length));
    hide.sort();
    const snap: ViewSnap = { id: str(v.get('id')), name: str(v.get('name')), imp: strOrNull(v.get('imp')), pos };
    if (hide.length) snap.hide = hide;
    const ord = orderOf(v, 'ord');
    if (ord !== null) snap.ord = ord; // TP3012-03 — 배열이 id 순이어도 순서 칸을 왕복에서 지킨다
    return { id: snap.id, s: snap, o: viewOrder(v) };
  });
  // TP3012-R2-01: 엔터티와 같은 규칙 — 명시 ord가 하나라도 있으면 자동 순번도 ord로
  const ordOut = viewList.some((x) => x.s.ord !== undefined);
  const views: ViewSnap[] = viewList.sort(byOrder((x) => x.o)).map((x) => { if (ordOut && x.s.ord === undefined && x.o !== null) x.s.ord = x.o; return x.s; });
  const memos: MemoSnap[] = liveMaps(memosMap(doc)).map((m) => ({
    id: str(m.get('id')), text: str(m.get('text')), view: strOrNull(m.get('view')), x: num(m.get('x')), y: num(m.get('y')), imp: strOrNull(m.get('imp')),
    ...filled(m, ['by'] as const),
  })).sort(byId);
  return { entities, relations, views, memos };
}

/** 물리 반영 기준 복사(정해진 키만) */
export function physBasisCopy(p: PhysBasis): PhysBasis {
  const out: PhysBasis = { n: p.n, hash: p.hash, at: p.at, by: p.by };
  if (p.ckpt !== undefined) out.ckpt = p.ckpt;
  return out;
}

/** 스냅샷 배열 순서가 기본 정렬(id 순)과 다른가 — 다르면 fromSnapshot이 순서 칸을 1부터 매겨 순서를 지킨다 */
const notIdOrder = (list: readonly { id: string }[]): boolean => list.some((x, i) => i > 0 && !(list[i - 1]!.id < x.id));

export function readMeta(doc: Y.Doc): DocMeta {
  const m = metaMap(doc);
  return { systemCode: str(m.get('systemCode')), area: str(m.get('area')), ver: num(m.get('ver')) };
}

/** 정해진 순서의 JSON 스냅샷(지운 항목 제외). */
export function toSnapshot(doc: Y.Doc): Snapshot {
  const m = metaMap(doc).get('schemaVer');
  const snap: Snapshot = { schemaVer: typeof m === 'number' ? m : SCHEMA_VER, meta: readMeta(doc), ...liveItems(doc) };
  const pm = metaMap(doc).get('pm');
  if (isPhysBasis(pm)) snap.pm = physBasisCopy(pm);
  return snap;
}

/**
 * 사본 본문의 extra(이전 판 · 직접 만든 사본 — 저장된 표준 표시 · 연결 신청 문서, TPG6F26-03 · D-086 덧붙임 2) — fromSnapshot이 만든 문서에만 붙는다.
 * Y 상태에는 넣지 않는다(공동 편집 · 저장 · toSnapshot · 해시에 나가지 않음). 화면이 판정 입력을 worker(modelOfSnapshot)와 같은 우선순위로 병합할 때 읽는다.
 */
const restoredExtra = new WeakMap<Y.Doc, object>();
/** fromSnapshot으로 만든 문서의 사본 본문 extra — 없으면 undefined */
export const snapshotExtraOf = (doc: Y.Doc): object | undefined => restoredExtra.get(doc);

/**
 * 스냅샷 → 새 Y.Doc(확정본에서 다음 작업 버전을 시작할 때). 같은 id를 그대로 쓴다.
 * schemaVer는 스냅샷 값을 그대로 남긴다(F-280 — 현재 상수로 덮지 않음). 지원 범위(MIN_SCHEMA_VER ~ SCHEMA_VER) 밖이면 예외.
 */
export function fromSnapshot(snap: Snapshot): Y.Doc {
  if (!isSupportedSchemaVer(snap.schemaVer)) throw new Error(`지원하지 않는 문서 schemaVer입니다: ${String(snap.schemaVer)}`);
  const doc = new Y.Doc();
  const extra = (snap as { extra?: unknown }).extra;
  if (extra && typeof extra === 'object') restoredExtra.set(doc, extra);
  doc.transact(() => {
    initDoc(doc, snap.meta);
    metaMap(doc).set('schemaVer', snap.schemaVer);
    if (snap.pm !== undefined) {
      if (!isPhysBasis(snap.pm)) throw new Error('물리 반영 기준(pm) 형식이 맞지 않습니다');
      metaMap(doc).set('pm', physBasisCopy(snap.pm));
    }
    // 순서 칸(T-P3-012): 배열이 id 순이면 칸을 만들지 않는다(옛 문서 그대로), 아니면 1부터 매겨 그 순서를 지킨다
    const seqOn = notIdOrder(snap.entities), ordOn = notIdOrder(snap.views);
    // 생성 순번 칸이 스냅샷에 있으면 그 값 그대로(TP3012-03 같은 꼴), 칸이 하나도 없으면 옛 규칙
    const seqKept = snap.entities.some((e) => e.seq !== undefined);
    snap.entities.forEach((e, i) => {
      addEntity(doc, {
        id: e.id, name: e.name, phys: e.phys, desc: e.desc, ref: e.ref, imp: e.imp, xDiff: e.xDiff ?? null,
        reqDoc: e.reqDoc ?? null, term: e.term ?? null, ix: e.ix ?? null, uks: e.uks ?? null, ex: e.ex ?? null, exReason: e.exReason ?? null,
        cls: e.cls ?? null, sig: e.sig ?? null, seq: e.seq !== undefined ? e.seq : null,
        lv: e.lv ?? null, ty: e.ty ?? null, sub: e.sub ?? null, lib: e.ref ? null : e.lib ?? null, // T-P5-403(참조 사본의 lib는 계약상 없다 — 틀린 스냅샷이 열리지 않는 일이 없게 뗀다)
      });
      // TP3012-R2-01: 칸 없는 옛 스냅샷의 배열 순서는 그 엔터티의 자동 순번 칸에(명시 seq 아님 — 스냅샷에는 배열 순서로 나간다)
      if (!seqKept && seqOn) entitiesMap(doc).get(e.id)!.set(AUTO_SEQ, i + 1);
      e.attrs.forEach((a, j) => {
        addAttr(doc, e.id, { ...a, ord: j + 1, sec: null, codeId: null });
        // T-P3-802: 두 칸은 읽은 값 그대로 옮긴다 — 쓰기 검사(글 길이 등)에 걸리는 옛 값 때문에 확정본이 안 열리거나 개인정보 지정이 빠지지 않게
        const m = attrsOf(doc, e.id)!.get(a.id)!;
        for (const [k, v] of Object.entries(secCodeOf(a.sec, a.codeId))) m.set(k, v);
      });
    });
    for (const r of snap.relations) addRelation(doc, r);
    // 보기 순서 칸이 스냅샷에 있으면 그 값 그대로(TP3012-03), 칸이 하나도 없으면 옛 규칙(배열이 id 순이 아닐 때만 1부터)
    const ordKept = snap.views.some((v) => v.ord !== undefined);
    snap.views.forEach((v, i) => {
      addView(doc, { ...v, ord: v.ord !== undefined ? v.ord : null });
      if (!ordKept && ordOn) viewsMap(doc).get(v.id)!.set(AUTO_ORD, i + 1); // TP3012-R2-01 — 엔터티와 같은 방식(항목 칸)
    });
    for (const m of snap.memos) addMemo(doc, m);
  });
  return doc;
}

function canon(v: unknown): string | undefined {
  if (v === undefined || typeof v === 'function') return undefined;
  if (v === null) return 'null';
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) throw new Error(`정규화할 수 없는 숫자입니다(유한하지 않음): ${v}`);
    return JSON.stringify(Object.is(v, -0) ? 0 : v);
  }
  if (typeof v === 'string') return JSON.stringify(v.normalize('NFC'));
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (Array.isArray(v)) return `[${v.map((x) => canon(x) ?? 'null').join(',')}]`;
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>;
    const parts: string[] = [];
    for (const k of Object.keys(o).sort()) {
      const c = canon(o[k]);
      if (c !== undefined) parts.push(`${JSON.stringify(k.normalize('NFC'))}:${c}`);
    }
    return `{${parts.join(',')}}`;
  }
  throw new Error(`정규화할 수 없는 값입니다: ${typeof v}`);
}

/**
 * 정규화 문자열 — 키 정렬 · 숫자 표현 고정(-0 → 0, 유한하지 않은 숫자는 오류) · 문자열 NFC · undefined 칸 생략.
 * 해시는 호출하는 쪽이 node:crypto 또는 WebCrypto로 만든다(라이브러리에 Node 모듈을 넣지 않기 위해).
 */
export function canonicalize(value: Snapshot | unknown): string {
  return canon(value) ?? 'null';
}

/**
 * 직전 확정본 스냅샷 본문 → 새 작업 버전의 seq 0 문서(T-P2-602c 할 일 6). 메타는 새 버전 것으로 바꾼다.
 * 본문 꼴 두 가지(TP2602c-03):
 *  · 정규화 제출본(@neodb/rules submissionOf 결과 — 실제 저장 꼴): schemaVer · meta · imp가 없고 참조 사본은 { id, ref }만. 지금 문서 형식(SCHEMA_VER)으로 읽는다.
 *  · toSnapshot 꼴(schemaVer 있음 — 이전 판 legacy 빈 본문 포함): schemaVer가 지원 범위 밖이면 오류.
 * 모양이 틀리거나(배열 칸 없음) 지원하지 않는 schemaVer면 **던진다** — 빈 문서로 바꾸지 않는다(그대로 seq 0으로 남기면 다음 접속도 빈 작업본을 연다). 적재 오류로 처리.
 * 스냅샷에 없는 것: 지운 항목(제자리 지움 — 되살리기 대상)은 확정본에서 빠지므로 새 버전에 없다 · 속성 ord는 순서대로 다시 매긴다 · 가져오기 묶음 표시(imp)는 비운다.
 */
export function docFromBase(body: Record<string, unknown>, meta: { systemCode: string; area: string; ver: number }): Y.Doc {
  const keys = ['entities', 'relations', 'views', 'memos'] as const;
  for (const k of keys) if (!Array.isArray(body[k])) throw new Error(`직전 확정본 본문 모양이 다릅니다(${k} 없음)`);
  const hasVer = body.schemaVer !== undefined;
  if (hasVer && !isSupportedSchemaVer(body.schemaVer as number)) throw new Error(`지원하지 않는 직전 확정본 schemaVer입니다: ${String(body.schemaVer)}`);
  type E = Record<string, unknown> & { attrs?: unknown[] };
  const entities = (body.entities as E[]).map((e) => ({ name: '', phys: '', desc: '', ref: null, imp: null, ...e, attrs: Array.isArray(e.attrs) ? e.attrs : [] }));
  const withDefaults = (xs: unknown[], d: Record<string, unknown>) => xs.map((x) => ({ ...d, ...(x as Record<string, unknown>) }));
  return fromSnapshot({
    schemaVer: hasVer ? (body.schemaVer as number) : SCHEMA_VER, meta,
    entities,
    relations: withDefaults(body.relations as unknown[], { imp: null, fk: [] }),
    views: withDefaults(body.views as unknown[], { imp: null, pos: [] }),
    memos: withDefaults(body.memos as unknown[], { imp: null, view: null }),
  } as unknown as Snapshot);
}
