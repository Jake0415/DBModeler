import { describe, expect, it } from 'vitest';
import {
  DEFAULT_NOTIFY_PREFS, NOTIFY_CHIPS, NOTIFY_KINDS, NOTIFY_LIMITS, NOTIFY_PREF_SPECS, NOTIFY_TOPICS, OUTBOX_TOPICS, SSE_BYE, SSE_CHANGED, SSE_DICT_ID, SSE_EVENTS,
  apprResultText, SSE_REFETCH, apprTurnText, checkNotifyPrefsBody, checkNotifyReadBody, decodeNotifySignal, encodeNotifySignal, isNotifyHref, jobDoneText, notifyChipKinds,
  notifyEventKey, notifyOutbox, parseNotifyPayload, restoreAllText, wantsAppNotify, workDoneText,
} from '../src/index.js';

// T-P3-701 알림 계약 — 종류 · 설정 · 문구 · outbox 본문 · SSE 상수. 기준: 목업 assets/app.js 2588 ~ 2608 · 3693 ~ 3709, mypage.html 70 ~ 75 · 167 ~ 168, approvals.html 862 ~ 944, model.html 363 · 2609.
const AREA = '0b9d6a52-1f6e-4a3e-8f1a-2f5f5d9b7c10';
const CB = '7c1d6a52-1f6e-4a3e-8f1a-2f5f5d9b7c11';

describe('알림 종류 · 칩 · 설정', () => {
  it('[MD-27] 설정 항목 = 목업 NOTIFY_KINDS 6개 글자 그대로 — 결재 요청은 앱 · 메일 필수, 메일 선택은 내 신청 결과만', () => {
    expect(NOTIFY_PREF_SPECS).toEqual([
      { kind: 'appr', label: '결재 요청 (내 차례)', app: 'must', mail: 'must' },
      { kind: 'res', label: '내 신청 결과 (승인·반려·회수)', app: 'opt', mail: 'opt' },
      { kind: 'cc', label: '참조', app: 'opt', mail: 'none' },
      { kind: 'cand', label: '후보 등록·처리 결과', app: 'opt', mail: 'none' },
      { kind: 'job', label: '긴 작업 완료 (엑셀 검증·산출물)', app: 'opt', mail: 'none' },
      { kind: 'rev', label: '표준 재검토 가능 · 공동 편집 충돌', app: 'opt', mail: 'none' },
    ]);
    expect(NOTIFY_KINDS).toEqual(['appr', 'res', 'cc', 'cand', 'job', 'rev', 'dict', 'sys']);
  });

  it('칩 6개 — ‘결재’는 결재 결과(res)를 포함하고 전체는 거르지 않는다', () => {
    expect(NOTIFY_CHIPS.map((c) => c.label)).toEqual(['전체', '결재', '후보', '작업', '참조', '공지']);
    expect(notifyChipKinds('all')).toBeNull();
    expect(notifyChipKinds('appr')).toEqual(['appr', 'res']);
    for (const c of ['cand', 'job', 'cc', 'sys'] as const) expect(notifyChipKinds(c)).toEqual([c]);
  });

  it('[MD-27] 앱 알림을 끈 종류는 받지 않는다 — 기본은 모두 받음, 필수(appr) · 설정에 없는 종류(sys · dict)는 끌 수 없다', () => {
    for (const k of NOTIFY_KINDS) expect(wantsAppNotify(DEFAULT_NOTIFY_PREFS, k), k).toBe(true);
    expect(wantsAppNotify(null, 'cc')).toBe(true);
    const off = { appOff: ['cc', 'appr', 'sys', 'dict'] as never, mailOff: [] };
    expect(wantsAppNotify(off, 'cc')).toBe(false);
    for (const k of ['appr', 'sys', 'dict', 'res'] as const) expect(wantsAppNotify(off, k), k).toBe(true);
  });

  it('[MD-27] 설정 저장 본문 — 끌 수 있는 종류만 · 중복 없이 · 모르는 칸은 거부', () => {
    expect(checkNotifyPrefsBody({ appOff: ['rev', 'cc'], mailOff: ['res'] })).toEqual({ ok: true, value: { appOff: ['cc', 'rev'], mailOff: ['res'] } });
    expect(checkNotifyPrefsBody({ appOff: [], mailOff: [] })).toEqual({ ok: true, value: DEFAULT_NOTIFY_PREFS });
    for (const [b, field] of [
      [{ appOff: ['appr'], mailOff: [] }, 'appOff'], [{ appOff: ['sys'], mailOff: [] }, 'appOff'], [{ appOff: ['cc', 'cc'], mailOff: [] }, 'appOff'], [{ mailOff: [] }, 'appOff'],
      [{ appOff: [], mailOff: ['appr'] }, 'mailOff'], [{ appOff: [], mailOff: ['cc'] }, 'mailOff'], [{ appOff: [], mailOff: 'res' }, 'mailOff'],
      [{ appOff: [], mailOff: [], userId: 'x' }, 'userId'], [null, 'body'], [[], 'body'],
    ] as const) expect(checkNotifyPrefsBody(b), JSON.stringify(b)).toEqual({ ok: false, field });
  });

  it('읽음 본문 — ids 또는 all 하나만', () => {
    expect(checkNotifyReadBody({ ids: ['3', '12'] })).toEqual({ ok: true, value: { ids: ['3', '12'] } });
    expect(checkNotifyReadBody({ all: true, upTo: '99' })).toEqual({ ok: true, value: { all: true, upTo: '99' } });
    for (const b of [{}, { ids: [] }, { ids: ['0'] }, { ids: ['1x'] }, { ids: [1] }, { ids: Array.from({ length: NOTIFY_LIMITS.readIds + 1 }, (_, i) => String(i + 1)) },
      { all: true }, { all: false, upTo: '1' }, { all: true, upTo: '9', ids: ['1'] }, { ids: ['99999999999999999999'] }, null]) expect(checkNotifyReadBody(b).ok, JSON.stringify(b)).toBe(false);
  });

  it('주소는 앱 안 경로만(바깥 사이트 · 스크립트 거부)', () => {
    for (const h of ['/approvals?doc=REQ-1', '/mypage#notify']) expect(isNotifyHref(h), h).toBe(true);
    for (const h of ['//evil.test', '/\\evil.test', 'https://evil.test', 'javascript:alert(1)', '', 'approvals', `/${'a'.repeat(500)}`, '/a\nb']) expect(isNotifyHref(h), h).toBe(false);
  });
});

