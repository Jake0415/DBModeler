import { afterAll, describe, expect, it, vi } from 'vitest';
import { copyFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { main as checkMain } from '../src/cli/check.js';
import { DEFAULT_INPUT, main as generateMain, resolveInput } from '../src/cli/generate.js';
import { OPEN_OPERATIONS_FILE, PACKAGE_ROOT, runCheck } from '../src/cli/shared.js';
const EMPTY_OPEN_FILE = resolve(PACKAGE_ROOT, 'test/fixtures/empty.open-operations.json');

const fixturePath = fileURLToPath(new URL('./fixtures/sample.openapi.json', import.meta.url));
/** 시험용 조각의 공개 · 세션 전용 허용 목록 — 저장소 목록(contract/open-operations.json)이 실제 문서 기준으로 바뀌어도 시험은 그대로 */
const fixtureOpenPath = fileURLToPath(new URL('./fixtures/sample.open-operations.json', import.meta.url));
const open = { openOperationsFile: fixtureOpenPath };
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
type Doc = { paths: Record<string, Record<string, Record<string, unknown>>>; components: Record<string, Record<string, unknown>> };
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
    const code = await checkMain([fixturePath], open);
    c.restore();
    expect(code).toBe(0);
    expect(c.out.join('\n')).toContain('계약 검사 통과 — operation 2개 · 공개 · 세션 전용 1개(허용 목록과 같음)');
  });

  it('[TP102-01] 2단 연쇄 응답 참조 안에 없는 오류 코드를 넣은 사본은 종료 코드 1', async () => {
    const p = variant((d) => {
      const get = d.paths['/api/v1/dictionary/terms']!.get!;
      get.responses = { ...(get.responses as object), '401': { $ref: '#/components/responses/Chain' } };
      d.components.responses = {
        ...d.components.responses,
        Chain: { $ref: '#/components/responses/Bad' },
        Bad: { description: 'e', content: { 'application/json': { example: { code: 'NOPE', message: 'm' } } } },
      };
    });
    const c = capture();
    const code = await checkMain([p], open);
    c.restore();
    expect(code).toBe(1);
    expect(c.err.join('\n')).toContain('- GET /api/v1/dictionary/terms (dictionaryListTerms): 401 응답 예시 code 「NOPE」는 packages/domain 오류 코드가 아닙니다');
  });

  it('[TP102-03] 허용 목록 밖 operation에 @public을 붙인 사본은 종료 코드 1', async () => {
    const p = variant((d) => (d.paths['/api/v1/dictionary/terms']!.get!['x-perm'] = '@public'));
    const c = capture();
    const code = await checkMain([p], open);
    c.restore();
    expect(code).toBe(1);
    expect(c.err.join('\n')).toContain('- GET /api/v1/dictionary/terms (dictionaryListTerms): x-perm 「@public」은 공개 · 세션 전용 허용 목록');
  });

  it('[TP102-03] 허용 목록 파일이 없거나 JSON이 아니면 종료 코드 2, 모양이 틀리면 종료 코드 1', async () => {
    const none = join(tempDir(), 'none.json');
    const bad = join(tempDir(), 'bad.json');
    writeFileSync(bad, '[');
    const wrong = join(tempDir(), 'wrong.json');
    writeFileSync(wrong, JSON.stringify({ operations: [{ operationId: 'authLogin', perm: '@admin', reason: 'r' }] }));
    const c = capture();
    expect(await checkMain([fixturePath], { openOperationsFile: none })).toBe(2);
    expect(await checkMain([fixturePath], { openOperationsFile: bad })).toBe(2);
    expect(await checkMain([fixturePath], { openOperationsFile: wrong })).toBe(1);
    c.restore();
    expect(c.err[0]).toContain('허용 목록 파일이 없습니다');
    expect(c.err[1]).toContain('허용 목록 파일을 JSON으로 읽지 못했습니다');
    expect(c.err[2]).toContain('- 허용 목록: 1번째 항목(authLogin): perm은 "@public" · "@session" 중 하나입니다');
    expect(c.err[2]).toContain('- POST /api/v1/auth/login (authLogin): x-perm 「@public」은 공개 · 세션 전용 허용 목록');
  });

  it('[F-114] 허용 목록과 메서드가 다른 사본(로그인을 PUT으로)은 종료 코드 1', async () => {
    const p = variant((d) => {
      const item = d.paths['/api/v1/auth/login']!;
      item.put = item.post!;
      delete item.post;
    });
    const c = capture();
    const code = await checkMain([p], open);
    c.restore();
    expect(code).toBe(1);
    expect(c.err.join('\n')).toContain('- PUT /api/v1/auth/login (authLogin): 「@public」 operation의 메서드 · 경로(PUT /api/v1/auth/login)가 허용 목록의 「POST /api/v1/auth/login」와 다릅니다');
  });

  it('[F-112] webhooks가 있는 사본은 종료 코드 1', async () => {
    const p = variant((d) => ((d as Record<string, unknown>).webhooks = {}));
    const c = capture();
    const code = await checkMain([p], open);
    c.restore();
    expect(code).toBe(1);
    expect(c.err.join('\n')).toContain('- 문서: webhooks는 아직 지원하지 않습니다(지원 전)');
  });

  it('[TP102-03] 허용 목록을 주지 않으면 저장소 목록 packages/api-client/contract/open-operations.json을 쓴다', () => {
    expect(OPEN_OPERATIONS_FILE.replaceAll('\\', '/')).toMatch(/packages\/api-client\/contract\/open-operations\.json$/);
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
    const code = await generateMain([fixturePath], { outDir: out, ...open });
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

  it('[TP102-03] 허용 목록 밖 @public이 있으면 생성하지 않고 종료 코드 1, 목록 파일이 없으면 종료 코드 2', async () => {
    const p = variant((d) => (d.paths['/api/v1/dictionary/terms']!.get!['x-perm'] = '@public'));
    const out = tempDir();
    const c = capture();
    const code = await generateMain([p], { outDir: out, ...open });
    const missing = await generateMain([fixturePath], { outDir: out, openOperationsFile: join(tempDir(), 'none.json') });
    c.restore();
    expect(code).toBe(1);
    expect(missing).toBe(2);
    expect(readdirSync(out)).toEqual([]);
    expect(c.err[0]).toContain('x-perm 「@public」은 공개 · 세션 전용 허용 목록');
    expect(c.err[1]).toContain('허용 목록 파일이 없습니다');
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

describe('[F-721] C14 끄는 분기 — 서버 문서(DEFAULT_INPUT) 입력에서만(T-P3-002가 지운다)', () => {
  const bad = {
    openapi: '3.1.0',
    info: { title: 't', version: '0' },
    paths: { '/api/v1/things': { post: { operationId: 'thingsMake', 'x-perm': 'dict.view', 'x-errors': [], responses: { '200': { description: 'ok' } } } } },
  };
  it('[F-721] 서버 문서 입력이면 C14를 건너뛰고, 다른 입력(조각 · 시험 문서)이면 적용한다', () => {
    const skip = runCheck(bad, EMPTY_OPEN_FILE, DEFAULT_INPUT);
    const apply = runCheck(bad, EMPTY_OPEN_FILE, resolve(PACKAGE_ROOT, 'contract/fragments/x.openapi.json'));
    const noInput = runCheck(bad, EMPTY_OPEN_FILE);
    expect(skip.ok && skip.violations).toEqual([]);
    for (const r of [apply, noInput]) {
      expect(r.ok).toBe(true);
      const reasons = r.ok ? r.violations.map((v) => v.reason) : [];
      expect(reasons.some((x) => x.includes('SESSION_ACTOR_MISMATCH'))).toBe(true);
      expect(reasons.some((x) => x.includes('X-NeoDB-Actor'))).toBe(true);
    }
  });
});
