// T-P2-403 통합 — 실제 collab 서버(포트 0) + @hocuspocus/provider 클라이언트 + Testcontainers Postgres(0000 ~ 0007).
// 인증 거부 사유 · Origin · 존재 숨김 · 조회 전용 · 검증 거부(저장 · 방송 없음) · 보정 트랜잭션 · 회수 · 역할 변경 · /healthz · 정상 종료.
import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
  addEntity, addRelation, checkStructure, deleteEntity, docName, entitiesMap, relationsMap, setAttrStd, setRelationMarks, toDdlExtra, toSnapshot, type DelMark,
} from '@neodb/model-doc';
import { PW, startApi } from '../../../api/test/integration/api.js';
import { AREA_STATE_PATH } from '../../src/area-state.js';
import { startCollab, type CollabServer } from '../../src/server.js';
import { TestClient, waitFor } from './client.js';
import { startWorld, type World } from './setup.js';

let w: World;
let app: CollabServer;
const open: TestClient[] = [];
const origin = () => `http://127.0.0.1:${app.port}`;
async function connect(who: string | null, name: string, o: { cookie?: string; origin?: string } = {}) {
  const r = await TestClient.tryOpen({ url: app.url, name, cookie: o.cookie ?? (who ? w.tok[who] : undefined), origin: o.origin ?? origin() });
  open.push(r.client);
  return r;
}
const rows = async (area: string, user?: string | null) =>
  Number((await w.sql<{ n: string }>(`select count(*) as n from model.ydoc_updates where area_id = $1 ${user === undefined ? '' : user === null ? 'and user_id is null' : 'and user_id = $2'}`, user ? [area, user] : [area]))[0]!.n);
/** 문서(ver 1)의 마지막 저장 순번 — 편집 전 기준값 */
const lastSeq = async (area: string) =>
  Number((await w.sql<{ s: string | null }>(`select max(seq) as s from model.ydoc_updates where area_id = $1 and ver = 1`, [area]))[0]!.s ?? 0);
/** 쓰기 연결 + 첫 동기화 ACK까지(TP6408-01) — 첫 동기화 ACK(새 내용 없는 SyncStep2에 현재 순번)는 접속 뒤 늦게 올 수 있다. 받기 전에 ACK 기준값을 잡으면 그것을 편집 저장 ACK로 착각한다 */
async function connectSynced(who: string, name: string) {
  const c = (await connect(who, name)).client;
  await waitFor(() => c.of('ack').length > 0, 5000, `첫 동기화 ACK(${name})`);
  return c;
}
/**
 * 편집 저장 확인(TP6408-01) — 누적 ACK 수가 아니라 편집 전 순번(before)보다 큰 순번의 ACK를 기다리고, 받은 마지막 순번까지의 DB 갱신을 재생해
 * 그 엔터티 · 관계(ids)가 모두 들어 있을 때까지 본다(편집 여러 건이 갱신 여러 개로 나뉘어 저장될 수 있다)
 */
async function savedEdit(c: TestClient, area: string, before: number, ids: string | string[], label: string) {
  const want = typeof ids === 'string' ? [ids] : ids;
  const end = Date.now() + 5000;
  let seq = before;
  let missing = want;
  while (missing.length > 0 && Date.now() < end) {
    await waitFor(() => c.of('ack').some((a) => a.seq > seq), Math.max(1, end - Date.now()), label);
    seq = Math.max(...c.of('ack').map((a) => a.seq));
    const doc = new Y.Doc();
    const ups = await w.sql<{ update: Buffer }>(`select update from model.ydoc_updates where area_id = $1 and ver = 1 and seq <= $2 order by seq`, [area, seq]);
    for (const u of ups) Y.applyUpdate(doc, new Uint8Array(u.update));
    missing = want.filter((id) => !entitiesMap(doc).has(id) && !relationsMap(doc).has(id));
  }
  expect(missing, `${label} — 순번 ${seq}까지의 갱신에 없음 · 알림 ${JSON.stringify(c.notices)}`).toEqual([]);
}

beforeAll(async () => {
  w = await startWorld();
  app = await startCollab(w.cfg(), () => undefined);
}, 300_000);
afterAll(async () => {
  for (const c of open) c.destroy();
  await app?.shutdown();
  await w?.stop();
});

describe('인증(세션 쿠키 neodb_sid — 권한 영향 ①)', () => {
  it('[RP-R02][ARCH-13.1] 쿠키 없음 session-invalid · 모르는 쿠키 session-expired · 회수 rev session-revoked · 중지 session-revoked · 변경 전용 session-invalid · 기한 지남 session-expired', async () => {
    const name = docName(w.areas.hr, 1);
    expect((await connect(null, name)).denied).toBe('session-invalid');
    expect((await connect(null, name, { cookie: 'nope' })).denied).toBe('session-expired');
    expect((await connect(null, name, { cookie: await w.newSession('mod', { rev: 99 }) })).denied).toBe('session-revoked');
    expect((await connect('stopped', name)).denied).toBe('session-revoked');
    expect((await connect('temp', name)).denied).toBe('session-invalid');
    expect((await connect(null, name, { cookie: await w.newSession('mod', { expiresInMs: -1000 }) })).denied).toBe('session-expired');
    expect((await connect(null, name, { cookie: await w.newSession('mod', { lastSeenAgoMs: 31 * 60_000 }) })).denied).toBe('session-expired');
  });

  it('[RP-R02] 실제 api 로그인 쿠키로 접속된다(같은 세션 저장 형식 · sha256)', async () => {
    const api = await startApi(w.appUrl);
    try {
      const r = await api.login('mod2', PW);
      expect(r.status).toBe(200);
      const c = await connect(null, docName(w.areas.hr, 1), { cookie: r.cookie! });
      expect(c.denied).toBeNull();
      expect(c.client.readOnly).toBe(false);
    } finally {
      await api.app.close();
    }
  });

  it('[RP-R02][ARCH-13.1] Origin이 요청 host와 다르면 업그레이드를 403으로 거부한다', async () => {
    const status = (o: string) => new Promise<number>((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port: app.port, path: '/', headers: {
        Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==', Origin: o,
      } });
      req.on('response', (res) => resolve(res.statusCode ?? 0));
      req.on('upgrade', (res, sock) => { sock.destroy(); resolve(res.statusCode ?? 101); });
      req.on('error', reject);
      req.end();
    });
    expect(await status('http://evil.example')).toBe(403);
    expect(await status('null')).toBe(403);
    expect(await status(origin())).toBe(101);
  });
});

