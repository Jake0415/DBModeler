import { describe, expect, it } from 'vitest';
import {
  APPR_GAP_STEP_NAME, HOME_ACCOUNT_DUE_DAYS, HOME_TOP, ROLE_CHANGE_ADMIN_DENY, ROLE_CHANGE_REJECT_AUDIT_ACT, USER_AUTH_AUDIT_ACT, USER_AUTH_CHANGE_TEXT,
  USER_DELETE_AUDIT_ACT, USER_DELETE_HISTORY_KINDS, USER_DELETE_LAST_ADMIN, USER_STOP_WHY_MAX, apprActLabel, apprGapText, candReviewBlindText, candReviewText,
  dictBatchOverlapRows, dictBatchOverlapToast, homeAccountDue, homeAreaNext, homeBottleneck, homeLinkWaitText, USER_DELETE_RESTRICT_FKS, isUserDeleteAuditAct, opsGoalBadFields, opsGoalSaveBlocked,
  parseUserAuthChange, parseUserDelete, riskyWhyNeeded, roleChangeDoneTitle, roleChangeRejectToast, roleChangeRejectedTitle, stoppedSysNote, userAuthAuditRow,
  userAuthChangeDeny, userDeleteAuditRow, userDeleteBlocked, userDeleteConfirmText, userDeleteHint, userDeletedToast, userHasHistory, userHistoryParts, userStopNote, userSysTag,
} from '../src/index.js';

/**
 * T-P5-001 P4 넘어온 계약 묶음 — domain 몫(문구 · 판정 순수 함수). 행 구현은 002(BE) · 005(FE 설정) · 006(FE 홈) · 003(FE 엑셀).
 * 목업: settings.html 556 · 630 · 659 · 712 · 727 ~ 733 · 754줄, excel-import.html 1027줄, approvals.html 213줄 · app.js 49줄.
 */
describe('[F-1507] 계정 중지 사유', () => {
  it('[BH-settings-118][BH-settings-137] 중지 사유 표시 — 사유가 있으면 ‘사용 중지 — 사유’, 예전 행(사유 없음)은 ‘사용 중지’만', () => {
    expect(userStopNote('퇴사')).toBe('사용 중지 — 퇴사');
    expect(userStopNote('  전출 ')).toBe('사용 중지 — 전출');
    expect(userStopNote(null)).toBe('사용 중지');
    expect(userStopNote('')).toBe('사용 중지');
    expect(USER_STOP_WHY_MAX).toBe(200);
  });
});

