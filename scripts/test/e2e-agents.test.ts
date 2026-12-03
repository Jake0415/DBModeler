// T-P1-11a — Playwright Test Agents 정의 다시 만들기 · 검사(scripts/e2e-agents-lib.mjs)
// healer(claude · codex) 덧붙임: 실패를 test.skip · test.fixme · test.fail 로 바꾸지 않는다. 덧붙임이 빠지면 --check 가 실패(종료 1).
// init-agents 는 .mcp.json 을 덮어쓰고 seed 를 못 찾으면 기본 seed 를 새로 쓴다 — 다시 만들기가 루트 .mcp.json 을 되돌리고 참고본만 남기는지 본다.
import { describe, expect, it } from 'vitest';
import {
  AGENT_FILES, HEALER_MARK, MCP_EXAMPLE, addCodexMcpEnv, addHealerSection, checkAgents, hasHealerSection, mcpExample,
  regenerate, rewriteSeedPath, runAgents,
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
} from '../e2e-agents-lib.mjs';

const MD = '---\nname: playwright-test-healer\n---\n\nYou are the Playwright Test Healer.\n- mark this test as test.fixme()\n';
const TOML = 'name = "playwright_test_healer"\ndeveloper_instructions = """\nYou are the Playwright Test Healer.\n"""\n\n[mcp_servers.playwright-test]\ncommand = "cmd"\nargs = ["/c", "npx", "playwright", "run-test-mcp-server"]\nenabled_tools = ["test_run"]\n';
const GEN = '**Seed:** `tests/seed.spec.ts`\n// seed: tests/seed.spec.ts\n';
const MCP = JSON.stringify({ mcpServers: { 'playwright-test': { command: 'cmd', args: ['/c', 'npx', 'playwright', 'run-test-mcp-server'] } } }, null, 2);

describe('e2e:agents — 판정 함수', () => {
  it('healer .md 끝에 한국어 덧붙임 절을 붙인다(표시 주석 · 다시 붙여도 한 번)', () => {
    const once = addHealerSection(MD, 'md');
    expect(once.startsWith(MD)).toBe(true);
    expect(once).toContain(HEALER_MARK);
    expect(once).toMatch(/실패를 `test\.skip` · `test\.fixme` · `test\.fail`로 바꾸지 않는다 — 고칠 수 없으면 실패로 보고한다/);
    expect(addHealerSection(once, 'md')).toBe(once);
    expect(hasHealerSection(once)).toBe(true);
    expect(hasHealerSection(MD)).toBe(false);
  });

  it('healer .toml 은 developer_instructions 문자열 안(닫는 """ 앞)에 붙인다 — 뒤 [mcp_servers] 는 그대로', () => {
    const out = addHealerSection(TOML, 'toml');
    const body = out.slice(out.indexOf('"""') + 3, out.indexOf('\n"""\n'));
    expect(body).toContain(HEALER_MARK);
    expect(out.endsWith(TOML.slice(TOML.indexOf('\n"""\n')))).toBe(true);
    expect(addHealerSection(out, 'toml')).toBe(out);
    expect(() => addHealerSection('name = "x"\n', 'toml')).toThrow(/developer_instructions/);
  });

  it('표시 주석만 있고 규칙 문장이 빠지면 덧붙임 없음으로 본다', () => {
    expect(hasHealerSection(`${MD}\n${HEALER_MARK}\n`)).toBe(false);
  });

  it('generator 예시의 seed 경로를 실제 seed(e2e/seed.spec.ts)로', () => {
    expect(rewriteSeedPath(GEN)).toBe('**Seed:** `e2e/seed.spec.ts`\n// seed: e2e/seed.spec.ts\n');
  });

  it('codex 정의의 MCP 서버에 E2E_AGENTS=1 환경을 넣는다(seed 수집 조건 — 다시 넣어도 한 번)', () => {
    const out = addCodexMcpEnv(TOML);
    expect(out).toContain('args = ["/c", "npx", "playwright", "run-test-mcp-server"]\nenv = { E2E_AGENTS = "1" }\n');
    expect(addCodexMcpEnv(out)).toBe(out);
    expect(() => addCodexMcpEnv('name = "x"\n')).toThrow(/mcp_servers/);
  });

  it('MCP 참고본: 서버마다 env.E2E_AGENTS = "1" · 끝 줄바꿈', () => {
    const ex = JSON.parse(mcpExample(MCP));
    expect(ex.mcpServers['playwright-test'].env).toEqual({ E2E_AGENTS: '1' });
    expect(ex.mcpServers['playwright-test'].args).toEqual(['/c', 'npx', 'playwright', 'run-test-mcp-server']);
    expect(mcpExample(MCP).endsWith('}\n')).toBe(true);
  });

  it('검사: 덧붙임 · seed 경로 · codex env · 참고본 — 빠진 것을 하나씩 문제로', () => {
    const good: Record<string, string> = {};
    for (const f of AGENT_FILES) good[f] = f.endsWith('.toml') ? addCodexMcpEnv(f.includes('healer') ? addHealerSection(TOML, 'toml') : TOML) : f.includes('healer') ? addHealerSection(MD, 'md') : MD;
    good[MCP_EXAMPLE] = mcpExample(MCP);
    expect(checkAgents((p: string) => good[p] ?? null)).toEqual([]);
    const bad = { ...good, '.claude/agents/playwright-test-healer.md': MD, '.codex/agents/playwright_test_generator.toml': GEN + TOML };
    delete (bad as Record<string, string>)[MCP_EXAMPLE];
    const problems = checkAgents((p: string) => bad[p] ?? null);
    expect(problems.join('\n')).toMatch(/playwright-test-healer\.md.*덧붙임/);
    expect(problems.join('\n')).toMatch(/playwright_test_generator\.toml.*tests\/seed\.spec\.ts/);
    expect(problems.join('\n')).toMatch(/playwright_test_generator\.toml.*E2E_AGENTS/);
    expect(problems.join('\n')).toMatch(/mcp\.example\.json.*없음/);
    expect(checkAgents(() => null).length).toBeGreaterThanOrEqual(AGENT_FILES.length);
  });
});

