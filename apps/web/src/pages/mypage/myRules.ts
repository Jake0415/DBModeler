/**
 * 마이페이지 순수 판정(T-P4-203) — 목업 mypage.html 147(전화번호) · 174 ~ 179(프로필 검사) · 194 ~ 210(요청) · 291 ~ 292(계정 줄) · 307 ~ 308(위임)줄.
 * 문구는 목업 그대로, 서버와 같은 문구는 @neodb/domain에서 가져온다.
 */
import type { ApiError, MyAccount } from '@neodb/api-client';
import { ACCT_KIND, DELEG_DENY_TEXT, ROLE_CHANGE_SENT, UNTIL_WARN_DAYS, myScopeLine, type DelegDeny } from '@neodb/domain';
import { josaM } from '../system/areaRules';

/* ---------- 연락처 · 표시 이름(목업 147 · 174 ~ 179줄) ---------- */

/** 전화번호 — 숫자만(최대 11자리) + 하이픈. 02로 시작하면 지역번호 2자리, 그 밖은 3자리 */
export function fmtPhone(v: string): string {
  const d = v.replace(/\D/g, '').slice(0, 11);
  const a = d.startsWith('02') ? 2 : 3;
  if (d.length <= a) return d;
  if (d.length < a + 5) return `${d.slice(0, a)}-${d.slice(a)}`;
  return `${d.slice(0, a)}-${d.slice(a, d.length - 4)}-${d.slice(-4)}`;
}

export type ProfField = 'disp' | 'phone' | 'mail';
export interface ProfValues {
  disp: string;
  phone: string;
  mail: string;
}
const PHONE_RE = /^(02-\d{3,4}|0\d{2}-\d{3,4})-\d{4}$/;
const MAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** 칸 순서(표시 이름 · 전화 · 메일 — 목업 PROF_CHECK)대로 오류 — otherMails = 다른 사용자의 이메일(대소문자 무시) */
export function checkProfile(v: ProfValues, otherMails: readonly string[]): Array<[ProfField, string]> {
  const out: Array<[ProfField, string]> = [];
  const disp = v.disp.trim();
  const phone = v.phone.trim();
  const mail = v.mail.trim();
  if (!disp) out.push(['disp', '표시 이름을 입력하세요']);
  if (!PHONE_RE.test(phone)) out.push(['phone', '전화번호 형식이 맞지 않습니다 (예: 010-1234-5678, 02-123-4567)']);
  if (!MAIL_RE.test(mail)) out.push(['mail', '이메일 형식이 맞지 않습니다']);
  else if (otherMails.some((m) => m.toLowerCase() === mail.toLowerCase())) out.push(['mail', '다른 사용자가 쓰는 이메일입니다']);
  return out;
}

/* ---------- 이름 · 부서 수정 요청(목업 200줄) ---------- */

/** 창 안 오류 — 빈 칸 · 바뀐 것 없음 · 사유 없음(빈 글자 = 통과) */
export function profileReqError(v: { name: string; org: string; why: string }, cur: { name: string; org: string }): string {
  const nm = v.name.trim();
  const og = v.org.trim();
  if (!nm) return '이름을 입력하세요';
  if (!og) return '부서명을 입력하세요';
  if (nm === cur.name && og === cur.org) return '바뀐 내용이 없습니다 — 이름이나 부서명을 고치세요';
  if (!v.why.trim()) return '사유를 입력하세요';
  return '';
}

const PROFILE_TITLE = '이름 · 부서 수정 — ';
/** 요청 상태 줄의 바뀌는 것(서버 제목 ‘이름 · 부서 수정 — {바뀌는 것}’) */
export const profileReqText = (r: { title: string }): string => (r.title.startsWith(PROFILE_TITLE) ? r.title.slice(PROFILE_TITLE.length) : r.title);

/* ---------- 역할 변경 요청(목업 206 · 210줄) ---------- */

