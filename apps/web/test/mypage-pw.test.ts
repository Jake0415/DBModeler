// 마이페이지 › 보안 › 비밀번호 변경(SC-51) — 목업 mypage.html 136 ~ 145줄. 화면 검사 순서와 서버 응답 해석(session/authError myPwFailure).
// 임시 비밀번호 단계(changeFailure — MISMATCH = 로그인으로 돌아감)와 뜻이 달라 함수를 따로 둔다(지시서 5번).
import { describe, expect, it } from 'vitest';
import { formatMessage, passwordProblems, type ApiError } from '@neodb/domain';
import { changeFailure, myPwFailure, STATE_CHANGED } from '../src/session/authError';
import { checkPwChange, myPwRuleText } from '../src/pages/mypage/pwCheck';
import { pwProblems } from '../src/session/pwRules';

const TEMP = '일시적인 오류입니다. 잠시 후 다시 시도하세요';
const OK = 'Fresh!pw2y';
const domain = (status: number, error: Partial<ApiError> & { code: ApiError['code'] }) => ({ status, error: { message: 'x', ...error } as ApiError });
const lower = (status: number, code: string) => ({
  status,
  error: { code: 'SERVER_INTERNAL', message: formatMessage('error.server.internal'), detail: { status, received: code } } as ApiError,
});

describe('제출 전 화면 검사 — 목업 139 ~ 143줄', () => {
  it('[BH-mypage-043] 지금 비밀번호를 비우면 ‘지금 비밀번호가 맞지 않습니다’ + 지금 비밀번호 칸', () => {
    expect(checkPwChange('tmodin', '', OK, OK)).toEqual({ text: '지금 비밀번호가 맞지 않습니다', field: 'cur' });
  });

  it('[BH-mypage-044] 규칙 위반은 ‘비밀번호 규칙: ’ + 어긴 규칙(domain passwordProblems) · 나열, 새 비밀번호 칸', () => {
    expect(checkPwChange('tmodin', 'Old!pw123', 'short', 'short')).toEqual({ text: '비밀번호 규칙: 9자 이상 · 숫자 포함 · 특수문자(!@#$ 등) 포함', field: 'n1' });
    expect(checkPwChange('tmodin', 'Old!pw123', 'xTMODIN!12', 'xTMODIN!12')).toEqual({ text: '비밀번호 규칙: ID를 포함하면 안 됨', field: 'n1' });
  });

  it('[BH-mypage-045] 새 비밀번호가 지금 비밀번호 칸과 같으면 ‘지금 비밀번호와 같습니다’', () => {
    expect(checkPwChange('tmodin', OK, OK, OK)).toEqual({ text: '지금 비밀번호와 같습니다', field: 'n1' });
  });

  it('[BH-mypage-046] 확인이 다르면 ‘새 비밀번호가 서로 다릅니다’ + 확인 칸', () => {
    expect(checkPwChange('tmodin', 'Old!pw123', OK, `${OK}x`)).toEqual({ text: '새 비밀번호가 서로 다릅니다', field: 'n2' });
  });

  it('검사를 모두 지나면 null(서버로 보냄) — 순서: 지금 비밀번호 → 규칙 → 같음 → 불일치', () => {
    expect(checkPwChange('tmodin', 'Old!pw123', OK, OK)).toBeNull();
    // 규칙과 불일치가 함께면 규칙이 먼저
    expect(checkPwChange('tmodin', 'Old!pw123', 'short', 'other')?.field).toBe('n1');
  });

  it('[BH-mypage-042] 규칙 안내 — 목업 137줄', () => {
    expect(myPwRuleText()).toBe('9자 이상 · 영문 · 숫자 · 특수문자 · ID 미포함 · 같은 문자 3번 연속 금지');
  });
});

