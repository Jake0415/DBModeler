// 쓰기 검증(§13.1) — collab이 갱신을 적용하기 전에 부르는 순수 함수.
// 막는 것: 문서 구조 손상(형식 오류 · 필수 칸 없음 · 안정 id 없음) · 참조 무결성(지운 엔터티를 끝으로 가리키는 살아 있는 관계 ·
//          없는 속성을 가리키는 FK 짝). 중복 이름 · 미완성 FK · 표준 미준수는 막지 않는다(→ modelInvariants, 저장을 막지 않음).
// ‘거부’ = 반영 · 브로드캐스트 안 함 + 재동기화(§13.1). 유효한 갱신끼리 합쳐져 생긴 손상의 보정 트랜잭션은 collab(T-P2-403) 몫.
import * as Y from 'yjs';
import { REL_KINDS, TOP, isDocStdStatus } from './schema.js';
import { HIDE_PREFIX, isAttrCodeId, isAttrSec, isIndexList, isLvValue, isOrderNum, isPhysBasis, isRefVer, isSubValue, isTermSig, isTyValue, isUkList } from './mark-values.js';
import {
  REF_COPY_ATTR_KEYS, REF_COPY_ENTITY_KEYS, matchRefAttrs, refContentPrint, refCopyContent, refSourceMatches, type RefAttrKey, type RefRestore, type RefSource,
} from './ref-refresh.js';

/** lib-modified = 일반 편집이 공통 엔터티 라이브러리 등록(lib 칸)을 바꿈(TP5403-01 — 등록 · 해제는 lib_flag 묶음 · 승인된 되돌리기만) */
export type IssueCode = 'format' | 'missing-field' | 'missing-id' | 'dangling-relation' | 'dangling-fk' | 'ref-modified' | 'lib-modified';
/**
 * ref = 참조 손상의 대상(끊어진 끝의 엔터티 id · FK 짝 ‘부모 엔터티:부모 속성 → 자식 엔터티:자식 속성’) — 같은 자리라도 대상이 바뀌면 새 손상이다
 * (TP2402-03 · F-286: 같은 속성 id 쌍으로 관계 끝을 다른 엔터티로 옮겨도 새 손상).
 */
export interface Issue { code: IssueCode; path: string; message: string; ref?: string }
export interface ValidateResult { ok: boolean; issues: Issue[] }

type YMap = Y.Map<unknown>;
const isStr = (v: unknown): v is string => typeof v === 'string';
const isBool = (v: unknown) => typeof v === 'boolean';
const isNum = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
const isSize = (v: unknown) => v === null || (typeof v === 'number' && Number.isInteger(v) && v >= 0);
const isStrOrNull = (v: unknown) => v === null || isStr(v);

const MSG: Record<IssueCode, string> = {
  format: '형식이 맞지 않습니다',
  'missing-field': '필수 칸이 없습니다',
  'missing-id': '안정 id가 없거나 키와 다릅니다',
  'dangling-relation': '관계가 없거나 지운 엔터티를 끝으로 가리킵니다',
  'dangling-fk': 'FK 짝이 그 엔터티에 없는 속성을 가리킵니다',
  'ref-modified': '참조 사본(다른 영역 엔터티)은 고칠 수 없습니다',
  'lib-modified': '공통 엔터티 라이브러리 등록은 [라이브러리에 등록] · [등록 해제]로만 바꿀 수 있습니다',
};

/**
 * 형식 손상의 값 지문(F-1195-01) — 그 칸에 든 값. 기준선에 같은 자리 손상이 있어도 값이 바뀌었으면 새로 쓴 값이므로 새 손상이다
 * (예전에는 자리만 보아 이미 틀린 칸에 다른 틀린 값을 쓰면 통과했다). Issue 모양(밖으로 나가는 값)은 그대로 두려고 따로 둔다.
 */
const valPrints = new WeakMap<Issue, string>();

/**
 * 타입을 구분하는 값 지문(TP6302-01) — Yjs가 담을 수 있는 값 종류마다 다른 표기: undefined · null · 참거짓 · 수(NaN · ±Infinity · -0 구분) · bigint · 글 ·
 * Uint8Array · 배열 · 객체(키 정렬) · Y 공유 타입(종류 + 내용). JSON.stringify처럼 NaN과 null을 같게 만들거나 bigint에서 던지지 않는다.
 * 지문을 만들 수 없는 값(순환 · 함수 · 심볼 등 — 갱신으로는 오지 않고 로컬 문서에만 생길 수 있음)은 TypeError — valPrint가 받아 처리한다.
 */
function typedPrint(v: unknown, seen: Set<object>): string {
  if (v === undefined) return 'u';
  if (v === null) return 'n';
  switch (typeof v) {
    case 'boolean': return v ? 't' : 'f';
    case 'number': return Object.is(v, -0) ? 'd-0' : `d${String(v)}`;
    case 'bigint': return `i${String(v)}`;
    case 'string': return `s${JSON.stringify(v)}`;
    case 'object': break;
    default: throw new TypeError(`지문을 만들 수 없는 값(${typeof v})`);
  }
  const o = v as object;
  if (seen.has(o)) throw new TypeError('지문을 만들 수 없는 값(순환)');
  seen.add(o);
  try {
    if (o instanceof Y.AbstractType) return sharedPrint(o, seen);
    if (o instanceof Uint8Array) return `b${Array.from(o, (x) => x.toString(16).padStart(2, '0')).join('')}`;
    if (Array.isArray(o)) return `[${o.map((x) => typedPrint(x, seen)).join(',')}]`;
    const proto = Object.getPrototypeOf(o) as unknown;
    if (proto !== Object.prototype && proto !== null) throw new TypeError('지문을 만들 수 없는 값(일반 객체 아님)');
    const r = o as Record<string, unknown>;
    return `{${Object.keys(r).sort().map((k) => `${JSON.stringify(k)}:${typedPrint(r[k], seen)}`).join(',')}}`;
  } finally {
    seen.delete(o);
  }
}

