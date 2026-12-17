// T-P2-503c 단위 — 종류 bulk(표준 맞추기 적용) 처리기: 등록표 · model-doc 형 ↔ domain 형 같음 · build 표(처리 다섯 × 속성/엔터티 칸 —
// 목업 model.html 2766 ~ 2785줄) · 동료 편집 보호(필드 단위 — 다른 필드는 적용 WR-16, 비교 필드는 review changed, 지움 · 참조 · 같은 이름 다시 만듦 = gone) ·
// build 비교 = rules alignStale(같은 사례 표). DB 없이.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
  JUDGE_RULES_VER, STD_ALIGN_FIELDS, STD_ALIGN_MODEL_ACTIONS, alignWatch,
  type JudgeBasis, type StdAlignAction, type StdAlignField, type StdAlignItemKind, type StdAlignValue, type StdAlignValues,
} from '@neodb/domain';
import {
  BULK_ALIGN_ACTIONS, BULK_ALIGN_FIELDS, addAttr, addEntity, attrsOf, createDoc, deleteEntity, entitiesMap, parseBatchRequest, toSnapshot,
  type BatchRequest, type BulkAlignAction, type BulkAlignField, type BulkAlignItem, type BulkAlignPayload, type BulkAlignValue,
} from '@neodb/model-doc';
import { alignItemNow, alignStale } from '@neodb/rules';
import { defaultBatchKinds } from '../src/batch/kinds/index.js';
import { bulkKind, modelOfSnapshot } from '../src/batch/kinds/bulk.js';
import type { BatchCtx } from '../src/batch/types.js';

const META = { systemCode: 'HR', area: '00000000-0000-4000-8000-000000000001', ver: 1 };
const CTX: BatchCtx = { areaId: META.area, ver: 1, changeBatchId: '11111111-1111-4111-8111-111111111111', at: '2026-12-08T00:00:00.000Z' };
const BASIS = { srcSeq: 3, dictGen: 1, typeGen: 1, policyGen: 1, rulesVer: JUDGE_RULES_VER };

function doc0(): Y.Doc {
  const d = createDoc(META);
  addEntity(d, {
    id: 'e-cust', name: '고객', phys: 'TB_CUST', attrs: [
      { id: 'a-no', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10, pk: true, nn: true },
      { id: 'a-nm', name: '고객명', phys: 'CUST_NAME', type: 'V', len: 50, cand: true },
      { id: 'a-tel', name: '전화', phys: 'TEL', type: 'V', len: 20, desc: '연락처' },
      { id: 'a-rq', name: '가입일자', phys: 'JOIN_DT', type: 'V', len: 8, s: 'req', reqDoc: 'D-OLD' },
    ],
  });
  addEntity(d, { id: 'e-ord', name: '주문', phys: 'TB_ORD', attrs: [{ id: 'o-no', name: '주문번호', phys: 'ORD_NO', type: 'V', len: 10, pk: true }] });
  addEntity(d, { id: 'e-ref', name: '참조', phys: 'TB_REF', ref: { area: 'a-x', id: 'e-x' }, attrs: [{ id: 'r-a', name: '참조열', phys: 'R_A' }] });
  return d;
}

const nowOf = (d: Y.Doc, kind: StdAlignItemKind, id: string) => alignItemNow(modelOfSnapshot(toSnapshot(d)), kind, id);
/** 미리보기 당시 값 — 비교 필드(alignWatch) 전부 */
function wasOf(d: Y.Doc, kind: StdAlignItemKind, id: string, action: StdAlignAction): StdAlignValues {
  const now = nowOf(d, kind, id) ?? {};
  return Object.fromEntries(alignWatch(kind, action).map((k) => [k, now[k] ?? null]));
}
const it0 = (d: Y.Doc, kind: StdAlignItemKind, itemId: string, entityId: string, action: BulkAlignAction, set: BulkAlignItem['set']): BulkAlignItem =>
  ({ itemId, kind, entityId, action, was: wasOf(d, kind, itemId, action), set });
