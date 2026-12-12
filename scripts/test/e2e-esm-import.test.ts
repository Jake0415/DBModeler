// E2E 시험 파일의 동적 import 막기(T-P4-009 · F-1278)
// 루트 package.json 에 type: module 이 없어 Playwright 는 시험 파일(.spec.ts)을 CommonJS 로 바꿔 읽는다. 같은 작업자 프로세스에서
// 앞선 시험 파일이 `@neodb/domain` 등을 정적 import(= require — Playwright 가 dist/*.js 를 CommonJS 로 바꿔 require 캐시에 넣음)한 뒤
// 뒤 파일이 `await import('../../apps/…')`(ESM)로 같은 패키지를 다시 부르면, ESM 쪽이 CommonJS 판에서 이름을 찾지 못해
// `SyntaxError: The requested module '@neodb/domain' does not provide an export named 'ALL_SYSTEMS'`로 깨진다.
// 파일 하나만 돌리면 통과하고 관문(전체 실행 — 작업자 하나에서 파일이 이어 돎)에서만 실패한다. 그래서 앱 · 패키지 소스는 정적 import 로만 부른다.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..');
const e2eDir = join(root, 'e2e');

/** e2e 아래 .ts 파일(목업 기준 스크린샷 baseline 제외) */
function tsFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = join(dir, d.name);
    if (d.isDirectory()) return d.name === 'baseline' || d.name === 'node_modules' ? [] : tsFiles(p);
    return d.name.endsWith('.ts') ? [p] : [];
  });
}

/** 앱 · 공용 패키지(소스 · @neodb/*)를 동적 import 하는 줄 — `파일:줄` 목록 */
function dynamicAppImports(file: string, text: string): string[] {
  const re = /\bimport\(\s*['"](@neodb\/[^'"]+|(?:\.\.\/)+(?:apps|packages)\/[^'"]+)['"]\s*\)/g;
  const out: string[] = [];
  text.split('\n').forEach((line, i) => {
    for (const m of line.matchAll(re)) out.push(`${file}:${i + 1} ${m[1]}`);
  });
  return out;
}

describe('E2E 시험 파일 — 앱 · 패키지 소스 동적 import 금지(F-1278)', () => {
  it('규칙: 상대 경로 apps · packages 와 @neodb/* 동적 import 를 찾고, .mjs 스크립트 · 정적 import 는 건드리지 않는다', () => {
    const text = [
      "const s = (await import('../../apps/api/src/dict/dict.sql')) as unknown;",
      "const d = await import('@neodb/domain');",
      "const t = await import('../../scripts/e2e-db-reset-lib.mjs');",
      "import { ROLES } from '@neodb/domain';",
    ].join('\n');
    expect(dynamicAppImports('x.ts', text)).toEqual(['x.ts:1 ../../apps/api/src/dict/dict.sql', 'x.ts:2 @neodb/domain']);
  });

  it('e2e 아래 모든 .ts 파일에 앱 · 패키지 동적 import 가 없다', () => {
    const found = tsFiles(e2eDir).flatMap((f) => dynamicAppImports(relative(root, f).replace(/\\/g, '/'), readFileSync(f, 'utf8')));
    expect(found).toEqual([]);
  });
});
