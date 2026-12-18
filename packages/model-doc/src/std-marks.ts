// T-P2-602m 표준 표시 · 빈 계약 칸 쓰기 함수(406 화면 · 504 적용) + 판정 입력 변환 toDdlExtra(602 확정 신청 검증 → rules stdJudge · ddl).
// 쓰기는 모두 한 doc.transact — 바깥 트랜잭션이 있으면 그 안에 합쳐진다. 값을 먼저 검사하고(던지면 문서는 그대로) 그다음 쓴다.
// 칸 규칙: 객체에 키가 없으면 그 칸은 그대로, 키가 있고 값이 null · undefined · 빈 문자열 · 빈 목록이면 칸을 지운다(스냅샷에서 빠짐).
import * as Y from 'yjs';
import { entitiesMap, relationsMap, type YMap } from './doc.js';
import { flagValue, isTermSig, ixValue, sigValue, stdValue, strValue, uksValue } from './mark-values.js';
import { isLive } from './snapshot.js';
import { newId, type DocStdStatus, type EntitySnap, type IndexSnap, type RelationSnap, type TermSig } from './schema.js';

/** cand 후보 연결 · naReason 비대상 사유(T-P2-503c) — cand는 true만 칸을 쓰고 false · null이면 지운다 */
export interface AttrStdMarks {
  s?: DocStdStatus | null; reqDoc?: string | null; exReason?: string | null; term?: string | null; cand?: boolean | null; naReason?: string | null;
  /** T-P3-012 연결 당시 참조 서명(MD-50) — 용어를 연결할 때 term과 함께, 연결을 풀 때 null */
  sig?: TermSig | null;
}
/** ex 엔터티 표준 예외 · exReason 예외 사유(T-P2-503c) — ex는 true만 칸을 쓰고 false · null이면 지운다 */
export interface EntityStdMarks {
  reqDoc?: string | null; term?: string | null; ex?: boolean | null; exReason?: string | null;
  /** T-P3-012 — sig 엔터티 용어 연결 당시 참조 서명 · cls 엔터티 분류(목업 e.c) */
  sig?: TermSig | null; cls?: string | null;
}
export interface EntityKeyMarks { ix?: readonly IndexSnap[] | null; uks?: ReadonlyArray<readonly string[]> | null }
export interface RelationMarks { xg?: string | null; noFk?: string | null }

const has = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);

function liveEntity(doc: Y.Doc, id: string): YMap {
  const e = entitiesMap(doc).get(id);
  if (!isLive(e)) throw new Error(`엔터티 ${id}가 없거나 지웠습니다`);
  return e;
}

/** 정리된 값들을 한 트랜잭션에 쓴다 — undefined면 칸을 지운다 */
function write(doc: Y.Doc, targets: readonly YMap[], vals: ReadonlyArray<[string, unknown]>): void {
  doc.transact(() => {
    for (const m of targets) {
      for (const [k, v] of vals) {
        if (v === undefined) { if (m.has(k)) m.delete(k); } else m.set(k, v);
      }
    }
  });
}

/** 속성 표준 표시 — s 표준 상태 · reqDoc 연결한 용어 신청 문서 · exReason 예외 사유 · term 표준 용어 id · cand 후보 연결 · naReason 비대상 사유 */
export function setAttrStd(doc: Y.Doc, entityId: string, attrId: string, marks: AttrStdMarks): void {
  const attrs = liveEntity(doc, entityId).get('attrs');
  const a = attrs instanceof Y.Map ? (attrs as Y.Map<unknown>).get(attrId) : undefined;
  if (!isLive(a)) throw new Error(`속성 ${attrId}가 엔터티 ${entityId}에 없거나 지웠습니다`);
  const vals: [string, unknown][] = [];
  if (has(marks, 's')) vals.push(['s', stdValue(marks.s)]);
  for (const k of ['reqDoc', 'exReason', 'term', 'naReason'] as const) if (has(marks, k)) vals.push([k, strValue(marks[k], k)]);
  if (has(marks, 'cand')) vals.push(['cand', flagValue(marks.cand, 'cand')]);
  if (has(marks, 'sig')) vals.push(['sig', sigValue(marks.sig)]);
  write(doc, [a], vals);
}

