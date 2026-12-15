import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ERROR_CODES, IMPORT_BASIS_KEYS, IMPORT_ISSUE_LEVELS, IMPORT_TARGETS, INTAKE_STATUSES, MODEL_DEF_LIMITS, httpStatusOf, importCommitGate, type ImportTarget } from '@neodb/domain';
import { main as checkMain } from '../src/cli/check.js';
import { PACKAGE_ROOT } from '../src/cli/shared.js';

/**
 * T-P2-301 엑셀 정의서 가져오기 계약 조각(contract/fragments/model-imports.openapi.json) — 05 §1 조각 규칙.
 * 302(업로드 · 읽기 · 초안 · 적용) · 303(SC-36a 화면)이 동시에 이어받으므로 응답 예시가 스키마에 맞는지까지 본다.
 * api:check에는 조각 모드가 없어(F-285) catalog처럼 빈 허용 목록으로 C1 ~ C13을 돌린다.
 */
const FRAGMENT = resolve(PACKAGE_ROOT, 'contract/fragments/model-imports.openapi.json');
const EMPTY_OPEN = resolve(PACKAGE_ROOT, 'test/fixtures/empty.open-operations.json');
type Schema = {
  $ref?: string; type?: string | string[]; enum?: unknown[]; required?: string[]; properties?: Record<string, Schema>; items?: Schema;
  additionalProperties?: boolean | Schema; pattern?: string; minimum?: number; maximum?: number; minLength?: number; maxLength?: number;
  oneOf?: Schema[]; format?: string; const?: unknown;
};
type Media = { schema?: Schema; example?: unknown; examples?: Record<string, { value?: unknown }> };
type Op = {
  operationId: string; description?: string; 'x-perm': string | string[]; 'x-errors': string[];
  parameters?: Array<{ $ref?: string; name?: string; in?: string; schema?: Schema }>;
  requestBody?: { required?: boolean; content: Record<string, Media> };
  responses: Record<string, { $ref?: string; content?: Record<string, Media> }>;
};
const doc = JSON.parse(readFileSync(FRAGMENT, 'utf8')) as {
  paths: Record<string, Record<string, Op>>;
  components: { schemas: Record<string, Schema>; parameters: Record<string, { name: string; schema: Schema }> };
};
const ops = Object.entries(doc.paths).flatMap(([path, item]) => Object.entries(item).map(([method, op]) => ({ ...op, method: method.toUpperCase(), path })));
const op = (id: string) => {
  const o = ops.find((x) => x.operationId === id);
  if (!o) throw new Error(`operation 없음: ${id}`);
  return o;
};
const S = doc.components.schemas;
const deref = (s: Schema): Schema => (s.$ref ? deref(S[s.$ref.replace('#/components/schemas/', '')]!) : s);

/** 예시가 스키마에 맞는지 — 조각이 쓰는 키워드만(type · enum · const · required · properties · additionalProperties · items · pattern · 범위 · 길이 · oneOf) */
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
  }
  if (typeof value === 'number') {
    if (s.minimum !== undefined && value < s.minimum) out.push(`${at}: minimum`);
    if (s.maximum !== undefined && value > s.maximum) out.push(`${at}: maximum`);
  }
  if (Array.isArray(value) && s.items) value.forEach((v, i) => out.push(...violations(v, s.items!, `${at}[${i}]`)));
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

