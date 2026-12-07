import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { eq, sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, type Db } from '../../src/index.js';
import { ownerPreflight } from '../../src/roles.js';
import { insertReservations, isOpenDocKeyConflict, latestApprovalPolicy, reservationConflict, reservationRow, writeOutbox } from '../../src/appr.js';
import { docItems, documents, itemReservations, orgPolicies, outboxEvents, words } from '../../src/schema.js';
import type { Pool } from 'pg';
import { ensureArea, insertSnapshot } from './snapshot-fixture.js';

// T-P2-201 appr · outbox · 예약 스키마(마이그레이션 0005) 통합 시험 — 역할을 만든 컨테이너에 소유 계정으로 마이그레이션한 뒤 역할마다 붙어 본다.
const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
type Conn = { db: Db; pool: Pool };

async function pgErr(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    const x = e as { code?: string; constraint?: string; cause?: { code?: string; constraint?: string } };
    return `${x.code ?? x.cause?.code ?? 'unknown'} ${x.constraint ?? x.cause?.constraint ?? ''}`.trim();
  }
  return 'ok';
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let seq = 0;
const dictDoc = (key: string, o: Partial<typeof documents.$inferInsert> = {}): typeof documents.$inferInsert => ({
  id: `D-${++seq}`, type: 'dict', line: ['da', 'final'], req: 'tmod', key, why: '신규 단어 신청', ...o,
});
const item = (docId: string, key: string, o: Partial<typeof docItems.$inferInsert> = {}): typeof docItems.$inferInsert => ({
  docId, key, seq: 1, kind: 'word', op: 'add', name: '고객', abbr: 'CUST', ...o,
});

