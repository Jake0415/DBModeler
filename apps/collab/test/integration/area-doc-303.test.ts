// T-P6-303 통합 — 실제 collab 서버(포트 0) + 내부 RPC + @hocuspocus/provider + Testcontainers Postgres.
// 영역 옮기기 · 복제 작업본 묶음(D-185 · D-186): area_retype(타입 · 참조 한 갱신 · 접속자 반영 · before_bulk · request_key) · 같은 키 재응답 ·
// 문서 전체 막기(area-docs/holds — 사용자 쓰기 reject moving · 묶음 커밋이 풂) · area_revert(변경 전 값 복원) · area_clone(빈 v1 문서로 복사 · 비어 있지 않으면 422) ·
// 실행자 area.manage 재검사(모델러 403).
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { COLLAB_RPC_PREFIX } from '@neodb/domain';
import { SCHEMA_VER, addEntity, areaHoldPath, attrsOf, batchPath, createDoc, docName, entitiesMap, setAttr } from '@neodb/model-doc';
import { addUser } from '../../../api/test/integration/api.js';
import { startCollab, type CollabServer } from '../../src/server.js';
import { TestClient, waitFor } from './client.js';
import { startWorld, type World } from './setup.js';

const SECRET = 'area-doc-303-secret';
const B = '00000000-0000-4000-8000-0000000000b1';
const B2 = '00000000-0000-4000-8000-0000000000b2';

