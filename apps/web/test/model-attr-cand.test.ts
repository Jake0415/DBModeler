// MD-42 화면 몫(F-1312 · D-129) — 엔터티 패널 속성 이름 옆 ‘· 후보’(목업 model.html 1023줄 a.cand). 표준 맞추기에서 등록한 후보는 문서 표지가 없어 서버 판정 W-CAND로 안다
import { describe, expect, it } from 'vitest';
import { candMark } from '../src/pages/model/panel/AttrTab';
import { row } from './standardize/stdServer';

describe('[MD-42] 속성 ‘· 후보’', () => {
  it('[MD-42] 서버 판정이 W-CAND면 문서 표지가 없어도 ‘· 후보’', () => {
    expect(candMark({ cand: false }, row({ itemId: 'a1', st: 'unreg', code: 'W-CAND', cand: '빙글' }))).toBe(true);
  });
  it('[MD-42] 모델에서 등록한 표지(a.cand)는 판정을 아직 못 읽었거나 아직 미등록 판정(W-UNREG · W-PEND)이면 그대로', () => {
    expect(candMark({ cand: true }, undefined)).toBe(true);
    expect(candMark({ cand: true }, row({ itemId: 'a1', st: 'unreg', code: 'W-UNREG' }))).toBe(true);
    expect(candMark({ cand: true }, row({ itemId: 'a1', st: 'unreg', code: 'W-PEND', cand: '빙글' }))).toBe(true);
  });
  it('[MD-42] 미등록이 아닌 판정(예외 · 표준 · 조합 가능)이면 표지가 남아 있어도 ‘· 후보’ 없음(목업 예외 기록 때 delete a.cand)', () => {
    expect(candMark({ cand: true }, row({ itemId: 'a1', st: 'ex', code: 'X-EX' }))).toBe(false);
    expect(candMark({ cand: true }, row({ itemId: 'a1', st: 'comb', code: 'T-COMB' }))).toBe(false);
  });
  it('[MD-42] 후보가 신청 중으로 바뀌어 W-CAND → W-PEND가 되어도 후보에서 온 행(candSt 있음)이면 ‘· 후보’ 유지(목업 model.html 1023줄 · TP4004b-01)', () => {
    const before = row({ itemId: 'a1', st: 'unreg', code: 'W-CAND', cand: '빙글', candSt: 'open' });
    const after = row({ itemId: 'a1', st: 'unreg', code: 'W-PEND', cand: '빙글', candSt: 'converting', docId: null });
    expect(candMark({ cand: false }, before)).toBe(true);
    expect(candMark({ cand: false }, after)).toBe(true);
    // 후보와 상관없는 승인 대기(candSt null)는 아님
    expect(candMark({ cand: false }, { ...after, candSt: null })).toBe(false);
  });
  it('후보와 상관없는 미등록 · 승인 대기 단어는 ‘· 후보’ 없음', () => {
    expect(candMark({ cand: false }, row({ itemId: 'a1', st: 'unreg', code: 'W-UNREG' }))).toBe(false);
    expect(candMark({ cand: false }, row({ itemId: 'a1', st: 'unreg', code: 'W-PEND', cand: '빙글' }))).toBe(false);
    expect(candMark({ cand: false }, undefined)).toBe(false);
  });
});
