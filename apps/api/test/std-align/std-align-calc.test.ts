import { describe, expect, it } from 'vitest';
import { ERRORS, alignWatch, defaultCheckPolicy, type CheckDictEntry, type JudgeBasis, type StdAlignApplyPick, type StdAlignPick } from '@neodb/domain';
import type { BatchFailure, BatchReviewItem, EntitySnap } from '@neodb/model-doc';
import { alignAttrNow, alignChanges, alignActions, judgeCounts, lookupDenyCode, stdJudge, type ModelCheckModel, type StdAlignDict } from '@neodb/rules';
import { AppError } from '../../src/common/errors.js';
import { rulesCtx } from '../../src/model-imports/plan-context.js';
import {
  ALIGN_AUDIT_ACT, JUDGE_WAKE_CHANNEL, alignFailureError, alignFingerprint, estimateDomain, alignRequestKey, applyChanges, basisChangedError, bulkRequest, countsOf, domainModelType, headOf, heldEntities,
  judgeRowOf, listRowOf, mergeReview, modelChangesOf, modelOfSnapshot, proposalOf, resolvePicks, summaryOf, wakePayload, zeroCounts, type ProjRow,
} from '../../src/std-align/std-align-calc.js';
import { encodeCursor, parseApply, parseBasis, parseJudgeNames, parseListQuery, parsePreview, parseRebuild, parseVer, PICKS_MAX } from '../../src/std-align/std-align-input.js';
import { reviewPicks } from '../../src/std-align/std-align.service.js';

/*
 * T-P2-503b 단위 — 요약 계산(목업 standardize.html 352 · 417 ~ 431줄) · 본문 검사 · 기준 비교 · 재검토(§13.1 316줄 — 필드 단위) · 재검토 합치기 ·
 * bulk 요청 만들기 · collab 실패 대응 · 권한 판정표(9계정 × 다섯 operation) · 투영 행 → 응답 행 · 도메인 → 모델 타입.
 */
const err = (fn: () => unknown) => {
  try { fn(); } catch (e) { if (e instanceof AppError) return { status: e.getStatus(), ...(e.getResponse() as Record<string, unknown>) }; throw e; }
  throw new Error('오류가 나지 않았습니다');
};
const W = (id: string, name: string, abbr: string): CheckDictEntry => ({ id, kind: 'word', name, abbr, ver: 1, status: 'active' } as CheckDictEntry);
const ENTRIES: CheckDictEntry[] = [W('w1', '고객', 'CUST'), W('w2', '번호', 'NO'), { id: 'T1', kind: 'term', name: '고객번호', abbr: 'CUST_NO', ver: 1, status: 'active' } as CheckDictEntry];
const ALIGN: StdAlignDict = {
  terms: [{ id: 'T1', kind: 'term', name: '고객번호', abbr: 'CUST_NO', domainId: 'D1', ver: 1, status: 'active' }],
  domainTypes: { D1: { t: 'V', len: 20, scale: null } },
};
const at = (id: string, name: string, phys: string) => ({ id, name, phys, type: 'V', len: 10, scale: null, pk: false, nn: false, desc: '' });
const MODEL = (): ModelCheckModel => ({
  entities: [
    { id: 'e1', name: '고객', phys: 'TB_CUST', desc: '', attrs: [at('a1', '고객번호', 'X1'), at('a2', '번호고객', 'X2'), at('a3', '회원번호', 'X3')] },
    { id: 'e2', name: '주문', phys: 'TB_ORD', desc: '', attrs: [at('b1', '번호고객', 'Y1')] },
  ],
  relations: [],
}) as unknown as ModelCheckModel;
const judge = (m: ModelCheckModel) => stdJudge(m, { entries: ENTRIES }, { policy: defaultCheckPolicy() });
const BASIS: JudgeBasis = { srcSeq: 7, dictGen: 3, typeGen: 2, policyGen: 1, rulesVer: 1 };

describe('[MD-52] 미리보기 계산 — alignChanges 결과 → 요약 · 고친 모델', () => {
  const picks: StdAlignPick[] = [
    { itemId: 'a1', kind: 'attr', action: 'apply_term', termId: 'T1' },
    { itemId: 'a2', kind: 'attr', action: 'request_term', proposal: { name: '번호고객', phys: 'NO_CUST' } },
    { itemId: 'b1', kind: 'attr', action: 'request_term', proposal: { name: '번호고객', phys: 'NO_CUST' } },
    { itemId: 'a3', kind: 'attr', action: 'keep_ex', why: '외부 연계 컬럼' },
    { itemId: 'zz', kind: 'attr', action: 'keep_ex', why: '없는 항목' },
  ];
  const m = MODEL();
  const rows = judge(m);
  const changes = alignChanges(rows, m, ALIGN, picks);

  it('[MD-52][ST-R07] 요약 — 모델 변경 2 · 같은 용어 두 곳 신청 = 1(U-13) · 물리명 변경 1 · 적용 뒤 남는 미준수 2(목업 417 ~ 431줄)', () => {
    const after = applyChanges(m, changes);
    const left = judgeCounts(judge(after)).left;
    expect(summaryOf(changes, picks, left)).toEqual({ modelChanges: 2, dictRequests: 1, candidates: 0, left: 2, physChanges: 1 });
    // 원본 모델은 그대로(메모리 사본에만 반영)
    expect(m.entities[0]!.attrs[0]!.phys).toBe('X1');
    expect(after.entities[0]!.attrs[0]).toMatchObject({ name: '고객번호', phys: 'CUST_NO', type: 'V', len: 20 });
    expect(after.extra?.attrs?.a1).toMatchObject({ s: 'ok', term: 'T1', domain: 'D1' });
    expect(after.extra?.attrs?.a3).toMatchObject({ s: 'ex', exReason: '외부 연계 컬럼' });
  });

  it('[MD-52] 같은 이름이라도 물리명이 다르면 신청은 따로 센다 · 후보 등록은 candidates', () => {
    const p2: StdAlignPick[] = [
      { itemId: 'a2', kind: 'attr', action: 'request_term', proposal: { name: '번호고객', phys: 'NO_CUST' } },
      { itemId: 'b1', kind: 'attr', action: 'request_term', proposal: { name: '번호고객', phys: 'NO_CUST2' } },
      { itemId: 'a3', kind: 'attr', action: 'cand_register' },
    ];
    const c2 = alignChanges(rows, m, ALIGN, p2);
    expect(summaryOf(c2, p2, 0)).toMatchObject({ modelChanges: 0, dictRequests: 2, candidates: 1 });
  });

  it('[MD-52] 지운 대상은 skip gone · 모델 변경에서 빠진다(modelChangesOf)', () => {
    expect(changes.find((c) => c.itemId === 'zz')).toMatchObject({ skip: 'gone', fields: {} });
    expect(modelChangesOf(changes).map((c) => c.itemId)).toEqual(['a1', 'a3']);
  });

  it('[MD-52] 엔터티 예외 · 속성 비대상은 model-doc 칸 이름(ex · exReason · naReason)으로 고친 모델에 들어간다', () => {
    const fake = [
      { itemId: 'e1', kind: 'entity' as const, entityId: 'e1', action: 'keep_ex' as const, fields: { s: { before: null, after: 'ex' }, why: { before: null, after: '코드성' } }, was: {} },
      { itemId: 'a2', kind: 'attr' as const, entityId: 'e1', action: 'mark_na' as const, fields: { s: { before: null, after: 'na' }, why: { before: null, after: '임시 칼럼' } }, was: {} },
    ];
    const after = applyChanges(m, fake);
    expect(after.extra?.entities?.e1).toEqual({ ex: true, exReason: '코드성' });
    expect(after.extra?.attrs?.a2).toEqual({ s: 'na', naReason: '임시 칼럼' });
  });
});

