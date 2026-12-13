/**
 * 인증 실패 해석 — 로그인 · 임시 비밀번호 변경 · 세션 확인이 한 곳에서 갈래와 문구를 정한다(지시서 T-P1-08 2번 · 조정자 판정 A안).
 * - domain code(F-138 뒤 서버): 문구 표(@neodb/domain MESSAGES)대로. 자리 값은 detail에서, 모자라면 서버 message.
 * - 소문자 code(지금 서버 — unauthenticated · wrong_password · weak_password · same_password · forbidden): api-client(toApiError)가
 *   SERVER_INTERNAL + detail { status, received }로 좁히고 서버 message를 버린다 → status · received로 갈래만 정한다.
 * 로그인 401은 계정 상태 판단을 서버에 맡긴다 — 화면이 ID 존재 · 잠김 · 중지를 따로 추측하지 않는다(목업 login.html 81줄).
 */
import { ERRORS, formatMessage, type ApiError } from '@neodb/domain';
import { failureSentence, failureText } from './failure';
import { actorRefused } from './actor';
import { myPwRuleText, pwRuleText } from './pwRules';

export type Failed = { status: number; error: ApiError };
/** field = 표시 · 포커스할 칸(목업 64줄 err(m, el)). 없으면 문구만 */
export type LoginFailure = { text: string; field?: 'pw' };
/** stage = 변경 폼에 남음(#lg-cerr) · 로그인 폼으로 돌아감(#lg-err) */
export type ChangeFailure = { stage: 'change'; text: string; field: 'n1' } | { stage: 'login'; text: string };

/** 목업 102줄 — 변경하는 사이 계정 상태가 바뀜 */
export const STATE_CHANGED = '계정 상태가 바뀌었습니다. 처음부터 다시 로그인하세요';
const CHANGE_HEAD = '비밀번호를 바꾸지 않았습니다';

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** 서버가 보낸 소문자 code — api-client가 detail.received에 남긴 것. domain code면 null */
export function rawCodeOf(e: ApiError): string | null {
  if (e.code !== 'SERVER_INTERNAL' || !isRecord(e.detail)) return null;
  return typeof e.detail.received === 'string' ? e.detail.received : null;
}

/** domain code의 문구 — 자리 값은 detail의 글자 · 숫자, 모자라면 서버 message(같은 문구 표로 만든 글 · F-1344) */
export function domainText(e: ApiError): string {
  const params: Record<string, string | number> = {};
  if (isRecord(e.detail)) for (const [k, v] of Object.entries(e.detail)) if (typeof v === 'string' || typeof v === 'number') params[k] = v;
  try {
    return formatMessage(ERRORS[e.code].key, params);
  } catch {
    return e.message;
  }
}

/** detail.problems(어긴 규칙) — 글자 배열 또는 글자 하나 */
function problemsOf(detail: unknown): string[] | null {
  if (!isRecord(detail)) return null;
  const p = detail.problems;
  if (typeof p === 'string' && p) return [p];
  if (Array.isArray(p) && p.length && p.every((x) => typeof x === 'string')) return p as string[];
  return null;
}

/** 로그인 실패 → #lg-err 문구 · 칸. r이 없으면 요청이 예외로 끝난 것 */
export function loginFailure(r?: Failed): LoginFailure {
  if (!r) return { text: failureText('로그인') };
  const { status, error: e } = r;
  if (rawCodeOf(e) !== null) return status === 401 ? { text: formatMessage('error.auth.invalidCredentials'), field: 'pw' } : { text: failureText('로그인') };
  switch (e.code) {
    case 'AUTH_INVALID_CREDENTIALS':
      return { text: formatMessage('error.auth.invalidCredentials'), field: 'pw' };
    case 'AUTH_ACCOUNT_LOCKED':
    case 'AUTH_ACCOUNT_STOPPED':
    case 'AUTH_ACCOUNT_EXPIRED':
    case 'AUTH_TEMP_PASSWORD_EXPIRED':
      return { text: domainText(e) };
    default:
      return { text: failureText('로그인', e) };
  }
}

