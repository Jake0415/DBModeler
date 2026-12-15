import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PERMS } from '@neodb/rules';
import { DBCAT_IMPORT_VERDICTS, DBCAT_SNAPSHOT_FMTS, ERRORS, INTAKE_BATCH_KINDS, dbcatImportViewName, type DbcatImportCand } from '@neodb/domain';
import { PACKAGE_ROOT } from '../src/cli/shared.js';

/**
 * T-P5-208 DB 카탈로그 C3 계약(12-c3-contract §1 · §2 · §3 · §4 · §5) — dbcat 조각에 더한 operation · x-perm · x-errors · 스키마.
 * 209(BE) · 210(FE)이 이어받는다. 예시 · 스키마 일치와 계약 검사(C1 ~ C13)는 p5-202 시험이 조각 전체로 본다.
 */
type Schema = { $ref?: string; type?: string | string[]; enum?: unknown[]; required?: string[]; properties?: Record<string, Schema>; items?: Schema; pattern?: string; maxItems?: number };
type Op = {
  operationId: string; description: string; 'x-perm': string; 'x-errors': string[]; parameters?: Array<{ $ref?: string; name?: string }>;
  requestBody?: { content: Record<string, { schema?: Schema; encoding?: Record<string, { contentType: string }> }> };
  responses: Record<string, { content?: Record<string, { schema?: Schema; example?: unknown; examples?: Record<string, { value: { code: string; detail?: unknown } }> }> }>;
};
const read = (f: string) => JSON.parse(readFileSync(resolve(PACKAGE_ROOT, `contract/fragments/${f}`), 'utf8')) as { paths: Record<string, Record<string, Op>>; components: { schemas: Record<string, Schema> } };
const doc = read('dbcat.openapi.json');
const mi = read('model-imports.openapi.json');
const ops = Object.entries(doc.paths).flatMap(([path, item]) => Object.entries(item).map(([method, op]) => ({ ...op, method: method.toUpperCase(), path })));
const op = (id: string) => ops.find((o) => o.operationId === id)!;
const S = doc.components.schemas;
const params = (id: string) => (op(id).parameters ?? []).map((p) => (p.$ref ? p.$ref.replace('#/components/parameters/', '') : `query:${p.name}`));
const C3_IMPORT = ['dbcatImportPreview', 'dbcatImportSnapshot']; // T-P5-214 F-1664 — dbcatImport → dbcatImportSnapshot({모듈}{동사}{대상})
const C3_ARCHIVE = ['dbcatListArchivedSources', 'dbcatListArchivedSnapshots', 'dbcatListArchivedTables', 'dbcatGetArchivedTable', 'dbcatDiffArchivedSnapshots'];