/**
 * Y 공유 타입 지문(TP6302-RR1-01) — toJSON()으로 내리지 않고 원본 자식을 재귀로 본다(중첩 공유 타입 ↔ 일반 값 교체가 드러나게).
 * 종류는 하위 클래스 먼저: XmlHook(⊂ Map) · XmlText(⊂ Text) · XmlElement(⊂ XmlFragment). 그 밖 종류는 지문 불가(TypeError).
 */
function sharedPrint(o: Y.AbstractType<unknown>, seen: Set<object>): string {
  const mapBody = (m: Y.Map<unknown>) => `{${Array.from(m.keys()).sort().map((k) => `${JSON.stringify(k)}:${typedPrint(m.get(k), seen)}`).join(',')}}`;
  const kids = (xs: unknown[]) => `[${xs.map((x) => typedPrint(x, seen)).join(',')}]`;
  const textBody = (t: Y.Text) => `[${(t.toDelta() as Array<{ insert?: unknown; attributes?: unknown }>)
    .map((d) => `${typedPrint(d.insert, seen)}@${typedPrint(d.attributes, seen)}`).join(',')}]`;
  if (o instanceof Y.XmlHook) return `YH${JSON.stringify(o.hookName)}:${mapBody(o)}`;
  if (o instanceof Y.Map) return `YM:${mapBody(o)}`;
  if (o instanceof Y.XmlText) return `YXT:${textBody(o)}`;
  if (o instanceof Y.Text) return `YT:${textBody(o)}`;
  if (o instanceof Y.XmlElement) {
    const at = o.getAttributes() as Record<string, unknown>;
    const attrs = `{${Object.keys(at).sort().map((k) => `${JSON.stringify(k)}:${typedPrint(at[k], seen)}`).join(',')}}`;
    return `YE${JSON.stringify(o.nodeName)}:${attrs}${kids(o.toArray())}`;
  }
  if (o instanceof Y.XmlFragment) return `YF:${kids(o.toArray())}`;
  if (o instanceof Y.Array) return `YA:${kids(o.toArray())}`;
  throw new TypeError('지문을 만들 수 없는 값(알 수 없는 공유 타입)');
}

let unprintable = 0;
/**
 * 형식 손상 값의 지문. 지문을 만들 수 없으면(TP6302-01) 던지지 않고 매번 다른 표지를 돌려준다 — 그 칸은 정형 형식 오류(Issue)로 남고,
 * 기준선 · 옛 값 근거의 어떤 지문과도 같지 않아 언제나 새 손상(거절)이다.
 */
function valPrint(v: unknown): string {
  try {
    return typedPrint(v, new Set());
  } catch {
    unprintable += 1;
    return `!${unprintable}`;
  }
}

class Collector {
  readonly issues: Issue[] = [];
  add(code: IssueCode, path: string, detail?: string, ref?: string): Issue {
    const issue: Issue = { code, path, message: detail ? `${MSG[code]} — ${detail}` : MSG[code] };
    if (ref !== undefined) issue.ref = ref;
    this.issues.push(issue);
    return issue;
  }
  /** 형식 손상 + 그 값 지문 */
  bad(path: string, v: unknown): void {
    const print = valPrint(v);
    valPrints.set(this.add('format', path, print.startsWith('!') ? '값을 읽을 수 없습니다' : undefined), print);
  }
  /** 있으면 형식 확인, 없으면(undefined) 통과 */
  opt(m: YMap, key: string, ok: (v: unknown) => boolean, path: string): void {
    const v = m.get(key);
    if (v !== undefined && !ok(v)) this.bad(`${path}.${key}`, v);
  }
  /** 반드시 있고 형식이 맞아야 함 */
  req(m: YMap, key: string, ok: (v: unknown) => boolean, path: string): void {
    const v = m.get(key);
    if (v === undefined || v === null) this.add('missing-field', `${path}.${key}`);
    else if (!ok(v)) this.bad(`${path}.${key}`, v);
  }
}

function isDelMark(v: unknown): boolean {
  if (v === null) return true;
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const d = v as Record<string, unknown>;
  return isStr(d.at) && isStr(d.by) && isStr(d.grp);
}
const isRef = (v: unknown) => v === null || (!!v && typeof v === 'object' && isStr((v as { area: unknown }).area) && isStr((v as { id: unknown }).id)
  && ((v as { ver?: unknown }).ver === undefined || isRefVer((v as { ver?: unknown }).ver)));
/** T-P2-602m 선택 칸 형식(null은 칸 없음으로 읽는다) */
const isStdOrNull = (v: unknown) => v === null || isDocStdStatus(v);
/** 참 표시 칸(cand · ex — T-P2-503c) — 참 · 거짓 · null(읽을 때 true만 칸으로 본다) */
const isFlagOrNull = (v: unknown) => v === null || typeof v === 'boolean';
const isIxOrNull = (v: unknown) => v === null || isIndexList(v);
const isUksOrNull = (v: unknown) => v === null || isUkList(v);
/** F-417 선택 칸 형식 */
const isStrList = (v: unknown) => Array.isArray(v) && v.every(isStr);
const isXDiff = (v: unknown) => v === null || (!!v && typeof v === 'object' && isStrList((v as { n: unknown }).n) && isStrList((v as { d: unknown }).d));
const isFkCand = (v: unknown) => v === null || (!!v && typeof v === 'object' && isStr((v as { table: unknown }).table) && isStrOrNull((v as { column?: unknown }).column ?? null));
/** T-P3-012 선택 칸 형식(null은 칸 없음으로 읽는다) */
const isSigOrNull = (v: unknown) => v === null || isTermSig(v);
const isOrderOrNull = (v: unknown) => v === null || isOrderNum(v);
const isPmOrNull = (v: unknown) => v === null || isPhysBasis(v);
const isPoint = (v: unknown) => !!v && typeof v === 'object' && isNum((v as { x: unknown }).x) && isNum((v as { y: unknown }).y);
const live = (m: YMap) => m.get('del') === undefined || m.get('del') === null;

/** 항목 공통: Y.Map인가 · id = 키 · del · imp 형식 */
function item(c: Collector, key: string, v: unknown, path: string): v is YMap {
  if (!(v instanceof Y.Map)) { c.add('format', path, 'Y.Map이 아닙니다'); return false; }
  if (v.get('id') !== key) c.add('missing-id', `${path}.id`);
  c.opt(v, 'del', isDelMark, path);
  c.opt(v, 'imp', isStrOrNull, path);
  return true;
}

