// T-P4-G4F8 — Vitest 파일 모듈 캐시(fsModuleCache)는 체크아웃마다 따로 둔다.
// 기본 위치(node_modules/.vitest-cache)는 worktree들이 junction으로 같이 쓰는 main의 node_modules 안이라,
// 다른 worktree에서 변환된 모듈(import가 그 worktree 절대 경로로 풀림)을 main이 그대로 써서
// @neodb/api-client를 다른 worktree의 낡은 dist에서 불러왔다(main G4 6회째 — mypage 시험 34건 실패).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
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

  it('캐시 폴더는 git에 들어가지 않는다(.gitignore)', () => {
    const lines = readFileSync(resolve(root, '.gitignore'), 'utf8').split(/\r?\n/).map((l) => l.trim());
    expect(lines).toContain('.vitest-cache/');
  });
});
