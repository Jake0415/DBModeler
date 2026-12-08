import { describe, expect, it, vi } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import ts from 'typescript';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { DICT_KINDS, SYSTEM_CODE_RE, TEST_ACCOUNTS, defaultCheckPolicy, type ErrorCode } from '@neodb/domain';
import { actorOf, checkItem, denyCodeOf, matrixCtx, type CheckCtxInput, type PermId } from '@neodb/rules';
import { main as checkMain } from '../src/cli/check.js';
import { generateClient } from '../src/codegen.js';
import { PACKAGE_ROOT } from '../src/cli/shared.js';

/**
 * T-P2-G6F14 사전 검사 문맥 계약 조각(contract/fragments/dict-check-context.openapi.json, D-071).
 * 화면(G6F03 바구니 · G6F04 직접 등록 표)이 @neodb/rules dictCheck를 입력 중에 돌리도록 CheckCtxInput 모양을 그대로 내려준다 — BE 구현은 G6F11.
 * ① 조각 규칙(api:check C1 ~ C13) ② 스키마 ↔ CheckCtxInput: 조각에서 생성한 형이 CheckCtxInput에 대입되고, domain 원소 형이 생성 형에 대입된다(tsc)
 * ③ ajv로 실제 모양(defaultCheckPolicy 등) 통과 · batch · self 거부 ④ ETag · 304 ⑤ 권한 영향(dict.request).
 */
const FRAGMENT = resolve(PACKAGE_ROOT, 'contract/fragments/dict-check-context.openapi.json');
const EMPTY_OPEN = resolve(PACKAGE_ROOT, 'test/fixtures/empty.open-operations.json');
const REPO = resolve(PACKAGE_ROOT, '../..');
type Schema = { type?: string | string[]; enum?: unknown[]; required?: string[]; properties?: Record<string, Schema>; items?: Schema; pattern?: string; additionalProperties?: unknown; $ref?: string; description?: string };
type Resp = { description?: string; $ref?: string; headers?: Record<string, { description?: string; schema?: Schema }>; content?: Record<string, { schema?: Schema; examples?: Record<string, { value?: Record<string, unknown> }> }> };
type Op = { operationId: string; description: string; 'x-perm': string; 'x-errors': string[]; parameters?: Array<{ name: string; in: string; required?: boolean; schema: Schema; description?: string }>; requestBody?: unknown; responses: Record<string, Resp> };
const doc = JSON.parse(readFileSync(FRAGMENT, 'utf8')) as { info: { description: string }; paths: Record<string, Record<string, Op>>; components: { schemas: Record<string, Schema> } };
const S = doc.components.schemas;
const op = doc.paths['/api/v1/dictionary/check-context']!.get!;
const param = (n: string) => op.parameters!.find((p) => p.name === n)!;
const codesOf = (status: string) => Object.values(op.responses[status]?.content?.['application/json']?.examples ?? {}).map((e) => e.value?.code);

const ajv = new Ajv2020({ strict: false, allErrors: true });
ajv.addSchema({ $id: 'cc', components: doc.components });
const valid = (name: string, v: unknown) => {
  const f = ajv.getSchema(`cc#/components/schemas/${name}`)!;
  const ok = f(v) as boolean;
  return ok ? true : JSON.stringify(f.errors);
};

/** 화면이 받을 법한 실제 모양 — domain 기본 검수 기준 그대로 */
const sample = (): Required<Omit<CheckCtxInput, 'batch' | 'self'>> => ({
  dict: [
    { id: 'w1', kind: 'word', name: '고객', abbr: 'CUST', ver: 1, status: 'active', syn: ['손님'], forbid: ['고갱'], isFormat: false },
    { id: 'w2', kind: 'word', name: '번호', abbr: 'NO', ver: 2, status: 'active', syn: [], forbid: [], isFormat: true, cls: '번호' },
    { id: 'd1', kind: 'domain', name: '번호V20', abbr: 'NOV20', ver: 1, status: 'retired' },
  ],
  open: [
    { doc: 'REQ-2026-0001', item: { key: 'k1', kind: 'word', op: 'add', name: '회원', abbr: 'MBR' } },
    { doc: null, item: { kind: 'code', name: '상태코드', vals: [{ v: '01', nm: '사용' }], codeScope: 'system', sys: 'CRM' } },
  ],
  policy: defaultCheckPolicy(),
  classes: [{ name: '번호', fw: '번호', group: 'G1', active: true }],
  groups: [{ id: 'G1', name: '식별', active: true }],
  types: [
    { ab: 'V', n: '문자(가변)', arg: 'n', active: true, scope: '공통' },
    { ab: 'TS', n: '일시', arg: 'f', active: false, scope: 'CRM' },
  ],
  sysName: { CRM: '고객관리' },
});