function topMap(doc: Y.Doc, name: string, c: Collector): Y.Map<unknown> | null {
  // 다른 쪽이 같은 이름을 배열 · 글로 정의해 보냈으면, 아직 정의하지 않은 쪽에서는 getMap이 그 순서 내용을 조용히 버린다 —
  // 순서 내용(_start)이 있으면 형식 오류로 본다.
  const t = doc.share.get(name);
  if (t && t._start !== null) { c.add('format', name, '최상위 형식이 Y.Map이 아닙니다'); return null; }
  try {
    return doc.getMap(name);
  } catch {
    c.add('format', name, '최상위 형식이 Y.Map이 아닙니다');
    return null;
  }
}

/** 문서 전체의 구조 · 참조 무결성 손상 목록(빈 배열이면 통과). 순서는 meta → entities → relations → views → memos, 각 맵은 키 순서. */
export function checkStructure(doc: Y.Doc): Issue[] {
  const c = new Collector();
  const tops = Object.fromEntries(TOP.map((n) => [n, topMap(doc, n, c)])) as Record<(typeof TOP)[number], Y.Map<unknown> | null>;
  const sorted = (m: Y.Map<unknown>) => [...m.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

  if (tops.meta) {
    const m = tops.meta;
    c.opt(m, 'schemaVer', isNum, 'meta');
    c.opt(m, 'systemCode', isStr, 'meta');
    c.opt(m, 'area', isStr, 'meta');
    c.opt(m, 'ver', isNum, 'meta');
    c.opt(m, 'pm', isPmOrNull, 'meta');
  }
  // 숨긴 관계선이 가리킬 수 있는 관계(지운 관계 포함 — 동시에 지워도 숨김이 거부되지 않게, 스냅샷은 살아 있는 관계만)
  const relKeys = new Set<string>(tops.relations ? [...tops.relations.keys()] : []);

  // 엔터티 id → (살아 있음, 속성 id 집합)
  const ents = new Map<string, { live: boolean; attrs: Set<string> }>();
  if (tops.entities) {
    for (const [key, v] of sorted(tops.entities)) {
      const p = `entities.${key}`;
      if (!item(c, key, v, p)) continue;
      c.req(v, 'name', isStr, p);
      c.opt(v, 'phys', isStr, p);
      c.opt(v, 'desc', isStr, p);
      c.opt(v, 'ref', isRef, p);
      c.opt(v, 'xDiff', isXDiff, p);
      for (const k of ['reqDoc', 'term', 'exReason']) c.opt(v, k, isStrOrNull, p);
      c.opt(v, 'ex', isFlagOrNull, p);
      c.opt(v, 'ix', isIxOrNull, p);
      c.opt(v, 'uks', isUksOrNull, p);
      c.opt(v, 'seq', isOrderOrNull, p);
      c.opt(v, 'autoSeq', isOrderOrNull, p); // TP3012-R2-01 — 옛 스냅샷 복원 때 매긴 자동 순번(AUTO_SEQ)
      c.opt(v, 'cls', isStrOrNull, p);
      c.opt(v, 'sig', isSigOrNull, p);
      // T-P5-403 W2 칸 — 있을 때만 존재(null · normal · false는 받지 않는다 — 비우려면 키를 지운다). sub는 정규형만(phys one 없음 · 같은 id 한 번)
      c.opt(v, 'lv', isLvValue, p);
      c.opt(v, 'ty', isTyValue, p);
      c.opt(v, 'sub', isSubValue, p);
      c.opt(v, 'lib', (x) => x === true, p);
      const attrIds = new Set<string>();
      ents.set(key, { live: live(v), attrs: attrIds });
      const attrs = v.get('attrs');
      if (attrs === undefined) { c.add('missing-field', `${p}.attrs`); continue; }
      if (!(attrs instanceof Y.Map)) { c.add('format', `${p}.attrs`); continue; }
      for (const [ak, a] of sorted(attrs)) {
        const ap = `${p}.attrs.${ak}`;
        if (!item(c, ak, a, ap)) continue;
        // FK 짝은 살아 있는 속성만 가리킬 수 있다 — 제자리 지움(del) 속성도 끊어진 끝이다(수정 1 TP2403-03)
        if (live(a)) attrIds.add(ak);
        c.req(a, 'name', isStr, ap);
        c.req(a, 'ord', isNum, ap);
        c.opt(a, 'phys', isStr, ap);
        c.opt(a, 'type', isStrOrNull, ap);
        c.opt(a, 'len', isSize, ap);
        c.opt(a, 'scale', isSize, ap);
        c.opt(a, 'pk', isBool, ap);
        c.opt(a, 'nn', isBool, ap);
        c.opt(a, 'defaultValue', isStrOrNull, ap);
        c.opt(a, 'fkCand', isFkCand, ap);
        c.opt(a, 'dom', isStrOrNull, ap);
        c.opt(a, 'desc', isStr, ap);
        c.opt(a, 's', isStdOrNull, ap);
        for (const k of ['reqDoc', 'exReason', 'term', 'naReason']) c.opt(a, k, isStrOrNull, ap);
        c.opt(a, 'cand', isFlagOrNull, ap);
        c.opt(a, 'sig', isSigOrNull, ap);
        // T-P3-802: 있을 때만 존재하는 칸 — null · 빈 값은 받지 않는다(비우려면 키를 지운다)
        c.opt(a, 'sec', isAttrSec, ap);
        c.opt(a, 'codeId', isAttrCodeId, ap);
      }
    }
  }

  if (tops.relations) {
    for (const [key, r] of sorted(tops.relations)) {
      const p = `relations.${key}`;
      if (!item(c, key, r, p)) continue;
      c.req(r, 'from', isStr, p);
      c.req(r, 'to', isStr, p);
      c.req(r, 'kind', (v) => (REL_KINDS as readonly unknown[]).includes(v), p);
      for (const k of ['name', 'card', 'opt', 'onDelete']) c.opt(r, k, isStr, p);
      for (const k of ['xg', 'noFk']) c.opt(r, k, isStrOrNull, p);
      const fk = r.get('fk');
      if (fk === undefined) c.add('missing-field', `${p}.fk`);
      else if (!(fk instanceof Y.Map)) c.add('format', `${p}.fk`);
      if (!live(r)) continue; // 지운 관계는 참조를 따지지 않는다
      const from = r.get('from'), to = r.get('to');
      const ends: [string, unknown][] = [['from', from], ['to', to]];
      let endsOk = true;
      for (const [side, id] of ends) {
        if (!isStr(id)) { endsOk = false; continue; }
        const e = ents.get(id);
        if (!e || !e.live) { endsOk = false; c.add('dangling-relation', `${p}.${side}`, e ? `${id}는 지운 엔터티` : `${id} 없음`, `${e ? 'del' : 'none'}:${id}`); }
      }
      if (!endsOk || !(fk instanceof Y.Map)) continue;
      const childAttrs = ents.get(to as string)!.attrs, parentAttrs = ents.get(from as string)!.attrs;
      for (const [child, parent] of sorted(fk)) {
        if (!isStr(parent)) c.add('format', `${p}.fk.${child}`);
        else if (!childAttrs.has(child) || !parentAttrs.has(parent)) c.add('dangling-fk', `${p}.fk.${child}`, `${child} → ${parent}`, `${String(from)}:${parent}→${String(to)}:${child}`);
      }
    }
  }

  if (tops.views) {
    for (const [key, v] of sorted(tops.views)) {
      const p = `views.${key}`;
      if (!item(c, key, v, p)) continue;
      c.opt(v, 'name', isStr, p);
      c.opt(v, 'ord', isOrderOrNull, p);
      c.opt(v, 'autoOrd', isOrderOrNull, p); // TP3012-R2-01 — 자동 순번(AUTO_ORD)
      for (const [hk, hv] of [...v.entries()].filter(([k]) => k.startsWith(HIDE_PREFIX)).sort(([a], [b]) => (a < b ? -1 : 1))) {
        const rid = hk.slice(HIDE_PREFIX.length);
        if (hv !== true && hv !== null) c.add('format', `${p}.${hk}`);
        else if (hv === true && !relKeys.has(rid)) c.add('dangling-relation', `${p}.${hk}`, `숨긴 관계 ${rid} 없음`, `hide:${rid}`);
      }
      const pos = v.get('pos');
      if (pos === undefined) { c.add('missing-field', `${p}.pos`); continue; }
      if (!(pos instanceof Y.Map)) { c.add('format', `${p}.pos`); continue; }
      for (const [ek, pt] of sorted(pos)) if (!isPoint(pt)) c.add('format', `${p}.pos.${ek}`);
    }
  }

  if (tops.memos) {
    for (const [key, m] of sorted(tops.memos)) {
      const p = `memos.${key}`;
      if (!item(c, key, m, p)) continue;
      c.opt(m, 'text', isStr, p);
      c.opt(m, 'view', isStrOrNull, p);
      c.opt(m, 'x', isNum, p);
      c.opt(m, 'y', isNum, p);
      c.opt(m, 'by', isStrOrNull, p);
    }
  }
  return c.issues;
}

const key = (i: Issue) => `${i.code}|${i.path}|${i.ref ?? ''}`;

/** 값을 키 정렬 문자열로(지문 비교용) */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`).join(',')}}`;
  if (typeof v === 'bigint') return `${String(v)}n`; // TP6302-01: JSON.stringify는 bigint에서 던진다(갱신으로 올 수 있는 값)
  return JSON.stringify(v) ?? 'null';
}
/**
 * 엔터티 내용 지문 — 제자리 지움 표시(del)는 뺀다(참조 사본을 지우는 것은 고침이 아니다).
 * 엔터티와 같은 grp로 함께 지운 속성의 del도 뺀다(T-P2-406kc 수정 2 R1-01 — 시점 되돌리기가 엔터티 지움 때 소속 속성에 같은 grp를 붙임). 다른 grp의 속성 지움은 사본 수정이다.
 */
