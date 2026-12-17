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
    // (TP6303-RR1-06) 커밋이 막기를 풀었다 — area_revert 전에, 막힌 접속자가 같은 문서 막기 풂(moving on:false)을 받는다
    await waitFor(() => blocked.of('moving').some((x) => x.on === false), 10_000, '막기 풂 알림(area_retype 커밋)');
    expect(blocked.of('moving').map((x) => x.on)).toEqual([true, false]);
    // 같은 키 = 첫 결과(다시 쓰지 않음) · 다른 본문 = 409
    expect((await batch(areaId, 'area_retype', key, retypeP)).body).toMatchObject({ replayed: true, changeBatchId: r.body!.changeBatchId, areaDoc: { converted: 1, relinked: 1, dropped: 0 } });
    expect((await batch(areaId, 'area_retype', key, { ...retypeP, relink: [] })).status).toBe(409);
    // 되돌림 — 변경 전 값(판 포함). 그 묶음 뒤 저장된 편집이 없을 때만
    const rv = await batch(areaId, 'area_revert', `area_revert:${key}`, { of: key });
    expect(rv.status, JSON.stringify(rv.body)).toBe(200);
    // 참조 비교는 키 순서와 무관하게(되돌림은 변경 전 값을 그대로 쓰지만 Y 맵 값의 키 순서는 다를 수 있다)
    const refIs = (want: { area: string; id: string; ver: number }) => { const x = entitiesMap(m.doc).get('r1')?.get('ref') as Record<string, unknown> | undefined; return !!x && x.area === want.area && x.id === want.id && x.ver === want.ver && Object.keys(x).length === 3; };
    await waitFor(() => attrsOf(m.doc, 'e1')?.get('a1')?.get('type') === 'VARCHAR2' && refIs({ area: B, id: 'x1', ver: 2 }), 10_000, `되돌림 반영(응답 ${JSON.stringify(rv.body)})`);
    // (TP6303-RR1-02) 원래 묶음 · 되돌림 둘 다 커밋된 뒤 원래 묶음 재요청 = 되돌림 표시가 원래 성공보다 먼저(409 stale reverted — 원복된 문서를 성공으로 재응답하지 않음)
    const again = await batch(areaId, 'area_retype', key, retypeP);
    expect([again.status, again.body?.code], JSON.stringify(again.body)).toEqual([409, 'stale']);
    expect(String(again.body?.message)).toContain('reverted');
    // 커밋이 막기를 풀었다 — 편집이 다시 저장된다
    const saved = async (after: number, what: string) => {
      for (let t0 = Date.now(); (await seqNow()) <= after; await new Promise((res) => setTimeout(res, 20))) {
        if (Date.now() - t0 > 10_000) throw new Error(`${what}이 저장되지 않았습니다`);
      }
    };
    const s1 = await seqNow();
    setAttr(m.doc, 'e1', 'a1', { desc: '풀린 뒤 편집' });
    await saved(s1, '풀린 뒤 편집');

    // [TP6303-01] 새 옮기기 묶음 뒤 사용자 편집이 저장되면 그 묶음을 되돌리지 않는다(409 stale changed_after) — 편집 · 바뀐 타입 그대로
    const key2 = `area_move:${areaId}:2`;
    const r2 = await batch(areaId, 'area_retype', key2, retypeP);
    expect(r2.status, JSON.stringify(r2.body)).toBe(200);
    await waitFor(() => attrsOf(m.doc, 'e1')?.get('a1')?.get('type') === 'VARCHAR', 10_000, '두 번째 반영');
    const s2 = await seqNow();
    setAttr(m.doc, 'e1', 'a1', { desc: '묶음 뒤 편집' });
    await saved(s2, '묶음 뒤 편집');
    const rv2 = await batch(areaId, 'area_revert', `area_revert:${key2}`, { of: key2 });
    expect([rv2.status, rv2.body?.code], JSON.stringify(rv2.body)).toEqual([409, 'stale']);
    expect(String(rv2.body?.message)).toContain('changed_after');
    const s3 = await seqNow();
    await new Promise((res) => setTimeout(res, 200));
    expect(await seqNow()).toBe(s3);
    expect(attrsOf(m.doc, 'e1')?.get('a1')?.get('type')).toBe('VARCHAR');
    expect(attrsOf(m.doc, 'e1')?.get('a1')?.get('desc')).toBe('묶음 뒤 편집');
  });

  it('[TP6303-02] 되돌림 표시 — 결과 불명 뒤 api가 먼저 되돌린 키(앞선 묶음 없음)의 원래 묶음이 늦게 와도 적용하지 않는다(409 stale reverted)', async () => {
    const areaId = await area('표시303', seed);
    const key = `area_move:${areaId}:7`;
    const rv = await batch(areaId, 'area_revert', `area_revert:${key}`, { of: key });
    expect(rv.status, JSON.stringify(rv.body)).toBe(200);
    expect(rv.body).toMatchObject({ areaDoc: { converted: 0, relinked: 0, dropped: 0 } });
    const late = await batch(areaId, 'area_retype', key, retypeP);
    expect([late.status, late.body?.code], JSON.stringify(late.body)).toEqual([409, 'stale']);
    expect(String(late.body?.message)).toContain('reverted');
    expect(await w.sql(`select 1 from model.change_batches where request_key = $1`, [key])).toEqual([]);
  });

  it('[TP6303-06] 공통 엔터티(lib) 등록이 있는 원본 복제 — 쓰기 검증(lib-modified) 통과 · 복제본에는 등록 표시 없음 · 원본 그대로 · [TP6303-01] 복제 뒤 편집이 있으면 비우지 않음', async () => {
    const src = await area('공통원303', (d) => { seed(d); entitiesMap(d).get('e1')!.set('lib', true); });
    const dst = await area('공통본303');
    const key = `area_clone:${src}:lib`;
    const r = await batch(dst, 'area_clone', key, { from: { areaId: src, ver: 1 }, retype: [], relink: [], dropRefsTo: [] });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const c = await open('mod', dst);
    await waitFor(() => entitiesMap(c.doc).get('e1')?.get('name') === '주문', 10_000, '복제 반영');
    expect(entitiesMap(c.doc).get('e1')!.get('lib')).toBeUndefined();
    const s = await open('mod2', src);
    await waitFor(() => entitiesMap(s.doc).get('e1')?.get('lib') === true, 10_000, '원본 lib 그대로');
    // 막기가 풀린 뒤 사용자 편집 저장 → 복제 되돌림(비우기)은 409 stale changed_after · 문서 그대로
    const seqOf = async () => Number((await w.sql<{ s: string | null }>(`select max(seq) as s from model.ydoc_updates where area_id = $1`, [dst]))[0]!.s ?? 0);
    const s0 = await seqOf();
    addEntity(c.doc, { id: 'u1', name: '사용자 엔터티', phys: 'USR', attrs: [] });
    for (let t0 = Date.now(); (await seqOf()) <= s0; await new Promise((res) => setTimeout(res, 20))) {
      if (Date.now() - t0 > 10_000) throw new Error('복제 뒤 편집이 저장되지 않았습니다');
    }
    const clr = await batch(dst, 'area_revert', `area_revert:${key}`, { of: key });
    expect([clr.status, clr.body?.code], JSON.stringify(clr.body)).toEqual([409, 'stale']);
    expect(entitiesMap(c.doc).has('u1')).toBe(true);
    expect(entitiesMap(c.doc).has('e1')).toBe(true);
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
