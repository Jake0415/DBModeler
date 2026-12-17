import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PERMS } from '@neodb/rules';
import { DBCAT_LIMIT, ERRORS, dbcatMatchRunKey, dbcatCheckSchemas, dbcatExRules, dbcatFingerprint, dbcatSnapshotId, dbcatSourceId, type ErrorCode } from '@neodb/domain';
import { main as checkMain } from '../src/cli/check.js';
import { PACKAGE_ROOT } from '../src/cli/shared.js';

/**
 * T-P5-202 DB 카탈로그 C1 · C2 계약 조각(contract/fragments/dbcat.openapi.json) — 05 §1 조각 규칙.
 * 203 ~ 205(BE · worker) · 206 · 207(FE)이 이어받으므로 operation · x-perm · x-errors · 응답 예시가 스키마에 맞는지까지 본다.
 * api:check에는 조각 모드가 없어(F-285) 빈 허용 목록으로 C1 ~ C13을 돌린다(공개 · 세션 operation 없음).
 */
const FRAGMENT = resolve(PACKAGE_ROOT, 'contract/fragments/dbcat.openapi.json');
const EMPTY_OPEN = resolve(PACKAGE_ROOT, 'test/fixtures/empty.open-operations.json');
type Schema = {
  $ref?: string; type?: string | string[]; enum?: unknown[]; required?: string[]; properties?: Record<string, Schema>; items?: Schema;
  additionalProperties?: boolean | Schema; pattern?: string; minimum?: number; maximum?: number; minLength?: number; maxLength?: number; minItems?: number; maxItems?: number;
  oneOf?: Schema[]; format?: string; const?: unknown; description?: string;
};
type Media = { schema?: Schema; example?: unknown; examples?: Record<string, { value?: unknown }> };
type Op = {
  operationId: string; description?: string; 'x-perm': string | string[]; 'x-errors': string[];
  parameters?: Array<{ $ref?: string; name?: string }>;
  requestBody?: { required?: boolean; content: Record<string, Media> };
  responses: Record<string, { description?: string; headers?: Record<string, unknown>; content?: Record<string, Media> }>;
};
const doc = JSON.parse(readFileSync(FRAGMENT, 'utf8')) as {
  info: { description: string };
  paths: Record<string, Record<string, Op>>;
  components: { schemas: Record<string, Schema>; parameters: Record<string, { name: string; in: string; schema: Schema }> };
};
const ops = Object.entries(doc.paths).flatMap(([path, item]) => Object.entries(item).map(([method, op]) => ({ ...op, method: method.toUpperCase(), path })));
const op = (id: string) => {
  const o = ops.find((x) => x.operationId === id);
  if (!o) throw new Error(`operation 없음: ${id}`);
  return o;
};
const S = doc.components.schemas;
const deref = (s: Schema): Schema => (s.$ref ? deref(S[s.$ref.replace('#/components/schemas/', '')]!) : s);
const params = (id: string) => (op(id).parameters ?? []).map((p) => (p.$ref ? p.$ref.replace('#/components/parameters/', '') : `query:${p.name}`));

