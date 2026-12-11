import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Pool } from 'pg';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, type Db } from '../../src/index.js';
import { loadCommonEdition, unpackEdition, type PackedEdition } from '../../src/dict-seed.js';

// T-P3-601 0034 — ① 새 설치: 시드가 판을 보관 ② 업그레이드: 쓰던 공통 사전을 판으로 보관 · 값 그대로 ③ 제약 · 권한
const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
const seed = () => unpackEdition(JSON.parse(readFileSync(new URL('../../seed-data/common-2025.11.json', import.meta.url), 'utf8')) as PackedEdition);
type Conn = { db: Db; pool: Pool };

function upTo(last: number): string {
  const dir = mkdtempSync(join(tmpdir(), `neodb-${last}-`));
  cpSync(migrations, dir, { recursive: true });
  const file = join(dir, 'meta', '_journal.json');
  const j = JSON.parse(readFileSync(file, 'utf8')) as { entries: Array<{ idx: number; tag: string }> };
  for (const e of j.entries.filter((x) => x.idx > last)) rmSync(join(dir, `${e.tag}.sql`));
  j.entries = j.entries.filter((x) => x.idx <= last);
  writeFileSync(file, JSON.stringify(j));
  return dir;
}
async function err(p: Promise<unknown>): Promise<string> {
  try { await p; return 'ok'; } catch (e) {
    const x = e as { code?: string; constraint?: string };
    return [x.code ?? String(e), x.constraint].filter(Boolean).join(' ');
  }
}
const start = async (): Promise<{ pg: RolePg; owner: Conn; app: Conn }> => {
  const pg = await startRolePg();
  return { pg, owner: createDb(pg.uri('neodb_owner'), 1), app: createDb(pg.uri('neodb_app'), 2) };
};
const stop = async (x: { pg: RolePg; owner: Conn; app: Conn } | undefined) => {
  await Promise.all([x?.owner.pool.end(), x?.app.pool.end()]);
  await x?.pg.container.stop();
};

