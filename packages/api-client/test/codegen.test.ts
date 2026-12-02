import { afterAll, describe, expect, it } from 'vitest';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GENERATED_HEADER, generateClient, renderOperations } from '../src/codegen.js';

const fixture = () => JSON.parse(readFileSync(new URL('./fixtures/sample.openapi.json', import.meta.url), 'utf8'));
const temps: string[] = [];
const tempDir = () => {
  const d = mkdtempSync(join(tmpdir(), 'neodb-api-client-'));
  temps.push(d);
  return d;
};
afterAll(() => temps.forEach((d) => rmSync(d, { recursive: true, force: true })));

/** 폴더의 파일 이름 → 내용 */
const snapshot = (dir: string) => Object.fromEntries(readdirSync(dir).sort().map((f) => [f, readFileSync(join(dir, f), 'utf8')]));

describe('generateClient — 생성(api:generate)', () => {
  it('같은 입력을 두 번 생성하면 글자 하나까지 같다(결정성)', async () => {
    const a = tempDir();
    const b = tempDir();
    await generateClient(fixture(), a);
    await generateClient(fixture(), b);
    const sa = snapshot(a);
    expect(Object.keys(sa)).toEqual(['index.ts', 'operations.gen.ts', 'types.gen.ts']);
    expect(snapshot(b)).toEqual(sa);
  });

  it('모든 생성 파일 머리에 생성물 주석이 있고 operation 타입이 나온다', async () => {
    const out = tempDir();
    await generateClient(fixture(), out);
    const files = snapshot(out);
    for (const text of Object.values(files)) expect(text.startsWith(GENERATED_HEADER.join('\n'))).toBe(true);
    expect(files['types.gen.ts']).toContain('export type AuthLoginData');
    expect(files['types.gen.ts']).toContain("url: '/api/v1/dictionary/terms'");
    // 입력 파일 경로가 생성물에 새지 않는다(어디서 생성해도 같은 글자)
    expect(files['types.gen.ts']).not.toContain('fixtures');
  });

  it('입력 객체를 바꾸지 않는다', async () => {
    const d = fixture();
    const before = JSON.stringify(d);
    await generateClient(d, tempDir());
    expect(JSON.stringify(d)).toBe(before);
  });
});

describe('renderOperations — 권한 id · 오류 코드 표(operations.gen.ts)', () => {
  it('operationId 순으로 메서드 · 주소 · 권한 · 오류 코드를 적고 타입 표를 잇는다', () => {
    const text = renderOperations(fixture());
    const login = text.indexOf('  authLogin: {');
    const terms = text.indexOf('  dictionaryListTerms: {');
    expect(login).toBeGreaterThan(0);
    expect(terms).toBeGreaterThan(login);
    expect(text).toContain(`method: "POST", url: "/api/v1/auth/login", perm: "@public"`);
    expect(text).toContain(`perm: "dict.view", errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "FORBIDDEN", "VALIDATION_FORMAT"]`);
    expect(text).toContain('authLogin: { data: AuthLoginData; responses: AuthLoginResponses };');
    expect(text).toContain("import type { AuthLoginData, AuthLoginResponses, DictionaryListTermsData, DictionaryListTermsResponses } from './types.gen.js';");
    expect(text).toContain('} as const satisfies Record<string, OperationMeta>;');
  });

  it('권한 id 배열은 배열로 적는다', () => {
    const d = fixture();
    d.paths['/api/v1/dictionary/terms'].get['x-perm'] = ['dict.view', 'dict.request'];
    expect(renderOperations(d)).toContain('perm: ["dict.view", "dict.request"]');
  });
});
