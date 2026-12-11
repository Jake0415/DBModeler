import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DICT_CHECK_CONTEXT_OPS, DICT_CHECK_CONTEXT_SCHEMAS } from '../../src/dict/dict-check-context-contract.js';
import { hiddenCtxItem, visibleCtxItem, type CheckInput } from '../../src/dict/dict-check.ctx.js';
import { contextEtag, etagMatches } from '../../src/dict/dict-check.service.js';

/*
 * T-P2-G6F11 7번 — 계약 조각(dict-check-context.openapi.json, T-P2-G6F14) ↔ 앱에서 내보낸 문서(apps/api/openapi/openapi.json) 대조(dict-changes-contract.test.ts와 같은 방식)
 * + 응답 조립 도우미(허용 목록 · ETag) 단위 시험.
 */
type Json = Record<string, unknown>;
const read = (rel: string) => JSON.parse(readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8')) as Json;
const fragment = read('../../../../packages/api-client/contract/fragments/dict-check-context.openapi.json');
const exported = read('../../openapi/openapi.json');
const PATH = '/api/v1/dictionary/check-context';
const schemas = (d: Json) => (d.components as { schemas: Record<string, Json> }).schemas;
const opOf = (d: Json) => (d.paths as Record<string, Record<string, Json>>)[PATH]?.get as Json;
const params = (op: Json) => ((op.parameters as Json[]) ?? []).map((p) => ({ name: p.name, in: p.in, required: p.required ?? false, schema: p.schema })).sort((a, b) => String(a.name).localeCompare(String(b.name)));
/** T-P3-301 조각이 이 조각에 더하는 칸(x-adds-to) — 분류 id(DictCheckClassFields) · 정책 naming의 소수점 기호(DictCheckPolicyFields). 앱 문서에만 들어 있다 */
const addFields = (frag: string, name: string) => (schemas(read(`../../../../packages/api-client/contract/fragments/${frag}.openapi.json`))[name] as { required: string[]; properties: Json });
function withP3(n: string): Json {
  const s = structuredClone(schemas(fragment)[n]!) as Json & { required: string[]; properties: Record<string, Json> };
  if (n === 'DictCheckClass') {
    const add = addFields('domain-groups', 'DictCheckClassFields');
    Object.assign(s.properties, add.properties);
    s.required = [...add.required, ...s.required];
  }
  if (n === 'DictCheckPolicy') Object.assign((s.properties.naming as { properties: Json }).properties, addFields('rules', 'DictCheckPolicyFields').properties);
  return s;
}
/** 앱이 다른 조각의 같은 이름 스키마를 쓰는 것 — 값 목록만 견준다(설명 문구가 조각마다 다르다) */
const SHARED = ['ApiError', 'DictKind', 'DictCheckKind'];

describe('[TPG6F14-01] 사전 검사 문맥 계약 조각 ↔ 내보낸 OpenAPI 문서', () => {
  it('[TPG6F14-01] operation이 같은 경로 · 메서드 · operationId · x-perm(dict.request) · 매개변수(system · If-None-Match)로 문서에 있다', () => {
    const want = opOf(fragment), got = opOf(exported);
    expect(got, PATH).toBeDefined();
    expect([got.operationId, got['x-perm']]).toEqual(['dictionaryGetCheckContext', 'dict.request']);
    expect(got.operationId).toBe(want.operationId);
    expect(params(got)).toEqual(params(want));
    expect(got.summary).toBe(want.summary);
    expect(got.description).toBe(want.description);
  });

  it('[TPG6F14-04] 200 응답 = DictCheckContext + ETag · Cache-Control 머리, 304 응답(본문 없음 · ETag)이 문서에 있다', () => {
    const want = opOf(fragment).responses as Record<string, Json>, got = opOf(exported).responses as Record<string, Json>;
    const body = (r: Json) => ((r.content as Record<string, Json>)['application/json']!.schema);
    expect(body(got['200']!)).toEqual(body(want['200']!));
    expect(Object.keys(got['200']!.headers as Json).sort()).toEqual(Object.keys(want['200']!.headers as Json).sort());
    expect(got['304']).toBeDefined();
    expect(got['304']!.content).toBeUndefined();
    expect(Object.keys(got['304']!.headers as Json)).toEqual(['ETag']);
  });

  it('[TPG6F14-02] 조각의 스키마 전부가 문서에 같은 모양으로 있다 — 닫힌 스키마(additionalProperties false) 그대로', () => {
    const names = Object.keys(schemas(fragment));
    expect(names.length).toBeGreaterThan(10);
    for (const n of names) {
      if (SHARED.includes(n)) {
        if (schemas(fragment)[n]!.enum) expect(schemas(exported)[n]!.enum, n).toEqual(schemas(fragment)[n]!.enum);
        continue;
      }
      expect(schemas(exported)[n], n).toEqual(withP3(n));
    }
    expect(Object.keys(DICT_CHECK_CONTEXT_SCHEMAS).sort()).toEqual(names.filter((n) => !SHARED.includes(n)).sort());
    expect(DICT_CHECK_CONTEXT_OPS.dictionaryGetCheckContext.params.system.schema.pattern).toBe('^[A-Z][A-Z0-9]{1,9}$');
  });

  it('[TPG6F14-06] x-errors — 조각의 오류 코드가 모두 문서에 있다', () => {
    const want = opOf(fragment)['x-errors'] as string[], got = opOf(exported)['x-errors'] as string[];
    for (const c of want) expect(got, c).toContain(c);
  });
});

describe('[TPG6F14-02] 검사 문맥 항목 · ETag 도우미', () => {
  const item: CheckInput = { key: 'c1', kind: 'code', op: 'add', name: '시험코드', abbr: 'TEST_CD', eng: 'Test', desc: '설명', dom: '코드C2', codeScope: 'system', sys: 'ERP', scopeRaw: { scope: 'system', targetSystem: 'ERP' }, vals: [{ v: 'A', nm: '가' }], chg: ['name'] };

  it('[TPG6F14-02] 볼 수 있는 문서 항목 = 계약 칸만 — 서버 내부 칸(scopeRaw · chg)과 계약에 없는 칸은 뺀다', () => {
    const out = visibleCtxItem({ ...item, extra: 'x' } as CheckInput);
    expect(out).toEqual({ key: 'c1', kind: 'code', op: 'add', name: '시험코드', abbr: 'TEST_CD', eng: 'Test', desc: '설명', dom: '코드C2', codeScope: 'system', sys: 'ERP', vals: [{ v: 'A', nm: '가' }] });
    const allowed = Object.keys((DICT_CHECK_CONTEXT_SCHEMAS.DictCheckCtxItem as { properties: Json }).properties);
    for (const k of Object.keys(out)) expect(allowed).toContain(k);
  });

  it('[TPG6F14-02][R-07] 볼 수 없는 문서 항목 = 허용 목록 — 신규 단어만 abbr, 그 밖의 종류는 kind · name', () => {
    expect(hiddenCtxItem(item)).toEqual({ kind: 'code', name: '시험코드' });
    expect(hiddenCtxItem({ key: 'w', kind: 'word', op: 'add', name: '새말', abbr: 'NEWW', eng: 'New', desc: '비밀 설명' })).toEqual({ kind: 'word', name: '새말', abbr: 'NEWW' });
    expect(hiddenCtxItem({ key: 't', kind: 'term', op: 'add', name: '새용어', abbr: 'NEW_T', dom: '번호V20' })).toEqual({ kind: 'term', name: '새용어' });
  });

  it('[TPG6F14-04] ETag = 본문 해시의 약한 ETag — 본문이 같으면 같고 다르면 다르다 · If-None-Match는 목록 · * · W/ 유무를 가리지 않는다', () => {
    const a = contextEtag({ dict: [], open: [] }), b = contextEtag({ dict: [], open: [{ doc: null }] });
    expect(a).toMatch(/^W\/"[A-Za-z0-9_-]{43}"$/);
    expect(contextEtag({ dict: [], open: [] })).toBe(a);
    expect(b).not.toBe(a);
    expect(etagMatches(a, a)).toBe(true);
    expect(etagMatches(a.replace(/^W\//, ''), a)).toBe(true);
    expect(etagMatches(`"x", ${a}`, a)).toBe(true);
    expect(etagMatches('*', a)).toBe(true);
    expect(etagMatches(b, a)).toBe(false);
    expect(etagMatches(undefined, a)).toBe(false);
    expect(etagMatches('', a)).toBe(false);
  });
});
