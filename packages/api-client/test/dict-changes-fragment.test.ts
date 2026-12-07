import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DICT_CHANGE_ACT_FILTERS, DICT_CHANGE_LIMIT_MAX, DICT_CHANGE_ORIGINS, DICT_CHANGE_PERIODS, DICT_CHECK_ITEMS_MAX, TEST_ACCOUNTS, type ErrorCode } from '@neodb/domain';
import { actorOf, denyCodeOf, matrixCtx, type PermId } from '@neodb/rules';
import { main as checkMain } from '../src/cli/check.js';
import { PACKAGE_ROOT } from '../src/cli/shared.js';

/**
 * T-P2-201b 사전 신청 검사 · 변경 내역 계약 조각(contract/fragments/dict-changes.openapi.json) — 05 §1 조각 규칙 · 권한 영향 표.
 * api:check에는 조각 모드가 없어(F-285) approvals · catalog처럼 조각 검사 시험으로 대신한다 — 빈 허용 목록으로 C1 ~ C13.
 */
const FRAGMENT = resolve(PACKAGE_ROOT, 'contract/fragments/dict-changes.openapi.json');
const EMPTY_OPEN = resolve(PACKAGE_ROOT, 'test/fixtures/empty.open-operations.json');
type Schema = { type?: string | string[]; enum?: string[]; required?: string[]; properties?: Record<string, Schema>; items?: Schema; minItems?: number; maxItems?: number; maximum?: number; default?: unknown; additionalProperties?: unknown; $ref?: string };
type Op = {
  operationId: string;
  description?: string;
  'x-perm': string | string[];
  'x-errors': string[];
  parameters?: Array<{ name?: string; $ref?: string; schema?: Schema }>;
  requestBody?: { required?: boolean };
  responses: Record<string, { $ref?: string; content?: Record<string, { examples?: Record<string, { value?: { code?: string; field?: string } }> }> }>;
};
const doc = JSON.parse(readFileSync(FRAGMENT, 'utf8')) as { info: { description: string }; paths: Record<string, Record<string, Op>>; components: { schemas: Record<string, Schema>; parameters: Record<string, { schema: Schema }> } };
const ops = Object.entries(doc.paths).flatMap(([path, item]) => Object.entries(item).map(([method, op]) => ({ ...op, method: method.toUpperCase(), path })));
const op = (id: string) => ops.find((x) => x.operationId === id)!;
const codesOf = (id: string, status: string) => Object.values(op(id).responses[status]?.content?.['application/json']?.examples ?? {}).map((e) => e.value?.code);
const S = doc.components.schemas;

