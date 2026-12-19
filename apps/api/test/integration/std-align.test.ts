import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createHash, randomUUID } from 'node:crypto';
import { createServer, type Server, type ServerResponse } from 'node:http';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { and, eq, sql } from 'drizzle-orm';
import type { PoolClient } from 'pg';
import * as Y from 'yjs';
import { insertAudit, readJudgeGens, schema, writeJudgeRows, type JudgeAttrRow, type JudgeEntityRow } from '@neodb/db';
import { COLLAB_RPC_PREFIX, COLLAB_RPC_SECRET_HEADER, JUDGE_RULES_VER, defaultCheckPolicy, type Role } from '@neodb/domain';
import { BATCH_HTTP, SCHEMA_VER, addAttr, addEntity, addRelation, attrsOf, deleteAttr, initDoc, parseBatchPath, parseBatchRequest, physSnapshotOf, reflectToPhys, relationsMap, setAttrStd, setEntityStd, type BatchErrorCode, type BatchRequest } from '@neodb/model-doc';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import type { BulkAlignPayload } from '../../src/std-align/bulk-payload.js';
import { MODEL_APPLY_PORT, type ModelApplyPort } from '../../src/model-imports/apply.js';
import { StdAlignModule } from '../../src/std-align/std-align.module.js';
import { loadWorkModel, openTermDocs } from '../../src/std-align/context.js';
import { ALIGN_ACTS, alignFingerprint, alignRequestKey, applyChanges } from '../../src/std-align/std-align-calc.js';
import { loadStdJudgeInput } from '../../src/model-versions/model-check.ctx.js';
import { attrJudgeSig, entityJudgeSig, stdJudge, termSigHash } from '@neodb/rules';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

/*
 * T-P2-503b 통합 — 표준 맞추기 목록(투영) · 미리보기(원본에서 다시 계산) · 적용(→ collab bulk, **가짜 내부 RPC 서버**) · 이름 판정 · 투영 재구축 · 9계정 권한표.
 * 투영 행은 502 worker 대신 judge-store writeJudgeRows로 직접 준비한다(시험 DB 준비 — 조정자 허용 2026-12-08). 모델 내용은 model.ydoc_updates에 Y 갱신을 넣어 만든다.
 * 가짜 collab: @neodb/model-doc parseBatchRequest로 요청을 검사하고 모드대로 답한다(성공 · 결과 불명(커밋됨 = 감사 행 남김 / 안 됨) · 실패 코드 · 503c 응답 확장 review).
 * 실제 collab 연동은 std-align.collab.test.ts(503c 병합 뒤).
 */
const MV = schema.modelVersions, JH = schema.judgeHeads, AE = schema.auditEvents, YU = schema.ydocUpdates;
type Method = 'GET' | 'POST';
interface MkUser { roles: Role[]; systems: string[]; kind?: 'in' | 'out' | 'aud' }
const ACCOUNTS: Record<string, MkUser> = {
  tmod: { roles: ['modeler'], systems: ['ERP'], kind: 'out' },
  tbiz: { roles: ['biz'], systems: ['ERP'] },
  tda: { roles: ['da'], systems: ['ERP'] },
  tview: { roles: [], systems: [] },
  tviewx: { roles: [], systems: ['RQMS'], kind: 'out' },
  town: { roles: ['owner'], systems: ['ERP'] },
  taud: { roles: ['auditor'], systems: ['ERP'], kind: 'aud' },
};
const SECRET = 'rpc-secret-503b';
type Mode = { kind: 'ok' } | { kind: 'review'; ids: string[] } | { kind: 'unknownCommitted' } | { kind: 'unknownNone' } | { kind: 'unknownCbOnly' } | { kind: 'unknownCommitAs'; first: BatchRequest } | { kind: 'fail'; code: BatchErrorCode } | { kind: 'commit'; built?: boolean; cp?: boolean; record?: boolean; allReview?: boolean }
  /** F-1212 · TP6G7A2-04 — collab이 그 엔터티의 항목만 보류(재검토 — 속성 id만 돌려줌)하고 나머지는 실제로 씀(phys) · 멱등 근거 · 감사 행을 남김 */
  | { kind: 'hold'; entityId: string };

