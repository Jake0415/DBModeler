// 업무 영역 옮기기 · 복제의 작업본 변경(T-P6-303 · D-185 · D-186) — 순수 문서 함수와 묶음 본문 형식.
// api 포트 AREA_DOC_PORT(apps/api area-doc.port.ts)가 collab 묶음 경로로 보낸다:
//  · area_retype(같은 문서) = 속성 타입 바꾸기(retype) + 참조 다시 잇기(relink)를 한 갱신으로. 요청 키 area_move:<영역>:<rev>(옮기기) · area_relink:<영역>:<키>(모두 처리 Y-03).
//    따로 area_relink 종류를 두지 않는다 — 옮기기 한 건의 두 변경이 한 묶음(한 시점 · 한 실행 취소)이어야 하고, 다시 잇기만 하는 요청은 retype이 빈 같은 본문이라서.
//  · area_clone(새 영역 v1 문서) = from 문서의 살아 있는 내용을 빈 대상 문서에 복사 + retype · relink 적용, dropRefsTo 영역 참조 엔터티 · 거기 닿는 관계 · 보기 자리 제외.
//  · area_revert(D-186 보상) = 앞선 area_retype의 변경 전 값 복원(감사 after.undo — DB 근거) 또는 area_clone 대상 문서 비우기. 요청 키 area_revert:<그 요청 키>.
// 모든 쓰기는 문서마다 갱신 하나(transactAtomic). 같은 본문을 다시 적용하면 바뀌는 것이 없다(멱등 — 재요청의 첫 결과는 collab이 change_batches.request_key로 돌려준다).
import * as Y from 'yjs';
import { attrsOf, entitiesMap, memosMap, metaMap, relationsMap, viewsMap, type YMap } from './doc.js';
import { transactAtomic } from './atomic.js';
import { isLive, readMeta, toSnapshot, fromSnapshot } from './snapshot.js';
import type { EntityRef, Snapshot } from './schema.js';
import type { ValidateOptions } from './validate.js';

export const AREA_DOC_KINDS = ['area_retype', 'area_clone', 'area_revert'] as const;
export type AreaDocKind = (typeof AREA_DOC_KINDS)[number];
export const isAreaDocKind = (k: unknown): k is AreaDocKind => (AREA_DOC_KINDS as readonly unknown[]).includes(k);
/** 한 묶음 최대 항목 수(retype · relink · dropRefsTo 각각) — BULK_ALIGN_MAX_ITEMS와 같은 크기 */
export const AREA_DOC_MAX_ITEMS = 20000;
export const AREA_RETYPE_KEY_PREFIXES = ['area_move:', 'area_relink:'] as const;
export const AREA_CLONE_KEY_PREFIX = 'area_clone:';
export const AREA_REVERT_KEY_PREFIX = 'area_revert:';
export const areaRevertKey = (of: string): string => `${AREA_REVERT_KEY_PREFIX}${of}`;
/** 타입 축약 · 물리 타입 이름 최대 길이 */
export const AREA_TYPE_MAX = 100;

/** 속성 하나의 타입 바꾸기(len · scale null = 칸 비움) */
export interface AreaRetypeItem { entityId: string; attrId: string; type: string; len: number | null; scale: number | null }
/** 참조 다시 잇기 — ref.area = from인 참조 사본을 to(이름 toName — 기록용 · 판 없음 = 대기, Y-03)로 */
export interface AreaRelinkItem { from: string; to: string; toName: string }
export interface AreaRetypePayload { retype: AreaRetypeItem[]; relink: AreaRelinkItem[] }
export interface AreaClonePayload { from: { areaId: string; ver: number }; retype: AreaRetypeItem[]; relink: AreaRelinkItem[]; dropRefsTo: string[] }
/** of = 되돌릴 묶음의 요청 키(area_move: · area_relink: · area_clone:) */
export interface AreaRevertPayload { of: string }

/** 변경 전 값(area_retype 감사 after.undo) — 되돌림이 그대로 쓴다 */
export interface AreaDocUndo { attrs: AreaRetypeItem[]; refs: Array<{ entityId: string; ref: EntityRef }> }

/* ---------- 형식 검사 ---------- */

