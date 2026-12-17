import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { OPS_ALERT_OUTBOX_TOPIC, opsAlertBizKey } from '@neodb/domain';
import { INITDB_SQL, startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, writeOutbox, type Db } from '../../src/index.js';
import { ROLLBACK_PRECHECKS, UPGRADE_PRECHECKS, runPrechecks } from '../../src/upgrade-checks.js';

// T-P6-103 계약③ 통합 — 0049 권한 · 토픽(F-1408 · 201 요청) · 0014 업그레이드 사전 점검(F-562) · 0007 중간 실패 롤백 · 재실행(F-380) ·
// 0010 · 0045 되돌림 사전 점검(F-471 · F-1657). 운영 역할(neodb_ops_worker)은 NOLOGIN — 슈퍼유저로 붙어 세션 역할을 바꾼다(ALTER ROLE 없이).
const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
type Conn = { db: Db; pool: Pool };
interface Journal { entries: Array<{ idx: number; tag: string }> }
const tmps: string[] = [];

async function pgErr(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) {
    const x = e as { code?: string; constraint?: string; cause?: { code?: string; constraint?: string } };
    const c = x.code ?? x.cause?.code ?? 'unknown';
    const k = x.constraint ?? x.cause?.constraint;
    return [c, k].filter(Boolean).join(' ');
  }
  return 'ok';
}

/** 0000 ~ last까지만 담은 마이그레이션 폴더 */
function upTo(last: number): string {
  const dir = mkdtempSync(join(tmpdir(), `neodb-103-${last}-`));
  tmps.push(dir);
  cpSync(migrations, dir, { recursive: true });
  const file = join(dir, 'meta', '_journal.json');
  const j = JSON.parse(readFileSync(file, 'utf8')) as Journal;
  for (const e of j.entries.filter((x) => x.idx > last)) rmSync(join(dir, `${e.tag}.sql`));
  j.entries = j.entries.filter((x) => x.idx <= last);
  writeFileSync(file, JSON.stringify(j));
  return dir;
}