function entityPrint(e: Y.Map<unknown>): string {
  const j = e.toJSON() as Record<string, unknown>;
  const grp = (j.del as { grp?: unknown } | null | undefined)?.grp;
  delete j.del;
  const attrs = j.attrs as Record<string, Record<string, unknown>> | undefined;
  if (typeof grp === 'string' && attrs && typeof attrs === 'object') {
    for (const a of Object.values(attrs)) if (a && typeof a === 'object' && (a.del as { grp?: unknown } | null | undefined)?.grp === grp) delete a.del;
  }
  return stable(j);
}
const refOf = (e: Y.Map<unknown>) => e.get('ref') ?? null;
const isLiveMap = (e: Y.Map<unknown>): boolean => e.get('del') == null;
/** 원본 새 판 갱신이 바꾸지 않는 엔터티 칸 지문(이름 · 물리명 · 설명 · ref · 속성 · del 밖) — 갱신에 손편집이 섞이지 않게 */
function restPrint(e: Y.Map<unknown>): string {
  const j = e.toJSON() as Record<string, unknown>;
  for (const k of ['del', 'ref', 'attrs', ...REF_COPY_ENTITY_KEYS]) delete j[k];
  return stable(j);
}

/** 원본 새 판 갱신이 쓰는 속성 칸(refreshRefCopy) — 이 밖의 칸(term · s · sig · reqDoc · 표시 등)은 갱신 전과 같아야 한다(TP3012-01) */
const REFRESH_ATTR_KEYS: readonly string[] = [...REF_COPY_ATTR_KEYS, 'ord', 'del'];
const attrJsons = (e: Y.Map<unknown>): Map<string, Record<string, unknown>> => {
  const m = e.get('attrs');
  const out = new Map<string, Record<string, unknown>>();
  if (m instanceof Y.Map) (m as Y.Map<unknown>).forEach((a, aid) => { if (a instanceof Y.Map) out.set(aid, a.toJSON() as Record<string, unknown>); });
  return out;
};
const without = (j: Record<string, unknown>, keys: readonly string[]): string => {
  const c = { ...j };
  for (const k of keys) delete c[k];
  return stable(c);
};
/** 갱신 전 속성 지문(속성 id → 모든 칸) */
function attrPrints(e: Y.Map<unknown>): Map<string, string> {
  const out = new Map<string, string>();
  for (const [aid, j] of attrJsons(e)) out.set(aid, stable(j));
  return out;
}
/**
 * 속성이 원본 새 판 갱신이 만든 모양뿐인가(TP3012-01) — 비교 밖 칸에 손편집이 섞이지 않게.
 * · 갱신 전 속성은 맵에 그대로 남는다(항목을 없애지 않음). 이미 지운 속성은 모든 칸 그대로.
 * · 갱신이 지운 속성(del이 새로 붙음)은 del 밖 모든 칸 그대로 · 짝 지은 속성은 갱신 칸 밖 모든 칸 그대로.
 * · 새 속성은 갱신 칸 + id · imp(null)뿐. 살아 있는 속성의 순번은 1, 2, …(갱신이 매기는 값).
 */