/** 임시 비밀번호 변경 실패 → 변경 폼에 남을지 · 로그인 폼으로 돌아갈지 + 문구(목업 99 ~ 106줄) */
export function changeFailure(r?: Failed): ChangeFailure {
  const stay = (text: string): ChangeFailure => ({ stage: 'change', text, field: 'n1' });
  if (!r) return stay(failureSentence(CHANGE_HEAD));
  const { status, error: e } = r;
  const raw = rawCodeOf(e);
  switch (raw ?? e.code) {
    case 'AUTH_PASSWORD_WEAK': {
      const p = problemsOf(e.detail);
      return stay(p ? `비밀번호 규칙: ${p.join(' · ')}` : e.message);
    }
    case 'weak_password':
      return stay(`비밀번호 규칙: ${pwRuleText()}`);
    case 'AUTH_PASSWORD_SAME':
    case 'same_password':
      return stay('이전 비밀번호와 같습니다');
    case 'AUTH_TEMP_PASSWORD_EXPIRED':
      return { stage: 'login', text: formatMessage('error.auth.tempPasswordExpired') };
    case 'AUTH_PASSWORD_MISMATCH':
    case 'wrong_password':
      return { stage: 'login', text: STATE_CHANGED };
  }
  // 그 밖의 401 — 재발급 · 회수 · 중지 · 세션 만료(지금 서버는 모두 unauthenticated)
  if (status === 401) return { stage: 'login', text: STATE_CHANGED };
  return stay(failureSentence(CHANGE_HEAD, raw === null ? e : undefined));
}

/** 변경 전용 세션(설계 §13.6 · guards.ts 45줄)이 막은 요청인가 — domain code로만 안다(소문자 forbidden은 서버 문구가 없어 권한 거부와 구분 불가) */
export function isPwChangeOnly(status: number, e: { code: string }): boolean {
  return status === 403 && e.code === 'SESSION_PASSWORD_CHANGE_REQUIRED';
}

/** 마이페이지 비밀번호 변경 실패 — session = 나를 다시 읽어 SessionGate 갈래로, show = #s-err 문구(+ 포커스할 칸) */
/** actor = 행위자 거절(409 SESSION_ACTOR_MISMATCH) — 셸이 다시 확인 · 안내, 화면은 보이지 않는다(TP3003-02) */
export type MyPwFailure = { kind: 'session' } | { kind: 'actor' } | { kind: 'show'; text: string; field?: 'cur' | 'n1' };

/**
 * 마이페이지 비밀번호 변경 실패 해석(목업 mypage.html 139 ~ 143줄) — 임시 비밀번호 단계(changeFailure)와 뜻이 다르다:
 * 여기서 MISMATCH는 지금 비밀번호 칸을 다시 입력하게 하고, 401 · 변경 전용 세션만 세션 갈래로 간다.
 */
export function myPwFailure(r?: Failed): MyPwFailure {
  const show = (text: string, field?: 'cur' | 'n1'): MyPwFailure => (field ? { kind: 'show', text, field } : { kind: 'show', text });
  if (!r) return show(failureSentence(CHANGE_HEAD));
  const { status, error: e } = r;
  // 상태 401(무슨 code든) 또는 상태 403 + 정확한 변경 전용 코드만 — 500 등에 코드가 섞여도 세션 갈래가 아니다(TP109-19)
  if (status === 401 || isPwChangeOnly(status, e)) return { kind: 'session' };
  if (actorRefused(r)) return { kind: 'actor' };
  const raw = rawCodeOf(e);
  switch (raw ?? e.code) {
    case 'AUTH_PASSWORD_MISMATCH':
    case 'wrong_password':
      return show('지금 비밀번호가 맞지 않습니다', 'cur');
    case 'AUTH_PASSWORD_WEAK': {
      const p = problemsOf(e.detail);
      return show(p ? `비밀번호 규칙: ${p.join(' · ')}` : e.message, 'n1');
    }
    case 'weak_password':
      return show(`비밀번호 규칙: ${myPwRuleText()}`, 'n1');
    case 'AUTH_PASSWORD_SAME':
    case 'same_password':
      return show('지금 비밀번호와 같습니다', 'n1');
  }
  return show(failureSentence(CHANGE_HEAD, raw === null ? e : undefined));
}
