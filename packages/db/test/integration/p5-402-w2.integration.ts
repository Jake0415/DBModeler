import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Pool } from 'pg';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, type Db } from '../../src/index.js';
import { OUTBOX_TOPICS_DB } from '../../src/schema-appr.js';

// T-P5-402 — 0045: 반영 순번(applied_seq 트리거) · 시스템 컬럼 제외 유형 · outbox 토픽 model.lib_changed. 앱 계정으로 넣고 제약 · 트리거를 본다
const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
type Conn = { db: Db; pool: Pool };

async function pgErr(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) {
    const x = e as { code?: string; constraint?: string };
    return [x.code ?? 'unknown', x.constraint].filter(Boolean).join(' ');
  }
  return 'ok';
}

describe('T-P5-402 0045 — 반영 순번 · 시스템 컬럼 제외 유형 · 공통 엔터티 알림 토픽', () => {
  let pg: RolePg, owner: Conn, app: Conn;
  const item = (doc: string, key: string, seq: number, status: string) =>
    app.pool.query("insert into appr.doc_items (doc_id, key, seq, kind, op, name, status) values ($1, $2, $3, 'word', 'add', $2, $4)", [doc, key, seq, status]);
  const seqOf = async (doc: string, key: string) => (await app.pool.query<{ s: string | null }>('select applied_seq::text s from appr.doc_items where doc_id = $1 and key = $2', [doc, key])).rows[0]!.s;
  beforeAll(async () => {
    pg = await startRolePg();
    owner = createDb(pg.uri('neodb_owner'), 2);
    await migrate(owner.db, { migrationsFolder: migrations });
    app = createDb(pg.uri('neodb_app'), 2);
    await owner.pool.query("insert into iam.users (id, name, mail) values ('tmod', '모델러', 'tmod@example.test')");
    for (const id of ['D1', 'D2']) await app.pool.query("insert into appr.documents (id, type, line, req, key, why) values ($1, 'dict', '{da}', 'tmod', $2, '사전')", [id, `dict:${id}`]);
  });
  afterAll(async () => {
    await app?.pool.end();
    await owner?.pool.end();
    await pg?.container.stop();
  });

  it('[BH-dict-history-024] 항목이 applied가 되는 순간 순번이 늘어나며 매겨지고, 다시 저장해도 바뀌지 않으며 앱이 값을 정할 수 없다', async () => {
    await item('D1', 'a', 1, 'pending');
    await item('D1', 'b', 2, 'pending');
    await item('D2', 'c', 1, 'applied');
    expect(await seqOf('D1', 'a')).toBeNull();
    const c = Number(await seqOf('D2', 'c'));
    await app.pool.query("update appr.doc_items set status = 'applied' where doc_id = 'D1' and key = 'b'");
    await app.pool.query("update appr.doc_items set status = 'applied' where doc_id = 'D1' and key = 'a'");
    const b = Number(await seqOf('D1', 'b')), a = Number(await seqOf('D1', 'a'));
    expect([c < b, b < a]).toEqual([true, true]);
    await app.pool.query("update appr.doc_items set applied_seq = 1, name = 'x' where doc_id = 'D1' and key = 'a'");
    expect(Number(await seqOf('D1', 'a'))).toBe(a);
    await app.pool.query("insert into appr.doc_items (doc_id, key, seq, kind, op, name, status, applied_seq) values ('D1', 'z', 9, 'word', 'add', 'z', 'pending', 77)");
    expect(await seqOf('D1', 'z')).toBeNull();
  });

  it('시스템 컬럼 제외 유형 — 기본 빈 배열, external · virtual · retired만', async () => {
    await app.pool.query("insert into catalog.system_columns (id, cols) values (1, '[]'::jsonb) on conflict (id) do nothing");
    expect((await app.pool.query<{ x: string[] }>('select excl_types x from catalog.system_columns')).rows[0]!.x).toEqual([]);
    expect(await pgErr(app.pool.query("update catalog.system_columns set excl_types = '{external,virtual,retired}'"))).toBe('ok');
    expect(await pgErr(app.pool.query("update catalog.system_columns set excl_types = '{normal}'"))).toBe('23514 system_columns_excl_ck');
    expect(await pgErr(app.pool.query("update catalog.system_columns set excl_types = array[null]::text[]"))).toBe('23514 system_columns_excl_ck');
  });

  // 0045 시점에는 막았고(TP5402-01), 0046(T-P5-404 · 606c5fff)이 발행(api model-effects · entity-library/lib-changed) · worker 처리기(jobs/index · notify/handlers)와 함께 켰다
  it('[BH-model-552] outbox 토픽 model.lib_changed — 0046(T-P5-404)이 발행 · 처리기와 함께 켰다(TP5402-01, 처리기 없는 토픽이 전달 완료로 사라지지 않게) · 모르는 토픽은 여전히 거부', async () => {
    expect(OUTBOX_TOPICS_DB).toContain('model.lib_changed');
    const jobs = readFileSync(fileURLToPath(new URL('../../../../apps/worker/src/jobs/index.ts', import.meta.url)), 'utf8');
    expect(jobs).toContain("'model.lib_changed': notify['model.lib_changed']");
    expect(await pgErr(app.pool.query("insert into outbox.events (biz_key, topic, payload) values ('lib:a:2', 'model.lib_changed', '{}'::jsonb)"))).toBe('ok');
    expect(await pgErr(app.pool.query("insert into outbox.events (biz_key, topic, payload) values ('x:1', 'model.nope', '{}'::jsonb)"))).toBe('23514 events_topic_ck');
  });
});