describe('[MD-52] 본문 검사표', () => {
  const was = { name: '고객번호', phys: 'X1', t: 'V', len: 10, scale: null, domain: null, term: null, s: null, doc: null, cand: null };
  const ok = { basis: BASIS, picks: [{ itemId: 'a1', kind: 'attr', action: 'apply_term', was }] };
  const cases: Array<[string, unknown, number, string, string]> = [
    ['was 빠짐', { basis: BASIS, picks: [{ itemId: 'a1', kind: 'attr', action: 'apply_term' }] }, 400, 'VALIDATION_REQUIRED_INPUT', 'picks[0].was'],
    ['was 일부만(TP2501-07)', { basis: BASIS, picks: [{ itemId: 'a1', kind: 'attr', action: 'apply_term', was: { name: 'x' } }] }, 400, 'VALIDATION_REQUIRED_INPUT', 'picks[0].was'],
    ['picks 0개', { basis: BASIS, picks: [] }, 400, 'VALIDATION_REQUIRED_INPUT', 'picks'],
    ['모르는 action', { basis: BASIS, picks: [{ itemId: 'a1', kind: 'attr', action: 'rename', was }] }, 400, 'VALIDATION_FORMAT', 'picks[0].action'],
    ['모르는 kind', { basis: BASIS, picks: [{ itemId: 'a1', kind: 'rel', action: 'keep_ex', was }] }, 400, 'VALIDATION_FORMAT', 'picks[0].kind'],
    ['was에 모르는 필드', { basis: BASIS, picks: [{ itemId: 'a1', kind: 'attr', action: 'apply_term', was: { ...was, desc: 'x' } }] }, 400, 'VALIDATION_FORMAT', 'picks[0].was.desc'],
    ['basis 빠짐', { picks: ok.picks }, 400, 'VALIDATION_REQUIRED_INPUT', 'basis'],
    ['basis rulesVer 0', { basis: { ...BASIS, rulesVer: 0 }, picks: ok.picks }, 400, 'VALIDATION_FORMAT', 'basis.rulesVer'],
    ['basis 세대 빠짐', { basis: { srcSeq: 1, typeGen: 1, policyGen: 1, rulesVer: 1 }, picks: ok.picks }, 400, 'VALIDATION_REQUIRED_INPUT', 'basis.dictGen'],
    ['picks 상한 초과', { basis: BASIS, picks: Array.from({ length: PICKS_MAX + 1 }, () => ok.picks[0]) }, 400, 'VALIDATION_FORMAT', 'picks'],
  ];
  it.each(cases)('[MD-52] 적용 — %s → %i %s(field %s)', (_n, body, status, code, field) => {
    // F-750 — 빠진 비교 칸은 서비스가 기존 결과를 찾은 뒤 던진다(wasGap) — 던지는 오류는 같다
    expect(err(() => { const r = parseApply(body); if (r.wasGap) throw r.wasGap; })).toMatchObject({ status, code, field });
  });
  it('[MD-52] 적용 — 비교 필드 전체가 있으면 통과(값 null 허용)', () => {
    expect(parseApply(ok).picks[0]).toMatchObject({ itemId: 'a1', was });
  });
  it('[MD-52] 미리보기 — was 없이 통과 · 제안 이름 빠지면 400 · 사유 1000자 초과 400', () => {
    expect(parsePreview({ picks: [{ itemId: 'a1', kind: 'attr', action: 'keep_ex', why: '사유' }] }).picks).toHaveLength(1);
    // [F-1212] entityId — 받으면 그대로(없으면 칸도 없음 · 옛 요청 지문 그대로), 빈 값 · 64자 넘음 · 엔터티 행의 다른 id는 400
    expect(parsePreview({ picks: [{ itemId: 'a1', kind: 'attr', entityId: 'e2', action: 'keep_ex', why: '사유' }] }).picks[0]).toEqual({ itemId: 'a1', kind: 'attr', entityId: 'e2', action: 'keep_ex', why: '사유' });
    expect(Object.keys(parsePreview({ picks: [{ itemId: 'a1', kind: 'attr', action: 'keep_ex', why: '사유' }] }).picks[0]!)).not.toContain('entityId');
    expect(err(() => parsePreview({ picks: [{ itemId: 'a1', kind: 'attr', entityId: '', action: 'keep_ex', why: 'x' }] }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'picks[0].entityId' });
    expect(err(() => parsePreview({ picks: [{ itemId: 'a1', kind: 'attr', entityId: 'e'.repeat(65), action: 'keep_ex', why: 'x' }] }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'picks[0].entityId' });
    expect(err(() => parsePreview({ picks: [{ itemId: 'e1', kind: 'entity', entityId: 'e2', action: 'keep_ex', why: 'x' }] }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'picks[0].entityId' });
    expect(parsePreview({ picks: [{ itemId: 'e1', kind: 'entity', entityId: 'e1', action: 'keep_ex', why: 'x' }] }).picks[0]!.entityId).toBe('e1');
    expect(err(() => parsePreview({ picks: [{ itemId: 'a1', kind: 'attr', action: 'wait_term', proposal: { phys: 'X' } }] }))).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'picks[0].proposal.name' });
    expect(err(() => parsePreview({ picks: [{ itemId: 'a1', kind: 'attr', action: 'keep_ex', why: 'x'.repeat(1001) }] }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'picks[0].why' });
    expect(err(() => parsePreview(null))).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'picks' });
  });
  it('[MD-52] 목록 쿼리 · 버전 · 이름 판정 · 재구축 본문', () => {
    expect(parseListQuery({ st: 'todo', limit: '50', cursor: encodeCursor(100), q: ' 고객 ' })).toMatchObject({ st: 'todo', limit: 50, offset: 100, q: '고객' });
    expect(err(() => parseListQuery({ st: 'bad' }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'st' });
    expect(err(() => parseListQuery({ cursor: '###' }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'cursor' });
    expect(err(() => parseListQuery({ limit: '501' }))).toMatchObject({ field: 'limit' });
    expect(err(() => parseListQuery({ importId: 'x' }))).toMatchObject({ field: 'importId' });
    expect(err(() => parseVer('0'))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'ver' });
    expect(err(() => parseJudgeNames({ items: Array.from({ length: 51 }, () => ({ name: 'a' })) }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'items' });
    expect(err(() => parseJudgeNames({ items: [{ phys: 'A' }] }))).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'items[0].name' });
    expect(parseRebuild(undefined)).toEqual({ areaId: null, ver: null });
    expect(err(() => parseRebuild({ ver: 1 }))).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'areaId' });
    expect(err(() => parseRebuild({ areaId: 'nope' }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'areaId' });
    expect(err(() => parseBasis({ ...BASIS, extra: 1 }))).toMatchObject({ field: 'basis.extra' });
  });
});

