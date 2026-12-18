import { createHash, createHmac, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { schema } from '@neodb/db';
import { defaultCheckPolicy, erdRenderSigningInput, formatErdRenderToken } from '@neodb/domain';
import { SCHEMA_VER } from '@neodb/model-doc';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { PW, addUser, appUrl, startApi, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// F-1785(TP6205-04) — F-1747 렌더 입력 크기 초과의 실제 라우트 흐름: GET /exports/{id}/render-input 가 직렬화 크기 상한을 넘으면
// 500 SERVER_INTERNAL(detail.reason response_too_large) · 토큰은 이미 소비돼 같은 토큰 재요청은 409 consumed.
// 실제 상한(JSON_MAX_BYTES 64MiB)만큼의 모델을 만들면 시험 메모리가 수백 MB라, 라우트가 쓰는 maybeGzipJson의 상한 인자만 시험용으로 낮춘다
// (판정 · 응답 · 토큰 소비는 실제 코드 — 라우트 · 서비스 · json-gzip.ts 그대로).
const LIMIT = 256 * 1024;
const seen = { limits: [] as number[] };
vi.mock('../../src/common/json-gzip.js', async (orig) => {
  const real = await orig<typeof import('../../src/common/json-gzip.js')>();
  return {
    ...real,
    maybeGzipJson: (...a: Parameters<typeof real.maybeGzipJson>) => {
      seen.limits.push(LIMIT);
      return real.maybeGzipJson(a[0], a[1], a[2], LIMIT);
    },
  };
});

const CHECK_VER = defaultCheckPolicy().ver;
const X = schema.outputExports, US = schema.userSystems, MV = schema.modelVersions, SNAP = schema.snapshots;
const SECRET = 'erd-render-secret-for-integration-0123456789';
const attr = (id: string, phys: string, pk = false) => ({ id, name: phys.replace(/_/g, ''), phys, type: 'V', len: 10, scale: null, pk, nn: pk, dom: null, desc: '', imp: null });
const ent = (id: string, phys: string, attrs: unknown[]) => ({ id, name: `${phys}표`, phys, desc: '', ref: null, imp: null, attrs });
const body = (entities: unknown[]) => ({ schemaVer: SCHEMA_VER, meta: {}, entities, relations: [], views: [{ id: 'v1', name: '전체', imp: null, pos: [] }], memos: [] });

describe('통합: 렌더 입력 크기 초과 → 같은 토큰 409 consumed(F-1785 · F-1747)', () => {
  let pg: TestPg;
  let api: TestApi;
  let files: string;
  const ck: Record<string, string> = {};
  const A: Record<string, string> = {};

  async function req(method: 'GET' | 'POST', url: string, o: { who?: string; body?: unknown; idem?: string } = {}) {
    const res = await api.app.inject({ method, url: `/api/v1${url}`, headers: o.idem ? { 'idempotency-key': o.idem } : {}, ...(o.body !== undefined ? { payload: o.body as object } : {}), ...(o.who ? { cookies: { neodb_sid: ck[o.who]! } } : {}) });
    let b: Record<string, unknown> = {};
    try { b = res.json(); } catch { b = {}; }
    return { status: res.statusCode, body: b };
  }
  const sign = (c: { exportId: string; nonce: string; exp: number }) => formatErdRenderToken(c, createHmac('sha256', SECRET).update(erdRenderSigningInput(c)).digest('base64url'));
  /** worker가 렌더를 시작한 상태(running + 일회 nonce)로 만들고 그 토큰을 돌려준다 */
  const arm = async (id: string) => {
    const nonce = randomUUID().replace(/-/g, '').slice(0, 22);
    await pg.owner.pool.query("update outputs.exports set status = 'running', render_nonce = $2 where id = $1", [id, nonce]);
    return sign({ exportId: id, nonce, exp: Math.floor(Date.now() / 1000) + 60 });
  };
  const renderInput = (id: string, rt: string) => api.app.inject({ method: 'GET', url: `/api/v1/exports/${id}/render-input?rt=${encodeURIComponent(rt)}`, headers: { 'accept-encoding': 'gzip' } });
  const erdExport = async (areaId: string) => {
    const c = await req('POST', `/areas/${areaId}/exports`, { who: 'tmod', body: { kind: 'erd', format: 'svg' }, idem: `big-${randomUUID()}` });
    expect(c.status, JSON.stringify(c.body)).toBe(202);
    return c.body.id as string;
  };

  beforeAll(async () => {
    files = fs.mkdtempSync(path.join(os.tmpdir(), 'neodb-out-big-'));
    process.env.FILES_DIR = files;
    process.env.ERD_RENDER_SECRET = SECRET;
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg));
    await addUser(pg.db, { id: 'tadm', roles: ['admin'] });
    await addUser(pg.db, { id: 'tmod', roles: ['modeler'] });
    await pg.db.insert(US).values({ userId: 'tadm', systemCode: '전체' });
    await pg.db.insert(US).values({ userId: 'tmod', systemCode: 'ERP' });
    for (const id of ['tadm', 'tmod']) { const r = await api.login(id, PW); expect(r.status).toBe(200); ck[id] = r.cookie!; }
    const s = await req('POST', '/systems', { who: 'tadm', body: { code: 'ERP', name: 'ERP 시스템', dbms: 'Oracle', dbmsVersion: '19c', schema: 'ERP' }, idem: 's-ERP' });
    expect(s.status, JSON.stringify(s.body)).toBe(201);
    const confirmed = async (name: string, b: unknown) => {
      const r = await req('POST', '/systems/ERP/areas', { who: 'tadm', body: { name }, idem: `a-${randomUUID()}` });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      const id = r.body.id as string;
      const hash = createHash('sha256').update(randomUUID()).digest('hex');
      const [x] = await pg.owner.db.insert(SNAP).values({ areaId: id, ver: 1, hash, body: b as Record<string, unknown>, seq: 0, namingTemplateId: 'default', namingTemplateVer: 1, checkVer: CHECK_VER, by: 'tmod', baseVer: null, baseHash: null }).returning();
      await pg.owner.db.insert(MV).values({ areaId: id, ver: 1, state: 'edit' }).onConflictDoNothing();
      await pg.owner.db.update(MV).set({ state: 'confirmed', snapshotId: x!.id }).where(and(eq(MV.areaId, id), eq(MV.ver, 1)));
      return id;
    };
    // 상한(256KiB) 아래 작은 모델 · 넘는 대형 모델(엔터티 600 · 속성 20 — 직렬화 약 2MB)
    A.small = await confirmed('작은', body([ent('e1', 'EMP', [attr('a1', 'EMP_NO', true)])]));
    A.big = await confirmed('대형', body(Array.from({ length: 600 }, (_, e) => ent(`g${e}`, `TB_BIG_${e}`, Array.from({ length: 20 }, (_, a) => attr(`g${e}a${a}`, `COL_${a}`, a === 0))))));
  }, 300_000);
  afterAll(async () => {
    await api?.close(); await pg?.stop();
    if (files) fs.rmSync(files, { recursive: true, force: true });
  });

  it('[F-1785][F-1747] 상한 아래는 200(같은 라우트 · 같은 상한) — 시험 상한이 라우트에 걸린다', async () => {
    const id = await erdExport(A.small!);
    const r = await renderInput(id, await arm(id));
    expect(r.statusCode).toBe(200);
    expect((r.json() as { exportId: string }).exportId).toBe(id);
    expect(seen.limits.at(-1)).toBe(LIMIT);
  });

  it('[F-1785][F-1747] 실제 라우트 크기 초과 → 500 response_too_large(본문 없음) · 같은 토큰 재요청 409 consumed · 새 토큰도 다시 넘음', async () => {
    const id = await erdExport(A.big!);
    const rt = await arm(id);
    const over = await renderInput(id, rt);
    expect(over.statusCode).toBe(500);
    expect(over.headers['content-encoding']).toBeUndefined();
    const ob = over.json() as { code: string; detail: { reason: string; bytes: number; maxBytes: number }; model?: unknown };
    expect([ob.code, ob.detail.reason, ob.detail.maxBytes]).toEqual(['SERVER_INTERNAL', 'response_too_large', LIMIT]);
    expect(ob.detail.bytes).toBeGreaterThan(LIMIT);
    // 모델 본문은 실리지 않는다
    expect(ob.model).toBeUndefined();
    expect(over.body).not.toContain('TB_BIG_0');
    // 토큰은 초과 판정 전에 소비됐다 — 같은 토큰 재요청은 409 consumed(인쇄 화면 · worker가 다시 불러도 같은 사본을 받지 못한다)
    const again = await renderInput(id, rt);
    expect([again.statusCode, again.json().code, again.json().detail]).toEqual([409, 'CONFLICT_STATE', { reason: 'consumed' }]);
    const [row] = await pg.db.select({ nonce: X.renderNonce, status: X.status }).from(X).where(eq(X.id, id));
    expect(row).toEqual({ nonce: null, status: 'running' });
    // 같은 사본이면 새 토큰으로 다시 해도 넘는다(F-1747 — 산출물은 실패로 끝난다)
    const retry = await renderInput(id, await arm(id));
    expect([retry.statusCode, (retry.json() as { detail: { reason: string } }).detail.reason]).toEqual([500, 'response_too_large']);
  });
});
