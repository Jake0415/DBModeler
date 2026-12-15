// 참조 사본 원본 새 판 갱신(T-P3-012 · F-757 — BH-model-249 [원본 v<m>로 갱신]).
// 참조 사본은 손편집할 수 없다(validate ‘ref-modified’). 허용하는 고침은 하나 — 원본의 새 확정판 내용으로 통째 바꾸고 EntityRef.ver를 올리는 갱신.
// 쓰기 검증은 collab이 넘긴 근거(RefSource — 서버가 읽은 원본 확정본의 그 엔터티)와 갱신 뒤 사본 내용이 같을 때만 통과시킨다(validate.ts).
import * as Y from 'yjs';
import { attrsOf, entitiesMap, makeAttr, relationsMap, type YMap } from './doc.js';
import { transactAtomic } from './atomic.js';
import type { AttrSecurity, EntityLevel, EntityType } from '@neodb/domain';
import {
  codeIdValue, isAttrCodeId, isAttrSec, isFilledStr, isIndexList, isLvValue, isRefVer, isTyValue, isUkList, lvValue, secValue, strValue, tyValue,
} from './mark-values.js';
import { canonicalize, isLive, readEntity } from './snapshot.js';
import { newId, type AttrInput, type AttrSnap, type DelMark, type EntitySnap } from './schema.js';

/**
 * 참조 사본 칸(TP5403-03 · D-169 §3 ‘사본 = 확정본 엔터티 전체’) — 원본 읽기(refSourceFromSnapshot) · 복사(refreshRefCopy · importRefCopies) ·
 * 서버 대조(refContentPrint · validate)가 모두 이 두 목록을 쓴다. 원본 확정본 엔터티 칸 가운데 빼는 것은 원본 영역에 매인 칸뿐:
 * id · ref · imp · seq · xDiff(정체 · 가져오기 표시) · lib(원본 영역의 등록) · sub(하위 목록 = 원본 영역 엔터티 id — 참조 엔터티는 슈퍼타입이 될 수 없다) ·
 * term · sig · reqDoc · ex · exReason(원본 영역의 표준 판정 · 신청 상태), 속성의 term · sig · s · reqDoc · exReason · cand · naReason · fkCand · imp(같은 이유).
 * uks · ix는 속성 id 목록이라 원본 쪽은 속성 순번(0부터)으로 싣고, 사본에는 사본 속성 id로 바꿔 쓴다.
 */
export const REF_COPY_ENTITY_KEYS = ['name', 'phys', 'desc', 'cls', 'lv', 'ty', 'uks', 'ix'] as const;
export const REF_COPY_ATTR_KEYS = ['name', 'phys', 'type', 'len', 'scale', 'pk', 'nn', 'dom', 'desc', 'defaultValue', 'sec', 'codeId'] as const;

/** 원본 속성 — 사본으로 옮기는 칸(REF_COPY_ATTR_KEYS) */
export type RefSourceAttr = Pick<AttrSnap, 'name' | 'phys' | 'type' | 'len' | 'scale' | 'pk' | 'nn' | 'dom' | 'desc'> & { defaultValue?: string; sec?: AttrSecurity; codeId?: string };
/** 원본 엔터티 내용(REF_COPY_ENTITY_KEYS) — uks · ix의 열은 attrs 순번(0부터) */
export interface RefSourceEntity {
  name: string; phys: string; desc: string; attrs: readonly RefSourceAttr[];
  cls?: string; lv?: EntityLevel; ty?: Exclude<EntityType, 'normal'>; uks?: number[][]; ix?: Array<{ n: string; c: number[] }>;
}

/** 속성 id 목록 칸(uks · ix의 열) → 순번(목록에 없는 id는 뺀다 · 빈 묶음은 뺀다) */
const toIdx = (ids: readonly string[], at: ReadonlyMap<string, number>): number[] => ids.map((id) => at.get(id)).filter((i): i is number => i !== undefined);
/** 순번 → 속성 id(사본 쓰기) */
const toIds = (idx: readonly number[], ids: readonly string[]): string[] => idx.map((i) => ids[i]).filter((x): x is string => typeof x === 'string');

/**
 * 스냅샷 엔터티(원본 확정본 본문의 EntitySnap · 사본을 readEntity로 읽은 것) → 사본 칸 내용(REF_COPY_* 칸만, uks · ix는 순번으로).
 * 원본도 참조 사본이거나(제출본에 속성이 없음) 모양이 틀리면 null. 칸 값이 형식에 맞지 않으면 그 칸은 없는 것으로 본다(스냅샷 읽기와 같은 원칙).
 */