describe('[MD-52] 기준 비교 · 재검토(§13.1 316줄 — 필드 단위)', () => {
  it('[MD-52] 기준이 바뀌면 409 ALIGN_BASIS_CHANGED — detail { changed, basis: 지금 기준 }', () => {
    const now = { ...BASIS, dictGen: 4 };
    expect(err(() => { throw basisChangedError(['dict'], now); })).toMatchObject({ status: 409, code: 'ALIGN_BASIS_CHANGED', detail: { changed: ['dict'], basis: now } });
  });

  it('[ARCH-13.1][MD-52] 비교 필드가 그대로면 적용 · 바뀌면 changed(바뀐 필드 전후) · 지웠으면 gone · 비교 밖 필드(설명) 저장은 재검토로 보내지 않는다(WR-16)', () => {
    const m = MODEL();
    const wasOf = (id: string) => alignChanges(judge(m), m, ALIGN, [{ itemId: id, kind: 'attr', action: 'keep_ex', why: '사유' }])[0]!.was;
    const picks: StdAlignApplyPick[] = ['a1', 'a2', 'a3', 'b1'].map((id) => ({ itemId: id, kind: 'attr', action: 'keep_ex', why: '사유', was: wasOf(id) }));
    // 동료 편집: a1 이름 바꿈 · a2 설명만 바꿈 · b1 지움(엔터티째)
    const m2 = MODEL();
    (m2.entities[0]!.attrs[0] as { name: string }).name = '고객번호2';
    (m2.entities[0]!.attrs[1] as { desc: string }).desc = '동료가 쓴 설명';
    (m2.entities as unknown as unknown[]).splice(1, 1);
    const r = reviewPicks(m2, picks);
    expect(r.keep.map((p) => p.itemId)).toEqual(['a2', 'a3']);
    expect(r.review).toEqual([
      { itemId: 'a1', kind: 'attr', entityId: 'e1', why: 'changed', fields: { name: { before: '고객번호', after: '고객번호2' } } },
      // 옛 요청(entityId 없음)에서 엔터티째 사라진 속성 — 엔터티를 알 수 없어 빈 문자열
      { itemId: 'b1', kind: 'attr', entityId: '', why: 'gone' },
    ]);
  });

  it('[F-1212] 속성 id가 겹치면 (entityId, itemId)로 재검토 — 지정한 엔터티의 속성만 견주고 재검토 항목에 entityId', () => {
    const m = MODEL();
    (m.entities[1]!.attrs as unknown[]).push(at('a1', '주문고객번호', 'Y9'));
    const wasOf = (entityId: string) => ({ ...alignChanges(judge(m), m, ALIGN, [{ itemId: 'a1', kind: 'attr', entityId, action: 'keep_ex', why: '사유' }])[0]!.was });
    const p1: StdAlignApplyPick = { itemId: 'a1', kind: 'attr', entityId: 'e1', action: 'keep_ex', why: '사유', was: wasOf('e1') };
    const p2: StdAlignApplyPick = { itemId: 'a1', kind: 'attr', entityId: 'e2', action: 'keep_ex', why: '사유', was: wasOf('e2') };
    expect([p1.was.name, p2.was.name]).toEqual(['고객번호', '주문고객번호']);
    // 동료가 e2의 a1만 바꿈 — e1의 a1은 그대로 적용
    const m2 = MODEL();
    (m2.entities[1]!.attrs as unknown[]).push(at('a1', '주문고객번호2', 'Y9'));
    const r = reviewPicks(m2, [p1, p2]);
    expect(r.keep).toEqual([p1]);
    expect(r.review).toEqual([{ itemId: 'a1', kind: 'attr', entityId: 'e2', why: 'changed', fields: { name: { before: '주문고객번호', after: '주문고객번호2' } } }]);
  });

  it('[F-1212] resolvePicks — entityId 없는 옛 요청: 속성 id가 문서에 하나면 그 엔터티로 채움 · 둘 이상이면 409 CONFLICT_STATE(picks[i].entityId · ambiguousItem — 첫 번째를 고르지 않음)', () => {
    const m = MODEL();
    expect(resolvePicks(m, [{ itemId: 'a2', kind: 'attr', action: 'keep_ex', why: 'x' }, { itemId: 'e2', kind: 'entity', action: 'keep_ex', why: 'x' }]).map((p) => p.entityId)).toEqual(['e1', 'e2']);
    // 없는 속성은 빈 문자열(뒤에서 gone)
    expect(resolvePicks(m, [{ itemId: 'zz', kind: 'attr', action: 'keep_ex', why: 'x' }])[0]!.entityId).toBe('');
    (m.entities[1]!.attrs as unknown[]).push(at('a2', '주문번호고객', 'Y8'));
    expect(err(() => resolvePicks(m, [{ itemId: 'a1', kind: 'attr', action: 'keep_ex', why: 'x' }, { itemId: 'a2', kind: 'attr', action: 'keep_ex', why: 'x' }]))).toMatchObject({
      status: 409, code: 'CONFLICT_STATE', field: 'picks[1].entityId', detail: { reason: 'ambiguousItem', itemId: 'a2', entityIds: ['e1', 'e2'] },
    });
    // entityId가 있으면 겹쳐도 그대로(대상 그 엔터티)
    expect(resolvePicks(m, [{ itemId: 'a2', kind: 'attr', entityId: 'e2', action: 'keep_ex', why: 'x' }])[0]!.entityId).toBe('e2');
  });

  it('[F-051][D-005] 다시 연결(relink) 행 — 미리보기 뒤 동료가 도메인 · 타입 · 길이 · 소수만 바꿔도 서버 지금 값과 was 대조로 재검토(바뀐 필드 전후) · 그대로면 적용', () => {
    const m = MODEL();
    (m.entities[0]!.attrs[2] as { domain?: string | null }).domain = 'D1';
    const now = alignAttrNow(m, { entityId: 'e1', itemId: 'a3' })!;
    // was = 다시 연결이 견주는 필드 전부(도메인 · 타입 · 길이 · 소수 포함)
    expect(alignWatch('attr', 'relink')).toEqual(expect.arrayContaining(['t', 'len', 'scale', 'domain']));
    const was = Object.fromEntries(alignWatch('attr', 'relink').map((k) => [k, now[k] ?? null]));
    const pick: StdAlignApplyPick = { itemId: 'a3', kind: 'attr', action: 'relink', termId: 'T1', was } as StdAlignApplyPick;
    expect(reviewPicks(m, [pick])).toEqual({ review: [], keep: [pick] });
    // 동료: 도메인만 바꿈
    const m2 = MODEL();
    (m2.entities[0]!.attrs[2] as { domain?: string | null }).domain = 'D9';
    expect(reviewPicks(m2, [pick]).review).toEqual([{ itemId: 'a3', kind: 'attr', entityId: 'e1', why: 'changed', fields: { domain: { before: 'D1', after: 'D9' } } }]);
    // 동료: 타입 · 길이 · 소수만 바꿈(도메인은 그대로)
    const m3 = MODEL();
    Object.assign(m3.entities[0]!.attrs[2] as object, { domain: 'D1', type: 'N', len: 12, scale: 2 });
    const r3 = reviewPicks(m3, [pick]);
    expect(r3.keep).toEqual([]);
    expect(r3.review).toEqual([{ itemId: 'a3', kind: 'attr', entityId: 'e1', why: 'changed', fields: { t: { before: 'V', after: 'N' }, len: { before: 10, after: 12 }, scale: { before: null, after: 2 } } }]);
  });

  it('[F-1212] 재검토 합치기 — collab 항목(속성 id만)은 보낸 항목의 엔터티로 entityId를 채운다 · 같은 id를 두 엔터티에 보냈으면 둘 다 재검토', () => {
    const api = [{ itemId: 'a1', kind: 'attr' as const, entityId: 'e1', why: 'changed' as const }];
    const sent = new Map([['attr:a1', ['e1', 'e2']], ['attr:a2', ['e1']]]);
    const collab: BatchReviewItem[] = [{ id: 'a1', kind: 'attr', why: 'changed' }, { id: 'a2', kind: 'attr', why: 'gone' }, { id: 'e3', kind: 'entity', why: 'gone' }];
    expect(mergeReview(api, collab, (k, id) => sent.get(`${k}:${id}`) ?? [])).toEqual([
      api[0],
      { itemId: 'a1', kind: 'attr', entityId: 'e2', why: 'changed' },
      { itemId: 'a2', kind: 'attr', entityId: 'e1', why: 'gone' },
      { itemId: 'e3', kind: 'entity', entityId: 'e3', why: 'gone' },
    ]);
  });

  it('[F-1212] 보류한 엔터티 — 같은 id를 둘 이상에 보냈으면 묶음 직전 · 직후 작업본에서 바뀌지 않은(collab이 쓰지 않은) 엔터티만 · 가릴 수 없으면 보낸 엔터티 전부(TP6G7A2-04)', () => {
    const snap = (d1: string, d2: string | null) => modelOfSnapshot({ entities: [
      { id: 'd1', name: '고객', phys: 'TB_D1', desc: '', ord: 1, attrs: [{ ...at('dx', '고객번호', d1), ord: 1 }] },
      { id: 'd2', name: '주문', phys: 'TB_D2', desc: '', ord: 2, attrs: d2 === null ? [] : [{ ...at('dx', '고객번호', d2), ord: 1 }] },
    ] as unknown as EntitySnap[], relations: [] });
    const pre = snap('D1_X', 'D2_X');
    expect(heldEntities(['d1', 'd2'], 'dx', pre, snap('CUST_NO', 'D2_X'))).toEqual(['d2']);
    expect(heldEntities(['d1', 'd2'], 'dx', pre, snap('D1_X', 'D2_X'))).toEqual(['d1', 'd2']);
    // 직후에 사라진 속성(보류 gone)도 바뀌지 않은 쪽과 함께 보류
    expect(heldEntities(['d1', 'd2'], 'dx', pre, snap('CUST_NO', null))).toEqual(['d2']);
    // 모두 바뀌었거나 작업본이 없으면 가릴 수 없다 — 보낸 엔터티 전부(적용됐다고 하지 않는다)
    expect(heldEntities(['d1', 'd2'], 'dx', pre, snap('CUST_NO', 'CUST_NO'))).toEqual(['d1', 'd2']);
    expect(heldEntities(['d1', 'd2'], 'dx', null, null)).toEqual(['d1', 'd2']);
    // 하나만 보냈으면 그 엔터티
    expect(heldEntities(['d1'], 'dx', pre, snap('CUST_NO', 'D2_X'))).toEqual(['d1']);
  });

  it('[MD-52] 재검토 합치기 — API 것 먼저 · 같은 대상은 하나 · collab 관계 · 다른 까닭은 버림 · collab id → itemId', () => {
    const api = [{ itemId: 'a1', kind: 'attr' as const, entityId: 'e1', why: 'changed' as const, fields: { name: { before: 'x', after: 'y' } } }];
    const collab: BatchReviewItem[] = [{ id: 'a1', kind: 'attr', why: 'changed' }, { id: 'a2', kind: 'attr', why: 'gone' }, { id: 'r1', kind: 'relation', why: 'gone' }, { id: 'e1', kind: 'entity', why: 'same-name' }, { id: 'e2', kind: 'entity', why: 'changed' },
      // 406kc 메모 · 보기 항목 — 표준 맞추기(bulk) 대상이 아니라 버린다
      { id: 'm1', kind: 'memo', why: 'gone' }, { id: 'v1', kind: 'view', why: 'changed' }];
    expect(mergeReview(api, collab, (k, id) => (k === 'attr' ? ['e1'] : [id]))).toEqual([api[0], { itemId: 'a2', kind: 'attr', entityId: 'e1', why: 'gone' }, { itemId: 'e2', kind: 'entity', entityId: 'e2', why: 'changed' }]);
    expect(mergeReview(api)).toEqual(api);
  });
});