describe('문구(목업 글자 그대로)', () => {
  const D = { id: 'REQ-2026-0011', title: '고객 도메인 3건' };
  it('[MD-27] 결재 차례 — DA · 업무 검토 · 최종', () => {
    expect(apprTurnText({ ...D, type: 'model' }, 'da', '박설계')).toEqual({ title: 'REQ-2026-0011 모델 확정 — DA 승인 차례', body: '박설계 · 고객 도메인 3건', href: '/approvals?doc=REQ-2026-0011' });
    expect(apprTurnText({ ...D, type: 'dict' }, 'da', '박설계').title).toBe('REQ-2026-0011 사전 신청 — DA 승인 차례');
    expect(apprTurnText({ ...D, type: 'model' }, 'biz', '박설계')).toMatchObject({ title: 'REQ-2026-0011. 업무 검토 차례', body: '고객 도메인 3건' });
    expect(apprTurnText({ ...D, type: 'dict' }, 'final', '박설계').title).toBe('REQ-2026-0011. 최종 승인 차례');
  });

  it('[MD-27] 내 신청 결과 — 단계 승인 · 끝남 · 반려 · 항목 반려 · 의견', () => {
    const t = (r: Parameters<typeof apprResultText>[1]) => apprResultText({ ...D, type: 'dict' }, r);
    expect(t({ act: 'approve', from: 'da', to: 'biz' }).title).toBe('REQ-2026-0011 DA 승인됨. 업무 검토 대기');
    expect(t({ act: 'approve', from: 'da', to: 'final' }).title).toBe('REQ-2026-0011 DA 승인됨. 최종 승인 대기');
    expect(t({ act: 'approve', from: 'biz', to: 'final' }).title).toBe('REQ-2026-0011 업무 담당자 승인됨. 최종 승인 대기');
    expect(apprResultText({ ...D, type: 'model' }, { act: 'approve', from: 'final', to: 'done', modelVer: 3 })).toEqual({ title: 'REQ-2026-0011 최종 승인. v3 확정본', body: D.title, href: '/approvals?box=mine&doc=REQ-2026-0011' });
    expect(t({ act: 'approve', from: 'final', to: 'done', applied: 5, rejected: 2, batch: true })).toMatchObject({ title: 'REQ-2026-0011 반영됨 — 반영 5 · 반려 2(바구니로 돌아감)', body: '고객 도메인 3건 · 엑셀 원본을 반영본으로 맞추세요' });
    expect(t({ act: 'approve', from: 'final', to: 'done', applied: 5, rejected: 0 }).title).toBe('REQ-2026-0011 반영됨 — 반영 5');
    expect(t({ act: 'reject', from: 'da', to: 'rejected', why: '약어 중복' })).toMatchObject({ title: 'REQ-2026-0011 반려됨. 보완 필요', body: '약어 중복' });
    expect(t({ act: 'reject_items', from: 'da', to: 'da', items: [{ name: '고객', why: '중복' }, { name: '주문', why: '약어' }] }))
      .toEqual({ title: 'REQ-2026-0011 항목 2건이 반려되어 바구니로 돌아갔습니다', body: '고객: 중복 · 주문: 약어', href: '/dictionary?basket=1' });
    expect(t({ act: 'comment', from: 'da', to: 'da', byName: '김디에이', text: '가'.repeat(80) })).toMatchObject({ title: 'REQ-2026-0011에 의견이 달렸습니다', body: `김디에이 · ${'가'.repeat(60)}` });
    expect(t({ act: 'undo', from: 'rejected', to: 'da' }).title).toBe('REQ-2026-0011 실행 취소. DA 승인 대기');
  });

  it('[BH-model-531] 작업 완료 참조 — ‘{영역} v{n} 작업 완료 — 확정 신청 전’', () => {
    expect(workDoneText({ areaId: AREA, areaName: '리스크', ver: 2, byName: '박설계', bad: 3, block: 1 })).toEqual({ title: '리스크 v2 작업 완료 — 확정 신청 전', body: '박설계 · 미준수 3 · 막는 항목 1', href: `/model?area=${AREA}` });
    expect(workDoneText({ areaId: AREA, areaName: '리스크', ver: 2, byName: '박설계' }).body).toBe('박설계');
  });

  it('[BH-model-522] 전체 되돌리기 — ‘<모델> v<n> — 작업본 전체 되돌리기’', () => {
    expect(restoreAllText({ areaId: AREA, areaName: '리스크', ver: 2, byName: '박설계', label: '어제 18:00', applied: 7 })).toEqual({
      title: '리스크 v2 — 작업본 전체 되돌리기',
      body: '박설계 · ‘어제 18:00’ 시점으로 7개 항목을 되돌렸습니다. 내 편집이 바뀌었는지 확인하세요(되돌리기 직전 상태는 작업본 기록에 있습니다)',
      href: `/model?area=${AREA}`,
    });
  });

  it('일괄 처리 완료 — 엑셀 검증 · 정의서 읽기 · 산출물, 실패는 실패로', () => {
    expect(jobDoneText({ job: 'dict_batch', id: CB, by: 'tmod', ok: true, name: '용어_1차.xlsx', counts: { new: 112, chg: 4, conflict: 0, err: 4 } })).toEqual({ title: '엑셀 검증 완료 — 용어_1차.xlsx', body: '신규 112 · 변경 4 · 오류 4', href: `/uploads?b=${CB}` });
    expect(jobDoneText({ job: 'common_batch', id: CB, by: 'tda', ok: true, name: '공통표준.xlsx' })).toEqual({ title: '공통표준 새 판 비교 완료 — 공통표준.xlsx', body: '', href: '/std-common' });
    expect(parseNotifyPayload('job.done', { job: 'common_batch', id: CB, by: 'tda', ok: true, name: '공통표준.xlsx', run: 1 })).not.toBeNull();
    expect(jobDoneText({ job: 'model_def', id: CB, by: 'tmod', ok: true, name: '정의서.xlsx' })).toMatchObject({ title: '엑셀 정의서 읽기 완료 — 정의서.xlsx', href: `/import-excel` });
    expect(jobDoneText({ job: 'export', id: CB, by: 'tmod', ok: false, name: 'ERD.pdf', error: '시간 초과' })).toEqual({ title: '산출물 만들기 실패 — ERD.pdf', body: '시간 초과', href: '/outputs' });
  });

  it('긴 제목 · 본문은 칸 길이에서 자른다(알림 저장이 실패하지 않게)', () => {
    const t = apprTurnText({ id: 'REQ-1', title: '가'.repeat(3000), type: 'dict' }, 'da', '나');
    expect(t.body.length).toBeLessThanOrEqual(NOTIFY_LIMITS.body);
    expect(jobDoneText({ job: 'export', id: CB, by: 'x', ok: true, name: '나'.repeat(900) }).title.length).toBeLessThanOrEqual(NOTIFY_LIMITS.title);
  });
});