const req = (items: BulkAlignItem[], basis = BASIS): BatchRequest<BulkAlignPayload> => ({
  kind: 'bulk', requestKey: `bulk:${META.area}:1:abc`, baseSeq: 3,
  expect: { importBatchId: null, importBatchRev: null }, actor: { id: 'u-me', name: '나', sessRev: 1 }, origin: { ip: null, ua: null, requestId: null },
  audit: { act: '표준 맞추기 적용', kind: 'work', target: 't', why: '', sysCode: 'HR' },
  payload: { label: `표준 맞추기 적용 직전 · ${items.length}건`, basis, items },
});
const attrOf = (d: Y.Doc, e: string, a: string) => toSnapshot(d).entities.find((x) => x.id === e)!.attrs.find((x) => x.id === a)!;
const entOf = (d: Y.Doc, e: string) => toSnapshot(d).entities.find((x) => x.id === e)!;

describe('[MD-52] 등록표 · model-doc 형 ↔ domain 형', () => {
  it('[MD-52] 기본 등록표에 bulk가 더해진다 — before_bulk · bulk · request_key 기록', () => {
    const k = defaultBatchKinds();
    // T-P5-103(D-161): import_ddl · move_* 가 뒤에 더해짐 · T-P5-403: lib_flag
    // T-P6-303: area_retype · area_clone · area_revert
    expect([...k.keys()]).toEqual(['import_excel', 'restore', 'checkpoint_restore', 'bulk', 'import_ddl', 'import_dbcat', 'move_out', 'move_in', 'move_revert', 'move_follow', 'lib_flag', 'area_retype', 'area_clone', 'area_revert']);
    expect(k.get('bulk')).toBe(bulkKind);
    expect(bulkKind).toMatchObject({ kind: 'bulk', checkpointKind: 'before_bulk', batchKind: 'bulk', recordRequestKey: true });
  });

  it('[MD-52] 복제 상수 = domain 값 · payload 형이 양방향으로 맞는다', () => {
    expect([...BULK_ALIGN_ACTIONS]).toEqual([...STD_ALIGN_MODEL_ACTIONS, 'name_only']); // name_only = 용어 자동분석(T-P3-602b)
    expect([...BULK_ALIGN_FIELDS]).toEqual([...STD_ALIGN_FIELDS]);
    // 컴파일 때 양방향 대입 — 모양이 달라지면 typecheck가 깨진다
    const f1: StdAlignField = 'why' satisfies BulkAlignField;
    const f2: BulkAlignField = f1;
    const v1: StdAlignValue = null satisfies BulkAlignValue;
    const v2: BulkAlignValue = v1;
    const b1: JudgeBasis = BASIS satisfies BulkAlignPayload['basis'];
    const b2: BulkAlignPayload['basis'] = b1;
    const a1: StdAlignAction = 'keep_ex' satisfies BulkAlignAction;
    const w1: StdAlignValues = {} satisfies BulkAlignItem['was'];
    const w2: BulkAlignItem['set'] = w1;
    expect([f2, v2, b2.rulesVer, a1, w2]).toEqual(['why', null, JUDGE_RULES_VER, 'keep_ex', {}]);
  });
});

