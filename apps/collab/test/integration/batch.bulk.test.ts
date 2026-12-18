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
import { alignItemNow, checkpointRestoreRequestKey, termSigHash } from '@neodb/rules';
import { sql } from 'drizzle-orm';
import type { DbTx } from '@neodb/db';
import { bulkKind, modelOfSnapshot } from '../../src/batch/kinds/bulk.js';
import type { BatchKindHandler } from '../../src/batch/types.js';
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
  /** 시험 전용 걸쇠 — 업무 단계(최종 세대 확인 뒤 · 커밋 전)에서 부른다. 제품 처리기는 그대로(이 서버에만 감싼 처리기를 등록) */
  let hold: ((tx: DbTx) => Promise<void>) | null = null;
  const latchedBulk: BatchKindHandler = { ...bulkKind, async businessTx(tx, req, ctx) { await bulkKind.businessTx(tx, req, ctx); if (hold) await hold(tx); } };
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
    srv = await startCollab(w.cfg({ COLLAB_RPC_PORT: '0', COLLAB_RPC_HOST: '127.0.0.1', COLLAB_RPC_SECRET_FILE: secretFile, COLLAB_BATCH_TIMEOUT_MS: '5000' }), () => undefined, { kinds: [latchedBulk] });
  }, 300_000);
  afterAll(async () => {
    for (const c of clients) c.destroy();
    await srv?.shutdown();
    await w?.stop();
  });

  it('[F-052][ARCH-13.1] 자식 FK는 부모와 한 묶음 — 부모가 재검토면 needs로 이어진 자식 · 손자도 적용하지 않고 재검토, 나머지는 적용', async () => {
    const areaId = await area('맞추기-FK묶음');
    const a = await open('mod', areaId);
    const pre = {
      root: item(a.doc, 'attr', 'a-no', 'e-cust', 'relink', { t: 'N', len: 12 }),
      kid: { ...item(a.doc, 'attr', 'o-cust', 'e-ord', 'relink', { t: 'N', len: 12 }), needs: [{ entityId: 'e-cust', itemId: 'a-no' }] },
      grand: { ...item(a.doc, 'attr', 'o-no', 'e-ord', 'relink', { len: 12 }), needs: [{ entityId: 'e-ord', itemId: 'o-cust' }] },
      other: item(a.doc, 'attr', 'a-tel', 'e-cust', 'mark_na', { s: 'na', why: '감사 열' }),
    };
    // 미리보기 뒤 부모 이름이 바뀜 → 부모 재검토
    a.doc.transact(() => { attrsOf(a.doc, 'e-cust')!.get('a-no')!.set('name', '고객번호2'); });
    await waitFor(() => a.of('seq').length > 0, 10_000, '저장');
    // 순서와 상관없이(손자 · 자식이 앞)
    const r = await post(areaId, await bulkReq(areaId, [pre.grand, pre.kid, pre.root, pre.other]));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ applied: 1, review: [{ id: 'a-no', kind: 'attr', why: 'changed' }, { id: 'o-cust', kind: 'attr', why: 'changed' }, { id: 'o-no', kind: 'attr', why: 'changed' }] });
    await waitFor(() => attr(a.doc, 'e-cust', 'a-tel')?.s === 'na', 10_000, '나머지 적용');
    expect(attr(a.doc, 'e-ord', 'o-cust')).toMatchObject({ type: 'V', len: 10 });
    // 부모가 그대로면 함께 적용
    const ok = await post(areaId, await bulkReq(areaId, [{ ...item(a.doc, 'attr', 'o-cust', 'e-ord', 'relink', { t: 'N', len: 12 }), needs: pre.kid.needs }, item(a.doc, 'attr', 'a-no', 'e-cust', 'relink', { t: 'N', len: 12 })]));
    expect(ok.body, JSON.stringify(ok.body)).toMatchObject({ applied: 2, review: [] });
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

  it('[BH-model-534] TPG6F39-02 영역의 첫 편집이 표준 맞추기 적용이면 — 같은 커밋에 작성 상태 기록 doing · rev 1 · 시작일 · 작성 상태 감사 0 · 두 번째 적용은 그대로', async () => {
    const areaId = await area('맞추기-첫편집');
    const a = await open('mod', areaId);
    const workOf = async () => (await w.sql<{ work_st: string | null; work_rev: string; work_start_at: Date | null }>(
      `select work_st, work_rev, work_start_at from model.model_versions where area_id = $1 and ver = 1`, [areaId]))[0]!;
    const workAudits = async () => count('audit.events', `act in ('작업 완료 표시', '작업 완료 풀기')`, []);
    expect(await workOf()).toMatchObject({ work_st: null, work_start_at: null });
    const audits0 = await workAudits();
    const t0 = Date.now();
    const r = await post(areaId, await bulkReq(areaId, [item(a.doc, 'attr', 'a-tel', 'e-cust', 'mark_na', { s: 'na', why: '감사 열' })]));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const w1 = await workOf();
    expect(w1).toMatchObject({ work_st: 'doing', work_rev: '1' });
    expect(w1.work_start_at!.getTime()).toBeGreaterThanOrEqual(t0 - 5_000);
    expect(await workAudits()).toBe(audits0);
    await waitFor(() => attr(a.doc, 'e-cust', 'a-tel')?.s === 'na', 10_000, '적용 방송');
    const r2 = await post(areaId, await bulkReq(areaId, [item(a.doc, 'attr', 'o-no', 'e-ord', 'keep_ex', { s: 'ex', why: '레거시 열' })]));
    expect(r2.status, JSON.stringify(r2.body)).toBe(200);
    expect(await workOf()).toEqual(w1);
    expect(await workAudits()).toBe(audits0);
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

  /** 조건이 참이 될 때까지 폴링 — 시간 초과면 실패(시간 대기로 대신하지 않음) */
  async function until(what: string, pred: () => Promise<boolean>, ms = 4000): Promise<void> {
    const t0 = Date.now();
    while (!(await pred())) {
      if (Date.now() - t0 > ms) throw new Error(`시간 초과: ${what}`);
      await new Promise((r) => setTimeout(r, 20));
    }
  }
  const blockers = async (pid: number) => (await w.sql<{ b: number[] }>(`select pg_blocking_pids($1) as b`, [pid]))[0]!.b.map(Number);

  it('[MD-52][F-623] TP2503c-01 최종 세대 확인 → 커밋까지 세대 행 잠금 유지 — 커밋 직전에 멈춘 bulk가 judge_bump를 막음(pg_blocking_pids) · bulk 커밋 뒤 bump가 끝나 세대 오름 · bulk는 옛 세대로 저장 · 다음 요청은 새 세대를 봄', async () => {
    const areaId = await area('맞추기-잠금유지');
    const a = await open('mod', areaId);
    const g0 = await gens();
    const req = await bulkReq(areaId, [item(a.doc, 'attr', 'a-tel', 'e-cust', 'mark_na', { s: 'na', why: 'x' })]);
    let bulkPid = 0;
    let release: (() => void) | undefined;
    let bump: Awaited<ReturnType<typeof w.pg.owner.pool.connect>> | undefined;
    let pending: ReturnType<typeof post> | undefined;
    // F-623 — 걸쇠 설치부터 try/finally: 멈춘 뒤 연결 얻기(pool.connect) 등이 실패해도 걸쇠를 풀고 멈춘 묶음이 끝난 뒤 정리한다
    try {
      const paused = new Promise<void>((ready) => {
        hold = async (tx) => {
          bulkPid = Number((await tx.execute(sql`select pg_backend_pid() as pid`) as unknown as { rows: Array<{ pid: number }> }).rows[0]!.pid);
          ready();
          await new Promise<void>((r) => { release = r; });
        };
      });
      pending = post(areaId, req);
      await paused;                                 // 최종 세대 확인을 마치고 커밋 직전(업무 단계)에 멈춤
      bump = await w.pg.owner.pool.connect();
      const bumpPid = Number((await bump.query<{ pid: number }>('select pg_backend_pid() as pid')).rows[0]!.pid);
      await bump.query('begin');
      const bumping = bump.query<{ gen: string }>(`select model.judge_bump('dict') as gen`);
      await until('judge_bump가 bulk 저장 트랜잭션에 막힘', async () => (await blockers(bumpPid)).includes(bulkPid));
      hold = null;
      release!();
      const r = (await pending)!;
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toMatchObject({ applied: 1, review: [] });
      expect(Number((await bumping).rows[0]!.gen)).toBe(g0.dict! + 1);
      await bump.query('commit');
    } finally {
      hold = null;
      release?.();                                  // 실패해도 멈춘 묶음을 풀어 정리가 막히지 않게
      await pending?.catch(() => undefined);        // 멈췄던 묶음이 끝난 뒤 정리
      await bump?.query('rollback').catch(() => undefined);
      bump?.release();
    }
    expect((await gens()).dict).toBe(g0.dict! + 1);
    // bulk는 확인한 옛 세대로 저장됨(정상)
    await waitFor(() => attr(a.doc, 'e-cust', 'a-tel')?.s === 'na', 10_000, '적용');
    expect(await count('model.change_batches', `area_id = $1 and kind = 'bulk'`, [areaId])).toBe(1);
    // 다음 요청이 옛 세대 기준이면 새 세대를 보고 stale, 새 세대 기준이면 적용
    const old = await bulkReq(areaId, [item(a.doc, 'attr', 'a-nm', 'e-cust', 'keep_ex', { s: 'ex', cand: null, why: 'y' })], { basis: { ...req.payload.basis, srcSeq: await lastSeq(areaId) } });
    expect(await post(areaId, old)).toMatchObject({ status: 409, body: { code: 'stale' } });
    const fresh = await post(areaId, await bulkReq(areaId, old.payload.items));
    expect(fresh.status, JSON.stringify(fresh.body)).toBe(200);
  });

  it('[MD-52] TP2503c-01 반대 순서 — judge_bump가 세대 행을 잡은 채 → bulk가 세대 확인에서 막힘(pg_blocking_pids) → bump 커밋 → 409 stale · 문서 · DB 변화 없음', async () => {
    const areaId = await area('맞추기-세대잠금');
    const a = await open('mod', areaId);
    const req = await bulkReq(areaId, [item(a.doc, 'attr', 'a-tel', 'e-cust', 'mark_na', { s: 'na', why: 'x' })]);
    const n = await rowsOfArea(areaId);
    const bump = await w.pg.owner.pool.connect();
    try {
      const bumpPid = Number((await bump.query<{ pid: number }>('select pg_backend_pid() as pid')).rows[0]!.pid);
      await bump.query('begin');
      await bump.query(`select model.judge_bump('dict')`);   // 세대 행 FOR UPDATE · 커밋 전
      const pending = post(areaId, req);
      await until('bulk 세대 확인이 judge_bump에 막힘', async () =>
        // 다른 계정 세션의 query 칸은 소유자 연결에 가려진다 — 막힌 세션이 소유자가 아닌(collab 앱 계정) 연결인지로 본다. 이 시험에서 세대 행을 건드리는 것은 bulk뿐
        (await w.sql<{ pid: number }>(`select pid from pg_stat_activity where $1 = any(pg_blocking_pids(pid)) and usename <> current_user`, [bumpPid])).length > 0);
      await bump.query('commit');
      expect(await pending).toMatchObject({ status: 409, body: { code: 'stale' } });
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

  it('[ARCH-13.1][F-613] 적용 0건(모두 재검토) — 200 applied 0 · 빈 갱신 1행 · before_bulk · 감사(review)', async () => {
    const areaId = await area('맞추기-0건');
    const a = await open('mod', areaId), peer = await open('mod2', areaId);
    const items = [item(a.doc, 'attr', 'a-tel', 'e-cust', 'mark_na', { s: 'na', why: 'x' })];
    attrsOf(peer.doc, 'e-cust')!.get('a-tel')!.set('name', '휴대');
    await waitFor(() => peer.lastAckSeq >= 1, 10_000, '동료 저장');
    const base = await lastSeq(areaId);
    // 리뷰 1 TP3013-04 — 문서를 바꾸지 않는 묶음은 작업 완료를 풀지 않는다(감사 ‘작업 완료 풀기’ · outbox도 없음)
    await w.sql(`update model.model_versions set work_st = 'done', work_rev = 3, work_start_at = now(), work_done_at = now(), work_done_by = 'mod2' where area_id = $1`, [areaId]);
    const workSide = async () => [await count('outbox.events', `topic = 'model.work' and payload->>'areaId' = $1`, [areaId]), await count('audit.events', `act = '작업 완료 풀기' and target = '맞추기-0건 v1' and $1 <> ''`, [areaId])];
    const side0 = await workSide();
    const r = await post(areaId, await bulkReq(areaId, items));
    expect((await w.sql('select work_st, work_rev, work_done_by from model.model_versions where area_id = $1', [areaId]))[0]).toEqual({ work_st: 'done', work_rev: '3', work_done_by: 'mod2' });
    expect(await workSide()).toEqual(side0);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ applied: 0, review: [{ id: 'a-tel', kind: 'attr', why: 'changed' }], seqFrom: base + 1 });
    expect(await count('model.item_changes', 'area_id = $1 and seq = $2', [areaId, base + 1])).toBe(0);
    expect(await count('model.ydoc_checkpoints', `area_id = $1 and kind = 'before_bulk'`, [areaId])).toBe(1);
    // [F-613] 빈 갱신 행 — 그 순번에 갱신 1행(이 묶음) · 새 구조 없음
    const cb = r.body.changeBatchId as string;
    const ups = await w.sql<{ update: Buffer; batch_id: string | null }>('select update, batch_id from model.ydoc_updates where area_id = $1 and seq = $2', [areaId, base + 1]);
    expect(ups.map((u) => u.batch_id)).toEqual([cb]);
    const dec = Y.decodeUpdate(new Uint8Array(ups[0]!.update));
    expect(dec.structs).toEqual([]); // 새 구조 없음(삭제 집합은 Yjs 차분이 늘 전체를 싣는다 — 내용 변경 아님)
    // [F-613] 감사 after — applied 0 · review 그대로 · 묶음 · 순번
    const [au] = await w.sql<{ after: Record<string, unknown> }>(`select after from audit.events where act = '표준 맞추기 적용' and after->>'changeBatchId' = $1`, [cb]);
    expect(au!.after).toMatchObject({ n: 1, applied: 0, review: [{ id: 'a-tel', kind: 'attr', why: 'changed' }], changeBatchId: cb, seqFrom: base + 1, seqTo: base + 1 });
    // 그 뒤 사용자 편집도 계속 저장된다
    attrsOf(a.doc, 'e-cust')!.get('a-nm')!.set('desc', '뒤 편집');
    await waitFor(() => a.lastAckSeq >= base + 2, 10_000, '뒤 편집 저장');
  });

  it('[F-696][D-188] apply_term · relink · 엔터티 apply_term 항목의 sig(API 계산 값) — 문서 속성 · 엔터티 sig에 그대로(h 일치) · 형식 틀린 sig는 400', async () => {
    const areaId = await area('맞추기-서명');
    const a = await open('mod', areaId);
    const sig = (term: string) => termSigHash({ term: { id: term, ver: 3 }, words: [{ id: 'W-1', ver: 2 }], dom: { id: 'd-nm', ver: 1 } });
    const withSig = (it: BulkAlignItem, term: string): BulkAlignItem => ({ ...it, sig: sig(term) });
    const r = await post(areaId, await bulkReq(areaId, [
      withSig(item(a.doc, 'attr', 'a-nm', 'e-cust', 'apply_term', { name: '고객명', phys: 'CUST_NM', len: 100, domain: 'd-nm', term: 't-nm', s: 'ok', cand: null }), 't-nm'),
      withSig(item(a.doc, 'attr', 'a-tel', 'e-cust', 'relink', { term: 't-tel', domain: 'd-tel' }), 't-tel'),
      withSig(item(a.doc, 'entity', 'e-ord', 'e-ord', 'apply_term', { phys: 'TB_ORDER', term: 'et-ord' }), 'et-ord'),
    ]));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ applied: 3, review: [] });
    await waitFor(() => attr(a.doc, 'e-cust', 'a-nm')?.sig !== undefined, 10_000, '적용 방송');
    expect(attr(a.doc, 'e-cust', 'a-nm')).toMatchObject({ term: 't-nm', sig: sig('t-nm') });
    expect(attr(a.doc, 'e-cust', 'a-tel')).toMatchObject({ term: 't-tel', sig: sig('t-tel') });
    expect(ent(a.doc, 'e-ord')).toMatchObject({ term: 'et-ord', sig: sig('et-ord') });
    expect(attr(a.doc, 'e-cust', 'a-nm')!.sig!.h).toBe(sig('t-nm').h);
    const bad = await bulkReq(areaId, [item(a.doc, 'attr', 'a-nm', 'e-cust', 'apply_term', { term: 't-nm', s: 'ok' })]);
    (bad.payload.items[0] as unknown as Record<string, unknown>).sig = { term: 't-nm' };
    expect(await post(areaId, bad)).toMatchObject({ status: 400, body: { code: 'bad_request' } });
  });

  it('[MD-52] 형식이 틀린 payload(모르는 필드) — 400 bad_request', async () => {
    const areaId = await area('맞추기-형식');
    const a = await open('mod', areaId);
    const req = await bulkReq(areaId, [item(a.doc, 'attr', 'a-tel', 'e-cust', 'mark_na', { s: 'na', why: 'x' })]);
    (req.payload.items[0]!.set as Record<string, unknown>).desc = 'x';
    expect(await post(areaId, req)).toMatchObject({ status: 400, body: { code: 'bad_request' } });
  });
});