/** 요청 역할 글자(서버 제목 ‘역할 · 담당 변경 요청 — {이름}: {역할}’의 뒤) */
export function roleReqLabel(r: { title: string }): string {
  const i = r.title.indexOf(': ');
  return i < 0 ? r.title : r.title.slice(i + 2);
}
/** 요청 토스트 ‘{역할}을/를 관리자에게 요청했습니다 — …’(목업 josa — 받침이 없거나 한글이 아니면 ‘를’) */
export const roleReqToast = (label: string): string => `${josaM(label, '을/를')} ${ROLE_CHANGE_SENT}`;
/** 처리할 다른 관리자가 없음(응답 confirmers 0 — 계약 org-contract 화면 경고 · 목업 205줄) — 요청은 남았다 */
export const NO_CONFIRMER = '요청을 남겼지만 처리할 다른 관리자가 없습니다 — 관리자 지정이 필요합니다';

const p2 = (n: number) => String(n).padStart(2, '0');
/** 요청 시각 — YYYY-MM-DD HH:mm(이 기기 시간대, 목업 nowStr) */
export function fmtReqAt(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
}

/* ---------- 계정 줄(목업 291 · 292줄) ---------- */

type AcctIn = Pick<MyAccount, 'kind' | 'project' | 'until' | 'daysLeft' | 'viewScope' | 'viewScopeException' | 'viewWhy'>;
/** 첫 줄 — ‘{종류} · 사업 {이름}’ + 사용 기한 · D-n(30일 이하) */
export function acctLine(a: Pick<MyAccount, 'kind' | 'project' | 'until' | 'daysLeft'>): { head: string; until: string | null; dn: number | null } {
  return {
    head: `${ACCT_KIND[a.kind]}${a.project ? ` · 사업 ${a.project.name}` : ''}`,
    until: a.until,
    dn: a.until && a.daysLeft !== null && a.daysLeft <= UNTIL_WARN_DAYS ? a.daysLeft : null,
  };
}
/** 조회 범위 — ‘기관 전체 (예외 — 사유)’ 또는 ‘담당 시스템만 — 외주 기본’(앞에 ‘조회 범위: ’는 화면이 붙인다) */
export const scopeLine = (a: AcctIn): string => myScopeLine(a).replace(/^조회 범위: /, '');

/* ---------- 결재 위임(목업 307 · 308줄) ---------- */

/** 보내기 전 검사 — 대리인 · 시작일 · 종료일 중 빈 값이 있거나 종료일이 시작일보다 앞 */
export const delegClientDeny = (b: { to: string; from: string; until: string }): 'bad_period' | null => (!b.to || !b.from || !b.until || b.until < b.from ? 'bad_period' : null);

const REASONS = Object.keys(DELEG_DENY_TEXT) as DelegDeny[];
/** 서버 거절 → 토스트 문구(목업 그대로) · 후보 목록을 다시 읽을지(not_candidate — 목업 ‘목록 다시 그림’ · not_approver — 행 숨김) */
export function delegFailText(e: Pick<ApiError, 'code' | 'message' | 'detail' | 'field'> | undefined): { text: string; reload: boolean } {
  if (!e) return { text: '저장하지 않았습니다 — 다시 하세요', reload: false };
  const reason = (e.detail as { reason?: unknown } | undefined)?.reason;
  const r = REASONS.find((x) => x === reason) ?? (e.code === 'VALIDATION_FORMAT' && e.field === 'until' ? 'bad_period' : null);
  if (!r) return { text: e.message, reload: false };
  return { text: DELEG_DENY_TEXT[r], reload: r === 'not_candidate' || r === 'not_approver' };
}

/* ---------- 보안(목업 136줄) ---------- */

/** 마지막 비밀번호 변경일 — 오늘 − pwAgeDays(Me), 모르면 ‘—’ */
export function pwChangedAt(ageDays: number | null, today: string): string {
  if (ageDays === null) return '—';
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ageDays);
  return d.toISOString().slice(0, 10);
}