describe('서버 응답 해석 myPwFailure — 목업 139 ~ 143줄 문구', () => {
  it('[BH-mypage-043] AUTH_PASSWORD_MISMATCH · 소문자 wrong_password는 ‘지금 비밀번호가 맞지 않습니다’ + 지금 비밀번호 칸', () => {
    const want = { kind: 'show', text: '지금 비밀번호가 맞지 않습니다', field: 'cur' };
    expect(myPwFailure(domain(400, { code: 'AUTH_PASSWORD_MISMATCH' }))).toEqual(want);
    expect(myPwFailure(lower(400, 'wrong_password'))).toEqual(want);
  });

  it('[BH-mypage-044] AUTH_PASSWORD_WEAK는 detail.problems로, 없으면 서버 문구 · 소문자 weak_password는 화면 규칙 문구', () => {
    expect(myPwFailure(domain(400, { code: 'AUTH_PASSWORD_WEAK', detail: { problems: ['영문 포함', '숫자 포함'] } }))).toEqual({
      kind: 'show',
      text: '비밀번호 규칙: 영문 포함 · 숫자 포함',
      field: 'n1',
    });
    expect(myPwFailure(domain(400, { code: 'AUTH_PASSWORD_WEAK', message: '서버 문구' }))).toEqual({ kind: 'show', text: '서버 문구', field: 'n1' });
    expect(myPwFailure(lower(400, 'weak_password'))).toEqual({ kind: 'show', text: `비밀번호 규칙: ${myPwRuleText()}`, field: 'n1' });
  });

  it('[BH-mypage-045] AUTH_PASSWORD_SAME · 소문자 same_password는 ‘지금 비밀번호와 같습니다’', () => {
    const want = { kind: 'show', text: '지금 비밀번호와 같습니다', field: 'n1' };
    expect(myPwFailure(domain(400, { code: 'AUTH_PASSWORD_SAME' }))).toEqual(want);
    expect(myPwFailure(lower(400, 'same_password'))).toEqual(want);
  });

  it('401(무슨 code든) · 변경 전용 세션 403은 세션 갈래(SessionGate)', () => {
    expect(myPwFailure(domain(401, { code: 'SESSION_REVOKED' }))).toEqual({ kind: 'session' });
    expect(myPwFailure(lower(401, 'unauthenticated'))).toEqual({ kind: 'session' });
    expect(myPwFailure(domain(403, { code: 'SESSION_PASSWORD_CHANGE_REQUIRED' }))).toEqual({ kind: 'session' });
  });

  it('[TP109-19] 500 · 409에 변경 전용 코드가 섞여도 세션 갈래가 아니다(상태 403 + 정확한 코드만)', () => {
    expect(myPwFailure(domain(500, { code: 'SESSION_PASSWORD_CHANGE_REQUIRED' })).kind).toBe('show');
    expect(myPwFailure(domain(409, { code: 'SESSION_PASSWORD_CHANGE_REQUIRED' })).kind).toBe('show');
  });

  it('네트워크 · 5xx · 모르는 응답은 ‘비밀번호를 바꾸지 않았습니다’ §11.2 실패 문구', () => {
    expect(myPwFailure(undefined)).toEqual({ kind: 'show', text: `비밀번호를 바꾸지 않았습니다. ${TEMP}` });
    expect(myPwFailure(lower(500, 'boom'))).toEqual({ kind: 'show', text: `비밀번호를 바꾸지 않았습니다. ${TEMP}` });
    const origin = domain(403, { code: 'SESSION_ORIGIN_MISMATCH', message: '요청을 처리하지 않았습니다. 다른 출처에서 온 요청입니다. NeoDB 화면에서 다시 시도하세요' });
    expect(myPwFailure(origin)).toEqual({ kind: 'show', text: '비밀번호를 바꾸지 않았습니다. 다른 출처에서 온 요청입니다. NeoDB 화면에서 다시 시도하세요' });
  });

  it('임시 비밀번호 단계(changeFailure)와는 뜻이 다르다 — 같은 MISMATCH가 거기서는 로그인으로 돌아감', () => {
    expect(changeFailure(domain(400, { code: 'AUTH_PASSWORD_MISMATCH' }))).toEqual({ stage: 'login', text: STATE_CHANGED });
    expect(myPwFailure(domain(400, { code: 'AUTH_PASSWORD_MISMATCH' }))).toMatchObject({ field: 'cur' });
  });
});

describe('F-178 — 화면 비밀번호 규칙은 domain passwordProblems 하나', () => {
  it('[BH-mypage-044] pwProblems(로그인 변경 단계)가 domain 함수와 글자 · 순서가 같다', () => {
    const cases: Array<[string, string]> = [
      ['tmodin', ''],
      ['tmodin', 'short'],
      ['tmodin', 'aaa111!!!x'],
      ['tmodin', 'has space1!'],
      ['tmodin', 'xTMODIN!12'],
      ['', 'Only!Letters'],
      ['kim', OK],
    ];
    for (const [id, pw] of cases) expect(pwProblems(id, pw)).toEqual(passwordProblems(pw, { id }).map((p) => p.text));
    expect(pwProblems('a', 'abc', 4)).toEqual(passwordProblems('abc', { id: 'a', min: 4 }).map((p) => p.text));
  });
});
