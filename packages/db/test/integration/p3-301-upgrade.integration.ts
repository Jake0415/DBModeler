import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Pool } from 'pg';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, readJudgeGens, readRulePolicy, type Db } from '../../src/index.js';
import { ensureArea, hashOf, insertSnapshot } from './snapshot-fixture.js';

// T-P3-301 — 0029까지 쓰던 DB(사전 · 결재 항목 · 예약 · 검사 기록이 이미 있음)를 0030으로 올린다: 멈추지 않고 · 지우지 않고 · 값이 그대로(03-test-plan §1 T4)
const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
type Conn = { db: Db; pool: Pool };
interface Journal { entries: Array<{ idx: number; tag: string }> }

async function pgErr(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) {
    const x = e as { code?: string; constraint?: string };
    return [x.code ?? 'unknown', x.constraint].filter(Boolean).join(' ');
  }
  return 'ok';
}

/** 0000 ~ last까지만 담은 마이그레이션 폴더 */
function upTo(last: number): string {
  const dir = mkdtempSync(join(tmpdir(), `neodb-${last}-`));
  cpSync(migrations, dir, { recursive: true });
  const file = join(dir, 'meta', '_journal.json');
  const j = JSON.parse(readFileSync(file, 'utf8')) as Journal;
  for (const e of j.entries.filter((x) => x.idx > last)) rmSync(join(dir, `${e.tag}.sql`));
  j.entries = j.entries.filter((x) => x.idx <= last);
  writeFileSync(file, JSON.stringify(j));
  return dir;
}

/**
 * 견줄 표 — 비교 칸은 0029 시점(올리기 전)에 있던 칸으로 고정한다(information_schema로 읽음 — T-P5-G6F1).
 * 뒤 마이그레이션이 칸을 더해도(예: 0045 appr.doc_items.applied_seq — T-P5-402) 낡지 않고, 0029 칸이 하나라도 없어지거나 값이 바뀌면 실패한다.
 * added = 0029 뒤에 더해진 칸(기록용) — 올리기 전에는 없고 올린 뒤에는 있어야 한다.
 */
const TABLES: Record<string, { order: string; added: string[] }> = {
  'dict.domain_groups': { order: 'id', added: ['rev'] },
  'dict.domain_classes': { order: 'id', added: ['description', 'ver', 'format_word'] },
  'dict.words': { order: 'id', added: [] },
  'appr.documents': { order: 'id', added: ['common_batch_id'] }, // 0034(T-P3-601)
  'appr.doc_items': { order: 'doc_id, key', added: ['why', 'applied_seq'] }, // applied_seq = 0045(T-P5-402)
  'appr.doc_history': { order: 'id', added: [] },
  'dict.item_reservations': { order: 'id', added: [] },
  'model.snapshots': { order: 'id', added: [] },
  'intake.dict_batches': { order: 'id', added: [] },
};

