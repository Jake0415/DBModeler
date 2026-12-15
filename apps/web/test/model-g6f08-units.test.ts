// T-P2-G6F08 순수 단위 — 표 보기 거르기 · 바꾸기 s=comb · 일괄 ‘표준’ · 엔터티 분류 · 미준수 수 · 속성 표 도메인 잠금 · PK 닿는 자식 · 표준 문장 ·
// 사전 탭 거르기 · 새 용어 분해 · 도메인 데이터 타입 → 논리 약어 · 직접 인덱스 이름 · 참조 새 확정본 · 화면 값(docView) 선택 칸.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { addAttr, addEntity, addRelation, attrsOf, fromSnapshot, liveItems, setAttrStd, setEntityKeys, setEntityStd, snapshotExtraOf, toDdlExtra, toSnapshot, transactAtomic, type AttrSnap, type LiveItems } from '@neodb/model-doc';
import { judgeInputSigs, mergeDdlExtra, type DdlExtra, type ModelCheckModel } from '@neodb/rules';
import { gridPass, gridRows, replacePlan, bulkPlan, applySig, stdOf, freshJudge, scopeJudge, trackStd, waitSig, docSigs, sigWait, pollNext, polling, JUDGE_POLL_MS, JUDGE_POLL_MAX, NA_WHY, type JudgeData } from '../src/pages/model/grid/gridModel';
import { CLS_WORD, badCount, clsHint, entityCls } from '../src/pages/model/panel/entityCls';
import { DOM_LOCK_FK, DOM_LOCK_STD, domLock, pkFollow, pkReach, stdSentence } from '../src/pages/model/panel/AttrTab';
import { nextIxName } from '../src/pages/model/panel/ConstraintTab';
import { dictHit, termDraft, basketRowOf } from '../src/pages/model/dict/dictModel';
import { logicalOf } from '../src/pages/model/dictPort';
import { refSource, staleVer } from '../src/pages/model/refs/refs';
import { createDocView } from '../src/pages/model/docView';
import { sampleSnapshot } from './modelFixtures';

const A = (id: string, name: string, o: Record<string, unknown> = {}) => ({ id, name, phys: name.toUpperCase(), type: 'V', len: 10, scale: null, pk: false, nn: false, dom: null, desc: '', ...o });
function model(): Y.Doc {
  const d = new Y.Doc();
  transactAtomic(d, (w) => {
    addEntity(w, { id: 'e-c', name: '고객', phys: 'CUST', attrs: [A('a-1', '고객번호', { pk: true, nn: true }), A('a-2', '고객명', { s: 'unreg' }), A('a-3', '비고', { s: 'na', naReason: '메모' })] });
    addEntity(w, { id: 'e-o', name: '주문', phys: 'ORD', attrs: [A('a-4', '주문번호', { pk: true, nn: true }), A('a-5', '고객번호')] });
    addEntity(w, { id: 'e-d', name: '주문상세', phys: 'ORD_DTL', attrs: [A('a-6', '주문번호', { pk: true, nn: true }), A('a-7', '고객번호', { pk: true, nn: true })] });
    addRelation(w, { id: 'r-1', from: 'e-c', to: 'e-o', kind: 'id', name: '', card: '0n', opt: 'must', onDelete: 'none', fk: [{ child: 'a-5', parent: 'a-1' }] });
    addRelation(w, { id: 'r-2', from: 'e-o', to: 'e-d', kind: 'id', name: '', card: '0n', opt: 'must', onDelete: 'none', fk: [{ child: 'a-6', parent: 'a-4' }, { child: 'a-7', parent: 'a-5' }] });
  });
  return d;
}
/** 받은 서버 판정 — 속성 id → 상태 · 판정 기준 순번 · 조회 번호 */
const J = (pairs: Array<[string, string]>, src: number | null, no: number): JudgeData => ({ byId: new Map(pairs), src, no });
/** 고객(e-c) 행의 표준 상태 — 속성 id 판정(freshJudge 결과)을 화면처럼 첫 엔터티 행에 맞춰(scopeJudge) 두 단계로 찾는다 */
const sC = (a: AttrSnap, flat: ReadonlyMap<string, string>): string | undefined => stdOf(a, scopeJudge(flat, liveItems(model())), 'e-c');
/** 추적 입력 — ACK 순번 · 확인 대기 · 판정 · 시작한 조회 수 · 내 편집 수 */
const inp = (seq: number, waiting: boolean, jd: JudgeData | null, fetchNo: number, localNo: number) => ({ save: { seq, waiting }, jd, fetchNo, localNo });

describe('표 보기 — 거르기 · 바꾸기 · 일괄 표준(BH-model-372 · 377 · 379 · 382 · PN-31G)', () => {
  it('[BH-model-372] 미준수 = comb · unreg, 비대상 = na, 판정이 문서 표시보다 먼저 · 보안 칸 없음 = 맞는 행 없음', () => {
    const items = liveItems(model());
    const names = (f: 'bad' | 'na' | 'sec', judge?: ReadonlyMap<string, string>) => gridRows(items, { filter: f, find: '', layout: 'L', ...(judge ? { judge: scopeJudge(judge, items) } : {}) }).map((r) => r.a.name);
    expect(names('bad')).toEqual(['고객명']);
    expect(names('na')).toEqual(['비고']);
    expect(names('sec')).toEqual([]);
    expect(names('bad', new Map([['a-4', 'comb'], ['a-2', 'ok']]))).toEqual(['주문번호']);
    const a2 = items.entities[0]!.attrs[1]!;
    expect(stdOf(a2)).toBe('unreg');
    expect(gridPass(a2, 'all')).toBe(true);
  });
  it('[BH-model-377] 바꾸기 계획 — 바뀐 속성은 s = comb, 비대상은 그대로 na', () => {
    const rows = gridRows(liveItems(model()), { filter: 'all', find: '', layout: 'L' });
    const plan = replacePlan(rows, '비', '참');
    expect(plan).toEqual([{ eid: 'e-c', aid: 'a-3', name: '참고', s: 'na' }]);
    expect(replacePlan(rows, '고객', '회원').map((x) => x.s)).toEqual(['comb', 'comb', 'comb', 'comb']);
    expect(replacePlan(rows, '', 'x')).toEqual([]);
  });
  it('[BH-model-379][BH-model-382][PN-31G] 일괄 ‘표준’ — 비대상은 사유가 있어야(목업 1613), 대상은 비대상이던 속성만 미등록으로', () => {
    const items = liveItems(model());
    expect(bulkPlan(['a-2'], items, { dom: '', nn: '', std: '', why: '' })).toEqual({ error: '바꿀 항목을 고르세요' });
    expect(bulkPlan(['a-2'], items, { dom: '', nn: '', std: 'na', why: ' ' })).toEqual({ error: NA_WHY });
    const na = bulkPlan(['a-2'], items, { dom: '', nn: '', std: 'na', why: ' 급여 ' });
    expect('targets' in na && na.targets[0]!.patch).toEqual({ s: 'na', naReason: '급여' });
    const back = bulkPlan(['a-2', 'a-3'], items, { dom: '', nn: '', std: 'in', why: '' });
    expect('targets' in back && back.targets.map((t) => t.patch)).toEqual([{}, { s: 'unreg', naReason: '' }]);
    expect(applySig(['b', 'a'], { dom: 'D', nn: '1', std: 'na', why: 'w' })).toBe('a,b|D|1|na|w');
  });
});