describe('열람 범위 · 존재 숨김(권한 영향 ② · §13.2)', () => {
  it('[RP-R02][ARCH-13.2] 범위 밖 · 없는 영역 · 없는 버전 · 형식 밖 이름은 모두 not-found(같은 답)', async () => {
    const answers = [
      (await connect('ext', docName(w.areas.hr, 1))).denied, // 감리 — 담당(FIN) 밖
      (await connect('mod', docName('00000000-0000-4000-8000-000000000000', 1))).denied,
      (await connect('ext', docName(w.areas.gone, 1))).denied, // 삭제 보관 영역도 범위 밖이면 not-found(T-P6-405)
      (await connect('mod', docName(w.areas.hr, 2))).denied,
      (await connect('mod', 'model:xyz:1')).denied,
    ];
    expect(answers).toEqual(['not-found', 'not-found', 'not-found', 'not-found', 'not-found']);
    expect((await connect('ext', docName(w.areas.fin, 1))).denied).toBeNull(); // 담당 안은 열린다
  });

  it('[BH-model-527][F-1836][T-P6-405] 삭제(30일 보관) 영역은 조회 범위 안이면 조회 전용으로 열린다 — 쓰기 read-only 거부 · DB 행 0 · 역할 재판정도 풀지 못함', async () => {
    const area = await w.newArea('HR', '보관열기');
    const live = await w.newArea('HR', '보관대조'); // 같은 사람의 살아 있는 영역 연결 — 재판정이 끝났다는 관찰 신호(TP6405-02)
    // 삭제 보관 = deleted_at + purge_at + off(area-life cleanup delete와 같은 꼴 — areas_off_ck: off면 off_at 필요)
    await w.sql(`update catalog.areas set off = true, off_at = now(), deleted_at = now(), purge_at = now() + interval '30 days' where id = $1`, [area]);
    // 편집 역할 없이 시작 — 재판정(역할 다시 줌)이 살아 있는 영역은 쓰기 가능으로 바꾸고, 보관 영역은 그대로 조회 전용이어야 한다
    await w.sql(`delete from iam.user_roles where user_id = 'bizin'`);
    try {
      const r = await connect('bizin', docName(area, 1));
      expect(r.denied).toBeNull(); // 수정 전(main)은 not-found(4404)
      const c = r.client;
      expect(c.readOnly).toBe(true);
      const ctrl = (await connect('bizin', docName(live, 1))).client;
      expect(ctrl.readOnly).toBe(true);
      addEntity(c.doc, { id: 'e-held', name: '보관 중 편집' });
      await waitFor(() => c.of('reject').length > 0, 5000, '보관 중 영역 거부');
      expect(c.of('reject')[0]).toMatchObject({ reason: 'read-only' });
      expect(await rows(area)).toBe(0);
      // 재판정(역할 변경 알림) — 기존 연결의 판정이 끝날 때까지 기다린다: 같은 알림 처리에서 살아 있는 영역 연결이 쓰기 가능으로 바뀜(state 알림)
      const states = c.of('state').length;
      await w.sql(`insert into iam.user_roles (user_id, role) values ('bizin', 'biz')`);
      await w.sql(`select pg_notify('iam_sess_rev', $1)`, [JSON.stringify({ userId: 'bizin', rev: 0 })]);
      await waitFor(() => ctrl.readOnly === false, 5000, '재판정 완료(살아 있는 영역 쓰기 가능)');
      // 보관 영역 연결은 재판정 뒤에도 조회 전용 — 쓰기 가능 알림을 받지 않았고, 쓰기는 read-only 거부 · 미반영
      expect(c.readOnly).toBe(true);
      expect(c.of('state').slice(states).every((s) => s.readOnly === true)).toBe(true);
      addEntity(c.doc, { id: 'e-held2', name: '재판정 뒤 편집' });
      await waitFor(() => c.of('reject').length > 1, 5000, '재판정 뒤 거부');
      expect(c.of('reject')[1]).toMatchObject({ reason: 'read-only' });
      expect(await rows(area)).toBe(0);
      // 다시 접속해도(문서가 이미 적재된 뒤 · 편집 역할 있음) 조회 전용 — 앞 연결의 편집은 반영 · 방송되지 않았다
      const c2 = (await connect('bizin', docName(area, 1))).client;
      expect(c2.readOnly).toBe(true);
      expect(c2.doc.getMap('entities').has('e-held')).toBe(false);
      expect(c2.doc.getMap('entities').has('e-held2')).toBe(false);
    } finally {
      await w.sql(`insert into iam.user_roles (user_id, role) values ('bizin', 'biz') on conflict do nothing`);
    }
  });

  it('[BH-model-527][T-P6-405][TP6405-01] 만료된 고정이 남은 보관 영역도 조회 전용으로 열린다 — 고정 만료 쓰기 없음(DB 고정 칸 · rev · 감사 그대로) · 4500 없음', async () => {
    const area = await w.newArea('HR', '보관고정만료');
    await w.sql(`update model.model_versions set frozen_seq = 0, frozen_hash = $2, frozen_at = now() - interval '20 minutes', frozen_by = 'mod', freeze_key = 'K-HELD',
      freeze_expires_at = now() - interval '10 minutes' where area_id = $1 and ver = 1`, [area, 'd'.repeat(64)]);
    await w.sql(`update catalog.areas set off = true, off_at = now(), deleted_at = now(), purge_at = now() + interval '30 days' where id = $1`, [area]);
    const snap = () => w.sql(`select freeze_key, frozen_seq, frozen_hash, frozen_at, frozen_by, freeze_expires_at, rev, updated_at from model.model_versions where area_id = $1 and ver = 1`, [area]);
    const audits = async () => (await w.sql<{ n: number }>(`select count(*)::int as n from audit.events where act = '고정 만료 해제' and target = $1`, [`${area}:1`]))[0]!.n;
    const before = await snap();
    expect(before[0]).toMatchObject({ freeze_key: 'K-HELD' });
    const r = await connect('mod', docName(area, 1));
    expect(r.denied).toBeNull(); // 수정 전: 적재가 고정을 풀고 다시 읽을 때 보관 영역을 빼서 load-failed(4500)
    expect(r.client.readOnly).toBe(true);
    expect(r.client.closeReasons).not.toContain('load-failed');
    // 적재된 문서에 다시 붙어도(접속 재판정) 같다
    const r2 = await connect('mod', docName(area, 1));
    expect(r2.denied).toBeNull();
    expect(r2.client.readOnly).toBe(true);
    // 조회 전용 — DB에 아무것도 쓰지 않았다(고정 칸 · rev · updated_at · 만료 해제 감사 그대로)
    expect(await snap()).toEqual(before);
    expect(await audits()).toBe(0);
    // 만료 정리(sweep)도 보관 영역의 고정을 건드리지 않는다 — 열린 조회 연결이 고정 해제 알림으로 닫히지 않게
    await app.freeze.sweep();
    expect(await snap()).toEqual(before);
    expect(r.client.closeReasons).toEqual([]);
  });
});

describe('T-P6-408 · D-195 — 공동 편집이 시스템 사용 중지 · 삭제도 따름(F-1899)', () => {
  // 시험 준비는 DB로 직접 — 사용 중인 영역이 있는 시스템은 API가 끄지 못하므로(system-life) 영역은 켜 둔 채 시스템 행만 바꾼다(API를 거친 사용 중지 영역 아래 되살리기와 같은 상태)
  const sysOffSql = `update catalog.systems set off = true where code = $1`;
  const sysDelSql = `update catalog.systems set off = true, deleted_at = now(), purge_at = now() + interval '30 days' where code = $1`;
  const sysLiveSql = `update catalog.systems set off = false, deleted_at = null, purge_at = null where code = $1`;
  const SYS = 'HR';

  it('[F-1899][T-P6-408] 시스템이 사용 중지 · 삭제면 켜진 영역 문서도 조회 전용으로 열린다 — 쓰기 read-only 거부 · DB 행 0, 연결을 연 채 꺼져도(알림 없이) 다음 쓰기 거부, 다시 켜면 쓰기 가능', async () => {
    try {
      for (const [kind, closeSql] of [['중지', sysOffSql], ['삭제', sysDelSql]] as const) {
        const area = await w.newArea(SYS, `시스템${kind}열기`);
        await w.sql(closeSql, [SYS]);
        const r = await connect('mod', docName(area, 1));
        expect(r.denied).toBeNull();
        const c = r.client;
        expect(c.readOnly).toBe(true); // 수정 전은 false(영역 행만 봄)
        addEntity(c.doc, { id: 'e-sys', name: `시스템 ${kind} 중 편집` });
        await waitFor(() => c.of('reject').length > 0, 5000, `시스템 ${kind} 거부`);
        expect(c.of('reject')[0]).toMatchObject({ reason: 'read-only' });
        expect(await rows(area)).toBe(0);
        c.destroy();
        // 다시 켬 — 새 접속은 쓰기 가능, 쓰기가 저장된다
        await w.sql(sysLiveSql, [SYS]);
        const c2 = await connectSynced('mod', docName(area, 1));
        expect(c2.readOnly).toBe(false);
        expect(c2.doc.getMap('entities').has('e-sys')).toBe(false);
        const s0 = await lastSeq(area);
        addEntity(c2.doc, { id: 'e-live', name: '다시 켠 뒤 편집' });
        await savedEdit(c2, area, s0, 'e-live', `시스템 ${kind} — 다시 켠 뒤 저장`);
        expect(await rows(area), `${kind} ${JSON.stringify(c2.notices)}`).toBe(1);
        // 연결을 연 채 시스템이 꺼짐(알림 없음) — 다음 쓰기는 영역 상태 확인(안전망)에서 거부
        await w.sql(closeSql, [SYS]);
        const acked = c2.acked;
        addEntity(c2.doc, { id: 'e-after', name: `열린 채 시스템 ${kind} 뒤 편집` });
        await waitFor(() => c2.of('reject').length > 0, 5000, `열린 채 시스템 ${kind} 뒤 거부`);
        expect(c2.of('reject')[0]).toMatchObject({ reason: 'read-only' });
        await waitFor(() => c2.readOnly === true, 5000, `열린 채 시스템 ${kind} — 조회 전용 알림`);
        expect(c2.acked).toBe(acked);
        expect(await rows(area)).toBe(1);
        c2.destroy();
        await w.sql(sysLiveSql, [SYS]);
      }
    } finally {
      await w.sql(sysLiveSql, [SYS]);
    }
  });

  it('[F-1899][T-P6-408] 쓰기의 상태 확인 뒤 · 저장 전에 시스템 사용 중지 · 삭제가 (알림 없이) 커밋되면 저장 트랜잭션이 거절한다 — 갱신 행 0 · ACK 0 · 조회 전용, 다시 켠 뒤 쓰기는 저장', async () => {
    try {
      for (const [kind, closeSql] of [['중지', sysOffSql], ['삭제', sysDelSql]] as const) {
        const area = await w.newArea(SYS, `시스템저장경합${kind}`);
        const c = await connectSynced('mod', docName(area, 1));
        expect(c.readOnly).toBe(false);
        // 시험 갈고리 — 이 영역의 저장(Store.saveBatch)만 붙든다. 쓰기 메시지의 상태 확인(beforeHandleMessage)은 이미 지났다(live)
        const orig = app.store.saveBatch;
        let inSave = false;
        let release!: () => void;
        const gate = new Promise<void>((r) => { release = r; });
        app.store.saveBatch = async (a, ver, rs, cp) => {
          if (a === area) { inSave = true; await gate; }
          return orig.call(app.store, a, ver, rs, cp);
        };
        const acked = c.acked;
        try {
          addEntity(c.doc, { id: 'e-race', name: `확인 뒤 시스템 ${kind}` });
          await waitFor(() => inSave, 5000, `시스템 ${kind} — 저장 시작`);
          await w.sql(closeSql, [SYS]); // collab에 알리지 않는다
          release();
          await waitFor(() => c.readOnly === true, 5000, `시스템 ${kind} — 저장 거절 뒤 조회 전용`); // 수정 전은 저장 · ACK
        } finally {
          app.store.saveBatch = orig;
          release();
        }
        expect(c.acked).toBe(acked);
        expect(await rows(area)).toBe(0);
        c.destroy();
        await w.sql(sysLiveSql, [SYS]);
        const c2 = await connectSynced('mod', docName(area, 1));
        expect(c2.readOnly).toBe(false);
        expect(c2.doc.getMap('entities').has('e-race')).toBe(false);
        const s0 = await lastSeq(area);
        addEntity(c2.doc, { id: 'e-after', name: `시스템 ${kind} 풀린 뒤 편집` });
        await savedEdit(c2, area, s0, 'e-after', `시스템 ${kind} 풀린 뒤 저장`);
        expect(await rows(area)).toBe(1);
        c2.destroy();
      }
    } finally {
      await w.sql(sysLiveSql, [SYS]);
    }
  });
});

