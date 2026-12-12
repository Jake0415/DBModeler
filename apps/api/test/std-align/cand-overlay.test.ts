import { describe, expect, it } from 'vitest';
import { candOverlayName, candStOf, overlayCand, type ProjRow } from '../../src/std-align/std-align-calc.js';

// D-129 · MD-42 — 판정 투영을 읽을 때 지금 후보 상태를 겹친다(저장 값 · 세대는 그대로)
const row = (o: Partial<ProjRow> = {}): ProjRow => ({
  kind: 'attr', itemId: 'a1', entityId: 'e1', entityName: '고객', name: '회원번호', phys: 'X', t: null, len: null, scale: null, domainId: null, termId: null,
  st: 'unreg', code: 'W-UNREG', reason: 'term_missing', cand: '회원', s: 'unreg', gone: false, xt: null, ...o,
});
const st = (...s: string[]) => new Map([['회원', new Set(s)]]);

describe('[D-129][MD-42] overlayCand', () => {
  it('미등록(W-UNREG) — 대기 후보 → W-CAND · 신청 전환 중 → W-PEND(전환이 먼저) · 후보 없음 · 반려 · 안내 → 그대로', () => {
    expect(overlayCand(row(), st('open'))).toMatchObject({ st: 'unreg', code: 'W-CAND', reason: 'term_missing', cand: '회원' });
    expect(overlayCand(row(), st('open', 'converting')).code).toBe('W-PEND');
    for (const s of [new Map(), st('rejected'), st('guided'), st('rejected', 'guided')]) expect(overlayCand(row(), s).code).toBe('W-UNREG');
    const r = row();
    expect(overlayCand(r, new Map())).toBe(r);
  });
  it('저장이 W-CAND — 후보가 반려되면 W-UNREG · 등록 완료(done)만 있으면 저장 값 그대로(곧 다시 판정)', () => {
    expect(overlayCand(row({ code: 'W-CAND' }), st('rejected')).code).toBe('W-UNREG');
    expect(overlayCand(row({ code: 'W-CAND' }), st('done')).code).toBe('W-CAND');
    expect(overlayCand(row({ code: 'W-UNREG' }), st('done')).code).toBe('W-UNREG');
    expect(overlayCand(row({ code: 'W-CAND' }), st('converting')).code).toBe('W-PEND');
  });
  it('candStOf — W-CAND = 후보 상태(대기 먼저) · W-PEND = 신청 전환 중 후보일 때만 converting(일반 승인 대기는 null) · 그 밖 null', () => {
    const S = (...s: string[]) => new Set(s);
    expect(candStOf('W-CAND', S('open'))).toBe('open');
    expect(candStOf('W-CAND', S('rejected', 'open'))).toBe('open');
    expect(candStOf('W-CAND', S('done'))).toBe('done');
    expect(candStOf('W-CAND', undefined)).toBeNull();
    expect(candStOf('W-PEND', S('converting'))).toBe('converting');
    expect(candStOf('W-PEND', S('rejected'))).toBeNull();
    expect(candStOf('W-PEND', undefined)).toBeNull();
    expect(candStOf('W-UNREG', S('open'))).toBeNull();
  });
  it('겹칠 대상 — 속성의 W-UNREG · W-CAND 행이고 단어가 있을 때만(W-PEND · 엔터티 · 단어 없음은 건드리지 않음)', () => {
    expect(candOverlayName(row())).toBe('회원');
    expect(candOverlayName(row({ code: 'W-CAND' }))).toBe('회원');
    expect(candOverlayName(row({ code: 'W-PEND' }))).toBeNull();
    expect(candOverlayName(row({ cand: null }))).toBeNull();
    expect(candOverlayName(row({ kind: 'entity' }))).toBeNull();
    expect(overlayCand(row({ code: 'W-PEND' }), st('rejected')).code).toBe('W-PEND');
    expect(overlayCand(row({ code: 'T-COMB', st: 'comb' }), st('open')).code).toBe('T-COMB');
  });
});
