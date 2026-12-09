// ‘처음 표준화’ 진행 띠(목업 app.js flowBand 1870 ~ 1892줄 · standardize.html 127 ~ 132 · 302 · 357줄) — 보이는 조건 · 단계 판정 · 단계 문구 · 닫기 저장.
// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { bandClosed, bandCur, bandShown, bandSteps, closeBand, type BandInput } from '../../src/pages/standardize/band';
import { countsOf, row } from './stdServer';
import type { StdJudgeCounts } from '@neodb/domain';

const C = (o: Partial<StdJudgeCounts>): StdJudgeCounts => ({ ...countsOf([]), ...o });
const base = (o: Partial<BandInput> = {}): BandInput => ({
  area: 'a2',
  state: 'edit',
  counts: C({}),
  ents: 2,
  attrs: 5,
  noRole: false,
  noSubmit: false,
  noPrimary: false,
  ...o,
});

afterEach(() => localStorage.clear());

describe('진행 띠 — 보이는 조건', () => {
  it('[BH-standardize-054] 확정한 적 없는 영역(baseVer 없음 · 작업 중 · 결재 중)에만 보인다', () => {
    expect(bandShown({ ver: 1, state: 'edit', baseVer: null, rev: 1, work: null }, false, false)).toBe(true);
    expect(bandShown({ ver: 1, state: 'review', baseVer: null, rev: 1, work: null }, false, false)).toBe(true);
    // 확정한 적 있는 영역 — 안 보임
    expect(bandShown({ ver: 4, state: 'edit', baseVer: 3, rev: 1, work: null }, false, false)).toBe(false);
    expect(bandShown({ ver: 1, state: 'confirmed', baseVer: null, rev: 1, work: null }, false, false)).toBe(false);
    // 사용 중지 영역 · 닫은 영역 — 안 보임
    expect(bandShown({ ver: 1, state: 'edit', baseVer: null, rev: 1, work: null }, true, false)).toBe(false);
    expect(bandShown({ ver: 1, state: 'edit', baseVer: null, rev: 1, work: null }, false, true)).toBe(false);
  });
  it('[BH-standardize-054] [닫기]는 사용자 · 영역별로 저장된다', () => {
    expect(bandClosed('u1', 'a2')).toBe(false);
    closeBand('u1', 'a2');
    expect(bandClosed('u1', 'a2')).toBe(true);
    expect(bandClosed('u1', 'a1')).toBe(false);
    expect(bandClosed('u2', 'a2')).toBe(false);
    localStorage.setItem('neodb-flow-off-u3', '{깨짐');
    expect(bandClosed('u3', 'a2')).toBe(false);
    closeBand('u3', 'a2');
    expect(bandClosed('u3', 'a2')).toBe(true);
  });
});

describe('진행 띠 — 단계 판정', () => {
  it('[BH-standardize-054] 엔터티 없음 1 → 사전에 있음 2 → 남은 미준수 3 → 4', () => {
    expect(bandCur({ ents: 0, apply: 3, left: 2 })).toBe(1);
    expect(bandCur({ ents: 2, apply: 3, left: 2 })).toBe(2);
    expect(bandCur({ ents: 2, apply: 0, left: 2 })).toBe(3);
    expect(bandCur({ ents: 2, apply: 0, left: 0 })).toBe(4);
  });
});