describe('[F-1508] 설정 › 사용자 — 계정 삭제 · 시스템 꼬리표 · 결재 공백 · 역할 변경 요청 띠', () => {
  const none = { docs: 0, batches: 0, audits: 0, cands: 0 };
  it('[BH-settings-130] 이력 조각은 목업 historyOf 순서(결재 문서 · 엑셀 묶음 · 감사 기록 · 후보) — 0은 뺀다', () => {
    expect(USER_DELETE_HISTORY_KINDS).toEqual(['docs', 'batches', 'audits', 'cands']);
    expect(userHistoryParts({ docs: 2, batches: 0, audits: 5, cands: 1 })).toEqual(['결재 문서 2', '감사 기록 5', '후보 1']);
    expect(userHistoryParts(none)).toEqual([]);
  });
  it('[BH-settings-130] 계정 관리 안내 — 이력이 있으면 ‘이력이 있어 삭제할 수 없습니다(…) — 퇴사·전출은 사용 중지하세요. …’, 없으면 되돌릴 수 없다는 안내', () => {
    expect(userDeleteHint({ docs: 1, batches: 2, audits: 0, cands: 0 })).toBe('이력이 있어 삭제할 수 없습니다(결재 문서 1 · 엑셀 묶음 2) — 퇴사·전출은 사용 중지하세요. 이력과 결재 기록은 그대로 남습니다.');
    expect(userDeleteHint(none)).toBe('이력이 없는 계정만 삭제할 수 있습니다. 삭제하면 되돌릴 수 없습니다.');
  });
  it('[BH-settings-130][BH-settings-138][TP5001-02] 삭제를 막는 FK(ON DELETE 없음)는 표마다 이력 종류에 든다 — 엑셀 묶음 = 사전 묶음 · 모델 엑셀 묶음 · 사전 기준본 · 공통 표준 묶음', () => {
    expect(USER_DELETE_RESTRICT_FKS.map((f) => `${f.table}.${f.column}`).sort()).toEqual(['intake.batches.by', 'intake.common_batches.by', 'intake.dict_baselines.by', 'intake.dict_batches.by']);
    for (const f of USER_DELETE_RESTRICT_FKS) expect(USER_DELETE_HISTORY_KINDS, f.table).toContain(f.kind);
    expect(USER_DELETE_RESTRICT_FKS.map((f) => f.constraint).sort()).toEqual(['batches_by_fk', 'common_batches_by_fk', 'dict_baselines_by_fk', 'dict_batches_by_fk']);
    // 표 하나에만 이력이 있어도 삭제 불가(has_history = 실제 삭제 23503 → 409)
    for (const f of USER_DELETE_RESTRICT_FKS) expect(userHasHistory({ docs: 0, batches: 0, audits: 0, cands: 0, [f.kind]: 1 }), f.table).toBe(true);
  });
  it('[BH-settings-138][BH-settings-139] 삭제 거절 문구 — 이력 · 마지막 Admin', () => {
    expect(userDeleteBlocked({ docs: 0, batches: 0, audits: 3, cands: 0 })).toBe('이력이 있어 삭제할 수 없습니다(감사 기록 3) — 사용 중지하세요');
    expect(USER_DELETE_LAST_ADMIN).toBe('마지막 Admin은 삭제할 수 없습니다');
  });
  it('[BH-settings-140] 확인 띠 · 완료 토스트 · 감사 행(사용자 삭제 · 이름 (ID) · 이력 없는 계정) — 비밀번호 해시 같은 비밀 칸은 감사에 넣지 않는다', () => {
    expect(userDeleteConfirmText('홍길동', 'hong')).toBe('홍길동(hong) 계정 삭제 — 되돌릴 수 없습니다. 이 ID는 다시 쓸 수 없게 예약됩니다.');
    expect(userDeletedToast('홍길동', 'hong')).toBe('홍길동(hong) 계정을 삭제했습니다 · 감사 로그에 기록');
    const row = userDeleteAuditRow({ id: 'hong', name: '홍길동', roles: ['modeler'], systems: ['ERP'], kind: 'out', auth: 'local', mail: 'h@x.kr' });
    expect(row).toEqual({
      act: USER_DELETE_AUDIT_ACT, target: '홍길동 (hong)', why: '이력 없는 계정', kind: 'admin',
      before: { id: 'hong', name: '홍길동', roles: ['modeler'], systems: ['ERP'], kind: 'out', auth: 'local', mail: 'h@x.kr' }, after: null,
    });
    expect(USER_DELETE_AUDIT_ACT).toBe('사용자 삭제');
  });
  it('[BH-settings-130] 이력으로 세지 않는 감사 행 — 계정 사건(로그인 · 비밀번호 · 잠금 · 계정 · 연락처 · 사용자 등록)은 업무 이력이 아니다(목업 556줄)', () => {
    for (const a of ['로그인', '로그아웃', '비밀번호 변경', '계정 잠김', '잠금 해제', '사용자 등록', '계정 사용 중지', '연락처 변경']) expect(isUserDeleteAuditAct(a), a).toBe(false);
    for (const a of ['사전 신청', 'DA 승인', '엑셀 일괄 신청', '모델 확정 신청']) expect(isUserDeleteAuditAct(a), a).toBe(true);
  });
  it('[BH-settings-140] 삭제 요청 본문 — confirmId가 경로 id와 같아야(잘못 누름 방지), 다른 칸은 받지 않음', () => {
    expect(parseUserDelete({ confirmId: 'hong' }, 'hong')).toEqual({ ok: true, value: { confirmId: 'hong' } });
    expect(parseUserDelete({ confirmId: 'HONG' }, 'hong')).toEqual({ ok: true, value: { confirmId: 'hong' } });
    expect(parseUserDelete({ confirmId: 'kim' }, 'hong')).toMatchObject({ ok: false, code: 'VALIDATION_FORMAT', field: 'confirmId' });
    expect(parseUserDelete({}, 'hong')).toMatchObject({ ok: false, code: 'VALIDATION_REQUIRED_INPUT', field: 'confirmId' });
    expect(parseUserDelete({ confirmId: 'hong', x: 1 }, 'hong')).toMatchObject({ ok: false, code: 'VALIDATION_MALFORMED' });
    expect(parseUserDelete(null, 'hong')).toMatchObject({ ok: false, code: 'VALIDATION_MALFORMED' });
  });
  it('[BH-settings-149][BH-settings-128] 담당 시스템 꼬리표 — 삭제 보관은 ‘(삭제됨 · n일 뒤 영구 삭제)’(당일은 ‘오늘 영구 삭제’), 사용 중지는 ‘(사용 중지)’', () => {
    expect(userSysTag({ state: 'deleted', purgeAt: '2026-12-25T00:00:00Z' }, '2026-12-15')).toBe(' (삭제됨 · 10일 뒤 영구 삭제)');
    expect(userSysTag({ state: 'deleted', purgeAt: '2026-12-15T09:00:00Z' }, '2026-12-15')).toBe(' (삭제됨 · 오늘 영구 삭제)');
    expect(userSysTag({ state: 'deleted', purgeAt: '2026-12-01T00:00:00Z' }, '2026-12-15')).toBe(' (삭제됨 · 오늘 영구 삭제)');
    expect(userSysTag({ state: 'stopped', purgeAt: null }, '2026-12-15')).toBe(' (사용 중지)');
    expect(userSysTag({ state: 'active', purgeAt: null }, '2026-12-15')).toBe('');
    expect(stoppedSysNote(['통합ERP', '요구사항관리'])).toBe('사용 중지한 시스템: 통합ERP, 요구사항관리 — 담당은 그대로 남습니다');
    expect(stoppedSysNote([])).toBeNull();
  });
  it('[BH-settings-129] 결재 공백 경고 — 시스템: 단계(목업 STEP_NAME) / … , 공백 없으면 null', () => {
    expect(APPR_GAP_STEP_NAME).toEqual({ da: 'DA 승인', biz: '업무 검토', final: '최종 승인' });
    expect(apprGapText([{ name: '통합ERP', steps: ['final'] }, { name: '요구사항관리', steps: ['da', 'final'] }])).toBe(
      '결재 담당자가 없는 시스템이 생겼습니다 — 통합ERP: 최종 승인 / 요구사항관리: DA 승인 · 최종 승인. 모델 확정 결재가 멈춥니다. 담당 시스템을 지정하세요',
    );
    expect(apprGapText([])).toBeNull();
  });
  it('[BH-settings-121][BH-settings-122][BH-settings-123] 역할 변경 요청 띠 — 거절 알림 · 감사 · 토스트, 처리됨 알림, Admin 아님 문구', () => {
    expect(roleChangeRejectedTitle('DA 추가')).toBe('역할 변경 요청 거절 — DA 추가');
    expect(ROLE_CHANGE_REJECT_AUDIT_ACT).toBe('역할 요청 거절');
    expect(roleChangeRejectToast('홍길동')).toBe('홍길동의 요청을 거절했습니다 — 알림을 보냈습니다');
    expect(roleChangeDoneTitle(['modeler', 'da'])).toBe('역할 변경 요청 처리됨 — 모델러·DA');
    expect(ROLE_CHANGE_ADMIN_DENY).toBe('Admin 권한이 없어 처리할 수 없습니다');
  });
});

