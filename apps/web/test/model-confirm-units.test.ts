// T-P2-603 확정 신청 순수 판정 — 9계정 권한(F-014 · R-17) · 보류 이유 · 머리 버튼 상태 기계 · [확정 신청 계속] · 제출 직전 검사 순서 · 신청 · 회수 결과 · 사본 배지 · 띠.
import { describe, expect, it } from 'vitest';
import { formatMessage } from '@neodb/domain';
import { buttonView, checkGoView, holdReason, preSubmit, reviewDupOf, dupText, snapBadge, snapBanner, submitAccess, submitOutcome, submitTarget, withdrawOutcome, type ButtonInput, type SnapView } from '../src/pages/model-confirm/confirmRules';
import { checkCounts } from '../src/pages/model-confirm/modelCheckPort';
import { checkItemsOf } from '../src/pages/model-confirm/modelVersionsPort';
import type { ModelSaveState } from '../src/pages/model-confirm/types';
import { meOf } from './fixtures';
import { hash, meta, snapshot, uuid, ver } from './modelVersionsServer';

const TODAY = '2026-12-08';
const SAVE: ModelSaveState = { serverSeq: 128, unsaved: null, localCopies: 0, syncPending: 0, offline: false };
const base = (o: Partial<ButtonInput> = {}): ButtonInput => ({
  access: { state: 'show' },
  demo: false,
  entityCount: 3,
  save: SAVE,
  flowbandPrimary: false,
  cur: ver({ ver: 4 }),
  view: { kind: 'work' },
  reviewMine: null,
  block: 0,
  ...o,
});
const btn = (o: Partial<ButtonInput> = {}) => {
  const v = buttonView(base(o));
  if (v.kind !== 'button') throw new Error(`버튼이 숨겨짐: ${JSON.stringify(o)}`);
  return v;
};
const SNAP3 = snapshot({ meta: meta({ ver: 3 }), kind: 'confirmed', docId: 'AP-2026-0012' });

describe('권한 — 9계정(F-014 · R-17)', () => {
  it('[BH-model-054][BH-model-055][F-014] 담당 시스템 모델러(tmod · tmulti) = 보임', () => {
    expect(submitAccess(meOf('tmod', TODAY), 'ERP', TODAY)).toEqual({ state: 'show' });
    expect(submitAccess(meOf('tmulti', TODAY), 'ERP', TODAY)).toEqual({ state: 'show' });
  });
  it('[BH-model-056][F-014] 담당 시스템 밖 모델러(tmodin · RQMS 영역) = 흐리게 + 이유', () => {
    expect(submitAccess(meOf('tmodin', TODAY), 'RQMS', TODAY)).toEqual({ state: 'dim', reason: '담당 시스템이 아니라 확정 신청할 수 없습니다' });
    const v = btn({ access: submitAccess(meOf('tmodin', TODAY), 'RQMS', TODAY) });
    expect(v.dim).toBe('담당 시스템이 아니라 확정 신청할 수 없습니다');
    expect(v.ariaLabel).toBe('확정 신청 (불가: 담당 시스템이 아니라 확정 신청할 수 없습니다)');
    expect(v.primary).toBe(false);
  });
  it('[BH-model-057][D-070][R-17] model.submit 역할이 없는 계정(tbiz · tda · town · taud · tview · tadm) = 머리 버튼 흐리게 + 이유(검증 패널 [확정 신청 계속]은 숨김)', () => {
    for (const id of ['tbiz', 'tda', 'town', 'taud', 'tview', 'tadm']) {
      const a = submitAccess(meOf(id, TODAY), 'ERP', TODAY);
      expect(a, id).toEqual({ state: 'hidden' });
      expect(buttonView(base({ access: a })), id).toMatchObject({ kind: 'button', dim: '확정 신청은 모델러 역할만 할 수 있습니다', action: 'none' });
    }
  });
  it('[F-014] 사용 기한이 지난 모델러(texp) = 흐리게 + 기한 이유(지금만 못 함)', () => {
    const a = submitAccess(meOf('texp', TODAY), 'ERP', TODAY);
    expect(a.state).toBe('dim');
    expect(a.state === 'dim' && a.reason).toContain('기한');
  });
});

