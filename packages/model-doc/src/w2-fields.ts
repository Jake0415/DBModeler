// W2 엔터티 칸 쓰기(T-P5-403 — 계약 @neodb/domain model-w2 머리 주석 · 33-w2-mockup §3 · §4).
// 칸: cls 분류(이미 있음 — 여기서는 K · M · A를 고르면 단계도 함께) · lv 단계 · ty 유형(normal 저장 안 함) · sub 서브타입 정의(phys one 저장 안 함) · lib 라이브러리 등록(true만).
// 모든 쓰기는 transactAtomic 한 번(갱신 하나 = 실행 취소 한 번) — 형식이 틀리면 던지고 문서는 그대로. 값이 같으면 쓰지 않는다(false).
// 서브타입의 전략 전제 · 하위 목록 검사(rules subtypeSaveBlock)는 collab 쓰기 검증이 한다 — model-doc은 @neodb/rules에 의존하지 않는다.
import * as Y from 'yjs';
import { ENTITY_CLASS_INFO, isEntityClass, isEntityLevel, type EntityClass, type EntityLevel, type EntityType, type SubtypeDef, type SubtypeKind } from '@neodb/domain';
import { entitiesMap, type YMap } from './doc.js';
import { transactAtomic } from './atomic.js';
import { lvValue, subValue, tyValue } from './mark-values.js';
import { canonicalize, isLive } from './snapshot.js';
import type { LiveItems } from './schema.js';

function liveEntity(w: Y.Doc, id: string): YMap {
  const e = entitiesMap(w).get(id);
  if (!isLive(e)) throw new Error(`엔터티 ${id}가 없습니다`);
  return e;
}
const isRef = (e: YMap): boolean => { const r = e.get('ref'); return !!r && typeof r === 'object'; };
/** 칸 하나 쓰기 — undefined면 칸을 지운다. 바뀌었나(객체 값은 내용으로 비교) */
function setKey(e: YMap, k: string, v: unknown): boolean {
  if (v === undefined) { if (!e.has(k)) return false; e.delete(k); return true; }
  const cur = e.get(k);
  if (cur === v || (typeof v === 'object' && cur !== undefined && canonicalize(cur) === canonicalize(v))) return false;
  e.set(k, v);
  return true;
}
const levelOf = (e: YMap): EntityLevel | null => {
  const lv = e.get('lv'), cls = e.get('cls');
  return isEntityLevel(lv) ? lv : isEntityClass(cls) ? ENTITY_CLASS_INFO[cls].level : null;
};

/**
 * 분류 바꾸기(목업 w2SetClass · rules setEntityClass와 같은 규칙) — K · M · A면 단계를 그 분류의 단계로 함께 저장한다.
 * 빈 값 · null이면 분류만 지우고 단계는 저장된 값 그대로. levelChanged = 보이는 단계가 바뀌었으면 새 단계(토스트 ‘단계를 … 맞췄습니다’).
 */
export function setEntityClassLevel(doc: Y.Doc, id: string, cls: EntityClass | '' | null, origin?: unknown): { changed: boolean; levelChanged: EntityLevel | null } {
  if (cls !== '' && cls !== null && !isEntityClass(cls)) throw new Error(`분류는 K · M · A여야 합니다: ${String(cls)}`);
  return transactAtomic(doc, (w) => {
    const e = liveEntity(w, id);
    const was = levelOf(e);
    if (!cls) return { changed: setKey(e, 'cls', undefined), levelChanged: null };
    const lv = ENTITY_CLASS_INFO[cls].level;
    const a = setKey(e, 'cls', cls), b = setKey(e, 'lv', lv);
    return { changed: a || b, levelChanged: lv !== was ? lv : null };
  }, origin);
}

/** 단계 직접 정하기 — null이면 칸을 지운다(분류가 정한 단계로) */
export function setEntityLevel(doc: Y.Doc, id: string, lv: EntityLevel | null, origin?: unknown): boolean {
  const v = lvValue(lv);
  return transactAtomic(doc, (w) => setKey(liveEntity(w, id), 'lv', v), origin);
}

/** 유형 — normal · null이면 칸을 지운다(저장 안 함) */
export function setEntityType(doc: Y.Doc, id: string, ty: EntityType | null, origin?: unknown): boolean {
  const v = tyValue(ty);
  return transactAtomic(doc, (w) => setKey(liveEntity(w, id), 'ty', v), origin);
}

/**
 * 서브타입 정의 — 칸 하나로 통째(반쪽 정의가 남지 않게). 정규형으로 저장(phys one 뗌 · 같은 id 한 번), null이면 칸을 지운다.
 * 참조 엔터티에는 둘 수 없다(원본 영역에서 정한다).
 */
export function setEntitySubtype(doc: Y.Doc, id: string, def: SubtypeDef | null, origin?: unknown): boolean {
  const v = subValue(def);
  return transactAtomic(doc, (w) => {
    const e = liveEntity(w, id);
    if (v && isRef(e)) throw new Error('참조 엔터티에는 서브타입을 정할 수 없습니다 — 원본 영역에서 정하세요');
    return setKey(e, 'sub', v);
  }, origin);
}

/** 공통 엔터티 라이브러리 등록 · 해제 — true만 저장, false면 칸을 지운다. 참조 엔터티는 등록할 수 없다 */
export function setEntityLib(doc: Y.Doc, id: string, on: boolean, origin?: unknown): boolean {
  if (typeof on !== 'boolean') throw new Error('lib는 참 · 거짓이어야 합니다');
  return transactAtomic(doc, (w) => {
    const e = liveEntity(w, id);
    if (on && isRef(e)) throw new Error('참조 엔터티는 공통 엔터티 라이브러리에 등록할 수 없습니다');
    return setKey(e, 'lib', on ? true : undefined);
  }, origin);
}

/**
 * lib_flag 묶음 적용(T-P5-403 · D-169 §7 — collab 처리기가 작업용 사본에서 부른다) — 없거나 지운 엔터티면 deleted, 참조 엔터티면 ref(문서 그대로).
 * changed = 칸이 실제로 바뀌었나(이미 같은 값이면 false — 갱신 없음).
 */
export function applyLibFlag(doc: Y.Doc, entityId: string, lib: boolean, origin?: unknown): { ok: true; changed: boolean } | { ok: false; reason: 'deleted' | 'ref' } {
  const e = entitiesMap(doc).get(entityId);
  if (!isLive(e)) return { ok: false, reason: 'deleted' };
  if (isRef(e)) return { ok: false, reason: 'ref' };
  return { ok: true, changed: setEntityLib(doc, entityId, lib, origin) };
}

/** 모델 트리 서브타입 묶음(F-1232 · F-1245 — BH-_shell-089) — 슈퍼타입마다 살아 있는 서브타입 id(고른 순서). 화면 묶음은 405 */
export interface SubtypeGroup { sup: string; kind: SubtypeKind; kids: string[] }
export function subtypeGroups(items: Pick<LiveItems, 'entities'>): SubtypeGroup[] {
  const live = new Set(items.entities.map((e) => e.id));
  return items.entities.filter((e) => e.sub).map((e) => ({ sup: e.id, kind: e.sub!.kind, kids: e.sub!.kids.filter((k) => live.has(k) && k !== e.id) }));
}
