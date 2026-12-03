/**
 * 비밀번호 규칙 — 목업 app.js 63줄 pwProblems · login.html 96줄 안내 문구 그대로(조정자 판정 2026-12-03: 화면은 목업 규칙으로 미리 안내,
 * 최종 판정은 서버 응답). 서버 규칙(apps/api auth.controller.ts pwProblems)과의 차이는 후속 F-175.
 * 인증 기본값은 목업 AUTH0(app.js 58줄) — 인증 설정 API가 생기면 그 값으로 바꾼다.
 */
export const AUTH_DEFAULTS = { pwMin: 9, lockFails: 5, lockMin: 10 } as const;

/** 어긴 규칙(목업 순서 · 글자). 빈 배열 = 통과 */
export function pwProblems(id: string, pw: string, min: number = AUTH_DEFAULTS.pwMin): string[] {
  const p: string[] = [];
  if (pw.length < min) p.push(`${min}자 이상`);
  if (!/[A-Za-z]/.test(pw)) p.push('영문 포함');
  if (!/[0-9]/.test(pw)) p.push('숫자 포함');
  if (!/[!-/:-@[-`{-~]/.test(pw)) p.push('특수문자(!@#$ 등) 포함');
  if (/\s/.test(pw)) p.push('공백 불가');
  if (id && pw && pw.toLowerCase().includes(id.toLowerCase())) p.push('ID를 포함하면 안 됨');
  if (/(.)\1\1/.test(pw)) p.push('같은 문자 3번 연속 금지');
  return p;
}

/** 변경 폼의 규칙 안내(목업 96줄 #lg-rule) */
export function pwRuleText(min: number = AUTH_DEFAULTS.pwMin): string {
  return `${min}자 이상 · 영문 · 숫자 · 특수문자(!@#$ 등, 공백 불가) · ID 미포함 · 같은 문자 3번 연속 금지 · 이전 비밀번호와 달라야 합니다`;
}