type O = Record<string, unknown>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const obj = (v: unknown): O | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as O) : null);
const str = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;
const uuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);
const natOrNull = (v: unknown): boolean => v === null || (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 1_000_000);
const onlyKeys = (o: O, keys: readonly string[]): boolean => Object.keys(o).every((k) => keys.includes(k));
const list = (v: unknown, each: (x: unknown) => boolean): boolean => Array.isArray(v) && v.length <= AREA_DOC_MAX_ITEMS && v.every(each);

function retypeItem(v: unknown): boolean {
  const o = obj(v);
  return !!o && onlyKeys(o, ['entityId', 'attrId', 'type', 'len', 'scale']) && str(o.entityId, 200) && str(o.attrId, 200) && str(o.type, AREA_TYPE_MAX)
    && natOrNull(o.len) && natOrNull(o.scale);
}
function relinkItem(v: unknown): boolean {
  const o = obj(v);
  return !!o && onlyKeys(o, ['from', 'to', 'toName']) && uuid(o.from) && uuid(o.to) && o.from !== o.to && str(o.toName, 200);
}

/** 묶음 본문 검사(parseBatchRequest가 부른다) — 알 수 없는 키 · 상한 넘음 · 틀린 형이면 false */
export function areaDocPayloadOk(kind: AreaDocKind, p: unknown): boolean {
  const o = obj(p);
  if (!o) return false;
  if (kind === 'area_revert') return onlyKeys(o, ['of']) && str(o.of, 280) && areaRevertTargetOk(o.of);
  if (!list(o.retype, retypeItem) || !list(o.relink, relinkItem)) return false;
  if (kind === 'area_retype') return onlyKeys(o, ['retype', 'relink']);
  const f = obj(o.from);
  return onlyKeys(o, ['from', 'retype', 'relink', 'dropRefsTo']) && !!f && onlyKeys(f, ['areaId', 'ver']) && uuid(f.areaId)
    && typeof f.ver === 'number' && Number.isInteger(f.ver) && f.ver > 0 && list(o.dropRefsTo, uuid);
}

const areaRevertTargetOk = (of: string): boolean => [...AREA_RETYPE_KEY_PREFIXES, AREA_CLONE_KEY_PREFIX].some((x) => of.startsWith(x) && of.length > x.length);

/** 요청 키 규칙 — 종류별 접두(api가 만든 키 · 300자는 공통 검사) */
export function areaDocKeyOk(kind: AreaDocKind, requestKey: string, payload: unknown): boolean {
  if (kind === 'area_retype') return AREA_RETYPE_KEY_PREFIXES.some((x) => requestKey.startsWith(x) && requestKey.length > x.length);
  if (kind === 'area_clone') return requestKey.startsWith(AREA_CLONE_KEY_PREFIX) && requestKey.length > AREA_CLONE_KEY_PREFIX.length;
  return requestKey === areaRevertKey((payload as AreaRevertPayload).of);
}

/**
 * 문서 전체 편집 막기(D-186 ① — api가 DB 커밋 전에 걸고, 그 area_* 묶음 커밋이 푼다. 실패면 api가 on false로 푼다. 기한 COLLAB_MOVE_HOLD_MS).
 * 경로 POST {COLLAB_RPC_PREFIX}/area-docs/holds · 본문 AreaHoldRequest · 응답 200 { held: 문서 수 }. key = 묶음 요청 키(area_move: · area_relink: · area_clone:).
 */
export interface AreaHoldRequest { key: string; on: boolean; docs: Array<{ areaId: string; ver: number }> }
export const areaHoldPath = (prefix: string): string => `${prefix}/area-docs/holds`;
export const AREA_HOLD_DOCS_MAX = 2;
/**
 * (수정 1 TP6303-05) 영역 작업본 막기 기한(ms) — 메모리 막기라 api가 멈추면 이 시간 뒤 저절로 풀린다. 이동 막기(COLLAB_MOVE_HOLD_MS 60초)보다 길게:
 * api 복구(recoverAreaDocs)는 AREA_DOC_RECOVER_AGE_SEC(120초)보다 오래된 대기만 다시 보내므로, 막기가 그보다 먼저 풀리면 복구 전에 편집이 끼어든다.
 * 복구는 보내기 전에 막기를 다시 건다(기한 새로). 기한이 지나 끼어든 편집은 보상 · 되돌림이 순번 대조로 지키고(TP6303-01) 지우지 않는다.
 */