export function refSourceFromSnapshot(raw: unknown): RefSourceEntity | null {
  return raw && typeof raw === 'object' && !(raw as { ref?: unknown }).ref ? contentOf(raw) : null;
}
/** 엔터티 → 사본 칸 내용(ref 칸은 보지 않는다 — 사본 자신을 견줄 때도 쓴다) */
function contentOf(raw: unknown): RefSourceEntity | null {
  if (!raw || typeof raw !== 'object') return null;
  const e = raw as Record<string, unknown>;
  if (typeof e.name !== 'string' || !Array.isArray(e.attrs)) return null;
  const str = (v: unknown): string => (typeof v === 'string' ? v : '');
  const strOrNull = (v: unknown): string | null => (typeof v === 'string' ? v : null);
  const numOrNull = (v: unknown): number | null => (typeof v === 'number' ? v : null);
  const at = new Map<string, number>();
  const attrs = (e.attrs as unknown[]).map((x, i) => {
    const a = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
    if (typeof a.id === 'string') at.set(a.id, i);
    const out: RefSourceAttr = {
      name: str(a.name), phys: str(a.phys), type: strOrNull(a.type), len: numOrNull(a.len), scale: numOrNull(a.scale), pk: a.pk === true, nn: a.nn === true,
      dom: strOrNull(a.dom), desc: str(a.desc),
    };
    if (isFilledStr(a.defaultValue)) out.defaultValue = a.defaultValue;
    if (isAttrSec(a.sec) && secValue(a.sec)) out.sec = secValue(a.sec);
    if (isAttrCodeId(a.codeId)) out.codeId = a.codeId;
    return out;
  });
  const ent: RefSourceEntity = { name: e.name, phys: str(e.phys), desc: str(e.desc), attrs };
  if (isFilledStr(e.cls)) ent.cls = e.cls;
  if (isLvValue(e.lv)) ent.lv = e.lv;
  if (isTyValue(e.ty)) ent.ty = e.ty;
  if (isUkList(e.uks)) { const g = e.uks.map((x) => toIdx(x, at)).filter((x) => x.length > 0); if (g.length) ent.uks = g; }
  if (isIndexList(e.ix)) { const g = e.ix.map((x) => ({ n: x.n, c: toIdx(x.c, at) })).filter((x) => x.c.length > 0); if (g.length) ent.ix = g; }
  return ent;
}
/**
 * 원본 새 판 — area · id = EntityRef와 같은 원본, ver = 원본 확정본 판(1 이상 정수), entity = 그 판의 원본 엔터티.
 * 화면(015)은 갱신 함수에, collab(013)은 쓰기 검증 근거(validateUpdate opts.refSources)로 같은 모양을 넘긴다 — 서버가 원본 확정본에서 읽는다(014).
 */
export interface RefSource { area: string; id: string; ver: number; entity: RefSourceEntity }

/**
 * 참조 사본 내용 지문 — 쓰기 검증이 ‘갱신 뒤 사본 = 원본 새 판’을 비교하는 칸(REF_COPY_ENTITY_KEYS · REF_COPY_ATTR_KEYS 전부 — 속성 id · 순번 숫자는 빼고 배열 순서로,
 * uks · ix는 속성 순번으로). 칸이 없으면 null(빈 목록)로 본다.
 */
export function refContentPrint(e: RefSourceEntity): string {
  const out: Record<string, unknown> = {};
  for (const k of REF_COPY_ENTITY_KEYS) out[k] = (e as unknown as Record<string, unknown>)[k] ?? (k === 'uks' || k === 'ix' ? [] : k === 'desc' ? '' : null);
  out.attrs = e.attrs.map((a) => {
    const o: Record<string, unknown> = {};
    for (const k of REF_COPY_ATTR_KEYS) o[k] = (a as unknown as Record<string, unknown>)[k] ?? (k === 'pk' || k === 'nn' ? false : k === 'desc' ? '' : null);
    return o;
  });
  return canonicalize(out);
}

/**
 * (수정 2 TP5403-04 · D-170) 참조 사본 복원 근거 — 실제 이전 상태(체크포인트 · 확정본 시점)에 있던 참조 사본 하나의 원본 ref와 그때 내용.
 * 쓰기 검증(ValidateOptions.refRestore)은 이것과 같은 판 · 내용으로 돌아온 사본만 복원으로 받는다(일반 공동 편집에는 근거가 없다 — 판 내리기 거부).
 */
