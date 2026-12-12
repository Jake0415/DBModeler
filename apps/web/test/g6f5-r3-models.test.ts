// T-P3-G6F5 수정 4 — 요청 순서 경합을 상태 모델 하나로(조정자 원인 점검 · 재리뷰 3 R3-01 · R3-02).
// ① 새 용어 폼 분석(termAnalysis): 무작위 순서의 입력 · [고치기] · 되돌림과 늦은 응답 조합에서도 확인 전 의심 분해는 담기지 않는다(불변식).
// ② 거절 사본(goneSnaps): 403을 받은 시각 뒤에 받은 목록이 그 사본을 다시 줄 때만 다시 보인다.
import { describe, expect, it } from 'vitest';
import type { Analysis } from '../src/pages/dictionary/request/check';
import { TERM_AN0, termAddBlock, termAnStep, termAnView, type TermAn, type TermAnEvent } from '../src/pages/dictionary/request/termAnalysis';
import { denySnap, forgetSnaps, goneSplit, listSnapIdsOf, type GoneSnaps } from '../src/pages/outputs/goneSnaps';

const SUS: Analysis = { abbr: 'CUST_FLR', parts: [{ w: '고객', abbr: 'CUST', ok: true }, { w: '층', abbr: 'FLR', ok: true }], ok: true, unknown: [], pending: [], sus: true };
const PLAIN: Analysis = { ...SUS, sus: false };
const run = (evs: readonly TermAnEvent[], s: TermAn = TERM_AN0) => evs.reduce(termAnStep, s);
const block = (s: TermAn, form = s.name) => termAddBlock(termAnView(s, form, false, () => null), false);

/** 시드 고정 난수(mulberry32) — 실패하면 같은 순서로 다시 재현된다 */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('새 용어 폼 분석 — 요청 회차 하나로 판정(R3-02)', () => {
  it('[G6F5-R3-02][BH-dictionary-221] 바구니 [고치기]로 B → A를 빠르게 불러와도 옛 A 응답으로 담기 대기가 풀리지 않는다', () => {
    // A 분석 · 응답(의심 아님) 받음 → [고치기] B → 곧바로 [고치기] A → 옛 A 응답이 늦게 다시 와도 지금 회차가 아니다
    let s = run([{ t: 'start', name: '고객층' }, { t: 'done', req: 1 }, { t: 'srv', req: 1, a: PLAIN }]);
    expect(block(s)).toBeNull();
    s = run([{ t: 'start', name: '고객' }, { t: 'start', name: '고객층' }], s);
    expect(s.req).toBe(3);
    expect(block(s)).toBe('wait');
    s = run([{ t: 'done', req: 3 }, { t: 'srv', req: 1, a: PLAIN }], s);
    expect(block(s)).toBe('wait');
    // 지금 회차의 응답이 의심 분해 — 확인 전에는 막고, 확인하면 풀린다
    s = termAnStep(s, { t: 'srv', req: 3, a: SUS });
    expect(block(s)).toBe('sus');
    expect(termAnView(s, s.name, false, () => null).analysis).toBe(SUS);
    s = termAnStep(s, { t: 'confirm', req: 3 });
    expect(block(s)).toBeNull();
  });

  it('[G6F5-R3-02][BH-dictionary-220] 같은 이름으로 돌아와도 확인값 · 응답을 다시 받는다 · 옛 회차 확인은 버린다 · 폼 이름이 분석 이름과 다르면 분석 중', () => {
    let s = run([{ t: 'start', name: '고객층' }, { t: 'done', req: 1 }, { t: 'srv', req: 1, a: SUS }, { t: 'confirm', req: 1 }]);
    expect(block(s)).toBeNull();
    s = run([{ t: 'start', name: ' 고객층 ' }, { t: 'done', req: 2 }, { t: 'confirm', req: 1 }], s);
    expect(s).toMatchObject({ name: '고객층', ok: false, srv: undefined });
    expect(block(s)).toBe('wait');
    s = termAnStep(s, { t: 'srv', req: 2, a: SUS });
    expect(block(s)).toBe('sus');
    // 폼 이름만 바뀌고 아직 분석이 시작되지 않았으면 담지 않는다
    expect(termAnView(s, '고객', false, () => null).busy).toBe(true);
    expect(block(s, '고객')).toBe('wait');
    // 사전 문맥이 있으면 그 자리의 분석 — 의심 확인은 같은 회차에서만
    const local = run([{ t: 'start', name: '고객층' }, { t: 'done', req: 1 }]);
    expect(termAddBlock(termAnView(local, '고객층', true, () => SUS), true)).toBe('sus');
    expect(termAddBlock(termAnView(termAnStep(local, { t: 'confirm', req: 1 }), '고객층', true, () => SUS), true)).toBeNull();
  });

  it('[G6F5-R3-02][BH-dictionary-221] 불변식 — 무작위 순서(입력 · [고치기] · 되돌림)와 늦은 응답 조합에서 확인 전 의심 분해는 담기지 않는다', () => {
    const NAMES = ['고객층', '고객', ' 고객층 ', '층고객', ''];
    let addable = 0;
    for (let seed = 1; seed <= 3000; seed++) {
      const r = rng(seed);
      const pick = <T>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)]!;
      let s = TERM_AN0;
      let prev = '';
      // 지금 회차의 실제 기록 — 마지막 응답 · 그 응답 뒤 확인
      let got: Analysis | null | undefined;
      let confirmedAfter = false;
      const log: string[] = [];
      for (let step = 0; step < 40; step++) {
        const k = r();
        let e: TermAnEvent;
        if (k < 0.15) e = { t: 'start', name: pick(NAMES) }; // 입력
        else if (k < 0.25) e = { t: 'start', name: pick(NAMES.slice(0, 4)) }; // 바구니 [고치기] · 다른 이름 불러오기
        else if (k < 0.3) e = { t: 'start', name: prev }; // 되돌림
        else if (k < 0.5) e = { t: 'done', req: 1 + Math.floor(r() * (s.req + 1)) };
        else if (k < 0.8) e = { t: 'srv', req: Math.max(0, s.req - Math.floor(r() * 3)), a: pick([SUS, PLAIN, null]) }; // 늦은 응답 포함
        else e = { t: 'confirm', req: Math.max(0, s.req - Math.floor(r() * 2)) };
        log.push(JSON.stringify(e));
        if (e.t === 'start') {
          prev = s.name;
          got = undefined;
          confirmedAfter = false;
        } else if (e.t === 'srv' && e.req === s.req) {
          got = e.a;
          confirmedAfter = false;
        } else if (e.t === 'confirm' && e.req === s.req && got !== undefined) confirmedAfter = true;
        s = termAnStep(s, e);
        if (!s.name || block(s) !== null) continue;
        addable += 1;
        // 담을 수 있으면 — 지금 회차의 응답을 받았고, 그 응답이 의심 분해면 받은 뒤 확인했다
        const ok = got !== undefined && (!(got?.ok && got.sus) || confirmedAfter);
        if (!ok) throw new Error(`seed ${seed}: 확인 전 담기 가능\n${log.join('\n')}`);
      }
    }
    // 시험이 담을 수 있는 상태를 실제로 많이 거쳤다(빈 시험이 아님)
    expect(addable).toBeGreaterThan(1000);
  });
});