export const AREA_HOLD_TTL_MS = 15 * 60_000;
export function parseAreaHoldRequest(v: unknown): AreaHoldRequest | null {
  const o = obj(v);
  if (!o || !onlyKeys(o, ['key', 'on', 'docs']) || !str(o.key, 300) || !areaRevertTargetOk(o.key) || typeof o.on !== 'boolean') return null;
  if (!Array.isArray(o.docs) || o.docs.length > AREA_HOLD_DOCS_MAX) return null;
  const docs: AreaHoldRequest['docs'] = [];
  for (const d of o.docs) {
    const x = obj(d);
    if (!x || !onlyKeys(x, ['areaId', 'ver']) || !uuid(x.areaId) || typeof x.ver !== 'number' || !Number.isInteger(x.ver) || x.ver <= 0) return null;
    docs.push({ areaId: x.areaId, ver: x.ver });
  }
  return { key: o.key, on: o.on, docs };
}

/**
 * 영역 상태 바뀜 알림(T-P6-407 · D-194 ② — 사용 중지 · 삭제 · 되살리기 · 다시 사용이 커밋된 뒤 api가 보낸다).
 * 경로 POST {COLLAB_RPC_PREFIX}/area-docs/state · 본문 AreaStateRequest · 응답 200 { docs: 다시 판정한 열린 문서 수 }.
 * collab은 그 영역의 열린 문서를 DB(영역 행)로 다시 읽어 조회 전용을 켜거나 끈다 — 본문은 알림일 뿐, 상태의 근거는 DB다.
 */
export interface AreaStateRequest { areaId: string }
export interface AreaStateReply { docs: number }
export const areaStatePath = (prefix: string): string => `${prefix}/area-docs/state`;
export function parseAreaStateRequest(v: unknown): AreaStateRequest | null {
  const o = obj(v);
  if (!o || !onlyKeys(o, ['areaId']) || !uuid(o.areaId)) return null;
  return { areaId: o.areaId };
}
export function parseAreaStateReply(v: unknown): AreaStateReply | null {
  const o = obj(v);
  if (!o || typeof o.docs !== 'number' || !Number.isInteger(o.docs) || o.docs < 0) return null;
  return { docs: o.docs };
}

/* ---------- 문서 변경 ---------- */

const refOf = (e: YMap): EntityRef | null => {
  const r = e.get('ref') as EntityRef | null | undefined;
  return r && typeof r === 'object' ? { ...r } : null;
};
const nOrNull = (v: unknown): number | null => (typeof v === 'number' ? v : null);

/** 속성 칸 바꾸기(살아 있는 보통 엔터티의 살아 있는 속성만) — 바뀌었으면 변경 전 값 */
function retypeOne(w: Y.Doc, x: AreaRetypeItem): AreaRetypeItem | null {
  const e = entitiesMap(w).get(x.entityId);
  if (!isLive(e) || refOf(e)) return null;
  const a = attrsOf(w, x.entityId)?.get(x.attrId);
  if (!isLive(a)) return null;
  const was: AreaRetypeItem = { entityId: x.entityId, attrId: x.attrId, type: String(a.get('type') ?? ''), len: nOrNull(a.get('len')), scale: nOrNull(a.get('scale')) };
  if (was.type === x.type && was.len === x.len && was.scale === x.scale) return null;
  if (was.type !== x.type) a.set('type', x.type);
  if (was.len !== x.len) a.set('len', x.len);
  if (was.scale !== x.scale) a.set('scale', x.scale);
  return was; // type '' = 칸이 없었음(되돌림이 칸을 지운다)
}

export interface AreaRetypeResult {
  converted: number; relinked: number;
  /** 변경 전 값 — 감사 after.undo로 남겨 area_revert가 쓴다 */
  undo: AreaDocUndo;
  /** 쓰기 검증 선택(참조 다시 잇기 = refRepoint) */
  validate: ValidateOptions;
}

/**
 * 옮기기 · 다시 잇기 — 타입 바꾸기(없는 · 지운 · 참조 사본 속성, 이미 같은 값은 세지 않음) + 참조 다시 잇기(같은 id, 판 없음). 바뀐 것이 없으면 갱신 없음.
 */
