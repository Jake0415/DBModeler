import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  ACTOR_HEADER, DICT_BATCH_KINDS, DICT_BATCH_LIMITS, DICT_BATCH_MODES, DICT_BATCH_ROWS_LIMIT, DICT_BATCH_STATUSES, DICT_ROW_CHOICES, DICT_ROW_FIELDS, DICT_ROW_STATES, ERROR_CODES,
  httpStatusOf,
} from '@neodb/domain';
import { main as checkMain } from '../src/cli/check.js';
import { PACKAGE_ROOT } from '../src/cli/shared.js';

/**
 * T-P3-101 사전 엑셀 일괄 계약 조각(contract/fragments/dict-batch.openapi.json) + 결재 조각의 엑셀 일괄 문서 칸 + F-386(정의서 needChoice 예시).
 * 102(worker) · 103(API) · 104 ~ 107(화면)이 조각만 보고 시작하므로 예시가 스키마에 맞는지까지 본다. api:check는 빈 허용 목록으로 C1 ~ C14.
 */
const F = (n: string) => resolve(PACKAGE_ROOT, `contract/fragments/${n}.openapi.json`);
const EMPTY_OPEN = resolve(PACKAGE_ROOT, 'test/fixtures/empty.open-operations.json');
type Schema = {
  $ref?: string; type?: string | string[]; enum?: unknown[]; required?: string[]; properties?: Record<string, Schema>; items?: Schema; additionalProperties?: boolean | Schema;
  pattern?: string; minimum?: number; maximum?: number; minLength?: number; maxLength?: number; oneOf?: Schema[]; format?: string; default?: unknown;
};
type Media = { schema?: Schema; example?: unknown; examples?: Record<string, { value?: unknown }> };
type Op = {
  operationId: string; description?: string; 'x-perm': string; 'x-errors': string[]; method: string; path: string;
  parameters?: Array<{ $ref?: string; name?: string; in?: string; schema?: Schema }>;
  requestBody?: { required?: boolean; content: Record<string, Media> };
  responses: Record<string, { content?: Record<string, Media>; headers?: Record<string, unknown> }>;
};
type Doc = { paths: Record<string, Record<string, Op>>; components: { schemas: Record<string, Schema>; parameters: Record<string, { name: string; in: string; required?: boolean; schema: Schema }> } };
const load = (n: string) => JSON.parse(readFileSync(F(n), 'utf8')) as Doc;
const doc = load('dict-batch');
const S = doc.components.schemas;
const ops = Object.entries(doc.paths).flatMap(([path, item]) => Object.entries(item).map(([method, op]) => ({ ...op, method: method.toUpperCase(), path })));
const op = (id: string) => ops.find((x) => x.operationId === id)!;
const derefIn = (D: Doc) => (s: Schema): Schema => (s.$ref ? derefIn(D)(D.components.schemas[s.$ref.replace('#/components/schemas/', '')]!) : s);
const deref = derefIn(doc);

function violations(D: Doc, value: unknown, schema: Schema, at = '$'): string[] {
  const s = derefIn(D)(schema);
  if (s.oneOf) {
    const ok = s.oneOf.filter((x) => violations(D, value, x, at).length === 0).length;
    return ok === 1 ? [] : [`${at}: oneOf ${ok}개 맞음`];
  }
  const out: string[] = [];
  const types = s.type === undefined ? [] : Array.isArray(s.type) ? s.type : [s.type];
  const typeOf = (v: unknown) => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v);
  if (types.length && !types.some((t) => t === typeOf(value) || (t === 'number' && typeof value === 'number'))) return [`${at}: 타입 ${typeOf(value)} ∉ ${types.join('|')}`];
  if (s.enum && !s.enum.includes(value)) out.push(`${at}: enum ${String(value)}`);
  if (typeof value === 'string') {
    if (s.pattern && !new RegExp(s.pattern).test(value)) out.push(`${at}: pattern`);
    if (s.maxLength !== undefined && value.length > s.maxLength) out.push(`${at}: maxLength`);
    if (s.minLength !== undefined && value.length < s.minLength) out.push(`${at}: minLength`);
    if (s.format === 'uuid' && !/^[0-9a-f-]{36}$/.test(value)) out.push(`${at}: uuid`);
  }
  if (typeof value === 'number') {
    if (s.minimum !== undefined && value < s.minimum) out.push(`${at}: minimum`);
    if (s.maximum !== undefined && value > s.maximum) out.push(`${at}: maximum`);
  }
  if (Array.isArray(value) && s.items) value.forEach((v, i) => out.push(...violations(D, v, s.items!, `${at}[${i}]`)));
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const o = value as Record<string, unknown>;
    for (const r of s.required ?? []) if (!(r in o)) out.push(`${at}.${r}: 필수 칸 없음`);
    for (const [k, v] of Object.entries(o)) {
      const p = s.properties?.[k];
      if (p) out.push(...violations(D, v, p, `${at}.${k}`));
      else if (s.additionalProperties === false) out.push(`${at}.${k}: 정의에 없는 칸`);
      else if (typeof s.additionalProperties === 'object') out.push(...violations(D, v, s.additionalProperties, `${at}.${k}`));
    }
  }
  return out;
}