/** 엔터티 표준 표시 — reqDoc 연결한 엔터티 용어 신청 문서 · term 엔터티 용어 id · ex 표준 예외 · exReason 예외 사유 */
export function setEntityStd(doc: Y.Doc, entityId: string, marks: EntityStdMarks): void {
  const e = liveEntity(doc, entityId);
  const vals: [string, unknown][] = [];
  for (const k of ['reqDoc', 'term', 'exReason', 'cls'] as const) if (has(marks, k)) vals.push([k, strValue(marks[k], k)]);
  if (has(marks, 'ex')) vals.push(['ex', flagValue(marks.ex, 'ex')]);
  if (has(marks, 'sig')) vals.push(['sig', sigValue(marks.sig)]);
  write(doc, [e], vals);
}

/** 엔터티 키 — ix 직접 추가 인덱스(목록 통째로) · uks UK 열 묶음(목록 통째로). 열은 속성 id */
export function setEntityKeys(doc: Y.Doc, entityId: string, marks: EntityKeyMarks): void {
  const e = liveEntity(doc, entityId);
  const vals: [string, unknown][] = [];
  if (has(marks, 'ix')) vals.push(['ix', ixValue(marks.ix)]);
  if (has(marks, 'uks')) vals.push(['uks', uksValue(marks.uks)]);
  write(doc, [e], vals);
}

/** 관계 칸 — 여러 관계에 같은 값을 한 갱신으로(배타 묶기: 두 관계에 같은 xg · 해제: xg null). xg 배타 묶음 id · noFk FK 제외 사유 */
export function setRelationMarks(doc: Y.Doc, relationIds: string | readonly string[], marks: RelationMarks): void {
  const ids = typeof relationIds === 'string' ? [relationIds] : relationIds;
  const rels = ids.map((id) => {
    const r = relationsMap(doc).get(id);
    if (!isLive(r)) throw new Error(`관계 ${id}가 없거나 지웠습니다`);
    return r;
  });
  const vals: [string, unknown][] = [];
  for (const k of ['xg', 'noFk'] as const) if (has(marks, k)) vals.push([k, strValue(marks[k], k)]);
  write(doc, rels, vals);
}

/**
 * 배타 관계 묶기(T-P3-012 F-451 — 목업 r.xg, BH-model-092 · 187 · 208 ~ 210) — 관계 2개 이상에 새 묶음 id를 한 갱신으로. 돌려준 값 = 묶음 id.
 * 같은 부모 · 자식 같은 표준 판단은 막지 않는다(§13.1 — 쓰기 검증은 구조만).
 */
export function setExclusive(doc: Y.Doc, relationIds: readonly string[], xg: string = newId()): string {
  const ids = [...new Set(relationIds)];
  if (ids.length < 2) throw new Error('배타 관계는 관계 2개 이상이어야 합니다');
  setRelationMarks(doc, ids, { xg });
  return xg;
}

/** 배타 묶음 풀기 — 그 묶음 id를 가진 살아 있는 관계 모두의 xg를 지운다. 돌려준 값 = 푼 관계 id */
export function clearExclusive(doc: Y.Doc, xg: string): string[] {
  const ids: string[] = [];
  relationsMap(doc).forEach((r, id) => { if (isLive(r) && r.get('xg') === xg) ids.push(id); });
  if (ids.length) setRelationMarks(doc, ids, { xg: null });
  return ids.sort();
}

