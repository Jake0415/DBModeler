import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsMod from 'ajv-formats';
import { COMMON_CODE_ORG_MAX, COMMON_CODE_PARTS, DICT_BATCH_KINDS, DICT_SEARCH_MATCH, EXPORT_TEMPLATE_DEFAULT, EXPORT_TEMPLATES, SYSTEM_CODE_RE, scopeDeniedDetail } from '@neodb/domain';
import { main as checkMain } from '../src/cli/check.js';
import { PACKAGE_ROOT } from '../src/cli/shared.js';

/**
 * T-P4-001 — P3에서 넘어온 계약 묶음(F-1262 · F-1266 · F-1271 · F-1272 · F-842 · F-938 · F-1260 · D-123 ⑤).
 * 새 칸은 모두 선택 칸: 옛 응답(칸 없음)은 그대로 스키마를 지킨다. 새 권한 id · 새 오류 코드 없음. 새 operation = dictBaselinesGetLatest 하나.
 */
type Json = Record<string, unknown>;
type Schema = Json & { $ref?: string; type?: string | string[]; required?: string[]; properties?: Record<string, Schema>; enum?: unknown[]; default?: unknown; description?: string; items?: Schema; pattern?: string; maxLength?: number; additionalProperties?: unknown };
type Param = { name?: string; $ref?: string; in?: string; required?: boolean; schema?: Schema; description?: string };
type Op = { operationId: string; description?: string; summary?: string; 'x-perm': string; 'x-errors': string[]; parameters?: Param[]; responses: Record<string, { description?: string; content?: Record<string, { schema?: Schema; examples?: Record<string, { value: Json }> }> }> };
type Doc = { paths: Record<string, Record<string, Op>>; components: { schemas: Record<string, Schema>; parameters?: Record<string, Param> } };
const file = (n: string) => resolve(PACKAGE_ROOT, `contract/fragments/${n}.openapi.json`);
const load = (n: string) => JSON.parse(readFileSync(file(n), 'utf8')) as Doc;
const opsOf = (d: Doc) => Object.entries(d.paths).flatMap(([path, o]) => Object.entries(o).map(([m, op]) => ({ ...op, at: `${m.toUpperCase()} ${path}` })));
const validator = (d: Doc) => {
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  (addFormatsMod as unknown as (a: Ajv2020) => void)(ajv);
  ajv.addSchema({ $id: 'f', components: d.components });
  return (name: string, v: unknown): unknown => {
    const fn = ajv.compile({ $ref: `f#/components/schemas/${name}` });
    return (fn(v) as boolean) ? null : fn.errors;
  };
};
const dict = load('dict'), outputs = load('outputs'), batch = load('dict-batch'), appr = load('approvals'), catalog = load('catalog'), imports = load('model-imports'), ctxDoc = load('dict-check-context');

describe('T-P4-001 계약 조각 — 계약 검사', () => {
  it.each([['dict', 3], ['outputs', 9], ['dict-batch', 15], ['approvals', null], ['catalog', null], ['model-imports', null], ['dict-check-context', null]] as const)('%s — 계약 검사 통과', async (n, count) => {
    const out: string[] = [];
    const l = vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const e = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    // outputs는 렌더 입력 하나가 @public(D-095 ③) — 그 조각의 허용 목록으로 본다
    const open = n === 'outputs' ? 'test/fixtures/outputs.open-operations.json' : 'test/fixtures/empty.open-operations.json';
    const code = await checkMain([file(n)], { openOperationsFile: resolve(PACKAGE_ROOT, open) });
    l.mockRestore();
    e.mockRestore();
    expect(out.join('\n')).toContain(count === null ? '계약 검사 통과' : `계약 검사 통과 — operation ${count}개`);
    expect(code).toBe(0);
  });
});