describe('0029 → 0030 업그레이드 — 쓰던 사전 · 결재 · 검사 기록', () => {
  let pg: RolePg;
  let owner: Conn, app: Conn;
  let tmp: string;
  let before: Record<string, unknown[]>, after: Record<string, unknown[]>;
  let gens: Awaited<ReturnType<typeof readJudgeGens>>;
  const q = async (s: string, v: unknown[] = []) => (await app.pool.query(s, v)).rows as Array<Record<string, unknown>>;
  const dump = async () => {
    const out: Record<string, unknown[]> = {};
    for (const [t, { order }] of Object.entries(TABLES)) {
      const keep = cols0029[t]!;
      // 0029 칸만 — 없어진 칸은 '<없음>'으로 남겨 toEqual이 undefined를 못 본 체하지 않게 한다
      out[t] = (await owner.pool.query(`select to_jsonb(x) as r from ${t} x order by ${order}`)).rows
        .map((x: { r: Record<string, unknown> }) => Object.fromEntries(keep.map((c) => [c, c in x.r ? x.r[c] : '<없음>'])));
    }
    return out;
  };
  /** 표마다 지금 있는 칸 이름(정렬) */
  const columnsOf = async (): Promise<Record<string, string[]>> => {
    const out: Record<string, string[]> = {};
    for (const t of Object.keys(TABLES)) {
      const [schema, table] = t.split('.');
      out[t] = (await owner.pool.query('select column_name c from information_schema.columns where table_schema = $1 and table_name = $2 order by column_name', [schema, table])).rows.map((r: { c: string }) => r.c);
    }
    return out;
  };
  let cols0029: Record<string, string[]> = {}, colsNow: Record<string, string[]> = {};
  const applied = async () => Number((await owner.pool.query('select count(*)::int n from drizzle.__drizzle_migrations')).rows[0].n);

  beforeAll(async () => {
    pg = await startRolePg();
    owner = createDb(pg.uri('neodb_owner'), 2);
    tmp = upTo(29);
    await migrate(owner.db, { migrationsFolder: tmp });
    app = createDb(pg.uri('neodb_app'), 2);
    await q("insert into iam.users (id, name, mail) values ('kim', '김모델', 'k@example.test')");
    await q("insert into dict.domain_groups (id, src, name, description) values ('G1', 'org', '식별', '번호 · 코드'), ('G2', 'org', '중지', '')");
    await q("insert into dict.domain_classes (id, src, group_id, name, status) values ('C1', 'org', 'G1', '번호', 'active'), ('C2', 'org', 'G1', '옛번호', 'retired')");
    await q("insert into dict.words (id, src, name, abbr, chosung, is_format, domain_class_id) values ('W1', 'org', '번호', 'NO', 'ㅂㅎ', true, 'C1'), ('W2', 'org', '고객', 'CUST', 'ㄱㄱ', false, null)");
    // 사전 신청 — 검수 기준 판 기록 있음(3) · 없음(null), 진행 중 · 끝남
    const doc = (id: string, step: string, checkVer: number | null) =>
      q("insert into appr.documents (id, type, step, line, req, key, why, check_ver, done_at) values ($1, 'dict', $2, '{da}', 'kim', $3, '신청', $4, case when $2 = 'da' then null else now() end)", [id, step, `dict:${id}`, checkVer]);
    await doc('R-OPEN', 'da', 3);
    await doc('R-OLD', 'done', null);
    const item = (d: string, key: string, kind: string, op: string, id: string | null, status = 'pending') =>
      q('insert into appr.doc_items (doc_id, key, seq, kind, op, item_id, item_ver, name, status, after) values ($1, $2, 1, $3, $4, $5, $6, $7, $8, $9)', [d, key, kind, op, id, id ? 1 : null, `이름-${key}`, status, JSON.stringify({ name: `이름-${key}`, n: null })]);
    await item('R-OPEN', 'i1', 'word', 'change', 'W2');
    await item('R-OPEN', 'i2', 'term', 'add', null);
    await item('R-OPEN', 'i3', 'word', 'retire', 'W1');
    for (const k of ['domain', 'entity-term', 'code']) await item('R-OLD', k, k, 'add', null, 'applied');
    await q("insert into appr.doc_history (doc_id, step, act, who) values ('R-OPEN', 'da', 'submit', 'kim')");
    await q("insert into dict.item_reservations (doc_id, item_key, res, kind, item_id, expected_ver) values ('R-OPEN', 'i1', 'edit', 'word', 'W2', 1)");
    await q("insert into dict.item_reservations (doc_id, item_key, res, kind, name_key, abbr_key) values ('R-OPEN', 'i2', 'new', 'term', '이름', 'NM')");
    await insertSnapshot(app.pool, { areaId: await ensureArea(app.pool, { system: 'UP30' }), checkVer: 3 });
    // 엑셀 검증 — 아직 검증 전(0 = 기본값) · 검증함(3)
    const batch = (no: string, status: string, checkVer: number | null) => {
      const sha = hashOf(no);
      return q(`insert into intake.dict_batches (id, no, kind, status, by, file_name, file_key, file_sha256, file_bytes, file_type${checkVer === null ? '' : ', check_ver'})
        values ($1, $2, 'word', $3, 'kim', 'a.xlsx', $4, $5, 10, 'xlsx'${checkVer === null ? '' : `, ${checkVer}`})`, [randomUUID(), no, status, `uploads/2026/12/${sha}.xlsx`, sha]);
    };
    await batch('UP-2026-0001', 'reading', null);
    await batch('UP-2026-0002', 'ready', 3);
    gens = await readJudgeGens(app.db);
    cols0029 = await columnsOf();
    before = await dump();
    await migrate(owner.db, { migrationsFolder: migrations });
    colsNow = await columnsOf();
    after = await dump();
  });
  afterAll(async () => {
    for (const c of [app, owner]) await c?.pool.end();
    await pg?.container.stop();
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  });

  it('시험 자료가 표마다 있다(빈 표끼리 견주지 않는다)', () => {
    for (const [t, rows] of Object.entries(before)) expect(rows.length, t).toBeGreaterThan(0);
  });

  it.each(Object.keys(TABLES))('%s — 행도 값도 그대로', (t) => expect(after[t]).toEqual(before[t]));

  it.each(Object.keys(TABLES))('%s — 0029 칸은 모두 남고, 더한 칸(added)은 올리기 전에 없었다', (t) => {
    expect(cols0029[t]!.length, t).toBeGreaterThan(0);
    expect(colsNow[t]).toEqual(expect.arrayContaining([...cols0029[t]!, ...TABLES[t]!.added]));
    for (const c of TABLES[t]!.added) expect(cols0029[t], `${t}.${c}`).not.toContain(c);
  });

  it('검사 기록의 판 — 없음(null) · 검증 전(0) · 기본 판(3)이 섞인 채 남는다', async () => {
    expect((await q('select id, check_ver from appr.documents order by id')).map((r) => r.check_ver)).toEqual([null, 3]);
    expect((await q('select check_ver from model.snapshots')).map((r) => r.check_ver)).toEqual([3]);
    expect((await q('select check_ver from intake.dict_batches order by no')).map((r) => r.check_ver)).toEqual([0, 3]);
  });

  it('더한 칸은 기본값이고, 저장한 검수 기준이 없으며(= 판 3), 판정 세대는 오르지 않는다', async () => {
    expect(await q('select distinct rev::int from dict.domain_groups')).toEqual([{ rev: 1 }]);
    expect(await q('select distinct description, ver, format_word from dict.domain_classes')).toEqual([{ description: '', ver: 1, format_word: null }]);
    expect(await q('select distinct why from appr.doc_items')).toEqual([{ why: null }]);
    expect(await readRulePolicy(app.db)).toBeNull();
    expect(await readJudgeGens(app.db)).toEqual(gens);
  });

  it('쓰던 것을 이어서 쓸 수 있다 — 예약 해제 · 항목 반려 · 문서 끝냄 · 새 예약의 버전 검사', async () => {
    expect(await pgErr(q("update appr.doc_items set status = 'rejected', reject_why = '중복' where doc_id = 'R-OPEN' and key = 'i3'"))).toBe('ok');
    expect(await pgErr(q("delete from dict.item_reservations where doc_id = 'R-OPEN' and item_key = 'i1'"))).toBe('ok');
    const reserve = (ver: number) => pgErr(q("insert into dict.item_reservations (doc_id, item_key, res, kind, item_id, expected_ver) values ('R-OPEN', 'i1', 'edit', 'word', 'W2', $1)", [ver]));
    expect([await reserve(2), await reserve(1)]).toEqual(['23514 item_reservations_expected_ver', 'ok']);
    expect(await pgErr(q("update appr.documents set step = 'done', done_at = now(), rev = rev + 1 where id = 'R-OPEN'"))).toBe('ok');
  });

  it('마이그레이터를 다시 불러도 그대로다', async () => {
    const n = await applied(), rows = await dump();
    expect(n).toBe((JSON.parse(readFileSync(join(migrations, 'meta', '_journal.json'), 'utf8')) as Journal).entries.length);
    await migrate(owner.db, { migrationsFolder: migrations });
    expect(await applied()).toBe(n);
    expect(await dump()).toEqual(rows);
  });
});
