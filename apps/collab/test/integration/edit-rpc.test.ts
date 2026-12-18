// T-P3-013 통합 — 완전히 지우기(purge-trash) · 물리에 반영(reflect-phys)을 실제 collab 서버 + 내부 RPC + Testcontainers Postgres로.
import { createHash, randomUUID } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
  COLLAB_EDIT_RPC_PATHS, defaultCheckPolicy, parseCollabPurgeReply, parseCollabReflectReply, trashItemKey,
  type CollabPurgeReply, type CollabReflectReply,
} from '@neodb/domain';
import { addAttr, addEntity, addMemo, addRelation, addView, canonicalize, deleteEntity, docName, entitiesMap, hideKey, metaMap, physBasisOf, physSnapshotOf, relationsMap, viewsMap, type YMap } from '@neodb/model-doc';
import { trashPurgeRequestKey } from '@neodb/rules';
import { insertSnapshot } from '../../../../packages/db/test/integration/snapshot-fixture.js';
import { startCollab, type CollabServer } from '../../src/server.js';
import { TestClient, waitFor } from './client.js';
import { startWorld, type World } from './setup.js';

const SECRET = 'edit-rpc-secret';

describe('통합: 완전히 지우기 · 물리에 반영(T-P3-013)', () => {
  let w: World;
  let srv: CollabServer;
  const clients: TestClient[] = [];
  const open = async (areaId: string, who = 'mod') => { const c = await TestClient.open({ url: srv.url, name: docName(areaId, 1), cookie: w.tok[who] }); clients.push(c); return c; };
  const sessRev = async (who: string) => Number((await w.sql<{ r: string }>('select sess_rev as r from iam.users where id = $1', [who]))[0]!.r);
  const count = async (t: string, where: string, p: unknown[]) => Number((await w.sql<{ n: string }>(`select count(*) as n from ${t} where ${where}`, p))[0]!.n);
  const lastSeq = async (areaId: string) => Number((await w.sql<{ s: string | null }>('select max(seq) as s from model.ydoc_updates where area_id = $1', [areaId]))[0]!.s ?? 0);
  const work = async (areaId: string) => (await w.sql<{ st: string | null; rev: string }>('select work_st as st, work_rev as rev from model.model_versions where area_id = $1', [areaId]))[0]!;
  /** 편집하고 서버에 저장될 때까지 */
  async function edit(c: TestClient, fn: (doc: Y.Doc) => void) {
    const s = c.lastAckSeq; // ACK 수로 기다리면 늦게 온 첫 동기화 ACK(내용 없음)를 저장으로 센다
    c.doc.transact(() => fn(c.doc));
    await waitFor(() => c.lastAckSeq > s, 10_000, '저장');
  }
  async function rpc(p: string, body: unknown, secret = SECRET) {
    const res = await fetch(`${srv.rpcUrl}${p}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-neodb-rpc-secret': secret }, body: JSON.stringify(body) });
    const t = await res.text();
    return { status: res.status, body: (t ? JSON.parse(t) : null) as unknown };
  }
  async function purgeReq(areaId: string, grp: string, itemKeys: string[], o: { who?: string; idem?: string; sessRev?: number; ver?: number } = {}) {
    const who = o.who ?? 'mod', ver = o.ver ?? 1;
    return {
      areaId, ver, grp, itemKeys, requestKey: trashPurgeRequestKey(areaId, ver, who, o.idem ?? randomUUID()),
      actor: { id: who, name: `시험 ${who}`, sessRev: o.sessRev ?? await sessRev(who) }, origin: { ip: '127.0.0.1', ua: null, requestId: 'r1' }, audit: { sysName: '인사', areaName: '급여' },
    };
  }
  async function purge(req: unknown): Promise<CollabPurgeReply> {
    const r = await rpc(COLLAB_EDIT_RPC_PATHS.purgeTrash, req);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const p = parseCollabPurgeReply(r.body);
    expect(p, JSON.stringify(r.body)).not.toBeNull();
    return p!;
  }
  async function reflectReq(areaId: string, expectHash: string | null, o: { who?: string; undoTo?: string | null } = {}) {
    const who = o.who ?? 'mod';
    return { areaId, ver: 1, expectHash, ...(o.undoTo !== undefined ? { undoTo: o.undoTo } : {}), actor: { id: who, name: `시험 ${who}`, sessRev: await sessRev(who) }, origin: { ip: null, ua: null, requestId: null } };
  }
  async function reflect(req: unknown): Promise<CollabReflectReply> {
    const r = await rpc(COLLAB_EDIT_RPC_PATHS.reflectPhys, req);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const p = parseCollabReflectReply(r.body);
    expect(p, JSON.stringify(r.body)).not.toBeNull();
    return p!;
  }
  const E = (id: string) => trashItemKey({ kind: 'E', id, eid: null });
  const R = (id: string) => trashItemKey({ kind: 'R', id, eid: null });
  const A = (eid: string, id: string) => trashItemKey({ kind: 'A', id, eid });
  const attrsOf = (doc: Y.Doc, eid: string) => entitiesMap(doc).get(eid)!.get('attrs') as Y.Map<YMap>;
  const del = (grp: string, by = 'mod') => ({ at: '2026-12-11T00:00:00.000Z', by, grp });
  /** 부모 p · 자식 c(관계 r) · 지운 속성 grp 'ga' · 보기가 r을 숨김. p를 grp 'gp'로 지운 상태 */
  async function scene(name: string) {
    const areaId = await w.newArea('HR', name);
    const c = await open(areaId);
    await edit(c, (d) => {
      addEntity(d, { id: 'p', name: '부모', attrs: [{ id: 'k', name: '키', pk: true, nn: true }, { id: 'x', name: '지운속성', del: del('ga') }] });
      addEntity(d, { id: 'c', name: '자식', attrs: [{ id: 'k', name: '같은 id 속성' }, { id: 'y', name: '둘째' }] });
      addRelation(d, { id: 'r', from: 'p', to: 'c', kind: 'nonid' });
      addView(d, { id: 'v', name: '보기', hide: ['r'] });
      addMemo(d, { id: 'm', text: '메모' });
    });
    await edit(c, (d) => { deleteEntity(d, 'p', { by: 'mod', grp: 'gp' }); });
    return { areaId, c };
  }

  beforeAll(async () => {
    w = await startWorld();
    const f = path.join(mkdtempSync(path.join(tmpdir(), 'collab-edit-')), 'secret');
    writeFileSync(f, `${SECRET}\n`);
    srv = await startCollab(w.cfg({ COLLAB_RPC_SECRET_FILE: f, COLLAB_BATCH_TIMEOUT_MS: '8000' }), () => undefined);
  }, 300_000);
  afterAll(async () => {
    for (const c of clients) c.destroy();
    await srv?.shutdown();
    await w?.stop();
  });

  it('[BH-model-516] 묶음을 완전히 지운다 — 항목 · 홀로 남는 지운 속성 · 숨김 표시 제거, change_batches purge(seq_to) · 감사(fp) · 방송, 다른 항목은 그대로', async () => {
    const { areaId, c } = await scene('지우기');
    const b = await open(areaId, 'mod2');
    const seq = await lastSeq(areaId);
    const req = await purgeReq(areaId, 'gp', [R('r'), E('p')]);
    const r = await purge(req);
    expect(r).toMatchObject({ ok: true, seq: seq + 1, replayed: false, group: { grp: 'gp', label: '엔터티 삭제 · 부모', by: 'mod', n: { E: 1, A: 0, R: 1, M: 0, V: 0 } } });
    if (!r.ok) return;
    for (const x of [c, b]) {
      await waitFor(() => !entitiesMap(x.doc).has('p'), 5000, '방송');
      expect(relationsMap(x.doc).has('r')).toBe(false);
      expect(viewsMap(x.doc).get('v')!.has(hideKey('r'))).toBe(false);
      expect([...attrsOf(x.doc, 'c').keys()].sort()).toEqual(['k', 'y']);
    }
    const [cb] = await w.sql<Record<string, unknown>>('select kind, by, seq_from, seq_to, request_key from model.change_batches where id = $1', [r.changeBatchId]);
    expect(cb).toEqual({ kind: 'purge', by: 'mod', seq_from: String(seq + 1), seq_to: String(seq + 1), request_key: req.requestKey });
    const [a] = await w.sql<{ target: string; why: string; after: Record<string, unknown> }>(`select target, why, after from audit.events where act = '지운 항목 완전히 지우기' and after->>'changeBatchId' = $1`, [r.changeBatchId]);
    expect(a).toMatchObject({ target: '인사 · 급여 v1', why: '엔터티 삭제 · 부모 · 엔터티 1 · 관계 1', after: { grp: 'gp', fp: expect.stringMatching(/^[0-9a-f]{64}$/) } });
    // 시점은 새로 남기지 않는다
    expect(await count('model.ydoc_checkpoints', `area_id = $1 and kind like 'before%'`, [areaId])).toBe(0);
    const keys = await w.sql<{ k: string }>('select item_key as k from model.item_changes where area_id = $1 and seq = $2', [areaId, seq + 1]);
    expect(keys.map((k) => k.k)).toEqual(expect.arrayContaining(['p', 'r']));
    // 홀로 남는 속성 묶음도 사라졌다 · 뒤 편집이 이어진다
    expect(await purge(await purgeReq(areaId, 'ga', [A('p', 'x')]))).toEqual({ ok: false, reason: 'group_gone', group: null, seq: seq + 1 }); // F-1160 — 판정한 저장 순번(지움 뒤)
    await edit(c, (d) => { addEntity(d, { id: 'z', name: '뒤' }); });
    expect(await lastSeq(areaId)).toBe(seq + 2);
  });

  it('[BH-model-516] 다른 엔터티의 같은 속성 id는 지우지 않는다 · 엔터티를 잘못 적은 키는 group_changed', async () => {
    const areaId = await w.newArea('HR', '같은속성');
    const c = await open(areaId);
    await edit(c, (d) => {
      addEntity(d, { id: 'e1', name: '하나', attrs: [{ id: 'a', name: '가', del: del('g') }] });
      addEntity(d, { id: 'e2', name: '둘', attrs: [{ id: 'a', name: '가' }] });
    });
    const wrong = await purge(await purgeReq(areaId, 'g', [A('e2', 'a')]));
    expect(wrong).toMatchObject({ ok: false, reason: 'group_changed', group: { grp: 'g', itemKeys: [A('e1', 'a')] } });
    expect(await purge(await purgeReq(areaId, 'g', [A('e1', 'a')]))).toMatchObject({ ok: true, group: { label: '속성 삭제 · 하나 · 가' } });
    await waitFor(() => !attrsOf(c.doc, 'e1').has('a'), 5000, '방송');
    expect(attrsOf(c.doc, 'e2').has('a')).toBe(true);
  });

  it('[BH-model-516] 그사이 묶음이 바뀌면 group_changed(지금 묶음) · 되살렸으면 group_gone — 아무것도 지우지 않는다', async () => {
    const { areaId, c } = await scene('바뀜');
    await edit(c, (d) => { attrsOf(d, 'c').get('y')!.set('del', del('gp')); });
    const seq = await lastSeq(areaId);
    const r = await purge(await purgeReq(areaId, 'gp', [E('p'), R('r')]));
    // [F-1160] 판정한 문서의 저장 순번(seq)을 함께 — 화면이 이 순번까지 따라오면 같은 묶음
    expect(r).toMatchObject({ ok: false, reason: 'group_changed', group: { n: { E: 1, A: 1, R: 1 } }, seq });
    expect((r as { group: { itemKeys: string[] } }).group.itemKeys.sort()).toEqual([A('c', 'y'), E('p'), R('r')].sort());
    expect(await purge(await purgeReq(areaId, '없는묶음', [E('p')]))).toEqual({ ok: false, reason: 'group_gone', group: null, seq });
    expect(await lastSeq(areaId)).toBe(seq);
    expect(await count('model.change_batches', 'area_id = $1', [areaId])).toBe(0);
    expect(entitiesMap(c.doc).has('p')).toBe(true);
  });

  it('[BH-model-516] 같은 키 두 번 — 같은 본문(순서 다름)은 첫 결과, 다른 본문은 key_reused · 결재 중이어도 첫 결과', async () => {
    const { areaId } = await scene('멱등');
    const req = await purgeReq(areaId, 'gp', [E('p'), R('r')]);
    const first = await purge(req);
    const seq = await lastSeq(areaId);
    const again = await purge({ ...req, itemKeys: [R('r'), E('p')] });
    expect(again).toEqual({ ...first, replayed: true });
    expect(await purge({ ...req, itemKeys: [E('p')] })).toEqual({ ok: false, reason: 'key_reused', group: null });
    expect(await purge({ ...req, grp: 'ga' })).toEqual({ ok: false, reason: 'key_reused', group: null });
    // 실행자 확인이 먼저다 — 회수된 세션은 재응답도 받지 못한다
    expect(await purge({ ...req, actor: { ...req.actor, sessRev: 999 } })).toMatchObject({ ok: false, reason: 'revoked' });
    const snap = await insertSnapshot(w.pg.owner.pool, { areaId, ver: 1, by: 'mod', checkVer: defaultCheckPolicy().ver });
    await w.sql(`update model.model_versions set state = 'review', snapshot_id = $2 where area_id = $1`, [areaId, snap.id]);
    expect(await purge(req)).toEqual({ ...first, replayed: true });
    expect(await purge(await purgeReq(areaId, 'ga', [A('p', 'x')]))).toEqual({ ok: false, reason: 'review', group: null });
    expect(await lastSeq(areaId)).toBe(seq);
    expect(await count('audit.events', `act = '지운 항목 완전히 지우기' and after->>'requestKey' = $1`, [req.requestKey])).toBe(1);
  });

  it('[BH-model-516] 첫 결과의 감사 기록을 읽지 못하면 지우지 않고 500', async () => {
    const { areaId, c } = await scene('기록모름');
    const req = await purgeReq(areaId, 'gp', [E('p'), R('r')]);
    await w.sql(`insert into model.change_batches (id, area_id, ver, kind, by, seq_from, seq_to, request_key) values ($1, $2, 1, 'purge', 'mod', 1, 1, $3)`, [randomUUID(), areaId, req.requestKey]);
    const seq = await lastSeq(areaId);
    expect((await rpc(COLLAB_EDIT_RPC_PATHS.purgeTrash, req)).status).toBe(500);
    expect(await lastSeq(areaId)).toBe(seq);
    expect(entitiesMap(c.doc).has('p')).toBe(true);
  });

  it('[BH-model-516] 두 사람이 동시에 — 하나만 지우고 다른 하나는 group_gone · 같은 키 동시면 하나는 재응답', async () => {
    const s = await scene('동시');
    const rs = await Promise.all([purge(await purgeReq(s.areaId, 'gp', [E('p'), R('r')])), purge(await purgeReq(s.areaId, 'gp', [E('p'), R('r')], { who: 'mod2' }))]);
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
    expect(rs.find((r) => !r.ok)).toEqual({ ok: false, reason: 'group_gone', group: null, seq: expect.any(Number) }); // F-1160 — 판정한 저장 순번
    expect(await count('model.change_batches', `area_id = $1 and kind = 'purge'`, [s.areaId])).toBe(1);
    const t = await scene('동시같은키');
    const req = await purgeReq(t.areaId, 'gp', [E('p'), R('r')]);
    const two = await Promise.all([purge(req), purge(req)]);
    expect(two.map((r) => r.ok && r.replayed).sort()).toEqual([false, true]);
    expect(await count('model.change_batches', `area_id = $1`, [t.areaId])).toBe(1);
  });

  it('[BH-model-516] 감사 쓰기가 실패하면 지우지 않는다 — 갱신 · 묶음 · 작성 상태 모두 되돌림, 고친 뒤 같은 키로 성공', async () => {
    const { areaId, c } = await scene('감사실패');
    const seq = await lastSeq(areaId);
    const req = await purgeReq(areaId, 'gp', [E('p'), R('r')]);
    await w.sql(`create function audit.t013_fail() returns trigger language plpgsql as $f$ begin if new.act = '지운 항목 완전히 지우기' then raise exception '시험 감사 실패'; end if; return new; end $f$`);
    await w.sql(`create trigger t013_fail before insert on audit.events for each row execute function audit.t013_fail()`);
    try {
      expect(await rpc(COLLAB_EDIT_RPC_PATHS.purgeTrash, req)).toMatchObject({ status: 500, body: { code: 'audit_failed' } });
    } finally {
      await w.sql('drop trigger t013_fail on audit.events');
      await w.sql('drop function audit.t013_fail()');
    }
    expect(await lastSeq(areaId)).toBe(seq);
    expect(await count('model.change_batches', 'area_id = $1', [areaId])).toBe(0);
    expect(entitiesMap(c.doc).has('p')).toBe(true);
    expect(await purge(req)).toMatchObject({ ok: true, seq: seq + 1, replayed: false });
  });

  it('[BH-model-516] 권한 · 버전 상태 — 회수 · 편집 권한 없음 · 담당 밖 · 고정 중 · 확정본 · 보관 · 없는 영역은 지우지 않는다', async () => {
    const { areaId } = await scene('거부');
    const seq = await lastSeq(areaId);
    const keys = [E('p'), R('r')];
    const no = async (o: Parameters<typeof purgeReq>[3], reason: string) => expect(await purge(await purgeReq(areaId, 'gp', keys, o)), reason).toEqual({ ok: false, reason, group: null });
    await no({ sessRev: 99 }, 'revoked');
    await no({ who: 'stopped' }, 'revoked');
    await no({ who: 'viewer' }, 'forbidden');
    await no({ who: 'bizout' }, 'forbidden');
    await no({ ver: 7 }, 'not_found');
    expect(await purge(await purgeReq(w.areas.gone, 'gp', keys))).toMatchObject({ ok: false, reason: 'not_found' });
    const fz = await rpc('/internal/v1/freeze', { areaId, ver: 1, key: 'fz-1', by: 'mod' });
    expect(fz.body).toMatchObject({ ok: true });
    await no({}, 'frozen');
    await rpc('/internal/v1/unfreeze', { areaId, ver: 1, key: 'fz-1', reason: 'cancelled' });
    await w.sql('update catalog.areas set off = true, off_at = now() where id = $1', [areaId]);
    await no({}, 'not_edit');
    await w.sql('update catalog.areas set off = false, off_at = null, off_by = null where id = $1', [areaId]);
    const snap = await insertSnapshot(w.pg.owner.pool, { areaId, ver: 1, by: 'mod', checkVer: defaultCheckPolicy().ver });
    await w.sql(`update model.model_versions set state = 'confirmed', snapshot_id = $2 where area_id = $1`, [areaId, snap.id]);
    await no({}, 'not_edit');
    expect(await lastSeq(areaId)).toBe(seq);
  });

  it('[F-1899][T-P6-408] 수정 1 TP6408-02 — 시스템이 사용 중지 · 삭제면 켜진(F-1904로 다시 켠) 영역에서도 서버 편집 명령(완전히 지우기 · 물리에 반영)은 not_edit — 새 갱신 행 0, 다시 켜면 실행', async () => {
    const sysLive = `update catalog.systems set off = false, deleted_at = null, purge_at = null where code = 'HR'`;
    try {
      const { areaId, c } = await scene('시스템꺼짐명령');
      const seq = await lastSeq(areaId);
      const keys = [E('p'), R('r')];
      for (const [kind, closeSql] of [
        ['중지', `update catalog.systems set off = true where code = 'HR'`],
        ['삭제', `update catalog.systems set off = true, deleted_at = now(), purge_at = now() + interval '30 days' where code = 'HR'`],
      ] as const) {
        await w.sql(closeSql); // 영역 행은 켜 둔 채 — 사용 중지 시스템 아래 다시 켠 영역과 같은 상태
        expect(await purge(await purgeReq(areaId, 'gp', keys)), `${kind} 지우기`).toEqual({ ok: false, reason: 'not_edit', group: null }); // 수정 전은 ok(갱신 행 추가)
        expect(await reflect(await reflectReq(areaId, null)), `${kind} 반영`).toMatchObject({ ok: false, reason: 'not_edit' });
        expect(await lastSeq(areaId), kind).toBe(seq);
        expect(await count('model.change_batches', `area_id = $1 and request_key is not null`, [areaId]), kind).toBe(0);
        await w.sql(sysLive);
      }
      expect(entitiesMap(c.doc).has('p')).toBe(true);
      // 다시 켬 — 같은 명령이 실행된다
      expect(await purge(await purgeReq(areaId, 'gp', keys))).toMatchObject({ ok: true });
      expect(await lastSeq(areaId)).toBe(seq + 1);
    } finally {
      await w.sql(sysLive);
    }
  });

  it('[BH-model-516] 형식이 틀리면 400 · 비밀이 틀리면 401', async () => {
    expect((await rpc(COLLAB_EDIT_RPC_PATHS.purgeTrash, { areaId: 'x' })).status).toBe(400);
    expect((await rpc(COLLAB_EDIT_RPC_PATHS.reflectPhys, {})).status).toBe(400);
    expect((await rpc(COLLAB_EDIT_RPC_PATHS.purgeTrash, {}, 'wrong')).status).toBe(401);
  });

  it('[BH-model-516] 지운 뒤 문서를 다시 적재해도 되살아나지 않는다', async () => {
    const { areaId, c } = await scene('재적재');
    expect((await purge(await purgeReq(areaId, 'gp', [E('p'), R('r')]))).ok).toBe(true);
    c.destroy();
    await waitFor(() => !srv.ctls.has(docName(areaId, 1)), 10_000, '내리기');
    const b = await open(areaId, 'mod2');
    expect([...entitiesMap(b.doc).keys()]).toEqual(['c']);
    expect(relationsMap(b.doc).size).toBe(0);
  });

  it('[BH-model-501] 물리에 반영 — 스냅샷 저장 + 문서 pm, 이미 같으면 same · 다른 expectHash면 basis_changed', async () => {
    const areaId = await w.newArea('HR', '반영');
    const c = await open(areaId);
    await edit(c, (d) => { addEntity(d, { id: 'e', name: '사원', phys: 'EMP' }); });
    const seq = await lastSeq(areaId);
    const want = createHash('sha256').update(canonicalize(physSnapshotOf(c.doc)), 'utf8').digest('hex');
    const r = await reflect(await reflectReq(areaId, null));
    expect(r).toMatchObject({ ok: true, seq: seq + 1, same: false, basis: { n: 1, hash: want, by: 'mod' } });
    await waitFor(() => physBasisOf(c.doc) !== null, 5000, '방송');
    expect(physBasisOf(c.doc)!.hash).toBe(want);
    const [row] = await w.sql<{ body: Record<string, unknown>; ver: number; by: string }>('select body, ver, by from model.phys_bases where area_id = $1 and hash = $2', [areaId, want]);
    expect(row).toMatchObject({ ver: 1, by: 'mod' });
    expect(canonicalize(row!.body)).toBe(canonicalize(physSnapshotOf(c.doc)));
    // 이미 같음 — 아무것도 쓰지 않음
    expect(await reflect(await reflectReq(areaId, want))).toMatchObject({ ok: true, seq: seq + 1, same: true, basis: { hash: want } });
    expect(await reflect(await reflectReq(areaId, null))).toEqual({ ok: false, reason: 'basis_changed' });
    expect(await lastSeq(areaId)).toBe(seq + 1);
  });

  it('[BH-model-502] 실행 취소 undoTo — 이전 기준 · 반영 전(null)으로, 다른 영역의 해시는 400', async () => {
    const areaId = await w.newArea('HR', '반영취소');
    const c = await open(areaId);
    await edit(c, (d) => { addEntity(d, { id: 'e', name: '사원' }); });
    const r1 = await reflect(await reflectReq(areaId, null));
    const h1 = (r1 as { basis: { hash: string } }).basis.hash;
    await edit(c, (d) => { addAttr(d, 'e', { id: 'a', name: '번호' }); });
    const h2 = ((await reflect(await reflectReq(areaId, h1))) as { basis: { hash: string } }).basis.hash;
    expect(h2).not.toBe(h1);
    expect(await reflect(await reflectReq(areaId, h2, { undoTo: h1 }))).toMatchObject({ ok: true, same: false, basis: { hash: h1 } });
    expect(await reflect(await reflectReq(areaId, h1, { undoTo: h1 }))).toMatchObject({ ok: true, same: true });
    const other = await w.newArea('HR', '반영취소다른');
    await open(other);
    expect((await rpc(COLLAB_EDIT_RPC_PATHS.reflectPhys, await reflectReq(other, null, { undoTo: h1 }))).status).toBe(400);
    expect(await reflect(await reflectReq(areaId, h1, { undoTo: null }))).toMatchObject({ ok: true, same: false, basis: null });
    await waitFor(() => !metaMap(c.doc).has('pm'), 5000, '방송');
    expect(await reflect(await reflectReq(areaId, null, { undoTo: null }))).toMatchObject({ ok: true, same: true, basis: null });
    expect(await count('model.phys_bases', 'area_id = $1', [areaId])).toBe(2);
  });

  it('[BH-model-501] 반영 거부 — 권한 없음 forbidden · 결재 중 review · 저장 실패면 문서 pm도 없음', async () => {
    const areaId = await w.newArea('HR', '반영거부');
    const c = await open(areaId);
    await edit(c, (d) => { addEntity(d, { id: 'e', name: '사원' }); });
    expect(await reflect(await reflectReq(areaId, null, { who: 'viewer' }))).toEqual({ ok: false, reason: 'forbidden' });
    await w.sql(`alter table model.phys_bases add constraint t013_ck check (area_id <> '${areaId}')`);
    try {
      expect((await rpc(COLLAB_EDIT_RPC_PATHS.reflectPhys, await reflectReq(areaId, null))).status).toBe(500);
    } finally {
      await w.sql('alter table model.phys_bases drop constraint t013_ck');
    }
    expect(physBasisOf(c.doc)).toBeNull();
    expect(await reflect(await reflectReq(w.areas.review, null))).toEqual({ ok: false, reason: 'review' });
  });

  it('[BH-model-516][BH-model-501] 작업 완료 버전에서 지우기 · 반영하면 작업 중으로 돌아간다', async () => {
    const { areaId } = await scene('완료버전');
    await w.sql(`update model.model_versions set work_st = 'done', work_rev = 5, work_start_at = now(), work_done_at = now(), work_done_by = 'mod' where area_id = $1`, [areaId]);
    await purge(await purgeReq(areaId, 'gp', [E('p'), R('r')]));
    expect(await work(areaId)).toEqual({ st: 'doing', rev: '6' });
  });
});
