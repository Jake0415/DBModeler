// 마이페이지 순수 판정(T-P4-203) — 목업 mypage.html 147 · 174 ~ 210 · 291 ~ 310줄.
import { describe, expect, it } from 'vitest';
import {
  acctLine,
  checkProfile,
  delegClientDeny,
  delegFailText,
  fmtPhone,
  fmtReqAt,
  profileReqError,
  profileReqText,
  pwChangedAt,
  roleReqLabel,
  roleReqToast,
  scopeLine,
} from '../src/pages/mypage/myRules';

// 순수 함수 시험만 — 화면 입력 칸 연결은 미구현(행 004 ~ 009는 F-1441 T-P4-203b가 API · 화면 · E2E로 덮는다, TP4203-04)
describe('전화번호 하이픈 자동(행 004 순수 함수) — 목업 147줄', () => {
  it.each([
    ['01012345678', '010-1234-5678'],
    ['0212345678', '02-1234-5678'],
    ['021234567', '02-123-4567'],
    ['010', '010'],
    ['0101', '010-1'],
    ['0101234', '010-1234'],
    ['02', '02'],
    ['021', '02-1'],
    ['010-12a34-5678999', '010-1234-5678'],
    ['', ''],
  ])('%s → %s', (raw, out) => expect(fmtPhone(raw)).toBe(out));
});

describe('프로필 검사(행 005 ~ 009 순수 함수) — 목업 174 ~ 179줄', () => {
  const others = ['used@neodb.kr'];
  it('(행 005) 전화번호 형식', () => {
    expect(checkProfile({ disp: 'a', phone: '010-12-5678', mail: 'a@b.kr' }, others)).toEqual([['phone', '전화번호 형식이 맞지 않습니다 (예: 010-1234-5678, 02-123-4567)']]);
    expect(checkProfile({ disp: 'a', phone: '02-123-4567', mail: 'a@b.kr' }, others)).toEqual([]);
  });
  it('(행 006) 이메일 형식', () => {
    expect(checkProfile({ disp: 'a', phone: '010-1234-5678', mail: 'nope' }, others)).toEqual([['mail', '이메일 형식이 맞지 않습니다']]);
  });
  it('(행 007) 다른 사용자가 쓰는 이메일(대소문자 무시)', () => {
    expect(checkProfile({ disp: 'a', phone: '010-1234-5678', mail: 'USED@neodb.kr' }, others)).toEqual([['mail', '다른 사용자가 쓰는 이메일입니다']]);
  });
  it('(행 008) 표시 이름이 빔(공백만 포함) · 오류는 칸 순서(표시 이름 · 전화 · 메일)', () => {
    expect(checkProfile({ disp: '  ', phone: 'x', mail: 'y' }, others).map((e) => e[0])).toEqual(['disp', 'phone', 'mail']);
    expect(checkProfile({ disp: '', phone: '010-1234-5678', mail: 'a@b.kr' }, others)).toEqual([['disp', '표시 이름을 입력하세요']]);
  });
  it('(행 009) 고치면 그 칸 오류가 사라진다(같은 판정을 다시 부름)', () => {
    expect(checkProfile({ disp: 'a', phone: '010-1234-5678', mail: 'a@b.kr' }, others)).toEqual([]);
  });
});

describe('[BH-mypage-075] 이름 · 부서 수정 요청 검사 — 목업 200줄', () => {
  const cur = { name: '김모델', org: '정보화팀' };
  it.each([
    [{ name: ' ', org: 'x', why: 'y' }, '이름을 입력하세요'],
    [{ name: '김', org: '', why: 'y' }, '부서명을 입력하세요'],
    [{ name: '김모델', org: '정보화팀', why: 'y' }, '바뀐 내용이 없습니다 — 이름이나 부서명을 고치세요'],
    [{ name: '김모델', org: '데이터팀', why: '  ' }, '사유를 입력하세요'],
    [{ name: '김모델', org: '데이터팀', why: '발령' }, ''],
  ])('%o → %s', (v, msg) => expect(profileReqError(v, cur)).toBe(msg));
});

describe('요청 상태 줄 — 목업 194 · 206줄', () => {
  it('[BH-mypage-074] 이름 · 부서 요청 글자 = 제목의 바뀌는 것', () => {
    expect(profileReqText({ title: '이름 · 부서 수정 — 이름 김 → 이 · 부서 A → B' })).toBe('이름 김 → 이 · 부서 A → B');
    expect(profileReqText({ title: '다른 제목' })).toBe('다른 제목');
  });
  it('[BH-mypage-018] 역할 요청 글자 = 제목 ‘…: {역할}’ 뒤', () => {
    expect(roleReqLabel({ title: '역할 · 담당 변경 요청 — 김: DA 추가' })).toBe('DA 추가');
    expect(roleReqLabel({ title: '역할 · 담당 변경 요청 — 김: 담당 시스템 추가 — ERP' })).toBe('담당 시스템 추가 — ERP');
    expect(roleReqLabel({ title: '그냥' })).toBe('그냥');
  });
  it('[BH-mypage-018] 토스트 조사 — 받침 있으면 을, 없으면 를', () => {
    expect(roleReqToast('DA 추가')).toBe('DA 추가를 관리자에게 요청했습니다 — 처리되면 알림으로 알려 드립니다');
    expect(roleReqToast('역할 해제')).toBe('역할 해제를 관리자에게 요청했습니다 — 처리되면 알림으로 알려 드립니다');
    expect(roleReqToast('담당 시스템 추가 — 인사')).toBe('담당 시스템 추가 — 인사를 관리자에게 요청했습니다 — 처리되면 알림으로 알려 드립니다');
    expect(roleReqToast('담당 시스템 추가 — 회계')).toBe('담당 시스템 추가 — 회계를 관리자에게 요청했습니다 — 처리되면 알림으로 알려 드립니다');
    expect(roleReqToast('담당 시스템 추가 — 통합')).toBe('담당 시스템 추가 — 통합을 관리자에게 요청했습니다 — 처리되면 알림으로 알려 드립니다');
  });
  it('요청 시각 = YYYY-MM-DD HH:mm(이 기기 시간대), 꼴이 아니면 그대로', () => {
    const d = new Date(2026, 11, 3, 9, 5);
    expect(fmtReqAt(d.toISOString())).toBe('2026-12-03 09:05');
    expect(fmtReqAt('x')).toBe('x');
  });
});

