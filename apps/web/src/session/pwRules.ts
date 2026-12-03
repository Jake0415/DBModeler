// RED 단계 빈 자리 — 구현 전
export const AUTH_DEFAULTS = { pwMin: 9, lockFails: 5, lockMin: 10 } as const;
export function pwProblems(_id: string, _pw: string, _min: number = AUTH_DEFAULTS.pwMin): string[] { return []; }
export function pwRuleText(_min: number = AUTH_DEFAULTS.pwMin): string { return ''; }
