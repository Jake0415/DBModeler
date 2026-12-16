// T-P5-407 F-1688 통합 — 실제 collab 서버(포트 0) + @hocuspocus/provider + Testcontainers Postgres.
// 편집자가 공동 편집으로 속성 보안 칸을 직접 지정 · 도메인으로 되돌리면 서버가 그 갱신 저장과 한 트랜잭션에 감사 행을 넣는다
// (화면의 별도 요청 없음). 대상 · 이전 → 새 값 · 사유 · 반영 순번 · 행위자 · 시스템. 보안 칸이 아닌 갱신은 감사 없음.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { createHash } from 'node:crypto';
import { ATTR_SECURITY_AUDIT, COLLAB_RPC_PREFIX, defaultCheckPolicy } from '@neodb/domain';
import {
  SCHEMA_VER, addAttr, addEntity, batchPath, createDoc, docName, importRefCopies, setAttr, transactAtomic, type BatchRequest, type CheckpointRestorePayload, type RefSource,
} from '@neodb/model-doc';
import { checkpointRestoreRequestKey } from '@neodb/rules';
import { startCollab, type CollabServer } from '../../src/server.js';
import { TestClient, waitFor } from './client.js';
import { startWorld, type World } from './setup.js';

const SECRET = 'sec-audit-407-secret';
const SEC = { kind: 'sensitive' as const, enc: 'one' as const, basis: '개인정보 보호법 제23조', why: '건강 기록과 함께 쓴다' };
type AuditRow = { act: string; target: string; why: string; actor_id: string; actor_name: string; sys_code: string; before: Record<string, unknown>; after: Record<string, unknown> };