describe('appr · outbox · 예약 스키마(0005)', () => {
  let pg: RolePg;
  let su: Conn;
  let owner: Conn;
  let app: Conn;
  let ro: Conn;

  beforeAll(async () => {
    pg = await startRolePg();
    owner = createDb(pg.uri('neodb_owner'), 2);
    await migrate(owner.db, { migrationsFolder: migrations });
    su = createDb(pg.superUri(), 1);
    app = createDb(pg.uri('neodb_app'), 4);
    ro = createDb(pg.uri('neodb_ro'), 1);
  });
  afterAll(async () => {
    for (const c of [su, owner, app, ro]) await c?.pool.end();
    await pg?.container.stop();
  });

  it('[ARCH-13.4][ARCH-13.5] 0005 적용 — appr · outbox 스키마와 표가 neodb_owner 소유 · 소유 사전 점검 통과', async () => {
    const { rows } = await su.pool.query<{ t: string; o: string }>(
      `select n.nspname || '.' || c.relname as t, pg_get_userbyid(c.relowner) as o from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where (n.nspname in ('appr','outbox') or (n.nspname = 'dict' and c.relname = 'item_reservations')) and c.relkind = 'r' order by 1`);
    expect(rows.map((r) => r.t)).toEqual(['appr.doc_history', 'appr.doc_items', 'appr.documents', 'appr.org_policies', 'dict.item_reservations', 'outbox.events']);
    expect(new Set(rows.map((r) => r.o))).toEqual(new Set(['neodb_owner']));
    await expect(ownerPreflight(owner.pool)).resolves.toBeUndefined();
  });

  it('[ARCH-13.4] 같은 key 진행 중 문서 두 번째는 거부(23505 documents_key_open_uq) · 끝난 뒤에는 같은 key 허용', async () => {
    await app.db.insert(documents).values(dictDoc('dict:basket-1'));
    const err = await pgErr(app.db.insert(documents).values(dictDoc('dict:basket-1')));
    expect(err).toBe('23505 documents_key_open_uq');
    try {
      await app.db.insert(documents).values(dictDoc('dict:basket-1'));
    } catch (e) {
      expect(isOpenDocKeyConflict(e)).toBe(true);
    }
    await app.db.update(documents).set({ step: 'withdrawn', doneAt: new Date() }).where(eq(documents.key, 'dict:basket-1'));
    expect(await pgErr(app.db.insert(documents).values(dictDoc('dict:basket-1')))).toBe('ok');
    // 모델 문서는 시스템 스냅샷 · 영역이 필수, 사전 문서는 둘 다 없음 · 사유 1 ~ 1,000자 · 결재선은 da로 시작
    // 0009 뒤: 모델 문서는 제출 사본(snapshot_id · snapshot_hash)도 필수 — documents_snapshot_ck(snapshots.integration.ts)
    const snap = await insertSnapshot(app.pool, { areaId: await ensureArea(app.pool) });
    expect(await pgErr(app.db.insert(documents).values(dictDoc('model:e_hr', { type: 'model', snapshotId: snap.id, snapshotHash: snap.hash })))).toBe('23514 documents_target_ck');
    expect(await pgErr(app.db.insert(documents).values(dictDoc('model:e_hr', { type: 'model', systemCode: 'ERP', area: 'e_hr' })))).toBe('23514 documents_snapshot_ck');
    expect(await pgErr(app.db.insert(documents).values(dictDoc('model:e_hr', { type: 'model', systemCode: 'ERP', area: 'e_hr', snapshotId: snap.id, snapshotHash: snap.hash })))).toBe('ok');
    expect(await pgErr(app.db.insert(documents).values(dictDoc('dict:w', { why: '  ' })))).toBe('23514 documents_why_ck');
    expect(await pgErr(app.db.insert(documents).values(dictDoc('dict:l', { line: ['final'] })))).toBe('23514 documents_line_ck');
  });

  it('[ARCH-13.4][MD-01] 서로 다른 신청의 같은 신규 항목 예약 — 동시 두 트랜잭션 중 하나만 성공(23505 item_reservations_new_uq)', async () => {
    const d1 = dictDoc('dict:race-1');
    const d2 = dictDoc('dict:race-2');
    await app.db.insert(documents).values([d1, d2]);
    await app.db.insert(docItems).values([item(d1.id!, 'i1'), item(d2.id!, 'i1', { name: '고 객', abbr: 'cust' })]);
    const key = { res: 'new' as const, kind: 'word' as const, nameKey: '고객', abbrKey: 'CUST' };
    const reserve = (docId: string) =>
      app.db.transaction(async (tx) => {
        await insertReservations(tx, [reservationRow(docId, 'i1', key)]);
        await sleep(300); // 두 트랜잭션이 겹치게 — 두 번째는 첫 번째 커밋까지 기다렸다가 고유 위반
      });
    const out = await Promise.allSettled([reserve(d1.id!), reserve(d2.id!)]);
    expect(out.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const rejected = out.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    expect(reservationConflict(rejected?.reason)).toBe('duplicate');
    const { rows } = await app.pool.query('select count(*)::int as n from dict.item_reservations where name_key = $1', ['고객']);
    expect(rows[0].n).toBe(1);
    // 이름만 같고 약어가 다르면 예약은 따로(MD-01 — 사유와 허용은 신청 검사 몫)
    await app.db.insert(docItems).values(item(d2.id!, 'i2', { abbr: 'CSTMR' }));
    expect(await pgErr(app.db.transaction((tx) => insertReservations(tx, [reservationRow(d2.id!, 'i2', { ...key, abbrKey: 'CSTMR' })])))).toBe('ok');
  });

  it('[ARCH-13.4] 수정 예약 — 기대 버전이 항목의 지금 버전과 다르면 거부(23514 item_reservations_expected_ver) · 같은 항목 두 번째 수정 예약 거부', async () => {
    await owner.db.insert(words).values({ id: 'W-ED1', src: 'org', name: '편집', abbr: 'EDIT', chosung: 'ㅍㅈ', ver: 2 });
    const d1 = dictDoc('dict:edit-1');
    const d2 = dictDoc('dict:edit-2');
    await app.db.insert(documents).values([d1, d2]);
    await app.db.insert(docItems).values([
      item(d1.id!, 'e1', { op: 'change', itemId: 'W-ED1', itemVer: 1 }),
      item(d1.id!, 'e2', { op: 'change', itemId: 'W-ED1', itemVer: 2, seq: 2 }),
      item(d2.id!, 'e1', { op: 'retire', itemId: 'W-ED1', itemVer: 2 }),
      item(d2.id!, 'e9', { op: 'delete', itemId: 'W-NONE', itemVer: 1, seq: 2 }),
    ]);
    const stale = await pgErr(app.db.insert(itemReservations).values(reservationRow(d1.id!, 'e1', { res: 'edit', kind: 'word', itemId: 'W-ED1', expectedVer: 1 })));
    expect(stale).toBe('23514 item_reservations_expected_ver');
    try {
      await app.db.insert(itemReservations).values(reservationRow(d1.id!, 'e1', { res: 'edit', kind: 'word', itemId: 'W-ED1', expectedVer: 1 }));
    } catch (e) {
      expect(reservationConflict(e)).toBe('stale');
    }
    expect(await pgErr(app.db.insert(itemReservations).values(reservationRow(d2.id!, 'e9', { res: 'edit', kind: 'word', itemId: 'W-NONE', expectedVer: 1 })))).toBe('23514 item_reservations_expected_ver');
    expect(await pgErr(app.db.insert(itemReservations).values(reservationRow(d1.id!, 'e2', { res: 'edit', kind: 'word', itemId: 'W-ED1', expectedVer: 2 })))).toBe('ok');
    expect(await pgErr(app.db.insert(itemReservations).values(reservationRow(d2.id!, 'e1', { res: 'edit', kind: 'word', itemId: 'W-ED1', expectedVer: 2 })))).toBe('23505 item_reservations_edit_uq');
    // 부분 반려 = 그 항목 예약만 해제 → 다른 신청이 다시 예약할 수 있다
    await app.db.delete(itemReservations).where(sql`${itemReservations.docId} = ${d1.id!} and ${itemReservations.itemKey} = 'e2'`);
    expect(await pgErr(app.db.insert(itemReservations).values(reservationRow(d2.id!, 'e1', { res: 'edit', kind: 'word', itemId: 'W-ED1', expectedVer: 2 })))).toBe('ok');
  });

  it('[ARCH-13.4][MD-01] 예약 · 문서 NULL 우회 거부 — 신규 예약 name_key NULL(CHECK · 고유 색인 우회) · 수정 예약 expected_ver NULL(CHECK · 트리거 우회) · done_at 불일치 (TP2201-03)', async () => {
    const d = dictDoc('dict:null-1');
    await app.db.insert(documents).values(d);
    await app.db.insert(docItems).values([item(d.id!, 'n1'), item(d.id!, 'n2', { seq: 2 }), item(d.id!, 'e1', { op: 'change', itemId: 'W-NUL', itemVer: 1, seq: 3 })]);
    await owner.db.insert(words).values({ id: 'W-NUL', src: 'org', name: '널', abbr: 'NUL', chosung: 'ㄴ', ver: 1 });
    // 신규 예약 name_key NULL — 두 번 넣어도 고유 색인이 못 막으므로 CHECK에서 거부해야 한다
    const nullName = (k: string) => app.pool.query(`insert into dict.item_reservations (doc_id, item_key, res, kind, name_key, abbr_key) values ($1, $2, 'new', 'word', null, 'X')`, [d.id, k]);
    expect(await pgErr(nullName('n1'))).toBe('23514 item_reservations_shape_ck');
    expect(await pgErr(nullName('n2'))).toBe('23514 item_reservations_shape_ck');
    // 수정 예약 expected_ver NULL — CHECK(>= 1)와 트리거(<>)가 NULL을 통과시키면 안 된다
    const nullVer = app.pool.query(`insert into dict.item_reservations (doc_id, item_key, res, kind, item_id, expected_ver) values ($1, 'e1', 'edit', 'word', 'W-NUL', null)`, [d.id]);
    expect(await pgErr(nullVer)).toMatch(/^23514 item_reservations_(shape_ck|expected_ver)$/);
    // 트리거 자체도 NULL 기대 버전을 거부(CHECK를 거치지 않는 갱신 — 같은 행을 NULL로 바꾸기)
    expect(await pgErr(app.db.insert(itemReservations).values(reservationRow(d.id!, 'e1', { res: 'edit', kind: 'word', itemId: 'W-NUL', expectedVer: 1 })))).toBe('ok');
    expect(await pgErr(app.pool.query(`update dict.item_reservations set expected_ver = null where doc_id = $1 and item_key = 'e1'`, [d.id]))).toMatch(/^23514 item_reservations_(shape_ck|expected_ver)$/);
    const trig = await su.pool.query(`select prosrc from pg_proc where proname = 'item_reservations_check_ver'`);
    expect(trig.rows[0].prosrc).toMatch(/IS DISTINCT FROM/);
    // done_at 불일치 — 진행 중인데 done_at 있음 · 끝났는데 done_at 없음
    expect(await pgErr(app.db.insert(documents).values(dictDoc('dict:done-1', { doneAt: new Date() })))).toBe('23514 documents_done_ck');
    expect(await pgErr(app.db.insert(documents).values(dictDoc('dict:done-2', { step: 'done' })))).toBe('23514 documents_done_ck');
    expect(await pgErr(app.db.update(documents).set({ step: 'rejected' }).where(eq(documents.id, d.id!)))).toBe('23514 documents_done_ck');
  });

  it('[ARCH-13.5] outbox — 같은 업무 키 두 번째 쓰기는 억제(written false) · 업무 트랜잭션이 롤백되면 outbox 행도 없다', async () => {
    const first = await app.db.transaction((tx) => writeOutbox(tx, { bizKey: 'appr:D-1:2:notify', topic: 'appr.notify', payload: { doc: 'D-1' } }));
    const again = await app.db.transaction((tx) => writeOutbox(tx, { bizKey: 'appr:D-1:2:notify', topic: 'appr.notify', payload: { doc: 'D-1', x: 1 } }));
    expect(first.written).toBe(true);
    expect(first.id).toBeGreaterThan(0);
    expect(again).toEqual({ written: false, id: null });
    const rows = await app.db.select().from(outboxEvents).where(eq(outboxEvents.bizKey, 'appr:D-1:2:notify'));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ topic: 'appr.notify', payload: { doc: 'D-1' }, attempts: 0, deliveredAt: null, failedAt: null, lastError: null });

    const d = dictDoc('dict:rollback');
    await expect(
      app.db.transaction(async (tx) => {
        await tx.insert(documents).values(d);
        await writeOutbox(tx, { bizKey: 'appr:rollback:notify', topic: 'appr.notify', payload: {} });
        throw new Error('업무 실패');
      }),
    ).rejects.toThrow('업무 실패');
    expect(await app.db.select().from(outboxEvents).where(eq(outboxEvents.bizKey, 'appr:rollback:notify'))).toHaveLength(0);
    expect(await app.db.select().from(documents).where(eq(documents.id, d.id!))).toHaveLength(0);
    expect(await pgErr(app.db.insert(outboxEvents).values({ bizKey: 'x', topic: 'nope' as never }))).toBe('23514 events_topic_ck');
  });

  it('[MD-41] 결재 정책 — 판을 쌓고 최신 판을 읽는다(없으면 undefined → 기본 정책)', async () => {
    expect(await latestApprovalPolicy(app.db)).toBeUndefined();
    await app.db.insert(orgPolicies).values([{ ver: 1, finalDict: true, selfAppr: true }, { ver: 2, finalDict: false, selfAppr: false, why: '사전 최종 승인 끔' }]);
    expect(await latestApprovalPolicy(app.db)).toEqual({ ver: 2, finalDict: false, selfAppr: false });
    expect(await pgErr(app.db.insert(orgPolicies).values({ ver: 0, finalDict: true, selfAppr: true }))).toBe('23514 org_policies_ver_ck');
  });

  it('[ARCH-13.4] DB 권한 — neodb_app DML 성공 · neodb_ro는 읽기만(읽기 전용 세션 25006 · 쓰기 권한 없음) · 백업 역할은 스키마 접근 없음', async () => {
    const d = dictDoc('dict:perm');
    expect(await pgErr(app.db.insert(documents).values(d))).toBe('ok');
    expect(await pgErr(app.db.update(documents).set({ title: '바뀜' }).where(eq(documents.id, d.id!)))).toBe('ok');
    expect(await pgErr(app.db.insert(outboxEvents).values({ bizKey: 'perm', topic: 'dict.applied' }))).toBe('ok');
    expect(await pgErr(app.db.delete(outboxEvents).where(eq(outboxEvents.bizKey, 'perm')))).toBe('ok');
    expect((await ro.db.select().from(documents).where(eq(documents.id, d.id!))).length).toBe(1);
    expect(await pgErr(ro.db.insert(documents).values(dictDoc('dict:ro')))).toBe('25006');
    expect(await pgErr(ro.db.insert(outboxEvents).values({ bizKey: 'ro', topic: 'appr.notify' }))).toBe('25006');
    expect(await pgErr(ro.db.insert(itemReservations).values({ docId: d.id!, itemKey: 'x', res: 'new', kind: 'word', nameKey: 'A', abbrKey: '' }))).toBe('25006');
    expect(await pgErr(ro.db.select().from(itemReservations))).toBe('ok');
    // 읽기 전용 세션을 넘어도 막히도록 쓰기 권한 자체가 없다(DML 권한은 앱 계정만)
    const priv = await su.pool.query<{ t: string; ins: boolean; upd: boolean; del: boolean; sel: boolean; appAll: boolean }>(
      `select t, has_table_privilege('neodb_ro', t, 'INSERT') as ins, has_table_privilege('neodb_ro', t, 'UPDATE') as upd,
              has_table_privilege('neodb_ro', t, 'DELETE') as del, has_table_privilege('neodb_ro', t, 'SELECT') as sel,
              has_table_privilege('neodb_app', t, 'SELECT, INSERT, UPDATE, DELETE') as "appAll"
         from unnest(array['appr.documents','appr.doc_items','appr.doc_history','appr.org_policies','dict.item_reservations','outbox.events']) t`);
    for (const r of priv.rows) expect(r, r.t).toMatchObject({ ins: false, upd: false, del: false, sel: true, appAll: true });
    const { rows } = await su.pool.query<{ app: boolean; ro: boolean; bak: boolean; appCreate: boolean }>(
      `select has_schema_privilege('neodb_app','appr','USAGE') and has_schema_privilege('neodb_app','outbox','USAGE') as app,
              has_schema_privilege('neodb_ro','appr','USAGE') as ro,
              has_schema_privilege('neodb_backup','appr','USAGE') or has_schema_privilege('neodb_backup','outbox','USAGE') as bak,
              has_schema_privilege('neodb_app','appr','CREATE') or has_schema_privilege('neodb_app','outbox','CREATE') as "appCreate"`);
    expect(rows[0]).toEqual({ app: true, ro: true, bak: false, appCreate: false });
  });
});