describe('T-P4-001 공통표준 코드 목록(F-1262) — dictionarySearchItems', () => {
  const op = dict.paths['/api/v1/dictionary/search']!.get!;
  const param = (n: string) => op.parameters!.find((p) => p.name === n)!;
  const v = validator(dict);
  it('[BH-std-common-005] match에 list(목록 표준 칸별 일치 — 공통 코드 목록에서만)', () => {
    expect(param('match').schema!.enum).toEqual([...DICT_SEARCH_MATCH]);
    expect(param('match').description).toMatch(/list[^]*코드명 · 영문 · 소관기관 · 연결 용어 이름 · 약어/);
    expect(param('match').description).toMatch(/kind=code · src=common[^]*VALIDATION_FORMAT/);
  });
  it('[BH-std-common-006][BH-std-common-007] 질의 org(‘-’ = 표기 없음) · part(p · f) — 다른 조합은 VALIDATION_FORMAT', () => {
    expect(param('org')).toMatchObject({ in: 'query', required: false, schema: { type: 'string', maxLength: COMMON_CODE_ORG_MAX } });
    expect(param('org').description).toMatch(/‘-’[^]*표기 없음/);
    expect(param('part')).toMatchObject({ in: 'query', required: false, schema: { type: 'string', enum: [...COMMON_CODE_PARTS] } });
    for (const n of ['org', 'part']) expect(param(n).description, n).toMatch(/kind=code · src=common[^]*VALIDATION_FORMAT/);
    expect(op['x-errors']).toEqual(['AUTH_REQUIRED', 'SESSION_EXPIRED', 'SESSION_REVOKED', 'SESSION_PASSWORD_CHANGE_REQUIRED', 'SESSION_PASSWORD_EXPIRED', 'VALIDATION_FORMAT', 'VALIDATION_MALFORMED', 'SERVER_INTERNAL']);
  });
  it('[BH-std-common-004] 검색 항목 칸 — 코드값 수 · 원문 일부 · 소관기관(null = —) · 연결 용어 수 · 보완 담음(선택 칸) + 신청 중은 기존 pending', () => {
    const s = dict.components.schemas.DictSearchItem!;
    expect(s.properties!.codeValueCount).toMatchObject({ type: 'integer', minimum: 0 });
    expect(s.properties!.partial).toMatchObject({ type: 'boolean' });
    expect(s.properties!.orgName).toMatchObject({ type: ['string', 'null'] });
    expect(s.properties!.linkedTermCount).toMatchObject({ type: 'integer', minimum: 0 });
    expect(s.properties!.supplemented).toMatchObject({ type: 'boolean' });
    expect(s.properties!.pending).toBeDefined();
    for (const k of ['codeValueCount', 'partial', 'orgName', 'linkedTermCount', 'supplemented']) expect(s.required, k).not.toContain(k);
    const base = { id: 'C-0001', kind: 'code', src: 'common', status: 'active', name: '가족관계코드', abbr: 'FMLY_REL_CD', domainName: '코드C2', description: '', ver: 1 };
    expect(v('DictSearchItem', base)).toBeNull();
    expect(v('DictSearchItem', { ...base, codeValueCount: 12, partial: true, orgName: null, linkedTermCount: 3, supplemented: false, pending: true })).toBeNull();
    expect(v('DictSearchItem', { ...base, codeValueCount: -1 })).not.toBeNull();
  });
  it('[BH-std-common-008] 목록 머리 집계 commonCodeSummary — kind=code · src=common 응답에만, 조건과 상관없이 전체 기준', () => {
    const page = dict.components.schemas.DictSearchPage!;
    expect(page.required).not.toContain('commonCodeSummary');
    expect(page.properties!.commonCodeSummary!.description).toMatch(/kind=code · src=common[^]*조건과 상관없이/);
    const sum = dict.components.schemas.CommonCodeSummary!;
    expect(sum.required).toEqual(['codes', 'partial', 'full', 'linkedTerms', 'orgs']);
    const ok = { codes: 3, partial: 1, full: 2, linkedTerms: 7, orgs: [{ org: '행정안전부', count: 2 }, { org: null, count: 1 }] };
    expect(v('CommonCodeSummary', ok)).toBeNull();
    expect(v('CommonCodeSummary', { ...ok, extra: 1 })).not.toBeNull();
    expect(v('DictSearchPage', { items: [], total: 0, totalCapped: false, nextCursor: null, mode: 'all', commonCodeSummary: ok })).toBeNull();
    expect(v('DictSearchPage', { items: [], total: 0, totalCapped: false, nextCursor: null, mode: 'all' })).toBeNull();
  });
});

