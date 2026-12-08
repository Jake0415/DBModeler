import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { addEntity, addRelation, createDoc, setAttrStd, setEntityKeys, setEntityStd, setRelationMarks, toDdlExtra, toSnapshot } from '@neodb/model-doc';
import { checkModelOf, mergeExtra } from '../../src/model-versions/model-check.ctx.js';

/* F-572 · T-P2-602s — 스냅샷 본문 → 판정 모델: 문서 표준 표시를 model-doc toDdlExtra로 extra에 넣는다 */
const body = (doc: Y.Doc) => JSON.parse(JSON.stringify(toSnapshot(doc))) as Record<string, unknown>;

describe('checkModelOf — 표준 표시 → 판정 입력(F-572)', () => {
  it('[F-572] 문서 표시(속성 s · reqDoc · exReason · term · 엔터티 reqDoc · uks · 관계 noFk) = toDdlExtra 결과가 extra로 · 표시 없는 속성은 extra에 없음', () => {
    const doc = createDoc({ systemCode: 'ERP', area: 'a', ver: 1 });
    addEntity(doc, { id: 'e1', name: '고객', phys: 'TB_CUST', attrs: [{ id: 'a1', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10 }, { id: 'a2', name: '고객명', phys: 'CUST_NM', type: 'V', len: 50 }, { id: 'a3', name: '모름', phys: 'UNK', type: 'V', len: 5 }] });
    addEntity(doc, { id: 'e2', name: '주문', phys: 'TB_ORD', attrs: [{ id: 'b1', name: '주문번호', phys: 'ORD_NO', type: 'V', len: 10 }] });
    addRelation(doc, { id: 'r1', from: 'e1', to: 'e2', kind: 'nonid' });
    setAttrStd(doc, 'e1', 'a1', { s: 'ex', exReason: '외부 칸' });
    setAttrStd(doc, 'e1', 'a2', { s: 'req', reqDoc: 'REQ-1', term: 'T-1' });
    setEntityStd(doc, 'e1', { reqDoc: 'REQ-2' });
    setEntityKeys(doc, 'e1', { uks: [['a1', 'a2']] });
    setRelationMarks(doc, 'r1', { noFk: '이력 테이블' });
    const b = body(doc);
    const m = checkModelOf(b);
    expect(m.extra).toEqual(toDdlExtra(toSnapshot(doc)));
    expect(m.extra).toMatchObject({
      attrs: { a1: { s: 'ex', exReason: '외부 칸' }, a2: { s: 'req', reqDoc: 'REQ-1', term: 'T-1' } },
      entities: { e1: { reqDoc: 'REQ-2', uks: [['a1', 'a2']] } },
      relations: { r1: { noFk: '이력 테이블' } },
    });
    expect(m.extra!.attrs!.a3).toBeUndefined();
    expect(m.entities).toBe(b.entities);
  });

  it('[F-572] 표시 없는 문서 · 이전 판 본문 — extra 없음 / 본문 extra 그대로 · 칸이 없는(깨진) 엔터티도 던지지 않음', () => {
    const doc = createDoc({ systemCode: 'ERP', area: 'a', ver: 1 });
    addEntity(doc, { id: 'e1', name: '고객', phys: 'TB_CUST', attrs: [{ id: 'a1', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10 }] });
    expect(checkModelOf(body(doc)).extra).toBeUndefined();
    expect(checkModelOf(null)).toEqual({ entities: [], relations: [] });
    expect(checkModelOf({ entities: [{ id: 'x' }, null], extra: { attrs: {} } })).toEqual({ entities: [{ id: 'x' }, null], relations: [], extra: { attrs: {} } });
  });

  it('[F-572] 본문 extra 위에 문서 표시를 항목 · 칸 단위로 덮는다(문서가 원본)', () => {
    const doc = createDoc({ systemCode: 'ERP', area: 'a', ver: 1 });
    addEntity(doc, { id: 'e1', name: '고객', phys: 'TB_CUST', attrs: [{ id: 'a1', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10 }, { id: 'a2', name: '고객명', phys: 'CUST_NM', type: 'V', len: 50 }] });
    setAttrStd(doc, 'e1', 'a1', { s: 'ex', exReason: '문서 사유' });
    const b = { ...body(doc), extra: { attrs: { a1: { s: 'req', reqDoc: 'OLD', domain: 'D-1' }, a2: { s: 'na' } }, relations: { r9: { noFk: '옛' } } } };
    expect(checkModelOf(b).extra).toEqual({ attrs: { a1: { s: 'ex', exReason: '문서 사유', reqDoc: 'OLD', domain: 'D-1' }, a2: { s: 'na' } }, relations: { r9: { noFk: '옛' } } });
    expect(mergeExtra(undefined, {})).toBeUndefined();
    expect(mergeExtra(undefined, { entities: { e1: { reqDoc: 'R' } } })).toEqual({ entities: { e1: { reqDoc: 'R' } } });
  });
});