describe('T-P6-407 · D-194 — 공동 편집이 영역 사용 중지 · 삭제를 바로 따름(P6A-1 · P6A-2)', () => {
  const offSql = `update catalog.areas set off = true, off_at = now() where id = $1`;
  const delSql = `update catalog.areas set off = true, off_at = now(), deleted_at = now(), purge_at = now() + interval '30 days' where id = $1`;
  const liveSql = `update catalog.areas set off = false, off_at = null, deleted_at = null, purge_at = null where id = $1`;

  it('[P6A-2][T-P6-407] 사용 중지(off) 영역은 담당 모델러도 조회 전용으로 열린다 — 쓰기 read-only 거부 · DB 행 0, 다시 사용하면 쓰기 가능', async () => {
    const area = await w.newArea('HR', '중지열기');
    await w.sql(offSql, [area]);
    const r = await connect('mod', docName(area, 1));
    expect(r.denied).toBeNull();
    const c = r.client;
    expect(c.readOnly).toBe(true); // 수정 전은 false(deleted만 조회 전용)
    addEntity(c.doc, { id: 'e-off', name: '중지 중 편집' });
    await waitFor(() => c.of('reject').length > 0, 5000, '중지 영역 거부');
    expect(c.of('reject')[0]).toMatchObject({ reason: 'read-only' });
    expect(await rows(area)).toBe(0);
    // 다시 사용 — 새 접속은 쓰기 가능, 쓰기가 저장된다
    await w.sql(liveSql, [area]);
    c.destroy(); // 거부받은 클라이언트는 문서를 다시 받는다(§13.1 ‘거부’ 2) — 새 연결로 대신
    const c2 = await connectSynced('mod', docName(area, 1));
    expect(c2.readOnly).toBe(false);
    const s0 = await lastSeq(area);
    addEntity(c2.doc, { id: 'e-live', name: '다시 사용 뒤 편집' });
    await savedEdit(c2, area, s0, 'e-live', '다시 사용 뒤 저장');
    expect(await rows(area)).toBe(1);
  });

  it('[P6A-1][T-P6-407] 연결을 연 채 영역이 삭제 · 사용 중지되면(알림 없이) 다음 쓰기는 반영되지 않고 조회 전용 — 되살리면 다시 쓰기 가능(안전망)', async () => {
    const area = await w.newArea('HR', '열린채삭제');
    const c = await connectSynced('mod', docName(area, 1));
    expect(c.readOnly).toBe(false);
    const s0 = await lastSeq(area);
    addEntity(c.doc, { id: 'e-1', name: '삭제 전 편집' });
    await savedEdit(c, area, s0, 'e-1', '삭제 전 저장');
    expect(await rows(area)).toBe(1);
    // 삭제(30일 보관) — collab에 알리지 않는다(api 알림 실패 · 꺼짐과 같은 상황)
    await w.sql(delSql, [area]);
    let acked = c.acked;
    addEntity(c.doc, { id: 'e-2', name: '삭제 뒤 편집' });
    await waitFor(() => c.of('reject').length > 0, 5000, '삭제 뒤 쓰기 거부');
    expect(c.of('reject')[0]).toMatchObject({ reason: 'read-only' });
    await waitFor(() => c.readOnly === true, 5000, '조회 전용 알림');
    expect(c.acked).toBe(acked); // 수정 전은 ACK · 저장(행 2)
    expect(await rows(area)).toBe(1);
    // 되살림 — 다시 쓰기가 저장된다(거부받은 클라이언트는 문서를 다시 받는다 — 새 연결로 대신)
    c.destroy();
    await w.sql(liveSql, [area]);
    const c2 = await connectSynced('mod', docName(area, 1));
    expect(c2.readOnly).toBe(false);
    expect(c2.doc.getMap('entities').has('e-2')).toBe(false); // 삭제 뒤 편집은 반영 · 방송되지 않았다
    const s1 = await lastSeq(area);
    addEntity(c2.doc, { id: 'e-3', name: '되살린 뒤 편집' });
    await savedEdit(c2, area, s1, 'e-3', '되살린 뒤 저장');
    expect(await rows(area)).toBe(2);
    // 사용 중지도 같다(열린 연결 · 알림 없음)
    await w.sql(offSql, [area]);
    acked = c2.acked;
    addEntity(c2.doc, { id: 'e-4', name: '중지 뒤 편집' });
    await waitFor(() => c2.of('reject').length > 0, 5000, '중지 뒤 쓰기 거부');
    expect(c2.of('reject')[0]).toMatchObject({ reason: 'read-only' });
    expect(c2.acked).toBe(acked);
    expect(await rows(area)).toBe(2);
  });

  it('[P6A-1][T-P6-407] 수정 1 TP6407-01 — 쓰기의 영역 상태 확인 뒤 · 저장 전에 삭제 · 사용 중지가 (알림 없이) 커밋되면 저장 트랜잭션이 거절한다 — 갱신 행 0 · ACK 0 · 조회 전용, 되살리기 · 다시 사용 뒤 쓰기는 저장', async () => {
    for (const [kind, closeSql] of [['삭제', delSql], ['중지', offSql]] as const) {
      const area = await w.newArea('HR', `저장경합${kind}`);
      const c = await connectSynced('mod', docName(area, 1));
      expect(c.readOnly).toBe(false);
      // 시험 갈고리 — 이 영역의 저장(Store.saveBatch)만 붙든다. 쓰기 메시지의 영역 상태 확인(beforeHandleMessage)은 이미 지났다(live)
      const orig = app.store.saveBatch;
      let inSave = false;
      const entered = () => { inSave = true; };
      let release!: () => void;
      const gate = new Promise<void>((r) => { release = r; });
      app.store.saveBatch = async (a, ver, rs, cp) => {
        if (a === area) { entered(); await gate; }
        return orig.call(app.store, a, ver, rs, cp);
      };
      const acked = c.acked;
      try {
        addEntity(c.doc, { id: 'e-race', name: `확인 뒤 ${kind}` });
        await waitFor(() => inSave, 5000, `${kind} — 저장 시작`);
        await w.sql(closeSql, [area]); // collab에 알리지 않는다(COLLAB_RPC_URL 없음 · 알림 실패와 같은 상황)
        release();
        await waitFor(() => c.readOnly === true, 5000, `${kind} — 저장 거절 뒤 조회 전용`); // 수정 전은 저장 · ACK(조회 전용 아님)
        await waitFor(() => c.closeReasons.includes('owner-conflict'), 5000, `${kind} — 거절된 편집이 남은 메모리 문서를 내림`);
      } finally {
        app.store.saveBatch = orig;
        release();
      }
      expect(c.acked).toBe(acked);
      expect(await rows(area)).toBe(0);
      c.destroy();
      // 되살리기 · 다시 사용 — 새 연결은 DB 문서(거절된 편집 없음)를 받고 쓰기가 저장된다
      await w.sql(liveSql, [area]);
      const c2 = await connectSynced('mod', docName(area, 1));
      expect(c2.readOnly).toBe(false);
      expect(c2.doc.getMap('entities').has('e-race')).toBe(false);
      const s0 = await lastSeq(area);
      addEntity(c2.doc, { id: 'e-after', name: `${kind} 풀린 뒤 편집` });
      await savedEdit(c2, area, s0, 'e-after', `${kind} 풀린 뒤 저장`);
      expect(await rows(area)).toBe(1);
      c2.destroy();
    }
  });

  describe('영역 상태 바뀜 알림(내부 RPC area-docs/state)', () => {
    const SECRET = 'area-state-407-secret';
    let srv: CollabServer;
    const mine: TestClient[] = [];
    const post = async (body: unknown) => {
      const res = await fetch(`${srv.rpcUrl}${AREA_STATE_PATH}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-neodb-rpc-secret': SECRET }, body: JSON.stringify(body) });
      const text = await res.text();
      return { status: res.status, body: (text ? JSON.parse(text) : null) as Record<string, unknown> | null };
    };
    beforeAll(async () => {
      const secretFile = path.join(mkdtempSync(path.join(tmpdir(), 'collab-407-')), 'secret');
      writeFileSync(secretFile, `${SECRET}\n`);
      srv = await startCollab(w.cfg({ COLLAB_RPC_PORT: '0', COLLAB_RPC_HOST: '127.0.0.1', COLLAB_RPC_SECRET_FILE: secretFile }), () => undefined);
    }, 60_000);
    afterAll(async () => {
      for (const c of mine) c.destroy();
      await srv?.shutdown();
    });

    it('[P6A-1][T-P6-407] 알림을 받으면 쓰기 없이도 그 영역 열린 연결이 조회 전용으로(state 알림) — 되살리기 알림이면 다시 쓰기 가능 · 형식 틀림 400', async () => {
      const area = await w.newArea('HR', '알림삭제');
      const c = await TestClient.open({ url: srv.url, name: docName(area, 1), cookie: w.tok.mod, origin: `http://127.0.0.1:${srv.port}` });
      mine.push(c);
      expect(c.readOnly).toBe(false);
      await w.sql(delSql, [area]);
      expect(await post({ areaId: area })).toEqual({ status: 200, body: { docs: 1 } });
      await waitFor(() => c.readOnly === true, 5000, '삭제 알림 뒤 조회 전용');
      addEntity(c.doc, { id: 'e-n1', name: '알림 뒤 편집' });
      await waitFor(() => c.of('reject').length > 0, 5000, '알림 뒤 쓰기 거부');
      expect(await rows(area)).toBe(0);
      await w.sql(liveSql, [area]);
      expect(await post({ areaId: area })).toEqual({ status: 200, body: { docs: 1 } });
      await waitFor(() => c.readOnly === false, 5000, '되살리기 알림 뒤 쓰기 가능');
      // 열린 문서가 없는 영역 = 0 · 형식 틀림 = 400
      expect(await post({ areaId: w.areas.fin })).toEqual({ status: 200, body: { docs: 0 } });
      expect((await post({ areaId: 'nope' })).status).toBe(400);
    });

    it('[BH-model-035][F-1837] state 알림의 areaClosed — 처음 접속(off · deleted) · 열린 연결의 알림(off → deleted → 되살리기 칸 없음)', async () => {
      const open = async (area: string, who: 'mod' | 'viewer' = 'mod') => {
        const c = await TestClient.open({ url: srv.url, name: docName(area, 1), cookie: w.tok[who], origin: `http://127.0.0.1:${srv.port}` });
        mine.push(c);
        return c;
      };
      const closed = (c: TestClient) => (c.of('state').at(-1) as { areaClosed?: string } | undefined)?.areaClosed;
      // 처음 접속 — 사용 중지 · 삭제 영역
      const offArea = await w.newArea('HR', '정리이유중지');
      await w.sql(offSql, [offArea]);
      const c1 = await open(offArea);
      expect([c1.readOnly, closed(c1)]).toEqual([true, 'off']);
      const delArea = await w.newArea('HR', '정리이유삭제');
      await w.sql(delSql, [delArea]);
      const c2 = await open(delArea);
      expect([c2.readOnly, closed(c2)]).toEqual([true, 'deleted']);
      // 열린 연결 — 편집자 · 조회 전용 연결 모두 이유를 받는다
      const area = await w.newArea('HR', '정리이유알림');
      const m = await open(area);
      const v = await open(area, 'viewer');
      expect([m.readOnly, closed(m), v.readOnly, closed(v)]).toEqual([false, undefined, true, undefined]);
      await w.sql(offSql, [area]);
      expect(await post({ areaId: area })).toEqual({ status: 200, body: { docs: 1 } });
      await waitFor(() => closed(m) === 'off' && closed(v) === 'off', 5000, '사용 중지 알림 — areaClosed off');
      expect(m.readOnly).toBe(true);
      await w.sql(delSql, [area]);
      expect(await post({ areaId: area })).toEqual({ status: 200, body: { docs: 1 } });
      await waitFor(() => closed(m) === 'deleted' && closed(v) === 'deleted', 5000, '삭제 알림 — areaClosed deleted');
      await w.sql(liveSql, [area]);
      expect(await post({ areaId: area })).toEqual({ status: 200, body: { docs: 1 } });
      await waitFor(() => m.readOnly === false && closed(m) === undefined && closed(v) === undefined, 5000, '되살리기 알림 — 칸 없음');
    });
  });
});

