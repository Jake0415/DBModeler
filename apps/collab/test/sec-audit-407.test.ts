// T-P5-407 F-1688 — 보안 속성 직접 지정 · 도메인으로 되돌림 감사(서버 기록). 공동 편집 갱신 하나가 바꾼 속성 `sec` 칸을 찾아
// 감사 행(ATTR_SECURITY_AUDIT set · reset — 대상 · 이전 → 새 값 · 사유)으로 만든다. 저장(store.saveBatch)이 갱신과 한 트랜잭션에 넣는다.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { ATTR_SECURITY_AUDIT } from '@neodb/domain';
import { addEntity, createDoc, setAttr, transactAtomic, addAttr } from '@neodb/model-doc';
import { secAuditInputs, secChangesBetween, secChangesOfTransaction, type SecChange, type SecTxOptions } from '../src/sec-audit.js';

const AREA = '00000000-0000-4000-8000-000000000001';
const SEC = { kind: 'sensitive' as const, enc: 'one' as const, basis: '개인정보 보호법 제23조', why: '건강 기록과 함께 쓴다' };

function base(): Y.Doc {
  const d = createDoc({ systemCode: 'HR', area: AREA, ver: 1 });
  addEntity(d, { id: 'e1', name: '주문', phys: 'TB_ORD', attrs: [{ id: 'a1', name: '전화번호', phys: 'TELNO' }, { id: 'a2', name: '주문일자', phys: 'ORD_DT' }] });
  return d;
}
/** 편집자 쪽 갱신 하나를 서버 문서에 넣으며 그 트랜잭션의 보안 변경을 모은다 */
function changesOf(server: Y.Doc, fn: (c: Y.Doc) => void, opts?: SecTxOptions): SecChange[] {
  const c = new Y.Doc();
  Y.applyUpdate(c, Y.encodeStateAsUpdate(server));
  const sv = Y.encodeStateVector(c);
  fn(c);
  let got: SecChange[] = [];
  const on = (tr: Y.Transaction) => { got = secChangesOfTransaction(tr, opts); };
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

  it('[BH-model-558] sec가 아닌 칸 · 보안 값 없는 새 속성 · 같은 값 다시 쓰기는 감사 대상이 아니다', () => {
    const d = base();
    expect(changesOf(d, (c) => setAttr(c, 'e1', 'a2', { name: '주문일' }))).toEqual([]);
    // 새로 만든 속성이라도 보안 값이 없으면(도메인 상속) 직접 지정이 아님
    expect(changesOf(d, (c) => transactAtomic(c, (w) => addAttr(w, 'e1', { id: 'a3', name: '비고', phys: 'RMK', ord: 9 })))).toEqual([]);
    changesOf(d, (c) => setAttr(c, 'e1', 'a1', { sec: SEC }));
    // 같은 뜻의 값을 다시 쓴 갱신(키 순서만 다름)
    const same = changesOf(d, (c) => (c.getMap('entities').get('e1') as Y.Map<Y.Map<Y.Map<unknown>>>).get('attrs')!.get('a1')!.set('sec', { why: SEC.why, basis: SEC.basis, enc: 'one', kind: 'sensitive' }));
    expect(same).toEqual([]);
  });

  it('[BH-model-557] 수정 1 TP5407-01 — 새로 생긴 속성 · 엔터티도 저장되는 보안 값이 도메인 상속이 아니면(직접 지정) set으로 찾는다(오프라인 두 편집이 한 갱신으로 합쳐져도)', () => {
    const d = base();
    // 오프라인: 속성 만들기 → 보안 직접 지정(편집자 쪽 두 트랜잭션) — 재연결 때 서버는 한 갱신으로 받는다
    const merged = changesOf(d, (c) => {
      transactAtomic(c, (w) => addAttr(w, 'e1', { id: 'a3', name: '주민번호', phys: 'RRN', ord: 9 }));
      setAttr(c, 'e1', 'a3', { sec: SEC });
    });
    expect(merged).toEqual([{ entityId: 'e1', attrId: 'a3', entity: { name: '주문', phys: 'TB_ORD' }, attr: { name: '주민번호', phys: 'RRN' }, before: null, after: SEC }]);
    // 속성을 만들며 보안 값을 함께 둔 갱신(붙여 넣기 등)도 직접 지정으로 남는다
    const pasted = changesOf(d, (c) => transactAtomic(c, (w) => addAttr(w, 'e1', { id: 'a4', name: '여권번호', phys: 'PSPT', sec: SEC, ord: 10 })));
    expect(pasted).toMatchObject([{ attrId: 'a4', before: null, after: SEC }]);
    // 새 엔터티와 그 속성 — 보안 값이 있는 속성만
    const ent = changesOf(d, (c) => addEntity(c, { id: 'e5', name: '환자', phys: 'TB_PAT', attrs: [{ id: 'p1', name: '병명', phys: 'DISEASE', sec: SEC }, { id: 'p2', name: '이름', phys: 'NM' }] }));
    expect(ent).toEqual([{ entityId: 'e5', attrId: 'p1', entity: { name: '환자', phys: 'TB_PAT' }, attr: { name: '병명', phys: 'DISEASE' }, before: null, after: SEC }]);
  });

  it('[BH-model-558] 수정 2 TP5407-06 — 서버가 원본 확정본과 대조한 새 참조 사본(참조 가져오기 — 복사)의 승계 보안 값은 직접 지정이 아니다', () => {
    const d = base();
    const REF = { area: '00000000-0000-4000-8000-000000000009', id: 'src1', ver: 2 };
    const copy = (id: string) => (c: Y.Doc) => addEntity(c, { id, name: '회원', phys: 'TB_MBR', ref: REF, attrs: [{ id: 'm1', name: '휴대폰', phys: 'HP_NO', sec: SEC }] });
    // 검증(COLLAB_CHECK_NEW_REFS)이 켜져 있으면 승계 값 — 감사 없음(가져오기 자체의 기존 기록에 맡김)
    expect(changesOf(d, copy('e8'), { trustRefCopies: true })).toEqual([]);
    // 검증이 꺼져 있으면 서버가 사본 내용을 믿을 수 없으므로 직접 지정으로 남긴다(우회 막음)
    expect(changesOf(d, copy('e9'))).toMatchObject([{ entityId: 'e9', attrId: 'm1', before: null, after: SEC }]);
    // 참조 사본이 아닌 새 엔터티는 검증이 켜져 있어도 직접 지정으로 남긴다
    expect(changesOf(d, (c) => addEntity(c, { id: 'e10', name: '환자', phys: 'TB_PAT', attrs: [{ id: 'p1', name: '병명', phys: 'DISEASE', sec: SEC }] }), { trustRefCopies: true }))
      .toMatchObject([{ entityId: 'e10', attrId: 'p1', before: null, after: SEC }]);
  });

  it('[BH-model-558] 수정 2 TP5407-06 — 서버 묶음(가져오기 · 이동 · 복원)이 새로 만든 속성의 승계 보안 값은 직접 지정이 아니고, 되살린 속성은 지우기 전 값과 비교한다', () => {
    const d = base();
    setAttr(d, 'e1', 'a2', { sec: SEC });
    ((d.getMap('entities').get('e1') as Y.Map<Y.Map<Y.Map<unknown>>>).get('attrs')!.get('a2')!).set('del', { by: 'mod', at: '2026-12-16' });
    const before = new Y.Doc();
    Y.applyUpdate(before, Y.encodeStateAsUpdate(d));
    // 가져오기 · 이동으로 생긴 새 엔터티 · 속성(보안 값 함께) — 감사 없음
    addEntity(d, { id: 'e7', name: '고객', phys: 'TB_C', attrs: [{ id: 'c1', name: '메일', phys: 'MAIL', sec: SEC }] });
    // 지운 속성을 같은 보안 값 그대로 되살림 — 바뀜 없음
    ((d.getMap('entities').get('e1') as Y.Map<Y.Map<Y.Map<unknown>>>).get('attrs')!.get('a2')!).delete('del');
    expect(secChangesBetween(before, d)).toEqual([]);
    // 되살리며 보안 값도 바뀌면(체크포인트 되돌림이 덮어씀) 지우기 전 값 → 새 값
    const b2 = new Y.Doc();
    Y.applyUpdate(b2, Y.encodeStateAsUpdate(before));
    ((d.getMap('entities').get('e1') as Y.Map<Y.Map<Y.Map<unknown>>>).get('attrs')!.get('a2')!).set('sec', null);
    expect(secChangesBetween(b2, d)).toMatchObject([{ entityId: 'e1', attrId: 'a2', before: SEC, after: null }]);
  });

  it('[BH-model-557] 수정 1 TP5407-02 — 두 문서 상태 사이(서버 묶음 전후)의 보안 값 바뀜: 바뀐 · 되살아난 속성만, 지운 속성 · 같은 뜻은 빼고', () => {
    const d = base();
    setAttr(d, 'e1', 'a2', { sec: SEC });
    const before = new Y.Doc();
    Y.applyUpdate(before, Y.encodeStateAsUpdate(d));
    setAttr(d, 'e1', 'a1', { sec: SEC }); // 없음 → 값
    setAttr(d, 'e1', 'a2', { sec: null }); // 값 → 없음
    addEntity(d, { id: 'e7', name: '고객', phys: 'TB_C', attrs: [{ id: 'c1', name: '메일', phys: 'MAIL', sec: { ...SEC, kind: 'general' } }] });
    const got = secChangesBetween(before, d);
    // 묶음이 새로 만든 e7 · c1(가져오기 · 이동 사본)의 승계 값은 빠진다(수정 2 TP5407-06)
    expect(got.map((x) => [x.entityId, x.attrId, x.before?.kind ?? null, x.after?.kind ?? null])).toEqual([['e1', 'a1', null, 'sensitive'], ['e1', 'a2', 'sensitive', null]]);
    expect(got[0]).toEqual({ entityId: 'e1', attrId: 'a1', entity: { name: '주문', phys: 'TB_ORD' }, attr: { name: '전화번호', phys: 'TELNO' }, before: null, after: SEC });
    // 지운 속성은 빼고, 같은 문서끼리는 바뀐 것 없음
    const b2 = new Y.Doc();
    Y.applyUpdate(b2, Y.encodeStateAsUpdate(d));
    ((d.getMap('entities').get('e1') as Y.Map<Y.Map<Y.Map<unknown>>>).get('attrs')!.get('a1')!).set('del', { by: 'mod', at: '2026-12-16' });
    expect(secChangesBetween(b2, d)).toEqual([]);
    expect(secChangesBetween(b2, b2)).toEqual([]);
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
