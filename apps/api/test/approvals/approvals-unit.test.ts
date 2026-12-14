import { HttpException } from '@nestjs/common';
import { PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import { APPR_DENY_REASONS, type Actor, type ApprovalDoc } from '@neodb/domain';
import { canUser, docVisibility, selfApprovalHasFinal, type RulesCtx } from '@neodb/rules';
import { baseCtx } from '../../src/auth/guards.js';
import { decodeCursor, encodeCursor, parseActBody, parseApprovalCreate, parseIfMatch, parseListQuery, parsePolicyUpdate } from '../../src/approvals/approvals-input.js';
import { clauseSql, histEntry, toApprovalDoc, visibilitySql } from '../../src/approvals/approvals.sql.js';
import { SELF_NO_FINAL_MSG, SELF_OFF_MSG, denyError, policyAudits, reservationLockText } from '../../src/approvals/approvals.service.js';

// T-P2-202 단위 — 입력 거부 · 열람 범위 → SQL · 거부 이유 → 오류 · 자기 승인 문구 · 9계정 × operation 가드 기대 표
const err = (fn: () => unknown) => {
  try { fn(); } catch (e) { const r = (e as HttpException).getResponse() as Record<string, unknown>; return { status: (e as HttpException).getStatus(), ...r }; }
  throw new Error('막지 않았습니다');
};
const item = (o: Record<string, unknown> = {}) => ({ key: 'k1', kind: 'word', op: 'add', name: '고객', abbr: 'CUST', ...o });
const create = (o: Record<string, unknown> = {}) => ({ type: 'dict', basket: 'b1', title: '단어 신청', why: '신규 업무', items: [item()], ...o });

describe('[T-P2-202] 신청 입력(ApprovalCreate)', () => {
  it('사유 경계 — 0자 · 공백만 400 VALIDATION_REQUIRED_INPUT(field why) · 1자 · 1,000자 통과 · 1,001자 400 VALIDATION_FORMAT', () => {
    expect(err(() => parseApprovalCreate(create({ why: '' })))).toMatchObject({ status: 400, code: 'VALIDATION_REQUIRED_INPUT', field: 'why' });
    expect(err(() => parseApprovalCreate(create({ why: '   \t ' })))).toMatchObject({ status: 400, code: 'VALIDATION_REQUIRED_INPUT', field: 'why' });
    expect(parseApprovalCreate(create({ why: ' 가 ' })).why).toBe('가');
    expect(parseApprovalCreate(create({ why: '가'.repeat(1000) })).why).toHaveLength(1000);
    expect(err(() => parseApprovalCreate(create({ why: '가'.repeat(1001) })))).toMatchObject({ status: 400, code: 'VALIDATION_FORMAT', field: 'why' });
  });
  it('항목 — 없음 · 빈 배열 400 VALIDATION_REQUIRED_SELECT · 잘못된 op · 종류 400 VALIDATION_FORMAT · 같은 키 두 번 400', () => {
    expect(err(() => parseApprovalCreate(create({ items: undefined })))).toMatchObject({ code: 'VALIDATION_REQUIRED_SELECT', field: 'items' });
    expect(err(() => parseApprovalCreate(create({ items: [] })))).toMatchObject({ code: 'VALIDATION_REQUIRED_SELECT', field: 'items' });
    expect(err(() => parseApprovalCreate(create({ items: [item({ op: 'rename' })] })))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'items[0].op' });
    expect(err(() => parseApprovalCreate(create({ items: [item({ op: '' })] })))).toMatchObject({ code: 'VALIDATION_REQUIRED_SELECT', field: 'items[0].op' });
    expect(err(() => parseApprovalCreate(create({ items: [item({ kind: 'table' })] })))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'items[0].kind' });
    expect(err(() => parseApprovalCreate(create({ items: [item(), item({ name: '다른' })] })))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'items[1].key' });
  });
  it('변경 · 미사용 · 삭제는 항목 ID · 기대 버전 필수, 추가에는 없어야 함 · 모르는 칸 400 MALFORMED · type은 dict만', () => {
    expect(err(() => parseApprovalCreate(create({ items: [item({ op: 'change' })] })))).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'items[0].itemId' });
    expect(err(() => parseApprovalCreate(create({ items: [item({ op: 'retire', itemId: 'W1' })] })))).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'items[0].itemVer' });
    expect(err(() => parseApprovalCreate(create({ items: [item({ op: 'delete', itemId: 'W1', itemVer: 0 })] })))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'items[0].itemVer' });
    expect(err(() => parseApprovalCreate(create({ items: [item({ itemId: 'W1' })] })))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'items[0].itemId' });
    expect(parseApprovalCreate(create({ items: [item({ op: 'change', itemId: 'W1', itemVer: 3 })] })).items[0]).toMatchObject({ itemId: 'W1', itemVer: 3 });
    expect(err(() => parseApprovalCreate(create({ extra: 1 })))).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'extra' });
    expect(err(() => parseApprovalCreate(create({ items: [item({ x: 1 })] })))).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'items[0].x' });
    expect(err(() => parseApprovalCreate(create({ type: 'model' })))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'type' });
    expect(err(() => parseApprovalCreate(create({ basket: ' ' })))).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'basket' });
    expect(err(() => parseApprovalCreate('x'))).toMatchObject({ code: 'VALIDATION_MALFORMED' });
  });
});