describe('통합: 표준 맞추기(T-P2-503b)', () => {
  let pg: TestPg;
  let api: TestApi;
  let rpc: Server;
  let listener: PoolClient;
  let mode: Mode = { kind: 'ok' };
  const calls: BatchRequest<BulkAlignPayload>[] = [];
  const wakes: string[] = [];
  const ck: Record<string, string> = {};
  let eHr = '', eRq = '';

  async function req(method: Method, url: string, o: { who?: string; body?: unknown; key?: string } = {}): Promise<Reply> {
    const headers: Record<string, string> = {};
    if (o.key) headers['idempotency-key'] = o.key;
    else if (method === 'POST' && url.startsWith('/systems')) headers['idempotency-key'] = `k-${randomUUID()}`;
    const res = await api.app.inject({ method, url: `/api/v1${url}`, headers, ...(o.body !== undefined ? { payload: o.body as object } : {}), ...(o.who ? { cookies: { neodb_sid: ck[o.who]! } } : {}) });
    let body: Record<string, unknown> = {};
    try { body = res.json(); } catch { body = { raw: res.body }; }
    return { status: res.statusCode, body, cookie: null, headers: res.headers as Record<string, unknown>, raw: res.body };
  }
  async function replay(area: string, ver: number): Promise<Y.Doc> {
    const { rows } = await pg.owner.pool.query<{ update: Buffer }>('select update from model.ydoc_updates where area_id = $1 and ver = $2 order by seq', [area, ver]);
    const doc = new Y.Doc();
    if (rows.length) Y.applyUpdate(doc, Y.mergeUpdates(rows.map((r) => new Uint8Array(r.update))));
    return doc;
  }
  const maxSeq = async (area: string, ver = 1) => (await pg.owner.pool.query<{ n: number }>('select coalesce(max(seq), 0)::int as n from model.ydoc_updates where area_id = $1 and ver = $2', [area, ver])).rows[0]!.n;
  /** 동료 편집 = 갱신 한 행(collab 내구 저장 흉내) */
  async function edit(area: string, fn: (doc: Y.Doc) => void, ver = 1): Promise<number> {
    const doc = await replay(area, ver);
    const sv = Y.encodeStateVector(doc);
    fn(doc);
    const seq = (await maxSeq(area, ver)) + 1;
    await pg.owner.pool.query('insert into model.ydoc_updates (area_id, ver, seq, update) values ($1, $2, $3, $4)', [area, ver, seq, Buffer.from(Y.encodeStateAsUpdate(doc, sv))]);
    return seq;
  }
  const A = (id: string, name: string, phys: string) => ({ id, name, phys, type: 'V', len: 10, pk: false, nn: false, desc: '' });
  const model = (area: string, code = 'ERP') => (doc: Y.Doc) => {
    initDoc(doc, { systemCode: code, area, ver: 1 });
    addEntity(doc, { id: 'e1', name: '고객', phys: 'TB_CUST', desc: '고객 정보', attrs: [A('a1', '고객번호', 'X1'), A('a2', '번호고객', 'X2'), A('a3', '회원번호', 'X3')] });
    addEntity(doc, { id: 'e2', name: '주문', phys: 'TB_ORD', desc: '주문 정보', attrs: [A('b1', '번호고객', 'Y1')] });
  };
  const bumpDict = async () => { await pg.owner.db.insert(schema.words).values({ id: `W-${randomUUID()}`, src: 'org', name: `단어${randomUUID().slice(0, 6)}`, abbr: 'ZZ', chosung: '' } as never); };
  /** 버전 상태 바꾸기 — 결재 중 · 확정본은 사본 id가 있어야 한다(model_versions_snapshot_ck) */
  const setState = async (area: string, state: 'edit' | 'review' | 'confirmed') => {
    let snapshotId: string | null = null;
    if (state !== 'edit') {
      const hash = createHash('sha256').update(randomUUID()).digest('hex');
      const [s] = await pg.owner.db.insert(schema.snapshots).values({ areaId: area, ver: 1, hash, body: {}, seq: 1, by: 'tmod', checkVer: 3 } as never).returning({ id: schema.snapshots.id });
      snapshotId = s!.id;
      // 결재 중이면 그 사본의 진행 중 결재 문서(신청자 tmod) — 결재 중 버전은 신청자 · 결재선만 본다(TP2503b-01)
      if (state === 'review') await pg.owner.db.insert(schema.documents).values({ id: `MD-${randomUUID().slice(0, 8)}`, type: 'model', step: 'da', line: ['da'], systemCode: 'ERP', area, modelVer: 1, req: 'tmod', key: randomUUID(), why: '확정 신청', snapshotId, snapshotHash: hash } as never);
    }
    await pg.owner.db.update(MV).set({ state, snapshotId } as never).where(and(eq(MV.areaId, area), eq(MV.ver, 1)));
  };
  const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 10)); };
  const auditCount = async () => Number((await pg.db.select({ n: sql<number>`count(*)` }).from(AE))[0]!.n);
  const updCount = async (area: string) => Number((await pg.db.select({ n: sql<number>`count(*)` }).from(YU).where(eq(YU.areaId, area)))[0]!.n);

  const PICKS = [
    { itemId: 'a1', kind: 'attr', action: 'apply_term', termId: 'T-1' },
    { itemId: 'a2', kind: 'attr', action: 'request_term', proposal: { name: '번호고객', phys: 'NO_CUST' } },
    { itemId: 'b1', kind: 'attr', action: 'request_term', proposal: { name: '번호고객', phys: 'NO_CUST' } },
    { itemId: 'a3', kind: 'attr', action: 'keep_ex', why: '외부 연계 컬럼' },
  ];
  const preview = (who: string, area: string, picks: unknown[] = PICKS) => req('POST', `/areas/${area}/versions/1/std-align/preview`, { who, body: { picks } });
  /** 미리보기 결과로 적용 본문(was = change.was) */
  const applyBody = (p: Reply, picks: Array<Record<string, unknown>> = PICKS) => {
    const changes = p.body.changes as Array<{ itemId: string; was: Record<string, unknown> }>;
    return { basis: p.body.basis, picks: picks.map((x) => ({ ...x, was: changes.find((c) => c.itemId === x.itemId)!.was })) };
  };
  const apply = (who: string, area: string, body: unknown, key = `k-${randomUUID()}`) => req('POST', `/areas/${area}/versions/1/std-align/apply`, { who, body, key });

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    rpc = createServer((rq, rs: ServerResponse) => {
      let raw = '';
      rq.on('data', (c) => { raw += c; });
      rq.on('end', async () => {
        const send = (st: number, b?: unknown) => { rs.writeHead(st, { 'content-type': 'application/json' }); rs.end(b === undefined ? '' : JSON.stringify(b)); };
        if (rq.headers[COLLAB_RPC_SECRET_HEADER.toLowerCase()] !== SECRET) return send(401);
        const r = parseBatchRequest(JSON.parse(raw));
        if (!r) return send(400, { code: 'bad_request' });
        calls.push(r as BatchRequest<BulkAlignPayload>);
        const id = randomUUID();
        const p = r.payload as BulkAlignPayload;
        if (mode.kind === 'ok') return send(200, { seqFrom: 100, seqTo: 100, changeBatchId: id, createdIds: [], linkedRelIds: [], replayed: false });
        if (mode.kind === 'commit') {
          // TP2505b-04 — 실제 저장(ydoc_updates 한 행)한 순번을 돌려준다. built = 응답 전에 502가 그 순번으로 먼저 다시 지음
          const at = parseBatchPath(COLLAB_RPC_PREFIX, rq.url!)!;
          const before = Y.encodeStateAsUpdate(await replay(at.areaId, at.ver));
          const seq = await edit(at.areaId, (doc) => { attrsOf(doc, 'e2')!.get('b1')!.set('desc', `적용 ${id}`); }, at.ver);
          // F-608 — collab tx.ts처럼 묶음 직전 순번(seq - 1)에 before_bulk 시점(label = payload.label)을 남긴다
          if (mode.cp) {
            await pg.owner.pool.query('insert into model.ydoc_checkpoints (area_id, ver, seq, kind, label, by, state, schema_ver) values ($1, $2, $3, $4, $5, $6, $7, $8) on conflict do nothing',
              [at.areaId, at.ver, seq - 1, 'before_bulk', p.label, r.actor.id, Buffer.from(before), SCHEMA_VER]);
          }
          // allReview — collab 재검토가 모든 항목을 돌려줌(적용 0건 · 시점은 남김 — collab batch.bulk.test 377줄)
          const review = mode.allReview ? p.items.map((x) => ({ id: x.itemId, kind: x.kind, why: 'changed' as const })) : [];
          const applied = p.items.length - review.length;
          // record — collab 묶음 트랜잭션이 남기는 멱등 근거(change_batches.request_key) · 감사 결과 칸(collab tx.ts 136 · 158줄 꼴)
          if (mode.record) {
            await pg.owner.db.transaction(async (tx) => {
              await tx.insert(schema.changeBatches).values({ id, areaId: at.areaId, ver: at.ver, kind: 'bulk', by: r.actor.id, seqFrom: seq, seqTo: seq, requestKey: r.requestKey } as never);
              await insertAudit(tx, { actor: { id: r.actor.id, name: r.actor.name }, ip: null, kind: 'work', act: r.audit.act, target: r.audit.target, why: r.audit.why, sysCode: r.audit.sysCode,
                before: null, after: { ...(r.audit.after ?? {}), applied, review, changeBatchId: id, seqFrom: seq, seqTo: seq } as never });
            });
          }
          if (mode.built) await writeProjection(at.areaId);
          return send(200, { seqFrom: seq, seqTo: seq, changeBatchId: id, createdIds: [], linkedRelIds: [], replayed: false, ...(mode.allReview ? { review, applied } : {}) });
        }
        if (mode.kind === 'hold') {
          const at = parseBatchPath(COLLAB_RPC_PREFIX, rq.url!)!;
          const held = mode.entityId;
          const go = p.items.filter((x) => x.kind === 'attr' && x.entityId !== held);
          const seq = await edit(at.areaId, (doc) => { for (const x of go) attrsOf(doc, x.entityId)!.get(x.itemId)!.set('phys', String(x.set.phys ?? 'APPLIED')); }, at.ver);
          const review = p.items.filter((x) => x.entityId === held).map((x) => ({ id: x.itemId, kind: x.kind, why: 'changed' as const }));
          const applied = p.items.length - review.length;
          await pg.owner.db.transaction(async (tx) => {
            await tx.insert(schema.changeBatches).values({ id, areaId: at.areaId, ver: at.ver, kind: 'bulk', by: r.actor.id, seqFrom: seq, seqTo: seq, requestKey: r.requestKey } as never);
            await insertAudit(tx, { actor: { id: r.actor.id, name: r.actor.name }, ip: null, kind: 'work', act: r.audit.act, target: r.audit.target, why: r.audit.why, sysCode: r.audit.sysCode,
              before: null, after: { ...(r.audit.after ?? {}), applied, review, changeBatchId: id, seqFrom: seq, seqTo: seq } as never });
          });
          return send(200, { seqFrom: seq, seqTo: seq, changeBatchId: id, createdIds: [], linkedRelIds: [], replayed: false, review, applied });
        }
        if (mode.kind === 'review') {
          const ids = mode.ids;
          return send(200, { seqFrom: 100, seqTo: 100, changeBatchId: id, createdIds: [], linkedRelIds: [], replayed: false, review: ids.map((x) => ({ id: x, kind: 'attr', why: 'changed' })), applied: p.items.length - ids.length });
        }
        if (mode.kind === 'unknownCommitted') {
          // collab 묶음 트랜잭션이 커밋(감사 행 — collab tx.ts 155줄 꼴)한 뒤 응답을 잃음
          await pg.owner.db.transaction((tx) => insertAudit(tx, {
            actor: { id: r.actor.id, name: r.actor.name }, ip: null, kind: 'work', act: r.audit.act, target: r.audit.target, why: r.audit.why, sysCode: r.audit.sysCode,
            before: null, after: { ...(r.audit.after ?? {}), changeBatchId: id, seqFrom: 101, seqTo: 101 } as never,
          }));
          return send(503, { code: 'unavailable' });
        }
        if (mode.kind === 'unknownCbOnly') {
          // 406kc 뒤 collab — 멱등 근거 change_batches.request_key를 남기고 응답을 잃음(감사 after에 결과 칸 없음)
          const at = parseBatchPath(COLLAB_RPC_PREFIX, rq.url!)!;
          // 감사 행은 같은 트랜잭션에 API가 보낸 after 그대로(지문 fp 포함 — 결과 칸 changeBatchId · seq는 없음)
          await pg.owner.db.transaction(async (tx) => {
            await tx.insert(schema.changeBatches).values({ id, areaId: at.areaId, ver: at.ver, kind: 'bulk', by: r.actor.id, seqFrom: 102, seqTo: 102, requestKey: r.requestKey } as never);
            await insertAudit(tx, { actor: { id: r.actor.id, name: r.actor.name }, ip: null, kind: 'work', act: r.audit.act, target: r.audit.target, why: r.audit.why, sysCode: r.audit.sysCode,
              before: null, after: (r.audit.after ?? {}) as never });
          });
          return send(503, { code: 'unavailable' });
        }
        if (mode.kind === 'unknownNone') return send(503, { code: 'unavailable' });
        if (mode.kind === 'unknownCommitAs') {
          // 같은 키의 먼저 보낸 요청(다른 본문)이 이 요청을 받은 무렵 커밋된 경우 — 그 요청의 감사 after(지문)로 커밋을 남기고 응답을 잃음
          const at = parseBatchPath(COLLAB_RPC_PREFIX, rq.url!)!;
          const first = mode.first;
          await pg.owner.db.transaction(async (tx) => {
            await tx.insert(schema.changeBatches).values({ id, areaId: at.areaId, ver: at.ver, kind: 'bulk', by: first.actor.id, seqFrom: 120, seqTo: 120, requestKey: first.requestKey } as never);
            await insertAudit(tx, { actor: { id: first.actor.id, name: first.actor.name }, ip: null, kind: 'work', act: first.audit.act, target: first.audit.target, why: first.audit.why, sysCode: first.audit.sysCode,
              before: null, after: { ...(first.audit.after ?? {}), changeBatchId: id, seqFrom: 120, seqTo: 120 } as never });
          });
          return send(503, { code: 'unavailable' });
        }
        return send(BATCH_HTTP[mode.code], { code: mode.code });
      });
    });
    await new Promise<void>((r) => rpc.listen(0, '127.0.0.1', () => r()));
    const addr = rpc.address();
    const dir = mkdtempSync(join(tmpdir(), 'neodb-503b-'));
    writeFileSync(join(dir, 'secret'), `${SECRET}\n`);
    process.env.COLLAB_RPC_URL = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;
    process.env.COLLAB_RPC_SECRET_FILE = join(dir, 'secret');
    api = await startApi(appUrl(pg));
    await addUser(pg.db, { id: 'tadm', roles: ['admin'] });
    ck.tadm = (await api.login('tadm', PW)).cookie!;
    for (const [code, dbms] of [['ERP', 'Oracle'], ['RQMS', 'PostgreSQL']] as const) {
      const r = await req('POST', '/systems', { who: 'tadm', body: { code, name: `${code} 시스템`, dbms, dbmsVersion: '1', schema: code.toLowerCase() } });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
    }
    for (const [id, o] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles: o.roles });
      for (const systemCode of o.systems) await pg.db.insert(schema.userSystems).values({ userId: id, systemCode });
      if (o.kind && o.kind !== 'in') await pg.owner.db.update(schema.users).set({ kind: o.kind, until: '2099-12-31' }).where(eq(schema.users.id, id));
      const r = await api.login(id, PW);
      expect(r.status, id).toBe(200);
      ck[id] = r.cookie!;
    }
    for (const [name, code] of [['인사관리', 'ERP'], ['요구사항', 'RQMS']] as const) {
      const r = await req('POST', `/systems/${code}/areas`, { who: 'tadm', body: { name } });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      if (code === 'ERP') eHr = r.body.id as string; else eRq = r.body.id as string;
    }
    // 사전 — 단어 고객 · 번호, 도메인 번호V20, 용어 고객번호(CUST_NO · 도메인 D-1)
    const W = (id: string, name: string, abbr: string) => pg.owner.db.insert(schema.words).values({ id, src: 'org', name, abbr, chosung: '' } as never);
    await W('W-1', '고객', 'CUST');
    await W('W-2', '번호', 'NO');
    await pg.owner.db.insert(schema.domains).values({ id: 'D-1', src: 'org', name: '번호V20', chosung: '', dataType: 'VARCHAR', length: 20 } as never);
    await pg.owner.db.insert(schema.terms).values({ id: 'T-1', src: 'org', name: '고객번호', abbr: 'CUST_NO', chosung: '', domainId: 'D-1' } as never);
    await edit(eHr, model(eHr));
    await edit(eRq, model(eRq, 'RQMS'));
    listener = await pg.pool.connect();
    listener.on('notification', (m) => { if (m.channel === 'neodb_judge_wake') wakes.push(m.payload ?? ''); });
    await listener.query('listen neodb_judge_wake');
  }, 180_000);

  afterAll(async () => {
    listener?.release();
    await api?.close();
    await new Promise<void>((r) => (rpc ? rpc.close(() => r()) : r()));
    await pg?.stop();
    delete process.env.COLLAB_RPC_URL;
    delete process.env.COLLAB_RPC_SECRET_FILE;
  });

  beforeEach(() => { mode = { kind: 'ok' }; });

  /* ---------- 목록(투영) ---------- */

  /** 투영 준비(502 대신) — 원본과 다른 값(a1을 표준으로)을 일부러 넣어 미리보기가 투영을 쓰지 않음을 본다 */
  /** 판정 입력 지문(새 형식 — SHA-256 앞 32자 16진수, rules attrJudgeSig · entityJudgeSig) */
  const SIG_A1 = attrJudgeSig('고객', { name: '고객번호', phys: 'X1' }, { s: 'ok' });
  const SIG_E1 = entityJudgeSig({ name: '고객', phys: 'TB_CUST' }, null);
  async function writeProjection(area: string, code = 'ERP', sig: { a1: string; e1: string } = { a1: SIG_A1, e1: SIG_E1 }) {
    const seq = await maxSeq(area);
    const gens = await readJudgeGens(pg.owner.db);
    const at = (itemId: string, entId: string, name: string, phys: string, st: JudgeAttrRow['st'], code2: JudgeAttrRow['code'], s: JudgeAttrRow['s']): JudgeAttrRow =>
      ({ itemId, entId, name, phys, t: 'V', len: 10, scale: null, domainId: null, termId: null, st, code: code2, reason: null, cand: null, s, gone: false, xt: null });
    const ents: JudgeEntityRow[] = [
      { itemId: 'e1', systemCode: code, name: '고객', phys: 'TB_CUST', termId: null, st: 'comb', code: 'E-NAME', reason: 'entity_term_unset' },
      { itemId: 'e2', systemCode: code, name: '주문', phys: 'TB_ORD', termId: null, st: null, code: null, reason: null },
    ];
    const attrs = [at('a1', 'e1', '고객번호', 'X1', 'ok', 'OK', 'ok'), at('a2', 'e1', '번호고객', 'X2', 'comb', 'T-COMB', 'comb'), at('a3', 'e1', '회원번호', 'X3', 'unreg', 'W-UNREG', 'unreg'), at('b1', 'e2', '번호고객', 'Y1', 'comb', 'T-COMB', 'comb')];
    attrs[0] = { ...attrs[0]!, sig: sig.a1 }; // T-P2-G6F26 — 판정 입력 지문이 있는 행 하나(나머지는 칸이 생기기 전 행처럼 null)
    ents[0] = { ...ents[0]!, sig: sig.e1 };
    return pg.owner.db.transaction((tx) => writeJudgeRows(tx, { areaId: area, ver: 1, srcKind: 'work', srcSeq: seq, snapHash: null, gens, rulesVer: JUDGE_RULES_VER, counts: { ok: 1, comb: 3, unreg: 1, total: 5, todo: 4, left: 4 } }, { attrs, entities: ents }, [], 'full'));
  }
  /** 가져오기 행(model_imports = intake.batches) — changeBatchId = 그 가져오기를 적용한 변경 묶음(없으면 적용 전) */
  async function importRow(area: string, changeBatchId: string | null, systemCode = 'ERP'): Promise<string> {
    const id = randomUUID();
    await pg.owner.db.insert(schema.intakeBatches).values({
      id, kind: 'model_def', systemCode, target: 'existing_area', areaId: area, status: changeBatchId ? 'applied' : 'ready', by: 'tmod', changeBatchId,
      fileName: 'def.xlsx', fileKey: `uploads/2026/12/${id}.xlsx`, fileSha256: 'a'.repeat(64), fileBytes: 1, baseVer: 1, baseSeq: 0,
    } as never);
    return id;
  }
  const list = (who: string, area: string, q = '') => req('GET', `/areas/${area}/versions/1/std-align${q}`, { who });
  const ids = (r: Reply) => (r.body.items as Array<{ itemId: string }>).map((x) => x.itemId);

  it('[MD-52] 투영이 아직 없으면 200 head building · basis null · 빈 목록(화면 ‘판정 갱신 중’)', async () => {
    const r = await list('tmod', eHr);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ head: { state: 'building', basis: null, builtAt: null, stale: true }, items: [], nextCursor: null, import: null });
  });

  it('[MD-52][ST-R07] 목록 — 투영 행 · 정렬(엔터티 이름 · 엔터티 행 먼저) · 칩 · todo · entityId · q · cursor · 처리 · 제안', async () => {
    expect((await writeProjection(eHr)).written).toBeGreaterThan(0);
    const r = await list('tmod', eHr);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.head).toMatchObject({ state: 'fresh', stale: false, counts: { ok: 1, comb: 3, unreg: 1, total: 5, todo: 4, left: 4, okapply: 0 } });
    expect(ids(r)).toEqual(['e1', 'a1', 'a2', 'a3', 'b1']);
    const a2 = (r.body.items as Array<Record<string, unknown>>).find((x) => x.itemId === 'a2')!;
    expect(a2).toMatchObject({ kind: 'attr', entityId: 'e1', entityName: '고객', st: 'comb', code: 'T-COMB', s: 'comb', actions: ['request_term', 'keep_ex', 'mark_na'], proposal: { termId: null, name: '번호고객', phys: 'NO_CUST', domainId: null } });
    expect((r.body.items as Array<Record<string, unknown>>)[1]).toMatchObject({ itemId: 'a1', actions: [], proposal: { termId: 'T-1', phys: 'CUST_NO', domainId: 'D-1' } });
    expect((r.body.items as Array<Record<string, unknown>>)[0]).toMatchObject({ kind: 'entity', s: 'comb', actions: ['request_term', 'keep_ex'] });
    // T-P2-505b 버그 3 — 미등록 단어 행(회원 미등록)은 제안 없음(목업 181줄) — ‘회원_NO’ 같은 한글 물리명을 만들지 않는다
    expect((r.body.items as Array<Record<string, unknown>>).find((x) => x.itemId === 'a3')).toMatchObject({ st: 'unreg', code: 'W-UNREG', proposal: { termId: null, name: '', phys: '', domainId: null } });
    expect(ids(await list('tmod', eHr, '?st=todo'))).toEqual(['e1', 'a2', 'a3', 'b1']);
    expect(ids(await list('tmod', eHr, '?st=ok'))).toEqual(['a1']);
    expect(ids(await list('tmod', eHr, '?entityId=e2'))).toEqual(['b1']);
    expect(ids(await list('tmod', eHr, `?q=${encodeURIComponent('번호고객')}`))).toEqual(['a2', 'b1']);
    expect(ids(await list('tmod', eHr, '?q=x3'))).toEqual(['a3']);
    const p1 = await list('tmod', eHr, '?limit=2');
    expect(ids(p1)).toEqual(['e1', 'a1']);
    const p2 = await list('tmod', eHr, `?limit=2&cursor=${p1.body.nextCursor as string}`);
    const p3 = await list('tmod', eHr, `?limit=2&cursor=${p2.body.nextCursor as string}`);
    expect([...ids(p2), ...ids(p3)]).toEqual(['a2', 'a3', 'b1']);
    expect(p3.body.nextCursor).toBeNull();
    expect((await list('tmod', eHr, '?st=nope')).status).toBe(400);
  });

  it('[BH-model-372] 목록 행 sig — 투영에 저장된 판정 입력 지문을 그대로 싣고, 지문 없는(칸이 생기기 전) 행은 칸을 생략한다(T-P2-G6F26)', async () => {
    await writeProjection(eHr);
    const r = await list('tmod', eHr);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const by = Object.fromEntries((r.body.items as Array<Record<string, unknown>>).map((x) => [x.itemId, x]));
    expect(by.a1!.sig).toBe(SIG_A1);
    expect(by.e1!.sig).toBe(SIG_E1);
    expect('sig' in by.a2!).toBe(false);
    expect('sig' in by.b1!).toBe(false);
    expect(SIG_A1).toMatch(/^[0-9a-f]{32}$/);
  });

  it('[TPG6F26-R1-01][F-740] 옛 형식(be12fd58 — JSON 원문) sig가 투영에 남아 있으면 API는 그 칸을 빼고 내보낸다 — 응답 본문 어디에도 열람 불가 신청 문서 ID 없음', async () => {
    // be12fd58 투영이 저장한 지문 = 판정 입력 JSON 원문(연결 신청 문서 ID가 그대로 들어 있음) — 판정 저장 경로(judge-store writeJudgeRows)로 넣는다
    const HIDDEN = 'REQ-2026-9999';
    const oldA = JSON.stringify(['a', '고객', '고객번호', 'X1', 'req', null, null, HIDDEN]);
    const oldE = JSON.stringify(['e', '고객', 'TB_CUST', HIDDEN, null]);
    // 앞 시험이 같은 원본으로 fresh 머리를 만들었으므로 다시 짓기 표시(stale) 뒤 전체 쓰기 — 실제로 옛 형식 행이 저장됐는지 확인
    const rewrite = async (sig?: { a1: string; e1: string }) => {
      await pg.owner.db.update(JH).set({ state: 'stale' } as never).where(and(eq(JH.areaId, eHr), eq(JH.ver, 1)));
      expect((await writeProjection(eHr, 'ERP', sig)).written).toBeGreaterThan(0);
    };
    await rewrite({ a1: oldA, e1: oldE });
    expect((await pg.owner.pool.query<{ sig: string }>('select sig from model.attr_idx where ver = 1 and area_id = $1 and item_id = $2', [eHr, 'a1'])).rows[0]!.sig).toContain(HIDDEN);
    for (const who of ['tmod', 'tview']) {
      const r = await list(who, eHr);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.raw).not.toContain(HIDDEN);
      const by = Object.fromEntries((r.body.items as Array<Record<string, unknown>>).map((x) => [x.itemId, x]));
      expect('sig' in by.a1!).toBe(false);
      expect('sig' in by.e1!).toBe(false);
    }
    // 대문자 · 길이가 다른 값도 새 형식이 아니면 뺀다
    await rewrite({ a1: SIG_A1.toUpperCase(), e1: `${SIG_E1}0` });
    const by = Object.fromEntries(((await list('tmod', eHr)).body.items as Array<Record<string, unknown>>).map((x) => [x.itemId, x]));
    expect(['sig' in by.a1!, 'sig' in by.e1!]).toEqual([false, false]);
    await rewrite(); // 다음 시험을 위해 새 형식으로 되돌린다
  });

  it('[MD-52] 세대가 앞서면 head.stale true(행은 직전 값) · importId = 그 영역 · 버전 가져오기(model_imports id) 요약(행은 거르지 않음)', async () => {
    await bumpDict();
    const r = await list('tview', eHr);
    expect(r.body.head).toMatchObject({ state: 'fresh', stale: true });
    expect(ids(r)).toHaveLength(5);
    const cb = randomUUID();
    await pg.owner.db.insert(schema.changeBatches).values({ id: cb, areaId: eHr, ver: 1, kind: 'import_excel', by: 'tmod', seqFrom: 1, seqTo: 1, createdIds: ['e2', 'b1'] } as never);
    // T-P2-505b 버그 1 — 완료 화면 링크의 imp = 가져오기(model_imports = intake.batches) id. 그 가져오기가 만든 변경 묶음으로 요약한다
    const imp = await importRow(eHr, cb);
    const i0 = await list('tmod', eHr, `?importId=${imp}`);
    expect(i0.body.import).toMatchObject({ id: imp, src: 'excel', tables: 1, cols: 1, warnings: 0 });
    // [F-635] 경고 n = 그 가져오기 문제 중 lv warn 수(오류 · 건너뜀은 세지 않음)
    const issue = (n: number, lv: string) => pg.owner.db.insert(schema.intakeBatchIssues).values({ batchId: imp, n, lv, code: 'X', msg: '문제' } as never);
    await issue(1, 'warn'); await issue(2, 'warn'); await issue(3, 'skip'); await issue(4, 'excluded');
    const i = await list('tmod', eHr, `?importId=${imp}`);
    expect(i.body.import).toMatchObject({ id: imp, src: 'excel', tables: 1, cols: 1, warnings: 2 });
    expect(ids(i)).toHaveLength(5);
    // 변경 묶음 id(옛 방식)는 가져오기 id가 아니다 → null
    expect((await list('tmod', eHr, `?importId=${cb}`)).body.import).toBeNull();
    expect((await list('tmod', eHr, `?importId=${randomUUID()}`)).body.import).toBeNull();
    // 다른 영역의 가져오기 id → null(존재 숨김)
    const cbRq = randomUUID();
    await pg.owner.db.insert(schema.changeBatches).values({ id: cbRq, areaId: eRq, ver: 1, kind: 'import_excel', by: 'tmod', seqFrom: 1, seqTo: 1, createdIds: ['e2'] } as never);
    const impRq = await importRow(eRq, cbRq, 'RQMS');
    expect((await list('tmod', eHr, `?importId=${impRq}`)).body.import).toBeNull();
    // 적용 전 가져오기(변경 묶음 없음) → null
    expect((await list('tmod', eHr, `?importId=${await importRow(eHr, null)}`)).body.import).toBeNull();
  });

  it('[MD-52] 목록 열람 범위 — 외주 조회 계정의 범위 밖 영역 403 FORBIDDEN_SCOPE · 없는 버전 404', async () => {
    expect(await list('tviewx', eHr)).toMatchObject({ status: 403, body: { code: 'FORBIDDEN_SCOPE' } });
    expect((await req('GET', `/areas/${eHr}/versions/9/std-align`, { who: 'tmod' })).status).toBe(404);
    expect((await req('GET', `/areas/${randomUUID()}/versions/1/std-align`, { who: 'tbiz' })).status).toBe(404);
  });

  /* ---------- 미리보기 ---------- */

  it('[MD-52][ST-R07] 미리보기 — 원본에서 다시 계산(투영과 달라도) · 요약 · 지운 대상 gone · 쓰기 없음', async () => {
    const u0 = await updCount(eHr), a0 = await auditCount();
    const r = await preview('tmod', eHr, [...PICKS, { itemId: 'zz', kind: 'attr', action: 'keep_ex', why: '없는 항목' }]);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const gens = await readJudgeGens(pg.db);
    expect(r.body.basis).toEqual({ srcSeq: await maxSeq(eHr), dictGen: gens.dict, typeGen: gens.type, policyGen: gens.policy, rulesVer: JUDGE_RULES_VER });
    const changes = r.body.changes as Array<Record<string, unknown>>;
    // 투영은 a1을 표준(ok)이라 했지만 원본은 사전에 있음(okapply) — 원본 결과로 용어 적용을 계산한다
    expect(changes.find((c) => c.itemId === 'a1')).toMatchObject({
      entityId: 'e1', action: 'apply_term',
      fields: { phys: { before: 'X1', after: 'CUST_NO' }, len: { before: 10, after: 20 }, domain: { before: null, after: 'D-1' }, term: { before: null, after: 'T-1' }, s: { before: null, after: 'ok' } },
      was: { name: '고객번호', phys: 'X1', t: 'V', len: 10, scale: null, domain: null, term: null, s: null, doc: null, cand: null },
    });
    expect(changes.find((c) => c.itemId === 'a1')!.skip).toBeUndefined();
    expect(r.body.summary).toMatchObject({ modelChanges: 2, dictRequests: 1, candidates: 0, physChanges: 1 });
    // [F-1212] 재검토 항목은 늘 entityId — 옛 요청(entityId 없음)의 없는 속성은 엔터티를 알 수 없어 빈 문자열
    expect(r.body.review).toEqual([{ itemId: 'zz', kind: 'attr', entityId: '', why: 'gone' }]);
    expect(await updCount(eHr)).toBe(u0);
    expect(await auditCount()).toBe(a0);
  });

  it('[MD-52] 미리보기 상태 — 결재 중 409 LOCK_HELD · 확정본 409 CONFLICT_STATE · 본문 틀림 400', async () => {
    await setState(eHr, 'review');
    try { expect(await preview('tmod', eHr)).toMatchObject({ status: 409, body: { code: 'LOCK_HELD' } }); } finally { await setState(eHr, 'edit'); }
    await setState(eHr, 'confirmed');
    try { expect(await preview('tmod', eHr)).toMatchObject({ status: 409, body: { code: 'CONFLICT_STATE' } }); } finally { await setState(eHr, 'edit'); }
    expect(await preview('tmod', eHr, [{ itemId: 'a1', kind: 'attr', action: 'rename' }])).toMatchObject({ status: 400, body: { code: 'VALIDATION_FORMAT', field: 'picks[0].action' } });
  });

  /* ---------- 적용(가짜 collab) ---------- */

  it('[MD-52][ST-R07] 적용 — bulk 요청 형 · 응답(적용 수 · 묶음 id · 다시 판정한 counts) · 502 깨우기 · 같은 키 다시 = 한 번만 보냄 · 같은 키 다른 본문 409', async () => {
    const p = await preview('tmod', eHr);
    const n0 = calls.length;
    const key = `k-${randomUUID()}`;
    const body = applyBody(p);
    const r = await apply('tmod', eHr, body, key);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(calls.length).toBe(n0 + 1);
    const c = calls[calls.length - 1]!;
    expect(c).toMatchObject({ kind: 'bulk', baseSeq: (p.body.basis as { srcSeq: number }).srcSeq, expect: { importBatchId: null, importBatchRev: null }, actor: { id: 'tmod' },
      audit: { act: '표준 맞추기 적용', kind: 'work', target: '인사관리 v1', why: '모델 변경 2건', sysCode: 'ERP' } });
    expect(c.requestKey).toMatch(new RegExp(`^bulk:${eHr}:1:[0-9a-f]{32}$`));
    expect(c.payload.label).toBe('표준 맞추기 적용 직전 · 2건');
    expect(c.payload.basis).toEqual(p.body.basis);
    expect(c.payload.items.map((x) => [x.itemId, x.action, x.set])).toEqual([
      ['a1', 'apply_term', { phys: 'CUST_NO', len: 20, domain: 'D-1', term: 'T-1', s: 'ok' }],
      ['a3', 'keep_ex', { s: 'ex', why: '외부 연계 컬럼' }],
    ]);
    // [F-696][D-188 4항 보정] apply_term 항목엔 용어 T-1의 참조 서명(API 계산 — 판 값: 용어 1 · 단어 없음 · 도메인 D-1 1 · 분류 · 그룹 없음), term을 쓰지 않는 처리엔 없음
    expect(c.payload.items[0]!.sig).toEqual(termSigHash({ term: { id: 'T-1', ver: 1 }, words: [], dom: { id: 'D-1', ver: 1 } }));
    expect(c.payload.items[1]).not.toHaveProperty('sig');
    expect(c.payload.items[0]!.was).toEqual(body.picks[0]!.was);
    expect(r.body).toMatchObject({ changeBatchId: expect.any(String), seqFrom: 100, seqTo: 100, applied: 2, review: [] });
    expect(r.body.counts).toMatchObject({ total: expect.any(Number), left: expect.any(Number) });
    await settle();
    expect(wakes).toContain(`${eHr}:1`);
    const again = await apply('tmod', eHr, body, key);
    expect(again.status).toBe(200);
    expect(again.body).toEqual(r.body);
    expect(calls.length).toBe(n0 + 1);
    const other = await apply('tmod', eHr, { ...body, picks: body.picks.slice(0, 1) }, key);
    expect(other).toMatchObject({ status: 409, body: { code: 'CONFLICT_DUPLICATE', field: 'Idempotency-Key' } });
    expect(calls.length).toBe(n0 + 1);
  });

  it('[F-608][MD-52] 적용 결과 checkpointId = collab bulk가 남긴 묶음 직전 시점(before_bulk) id — 시점 목록 API의 id와 같다 · 같은 키 재요청도 같다 · 시점 행 없음 · 0건이면 null', async () => {
    // 시점 행이 없는 응답(가짜 collab ok — seqFrom 100) → null
    const p0 = await preview('tmod', eHr, [PICKS[0]!]);
    const r0 = await apply('tmod', eHr, applyBody(p0, [PICKS[0]!]));
    expect(r0.status, JSON.stringify(r0.body)).toBe(200);
    expect(r0.body.checkpointId).toBeNull();
    // 바꿀 항목 0건(모델을 안 바꾸는 처리) → null
    const pz = await preview('tmod', eHr, [PICKS[1]!]);
    const rz = await apply('tmod', eHr, applyBody(pz, [PICKS[1]!]));
    expect(rz.body).toMatchObject({ changeBatchId: null, checkpointId: null });
    // collab이 묶음 직전 순번에 before_bulk 시점을 남김 → 그 시점 id
    mode = { kind: 'commit', cp: true, record: true };
    const p = await preview('tmod', eHr, [PICKS[0]!]);
    const key = `k-${randomUUID()}`;
    const r = await apply('tmod', eHr, applyBody(p, [PICKS[0]!]), key);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const seqFrom = r.body.seqFrom as number;
    expect(r.body.checkpointId).toBe(`${seqFrom - 1}-before_bulk`);
    const l = await req('GET', `/areas/${eHr}/versions/1/checkpoints`, { who: 'tmod' });
    expect(l.status, JSON.stringify(l.body)).toBe(200);
    const cp = (l.body.items as Array<{ id: string; kind: string; label: string | null }>).find((x) => x.id === r.body.checkpointId);
    expect(cp).toMatchObject({ kind: 'before_bulk', label: '표준 맞추기 적용 직전 · 1건' });
    // [TPCB1-03] 같은 키 재요청 — collab을 다시 부르지 않고(RPC 수 · 갱신 · 시점 행 수 그대로) 같은 결과 · 같은 시점 id(시험 계획 §1 T4)
    const cpCount = async () => Number((await pg.owner.pool.query<{ n: string }>("select count(*) n from model.ydoc_checkpoints where area_id = $1 and kind = 'before_bulk'", [eHr])).rows[0]!.n);
    const n0 = calls.length, u0 = await updCount(eHr), c0 = await cpCount();
    const again = await apply('tmod', eHr, applyBody(p, [PICKS[0]!]), key);
    expect(again.status, JSON.stringify(again.body)).toBe(200);
    expect(again.body).toEqual(r.body);
    expect([calls.length, await updCount(eHr), await cpCount()]).toEqual([n0, u0, c0]);
    // 공용 멱등 기록이 없는 재시도(서비스의 커밋 재생 — change_batches.request_key · 감사 결과)도 collab을 부르지 않고 같은 시점 id
    expect((await pg.owner.pool.query('delete from api.idempotency_keys where key = $1', [key])).rowCount).toBe(1);
    const again2 = await apply('tmod', eHr, applyBody(p, [PICKS[0]!]), key);
    expect(again2.status, JSON.stringify(again2.body)).toBe(200);
    expect(again2.body).toMatchObject({ changeBatchId: r.body.changeBatchId, seqFrom, checkpointId: r.body.checkpointId });
    expect([calls.length, await updCount(eHr), await cpCount()]).toEqual([n0, u0, c0]);
  });

  /* ---------- 용어 자동분석 ⑤(source wizard — T-P3-602b) ---------- */

  const WIZ = [
    { itemId: 'a2', kind: 'attr', action: 'name_only', proposal: { name: '고객번호', phys: 'CUST_NO', domainId: 'D-1' } },
    { itemId: 'a3', kind: 'attr', action: 'name_only', proposal: { name: '회원의번호' } },
    { itemId: 'b1', kind: 'attr', action: 'apply_term', termId: 'T-1' },
  ];
  const wizPreview = (who: string, picks: unknown[] = WIZ, source = 'wizard') => req('POST', `/areas/${eHr}/versions/1/std-align/preview`, { who, body: { source, picks } });

  it('[MD-56] 모델 반영 — 이름만 맞춤은 표준 · 도메인 · 널을 건드리지 않고, 되돌릴 시점 이름이 다르다', async () => {
    const p = await wizPreview('tmod');
    expect(p.status, JSON.stringify(p.body)).toBe(200);
    const ch = p.body.changes as Array<{ fields: Record<string, { after: unknown }>; skip?: string }>;
    // 도메인을 정한 제안이면 길이까지, 이름만 고쳤으면 이름만(계약 — 도메인 연결 · 표준 상태는 쓰지 않는다)
    expect(ch.map((c) => Object.fromEntries(Object.entries(c.fields).map(([k, v]) => [k, v.after])))).toEqual([
      { name: '고객번호', phys: 'CUST_NO', len: 20 }, { name: '회원의번호' }, { name: '고객번호', phys: 'CUST_NO', len: 20, domain: 'D-1', term: 'T-1', s: 'ok' },
    ]);
    expect(p.body.summary).toMatchObject({ modelChanges: 3, physChanges: 2 });
    const n0 = calls.length, key = `k-${randomUUID()}`, body = { ...applyBody(p, WIZ), source: 'wizard' };
    const r = await apply('tmod', eHr, body, key);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ applied: 3, review: [] });
    const c = calls[n0]!;
    expect([c.payload.label, c.audit.act]).toEqual(['용어 자동분석 반영 직전 · 3건', '용어 자동분석 반영']);
    expect(c.payload.items.map((x) => x.action)).toEqual(['name_only', 'name_only', 'apply_term']);
    // 같은 키 다시 = 한 번만 · 같은 키에 화면만 바꾸면 409
    expect((await apply('tmod', eHr, body, key)).body).toEqual(r.body);
    expect(await apply('tmod', eHr, { ...body, picks: body.picks.slice(2), source: 'align' }, key)).toMatchObject({ status: 409, body: { code: 'CONFLICT_DUPLICATE' } });
    expect(calls.length).toBe(n0 + 1);
  });

  it('[MD-56] 결과를 모르는 재시도 — 감사 이름이 달라도 앞서 커밋된 것을 찾는다', async () => {
    const p = await wizPreview('tmod');
    mode = { kind: 'unknownCommitted' };
    const key = `k-${randomUUID()}`, body = { ...applyBody(p, WIZ), source: 'wizard' };
    const r = await apply('tmod', eHr, body, key);
    expect(r).toMatchObject({ status: 200, body: { changeBatchId: expect.any(String), seqFrom: 101 } });
  });

  it('[MD-56] 동료가 먼저 고친 항목은 재검토로 남기고 보내지 않는다 · 사전이 바뀌었으면 409', async () => {
    const p = await wizPreview('tmod');
    const body = { ...applyBody(p, WIZ), source: 'wizard' };
    await edit(eHr, (doc) => { attrsOf(doc, 'e1')!.get('a2')!.set('len', 11); });
    try {
      const n0 = calls.length;
      const r = await apply('tmod', eHr, body);
      expect(r.body).toMatchObject({ applied: 2, review: [{ itemId: 'a2', why: 'changed', fields: { len: { before: 10, after: 11 } } }] });
      expect(calls[n0]!.payload.items.map((x) => x.itemId)).toEqual(['a3', 'b1']);
      await bumpDict();
      expect(await apply('tmod', eHr, body)).toMatchObject({ status: 409, body: { code: 'ALIGN_BASIS_CHANGED' } });
      expect(calls.length).toBe(n0 + 1);
    } finally { await edit(eHr, (doc) => { attrsOf(doc, 'e1')!.get('a2')!.set('len', 10); }); }
  });

  it('[MD-56] 모델을 고칠 수 있는 사람만 · 이름만 맞춤은 용어 자동분석에서만', async () => {
    for (const who of ['tview', 'taud', 'tviewx']) expect((await wizPreview(who)).status, who).toBe(403);
    expect(await wizPreview('tmod', WIZ, 'align')).toMatchObject({ status: 400, body: { code: 'VALIDATION_FORMAT', field: 'picks[0].action' } });
    expect((await wizPreview('tmod', [{ itemId: 'a1', kind: 'attr', action: 'apply_term' }])).body.changes).toMatchObject([{ skip: 'no_term' }]);
  });

  it('[TPCB1-02][F-608][MD-52] collab이 모든 항목을 재검토로 돌려 적용 0건이면 checkpointId null — before_bulk 시점 행이 남아도', async () => {
    mode = { kind: 'commit', cp: true, allReview: true };
    const p = await preview('tmod', eHr, [PICKS[0]!]);
    const r = await apply('tmod', eHr, applyBody(p, [PICKS[0]!]));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ applied: 0, review: [{ itemId: 'a1', kind: 'attr', why: 'changed' }] });
    const seqFrom = r.body.seqFrom as number;
    // collab은 시점을 남겼다(되돌릴 변경이 없으니 화면 [실행 취소]는 없어야 한다)
    expect((await pg.owner.pool.query("select 1 from model.ydoc_checkpoints where area_id = $1 and ver = 1 and seq = $2 and kind = 'before_bulk'", [eHr, seqFrom - 1])).rowCount).toBe(1);
    expect(r.body.checkpointId).toBeNull();
  });

  it('[MD-52] T-P2-505b 버그 4 — 적용 200 직후 목록 머리는 stale(재판정 전 옛 수를 fresh로 주지 않음) · 재판정 뒤 fresh', async () => {
    await writeProjection(eHr);
    const before = await list('tmod', eHr);
    expect(before.body.head).toMatchObject({ state: 'fresh', stale: false });
    const src0 = (await pg.db.select({ s: JH.srcSeq }).from(JH).where(and(eq(JH.areaId, eHr), eq(JH.ver, 1))))[0]!.s!;
    const p = await preview('tmod', eHr);
    mode = { kind: 'commit' };
    const r = await apply('tmod', eHr, applyBody(p));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.changeBatchId).toEqual(expect.any(String));
    // TP2505b-04 — 실제로 저장된 적용 순번이 머리 src_seq보다 뒤
    expect(r.body.seqTo).toBe(await maxSeq(eHr));
    expect(r.body.seqTo as number).toBeGreaterThan(src0);
    // 응답을 받은 바로 그때(502가 다시 짓기 전) — 그 순번보다 뒤처진 머리는 stale
    const after = await list('tmod', eHr);
    expect(after.body.head).toMatchObject({ state: 'stale', stale: true });
    expect((await pg.db.select({ state: JH.state }).from(JH).where(and(eq(JH.areaId, eHr), eq(JH.ver, 1))))[0]!.state).toBe('stale');
    await settle();
    expect(wakes).toContain(`${eHr}:1`);
    // 502가 다시 지으면(여기서는 투영 준비로 대신) fresh
    await writeProjection(eHr);
    expect((await list('tmod', eHr)).body.head).toMatchObject({ state: 'fresh', stale: false });
  });

  it('[MD-52] TP2505b-04 응답 전에 502가 적용 순번을 이미 반영한 머리는 fresh 유지(다시 stale로 돌리지 않음)', async () => {
    await writeProjection(eHr);
    const p = await preview('tmod', eHr);
    mode = { kind: 'commit', built: true };
    const r = await apply('tmod', eHr, applyBody(p));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const [h] = await pg.db.select({ state: JH.state, s: JH.srcSeq }).from(JH).where(and(eq(JH.areaId, eHr), eq(JH.ver, 1)));
    expect(h).toEqual({ state: 'fresh', s: r.body.seqTo });
    expect((await list('tmod', eHr)).body.head).toMatchObject({ state: 'fresh', stale: false });
  });

  it('[MD-52] T-P2-505b 버그 4 — 바꿀 항목 0건 적용(묶음 없음)은 머리를 건드리지 않는다', async () => {
    await writeProjection(eHr);
    const p = await preview('tmod', eHr, [{ itemId: 'a2', kind: 'attr', action: 'mark_na' }]);
    const r = await apply('tmod', eHr, applyBody(p, [{ itemId: 'a2', kind: 'attr', action: 'mark_na' }]));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.changeBatchId).toBeNull();
    expect((await list('tmod', eHr)).body.head).toMatchObject({ state: 'fresh', stale: false });
  });

  it('[MD-52] 미리보기 뒤 사전이 바뀌면 409 ALIGN_BASIS_CHANGED(detail = 바뀐 부분 · 지금 기준) — collab에 보내지 않는다', async () => {
    const p = await preview('tmod', eHr);
    await bumpDict();
    const n0 = calls.length;
    const r = await apply('tmod', eHr, applyBody(p));
    expect(r).toMatchObject({ status: 409, body: { code: 'ALIGN_BASIS_CHANGED', detail: { changed: ['dict'] } } });
    expect((r.body.detail as { basis: { dictGen: number } }).basis.dictGen).toBe((await readJudgeGens(pg.db)).dict);
    expect(calls.length).toBe(n0);
  });

  it('[ARCH-13.1][MD-52] 동료 편집 보호 — 미리보기 뒤 바뀐 항목만 재검토(바뀐 필드 전후) · 나머지는 적용 · 다른 필드 저장은 그대로 적용', async () => {
    const p = await preview('tmod', eHr);
    await edit(eHr, (doc) => {
      attrsOf(doc, 'e1')!.get('a3')!.set('name', '회원번호2');
      attrsOf(doc, 'e1')!.get('a1')!.set('desc', '동료가 쓴 설명');
    });
    const n0 = calls.length;
    const r = await apply('tmod', eHr, applyBody(p));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.review).toEqual([{ itemId: 'a3', kind: 'attr', entityId: 'e1', why: 'changed', fields: { name: { before: '회원번호', after: '회원번호2' } } }]);
    expect(r.body.applied).toBe(1);
    expect(calls.length).toBe(n0 + 1);
    expect(calls[calls.length - 1]!.payload.items.map((x) => x.itemId)).toEqual(['a1']);
    expect(calls[calls.length - 1]!.baseSeq).toBe((p.body.basis as { srcSeq: number }).srcSeq);
  });

  it('[MD-52] 바꿀 항목 0건(모두 재검토 · 모델 안 바꾸는 처리)이면 200 changeBatchId null — collab에 보내지 않는다', async () => {
    const p = await preview('tmod', eHr, [{ itemId: 'a2', kind: 'attr', action: 'request_term', proposal: { name: '번호고객' } }, { itemId: 'b1', kind: 'attr', action: 'keep_ex', why: '사유' }]);
    await edit(eHr, (doc) => { attrsOf(doc, 'e2')!.get('b1')!.set('name', '번호고객2'); });
    const n0 = calls.length;
    const r = await apply('tmod', eHr, applyBody(p, [{ itemId: 'a2', kind: 'attr', action: 'request_term', proposal: { name: '번호고객' } }, { itemId: 'b1', kind: 'attr', action: 'keep_ex', why: '사유' }]));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ changeBatchId: null, seqFrom: null, seqTo: null, applied: 0, review: [{ itemId: 'b1', why: 'changed' }] });
    expect(calls.length).toBe(n0);
  });

  it('[MD-52] 결과 불명 — 커밋됐으면(change_batches.request_key 또는 같은 requestKey 감사 행) 성공 응답, 아니면 409 CONFLICT_STATE(collab_unavailable — 다시 시도)', async () => {
    let p = await preview('tmod', eHr, [PICKS[0]]);
    mode = { kind: 'unknownCommitted' };
    const ok = await apply('tmod', eHr, applyBody(p, [PICKS[0]!]));
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(ok.body).toMatchObject({ changeBatchId: expect.any(String), seqFrom: 101, seqTo: 101, applied: 1 });
    p = await preview('tmod', eHr, [PICKS[0]]);
    mode = { kind: 'unknownCbOnly' };
    const cbOk = await apply('tmod', eHr, applyBody(p, [PICKS[0]!]));
    expect(cbOk.status, JSON.stringify(cbOk.body)).toBe(200);
    expect(cbOk.body).toMatchObject({ seqFrom: 102, seqTo: 102, applied: 1 });
    const [cbRow] = await pg.db.select({ id: schema.changeBatches.id }).from(schema.changeBatches).where(eq(schema.changeBatches.requestKey, calls[calls.length - 1]!.requestKey));
    expect(cbOk.body.changeBatchId).toBe(cbRow!.id);
    p = await preview('tmod', eHr, [PICKS[0]]);
    mode = { kind: 'unknownNone' };
    expect(await apply('tmod', eHr, applyBody(p, [PICKS[0]!]))).toMatchObject({ status: 409, body: { code: 'CONFLICT_STATE', detail: { reason: 'collab_unavailable' } } });
  });

  it('[MD-52] collab 실패 대응 — locked 409 LOCK_HELD · forbidden 403 FORBIDDEN_STALE_PERMISSION · stale(세대 그대로) 409 CONFLICT_STATE · stale(세대 바뀜) 409 ALIGN_BASIS_CHANGED', async () => {
    const run = async (code: BatchErrorCode) => {
      const p = await preview('tmod', eHr, [PICKS[0]]);
      mode = { kind: 'fail', code };
      return apply('tmod', eHr, applyBody(p, [PICKS[0]!]));
    };
    expect(await run('locked')).toMatchObject({ status: 409, body: { code: 'LOCK_HELD' } });
    expect(await run('forbidden')).toMatchObject({ status: 403, body: { code: 'FORBIDDEN_STALE_PERMISSION' } });
    expect(await run('stale')).toMatchObject({ status: 409, body: { code: 'CONFLICT_STATE', detail: { reason: 'collab_stale' } } });
    expect(await run('confirmed')).toMatchObject({ status: 409, body: { code: 'CONFLICT_STATE' } });
    expect(await run('audit_failed')).toMatchObject({ status: 500, body: { code: 'SERVER_AUDIT_FAILED' } });
    // stale + 그사이 세대가 오름 — API 검사를 지난 요청을 collab이 받기 직전에 사전이 바뀐 경우(가짜 collab이 답하기 전에 세대를 올린다)
    const p = await preview('tmod', eHr, [PICKS[0]]);
    mode = { kind: 'fail', code: 'stale' };
    const h = rpc.listeners('request')[0] as (...x: unknown[]) => void;
    rpc.removeAllListeners('request');
    rpc.on('request', (rq, rs) => { void bumpDict().then(() => h(rq, rs)); });
    try {
      expect(await apply('tmod', eHr, applyBody(p, [PICKS[0]!]))).toMatchObject({ status: 409, body: { code: 'ALIGN_BASIS_CHANGED', detail: { changed: ['dict'] } } });
    } finally {
      rpc.removeAllListeners('request');
      rpc.on('request', h as never);
    }
  });

  it('[MD-52] collab 재검토(503c 응답 확장 review · applied)는 API 재검토와 합친다', async () => {
    const p = await preview('tmod', eHr, [PICKS[0], PICKS[3]]);
    mode = { kind: 'review', ids: ['a3'] };
    // 지금 어댑터(@neodb/model-doc parseBatchReply)는 확장 칸을 버린다 — 503c가 BatchReply에 review · applied를 더하기 전까지는 포트 응답을 그 모양으로 감싸 서비스 합치기를 본다
    // 같은 토큰을 다른 모듈(model-checkpoints · model-imports)도 제공한다 — 이 모듈 인스턴스로 고정(strict)
    const port = api.app.select(StdAlignModule).get<ModelApplyPort>(MODEL_APPLY_PORT, { strict: true });
    const send = port.send.bind(port);
    port.send = async (a, v, rq) => {
      const o = await send(a, v, rq);
      return o.kind === 'ok' ? { kind: 'ok', reply: { ...o.reply, review: [{ id: 'a3', kind: 'attr', why: 'changed' }], applied: 1 } as never } : o;
    };
    let r: Reply;
    try { r = await apply('tmod', eHr, applyBody(p, [PICKS[0]!, PICKS[3]!])); } finally { port.send = send; }
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ applied: 1, review: [{ itemId: 'a3', kind: 'attr', why: 'changed' }] });
  });

  it('[MD-52] 적용 상태 — 결재 중 409 LOCK_HELD · 확정본 409 CONFLICT_STATE · 고정 중 409 CONFLICT_FROZEN · was 빠짐 400', async () => {
    const p = await preview('tmod', eHr, [PICKS[0]]);
    const body = applyBody(p, [PICKS[0]!]);
    await setState(eHr, 'review');
    try { expect(await apply('tmod', eHr, body)).toMatchObject({ status: 409, body: { code: 'LOCK_HELD' } }); } finally { await setState(eHr, 'edit'); }
    await setState(eHr, 'confirmed');
    try { expect(await apply('tmod', eHr, body)).toMatchObject({ status: 409, body: { code: 'CONFLICT_STATE' } }); } finally { await setState(eHr, 'edit'); }
    await pg.owner.db.update(MV).set({ frozenSeq: 1, frozenHash: 'a'.repeat(64), frozenAt: new Date(), frozenBy: 'tmod', freezeKey: 'fk', freezeExpiresAt: new Date(Date.now() + 3600_000) } as never).where(and(eq(MV.areaId, eHr), eq(MV.ver, 1)));
    try { expect(await apply('tmod', eHr, body)).toMatchObject({ status: 409, body: { code: 'CONFLICT_FROZEN' } }); } finally {
      await pg.owner.db.update(MV).set({ frozenSeq: null, frozenHash: null, frozenAt: null, frozenBy: null, freezeKey: null, freezeExpiresAt: null } as never).where(and(eq(MV.areaId, eHr), eq(MV.ver, 1)));
    }
    expect(await apply('tmod', eHr, { basis: body.basis, picks: [{ ...PICKS[0], was: { name: '고객번호' } }] })).toMatchObject({ status: 400, body: { code: 'VALIDATION_REQUIRED_INPUT', field: 'picks[0].was' } });
    expect((await req('POST', `/areas/${eHr}/versions/1/std-align/apply`, { who: 'tmod', body })).status).toBe(400);
  });

  /* ---------- 이름 판정 ---------- */

  it('[MD-52] 이름 판정 — 지금 사전으로 판정 + 제안(사전에 있음 → 그 용어 · 없으면 분해 약어) · 쓰기 없음', async () => {
    const a0 = await auditCount();
    const r = await req('POST', `/areas/${eHr}/versions/1/std-align/judge`, { who: 'tbiz', body: { items: [{ name: '고객번호' }, { entityId: 'e1', name: '번호고객', phys: 'NO_CUST' }, { name: '회원번호' }] } });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.items).toEqual([
      { name: '고객번호', st: 'okapply', code: 'T-HAVE', reason: 'term_unset', cand: null, proposal: { termId: 'T-1', name: '고객번호', phys: 'CUST_NO', domainId: 'D-1' } },
      { entityId: 'e1', name: '번호고객', st: 'comb', code: 'T-COMB', reason: 'term_missing', cand: null, proposal: { termId: null, name: '번호고객', phys: 'NO_CUST', domainId: null } },
      // T-P2-505b 버그 3 — 미등록 단어 행은 제안 없음(목업 181줄) — 옛 기대 ‘회원_NO’는 한글 물리명 결함이었다
      // F-636 — W-UNREG 행도 미등록 단어(cand)를 담는다(판정 규칙 판 3 · PN-33 ‘‘회원’ 미등록’)
      { name: '회원번호', st: 'unreg', code: 'W-UNREG', reason: 'term_missing', cand: '회원', proposal: { termId: null, name: '', phys: '', domainId: null } },
    ]);
    expect(r.body.basis).toMatchObject({ rulesVer: JUDGE_RULES_VER });
    expect(await auditCount()).toBe(a0);
  });

  /* ---------- 투영 재구축 ---------- */

  it('[MD-52] 재구축 — Admin만 202 · 범위 머리를 stale 표시(수) · 감사 1행(관리) · 502 깨우기(*) · 없는 영역 404', async () => {
    const a0 = await auditCount();
    const r = await req('POST', '/judge-projection/rebuild', { who: 'tadm', body: {} });
    expect(r.status, JSON.stringify(r.body)).toBe(202);
    expect(r.body).toMatchObject({ scope: 'all', heads: 1, requestedAt: expect.any(String) });
    expect((await pg.db.select({ state: JH.state }).from(JH).where(eq(JH.areaId, eHr)))[0]!.state).toBe('stale');
    expect(await auditCount()).toBe(a0 + 1);
    const [a] = await pg.db.select().from(AE).where(eq(AE.act, '판정 투영 재구축 요청'));
    expect(a).toMatchObject({ kind: 'admin', actorId: 'tadm', sysCode: null });
    await settle();
    expect(wakes).toContain('*');
    expect((await req('POST', '/judge-projection/rebuild', { who: 'tadm', body: { areaId: eRq } })).body).toMatchObject({ scope: 'area', heads: 0 });
    expect((await req('POST', '/judge-projection/rebuild', { who: 'tadm', body: { areaId: eHr, ver: 1 } })).body).toMatchObject({ scope: 'version' });
    expect((await req('POST', '/judge-projection/rebuild', { who: 'tadm', body: { areaId: randomUUID() } })).status).toBe(404);
    expect((await req('POST', '/judge-projection/rebuild', { who: 'tadm', body: { ver: 1 } })).status).toBe(400);
  });

  /* ---------- 9계정 권한표 ---------- */

  it('[MD-52][ST-R07] 권한표 — 9계정 × 다섯 operation(허용 = 2xx · 거부 = 403 코드)', async () => {
    const p0 = await preview('tmod', eHr, [PICKS[3]]);
    const pickBody = { picks: [PICKS[3]] };
    // [계정, 영역, 목록, 미리보기 · 적용 · 이름 판정, 재구축]
    const T: Array<[string, string, string, string, string]> = [
      ['tmod', eHr, '200', '200', 'FORBIDDEN'], ['tmod', eRq, 'FORBIDDEN_SCOPE', 'FORBIDDEN_SCOPE', 'FORBIDDEN'],
      ['tbiz', eHr, '200', '200', 'FORBIDDEN'], ['tbiz', eRq, '200', 'FORBIDDEN_SCOPE', 'FORBIDDEN'],
      ['tda', eHr, '200', 'FORBIDDEN', 'FORBIDDEN'], ['tview', eHr, '200', 'FORBIDDEN', 'FORBIDDEN'], ['tviewx', eHr, 'FORBIDDEN_SCOPE', 'FORBIDDEN', 'FORBIDDEN'],
      ['town', eHr, '200', 'FORBIDDEN', 'FORBIDDEN'], ['taud', eHr, '200', 'FORBIDDEN', 'FORBIDDEN'], ['tadm', eHr, '200', 'FORBIDDEN', '202'],
    ];
    const got = (r: Reply) => (r.status >= 200 && r.status < 300 ? String(r.status) : r.status === 403 ? String(r.body.code) : `${r.status} ${String(r.body.code)}`);
    const out: string[][] = [];
    for (const [who, area, view, edit2, settings] of T) {
      const p = area === eHr ? p0 : await preview('tmod', area, [PICKS[3]]).then((x) => (x.status === 200 ? x : p0));
      const row = [
        got(await list(who, area)),
        got(await req('POST', `/areas/${area}/versions/1/std-align/preview`, { who, body: pickBody })),
        got(await apply(who, area, applyBody(p, [PICKS[3]!]))),
        got(await req('POST', `/areas/${area}/versions/1/std-align/judge`, { who, body: { items: [{ name: '고객번호' }] } })),
        got(await req('POST', '/judge-projection/rebuild', { who, body: { areaId: area, ver: 1 } })),
      ];
      out.push([who, row.join(' ')]);
      expect(row, `${who} @${area === eHr ? 'ERP' : 'RQMS'}`).toEqual([view, edit2, edit2, edit2, settings]);
    }
    expect(out).toHaveLength(10);
  });

  /* ---------- 수정 1(TP2503b-01 ~ 06) ---------- */

  let eStd = '';
  /** 표준 시험 영역 — 속성 id 순서(z9 · a0 · m5)와 모델 순서가 다르고, 신청 연결 전 · 후 속성 · 엔터티가 있다 */
  async function stdArea(): Promise<string> {
    if (eStd) return eStd;
    const r = await req('POST', '/systems/ERP/areas', { who: 'tadm', body: { name: '표준시험' } });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    eStd = r.body.id as string;
    // 단어 ‘주문’ — 주문고객이 사전 단어로만 이뤄져(용어 없음) 열린 용어 신청을 기다리는 행이 될 수 있게(TP2503b-04)
    await pg.owner.db.insert(schema.words).values({ id: 'W-3', src: 'org', name: '주문', abbr: 'ORD', chosung: '' } as never);
    await pg.owner.db.insert(schema.domains).values({ id: 'D-2', src: 'org', name: '명V100', chosung: '', dataType: 'VARCHAR', length: 100 } as never);
    await edit(eStd, (doc) => {
      initDoc(doc, { systemCode: 'ERP', area: eStd, ver: 1 });
      addEntity(doc, { id: 'f1', name: '거래', phys: 'TB_TR', desc: '거래', attrs: [A('z9', '거래처명', 'Z9'), A('a0', '주문고객', 'A0'), A('m5', '배송고객', 'M5')] });
      addEntity(doc, { id: 'g1', name: '거래처', phys: '', desc: '연결 전', attrs: [] });
      addEntity(doc, { id: 'g2', name: '거래처2', phys: '', desc: '연결 뒤', attrs: [] });
      setAttrStd(doc, 'f1', 'm5', { s: 'req', reqDoc: 'DOC-LINKED' });
      setEntityStd(doc, 'g2', { reqDoc: 'DOC-LINKED' });
    });
    const seq = await maxSeq(eStd);
    const gens = await readJudgeGens(pg.owner.db);
    const at = (itemId: string, name: string, phys: string, st: JudgeAttrRow['st'], code: JudgeAttrRow['code'], s2: JudgeAttrRow['s']): JudgeAttrRow =>
      ({ itemId, entId: 'f1', name, phys, t: 'V', len: 10, scale: null, domainId: null, termId: null, st, code, reason: null, cand: null, s: s2, gone: false, xt: null });
    const ent = (itemId: string, name: string): JudgeEntityRow => ({ itemId, systemCode: 'ERP', name, phys: '', termId: null, st: 'req', code: 'T-WAIT', reason: null });
    await pg.owner.db.transaction((tx) => writeJudgeRows(tx, { areaId: eStd, ver: 1, srcKind: 'work', srcSeq: seq, snapHash: null, gens, rulesVer: JUDGE_RULES_VER, counts: { req: 4, total: 5 } }, {
      // 투영의 s는 신청 연결 여부를 모른다 — a0(연결 전)도 m5(연결 뒤)도 s req
      attrs: [at('z9', '거래처명', 'Z9', 'unreg', 'W-UNREG', 'unreg'), at('a0', '주문고객', 'A0', 'req', 'T-WAIT', 'req'), at('m5', '배송고객', 'M5', 'req', 'T-WAIT', 'req')],
      entities: [{ itemId: 'f1', systemCode: 'ERP', name: '거래', phys: 'TB_TR', termId: null, st: null, code: null, reason: null }, ent('g1', '거래처'), ent('g2', '거래처2')],
    }, [], 'full'));
    return eStd;
  }
  const rows = (r: Reply) => r.body.items as Array<Record<string, unknown>>;

  it('[MD-52] TP2503b-05 속성 순서는 모델 순서(ord) — 안정 id 순이 아니라 · 페이지 나누기 전에 적용', async () => {
    const a = await stdArea();
    const r = await list('tmod', a);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(ids(r)).toEqual(['z9', 'a0', 'm5', 'g1', 'g2']);
    const p1 = await list('tmod', a, '?limit=2');
    expect(ids(p1)).toEqual(['z9', 'a0']);
    expect(ids(await list('tmod', a, `?limit=2&cursor=${p1.body.nextCursor as string}`))).toEqual(['m5', 'g1']);
  });

  it('[MD-52] TP2503b-03 wait_term은 실제 신청 연결(문서 표시)로 — 속성 연결 전 있음 · 뒤 없음 · 엔터티 연결 전 있음 · 뒤 없음', async () => {
    const r = await list('tmod', await stdArea());
    const by = (id: string) => rows(r).find((x) => x.itemId === id)!.actions;
    expect(by('a0')).toEqual(['wait_term', 'keep_ex', 'mark_na']);
    expect(by('m5')).toEqual([]);
    expect(by('g1')).toEqual(['wait_term', 'keep_ex']);
    expect(by('g2')).toEqual([]);
  });

  it('[F-610][MD-52] 목록 wait_term 행의 doc = 진행 중 용어 신청 문서 id(같은 종류 · 같은 이름 · 반려 안 됨 · 먼저 올린 것) — 그 밖 행 · 끝난 · 반려 · 다른 종류 문서는 없음', async () => {
    const a = await stdArea();
    const doc = async (id: string, step: 'da' | 'done', kind: 'term' | 'entity-term', name: string, o: { rejected?: boolean; at?: string } = {}) => pg.owner.db.transaction(async (tx) => {
      await tx.insert(schema.documents).values({ id, type: 'dict', step, line: ['da'], req: 'tmod', key: id, why: '용어 신청', ...(step === 'done' ? { doneAt: new Date() } : {}), ...(o.at ? { createdAt: new Date(o.at) } : {}) } as never);
      await tx.insert(schema.docItems).values({ docId: id, key: `${id}-1`, seq: 1, kind, op: 'add', name, abbr: 'X', ...(o.rejected ? { status: 'rejected', rejectWhy: '중복', rejectedBy: 'tda', rejectedAt: new Date() } : {}) } as never);
    });
    await doc('DOC-F610-A', 'done', 'term', '주문고객', { at: '2026-12-01T00:00:00Z' }); // 끝남
    await doc('DOC-F610-B', 'da', 'term', '주문고객', { rejected: true, at: '2026-12-01T01:00:00Z' }); // 항목 반려
    await doc('DOC-F610-C', 'da', 'entity-term', '주문고객', { at: '2026-12-01T02:00:00Z' }); // 다른 종류
    await doc('DOC-F610-E', 'da', 'term', '주문고객', { at: '2026-12-01T04:00:00Z' }); // 나중에 올린 것
    await doc('DOC-F610-D', 'da', 'term', '주문고객', { at: '2026-12-01T03:00:00Z' }); // ← 이것
    await doc('DOC-F610-G', 'da', 'entity-term', '거래처', { at: '2026-12-01T03:00:00Z' }); // ← 엔터티 g1
    const r = await list('tmod', a);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const by = (id: string) => rows(r).find((x) => x.itemId === id)!;
    expect(by('a0').doc).toBe('DOC-F610-D');
    expect(by('g1').doc).toBe('DOC-F610-G');
    // wait_term이 없는 행(연결된 신청 m5 · g2, 미등록 z9)에는 칸이 없다
    for (const id of ['m5', 'g2', 'z9']) expect(by(id)).not.toHaveProperty('doc');
    // [TPCB1-01] 모델은 보지만 그 신청 문서를 볼 수 없는 계정(신청자 · 결재선 아님) — doc 칸이 없다(§13.2 존재 숨김)
    const hidden = await list('tview', a);
    expect(hidden.status, JSON.stringify(hidden.body)).toBe(200);
    for (const id of ['a0', 'g1']) {
      const row = rows(hidden).find((x) => x.itemId === id)!;
      expect(row.actions).toContain('wait_term');
      expect(row).not.toHaveProperty('doc');
    }
    expect((await req('GET', '/approvals/DOC-F610-D', { who: 'tview' })).status).toBe(404);
    // 받은 doc을 그대로 pick.docId로 — 미리보기가 받아들인다(no_doc 아님)
    const p = await preview('tmod', a, [{ itemId: 'a0', kind: 'attr', action: 'wait_term', docId: by('a0').doc }]);
    expect((p.body.changes as Array<Record<string, unknown>>)[0]!.skip).toBeUndefined();
  });

  it('[F-610][R-28] 목록이 준 신청 문서는 미리보기 · 적용도 받는다 — 다른 시스템 전용 항목은 셋 다 없는 문서와 같다', async () => {
    const a = await stdArea();
    const names = { a0: '주문고객', g1: '거래처' } as const;
    await pg.owner.db.transaction(async (tx) => {
      // 목록 시험이 남긴 신청보다 먼저 올린 것들 — 앞의 둘은 다른 시스템 전용, 셋째가 이 시스템 전용, 넷째가 기관 공통
      for (const [i, sys] of ['RQMS', 'RQMS', 'ERP', null].entries()) {
        const id = `DOC-SC${i}`;
        await tx.insert(schema.documents).values({ id, type: 'dict', step: 'da', line: ['da'], req: 'tmod', key: id, why: '용어 신청', createdAt: new Date(Date.UTC(2026, 10, 1, i)) } as never);
        await tx.insert(schema.docItems).values([{ docId: id, key: `${id}-1`, seq: 1, kind: 'term', op: 'add', name: names.a0, abbr: 'X' }, { docId: id, key: `${id}-2`, seq: 2, kind: 'entity-term', op: 'add', name: names.g1, abbr: 'X' }]
          .map((x) => ({ ...x, after: sys ? { scope: 'system', targetSystem: sys } : null })) as never);
      }
    });
    const kindOf = (id: string) => (id === 'g1' ? 'entity' : 'attr');
    const skipOf = async (itemId: string, docId: string, source?: string) => {
      const picks = [{ itemId, kind: kindOf(itemId), action: 'wait_term', docId }];
      const p = await req('POST', `/areas/${a}/versions/1/std-align/preview`, { who: 'tmod', body: { picks, ...(source ? { source } : {}) } });
      const skip = (p.body.changes as Array<{ skip?: string }>)[0]!.skip ?? null;
      const n0 = calls.length;
      expect((await apply('tmod', a, { ...applyBody(p, picks), ...(source ? { source } : {}) })).status).toBe(200);
      expect(calls.length - n0, '적용도 미리보기와 같다').toBe(skip ? 0 : 1);
      return skip;
    };
    const docs = ['DOC-SC0', 'DOC-SC1', 'DOC-SC2', 'DOC-SC3'];
    try {
      for (const id of ['a0', 'g1'] as const) {
        // 목록이 고른 것 = 미리보기 · 적용이 받는 것 중 가장 먼저 올린 것
        const taken: string[] = [];
        for (const d of docs) if ((await skipOf(id, d)) === null) taken.push(d);
        expect(taken, id).toEqual(['DOC-SC2', 'DOC-SC3']);
        expect(rows(await list('tmod', a)).find((x) => x.itemId === id)!.doc, id).toBe('DOC-SC2');
      }
      expect([await skipOf('a0', 'DOC-SC0', 'wizard'), await skipOf('a0', 'DOC-SC2', 'wizard')]).toEqual(['no_doc', null]);
      // 다른 시스템 전용뿐이면 목록에 문서가 없다
      await pg.owner.pool.query(`delete from appr.doc_items where doc_id in ('DOC-SC2', 'DOC-SC3') or (doc_id like 'DOC-F610-%' and name = any($1))`, [Object.values(names)]);
      for (const id of ['a0', 'g1']) expect(rows(await list('tmod', a)).find((x) => x.itemId === id), id).not.toHaveProperty('doc');
    } finally { await pg.owner.pool.query(`delete from appr.doc_items where doc_id = any($1)`, [docs]); }
  });

  it('[BH-standardize-015][F-740][TPG6F19-03] 신청에 연결된 행(st req · 처리 없음 — 신청자 자기 행)의 doc = 연결 문서(reqDoc)가 진행 중 · 볼 수 있고 · 행과 같은 이름 · 종류의 반려 안 된 추가 항목을 품을 때만(D-057 §2 — rules stdJudge 연결 판정) · 끝나면 · 볼 수 없으면 없음', async () => {
    const a = await stdArea();
    const I = schema.docItems;
    await pg.owner.db.transaction(async (tx) => {
      await tx.insert(schema.documents).values({ id: 'DOC-LINKED', type: 'dict', step: 'da', line: ['da'], req: 'tmod', key: 'DOC-LINKED', why: '용어 신청' } as never);
      // 속성 m5 = 용어 ‘배송고객’ · 엔터티 g2 = 엔터티 용어 ‘거래처2’
      await tx.insert(I).values({ docId: 'DOC-LINKED', key: 'DOC-LINKED-1', seq: 1, kind: 'term', op: 'add', name: '배송고객', abbr: 'X' } as never);
      await tx.insert(I).values({ docId: 'DOC-LINKED', key: 'DOC-LINKED-2', seq: 2, kind: 'entity-term', op: 'add', name: '거래처2', abbr: 'Y' } as never);
    });
    try {
      const r = await list('tmod', a);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      const by = (rs: Reply, id: string) => rows(rs).find((x) => x.itemId === id)!;
      for (const id of ['m5', 'g2']) {
        expect(by(r, id).actions).toEqual([]);
        expect(by(r, id).doc, id).toBe('DOC-LINKED');
      }
      // 종류 다름 — 엔터티 g2의 이름이 엔터티 용어가 아니라 (속성) 용어 항목이면 연결 아님 → g2만 칸 없음
      await pg.owner.db.update(I).set({ kind: 'term' } as never).where(eq(I.key, 'DOC-LINKED-2'));
      const kindOff = await list('tmod', a);
      expect(by(kindOff, 'g2')).not.toHaveProperty('doc');
      expect(by(kindOff, 'm5').doc).toBe('DOC-LINKED');
      await pg.owner.db.update(I).set({ kind: 'entity-term' } as never).where(eq(I.key, 'DOC-LINKED-2'));
      // 항목 반려 — 문서는 진행 중이어도 m5의 항목이 반려면 연결 아님 → m5만 칸 없음
      await pg.owner.db.update(I).set({ status: 'rejected', rejectWhy: '중복', rejectedBy: 'tda', rejectedAt: new Date() } as never).where(eq(I.key, 'DOC-LINKED-1'));
      const rej = await list('tmod', a);
      expect(by(rej, 'm5')).not.toHaveProperty('doc');
      expect(by(rej, 'g2').doc).toBe('DOC-LINKED');
      await pg.owner.db.update(I).set({ status: 'pending', rejectWhy: null, rejectedBy: null, rejectedAt: null } as never).where(eq(I.key, 'DOC-LINKED-1'));
      // 모델은 보지만 그 문서를 볼 수 없는 계정 — 칸 없음(§13.2 존재 숨김)
      const hidden = await list('tview', a);
      for (const id of ['m5', 'g2']) expect(by(hidden, id)).not.toHaveProperty('doc');
      // 끝난 문서(T-ENDED — 목업 169줄 wait 없음)는 칸 없음
      await pg.owner.db.update(schema.documents).set({ step: 'done', doneAt: new Date() } as never).where(eq(schema.documents.id, 'DOC-LINKED'));
      const done = await list('tmod', a);
      for (const id of ['m5', 'g2']) expect(by(done, id)).not.toHaveProperty('doc');
    } finally {
      await pg.owner.db.delete(schema.docItems).where(eq(schema.docItems.docId, 'DOC-LINKED'));
      await pg.owner.db.delete(schema.documents).where(eq(schema.documents.id, 'DOC-LINKED'));
    }
  });

  it('[TPG6F26-01][F-740][BH-model-372] 판정 입력 지문 sig는 해시 — 연결 신청 문서(reqDoc)가 든 행도 응답 본문 어디에도 그 문서 ID가 없다(문서를 볼 수 없는 계정 포함)', async () => {
    const a = await stdArea();
    // worker 투영처럼 판정과 같은 모델에서 지문을 만든다 — m5(속성 · 연결 신청 DOC-LINKED) · g2(엔터티 · 연결 신청 DOC-LINKED)
    const sm5 = attrJudgeSig('거래', { name: '배송고객', phys: 'M5' }, { s: 'req', reqDoc: 'DOC-LINKED' });
    const sg2 = entityJudgeSig({ name: '거래처2', phys: '' }, { reqDoc: 'DOC-LINKED' });
    await pg.owner.db.update(schema.attrIdx).set({ sig: sm5 } as never).where(and(eq(schema.attrIdx.areaId, a), eq(schema.attrIdx.itemId, 'm5')));
    await pg.owner.db.update(schema.entityIdx).set({ sig: sg2 } as never).where(and(eq(schema.entityIdx.areaId, a), eq(schema.entityIdx.itemId, 'g2')));
    try {
      for (const who of ['tview', 'tmod']) {
        const r = await list(who, a);
        expect(r.status, JSON.stringify(r.body)).toBe(200);
        const by = Object.fromEntries(rows(r).map((x) => [x.itemId, x]));
        expect([by.m5!.sig, by.g2!.sig]).toEqual([sm5, sg2]);
        expect(JSON.stringify(r.body)).not.toContain('DOC-LINKED');
      }
    } finally {
      await pg.owner.db.update(schema.attrIdx).set({ sig: null } as never).where(and(eq(schema.attrIdx.areaId, a), eq(schema.attrIdx.itemId, 'm5')));
      await pg.owner.db.update(schema.entityIdx).set({ sig: null } as never).where(and(eq(schema.entityIdx.areaId, a), eq(schema.entityIdx.itemId, 'g2')));
    }
  });

  it('[BH-standardize-015][F-740][TPG6F19-R1-01] 연결 판정은 시스템 DBMS로(투영과 같게) — PostgreSQL 시스템의 물리명 ROWID 속성(Oracle 예약어)도 진행 중 신청에 연결되면 doc 있음', async () => {
    const r0 = await req('POST', '/systems/RQMS/areas', { who: 'tadm', body: { name: '표준시험PG' } });
    expect(r0.status, JSON.stringify(r0.body)).toBe(201);
    const a = r0.body.id as string;
    await edit(a, (doc) => {
      initDoc(doc, { systemCode: 'RQMS', area: a, ver: 1 });
      addEntity(doc, { id: 'p1', name: '배송', phys: 'TB_DLV', desc: '배송', attrs: [A('p5', '배송고객', 'ROWID')] });
      setAttrStd(doc, 'p1', 'p5', { s: 'req', reqDoc: 'DOC-PG' });
    });
    const seq = await maxSeq(a);
    const gens = await readJudgeGens(pg.owner.db);
    await pg.owner.db.transaction((tx) => writeJudgeRows(tx, { areaId: a, ver: 1, srcKind: 'work', srcSeq: seq, snapHash: null, gens, rulesVer: JUDGE_RULES_VER, counts: { req: 1, total: 1 } }, {
      attrs: [{ itemId: 'p5', entId: 'p1', name: '배송고객', phys: 'ROWID', t: 'V', len: 10, scale: null, domainId: null, termId: null, st: 'req', code: 'T-WAIT', reason: null, cand: null, s: 'req', gone: false, xt: null }],
      entities: [{ itemId: 'p1', systemCode: 'RQMS', name: '배송', phys: 'TB_DLV', termId: null, st: null, code: null, reason: null }],
    }, [], 'full'));
    await pg.owner.db.transaction(async (tx) => {
      await tx.insert(schema.documents).values({ id: 'DOC-PG', type: 'dict', step: 'da', line: ['da'], req: 'tmod', key: 'DOC-PG', why: '용어 신청' } as never);
      await tx.insert(schema.docItems).values({ docId: 'DOC-PG', key: 'DOC-PG-1', seq: 1, kind: 'term', op: 'add', name: '배송고객', abbr: 'X' } as never);
      await tx.insert(schema.userSystems).values({ userId: 'tmod', systemCode: 'RQMS' });
    });
    try {
      const r = await list('tmod', a);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      const p5 = rows(r).find((x) => x.itemId === 'p5')!;
      expect(p5.actions).toEqual([]);
      expect(p5.doc).toBe('DOC-PG');
    } finally {
      await pg.owner.db.delete(schema.userSystems).where(and(eq(schema.userSystems.userId, 'tmod'), eq(schema.userSystems.systemCode, 'RQMS')));
      await pg.owner.db.delete(schema.docItems).where(eq(schema.docItems.docId, 'DOC-PG'));
      await pg.owner.db.delete(schema.documents).where(eq(schema.documents.id, 'DOC-PG'));
    }
  });

  it('[BH-standardize-068][F-740] 신청 문서가 완료된 행(T-DONE) — 미리보기 apply_term은 막지 않고 용어 값 · 표준 · 연결 문서 지움(목업 standardize.html 467 ~ 480)', async () => {
    const a = await stdArea();
    await pg.owner.db.transaction(async (tx) => {
      await tx.insert(schema.documents).values({ id: 'DOC-LINKED', type: 'dict', step: 'done', line: ['da'], req: 'tmod', key: 'DOC-LINKED', why: '용어 신청', doneAt: new Date() } as never);
      await tx.insert(schema.docItems).values({ docId: 'DOC-LINKED', key: 'DOC-LINKED-1', seq: 1, kind: 'term', op: 'add', name: '배송고객', abbr: 'DLV_CUST' } as never);
      await tx.insert(schema.terms).values({ id: 'T-DLV', src: 'org', name: '배송고객', abbr: 'DLV_CUST', chosung: '', domainId: 'D-2' } as never);
    });
    try {
      const p = await preview('tmod', a, [{ itemId: 'm5', kind: 'attr', action: 'apply_term', termId: 'T-DLV' }]);
      expect(p.status, p.raw).toBe(200);
      const c = (p.body.changes as Array<Record<string, unknown>>)[0]!;
      expect(c.skip, p.raw).toBeUndefined();
      expect(c.fields).toMatchObject({ phys: { before: 'M5', after: 'DLV_CUST' }, term: { after: 'T-DLV' }, s: { before: 'req', after: 'ok' }, doc: { before: 'DOC-LINKED', after: null } });
    } finally {
      await pg.owner.db.delete(schema.docItems).where(eq(schema.docItems.docId, 'DOC-LINKED'));
      await pg.owner.db.delete(schema.documents).where(eq(schema.documents.id, 'DOC-LINKED'));
      await pg.owner.db.delete(schema.terms).where(eq(schema.terms.id, 'T-DLV'));
    }
  });

  it('[F-696][TP6302c-02] 이미 T-DLV로 연결된 속성에 apply_term T-DLV — 바뀌지 않는 term은 set에 없어도 지금 용어의 참조 서명을 싣는다', async () => {
    const a = await stdArea();
    await pg.owner.db.transaction(async (tx) => {
      await tx.insert(schema.documents).values({ id: 'DOC-LINKED', type: 'dict', step: 'done', line: ['da'], req: 'tmod', key: 'DOC-LINKED', why: '용어 신청', doneAt: new Date() } as never);
      await tx.insert(schema.docItems).values({ docId: 'DOC-LINKED', key: 'DOC-LINKED-1', seq: 1, kind: 'term', op: 'add', name: '배송고객', abbr: 'DLV_CUST' } as never);
      await tx.insert(schema.terms).values({ id: 'T-DLV', src: 'org', name: '배송고객', abbr: 'DLV_CUST', chosung: '', domainId: 'D-2' } as never);
    });
    await edit(a, (doc) => setAttrStd(doc, 'f1', 'm5', { term: 'T-DLV' }));
    try {
      const pick = { itemId: 'm5', kind: 'attr', action: 'apply_term', termId: 'T-DLV' };
      const p = await preview('tmod', a, [pick]);
      expect(p.status, p.raw).toBe(200);
      const c = (p.body.changes as Array<Record<string, unknown>>)[0]!;
      expect(c.skip, p.raw).toBeUndefined();
      expect(c.fields).not.toHaveProperty('term');
      const n = calls.length;
      const r = await apply('tmod', a, applyBody(p, [pick]));
      expect(r.status, r.raw).toBe(200);
      expect(calls.length).toBe(n + 1);
      const item = calls[calls.length - 1]!.payload.items[0]!;
      expect(item.set).not.toHaveProperty('term');
      expect(item.sig).toEqual(termSigHash({ term: { id: 'T-DLV', ver: 1 }, words: [], dom: { id: 'D-2', ver: 1 } }));
    } finally {
      await edit(a, (doc) => setAttrStd(doc, 'f1', 'm5', { term: null }));
      await pg.owner.db.delete(schema.docItems).where(eq(schema.docItems.docId, 'DOC-LINKED'));
      await pg.owner.db.delete(schema.documents).where(eq(schema.documents.id, 'DOC-LINKED'));
      await pg.owner.db.delete(schema.terms).where(eq(schema.terms.id, 'T-DLV'));
    }
  });

  it('[BH-standardize-068][TPG6F19-04] 엔터티 T-DONE 행 apply_term — 미리보기가 물리명 · 용어와 함께 연결 문서(doc)를 지운다(목업 model.html 2750) · 반영 뒤 다시 판정하면 승인 완료(T-DONE)에서 빠진다', async () => {
    const a = await stdArea();
    await pg.owner.db.transaction(async (tx) => {
      await tx.insert(schema.documents).values({ id: 'DOC-LINKED', type: 'dict', step: 'done', line: ['da'], req: 'tmod', key: 'DOC-LINKED', why: '용어 신청', doneAt: new Date() } as never);
      await tx.insert(schema.docItems).values({ docId: 'DOC-LINKED', key: 'DOC-LINKED-1', seq: 1, kind: 'entity-term', op: 'add', name: '거래처2', abbr: 'TRDR2' } as never);
      await tx.insert(schema.entityTerms).values({ id: 'ET-TRDR2', src: 'org', name: '거래처2', abbr: 'TRDR2', chosung: '' } as never);
    });
    try {
      const p = await preview('tmod', a, [{ itemId: 'g2', kind: 'entity', action: 'apply_term', termId: 'ET-TRDR2' }]);
      expect(p.status, p.raw).toBe(200);
      const c = (p.body.changes as Array<Record<string, unknown>>)[0]!;
      expect(c.skip, p.raw).toBeUndefined();
      expect(c.fields).toMatchObject({ phys: { after: 'TRDR2' }, term: { after: 'ET-TRDR2' }, doc: { before: 'DOC-LINKED', after: null } });
      // 반영 뒤 다시 판정(요약 left — 같은 변경을 메모리 모델에 반영해 다시 판정한 값)에 승인 완료(T-DONE) 행이 남지 않는다
      const { model } = await loadWorkModel(pg.db as never, a, 1);
      const changes = [c] as never;
      const after = applyChanges(model, changes);
      expect(after.extra?.entities?.g2?.reqDoc).toBeUndefined();
      const { docs } = await loadStdJudgeInput(pg.db as never, model);
      const ent = (m: typeof model) => stdJudge(m, { entries: [{ id: 'ET-TRDR2', kind: 'entity-term', name: '거래처2', abbr: 'TRDR2', ver: 1, status: 'active' }], open: [] }, { policy: defaultCheckPolicy(), docs }).find((r) => r.entRow && r.e === 'g2');
      expect(ent(model)?.code).toBe('T-DONE');
      expect(ent(after)?.code).not.toBe('T-DONE');
    } finally {
      await pg.owner.db.delete(schema.docItems).where(eq(schema.docItems.docId, 'DOC-LINKED'));
      await pg.owner.db.delete(schema.documents).where(eq(schema.documents.id, 'DOC-LINKED'));
      await pg.owner.db.delete(schema.entityTerms).where(eq(schema.entityTerms.id, 'ET-TRDR2'));
    }
  });

  it('[F-950][MD-52] 엔터티 행(E-NAME)의 용어 신청 — 목록 처리에 request_term이 있으면 미리보기도 건너뛰지 않는다(not_allowed 아님)', async () => {
    expect((await writeProjection(eHr)).written).toBeGreaterThan(0);
    const l = await list('tmod', eHr);
    expect((l.body.items as Array<Record<string, unknown>>).find((x) => x.itemId === 'e1')).toMatchObject({ kind: 'entity', actions: ['request_term', 'keep_ex'] });
    const p = await preview('tmod', eHr, [{ itemId: 'e1', kind: 'entity', action: 'request_term', proposal: { name: '고객', phys: 'CUST' } }]);
    expect(p.status, p.raw).toBe(200);
    const c = (p.body.changes as Array<Record<string, unknown>>)[0]!;
    expect(c, p.raw).toMatchObject({ itemId: 'e1', kind: 'entity', action: 'request_term' });
    expect(c.skip, p.raw).toBeUndefined();
    expect((p.body.summary as { dictRequests: number }).dictRequests).toBe(1);
  });

  it('[F-711][MD-54] 테이블명이 있는 엔터티 행 — 미리보기 · 적용이 예외로 표시를 처리한다(건너뛰지 않음)', async () => {
    const pick = { itemId: 'e2', kind: 'entity', action: 'keep_ex', why: '외부 연계 테이블' };
    const p = await preview('tmod', eHr, [pick]);
    expect(p.status, p.raw).toBe(200);
    const c = (p.body.changes as Array<Record<string, unknown>>)[0]!;
    expect(c.skip, p.raw).toBeUndefined();
    expect(c.fields).toMatchObject({ s: { before: null, after: 'ex' }, why: { after: '외부 연계 테이블' } });
    const none = await preview('tmod', eHr, [{ itemId: 'a2', kind: 'attr', action: 'request_term', proposal: { name: '번호고객', phys: 'NO_CUST' } }]);
    expect((p.body.summary as { left: number }).left).toBe((none.body.summary as { left: number }).left - 1);
    const n = calls.length;
    const r = await apply('tmod', eHr, applyBody(p, [pick]));
    expect(r.status, r.raw).toBe(200);
    expect(r.body.applied).toBe(1);
    expect(calls.slice(n).map((x) => x.payload.items.map((i) => [i.kind, i.itemId, i.set]))).toEqual([[['entity', 'e2', { s: 'ex', why: '외부 연계 테이블' }]]]);
  });

  it('[F-948][F-951] 목록 행의 신청 문서 번호(볼 수 있는 문서만) · 머리의 모델 검증 막음 · 경고 수', async () => {
    const a = await stdArea();
    const set = (code: string, st: string, cand: string | null = null) => pg.owner.pool.query("update model.attr_idx set code = $2, st = $3, cand = $4 where area_id = $1 and item_id = 'm5'", [a, code, st, cand]);
    await pg.owner.db.transaction(async (tx) => {
      await tx.insert(schema.documents).values({ id: 'DOC-LINKED', type: 'dict', step: 'withdrawn', line: ['da'], req: 'tmod', key: 'DOC-LINKED', why: '용어 신청', doneAt: new Date() } as never);
      await tx.insert(schema.docItems).values({ docId: 'DOC-LINKED', key: 'DOC-LINKED-1', seq: 1, kind: 'term', op: 'add', name: '배송고객', abbr: 'X' } as never);
      await tx.insert(schema.documents).values({ id: 'DOC-WORD', type: 'dict', step: 'da', line: ['da'], req: 'tmod', key: 'DOC-WORD', why: '단어 신청' } as never);
      await tx.insert(schema.docItems).values({ docId: 'DOC-WORD', key: 'DOC-WORD-1', seq: 1, kind: 'word', op: 'add', name: '배송', abbr: 'DLV' } as never);
    });
    const m5 = async (who: string) => { const r = await list(who, a); expect(r.status, r.raw).toBe(200); return rows(r).find((x) => x.itemId === 'm5')!; };
    try {
      await set('T-ENDED', 'comb');
      expect(await m5('tmod')).toMatchObject({ docId: 'DOC-LINKED', candSt: null, rule: null });
      expect((await m5('tmod'))).not.toHaveProperty('doc');
      expect((await m5('tview')).docId).toBeNull(); // 문서를 볼 수 없는 계정
      await set('W-PEND', 'unreg', '배송');
      expect((await m5('tmod')).docId).toBe('DOC-WORD');
      expect((await m5('tview')).docId).toBeNull();
      await set('T-COMB', 'comb');
      expect((await m5('tmod')).docId).toBeNull();
      const head = (await list('tmod', a)).body.head as { check: { block: number; warn: number } };
      expect(head.check).toEqual({ block: expect.any(Number), warn: expect.any(Number) });
      expect(head.check.block).toBeGreaterThan(0); // PK 없음 · 표준 아님
    } finally {
      await set('T-WAIT', 'req');
      for (const id of ['DOC-LINKED', 'DOC-WORD']) {
        await pg.owner.db.delete(schema.docItems).where(eq(schema.docItems.docId, id));
        await pg.owner.db.delete(schema.documents).where(eq(schema.documents.id, id));
      }
    }
  });

  it('[MD-42][D-129][F-1312] 판정 투영을 읽을 때 후보 상태를 겹친다 — 후보 등록 직후 재판정 없이 W-CAND · 반려 뒤 W-UNREG, 저장 값 · 판정 세대는 그대로(엑셀 검증 무효 없음)', async () => {
    expect((await writeProjection(eHr)).written).toBeGreaterThan(0);
    await pg.owner.pool.query("update model.attr_idx set cand = '회원' where area_id = $1 and item_id = 'a3'", [eHr]);
    const a3 = async (who = 'tmod') => { const r = await list(who, eHr); expect(r.status, r.raw).toBe(200); return (r.body.items as Array<Record<string, unknown>>).find((x) => x.itemId === 'a3')!; };
    const stored = async () => (await pg.owner.pool.query<{ code: string; st: string }>("select code, st from model.attr_idx where area_id = $1 and item_id = 'a3'", [eHr])).rows[0];
    const gens0 = await readJudgeGens(pg.owner.db);
    expect(await a3()).toMatchObject({ st: 'unreg', code: 'W-UNREG', cand: '회원', candSt: null, actions: expect.arrayContaining(['cand_register']) });
    let candId = '', docId = '';
    const candRev = async () => Number((await req('GET', `/candidates/${candId}`, { who: 'tda' })).body.rev);
    const docAct = async (id: string, kind: string, body: unknown) => {
      const rv = Number((await req('GET', `/approvals/${id}`, { who: 'tda' })).body.rev);
      const r = await api.app.inject({ method: 'POST', url: `/api/v1/approvals/${id}/${kind}`, headers: { 'if-match': String(rv) }, cookies: { neodb_sid: ck.tda! }, payload: body as object });
      expect(r.statusCode, r.body).toBe(200);
    };
    try {
      const reg = await api.app.inject({ method: 'POST', url: '/api/v1/candidates', headers: { 'idempotency-key': `k-${randomUUID()}` }, cookies: { neodb_sid: ck.tmod! },
        payload: { items: [{ kind: 'word', name: '회원', abbr: '', why: '', places: [{ areaId: eHr, ver: 1, entId: 'e1', entName: '고객', attrId: 'a3', attrName: '회원번호' }] }] } });
      expect(reg.statusCode, reg.body).toBe(200);
      candId = (reg.json() as { items: Array<{ candidate: { id: string } }> }).items[0]!.candidate.id;
      // ① 후보 발생 위치가 다른 영역에만 있어도 이름으로 찾은 후보 상태를 싣는다(발생 위치를 다른 영역으로 옮겨 둔다)
      await pg.owner.pool.query('update dict.candidate_places set area_id = $2 where cand_id = $1', [candId, eRq]);
      // 등록 직후 — 재판정 없이(머리 fresh 그대로) W-CAND · 후보 상태(대기)
      const after = await list('tmod', eHr);
      expect(after.body.head).toMatchObject({ stale: false });
      expect(await a3()).toMatchObject({ st: 'unreg', code: 'W-CAND', cand: '회원', candSt: 'open', docId: null });
      // ?st=unreg 거르기는 그대로(W-CAND도 st unreg)
      expect(ids(await list('tmod', eHr, '?st=unreg'))).toEqual(['a3']);
      // 저장 값 · 세대는 바뀌지 않는다(D-109 ② — 엑셀 검증 무효 없음)
      expect(await stored()).toEqual({ code: 'W-UNREG', st: 'unreg' });
      expect(await readJudgeGens(pg.owner.db)).toEqual(gens0);
      // ②③ 신청 전환 중 — W-PEND · candSt = 후보 상태(converting — 화면 ‘· 후보’) · docId는 볼 수 있는 사람에게만
      const sb = await req('POST', '/approvals', { who: 'tda', key: `k-${randomUUID()}`, body: { type: 'dict', basket: `d129-${randomUUID().slice(0, 8)}`, title: '후보 전환', why: '후보 전환',
        items: [{ key: 'w-회원', kind: 'word', op: 'add', name: '회원', abbr: 'MBR', after: { eng: 'Member', description: '회원 설명' } }], candLinks: [{ candId, itemKey: 'w-회원' }] } });
      expect(sb.status, sb.raw).toBe(201);
      docId = sb.body.id as string;
      expect(await a3('tda')).toMatchObject({ st: 'unreg', code: 'W-PEND', cand: '회원', candSt: 'converting', docId });
      expect((await a3('tview')).docId).toBeNull();
      expect(await stored()).toEqual({ code: 'W-UNREG', st: 'unreg' });
      // 회수하면 후보는 다시 대기 → W-CAND
      await docAct(docId, 'withdraw', { why: '회수' });
      expect(await a3('tda')).toMatchObject({ code: 'W-CAND', candSt: 'open', docId: null });
      // 반려 — 살아 있는 후보가 없으니 다시 W-UNREG
      const rj = await api.app.inject({ method: 'POST', url: `/api/v1/candidates/${candId}/reject`, headers: { 'if-match': String(await candRev()) }, cookies: { neodb_sid: ck.tda! }, payload: { why: '쓰지 않는 말' } });
      expect(rj.statusCode, rj.body).toBe(200);
      expect(await a3()).toMatchObject({ st: 'unreg', code: 'W-UNREG', cand: '회원', candSt: null, actions: expect.arrayContaining(['cand_register']) });
      expect(await stored()).toEqual({ code: 'W-UNREG', st: 'unreg' });
    } finally {
      await pg.owner.pool.query("update model.attr_idx set cand = null where area_id = $1 and item_id = 'a3'", [eHr]);
      if (candId) {
        await pg.owner.pool.query('delete from dict.candidate_places where cand_id = $1', [candId]);
        await pg.owner.pool.query('delete from dict.candidates where id = $1', [candId]);
      }
    }
  });

  it('[TP4002-R11][D-129] 후보에서 온 W-PEND의 docId는 후보에 연결된 문서 — 신청 항목의 원문 표기가 달라도(대소문자 — 정규화로 같음, 전각은 단어명 검사가 막음) 볼 수 있는 사람에게 나오고 못 보는 사람에게는 null', async () => {
    expect((await writeProjection(eHr)).written).toBeGreaterThan(0);
    const raw = 'ab회원', other = 'AB회원';
    await pg.owner.pool.query('update model.attr_idx set cand = $2 where area_id = $1 and item_id = \'a3\'', [eHr, raw]);
    const a3 = async (who: string) => { const r = await list(who, eHr); expect(r.status, r.raw).toBe(200); return (r.body.items as Array<Record<string, unknown>>).find((x) => x.itemId === 'a3')!; };
    let candId = '';
    try {
      const reg = await api.app.inject({ method: 'POST', url: '/api/v1/candidates', headers: { 'idempotency-key': `k-${randomUUID()}` }, cookies: { neodb_sid: ck.tmod! },
        payload: { items: [{ kind: 'word', name: raw, abbr: '', why: '', places: [{ areaId: eHr, ver: 1, entId: 'e1', entName: '고객', attrId: 'a3', attrName: '회원번호' }] }] } });
      expect(reg.statusCode, reg.body).toBe(200);
      candId = (reg.json() as { items: Array<{ candidate: { id: string } }> }).items[0]!.candidate.id;
      const sb = await req('POST', '/approvals', { who: 'tda', key: `k-${randomUUID()}`, body: { type: 'dict', basket: `r11-${randomUUID().slice(0, 8)}`, title: '후보 전환', why: '후보 전환',
        items: [{ key: 'w-r11', kind: 'word', op: 'add', name: other, abbr: 'ABMBR', after: { eng: 'AbMember', description: '표기 다른 신청' } }], candLinks: [{ candId, itemKey: 'w-r11' }] } });
      expect(sb.status, sb.raw).toBe(201);
      const docId = sb.body.id as string;
      // 후보는 그 문서에 연결되어 전환 중
      expect((await pg.owner.pool.query<{ doc_id: string }>('select doc_id from dict.candidates where id = $1', [candId])).rows[0]!.doc_id).toBe(docId);
      expect(await a3('tda')).toMatchObject({ code: 'W-PEND', cand: raw, candSt: 'converting', docId });
      expect((await a3('tview')).docId).toBeNull();
    } finally {
      await pg.owner.pool.query("update model.attr_idx set cand = null where area_id = $1 and item_id = 'a3'", [eHr]);
      if (candId) {
        await pg.owner.pool.query('delete from dict.candidate_places where cand_id = $1', [candId]);
        await pg.owner.pool.query('delete from dict.candidates where id = $1', [candId]);
      }
    }
  });

  it('[F-637][F-481] 머리의 모델 검증 수 — [물리에 반영] 직후에는 반영 대기가 없고(관계의 개수 · 필수 표시 포함), 바꾸면 그만큼만 는다', async () => {
    const r = await req('POST', '/systems/ERP/areas', { who: 'tadm', body: { name: '반영직후' } });
    const a = r.body.id as string;
    await edit(a, (doc) => {
      initDoc(doc, { systemCode: 'ERP', area: a, ver: 1 });
      addEntity(doc, { id: 'p1', name: '고객', phys: 'TB_CUST', desc: '고객의 기본 정보를 담는 엔터티', attrs: [{ ...A('k1', '고객번호', 'CUST_NO'), pk: true, nn: true }] });
      addEntity(doc, { id: 'p2', name: '주문', phys: 'TB_ORD', desc: '주문의 기본 정보를 담는 엔터티', attrs: [{ ...A('k2', '번호', 'NO'), pk: true, nn: true }, A('k3', '고객번호', 'CUST_NO')] });
      addRelation(doc, { id: 'r1', from: 'p1', to: 'p2', kind: 'nonid', card: '1n', opt: 'may', fk: [{ child: 'k3', parent: 'k1' }] });
    });
    await writeProjection(a);
    const check = async () => { const x = await list('tmod', a); expect(x.status, x.raw).toBe(200); return (x.body.head as { check: { block: number; warn: number } }).check; };
    const before = await check();
    const doc = await replay(a, 1);
    const snap = physSnapshotOf(doc), hash = createHash('sha256').update(JSON.stringify(snap)).digest('hex');
    expect(snap.relations[0]).toMatchObject({ card: '1n', opt: 'may' });
    await pg.owner.db.insert(schema.physBases).values({ areaId: a, ver: 1, hash, body: JSON.parse(JSON.stringify(snap)) as Record<string, unknown>, by: 'tmod' });
    await edit(a, (d) => { reflectToPhys(d, { hash, by: 'tmod' }); });
    expect(await check()).toEqual(before);
    await edit(a, (d) => { attrsOf(d, 'p2')!.get('k2')!.set('phys', 'ORD_NO'); });
    expect(await check()).toEqual({ ...before, block: before.block + 1 });
  });

  it('[F-637] T-P3-804 — 머리의 모델 검증 수에 개인정보 경고(고유식별 도메인인데 암호화 없음)가 든다 · 남의 시스템 전용 도메인은 보지 않는다(R-28)', async () => {
    const a = (await req('POST', '/systems/ERP/areas', { who: 'tadm', body: { name: '개인정보머리' } })).body.id as string;
    const dom = (id: string, name: string, o: object) => pg.owner.db.insert(schema.domains).values({ id, src: 'org', name, chosung: '', dataType: 'VARCHAR', privacyKind: 'unique', ...o } as never);
    await dom('D-804H', '고유식별머리', {});
    await dom('D-804X', '남의머리', { scope: 'system', targetSystem: 'NOSYS' });
    await edit(a, (doc) => {
      initDoc(doc, { systemCode: 'ERP', area: a, ver: 1 });
      addEntity(doc, { id: 'p1', name: '고객', phys: 'TB_CUST', desc: '고객의 기본 정보를 담는 엔터티', attrs: [{ ...A('k1', '고객번호', 'CUST_NO'), pk: true, nn: true }] });
    });
    await writeProjection(a);
    const check = async () => { const x = await list('tmod', a); expect(x.status, x.raw).toBe(200); return (x.body.head as { check: { block: number; warn: number } }).check; };
    const set = (d: string | null) => edit(a, (doc) => { attrsOf(doc, 'p1')!.get('k1')!.set('dom', d); });
    const none = await check();
    await set('D-804X');
    expect(await check()).toEqual(none);
    await set('D-804H');
    expect(await check()).toEqual({ ...none, warn: none.warn + 1 });
  });

  it('[F-637][MD-42] 후보 대기열 단어 행(W-CAND)의 candSt = 지금 후보 상태, 그 밖 행은 null', async () => {
    const a = await stdArea();
    const set = (code: string, st: string, cand: string | null) => pg.owner.pool.query("update model.attr_idx set code = $2, st = $3, cand = $4 where area_id = $1 and item_id = 'z9'", [a, code, st, cand]);
    const [c] = await pg.owner.db.insert(schema.candidates).values({ kind: 'word', name: '거래처명', nameKey: '거래처명', abbr: 'X', why: '없음', createdBy: 'tmod' } as never).returning({ id: schema.candidates.id });
    const get = async (who: string, id = 'z9') => rows(await list(who, a)).find((x) => x.itemId === id)!.candSt;
    try {
      await set('W-CAND', 'unreg', '거래처명');
      expect(await get('tmod')).toBe('open');
      expect(await get('tview')).toBe('open'); // 후보 큐는 모든 역할이 본다(dict.view)
      expect(await get('tmod', 'a0')).toBeNull();
      await pg.owner.db.delete(schema.candidates).where(eq(schema.candidates.id, c!.id));
      expect(await get('tmod')).toBeNull();
      // 같은 이름의 용어 후보는 단어 후보가 아니다
      await pg.owner.db.insert(schema.candidates).values({ kind: 'term', name: '거래처명', nameKey: '거래처명', abbr: 'X', why: '없음', createdBy: 'tmod' } as never);
      expect(await get('tmod')).toBeNull();
    } finally {
      await pg.owner.db.delete(schema.candidates).where(eq(schema.candidates.name, '거래처명'));
      await set('W-UNREG', 'unreg', null);
    }
  });

  it('[TPCB1-R1-01][F-610] 인증 뒤 사용자 행이 사라진 actor(삭제)는 요청 시작 때 값으로 판정하지 않는다 — 신청 문서 id 없음(결재 상세와 같음)', async () => {
    await stdArea();
    // 사라지기 전 요청 시작 시점의 actor — 그 문서의 신청자라 옛 값으로는 볼 수 있다
    const ghost = { id: 'tghost', name: '사라진 계정', roles: ['modeler'], systems: ['ERP'], areas: [], status: 'active', kind: 'in', pwTemp: false } as never;
    await pg.owner.db.transaction(async (tx) => {
      await tx.insert(schema.documents).values({ id: 'DOC-R1-01', type: 'dict', step: 'da', line: ['da'], req: 'tghost', key: 'DOC-R1-01', why: '용어 신청', createdAt: new Date('2026-11-01T00:00:00Z') } as never);
      await tx.insert(schema.docItems).values({ docId: 'DOC-R1-01', key: 'DOC-R1-01-1', seq: 1, kind: 'term', op: 'add', name: '고스트용어', abbr: 'X' } as never);
    });
    expect((await pg.db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.id, 'tghost'))).length).toBe(0);
    const got = await openTermDocs(pg.db as never, { actor: ghost, system: 'ERP' }, [{ kind: 'term', name: '고스트용어' }]);
    expect(got.size).toBe(0);
  });

  it('[MD-52] TP2503b-06 사전에 없는 용어 제안의 도메인 — 분류어(명 → 명V100)로 추정해 지금 사전 id로', async () => {
    const r = await list('tmod', await stdArea());
    // T-P2-505b 버그 3 — 미등록 단어 행(z9 · a3 W-UNREG)은 제안 없음(목업 181줄 pr dom '' — 도메인 추정은 조합 가능 행 몫, 목업 177줄 U-14)
    expect(rows(r).find((x) => x.itemId === 'z9')!.proposal).toEqual({ termId: null, name: '', phys: '', domainId: null });
    expect(rows(await list('tmod', eHr)).find((x) => x.itemId === 'a3')!.proposal).toEqual({ termId: null, name: '', phys: '', domainId: null });
    // 조합 가능(사전에 없는 용어 · 단어는 모두 있음) — 분류어(번호 → 번호V20)로 추정해 지금 사전 id로
    const j = await req('POST', `/areas/${eHr}/versions/1/std-align/judge`, { who: 'tmod', body: { items: [{ name: '번호고객번호' }] } });
    expect((j.body.items as Array<Record<string, unknown>>)[0]).toMatchObject({ st: 'comb', proposal: { termId: null, name: '번호고객번호', phys: 'NO_CUST_NO', domainId: 'D-1' } });
  });

  it('[MD-52] TP2503b-04 wait_term docId는 진행 중 사전 신청 + 같은 종류 · 같은 이름 용어 항목일 때만 — 아니면 skip no_doc', async () => {
    const a = await stdArea();
    const doc = (id: string, step: 'da' | 'done', kind: 'term' | 'entity-term', name: string) => pg.owner.db.transaction(async (tx) => {
      await tx.insert(schema.documents).values({ id, type: 'dict', step, line: ['da'], req: 'tmod', key: id, why: '용어 신청', ...(step === 'done' ? { doneAt: new Date() } : {}) } as never);
      await tx.insert(schema.docItems).values({ docId: id, key: `${id}-1`, seq: 1, kind, op: 'add', name, abbr: 'ORD_CUST' } as never);
    });
    await doc('DOC-W1', 'da', 'term', '주문고객');
    await doc('DOC-W2', 'da', 'entity-term', '주문고객');
    await doc('DOC-W3', 'done', 'term', '주문고객');
    await doc('DOC-W4', 'da', 'term', '다른용어');
    const pick = (docId: string) => ({ itemId: 'a0', kind: 'attr', action: 'wait_term', docId });
    const r = await preview('tmod', a, [pick('DOC-W1'), pick('DOC-NONE'), pick('DOC-W2'), pick('DOC-W3'), pick('DOC-W4')]);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const ch = r.body.changes as Array<Record<string, unknown>>;
    expect(ch[0]).toMatchObject({ action: 'wait_term', fields: { s: { before: null, after: 'req' }, doc: { before: null, after: 'DOC-W1' } } });
    expect(ch[0]!.skip).toBeUndefined();
    expect(ch.slice(1).map((c) => c.skip)).toEqual(['no_doc', 'no_doc', 'no_doc', 'no_doc']);
  });

  it('[MD-52] TP2503b-02 결과 불명 뒤 늦은 커밋 — 같은 키 · 같은 본문 = 같은 결과(같은 묶음) · 같은 키 · 다른 본문 = 409 CONFLICT_DUPLICATE(원본 재계산 전에)', async () => {
    const p = await preview('tmod', eHr, [PICKS[0], PICKS[3]]);
    const body = applyBody(p, [PICKS[0]!, PICKS[3]!]);
    const key = `k-${randomUUID()}`;
    mode = { kind: 'unknownNone' };
    expect(await apply('tmod', eHr, body, key)).toMatchObject({ status: 409, body: { code: 'CONFLICT_STATE', detail: { reason: 'collab_unavailable' } } });
    const sent = calls[calls.length - 1]!;
    // 늦은 커밋(collab 묶음 트랜잭션): change_batches.request_key + 같은 트랜잭션 감사 행(after = API가 보낸 after + 결과 칸)
    const cbId = randomUUID();
    await pg.owner.db.transaction(async (tx) => {
      await tx.insert(schema.changeBatches).values({ id: cbId, areaId: eHr, ver: 1, kind: 'bulk', by: 'tmod', seqFrom: 110, seqTo: 110, requestKey: sent.requestKey } as never);
      await insertAudit(tx, { actor: { id: 'tmod', name: '시험 tmod' }, ip: null, kind: 'work', act: sent.audit.act, target: sent.audit.target, why: sent.audit.why, sysCode: 'ERP', before: null,
        after: { ...(sent.audit.after ?? {}), changeBatchId: cbId, seqFrom: 110, seqTo: 110 } as never });
    });
    // 그사이 원본이 바뀌어도(동료 편집) 재계산하지 않고 커밋된 결과를 돌려준다
    await edit(eHr, (doc) => { attrsOf(doc, 'e1')!.get('a1')!.set('name', '고객번호9'); });
    // TP2505b-01 — 502가 아직 늦은 커밋(110)을 반영하지 않은 fresh 머리
    await writeProjection(eHr);
    expect((await list('tmod', eHr)).body.head).toMatchObject({ state: 'fresh', stale: false });
    mode = { kind: 'ok' };
    const n0 = calls.length;
    const again = await apply('tmod', eHr, body, key);
    expect(again.status, JSON.stringify(again.body)).toBe(200);
    expect(again.body).toMatchObject({ changeBatchId: cbId, seqFrom: 110, seqTo: 110, applied: 2, review: [] });
    // 늦은 커밋을 찾아 준 200도 같은 표시를 거친다 — 직후 목록 · DB 머리 stale
    expect((await list('tmod', eHr)).body.head).toMatchObject({ state: 'stale', stale: true });
    expect((await pg.db.select({ state: JH.state }).from(JH).where(and(eq(JH.areaId, eHr), eq(JH.ver, 1))))[0]!.state).toBe('stale');
    const other = await apply('tmod', eHr, { ...body, picks: body.picks.slice(0, 1) }, key);
    expect(other).toMatchObject({ status: 409, body: { code: 'CONFLICT_DUPLICATE', field: 'Idempotency-Key' } });
    expect(calls.length).toBe(n0);
    await edit(eHr, (doc) => { attrsOf(doc, 'e1')!.get('a1')!.set('name', '고객번호'); });
  });

  it('[MD-52] TP2505b-R1-01 늦은 커밋 재시도 지문은 받은 본문 그대로 — 같은 본문(phys "" 포함) 200 같은 결과 · phys ""와 생략만 다른 본문 409', async () => {
    const picks = [PICKS[0]!, { itemId: 'a2', kind: 'attr', action: 'request_term', proposal: { name: '번호고객', phys: '' } }];
    const p = await preview('tmod', eHr, picks);
    expect(p.status, JSON.stringify(p.body)).toBe(200);
    const body = applyBody(p, picks);
    const key = `k-${randomUUID()}`;
    mode = { kind: 'unknownNone' };
    expect(await apply('tmod', eHr, body, key)).toMatchObject({ status: 409, body: { code: 'CONFLICT_STATE', detail: { reason: 'collab_unavailable' } } });
    const sent = calls[calls.length - 1]!;
    const cbId = randomUUID();
    await pg.owner.db.transaction(async (tx) => {
      await tx.insert(schema.changeBatches).values({ id: cbId, areaId: eHr, ver: 1, kind: 'bulk', by: 'tmod', seqFrom: 120, seqTo: 120, requestKey: sent.requestKey } as never);
      await insertAudit(tx, { actor: { id: 'tmod', name: '시험 tmod' }, ip: null, kind: 'work', act: sent.audit.act, target: sent.audit.target, why: sent.audit.why, sysCode: 'ERP', before: null,
        after: { ...(sent.audit.after ?? {}), changeBatchId: cbId, seqFrom: 120, seqTo: 120 } as never });
    });
    mode = { kind: 'ok' };
    const n0 = calls.length;
    // 공용 멱등 기록이 없는 상태(첫 409로 키가 풀림)에서 서비스의 늦은 커밋 지문 대조를 먼저 탄다 — phys ""와 생략만 다른 본문 409
    const omit = { ...body, picks: body.picks.map((x) => (x.itemId === 'a2' ? { ...x, proposal: { name: '번호고객' } } : x)) };
    expect(await apply('tmod', eHr, omit, key)).toMatchObject({ status: 409, body: { code: 'CONFLICT_DUPLICATE', field: 'Idempotency-Key' } });
    // 같은 본문(phys "" 포함) — 같은 결과 200
    const again = await apply('tmod', eHr, body, key);
    expect(again.status, JSON.stringify(again.body)).toBe(200);
    expect(again.body).toMatchObject({ changeBatchId: cbId, seqFrom: 120, seqTo: 120 });
    expect(calls.length).toBe(n0);
  });

  it('[MD-52][F-750] 쓰기 칸이 늘기 전 판(was에 doc 없음)에서 끝난 엔터티 용어 적용 — 같은 키 재시도는 입력 검증(400)보다 먼저 첫 결과를 그대로 재생 · 다른 본문 409 · 키가 없으면 400', async () => {
    const p = await preview('tmod', eHr, [PICKS[0]]);
    expect(p.status, p.raw).toBe(200);
    const basis = p.body.basis as Record<string, unknown>;
    // 옛 판 본문: 엔터티 apply_term was에 doc이 없다(그때 쓰기 칸 = phys · term)
    const oldPicks = [{ itemId: 'e1', kind: 'entity', action: 'apply_term', termId: 'ET-OLD', was: { name: '고객', phys: 'TB_CUST', term: null } }];
    const body = { basis, picks: oldPicks };
    const key = `k-${randomUUID()}`;
    const requestKey = alignRequestKey(eHr, 1, 'tmod', key);
    const cbId = randomUUID();
    await pg.owner.db.transaction(async (tx) => {
      await tx.insert(schema.changeBatches).values({ id: cbId, areaId: eHr, ver: 1, kind: 'bulk', by: 'tmod', seqFrom: 130, seqTo: 130, requestKey } as never);
      await insertAudit(tx, { actor: { id: 'tmod', name: '시험 tmod' }, ip: null, kind: 'work', act: ALIGN_ACTS.align, target: '고객', why: null, sysCode: 'ERP', before: null,
        after: { requestKey, fp: alignFingerprint(basis as never, oldPicks as never), apiReview: [], n: 1, applied: 1, changeBatchId: cbId, seqFrom: 130, seqTo: 130 } as never });
    });
    mode = { kind: 'ok' };
    const n0 = calls.length;
    const again = await apply('tmod', eHr, body, key);
    expect(again.status, again.raw).toBe(200);
    expect(again.body).toMatchObject({ changeBatchId: cbId, seqFrom: 130, seqTo: 130, applied: 1 });
    // 같은 키 · 다른 본문(옛 형식) — 409(입력 검증 400이 아니라)
    const other = await apply('tmod', eHr, { basis, picks: [{ ...oldPicks[0]!, termId: 'ET-OTHER' }] }, key);
    expect(other).toMatchObject({ status: 409, body: { code: 'CONFLICT_DUPLICATE', field: 'Idempotency-Key' } });
    expect(calls.length).toBe(n0);
    // 끝난 키가 없는 옛 본문은 지금처럼 400(빠진 비교 칸)
    const fresh = await apply('tmod', eHr, body, `k-${randomUUID()}`);
    expect(fresh).toMatchObject({ status: 400, body: { code: 'VALIDATION_REQUIRED_INPUT', field: 'picks[0].was' } });
  });

  it('[MD-52][ST-R07] TP2503b-01 결재 중 버전은 신청자 · 결재선만 — 그 밖 계정은 목록 · 미리보기 · 적용 · 이름 판정 모두 404(투영 · 요약을 읽기 전에)', async () => {
    const a = await stdArea();
    const p = await preview('tmod', a, [{ itemId: 'z9', kind: 'attr', action: 'keep_ex', why: '사유' }]);
    const body = applyBody(p, [{ itemId: 'z9', kind: 'attr', action: 'keep_ex', why: '사유' }]);
    const hash = createHash('sha256').update(randomUUID()).digest('hex');
    const [snap] = await pg.owner.db.insert(schema.snapshots).values({ areaId: a, ver: 1, hash, body: {}, seq: 1, by: 'tmod', checkVer: 3 } as never).returning({ id: schema.snapshots.id });
    await pg.owner.db.insert(schema.documents).values({ id: 'MD-503B', type: 'model', step: 'da', line: ['da', 'final'], systemCode: 'ERP', area: a, modelVer: 1, req: 'tmod', key: 'MD-503B', why: '확정 신청', snapshotId: snap!.id, snapshotHash: hash } as never);
    await pg.owner.db.update(MV).set({ state: 'review', snapshotId: snap!.id } as never).where(and(eq(MV.areaId, a), eq(MV.ver, 1)));
    try {
      const st = async (who: string) => [
        (await list(who, a)).status,
        (await preview(who, a, [{ itemId: 'z9', kind: 'attr', action: 'keep_ex', why: '사유' }])).status,
        (await apply(who, a, body)).status,
        (await req('POST', `/areas/${a}/versions/1/std-align/judge`, { who, body: { items: [{ name: '고객번호' }] } })).status,
      ];
      // 신청자 · 결재선(DA): 목록 200 · 결정은 결재 중이라 409 LOCK_HELD(편집 권한 없는 DA는 403) · 이름 판정 200
      expect(await st('tmod')).toEqual([200, 409, 409, 200]);
      expect(await st('tda')).toEqual([200, 403, 403, 403]);
      // 결재선의 최종 승인자(기관 담당자)도 본다 — 편집 권한은 없어 결정은 403
      expect(await st('town')).toEqual([200, 403, 403, 403]);
      // 결재선 밖(업무 담당자 · 조회만 · 감리)
      for (const who of ['tbiz', 'tview', 'taud']) expect(await st(who), who).toEqual([404, who === 'tbiz' ? 404 : 403, who === 'tbiz' ? 404 : 403, who === 'tbiz' ? 404 : 403]);
      expect((await list('tbiz', a)).body).toMatchObject({ code: 'NOT_FOUND' });
    } finally {
      await pg.owner.db.update(MV).set({ state: 'edit', snapshotId: null } as never).where(and(eq(MV.areaId, a), eq(MV.ver, 1)));
    }
  });

  /* ---------- 수정 2(TP2503b-01 ~ 04 — 재리뷰 1) ---------- */

  it('[MD-52] 재리뷰 01 멱등 재생도 결재 중 버전 열람 판정 — 편집 중 적용 200 저장 → 결재 중 전환 → 결재선 밖 계정의 같은 키 재요청 404 · 신청자(결재선) 같은 키는 재생 200', async () => {
    const pb = await preview('tbiz', eHr, [PICKS[3]]);
    const pm = await preview('tmod', eHr, [PICKS[3]]);
    const kb = `k-${randomUUID()}`, km = `k-${randomUUID()}`;
    const rb = await apply('tbiz', eHr, applyBody(pb, [PICKS[3]!]), kb);
    const rm = await apply('tmod', eHr, applyBody(pm, [PICKS[3]!]), km);
    expect([rb.status, rm.status]).toEqual([200, 200]);
    await setState(eHr, 'review'); // 신청자 tmod · 결재선 da
    try {
      const n0 = calls.length;
      expect(await apply('tbiz', eHr, applyBody(pb, [PICKS[3]!]), kb)).toMatchObject({ status: 404, body: { code: 'NOT_FOUND' } });
      const again = await apply('tmod', eHr, applyBody(pm, [PICKS[3]!]), km);
      expect(again.status).toBe(200);
      expect(again.body).toEqual(rm.body);
      expect(calls.length).toBe(n0);
    } finally { await setState(eHr, 'edit'); }
  });

  it('[MD-52] 재리뷰 02 결과 불명 분기도 지문 대조 — 사전 조회 직후 다른 본문의 첫 요청 커밋이 보이면 409 CONFLICT_DUPLICATE', async () => {
    const p = await preview('tmod', eHr, [PICKS[0], PICKS[3]]);
    const body1 = applyBody(p, [PICKS[0]!, PICKS[3]!]);
    const body2 = applyBody(p, [PICKS[0]!]);
    const key = `k-${randomUUID()}`;
    mode = { kind: 'unknownNone' };
    expect((await apply('tmod', eHr, body1, key)).status).toBe(409);
    const first = calls[calls.length - 1]!;
    mode = { kind: 'unknownCommitAs', first };
    expect(await apply('tmod', eHr, body2, key)).toMatchObject({ status: 409, body: { code: 'CONFLICT_DUPLICATE', field: 'Idempotency-Key' } });
    // 같은 본문(첫 요청)은 그 커밋 결과
    mode = { kind: 'ok' };
    expect(await apply('tmod', eHr, body1, key)).toMatchObject({ status: 200, body: { seqFrom: 120, seqTo: 120 } });
  });

  it('[MD-52] 재리뷰 04 엔터티 wait_term 문서는 지금 이름(적용 뒤에도 유지되는 이름)으로 검증 — 제안 이름이 달라도 지금 이름과 다른 신청은 no_doc', async () => {
    const a = await stdArea();
    const doc = (id: string, name: string) => pg.owner.db.transaction(async (tx) => {
      await tx.insert(schema.documents).values({ id, type: 'dict', step: 'da', line: ['da'], req: 'tmod', key: id, why: '엔터티 용어 신청' } as never);
      await tx.insert(schema.docItems).values({ docId: id, key: `${id}-1`, seq: 1, kind: 'entity-term', op: 'add', name, abbr: 'X' } as never);
    });
    await doc('DOC-E1', '거래처');
    await doc('DOC-E2', '다른거래처');
    const r = await preview('tmod', a, [
      { itemId: 'g1', kind: 'entity', action: 'wait_term', docId: 'DOC-E1' },
      { itemId: 'g1', kind: 'entity', action: 'wait_term', docId: 'DOC-E2', proposal: { name: '다른거래처' } },
    ]);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const ch = r.body.changes as Array<Record<string, unknown>>;
    expect(ch[0]).toMatchObject({ action: 'wait_term', fields: { doc: { before: null, after: 'DOC-E1' } } });
    expect(ch[0]!.skip).toBeUndefined();
    expect(ch[1]!.skip).toBe('no_doc');
    // TP2505b-02 — 엔터티 T-WAIT(사전에 없는 단어 ‘거래처’)는 제안 이름 유지 · 물리명만 빈 값(목업 156줄)
    const g1 = rows(await list('tmod', a)).find((x) => x.itemId === 'g1')!;
    expect(g1).toMatchObject({ st: 'req', code: 'T-WAIT', proposal: { termId: null, name: '거래처', phys: '' } });
    // 화면이 그 제안을 그대로 보내도(물리명 빈 값) 미리보기 전체가 400이 되지 않고, 물리명은 지금 값 유지(바꾸지 않음)
    const r2 = await preview('tmod', a, [
      { itemId: 'g1', kind: 'entity', action: 'wait_term', docId: 'DOC-E1', proposal: { name: '거래처', phys: '' } },
      { itemId: 'z9', kind: 'attr', action: 'keep_ex', why: '외부 연계' },
    ]);
    expect(r2.status, JSON.stringify(r2.body)).toBe(200);
    const c2 = r2.body.changes as Array<{ itemId: string; fields: Record<string, unknown>; skip?: string }>;
    expect(c2[0]).toMatchObject({ itemId: 'g1', fields: { doc: { before: null, after: 'DOC-E1' } } });
    expect(c2[0]!.fields.phys).toBeUndefined();
    expect(c2[1]).toMatchObject({ itemId: 'z9', fields: { s: { after: 'ex' } } });
  });

  it('[F-052][ARCH-13.1] PK를 다른 도메인 용어로 다시 연결 — 미리보기에 자식 · 손자 FK가 함께 · 적용이 함께 보냄 · 미리보기 뒤 동료가 바꾼 자식은 재검토(그 아래도 보내지 않음)', async () => {
    const a = (await req('POST', '/systems/ERP/areas', { who: 'tadm', body: { name: 'FK전파' } })).body.id as string;
    // 삭제가 반영된 용어(사전 행 없음 = 영구 삭제) → 연결 끊김(T-GONE)이라 다시 연결할 수 있다
    await pg.owner.db.insert(schema.documents).values({ id: 'DOC-DEL052', type: 'dict', step: 'done', line: ['da'], req: 'tmod', key: 'DOC-DEL052', why: '용어 삭제', doneAt: new Date() } as never);
    await pg.owner.db.insert(schema.docItems).values({ docId: 'DOC-DEL052', key: 'd1', seq: 1, kind: 'term', op: 'delete', itemId: 'T-GONE052', itemVer: 1, name: '옛고객번호', abbr: 'OLD_NO', status: 'applied' } as never);
    const type = { type: 'N', len: 5 };
    await edit(a, (doc) => {
      initDoc(doc, { systemCode: 'ERP', area: a, ver: 1 });
      addEntity(doc, { id: 'h1', name: '고객', phys: 'TB_C', desc: '', attrs: [{ ...A('hc', '옛고객번호', 'OLD_NO'), ...type, pk: true, nn: true }] });
      addEntity(doc, { id: 'h2', name: '주문', phys: 'TB_O', desc: '', attrs: [{ ...A('ho', '주문고객번호', 'ORD_C'), ...type, pk: true, nn: true }] });
      addEntity(doc, { id: 'h3', name: '상세', phys: 'TB_D', desc: '', attrs: [{ ...A('hd', '상세고객번호', 'DTL_C'), ...type }] });
      addRelation(doc, { id: 'hr1', from: 'h1', to: 'h2', kind: 'id', fk: [{ child: 'ho', parent: 'hc' }] });
      addRelation(doc, { id: 'hr2', from: 'h2', to: 'h3', kind: 'nonid', fk: [{ child: 'hd', parent: 'ho' }] });
      setAttrStd(doc, 'h1', 'hc', { s: 'ok', term: 'T-GONE052' });
    });
    const picks = [{ itemId: 'hc', kind: 'attr', action: 'relink', termId: 'T-1' }];
    const p = await preview('tmod', a, picks);
    expect(p.status, JSON.stringify(p.body)).toBe(200);
    const ch = p.body.changes as Array<{ itemId: string; entityId: string; fields: Record<string, unknown>; skip?: string }>;
    expect(ch.map((c) => [c.entityId, c.itemId, c.skip])).toEqual([['h1', 'hc', undefined], ['h2', 'ho', undefined], ['h3', 'hd', undefined]]);
    for (const c of ch.slice(1)) expect(c.fields).toEqual({ t: { before: 'N', after: 'V' }, len: { before: 5, after: 20 }, domain: { before: null, after: 'D-1' } });
    expect(p.body.summary).toMatchObject({ modelChanges: 3 });
    // 자식의 다른 칸(설명) 저장은 재검토가 아니다(필드 단위 보호)
    await edit(a, (doc) => { attrsOf(doc, 'h2')!.get('ho')!.set('desc', '동료 설명'); });
    const ok = await apply('tmod', a, applyBody(p, picks));
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(ok.body).toMatchObject({ applied: 3, review: [] });
    const sent = calls[calls.length - 1]!.payload.items;
    expect(sent.map((x) => [x.entityId, x.itemId, x.action])).toEqual([['h1', 'hc', 'relink'], ['h2', 'ho', 'relink'], ['h3', 'hd', 'relink']]);
    expect(sent[1]).toMatchObject({ was: { name: '주문고객번호', t: 'N', len: 5 }, set: { t: 'V', len: 20, domain: 'D-1' }, needs: [{ entityId: 'h1', itemId: 'hc' }] });
    expect(sent[0]).not.toHaveProperty('needs');
    // [F-696] relink(다시 연결) 항목엔 새 용어 T-1의 참조 서명 · term을 쓰지 않는 자식 FK 항목엔 없음
    expect(sent[0]!.sig).toEqual(termSigHash({ term: { id: 'T-1', ver: 1 }, words: [], dom: { id: 'D-1', ver: 1 } }));
    expect(sent[1]).not.toHaveProperty('sig');
    expect(sent[2]).not.toHaveProperty('sig');
    // 가짜 collab은 문서를 바꾸지 않는다 — 미리보기 뒤 동료가 자식의 길이를 바꾼 경우
    const p2 = await preview('tmod', a, picks);
    await edit(a, (doc) => { attrsOf(doc, 'h2')!.get('ho')!.set('len', 9); });
    const held = await apply('tmod', a, applyBody(p2, picks));
    expect(held.status, JSON.stringify(held.body)).toBe(200);
    expect(held.body.review).toEqual([{ itemId: 'ho', kind: 'attr', entityId: 'h2', why: 'changed', fields: { len: { before: 5, after: 9 } } }, { itemId: 'hd', kind: 'attr', entityId: 'h3', why: 'changed' }]);
    expect(calls[calls.length - 1]!.payload.items.map((x) => x.itemId)).toEqual(['hc']);

    // 수정 1 [05] 미리보기 뒤 FK 연결이 바뀌면(관계 삭제) 다시 연결한 부모 묶음 전체가 재검토 — collab에 보내지 않는다
    await edit(a, (doc) => {
      attrsOf(doc, 'h2')!.get('ho')!.set('len', 5);
      addEntity(doc, { id: 'h5', name: '지울자식', phys: 'TB_Z', desc: '', attrs: [{ ...A('hz', '지울번호', 'Z_NO'), ...type }] });
      addRelation(doc, { id: 'hr5', from: 'h2', to: 'h5', kind: 'nonid', fk: [{ child: 'hz', parent: 'ho' }] });
    });
    const p3 = await preview('tmod', a, picks);
    // 수정 2 [05] 끊긴 자식(hd — 살아 있음)은 재검토에 남고, 지운 자식(hz)은 빠진다
    await edit(a, (doc) => {
      const del = { at: '2026-12-11T00:00:00.000Z', by: 'tmod', grp: 'x' };
      relationsMap(doc).get('hr2')!.set('del', del);
      attrsOf(doc, 'h5')!.get('hz')!.set('del', del);
    });
    const n0 = calls.length;
    const moved = await apply('tmod', a, applyBody(p3, picks));
    expect(moved.status, JSON.stringify(moved.body)).toBe(200);
    expect(moved.body).toMatchObject({ applied: 0, changeBatchId: null });
    expect((moved.body.review as Array<{ itemId: string; why: string }>).map((x) => [x.itemId, x.why])).toEqual([['hc', 'changed'], ['ho', 'changed'], ['hd', 'changed']]);
    expect(calls.length).toBe(n0);

    // 수정 1 [04] 다른 부모가 물고 있어 목표가 갈리는 자식 — 미리보기 변경에 없고 재검토에 있다
    await edit(a, (doc) => {
      addEntity(doc, { id: 'h4', name: '다른부모', phys: 'TB_X', desc: '', attrs: [{ ...A('hx', '다른번호', 'X_NO'), ...type, pk: true, nn: true }] });
      addRelation(doc, { id: 'hr4', from: 'h4', to: 'h2', kind: 'nonid', fk: [{ child: 'ho', parent: 'hx' }] });
    });
    const p4 = await preview('tmod', a, picks);
    expect((p4.body.changes as Array<{ itemId: string }>).map((c) => c.itemId)).toEqual(['hc']);
    expect(p4.body.review).toEqual([{ itemId: 'ho', kind: 'attr', entityId: 'h2', why: 'changed' }]);
  });

  it('[F-1207][TP3046-R2-01] 미리보기 뒤 한 부모의 FK 연결이 끊겨도 속성 id가 같은 다른 엔터티의 자식 FK는 보류하지 않는다(보류 키 = 엔터티 + 속성)', async () => {
    const a = (await req('POST', '/systems/ERP/areas', { who: 'tadm', body: { name: 'FK보류1207' } })).body.id as string;
    await pg.owner.db.insert(schema.documents).values({ id: 'DOC-DEL1207', type: 'dict', step: 'done', line: ['da'], req: 'tmod', key: 'DOC-DEL1207', why: '용어 삭제', doneAt: new Date() } as never);
    await pg.owner.db.insert(schema.docItems).values({ docId: 'DOC-DEL1207', key: 'd1', seq: 1, kind: 'term', op: 'delete', itemId: 'T-GONE1207', itemVer: 1, name: '옛고객번호', abbr: 'OLD_NO', status: 'applied' } as never);
    const type = { type: 'N', len: 5 };
    // 자식 두 엔터티(k1 · k2)에 같은 속성 id ‘kx’ — 속성 id는 엔터티 안에서만 고유(D-057)
    await edit(a, (doc) => {
      initDoc(doc, { systemCode: 'ERP', area: a, ver: 1 });
      addEntity(doc, { id: 'p1', name: '고객', phys: 'TB_P1', desc: '', attrs: [{ ...A('pa', '옛고객번호', 'OLD_NO'), ...type, pk: true, nn: true }] });
      addEntity(doc, { id: 'p2', name: '거래처', phys: 'TB_P2', desc: '', attrs: [{ ...A('pb', '옛고객번호', 'OLD_NO'), ...type, pk: true, nn: true }] });
      addEntity(doc, { id: 'k1', name: '주문', phys: 'TB_K1', desc: '', attrs: [{ ...A('kx', '주문고객번호', 'ORD_C'), ...type }] });
      addEntity(doc, { id: 'k2', name: '계약', phys: 'TB_K2', desc: '', attrs: [{ ...A('kx', '계약고객번호', 'CTR_C'), ...type }] });
      addRelation(doc, { id: 'kr1', from: 'p1', to: 'k1', kind: 'nonid', fk: [{ child: 'kx', parent: 'pa' }] });
      addRelation(doc, { id: 'kr2', from: 'p2', to: 'k2', kind: 'nonid', fk: [{ child: 'kx', parent: 'pb' }] });
      setAttrStd(doc, 'p1', 'pa', { s: 'ok', term: 'T-GONE1207' });
      setAttrStd(doc, 'p2', 'pb', { s: 'ok', term: 'T-GONE1207' });
    });
    const picks = [{ itemId: 'pa', kind: 'attr', action: 'relink', termId: 'T-1' }, { itemId: 'pb', kind: 'attr', action: 'relink', termId: 'T-1' }];
    const p = await preview('tmod', a, picks);
    expect(p.status, JSON.stringify(p.body)).toBe(200);
    expect((p.body.changes as Array<{ entityId: string; itemId: string }>).map((c) => [c.entityId, c.itemId]).sort()).toEqual([['k1', 'kx'], ['k2', 'kx'], ['p1', 'pa'], ['p2', 'pb']]);
    // 미리보기 뒤 p1 → k1 연결만 끊긴다 — p1 묶음(pa · k1.kx)은 재검토, p2 묶음(pb · k2.kx)은 그대로 보낸다
    await edit(a, (doc) => { relationsMap(doc).get('kr1')!.set('del', { at: '2026-12-18T00:00:00.000Z', by: 'tmod', grp: 'x' }); });
    const r = await apply('tmod', a, applyBody(p, picks));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const sent = calls[calls.length - 1]!.payload.items;
    expect(sent.map((x) => [x.entityId, x.itemId, x.action])).toEqual([['p2', 'pb', 'relink'], ['k2', 'kx', 'relink']]);
    expect((r.body.review as Array<{ itemId: string }>).map((x) => x.itemId).sort()).toEqual(['kx', 'pa']);
    // [F-1212] 재검토 항목의 entityId — 끊긴 쪽 k1의 kx(같은 id의 k2.kx가 아님)
    expect((r.body.review as Array<{ entityId: string; itemId: string }>).map((x) => [x.entityId, x.itemId]).sort()).toEqual([['k1', 'kx'], ['p1', 'pa']]);
  });

  it('[F-1212] 속성 id가 겹치는 두 엔터티 — entityId를 주면 그 엔터티만 미리보기 · 적용, 없으면(옛 web) 겹칠 때 409 CONFLICT_STATE · 겹치지 않으면 그대로', async () => {
    const a = (await req('POST', '/systems/ERP/areas', { who: 'tadm', body: { name: '속성id겹침1212' } })).body.id as string;
    // d1.dx = 고객번호(사전에 있음), d2.dx = 고객번호(같은 이름 · 다른 물리명), d1.du = 번호고객(겹치지 않음)
    await edit(a, (doc) => {
      initDoc(doc, { systemCode: 'ERP', area: a, ver: 1 });
      addEntity(doc, { id: 'd1', name: '고객', phys: 'TB_D1', desc: '', attrs: [A('dx', '고객번호', 'D1_X'), A('du', '번호고객', 'D1_U')] });
      addEntity(doc, { id: 'd2', name: '주문', phys: 'TB_D2', desc: '', attrs: [A('dx', '고객번호', 'D2_X')] });
    });
    const c0 = calls.length;
    // 옛 web(entityId 없음) + 겹침 → 409(조용히 첫 번째를 고르지 않음) · 미리보기 · 적용 모두, collab에 보내지 않음
    const amb = await preview('tmod', a, [{ itemId: 'du', kind: 'attr', action: 'keep_ex', why: '사유' }, { itemId: 'dx', kind: 'attr', action: 'apply_term', termId: 'T-1' }]);
    expect([amb.status, amb.body.code, amb.body.field, amb.body.detail]).toEqual([409, 'CONFLICT_STATE', 'picks[1].entityId', { reason: 'ambiguousItem', itemId: 'dx', entityIds: ['d1', 'd2'] }]);
    // 겹치지 않는 속성은 entityId 없이도 그대로(응답 변경 · entityId는 그 엔터티)
    const solo = await preview('tmod', a, [{ itemId: 'du', kind: 'attr', action: 'keep_ex', why: '사유' }]);
    expect(solo.status, JSON.stringify(solo.body)).toBe(200);
    expect((solo.body.changes as Array<{ entityId: string; itemId: string; skip?: string }>).map((c) => [c.entityId, c.itemId, c.skip])).toEqual([['d1', 'du', undefined]]);
    // entityId = d2 → d2의 dx만(was · fields = d2 값)
    const pk = { itemId: 'dx', kind: 'attr', entityId: 'd2', action: 'apply_term', termId: 'T-1' };
    const p = await preview('tmod', a, [pk]);
    expect(p.status, JSON.stringify(p.body)).toBe(200);
    const ch = p.body.changes as Array<{ entityId: string; itemId: string; was: Record<string, unknown>; fields: Record<string, { before: unknown; after: unknown }> }>;
    expect(ch.map((c) => [c.entityId, c.itemId])).toEqual([['d2', 'dx']]);
    expect(ch[0]!.was).toMatchObject({ name: '고객번호', phys: 'D2_X' });
    expect(ch[0]!.fields.phys).toEqual({ before: 'D2_X', after: 'CUST_NO' });
    const oldApply = await apply('tmod', a, { basis: p.body.basis, picks: [{ itemId: 'dx', kind: 'attr', action: 'apply_term', termId: 'T-1', was: ch[0]!.was }] });
    expect([oldApply.status, oldApply.body.code, oldApply.body.field, (oldApply.body.detail as { reason: string }).reason]).toEqual([409, 'CONFLICT_STATE', 'picks[0].entityId', 'ambiguousItem']);
    expect(calls.length).toBe(c0);
    const r = await apply('tmod', a, { basis: p.body.basis, picks: [{ ...pk, was: ch[0]!.was }] });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const sent = calls[calls.length - 1]!.payload.items;
    expect(sent.map((x) => [x.entityId, x.itemId, x.action])).toEqual([['d2', 'dx', 'apply_term']]);
    expect(sent[0]).toMatchObject({ was: { phys: 'D2_X' }, set: { phys: 'CUST_NO' } });
    // 동료가 d1의 dx만 바꿔도 d2의 dx 적용은 재검토로 가지 않는다(대상은 쌍으로만 견준다)
    await edit(a, (doc) => { attrsOf(doc, 'd1')!.get('dx')!.set('phys', 'D1_X2'); });
    const r2 = await apply('tmod', a, { basis: { ...(p.body.basis as Record<string, unknown>), srcSeq: await maxSeq(a) }, picks: [{ ...pk, was: ch[0]!.was }] });
    expect(r2.status, JSON.stringify(r2.body)).toBe(200);
    expect(r2.body.review).toEqual([]);
    // 동료가 d2의 dx를 바꾸면 재검토 항목은 d2 — entityId가 채워진다
    await edit(a, (doc) => { attrsOf(doc, 'd2')!.get('dx')!.set('phys', 'D2_X2'); });
    const r3 = await apply('tmod', a, { basis: { ...(p.body.basis as Record<string, unknown>), srcSeq: await maxSeq(a) }, picks: [{ ...pk, was: ch[0]!.was }] });
    expect(r3.status, JSON.stringify(r3.body)).toBe(200);
    expect(r3.body.review).toEqual([{ itemId: 'dx', kind: 'attr', entityId: 'd2', why: 'changed', fields: { phys: { before: 'D2_X', after: 'D2_X2' } } }]);
  });

  it('[F-1212] 겹친 속성 id 두 개에 서로 다른 표준 표시가 저장돼 있으면 미리보기 was · 적용 요청 was · set이 각 엔터티 것(TP6G7A2-03)', async () => {
    const a = (await req('POST', '/systems/ERP/areas', { who: 'tadm', body: { name: '속성id겹침표시1212' } })).body.id as string;
    await edit(a, (doc) => {
      initDoc(doc, { systemCode: 'ERP', area: a, ver: 1 });
      addEntity(doc, { id: 'd1', name: '고객', phys: 'TB_D1', desc: '', attrs: [{ ...A('dx', '고객번호', 'D1_X'), term: 'T-OLD' }] });
      addEntity(doc, { id: 'd2', name: '주문', phys: 'TB_D2', desc: '', attrs: [{ ...A('dx', '고객번호', 'D2_X'), reqDoc: 'TD-B' }] });
    });
    const picks = ['d1', 'd2'].map((entityId) => ({ itemId: 'dx', kind: 'attr', entityId, action: 'apply_term', termId: 'T-1' }));
    const p = await preview('tmod', a, picks);
    expect(p.status, JSON.stringify(p.body)).toBe(200);
    const ch = p.body.changes as Array<{ entityId: string; was: Record<string, unknown>; fields: Record<string, { before: unknown; after: unknown }> }>;
    expect(ch.map((c) => [c.entityId, c.was.term, c.was.doc])).toEqual([['d1', 'T-OLD', null], ['d2', null, 'TD-B']]);
    expect(ch[1]!.fields.doc).toEqual({ before: 'TD-B', after: null });
    const r = await apply('tmod', a, { basis: p.body.basis, picks: picks.map((x, i) => ({ ...x, was: ch[i]!.was })) });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const sent = calls[calls.length - 1]!.payload.items;
    expect(sent.map((x) => [x.entityId, x.was.term, x.was.doc, Object.hasOwn(x.set, 'doc') ? x.set.doc : 'none'])).toEqual([['d1', 'T-OLD', null, 'none'], ['d2', null, 'TD-B', null]]);
  });

  it('[F-1212] collab이 같은 id 두 속성 중 하나만 보류하면 재검토는 그 엔터티만 — 같은 멱등 키의 재응답도 같다(TP6G7A2-04)', async () => {
    const a = (await req('POST', '/systems/ERP/areas', { who: 'tadm', body: { name: '속성id겹침보류1212' } })).body.id as string;
    await edit(a, (doc) => {
      initDoc(doc, { systemCode: 'ERP', area: a, ver: 1 });
      addEntity(doc, { id: 'd1', name: '고객', phys: 'TB_D1', desc: '', attrs: [A('dx', '고객번호', 'D1_X')] });
      addEntity(doc, { id: 'd2', name: '주문', phys: 'TB_D2', desc: '', attrs: [A('dx', '고객번호', 'D2_X')] });
    });
    const picks = ['d1', 'd2'].map((entityId) => ({ itemId: 'dx', kind: 'attr', entityId, action: 'apply_term', termId: 'T-1' }));
    const p = await preview('tmod', a, picks);
    expect(p.status, JSON.stringify(p.body)).toBe(200);
    const ch = p.body.changes as Array<{ was: Record<string, unknown> }>;
    const body = { basis: p.body.basis, picks: picks.map((x, i) => ({ ...x, was: ch[i]!.was })) };
    mode = { kind: 'hold', entityId: 'd2' };
    const key = `k-${randomUUID()}`;
    const r = await apply('tmod', a, body, key);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect([r.body.applied, r.body.review]).toEqual([1, [{ itemId: 'dx', kind: 'attr', entityId: 'd2', why: 'changed' }]]);
    // 재응답(멱등 — 감사 기록에서 복구) — 지금 작업본과 상관없이 같은 엔터티
    await edit(a, (doc) => { addEntity(doc, { id: 'd3', name: '배송', phys: 'TB_D3', desc: '', attrs: [A('dx', '고객번호', 'D3_X')] }); });
    const n = calls.length;
    const again = await apply('tmod', a, body, key);
    expect(again.status, JSON.stringify(again.body)).toBe(200);
    expect(calls.length).toBe(n);
    expect([again.body.applied, again.body.review]).toEqual([1, [{ itemId: 'dx', kind: 'attr', entityId: 'd2', why: 'changed' }]]);
  });

  it('[F-1212] entityId 없는 옛 요청 — 대상은 미리보기 순번의 작업본에서 정한다: 그사이 A의 속성이 지워지고 B에 같은 id · 같은 값이 생겨도 B는 바뀌지 않는다(TP6G7A2-05)', async () => {
    const a = (await req('POST', '/systems/ERP/areas', { who: 'tadm', body: { name: '속성id옛요청1212' } })).body.id as string;
    await edit(a, (doc) => {
      initDoc(doc, { systemCode: 'ERP', area: a, ver: 1 });
      addEntity(doc, { id: 'd1', name: '고객', phys: 'TB_D1', desc: '', attrs: [A('dx', '고객번호', 'SAME_X')] });
      addEntity(doc, { id: 'd2', name: '주문', phys: 'TB_D2', desc: '', attrs: [A('dy', '주문번호', 'D2_Y')] });
    });
    const pk = { itemId: 'dx', kind: 'attr', action: 'apply_term', termId: 'T-1' };
    const p = await preview('tmod', a, [pk]);
    expect(p.status, JSON.stringify(p.body)).toBe(200);
    const ch = p.body.changes as Array<{ entityId: string; was: Record<string, unknown> }>;
    expect(ch.map((c) => c.entityId)).toEqual(['d1']);
    await edit(a, (doc) => {
      deleteAttr(doc, 'd1', 'dx', 'peer');
      addAttr(doc, 'd2', { ...A('dx', '고객번호', 'SAME_X') });
    });
    const c0 = calls.length;
    const r = await apply('tmod', a, { basis: p.body.basis, picks: [{ ...pk, was: ch[0]!.was }] });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(calls.length).toBe(c0);
    expect([r.body.applied, r.body.review]).toEqual([0, [{ itemId: 'dx', kind: 'attr', entityId: 'd1', why: 'gone' }]]);
  });
});