describe('쓰기 판정(권한 영향 ③) · 검증 거부', () => {
  it('[RP-R02][ARCH-13.1] 조회 전용 연결(DA · 담당 밖 biz · review 버전)의 쓰기는 read-only 거부 — DB 행 0 · 다른 연결에 방송 없음', async () => {
    const name = docName(w.areas.hr2, 1);
    const mod = (await connect('mod', name)).client;
    const viewer = (await connect('viewer', name)).client;
    const bizout = (await connect('bizout', name)).client;
    const bizin = (await connect('bizin', name)).client;
    expect([mod.readOnly, viewer.readOnly, bizout.readOnly, bizin.readOnly]).toEqual([false, true, true, false]);
    addEntity(viewer.doc, { id: 'e-viewer', name: '몰래' });
    addEntity(bizout.doc, { id: 'e-bizout', name: '몰래2' });
    await waitFor(() => viewer.of('reject').length > 0 && bizout.of('reject').length > 0, 5000, '거부 알림');
    expect(viewer.of('reject')[0]).toMatchObject({ reason: 'read-only' });
    expect(typeof viewer.of('reject')[0]!.sv).toBe('string');
    addEntity(bizin.doc, { id: 'e-bizin', name: '담당 biz' }); // biz는 담당 시스템 안 모든 영역 편집(FB-7a)
    await waitFor(() => bizin.acked > 0 && mod.doc.getMap('entities').has('e-bizin'), 5000, 'biz 쓰기 반영');
    expect(await rows(w.areas.hr2, 'viewer')).toBe(0);
    expect(await rows(w.areas.hr2, 'bizout')).toBe(0);
    expect(mod.doc.getMap('entities').has('e-viewer')).toBe(false);
    expect(mod.doc.getMap('entities').has('e-bizout')).toBe(false);

    const rv = (await connect('mod', docName(w.areas.review, 1))).client;
    expect(rv.readOnly).toBe(true);
    addEntity(rv.doc, { id: 'e-rv', name: '검토 중 편집' });
    await waitFor(() => rv.of('reject').length > 0, 5000, 'review 거부');
    expect(await rows(w.areas.review, 'mod')).toBe(0);
  });

  it('[RP-R02][ARCH-13.1] 참조 손상(없는 엔터티를 가리키는 관계) · 참조 사본 수정은 거부 — 저장 · 방송 · ACK 없음, 이름 중복 · 미완성 FK는 저장', async () => {
    const area = await w.newArea('HR', '검증');
    const name = docName(area, 1);
    const a = await connectSynced('mod', name);
    const b = (await connect('mod2', name)).client;
    addEntity(a.doc, { id: 'e-1', name: '고객' });
    addEntity(a.doc, { id: 'e-ref', name: '참조', ref: { area: w.areas.hr2, id: 'e-x' } }); // D-175 같은 시스템(HR) 영역
    await savedEdit(a, area, 0, ['e-1', 'e-ref'], '첫 쓰기'); // TP6408-01 — 두 편집이 모두 저장된 뒤 기준값(행 수 · ACK)을 잡는다
    await waitFor(() => b.doc.getMap('entities').has('e-ref'), 5000, '첫 쓰기 방송');
    const before = await rows(area);
    const acked = a.acked;
    addRelation(a.doc, { id: 'r-bad', from: 'e-1', to: 'e-none', kind: 'nonid' });
    await waitFor(() => a.of('reject').length >= 1, 5000, '검증 거부');
    expect(a.of('reject')[0]).toMatchObject({ reason: 'dangling-relation', issues: [{ code: 'dangling-relation', path: 'relations.r-bad.to' }] });
    // 거부 알림을 받은 클라이언트는 복구 사본으로 떼어 내고 문서를 다시 받는다(§13.1 ‘거부’ 2) — 시험은 새 연결로 대신한다
    a.destroy();
    const a2 = await connectSynced('mod', name);
    (b.doc.getMap('entities').get('e-ref') as Y.Map<unknown>).set('name', '고침');
    await waitFor(() => b.of('reject').length >= 1, 5000, '참조 사본 거부');
    expect(b.of('reject')[0]).toMatchObject({ reason: 'ref-modified' });
    b.destroy();
    addEntity(a2.doc, { id: 'e-dup', name: '고객' }); // 이름 중복
    addRelation(a2.doc, { id: 'r-nofk', from: 'e-1', to: 'e-dup', kind: 'nonid' }); // 미완성 FK(짝 없음)
    await savedEdit(a2, area, before, ['e-dup', 'r-nofk'], '중복 · 미완성 FK 저장'); // TP6408-01 — 누적 ACK 수(첫 동기화 ACK 포함) 대신 순번 ACK + DB 재생
    expect(await rows(area)).toBe(before + 2);
    expect(a.acked).toBe(acked);
    const c = (await connect('mod3', name)).client;
    expect(relationsMap(c.doc).has('r-bad')).toBe(false);
    expect(relationsMap(c.doc).has('r-nofk')).toBe(true);
    expect((entitiesMap(c.doc).get('e-ref') as Y.Map<unknown>).get('name')).toBe('참조');
  });

  it('[D-050][F-498] T-P2-602m — 표준 표시 · 빈 계약 칸이 든 편집은 받아 저장하고(DB 갱신 재생 = 같은 스냅샷), 다른 연결도 같은 값을 받는다 · 형식이 틀린 칸만 거부', async () => {
    const area = await w.newArea('HR', '표준 표시');
    const name = docName(area, 1);
    const a = (await connect('mod', name)).client;
    addEntity(a.doc, {
      id: 'e-1', name: '고객', reqDoc: 'REQ-1', term: 't-cust',
      attrs: [{ id: 'a-1', name: '고객번호', pk: true, s: 'ex', exReason: '레거시 열', term: 't-no' }, { id: 'a-1b', name: '고객명' }],
      ix: [{ n: 'TB_CUST_IX90', c: ['a-1b'] }], uks: [['a-1b']],
    });
    addEntity(a.doc, { id: 'e-2', name: '주문', attrs: [{ id: 'a-2', name: '고객번호' }] });
    addRelation(a.doc, { id: 'r-1', from: 'e-1', to: 'e-2', kind: 'nonid', noFk: '이력 보관' });
    addEntity(a.doc, { id: 'e-ref', name: '참조', ref: { area: w.areas.hr2, id: 'e-x', ver: 2 } }); // D-175 같은 시스템(HR) 영역
    setAttrStd(a.doc, 'e-1', 'a-1b', { s: 'req', reqDoc: 'REQ-2' });
    setRelationMarks(a.doc, 'r-1', { xg: 'x1' });
    await waitFor(() => a.acked >= 7, 5000, '새 칸 쓰기 6건 저장'); // 첫 동기화 ACK 1 + 쓰기 6
    expect(a.of('reject')).toEqual([]);
    const snap = toSnapshot(a.doc);
    expect(toDdlExtra(snap)).toEqual({
      attrs: { 'a-1': { s: 'ex', exReason: '레거시 열', term: 't-no' }, 'a-1b': { s: 'req', reqDoc: 'REQ-2' } },
      entities: { 'e-1': { reqDoc: 'REQ-1', term: 't-cust', uks: [['a-1b']] } },
      relations: { 'r-1': { noFk: '이력 보관' } },
    });
    // 저장: DB의 마지막 체크포인트 + 그 뒤 갱신 행을 재생해도 같은 스냅샷(새 칸을 버리지 않음 — 적재와 같은 규칙)
    const [cp] = await w.sql<{ seq: string; state: Buffer }>(`select seq, state from model.ydoc_checkpoints where area_id = $1 and ver = 1 order by seq desc limit 1`, [area]);
    const ups = await w.sql<{ update: Buffer }>(`select update from model.ydoc_updates where area_id = $1 and ver = 1 and seq > $2 order by seq`, [area, cp ? Number(cp.seq) : -1]);
    const replay = new Y.Doc();
    if (cp) Y.applyUpdate(replay, new Uint8Array(cp.state));
    for (const u of ups) Y.applyUpdate(replay, new Uint8Array(u.update));
    expect(toSnapshot(replay)).toEqual(snap);
    // 다른 연결
    const b = (await connect('mod2', name)).client;
    await waitFor(() => entitiesMap(b.doc).has('e-ref'), 5000, '다른 연결 동기화');
    expect(toSnapshot(b.doc)).toEqual(snap);
    // 형식이 틀린 칸은 format 거부(저장 · 방송 없음)
    const before = await rows(area);
    ((entitiesMap(b.doc).get('e-1') as Y.Map<unknown>).get('attrs') as Y.Map<Y.Map<unknown>>).get('a-1')!.set('s', 'bogus');
    await waitFor(() => b.of('reject').length >= 1, 5000, '형식 거부');
    expect(b.of('reject')[0]).toMatchObject({ reason: 'format', issues: [{ code: 'format', path: 'entities.e-1.attrs.a-1.s' }] });
    expect(await rows(area)).toBe(before);
  });

  it('T-P3-802 — 속성의 개인정보 직접 지정(sec) · 코드 그룹(codeId)을 받아 저장 · 방송하고, 모양이 틀린 값만 거부한다(다른 연결의 정상 편집은 그대로 저장)', async () => {
    const area = await w.newArea('HR', '개인정보 · 코드 그룹');
    const name = docName(area, 1);
    const sec = { kind: 'unique', enc: 'two', basis: '개인정보 보호법 24조', why: '주민번호' } as const;
    const a = (await connect('mod', name)).client;
    addEntity(a.doc, { id: 'e-1', name: '사원', attrs: [{ id: 'a-1', name: '주민번호', sec, codeId: 'c-1', term: 't-1' }, { id: 'a-2', name: '성별' }] });
    await waitFor(() => a.acked >= 2, 5000, '저장'); // 첫 동기화 ACK 1 + 쓰기 1
    const attrOf = (c: TestClient, id: string) => ((entitiesMap(c.doc).get('e-1') as Y.Map<unknown>).get('attrs') as Y.Map<Y.Map<unknown>>).get(id)!;
    const good = (await connect('mod3', name)).client;
    await waitFor(() => entitiesMap(good.doc).has('e-1'), 5000, '동기화');
    expect(toSnapshot(good.doc).entities[0]!.attrs[0]).toMatchObject({ sec, codeId: 'c-1', term: 't-1' });
    const bad: [string, unknown][] = [['sec', '개인정보'], ['sec', { ...sec, kind: 'secret' }], ['sec', { ...sec, why: '가'.repeat(501) }], ['codeId', '']];
    for (const [k, v] of bad) {
      const before = await rows(area);
      const b = (await connect('mod2', name)).client;
      await waitFor(() => entitiesMap(b.doc).has('e-1'), 5000, '동기화');
      attrOf(b, 'a-1').set(k, v);
      await waitFor(() => b.of('reject').length >= 1, 5000, `거부 ${k}`);
      expect(b.of('reject')[0]).toMatchObject({ reason: 'format', issues: [{ code: 'format', path: `entities.e-1.attrs.a-1.${k}` }] });
      b.destroy();
      expect(await rows(area)).toBe(before);
    }
    // 그사이 다른 연결의 정상 편집 — 이름 바꾸기 · 코드 그룹 지우기
    const seq = good.lastAckSeq;
    good.doc.transact(() => { attrOf(good, 'a-2').set('name', '성별 코드'); attrOf(good, 'a-1').delete('codeId'); });
    await waitFor(() => good.lastAckSeq > seq, 5000, '정상 편집 저장');
    expect(good.of('reject')).toEqual([]);
    // 새 연결(저장된 문서) — sec는 남고 codeId는 키가 없다
    const c = (await connect('mod2', name)).client;
    await waitFor(() => entitiesMap(c.doc).has('e-1'), 5000, '새 연결');
    expect([attrOf(c, 'a-1').get('sec'), attrOf(c, 'a-1').has('codeId'), attrOf(c, 'a-2').get('name')]).toEqual([sec, false, '성별 코드']);
  });

  it('[RP-R02][ARCH-13.1] 보정 트랜잭션 — 지움(관계를 모름) ‖ 관계 이음이 합쳐진 손상을 서버가 같은 grp로 제자리 지움, user_id null 행 · 두 연결 알림', async () => {
    const area = await w.newArea('HR', '보정');
    const name = docName(area, 1);
    const a = (await connect('mod', name)).client;
    addEntity(a.doc, { id: 'e-a', name: 'A' });
    addEntity(a.doc, { id: 'e-b', name: 'B' });
    await waitFor(() => a.acked >= 2, 5000, '준비');
    // A가 (관계를 모르는 채로) e-b를 지운 편집 — 오프라인 사본에서 만들어 B가 관계를 이은 뒤에 도착시킨다
    const offline = new Y.Doc();
    Y.applyUpdate(offline, Y.encodeStateAsUpdate(a.doc));
    const sv = Y.encodeStateVector(offline);
    deleteEntity(offline, 'e-b', { by: 'mod', grp: 'g-del' });
    const delUpdate = Y.encodeStateAsUpdate(offline, sv);
    const b = (await connect('mod2', name)).client;
    addRelation(b.doc, { id: 'r-ab', from: 'e-a', to: 'e-b', kind: 'nonid' });
    await waitFor(() => b.acked >= 2 && relationsMap(a.doc).has('r-ab'), 5000, 'B 관계 저장');
    const fixedBefore = await rows(area, null);
    // A의 문서는 관계를 이미 받았으므로, 관계를 모르는 지움은 A 문서가 아닌 새 연결(같은 사용자)로 보낸다
    const a3 = (await connect('mod', name)).client;
    Y.applyUpdate(a3.doc, delUpdate);
    await waitFor(() => a.of('fixed').length > 0 && b.of('fixed').length > 0, 8000, '보정 알림');
    expect(a.of('fixed')[0]).toEqual({ t: 'fixed', ids: ['r-ab'], grp: 'g-del' });
    expect(b.of('fixed')[0]).toEqual({ t: 'fixed', ids: ['r-ab'], grp: 'g-del' });
    await waitFor(() => ((relationsMap(b.doc).get('r-ab') as Y.Map<unknown> | undefined)?.get('del') as DelMark | undefined)?.grp === 'g-del', 5000, '보정 반영');
    expect(checkStructure(b.doc)).toEqual([]);
    expect(a3.of('reject')).toEqual([]); // 지움은 거부되지 않았다
    expect(a3.of('fixed')[0]).toEqual({ t: 'fixed', ids: ['r-ab'], grp: 'g-del' });
    await new Promise((r) => setTimeout(r, 300));
    expect(await rows(area, null)).toBe(fixedBefore + 1);
    const items = await w.sql<{ item_key: string }>(`select item_key from model.item_changes where area_id = $1 and user_id is null`, [area]);
    expect(items.map((i) => i.item_key)).toEqual(['r-ab']);
    expect(toSnapshot(b.doc).relations.map((r) => r.id)).toEqual([]); // 살아 있는 관계 없음
    // 수정 1(TP2403-04): 사용자 갱신과 그 보정은 한 커밋(같은 xmin) · 연속 seq, 지운 쪽 ACK는 둘 다 커밋된 뒤의 순번
    const last2 = await w.sql<{ seq: string; user_id: string | null; tx: string }>(
      `select seq, user_id, xmin::text as tx from model.ydoc_updates where area_id = $1 order by seq desc limit 2`, [area]);
    expect(last2.map((r) => r.user_id)).toEqual([null, 'mod']);
    expect(Number(last2[0]!.seq)).toBe(Number(last2[1]!.seq) + 1);
    expect(last2[0]!.tx).toBe(last2[1]!.tx);
    await waitFor(() => a3.of('ack').length >= 2, 5000, '지운 쪽 ACK');
    expect(a3.of('ack').at(-1)!.seq).toBe(Number(last2[0]!.seq));
  });

  it('[RP-R02][ARCH-13.1] 수정 1(TP2403-03) — 부모 속성 제자리 지움이 관계를 모른 채 오면 서버가 그 관계를 속성의 grp로 보정', async () => {
    const area = await w.newArea('HR', '속성보정');
    const name = docName(area, 1);
    const a = (await connect('mod', name)).client;
    addEntity(a.doc, { id: 'e-p', name: '부모', attrs: [{ id: 'a-pk', name: '키', pk: true }] });
    addEntity(a.doc, { id: 'e-c', name: '자식', attrs: [{ id: 'a-fk', name: '키' }] });
    await waitFor(() => a.acked >= 3, 5000, '준비');
    const offline = new Y.Doc();
    Y.applyUpdate(offline, Y.encodeStateAsUpdate(a.doc));
    const sv = Y.encodeStateVector(offline);
    ((entitiesMap(offline).get('e-p') as Y.Map<unknown>).get('attrs') as Y.Map<Y.Map<unknown>>).get('a-pk')!.set('del', { at: 't', by: 'mod', grp: 'g-attr' });
    const tomb = Y.encodeStateAsUpdate(offline, sv);
    addRelation(a.doc, { id: 'r-pc', from: 'e-p', to: 'e-c', kind: 'nonid', fk: [{ child: 'a-fk', parent: 'a-pk' }] });
    await waitFor(() => a.acked >= 4, 5000, '관계 저장');
    const b = (await connect('mod2', name)).client;
    Y.applyUpdate(b.doc, tomb);
    await waitFor(() => b.of('fixed').length > 0, 5000, '보정');
    expect(b.of('fixed')[0]).toEqual({ t: 'fixed', ids: ['r-pc'], grp: 'g-attr' });
    expect(b.of('reject')).toEqual([]);
    expect(checkStructure(b.doc)).toEqual([]);
  });
});