describe('C3 operation(§5 API)', () => {
  it('더한 operation 7개 — 경로 · 메서드 · x-perm(dbcat.import · dbcat.archive)', () => {
    const c3 = ops.filter((o) => [...C3_IMPORT, ...C3_ARCHIVE].includes(o.operationId)).map((o) => `${o.method} ${o.path} ${o.operationId} ${o['x-perm']}`).sort();
    expect(c3).toEqual([
      'GET /api/v1/dbcat/archive/snapshots/{snapshotId}/diff dbcatDiffArchivedSnapshots dbcat.archive',
      'GET /api/v1/dbcat/archive/snapshots/{snapshotId}/table dbcatGetArchivedTable dbcat.archive',
      'GET /api/v1/dbcat/archive/snapshots/{snapshotId}/tables dbcatListArchivedTables dbcat.archive',
      'GET /api/v1/dbcat/archive/sources dbcatListArchivedSources dbcat.archive',
      'GET /api/v1/dbcat/archive/sources/{sourceId}/snapshots dbcatListArchivedSnapshots dbcat.archive',
      'POST /api/v1/dbcat/snapshots/{snapshotId}/import dbcatImportSnapshot dbcat.import',
      'POST /api/v1/dbcat/snapshots/{snapshotId}/import-preview dbcatImportPreview dbcat.import',
    ]);
    const P = new Map(PERMS.map((p) => [p.id, p]));
    expect(P.get('dbcat.import')?.scope).toBe('sys');
    expect(P.get('dbcat.archive')?.scope).toBe('org');
    expect(ops).toHaveLength(31); // T-P5-214 dbcatListImportCandidates +1
    expect(ops.map((o) => o.operationId)).not.toContain('dbcatImport');
  });

  it('[F-1665] 가져오기 후보(dbcatListImportCandidates) — dbcat.view · 같은 시스템 모든 영역 기준 · 영역 이름 · id 없음 · 칸은 domain DbcatImportCand와 같다', () => {
    const o = op('dbcatListImportCandidates');
    expect(`${o.method} ${o.path} ${o['x-perm']}`).toBe('GET /api/v1/dbcat/snapshots/{snapshotId}/import-candidates dbcat.view');
    expect(o['x-errors']).toEqual(expect.arrayContaining(['FORBIDDEN_SCOPE', 'NOT_FOUND']));
    expect(o.description).toContain('사용 중지 영역 · 결재 중 작업본 · 열람 권한 밖 영역 포함');
    expect(o.description).toContain('열람 권한 밖 영역 이름 숨김');
    expect(params('dbcatListImportCandidates')).toEqual(['SnapshotId']);
    expect(S.DbcatImportCandidates!.required).toEqual(['snapshotId', 'items']);
    const cand: Record<keyof DbcatImportCand, unknown> = { key: 1, s: 1, t: 1, cm: 1, total: 1, dup: 1 };
    expect(S.DbcatImportCand!.required).toEqual(Object.keys(cand));
    expect(Object.keys(S.DbcatImportCand!.properties!).sort()).toEqual(Object.keys(cand).sort());
  });

  it('[BH-db-catalog-059] DDL 파일 미리보기 — .sql · .ddl은 dbcatDdlParse · method ddl · CSV와 섞으면 422 DBCAT_MIXED_FORMAT · DDL 막음 저장은 422 DBCAT_DDL_INVALID', () => {
    const p = op('dbcatCreatePreview');
    expect(p.description).toContain('@neodb/rules dbcatDdlParse');
    expect(p.description).toContain('domain dbcatUploadKind');
    expect(p['x-errors']).toContain('DBCAT_MIXED_FORMAT');
    expect(p.responses['422']!.content!['application/json']!.examples!.DBCAT_MIXED_FORMAT!.value.code).toBe('DBCAT_MIXED_FORMAT');
    expect(p.requestBody!.content['multipart/form-data']!.encoding!.files!.contentType).toContain('application/sql');
    expect(S.DbcatPreview!.required).toContain('method');
    expect(S.DbcatPreview!.properties!.method!.enum).toEqual(['file', 'ddl']);
    expect(S.DbcatKinds!.properties!.ddl).toMatchObject({ type: 'string' });
    // 판 형식(TP5208-03 · C3 §2-3) — DDL 판은 method ddl · fmt ddl
    expect(S.DbcatSnapshot!.properties!.fmt!.enum).toEqual([...DBCAT_SNAPSHOT_FMTS]);
    expect(S.DbcatSnapshot!.properties!.method!.enum).toEqual(['file', 'ddl', 'conn']);
    const s = op('dbcatSaveSnapshot');
    expect(s['x-errors']).toContain('DBCAT_DDL_INVALID');
    expect(s.responses['422']!.content!['application/json']!.examples!.DBCAT_DDL_INVALID!.value).toMatchObject({ detail: { blocks: expect.arrayContaining([expect.stringMatching(/^rqms\.sql \d+행: /)]) } });
    expect(ERRORS.DBCAT_DDL_INVALID.status).toBe(422);
    // 설명도 DDL 판 = fmt ddl(TP5208-03 재리뷰) — 저장 · 미리보기 설명 포함, DDL을 말하는 설명 어디에도 v1 판이라 적지 않는다
    expect(s.description).toContain('fmt = ddl');
    const descs: string[] = [];
    const walk = (x: unknown): void => {
      if (Array.isArray(x)) x.forEach(walk);
      else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) { if (k === 'description' && typeof v === 'string') descs.push(v); else walk(v); }
    };
    walk(doc);
    const ddlV1 = descs.filter((d) => /ddl|DDL/.test(d)).flatMap((d) => d.match(/[^.。]{0,60}(fmt\s*=\s*v1|형식은 v1)[^.。]{0,20}/g) ?? []);
    expect(ddlV1).toEqual([]);
    expect(descs.filter((d) => d.includes('dbcatDdlParse') && d.includes('fmt = ddl')).length).toBeGreaterThanOrEqual(1);
  });

  it('가져오기 — 판에서 시스템을 정하고 미리보기 · 실행 모두 권한 · 소속을 다시 본다 · 서명 · rev · 멱등 · 행위자', () => {
    for (const id of C3_IMPORT) {
      const o = op(id);
      expect(o['x-errors'], id).toEqual(expect.arrayContaining(['DBCAT_IMPORT_FORBIDDEN', 'DBCAT_AREA_MISMATCH', 'DBCAT_IMPORT_EMPTY', 'DBCAT_SNAPSHOT_NOT_LATEST', 'DBCAT_WRITE_LOCKED', 'FORBIDDEN_STALE_PERMISSION', 'LOCK_HELD', 'CONFLICT_STATE', 'SESSION_ACTOR_MISMATCH']));
      expect(o.description, id).toContain('**판 → 원천 → 시스템**');
      expect(o.description, id).toContain('대상 영역 model.edit도 함께 다시 본다');
      expect(params(id), id).toContain('ActorId');
    }
    expect(op('dbcatImportSnapshot')['x-errors']).toEqual(expect.arrayContaining(['DBCAT_IMPORT_STALE', 'SERVER_AUDIT_FAILED']));
    // TP5208-04 · D-167 — C3 표기(SYS_INACTIVE · MODEL_LOCKED · AUDIT_FAILED)는 실제 코드로 대응하고 설명에 적는다. 표기 코드는 x-errors · ERRORS에 없다
    for (const id of C3_IMPORT) {
      expect(op(id).description, id).toContain('C3 표기 → 실제 코드(D-167): SYS_INACTIVE → DBCAT_WRITE_LOCKED · MODEL_LOCKED → LOCK_HELD(결재 중) · CONFLICT_STATE(작업 버전 아님)');
      for (const code of ['SYS_INACTIVE', 'MODEL_LOCKED', 'AUDIT_FAILED']) {
        expect(op(id)['x-errors'], `${id} ${code}`).not.toContain(code);
        expect(code in ERRORS, code).toBe(false);
      }
    }
    expect(op('dbcatImportSnapshot').description).toContain('AUDIT_FAILED → SERVER_AUDIT_FAILED');
    expect([ERRORS.DBCAT_WRITE_LOCKED.status, ERRORS.LOCK_HELD.status, ERRORS.CONFLICT_STATE.status, ERRORS.SERVER_AUDIT_FAILED.status]).toEqual([409, 409, 409, 500]);
    expect(op('dbcatImportPreview')['x-errors']).not.toContain('DBCAT_IMPORT_STALE');
    expect(params('dbcatImportSnapshot')).toContain('IdempotencyKey');
    expect(S.DbcatImportRequest!.required).toEqual(['areaId', 'tables', 'sig', 'rev']);
    expect(S.DbcatImportPlan!.properties!.sig!.pattern).toBe('^[0-9a-f]{64}$');
    expect(S.DbcatImportVerdict!.enum).toEqual([...DBCAT_IMPORT_VERDICTS]);
    expect(op('dbcatImportSnapshot').description).toContain('kind import_dbcat');
    expect(op('dbcatImportSnapshot').description).toContain('한 트랜잭션');
    const res = op('dbcatImportSnapshot').responses['201']!.content!['application/json']!.example as { viewName: string };
    expect(res.viewName).toBe(dbcatImportViewName('CAT-RQMS-OP-3'));
    // 오류 상태 — 403 · 422 · 409
    expect([ERRORS.DBCAT_IMPORT_FORBIDDEN.status, ERRORS.DBCAT_AREA_MISMATCH.status, ERRORS.DBCAT_IMPORT_STALE.status, ERRORS.DBCAT_SNAPSHOT_NOT_LATEST.status]).toEqual([403, 422, 409, 409]);
  });

  it('보관 — 권한 확인을 원천 조회보다 먼저(403 DBCAT_ARCHIVE_FORBIDDEN) · 살아 있는 시스템은 404 · 보관 원천에 시스템 이름 · 영구 삭제일 사본', () => {
    for (const id of C3_ARCHIVE) {
      const o = op(id);
      expect(o['x-errors'], id).toEqual(expect.arrayContaining(['DBCAT_ARCHIVE_FORBIDDEN', 'NOT_FOUND']));
      expect(o.description, id).toContain('**권한 확인을 원천 조회보다 먼저**');
      expect(o.description, id).toContain('404 NOT_FOUND');
      expect(o.responses['403']!.content!['application/json']!.examples!.DBCAT_ARCHIVE_FORBIDDEN!.value.code).toBe('DBCAT_ARCHIVE_FORBIDDEN');
    }
    expect(S.DbcatArchivedSource!.required).toEqual(expect.arrayContaining(['sysName', 'archivedAt']));
    expect(S.DbcatPerms!.required).toEqual(expect.arrayContaining(['import', 'archive']));
    expect(S.DbcatImportGate!.required).toEqual(['role', 'why']);
    expect(ERRORS.DBCAT_ARCHIVE_FORBIDDEN.status).toBe(403);
  });

  it('C3-5 model-imports 묶음 · 이력 kind = domain INTAKE_BATCH_KINDS(dbcat 포함)', () => {
    expect(mi.components.schemas.ModelImport!.properties!.kind!.enum).toEqual([...INTAKE_BATCH_KINDS]);
    expect(mi.components.schemas.ModelImportHistoryEntry!.properties!.kind!.enum).toEqual([...INTAKE_BATCH_KINDS]);
  });
});
