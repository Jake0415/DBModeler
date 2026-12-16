// T-P6-601 수정 1 [TP6601-01] — Vite 기본 설정 로더(bundle)로 설정 파일을 불러와도 체크아웃 루트가 설정 파일 쪽이어야 한다.
// 루트 package.json 에 "type" 이 없어 bundle 로더는 설정을 CommonJS 로 묶는다. 이때 통째로 넘긴 `import.meta` 는 `{}` 가 되고
// `import.meta.url` · `import.meta.dirname` 처럼 직접 읽는 곳만 실제 값으로 바뀐다. 통째로 넘기면 configCheckoutRoot 가
// 실행 위치(cwd)로 폴백해 — 다른 체크아웃(main)에서 이 worktree 설정을 절대 경로로 불러올 때 캐시 · 별칭이 그쪽을 가리켰다(F-1481 위반).
// 여기서는 다른 체크아웃처럼 보이는 가짜 폴더(vitest.config.ts · packages/ 있음)를 cwd 로 두고 실제 로더 경로로 불러온다.
import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const viteEntry = pathToFileURL(createRequire(join(root, 'package.json')).resolve('vite')).href;

type Loaded = { cache: string; alias: Record<string, string> };

function loadFrom(cwd: string, configName: string): Loaded {
  const script = [
    `const { loadConfigFromFile } = await import(${JSON.stringify(viteEntry)});`,
    `const r = await loadConfigFromFile({ command: 'serve', mode: 'test' }, ${JSON.stringify(join(root, configName))}, undefined, 'silent', undefined, 'bundle');`,
    `process.stdout.write(JSON.stringify({ cache: r.config.test.fsModuleCachePath, alias: r.config.resolve.alias }));`,
  ].join('\n');
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', script], { cwd, encoding: 'utf8', env: { ...process.env, VITEST_EXCLUDE_SLOW: '1' } });
  return JSON.parse(out) as Loaded;
}

describe('[TP6601-01] bundle 설정 로더로 다른 위치(cwd)에서 불러와도 설정 파일 쪽 체크아웃 기준', () => {
  for (const [name, aliases] of [['vitest.config.ts', ['@neodb/domain']], ['vitest.integration.config.ts', ['@neodb/domain', '@neodb/db']]] as const) {
    it(`${name}: 캐시 · 별칭이 cwd(다른 체크아웃)가 아니라 이 체크아웃`, () => {
      const other = mkdtempSync(join(tmpdir(), 'neodb-othercheckout-'));
      try {
        // 다른 체크아웃처럼 보이게 — 예전 cwd 폴백이 여기서 멈춘다
        writeFileSync(join(other, 'vitest.config.ts'), '');
        writeFileSync(join(other, 'vitest.integration.config.ts'), '');
        mkdirSync(join(other, 'packages'));
        const r = loadFrom(other, name);
        expect(resolve(r.cache)).toBe(resolve(root, '.vitest-cache'));
        for (const a of aliases) expect(resolve(r.alias[a]!)).toBe(resolve(root, 'packages', a.replace('@neodb/', ''), 'src', 'index.ts'));
      } finally {
        rmSync(other, { recursive: true, force: true });
      }
    }, 60_000);
  }
});