describe('[T-P2-202] 행위 · 정책 · 머리 · 목록 입력', () => {
  it('행위 본문 — 모양만(사유 필수는 전이표가 판정 순서대로), 공백 사유는 빈 문자열 · 1,001자 400 · 모르는 칸 400', () => {
    expect(parseActBody('approve', undefined)).toEqual({});
    expect(parseActBody('reject', { why: '   ' })).toEqual({ why: '' });
    expect(parseActBody('reject_items', { why: '이유', items: ['a', 'a', 'b'], step: 'da' })).toEqual({ why: '이유', items: ['a', 'b'], step: 'da' });
    expect(err(() => parseActBody('withdraw', { why: '가'.repeat(1001) }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'why' });
    expect(err(() => parseActBody('withdraw', { step: 'da' }))).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'step' });
    expect(err(() => parseActBody('approve', { step: 'done' }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'step' });
  });
  it('정책 — 두 값 고르기 필수 · 사유 필수 · If-Match(정책 0 허용, 문서 1부터) · Idempotency-Key 필수 · 128자', () => {
    expect(parsePolicyUpdate({ finalDict: true, selfAppr: false, why: '정책' })).toEqual({ finalDict: true, selfAppr: false, why: '정책', goal: {} });
    expect(err(() => parsePolicyUpdate({ finalDict: true, why: '정책' }))).toMatchObject({ code: 'VALIDATION_REQUIRED_SELECT', field: 'selfAppr' });
    expect(err(() => parsePolicyUpdate({ finalDict: true, selfAppr: 'y', why: '정책' }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'selfAppr' });
    expect(err(() => parsePolicyUpdate({ finalDict: true, selfAppr: true, why: ' ' }))).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'why' });
    expect(parseIfMatch('"3"')).toBe(3);
    expect(parseIfMatch('0', 0)).toBe(0);
    expect(err(() => parseIfMatch('0'))).toMatchObject({ code: 'VALIDATION_FORMAT' });
    expect(err(() => parseIfMatch(undefined))).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'If-Match' });
  });
  it('[F-1357][BH-settings-025][BH-settings-026] 운영 목표 선택 칸 — 목표 준수율 · 결재 기한(정수 · 범위 밖은 400 VALIDATION_FORMAT field), 없는 칸은 그대로(T-P4-202)', () => {
    expect(parsePolicyUpdate({ finalDict: true, selfAppr: true, why: '목표', goalPct: 95, slaDays: 5 }).goal).toEqual({ goalPct: 95, slaDays: 5 });
    expect(parsePolicyUpdate({ finalDict: true, selfAppr: true, why: '목표', slaDays: 1 }).goal).toEqual({ slaDays: 1 });
    expect(err(() => parsePolicyUpdate({ finalDict: true, selfAppr: true, why: '목표', goalPct: 49 }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'goalPct' });
    expect(err(() => parsePolicyUpdate({ finalDict: true, selfAppr: true, why: '목표', slaDays: 31 }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'slaDays' });
    expect(err(() => parsePolicyUpdate({ finalDict: true, selfAppr: true, why: '목표', slaDays: '3' }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'slaDays' });
    expect(err(() => parsePolicyUpdate({ finalDict: true, selfAppr: true, why: '목표', other: 1 }))).toMatchObject({ code: 'VALIDATION_MALFORMED' });
  });
  it('목록 질의 — 기본 queue · 50, 잘못된 box · step · limit · cursor는 400 VALIDATION_FORMAT', () => {
    expect(parseListQuery({})).toEqual({ box: 'queue', limit: 50, cursor: null });
    expect(parseListQuery({ box: 'cc', type: 'dict', step: 'done', limit: '200' })).toMatchObject({ box: 'cc', type: 'dict', step: 'done', limit: 200 });
    for (const q of [{ box: 'x' }, { step: 'x' }, { limit: '0' }, { limit: '201' }, { cursor: 'zz' }, { other: '1' }]) expect(err(() => parseListQuery(q))).toMatchObject({ code: 'VALIDATION_FORMAT' });
  });
});

const dialect = new PgDialect();
const render = (s: Parameters<PgDialect['sqlToQuery']>[0]) => dialect.sqlToQuery(s);

describe('[T-P2-202][R-07] docVisibility → SQL(appr-visibility.ts 대응표)', () => {
  it('조건별 SQL — reqIs · histHas · ccHas · types · steps · systems(known/배열) · areas · lineHas · reqNot · lastApproverNot', () => {
    const q = (c: Parameters<typeof clauseSql>[0]) => render(clauseSql(c));
    expect(q({ reqIs: 'u1' })).toMatchObject({ sql: expect.stringMatching(/"req" = \$1/), params: ['u1'] });
    // 결재 행위 행만(T-P2-G6F16) · 실행 취소한 결정은 빼고 센다(T-P3-005 — 행위 수 − undo 수 > 0)
    expect(q({ histHas: 'u1' }).sql).toMatch(/\(select count\(\*\) filter \(where h\.act = any\(array\[.*\]::text\[\]\)[\s\S]*\) from "appr"\."doc_history" h where h\.doc_id = "appr"\."documents"\."id" and h\.who = \$\d+\) > 0/);
    expect(q({ ccHas: 'u1' }).sql).toMatch(/\$1 = any\("appr"\."documents"\."cc"\)/);
    expect(q({ types: ['dict'] })).toMatchObject({ sql: expect.stringMatching(/"type" = any\(array\[\$1\]::text\[\]\)/), params: ['dict'] });
    expect(q({ types: [] }).sql).toMatch(/false/);
    expect(q({ steps: ['done', 'rejected'] }).params).toEqual(['done', 'rejected']);
    expect(q({ systems: 'known' }).sql).toMatch(/"system_code" is not null/);
    expect(q({ systems: ['ERP'] })).toMatchObject({ sql: expect.stringMatching(/"system_code" = any/), params: ['ERP'] });
    expect(q({ areas: ['a1'] }).sql).toMatch(/"area" = any/);
    expect(q({ lineHas: 'final' })).toMatchObject({ sql: expect.stringMatching(/\$1 = any\("appr"\."documents"\."line"\)/), params: ['final'] });
    expect(q({ reqNot: ['u1', 'u2'] }).sql).toMatch(/"req" <> all\(array\[\$1, \$2\]::text\[\]\)/);
    const la = q({ lastApproverNot: [{ step: 'da', ids: ['u1'] }] });
    expect(la.sql).toMatch(/not exists \(select 1 from \(select h\.who, h\.for_id from "appr"\."doc_history" h where h\.doc_id = .* and h\.step = \$1 and h\.act = 'approve' and coalesce\(\(select x\.act from "appr"\."doc_history" x where x\.doc_id = h\.doc_id and x\.id > h\.id and x\.act = any\(array\[.*\]::text\[\]\) order by x\.id limit 1\), ''\) <> \$\d+\s+order by h\.at desc, h\.id desc limit 1\) la where la\.who = any/);
    // 실행 취소한 승인은 ‘마지막 승인’에서 뺀다(T-P3-005 — 바로 다음 rev 이력 행이 undo)
    expect(la.params).toEqual(['da', 'approve', 'reject', 'reject_items', 'withdraw', 'undo', 'undo', 'u1', 'u1']);
    expect(q({}).sql).toBe('true');
  });
  it('none = false · 조건 묶음 = OR(조건 안은 AND) — 사용 중지 계정은 아무 문서도 못 봄', () => {
    const ctx: RulesCtx = { ...baseCtx(), users: [] };
    expect(render(visibilitySql({ kind: 'none' })).sql).toBe('false');
    expect(render(visibilitySql(docVisibility(ctx, { id: 's', name: 's', roles: ['da'], systems: [], status: 'stopped' })))).toMatchObject({ sql: 'false' });
    const s = render(visibilitySql({ kind: 'some', any: [{ reqIs: 'u' }, { steps: ['done'], ccHas: 'u' }] })).sql;
    expect(s).toMatch(/^\(\(.* = \$1\) or \(.* and .*\)\)$/);
  });
  it('이력 행 → 판정 이력(‘승인’ 문구 — rules daIds가 단계 승인자로 찾는다) · 신청 당시 시스템 스냅샷', () => {
    expect(histEntry({ docId: 'd', at: new Date(), step: 'da', act: 'approve', who: 'u', forId: 'x', self: true, why: '', items: [] })).toEqual({ step: 'da', act: 'DA 승인', whoId: 'u', forId: 'x', self: true });
    expect(histEntry({ docId: 'd', at: new Date(), step: 'da', act: 'recheck_fail', who: 'u', forId: null, self: false, why: '', items: [] }).act).toBe('재검사 실패. 승인 취소');
    const d = toApprovalDoc({ id: 'd', type: 'model', step: 'da', line: ['da'], systemCode: 'ERP', policyVer: 1, req: 'r', cc: [], key: 'k', area: 'a', title: '', why: 'w', rev: 1, createdAt: new Date(), doneAt: null }, []);
    expect(d).toMatchObject({ sysAt: { code: 'ERP' }, area: 'a', line: ['da'] });
  });
});

const U = (id: string, roles: Actor['roles'], o: Partial<Actor> = {}): Actor => ({ id, name: id, roles, systems: ['ERP'], status: 'active', ...o });

describe('[T-P2-202] 거부 이유 → 오류 코드 · 자기 승인 문구', () => {
  const o: Parameters<typeof denyError>[1] = { act: 'approve', step: 'da', rev: 2 };
  it('이유마다 APPR_DENY_ERROR 코드 · 상태(rev 409 · 상태 409 · 행위자 403 · 사유 400 · 항목 400)', () => {
    const want: Record<string, [number, string, string?]> = {
      NOT_ALLOWED: [409, 'CONFLICT_STATE'], STALE_REVISION: [409, 'CONFLICT_STALE_REVISION'], FINISHED: [409, 'CONFLICT_STATE'], STEP_MISMATCH: [409, 'CONFLICT_STATE'],
      NOT_REQUESTER: [403, 'FORBIDDEN'], NOT_ACTOR: [403, 'FORBIDDEN'], REASON_REQUIRED: [400, 'VALIDATION_REQUIRED_INPUT', 'why'],
      ITEMS_REQUIRED: [400, 'VALIDATION_REQUIRED_SELECT', 'items'], ITEMS_UNKNOWN: [400, 'VALIDATION_FORMAT', 'items'],
    };
    for (const r of APPR_DENY_REASONS) {
      const e = denyError(r, o);
      const b = e.getResponse() as Record<string, unknown>;
      expect([e.getStatus(), b.code], r).toEqual(want[r]!.slice(0, 2));
      if (want[r]![2]) expect(b.field).toBe(want[r]![2]);
    }
    expect((denyError('NOT_REQUESTER', { ...o, act: 'withdraw' }).getResponse() as { message: string }).message).toBe('신청자만 회수할 수 있습니다');
  });
  it('[MD-25][R-02][TPG6F16-03] 자기 승인 문구 — 상세 approveBlock과 같은 값(block)으로만: no_final이면 ‘신청자가 아닌 최종 승인자…’, self면 목업 868줄 문구, 없으면 단계 문구', () => {
    const msg = (x: Partial<typeof o>) => (denyError('NOT_ACTOR', { ...o, ...x }).getResponse() as { message: string }).message;
    expect(msg({ block: 'no_final' })).toBe(SELF_NO_FINAL_MSG);
    expect(msg({ block: 'self' })).toBe(SELF_OFF_MSG);
    expect(msg({})).toMatch(/처리할 수 있는 결재자만 승인할 수 있습니다/);
    // 승인이 아닌 행위는 block이 있어도 단계 문구
    expect(msg({ act: 'reject', block: 'self' })).toMatch(/처리할 수 있는 결재자만 반려할 수 있습니다/);
  });
  it('[MD-25] selfApprovalHasFinal — 신청자(DA)가 아닌 owner가 있으면 참, 신청자뿐이면 거짓 → 문구 선택이 바뀐다', () => {
    const me = U('da1', ['da', 'modeler']);
    const doc: ApprovalDoc = { id: 'd', type: 'dict', step: 'da', req: 'da1', line: ['da'], hist: [] };
    const ctx = (users: Actor[]): RulesCtx => ({ ...baseCtx(), org: { finalDict: false, finalModel: {}, selfAppr: true }, users });
    expect(selfApprovalHasFinal(ctx([me, U('own', ['owner'])]), doc, me)).toBe(true);
    expect(selfApprovalHasFinal(ctx([me]), doc, me)).toBe(false);
  });
  it('결재 정책 감사 — 자기 승인 · 결재선 따로(목업 settings 495 · 496줄), 안 바뀌면 없음 · 예약 잠금 이름', () => {
    expect(policyAudits({ finalDict: true, selfAppr: true }, { finalDict: false, selfAppr: false })).toEqual([
      { act: '설정 변경 — 자기 승인', why: '자기 승인: 허용 → 비허용' }, { act: '설정 변경 — 결재선', why: '결재선: 사전 최종 승인 끔' },
    ]);
    expect(policyAudits({ finalDict: true, selfAppr: true }, { finalDict: true, selfAppr: true })).toEqual([]);
    expect(reservationLockText({ res: 'edit', kind: 'word', itemId: 'W1', expectedVer: 2 })).toBe('res:word:edit:W1');
    expect(reservationLockText({ res: 'new', kind: 'term', nameKey: 'A', abbrKey: 'B' })).toBe('res:term:new:term:A:B');
  });
});

describe('[T-P2-202] 9개 시험 계정 × operation 가드 기대 표(x-perm OR — 범위는 서비스가 다시)', () => {
  const ACC: Record<string, Actor> = {
    tadm: U('tadm', ['admin'], { systems: ['전체'] }), tda: U('tda', ['da']), tda2: U('tda2', ['da'], { systems: ['RQMS'] }),
    tmod: U('tmod', ['modeler'], { kind: 'out' }), tmodin: U('tmodin', ['modeler']), town: U('town', ['owner']), taud: U('taud', ['auditor'], { kind: 'aud' }),
    tview: U('tview', [], { systems: [] }), tbiz: U('tbiz', ['biz']),
  };
  const OPS = {
    create: ['dict.request'], list: ['dict.view', 'model.view'], approve: ['appr.da', 'appr.biz', 'appr.final'], rejectItems: ['appr.da', 'appr.final'],
    withdraw: ['dict.request', 'model.submit'], policy: ['settings'],
  } as const;
  it('가드 통과 표', () => {
    const got = Object.fromEntries(Object.entries(ACC).map(([id, a]) => [id, Object.fromEntries(Object.entries(OPS).map(([op, ps]) => [op, ps.some((p) => canUser(baseCtx(), a, p)) ? 'ok' : 403]))]));
    expect(got).toEqual({
      tadm: { create: 403, list: 'ok', approve: 403, rejectItems: 403, withdraw: 403, policy: 'ok' },
      tda: { create: 'ok', list: 'ok', approve: 'ok', rejectItems: 'ok', withdraw: 'ok', policy: 403 },
      tda2: { create: 'ok', list: 'ok', approve: 'ok', rejectItems: 'ok', withdraw: 'ok', policy: 403 },
      tmod: { create: 'ok', list: 'ok', approve: 403, rejectItems: 403, withdraw: 'ok', policy: 403 },
      tmodin: { create: 'ok', list: 'ok', approve: 403, rejectItems: 403, withdraw: 'ok', policy: 403 },
      town: { create: 403, list: 'ok', approve: 'ok', rejectItems: 'ok', withdraw: 403, policy: 403 },
      taud: { create: 403, list: 'ok', approve: 403, rejectItems: 403, withdraw: 403, policy: 403 },
      tview: { create: 403, list: 'ok', approve: 403, rejectItems: 403, withdraw: 403, policy: 403 },
      tbiz: { create: 'ok', list: 'ok', approve: 'ok', rejectItems: 403, withdraw: 'ok', policy: 403 },
    });
  });
});

describe('[TP2202-01] 목록 커서 — DB 마이크로초 시각 보존', () => {
  it('인코딩 → 해석이 마이크로초 6자리를 그대로 · 6자리가 아닌(옛 밀리초) 커서 · 잘못된 시각 · 번호는 400', () => {
    expect(decodeCursor(encodeCursor('2099-01-01T00:00:00.123456Z', 'REQ-2026-0001'))).toEqual({ at: '2099-01-01T00:00:00.123456Z', id: 'REQ-2026-0001' });
    expect(parseListQuery({ cursor: encodeCursor('2099-01-01T00:00:00.000001Z', 'REQ-1') }).cursor).toEqual({ at: '2099-01-01T00:00:00.000001Z', id: 'REQ-1' });
    for (const [a, i] of [['2099-01-01T00:00:00.123Z', 'R'], ['2099-01-01T00:00:00Z', 'R'], ['2099-01-01T00:00:00.12345Z', 'R'], ['2099-01-01T00:00:00.1234567Z', 'R'], ['2099-13-01T00:00:00Z', 'R'], ['2099-01-01 00:00:00Z', 'R'], ['2099-01-01T00:00:00.100000Z', ''], ['2099-01-01T00:00:00.100000Z', 'x'.repeat(65)]]) {
      expect(err(() => decodeCursor(encodeCursor(a!, i!))), a).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'cursor' });
    }
  });
});

describe('[T-P2-203] 포트 바인딩', () => {
  it('[ARCH-13.4] 반영 포트는 apply.service(T-P2-203 — 임시 구현 삭제) · 신청 검사 포트(D-036)는 rules checkItem(RulesItemCheck — T-P2-202b)', async () => {
    const { ApprovalsModule } = await import('../../src/approvals/approvals.module.js');
    const { APPR_APPLY } = await import('../../src/approvals/apply.port.js');
    const { ApplyService } = await import('../../src/approvals/apply.service.js');
    const { APPR_ITEM_CHECK, RulesItemCheck } = await import('../../src/approvals/item-check.port.js');
    const providers = Reflect.getMetadata('providers', ApprovalsModule) as Array<{ provide?: unknown; useClass?: unknown }>;
    expect(providers.find((p) => p.provide === APPR_APPLY)?.useClass).toBe(ApplyService);
    expect(providers.find((p) => p.provide === APPR_ITEM_CHECK)?.useClass).toBe(RulesItemCheck);
  });
});
