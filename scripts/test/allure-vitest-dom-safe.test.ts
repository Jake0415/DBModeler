// @vitest-environment jsdom
// T-P2-G6F33 · D-091 덧붙임 4 — trace:test(allure 리포터)에서 실패한 DOM 단언의 직렬화가 몇 시간 걸리던 멈춤.
// allure-vitest 는 실패한 단언의 실제값 · 기대값을 깊이 제한 없이 JSON.stringify 한다(allure-js-commons serialize). DOM 노드는 React 가 붙인
// 열거 가능 속성(__reactFiber$ 등)으로 파이버 그래프 전체를 끌고 온다 — scripts/allure-vitest-dom-safe.mjs 가 Allure 직렬화에서만 노드를 짧게 만든다.
// 이 설정 파일은 allure 리포터(scripts/allure-vitest-reporter.mjs)가 붙을 때만 들어가고, 일반 vitest(G1 · G4)의 설정에는 없다.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { cleanup, render } from '@testing-library/react';
import { getMessageAndTraceFromError, serialize } from 'allure-js-commons/sdk';
import AllureVitestReporter from 'allure-vitest/reporter';
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
import NeodbAllureReporter from '../allure-vitest-reporter.mjs';
import config from '../../vitest.config';

const DOM_SAFE = join(dirname(fileURLToPath(import.meta.url)), '..', 'allure-vitest-dom-safe.mjs');
const ALLURE_SETUP = /allure-vitest[\\/]dist[\\/]setup\.js$/;

beforeAll(async () => {
  await import('../allure-vitest-dom-safe.mjs');
});
afterEach(() => cleanup());

