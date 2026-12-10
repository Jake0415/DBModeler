import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Pool } from 'pg';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, readJudgeDictRows, readJudgeGens, readPhysBasis, savePhysBasis, writeJudgeRows, type Db, type JudgeAttrRow } from '../../src/index.js';
import { judgeDictOf, goneTermNames } from '@neodb/rules';
import { ensureArea, hashOf } from './snapshot-fixture.js';

// T-P3-011 마이그레이션 0028 — 감사 파티션 동시 호출(F-1085) · 판정 투영 ent_id(F-776) · 변경 묶음 purge(F-529) · 물리 반영 기준(F-689) + 판정 입력 사전 읽기(F-558 · F-809).
const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
type Conn = { db: Db; pool: Pool };

function upTo0027(): string {
  const dir = mkdtempSync(join(tmpdir(), 'neodb-0027-'));
  cpSync(migrations, dir, { recursive: true });
  const f = join(dir, 'meta', '_journal.json');
  const j = JSON.parse(readFileSync(f, 'utf8')) as { entries: Array<{ idx: number; tag: string }> };
  for (const e of j.entries.filter((x) => x.idx > 27)) rmSync(join(dir, `${e.tag}.sql`));
  j.entries = j.entries.filter((x) => x.idx <= 27);
  writeFileSync(f, JSON.stringify(j));
  return dir;
}

async function pgErr(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) {
    const x = e as { code?: string; constraint?: string; cause?: { code?: string; constraint?: string } };
    const c = x.code ? x : x.cause ?? {};
    return [c.code ?? 'unknown', c.constraint].filter(Boolean).join(' ');
  }
  return 'ok';
}

const attr = (itemId: string, entId: string): JudgeAttrRow => ({ itemId, entId, name: '고객번호', phys: 'CUST_NO', st: 'comb', code: 'T-COMB', s: 'comb' });