describe('[MD-52] bulk 요청 만들기', () => {
  const m = MODEL();
  const picks: StdAlignPick[] = [{ itemId: 'a1', kind: 'attr', action: 'apply_term', termId: 'T1' }, { itemId: 'a3', kind: 'attr', action: 'keep_ex', why: '외부 연계' }];
  const changes = modelChangesOf(alignChanges(judge(m), m, ALIGN, picks));
  const req = bulkRequest({
    areaId: 'aaaaaaaa-0000-4000-8000-000000000001', ver: 2, areaName: '인사관리', sysCode: 'ERP', idemKey: 'k-1', actor: { id: 'tmod', name: '시험 모델러' },
    origin: { ip: '10.0.0.1', rev: 3, ua: 'vitest', requestId: 'rq1' }, basis: BASIS, changes, wasOf: (c) => ({ ...c.was, marker: c.itemId } as never),
    fp: 'f'.repeat(64), review: [{ itemId: 'b1', kind: 'attr', why: 'gone' }],
  });

  it('[MD-52] 키 = bulk:<영역>:<버전>:<sha256(실행자:키) 앞 32자> · 같은 사람 같은 키면 같고 다른 사람이면 다르다 · 300자 이내', () => {
    expect(req.requestKey).toMatch(/^bulk:aaaaaaaa-0000-4000-8000-000000000001:2:[0-9a-f]{32}$/);
    expect(req.requestKey).toBe(alignRequestKey('aaaaaaaa-0000-4000-8000-000000000001', 2, 'tmod', 'k-1'));
    expect(alignRequestKey('aaaaaaaa-0000-4000-8000-000000000001', 2, 'tmod2', 'k-1')).not.toBe(req.requestKey);
    expect(req.requestKey.length).toBeLessThanOrEqual(300);
  });

  it('[MD-52][ST-R07] 종류 bulk · 기준 순번 = 미리보기 순번 · 업무 상태 기대값 없음 · 감사 문구 · 체크포인트 이름 · 실행자 세션 rev', () => {
    expect(req).toMatchObject({
      kind: 'bulk', baseSeq: 7, expect: { importBatchId: null, importBatchRev: null }, actor: { id: 'tmod', name: '시험 모델러', sessRev: 3 },
      origin: { ip: '10.0.0.1', ua: 'vitest', requestId: 'rq1' },
      audit: { act: ALIGN_AUDIT_ACT, kind: 'work', target: '인사관리 v2', why: '모델 변경 2건', sysCode: 'ERP',
        // TP2503b-02 — 지문 · 보낸 수 · API 재검토를 감사 after에(결과 불명 뒤 재응답 근거)
        after: { requestKey: req.requestKey, fp: 'f'.repeat(64), n: 2, apiReview: [{ itemId: 'b1', kind: 'attr', why: 'gone' }] } },
    });
    expect(req.payload.label).toBe('표준 맞추기 적용 직전 · 2건');
    expect(req.payload.basis).toEqual(BASIS);
  });

  it('[MD-52] payload 항목 = change마다 itemId · kind · entityId · action · was(pick 그대로) · set(바뀌는 필드의 after만)', () => {
    expect(req.payload.items).toEqual(changes.map((c) => ({
      itemId: c.itemId, kind: c.kind, entityId: c.entityId, action: c.action, was: { ...c.was, marker: c.itemId },
      set: Object.fromEntries(Object.entries(c.fields).map(([k, v]) => [k, v!.after])),
    })));
    expect(req.payload.items[0]!.set).toEqual({ phys: 'CUST_NO', len: 20, domain: 'D1', term: 'T1', s: 'ok' });
    expect(req.payload.items[1]!.set).toEqual({ s: 'ex', why: '외부 연계' });
  });

  it('[MD-52] 502 깨우기 채널 · 내용 문자열(502 JUDGE_WAKE_CHANNEL과 같게 고정)', () => {
    expect(JUDGE_WAKE_CHANNEL).toBe('neodb_judge_wake');
    expect(wakePayload('aaaaaaaa-0000-4000-8000-000000000001', 2)).toBe('aaaaaaaa-0000-4000-8000-000000000001:2');
  });
});