describe('dict-check-context 계약 조각 — operation · 쿼리 · 응답', () => {
  it('operation 1개 — GET /api/v1/dictionary/check-context · dictionaryGetCheckContext · dict.request · 본문 없음 · 새 오류 코드 없음', () => {
    const ids = Object.entries(doc.paths).flatMap(([p, item]) => Object.entries(item).map(([m, o]) => `${m.toUpperCase()} ${p} ${o.operationId} ${o['x-perm']}`));
    expect(ids).toEqual(['GET /api/v1/dictionary/check-context dictionaryGetCheckContext dict.request']);
    expect(op.requestBody).toBeUndefined();
    expect(doc.info.description).toMatch(/새 오류 코드 없음/);
    expect(doc.info.description).toMatch(/PERMS 변경 없음/);
  });

  it('쿼리 system(선택, 시스템 코드 형식) · If-None-Match 머리글 — 그 밖의 매개변수 없음', () => {
    expect(op.parameters!.map((p) => `${p.in}:${p.name}:${p.required ?? false}`)).toEqual(['query:system:false', 'header:If-None-Match:false']);
    expect(param('system').schema.pattern).toBe(SYSTEM_CODE_RE.source);
    expect(param('system').description).toMatch(/공통/);
  });

  it('응답 본문 = CheckCtxInput에서 batch · self를 뺀 모양 — 칸 7개 모두 필수 · 그 밖의 칸 거부', () => {
    const c = S.DictCheckContext!;
    expect(c.required).toEqual(['dict', 'open', 'policy', 'classes', 'groups', 'types', 'sysName']);
    expect(Object.keys(c.properties!)).toEqual(c.required);
    expect(c.additionalProperties).toBe(false);
    expect(op.responses['200']!.content!['application/json']!.schema!.$ref).toBe('#/components/schemas/DictCheckContext');
    expect(S.DictCheckDictEntry!.properties!.kind!.$ref ?? S.DictCheckDictEntry!.properties!.kind!.enum).toBeTruthy();
    expect(S.DictKind!.enum).toEqual([...DICT_KINDS]);
    expect(S.DictCheckDictEntry!.properties!.status!.enum).toEqual(['active', 'retired', 'archived']);
    expect(op.description).toMatch(/batch · self/);
    expect(op.description).toMatch(/반영된/);
    expect(op.description).toMatch(/canUserSeeDoc/);
  });

  it('ajv — 실제 모양(defaultCheckPolicy 포함) 통과 · 200 예시 통과 · batch · self · 모르는 칸 거부', () => {
    expect(valid('DictCheckContext', sample())).toBe(true);
    const ex = op.responses['200']!.content!['application/json']!.examples!;
    for (const e of Object.values(ex)) expect(valid('DictCheckContext', e.value)).toBe(true);
    expect(valid('DictCheckContext', { ...sample(), batch: [] })).not.toBe(true);
    expect(valid('DictCheckContext', { ...sample(), self: 'w1' })).not.toBe(true);
    const bad = sample();
    (bad.dict[0] as unknown as Record<string, unknown>).scopeRaw = {};
    expect(valid('DictCheckContext', bad)).not.toBe(true);
    const noPolicy: Partial<ReturnType<typeof sample>> = sample();
    delete noPolicy.policy;
    expect(valid('DictCheckContext', noPolicy)).not.toBe(true);
  });

  it('200 예시를 checkItem(rules)에 그대로 넣으면 판정이 돈다(화면이 쓰는 방식)', () => {
    const ex = Object.values(op.responses['200']!.content!['application/json']!.examples!)[0]!.value as unknown as CheckCtxInput;
    const r = checkItem({ kind: 'word', name: '고객', abbr: 'CUST' }, ex);
    expect(Array.isArray(r)).toBe(true);
  });

  it('ETag · 304 — 200 · 304에 ETag, 304는 본문 없음, Cache-Control private · no-cache', () => {
    const h200 = op.responses['200']!.headers!;
    expect(Object.keys(h200).sort()).toEqual(['Cache-Control', 'ETag']);
    expect(h200.ETag!.description).toMatch(/If-None-Match/);
    expect(h200['Cache-Control']!.description).toMatch(/private/);
    expect(h200['Cache-Control']!.description).toMatch(/no-cache/);
    const r304 = op.responses['304']!;
    expect(r304.content).toBeUndefined();
    expect(Object.keys(r304.headers!)).toEqual(['ETag']);
    expect(param('If-None-Match').schema.type).toBe('string');
  });

  it('오류 — 403 FORBIDDEN(dict.request 없음) · FORBIDDEN_SCOPE(범위 밖 · 없는 시스템) · 400 VALIDATION_FORMAT(system 형식)', () => {
    expect(op['x-errors']).toEqual(expect.arrayContaining(['FORBIDDEN', 'FORBIDDEN_SCOPE', 'VALIDATION_FORMAT', 'AUTH_REQUIRED', 'SERVER_INTERNAL']));
    expect(op['x-errors']).not.toContain('NOT_FOUND');
    expect(codesOf('403').sort()).toEqual(['FORBIDDEN', 'FORBIDDEN_SCOPE']);
    expect(codesOf('400')).toEqual(['VALIDATION_FORMAT']);
  });

  it('조각이 계약 검사(api:check 규칙 C1 ~ C13)를 통과한다', async () => {
    const out: string[] = [];
    const lg = vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const er = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const code = await checkMain([FRAGMENT], { openOperationsFile: EMPTY_OPEN });
    lg.mockRestore();
    er.mockRestore();
    expect(out.join('\n')).toContain('계약 검사 통과 — operation 1개');
    expect(code).toBe(0);
  });
});