describe('0027 → 0028', () => {
  let box: RolePg;
  let owner: Conn, app: Conn, ro: Conn;
  let tmp: string;
  let area: string;

  const head = async (srcSeq: number) => ({ areaId: area, ver: 1, srcKind: 'work' as const, srcSeq, snapHash: null, gens: await readJudgeGens(app.db), rulesVer: 1, counts: {} });

  beforeAll(async () => {
    box = await startRolePg();
    owner = createDb(box.uri('neodb_owner'), 4);
    tmp = upTo0027();
    await migrate(owner.db, { migrationsFolder: tmp });
    app = createDb(box.uri('neodb_app'), 4);
    ro = createDb(box.uri('neodb_ro'), 1);
    area = await ensureArea(app.pool, { system: 'P11' });
    // 0027까지의 투영 행 — 속성 a1(엔터티 e1) · 엔터티 e1 · 투영 행이 없는 옛 참조 zz
    await app.pool.query(`insert into model.judge_heads (area_id, ver, src_kind, src_seq, dict_gen, type_gen, policy_gen, rules_ver, state) values ($1, 1, 'work', 1, 1, 1, 1, 1, 'fresh')`, [area]);
    await app.pool.query(`insert into model.attr_idx (area_id, ver, item_id, ent_id, name, st, code, s, dict_gen, type_gen, policy_gen) values ($1, 1, 'a1', 'e1', '고객번호', 'comb', 'T-COMB', 'comb', 1, 1, 1)`, [area]);
    await app.pool.query(`insert into model.entity_idx (area_id, ver, item_id, system_code, name, dict_gen, type_gen, policy_gen) values ($1, 1, 'e1', 'P11', '고객', 1, 1, 1)`, [area]);
    for (const id of ['a1', 'e1', 'zz']) await app.pool.query(`insert into model.judge_refs (area_id, ver, item_id, ref_kind, ref_key) values ($1, 1, $2, 'word', 'name:고객')`, [area, id]);
    await app.pool.query(`insert into model.judge_gone (area_id, ver, item_id, dict_gen, type_gen, policy_gen) values ($1, 1, 'old', 1, 1, 1)`, [area]);
    await migrate(owner.db, { migrationsFolder: migrations });
  }, 180_000);

  afterAll(async () => {
    await Promise.all([owner?.pool.end(), app?.pool.end(), ro?.pool.end()]);
    await box?.container.stop();
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  });

  describe('F-1085 감사 파티션 — 겹친 호출', () => {
    /** 한 연결이 파티션을 만들고 아직 커밋하지 않은 동안 다른 연결이 같은 달을 부른다 */
    async function overlap(call: string, at: string, iso = 'read committed'): Promise<{ a: unknown[]; b: unknown[] }> {
      const A = await app.pool.connect(), B = await app.pool.connect();
      try {
        await A.query('begin');
        const a = (await A.query(call, [at])).rows;
        await B.query(`begin isolation level ${iso}`);
        const pid = (await B.query<{ pid: number }>('select pg_backend_pid() as pid')).rows[0]!.pid;
        const pb = B.query(call, [at]).then((r) => r.rows, (e: Error) => e);
        for (let i = 0; i < 200; i++) { // B가 자문 잠금에서 기다릴 때까지
          const w = await owner.pool.query("select 1 from pg_locks where pid = $1 and locktype = 'advisory' and not granted", [pid]);
          if (w.rows.length) break;
          if (i === 199) throw new Error('두 번째 호출이 잠금에서 기다리지 않는다');
          await new Promise((r) => setTimeout(r, 25));
        }
        await A.query('commit');
        const b = await pb;
        if (b instanceof Error) throw b;
        await B.query('commit');
        return { a, b };
      } finally { A.release(true); B.release(true); }
    }

    it('[F-1085] 두 번째 호출은 오류 없이 ‘이미 있음’(null)으로 끝난다', async () => {
      expect(await overlap('select audit.ensure_events_partition($1::timestamptz) as n', '2033-06-10T00:00:00Z')).toEqual({ a: [{ n: 'events_y2033m06' }], b: [{ n: null }] });
    });

    it('[F-1085] 여러 달 한 번에(ensure_events_partitions)도 겹치면 두 번째는 빈 결과', async () => {
      expect(await overlap('select audit.ensure_events_partitions($1::timestamptz, 1) as n', '2033-09-10T00:00:00Z')).toEqual({ a: [{ n: 'events_y2033m09' }, { n: 'events_y2033m10' }], b: [] });
    });

    it('[F-1085] 스냅샷이 고정되는 격리 수준(repeatable read)에서도 오류가 없다', async () => {
      expect((await overlap('select audit.ensure_events_partition($1::timestamptz) as n', '2034-02-10T00:00:00Z', 'repeatable read')).b).toEqual([{ n: null }]);
    });

    it('[F-1085] 정의자 함수 · 검색 경로 · 소유 계정 · 앱 실행 권한은 0002 그대로', async () => {
      const r = await owner.pool.query(`select p.prosecdef, p.proconfig, pg_get_userbyid(p.proowner) as owner, has_function_privilege('neodb_app', p.oid, 'execute') as app,
        has_function_privilege('neodb_ro', p.oid, 'execute') as ro from pg_proc p where p.oid = 'audit.ensure_events_partition(timestamptz)'::regprocedure`);
      expect(r.rows[0]).toEqual({ prosecdef: true, proconfig: ['search_path=pg_catalog, audit, pg_temp'], owner: 'neodb_owner', app: true, ro: false });
    });
  });

  describe('F-776 판정 투영 ent_id', () => {
    it('[F-776] 옛 행을 채운다 — 속성은 그 엔터티, 엔터티는 자기 id, 투영 행이 없는 참조 · 묘비는 null. 지운 행 없음', async () => {
      const r = await app.pool.query('select item_id, ent_id from model.judge_refs where area_id = $1 order by item_id', [area]);
      expect(r.rows).toEqual([{ item_id: 'a1', ent_id: 'e1' }, { item_id: 'e1', ent_id: 'e1' }, { item_id: 'zz', ent_id: null }]);
      expect((await app.pool.query('select item_id, ent_id from model.judge_gone where area_id = $1', [area])).rows).toEqual([{ item_id: 'old', ent_id: null }]);
      expect((await app.pool.query('select item_id from model.attr_idx where area_id = $1', [area])).rows).toEqual([{ item_id: 'a1' }]);
    });

    it('[F-776] 투영 쓰기 — entId를 준 참조는 저장하고, 안 준 옛 모양도 그대로 된다', async () => {
      const h = await head(5);
      const w = await app.db.transaction((tx) => writeJudgeRows(tx, h, { attrs: [attr('a1', 'e1'), attr('a2', 'e2')] }, [
        { itemId: 'a1', refKind: 'word', refKey: 'name:고객', entId: 'e1' }, { itemId: 'a2', refKind: 'word', refKey: 'name:고객' },
      ], 'full'));
      expect(w).toMatchObject({ written: 2, headMoved: true });
      expect((await app.pool.query('select item_id, ent_id from model.judge_refs where area_id = $1 order by 1', [area])).rows).toEqual([{ item_id: 'a1', ent_id: 'e1' }, { item_id: 'a2', ent_id: null }]);
    });
  });

  describe('F-529 변경 묶음 purge', () => {
    const put = (kind: string, key: string | null) => app.pool.query(`insert into model.change_batches (id, area_id, ver, kind, by, seq_from, seq_to, request_key) values ($1, $2, 1, $3, 'kim', 3, 3, $4)`, [randomUUID(), area, kind, key]);

    it('[BH-model-516] 종류 purge를 받고, 같은 요청 키는 한 번만 · 모르는 종류는 거부', async () => {
      await put('purge', 'purge:k1');
      expect(await pgErr(put('purge', 'purge:k1'))).toBe('23505 change_batches_request_key_uq');
      expect(await pgErr(put('wipe', null))).toBe('23514 change_batches_kind_ck');
      await put('restore', null);
    });
  });

  describe('F-689 물리 반영 기준', () => {
    it('[BH-model-501] 저장 · 읽기 — 같은 모델은 한 행, 다른 영역 것은 보이지 않는다', async () => {
      const hash = hashOf('m1');
      const row = { areaId: area, ver: 1, hash, body: { entities: [], relations: [] }, by: 'kim' };
      expect(await savePhysBasis(app.db, row)).toBe(true);
      expect(await savePhysBasis(app.db, { ...row, ver: 2, by: 'lee' })).toBe(false);
      expect(await readPhysBasis(app.db, area, hash)).toEqual({ entities: [], relations: [] });
      expect(await readPhysBasis(app.db, area, hashOf('m2'))).toBeNull();
      expect(await readPhysBasis(app.db, await ensureArea(app.pool, { system: 'P11' }), hash)).toBeNull();
    });

    it('[BH-model-501] 해시 · 버전 모양 검사, 없는 영역 거부', async () => {
      const row = { areaId: area, ver: 1, hash: hashOf('m3'), body: {}, by: 'kim' };
      expect(await pgErr(savePhysBasis(app.db, { ...row, hash: 'x' }))).toBe('23514 phys_bases_hash_ck');
      expect(await pgErr(savePhysBasis(app.db, { ...row, ver: 0 }))).toBe('23514 phys_bases_ver_ck');
      expect(await pgErr(savePhysBasis(app.db, { ...row, areaId: randomUUID() }))).toBe('23503 phys_bases_area_fk');
    });

    it('[BH-model-501] 앱 계정은 고치거나 지우지 못하고, 읽기 전용 계정은 읽기만', async () => {
      expect(await pgErr(app.pool.query("update model.phys_bases set by = 'x'"))).toBe('42501');
      expect(await pgErr(app.pool.query('delete from model.phys_bases'))).toBe('42501');
      expect(await pgErr(ro.pool.query('select 1 from model.phys_bases'))).toBe('ok');
      expect(await pgErr(ro.pool.query(`insert into model.phys_bases (area_id, hash, ver, body, by) values ($1, $2, 1, '{}', 'x')`, [area, hashOf('m4')]))).toBe('25006'); // 읽기 전용 계정은 트랜잭션부터 읽기 전용
    });
  });

  describe('F-558 · F-809 판정 입력 사전 읽기', () => {
    const term = (id: string, name: string, status: string) => app.pool.query(`insert into dict.terms (id, src, name, abbr, chosung, ver, status, domain_id) values ($1, 'org', $2, $3, 'ㄱ', 1, $4, 'dm1')`, [id, name, `${id}_AB`, status]);
    const doc = (id: string, step: string) => app.pool.query(`insert into appr.documents (id, type, step, line, req, key, title, why, done_at) values ($1, 'dict', $2, '{da,final}', 'kim', $1, $1, '사유', case when $2 in ('da', 'biz', 'final') then null else now() end)`, [id, step]);
    const item = (docId: string, key: string, op: string, name: string, itemId: string | null, status: string, kind = 'term', after: unknown = null) =>
      app.pool.query(`insert into appr.doc_items (doc_id, key, seq, kind, op, item_id, item_ver, name, status, after) values ($1, $2, 1, $3, $4, $5, $6, $7, $8, $9)`, [docId, key, kind, op, itemId, itemId ? 1 : null, name, status, after === null ? null : JSON.stringify(after)]);

    beforeAll(async () => {
      await app.pool.query("insert into dict.domains (id, src, name, chosung, data_type) values ('dm1', 'org', '번호N10', 'ㅂ', 'NUMERIC')");
      await term('t1', '고객번호', 'retired'); // 삭제 승인
      await term('t2', '고객명', 'retired'); // 사용 중지만
      await term('t3', '주문번호', 'active'); // 삭제가 반려됨
      await term('t4', '상품번호', 'active'); // 삭제됐다가 다시 쓰임
      await doc('D-1', 'done');
      await item('D-1', 'k1', 'delete', '고객번호', 't1', 'applied');
      await item('D-1', 'k2', 'retire', '고객명', 't2', 'applied');
      await item('D-1', 'k4', 'delete', '상품번호', 't4', 'applied');
      await item('D-1', 'k5', 'delete', '배송번호', 't-없음', 'applied'); // 영구 삭제
      await doc('D-2', 'da');
      await item('D-2', 'k1', 'delete', '주문번호', 't3', 'pending');
      await item('D-2', 'k2', 'add', '옛이름', null, 'pending', 'term', { name: ' 새용어 ', abbr: 'NEW' });
    });

    it('[BH-standardize-068] 삭제 승인 · 영구 삭제만 사라진 용어 — 사용 중지 · 결재 중 삭제 · 다시 쓰이는 용어는 아니다', async () => {
      const names = ['고객번호', '고객명', '주문번호', '상품번호', '배송번호'];
      const { dict } = judgeDictOf(await readJudgeDictRows(app.db, { attrs: names, entities: [], docs: [], termIds: [] }));
      expect([...goneTermNames(dict)].sort()).toEqual(['고객번호', '배송번호']);
      expect(dict.entries.filter((x) => x.kind === 'term').map((x) => `${x.id}/${x.status}`).sort()).toEqual(['t1/archived', 't2/retired', 't3/active', 't4/active']);
    });

    it('[F-558] 이름 · id로 고른 용어만 읽고, 열린 신청 · 연결 문서(사전 신청만)를 조립한다', async () => {
      const r = await readJudgeDictRows(app.db, { attrs: ['주문번호'], entities: [], docs: ['D-2', 'D-없음'], termIds: ['t2'] });
      expect(r.terms.map((t) => t.id).sort()).toEqual(['t2', 't3']);
      expect(r.deleted).toEqual([]);
      const j = judgeDictOf(r);
      expect(j.dict.open).toEqual([{ doc: null, item: expect.objectContaining({ name: '새용어', abbr: 'NEW' }) }]);
      expect(j.docs).toEqual({ 'D-2': { step: 'da', items: [{ kind: 'term', name: '새용어' }] } });
    });

    it('[F-558] 읽을 이름이 없으면 용어 · 문서는 묻지 않고 빈 목록', async () => {
      const r = await readJudgeDictRows(app.db, { attrs: [], entities: [], docs: [], termIds: [] });
      expect([r.terms, r.entityTerms, r.deleted, r.docs]).toEqual([[], [], [], []]);
    });
  });
});
