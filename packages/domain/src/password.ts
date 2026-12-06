/**
 * 비밀번호 규칙 — 화면(가입 · 재설정 · 내 정보 변경)과 서버가 함께 쓰는 한 곳 (F-175).
 * 기준: 목업 docs/ux/mockups/assets/app.js `window.pwProblems`(사양) · `AUTH0.pwMin`.
 */

/**
 * 임시 비밀번호 사용 기한(시간) — 발급(관리자 초기화 · 최초 관리자 · 시험 시드)과 시험 DB 기한 새로 고침이 쓰는 한 곳.
 * 기준: 설계 §13.6 · 문구 messages.ts error.auth.tempPasswordExpired('사용 기한(24시간)') · API users.service.ts TEMP_PASSWORD_HOURS(같은 값 — 시험이 대조).
 */
export const TEMP_PASSWORD_HOURS = 24;

/** 최소 길이 기본값 — 목업 app.js `AUTH0.pwMin: 9`. 인증 설정에서 바뀔 수 있다(opts.min). */
export const PASSWORD_MIN_DEFAULT = 9;

/** 규칙별 실패 사유 코드 — 목업 검사 순서 = 결과 배열 순서 */
export const PASSWORD_RULES = [
  'min_length',
  'letter',
  'digit',
  'symbol',
  'whitespace',
  'contains_id',
  'triple_repeat',
] as const;
export type PasswordRule = (typeof PASSWORD_RULES)[number];

export interface PasswordProblem {
  rule: PasswordRule;
  /** 화면에 보이는 문구 — 목업 글자 그대로 */
  text: string;
}

export interface PasswordCheckOptions {
  /** 로그인 ID — 비었거나 없으면 ID 포함 검사를 하지 않는다 */
  id?: string;
  /** 최소 길이 — 없으면 PASSWORD_MIN_DEFAULT */
  min?: number;
}

/** 문구를 합칠 때의 구분자 — 목업 mypage.html `'비밀번호 규칙: ' + p.join(' · ')`. 서버 `error.auth.passwordWeak`의 `{problems}`도 이것으로 합친다. */
export const PASSWORD_PROBLEM_SEPARATOR = ' · ';

/**
 * 지키지 못한 규칙만 목업 순서대로 돌려준다. 빈 배열 = 통과.
 *
 * 목업 app.js `window.pwProblems`와 글자 단위로 같은 규칙 · 문구다:
 * 길이(`.length` — UTF-16 단위) · ASCII 영문 · 숫자 · ASCII 문장 부호 · 공백 불가(JS `\s` — 전각 공백 · NBSP 포함)
 * · ID 포함 금지(대소문자 무시, ID가 비면 검사 안 함) · 같은 문자 3번 연속 금지(대소문자 구분, `.`은 줄바꿈 제외).
 *
 * 이름 포함 금지는 넣지 않는다 — 목업 함수는 세 번째 인자 `name`을 받기만 하고 쓰지 않으며,
 * 호출하는 곳(login.html · mypage.html)도 넘기지 않는다.
 */
export function passwordProblems(pw: string, opts: PasswordCheckOptions = {}): PasswordProblem[] {
  const min = opts.min ?? PASSWORD_MIN_DEFAULT;
  const id = opts.id;
  const out: PasswordProblem[] = [];
  const add = (rule: PasswordRule, text: string) => out.push({ rule, text });
  if (pw.length < min) add('min_length', `${min}자 이상`);
  if (!/[A-Za-z]/.test(pw)) add('letter', '영문 포함');
  if (!/[0-9]/.test(pw)) add('digit', '숫자 포함');
  if (!/[!-/:-@[-`{-~]/.test(pw)) add('symbol', '특수문자(!@#$ 등) 포함');
  if (/\s/.test(pw)) add('whitespace', '공백 불가');
  if (id && pw && pw.toLowerCase().includes(id.toLowerCase())) add('contains_id', 'ID를 포함하면 안 됨');
  if (/(.)\1\1/.test(pw)) add('triple_repeat', '같은 문자 3번 연속 금지');
  return out;
}
