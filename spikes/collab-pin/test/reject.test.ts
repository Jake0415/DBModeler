// 거부 경로 — 접속 판정(세션 유효 × 조회 범위 × 검토 상태)과 쓰기 게이트가 막아야 하는 것.
// 설계 §13.1(쓰기 거부 = 반영 · 방송하지 않음) · §13.2(열람 범위 · review) · §13.6(회수 전파).
// 스파이크 시험이라 추적 ID 태그는 달지 않는다(행 판정은 T-P2-602 제품 시험에서).
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import type pg from 'pg';
import * as Y from 'yjs';
import { SpikeClient, sleep, waitFor, waitForAsync } from '../src/client.ts';
import { makePool } from '../src/db.ts';
import { Api, docName, startServer } from '../src/harness.ts';
import type { ServerHandle } from '../src/harness.ts';
import type { PinBody, StatusBody } from '../src/protocol.ts';

const MAX_UPDATE_BYTES = 16_384;

let pool: pg.Pool;
let api: Api;
let server: ServerHandle; // 회수 알림을 받아도 바로 끊지 않는 서버 — "다음 갱신 수신 때" 경로를 본다
const clients: SpikeClient[] = [];

async function open(doc: string, token: string, ydoc?: Y.Doc, on: ServerHandle = server): Promise<SpikeClient> {
  const c = await SpikeClient.open({ url: on.wsUrl, doc, token, ydoc });
  clients.push(c);
  return c;
}
async function tryOpen(doc: string, token: string, on: ServerHandle = server): Promise<string | null> {
  const { client, denied } = await SpikeClient.tryOpen({ url: on.wsUrl, doc, token });
  clients.push(client);
  return denied;
}
async function status(doc: string, on: ServerHandle = server): Promise<StatusBody> {
  const r = await on.rpc<StatusBody>('GET', `/status?doc=${encodeURIComponent(doc)}&load=1&hash=1`);
  expect(r.status, `status RPC: ${JSON.stringify(r.body)}`).toBe(200);
  return r.body;
}
async function pin(doc: string, key: string, on: ServerHandle = server): Promise<PinBody> {
  const r = await on.rpc<PinBody>('POST', '/pin', { doc, key });
  expect(r.status, `pin RPC: ${JSON.stringify(r.body)}`).toBe(200);
  return r.body;
}

beforeAll(async () => {
  pool = makePool(3);
  api = new Api(pool);
  server = await startServer({ maxUpdateBytes: MAX_UPDATE_BYTES, revokeSweep: false });
});
afterEach(() => {
  for (const c of clients.splice(0)) c.destroy();
});
afterAll(async () => {
  await server?.kill();
  await pool?.end();
});

describe('접속 거부 — 세션 · 열람 범위', () => {
  test('만료된 토큰은 접속이 거부된다(session-expired)', async () => {
    const doc = docName('expired');
    await api.grant('kim', doc, 'edit');
    const expired = await api.session('kim', -1_000);
    expect(await tryOpen(doc, expired)).toBe('session-expired');
    // 같은 사용자의 유효한 세션은 들어온다 — 거부 사유가 세션이라는 대조군
    expect(await tryOpen(doc, await api.session('kim'))).toBeNull();
  });

  test('없는 토큰 · 회수된 토큰은 접속이 거부된다', async () => {
    const doc = docName('badtoken');
    const token = await api.editor('kim', doc);
    expect(await tryOpen(doc, 's_nobody_000000')).toBe('session-invalid');
    await api.revoke(token);
    expect(await tryOpen(doc, token)).toBe('session-revoked');
  });

  test('열람 범위 밖 문서는 접속이 거부되고 존재를 알리지 않는다(not-found)', async () => {
    const doc = docName('scope');
    const other = docName('scope-other');
    const token = await api.editor('kim', doc);
    expect(await tryOpen(other, token)).toBe('not-found');
    expect(await tryOpen(doc, token)).toBeNull();
  });
});

