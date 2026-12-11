// T-P3-013 · 704 통합 — 역할 변경 닫힘(F-804) · 작성 상태 기록과 outbox(F-716 · F-736) · 전체 되돌리기 알림(F-811).
import { randomUUID } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { COLLAB_RPC_PREFIX, parseNotifyPayload } from '@neodb/domain';
import { addEntity, batchPath, docName, entitiesMap } from '@neodb/model-doc';
import { checkpointRestoreRequestKey } from '@neodb/rules';
import { startCollab, type CollabServer } from '../../src/server.js';
import { TestClient, waitFor } from './client.js';
import { startWorld, type World } from './setup.js';

const SECRET = 'p3-013-secret';

describe('통합: 역할 변경 · 작성 상태 · 전체 되돌리기 알림(T-P3-013)', () => {
  let w: World;
  let srv: CollabServer;
  let wake: pg.Client;
  let wakes = 0;
  const clients: TestClient[] = [];
  const open = async (areaId: string, who = 'mod', tok = w.tok[who]!) => { const c = await TestClient.open({ url: srv.url, name: docName(areaId, 1), cookie: tok }); clients.push(c); return c; };
  const outbox = async (topic: string, areaId: string) => (await w.sql<{ payload: Record<string, unknown> }>(`select payload from outbox.events where topic = $1 and payload->>'areaId' = $2 order by id`, [topic, areaId])).map((r) => r.payload);
  async function edit(c: TestClient, id: string) {
    const s = c.lastAckSeq;
    addEntity(c.doc, { id, name: id });
    await waitFor(() => c.lastAckSeq > s, 10_000, '저장');
  }
  const notifyUser = (id: string) => w.sql(`select pg_notify('iam_sess_rev', $1)`, [JSON.stringify({ userId: id, rev: 0 })]);
  const setDone = (areaId: string) => w.sql(`update model.model_versions set work_st = 'done', work_rev = 3, work_start_at = now(), work_done_at = now(), work_done_by = 'mod2' where area_id = $1`, [areaId]);

  beforeAll(async () => {
    w = await startWorld();
    const f = path.join(mkdtempSync(path.join(tmpdir(), 'collab-013-')), 'secret');
    writeFileSync(f, `${SECRET}\n`);
    srv = await startCollab(w.cfg({ COLLAB_RPC_SECRET_FILE: f }), () => undefined);
    wake = new pg.Client({ connectionString: w.appUrl });
    await wake.connect();
    wake.on('notification', () => { wakes++; });
    await wake.query('LISTEN neodb_outbox_wake');
  }, 300_000);
  afterAll(async () => {
    for (const c of clients) c.destroy();
    await wake?.end();
    await srv?.shutdown();
    await w?.stop();
  });

  it('[F-804][BH-model-427] 역할이 바뀌었지만 모델러가 남으면 role-changed, 모델러를 빼면 session-revoked로 닫는다', async () => {
    const areaId = await w.newArea('HR', '역할변경');
    const tok = await w.newSession('mod3');
    const c = await open(areaId, 'mod3', tok);
    await w.sql(`insert into iam.user_roles (user_id, role) values ('mod3', 'da')`);
    await w.sql(`update iam.users set sess_rev = sess_rev + 1 where id = 'mod3'`);
    await notifyUser('mod3');
    await waitFor(() => c.closeReasons.some((r) => r !== ''), 5000, '닫힘');
    expect(c.closeReasons.find((r) => r !== '')).toBe('role-changed');
    const c2 = await open(areaId, 'mod3', await w.newSession('mod3'));
    await w.sql(`delete from iam.user_roles where user_id = 'mod3' and role = 'modeler'`);
    await w.sql(`update iam.users set sess_rev = sess_rev + 1 where id = 'mod3'`);
    await notifyUser('mod3');
    await waitFor(() => c2.closeReasons.some((r) => r !== ''), 5000, '닫힘');
    expect(c2.closeReasons.find((r) => r !== '')).toBe('session-revoked');
    await w.sql(`insert into iam.user_roles (user_id, role) values ('mod3', 'modeler')`);
    await w.sql(`delete from iam.user_roles where user_id = 'mod3' and role = 'da'`);
  });

  it('[F-804][BH-model-427] 알림보다 세션 행 삭제를 먼저 보아도(쓰기 메시지) 이유는 role-changed · 편집은 저장하지 않는다', async () => {
    const areaId = await w.newArea('HR', '역할변경 먼저');
    const tok = await w.newSession('mod3');
    const c = await open(areaId, 'mod3', tok);
    await w.sql(`insert into iam.user_roles (user_id, role) values ('mod3', 'da')`);
    await w.sql(`update iam.users set sess_rev = sess_rev + 1 where id = 'mod3'`);
    await w.sql(`delete from iam.sessions where user_id = 'mod3'`);
    addEntity(c.doc, { id: 'late', name: '늦음' });
    await waitFor(() => c.closeReasons.some((r) => r !== ''), 5000, '닫힘');
    expect(c.closeReasons.find((r) => r !== '')).toBe('role-changed');
    expect(await w.sql('select 1 from model.ydoc_updates where area_id = $1', [areaId])).toHaveLength(0);
    await w.sql(`delete from iam.user_roles where user_id = 'mod3' and role = 'da'`);
  });

  // 리뷰 1 TP3013-02 — 쓰기 차례(서버 묶음의 쓰기 문 · 쓰기 구간)를 기다리던 갱신은 그사이 회수되면 이전 권한으로 반영하지 않는다
  for (const wait of ['쓰기 문', '쓰기 구간'] as const) {
    for (const why of ['role-changed', 'session-revoked'] as const) {
      it(`[F-804][BH-model-427] TP3013-02 ${wait}에서 기다리던 편집 — 그사이 회수되면 버린다 · 닫힘 ${why}`, async () => {
        const areaId = await w.newArea('HR', `${wait} ${why}`);
        const c = await open(areaId, 'mod3', await w.newSession('mod3'));
        const ctl = srv.ctls.get(docName(areaId, 1))!;
        let free: () => void;
        if (wait === '쓰기 문') free = await ctl.batchBegin(Date.now() + 30_000);
        else { const h = await ctl.enter(null as never); free = () => ctl.leave(h); }
        try {
          addEntity(c.doc, { id: 'held', name: '기다림' });
          await new Promise((r) => setTimeout(r, 400)); // 메시지가 차례를 기다리는 곳까지
          if (why === 'role-changed') await w.sql(`insert into iam.user_roles (user_id, role) values ('mod3', 'da')`);
          await w.sql(`update iam.users set sess_rev = sess_rev + 1 where id = 'mod3'`);
          await notifyUser('mod3');
          await waitFor(() => c.closeReasons.some((r) => r !== ''), 5000, '닫힘');
        } finally {
          free();
          await w.sql(`delete from iam.user_roles where user_id = 'mod3' and role = 'da'`);
        }
        await new Promise((r) => setTimeout(r, 400));
        await ctl.flush();
        expect(await w.sql('select 1 from model.ydoc_updates where area_id = $1', [areaId])).toHaveLength(0);
        expect(entitiesMap(ctl.document).has('held')).toBe(false);
        expect(c.closeReasons.filter((r) => r !== '')[0]).toBe(why);
      });
    }
  }

  it('[F-804] TP3013-02 쓰기 문에서 기다리는 중 로그아웃(세션 행 삭제 · 알림 없음) → 버리고 session-revoked', async () => {
    const areaId = await w.newArea('HR', '대기 로그아웃');
    const c = await open(areaId, 'mod3', await w.newSession('mod3'));
    const ctl = srv.ctls.get(docName(areaId, 1))!;
    const free = await ctl.batchBegin(Date.now() + 30_000);
    try {
      addEntity(c.doc, { id: 'held', name: '기다림' });
      await new Promise((r) => setTimeout(r, 400));
      await w.sql(`delete from iam.sessions where user_id = 'mod3'`);
    } finally {
      free();
    }
    await waitFor(() => c.closeReasons.some((r) => r !== ''), 5000, '닫힘').catch(() => undefined);
    await ctl.flush();
    expect(await w.sql('select 1 from model.ydoc_updates where area_id = $1', [areaId])).toHaveLength(0);
    expect(c.closeReasons.find((r) => r !== '')).toBe('session-revoked');
  });

  it('[F-804] TP3013-02 회수가 없으면 — 쓰기 문 · 쓰기 구간에서 기다린 편집은 그대로 저장된다', async () => {
    const areaId = await w.newArea('HR', '대기 정상');
    const c = await open(areaId);
    const ctl = srv.ctls.get(docName(areaId, 1))!;
    const end = await ctl.batchBegin(Date.now() + 30_000);
    addEntity(c.doc, { id: 'k1', name: 'k1' });
    await new Promise((r) => setTimeout(r, 300));
    end();
    await waitFor(() => c.lastAckSeq >= 1, 5000, '문 뒤 저장');
    const h = await ctl.enter(null as never);
    addEntity(c.doc, { id: 'k2', name: 'k2' });
    await new Promise((r) => setTimeout(r, 300));
    ctl.leave(h);
    await waitFor(() => c.lastAckSeq >= 2, 5000, '구간 뒤 저장');
    expect(c.closeReasons.filter((r) => r !== '')).toEqual([]);
  });

  it('[F-716][BH-model-534] 첫 손 편집 저장 → outbox model.work doing · touch · rev 1 한 건 + worker 깨우기, 두 번째 저장은 없음', async () => {
    const areaId = await w.newArea('HR', '작성기록');
    const c = await open(areaId);
    const before = wakes;
    await edit(c, 'e1');
    await edit(c, 'e2');
    const rows = await outbox('model.work', areaId);
    expect(rows).toEqual([{ areaId, ver: 1, rev: 1, st: 'doing', by: 'mod', cause: 'touch' }]);
    expect(parseNotifyPayload('model.work', rows[0])).not.toBeNull();
    await waitFor(() => wakes > before, 5000, '깨우기');
  });

  it('[F-736][BH-model-534] 서버가 작업 완료인데 편집이 오면 — 편집을 저장하고 작업 중으로 돌린다(감사 ‘작업 완료 풀기’ · outbox rev + 1)', async () => {
    const areaId = await w.newArea('HR', '완료편집');
    const c = await open(areaId);
    await edit(c, 'e1');
    await setDone(areaId);
    await edit(c, 'e2');
    const [v] = await w.sql<Record<string, unknown>>('select work_st, work_rev, work_done_at, work_done_by, rev from model.model_versions where area_id = $1', [areaId]);
    expect(v).toMatchObject({ work_st: 'doing', work_rev: '4', work_done_at: null, work_done_by: null });
    expect(await w.sql('select 1 from model.ydoc_updates where area_id = $1', [areaId])).toHaveLength(2);
    expect((await outbox('model.work', areaId)).at(-1)).toEqual({ areaId, ver: 1, rev: 4, st: 'doing', by: 'mod', cause: 'touch' });
    const audits = await w.sql<Record<string, unknown>>(`select actor_id, target, sys_code, before, after from audit.events where act = '작업 완료 풀기' and target = '완료편집 v1'`);
    expect(audits).toEqual([{ actor_id: 'mod', target: '완료편집 v1', sys_code: 'HR', before: { st: 'done', rev: 3 }, after: { st: 'doing', rev: 4 } }]);
  });

  it('[F-811][F-543][BH-model-522] 전체 되돌리기 → outbox model.restore_all(시점 이름 · 적용 수 · 접속자) 한 건, 재응답은 더하지 않음 · 선택 되돌리기는 없음', async () => {
    const areaId = await w.newArea('HR', '전체되돌리기');
    const a = await open(areaId), b = await open(areaId, 'mod2');
    await edit(a, 'e1');
    const [cp] = await w.sql<{ state: Buffer; schema_ver: number }>('select state, schema_ver from model.ydoc_checkpoints where area_id = $1 order by seq limit 1', [areaId]);
    await w.sql(`insert into model.ydoc_checkpoints (area_id, ver, seq, kind, label, state, schema_ver) values ($1, 1, 1, 'manual', '주간 검토 전', $2, $3), ($1, 1, 1, 'before_bulk', null, $2, $3)`, [areaId, cp!.state, cp!.schema_ver]);
    const rev = Number((await w.sql<{ r: string }>(`select sess_rev as r from iam.users where id = 'mod'`))[0]!.r);
    const post = async (mode: 'all' | 'pick', keys: string[], cpKind: 'manual' | 'before_bulk', baseSeq: number, idem = randomUUID()) => {
      const res = await fetch(`${srv.rpcUrl}${batchPath(COLLAB_RPC_PREFIX, areaId, 1)}`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-neodb-rpc-secret': SECRET },
        body: JSON.stringify({
          kind: 'checkpoint_restore', requestKey: checkpointRestoreRequestKey(areaId, 1, 'mod', idem), baseSeq, expect: { importBatchId: null, importBatchRev: null },
          actor: { id: 'mod', name: '시험 mod', sessRev: rev }, origin: { ip: null, ua: null, requestId: null },
          audit: { act: '작업본 전체 되돌리기', kind: 'work', target: 't', why: 'w', sysCode: 'HR', after: null },
          payload: { source: { kind: 'checkpoint', seq: 1, cpKind }, mode, keys, label: '작업본 전체 되돌리기 전' },
        }),
      });
      const body = await res.json() as { changeBatchId: string; seqTo: number; applied: number };
      expect(res.status, JSON.stringify(body)).toBe(200);
      return body;
    };
    const idem = randomUUID();
    await setDone(areaId);
    const r = await post('all', [], 'manual', 1, idem);
    await waitFor(() => entitiesMap(b.doc).get('e1')?.get('del') !== undefined, 5000, '되돌림 방송');
    const rows = await outbox('model.restore_all', areaId);
    expect(rows).toEqual([{ areaId, ver: 1, changeBatchId: r.changeBatchId, by: 'mod', label: '주간 검토 전', applied: r.applied, editors: expect.any(Array) }]);
    expect((rows[0]!.editors as string[]).sort()).toEqual(['mod', 'mod2']);
    expect(parseNotifyPayload('model.restore_all', rows[0])).not.toBeNull();
    expect((await outbox('model.work', areaId)).at(-1)).toMatchObject({ st: 'doing', rev: 4, cause: 'touch' });
    // 재응답 — 알림을 더하지 않고, 그 뒤 다시 표시한 작업 완료도 풀지 않는다
    await setDone(areaId);
    expect(await post('all', [], 'manual', 1, idem)).toMatchObject({ replayed: true });
    expect(await outbox('model.restore_all', areaId)).toHaveLength(1);
    expect((await w.sql<{ st: string }>('select work_st as st from model.model_versions where area_id = $1', [areaId]))[0]!.st).toBe('done');
    await edit(a, 'e2');
    await post('pick', ['E:e2'], 'manual', 3);
    expect(await outbox('model.restore_all', areaId)).toHaveLength(1);
    // 이름 없는 시점은 종류 이름
    await edit(a, 'e3');
    await post('all', [], 'before_bulk', 5);
    expect((await outbox('model.restore_all', areaId)).at(-1)).toMatchObject({ label: '일괄 적용 직전' });
  });
});