/** 예시가 스키마에 맞는지 — 조각이 쓰는 키워드만 */
function violations(value: unknown, schema: Schema, at = '$'): string[] {
  const s = deref(schema);
  if (s.oneOf) {
    const ok = s.oneOf.filter((x) => violations(value, x, at).length === 0).length;
    return ok === 1 ? [] : [`${at}: oneOf ${ok}개 맞음`];
  }
  const out: string[] = [];
  const types = s.type === undefined ? [] : Array.isArray(s.type) ? s.type : [s.type];
  const typeOf = (v: unknown) => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v);
  if (types.length && !types.some((t) => t === typeOf(value) || (t === 'number' && typeof value === 'number'))) return [`${at}: 타입 ${typeOf(value)} ∉ ${types.join('|')}`];
  if (s.const !== undefined && value !== s.const) out.push(`${at}: const`);
  if (s.enum && !s.enum.includes(value)) out.push(`${at}: enum ${String(value)}`);
  if (typeof value === 'string') {
    if (s.pattern && !new RegExp(s.pattern).test(value)) out.push(`${at}: pattern`);
    if (s.minLength !== undefined && value.length < s.minLength) out.push(`${at}: minLength`);
    if (s.maxLength !== undefined && value.length > s.maxLength) out.push(`${at}: maxLength`);
    if (s.format === 'uuid' && !/^[0-9a-f-]{36}$/.test(value)) out.push(`${at}: uuid`);
    if (s.format === 'date-time' && Number.isNaN(Date.parse(value))) out.push(`${at}: date-time`);
  }
  if (typeof value === 'number') {
    if (s.minimum !== undefined && value < s.minimum) out.push(`${at}: minimum`);
    if (s.maximum !== undefined && value > s.maximum) out.push(`${at}: maximum`);
  }
  if (Array.isArray(value)) {
    if (s.minItems !== undefined && value.length < s.minItems) out.push(`${at}: minItems`);
    if (s.maxItems !== undefined && value.length > s.maxItems) out.push(`${at}: maxItems`);
    if (s.items) value.forEach((v, i) => out.push(...violations(v, s.items!, `${at}[${i}]`)));
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const o = value as Record<string, unknown>;
    for (const r of s.required ?? []) if (!(r in o)) out.push(`${at}.${r}: 필수 칸 없음`);
    for (const [k, v] of Object.entries(o)) {
      const p = s.properties?.[k];
      if (p) out.push(...violations(v, p, `${at}.${k}`));
      else if (s.additionalProperties === false) out.push(`${at}.${k}: 정의에 없는 칸`);
      else if (typeof s.additionalProperties === 'object') out.push(...violations(v, s.additionalProperties, `${at}.${k}`));
    }
  }
  return out;
}