/**
 * 판정 입력 — @neodb/rules DdlExtra와 구조가 같은 모양(rules 타입을 가져오지 않는다 — model-doc은 @neodb/*에 의존하지 않음).
 * attrs[속성 id] = { def(← defaultValue) · s · exReason · reqDoc · term · domain(← dom) · cand · naReason · sig } · entities[엔터티 id] = { uks · reqDoc · term · ex · exReason · sig } · relations[관계 id] = { noFk }.
 * domain · cand · naReason · ex · exReason(T-P2-503c)은 rules alignItemNow(표준 맞추기 비교 · 503 bulk)가 extra에서 읽는다.
 * 값이 하나도 없는 항목 · 묶음은 생략한다.
 * 속성 id는 엔터티 안에서만 고유하다(문서 검증) — 두 엔터티 이상에 같은 속성 id가 있으면 attrs[id]가 어느 속성 것인지 알 수 없으므로
 * 그 id의 표준 표시(s · exReason · reqDoc · term · domain · cand · naReason)는 넣지 않는다(TP2602s-04 · D-057 — 다른 엔터티 표시가 섞이지 않게, 표시 없이 이름으로 판정).
 * 기본값(def)도 같다 — 다른 엔터티 컬럼에 나가지 않게 빼고, rules ddl()이 속성 자신의 defaultValue를 읽는다(TP2602s-R1-03 · T-P3-014b R1-02).
 * 사전(attrs · entities · relations)은 프로토타입 없는 객체다(F-561 — `__proto__` · `constructor` 같은 id도 제 칸이 되고, 없는 id를 읽으면 undefined).
 */
export interface DocDdlExtra {
  /** sig(T-P6-302b · D-188) — 연결 당시 참조 서명(사본). 서명 없는 옛 연결은 칸 없음 */
  attrs?: Record<string, { def?: string; s?: DocStdStatus; exReason?: string; reqDoc?: string; term?: string; domain?: string; cand?: true; naReason?: string; sig?: TermSig }>;
  entities?: Record<string, { uks?: string[][]; reqDoc?: string; term?: string; ex?: true; exReason?: string; sig?: TermSig }>;
  relations?: Record<string, { noFk?: string }>;
}

/** 정의된 칸만 남긴 객체 — 비면 null */
function pick<T extends object>(o: T): T | null {
  const out = {} as T;
  let n = 0;
  for (const [k, v] of Object.entries(o)) if (v !== undefined) { (out as Record<string, unknown>)[k] = v; n++; }
  return n ? out : null;
}

/** 서명 사본 — 형식이 틀린 값(손댄 문서)은 칸 없음으로(읽기에서 던지지 않는다) */
const sigCopy = (v: unknown): TermSig | undefined => (isTermSig(v) ? sigValue(v) : undefined);

/** 스냅샷(또는 liveItems) → DdlExtra 모양. 602(BE)가 stdJudge · ddl 입력 model.extra로 넣는다 */
export function toDdlExtra(snap: { entities: readonly EntitySnap[]; relations: readonly RelationSnap[] }): DocDdlExtra {
  const dict = <V>(): Record<string, V> => Object.create(null) as Record<string, V>;
  const attrs: NonNullable<DocDdlExtra['attrs']> = dict();
  const entities: NonNullable<DocDdlExtra['entities']> = dict();
  const relations: NonNullable<DocDdlExtra['relations']> = dict();
  const seen = new Set<string>(), dup = new Set<string>();
  for (const e of snap.entities) for (const a of e.attrs) (seen.has(a.id) ? dup : seen).add(a.id);
  for (const e of snap.entities) {
    const em = pick({ uks: e.uks?.map((g) => [...g]), reqDoc: e.reqDoc, term: e.term, ex: e.ex, exReason: e.exReason, sig: sigCopy(e.sig) });
    if (em) entities[e.id] = em;
    for (const a of e.attrs) {
      if (dup.has(a.id)) continue;
      const am = pick({ def: a.defaultValue, s: a.s, exReason: a.exReason, reqDoc: a.reqDoc, term: a.term, domain: a.dom ?? undefined, cand: a.cand, naReason: a.naReason, sig: sigCopy(a.sig) });
      if (am) attrs[a.id] = am;
    }
  }
  for (const r of snap.relations) {
    const rm = pick({ noFk: r.noFk });
    if (rm) relations[r.id] = rm;
  }
  const out: DocDdlExtra = {};
  if (Object.keys(attrs).length) out.attrs = attrs;
  if (Object.keys(entities).length) out.entities = entities;
  if (Object.keys(relations).length) out.relations = relations;
  return out;
}