function refreshAttrsAllowed(before: Map<string, string> | undefined, a: Y.Map<unknown>): boolean {
  if (!before) return false;
  const after = attrJsons(a);
  const ords: number[] = [];
  for (const [aid, prev] of before) {
    const j = after.get(aid);
    if (!j) return false;
    const p = JSON.parse(prev) as Record<string, unknown>;
    if (p.del != null) { if (stable(j) !== prev) return false; continue; }
    if (j.del != null) { if (without(j, ['del']) !== without(p, ['del'])) return false; continue; }
    if (without(j, REFRESH_ATTR_KEYS) !== without(p, REFRESH_ATTR_KEYS)) return false;
    ords.push(Number(j.ord));
  }
  for (const [aid, j] of after) {
    if (before.has(aid)) continue;
    if (j.del != null || without(j, REFRESH_ATTR_KEYS) !== stable({ id: aid, imp: null })) return false;
    ords.push(Number(j.ord));
  }
  return ords.sort((x, y) => x - y).every((o, i) => o === i + 1);
}

/**
 * 갱신 뒤 속성 id ↔ 원본 열 대응이 갱신 함수의 짝 짓기와 같은가(TP3012-R1-01 — §13.1 안정 id: 기존 FK가 다른 열을 가리키지 않게).
 * 갱신 전 살아 있는 속성으로 matchRefAttrs(refreshRefCopy와 같은 함수)를 다시 돌려 유지 · 추가 · 삭제 대상을 정하고,
 * 원본 i번째 열 = 순번 i+1의 살아 있는 속성이 짝 속성(없으면 갱신 전에 없던 새 속성)인지, 짝 없는 속성은 지웠는지 본다.
 */
function refreshPairsAllowed(before: Map<string, string> | undefined, a: Y.Map<unknown>, src: RefSource): boolean {
  if (!before) return false;
  const prev: RefAttrKey[] = [];
  for (const [aid, s] of before) {
    const p = JSON.parse(s) as Record<string, unknown>;
    if (p.del == null) prev.push({ id: aid, name: p.name, phys: p.phys, ord: p.ord });
  }
  const { pairs, removed } = matchRefAttrs(prev, src.entity.attrs);
  const after = attrJsons(a);
  const byOrd = new Map<number, string>();
  for (const [aid, j] of after) if (j.del == null) byOrd.set(Number(j.ord), aid);
  if (byOrd.size !== pairs.length) return false;
  for (let i = 0; i < pairs.length; i++) {
    const aid = byOrd.get(i + 1);
    if (aid === undefined) return false;
    if (pairs[i] === null ? before.has(aid) : aid !== pairs[i]) return false;
  }
  return removed.every((rid) => after.get(rid)?.del != null);
}

/** 참조 사본 고침이 원본 새 판 갱신인가 — 같은 원본 · 판이 올라감 · 내용 밖 칸 그대로(엔터티 · 속성 모두) · 근거(RefSource)와 내용 · 속성 대응이 같음 */
function refreshAllowed(base: StructureBaseline, id: string, a: Y.Map<unknown>, sources: readonly RefSource[] | undefined): boolean {
  const orig = base.refOrig?.get(id);
  if (!orig || !sources?.length) return false;
  const r = refOf(a) as { area?: unknown; id?: unknown; ver?: unknown } | null;
  if (!r || typeof r !== 'object' || r.area !== orig.area || r.id !== orig.id || !isRefVer(r.ver) || r.ver <= orig.ver) return false;
  if (restPrint(a) !== orig.rest) return false;
  if (!refreshAttrsAllowed(orig.attrs, a)) return false;
  return sources.some((s) => refSourceMatches(a, s) && refreshPairsAllowed(orig.attrs, a, s));
}

/**
 * 참조 사본의 승인된 복원인가(TP5403-04 수정 2 · D-170) — 근거 = 실제 이전 상태(opts.refRestore — 체크포인트 · 확정본 시점의 사본 ref · 내용)뿐이다.
 * 서버는 내용만 보므로 Y 실행 취소와 같은 내용의 수동 하향을 구별할 수 없다 — 일반 공동 편집에는 근거를 주지 않아 판 내리기(한 번도 참조하지 않은 옛 판 포함)는
 * ref-modified로 거부하고, 서버 묶음(checkpoint_restore)만 그 시점 상태를 근거로 넘긴다. 같은 원본 · 판 · 사본 내용(REF_COPY_* 칸)이 근거와 같아야 한다.
 */
function restoreAllowed(base: StructureBaseline, id: string, a: Y.Map<unknown>, basis: readonly RefRestore[] | undefined): boolean {
  const orig = base.refOrig?.get(id);
  if (!orig || !basis?.length) return false;
  const r = refOf(a) as { area?: unknown; id?: unknown; ver?: unknown } | null;
  if (!r || typeof r !== 'object' || !isRefVer(r.ver)) return false;
  const want = basis.find((b) => b.entityId === id);
  if (!want || r.area !== want.area || r.id !== want.id || r.ver !== want.ver) return false;
  return refContentPrint(refCopyContent(a)) === refContentPrint(want.entity);
}