describe('수정 1 — 세션 무효화 · 회수 경합 · 문서 이름 정규화', () => {
  it('[RP-R02][ARCH-13.1] TP2403-01 — API 로그아웃 뒤 다음 쓰기 거부 · 연결 닫힘 · 방송을 더 받지 않음', async () => {
    const api = await startApi(w.appUrl);
    try {
      const area = await w.newArea('HR', '로그아웃');
      const name = docName(area, 1);
      const login = await api.login('mod2', PW);
      const c = (await connect(null, name, { cookie: login.cookie! })).client;
      const other = (await connect('mod', name)).client;
      addEntity(c.doc, { id: 'e-before', name: '전' });
      await waitFor(() => c.acked >= 2, 5000, '로그아웃 전 저장');
      expect((await api.call('POST', '/api/v1/auth/logout', { cookie: login.cookie! })).status).toBe(200);
      addEntity(c.doc, { id: 'e-after', name: '후' });
      await waitFor(() => c.closeReasons.includes('session-revoked'), 5000, '로그아웃 닫힘');
      expect(await rows(area, 'mod2')).toBe(1);
      addEntity(other.doc, { id: 'e-other', name: '남의 편집' });
      await waitFor(() => other.acked >= 2, 5000, '다른 연결 저장');
      await new Promise((r) => setTimeout(r, 200));
      expect(entitiesMap(c.doc).has('e-other')).toBe(false);
      expect(entitiesMap(other.doc).has('e-after')).toBe(false);
    } finally {
      await api.app.close();
    }
  });

  it('[RP-R02][ARCH-13.1] TP2403-01 — 토큰 교체(같은 쿠키로 다시 로그인) 뒤 옛 쿠키의 열린 연결도 닫힘', async () => {
    const api = await startApi(w.appUrl);
    try {
      const login = await api.login('mod3', PW);
      const c = (await connect(null, docName(w.areas.hr, 1), { cookie: login.cookie! })).client;
      const again = await api.login('mod3', PW, login.cookie!);
      expect(again.cookie).not.toBe(login.cookie);
      addEntity(c.doc, { id: 'e-rot', name: '교체 뒤' });
      await waitFor(() => c.closeReasons.includes('session-revoked'), 5000, '교체 닫힘');
      expect(Number((await w.sql<{ n: string }>(`select count(*) as n from model.ydoc_updates where user_id = 'mod3' and area_id = $1`, [w.areas.hr]))[0]!.n)).toBe(0);
    } finally {
      await api.app.close();
    }
  });

  it('[RP-R02][ARCH-13.1] TP2403-02 — 인증과 등록 사이(문서 적재 중)에 회수 NOTIFY가 오면 등록 직후 닫는다', async () => {
    const area = await w.newArea('HR', '경합');
    const tok = await w.newSession('bizin');
    // 적재가 읽는 체크포인트 표를 잠가 인증 뒤 · 등록 전에서 멈춘다
    const lock = await w.pg.owner.pool.connect();
    await lock.query('begin');
    await lock.query('lock table model.ydoc_checkpoints in access exclusive mode');
    let released = false;
    const release = async () => { if (!released) { released = true; await lock.query('commit'); lock.release(); } };
    try {
    const pending = TestClient.tryOpen({ url: app.url, name: docName(area, 1), cookie: tok, origin: origin() }, 15_000);
    await new Promise((r) => setTimeout(r, 300)); // 인증은 끝나고 적재에서 기다리는 중
    await w.sql(`update iam.users set sess_rev = sess_rev + 1 where id = 'bizin'`);
    await w.sql(`select pg_notify('iam_sess_rev', $1)`, [JSON.stringify({ userId: 'bizin', rev: 0 })]);
    await new Promise((r) => setTimeout(r, 300)); // 알림 처리(사용자 다시 읽기)가 끝나도록
    await release();
    const r = await pending.catch(() => null);
    const cl = r?.client;
    if (cl) open.push(cl);
    // 수정 2(TP2403-R1-02): 재판정이 끝나기 전에는 등록 · 메시지 처리 · 방송이 없다 — 인증 단계에서 거부된다
    await waitFor(() => !!cl && cl.authFailure !== null, 5000, '인증 단계 거부');
    expect(cl!.authFailure).toBe('session-revoked');
    expect(cl!.synced).toBe(false);
    expect(app.ctls.get(docName(area, 1))?.connections().length ?? 0).toBe(0);
    } finally {
      await release();
      w.tok.bizin = await w.newSession('bizin');
    }
  });

  it('[RP-R02][ARCH-13.1] TP2403-05 — UUID 대문자 변형은 not-found(같은 영역 · 버전이 두 문서로 열리지 않음)', async () => {
    const lower = docName(w.areas.hr, 1);
    const upper = `model:${w.areas.hr.toUpperCase()}:1`;
    expect((await connect('mod', upper)).denied).toBe('not-found');
    expect(app.ctls.has(upper)).toBe(false);
    expect((await connect('mod', lower)).denied).toBeNull();
  });
});

