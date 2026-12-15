// T-P5-407 F-1688 통합 — 실제 collab 서버(포트 0) + @hocuspocus/provider + Testcontainers Postgres.
// 편집자가 공동 편집으로 속성 보안 칸을 직접 지정 · 도메인으로 되돌리면 서버가 그 갱신 저장과 한 트랜잭션에 감사 행을 넣는다
// (화면의 별도 요청 없음). 대상 · 이전 → 새 값 · 사유 · 반영 순번 · 행위자 · 시스템. 보안 칸이 아닌 갱신은 감사 없음.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { ATTR_SECURITY_AUDIT } from '@neodb/domain';
import { SCHEMA_VER, addEntity, createDoc, docName, setAttr } from '@neodb/model-doc';
import { startCollab, type CollabServer } from '../../src/server.js';
import { TestClient, waitFor } from './client.js';
import { startWorld, type World } from './setup.js';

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
    srv = await startCollab(w.cfg({}), () => undefined);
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
});
