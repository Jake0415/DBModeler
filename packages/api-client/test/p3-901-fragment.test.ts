import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsMod from 'ajv-formats';
import { CODE_LIMITS, CODE_OWN_TYPES, DICT_BATCH_VERIFY_ROWS_MAX, POLICY_LEVELS } from '@neodb/domain';
import { DICT_BATCH_CMP_R, codeValuesFrom } from '@neodb/rules';
import { main as checkMain } from '../src/cli/check.js';
import { PACKAGE_ROOT } from '../src/cli/shared.js';

/** T-P3-901 — 코드 그룹 후보 · 왕복 확인 operation과 이미 있는 조각에 더할 칸(x-adds-to). 902 · 117이 앱 문서로 옮긴다 */
type Json = Record<string, unknown>;
type Media = { schema: Json; example?: unknown; examples?: Record<string, { value: unknown }> };
type Op = { operationId: string; 'x-perm': string; 'x-errors': string[]; parameters: Array<{ $ref?: string; name?: string }>; responses: Record<string, { content: Record<string, Media> }> };
type Schema = Json & { properties?: Record<string, Schema>; required?: string[]; enum?: unknown[]; items?: Schema; maxItems?: number; maximum?: number };
type Doc = { paths: Record<string, Record<string, Op>>; components: { schemas: Record<string, Schema>; responses: Record<string, { content: Record<string, Media> }> } };
const file = (n: string) => resolve(PACKAGE_ROOT, `contract/fragments/${n}.openapi.json`);
const load = (n: string) => JSON.parse(readFileSync(file(n), 'utf8')) as Doc;
const F = load('codes');
const S = F.components.schemas;
const ops = Object.fromEntries(Object.entries(F.paths).flatMap(([path, o]) => Object.entries(o).map(([m, op]) => [op.operationId, { ...op, at: `${m.toUpperCase()} ${path}` }])));