describe('dbcat 계약 조각 — operation · x-perm · x-errors', () => {
  it('[SC-50][BH-db-catalog-001] operation 목록(메서드 · 경로 · operationId · x-perm)이 계약과 같다', () => {
    expect(ops.map((o) => `${o.method} ${o.path} ${o.operationId} ${JSON.stringify(o['x-perm'])}`).sort()).toEqual([
      'DELETE /api/v1/dbcat/previews/{previewId} dbcatDiscardPreview "dbcat.collect"',
      'GET /api/v1/areas/{areaId}/dbcat/summary dbcatGetAreaSummary "dbcat.view"',
      'GET /api/v1/dbcat/previews/{previewId} dbcatGetPreview "dbcat.collect"',
      'GET /api/v1/dbcat/snapshots/{snapshotId}/alter dbcatExportAlter "dbcat.view"',
      'GET /api/v1/dbcat/snapshots/{snapshotId}/conform dbcatGetConform "dbcat.view"',
      'GET /api/v1/dbcat/snapshots/{snapshotId}/conform/export dbcatExportConform "dbcat.view"',
      'GET /api/v1/dbcat/snapshots/{snapshotId}/diff dbcatDiffSnapshots "dbcat.view"',
      'GET /api/v1/dbcat/snapshots/{snapshotId}/match dbcatGetMatch "dbcat.view"',
      'GET /api/v1/dbcat/snapshots/{snapshotId}/match/export dbcatExportMatch "dbcat.view"',
      'GET /api/v1/dbcat/snapshots/{snapshotId}/table dbcatGetTable "dbcat.view"',
      'GET /api/v1/dbcat/snapshots/{snapshotId}/tables dbcatListTables "dbcat.view"',
      'GET /api/v1/dbcat/sources/{sourceId}/extract-sql dbcatGetExtractSql "dbcat.collect"',
      'GET /api/v1/dbcat/sources/{sourceId}/snapshots dbcatListSnapshots "dbcat.view"',
      'GET /api/v1/systems/{code}/dbcat/outputs dbcatListOutputs "dbcat.view"',
      'GET /api/v1/systems/{code}/dbcat/sources dbcatListSources "dbcat.view"',
      'GET /api/v1/systems/{code}/dbcat/summary dbcatGetSystemSummary "dbcat.view"',
      'PATCH /api/v1/dbcat/sources/{sourceId} dbcatUpdateSource "dbcat.source"',
      'POST /api/v1/dbcat/sources/{sourceId}/previews dbcatCreatePreview "dbcat.collect"',
      'POST /api/v1/dbcat/sources/{sourceId}/resume dbcatResumeSource "dbcat.source"',
      'POST /api/v1/dbcat/sources/{sourceId}/snapshots dbcatSaveSnapshot "dbcat.collect"',
      'POST /api/v1/dbcat/sources/{sourceId}/stop dbcatStopSource "dbcat.source"',
      'POST /api/v1/systems/{code}/dbcat/sources dbcatCreateSource "dbcat.source"',
      'PUT /api/v1/dbcat/sources/{sourceId}/exclusions dbcatSaveExclusions "dbcat.source"',
      // T-P5-208 C3 — 가져오기 2 · 보관 5(p5-208-dbcat-c3-contract 시험이 자세히 본다)
      'GET /api/v1/dbcat/archive/snapshots/{snapshotId}/diff dbcatDiffArchivedSnapshots "dbcat.archive"',
      'GET /api/v1/dbcat/archive/snapshots/{snapshotId}/table dbcatGetArchivedTable "dbcat.archive"',
      'GET /api/v1/dbcat/archive/snapshots/{snapshotId}/tables dbcatListArchivedTables "dbcat.archive"',
      'GET /api/v1/dbcat/archive/sources dbcatListArchivedSources "dbcat.archive"',
      'GET /api/v1/dbcat/archive/sources/{sourceId}/snapshots dbcatListArchivedSnapshots "dbcat.archive"',
      'POST /api/v1/dbcat/snapshots/{snapshotId}/import dbcatImportSnapshot "dbcat.import"', // T-P5-214 F-1664 이름 dbcatImport → dbcatImportSnapshot
      'POST /api/v1/dbcat/snapshots/{snapshotId}/import-preview dbcatImportPreview "dbcat.import"',
      // T-P5-214 F-1665 — 서버 가져오기 후보
      'GET /api/v1/dbcat/snapshots/{snapshotId}/import-candidates dbcatListImportCandidates "dbcat.view"',
    ].sort());
  });

  it('[BH-db-catalog-002][BH-db-catalog-004][BH-db-catalog-010] 권한 id는 PERMS에 있고(권한표 변경 없음) 범위 · 표시 규칙을 설명에 적는다', () => {
    const P = new Map(PERMS.map((p) => [p.id, p]));
    expect(P.get('dbcat.view')?.scope).toBe('view');
    expect(P.get('dbcat.collect')).toMatchObject({ scope: 'sys', adminAll: true });
    expect(P.get('dbcat.source')?.scope).toBe('org');
    for (const o of ops) {
      const perm = o['x-perm'] as string;
      expect(P.has(perm), o.operationId).toBe(true);
      expect(o['x-errors'], o.operationId).toEqual(expect.arrayContaining(['FORBIDDEN', 'FORBIDDEN_SCOPE', 'AUTH_REQUIRED']));
      if (perm === 'dbcat.view') expect(o.description, o.operationId).toContain('‘DB 카탈로그를 볼 권한이 없습니다’ 안내');
      if (perm === 'dbcat.collect') expect(o.description, o.operationId).toContain('흐리게 + 이유 ‘Admin · 이 시스템 담당 DA · 담당 모델러만 할 수 있습니다’');
      if (perm === 'dbcat.source') expect(o.description, o.operationId).toContain('[원천 관리]를 숨김');
    }
    // 공개 · 세션 operation 없음(open-operations 변경 없음)
    expect(ops.filter((o) => String(o['x-perm']).startsWith('@'))).toEqual([]);
  });

  it('[BH-db-catalog-012][BH-db-catalog-017][BH-db-catalog-038] 오류 코드 — 100MB 413 · 파일 종류 400 · 지문 409 · 미리보기 읽는 중 409 · 막음 422 · 시스템/원천 잠금 409', () => {
    expect(ERRORS.DBCAT_FILE_TOO_LARGE.status).toBe(413);
    expect(ERRORS.DBCAT_BLOCKED.status).toBe(422);
    expect(op('dbcatCreatePreview')['x-errors']).toEqual(expect.arrayContaining(['DBCAT_FILE_TOO_LARGE', 'DBCAT_FILE_TYPE', 'DBCAT_WRITE_LOCKED', 'FORBIDDEN_STALE_PERMISSION']));
    expect(op('dbcatCreatePreview').description).toContain('**읽기 전에** Content-Length');
    expect(op('dbcatCreatePreview').description).toContain(`100MB(domain DBCAT_LIMIT.bytes)`);
    expect(DBCAT_LIMIT.bytes).toBe(104_857_600);
    expect(op('dbcatSaveSnapshot')['x-errors']).toEqual(expect.arrayContaining(['DBCAT_PREVIEW_CHANGED', 'DBCAT_PREVIEW_NOT_READY', 'DBCAT_BLOCKED', 'DBCAT_WRITE_LOCKED', 'SERVER_AUDIT_FAILED', 'FORBIDDEN_STALE_PERMISSION']));
    for (const id of ['dbcatCreateSource', 'dbcatUpdateSource', 'dbcatStopSource', 'dbcatResumeSource', 'dbcatSaveExclusions', 'dbcatGetExtractSql']) expect(op(id)['x-errors'], id).toContain('DBCAT_WRITE_LOCKED');
    expect(op('dbcatCreateSource')['x-errors']).toEqual(expect.arrayContaining(['CONFLICT_DUPLICATE', 'VALIDATION_FORMAT', 'VALIDATION_REQUIRED_INPUT']));
    for (const id of ['dbcatUpdateSource', 'dbcatStopSource', 'dbcatResumeSource', 'dbcatSaveExclusions']) expect(op(id)['x-errors'], id).toContain('CONFLICT_STALE_REVISION');
    // 응답 예시 — 409 지문 다름은 detail { preview, current }(F-1713 — 구현 · p5-203 통합 시험이 고정한 모양), 422 막음은 detail.blocks, 잠금은 detail.reason
    const ex409 = op('dbcatSaveSnapshot').responses['409']!.content!['application/json']!.examples!;
    expect(ex409.DBCAT_PREVIEW_CHANGED!.value).toEqual({ code: 'DBCAT_PREVIEW_CHANGED', message: expect.any(String), detail: { preview: expect.any(String), current: expect.any(String) } });
    // 다른 원천의 미리보기면 미리보기 쪽 원천을 드러내지 않으려 지금 지문만 싣는다 — 설명에 두 모양을 모두 적는다
    expect(op('dbcatSaveSnapshot').description).toContain('detail { preview, current }');
    expect(op('dbcatSaveSnapshot').description).toContain('detail { fingerprint }');
    expect(ex409.DBCAT_WRITE_LOCKED!.value).toMatchObject({ detail: { reason: 'sys_off' } });
    expect(op('dbcatSaveSnapshot').responses['422']!.content!['application/json']!.examples!.DBCAT_BLOCKED!.value).toMatchObject({ detail: { blocks: [expect.any(String)] } });
  });

  it('[ARCH-13.7] 낙관적 잠금 · 재시도 한 번 · 행위자 — 바꾸기는 If-Match, 새로 만들기는 Idempotency-Key, 쓰기는 X-NeoDB-Actor', () => {
    for (const id of ['dbcatUpdateSource', 'dbcatStopSource', 'dbcatResumeSource', 'dbcatSaveExclusions']) expect(params(id), id).toEqual(expect.arrayContaining(['IfMatch', 'ActorId']));
    for (const id of ['dbcatCreateSource', 'dbcatCreatePreview', 'dbcatSaveSnapshot']) expect(params(id), id).toEqual(expect.arrayContaining(['IdempotencyKey', 'ActorId']));
    expect(params('dbcatDiscardPreview')).toContain('ActorId');
    for (const id of ['dbcatCreateSource', 'dbcatUpdateSource', 'dbcatSaveExclusions']) expect(Object.values(op(id).responses).find((r) => r.headers)?.headers, id).toHaveProperty('ETag');
    expect(doc.components.parameters.Cursor!.name).toBe('cursor');
    expect(params('dbcatListSnapshots')).toEqual(['SourceId', 'Cursor', 'Limit']);
    expect(params('dbcatListTables')).toEqual(expect.arrayContaining(['Cursor', 'Limit']));
  });

  it('[BH-db-catalog-012][BH-db-catalog-014] 파일 올리기 — 멀티파트 files(CSV · xlsx) · CSV는 201 ready · 엑셀은 202 reading(worker 비동기)', () => {
    const o = op('dbcatCreatePreview');
    const body = o.requestBody!.content['multipart/form-data']!;
    expect(deref(body.schema!).properties!.files).toMatchObject({ type: 'array', minItems: 1, maxItems: 10, items: { format: 'binary' } });
    expect(o.responses['201']!.content!['application/json']!.example).toMatchObject({ status: 'ready', ok: true });
    expect(o.responses['202']!.content!['application/json']!.example).toMatchObject({ status: 'reading', ok: null, counts: null });
    expect(o.description).toContain('dbcatParseRows');
    expect(o.description).toContain('worker');
    expect(op('dbcatGetPreview').description).toContain('P3 엑셀 일괄과 같은 모양');
  });

  it('[BH-db-catalog-009][BH-db-catalog-049][BH-db-catalog-050][BH-db-catalog-053] 내려받기 — 추출 SQL · ALTER = text/plain(BOM 없음) · 결과 = text/csv(BOM) · 파일 이름', () => {
    expect(Object.keys(op('dbcatGetExtractSql').responses['200']!.content!)).toEqual(['text/plain']);
    expect(Object.keys(op('dbcatExportAlter').responses['200']!.content!)).toEqual(['text/plain']);
    for (const id of ['dbcatExportMatch', 'dbcatExportConform']) {
      const r = op(id).responses['200']!;
      expect(Object.keys(r.content!), id).toEqual(['text/csv']);
      expect(String(r.content!['text/csv']!.example).charCodeAt(0), id).toBe(0xfeff);
    }
    expect(JSON.stringify(op('dbcatGetExtractSql').responses['200']!.headers)).toContain('neodb-catalog-SRC-RQMS-OP-oracle.sql');
    expect(JSON.stringify(op('dbcatExportAlter').responses['200']!.headers)).toContain('neodb-alter-CAT-RQMS-OP-2.sql');
    expect(JSON.stringify(op('dbcatExportMatch').responses['200']!.headers)).toContain('neodb-model-db-match-CAT-RQMS-OP-2-conf.csv');
    expect(JSON.stringify(op('dbcatExportConform').responses['200']!.headers)).toContain('neodb-db-conform-CAT-RQMS-OP-2.csv');
  });

  it('[BH-db-catalog-029][BH-db-catalog-017] 원천 id · 판 id 형식이 domain 함수와 같다', () => {
    const src = new RegExp(doc.components.parameters.SourceId!.schema.pattern!), snap = new RegExp(doc.components.parameters.SnapshotId!.schema.pattern!);
    expect(src.test(dbcatSourceId('RQMS', '개발'))).toBe(true);
    expect(snap.test(dbcatSnapshotId('SRC-RQMS-QA', 12))).toBe(true);
    expect(snap.test('CAT-RQMS-QA-0')).toBe(false);
    expect(dbcatFingerprint({ id: 'SRC-RQMS-OP', schemas: ['RQMS'] })).toBe('SRC-RQMS-OP|RQMS');
    // 원천 만들기 예시의 스키마는 dbcatCheckSchemas로 다듬은 값이 응답에 온다(Oracle 대문자)
    const req = op('dbcatCreateSource').requestBody!.content['application/json']!.example as { schemas: string[] };
    const res = op('dbcatCreateSource').responses['201']!.content!['application/json']!.example as { schemas: string[] };
    expect(dbcatCheckSchemas('Oracle', req.schemas)).toEqual({ ok: true, schemas: res.schemas });
    // 제외 규칙 기본값 예시 = domain 기본값
    expect((op('dbcatListSources').responses['200']!.content!['application/json']!.example as { items: Array<{ ex: unknown }> }).items[0]!.ex).toEqual(dbcatExRules(null));
  });

  it('[ARCH-13.7] 모든 요청 · 응답 예시가 스키마에 맞고 오류 예시 코드는 그 상태의 domain 코드다', () => {
    const bad: string[] = [];
    for (const o of ops) {
      for (const [ct, m] of Object.entries(o.requestBody?.content ?? {})) if (ct === 'application/json' && m.example !== undefined) bad.push(...violations(m.example, m.schema!, `${o.operationId} 요청`));
      for (const [st, r] of Object.entries(o.responses)) {
        const m = r.content?.['application/json'];
        if (!m) continue;
        if (m.example !== undefined) bad.push(...violations(m.example, m.schema!, `${o.operationId} ${st}`));
        for (const [name, e] of Object.entries(m.examples ?? {})) {
          const v = e.value as { code: ErrorCode };
          if (v.code !== name || ERRORS[v.code]?.status !== Number(st) || !o['x-errors'].includes(v.code)) bad.push(`${o.operationId} ${st} ${name}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it('[TP5202-02][BH-db-catalog-044] ddl 비교 패널 — 영역 요약은 원천 · 기준(확정본 · 작업본)을 받고, 없으면 dbcatPickSource · 확정본이 있으면 확정본', () => {
    const o = op('dbcatGetAreaSummary');
    expect(params('dbcatGetAreaSummary')).toEqual(['AreaId', 'query:sourceId', 'query:basis']);
    const q = (n: string) => (o.parameters as Array<{ name?: string; in?: string; required?: boolean; schema?: Schema }>).find((p) => p.name === n)!;
    expect(q('sourceId')).toMatchObject({ in: 'query', required: false, schema: { pattern: doc.components.parameters.SourceId!.schema.pattern } });
    expect(q('basis')).toMatchObject({ in: 'query', required: false, schema: { enum: ['conf', 'work'] } });
    expect(q('basis').schema!).not.toHaveProperty('default');
    expect(o.description).toContain('sourceId가 없으면 판이 있는 원천에서 domain dbcatPickSource');
    expect(o.description).toContain('basis가 없으면 이 영역에 확정본이 있으면 conf, 없으면 work');
    expect(o.description).toContain('다른 시스템의 원천 · 판이 없는 원천이면 404 NOT_FOUND');
    expect(o['x-errors']).toEqual(expect.arrayContaining(['NOT_FOUND', 'VALIDATION_FORMAT']));
    const sch = deref(S.DbcatAreaSummary!);
    expect(sch.required).toEqual(expect.arrayContaining(['sourceId', 'snapshotId', 'basis', 'used']));
    expect(deref(sch.properties!.basis!).enum).toEqual(['conf', 'work']);
    expect(o.responses['200']!.content!['application/json']!.example).toMatchObject({ sourceId: 'SRC-RQMS-OP', basis: 'work', used: { basis: 'work', seq: expect.any(Number) } });
  });

  it('[TP5202-03][BH-db-catalog-043] 비교 재사용 키 = 판 × 기준 × 제외 규칙 rev × 영역마다 실제 비교본 · 버전 · 작업본 변경 시퀀스(dbcatMatchRunKey)', () => {
    const o = op('dbcatGetMatch');
    expect(o.description).toContain('domain dbcatMatchRunKey');
    expect(o.description).toContain('작업본 변경 시퀀스');
    expect(o.description).toContain('match_runs.input_key');
    // 수정 2 — 영역 순서 보존(TP5202-08) · 유일 색인은 키 해시(TP5202-09)
    expect(o.description).toContain('키는 영역 순서를 보존한다');
    expect(o.description).toContain('input_hash');
    const used = deref(deref(S.DbcatMatch!).properties!.used!.items!);
    expect(used.required).toEqual(['area', 'name', 'ver', 'label', 'basis', 'seq']);
    expect(used.properties!.basis!.enum).toEqual(['conf', 'work']);
    expect(used.properties!.seq!.type).toEqual(['integer', 'null']);
    // 예시의 used로 키를 만들 수 있다(작업본이면 seq가 있다)
    const ex = o.responses['200']!.content!['application/json']!.example as { basis: 'conf' | 'work'; used: Array<{ area: string; ver: number | null; basis: 'conf' | 'work'; seq: number | null }> };
    expect(dbcatMatchRunKey({ basis: ex.basis, exRev: 1, used: ex.used })).toBe('match|conf|ex1|3b6f2e1d-8c4a-4f7b-b2d9-61a0c5e7f824:conf:v3');
  });

  it('[ARCH-13.7] 조각이 계약 검사(api:check 규칙 C1 ~ C13)를 통과한다', async () => {
    const out: string[] = [];
    const l = vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const e = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const code = await checkMain([FRAGMENT], { openOperationsFile: EMPTY_OPEN });
    l.mockRestore();
    e.mockRestore();
    expect(out.join('\n')).toContain('계약 검사 통과 — operation 31개'); // C1 · C2 23개 + C3 7개(T-P5-208) + 가져오기 후보 1개(T-P5-214)
    expect(code).toBe(0);
  });
});
