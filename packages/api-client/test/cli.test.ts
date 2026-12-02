import { afterAll, describe, expect, it, vi } from 'vitest';
import { copyFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { main as checkMain } from '../src/cli/check.js';
import { DEFAULT_INPUT, main as generateMain, resolveInput } from '../src/cli/generate.js';

const fixturePath = fileURLToPath(new URL('./fixtures/sample.openapi.json', import.meta.url));
const temps: string[] = [];
const tempDir = () => {
  const d = mkdtempSync(join(tmpdir(), 'neodb-api-cli-'));
  temps.push(d);
  return d;
};
afterAll(() => temps.forEach((d) => rmSync(d, { recursive: true, force: true })));

/** console.log · console.error로 나온 글을 모은다 */
function capture() {
  const out: string[] = [];
  const err: string[] = [];
  const l = vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
  const e = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void err.push(a.join(' ')));
  return { out, err, restore: () => (l.mockRestore(), e.mockRestore()) };
}

/** fixture 사본에 손을 대 임시 파일로 쓴다 */
type Doc = { paths: Record<string, Record<string, Record<string, unknown>>> };
function variant(change: (d: Doc) => void): string {
  const d = JSON.parse(readFileSync(fixturePath, 'utf8'));
  change(d);
  const p = join(tempDir(), 'variant.openapi.json');
  writeFileSync(p, JSON.stringify(d));
  return p;
}

describe('api:check 명령', () => {
  it('fixture는 종료 코드 0 · 통과 문구', async () => {
    const c = capture();
    const code = await checkMain([fixturePath]);
    c.restore();
    expect(code).toBe(0);
    expect(c.out.join('\n')).toContain('계약 검사 통과 — operation 2개');
  });

  it('PERMS에 없는 권한 id를 넣은 사본은 종료 코드 1 · 어느 operation인지 한국어로', async () => {
    const p = variant((d) => (d.paths["/api/v1/dictionary/terms"]!.get!["x-perm"] = "dict.fly"));
    const c = capture();
    const code = await checkMain([p]);
    c.restore();
    expect(code).toBe(1);
    expect(c.err.join('\n')).toContain('GET /api/v1/dictionary/terms (dictionaryListTerms): x-perm 「dict.fly」');
  });

  it('파일이 없거나 JSON이 아니면 종료 코드 2 · 이유', async () => {
    const c = capture();
    expect(await checkMain([join(tempDir(), 'none.json')])).toBe(2);
    const p = join(tempDir(), 'bad.json');
    writeFileSync(p, '{ not json');
    expect(await checkMain([p])).toBe(2);
    c.restore();
    expect(c.err[0]).toContain('문서 파일이 없습니다');
    expect(c.err[1]).toContain('JSON으로 읽지 못했습니다');
  });

  it('인자가 둘 이상이면 종료 코드 2 · 쓰는 법', async () => {
    const c = capture();
    expect(await checkMain(['a.json', 'b.json'])).toBe(2);
    c.restore();
    expect(c.err[0]).toContain('쓰는 법');
  });
});

describe('api:generate 명령', () => {
  it('검사를 통과한 문서를 생성해 종료 코드 0', async () => {
    const out = tempDir();
    const c = capture();
    const code = await generateMain([fixturePath], { outDir: out });
    c.restore();
    expect(code).toBe(0);
    expect(readdirSync(out).sort()).toEqual(['index.ts', 'operations.gen.ts', 'types.gen.ts']);
    expect(c.out.join('\n')).toContain('생성함 — operation 2개');
  });

  it('계약 위반이 있으면 생성하지 않고 종료 코드 1', async () => {
    const p = variant((d) => delete d.paths["/api/v1/auth/login"]!.post!.operationId);
    const out = tempDir();
    const c = capture();
    const code = await generateMain([p], { outDir: out });
    c.restore();
    expect(code).toBe(1);
    expect(readdirSync(out)).toEqual([]);
    expect(c.err.join('\n')).toContain('operationId가 없습니다');
  });

  it('인자가 둘 이상이거나 파일이 없으면 생성하지 않고 종료 코드 2', async () => {
    const out = tempDir();
    const c = capture();
    expect(await generateMain(['a.json', 'b.json'], { outDir: out })).toBe(2);
    expect(await generateMain([join(tempDir(), 'none.json')], { outDir: out })).toBe(2);
    c.restore();
    expect(readdirSync(out)).toEqual([]);
    expect(c.err[0]).toContain('쓰는 법: npm run api:generate');
    expect(c.err[1]).toContain('문서 파일이 없습니다');
  });

  it('인자가 없으면 기본 입력(02b가 내보낼 파일)을 쓰고, 없으면 그 경로를 알린다', async () => {
    expect(DEFAULT_INPUT.replaceAll('\\', '/')).toMatch(/apps\/api\/openapi\/openapi\.json$/);
    expect(resolveInput([], '/any')).toBe(DEFAULT_INPUT);
    expect(resolveInput(['x.json'], tempDir())).toMatch(/x\.json$/);
  });

  it('상대 경로는 npm을 부른 폴더 기준으로 푼다', async () => {
    const dir = tempDir();
    copyFileSync(fixturePath, join(dir, 'doc.json'));
    expect(resolveInput(['doc.json'], dir)).toBe(join(dir, 'doc.json'));
  });
});
