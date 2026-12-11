import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/*
 * T-P3-202b — 계약 조각(dict-publish.openapi.json, T-P3-201) ↔ 앱에서 내보낸 문서(apps/api/openapi/openapi.json). 경로 · operationId · 권한 · x-errors · 매개변수 · 본문 · 응답 스키마.
 */
type Json = Record<string, unknown>;
const read = (rel: string) => JSON.parse(readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8')) as Json;
const fragment = read('../../../../packages/api-client/contract/fragments/dict-publish.openapi.json');
const exported = read('../../openapi/openapi.json');

const paths = (d: Json) => d.paths as Record<string, Record<string, Json>>;
const comps = (d: Json) => d.components as { schemas: Record<string, Json & { properties?: Json }>; parameters?: Record<string, Json> };
const params = (d: Json, op: Json) =>
  ((op.parameters as Json[] | undefined) ?? [])
    .map((p) => (p.$ref ? comps(d).parameters![String(p.$ref).split('/').pop()!]! : p))
    .map((p) => ({ name: p.name, in: p.in, required: p.required ?? false, schema: p.schema }))
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));
function reachable(d: Json, root: unknown, out = new Set<string>()): Set<string> {
  const walk = (v: unknown) => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) {
      if (k === '$ref' && typeof x === 'string') { const n = x.split('/').pop()!; if (!out.has(n)) { out.add(n); walk(comps(d).schemas[n]); } } else walk(x);
    }
  };
  walk(root);
  return out;
}
const schemaOf = (x: unknown) => { const c = (x as Json | undefined)?.content as Record<string, Json> | undefined; return c && Object.fromEntries(Object.entries(c).map(([t, v]) => [t, v.schema])); };
const OPS = Object.entries(paths(fragment)).flatMap(([path, item]) => Object.entries(item).map(([method, op]) => ({ path, method, op, id: String(op.operationId) })));
const got = (o: { path: string; method: string }) => paths(exported)[o.path]?.[o.method] as Json;
/** 앱 공용 스키마 — 다른 조각 시험과 같다(오류 코드 목록 · 설명이 더 있다) */
const SHARED = new Set(['ApiError', 'SessionActorMismatchError', 'IdempotencyKeyConflict', 'DictKind']);
/** 문서가 조각보다 더 가질 수 있는 오류 — 가드 공통(dict.view 거부) · 본문을 받을 수 있는 메서드의 해석 오류 */
const EXTRA_OK = ['FORBIDDEN', 'VALIDATION_MALFORMED'];

describe('T-P3-202b 계약 조각(dict-publish) ↔ 내보낸 OpenAPI 문서', () => {
  it('조각의 operation 10개', () => {
    expect(OPS.map((o) => o.id).sort()).toEqual(['dictionaryCheckPurge', 'dictionaryExportChanges', 'dictionaryGetRelated', 'dictionaryListPurged', 'dictionaryPurge', 'dictionaryRediagnose',
      'publicationsCreate', 'publicationsGet', 'publicationsGetState', 'publicationsList']);
  });

  it.each(OPS.map((o) => [o.id, o] as const))('%s — 권한 · x-errors · 매개변수 · 본문 · 응답이 같다', (_id, o) => {
    const g = got(o);
    expect(g, `${o.method} ${o.path}`).toBeDefined();
    expect(g.operationId).toBe(o.id);
    expect(g['x-perm']).toEqual(o.op['x-perm']);
    const have = g['x-errors'] as string[], want = o.op['x-errors'] as string[];
    expect(want.filter((c) => !have.includes(c))).toEqual([]);
    expect(have.filter((c) => !want.includes(c) && !EXTRA_OK.includes(c))).toEqual([]);
    expect(params(exported, g)).toEqual(params(fragment, o.op));
    expect(schemaOf(g.requestBody)).toEqual(schemaOf(o.op.requestBody));
    const wr = o.op.responses as Record<string, Json>, hr = g.responses as Record<string, Json>;
    for (const st of Object.keys(wr)) expect(schemaOf(hr[st]), st).toEqual(schemaOf(wr[st]));
    const roots = [schemaOf(o.op.requestBody), ...Object.values(wr).map(schemaOf)];
    for (const n of reachable(fragment, roots)) if (!SHARED.has(n)) expect(comps(exported).schemas[n], n).toEqual(comps(fragment).schemas[n]);
  });

  it('[MD-42] 이미 있는 응답에 더할 칸(x-adds-to)이 앱 문서의 그 스키마에 같은 모양으로 있다', () => {
    const adds = Object.entries(comps(fragment).schemas).filter(([, s]) => Array.isArray(s['x-adds-to']));
    expect(adds.map(([n]) => n).sort()).toEqual(['DictChangeExtraFields', 'DictChangePageExtraFields', 'DictDetailLifeFields', 'DictSearchLifeFields']);
    for (const [n, s] of adds) for (const t of s['x-adds-to'] as string[]) {
      const target = comps(exported).schemas[t.split('/').pop()!]!;
      for (const [k, v] of Object.entries(s.properties!)) expect(target.properties![k], `${n}.${k}`).toEqual(v);
    }
    expect(params(exported, paths(exported)['/api/v1/dictionary/changes']!.get!).find((p) => p.name === 'pub')).toEqual({ name: 'pub', in: 'query', required: false, schema: { type: 'integer', minimum: 1 } });
  });
});