describe('엔터티 분류 · 미준수(BH-model-175 · 176 · 220 · 244 · 246)', () => {
  it('[BH-model-246] 분류어 안내 — 문서 분류, 없으면 물리 접미 · 이름 끝말, 기본 M', () => {
    expect(clsHint({ name: '고객', phys: 'CUST' })).toBe('M');
    expect(clsHint({ name: '공통코드', phys: 'CMN_CD' })).toBe('K');
    expect(clsHint({ name: '주문상세', phys: '' })).toBe('A');
    expect(clsHint({ name: '변경이력', phys: 'CHG_H' })).toBe('H');
    expect(clsHint({ name: '거래', phys: 'TRD_T' })).toBe('A');
    expect(clsHint({ name: '고객', phys: 'CUST', cls: 'K' })).toBe('K');
    expect(CLS_WORD.M).toBe('기본');
  });
  it('[BH-model-540] TP5405-03 표시 분류 — 문서 값 그대로, 없으면 빈 글자(이름 추정 없음 — 목업 nodeHTML e.c)', () => {
    expect(entityCls({ cls: 'A' })).toBe('A');
    expect(entityCls({ cls: 'H' })).toBe('H');
    expect(entityCls({})).toBe('');
  });
  it('[BH-model-176][BH-model-244] 미준수 수 — comb · unreg만, 참조는 0, 판정이 있으면 판정', () => {
    const items = liveItems(model());
    expect(badCount(items.entities[0]!)).toBe(1);
    expect(badCount(items.entities[0]!, new Map([['a-2', 'ok'], ['a-1', 'comb']]))).toBe(1);
    expect(badCount({ ...items.entities[0]!, ref: { area: 'x', id: 'y' } })).toBe(0);
  });
});

