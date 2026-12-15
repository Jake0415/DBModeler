// T-P5-105 — 참조 가져오기 흐름(목업 model.html addRef 3388 ~ 3399 · __importRef 1950 ~ 1960): 같은 영역 = 보기에 배치 · 다른 시스템 · 이미 참조 · 확정본 없음 ·
// 확정본에 없음 · 가져오기(model-doc importRefCopies — 한 되돌리기 단위) · 시스템 ERD 공통 카드 문구
import { describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import type { ApiClient } from '@neodb/api-client';
import { createDoc, addEntity, liveItems, refSourceFromSnapshot, validateUpdate, type EntityInput } from '@neodb/model-doc';
import { addRef, CARD_TEXT, type RefImportDeps } from '../src/pages/model/refs/refImport';
import { LOCAL } from '../src/pages/model/collabPort';

const HERE = '11111111-1111-4111-8111-111111111111';
const SRC = '22222222-2222-4222-8222-222222222222';
const NOCONF = '33333333-3333-4333-8333-333333333333';
const OTHER_SYS = '44444444-4444-4444-8444-444444444444';

function docWith(ents: EntityInput[] = []): Y.Doc {
  const d = createDoc({ systemCode: 'ERP', area: HERE, ver: 1 });
  for (const e of ents) addEntity(d, e);
  return d;
}
const SNAP = { entities: [{ id: 'cust', name: '고객', phys: 'TB_CUST', desc: '고객 정보', attrs: [{ id: 'a1', name: '고객번호', phys: 'CUST_NO', type: 'VARCHAR2', len: 10, pk: true, nn: true }, { id: 'a2', name: '고객명', phys: 'CUST_NM', type: 'VARCHAR2', len: 100 }] }] };
function apiOf(over: { cand?: unknown; snap?: unknown } = {}) {
  const calls: string[] = [];
  const api = {
    call: async (op: string, req: { path: Record<string, unknown> }) => {
      calls.push(op);
      if (op === 'modelRefsListCandidates')
        return over.cand ?? {
          ok: true, status: 200, etag: null,
          data: { areaId: HERE, items: [
            { areaId: SRC, name: '영업', baseVer: 2, reason: null, msg: null, entities: [{ id: 'cust', name: '고객', phys: 'TB_CUST', ok: true, reason: null, msg: null, localId: 'cust' }] },
            { areaId: NOCONF, name: '주문', baseVer: null, reason: 'no_confirmed', msg: '주문에는 아직 확정본이 없어 참조할 수 없습니다 — 원본이 확정된 뒤 참조합니다', entities: [] },
          ] },
        };
      if (op === 'modelVersionsGetSnapshot') {
        expect(req.path).toEqual({ areaId: SRC, ver: 2 });
        return over.snap ?? { ok: true, status: 200, etag: null, data: { body: SNAP } };
      }
      throw new Error(op);
    },
  } as unknown as ApiClient;
  return { api, calls };
}
function deps(doc: Y.Doc, api: ApiClient, over: Partial<RefImportDeps> = {}): RefImportDeps & { toasts: string[] } {
  const toasts: string[] = [];
  return {
    api, doc, here: HERE, sysAreas: [{ id: HERE, name: '지금' }, { id: SRC, name: '영업' }, { id: NOCONF, name: '주문' }], viewId: 'all',
    guard: () => true, toast: (t) => void toasts.push(t), undoAct: () => ({ label: '실행 취소', fn: () => undefined }), focus: vi.fn(), placeHere: vi.fn(), select: vi.fn(),
    inView: () => false, logical: (p) => p,
    toasts, ...over,
  };
}

describe('addRef', () => {
  it('[BH-_shell-103] 같은 영역 엔터티 = 지금 보기에 배치(placeHere)', async () => {
    const d = deps(docWith(), apiOf().api);
    await addRef(HERE, 'x', d, { x: 10, y: 20 });
    expect(d.placeHere).toHaveBeenCalledWith('x', { x: 10, y: 20 });
  });
  it('[BH-model-396] 다른 시스템 영역 = 토스트 · 문서 그대로', async () => {
    const doc = docWith();
    const d = deps(doc, apiOf().api);
    expect(await addRef(OTHER_SYS, 'cust', d)).toBeNull();
    expect(d.toasts).toEqual(['다른 시스템의 엔터티는 참조할 수 없습니다 — 같은 시스템 안에서만 참조합니다']);
    expect(liveItems(doc).entities).toHaveLength(0);
  });
  it('[BH-model-397] 확정본 없는 영역 = 서버 이유 문구', async () => {
    const d = deps(docWith(), apiOf().api);
    expect(await addRef(NOCONF, 'ord', d)).toBeNull();
    expect(d.toasts).toEqual(['주문에는 아직 확정본이 없어 참조할 수 없습니다 — 원본이 확정된 뒤 참조합니다']);
  });
  it('[BH-model-397] 확정본에 없는 엔터티 = ‘<영역> v<n> 확정본에 이 엔터티가 없습니다 …’', async () => {
    const d = deps(docWith(), apiOf().api);
    expect(await addRef(SRC, 'nope', d)).toBeNull();
    expect(d.toasts).toEqual(['영업 v2 확정본에 이 엔터티가 없습니다 — 작업 중에 새로 만든 엔터티는 확정된 뒤 참조할 수 있습니다']);
  });
  it('[BH-model-395] 가져오기 = 참조 사본(원본 영역 · id · 확정본 판) · 선택 · 토스트 + [실행 취소] · 한 되돌리기 단위', async () => {
    const doc = docWith();
    const um = new Y.UndoManager([doc.getMap('entities'), doc.getMap('views')], { trackedOrigins: new Set([LOCAL]), captureTimeout: 0 });
    const toastActs: unknown[] = [];
    const d = deps(doc, apiOf().api, { toast: (t, _ty, acts) => (d.toasts.push(t), toastActs.push(acts)) });
    const id = await addRef(SRC, 'cust', d, { x: 100, y: 50 });
    expect(id).toBe('cust');
    const e = liveItems(doc).entities.find((x) => x.id === 'cust')!;
    expect(e.ref).toEqual({ area: SRC, id: 'cust', ver: 2 });
    expect(e.attrs.map((a) => a.name)).toEqual(['고객번호', '고객명']);
    expect(d.select).toHaveBeenCalledWith('cust');
    expect(d.toasts).toEqual(['‘고객’을(를) 영업 v2 확정본에서 참조로 가져왔습니다 — 관계만 맺을 수 있고, 준수율에는 세지 않습니다']);
    expect(toastActs[0]).toEqual([expect.objectContaining({ label: '실행 취소' })]);
    expect(um.undoStack).toHaveLength(1);
    um.undo();
    expect(liveItems(doc).entities).toHaveLength(0);
  });
  it('[BH-model-398] 이미 참조 중 = 그 참조로 이동 · ‘이미 참조하고 있습니다 — ‘<엔터티>’’(서버 묻지 않음)', async () => {
    const doc = docWith([{ id: 'r1', name: '고객', phys: 'TB_CUST', ref: { area: SRC, id: 'cust', ver: 1 }, attrs: [] }]);
    const { api, calls } = apiOf();
    const d = deps(doc, api);
    expect(await addRef(SRC, 'cust', d)).toBeNull();
    expect(d.focus).toHaveBeenCalledWith('r1');
    expect(d.toasts).toEqual(['이미 참조하고 있습니다 — ‘고객’']);
    expect(calls).toEqual([]);
  });
  it('[BH-model-398] 이미 참조 중인데 지금 보기에 없으면 그 보기에 배치', async () => {
    const doc = docWith([{ id: 'r1', name: '고객', phys: 'TB_CUST', ref: { area: SRC, id: 'cust', ver: 1 }, attrs: [] }]);
    const d = deps(doc, apiOf().api, { viewId: 'v-user' });
    await addRef(SRC, 'cust', d, { x: 1, y: 2 });
    expect(d.placeHere).toHaveBeenCalledWith('r1', { x: 1, y: 2 });
  });
  it('[BH-model-111] TP5105-08 카드 — 화면이 아직 모르는 중복도 서버 판정으로 막는다: already_ref = ‘이미 이 영역에서 참조 중입니다’ · 같은 id 엔터티(localId가 다름) = ‘… 참조로 가져올 필요가 없습니다’', async () => {
    const cand = (row: Record<string, unknown>) => ({
      ok: true, status: 200, etag: null,
      data: { areaId: HERE, items: [{ areaId: SRC, name: '영업', baseVer: 2, reason: null, msg: null, entities: [{ id: 'cust', name: '고객', phys: 'TB_CUST', ok: true, reason: null, msg: null, localId: 'cust', ...row }] }] },
    });
    const doc = docWith();
    const d = deps(doc, apiOf({ cand: cand({ ok: false, reason: 'already_ref', msg: '이미 참조하고 있습니다 — ‘고객’', localId: null }) }).api, { card: true });
    expect(await addRef(SRC, 'cust', d)).toBeNull();
    expect(d.toasts).toEqual(['이미 이 영역에서 참조 중입니다']);
    const d2 = deps(doc, apiOf({ cand: cand({ localId: `${SRC}_cust` }) }).api, { card: true });
    expect(await addRef(SRC, 'cust', d2)).toBeNull();
    expect(d2.toasts).toEqual(['이 업무 영역에 ‘고객’이(가) 이미 있어 참조로 가져올 필요가 없습니다']);
    expect(liveItems(doc).entities, '문서 그대로').toHaveLength(0);
  });
  it('[BH-model-398] TP5105-06 사용자 보기에 이미 놓인 참조 = 배치하지 않고 ‘이미 참조하고 있습니다’ + 위치 맞춤', async () => {
    const doc = docWith([{ id: 'r1', name: '고객', phys: 'TB_CUST', ref: { area: SRC, id: 'cust', ver: 1 }, attrs: [] }]);
    const d = deps(doc, apiOf().api, { viewId: 'v-user', inView: (id) => id === 'r1' });
    expect(await addRef(SRC, 'cust', d, { x: 1, y: 2 })).toBeNull();
    expect(d.placeHere).not.toHaveBeenCalled();
    expect(d.focus).toHaveBeenCalledWith('r1');
    expect(d.toasts).toEqual(['이미 참조하고 있습니다 — ‘고객’']);
  });
  it('[BH-model-398] TP5105-06 놓은 좌표(화면 좌표)는 새로 넣을 때만 논리 좌표로 한 번 바꾼다 · 이미 참조 배치엔 그대로 넘긴다', async () => {
    const logical = vi.fn((p: { x: number; y: number }) => ({ x: p.x * 2, y: p.y * 2 }));
    const doc = docWith();
    const d = deps(doc, apiOf().api, { logical });
    await addRef(SRC, 'cust', d, { x: 100, y: 48 });
    expect(logical).toHaveBeenCalledTimes(1);
    const pos = (doc.getMap('views').get('all') as Y.Map<unknown>).get('pos') as Y.Map<{ x: number; y: number }>;
    expect(pos.get('cust')).toEqual({ x: 200, y: 96 });
    const doc2 = docWith([{ id: 'r1', name: '고객', phys: 'TB_CUST', ref: { area: SRC, id: 'cust', ver: 1 }, attrs: [] }]);
    const d2 = deps(doc2, apiOf().api, { viewId: 'v-user', logical });
    await addRef(SRC, 'cust', d2, { x: 7, y: 9 });
    expect(d2.placeHere).toHaveBeenCalledWith('r1', { x: 7, y: 9 });
    expect(logical).toHaveBeenCalledTimes(1);
  });
  it('[BH-model-395] TP5105-11 조회 응답 전에 표기를 바꿔도 놓을 때의 표기 · 배율로 한 번만 바꾼 좌표를 저장한다', async () => {
    // 놓을 때 = 통합 보기(배율 2) → 후보 조회 중 논리 보기로 전환
    let mode: 'A' | 'L' = 'A';
    const logical = vi.fn((p: { x: number; y: number }) => (mode === 'A' ? { x: p.x / 2, y: p.y / 2 } : p));
    const base = apiOf().api;
    const call = base.call as unknown as (op: string, req: unknown) => Promise<unknown>;
    const api = { call: async (op: string, req: unknown) => ((mode = 'L'), call(op, req)) } as unknown as ApiClient;
    const doc = docWith();
    await addRef(SRC, 'cust', deps(doc, api, { logical }), { x: 400, y: 160 });
    expect(logical).toHaveBeenCalledTimes(1);
    const pos = (doc.getMap('views').get('all') as Y.Map<unknown>).get('pos') as Y.Map<{ x: number; y: number }>;
    expect(pos.get('cust')).toEqual({ x: 200, y: 80 });
  });
  it('[BH-model-111] 시스템 ERD 카드 — 이미 참조 중 =‘이미 이 영역에서 참조 중입니다’ · 같은 엔터티가 이 영역에 = ‘… 참조로 가져올 필요가 없습니다’', async () => {
    const ref = docWith([{ id: 'r1', name: '고객', phys: 'TB_CUST', ref: { area: SRC, id: 'cust', ver: 1 }, attrs: [] }]);
    const d1 = deps(ref, apiOf().api, { card: true });
    await addRef(SRC, 'cust', d1);
    expect(d1.toasts).toEqual(['이미 이 영역에서 참조 중입니다']);
    const own = docWith([{ id: 'cust', name: '고객', phys: 'TB_CUST', attrs: [] }]);
    const d2 = deps(own, apiOf().api, { card: true });
    await addRef(SRC, 'cust', d2);
    expect(d2.toasts).toEqual(['이 업무 영역에 ‘고객’이(가) 이미 있어 참조로 가져올 필요가 없습니다']);
  });
  it('[BH-model-110] 시스템 ERD 카드 — 가져오면 공통 영역 문구', async () => {
    const d = deps(docWith(), apiOf().api, { card: true });
    expect(await addRef(SRC, 'cust', d)).toBe('cust');
    expect(d.toasts).toEqual([CARD_TEXT('고객')]);
    expect(CARD_TEXT('고객')).toBe('공통 영역의 ‘고객’을(를) 참조로 가져왔습니다 — 원본은 공통 영역에서만 수정됩니다');
  });
  it('편집할 수 없으면(guard) 아무것도 하지 않는다 · 원본을 읽는 사이 막히면 쓰지 않는다', async () => {
    const d = deps(docWith(), apiOf().api, { guard: () => false });
    expect(await addRef(SRC, 'cust', d)).toBeNull();
    let n = 0;
    const doc = docWith();
    const d2 = deps(doc, apiOf().api, { guard: () => n++ === 0 });
    expect(await addRef(SRC, 'cust', d2)).toBeNull();
    expect(liveItems(doc).entities).toHaveLength(0);
  });
  it('후보 · 사본 읽기 실패 = 실패 문구', async () => {
    const bad = { ok: false, status: 403, error: { code: 'FORBIDDEN_SCOPE', message: '범위 밖입니다.' } };
    const d = deps(docWith(), apiOf({ cand: bad }).api);
    expect(await addRef(SRC, 'cust', d)).toBeNull();
    expect(d.toasts[0]).toContain('참조로 가져오지 않았습니다');
    const d2 = deps(docWith(), apiOf({ snap: bad }).api);
    expect(await addRef(SRC, 'cust', d2)).toBeNull();
    expect(d2.toasts[0]).toContain('참조로 가져오지 않았습니다');
  });
  it('서버가 막은 행(already_ref)은 그 문구', async () => {
    const cand = { ok: true, status: 200, etag: null, data: { areaId: HERE, items: [{ areaId: SRC, name: '영업', baseVer: 2, reason: null, msg: null, entities: [{ id: 'cust', name: '고객', phys: 'TB_CUST', ok: false, reason: 'already_ref', msg: '이미 참조하고 있습니다 — ‘고객’', localId: null }] }] } };
    const d = deps(docWith(), apiOf({ cand }).api);
    expect(await addRef(SRC, 'cust', d)).toBeNull();
    expect(d.toasts).toEqual(['이미 참조하고 있습니다 — ‘고객’']);
  });
  it('[BH-model-395] T-P5-403 수정 2 TP5403-03 — 확정본의 W2 칸(cls · lv · ty · uks · ix · sec · codeId)까지 가져오고 collab 새 참조 검증(newRefs)을 통과', async () => {
    const SEC = { kind: 'unique', enc: null, basis: null, why: '주민번호' };
    const W2 = { entities: [{ ...SNAP.entities[0]!, cls: 'M', lv: 'essential', ty: 'external', uks: [['a2']], ix: [{ n: 'IX_NM', c: ['a2'] }],
      attrs: [{ ...SNAP.entities[0]!.attrs[0]!, sec: SEC, codeId: 'C01' }, SNAP.entities[0]!.attrs[1]!] }] };
    const doc = docWith();
    const server = new Y.Doc();
    Y.applyUpdate(server, Y.encodeStateAsUpdate(doc));
    // 서버(collab ref-source sourceEntity)가 확정본 본문에서 읽는 것과 같은 함수
    const refSources = [{ area: SRC, id: 'cust', ver: 2, entity: refSourceFromSnapshot(W2.entities[0])! }];
    const rejects: string[] = [];
    doc.on('update', (u: Uint8Array) => {
      const r = validateUpdate(server, u, { refSources, newRefs: true });
      if (r.ok) Y.applyUpdate(server, u);
      else rejects.push(...r.issues.map((i) => i.code));
    });
    const d = deps(doc, apiOf({ snap: { ok: true, status: 200, etag: null, data: { body: W2 } } }).api);
    expect(await addRef(SRC, 'cust', d)).toBe('cust');
    expect(rejects).toEqual([]);
    const e = liveItems(server).entities.find((x) => x.id === 'cust')!;
    expect(e).toMatchObject({ ref: { area: SRC, id: 'cust', ver: 2 }, cls: 'M', lv: 'essential', ty: 'external' });
    expect(e.attrs[0]).toMatchObject({ name: '고객번호', sec: SEC, codeId: 'C01' });
    expect(e.uks).toEqual([[e.attrs[1]!.id]]);
    expect(e.ix).toEqual([{ n: 'IX_NM', c: [e.attrs[1]!.id] }]);
  });
});