describe('dict-batch 계약 조각 — operation · 권한 · 오류', () => {
  it('[ST-R04][MD-38] operation 목록 · x-perm — 올리기 · 보기 · 가이드는 dict.view(조회 전용도 오류 확인), 고치기 · 신청은 dict.request', () => {
    expect(ops.map((o) => `${o.method} ${o.path} ${o.operationId} ${o['x-perm']}`).sort()).toEqual([
      'GET /api/v1/dict-baselines/latest dictBaselinesGetLatest dict.view', // T-P4-001 · F-1272 올리기 전 기준본
      'GET /api/v1/dict-batches dictBatchesList dict.view',
      'GET /api/v1/dict-batches/{id} dictBatchesGet dict.view',
      'GET /api/v1/dict-batches/{id}/files/{variant} dictBatchesDownload dict.view',
      'GET /api/v1/dict-batches/{id}/plan dictBatchesGetPlan dict.view',
      'GET /api/v1/dict-batches/{id}/rows dictBatchesListRows dict.view',
      'GET /api/v1/dict-readiness dictReadinessGet dict.view', // T-P4-101 · F-1324 사전 준비도(BH-import-excel-089)
      'POST /api/v1/dict-batches dictBatchesUpload dict.view',
      'POST /api/v1/dict-batches/{id}/basket dictBatchesMarkBasket dict.request',
      'POST /api/v1/dict-batches/{id}/discard dictBatchesDiscard dict.view',
      'POST /api/v1/dict-batches/{id}/fixes dictBatchesFix dict.request',
      'POST /api/v1/dict-batches/{id}/revalidate dictBatchesRevalidate dict.request',
      'POST /api/v1/dict-batches/{id}/submit dictBatchesSubmit dict.request',
      'POST /api/v1/dict-exports dictExportsCreate dict.view',
      'PUT /api/v1/dict-batches/{id}/mapping dictBatchesUpdateMapping dict.view',
    ]);
    expect(op('dictBatchesList').description).toContain('excel.viewall');
  });

  it('[ST-R04] 쓰기는 행위자 헤더 + 409 SESSION_ACTOR_MISMATCH, 바꾸기는 If-Match, 만들기(올리기 · 신청 · 다시 검증)는 Idempotency-Key', () => {
    const refs = (o: Op) => (o.parameters ?? []).map((p) => p.$ref);
    for (const o of ops.filter((x) => x.method !== 'GET')) {
      expect(refs(o), o.operationId).toContain('#/components/parameters/ActorId');
      expect(o['x-errors'], o.operationId).toContain('SESSION_ACTOR_MISMATCH');
      expect(o.responses['409'], o.operationId).toBeDefined();
    }
    expect(doc.components.parameters.ActorId!.name).toBe(ACTOR_HEADER);
    for (const id of ['dictBatchesUpdateMapping', 'dictBatchesFix', 'dictBatchesSubmit', 'dictBatchesRevalidate', 'dictBatchesMarkBasket', 'dictBatchesDiscard']) expect(refs(op(id)), id).toContain('#/components/parameters/IfMatch');
    for (const id of ['dictBatchesUpload', 'dictBatchesSubmit', 'dictBatchesRevalidate']) expect(refs(op(id)), id).toContain('#/components/parameters/IdempotencyKey');
    for (const o of ops) for (const c of o['x-errors']) expect(ERROR_CODES, `${o.operationId} ${c}`).toContain(c);
  });

  it('[MD-08] 올리기 — multipart(file · kind · mode · baselineId) 202, 20MB 413 · 형식 400 · 10만 행(머리글 제외) · CSV 인코딩', () => {
    const o = op('dictBatchesUpload');
    const sc = deref(o.requestBody!.content['multipart/form-data']!.schema!);
    expect(sc.required).toEqual(['file', 'kind']);
    expect(Object.keys(sc.properties!)).toEqual(['file', 'kind', 'mode', 'baselineId']);
    expect(o.responses['202']).toBeDefined();
    expect(o['x-errors']).toEqual(expect.arrayContaining(['VALIDATION_FILE_TYPE', 'VALIDATION_FILE_TOO_LARGE', 'CONFLICT_DUPLICATE']));
    for (const s of [String(DICT_BATCH_LIMITS.fileBytes), String(DICT_BATCH_LIMITS.rows), 'F-418', 'CSV_ENCODING_BROKEN', 'FILE_TOO_MANY_ROWS', 'dictBatchUploadFingerprintBody']) expect(o.description, s).toContain(s);
  });

  it('[ST-R04] 값 목록이 domain과 같다 — 종류 · 방식 · 상태 · 행 분류 · 선택 · 값 칸 · 쪽 크기', () => {
    expect(deref(S.DictBatchKind!).enum).toEqual([...DICT_BATCH_KINDS]);
    expect(deref(S.DictBatchMode!).enum).toEqual([...DICT_BATCH_MODES]);
    expect(deref(S.DictBatchStatus!).enum).toEqual([...DICT_BATCH_STATUSES]);
    expect(deref(S.DictRowState!).enum).toEqual([...DICT_ROW_STATES]);
    expect(deref(S.DictRowChoice!).enum).toEqual([...DICT_ROW_CHOICES]);
    expect(Object.keys(deref(S.DictRowValues!).properties!)).toEqual([...DICT_ROW_FIELDS]);
    expect(deref(S.DictBatchCounts!).required).toEqual([...DICT_ROW_STATES]);
    expect(doc.components.parameters.RowLimit!.schema).toMatchObject({ maximum: DICT_BATCH_ROWS_LIMIT.max, default: DICT_BATCH_ROWS_LIMIT.default });
  });

  it('[ST-R04] 진행률 — 묶음 한 행(rowsTotal · rowsDone · progress) 폴링, 행 쪽은 순번 키셋', () => {
    const b = deref(S.DictBatch!);
    for (const k of ['rowsTotal', 'rowsDone', 'progress', 'counts', 'holdLeft', 'state', 'fixRev']) expect(b.required, k).toContain(k);
    expect(op('dictBatchesUpload').description).toMatch(/폴링|ms마다/);
    expect(op('dictBatchesListRows').parameters!.map((p) => p.$ref ?? p.name)).toEqual(['#/components/parameters/BatchId', 'st', 'q', '#/components/parameters/RowCursor', '#/components/parameters/RowLimit']);
    expect(op('dictBatchesListRows').description).toMatch(/OFFSET 없이/);
  });

  it('[MD-08] 신청 — 토큰이 다르면 409 DICT_BATCH_CHANGED(달라진 행), 결재 문서 = 엑셀 일괄 종류(batch_id · key dict:batch)', () => {
    const o = op('dictBatchesSubmit');
    expect(o['x-errors']).toEqual(expect.arrayContaining(['DICT_BATCH_CHANGED', 'CONFLICT_DUPLICATE', 'CONFLICT_STALE_REVISION', 'VALIDATION_REQUIRED_INPUT']));
    expect(o.description).toContain('apprDocKey({ type: \'dict\', batch: no, part: 0 })');
    expect(o.description).toContain('dictBatchDocTitle');
    const changed = Object.values(o.responses['409']!.content!['application/json']!.examples!).map((e) => e.value as { code: string; detail?: unknown }).find((e) => e.code === 'DICT_BATCH_CHANGED');
    expect(violations(doc, changed!.detail, S.DictBatchChangedDetail!)).toEqual([]);
    expect(deref(S.DictBatchSubmit!).required).toEqual(['token', 'why', 'ackWarn']);
  });

  it('[TP3101-02 · 03 · 04] 묶음 하나 = 문서 하나, 코드값은 코드 그룹 하나 = 항목 하나 · 항목은 고른 분해(parts)와 현재 버전(ver)을 싣는다', () => {
    const o = op('dictBatchesSubmit');
    expect(o.description).toContain('batch_part 0 — 코드 그룹마다 문서를 나누지 않는다');
    expect(o.description).toContain('코드값은 코드 그룹 하나 = 결재 항목 하나');
    expect(o.description).toContain('wait_doc = 판정 waitDoc');
    const item = deref(S.DictBatchItem!);
    expect(item.properties!.parts).toMatchObject({ type: 'array', maxItems: 30 });
    expect(item.properties!.ver!.description).toContain('현재 사전 버전');
    expect(deref(S.DictBatchPlan!).description).toContain('코드 그룹 하나 = 항목 하나');
  });

  it('[MD-09][MD-38] 보정 — 같은 재판정 · 미리보기(preview) · 후보 선택 · 충돌 선택, 오류 가이드 · 보정본 · 반영본 파일, 편집용 내려받기는 기준본 기록', () => {
    expect(deref(S.DictBatchFixes!).properties!.source!.enum).toEqual(['cell', 'suggest', 'auto', 'replace', 'pick', 'choice', 'undo']);
    expect(op('dictBatchesFix').description).toContain('classifyDictRow');
    expect(deref(S.DictBatchEdit!).properties!.pick).toBeDefined();
    const variant = op('dictBatchesDownload').parameters!.find((p) => p.name === 'variant')!;
    expect(variant.schema!.enum).toEqual(['original', 'fixed', 'guide', 'applied']);
    expect(op('dictBatchesDownload').description).toContain('dictBatchGuideRows');
    expect(op('dictExportsCreate').responses['200']!.headers).toHaveProperty('X-Baseline-Id');
    expect(op('dictExportsCreate').description).toContain('dict_baselines');
  });

  it('[ST-R04] 모든 예시가 자기 스키마에 맞고 오류 예시 code가 그 상태와 맞는다 · JSON 성공 응답은 예시가 있다', () => {
    let n = 0;
    for (const o of ops) {
      const medias: Array<[string, Media]> = [
        ...Object.entries(o.responses).flatMap(([st, r]) => Object.values(r.content ?? {}).map((m) => [st, m] as [string, Media])),
        ...Object.values(o.requestBody?.content ?? {}).map((m) => ['req', m] as [string, Media]),
      ];
      for (const [st, m] of medias) {
        for (const v of [m.example, ...Object.values(m.examples ?? {}).map((e) => e.value)].filter((x) => x !== undefined)) {
          n++;
          expect(violations(doc, v, m.schema!), `${o.operationId} ${st}`).toEqual([]);
          if (/^[45]/.test(st)) expect(httpStatusOf((v as { code: string }).code), `${o.operationId} ${st}`).toBe(Number(st));
        }
      }
      const ok = Object.entries(o.responses).find(([st]) => st.startsWith('2'))![1];
      const j = ok.content?.['application/json'];
      if (j) expect(j.example ?? j.examples, o.operationId).toBeDefined();
    }
    expect(n).toBeGreaterThan(60);
  });

  it('[ST-R04] api:check(C1 ~ C14) 통과 — dict-batch · approvals 조각', async () => {
    const out: string[] = [];
    const l = vi.spyOn(console, 'log').mockImplementation((m: unknown) => void out.push(String(m)));
    const e = vi.spyOn(console, 'error').mockImplementation((m: unknown) => void out.push(String(m)));
    const a = await checkMain([F('dict-batch')], { openOperationsFile: EMPTY_OPEN });
    const b = await checkMain([F('approvals')], { openOperationsFile: EMPTY_OPEN });
    l.mockRestore();
    e.mockRestore();
    expect(out.join('\n')).toContain('계약 검사 통과 — operation 15개'); // + dictBaselinesGetLatest(T-P4-001) · dictReadinessGet(T-P4-101)
    expect([a, b]).toEqual([0, 0]);
  });
});