/**
 * 검증 기준선 — 갱신 전 문서의 손상 키와 엔터티별 참조 사본 지문(보통 엔터티는 null).
 * collab은 작업용 사본에서 이 기준선을 한 번 떠 두고, 사본에 갱신을 적용해 본 뒤 newIssuesSince로 새 손상만 본다(문서 복제 없이).
 * 주의: 최상위 공유 타입을 만들 수 있으므로(getMap) 원본이 아닌 사본에서 부른다(TP2402-02).
 */
export interface StructureBaseline {
  keys: Set<string>; refs: Map<string, string | null>;
  /** T-P3-012: 참조 사본의 원본(area · id · ver)과 내용 밖 칸 지문 — 원본 새 판 갱신 허용 판단용(없으면 갱신을 허용하지 않음) */
  refOrig?: Map<string, { area: unknown; id: unknown; ver: number; rest: string; attrs?: Map<string, string> }>;
  /** T-P5-403: 엔터티별 서브타입 칸 지문(칸 없으면 없음) — subtypeChangedIds가 바뀐 슈퍼타입만 골라 collab이 전략 전제를 검사한다 */
  subs?: Map<string, string>;
  /** TP5403-01: 엔터티별 lib 칸 지문(칸 없으면 없음) — 일반 편집의 등록 · 해제를 막는 기준 */
  libs?: Map<string, string>;
  /** T-P6-302 F-1195-01: 기준선 형식 손상의 값 지문(손상 키 → 값) — 같은 자리라도 값이 바뀌면 새 손상 */
  vals?: Map<string, string>;
}

/**
 * T-P3-012 쓰기 검증 선택 — refSources = 서버가 원본 확정본에서 읽은 원본 새 판(이것과 같은 내용으로 바꾸는 참조 사본 갱신만 허용).
 * T-P5-103(ERD-06 영역 이동 · 참조 가져오기):
 *  · newRefs = 새 참조 사본(기준선에 없던 엔터티의 ref)도 검사 — refSources의 원본 확정본과 같은 내용 · 같은 판 · 다른 영역 · 같은 원본 하나만일 때만 통과.
 *    collab이 사용자 갱신에 켠다(서버 묶음 · 옛 호출은 끄고 그대로).
 *  · refPromote = 참조 사본을 실체로 바꿔도 되는 엔터티 id(묶음 move_in — X-03, 대상의 같은 엔터티 참조가 실체가 됨).
 *  · refRepoint = 원본이 옮겨져 ref를 from → to로 바꾸는 참조 사본(묶음 move_follow — 내용은 그대로, 판은 비움).
 */
export interface ValidateOptions {
  refSources?: readonly RefSource[];
  newRefs?: boolean;
  refPromote?: readonly string[];
  refRepoint?: ReadonlyArray<{ from: { area: string; id: string }; to: { area: string; id: string } }>;
  /**
   * TP5403-01 lib 칸(공통 엔터티 라이브러리 등록)을 바꿔도 되는 엔터티 — 기본은 없음(일반 공동 편집 · 다른 묶음은 lib 추가 · 해제 · 값 변경이 lib-modified).
   * 묶음 lib_flag = [그 엔터티] · move_in = [옮겨 온 엔터티](등록 그대로 따라옴) · 승인된 되돌리기(checkpoint_restore) = true(모든 엔터티).
   */
  libChange?: readonly string[] | true;
  /**
   * (수정 2 TP5403-04 · D-170) 참조 사본 복원 근거 — 실제 이전 상태(체크포인트 · 확정본 시점)의 사본 ref · 내용(refRestoreBasis). 이것과 같은 판 · 내용으로
   * 돌아온 사본만 받는다. 기본은 없음(일반 공동 편집의 참조 판 내리기 = ref-modified). checkpoint_restore 묶음만 넘긴다.
   */
  refRestore?: readonly RefRestore[];
  /**
   * (T-P6-303 · D-186) 영역 옮기기 작업본 되돌림(묶음 area_revert) — 이 엔터티의 ref를 정확히 이 값(판 포함)으로 되돌리는 것만 받는다(내용은 그대로).
   * 근거 = 같은 묶음 흐름이 저장한 변경 전 값(area_retype 감사 after.undo). 다른 묶음 · 사용자 갱신은 넘기지 않는다.
   */
  refRevert?: ReadonlyArray<{ id: string; ref: { area: string; id: string; ver?: number } }>;
  /**
   * (T-P6-302 · F-1195-02) 시점 되돌리기의 옛 값 근거 — 형식 손상 경로 → 그 시점 값 지문(checkpointRestoreValues). 새로 쓴 값이 형식에 맞지 않아도
   * **같은 경로 · 같은 값**이면(그 시점에 실제로 있던 값으로 되돌림 — 예: 500자 상한 전에 쓴 사유) 새 손상으로 세지 않는다.
   * 기본은 없음(새로 쓰는 값은 항상 검사). checkpoint_restore 묶음만 넘긴다.
   */
  restoreValues?: ReadonlyMap<string, string>;
}

/**
 * 시점 스냅샷의 엔터티 · 속성 칸 값 지문(형식 손상 경로와 같은 모양 — entities.<id>.<칸> · entities.<id>.attrs.<속성 id>.<칸>).
 * ValidateOptions.restoreValues로 넘긴다(F-1195-02).
 */
export function checkpointRestoreValues(entities: ReadonlyArray<{ id: string; attrs: ReadonlyArray<{ id: string }> }>): Map<string, string> {
  const out = new Map<string, string>();
  for (const e of entities) {
    const ep = `entities.${e.id}`;
    for (const [k, v] of Object.entries(e)) if (k !== 'attrs' && v !== undefined) out.set(`${ep}.${k}`, valPrint(v));
    for (const a of e.attrs) for (const [k, v] of Object.entries(a)) if (v !== undefined) out.set(`${ep}.attrs.${a.id}.${k}`, valPrint(v));
  }
  return out;
}