/** toJSON 을 잠시 떼어 낸 채 실행 — 설정 파일이 없을 때의 결과 */
const withoutToJSON = <T,>(fn: () => T): T => {
  const d = Object.getOwnPropertyDescriptor(Node.prototype, 'toJSON')!;
  delete (Node.prototype as { toJSON?: unknown }).toJSON;
  try {
    return fn();
  } finally {
    Object.defineProperty(Node.prototype, 'toJSON', d);
  }
};
const failMessage = (fn: () => void): string => {
  try {
    fn();
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error('단언이 실패하지 않았다');
};

describe('DOM 노드 직렬화(scripts/allure-vitest-dom-safe.mjs) — Allure 직렬화에서만', () => {
  it('React가 그린 요소에는 파이버로 가는 열거 가능 속성이 있다(멈춤의 전제) — allure serialize는 짧은 글을 바로 돌려준다', () => {
    render(createElement('form', null, createElement('input', { id: 'pw', className: 'input mono', 'aria-label': '비밀번호' }), '안내'));
    const input = document.getElementById('pw')!;
    expect(Object.keys(input).some((k) => k.startsWith('__reactFiber$'))).toBe(true);

    const t0 = performance.now();
    expect(serialize(input)).toBe('"<input#pw.input.mono>"');
    expect(serialize(document.body)).toBe('"<body>"');
    expect(serialize({ actual: input, list: [document.body] })).toBe('{"actual":"<input#pw.input.mono>","list":["<body>"]}');
    expect(serialize(input.parentElement!.lastChild)).toBe('"#text \\"안내\\""');
    expect(performance.now() - t0).toBeLessThan(500);
  });

  it('실패한 단언을 Allure가 기록하는 공개 경로(getMessageAndTraceFromError)도 짧은 글 — 버전이 바뀌어 호출 경로가 달라지면 여기서 잡힌다', () => {
    render(createElement('input', { id: 'id1', 'aria-label': '아이디' }));
    const input = document.getElementById('id1')!;
    const err = Object.assign(new Error('expected'), { actual: input, expected: document.body });
    const t0 = performance.now();
    const d = getMessageAndTraceFromError(err);
    expect(d.actual).toBe('"<input#id1>"');
    expect(d.expected).toBe('"<body>"');
    expect(performance.now() - t0).toBeLessThan(500);
  });

  it('[F-800][T-P3-020] 직렬화 경계에서 한 번만 판별 — 노드 300개를 담은 값도 호출 스택은 한 번, 노드가 없으면 0번', async () => {
    const { stackCheckCount } = (await import('../allure-vitest-dom-safe.mjs')) as { stackCheckCount: () => number };
    const nodes = Array.from({ length: 300 }, (_, i) => Object.assign(document.createElement('li'), { id: `n${i}` }));
    const count = (fn: () => unknown) => {
      const before = stackCheckCount();
      fn();
      return stackCheckCount() - before;
    };
    let out = '';
    expect(count(() => { out = serialize({ list: nodes, el: document.body }); })).toBe(1);
    expect(out).toBe(JSON.stringify({ list: nodes.map((n) => `<li#${n.id}>`), el: '<body>' }));
    expect(count(() => JSON.stringify({ list: nodes }))).toBe(1);
    expect(JSON.stringify({ list: nodes })).toBe(withoutToJSON(() => JSON.stringify({ list: nodes })));
    expect(count(() => JSON.stringify({ a: 1, b: [2, 3] }))).toBe(0);
    expect(count(() => serialize({ a: 1 }))).toBe(0);
    // 중첩 직렬화(값의 toJSON 안에서 다시 stringify)도 바깥 판별을 흐리지 않는다
    const nested = { toJSON: () => JSON.stringify([document.body]) };
    const inner = withoutToJSON(() => JSON.stringify([document.body]));
    expect(serialize({ nested, el: nodes[0] })).toBe(JSON.stringify({ nested: inner, el: '<li#n0>' }));
  });

  it('[F-853][TP3020-04] 사용자 toJSON이 node.toJSON()을 먼저 직접 불러도 같은 직렬화의 뒤 노드는 축약된다', () => {
    const [a, b, c] = ['p0', 'p1', 'p2'].map((id) => Object.assign(document.createElement('li'), { id }));
    // 사용자 코드가 직접 부른다(Array.map 틀을 거쳐 — 호출자가 Allure도 JSON.stringify도 아닌 틀)
    const custom = { toJSON: () => [a].map((n) => n.toJSON())[0] };
    expect(serialize({ custom, list: [b], el: c })).toBe('{"custom":"<li#p0>","list":["<li#p1>"],"el":"<li#p2>"}');
    // 일반 직렬화에서 같은 사용자 toJSON — 설정 파일이 없을 때와 같다
    expect(JSON.stringify({ list: [b] })).toBe(withoutToJSON(() => JSON.stringify({ list: [b] })));
  });

  it('toJSON은 열거되지 않는다(요소의 키 목록에 끼지 않음)', () => {
    const d = Object.getOwnPropertyDescriptor(Node.prototype, 'toJSON')!;
    expect(d.enumerable).toBe(false);
    expect(Object.keys(document.createElement('div'))).not.toContain('toJSON');
  });

  it('[TPG6F33-02] 일반 JSON.stringify는 설정 파일이 없을 때와 같다(G4와 관문의 결과가 갈리지 않음)', () => {
    const div = Object.assign(document.createElement('div'), { foo: 1 });
    div.id = 'x';
    const cases = [div, { el: div, list: [div] }, document.createElement('span')];
    for (const v of cases) expect(JSON.stringify(v)).toBe(withoutToJSON(() => JSON.stringify(v)));
    expect(JSON.stringify(document.createElement('div'))).toBe('{}');
    expect(JSON.stringify(div)).toBe('{"foo":1}');
  });

  it('[TPG6F33-02] vitest 실패 진단(DOM 출력 플러그인이 다루지 않는 document 포함)은 설정 파일이 없을 때와 같다', () => {
    const div = document.createElement('div');
    div.id = 'd1';
    const cases: Array<() => void> = [
      () => expect(document).toEqual({ x: 1 }),
      () => expect({ el: div }).toEqual({ el: 1 }),
      () => expect(div).toBe(document.body),
      () => expect([document, div]).toStrictEqual([]),
    ];
    for (const c of cases) {
      const withIt = failMessage(c);
      expect(withIt).toBe(withoutToJSON(() => failMessage(c)));
      expect(withIt).not.toContain('<div#d1>');
    }
  });
});

describe('설치 범위 — allure 리포터가 붙을 때만 · 공개 onInit 경로', () => {
  const dirs: string[] = [];
  let prev: string | undefined;
  const useResults = () => {
    const dir = mkdtempSync(join(tmpdir(), 'neodb-allure-'));
    dirs.push(dir);
    prev = process.env.NEODB_ALLURE_RESULTS;
    process.env.NEODB_ALLURE_RESULTS = dir;
  };
  afterEach(() => {
    vi.restoreAllMocks();
    if (prev === undefined) delete process.env.NEODB_ALLURE_RESULTS;
    else process.env.NEODB_ALLURE_RESULTS = prev;
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });
  const project = (setupFiles: string[] = []) => ({
    config: { setupFiles, browser: { enabled: false }, runner: undefined as string | undefined },
    provide: () => undefined,
  });

  it('[TPG6F33-03] 공개 onInit은 allure 설정 파일 바로 뒤에 DOM 설정 파일을 한 번만 붙인다', () => {
    useResults();
    const r = new NeodbAllureReporter();
    const p = project(['./mine-setup.ts']);
    r.onInit({ projects: [p] });
    r.onInit({ projects: [p] });
    const files = p.config.setupFiles;
    const at = files.findIndex((f) => ALLURE_SETUP.test(f));
    expect(at).toBe(0);
    // allure 설정 파일(단언 감싸기)이 앞 — 감싼 뒤의 직렬화에 toJSON이 쓰인다
    expect(files[at + 1]).toBe(DOM_SAFE);
    expect(files.filter((f) => f === DOM_SAFE)).toHaveLength(1);
    expect(files).toContain('./mine-setup.ts');
  });

  it('[TPG6F33-03] allure가 onInit에서 설정 파일을 등록하지 않으면(버전 변경) 조용히 넘어가지 않고 원인을 말하며 멈춘다', () => {
    useResults();
    vi.spyOn(AllureVitestReporter.prototype as unknown as { registerSetupFile: () => void }, 'registerSetupFile').mockImplementation(() => undefined);
    const r = new NeodbAllureReporter();
    const p = project();
    expect(() => r.onInit({ projects: [p] })).toThrow(/allure 설정 파일.*allure-vitest-dom-safe/);
    expect(p.config.setupFiles).not.toContain(DOM_SAFE);
  });

  it('일반 vitest 설정(G1 · G4 — vitest.config.ts)에는 설정 파일이 없다', () => {
    const setupFiles = ([] as string[]).concat((config.test as { setupFiles?: string | string[] } | undefined)?.setupFiles ?? []);
    expect(setupFiles.some((f) => f.includes('allure-vitest-dom-safe'))).toBe(false);
  });
});
