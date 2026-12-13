import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { SYSTEM_CODE_RE, TEST_ACCOUNTS } from '@neodb/domain';
import { actorOf, denyCodeOf, lookupDenyCode, matrixCtx, visibleSystems, type PermId } from '@neodb/rules';
import { main as checkMain } from '../src/cli/check.js';
import { DEFAULT_INPUT, PACKAGE_ROOT } from '../src/cli/shared.js';

/**
 * T-P2-401 catalog 계약 조각(contract/fragments/catalog.openapi.json) — 05 §1 조각 규칙 · 권한 영향 표.
 * 조각에는 공개 · 세션 전용 operation이 없어 빈 허용 목록(test/fixtures/empty.open-operations.json)으로 검사한다
 * (저장소 허용 목록은 auth 등 실제 문서 operation을 담고 있어 조각만으로는 ‘목록에 있는데 문서에 없음’이 된다 — §3 C10).
 */
const FRAGMENT = resolve(PACKAGE_ROOT, 'contract/fragments/catalog.openapi.json');
const EMPTY_OPEN = resolve(PACKAGE_ROOT, 'test/fixtures/empty.open-operations.json');
type Resp = { $ref?: string; description?: string; content?: Record<string, { example?: { code?: string }; examples?: Record<string, { value?: { code?: string; field?: string } }> }> };
type Op = { operationId: string; summary?: string; description?: string; 'x-perm': unknown; 'x-errors': string[]; parameters?: Array<{ $ref?: string }>; requestBody?: unknown; responses: Record<string, Resp> };
const doc = JSON.parse(readFileSync(FRAGMENT, 'utf8')) as {
  paths: Record<string, Record<string, Op>>;
  components: { schemas: Record<string, { properties?: Record<string, { pattern?: string }>; additionalProperties?: unknown; required?: string[] }>; parameters: Record<string, { schema?: { pattern?: string } }> };
};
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
      'GET /api/v1/areas/{areaId}/modeler-candidates areasListModelerCandidates "area.info"',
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

  it('[TP2401-01][ST-R02] 시스템 코드 형식 — 경로 · 등록 본문 pattern이 도메인 SYSTEM_CODE_RE와 같고 목업(영문 대문자로 시작, 대문자 · 숫자 2 ~ 10자, 밑줄 없음)을 따른다', () => {
    expect(SYSTEM_CODE_RE.source).toBe('^[A-Z][A-Z0-9]{1,9}$');
    const patterns = [doc.components.parameters.SystemCode.schema?.pattern, doc.components.schemas.SystemCreate.properties?.code.pattern];
    for (const p of patterns) {
      expect(p).toBe(SYSTEM_CODE_RE.source);
      const re = new RegExp(p as string);
      for (const ok of ['ERP', 'A1', 'RQMS', 'ABCDEFGHIJ']) expect(re.test(ok)).toBe(true);
      for (const bad of ['A_B', 'ABCDEFGHIJK', 'A', '1AB', 'erp', 'ERP-1']) expect(re.test(bad)).toBe(false);
    }
  });

  it('[TP2401-01][ST-R02] 시스템 등록 · 수정 — 코드 중복 · 활성 시스템 이름 중복 · 다른 시스템 코드와 같은 이름을 409 CONFLICT_DUPLICATE로 돌려준다(수정 PATCH 포함)', () => {
    const codes409 = (id: string) => {
      const c = op(id).responses['409']?.content?.['application/json'];
      return { ex: Object.values(c?.examples ?? {}).map((e) => e.value), one: c?.example };
    };
    for (const id of ['catalogCreateSystem', 'catalogUpdateSystem']) {
      expect(op(id)['x-errors']).toContain('CONFLICT_DUPLICATE');
      const dup = codes409(id).ex.filter((v) => v?.code === 'CONFLICT_DUPLICATE');
      expect(dup.map((v) => v?.field).sort()).toEqual(id === 'catalogCreateSystem' ? ['code', 'name', 'name'] : ['name', 'name']);
      expect(op(id).description).toMatch(/활성 시스템.*이름.*409 CONFLICT_DUPLICATE/);
      expect(op(id).description).toMatch(/다른 시스템의 코드와 같은 이름.*409 CONFLICT_DUPLICATE/);
    }
    expect(codes409('catalogUpdateSystem').ex.map((v) => v?.code)).toContain('CONFLICT_STALE_REVISION');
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
    expect(out.join('\n')).toContain('계약 검사 통과 — operation 12개');
    expect(code).toBe(0);
  });

  it('[ST-R02] 실제 문서(apps/api — T-P2-404 구현)에 조각의 operation이 모두 있고 모양이 같다(operationId · x-perm · 구성 요소 스키마, ApiError는 실제 문서 것) · 실제 문서가 계약 검사를 통과한다', async () => {
    type D = { paths: Record<string, Record<string, { operationId?: string; 'x-perm'?: string }>>; components: Record<string, Record<string, unknown>> };
    const real = JSON.parse(readFileSync(DEFAULT_INPUT, 'utf8')) as D;
    const frag = JSON.parse(readFileSync(FRAGMENT, 'utf8')) as D;
    // 조각에만 있는 operation(BE 구현 전 — T-P2-G6F20 담당 모델러 후보 F-737)과 그것만 쓰는 스키마. 구현해 문서에 실리면 ‘아직 없다’ 단언이 깨진다 — 그때 목록에서 뺀다
    const PENDING_OPS: string[] = []; // T-P2-G6F23 — areasListModelerCandidates 구현(F-737)
    // ScopeDeniedDetail — T-P4-001(F-1260 · D-123 ⑤) 계약, 002(BE)가 앱 문서로 옮겼다(F-1345) — 이제 아래에서 조각과 같은 모양인지 비교한다
    const PENDING_SCHEMAS: string[] = [];
    // T-P4-101(F-322)이 앞섰던 SystemUpdate.why · finalModel.description은 102(BE)가 앱 문서로 옮겨 목록에서 뺐다 — 이제 조각 그대로 정확히 비교한다.
    // T-P4-102(D-133 ①) — org 조각 PendingAdminRequest(x-adds-to catalog System)는 앱 문서 System에 선택 칸 adminRequest로 더해진다: 조각 System에 그 칸만 합쳐 toEqual로 비교한다
    const org = JSON.parse(readFileSync(FRAGMENT.replace('catalog.openapi.json', 'org.openapi.json'), 'utf8')) as D;
    const pending = (org.components.schemas as Record<string, { 'x-adds-to'?: string[] }>).PendingAdminRequest!;
    expect(pending['x-adds-to']).toContain('catalog.openapi.json#/components/schemas/System');
    const AHEAD: Record<string, (s: Record<string, unknown>) => Record<string, unknown>> = {
      System: (s) => {
        const c = structuredClone(s) as { properties: Record<string, unknown> };
        expect(c.properties.adminRequest, 'System.adminRequest — 조각에는 없다(org x-adds-to)').toBeUndefined();
        c.properties.adminRequest = { $ref: '#/components/schemas/PendingAdminRequest' };
        return c as unknown as Record<string, unknown>;
      },
    };
    for (const [path, item] of Object.entries(frag.paths)) {
      for (const [method, o] of Object.entries(item)) {
        const got = real.paths[path]?.[method];
        if (PENDING_OPS.includes(String(o.operationId))) {
          expect(got, `${method} ${path} — 아직 문서에 없다`).toBeUndefined();
          continue;
        }
        expect(got, `${method} ${path}`).toBeDefined();
        expect(got!.operationId).toBe(o.operationId);
        expect(got!['x-perm']).toBe(o['x-perm']);
      }
    }
    for (const n of PENDING_SCHEMAS) expect(real.components.schemas?.[n], `${n} — 아직 문서에 없다`).toBeUndefined();
    for (const [n, s] of Object.entries(frag.components.schemas ?? {})) if (n !== 'ApiError' && !PENDING_SCHEMAS.includes(n)) expect(real.components.schemas?.[n], n).toEqual(AHEAD[n] ? AHEAD[n](s as Record<string, unknown>) : s);
    const out: string[] = [];
    const l = vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const e = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const code = await checkMain([DEFAULT_INPUT]);
    l.mockRestore();
    e.mockRestore();
    expect(out.join(' ')).toContain('계약 검사 통과');
    expect(code).toBe(0);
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
    ops: ['catalogGetSystem', 'areasList', 'areasGet', 'typesGetSystemMap', 'catalogPreviewNaming'], perm: 'model.view', system: 'RQMS',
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

/** 직접 조회 operation — 대상 시스템(또는 영역)을 주소로 연다 */
const LOOKUP_OPS = ['catalogGetSystem', 'areasList', 'areasGet', 'typesGetSystemMap', 'catalogPreviewNaming'];

describe('[TP2401-02] model.view — 목록(걸러짐)과 직접 조회(403 · 404)를 따로 판정한다(15-rbac model.view · 29-rbac-r2 R-11 · §13.2)', () => {
  const actors = TEST_ACCOUNTS.map((a) => actorOf(a));
  const ctx = matrixCtx(actors);
  const all = (v: Want | 'NOT_FOUND') => Object.fromEntries(TEST_ACCOUNTS.map((a) => [a.id, v]));

  it('[TP2401-02][RP-R01] 시스템 목록 — 범위 밖 시스템은 403이 아니라 목록에서 빠진다(외주 모델러 · 감리도 목록 요청은 허용)', () => {
    expect(op('catalogListSystems')['x-perm']).toBe('model.view');
    const listCode = Object.fromEntries(actors.map((u) => [u.id, denyCodeOf(ctx, u, 'model.view')]));
    expect(listCode).toEqual({ ...all(null), texp: F, tstop: F });
    const seen = Object.fromEntries(actors.map((u) => [u.id, visibleSystems(ctx, u, 'model.view', ['ERP', 'RQMS'])]));
    expect(seen).toEqual({
      tadm: ['ERP', 'RQMS'], tda: ['ERP', 'RQMS'], tda2: ['ERP', 'RQMS'], tmod: ['ERP'], tmodin: ['ERP', 'RQMS'], town: ['ERP', 'RQMS'], town2: ['ERP', 'RQMS'],
      taud: ['ERP'], tview: ['ERP', 'RQMS'], texp: [], tdatmp: ['ERP', 'RQMS'], tstop: [], tmulti: ['ERP', 'RQMS'], tbiz: ['ERP', 'RQMS'],
    });
  });

  it('[TP2401-02][RP-R01] 직접 조회 — 담당 밖 시스템은 403 FORBIDDEN_SCOPE, 없는 코드(NOPE)는 담당 시스템 범위 계정에겐 범위 밖이라 403 FORBIDDEN_SCOPE · 기관 전체 범위 계정은 404', () => {
    const outScope = Object.fromEntries(actors.map((u) => [u.id, lookupDenyCode(ctx, u, 'model.view', { system: 'RQMS' }, true)]));
    expect(outScope).toEqual({ ...all(null), tmod: S, taud: S, texp: F, tstop: F });
    const missing = Object.fromEntries(actors.map((u) => [u.id, lookupDenyCode(ctx, u, 'model.view', { system: 'NOPE' }, false)]));
    expect(missing).toEqual({ ...all('NOT_FOUND'), tmod: S, taud: S, texp: F, tstop: F });
    const own = Object.fromEntries(actors.map((u) => [u.id, lookupDenyCode(ctx, u, 'model.view', { system: 'ERP' }, true)]));
    expect(own).toEqual({ ...all(null), texp: F, tstop: F });
  });

  it('[TP2401-R01] 직접 조회 판정 순서 — ① 역할 · 상태 403 FORBIDDEN → ② 범위 밖 코드는 존재와 상관없이 403 FORBIDDEN_SCOPE → ③ 범위 안인데 없으면 404', () => {
    // 담당 코드(ERP)인데 없음(삭제됨) → 담당 시스템 범위 계정도 404 NOT_FOUND — 범위 안 대상의 존재는 이미 볼 수 있는 정보
    const ownMissing = Object.fromEntries(actors.map((u) => [u.id, lookupDenyCode(ctx, u, 'model.view', { system: 'ERP' }, false)]));
    expect(ownMissing).toEqual({ ...all('NOT_FOUND'), texp: F, tstop: F });
    // 담당 밖 코드(RQMS)인데 없음 → 담당 시스템 범위 계정은 403 FORBIDDEN_SCOPE(존재를 알리지 않음)
    const outMissing = Object.fromEntries(actors.map((u) => [u.id, lookupDenyCode(ctx, u, 'model.view', { system: 'RQMS' }, false)]));
    expect(outMissing).toEqual({ ...all('NOT_FOUND'), tmod: S, taud: S, texp: F, tstop: F });
  });

  it('[TP2401-02] 계약 — 목록은 FORBIDDEN_SCOPE · NOT_FOUND가 없고 “걸러진다”를 적는다, 직접 조회 operation은 403 · 404 선택 조건을 적는다', () => {
    const list = op('catalogListSystems');
    expect(list['x-errors']).not.toContain('FORBIDDEN_SCOPE');
    expect(list['x-errors']).not.toContain('NOT_FOUND');
    expect(list.description).toMatch(/조회 범위 밖 시스템은 목록에서 빠진다.*403이 아니다/);
    expect(list.responses['403'].description).toMatch(/범위 밖 시스템은 403이 아니라 목록에서 빠진다/);
    for (const id of LOOKUP_OPS) {
      const o = op(id);
      expect(o['x-errors']).toEqual(expect.arrayContaining(['FORBIDDEN', 'FORBIDDEN_SCOPE', 'NOT_FOUND']));
      expect(o.description, id).toContain('① 역할 없음 · 중지 · 기한은 403 FORBIDDEN → ② 대상 코드가 계정 조회 범위 밖이면 존재 여부와 상관없이 403 FORBIDDEN_SCOPE(존재를 알리지 않음) → ③ 범위 안(기관 전체 범위 또는 담당 코드)인데 없으면 404 NOT_FOUND');
      expect(o.description, id).not.toMatch(/기관 전체 범위 계정만/);
      expect(o.responses['403'].description, id).toMatch(/조회 범위 밖이면 존재 여부와 상관없이 403 FORBIDDEN_SCOPE/);
      expect(o.responses['404'].description, id).toContain('범위 안(기관 전체 범위 또는 담당 코드)인데 없으면 404 NOT_FOUND');
      expect(o.responses['404'].description, id).not.toMatch(/기관 전체 범위 계정만/);
    }
  });
});