describe('[MD-52] collab 실패 대응표', () => {
  const f = (code: BatchFailure['code']): BatchFailure => ({ code });
  const cases: Array<[number, BatchFailure | null, string, unknown]> = [
    [403, f('revoked'), 'SESSION_REVOKED', { reason: 'stale' }],
    [403, f('forbidden'), 'FORBIDDEN_STALE_PERMISSION', undefined],
    [404, f('not_found'), 'NOT_FOUND', undefined],
    [409, f('stale'), 'CONFLICT_STATE', { reason: 'collab_stale' }],
    [409, f('confirmed'), 'CONFLICT_STATE', { reason: 'confirmed' }],
    [409, f('plan_changed'), 'CONFLICT_STATE', { reason: 'collab_plan_changed' }],
    [422, { code: 'rejected', issues: [{ code: 'X', path: 'a' }] }, 'CONFLICT_STATE', { reason: 'collab_rejected', issues: [{ code: 'X', path: 'a' }] }],
    [423, f('locked'), 'LOCK_HELD', { reason: 'review' }],
    [500, f('audit_failed'), 'SERVER_AUDIT_FAILED', undefined],
    [503, f('unavailable'), 'CONFLICT_STATE', { reason: 'collab_unavailable' }],
    [400, null, 'SERVER_INTERNAL', { collabStatus: 400 }],
  ];
  it.each(cases)('[MD-52] %i %j → %s', (status, failure, code, detail) => {
    const r = err(() => { throw alignFailureError(status, failure); });
    expect(r.code).toBe(code);
    expect(r.status).toBe(ERRORS[code as keyof typeof ERRORS].status);
    if (detail !== undefined) expect(r.detail).toEqual(detail);
  });
});

