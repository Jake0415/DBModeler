// T-P2-503c 통합 — 종류 bulk(표준 맞추기 적용)를 실제 collab 서버(포트 0) + 내부 RPC + @hocuspocus/provider + Testcontainers Postgres(0000 ~ 마지막 마이그레이션)로.
// 적용(before_bulk · change_batches bulk + request_key · 감사 after applied · review · 알림 · 접속자 문서) · 동료 편집 보호(필드 단위 — 이름 바뀜 = review changed,
// 설명만 = 적용, 지움 = gone) · 멱등 재응답 · 세대 · 규칙 판 stale · 공통 재검사(revoked · forbidden · locked · confirmed) · before_bulk 시점으로 되돌리기 ·
// FK 부모 속성 타입 · 길이 바꿈(쓰기 검증) · 적용 0건.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { COLLAB_RPC_PREFIX, JUDGE_RULES_VER, alignWatch, defaultCheckPolicy, type StdAlignAction, type StdAlignItemKind, type StdAlignValues } from '@neodb/domain';
import {
  SCHEMA_VER, addEntity, addRelation, attrsOf, batchPath, canonicalize, createDoc, docName, toSnapshot,
  type BatchRequest, type BulkAlignItem, type BulkAlignPayload,
} from '@neodb/model-doc';
import { alignItemNow, checkpointRestoreRequestKey } from '@neodb/rules';
import { modelOfSnapshot } from '../../src/batch/kinds/bulk.js';
import { startCollab, type CollabServer } from '../../src/server.js';
import { TestClient, waitFor } from './client.js';
import { startWorld, type World } from './setup.js';

const SECRET = 'bulk-503c-secret';
const sha = (s: string) => s.padEnd(64, '0').slice(0, 64);

