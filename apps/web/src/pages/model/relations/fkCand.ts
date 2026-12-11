/**
 * FK 후보 → 관계(모델 검증 [관계 한 번에 만들기] — BH-model-482 · 483, 목업 model.html bulkFk 1338 ~ 1396줄).
 * 엑셀이 가리킨 부모(attr.fkCand = { table, column })를 물리명으로만 찾아 관계(1:N 비식별)와 FK 짝 씨앗을 만든다 — 논리명으로 넘겨짚지 않는다.
 * 문서는 FK를 관계의 fk 짝으로만 알므로, 목업의 fkMatch(r, k)는 ‘그 관계에서 부모 키 k와 짝인 자식 속성’으로 읽는다.
 */
import type * as Y from 'yjs';
import { attrsOf, newId, transactAtomic, type ApplyResult, type AttrSnap, type EntitySnap, type LiveItems, type RelationInput, type RelationSnap } from '@neodb/model-doc';
import { LOCAL } from '../collabPort';
import { PlanFail } from '../keys';
import { physFkMissing } from '../phys/physView';
import { josa } from '../../system/areaRules';
import { applyIn } from './relEdits';
import type { PlanRow, RelLike, Seed } from './relOps';

export interface FkCandPlan {
  /** 새로 만들 관계(1:N 비식별 · 자기 테이블이면 재귀 ‘상위’) */
  rels: Array<RelationInput & { id: string; from: string; to: string }>;
  seeds: Seed[];
  /** 처리하지 못한 후보 — 후보마다 이유 한 줄 */
  miss: string[];
  /** 그중 기존 관계에 이미 짝이 있어 건너뛴 수 */
  skipped: number;
  /** FK를 붙일 기존 관계 수 */
  reused: number;
}

interface Group {
  p: EntitySnap;
  c: EntitySnap;
  /** 역할 접두어(컬럼 물리명 = 접두어 + 부모 키 물리명) — 그 꼴이 아니면 null */
  pre: string | null;
  /** 부모 키 → 후보 컬럼 */
  pairs: Map<AttrSnap, AttrSnap>;
  multi: boolean;
  /** 빠진 키의 짝을 이미 나르는 기존 관계 */
  cover?: RelationSnap;
}

const up = (x: unknown) => String(x ?? '').trim().toUpperCase();
const hasPhys = (p: string) => !!p && p !== '—';
const gwa = (w: string) => josa(w, '이/가').slice(w.length);
/** 역할 접두어 — 컬럼 물리명이 부모 키 물리명으로 끝나면 그 앞, 아니면 null */
function prefixOf(a: AttrSnap, k: AttrSnap): string | null {
  const ap = up(a.phys), kp = up(k.phys);
  return ap.endsWith(kp) ? ap.slice(0, ap.length - kp.length) : null;
}