describe('outbox 토픽 · 본문 · 중복 막기 키', () => {
  it('[MD-27] 알림 토픽 다섯은 모두 outbox 토픽이다 — model.lib_changed는 404가 발행 · 처리기와 함께 켰다(TP5402-01)', () => {
    expect(NOTIFY_TOPICS).toEqual(['appr.notify', 'model.work', 'model.restore_all', 'job.done', 'model.lib_changed']);
    for (const t of NOTIFY_TOPICS) expect(OUTBOX_TOPICS).toContain(t);
  });

  it('[RP-R03] model.lib_changed — 업무 키 lib:<원본>:<판> · 본문 읽기(사용처 없으면 null)', () => {
    const p = { srcAreaId: AREA, ver: 3, by: 'tmod', targets: [{ areaId: CB, entityIds: ['e1', 'e2'] }] };
    expect(notifyOutbox('model.lib_changed', p)).toEqual({ bizKey: `lib:${AREA}:3`, topic: 'model.lib_changed', payload: p });
    expect(parseNotifyPayload('model.lib_changed', p)).toEqual(p);
    for (const x of [{ srcAreaId: 'x' }, { ver: 0 }, { by: '' }, { targets: [] }, { targets: [{ areaId: CB, entityIds: [] }] }, { targets: [{ areaId: 'x', entityIds: ['e'] }] }]) {
      expect(parseNotifyPayload('model.lib_changed', { ...p, ...x }), JSON.stringify(x)).toBeNull();
    }
  });

  it('업무 키 — 같은 일은 같은 키 · 다른 일은 다른 키', () => {
    const w = { areaId: AREA, ver: 2, rev: 3, st: 'done', by: 'tmod', cause: 'set' } as const;
    expect(notifyOutbox('model.work', w)).toEqual({ bizKey: `work:${AREA}:2:3`, topic: 'model.work', payload: w });
    expect(notifyOutbox('model.work', { ...w, rev: 4 }).bizKey).not.toBe(notifyOutbox('model.work', w).bizKey);
    expect(notifyOutbox('model.restore_all', { areaId: AREA, ver: 2, changeBatchId: CB, by: 'tmod', label: '어제', applied: 1, editors: [] }).bizKey).toBe(`restore-all:${CB}`);
    const j = { job: 'export', id: CB, by: 'tmod', ok: true, name: 'a.pdf', run: 1 } as const;
    expect(notifyOutbox('job.done', j).bizKey).toBe(`job:export:${CB}:1`);
    expect(notifyEventKey(`work:${AREA}:2:3`, 'cc')).toBe(`work:${AREA}:2:3#cc`);
  });

  it('본문 읽기 — 맞으면 값, 틀리면 null(받는 쪽이 실패 목록으로)', () => {
    const w = { areaId: AREA, ver: 2, rev: 3, st: 'done', by: 'tmod', cause: 'set', bad: 1, block: 0 };
    expect(parseNotifyPayload('model.work', w)).toEqual(w);
    for (const x of [{ st: 'todo' }, { ver: 0 }, { areaId: 'x' }, { by: '' }, { cause: 'x' }, { rev: 1.5 }, { bad: -1 }]) expect(parseNotifyPayload('model.work', { ...w, ...x }), JSON.stringify(x)).toBeNull();
    const r = { areaId: AREA, ver: 2, changeBatchId: CB, by: 'tmod', label: '어제', applied: 7, editors: ['tmodin'] };
    expect(parseNotifyPayload('model.restore_all', { ...r, editors: [] })).not.toBeNull(); // 접속한 다른 사람이 없음
    expect(parseNotifyPayload('model.restore_all', r)).toEqual(r);
    for (const x of [{ changeBatchId: '' }, { applied: 0 }, { label: 3 }, { editors: undefined }, { editors: 'tmod' }, { editors: [''] }, { editors: [1] }]) expect(parseNotifyPayload('model.restore_all', { ...r, ...x })).toBeNull();
    const j = { job: 'dict_batch', id: CB, by: 'tmod', ok: true, name: 'a.xlsx', run: 1, counts: { new: 1 } };
    expect(parseNotifyPayload('job.done', j)).toEqual(j);
    for (const x of [{ job: 'x' }, { ok: 'y' }, { run: 0 }, { counts: { new: 'x' } }, { counts: [] }, { error: 1 }]) expect(parseNotifyPayload('job.done', { ...j, ...x })).toBeNull();
    // appr.notify는 기존 BE 본문 그대로(칸 추가 없음)
    const a = { docId: 'REQ-1', act: 'approve', from: 'da', to: 'final', rev: 2, req: 'tmod', items: ['k1'], recipients: ['tbiz'] };
    expect(parseNotifyPayload('appr.notify', a)).toEqual(a);
    expect(parseNotifyPayload('appr.notify', { docId: 'REQ-1', act: 'submit', from: null, to: 'da', rev: 1, req: 'tmod' })).not.toBeNull();
    for (const x of [{ act: 'nope' }, { to: 'x' }, { rev: 0 }, { docId: '' }, { req: null }]) expect(parseNotifyPayload('appr.notify', { ...a, ...x })).toBeNull();
    expect(parseNotifyPayload('job.done', null)).toBeNull();
  });
});

