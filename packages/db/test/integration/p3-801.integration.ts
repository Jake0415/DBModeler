import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Pool } from 'pg';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, type Db } from '../../src/index.js';

// T-P3-801 0032 — 도메인 개인정보 구분 · 법정 근거(D-111 5): ① 새 설치 ② 쓰던 DB 업그레이드 ③ 옛 칸만 쓰는 앱과 새 칸을 쓰는 앱이 섞여도 어긋나지 않음
const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
type Conn = { db: Db; pool: Pool };
type Row = Record<string, unknown>;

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
  const j = JSON.parse(readFileSync(file, 'utf8')) as { entries: Array<{ idx: number; tag: string }> };
  for (const e of j.entries.filter((x) => x.idx > last)) rmSync(join(dir, `${e.tag}.sql`));
  j.entries = j.entries.filter((x) => x.idx <= last);
  writeFileSync(file, JSON.stringify(j));
  return dir;
}
const add = (c: Conn, id: string, o: Row = {}) => {
  const r: Row = { id, src: 'org', name: id, chosung: '', data_type: 'VARCHAR', ...o };
  const k = Object.keys(r);
  return c.pool.query(`insert into dict.domains (${k.join(', ')}) values (${k.map((_x, i) => `$${i + 1}`).join(', ')})`, Object.values(r));
};
const set = (c: Conn, id: string, o: Row) => c.pool.query(`update dict.domains set ${Object.keys(o).map((k, i) => `${k} = $${i + 2}`).join(', ')} where id = $1`, [id, ...Object.values(o)]);
const sec = async (c: Conn, id: string) => {
  const r = (await c.pool.query('select personal, privacy_kind, privacy_basis from dict.domains where id = $1', [id])).rows[0] as Row;
  return [r.personal, r.privacy_kind, r.privacy_basis];
};

function cases(name: string, get: () => Conn) {
  describe(name, () => {
    it('새 칸의 기본값은 없음', async () => {
      await add(get(), 'N1');
      expect(await sec(get(), 'N1')).toEqual([false, 'none', null]);
    });
    it('옛 칸(personal)만 쓰는 앱 — 넣기 · 켜기 · 끄기에서 구분이 따라온다', async () => {
      const c = get();
      await add(c, 'O1', { personal: true });
      await add(c, 'O2', { personal: true, protect_level: '민감정보' });
      expect([await sec(c, 'O1'), await sec(c, 'O2')]).toEqual([[true, 'general', null], [true, 'sensitive', null]]);
      await set(c, 'O1', { personal: false });
      expect(await sec(c, 'O1')).toEqual([false, 'none', null]);
      await set(c, 'O1', { personal: true });
      expect(await sec(c, 'O1')).toEqual([true, 'general', null]);
    });
    it('[리뷰 01] 옛 앱이 개인정보는 그대로 두고 보호등급만 바꿔도 구분이 따라온다 — 같은 등급을 다시 쓰면 새 구분을 지킨다', async () => {
      const c = get();
      const kind = async (o: Row) => { await set(c, 'L1', o); return (await sec(c, 'L1'))[1]; };
      await add(c, 'L1', { personal: true });
      expect(await kind({ protect_level: '민감정보' })).toBe('sensitive');
      expect(await kind({ protect_level: '고유식별정보', personal: true })).toBe('unique');
      expect(await kind({ protect_level: null })).toBe('general');
      // 새 앱이 구분을 정한 뒤 — 같은 등급을 다시 쓰기 · 구분과 상관없는 등급은 구분을 바꾸지 않는다
      await kind({ protect_level: '민감정보' });
      expect(await kind({ privacy_kind: 'unique' })).toBe('unique');
      expect(await kind({ protect_level: ' 민감정보 ', personal: true, description: '다시 저장' })).toBe('unique');
      expect(await kind({ protect_level: '2등급' })).toBe('unique');
      expect(await kind({ protect_level: '3등급' })).toBe('unique');
      expect(await kind({ protect_level: '민감정보' })).toBe('sensitive');
      // 구분과 등급을 함께 바꾸면 구분이 먼저, 개인정보가 아니면 등급을 바꿔도 없음
      expect(await kind({ privacy_kind: 'general', protect_level: '고유식별정보' })).toBe('general');
      expect(await kind({ personal: false })).toBe('none');
      expect(await kind({ protect_level: '민감정보' })).toBe('none');
    });
    it('새 칸을 쓰는 앱 — 옛 칸이 따라오고, 옛 앱이 같은 값을 다시 써도 구분이 남는다', async () => {
      const c = get();
      await add(c, 'K1', { privacy_kind: 'unique', privacy_basis: ' 개인정보 보호법 제24조 ' });
      expect(await sec(c, 'K1')).toEqual([true, 'unique', '개인정보 보호법 제24조']);
      await set(c, 'K1', { personal: true, encrypted: true, encrypt_method: '양방향' });
      expect(await sec(c, 'K1')).toEqual([true, 'unique', '개인정보 보호법 제24조']);
      await set(c, 'K1', { privacy_kind: 'sensitive', privacy_basis: '  ' });
      expect(await sec(c, 'K1')).toEqual([true, 'sensitive', null]);
      await set(c, 'K1', { privacy_kind: 'none', privacy_basis: '남은 근거' });
      expect(await sec(c, 'K1')).toEqual([false, 'none', null]);
    });
    it('모르는 구분 · 긴 근거는 막는다', async () => {
      const c = get();
      expect(await pgErr(add(c, 'X0', { privacy_kind: 'general', privacy_basis: '😀'.repeat(500) }))).toBe('ok');
      expect(await pgErr(add(c, 'X1', { privacy_kind: 'secret' }))).toBe('23514 domains_privacy_ck');
      expect(await pgErr(add(c, 'X2', { privacy_kind: null }))).toBe('23502');
      expect(await pgErr(add(c, 'X3', { privacy_kind: 'general', privacy_basis: 'x'.repeat(501) }))).toBe('23514 domains_privacy_basis_ck');
    });
  });
}

