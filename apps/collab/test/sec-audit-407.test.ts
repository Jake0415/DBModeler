// T-P5-407 F-1688 — 보안 속성 직접 지정 · 도메인으로 되돌림 감사(서버 기록). 공동 편집 갱신 하나가 바꾼 속성 `sec` 칸을 찾아
// 감사 행(ATTR_SECURITY_AUDIT set · reset — 대상 · 이전 → 새 값 · 사유)으로 만든다. 저장(store.saveBatch)이 갱신과 한 트랜잭션에 넣는다.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { ATTR_SECURITY_AUDIT } from '@neodb/domain';
import { addEntity, createDoc, setAttr, transactAtomic, addAttr } from '@neodb/model-doc';
import { secAuditInputs, secChangesOfTransaction, type SecChange } from '../src/sec-audit.js';

const AREA = '00000000-0000-4000-8000-000000000001';
const SEC = { kind: 'sensitive' as const, enc: 'one' as const, basis: '개인정보 보호법 제23조', why: '건강 기록과 함께 쓴다' };

function base(): Y.Doc {
  const d = createDoc({ systemCode: 'HR', area: AREA, ver: 1 });
  addEntity(d, { id: 'e1', name: '주문', phys: 'TB_ORD', attrs: [{ id: 'a1', name: '전화번호', phys: 'TELNO' }, { id: 'a2', name: '주문일자', phys: 'ORD_DT' }] });
  return d;
}
/** 편집자 쪽 갱신 하나를 서버 문서에 넣으며 그 트랜잭션의 보안 변경을 모은다 */
function changesOf(server: Y.Doc, fn: (c: Y.Doc) => void): SecChange[] {
  const c = new Y.Doc();
  Y.applyUpdate(c, Y.encodeStateAsUpdate(server));
  const sv = Y.encodeStateVector(c);
  fn(c);
  let got: SecChange[] = [];
  const on = (tr: Y.Transaction) => { got = secChangesOfTransaction(tr); };
  server.on('afterTransaction', on);
  Y.applyUpdate(server, Y.encodeStateAsUpdate(c, sv), { source: 'connection' });
  server.off('afterTransaction', on);
  return got;
}