describe('T-P4-001 산출물 양식 · 표지(F-1266) — exportsCreate', () => {
  const v = validator(outputs);
  it('[BH-outputs-019] ExportCreate template(기관/기본, 기본 기관) · cover(기본 켬) — 옛 요청(칸 없음)도 그대로', () => {
    const s = outputs.components.schemas.ExportCreate!;
    expect(s.properties!.template).toMatchObject({ type: 'string', enum: [...EXPORT_TEMPLATES], default: EXPORT_TEMPLATE_DEFAULT });
    expect(s.properties!.cover).toMatchObject({ type: 'boolean', default: true });
    expect(s.required).toEqual(['kind']);
    expect(v('ExportCreate', { kind: 'table_def' })).toBeNull();
    expect(v('ExportCreate', { kind: 'table_def', template: 'basic', cover: false })).toBeNull();
    expect(v('ExportCreate', { kind: 'table_def', template: 'kda' })).not.toBeNull();
  });
  it('[BH-outputs-019] 만든 결과(Export.options)에 template · cover가 남는다(토스트가 읽는 값)', () => {
    const o = outputs.components.schemas.Export!.properties!.options!;
    expect(o.properties!.template).toMatchObject({ enum: [...EXPORT_TEMPLATES] });
    expect(o.properties!.cover).toMatchObject({ type: 'boolean' });
    expect(o.description).toMatch(/template · cover/);
  });
});

describe('T-P4-001 엑셀 가져오기 기준본(F-1271 · F-1272) — dict-batch', () => {
  const v = validator(batch);
  const get = batch.paths['/api/v1/dict-baselines/latest']?.get;
  it('[BH-excel-import-003] 올리기 전 기준본 조회 — GET /api/v1/dict-baselines/latest?kind=, 사전 보기, 내 기록 중 가장 최근, 없으면 204', () => {
    expect(get).toBeDefined();
    expect(get!.operationId).toBe('dictBaselinesGetLatest');
    expect(get!['x-perm']).toBe('dict.view');
    const kind = get!.parameters!.find((p) => p.name === 'kind')!;
    expect(kind).toMatchObject({ in: 'query', required: true });
    expect(get!.responses['200']!.content!['application/json']!.schema).toEqual({ $ref: '#/components/schemas/DictBaseline' });
    expect(get!.responses['204']).toBeDefined();
    expect(get!.description).toMatch(/내가 내려받은[^]*가장 최근/);
    expect(get!['x-errors']).toEqual(['AUTH_REQUIRED', 'SESSION_EXPIRED', 'SESSION_REVOKED', 'SESSION_PASSWORD_CHANGE_REQUIRED', 'SESSION_PASSWORD_EXPIRED', 'FORBIDDEN', 'VALIDATION_FORMAT', 'SERVER_INTERNAL']);
    expect(batch.components.schemas.DictBatchKind!.enum).toEqual([...DICT_BATCH_KINDS]);
  });
  it('[BH-excel-import-003] DictBaseline 모양 — id · kind · at · by · byName · itemsN · scopeLabel · narrowed', () => {
    const ok = { id: 'BL-20261116-0905', kind: 'term', at: '2026-11-16T00:05:00Z', by: 'kim', byName: '김데이터', itemsN: 13, scopeLabel: '용어 · 검색 결과(요구사항)', narrowed: true };
    expect(batch.components.schemas.DictBaseline!.required).toEqual(['id', 'kind', 'at', 'by', 'byName', 'itemsN', 'scopeLabel', 'narrowed']);
    expect(v('DictBaseline', ok)).toBeNull();
    expect(v('DictBaseline', { ...ok, id: 'BL-1' })).not.toBeNull();
  });
  it('[BH-excel-import-052] 묶음의 기준본 · 범위 밖 행 수(applyScope) — 선택 칸, 범위 밖 행은 행 목록 · 집계 · 신청에서 빠지고 보정본에만', () => {
    const p = batch.components.schemas.DictBatch!.properties!;
    expect(p.baseline).toBeDefined();
    expect(p.outOfScope).toMatchObject({ type: 'integer', minimum: 0 });
    expect(p.outOfScope!.description).toMatch(/비교 · 신청에서 뺀[^]*보정본/);
    expect(batch.components.schemas.DictBatch!.required).not.toContain('baseline');
    expect(batch.components.schemas.DictBatch!.required).not.toContain('outOfScope');
  });
});

