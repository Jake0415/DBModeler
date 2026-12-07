// WS Origin 검사(§13.6) — api apps/api/src/auth/guards.ts 17줄과 같은 규칙: Origin이 있으면 그 host가 요청 host와 같아야 한다.
// 해석할 수 없는 Origin(예: 'null')은 다른 출처로 본다. Origin이 없는 요청(브라우저 밖 도구)은 통과 — 쿠키 세션이 따로 판정한다.
export function originAllowed(origin: string | undefined, host: string | undefined): boolean {
  if (!origin) return true;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
