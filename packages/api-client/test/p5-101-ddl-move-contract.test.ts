import { describe, expect, it, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsMod from 'ajv-formats';
import {
  DDL_DIALECTS, DDL_LIMITS, DDL_NOTE_CODE_LIST, DDL_REVERSE_KINDS, ENTITY_MOVE_DENY, ENTITY_MOVE_DENY_REASONS, ERROR_CODES, IMPORT_CHANGE_BATCH_KIND, INTAKE_BATCH_KINDS, REF_IMPORT_DENY_REASONS,
  ddlNoteMsg, ddlReverseCheck, entityMoveGate, httpStatusOf, refImportCandidates, type DdlDialect, type MoveAreaState,
} from '@neodb/domain';
import { PERM_IDS, parseDdl } from '@neodb/rules';
import { main as checkMain } from '../src/cli/check.js';
import { PACKAGE_ROOT } from '../src/cli/shared.js';

/**
 * T-P5-101 계약 — ① model-imports 조각의 출처 ddl(modelImportsUploadDdl · DdlRead) ② 엔터티 영역 이동 · 참조 가져오기 조각(model-work-cross-area).
 * 102(서버) · 104 · 105(화면) · 208(C3)이 이어받는다: 스키마가 domain · rules 함수의 실제 출력을 받아들이는지, 예시 · 오류 코드 · 권한이 맞는지 본다.
 */
const MI = resolve(PACKAGE_ROOT, 'contract/fragments/model-imports.openapi.json');
const XA = resolve(PACKAGE_ROOT, 'contract/fragments/model-work-cross-area.openapi.json');
const EMPTY_OPEN = resolve(PACKAGE_ROOT, 'test/fixtures/empty.open-operations.json');
const DDL_FIXTURES = resolve(PACKAGE_ROOT, '../rules/test/fixtures/ddl/parse');

type Media = { schema?: { $ref?: string }; example?: unknown; examples?: Record<string, { value: Record<string, unknown> }> };
type Op = {
  operationId: string; description: string; 'x-perm': string; 'x-errors': string[]; parameters: Array<{ $ref?: string; name?: string; in?: string }>;
  requestBody?: { required: boolean; content: Record<string, Media> }; responses: Record<string, { description: string; content: Record<string, Media> }>;
};
type Doc = { paths: Record<string, Record<string, Op>>; components: { schemas: Record<string, { enum?: unknown[]; required?: string[]; properties?: Record<string, { enum?: unknown[]; $ref?: string }> }> } };
const load = (p: string) => JSON.parse(readFileSync(p, 'utf8')) as Doc;
const mi = load(MI), xa = load(XA);
const opsOf = (d: Doc) => Object.entries(d.paths).flatMap(([path, item]) => Object.entries(item).map(([m, o]) => ({ ...o, method: m.toUpperCase(), path })));
const opOf = (d: Doc, id: string) => opsOf(d).find((o) => o.operationId === id)!;

const ajv = new Ajv2020({ strict: false, allErrors: true });
(addFormatsMod as unknown as (a: Ajv2020) => void)(ajv);
ajv.addSchema({ $id: 'mi', components: mi.components });
ajv.addSchema({ $id: 'xa', components: xa.components });
const valid = (id: 'mi' | 'xa', name: string, v: unknown): true | string => {
  const f = ajv.getSchema(`${id}#/components/schemas/${name}`)!;
  return (f(v) as boolean) ? true : JSON.stringify(f.errors);
};
const schemaName = (m: Media) => String(m.schema?.$ref).split('/').pop()!;

/** 오류 예시 — 코드는 x-errors 안이고 HTTP 상태가 맞다, x-errors 코드는 모두 ERROR_CODES */
function checkErrors(o: Op & { operationId: string }): Set<string> {
  for (const c of o['x-errors']) expect(ERROR_CODES as readonly string[], `${o.operationId} ${c}`).toContain(c);
  expect(new Set(o['x-errors']).size, o.operationId).toBe(o['x-errors'].length);
  const seen = new Set<string>();
  for (const [st, r] of Object.entries(o.responses).filter(([s]) => /^[45]/.test(s))) {
    for (const [name, e] of Object.entries(r.content['application/json']!.examples ?? {})) {
      const code = String(e.value.code);
      seen.add(code);
      expect(o['x-errors'], `${o.operationId} ${st} ${name}`).toContain(code);
      expect(httpStatusOf(code), `${o.operationId} ${st} ${name}`).toBe(Number(st));
      expect(typeof e.value.message).toBe('string');
    }
  }
  return seen;
}

async function apiCheck(file: string): Promise<{ code: number; out: string }> {
  const out: string[] = [];
  const l = vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
  const e = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
  const code = await checkMain([file], { openOperationsFile: EMPTY_OPEN });
  l.mockRestore();
  e.mockRestore();
  return { code, out: out.join('\n') };
}

describe('[RV-R03] model-imports 출처 ddl — modelImportsUploadDdl', () => {
  const o = opOf(mi, 'modelImportsUploadDdl');

  it('POST …/systems/{code}/model-imports/ddl · 권한 model.edit(이미 있는 권한 — PERMS 변경 없음) · 시스템 코드 · 멱등 키 · 행위자 헤더', () => {
    expect(`${o.method} ${o.path}`).toBe('POST /api/v1/systems/{code}/model-imports/ddl');
    expect(o['x-perm']).toBe('model.edit');
    expect(PERM_IDS as readonly string[]).toContain(o['x-perm']);
    expect(o.parameters.map((p) => String(p.$ref).split('/').pop())).toEqual(['SystemCode', 'IdempotencyKey', 'ActorId']);
  });

  it('설명에 대상 시스템 상태(W-6) · model.edit 재검사 · 새 영역 area.create · 403 · 상한 · 동기 읽기 · 엑셀과 같은 operation을 적는다', () => {
    for (const s of ['W-6', 'model.edit(담당 시스템 — 서비스가 다시 본다', 'area.create', '403 FORBIDDEN', '403 FORBIDDEN_SCOPE', String(DDL_LIMITS.maxBytes), 'parseDdl', 'checkDdl', 'ddlReverseCheck', 'modelImportsCommit', 'modelImportsUndo', 'modelImportsListByArea', 'before_import', 'import_ddl'])
      expect(o.description, s).toContain(s);
  });

  it('오류 — 파일 형식 오류는 없고(JSON 본문) 크기 413 · 결재 중 LOCK_HELD · 확정본 CONFLICT_STATE · 범위 밖 · 멱등 충돌', () => {
    expect(o['x-errors']).not.toContain('VALIDATION_FILE_TYPE');
    expect(o['x-errors']).toEqual(expect.arrayContaining(['VALIDATION_FILE_TOO_LARGE', 'VALIDATION_REQUIRED_INPUT', 'CONFLICT_STATE', 'LOCK_HELD', 'CONFLICT_DUPLICATE', 'FORBIDDEN', 'FORBIDDEN_SCOPE', 'SESSION_ACTOR_MISMATCH']));
    checkErrors(o);
    expect(Object.keys(o.responses)).toEqual(['201', '400', '401', '403', '404', '409', '413', '500']);
  });

  it('요청 = JSON(ModelImportDdlUpload) — sql 필수, dialect = DDL_DIALECTS, 예시가 스키마에 맞는다', () => {
    const m = o.requestBody!.content['application/json']!;
    expect(o.requestBody!.required).toBe(true);
    expect(schemaName(m)).toBe('ModelImportDdlUpload');
    expect(mi.components.schemas.ModelImportDdlUpload!.required).toEqual(['sql']);
    expect(Object.keys(mi.components.schemas.ModelImportDdlUpload!.properties!)).toEqual(['sql', 'fileName', 'dialect', 'target', 'areaId', 'areaName']);
    expect(mi.components.schemas.DdlDialect!.enum).toEqual([...DDL_DIALECTS]);
    expect(valid('mi', 'ModelImportDdlUpload', m.example)).toBe(true);
    expect(valid('mi', 'ModelImportDdlUpload', { sql: '' })).not.toBe(true);
  });

  it('응답 201 = 묶음(kind ddl) + 읽기 결과 — 예시가 스키마에 맞고 문구는 ddlNoteMsg와 같다', () => {
    const m = o.responses['201']!.content['application/json']!;
    expect(schemaName(m)).toBe('ModelImportDdlCreated');
    expect(valid('mi', 'ModelImportDdlCreated', m.example)).toBe(true);
    const ex = m.example as { batch: { kind: string }; ddl: { notes: Array<{ code: 'DDL_UNKNOWN_STATEMENT'; params: Record<string, string> ; msg: string }> } };
    expect(ex.batch.kind).toBe('ddl');
    for (const n of ex.ddl.notes) expect(n.msg).toBe(ddlNoteMsg(n.code, n.params));
  });

  it('값 목록 = domain — 묶음 · 이력 종류(INTAKE_BATCH_KINDS) · 알림 줄 코드 · 리버스 점검 종류', () => {
    expect(mi.components.schemas.ModelImport!.properties!.kind!.enum).toEqual([...INTAKE_BATCH_KINDS]);
    expect(mi.components.schemas.ModelImportHistoryEntry!.properties!.kind!.enum).toEqual([...INTAKE_BATCH_KINDS]);
    expect(mi.components.schemas.ModelImportHistoryEntry!.required).toContain('kind');
    expect((mi.components.schemas.DdlNote!.properties!.code as { enum: unknown[] }).enum).toEqual(DDL_NOTE_CODE_LIST);
    expect((mi.components.schemas.DdlReverseItem!.properties!.kind as { enum: unknown[] }).enum).toEqual([...DDL_REVERSE_KINDS]);
    expect(Object.keys(mi.components.schemas.ModelImportDetail!.properties!)).toContain('ddl');
  });

  it.each(readdirSync(DDL_FIXTURES).filter((f) => f.endsWith('.sql')))('DdlRead 스키마가 파서 · 리버스 점검의 실제 출력(%s)을 받아들인다', (file) => {
    const dialect = ({ oracle: 'Oracle', tibero: 'Tibero', postgresql: 'PostgreSQL', mysql: 'MySQL' } as Record<string, DdlDialect>)[file.split(/[-.]/)[0]!]!;
    const r = parseDdl(readFileSync(resolve(DDL_FIXTURES, file), 'utf8'), dialect);
    const reverse = ddlReverseCheck(r.tables, { typeNames: ['VARCHAR2', 'NUMBER'], std: (n) => (n.endsWith('명') ? 'comb' : 'unreg') });
    expect(valid('mi', 'DdlRead', { dialect: r.dialect, notes: r.notes, stats: r.stats, reverse })).toBe(true);
  });

  it('[TP5101-01] 읽지 못한 줄은 그 줄만 버리고 테이블은 가져온다(경고 DDL_TABLE_SYNTAX — 목업 import.html) · 테이블을 빼는 옛 문구가 없다', () => {
    expect(o.description).toContain('읽지 못한 줄만 버리고 테이블은 가져온다(경고 DDL_TABLE_SYNTAX — 버린 줄 번호 · 원문)');
    expect(o.description).not.toContain('테이블 안이면 그 테이블 — DDL_TABLE_SYNTAX)만 뺀다');
  });

  it('[TP5101-09] 공유 적용(modelImportsCommit) — 출처별 변경 묶음 종류(IMPORT_CHANGE_BATCH_KIND)와 출처와 상관없는 before_import 기록(W-1 · S-20)', () => {
    const c = opOf(mi, 'modelImportsCommit').description;
    for (const [k, v] of Object.entries(IMPORT_CHANGE_BATCH_KIND)) expect(c, k).toContain(`kind ${k} → ${v}`);
    for (const s of ['IMPORT_CHANGE_BATCH_KIND', 'before_import 시점 기록(출처와 상관없이 — 엑셀 · DDL 모두, domain importCheckpointLabel)', 'W-1 · S-20', '모델 DDL 가져오기'])
      expect(c, s).toContain(s);
    expect(c).not.toContain('model.change_batches(kind import_excel, ');
    expect(o.description).toContain('change_batches kind import_ddl');
  });

  it('조각이 계약 검사(api:check C1 ~ C13)를 통과한다', async () => {
    const r = await apiCheck(MI);
    expect(r.out).toContain('계약 검사 통과 — operation 10개');
    expect(r.code).toBe(0);
  });
});

describe('[ERD-06] 엔터티 다른 영역으로 옮기기 — modelEntitiesGetMovePlan · modelEntitiesMove', () => {
  const plan = opOf(xa, 'modelEntitiesGetMovePlan');
  const move = opOf(xa, 'modelEntitiesMove');

  it('operation 3개 · 권한은 이미 있는 model.edit · model.view(PERMS 변경 없음)', () => {
    expect(opsOf(xa).map((x) => `${x.method} ${x.path} ${x.operationId} ${x['x-perm']}`)).toEqual([
      'GET /api/v1/areas/{areaId}/entities/{entityId}/move-plan modelEntitiesGetMovePlan model.edit',
      'POST /api/v1/areas/{areaId}/entities/{entityId}/move modelEntitiesMove model.edit',
      'GET /api/v1/areas/{areaId}/ref-candidates modelRefsListCandidates model.view',
    ]);
    for (const x of opsOf(xa)) expect(PERM_IDS as readonly string[]).toContain(x['x-perm']);
  });

  it('옮기기 — 두 영역 모두 model.edit(가드 + 서비스) · 원본 저장 확인 · 한 단위 · 감사 · 멱등을 설명에 적는다', () => {
    for (const s of ['두 영역 모두 model.edit', 'entityMoveGate', '409 LOCK_HELD(reason review)', 'CONFLICT_STATE(reason confirmed · work_done · archived · ref_entity)', '409 CONFLICT_STALE_REVISION(reason source_unsaved)', 'X-01', 'X-02', 'X-03', 'change_batches kind move', '엔터티 영역 이동', 'SERVER_AUDIT_FAILED', 'Idempotency-Key'])
      expect(move.description, s).toContain(s);
    expect(move.parameters.map((p) => String(p.$ref).split('/').pop())).toEqual(['AreaId', 'EntityId', 'IdempotencyKey', 'ActorId']);
  });

  it('막는 이유 enum = domain · 오류 예시 detail.reason의 코드가 ENTITY_MOVE_DENY와 같고 문구는 entityMoveGate 문구', () => {
    expect(xa.components.schemas.EntityMoveDenyReason!.enum).toEqual([...ENTITY_MOVE_DENY_REASONS]);
    const seen = checkErrors(move);
    expect([...seen].sort()).toEqual(expect.arrayContaining(['LOCK_HELD', 'CONFLICT_STATE', 'CONFLICT_STALE_REVISION', 'FORBIDDEN', 'VALIDATION_FORMAT']));
    const A = (over: Partial<MoveAreaState>): MoveAreaState => ({ areaId: 'a1', name: '고객', systemCode: 'S', canEdit: true, archived: false, lock: 'edit', workDone: false, ...over });
    const B = (over: Partial<MoveAreaState> = {}) => A({ areaId: 'a2', name: '주문', ...over });
    for (const [st, r] of Object.entries(move.responses).filter(([s]) => /^[45]/.test(s))) {
      for (const [name, e] of Object.entries(r.content['application/json']!.examples ?? {})) {
        const d = e.value.detail as { reason?: (typeof ENTITY_MOVE_DENY_REASONS)[number]; side?: 'source' | 'target'; msg?: string; areaId?: string } | undefined;
        if (!d?.reason) continue;
        expect(ENTITY_MOVE_DENY[d.reason].code, `${st} ${name}`).toBe(e.value.code);
        expect(valid('xa', 'EntityMoveDeny', d), name).toBe(true);
        const g = entityMoveGate({
          from: A({ canEdit: !(d.reason === 'no_edit' && d.side === 'source') }),
          to: d.reason === 'same_area' ? A({}) : B({ lock: d.reason === 'review' ? 'review' : d.reason === 'confirmed' ? 'confirmed' : 'edit', workDone: d.reason === 'work_done', canEdit: d.reason !== 'no_edit' }),
          entity: { id: 'e', ref: d.reason === 'ref_entity' },
          sourceSaved: d.reason !== 'source_unsaved',
        });
        expect(g, name).toMatchObject({ ok: false, reason: d.reason, side: d.side, msg: d.msg });
      }
    }
  });

  it('요청 · 응답 · 미리보기 예시가 스키마에 맞는다(baseSeq 필수, 대상 목록 reason = domain)', () => {
    expect(xa.components.schemas.EntityMoveRequest!.required).toEqual(['to', 'baseSeq']);
    expect(valid('xa', 'EntityMoveRequest', move.requestBody!.content['application/json']!.example)).toBe(true);
    expect(valid('xa', 'EntityMoveRequest', { to: '3b9d2f4e-8c1a-4e7b-9f20-6d5c4b3a2e11' })).not.toBe(true);
    expect(valid('xa', 'EntityMoveResult', move.responses['200']!.content['application/json']!.example)).toBe(true);
    expect(valid('xa', 'EntityMovePlan', plan.responses['200']!.content['application/json']!.example)).toBe(true);
    checkErrors(plan);
    expect(plan.parameters.map((p) => p.name ?? String(p.$ref).split('/').pop())).toEqual(['AreaId', 'EntityId', 'to']);
  });

  it('조각이 계약 검사(api:check C1 ~ C13)를 통과한다', async () => {
    const r = await apiCheck(XA);
    expect(r.out).toContain('계약 검사 통과 — operation 3개');
    expect(r.code).toBe(0);
  });
});

describe('참조 가져오기 후보 — modelRefsListCandidates(같은 시스템 · 원본 최신 확정본 기준 EntityRef)', () => {
  const o = opOf(xa, 'modelRefsListCandidates');

  it('설명 — model.view + 열람 범위 · 가져오기는 공동 편집(model.edit) · EntityRef { area, id, ver } · 확정본 없음 이유', () => {
    for (const s of ['model.view', 'FORBIDDEN_SCOPE', 'model.edit', 'refImportJudge', 'EntityRef { area: 원본 영역 id, id: 원본 엔터티 id, ver: baseVer }', 'no_confirmed', 'modelVersionsGetSnapshot'])
      expect(o.description, s).toContain(s);
    checkErrors(o);
  });

  it('스키마가 domain refImportCandidates의 실제 출력을 받아들이고 이유 enum이 같다', () => {
    expect(xa.components.schemas.RefImportDenyReason!.enum).toEqual([...REF_IMPORT_DENY_REASONS]);
    const items = refImportCandidates(
      { areaId: 'h', systemCode: 'S', refs: [{ area: '3b9d2f4e-8c1a-4e7b-9f20-6d5c4b3a2e11', id: 'dept' }], own: [] },
      [
        { areaId: '3b9d2f4e-8c1a-4e7b-9f20-6d5c4b3a2e11', name: '공통', systemCode: 'S', baseVer: 2, entities: [{ id: 'dept', name: '부서', phys: 'DEPT_M', ref: false }, { id: 'c', name: '코드', phys: 'CD_M', ref: false }] },
        { areaId: '8e7f6a5b-4c3d-4e2f-8a1b-0c9d8e7f6a52', name: '주문', systemCode: 'S', baseVer: null, entities: [] },
      ],
    );
    expect(valid('xa', 'RefCandidateList', { areaId: 'c1d2e3f4-a5b6-4c7d-8e9f-0a1b2c3d4e53', items })).toBe(true);
    expect(valid('xa', 'RefCandidateList', o.responses['200']!.content['application/json']!.example)).toBe(true);
  });

  it('[TP5101-10] 로컬 ID 충돌은 거절이 아니라 참조 사본의 별도 ID(localId) — 행에 localId, 이유에 exists_here 없음, 설명에 중복 판정 기준', () => {
    expect(xa.components.schemas.RefImportDenyReason!.enum).not.toContain('exists_here');
    expect(xa.components.schemas.RefCandidateRow!.required).toContain('localId');
    const items = refImportCandidates(
      { areaId: 'h', systemCode: 'S', refs: [], own: [{ id: 'dept', phys: 'MY_DEPT', name: '내 부서' }] },
      [{ areaId: '3b9d2f4e-8c1a-4e7b-9f20-6d5c4b3a2e11', name: '공통', systemCode: 'S', baseVer: 2, entities: [{ id: 'dept', name: '부서', phys: 'DEPT_M', ref: false }] }],
    );
    expect(items[0]!.entities[0]).toMatchObject({ ok: true, localId: '3b9d2f4e-8c1a-4e7b-9f20-6d5c4b3a2e11_dept' });
    expect(valid('xa', 'RefCandidateList', { areaId: 'c1d2e3f4-a5b6-4c7d-8e9f-0a1b2c3d4e53', items })).toBe(true);
    for (const s of ['원본 영역 + 원본 ID', 'localId', '목업 model.html 3392'])
      expect(o.description, s).toContain(s);
  });
});