describe('보안 직접 지정 감사 — 갱신에서 바뀐 sec 칸 찾기', () => {
  it('[BH-model-557] 직접 지정(없음 → 값) · 값 바꿈 · 도메인으로 되돌림(값 → 없음)을 이전 · 새 값과 함께 찾는다', () => {
    const d = base();
    const set = changesOf(d, (c) => setAttr(c, 'e1', 'a1', { sec: SEC }));
    expect(set).toEqual([{ entityId: 'e1', attrId: 'a1', entity: { name: '주문', phys: 'TB_ORD' }, attr: { name: '전화번호', phys: 'TELNO' }, before: null, after: SEC }]);
    const next = { ...SEC, enc: 'two' as const, why: '양방향으로 바꿈' };
    const chg = changesOf(d, (c) => setAttr(c, 'e1', 'a1', { sec: next }));
    expect(chg).toMatchObject([{ attrId: 'a1', before: SEC, after: next }]);
    const reset = changesOf(d, (c) => setAttr(c, 'e1', 'a1', { sec: null }));
    expect(reset).toMatchObject([{ attrId: 'a1', before: next, after: null }]);
  });

  it('[BH-model-558] sec가 아닌 칸 · 새 속성 · 같은 값 다시 쓰기는 감사 대상이 아니다', () => {
    const d = base();
    expect(changesOf(d, (c) => setAttr(c, 'e1', 'a2', { name: '주문일' }))).toEqual([]);
    // 새로 만든 속성(붙여 넣기 · 가져오기)에 함께 온 sec — 직접 지정 행위가 아님
    expect(changesOf(d, (c) => transactAtomic(c, (w) => addAttr(w, 'e1', { id: 'a3', name: '주민번호', phys: 'RRN', sec: SEC, ord: 9 })))).toEqual([]);
    changesOf(d, (c) => setAttr(c, 'e1', 'a1', { sec: SEC }));
    // 같은 뜻의 값을 다시 쓴 갱신(키 순서만 다름)
    const same = changesOf(d, (c) => (c.getMap('entities').get('e1') as Y.Map<Y.Map<Y.Map<unknown>>>).get('attrs')!.get('a1')!.set('sec', { why: SEC.why, basis: SEC.basis, enc: 'one', kind: 'sensitive' }));
    expect(same).toEqual([]);
  });

  it('[BH-model-557] 한 갱신에 여러 속성 — 엔터티 · 속성 id 순, 지운 속성 · 지운 엔터티 · 속성 맵이 아닌 곳의 sec 키는 빼고, 이전 값이 없던 칸(add)도 찾는다', () => {
    const d = base();
    addEntity(d, { id: 'e0', name: '고객', phys: 'TB_CUST', attrs: [{ id: 'b1', name: '이메일', phys: 'EMAIL' }] });
    addEntity(d, { id: 'e9', name: '지운것', phys: 'TB_DEL', attrs: [{ id: 'z1', name: '번호', phys: 'NO' }] });
    (d.getMap('entities').get('e9') as Y.Map<unknown>).set('del', { by: 'mod', at: '2026-12-16' });
    ((d.getMap('entities').get('e1') as Y.Map<Y.Map<Y.Map<unknown>>>).get('attrs')!.get('a2')!).set('del', { by: 'mod', at: '2026-12-16' });
    const got = changesOf(d, (c) => {
      c.transact(() => {
        const attrs = (eid: string) => (c.getMap('entities').get(eid) as Y.Map<Y.Map<Y.Map<unknown>>>).get('attrs')!;
        attrs('e1').get('a1')!.set('sec', SEC);
        attrs('e1').get('a2')!.set('sec', SEC); // 지운 속성
        attrs('e0').get('b1')!.set('sec', { ...SEC, kind: 'general' });
        attrs('e9').get('z1')!.set('sec', SEC); // 지운 엔터티
        (c.getMap('entities').get('e1') as Y.Map<unknown>).set('sec', SEC); // 엔터티 칸(속성 맵 아님)
        c.getMap('meta').set('sec', SEC); // 최상위 맵
      });
    });
    expect(got.map((x) => [x.entityId, x.attrId, x.before, x.after?.kind])).toEqual([['e0', 'b1', null, 'general'], ['e1', 'a1', null, 'sensitive']]);
  });

  it('[BH-model-557][BH-model-558] 감사 행 — 행위 이름(set · reset) · 대상(영역 › 엔터티 › 속성(컬럼)) · 이전 → 새 값 · 사유 · 시스템 · 행위자', () => {
    const ch: SecChange[] = [
      { entityId: 'e1', attrId: 'a1', entity: { name: '주문', phys: 'TB_ORD' }, attr: { name: '전화번호', phys: 'TELNO' }, before: null, after: SEC },
      { entityId: 'e1', attrId: 'a2', entity: { name: '주문', phys: 'TB_ORD' }, attr: { name: '주문일자', phys: 'ORD_DT' }, before: SEC, after: null },
    ];
    const rows = secAuditInputs(ch, { areaId: AREA, areaName: '주문관리', ver: 3, seq: 17, sysCode: 'HR', actor: { id: 'mod', name: '모델러' } });
    expect(rows).toEqual([
      {
        act: ATTR_SECURITY_AUDIT.set, kind: 'work', actor: { id: 'mod', name: '모델러' }, sysCode: 'HR', ip: null,
        target: '주문관리 › 주문 › 전화번호(TELNO)', why: SEC.why,
        before: { areaId: AREA, ver: 3, entityId: 'e1', attrId: 'a1', column: 'TELNO', sec: null },
        after: { areaId: AREA, ver: 3, entityId: 'e1', attrId: 'a1', column: 'TELNO', sec: SEC, seq: 17 },
      },
      {
        act: ATTR_SECURITY_AUDIT.reset, kind: 'work', actor: { id: 'mod', name: '모델러' }, sysCode: 'HR', ip: null,
        target: '주문관리 › 주문 › 주문일자(ORD_DT)', why: '',
        before: { areaId: AREA, ver: 3, entityId: 'e1', attrId: 'a2', column: 'ORD_DT', sec: SEC },
        after: { areaId: AREA, ver: 3, entityId: 'e1', attrId: 'a2', column: 'ORD_DT', sec: null, seq: 17 },
      },
    ]);
  });
});
