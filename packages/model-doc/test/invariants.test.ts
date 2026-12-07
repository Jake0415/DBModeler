// 불변식 판정(저장을 막지 않음 — 확정 신청 · 게이트 B의 modelCheck ‘막음’이 쓴다, §13.1)
import { describe, expect, it } from 'vitest';
import { addAttr, addEntity, addRelation, modelInvariants, toSnapshot } from '../src/index.js';
import { sample } from './fixtures.js';

describe('modelInvariants', () => {
  it('깨끗한 문서는 위반이 없다', () => {
    const { doc, cust, ord, custNo } = sample();
    addRelation(doc, { from: cust, to: ord, kind: 'nonid', fk: [{ child: 'a-ord-cust', parent: custNo }] });
    expect(modelInvariants(toSnapshot(doc))).toEqual([]);
  });

  it('엔터티 안 물리명 · 논리명 중복, 문서 안 테이블 물리명 · 엔터티명 중복, 미완성 FK를 위반 목록으로 돌려준다', () => {
    const { doc, cust, ord } = sample();
    addAttr(doc, ord, { id: 'a-dup', name: '주문 번호', phys: 'ord_no ' });
    addAttr(doc, ord, { id: 'a-dup2', name: '주문번호', phys: '' });
    addEntity(doc, { id: 'e-cust2', name: '고객', phys: 'tb_cust' });
    addRelation(doc, { id: 'r-half', from: cust, to: ord, kind: 'nonid' });
    const v = modelInvariants(toSnapshot(doc));
    expect(v.map((x) => `${x.code}:${x.ids.join(',')}`)).toEqual([
      'entity-name-dup:e-cust,e-cust2',
      'entity-phys-dup:e-cust,e-cust2',
      'attr-name-dup:a-ord-no,a-dup2',
      'attr-phys-dup:a-ord-no,a-dup',
      'fk-incomplete:r-half',
    ]);
    expect(v.every((x) => x.message.length > 0)).toBe(true);
  });

  it('지운 항목은 판정하지 않는다(스냅샷이 이미 걸렀다) · 물리명 없음(빈 칸 · —)은 겹침으로 세지 않는다', () => {
    const { doc, ord } = sample();
    addAttr(doc, ord, { name: 'A', phys: '—' });
    addAttr(doc, ord, { name: 'B', phys: '—' });
    addAttr(doc, ord, { name: 'C', phys: '', del: { at: 't', by: 'u', grp: 'g' } });
    addAttr(doc, ord, { name: 'A2', phys: 'ORD_NO', del: { at: 't', by: 'u', grp: 'g' } });
    expect(modelInvariants(toSnapshot(doc))).toEqual([]);
  });
});
