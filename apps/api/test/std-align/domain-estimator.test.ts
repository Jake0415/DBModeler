import { describe, expect, it } from 'vitest';
import type { ModelCheckModel } from '@neodb/rules';
import { DOM_BY_LAST, domainEstimator, estimateDomain } from '../../src/std-align/std-align-calc.js';

// T-P6-203 · F-607 — 도메인 추정(U-14)의 영역 관례를 모델당 한 번 센다. 결과는 고치기 전 행마다 훑던 방식과 같다

/** 고치기 전 방식(행마다 모델 전체 속성을 훑음) — 비교 기준 */
function before(name: string, model: ModelCheckModel, byName: ReadonlyMap<string, string>): string | null {
  const lastOf = (n: string) => DOM_BY_LAST.find(([x]) => n.endsWith(x));
  const hit = lastOf(name);
  if (!hit) return null;
  const conv = new Map<string, number>();
  const ex = model.extra?.attrs ?? {};
  for (const e of model.entities) for (const a of e.attrs) {
    const x = ex[a.id];
    if (x?.s !== 'ok' || !x.domain || lastOf(a.name)?.[0] !== hit[0]) continue;
    conv.set(x.domain, (conv.get(x.domain) ?? 0) + 1);
  }
  let best: string | null = null, n = 0;
  for (const [d, c] of conv) if (c > n) { best = d; n = c; }
  return best ?? byName.get(hit[1]) ?? null;
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 0x100000000);
}
const HEADS = ['고객', '주문', '상품', '부서', '계좌'];
const LASTS = [...DOM_BY_LAST.map(([x]) => x), '구분', '메모'];
function model(seed: number, nEnt: number, nAttr: number): ModelCheckModel {
  const r = rng(seed);
  const attrs: Record<string, { s?: string; domain?: string }> = {};
  const entities = Array.from({ length: nEnt }, (_, e) => ({
    id: `E${e}`, name: `엔터티${e}`, phys: '', desc: '',
    attrs: Array.from({ length: nAttr }, (_, i) => {
      const id = `A${e}_${i}`;
      const x = r();
      attrs[id] = { s: x < 0.7 ? 'ok' : 'unreg', ...(x < 0.95 ? { domain: `D-${Math.floor(r() * 6)}` } : {}) };
      return { id, name: `${HEADS[Math.floor(r() * HEADS.length)]}${LASTS[Math.floor(r() * LASTS.length)]}`, phys: '', type: null, len: null, scale: null, pk: false, nn: false, desc: '' };
    }),
  }));
  return { entities, relations: [], extra: { attrs } } as unknown as ModelCheckModel;
}
const byName = new Map(DOM_BY_LAST.map(([, d], i) => [d, `T-${i}`]));

describe('[F-607] 도메인 추정기 domainEstimator', () => {
  it('무작위 모델 10종 × 이름 전부 — 고치기 전 방식 · estimateDomain과 같은 값', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const m = model(seed, 8, 12);
      const est = domainEstimator(m, byName);
      for (const h of HEADS) for (const l of LASTS) {
        const n = `${h}${l}`;
        expect(est(n), n).toBe(before(n, m, byName));
        expect(estimateDomain(n, m, byName), n).toBe(before(n, m, byName));
      }
    }
  });

  it('측정 — 모델 속성 10,000개 · 목록 한 쪽 500행: 고치기 전 대비', () => {
    const m = model(99, 200, 50);
    const names = Array.from({ length: 500 }, (_, i) => `${HEADS[i % HEADS.length]}${LASTS[i % LASTS.length]}`);
    let t = performance.now();
    const a = names.map((n) => before(n, m, byName));
    const beforeMs = performance.now() - t;
    t = performance.now();
    const est = domainEstimator(m, byName);
    const b = names.map(est);
    const afterMs = performance.now() - t;
    console.log(`[측정 F-607] 500행 도메인 추정: 고치기 전 ${beforeMs.toFixed(0)}ms → 고친 뒤 ${afterMs.toFixed(1)}ms (속성 10,000)`);
    expect(b).toEqual(a);
    expect(afterMs).toBeLessThan(beforeMs / 10);
  });
});