describe('보류 이유(목업 submitHold 2212줄)', () => {
  it('[BH-model-509] 연결 끊김 → 서버 미저장 → 브라우저 보관본 → 물리 반영 대기 순서', () => {
    expect(holdReason(SAVE)).toBeNull();
    expect(holdReason({ ...SAVE, offline: true, unsaved: '저장 대기' })).toBe('연결이 끊겨 있습니다 — 다시 연결해 서버 저장이 확인된 뒤 신청하세요');
    expect(holdReason({ ...SAVE, unsaved: '서버 응답 없음', localCopies: 2 })).toBe('서버에 저장되지 않은 편집이 있습니다(서버 응답 없음) — 서버 저장이 확인된 뒤 신청하세요');
    expect(holdReason({ ...SAVE, unsaved: '', localCopies: 0 })).toBe('서버에 저장되지 않은 편집이 있습니다(저장 대기) — 서버 저장이 확인된 뒤 신청하세요');
    expect(holdReason({ ...SAVE, localCopies: 2, syncPending: 3 })).toBe('이 버전의 브라우저 보관본 2개가 있습니다 — [비교]로 옮기거나 버린 뒤 신청하세요');
    expect(holdReason({ ...SAVE, syncPending: 3 })).toBe('물리에 반영하지 않은 논리 변경 3건이 있습니다 — [물리에 반영] 뒤 신청하세요(신청 때 막음)');
    expect(holdReason({ ...SAVE, syncPending: null })).toBeNull();
  });
});

