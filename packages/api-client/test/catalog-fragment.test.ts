import { describe, expect, it, vi } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { TEST_ACCOUNTS } from '@neodb/domain';
import { actorOf, denyCodeOf, matrixCtx, type PermId } from '@neodb/rules';
import { main as checkMain } from '../src/cli/check.js';
import { DEFAULT_INPUT, PACKAGE_ROOT } from '../src/cli/shared.js';

/**
 * T-P2-401 catalog 계약 조각(contract/fragments/catalog.openapi.json) — 05 §1 조각 규칙 · 권한 영향 표.
 * 조각에는 공개 · 세션 전용 operation이 없어 빈 허용 목록(test/fixtures/empty.open-operations.json)으로 검사한다
 * (저장소 허용 목록은 auth 등 실제 문서 operation을 담고 있어 조각만으로는 ‘목록에 있는데 문서에 없음’이 된다 — §3 C10).
 */
const FRAGMENT = resolve(PACKAGE_ROOT, 'contract/fragments/catalog.openapi.json');
const EMPTY_OPEN = resolve(PACKAGE_ROOT, 'test/fixtures/empty.open-operations.json');
type Op = { operationId: string; 'x-perm': unknown; 'x-errors': string[]; parameters?: Array<{ $ref?: string }>; requestBody?: unknown };
const doc = JSON.parse(readFileSync(FRAGMENT, 'utf8')) as { paths: Record<string, Record<string, Op>>; components: { schemas: Record<string, { properties?: Record<string, unknown>; additionalProperties?: unknown; required?: string[] }> } };
const ops = Object.entries(doc.paths).flatMap(([path, item]) => Object.entries(item).map(([method, op]) => ({ ...op, method: method.toUpperCase(), path })));
const op = (id: string) => {
  const o = ops.find((x) => x.operationId === id);
  if (!o) throw new Error(`operation 없음: ${id}`);
  return o;
};

