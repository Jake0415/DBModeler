// T-P6-G7B · F-1176 — 중지 타입 저장 잠금: 타입 사용 중지 · 옮기기(api — types.rules 배타 자문 잠금)와 모델 저장이 겹쳐도 중지 타입을 쓰는 갱신은 저장되지 않는다.
//  · 쓰기 판정: 사용 중지한 타입을 새로 쓰는 갱신 = reject CONFLICT_STATE · detail.reason 'retired'(api 타입 중지 거절과 같은 코드) · DB 행 0
//  · 동시성: 사용 중지 트랜잭션이 잠금을 쥔 채 진행 중일 때 저장 → 저장은 기다린다(ACK 없음) → 중지 커밋 뒤 거절(행 0) · 교착 없음
//  · 타입을 쓰지 않는 저장은 잠금을 기다리지 않는다
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { addAttribute, addEntity, docName, entitiesMap, setAttr } from '@neodb/model-doc';
import { startCollab, type CollabServer } from '../../src/server.js';
import { TestClient, waitFor } from './client.js';
import { startWorld, type World } from './setup.js';

let w: World;
let app: CollabServer;
const open: TestClient[] = [];
const rows = async (area: string) => Number((await w.sql<{ n: string }>(`select count(*) as n from model.ydoc_updates where area_id = $1`, [area]))[0]!.n);
async function connectSynced(name: string) {
  const c = await TestClient.open({ url: app.url, name, cookie: w.tok.mod, origin: `http://127.0.0.1:${app.port}` });
  open.push(c);
  await waitFor(() => c.of('ack').length > 0, 5000, `첫 동기화 ACK(${name})`);
  return c;
}
/** 시험 타입 — 추가 타입(사용) */
async function newType(ab: string, name: string) {
  await w.sql(`insert into types.logical_types (ab, name, arg, kind, status) values ($1, $2, '', 'add', '사용')`, [ab, name]);
}
const savedAcks = (c: TestClient) => c.of('ack').length;
/** DB 갱신을 모두 재생한 문서의 속성 타입(중복 없음 · 정렬) */
async function serverTypes(area: string): Promise<string[]> {
  const doc = new Y.Doc();
  for (const u of await w.sql<{ update: Buffer }>(`select update from model.ydoc_updates where area_id = $1 order by ver, seq`, [area])) Y.applyUpdate(doc, new Uint8Array(u.update));
  const out = new Set<string>();
  entitiesMap(doc).forEach((e) => {
    const attrs = e.get('attrs');
    if (attrs instanceof Y.Map) attrs.forEach((a) => { const t = a instanceof Y.Map ? a.get('type') : undefined; if (typeof t === 'string') out.add(t); });
  });
  return [...out].sort();
}

beforeAll(async () => {
  w = await startWorld();
  app = await startCollab(w.cfg(), () => undefined);
}, 300_000);
afterAll(async () => {
  for (const c of open) c.destroy();
  await app?.shutdown();
  await w?.stop();
});

