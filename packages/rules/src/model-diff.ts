import { MODEL_DIFF_KEYS, type ModelDiffCount } from '@neodb/domain';
import type { ModelCheckModel } from './model-check.js';
import { typeStr } from './model-rules.js';

/**
 * 확정본 대비 비교 수(T-P2-602a2 — 목업 app.js docDiffCount 2186 ~ 2191줄 · confirmedDiff 1782줄 .count). 순수 함수(DB · model-doc 없음).
 * 입력 = modelCheck와 같은 평범한 객체 꼴(ModelCheckModel — 엔터티 · 속성 · 관계 + extra). 짝짓기는 **안정 id로만**(이름 짝짓기 없음):
 *  - 'E:<엔터티 id>' = 엔터티 칸(속성 · 배치 제외) + extra.entities[id] · 'A:<엔터티 id>:<속성 id>' = 속성 칸 + extra.attrs[id] · 'R:<관계 id>' = 관계 칸 + extra.relations[id].
 *  - 지운 항목(del 있음)은 넣기 전에 거른다 · 칸 순서만 다른 값은 같다.
 *  - 참조 엔터티: 두 문서 중 **어느 한쪽에서라도** 참조(ref)인 엔터티 id는 그 엔터티와 속성을 양쪽 모두 세지 않는다(목업 refs = 두 문서 참조 id 합 · 2187줄). 관계는 센다.
 *  - 속성 타입은 typeStr로 정규화해 비교한다(목업 recoveryItems 1981줄 — type · len · scale → 'V(10)' 한 칸): 'V(10)'과 'V' + 길이 10은 같다.
 * 쓰는 곳: 603 PN-38 ‘확정본 대비’(FE — 기준 사본 modelVersionsGetSnapshot(ver = baseVer) + 지금 문서) · 602 신청 시점 기록 diffCount(vN-1 대비, BH-approvals-076).
 */
const canon = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.keys(v).sort().reduce<Record<string, unknown>>((o, k) => { const x = (v as Record<string, unknown>)[k]; if (x !== undefined) o[k] = canon(x); return o; }, {}) : v;
const sig = (v: unknown): string => JSON.stringify(canon(v));

/** 살아 있는 참조 엔터티 id(목업은 liveModel 뒤 e.ref로 모은다) */
const refIds = (m: ModelCheckModel): string[] => m.entities.filter((e) => e.del == null && e.ref).map((e) => e.id);

function items(m: ModelCheckModel, refs: ReadonlySet<string>): Map<string, string> {
  const out = new Map<string, string>();
  const ex = m.extra ?? {};
  for (const e of m.entities) {
    if (e.del != null || refs.has(e.id)) continue;
    const { attrs, del: _d, ...rest } = e;
    out.set(`E:${e.id}`, sig({ ...rest, x: ex.entities?.[e.id] }));
    for (const a of attrs) {
      if (a.del != null) continue;
      const { del: _ad, ...ar } = a;
      // 타입이 있으면 typeStr 한 칸으로(len · scale은 그 안에 — 목업 c.t != null일 때만)
      const norm = ar.type == null ? ar : { ...ar, type: typeStr(a), len: undefined, scale: undefined };
      out.set(`A:${e.id}:${a.id}`, sig({ ...norm, x: ex.attrs?.[a.id] }));
    }
  }
  for (const r of m.relations) {
    if (r.del != null) continue;
    const { del: _rd, ...rr } = r;
    out.set(`R:${r.id}`, sig({ ...rr, x: ex.relations?.[r.id] }));
  }
  return out;
}

/** base(기준 확정본)에서 cur(지금)로 무엇이 달라졌는지 센다 */
export function modelDiffCount(base: ModelCheckModel, cur: ModelCheckModel): ModelDiffCount {
  const refs = new Set([...refIds(base), ...refIds(cur)]);
  const A = items(base, refs);
  const B = items(cur, refs);
  const n = Object.fromEntries(MODEL_DIFF_KEYS.map((k) => [k, 0])) as ModelDiffCount;
  for (const k of new Set([...A.keys(), ...B.keys()])) {
    const a = A.get(k);
    const b = B.get(k);
    if (a === b) continue;
    const op = a === undefined ? 'add' : b === undefined ? 'del' : 'chg';
    n[`${op}${k[0]}` as keyof ModelDiffCount]++;
  }
  n.total = MODEL_DIFF_KEYS.reduce((s, k) => s + n[k], 0);
  return n;
}

/** 목업 n.text — ‘엔터티 +n −n · 속성 … · 관계 … · 변경 n’, 바뀐 것이 없으면 ‘바뀐 곳 없음’ */
export function modelDiffText(n: ModelDiffCount): string {
  if (!n.total) return '바뀐 곳 없음';
  const pm = (p: number, m: number) => `${p ? ` +${p}` : ''}${m ? ` −${m}` : ''}` || ' 0';
  return [`엔터티${pm(n.addE, n.delE)}`, `속성${pm(n.addA, n.delA)}`, `관계${pm(n.addR, n.delR)}`, `변경 ${n.chgE + n.chgA + n.chgR}`].join(' · ');
}