describe('속성 표 · 상세(BH-model-262 · 263 · 276 · 167)', () => {
  it('[BH-model-263] 도메인 잠금 — FK · 표준 용어(ok · req)', () => {
    const a = liveItems(model()).entities[0]!.attrs[0]!;
    expect(domLock(a, true, undefined)).toBe(DOM_LOCK_FK);
    expect(domLock(a, false, 'ok')).toBe(DOM_LOCK_STD);
    expect(domLock(a, false, 'req')).toBe(DOM_LOCK_STD);
    expect(domLock(a, false, 'unreg')).toBeNull();
  });
  it('[BH-model-262][BH-model-167] PK가 닿는 자식 FK — 식별 관계면 손자까지', () => {
    expect(pkReach(liveItems(model()), 'e-c', 'a-1')).toEqual([{ eid: 'e-o', aid: 'a-5' }]);
    // 자식 FK(a-5)가 식별 관계(r-1)라 PK가 아니어도 — 이 문서에서는 a-5는 일반 속성이라 손자까지 내려가지 않는다
    const d = model();
    transactAtomic(d, (w) => ((w.getMap('entities').get('e-o') as Y.Map<unknown>).get('attrs') as Y.Map<Y.Map<unknown>>).get('a-5')!.set('pk', true));
    expect(pkReach(liveItems(d), 'e-c', 'a-1')).toEqual([{ eid: 'e-o', aid: 'a-5' }, { eid: 'e-d', aid: 'a-7' }]);
  });
  it('[TPG6F08-03][BH-model-262] 참조 사본 자식은 PK 전파 · 재귀 대상이 아니다(목업 pkReach 821 ~ 824)', () => {
    const d = model();
    transactAtomic(d, (w) => {
      addEntity(w, { id: 'e-r', name: '공통코드', phys: 'CMN', ref: { area: 'ar', id: 'x', ver: 1 }, attrs: [A('a-r1', '고객번호', { pk: true, nn: true })] });
      addRelation(w, { id: 'r-3', from: 'e-c', to: 'e-r', kind: 'id', name: '', card: '0n', opt: 'must', onDelete: 'none', fk: [{ child: 'a-r1', parent: 'a-1' }] });
    });
    const items = liveItems(d);
    expect(pkReach(items, 'e-c', 'a-1')).toEqual([{ eid: 'e-o', aid: 'a-5' }]);
    const old = items.entities[0]!.attrs[0]!;
    expect(pkFollow(items, 'e-c', 'a-1', old, { ...old, dom: '번호V20' })!.map((x) => x.eid)).toEqual(['e-o']);
  });
  it('[TPG6F08-02][BH-model-167] PK 상속 칸 전체 비교 — 소수점만 · 도메인만 · 도메인 지움(null)도 자식 FK에 간다', () => {
    const items = liveItems(model());
    const old = { ...items.entities[0]!.attrs[0]!, dom: '번호V10' };
    expect(pkFollow(items, 'e-c', 'a-1', old, { ...old })).toBeNull();
    expect(pkFollow(items, 'e-c', 'a-1', old, { ...old, scale: 2 })).toEqual([{ eid: 'e-o', aid: 'a-5', patch: { phys: '고객번호', type: 'V', len: 10, scale: 2, dom: '번호V10' } }]);
    expect(pkFollow(items, 'e-c', 'a-1', old, { ...old, dom: '번호V20' })![0]!.patch.dom).toBe('번호V20');
    expect(pkFollow(items, 'e-c', 'a-1', old, { ...old, dom: null, type: null, len: null })![0]!.patch).toMatchObject({ dom: null, type: null, len: null });
    // 물리명 — 자식이 부모 물리명(또는 ORG_)을 따르던 경우만 새 이름으로
    expect(pkFollow(items, 'e-c', 'a-1', old, { ...old, phys: 'CUST_NO' })![0]!.patch.phys).toBe('CUST_NO');
    expect(pkFollow(items, 'e-c', 'a-1', { ...old, phys: 'X' }, { ...old, phys: 'CUST_NO' })![0]!.patch.phys).toBe('고객번호');
  });
  it('[TPG6F08-05][BH-model-372][BH-model-382] 내 편집 — 저장 확인 전 · 판정 기준이 ACK 순번 전이면 문서 표시, 기준이 ACK 순번에 닿으면 서버 판정', () => {
    const items = liveItems(model());
    const jd0 = J([['a-2', 'comb'], ['a-4', 'comb']], 10, 1);
    const m0 = trackStd(null, items, inp(10, false, jd0, 1, 0));
    expect(freshJudge(jd0, m0)).toEqual(jd0.byId);
    const d = model();
    transactAtomic(d, (w) => setAttrStd(w, 'e-c', 'a-2', { s: 'na', naReason: '메모' }));
    const now = liveItems(d);
    // 저장 확인 전 — 로컬 표시
    const m1 = trackStd(m0, now, inp(10, true, jd0, 1, 1));
    const fj = freshJudge(jd0, m1);
    expect([...fj]).toEqual([['a-4', 'comb']]);
    expect(gridRows(now, { filter: 'na', find: '', layout: 'L', judge: scopeJudge(fj, now) }).map((r) => r.a.id)).toEqual(['a-2', 'a-3']);
    expect(sC(now.entities[0]!.attrs[1]!, fj)).toBe('na');
    // 저장 확인(ACK 11) 뒤에도 판정 기준이 10이면 아직 갱신 전 — 로컬 표시 · 기준이 없으면(null)도 로컬 표시
    const m2 = trackStd(m1, now, inp(11, false, jd0, 1, 1));
    expect(m2.marks.get('a-2')!.need).toBe(11);
    expect(freshJudge(jd0, m2).has('a-2')).toBe(false);
    expect(freshJudge(J([['a-2', 'comb']], null, 2), trackStd(m2, now, inp(11, false, J([['a-2', 'comb']], null, 2), 2, 1))).has('a-2')).toBe(false);
  });
  it('[TPG6F08-R2-01][BH-model-372] ① 판정이 ACK보다 먼저(같은 순번 11) — ACK가 오는 순간 이미 받은 판정을 받아들인다', () => {
    const d = model();
    const jd0 = J([['a-3', 'na']], 10, 1);
    const m0 = trackStd(null, liveItems(d), inp(10, false, jd0, 1, 0));
    transactAtomic(d, (w) => setAttrStd(w, 'e-c', 'a-3', { s: 'unreg', naReason: '' }));
    const now = liveItems(d);
    const m1 = trackStd(m0, now, inp(10, true, jd0, 1, 1));
    // 판정 기준 11이 먼저 도착 — 아직 저장 확인 전이라 문서 표시
    const jd1 = J([['a-3', 'na']], 11, 2);
    const m2 = trackStd(m1, now, inp(10, true, jd1, 2, 1));
    expect(sC(now.entities[0]!.attrs[2]!, freshJudge(jd1, m2))).toBe('unreg');
    // ACK 11 — 가진 판정의 기준 11 ≥ 하한 11 → 바로 서버 값 · [비대상] 거르기 포함
    const m3 = trackStd(m2, now, inp(11, false, jd1, 2, 1));
    const fj = freshJudge(jd1, m3);
    expect(sC(now.entities[0]!.attrs[2]!, fj)).toBe('na');
    expect(gridRows(now, { filter: 'na', find: '', layout: 'L', judge: scopeJudge(fj, now) }).map((r) => r.a.id)).toEqual(['a-3']);
    expect(m3.marks.size).toBe(0);
  });
  it('[TPG6F08-R2-01][BH-model-372] ② ACK가 먼저 · 판정이 나중 — 기준 10은 문서 표시, 기준 11이 오면 서버 값', () => {
    const d = model();
    const jd0 = J([['a-2', 'comb']], 10, 1);
    const m0 = trackStd(null, liveItems(d), inp(10, false, jd0, 1, 0));
    transactAtomic(d, (w) => setAttrStd(w, 'e-c', 'a-2', { s: 'na', naReason: '메모' }));
    const now = liveItems(d);
    const m1 = trackStd(m0, now, inp(10, true, jd0, 1, 1));
    const m2 = trackStd(m1, now, inp(11, false, jd0, 1, 1));
    expect(sC(now.entities[0]!.attrs[1]!, freshJudge(jd0, m2))).toBe('na');
    const jd1 = J([['a-2', 'ok']], 11, 2);
    const m3 = trackStd(m2, now, inp(11, false, jd1, 2, 1));
    expect(sC(now.entities[0]!.attrs[1]!, freshJudge(jd1, m3))).toBe('ok');
  });
  it('[TPG6F08-R1-07][TPG6F08-R2-01][BH-model-372][BH-model-382] ③ 같은 상태값 재판정 — REG_DT 비대상 → ‘대상’ 뒤 서버가 자동 규칙으로 다시 na면 서버 값 · [비대상]에 포함', () => {
    const d = model();
    const jd0 = J([['a-3', 'na']], 10, 1);
    const m0 = trackStd(null, liveItems(d), inp(10, false, jd0, 1, 0));
    expect(freshJudge(jd0, m0).get('a-3')).toBe('na');
    // 일괄 편집 ‘대상’ — 문서 표시는 unreg(목업 1618)
    transactAtomic(d, (w) => setAttrStd(w, 'e-c', 'a-3', { s: 'unreg', naReason: '' }));
    const now = liveItems(d);
    const m1 = trackStd(m0, now, inp(10, true, jd0, 1, 1));
    const m2 = trackStd(m1, now, inp(11, false, jd0, 1, 1));
    // 아직 갱신 전(기준 10) — 로컬 표시 unreg · [비대상]에서 빠짐
    const old = freshJudge(jd0, m2);
    expect(sC(now.entities[0]!.attrs[2]!, old)).toBe('unreg');
    expect(gridRows(now, { filter: 'na', find: '', layout: 'L', judge: scopeJudge(old, now) }).map((r) => r.a.id)).toEqual([]);
    // 자동 비대상 규칙으로 다시 na(앞과 같은 값) · 기준 11 — 서버 값 표시 · 거르기 포함
    const jd1 = J([['a-3', 'na']], 11, 2);
    const m3 = trackStd(m2, now, inp(11, false, jd1, 2, 1));
    const renewed = freshJudge(jd1, m3);
    expect(sC(now.entities[0]!.attrs[2]!, renewed)).toBe('na');
    expect(gridRows(now, { filter: 'na', find: '', layout: 'L', judge: scopeJudge(renewed, now) }).map((r) => r.a.id)).toEqual(['a-3']);
    // 같은 입력으로 다시 불러도(StrictMode 두 번 렌더) 결과가 같다
    const again = trackStd(m3, now, inp(11, false, jd1, 2, 1));
    expect([...again.marks]).toEqual([...m3.marks]);
    expect(freshJudge(jd1, again)).toEqual(renewed);
  });
  it('[TPG6F08-R2-02][BH-model-120][BH-model-372] ④ 일괄 편집 뒤 실행 취소 — 판정 입력이 원래대로면 바로 앞 서버 판정 · 중간 판정은 쓰지 않고 실행 취소 ACK 뒤 판정을 받아들인다', () => {
    const d = model();
    // 문서 unreg · 서버가 자동으로 na로 판정한 행(a-2)
    const jd0 = J([['a-2', 'na']], 10, 1);
    const m0 = trackStd(null, liveItems(d), inp(10, false, jd0, 1, 0));
    transactAtomic(d, (w) => setAttrStd(w, 'e-c', 'a-2', { s: 'comb', naReason: '' }));
    const m1 = trackStd(m0, liveItems(d), inp(11, false, jd0, 1, 1));
    expect(sC(liveItems(d).entities[0]!.attrs[1]!, freshJudge(jd0, m1))).toBe('comb');
    // 실행 취소 — 문서 표시가 unreg로 돌아옴 → 바로 앞 서버 판정 na · [비대상]에 포함
    transactAtomic(d, (w) => setAttrStd(w, 'e-c', 'a-2', { s: 'unreg', naReason: '' }));
    const back = liveItems(d);
    const m2 = trackStd(m1, back, inp(11, true, jd0, 1, 2));
    const fj = freshJudge(jd0, m2);
    expect(sC(back.entities[0]!.attrs[1]!, fj)).toBe('na');
    expect(gridRows(back, { filter: 'na', find: '', layout: 'L', judge: scopeJudge(fj, back) }).map((r) => r.a.id)).toEqual(['a-2', 'a-3']);
    // 실행 취소 ACK 12 · 중간 판정(기준 11 — 되돌리기 전 comb 반영)은 쓰지 않고 바로 앞 판정 유지
    const mid = J([['a-2', 'comb']], 11, 2);
    const m3 = trackStd(m2, back, inp(12, false, mid, 2, 2));
    expect(sC(back.entities[0]!.attrs[1]!, freshJudge(mid, m3))).toBe('na');
    // 기준 12 판정 — 받아들임
    const jd2 = J([['a-2', 'na']], 12, 3);
    const m4 = trackStd(m3, back, inp(12, false, jd2, 3, 2));
    expect(m4.marks.size).toBe(0);
    expect(sC(back.entities[0]!.attrs[1]!, freshJudge(jd2, m4))).toBe('na');
  });
  it('[TPG6F08-R2-01][BH-model-372] ⑤ 다른 편집자 변경(내 편집 없음) — 본 뒤 시작한 조회의 판정을 받아들인다(앞 판정 기준 + 1로 고정하지 않음)', () => {
    const d = model();
    const jd0 = J([['a-2', 'comb']], 10, 1);
    const m0 = trackStd(null, liveItems(d), inp(10, false, jd0, 1, 0));
    // 재접속 — 원격 변경(서버 순번 11)의 판정(기준 11)이 그 변경보다 먼저 도착해 있음 · 조회 2는 변경을 보기 전에 시작
    const early = J([['a-2', 'na']], 11, 2);
    transactAtomic(d, (w) => setAttrStd(w, 'e-c', 'a-2', { s: 'na', naReason: '메모' }));
    const now = liveItems(d);
    const m1 = trackStd(m0, now, inp(10, false, early, 2, 0));
    expect(m1.marks.get('a-2')!.need).toEqual({ after: 2 });
    expect(freshJudge(early, m1).has('a-2')).toBe(false);
    expect(sC(now.entities[0]!.attrs[1]!, freshJudge(early, m1))).toBe('na');
    // 본 뒤 시작한 조회 3 — 기준이 그대로 11이어도 받아들임(하한 12로 막지 않음) · 서버 값
    const next = J([['a-2', 'ex']], 11, 3);
    const m2 = trackStd(m1, now, inp(10, false, next, 3, 0));
    expect(m2.marks.size).toBe(0);
    expect(sC(now.entities[0]!.attrs[1]!, freshJudge(next, m2))).toBe('ex');
  });
  it('[TPG6F08-R2-03] ⑥ 기다리는 행의 서명 — 기다림이 생기거나 하한이 바뀌면 달라지고, 다 받아들이면 빈 값', () => {
    const d = model();
    const jd0 = J([['a-2', 'comb']], 10, 1);
    const m0 = trackStd(null, liveItems(d), inp(10, false, jd0, 1, 0));
    expect(waitSig(m0)).toBe('');
    transactAtomic(d, (w) => setAttrStd(w, 'e-c', 'a-2', { s: 'na', naReason: '메모' }));
    const m1 = trackStd(m0, liveItems(d), inp(10, true, jd0, 1, 1));
    const m2 = trackStd(m1, liveItems(d), inp(11, false, jd0, 1, 1));
    expect(waitSig(m1)).not.toBe('');
    expect(waitSig(m2)).not.toBe(waitSig(m1));
    const jd1 = J([['a-2', 'na']], 11, 2);
    expect(waitSig(trackStd(m2, liveItems(d), inp(11, false, jd1, 2, 1)))).toBe('');
  });
  it('[BH-model-276] 표준 상태 문장(목업 agDetail 1038)', () => {
    const a = liveItems(model()).entities[0]!.attrs[2]!;
    expect(stdSentence(a, 'ok')).toBe('사전의 표준 용어와 같습니다');
    expect(stdSentence(a, 'na')).toBe('표준 비대상 — 메모');
    expect(stdSentence({ ...a, exReason: '사유' }, 'ex')).toBe('예외 — 사유');
    expect(stdSentence(a, 'ex')).toBe('예외 — 사유 없음');
    expect(stdSentence(a, 'comb')).toContain('단어를 조합하면');
    expect(stdSentence(a, 'unreg')).toContain('사전에 없는 단어');
    expect(stdSentence(a, 'req')).toBe('용어 신청 중');
    expect(stdSentence(a, undefined)).toBe('');
  });
  it('[BH-model-293] 직접 인덱스 이름 — <테이블>_IX90부터', () => {
    const e = liveItems(model()).entities[0]!;
    expect(nextIxName(e)).toBe('CUST_IX90');
    expect(nextIxName({ ...e, ix: [{ n: 'CUST_IX90', c: ['a-1'] }] })).toBe('CUST_IX91');
  });
});

