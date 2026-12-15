// T-P5-403 수정 1 — 리뷰 1 막는 실패(collab 몫):
// TP5403-01 일반 쓰기의 lib 변경 거부(lib-modified) · lib_flag만 허용 · TP5403-02 lib_flag 재응답 = 지금 권한 + 첫 요청과 같은 요청일 때만 ·
// TP5403-04 참조 갱신 실행 취소(옛 판) — 옛 판 확정본을 읽을 원본(wants)으로 내고 그 근거로 받는다 · TP5403-06 sub 밖 칸이 전제를 새로 깨면 MODEL_SUBTYPE_INVALID.
import { Document } from '@hocuspocus/server';
import { afterEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
  addEntity, attrsOf, createDoc, deleteAttr, deleteEntity, docName, entitiesMap, importRefCopies, parseBatchRequest, refreshRefCopies, setAttr, setEntityLib,
  setEntitySubtype, structureBaseline, type BatchRequest, type RefSource,
} from '@neodb/model-doc';
import { loadConfig } from '../src/config.js';
import { DocCtl } from '../src/doc-ctl.js';
import { Store } from '../src/store.js';
import { libFlagKind, replayLibFlag } from '../src/batch/kinds/lib-flag.js';
import { moveInKind, movedResults } from '../src/batch/kinds/move.js';
import { BatchError } from '../src/batch/types.js';
import { refWants, sourceEntity } from '../src/ref-source.js';

const AREA = '00000000-0000-4000-8000-000000000001';
const SRC = '00000000-0000-4000-8000-000000000002';
const cfg = loadConfig({ DATABASE_URL: 'postgres://x@y/z' });
const ctls: DocCtl[] = [];
afterEach(() => { for (const c of ctls.splice(0)) c.dispose(); });

/** prep = 시드 문서를 꾸밈, 또는 시드 상태 그대로(Uint8Array) */
function world(prep: ((d: Y.Doc) => void) | Uint8Array) {
  const d = new Document(docName(AREA, 1));
  if (prep instanceof Uint8Array) Y.applyUpdate(d, prep);
  else {
    const seed = createDoc({ systemCode: 'HR', area: AREA, ver: 1 });
    prep(seed);
    Y.applyUpdate(d, Y.encodeStateAsUpdate(seed));
  }
  const ctl = new DocCtl(d.name, d, AREA, 1, 'HR', 'edit', {} as Store, cfg);
  ctl.attach();
  ctls.push(ctl);
  const update = (fn: (c: Y.Doc) => void): Uint8Array => {
    const c = new Y.Doc();
    Y.applyUpdate(c, Y.encodeStateAsUpdate(d));
    const sv = Y.encodeStateVector(c);
    fn(c);
    return Y.encodeStateAsUpdate(c, sv);
  };
  return { d, ctl, update };
}

describe('TP5403-01 일반 공동 편집의 lib 변경 거부', () => {
  const prep = (d: Y.Doc) => { addEntity(d, { id: 'e1', name: '고객' }); addEntity(d, { id: 'e2', name: '주문', lib: true }); };
  it('[BH-model-549] 등록 · 해제 · lib 실은 새 엔터티는 reject lib-modified(문서 그대로), 다른 칸 편집은 받는다', () => {
    for (const [fn, id] of [
      [(c: Y.Doc) => setEntityLib(c, 'e1', true), 'e1'],
      [(c: Y.Doc) => setEntityLib(c, 'e2', false), 'e2'],
      [(c: Y.Doc) => addEntity(c, { id: 'e3', name: '새것', lib: true }), 'e3'],
    ] as const) {
      const { d, ctl, update } = world(prep);
      expect(ctl.trial(update(fn))).toMatchObject({ ok: false, reason: 'lib-modified', issues: [{ code: 'lib-modified', path: `entities.${id}.lib` }] });
      expect(entitiesMap(d).get('e1')!.has('lib')).toBe(false);
      expect(entitiesMap(d).get('e2')!.get('lib')).toBe(true);
    }
    const { ctl, update } = world(prep);
    expect(ctl.trial(update((c) => entitiesMap(c).get('e2')!.set('name', '주문2')))).toMatchObject({ ok: true, changed: true });
  });
  it('lib_flag 묶음은 그 엔터티의 lib 변경만 허용하는 검증 선택(libChange)을 싣는다', () => {
    const d = createDoc({ systemCode: 'HR', area: AREA, ver: 1 });
    prep(d);
    const r = parseBatchRequest({
      kind: 'lib_flag', requestKey: `lib_flag:${AREA}:k`, baseSeq: 0, expect: { importBatchId: null, importBatchRev: null },
      actor: { id: 'u1', name: '모델러', sessRev: 0 }, origin: { ip: null, ua: null, requestId: null },
      audit: { act: '공통 엔터티 등록', kind: 'work', target: 'e1', why: '', sysCode: 'HR' }, payload: { entityId: 'e1', lib: true },
    }) as BatchRequest;
    const base = structureBaseline(d);
    const built = libFlagKind.build(d, r, { areaId: AREA, ver: 1, changeBatchId: 'cb', at: 'now' });
    expect(built.validate).toEqual({ libChange: ['e1'] });
    expect(entitiesMap(d).get('e1')!.get('lib')).toBe(true);
    expect(base.libs).toEqual(new Map([['e2', 'true']]));
  });
});

