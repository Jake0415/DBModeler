import { afterAll, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ERROR_CODES } from '@neodb/domain';
import { PERMS } from '@neodb/rules';
import { main as checkMain } from '../src/cli/check.js';

/**
 * T-P2-101 사전 계약 조각(contract/fragments/dict.openapi.json) — 05 §1 · §3 계약 검사.
 * 조각은 전체 문서가 아니라 저장소 허용 목록(로그인 · 세션 operation)과 맞출 대상이 없다 — C10은 빈 허용 목록으로 보고,
 * 저장소 목록으로 돌리면 ‘허용 목록에 있는데 문서에 없음’ 줄만 나오는지(operation 자체 위반 0) 확인한다.
 */
const FRAGMENT = fileURLToPath(new URL('../contract/fragments/dict.openapi.json', import.meta.url));
type Op = { operationId: string; 'x-perm': unknown; 'x-errors': string[]; parameters?: Array<{ name?: string; $ref?: string }> };
const doc = JSON.parse(readFileSync(FRAGMENT, 'utf8')) as { paths: Record<string, Record<string, Op>>; components: { schemas: Record<string, { properties?: Record<string, unknown> }> } };
const ops = Object.entries(doc.paths).flatMap(([path, item]) => Object.entries(item).map(([method, op]) => ({ ...op, method: method.toUpperCase(), path })));

const temps: string[] = [];
const tmp = () => { const d = mkdtempSync(join(tmpdir(), 'neodb-dict-frag-')); temps.push(d); return d; };
afterAll(() => temps.forEach((d) => rmSync(d, { recursive: true, force: true })));
const emptyOpen = () => { const f = join(tmp(), 'open.json'); writeFileSync(f, JSON.stringify({ operations: [] })); return f; };

async function run(file: string, openOperationsFile?: string): Promise<{ code: number; err: string }> {
  const err: string[] = [];
  const l = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  const e = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void err.push(a.join(' ')));
  try { return { code: await checkMain([file], openOperationsFile ? { openOperationsFile } : {}), err: err.join('\n') }; } finally { l.mockRestore(); e.mockRestore(); }
}
function mutated(change: (d: typeof doc) => void): string {
  const d = JSON.parse(JSON.stringify(doc)) as typeof doc;
  change(d);
  const f = join(tmp(), 'frag.json');
  writeFileSync(f, JSON.stringify(d));
  return f;
}

describe('사전 계약 조각 — 계약 검사(api:check)', () => {
  it('조각이 계약 검사를 통과한다(C1 ~ C13, 허용 목록은 비움 — 공개 · 세션 operation 없음)', async () => {
    expect(await run(FRAGMENT, emptyOpen())).toEqual({ code: 0, err: '' });
  });

  it('저장소 허용 목록으로 돌리면 ‘목록에 있는데 문서에 없음’(로그인 · 세션 operation)만 나온다 — 조각 operation 위반 0', async () => {
    const r = await run(FRAGMENT);
    expect(r.code).toBe(1);
    const lines = r.err.split('\n').filter((x) => x.startsWith('- '));
    expect(lines.length).toBeGreaterThan(0);
    for (const x of lines) expect(x).toMatch(/^- 허용 목록: (?:「(auth[A-Za-z]+|exportsRenderInput|notify[A-Za-z]+|eventsSubscribe|orgCreateMyProfileRequest|orgGetMyProfileRequest|orgListMyAdminRequests|orgWithdrawMyProfileRequest|orgCreateMyRoleRequest|orgGetMyRoleRequest|orgWithdrawMyRoleRequest|iamEndMyDelegation|iamGetMyAccount|iamGetMyDelegation|iamGetMyPermissions|iamSetMyDelegation|iamCheckMyMail|iamEndMySession|iamGetMyLogins|iamGetMyProfile|iamGetMySessions|iamSetMyProfile)」\(@(public|session)\)|「homeGetSummary」\(@session\))는 문서에 없는 operation입니다/);
  });

  it('없는 권한 id(x-perm)면 실패한다', async () => {
    const f = mutated((d) => { d.paths['/api/v1/dictionary/search']!.get!['x-perm'] = 'dict.nope'; });
    const r = await run(f, emptyOpen());
    expect(r.code).toBe(1);
    expect(r.err).toContain('dictionarySearchItems');
  });

  it('없는 오류 코드(x-errors)면 실패한다', async () => {
    const f = mutated((d) => { d.paths['/api/v1/dictionary/search']!.get!['x-errors'].push('DICT_NO_SUCH_CODE'); });
    const r = await run(f, emptyOpen());
    expect(r.code).toBe(1);
    expect(r.err).toContain('DICT_NO_SUCH_CODE');
  });
});

