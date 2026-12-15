// T-P2-602c 단위 — 고정(pin/unpin) 상태 머신 · 묶음 쓰기 문과의 순서 · 고정 서비스 응답 표(DB 근거 · 멱등 · 만료) · 메모리 고정 만료 ·
// 알림 해석 · 열람 판정 표(review · confirmed) · 고정 RPC 경로(비밀 · 형식 · 상태) · 새 버전 채우기(docFromBase) · 설정. DB 없이(저장소는 흉내).
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Document } from '@hocuspocus/server';
import { afterEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { COLLAB_RPC_PATHS, TEST_ACCOUNTS, encodeModelVersionStateNotice, type Actor, type ApprovalDoc } from '@neodb/domain';
import { addEntity, addRelation, liveItems, readMeta, setAttrStd, setEntityKeys, setEntityStd, toSnapshot, createDoc } from '@neodb/model-doc';
import { snapshotHash, submissionOf, type RulesCtx } from '@neodb/rules';
import { judgeAccess } from '../src/access.js';
import { loadConfig } from '../src/config.js';
import { DocCtl, docFromBase, type Conn, type Ctx, type FreezeInfo } from '../src/doc-ctl.js';
import { freezeRoutes } from '../src/freeze/route.js';
import { canSeeReview } from '../src/freeze/review-access.js';
import { FreezeService, dbFreeze } from '../src/freeze/service.js';
import { startRpc, type RpcServer } from '../src/rpc/server.js';
import type { ExpiredFreeze, Store, UpdateRow, VersionRow } from '../src/store.js';

const AREA = '00000000-0000-4000-8000-0000000000aa';
const NAME = `model:${AREA}:1`;
const HASH = 'a'.repeat(64);
const TODAY = '2026-12-08';

function fakeStore(o: { failSaves?: number } = {}) {
  let saves = 0;
  const rows: UpdateRow[] = [];
  const cps: { seq: number; kind: string; label: string | null; by: string | null }[] = [];
  let version: VersionRow | null = { systemCode: 'ERP', state: 'edit', frozenSeq: null, frozenHash: null, frozenAt: null, frozenBy: null, freezeKey: null, freezeExpiresAt: null };
  const released: ExpiredFreeze[] = [];
  /** readFails = 남은 readVersion 실패 수 · releaseCommits = 조건부 정리가 이 collab에서 커밋되는가(아니면 다른 collab이 아직 커밋 전 — 행 그대로) · base = 직전 확정본 본문 */
  const ctl = { readFails: 0, releaseCommits: true, base: null as Record<string, unknown> | null };
  const store = {
    db: { async execute() { return { rows: [] }; } },
    async saveBatch(_a: string, _v: number, r: readonly UpdateRow[]) { saves++; if (saves <= (o.failSaves ?? 0)) throw new Error('저장 실패(흉내)'); rows.push(...r); },
    async readUpdates() { return []; },
    async insertCheckpoint(_a: string, _v: number, cp: { seq: number; kind: string; label: string | null; by: string | null }) { cps.push({ seq: cp.seq, kind: cp.kind, label: cp.label, by: cp.by }); },
    async load() { return { cp: null, ups: [] }; },
    async baseSnapshot() { return ctl.base; },
    async lastDailyFirst() { return null; },
    async readVersion() { if (ctl.readFails > 0) { ctl.readFails--; throw new Error('DB 일시 실패(흉내)'); } return version; },
    async expiredFreezes() { return []; },
    async releaseExpired(f: ExpiredFreeze) {
      released.push(f);
      if (!ctl.releaseCommits) return false;
      if (version) version = { ...version, frozenSeq: null, frozenHash: null, frozenAt: null, frozenBy: null, freezeKey: null, freezeExpiresAt: null };
      return true;
    },
  };
  return { store: store as unknown as Store, rows, cps, released, ctl, set: (v: Partial<VersionRow> | null) => { version = v === null ? null : { ...version!, ...v }; }, saves: () => saves };
}

const ctls: DocCtl[] = [];
const services: FreezeService[] = [];
afterEach(() => { for (const c of ctls.splice(0)) c.dispose(); for (const s of services.splice(0)) s.stop(); });
const cfgOf = (env: Record<string, string> = {}) => loadConfig({
  DATABASE_URL: 'postgres://x@y/z', COLLAB_RETRY_BASE_MS: '10', COLLAB_RETRY_MAX_MS: '20', COLLAB_SAVE_OP_TIMEOUT_MS: '200', COLLAB_CHECKPOINT_EVERY: '100000', ...env,
});
function makeCtl(store: Store, env: Record<string, string> = {}) {
  const doc = new Document(NAME);
  const ctl = new DocCtl(doc.name, doc, AREA, 1, 'ERP', 'edit', store, cfgOf(env));
  ctl.attach();
  ctls.push(ctl);
  return { ctl, doc };
}
const until = async (p: () => boolean, ms = 2000) => { const t = Date.now(); while (!p()) { if (Date.now() - t > ms) throw new Error('시간 초과'); await new Promise((r) => setTimeout(r, 5)); } };
const actorOf = (id: string, over: Partial<Actor> = {}): Actor => {
  const a = TEST_ACCOUNTS.find((x) => x.id === id)!;
  return { id: a.id, name: a.name, roles: [...a.roles], systems: [...a.systems], areas: [...(a.areas ?? [])], status: a.status ?? 'active', kind: a.kind ?? 'in', pwTemp: false, ...over } as Actor;
};
const ctxOf = (actor: Actor): Ctx => ({ actor, userId: actor.id, sessionId: 's', rev: 1, expiresAt: Date.now() + 3_600_000, areaId: AREA, ver: 1, systemCode: 'ERP', state: 'edit' });
/** 편집 문서에 갱신 하나(연결 없이 — 서버 출처로 저장 대기열을 지난다) */
function edit(doc: Y.Doc, id: string) { addEntity(doc, { id, name: `엔터티 ${id}`, phys: `T_${id}` }); }

describe('pin · unpin 상태 머신(DocCtl — T-P2-602c 할 일 2 · 3)', () => {
  it('[ARCH-13.1] 고정 = 대기열 내구 저장 → 순번 = 마지막 저장 순번 · 해시 = snapshotHash(toSnapshot) · submit 체크포인트(label = key)', async () => {
    const f = fakeStore();
    const { ctl, doc } = makeCtl(f.store);
    edit(doc, 'e1'); edit(doc, 'e2');
    const r = await ctl.pin('K1', 'tmod');
    expect(r).toMatchObject({ ok: true, seq: 2, hash: snapshotHash(toSnapshot(doc)) });
    expect(f.rows.map((x) => x.seq)).toEqual([1, 2]);
    expect(f.cps).toContainEqual({ seq: 2, kind: 'submit', label: 'K1', by: 'tmod' });
    expect(ctl.frozen).toMatchObject({ key: 'K1', seq: 2, source: 'memory' });
  });

  it('[ARCH-13.1][D-040] 같은 key 다시 = 같은 답 · 다른 key = frozen_other_key · edit 아님 = not_edit', async () => {
    const { ctl, doc } = makeCtl(fakeStore().store);
    edit(doc, 'e1');
    const a = await ctl.pin('K1', 'tmod');
    expect(await ctl.pin('K1', 'tmod')).toEqual(a);
    expect(await ctl.pin('K2', 'tmod')).toEqual({ ok: false, reason: 'frozen_other_key' });
    const { ctl: c2 } = makeCtl(fakeStore().store);
    await c2.setState('review');
    expect(await c2.pin('K1', 'tmod')).toEqual({ ok: false, reason: 'not_edit' });
  });

  it('[ARCH-13.1] 동시에 같은 key 두 번 = 같은 약속 · 다른 key = frozen_other_key(진행 중)', async () => {
    const { ctl, doc } = makeCtl(fakeStore().store);
    edit(doc, 'e1');
    const [a, b, c] = await Promise.all([ctl.pin('K1', 'x'), ctl.pin('K1', 'x'), ctl.pin('K2', 'x')]);
    expect(a).toEqual(b);
    expect(c).toEqual({ ok: false, reason: 'frozen_other_key' });
  });

  it('[ARCH-13.1][F-105] 고정 중 편집 권한자의 쓰기 = frozen 거부 · 권한 없으면 read-only · 해제 뒤 쓰기 재개', async () => {
    const { ctl } = makeCtl(fakeStore().store);
    const mod = ctxOf(actorOf('tmod', { kind: 'in' })), view = ctxOf(actorOf('tview'));
    expect(ctl.blockReason(mod, TODAY)).toBeNull();
    await ctl.pin('K1', 'tmod');
    expect(ctl.blockReason(mod, TODAY)).toBe('frozen');
    expect(ctl.blockReason(view, TODAY)).toBe('read-only');
    expect(await ctl.unpin('K2')).toEqual({ ok: false, reason: 'key_mismatch' });
    expect(await ctl.unpin('K1')).toMatchObject({ ok: true, seq: 0 });
    expect(ctl.blockReason(mod, TODAY)).toBeNull();
    expect(await ctl.unpin('K1')).toEqual({ ok: false, reason: 'not_frozen' });
  });

  it('[ARCH-13.1] 저장이 실패하면 고정을 풀고 던진다(쓰기 다시 받음)', async () => {
    const { ctl, doc } = makeCtl(fakeStore({ failSaves: 1000 }).store);
    edit(doc, 'e1');
    await until(() => ctl.pendingUpdates === 1);
    await new Promise((r) => setTimeout(r, 30)); // 첫 저장 실패가 기록되게
    await expect(ctl.pin('K1', 'x')).rejects.toThrow();
    expect(ctl.isFrozen).toBe(false);
  });

  it('[ARCH-13.2] review로 바뀌면 메모리 고정은 버린다(고정 칸은 edit에서만) · DB 고정 받아들이기(setFreeze)', async () => {
    const { ctl } = makeCtl(fakeStore().store);
    await ctl.pin('K1', 'x');
    await ctl.setState('review');
    expect(ctl.frozen).toBeNull();
    await ctl.setState('edit');
    const info: FreezeInfo = { key: 'K9', seq: 3, at: new Date().toISOString(), hash: HASH, by: 'x', source: 'db' };
    expect(await ctl.setFreeze(info)).toBe(true);
    expect(await ctl.setFreeze(info)).toBe(false);
    expect(await ctl.pin('K9', 'x')).toEqual({ ok: true, seq: 3, at: info.at, hash: HASH });
    expect(await ctl.setFreeze(null)).toBe(true);
    expect(ctl.isFrozen).toBe(false);
  });

  it('[ARCH-13.1] 묶음 중 고정 = 묶음이 끝난 뒤 · 고정 중 묶음 시작은 막지 않지만 isFrozen(묶음 경로가 423)', async () => {
    const { ctl } = makeCtl(fakeStore().store);
    const end = await ctl.batchBegin(Date.now() + 2000);
    let done = false;
    const p = ctl.pin('K1', 'x').then((r) => { done = true; return r; });
    await new Promise((r) => setTimeout(r, 30));
    expect(done).toBe(false);
    expect(ctl.isFrozen).toBe(false);
    end();
    expect(await p).toMatchObject({ ok: true });
    const end2 = await ctl.batchBegin(Date.now() + 2000);
    expect(ctl.isFrozen).toBe(true);
    end2();
  });

  it('[ARCH-13.1] 고정 · 해제는 모든 연결에 state 알림(frozen)', async () => {
    const { ctl, doc } = makeCtl(fakeStore().store);
    const sent: string[] = [];
    const conn = { context: ctxOf(actorOf('tview')), readOnly: true, sendStateless: (s: string) => sent.push(s), close: () => undefined } as unknown as Conn;
    (doc as unknown as { getConnections(): Conn[] }).getConnections = () => [conn];
    await ctl.pin('K1', 'x');
    await ctl.unpin('K1');
    const states = sent.map((s) => JSON.parse(s)).filter((n) => n.t === 'state');
    expect(states.map((s) => s.frozen)).toEqual([true, false]);
    expect(states.every((s) => s.readOnly === true)).toBe(true);
  });
});

describe('고정 서비스 응답 표(FreezeService — DB 근거 · D-040 ①)', () => {
  function svcOf(f: ReturnType<typeof fakeStore>, env: Record<string, string> = {}) {
    const map = new Map<string, DocCtl>();
    let opens = 0, closes = 0;
    const s = new FreezeService({
      store: f.store, cfg: cfgOf(env), ctls: map, log: () => undefined,
      async openDoc() { opens++; if (!map.has(NAME)) map.set(NAME, makeCtl(f.store).ctl); return { async disconnect() { closes++; } }; },
    });
    services.push(s);
    return { s, map, opens: () => opens, closes: () => closes };
  }
  const req = { areaId: AREA, ver: 1, key: 'K1', by: 'tmod' };

  it('[D-040] 버전 없음 not_found · edit 아님 not_edit', async () => {
    const f = fakeStore();
    const { s } = svcOf(f);
    f.set({ state: 'review' });
    expect(await s.freeze(req)).toEqual({ ok: false, reason: 'not_edit' });
    f.set(null);
    expect(await s.freeze(req)).toEqual({ ok: false, reason: 'not_found' });
    expect(await s.unfreeze({ ...req, reason: 'cancelled' })).toEqual({ ok: false, reason: 'not_found' });
  });

  it('[D-040][ARCH-13.1] DB 고정 칸이 같은 key면 그 값(재시작 뒤 멱등) · 다른 key면 frozen_other_key', async () => {
    const f = fakeStore();
    const { s, opens } = svcOf(f);
    const at = new Date();
    f.set({ frozenSeq: 7, frozenHash: HASH, frozenAt: at, frozenBy: 'tmod', freezeKey: 'K1', freezeExpiresAt: new Date(Date.now() + 60_000) });
    expect(await s.freeze(req)).toEqual({ ok: true, seq: 7, at: at.toISOString(), hash: HASH });
    expect(await s.freeze({ ...req, key: 'K2' })).toEqual({ ok: false, reason: 'frozen_other_key' });
    expect(opens()).toBe(0);
  });

  it('[D-040] DB 칸이 만료면 먼저 만료 정리 뒤 새로 고정', async () => {
    const f = fakeStore();
    const { s } = svcOf(f);
    f.set({ frozenSeq: 1, frozenHash: HASH, frozenAt: new Date(Date.now() - 700_000), frozenBy: 'x', freezeKey: 'OLD', freezeExpiresAt: new Date(Date.now() - 1000) });
    expect(await s.freeze(req)).toMatchObject({ ok: true, seq: 0 });
    expect(f.released.map((r) => r.key)).toEqual(['OLD']);
  });

  it('[D-040] 메모리 고정은 문서를 붙든다 → API가 칸을 안 쓰면 수명 뒤 스스로 풂 · 칸이 생기면 DB를 따른다', async () => {
    const f = fakeStore();
    const { s, map, closes } = svcOf(f, { COLLAB_FREEZE_MEMORY_TTL_MS: '60' });
    expect(await s.freeze(req)).toMatchObject({ ok: true });
    const ctl = map.get(NAME)!;
    expect(closes()).toBe(0);
    await until(() => !ctl.isFrozen);
    expect(closes()).toBe(1);
    // 두 번째: 수명 안에 같은 key 칸이 생김 → db로 바뀌고 수명이 지나도 그대로
    expect(await s.freeze({ ...req, key: 'K2' })).toMatchObject({ ok: true });
    const fr = ctl.frozen!;
    f.set({ frozenSeq: fr.seq, frozenHash: fr.hash, frozenAt: new Date(fr.at), frozenBy: 'tmod', freezeKey: 'K2', freezeExpiresAt: new Date(Date.now() + 60_000) });
    await new Promise((r) => setTimeout(r, 120));
    expect(ctl.frozen).toMatchObject({ key: 'K2', source: 'db' });
    expect(closes()).toBe(2);
  });

  it('[D-040][F-105] unfreeze — 같은 key만 · 메모리에 없으면 DB 칸으로 답함', async () => {
    const f = fakeStore();
    const { s } = svcOf(f);
    expect(await s.unfreeze({ ...req, reason: 'check_failed' })).toEqual({ ok: false, reason: 'not_frozen' });
    await s.freeze(req);
    expect(await s.unfreeze({ ...req, key: 'K2', reason: 'check_failed' })).toEqual({ ok: false, reason: 'key_mismatch' });
    expect(await s.unfreeze({ ...req, reason: 'check_failed' })).toMatchObject({ ok: true, seq: 0 });
    f.set({ frozenSeq: 4, frozenHash: HASH, frozenAt: new Date(), frozenBy: 'x', freezeKey: 'K3', freezeExpiresAt: new Date(Date.now() + 60_000) });
    const fresh = svcOf(f).s;
    expect(await fresh.unfreeze({ ...req, key: 'K3', reason: 'commit_failed' })).toMatchObject({ ok: true, seq: 4 });
    expect(await fresh.unfreeze({ ...req, key: 'K4', reason: 'commit_failed' })).toEqual({ ok: false, reason: 'key_mismatch' });
  });

  it('[ARCH-13.2] 알림은 신호 — 내용과 상관없이 DB 행으로 맞춘다(순서 뒤바뀜 · 틀린 모양)', async () => {
    const f = fakeStore();
    const { s, map } = svcOf(f);
    await s.freeze(req);
    const ctl = map.get(NAME)!;
    // DB는 이미 edit · 고정 없음인데 늦게 온 'frozen' 알림 — DB를 따라 고정 유지(메모리 수명 안) → DB가 review가 되면 review
    s.onNotice(encodeModelVersionStateNotice({ areaId: AREA, ver: 1, event: 'frozen', state: 'edit', seq: 0, hash: HASH, docId: null, at: new Date().toISOString() }));
    await until(() => true);
    f.set({ state: 'confirmed' });
    s.onNotice('not json');
    await until(() => ctl.state === 'confirmed');
    expect(ctl.frozen).toBeNull();
    f.set({ state: 'edit' });
    s.onNotice(encodeModelVersionStateNotice({ areaId: AREA, ver: 1, event: 'review', state: 'review', seq: null, hash: null, docId: 'M-1', at: new Date().toISOString() }));
    await until(() => ctl.state === 'edit');
    expect(ctl.state).toBe('edit');
  });

  it('[D-040] dbFreeze — 고정 칸이 비거나 만료 · edit 아님이면 null', () => {
    const base: VersionRow = { systemCode: 'ERP', state: 'edit', frozenSeq: 1, frozenHash: HASH, frozenAt: new Date(), frozenBy: 'x', freezeKey: 'K', freezeExpiresAt: new Date(Date.now() + 1000) };
    expect(dbFreeze(base, new Date())).toMatchObject({ key: 'K', source: 'db' });
    expect(dbFreeze({ ...base, freezeExpiresAt: new Date(Date.now() - 1) }, new Date())).toBeNull();
    expect(dbFreeze({ ...base, state: 'review' }, new Date())).toBeNull();
    expect(dbFreeze({ ...base, frozenSeq: null, freezeExpiresAt: null }, new Date())).toBeNull();
  });
});

describe('열람 판정 표(§13.2 — review = 신청자 · 결재선, confirmed = 조회 범위 안 모두 readOnly)', () => {
  const ctx = (users: Actor[]): RulesCtx => ({ today: TODAY, org: { finalDict: true, finalModel: {} }, users, systemOfArea: (a) => (a === AREA ? 'ERP' : null) });
  const doc: ApprovalDoc = { id: 'M-1', type: 'model', step: 'da', req: 'tmod', cc: [], line: ['da', 'biz', 'final'], area: AREA, sysAt: { code: 'ERP' }, hist: [{ step: 'da', act: '신청', whoId: 'tmod' }] } as ApprovalDoc;
  const tbizIn = actorOf('tbiz', { areas: [AREA] }), tbizOut = actorOf('tbiz', { id: 'tbiz2', areas: [] });
  const users = [actorOf('tmod'), actorOf('tda'), actorOf('tda2'), tbizIn, tbizOut, actorOf('tview'), actorOf('town')];
  const world = { ctx: ctx(users), users: new Map(users.map((u) => [u.id, u])), doc };
  it.each([
    ['tmod(신청자)', 'tmod', true],
    ['tda(결재선 — DA 담당 시스템)', 'tda', true],
    ['tbiz(할당 영역 — 업무 검토 단계)', 'tbiz', true],
    ['tbiz2(할당 안 됨)', 'tbiz2', false],
    ['tda2(담당 밖 DA)', 'tda2', false],
    ['tview(조회만)', 'tview', false],
    ['없는 사용자', 'nobody', false],
  ] as const)('[ARCH-13.2][RP-R02] review — %s → %s', (_n, id, want) => {
    expect(canSeeReview(world, id)).toBe(want);
  });
  it('[ARCH-13.2] 결재 문서를 찾지 못하면 아무도(신청자도) 볼 수 없다(fail closed)', () => {
    expect(canSeeReview({ ...world, doc: null }, 'tmod')).toBe(false);
  });
  it.each(['tmod', 'tda', 'tbiz', 'town'])('[ARCH-13.2][RP-R02] confirmed — %s는 조회 범위 안이면 readOnly', (id) => {
    const v = judgeAccess(users.find((u) => u.id === id)!, { systemCode: 'ERP', state: 'confirmed' }, TODAY);
    expect(v).toEqual({ readOnly: true });
  });
});

describe('고정 RPC 경로(내부 RPC 서버에 더함 — infra 98 · 계약 collab-rpc.ts)', () => {
  let rpc: RpcServer | null = null;
  afterEach(async () => { await rpc?.close(100); rpc = null; });
  const dir = mkdtempSync(path.join(tmpdir(), 'collab-602c-'));
  const file = path.join(dir, 'secret');
  writeFileSync(file, 'sek\n');
  async function start(o: { down?: boolean; fail?: boolean } = {}) {
    const calls: unknown[] = [];
    const svc = {
      async freeze(q: unknown) { calls.push(q); if (o.fail) throw new Error('흉내 실패'); return { ok: true, seq: 3, at: new Date().toISOString(), hash: HASH }; },
      async unfreeze(q: unknown) { calls.push(q); return { ok: false, reason: 'not_frozen' }; },
    } as unknown as FreezeService;
    const logs: string[] = [];
    rpc = await startRpc({ host: '127.0.0.1', port: 0, secretFile: file, log: (m) => logs.push(m), routes: freezeRoutes(svc, () => !!o.down, (m) => logs.push(m)) });
    const call = (p: string, body: unknown, secret = 'sek') => fetch(`http://127.0.0.1:${rpc!.port}${p}`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-neodb-rpc-secret': secret, 'x-request-id': 'rid-602c' }, body: typeof body === 'string' ? body : JSON.stringify(body),
    });
    return { call, calls, logs };
  }
  const good = { areaId: AREA, ver: 1, key: 'K1', by: 'tmod' };
  it('[ARCH-13.1] 비밀 틀림 401 · 형식 틀림 400 · 정상 200(응답 = 서비스 답) · 로그에 요청 id · 비밀 값 없음', async () => {
    const { call, calls, logs } = await start();
    expect((await call(COLLAB_RPC_PATHS.freeze, good, 'wrong')).status).toBe(401);
    expect((await call(COLLAB_RPC_PATHS.freeze, { ...good, ver: 0 })).status).toBe(400);
    expect((await call(COLLAB_RPC_PATHS.unfreeze, { ...good, reason: 'nope' })).status).toBe(400);
    const r = await call(COLLAB_RPC_PATHS.freeze, good);
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ ok: true, seq: 3, hash: HASH });
    const u = await call(COLLAB_RPC_PATHS.unfreeze, { ...good, reason: 'cancelled' });
    expect(await u.json()).toEqual({ ok: false, reason: 'not_frozen' });
    expect(calls).toHaveLength(2);
    expect(logs.some((l) => l.includes('rid-602c'))).toBe(true);
    expect(logs.join('\n')).not.toContain('sek');
    expect((await call('/internal/v1/none', good)).status).toBe(404);
    expect((await call(COLLAB_RPC_PATHS.freeze, 'x'.repeat(17 * 1024))).status).toBe(413);
  });
  it('[ARCH-13.1] 종료 중 503 · 처리 실패 500', async () => {
    expect((await (await start({ down: true })).call(COLLAB_RPC_PATHS.freeze, good)).status).toBe(503);
    await rpc!.close(100); rpc = null;
    expect((await (await start({ fail: true })).call(COLLAB_RPC_PATHS.freeze, good)).status).toBe(500);
  });
});