export interface RefRestore { entityId: string; area: string; id: string; ver: number; entity: RefSourceEntity }
/** 시점 상태의 엔터티 목록(Snapshot.entities — 지운 것은 이미 빠짐) → 참조 사본마다 복원 근거 */
export function refRestoreBasis(entities: readonly unknown[]): RefRestore[] {
  const out: RefRestore[] = [];
  for (const raw of entities) {
    const e = raw && typeof raw === 'object' ? (raw as { id?: unknown; ref?: { area?: unknown; id?: unknown; ver?: unknown } | null }) : null;
    const r = e?.ref;
    if (!e || typeof e.id !== 'string' || !r || typeof r.area !== 'string' || typeof r.id !== 'string' || !isRefVer(r.ver)) continue;
    const entity = contentOf(raw);
    if (entity) out.push({ entityId: e.id, area: r.area, id: r.id, ver: r.ver, entity });
  }
  return out;
}

/** 문서의 참조 사본 내용(REF_COPY_* 칸 — 살아 있는 속성 · 순번 순) */
export function refCopyContent(copy: YMap): RefSourceEntity {
  return contentOf(readEntity(copy))!;
}

/** 원본 판이 문서 사본에 허용되는 근거인가 — 같은 원본 · 같은 판 · 내용이 같음(validate가 부른다) */
export function refSourceMatches(copy: YMap, src: RefSource): boolean {
  const ref = copy.get('ref') as { area?: unknown; id?: unknown; ver?: unknown } | null | undefined;
  return !!ref && ref.area === src.area && ref.id === src.id && ref.ver === src.ver && refContentPrint(refCopyContent(copy)) === refContentPrint(src.entity);
}

/** 사본 엔터티 칸을 원본 내용으로(REF_COPY_ENTITY_KEYS — name · phys · desc 밖은 값이 없으면 칸을 지운다). ids = 원본 속성 순번 → 사본 속성 id */
function writeEntityKeys(ent: YMap, src: RefSourceEntity, ids: readonly string[]): void {
  const put = (k: string, v: unknown) => {
    if (v === undefined) { if (ent.has(k)) ent.delete(k); return; }
    if (canonicalize(ent.get(k) ?? null) !== canonicalize(v)) ent.set(k, v);
  };
  put('name', src.name);
  put('phys', src.phys);
  put('desc', src.desc);
  put('cls', strValue(src.cls ?? null, 'cls'));
  put('lv', lvValue(src.lv ?? null));
  put('ty', tyValue(src.ty ?? null));
  const uks = (src.uks ?? []).map((g) => toIds(g, ids)).filter((g) => g.length > 0);
  put('uks', uks.length ? uks : undefined);
  const ix = (src.ix ?? []).map((x) => ({ n: x.n, c: toIds(x.c, ids) })).filter((x) => x.c.length > 0);
  put('ix', ix.length ? ix : undefined);
}
/** 새 참조 사본 엔터티 칸(importRefCopies — addEntity 입력) */
export function refEntityInput(src: RefSourceEntity, ids: readonly string[]): { cls?: string; lv?: EntityLevel; ty?: Exclude<EntityType, 'normal'>; uks?: string[][]; ix?: Array<{ n: string; c: string[] }> } {
  const uks = (src.uks ?? []).map((g) => toIds(g, ids)).filter((g) => g.length > 0);
  const ix = (src.ix ?? []).map((x) => ({ n: x.n, c: toIds(x.c, ids) })).filter((x) => x.c.length > 0);
  return {
    ...(src.cls ? { cls: src.cls } : {}), ...(src.lv ? { lv: src.lv } : {}), ...(src.ty ? { ty: src.ty } : {}),
    ...(uks.length ? { uks } : {}), ...(ix.length ? { ix } : {}),
  };
}
/** 사본 속성 칸 값(REF_COPY_ATTR_KEYS — 선택 칸은 값이 없으면 undefined = 칸 없음) */
export function refAttrFields(s: RefSourceAttr): Record<(typeof REF_COPY_ATTR_KEYS)[number], unknown> {
  return {
    name: s.name, phys: s.phys, type: s.type ?? null, len: s.len ?? null, scale: s.scale ?? null,
    pk: s.pk === true, nn: s.nn === true, dom: s.dom ?? null, desc: s.desc ?? '',
    defaultValue: s.defaultValue ? s.defaultValue : undefined, sec: secValue(s.sec ?? null), codeId: codeIdValue(s.codeId ?? null),
  };
}