describe('회수 전파 — 갱신 수신마다 자격 확인(§13.6)', () => {
  test('세션이 회수되면 다음 갱신 수신 때 연결이 끊기고 그 갱신은 반영 · 방송되지 않는다', async () => {
    const doc = docName('revoke');
    const tokenA = await api.editor('kim', doc);
    const a = await open(doc, tokenA);
    const b = await open(doc, await api.editor('park', doc));
    a.mark('before-revoke');
    await a.settled();
    await waitFor(() => b.hasMark('before-revoke'), 5_000, '회수 전 갱신 전달');

    await api.revoke(tokenA);
    await waitForAsync(async () => (await status(doc)).server.revokedSessions >= 1, 5_000, '회수 알림(NOTIFY) 도착');
    expect(a.closeReasons).toEqual([]); // 아직 끊기지 않았다 — 이 서버는 알림만으로는 끊지 않는다

    a.mark('after-revoke');
    await a.judged();
    expect(a.closeReasons).toContain('session-revoked');
    await sleep(150);
    expect(b.hasMark('after-revoke')).toBe(false);
    const st = await status(doc);
    expect(st.hash).toBe(b.hash());
    expect(st.stats?.closed.session).toBe(1);
    expect(st.connections).toBe(1);
    // 같은 토큰으로 다시 붙을 수 없다
    expect(await tryOpen(doc, tokenA)).toBe('session-revoked');
  });

  test('접속 중 세션이 만료되면 다음 갱신 수신 때 끊긴다(session-expired)', async () => {
    const doc = docName('expire-live');
    await api.grant('kim', doc, 'edit');
    const a = await open(doc, await api.session('kim', 600));
    const b = await open(doc, await api.editor('park', doc));
    a.mark('while-valid');
    await a.settled();
    expect(a.acceptedKeys).toEqual(['while-valid']);
    await sleep(700);
    a.mark('after-expiry');
    await a.judged();
    expect(a.closeReasons).toContain('session-expired');
    await sleep(150);
    expect(b.hasMark('after-expiry')).toBe(false);
    expect((await status(doc)).hash).toBe(b.hash());
  });

  test('알림 즉시 끊기(기본 설정): 회수된 세션의 연결은 쓰지 않아도 끊긴다 — 조회만 하던 연결도 포함', async () => {
    const sweep = await startServer({ maxUpdateBytes: MAX_UPDATE_BYTES, revokeSweep: true });
    try {
      const doc = docName('revoke-sweep');
      const tokenV = await api.viewer('choi', doc);
      const v = await open(doc, tokenV, undefined, sweep);
      const e = await open(doc, await api.editor('kim', doc), undefined, sweep);
      const t0 = performance.now();
      await api.revoke(tokenV);
      await waitFor(() => v.closeReasons.includes('session-revoked'), 5_000, '회수 즉시 끊김');
      const ms = performance.now() - t0;
      expect(ms).toBeLessThan(2_000);
      // 끊긴 뒤의 갱신은 그 연결로 가지 않는다
      e.mark('after-viewer-revoked');
      await e.settled();
      await sleep(150);
      expect(v.hasMark('after-viewer-revoked')).toBe(false);
      expect((await status(doc, sweep)).connections).toBe(1);
    } finally {
      await sweep.kill();
    }
  });
});

describe('쓰기 거부 — 읽기 전용 · 고정 중 · 크기 상한', () => {
  test('조회 범위(view) 연결은 읽기 전용이고, 그 쓰기는 반영 · 방송 · 저장되지 않는다', async () => {
    const doc = docName('readonly');
    const editor = await open(doc, await api.editor('kim', doc));
    const viewer = await open(doc, await api.viewer('choi', doc));
    expect(viewer.scope).toBe('readonly');
    expect(editor.scope).toBe('read-write');
    editor.mark('by-editor');
    await editor.settled();
    await waitFor(() => viewer.hasMark('by-editor'), 5_000, '편집자 갱신이 조회자에게 전달');

    viewer.mark('by-viewer');
    await viewer.settled();
    expect(viewer.rejectedKeys).toEqual(['by-viewer']);
    expect(viewer.rejectNotices.map((n) => n.reason)).toEqual(['read-only']);
    await sleep(150);
    expect(editor.hasMark('by-viewer')).toBe(false);
    const st = await status(doc);
    expect(st.hash).toBe(editor.hash());
    expect(st.stats?.rejected.readOnly).toBe(1);
    expect(st.stats?.leakedWrites).toBe(0);
    await editor.saved();
    expect((await api.updateRows(doc)).count).toBe(1); // 편집자의 한 건만 저장됨
  });

  test('고정 중 쓰기는 거부되고 고정 순번 뒤로 아무것도 저장되지 않는다', async () => {
    const doc = docName('pinned-write');
    const a = await open(doc, await api.editor('kim', doc));
    const b = await open(doc, await api.editor('park', doc));
    a.mark('before-pin');
    await a.settled();
    await waitFor(() => b.hasMark('before-pin'), 5_000, '고정 전 갱신 전달');

    const p = await pin(doc, 'submit-1');
    expect(p.seq).toBe(1);
    a.mark('during-pin-a');
    b.mark('during-pin-b');
    await Promise.all([a.settled(), b.settled()]);
    expect(a.rejectedKeys).toEqual(['during-pin-a']);
    expect(b.rejectedKeys).toEqual(['during-pin-b']);
    expect(a.rejectNotices.map((n) => n.reason)).toEqual(['pinned']);
    await sleep(150);
    expect(a.hasMark('during-pin-b')).toBe(false);
    expect(b.hasMark('during-pin-a')).toBe(false);
    const st = await status(doc);
    expect(st.status).toBe('pinned');
    expect(st.hash).toBe(p.hash);
    expect(st.stats?.rejected.pinned).toBe(2);
    expect(st.stats?.leakedWrites).toBe(0);
    expect(await api.rowsAfter(doc, p.seq)).toBe(0);
  });

  test('고정 중에는 재접속 동기화(SyncStep2)에 실린 편집도 들어오지 않는다', async () => {
    const doc = docName('pinned-sync');
    const token = await api.editor('kim', doc);
    const a = await open(doc, token);
    a.mark('online');
    await a.settled();
    const p = await pin(doc, 'submit-1');

    // 서버 상태를 가진 채 오프라인에서 더 편집한 문서로 다시 붙는다 → 첫 동기화의 SyncStep2에 그 편집이 실린다
    const offline = new Y.Doc();
    Y.applyUpdate(offline, Y.encodeStateAsUpdate(a.doc));
    offline.getMap('marks').set('offline-edit', 1);
    const c = await open(doc, token, offline);
    await c.settled();
    expect(c.statusFalse).toBe(1);
    expect(c.rejectNotices.map((n) => n.reason)).toEqual(['pinned']);
    const st = await status(doc);
    expect(st.hash).toBe(p.hash);
    expect(await api.rowsAfter(doc, p.seq)).toBe(0);
    await sleep(100);
    expect(a.hasMark('offline-edit')).toBe(false);
  });

  test('갱신 크기 상한을 넘는 쓰기는 거부되고 연결이 끊긴다(update-too-large)', async () => {
    const doc = docName('toolarge');
    const a = await open(doc, await api.editor('kim', doc));
    const b = await open(doc, await api.editor('park', doc));
    a.mark('small');
    await a.settled();
    await waitFor(() => b.hasMark('small'), 5_000, '작은 갱신 전달');
    const before = (await status(doc)).hash;

    a.mark('huge', (d) => d.getMap('marks').set('blob', 'x'.repeat(MAX_UPDATE_BYTES * 2)));
    await a.judged();
    expect(a.closeReasons).toContain('update-too-large');
    expect(a.rejectNotices.map((n) => n.reason)).toEqual(['too-large']);
    await sleep(150);
    expect(b.hasMark('huge')).toBe(false);
    const st = await status(doc);
    expect(st.hash).toBe(before);
    expect(st.stats?.rejected.tooLarge).toBe(1);
    // 상한 안쪽 쓰기는 다른 연결에서 계속 된다
    b.mark('still-ok');
    await b.settled();
    expect(b.acceptedKeys).toEqual(['still-ok']);
    await b.saved();
    expect((await api.updateRows(doc)).count).toBe(2); // small · still-ok만 저장됨
  });
});

