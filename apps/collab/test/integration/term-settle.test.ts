// T-P3-046 · F-943(BH-model-016 서버 몫) — 엔터티 용어 신청이 반려 · 회수로 끝난 뒤 모델을 열면 남은 미승인 물리명 · 신청 연결을 정리한다(목업 app.js entReqSettle 1825줄).
// 사람이 그 뒤 고친 물리명 · 진행 중/승인 문서 · 속성 · 검토 중/확정 판 · 고정 중 · 조회 전용 접속은 그대로.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { defaultCheckPolicy } from '@neodb/domain';
import { insertSnapshot } from '../../../../packages/db/test/integration/snapshot-fixture.js';
import { SCHEMA_VER, addEntity, createDoc, docName, setAttrStd, setEntityStd, toSnapshot } from '@neodb/model-doc';
import { SETTLE_AUDIT_ACT } from '../../src/edit/settle.js';
import { startCollab, type CollabServer } from '../../src/server.js';
import { TestClient, waitFor } from './client.js';
import { startWorld, type World } from './setup.js';

describe('통합: 끝난 엔터티 용어 신청 정리(T-P3-046 · F-943)', () => {
  let w: World;
  let srv: CollabServer;
  const clients: TestClient[] = [];
  const open = async (who: string, areaId: string) => { const c = await TestClient.open({ url: srv.url, name: docName(areaId, 1), cookie: w.tok[who]! }); clients.push(c); return c; };
  const ent = (c: TestClient, id = 'e1') => toSnapshot(c.doc).entities.find((x) => x.id === id)!;
  const pause = (ms = 700) => new Promise((r) => setTimeout(r, ms));
  const audits = (areaId: string) => w.sql<{ actor_id: string | null; after: unknown; before: unknown }>(`select actor_id, before, after from audit.events where act = $1 and target = $2`, [SETTLE_AUDIT_ACT, `${areaId}:1`]);
  const seqs = async (areaId: string) => (await w.sql<{ seq: string; user_id: string | null }>(`select seq, user_id from model.ydoc_updates where area_id = $1 order by seq`, [areaId]));

  async function doc(step: string, o: { item?: string; kind?: string; name?: string; abbr?: string } = {}): Promise<string> {
    const id = `D-${randomUUID().slice(0, 8)}`;
    const done = ['done', 'rejected', 'withdrawn'].includes(step);
    await w.sql(`insert into appr.documents (id, type, step, line, req, key, why, done_at) values ($1, 'dict', $2, array['da'], 'mod', $1, '용어 신청', ${done ? 'now()' : 'null'})`, [id, step]);
    await w.sql(`insert into appr.doc_items (doc_id, key, seq, kind, op, name, abbr, status, reject_why, rejected_by, rejected_at) values ($1, 'i1', 1, $2, 'add', $3, $4, $5::text,
      case when $5::text = 'rejected' then '다른 용어를 쓰세요' end, case when $5::text = 'rejected' then 'viewer' end, case when $5::text = 'rejected' then now() end)`,
      [id, o.kind ?? 'entity-term', o.name ?? '배송기본', o.abbr ?? 'DLV_M', o.item ?? 'pending']);
    return id;
  }
  /** 영역 — 엔터티 e1(배송기본 · 신청 물리명 DLV_M) · 속성 a1(용어 신청) */
  async function area(reqDoc: string | null, o: { phys?: string; name?: string; attrDoc?: string } = {}): Promise<string> {
    const areaId = await w.newArea('HR', `정리-${randomUUID().slice(0, 6)}`);
    const d = createDoc({ systemCode: 'HR', area: areaId, ver: 1 });
    addEntity(d, { id: 'e1', name: o.name ?? '배송기본', phys: o.phys ?? 'DLV_M', attrs: [{ id: 'a1', name: '배송번호', phys: 'DLV_NO', type: 'V', len: 10 }] });
    if (reqDoc) setEntityStd(d, 'e1', { reqDoc });
    if (o.attrDoc) setAttrStd(d, 'e1', 'a1', { s: 'req', reqDoc: o.attrDoc });
    await w.sql(`insert into model.ydoc_checkpoints (area_id, ver, seq, kind, state, schema_ver) values ($1, 1, 0, 'manual', $2, $3)`, [areaId, Buffer.from(Y.encodeStateAsUpdate(d)), SCHEMA_VER]);
    return areaId;
  }

  beforeAll(async () => {
    w = await startWorld();
    srv = await startCollab(w.cfg(), () => undefined);
  }, 300_000);
  afterAll(async () => {
    for (const c of clients) c.destroy();
    await srv?.shutdown();
    await w?.stop();
  });

  it.each([['반려', 'rejected', 'pending'], ['회수', 'withdrawn', 'pending'], ['항목 반려(문서는 완료)', 'done', 'rejected'], ['항목 반려(문서는 진행 중)', 'da', 'rejected']])(
    '[F-943][BH-model-016] 엔터티 용어 신청 %s — 열면 미승인 물리명과 신청 연결이 지워져 저장 · 감사 1 · 다시 열어도 한 번뿐', async (_n, step, item) => {
      const id = await doc(step, { item });
      const areaId = await area(id);
      const c = await open('mod', areaId);
      await waitFor(() => ent(c).phys === '', 10_000, '물리명 정리');
      expect(ent(c)).not.toHaveProperty('reqDoc');
      expect(ent(c).attrs[0]).toMatchObject({ phys: 'DLV_NO' });
      const c2 = await open('mod2', areaId);
      await pause();
      expect(ent(c2).phys).toBe('');
      const s = await seqs(areaId);
      expect(s).toEqual([{ seq: '1', user_id: null }]);
      const a = await audits(areaId);
      expect(a).toHaveLength(1);
      expect(a[0]).toMatchObject({ actor_id: null, before: { entities: [{ id: 'e1', phys: 'DLV_M', reqDoc: id }] } });
      // 작성 상태는 사람이 편집한 것이 아니므로 바뀌지 않는다
      expect((await w.sql<{ work_st: string | null }>(`select work_st from model.model_versions where area_id = $1`, [areaId]))[0]!.work_st).toBeNull();
    });

  it('[F-943] 사람이 그 뒤 직접 고친 물리명은 그대로 두고 신청 연결만 지운다', async () => {
    const areaId = await area(await doc('rejected'), { phys: 'MY_DLV' });
    const c = await open('mod', areaId);
    await waitFor(() => !('reqDoc' in ent(c)), 10_000, '연결 정리');
    expect(ent(c).phys).toBe('MY_DLV');
  });

  it('[F-943] 그대로 두는 것 — 진행 중 · 승인 문서 · 없는 문서 · 같은 이름 항목이 없는 문서(이름을 바꾼 엔터티) · 반려된 속성 용어', async () => {
    const attrDoc = await doc('rejected', { kind: 'term', name: '배송번호', abbr: 'DLV_NO' });
    const ids = [await area(await doc('da')), await area(await doc('done', { item: 'applied' })), await area('없는문서'), await area(await doc('rejected'), { name: '새배송' }), await area(null, { attrDoc })];
    for (const areaId of ids) {
      const c = await open('mod', areaId);
      await pause(400);
      expect(ent(c).phys, areaId).toBe('DLV_M');
      expect(ent(c).attrs[0]!.phys).toBe('DLV_NO');
      expect(await seqs(areaId)).toEqual([]);
    }
  });

  it('[F-943][ARCH-13.2] 조회 전용 접속 · 고정 중 · 검토 중 판은 바꾸지 않는다 — 편집할 수 있는 사람이 열면 그때 정리', async () => {
    const areaId = await area(await doc('rejected'));
    const v = await open('viewer', areaId);
    await pause(400);
    expect(ent(v).phys).toBe('DLV_M');
    await w.sql(`update model.model_versions set frozen_seq = 0, frozen_hash = $2, frozen_at = now(), frozen_by = 'mod', freeze_key = 'k', freeze_expires_at = now() + interval '1 hour' where area_id = $1`, [areaId, 'a'.repeat(64)]);
    const m = await open('mod', areaId);
    await pause(400);
    expect(ent(m).phys).toBe('DLV_M');
    expect(await seqs(areaId)).toEqual([]);
    await w.sql(`update model.model_versions set frozen_seq = null, frozen_hash = null, frozen_at = null, frozen_by = null, freeze_key = null, freeze_expires_at = null where area_id = $1`, [areaId]);
    await w.sql(`select pg_notify('model_version_state', $1)`, [JSON.stringify({ areaId, ver: 1, event: 'unfrozen', state: 'edit', seq: null, hash: null, docId: null, at: new Date().toISOString() })]);
    await pause(400);
    const m2 = await open('mod2', areaId);
    await waitFor(() => ent(m2).phys === '', 10_000, '고정 해제 뒤 정리');
    // 확정 판
    const fixed = await area(await doc('rejected'));
    const snap = await insertSnapshot(w.pg.owner.pool, { areaId: fixed, ver: 1, by: 'mod', checkVer: defaultCheckPolicy().ver });
    await w.sql(`update model.model_versions set state = 'confirmed', snapshot_id = $2 where area_id = $1`, [fixed, snap.id]);
    const f = await open('mod', fixed);
    await pause(400);
    expect(ent(f).phys).toBe('DLV_M');
    expect(await seqs(fixed)).toEqual([]);
  });
});
