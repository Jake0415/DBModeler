// 쓰기 검증(§13.1) — collab이 갱신을 적용하기 전에 부르는 순수 함수.
// 막는 것: 문서 구조 손상(형식 오류 · 필수 칸 없음 · 안정 id 없음) · 참조 무결성(지운 엔터티를 끝으로 가리키는 살아 있는 관계 ·
//          없는 속성을 가리키는 FK 짝). 중복 이름 · 미완성 FK · 표준 미준수는 막지 않는다(→ modelInvariants, 저장을 막지 않음).
// ‘거부’ = 반영 · 브로드캐스트 안 함 + 재동기화(§13.1). 유효한 갱신끼리 합쳐져 생긴 손상의 보정 트랜잭션은 collab(T-P2-403) 몫.
import * as Y from 'yjs';
import { REL_KINDS, TOP } from './schema.js';

export type IssueCode = 'format' | 'missing-field' | 'missing-id' | 'dangling-relation' | 'dangling-fk';
/** ref = 참조 손상의 대상(끊어진 끝의 엔터티 id · FK 짝 ‘자식 → 부모’) — 같은 자리라도 대상이 바뀌면 새 손상이다(TP2402-03). */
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
};

class Collector {
  readonly issues: Issue[] = [];
  add(code: IssueCode, path: string, detail?: string, ref?: string): void {
    const issue: Issue = { code, path, message: detail ? `${MSG[code]} — ${detail}` : MSG[code] };
    if (ref !== undefined) issue.ref = ref;
    this.issues.push(issue);
  }
  /** 있으면 형식 확인, 없으면(undefined) 통과 */
  opt(m: YMap, key: string, ok: (v: unknown) => boolean, path: string): void {
    const v = m.get(key);
    if (v !== undefined && !ok(v)) this.add('format', `${path}.${key}`);
  }
  /** 반드시 있고 형식이 맞아야 함 */
  req(m: YMap, key: string, ok: (v: unknown) => boolean, path: string): void {
    const v = m.get(key);
    if (v === undefined || v === null) this.add('missing-field', `${path}.${key}`);
    else if (!ok(v)) this.add('format', `${path}.${key}`);
  }
}

function isDelMark(v: unknown): boolean {
  if (v === null) return true;
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const d = v as Record<string, unknown>;
  return isStr(d.at) && isStr(d.by) && isStr(d.grp);
}
const isRef = (v: unknown) => v === null || (!!v && typeof v === 'object' && isStr((v as { area: unknown }).area) && isStr((v as { id: unknown }).id));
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
  }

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
      const attrIds = new Set<string>();
      ents.set(key, { live: live(v), attrs: attrIds });
      const attrs = v.get('attrs');
      if (attrs === undefined) { c.add('missing-field', `${p}.attrs`); continue; }
      if (!(attrs instanceof Y.Map)) { c.add('format', `${p}.attrs`); continue; }
      for (const [ak, a] of sorted(attrs)) {
        const ap = `${p}.attrs.${ak}`;
        if (!item(c, ak, a, ap)) continue;
        attrIds.add(ak);
        c.req(a, 'name', isStr, ap);
        c.req(a, 'ord', isNum, ap);
        c.opt(a, 'phys', isStr, ap);
        c.opt(a, 'type', isStrOrNull, ap);
        c.opt(a, 'len', isSize, ap);
        c.opt(a, 'scale', isSize, ap);
        c.opt(a, 'pk', isBool, ap);
        c.opt(a, 'nn', isBool, ap);
        c.opt(a, 'dom', isStrOrNull, ap);
        c.opt(a, 'desc', isStr, ap);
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
        else if (!childAttrs.has(child) || !parentAttrs.has(parent)) c.add('dangling-fk', `${p}.fk.${child}`, `${child} → ${parent}`, `${child}→${parent}`);
      }
    }
  }

  if (tops.views) {
    for (const [key, v] of sorted(tops.views)) {
      const p = `views.${key}`;
      if (!item(c, key, v, p)) continue;
      c.opt(v, 'name', isStr, p);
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
    }
  }
  return c.issues;
}

const key = (i: Issue) => `${i.code}|${i.path}|${i.ref ?? ''}`;

/**
 * 갱신 하나를 문서 사본에 적용해 보고, 그 갱신이 **새로 만든** 손상만 돌려준다(이미 있던 손상 때문에 문서가 잠기지 않게).
 * 원래 문서는 바꾸지 않는다. ok면 collab이 원래 문서에 적용 · 브로드캐스트한다.
 */
export function validateUpdate(doc: Y.Doc, update: Uint8Array): ValidateResult {
  // 원본에서 getMap을 부르면 최상위 공유 타입이 생기거나 구체화된다 — 기준 검사도 분리된 사본에서 한다(TP2402-02).
  const state = Y.encodeStateAsUpdate(doc);
  const base = new Y.Doc();
  Y.applyUpdate(base, state);
  const before = new Set(checkStructure(base).map(key));
  base.destroy();
  const trial = new Y.Doc();
  try {
    Y.applyUpdate(trial, state);
    Y.applyUpdate(trial, update);
  } catch (e) {
    return { ok: false, issues: [{ code: 'format', path: '', message: `${MSG.format} — 갱신을 읽을 수 없습니다(${(e as Error).message})` }] };
  }
  const issues = checkStructure(trial).filter((i) => !before.has(key(i)));
  return { ok: issues.length === 0, issues };
}