describe('[BH-mypage-012 · 013] 계정 줄 — 목업 291 · 292줄', () => {
  const base = { kind: 'out' as const, project: { id: 'p', name: '차세대' }, until: '2026-12-20', daysLeft: 17, viewScope: 'sys' as const, viewScopeException: false, viewWhy: null, pendingRoles: [], pwTemp: false };
  it('계정 종류 · 사업 · 사용 기한 · D-n(30일 이하)', () => {
    expect(acctLine(base)).toEqual({ head: '외주 · 사업 차세대', until: '2026-12-20', dn: 17 });
    expect(acctLine({ ...base, daysLeft: 31 }).dn).toBeNull();
    expect(acctLine({ ...base, kind: 'in', project: null, until: null, daysLeft: null })).toEqual({ head: '내부', until: null, dn: null });
  });
  it('조회 범위 — 예외면 ‘(예외 — 사유)’, 아니면 ‘— {종류} 기본’', () => {
    expect(scopeLine(base)).toBe('담당 시스템만 — 외주 기본');
    expect(scopeLine({ ...base, kind: 'in', viewScope: 'org' })).toBe('기관 전체 — 내부 기본');
    expect(scopeLine({ ...base, viewScope: 'org', viewScopeException: true, viewWhy: '전사 감리' })).toBe('기관 전체 (예외 — 전사 감리)');
    expect(scopeLine({ ...base, viewScopeException: true, viewWhy: null })).toBe('담당 시스템만 (예외 — )');
  });
});

describe('[BH-mypage-026 ~ 028] 결재 위임 검사 — 목업 307 · 308줄', () => {
  it('[BH-mypage-026] 빈 값 · 종료일이 시작일보다 앞 → bad_period', () => {
    expect(delegClientDeny({ to: '', from: '2026-12-03', until: '2026-12-05' })).toBe('bad_period');
    expect(delegClientDeny({ to: 'a', from: '', until: '2026-12-05' })).toBe('bad_period');
    expect(delegClientDeny({ to: 'a', from: '2026-12-03', until: '' })).toBe('bad_period');
    expect(delegClientDeny({ to: 'a', from: '2026-12-05', until: '2026-12-03' })).toBe('bad_period');
    expect(delegClientDeny({ to: 'a', from: '2026-12-03', until: '2026-12-03' })).toBeNull();
  });
  it('[BH-mypage-027 · 028] 서버 거절 이유 → 목업 문구(reason 없으면 서버 문구)', () => {
    expect(delegFailText({ code: 'CONFLICT_STATE', message: '저장하지 않았습니다. x', detail: { reason: 'not_candidate' } })).toEqual({ text: '그 사람은 지금 대리인이 될 수 없습니다(역할 · 상태가 바뀜)', reload: true });
    expect(delegFailText({ code: 'CONFLICT_STATE', message: 'x', detail: { reason: 'mutual' } })).toEqual({ text: '그 사람이 이미 나에게 위임 중입니다 — 서로 위임할 수 없습니다', reload: false });
    expect(delegFailText({ code: 'VALIDATION_FORMAT', message: 'x', field: 'until' })).toEqual({ text: '대리인 · 시작일 · 종료일(시작일 뒤)을 고르세요', reload: false });
    expect(delegFailText({ code: 'FORBIDDEN', message: 'x', detail: { reason: 'not_approver' } })).toEqual({ text: '결재 위임은 DA · 기관 담당자만 할 수 있습니다', reload: true });
    expect(delegFailText({ code: 'SERVER_INTERNAL', message: '서버 문구' })).toEqual({ text: '서버 문구', reload: false });
    expect(delegFailText(undefined)).toEqual({ text: '저장하지 않았습니다 — 다시 하세요', reload: false });
  });
});

describe('[BH-mypage-042] 마지막 비밀번호 변경일 — 오늘 − pwAgeDays', () => {
  it('pwAgeDays가 있으면 날짜, 없으면 —', () => {
    expect(pwChangedAt(3, '2026-12-03')).toBe('2026-11-30');
    expect(pwChangedAt(0, '2026-12-03')).toBe('2026-12-03');
    expect(pwChangedAt(null, '2026-12-03')).toBe('—');
  });
});
