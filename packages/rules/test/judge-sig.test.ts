import { describe, expect, it } from 'vitest';
import { attrJudgeSig, entityJudgeSig, judgeInputSigs, type ModelCheckAttr, type ModelCheckModel } from '@neodb/rules';

// T-P2-G6F26 판정 입력 지문 — std-judge가 그 행 판정에 읽는 문서 칸만으로 만든 문자열(BH-model-120 · 372 · 382)
const A = (id: string, name: string, o: Partial<ModelCheckAttr> = {}): ModelCheckAttr => ({ id, name, phys: id.toUpperCase(), type: 'V', len: 10, scale: null, pk: false, nn: false, desc: '설명', ...o });
type Ex = NonNullable<ModelCheckModel['extra']>;
const M = (attrs: ModelCheckAttr[], extra?: Ex, e: { name?: string; phys?: string } = {}): ModelCheckModel =>
  ({ entities: [{ id: 'E1', name: e.name ?? '고객', phys: e.phys ?? 'CUST', desc: '', attrs }], relations: [], ...(extra ? { extra } : {}) }) as unknown as ModelCheckModel;
const sigA = (m: ModelCheckModel, id = 'a1') => judgeInputSigs(m).byEnt.E1?.[id];
const sigE = (m: ModelCheckModel, id = 'E1') => judgeInputSigs(m).entities[id];

