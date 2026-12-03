// T-P1-11a — Playwright 판 고정 · 브라우저 설치(scripts/e2e-install.mjs)
// - @playwright/test · playwright · playwright-core 는 루트에 같은 정확한 판(^ · ~ · alpha · beta 없음). @playwright/cli 가 끌어온 alpha 는 그 안쪽에만.
// - e2e:install = 고정 판 실행 파일로 Chromium 만, PLAYWRIGHT_BROWSERS_PATH 는 그대로 넘김. 실패하면 이유 한 줄 + 종료 코드 ≠ 0.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
import { installFailureMessage, runInstall } from '../e2e-install.mjs';

const root = new URL('../../', import.meta.url);
const json = (p: string) => JSON.parse(readFileSync(new URL(p, root), 'utf8'));

describe('Playwright 판 고정', () => {
  it('루트 devDependencies 의 @playwright/test · playwright · playwright-core 가 같은 정확한 안정 판이고 설치된 판과 같다', () => {
    const dev = json('package.json').devDependencies as Record<string, string>;
    const pinned = dev['@playwright/test'];
    expect(pinned).toMatch(/^1\.65\.\d+$/);
    expect(dev.playwright).toBe(pinned);
    expect(dev['playwright-core']).toBe(pinned);
    for (const p of ['@playwright/test', 'playwright', 'playwright-core']) expect(json(`node_modules/${p}/package.json`).version).toBe(pinned);
  });

  it('e2e · e2e:install 은 @playwright/test 실행 파일을 직접 부르고, npm run ci 에는 e2e 가 없다', () => {
    const s = json('package.json').scripts as Record<string, string>;
    expect(s.e2e).toBe('node node_modules/@playwright/test/cli.js test');
    expect(s['e2e:install']).toBe('node scripts/e2e-install.mjs');
    expect(s['e2e:db:prepare']).toBe('node scripts/e2e-db-prepare.mjs');
    expect(s.ci).not.toMatch(/e2e/);
  });
});

describe('e2e:install', () => {
  it('고정 판 cli 로 chromium 만 설치 · 환경(PLAYWRIGHT_BROWSERS_PATH)을 그대로 넘긴다', () => {
    const calls: { args: string[]; env: Record<string, string | undefined> }[] = [];
    const env = { PLAYWRIGHT_BROWSERS_PATH: 'D:\\offline\\ms-playwright' };
    const code = runInstall({ env, spawn: (args: string[], e: Record<string, string | undefined>) => { calls.push({ args, env: e }); return 0; }, error: () => {} });
    expect(code).toBe(0);
    expect(calls).toHaveLength(1);
    expect(calls[0].args.slice(-2)).toEqual(['install', 'chromium']);
    expect(calls[0].args[0].replace(/\\/g, '/')).toMatch(/node_modules\/@playwright\/test\/cli\.js$/);
    expect(calls[0].env.PLAYWRIGHT_BROWSERS_PATH).toBe('D:\\offline\\ms-playwright');
  });

  it('실패하면 이유 한 줄(망 · 프록시 · 오프라인 묶음 안내)과 같은 종료 코드', () => {
    const err: string[] = [];
    expect(runInstall({ env: {}, spawn: () => 1, error: (s: string) => err.push(s) })).toBe(1);
    expect(err).toHaveLength(1);
    expect(err[0]).toMatch(/Chromium 설치 실패/);
    expect(err[0]).toMatch(/PLAYWRIGHT_BROWSERS_PATH/);
    // 실행 자체를 못 하면(-1 · null) 1 로
    expect(runInstall({ env: {}, spawn: () => null, error: () => {} })).toBe(1);
  });

  it('안내 문구는 지금 캐시 위치(변수 있음 · 기본 위치)를 알려 준다', () => {
    expect(installFailureMessage(1, { PLAYWRIGHT_BROWSERS_PATH: 'X:\\b' })).toMatch(/X:\\b/);
    expect(installFailureMessage(1, {})).toMatch(/기본 위치/);
  });
});
