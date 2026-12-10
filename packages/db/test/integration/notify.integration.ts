import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, writeNotifications, type Db, type NotificationInsert } from '../../src/index.js';

// T-P3-701 마이그레이션 0027 — 0026까지 쓰던 DB를 올려도 outbox 행은 그대로, notify 표의 제약 · 중복 막기 · 신호 · 권한.
const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
type Conn = { db: Db; pool: pg.Pool };

function upTo0026(): string {
  const dir = mkdtempSync(join(tmpdir(), 'neodb-0026-'));
  cpSync(migrations, dir, { recursive: true });
  const f = join(dir, 'meta', '_journal.json');
  const j = JSON.parse(readFileSync(f, 'utf8')) as { entries: Array<{ idx: number; tag: string }> };
  for (const e of j.entries.filter((x) => x.idx > 26)) rmSync(join(dir, `${e.tag}.sql`));
  j.entries = j.entries.filter((x) => x.idx <= 26);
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

const row = (o: Partial<NotificationInsert> = {}): NotificationInsert => ({ userId: 'n1', kind: 'appr', eventKey: 'appr:D-1:1:notify#appr', title: '제목', body: '본문', href: '/approvals?doc=D-1', targetKind: 'doc', docId: 'D-1', areaId: null, systemCode: null, ...o });

describe('0026 → 0027 notify', () => {
  let box: RolePg;
  let owner: Conn;
  let app: Conn;
  let ro: Conn;
  let tmp: string;
  const put = (...rows: NotificationInsert[]) => app.db.transaction((tx) => writeNotifications(tx, rows));

  beforeAll(async () => {
    box = await startRolePg();
    owner = createDb(box.uri('neodb_owner'), 2);
    tmp = upTo0026();
    await migrate(owner.db, { migrationsFolder: tmp });
    app = createDb(box.uri('neodb_app'), 2);
    ro = createDb(box.uri('neodb_ro'), 1);
    await app.pool.query("insert into outbox.events (biz_key, topic) values ('old:1', 'appr.notify')");
    expect(await pgErr(app.pool.query("insert into outbox.events (biz_key, topic) values ('x', 'model.work')"))).toBe('23514 events_topic_ck');
    await migrate(owner.db, { migrationsFolder: migrations });
    await owner.pool.query("insert into iam.users (id, name, mail) values ('n1', '가', 'n1@t'), ('n2', '나', 'n2@t')");
  }, 180_000);

  afterAll(async () => {
    await Promise.all([owner?.pool.end(), app?.pool.end(), ro?.pool.end()]);
    await box?.container.stop();
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  });

  it('[MD-27] 옛 outbox 행은 그대로 · 새 토픽 셋이 들어가고 모르는 토픽은 막힌다', async () => {
    for (const t of ['model.work', 'model.restore_all', 'job.done', 'dict.applied', 'intake.read']) expect(await pgErr(app.pool.query('insert into outbox.events (biz_key, topic) values ($1, $1)', [t])), t).toBe('ok');
    expect(await pgErr(app.pool.query("insert into outbox.events (biz_key, topic) values ('y', 'nope')"))).toBe('23514 events_topic_ck');
    expect((await app.pool.query("select topic from outbox.events where biz_key = 'old:1'")).rows).toEqual([{ topic: 'appr.notify' }]);
  });

  it('[MD-27] 같은 사람 · 같은 업무 키는 한 번만 — 두 번째 전달은 넣지 않고 다른 사람에게는 들어간다', async () => {
    expect(await put(row())).toEqual([{ id: expect.stringMatching(/^\d+$/), userId: 'n1' }]);
    expect(await put(row({ title: '다시' }), row({ userId: 'n2' }))).toEqual([{ id: expect.any(String), userId: 'n2' }]);
    expect((await app.pool.query("select title from notify.notifications where user_id = 'n1'")).rows).toEqual([{ title: '제목' }]);
    expect(await put()).toEqual([]);
  });

  it('[MD-27] 없는(지워진) 사용자에게는 건너뛴다 — 나머지는 들어간다(묶음 전체가 실패하지 않음)', async () => {
    expect((await put(row({ userId: 'gone', eventKey: 'k:gone' }), row({ eventKey: 'k:gone' }))).map((x) => x.userId)).toEqual(['n1']);
  });

  it('[ARCH-13.6] 커밋될 때만 신호(neodb_notify)가 나간다 — 받는 사람 · 알림 id', async () => {
    const c = new pg.Client({ connectionString: box.uri('neodb_app') });
    await c.connect();
    const got: string[] = [];
    c.on('notification', (m) => got.push(m.payload ?? ''));
    await c.query('listen neodb_notify');
    await expect(app.db.transaction(async (tx) => { await writeNotifications(tx, [row({ eventKey: 'k:rb' })]); throw new Error('되돌림'); })).rejects.toThrow('되돌림');
    const [r] = await put(row({ eventKey: 'k:sig' }));
    for (let i = 0; i < 40 && got.length === 0; i++) await new Promise((ok) => setTimeout(ok, 50));
    await c.end();
    expect(got.map((g) => JSON.parse(g))).toEqual([{ userId: 'n1', id: r!.id }]);
  });

  it('제약 — 모르는 종류 · 바깥 주소 · 대상 모양 · 빈 제목', async () => {
    expect(await pgErr(put(row({ eventKey: 'c1', kind: 'x' as never })))).toBe('23514 notifications_kind_ck');
    for (const [i, href] of ['https://evil.test', '//evil.test', '/\\evil.test', 'javascript:x'].entries()) expect(await pgErr(put(row({ eventKey: `c2${i}`, href }))), href).toBe('23514 notifications_href_ck');
    expect(await pgErr(put(row({ eventKey: 'c3', docId: null })))).toBe('23514 notifications_target_ck');
    expect(await pgErr(put(row({ eventKey: 'c4', targetKind: 'area', docId: null })))).toBe('23514 notifications_target_ck');
    expect(await pgErr(put(row({ eventKey: 'c5', targetKind: 'area', docId: null, areaId: 'a', systemCode: 'ERP' })))).toBe('ok');
    expect(await pgErr(put(row({ eventKey: 'c6', targetKind: 'own', docId: null })))).toBe('ok');
    expect(await pgErr(put(row({ eventKey: 'c7', title: ' ' })))).toBe('23514 notifications_title_ck');
  });

  it('[MD-27] 알림 설정 — 끌 수 있는 종류만(결재 요청 · 공지는 막음) · 저장마다 rev', async () => {
    const ins = (id: string, app_: string, mail = '{}') => app.pool.query('insert into notify.notify_prefs (user_id, app_off, mail_off) values ($1, $2, $3)', [id, app_, mail]);
    expect(await pgErr(ins('n1', '{appr}'))).toBe('23514 notify_prefs_app_off_ck');
    expect(await pgErr(ins('n1', '{sys}'))).toBe('23514 notify_prefs_app_off_ck');
    expect(await pgErr(ins('n1', '{}', '{appr}'))).toBe('23514 notify_prefs_mail_off_ck');
    expect(await pgErr(ins('n1', '{cc,rev}', '{res}'))).toBe('ok');
    expect((await app.pool.query("select rev::int from notify.notify_prefs where user_id = 'n1'")).rows).toEqual([{ rev: 1 }]);
  });

  it('권한 — 앱은 읽음 시각만 고치고(글 · 받는 사람은 못 고침) 보관 기간 정리는 할 수 있다, 읽기 전용은 조회만, 소유는 neodb_owner', async () => {
    expect(await pgErr(app.pool.query("update notify.notifications set read_at = now() where user_id = 'n2'"))).toBe('ok');
    expect(await pgErr(app.pool.query("update notify.notifications set title = 'x'"))).toBe('42501');
    expect(await pgErr(app.pool.query("update notify.notifications set user_id = 'n2'"))).toBe('42501');
    expect(await pgErr(app.pool.query("delete from notify.notifications where created_at < now() - interval '30 days'"))).toBe('ok');
    expect(await pgErr(app.pool.query('delete from notify.notify_prefs'))).toBe('42501');
    expect(await pgErr(ro.pool.query('select 1 from notify.notifications'))).toBe('ok');
    expect(await pgErr(ro.pool.query('delete from notify.notifications'))).toMatch(/^(25006|42501)/);
    expect((await owner.pool.query("select pg_get_userbyid(nspowner) o from pg_namespace where nspname = 'notify'")).rows).toEqual([{ o: 'neodb_owner' }]);
  });

  it('[MD-27] 사용자를 지우면 그 사람의 알림 · 설정만 함께 지워지고, 사용 중지는 그대로 남는다', async () => {
    await owner.pool.query("update iam.users set status = 'stopped' where id = 'n1'");
    expect((await app.pool.query("select count(*)::int n from notify.notifications where user_id = 'n1'")).rows[0].n).toBeGreaterThan(0);
    await owner.pool.query("delete from iam.users where id = 'n1'");
    expect((await app.pool.query("select (select count(*)::int from notify.notifications where user_id = 'n1') a, (select count(*)::int from notify.notify_prefs where user_id = 'n1') b, (select count(*)::int from notify.notifications where user_id = 'n2') c")).rows[0]).toEqual({ a: 0, b: 0, c: 1 });
  });
});
