/**
 * 엑셀 논리명 · 설명 불일치 — 고른 값 판정과 반영(목업 model.html xdiffPick 1458 ~ 1493줄, BH-model-489).
 * 문서의 불일치 표시(xDiff)는 엔터티에만 있다(model-doc EntitySnap.xDiff).
 */
import { entitiesMap, transactAtomic } from '@neodb/model-doc';
import { modelCheckInvariants, type ModelCheckInvariant, type ModelCheckModel } from '@neodb/rules';
import type * as Y from 'yjs';
import { LOCAL } from '../model/collabPort';
import { movedField, type SeenField } from './fieldEdits';
import type { ModelCheckItems } from './modelCheckPort';

/** 엑셀의 다른 값(후보) — 창에 보인 것 */
export interface XdiffAlts {
  n: readonly string[];
  d: readonly string[];
}
/** 행 하나의 고른 값 — name · desc는 사용자가 바꾸기로 고른 칸만, seen · alts = 창에 보인 칸의 값 · 후보 목록 */
export interface XdiffPick {
  e: string;
  name?: string;
  desc?: string;
  seen: SeenField[];
  alts: XdiffAlts;
}

const altsKey = (x: XdiffAlts) => JSON.stringify([x.n, x.d]);
/** 쓰기 직전 — 그사이 동료가 정리했거나(표시 없음) 창에 보인 값 · 후보 목록이 바뀐 행 */
export const xdiffMoved = (items: ModelCheckItems, plan: readonly XdiffPick[]): XdiffPick[] =>
  plan.filter((p) => {
    const x = items.entities.find((e) => e.id === p.e)?.xDiff;
    return !x || altsKey(x) !== altsKey(p.alts) || p.seen.some((s) => movedField(items, s));
  });

const trim = (v: unknown) => String(v ?? '').trim();
const up = (v: unknown) => trim(v).toUpperCase();

/** 위반 열쇠 — 종류 · 대상 · 내용 + 겹치는 상대 집합(상대만 바뀌어도 새 위반) */
function keyOf(v: ModelCheckInvariant, ents: ModelCheckItems['entities']): string {
  const own = ents.filter((x) => !x.ref), e = own.find((x) => x.id === v.e);
  const mates = !e
    ? []
    : v.code === 'dupEnt'
      ? own.filter((x) => trim(x.name) === trim(e.name)).map((x) => x.id)
      : v.code === 'dupTable'
        ? own.filter((x) => up(x.phys) === up(e.phys)).map((x) => x.id)
        : e.attrs.filter((x) => up(x.phys) === up(e.attrs.find((y) => y.id === v.ai)?.phys)).map((x) => x.id);
  return JSON.stringify([v.code, v.e, v.a, v.ai, v.msg, [...mates].sort()]);
}

/** 고른 값을 모두 넣은 결과에 새 위반이 생기거나, 이름을 바꾸는 엔터티에 이름 중복이 남으면 그 문구(막음) — 아니면 null */
export function xdiffBad(items: ModelCheckItems, plan: readonly XdiffPick[]): string | null {
  const pick = new Map(plan.flatMap((p) => (p.name === undefined ? [] : [[p.e, p.name] as const])));
  const next = items.entities.map((e) => (pick.has(e.id) ? { ...e, name: pick.get(e.id)! } : e));
  const of = (entities: ModelCheckItems['entities']) => modelCheckInvariants({ entities, relations: items.relations } as ModelCheckModel);
  const was = new Map<string, number>();
  for (const v of of(items.entities)) {
    const k = keyOf(v, items.entities);
    was.set(k, (was.get(k) ?? 0) + 1);
  }
  const moved = new Set(items.entities.filter((e) => pick.has(e.id) && pick.get(e.id) !== e.name).map((e) => e.id));
  const bad = of(next).filter((v) => {
    const k = keyOf(v, next), n = was.get(k) ?? 0;
    if (n && !(v.code === 'dupEnt' && moved.has(v.e))) {
      was.set(k, n - 1);
      return false;
    }
    return true;
  });
  return bad.length ? `이 값으로는 정리할 수 없습니다 — ${bad[0]!.msg}${bad.length > 1 ? ` 외 ${bad.length - 1}건` : ''}. 다른 값을 고르세요` : null;
}

/** 고른 칸만 반영 + 불일치 표시 지움(갱신 하나). 정리한 수 — 바뀐 행(xdiffMoved)은 부르는 쪽이 먼저 뺀다 */
export function applyXdiff(doc: Y.Doc, plan: readonly XdiffPick[]): number {
  return transactAtomic(
    doc,
    (w) => {
      let n = 0;
      for (const p of plan) {
        const e = entitiesMap(w).get(p.e);
        if (!e || e.get('del') || !e.get('xDiff')) continue;
        if (p.name !== undefined && e.get('name') !== p.name) e.set('name', p.name);
        if (p.desc !== undefined && (e.get('desc') ?? '') !== p.desc) e.set('desc', p.desc);
        e.delete('xDiff');
        n++;
      }
      return n;
    },
    LOCAL,
  );
}
