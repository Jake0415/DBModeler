import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildOpenApiDocument } from '../../src/openapi/document.js';
import { DBCAT_OPS, DBCAT_SCHEMAS } from '../../src/dbcat/dbcat-contract.js';

/*
 * T-P5-203 — 계약 조각(dbcat.openapi.json, T-P5-202) ↔ 앱이 만든 OpenAPI 문서(메모리에서 buildOpenApiDocument — 생성 파일 apps/api/openapi는 api:verify 몫).
 * C1 operation 14개: operationId · x-perm · x-errors(응답 오류 코드가 조각 밖으로 나가지 않음) · 매개변수 · 요청 본문 · 성공 상태 · 성공 응답 스키마와 거기서 닿는 스키마 전부.
 * T-P5-204 — C2 operation 9개(모델 비교 · CSV · ALTER · 준수 · 요약 · 산출물 · 제외 규칙)도 같은 검사를 받는다(조각의 operation 23개 전부).
 */
type Json = Record<string, unknown>;
const fragment = JSON.parse(readFileSync(fileURLToPath(new URL('../../../../packages/api-client/contract/fragments/dbcat.openapi.json', import.meta.url)), 'utf8')) as Json;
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
const okStatuses = (op: Json) => Object.keys(op.responses as Json).filter((s) => s.startsWith('2')).sort();
const okSchema = (op: Json, st: string) => {
  const c = (op.responses as Record<string, Json>)[st]!.content as Record<string, Json> | undefined;
  return c ? Object.fromEntries(Object.entries(c).map(([t, v]) => [t, (v as Json).schema])) : null;
};
const body = (op: Json) => {
  const c = (op.requestBody as Json | undefined)?.content as Record<string, Json> | undefined;
  return c?.['application/json']?.schema ?? c?.['multipart/form-data']?.schema;
};
const C1 = ['dbcatListSources', 'dbcatCreateSource', 'dbcatUpdateSource', 'dbcatStopSource', 'dbcatResumeSource', 'dbcatGetExtractSql', 'dbcatCreatePreview', 'dbcatGetPreview', 'dbcatDiscardPreview', 'dbcatSaveSnapshot', 'dbcatListSnapshots', 'dbcatDiffSnapshots', 'dbcatListTables', 'dbcatGetTable'];
const ALL = Object.entries(paths(fragment)).flatMap(([path, item]) => Object.entries(item).map(([method, op]) => ({ path, method, op })));
const C2 = ['dbcatSaveExclusions', 'dbcatGetMatch', 'dbcatExportMatch', 'dbcatExportAlter', 'dbcatGetConform', 'dbcatExportConform', 'dbcatGetSystemSummary', 'dbcatGetAreaSummary', 'dbcatListOutputs'];
// T-P5-209 — C3 operation 7개(가져오기 미리보기 · 실행 · 보관 조회 5)도 같은 검사(조각의 operation 30개 전부)
// T-P5-214 — dbcatImport → dbcatImportSnapshot(F-1664) · 가져오기 후보 dbcatListImportCandidates(F-1665) — 조각의 operation 31개 전부
const C3 = [
  'dbcatImportPreview', 'dbcatImportSnapshot', 'dbcatListImportCandidates', 'dbcatListArchivedSources', 'dbcatListArchivedSnapshots', 'dbcatListArchivedTables', 'dbcatGetArchivedTable',
  'dbcatDiffArchivedSnapshots',
];
const OPS = ALL;
const got = (o: { path: string; method: string }) => paths(doc)[o.path]?.[o.method];

describe('dbcat 계약 조각 ↔ 앱 OpenAPI 문서(C1 · C2)', () => {
  it('조각의 operation 31개(C1 14 · C2 9 · C3 8)가 같은 경로 · 메서드 · operationId · x-perm으로 있다', () => {
    expect(OPS.map((o) => o.op.operationId).sort()).toEqual([...C1, ...C2, ...C3].sort());
    for (const o of OPS) {
      const g = got(o);
      expect(g, `${o.method} ${o.path}`).toBeDefined();
      expect(g!.operationId).toBe(o.op.operationId);
      expect(g!['x-perm'], String(o.op.operationId)).toBe(o.op['x-perm']);
    }
  });

  it('[T-P5-204] C2 operation 9개가 라우트로 있다(성공 응답 형식 — JSON · text/csv · text/plain)', () => {
    for (const o of ALL.filter((x) => C2.includes(String(x.op.operationId)))) {
      const g = got(o);
      expect(g, String(o.op.operationId)).toBeDefined();
      expect(Object.keys(((g!.responses as Record<string, Json>)['200']!.content as Json) ?? {}), String(o.op.operationId)).toEqual(Object.keys((o.op.responses as Record<string, Json>)['200']!.content as Json));
    }
  });

  it('x-errors 집합이 같다 — 응답 오류 코드가 조각 밖으로 나가지 않는다(F-1554: 미리보기 읽기 · 버리기는 잠금 409를 내지 않는다)', () => {
    for (const o of OPS) expect([...(got(o)!['x-errors'] as string[])].sort(), String(o.op.operationId)).toEqual([...(o.op['x-errors'] as string[])].sort());
    const gp = OPS.find((o) => o.op.operationId === 'dbcatGetPreview')!, dp = OPS.find((o) => o.op.operationId === 'dbcatDiscardPreview')!;
    expect(got(gp)!['x-errors']).not.toContain('DBCAT_WRITE_LOCKED');
    expect(got(dp)!['x-errors']).not.toContain('DBCAT_WRITE_LOCKED');
  });

  it('매개변수(If-Match · Idempotency-Key · 행위자 헤더 포함)가 같다', () => {
    for (const o of OPS) expect(params(doc, got(o)!), String(o.op.operationId)).toEqual(params(fragment, o.op));
  });

  it('성공 상태(올리기 201 · 202, 버리기 204) · 요청 본문 · 성공 응답 스키마와 닿는 스키마 전부가 같다', () => {
    for (const o of OPS) {
      const g = got(o)!, id = String(o.op.operationId);
      expect(okStatuses(g), id).toEqual(okStatuses(o.op));
      for (const st of okStatuses(o.op)) expect(okSchema(g, st), `${id} ${st}`).toEqual(okSchema(o.op, st));
      expect(body(g), id).toEqual(body(o.op));
      const roots = okStatuses(o.op).map((st) => okSchema(o.op, st));
      for (const n of reachable(fragment, [roots, body(o.op)])) expect(comps(doc).schemas[n], n).toEqual(comps(fragment).schemas[n]);
    }
  });

  it('옮긴 사본(dbcat-contract.ts)이 조각과 같다 — 스키마 · summary · description', () => {
    const fs = comps(fragment).schemas;
    expect(Object.keys(DBCAT_SCHEMAS).sort()).toEqual(Object.keys(fs).filter((k) => k !== 'ApiError').sort());
    for (const [k, v] of Object.entries(DBCAT_SCHEMAS)) expect(v, k).toEqual(fs[k]);
    for (const o of ALL) {
      const c = (DBCAT_OPS as Record<string, { summary: string; description: string }>)[String(o.op.operationId)]!;
      expect(c.summary).toBe(o.op.summary ?? '');
      expect(c.description).toBe(o.op.description ?? '');
    }
  });
});