export function applyAreaRetype(doc: Y.Doc, p: AreaRetypePayload, origin?: unknown): AreaRetypeResult {
  const undo: AreaDocUndo = { attrs: [], refs: [] };
  const repoint: Array<{ from: { area: string; id: string }; to: { area: string; id: string } }> = [];
  const to = new Map(p.relink.map((r) => [r.from, r.to]));
  // 바꿀 것이 있는지 먼저 본다(없으면 사본 · 갱신을 만들지 않는다)
  const needRetype = p.retype.some((x) => {
    const e = entitiesMap(doc).get(x.entityId), a = attrsOf(doc, x.entityId)?.get(x.attrId);
    return isLive(e) && !refOf(e) && isLive(a) && ((a.get('type') ?? null) !== x.type || nOrNull(a.get('len')) !== x.len || nOrNull(a.get('scale')) !== x.scale);
  });
  const needRelink = [...entitiesMap(doc).values()].some((e) => isLive(e) && to.has(refOf(e)?.area ?? ''));
  if (!needRetype && !needRelink) return { converted: 0, relinked: 0, undo, validate: {} };
  transactAtomic(doc, (w) => {
    for (const x of p.retype) { const was = retypeOne(w, x); if (was) undo.attrs.push(was); }
    const ids = [...entitiesMap(w).keys()].sort();
    for (const id of ids) {
      const e = entitiesMap(w).get(id)!;
      const r = isLive(e) ? refOf(e) : null;
      const t = r ? to.get(r.area) : undefined;
      if (!r || !t) continue;
      undo.refs.push({ entityId: id, ref: r });
      e.set('ref', { area: t, id: r.id });
      repoint.push({ from: { area: r.area, id: r.id }, to: { area: t, id: r.id } });
    }
  }, origin);
  return { converted: undo.attrs.length, relinked: undo.refs.length, undo, validate: repoint.length ? { refRepoint: repoint } : {} };
}

/** 되돌림(area_revert — 옮기기) — 변경 전 값 복원. restored = 실제로 되돌린 속성 · 참조 수 */
export function applyAreaUndo(doc: Y.Doc, undo: AreaDocUndo, origin?: unknown): { restored: number; validate: ValidateOptions } {
  const revert: Array<{ id: string; ref: EntityRef }> = [];
  let n = 0;
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const needs = undo.attrs.some((x) => { const a = attrsOf(doc, x.entityId)?.get(x.attrId); return isLive(a) && ((a.get('type') ?? '') !== x.type || nOrNull(a.get('len')) !== x.len || nOrNull(a.get('scale')) !== x.scale); })
    || undo.refs.some((x) => { const e = entitiesMap(doc).get(x.entityId); return isLive(e) && !same(refOf(e), x.ref); });
  if (!needs) return { restored: 0, validate: {} };
  transactAtomic(doc, (w) => {
    for (const x of undo.attrs) {
      const a = attrsOf(w, x.entityId)?.get(x.attrId);
      if (!isLive(a) || !isLive(entitiesMap(w).get(x.entityId))) continue;
      let ch = false;
      if ((a.get('type') ?? '') !== x.type) { if (x.type === '') a.delete('type'); else a.set('type', x.type); ch = true; }
      if (nOrNull(a.get('len')) !== x.len) { a.set('len', x.len); ch = true; }
      if (nOrNull(a.get('scale')) !== x.scale) { a.set('scale', x.scale); ch = true; }
      if (ch) n += 1;
    }
    for (const x of undo.refs) {
      const e = entitiesMap(w).get(x.entityId);
      if (!isLive(e) || same(refOf(e), x.ref)) continue;
      e.set('ref', { ...x.ref });
      revert.push({ id: x.entityId, ref: { ...x.ref } });
      n += 1;
    }
  }, origin);
  return { restored: n, validate: revert.length ? { refRevert: revert } : {} };
}

/** 문서에 항목이 하나도 없나(지운 항목 포함 — 복제 대상은 처음 만든 그대로여야 한다) */
export function isAreaDocEmpty(doc: Y.Doc): boolean {
  return entitiesMap(doc).size === 0 && relationsMap(doc).size === 0 && viewsMap(doc).size === 0 && memosMap(doc).size === 0;
}

export type AreaCloneResult = { ok: true; converted: number; relinked: number; dropped: number; copied: number } | { ok: false; reason: 'not_empty' };

/**
 * 복제 — src의 살아 있는 내용(같은 id)을 빈 target에 복사. retype · relink는 복사본에 적용(원본 그대로), dropRefsTo 영역 참조 엔터티는 빼고
 * 그 엔터티에 닿는 관계 · 보기 자리 · 숨긴 관계 · 서브타입 자식 칸도 뺀다. 대상 메타(시스템 · 영역 · 판) · 물리 반영 기준은 복사하지 않는다.
 * copied = 복사한 엔터티 수. 대상이 비어 있지 않으면 not_empty(문서 그대로).
 */
