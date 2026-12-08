/**
 * 키 연산(406 KeyOps 구현 · T-P2-406c) — 목업 lockWhy 804 · pkKids/unFk/kidsNote/dropPlain/toPlain 969 ~ 978 · agDelAsk/agDel 1093 ~ 1111 · agPkOff 1112 ~ 1118.
 * PK 끄기 · PK 지움 = FK만 끊기(M-5): 이 PK를 짝으로 쓰는 관계의 fk 짝만 빼고 자식 속성은 남긴다(식별 관계 자식은 자식 PK 그대로) · 관계는 그대로.
 * FK 짝 빼기: fk 맵에서 항목을 지우지 않고(map.delete 금지) 남은 짝으로 새 맵을 넣는다. 모든 쓰기는 transactAtomic 한 번.
 */
import * as Y from 'yjs';
import { applyFkPlan, attrsOf, entitiesMap, lastOrd, newId, relationsMap, transactAtomic, type ApplyResult, type AttrSnap, type DelMark, type EntitySnap, type LiveItems, type RelationSnap, type YMap } from '@neodb/model-doc';
import { LOCAL } from './collabPort';
import type { KeyOps } from './registry';
import { prunePairs } from './relations/prune';
import { childRelsOf, keyOf, toFkPlan, type PlanRow, type Seed } from './relations/relOps';

export interface Kid {
  rel: RelationSnap;
  ent: EntitySnap;
  attr: AttrSnap;
}
const fkParentOf = (e: EntitySnap, a: AttrSnap, items: LiveItems) => items.relations.find((r) => r.to === e.id && r.kind !== 'mn' && r.fk.some((p) => p.child === a.id));
const entName = (items: LiveItems, id: string) => items.entities.find((e) => e.id === id)?.name ?? id;

/** 이 PK를 바로 받은 자식 FK(한 단계 — 목업 pkKids) */
export function pkKids(items: LiveItems, eid: string, aid: string): Kid[] {
  const out: Kid[] = [];
  for (const r of items.relations) {
    if (r.from !== eid || r.kind === 'mn') continue;
    const c = items.entities.find((e) => e.id === r.to);
    if (!c || c.ref) continue;
    for (const f of r.fk) {
      if (f.parent !== aid) continue;
      const x = c.attrs.find((a) => a.id === f.child);
      if (x && !out.some((o) => o.attr.id === x.id && o.ent.id === c.id)) out.push({ rel: r, ent: c, attr: x });
    }
  }
  return out;
}
export function kidsNote(kids: Kid[]): string {
  const idn = kids.filter((k) => k.attr.pk).length;
  return kids.length ? ` · 자식 FK ${kids.length}개는 일반 속성으로 남김${idn ? `(식별 관계 ${idn}개는 자식 식별자로)` : ''} · 관계 유지` : '';
}
const kidsLine = (kids: Kid[]) => {
  const idn = kids.filter((k) => k.attr.pk).length;
  return `이 PK를 받은 자식 FK ${kids.length}개는 FK만 풀리고 속성은 남습니다. 관계는 그대로입니다${idn ? ` · 식별 관계 자식 ${idn}개는 자식 식별자(PK)로 남음` : ''}`;
};
const isLastPk = (e: EntitySnap, a: AttrSnap) => a.pk && e.attrs.filter((x) => x.pk).length === 1;

/** PK 빼기 확인 띠 본문(257) */
export function pkOffText(items: LiveItems, e: EntitySnap, a: AttrSnap): string {
  return `${kidsLine(pkKids(items, e.id, a.id))}${isLastPk(e, a) ? ' · 마지막 식별자라 관계는 FK 대기가 됩니다' : ''}`;
}
/** 지움 확인 띠 본문(270 · 271 · 272) — 영향이 없으면 '' */
export function deleteText(items: LiveItems, e: EntitySnap, a: AttrSnap): string {
  const L: string[] = [];
  if (isLastPk(e, a)) L.push('마지막 식별자입니다 — 지우면 이 엔터티는 식별자 없음이 되고, 자식 관계의 FK를 만들 수 없습니다.');
  const kids = a.pk ? pkKids(items, e.id, a.id) : [];
  if (kids.length) L.push(kidsLine(kids));
  const rel = fkParentOf(e, a, items);
  if (rel) L.push(`관계 ${entName(items, rel.from)} → ${e.name}의 FK입니다. 속성만 지우면 관계는 남고 FK 누락으로 표시됩니다.`);
  return L.join(' ');
}