describe('새 작업 버전 채우기(docFromBase — 할 일 6)', () => {
  const srcDoc = () => {
    const src = createDoc({ systemCode: 'ERP', area: AREA, ver: 1 });
    addEntity(src, { id: 'e1', name: '사원', phys: 'EMP', desc: '사원 정보', attrs: [{ id: 'a1', name: '사번', pk: true, nn: true, type: 'VARCHAR2', len: 10 }, { id: 'a2', name: '성명' }] });
    addEntity(src, { id: 'e2', name: '부서', phys: 'DEPT', attrs: [{ id: 'b1', name: '부서코드', pk: true }] });
    return src;
  };
  it('[ARCH-13.1] 직전 확정본 본문(toSnapshot 꼴) → 같은 항목 · 메타는 새 버전', () => {
    const src = srcDoc();
    const body = JSON.parse(JSON.stringify(toSnapshot(src))) as Record<string, unknown>;
    const next = docFromBase(body, { systemCode: 'ERP', area: AREA, ver: 2 });
    expect(liveItems(next)).toEqual(liveItems(src));
    expect(readMeta(next)).toEqual({ systemCode: 'ERP', area: AREA, ver: 2 });
  });
  it('[ARCH-13.1][TP2602c-03] 실제 저장 꼴(submissionOf — schemaVer · meta 없음)으로도 복원 · 해시 같음', () => {
    const src = srcDoc();
    const body = JSON.parse(JSON.stringify(submissionOf(toSnapshot(src)))) as Record<string, unknown>;
    expect(body.schemaVer).toBeUndefined();
    const next = docFromBase(body, { systemCode: 'ERP', area: AREA, ver: 2 });
    expect(liveItems(next).entities.map((e) => e.id)).toEqual(['e1', 'e2']);
    expect(snapshotHash(toSnapshot(next))).toBe(snapshotHash(toSnapshot(src)));
    expect(readMeta(next)).toEqual({ systemCode: 'ERP', area: AREA, ver: 2 });
  });
  it('[TP2602m-01] 판 있는 참조 사본 · T-P2-602m 선택 칸이 든 제출본(submissionOf) → 다음 작업 버전 복원에서 그대로 살아 있다', () => {
    const src = srcDoc();
    addEntity(src, { id: 'e-ref', name: '공통코드', ref: { area: 'a-x', id: 'x1', ver: 3 } });
    addEntity(src, { id: 'e-old', name: '옛참조', ref: { area: 'a-x', id: 'x2' } });
    setAttrStd(src, 'e1', 'a1', { s: 'ex', exReason: '레거시', term: 't-no' });
    setAttrStd(src, 'e1', 'a2', { s: 'req', reqDoc: 'REQ-2' });
    setEntityStd(src, 'e1', { reqDoc: 'REQ-1', term: 't-emp' });
    setEntityKeys(src, 'e1', { ix: [{ n: 'EMP_IX90', c: ['a2'] }], uks: [['a1', 'a2']] });
    addRelation(src, { id: 'r1', from: 'e2', to: 'e1', kind: 'nonid', xg: 'x1', noFk: '이력' });
    const body = JSON.parse(JSON.stringify(submissionOf(toSnapshot(src)))) as Record<string, unknown>;
    const next = toSnapshot(docFromBase(body, { systemCode: 'ERP', area: AREA, ver: 2 }));
    expect(next.entities.find((e) => e.id === 'e-ref')!.ref).toEqual({ area: 'a-x', id: 'x1', ver: 3 });
    expect(next.entities.find((e) => e.id === 'e-old')!.ref).toEqual({ area: 'a-x', id: 'x2' });
    const s0 = toSnapshot(src);
    const pick = (s: typeof s0) => ({ e1: s.entities.find((e) => e.id === 'e1'), r: s.relations });
    expect(pick(next)).toEqual(pick(s0));
    expect(snapshotHash(next)).toBe(snapshotHash(s0));
  });

  it('[ARCH-13.1][TP2602c-03] 지원하지 않는 schemaVer · 모양이 틀린 본문 = 적재 오류(빈 문서로 바꾸지 않음) · 체크포인트 없음', async () => {
    expect(() => docFromBase({ schemaVer: 999, entities: [], relations: [], views: [], memos: [] }, { systemCode: 'ERP', area: AREA, ver: 2 })).toThrow();
    expect(() => docFromBase({ legacy: true }, { systemCode: 'ERP', area: AREA, ver: 2 })).toThrow();
    const f = fakeStore();
    f.ctl.base = { schemaVer: 999, entities: [], relations: [], views: [], memos: [] };
    const doc = new Document(NAME);
    const c = new DocCtl(doc.name, doc, AREA, 1, 'ERP', 'edit', f.store, cfgOf());
    ctls.push(c);
    await expect(c.load()).rejects.toMatchObject({ reason: 'load-failed' });
    expect(f.cps).toEqual([]);
  });
});