describe('[F-1515] 사용자 인증 방식 변경', () => {
  it('[BH-settings-079] 본문 — auth(local · sso) · why(필수 1 ~ 200자)', () => {
    expect(parseUserAuthChange({ auth: 'sso', why: ' SSO 전환 ' })).toEqual({ ok: true, value: { auth: 'sso', why: 'SSO 전환' } });
    expect(parseUserAuthChange({ auth: 'ldap', why: 'x' })).toMatchObject({ ok: false, code: 'VALIDATION_REQUIRED_SELECT', field: 'auth' });
    expect(parseUserAuthChange({ auth: 'local', why: '' })).toMatchObject({ ok: false, code: 'VALIDATION_REQUIRED_INPUT', field: 'why' });
    expect(parseUserAuthChange({ auth: 'local', why: 'x'.repeat(201) })).toMatchObject({ ok: false, code: 'VALIDATION_FORMAT', field: 'why' });
    expect(parseUserAuthChange({ auth: 'local', why: 'x', pw: 'a' })).toMatchObject({ ok: false, code: 'VALIDATION_MALFORMED' });
  });
  it('[BH-settings-079] 거절 판정 — 자기 자신 · 같은 값 · SSO 꺼짐 · SSO만인데 비상 로그인 Admin이 0명이 됨', () => {
    const base = { self: false, from: 'local' as const, to: 'sso' as const, mode: 'both' as const, breakGlassLeft: 1 };
    expect(userAuthChangeDeny(base)).toBeNull();
    expect(userAuthChangeDeny({ ...base, self: true })).toBe('self');
    expect(userAuthChangeDeny({ ...base, to: 'local' })).toBe('same');
    expect(userAuthChangeDeny({ ...base, mode: 'local' })).toBe('sso_off');
    expect(userAuthChangeDeny({ ...base, mode: 'sso', breakGlassLeft: 0 })).toBe('no_break_glass_admin');
    expect(userAuthChangeDeny({ ...base, mode: 'sso', breakGlassLeft: 2 })).toBeNull();
    // SSO → ID · 비밀번호는 SSO가 꺼져 있어도 된다(되돌리기)
    expect(userAuthChangeDeny({ ...base, from: 'sso', to: 'local', mode: 'local', breakGlassLeft: 0 })).toBeNull();
    expect(USER_AUTH_CHANGE_TEXT.no_break_glass_admin).toBe('SSO만 쓰려면 비상 로그인할 수 있는 관리자(ID · 비밀번호 계정, 사용 중)가 한 명 이상 있어야 합니다');
  });
  it('[BH-settings-079] 감사 행 — ‘인증 방식 변경’ · 관리 기록 · 전후 값은 인증 방식만(비밀번호 칸 없음)', () => {
    expect(userAuthAuditRow({ id: 'hong', name: '홍길동' }, 'local', 'sso', '전환')).toEqual({
      act: USER_AUTH_AUDIT_ACT, target: '홍길동 (hong)', why: '전환', kind: 'admin', before: { auth: 'local' }, after: { auth: 'sso' },
    });
    expect(USER_AUTH_AUDIT_ACT).toBe('인증 방식 변경');
  });
});

