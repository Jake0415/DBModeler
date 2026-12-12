import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { schema } from '@neodb/db';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { runDictBatch } from '../../../worker/src/jobs/dict-batch.js';
import { PW, addUser, appUrl, startApi, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P4-002 통합 — 일괄 신청 409 DICT_BATCH_CHANGED의 rows 정리(F-1253 · F-1254, T-P3-055 재리뷰 5 신규 05 · 06):
// ① 변경 기록이 정리된 경로(changedSince null)에서는 보이는 행만 — 저장 ID로 가린(못 보게 된 코드의) 비신청 행 번호를 싣지 않는다
// ② 검증 뒤 공개 코드가 개명되면 이름으로는 지금 코드를 못 찾는다 — 볼 수 있는 저장 항목 ID의 변경 기록으로 전후 err · 같은 값 행도 rows에 담는다

type J = Record<string, unknown>;

describe('통합: 일괄 신청 409 rows(T-P4-002 · F-1253 · F-1254)', () => {
  let pg: TestPg;
  let api: TestApi;
  let files: string;
  const ck: Record<string, string> = {};
  const O = () => pg.owner.pool;

  async function req(method: 'GET' | 'POST', url: string, who: string, o: { body?: unknown; ifMatch?: number; idem?: string } = {}) {
    const headers: Record<string, string> = {};
    if (o.ifMatch !== undefined) headers['if-match'] = String(o.ifMatch);
    if (o.idem) headers['idempotency-key'] = o.idem;
    const res = await api.app.inject({ method, url: `/api/v1${url}`, headers, ...(o.body !== undefined ? { payload: o.body as object } : {}), cookies: { neodb_sid: ck[who]! } });
    let body: J = {};
    try { body = res.json(); } catch { body = {}; }
    return { status: res.statusCode, body, raw: res.body };
  }
  async function up(who: string, lines: string[]): Promise<string> {
    const bd = `----neodb${Math.random().toString(16).slice(2)}`;
    const data = Buffer.from(['코드명,코드값,코드값명,순서', ...lines].join('\n') + '\n');
    const payload = Buffer.concat([Buffer.from(`--${bd}\r\nContent-Disposition: form-data; name="kind"\r\n\r\ncode\r\n--${bd}\r\nContent-Disposition: form-data; name="file"; filename="c.csv"\r\nContent-Type: application/octet-stream\r\n\r\n`), data, Buffer.from(`\r\n--${bd}--\r\n`)]);
    const res = await api.app.inject({ method: 'POST', url: '/api/v1/dict-batches', payload, headers: { 'content-type': `multipart/form-data; boundary=${bd}`, 'idempotency-key': `u-${Math.random()}` }, cookies: { neodb_sid: ck[who]! } });
    expect(res.statusCode, res.body).toBe(202);
    const id = (res.json() as J).id as string;
    expect(await runDictBatch({ db: pg.db as never, filesDir: files, sigKey: 'it-sig-key' }, id)).toBe('ready');
    return id;
  }
  const rev = async (id: string) => Number((await pg.db.select({ rev: schema.dictBatches.rev }).from(schema.dictBatches).where(eq(schema.dictBatches.id, id)))[0]!.rev);
  async function submit409(id: string, who: string, change: () => Promise<unknown>): Promise<{ status: number; body: J }> {
    const plan = await req('GET', `/dict-batches/${id}/plan`, who);
    expect(plan.status, plan.raw).toBe(200);
    await change();
    return req('POST', `/dict-batches/${id}/submit`, who, { ifMatch: await rev(id), idem: `s-${id}`, body: { token: plan.body.token, why: '신청', ackWarn: true } });
  }

  beforeAll(async () => {
    files = fs.mkdtempSync(path.join(os.tmpdir(), 'neodb-p4002b-'));
    process.env.FILES_DIR = files;
    process.env.DICT_ROW_SIG_KEY = 'it-sig-key';
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg));
    await O().query("insert into catalog.systems (code, name, dbms, schema_name) values ('RQMS', 'R', 'Oracle', 'RQ') on conflict do nothing");
    await addUser(pg.db, { id: 'tmod', roles: ['modeler'] });
    await addUser(pg.db, { id: 'tout', roles: ['modeler'] });
    await pg.owner.db.update(schema.users).set({ kind: 'out', until: '2099-12-31' }).where(eq(schema.users.id, 'tout'));
    for (const id of ['tmod', 'tout']) ck[id] = (await api.login(id, PW)).cookie!;
    await O().query(`insert into dict.codes (id, src, name, abbr, chosung, own_type, own_length, scope, target_system) values
      ('C-P1', 'org', '공개코드', 'OPEN_CD', '', 'CHAR', 2, 'common', null), ('C-S1', 'org', '전용코드', 'SEC_CD', '', 'CHAR', 2, 'system', 'RQMS'),
      ('C-P2', 'org', '다른공개', 'OTH_CD', '', 'CHAR', 2, 'common', null)`);
    await O().query("insert into dict.code_values (code_id, value, meaning, sort) values ('C-P1', '01', '하나', 1), ('C-S1', '01', '비밀', 1), ('C-P2', '01', '하나', 1)");
  }, 300_000);
  afterAll(async () => { await api?.close(); await pg?.stop(); fs.rmSync(files, { recursive: true, force: true }); delete process.env.FILES_DIR; delete process.env.DICT_ROW_SIG_KEY; });

  it('[F-1254] 검증 뒤 공개 코드가 개명되면 — 전후 err(같은 값) 행도 저장 항목 ID의 변경 기록으로 409 rows에 담긴다', async () => {
    // 1 = 새 값(신청 행) · 2 = 길이 넘침 err(개명 뒤에도 err — 없는 코드)
    const id = await up('tmod', ['공개코드,02,둘,2', '공개코드,ABC,길다,3']);
    const before = (await req('GET', `/dict-batches/${id}/rows`, 'tmod')).body.items as Array<J & { n: number; st: string }>;
    expect(before.map((r) => [r.n, r.st])).toEqual([[1, 'new'], [2, 'err']]);
    const r = await submit409(id, 'tmod', () => O().query("update dict.codes set name = '개명코드' where id = 'C-P1'"));
    expect(r.status, JSON.stringify(r.body)).toBe(409);
    expect(r.body).toMatchObject({ code: 'DICT_BATCH_CHANGED', detail: { what: 'dict' } });
    expect((r.body.detail as { rows: number[] }).rows).toEqual([1, 2]);
  });

  it('[F-1253] 변경 기록이 정리된 경로 — 409 rows는 보이는 행만(저장 ID로 가린 비신청 행 번호는 싣지 않는다)', async () => {
    await O().query("insert into iam.user_systems (user_id, system_code) values ('tout', 'RQMS')");
    // 1 = 전용 코드 같은 값 행(볼 수 있을 때 판정 — 나중에 가림, 신청하지 않음) · 2 = 공개 코드 새 값(신청 행)
    const id = await up('tout', ['전용코드,01,비밀,1', '다른공개,02,둘,2']);
    await O().query("delete from iam.user_systems where user_id = 'tout'");
    const r = await submit409(id, 'tout', async () => {
      await O().query("update dict.code_values set meaning = '바뀜' where code_id = 'C-P2' and value = '01'");
      // 변경 기록 정리(오래된 세대 삭제) — changedSince가 무엇이 바뀌었는지 모르는 경로
      await O().query("delete from model.judge_dirty where kind = 'dict'");
    });
    expect(r.status, JSON.stringify(r.body)).toBe(409);
    expect(r.body).toMatchObject({ code: 'DICT_BATCH_CHANGED', detail: { what: 'dict' } });
    expect((r.body.detail as { rows: number[] }).rows).toEqual([2]);
  });
});
