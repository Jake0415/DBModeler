import { describe, expect, it } from 'vitest';
import { attrJudgeSig, judgeInputSigs, mergeDdlExtra, sha256Hex, type DdlExtra, type ModelCheckAttr, type ModelCheckModel } from '@neodb/rules';

// T-P6-302b · D-188 5항 — 판정 지문에 저장한 참조 서명 sig.h를 넣는다(다시 연결하면 지문이 바뀌어 재판정). sig 없으면 옛 지문 그대로.
const A: ModelCheckAttr = { id: 'a1', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10, scale: null, pk: false, nn: false, desc: '' } as ModelCheckAttr;
const SIG = (h: string) => ({ term: 't-1', h });

describe('attrJudgeSig — 저장 sig.h', () => {
  it('sig 없으면 이 작업 전 지문과 같다(옛 판정 지문 유지)', () => {
    const old = (v: ReadonlyArray<string | boolean | null>) => sha256Hex(JSON.stringify(v)).slice(0, 32);
    expect(attrJudgeSig('고객', A, { s: 'ok', term: 't-1' })).toBe(old(['a', '고객', '고객번호', 'CUST_NO', 'ok', 't-1', null, null]));
    expect(attrJudgeSig('고객', A, { s: 'ok', term: 't-1', sig: null })).toBe(old(['a', '고객', '고객번호', 'CUST_NO', 'ok', 't-1', null, null]));
    expect(attrJudgeSig('고객', A, null)).toBe(old(['a', '고객', '고객번호', 'CUST_NO', null, null, null, null]));
  });

  it('sig.h만 달라도 지문이 다르다 · sig가 생기면 옛 지문과 다르다', () => {
    const m = { s: 'ok', term: 't-1' };
    const x = attrJudgeSig('고객', A, { ...m, sig: SIG('a'.repeat(64)) });
    const y = attrJudgeSig('고객', A, { ...m, sig: SIG('b'.repeat(64)) });
    expect(x).not.toBe(y);
    expect(x).not.toBe(attrJudgeSig('고객', A, m));
    expect(x).toBe(attrJudgeSig('고객', A, { ...m, sig: SIG('a'.repeat(64)) }));
    expect(x).toMatch(/^[0-9a-f]{32}$/);
  });

  it('표준 상태와 상관없이 sig.h를 넣는다(T-DONE · 후보 연결도 다시 연결하면 재판정)', () => {
    for (const s of [null, 'cand', 'req'] as const) {
      expect(attrJudgeSig('고객', A, { s, sig: SIG('a'.repeat(64)) })).not.toBe(attrJudgeSig('고객', A, { s, sig: SIG('b'.repeat(64)) }));
    }
  });

  it('judgeInputSigs — extra.attrs[id].sig를 읽는다 · 같은 속성 id가 두 엔터티면 표시를 읽지 않는다(dupA)', () => {
    const model = (sig?: { term: string; h: string }, dup = false) => ({
      entities: [
        { id: 'E1', name: '고객', phys: 'CUST', desc: '', attrs: [A] },
        ...(dup ? [{ id: 'E2', name: '주문', phys: 'ORD', desc: '', attrs: [A] }] : []),
      ],
      relations: [],
      extra: { attrs: { a1: { s: 'ok' as const, term: 't-1', ...(sig ? { sig } : {}) } } },
    }) as unknown as ModelCheckModel;
    const a = judgeInputSigs(model(SIG('a'.repeat(64)))).byEnt.E1!.a1;
    const b = judgeInputSigs(model(SIG('b'.repeat(64)))).byEnt.E1!.a1;
    expect(a).not.toBe(b);
    expect(judgeInputSigs(model()).byEnt.E1!.a1).toBe(attrJudgeSig('고객', A, { s: 'ok', term: 't-1' }));
    expect(judgeInputSigs(model(SIG('a'.repeat(64)), true)).byEnt.E1!.a1).toBe(judgeInputSigs(model(SIG('b'.repeat(64)), true)).byEnt.E1!.a1);
  });
});

// mergeDdlExtra — 문서 표시(sig 포함)가 사본 extra 위에 칸 단위로 덮여 판정 입력에 들어간다(TP6302b-01 커버리지)
describe('mergeDdlExtra — 문서 sig가 판정 입력 extra에 남는다', () => {
  const S = SIG('a'.repeat(64));
  it('문서 표시가 비면 base 그대로(undefined 포함)', () => {
    const base = { attrs: { a1: { s: 'ok' as const, term: 't-1' } } } as DdlExtra;
    expect(mergeDdlExtra(base, {} as DdlExtra)).toBe(base);
    expect(mergeDdlExtra(undefined, {} as DdlExtra)).toBeUndefined();
  });

  it('base 없이 문서만 — 문서 sig가 그대로 · 빈 절은 싣지 않는다', () => {
    const out = mergeDdlExtra(undefined, { attrs: { a1: { s: 'ok', term: 't-1', sig: S } } } as unknown as DdlExtra);
    expect(out).toEqual({ attrs: { a1: { s: 'ok', term: 't-1', sig: S } } });
    expect(out).not.toHaveProperty('entities');
    expect(out).not.toHaveProperty('relations');
  });

  it('같은 항목은 칸 단위 병합 — 문서 sig가 base 칸을 덮고 base에만 있는 칸 · 항목은 남는다', () => {
    const base = {
      attrs: { a1: { s: 'ok', term: 't-0', exReason: 'x' }, a2: { s: 'ex' } },
      entities: { E1: { reqDoc: 'r-1' } },
    } as unknown as DdlExtra;
    const doc = { attrs: { a1: { term: 't-1', sig: S } }, entities: { E2: { term: 'te' } } } as unknown as DdlExtra;
    const out = mergeDdlExtra(base, doc)!;
    expect(out.attrs).toEqual({ a1: { s: 'ok', term: 't-1', exReason: 'x', sig: S }, a2: { s: 'ex' } });
    expect(out.entities).toEqual({ E1: { reqDoc: 'r-1' }, E2: { term: 'te' } });
    expect(out).not.toHaveProperty('relations');
    // 병합 결과로 만든 지문은 문서 sig.h를 반영한다
    expect(attrJudgeSig('고객', A, out.attrs!.a1 as never)).toBe(attrJudgeSig('고객', A, { s: 'ok', term: 't-1', sig: S }));
  });

  it('문서 키는 있으나 모든 절이 비면 undefined', () => {
    expect(mergeDdlExtra(undefined, { attrs: {} } as DdlExtra)).toBeUndefined();
  });
});