function fakeFs(initial: Record<string, string>) {
  const files = { ...initial };
  return {
    files,
    read: (p: string) => files[p] ?? null,
    write: (p: string, s: string) => { files[p] = s; },
    remove: (p: string) => { delete files[p]; },
  };
}
const generated = () => {
  const out: Record<string, string> = { '.mcp.json': MCP };
  for (const f of AGENT_FILES) out[f] = f.endsWith('.toml') ? (f.includes('generator') ? GEN + TOML : TOML) : f.includes('generator') ? GEN + MD : MD;
  return out;
};

describe('e2e:agents — 다시 만들기(regenerate)', () => {
  it('init-agents 를 claude · codex 로 E2E_AGENTS=1 환경에서 돌리고, 덧붙임 · 경로 · env 를 넣은 뒤 루트 .mcp.json 은 없던 상태로 지운다', () => {
    const fs = fakeFs({});
    const runs: { args: string[]; env?: Record<string, string | undefined> }[] = [];
    const run = (args: string[], env: Record<string, string | undefined>) => { runs.push({ args, env }); Object.assign(fs.files, generated()); return 0; };
    const r = regenerate({ ...fs, run, env: {} });
    expect(r.code).toBe(0);
    expect(runs.map((x) => x.args.join(' '))).toEqual(['init-agents --loop=claude', 'init-agents --loop=codex']);
    expect(runs.every((x) => x.env?.E2E_AGENTS === '1')).toBe(true);
    expect(fs.files['.mcp.json']).toBeUndefined();
    expect(JSON.parse(fs.files[MCP_EXAMPLE]).mcpServers['playwright-test'].env.E2E_AGENTS).toBe('1');
    expect(checkAgents(fs.read)).toEqual([]);
    expect(r.messages.join('\n')).toMatch(/사람 확인/);
  });

  it('원래 루트 .mcp.json 이 있었으면 그 내용 그대로 되돌린다(init-agents 의 덮어쓰기를 남기지 않는다)', () => {
    const mine = '{ "mcpServers": { "mine": { "command": "x" } } }\n';
    const fs = fakeFs({ '.mcp.json': mine });
    regenerate({ ...fs, run: () => { Object.assign(fs.files, generated()); return 0; }, env: {} });
    expect(fs.files['.mcp.json']).toBe(mine);
  });

  it('init-agents 가 실패하면 종료 1 · 루트 .mcp.json 은 되돌린다', () => {
    const fs = fakeFs({});
    const r = regenerate({ ...fs, run: () => { fs.files['.mcp.json'] = MCP; return 1; }, env: {} });
    expect(r.code).toBe(1);
    expect(fs.files['.mcp.json']).toBeUndefined();
    expect(r.messages.join('\n')).toMatch(/init-agents/);
  });

  it('runAgents: --check 는 검사만(문제 있으면 종료 1) · 인자 없으면 다시 만들기 · 그 밖 인자는 종료 2', () => {
    const out: string[] = [];
    const ok = fakeFs({});
    Object.assign(ok.files, generated());
    const base = { log: (s: string) => out.push(s), error: (s: string) => out.push(s), env: {} };
    expect(runAgents(['--check'], { ...ok, ...base, run: () => 0 })).toBe(1);
    expect(runAgents([], { ...ok, ...base, run: () => { Object.assign(ok.files, generated()); return 0; } })).toBe(0);
    expect(runAgents(['--check'], { ...ok, ...base, run: () => 0 })).toBe(0);
    expect(out.join('\n')).toMatch(/덧붙임 확인/);
    expect(runAgents(['--force'], { ...ok, ...base, run: () => 0 })).toBe(2);
  });
});
