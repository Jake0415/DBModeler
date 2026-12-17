import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildOpenApiDocument } from '../../src/openapi/document.js';

/*
 * T-P5-404 — 계약 조각(model-w2.openapi.json, T-P5-402) ↔ 앱이 만든 OpenAPI 문서(메모리에서 buildOpenApiDocument).
 * operation 8개 — 공통 엔터티 라이브러리 3 · 시스템 컬럼 3(T-P5-404) · 사전 시점 비교 2(T-P5-301).
 * operationId · x-perm · x-errors · 매개변수 · 요청 본문 · 성공 응답 스키마와 닿는 스키마 전부. 그리고 x-adds-to(SystemColumnsExtraFields)로 넓힌
 * 기존 시스템 컬럼 계약(system-life-contract SystemColumns · SystemColumn · SystemColumnsUpdate)에 더한 칸이 앱 문서에 들어갔는지(withAdded).
 */
type Json = Record<string, unknown>;
const fragment = JSON.parse(readFileSync(fileURLToPath(new URL('../../../../packages/api-client/contract/fragments/model-w2.openapi.json', import.meta.url)), 'utf8')) as Json;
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
const okStatus = (op: Json) => Object.keys(op.responses as Json).find((s) => s.startsWith('2'))!;
/** 성공 응답의 content 종류마다 스키마(JSON · CSV — T-P5-301 내려받기는 text/csv) */
const okSchema = (op: Json) => Object.fromEntries(Object.entries(((op.responses as Record<string, Json>)[okStatus(op)]!.content as Record<string, Json>)).map(([k, v]) => [k, v.schema]));
const okHeaders = (op: Json) => Object.fromEntries(Object.entries(((op.responses as Record<string, Json>)[okStatus(op)]!.headers as Record<string, Json> | undefined) ?? {}).map(([k, v]) => [k, v.schema]));
const body = (op: Json) => ((op.requestBody as Json | undefined)?.content as Record<string, Json> | undefined)?.['application/json']?.schema;

// T-P5-301 — 사전 시점 비교 2개(dictionaryCompareChanges · dictionaryDownloadCompare)를 더해 조각의 operation 8개 전부
// T-P5-407 — 시스템 컬럼 빼기 되돌리기(systemLifeRestoreColumn)를 더해 9개
const MINE = ['modelListEntityLibrary', 'modelRegisterLibraryEntity', 'modelUnregisterLibraryEntity', 'systemLifeListColumnCandidates', 'systemLifeAddColumn', 'systemLifeRemoveColumn', 'systemLifeRestoreColumn', 'dictionaryCompareChanges', 'dictionaryDownloadCompare'];
const OPS = Object.entries(paths(fragment)).flatMap(([path, item]) => Object.entries(item).map(([method, op]) => ({ path, method, op }))).filter((o) => MINE.includes(String(o.op.operationId)));
const got = (o: { path: string; method: string }) => paths(doc)[o.path]?.[o.method];

// x-adds-to — 조각의 SystemColumnsExtraFields가 기존 앱 스키마에 더하는 칸(dict-changes-contract withAdded와 같은 방식)
const addedTo = (target: string): Json => Object.assign({}, ...Object.values(comps(fragment).schemas)
  .filter((s) => (s['x-adds-to'] as string[] | undefined)?.includes(`system-life-contract#/${target}`)).map((s) => s.properties)) as Json;