describe('통합: 보안 속성 직접 지정 감사(T-P5-407)', () => {
  let w: World;
  let srv: CollabServer;
  const clients: TestClient[] = [];
  const audits = (areaId: string) => w.sql<AuditRow>(
    `select act, target, why, actor_id, actor_name, sys_code, before, after from audit.events where before->>'areaId' = $1 order by (after->>'seq')::int, id`, [areaId]);
  const seqs = async (areaId: string) => (await w.sql<{ seq: string }>(`select seq from model.ydoc_updates where area_id = $1 and ver = 1 order by seq`, [areaId])).map((r) => Number(r.seq));

  beforeAll(async () => {
    w = await startWorld();
    // 수정 1: 서버 묶음(체크포인트 되돌림) 시험을 위해 내부 RPC도 연다
    const secretFile = path.join(mkdtempSync(path.join(tmpdir(), 'collab-407-')), 'secret');
    writeFileSync(secretFile, `${SECRET}\n`);
    srv = await startCollab(w.cfg({ COLLAB_RPC_PORT: '0', COLLAB_RPC_HOST: '127.0.0.1', COLLAB_RPC_SECRET_FILE: secretFile, COLLAB_BATCH_TIMEOUT_MS: '5000', COLLAB_CHECK_NEW_REFS: '1' }), () => undefined);
  }, 300_000);
  afterAll(async () => {
    for (const c of clients) c.destroy();
    await srv?.shutdown();
    await w?.stop();
  });

  it('[BH-model-557][BH-model-558] 직접 지정 → 값 바꿈 → 도메인으로 되돌림 — 갱신마다 감사 행(대상 · 이전 → 새 값 · 사유 · 순번), 다른 칸 갱신은 감사 없음', async () => {
    const areaId = await w.newArea('HR', '주문관리');
    const doc = createDoc({ systemCode: 'HR', area: areaId, ver: 1 });
    addEntity(doc, { id: 'e1', name: '주문', phys: 'TB_ORD', attrs: [{ id: 'a1', name: '전화번호', phys: 'TELNO' }, { id: 'a2', name: '주문일자', phys: 'ORD_DT' }] });
    await w.sql(`insert into model.ydoc_checkpoints (area_id, ver, seq, kind, state, schema_ver) values ($1, 1, 0, 'manual', $2, $3)`, [areaId, Buffer.from(Y.encodeStateAsUpdate(doc)), SCHEMA_VER]);
    const c = await TestClient.open({ url: srv.url, name: docName(areaId, 1), cookie: w.tok.mod });
    clients.push(c);
    const step = async (fn: () => void, what: string) => {
      const before = c.acked;
      fn();
      await waitFor(() => c.acked > before, 10_000, what);
    };

    await step(() => setAttr(c.doc, 'e1', 'a2', { name: '주문일' }), '다른 칸 저장');
    expect(await audits(areaId)).toEqual([]);

    await step(() => setAttr(c.doc, 'e1', 'a1', { sec: SEC }), '직접 지정 저장');
    const next = { ...SEC, enc: 'two' as const, why: '조회 화면에 복호화가 필요함' };
    await step(() => setAttr(c.doc, 'e1', 'a1', { sec: next }), '값 바꿈 저장');
    await step(() => setAttr(c.doc, 'e1', 'a1', { sec: null }), '되돌림 저장');

    const s = await seqs(areaId);
    const rows = await audits(areaId);
    const at = { areaId, ver: 1, entityId: 'e1', attrId: 'a1', column: 'TELNO' };
    const common = { target: '주문관리 › 주문 › 전화번호(TELNO)', actor_id: 'mod', actor_name: '시험 mod', sys_code: 'HR' };
    expect(rows).toEqual([
      { ...common, act: ATTR_SECURITY_AUDIT.set, why: SEC.why, before: { ...at, sec: null }, after: { ...at, sec: SEC, seq: s[1] } },
      { ...common, act: ATTR_SECURITY_AUDIT.set, why: next.why, before: { ...at, sec: SEC }, after: { ...at, sec: next, seq: s[2] } },
      { ...common, act: ATTR_SECURITY_AUDIT.reset, why: '', before: { ...at, sec: next }, after: { ...at, sec: null, seq: s[3] } },
    ]);
    // 감사 행의 순번은 그 갱신이 저장된 순번이다(같은 트랜잭션)
    expect(s).toHaveLength(4);
  }, 60_000);

  it('[BH-model-557] 수정 1 TP5407-01 — 오프라인에서 속성을 만들고 보안을 직접 지정한 뒤 재연결(두 편집이 한 갱신) — 저장과 함께 set 감사 행', async () => {
    const areaId = await w.newArea('HR', '재연결관리');
    const doc = createDoc({ systemCode: 'HR', area: areaId, ver: 1 });
    addEntity(doc, { id: 'e1', name: '환자', phys: 'TB_PAT', attrs: [{ id: 'a1', name: '환자번호', phys: 'PAT_NO' }] });
    await w.sql(`insert into model.ydoc_checkpoints (area_id, ver, seq, kind, state, schema_ver) values ($1, 1, 0, 'manual', $2, $3)`, [areaId, Buffer.from(Y.encodeStateAsUpdate(doc)), SCHEMA_VER]);
    const c = await TestClient.open({ url: srv.url, name: docName(areaId, 1), cookie: w.tok.mod });
    clients.push(c);
    // 연결을 끊고(오프라인) 두 편집 — 속성 만들기 → 보안 직접 지정
    c.destroy();
    transactAtomic(c.doc, (wr) => addAttr(wr, 'e1', { id: 'a2', name: '병명', phys: 'DISEASE', ord: 2 }));
    setAttr(c.doc, 'e1', 'a2', { sec: SEC });
    // 재연결 — 같은 문서로 다시 열면 밀린 편집이 한 갱신으로 간다
    const c2 = await TestClient.open({ url: srv.url, name: docName(areaId, 1), cookie: w.tok.mod, doc: c.doc });
    clients.push(c2);
    await waitFor(() => c2.acked > 0, 10_000, '재연결 저장');
    expect(c2.of('reject')).toEqual([]);
    const s = await seqs(areaId);
    expect(s).toHaveLength(1); // 두 편집이 한 갱신(한 순번)으로 저장됨
    const at = { areaId, ver: 1, entityId: 'e1', attrId: 'a2', column: 'DISEASE' };
    expect(await audits(areaId)).toEqual([{
      act: ATTR_SECURITY_AUDIT.set, target: '재연결관리 › 환자 › 병명(DISEASE)', why: SEC.why, actor_id: 'mod', actor_name: '시험 mod', sys_code: 'HR',
      before: { ...at, sec: null }, after: { ...at, sec: SEC, seq: s[0] },
    }]);
  }, 60_000);

  it('[BH-model-557] 수정 1 TP5407-02 — 체크포인트 전체 되돌리기가 기존 속성의 보안 값을 덮어쓰면 묶음 거래에 속성별 보안 감사(묶음 감사 행은 그대로)', async () => {
    const areaId = await w.newArea('HR', '되돌림관리');
    const doc = createDoc({ systemCode: 'HR', area: areaId, ver: 1 });
    addEntity(doc, { id: 'e1', name: '회원', phys: 'TB_MBR', attrs: [{ id: 'a1', name: '휴대폰', phys: 'HP_NO', sec: SEC }, { id: 'a2', name: '가입일', phys: 'JOIN_DT' }] });
    await w.sql(`insert into model.ydoc_checkpoints (area_id, ver, seq, kind, state, schema_ver) values ($1, 1, 0, 'manual', $2, $3)`, [areaId, Buffer.from(Y.encodeStateAsUpdate(doc)), SCHEMA_VER]);
    const c = await TestClient.open({ url: srv.url, name: docName(areaId, 1), cookie: w.tok.mod });
    clients.push(c);
    // 사람이 보안 값을 도메인으로 되돌림(reset 감사 1행) → 시점 0으로 전체 되돌리기가 그 값을 다시 덮어씀
    const before = c.acked;
    setAttr(c.doc, 'e1', 'a1', { sec: null });
    await waitFor(() => c.acked > before, 10_000, '되돌림 저장');
    const sessRev = Number((await w.sql<{ sess_rev: string }>(`select sess_rev from iam.users where id = 'mod'`))[0]!.sess_rev);
    const payload: CheckpointRestorePayload = { source: { kind: 'checkpoint', seq: 0, cpKind: 'manual' }, mode: 'all', keys: [], label: '작업본 전체 되돌리기 전' };
    const req: BatchRequest = {
      kind: 'checkpoint_restore', requestKey: checkpointRestoreRequestKey(areaId, 1, 'mod', randomUUID()), baseSeq: 1,
      expect: { importBatchId: null, importBatchRev: null }, actor: { id: 'mod', name: '시험 mod', sessRev },
      origin: { ip: '127.0.0.1', ua: null, requestId: null },
      audit: { act: '작업본 전체 되돌리기', kind: 'work', target: `${areaId}:1`, why: '시점 l', sysCode: 'HR', after: { cpId: 'x' } },
      payload,
    };
    const res = await fetch(`${srv.rpcUrl}${batchPath(COLLAB_RPC_PREFIX, areaId, 1)}`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-neodb-rpc-secret': SECRET }, body: JSON.stringify(req),
    });
    const body = await res.json() as { seqTo: number };
    expect(res.status, JSON.stringify(body)).toBe(200);
    const at = { areaId, ver: 1, entityId: 'e1', attrId: 'a1', column: 'HP_NO' };
    const common = { target: '되돌림관리 › 회원 › 휴대폰(HP_NO)', actor_id: 'mod', actor_name: '시험 mod', sys_code: 'HR' };
    expect(await audits(areaId)).toEqual([
      { ...common, act: ATTR_SECURITY_AUDIT.reset, why: '', before: { ...at, sec: SEC }, after: { ...at, sec: null, seq: 1 } },
      { ...common, act: ATTR_SECURITY_AUDIT.set, why: SEC.why, before: { ...at, sec: null }, after: { ...at, sec: SEC, seq: body.seqTo } },
    ]);
    // 묶음 감사 행(작업본 전체 되돌리기)도 같은 순번으로 그대로
    const batchRows = await w.sql<{ act: string; seq: string }>(`select act, after->>'seqTo' as seq from audit.events where act = '작업본 전체 되돌리기' and target = $1`, [`${areaId}:1`]);
    expect(batchRows).toEqual([{ act: '작업본 전체 되돌리기', seq: String(body.seqTo) }]);
  }, 60_000);

  it('[BH-model-558] 수정 2 TP5407-06 — 참조 가져오기(원본 확정본 복사)로 승계한 보안 값은 ‘보안 속성 직접 지정’ 감사가 없다(서버가 원본과 대조 — COLLAB_CHECK_NEW_REFS)', async () => {
    // 원본 영역의 확정본 v1 — 속성에 보안 직접 지정 값
    const area = await w.newArea('HR', '참조원본407');
    const entity = { name: '회원', phys: 'TB_MBR', desc: '', attrs: [{ name: '휴대폰', phys: 'HP_NO', type: 'V', len: 20, scale: null, pk: false, nn: false, dom: null, desc: '', sec: SEC }] };
    const body = JSON.stringify({ entities: [{ id: 'e-src', ...entity }], relations: [], views: [], memos: [] });
    const [s] = await w.sql<{ id: string }>(`insert into model.snapshots (area_id, ver, hash, body, seq, by, check_ver) values ($1, 1, $2, $3, 1, 'mod', $4) returning id`,
      [area, createHash('sha256').update(area).digest('hex'), body, defaultCheckPolicy().ver]);
    await w.sql(`update model.model_versions set state = 'review', snapshot_id = $2 where area_id = $1 and ver = 1`, [area, s!.id]);
    await w.sql(`update model.model_versions set state = 'confirmed' where area_id = $1 and ver = 1`, [area]);
    const src: RefSource = { area, id: 'e-src', ver: 1, entity };

    const here = await w.newArea('HR', '참조대상407');
    await w.sql(`insert into model.ydoc_checkpoints (area_id, ver, seq, kind, state, schema_ver) values ($1, 1, 0, 'manual', $2, $3)`,
      [here, Buffer.from(Y.encodeStateAsUpdate(createDoc({ systemCode: 'HR', area: here, ver: 1 }))), SCHEMA_VER]);
    const c = await TestClient.open({ url: srv.url, name: docName(here, 1), cookie: w.tok.mod });
    clients.push(c);
    expect(importRefCopies(c.doc, [{ source: src, x: 5, y: 5 }]).ok).toBe(true);
    await waitFor(() => c.lastAckSeq >= 1, 10_000, '참조 가져오기 저장');
    expect(c.of('reject')).toEqual([]);
    expect(await seqs(here)).toHaveLength(1);
    // 사본 속성에 보안 값이 실제로 승계됐다(저장된 갱신을 새 문서에 풀어 확인)
    const ups = await w.sql<{ update: Buffer }>(`select update from model.ydoc_updates where area_id = $1 and ver = 1`, [here]);
    const got = new Y.Doc();
    Y.applyUpdate(got, Y.encodeStateAsUpdate(createDoc({ systemCode: 'HR', area: here, ver: 1 })));
    for (const u of ups) Y.applyUpdate(got, new Uint8Array(u.update));
    const secs: unknown[] = [];
    got.getMap('entities').forEach((e) => ((e as Y.Map<unknown>).get('attrs') as Y.Map<Y.Map<unknown>>).forEach((a) => secs.push(a.get('sec'))));
    expect(secs).toEqual([SEC]);
    // 승계 값 — 보안 직접 지정 감사 없음
    expect(await audits(here)).toEqual([]);
  }, 60_000);
});
