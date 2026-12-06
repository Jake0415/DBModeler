/**
 * 비밀번호 규칙 — 판정은 domain passwordProblems 하나(F-175 · F-178: 로그인 변경 단계 · 마이페이지가 같은 함수, 서버와 같은 규칙 · 문구).
 * 여기에는 화면 안내 문구와 인증 기본값만 둔다. 인증 기본값은 목업 AUTH0(app.js 58줄) — 인증 설정 API가 생기면 그 값으로 바꾼다.
 */
import { passwordProblems } from '@neodb/domain';

export const AUTH_DEFAULTS = { pwMin: 9, pwDays: 90, lockFails: 5, lockMin: 10 } as const;

/** 어긴 규칙(목업 순서 · 글자). 빈 배열 = 통과 */
export function pwProblems(id: string, pw: string, min: number = AUTH_DEFAULTS.pwMin): string[] {
  return passwordProblems(pw, { id, min }).map((p) => p.text);
}

/** 로그인 변경 폼의 규칙 안내(목업 login.html 96줄 #lg-rule) */
export function pwRuleText(min: number = AUTH_DEFAULTS.pwMin): string {
  return `${min}자 이상 · 영문 · 숫자 · 특수문자(!@#$ 등, 공백 불가) · ID 미포함 · 같은 문자 3번 연속 금지 · 이전 비밀번호와 달라야 합니다`;
}

/** 마이페이지 규칙 안내(목업 mypage.html 137줄 #s-rule) */
export const myPwRuleText = (min: number = AUTH_DEFAULTS.pwMin): string => `${min}자 이상 · 영문 · 숫자 · 특수문자 · ID 미포함 · 같은 문자 3번 연속 금지`;