describe('수정 2 — 쓰기 경로 세션 확인 · 재판정 전 보류(TP2403-R1-01 · 02)', () => {
  /** 원시 프레임: [주소][종류][Sync 하위형 2 = Update][갱신] — 종류 4 = SyncReply */
  function syncFrame(name: string, type: number, update: Uint8Array): Uint8Array {
    const out: number[] = [];
    const uint = (n: number) => { while (n > 127) { out.push((n & 127) | 128); n = Math.floor(n / 128); } out.push(n); };
    const nameBytes = new TextEncoder().encode(name);
    uint(nameBytes.length); out.push(...nameBytes);
    uint(type); uint(2); uint(update.length); out.push(...update);
    return new Uint8Array(out);
  }

  it('[RP-R02][ARCH-13.1] 로그아웃 뒤 SyncReply(종류 4)로 보낸 갱신도 세션 확인에 걸려 거부 — DB 행 늘지 않음 · 닫힘', async () => {
    const api = await startApi(w.appUrl);
    try {
      const area = await w.newArea('HR', '싱크응답');
      const name = docName(area, 1);
      const login = await api.login('mod2', PW);
      const c = (await connect(null, name, { cookie: login.cookie! })).client;
      addEntity(c.doc, { id: 'e-1', name: '전' });
      await waitFor(() => c.acked >= 2, 5000, '로그아웃 전 저장');
      expect((await api.call('POST', '/api/v1/auth/logout', { cookie: login.cookie! })).status).toBe(200);
      const offline = new Y.Doc();
      Y.applyUpdate(offline, Y.encodeStateAsUpdate(c.doc));
      const sv = Y.encodeStateVector(offline);
      addEntity(offline, { id: 'e-sr', name: '싱크응답으로' });
      const ws = (c.socket as unknown as { webSocket: WebSocket }).webSocket;
      ws.send(syncFrame(name, 4, Y.encodeStateAsUpdate(offline, sv)));
      await waitFor(() => c.closeReasons.includes('session-revoked'), 5000, '닫힘');
      expect(await rows(area, 'mod2')).toBe(1);
    } finally {
      await api.app.close();
    }
  });

  it('[RP-R02][ARCH-13.1] 재판정 중 들어온 메시지는 처리되지 않고, 재판정 조회가 실패하면 닫는다(fail closed)', async () => {
    const area = await w.newArea('HR', '재판정실패');
    const name = docName(area, 1);
    const lock = await w.pg.owner.pool.connect();
    await lock.query('begin');
    await lock.query('lock table model.ydoc_checkpoints in access exclusive mode');
    let released = false;
    const release = async () => { if (!released) { released = true; await lock.query('commit'); lock.release(); } };
    try {
      // 미리 편집을 품은 문서로 접속 — 첫 동기화 응답에 실려 대기열에 쌓인다
      const pre = new Y.Doc();
      addEntity(pre, { id: 'e-held', name: '보류된 편집' });
      const pending = TestClient.tryOpen({ url: app.url, name, cookie: w.tok.mod3, origin: origin(), doc: pre }, 15_000);
      await new Promise((r) => setTimeout(r, 300)); // 첫 판정은 끝나고 적재(잠금)에서 기다리는 중
      await w.sql('revoke select on iam.user_systems from neodb_app');
      await release();
      const r = await pending;
      open.push(r.client);
      expect(r.denied).toBe('session-invalid');
      expect(r.client.synced).toBe(false);
    } finally {
      await release();
      await w.sql('grant select on iam.user_systems to neodb_app');
    }
    expect(await rows(area)).toBe(0);
    const a = (await connect('mod', name)).client;
    expect(entitiesMap(a.doc).has('e-held')).toBe(false);
  });
});