describe('결재 조각 — 엑셀 일괄 문서 칸(선택)', () => {
  const ap = load('approvals');
  it('[MD-08] 문서 요약 · 상세에 batch(묶음 id · 업로드 번호 · 부분 · 종류 · 파일 · 행 숫자) | null — 바구니 문서는 null', () => {
    const ref = ap.components.schemas.ApprovalBatchRef!;
    expect(ref.required).toEqual(['id', 'no', 'part', 'kind', 'fileName', 'sub']);
    expect(ref.properties!.kind!.enum).toEqual([...DICT_BATCH_KINDS]);
    expect(ref.properties!.sub!.required).toEqual(['new', 'chg', 'pick', 'conflict', 'unuse', 'hold', 'ex']);
    for (const k of ['ApprovalSummary', 'ApprovalDetail']) {
      const s = ap.components.schemas[k]!;
      expect(s.required, k).not.toContain('batch');
      expect(violations(ap, null, s.properties!.batch!), k).toEqual([]);
      expect(violations(ap, { id: '5b2f0c1e-8a7d-4c3b-9e21-6d4f8a0b7c19', no: 'UP-2026-0007', part: 0, kind: 'term', fileName: 'a.xlsx', sub: { new: 1, chg: 0, pick: 0, conflict: 0, unuse: 0, hold: 0, ex: 0 } }, s.properties!.batch!), k).toEqual([]);
    }
  });
});

describe('정의서 가져오기 조각 — F-386', () => {
  const mi = load('model-imports');
  it('[F-386] 새 영역 needChoice 409 예시는 테이블 단위(gate · need · tables) — 파일 전체 막음(gate blocked)과 구분', () => {
    const o = mi.paths['/api/v1/model-imports/{id}/commit']!.post!;
    const ex = o.responses['409']!.content!['application/json']!.examples!;
    expect(ex.IMPORT_BLOCKED_needChoice!.value).toMatchObject({ code: 'IMPORT_BLOCKED', detail: { gate: 'needChoice', need: 'skipBlocked', tables: ['EMP_HIST'] } });
    expect(ex.IMPORT_BLOCKED!.value).toMatchObject({ detail: { gate: 'blocked' } });
    expect(o.description).toContain('F-386');
    expect(o.description).toMatch(/needChoice\(새 영역에 막힌 \*\*테이블\*\*/);
  });
});
