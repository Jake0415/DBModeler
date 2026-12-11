import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/*
 * T-P2-102 할 일 1 — 계약 조각(dict.openapi.json) ↔ 앱에서 내보낸 문서(apps/api/openapi/openapi.json) 대조.
 * api:check는 조각 모드가 없어 늘 C10 실패(F-285) — 대신 operationId · x-perm · 매개변수 · 응답 스키마(필수 칸 포함)를 하나하나 맞춘다.
 */
type Json = Record<string, unknown>;
const read = (rel: string) => JSON.parse(readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8')) as Json;
const fragment = read('../../../../packages/api-client/contract/fragments/dict.openapi.json');
const exported = read('../../openapi/openapi.json');

const paths = (d: Json) => d.paths as Record<string, Record<string, Json>>;
const comps = (d: Json) => d.components as { schemas: Record<string, Json>; parameters?: Record<string, Json> };
/** 매개변수 — $ref를 풀고 이름 · 위치 · 필수 · 스키마만(설명 글자는 비교하지 않는다) */
const params = (d: Json, op: Json) =>
  ((op.parameters as Json[] | undefined) ?? [])
    .map((p) => (p.$ref ? comps(d).parameters![String(p.$ref).split('/').pop()!]! : p))
    .map((p) => ({ name: p.name, in: p.in, required: p.required ?? false, schema: p.schema }))
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));
/** 응답 200 스키마에서 닿는 components 이름 전부 */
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

// T-P3-201 조각 dict-publish가 이 조각의 스키마에 더하는 칸(x-adds-to — 앱 문서에는 들어 있고 조각 원본에는 아직 없다, T-P3-202b)
const added = read('../../../../packages/api-client/contract/fragments/dict-publish.openapi.json');
const addedTo = (file: string, name: string): Json => Object.assign({}, ...Object.values(comps(added).schemas)
  .filter((s) => (s['x-adds-to'] as string[] | undefined)?.includes(`${file}#/components/schemas/${name}`)).map((s) => s.properties)) as Json;
const withAdded = (file: string, name: string, s: Json): Json => {
  const more = addedTo(file, name);
  return Object.keys(more).length ? { ...s, properties: { ...(s.properties as Json), ...more } } : s;
};

const OPS = Object.entries(paths(fragment)).map(([path, item]) => ({ path, op: item.get! }));

describe('[T-P2-102] 사전 계약 조각 ↔ 내보낸 OpenAPI 문서', () => {
  it('조각의 operation 3개가 같은 경로 · 메서드 · operationId · x-perm(dict.view)으로 문서에 있다', () => {
    expect(OPS.map((o) => o.op.operationId)).toEqual(['dictionarySearchItems', 'dictionaryGetItem', 'dictionaryListCommonEditions']);
    for (const { path, op } of OPS) {
      const got = paths(exported)[path]?.get;
      expect(got, path).toBeDefined();
      expect(got!.operationId).toBe(op.operationId);
      expect(got!['x-perm']).toBe('dict.view');
      expect(got!['x-perm']).toBe(op['x-perm']);
    }
  });

  it('매개변수(이름 · 위치 · 필수 · 스키마)가 같다', () => {
    for (const { path, op } of OPS) expect(params(exported, paths(exported)[path]!.get!), path).toEqual(params(fragment, op));
  });

  it('200 응답 스키마 · 거기서 닿는 스키마 전부(필수 칸 · 형식 · 설명)가 같다', () => {
    for (const { path, op } of OPS) {
      expect(ok200(paths(exported)[path]!.get!), path).toEqual(ok200(op));
      const names = reachable(fragment, ok200(op));
      expect(names.size).toBeGreaterThan(0);
      for (const n of names) expect(comps(exported).schemas[n], n).toEqual(withAdded('dict.openapi.json', n, comps(fragment).schemas[n]!));
    }
  });

  it('x-errors는 조각 + FORBIDDEN(가드의 dict.view 거부 · 서비스 재검사 — 지금 역할로는 나지 않음)만 더해진다', () => {
    for (const { path, op } of OPS) {
      const got = paths(exported)[path]!.get!['x-errors'] as string[];
      const want = op['x-errors'] as string[];
      expect(want.every((c) => got.includes(c)), path).toBe(true);
      expect(got.filter((c) => !want.includes(c)), path).toEqual(['FORBIDDEN']);
    }
  });
});