describe('사전 계약 조각 — 내용', () => {
  it('operation 3개: 경로 · 메서드 · operationId', () => {
    expect(ops.map((o) => `${o.method} ${o.path} ${o.operationId}`).sort()).toEqual([
      'GET /api/v1/dictionary/common-editions dictionaryListCommonEditions',
      'GET /api/v1/dictionary/search dictionarySearchItems',
      'GET /api/v1/dictionary/{kind}/{id} dictionaryGetItem',
    ]);
  });

  it('[ST-R01] 세 operation 모두 x-perm = dict.view(PERMS 역할 * · 범위 org) — 미로그인 401 AUTH_REQUIRED, 403 FORBIDDEN 없음', () => {
    const p = PERMS.find((x) => x.id === 'dict.view')!;
    expect(p).toMatchObject({ roles: ['*'], scope: 'org' });
    for (const o of ops) {
      expect(o['x-perm'], o.operationId).toBe('dict.view');
      expect(o['x-errors'], o.operationId).toContain('AUTH_REQUIRED');
      expect(o['x-errors'], o.operationId).not.toContain('FORBIDDEN');
    }
  });

  it('오류 코드는 기존 domain 코드만(새 코드 없음) — 깨진 커서 VALIDATION_MALFORMED · 없는 항목 NOT_FOUND', () => {
    for (const o of ops) for (const c of o['x-errors']) expect(ERROR_CODES).toContain(c);
    const byId = Object.fromEntries(ops.map((o) => [o.operationId, o['x-errors']]));
    expect(byId.dictionarySearchItems).toEqual(expect.arrayContaining(['VALIDATION_FORMAT', 'VALIDATION_MALFORMED']));
    expect(byId.dictionaryGetItem).toEqual(expect.arrayContaining(['VALIDATION_FORMAT', 'NOT_FOUND']));
  });

  it('[ST-R01 · D-085] 검색 매개변수 = q · kind · src · match · 필터 팝오버 조건(T-P3-007 · F-305) · page · limit · cursor — 사용자 · 프로젝트 사전을 고르는 값이 없다', () => {
    const s = ops.find((o) => o.operationId === 'dictionarySearchItems')!;
    const names = s.parameters!.map((p) => p.name ?? p.$ref!.split('/').pop()!.toLowerCase());
    expect(names).toEqual(['q', 'kind', 'src', 'match', 'st', 'dg', 'fscope', 'fcha', 'since', 'flen', 'fdom', 'disc', 'sort', 'org', 'part', 'page', 'limit', 'cursor']); // org · part = 공통 코드 목록(T-P4-001)
    for (const n of names) expect(n, n).not.toMatch(/user|project|owner/);
    const match = s.parameters!.find((p) => p.name === 'match')!;
    expect(match).toMatchObject({ in: 'query', required: false, schema: { type: 'string', enum: ['auto', 'contains', 'name', 'list'], default: 'auto' } });
    expect(Object.keys(doc.components.schemas.DictSearchPage!.properties!)).toEqual(['items', 'total', 'totalCapped', 'nextCursor', 'mode', 'commonCodeSummary']);
  });

  it('[ST-R06] 상세 종류에 엔터티 용어(entity-term)가 따로 있고 · 상세의 속성 용어 칸(term)은 엔터티 용어에 null', () => {
    const g = ops.find((o) => o.operationId === 'dictionaryGetItem')!;
    const kind = g.parameters!.find((p) => p.name === 'kind') as unknown as { schema: { enum: string[] } };
    expect(kind.schema.enum).toEqual(['word', 'domain', 'term', 'entity-term', 'code']);
    const term = doc.components.schemas.DictItemDetail!.properties!.term as { description: string };
    expect(term.description).toContain('엔터티 용어는 null');
  });

  it('[ST-R10] 상세에 금칙어 · 이음동의어 · 제정차수 · 버전, 도메인 보안 속성이 있다', () => {
    const d = doc.components.schemas.DictItemDetail!.properties!;
    for (const k of ['forbidden', 'synonyms', 'enactRound', 'ver']) expect(d, k).toHaveProperty(k);
    expect(Object.keys(doc.components.schemas.DictSecurity!.properties!)).toEqual(['personal', 'protectLevel', 'encrypted', 'encryptMethod', 'privacyKind', 'privacyBasis']);
  });

  it('[TP2101-01] 검색어 q 설명에 찾는 열(이름 · 약어 · 초성 + 3자 이상 영문 · 설명 · 이음동의어 · 금칙어 = search_extra)과 여러 단어 결합 규칙이 있다', () => {
    const s = ops.find((o) => o.operationId === 'dictionarySearchItems')!;
    const q = s.parameters!.find((p) => p.name === 'q') as unknown as { description: string };
    for (const w of ['이름', '영문약어', '초성', '3글자 이상', '영문명', '설명', '이음동의어', '금칙어', 'search_extra', '2글자 이하', '붙여 쓴 검색어', 'AND', '앞 5단어까지', '넘는 단어는 버림'])
      expect(q.description, w).toContain(w);
  });

  it('[TP2101-04] page = 1 · 생략은 cursor와 함께 줄 수 있고 2쪽 이상만 거부(planPage와 같음) · 상세 400 예시는 종류(kind)', () => {
    const s = ops.find((o) => o.operationId === 'dictionarySearchItems')!;
    expect(s.description).toContain('2쪽 이상(page ≥ 2)과 cursor를 함께 주면 400 VALIDATION_FORMAT');
    const g = doc.paths['/api/v1/dictionary/{kind}/{id}']!.get! as unknown as { responses: Record<string, { content: { 'application/json': { examples: Record<string, { value: { field?: string } }> } } }> };
    const ex = Object.values(g.responses['400']!.content['application/json'].examples).map((e) => e.value.field);
    expect(ex).toEqual(['kind']);
  });
});