/* ---------- 조각 → 생성 형 ↔ domain · rules 형(tsc) ---------- */
describe('생성 형 ↔ CheckCtxInput — 조각과 domain 형이 같은 모양', () => {
  it('생성 응답 형이 CheckCtxInput에 대입되고, domain 원소 형(CheckDictEntry · CheckOpenItem · CheckPolicy · CheckClass · CheckGroup · CheckType)이 생성 형에 대입된다', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'neodb-g6f14-'));
    try {
      await generateClient(doc, dir);
      const assert = [
        "import type { DictionaryGetCheckContextResponses, DictCheckContext } from './types.gen.js';",
        "import type { CheckCtxInput } from '@neodb/rules';",
        "import type { CheckDictEntry, CheckOpenItem, CheckPolicy, CheckClass, CheckGroup, CheckType } from '@neodb/domain';",
        'type Body = DictionaryGetCheckContextResponses[200];',
        'type Eq<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;',
        'const isCtx = (b: Body): CheckCtxInput => b;',
        'type El<A> = A extends ReadonlyArray<infer T> ? T : never;',
        'const e1 = (x: CheckDictEntry): El<DictCheckContext["dict"]> => x;',
        'const e2 = (x: CheckOpenItem): El<DictCheckContext["open"]> => x;',
        'const e3 = (x: CheckPolicy): DictCheckContext["policy"] => x;',
        'const e4 = (x: CheckClass): El<DictCheckContext["classes"]> => x;',
        'const e5 = (x: CheckGroup): El<DictCheckContext["groups"]> => x;',
        'const e6 = (x: CheckType): El<DictCheckContext["types"]> => x;',
        'const k: Eq<keyof Body, Exclude<keyof CheckCtxInput, "batch" | "self">> = true;',
        'export { isCtx, e1, e2, e3, e4, e5, e6, k };',
        '',
      ].join('\n');
      writeFileSync(join(dir, 'assert.ts'), assert);
      const program = ts.createProgram([join(dir, 'assert.ts')], {
        strict: true,
        noEmit: true,
        skipLibCheck: true,
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
        paths: { '@neodb/rules': [join(REPO, 'packages/rules/src/index.ts')], '@neodb/domain': [join(REPO, 'packages/domain/src/index.ts')] },
      });
      const diags = ts.getPreEmitDiagnostics(program).map((d) => `${d.file ? d.file.fileName.split(/[\\/]/).pop() : ''}: ${ts.flattenDiagnosticMessageText(d.messageText, '\n')}`);
      expect(diags).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);
});

/* ---------- 권한 영향 — 가드(x-perm) 역할별 기대(시험 계정 전체) ---------- */
type Want = null | ErrorCode;
const F = 'FORBIDDEN' as const;
const actors = TEST_ACCOUNTS.map((a) => actorOf(a));
const ctx = matrixCtx(actors);
const all = (v: Want) => Object.fromEntries(TEST_ACCOUNTS.map((a) => [a.id, v]));
describe('권한 영향 — 역할별 기대', () => {
  it('검사 문맥(dict.request) — 모델러 · 업무 담당자 · DA 200, Admin · 기관 담당자 · 감리 · 조회만 · 중지 · 기한 403(POST /dictionary/check와 같음)', () => {
    const got = Object.fromEntries(actors.map((u) => [u.id, denyCodeOf(ctx, u, op['x-perm'] as PermId) ?? null]));
    expect(got).toEqual({ ...all(F), tda: null, tda2: null, tmod: null, tmodin: null, tdatmp: null, tmulti: null, tbiz: null });
  });
});