describe('머리 버튼 상태 기계', () => {
  it('[BH-model-054][BH-model-525][F-009] 막음 n — 배지 · aria · 제목(목업 493 · 494줄) · 누르면 검증 패널', () => {
    const v = btn({ block: 2 });
    expect([v.label, v.badge, v.action, v.dim, v.primary]).toEqual(['확정 신청', 2, 'check', null, true]);
    expect(v.ariaLabel).toBe('확정 신청 — 신청 전 풀 것 2건, 모델 검증 열기');
    expect(v.title).toBe('신청 전에 풀 것 2건 — 눌러서 모델 검증을 엽니다 · 편집과 저장은 막지 않습니다');
  });
  it('[BH-model-055] 막음 0(또는 규칙 없음 null) — ‘확정 신청’, 누르면 PN-38', () => {
    for (const block of [0, null]) {
      const v = btn({ block });
      expect([v.label, v.badge, v.action, v.ariaLabel, v.title]).toEqual(['확정 신청', null, 'confirm', '확정 신청', '']);
    }
  });
  it('[BH-model-509] 보류 — 흐리게 + 이유, aria ‘지금은 보류’', () => {
    const v = btn({ save: { ...SAVE, localCopies: 1 } });
    expect(v.dim).toBe('이 버전의 브라우저 보관본 1개가 있습니다 — [비교]로 옮기거나 버린 뒤 신청하세요');
    expect(v.ariaLabel).toBe(`확정 신청 (지금은 보류: ${v.dim})`);
    expect(v.title).toBe(v.dim);
  });
  it('[BH-model-494] 엔터티 없음 — 보류보다 먼저 ‘엔터티가 없어 …’', () => {
    const v = btn({ entityCount: 0, save: { ...SAVE, offline: true }, block: 3 });
    expect([v.label, v.badge, v.dim]).toEqual(['확정 신청', null, '엔터티가 없어 확정 신청할 수 없습니다 — 먼저 모델을 등록하세요']);
  });
  it('[BH-model-054] 예시 화면 · 고정 중', () => {
    expect(btn({ demo: true }).dim).toBe('예시 화면에서는 확정 신청할 수 없습니다');
    const fr = btn({ cur: ver({ ver: 4, freeze: { state: 'frozen', seq: 130, at: '2026-12-08T01:00:00.000Z', by: 'tmulti', expiresAt: '2026-12-08T01:10:00.000Z' } }) });
    expect(fr.dim).toBe('확정 신청 처리 중 — 잠시 뒤 결재함에서 확인하세요');
  });
  it('[BH-model-498] 띠가 주 버튼을 가지면 보조 버튼', () => {
    expect(btn({ flowbandPrimary: true }).primary).toBe(false);
  });
  it('[BH-model-058][BH-model-059] 검토 중 — 내 신청이면 [회수], 아니면 숨김', () => {
    const cur = ver({ ver: 4, state: 'review', docId: 'AP-2026-0031' });
    expect(btn({ cur, view: { kind: 'review', ver: 4, docId: 'AP-2026-0031', step: 'da', snapshot: null }, reviewMine: true })).toMatchObject({ label: '회수', action: 'withdraw', primary: false });
    expect(buttonView(base({ cur, view: { kind: 'review', ver: 4, docId: 'AP-2026-0031', step: 'da', snapshot: null }, reviewMine: false })).kind).toBe('hidden');
    expect(buttonView(base({ cur, view: { kind: 'reviewHidden', ver: 4, base: 3, snapshot: null }, reviewMine: null })).kind).toBe('hidden');
  });
  it('[MS-model-4][BH-model-434][TPG6F09-02] 예시 화면 — 내 신청이라도 [회수]는 흐리게 + 이유(누르면 회수 창 · approvalsWithdraw 없음)', () => {
    const cur = ver({ ver: 4, state: 'review', docId: 'AP-2026-0031' });
    expect(btn({ demo: true, cur, view: { kind: 'review', ver: 4, docId: 'AP-2026-0031', step: 'da', snapshot: null }, reviewMine: true })).toMatchObject({
      label: '회수',
      action: 'none',
      dim: '예시 화면에서는 회수할 수 없습니다',
      ariaLabel: '회수 (불가: 예시 화면에서는 회수할 수 없습니다)',
    });
  });
  it('[BH-model-060] 확정본 — [v<n+1> 작업 시작] 주 버튼(D-070 1 — 명시 시작, 흐리지 않음)', () => {
    const v = btn({ cur: ver({ ver: 3, state: 'confirmed', docId: 'AP-2026-0012' }), view: { kind: 'confirmed', ver: 3, docId: 'AP-2026-0012', snapshot: null } });
    expect([v.label, v.action, v.dim, v.primary, v.ver]).toEqual(['v4 작업 시작', 'next', null, true, 3]);
  });
  it('[BH-model-063] 이전 확정본 사본을 보는 중 + 더 새 작업 버전 → [v<n> 작업 버전 열기]', () => {
    const view: SnapView = { kind: 'snap', ver: 3, docId: 'AP-2026-0012', done: true, step: 'done', snapshot: SNAP3, workVer: 4, workState: 'edit', latestDocId: 'AP-2026-0012' };
    const v = btn({ view });
    expect([v.label, v.action, v.href, v.dim]).toEqual(['v4 작업 버전 열기', 'work', `/model?area=${SNAP3.meta.areaId}`, null]);
    // 마지막 확정본 그 문서 · 다음 버전 없음 → [v<n+1> 작업 시작]
    expect(btn({ view: { ...view, workVer: 3, workState: 'confirmed' } }).action).toBe('next');
    // 결재 중 제출 사본 → 숨김
    expect(buttonView(base({ view: { ...view, done: false, step: 'da' } })).kind).toBe('hidden');
  });
  it('[BH-model-006][BH-model-007] 열 수 없음 · 열람 제한 — 숨김', () => {
    for (const view of [{ kind: 'bad', value: 'X' }, { kind: 'hidden', docId: 'X', live: true }, { kind: 'unknown', docId: 'X' }, { kind: 'loading' }] as SnapView[]) expect(buttonView(base({ view })).kind).toBe('hidden');
  });
});

