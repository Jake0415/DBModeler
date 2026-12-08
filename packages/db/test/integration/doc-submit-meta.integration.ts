import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Pool } from 'pg';
import { parseApprovalModelSubmitMeta } from '@neodb/domain';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, type Db } from '../../src/index.js';
import { ensureArea, insertSnapshot } from './snapshot-fixture.js';

// T-P2-602a2 마이그레이션 0012 — appr.documents.submit_meta(신청 시점 기록 — 표시용, 승인은 사본 재검사 §13.3). 소유 계정으로 0000 ~ 0012 적용, 앱 계정으로 쓴다.
const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
type Conn = { db: Db; pool: Pool };

async function pgErr(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) {
    const x = e as { code?: string; constraint?: string; cause?: { code?: string; constraint?: string } };
    const c = x.code ? x : x.cause ?? {};
    return [c.code ?? 'unknown', c.constraint].filter(Boolean).join(' ');
  }
  return 'ok';
}

const META = {
  v: 1, check: { block: 0, warn: 1, rulesVer: 3 }, rate: 97, bad: 1, exList: [{ at: 'TB_CUST', item: 'CUST_TMP', why: '외부 연계' }],
  linkedReqs: [{ item: '고객.고객등급코드', entityId: 'e1', attrId: 'a3', docId: null }], diffCount: null,
};

describe('결재 문서 신청 시점 기록(0012)', () => {
  let pg: RolePg;
  let owner: Conn;
  let app: Conn;
  let area: string;

  beforeAll(async () => {
    pg = await startRolePg();
    owner = createDb(pg.uri('neodb_owner'), 2);
    await migrate(owner.db, { migrationsFolder: migrations });
    app = createDb(pg.uri('neodb_app'), 3);
    area = await ensureArea(app.pool, { system: 'SM' });
  }, 180_000);

  afterAll(async () => {
    await Promise.all([owner?.pool.end(), app?.pool.end()]);
    await pg?.container.stop();
  });

  const insModel = async (meta: unknown) => {
    const snap = await insertSnapshot(app.pool, { areaId: area });
    const id = `AP-${randomUUID().slice(0, 8)}`;
    await app.pool.query(
      `insert into appr.documents (id, type, line, req, key, why, system_code, area, model_ver, snapshot_id, snapshot_hash, submit_meta)
       values ($1, 'model', '{da}', 'tmod', $2, '확정 신청', 'SM', $3, 1, $4, $5, $6)`,
      [id, `model:${id}`, area, snap.id, snap.hash, meta === null ? null : JSON.stringify(meta)],
    );
    return id;
  };
  const insDict = (meta: unknown) => {
    const id = `D-${randomUUID().slice(0, 8)}`;
    return app.pool.query(`insert into appr.documents (id, type, line, req, key, why, submit_meta) values ($1, 'dict', '{da}', 'tmod', $2, '사전', $3)`, [id, `dict:${id}`, meta === null ? null : JSON.stringify(meta)]);
  };

  it('[F-455] 0000 ~ 0012 적용 — journal 마지막이 0012_doc_submit_meta · submit_meta는 jsonb null 허용(기존 모델 문서 = 기록 없음)', async () => {
    const journal = JSON.parse(readFileSync(`${migrations}/meta/_journal.json`, 'utf8')) as { entries: Array<{ tag: string }> };
    expect(journal.entries.map((e) => e.tag)).toContain('0012_doc_submit_meta');
    const c = await owner.pool.query("select data_type, is_nullable from information_schema.columns where table_schema = 'appr' and table_name = 'documents' and column_name = 'submit_meta'");
    expect(c.rows).toEqual([{ data_type: 'jsonb', is_nullable: 'YES' }]);
  });

  it('[F-455][BH-approvals-076] 모델 문서는 기록을 넣고 그대로 읽는다(domain 형 검사 통과) · 기록 없는 모델 문서도 넣을 수 있다(이전 문서 — 화면 ‘신청 시점 기록 없음’)', async () => {
    const id = await insModel(META);
    const r = await app.pool.query<{ submit_meta: unknown }>('select submit_meta from appr.documents where id = $1', [id]);
    expect(parseApprovalModelSubmitMeta(r.rows[0]!.submit_meta)).toEqual(META);
    expect(await pgErr(insModel(null))).toBe('ok');
  });

  it('[F-455] 사전 문서는 기록 없음(null)만 — 넣으면 23514 documents_submit_meta_ck · 객체가 아닌 기록도 23514', async () => {
    expect(await pgErr(insDict(null))).toBe('ok');
    expect(await pgErr(insDict(META))).toBe('23514 documents_submit_meta_ck');
    expect(await pgErr(insModel([1, 2]))).toBe('23514 documents_submit_meta_ck');
  });

  it('[F-455][ARCH-13.3] 넣은 뒤 바꾸기 거부 — 앱 · 소유 계정 모두 23001(restrict_violation, 트리거 documents_submit_meta_guard) · 기록 없는 문서에 나중에 채우기도 거부', async () => {
    const id = await insModel(META);
    for (const c of [app, owner]) {
      expect(await pgErr(c.pool.query(`update appr.documents set submit_meta = jsonb_set(submit_meta, '{rate}', '10') where id = $1`, [id]))).toBe('23001');
      expect(await pgErr(c.pool.query('update appr.documents set submit_meta = null where id = $1', [id]))).toBe('23001');
    }
    const empty = await insModel(null);
    expect(await pgErr(app.pool.query('update appr.documents set submit_meta = $2 where id = $1', [empty, JSON.stringify(META)]))).toBe('23001');
    // 다른 칸 갱신(단계 · rev)은 그대로 된다 — 같은 값으로 다시 쓰는 것도 허용
    expect(await pgErr(app.pool.query("update appr.documents set rev = rev + 1, step = 'biz', line = '{da,biz}', submit_meta = submit_meta where id = $1", [id]))).toBe('ok');
  });
});
