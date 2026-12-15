import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PERMS } from '@neodb/rules';
import { DICT_COMPARE_POINT_RE, DICT_COMPARE_RESULTS, ERRORS, EXPORT_APPENDIX_KINDS, LIBRARY_REF_COPY, LIBRARY_RULE, SYSCOL_EXCLUDABLE, type ErrorCode } from '@neodb/domain';
import { main as checkMain } from '../src/cli/check.js';
import { PACKAGE_ROOT } from '../src/cli/shared.js';

/**
 * T-P5-402 W2 계약 조각(contract/fragments/model-w2.openapi.json) — 33-w2-mockup §2 권한 표 · §3 데이터.
 * 403(공동 편집) · 404(BE) · 301(부록 BE) · 405 · 406 · 302 · 303(FE)이 이 조각만 보고 구현한다. api:check에는 조각 모드가 없어(F-285) 빈 허용 목록으로 C1 ~ C14를 돌린다.
 */
const FRAGMENT = resolve(PACKAGE_ROOT, 'contract/fragments/model-w2.openapi.json');
const EMPTY_OPEN = resolve(PACKAGE_ROOT, 'test/fixtures/empty.open-operations.json');
type Schema = { $ref?: string; type?: string | string[]; enum?: unknown[]; required?: string[]; properties?: Record<string, Schema>; items?: Schema; pattern?: string; 'x-adds-to'?: string[] };
type Ex = { value: { code: string; message: string; detail?: unknown; field?: string } };
type Op = {
  operationId: string; description: string; 'x-perm': string; 'x-errors': string[]; parameters?: Array<{ $ref?: string }>;
  requestBody?: { content: Record<string, { schema?: Schema }> };
  responses: Record<string, { content?: Record<string, { schema?: Schema; example?: unknown; examples?: Record<string, Ex> }> }>;
};
const doc = JSON.parse(readFileSync(FRAGMENT, 'utf8')) as { paths: Record<string, Record<string, Op>>; components: { schemas: Record<string, Schema> } };
const ops = Object.entries(doc.paths).flatMap(([path, item]) => Object.entries(item).map(([method, op]) => ({ ...op, method: method.toUpperCase(), path })));
const op = (id: string) => ops.find((o) => o.operationId === id)!;
const S = doc.components.schemas;
const P = new Map(PERMS.map((p) => [p.id, p]));

