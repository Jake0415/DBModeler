import { PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import { APPR_PART_ACTS, type Actor } from '@neodb/domain';
import { canUserSeeDoc, type RulesCtx } from '@neodb/rules';
import { APPR_REV_ACTS, clauseSql, toApprovalDoc, type DocRow, type HistRow } from '../../src/approvals/approvals.sql.js';

// T-P2-G6F16 단위 — 열람 판정의 ‘참여’는 결재 행위 행(APPR_PART_ACTS)만(조각 approvalsGet · approvalsList · approvalsComment 설명 문장)
const render = (s: ReturnType<typeof clauseSql>) => new PgDialect().sqlToQuery(s);
const doc: DocRow = { id: 'd', type: 'dict', step: 'da', line: ['da'], systemCode: null, policyVer: 1, req: 'req', cc: [], key: 'k', area: null, title: '', why: 'w', rev: 1, createdAt: new Date(), doneAt: null, modelVer: null, snapshotId: null, snapshotHash: null, createdUs: '' };
const row = (act: HistRow['act'], who: string, step: HistRow['step'] = 'da'): HistRow => ({ docId: 'd', at: new Date(), step, act, who, forId: null, self: false, why: '', items: [] });
const U = (id: string): Actor => ({ id, name: id, roles: [], systems: [], status: 'active' });
const ctx: RulesCtx = { today: '2026-12-09', org: { finalDict: true, selfAppr: true, finalModel: {} } as RulesCtx['org'], users: [], systemOfArea: () => null };

describe('[T-P2-G6F16] 결재 참여 판정(APPR_PART_ACTS)', () => {
  it('[BH-approvals-090][TPG6F15-01] 판정용 이력(ApprovalDoc.hist)에는 결재 행위 행만 — 의견 · 신청 · 서버 이력은 넣지 않는다', () => {
    const hist = [row('submit', 'req'), row('comment', 'c1'), row('approve', 'a1'), row('attach_final', 'a1'), row('biz_unassigned', 'a1', 'biz'), row('final_unassigned', 'a1', 'final'),
      row('recheck_fail', 'r1'), row('reject_items', 'j1'), row('reject', 'j2'), row('withdraw', 'req')];
    const d = toApprovalDoc(doc, hist);
    expect((d.hist ?? []).map((h) => h.whoId)).toEqual(['a1', 'r1', 'j1', 'j2', 'req']);
    expect((d.hist ?? []).map((h) => h.act)).toEqual(['DA 승인', '재검사 실패. 승인 취소', '항목 반려', 'DA 반려', '회수']);
  });

  it('[BH-approvals-090][TPG6F15-01] 의견만 남긴 사람은 참여자가 아니다 — 끝난 문서도 못 본다. 승인한 사람은 본다', () => {
    const done = { ...doc, step: 'done' as const };
    const hist = [row('submit', 'req'), row('comment', 'c1'), row('approve', 'a1')];
    expect(canUserSeeDoc(ctx, U('c1'), toApprovalDoc(done, hist))).toBe(false);
    expect(canUserSeeDoc(ctx, U('a1'), toApprovalDoc(done, hist))).toBe(true);
    expect(canUserSeeDoc(ctx, U('req'), toApprovalDoc(done, hist))).toBe(true);
  });

  it('[BH-approvals-090][TPG6F15-01] 목록 SQL의 ‘이미 처리한 사람’ 조건도 같은 묶음의 act만', () => {
    const q = render(clauseSql({ histHas: 'u1' }));
    // 실행 취소(T-P3-005 · TP3004-R1-02): 실행 취소되지 않은 결재 행위 수 > 0 — 세는 act는 같은 묶음(APPR_PART_ACTS)만, 승인 · 반려는 다음 rev 행이 undo가 아님,
    // 항목별 반려는 같은 op_id의 승인이 되돌려지지 않음(apprLiveHist와 같은 답)
    expect(q.sql).toMatch(/count\(\*\) filter \(where h\.act = any\(array\[.*\]::text\[\]\)\s+and \(h\.act not in \('approve', 'reject'\) or coalesce/);
    expect(q.sql).toMatch(/h\.op_id is null or not exists \(select 1 from "appr"\."doc_history" a where a\.doc_id = h\.doc_id and a\.id > h\.id and a\.op_id = h\.op_id and a\.who = h\.who/);
    expect(q.sql).toMatch(/from "appr"\."doc_history" h where h\.doc_id = .* and h\.who = \$\d+\) > 0/);
    expect(q.params).toEqual([...APPR_PART_ACTS, ...APPR_REV_ACTS, 'undo', ...APPR_REV_ACTS, 'undo', 'u1']);
  });
});

/* ---------- 순수 함수(통합 시험 approvals-g6f16.test.ts가 같은 동작을 API로 확인한다) ---------- */
import { HttpException } from '@nestjs/common';
import { parseCommentBody } from '../../src/approvals/approvals-input.js';
import { ApprovalsService, recheckInputOf } from '../../src/approvals/approvals.service.js';
import { staleRefs } from '../../src/approvals/judge-stale.js';
import { forbidHitOf } from '../../src/dict/dict.service.js';
import { linePreviewOf } from '../../src/dict/dict-check.ctx.js';
import { JUDGE_DICT_LOCK as WORKER_LOCK } from '../../../worker/src/judge/lock.js';
import { JUDGE_DICT_LOCK } from '../../src/approvals/judge-stale.js';

const errOf = (fn: () => unknown) => {
  try { fn(); } catch (e) { return (e as HttpException).getResponse() as { code: string; field?: string; message: string }; }
  throw new Error('오류가 나지 않았습니다');
};

describe('[T-P2-G6F16] 의견 본문(parseCommentBody)', () => {
  const EMO = String.fromCodePoint(0x1f600);
  it('[F-695][BH-approvals-090] 앞뒤 공백을 뺀 글 · 200자(UTF-16 단위) 경계 · 이모지 경계', () => {
    expect(parseCommentBody({ text: '  확인  ' })).toBe('확인');
    expect(parseCommentBody({ text: 'x'.repeat(200) })).toHaveLength(200);
    expect(parseCommentBody({ text: EMO.repeat(100) })).toBe(EMO.repeat(100));
    expect(errOf(() => parseCommentBody({ text: 'x'.repeat(201) }))).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'text', message: '의견은 200자까지 입력할 수 있습니다' });
    expect(errOf(() => parseCommentBody({ text: EMO.repeat(101) }))).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'text' });
  });
  it('[F-695][BH-approvals-090] 빈 값 · 공백만 · 칸 없음 = REQUIRED_INPUT, 모양이 틀림 · NUL 문자 = MALFORMED(계약 x-errors 안의 코드만)', () => {
    for (const v of [{ text: '' }, { text: ' \t ' }, {}, { text: null }]) expect(errOf(() => parseCommentBody(v)), JSON.stringify(v)).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'text', message: '의견을 입력해야 합니다' });
    for (const v of [{ text: 1 }, { text: `a${String.fromCharCode(0)}b` }, { text: 'a', x: 1 }, null, 'text', []]) expect(errOf(() => parseCommentBody(v)).code, JSON.stringify(v)).toBe('VALIDATION_MALFORMED');
  });
});