describe('표 보기 판정 신선도 — 판정 입력 지문 sig(T-P2-G6F26 · D-086 · F-768 · F-769)', () => {
  /** 서버 판정(sig 있는 응답) — 판정한 문서의 지문을 함께 */
  const JS = (pairs: Array<[string, string]>, judged: LiveItems, src: number | null, no: number): JudgeData => ({ byId: new Map(pairs), src, no, sigs: docSigs(judged) });
  const a2 = (it: LiveItems) => it.entities[0]!.attrs[1]!;
  const a3 = (it: LiveItems) => it.entities[0]!.attrs[2]!;
  const naIds = (it: LiveItems, fj: ReadonlyMap<string, string>) => gridRows(it, { filter: 'na', find: '', layout: 'L', judge: scopeJudge(fj, it) }).map((r) => r.a.id);
  const rename = (d: Y.Doc, id: string, name: string) => transactAtomic(d, (w) => { (attrsOf(w, 'e-c')!.get(id) as Y.Map<unknown>).set('name', name); });

  it('[BH-model-372][TPG6F08-R3-01] ① 원격 변경 뒤 옛 투영(sig 다름)은 로컬 표시 · 새 투영(sig 같음)이 오면 서버 값 — 조회 번호 · 도착 순서와 상관없이', () => {
    const d = model();
    const before = liveItems(d);
    const jd0 = JS([['a-2', 'comb']], before, 10, 1);
    const m0 = trackStd(null, before, inp(10, false, jd0, 1, 0));
    // 다른 편집자(또는 같은 사용자의 다른 탭)가 a-2를 비대상으로 — 이 탭의 편집 수는 그대로
    transactAtomic(d, (w) => setAttrStd(w, 'e-c', 'a-2', { s: 'na', naReason: '메모' }));
    const now = liveItems(d);
    const m1 = trackStd(m0, now, inp(10, false, jd0, 2, 0));
    // 변경을 본 뒤 시작한 조회(3)가 아직 옛 투영(기준 10 · 옛 지문)을 돌려줌 — 옛 규칙은 받아들였다(R3-01)
    const stale = JS([['a-2', 'comb']], before, 10, 3);
    const m2 = trackStd(m1, now, inp(10, false, stale, 3, 0));
    const fj = freshJudge(stale, m2, docSigs(now));
    expect(sC(a2(now), fj)).toBe('na');
    expect(naIds(now, fj)).toEqual(['a-2', 'a-3']);
    expect(sigWait(stale, docSigs(now))).not.toBe('');
    // 새 투영 — 지문이 지금 문서와 같으면 서버 값(다른 값이어도)
    const fresh = JS([['a-2', 'ex']], now, 11, 4);
    const m3 = trackStd(m2, now, inp(10, false, fresh, 4, 0));
    expect(sC(a2(now), freshJudge(fresh, m3, docSigs(now)))).toBe('ex');
    expect(sigWait(fresh, docSigs(now))).toBe('');
  });

  it('[BH-model-120][BH-model-372][TPG6F08-R3-02] ② s만 되돌리고 논리명은 바뀐 행 — 표준 표시가 같아도 옛 판정을 다시 쓰지 않는다', () => {
    const d = model();
    const before = liveItems(d);
    const jd0 = JS([['a-2', 'na']], before, 10, 1); // 문서 unreg · 서버가 na로 판정하던 행
    const m0 = trackStd(null, before, inp(10, false, jd0, 1, 0));
    rename(d, 'a-2', '고객메모');
    transactAtomic(d, (w) => setAttrStd(w, 'e-c', 'a-2', { s: 'comb' }));
    const mid = liveItems(d);
    const m1 = trackStd(m0, mid, inp(11, false, jd0, 1, 1));
    // 일괄 편집으로 s만 unreg로 되돌림 — 논리명은 바뀐 채
    transactAtomic(d, (w) => setAttrStd(w, 'e-c', 'a-2', { s: 'unreg' }));
    const now = liveItems(d);
    const m2 = trackStd(m1, now, inp(12, false, jd0, 1, 2));
    const fj = freshJudge(jd0, m2, docSigs(now));
    expect(sC(a2(now), fj)).toBe('unreg');
    expect(naIds(now, fj)).toEqual(['a-3']);
  });

  it('[BH-model-120][BH-model-372][TPG6F08-R3-02] ③ 중간 판정을 받아들인 뒤 실행 취소 — 지금 문서와 지문이 같은 판정이 오면 그 값, 그 전에는 중간 판정을 쓰지 않는다', () => {
    const d = model();
    const before = liveItems(d);
    const jd0 = JS([['a-2', 'na']], before, 10, 1);
    const m0 = trackStd(null, before, inp(10, false, jd0, 1, 0));
    transactAtomic(d, (w) => setAttrStd(w, 'e-c', 'a-2', { s: 'comb' }));
    const mid = liveItems(d);
    // 중간 판정(편집 반영) 받아들임
    const jdMid = JS([['a-2', 'comb']], mid, 11, 2);
    const m1 = trackStd(m0, mid, inp(11, false, jdMid, 2, 1));
    expect(sC(a2(mid), freshJudge(jdMid, m1, docSigs(mid)))).toBe('comb');
    // 실행 취소 — 문서는 처음과 같다. 중간 판정(지문 다름)은 쓰지 않고 문서 표시
    transactAtomic(d, (w) => setAttrStd(w, 'e-c', 'a-2', { s: 'unreg' }));
    const back = liveItems(d);
    const m2 = trackStd(m1, back, inp(12, false, jdMid, 2, 2));
    expect(sC(a2(back), freshJudge(jdMid, m2, docSigs(back)))).toBe('unreg');
    // 지문이 같은 판정 — 기준 순번이 ACK보다 낮아도(같은 입력의 판정) 그 값 · [비대상] 거르기 포함
    const jdBack = JS([['a-2', 'na']], back, 11, 3);
    const m3 = trackStd(m2, back, inp(12, false, jdBack, 3, 2));
    const fj = freshJudge(jdBack, m3, docSigs(back));
    expect(sC(a2(back), fj)).toBe('na');
    expect(naIds(back, fj)).toEqual(['a-2', 'a-3']);
  });

  it('[BH-model-372][BH-model-382] ④ 판정 먼저 · ACK 나중 / ACK 먼저 · 판정 나중 — 지문이 같으면 ACK와 상관없이 서버 값', () => {
    for (const ackFirst of [false, true]) {
      const d = model();
      const before = liveItems(d);
      const jd0 = JS([['a-3', 'na']], before, 10, 1);
      const m0 = trackStd(null, before, inp(10, false, jd0, 1, 0));
      transactAtomic(d, (w) => setAttrStd(w, 'e-c', 'a-3', { s: 'unreg', naReason: '' }));
      const now = liveItems(d);
      const save = ackFirst ? inp(11, false, jd0, 1, 1) : inp(10, true, jd0, 1, 1);
      const m1 = trackStd(m0, now, save);
      expect(sC(a3(now), freshJudge(jd0, m1, docSigs(now)))).toBe('unreg');
      const jd1 = JS([['a-3', 'ok']], now, 11, 2);
      const m2 = trackStd(m1, now, { ...save, jd: jd1, fetchNo: 2 });
      expect(sC(a3(now), freshJudge(jd1, m2, docSigs(now)))).toBe('ok');
    }
  });

  it('[BH-model-382][TPG6F08-R1-07] ⑤ REG_DT 비대상 → ‘대상’ → 서버가 자동 비대상 규칙으로 다시 na(같은 상태값) — 서버 값 · [비대상] 거르기', () => {
    const d = model();
    rename(d, 'a-3', 'REG_DT');
    const before = liveItems(d);
    const jd0 = JS([['a-3', 'na']], before, 10, 1);
    const m0 = trackStd(null, before, inp(10, false, jd0, 1, 0));
    transactAtomic(d, (w) => setAttrStd(w, 'e-c', 'a-3', { s: 'unreg', naReason: '' }));
    const now = liveItems(d);
    const m1 = trackStd(m0, now, inp(11, false, jd0, 1, 1));
    const old = freshJudge(jd0, m1, docSigs(now));
    expect(sC(a3(now), old)).toBe('unreg');
    expect(naIds(now, old)).toEqual([]);
    const jd1 = JS([['a-3', 'na']], now, 11, 2);
    const m2 = trackStd(m1, now, inp(11, false, jd1, 2, 1));
    const fj = freshJudge(jd1, m2, docSigs(now));
    expect(sC(a3(now), fj)).toBe('na');
    expect(naIds(now, fj)).toEqual(['a-3']);
  });

  it('[F-769][TPG6F08-R3-03] ⑥ 재조회 상한 — 지문이 다른 행이 있으면 3초마다 최대 5번, 그 뒤 멈추고 다음 편집(기다림 열쇠 바뀜) · 포커스 때 다시', () => {
    expect([JUDGE_POLL_MS, JUDGE_POLL_MAX]).toEqual([3000, 5]);
    let p = pollNext(null, 'a-2:x', 'fetched');
    expect(p).toEqual({ key: 'a-2:x', tries: 0 });
    expect(polling(p)).toBe(true);
    for (let i = 0; i < 5; i++) p = pollNext(p, 'a-2:x', 'fetched');
    expect(p.tries).toBe(5);
    expect(polling(p)).toBe(false);
    expect(polling(pollNext(p, 'a-2:y', 'fetched'))).toBe(true); // 다음 편집
    expect(polling(pollNext(p, 'a-2:x', 'focus'))).toBe(true); // 포커스
    expect(polling(pollNext(p, '', 'focus'))).toBe(false); // 기다리는 행 없음
    // sig 없는 옛 응답도 같은 상한 — 기다림 열쇠 = 지문 기다림 + 옛 규칙 기다림
    const d = model();
    const jd0 = J([['a-2', 'comb']], null, 1);
    const m0 = trackStd(null, liveItems(d), inp(10, false, jd0, 1, 0));
    transactAtomic(d, (w) => setAttrStd(w, 'e-c', 'a-2', { s: 'na', naReason: '메모' }));
    const m1 = trackStd(m0, liveItems(d), inp(11, false, jd0, 1, 1));
    expect(waitSig(m1)).not.toBe('');
    expect(sigWait(jd0, docSigs(liveItems(d)))).toBe('');
  });

  it('[TPG6F26-02][BH-model-372] 두 엔터티에 같은 속성 id — 서버 판정은 목록 행 엔터티(첫 엔터티) 행에만, 둘째 행은 문서 표시 · 지문도 첫 엔터티 행', () => {
    const d = new Y.Doc();
    transactAtomic(d, (w) => {
      addEntity(w, { id: 'e-1', name: '고객', phys: 'CUST', attrs: [A('x', '고객명', { s: 'unreg' })] });
      addEntity(w, { id: 'e-2', name: '회원', phys: 'MEMB', attrs: [A('x', '회원명', { s: 'na', naReason: '메모' })] });
    });
    const it0 = liveItems(d);
    const by = judgeInputSigs({ entities: it0.entities, relations: [] } as unknown as ModelCheckModel).byEnt;
    expect(docSigs(it0).get('x')).toBe(by['e-1']!.x);
    expect(by['e-1']!.x).not.toBe(by['e-2']!.x);
    const fj = scopeJudge(new Map([['x', 'ok']]), it0, new Map([['x', 'e-1']]));
    const [r1, r2] = gridRows(it0, { filter: 'all', find: '', layout: 'L', judge: fj });
    expect([r1!.e.id, stdOf(r1!.a, fj, r1!.e.id)]).toEqual(['e-1', 'ok']);
    expect([r2!.e.id, stdOf(r2!.a, fj, r2!.e.id)]).toEqual(['e-2', 'na']); // 다른 엔터티 판정이 붙지 않는다
    expect(gridRows(it0, { filter: 'na', find: '', layout: 'L', judge: fj }).map((r) => r.e.id)).toEqual(['e-2']);
    // 서버 행 엔터티가 지금 문서의 첫 엔터티가 아니면(순서가 바뀜) 그 판정은 버린다
    expect(scopeJudge(new Map([['x', 'ok']]), it0, new Map([['x', 'e-2']])).size).toBe(0);
    // 같은 id가 하나뿐이어도 (엔터티, 속성) 두 단계 · ent가 없는 판정도 첫 엔터티 행으로
    const two = (m: ReadonlyMap<string, ReadonlyMap<string, string>>) => [...m].map(([e, r]) => [e, [...r]]);
    expect(two(scopeJudge(new Map([['a-2', 'comb']]), liveItems(model()), new Map([['a-2', 'e-c']])))).toEqual([['e-c', [['a-2', 'comb']]]]);
    expect(two(scopeJudge(new Map([['a-2', 'comb']]), liveItems(model())))).toEqual([['e-c', [['a-2', 'comb']]]]);
  });

  it('[TPG6F26-R1-02][BH-model-372] 속성 id가 `e1\\u0001x`인 별도 속성 + 중복 속성 x(e1 · e2) — 행마다 판정이 섞이지 않는다(상태 · 거르기)', () => {
    const d = new Y.Doc();
    const odd = 'e1\u0001x';
    transactAtomic(d, (w) => {
      addEntity(w, { id: 'e1', name: '고객', phys: 'CUST', attrs: [A('x', '고객명', { s: 'unreg' })] });
      addEntity(w, { id: 'e2', name: '회원', phys: 'MEMB', attrs: [A('x', '회원명', { s: 'unreg' })] });
      addEntity(w, { id: 'e3', name: '주문', phys: 'ORD', attrs: [A(odd, '주문명', { s: 'unreg' })] });
    });
    const it0 = liveItems(d);
    // 서버 목록 — x(e1 행) = 비대상, 별도 속성(e3 행) = 표준
    const fj = scopeJudge(new Map([['x', 'na'], [odd, 'ok']]), it0, new Map([['x', 'e1'], [odd, 'e3']]));
    const rows = gridRows(it0, { filter: 'all', find: '', layout: 'L', judge: fj });
    expect(rows.map((r) => [r.e.id, r.a.id, stdOf(r.a, fj, r.e.id)])).toEqual([['e1', 'x', 'na'], ['e2', 'x', 'unreg'], ['e3', odd, 'ok']]);
    expect(gridRows(it0, { filter: 'na', find: '', layout: 'L', judge: fj }).map((r) => [r.e.id, r.a.id])).toEqual([['e1', 'x']]);
    expect(gridRows(it0, { filter: 'bad', find: '', layout: 'L', judge: fj }).map((r) => [r.e.id, r.a.id])).toEqual([['e2', 'x']]);
    // 목록 순서가 반대여도 같다
    const rev = scopeJudge(new Map([[odd, 'ok'], ['x', 'na']]), it0, new Map([['x', 'e1'], [odd, 'e3']]));
    expect(rows.map((r) => stdOf(r.a, rev, r.e.id))).toEqual(['na', 'unreg', 'ok']);
  });

  it('[TPG6F26-03][BH-model-372] 사본 본문 extra(s · reqDoc가 extra에만) — 화면 지문이 worker와 같은 우선순위로 병합(서버 sig = 화면 sig)', () => {
    const snap = sampleSnapshot();
    const e0 = snap.entities[0]!, a0 = e0.attrs[0]!;
    const body = { ...snap, extra: { attrs: { [a0.id]: { s: 'req', reqDoc: 'D-J2' } } } };
    const doc = fromSnapshot(body as typeof snap);
    expect(snapshotExtraOf(doc)).toEqual(body.extra);
    expect(Object.keys(toSnapshot(doc))).not.toContain('extra'); // Y 상태 · 저장 · 해시에는 나가지 않는다
    const items = liveItems(doc);
    // worker modelOfSnapshot과 같은 계산 — 본문 extra 위에 문서 표시(rules mergeDdlExtra)
    const server = judgeInputSigs({ entities: body.entities, relations: body.relations, extra: mergeDdlExtra(body.extra as DdlExtra, toDdlExtra(body) as DdlExtra) } as unknown as ModelCheckModel).byEnt[e0.id]![a0.id];
    expect(docSigs(items, snapshotExtraOf(doc)).get(a0.id)).toBe(server);
    expect(docSigs(items).get(a0.id)).not.toBe(server); // extra를 잃으면 영영 다르다(고치기 전)
    // 문서 표시가 있으면 문서 표시가 이긴다(worker와 같은 우선순위)
    transactAtomic(doc, (w) => setAttrStd(w, e0.id, a0.id, { s: 'na', naReason: '메모' }));
    const now = liveItems(doc);
    const want = judgeInputSigs({ entities: now.entities, relations: now.relations, extra: mergeDdlExtra(body.extra as DdlExtra, toDdlExtra(now) as DdlExtra) } as unknown as ModelCheckModel).byEnt[e0.id]![a0.id];
    expect(docSigs(now, snapshotExtraOf(doc)).get(a0.id)).toBe(want);
    expect(want).toBe(docSigs(now).get(a0.id));
  });

  it('[BH-model-372] sig 없는 행은 수정 3 규칙 · sig 있는 행은 지문 규칙 — 한 응답에 섞여도 행마다', () => {
    const d = model();
    const before = liveItems(d);
    const mixed: JudgeData = { byId: new Map([['a-2', 'comb'], ['a-4', 'ok']]), src: 10, no: 1, sigs: new Map([['a-2', docSigs(before).get('a-2')!]]) };
    const m0 = trackStd(null, before, inp(10, false, mixed, 1, 0));
    const fj = freshJudge(mixed, m0, docSigs(before));
    expect([fj.get('a-2'), fj.get('a-4')]).toEqual(['comb', 'ok']);
    // 지문 모드에서 목록에 없는 문서 속성(막 추가 — 아직 투영 전)은 기다림
    expect(sigWait(mixed, docSigs(before))).toContain('a-1');
    expect(sigWait(mixed, docSigs(before))).not.toContain('a-2:');
  });
});