describe('0032 새 설치', () => {
  let box: RolePg, owner: Conn, app: Conn;
  beforeAll(async () => {
    box = await startRolePg();
    owner = createDb(box.uri('neodb_owner'), 1);
    await migrate(owner.db, { migrationsFolder: migrations });
    app = createDb(box.uri('neodb_app'), 2);
  });
  afterAll(async () => {
    for (const c of [app, owner]) await c?.pool.end();
    await box?.container.stop();
  });
  cases('앱 계정으로 쓰기', () => app);

  it('트리거가 없어도 어긋난 값은 들어가지 않는다(검사)', async () => {
    await owner.pool.query('alter table dict.domains disable trigger domains_privacy_sync');
    expect(await pgErr(add(owner, 'Z1', { personal: true }))).toBe('23514 domains_privacy_ck');
    expect(await pgErr(add(owner, 'Z2', { privacy_kind: 'general' }))).toBe('23514 domains_privacy_ck');
    await owner.pool.query('alter table dict.domains enable trigger domains_privacy_sync');
  });
});

describe('0031 → 0032 업그레이드', () => {
  let box: RolePg, owner: Conn, app: Conn, tmp: string;
  let before: unknown[], after: unknown[];
  const dump = async () => (await owner.pool.query("select to_jsonb(d) - 'privacy_kind' - 'privacy_basis' r from dict.domains d order by id")).rows.map((x: { r: unknown }) => x.r);
  beforeAll(async () => {
    box = await startRolePg();
    owner = createDb(box.uri('neodb_owner'), 1);
    tmp = upTo(31);
    await migrate(owner.db, { migrationsFolder: tmp });
    app = createDb(box.uri('neodb_app'), 2);
    await add(app, 'U1');
    await add(app, 'U2', { personal: true });
    await add(app, 'U3', { personal: true, protect_level: ' 민감정보 ', encrypted: true, encrypt_method: '양방향(ARIA)' });
    await add(app, 'U4', { personal: false, protect_level: '민감정보' });
    await add(app, 'U5', { personal: true, protect_level: '2등급', encrypted: true, status: 'retired' });
    await add(app, 'U6', { personal: true, protect_level: '고유식별정보' });
    before = await dump();
    await migrate(owner.db, { migrationsFolder: migrations });
    after = await dump();
  });
  afterAll(async () => {
    for (const c of [app, owner]) await c?.pool.end();
    await box?.container.stop();
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  });

  it('쓰던 값은 그대로 남는다(암호화 · 방법 · 보호등급 · 버전)', () => {
    expect(before).toHaveLength(6);
    expect(after).toEqual(before);
  });
  it('개인정보 = 예 → 일반, 보호등급이 민감정보면 민감 · 고유식별정보면 고유식별(D-111 5)', async () => {
    const got = await Promise.all(['U1', 'U2', 'U3', 'U4', 'U5', 'U6'].map(async (id) => (await sec(app, id))[1]));
    expect(got).toEqual(['none', 'general', 'sensitive', 'none', 'general', 'unique']);
  });
  cases('올린 뒤 이어서 쓰기', () => app);
  it('다시 불러도 그대로다', async () => {
    const rows = await dump();
    await migrate(owner.db, { migrationsFolder: migrations });
    expect(await dump()).toEqual(rows);
  });
});
