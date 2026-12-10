// T-P3-012 호환 시험용 옛 모양 문서 — id 순서와 다른 순서로 만들고, 보강 전 선택 칸을 모두 채운다(새 칸은 쓰지 않음)
import type * as Y from 'yjs';
import { addAttr, addEntity, addMemo, addRelation, addView, createDoc } from '../src/index.js';

export function oldShapeDoc(): Y.Doc {
  const doc = createDoc({ systemCode: 'HR', area: 'a-hr', ver: 3 });
  addEntity(doc, {
    id: 'e-z', name: '주문', phys: 'TB_ORD', desc: '주문 정보', reqDoc: 'REQ-1', term: 't-ord', ix: [{ n: 'IX1', c: ['a-z2'] }], uks: [['a-z1', 'a-z2']],
    attrs: [
      { id: 'a-z1', name: '주문번호', phys: 'ORD_NO', type: 'V', len: 20, pk: true, nn: true, s: 'ok', term: 't-ord-no' },
      { id: 'a-z2', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 20, defaultValue: 'X', fkCand: { table: 'TB_CUST', column: null }, s: 'req', reqDoc: 'REQ-2', cand: true },
    ],
  });
  addEntity(doc, {
    id: 'e-a', name: '고객', phys: 'TB_CUST', ref: { area: 'a-cm', id: 'e-src', ver: 2 }, ex: true, exReason: '외부', xDiff: { n: ['손님'], d: [] },
    attrs: [{ id: 'a-a1', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 20, pk: true, nn: true, s: 'na', naReason: '코드' }],
  });
  addAttr(doc, 'e-z', { id: 'a-z0', name: '주문일자', phys: 'ORD_DT', type: 'D', ord: 0.5, exReason: '관행', s: 'ex' });
  addRelation(doc, { id: 'r-b', from: 'e-a', to: 'e-z', kind: 'nonid', name: '주문함', fk: [{ child: 'a-z2', parent: 'a-a1' }], xg: 'g1' });
  addRelation(doc, { id: 'r-a', from: 'e-a', to: 'e-z', kind: 'one', noFk: '이력' });
  addView(doc, { id: 'v-z', name: '나중 보기', pos: [{ entity: 'e-z', x: 1, y: 2 }] });
  addView(doc, { id: 'v-a', name: '먼저 보기', pos: [{ entity: 'e-a', x: 3, y: 4 }, { entity: 'e-z', x: 5, y: 6 }] });
  addMemo(doc, { id: 'm-1', text: '메모', view: 'v-a', x: 7, y: 8 });
  return doc;
}