describe('T-P6-103 계약③', () => {
  let pg: RolePg;
  let owner: Conn, app: Conn, worker: Pool;
  const extra: Conn[] = [];

  /** 같은 컨테이너에 새 업무 DB(20-database.sql로 권한) — 소유 계정 연결 */
  async function newDb(name: string): Promise<Conn> {
    const s = new Pool({ connectionString: pg.superUri(), max: 1 });
    try { await s.query(`create database ${name}`); } finally { await s.end(); }
    const r = await pg.psqlFile(INITDB_SQL[1], name);
    expect(r.exitCode, r.output).toBe(0);
    const c = createDb(pg.uri('neodb_owner', name), 1);
    extra.push(c);
    return c;
  }
  const journalCount = async (c: Conn) => (await c.pool.query<{ n: number }>('select count(*)::int as n from drizzle.__drizzle_migrations')).rows[0]!.n;

  beforeAll(async () => {
    pg = await startRolePg();
    owner = createDb(pg.uri('neodb_owner'), 2);
    await migrate(owner.db, { migrationsFolder: migrations });
    app = createDb(pg.uri('neodb_app'), 2);
    worker = new Pool({ connectionString: pg.superUri(), options: '-c role=neodb_ops_worker', max: 1 });
  }, 180_000);
  afterAll(async () => {
    await worker?.end();
    for (const c of [...extra, app, owner]) await c?.pool.end();
    await pg?.container.stop();
    for (const d of tmps) rmSync(d, { recursive: true, force: true });
  });

  it('[F-1408] 앱 계정이 notify.mails.to_addr를 고칠 수 있다(보낼 때 바뀐 주소) — 다른 열 권한은 그대로', async () => {
    await owner.pool.query("insert into iam.users (id, name, mail) values ('u1408', '메일', 'old@example.test')");
    const id = (await app.pool.query<{ id: string }>("insert into notify.mails (biz_key, topic, to_user, to_addr, subject) values ('f1408', 'test', 'u1408', 'old@example.test', '제목') returning id")).rows[0]!.id;
    expect(await pgErr(app.pool.query("update notify.mails set to_addr = 'new@example.test' where id = $1", [id]))).toBe('ok');
    expect((await app.pool.query('select to_addr from notify.mails where id = $1', [id])).rows[0]).toEqual({ to_addr: 'new@example.test' });
    expect(await pgErr(app.pool.query("update notify.mails set subject = '바꿈' where id = $1", [id]))).toBe('42501');
    expect(await pgErr(app.pool.query("update notify.mails set to_addr = 'x' where id = $1", [id]))).toBe('23514 mails_len_ck');
  });

  it('[201 요청] ops.alert — neodb_ops_worker가 writeOutbox로 넣고(같은 업무 키는 한 번) 깨우기를 보낸다 · 그 밖 outbox 권한은 거부', async () => {
    const wdb = createDb(pg.superUri(), 1);
    extra.push(wdb);
    await wdb.pool.query('set role neodb_ops_worker');
    const bizKey = opsAlertBizKey('17', 'open', 1);
    const payload = { alertId: '17', event: 'open', key: 'disk.data', level: 'warn' };
    const first = await wdb.db.transaction(async (tx) => {
      const r = await writeOutbox(tx, { topic: OPS_ALERT_OUTBOX_TOPIC, bizKey, payload });
      await tx.execute(sql`select pg_notify('neodb_outbox_wake', '')`);
      return r;
    });
    expect(first.written).toBe(true);
    expect(first.id).not.toBeNull();
    const again = await wdb.db.transaction((tx) => writeOutbox(tx, { topic: OPS_ALERT_OUTBOX_TOPIC, bizKey, payload }));
    expect(again).toEqual({ written: false, id: null });
    expect((await owner.pool.query('select topic, payload from outbox.events where biz_key = $1', [bizKey])).rows).toEqual([{ topic: 'ops.alert', payload }]);
    // 그 밖 권한 거부 — 읽기(payload) · 고치기 · 지우기 · 다른 outbox 표
    expect(await pgErr(worker.query('select payload from outbox.events'))).toBe('42501');
    expect(await pgErr(worker.query("update outbox.events set delivered_at = now() where biz_key = $1", [bizKey]))).toBe('42501');
    expect(await pgErr(worker.query('delete from outbox.events where biz_key = $1', [bizKey]))).toBe('42501');
    const others = (await owner.pool.query<{ t: string }>("select table_name as t from information_schema.tables where table_schema = 'outbox' and table_name <> 'events'")).rows.map((r) => r.t);
    for (const t of others) expect(await pgErr(worker.query(`select 1 from outbox.${t} limit 1`)), t).toBe('42501');
    // 토픽 제약 — 목록 밖은 거부(앱 계정도)
    expect(await pgErr(app.pool.query("insert into outbox.events (biz_key, topic) values ('x-103', 'ops.unknown')"))).toBe('23514 events_topic_ck');
    expect(await pgErr(app.pool.query("insert into outbox.events (biz_key, topic) values ('x-103b', 'ops.alert')"))).toBe('ok');
  });

  it('[F-562] 0014 사전 점검 — 0013 DB의 위반 행을 세고(적용하면 실패), 고친 뒤 0건이면 0014가 올라간다', async () => {
    const c = await newDb('neodb_it_562');
    await migrate(c.db, { migrationsFolder: upTo(13) });
    const base = "'00000000-0000-4000-8000-000000000001', 1";
    // 투영 행은 모델 · 버전 행을 가리킨다(FK) — 이 시험은 사유 범위만 보므로 슈퍼유저 세션에서 FK 트리거만 끄고 넣는다(CHECK는 그대로 검사)
    const su = new Pool({ connectionString: pg.superUri('neodb_it_562'), max: 1 });
    try {
      await su.query('set session_replication_role = replica');
      await su.query(`insert into model.attr_idx (area_id, ver, item_id, ent_id, name, st, code, reason, s, dict_gen, type_gen, policy_gen) values (${base}, 'a1', 'e1', '속성', 'ok', 'OK', 'entity_term_unset', 'ok', 0, 0, 0)`);
      await su.query(`insert into model.entity_idx (area_id, ver, item_id, system_code, name, st, code, reason, dict_gen, type_gen, policy_gen) values (${base}, 'e1', 'ERP', '엔터티', 'ok', 'OK', 'term_unset', 0, 0, 0)`);
      await su.query(`insert into model.entity_idx (area_id, ver, item_id, system_code, name, st, code, reason, dict_gen, type_gen, policy_gen) values (${base}, 'e2', 'ERP', '엔터티2', null, null, 'entity_term_unset', 0, 0, 0)`);
    } finally { await su.end(); }
    const pending = await runPrechecks(c.pool, UPGRADE_PRECHECKS.filter((x) => x.migration === '0014_judge_reason_kind'));
    expect(pending.map((x) => [x.id, x.n])).toEqual([['0014.attr_reason', 1], ['0014.entity_reason', 2]]);
    expect(await pgErr(migrate(c.db, { migrationsFolder: upTo(14) }))).toBe('23514 attr_idx_reason_ck');
    await c.pool.query('update model.attr_idx set reason = null');
    await c.pool.query('update model.entity_idx set reason = null');
    expect((await runPrechecks(c.pool, UPGRADE_PRECHECKS)).every((x) => x.n === 0)).toBe(true);
    expect(await pgErr(migrate(c.db, { migrationsFolder: upTo(14) }))).toBe('ok');
  });

  it('[F-380] 0007 중간 실패 — 한 트랜잭션이라 앞 문장까지 되돌리고 기록 없음 · 원인을 치우고 다시 돌리면 0007 기록은 한 번', async () => {
    const c = await newDb('neodb_it_380');
    await migrate(c.db, { migrationsFolder: upTo(6) });
    expect(await journalCount(c)).toBe(7);
    // 0007의 셋째 표를 미리 만들어 중간 문장이 실패하게 한다(앞의 change_batches · item_changes는 이미 만들어진 뒤)
    await c.pool.query('create table model.ydoc_checkpoints (x int)');
    expect(await pgErr(migrate(c.db, { migrationsFolder: upTo(7) }))).toBe('42P07');
    expect((await c.pool.query("select to_regclass('model.change_batches') as a, to_regclass('model.item_changes') as b")).rows[0]).toEqual({ a: null, b: null });
    expect(await journalCount(c)).toBe(7);
    await c.pool.query('drop table model.ydoc_checkpoints');
    expect(await pgErr(migrate(c.db, { migrationsFolder: upTo(7) }))).toBe('ok');
    expect(await journalCount(c)).toBe(8);
    // 다시 돌려도 그대로(재실행 한 번만 기록)
    expect(await pgErr(migrate(c.db, { migrationsFolder: upTo(7) }))).toBe('ok');
    expect(await journalCount(c)).toBe(8);
    expect((await c.pool.query("select to_regclass('model.ydoc_updates')::text as t")).rows[0]).toEqual({ t: 'model.ydoc_updates' });
  });

  it('[F-471][F-1657] 되돌림 사전 점검 — 새 이력 · 할당 · 제외 유형 · 반영 순번 · 처리 안 된 새 토픽 행을 센다(읽기만)', async () => {
    const empty = await runPrechecks(owner.pool, ROLLBACK_PRECHECKS);
    expect(empty.map((x) => x.id)).toEqual(ROLLBACK_PRECHECKS.map((x) => x.id));
    const before = Object.fromEntries(empty.map((x) => [x.id, x.n]));
    await owner.pool.query("update catalog.system_columns set excl_types = '{virtual}' where id = (select id from catalog.system_columns order by id limit 1)");
    await owner.pool.query("insert into outbox.events (biz_key, topic) values ('lib-103', 'model.lib_changed')");
    const after = Object.fromEntries((await runPrechecks(owner.pool, ROLLBACK_PRECHECKS)).map((x) => [x.id, x.n]));
    const sysCols = (await owner.pool.query<{ n: number }>('select count(*)::int as n from catalog.system_columns')).rows[0]!.n;
    if (sysCols > 0) expect(after['0045.excl_types']).toBe(before['0045.excl_types']! + 1);
    expect(after['0045.lib_changed_pending']).toBe(before['0045.lib_changed_pending']! + 1);
  });

  it('[TP6103-02] 0045 되돌림 → 다시 올림 → 복원(rollback/0045-notes.md SQL 그대로) — 재적용 순번이 보존 순번과 뒤바뀌어도 23505 없이 끝나고, 되돌린 동안 반영된 항목은 NULL', async () => {
    const notes = readFileSync(fileURLToPath(new URL('../../rollback/0045-notes.md', import.meta.url)), 'utf8');
    const block = (heading: string) => {
      const from = notes.indexOf(`## ${heading}\n`);
      expect(from, heading).toBeGreaterThanOrEqual(0);
      const m = /```sql\n([\s\S]*?)```/.exec(notes.slice(from));
      expect(m, heading).not.toBeNull();
      return m![1]!;
    };
    const c = await newDb('neodb_103_seq');
    await migrate(c.db, { migrationsFolder: upTo(45) });
    const q = (s: string, p: unknown[] = []) => c.pool.query(s, p);
    const doc = (id: string, doneAgo: string) => q(`insert into appr.documents (id, type, line, req, key, why, step, done_at) values ($1, 'dict', '{da}', 'tmod', $2, '시험', 'done', now() - $3::interval)`, [id, `dict:${id}`, doneAgo]);
    const item = (docId: string, key: string) => q("insert into appr.doc_items (doc_id, key, seq, kind, op, name, status) values ($1, $2, 1, 'word', 'add', $3, 'applied')", [docId, key, `단어${key}`]);
    const seqs = async () => Object.fromEntries((await q('select key, applied_seq::int as s from appr.doc_items order by key')).rows.map((r: { key: string; s: number | null }) => [r.key, r.s]));
    // 반영 순서: a(늦게 끝난 문서) → b(일찍 끝난 문서) — 0045 재적용은 끝난 시각 순으로 매기므로 둘의 순번이 뒤바뀐다
    await doc('D-A', '0 seconds'); await item('D-A', 'a');
    await doc('D-B', '1 day'); await item('D-B', 'b');
    expect(await seqs()).toEqual({ a: 1, b: 2 });
    const hasCol = (await q('select count(*)::int as n from catalog.system_columns')).rows[0].n > 0;
    if (hasCol) await q("update catalog.system_columns set excl_types = '{virtual}' where id = (select id from catalog.system_columns order by id limit 1)");

    await q(block('보존 · 지우기'));
    expect(await journalCount(c)).toBe(45);
    // 되돌린 동안 반영된 항목(순번 칸 없음) — 재적용하면 가장 이른 끝난 시각이라 1번을 받는다
    await doc('D-C', '2 days'); await item('D-C', 'c');
    expect(await pgErr(migrate(c.db, { migrationsFolder: upTo(45) }))).toBe('ok');
    expect(await seqs()).toEqual({ a: 3, b: 2, c: 1 });

    expect(await pgErr(q(block('복원')))).toBe('ok');
    expect(await seqs()).toEqual({ a: 1, b: 2, c: null });
    if (hasCol) expect((await q('select excl_types from catalog.system_columns order by id limit 1')).rows[0].excl_types).toEqual(['virtual']);
    // 시퀀스 위치 — 다음 반영은 보존 당시 마지막 순번 · 지금 최대보다 뒤
    await doc('D-D', '0 seconds'); await item('D-D', 'd');
    expect((await seqs()).d).toBe(3);
    // 트리거가 다시 켜졌다 — 반영을 되돌리면 순번이 비워진다
    await q("update appr.doc_items set status = 'pending' where key = 'd'");
    expect((await seqs()).d).toBeNull();
  });

  it('[TP6103-RR1-01] 0045 되돌림 · 복원 SQL은 시스템 컬럼 설정 쓰기도 막는다 — 잠근 동안 다른 연결의 system_columns 갱신은 기다리다 실패(55P03), 커밋 뒤 보존 · 복원 값은 그대로', async () => {
    const notes = readFileSync(fileURLToPath(new URL('../../rollback/0045-notes.md', import.meta.url)), 'utf8');
    /** 문서 SQL 블록을 마지막 `lock table` 줄까지(잠금)와 나머지로 나눈다 */
    const split = (heading: string): [string, string] => {
      const from = notes.indexOf(`## ${heading}\n`);
      expect(from, heading).toBeGreaterThanOrEqual(0);
      const m = /```sql\n([\s\S]*?)```/.exec(notes.slice(from));
      expect(m, heading).not.toBeNull();
      const lines = m![1]!.split('\n');
      const last = lines.reduce((a, l, i) => (/^lock table /i.test(l) ? i : a), -1);
      expect(last, heading).toBeGreaterThan(0);
      return [lines.slice(0, last + 1).join('\n'), lines.slice(last + 1).join('\n')];
    };
    const c = await newDb('neodb_103_lock');
    await migrate(c.db, { migrationsFolder: upTo(45) });
    const other = createDb(pg.uri('neodb_app', 'neodb_103_lock'), 1);
    extra.push(other);
    const excl = async () => (await c.pool.query('select excl_types from catalog.system_columns where id = 1')).rows[0]?.excl_types as string[];
    await c.pool.query("update catalog.system_columns set excl_types = '{virtual}' where id = 1");
    expect(await excl()).toEqual(['virtual']);

    /** 잠금 부분을 돈 뒤 다른 연결(앱 계정 · 설정 저장)의 갱신이 막히는지 보고, 나머지를 돌려 커밋 */
    const runHeld = async (heading: string) => {
      const [held, rest] = split(heading);
      const tx = await c.pool.connect();
      try {
        await tx.query(held);
        const w = await other.pool.connect();
        try {
          await w.query("set lock_timeout = '300ms'");
          expect(await pgErr(w.query("update catalog.system_columns set excl_types = '{external}', rev = rev + 1 where id = 1")), heading).toBe('55P03');
        } finally { w.release(true); }
        await tx.query(rest);
      } catch (e) {
        await tx.query('rollback').catch(() => undefined);
        throw e;
      } finally { tx.release(); }
    };

    await runHeld('보존 · 지우기');
    expect(await journalCount(c)).toBe(45);
    expect((await c.pool.query('select id, excl_types from catalog.system_columns_0045_keep')).rows).toEqual([{ id: 1, excl_types: ['virtual'] }]);

    expect(await pgErr(migrate(c.db, { migrationsFolder: upTo(45) }))).toBe('ok');
    expect(await excl()).toEqual([]);
    await runHeld('복원');
    expect(await excl()).toEqual(['virtual']);
  });
});
