import { describe, expect, it } from 'vitest';
import { attrJudgeSig, judgeInputSigs, sha256Hex, type ModelCheckAttr, type ModelCheckModel } from '@neodb/rules';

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
