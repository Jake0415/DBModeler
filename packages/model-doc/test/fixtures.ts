// 시험용 문서: 고객(고객번호 PK) · 주문(주문번호 PK + 같은 이름의 고객번호 일반 속성 — 겹침 사례)
import * as Y from 'yjs';
import { addAttr, addEntity, createDoc } from '../src/index.js';

export const META = { systemCode: 'HR', area: 'a-hr', ver: 1 };

export function sample(): { doc: Y.Doc; cust: string; ord: string; custNo: string; ordNo: string; ordCust: string } {
  const doc = createDoc(META);
  const cust = addEntity(doc, { id: 'e-cust', name: '고객', phys: 'TB_CUST' });
  const custNo = addAttr(doc, cust, { id: 'a-cust-no', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 20, pk: true, nn: true, dom: 'd-no', desc: '고객 식별 번호' });
  addAttr(doc, cust, { id: 'a-cust-nm', name: '고객명', phys: 'CUST_NM', type: 'V', len: 100 });
  const ord = addEntity(doc, { id: 'e-ord', name: '주문', phys: 'TB_ORD' });
  const ordNo = addAttr(doc, ord, { id: 'a-ord-no', name: '주문번호', phys: 'ORD_NO', type: 'V', len: 20, pk: true, nn: true });
  const ordCust = addAttr(doc, ord, { id: 'a-ord-cust', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10 });
  addAttr(doc, ord, { id: 'a-ord-amt', name: '주문금액', phys: 'ORD_AMT', type: 'N', len: 15, scale: 2 });
  return { doc, cust, ord, custNo, ordNo, ordCust };
}

/** 두 문서 사이에 서로 모르는 갱신을 교환한다(서버 없이). */
export function exchange(a: Y.Doc, b: Y.Doc): void {
  const ua = Y.encodeStateAsUpdate(a, Y.encodeStateVector(b));
  const ub = Y.encodeStateAsUpdate(b, Y.encodeStateVector(a));
  Y.applyUpdate(b, ua, 'remote');
  Y.applyUpdate(a, ub, 'remote');
}

export function clone(doc: Y.Doc): Y.Doc {
  const d = new Y.Doc();
  Y.applyUpdate(d, Y.encodeStateAsUpdate(doc));
  return d;
}

export function countUpdates(doc: Y.Doc, fn: () => unknown): number {
  let n = 0;
  const on = () => { n++; };
  doc.on('update', on);
  try { fn(); } finally { doc.off('update', on); }
  return n;
}