describe('W2 operation(33 §2 권한 영향 표)', () => {
  it('operation 9개(T-P5-407 복원 포함) — 경로 · 메서드 · x-perm이 PERMS에 있는 id만(새 권한 없음)', () => {
    expect(ops.map((o) => `${o.method} ${o.path} ${o.operationId} ${o['x-perm']}`).sort()).toEqual([
      'DELETE /api/v1/areas/{areaId}/entity-library/{entityId} modelUnregisterLibraryEntity model.edit',
      'DELETE /api/v1/system-columns/cols/{name} systemLifeRemoveColumn settings',
      'GET /api/v1/dictionary/changes/compare dictionaryCompareChanges dict.view',
      'GET /api/v1/system-columns/candidates systemLifeListColumnCandidates settings',
      'GET /api/v1/systems/{code}/entity-library modelListEntityLibrary model.view',
      'POST /api/v1/dictionary/changes/compare/download dictionaryDownloadCompare dict.view',
      'POST /api/v1/system-columns/cols systemLifeAddColumn settings',
      'POST /api/v1/system-columns/cols/{name}/restore systemLifeRestoreColumn settings', // T-P5-407 F-1690 — 빼기 [되돌리기]
      'PUT /api/v1/areas/{areaId}/entity-library/{entityId} modelRegisterLibraryEntity model.edit',
    ]);
    for (const o of ops) expect(P.has(o['x-perm'] as never), o.operationId).toBe(true);
    expect([P.get('model.edit')!.scope, P.get('settings')!.roles, P.get('dict.view')!.roles]).toEqual(['sys', ['admin'], ['*']]);
  });

  it('[BH-model-549] 등록 해제 — 사용처가 있으면 409 LIBRARY_IN_USE(detail count · areas) · 등록 · 해제는 작업본 쓰기(잠금 · 고정 · collab 503)', () => {
    const del = op('modelUnregisterLibraryEntity');
    expect(del['x-errors']).toEqual(expect.arrayContaining(['LIBRARY_IN_USE', 'LOCK_HELD', 'CONFLICT_FROZEN', 'SERVER_UNAVAILABLE', 'SERVER_AUDIT_FAILED', 'SESSION_ACTOR_MISMATCH']));
    const v = del.responses['409']!.content!['application/json']!.examples!.LIBRARY_IN_USE!.value;
    expect(v).toMatchObject({ code: 'LIBRARY_IN_USE', message: '다른 업무 영역 2곳이 참조 중이라 등록을 해제할 수 없습니다 — [사용처]에서 참조하는 영역을 확인하세요', detail: { count: 2 } });
    expect(ERRORS.LIBRARY_IN_USE.status).toBe(409);
    expect(op('modelRegisterLibraryEntity')['x-errors']).not.toContain('LIBRARY_IN_USE');
    expect(S.LibraryRegisterResult!.properties!.state!.enum).toEqual(['registered', 'pending', 'unreg_pending', 'unregistered']);
  });

  it('[BH-model-550] 라이브러리 — 판별 기준 · 참조 사본 범위를 계약에 적고(105 임시 판정을 대신함) 행 모양은 domain LibraryEntry', () => {
    const g = op('modelListEntityLibrary');
    expect(g.description).toContain('최신 확정본');
    expect(g.description).toContain('‘공통’ 글자는 보지 않는다');
    expect(g.description).toContain('COLLAB_CHECK_NEW_REFS');
    expect(S.EntityLibrary!.properties!.rule!.enum).toEqual([LIBRARY_RULE]);
    expect(S.EntityLibrary!.properties!.refCopy!.enum).toEqual([LIBRARY_REF_COPY]);
    expect(S.LibraryEntry!.required).toEqual(['areaId', 'areaName', 'entityId', 'name', 'phys', 'base', 'reg', 'uses', 'stale']);
  });

  it('[BH-settings-160][BH-settings-161] 시스템 컬럼 추가 · 빼기 — settings · If-Match · 사전 용어 id로만 · 감사, 제외 유형은 기존 저장에 더하는 칸', () => {
    for (const id of ['systemLifeAddColumn', 'systemLifeRemoveColumn']) {
      expect(op(id).parameters!.map((p) => p.$ref)).toEqual(expect.arrayContaining(['#/components/parameters/IfMatch', '#/components/parameters/ActorId']));
      expect(op(id)['x-errors']).toEqual(expect.arrayContaining(['CONFLICT_STALE_REVISION', 'SERVER_AUDIT_FAILED']));
    }
    expect(S.SystemColumnAdd!.required).toEqual(['termId', 'req']);
    expect(op('systemLifeAddColumn').description).toContain('설정 변경 — 시스템 컬럼 추가');
    expect(op('systemLifeRemoveColumn').description).toContain('설정 변경 — 시스템 컬럼 빼기');
    expect(S.SyscolExcludable!.enum).toEqual([...SYSCOL_EXCLUDABLE]);
    expect(S.SystemColumnsExtraFields!['x-adds-to']).toEqual(['system-life-contract#/SystemColumns', 'system-life-contract#/SystemColumn', 'system-life-contract#/SystemColumnsUpdate']);
  });

  it('[BH-dict-history-023][BH-dict-history-025][BH-dict-history-027] 시점 비교 · 내려받기 — 시점 값 규칙 · 결과 다섯 가지 · a ≥ b는 화면 경고(why) · 내려받기는 감사 · 0건 409', () => {
    const c = op('dictionaryCompareChanges');
    expect(c.description).toContain('rules dictCompare');
    expect(S.DictCompareRow!.properties!.res!.enum).toEqual([...DICT_COMPARE_RESULTS]);
    expect(S.DictComparePoint!.properties!.v!.pattern).toBe(DICT_COMPARE_POINT_RE.source);
    const d = op('dictionaryDownloadCompare');
    expect(d.description).toContain('내려받기 — 사전 시점 비교');
    expect(d.responses['409']!.content!['application/json']!.examples!.CONFLICT_STATE!.value).toMatchObject({ message: '내려받을 변경이 없습니다', detail: { reason: 'empty' } });
    expect(Object.keys(d.responses['200']!.content!)).toEqual(['text/csv']);
    expect(S.DictChangeSeqFields!['x-adds-to']).toEqual(['dict-changes.openapi.json#/components/schemas/DictChange']);
  });

  it('[BH-outputs-036][BH-outputs-037][BH-outputs-038] 산출물 부록 — 요청 · 만든 행에 더하는 칸(x-adds-to), 넣지 않는 부록은 400이 아니라 빼고 이유를 남김', () => {
    expect(Object.keys(S.ExportAppendix!.properties!)).toEqual([...EXPORT_APPENDIX_KINDS]);
    expect(S.ExportCreateAppendixFields!['x-adds-to']).toEqual(['outputs.openapi.json#/components/schemas/ExportCreate']);
    expect(S.ExportAppendixFields!['x-adds-to']).toEqual(['outputs.openapi.json#/components/schemas/Export']);
    expect(S.ExportAppendixWhy!.enum).toEqual(['image', 'dupRate', 'dupUnmap']);
  });

  it('x-errors는 domain 오류 코드만 · 예시 code는 x-errors 안 · 쓰기는 행위자 확인', () => {
    for (const o of ops) {
      for (const c of o['x-errors']) expect(ERRORS[c as ErrorCode], `${o.operationId} ${c}`).toBeDefined();
      for (const [st, r] of Object.entries(o.responses)) {
        for (const e of Object.values(r.content?.['application/json']?.examples ?? {})) {
          expect(o['x-errors'], `${o.operationId} ${st}`).toContain(e.value.code);
          expect(String(ERRORS[e.value.code as ErrorCode].status), `${o.operationId} ${e.value.code}`).toBe(st);
        }
      }
      if (o.method !== 'GET') expect(o['x-errors'], o.operationId).toContain('SESSION_ACTOR_MISMATCH');
    }
  });

  it('[BH-error-021] 범위 거부 detail — 요청에 시스템 코드가 없는 등록 · 해제(areaId만)는 detail 없음(영역 ↔ 시스템 연결 노출 금지, D-123 ⑤ · TP5402-02)', () => {
    const scope = (id: string) => Object.values(op(id).responses['403']!.content!['application/json']!.examples!).map((e) => e.value).filter((v) => v.code === 'FORBIDDEN_SCOPE');
    for (const id of ['modelRegisterLibraryEntity', 'modelUnregisterLibraryEntity']) {
      expect(op(id).path, id).not.toMatch(/\{code\}/);
      expect(scope(id).length, id).toBeGreaterThan(0);
      // 기존 범위 거부(areaId 경로 — model-p3 · model-work 등)와 같은 꼴: code · message만
      for (const v of scope(id)) expect(Object.keys(v).sort(), id).toEqual(['code', 'message']);
    }
    // 요청 경로에 시스템 코드가 있는 목록 조회만 그 값 그대로(BH-error-022)
    for (const v of scope('modelListEntityLibrary')) expect(v.detail).toEqual({ systemCode: 'RQMS' });
  });

  it('[TP5402-03] 서브타입 전략 전제 — split 서브 1개 이상 · one 구분 속성 · each 슈퍼 PK, 어기면 저장 422 MODEL_SUBTYPE_INVALID · 물리 보기 · DDL에 계획 없음', () => {
    const d = (doc as unknown as { info: { description: string } }).info.description;
    expect(ERRORS.MODEL_SUBTYPE_INVALID.status).toBe(422);
    for (const s of ['MODEL_SUBTYPE_INVALID', 'subtypeSaveBlock', 'subtypePremise', 'split = 서브타입 1개 이상(noKids)', 'one = 구분 속성(noDisc', 'each = 슈퍼 PK(noPk)', 'ok=false']) expect(d).toContain(s);
  });
  it('계약 검사(C1 ~ C14) 통과', async () => {
    const out: string[] = [];
    const l = vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const e = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const code = await checkMain([FRAGMENT], { openOperationsFile: EMPTY_OPEN });
    l.mockRestore();
    e.mockRestore();
    expect(out.join('\n')).toContain('계약 검사 통과 — operation 9개'); // T-P5-407 systemLifeRestoreColumn
    expect(code).toBe(0);
  });
});
