// 관문 실행 막기(TP113-08 · T-P1-13 수정 3 · 4) — playwright.config.ts 가 시작 전에 부른다.
// 규칙은 ./e2e-guard-rules.mjs 한 곳 — scripts/test-record.mjs(일반 Node ESM)도 같은 규칙으로 기록을 쓰기 전에 거부한다.
export { FAIL_VARS, gateRunProblems } from './e2e-guard-rules.mjs';
