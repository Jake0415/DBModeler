/**
 * 마이페이지 › 보안 › 비밀번호 변경 — 보내기 전 화면 검사(목업 mypage.html 139 ~ 143줄).
 * 순서: 지금 비밀번호(빈 칸 — 목업은 여기서 대조하지만 제품은 서버가 대조) → 규칙(domain passwordProblems, F-178) → 지금과 같음 → 확인 불일치.
 */
import { PASSWORD_PROBLEM_SEPARATOR, passwordProblems } from '@neodb/domain';
import { AUTH_DEFAULTS, myPwRuleText } from '../../session/pwRules';

export { myPwRuleText };

export type PwField = 'cur' | 'n1' | 'n2';
export type PwShown = { text: string; field: PwField };

export const WRONG_CURRENT = '지금 비밀번호가 맞지 않습니다';
export const SAME_AS_CURRENT = '지금 비밀번호와 같습니다';
export const MISMATCH = '새 비밀번호가 서로 다릅니다';

/** 비밀번호 규칙: … — 목업 141줄 */
export const ruleSentence = (problems: readonly string[]): string => `비밀번호 규칙: ${problems.join(PASSWORD_PROBLEM_SEPARATOR)}`;

/** 보내기 전 검사 — 통과하면 null */
export function checkPwChange(id: string, cur: string, n1: string, n2: string): PwShown | null {
  if (!cur) return { text: WRONG_CURRENT, field: 'cur' };
  const p = passwordProblems(n1, { id, min: AUTH_DEFAULTS.pwMin });
  if (p.length) return { text: ruleSentence(p.map((x) => x.text)), field: 'n1' };
  if (n1 === cur) return { text: SAME_AS_CURRENT, field: 'n1' };
  if (n1 !== n2) return { text: MISMATCH, field: 'n2' };
  return null;
}