describe('[F-1496] 위험 조합 역할 부여 사유', () => {
  it('위험 조합이 새로 생기거나 바뀌면 사유 필수, 이미 있던 같은 조합 · 조합 없음은 아님', () => {
    expect(riskyWhyNeeded(null, 'Admin + DA — 설정을 바꾸는 사람이 결재도 합니다')).toBe(true);
    expect(riskyWhyNeeded('A', 'A')).toBe(false);
    expect(riskyWhyNeeded('A', 'B')).toBe(true);
    expect(riskyWhyNeeded('A', null)).toBe(false);
    expect(riskyWhyNeeded(null, null)).toBe(false);
  });
});

describe('[F-1509] 결재 이력 biz 단계 라벨 — 목업 STEP_ROLE.biz ‘업무 담당자’ + ‘승인’(D-159 ⑭)', () => {
  it('[BH-approvals-170] 업무 검토 단계 승인 = ‘업무 담당자 승인’', () => {
    expect(apprActLabel('biz', 'approve')).toBe('업무 담당자 승인');
    expect(apprActLabel('da', 'approve')).toBe('DA 승인');
    expect(apprActLabel('final', 'approve')).toBe('기관 담당자 승인');
  });
});

describe('[F-1530] MD-43 열람권 없는 수신자 문구 — 문서 번호 · 상태 없음', () => {
  it('[MD-43] 볼 수 없는 사람용은 문서 번호 없이 건수 · 영역 · 이름, 링크는 영역 표준 맞추기', () => {
    const o = { areaId: 'a-1', areaName: '인사관리', names: ['고객번호', '주문일자'] };
    const t = candReviewBlindText(o);
    expect(t).toEqual({ title: '후보였던 2건이 표준이 됐습니다. 인사관리 재검토 가능', body: '고객번호, 주문일자 · [표준 맞추기]에서 다시 판정하세요', href: '/standardize?area=a-1' });
    expect(t.title).not.toContain('REQ-');
    // 볼 수 있는 사람용(candReviewText)과 본문 · 링크는 같고 제목만 문서 번호가 빠진다
    const seen = candReviewText({ docId: 'REQ-2026-0001', ...o });
    expect(seen.title).toBe(`REQ-2026-0001 반영 — ${t.title}`);
    expect(seen.body).toBe(t.body);
  });
});