describe('[확정 신청 계속] · 제출 직전 검사', () => {
  it('[BH-model-346][BH-model-347][BH-model-453][F-009] 이유 순서 · 문구 · 숨김', () => {
    const g = (o: Partial<Parameters<typeof checkGoView>[0]>) => checkGoView({ access: { state: 'show' }, block: 0, hold: null, state: 'edit', demo: false, ...o });
    expect(g({ block: 2 })).toEqual({ hidden: false, label: '확정 신청 계속 (막음 2건)', why: '막음 2건이 남아 있습니다 — 모두 풀면 신청할 수 있습니다' });
    expect(g({})).toEqual({ hidden: false, label: '확정 신청 계속', why: '' });
    expect(g({ block: null })).toEqual({ hidden: false, label: '확정 신청 계속', why: '' });
    expect(g({ hold: '보류 이유' }).why).toBe('보류 이유');
    expect(g({ state: 'review' }).why).toBe('검토 중이라 다시 신청할 수 없습니다');
    expect(g({ state: 'confirmed' }).why).toBe('확정본입니다 — 다음 작업 버전에서 신청합니다');
    expect(g({ demo: true }).why).toBe('예시 화면에서는 확정 신청할 수 없습니다');
    expect(g({ access: { state: 'dim', reason: '담당 시스템이 아니라 확정 신청할 수 없습니다' } }).why).toBe('담당 시스템이 아니라 확정 신청할 수 없습니다');
    expect(g({ access: { state: 'hidden' } }).hidden).toBe(true);
  });
  it('[PN-38][BH-model-359][BH-model-362][BH-model-509] 보류 → 막음 → 권한 순서', () => {
    const ok = { state: 'show' } as const;
    expect(preSubmit({ hold: 'H', block: 2, access: { state: 'hidden' } })).toEqual({ ok: false, text: '확정 신청을 보류했습니다 — H', open: null });
    expect(preSubmit({ hold: null, block: 2, access: { state: 'hidden' } })).toEqual({ ok: false, text: '제출 직전 재검사: 막음 2건 — 확정 신청할 수 없습니다. 모델 검증에서 확인하세요', open: 'check' });
    expect(preSubmit({ hold: null, block: 0, access: { state: 'hidden' } })).toEqual({ ok: false, text: '확정 신청 권한이 없습니다 — 담당 시스템의 모델러만 신청합니다', open: null });
    expect(preSubmit({ hold: null, block: null, access: ok })).toEqual({ ok: true });
  });
});