describe('[MD-52][ST-R07] 권한 판정표 — 9계정 × 다섯 operation(조각 x-perm · 열람 범위 §13.2)', () => {
  // ERP 영역 = 담당, RQMS 영역 = 비담당. tmod(외주 — 조회 범위 담당 시스템만) · tviewx(외주 조회만, RQMS)
  const A: Record<string, Parameters<typeof lookupDenyCode>[1]> = {
    tmod: { id: 'tmod', name: '', roles: ['modeler'], systems: ['ERP'], status: 'active', kind: 'out', until: '2099-12-31' },
    tbiz: { id: 'tbiz', name: '', roles: ['biz'], systems: ['ERP'], status: 'active', kind: 'in' },
    tda: { id: 'tda', name: '', roles: ['da'], systems: ['ERP'], status: 'active', kind: 'in' },
    tview: { id: 'tview', name: '', roles: [], systems: [], status: 'active', kind: 'in' },
    tviewx: { id: 'tviewx', name: '', roles: [], systems: ['RQMS'], status: 'active', kind: 'out', until: '2099-12-31' },
    town: { id: 'town', name: '', roles: ['owner'], systems: ['ERP'], status: 'active', kind: 'in' },
    taud: { id: 'taud', name: '', roles: ['auditor'], systems: ['ERP'], status: 'active', kind: 'aud', until: '2099-12-31' },
    tadm: { id: 'tadm', name: '', roles: ['admin'], systems: ['전체'], status: 'active', kind: 'in' },
  } as never;
  const ctx = rulesCtx({ erp: 'ERP', rq: 'RQMS' });
  const d = (who: string, pid: 'model.view' | 'model.edit' | 'settings', area?: string) =>
    lookupDenyCode(ctx, A[who], pid, area ? { area } : { system: '' }, true) ?? 'OK';
  // [계정, 영역, 목록, 미리보기 · 적용 · 이름 판정, 재구축]
  const T: Array<[string, string, string, string, string]> = [
    ['tmod', 'erp', 'OK', 'OK', 'FORBIDDEN'],
    ['tmod', 'rq', 'FORBIDDEN_SCOPE', 'FORBIDDEN_SCOPE', 'FORBIDDEN'],
    ['tbiz', 'erp', 'OK', 'OK', 'FORBIDDEN'],
    ['tbiz', 'rq', 'OK', 'FORBIDDEN_SCOPE', 'FORBIDDEN'],
    ['tda', 'erp', 'OK', 'FORBIDDEN', 'FORBIDDEN'],
    ['tview', 'erp', 'OK', 'FORBIDDEN', 'FORBIDDEN'],
    ['tviewx', 'erp', 'FORBIDDEN_SCOPE', 'FORBIDDEN', 'FORBIDDEN'],
    ['town', 'erp', 'OK', 'FORBIDDEN', 'FORBIDDEN'],
    ['taud', 'erp', 'OK', 'FORBIDDEN', 'FORBIDDEN'],
    ['tadm', 'erp', 'OK', 'FORBIDDEN', 'OK'],
  ];
  it.each(T)('[MD-52] %s @%s — 목록 %s · 미리보기/적용/이름 판정 %s · 재구축 %s', (who, area, view, edit, settings) => {
    expect(d(who, 'model.view', area)).toBe(view);
    expect(d(who, 'model.edit', area)).toBe(edit);
    expect(d(who, 'settings')).toBe(settings);
  });
});