/** 참조 사본의 ref만 허락한 이전 값으로 돌아갔나(area_revert) — ref 밖 내용 그대로 */
function revertAllowed(base: StructureBaseline, id: string, a: Y.Map<unknown>, list: ValidateOptions['refRevert']): boolean {
  const want = list?.find((x) => x.id === id);
  if (!want || !base.refOrig?.get(id)) return false;
  if (stable(refOf(a)) !== stable(want.ref)) return false;
  const j = a.toJSON() as Record<string, unknown>;
  const prev = JSON.parse(base.refs.get(id) ?? 'null') as Record<string, unknown> | null;
  if (!prev) return false;
  delete j.del; delete j.ref; delete prev.ref;
  return stable(j) === stable(prev);
}

/** 새 참조 사본 칸 — importRefCopies가 쓰는 칸만(손편집 칸이 섞이지 않게) */
const NEW_REF_ENTITY_KEYS = new Set<string>(['id', 'ref', 'imp', 'attrs', 'seq', 'del', ...REF_COPY_ENTITY_KEYS]);
const NEW_REF_ATTR_KEYS = new Set(['id', 'imp', ...REFRESH_ATTR_KEYS]);

/** 새 참조 사본이 원본 확정본 근거와 같은가 — 다른 영역 · 칸 모양 · 근거(같은 원본 · 같은 판 · 같은 내용) */
function newRefAllowed(a: Y.Map<unknown>, here: unknown, sources: readonly RefSource[] | undefined): boolean {
  const r = refOf(a) as { area?: unknown; id?: unknown; ver?: unknown } | null;
  if (!r || typeof r !== 'object' || r.area === here || !sources?.length) return false;
  if ([...a.keys()].some((k) => !NEW_REF_ENTITY_KEYS.has(k)) || (a.get('imp') ?? null) !== null) return false;
  for (const j of attrJsons(a).values()) if (j.del != null || Object.keys(j).some((k) => !NEW_REF_ATTR_KEYS.has(k)) || (j.imp ?? null) !== null) return false;
  return sources.some((s) => refSourceMatches(a, s));
}

/** 참조 사본의 원본만 바뀌었나(move_follow) — ref 밖 내용 그대로 · ref = 허락한 to(판 없음) · 기준 원본 = from */
function repointAllowed(base: StructureBaseline, id: string, a: Y.Map<unknown>, list: ValidateOptions['refRepoint']): boolean {
  const orig = base.refOrig?.get(id);
  if (!orig || !list?.length) return false;
  const r = refOf(a) as Record<string, unknown> | null;
  if (!r || typeof r !== 'object' || Object.keys(r).sort().join(',') !== 'area,id') return false;
  const mv = list.find((m) => m.from.area === orig.area && m.from.id === orig.id && m.to.area === r.area && m.to.id === r.id);
  if (!mv) return false;
  const j = a.toJSON() as Record<string, unknown>;
  const prev = JSON.parse(base.refs.get(id) ?? 'null') as Record<string, unknown> | null;
  if (!prev) return false;
  delete j.del; delete j.ref; delete prev.ref;
  return stable(j) === stable(prev);
}

export function structureBaseline(doc: Y.Doc): StructureBaseline {
  const refs = new Map<string, string | null>();
  const refOrig = new Map<string, { area: unknown; id: unknown; ver: number; rest: string; attrs?: Map<string, string> }>();
  const subs = new Map<string, string>();
  const libs = new Map<string, string>();
  doc.getMap('entities').forEach((e, id) => {
    if (!(e instanceof Y.Map)) return;
    const r = refOf(e) as { area?: unknown; id?: unknown; ver?: unknown } | null;
    refs.set(id, r !== null ? entityPrint(e) : null);
    if (r && typeof r === 'object') refOrig.set(id, { area: r.area, id: r.id, ver: isRefVer(r.ver) ? r.ver : 0, rest: restPrint(e), attrs: attrPrints(e) });
    if (e.get('sub') !== undefined) subs.set(id, stable(e.get('sub')));
    if (e.get('lib') !== undefined) libs.set(id, stable(e.get('lib')));
  });
  const issues = checkStructure(doc);
  const vals = new Map<string, string>();
  for (const i of issues) { const v = valPrints.get(i); if (v !== undefined) vals.set(key(i), v); }
  return { keys: new Set(issues.map(key)), refs, refOrig, subs, libs, vals };
}

/** TP5403-01: 기준선 뒤 lib 칸이 바뀐(새로 생김 · 값 바뀜 · 지움) 엔터티 id(정렬) — 지운 엔터티 · 새 엔터티 포함(새 엔터티에 lib를 실어 등록하는 것도 막는다) */
function libChangedIds(base: StructureBaseline, after: Y.Doc): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  after.getMap('entities').forEach((e, id) => {
    seen.add(id);
    const now = e instanceof Y.Map && e.get('lib') !== undefined ? stable(e.get('lib')) : undefined;
    if (now !== base.libs?.get(id)) out.push(id);
  });
  for (const id of base.libs?.keys() ?? []) if (!seen.has(id)) out.push(id); // 맵에서 엔터티째 없어짐(lib가 있던 엔터티)
  return out.sort();
}

/**
 * T-P5-403: 기준선 뒤 서브타입 칸(sub)이 바뀐(새로 생김 · 바뀜 · 지움) 살아 있는 엔터티 id(정렬) — collab이 이 슈퍼타입에만
 * rules subtypeSaveBlock(전략 전제 · 하위 목록 검사)을 부른다. 다른 칸 편집 · 하위 엔터티 지움은 대상이 아니다(스냅샷이 kids를 거른다).
 */
export function subtypeChangedIds(base: StructureBaseline, after: Y.Doc): string[] {
  const out: string[] = [];
  after.getMap('entities').forEach((e, id) => {
    if (!(e instanceof Y.Map) || !isLiveMap(e)) return;
    const now = e.get('sub') === undefined ? undefined : stable(e.get('sub'));
    if (now !== base.subs?.get(id)) out.push(id);
  });
  return out.sort();
}