describe('[MD-52] build — 처리별로 바뀌는 칸(목업 model.html 2766 ~ 2785줄)', () => {
  it('[MD-52] 속성 용어 적용 — 이름 · 물리명 · 타입 · 길이 · 도메인 · 용어 · s ok · 신청 문서 · 후보 지움', () => {
    const d = doc0();
    const r = bulkKind.build(d, req([it0(d, 'attr', 'a-nm', 'e-cust', 'apply_term', { name: '고객명', phys: 'CUST_NM', len: 100, domain: 'd-nm', term: 't-nm', s: 'ok', cand: null })]), CTX);
    expect(r).toMatchObject({ review: [], skipped: [], applied: 1, createdIds: [], linkedRelIds: [], fileHash: null, checkpointLabel: '표준 맞추기 적용 직전 · 1건' });
    expect(r.watch.size).toBe(0);
    expect(r.auditAfter).toEqual({ applied: 1, review: [] });
    const a = attrOf(d, 'e-cust', 'a-nm');
    expect(a).toMatchObject({ name: '고객명', phys: 'CUST_NM', type: 'V', len: 100, dom: 'd-nm', term: 't-nm', s: 'ok' });
    expect(a).not.toHaveProperty('cand');
  });

  it('[MD-52] 속성 신청 중 용어로 맞춤 — s req · 신청 문서 바꿈 · 타입(도메인)', () => {
    const d = doc0();
    bulkKind.build(d, req([it0(d, 'attr', 'a-rq', 'e-cust', 'wait_term', { t: 'D', len: null, domain: 'd-dt', doc: 'D-NEW' })]), CTX);
    expect(attrOf(d, 'e-cust', 'a-rq')).toMatchObject({ type: 'D', len: null, dom: 'd-dt', s: 'req', reqDoc: 'D-NEW' });
  });

  it('[MD-52] 속성 다른 용어로 연결 — 용어 · 도메인 · 이름 · 물리명(표준 상태는 그대로)', () => {
    const d = doc0();
    setTerm(d);
    bulkKind.build(d, req([it0(d, 'attr', 'a-tel', 'e-cust', 'relink', { name: '전화번호', phys: 'TEL_NO', term: 't-tel', domain: 'd-tel' })]), CTX);
    const a = attrOf(d, 'e-cust', 'a-tel');
    expect(a).toMatchObject({ name: '전화번호', phys: 'TEL_NO', term: 't-tel', dom: 'd-tel', s: 'ok' });
  });

  it('[MD-56] 이름만 맞춤 — 요청을 받아 이름 · 물리명만 바꾸고, 동료가 먼저 고친 항목은 남긴다', () => {
    const d = doc0();
    // a-no는 표준(도메인 연결)으로 만들어 그대로 남는지 본다
    for (const [k, v] of [['dom', 'd-no'], ['s', 'ok']] as const) attrsOf(d, 'e-cust')!.get('a-no')!.set(k, v);
    const r = req([
      it0(d, 'attr', 'a-no', 'e-cust', 'name_only', { name: '손님번호', phys: 'GST_NO' }), it0(d, 'entity', 'e-ord', 'e-ord', 'name_only', { phys: 'TB_ORDER' }), it0(d, 'attr', 'a-tel', 'e-cust', 'name_only', { name: '전화번호' }),
    ]);
    expect(parseBatchRequest(r)).not.toBeNull();
    const before = attrOf(d, 'e-cust', 'a-no');
    attrsOf(d, 'e-cust')!.get('a-tel')!.set('name', '휴대전화');
    expect(bulkKind.build(d, r, CTX)).toMatchObject({ applied: 2, skipped: [{ id: 'a-tel', kind: 'attr', why: 'changed' }] });
    expect(attrOf(d, 'e-cust', 'a-no')).toEqual({ ...before, name: '손님번호', phys: 'GST_NO' });
    expect(entOf(d, 'e-ord')).toMatchObject({ name: '주문', phys: 'TB_ORDER' });
    expect(attrOf(d, 'e-cust', 'a-tel').name).toBe('휴대전화');
  });

  it('[MD-52] 속성 예외로 유지 — s ex · 예외 사유 · 후보 지움', () => {
    const d = doc0();
    bulkKind.build(d, req([it0(d, 'attr', 'a-nm', 'e-cust', 'keep_ex', { s: 'ex', cand: null, why: '레거시' })]), CTX);
    const a = attrOf(d, 'e-cust', 'a-nm');
    expect(a).toMatchObject({ s: 'ex', exReason: '레거시' });
    expect(a).not.toHaveProperty('cand');
    expect(a).not.toHaveProperty('naReason');
  });

  it('[MD-52] 속성 비대상 지정 — s na · 비대상 사유(예외 사유 칸은 건드리지 않음)', () => {
    const d = doc0();
    bulkKind.build(d, req([it0(d, 'attr', 'a-tel', 'e-cust', 'mark_na', { s: 'na', why: '감사 열' })]), CTX);
    const a = attrOf(d, 'e-cust', 'a-tel');
    expect(a).toMatchObject({ s: 'na', naReason: '감사 열' });
    expect(a).not.toHaveProperty('exReason');
    expect(nowOf(d, 'attr', 'a-tel')).toMatchObject({ s: 'na', why: '감사 열' });
  });

  it('[MD-52] 엔터티 용어 적용 · 신청 중 맞춤 · 예외 — 물리명 · 용어 / 물리명 · 신청 문서 / ex · 사유', () => {
    const d = doc0();
    const r = bulkKind.build(d, req([
      it0(d, 'entity', 'e-cust', 'e-cust', 'apply_term', { phys: 'TB_CUSTOMER', term: 'et-cust' }),
      it0(d, 'entity', 'e-ord', 'e-ord', 'wait_term', { phys: 'TB_ORDER', doc: 'D-E' }),
    ]), CTX);
    expect(r.applied).toBe(2);
    expect(entOf(d, 'e-cust')).toMatchObject({ phys: 'TB_CUSTOMER', term: 'et-cust' });
    expect(entOf(d, 'e-ord')).toMatchObject({ phys: 'TB_ORDER', reqDoc: 'D-E' });
    bulkKind.build(d, req([it0(d, 'entity', 'e-ord', 'e-ord', 'keep_ex', { s: 'ex', why: '레거시 테이블' })]), CTX);
    expect(entOf(d, 'e-ord')).toMatchObject({ ex: true, exReason: '레거시 테이블' });
    expect(nowOf(d, 'entity', 'e-ord')).toMatchObject({ s: 'ex', why: '레거시 테이블' });
  });

  it('[MD-52] 여러 항목을 한 Y 트랜잭션에 쓴다', () => {
    const d = doc0();
    let n = 0;
    d.on('afterTransaction', () => { n++; });
    bulkKind.build(d, req([
      it0(d, 'attr', 'a-nm', 'e-cust', 'keep_ex', { s: 'ex', cand: null, why: 'x' }),
      it0(d, 'attr', 'a-tel', 'e-cust', 'mark_na', { s: 'na', why: 'y' }),
      it0(d, 'entity', 'e-ord', 'e-ord', 'keep_ex', { s: 'ex', why: 'z' }),
    ]), CTX);
    expect(n).toBe(1);
  });

  it('적용 0건 — 문서를 바꾸지 않고 applied 0', () => {
    const d = doc0();
    const sv = Y.encodeStateVector(d);
    const r = bulkKind.build(d, req([]), CTX);
    expect(r).toMatchObject({ applied: 0, skipped: [], review: [] });
    expect(Y.encodeStateVector(d)).toEqual(sv);
  });

  it('쓸 수 없는 값 · 그 처리가 쓰지 않는 필드는 던진다(공통 흐름이 422 rejected) — 문서는 사본이라 버려진다', () => {
    const d = doc0();
    expect(() => bulkKind.build(d, req([it0(d, 'attr', 'a-nm', 'e-cust', 'keep_ex', { s: 'ex', why: 'x', name: '딴이름' })]), CTX)).toThrow(/쓰지 않는 필드/);
    expect(() => bulkKind.build(d, req([it0(d, 'attr', 'a-nm', 'e-cust', 'apply_term', { len: 'x' })]), CTX)).toThrow();
    expect(() => bulkKind.build(d, req([it0(d, 'attr', 'a-nm', 'e-cust', 'mark_na', { s: 'odd', why: 'x' })]), CTX)).toThrow();
    expect(() => bulkKind.build(d, req([it0(d, 'entity', 'e-ord', 'e-ord', 'keep_ex', { s: 'na', why: 'x' })]), CTX)).toThrow();
    expect(() => bulkKind.build(d, req([it0(d, 'attr', 'a-nm', 'e-cust', 'apply_term', { name: null })]), CTX)).toThrow();
  });
});