/**
 * 갱신 필요 판정(T-P5-403 · 라이브러리 참조 — LIBRARY_REF_COPY full, D-169 ③): 살아 있는 참조 사본마다 원본 최신 확정본 판(base — latest가 돌려줌,
 * 모르면 undefined → 판정 안 함)이 사본 판(ver — 없으면 0)보다 크면 ‘갱신 필요’. 엔터티 순서(liveItems 순) 그대로.
 * 화면(405 ‘갱신 필요’ 배지 · [원본 v<m>로 갱신])과 서버(404 libraryNotifyTargets 입력)가 같은 규칙을 쓴다.
 */
export interface RefRefreshNeed { entityId: string; area: string; id: string; ver: number; base: number }
export function refRefreshNeeds(items: { entities: readonly EntitySnap[] }, latest: (area: string, id: string) => number | undefined): RefRefreshNeed[] {
  const out: RefRefreshNeed[] = [];
  for (const e of items.entities) {
    if (!e.ref) continue;
    const base = latest(e.ref.area, e.ref.id);
    const ver = e.ref.ver ?? 0;
    if (isRefVer(base) && base > ver) out.push({ entityId: e.id, area: e.ref.area, id: e.ref.id, ver, base });
  }
  return out;
}

export type RefreshResult =
  | { ok: true; kept: string[]; made: string[]; removed: string[]; fkRemoved: number }
  /** not-found 없거나 지운 엔터티 · not-ref 참조 사본이 아님 · other-source 다른 원본 · not-newer 원본 판이 지금 판보다 높지 않음(이미 같은 판 — 목업 ‘이미 원본 v<m> 확정본과 같습니다’) · format 근거 형식 오류 */
  | { ok: false; reason: 'not-found' | 'not-ref' | 'other-source' | 'not-newer' | 'format' };

export interface RefreshOptions { by: string; at?: string; grp?: string; newId?: () => string }

const norm = (v: unknown): string => String(v ?? '').trim().toLowerCase();

/** 짝 짓기 입력 — 갱신 전 살아 있는 사본 속성(id · 이름 · 물리명 · 순번) */
export interface RefAttrKey { id: string; name: unknown; phys: unknown; ord: unknown }
/** 짝 짓기 결과 — pairs[i] = 원본 i번째 속성과 짝인 사본 속성 id(없으면 null — 새 속성), removed = 짝이 없는 사본 속성 id(지울 대상) */
export interface RefAttrMatch { pairs: (string | null)[]; removed: string[] }

/**
 * 원본 새 판 속성 ↔ 사본 속성 짝 짓기(갱신 함수와 쓰기 검증이 함께 쓰는 하나의 규칙 — TP3012-R1-01).
 * 사본 속성을 ord · id 순으로 두고, 원본 순서대로 남은 사본 속성 중 물리명이 같은 것 → 없으면 논리명이 같은 것(대소문자 · 앞뒤 공백 무시).
 */
