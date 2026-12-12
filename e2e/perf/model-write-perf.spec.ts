// T11 성능 — 모델 쓰기 한 건 멈춤(T-P3-952 · F-466). 따로 돌린다: npx playwright test e2e/perf/model-write-perf.spec.ts --workers=1
// - model-doc의 모든 쓰기는 transactAtomic(사본에 전체 문서를 인코딩 · 적용한 뒤 차이를 원래 문서에 적용) 한 번이다. 문서가 클수록 쓰기 한 건이 오래 멈춘다.
// - 300 · 500 엔터티 × 10 속성 문서(보기 1개, 위치 모두 있음)에서 속성 설명 하나 고치기 · 엔터티 하나 옮기기를 60번씩 재고(앞 10번 데우기 제외) p50 · p95를 적는다.
// - 확정 숫자가 없다 → 참고선 300 엔터티 p95 < 100ms(화면 응답 예산 RAIL 100ms). 넘으면 경고 주석만 단다(D-117 — P6 F-1247, 막지 않음).
// - 브라우저 · DB를 쓰지 않는 순수 계산(Node). 브라우저 쓰기 경로(공동 편집 문서)와 같은 함수다.
import { performance } from 'node:perf_hooks';
import { expect, test } from '@playwright/test';
import * as Y from 'yjs';
import { addEntity, addView, setAttr, setPositions } from '../../packages/model-doc/src/index';

const REF_MS = 100;
const r1 = (x: number) => Math.round(x * 10) / 10;
const pct = (xs: number[], q: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil(s.length * q) - 1))]!;
};

test('[T11][F-466] 300 · 500 엔터티 모델 — 쓰기 한 건(속성 고치기 · 위치 옮기기) 멈춤 p95', () => {
  test.setTimeout(300_000);
  const lines: string[] = [];
  let worst300 = 0;
  // yjs는 같은 clientID의 갱신을 받으면 경고를 찍는다(transactAtomic 사본이 원래 문서와 같은 clientID) — 측정 중 콘솔 출력 비용을 빼려고 잠시 막고 횟수만 센다
  const warn = console.warn, log = console.log;
  let warned = 0;
  console.warn = () => { warned++; };
  console.log = () => { warned++; };
  try {
    for (const n of [300, 500]) {
      const doc = new Y.Doc();
      const view = addView(doc, { name: '전체' });
      const ids: Array<{ e: string; a: string }> = [];
      for (let i = 0; i < n; i++) {
        const e = addEntity(doc, { name: `엔터티${i}`, phys: `TB_E${i}`, attrs: Array.from({ length: 10 }, (_, k) => ({ name: `속성${i}_${k}`, phys: `COL_${i}_${k}`, type: 'VARCHAR2', len: 100 })) });
        ids.push({ e, a: '' });
      }
      const em = doc.getMap<Y.Map<unknown>>('entities');
      for (const x of ids) x.a = [...(em.get(x.e)!.get('attrs') as Y.Map<unknown>).keys()][0]!;
      setPositions(doc, view, new Map(ids.map((x, i) => [x.e, { x: (i % 20) * 300, y: Math.floor(i / 20) * 200 }])));
      const bytes = Y.encodeStateAsUpdate(doc).length;
      const edit: number[] = [];
      const move: number[] = [];
      for (let i = 0; i < 60; i++) {
        const x = ids[(i * 37) % n]!;
        let t = performance.now();
        setAttr(doc, x.e, x.a, { desc: `설명 ${i}` });
        edit.push(performance.now() - t);
        t = performance.now();
        setPositions(doc, view, new Map([[x.e, { x: i * 3, y: i * 5 }]]));
        move.push(performance.now() - t);
      }
      // 고친 값이 실제로 들어갔다(측정이 빈 동작이 아님)
      const last = ids[(59 * 37) % n]!;
      expect(((em.get(last.e)!.get('attrs') as Y.Map<Y.Map<unknown>>).get(last.a)!).get('desc')).toBe('설명 59');
      const e = edit.slice(10), m = move.slice(10);
      if (n === 300) worst300 = Math.max(pct(e, 0.95), pct(m, 0.95));
      lines.push(`${n} 엔터티(${(bytes / 1024).toFixed(0)}KB) 속성 고치기 p50 ${r1(pct(e, 0.5))} · p95 ${r1(pct(e, 0.95))}ms / 위치 옮기기 p50 ${r1(pct(m, 0.5))} · p95 ${r1(pct(m, 0.95))}ms`);
      doc.destroy();
    }
  } finally {
    console.warn = warn;
    console.log = log;
  }
  const msg = `${lines.join(' / ')} · yjs clientID 경고 ${warned}번 — 참고선 300 엔터티 p95 < ${REF_MS}ms`;
  console.log(`[쓰기 멈춤] ${msg}`);
  test.info().annotations.push({ type: 'perf 쓰기 멈춤', description: msg });
  // D-117 — 참고선 초과는 P6(F-1247: 그림자 문서 · 상태 벡터 차분)로 미뤘다. 값을 기록하고 경고 주석만 단다(막지 않음)
  expect(worst300, '쓰기 멈춤을 쟀다').toBeGreaterThan(0);
  if (worst300 >= REF_MS) {
    const w = `F-1247 · D-117 — 300 엔터티 쓰기 한 건 p95 ${r1(worst300)}ms ≥ 참고선 ${REF_MS}ms(P6)`;
    console.log(`[경고] ${w}`);
    test.info().annotations.push({ type: 'warning', description: w });
  }
});