function setTerm(d: Y.Doc): void {
  const a = attrsOf(d, 'e-cust')!.get('a-tel')!;
  d.transact(() => { a.set('s', 'ok'); a.set('term', 't-old'); });
}
function editAttr(d: Y.Doc, e: string, id: string, k: string, v: unknown): void {
  attrsOf(d, e)!.get(id)!.set(k, v);
}
const delAttr = (d: Y.Doc, e: string, id: string) => editAttr(d, e, id, 'del', { at: CTX.at, by: 'u-peer', grp: 'g-peer' });

describe('[ARCH-13.1] 동료 편집 보호 — 필드 단위 · 안정 id로만', () => {
  it('[ARCH-13.1] 다른 필드(설명)만 바뀐 항목은 적용한다(WR-16)', () => {
    const d = doc0();
    const item = it0(d, 'attr', 'a-tel', 'e-cust', 'mark_na', { s: 'na', why: '감사 열' });
    editAttr(d, 'e-cust', 'a-tel', 'desc', '동료가 바꾼 설명');
    const r = bulkKind.build(d, req([item]), CTX);
    expect(r).toMatchObject({ applied: 1, skipped: [] });
    expect(attrOf(d, 'e-cust', 'a-tel')).toMatchObject({ s: 'na', desc: '동료가 바꾼 설명' });
  });

  it('[ARCH-13.1] 비교 필드(이름)가 바뀐 항목만 review changed — 나머지는 적용', () => {
    const d = doc0();
    const a = it0(d, 'attr', 'a-tel', 'e-cust', 'mark_na', { s: 'na', why: '감사 열' });
    const b = it0(d, 'attr', 'a-nm', 'e-cust', 'keep_ex', { s: 'ex', cand: null, why: '레거시' });
    editAttr(d, 'e-cust', 'a-tel', 'name', '휴대전화');
    const r = bulkKind.build(d, req([a, b]), CTX);
    expect(r.skipped).toEqual([{ id: 'a-tel', kind: 'attr', why: 'changed' }]);
    expect(r.review).toEqual([]);
    expect(r.applied).toBe(1);
    expect(r.auditAfter).toEqual({ applied: 1, review: [{ id: 'a-tel', kind: 'attr', why: 'changed' }] });
    expect(attrOf(d, 'e-cust', 'a-tel')).not.toHaveProperty('s');
    expect(attrOf(d, 'e-cust', 'a-nm')).toMatchObject({ s: 'ex' });
  });

  it('[ARCH-13.1] 지운 속성 · 지운 엔터티 아래 속성 · 참조 엔터티 · 지운 엔터티 = gone', () => {
    const d = doc0();
    const items = [
      it0(d, 'attr', 'a-tel', 'e-cust', 'mark_na', { s: 'na', why: 'x' }),
      it0(d, 'attr', 'o-no', 'e-ord', 'keep_ex', { s: 'ex', cand: null, why: 'x' }),
      it0(d, 'entity', 'e-ord', 'e-ord', 'keep_ex', { s: 'ex', why: 'x' }),
      { itemId: 'r-a', kind: 'attr' as const, entityId: 'e-ref', action: 'mark_na' as const, was: { name: '참조열', s: null, why: null }, set: { s: 'na', why: 'x' } },
      { itemId: 'e-ref', kind: 'entity' as const, entityId: 'e-ref', action: 'keep_ex' as const, was: { name: '참조', s: null, why: null }, set: { s: 'ex', why: 'x' } },
      it0(d, 'attr', 'a-nm', 'e-cust', 'keep_ex', { s: 'ex', cand: null, why: '레거시' }),
    ];
    delAttr(d, 'e-cust', 'a-tel');
    deleteEntity(d, 'e-ord', { by: 'u-peer' });
    const r = bulkKind.build(d, req(items), CTX);
    expect(r.skipped).toEqual([
      { id: 'a-tel', kind: 'attr', why: 'gone' }, { id: 'e-ord', kind: 'entity', why: 'gone' }, { id: 'e-ref', kind: 'entity', why: 'gone' },
      { id: 'o-no', kind: 'attr', why: 'gone' }, { id: 'r-a', kind: 'attr', why: 'gone' },
    ]);
    expect(r.applied).toBe(1);
  });

  it('[ARCH-13.1] 같은 이름으로 다시 만든 속성 = gone(이름으로 찾지 않음 — 새 속성은 그대로)', () => {
    const d = doc0();
    const item = it0(d, 'attr', 'a-tel', 'e-cust', 'mark_na', { s: 'na', why: 'x' });
    delAttr(d, 'e-cust', 'a-tel');
    addAttr(d, 'e-cust', { id: 'a-tel2', name: '전화', phys: 'TEL', type: 'V', len: 20 });
    const r = bulkKind.build(d, req([item]), CTX);
    expect(r.skipped).toEqual([{ id: 'a-tel', kind: 'attr', why: 'gone' }]);
    expect(attrOf(d, 'e-cust', 'a-tel2')).not.toHaveProperty('s');
  });

  it('[ARCH-13.1] 다른 엔터티 id로 보낸 속성 = gone(엔터티 · 속성 안정 id 둘 다 맞아야)', () => {
    const d = doc0();
    const item = { ...it0(d, 'attr', 'a-tel', 'e-cust', 'mark_na', { s: 'na', why: 'x' }), entityId: 'e-ord' };
    expect(bulkKind.build(d, req([item]), CTX).skipped).toEqual([{ id: 'a-tel', kind: 'attr', why: 'gone' }]);
  });

  it('[ARCH-13.1] was에 비교 필드가 빠졌으면 changed(견줄 수 없음)', () => {
    const d = doc0();
    const item = it0(d, 'attr', 'a-tel', 'e-cust', 'mark_na', { s: 'na', why: 'x' });
    delete (item.was as Record<string, unknown>).why;
    expect(bulkKind.build(d, req([item]), CTX).skipped).toEqual([{ id: 'a-tel', kind: 'attr', why: 'changed' }]);
  });

  // 같은 사례 표 — build의 판정 = rules alignStale(최신 문서 · 같은 was)
  const cases: Array<[string, (d: Y.Doc) => void, StdAlignItemKind, string, string, StdAlignAction, BulkAlignItem['set']]> = [
    ['그대로', () => undefined, 'attr', 'a-tel', 'e-cust', 'mark_na', { s: 'na', why: 'x' }],
    ['설명만', (d) => editAttr(d, 'e-cust', 'a-tel', 'desc', 'z'), 'attr', 'a-tel', 'e-cust', 'mark_na', { s: 'na', why: 'x' }],
    ['길이(비교 아님 — mark_na)', (d) => editAttr(d, 'e-cust', 'a-tel', 'len', 99), 'attr', 'a-tel', 'e-cust', 'mark_na', { s: 'na', why: 'x' }],
    ['길이(비교 — apply_term)', (d) => editAttr(d, 'e-cust', 'a-tel', 'len', 99), 'attr', 'a-tel', 'e-cust', 'apply_term', { s: 'ok' }],
    ['이름', (d) => editAttr(d, 'e-cust', 'a-tel', 'name', '휴대'), 'attr', 'a-tel', 'e-cust', 'mark_na', { s: 'na', why: 'x' }],
    ['표준 상태', (d) => editAttr(d, 'e-cust', 'a-tel', 's', 'ex'), 'attr', 'a-tel', 'e-cust', 'mark_na', { s: 'na', why: 'x' }],
    ['후보(빈 값 ↔ false 같음)', (d) => editAttr(d, 'e-cust', 'a-tel', 'cand', false), 'attr', 'a-tel', 'e-cust', 'keep_ex', { s: 'ex', why: 'x' }],
    ['도메인', (d) => editAttr(d, 'e-cust', 'a-tel', 'dom', 'd-x'), 'attr', 'a-tel', 'e-cust', 'relink', { term: 't' }],
    ['지움', (d) => delAttr(d, 'e-cust', 'a-tel'), 'attr', 'a-tel', 'e-cust', 'mark_na', { s: 'na', why: 'x' }],
    ['엔터티 이름', (d) => entitiesMap(d).get('e-ord')!.set('name', '주문서'), 'entity', 'e-ord', 'e-ord', 'keep_ex', { s: 'ex', why: 'x' }],
    ['엔터티 설명', (d) => entitiesMap(d).get('e-ord')!.set('desc', 'z'), 'entity', 'e-ord', 'e-ord', 'keep_ex', { s: 'ex', why: 'x' }],
    ['엔터티 물리명(비교 — apply_term)', (d) => entitiesMap(d).get('e-ord')!.set('phys', 'TB_O'), 'entity', 'e-ord', 'e-ord', 'apply_term', { term: 'et' }],
    ['엔터티 지움', (d) => deleteEntity(d, 'e-ord', { by: 'u-peer' }), 'entity', 'e-ord', 'e-ord', 'keep_ex', { s: 'ex', why: 'x' }],
  ];
  it.each(cases)('[ARCH-13.1] 판정 = rules alignStale — %s', (_n, edit, kind, id, ent, action, set) => {
    const d = doc0();
    const item = it0(d, kind, id, ent, action, set);
    edit(d);
    const expected = alignStale({ kind, action, was: item.was }, nowOf(d, kind, id));
    const r = bulkKind.build(d, req([item]), CTX);
    const got = r.skipped!.length ? r.skipped![0]!.why : 'ok';
    expect(got).toBe(expected);
    expect(r.applied).toBe(expected === 'ok' ? 1 : 0);
  });
});
