// T-P4-009a — 임시 저장소 의존 패키지 잇기: 복사된 trace-lib 가 typescript 를 찾고, 지워도 실제 설치는 남는다
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { linkDeps, removeRepo } from './temp-repo-deps';

const realTs = dirname(createRequire(import.meta.url).resolve('typescript/package.json'));
const traceLib = readFileSync(new URL('../trace-lib.mjs', import.meta.url));

describe('[T-P4-009a] 임시 저장소 typescript 잇기', () => {
  const copy = () => {
    const root = mkdtempSync(join(tmpdir(), 'neodb-deps-'));
    mkdirSync(join(root, 'scripts'));
    writeFileSync(join(root, 'scripts', 'trace-lib.mjs'), traceLib);
    return root;
  };
  const load = (root: string) => spawnSync(process.execPath, ['--input-type=module', '-e', "await import('./scripts/trace-lib.mjs'); console.log('ok')"], { cwd: root, encoding: 'utf8' });

  it('잇지 않으면 복사된 trace-lib 는 typescript 를 못 찾는다(RED 재현)', () => {
    const root = copy();
    try {
      const r = load(root);
      expect(r.status).not.toBe(0);
      expect(r.stderr).toMatch(/Cannot find package 'typescript'/);
    } finally { removeRepo(root); }
  });

  it('이으면 불러오고, 지우면 임시 저장소만 사라지고 실제 typescript 는 남는다', () => {
    const root = copy();
    linkDeps(root);
    linkDeps(root); // 두 번 불러도 괜찮다
    const r = load(root);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout.trim()).toBe('ok');
    removeRepo(root);
    expect(existsSync(root)).toBe(false);
    expect(existsSync(join(realTs, 'package.json'))).toBe(true);
    expect(existsSync(join(realTs, 'lib', 'typescript.js'))).toBe(true);
  });
});
