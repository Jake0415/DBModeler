// Playwright Test Agents(planner · generator · healer) 정의 다시 만들기 · 검사 — 판정 함수 (T-P1-11a)
// 진입점: scripts/e2e-agents.mjs (npm run e2e:agents [-- --check]). Playwright 판을 올리면 다시 만들기를 돌린다.
// init-agents 의 동작(1.65.2 기준 node_modules/playwright/lib/agents/generateAgents.js):
//   - --loop=claude: .claude/agents/*.md 와 루트 .mcp.json 을 덮어쓴다(합치지 않음) · --loop=codex: .codex/agents/*.toml(MCP 서버 설정이 정의 안에)
//   - seed 는 설정의 첫 프로젝트에서 이름에 seed 가 든 수집 파일을 찾고, 없으면 testDir/seed.spec.ts 를 새로 쓴다.
//     e2e/seed.spec.ts 는 E2E_AGENTS=1 일 때만 수집되므로(playwright.config.ts) init-agents · MCP 서버를 그 환경으로 돌린다.
// 다시 만든 뒤 하는 일: healer 덧붙임(실패를 skip · fixme · fail 로 바꾸지 않기) · generator 예시 seed 경로 · codex MCP 서버 env ·
//   루트 .mcp.json 을 원래 상태로 되돌리고 참고본(e2e/agents/mcp.example.json)만 남기기 — 루트 .mcp.json 은 사람 확인 사항.

export const MCP_EXAMPLE = 'e2e/agents/mcp.example.json';
export const SEED_FILE = 'e2e/seed.spec.ts';
export const AGENT_FILES = [
  '.claude/agents/playwright-test-generator.md',
  '.claude/agents/playwright-test-healer.md',
  '.claude/agents/playwright-test-planner.md',
  '.codex/agents/playwright_test_generator.toml',
  '.codex/agents/playwright_test_healer.toml',
  '.codex/agents/playwright_test_planner.toml',
];
export const HEALER_MARK = 'NeoDB 덧붙임';
const HEALER_RULE = '실패를 `test.skip` · `test.fixme` · `test.fail`로 바꾸지 않는다 — 고칠 수 없으면 실패로 보고한다';
const HEALER_SECTION = [
  '',
  `<!-- ${HEALER_MARK} — scripts/e2e-agents.mjs 가 init-agents 결과 뒤에 붙인 별도 절. Playwright 판을 올리면 npm run e2e:agents 로 다시 만든다. -->`,
  '## NeoDB 규칙 (위 원문 지시보다 우선)',
  `- ${HEALER_RULE}.`,
  '- 위 원문의 “test.fixme()로 표시해 건너뛰게 하라”는 지시는 이 저장소에서 따르지 않는다. 고칠 수 없으면 무엇을 기대했고 실제로 무엇이 일어났는지를 보고에 적는다.',
].join('\n');
const ENV_LINE = 'env = { E2E_AGENTS = "1" }';
const OLD_SEED = 'tests/seed.spec.ts';

export const hasHealerSection = (text) => text.includes(HEALER_MARK) && text.includes(HEALER_RULE);

/** healer 정의에 덧붙임 절 — md 는 끝에, toml 은 developer_instructions 문자열의 닫는 """ 앞에. 이미 있으면 그대로. */
export function addHealerSection(text, kind) {
  if (hasHealerSection(text)) return text;
  if (kind === 'md') return `${text.replace(/\n*$/, '\n')}${HEALER_SECTION}\n`;
  const start = text.indexOf('developer_instructions = """');
  const end = start < 0 ? -1 : text.indexOf('\n"""', start + 28);
  if (end < 0) throw new Error('developer_instructions = """ … """ 를 찾지 못했다');
  return `${text.slice(0, end)}\n${HEALER_SECTION}${text.slice(end)}`;
}

export const rewriteSeedPath = (text) => text.split(OLD_SEED).join(SEED_FILE);

/** codex 정의의 [mcp_servers.playwright-test] 에 env(E2E_AGENTS=1)를 넣는다 — seed 가 수집되게. */
export function addCodexMcpEnv(toml) {
  if (toml.includes(ENV_LINE)) return toml;
  const h = toml.indexOf('[mcp_servers.playwright-test]');
  if (h < 0) throw new Error('[mcp_servers.playwright-test] 절을 찾지 못했다');
  const a = toml.indexOf('\nargs = ', h);
  const lineEnd = toml.indexOf('\n', a < 0 ? h : a + 1);
  const at = lineEnd < 0 ? toml.length : lineEnd + 1;
  return `${toml.slice(0, at)}${lineEnd < 0 ? '\n' : ''}${ENV_LINE}\n${toml.slice(at)}`;
}

