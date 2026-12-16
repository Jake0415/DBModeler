// T-P4-G4F8 — Vitest 파일 모듈 캐시(fsModuleCache)는 체크아웃마다 따로 둔다.
// 기본 위치(node_modules/.vitest-cache)는 worktree들이 junction으로 같이 쓰는 main의 node_modules 안이라,
// 다른 worktree에서 변환된 모듈(import가 그 worktree 절대 경로로 풀림)을 main이 그대로 써서
// @neodb/api-client를 다른 worktree의 낡은 dist에서 불러왔다(main G4 6회째 — mypage 시험 34건 실패).
import { describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
import { configCheckoutRoot } from '../vitest-config-root.mjs';
import base from '../../vitest.config';
import slow from '../../vitest.slow.config';
import integration from '../../vitest.integration.config';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

describe('Vitest 모듈 캐시 위치 — 체크아웃마다 따로(T-P4-G4F8)', () => {
  for (const [name, cfg] of [['vitest.config.ts', base], ['vitest.slow.config.ts', slow], ['vitest.integration.config.ts', integration]] as const) {
    it(`${name}: fsModuleCachePath가 이 체크아웃 안 · node_modules 밖`, () => {
      const p = cfg.test?.fsModuleCachePath;
      expect(typeof p).toBe('string');
      // F-1479 — relative() 대신 기대 경로 <체크아웃>/.vitest-cache 와 직접 비교(대소문자 · 구분자는 resolve로 맞춤)
      expect(resolve(p!)).toBe(resolve(root, '.vitest-cache'));
      expect(resolve(p!).split(sep)).not.toContain('node_modules');
    });
  }

  it('[F-1478][TP4G4F8-02] 스파이크 설정(spikes/collab-pin)도 자기 폴더 안 · node_modules 밖', async () => {
    const spike = (await import('../../spikes/collab-pin/vitest.config')).default as { test?: { fsModuleCachePath?: string } };
    const p = spike.test?.fsModuleCachePath;
    expect(typeof p).toBe('string');
    expect(resolve(p!)).toBe(resolve(root, 'spikes', 'collab-pin', '.vitest-cache'));
    expect(resolve(p!).split(sep)).not.toContain('node_modules');
  });

  it('캐시 폴더는 git에 들어가지 않는다(.gitignore)', () => {
    const lines = readFileSync(resolve(root, '.gitignore'), 'utf8').split(/\r?\n/).map((l) => l.trim());
    expect(lines).toContain('.vitest-cache/');
  });
});

describe('[F-1481][TP4G4F8-R101] 설정 파일 기준 체크아웃 루트 — import.meta.url 이 file: 이 아니어도 실행 위치(cwd)에 기대지 않는다', () => {
  it('file: URL 이면 그 파일의 폴더', () => {
    expect(configCheckoutRoot({ url: pathToFileURL(join(root, 'vitest.config.ts')).href }, join(root, 'scripts'))).toBe(root);
  });

  it('file: 가 아니면 import.meta.dirname(있으면) — scripts/ 에서 돌려도 루트', () => {
    expect(configCheckoutRoot({ url: 'http://localhost:3000/vitest.config.ts', dirname: root }, join(root, 'scripts'))).toBe(root);
  });

  it('file: 도 dirname 도 없으면 실행 위치에서 위로 올라가 설정 파일이 있는 체크아웃 루트', () => {
    for (const cwd of [join(root, 'scripts'), join(root, 'scripts', 'test'), root]) {
      expect(configCheckoutRoot({ url: '/@fs/vitest.config.ts' }, cwd, 'vitest.config.ts'), cwd).toBe(root);
      expect(configCheckoutRoot({ url: 'about:blank' }, cwd, 'vitest.integration.config.ts'), cwd).toBe(root);
    }
  });

  it('위로 올라가도 못 찾으면 조용히 cwd 를 쓰지 않고 원인을 말하며 멈춘다', () => {
    const outside = mkdtempSync(join(tmpdir(), 'neodb-cfgroot-'));
    try {
      expect(() => configCheckoutRoot({ url: 'about:blank' }, outside, 'vitest.config.ts')).toThrow(/체크아웃 루트.*vitest\.config\.ts/);
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });
});