describe('수정 1 — 고정 해제는 DB 확인 뒤(TP2602c-04 · 05) · 열람 재검사 fail closed(TP2602c-01)', () => {
  function svcOf(f: ReturnType<typeof fakeStore>, env: Record<string, string> = {}, loadWorld?: () => Promise<never>) {
    const map = new Map<string, DocCtl>();
    const s = new FreezeService({
      store: f.store, cfg: cfgOf({ COLLAB_RETRY_BASE_MS: '20', COLLAB_RETRY_MAX_MS: '40', ...env }), ctls: map, log: () => undefined,
      async openDoc() { if (!map.has(NAME)) map.set(NAME, makeCtl(f.store).ctl); return { async disconnect() { /* 없음 */ } }; },
      ...(loadWorld ? { loadWorld } : {}),
    });
    services.push(s);
    return { s, map };
  }
  const req = { areaId: AREA, ver: 1, key: 'K1', by: 'tmod' };
  const expiredCols = (key: string): Partial<VersionRow> => ({ frozenSeq: 0, frozenHash: HASH, frozenAt: new Date(Date.now() - 700_000), frozenBy: 'x', freezeKey: key, freezeExpiresAt: new Date(Date.now() - 1000) });

  it('[D-040][TP2602c-04] 메모리 고정 만료 때 DB 재확인이 실패하면 다시 시도 — DB가 돌아온 뒤 해제', async () => {
    const f = fakeStore();
    const { s, map } = svcOf(f, { COLLAB_FREEZE_MEMORY_TTL_MS: '50' });
    expect(await s.freeze(req)).toMatchObject({ ok: true });
    const ctl = map.get(NAME)!;
    f.ctl.readFails = 3; // 만료 시점 DB 조회 3번 실패
    await new Promise((r) => setTimeout(r, 120));
    await until(() => !ctl.isFrozen, 3000);
    expect(f.ctl.readFails).toBe(0);
  });

  it('[D-040][TP2602c-05] 앱 시각으로 만료여도 DB 고정 칸이 남아 있으면(조건부 정리 미커밋) 풀지 않는다 — 정리가 커밋된 뒤에만', async () => {
    const f = fakeStore();
    const { s, map } = svcOf(f);
    map.set(NAME, makeCtl(f.store).ctl);
    const ctl = map.get(NAME)!;
    f.set(expiredCols('K-OLD'));
    f.ctl.releaseCommits = false; // 다른 collab의 정리가 아직 커밋 전(또는 DB 시각으로는 만료 전)
    await s.resync(NAME);
    expect(ctl.frozen).toMatchObject({ key: 'K-OLD', source: 'db' });
    // RPC도 새 고정을 주지 않는다(칸이 남아 있다)
    expect(await s.freeze(req)).toEqual({ ok: false, reason: 'frozen_other_key' });
    f.ctl.releaseCommits = true;
    await s.resync(NAME);
    expect(ctl.isFrozen).toBe(false);
  });

  it('[ARCH-13.2][TP2602c-01] review 열람 재검사가 DB 오류면 연결을 닫는다(fail closed) · 상태를 바꾸기 전에 판정', async () => {
    const f = fakeStore();
    const { s, map } = svcOf(f, {}, async () => { throw new Error('DB 오류(흉내)'); });
    const { ctl, doc } = makeCtl(f.store);
    map.set(NAME, ctl);
    const closed: string[] = [];
    const conn = { context: ctxOf(actorOf('tmod')), readOnly: false, sendStateless: () => undefined, close: (e: { reason: string }) => closed.push(e.reason) } as unknown as Conn;
    (doc as unknown as { getConnections(): Conn[] }).getConnections = () => [conn];
    f.set({ state: 'review' });
    await s.resync(NAME);
    expect(closed).toEqual(['load-failed']);
    expect(ctl.state).toBe('review');
  });

  it('[F-542][TP2602c-R1-03] 진행 중이던 이전 인스턴스의 조회가 실패해도 현재 인스턴스의 다시 시도를 예약하지 않는다(현재 인스턴스는 적재 때 스스로 맞춘다)', async () => {
    const f = fakeStore();
    const { s, map } = svcOf(f);
    map.set(NAME, makeCtl(f.store).ctl);
    const st = f.store as unknown as { readVersion(a: string, v: number): Promise<VersionRow | null> };
    const orig = st.readVersion.bind(f.store);
    let calls = 0;
    let fail!: (e: Error) => void;
    st.readVersion = (a, v) => { calls++; return calls === 1 ? new Promise<VersionRow | null>((_, rej) => { fail = rej; }) : orig(a, v); };
    const p = s.resync(NAME);
    await until(() => calls === 1);
    map.set(NAME, makeCtl(f.store).ctl); // 그사이 문서가 내려가고 새 인스턴스로 적재됨
    fail(new Error('이전 인스턴스 조회 실패(흉내)'));
    await p;
    await new Promise((r) => setTimeout(r, 120)); // 다시 시도 기한(20 ~ 40ms)을 넘긴다
    expect(calls).toBe(1);
    expect((s as unknown as { retries: Map<string, unknown> }).retries.size).toBe(0);
  });

  it('[F-554][TP2602c-R3-02] 이전 인스턴스가 예약한 다시 시도는 실행 차례에 인스턴스가 바뀌었으면 맞추지 않는다(예약 당시 인스턴스와 비교)', async () => {
    const f = fakeStore();
    const { s, map } = svcOf(f);
    map.set(NAME, makeCtl(f.store).ctl);
    const st = f.store as unknown as { readVersion(a: string, v: number): Promise<VersionRow | null> };
    const orig = st.readVersion.bind(f.store);
    let calls = 0;
    let release!: () => void;
    st.readVersion = (a, v) => {
      calls++;
      if (calls === 1) return Promise.reject(new Error('DB 일시 실패(흉내)')); // 이전 인스턴스 실패 → 다시 시도 예약(20ms)
      if (calls === 2) return new Promise<void>((res) => { release = res; }).then(() => orig(a, v)); // 앞 차례가 끝나지 않는 동안 다시 시도가 줄 선다
      return orig(a, v);
    };
    await s.resync(NAME);
    const busy = s.resync(NAME);
    await until(() => calls === 2);
    await new Promise((r) => setTimeout(r, 80)); // 다시 시도 타이머가 울려 차례를 줄 세운다(그때는 아직 이전 인스턴스)
    map.set(NAME, makeCtl(f.store).ctl); // 그 뒤 문서가 내려가고 새 인스턴스로 적재됨
    release();
    await busy;
    await new Promise((r) => setTimeout(r, 80));
    expect(calls).toBe(2); // 줄 선 다시 시도는 새 인스턴스를 맞추지 않는다
  });
});

describe('설정(T-P2-602c)', () => {
  it('[D-040] 메모리 고정 수명 기본 = MODEL_FREEZE_TTL_SEC(600초) · 만료 정리 주기 60초 · 바꿀 수 있음', () => {
    expect(cfgOf()).toMatchObject({ freezeMemoryTtlMs: 600_000, freezeSweepMs: 60_000 });
    expect(cfgOf({ MODEL_FREEZE_TTL_SEC: '120', COLLAB_FREEZE_SWEEP_MS: '500' })).toMatchObject({ freezeMemoryTtlMs: 120_000, freezeSweepMs: 500 });
  });
});
