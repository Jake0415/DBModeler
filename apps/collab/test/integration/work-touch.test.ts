// T-P2-G6F39(D-091 덧붙임 5) — 첫 저장 = 작업 중. 목업 model.html 416 saveData 끝 workTouch → app.js 719(기록이 없으면 workSet doing + 시작일).
// 공동 편집 저장 커밋(Store.saveBatch)이 같은 트랜잭션에서 작성 상태 기록(model_versions work_*)이 없을 때만 doing + 시작일을 만든다.
// 이미 기록이 있으면(작업 중 · 작업 완료) 그대로, 감사는 남기지 않는다(‘작업 완료 풀기’ 아님). 보관 · 삭제 영역은 기록하지 않는다(canSetWork).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { docName, addEntity } from '@neodb/model-doc';
import { startCollab, type CollabServer } from '../../src/server.js';
import type { UpdateRow } from '../../src/store.js';
import { TestClient, waitFor } from './client.js';
import { startWorld, type World } from './setup.js';

let w: World;
let app: CollabServer;
const open: TestClient[] = [];

beforeAll(async () => {
  w = await startWorld();
  app = await startCollab(w.cfg(), () => undefined);
}, 300_000);
afterAll(async () => {
  for (const c of open) c.destroy();
  await app?.shutdown();
  await w?.stop();
});

interface WorkCols { work_st: string | null; work_rev: string; work_start_at: Date | null; work_done_at: Date | null; work_done_by: string | null }
const workOf = async (area: string) => (await w.sql<WorkCols>(
  `select work_st, work_rev, work_start_at, work_done_at, work_done_by from model.model_versions where area_id = $1 and ver = 1`, [area]))[0]!;
/** 작성 상태 감사(대상 = ‘<영역 이름> v<ver>’) — 이 파일은 PUT …/work를 부르지 않으므로 전체 0이어야 한다 */
const workAudits = async (_area: string) => (await w.sql<{ n: string }>(
  `select count(*)::text as n from audit.events where act in ('작업 완료 표시', '작업 완료 풀기')`))[0]!.n;
const row = (seq: number, user = 'mod'): UpdateRow => ({ seq, userId: user, batchId: null, update: new Uint8Array([0, 0]), keys: [] });

describe('첫 저장 = 작업 중(T-P2-G6F39)', () => {
  it('[BH-model-528][BH-model-534] 첫 저장 커밋 → 기록 doing · rev 1 · 시작일(저장 시각) · 감사 없음, 두 번째 저장 → 그대로', async () => {
    const area = await w.newArea('HR', '첫저장');
    expect((await workOf(area)).work_st).toBeNull();
    const before = new Date(Date.now() - 1000);
    await app.store.saveBatch(area, 1, [row(1)]);
    const w1 = await workOf(area);
    expect(w1.work_st).toBe('doing');
    expect(w1.work_rev).toBe('1');
    expect(w1.work_start_at).not.toBeNull();
    expect(w1.work_start_at!.getTime()).toBeGreaterThanOrEqual(before.getTime());
    expect(w1.work_done_at).toBeNull();
    expect(w1.work_done_by).toBeNull();
    expect(await workAudits(area)).toBe('0');
    // 두 번째 저장 — 기록 그대로(rev · 시작일 바뀌지 않음)
    await app.store.saveBatch(area, 1, [row(2)]);
    const w2 = await workOf(area);
    expect(w2).toEqual(w1);
    expect(await workAudits(area)).toBe('0');
  });

  it('[BH-model-528] 작업 완료 상태에서 저장 → 기록 그대로(done · rev · 완료일 · 완료자 유지)', async () => {
    const area = await w.newArea('HR', '완료저장');
    await w.sql(`update model.model_versions set work_st = 'done', work_rev = 3, work_start_at = now() - interval '2 days', work_done_at = now() - interval '1 day', work_done_by = 'mod'
      where area_id = $1 and ver = 1`, [area]);
    const w0 = await workOf(area);
    await app.store.saveBatch(area, 1, [row(1)]);
    expect(await workOf(area)).toEqual(w0);
  });

  it('[BH-model-528] 보관(사용 중지)된 영역의 저장 → 기록하지 않는다(canSetWork — 목업 workSet과 같이)', async () => {
    const area = await w.newArea('HR', '보관저장');
    await w.sql(`update catalog.areas set off = true where id = $1`, [area]);
    await app.store.saveBatch(area, 1, [row(1)]);
    expect((await workOf(area)).work_st).toBeNull();
  });

  it('[BH-model-528] 저장이 실패하면(같은 순번) 기록도 남지 않는다 — 한 트랜잭션', async () => {
    const area = await w.newArea('HR', '실패저장');
    await w.sql(`insert into model.ydoc_updates (area_id, ver, seq, user_id, update) values ($1, 1, 1, 'mod', '\\x0000')`, [area]);
    await expect(app.store.saveBatch(area, 1, [row(1)])).rejects.toThrow();
    expect((await workOf(area)).work_st).toBeNull();
  });

  it('[BH-model-528] 동시 저장 두 번(서로 다른 순번) → 기록 하나(rev 1)', async () => {
    const area = await w.newArea('HR', '동시저장');
    await Promise.all([app.store.saveBatch(area, 1, [row(1)]), app.store.saveBatch(area, 1, [row(2)])]);
    const w1 = await workOf(area);
    expect(w1.work_st).toBe('doing');
    expect(w1.work_rev).toBe('1');
  });

  it('[BH-model-534] 실제 편집(웹소켓) 한 번 → 커밋 ACK 뒤 기록 doing + 시작일', async () => {
    const area = await w.newArea('HR', '편집저장');
    const c = await TestClient.open({ url: app.url, name: docName(area, 1), cookie: w.tok.mod, origin: `http://127.0.0.1:${app.port}` });
    open.push(c);
    addEntity(c.doc, { id: 'e-w', name: '작성' });
    await waitFor(() => c.acked >= 2, 5000, '저장');
    const w1 = await workOf(area);
    expect(w1.work_st).toBe('doing');
    expect(w1.work_start_at).not.toBeNull();
    expect(await workAudits(area)).toBe('0');
  });
});