describe('dict-changes 계약 조각 — operation · x-perm · x-errors', () => {
  it('operation 2개(메서드 · 경로 · operationId · x-perm) — 새 오류 코드 없음', () => {
    expect(ops.map((o) => `${o.method} ${o.path} ${o.operationId} ${JSON.stringify(o['x-perm'])}`).sort()).toEqual([
      'GET /api/v1/dictionary/changes dictionaryListChanges "dict.view"',
      'POST /api/v1/dictionary/check dictionaryCheckItems "dict.request"',
    ]);
    expect(doc.info.description).toMatch(/새 오류 코드 없음/);
  });

  it('신청 미리 검사 — 1 ~ 500건 · 항목 키 · checkItems · 읽기만(Idempotency-Key 없음) · 서버 재검사가 막는 판정', () => {
    const c = op('dictionaryCheckItems');
    expect(c.requestBody?.required).toBe(true);
    expect(S.DictCheckRequest!.properties!.items).toMatchObject({ minItems: 1, maxItems: DICT_CHECK_ITEMS_MAX });
    expect(S.DictCheckRequest!.additionalProperties).toBe(false);
    expect(S.DictCheckItem!.required).toEqual(['key', 'kind', 'name']);
    expect(S.DictCheckItem!.additionalProperties).toBe(false);
    expect(S.DictCheckKind!.enum).toEqual(['word', 'domain', 'term', 'entity-term', 'code', 'class']);
    expect(S.DictCheckProblem!.properties!.lvl!.enum).toEqual(['block', 'warn']);
    expect(S.DictCheckResult!.required).toEqual(['policyVer', 'blocking', 'results']);
    expect((c.parameters ?? []).map((p) => p.$ref)).not.toContain('#/components/parameters/IdempotencyKey');
    expect(c.description).toMatch(/checkItems/);
    expect(c.description).toMatch(/막는 판정의 근거가 아니다/);
    expect(c.description).toMatch(/dictionarySearchItems/); // 검색 API로 대신하지 않는 이유
    expect(c['x-errors']).toEqual(expect.arrayContaining(['FORBIDDEN', 'VALIDATION_FORMAT', 'VALIDATION_MALFORMED']));
    expect(codesOf('dictionaryCheckItems', '403')).toEqual(['FORBIDDEN']);
  });

  it('변경 내역 — 매개변수(q · act · per · page · limit)와 값 목록이 domain 계약과 같다 · 정렬 매개변수 없음(최근 순 고정)', () => {
    const l = op('dictionaryListChanges');
    expect((l.parameters ?? []).map((p) => p.name ?? p.$ref)).toEqual(['q', 'act', 'per', 'page', '#/components/parameters/Limit']);
    const p = (n: string) => l.parameters!.find((x) => x.name === n)!.schema!;
    expect(p('act').enum).toEqual([...DICT_CHANGE_ACT_FILTERS]);
    expect(p('per').enum).toEqual([...DICT_CHANGE_PERIODS]);
    expect(p('per').default).toBe('30');
    expect(doc.components.parameters.Limit.schema.maximum).toBe(DICT_CHANGE_LIMIT_MAX);
    expect(S.DictChange!.properties!.origin!.enum).toEqual([...DICT_CHANGE_ORIGINS]);
    expect(S.DictChangePage!.required).toEqual(['items', 'total', 'base', 'since']);
    expect(l.description).toMatch(/appr\.doc_items/);
    expect(l.description).toMatch(/dict-direct:/);
    expect(l['x-errors']).not.toContain('FORBIDDEN');
    expect(codesOf('dictionaryListChanges', '400').every((c) => c === 'VALIDATION_FORMAT')).toBe(true);
  });

  it('조각이 계약 검사(api:check 규칙 C1 ~ C13)를 통과한다', async () => {
    const out: string[] = [];
    const lg = vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const er = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const code = await checkMain([FRAGMENT], { openOperationsFile: EMPTY_OPEN });
    lg.mockRestore();
    er.mockRestore();
    expect(out.join('\n')).toContain('계약 검사 통과 — operation 2개');
    expect(code).toBe(0);
  });
});

/* ---------- 권한 영향 — 가드(x-perm) 역할별 기대(시험 계정 전체) ---------- */
type Want = null | ErrorCode;
const F = 'FORBIDDEN' as const;
const actors = TEST_ACCOUNTS.map((a) => actorOf(a));
const ctx = matrixCtx(actors);
const ids = TEST_ACCOUNTS.map((a) => a.id);
const all = (v: Want) => Object.fromEntries(ids.map((i) => [i, v]));
const guard = (perm: string | string[]) =>
  Object.fromEntries(
    actors.map((u) => {
      const codes = (Array.isArray(perm) ? perm : [perm]).map((p) => denyCodeOf(ctx, u, p as PermId));
      return [u.id, codes.includes(null) ? null : (codes[0] ?? F)];
    }),
  );

describe('권한 영향 — 역할별 기대', () => {
  it('신청 미리 검사(dict.request) — 모델러 · 업무 담당자 · DA 200, Admin · 기관 담당자 · 감리 · 조회만 · 중지 · 기한 403', () => {
    expect(guard(op('dictionaryCheckItems')['x-perm'])).toEqual({ ...all(F), tda: null, tda2: null, tmod: null, tmodin: null, tdatmp: null, tmulti: null, tbiz: null });
  });
  it('변경 내역(dict.view) — 로그인한 활성 계정 전부 200(조회만 · 감리 포함), 기한 만료 · 중지만 거부', () => {
    expect(guard(op('dictionaryListChanges')['x-perm'])).toEqual({ ...all(null), texp: F, tstop: F });
  });
});