export function fkCandPlan(items: LiveItems): FkCandPlan {
  const { entities: E, relations: R } = items;
  const miss: string[] = [], unsure: string[] = [], skip: string[] = [];
  const sets: Group[] = [];
  /** 부모 → 자식마다 후보 묶음 수(미처리 묶음을 걸러내기 전 — ‘관계 하나 · 묶음 하나’ 재사용 판정) */
  const rawN = new Map<string, number>();
  const isFk = new Set(R.filter((r) => r.kind !== 'mn').flatMap((r) => r.fk.map((f) => `${r.to}|${f.child}`)));
  const pkOf = (p: EntitySnap) => p.attrs.filter((a) => a.pk);
  const mateOf = (r: RelationSnap, c: EntitySnap, k: AttrSnap) => c.attrs.find((a) => a.id === r.fk.find((f) => f.parent === k.id)?.child);
  /** 재사용할 수 있는 관계 — FK가 누락된 것만(FK 제외 · M:N · 재귀는 아님) */
  const missing = (r: RelationSnap) => r.kind !== 'mn' && !r.noFk && physFkMissing(items, r) !== null;
  const oldsOf = (p: EntitySnap, c: EntitySnap) => R.filter((r) => r.from === p.id && r.to === c.id && r.from !== r.to && missing(r));
  /** 빠진 키를 같은 접두어로 이미 나르는 관계(정확히 하나) — 그 관계의 FK 컬럼이 모두 같은 접두어일 때만 */
  const coverOf = (p: EntitySnap, c: EntitySnap, pre: string, lack: AttrSnap[]): RelationSnap | null => {
    const L = oldsOf(p, c).filter(
      (r) =>
        lack.every((k) => {
          const y = mateOf(r, c, k);
          return !!y && prefixOf(y, k) === pre;
        }) &&
        pkOf(p).every((k) => {
          const y = mateOf(r, c, k);
          return !y || prefixOf(y, k) === pre;
        }),
    );
    return L.length === 1 ? L[0]! : null;
  };

  for (const c of E) {
    if (c.ref) continue;
    const byP = new Map<string, { p: EntitySnap; list: Array<{ k: AttrSnap; a: AttrSnap }> }>();
    for (const a of c.attrs) {
      const fc = a.fkCand;
      if (!fc || isFk.has(`${c.id}|${a.id}`)) continue;
      const who = `${c.name}.${a.name}`, table = fc.table || '?', col = fc.column || '?';
      const p = fc.table ? E.find((e) => hasPhys(e.phys) && up(e.phys) === up(fc.table)) : undefined;
      if (!p) {
        miss.push(`${who} — 부모 테이블 ‘${table}’(물리명)을 이 영역에서 찾지 못했습니다`);
        continue;
      }
      const k = pkOf(p).find((z) => hasPhys(z.phys) && up(z.phys) === up(fc.column));
      if (!k) {
        miss.push(`${who} — ${p.name}(${p.phys})의 식별자에 컬럼 ‘${col}’${gwa(col)} 없습니다`);
        continue;
      }
      if (p.id === c.id && k.id === a.id) {
        miss.push(`${who} — 자기 자신을 가리킵니다(자기 식별자는 FK가 될 수 없습니다)`);
        continue;
      }
      if (!byP.has(p.id)) byP.set(p.id, { p, list: [] });
      byP.get(p.id)!.list.push({ k, a });
    }
    const groups: Group[] = [];
    for (const { p, list } of byP.values()) {
      const pairId = `${p.id}>${c.id}`;
      if (pkOf(p).length <= 1) {
        // 단일 키 = 후보마다 관계 하나(역할마다)
        rawN.set(pairId, list.length);
        for (const x of list) groups.push({ p, c, pre: prefixOf(x.a, x.k), pairs: new Map([[x.k, x.a]]), multi: false });
        continue;
      }
      // 복합 키 = 역할 접두어가 같은 후보끼리. 접두어 꼴이 아니거나 같은 키를 두 번 가리키면 짝을 정할 수 없다 — 후보 순서로 묶지 않는다
      const byPre = new Map<string, Map<AttrSnap, AttrSnap>>(), dup = new Set<string>();
      let odd = false;
      for (const x of list) {
        const pre = prefixOf(x.a, x.k);
        if (pre === null) {
          odd = true;
          miss.push(`${c.name}.${x.a.name} — ${p.name}의 복합 식별자 후보인데 컬럼 물리명이 ‘역할 접두어 + 부모 키 물리명(${x.k.phys})’ 꼴이 아니어서 짝을 정할 수 없어 만들지 않았습니다(관계를 그려 짝을 직접 정하세요)`);
          continue;
        }
        if (!byPre.has(pre)) byPre.set(pre, new Map());
        const m = byPre.get(pre)!;
        if (m.has(x.k)) dup.add(pre);
        else m.set(x.k, x.a);
      }
      rawN.set(pairId, byPre.size + (odd ? 1 : 0));
      for (const [pre, m] of byPre) {
        if (dup.has(pre)) {
          for (const x of list)
            if (prefixOf(x.a, x.k) === pre) miss.push(`${c.name}.${x.a.name} — ${p.name}의 키 ${x.k.phys}를 역할 접두어 ‘${pre || '(없음)'}’로 가리키는 후보가 둘 이상이라 짝을 정할 수 없어 만들지 않았습니다(관계를 그려 짝을 직접 정하세요)`);
          continue;
        }
        groups.push({ p, c, pre, pairs: m, multi: byPre.size > 1 });
      }
    }
    for (const s of groups) {
      const pk = pkOf(s.p), lack = pk.filter((k) => !s.pairs.has(k));
      if (!lack.length) {
        sets.push(s);
        continue;
      }
      // 키 일부만 가리키는 묶음은 나머지를 이미 나르는 기존 관계에만 — 새 관계는 부모 키를 모두 덮을 때만
      const cover = s.pre !== null ? coverOf(s.p, s.c, s.pre, lack) : null;
      if (cover) {
        sets.push({ ...s, cover });
        continue;
      }
      for (const a of s.pairs.values())
        miss.push(`${c.name}.${a.name} — ${s.multi ? `역할 접두어 ‘${s.pre || '(없음)'}’ 묶음은 ` : ''}${s.p.name}의 식별자 ${pk.length}개 중 ${lack.map((k) => k.phys).join(', ')}에 맞는 후보가 없고 같은 역할의 기존 관계도 쓸 수 없어 만들지 않았습니다(새 관계는 부모 키를 모두 덮을 때만 — 관계를 그려 짝을 직접 정하세요)`);
    }
  }

  const rels: FkCandPlan['rels'] = [];
  const seeds: Seed[] = [];
  const used = new Set<string>();
  for (const s of sets) {
    const self = s.p.id === s.c.id;
    let old: RelationSnap | null = null;
    if (s.cover) {
      if (used.has(s.cover.id)) {
        for (const a of s.pairs.values()) unsure.push(`${s.c.name}.${a.name} — 이 후보는 부모 키 일부만 가리키는데 같은 역할의 기존 관계를 쓸 수 없어 만들지 않았습니다(새 관계는 부모 키를 모두 덮을 때만 만듭니다)`);
        continue;
      }
      old = s.cover;
    } else if (!self) {
      const olds = oldsOf(s.p, s.c);
      if (olds.length) {
        // 기존 관계의 FK 컬럼이 같은 접두어를 가질 때만 그 관계로. 어느 쪽에도 FK 컬럼이 없으면 관계 하나 · 묶음 하나일 때만
        const ev = new Map(
          olds.map((r) => {
            const pres = pkOf(s.p).flatMap((k) => {
              const y = mateOf(r, s.c, k);
              return y ? [prefixOf(y, k) ?? '#none'] : [];
            });
            return [r.id, pres] as const;
          }),
        );
        const hit = olds.filter((r) => !used.has(r.id) && s.pre !== null && ev.get(r.id)!.length > 0 && ev.get(r.id)!.every((x) => x === s.pre));
        const bare = olds.filter((r) => !ev.get(r.id)!.length);
        if (hit.length === 1) old = hit[0]!;
        else if (!hit.length && bare.length === 1 && olds.length === 1 && rawN.get(`${s.p.id}>${s.c.id}`) === 1 && !used.has(bare[0]!.id)) old = bare[0]!;
        else if (hit.length || bare.length || s.pre === null) {
          for (const a of s.pairs.values()) unsure.push(`${s.c.name}.${a.name} — ${s.p.name} → ${s.c.name}에 FK가 누락된 관계가 ${olds.length}개 있는데 이 후보 묶음이 어느 관계의 짝인지 확인할 수 없어 만들지 않았습니다(관계 패널에서 FK 짝을 직접 정하세요)`);
          continue;
        }
      }
    }
    let r: RelLike;
    if (old) {
      used.add(old.id);
      r = old;
    } else {
      const made = { id: newId(), from: s.p.id, to: s.c.id, kind: 'nonid' as const, name: self ? '상위' : '', card: '0n', opt: self ? 'may' : [...s.pairs.values()].every((a) => a.nn) ? 'must' : 'may', onDelete: 'none', fk: [] };
      rels.push(made);
      r = made;
    }
    for (const [key, x] of s.pairs) {
      const had = old ? mateOf(old, s.c, key) : undefined;
      if (had) {
        skip.push(`${s.c.name}.${x.name} — 기존 관계 ${s.p.name} → ${s.c.name}${old!.name ? `(${old!.name})` : ''}에는 ${key.phys}의 FK ‘${had.name}’(${had.phys})${gwa(had.name)} 이미 있어 이 후보는 연결하지 않았습니다(FK 후보 표시는 남김)`);
        continue;
      }
      seeds.push({ rel: r, key, x });
    }
  }
  return { rels, seeds, miss: [...miss, ...unsure, ...skip], skipped: skip.length, reused: used.size };
}