const ajv = new Ajv2020({ strict: false, allErrors: true });
(addFormatsMod as unknown as (a: Ajv2020) => void)(ajv);
ajv.addSchema({ $id: 'f', components: F.components });
const errors = (schema: Json, v: unknown): unknown => {
  const fn = ajv.compile(JSON.parse(JSON.stringify(schema).replace(/"#\/components/g, '"f#/components')) as Json);
  return (fn(v) as boolean) ? null : fn.errors;
};

describe('T-P3-901 코드 계약 조각', () => {
  it('계약 검사를 통과한다 — 공개 · 세션 전용 operation 없음', async () => {
    const out: string[] = [];
    const l = vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const e = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const code = await checkMain([file('codes')], { openOperationsFile: resolve(PACKAGE_ROOT, 'test/fixtures/empty.open-operations.json') });
    l.mockRestore();
    e.mockRestore();
    expect(out.join('\n')).toContain('계약 검사 통과 — operation 2개');
    expect(code).toBe(0);
  });
  it('경로 · 권한 — 후보는 사전 보기, 왕복 확인은 사전 쓰기 + 같은 조각의 멱등 키 · 행위자', () => {
    expect(Object.values(ops).map((o) => [o.at, o['x-perm']])).toEqual([['GET /api/v1/dictionary/code-groups', 'dict.view'], ['POST /api/v1/dict-batches/{id}/verify', 'dict.request']]);
    expect(ops.dictBatchesVerify!.parameters.map((p) => p.$ref)).toEqual(['BatchId', 'ActorId', 'IdempotencyKey'].map((n) => `#/components/parameters/${n}`));
    const mark = Object.values(load('dict-batch').paths).flatMap((o) => Object.values(o)).find((o) => o.operationId === 'dictBatchesRevalidate')!;
    expect(ops.dictBatchesVerify!['x-errors']).toEqual(mark['x-errors'].filter((c) => c !== 'CONFLICT_STALE_REVISION'));
  });
  it('예시가 스키마에 맞는다', () => {
    let n = 0;
    const res = (r: { $ref?: string; content?: Record<string, Media> }) => (r.$ref ? F.components.responses[r.$ref.split('/').pop()!]! : r).content!;
    for (const o of Object.values(ops)) for (const [st, r] of Object.entries(o.responses)) for (const m of Object.values(res(r))) {
      for (const v of [...(m.example !== undefined ? [m.example] : []), ...Object.values(m.examples ?? {}).map((x) => x.value)]) { n++; expect(errors(m.schema, v), `${o.operationId} ${st}`).toBeNull(); }
    }
    expect(n).toBeGreaterThan(15);
  });
  it('값 목록 · 상한이 domain · rules와 같다', () => {
    const own = S.DictCodeOwnSpecFields!.properties!;
    expect(own.ownType!.enum).toEqual([...CODE_OWN_TYPES, null]);
    expect(own.ownLength!.maximum).toBe(CODE_LIMITS.ownLength);
    expect(S.CodeGroupList!.properties!.items!.maxItems).toBe(CODE_LIMITS.candidates);
    expect(S.DictBatchVerifyResult!.properties!.rows!.maxItems).toBe(DICT_BATCH_VERIFY_ROWS_MAX);
    expect(S.ModelInputCodeFields!.properties!.codeGroup!.enum).toEqual(['block', 'warn', 'off']);
    expect([...POLICY_LEVELS].sort()).toEqual(['block', 'off', 'warn']);
    const fields = S.DictBatchVerifyRow!.properties!.fields!.items!.properties!.field!.enum as string[];
    for (const f of Object.values(DICT_BATCH_CMP_R).flat()) expect(fields).toContain(f);
  });
  it('[MD-31] 코드값 신청 값 — 계약이 받는 것은 rules도 받고, 미사용 · 상위 값을 싣는다', () => {
    const one = { $ref: '#/components/schemas/DictAfterCodeValue' };
    const ok = { value: '01', meaning: '문서', sort: 1, parentValue: null, status: 'retired' };
    for (const v of [ok, { value: '01', meaning: '문서' }]) { expect(errors(one, v)).toBeNull(); expect(codeValuesFrom([v]).ok).toBe(true); }
    for (const v of [{ ...ok, status: '미사용' }, { ...ok, value: 1 }, { ...ok, sort: -1 }, { value: '01' }]) { expect(errors(one, v)).not.toBeNull(); expect(codeValuesFrom([v]).ok).toBe(false); }
  });
  it('검사 값 목록(vals)은 parent만 더한다 — 있던 상한 · 필수 칸을 갈아 끼우지 않는다', () => {
    expect(Object.keys(S.DictCheckCodeFields!.properties!)).toEqual(['ownType', 'ownLength']);
    expect(Object.keys(S.DictCheckCodeValueFields!.properties!)).toEqual(['parent']);
  });
  it('더하는 칸은 실제 조각의 스키마를 가리키고, 칸은 모두 선택이다', () => {
    const adds = Object.entries(S).filter(([, s]) => Array.isArray(s['x-adds-to']));
    expect(adds.map(([n]) => n)).toEqual(['DictCodeOwnSpecFields', 'DictAfterCodeValue', 'DictCheckCodeFields', 'DictCheckCodeValueFields', 'DictCheckDomainSpecFields', 'ModelInputCodeFields', 'ModelCheckCodeGroupCode']);
    for (const [n, s] of adds) {
      if (n !== 'DictAfterCodeValue') expect(s.required, n).toBeUndefined();
      for (const t of s['x-adds-to'] as string[]) {
        const [f, p] = t.split('.openapi.json#/components/schemas/') as [string, string];
        const target = p.split('/').reduce<Json | undefined>((o, k) => o?.[k] as Json | undefined, load(f).components.schemas);
        expect(target, `${n} → ${t}`).toBeDefined();
      }
    }
  });
});