/** 406 KeyOps — 잠김 이유 · 지움 영향 */
export const keyOps: KeyOps = {
  pkLock: (e, a, items) => (fkParentOf(e, a, items) ? 'FK의 PK 여부는 관계 유형이 정합니다 — 관계선을 선택해 식별/비식별로 전환하세요' : null),
  nnLock: (e, a, items) => (a.pk ? 'PK는 항상 필수입니다' : fkParentOf(e, a, items) ? 'FK의 필수 여부는 관계의 선택성(부모가 반드시 있다 · 없어도 된다)이 정합니다 — 관계선을 선택해 바꾸세요' : null),
  deleteImpact: (e, a, items) => deleteText(items, e, a) || null,
};
export const isFkAttr = (items: LiveItems, e: EntitySnap, a: AttrSnap) => !!fkParentOf(e, a, items);
export const fkRelOf = fkParentOf;

/* ---------- 쓰기(사본 w 안에서) ---------- */
const relMap = (w: Y.Doc, id: string) => relationsMap(w).get(id) as YMap | undefined;
/** 관계 fk 짝 중 pred에 맞는 것을 뺀다(새 맵으로 바꿔 넣기) — 뺀 수 */
function dropPairs(w: Y.Doc, relId: string, pred: (child: string, parent: string) => boolean): number {
  const r = relMap(w, relId);
  if (!r || r.get('del')) return 0;
  const fk = r.get('fk') as Y.Map<string> | undefined;
  const keep: Array<[string, string]> = [];
  let n = 0;
  fk?.forEach((parent, child) => (pred(child, parent) ? n++ : keep.push([child, parent])));
  if (!n) return 0;
  const m = new Y.Map<string>();
  keep.forEach(([c, p]) => m.set(c, p));
  r.set('fk', m);
  return n;
}
const attrY = (w: Y.Doc, eid: string, aid: string) => {
  const a = attrsOf(w, eid)?.get(aid);
  if (!(a instanceof Y.Map) || a.get('del')) throw new Error(`속성 ${aid}가 없습니다`);
  return a;
};
const mark = (by: string, grp: string): DelMark => ({ at: new Date().toISOString(), by, grp });
/** 일반 속성 묶음 끝(PK에서 뺄 때 — 목업 placeAttr) */
const plainEnd = (attrs: Y.Map<YMap>) => lastOrd(attrs) + 1;
function pkEnd(attrs: Y.Map<YMap>, except: string): number {
  const live = (a: YMap) => !a.get('del') && a.get('id') !== except;
  const last = lastOrd(attrs, (a) => live(a) && a.get('pk') === true);
  let next = Infinity;
  attrs.forEach((a) => {
    const o = a.get('ord');
    if (live(a) && a.get('pk') !== true && typeof o === 'number' && o > last && o < next) next = o;
  });
  return next === Infinity ? last + 1 : (last + next) / 2;
}
function unFk(w: Y.Doc, kids: Kid[]) {
  for (const k of kids) dropPairs(w, k.rel.id, (c, p) => c === k.attr.id && k.rel.fk.some((f) => f.child === c && f.parent === p));
}

/** PK 끄기 — 자식 FK 짝만 빼고 이 속성은 일반 속성 묶음으로(한 갱신). 돌려준 값 = 풀린 자식 FK */
export function pkOff(doc: Y.Doc, items: LiveItems, eid: string, aid: string): Kid[] {
  const kids = pkKids(items, eid, aid);
  transactAtomic(
    doc,
    (w) => {
      unFk(w, kids);
      const a = attrY(w, eid, aid);
      a.set('pk', false);
      a.set('ord', plainEnd(attrsOf(w, eid)!));
    },
    LOCAL,
  );
  return kids;
}

/**
 * 키 속성 지움 — PK면 자식 FK 짝만 빼고(속성은 남김), opt 'rel'이면 이 FK가 속한 관계도 del 표시(그 관계의 다른 FK는 일반 속성으로).
 * 지운 관계 · 속성은 같은 묶음(grp). 돌려준 값 = 풀린 자식 FK · 지운 관계 수 · 일반 속성으로 바꾼 수
 */
