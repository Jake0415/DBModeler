import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/*
 * T-P2-202b 할 일 1 — 계약 조각(dict-changes.openapi.json) ↔ 앱에서 내보낸 문서(apps/api/openapi/openapi.json) 대조(dict-contract.test.ts와 같은 방식).
 * operationId · 메서드 · x-perm · 매개변수 · 요청 본문 · 200 응답 스키마(닿는 스키마 전부) · x-errors.
 */
type Json = Record<string, unknown>;
const read = (rel: string) => JSON.parse(readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8')) as Json;
const fragment = read('../../../../packages/api-client/contract/fragments/dict-changes.openapi.json');
const exported = read('../../openapi/openapi.json');

const paths = (d: Json) => d.paths as Record<string, Record<string, Json>>;
const comps = (d: Json) => d.components as { schemas: Record<string, Json>; parameters?: Record<string, Json> };
const params = (d: Json, op: Json) =>
  ((op.parameters as Json[] | undefined) ?? [])
    .map((p) => (p.$ref ? comps(d).parameters![String(p.$ref).split('/').pop()!]! : p))
    .map((p) => ({ name: p.name, in: p.in, required: p.required ?? false, schema: p.schema }))
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));
function reachable(d: Json, root: unknown, out = new Set<string>()): Set<string> {
  const walk = (v: unknown) => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (v && typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) {
        if (k === '$ref' && typeof x === 'string') {
          const n = x.split('/').pop()!;
          if (!out.has(n)) { out.add(n); walk(comps(d).schemas[n]); }
        } else walk(x);
      }
    }
  };
  walk(root);
  return out;
}
const ok200 = (op: Json) => ((op.responses as Record<string, Json>)['200']!.content as Record<string, Json>)['application/json']!.schema;
const reqBody = (op: Json) => ((op.requestBody as Json | undefined)?.content as Record<string, Json> | undefined)?.['application/json']?.schema;

// T-P3-201 조각 dict-publish가 이 조각의 스키마에 더하는 칸(x-adds-to — 앱 문서에는 들어 있고 조각 원본에는 아직 없다, T-P3-202b)
// + T-P5-402 조각 model-w2의 DictChangeSeqFields(DictChange.seq — 반영 순번, T-P5-301이 앱 문서에 붙임)
const added = read('../../../../packages/api-client/contract/fragments/dict-publish.openapi.json');
const addedW2 = read('../../../../packages/api-client/contract/fragments/model-w2.openapi.json');
const addedTo = (file: string, name: string): Json => Object.assign({}, ...[...Object.values(comps(added).schemas), ...Object.values(comps(addedW2).schemas)]
  .filter((s) => (s['x-adds-to'] as string[] | undefined)?.includes(`${file}#/components/schemas/${name}`)).map((s) => s.properties)) as Json;
const withAdded = (file: string, name: string, s: Json): Json => {
  const more = addedTo(file, name);
  return Object.keys(more).length ? { ...s, properties: { ...(s.properties as Json), ...more } } : s;
};
/** 공표 차수로 열기(BH-dict-history-021 — 조각 DictChangePageExtraFields.focus 설명) */
const PUB_PARAM = { name: 'pub', in: 'query', required: false, schema: { type: 'integer', minimum: 1 } };

const OPS = Object.entries(paths(fragment)).flatMap(([path, item]) => Object.entries(item).map(([method, op]) => ({ path, method, op })));
/** 문서가 조각보다 더 가질 수 있는 오류 — 가드 공통(FORBIDDEN: dict.view 거부 · 서비스 재검사, SESSION_ORIGIN_MISMATCH: 변경 요청의 출처 검사) */
const EXTRA_OK = ['FORBIDDEN', 'SESSION_ORIGIN_MISMATCH'];

describe('[T-P2-202b] 사전 신청 검사 · 변경 내역 계약 조각 ↔ 내보낸 OpenAPI 문서', () => {
  it('operation 2개가 같은 경로 · 메서드 · operationId · x-perm으로 문서에 있다', () => {
    expect(OPS.map((o) => `${o.method} ${o.op.operationId} ${o.op['x-perm']}`)).toEqual(['post dictionaryCheckItems dict.request', 'get dictionaryListChanges dict.view']);
    for (const { path, method, op } of OPS) {
      const got = paths(exported)[path]?.[method];
      expect(got, path).toBeDefined();
      expect(got!.operationId).toBe(op.operationId);
      expect(got!['x-perm']).toBe(op['x-perm']);
    }
  });

  it('매개변수 · 요청 본문 스키마가 같다', () => {
    for (const { path, method, op } of OPS) {
      const got = paths(exported)[path]![method]!;
      expect(params(exported, got), path).toEqual([...params(fragment, op), ...(op.operationId === 'dictionaryListChanges' ? [PUB_PARAM] : [])].sort((a, b) => String(a.name).localeCompare(String(b.name))));
      expect(reqBody(got), path).toEqual(reqBody(op));
    }
  });

  it('200 응답 · 요청 본문에서 닿는 스키마 전부가 같다(DictKind는 dict 조각 것 — 값 목록만)', () => {
    for (const { path, method, op } of OPS) {
      const got = paths(exported)[path]![method]!;
      expect(ok200(got), path).toEqual(ok200(op));
      const names = reachable(fragment, [ok200(op), reqBody(op)]);
      expect(names.size).toBeGreaterThan(0);
      for (const n of names) {
        if (n === 'DictKind') expect(comps(exported).schemas[n]!.enum).toEqual(comps(fragment).schemas[n]!.enum);
        else expect(comps(exported).schemas[n], n).toEqual(withAdded('dict-changes.openapi.json', n, comps(fragment).schemas[n]!));
      }
    }
  });

  it('x-errors는 조각 전부 + 가드 공통 오류만 더해진다', () => {
    for (const { path, method, op } of OPS) {
      const got = paths(exported)[path]![method]!['x-errors'] as string[];
      const want = op['x-errors'] as string[];
      expect(want.filter((c) => !got.includes(c)), path).toEqual([]);
      expect(got.filter((c) => !want.includes(c) && !EXTRA_OK.includes(c)), path).toEqual([]);
    }
  });
});
