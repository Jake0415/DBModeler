// @vitest-environment jsdom
// T-P2-G6F33 · D-091 덧붙임 4 — trace:test(allure 리포터)에서 실패한 DOM 단언의 직렬화가 몇 시간 걸리던 멈춤.
// allure-vitest 는 실패한 단언의 실제값 · 기대값을 깊이 제한 없이 JSON.stringify 한다(allure-js-commons serialize). DOM 노드는 React 가 붙인
// 열거 가능 속성(__reactFiber$ 등)으로 파이버 그래프 전체를 끌고 온다 — scripts/allure-vitest-dom-safe.mjs 가 노드의 JSON 표현을 짧게 만든다.
// 이 설정 파일은 allure 리포터(scripts/allure-vitest-reporter.mjs)가 붙을 때만 들어가고, 일반 vitest(G1 · G4)의 설정에는 없다.
import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { cleanup, render } from '@testing-library/react';
import { serialize } from 'allure-js-commons/sdk';
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
import NeodbAllureReporter from '../allure-vitest-reporter.mjs';
import config from '../../vitest.config';

const DOM_SAFE = join(dirname(fileURLToPath(import.meta.url)), '..', 'allure-vitest-dom-safe.mjs');

afterEach(() => cleanup());

describe('DOM 노드 직렬화(scripts/allure-vitest-dom-safe.mjs)', () => {
  it('React가 그린 요소에는 파이버로 가는 열거 가능 속성이 있다(멈춤의 전제) — 설정 파일 뒤 allure serialize는 짧은 글을 바로 돌려준다', async () => {
    render(createElement('form', null, createElement('input', { id: 'pw', className: 'input mono', 'aria-label': '비밀번호' }), '안내'));
    const input = document.getElementById('pw')!;
    expect(Object.keys(input).some((k) => k.startsWith('__reactFiber$'))).toBe(true);

    await import('../allure-vitest-dom-safe.mjs');
    const t0 = performance.now();
    expect(serialize(input)).toBe('"<input#pw.input.mono>"');
    expect(serialize(document.body)).toBe('"<body>"');
    expect(serialize({ actual: input, list: [document.body] })).toBe('{"actual":"<input#pw.input.mono>","list":["<body>"]}');
    expect(serialize(input.parentElement!.lastChild)).toBe('"#text \\"안내\\""');
    expect(performance.now() - t0).toBeLessThan(500);
  });

  it('toJSON은 열거되지 않는다(요소의 키 목록 · 다른 직렬화에 끼지 않음)', async () => {
    await import('../allure-vitest-dom-safe.mjs');
    const d = Object.getOwnPropertyDescriptor(Node.prototype, 'toJSON')!;
    expect(d.enumerable).toBe(false);
    expect(Object.keys(document.createElement('div'))).not.toContain('toJSON');
  });
});

describe('설치 범위 — allure 리포터가 붙을 때만', () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });
  const project = () => ({ config: { setupFiles: [] as string[], browser: { enabled: false } } });

  it('리포터의 registerSetupFile은 allure 설정 파일 뒤에 DOM 설정 파일을 한 번만 붙인다', () => {
    const dir = mkdtempSync(join(tmpdir(), 'neodb-allure-'));
    dirs.push(dir);
    const prev = process.env.NEODB_ALLURE_RESULTS;
    process.env.NEODB_ALLURE_RESULTS = dir;
    try {
      const r = new NeodbAllureReporter();
      const p = project();
      r.registerSetupFile({ projects: [p] });
      r.registerSetupFile({ projects: [p] });
      expect(p.config.setupFiles.at(-1)).toBe(DOM_SAFE);
      expect(p.config.setupFiles.filter((f) => f === DOM_SAFE)).toHaveLength(1);
      // allure 설정 파일(단언 감싸기)이 앞에 — 감싼 뒤의 직렬화에 toJSON이 쓰인다
      expect(p.config.setupFiles.indexOf(DOM_SAFE)).toBeGreaterThan(p.config.setupFiles.findIndex((f) => /allure-vitest[\\/]dist[\\/]setup\.js$/.test(f)));
      expect(p.config.setupFiles.findIndex((f) => /allure-vitest[\\/]dist[\\/]setup\.js$/.test(f))).toBe(0);
    } finally {
      if (prev === undefined) delete process.env.NEODB_ALLURE_RESULTS;
      else process.env.NEODB_ALLURE_RESULTS = prev;
    }
  });

  it('일반 vitest 설정(G1 · G4 — vitest.config.ts)에는 설정 파일이 없다', () => {
    const setupFiles = ([] as string[]).concat((config.test as { setupFiles?: string | string[] } | undefined)?.setupFiles ?? []);
    expect(setupFiles.some((f) => f.includes('allure-vitest-dom-safe'))).toBe(false);
  });
});