describe('model-imports 계약 조각 — operation · x-perm · x-errors', () => {
  it('[ARCH-13.7] operation 목록(경로 · 메서드 · operationId · x-perm)이 계약과 같다', () => {
    expect(ops.map((o) => `${o.method} ${o.path} ${o.operationId} ${JSON.stringify(o['x-perm'])}`).sort()).toEqual([
      'GET /api/v1/areas/{areaId}/model-imports modelImportsListByArea "model.view"',
      'GET /api/v1/model-imports/{id} modelImportsGet "model.view"',
      'GET /api/v1/model-imports/{id}/issues modelImportsListIssues "model.view"',
      'GET /api/v1/model-imports/{id}/plan modelImportsGetPlan "model.view"',
      'POST /api/v1/model-imports/{id}/commit modelImportsCommit "model.edit"',
      'POST /api/v1/model-imports/{id}/discard modelImportsDiscard "model.edit"',
      'POST /api/v1/model-imports/{id}/undo modelImportsUndo "model.edit"',
      'POST /api/v1/systems/{code}/model-imports modelImportsUpload "model.edit"',
      'POST /api/v1/systems/{code}/model-imports/ddl modelImportsUploadDdl "model.edit"', // T-P5-101
      'PUT /api/v1/model-imports/{id}/choices modelImportsUpdateChoices "model.edit"',
    ]);
  });

  it('[ARCH-13.7] 새 영역 대상은 area.create도 본다 — 올리기 · 대상 바꾸기 · 적용 설명에 적고 403 FORBIDDEN', () => {
    for (const id of ['modelImportsUpload', 'modelImportsUpdateChoices', 'modelImportsCommit']) {
      expect(op(id).description, id).toMatch(/area\.create/);
      expect(op(id)['x-errors']).toContain('FORBIDDEN');
    }
  });

  it('[ARCH-13.7] 오류 코드 — 파일 형식 400 · 크기 413 · 계획 바뀜 409 · 전체 막음 409 · 결재 중 LOCK_HELD · rev 409', () => {
    expect(op('modelImportsUpload')['x-errors']).toEqual(expect.arrayContaining(['VALIDATION_FILE_TYPE', 'VALIDATION_FILE_TOO_LARGE', 'CONFLICT_DUPLICATE', 'FORBIDDEN_SCOPE', 'LOCK_HELD', 'CONFLICT_STATE']));
    expect(op('modelImportsCommit')['x-errors']).toEqual(expect.arrayContaining(['IMPORT_PLAN_CHANGED', 'IMPORT_BLOCKED', 'CONFLICT_STALE_REVISION', 'CONFLICT_STATE', 'LOCK_HELD', 'CONFLICT_DUPLICATE']));
    expect(op('modelImportsUndo')['x-errors']).toEqual(expect.arrayContaining(['IMPORT_PLAN_CHANGED', 'CONFLICT_STATE', 'LOCK_HELD']));
    expect(op('modelImportsUpdateChoices')['x-errors']).toEqual(expect.arrayContaining(['CONFLICT_STALE_REVISION', 'CONFLICT_STATE']));
    for (const o of ops) for (const c of o['x-errors']) expect(ERROR_CODES, `${o.operationId} ${c}`).toContain(c);
    for (const o of ops.filter((x) => x.method === 'GET')) expect(o['x-errors'], o.operationId).toEqual(expect.arrayContaining(['FORBIDDEN_SCOPE', 'NOT_FOUND']));
  });

  it('[ARCH-13.7] 바꾸는 요청은 If-Match(rev), 만드는 요청(올리기 · 적용 · 가져오기 취소)은 Idempotency-Key', () => {
    const refs = (id: string) => (op(id).parameters ?? []).map((p) => p.$ref);
    for (const id of ['modelImportsUpdateChoices', 'modelImportsCommit', 'modelImportsDiscard', 'modelImportsUndo']) expect(refs(id), id).toContain('#/components/parameters/IfMatch');
    for (const id of ['modelImportsUpload', 'modelImportsCommit', 'modelImportsUndo']) expect(refs(id), id).toContain('#/components/parameters/IdempotencyKey');
  });

  it('[ARCH-13.7] 올리기 — multipart(file · target · areaId | areaName), 202 + 묶음, 이름 1 ~ 100자 · 크기 한도가 domain과 같다', () => {
    const body = op('modelImportsUpload').requestBody!;
    expect(body.required).toBe(true);
    const sc = deref(body.content['multipart/form-data']!.schema!);
    expect(sc.required).toEqual(['file']);
    expect(Object.keys(sc.properties!)).toEqual(['file', 'target', 'areaId', 'areaName']);
    expect(deref(sc.properties!.target!).enum).toEqual([...IMPORT_TARGETS]);
    expect(sc.properties!.areaName).toMatchObject({ minLength: 1, maxLength: 100 });
    expect(op('modelImportsUpload').responses['202']).toBeDefined();
    expect(op('modelImportsUpload').description).toContain(String(MODEL_DEF_LIMITS.fileBytes));
  });

  it('[ARCH-13.7] 값 목록 — 상태 · 대상 · 문제 단계 enum이 domain과 같다, 문제 목록 lv 필터도 같다', () => {
    expect(deref(S.ImportStatus!).enum).toEqual([...INTAKE_STATUSES]);
    expect(deref(S.ImportTarget!).enum).toEqual([...IMPORT_TARGETS]);
    expect(deref(S.ImportIssueLevel!).enum).toEqual([...IMPORT_ISSUE_LEVELS]);
    const lv = op('modelImportsListIssues').parameters!.find((p) => p.name === 'lv');
    expect(lv?.in).toBe('query');
    expect(deref(lv!.schema!)).toEqual(deref(S.ImportIssueLevel!));
  });

  it('[ARCH-13.7] 입력 근거 — 묶음 응답에 파일 해시(64 hex) · 저장 키 · 기준 버전 · 순번 · 근거가 있다', () => {
    const b = deref(S.ModelImport!);
    for (const k of ['fileName', 'fileSha256', 'fileBytes', 'baseVer', 'baseSeq', 'basis', 'rev', 'status', 'progress', 'target']) expect(b.required, k).toContain(k);
    expect(b.properties!.fileSha256!.pattern).toBe('^[0-9a-f]{64}$');
    expect(Object.keys(deref(S.ImportBasis!).properties!)).toEqual([...IMPORT_BASIS_KEYS]);
  });

  it('[ARCH-13.7] 적용 — 200 { areaId, ver, changeBatchId, created }, 계획 바뀜 409의 detail에 바뀐 목록', () => {
    const r = deref(op('modelImportsCommit').responses['200']!.content!['application/json']!.schema!);
    expect(r.required).toEqual(['areaId', 'ver', 'changeBatchId', 'created']);
    const ex = Object.values(op('modelImportsCommit').responses['409']!.content!['application/json']!.examples ?? {}).map((e) => e.value as { code: string; detail?: { changes?: unknown[] } });
    const changed = ex.find((e) => e.code === 'IMPORT_PLAN_CHANGED');
    expect(changed?.detail?.changes?.length).toBeGreaterThan(0);
  });

  it('[F-590][ARCH-13.7] 가져오기 이력 행 — 반영된 모델 버전 ver · 지금 작업 버전에서 취소 가능 undoableHere(26 §8-1)', () => {
    const h = S.ModelImportHistoryEntry!;
    expect(h.required).toEqual(expect.arrayContaining(['ver', 'undoableHere']));
    expect(h.properties!.ver).toMatchObject({ type: ['integer', 'null'], minimum: 1 });
    expect(h.properties!.undoableHere).toMatchObject({ type: 'boolean' });
    expect(String((op('modelImportsListByArea') as { description?: string }).description)).toMatch(/undoableHere/);
  });

  it('[ARCH-13.7] 모든 예시(요청 · 응답)가 자기 스키마에 맞고 오류 예시 code가 그 상태와 맞는다', () => {
    let n = 0;
    for (const o of ops) {
      const medias: Array<[string, Media]> = [
        ...Object.entries(o.responses).flatMap(([st, r]) => Object.values(r.content ?? {}).map((m) => [st, m] as [string, Media])),
        ...Object.values(o.requestBody?.content ?? {}).map((m) => ['req', m] as [string, Media]),
      ];
      for (const [st, m] of medias) {
        const values = [m.example, ...Object.values(m.examples ?? {}).map((e) => e.value)].filter((v) => v !== undefined);
        for (const v of values) {
          n++;
          expect(violations(v, m.schema!), `${o.operationId} ${st}`).toEqual([]);
          if (/^[45]/.test(st)) expect(httpStatusOf((v as { code: string }).code), `${o.operationId} ${st}`).toBe(Number(st));
        }
      }
    }
    expect(n).toBeGreaterThan(20);
    // 성공 응답은 모두 예시가 있다(302 · 303이 조각만 보고 시작)
    for (const o of ops) {
      const ok = Object.entries(o.responses).find(([st]) => st.startsWith('2'))![1];
      const m = ok.content?.['application/json'];
      expect(m?.example ?? m?.examples, o.operationId).toBeDefined();
    }
  });


  // 수정 1(Sol 리뷰 TP2301-01 ~ 06)
  const exOf = (id: string, st: string) => {
    const m = op(id).responses[st]!.content!['application/json']!;
    return Object.fromEntries(Object.entries(m.examples ?? {}).map(([k, e]) => [k, e.value])) as Record<string, unknown>;
  };
  type PlanEx = {
    commitGate: string;
    plan: { target: ImportTarget; areaId: string | null; hiddenRelations: number; relations: Array<{ columns: unknown[] }>; tables: Array<{ action: string; hiddenMatches: number; reviveChoice: string | null; fileDiff: { areaId: string; items: string[] } | null }>; summary: { ok: number; excluded: number; blocking: number; errors: number } };
    draft: { tables: Array<{ logicalAlts: unknown[] }> };
  };
  type ErrEx = { code: string; field?: string; detail?: { need?: string; basis?: string[]; reason?: string; changes?: unknown[] } };
  const plans = () => exOf('modelImportsGetPlan', '200') as Record<string, PlanEx>;
  const errs = (id: string, st: string) => Object.values(exOf(id, st)) as ErrEx[];

  it('[ARCH-13.7][TP2301-01] 기존 영역 — 막힌 테이블 1 + 정상 1이면 자동으로 빼고 적용 가능(commitGate ok), 새 영역은 선택 필요', () => {
    const ex = plans();
    const e = ex.existingArea!, n = ex.newArea!;
    expect(e.plan.target).toBe('existing_area');
    expect(e.plan.tables.filter((t) => t.action === 'exclude')).toHaveLength(1);
    expect(e.plan.tables.some((t) => t.action === 'add')).toBe(true);
    for (const x of [e, n]) expect(importCommitGate(x.plan.target, x.plan.summary, { skipBlocked: false })).toBe(x.commitGate);
    expect(e.commitGate).toBe('ok');
    expect(n.commitGate).toBe('needChoice');
    expect(op('modelImportsCommit').description).toMatch(/기존 영역은 막힌 테이블을 자동으로 빼고/);
    expect(op('modelImportsCommit').description).toContain('**새 영역**에 막힌 테이블이 있는데 skipBlocked가 아니면 409 IMPORT_BLOCKED');
    expect(errs('modelImportsCommit', '409').some((v) => v.code === 'IMPORT_BLOCKED' && v.detail?.need === 'skipBlocked')).toBe(true);
  });

  it('[ARCH-13.7][TP2301-02] 초안 테이블에 논리명 · 설명 대안 두 목록(값 · 출처 행), 컬럼 xDiff 없음', () => {
    const t = deref(S.DraftTable!);
    expect(t.required).toEqual(expect.arrayContaining(['logicalAlts', 'descAlts']));
    expect(deref(t.properties!.logicalAlts!.items!).required).toEqual(['value', 'at']);
    expect(deref(S.DraftColumn!).properties!.xDiff).toBeUndefined();
    const emp = plans().newArea!.draft.tables[0]!;
    expect(emp.logicalAlts[0]).toEqual({ value: '사원 기본', at: { sheet: '테이블 설계', row: 4 } });
  });

  it('[ARCH-13.7][TP2301-03] 근거에 명명 템플릿 id · 버전 · 타입 매핑 rev — 계획 바뀜 detail.basis로 돌려준다', () => {
    expect(deref(S.ImportBasis!).required).toEqual(expect.arrayContaining(['namingTemplateId', 'namingTemplateVer', 'typeMapRev']));
    expect(deref(S.PlanChangedDetail!).properties!.basis!.items!.enum).toEqual([...IMPORT_BASIS_KEYS]);
    const changed = errs('modelImportsCommit', '409').find((v) => v.code === 'IMPORT_PLAN_CHANGED')!;
    expect(violations(changed.detail, S.PlanChangedDetail!)).toEqual([]);
    expect(changed.detail?.basis).toEqual(['typeMapRev']);
    expect(op('modelImportsCommit').description).toMatch(/명명 템플릿 id · 버전 · 타입 매핑 rev/);
  });

  it('[ARCH-13.7][TP2301-04] 계획 — 저장 모양(일치 대상 전체 · 되살리기 출처)과 응답 모양(범위로 거름 · hiddenMatches)을 구분', () => {
    const pt = deref(S.PlanTable!);
    expect(pt.required).toEqual(expect.arrayContaining(['matches', 'hiddenMatches', 'revive', 'fileDiff']));
    expect(deref(S.PlanRevive!).properties!.source!.enum).toEqual(['deleted', 'confirmed']);
    expect(deref(S.PlanMatch!).properties!.source!.enum).toEqual(['working', 'confirmed']);
    expect(op('modelImportsGetPlan').description).toMatch(/저장 모양과 응답 모양이 다르다/);
    expect(op('modelImportsGetPlan').description).toMatch(/planSignature/);
    const skip = plans().existingArea!.plan.tables.find((t) => t.action === 'skip')!;
    expect(skip.hiddenMatches).toBe(1);
  });

  it('[ARCH-13.7][TP2301-05] 올리기 멱등 — 지문 = 파일 SHA-256 + 정규화한 대상, 같은 키 다른 파일은 409 CONFLICT_DUPLICATE', () => {
    expect(op('modelImportsUpload').description).toContain('서버가 계산한 파일 SHA-256 + 정규화한 target · areaId · areaName');
    expect(op('modelImportsUpload').description).toMatch(/modelImportFingerprintBody/);
    const dup = errs('modelImportsUpload', '409').filter((v) => v.code === 'CONFLICT_DUPLICATE');
    expect(dup.map((v) => v.field).sort()).toEqual(['Idempotency-Key', 'areaName']);
    expect(dup.find((v) => v.field === 'Idempotency-Key')?.detail).toEqual({ reason: 'idempotency_key_reused' });
  });

  it('[ARCH-13.7][TP2301-06] If-Match 없음 400 VALIDATION_REQUIRED_INPUT(적용 · 버리기 · 취소) · 취소 키 재사용 409 CONFLICT_DUPLICATE', () => {
    for (const id of ['modelImportsCommit', 'modelImportsDiscard', 'modelImportsUndo']) {
      expect(op(id)['x-errors'], id).toContain('VALIDATION_REQUIRED_INPUT');
      expect(errs(id, '400').some((v) => v.code === 'VALIDATION_REQUIRED_INPUT' && v.field === 'If-Match'), id).toBe(true);
    }
    expect(op('modelImportsUndo')['x-errors']).toContain('CONFLICT_DUPLICATE');
  });


  it('[ARCH-13.7][TP2301-R1-01] 계획 응답 차이 — 볼 수 있는 대상(대상 영역 우선)의 fileDiff만, 범위 밖 대상 차이 · 관계는 개수만', () => {
    const e = plans().existingArea!;
    const skip = e.plan.tables.find((t) => t.action === 'skip')!;
    expect(skip.hiddenMatches).toBeGreaterThanOrEqual(1);
    expect(skip.fileDiff?.areaId).toBe(e.plan.areaId);
    for (const t of e.plan.tables.filter((x) => x.action !== 'skip')) expect(t.fileDiff).toBeNull();
    expect(e.plan.hiddenRelations).toBe(1);
    expect(deref(S.PlanTable!).properties!.fileDiff!.oneOf!.map((x) => deref(x).type)).toEqual(['object', 'null']);
    expect(op('modelImportsGetPlan').description).toContain('볼 수 있는 일치 대상 하나의 것만');
  });

  it('[ARCH-13.7][TP2301-R1-02] 계획 — 관계(연결 컬럼 · 부모 · 고름)와 되살리기 선택(revive · new)이 응답 · 서명 범위에 있다', () => {
    const rel = deref(S.PlanRelation!);
    expect(rel.required).toEqual(['child', 'parentKind', 'parentPhys', 'parentAreaId', 'parentEntityId', 'columns', 'status', 'take']);
    expect(deref(S.ModelDefPlanView!).required).toEqual(expect.arrayContaining(['relations', 'hiddenRelations', 'areaId']));
    expect(deref(S.ModelDefPlanView!).properties!.parentLinks).toBeUndefined();
    const e = plans().existingArea!;
    expect(e.plan.tables.map((t) => t.reviveChoice)).toEqual(expect.arrayContaining(['revive', 'new']));
    expect(e.plan.relations[0]!.columns.length).toBeGreaterThan(0);
    expect(op('modelImportsGetPlan').description).toContain('관계 키(연결 컬럼 포함) + 부모 엔터티 id');
  });

  it('[ARCH-13.7] 조각이 계약 검사(api:check 규칙 C1 ~ C13)를 통과한다', async () => {
    const out: string[] = [];
    const l = vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const e = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const code = await checkMain([FRAGMENT], { openOperationsFile: EMPTY_OPEN });
    l.mockRestore();
    e.mockRestore();
    expect(out.join('\n')).toContain('계약 검사 통과 — operation 10개'); // T-P5-101 modelImportsUploadDdl
    expect(code).toBe(0);
  });
});