describe('[T-P5-404] model-w2 계약 조각 ↔ 앱 OpenAPI 문서(라이브러리 · 시스템 컬럼)', () => {
  it('[SC-16] operation 9개(사전 시점 비교 2 — T-P5-301 · 복원 1 — T-P5-407 포함)가 같은 경로 · 메서드 · operationId · x-perm으로 있다', () => {
    expect(OPS.map((o) => `${o.method} ${o.op.operationId} ${o.op['x-perm']}`)).toEqual([
      'get modelListEntityLibrary model.view', 'put modelRegisterLibraryEntity model.edit', 'delete modelUnregisterLibraryEntity model.edit',
      'get systemLifeListColumnCandidates settings', 'post systemLifeAddColumn settings', 'delete systemLifeRemoveColumn settings', 'post systemLifeRestoreColumn settings',
      'get dictionaryCompareChanges dict.view', 'post dictionaryDownloadCompare dict.view',
    ]);
    for (const o of OPS) {
      const g = got(o);
      expect(g, `${o.method} ${o.path}`).toBeDefined();
      expect(g!.operationId).toBe(o.op.operationId);
      expect(g!['x-perm']).toBe(o.op['x-perm']);
    }
  });

  it('[F-1697] 앱 사본 modelListEntityLibrary 설명에 D-173(서버는 공통 묶음 행을 싣지 않음)이 조각과 같은 글로 있다', () => {
    const frag = OPS.find((o) => o.op.operationId === 'modelListEntityLibrary')!.op.description as string;
    const d173 = frag.slice(frag.indexOf('별도 공통 묶음 원천은 없다(D-173'), frag.indexOf('칸은 호환을 위해 남김).') + '칸은 호환을 위해 남김).'.length);
    expect(d173).toContain('서버는 COMMON_GROUP_AREA(_common) 행을 싣지 않는다');
    expect(String(got(OPS.find((o) => o.op.operationId === 'modelListEntityLibrary')!)!.description)).toContain(d173);
  });

  it('x-errors 집합이 같다 — 응답 오류 코드가 조각 밖으로 나가지 않는다(LIBRARY_IN_USE는 해제만)', () => {
    for (const o of OPS) expect([...(got(o)!['x-errors'] as string[])].sort(), String(o.op.operationId)).toEqual([...(o.op['x-errors'] as string[])].sort());
  });

  it('[TP5404-01][TP5404-03] 실제로 내는 오류가 조각 · 앱 문서 둘 다에 있다 — 해제 VALIDATION_FORMAT(ref · deleted) · 등록 · 해제 CONFLICT_STATE(보관 영역) · 컬럼 빼기 If-Match 누락 · 형식', () => {
    const want: Record<string, string[]> = {
      modelRegisterLibraryEntity: ['VALIDATION_FORMAT', 'CONFLICT_STATE'],
      modelUnregisterLibraryEntity: ['VALIDATION_FORMAT', 'CONFLICT_STATE'],
      systemLifeRemoveColumn: ['VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT'],
    };
    for (const o of OPS.filter((x) => String(x.op.operationId) in want)) {
      const id = String(o.op.operationId);
      expect(o.op['x-errors'], `조각 ${id}`).toEqual(expect.arrayContaining(want[id]!));
      expect(got(o)!['x-errors'], `앱 ${id}`).toEqual(expect.arrayContaining(want[id]!));
    }
  });

  it('매개변수(행위자 · If-Match 헤더 · 경로 · q)가 같다', () => {
    for (const o of OPS) expect(params(doc, got(o)!), String(o.op.operationId)).toEqual(params(fragment, o.op));
  });

  it('성공 상태 · 요청 본문 · 성공 응답 스키마와 닿는 스키마 전부가 같다', () => {
    for (const o of OPS) {
      const g = got(o)!;
      expect(okStatus(g), String(o.op.operationId)).toBe(okStatus(o.op));
      expect(okSchema(g), String(o.op.operationId)).toEqual(okSchema(o.op));
      // 성공 응답 머리는 T-P5-301 operation만(내려받기 Content-Disposition) — 404 operation의 머리는 이 시험이 보지 않던 범위(followups 보고)
      if (String(o.op.operationId).startsWith('dictionary')) expect(okHeaders(g), String(o.op.operationId)).toEqual(okHeaders(o.op));
      expect(body(g)).toEqual(body(o.op));
      for (const n of reachable(fragment, [okSchema(o.op), body(o.op)])) expect(comps(doc).schemas[n], n).toEqual(comps(fragment).schemas[n]);
    }
  });

  it('[F-1666] 성공 응답 머리(ETag 등)가 조각과 같다 — model-w2 operation 전체(앱 문서에 있는 것 모두 · 이 작업 6개는 반드시)', () => {
    const okHeaders = (op: Json) => Object.fromEntries(Object.entries((((op.responses as Record<string, Json>)[okStatus(op)]!.headers) as Record<string, Json> | undefined) ?? {})
      .map(([k, v]) => [k, v.schema]));
    const all = Object.entries(paths(fragment)).flatMap(([path, item]) => Object.entries(item).map(([method, op]) => ({ path, method, op })));
    const present = all.filter((o) => got(o));
    expect(present.map((o) => o.op.operationId)).toEqual(expect.arrayContaining(MINE));
    for (const o of present) expect(okHeaders(got(o)!), String(o.op.operationId)).toEqual(okHeaders(o.op));
    // 시스템 컬럼 더하기 · 빼기는 ETag(현재 rev — 다음 If-Match)를 낸다
    for (const id of ['systemLifeAddColumn', 'systemLifeRemoveColumn', 'systemLifeRestoreColumn']) expect(Object.keys(okHeaders(got(OPS.find((o) => o.op.operationId === id)!)!)), id).toEqual(['ETag']);
  });

  it('[SC-16][OUT-R05][OUT-R03] x-adds-to — DictChange.seq · ExportCreate.appendix · Export.appendix가 앱 문서에 들어갔다(조각 그대로)', () => {
    const more = (file: string, target: string): Json => Object.assign({}, ...Object.values(comps(fragment).schemas)
      .filter((s) => (s['x-adds-to'] as string[] | undefined)?.includes(`${file}#/components/schemas/${target}`)).map((s) => s.properties)) as Json;
    for (const [file, target, key] of [['dict-changes.openapi.json', 'DictChange', 'seq'], ['outputs.openapi.json', 'ExportCreate', 'appendix'], ['outputs.openapi.json', 'Export', 'appendix']] as const) {
      const want = more(file, target)[key];
      expect(want, `${target}.${key}`).toBeDefined();
      expect((comps(doc).schemas[target]!.properties as Json)[key], `${target}.${key}`).toEqual(want);
    }
    for (const n of ['ExportAppendix', 'ExportAppendixWhy']) expect(comps(doc).schemas[n], n).toEqual(comps(fragment).schemas[n]);
  });

  it('x-adds-to — 기존 시스템 컬럼 계약에 termId · excl 칸이 들어갔다(조각 SystemColumnsExtraFields 그대로)', () => {
    for (const [target, keys] of [['SystemColumns', ['excl']], ['SystemColumn', ['termId']], ['SystemColumnsUpdate', ['excl']]] as const) {
      const more = addedTo(target);
      expect(Object.keys(more).sort(), target).toEqual(expect.arrayContaining([...keys]));
      const props = comps(doc).schemas[target]!.properties as Json;
      for (const k of keys) expect(props[k], `${target}.${k}`).toEqual(more[k]);
    }
    // 닿는 스키마(SyscolExcludable)도 조각과 같다
    expect(comps(doc).schemas.SyscolExcludable).toEqual(comps(fragment).schemas.SyscolExcludable);
  });
});
