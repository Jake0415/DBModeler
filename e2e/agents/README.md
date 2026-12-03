# Playwright Test Agents (T-P1-11a)

- 정의: `.claude/agents/playwright-test-{planner,generator,healer}.md` · `.codex/agents/playwright_test_{planner,generator,healer}.toml` — `npx playwright init-agents`(고정 판 1.65.2)가 만든 것에 healer 덧붙임(`NeoDB 덧붙임` 절 — 실패를 `test.skip` · `test.fixme` · `test.fail`로 바꾸지 않음)을 붙였다.
- 다시 만들기: Playwright 판을 올리면 `npm run e2e:agents`(init-agents 다시 실행 + 덧붙임 · 경로 · env), 커밋 전 `npm run e2e:agents -- --check`(덧붙임이 빠지면 종료 1).
- seed: `e2e/seed.spec.ts` — 평소 실행(`npm run e2e` · `trace:test`)에서는 모으지 않고 `E2E_AGENTS=1`일 때만 모은다(`playwright.config.ts`).
- MCP 서버: codex 정의는 정의 안에 MCP 서버(`env E2E_AGENTS=1`)를 갖고 있다. Claude 쪽은 루트 `.mcp.json`이 있어야 정의의 `mcp__playwright-test__*` 도구가 붙는데, 루트 `.mcp.json`은 저장소의 모든 Claude 세션에 MCP 서버를 붙이는 설정이라 **사람 확인 사항**이다 — 커밋하지 않고 참고본 `mcp.example.json`만 둔다(`.gitignore`에 `.mcp.json`).