describe('신청 · 회수 결과', () => {
  const fail = (status: number, code: string, message: string, detail?: unknown) => ({ ok: false as const, status, error: { code, message, ...(detail === undefined ? {} : { detail }) } as never });
  it('[BH-model-357][PN-38] 201 — 알림 문구', () => {
    expect(submitOutcome({ ok: true, status: 201, data: { docId: 'AP-2026-0031', snapshotId: uuid(1), snapshotHash: hash('7'), frozenSeq: 128 } })).toEqual({
      kind: 'ok',
      docId: 'AP-2026-0031',
      text: '확정 신청 AP-2026-0031 — 1단계 담당에게 알렸습니다. 결재가 끝날 때까지 이 업무 영역은 조회 전용입니다',
    });
  });
  it('[BH-model-358][BH-model-359][BH-model-360][BH-model-362] 409 · 422 · 403 문구 · 다음 행동', () => {
    expect(submitOutcome(fail(409, 'CONFLICT_DUPLICATE', 'x', { docId: 'AP-2026-0020' }))).toMatchObject({ text: '이미 진행 중인 확정 신청 AP-2026-0020이 있습니다', refetch: true, settled: true });
    expect(submitOutcome(fail(409, 'CONFLICT_DUPLICATE', 'x', { reason: 'idempotency_key_reused' }))).toMatchObject({ text: '확정 신청하지 않았습니다. 같은 요청 키가 다른 내용에 쓰였습니다. 다시 신청하세요', settled: true });
    expect(submitOutcome(fail(409, 'CONFLICT_DUPLICATE', 'x'))).toMatchObject({ text: '이미 진행 중인 확정 신청이 있습니다' });
    const items = [{ grp: 'name', code: 'DUP-PHYS', lvl: 'block', e: 'e1', en: '사원', ai: 'a12', a: '부서번호', msg: 'm' }];
    expect(submitOutcome(fail(422, 'VALIDATION_MODEL_CHECK', 'x', { block: 1, warn: 0, items }))).toEqual({ kind: 'toast', text: '제출 직전 재검사: 막음 1건 — 확정 신청할 수 없습니다. 모델 검증에서 확인하세요', action: 'check', items, refetch: false, settled: true });
    expect(submitOutcome(fail(409, 'CONFLICT_STALE_REVISION', 'x', { frozenSeq: 131 }))).toMatchObject({ text: '다른 탭에서 이 버전이 더 최근에 저장됐습니다 — 이 탭의 내용으로는 확정 신청하지 않았습니다. 새로고침해서 최신 내용을 확인하세요', action: 'reload' });
    expect(submitOutcome(fail(409, 'CONFLICT_FROZEN', '확정 신청하지 않았습니다. 이 버전의 다른 확정 신청이 처리 중입니다. 잠시 뒤 결재함에서 확인하세요'))).toMatchObject({ text: '확정 신청하지 않았습니다. 이 버전의 다른 확정 신청이 처리 중입니다. 잠시 뒤 결재함에서 확인하세요', refetch: true });
    expect(submitOutcome(fail(409, 'CONFLICT_STATE', '확정 신청하지 않았습니다. 그사이 상태가 바뀌었습니다. 최신 상태로 다시 불러온 뒤 다시 하세요', { state: 'review' }))).toMatchObject({ refetch: true, text: '확정 신청하지 않았습니다. 그사이 상태가 바뀌었습니다. 최신 상태로 다시 불러온 뒤 다시 하세요' });
    expect(submitOutcome(fail(403, 'FORBIDDEN_SCOPE', 'x'))).toMatchObject({ text: '확정 신청 권한이 없습니다 — 담당 시스템의 모델러만 신청합니다' });
    expect(submitOutcome(fail(403, 'FORBIDDEN_STALE_PERMISSION', 'x'))).toMatchObject({ text: formatMessage('error.permission.changed'), refetch: true });
  });
  it('[BH-model-358] 서버가 검토 중(not_edit · review)으로 거절 — 같은 버전의 진행 중 신청으로 본다 · 문구 ‘이미 진행 중인 확정 신청 <문서>이 있습니다’', () => {
    const r = fail(409, 'CONFLICT_STATE', '확정 신청하지 않았습니다. 그사이 상태가 바뀌었습니다. 최신 상태로 다시 불러온 뒤 다시 하세요', { reason: 'not_edit', state: 'review' });
    expect(reviewDupOf(r)).toBe(true);
    expect(reviewDupOf(fail(409, 'CONFLICT_STATE', 'x', { reason: 'not_edit', state: 'confirmed' }))).toBe(false);
    expect(reviewDupOf(fail(409, 'CONFLICT_STATE', 'x', { gaps: ['DA 승인'] }))).toBe(false);
    expect(reviewDupOf(fail(409, 'CONFLICT_FROZEN', 'x', { reason: 'frozen_other_key' }))).toBe(false);
    expect(dupText('REQ-2026-0001')).toBe('이미 진행 중인 확정 신청 REQ-2026-0001이 있습니다');
    expect(dupText(null)).toBe('이미 진행 중인 확정 신청이 있습니다');
  });
  it('[F-318] 네트워크 · 5xx — 결과 모름(같은 키 재사용), 4xx는 확정', () => {
    const n = submitOutcome(fail(0, 'SERVER_INTERNAL', 'x', { reason: 'network' }));
    expect(n).toMatchObject({ settled: false });
    expect(n.kind === 'toast' && n.text.startsWith('확정 신청하지 않았습니다. ')).toBe(true);
    expect(submitOutcome(fail(503, 'SERVER_UNAVAILABLE', 'x'))).toMatchObject({ settled: false });
    expect(submitOutcome(fail(400, 'VALIDATION_REQUIRED_INPUT', '확정 신청하지 않았습니다. 사유가 비었습니다. 사유를 입력하세요'))).toMatchObject({ settled: true, text: '확정 신청하지 않았습니다. 사유가 비었습니다. 사유를 입력하세요' });
  });
  it('[BH-model-367][BH-model-368] 회수 결과', () => {
    expect(withdrawOutcome({ ok: true, status: 202 }, 'AP-2026-0031')).toEqual({ ok: true, text: 'AP-2026-0031 확정 신청을 회수했습니다 — 다시 편집할 수 있습니다' });
    for (const [s, c] of [[409, 'CONFLICT_STATE'], [404, 'NOT_FOUND'], [403, 'FORBIDDEN']] as const) expect(withdrawOutcome({ ok: false, status: s, error: { code: c, message: 'x' } }, 'A')).toEqual({ ok: false, text: '회수할 수 있는 신청이 아닙니다 — 상태가 바뀌었을 수 있습니다' });
    expect(withdrawOutcome({ ok: false, status: 403, error: { code: 'FORBIDDEN_STALE_PERMISSION', message: 'x' } }, 'A').text).toBe(formatMessage('error.permission.changed'));
    expect(withdrawOutcome({ ok: false, status: 0, error: { code: 'SERVER_INTERNAL', message: 'x' } }, 'A').text.startsWith('회수하지 않았습니다. ')).toBe(true);
  });
  it('[BH-model-359] 422 항목 꺼내기 · 막음/경고 수', () => {
    const items = [
      { grp: 'std', code: 'attrStd', lvl: 'block', e: 'e1', en: '사원', ai: 'a1', a: '이름', msg: 'm' },
      { grp: 'name', code: 'descShort', lvl: 'warn', e: 'e1', en: '사원', ai: null, a: null, msg: 'm' },
    ] as const;
    expect(checkItemsOf({ code: 'VALIDATION_MODEL_CHECK', message: 'x', detail: { block: 1, warn: 1, items } } as never)).toEqual(items);
    expect(checkItemsOf({ code: 'VALIDATION_MODEL_CHECK', message: 'x' } as never)).toEqual([]);
    expect(checkItemsOf({ code: 'NOT_FOUND', message: 'x' } as never)).toBeNull();
    expect(checkCounts(items as never)).toEqual({ block: 1, warn: 1 });
  });
});