describe('사전 탭(BH-model-071 · 076 · 084)', () => {
  it('[BH-model-071] 검색은 용어명 · 약어(대문자)로만', () => {
    expect(dictHit({ name: '고객번호', abbr: 'CUST_NO' }, '번호')).toBe(true);
    expect(dictHit({ name: '경도', abbr: 'LOT' }, '번호')).toBe(false);
    expect(dictHit({ name: '경도', abbr: 'LOT' }, 'lo')).toBe(true);
    expect(dictHit({ name: '경도', abbr: 'LOT' }, '')).toBe(true);
  });
  it('[BH-model-076][BH-model-178] 도메인 데이터 타입 → 논리 약어', () => {
    expect(logicalOf('NUMERIC')).toBe('N');
    expect(logicalOf('varchar')).toBe('V');
    expect(logicalOf('CHAR')).toBe('C');
    expect(logicalOf('XML')).toBe('XML');
    expect(logicalOf(null)).toBeNull();
  });
  it('[BH-model-084] 새 용어 분해 — 문맥이 없으면 약어 없이 명V100, 바구니 줄에 약어 · 도메인', () => {
    expect(termDraft('고객관리명', null)).toEqual({ abbr: '', dom: '명V100', unknown: [] });
    const row = basketRowOf('고객관리명', '영역', '고객', { abbr: 'CUST_MNG_NM', dom: '명V100' });
    expect(row).toMatchObject({ kind: 'term', op: 'add', name: '고객관리명', abbr: 'CUST_MNG_NM', dom: '명V100', from: '모델 영역 › 고객' });
    expect(basketRowOf('x', '영역', null)).not.toHaveProperty('abbr');
  });
  it('[BH-model-084] 새 용어 분해 — 사전 단어로 약어 · 분류어 도메인, 모르는 단어는 약어 비움', () => {
    const w = (name: string, abbr: string) => ({ kind: 'word', id: name, name, abbr, ver: 1, status: 'active' });
    const ctx = { dict: [w('고객', 'CUST'), w('관리', 'MNG'), w('명', 'NM'), w('일자', 'DT')], open: [], policy: { naming: { sep: '_' } } } as never;
    expect(termDraft('고객관리명', ctx)).toEqual({ abbr: 'CUST_MNG_NM', dom: '명V100', unknown: [] });
    expect(termDraft('고객일자', ctx)).toEqual({ abbr: 'CUST_DT', dom: '연월일C8', unknown: [] });
    expect(termDraft('고객쀍', ctx)).toEqual({ abbr: '', dom: '명V100', unknown: ['쀍'] });
  });
});