describe('T-P4-001 사전 문서 신청 시점 검수 기준 판(F-842 · F-938)', () => {
  it('[BH-approvals-081] rulesVerAtSubmit — 사전 문서는 appr.documents.check_ver, 기록 없는 문서(0022 전)는 null', () => {
    const s = appr.components.schemas.ApprovalDetail!.properties!.rulesVerAtSubmit!;
    expect(s.type).toEqual(['integer', 'null']);
    expect(s.description).toMatch(/사전 문서[^]*check_ver/);
    expect(s.description).toMatch(/null/);
    expect(s.description).not.toMatch(/모델 문서만\)/);
  });
});

describe('T-P4-001 범위 거부의 시스템 코드(F-1260 · D-123 ⑤)', () => {
  const SYS_OPS = [
    [catalog, 'catalogGetSystem'], [catalog, 'areasList'], [catalog, 'areasCreate'], [catalog, 'typesGetSystemMap'], [catalog, 'typesUpdateSystemMap'], [catalog, 'catalogPreviewNaming'],
    [imports, 'modelImportsUpload'], [ctxDoc, 'dictionaryGetCheckContext'],
  ] as const;
  it('[BH-error-021] ScopeDeniedDetail — systemCode 하나(요청에 넣은 값 그대로), 다른 칸 없음', () => {
    for (const d of [catalog, imports, ctxDoc]) {
      const s = d.components.schemas.ScopeDeniedDetail!;
      expect(s).toMatchObject({ type: 'object', additionalProperties: false, required: ['systemCode'] });
      expect(Object.keys(s.properties!)).toEqual(['systemCode']);
      expect(s.properties!.systemCode!.pattern).toBe(SYSTEM_CODE_RE.source);
      expect(s.description).toMatch(/존재 여부와 상관없이 같은/);
      expect(s.description).toMatch(/업무 영역[^]*싣지 않는다/);
    }
  });
  it.each(SYS_OPS.map(([d, id]) => [id, d] as const))('[BH-error-022] %s — 403 FORBIDDEN_SCOPE 예의 detail = 요청 코드 그대로(있는 시스템 · 없는 시스템 같은 모양)', (id, d) => {
    const op = opsOf(d).find((o) => o.operationId === id)!;
    expect(op['x-errors']).toContain('FORBIDDEN_SCOPE');
    const ex = Object.values(op.responses['403']!.content!['application/json']!.examples!).map((e) => e.value).filter((x) => x.code === 'FORBIDDEN_SCOPE');
    expect(ex.length).toBeGreaterThan(0);
    const v = validator(d);
    for (const e of ex) {
      const detail = e.detail as { systemCode: string };
      expect(v('ScopeDeniedDetail', detail)).toBeNull();
      expect(detail).toEqual(scopeDeniedDetail(detail.systemCode));
    }
    expect(op.responses['403']!.description).toMatch(/detail\.systemCode/);
  });
});