describe('[F-1273] BH-excel-import-124 진행 중인 다른 신청과 겹침', () => {
  it('[BH-excel-import-124] 신청 때 재판정으로 결재 대기(waitSame · waitDiff)가 된 행 = 겹친 행, 토스트는 목업 1027줄 그대로', () => {
    const rows = dictBatchOverlapRows([
      { n: 3, name: '고객번호', before: 'chg', after: 'waitDiff' },
      { n: 5, name: '주문일자', before: 'new', after: 'waitSame' },
      { n: 7, name: '상품명', before: 'chg', after: 'chg' },
      { n: 8, name: '금액', before: 'waitDiff', after: 'waitDiff' },
    ]);
    expect(rows).toEqual([{ n: 3, name: '고객번호' }, { n: 5, name: '주문일자' }]);
    expect(dictBatchOverlapToast(['고객번호', '주문일자'])).toBe('진행 중인 다른 신청과 겹치는 행이 있습니다 — 고객번호, 주문일자. 결과 검토에서 그 행을 다시 확인하세요');
    expect(dictBatchOverlapToast(['a', 'b', 'c', 'd', 'e', 'f'])).toBe('진행 중인 다른 신청과 겹치는 행이 있습니다 — a, b, c, d, e 외 1건. 결과 검토에서 그 행을 다시 확인하세요');
  });
});

describe('[F-1508] 운영 목표 범위 밖 저장(BH-settings-029)', () => {
  it('[BH-settings-029] 범위 밖 칸 목록(첫 칸에 포커스) · n건 문구', () => {
    expect(opsGoalBadFields({ goalPct: '120', slaDays: '0' })).toEqual(['goalPct', 'slaDays']);
    expect(opsGoalBadFields({ goalPct: '90', slaDays: '31' })).toEqual(['slaDays']);
    expect(opsGoalBadFields({ goalPct: '90', slaDays: '3' })).toEqual([]);
    expect(opsGoalSaveBlocked(2)).toBe('저장하지 않았습니다 — 허용 범위를 벗어난 값 2건을 고쳐 주세요');
  });
});