describe('진행 띠 — 단계 문구', () => {
  it('[BH-standardize-054] ② 단계 — 끝난 단계 ✓ + 건수, 표준 맞추기에서는 ‘아래 목록에서 … 반영’ 안내', () => {
    const s = bandSteps(base({ counts: C({ okapply: 2, comb: 1, unreg: 1, rule: 1, req: 1, left: 3 }) }));
    expect(s.cur).toBe(2);
    expect(s.steps.map((x) => [x.name, x.text, x.state])).toEqual([
      ['모델 등록', '엔터티 2 · 속성 5', 'done'],
      ['표준 입히기', '사전에 있음 2', 'cur'],
      ['남은 용어', '조합 가능 1 · 미등록 단어 · 기준 위반 2 · 신청 중 1', 'todo'],
      ['검증 · 신청', '모델 검증에서 확인', 'todo'],
    ]);
    expect(s.steps[1]!.acts).toEqual([{ t: 'note', text: '아래 목록에서 [사전에 있음]을 골라 [선택 적용]' }]);
    expect(s.steps[0]!.acts).toEqual([]);
    expect(s.why).toBe('');
  });
  it('[BH-standardize-054] ① 단계 — 모델 엑셀로 시작(보조 버튼)', () => {
    const s = bandSteps(base({ ents: 0, attrs: 0 }));
    expect(s.steps[0]!.text).toBe('아직 엔터티가 없습니다');
    expect(s.steps[0]!.acts).toEqual([{ t: 'btn', href: '/import-excel?area=a2', label: '모델 엑셀로 시작', primary: false }]);
    expect(s.steps[1]!.text).toBe('사전에 있음 0');
    expect(s.steps[2]!.text).toBe('남은 용어 없음');
  });
  it('[BH-standardize-054] ③ 단계 — 용어 자동분석(주 버튼), 승인 건 반영 안내, 기준 위반만 남으면 기준 위반 보기', () => {
    const s = bandSteps(base({ counts: C({ comb: 1, unreg: 1, left: 2, done: 2 }) }));
    expect(s.cur).toBe(3);
    expect(s.steps[2]!.acts).toEqual([
      { t: 'note', text: '승인 2건 반영 가능 — ', link: { href: '/standardize?area=a2&f=todo', label: '표준 맞추기에서 반영' } },
      { t: 'btn', href: '/term-wizard?area=a2&from=standardize', label: '용어 자동분석', primary: true },
    ]);
    const r = bandSteps(base({ counts: C({ rule: 2, left: 2 }) }));
    expect(r.steps[2]!.acts).toEqual([{ t: 'btn', href: '/standardize?area=a2&f=rule', label: '검수 기준 위반 보기', primary: true }]);
  });
  it('[BH-standardize-054] 화면의 주 버튼이 보이면 띠 버튼은 보조(noPrimary)', () => {
    const s = bandSteps(base({ noPrimary: true, counts: C({ comb: 1, left: 1 }) }));
    expect(s.steps[2]!.acts).toEqual([{ t: 'btn', href: '/term-wizard?area=a2&from=standardize', label: '용어 자동분석', primary: false }]);
  });
  it('[BH-standardize-054] ④ 단계 — 모델 검증 · 확정 신청, 신청 권한 없으면 모델 검증', () => {
    expect(bandSteps(base()).steps[3]!.acts).toEqual([{ t: 'btn', href: '/model?area=a2&check=1', label: '모델 검증 · 확정 신청', primary: true }]);
    expect(bandSteps(base({ noSubmit: true })).steps[3]!.acts).toEqual([{ t: 'btn', href: '/model?area=a2&check=1', label: '모델 검증', primary: true }]);
  });
  it('[BH-standardize-054] 모델러 역할 없음 — 바꾸는 버튼 대신 ‘모델러가 처리할 단계’, ④는 검증 보기 링크', () => {
    const two = bandSteps(base({ noRole: true, noSubmit: true, counts: C({ okapply: 1, left: 0 }) }));
    expect(two.steps[1]!.acts).toEqual([{ t: 'note', text: '모델러가 처리할 단계' }]);
    const four = bandSteps(base({ noRole: true, noSubmit: true }));
    expect(four.steps[3]!.acts).toEqual([{ t: 'note', text: '', link: { href: '/model?area=a2&check=1', label: '모델 검증 보기' } }]);
    const three = bandSteps(base({ noRole: true, counts: C({ comb: 1, left: 1, done: 1 }) }));
    expect(three.steps[2]!.acts[0]).toEqual({ t: 'note', text: '승인 1건 반영 가능' });
  });
  it('[BH-standardize-054] 결재 중 — 버튼은 흐리게 + 이유, ④는 확정 결재 중', () => {
    const s = bandSteps(base({ state: 'review', counts: C({ okapply: 1 }) }));
    expect(s.why).toBe('확정 결재 중이라 지금은 바꿀 수 없습니다');
    expect(s.steps[1]!.acts).toEqual([{ t: 'dim', label: '표준 맞추기' }]);
    expect(s.steps[3]!.text).toBe('확정 결재 중');
    const f = bandSteps(base({ state: 'review' }));
    expect(f.steps[3]!.acts).toEqual([
      { t: 'note', text: '', link: { href: '/model?area=a2&check=1', label: '모델 검증 보기' } },
      { t: 'dim', label: '확정 신청' },
    ]);
    expect(bandSteps(base({ state: 'review', noSubmit: true })).steps[3]!.acts).toHaveLength(1);
    expect(bandSteps(base({ state: 'confirmed' })).steps[3]!.text).toBe('확정됨');
    expect(bandSteps(base({ state: 'confirmed' })).why).toBe('확정본입니다 — 다음 작업 버전에서 이어갑니다');
  });
  it('[BH-standardize-060] ③ 단계에서 용어 신청 · 후보 등록을 고르면 [선택 적용]은 보조', async () => {
    const { applyPrimary } = await import('../../src/pages/standardize/band');
    expect(applyPrimary(3, { req: 1, cand: 0 })).toBe(false);
    expect(applyPrimary(3, { req: 0, cand: 1 })).toBe(false);
    expect(applyPrimary(3, { req: 0, cand: 0 })).toBe(true);
    expect(applyPrimary(2, { req: 1, cand: 1 })).toBe(true);
    expect(applyPrimary(null, { req: 1, cand: 1 })).toBe(true);
  });
  it('엔터티 수 · 속성 수 — 판정 행에서', async () => {
    const { bandEnts } = await import('../../src/pages/standardize/band');
    expect(bandEnts([row({ itemId: 'E1', kind: 'entity', entityId: 'E1' }), row({ itemId: 'a', entityId: 'E1' }), row({ itemId: 'b', entityId: 'E2' })])).toEqual({ ents: 2, attrs: 2 });
  });
});
