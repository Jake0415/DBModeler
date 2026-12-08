import { describe, expect, it, vi } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  CHECKPOINT_RESTORE_MAX_KEYS, CHECKPOINT_RESTORE_MODES, ERROR_CODES, MODEL_CHECKPOINT_LISTED, MODEL_VERSION_STATES, httpStatusOf, parseCheckpointId,
} from '@neodb/domain';
import { PERM_IDS } from '@neodb/rules';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsMod from 'ajv-formats';
import { main as checkMain } from '../src/cli/check.js';
import { PACKAGE_ROOT } from '../src/cli/shared.js';

/**
 * T-P2-406k model-checkpoints 계약 조각(contract/fragments/model-checkpoints.openapi.json) — 05 §1 조각 규칙.
 * 406kb(API) · 406r 연결 작업이 조각과 응답 예시만 보고 시작하므로 예시가 스키마에 맞는지(ajv) · enum이 domain 상수와 같은지까지 본다.
 */
const FRAGMENT = resolve(PACKAGE_ROOT, 'contract/fragments/model-checkpoints.openapi.json');
const EMPTY_OPEN = resolve(PACKAGE_ROOT, 'test/fixtures/empty.open-operations.json');
type Schema = { $ref?: string; enum?: unknown[]; const?: unknown; required?: string[]; properties?: Record<string, Schema>; items?: Schema; maxItems?: number; minItems?: number; oneOf?: Schema[]; pattern?: string };
type Media = { schema?: Schema; example?: unknown; examples?: Record<string, { value?: unknown }> };
type Op = {
  operationId: string; description?: string; 'x-perm': string | string[]; 'x-errors': string[];
  parameters?: Array<{ $ref?: string; name?: string; in?: string; schema?: Schema }>;
  requestBody?: { required?: boolean; content: Record<string, Media> };
  responses: Record<string, { content?: Record<string, Media> }>;
};
const doc = (existsSync(FRAGMENT) ? JSON.parse(readFileSync(FRAGMENT, 'utf8')) : { paths: {}, components: { schemas: {}, parameters: {} } }) as {
  paths: Record<string, Record<string, Op>>; components: { schemas: Record<string, Schema>; parameters: Record<string, { schema: Schema; required?: boolean }> };
};
const ops = Object.entries(doc.paths).flatMap(([path, item]) => Object.entries(item).map(([method, op]) => ({ ...op, method: method.toUpperCase(), path })));
const op = (id: string) => {
  const o = ops.find((x) => x.operationId === id);
  if (!o) throw new Error(`operation 없음: ${id}`);
  return o;
};
const S = doc.components.schemas;
const ajv = new Ajv2020({ strict: false, allErrors: true });
(addFormatsMod as unknown as (a: Ajv2020) => void)(ajv);
ajv.addSchema({ $id: 'cp', components: doc.components });
const validate = (s: Schema) => (s.$ref ? ajv.getSchema(`cp${s.$ref}`)! : ajv.compile({ ...s, $id: undefined }));
function examplesOf(o: Op): Array<[string, Schema, unknown]> {
  const out: Array<[string, Schema, unknown]> = [];
  const push = (label: string, m: Media | undefined) => {
    if (!m?.schema) return;
    if (m.example !== undefined) out.push([label, m.schema, m.example]);
    for (const [k, e] of Object.entries(m.examples ?? {})) out.push([`${label}.${k}`, m.schema, e.value]);
  };
  push('requestBody', o.requestBody?.content['application/json']);
  for (const [st, r] of Object.entries(o.responses)) push(st, r.content?.['application/json']);
  return out;
}
const P = '/api/v1/areas/{areaId}/versions/{ver}/checkpoints';