/**
 * 적용 직전 다시 판정 — 해소 창이 열린 동안 후보의 부모 테이블 · 컬럼이 바뀌었으면 그 관계는 뺀다(관계 하나의 후보는 함께).
 * bad = 뺄 관계 id, miss = 새 이유 목록(바뀐 것이 없으면 계획 그대로).
 */
export function recheckCands(items: LiveItems, plan: FkCandPlan): { bad: ReadonlySet<string>; miss: string[] } {
  const now = fkCandPlan(items);
  const made = new Set(plan.rels.map((r) => r.id)), madeNow = new Set(now.rels.map((r) => r.id));
  /** 같은 후보가 지금도 같은 부모 키 · 같은(또는 똑같이 새) 관계로 가나 — 지금 판정의 관계 id */
  const at = (s: Seed): string | null => {
    const m = now.seeds.find((n) => n.x?.id === s.x?.id && n.key.id === s.key.id && n.rel.from === s.rel.from && n.rel.to === s.rel.to);
    return m && (made.has(s.rel.id) ? madeNow.has(m.rel.id) : m.rel.id === s.rel.id) ? m.rel.id : null;
  };
  const bad = new Set<string>();
  for (const id of new Set(plan.seeds.map((s) => s.rel.id))) {
    const to = plan.seeds.filter((s) => s.rel.id === id).map(at);
    if (to.includes(null) || new Set(to).size > 1) bad.add(id);
  }
  if (!bad.size) return { bad, miss: plan.miss };
  const miss = [...now.miss];
  for (const s of plan.seeds) {
    if (!bad.has(s.rel.id) || !s.x) continue;
    const e = items.entities.find((y) => y.id === s.rel.to);
    const who = `${e?.name ?? '(지운 엔터티)'}.${e?.attrs.find((a) => a.id === s.x!.id)?.name ?? s.x.name}`;
    if (!miss.some((t) => t.startsWith(`${who} — `))) miss.push(`${who} — 창을 연 사이에 후보의 부모 테이블 · 컬럼이 바뀌어 연결하지 않았습니다 — 다시 확인하세요`);
  }
  return { bad, miss };
}

/** 계획 적용 — 관계 만들기 · FK 짝 · 후보 표시 지움을 갱신 하나(되돌리기 한 번)로. 문서와 어긋나면 아무것도 바꾸지 않고 이유 */
export function applyCands(doc: Y.Doc, rows: PlanRow[], rels: Array<RelationInput & { id: string }>): ApplyResult {
  try {
    return transactAtomic(
      doc,
      (w) => {
        const r = applyIn(w, rows, rels);
        for (const row of rows) if (row.choice === 'use' && row.x) attrsOf(w, row.rel.to)?.get(row.x.id)?.delete('fkCand');
        return r;
      },
      LOCAL,
    );
  } catch (er) {
    if (er instanceof PlanFail) return er.res;
    throw er;
  }
}