describe('judgeInputSigs — 판정에 쓰는 칸만', () => {
  const base = M([A('a1', '등록일시')], { attrs: { a1: { s: 'unreg' } } });

  it('[BH-model-372] 판정이 읽는 칸 하나만 바뀌어도 지문이 바뀐다 — 논리명 · 물리명 · 표준 표시 s · 엔터티 이름', () => {
    const s0 = sigA(base);
    expect(s0).toBeTypeOf('string');
    expect(sigA(M([A('a1', '수정일시')], { attrs: { a1: { s: 'unreg' } } }))).not.toBe(s0);
    expect(sigA(M([A('a1', '등록일시', { phys: 'REG_DT' })], { attrs: { a1: { s: 'unreg' } } }))).not.toBe(s0);
    expect(sigA(M([A('a1', '등록일시')], { attrs: { a1: { s: 'na' } } }))).not.toBe(s0);
    expect(sigA(M([A('a1', '등록일시')]))).not.toBe(s0); // 표시 없음 ≠ unreg
    expect(sigA(M([A('a1', '등록일시')], { attrs: { a1: { s: 'unreg' } } }, { name: '회원' }))).not.toBe(s0); // 제안 키 · 행 키가 엔터티 이름을 쓴다
  });

  it('[BH-model-372] 표시별로 판정이 읽는 칸 — ok 연결 용어 · ex 사유 있음/없음 · req 연결 문서', () => {
    const ok = (term?: string) => sigA(M([A('a1', '고객명')], { attrs: { a1: { s: 'ok', ...(term ? { term } : {}) } } }));
    expect(ok('t1')).not.toBe(ok('t2'));
    expect(ok()).not.toBe(ok('t1'));
    const ex = (exReason?: string) => sigA(M([A('a1', '고객명')], { attrs: { a1: { s: 'ex', ...(exReason !== undefined ? { exReason } : {}) } } }));
    expect(ex('사유')).not.toBe(ex('  '));
    expect(ex('사유')).toBe(ex('다른 사유')); // 판정은 사유가 있는지만 본다
    expect(ex('  ')).toBe(ex());
    const req = (reqDoc?: string) => sigA(M([A('a1', '고객명')], { attrs: { a1: { s: 'req', ...(reqDoc ? { reqDoc } : {}) } } }));
    expect(req('D1')).not.toBe(req('D2'));
  });

  it('[BH-model-120] 판정이 읽지 않는 칸은 지문을 바꾸지 않는다 — 타입 · 길이 · 필수 · 설명 · 도메인 · 비대상 사유 · 다른 표시의 칸', () => {
    const s0 = sigA(base);
    expect(sigA(M([A('a1', '등록일시', { type: 'DT', len: 7, scale: 2, nn: true, pk: true, desc: '다른 설명', dom: '일시' } as Partial<ModelCheckAttr>)], { attrs: { a1: { s: 'unreg' } } }))).toBe(s0);
    expect(sigA(M([A('a1', '등록일시')], { attrs: { a1: { s: 'unreg', naReason: 'x', cand: true, domain: 'd1', def: 'NOW()', term: 't9', exReason: 'y', reqDoc: 'D9' } } }))).toBe(s0);
    expect(sigA(M([A('a1', '등록일시'), A('a2', '다른속성')], { attrs: { a1: { s: 'unreg' } } }))).toBe(s0); // 다른 행
    expect(sigA(M([A('a1', '등록일시')], { attrs: { a1: { s: 'unreg' } } }, { phys: 'MEMBER' }))).toBe(s0); // 속성 행은 테이블명을 읽지 않는다
  });

  it('같은 속성 id가 두 엔터티에 있으면 표시를 읽지 않는다(std-judge dupA) — 지문도 표시를 빼고', () => {
    const two = (s: 'na' | 'ok') => ({ entities: [
      { id: 'E1', name: '고객', phys: 'CUST', desc: '', attrs: [A('a1', '등록일시')] },
      { id: 'E2', name: '회원', phys: 'MEMB', desc: '', attrs: [A('a1', '등록일시')] },
    ], relations: [], extra: { attrs: { a1: { s } } } }) as unknown as ModelCheckModel;
    expect(judgeInputSigs(two('na')).byEnt.E1!.a1).toBe(judgeInputSigs(two('ok')).byEnt.E1!.a1);
    expect(judgeInputSigs(two('na')).byEnt.E1!.a1).not.toBe(judgeInputSigs(two('na')).byEnt.E2!.a1);
  });

  it('엔터티 행 — 이름 · 테이블명 · 연결 신청 문서 · 엔터티 용어가 지문, 설명 · 예외 사유는 아님', () => {
    const e0 = sigE(M([], undefined, { phys: '' }));
    expect(sigE(M([], undefined, { phys: 'CUST' }))).not.toBe(e0);
    expect(sigE(M([], undefined, { name: '회원', phys: '' }))).not.toBe(e0);
    expect(sigE(M([], { entities: { E1: { reqDoc: 'D1' } } }, { phys: '' }))).not.toBe(e0);
    expect(sigE(M([], { entities: { E1: { term: 'et1' } } }, { phys: '' }))).not.toBe(e0);
    expect(sigE(M([], { entities: { E1: { exReason: '사유', uks: [['a1']] } } }, { phys: '' }))).toBe(e0);
  });

  it('지운 · 참조 엔터티와 지운 속성은 판정 행이 없으므로 지문도 없다', () => {
    const m = { entities: [
      { id: 'E1', name: '고객', phys: 'CUST', desc: '', attrs: [A('a1', '이름'), A('a2', '삭제', { del: 1 } as Partial<ModelCheckAttr>)] },
      { id: 'E2', name: '참조', phys: 'R', desc: '', ref: { area: 'x' }, attrs: [A('a3', '이름')] },
      { id: 'E3', name: '지움', phys: 'D', desc: '', del: 1, attrs: [A('a4', '이름')] },
    ], relations: [] } as unknown as ModelCheckModel;
    const s = judgeInputSigs(m);
    expect(Object.keys(s.byEnt.E1!)).toEqual(['a1']);
    expect(Object.keys(s.byEnt)).toEqual(['E1']);
    expect(Object.keys(s.entities)).toEqual(['E1']);
  });

  it('[TPG6F26-01] 지문은 해시 — 32자 16진수, 원문(신청 문서 ID · 이름 · 용어 id)이 들어 있지 않다 · 같은 입력 같은 값', () => {
    const m = M([A('a1', '고객명')], { attrs: { a1: { s: 'req', reqDoc: 'REQ-2026-0016' } }, entities: { E1: { reqDoc: 'REQ-2026-0099', term: 'ET-77' } } });
    const s = judgeInputSigs(m);
    for (const v of [s.byEnt.E1!.a1!, s.entities.E1!]) {
      expect(v).toMatch(/^[0-9a-f]{32}$/);
      for (const raw of ['REQ-2026-0016', 'REQ-2026-0099', 'ET-77', '고객', 'A1']) expect(v).not.toContain(raw);
    }
    expect(judgeInputSigs(m)).toEqual(s);
    expect(sigA(M([A('a1', '고객명')], { attrs: { a1: { s: 'req', reqDoc: 'REQ-2026-0017' } } }))).not.toBe(s.byEnt.E1!.a1);
  });

  it('낮은 단계 함수 — attrJudgeSig · entityJudgeSig가 judgeInputSigs와 같은 값', () => {
    const m = M([A('a1', '고객명')], { attrs: { a1: { s: 'ok', term: 't1' } }, entities: { E1: { term: 'et1' } } });
    expect(attrJudgeSig('고객', { name: '고객명', phys: 'A1' }, { s: 'ok', term: 't1' })).toBe(sigA(m));
    expect(entityJudgeSig({ name: '고객', phys: 'CUST' }, { term: 'et1' })).toBe(sigE(m));
    expect(attrJudgeSig('고객', { name: '고객명', phys: null }, undefined)).toBe(attrJudgeSig('고객', { name: '고객명', phys: '' }, null));
  });
});