describe('model-checkpoints 계약 조각 — operation · x-perm · x-errors', () => {
  it('[ARCH-13.1][W-4][W-5] operation 넷(경로 · 메서드 · operationId · x-perm) — 권한 id는 PERMS에 있는 것만(권한표 변경 없음) · 이름 붙이기 없음', () => {
    expect(ops.map((o) => `${o.method} ${o.path} ${o.operationId} ${JSON.stringify(o['x-perm'])}`).sort()).toEqual([
      `GET ${P} modelCheckpointsList "model.view"`,
      `GET ${P}/{cpId} modelCheckpointGet "model.view"`,
      `GET ${P}/{cpId}/changes modelCheckpointChanges "model.view"`,
      `POST ${P}/{cpId}/restore modelCheckpointRestore "model.edit"`,
    ]);
    for (const o of ops) for (const p of [o['x-perm']].flat()) expect(PERM_IDS as readonly string[]).toContain(p);
  });

  it('[ARCH-13.1] x-errors는 domain 코드만 · 모두 FORBIDDEN · FORBIDDEN_SCOPE · NOT_FOUND · 412 없음, POST는 권한 바뀜 · 출처', () => {
    for (const o of ops) {
      for (const c of o['x-errors']) expect(ERROR_CODES as readonly string[], `${o.operationId} ${c}`).toContain(c);
      expect(o['x-errors'], o.operationId).toEqual(expect.arrayContaining(['FORBIDDEN', 'FORBIDDEN_SCOPE', 'NOT_FOUND']));
      expect(Object.keys(o.responses), o.operationId).not.toContain('412');
    }
    expect(op('modelCheckpointRestore')['x-errors']).toEqual(expect.arrayContaining(['FORBIDDEN_STALE_PERMISSION', 'SESSION_ORIGIN_MISMATCH']));
  });

  it('[ARCH-13.1][W-5] 되돌리기 — Idempotency-Key 필수 · 본문 { mode, keys, baseSeq } · 409 RESTORE_PLAN_CHANGED(detail review · seq) · 결재 중 · 확정본 · 고정 · 같은 키', () => {
    const r = op('modelCheckpointRestore');
    expect((r.parameters ?? []).map((p) => p.$ref)).toContain('#/components/parameters/IdempotencyKey');
    expect(doc.components.parameters.IdempotencyKey!.required).toBe(true);
    expect(r.requestBody?.required).toBe(true);
    expect(S.CheckpointRestoreBody!.required).toEqual(['mode', 'keys', 'baseSeq']);
    expect(S.CheckpointRestoreBody!.properties!.mode!.enum).toEqual([...CHECKPOINT_RESTORE_MODES]);
    expect(S.CheckpointRestoreBody!.properties!.keys!.maxItems).toBe(CHECKPOINT_RESTORE_MAX_KEYS);
    // TP2406k-01 — 하한은 모드별: 스키마는 0(all 빈 목록 허용), pick 빈 목록은 서버가 400 VALIDATION_REQUIRED_SELECT(domain checkCheckpointRestoreBody)
    expect(S.CheckpointRestoreBody!.properties!.keys!.minItems).toBe(0);
    for (const w of ['all', 'pick', 'VALIDATION_REQUIRED_SELECT', 'checkCheckpointRestoreBody']) expect(S.CheckpointRestoreBody!.properties!.keys!.description).toContain(w);
    expect(r.requestBody!.content['application/json']!.examples!.allEmpty!.value).toEqual({ mode: 'all', keys: [], baseSeq: 431 });
    // TP2406k-03 — replayed: 공용 멱등 재생은 첫 응답 본문 그대로(replayed도 첫 값), true는 request_key로 DB에서 찾은 결과만
    const rp = S.CheckpointRestoreResult!.properties!.replayed as { description?: string };
    for (const w of ['첫 응답 본문 그대로', 'request_key', '결과 불명']) expect(rp.description).toContain(w);
    for (const w of ['첫 응답 본문 그대로', 'replayed true', 'request_key']) expect(r.description).toContain(w);
    expect(Object.keys(r.responses['200']!.content!['application/json']!.examples!)).toEqual(['applied', 'recovered']);
    expect(S.CheckpointRestoreResult!.required).toEqual(['changeBatchId', 'seqFrom', 'seqTo', 'applied', 'replayed']);
    expect(r['x-errors']).toEqual(expect.arrayContaining(['RESTORE_PLAN_CHANGED', 'LOCK_HELD', 'CONFLICT_STATE', 'CONFLICT_FROZEN', 'CONFLICT_DUPLICATE', 'VALIDATION_REQUIRED_SELECT', 'SERVER_AUDIT_FAILED']));
    expect(httpStatusOf('RESTORE_PLAN_CHANGED')).toBe(409);
    const ex = r.responses['409']!.content!['application/json']!.examples!;
    expect(ex.RESTORE_PLAN_CHANGED!.value).toMatchObject({ code: 'RESTORE_PLAN_CHANGED', detail: { seq: expect.any(Number) } });
    expect(Object.keys(ex)).toEqual(expect.arrayContaining(['LOCK_HELD', 'CONFLICT_STATE', 'CONFLICT_FROZEN', 'CONFLICT_DUPLICATE']));
    const bad = r.responses['400']!.content!['application/json']!.examples!;
    expect(bad.VALIDATION_REQUIRED_SELECT!.value).toMatchObject({ code: 'VALIDATION_REQUIRED_SELECT', field: 'keys' });
    for (const w of ['checkpoint_restore', 'before_restore', 'request_key', '앞으로 가는', '동료 편집 보호']) expect(r.description).toContain(w);
  });

  it('[ARCH-13.1][W-4] 목록 — 버전 상태 · 시점(목록 종류만) · confirmed · 커서 · limit 기본 50 최대 100 · 빈 목록 예시', () => {
    const l = op('modelCheckpointsList');
    expect(l.parameters!.map((x) => x.$ref ?? x.name)).toEqual(expect.arrayContaining(['#/components/parameters/Cursor', '#/components/parameters/Limit']));
    expect(doc.components.parameters.Limit!.schema).toMatchObject({ default: 50, maximum: 100, minimum: 1 });
    expect(S.ModelCheckpointList!.required).toEqual(['versionState', 'items', 'confirmed', 'nextCursor']);
    expect(S.ModelVersionState!.enum).toEqual([...MODEL_VERSION_STATES]);
    expect(S.CheckpointListedKind!.enum).toEqual([...MODEL_CHECKPOINT_LISTED]);
    expect(S.CheckpointStats!.required).toEqual(['entities', 'attrs', 'relations']);
    const ex = l.responses['200']!.content!['application/json']!.examples!;
    expect(ex.empty!.value).toMatchObject({ items: [], confirmed: null, nextCursor: null });
    for (const it of (ex.some!.value as { items: Array<{ id: string; seq: number; kind: string }> }).items) {
      expect(parseCheckpointId(it.id)).toEqual({ kind: 'checkpoint', seq: it.seq, cpKind: it.kind });
    }
  });

  it('[ARCH-13.1][W-4] 조회 · 변경자 — cpId 형식(<seq>-<kind> | confirmed) · 스냅샷 · 항목별 변경자', () => {
    const g = op('modelCheckpointGet');
    expect(g.parameters!.map((x) => x.$ref)).toContain('#/components/parameters/CpId');
    const re = new RegExp(doc.components.parameters.CpId!.schema.pattern!);
    for (const s of ['412-before_import', 'confirmed', '0-manual']) expect(re.test(s), s).toBe(true);
    for (const s of ['12-periodic', '12-submit', '-1-manual', '012-manual', 'CONFIRMED']) expect(re.test(s), s).toBe(false);
    expect(S.ModelCheckpointDetail!.required).toEqual(['id', 'seq', 'kind', 'label', 'by', 'byName', 'at', 'schemaVer', 'stats', 'snapshot']);
    expect(S.ModelCheckpointChanges!.required).toEqual(['fromSeq', 'toSeq', 'items']);
    expect(S.CheckpointItemChange!.required).toEqual(['itemKey', 'users', 'lastSeq', 'lastAt']);
    const ch = op('modelCheckpointChanges');
    expect(ch.description).toMatch(/item_changes/);
    // TP2406k-02 — confirmed 기준 fromSeq = 0(이전 버전 확정본 순번 400이 지금 작업본 순번 20보다 커도 지금 버전 변경자를 모두 본다)
    expect(ch.description).toContain('confirmed = 0');
    const cex = ch.responses['200']!.content!['application/json']!.examples!.confirmed!.value as { fromSeq: number; toSeq: number; items: unknown[] };
    expect(cex.fromSeq).toBe(0);
    expect(cex.toSeq).toBeLessThan(400);
    expect(cex.items.length).toBeGreaterThan(0);
    expect((S.ModelCheckpointChanges!.properties!.fromSeq as { description?: string }).description).toContain('confirmed = 0');
  });

  it('[ARCH-13.1] 모든 operation에 응답 예시가 있고, 요청 · 응답 예시가 스키마에 맞는다(ajv) — 틀린 값은 거부', () => {
    let n = 0;
    for (const o of ops) {
      const exs = examplesOf(o);
      expect(exs.some(([l]) => /^2/.test(l)), `${o.operationId} 성공 예시`).toBe(true);
      for (const [label, schema, value] of exs) {
        const v = validate(schema);
        expect(v(value), `${o.operationId} ${label}: ${JSON.stringify(v.errors)}`).toBe(true);
        n += 1;
      }
    }
    expect(n).toBeGreaterThan(25);
    const body = validate({ $ref: '#/components/schemas/CheckpointRestoreBody' });
    expect(body({ mode: 'pick', keys: ['e:1'], baseSeq: 10 })).toBe(true);
    expect(body({ mode: 'some', keys: ['e:1'], baseSeq: 10 })).toBe(false);
    expect(body({ mode: 'all', keys: [], baseSeq: 10 })).toBe(true);
    expect(body({ mode: 'pick', keys: Array.from({ length: CHECKPOINT_RESTORE_MAX_KEYS }, (_, i) => 'k' + i), baseSeq: 10 })).toBe(true);
    expect(body({ mode: 'pick', keys: Array.from({ length: CHECKPOINT_RESTORE_MAX_KEYS + 1 }, (_, i) => 'k' + i), baseSeq: 10 })).toBe(false);
    expect(body({ mode: 'pick', keys: ['e:1'], baseSeq: -1 })).toBe(false);
    expect(body({ mode: 'pick', keys: ['e:1'] })).toBe(false);
    const item = validate({ $ref: '#/components/schemas/ModelCheckpointItem' });
    const good = (op('modelCheckpointsList').responses['200']!.content!['application/json']!.examples!.some!.value as { items: unknown[] }).items[0] as Record<string, unknown>;
    expect(item({ ...good, kind: 'periodic' })).toBe(false);
    expect(item({ ...good, id: '12-submit' })).toBe(false);
    const conflict = validate({ $ref: '#/components/schemas/RestorePlanChangedError' });
    expect(conflict({ code: 'RESTORE_PLAN_CHANGED', message: 'x', detail: { review: [] } })).toBe(false);
  });

  it('[ARCH-13.1] 조각이 계약 검사(api:check 규칙)를 통과한다', async () => {
    const out: string[] = [];
    const l = vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const e = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const code = await checkMain([FRAGMENT], { openOperationsFile: EMPTY_OPEN });
    l.mockRestore();
    e.mockRestore();
    expect(out.join('\n')).toContain('계약 검사 통과 — operation 4개');
    expect(code).toBe(0);
  });
});