export function deleteKeyAttr(doc: Y.Doc, items: LiveItems, eid: string, aid: string, by: string, opt: 'del' | 'rel'): { kids: Kid[]; rels: number; freed: number } {
  const e = items.entities.find((x) => x.id === eid)!;
  const a = e.attrs.find((x) => x.id === aid)!;
  const kids = a.pk ? pkKids(items, eid, aid) : [];
  const rels = opt === 'rel' ? items.relations.filter((r) => r.to === eid && r.kind !== 'mn' && r.fk.some((f) => f.child === aid)) : [];
  let freed = 0;
  transactAtomic(
    doc,
    (w) => {
      const grp = newId();
      unFk(w, kids);
      for (const r of rels) {
        for (const f of r.fk) {
          if (f.child === aid) continue;
          const x = attrsOf(w, eid)?.get(f.child);
          if (x instanceof Y.Map && !x.get('del')) {
            if (x.get('pk') === true) {
              x.set('pk', false);
              x.set('ord', plainEnd(attrsOf(w, eid)!));
            }
            freed++;
          }
        }
        relMap(w, r.id)!.set('del', mark(by, grp));
      }
      attrY(w, eid, aid).set('del', mark(by, grp));
      prunePairs(w);
    },
    LOCAL,
  );
  return { kids, rels: rels.length, freed };
}

/** [이 컬럼도 지우기] — 누르는 순간 다시 확인: 살아 있고 PK도 FK도 아닌 것만 지운다(447 · 323) */
export function dropPlain(doc: Y.Doc, items: LiveItems, list: Array<{ eid: string; aid: string }>, by: string): { n: number; skip: number } {
  const ok = list.filter(({ eid, aid }) => {
    const e = items.entities.find((x) => x.id === eid);
    const a = e?.attrs.find((x) => x.id === aid);
    return !!e && !!a && !a.pk && !fkParentOf(e, a, items);
  });
  if (ok.length)
    transactAtomic(
      doc,
      (w) => {
        const grp = newId();
        for (const { eid, aid } of ok) attrY(w, eid, aid).set('del', mark(by, grp));
        prunePairs(w);
      },
      LOCAL,
    );
  return { n: ok.length, skip: list.length - ok.length };
}

/** PK 켜기에 내려보낼 자식 관계(재귀 포함 · M:N 제외) */
export function pkSeeds(items: LiveItems, eid: string, aid: string): Seed[] {
  const e = items.entities.find((x) => x.id === eid);
  const a = e?.attrs.find((x) => x.id === aid);
  if (!e || !a) return [];
  return childRelsOf(items.relations, eid).map((rel) => ({ rel, key: { ...a, pk: true } }));
}

/**
 * PK 켜기 — 필수 켜짐 · PK 묶음 끝으로 · 자식에 FK(계획 rows)를 **한 갱신**으로. 계획 적용이 어긋나면(PlanIssue) 아무것도 바꾸지 않는다.
 * 계획의 미리보기 값(expect)은 PK를 켠 사본 기준으로 만든다(같은 트랜잭션).
 */
export function pkOn(doc: Y.Doc, eid: string, aid: string, rows: PlanRow[], idGen: () => string = newId): ApplyResult {
  let res: ApplyResult = { ok: true, relations: [], used: [], made: [] };
  try {
    transactAtomic(
      doc,
      (w) => {
        const a = attrY(w, eid, aid);
        if (a.get('pk') !== true) {
          a.set('ord', pkEnd(attrsOf(w, eid)!, aid));
          a.set('pk', true);
        }
        a.set('nn', true);
        if (!rows.length) return;
        const r = applyFkPlan(w, toFkPlan(w, rows, [], idGen));
        res = r;
        if (!r.ok) throw new PlanFail(r);
      },
      LOCAL,
    );
  } catch (er) {
    if (er instanceof PlanFail) return er.res;
    throw er;
  }
  return res;
}
/** 계획 적용 실패를 트랜잭션 밖으로(사본 버림) */
export class PlanFail extends Error {
  constructor(readonly res: ApplyResult) {
    super('plan');
  }
}

/** 엔터티가 지금 문서에 있나(창이 열린 동안 지워졌는지) */
export const entityLive = (doc: Y.Doc, id: string) => {
  const e = entitiesMap(doc).get(id);
  return e instanceof Y.Map && !e.get('del');
};
export { keyOf };
