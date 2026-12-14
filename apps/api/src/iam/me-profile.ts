import { createHash } from 'node:crypto';
import { BREAK_GLASS_AUDIT_ACT } from '@neodb/domain';

/**
 * 마이페이지 › 프로필 · 보안(T-P4-203b · F-1441) 순수 함수 — DB 없음.
 * 검사 규칙 · 문구는 목업 mypage.html 174 ~ 179줄(PROF_CHECK) 그대로(화면 apps/web myRules.checkProfile과 같은 규칙).
 */

export const PROFILE_TEXT = {
  dispRequired: '표시 이름을 입력하세요',
  phoneFormat: '전화번호 형식이 맞지 않습니다 (예: 010-1234-5678, 02-123-4567)',
  mailFormat: '이메일 형식이 맞지 않습니다',
  mailTaken: '다른 사용자가 쓰는 이메일입니다',
} as const;

const PHONE_RE = /^(02-\d{3,4}|0\d{2}-\d{3,4})-\d{4}$/;
const MAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** 본문 칸 길이 한도(계약 MyProfileBody maxLength) — 넘으면 형식 오류가 아니라 잘못된 요청 */
const MAX = { dispName: 100, phone: 20, mail: 254 } as const;

export interface ProfileInput { dispName: string; phone: string; mail: string }
export type ProfileParse =
  | { ok: true; value: ProfileInput }
  | { ok: false; kind: 'malformed' }
  | { ok: false; kind: 'invalid'; code: 'VALIDATION_REQUIRED_INPUT' | 'VALIDATION_FORMAT'; field: keyof ProfileInput; message: string };

/** 이메일 비교 · 저장 꼴 — 앞뒤 공백 지움 · 소문자(목업 saveProfile toLowerCase) */
export const normMail = (v: string): string => v.trim().toLowerCase();

/**
 * 저장 본문 검사 — 세 칸 모두 문자열(다른 칸이 있으면 잘못된 요청). 앞뒤 공백을 지운 값으로 목업 순서(표시 이름 → 전화 → 메일) 첫 오류.
 * 중복 메일은 DB가 필요해 서비스가 본다.
 */
export function parseProfileBody(body: unknown): ProfileParse {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, kind: 'malformed' };
  const b = body as Record<string, unknown>;
  const keys = Object.keys(b);
  if (keys.some((k) => !(k in MAX))) return { ok: false, kind: 'malformed' };
  for (const k of Object.keys(MAX) as Array<keyof typeof MAX>) if (typeof b[k] !== 'string' || (b[k] as string).length > MAX[k]) return { ok: false, kind: 'malformed' };
  const value = { dispName: (b.dispName as string).trim(), phone: (b.phone as string).trim(), mail: normMail(b.mail as string) };
  if (!value.dispName) return { ok: false, kind: 'invalid', code: 'VALIDATION_REQUIRED_INPUT', field: 'dispName', message: PROFILE_TEXT.dispRequired };
  if (!PHONE_RE.test(value.phone)) return { ok: false, kind: 'invalid', code: 'VALIDATION_FORMAT', field: 'phone', message: PROFILE_TEXT.phoneFormat };
  if (!MAIL_RE.test(value.mail)) return { ok: false, kind: 'invalid', code: 'VALIDATION_FORMAT', field: 'mail', message: PROFILE_TEXT.mailFormat };
  return { ok: true, value };
}

/** 세션 행 ID(토큰의 SHA-256) → 화면에 보이는 세션 id. 한 번 더 해시해 토큰 해시(쿠키로 세션을 찾는 키)를 밖에 내지 않는다 */
export const publicSessionId = (rowId: string): string => createHash('sha256').update(`neodb-me-session:${rowId}`).digest('hex').slice(0, 32);

const OS: Array<[RegExp, string]> = [
  [/Windows/i, 'Windows'],
  [/iPhone|iPad|iPod/i, 'iOS'],
  [/Mac OS X|Macintosh/i, 'macOS'],
  [/Android/i, 'Android'],
  [/CrOS/i, 'ChromeOS'],
  [/Linux/i, 'Linux'],
];
/** 순서가 중요하다 — Edge · Opera · Whale 글자에는 Chrome도, Chrome에는 Safari도 들어 있다 */
const BROWSER: Array<[RegExp, string]> = [
  [/Edg(e|A|iOS)?\//, 'Edge'],
  [/OPR\/|Opera/, 'Opera'],
  [/Whale\//, 'Whale'],
  [/Firefox\/|FxiOS\//, 'Firefox'],
  [/Chrome\/|CriOS\//, 'Chrome'],
  [/Safari\//, 'Safari'],
];
export const UNKNOWN_DEVICE = '알 수 없는 기기';
/** User-Agent → ‘Windows · Chrome’(목업 88 ~ 90줄 꼴). 하나만 알면 그것만, 둘 다 모르면 ‘알 수 없는 기기’ */
export function deviceOf(ua: string | null | undefined): string {
  if (!ua) return UNKNOWN_DEVICE;
  const os = OS.find(([re]) => re.test(ua))?.[1];
  const br = BROWSER.find(([re]) => re.test(ua))?.[1];
  return [os, br].filter(Boolean).join(' · ') || UNKNOWN_DEVICE;
}

/** 최근 로그인에 넣는 감사 행(act → 결과) — 로그인(auth.controller) · SSO(sso.service) · 비상 로그인(domain BREAK_GLASS_AUDIT_ACT) */
export const LOGIN_ACTS: Readonly<Record<string, 'ok' | 'failed'>> = Object.freeze({
  로그인: 'ok',
  'SSO 로그인': 'ok',
  [BREAK_GLASS_AUDIT_ACT]: 'ok',
  '로그인 실패': 'failed',
  '계정 잠김': 'failed',
  'SSO 로그인 실패': 'failed',
  '비상 로그인 거절': 'failed',
});
export const RECENT_LOGINS = 5;