describe('[MD-52] 투영 · 문서 → 계산 입력', () => {
  it('[F-052] T-P3-046 수정 2 [03] 같은 속성 id를 가진 무관한 엔터티가 있어도 도메인은 (엔터티, 속성) 짝의 것 — 적용 뒤 모델에서도 섞이지 않는다', () => {
    const attr = (dom: string | null) => ({ ...at('k', '번호', 'NO'), dom, ord: 1 });
    const m = modelOfSnapshot({ entities: [
      { id: 'z', name: '무관', phys: 'TB_Z', desc: '', ord: 1, attrs: [attr('D-Z')] },
      { id: 'n', name: '없음', phys: 'TB_N', desc: '', ord: 2, attrs: [attr(null)] },
      { id: 'o', name: '주문', phys: 'TB_O', desc: '', ord: 3, attrs: [attr('D-O')] },
    ] as unknown as EntitySnap[], relations: [] });
    const dom = (x: ModelCheckModel) => ['z', 'n', 'o'].map((entityId) => alignAttrNow(x, { entityId, itemId: 'k' })?.domain);
    expect(dom(m)).toEqual(['D-Z', null, 'D-O']);
    const after = applyChanges(m, [{ itemId: 'k', kind: 'attr', entityId: 'o', action: 'relink', was: {}, fields: { domain: { before: 'D-O', after: 'D-NEW' } } }]);
    expect(dom(after)).toEqual(['D-Z', null, 'D-NEW']);
  });

  it('[F-1212] 같은 속성 id의 표준 표시(용어 · 상태 · 신청 문서 · 사유 · 후보)는 엔터티별로 싣는다 — extra.attrs(속성 id만)에는 없어도 (엔터티, 속성) 값이 맞다(TP6G7A2-03)', () => {
    const m = modelOfSnapshot({ entities: [
      { id: 'z', name: '무관', phys: 'TB_Z', desc: '', ord: 1, attrs: [{ ...at('k', '번호', 'NO'), ord: 1, term: 'T-Z', s: 'ok', cand: true }] },
      { id: 'o', name: '주문', phys: 'TB_O', desc: '', ord: 2, attrs: [{ ...at('k', '번호', 'NO'), ord: 1, s: 'ex', exReason: '연계', reqDoc: 'TD-1' }] },
    ] as unknown as EntitySnap[], relations: [] });
    expect(m.extra?.attrs?.k).toBeUndefined();
    expect(alignAttrNow(m, { entityId: 'z', itemId: 'k' })).toMatchObject({ term: 'T-Z', s: 'ok', cand: true, why: null, doc: null });
    expect(alignAttrNow(m, { entityId: 'o', itemId: 'k' })).toMatchObject({ term: null, s: 'ex', cand: null, why: '연계', doc: 'TD-1' });
  });

  const P = (o: Partial<ProjRow>): ProjRow => ({
    kind: 'attr', itemId: 'a1', entityId: 'e1', entityName: '고객', name: '고객번호', phys: 'X1', t: 'V', len: 10, scale: null, domainId: null, termId: null,
    st: 'okapply', code: 'T-HAVE', reason: 'term_unset', cand: null, s: 'comb', gone: false, xt: null, ...o,
  });

  it('[MD-52] 머리 — 없으면 building · basis null · counts 0 · stale, 세대가 앞서면 stale, 최신이면 fresh', () => {
    const g = { dict: 3, type: 2, policy: 1 };
    expect(headOf(null, g, 1)).toEqual({ state: 'building', basis: null, counts: zeroCounts(), builtAt: null, stale: true });
    const h = { state: 'fresh' as const, srcSeq: 9, dictGen: 3, typeGen: 2, policyGen: 1, rulesVer: 1, counts: { ok: 2, total: 2, bogus: 5, left: -1 }, builtAt: new Date('2026-12-08T00:00:00Z') };
    expect(headOf(h, g, 1)).toMatchObject({ state: 'fresh', stale: false, basis: { srcSeq: 9, dictGen: 3 }, builtAt: '2026-12-08T00:00:00.000Z' });
    expect(headOf(h, g, 1).counts).toEqual({ ...zeroCounts(), ok: 2, total: 2 });
    expect(headOf(h, { ...g, dict: 4 }, 1).stale).toBe(true);
    expect(headOf(h, g, 2).stale).toBe(true);
    expect(headOf({ ...h, state: 'stale' }, g, 1).stale).toBe(true);
    expect(countsOf(null)).toEqual(zeroCounts());
  });

  it('[MD-52] 행 → 고를 수 있는 처리(rules alignActions) — 사전에 있음 · 신청 중(연결됨 = 없음) · 엔터티 신청 대기', () => {
    expect(listRowOf(P({}), null).actions).toEqual(['apply_term', 'keep_ex', 'mark_na']);
    expect(listRowOf(P({ st: 'req', code: 'T-WAIT', s: 'req' }), null, { attrs: { a1: { s: 'req', reqDoc: 'D-1' } } }).actions).toEqual([]);
    expect(listRowOf(P({ st: 'req', code: 'T-WAIT', s: 'comb' }), null).actions).toEqual(['wait_term', 'keep_ex', 'mark_na']);
    const ent = listRowOf(P({ kind: 'entity', itemId: 'e1', name: '고객', st: 'req', code: 'T-WAIT', s: null, t: null, len: null }), null);
    expect(ent).toMatchObject({ kind: 'entity', s: 'req', actions: ['wait_term', 'keep_ex'] });
    expect(judgeRowOf(P({ code: 'T-GONE', st: 'comb', s: 'ok' })).row.gone).toBe(true);
    expect(listRowOf(P({ st: 'ok', code: 'OK', s: 'ok' }), null).actions).toEqual([]);
  });

  it('[MD-52] 제안 — 연결 · 같은 이름 유효 용어면 그 용어, 아니면 분해 약어(도메인 null)', () => {
    const ctx = { dict: ENTRIES, open: [] };
    expect(proposalOf({ kind: 'attr', name: '고객번호', termId: null }, ALIGN.terms, ctx)).toEqual({ termId: 'T1', name: '고객번호', phys: 'CUST_NO', domainId: 'D1' });
    expect(proposalOf({ kind: 'attr', name: '번호고객', termId: null }, ALIGN.terms, ctx)).toEqual({ termId: null, name: '번호고객', phys: 'NO_CUST', domainId: null });
    expect(proposalOf({ kind: 'entity', name: '고객번호', termId: null }, ALIGN.terms, ctx)).toMatchObject({ termId: null });
    expect(proposalOf({ kind: 'attr', name: '', termId: null }, ALIGN.terms, ctx)).toBeNull();
  });

  it('[MD-52] T-P2-505b 버그 3 — 미등록 단어 행(W-UNREG)은 제안 없음(목업 standardize.html 181줄 pr 빈 값) · 한글 물리명을 만들지 않는다', () => {
    const ctx = { dict: ENTRIES, open: [] };
    const empty = { termId: null, name: '', phys: '', domainId: null };
    // 판정이 unreg면 분해 결과와 상관없이 빈 제안(추정 도메인도 없음)
    expect(proposalOf({ kind: 'attr', name: '회원번호', termId: null, st: 'unreg' }, ALIGN.terms, ctx, () => 'D-5')).toEqual(empty);
    // TP2505b-02 — unreg가 아닌 행(엔터티 T-WAIT 등)은 제안 이름을 유지하고, 약어 없는 조각이 있으면 물리명만 비운다(‘빙글_CD’ · ‘회원_NO’ 같은 한글 물리명 금지)
    expect(proposalOf({ kind: 'attr', name: '회원번호', termId: null }, ALIGN.terms, ctx, () => 'D-5')).toEqual({ termId: null, name: '회원번호', phys: '', domainId: 'D-5' });
    expect(proposalOf({ kind: 'entity', name: '빙글고객', termId: null, st: 'req' }, ALIGN.terms, ctx)).toEqual({ termId: null, name: '빙글고객', phys: '', domainId: null });
    // 조합 가능(모든 조각 약어 있음)은 그대로 분해 약어
    expect(proposalOf({ kind: 'attr', name: '번호고객', termId: null, st: 'comb' }, ALIGN.terms, ctx)).toEqual({ termId: null, name: '번호고객', phys: 'NO_CUST', domainId: null });
  });

  it('[MD-52] 도메인 → 모델 타입 — 이름 끝 축약(목업 parseDomName) 먼저, 없으면 데이터타입 원문, 매핑에 없으면 null', () => {
    const abs = new Set(['C', 'V', 'N', 'D', 'T']);
    expect(domainModelType({ name: '금액N15', dataType: 'NUMERIC', length: 15, scale: 0 }, abs)).toEqual({ t: 'N', len: 15, scale: 0 });
    expect(domainModelType({ name: '명V100', dataType: 'VARCHAR', length: null, scale: null }, abs)).toEqual({ t: 'V', len: 100, scale: null });
    expect(domainModelType({ name: '율N5_2', dataType: 'NUMERIC', length: null, scale: null }, abs)).toEqual({ t: 'N', len: 5, scale: 2 });
    expect(domainModelType({ name: '등록일시', dataType: 'DATETIME', length: null, scale: null }, abs)).toEqual({ t: 'T', len: null, scale: null });
    expect(domainModelType({ name: '여부', dataType: 'CHAR', length: 1, scale: null }, abs)).toEqual({ t: 'C', len: 1, scale: null });
    expect(domainModelType({ name: '본문', dataType: 'CLOB', length: null, scale: null }, abs)).toBeNull();
    expect(domainModelType({ name: 'N', dataType: 'BLOB', length: null, scale: null }, abs)).toBeNull();
  });

  it('[MD-52] 스냅샷 → 판정 입력 — 표준 칸은 toDdlExtra, 속성 도메인(dom)은 extra.attrs.domain(rules alignItemNow가 읽는 자리)', () => {
    const snap = {
      entities: [{ id: 'e1', name: '고객', phys: 'TB_CUST', desc: '', ref: null, imp: null, term: 'ET1',
        attrs: [{ id: 'a1', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 20, scale: null, pk: true, nn: true, dom: 'D1', desc: '', imp: null, s: 'ok', term: 'T1' }] }] as unknown as EntitySnap[],
      relations: [],
    };
    const m = modelOfSnapshot(snap);
    expect(m.entities[0]).toMatchObject({ id: 'e1', ref: null, attrs: [{ id: 'a1', type: 'V', len: 20, pk: true }] });
    expect(m.extra?.attrs?.a1).toMatchObject({ s: 'ok', term: 'T1', domain: 'D1' });
    expect(m.extra?.entities?.e1).toMatchObject({ term: 'ET1' });
    expect(alignActions(judge(m)[0]!, m)).toEqual([]);
  });
});