describe('[T-P2-G6F16] approveBlock · 조회 재검사 입력 · 낡음 표시 키 · 금칙어 · 결재선 미리보기', () => {
  const svc = new ApprovalsService(null as never, null as never, null as never, null as never);
  const da = (id: string, o: Partial<Actor> = {}): Actor => ({ id, name: id, roles: ['da'], systems: ['ERP'], status: 'active', ...o });
  const owner: Actor = { id: 'own', name: 'own', roles: ['owner'], systems: ['ERP'], status: 'active' };
  const mk = (users: Actor[], selfAppr: boolean): RulesCtx => ({ today: '2026-12-09', org: { finalDict: true, selfAppr, finalModel: {} } as RulesCtx['org'], users, systemOfArea: () => null });
  const flow = (req: string, step: 'da' | 'final' = 'da') => ({ id: 'd', type: 'dict' as const, step, req, cc: [], line: ['da', 'final'] as Array<'da' | 'final'>, hist: [], rev: 1, items: [] });

  it('[BH-approvals-108] self = 비허용 정책 · no_final = 허용인데 selfApprovalHasFinal false · 그 밖(승인 가능 · 남의 신청 · 다른 단계 · 승인 권한 없음 · 중지 계정)은 값 없음', () => {
    const me = da('me');
    expect(svc.approveBlockOf(mk([me, owner], false), me, flow('me'), false)).toBe('self');
    expect(svc.approveBlockOf(mk([me], true), me, flow('me'), false)).toBe('no_final');
    expect(svc.approveBlockOf(mk([me, owner], true), me, flow('me'), false)).toBeUndefined(); // 자기 승인 조건이 아닌 다른 이유
    expect(svc.approveBlockOf(mk([me, owner], true), me, flow('me'), true)).toBeUndefined();
    expect(svc.approveBlockOf(mk([me, owner], false), me, flow('other'), false)).toBeUndefined();
    expect(svc.approveBlockOf(mk([me, owner], false), me, flow('me', 'final'), false)).toBeUndefined();
    const mod: Actor = { id: 'mod', name: 'mod', roles: ['modeler'], systems: ['ERP'], status: 'active' };
    expect(svc.approveBlockOf(mk([mod, owner], false), mod, flow('mod'), false)).toBeUndefined();
    const stopped = da('st', { status: 'stopped' });
    expect(svc.approveBlockOf(mk([stopped, owner], false), stopped, flow('st'), false)).toBeUndefined();
  });

  it('[BH-approvals-046] 저장된 항목 → 신청 검사 입력 — after의 서버 칸(warnAtSubmit)은 빼고 dom · parts · dupReason은 다시 꺼낸다', () => {
    const base = { key: 'k', kind: 'term' as const, op: 'add' as const, itemId: null, itemVer: null, name: '고객명', abbr: 'CUST_NM' };
    expect(recheckInputOf({ ...base, after: { dom: '명칭', parts: ['고객', '명', 3], dupReason: '사유', warnAtSubmit: ['경고'], eng: 'Customer Name' } }))
      .toEqual({ key: 'k', kind: 'term', op: 'add', name: '고객명', abbr: 'CUST_NM', after: { dom: '명칭', parts: ['고객', '명', 3], dupReason: '사유', eng: 'Customer Name' }, dom: '명칭', parts: ['고객', '명'], dupReason: '사유' });
    expect(recheckInputOf({ ...base, op: 'change', itemId: 'T-1', itemVer: 2, after: null })).toEqual({ key: 'k', kind: 'term', op: 'change', name: '고객명', abbr: 'CUST_NM', after: {}, itemId: 'T-1', itemVer: 2 });
  });

  it('[F-704] 낡음 표시 키 — 단어 · 용어 · 엔터티 용어의 항목 이름 + after.name(도메인 · 코드는 이름 참조가 없다) · 권고 잠금 이름은 worker와 같다', () => {
    const refs = staleRefs([
      { kind: 'word', name: '포인트', after: null }, { kind: 'term', name: '옛이름', after: { name: ' 새이름 ' } }, { kind: 'entity-term', name: '고객', after: {} },
      { kind: 'domain', name: '금액', after: null }, { kind: 'code', name: '성별코드', after: null }, { kind: 'word', name: '  ', after: { name: 3 } }, { kind: 'word', name: '포인트', after: null },
    ]);
    expect(refs.map((r) => r.refKind).sort()).toEqual(['entity_term', 'term', 'term', 'word']);
    expect(new Set(refs.map((r) => r.refKey)).size).toBe(4);
    expect(staleRefs([])).toEqual([]);
    expect(JUDGE_DICT_LOCK).toBe(WORKER_LOCK);
  });

  it('[BH-dictionary-025] 금칙어 일치 — 금칙어로만 맞을 때 그 금칙어(이름 · 약어 · 영문 · 설명 · 이음동의어에서 먼저 맞으면 아님) · 대소문자 · 공백 무시 · 첫 단어', () => {
    const row = { name: '고객', abbr: 'CUST', eng: 'Customer', description: '거래 상대', synonyms: ['손님'], forbidden: ['Client Name', '클라이언트'] };
    expect(forbidHitOf('클라이언트', row)).toBe('클라이언트');
    expect(forbidHitOf('clientname', row)).toBe('Client Name');
    expect(forbidHitOf('클라이언트 번호', row)).toBe('클라이언트');
    expect(forbidHitOf('고객', row)).toBeNull();
    expect(forbidHitOf('손님', { ...row, forbidden: ['손님들'] })).toBeNull();
    expect(forbidHitOf('없는말', row)).toBeNull();
    expect(forbidHitOf('', row)).toBeNull();
    expect(forbidHitOf('x', { ...row, synonyms: null, forbidden: null })).toBeNull();
  });

  it('[BH-dictionary-191] 결재선 미리보기 — 쓸 수 있는 DA 수 · 최종 승인 사용 여부 · 최종 승인자 수(끄면 0)', () => {
    const users = [da('a'), da('b'), da('c', { status: 'stopped' }), owner];
    expect(linePreviewOf(mk(users, true))).toEqual({ da: 2, final: true, finalN: 1 });
    expect(linePreviewOf({ ...mk(users, true), org: { finalDict: false, selfAppr: true, finalModel: {} } as RulesCtx['org'] })).toEqual({ da: 2, final: false, finalN: 0 });
  });
});