/**
 * 기준선 뒤에 새로 생긴 손상 — 구조 · 참조 무결성(checkStructure의 새 키) + 참조 사본 수정(§13.1 273줄):
 * 기준선에 있던 엔터티 가운데 ① 참조 사본의 내용(이름 · 물리명 · 설명 · ref · 속성)이 바뀜 ② 보통 엔터티가 참조 사본으로 바뀜.
 * 지우기(del) · 새 참조 사본 더하기는 고침이 아니다.
 * 예외(T-P3-012 F-757): opts.refSources의 원본 새 판으로 통째 바꾸고 ref.ver를 올린 갱신(refreshRefCopy)은 ① 이 아니다 — 다른 칸 손편집이 섞이면 그대로 거절.
 */
export function newIssuesSince(base: StructureBaseline, after: Y.Doc, opts: ValidateOptions = {}): Issue[] {
  const c = new Collector();
  const ents = after.getMap('entities');
  for (const id of [...base.refs.keys()].sort()) {
    const a = ents.get(id), print = base.refs.get(id) ?? null;
    if (!(a instanceof Y.Map)) continue;
    if (print !== null && entityPrint(a) !== print && refreshAllowed(base, id, a, opts.refSources)) continue; // T-P3-012 원본 새 판 갱신(F-757)
    if (print !== null && entityPrint(a) !== print && restoreAllowed(base, id, a, opts.refRestore)) continue; // TP5403-04 · D-170 실제 이전 상태 근거의 복원(서버 묶음만)
    if (print !== null && refOf(a) === null && opts.refPromote?.includes(id)) continue; // T-P5-103 이동 — 대상 참조가 실체로(X-03)
    if (print !== null && entityPrint(a) !== print && repointAllowed(base, id, a, opts.refRepoint)) continue; // T-P5-103 이동 — 참조가 새 원본을 따라감
    if (print !== null && entityPrint(a) !== print && revertAllowed(base, id, a, opts.refRevert)) continue; // T-P6-303 영역 옮기기 되돌림
    if ((print !== null && entityPrint(a) !== print) || (print === null && refOf(a) !== null)) c.add('ref-modified', `entities.${id}`);
  }
  if (opts.newRefs) {
    // T-P5-103 참조 가져오기 — 기준선에 없던 살아 있는 참조 사본: 원본 확정본 근거와 같아야 하고, 같은 원본(영역 + id)은 문서에 하나만
    const here = after.getMap('meta').get('area');
    const seen = new Map<string, number>();
    ents.forEach((e) => {
      const r = e instanceof Y.Map && isLiveMap(e) ? (refOf(e) as { area?: unknown; id?: unknown } | null) : null;
      if (r && typeof r === 'object') { const k = JSON.stringify([r.area, r.id]); seen.set(k, (seen.get(k) ?? 0) + 1); }
    });
    for (const id of [...ents.keys()].sort()) {
      const a = ents.get(id);
      // T-P6-302 F-1711: 지운 상태로 들어온 새 사본도 내용을 대조한다 — 저장되면 기준선에 들어가 뒤의 되살림(del 지움)은 entityPrint가 del을 빼므로
      // 대조 없이 통과한다(TP5412-01 newRefAreas와 같은 이유 — 첫 저장 때 판정). 중복은 살아 있는 사본끼리만 센다(지운 사본은 목록에 없음).
      if (base.refs.has(id) || !(a instanceof Y.Map)) continue;
      const r = refOf(a) as { area?: unknown; id?: unknown } | null;
      if (r === null) continue;
      const dup = isLiveMap(a) && typeof r === 'object' && (seen.get(JSON.stringify([r.area, r.id])) ?? 0) > 1;
      if (dup || !newRefAllowed(a, here, opts.refSources)) c.add('ref-modified', `entities.${id}`);
    }
  }
  // TP5403-01 공통 엔터티 라이브러리 등록(lib)은 lib_flag 묶음(등록 · 해제 감사 · LIBRARY_IN_USE 검사) · 승인된 되돌리기만 바꾼다
  if (opts.libChange !== true) {
    for (const id of libChangedIds(base, after)) if (!opts.libChange?.includes(id)) c.add('lib-modified', `entities.${id}.lib`);
  }
  return [...checkStructure(after).filter((i) => isNewIssue(base, i, opts.restoreValues)), ...c.issues];
}

/**
 * 기준선 뒤 새 손상인가 — 기준선에 없던 자리, 또는 같은 자리라도 형식 손상의 값이 바뀜(새로 쓴 값 — F-1195-01).
 * 단, 시점 되돌리기가 넘긴 옛 값 근거(restoreValues)와 같은 경로 · 같은 값이면 새 손상이 아니다(F-1195-02).
 */
function isNewIssue(base: StructureBaseline, i: Issue, restore: ReadonlyMap<string, string> | undefined): boolean {
  const k = key(i), now = valPrints.get(i);
  if (now !== undefined && restore?.get(i.path) === now) return false;
  if (!base.keys.has(k)) return true;
  const was = base.vals?.get(k);
  return now !== undefined && was !== undefined && now !== was;
}

/**
 * 갱신 하나를 문서 사본에 적용해 보고, 그 갱신이 **새로 만든** 손상만 돌려준다(이미 있던 손상 때문에 문서가 잠기지 않게).
 * 원래 문서는 바꾸지 않는다. ok면 collab이 원래 문서에 적용 · 브로드캐스트한다.
 */
export function validateUpdate(doc: Y.Doc, update: Uint8Array, opts: ValidateOptions = {}): ValidateResult {
  // 원본에서 getMap을 부르면 최상위 공유 타입이 생기거나 구체화된다 — 기준 검사도 분리된 사본에서 한다(TP2402-02).
  const state = Y.encodeStateAsUpdate(doc);
  const base = new Y.Doc();
  Y.applyUpdate(base, state);
  const before = structureBaseline(base);
  base.destroy();
  const trial = new Y.Doc();
  try {
    Y.applyUpdate(trial, state);
    Y.applyUpdate(trial, update);
  } catch (e) {
    return { ok: false, issues: [{ code: 'format', path: '', message: `${MSG.format} — 갱신을 읽을 수 없습니다(${(e as Error).message})` }] };
  }
  const issues = newIssuesSince(before, trial, opts);
  return { ok: issues.length === 0, issues };
}