describe('catalog 계약 조각 — operation · x-perm · x-errors', () => {
  it('[RP-R01][ST-R02] operation 목록(경로 · 메서드 · operationId · x-perm)이 계약과 같다 — area.manage operation 없음', () => {
    expect(ops.map((o) => `${o.method} ${o.path} ${o.operationId} ${JSON.stringify(o['x-perm'])}`).sort()).toEqual([
      'GET /api/v1/areas/{areaId} areasGet "model.view"',
      'GET /api/v1/systems catalogListSystems "model.view"',
      'GET /api/v1/systems/{code} catalogGetSystem "model.view"',
      'GET /api/v1/systems/{code}/areas areasList "model.view"',
      'GET /api/v1/systems/{code}/type-map typesGetSystemMap "model.view"',
      'PATCH /api/v1/areas/{areaId} areasUpdateInfo "area.info"',
      'PATCH /api/v1/systems/{code} catalogUpdateSystem "settings"',
      'POST /api/v1/systems catalogCreateSystem "settings"',
      'POST /api/v1/systems/{code}/areas areasCreate "area.create"',
      'POST /api/v1/systems/{code}/naming-preview catalogPreviewNaming "model.view"',
      'PUT /api/v1/systems/{code}/type-map typesUpdateSystemMap "type.map"',
    ]);
    expect(ops.some((o) => o['x-perm'] === 'area.manage')).toBe(false);
  });

  it('[ST-R02] 오류 코드 — 등록 중복 409 · 영역 이름 중복 409 · rev 어긋남 409 · 범위 밖 403 FORBIDDEN_SCOPE', () => {
    expect(op('catalogCreateSystem')['x-errors']).toEqual(expect.arrayContaining(['FORBIDDEN', 'CONFLICT_DUPLICATE', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_REQUIRED_SELECT']));
    expect(op('catalogUpdateSystem')['x-errors']).toEqual(expect.arrayContaining(['VALIDATION_FORMAT', 'CONFLICT_STALE_REVISION', 'NOT_FOUND']));
    expect(op('catalogGetSystem')['x-errors']).toEqual(expect.arrayContaining(['FORBIDDEN_SCOPE', 'NOT_FOUND']));
    expect(op('areasCreate')['x-errors']).toEqual(expect.arrayContaining(['FORBIDDEN', 'FORBIDDEN_SCOPE', 'CONFLICT_DUPLICATE']));
    expect(op('areasUpdateInfo')['x-errors']).toEqual(expect.arrayContaining(['CONFLICT_STALE_REVISION', 'CONFLICT_DUPLICATE', 'FORBIDDEN_SCOPE']));
    expect(op('typesUpdateSystemMap')['x-errors']).toEqual(expect.arrayContaining(['FORBIDDEN_SCOPE', 'CONFLICT_STALE_REVISION', 'VALIDATION_FORMAT']));
    expect(op('catalogPreviewNaming')['x-errors']).not.toContain('CONFLICT_STALE_REVISION');
  });

  it('[ST-R02] 바꾸는 요청은 If-Match, 새로 만드는 POST는 Idempotency-Key — 미리보기는 저장 없음(둘 다 없음)', () => {
    const refs = (id: string) => (op(id).parameters ?? []).map((p) => p.$ref);
    for (const id of ['catalogUpdateSystem', 'areasUpdateInfo', 'typesUpdateSystemMap']) expect(refs(id)).toContain('#/components/parameters/IfMatch');
    for (const id of ['catalogCreateSystem', 'areasCreate']) expect(refs(id)).toContain('#/components/parameters/IdempotencyKey');
    expect(refs('catalogPreviewNaming')).not.toContain('#/components/parameters/IdempotencyKey');
  });

  it('[ST-R02] 시스템 정보 수정 본문에 dbms 칸이 없다(추가 칸 거부 → dbms가 오면 400) · 등록 본문은 dbms 필수', () => {
    const upd = doc.components.schemas.SystemUpdate;
    expect(Object.keys(upd.properties ?? {})).not.toContain('dbms');
    expect(upd.additionalProperties).toBe(false);
    expect(doc.components.schemas.SystemCreate.required).toEqual(expect.arrayContaining(['code', 'name', 'dbms', 'schema']));
  });

  it('[ST-R02] 조각이 계약 검사(api:check 규칙 C1 ~ C13)를 통과한다', async () => {
    const out: string[] = [];
    const l = vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const e = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const code = await checkMain([FRAGMENT], { openOperationsFile: EMPTY_OPEN });
    l.mockRestore();
    e.mockRestore();
    expect(out.join('\n')).toContain('계약 검사 통과 — operation 11개');
    expect(code).toBe(0);
  });

  it('[ST-R02] 실제 문서(apps/api)에 합치면 저장소 허용 목록으로도 계약 검사를 통과한다 — 경로 · 구성 요소 이름이 겹치지 않음(ApiError는 실제 문서 것)', async () => {
    type D = { paths: Record<string, unknown>; components: Record<string, Record<string, unknown>> };
    const real = JSON.parse(readFileSync(DEFAULT_INPUT, 'utf8')) as D;
    const frag = JSON.parse(readFileSync(FRAGMENT, 'utf8')) as D;
    expect(Object.keys(frag.paths).filter((p) => p in real.paths)).toEqual([]);
    const merged: D = { ...real, paths: { ...real.paths, ...frag.paths }, components: { ...real.components } };
    for (const [k, group] of Object.entries(frag.components)) {
      const have = real.components[k] ?? {};
      expect(Object.keys(group).filter((n) => n in have && n !== 'ApiError')).toEqual([]);
      merged.components[k] = { ...group, ...have };
    }
    const dir = mkdtempSync(join(tmpdir(), 'neodb-catalog-merge-'));
    try {
      const file = join(dir, 'merged.openapi.json');
      writeFileSync(file, JSON.stringify(merged));
      const out: string[] = [];
      const l = vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
      const e = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
      const code = await checkMain([file]);
      l.mockRestore();
      e.mockRestore();
      expect(out.join(' ')).toContain('계약 검사 통과');
      expect(code).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

/** 권한 영향 표 — 계정 → 기대(null = 허용, 그 밖 = 403 코드). 대상 시스템은 tda · tmod 담당인 ERP, 조회 범위는 RQMS */
type Want = null | 'FORBIDDEN' | 'FORBIDDEN_SCOPE';
const F = 'FORBIDDEN' as const;
const S = 'FORBIDDEN_SCOPE' as const;
const TABLE: Array<{ ops: string[]; perm: PermId; system?: string; want: Record<string, Want> }> = [
  {
    ops: ['catalogCreateSystem', 'catalogUpdateSystem'], perm: 'settings',
    want: { tadm: null, tda: F, tda2: F, tmod: F, tmodin: F, town: F, town2: F, taud: F, tview: F, texp: F, tdatmp: F, tstop: F, tmulti: F, tbiz: F },
  },
  {
    ops: ['areasCreate'], perm: 'area.create', system: 'ERP',
    want: { tadm: null, tda: null, tda2: S, tmod: null, tmodin: null, town: F, town2: F, taud: F, tview: F, texp: F, tdatmp: null, tstop: F, tmulti: null, tbiz: F },
  },
  {
    ops: ['areasUpdateInfo'], perm: 'area.info', system: 'ERP',
    want: { tadm: null, tda: F, tda2: F, tmod: null, tmodin: null, town: F, town2: F, taud: F, tview: F, texp: F, tdatmp: F, tstop: F, tmulti: null, tbiz: F },
  },
  {
    ops: ['typesUpdateSystemMap'], perm: 'type.map', system: 'ERP',
    want: { tadm: F, tda: null, tda2: S, tmod: F, tmodin: F, town: F, town2: F, taud: F, tview: F, texp: F, tdatmp: null, tstop: F, tmulti: null, tbiz: F },
  },
  {
    ops: ['catalogListSystems', 'catalogGetSystem', 'areasList', 'areasGet', 'typesGetSystemMap', 'catalogPreviewNaming'], perm: 'model.view', system: 'RQMS',
    want: { tadm: null, tda: null, tda2: null, tmod: S, tmodin: null, town: null, town2: null, taud: S, tview: null, texp: F, tdatmp: null, tstop: F, tmulti: null, tbiz: null },
  },
];

describe('권한 영향 — x-perm × canUser(시험 계정 전체)', () => {
  const actors = TEST_ACCOUNTS.map((a) => actorOf(a));
  const ctx = matrixCtx(actors);
  for (const row of TABLE) {
    it(`[RP-R01][ST-R02] ${row.perm}${row.system ? ` · ${row.system}` : ''} — ${row.ops.join(' · ')}`, () => {
      for (const id of row.ops) expect(op(id)['x-perm']).toBe(row.perm);
      expect(Object.keys(row.want).sort()).toEqual(TEST_ACCOUNTS.map((a) => a.id).sort());
      const got = Object.fromEntries(actors.map((u) => [u.id, denyCodeOf(ctx, u, row.perm, row.system ? { system: row.system } : undefined)]));
      expect(got).toEqual(row.want);
    });
  }
});
