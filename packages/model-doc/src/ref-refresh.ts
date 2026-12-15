// 참조 사본 원본 새 판 갱신(T-P3-012 · F-757 — BH-model-249 [원본 v<m>로 갱신]).
// 참조 사본은 손편집할 수 없다(validate ‘ref-modified’). 허용하는 고침은 하나 — 원본의 새 확정판 내용으로 통째 바꾸고 EntityRef.ver를 올리는 갱신.
// 쓰기 검증은 collab이 넘긴 근거(RefSource — 서버가 읽은 원본 확정본의 그 엔터티)와 갱신 뒤 사본 내용이 같을 때만 통과시킨다(validate.ts).
import * as Y from 'yjs';
import { attrsOf, entitiesMap, makeAttr, relationsMap, type YMap } from './doc.js';
import { transactAtomic } from './atomic.js';
import { isRefVer } from './mark-values.js';
import { canonicalize, isLive, readEntity } from './snapshot.js';
import { newId, type AttrSnap, type DelMark, type EntitySnap } from './schema.js';

/** 원본 속성 — 사본으로 옮기는 칸(EntitySnap 속성이 그대로 들어간다) */
export type RefSourceAttr = Pick<AttrSnap, 'name' | 'phys' | 'type' | 'len' | 'scale' | 'pk' | 'nn' | 'dom' | 'desc'> & { defaultValue?: string };
/** 원본 엔터티 내용(원본 영역 확정본 스냅샷의 EntitySnap이 그대로 들어간다) */
export interface RefSourceEntity { name: string; phys: string; desc: string; attrs: readonly RefSourceAttr[] }
/**
 * 원본 새 판 — area · id = EntityRef와 같은 원본, ver = 원본 확정본 판(1 이상 정수), entity = 그 판의 원본 엔터티.
 * 화면(015)은 갱신 함수에, collab(013)은 쓰기 검증 근거(validateUpdate opts.refSources)로 같은 모양을 넘긴다 — 서버가 원본 확정본에서 읽는다(014).
 */
export interface RefSource { area: string; id: string; ver: number; entity: RefSourceEntity }

/**
 * 참조 사본 내용 지문 — 쓰기 검증이 ‘갱신 뒤 사본 = 원본 새 판’을 비교하는 칸만(속성 id · 순번 숫자는 빼고 배열 순서로).
 * 이름 · 물리명 · 설명 + 속성(이름 · 물리명 · 타입 · 길이 · 소수 · PK · 필수 · 도메인 · 설명 · 기본값).
 */
export function refContentPrint(e: RefSourceEntity): string {
  return canonicalize({
    name: e.name, phys: e.phys, desc: e.desc,
    attrs: e.attrs.map((a) => ({
      name: a.name, phys: a.phys, type: a.type ?? null, len: a.len ?? null, scale: a.scale ?? null,
      pk: a.pk === true, nn: a.nn === true, dom: a.dom ?? null, desc: a.desc ?? '', def: a.defaultValue ?? null,
    })),
  });
}

/** 원본 새 판이 문서 사본에 허용되는 근거인가 — 같은 원본 · 더 높은 판 · 내용이 같음(validate가 부른다) */
export function refSourceMatches(copy: YMap, src: RefSource): boolean {
  const ref = copy.get('ref') as { area?: unknown; id?: unknown; ver?: unknown } | null | undefined;
  return !!ref && ref.area === src.area && ref.id === src.id && ref.ver === src.ver && refContentPrint(readEntity(copy)) === refContentPrint(src.entity);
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
    ent.set('name', src.entity.name);
    ent.set('phys', src.entity.phys);
    ent.set('desc', src.entity.desc);
    ent.set('ref', { area: src.area, id: src.id, ver: src.ver });
    src.entity.attrs.forEach((s, i) => {
      const fields = {
        name: s.name, phys: s.phys, type: s.type ?? null, len: s.len ?? null, scale: s.scale ?? null,
        pk: s.pk === true, nn: s.nn === true, dom: s.dom ?? null, desc: s.desc ?? '', ord: i + 1,
      };
      const pid = match.pairs[i];
      const a = pid != null ? live.get(pid) : undefined;
      if (a) {
        for (const [k, v] of Object.entries(fields)) if (a.get(k) !== v) a.set(k, v);
        if (s.defaultValue) a.set('defaultValue', s.defaultValue); else if (a.has('defaultValue')) a.delete('defaultValue');
        kept.push(String(a.get('id')));
      } else {
        const [id, m] = makeAttr({ id: mk(), ...fields, defaultValue: s.defaultValue ?? null }, i + 1);
        attrs.set(id, m);
        made.push(id);
      }
    });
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