describe('사본 배지 · 잠금 띠(목업 2821 ~ 2860줄)', () => {
  it('[BH-model-004] 제출 사본 · 확정본 — 배지 · 띠 · 작업 버전 다름', () => {
    const v: SnapView = { kind: 'snap', ver: 3, docId: 'AP-2026-0012', done: true, step: 'done', snapshot: SNAP3, workVer: 4, workState: 'edit', latestDocId: 'AP-2026-0012' };
    expect(snapBadge(v)).toBe('v3 확정본');
    expect(snapBanner(v)).toEqual({ tone: 'info', head: 'AP-2026-0012 · v3 확정본', text: ' — 신청 시점에 저장된 사본 그대로 조회 전용으로 보여 줍니다. 지금 작업 버전은 v4입니다.', link: { label: '결재 보기', to: '/approvals?doc=AP-2026-0012' } });
    const r: SnapView = { ...v, ver: 4, docId: 'AP-2026-0031', done: false, step: 'da' };
    expect(snapBadge(r)).toBe('v4 제출 사본');
    expect(snapBanner(r)?.head).toBe('AP-2026-0031 · v4 제출 사본 (DA 승인)');
    expect(snapBanner(r)?.text).toBe(' — 신청 시점에 저장된 사본 그대로 조회 전용으로 보여 줍니다.');
  });
  it('[BH-model-006] 열 수 없음 — 위험 띠 + [결재함]', () => {
    const v: SnapView = { kind: 'bad', value: 'REQ-0000' };
    expect(snapBadge(v)).toBe('열 수 없음');
    expect(snapBanner(v)).toEqual({ tone: 'danger', head: 'REQ-0000', text: ' — 이 업무 영역의 모델 확정 문서가 아니거나, 없거나 볼 수 없는 문서입니다. 작업본을 대신 보여 주지 않습니다.', link: { label: '결재함', to: '/approvals' } });
  });
  it('[BH-model-007] 열람 제한 — 결재 중 · 반려/회수 문구, 링크 없음', () => {
    expect(snapBadge({ kind: 'hidden', docId: 'AP-1', live: true })).toBe('열람 제한');
    expect(snapBanner({ kind: 'hidden', docId: 'AP-1', live: true })).toEqual({ tone: 'info', head: 'AP-1', text: '는 결재 중입니다 — 결재 중인 제출본은 신청자와 결재 담당자만 볼 수 있습니다.', link: null });
    expect(snapBanner({ kind: 'hidden', docId: 'AP-1', live: false })?.text).toBe('는 볼 수 없는 제출본입니다 — 신청자 · 결재선 · 열람 권한이 있는 사람만 볼 수 있습니다.');
  });
  it('[BH-model-008][BH-model-499] 검토 중 남이 열기 — 마지막 확정본 / 없으면 열람 제한', () => {
    expect(snapBadge({ kind: 'reviewHidden', ver: 4, base: 3, snapshot: SNAP3 })).toBe('v3 확정본');
    expect(snapBanner({ kind: 'reviewHidden', ver: 4, base: 3, snapshot: SNAP3 })).toEqual({ tone: 'info', head: 'v4는 결재 중', text: '이라 신청자와 결재 담당자만 볼 수 있습니다. 마지막 확정본 v3을 조회 전용으로 보여 줍니다.', link: null });
    expect(snapBadge({ kind: 'reviewHidden', ver: 1, base: null, snapshot: null })).toBe('열람 제한');
    expect(snapBanner({ kind: 'reviewHidden', ver: 1, base: null, snapshot: null })?.text).toBe('이라 신청자와 결재 담당자만 볼 수 있습니다. 아직 확정본이 없어 보여 줄 내용이 없습니다.');
  });
  it('[F-614] 확정본 없을 때 띠 · 결재 중 배지 — 목업 model.html 2831 · app.js 711 문구 그대로', () => {
    // ④ 목업 2831: josa('v' + VER, '은/는') — 목업 josa(app.js 118)는 한글이 아닌 끝 글자를 받침 없음으로 본다
    expect(snapBanner({ kind: 'reviewHidden', ver: 1, base: null, snapshot: null })).toEqual({ tone: 'info', head: 'v1는 결재 중', text: '이라 신청자와 결재 담당자만 볼 수 있습니다. 아직 확정본이 없어 보여 줄 내용이 없습니다.', link: null });
    // ② 목업 2842 · app.js 711: `v${VER} · ${workLabel(AREA).t}` = ‘검토 중(결재 단계)’
    expect(snapBadge({ kind: 'review', ver: 2, docId: 'AP-2026-0031', step: 'da', snapshot: null })).toBe('v2 · 검토 중(DA 승인)');
    expect(snapBadge({ kind: 'review', ver: 2, docId: 'AP-2026-0031', step: 'biz', snapshot: null })).toBe('v2 · 검토 중(업무 검토)');
    expect(snapBadge({ kind: 'review', ver: 2, docId: null, step: null, snapshot: null })).toBe('v2 · 검토 중');
  });
  it('[BH-model-123][BH-model-124] 검토 중 · 확정본 띠', () => {
    expect(snapBadge({ kind: 'review', ver: 4, docId: 'AP-2026-0031', step: 'da', snapshot: null })).toBe('v4 · 검토 중(DA 승인)');
    expect(snapBanner({ kind: 'review', ver: 4, docId: 'AP-2026-0031', step: 'da', snapshot: null })).toEqual({ tone: 'info', head: '검토 중 · AP-2026-0031', text: ' (DA 승인) — 확정 신청으로 이 업무 영역은 모든 접속자에게 조회 전용입니다.', link: { label: '결재 보기', to: '/approvals?doc=AP-2026-0031' } });
    expect(snapBadge({ kind: 'confirmed', ver: 3, docId: 'AP-2026-0012', snapshot: null })).toBe('확정 v3');
    expect(snapBanner({ kind: 'confirmed', ver: 3, docId: 'AP-2026-0012', snapshot: null })).toEqual({ tone: 'info', head: 'v3 확정본 · AP-2026-0012', text: ' — 확정된 모델은 고칠 수 없습니다. 이어서 작업하려면 다음 작업 버전을 여세요.', link: { label: '결재 이력', to: '/approvals?doc=AP-2026-0012' } });
    expect(snapBadge({ kind: 'work' })).toBeNull();
    expect(snapBanner({ kind: 'work' })).toBeNull();
    expect(snapBanner({ kind: 'loading' })).toBeNull();
  });
});

describe('보낼 대상 고정(TP2603-02)', () => {
  const host = { areaId: 'A1', ver: 4, save: SAVE };
  it('[TP2603-02][PN-38] 경로 · expectedRev · expectedSeq는 같은 작업 버전에서 — 아니면 보내지 않음', () => {
    expect(submitTarget(host, ver({ ver: 4, rev: 3 }))).toEqual({ ok: true, areaId: 'A1', ver: 4, expectedRev: 3, expectedSeq: 128 });
    const stale = { ok: false, text: '작업 버전이 바뀌었습니다 — 최신 상태를 다시 불러온 뒤 신청하세요' };
    expect(submitTarget({ ...host, ver: 5 }, ver({ ver: 4 }))).toEqual(stale);
    expect(submitTarget(host, ver({ ver: 4, state: 'review' }))).toEqual(stale);
    expect(submitTarget(host, null)).toEqual(stale);
  });
});