describe('검토 상태(review) — 결재선 · 신청자만 남는다(§13.2)', () => {
  test('review로 바뀌면 결재선 · 신청자가 아닌 연결은 끊기고, 남은 연결은 읽기 전용이다', async () => {
    const doc = docName('review');
    const kimToken = await api.editor('kim', doc); // 신청자
    const leeToken = await api.editor('lee', doc); // 결재선
    const parkToken = await api.editor('park', doc); // 다른 편집자
    const choiToken = await api.viewer('choi', doc); // 조회자
    const kim = await open(doc, kimToken);
    const lee = await open(doc, leeToken);
    const park = await open(doc, parkToken);
    const choi = await open(doc, choiToken);
    kim.mark('draft');
    await kim.settled();

    const p = await pin(doc, 'submit-1');
    const r = await server.rpc<{ closed: number }>('POST', '/review', { doc, key: 'submit-1', applicant: 'kim', approvers: ['lee'] });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.closed).toBe(2);
    await waitFor(() => park.closeReasons.length > 0 && choi.closeReasons.length > 0, 5_000, '결재선 밖 연결 끊김');
    expect(park.closeReasons).toEqual(['review-not-on-line']);
    expect(choi.closeReasons).toEqual(['review-not-on-line']);
    expect(kim.closeReasons).toEqual([]);
    expect(lee.closeReasons).toEqual([]);

    // 남은 연결(신청자 · 결재선)도 쓰지 못한다
    kim.mark('edit-in-review');
    lee.mark('approver-edit');
    await Promise.all([kim.settled(), lee.settled()]);
    expect(kim.rejectedKeys).toEqual(['edit-in-review']);
    expect(lee.rejectedKeys).toEqual(['approver-edit']);
    expect(kim.rejectNotices.map((n) => n.reason)).toEqual(['review']);

    const st = await status(doc);
    expect(st.status).toBe('review');
    expect(st.connections).toBe(2);
    expect(st.hash).toBe(p.hash);
    expect(st.stats?.closed.review).toBe(2);
    // 새 접속: 결재선 밖은 거부, 결재선은 읽기 전용으로 들어온다
    expect(await tryOpen(doc, parkToken)).toBe('review-not-on-line');
    expect(await tryOpen(doc, choiToken)).toBe('review-not-on-line');
    const lee2 = await open(doc, leeToken);
    expect(lee2.scope).toBe('readonly');
    expect(lee2.hash()).toBe(p.hash);
  });
});