describe('거절 사본 — 403을 받은 시각 뒤에 받은 목록으로만 되살린다(R3-01)', () => {
  const S = 'AP-2026-0040';
  it('[G6F5-R3-01][BH-outputs-031] 목록 도착 → 403 → 같은 목록 · 만들기 중 먼저 온 목록이면 숨김 / 거절 뒤 받은 새 목록이 그 사본을 주면 복원', () => {
    const vers = [
      { state: 'review', docId: S },
      { state: 'confirmed', docId: 'AP-2026-0012' },
    ] as const;
    expect(listSnapIdsOf(vers)).toEqual([S]);
    expect(listSnapIdsOf(null)).toEqual([]);
    // 목록(100) → 만들기 요청 중 먼저 도착한 목록(150) → 403(200)
    let g: GoneSnaps = denySnap(new Map(), S, 200);
    expect([...goneSplit(g, { at: 100, ids: [S] }).hidden]).toEqual([S]);
    expect([...goneSplit(g, { at: 150, ids: [S] }).hidden]).toEqual([S]);
    expect([...goneSplit(g, { at: 200, ids: [S] }).hidden]).toEqual([S]);
    expect([...goneSplit(g, null).hidden]).toEqual([S]);
    // 거절 뒤 받은 목록이 그 사본을 주지 않으면 그대로 숨김
    expect([...goneSplit(g, { at: 300, ids: [] }).hidden]).toEqual([S]);
    // 거절 뒤 받은 목록이 그 사본을 다시 주면 복원 — 기록을 지운다
    const sp = goneSplit(g, { at: 300, ids: [S] });
    expect(sp.hidden.size).toBe(0);
    expect(sp.back).toEqual([[S, 200]]);
    expect(forgetSnaps(g, sp.back).size).toBe(0);
    // 판정한 뒤 또 거절받았으면(시각이 바뀜) 지우지 않는다 · 더 이른 거절로 늦은 기록을 덮지 않는다
    g = denySnap(g, S, 400);
    expect(forgetSnaps(g, sp.back).get(S)).toBe(400);
    expect(denySnap(g, S, 250).get(S)).toBe(400);
  });
});