describe('TP5403-02 lib_flag 재응답 — 지금 권한 + 첫 요청과 같은 요청일 때만', () => {
  const req = (payload: { entityId: string; lib: boolean }, actor = 'u1') => parseBatchRequest({
    kind: 'lib_flag', requestKey: `lib_flag:${AREA}:k1`, baseSeq: 0, expect: { importBatchId: null, importBatchRev: null },
    actor: { id: actor, name: '모델러', sessRev: 3 }, origin: { ip: null, ua: null, requestId: null },
    audit: { act: '공통 엔터티 등록', kind: 'work', target: payload.entityId, why: '', sysCode: 'HR' }, payload,
  }) as BatchRequest;
  const cbRow = { id: '00000000-0000-4000-8000-0000000000cb', seq_from: '7', seq_to: '7', created_ids: [], linked_rel_ids: [] };
  const first = { id: cbRow.id, area_id: AREA, ver: 1, by: 'u1' };
  const audit = { entity_id: 'e-k1', lib: 'true' };
  const fake = (rows: unknown[][]) => ({ execute: async () => ({ rows: rows.shift() ?? [] }) }) as never;
  const at = { areaId: AREA, ver: 1 };
  const code = async (p: Promise<unknown>) => { try { await p; } catch (e) { return [(e as BatchError).code, (e as BatchError).message.split(' ')[0]]; } return ['ok']; };

  it('같은 요청 · 권한 그대로면 첫 결과(replayed) — 판정은 첫 묶음의 영역 · 이 실행자로', async () => {
    const seen: unknown[] = [];
    const judge = async (_q: unknown, areaId: string, actor: { id: string; sessRev: number }) => { seen.push([areaId, actor.id, actor.sessRev]); return null; };
    expect(await replayLibFlag(fake([[first], [audit], [cbRow]]), req({ entityId: 'e-k1', lib: true }), at, judge)).toMatchObject({ seqFrom: 7, changeBatchId: cbRow.id, replayed: true });
    expect(seen).toEqual([[AREA, 'u1', 3]]);
  });
  it('[RP-R03] 권한을 잃은 뒤(세션 rev · model.edit) 같은 키 → 403 revoked · forbidden(200 아님)', async () => {
    for (const v of ['revoked', 'forbidden'] as const) {
      expect(await code(replayLibFlag(fake([[first], [audit], [cbRow]]), req({ entityId: 'e-k1', lib: true }), at, async () => v))).toEqual([v, v]);
    }
  });
  it('같은 키에 다른 본문 · 실행자 · 영역 · 버전 → 409 stale(request_key_reused)', async () => {
    const pass = async () => null;
    const reused = ['stale', 'request_key_reused'];
    expect(await code(replayLibFlag(fake([[first], [audit], [cbRow]]), req({ entityId: 'e-k1', lib: false }), at, pass))).toEqual(reused);
    expect(await code(replayLibFlag(fake([[first], [audit], [cbRow]]), req({ entityId: 'e-k2', lib: true }), at, pass))).toEqual(reused);
    expect(await code(replayLibFlag(fake([[first], [audit], [cbRow]]), req({ entityId: 'e-k1', lib: true }, 'u2'), at, pass))).toEqual(reused);
    expect(await code(replayLibFlag(fake([[first], [audit], [cbRow]]), req({ entityId: 'e-k1', lib: true }), { areaId: SRC, ver: 1 }, pass))).toEqual(reused);
    expect(await code(replayLibFlag(fake([[first], [audit], [cbRow]]), req({ entityId: 'e-k1', lib: true }), { areaId: AREA, ver: 2 }, pass))).toEqual(reused);
    expect(await code(replayLibFlag(fake([[first], [], [cbRow]]), req({ entityId: 'e-k1', lib: true }), at, pass))).toEqual(reused); // 감사 근거 없음
  });
});