describe('새 설치 — 시드가 판을 보관한다', () => {
  let x: Awaited<ReturnType<typeof start>>;
  const q = async (s: string, v: unknown[] = []) => (await x.app.pool.query(s, v)).rows as Array<Record<string, unknown>>;
  beforeAll(async () => {
    x = await start();
    await migrate(x.owner.db, { migrationsFolder: migrations });
    await loadCommonEdition(x.owner.db, seed());
    await x.owner.pool.query(`insert into iam.users (id, name, mail) values ('da', 'DA', 'da@test.invalid')`);
  }, 300_000);
  afterAll(() => stop(x));

  it('공통 항목 전부가 판에 있다 — 종류별 수 = 시드 수', async () => {
    expect(await q(`select kind, count(*)::int as n from dict.edition_items where edition_ver = '2025.11' group by 1 order by 1`)).toEqual([
      { kind: 'code', n: 59 }, { kind: 'domain', n: 129 }, { kind: 'term', n: 13176 }, { kind: 'word', n: 3284 },
    ]);
    const [t] = await q(`select e.data, d.name as dom from dict.edition_items e join dict.terms t on t.id = e.item_id join dict.domains d on d.id = t.domain_id where e.kind = 'term' order by e.item_id limit 1`);
    expect((t!.data as { domain: string }).domain).toBe(t!.dom);
    expect((await q(`select data->'values' as v from dict.edition_items where kind = 'code' and jsonb_array_length(data->'values') > 0 order by item_id limit 1`))[0]!.v).toEqual(expect.arrayContaining([expect.objectContaining({ value: expect.any(String), meaning: expect.any(String), status: 'active' })]));
  });
  it('보관한 판은 고치거나 지울 수 없다 · 두 번 보관해도 그대로 · 없는 판은 오류', async () => {
    expect(await err(x.owner.pool.query(`update dict.edition_items set name = 'x' where item_id = 'W-C0001'`))).not.toBe('ok');
    expect(await err(x.owner.pool.query(`delete from dict.edition_items where item_id = 'W-C0001'`))).not.toBe('ok');
    expect(await err(q(`update dict.edition_items set name = 'x'`))).toBe('42501');
    expect(await q(`select dict.archive_edition('2025.11') as n`)).toEqual([{ n: 0 }]);
    expect(await err(q(`select dict.archive_edition('1999.01')`))).toContain('23503');
  });
  it('[01] 앱은 판에 직접 넣을 수 없다 · 일부만 남은 판은 보관됐다고 하지 않는다 · 지난 판은 보관하지 않는다', async () => {
    expect(await err(q(`insert into dict.edition_items (edition_ver, kind, item_id, name, abbr, retired, data) values ('2025.11', 'word', 'X', 'x', '', false, '{}')`))).toBe('42501');
    const ed = (ver: string, round: number) => q(`insert into dict.common_editions (ver, round, base_date, words, terms, entity_terms, domains, codes, source_hash) values ($1, $2, '2026-05-01', 0, 0, 0, 0, 0, $1)`, [ver, round]);
    expect((await q(`select archived_n from dict.common_editions where ver = '2025.11'`))[0]).toEqual({ archived_n: 16648 });
    await ed('2026.05', 9);
    // 소유 계정이 한 건만 넣은 판 — 보관됐다고 하지 않고 멈춘다
    await x.owner.pool.query(`insert into dict.edition_items (edition_ver, kind, item_id, name, abbr, retired, data) values ('2026.05', 'word', 'X', 'x', '', false, '{}')`);
    expect(await err(q(`select dict.archive_edition('2026.05')`))).toBe('55000');
    await ed('2026.06', 10);
    expect(await err(q(`select dict.archive_edition('2026.05')`))).toBe('55000');
    expect(await q(`select dict.archive_edition('2026.06') as n`)).toEqual([{ n: 16648 }]);
    await x.owner.pool.query(`update dict.common_editions set archived_n = 1 where ver = '2026.06'`);
    expect(await err(q(`select dict.archive_edition('2026.06')`))).toBe('55000');
  });
  it('[01] 앱은 보관한 수(archived_n) · 판 표기(ver)를 고칠 수 없고 다른 칸은 고친다 · 함수의 search_path는 pg_temp로 끝난다', async () => {
    expect(await err(q(`update dict.common_editions set archived_n = 1 where ver = '2025.11'`))).toBe('42501');
    expect(await err(q(`update dict.common_editions set archived_n = null where ver = '2025.11'`))).toBe('42501');
    expect(await err(q(`update dict.common_editions set ver = '2025.12' where ver = '2025.11'`))).toBe('42501');
    expect(
      await err(q(`update dict.common_editions set round = round, base_date = base_date, words = words, terms = terms, entity_terms = entity_terms, domains = domains, codes = codes, source_hash = source_hash, loaded_at = loaded_at, doc_id = doc_id where ver = '2025.11'`)),
    ).toBe('ok');
    expect(await q(`select proconfig from pg_proc where oid = 'dict.archive_edition(text)'::regprocedure`)).toEqual([{ proconfig: ['search_path=pg_catalog, dict, pg_temp'] }]);
  });
  it('[03] 보관한 코드값에 유효기간이 있다', async () => {
    const [r] = await q(`select data->'values'->0 as v from dict.edition_items where kind = 'code' and jsonb_array_length(data->'values') > 0 order by item_id limit 1`);
    expect(r!.v).toMatchObject({ validFrom: null, validTo: null });
  });
  it('[11] 판의 문서는 있는 결재 문서여야 한다', async () => expect(await err(q(`update dict.common_editions set doc_id = 'NO' where ver = '2025.11'`))).toBe('23503 common_editions_doc_fk'));

  const batch = (o: Record<string, unknown> = {}) => {
    const r: Record<string, unknown> = { id: randomUUID(), no: `CE-2026-${String(Math.floor(Math.random() * 1e8)).padStart(4, '0')}`, status: 'ready', ver: '2026.05', base_ver: '2025.11', by: 'da', file_name: 'a.xlsx', file_key: 'k', file_sha256: 'a'.repeat(64), file_bytes: 1, ...o };
    const k = Object.keys(r);
    return { id: r.id as string, run: () => q(`insert into intake.common_batches (${k.join(', ')}) values (${k.map((_x, i) => `$${i + 1}`).join(', ')})`, Object.values(r)) };
  };
  const SUB = { status: 'submitted', submitted_at: '2026-01-01', round: 9, token: 'b'.repeat(64) };
  it('묶음 제약 — 판 표기 · 지금 판보다 새 판 · 신청 · 반영 상태', async () => {
    for (const [o, c] of [[{ ver: '2026.13' }, 'ver'], [{ ver: '2025.11' }, 'ver'], [{ no: 'X' }, 'no'], [{ status: 'submitted' }, 'submit'], [{ ...SUB, round: null }, 'submit'],[{ apply_state: 'queued' }, 'apply'], [{ ...SUB, apply_state: 'done' }, 'apply'], [{ rows_done: 2, rows_total: 1 }, 'rows'], [{ file_sha256: 'x' }, 'hash']] as const)
      expect(await err(batch(o).run()), JSON.stringify(o)).toBe(`23514 common_batches_${c}_ck`);
    for (const o of [{}, SUB, { ...SUB, apply_state: 'queued', apply_run: 1 }, { ...SUB, apply_state: 'done', applied_at: '2026-01-02' }, { base_ver: null }]) expect(await err(batch(o).run()), JSON.stringify(o)).toBe('ok');
  });
  it('[BH-std-common-038] 행 제약 — 충돌한 행은 고를 수 없다 · 같은 열쇠는 하나', async () => {
    const b = batch();
    await b.run();
    const row = (n: number, o: Record<string, unknown> = {}) => {
      const r: Record<string, unknown> = { batch_id: b.id, n, key: `k${n}`, change: 'add', kind: 'word', name: '가', picked: true, ...o };
      const k = Object.keys(r);
      return err(q(`insert into intake.common_batch_rows (${k.join(', ')}) values (${k.map((_x, i) => `$${i + 1}`).join(', ')})`, Object.values(r)));
    };
    expect([await row(1), await row(2, { level: 'warn' }), await row(3, { level: 'block', picked: false })]).toEqual(['ok', 'ok', 'ok']);
    expect(await row(4, { level: 'block' })).toBe('23514 common_batch_rows_pick_ck');
    expect(await row(5, { key: 'k1' })).toBe('23505 common_batch_rows_key_uq');
    expect(await row(6, { change: 'change' })).toBe('23514 common_batch_rows_ref_ck');
    expect(await row(7, { missing: true })).toBe('23514 common_batch_rows_ref_ck');
    expect(await err(q(`update intake.common_batch_rows set picked = true where batch_id = $1 and n = 3`, [b.id]))).toBe('23514 common_batch_rows_pick_ck');
    expect(await err(q(`delete from intake.common_batches where id = $1`, [b.id]))).toBe('42501');
  });
  it('[BH-std-common-029] 진행 중인 공통표준 신청은 하나 — 바구니 이름으로 흉내 낼 수 없다', async () => {
    const doc = (id: string, key: string, batchId: string | null, step = 'da') =>
      err(q(`insert into appr.documents (id, type, line, req, key, why, step, done_at, common_batch_id) values ($1, 'dict', '{da}', 'da', $2, '사유', $3, case when $3::text = 'da' then null else now() end, $4)`, [id, key, step, batchId]));
    const a = batch(SUB), c = batch(SUB);
    await a.run(); await c.run();
    expect(await doc('D0', 'common:edition', a.id, 'rejected')).toBe('ok');
    expect(await doc('D1', 'common:edition', a.id)).toBe('ok');
    expect(await doc('D2', 'common:edition', c.id)).toBe('23505 documents_key_open_uq');
    expect(await doc('D3', 'common:edition', null)).toBe('23514 documents_common_ck');
    expect(await doc('D4', 'dict:x', c.id)).toBe('23514 documents_common_ck');
    expect(await doc('D5', 'dict:common', null)).toBe('ok');
  });
  it('저장한 분석 — 사용자 · 영역마다 하나, 영역을 지우면 함께 지워진다', async () => {
    const area = randomUUID();
    expect(await err(q(`insert into model.term_drafts (user_id, area_id, body) values ('da', $1, '{"v":2}')`, [area]))).toBe('23503 term_drafts_area_fk');
    const cols = (await x.owner.pool.query(`select confdeltype as d from pg_constraint where conname in ('term_drafts_area_fk', 'term_drafts_user_fk')`)).rows;
    expect(cols).toEqual([{ d: 'c' }, { d: 'c' }]);
    expect(await err(q(`insert into model.term_drafts (user_id, area_id, body) values ('da', $1, '{"v":1}')`, [area]))).toBe('23514 term_drafts_body_ck');
    expect(await err(q(`insert into model.term_drafts (user_id, area_id, body) values ('da', $1, '{}')`, [area]))).toBe('23514 term_drafts_body_ck');
    expect(await err(q(`delete from model.term_drafts`))).toBe('ok');
  });
  it('번호 시퀀스를 앱이 쓴다', async () => expect(await q(`select nextval('intake.common_batch_no_seq')::int as n`)).toEqual([{ n: 1 }]));
});

