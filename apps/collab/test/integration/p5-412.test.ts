// T-P5-412 통합 — D-175(951 P5A-2): 기본 설정(COLLAB_CHECK_NEW_REFS 꺼짐)에서도 공동 편집으로 넣은 새 참조 사본의 원본이
// 다른 시스템 영역이면 거부한다(설정 켬 거부와 같은 응답 — reject ref-modified · 저장 · ACK 없음). 같은 시스템 원본은 지금처럼 저장.
// 실제 collab 서버(포트 0) + @hocuspocus/provider + Testcontainers Postgres. 951 재현(p5-bypass ‘[발견 P5A-2]’)과 같은 조건: 모델러가 자기 영역 문서에 addEntity({ ref: 다른 시스템 영역 }).
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { addEntity, deleteEntity, docName, entitiesMap } from '@neodb/model-doc';
import { startCollab, type CollabServer } from '../../src/server.js';
import { TestClient, waitFor } from './client.js';
import { startWorld, type World } from './setup.js';

describe('통합: 새 참조 사본의 같은 시스템 판정(T-P5-412 · D-175)', () => {
  let w: World;
  let srv: CollabServer;
  const clients: TestClient[] = [];
  const rows = async (area: string) => Number((await w.sql<{ n: string }>(`select count(*) as n from model.ydoc_updates where area_id = $1`, [area]))[0]!.n);
  const open = async (area: string, cookie = w.tok.mod) => {
    const c = await TestClient.open({ url: srv.url, name: docName(area, 1), cookie });
    clients.push(c);
    // 첫 동기화 ACK(내용 없음)까지 기다린다 — 접속 뒤 늦게 오면 쓰기 전 ACK 기준이 0으로 잡혀 저장으로 센다(T-P5-G6F1 · F-1180과 같은 경쟁)
    await waitFor(() => c.acked === 1, 10_000, '첫 동기화 ACK');
    return c;
  };

  beforeAll(async () => {
    w = await startWorld();
    srv = await startCollab(w.cfg({}), () => undefined); // 기본 설정 — COLLAB_CHECK_NEW_REFS 없음
  }, 300_000);
  afterAll(async () => {
    for (const c of clients) c.destroy();
    await srv?.shutdown();
    await w?.stop();
  });

  it('[D-175][P5A-2] 기본 설정 — 다른 시스템(FIN) 원본 참조 사본은 거부(ref-modified · 저장 · ACK 없음), 문서에 남지 않는다', async () => {
    const area = await w.newArea('HR', '412 다른 시스템');
    const c = await open(area);
    const acked = c.acked;
    addEntity(c.doc, { id: 'e-xsys', name: '고객', phys: 'TB_CUST', ref: { area: w.areas.fin, id: 'nope', ver: 1 } });
    await waitFor(() => c.of('reject').length > 0, 10_000, '다른 시스템 참조 거부');
    expect(c.of('reject')[0]).toMatchObject({ reason: 'ref-modified', issues: [{ code: 'ref-modified', path: 'entities.e-xsys' }] });
    expect(c.acked).toBe(acked);
    expect(await rows(area)).toBe(0);
    const v = await open(area);
    expect(entitiesMap(v.doc).has('e-xsys')).toBe(false);
  }, 60_000);

  it('[D-175] 기본 설정 — 원본 영역을 모르면(없는 영역 · 영역 형식이 틀림) 거부', async () => {
    const area = await w.newArea('HR', '412 모르는 영역');
    const c = await open(area);
    addEntity(c.doc, { id: 'e-none', name: '고객', ref: { area: '00000000-0000-4000-8000-00000000dead', id: 'x', ver: 1 } });
    await waitFor(() => c.of('reject').length > 0, 10_000, '없는 영역 거부');
    expect(c.of('reject')[0]).toMatchObject({ reason: 'ref-modified', issues: [{ code: 'ref-modified', path: 'entities.e-none' }] });
    const d = await open(area);
    addEntity(d.doc, { id: 'e-odd', name: '고객2', ref: { area: 'a-x', id: 'x' } });
    await waitFor(() => d.of('reject').length > 0, 10_000, '형식이 틀린 영역 거부');
    expect(d.of('reject')[0]).toMatchObject({ reason: 'ref-modified', issues: [{ code: 'ref-modified', path: 'entities.e-odd' }] });
    expect(await rows(area)).toBe(0);
  }, 60_000);

  it('[D-175] 기본 설정 — 같은 시스템(HR) 원본 참조 사본은 지금처럼 저장(원본 대조 없음) · 다른 연결도 받는다', async () => {
    const area = await w.newArea('HR', '412 같은 시스템');
    const c = await open(area);
    const acked = c.acked;
    addEntity(c.doc, { id: 'e-same', name: '고객', phys: 'TB_CUST', ref: { area: w.areas.hr2.toUpperCase(), id: 'e-any', ver: 1 } });
    await waitFor(() => c.acked > acked, 10_000, '같은 시스템 참조 저장');
    expect(c.of('reject')).toEqual([]);
    expect(await rows(area)).toBe(1);
    const v = await open(area);
    expect(entitiesMap(v.doc).has('e-same')).toBe(true);
  }, 60_000);

  it('[TP5412-01] 기본 설정 — 다른 시스템(FIN) 원본 새 사본을 지운 채 넣어도 거부(저장 · ACK 없음) — 뒤의 복원으로 우회하지 못한다', async () => {
    const area = await w.newArea('HR', '412 지운 새 사본');
    const c = await open(area);
    const acked = c.acked;
    c.doc.transact(() => {
      addEntity(c.doc, { id: 'e-xdel', name: '고객', phys: 'TB_CUST', ref: { area: w.areas.fin, id: 'nope', ver: 1 } });
      deleteEntity(c.doc, 'e-xdel', { by: 'mod', grp: 'g-xdel' });
    });
    await waitFor(() => c.of('reject').length > 0, 10_000, '지운 새 사본 거부');
    expect(c.of('reject')[0]).toMatchObject({ reason: 'ref-modified', issues: [{ code: 'ref-modified', path: 'entities.e-xdel' }] });
    expect(c.acked).toBe(acked);
    expect(await rows(area)).toBe(0);
    const v = await open(area);
    expect(entitiesMap(v.doc).has('e-xdel')).toBe(false);
  }, 60_000);

  it('[TP5412-02] 영역 시스템을 읽는 동안 세션이 끝나면(행 삭제 — 알림 없음) 저장 · ACK 없이 닫는다', async () => {
    const area = await w.newArea('HR', '412 조회 중 세션 종료');
    const tok = await w.newSession('mod');
    const c = await open(area, tok);
    const acked = c.acked;
    const real = srv.store.areaSystems.bind(srv.store);
    let free!: () => void;
    const gate = new Promise<void>((r) => { free = r; });
    const spy = vi.spyOn(srv.store, 'areaSystems').mockImplementation(async (...q) => { await gate; return real(...q); });
    try {
      addEntity(c.doc, { id: 'e-gone', name: '고객', phys: 'TB_CUST', ref: { area: w.areas.hr2, id: 'e-any', ver: 1 } }); // 같은 시스템 — 세션이 살아 있으면 저장될 쓰기
      await waitFor(() => spy.mock.calls.length === 1, 10_000, '조회 시작');
      await w.sql(`delete from iam.sessions where id = $1`, [createHash('sha256').update(tok).digest('hex')]);
      free();
      await waitFor(() => c.closeReasons.some((r) => r !== ''), 10_000, '닫힘');
      expect(c.closeReasons.find((r) => r !== '')).toBe('session-revoked');
      expect(c.acked).toBe(acked);
      await srv.ctls.get(docName(area, 1))?.flush();
      expect(await rows(area)).toBe(0);
    } finally {
      spy.mockRestore();
    }
  }, 60_000);
});