describe('SSE 상수', () => {
  it('[ARCH-13.6] 이벤트 이름 · 끊는 이유 — 세션이 끝난 이유는 다시 붙지 않고, 서버 종료만 다시 붙는다', () => {
    expect(SSE_EVENTS).toEqual(['ready', 'notification', 'read', 'changed', 'bye']);
    expect(SSE_BYE).toEqual({ SESSION_REVOKED: { reconnect: false }, SESSION_EXPIRED: { reconnect: false }, AUTH_REQUIRED: { reconnect: false }, TOO_MANY: { reconnect: false }, SHUTDOWN: { reconnect: true } });
  });

  it('[ARCH-13.6] 다시 붙으면 다시 읽을 것 — 알림 목록과 changed 대상 모두(TP3701-05)', () => {
    expect(SSE_REFETCH).toEqual(['notifications', 'approvals', 'work', 'model', 'dict']);
    for (const w of SSE_CHANGED) expect(SSE_REFETCH).toContain(w);
  });

  it('[F-1159] changed.what에 사전(dict)을 더했다 — 기존 값 · 순서는 그대로, 사전은 식별자 없는 고정 id(무엇이 바뀌었는지 싣지 않음)', () => {
    expect(SSE_CHANGED).toEqual(['approvals', 'work', 'model', 'dict']);
    expect(SSE_DICT_ID).toBe('*');
  });

  it('프로세스 사이 신호(LISTEN/NOTIFY) — 받는 사람과 알림 id만, 틀린 글자는 null', () => {
    expect(decodeNotifySignal(encodeNotifySignal({ userId: 'tmod', id: '12' }))).toEqual({ userId: 'tmod', id: '12' });
    for (const s of ['', '{', '[]', '{"userId":"x"}', '{"userId":"","id":"1"}', '{"userId":"x","id":"a"}']) expect(decodeNotifySignal(s), s).toBeNull();
  });
});