describe('통합: 표준 맞추기 적용 묶음 bulk(T-P2-503c)', () => {
  let w: World;
  let srv: CollabServer;
  let secretFile: string;
  const clients: TestClient[] = [];
  const open = async (who: string, areaId: string) => { const c = await TestClient.open({ url: srv.url, name: docName(areaId, 1), cookie: w.tok[who] }); clients.push(c); return c; };
  const sessRev = async (who: string) => Number((await w.sql<{ sess_rev: string }>(`select sess_rev from iam.users where id = $1`, [who]))[0]!.sess_rev);
  const count = async (t: string, where: string, p: unknown[]) => Number((await w.sql<{ n: string }>(`select count(*) as n from ${t} where ${where}`, p))[0]!.n);
  const lastSeq = async (areaId: string) => Number((await w.sql<{ s: string | null }>(`select max(seq) as s from model.ydoc_updates where area_id = $1 and ver = 1`, [areaId]))[0]!.s ?? 0);
  const gens = async () => Object.fromEntries((await w.sql<{ kind: string; gen: string }>(`select kind, gen from model.judge_gens`)).map((r) => [r.kind, Number(r.gen)]));
  const basisNow = async (srcSeq: number) => { const g = await gens(); return { srcSeq, dictGen: g.dict!, typeGen: g.type!, policyGen: g.policy!, rulesVer: JUDGE_RULES_VER }; };
  const rowsOfArea = async (areaId: string) => [await lastSeq(areaId), await count('model.change_batches', 'area_id = $1', [areaId]), await count('model.ydoc_checkpoints', 'area_id = $1', [areaId]), await count('audit.events', `act = '표준 맞추기 적용' and target = $1`, [areaId])];

  async function post(areaId: string, body: unknown) {
    const res = await fetch(`${srv.rpcUrl}${batchPath(COLLAB_RPC_PREFIX, areaId, 1)}`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-neodb-rpc-secret': SECRET, 'x-request-id': 'rid-503c' }, body: JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, body: (text ? JSON.parse(text) : null) as Record<string, unknown> | null };
  }
  /** 미리보기 당시 비교 필드(alignWatch) 값 — 접속자 문서에서 */
  function wasOf(doc: Y.Doc, kind: StdAlignItemKind, id: string, action: StdAlignAction): StdAlignValues {
    const now = alignItemNow(modelOfSnapshot(toSnapshot(doc)), kind, id) ?? {};
    return Object.fromEntries(alignWatch(kind, action).map((k) => [k, now[k] ?? null]));
  }
  const item = (doc: Y.Doc, kind: StdAlignItemKind, itemId: string, entityId: string, action: BulkAlignItem['action'], set: BulkAlignItem['set']): BulkAlignItem =>
    ({ itemId, kind, entityId, action, was: wasOf(doc, kind, itemId, action), set });
  async function bulkReq(areaId: string, items: BulkAlignItem[], o: { who?: string; idem?: string; basis?: BulkAlignPayload['basis']; rev?: number } = {}): Promise<BatchRequest<BulkAlignPayload>> {
    const who = o.who ?? 'mod';
    const base = await lastSeq(areaId);
    const requestKey = `bulk:${areaId}:1:${sha((o.idem ?? randomUUID()).replace(/-/g, '')).slice(0, 32)}`;
    return {
      kind: 'bulk', requestKey, baseSeq: base,
      expect: { importBatchId: null, importBatchRev: null }, actor: { id: who, name: `시험 ${who}`, sessRev: o.rev ?? await sessRev(who) },
      origin: { ip: '127.0.0.1', ua: null, requestId: null },
      audit: { act: '표준 맞추기 적용', kind: 'work', target: areaId, why: `모델 변경 ${items.length}건`, sysCode: 'HR', after: { requestKey, n: items.length } },
      payload: { label: `표준 맞추기 적용 직전 · ${items.length}건`, basis: o.basis ?? await basisNow(base), items },
    };
  }
  const attr = (doc: Y.Doc, e: string, a: string) => toSnapshot(doc).entities.find((x) => x.id === e)?.attrs.find((x) => x.id === a);
  const ent = (doc: Y.Doc, e: string) => toSnapshot(doc).entities.find((x) => x.id === e);

  /** 영역 — 고객(번호 PK · 이름 · 전화) · 주문(번호 · 고객번호 FK → 고객번호) · 관계. seq 0 체크포인트 */
  async function area(name: string) {
    const areaId = await w.newArea('HR', name);
    const doc = createDoc({ systemCode: 'HR', area: areaId, ver: 1 });
    addEntity(doc, {
      id: 'e-cust', name: '고객', phys: 'TB_CUST', attrs: [
        { id: 'a-no', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10, pk: true, nn: true },
        { id: 'a-nm', name: '고객명', phys: 'CUST_NAME', type: 'V', len: 50, cand: true },
        { id: 'a-tel', name: '전화', phys: 'TEL', type: 'V', len: 20 },
      ],
    });
    addEntity(doc, { id: 'e-ord', name: '주문', phys: 'TB_ORD', attrs: [{ id: 'o-no', name: '주문번호', phys: 'ORD_NO', type: 'V', len: 10, pk: true, nn: true }, { id: 'o-cust', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10 }] });
    addRelation(doc, { id: 'r-co', from: 'e-cust', to: 'e-ord', kind: 'nonid', name: '주문함', fk: [{ child: 'o-cust', parent: 'a-no' }] });
    await w.sql(`insert into model.ydoc_checkpoints (area_id, ver, seq, kind, state, schema_ver) values ($1, 1, 0, 'manual', $2, $3)`, [areaId, Buffer.from(Y.encodeStateAsUpdate(doc)), SCHEMA_VER]);
    return areaId;
  }

  beforeAll(async () => {
    w = await startWorld();
    secretFile = path.join(mkdtempSync(path.join(tmpdir(), 'collab-503c-')), 'secret');
    writeFileSync(secretFile, `${SECRET}\n`);
    srv = await startCollab(w.cfg({ COLLAB_RPC_PORT: '0', COLLAB_RPC_HOST: '127.0.0.1', COLLAB_RPC_SECRET_FILE: secretFile, COLLAB_BATCH_TIMEOUT_MS: '5000' }), () => undefined);
  }, 300_000);
  afterAll(async () => {
    for (const c of clients) c.destroy();
    await srv?.shutdown();
    await w?.stop();
  });

  it('[MD-52] 속성 3 · 엔터티 1 적용 — 갱신 1 · before_bulk(label) · change_batches bulk + request_key · 감사 1(after applied · review) · 접속자 알림 · 문서 반영', async () => {
    const areaId = await area('맞추기-적용');
    const a = await open('mod', areaId), b = await open('mod2', areaId);
    const items = [
      item(a.doc, 'attr', 'a-nm', 'e-cust', 'apply_term', { name: '고객명', phys: 'CUST_NM', len: 100, domain: 'd-nm', term: 't-nm', s: 'ok', cand: null }),
      item(a.doc, 'attr', 'a-tel', 'e-cust', 'mark_na', { s: 'na', why: '감사 열' }),
      item(a.doc, 'attr', 'o-no', 'e-ord', 'keep_ex', { s: 'ex', why: '레거시 열' }),
      item(a.doc, 'entity', 'e-ord', 'e-ord', 'apply_term', { phys: 'TB_ORDER', term: 'et-ord' }),
    ];
    const base = await lastSeq(areaId);
    const audits0 = await count('audit.events', `act = '표준 맞추기 적용'`, []);
    const req = await bulkReq(areaId, items);
    const r = await post(areaId, req);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ seqFrom: base + 1, seqTo: base + 1, applied: 4, review: [], replayed: false, createdIds: [], linkedRelIds: [] });
    const cb = r.body!.changeBatchId as string;
    for (const c of [a, b]) {
      await waitFor(() => c.of('batch').some((n) => n.kind === 'bulk'), 10_000, 'batch 알림');
      expect(c.of('batch').find((n) => n.kind === 'bulk')).toEqual({ t: 'batch', kind: 'bulk', changeBatchId: cb, seqTo: base + 1 });
      await waitFor(() => attr(c.doc, 'e-cust', 'a-nm')?.phys === 'CUST_NM', 10_000, '적용 방송');
      expect(attr(c.doc, 'e-cust', 'a-nm')).toMatchObject({ name: '고객명', phys: 'CUST_NM', len: 100, dom: 'd-nm', term: 't-nm', s: 'ok' });
      expect(attr(c.doc, 'e-cust', 'a-nm')).not.toHaveProperty('cand');
      expect(attr(c.doc, 'e-cust', 'a-tel')).toMatchObject({ s: 'na', naReason: '감사 열' });
      expect(attr(c.doc, 'e-ord', 'o-no')).toMatchObject({ s: 'ex', exReason: '레거시 열' });
      expect(ent(c.doc, 'e-ord')).toMatchObject({ phys: 'TB_ORDER', term: 'et-ord' });
    }
    expect(await lastSeq(areaId)).toBe(base + 1);
    const [cp] = await w.sql<{ seq: string; label: string; by: string }>(`select seq, label, by from model.ydoc_checkpoints where area_id = $1 and kind = 'before_bulk'`, [areaId]);
    expect(cp).toEqual({ seq: String(base), label: '표준 맞추기 적용 직전 · 4건', by: 'mod' });
    const [cbr] = await w.sql<{ kind: string; request_key: string }>(`select kind, request_key from model.change_batches where id = $1`, [cb]);
    expect(cbr).toEqual({ kind: 'bulk', request_key: req.requestKey });
    expect(await count('audit.events', `act = '표준 맞추기 적용'`, [])).toBe(audits0 + 1);
    const [au] = await w.sql<{ after: Record<string, unknown> }>(`select after from audit.events where after->>'changeBatchId' = $1`, [cb]);
    expect(au!.after).toMatchObject({ requestKey: req.requestKey, n: 4, applied: 4, review: [], changeBatchId: cb, seqFrom: base + 1, seqTo: base + 1 });
    expect(await count('model.item_changes', 'area_id = $1 and seq = $2 and batch_id = $3', [areaId, base + 1, cb])).toBe(4);
  });

  it('[ARCH-13.1] 미리보기 뒤 동료가 한 항목의 이름을 바꿈 — 그 항목만 review changed · 나머지 적용 · 200', async () => {
    const areaId = await area('맞추기-이름');
    const a = await open('mod', areaId), peer = await open('mod2', areaId);
    const items = [item(a.doc, 'attr', 'a-tel', 'e-cust', 'mark_na', { s: 'na', why: '감사 열' }), item(a.doc, 'attr', 'o-no', 'e-ord', 'keep_ex', { s: 'ex', why: 'x' })];
    attrsOf(peer.doc, 'e-cust')!.get('a-tel')!.set('name', '휴대전화');
    await waitFor(() => peer.lastAckSeq >= 1, 10_000, '동료 저장');
    const r = await post(areaId, await bulkReq(areaId, items));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ applied: 1, review: [{ id: 'a-tel', kind: 'attr', why: 'changed' }] });
    await waitFor(() => attr(a.doc, 'e-ord', 'o-no')?.s === 'ex', 10_000, '나머지 적용');
    expect(attr(a.doc, 'e-cust', 'a-tel')).toMatchObject({ name: '휴대전화' });
    expect(attr(a.doc, 'e-cust', 'a-tel')).not.toHaveProperty('s');
  });

  it('[ARCH-13.1] 동료가 같은 항목의 설명만 바꿈 — 적용(재검토 아님)', async () => {
    const areaId = await area('맞추기-설명');
    const a = await open('mod', areaId), peer = await open('mod2', areaId);
    const items = [item(a.doc, 'attr', 'a-tel', 'e-cust', 'mark_na', { s: 'na', why: '감사 열' })];
    attrsOf(peer.doc, 'e-cust')!.get('a-tel')!.set('desc', '동료 설명');
    await waitFor(() => peer.lastAckSeq >= 1, 10_000, '동료 저장');
    const r = await post(areaId, await bulkReq(areaId, items));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ applied: 1, review: [] });
    await waitFor(() => attr(a.doc, 'e-cust', 'a-tel')?.s === 'na', 10_000, '적용');
    expect(attr(a.doc, 'e-cust', 'a-tel')).toMatchObject({ desc: '동료 설명', naReason: '감사 열' });
  });

  it('[ARCH-13.1] 동료가 항목을 지움 — review gone · 나머지 적용', async () => {
    const areaId = await area('맞추기-지움');
    const a = await open('mod', areaId), peer = await open('mod2', areaId);
    const items = [item(a.doc, 'attr', 'a-tel', 'e-cust', 'mark_na', { s: 'na', why: 'x' }), item(a.doc, 'entity', 'e-ord', 'e-ord', 'keep_ex', { s: 'ex', why: '레거시' })];
    attrsOf(peer.doc, 'e-cust')!.get('a-tel')!.set('del', { at: new Date().toISOString(), by: 'mod2', grp: randomUUID() });
    await waitFor(() => peer.lastAckSeq >= 1, 10_000, '동료 저장');
    const r = await post(areaId, await bulkReq(areaId, items));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ applied: 1, review: [{ id: 'a-tel', kind: 'attr', why: 'gone' }] });
    await waitFor(() => ent(a.doc, 'e-ord')?.ex === true, 10_000, '나머지 적용');
    expect(ent(a.doc, 'e-ord')).toMatchObject({ exReason: '레거시' });
  });

  it('[ARCH-13.1] 같은 requestKey 두 번 — 두 번째 replayed: true · 같은 applied · review · DB 행 증가 없음', async () => {
    const areaId = await area('맞추기-멱등');
    const a = await open('mod', areaId), peer = await open('mod2', areaId);
    const items = [item(a.doc, 'attr', 'a-tel', 'e-cust', 'mark_na', { s: 'na', why: 'x' }), item(a.doc, 'attr', 'a-nm', 'e-cust', 'keep_ex', { s: 'ex', cand: null, why: 'y' })];
    attrsOf(peer.doc, 'e-cust')!.get('a-nm')!.set('name', '성명');
    await waitFor(() => peer.lastAckSeq >= 1, 10_000, '동료 저장');
    const req = await bulkReq(areaId, items, { idem: 'idem-1' });
    const r1 = await post(areaId, req);
    expect(r1.status, JSON.stringify(r1.body)).toBe(200);
    expect(r1.body).toMatchObject({ applied: 1, review: [{ id: 'a-nm', kind: 'attr', why: 'changed' }], replayed: false });
    const n = await rowsOfArea(areaId);
    const r2 = await post(areaId, req);
    expect(r2.status).toBe(200);
    expect(r2.body).toEqual({ ...r1.body, replayed: true });
    expect(await rowsOfArea(areaId)).toEqual(n);
  });

  it('[ARCH-13.1] TP2503c-02 같은 requestKey 두 요청이 겹쳐도 — 둘 다 200 · 같은 changeBatchId · applied · review, 한쪽만 replayed · 묶음 행 1', async () => {
    const areaId = await area('맞추기-겹침');
    const a = await open('mod', areaId), peer = await open('mod2', areaId);
    const items = [item(a.doc, 'attr', 'a-tel', 'e-cust', 'mark_na', { s: 'na', why: 'x' }), item(a.doc, 'attr', 'a-nm', 'e-cust', 'keep_ex', { s: 'ex', cand: null, why: 'y' })];
    attrsOf(peer.doc, 'e-cust')!.get('a-nm')!.set('name', '성명');
    await waitFor(() => peer.lastAckSeq >= 1, 10_000, '동료 저장');
    const req = await bulkReq(areaId, items, { idem: 'idem-race' });
    const n0 = await rowsOfArea(areaId);
    const [r1, r2] = await Promise.all([post(areaId, req), post(areaId, req)]);
    expect([r1.status, r2.status], JSON.stringify([r1.body, r2.body])).toEqual([200, 200]);
    expect(r1.body!.changeBatchId).toBe(r2.body!.changeBatchId);
    for (const r of [r1, r2]) expect(r.body).toMatchObject({ applied: 1, review: [{ id: 'a-nm', kind: 'attr', why: 'changed' }] });
    expect([r1.body!.replayed, r2.body!.replayed].sort()).toEqual([false, true]);
    expect(await rowsOfArea(areaId)).toEqual([n0[0]! + 1, n0[1]! + 1, n0[2]! + 1, n0[3]! + 1]);
  });

  it('[MD-52] TP2503c-04 예외 → 비대상, 요청 사유 = 기존 예외 사유(set에 why 없음) — 최종 스냅샷 naReason에 그 사유', async () => {
    const areaId = await area('맞추기-사유');
    const a = await open('mod', areaId);
    attrsOf(a.doc, 'e-cust')!.get('a-tel')!.doc!.transact(() => { const m = attrsOf(a.doc, 'e-cust')!.get('a-tel')!; m.set('s', 'ex'); m.set('exReason', '감사 열'); });
    await waitFor(() => a.lastAckSeq >= 1, 10_000, '표시 저장');
    const r = await post(areaId, await bulkReq(areaId, [item(a.doc, 'attr', 'a-tel', 'e-cust', 'mark_na', { s: 'na' })]));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    await waitFor(() => attr(a.doc, 'e-cust', 'a-tel')?.s === 'na', 10_000, '적용');
    expect(attr(a.doc, 'e-cust', 'a-tel')).toMatchObject({ s: 'na', naReason: '감사 열' });
  });

  it('[MD-52] 사전 세대가 그사이 오름 · 규칙 판 다름 — 409 stale · 문서 · DB 변화 없음', async () => {
    const areaId = await area('맞추기-세대');
    const a = await open('mod', areaId);
    const items = [item(a.doc, 'attr', 'a-tel', 'e-cust', 'mark_na', { s: 'na', why: 'x' })];
    const req = await bulkReq(areaId, items);
    await w.sql(`update model.judge_gens set gen = gen + 1 where kind = 'dict'`);
    const n = await rowsOfArea(areaId);
    const r = await post(areaId, req);
    expect(r).toMatchObject({ status: 409, body: { code: 'stale' } });
    const r2 = await post(areaId, await bulkReq(areaId, items, { basis: { ...(await basisNow(0)), rulesVer: JUDGE_RULES_VER + 1 } }));
    expect(r2).toMatchObject({ status: 409, body: { code: 'stale' } });
    expect(await rowsOfArea(areaId)).toEqual(n);
    expect(attr(a.doc, 'e-cust', 'a-tel')).not.toHaveProperty('s');
    // 지금 세대로 다시 보내면 적용
    const ok = await post(areaId, await bulkReq(areaId, items));
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
  });

  it('[MD-52] TP2503c-01 세대 올리기가 진행 중(커밋 전)일 때 — bulk 세대 확인이 그 커밋을 기다렸다가 새 세대를 보고 409 stale · 문서 · DB 변화 없음', async () => {
    const areaId = await area('맞추기-세대잠금');
    const a = await open('mod', areaId);
    const items = [item(a.doc, 'attr', 'a-tel', 'e-cust', 'mark_na', { s: 'na', why: 'x' })];
    const req = await bulkReq(areaId, items);
    const n = await rowsOfArea(areaId);
    const bump = await w.pg.owner.pool.connect();
    try {
      await bump.query('begin');
      await bump.query(`select model.judge_bump('dict')`);   // 세대 행 FOR UPDATE · 커밋 전
      let done = false;
      const pending = post(areaId, req).then((r) => { done = true; return r; });
      // bulk가 세대 행 잠금을 기다리는지(고치기 전에는 기다리지 않고 옛 세대로 200)
      const waiting = async () => Number((await w.sql<{ n: string }>(`select count(*) as n from pg_stat_activity where wait_event_type = 'Lock' and query like '%judge_gens_share%'`))[0]!.n) > 0;
      const t0 = Date.now();
      while (!done && !(await waiting()) && Date.now() - t0 < 3000) await new Promise((r) => setTimeout(r, 50));
      expect(done, '세대 올리기 커밋 전에 bulk가 끝남 — 세대 잠금을 기다리지 않음').toBe(false);
      await bump.query('commit');
      const r = await pending;
      expect(r).toMatchObject({ status: 409, body: { code: 'stale' } });
    } finally {
      await bump.query('rollback').catch(() => undefined);
      bump.release();
    }
    expect(await rowsOfArea(areaId)).toEqual(n);
    expect(attr(a.doc, 'e-cust', 'a-tel')).not.toHaveProperty('s');
  });

  it('[MD-52] 공통 재검사 — 세션 rev 다름 403 revoked · 권한 없음 403 forbidden · review 423 locked · 고정 중 423 locked · 확정 409 confirmed', async () => {
    const areaId = await area('맞추기-재검사');
    const a = await open('mod', areaId);
    const items = [item(a.doc, 'attr', 'a-tel', 'e-cust', 'mark_na', { s: 'na', why: 'x' })];
    expect(await post(areaId, await bulkReq(areaId, items, { rev: (await sessRev('mod')) + 9 }))).toMatchObject({ status: 403, body: { code: 'revoked' } });
    expect(await post(areaId, await bulkReq(areaId, items, { who: 'bizout' }))).toMatchObject({ status: 403, body: { code: 'forbidden' } });
    expect(await post(w.areas.review, await bulkReq(w.areas.review, items))).toMatchObject({ status: 423, body: { code: 'locked' } });
    const fz = await area('맞추기-고정');
    await w.sql(`update model.model_versions set frozen_seq = 0, frozen_hash = $2, frozen_at = now(), frozen_by = 'mod', freeze_key = 'K', freeze_expires_at = now() + interval '1 hour' where area_id = $1`, [fz, sha('ab')]);
    expect(await post(fz, await bulkReq(fz, items))).toMatchObject({ status: 423, body: { code: 'locked' } });
    const cf = await area('맞추기-확정');
    const [s] = await w.sql<{ id: string }>(`insert into model.snapshots (area_id, ver, hash, body, seq, by, check_ver) values ($1, 1, $2, $3, 0, 'mod', $4) returning id`, [cf, sha('cd'), JSON.stringify({}), defaultCheckPolicy().ver]);
    await w.sql(`update model.model_versions set state = 'confirmed', snapshot_id = $2 where area_id = $1`, [cf, s!.id]);
    expect(await post(cf, await bulkReq(cf, items))).toMatchObject({ status: 409, body: { code: 'confirmed' } });
    expect(await count('model.change_batches', 'area_id = any($1::uuid[])', [[areaId, fz, cf]])).toBe(0);
  });

  it('[ARCH-13.1] 적용 뒤 before_bulk 시점으로 되돌리기(checkpoint_restore) — 적용 전 값으로 돌아감', async () => {
    const areaId = await area('맞추기-되돌리기');
    const a = await open('mod', areaId);
    await waitFor(() => attr(a.doc, 'e-cust', 'a-nm') !== undefined, 10_000, '적재');
    const before = toSnapshot(a.doc);
    const items = [
      item(a.doc, 'attr', 'a-nm', 'e-cust', 'apply_term', { name: '고객명', phys: 'CUST_NM', len: 100, domain: 'd-nm', term: 't-nm', s: 'ok', cand: null }),
      item(a.doc, 'entity', 'e-ord', 'e-ord', 'keep_ex', { s: 'ex', why: '레거시' }),
    ];
    const r = await post(areaId, await bulkReq(areaId, items));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    await waitFor(() => ent(a.doc, 'e-ord')?.ex === true, 10_000, '적용');
    const cpSeq = (r.body!.seqFrom as number) - 1;
    const restore: BatchRequest = {
      kind: 'checkpoint_restore', requestKey: checkpointRestoreRequestKey(areaId, 1, 'mod', randomUUID()), baseSeq: await lastSeq(areaId),
      expect: { importBatchId: null, importBatchRev: null }, actor: { id: 'mod', name: '시험 mod', sessRev: await sessRev('mod') }, origin: { ip: null, ua: null, requestId: null },
      audit: { act: '작업본 전체 되돌리기', kind: 'work', target: areaId, why: '시험', sysCode: 'HR' },
      payload: { source: { kind: 'checkpoint', seq: cpSeq, cpKind: 'before_bulk' }, mode: 'all', keys: [], label: '작업본 전체 되돌리기 전' },
    };
    const rr = await post(areaId, restore);
    expect(rr.status, JSON.stringify(rr.body)).toBe(200);
    await waitFor(() => ent(a.doc, 'e-ord')?.ex === undefined, 10_000, '되돌림');
    const after = toSnapshot(a.doc);
    expect(canonicalize(after.entities)).toBe(canonicalize(before.entities));
    expect(attr(a.doc, 'e-cust', 'a-nm')).toMatchObject({ phys: 'CUST_NAME', len: 50, cand: true });
  });

  it('[MD-52] FK 부모 속성의 타입 · 길이를 바꾸는 항목(용어 적용) — 쓰기 검증에 걸리지 않고 200(자식 FK 속성은 그대로 — 목업도 맞추지 않음)', async () => {
    const areaId = await area('맞추기-FK');
    const a = await open('mod', areaId);
    await waitFor(() => attr(a.doc, 'e-cust', 'a-no') !== undefined, 10_000, '적재');
    const r = await post(areaId, await bulkReq(areaId, [item(a.doc, 'attr', 'a-no', 'e-cust', 'apply_term', { t: 'N', len: 12, scale: 0, domain: 'd-num', term: 't-no', s: 'ok' })]));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ applied: 1, review: [] });
    await waitFor(() => attr(a.doc, 'e-cust', 'a-no')?.type === 'N', 10_000, '적용');
    expect(attr(a.doc, 'e-cust', 'a-no')).toMatchObject({ type: 'N', len: 12, scale: 0, dom: 'd-num' });
    expect(attr(a.doc, 'e-ord', 'o-cust')).toMatchObject({ type: 'V', len: 10 });
  });

  it('[ARCH-13.1] 적용 0건(모두 재검토) — 200 applied 0 · 빈 갱신 1행 · before_bulk · 감사(review)', async () => {
    const areaId = await area('맞추기-0건');
    const a = await open('mod', areaId), peer = await open('mod2', areaId);
    const items = [item(a.doc, 'attr', 'a-tel', 'e-cust', 'mark_na', { s: 'na', why: 'x' })];
    attrsOf(peer.doc, 'e-cust')!.get('a-tel')!.set('name', '휴대');
    await waitFor(() => peer.lastAckSeq >= 1, 10_000, '동료 저장');
    const base = await lastSeq(areaId);
    const r = await post(areaId, await bulkReq(areaId, items));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ applied: 0, review: [{ id: 'a-tel', kind: 'attr', why: 'changed' }], seqFrom: base + 1 });
    expect(await count('model.item_changes', 'area_id = $1 and seq = $2', [areaId, base + 1])).toBe(0);
    expect(await count('model.ydoc_checkpoints', `area_id = $1 and kind = 'before_bulk'`, [areaId])).toBe(1);
    // 그 뒤 사용자 편집도 계속 저장된다
    attrsOf(a.doc, 'e-cust')!.get('a-nm')!.set('desc', '뒤 편집');
    await waitFor(() => a.lastAckSeq >= base + 2, 10_000, '뒤 편집 저장');
  });

  it('[MD-52] 형식이 틀린 payload(모르는 필드) — 400 bad_request', async () => {
    const areaId = await area('맞추기-형식');
    const a = await open('mod', areaId);
    const req = await bulkReq(areaId, [item(a.doc, 'attr', 'a-tel', 'e-cust', 'mark_na', { s: 'na', why: 'x' })]);
    (req.payload.items[0]!.set as Record<string, unknown>).desc = 'x';
    expect(await post(areaId, req)).toMatchObject({ status: 400, body: { code: 'bad_request' } });
  });
});