describe('수정 3 — 재판정 한 스냅샷 · 재판정 중 문서 유지(TP2403-R1-02 · TP2403R2-01)', () => {
  type Q = (text: unknown, params?: unknown[]) => Promise<unknown>;
  /** 서버 풀의 query를 가로챈다 — 시험이 조회 사이에 끼어들 자리. 돌려준 함수로 되돌린다 */
  function hookPool(target: CollabServer, before: (text: string, params: unknown[]) => Promise<void> | void): () => void {
    const pool = target.store.pool as unknown as { query: Q };
    const orig = pool.query;
    pool.query = async function (this: unknown, text: unknown, params?: unknown[]) {
      if (typeof text === 'string') await before(text, params ?? []);
      return orig.call(this, text, params);
    } as Q;
    return () => { pool.query = orig; };
  }
  const sha = (t: string) => createHash('sha256').update(t).digest('hex');
  async function lockCheckpoints() {
    const lock = await w.pg.owner.pool.connect();
    await lock.query('begin');
    await lock.query('lock table model.ydoc_checkpoints in access exclusive mode');
    let released = false;
    return async () => { if (!released) { released = true; await lock.query('commit'); lock.release(); } };
  }

  it('[RP-R02][ARCH-13.1] 재판정에서 사용자를 읽기 직전에 로그아웃(세션 행 삭제 · rev 그대로)이 끝나면 거부 — 등록 · 초기 동기화 없음', async () => {
    const area = await w.newArea('HR', '재판정스냅샷');
    const name = docName(area, 1);
    const tok = await w.newSession('mod3');
    const sid = sha(tok);
    const release = await lockCheckpoints();
    let armed = false;
    let fired = 0;
    // 재판정이 사용자 행(iam.users)을 읽기 직전에 로그아웃을 끝낸다 — 세션 확인과 사용자 확인이 다른 조회이면 그 사이에 낀다
    const unhook = hookPool(app, async (text) => {
      if (!armed || !/(from|join)\s+iam\.users\s+u\b/i.test(text)) return; // 사용자 행을 읽는 문장(단독 조회든 세션과의 조인이든)
      armed = false;
      fired++;
      await w.sql('delete from iam.sessions where id = $1', [sid]);
    });
    try {
      const pending = TestClient.tryOpen({ url: app.url, name, cookie: tok, origin: origin() }, 15_000);
      await new Promise((r) => setTimeout(r, 300)); // 첫 판정은 끝나고 적재(잠금)에서 기다리는 중
      armed = true;
      await release();
      const r = await pending;
      open.push(r.client);
      expect(fired).toBe(1);
      // 등록 뒤 첫 쓰기 확인에서 닫히는 것이 아니라 인증 단계에서 거부 — 등록 · hello · 초기 동기화 응답이 없다
      expect(r.client.authFailure).toBe('session-revoked');
      expect(r.client.of('hello')).toHaveLength(0);
      expect(r.client.synced).toBe(false);
      expect(app.ctls.get(name)?.connections().length ?? 0).toBe(0);
    } finally {
      unhook();
      await release();
    }
    w.tok.mod3 = await w.newSession('mod3');
  });

  it('[RP-R02][ARCH-13.1] 같은 문서 동시 허용 · 거부(COLLAB_UNLOAD_IDLE_MS=1 — F-1123 최소값) — 거부 연결이 문서를 내리지 않고, 허용 연결은 재판정한 그 인스턴스에 등록된다', async () => {
    const logs: string[] = [];
    const own = await startCollab(w.cfg({ COLLAB_UNLOAD_IDLE_MS: '1' }), (m) => logs.push(m));
    const area = await w.newArea('HR', '동시허용거부');
    const name = docName(area, 1);
    const tokA = await w.newSession('mod2');
    const tokR = await w.newSession('bizin');
    const sidA = sha(tokA);
    const release = await lockCheckpoints();
    let armed = false;
    // 허용 연결의 재판정 조회만 늦춘다 — 그동안 거부 연결의 재판정 · 내리기가 끝난다
    const unhook = hookPool(own, async (text, params) => {
      if (armed && /iam\.sessions/i.test(text) && JSON.stringify(params).includes(sidA)) await new Promise((r) => setTimeout(r, 600));
    });
    const opened: TestClient[] = [];
    const ownOrigin = `http://127.0.0.1:${own.port}`;
    try {
      const pa = TestClient.tryOpen({ url: own.url, name, cookie: tokA, origin: ownOrigin }, 15_000);
      const pr = TestClient.tryOpen({ url: own.url, name, cookie: tokR, origin: ownOrigin }, 15_000);
      await new Promise((r) => setTimeout(r, 300)); // 둘 다 첫 판정을 마치고 적재(잠금)에서 기다리는 중
      await w.sql(`update iam.users set sess_rev = sess_rev + 1 where id = 'bizin'`); // 거부될 연결 — 재판정에서 회수 rev
      armed = true;
      await release();
      const [ra, rr] = await Promise.all([pa, pr]);
      opened.push(ra.client, rr.client);
      expect(rr.denied).toBe('session-revoked');
      expect(ra.denied).toBeNull();
      const loads = logs.filter((l) => l.includes(`적재 ${name} `)).length;
      expect(loads).toBe(1); // 내렸다가 다시 적재하지 않았다
      const ctl = own.ctls.get(name)!;
      expect(ctl.connections().length).toBe(1);
      expect(ctl.document.isDestroyed).toBe(false);
      // 등록된 연결이 실제로 쓰고 저장된다(같은 인스턴스)
      addEntity(ra.client.doc, { id: 'e-ok', name: '허용' });
      await waitFor(() => ra.client.acked >= 2, 5000, '저장 ACK');
    } finally {
      unhook();
      await release();
      for (const c of opened) c.destroy();
      await own.shutdown();
      w.tok.bizin = await w.newSession('bizin');
    }
  });
});