describe('[홈 집계] BH-home ‘API 없는 행’ 판정 도우미', () => {
  it('[BH-home-018][N-04] 내 계정 사용 기한 — 14일 이하로 남으면 D-n, 지났거나 기한 없음은 null', () => {
    expect(HOME_ACCOUNT_DUE_DAYS).toBe(14);
    expect(homeAccountDue('2026-12-29', '2026-12-15')).toBe(14);
    expect(homeAccountDue('2026-12-30', '2026-12-15')).toBeNull();
    expect(homeAccountDue('2026-12-15', '2026-12-15')).toBe(0);
    expect(homeAccountDue('2026-12-14', '2026-12-15')).toBeNull();
    expect(homeAccountDue(null, '2026-12-15')).toBeNull();
  });
  it('[BH-home-039] 병목 — 평균 머문 일수가 기한 이상인 대기 단계 중 가장 느린 단계, 없으면 null', () => {
    expect(homeBottleneck([{ step: 'da', n: 2, avgDays: 1.5 }, { step: 'final', n: 1, avgDays: 4.2 }], 3)).toEqual({ step: 'final', avgDays: 4.2 });
    expect(homeBottleneck([{ step: 'da', n: 2, avgDays: 3 }, { step: 'final', n: 0, avgDays: null }], 3)).toEqual({ step: 'da', avgDays: 3 });
    expect(homeBottleneck([{ step: 'da', n: 2, avgDays: 2.9 }], 3)).toBeNull();
    expect(HOME_TOP).toBe(5);
  });
  it('[BH-home-026] 업무 영역 다음 행동 — 검토 중 · 확정 · 엔터티 없음 · 미준수 · 연결 신청 진행 중 · 그 밖', () => {
    const b = { state: 'edit' as const, entities: 3, bad: 0, linkPending: false, linkDocs: [] as string[], docId: null, canEdit: true };
    expect(homeAreaNext({ ...b, state: 'review', docId: 'REQ-2026-0003' })).toEqual({ kind: 'review', docId: 'REQ-2026-0003' });
    expect(homeAreaNext({ ...b, state: 'confirmed' })).toEqual({ kind: 'next' });
    expect(homeAreaNext({ ...b, entities: 0 })).toEqual({ kind: 'start' });
    expect(homeAreaNext({ ...b, entities: 0, canEdit: false })).toEqual({ kind: 'empty' });
    expect(homeAreaNext({ ...b, bad: 2 })).toEqual({ kind: 'align' });
    expect(homeAreaNext({ ...b, linkPending: true, linkDocs: ['REQ-2026-0009', 'REQ-2026-0011'] })).toEqual({ kind: 'linkWait', docId: 'REQ-2026-0009', docIds: ['REQ-2026-0009', 'REQ-2026-0011'] });
    expect(homeAreaNext(b)).toEqual({ kind: 'submit' });
  });
  it('[BH-home-026][TP5001-05] 연결 신청 ‘있음’과 열람할 수 있는 번호는 따로 — 볼 수 없는 신청만 있어도 [확정 신청]으로 떨어지지 않는다(목업 home.html 146줄 a.open)', () => {
    const b = { state: 'edit' as const, entities: 3, bad: 0, linkPending: true, linkDocs: [] as string[], docId: null, canEdit: true };
    expect(homeAreaNext(b)).toEqual({ kind: 'linkWait', docId: null, docIds: [] });
    // 볼 수 있는 번호가 있어도 진행 중인 신청이 없다고 하면(서버가 이미 끝난 것으로 셈) 확정 신청
    expect(homeAreaNext({ ...b, linkPending: false, linkDocs: [] })).toEqual({ kind: 'submit' });
    // 문구 — 목업 ‘{번호들} 완료 후 확정’, 볼 수 있는 번호가 없으면 번호 없이
    expect(homeLinkWaitText(['REQ-2026-0009', 'REQ-2026-0011'])).toBe('REQ-2026-0009, REQ-2026-0011 완료 후 확정');
    expect(homeLinkWaitText([])).toBe('연결 신청 완료 후 확정');
  });
});