describe('F-1176 중지 타입 저장 잠금', () => {
  it('[F-1176] 사용 중지한 타입을 새로 쓰는 갱신(새 속성 · 타입 바꿈) = reject CONFLICT_STATE · detail retired · 행 0, 사용 중 타입은 저장', async () => {
    await newType('QZA', 'G7B중지타입');
    await newType('QZB', 'G7B사용타입');
    await w.sql(`update types.logical_types set status = '중지' where ab = 'QZA'`);
    const area = await w.newArea('HR', '중지타입저장');
    const c = await connectSynced(docName(area, 1));
    // 사용 중 타입 — 저장된다
    const a0 = c.acked;
    addEntity(c.doc, { id: 'e-t1', name: '타입엔터티' });
    const aid = addAttribute(c.doc, 'e-t1', { name: '사용속성', type: 'QZB' });
    await waitFor(() => c.acked >= a0 + 2, 5000, '사용 타입 저장 ACK(엔터티 · 속성 갱신 둘)'); // 두 갱신이 따로 저장될 수 있다
    const n0 = await rows(area);
    expect(n0).toBeGreaterThan(0);
    expect(await serverTypes(area)).toEqual(['QZB']);
    // 새 속성에 중지 타입
    addAttribute(c.doc, 'e-t1', { name: '중지속성', type: 'QZA' });
    await waitFor(() => c.of('reject').length > 0, 5000, '중지 타입 새 속성 거부');
    expect(c.of('reject')[0]).toMatchObject({ reason: 'CONFLICT_STATE', detail: { entityId: 'e-t1', reason: 'retired' } });
    expect(await rows(area)).toBe(n0);
    // 있던 속성의 타입을 중지 타입으로 바꿈 — 새 연결(거부받은 클라이언트는 문서를 다시 받는다)
    c.destroy();
    const c2 = await connectSynced(docName(area, 1));
    expect(c2.doc.getMap('entities').has('e-t1')).toBe(true);
    setAttr(c2.doc, 'e-t1', aid, { type: 'QZA' });
    await waitFor(() => c2.of('reject').length > 0, 5000, '타입 바꿈 거부');
    expect(c2.of('reject')[0]).toMatchObject({ reason: 'CONFLICT_STATE', detail: { entityId: 'e-t1', reason: 'retired' } });
    expect(await rows(area)).toBe(n0);
    expect(await serverTypes(area), 'DB 갱신에 중지 타입 없음').toEqual(['QZB']);
  });

  it('[F-1176] 동시성 — 사용 중지 트랜잭션(types.rules 배타 잠금)이 진행 중일 때의 저장은 기다렸다가 중지 커밋 뒤 거절(행 0 · ACK 없음) · 교착 없음 · 타입 없는 저장은 기다리지 않음', async () => {
    await newType('QZC', 'G7B경합타입');
    const area = await w.newArea('HR', '중지타입경합');
    const c = await connectSynced(docName(area, 1));
    addEntity(c.doc, { id: 'e-r1', name: '경합엔터티' });
    await waitFor(() => c.of('ack').length > 1, 5000, '엔터티 저장');
    const n0 = await rows(area);
    // api setStatus와 같은 순서 — 자문 잠금(배타) → 행 바꿈, 커밋은 붙든다
    const api = await w.pg.pool.connect();
    try {
      await api.query('begin');
      await api.query(`select pg_advisory_xact_lock(hashtext('types.rules'))`);
      await api.query(`update types.logical_types set status = '중지', rev = rev + 1 where ab = 'QZC'`);
      // 타입을 쓰지 않는 저장은 잠금과 상관없이 저장된다
      const a1 = savedAcks(c);
      const t0 = Date.now();
      addEntity(c.doc, { id: 'e-r2', name: '타입없는엔터티' });
      await waitFor(() => savedAcks(c) > a1, 5000, '타입 없는 저장 — 잠금을 기다리지 않음');
      expect(Date.now() - t0).toBeLessThan(3000);
      const n1 = await rows(area);
      // 이 갱신의 쓰기 판정은 아직 커밋되지 않은 중지를 보지 못한다(사용) — 저장 트랜잭션이 공유 잠금에서 기다린다
      const a2 = savedAcks(c);
      addAttribute(c.doc, 'e-r1', { name: '경합속성', type: 'QZC' });
      await new Promise((r) => setTimeout(r, 1500));
      expect(savedAcks(c), '중지 트랜잭션이 끝날 때까지 ACK 없음').toBe(a2);
      const waiting = await w.sql<{ n: string }>(`select count(*) as n from pg_locks where locktype = 'advisory' and not granted`);
      expect(Number(waiting[0]!.n), '저장이 자문 잠금에서 기다린다').toBeGreaterThan(0);
      await api.query('commit');
      // 중지 커밋 뒤 — 저장 거절(문서를 내려 다시 적재) · 행 그대로
      await waitFor(() => c.closeReasons.includes('owner-conflict'), 10_000, '저장 거절 뒤 문서 내림');
      expect(savedAcks(c) === a2 || c.of('reject').some((r) => r.reason === 'CONFLICT_STATE')).toBe(true);
      expect(await rows(area)).toBe(n1);
      expect(n1).toBeGreaterThan(n0);
    } finally {
      await api.query('rollback').catch(() => undefined);
      api.release();
    }
    // 다시 붙은 문서에는 거절된 속성이 없다
    c.destroy();
    const c2 = await connectSynced(docName(area, 1));
    const attrs = (c2.doc.getMap('entities').get('e-r1') as { get(k: string): unknown } | undefined)?.get('attrs') as { size: number } | undefined;
    expect(attrs?.size ?? 0).toBe(0);
  });

  it('[F-1176] 저장 지연 — 타입을 쓰는 저장 20번의 평균(공유 자문 잠금 포함)을 남긴다', async () => {
    await newType('QZD', 'G7B지연타입');
    const area = await w.newArea('HR', '중지타입지연');
    const c = await connectSynced(docName(area, 1));
    addEntity(c.doc, { id: 'e-l', name: '지연엔터티' });
    await waitFor(() => c.of('ack').length > 1, 5000, '엔터티 저장');
    const typed: number[] = [], plain: number[] = [];
    for (let i = 0; i < 20; i++) {
      for (const [list, fn] of [[typed, () => addAttribute(c.doc, 'e-l', { name: `지연${i}`, type: 'QZD' })], [plain, () => addEntity(c.doc, { id: `e-p${i}`, name: `평${i}` })]] as const) {
        const a = savedAcks(c);
        const t = performance.now();
        fn();
        await waitFor(() => savedAcks(c) > a, 5000, '저장 ACK');
        list.push(performance.now() - t);
      }
    }
    const avg = (xs: number[]) => Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 10) / 10;
    console.log(`[F-1176 저장 지연] 타입 쓰는 저장 평균 ${avg(typed)}ms · 타입 없는 저장 평균 ${avg(plain)}ms (20번씩)`);
    expect(typed).toHaveLength(20);
  });
});