export function applyAreaClone(target: Y.Doc, src: Y.Doc, p: Omit<AreaClonePayload, 'from'>, origin?: unknown): AreaCloneResult {
  if (!isAreaDocEmpty(target)) return { ok: false, reason: 'not_empty' };
  const s = toSnapshot(src);
  const drop = new Set(p.dropRefsTo);
  const to = new Map(p.relink.map((r) => [r.from, r.to]));
  const gone = new Set(s.entities.filter((e) => e.ref && drop.has(e.ref.area)).map((e) => e.id));
  const ents = s.entities.filter((e) => !gone.has(e.id));
  const live = new Set(ents.map((e) => e.id));
  const rels = s.relations.filter((r) => live.has(r.from) && live.has(r.to));
  const relIds = new Set(rels.map((r) => r.id));
  let converted = 0, relinked = 0;
  const want = new Map(p.retype.map((x) => [`${x.entityId}\u0000${x.attrId}`, x]));
  // (수정 1 TP6303-06) 공통 엔터티 라이브러리 등록(lib)은 복제본에 따라가지 않는다 — D-169 ②: 공통 엔터티 = 원본 영역 확정본의 lib 표시,
  // 등록은 그 영역에서 lib_flag 묶음(model.edit · 감사)으로만. 복제본은 새 영역의 v1 작업본이라 등록 표시를 실으면 같은 공통 엔터티가 둘이 되고
  // 쓰기 검증(lib-modified)도 거절한다. 필요하면 복제본 확정 뒤 그 영역에서 다시 등록한다.
  const entities = ents.map(({ lib: _lib, ...e }) => {
    let ref = e.ref;
    if (ref && to.has(ref.area)) { ref = { area: to.get(ref.area)!, id: ref.id }; relinked += 1; }
    const attrs = e.ref ? e.attrs : e.attrs.map((a) => {
      const x = want.get(`${e.id}\u0000${a.id}`);
      if (!x || (a.type === x.type && a.len === x.len && a.scale === x.scale)) return a;
      converted += 1;
      return { ...a, type: x.type, len: x.len, scale: x.scale };
    });
    const sub = e.sub ? { ...e.sub, kids: e.sub.kids.filter((k) => live.has(k)) } : undefined;
    return { ...e, ref, attrs, ...(sub ? { sub } : {}) };
  });
  const views = s.views.map((v) => {
    const hide = (v.hide ?? []).filter((h) => relIds.has(h));
    const { hide: _h, ...rest } = v;
    return { ...rest, pos: v.pos.filter((x) => live.has(x.entity)), ...(hide.length ? { hide } : {}) };
  });
  const meta = readMeta(target);
  const sv = metaMap(target).get('schemaVer');
  const snap: Snapshot = { schemaVer: typeof sv === 'number' ? sv : s.schemaVer, meta, entities, relations: rels, views, memos: s.memos };
  // 스냅샷 → 문서 규칙(fromSnapshot — 순서 칸 · 보안 칸 처리)을 그대로 쓰고, 네 항목 맵만 대상에 옮긴다(대상 메타 칸은 건드리지 않음)
  const built = fromSnapshot(snap);
  try {
    transactAtomic(target, (w) => {
      for (const name of ['entities', 'relations', 'views', 'memos'] as const) {
        const into = w.getMap(name) as Y.Map<YMap>;
        (built.getMap(name) as Y.Map<YMap>).forEach((m, id) => { into.set(id, m.clone() as YMap); });
      }
    }, origin);
  } finally {
    built.destroy();
  }
  return { ok: true, converted, relinked, dropped: gone.size, copied: entities.length };
}

/** 비우기(area_revert — 복제) — 모든 항목을 문서에서 뺀다(메타는 그대로). 돌려준 값 = 뺀 항목 수 */
export function clearAreaDoc(doc: Y.Doc, origin?: unknown): number {
  const n = entitiesMap(doc).size + relationsMap(doc).size + viewsMap(doc).size + memosMap(doc).size;
  if (!n) return 0;
  transactAtomic(doc, (w) => {
    for (const m of [entitiesMap(w), relationsMap(w), viewsMap(w), memosMap(w)]) for (const k of [...m.keys()]) m.delete(k);
  }, origin);
  return n;
}
