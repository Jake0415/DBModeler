import { describe, expect, it } from 'vitest';
import { decomposeName, type CheckCtxInput } from '@neodb/rules';
import { decomposeCached, decomposeIndex } from '../../src/common/decompose-index.js';
import { importStdOf, stdEstOf } from '../../src/model-imports/std-est.js';

// T-P6-203 — 분해 색인(F-749 · F-1728 · F-607): 원래 decomposeName과 같은 결과 · 같은 입력을 여러 이름에 쓸 때 사전 맵 · 정렬을 되풀이하지 않는다

/** 시드 고정 난수(같은 시험 = 같은 입력) */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 0x100000000);
}
const SYL = ['고', '객', '명', '부', '서', '코', '드', '번', '호', '일', '자', '금', '액', '주', '문', '상', '품', '가'];
type Entry = CheckCtxInput['dict'][number];
const entry = (i: number, name: string, abbr: string, status: string, kind = 'word'): Entry =>
  ({ id: `W-${i}`, kind, name, abbr, ver: i % 3, status, syn: [], forbid: [], isFormat: false }) as unknown as Entry;

/** 무작위 사전 — 같은 이름 여러 번(마지막 값이 이김) · 사용 중지 · 단어 아닌 항목 · 빈 이름 · 결재 중 신규 단어(같은 이름 포함) */
function randomCtx(seed: number, nWords: number, nOpen: number): CheckCtxInput {
  const r = rng(seed);
  const pickName = () => Array.from({ length: 1 + Math.floor(r() * 3) }, () => SYL[Math.floor(r() * SYL.length)]).join('');
  const dict: Entry[] = [];
  for (let i = 0; i < nWords; i++) {
    const x = r();
    dict.push(entry(i, x < 0.01 ? '' : pickName(), `A${i}`, x < 0.15 ? 'retired' : 'active', x > 0.95 ? 'term' : 'word'));
  }
  const open = Array.from({ length: nOpen }, (_, i) => ({ doc: null, item: { key: `o${i}`, kind: r() < 0.8 ? 'word' : 'term', op: r() < 0.9 ? 'add' : 'change', name: pickName(), abbr: `O${i}` } }));
  return { dict, open: open as unknown as CheckCtxInput['open'] };
}

describe('분해 색인 decomposeIndex — 원래 decomposeName(name, ctx, [])과 같은 결과', () => {
  it('[F-749][F-1728] 무작위 사전 20종 × 이름 200개 — parts · sus가 모두 같다(같은 이름 겹침 · 사용 중지 · 결재 중 단어 · 모르는 글자 포함)', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const ctx = randomCtx(seed, 60, 15);
      const idx = decomposeIndex(ctx);
      const r = rng(seed * 7);
      for (let k = 0; k < 200; k++) {
        const name = Array.from({ length: 1 + Math.floor(r() * 7) }, () => (r() < 0.1 ? 'x' : SYL[Math.floor(r() * SYL.length)])).join('');
        expect(idx(name), `${seed}:${name}`).toEqual(decomposeName(name, ctx, []));
        expect(decomposeCached(name, ctx), `${seed}:${name}`).toEqual(decomposeName(name, ctx, []));
      }
    }
  });

  it('decomposeCached — 같은 ctx 객체의 dict 배열이 바뀌면 다시 만든다', () => {
    const ctx: CheckCtxInput = { dict: [entry(1, '고객', 'CUST', 'active')], open: [] };
    expect(decomposeCached('고객', ctx).parts[0]).toMatchObject({ w: '고객', abbr: 'CUST' });
    ctx.dict = [entry(2, '고객', 'CS', 'active')];
    expect(decomposeCached('고객', ctx).parts[0]).toMatchObject({ w: '고객', abbr: 'CS' });
  });
});

describe('[F-1728][F-749] 측정 — 단어 5,000 · 고유 논리명 10,000', () => {
  const r = rng(42);
  const dict: Entry[] = [];
  const seen = new Set<string>();
  while (dict.length < 5000) {
    const n = Array.from({ length: 2 + Math.floor(r() * 2) }, () => String.fromCharCode(0xac00 + Math.floor(r() * 400))).join('');
    if (seen.has(n)) continue;
    seen.add(n);
    dict.push(entry(dict.length, n, `W${dict.length}`, 'active'));
  }
  const names = Array.from({ length: 10000 }, (_, i) => `${dict[i % 5000]!.name}${dict[(i * 7) % 5000]!.name}${i}`);
  const ctx: CheckCtxInput = { dict, open: [] };

  it('stdEstOf(계획 응답 stdEst) · importStdOf(커밋 표준 상태)가 각각 1.5초 안(고치기 전 약 4.8초 이상)', () => {
    let t = performance.now();
    const est = stdEstOf(names, new Set(), ctx, 0);
    const estMs = performance.now() - t;
    t = performance.now();
    const marks = importStdOf(names, new Set(), ctx);
    const markMs = performance.now() - t;
    console.log(`[측정 F-1728] stdEstOf ${estMs.toFixed(0)}ms · importStdOf ${markMs.toFixed(0)}ms (단어 5,000 · 이름 10,000)`);
    expect(est.cols).toBe(10000);
    expect(Object.keys(marks)).toHaveLength(10000);
    expect(estMs).toBeLessThan(1500);
    expect(markMs).toBeLessThan(1500);
  });
});
