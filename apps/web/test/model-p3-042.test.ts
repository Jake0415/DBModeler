// T-P3-042 순수 단위 — 참조 사본 갱신(BH-model-249 · 407): 새 확정본으로 바꿈 · 토스트 · 되돌리기 대상에서 뺌(F-1144).
import { describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import type { ApiClient } from '@neodb/api-client';
import { addEntity, addRelation, attrsOf, entitiesMap, liveItems, refSourceFromSnapshot, relationsMap, transactAtomic, validateUpdate } from '@neodb/model-doc';
import { LOCAL, REF_REFRESH, isMine } from '../src/pages/model/collabPort';
import { createEntity, createUndo, remoteGuard, setEntityDesc } from '../src/pages/model/edits';
import { refSource, refreshRef } from '../src/pages/model/refs/refs';

const at = (id: string, name: string, phys: string, o: Record<string, unknown> = {}) => ({ id, name, phys, type: 'V', len: 10, scale: null, pk: false, nn: false, dom: null, desc: '', ...o });
function model(): Y.Doc {
  const d = new Y.Doc();
  transactAtomic(d, (w) => {
    addEntity(w, { id: 'e-ref', name: '공통코드', phys: 'CMN_CD', ref: { area: 'src', id: 'e-src', ver: 1 }, attrs: [at('c1', '코드', 'CD', { pk: true, nn: true })] });
    addEntity(w, { id: 'e-o', name: '주문', phys: 'ORD', attrs: [at('o1', '주문번호', 'ORD_NO', { pk: true, nn: true }), at('o2', '코드', 'CD')] });
    addRelation(w, { id: 'r-1', from: 'e-ref', to: 'e-o', kind: 'nonid', name: '', card: '0n', opt: 'may', onDelete: 'none', fk: [{ child: 'o2', parent: 'c1' }] });
  });
  return d;
}
const V2 = [at('s1', '코드', 'CD', { pk: true, nn: true, len: 20, defaultValue: "'A'" }), at('s2', '코드명', 'CD_NM')];
function setup(o: { latest?: number | null; attrs?: unknown[]; noEnt?: boolean; versions?: unknown; snap?: unknown; doc?: Y.Doc; guard?: () => boolean } = {}) {
  const doc = o.doc ?? model();
  const toast = vi.fn();
  const call = vi.fn(async (op: string) =>
    op === 'modelVersionsList'
      ? (o.versions ?? { ok: true, status: 200, data: { items: [], latestConfirmed: o.latest === undefined ? 2 : o.latest } })
      : (o.snap ?? { ok: true, status: 200, data: { kind: 'confirmed', docId: null, meta: {}, body: { entities: o.noEnt ? [] : [{ id: 'e-src', name: '공통코드', phys: 'CMN_CD', desc: '새 설명', attrs: o.attrs ?? V2 }] } } }),
  );
  const run = () => refreshRef({ api: { call } as unknown as ApiClient, doc, eid: 'e-ref', me: 'tmod', src: '공통', toast, guard: o.guard ?? (() => true) });
  return { doc, toast, call, run, ref: () => liveItems(doc).entities.find((e) => e.id === 'e-ref')! };
}

describe('참조 사본 갱신', () => {
  it('[BH-model-249][BH-model-407] 원본 새 확정본 속성으로 바꾸고 토스트 — 속성 id · FK 짝은 그대로', async () => {
    const s = setup();
    await s.run();
    expect(s.ref()).toMatchObject({ desc: '새 설명', ref: { area: 'src', id: 'e-src', ver: 2 } });
    expect(s.ref().attrs.map((a) => [a.name, a.len])).toEqual([['코드', 20], ['코드명', 10]]);
    expect(s.ref().attrs[0]).toMatchObject({ id: 'c1', defaultValue: "'A'" });
    expect(liveItems(s.doc).relations[0]!.fk).toEqual([{ child: 'o2', parent: 'c1' }]);
    expect(s.toast.mock.calls).toEqual([['‘공통코드’ 참조를 v1 → v2 확정본으로 갱신했습니다', 'success']]);
    expect(s.call).toHaveBeenLastCalledWith('modelVersionsGetSnapshot', { path: { areaId: 'src', ver: 2 }, query: {} });
  });
  it('[BH-model-249] 원본 PK가 바뀌면 자식 FK 누락 수까지 위험 토스트', async () => {
    const s = setup({ attrs: [at('s1', '새코드', 'NEW_CD', { pk: true, nn: true })] });
    await s.run();
    expect(s.toast.mock.calls).toEqual([['‘공통코드’ 참조를 v1 → v2 확정본으로 갱신했습니다 · 원본 PK가 바뀌었습니다 — 자식 FK 1건이 누락이 됐으니 [FK 만들기]로 맞추세요', 'danger']]);
  });
  it.each([
    ['같은 판', { latest: 1 }, '이미 원본 v1 확정본과 같습니다', 'info'],
    ['확정본 없음', { latest: null }, '공통에는 아직 확정본이 없어 참조할 수 없습니다 — 원본이 확정된 뒤 참조합니다 — 원본에서 지워졌다면 [참조 해제]를 검토하세요', 'danger'],
    ['원본에 없음', { noEnt: true }, '공통 v2 확정본에 이 엔터티가 없습니다 — 작업 중에 새로 만든 엔터티는 확정된 뒤 참조할 수 있습니다 — 원본에서 지워졌다면 [참조 해제]를 검토하세요', 'danger'],
  ] as const)('[BH-model-249] %s — 바꾸지 않고 안내', async (_n, o, text, type) => {
    const s = setup(o);
    await s.run();
    expect(s.toast.mock.calls).toEqual([[text, type]]);
    expect(s.ref().ref!.ver).toBe(1);
  });
  it('[BH-model-249] 버전 목록 · 확정본을 읽지 못하면 이유를 알리고 바꾸지 않는다', async () => {
    const fail = { ok: false, status: 500, error: { code: 'x', message: '서버 오류' } };
    for (const s of [setup({ versions: fail }), setup({ snap: fail })]) {
      await s.run();
      expect(s.toast).toHaveBeenCalledTimes(1);
      expect(s.toast.mock.calls[0]![0]).toMatch(/^참조를 갱신하지 않았습니다/);
      expect(s.ref().ref!.ver).toBe(1);
    }
  });
  it('[BH-model-249] 원본을 읽는 사이 편집이 막히면 쓰지 않는다', async () => {
    const s = setup({ guard: () => false });
    await s.run();
    expect(s.ref().ref!.ver).toBe(1);
    expect(s.toast).not.toHaveBeenCalled();
  });
  it('[BH-model-249] 원본 사본 읽기 — 설명 · 기본값까지, 원본도 참조면 null', () => {
    const body = { entities: [{ id: 'e', name: 'ㄱ', phys: 'A', desc: 'ㄴ', attrs: V2 }, { id: 'r', name: 'ㄷ', phys: 'B', ref: { area: 'x', id: 'y' }, attrs: [] }] };
    expect(refSource(body, 'e')).toMatchObject({ desc: 'ㄴ', attrs: [{ defaultValue: "'A'" }, {}] });
    expect(refSource(body, 'e')!.attrs[1]).not.toHaveProperty('defaultValue');
    expect(refSource(body, 'r')).toBeNull();
  });
});

describe('T-P5-403 수정 2 TP5403-03 — 확정본의 W2 칸(cls · lv · ty · uks · ix · sec · codeId)까지 서버와 같은 사본 변환', () => {
  const SEC = { kind: 'unique', enc: null, basis: null, why: '주민번호' };
  const W2_ATTRS = [at('s1', '코드', 'CD', { pk: true, nn: true, len: 20, sec: SEC, codeId: 'CD01' }), at('s2', '코드명', 'CD_NM')];
  const W2_ENT = { id: 'e-src', name: '공통코드', phys: 'CMN_CD', desc: '새 설명', cls: 'K', lv: 'essential', ty: 'added', uks: [['s2']], ix: [{ n: 'IX_CD_NM', c: ['s2'] }], attrs: W2_ATTRS };
  it('[BH-model-249][BH-model-407] 웹 갱신 = collab 쓰기 검증(서버 refSourceFromSnapshot 근거) 통과 · 사본에 W2 칸이 실린다', async () => {
    const doc = model();
    const server = new Y.Doc();
    Y.applyUpdate(server, Y.encodeStateAsUpdate(doc));
    // 서버(collab ref-source sourceEntity)가 확정본 본문에서 읽는 것과 같은 함수
    const refSources = [{ area: 'src', id: 'e-src', ver: 2, entity: refSourceFromSnapshot(W2_ENT)! }];
    const rejects: string[] = [];
    doc.on('update', (u: Uint8Array) => {
      const r = validateUpdate(server, u, { refSources });
      if (r.ok) Y.applyUpdate(server, u);
      else rejects.push(...r.issues.map((i) => i.code));
    });
    await setup({ doc, snap: { ok: true, status: 200, data: { kind: 'confirmed', docId: null, meta: {}, body: { entities: [W2_ENT] } } } }).run();
    expect(rejects).toEqual([]);
    const e = liveItems(server).entities.find((x) => x.id === 'e-ref')!;
    expect(e).toMatchObject({ ref: { ver: 2 }, cls: 'K', lv: 'essential', ty: 'added' });
    expect(e.attrs[0]).toMatchObject({ id: 'c1', sec: SEC, codeId: 'CD01' });
    const s2 = e.attrs.find((a) => a.name === '코드명')!.id;
    expect(e.uks).toEqual([[s2]]);
    expect(e.ix).toEqual([{ n: 'IX_CD_NM', c: [s2] }]);
  });
  it('[BH-model-249] refSource = 서버 변환(refSourceFromSnapshot) 결과 + 원본 속성 id', () => {
    const got = refSource({ entities: [W2_ENT] }, 'e-src')!;
    const { attrs, ...rest } = got;
    const { attrs: want, ...wantRest } = refSourceFromSnapshot(W2_ENT)!;
    expect(rest).toEqual(wantRest);
    expect(attrs.map(({ id: _id, ...a }) => a)).toEqual(want);
    expect(attrs.map((a) => a.id)).toEqual(['s1', 's2']);
  });
});

describe('갱신은 되돌리기 대상이 아님(F-1144)', () => {
  it('[F-1144][BH-model-249] 갱신은 되돌리기 목록에 쌓이지 않고 Ctrl+Z는 그 앞 편집을 되돌린다 — 참조는 새 판 그대로', async () => {
    const doc = model();
    const um = createUndo(doc);
    const rg = remoteGuard(doc, um);
    createEntity(doc, { name: '새것', x: 0, y: 0 });
    const origins: unknown[] = [];
    doc.on('afterTransaction', (tx: Y.Transaction) => origins.push(tx.origin));
    const s = setup({ doc });
    await s.run();
    expect(um.undoStack).toHaveLength(1);
    expect(origins).toContain(REF_REFRESH);
    expect(origins).not.toContain(LOCAL);
    expect(isMine(REF_REFRESH)).toBe(true);
    expect(rg.check('undo')).toBe('ok');
    um.undo();
    expect(liveItems(doc).entities.some((e) => e.name === '새것')).toBe(false);
    expect(s.ref().ref!.ver).toBe(2);
  });
  it('[F-1144] 갱신 앞에 한 같은 참조 · 이어진 관계의 편집은 되돌리지 않는다(되살리면 서버가 거절)', async () => {
    const doc = model();
    const um = createUndo(doc);
    const rg = remoteGuard(doc, um);
    transactAtomic(doc, (w) => relationsMap(w).get('r-1')!.set('del', { at: '2026-12-11T00:00:00Z', by: 'tmod', grp: 'g1' }), LOCAL);
    expect(rg.check('undo')).toBe('ok');
    await setup({ doc, attrs: [at('s1', '새코드', 'NEW_CD', { pk: true })] }).run();
    expect(rg.check('undo')).toBe('refresh');
    rg.destroy();
  });
  /** 서버 흉내 — 이 탭이 보낸 갱신마다 실제 쓰기 검증(validateUpdate)을 거쳐 저장한다. 거절되면 탭은 읽기 전용이 된다 */
  function saving(doc: Y.Doc, v2: unknown[] = V2) {
    const server = new Y.Doc();
    Y.applyUpdate(server, Y.encodeStateAsUpdate(doc));
    const rejects: string[] = [];
    const refSources = [{ area: 'src', id: 'e-src', ver: 2, entity: refSource({ entities: [{ id: 'e-src', name: '공통코드', phys: 'CMN_CD', desc: '새 설명', attrs: v2 }] }, 'e-src')! }];
    doc.on('update', (u: Uint8Array) => {
      const r = validateUpdate(server, u, { refSources });
      if (r.ok) Y.applyUpdate(server, u);
      else rejects.push(...r.issues.map((i) => i.code));
    });
    const fk = () => liveItems(server).relations[0]?.fk ?? [];
    return { server, rejects, fk };
  }
  const PAIR = [{ child: 'o2', parent: 'c1' }];
  const GONE = [at('s1', '새코드', 'NEW_CD', { pk: true, nn: true })];
  /** FK 짝 떼기 — 화면(relEdits dropPairs)은 짝 맵을 통째 바꾼다 · 갱신 함수는 칸만 지운다 */
  const UNLINK: Array<[string, (w: Y.Doc) => void]> = [
    ['짝 맵을 바꿈', (w) => void relationsMap(w).get('r-1')!.set('fk', new Y.Map())],
    ['짝 칸을 지움', (w) => (relationsMap(w).get('r-1')!.get('fk') as Y.Map<string>).delete('o2')],
  ];
  it.each(UNLINK)('[F-1144] FK 해제(%s) → 부모 속성이 빠진 판으로 갱신 → 되돌리기는 막고, 편집은 계속 저장된다', async (_n, unlink) => {
    const doc = model();
    const um = createUndo(doc);
    const rg = remoteGuard(doc, um);
    const s = saving(doc, GONE);
    transactAtomic(doc, unlink, LOCAL);
    expect(rg.check('undo')).toBe('ok');
    await setup({ doc, attrs: GONE }).run();
    expect(rg.check('undo')).toBe('refresh');
    setEntityDesc(doc, 'e-o', '갱신 뒤 편집');
    expect(rg.check('undo')).toBe('ok');
    um.undo();
    expect(rg.check('redo')).toBe('ok');
    um.redo();
    expect(s.rejects).toEqual([]);
    expect(liveItems(s.server).entities.find((e) => e.id === 'e-o')!.desc).toBe('갱신 뒤 편집');
    expect(s.fk()).toEqual([]);
    // 막지 않았다면 실제로 거절된다(이 시험이 결함을 잡는지 확인)
    um.undo();
    um.undo();
    expect(s.rejects).toContain('dangling-fk');
  });
  it.each(UNLINK)('[F-1144] FK 해제(%s) → 부모 속성이 남은 판으로 갱신 → 되돌리기 · 다시 실행이 되고 저장된다', async (_n, unlink) => {
    const doc = model();
    const um = createUndo(doc);
    const rg = remoteGuard(doc, um);
    const s = saving(doc);
    transactAtomic(doc, unlink, LOCAL);
    await setup({ doc }).run();
    for (let i = 0; i < 2; i++) {
      expect(rg.check('undo')).toBe('ok');
      um.undo();
      expect(s.fk()).toEqual(PAIR);
      expect(rg.check('redo')).toBe('ok');
      um.redo();
      expect(s.fk()).toEqual([]);
    }
    expect(s.rejects).toEqual([]);
    expect(liveItems(s.server).entities.find((e) => e.id === 'e-ref')!.ref!.ver).toBe(2);
  });
  it('[F-1144] FK를 걸었다 되돌린 뒤 부모 속성이 빠진 판으로 갱신 → 다시 실행을 막는다', async () => {
    const doc = model();
    transactAtomic(doc, UNLINK[1]![1]);
    const um = createUndo(doc);
    const rg = remoteGuard(doc, um);
    const s = saving(doc, GONE);
    transactAtomic(doc, (w) => void (relationsMap(w).get('r-1')!.get('fk') as Y.Map<string>).set('o2', 'c1'), LOCAL);
    um.undo();
    expect(rg.check('redo')).toBe('ok');
    await setup({ doc, attrs: GONE }).run();
    expect(rg.check('redo')).toBe('refresh');
    expect(s.rejects).toEqual([]);
  });
  it('[F-1144] 속성과 FK 짝을 한 번에 지운 편집은 함께 되살아나므로 막지 않는다 — 다시 실행까지 저장', () => {
    const doc = model();
    const um = createUndo(doc);
    const rg = remoteGuard(doc, um);
    const s = saving(doc);
    const both = (w: Y.Doc) => {
      UNLINK[0]![1](w);
      attrsOf(w, 'e-o')!.get('o2')!.set('del', { at: '2026-12-11T00:00:00Z', by: 'tmod', grp: 'g2' });
    };
    transactAtomic(doc, both, LOCAL);
    for (let i = 0; i < 2; i++) {
      expect(rg.check('undo')).toBe('ok');
      um.undo();
      expect(s.fk()).toEqual(PAIR);
      expect(rg.check('redo')).toBe('ok');
      um.redo();
      expect(s.fk()).toEqual([]);
    }
    expect(s.rejects).toEqual([]);
  });
  it('[F-1144] 갱신과 상관없는 다른 사람 편집은 그대로 remote', () => {
    const doc = model();
    const um = createUndo(doc);
    const rg = remoteGuard(doc, um);
    setEntityDesc(doc, 'e-o', '내 설명');
    transactAtomic(doc, (w) => entitiesMap(w).get('e-o')!.set('desc', '남'), 'peer');
    expect(rg.check('undo')).toBe('remote');
  });
});