describe('참조 엔터티(BH-model-180 · 248 · 249)', () => {
  it('[BH-model-180][BH-model-248] 새 확정본 판 — 참조 판보다 새것일 때만', () => {
    expect(staleVer({ area: 'a', id: 'e', ver: 1 }, 2)).toBe(2);
    expect(staleVer({ area: 'a', id: 'e', ver: 2 }, 2)).toBeNull();
    expect(staleVer({ area: 'a', id: 'e' }, 1)).toBe(1);
    expect(staleVer({ area: 'a', id: 'e', ver: 1 }, null)).toBeNull();
  });
  it('[BH-model-249] 원본 사본에서 그 엔터티 읽기', () => {
    const body = { entities: [{ id: 'e', name: '공통코드', phys: 'CMN_CD', attrs: [{ id: 'a', name: '코드', phys: 'CD', type: 'V', len: 10, scale: null, pk: true, nn: true, dom: null, desc: '' }] }] };
    expect(refSource(body, 'e')).toMatchObject({ name: '공통코드', phys: 'CMN_CD', attrs: [{ id: 'a', name: '코드', pk: true, type: 'V', len: 10 }] });
    expect(refSource(body, 'x')).toBeNull();
    expect(refSource({}, 'e')).toBeNull();
  });
});

describe('화면 값(docView) — model-doc 선택 칸(G6F08 근본 원인)', () => {
  it('[BH-model-251][BH-model-250][BH-model-289][BH-model-291] s · cand · 기본값 · reqDoc · ix · ref.ver가 liveItems와 같게', () => {
    const d = fromSnapshot(sampleSnapshot());
    transactAtomic(d, (w) => {
      addEntity(w, { id: 'e-r', name: '참조', phys: 'REF', ref: { area: 'ar', id: 'x', ver: 3 }, attrs: [] });
      const ent = liveItems(w).entities[0]!;
      const a = ent.attrs[0]!;
      setAttrStd(w, ent.id, a.id, { s: 'comb', cand: true, exReason: '사유' });
      (((w.getMap('entities').get(ent.id) as Y.Map<unknown>).get('attrs') as Y.Map<Y.Map<unknown>>).get(a.id)!).set('defaultValue', "'N'");
      setEntityStd(w, ent.id, { reqDoc: 'AP-1' });
      setEntityKeys(w, ent.id, { ix: [{ n: 'X_IX90', c: [a.id] }] });
      addAttr(w, ent.id, { id: 'a-new', name: '새', phys: 'NEW', s: 'na', naReason: '메모' });
    });
    const v = createDocView(d);
    const got: LiveItems = v.get();
    const want = liveItems(d);
    expect(got.entities).toEqual(want.entities);
    const e0 = got.entities[0]!;
    expect(e0.reqDoc).toBe('AP-1');
    expect(e0.ix).toEqual([{ n: 'X_IX90', c: [e0.attrs[0]!.id] }]);
    expect(e0.attrs[0]).toMatchObject({ s: 'comb', cand: true, defaultValue: "'N'" });
    expect(got.entities.find((x) => x.id === 'e-r')!.ref).toEqual({ area: 'ar', id: 'x', ver: 3 });
    v.destroy();
  });
  it('[TPG6F08-06][BH-model-251] term · uks · xDiff — 뷰 만들기 전 값 · 만든 뒤 바꾼 값 모두 liveItems와 같게', () => {
    const d = fromSnapshot(sampleSnapshot());
    const ent0 = liveItems(d).entities[0]!;
    const [a0, a1] = [ent0.attrs[0]!, ent0.attrs[1]!];
    const xd = (w: Y.Doc, x: { n: string[]; d: string[] }) => (w.getMap('entities').get(ent0.id) as Y.Map<unknown>).set('xDiff', x);
    transactAtomic(d, (w) => {
      setAttrStd(w, ent0.id, a0.id, { s: 'ok', term: 'T-1' });
      setEntityStd(w, ent0.id, { term: 'ET-1' });
      setEntityKeys(w, ent0.id, { uks: [[a1.id]] });
      xd(w, { n: ['고객'], d: ['CUST'] });
    });
    const v = createDocView(d);
    const e0 = () => v.get().entities.find((x) => x.id === ent0.id)!;
    expect(v.get().entities).toEqual(liveItems(d).entities);
    expect(e0()).toMatchObject({ term: 'ET-1', uks: [[a1.id]], xDiff: { n: ['고객'], d: ['CUST'] } });
    expect(e0().attrs[0]!.term).toBe('T-1');
    transactAtomic(d, (w) => {
      setAttrStd(w, ent0.id, a0.id, { term: 'T-2' });
      setEntityStd(w, ent0.id, { term: 'ET-2' });
      setEntityKeys(w, ent0.id, { uks: [[a0.id, a1.id]] });
      xd(w, { n: ['회원'], d: [] });
    });
    expect(v.get().entities).toEqual(liveItems(d).entities);
    expect(e0()).toMatchObject({ term: 'ET-2', uks: [[a0.id, a1.id]], xDiff: { n: ['회원'], d: [] } });
    expect(e0().attrs[0]!.term).toBe('T-2');
    v.destroy();
  });
});
