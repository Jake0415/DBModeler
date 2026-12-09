import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildOpenApiDocument } from '../../src/openapi/document.js';
import { kindOfAct } from '../../src/audit/kinds.js';
import { WORK_AUDIT_ACTS } from '@neodb/domain';

/*
 * T-P2-G6F12b — 계약 조각(model-work.openapi.json, T-P2-G6F12) ↔ 앱이 만든 OpenAPI 문서(model-versions-contract.test.ts와 같은 방식) +
 * 읽기 칸이 x-adds-to가 가리킨 곳(model-versions ModelVersionSummary · catalog ModelVersion · Area)에 같은 모양으로 옮겨졌는지.
 */
type Json = Record<string, unknown>;
const fragmentOf = (name: string) => JSON.parse(readFileSync(fileURLToPath(new URL(`../../../../packages/api-client/contract/fragments/${name}.openapi.json`, import.meta.url)), 'utf8')) as Json;
const fragment = fragmentOf('model-work');
let doc: Json;
beforeAll(async () => { doc = (await buildOpenApiDocument()) as Json; }, 60_000);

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
    if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) {
      if (k === '$ref' && typeof x === 'string') { const n = x.split('/').pop()!; if (!out.has(n)) { out.add(n); walk(comps(d).schemas[n]); } } else walk(x);
    }
  };
  walk(root);
  return out;
}
const schemaOf = (op: Json, st: string) => (((op.responses as Record<string, Json>)[st]?.content as Record<string, Json> | undefined)?.['application/json'])?.schema;
const PATH = '/api/v1/areas/{areaId}/versions/{ver}/work';
const want = () => paths(fragment)[PATH]!.put!;
const got = () => paths(doc)[PATH]?.put as Json;

describe('[BH-model-530][R-14] model-work 계약 조각 ↔ 앱 OpenAPI 문서', () => {
  it('[BH-model-530] PUT …/versions/{ver}/work — operationId modelVersionsSetWork · 권한 model.edit · x-errors 집합이 조각과 같다', () => {
    expect(got(), PATH).toBeDefined();
    expect(got().operationId).toBe('modelVersionsSetWork');
    expect(got()['x-perm']).toBe('model.edit');
    expect([...(got()['x-errors'] as string[])].sort()).toEqual([...(want()['x-errors'] as string[])].sort());
  });

  it('[BH-model-530] 매개변수 · 요청 본문 · 200 응답과 거기서 닿는 스키마 전부가 같다', () => {
    expect(params(doc, got())).toEqual(params(fragment, want()));
    const body = (op: Json) => ((op.requestBody as Json).content as Record<string, Json>)['application/json']!.schema;
    expect(body(got())).toEqual(body(want()));
    expect((got().requestBody as Json).required).toBe(true);
    expect(schemaOf(got(), '200')).toEqual(schemaOf(want(), '200'));
    const names = reachable(fragment, [body(want()), schemaOf(want(), '200')]);
    expect([...names].sort()).toEqual(['WorkSetRequest', 'WorkSetSt', 'WorkSt', 'WorkState']);
    for (const n of names) expect(comps(doc).schemas[n], n).toEqual(comps(fragment).schemas[n]);
  });

  it('[BH-model-532][BH-model-533] 오류 응답 상태 · 스키마(409 WorkSetConflict)와 거기서 닿는 스키마 전부가 같다', () => {
    for (const st of Object.keys(want().responses as Json).filter((s) => !s.startsWith('2'))) expect(schemaOf(got(), st), st).toEqual(schemaOf(want(), st));
    expect(schemaOf(got(), '409')).toEqual({ $ref: '#/components/schemas/WorkSetConflict' });
    for (const n of [...reachable(fragment, schemaOf(want(), '409'))]) expect(comps(doc).schemas[n], n).toEqual(comps(fragment).schemas[n]);
  });

  it('[BH-model-528][BH-system-019][BH-system-076][BH-system-077] 읽기 칸 — x-adds-to가 가리킨 조각 스키마와 앱 문서에 같은 이름 · 같은 모양 · 필수 칸으로 있다', () => {
    for (const from of ['WorkVersionFields', 'WorkAreaFields']) {
      const f = comps(fragment).schemas[from] as { required: string[]; properties: Record<string, Json>; 'x-adds-to': string[] };
      for (const target of f['x-adds-to']) {
        const [file, name] = target.split('#/components/schemas/') as [string, string];
        const inFragment = comps(fragmentOf(file.replace('.openapi.json', ''))).schemas[name] as { required: string[]; properties: Record<string, Json> };
        const inDoc = comps(doc).schemas[name] as { required: string[]; properties: Record<string, Json> };
        for (const [k, v] of Object.entries(f.properties)) {
          expect(inFragment.properties[k], `${target} ${k}`).toEqual(v);
          expect(inDoc.properties[k], `문서 ${name} ${k}`).toEqual(v);
        }
        expect(inFragment.required, target).toEqual(expect.arrayContaining(f.required));
        // 조각의 그 스키마 전체가 앱 문서와 같다(옮긴 뒤에도 사본이 어긋나지 않음)
        expect(inDoc, name).toEqual(inFragment);
      }
    }
  });

  it('[BH-model-534] 감사 act 두 개(작업 완료 표시 · 풀기)가 감사 종류 표에 모델로 있다', () => {
    expect(Object.values(WORK_AUDIT_ACTS).map(kindOfAct)).toEqual(['model', 'model']);
  });
});