describe('수정 4 — 끝나지 않는 재판정 조회(TP2403R3-01)', () => {
  type Q = (text: unknown, params?: unknown[]) => Promise<unknown>;
  const sha = (t: string) => createHash('sha256').update(t).digest('hex');
  /** 이 세션의 재판정 조회를 문을 열 때까지 붙든다(DB에 보내기 전 — 클라이언트 쪽에서 끝나지 않는 조회) */
  function holdVerify(target: CollabServer, sid: string) {
    const pool = target.store.pool as unknown as { query: Q };
    const orig = pool.query;
    let open!: () => void;
    const gate = new Promise<void>((r) => { open = r; });
    // done = 끝난 이 세션 판정 조회 수(붙들지 않은 것 포함) — 첫 판정이 끝났는지 조건으로 기다린다(F-550)
    const st = { armed: false, reached: false, done: 0 };
    pool.query = async function (this: unknown, text: unknown, params?: unknown[]) {
      const mine = typeof text === 'string' && /iam\.sessions/i.test(text) && JSON.stringify(params ?? []).includes(sid);
      if (mine && st.armed) {
        st.armed = false;
        st.reached = true;
        await gate;
      }
      const res = await orig.call(this, text, params);
      if (mine) st.done += 1;
      return res;
    } as Q;
    return { st, open: () => open(), restore: () => { pool.query = orig; } };
  }
  async function lockCheckpoints() {
    const lock = await w.pg.owner.pool.connect();
    await lock.query('begin');
    await lock.query('lock table model.ydoc_checkpoints in access exclusive mode');
    let released = false;
    return async () => { if (!released) { released = true; await lock.query('commit'); lock.release(); } };
  }
  /** 이 DB에서 model.ydoc_checkpoints 잠금을 기다리는(받지 못한) 요청이 있을 때까지 — 적재가 잠금에서 멈췄다는 표지(F-550, 고정 대기 대신) */
  async function waitCheckpointLockWaiter(ms = 15_000) {
    const t0 = Date.now();
    for (;;) {
      const r = await w.pg.owner.pool.query(
        `select count(*)::int as n from pg_locks
          where not granted and database = (select oid from pg_database where datname = current_database())
            and relation = 'model.ydoc_checkpoints'::regclass`,
      );
      if ((r.rows[0] as { n: number }).n > 0) return;
      if (Date.now() - t0 > ms) throw new Error(`적재가 잠금에서 기다리는 상태를 ${ms}ms 안에 보지 못했습니다`);
      await new Promise((res) => setTimeout(res, 20));
    }
  }

  async function scenario(env: Record<string, string>, act: (c: TestClient) => Promise<void>, check: (c: TestClient) => void) {
    const logs: string[] = [];
    const own = await startCollab(w.cfg({ COLLAB_UNLOAD_IDLE_MS: '1', ...env }), (m) => logs.push(m)); // F-1123 최소값(0은 1ms로 올림)
    const area = await w.newArea('HR', `재판정멈춤${Object.keys(env).length}`);
    const name = docName(area, 1);
    const tok = await w.newSession('mod2');
    const h = holdVerify(own, sha(tok));
    const release = await lockCheckpoints();
    let c: TestClient | undefined;
    try {
      c = TestClient.start({ url: own.url, name, cookie: tok, origin: `http://127.0.0.1:${own.port}` });
      // 첫 판정은 끝나고 적재(잠금)에서 기다리는 중 — 고정 대기(300ms) 대신 두 조건을 직접 기다린다(F-550, 기계 부하에서도)
      await waitFor(() => h.st.done >= 1, 15_000, '첫 판정 조회 끝');
      await waitCheckpointLockWaiter();
      h.st.armed = true;
      await release();
      await waitFor(() => h.st.reached, 5000, '재판정 조회에서 멈춤');
      expect(own.ctls.has(name)).toBe(true); // 적재는 됐다
      await act(c);
      // 재판정 중 수가 풀려 문서를 내린다(유휴 1ms)
      await waitFor(() => !own.ctls.has(name), 5000, '문서 내림');
      // 늦게 도착한 재판정 결과 — 등록 · 다시 적재 없음
      h.open();
      await new Promise((r) => setTimeout(r, 500));
      expect(own.ctls.has(name)).toBe(false);
      expect(logs.filter((l) => l.includes(`적재 ${name} `)).length).toBe(1);
      check(c);
    } finally {
      h.open();
      h.restore();
      await release();
      c?.destroy();
      await own.shutdown();
    }
  }

  it('[RP-R02][ARCH-13.1] 재판정 조회가 끝나지 않는 중 인증 소켓이 닫히면 재판정 중 수가 풀려 문서를 내린다(COLLAB_UNLOAD_IDLE_MS=0) — 늦은 결과로 등록 안 됨', async () => {
    await scenario({}, async (c) => { c.destroy(); }, (c) => { expect(c.synced).toBe(false); });
  });

  it('[RP-R02][ARCH-13.1] 재판정 조회가 기한(COLLAB_AUTH_VERIFY_TIMEOUT_MS)을 넘기면 session-invalid로 거부하고 문서를 내린다 — 늦은 결과로 등록 안 됨', async () => {
    await scenario({ COLLAB_AUTH_VERIFY_TIMEOUT_MS: '300' }, async (c) => {
      await waitFor(() => c.authFailure !== null, 5000, '기한 거부');
    }, (c) => {
      expect(c.authFailure).toBe('session-invalid');
      expect(c.synced).toBe(false);
      expect(c.of('hello')).toHaveLength(0);
    });
  });
});

describe('회수 · 역할 변경(권한 영향 ④ · §13.6)', () => {
  it('[RP-R02][ARCH-13.1] iam_sess_rev 알림 → 열린 연결을 session-revoked로 닫는다', async () => {
    const tok = await w.newSession('mod3');
    const c = (await connect(null, docName(w.areas.hr, 1), { cookie: tok })).client;
    const t0 = performance.now();
    await w.sql(`update iam.users set sess_rev = sess_rev + 1 where id = 'mod3'`);
    await w.sql(`select pg_notify('iam_sess_rev', $1)`, [JSON.stringify({ userId: 'mod3', rev: 0 })]);
    await waitFor(() => c.closeReasons.includes('session-revoked'), 5000, '회수 닫힘');
    expect(performance.now() - t0).toBeLessThan(5000);
    // 같은 쿠키로 다시 붙어도 회수
    expect((await connect(null, docName(w.areas.hr, 1), { cookie: tok })).denied).toBe('session-revoked');
    w.tok.mod3 = await w.newSession('mod3');
  });

  it('[RP-R02][ARCH-13.1] 역할 변경(회수 없이) 알림 → 다음 판정부터 조회 전용 — 쓰기는 read-only 거부', async () => {
    const area = await w.newArea('HR', '역할변경');
    const c = (await connect('bizin', docName(area, 1))).client;
    expect(c.readOnly).toBe(false);
    await w.sql(`delete from iam.user_roles where user_id = 'bizin'`);
    await w.sql(`select pg_notify('iam_sess_rev', $1)`, [JSON.stringify({ userId: 'bizin', rev: 0 })]);
    await waitFor(() => c.readOnly === true, 5000, '조회 전용 전환');
    addEntity(c.doc, { id: 'e-late', name: '늦은 편집' });
    await waitFor(() => c.of('reject').length > 0, 5000, '거부');
    expect(c.of('reject')[0]!.reason).toBe('read-only');
    expect(await rows(area, 'bizin')).toBe(0);
    await w.sql(`insert into iam.user_roles (user_id, role) values ('bizin', 'biz')`);
  });
});

describe('/healthz · LISTEN 다시 붙기', () => {
  const get = (path: string) => new Promise<{ status: number; body: string }>((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: app.port, path }, (res) => {
      let body = '';
      res.on('data', (d) => { body += d; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
    }).on('error', reject);
  });
  it('[RP-R02] DB 응답 + LISTEN 살아 있음 → 200, LISTEN 끊김 → 503, 다시 붙으면 200 · 다른 경로 404', async () => {
    expect((await get('/healthz')).status).toBe(200);
    expect(JSON.parse((await get('/healthz')).body)).toMatchObject({ status: 'ok', db: true, listener: true });
    app.revocation.dropForTest();
    expect((await get('/healthz')).status).toBe(503);
    await waitFor(() => app.revocation.alive, 5000, 'LISTEN 다시 붙음');
    expect((await get('/healthz')).status).toBe(200);
    expect((await get('/other')).status).toBe(404);
  });
});

describe('정상 종료', () => {
  it('[RP-R02][ARCH-13.1] 종료 → /healthz 503 · 조회 전용 · 대기열 저장 · 마지막 periodic · server-shutdown으로 닫기', async () => {
    const app2 = await startCollab(w.cfg(), () => undefined);
    const area = await w.newArea('HR', '종료');
    const c = await TestClient.open({ url: app2.url, name: docName(area, 1), cookie: w.tok.mod, origin: `http://127.0.0.1:${app2.port}` });
    open.push(c);
    for (let i = 0; i < 30; i++) addEntity(c.doc, { id: `e-${i}`, name: `엔터티${i}` });
    await waitFor(() => app2.ctls.get(docName(area, 1))!.stats.stored + app2.ctls.get(docName(area, 1))!.pendingUpdates >= 30, 5000, '반영');
    const stopping = app2.shutdown();
    expect((await app2.health()).ok).toBe(false);
    const r = await stopping;
    expect(r.unsaved).toBe(0);
    expect(r.ms).toBeLessThan(10_000);
    await waitFor(() => c.closeReasons.includes('server-shutdown'), 5000, '종료 닫기');
    expect(await rows(area, 'mod')).toBe(30);
    const cp = await w.sql<{ seq: string }>(`select max(seq) as seq from model.ydoc_checkpoints where area_id = $1 and kind = 'periodic'`, [area]);
    const max = await w.sql<{ seq: string }>(`select max(seq) as seq from model.ydoc_updates where area_id = $1`, [area]);
    expect(Number(cp[0]!.seq)).toBe(Number(max[0]!.seq));
  });
});
