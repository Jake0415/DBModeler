import { afterAll, describe, expect, it, vi } from 'vitest';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import ts from 'typescript';
import { main as checkMain } from '../src/cli/check.js';
import { main as generateMain } from '../src/cli/generate.js';
import { DEFAULT_INPUT, OPEN_OPERATIONS_FILE, PACKAGE_ROOT, REPO_ROOT } from '../src/cli/shared.js';
import { OPERATIONS } from '../src/generated/operations.gen.js';
import { createApiClient } from '../src/fetch.js';

/**
 * 실제 문서(apps/api/openapi/openapi.json — T-P1-02b가 내보냄) 대조 — T-P1-02c.
 * 시험용 조각(test/fixtures) 시험은 생성기 · 검사 회귀용으로 그대로 두고, 여기서는 저장소 허용 목록 · 커밋된 생성물이
 * 실제 문서와 맞는지 본다. 문서가 바뀌면(예: 다른 작업이 x-errors를 바꿈) 재생성 + api:verify가 차이를 잡는다.
 */
type Op = { operationId: string; 'x-perm': unknown; 'x-errors': string[] };
type Doc = { paths: Record<string, Record<string, Op>> };
type OpenEntry = { operationId: string; method: string; path: string; perm: string; reason: string };
const doc = JSON.parse(readFileSync(DEFAULT_INPUT, 'utf8')) as Doc;
const openList = JSON.parse(readFileSync(OPEN_OPERATIONS_FILE, 'utf8')) as { operations: OpenEntry[] };
const docOps = Object.entries(doc.paths).flatMap(([path, item]) =>
  Object.entries(item).map(([method, op]) => ({ ...op, method: method.toUpperCase(), path })),
);

const temps: string[] = [];
const tempDir = () => {
  const d = mkdtempSync(join(tmpdir(), 'neodb-api-real-'));
  temps.push(d);
  return d;
};
afterAll(() => temps.forEach((d) => rmSync(d, { recursive: true, force: true })));
function quiet() {
  const err: string[] = [];
  const l = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  const e = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void err.push(a.join(' ')));
  return { err, restore: () => (l.mockRestore(), e.mockRestore()) };
}