describe('[MD-52] 수정 1 — 실제 신청 연결 · 도메인 추정 · 요청 지문', () => {
  const P = (o: Partial<ProjRow>): ProjRow => ({
    kind: 'attr', itemId: 'a1', entityId: 'e1', entityName: '고객', name: '고객번호', phys: 'X1', t: 'V', len: 10, scale: null, domainId: null, termId: null,
    st: 'req', code: 'T-WAIT', reason: null, cand: null, s: 'req', gone: false, xt: null, ...o,
  });
  const X = (attrs: Record<string, Record<string, unknown>> = {}, entities: Record<string, Record<string, unknown>> = {}) => ({ attrs, entities }) as never;

  it('[MD-52] TP2503b-03 처리 목록은 투영 s가 아니라 문서 표시(신청 연결)로 — 속성 연결 전 wait_term · 연결 뒤 없음 · 엔터티 연결 전 wait_term · 연결 뒤 없음', () => {
    expect(listRowOf(P({}), null, X()).actions).toEqual(['wait_term', 'keep_ex', 'mark_na']);
    expect(listRowOf(P({}), null, X({ a1: { s: 'req', reqDoc: 'D-9' } })).actions).toEqual([]);
    // 재리뷰 03 — 표시 s req만 있고 연결 문서(reqDoc)가 없으면 연결 전(wait_term 있음)
    expect(listRowOf(P({}), null, X({ a1: { s: 'req' } })).actions).toEqual(['wait_term', 'keep_ex', 'mark_na']);
    const ent = P({ kind: 'entity', itemId: 'e1', name: '고객', s: null, t: null, len: null });
    expect(listRowOf(ent, null, X()).actions).toEqual(['wait_term', 'keep_ex']);
    expect(listRowOf(ent, null, X({}, { e1: { reqDoc: 'D-9' } })).actions).toEqual([]);
  });

  it('[MD-52] TP2503b-06 사전에 없는 용어의 도메인 — 분류어 표(U-14) → 지금 사전 id · 영역 관례(표준 속성의 같은 분류어 도메인 최빈) 우선 · 분류어 없으면 null', () => {
    const byName = new Map([['번호V20', 'D-1'], ['금액N15', 'D-2']]);
    const empty = { entities: [], relations: [] } as unknown as ModelCheckModel;
    expect(estimateDomain('회원번호', empty, byName)).toBe('D-1');
    expect(estimateDomain('주문금액', empty, byName)).toBe('D-2');
    expect(estimateDomain('회원고객', empty, byName)).toBeNull();
    expect(estimateDomain('회원일자', empty, byName)).toBeNull();
    const conv = { entities: [{ id: 'e', name: 'E', phys: 'E', desc: '', attrs: [at('x1', '주문번호', 'A'), at('x2', '고객번호', 'B'), at('x3', '사원번호', 'C')] }], relations: [],
      extra: { attrs: { x1: { s: 'ok', domain: 'D-7' }, x2: { s: 'ok', domain: 'D-7' }, x3: { s: 'comb', domain: 'D-1' } } } } as unknown as ModelCheckModel;
    expect(estimateDomain('회원번호', conv, byName)).toBe('D-7');
    expect(proposalOf({ kind: 'attr', name: '번호고객', termId: null }, ALIGN.terms, { dict: ENTRIES, open: [] }, () => 'D-5')).toMatchObject({ termId: null, domainId: 'D-5' });
    expect(proposalOf({ kind: 'attr', name: '고객번호', termId: null }, ALIGN.terms, { dict: ENTRIES, open: [] }, () => 'D-5')).toMatchObject({ termId: 'T1', domainId: 'D1' });
  });

  it('[MD-52] TP2503b-02 요청 지문 — 같은 본문(키 순서만 다름) = 같음 · 다른 고름 · 다른 기준 = 다름', () => {
    const was = { name: 'n', s: null, cand: null, why: null };
    const a = alignFingerprint(BASIS, [{ itemId: 'a1', kind: 'attr', action: 'keep_ex', why: 'w', was }]);
    const b = alignFingerprint({ rulesVer: 1, policyGen: 1, typeGen: 2, dictGen: 3, srcSeq: 7 }, [{ why: 'w', was: { why: null, cand: null, s: null, name: 'n' }, action: 'keep_ex', kind: 'attr', itemId: 'a1' } as never]);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(b).toBe(a);
    expect(alignFingerprint(BASIS, [{ itemId: 'a1', kind: 'attr', action: 'keep_ex', why: 'w2', was }])).not.toBe(a);
    expect(alignFingerprint({ ...BASIS, dictGen: 4 }, [{ itemId: 'a1', kind: 'attr', action: 'keep_ex', why: 'w', was }])).not.toBe(a);
  });
});
