// T-P6-302b · D-188 4항 — 참조 서명(F-696) 계약: toDdlExtra가 속성 · 엔터티 sig를 옮김 · sig 없는 옛 문서는 칸 없음 · AttrPatch.sig 쓰기 · 지우기.
import { describe, expect, it } from 'vitest';
import type { DdlExtra } from '@neodb/rules';
import { attrsOf, setAttr, setAttrStd, setAttrs, setEntityStd, toDdlExtra, toSnapshot, type DocDdlExtra, type TermSig } from '../src/index.js';
import { countUpdates, sample } from './fixtures.js';

const SIG: TermSig = { term: 't-1', words: ['w-1', 'w-2'], dom: 'd-1', cls: 'c-1', grp: 'g-1', h: 'a'.repeat(64) };
const ESIG: TermSig = { term: 'et-1', h: 'b'.repeat(64) };

describe('toDdlExtra — 참조 서명(sig)', () => {
  it('속성 · 엔터티 sig를 extra로 옮긴다(사본 — 원본과 다른 객체)', () => {
    const { doc, cust, custNo } = sample();
    setAttrStd(doc, cust, custNo, { s: 'ok', term: 't-1', sig: SIG });
    setEntityStd(doc, cust, { term: 'et-1', sig: ESIG });
    const x = toDdlExtra(toSnapshot(doc));
    expect(x.attrs![custNo]).toEqual({ s: 'ok', term: 't-1', domain: 'd-no', sig: SIG });
    expect(x.entities![cust]).toEqual({ term: 'et-1', sig: ESIG });
    x.attrs![custNo]!.sig!.words!.push('w-x');
    expect(toSnapshot(doc).entities.find((e) => e.id === cust)!.attrs.find((a) => a.id === custNo)!.sig).toEqual(SIG);
  });

  it('sig 없는 옛 문서는 sig 칸이 없다(undefined)', () => {
    const { doc, cust, custNo } = sample();
    setAttrStd(doc, cust, custNo, { s: 'ok', term: 't-1' });
    setEntityStd(doc, cust, { term: 'et-1' });
    const x = toDdlExtra(toSnapshot(doc));
    expect(x.attrs![custNo]!.sig).toBeUndefined();
    expect('sig' in x.attrs![custNo]!).toBe(false);
    expect(x.entities![cust]).toEqual({ term: 'et-1' });
  });

  it('rules DdlExtra에 그대로 넣을 수 있다(sig 칸 형 호환)', () => {
    const { doc, cust, custNo } = sample();
    setAttrStd(doc, cust, custNo, { sig: SIG });
    const x: DocDdlExtra = toDdlExtra(toSnapshot(doc));
    const r: DdlExtra = x;
    expect(r.attrs?.[custNo]?.sig?.h).toBe(SIG.h);
  });
});

describe('AttrPatch.sig — setAttr · setAttrs', () => {
  const raw = (doc: ReturnType<typeof sample>['doc'], e: string, a: string) => attrsOf(doc, e)!.get(a)!;

  it('쓰고 · 같은 값(다른 객체)이면 갱신 0 · null이면 키를 지운다 · 이미 없으면 갱신 0', () => {
    const { doc, cust, custNo } = sample();
    expect(setAttr(doc, cust, custNo, { term: 't-1', sig: SIG })).toBe(true);
    expect(raw(doc, cust, custNo).get('sig')).toEqual(SIG);
    expect(countUpdates(doc, () => expect(setAttr(doc, cust, custNo, { sig: structuredClone(SIG) })).toBe(false))).toBe(0);
    expect(setAttr(doc, cust, custNo, { sig: { ...SIG, h: 'c'.repeat(64) } })).toBe(true);
    expect((raw(doc, cust, custNo).get('sig') as TermSig).h).toBe('c'.repeat(64));
    expect(setAttr(doc, cust, custNo, { term: '', sig: null })).toBe(true);
    expect(raw(doc, cust, custNo).has('sig')).toBe(false);
    expect(countUpdates(doc, () => expect(setAttr(doc, cust, custNo, { sig: null })).toBe(false))).toBe(0);
  });

  it('형식이 틀린 sig는 던지고 문서는 그대로', () => {
    const { doc, cust, custNo } = sample();
    expect(() => setAttr(doc, cust, custNo, { sig: { term: 't-1', h: '' } })).toThrow(/참조 서명/);
    expect(() => setAttr(doc, cust, custNo, { sig: { term: 't-1', h: 'x', extra: 1 } as unknown as TermSig })).toThrow(/참조 서명/);
    expect(raw(doc, cust, custNo).has('sig')).toBe(false);
  });

  it('setAttrs — 여러 속성 sig 쓰기 · 지우기를 센다', () => {
    const { doc, cust, custNo, ord, ordNo } = sample();
    expect(setAttrs(doc, [{ eid: cust, aid: custNo, patch: { sig: SIG } }, { eid: ord, aid: ordNo, patch: { sig: ESIG } }])).toBe(2);
    expect(setAttrs(doc, [{ eid: cust, aid: custNo, patch: { sig: SIG } }, { eid: ord, aid: ordNo, patch: { sig: null } }])).toBe(1);
    expect(raw(doc, ord, ordNo).has('sig')).toBe(false);
    expect(raw(doc, cust, custNo).get('sig')).toEqual(SIG);
  });
});