describe('0033 → 0034 업그레이드 — 쓰던 사전', () => {
  let x: Awaited<ReturnType<typeof start>>;
  let tmp: string;
  const q = async (s: string) => (await x.app.pool.query(s)).rows as Array<Record<string, unknown>>;
  let before: unknown, after: unknown;
  const dump = async () => [
    await q(`select ver, round, words, source_hash from dict.common_editions order by ver`), await q('select * from dict.words order by id'), await q('select * from dict.domains order by id'),
    await q('select * from dict.terms order by id'), await q('select * from dict.codes order by id'), await q(`select id, key, step, rev from appr.documents order by id`),
  ];
  beforeAll(async () => {
    x = await start();
    tmp = upTo(33);
    await migrate(x.owner.db, { migrationsFolder: tmp });
    const o = (s: string) => x.owner.pool.query(s);
    await o(`insert into dict.common_editions (ver, round, base_date, words, terms, entity_terms, domains, codes, source_hash) values ('2025.11', 8, '2025-11-01', 2, 1, 0, 1, 1, 'h')`);
    await o(`insert into dict.domain_groups (id, src, name) values ('G1', 'common', '코드')`);
    await o(`insert into dict.domain_classes (id, src, group_id, name) values ('K1', 'common', 'G1', '코드')`);
    await o(`insert into dict.words (id, src, edition_ver, name, abbr, chosung, status, is_format, domain_class_id, synonyms) values ('W-C0001', 'common', '2025.11', '코드', 'CD', '', 'active', true, 'K1', '{부호}'), ('W-C0002', 'common', '2025.11', '옛말', 'OLD', '', 'retired', false, null, '{}')`);
    await o(`insert into dict.words (id, src, name, abbr, chosung) values ('W-O0001', 'org', '기관말', 'ORG', '')`);
    await o(`insert into dict.domains (id, src, edition_ver, name, chosung, data_type, length, group_id, class_id) values ('D-C001', 'common', '2025.11', '코드C2', '', 'CHAR', 2, 'G1', 'K1')`);
    await o(`insert into dict.codes (id, src, edition_ver, name, abbr, chosung, domain_id, org_name) values ('C-S001', 'common', '2025.11', '성별', 'SEX', '', 'D-C001', '통계청')`);
    await o(`insert into dict.code_values (code_id, value, meaning, sort) values ('C-S001', '02', '여', 2), ('C-S001', '01', '남', 1)`);
    await o(`insert into dict.terms (id, src, edition_ver, name, abbr, chosung, domain_id, code_id) values ('T-C00001', 'common', '2025.11', '성별코드', 'SEX_CD', '', 'D-C001', 'C-S001')`);
    await o(`insert into appr.documents (id, type, line, req, key, why, step) values ('A1', 'dict', '{da}', 'kim', 'dict:common', '사유', 'da')`);
    before = await dump();
    await migrate(x.owner.db, { migrationsFolder: migrations });
    after = await dump();
  }, 300_000);
  afterAll(async () => {
    await stop(x);
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  });
  it('쓰던 값은 그대로다', () => expect(after).toEqual(before));
  it('지금 공통 사전이 그 판으로 보관된다 — 기관 항목은 빼고, 중지한 항목은 표시', async () => {
    expect(await q(`select kind, item_id, name, retired from dict.edition_items order by kind, item_id`)).toEqual([
      { kind: 'code', item_id: 'C-S001', name: '성별', retired: false }, { kind: 'domain', item_id: 'D-C001', name: '코드C2', retired: false },
      { kind: 'term', item_id: 'T-C00001', name: '성별코드', retired: false }, { kind: 'word', item_id: 'W-C0001', name: '코드', retired: false }, { kind: 'word', item_id: 'W-C0002', name: '옛말', retired: true },
    ]);
    const data = Object.fromEntries((await q(`select item_id, data from dict.edition_items`)).map((r) => [r.item_id, r.data]));
    expect(data['W-C0001']).toEqual({ eng: '', description: '', isFormat: true, domainClass: '코드', synonyms: ['부호'], forbidden: [], enactRound: '' });
    expect(data['D-C001']).toMatchObject({ group: '코드', domainClass: '코드', dataType: 'CHAR', length: 2, scale: null });
    expect(data['T-C00001']).toMatchObject({ domain: '코드C2', code: '성별' });
    expect(data['C-S001']).toMatchObject({ domain: '코드C2', orgName: '통계청', values: [{ value: '01', meaning: '남', sort: 1, status: 'active', parentValue: null }, { value: '02', meaning: '여' }] });
  });
});
