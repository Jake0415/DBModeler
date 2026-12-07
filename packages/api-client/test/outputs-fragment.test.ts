import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DDL_BASIS_KINDS, DDL_DOWNLOADABLE_BASIS, DDL_PRESETS, DDL_SCOPES, EXPORT_KINDS, EXPORT_STATUSES, GATE_B_LEVELS, GATE_B_RULES, ERROR_CODES, httpStatusOf } from '@neodb/domain';
import { PERM_IDS } from '@neodb/rules';
import { main as checkMain } from '../src/cli/check.js';
import { PACKAGE_ROOT } from '../src/cli/shared.js';

/**
 * T-P2-701 outputs 계약 조각(contract/fragments/outputs.openapi.json) — 05 §1 조각 규칙.
 * 702(BE) · 703(FE)이 동시에 이어받으므로 응답 예시가 스키마에 맞는지 · enum이 domain 상수와 같은지까지 본다.
 * api:check에는 조각 모드가 없어(F-285) 빈 허용 목록으로 C1 ~ C13을 돌린다.
 */
const FRAGMENT = resolve(PACKAGE_ROOT, 'contract/fragments/outputs.openapi.json');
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

describe('outputs 계약 조각 — operation · x-perm · x-errors', () => {
  it('[OUT-R02] operation 목록(경로 · 메서드 · operationId · x-perm)이 계약과 같다', () => {
    expect(ops.map((o) => `${o.method} ${o.path} ${o.operationId} ${JSON.stringify(o['x-perm'])}`).sort()).toEqual([
      'GET /api/v1/areas/{areaId}/compliance outputsGetCompliance "model.view"',
      'GET /api/v1/areas/{areaId}/ddl outputsGetDdl "model.view"',
      'GET /api/v1/areas/{areaId}/ddl/gate outputsGetDdlGate "model.view"',
      'GET /api/v1/areas/{areaId}/exports exportsList "model.view"',
      'GET /api/v1/exports/{id} exportsGet "model.view"',
      'GET /api/v1/exports/{id}/file exportsDownloadFile "out.export"',
      'POST /api/v1/areas/{areaId}/ddl/download outputsDownloadDdl "out.export"',
      'POST /api/v1/areas/{areaId}/exports exportsCreate "out.export"',
    ]);
    for (const o of ops) for (const p of [o['x-perm']].flat()) expect(PERM_IDS as readonly string[]).toContain(p);
  });

  it('[OUT-R02] x-errors ⊂ domain 오류 코드 — 범위 밖 403 FORBIDDEN_SCOPE · 내려받기 409(상태 · 해시 · 게이트 차단) · 권한 바뀜 · 개인정보 사유', () => {
    for (const o of ops) for (const c of o['x-errors']) expect(ERROR_CODES as readonly string[], `${o.operationId} ${c}`).toContain(c);
    for (const o of ops) expect(o['x-errors'], o.operationId).toContain('FORBIDDEN_SCOPE');
    expect(op('outputsDownloadDdl')['x-errors']).toEqual(expect.arrayContaining(['CONFLICT_STATE', 'CONFLICT_STALE_REVISION', 'CONFLICT_GATE_BLOCKED', 'FORBIDDEN_STALE_PERMISSION', 'VALIDATION_REQUIRED_INPUT']));
    expect(op('exportsCreate')['x-errors']).toEqual(expect.arrayContaining(['CONFLICT_STATE', 'VALIDATION_REQUIRED_INPUT']));
    expect(op('exportsDownloadFile')['x-errors']).toEqual(expect.arrayContaining(['CONFLICT_STATE', 'FORBIDDEN_STALE_PERMISSION']));
    expect(op('outputsGetDdl')['x-errors']).not.toContain('CONFLICT_GATE_BLOCKED');
    const blocked = op('outputsDownloadDdl').responses['409']!.content!['application/json']!.examples!.CONFLICT_GATE_BLOCKED!.value as { detail: { block: number } };
    expect(blocked.detail.block).toBeGreaterThan(0);
  });

  it('[OUT-R02][TP2701-08] 값 목록 — preset · scope · basis · 게이트 수준 · 규칙 id · 산출물 종류 · 상태 enum이 domain 상수와 같다', () => {
    const q = (id: string, name: string) => op(id).parameters!.find((p) => p.name === name)!.schema!.enum;
    expect(q('outputsGetDdl', 'preset')).toEqual([...DDL_PRESETS]);
    expect(q('outputsGetDdl', 'scope')).toEqual([...DDL_SCOPES]);
    expect(q('outputsGetDdl', 'basis')).toEqual([...DDL_BASIS_KINDS]);
    expect(q('outputsGetCompliance', 'basis')).toEqual([...DDL_BASIS_KINDS]);
    expect(S.DdlPreset!.enum).toEqual([...DDL_PRESETS]);
    expect(S.DdlScope!.enum).toEqual([...DDL_SCOPES]);
    expect(S.DdlBasisKind!.enum).toEqual([...DDL_BASIS_KINDS]);
    // [TP2701-08] 요청은 기준 전체를 받고, 내려받기 가능 여부(DDL_DOWNLOADABLE_BASIS 밖 = 409 CONFLICT_STATE)는 업무 검사에서
    expect(S.DdlDownloadRequest!.properties!.basis!.enum).toEqual([...DDL_BASIS_KINDS]);
    expect(S.ExportCreate!.properties!.basis!.enum).toEqual([...DDL_BASIS_KINDS]);
    expect(DDL_DOWNLOADABLE_BASIS).toEqual(['confirmed', 'review']);
    expect(S.GateBFinding!.properties!.lvl!.enum).toEqual([...GATE_B_LEVELS]);
    expect(S.GateBFinding!.properties!.id!.enum).toEqual(GATE_B_RULES.map((r) => r.id));
    expect(S.ExportKind!.enum).toEqual([...EXPORT_KINDS]);
    expect(S.ExportStatus!.enum).toEqual([...EXPORT_STATUSES]);
    for (const k of S.ExportCreate!.properties!.kind!.enum!) expect(EXPORT_KINDS as readonly unknown[]).toContain(k);
  });

  it('[OUT-R02] 내려받기 — 본문에 expectedHash 필수 · 200은 application/sql + Content-Disposition · X-Export-Id, 산출물 만들기는 Idempotency-Key', () => {
    expect(S.DdlDownloadRequest!.required).toEqual(expect.arrayContaining(['preset', 'scope', 'expectedHash']));
    const ok = op('outputsDownloadDdl').responses['200'] as unknown as { headers: Record<string, unknown>; content: Record<string, unknown> };
    expect(Object.keys(ok.content)).toEqual(['application/sql; charset=utf-8']);
    expect(Object.keys(ok.headers).sort()).toEqual(['Content-Disposition', 'X-Export-Id']);
    expect((op('exportsCreate').parameters ?? []).map((p) => p.$ref)).toContain('#/components/parameters/IdempotencyKey');
    expect(op('outputsDownloadDdl').description).toMatch(/CONFLICT_GATE_BLOCKED/);
  });

  it('[OUT-R02] 모든 예시(요청 · 응답)가 자기 스키마에 맞고 오류 예시 code가 그 상태와 맞는다', () => {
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
    expect(n).toBeGreaterThan(40);
    for (const o of ops) {
      const ok = Object.entries(o.responses).find(([st]) => st.startsWith('2'))![1];
      const m = ok.content?.['application/json'];
      if (o.operationId === 'outputsDownloadDdl' || o.operationId === 'exportsDownloadFile') continue;
      expect(m?.example ?? m?.examples, o.operationId).toBeDefined();
    }
  });

  it('[OUT-R02] 조각이 계약 검사(api:check 규칙 C1 ~ C13)를 통과한다', async () => {
    const out: string[] = [];
    const l = vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const e = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const code = await checkMain([FRAGMENT], { openOperationsFile: EMPTY_OPEN });
    l.mockRestore();
    e.mockRestore();
    expect(out.join('\n')).toContain('계약 검사 통과 — operation 8개');
    expect(code).toBe(0);
  });
});