describe('통합: 영역 옮기기 · 복제 작업본 묶음(T-P6-303)', () => {
  let w: World;
  let srv: CollabServer;
  const clients: TestClient[] = [];
  const open = async (who: string, areaId: string) => { const c = await TestClient.open({ url: srv.url, name: docName(areaId, 1), cookie: w.tok[who] ?? (await w.newSession(who)) }); clients.push(c); return c; };
  const sessRev = async (who: string) => Number((await w.sql<{ sess_rev: string }>(`select sess_rev from iam.users where id = $1`, [who]))[0]!.sess_rev);

  async function post(route: string, body: unknown) {
    const res = await fetch(`${srv.rpcUrl}${route}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-neodb-rpc-secret': SECRET, 'x-request-id': 'rid-303' }, body: JSON.stringify(body) });
    const text = await res.text();
    return { status: res.status, body: (text ? JSON.parse(text) : null) as Record<string, unknown> | null };
  }
  const batch = async (areaId: string, kind: string, requestKey: string, payload: unknown, who = 'adm303') => post(batchPath(COLLAB_RPC_PREFIX, areaId, 1), {
    kind, requestKey, baseSeq: 0, expect: { importBatchId: null, importBatchRev: null }, actor: { id: who, name: `시험 ${who}`, sessRev: await sessRev(who) },
    origin: { ip: '127.0.0.1', ua: null, requestId: null }, audit: { act: '업무 영역 작업본', kind: 'admin', target: areaId, why: '', sysCode: 'HR' }, payload,
  });

  async function area(name: string, build?: (d: Y.Doc) => void) {
    const areaId = await w.newArea('HR', name);
    const doc = createDoc({ systemCode: 'HR', area: areaId, ver: 1 });
    build?.(doc);
    await w.sql(`insert into model.ydoc_checkpoints (area_id, ver, seq, kind, state, schema_ver) values ($1, 1, 0, 'manual', $2, $3)`, [areaId, Buffer.from(Y.encodeStateAsUpdate(doc)), SCHEMA_VER]);
    return areaId;
  }
  const seed = (d: Y.Doc) => {
    addEntity(d, { id: 'e1', name: '주문', phys: 'ORDR', attrs: [{ id: 'a1', name: '번호', phys: 'NO', type: 'VARCHAR2', len: 20 }] });
    addEntity(d, { id: 'r1', name: '고객', phys: 'CUST', ref: { area: B, id: 'x1', ver: 2 } });
  };
  const retypeP = { retype: [{ entityId: 'e1', attrId: 'a1', type: 'VARCHAR', len: 20, scale: null }], relink: [{ from: B, to: B2, toName: '고객 복제' }] };

  beforeAll(async () => {
    w = await startWorld();
    await addUser(w.pg.db, { id: 'adm303', roles: ['admin'] });
    const secretFile = path.join(mkdtempSync(path.join(tmpdir(), 'collab-303-')), 'secret');
    writeFileSync(secretFile, `${SECRET}\n`);
    srv = await startCollab(w.cfg({ COLLAB_RPC_PORT: '0', COLLAB_RPC_HOST: '127.0.0.1', COLLAB_RPC_SECRET_FILE: secretFile, COLLAB_BATCH_TIMEOUT_MS: '5000' }), () => undefined);
  }, 300_000);
  afterAll(async () => {
    for (const c of clients) c.destroy();
    await srv?.shutdown();
    await w?.stop();
  });

  it('area_retype — 막기(on)로 사용자 쓰기 거부 → 묶음 커밋(타입 · 참조 한 갱신 · 접속자 반영 · 막기 풂) → 같은 키 재응답 → area_revert 복원', async () => {
    const areaId = await area('옮김303', seed);
    const blocked = await open('mod', areaId);
    const m = await open('mod2', areaId);
    const key = `area_move:${areaId}:1`;
    const seqNow = async () => Number((await w.sql<{ s: string | null }>(`select max(seq) as s from model.ydoc_updates where area_id = $1`, [areaId]))[0]!.s ?? 0);
    expect((await post(areaHoldPath(COLLAB_RPC_PREFIX), { key, on: true, docs: [{ areaId, ver: 1 }] })).status).toBe(200);
    await waitFor(() => blocked.of('moving').some((x) => x.on), 10_000, '막기 알림');
    // 막힌 동안 모델러 편집은 받지 않는다(reject moving · 저장 순번 그대로)
    const before = await seqNow();
    setAttr(blocked.doc, 'e1', 'a1', { name: '막힌 편집' });
    await waitFor(() => blocked.of('reject').length > 0, 10_000, '거부');
    expect(blocked.of('reject')[0]).toMatchObject({ reason: 'moving' });
    expect(await seqNow()).toBe(before);

    const r = await batch(areaId, 'area_retype', key, retypeP);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ replayed: false, areaDoc: { converted: 1, relinked: 1, dropped: 0 } });
    await waitFor(() => attrsOf(m.doc, 'e1')?.get('a1')?.get('type') === 'VARCHAR' && (entitiesMap(m.doc).get('r1')?.get('ref') as { area?: string })?.area === B2, 10_000, '반영');
    const cb = await w.sql<{ kind: string; request_key: string }>(`select kind, request_key from model.change_batches where id = $1`, [r.body!.changeBatchId]);
    expect(cb).toEqual([{ kind: 'bulk', request_key: key }]);
    expect((await w.sql<{ label: string }>(`select label from model.ydoc_checkpoints where area_id = $1 and kind = 'before_bulk'`, [areaId])).map((x) => x.label)).toEqual(['업무 영역 옮기기 전']);
    // 커밋이 막기를 풀었다 — 편집이 다시 저장된다
    setAttr(m.doc, 'e1', 'a1', { desc: '풀린 뒤 편집' });
    for (let t0 = Date.now(); (await seqNow()) <= before + 1; await new Promise((res) => setTimeout(res, 20))) {
      if (Date.now() - t0 > 10_000) throw new Error('풀린 뒤 편집이 저장되지 않았습니다');
    }
    // 같은 키 = 첫 결과(다시 쓰지 않음) · 다른 본문 = 409
    expect((await batch(areaId, 'area_retype', key, retypeP)).body).toMatchObject({ replayed: true, changeBatchId: r.body!.changeBatchId, areaDoc: { converted: 1, relinked: 1, dropped: 0 } });
    expect((await batch(areaId, 'area_retype', key, { ...retypeP, relink: [] })).status).toBe(409);
    // 되돌림 — 변경 전 값(판 포함)
    const rv = await batch(areaId, 'area_revert', `area_revert:${key}`, { of: key });
    expect(rv.status, JSON.stringify(rv.body)).toBe(200);
    await waitFor(() => attrsOf(m.doc, 'e1')?.get('a1')?.get('type') === 'VARCHAR2' && JSON.stringify(entitiesMap(m.doc).get('r1')?.get('ref')) === JSON.stringify({ area: B, id: 'x1', ver: 2 }), 10_000, '되돌림 반영');
  });

  it('실행자 재검사 — 모델러(area.manage 없음)는 403 forbidden, 문서 그대로', async () => {
    const areaId = await area('권한303', seed);
    const r = await batch(areaId, 'area_retype', `area_move:${areaId}:1`, retypeP, 'mod');
    expect([r.status, r.body?.code]).toEqual([403, 'forbidden']);
  });

  it('area_clone — 원본 작업본을 빈 v1 문서로(참조 다시 잇기 · 제외), 비어 있지 않은 대상은 422 not_empty · area_revert로 비우기', async () => {
    const src = await area('복제원303', seed);
    const dst = await area('복제본303');
    const key = `area_clone:${src}:k1`;
    const payload = { from: { areaId: src, ver: 1 }, retype: retypeP.retype, relink: retypeP.relink, dropRefsTo: [] };
    const r = await batch(dst, 'area_clone', key, payload);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ areaDoc: { converted: 1, relinked: 1, dropped: 0 } });
    const c = await open('mod', dst);
    await waitFor(() => entitiesMap(c.doc).get('e1')?.get('name') === '주문', 10_000, '복제 반영');
    expect((await batch(dst, 'area_clone', key, payload)).body).toMatchObject({ replayed: true });
    const again = await batch(dst, 'area_clone', `area_clone:${src}:k2`, payload);
    expect([again.status, again.body?.code, (again.body?.issues as unknown[])?.[0]]).toEqual([422, 'rejected', { code: 'not_empty', path: 'doc' }]);
    const clr = await batch(dst, 'area_revert', `area_revert:${key}`, { of: key });
    expect(clr.status, JSON.stringify(clr.body)).toBe(200);
    await waitFor(() => entitiesMap(c.doc).size === 0, 10_000, '비우기 반영');
    // 되돌릴 묶음이 없으면 바꾸지 않고 성공
    expect((await batch(dst, 'area_revert', `area_revert:area_clone:${src}:none`, { of: `area_clone:${src}:none` })).body).toMatchObject({ areaDoc: { converted: 0, relinked: 0, dropped: 0 } });
  });
});
