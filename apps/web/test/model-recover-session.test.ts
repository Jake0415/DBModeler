// T-P3-022 수정 1 · TP3022-01(F-628) — 실제 세션(collab/session.ts) 경로의 복구 사본 잡은 항목.
// 저장 실패 때 만든 state.held가 부분 ACK 뒤에도 남으면 이미 저장된 항목이 복구 후보에 남는다 — 최신 ACK 기준으로 미확인 항목만.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { docName, entitiesMap, fromSnapshot } from '@neodb/model-doc';
import { createSession } from '../src/pages/model/collab/session';
import { LOCAL } from '../src/pages/model/collabPort';
import { attachKeep } from '../src/pages/model/recover/keep';
import { createRecoverStore, memoryKv } from '../src/pages/model/recover/store';
import { compareRows } from '../src/pages/model/recover/compare';
import { sampleSnapshot } from './modelFixtures';
import { FakeServer } from './collabFake';

const AREA = '0b6f3c1e-2d4a-4b8e-9c1f-3a5d7e9f1b2c';
const NAME = docName(AREA, 3);
const META = { systemCode: 'ERP', area: AREA, ver: 3 };
const tick = () => new Promise((r) => setTimeout(r, 0));

function setup() {
  const srv = new FakeServer(NAME, (d) => Y.applyUpdate(d, Y.encodeStateAsUpdate(fromSnapshot(sampleSnapshot({ meta: META })))));
  const ui = new Y.Doc();
  const { session } = createSession({ doc: ui, name: NAME, makeLink: srv.makeLink, openState: 'edit' });
  const editOf = (id: string, desc: string) => ui.transact(() => (entitiesMap(ui).get(id) as Y.Map<unknown>).set('desc', desc), LOCAL);
  return { srv, ui, session, editOf };
}

describe('[F-628][TP3022-01] 저장 실패 → 부분 ACK → 다시 끊김 — 실제 세션', () => {
  it('[BH-model-505] 두 편집 중 하나(e-cust)만 ACK된 뒤 끊기면 복구 후보에는 ACK 안 된 항목(e-ord)만 남는다', async () => {
    const t = setup();
    t.srv.accept();
    t.srv.deferAcks = true;
    t.srv.failing = true;
    const store = createRecoverStore(memoryKv(), { loadId: 'K' });
    const k = attachKeep(t.session, { store, user: 'u1', area: 'a1', areaName: '인사관리', ver: 3 });
    await tick();
    t.editOf('e-cust', 'A=1'); // 첫 배치
    t.editOf('e-ord', 'B=1'); // 다음 배치
    expect(t.session.getState().unsaved).toBe(2);
    t.srv.fail(); // save-failed — 이때 떼어 둔 held는 두 편집을 모두 담는다
    expect(t.session.getState().held).not.toBeNull();
    t.srv.recover(); // 첫 배치(e-cust)만 커밋 · ACK — e-ord는 다음 flush까지 대기
    expect(t.session.getState().unsaved).toBe(1);
    expect(t.session.getState().conn).toBe('online');
    // 연결된 채 보관(이동 전 · 서버 확인 대기) — 이때 뜬 사본도 최신 ACK 기준이어야 끊긴 뒤 그대로 근거로 쓰인다
    expect(await k.flush('서버 확인 대기')).toBe(1);
    await k.settle();
    expect((await store.list('u1'))[0]!.touched).toEqual(['E:e-ord']);
    t.srv.close(t.srv.last, ''); // 다시 끊김
    expect(t.session.getState().conn).not.toBe('online');
    expect(await k.flush('연결 끊김')).toBe(1);
    await k.settle();
    const L = await store.list('u1');
    expect(L).toHaveLength(1);
    expect(L[0]!.touched).toEqual(['E:e-ord']);
    // 사본 기준본은 최신 ACK(e-cust 저장분)를 담는다 — 동료가 e-cust를 고쳐도 되돌릴 후보로 나오지 않는다
    expect(L[0]!.base.entities.find((e) => e.id === 'e-cust')!.desc).toBe('A=1');
    const server = structuredClone(L[0]!.base);
    server.entities.find((e) => e.id === 'e-cust')!.desc = '동료가 고침';
    expect(compareRows(L[0]!.base, L[0]!.copy, server, L[0]!.touched).map((r) => r.key)).toEqual(['E:e-ord']);
    k.destroy();
    t.session.close();
  });
});
