// T-P5-412 통합 — D-175(951 P5A-2): 기본 설정(COLLAB_CHECK_NEW_REFS 꺼짐)에서도 공동 편집으로 넣은 새 참조 사본의 원본이
// 다른 시스템 영역이면 거부한다(설정 켬 거부와 같은 응답 — reject ref-modified · 저장 · ACK 없음). 같은 시스템 원본은 지금처럼 저장.
// 실제 collab 서버(포트 0) + @hocuspocus/provider + Testcontainers Postgres. 951 재현(p5-bypass ‘[발견 P5A-2]’)과 같은 조건: 모델러가 자기 영역 문서에 addEntity({ ref: 다른 시스템 영역 }).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addEntity, docName, entitiesMap } from '@neodb/model-doc';
import { startCollab, type CollabServer } from '../../src/server.js';
import { TestClient, waitFor } from './client.js';
import { startWorld, type World } from './setup.js';

describe('통합: 새 참조 사본의 같은 시스템 판정(T-P5-412 · D-175)', () => {
  let w: World;
  let srv: CollabServer;
  const clients: TestClient[] = [];
  const rows = async (area: string) => Number((await w.sql<{ n: string }>(`select count(*) as n from model.ydoc_updates where area_id = $1`, [area]))[0]!.n);
  const open = async (area: string) => {
    const c = await TestClient.open({ url: srv.url, name: docName(area, 1), cookie: w.tok.mod });
    clients.push(c);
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
});