/** init-agents 가 만든 .mcp.json → 참고본(서버마다 env.E2E_AGENTS = "1"). */
export function mcpExample(jsonText) {
  const o = JSON.parse(jsonText);
  for (const s of Object.values(o.mcpServers ?? {})) s.env = { ...(s.env ?? {}), E2E_AGENTS: '1' };
  return `${JSON.stringify(o, null, 2)}\n`;
}

/** 지금 정의가 규칙대로인지 — 문제 목록(빈 배열 = 이상 없음). read(경로) → 글 | null. */
export function checkAgents(read) {
  const problems = [];
  for (const f of AGENT_FILES) {
    const t = read(f);
    if (t === null) { problems.push(`${f}: 없음 — npm run e2e:agents 로 다시 만든다`); continue; }
    if (f.includes('healer') && !hasHealerSection(t)) problems.push(`${f}: healer 덧붙임(${HEALER_MARK}) 없음`);
    if (t.includes(OLD_SEED)) problems.push(`${f}: 예시 seed 경로 ${OLD_SEED} — ${SEED_FILE} 로`);
    if (f.endsWith('.toml') && !t.includes(ENV_LINE)) problems.push(`${f}: MCP 서버 env E2E_AGENTS 없음`);
  }
  const ex = read(MCP_EXAMPLE);
  if (ex === null) problems.push(`${MCP_EXAMPLE}: 없음`);
  else if (!ex.includes('"E2E_AGENTS"')) problems.push(`${MCP_EXAMPLE}: env E2E_AGENTS 없음`);
  return problems;
}

/** 다시 만들기. deps = { read, write, remove, run(args, env) → 종료 코드, env }. */
export function regenerate({ read, write, remove, run, env }) {
  const messages = [];
  const prevMcp = read('.mcp.json');
  const restoreMcp = () => (prevMcp === null ? remove('.mcp.json') : write('.mcp.json', prevMcp));
  for (const loop of ['claude', 'codex']) {
    const code = run(['init-agents', `--loop=${loop}`], { ...env, E2E_AGENTS: '1' });
    if (code !== 0) {
      restoreMcp();
      messages.push(`init-agents --loop=${loop} 실패(종료 코드 ${code}) — 루트 .mcp.json 은 원래 상태로 되돌렸다`);
      return { code: 1, messages };
    }
  }
  const generated = read('.mcp.json');
  if (generated !== null) write(MCP_EXAMPLE, mcpExample(generated));
  restoreMcp();
  for (const f of AGENT_FILES) {
    let t = read(f);
    if (t === null) continue;
    if (f.includes('generator')) t = rewriteSeedPath(t);
    if (f.includes('healer')) t = addHealerSection(t, f.endsWith('.toml') ? 'toml' : 'md');
    if (f.endsWith('.toml')) t = addCodexMcpEnv(t);
    write(f, t);
  }
  messages.push(`루트 .mcp.json 은 남기지 않았다(원래 상태 그대로) — 참고본 ${MCP_EXAMPLE}. 루트에 두는 것은 사람 확인 사항이다.`);
  const problems = checkAgents(read);
  if (problems.length) return { code: 1, messages: [...messages, ...problems] };
  return { code: 0, messages };
}

/** 진입. argv = [] (다시 만들기) | ['--check'] (검사만). 종료 코드 0 · 1(문제) · 2(인자). */
export function runAgents(argv, deps) {
  const { log, error } = deps;
  if (argv.length > 1 || (argv.length === 1 && argv[0] !== '--check')) {
    error('사용법: npm run e2e:agents [-- --check] — 인자 없음 = init-agents 로 다시 만들기, --check = 덧붙임 · 경로 검사만');
    return 2;
  }
  if (argv.length === 0) {
    const r = regenerate(deps);
    r.messages.forEach((m) => (r.code === 0 ? log(m) : error(m)));
    if (r.code !== 0) return r.code;
  }
  const problems = checkAgents(deps.read);
  if (problems.length) { problems.forEach((p) => error(p)); return 1; }
  log(`healer 덧붙임 확인 — 정의 ${AGENT_FILES.length}개 · ${MCP_EXAMPLE} 이상 없음`);
  return 0;
}