export function matchRefAttrs(live: readonly RefAttrKey[], src: readonly Pick<RefSourceAttr, 'name' | 'phys'>[]): RefAttrMatch {
  const free = [...live].sort((x, y) => Number(x.ord ?? 0) - Number(y.ord ?? 0) || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  const pairs = src.map((s) => {
    const p = norm(s.phys), n = norm(s.name);
    let i = p ? free.findIndex((a) => norm(a.phys) === p) : -1;
    if (i < 0) i = free.findIndex((a) => norm(a.name) === n);
    return i < 0 ? null : free.splice(i, 1)[0]!.id;
  });
  return { pairs, removed: free.map((a) => a.id) };
}

/**
 * 참조 사본을 원본 새 판으로 통째 바꾼다(한 Y 트랜잭션 · 실패하면 문서 그대로).
 * - 엔터티 이름 · 물리명 · 설명 = 원본, ref.ver = 새 판.
 * - 속성: 원본 순서대로 사본 속성과 짝(물리명 → 논리명, 대소문자 · 앞뒤 공백 무시)을 지어 칸을 덮고 ord = 1, 2, …(사본 속성 id 유지 — FK 짝 보존).
 *   짝이 없는 원본 속성은 새 속성, 짝이 없는 사본 속성은 제자리 지움(같은 grp) + 그 속성을 가리키는 FK 짝을 관계에서 뺀다(끊어진 FK가 남지 않게).
 * 쓰기 검증은 collab이 같은 RefSource를 근거로 받을 때만 이 갱신을 통과시킨다(validateUpdate opts.refSources — 013).
 */
export function refreshRefCopy(doc: Y.Doc, entityId: string, src: RefSource, opts: RefreshOptions, origin?: unknown): RefreshResult {
  if (!src || !isRefVer(src.ver) || typeof src.area !== 'string' || typeof src.id !== 'string' || !src.entity || !Array.isArray(src.entity.attrs)) return { ok: false, reason: 'format' };
  const e = entitiesMap(doc).get(entityId);
  if (!isLive(e)) return { ok: false, reason: 'not-found' };
  const ref = e.get('ref') as { area?: unknown; id?: unknown; ver?: unknown } | null | undefined;
  if (!ref || typeof ref !== 'object') return { ok: false, reason: 'not-ref' };
  if (ref.area !== src.area || ref.id !== src.id) return { ok: false, reason: 'other-source' };
  if (isRefVer(ref.ver) && ref.ver >= src.ver) return { ok: false, reason: 'not-newer' };
  const mk = opts.newId ?? newId;
  return transactAtomic(doc, (w) => {
    const ent = entitiesMap(w).get(entityId)!;
    const attrs = attrsOf(w, entityId)!;
    const live = new Map<string, YMap>();
    attrs.forEach((a) => { if (isLive(a)) live.set(String(a.get('id')), a); });
    const match = matchRefAttrs([...live.values()].map((a) => ({ id: String(a.get('id')), name: a.get('name'), phys: a.get('phys'), ord: a.get('ord') })), src.entity.attrs);
    const kept: string[] = [], made: string[] = [], removed: string[] = [];
    ent.set('ref', { area: src.area, id: src.id, ver: src.ver });
    const ids: string[] = [];
    src.entity.attrs.forEach((s, i) => {
      const fields: Record<string, unknown> = { ...refAttrFields(s), ord: i + 1 };
      const pid = match.pairs[i];
      const a = pid != null ? live.get(pid) : undefined;
      if (a) {
        for (const [k, v] of Object.entries(fields)) {
          if (v === undefined) { if (a.has(k)) a.delete(k); } else if (canonicalize(a.get(k) ?? null) !== canonicalize(v)) a.set(k, v);
        }
        kept.push(String(a.get('id')));
        ids.push(String(a.get('id')));
      } else {
        const [id, m] = makeAttr({ id: mk(), ...(fields as Omit<AttrInput, 'id'>), defaultValue: (fields.defaultValue as string | undefined) ?? null }, i + 1);
        attrs.set(id, m);
        made.push(id);
        ids.push(id);
      }
    });
    writeEntityKeys(ent, src.entity, ids);
    const mark: DelMark = { at: opts.at ?? new Date().toISOString(), by: opts.by, grp: opts.grp ?? mk() };
    for (const rid of match.removed) { live.get(rid)!.set('del', mark); removed.push(rid); }
    let fkRemoved = 0;
    if (removed.length) {
      const gone = new Set(removed);
      relationsMap(w).forEach((r) => {
        const fk = r.get('fk');
        if (!isLive(r) || !(fk instanceof Y.Map)) return;
        const drop: string[] = [];
        (fk as Y.Map<unknown>).forEach((parent, child) => {
          if ((r.get('from') === entityId && gone.has(String(parent))) || (r.get('to') === entityId && gone.has(child))) drop.push(child);
        });
        for (const k of drop) { (fk as Y.Map<unknown>).delete(k); fkRemoved++; }
      });
    }
    return { ok: true as const, kept: kept.sort(), made, removed: removed.sort(), fkRemoved };
  }, origin);
}

/**
 * 여러 참조 사본을 한 번에 원본 새 판으로(T-P5-403 — 라이브러리 ‘갱신 필요’ 모두 갱신). 원래 문서에는 갱신 하나(같은 묶음 · 실행 취소 한 번)로 들어가고,
 * 지운 속성은 모두 같은 grp(opts.grp 또는 새 id — 되살리기 한 번). 사본마다 결과(실패한 사본은 건너뛰고 나머지는 반영).
 * 쓰기 검증은 사본마다 collab이 넘긴 근거(refSources)로 판정한다 — 근거가 빠진 사본이 하나라도 있으면 갱신 전체가 거부된다.
 */
export function refreshRefCopies(
  doc: Y.Doc, list: ReadonlyArray<{ entityId: string; src: RefSource }>, opts: RefreshOptions, origin?: unknown,
): Array<{ entityId: string } & RefreshResult> {
  const one = { ...opts, grp: opts.grp ?? (opts.newId ?? newId)() };
  return transactAtomic(doc, (w) => list.map((x) => ({ entityId: x.entityId, ...refreshRefCopy(w, x.entityId, x.src, one) })), origin);
}