describe('TP5403-07 수정 2 — 앞선 넣기 결과(원본 id → 대상 id)를 DB 감사 after에서 읽는다', () => {
  it('같은 대상 문서 · 같은 원본 영역의 move_in 결과만, 뒤 결과가 앞을 덮고 모양이 틀린 행은 뺀다', async () => {
    const seen: string[] = [];
    const q = { execute: async (s: unknown) => { seen.push(JSON.stringify(s)); return { rows: [{ src: 'e-k1', id: 'loc-k1' }, { src: 'e-k2', id: null }, { src: 'e-k1', id: 'loc-k1b' }, { src: 'e-k3', id: 'x3' }] }; } };
    expect(await movedResults(q as never, AREA, 1, SRC)).toEqual({ 'e-k1': 'loc-k1b', 'e-k3': 'x3' });
    expect(seen[0]).toContain(AREA);
    expect(seen[0]).toContain(SRC);
    expect(seen[0]).toMatch(/move'.*'in'|'in'/);
    const none = { execute: async () => ({ rows: [] }) };
    expect(await moveInKind.prepareTx!(none as never, { payload: { source: { areaId: SRC, ver: 1 } } } as never, { areaId: AREA, ver: 1 })).toEqual({ moved: {} });
  });
});

describe('TP5403-04 참조 판 내리기 — 일반 편집은 거부(D-170)', () => {
  const src = (id: string, ver: number): RefSource => ({
    area: SRC, id, ver,
    entity: { name: `코드 v${ver}`, phys: 'TB_CD', desc: '', lv: ver > 1 ? 'essential' : undefined, attrs: [{ name: '코드', phys: 'CD', type: 'V', len: 10 * ver, scale: null, pk: true, nn: true, dom: null, desc: '' }] },
  });
  it('[BH-model-559] 사본 둘을 한 번에 갱신 → 실행 취소: 근거 없이는 옛 판 둘을 읽을 원본으로 내고, 그 근거로 한 갱신을 받는다', () => {
    const seed = createDoc({ systemCode: 'HR', area: AREA, ver: 1 });
    importRefCopies(seed, [{ source: src('e-s1', 1), localId: 'e-r1', x: 0, y: 0 }, { source: src('e-s2', 1), localId: 'e-r2', x: 0, y: 0 }]);
    // 편집자: 갱신 한 번(새 판 v2 근거로 받음) — 실제 문서는 가짜 저장소라 넣지 않고, 판정할 때마다 그 앞 상태로 문서를 다시 띄운다
    const peer = new Y.Doc();
    Y.applyUpdate(peer, Y.encodeStateAsUpdate(seed));
    const um = new Y.UndoManager([entitiesMap(peer)], { trackedOrigins: new Set(['me']) });
    const out: Uint8Array[] = [];
    peer.on('update', (u: Uint8Array) => out.push(u));
    refreshRefCopies(peer, [{ entityId: 'e-r1', src: src('e-s1', 2) }, { entityId: 'e-r2', src: src('e-s2', 2) }], { by: 'u1' }, 'me');
    expect(out).toHaveLength(1);
    const v1doc = Y.encodeStateAsUpdate(seed);
    expect(world(v1doc).ctl.trial(out[0]!)).toMatchObject({ ok: false, wants: [{ area: SRC, id: 'e-s1', ver: 2 }, { area: SRC, id: 'e-s2', ver: 2 }] });
    expect(world(v1doc).ctl.trial(out[0]!, [src('e-s1', 2), src('e-s2', 2)])).toMatchObject({ ok: true, changed: true });
    const v2doc = Y.encodeStateAsUpdate(peer);
    out.length = 0;
    um.undo();
    expect(out).toHaveLength(1); // 사본 둘의 복원 = 한 갱신
    // 수정 2 D-170: 일반 공동 편집의 판 내리기(클라이언트 실행 취소 포함)는 거부 — 낮은 판은 읽을 원본으로 내지 않고, 옛 판 확정본을 줘도 받지 않는다
    const r = world(v2doc).ctl.trial(out[0]!);
    expect(r).toMatchObject({ ok: false, reason: 'ref-modified', issues: [{ code: 'ref-modified', path: 'entities.e-r1' }, { code: 'ref-modified', path: 'entities.e-r2' }] });
    expect(r).not.toHaveProperty('wants');
    expect(world(v2doc).ctl.trial(out[0]!, [src('e-s1', 1), src('e-s2', 1)])).toMatchObject({ ok: false, reason: 'ref-modified' });
  });
  it('읽을 원본 — 같은 판 · 낮은 판(D-170 판 내리기 거부)은 내지 않고 높은 판만 낸다', () => {
    const d = createDoc({ systemCode: 'HR', area: AREA, ver: 1 });
    addEntity(d, { id: 'e-r', name: '코드', ref: { area: SRC, id: 'e-s', ver: 3 } });
    const base = structureBaseline(d);
    const at = (ver: number) => { const x = new Y.Doc(); Y.applyUpdate(x, Y.encodeStateAsUpdate(d)); entitiesMap(x).get('e-r')!.set('ref', { area: SRC, id: 'e-s', ver }); return x; };
    const issue = [{ code: 'ref-modified' as const, path: 'entities.e-r', message: '' }];
    expect(refWants(base, at(2), issue)).toEqual([]);
    expect(refWants(base, at(4), issue)).toEqual([{ area: SRC, id: 'e-s', ver: 4 }]);
    expect(refWants(base, at(3), issue)).toEqual([]);
  });
  it('TP5403-03 원본 읽기(sourceEntity)는 model-doc 사본 칸 목록 전부를 싣는다', () => {
    expect(sourceEntity({ id: 'e', name: '코드', lv: 'essential', ty: 'virtual', cls: 'm', uks: [['a']], attrs: [{ id: 'a', name: '가', sec: { kind: 'unique', enc: 'two', basis: null, why: '사유' }, codeId: 'c-1' }] }))
      .toMatchObject({ lv: 'essential', ty: 'virtual', cls: 'm', uks: [[0]], attrs: [{ sec: { kind: 'unique', enc: 'two', basis: null, why: '사유' }, codeId: 'c-1' }] });
  });
});

describe('TP5403-06 sub 칸은 그대로여도 전제가 보는 칸이 바뀌면 MODEL_SUBTYPE_INVALID', () => {
  const base = (strat: 'one' | 'split' | 'each', kids = ['e-k1']) => (d: Y.Doc) => {
    addEntity(d, { id: 'e-sup', name: '고객', phys: 'TB_CUST', attrs: [{ id: 'a-pk', name: '고객번호', phys: 'CUST_NO', pk: true }, { id: 'a-disc', name: '구분', phys: 'CUST_GB' }] });
    addEntity(d, { id: 'e-k1', name: '개인고객', phys: 'TB_PCUST' });
    addEntity(d, { id: 'e-k2', name: '법인고객', phys: 'TB_CCUST' });
    setEntitySubtype(d, 'e-sup', { kind: 'excl', disc: 'a-disc', kids, ...(strat === 'one' ? {} : { phys: strat }) });
  };
  const bad = (reason: string) => ({ ok: false, reason: 'MODEL_SUBTYPE_INVALID', detail: { entityId: 'e-sup', reason } });
  const judge = (prep: (d: Y.Doc) => void, fn: (c: Y.Doc) => void) => { const w = world(prep); return w.ctl.trial(w.update(fn)); };

  it('[BH-model-548] each — 슈퍼타입의 마지막 PK를 풀면 noPk · split — 마지막 하위를 지우면 noKids · one — 구분 속성을 지우면 disc (문서 그대로)', () => {
    expect(judge(base('each'), (c) => setAttr(c, 'e-sup', 'a-pk', { pk: false }))).toEqual(bad('noPk'));
    expect(judge(base('split'), (c) => deleteEntity(c, 'e-k1', { by: 'u1' }))).toEqual(bad('noKids'));
    expect(judge(base('one'), (c) => deleteAttr(c, 'e-sup', 'a-disc', 'u1'))).toEqual(bad('disc'));
    const w = world(base('each'));
    w.ctl.trial(w.update((c) => setAttr(c, 'e-sup', 'a-pk', { pk: false })));
    expect(attrsOf(w.d, 'e-sup')!.get('a-pk')!.get('pk')).toBe(true);
  });
  it('전제를 깨지 않는 편집(하위가 남는 지움 · 다른 PK가 남음 · 슈퍼타입째 지움)과 전부터 있던 문제는 막지 않는다', () => {
    expect(judge(base('split', ['e-k1', 'e-k2']), (c) => deleteEntity(c, 'e-k1', { by: 'u1' }))).toMatchObject({ ok: true });
    expect(judge(base('one'), (c) => setAttr(c, 'e-sup', 'a-pk', { pk: false }))).toMatchObject({ ok: true }); // one은 PK를 보지 않는다
    expect(judge(base('split'), (c) => deleteEntity(c, 'e-sup', { by: 'u1' }))).toMatchObject({ ok: true });
    // 이미 noKids인 정의(하위가 모두 지워진 문서) — 다른 칸 편집은 그대로
    const broken = (d: Y.Doc) => { base('split')(d); deleteEntity(d, 'e-k1', { by: 'u1' }); };
    expect(judge(broken, (c) => entitiesMap(c).get('e-sup')!.set('name', '고객2'))).toMatchObject({ ok: true });
  });
});
