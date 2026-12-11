import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Pool } from 'pg';
import { candState, goneTermNames, judgeDictOf, publishSummary, publishTargetHash } from '@neodb/rules';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import {
  createDb, dictChangePublishOffset, listDictChanges, publishDict, readCandWords, readItemDiag, readJudgeDictRows, readJudgeGens, readPublishState, readRediagInput, readUnpublished, saveItemDiag,
  type Db, type DictChangeFilterDb,
} from '../../src/index.js';
import { ensureArea } from './snapshot-fixture.js';

// T-P3-201 마이그레이션 0029 — 후보 큐 · 공표 차수(빈틈 · 빈 공표 · 고정 · 동시) · 영구 삭제 로그(id 다시 쓰기 · 연결 끊김) · 재진단 결과 · 판정 세대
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
const H = 'a'.repeat(64);
const F: DictChangeFilterDb = { words: [], act: 'all', since: null, offset: 0, limit: 50 };

describe('0029 후보 큐 · 공표', () => {
  let box: RolePg;
  let owner: Conn, app: Conn, ro: Conn;
  let area: string;
  const q = async (sql: string, a: unknown[] = [], c: Conn = app) => (await c.pool.query(sql, a)).rows;
  const publish = (round: number, o: { why?: string; hash?: string } = {}) => app.db.transaction(async (tx) => publishDict(tx, {
    by: 'lee', byName: '이데이터', why: o.why ?? '정기', expectRound: round, expectHash: o.hash ?? publishTargetHash(await readUnpublished(tx)), hashOf: publishTargetHash, summaryOf: publishSummary,
  }));
  /** 반영된 사전 문서 하나 */
  const doc = async (id: string, at: string, items: Array<{ key: string; op: string; itemId?: string; name: string; kind?: string; status?: string }>) => {
    await q("insert into appr.documents (id, type, line, req, key, why, step, done_at) values ($1, 'dict', '{da}', 'kim', $2, '사유', 'done', $3)", [id, `dict:${id}`, at]);
    for (const [i, x] of items.entries()) {
      await q('insert into appr.doc_items (doc_id, key, seq, kind, op, item_id, item_ver, name, status, after, reject_why) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)', [
        id, x.key, i + 1, x.kind ?? 'word', x.op, x.op === 'add' ? null : x.itemId, x.op === 'add' ? null : 1, x.name, x.status ?? 'applied', JSON.stringify({ id: x.itemId, ver: 2, name: x.name }), x.status === 'rejected' ? '중복' : null,
      ]);
    }
  };
  const word = (id: string, name: string, src = 'org') =>
    q(`insert into dict.words (id, src, edition_ver, name, abbr, chosung) values ($1, $2, $3, $4, 'AB', 'ㄱ')`, [id, src, src === 'common' ? 'T1' : null, name], owner);

  beforeAll(async () => {
    box = await startRolePg();
    owner = createDb(box.uri('neodb_owner'), 2);
    await migrate(owner.db, { migrationsFolder: migrations });
    app = createDb(box.uri('neodb_app'), 6);
    ro = createDb(box.uri('neodb_ro'), 1);
    area = await ensureArea(app.pool, { system: 'P201' });
    await q("insert into iam.users (id, name, mail) values ('kim', '김모델', 'k@example.test'), ('lee', '이데이터', 'l@example.test')");
    await q(`insert into dict.common_editions (ver, round, base_date, words, terms, entity_terms, domains, codes, source_hash) values ('T1', 8, '2025-11-01', 0, 0, 0, 0, 0, $1)`, [H], owner);
    await word('W-O1', '고객');
    await word('W-O2', '주문');
    await word('W-C1', '공통', 'common');
  });

  afterAll(async () => {
    await Promise.all([owner, app, ro].map((c) => c?.pool.end()));
    await box?.container.stop();
  });

  describe('후보', () => {
    it('[MD-42] 같은 종류 · 같은 이름은 한 행, 발생 위치는 (영역, 엔터티, 속성)마다 하나', async () => {
      const ins = (kind: string, name: string) => app.pool.query('insert into dict.candidates (kind, name, name_key, created_by) values ($1, $2, $2, $3) returning id', [kind, name, 'kim']);
      const id = (await ins('word', '수령자')).rows[0].id as string;
      expect(await pgErr(ins('word', '수령자'))).toBe('23505 candidates_name_uq');
      expect(await pgErr(ins('term', '수령자'))).toBe('ok');
      expect(await pgErr(ins('domain', '가'))).toBe('23514 candidates_kind_ck');
      const place = (attr: string | null) => app.pool.query(`insert into dict.candidate_places (cand_id, area_id, ver, ent_id, ent_name, attr_id, attr_name, by) values ($1, $2, 1, 'e1', '산출물', $3, $3, 'kim')`, [id, area, attr]);
      for (const [a, want] of [['a1', 'ok'], ['a1', '23505 candidate_places_uq'], [null, 'ok'], [null, '23505 candidate_places_uq']] as const) expect(await pgErr(place(a))).toBe(want);
    });

    it('[MD-43] 닫음 · 안내 · 연결 칸은 함께 채우고, 판정에 줄 후보 단어는 닫히지 않은 단어만', async () => {
      const set = (s: string) => app.pool.query(`update dict.candidates set ${s} where name = '수령자' and kind = 'word'`);
      expect(await pgErr(set("closed = 'rejected'"))).toBe('23514 candidates_closed_ck');
      expect(await pgErr(set("closed = 'guided', closed_why = 'x', closed_by = 'lee', closed_at = now()"))).toBe('23514 candidates_guide_ck');
      expect(await pgErr(set("doc_id = 'REQ-0'"))).toBe('23514 candidates_doc_ck');
      expect(await pgErr(set("doc_id = 'REQ-0', doc_item_key = 'i1'"))).toBe('23503 candidates_doc_item_fk');
      expect(await readCandWords(app.db)).toEqual(['수령자']);
      expect(await pgErr(set("closed = 'rejected', closed_why = '중복', closed_by = 'lee', closed_at = now()"))).toBe('ok');
      expect(await readCandWords(app.db)).toEqual([]);
    });

    it('판정에 줄 후보 단어는 candState가 대기 · 신청 전환인 것만 — 등록이 끝난 후보는 빠진다', async () => {
      const gen = (await readJudgeGens(app.db)).dict;
      const cases = [['결재중', 'da', 'pending'], ['최종중', 'final', 'pending'], ['항목반려', 'da', 'rejected'], ['반영됨', 'done', 'applied'], ['끝났지만반려', 'done', 'rejected'], ['회수됨', 'withdrawn', 'pending'], ['연결없음', null, null]] as const;
      for (const [i, [name, step, status]] of cases.entries()) {
        const id = step ? `CW-${i}` : null;
        if (id) {
          await q("insert into appr.documents (id, type, line, req, key, why, step, done_at) values ($1, 'dict', '{da}', 'kim', $2, '사유', $3, case when $3::text in ('da', 'biz', 'final') then null else now() end)", [id, `dict:${id}`, step]);
          await q("insert into appr.doc_items (doc_id, key, seq, kind, op, name, status, reject_why) values ($1, 'a', 1, 'word', 'add', $2, $3, $4)", [id, name, status, status === 'rejected' ? '중복' : null]);
        }
        await q("insert into dict.candidates (kind, name, name_key, created_by, doc_id, doc_item_key) values ('word', $1, $1, 'kim', $2, $3)", [name, id, id && 'a']);
      }
      const want = cases.filter(([, step, itemStatus]) => ['open', 'converting'].includes(candState({ closed: null, doc: step ? { step, itemStatus } : null }))).map((c) => c[0] as string);
      expect(want).toEqual(['결재중', '최종중', '항목반려', '끝났지만반려', '회수됨', '연결없음']);
      expect((await readCandWords(app.db)).sort()).toEqual([...want].sort());
      // D-109 2 — 후보 등록은 판정 세대를 올리지 않는다
      expect((await readJudgeGens(app.db)).dict).toBe(gen);
      // 뒤 시험(공표 대상)에 섞이지 않게
      await q("update dict.candidates set doc_id = null, doc_item_key = null where doc_id like 'CW-%'");
      await q("delete from appr.documents where id like 'CW-%'", [], owner);
    });

    it('[MD-42] 영역을 영구 삭제해도 발생 위치 기록은 남는다(영역만 빔) · 후보는 앱 계정이 지울 수 없다', async () => {
      const a2 = randomUUID();
      await q("insert into catalog.areas (id, system_code, name) select $1, system_code, '지울 영역' from catalog.areas where id = $2", [a2, area], owner);
      const [c] = await q("select id from dict.candidates where kind = 'term'");
      await q("insert into dict.candidate_places (cand_id, area_id, ver, ent_id, ent_name, by) values ($1, $2, 1, 'e', '엔터티', 'kim')", [c.id, a2]);
      await q('delete from catalog.areas where id = $1', [a2], owner);
      expect(await q("select area_id, ent_name from dict.candidate_places where cand_id = $1", [c.id])).toEqual([{ area_id: null, ent_name: '엔터티' }]);
      expect(await pgErr(q('delete from dict.candidates'))).toBe('42501');
      expect(await pgErr(q('select 1 from dict.candidates', [], ro))).toBe('ok');
    });
  });

  describe('공표 차수', () => {
    it('처음 — 0차 · 대상 없음이면 공표하지 않는다', async () => {
      expect(await readPublishState(app.db)).toEqual({ round: 0, at: null, by: null, byName: null, why: null });
      expect(await publish(0)).toEqual({ ok: false, reason: 'empty' });
      expect(await q('select 1 from dict.publications')).toEqual([]);
    });

    it('공표 — 반영된 변경만 싣고 기관 항목의 제정차수만 바꾼다(버전 · 변경일 · 판정 세대는 그대로)', async () => {
      await doc('REQ-1', '2026-12-01T00:00:00Z', [
        { key: 'a', op: 'change', itemId: 'W-O1', name: '고객' }, { key: 'b', op: 'change', itemId: 'W-C1', name: '공통' }, { key: 'c', op: 'change', itemId: 'W-O2', name: '주문', status: 'rejected' },
      ]);
      await q("insert into appr.documents (id, type, line, req, key, why, step) values ('REQ-2', 'dict', '{da}', 'kim', 'dict:REQ-2', '사유', 'da')");
      await q("insert into appr.doc_items (doc_id, key, seq, kind, op, item_id, item_ver, name) values ('REQ-2', 'a', 1, 'word', 'change', 'W-O2', 1, '주문')");
      expect((await readUnpublished(app.db)).map((r) => [r.docId, r.itemKey, r.kind, r.itemId, r.name, r.act])).toEqual([['REQ-1', 'b', 'word', 'W-C1', '공통', 'change'], ['REQ-1', 'a', 'word', 'W-O1', '고객', 'change']]);
      const before = [await q("select ver, updated_at from dict.words where id = 'W-O1'"), (await readJudgeGens(app.db)).dict];
      const r = await publish(0);
      expect(r).toMatchObject({ ok: true, round: 1, summary: { changes: 2, items: 2, adds: 0, chgs: 2, rets: 0 } });
      expect(await q("select id, enact_round from dict.words order by id")).toEqual([{ id: 'W-C1', enact_round: '' }, { id: 'W-O1', enact_round: '1' }, { id: 'W-O2', enact_round: '' }]);
      expect([await q("select ver, updated_at from dict.words where id = 'W-O1'"), (await readJudgeGens(app.db)).dict]).toEqual(before);
      expect(await readPublishState(app.db)).toMatchObject({ round: 1, by: 'lee', byName: '이데이터', why: '정기' });
      expect(await readUnpublished(app.db)).toEqual([]);
      // 그 밖의 수정은 전처럼 세대를 올린다(차수와 함께 바뀌어도)
      await q("update dict.words set eng = 'customer', enact_round = '9' where id = 'W-O2'");
      expect((await readJudgeGens(app.db)).dict).toBe((before[1] as number) + 1);
    });

    it('그사이 다른 공표 · 대상이 바뀜이면 아무것도 바꾸지 않는다', async () => {
      await doc('REQ-3', '2026-12-02T00:00:00Z', [{ key: 'a', op: 'retire', itemId: 'W-O2', name: '주문' }]);
      expect(await publish(0)).toEqual({ ok: false, reason: 'round' });
      expect(await publish(1, { hash: H })).toEqual({ ok: false, reason: 'targets' });
      expect((await readPublishState(app.db)).round).toBe(1);
    });

    it('동시 공표 — 같은 차수를 노린 둘 중 하나만 된다', async () => {
      const rs = await Promise.all([publish(1), publish(1)]);
      expect(rs.filter((r) => r.ok)).toHaveLength(1);
      expect(rs.find((r) => !r.ok)).toEqual({ ok: false, reason: 'round' });
      expect(await q('select round, rets from dict.publications order by round')).toEqual([{ round: 1, rets: 0 }, { round: 2, rets: 1 }]);
    });

    it('공표 뒤 고정 — 고치기 · 지우기 · 나중에 끼워 넣기를 DB가 막는다(소유 계정도), 빈 공표 · 번호 건너뛰기도', async () => {
      await doc('REQ-4', '2026-12-03T00:00:00Z', [{ key: 'a', op: 'change', itemId: 'W-O1', name: '고객' }]);
      for (const s of ["update dict.publications set why = 'x'", 'delete from dict.publications', 'update dict.publication_items set round = 1', 'delete from dict.publication_items']) {
        expect(await pgErr(q(s)), s).toBe('42501');
        expect(await pgErr(q(s, [], owner)), s).toMatch(/^23514 publication(s|_items)_fixed$/);
      }
      const item = (docId: string, round: number) => `insert into dict.publication_items (doc_id, item_key, round, kind, name, act) values ('${docId}', 'a', ${round}, 'word', 'x', 'change')`;
      const pub = (round: number, changes = 1) => `insert into dict.publications (round, by, by_name, why, changes, items, adds, chgs, rets, target_hash) values (${round}, 'lee', 'x', 'x', ${changes}, 1, 0, 1, 0, '${H}')`;
      expect(await pgErr(q(item('REQ-4', 2)))).toBe('23514 publication_items_fixed');
      expect(await pgErr(q(pub(4)))).toBe('23514 publications_round_seq');
      expect(await pgErr(q(pub(3)))).toBe('23514 publications_nonempty');
      const both = (a: string, b: string) => app.db.transaction(async (tx) => { await tx.execute(a); await tx.execute(b); });
      expect(await pgErr(both(pub(3, 2), item('REQ-4', 3)))).toBe('23514 publications_nonempty');
      expect(await pgErr(both(pub(3), item('REQ-2', 3)))).toBe('23514 publication_items_applied');
      expect(await pgErr(both(pub(3), item('REQ-1', 3)))).toBe('23505 publication_items_pkey');
      expect((await readPublishState(app.db)).round).toBe(2);
    });
  });

  describe('변경 내역의 차수', () => {
    it('행마다 실린 차수 · 공표 행이 시각 순으로 섞인다 · 직전 공표 이후 · 공표만 · 검색', async () => {
      const all = await listDictChanges(app.db, F);
      expect(all.items.map((r) => [r.docId, r.itemKey, r.pub])).toEqual([['REQ-4', 'a', null], ['REQ-3', 'a', 2], ['REQ-1', 'b', 1], ['REQ-1', 'a', 1]]);
      // 공표 행의 시각은 지금이라 문서(2026-12-01 ~ 03)보다 새롭거나 오래됐을 수 있다 — 자리는 시각으로 정한다
      expect(all.publishRows.map((p) => [p.round, p.byName, p.changes])).toEqual([[2, '이데이터', 1], [1, '이데이터', 2]]);
      expect([all.total, all.base]).toEqual([6, 6]);
      const unpub = await listDictChanges(app.db, { ...F, unpub: true });
      expect([unpub.items.map((r) => r.docId), unpub.publishRows, unpub.total]).toEqual([['REQ-4'], [], 1]);
      const pub = await listDictChanges(app.db, { ...F, act: 'publish' });
      expect([pub.items, pub.publishRows.map((p) => [p.pos, p.round]), pub.total, pub.base]).toEqual([[], [[0, 2], [1, 1]], 2, 6]);
      const found = await listDictChanges(app.db, { ...F, words: ['2차'] });
      expect([found.items, found.publishRows.map((p) => p.round)]).toEqual([[], [2]]);
      // 쪽 나누기 — 공표 행도 한 줄로 센다
      const pages = await Promise.all([0, 2, 4].map((offset) => listDictChanges(app.db, { ...F, offset, limit: 2 })));
      expect(pages.map((p) => p.items.length + p.publishRows.length)).toEqual([2, 2, 2]);
      expect(pages.flatMap((p) => p.publishRows.map((x) => x.round))).toEqual([2, 1]);
    });

    it('차수 자리 — 먼저 시작해 시각이 이른 공표가 뒤 차수를 받아도 목록 순서(시각)와 같다', async () => {
      const f = { ...F, act: 'publish' as const };
      const back = `insert into dict.publications (round, at, by, by_name, why, changes, items, adds, chgs, rets, target_hash) values (3, (select min(at) - interval '1 hour' from dict.publications), 'lee', 'x', 'x', 1, 1, 0, 1, 0, '${H}')`;
      await expect(app.db.transaction(async (tx) => {
        await tx.execute(back);
        const rows = (await listDictChanges(tx, f)).publishRows;
        expect(rows.map((p) => p.round)).toEqual([2, 1, 3]);
        for (const p of rows) expect(await dictChangePublishOffset(tx, f, p.round), String(p.round)).toBe(p.pos);
        throw new Error('rollback');
      })).rejects.toThrow('rollback');
    });

    it('차수가 있는 자리(?pub=) — 걸러진 목록에서 몇 번째 줄인가, 없으면 null', async () => {
      expect(await dictChangePublishOffset(app.db, { ...F, act: 'publish' }, 1)).toBe(1);
      expect(await dictChangePublishOffset(app.db, { ...F, act: 'publish' }, 2)).toBe(0);
      expect(await dictChangePublishOffset(app.db, F, 99)).toBeNull();
      expect(await dictChangePublishOffset(app.db, { ...F, unpub: true }, 1)).toBeNull();
    });
  });

  describe('영구 삭제 · 재진단', () => {
    it('[MD-12] 사용 중지(미사용)만 반영된 용어는 연결 끊김이 아니고, [MD-24] 삭제가 반영되면 삭제 보관 · 영구 삭제 뒤에도 연결 끊김', async () => {
      await q("insert into dict.domains (id, src, name, chosung, data_type) values ('D-O1', 'org', '명V10', 'ㅁ', 'VARCHAR')");
      const term = (id: string, name: string) => q("insert into dict.terms (id, src, name, abbr, chosung, domain_id, status) values ($1, 'org', $2, 'X', 'ㄱ', 'D-O1', 'retired')", [id, name]);
      await term('T-O1', '중지용어');
      await term('T-O2', '삭제용어');
      await doc('REQ-5', '2026-12-04T00:00:00Z', [{ key: 'a', kind: 'term', op: 'retire', itemId: 'T-O1', name: '중지용어' }, { key: 'b', kind: 'term', op: 'delete', itemId: 'T-O2', name: '삭제용어' }]);
      const gone = async () => [...goneTermNames(judgeDictOf(await readJudgeDictRows(app.db, { attrs: ['중지용어', '삭제용어'], entities: [], docs: [], termIds: [] })).dict)];
      expect(await gone()).toEqual(['삭제용어']);
      const log = "insert into dict.purge_log (kind, item_id, name, ver, who, who_name, why, doc_id) values ('term', 'T-O2', '삭제용어', 2, 'lee', '이데이터', '정리', 'REQ-5')";
      await app.db.transaction(async (tx) => { await tx.execute("delete from dict.terms where id = 'T-O2'"); await tx.execute(log); });
      expect(await gone()).toEqual(['삭제용어']);
      expect(await pgErr(q(log))).toBe('23505 purge_log_item_uq');
      // 지운 id는 다시 쓰지 못한다 · 로그는 고치거나 지울 수 없다
      expect(await pgErr(term('T-O2', '새 용어'))).toBe('23514 dict_purged_id');
      expect(await pgErr(q("update dict.purge_log set why = 'x'"))).toBe('42501');
      expect(await pgErr(q('delete from dict.purge_log', [], owner))).toBe('23514 purge_log_fixed');
      // 지운 항목의 변경도 공표 대상에 남는다(결재 기록 보존)
      expect((await readUnpublished(app.db)).map((r) => r.itemId)).toContain('T-O2');
      expect(await publish(2)).toMatchObject({ ok: true, round: 3 });
    });

    it('[MD-24] 영구 삭제한 id는 id를 바꾸는 수정으로도, 삭제와 동시에 들어온 추가로도 다시 쓰지 못한다', async () => {
      await word('W-P1', '지울단어');
      await word('W-P2', '남는단어');
      const log = (id: string) => `insert into dict.purge_log (kind, item_id, name, ver, who, who_name, why) values ('word', '${id}', '지울단어', 1, 'lee', '이데이터', '정리')`;
      // 두 접속 — 지우는 쪽이 커밋하기 전에 넣기가 시작된다(고유 색인에서 기다린다)
      const c = await app.pool.connect();
      let insert: Promise<string>;
      try {
        await c.query('begin');
        await c.query("delete from dict.words where id = 'W-P1'");
        await c.query(log('W-P1'));
        insert = pgErr(app.pool.query("insert into dict.words (id, src, name, abbr, chosung) values ('W-P1', 'org', '새단어', 'NW', 'ㅅ')"));
        await expect.poll(async () => (await q("select 1 from pg_stat_activity where wait_event_type = 'Lock' and query like 'insert into dict.words%'")).length, { timeout: 10_000 }).toBe(1);
        await c.query('commit');
      } finally { c.release(); }
      expect(await insert).toBe('23514 dict_purged_id');
      expect(await pgErr(q("update dict.words set id = 'W-P1' where id = 'W-P2'"))).toBe('23514 dict_purged_id');
      expect(await pgErr(q("update dict.words set id = 'W-P3' where id = 'W-P2'"))).toBe('ok');
      expect(await q("select id from dict.words where id like 'W-P%'")).toEqual([{ id: 'W-P3' }]);
    });

    it('[MD-35] 재진단 — 입력과 세대를 같은 스냅샷에서 읽고, 세대가 그대로이고 대상이 있을 때만 저장한다', async () => {
      const names = async (tx: Parameters<Parameters<typeof readRediagInput>[2]>[0]) => (await tx.execute<{ name: string }>("select name from dict.words where id = 'W-O1'")).rows[0]!.name;
      const gen = async () => (await readJudgeGens(app.db)).dict;
      const save = (dictGen: number, bad: number, itemId = 'W-O1') => saveItemDiag(app.db, { kind: 'word', itemId, dictGen, total: 3, bad, rows: [{ relation: '구성 단어' }] });
      // 읽는 도중 다른 접속이 사전을 고쳐도 세대 · 입력 모두 고치기 전 것
      const g0 = await gen();
      const r = await readRediagInput(app.db, { kind: 'word', itemId: 'W-O1' }, async (tx) => {
        await q("update dict.words set name = '고객님' where id = 'W-O1'");
        return names(tx);
      });
      expect(r).toEqual({ dictGen: g0, input: '고객' });
      expect(await gen()).toBe(g0 + 1);
      expect(await save(r!.dictGen, 1)).toBe(false);
      expect(await readItemDiag(app.db, 'word', 'W-O1')).toBeNull();
      const again = await readRediagInput(app.db, { kind: 'word', itemId: 'W-O1' }, names);
      expect(again).toEqual({ dictGen: g0 + 1, input: '고객님' });
      expect([await save(again!.dictGen, 1), await save(again!.dictGen, 0), await save(again!.dictGen + 1, 2)]).toEqual([true, true, false]);
      expect(await readItemDiag(app.db, 'word', 'W-O1')).toMatchObject({ dictGen: g0 + 1, total: 3, bad: 0, rows: [{ relation: '구성 단어' }] });
      // 대상이 없으면 읽지도 저장하지도 않는다(영구 삭제 뒤 남는 결과 없음)
      expect(await readRediagInput(app.db, { kind: 'word', itemId: 'W-P1' }, names)).toBeNull();
      expect(await save(await gen(), 0, 'W-P1')).toBe(false);
      expect(await readItemDiag(app.db, 'word', 'W-P1')).toBeNull();
      expect(await pgErr(saveItemDiag(app.db, { kind: 'word', itemId: 'W-O1', dictGen: await gen(), total: 1, bad: 2, rows: [] }))).toBe('23514 item_diags_counts_ck');
    });

    it('[MD-35] 영구 삭제와 겹친 재진단 저장은 삭제를 기다렸다가 저장하지 않는다', async () => {
      await word('W-P4', '겹침단어');
      const dictGen = (await readJudgeGens(app.db)).dict;
      const c = await app.pool.connect();
      let saved: Promise<boolean>;
      try {
        await c.query('begin');
        await c.query("delete from dict.words where id = 'W-P4'");
        saved = saveItemDiag(app.db, { kind: 'word', itemId: 'W-P4', dictGen, total: 0, bad: 0, rows: [] });
        await expect.poll(async () => (await q("select 1 from pg_stat_activity where wait_event_type = 'Lock' and query like '%for key share%'")).length, { timeout: 10_000 }).toBe(1);
        await c.query('commit');
      } finally { c.release(); }
      expect(await saved).toBe(false);
      expect(await readItemDiag(app.db, 'word', 'W-P4')).toBeNull();
    });
  });
});
