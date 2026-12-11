// T-P2-602c 통합 — 확정 신청 고정 · 해제 내부 RPC · NOTIFY model_version_state 반응 · 고정 만료 정리 · 새 버전 채우기를
// 실제 collab 서버(포트 0) + 내부 RPC(포트 0) + @hocuspocus/provider + Testcontainers Postgres(0000 ~ 최신)로.
// API 쪽(고정 칸 쓰기 · 커밋 · 반려 · 확정)은 이 시험이 소유 계정 SQL로 흉내 낸다(602가 같은 칸 · 알림을 쓴다 — 계약 model-snapshot.ts).
import { createHash, randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { COLLAB_RPC_PATHS, COLLAB_RPC_PREFIX, MODEL_VERSION_STATE_CHANNEL, defaultCheckPolicy, encodeModelVersionStateNotice, type ModelVersionStateEvent } from '@neodb/domain';
import { addEntity, batchPath, docName, liveItems, toSnapshot, type BatchRequest } from '@neodb/model-doc';
import type { BatchKindHandler } from '../../src/batch/types.js';
import { snapshotHash, submissionOf } from '@neodb/rules';
import { addUser } from '../../../api/test/integration/api.js';
import { replayUpdate, todayOf } from '../../src/doc-ctl.js';
import { startCollab, type CollabServer } from '../../src/server.js';
import { TestClient, waitFor } from './client.js';
import { startWorld, type World } from './setup.js';

const SECRET = 'freeze-602c-secret';
const fixture = JSON.parse(readFileSync(new URL('../../../../packages/model-doc/test/fixtures/batch-import-request.json', import.meta.url), 'utf8')) as BatchRequest;
/** 시험용 묶음 종류(bulk 자리 — 묶음 · 고정 순서 시험에서만): 엔터티 하나를 더하고, testSlow면 업무 단계에서 기다린다 */
let testSlow = false;
const testKind: BatchKindHandler = {
  kind: 'bulk', checkpointKind: 'before_bulk', batchKind: 'bulk',
  async replay() { return null; },
  build(doc) {
    const id = randomUUID();
    doc.transact(() => { addEntity(doc, { id, name: '시험 묶음', phys: `B_${id.slice(0, 8)}` }); });
    return { createdIds: [id], linkedRelIds: [], review: [], watch: new Map(), fileHash: null, checkpointLabel: '시험 묶음 전' };
  },
  async check() { /* 업무 상태 없음 */ },
  async businessTx() { if (testSlow) await new Promise((r) => setTimeout(r, 1_000)); },
};
type Reply = { ok: true; seq: number; at: string; hash: string } | { ok: false; reason: string };

describe('통합: 확정 신청 고정 · 상태 반응(T-P2-602c)', () => {
  let w: World;
  let srv: CollabServer;
  let secretFile: string;
  const clients: TestClient[] = [];
  const servers: CollabServer[] = [];
  // 자동 만료 정리는 길게(시험이 sweep()을 직접 부른다 — 주기 정리가 끼어들지 않게)
  const env = (extra: Record<string, string> = {}) => ({ COLLAB_RPC_SECRET_FILE: secretFile, COLLAB_FREEZE_SWEEP_MS: '3600000', ...extra });
  const start = async (extra: Record<string, string> = {}) => { const s = await startCollab(w.cfg(env(extra)), () => undefined); servers.push(s); return s; };
  const open = async (who: string, areaId: string, o: { s?: CollabServer; ver?: number } = {}) => {
    const c = await TestClient.open({ url: (o.s ?? srv).url, name: docName(areaId, o.ver ?? 1), cookie: w.tok[who] });
    clients.push(c);
    return c;
  };

  async function rpc(op: 'freeze' | 'unfreeze', body: Record<string, unknown>, o: { s?: CollabServer; secret?: string } = {}) {
    const res = await fetch(`${(o.s ?? srv).rpcUrl}${COLLAB_RPC_PATHS[op]}`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-neodb-rpc-secret': o.secret ?? SECRET, 'x-request-id': 'rid-602c' }, body: JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, body: (text ? JSON.parse(text) : null) as Reply | null };
  }
  const freeze = async (areaId: string, key: string, s?: CollabServer) => (await rpc('freeze', { areaId, ver: 1, key, by: 'mod' }, { s })).body as Reply;
  const unfreeze = async (areaId: string, key: string, reason = 'check_failed', s?: CollabServer) => (await rpc('unfreeze', { areaId, ver: 1, key, reason }, { s })).body as Reply;

  async function notify(areaId: string, event: ModelVersionStateEvent, state: 'edit' | 'review' | 'confirmed', ver = 1, docId: string | null = null) {
    const p = encodeModelVersionStateNotice({ areaId, ver, event, state, seq: null, hash: null, docId, at: new Date().toISOString() });
    await w.sql(`select pg_notify($1, $2)`, [MODEL_VERSION_STATE_CHANNEL, p]);
  }
  /** API가 고정 칸을 쓴다(602 트랜잭션 흉내) + NOTIFY frozen */
  async function writeFreezeCols(areaId: string, r: { seq: number; hash: string; at: string }, key: string, ttlSec = 600, o: { notify?: boolean } = {}) {
    await w.sql(`update model.model_versions set frozen_seq = $3, frozen_hash = $4, frozen_at = $5, frozen_by = 'mod', freeze_key = $6, freeze_expires_at = $5::timestamptz + ($7 || ' seconds')::interval
      where area_id = $1 and ver = $2`, [areaId, 1, r.seq, r.hash, r.at, key, String(ttlSec)]);
    if (o.notify !== false) await notify(areaId, 'frozen', 'edit');
  }
  /** DB에서 seq까지 다시 만든 문서(체크포인트 ≤ seq + 그 뒤 갱신 ≤ seq) */
  async function docAt(areaId: string, seq: number, ver = 1): Promise<Y.Doc> {
    const [cp] = await w.sql<{ seq: string; state: Buffer }>(`select seq, state from model.ydoc_checkpoints where area_id = $1 and ver = $2 and seq <= $3 and kind <> 'submit' order by seq desc limit 1`, [areaId, ver, seq]);
    const ups = await w.sql<{ update: Buffer }>(`select update from model.ydoc_updates where area_id = $1 and ver = $2 and seq > $3 and seq <= $4 order by seq`, [areaId, ver, cp ? Number(cp.seq) : 0, seq]);
    const d = new Y.Doc();
    const m = replayUpdate(cp ? cp.state : null, ups.map((u) => u.update));
    if (m) Y.applyUpdate(d, m);
    return d;
  }
  const maxSeq = async (areaId: string, ver = 1) => Number((await w.sql<{ m: string | null }>(`select max(seq) as m from model.ydoc_updates where area_id = $1 and ver = $2`, [areaId, ver]))[0]!.m ?? 0);
  /** API 커밋 흉내 — 스냅샷(본문 = seq까지 문서) · review 전환(고정 칸 비움) · 결재 문서(da → biz → final) · 신청 이력 + NOTIFY review */
  async function commitReview(areaId: string, r: { seq: number; hash: string }, o: { notify?: boolean } = {}) {
    // 실제 저장 꼴 = 정규화 제출본(submissionOf — schemaVer · meta 없음, TP2602c-03)
    const body = submissionOf(toSnapshot(await docAt(areaId, r.seq)));
    const [s] = await w.sql<{ id: string }>(`insert into model.snapshots (area_id, ver, hash, body, seq, by, check_ver) values ($1, 1, $2, $3, $4, 'mod', $5) returning id`,
      [areaId, r.hash, JSON.stringify(body), r.seq, defaultCheckPolicy().ver]);
    await w.sql(`update model.model_versions set state = 'review', snapshot_id = $2, frozen_seq = null, frozen_hash = null, frozen_at = null, frozen_by = null, freeze_key = null, freeze_expires_at = null
      where area_id = $1 and ver = 1`, [areaId, s!.id]);
    const docId = `M-${areaId.slice(0, 8)}`;
    await w.sql(`insert into appr.documents (id, type, step, line, system_code, req, key, area, model_ver, why, snapshot_id, snapshot_hash)
      values ($1, 'model', 'da', array['da','biz','final'], 'HR', 'mod', $2, $3, 1, '확정 신청', $4, $5)`, [docId, `model:${areaId}`, areaId, s!.id, r.hash]);
    await w.sql(`insert into appr.doc_history (doc_id, step, act, who) values ($1, 'da', 'submit', 'mod')`, [docId]);
    if (o.notify !== false) await notify(areaId, 'review', 'review', 1, docId);
    return { docId, snapshotId: s!.id, body };
  }

  beforeAll(async () => {
    w = await startWorld();
    secretFile = path.join(mkdtempSync(path.join(tmpdir(), 'collab-602c-')), 'secret');
    writeFileSync(secretFile, `${SECRET}\n`);
    // 결재선 사람: da1(DA · HR 담당) · biz2(업무 담당 · 할당 없음). bizin은 시험 영역마다 할당한다
    for (const [id, roles] of [['da1', ['da']], ['biz2', ['biz']]] as const) {
      await addUser(w.pg.db, { id, roles: [...roles] });
      await w.sql(`insert into iam.user_systems (user_id, system_code) values ($1, 'HR')`, [id]);
      w.tok[id] = await w.newSession(id);
    }
    srv = await start();
  }, 180_000);

  afterAll(async () => {
    for (const c of clients) c.destroy();
    for (const s of servers) await s.shutdown().catch(() => undefined);
    await w?.stop();
  }, 60_000);

  it('[ARCH-13.1] 3명이 쓰는 중 고정 — 응답 순번 = DB 최대 순번 · 응답 뒤 쓰기는 모두 frozen 거부(DB 행 0) · ACK 받은 편집은 모두 해시에 포함 · 해시 = DB 재구성', async () => {
    const area = await w.newArea('HR', '고정-동시');
    const cs = await Promise.all(['mod', 'mod2', 'mod3'].map((u) => open(u, area)));
    // 첫 동기화 응답의 ACK(연결마다 1)를 받은 뒤에 기준을 잡는다 — 늦게 온 첫 ACK를 쓰기의 ACK로 세지 않게(F-1180)
    await Promise.all(cs.map((c) => waitFor(() => c.acked === 1, 10_000, '첫 동기화 ACK')));
    const base = cs.map((c) => c.acked);
    const sent = [0, 0, 0];
    let stop = false;
    const writers = cs.map(async (c, i) => {
      while (!stop) {
        addEntity(c.doc, { id: `w${i}-${sent[i]}`, name: `쓰기 ${i}-${sent[i]}`, phys: `W${i}_${sent[i]}` });
        sent[i]!++;
        await new Promise((r) => setTimeout(r, 4));
      }
    });
    await waitFor(() => cs.every((c, i) => c.acked - base[i]! >= 5), 10_000, '쓰기 시작');
    const r = await freeze(area, 'K-CONC');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    await new Promise((res) => setTimeout(res, 150)); // 응답 뒤에도 계속 쓴다
    stop = true;
    await Promise.all(writers);
    await waitFor(() => cs.every((c, i) => c.acked - base[i]! + c.of('reject').length === sent[i]), 10_000, '모든 쓰기에 ACK 또는 거부');
    expect(await maxSeq(area)).toBe(r.seq);
    const rejects = cs.flatMap((c) => c.of('reject'));
    expect(rejects.length).toBeGreaterThan(0); // 응답 뒤 전송량 하한(F-131)
    expect(rejects.every((x) => x.reason === 'frozen')).toBe(true);
    expect(cs.every((c) => c.of('state').at(-1)?.frozen === true)).toBe(true);
    const at = await docAt(area, r.seq);
    expect(snapshotHash(toSnapshot(at))).toBe(r.hash);
    const ids = new Set(liveItems(at).entities.map((e) => e.id));
    cs.forEach((c, i) => {
      const acked = c.acked - base[i]!;
      for (let k = 0; k < sent[i]!; k++) expect(ids.has(`w${i}-${k}`)).toBe(k < acked);
    });
    const [cp] = await w.sql<{ seq: string; label: string; by: string }>(`select seq, label, by from model.ydoc_checkpoints where area_id = $1 and kind = 'submit'`, [area]);
    expect(cp).toMatchObject({ seq: String(r.seq), label: 'K-CONC', by: 'mod' });
    console.info(`[602c 동시성] 클라이언트 3 · 보낸 쓰기 ${sent.reduce((a, b) => a + b, 0)} · 고정 순번 ${r.seq} · 거부 ${rejects.length} · ACK 손실 0`);
  });

  it('[D-040][ARCH-13.1] 같은 key 두 번 = 같은 답 · 다른 key = frozen_other_key · review 버전 = not_edit · 없는 영역 = not_found · 형식 400 · 비밀 401', async () => {
    const area = await w.newArea('HR', '고정-멱등');
    const a = await freeze(area, 'K-A');
    expect(await freeze(area, 'K-A')).toEqual(a);
    expect(await freeze(area, 'K-B')).toEqual({ ok: false, reason: 'frozen_other_key' });
    expect(await freeze(w.areas.review, 'K-A')).toEqual({ ok: false, reason: 'not_edit' });
    expect(await freeze('00000000-0000-4000-8000-00000000dead', 'K-A')).toEqual({ ok: false, reason: 'not_found' });
    expect((await rpc('freeze', { areaId: area, ver: 1, key: '', by: 'mod' })).status).toBe(400);
    expect((await rpc('freeze', { areaId: area, ver: 1, key: 'K-A', by: 'mod' }, { secret: 'wrong' })).status).toBe(401);
    expect(await unfreeze(area, 'K-B')).toEqual({ ok: false, reason: 'key_mismatch' });
    expect(await unfreeze(area, 'K-A')).toMatchObject({ ok: true });
  });

  it('[F-105][D-040] 해제 → 쓰기 재개 · 고정 중 거부된 편집은 서버가 자동 반영하지 않음 · 재접속 뒤 고정 순번 · 해시 그대로', async () => {
    const area = await w.newArea('HR', '고정-해제');
    const c1 = await open('mod', area);
    addEntity(c1.doc, { id: 'before', name: '고정 전', phys: 'BEFORE' });
    await waitFor(() => c1.lastAckSeq >= 1, 5000, '고정 전 ACK');
    const r = await freeze(area, 'K-R');
    if (!r.ok) throw new Error('고정 실패');
    addEntity(c1.doc, { id: 'lost', name: '고정 중', phys: 'LOST' });
    await waitFor(() => c1.of('reject').some((x) => x.reason === 'frozen'), 5000, 'frozen 거부');
    // 클라이언트(406)는 거부된 편집을 복구 사본으로 옮기고 서버 상태로 다시 받는다 — 여기서는 연결을 버리고 새 문서로 다시 붙는다
    c1.destroy();
    expect(await unfreeze(area, 'K-R')).toMatchObject({ ok: true, seq: r.seq });
    const c2 = await open('mod', area);
    expect(c2.of('state').at(-1)).toMatchObject({ state: 'edit', readOnly: false, frozen: false });
    await new Promise((res) => setTimeout(res, 200));
    expect(liveItems(await docAt(area, await maxSeq(area))).entities.map((e) => e.id)).toEqual(['before']);
    addEntity(c2.doc, { id: 'after', name: '해제 뒤', phys: 'AFTER' });
    await waitFor(() => c2.of('ack').some((a) => a.seq > r.seq), 5000, '해제 뒤 ACK');
    // 고정 순번 · 해시(submit 체크포인트 · DB 재구성)는 그대로
    const [cp] = await w.sql<{ seq: string }>(`select seq from model.ydoc_checkpoints where area_id = $1 and kind = 'submit' and label = 'K-R'`, [area]);
    expect(Number(cp!.seq)).toBe(r.seq);
    expect(snapshotHash(toSnapshot(await docAt(area, r.seq)))).toBe(r.hash);
  });

  it('[ARCH-13.1] 고정 중 collab 재시작(DB 칸 있음) — 다시 띄운 뒤에도 쓰기 frozen 거부 · 같은 key 고정은 DB 값 그대로(멱등)', async () => {
    const area = await w.newArea('HR', '고정-재시작');
    const s1 = await start();
    const c = await open('mod', area, { s: s1 });
    addEntity(c.doc, { id: 'x1', name: '하나', phys: 'X1' });
    await waitFor(() => c.lastAckSeq >= 1, 5000, 'ACK');
    const r = await freeze(area, 'K-RS', s1);
    if (!r.ok) throw new Error('고정 실패');
    await writeFreezeCols(area, r, 'K-RS');
    c.destroy();
    await s1.shutdown();
    const s2 = await start();
    const c2 = await open('mod2', area, { s: s2 });
    expect(c2.of('state').at(-1)).toMatchObject({ state: 'edit', readOnly: true, frozen: true });
    addEntity(c2.doc, { id: 'x2', name: '둘', phys: 'X2' });
    await waitFor(() => c2.of('reject').some((x) => x.reason === 'frozen'), 5000, '재시작 뒤 frozen 거부');
    expect(await maxSeq(area)).toBe(r.seq);
    expect(await freeze(area, 'K-RS', s2)).toEqual(r);
    expect(await freeze(area, 'K-OTHER', s2)).toEqual({ ok: false, reason: 'frozen_other_key' });
  });

  it('[D-040] API가 칸을 안 쓰면 메모리 고정 수명 뒤 스스로 풀림 · 그사이 같은 key 칸이 생기면 DB를 따름', async () => {
    const s = await start({ COLLAB_FREEZE_MEMORY_TTL_MS: '400' });
    const area = await w.newArea('HR', '고정-수명');
    const c = await open('mod', area, { s });
    const r = await freeze(area, 'K-TTL', s);
    expect(r.ok).toBe(true);
    await waitFor(() => c.of('state').at(-1)?.frozen === true, 3000, '고정 알림');
    await waitFor(() => c.of('state').at(-1)?.frozen === false, 5000, '수명 뒤 해제');
    addEntity(c.doc, { id: 'ok', name: '다시 씀', phys: 'OK' });
    await waitFor(() => c.lastAckSeq >= 1, 5000, '해제 뒤 ACK');
    // 두 번째: 수명 안에 칸을 쓴다 → 수명이 지나도 고정 유지
    const r2 = await freeze(area, 'K-TTL2', s);
    if (!r2.ok) throw new Error('고정 실패');
    await writeFreezeCols(area, r2, 'K-TTL2');
    await new Promise((res) => setTimeout(res, 700));
    expect(c.of('state').at(-1)?.frozen).toBe(true);
    expect(s.ctls.get(docName(area, 1))?.frozen).toMatchObject({ key: 'K-TTL2', source: 'db' });
  });

  it('[D-040] DB 만료 행 정리 — 조건부 UPDATE · 감사 ‘고정 만료 해제’ 1행 · NOTIFY expired로 열린 문서 해제 · 두 collab 동시 정리 1회', async () => {
    const area = await w.newArea('HR', '고정-만료');
    const sB = await start();
    const c = await open('mod', area);
    const r = await freeze(area, 'K-EXP');
    if (!r.ok) throw new Error('고정 실패');
    await writeFreezeCols(area, r, 'K-EXP'); // API가 칸을 씀 → 알림으로 DB 고정(source db)
    await waitFor(() => srv.ctls.get(docName(area, 1))?.frozen?.source === 'db', 5000, 'DB 고정 받아들임');
    // API가 커밋하지 못한 채 시간이 지남(만료 시각을 과거로)
    await w.sql(`update model.model_versions set frozen_at = now() - interval '20 minutes', freeze_expires_at = now() - interval '10 minutes' where area_id = $1 and ver = 1`, [area]);
    const [a, b] = await Promise.all([srv.freeze.sweep(), sB.freeze.sweep()]);
    expect(a + b).toBe(1);
    const [v] = await w.sql<{ freeze_key: string | null }>(`select freeze_key from model.model_versions where area_id = $1 and ver = 1`, [area]);
    expect(v!.freeze_key).toBeNull();
    const audits = await w.sql<{ act: string; actor_id: string | null }>(`select * from audit.events where act = '고정 만료 해제' and target = $1`, [`${area}:1`]);
    expect(audits).toHaveLength(1);
    // NOTIFY expired → 다시 읽기 → 고정 해제 · 쓰기 재개
    await waitFor(() => c.of('state').at(-1)?.frozen === false, 5000, '만료 해제 알림');
    addEntity(c.doc, { id: 'after-exp', name: '만료 뒤', phys: 'AFTER_EXP' });
    await waitFor(() => c.of('ack').some((x) => x.seq > r.seq), 5000, '만료 뒤 ACK');
  });

  it('[D-040] DB 칸으로 고정된 문서는 만료 정리 NOTIFY로 풀린다(메모리 붙들기 없음)', async () => {
    const area = await w.newArea('HR', '고정-만료2');
    await w.sql(`update model.model_versions set frozen_seq = 0, frozen_hash = $2, frozen_at = now() - interval '1 minute', frozen_by = 'mod', freeze_key = 'K-DB',
      freeze_expires_at = now() + interval '10 minutes' where area_id = $1 and ver = 1`, [area, 'b'.repeat(64)]);
    const c = await open('mod', area);
    expect(c.of('state').at(-1)).toMatchObject({ frozen: true });
    await w.sql(`update model.model_versions set frozen_at = now() - interval '20 minutes', freeze_expires_at = now() - interval '1 second' where area_id = $1 and ver = 1`, [area]);
    expect(await srv.freeze.sweep()).toBe(1);
    await waitFor(() => c.of('state').at(-1)?.frozen === false, 5000, '만료 해제 알림');
    addEntity(c.doc, { id: 'e', name: '만료 뒤', phys: 'E' });
    await waitFor(() => c.lastAckSeq >= 1, 5000, '만료 뒤 ACK');
  });

  it('[ARCH-13.2][RP-R02] NOTIFY review — 결재선 아닌 연결은 review-hidden으로 닫힘 · 신청자 · 결재선은 readOnly · 새 접속도 판정 · 반려(edit) → 쓰기 재개', async () => {
    const area = await w.newArea('HR', '결재-열람');
    await w.sql(`insert into iam.user_areas (user_id, area_id, by) values ('bizin', $1, 'admin')`, [area]);
    const req = await open('mod', area), da = await open('da1', area), biz = await open('bizin', area), biz2 = await open('biz2', area), view = await open('viewer', area);
    addEntity(req.doc, { id: 'm1', name: '사원', phys: 'EMP' });
    await waitFor(() => req.lastAckSeq >= 1, 5000, 'ACK');
    const r = await freeze(area, 'K-REV');
    if (!r.ok) throw new Error('고정 실패');
    await writeFreezeCols(area, r, 'K-REV');
    const { docId } = await commitReview(area, r);
    await waitFor(() => biz2.closeReasons.includes('review-hidden') && view.closeReasons.includes('review-hidden'), 5000, '열람 범위 밖 닫힘');
    for (const c of [req, da, biz]) {
      await waitFor(() => c.of('state').at(-1)?.state === 'review', 5000, 'review 알림');
      expect(c.of('state').at(-1)).toMatchObject({ state: 'review', readOnly: true, frozen: false });
      expect(c.closeReasons.filter((x) => x !== '')).toEqual([]);
    }
    addEntity(req.doc, { id: 'm2', name: '결재 중', phys: 'NOPE' });
    await waitFor(() => req.of('reject').some((x) => x.reason === 'read-only'), 5000, 'review 중 거부');
    const late = await TestClient.tryOpen({ url: srv.url, name: docName(area, 1), cookie: w.tok.biz2 });
    clients.push(late.client);
    expect(late.denied).toBe('review-hidden');
    // 순서 뒤바뀜: DB는 review인데 늦은 'edit' 알림 — DB를 따라 그대로 review
    await notify(area, 'edit', 'edit', 1, docId);
    await new Promise((res) => setTimeout(res, 300));
    expect(req.of('state').at(-1)?.state).toBe('review');
    // 반려 → edit · 쓰기 재개(권한대로 — 신청자 쓰기, DA는 조회 전용)
    await w.sql(`update model.model_versions set state = 'edit', snapshot_id = null where area_id = $1 and ver = 1`, [area]);
    await w.sql(`update appr.documents set step = 'rejected', done_at = now() where id = $1`, [docId]);
    await notify(area, 'edit', 'edit', 1, docId);
    await waitFor(() => req.of('state').at(-1)?.state === 'edit', 5000, 'edit 알림');
    expect(req.of('state').at(-1)).toMatchObject({ readOnly: false, frozen: false });
    expect(da.of('state').at(-1)).toMatchObject({ state: 'edit', readOnly: true });
    const again = await open('mod', area);
    addEntity(again.doc, { id: 'm3', name: '반려 뒤', phys: 'AFTER_REJ' });
    await waitFor(() => again.of('ack').some((a) => a.seq > r.seq), 5000, '반려 뒤 ACK');
  });

  it('[ARCH-13.2] 알림 유실 뒤 LISTEN 다시 붙기 → 적재된 문서마다 DB 상태로 수렴 · /healthz stateListener', async () => {
    const area = await w.newArea('HR', '알림-유실');
    const c = await open('mod', area);
    const r = await freeze(area, 'K-LOST');
    if (!r.ok) throw new Error('고정 실패');
    await writeFreezeCols(area, r, 'K-LOST');
    // 커밋하되 NOTIFY는 보내지 않는다(유실) — 결재 문서 없이 review(아무도 못 봄)로 두지 않게 문서까지 만든다
    const body = toSnapshot(await docAt(area, r.seq));
    const [s] = await w.sql<{ id: string }>(`insert into model.snapshots (area_id, ver, hash, body, seq, by, check_ver) values ($1, 1, $2, $3, $4, 'mod', $5) returning id`,
      [area, r.hash, JSON.stringify(body), r.seq, defaultCheckPolicy().ver]);
    await w.sql(`update model.model_versions set state = 'review', snapshot_id = $2, frozen_seq = null, frozen_hash = null, frozen_at = null, frozen_by = null, freeze_key = null, freeze_expires_at = null
      where area_id = $1 and ver = 1`, [area, s!.id]);
    await w.sql(`insert into appr.documents (id, type, step, line, system_code, req, key, area, model_ver, why, snapshot_id, snapshot_hash)
      values ('M-LOST', 'model', 'da', array['da','final'], 'HR', 'mod', $1, $2, 1, '확정 신청', $3, $4)`, [`model:${area}`, area, s!.id, r.hash]);
    await new Promise((res) => setTimeout(res, 200));
    expect(c.of('state').at(-1)?.state).toBe('edit');
    srv.stateListener.drop();
    expect((await srv.health()).stateListener).toBe(false);
    await waitFor(() => c.of('state').at(-1)?.state === 'review', 8000, '다시 붙은 뒤 review');
    expect(c.of('state').at(-1)).toMatchObject({ readOnly: true });
    await waitFor(() => srv.stateListener.alive, 5000, 'LISTEN 다시 붙음');
    expect((await srv.health())).toMatchObject({ ok: true, stateListener: true, rpc: true });
  });

  it('[ARCH-13.2][ARCH-13.1] 확정(confirmed) → 조회 범위 안 모두 readOnly · 다음 작업 버전(ver 2)은 직전 확정본 본문으로 시작', async () => {
    const area = await w.newArea('HR', '확정-다음');
    const c = await open('mod', area);
    addEntity(c.doc, { id: 'k1', name: '부서', phys: 'DEPT', attrs: [{ id: 'k1a', name: '부서코드', pk: true }] });
    await waitFor(() => c.lastAckSeq >= 1, 5000, 'ACK');
    const r = await freeze(area, 'K-CF');
    if (!r.ok) throw new Error('고정 실패');
    await writeFreezeCols(area, r, 'K-CF');
    const { docId, body } = await commitReview(area, r);
    await waitFor(() => c.of('state').at(-1)?.state === 'review', 5000, 'review');
    // 605 confirm 흉내 — confirmed + ver 2(edit · base_ver 1) + NOTIFY confirmed
    await w.sql(`update model.model_versions set state = 'confirmed' where area_id = $1 and ver = 1`, [area]);
    await w.sql(`insert into model.model_versions (area_id, ver, state, base_ver) values ($1, 2, 'edit', 1)`, [area]);
    await w.sql(`update appr.documents set step = 'done', done_at = now() where id = $1`, [docId]);
    await notify(area, 'confirmed', 'confirmed', 1, docId);
    await waitFor(() => c.of('state').at(-1)?.state === 'confirmed', 5000, 'confirmed');
    expect(c.of('state').at(-1)).toMatchObject({ readOnly: true });
    const v = await open('viewer', area);
    expect(v.of('state').at(-1)).toMatchObject({ state: 'confirmed', readOnly: true });
    const n = await open('mod', area, { ver: 2 });
    expect(n.of('state').at(-1)).toMatchObject({ state: 'edit', readOnly: false });
    expect(liveItems(n.doc).entities.map((e) => e.id)).toEqual(body.entities.map((e) => e.id));
    expect(snapshotHash(toSnapshot(n.doc))).toBe(r.hash); // 직전 확정본과 같은 내용(TP2602c-03)
    expect(n.doc.getMap('meta').get('ver')).toBe(2);
  });

  it('[ARCH-13.1] 묶음과 고정 — 고정 중 묶음 적용 = 423 locked(행 0) · 묶음 중 고정 = 묶음이 끝난 뒤(고정 순번에 묶음 포함)', async () => {
    const s = await startCollab(w.cfg(env({ COLLAB_BATCH_TIMEOUT_MS: '5000' })), () => undefined, { kinds: [testKind] });
    servers.push(s);
    const area = await w.newArea('HR', '고정-묶음');
    const rev = Number((await w.sql<{ sess_rev: string }>(`select sess_rev from iam.users where id = 'mod'`))[0]!.sess_rev);
    const bulk = (): BatchRequest => ({
      ...fixture, kind: 'bulk', requestKey: `bulk:${randomUUID()}`, baseSeq: 0, expect: { importBatchId: null, importBatchRev: null },
      actor: { id: 'mod', name: 'mod', sessRev: rev }, audit: { act: '시험 묶음', kind: 'work', target: 't', why: 'w', sysCode: 'HR' }, payload: { label: 'l', basis: { srcSeq: 0, dictGen: 1, typeGen: 1, policyGen: 1, rulesVer: 2 }, items: [] },
    } as BatchRequest);
    const post = async () => {
      const res = await fetch(`${s.rpcUrl}${batchPath(COLLAB_RPC_PREFIX, area, 1)}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-neodb-rpc-secret': SECRET }, body: JSON.stringify(bulk()) });
      return { status: res.status, body: await res.json() as Record<string, unknown> };
    };
    const r = await freeze(area, 'K-B', s);
    if (!r.ok) throw new Error('고정 실패');
    const locked = await post();
    expect(locked).toMatchObject({ status: 423, body: { code: 'locked' } });
    expect(await maxSeq(area)).toBe(r.seq);
    expect(await unfreeze(area, 'K-B', 'cancelled', s)).toMatchObject({ ok: true });
    // 묶음 중 고정: 업무 단계에서 기다리는 묶음 → 그사이 고정 요청 → 묶음이 커밋 · 반영된 뒤 고정(순번 = 묶음 순번)
    testSlow = true;
    const pending = post();
    await new Promise((res) => setTimeout(res, 300));
    const r2 = await freeze(area, 'K-B2', s);
    testSlow = false;
    const done = await pending;
    expect(done.status).toBe(200);
    expect(r2).toMatchObject({ ok: true, seq: done.body.seqTo });
  });

  it('[ARCH-13.2][TP2602c-01] review 알림이 늦어도(유실) 새 접속은 초기 동기화 전에 DB 상태 · 열람 권한으로 판정 — 범위 밖 거부 · 신청자 readOnly · 열린 연결도 review로', async () => {
    const area = await w.newArea('HR', '알림-지연');
    const old = await open('mod', area);
    const r = await freeze(area, 'K-LATE');
    if (!r.ok) throw new Error('고정 실패');
    await writeFreezeCols(area, r, 'K-LATE');
    // 커밋하되 NOTIFY는 아직 안 옴(지연) — 메모리는 edit
    const body = submissionOf(toSnapshot(await docAt(area, r.seq)));
    const [s] = await w.sql<{ id: string }>(`insert into model.snapshots (area_id, ver, hash, body, seq, by, check_ver) values ($1, 1, $2, $3, $4, 'mod', $5) returning id`,
      [area, r.hash, JSON.stringify(body), r.seq, defaultCheckPolicy().ver]);
    await w.sql(`update model.model_versions set state = 'review', snapshot_id = $2, frozen_seq = null, frozen_hash = null, frozen_at = null, frozen_by = null, freeze_key = null, freeze_expires_at = null
      where area_id = $1 and ver = 1`, [area, s!.id]);
    await w.sql(`insert into appr.documents (id, type, step, line, system_code, req, key, area, model_ver, why, snapshot_id, snapshot_hash)
      values ('M-LATE', 'model', 'da', array['da','final'], 'HR', 'mod', $1, $2, 1, '확정 신청', $3, $4)`, [`model:${area}`, area, s!.id, r.hash]);
    expect(srv.ctls.get(docName(area, 1))?.state).toBe('edit');
    const hidden = await TestClient.tryOpen({ url: srv.url, name: docName(area, 1), cookie: w.tok.biz2 });
    clients.push(hidden.client);
    expect(hidden.denied).toBe('review-hidden');
    expect(hidden.client.doc.getMap('entities').size).toBe(0); // 초기 동기화 없음
    const req = await open('mod', area);
    expect(req.of('state').at(-1)).toMatchObject({ state: 'review', readOnly: true });
    await waitFor(() => old.of('state').at(-1)?.state === 'review', 5000, '열린 연결도 review');
  });

  it('[ARCH-13.2][TP2602c-02] 열람 판정을 풀 크기보다 많이 동시에 — 멈추지 않는다(정책도 같은 연결 · 같은 읽기 트랜잭션)', async () => {
    const all = Promise.all(Array.from({ length: 16 }, () => srv.freeze.canSee(w.areas.review, 1, 'mod')));
    const r = await Promise.race([all, new Promise<'timeout'>((res) => setTimeout(() => res('timeout'), 8_000))]);
    expect(r).toEqual(Array.from({ length: 16 }, () => true));
  });

  it('[D-040][TP2602c-05] 만료 정리와 재동기화 경합 — 다른 collab의 정리가 커밋되기 전에는 쓰기를 열지 않고, 커밋된 뒤에만 연다', async () => {
    const area = await w.newArea('HR', '만료-경합');
    await w.sql(`update model.model_versions set frozen_seq = 0, frozen_hash = $2, frozen_at = now() - interval '1 minute', frozen_by = 'mod', freeze_key = 'K-RACE',
      freeze_expires_at = now() + interval '10 minutes' where area_id = $1 and ver = 1`, [area, 'c'.repeat(64)]);
    const c = await open('mod', area);
    expect(c.of('state').at(-1)).toMatchObject({ frozen: true });
    await w.sql(`update model.model_versions set frozen_at = now() - interval '20 minutes', freeze_expires_at = now() - interval '1 second' where area_id = $1 and ver = 1`, [area]);
    // 다른 collab의 조건부 정리가 행을 잡고 아직 커밋 전
    const other = await w.pg.owner.pool.connect();
    await other.query('begin');
    await other.query(`update model.model_versions set frozen_seq = null, frozen_hash = null, frozen_at = null, frozen_by = null, freeze_key = null, freeze_expires_at = null
      where area_id = $1 and ver = 1 and freeze_key = 'K-RACE' and freeze_expires_at < now()`, [area]);
    const resync = srv.freeze.resync(docName(area, 1));
    await new Promise((res) => setTimeout(res, 300));
    addEntity(c.doc, { id: 'race', name: '경합 중', phys: 'RACE' });
    await waitFor(() => c.of('reject').some((x) => x.reason === 'frozen'), 5000, '커밋 전 frozen 거부');
    expect(await maxSeq(area)).toBe(0);
    await other.query('commit');
    other.release();
    await resync;
    await waitFor(() => c.of('state').at(-1)?.frozen === false, 5000, '커밋 뒤 해제');
  });

  it('[ARCH-13.2][TP2602c-R1-01] 새 접속 재판정이 기다린 resync 중에 review로 바뀜 — 최신 상태로 다시 판정(범위 밖 거부 · 동기화 없음)', async () => {
    const area = await w.newArea('HR', '재판정-경합');
    const old = await open('mod', area);
    addEntity(old.doc, { id: 'secret', name: '결재 대상', phys: 'SECRET' });
    await waitFor(() => old.lastAckSeq >= 1, 5000, 'ACK');
    const r = await freeze(area, 'K-R101');
    if (!r.ok) throw new Error('고정 실패');
    await writeFreezeCols(area, r, 'K-R101', 600, { notify: false }); // 메모리(source memory)와 DB(칸 있음)가 달라 재판정이 resync를 기다린다
    const store = srv.store as unknown as { readVersion(a: string, v: number): Promise<unknown> };
    const orig = store.readVersion.bind(srv.store);
    let armed = true;
    store.readVersion = async (a: string, v: number) => {
      const row = await orig(a, v);
      if (armed && a === area) { armed = false; await commitReview(area, r, { notify: false }); } // 재판정이 edit 행을 읽은 직후 review로
      return row;
    };
    try {
      const late = await TestClient.tryOpen({ url: srv.url, name: docName(area, 1), cookie: w.tok.biz2 });
      clients.push(late.client);
      expect(armed).toBe(false);
      expect(late.denied).toBe('review-hidden');
      expect(late.client.doc.getMap('entities').has('secret')).toBe(false);
    } finally {
      store.readVersion = orig;
    }
  });

  it('[ARCH-13.2][TP2602c-R1-02] 세션 조회를 기다리는 동안 review로 바뀌어 닫힌 연결 — 그 뒤 동기화 읽기(SyncStep1)를 처리하지 않는다', async () => {
    const s = await start({ COLLAB_SESSION_CHECK_MS: '1' });
    const area = await w.newArea('HR', '세션조회-경합');
    const mod = await open('mod', area, { s });
    const viewer = await open('biz2', area, { s });
    expect(viewer.of('state').at(-1)).toMatchObject({ state: 'edit' });
    const r = await freeze(area, 'K-R102', s);
    if (!r.ok) throw new Error('고정 실패');
    await writeFreezeCols(area, r, 'K-R102');
    const ctl = s.ctls.get(docName(area, 1))!;
    await waitFor(() => ctl.frozen?.source === 'db', 5000, 'DB 고정');
    const st = s.store as unknown as { liveSessions(ids: readonly string[]): Promise<Set<string>> };
    const orig = st.liveSessions.bind(s.store);
    const sid = createHash('sha256').update(w.tok.biz2!).digest('hex');
    let armed = true, hit = false;
    st.liveSessions = async (ids: readonly string[]) => {
      if (armed && ids.length === 1 && ids[0] === sid) {
        armed = false;
        hit = true;
        await commitReview(area, r); // 세션 조회가 끝나기 전에 review 전환(NOTIFY) → biz2 닫힘
        await waitFor(() => viewer.closeReasons.includes('review-hidden'), 5000, 'biz2 닫힘');
      }
      return orig(ids);
    };
    try {
      for (let i = 0; i < 50 && !hit; i++) { viewer.provider.forceSync(); await new Promise((res) => setTimeout(res, 20)); }
      expect(hit).toBe(true);
      await waitFor(() => (ctl.stats.rejected['review-hidden'] ?? 0) >= 1, 5000, '닫힌 연결의 동기화 읽기 거부');
      expect(mod.closeReasons.filter((x) => x !== '')).toEqual([]);
    } finally {
      st.liveSessions = orig;
    }
  });

  /**
   * 그 연결의 Hocuspocus beforeSync 콜백을 감싼다 — 서버 훅(admit 포함)이 끝난 직후 · readSyncStep1 직전에 after를 부른다(TP2602c-R2-01 가로채기).
   * Hocuspocus는 연결을 만든 뒤 콜백을 대입하므로 대입을 가로챈다. 문서의 addConnection(서버가 감싼 것 포함) 위에 한 겹 더 씌운다.
   */
  function afterBeforeSync(s: CollabServer, name: string, who: string, after: (type: number) => Promise<void> | void): void {
    const doc = s.ctls.get(name)!.document as unknown as { addConnection(c: unknown): unknown };
    const add = doc.addConnection.bind(doc);
    doc.addConnection = (conn: unknown) => {
      const r = add(conn);
      const c = conn as { context: { userId?: string }; callbacks: Record<string, unknown> };
      if (c.context.userId === who) {
        let inner = c.callbacks.beforeSync as (cn: unknown, p: { type: number }) => Promise<void>;
        Object.defineProperty(c.callbacks, 'beforeSync', {
          configurable: true,
          get: () => async (cn: unknown, p: { type: number }) => { await inner(cn, p); await after(p.type); },
          set: (fn: typeof inner) => { inner = fn; },
        });
      }
      return r;
    };
  }

  it('[ARCH-13.2][TP2602c-R2-01] 마지막 확인(beforeSync) 뒤 · SyncStep1 응답 전에 review로 바뀜 — 범위 밖 연결로 문서 내용이 한 바이트도 나가지 않고 review-hidden으로 닫힌다', async () => {
    const area = await w.newArea('HR', '전송-경합');
    const name = docName(area, 1);
    const mod = await open('mod', area);
    addEntity(mod.doc, { id: 'secret', name: '결재 대상', phys: 'SECRET' });
    await waitFor(() => mod.lastAckSeq >= 1, 5000, 'ACK');
    const r = await freeze(area, 'K-R201');
    if (!r.ok) throw new Error('고정 실패');
    await writeFreezeCols(area, r, 'K-R201');
    const ctl = srv.ctls.get(name)!;
    await waitFor(() => ctl.frozen?.source === 'db', 5000, 'DB 고정');
    const before = ctl.stats.rejected['review-hidden'] ?? 0;
    let armed = true;
    afterBeforeSync(srv, name, 'biz2', async (type) => {
      if (!armed || type !== 0) return; // SyncStep1(읽기)만
      armed = false;
      await commitReview(area, r, { notify: false }); // API 커밋(알림은 아직)
      // review 전환이 바로 이 틈에 시작된다 — 첫 동기 구간(읽기 문 닫기)까지 여기서 돈다. 판정은 그 뒤 비동기로 이어진다
      void (srv.freeze as unknown as { toReview(c: unknown, today: string): Promise<void> }).toReview(ctl, todayOf(Date.now()));
    });
    const late = await TestClient.tryOpen({ url: srv.url, name, cookie: w.tok.biz2 });
    clients.push(late.client);
    expect(armed).toBe(false);
    expect(late.client.doc.getMap('entities').has('secret')).toBe(false);
    expect(late.client.doc.getMap('entities').size).toBe(0); // 한 바이트도 — 받은 문서가 비어 있다
    expect(late.denied).toBe('review-hidden');
    await waitFor(() => (ctl.stats.rejected['review-hidden'] ?? 0) > before, 5000, '보내지 않은 응답을 거부로 셈');
    // 신청자(mod)는 남아 review · readOnly
    await waitFor(() => mod.of('state').at(-1)?.state === 'review', 5000, '신청자 review');
    expect(mod.closeReasons.filter((x) => x !== '')).toEqual([]);
  });

  it('[F-108] 고정 중 회수 — 회수된 그 세션의 연결만 닫힘을 기다린다(누적 수에 기대지 않음) · 다른 연결은 고정 그대로', async () => {
    const area = await w.newArea('HR', '고정-회수');
    const tok = await w.newSession('mod3');
    const victim = await TestClient.open({ url: srv.url, name: docName(area, 1), cookie: tok });
    clients.push(victim);
    const other = await open('mod', area);
    const r = await freeze(area, 'K-REVOKE');
    expect(r.ok).toBe(true);
    await w.sql(`update iam.users set sess_rev = sess_rev + 1 where id = 'mod3'`);
    await w.sql(`select pg_notify('iam_sess_rev', $1)`, [JSON.stringify({ userId: 'mod3', rev: 0 })]);
    await waitFor(() => victim.closeReasons.includes('session-revoked'), 5000, '그 세션 연결 닫힘');
    expect(other.closeReasons.filter((x) => x !== '')).toEqual([]);
    expect(other.of('state').at(-1)?.frozen).toBe(true);
  });

  it('[ARCH-13.1] 비밀 파일 없음 → 내부 RPC를 띄우지 않고 /healthz에 rpc:false(편집 연결은 그대로)', async () => {
    const s = await startCollab(w.cfg({ COLLAB_RPC_SECRET_FILE: path.join(tmpdir(), 'no-such-collab-secret') }), () => undefined);
    servers.push(s);
    expect(s.rpc).toBeNull();
    expect(s.rpcUrl).toBeNull();
    const h = await fetch(`http://127.0.0.1:${s.port}/healthz`);
    expect(await h.json()).toMatchObject({ rpc: false });
    const c = await TestClient.open({ url: s.url, name: docName(await w.newArea('HR', '비밀-없음'), 1), cookie: w.tok.mod });
    clients.push(c);
    expect(c.of('state').at(-1)).toMatchObject({ readOnly: false });
  });
});