describe('허용 목록(contract/open-operations.json) — 실제 문서 기준', () => {
  it('실제 문서의 공개 · 세션 표시 operation과 목록이 operationId · 메서드 · 경로 · 표시까지 같고 operationId 순 · 이유가 있다', () => {
    const marked = docOps
      .filter((o) => o['x-perm'] === '@public' || o['x-perm'] === '@session')
      .map((o) => ({ operationId: o.operationId, method: o.method, path: o.path, perm: o['x-perm'] }))
      .sort((a, b) => a.operationId.localeCompare(b.operationId));
    const listed = openList.operations.map(({ operationId, method, path, perm }) => ({ operationId, method, path, perm }));
    expect(listed).toEqual(marked);
    expect(listed.map((o) => o.operationId)).toEqual([...listed.map((o) => o.operationId)].sort());
    for (const o of openList.operations) expect(o.reason.trim().length).toBeGreaterThan(0);
  });

  it('@session 항목은 경로 값을 받지 않고 쿼리는 칩 · 쪽 나눔뿐이다(자기 자신 대상 — 다른 사용자 id 통로 없음)', () => {
    const sessionOps = openList.operations.filter((o) => o.perm === '@session');
    expect(sessionOps.map((o) => o.operationId)).toEqual(['authChangePassword', 'authGetMe', 'authLogout', 'eventsSubscribe', 'homeGetSummary',
      // T-P4-202(D-147) — 마이페이지 내 계정 · 권한표 · 결재 위임(자기 자신 대상, 경로에 id 없음)
      // T-P4-203b(F-1441)가 더함 — 내 연락처 · 표시 이름 · 이메일 중복 검사(iamCheckMyMail) · 세션(iamGetMySessions) · 세션 로그아웃(iamEndMySession) · 최근 로그인(iamGetMyLogins)
      'iamCheckMyMail', 'iamEndMyDelegation', 'iamEndMySession', 'iamGetMyAccount', 'iamGetMyDelegation', 'iamGetMyLogins', 'iamGetMyPermissions', 'iamGetMyProfile', 'iamGetMySessions', 'iamSetMyDelegation', 'iamSetMyProfile',
      'notifyGetPrefs', 'notifyList', 'notifyMarkRead', 'notifySetPrefs',
      // T-P4-102(D-130 ① · D-133 ①) — 내 관리 변경 요청 · 이름 · 부서 수정(자기 자신 대상, 경로에 id 없음) · T-P4-202 역할 · 시스템 변경 요청
      'orgCreateMyProfileRequest', 'orgCreateMyRoleRequest', 'orgGetMyProfileRequest', 'orgGetMyRoleRequest', 'orgListMyAdminRequests', 'orgWithdrawMyProfileRequest', 'orgWithdrawMyRoleRequest']);
    // 허용하는 parameter — header(행위자 확인 F-721 · If-Match · SSE 이어받기)와 알림 목록의 칩 · 쪽 나눔(T-P3-701)
    const WANT: Record<string, string[]> = {
      authChangePassword: ['header X-NeoDB-Actor'], eventsSubscribe: ['header Last-Event-ID'], notifyList: ['query chip', 'query cursor', 'query limit'],
      notifyMarkRead: ['header X-NeoDB-Actor'], notifySetPrefs: ['header If-Match', 'header X-NeoDB-Actor'],
      // T-P4-102 — 만들기는 멱등 키, 취소는 화면이 본 내 요청 id(requestId — 내 대기 요청과 다르면 409, 남의 요청을 고를 수 없다) + If-Match(F11-05 · TP4101-02)
      orgCreateMyProfileRequest: ['header Idempotency-Key', 'header X-NeoDB-Actor'],
      orgWithdrawMyProfileRequest: ['header If-Match', 'header X-NeoDB-Actor', 'query requestId'],
      // T-P4-202 — 역할 변경 요청은 이름 · 부서 수정과 같은 모양, 위임 저장은 본문(대리인 to는 rules delegCandidates 판정) · 끝내기는 화면이 본 내 위임 id + If-Match
      orgCreateMyRoleRequest: ['header Idempotency-Key', 'header X-NeoDB-Actor'],
      orgWithdrawMyRoleRequest: ['header If-Match', 'header X-NeoDB-Actor', 'query requestId'],
      iamSetMyDelegation: ['header X-NeoDB-Actor'],
      iamEndMyDelegation: ['header If-Match', 'header X-NeoDB-Actor', 'query delegationId'],
      // T-P4-203b — 프로필 저장은 If-Match, 메일 검사는 검사할 값, 세션 로그아웃은 화면이 본 내 세션 id(남의 세션이면 404)
      iamSetMyProfile: ['header If-Match', 'header X-NeoDB-Actor'],
      iamCheckMyMail: ['query mail'],
      iamEndMySession: ['header X-NeoDB-Actor', 'query sessionId'],
    };
    for (const o of sessionOps) {
      expect(o.path).not.toMatch(/\{/);
      type Param = { $ref?: string; name?: string; in?: string };
      const op = doc.paths[o.path]?.[o.method.toLowerCase()] as unknown as { parameters?: Param[] } | undefined;
      expect(op, `${o.operationId} — 실제 문서에 없음`).toBeDefined();
      const shared = (doc as unknown as { components: { parameters: Record<string, Param> } }).components.parameters;
      const got = (op!.parameters ?? []).map((p) => (p.$ref ? shared[p.$ref.split('/').pop()!]! : p)).map((p) => `${p.in} ${p.name}`).sort();
      expect(got, o.operationId).toEqual(WANT[o.operationId] ?? []);
    }
  });

  it('api:check(기본 입력 = 실제 문서 · 저장소 목록)는 종료 코드 0', async () => {
    const c = quiet();
    const code = await checkMain([]);
    c.restore();
    expect(c.err).toEqual([]);
    expect(code).toBe(0);
  });

  it('목록에서 한 항목(authGetMe)을 빼면 api:check 1 · api:generate는 생성하지 않고 1', async () => {
    const dir = tempDir();
    const shrunk = join(dir, 'open-operations.json');
    writeFileSync(shrunk, JSON.stringify({ operations: openList.operations.filter((o) => o.operationId !== 'authGetMe') }));
    const c = quiet();
    const checked = await checkMain([], { openOperationsFile: shrunk });
    const out = join(dir, 'out');
    const generated = await generateMain([], { openOperationsFile: shrunk, outDir: out });
    c.restore();
    expect(checked).toBe(1);
    expect(generated).toBe(1);
    expect(existsSync(out)).toBe(false);
    expect(c.err.join('\n')).toContain('GET /api/v1/auth/me (authGetMe): x-perm 「@session」은 공개 · 세션 전용 허용 목록');
  });
});

describe('커밋된 생성물(src/generated) — 실제 문서에서 만든 것', () => {
  it('OPERATIONS가 실제 문서의 operation 전부와 메서드 · 주소 · x-perm · x-errors까지 같다', () => {
    const expected = Object.fromEntries(
      docOps.map((o) => [o.operationId, { method: o.method, url: o.path, perm: o['x-perm'], errors: o['x-errors'] }]),
    );
    expect(Object.keys(OPERATIONS).sort()).toEqual(Object.keys(expected).sort());
    expect(JSON.parse(JSON.stringify(OPERATIONS))).toEqual(expected);
  });

  it('실제 문서와 같은 입력으로 다시 생성하면 커밋된 생성물과 글자 하나까지 같다', async () => {
    const out = tempDir();
    const c = quiet();
    const code = await generateMain([], { outDir: out });
    c.restore();
    expect(code).toBe(0);
    const committed = resolve(PACKAGE_ROOT, 'src/generated');
    const files = readdirSync(committed).sort();
    expect(readdirSync(out).sort()).toEqual(files);
    for (const f of files) expect(readFileSync(join(out, f), 'utf8'), f).toBe(readFileSync(join(committed, f), 'utf8').replace(/\r\n/g, '\n'));
  });

  it('생성 타입이 실제 문서와 맞는다 — authLogin 본문 { id, password } · 응답 LoginResult · 세션 operation은 본문 없이 부른다', () => {
    const file = resolve(PACKAGE_ROOT, 'src/__typecheck__.ts');
    const code = [
      "import { createApiClient, type AuthLoginData, type LoginResult, type Me } from './index.js';",
      'const api = createApiClient();',
      "export const good: AuthLoginData['body'] = { id: 'a', password: 'b' };",
      '// @ts-expect-error — 시험용 조각의 loginId는 실제 문서에 없다',
      "export const bad: AuthLoginData['body'] = { loginId: 'a', password: 'b' };",
      'export async function f() {',
      "  const r = await api.call('authLogin', { body: { id: 'a', password: 'b' } });",
      '  if (r.ok) { const x: LoginResult = r.data; const p: boolean = r.data.pwChangeRequired; void x; void p; }',
      "  const me = await api.call('authGetMe', {});",
      "  if (me.ok) { const m: Me = me.data; const can: string[] = me.data.can; void m; void can; }",
      "  await api.call('authLogout', {});",
      // [F-721] 행위자 헤더는 클라이언트(config.actor)가 붙인다 — 호출자는 X-NeoDB-Actor 없이 쓰기를 부른다(남은 필수 헤더 Idempotency-Key는 그대로 필수)
      "  await api.call('authChangePassword', { body: { current: 'a', next: 'b' } });",
      "  await api.call('modelVersionsSetWork', { path: { areaId: 'a', ver: 1 }, body: { st: 'doing', expectRev: 0 } });",
      "  await api.call('catalogCreateSystem', { body: { code: 'A', name: 'a', dbms: 'Oracle', dbmsVersion: '1', schema: 'a' }, headers: { 'Idempotency-Key': 'k' } });",
      '  // @ts-expect-error — 남은 필수 헤더(Idempotency-Key)는 빼면 안 된다',
      "  await api.call('catalogCreateSystem', { body: { code: 'A', name: 'a', dbms: 'Oracle', dbmsVersion: '1', schema: 'a' } });",
      '}',
    ].join('\n');
    const src = (p: string) => resolve(REPO_ROOT, 'packages', p, 'src/index.ts');
    const options: ts.CompilerOptions = {
      target: ts.ScriptTarget.ES2023,
      lib: ['lib.es2023.d.ts', 'lib.dom.d.ts'],
      module: ts.ModuleKind.NodeNext,
      moduleResolution: ts.ModuleResolutionKind.NodeNext,
      strict: true,
      noUncheckedIndexedAccess: true,
      skipLibCheck: true,
      noEmit: true,
      types: [],
      resolveJsonModule: true,
      paths: { '@neodb/domain': [src('domain')], '@neodb/rules': [src('rules')] },
    };
    const host = ts.createCompilerHost(options);
    const norm = (p: string) => resolve(p).toLowerCase();
    const getSourceFile = host.getSourceFile.bind(host);
    host.getSourceFile = (name, lang, ...rest) =>
      norm(name) === norm(file) ? ts.createSourceFile(name, code, lang) : getSourceFile(name, lang, ...rest);
    const fileExists = host.fileExists.bind(host);
    host.fileExists = (name) => norm(name) === norm(file) || fileExists(name);
    const program = ts.createProgram([file], options, host);
    const diags = ts.getPreEmitDiagnostics(program).map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'));
    expect(diags).toEqual([]);
  }, 60_000);

  it('call(authLogin)은 실제 문서의 본문 { id, password }를 POST /api/v1/auth/login으로 보내고 LoginResult를 돌려준다', async () => {
    const seen: { url: string; init: RequestInit }[] = [];
    const body = { ok: true, pwChangeRequired: false };
    const fn = (async (input: RequestInfo | URL, init?: RequestInit) => {
      seen.push({ url: String(input), init: init ?? {} });
      return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
    }) as typeof fetch;
    const r = await createApiClient({ fetch: fn }).call('authLogin', { body: { id: 'a', password: 'b' } });
    expect(r).toEqual({ ok: true, status: 200, data: body, etag: null });
    expect(seen[0]?.url).toBe('/api/v1/auth/login');
    expect(seen[0]?.init.method).toBe('POST');
    expect(seen[0]?.init.body).toBe(JSON.stringify({ id: 'a', password: 'b' }));
  });
});
