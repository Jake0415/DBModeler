// T-P5-103 단위 — 영역 이동 중 막기(MoveHolds · DocCtl.trial 'moving') · 이동 묶음 처리기(move_out · move_in · move_revert · move_follow build) ·
// 참조 가져오기 쓰기 검증(새 참조 사본 → 원본 확정본 근거) · 자동 배치 한 갱신. 동작 행 태그는 105가 단다 — 여기는 요구 ID만.
import { Document } from '@hocuspocus/server';
import { afterEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
  ALL_VIEW, addAttr, addEntity, addRelation, applyAutoLayout, createDoc, docName, entitiesMap, importRefCopies, isLive, moveOutEntity,
  batchRequestKey, movePath, moveRequestKey, parseBatchRequest, parseMoveRequest, relationsMap, setAttr, setPositions, structureBaseline,
  type BatchRequest, type RefSource,
} from '@neodb/model-doc';
import { loadConfig } from '../src/config.js';
import { DocCtl } from '../src/doc-ctl.js';
import { MoveHolds } from '../src/move-hold.js';
import { refWants } from '../src/ref-source.js';
import { Store } from '../src/store.js';
import { applyMoveHold, notifyMoveHold } from '../src/batch/run.js';
import { defaultBatchKinds } from '../src/batch/kinds/index.js';
import { MOVE_BATCH_KINDS, moveFollowKind, moveInKind, moveKeyOf, moveOutKind, moveRevertKind, replayMove } from '../src/batch/kinds/move.js';
import { BatchError, type BatchCtx } from '../src/batch/types.js';
import { moveFingerprint, moveKeyFor, runMove } from '../src/batch/move-run.js';
import { importDdlKind } from '../src/batch/kinds/import-ddl.js';

const SRC = '00000000-0000-4000-8000-0000000000a1';
const TGT = '00000000-0000-4000-8000-0000000000a2';
const OTH = '00000000-0000-4000-8000-0000000000a3';
const OUT = '33333333-3333-4333-8333-333333333333';
const KEY = 'mv0123456789abcd';
const cfg = loadConfig({ DATABASE_URL: 'postgres://x@y/z' });
const cfgNewRefs = loadConfig({ DATABASE_URL: 'postgres://x@y/z', COLLAB_CHECK_NEW_REFS: '1' });
const ctls: DocCtl[] = [];
afterEach(() => { for (const c of ctls.splice(0)) c.dispose(); });

function srcDoc(): Y.Doc {
  const d = createDoc({ systemCode: 'HR', area: SRC, ver: 1 });
  addEntity(d, { id: 'e-cust', name: '고객', phys: 'TB_CUST' });
  addAttr(d, 'e-cust', { id: 'a-no', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10, pk: true, nn: true });
  addEntity(d, { id: 'e-ord', name: '주문', phys: 'TB_ORD' });
  addAttr(d, 'e-ord', { id: 'o-cust', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10 });
  addRelation(d, { id: 'r-co', from: 'e-cust', to: 'e-ord', kind: 'nonid', fk: [{ child: 'o-cust', parent: 'a-no' }] });
  setPositions(d, ALL_VIEW, new Map([['e-cust', { x: 10, y: 20 }]]));
  return d;
}
function tgtDoc(ref = false): Y.Doc {
  const d = createDoc({ systemCode: 'HR', area: TGT, ver: 1 });
  addEntity(d, { id: 'e-pay', name: '결제' });
  if (ref) addEntity(d, { id: 'e-cust', name: '고객', phys: 'TB_CUST', ref: { area: SRC, id: 'e-cust', ver: 1 }, attrs: [{ id: 'c-no', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10, pk: true, nn: true }] });
  return d;
}
/** DocCtl(DB 없이 — trial만) + 편집자 쪽 갱신 만들기 */
function ctlOf(seed: Y.Doc, area: string, c = cfg) {
  const d = new Document(docName(area, 1));
  Y.applyUpdate(d, Y.encodeStateAsUpdate(seed));
  const ctl = new DocCtl(d.name, d, area, 1, 'HR', 'edit', {} as Store, c);
  ctl.attach();
  ctls.push(ctl);
  const update = (fn: (c: Y.Doc) => void): Uint8Array => {
    const c = new Y.Doc();
    Y.applyUpdate(c, Y.encodeStateAsUpdate(d));
    const sv = Y.encodeStateVector(c);
    fn(c);
    return Y.encodeStateAsUpdate(c, sv);
  };
  return { ctl, d, update };
}
const req = (kind: BatchRequest['kind'], payload: unknown, requestKey = moveRequestKey(kind as 'move_out', KEY)): BatchRequest => ({
  kind, requestKey, baseSeq: 3, expect: { importBatchId: null, importBatchRev: null }, actor: { id: 'mod', name: '시험', sessRev: 1 },
  origin: { ip: null, ua: null, requestId: null }, audit: { act: '엔터티 영역 이동', kind: 'work', target: 't', why: 'w', sysCode: 'HR' }, payload,
});
const ctxOf = (areaId: string, id = OUT): BatchCtx => ({ areaId, ver: 1, changeBatchId: id, at: '2026-12-15T00:00:00.000Z' });
const docs = (...l: Array<[string, Y.Doc]>) => ({ base: undefined, docs: new Map(l.map(([a, d]) => [docName(a, 1), d])) });
const throwsCode = (fn: () => unknown, code: string) => { try { fn(); } catch (e) { expect(e).toBeInstanceOf(BatchError); expect((e as BatchError).code).toBe(code); return; } throw new Error('던지지 않음'); };

/* ---------------- 1. 이동 막기 등록표 ---------------- */
describe('[ERD-06] MoveHolds — 이동 중 편집 막기(두 문서 · 기한)', () => {
  it('[ERD-06] 건 문서의 키만 막고, 풀거나 기한이 지나면 풀린다 — 알림 변화(on · off)를 돌려준다', () => {
    let t = 1_000;
    const h = new MoveHolds(500, () => t);
    expect(h.hold(KEY, [{ name: 'A', entity: 'e1', keys: ['e1', 'a1', 'a1'] }, { name: 'B', entity: 'x1', keys: ['x1'] }])).toEqual([
      { name: 'A', entity: 'e1', on: true, moveKey: KEY }, { name: 'B', entity: 'x1', on: true, moveKey: KEY },
    ]);
    expect(h.size).toBe(1);
    expect(h.blocked('A', ['zz', 'a1'])).toBe(KEY);
    expect(h.blocked('A', ['x1'])).toBeNull();
    expect(h.blocked('B', ['x1'])).toBe(KEY);
    expect(h.activeOn('B')).toEqual([{ name: 'B', entity: 'x1', on: true, moveKey: KEY }]);
    expect(h.release(KEY)).toHaveLength(2);
    expect(h.release(KEY)).toEqual([]);
    expect(h.blocked('A', ['e1'])).toBeNull();
    h.hold('k2', [{ name: 'A', entity: 'e1', keys: ['e1'] }]);
    t += 499;
    expect(h.expire()).toEqual([]);
    t += 1;
    expect(h.blocked('A', ['e1'])).toBeNull(); // 기한 지난 막기는 보지 않는다(정리 전이라도)
    expect(h.activeOn('A')).toEqual([]);
    expect(h.expire()).toEqual([{ name: 'A', entity: 'e1', on: false, moveKey: 'k2' }]);
    expect(h.size).toBe(0);
  });

  it('[ERD-06] applyMoveHold — 커밋 뒤 등록 · 해제하고 열린 문서 접속자에게 moving 알림(없는 · 내려간 문서는 건너뜀)', () => {
    const sent: unknown[] = [];
    const fake = { dead: false, broadcast: (n: unknown) => { sent.push(n); } } as unknown as DocCtl;
    const moveHolds = new MoveHolds(60_000);
    const ctlMap = new Map<string, DocCtl>([[docName(SRC, 1), fake], [docName(TGT, 1), { dead: true, broadcast: () => { throw new Error('x'); } } as unknown as DocCtl]]);
    applyMoveHold({ ctls: ctlMap, moveHolds }, { key: KEY, docs: [{ areaId: SRC, ver: 1, entity: 'e-cust', keys: ['e-cust'] }, { areaId: TGT, ver: 1, entity: 'e-cust', keys: ['e-cust'] }] });
    expect(moveHolds.blocked(docName(SRC, 1), ['e-cust'])).toBe(KEY);
    expect(sent).toEqual([{ t: 'moving', entity: 'e-cust', on: true, moveKey: KEY }]);
    applyMoveHold({ ctls: ctlMap, moveHolds }, { key: KEY, release: true });
    expect(moveHolds.size).toBe(0);
    expect(sent.at(-1)).toEqual({ t: 'moving', entity: 'e-cust', on: false, moveKey: KEY });
    applyMoveHold({ ctls: ctlMap, moveHolds }, undefined);
    applyMoveHold({ ctls: ctlMap }, { key: KEY, release: true });
    notifyMoveHold({ ctls: new Map() }, [{ name: 'none', entity: 'e', on: false, moveKey: KEY }]);
    expect(sent).toHaveLength(2);
  });
});

/* ---------------- 2. DocCtl.trial — 이동 중 거부 ---------------- */
describe('[ERD-06] DocCtl.trial — 이동 중인 엔터티를 건드린 쓰기는 reject moving', () => {
  it('[ERD-06] 막힌 엔터티 · 속성 · 관계를 건드리면 moving(사본은 그대로), 다른 엔터티 편집은 받는다', () => {
    const { ctl, d, update } = ctlOf(srcDoc(), SRC);
    const holds = new MoveHolds(60_000);
    ctl.moveGuard = (keys) => holds.blocked(d.name, keys) !== null;
    holds.hold(KEY, [{ name: d.name, entity: 'e-cust', keys: ['e-cust', 'a-no', 'r-co'] }]);
    expect(ctl.trial(update((c) => { setAttr(c, 'e-cust', 'a-no', { name: '번호' }); }))).toEqual({ ok: false, reason: 'moving' });
    expect(ctl.trial(update((c) => { entitiesMap(c).get('e-cust')!.set('name', '손님'); }))).toEqual({ ok: false, reason: 'moving' });
    expect(ctl.trial(update((c) => { relationsMap(c).get('r-co')!.set('name', '주문함'); }))).toEqual({ ok: false, reason: 'moving' });
    expect(ctl.trial(update((c) => { entitiesMap(c).get('e-ord')!.set('name', '오더'); }))).toMatchObject({ ok: true, changed: true });
    holds.release(KEY);
    expect(ctl.trial(update((c) => { entitiesMap(c).get('e-cust')!.set('name', '손님'); }))).toMatchObject({ ok: true });
  });
});

/* ---------------- 3. 참조 가져오기 쓰기 검증 ---------------- */
const SRC_CUST: RefSource = { area: SRC, id: 'e-cust', ver: 2, entity: { name: '고객', phys: 'TB_CUST', desc: '', attrs: [{ name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10, scale: null, pk: true, nn: true, dom: null, desc: '' }] } };

describe('[ERD-06] 참조 가져오기 — 새 참조 사본은 서버가 읽은 원본 확정본과 같을 때만 받는다', () => {
  it('[ERD-06] 근거 없으면 거부 + 읽을 원본(wants) · 같은 원본이면 받음 · 내용이 다르면 거부', () => {
    expect(cfg.checkNewRefs).toBe(false); // 기본 끔 — 옛 계약(새 참조 사본 더하기는 고침이 아님)
    const off = ctlOf(tgtDoc(), TGT);
    // D-175: 꺼져 있어도 같은 시스템 판정은 한다 — 원본 영역의 시스템(areaSystems)이 같으면 원본 대조 없이 받음
    expect(off.ctl.trial(off.update((c) => { importRefCopies(c, [{ source: SRC_CUST, x: 1, y: 2 }]); }), undefined, new Map([[SRC, 'HR']]))).toMatchObject({ ok: true });
    const { ctl, update } = ctlOf(tgtDoc(), TGT, cfgNewRefs);
    const u = update((c) => { expect(importRefCopies(c, [{ source: SRC_CUST, x: 1, y: 2 }]).ok).toBe(true); });
    const hr = new Map([[SRC, 'HR']]);
    expect(ctl.trial(u, undefined, hr)).toMatchObject({ ok: false, reason: 'ref-modified', wants: [{ area: SRC, id: 'e-cust', ver: 2 }] });
    expect(ctl.trial(u, [{ ...SRC_CUST, entity: { ...SRC_CUST.entity, name: '다름' } }], hr)).toMatchObject({ ok: false, reason: 'ref-modified' });
    expect(ctl.trial(u, [], hr)).toMatchObject({ ok: false, reason: 'ref-modified' });
    expect(ctl.trial(u, [SRC_CUST], hr)).toMatchObject({ ok: true, changed: true });
  });

  it('[ERD-06] refWants — 새 참조 사본의 원본을 고르고, 판 · 영역 형식이 틀리거나 다른 문제가 섞이면 읽지 않는다', () => {
    const base = structureBaseline(tgtDoc());
    const after = tgtDoc();
    addEntity(after, { id: 'n1', name: '고객', ref: { area: SRC, id: 'e-cust', ver: 2 } });
    addEntity(after, { id: 'n2', name: '고객', ref: { area: 'not-uuid', id: 'e-cust', ver: 2 } });
    addEntity(after, { id: 'n3', name: '고객', ref: { area: SRC, id: 'e-cust', ver: 1 } });
    entitiesMap(after).get('n3')!.set('ref', { area: SRC, id: 'e-cust', ver: 0 }); // 편집자가 보낸 틀린 판
    const issue = (id: string) => ({ code: 'ref-modified' as const, path: `entities.${id}`, message: '' });
    expect(refWants(base, after, [issue('n1')])).toEqual([{ area: SRC, id: 'e-cust', ver: 2 }]);
    expect(refWants(base, after, [issue('n2')])).toEqual([]);
    expect(refWants(base, after, [issue('n3')])).toEqual([]);
    expect(refWants(base, after, [issue('n1'), { code: 'dangling-fk', path: 'relations.r', message: '' }])).toEqual([]);
    expect(refWants(base, after, [issue('e-pay')])).toEqual([]); // 기준선의 보통 엔터티가 참조로 바뀜 — 읽지 않는다
  });
});

/* ---------------- 4. 이동 묶음 처리기 ---------------- */
describe('[ERD-06] 이동 묶음 처리기 build — 두 문서 순서 · 막기 · 검증 선택', () => {
  it('[ERD-06] 기본 등록표에 move_* 네 종류(kind move · 요청 키 기록) — move_out만 원본 순번 엄격 · 원본/대상 문서를 읽는다', () => {
    const kinds = defaultBatchKinds();
    for (const h of MOVE_BATCH_KINDS) expect(kinds.get(h.kind)).toBe(h);
    expect(MOVE_BATCH_KINDS.map((h) => [h.kind, h.batchKind, h.recordRequestKey, h.strictBaseSeq ?? false])).toEqual([
      ['move_out', 'move', true, true], ['move_in', 'move', true, false], ['move_revert', 'move', true, false], ['move_follow', 'move', true, false],
    ]);
    expect(moveOutKind.extraDocs!(req('move_out', { moveKey: KEY, entityId: 'e', target: { areaId: TGT, ver: 1 } }))).toEqual([{ areaId: TGT, ver: 1 }]);
    expect(moveInKind.extraDocs!(req('move_in', { moveKey: KEY, entityId: 'e', source: { areaId: SRC, ver: 1 }, outBatchId: OUT }))).toEqual([{ areaId: SRC, ver: 1 }]);
    expect(moveKeyOf(req('move_out', { moveKey: KEY }))).toBe(KEY);
  });

  it('[ERD-06] move_out — 원본에서 빼고(grp = 묶음 id) 동료 편집 보호 · 감사 · 두 문서 막기(대상은 참조 사본 키)', () => {
    const s = srcDoc(), t = tgtDoc(true);
    const r = moveOutKind.build(s, req('move_out', { moveKey: KEY, entityId: 'e-cust', target: { areaId: TGT, ver: 1 } }), ctxOf(SRC), docs([TGT, t]));
    expect(isLive(entitiesMap(s).get('e-cust'))).toBe(false);
    expect((entitiesMap(s).get('e-cust')!.get('del') as { grp: string }).grp).toBe(OUT);
    expect([...r.watch.entries()]).toEqual([['e-cust', 'entity'], ['a-no', 'attr'], ['r-co', 'relation']]);
    expect(r.checkpointLabel).toBe('엔터티 영역 이동 전 — 고객');
    expect(r.auditAfter).toMatchObject({ move: 'out', entityId: 'e-cust', to: TGT, targetId: 'e-cust', targetRef: 'e-cust', cut: ['r-co'], fkToPlain: [{ entity: 'e-ord', attr: 'o-cust' }], self: [] });
    expect(r.moveHold).toEqual({ key: KEY, docs: [
      { areaId: SRC, ver: 1, entity: 'e-cust', keys: ['e-cust', 'a-no', 'r-co'] },
      { areaId: TGT, ver: 1, entity: 'e-cust', keys: ['e-cust', 'c-no'] },
    ] });
  });

  it('[ERD-06] move_out 거절 — 같은 영역 400 · 대상 문서 없음 404 · 참조 엔터티 422 · 없는 엔터티 404', () => {
    const p = { moveKey: KEY, entityId: 'e-cust', target: { areaId: TGT, ver: 1 } };
    throwsCode(() => moveOutKind.build(srcDoc(), req('move_out', { ...p, target: { areaId: SRC, ver: 1 } }), ctxOf(SRC), docs([SRC, srcDoc()])), 'bad_request');
    throwsCode(() => moveOutKind.build(srcDoc(), req('move_out', p), ctxOf(SRC), docs()), 'not_found');
    throwsCode(() => moveOutKind.build(tgtDoc(true), req('move_out', p), ctxOf(TGT), docs([TGT, srcDoc()])), 'bad_request'); // 같은 영역(대상 = 문서 영역)
    throwsCode(() => moveOutKind.build(tgtDoc(true), req('move_out', { ...p, target: { areaId: SRC, ver: 1 } }), ctxOf(TGT), docs([SRC, srcDoc()])), 'rejected');
    throwsCode(() => moveOutKind.build(srcDoc(), req('move_out', { ...p, entityId: 'zz' }), ctxOf(SRC), docs([TGT, tgtDoc()])), 'not_found');
  });

  it('[ERD-06] move_in — 원본의 그 grp 엔터티를 넣고(참조 사본은 실체로 · refPromote) 막기를 푼다 · 원본에서 빼지 않았으면 409 stale', () => {
    const s = srcDoc();
    moveOutEntity(s, 'e-cust', { by: 'mod', grp: OUT });
    const t = tgtDoc(true);
    const p = { moveKey: KEY, entityId: 'e-cust', source: { areaId: SRC, ver: 1 }, outBatchId: OUT };
    const r = moveInKind.build(t, req('move_in', p), ctxOf(TGT, '44444444-4444-4444-8444-444444444444'), docs([SRC, s]));
    expect(r).toMatchObject({ createdIds: ['e-cust'], linkedRelIds: [], validate: { refPromote: ['e-cust'] }, moveHold: { key: KEY, release: true }, auditAfter: { move: 'in', promoted: true, id: 'e-cust' } });
    expect(entitiesMap(t).get('e-cust')!.get('ref')).toBeUndefined();
    expect(r.secInherited).toEqual(['e-cust']); // F-1701 — 실체화한 엔터티의 보안 값은 이동 승계(속성 보안 감사가 아니라 이동 감사에)
    const t2 = tgtDoc(false);
    expect(moveInKind.build(t2, req('move_in', p), ctxOf(TGT), docs([SRC, s])).validate).toEqual({ refPromote: [], libChange: ['e-cust'] }); // TP5403-01 등록(lib)은 따라온다
    throwsCode(() => moveInKind.build(tgtDoc(), req('move_in', { ...p, outBatchId: '55555555-5555-4555-8555-555555555555' }), ctxOf(TGT), docs([SRC, s])), 'stale');
    throwsCode(() => moveInKind.build(tgtDoc(), req('move_in', p), ctxOf(TGT), docs()), 'not_found');
  });

  it('[ERD-06] move_revert — 그 grp만 되살리고 막기를 푼다 · 빼지 않았으면 409 stale', () => {
    const s = srcDoc();
    moveOutEntity(s, 'e-cust', { by: 'mod', grp: OUT });
    const p = { moveKey: KEY, entityId: 'e-cust', outBatchId: OUT };
    const r = moveRevertKind.build(s, req('move_revert', p), ctxOf(SRC, '66666666-6666-4666-8666-666666666666'));
    expect(isLive(entitiesMap(s).get('e-cust'))).toBe(true);
    expect(r).toMatchObject({ moveHold: { key: KEY, release: true }, checkpointLabel: '엔터티 영역 이동 되돌리기 전 — 고객', auditAfter: { move: 'revert', restored: ['e-cust', 'r-co'] } });
    throwsCode(() => moveRevertKind.build(s, req('move_revert', p), ctxOf(SRC)), 'stale');
  });

  it('[ERD-06] move_follow — 참조 사본이 새 원본을 따라감(refRepoint) · 요청 키 영역이 문서 영역과 다르면 400', () => {
    const o = createDoc({ systemCode: 'HR', area: OTH, ver: 1 });
    addEntity(o, { id: 'e-cust', name: '고객', ref: { area: SRC, id: 'e-cust', ver: 1 } });
    const p = { moveKey: KEY, from: { areaId: SRC, entityId: 'e-cust' }, to: { areaId: TGT, entityId: 'e-cust' } };
    const r = moveFollowKind.build(o, req('move_follow', p, moveRequestKey('move_follow', KEY, OTH)), ctxOf(OTH));
    expect(r).toMatchObject({ applied: 1, validate: { refRepoint: [{ from: { area: SRC, id: 'e-cust' }, to: { area: TGT, id: 'e-cust' } }] } });
    expect([...r.watch.keys()]).toEqual(['e-cust']);
    expect(entitiesMap(o).get('e-cust')!.get('ref')).toEqual({ area: TGT, id: 'e-cust' });
    throwsCode(() => moveFollowKind.build(o, req('move_follow', p, moveRequestKey('move_follow', KEY, TGT)), ctxOf(OTH)), 'bad_request');
  });
});

/** 가짜 tx — 요청 키 → change_batches 행(id · area_id …). replyOf 조회(seq_from …)도 같은 표에서 · catalog.areas = 영역 → 시스템(수정 1 TP5103-04) */
const ALL_HR: Record<string, string> = { [SRC]: 'HR', [TGT]: 'HR', [OTH]: 'HR' };
const txOf = (rows: Record<string, Record<string, unknown> & { id: string; area_id: string }>, systems: Record<string, string> = ALL_HR) => ({
  execute: async (q: unknown) => {
    const text = JSON.stringify(q);
    if (text.includes('catalog.areas')) return { rows: Object.entries(systems).filter(([id]) => text.includes(id)).map(([id, system_code]) => ({ id, system_code })) };
    const key = Object.keys(rows).find((k) => text.includes(k));
    if (text.includes('seq_from')) {
      const id = Object.values(rows).find((r) => text.includes(r.id))?.id;
      return { rows: id ? [{ id, seq_from: '5', seq_to: '5', created_ids: [], linked_rel_ids: [] }] : [] };
    }
    return { rows: key ? [rows[key]] : [] };
  },
}) as unknown as Parameters<NonNullable<typeof moveInKind.check>>[0];

describe('[ERD-06] 이동 묶음 처리기 check · replay — 단계 순서(DB 근거)', () => {
  const k =(kind: 'move_out' | 'move_in' | 'move_revert') => moveRequestKey(kind, KEY);
  const inReq = req('move_in', { moveKey: KEY, entityId: 'e-cust', source: { areaId: SRC, ver: 1 }, outBatchId: OUT });
  const rvReq = req('move_revert', { moveKey: KEY, entityId: 'e-cust', outBatchId: OUT });
  const flReq = req('move_follow', { moveKey: KEY, from: { areaId: SRC, entityId: 'e' }, to: { areaId: TGT, entityId: 'e' } }, moveRequestKey('move_follow', KEY, OTH));
  const rejectsCode = async (p: Promise<unknown>, code: string) => { await expect(p).rejects.toBeInstanceOf(BatchError); await p.catch((e: BatchError) => expect(e.code).toBe(code)); };

  it('[ERD-06] move_in — 빼기 묶음(같은 id · 원본 영역)이 있고 되돌리기가 없어야 통과', async () => {
    await expect(moveInKind.check(txOf({ [k('move_out')]: { id: OUT, area_id: SRC } }), inReq, ctxOf(TGT))).resolves.toBeUndefined();
    await rejectsCode(moveInKind.check(txOf({}), inReq, ctxOf(TGT)), 'stale');
    await rejectsCode(moveInKind.check(txOf({ [k('move_out')]: { id: OUT, area_id: TGT } }), inReq, ctxOf(TGT)), 'stale');
    await rejectsCode(moveInKind.check(txOf({ [k('move_out')]: { id: OUT, area_id: SRC }, [k('move_revert')]: { id: 'r', area_id: SRC } }), inReq, ctxOf(TGT)), 'stale');
  });

  it('[ERD-06] move_revert — 이 영역의 빼기 묶음이 있고 넣기가 아직이어야 통과 · move_follow — 넣기 뒤에만', async () => {
    await expect(moveRevertKind.check(txOf({ [k('move_out')]: { id: OUT, area_id: SRC } }), rvReq, ctxOf(SRC))).resolves.toBeUndefined();
    await rejectsCode(moveRevertKind.check(txOf({ [k('move_out')]: { id: OUT, area_id: SRC } }), rvReq, ctxOf(TGT)), 'stale');
    await rejectsCode(moveRevertKind.check(txOf({ [k('move_out')]: { id: OUT, area_id: SRC }, [k('move_in')]: { id: 'i', area_id: TGT } }), rvReq, ctxOf(SRC)), 'stale');
    await expect(moveFollowKind.check(txOf({ [k('move_in')]: { id: 'i', area_id: TGT } }), flReq, ctxOf(OTH))).resolves.toBeUndefined();
    await rejectsCode(moveFollowKind.check(txOf({}), flReq, ctxOf(OTH)), 'stale');
    await expect(moveOutKind.check(txOf({}), req('move_out', { moveKey: KEY, entityId: 'e-cust', target: { areaId: TGT, ver: 1 } }), ctxOf(SRC))).resolves.toBeUndefined();
    await expect(moveOutKind.businessTx(txOf({}), inReq, { ...ctxOf(SRC), seqFrom: 1, seqTo: 1 })).resolves.toBeUndefined();
  });

  it('[ERD-06] replay — 같은 요청 키의 change_batches(kind move) 행이 있으면 그 결과(replayed), 없으면 null', async () => {
    const outReq = req('move_out', { moveKey: KEY, entityId: 'e-cust', target: { areaId: TGT, ver: 1 } });
    await expect(moveOutKind.replay(txOf({}), outReq)).resolves.toBeNull();
    await expect(replayMove(txOf({ [k('move_out')]: { id: OUT, area_id: SRC, by: 'mod', file_hash: null } }), outReq, async () => null)).resolves.toMatchObject({ changeBatchId: OUT, seqFrom: 5, replayed: true });
    for (const h of [moveInKind, moveRevertKind, moveFollowKind]) await expect(h.replay(txOf({}), outReq)).resolves.toBeNull();
  });
});

/* ---------------- 수정 1(리뷰 1 TP5103-01 ~ 04) ---------------- */
describe('[ERD-06] 수정 1 — 복구 경로 · 재응답 묶기 · 이동 중 막기 범위 · 같은 시스템', () => {
  const k = (kind: 'move_out' | 'move_in') => moveRequestKey(kind, KEY);
  const rejectsCode = async (p: Promise<unknown>, code: string, msg?: RegExp) => {
    const e = await p.then(() => null, (x: unknown) => x);
    expect(e).toBeInstanceOf(BatchError);
    expect((e as BatchError).code).toBe(code);
    if (msg) expect((e as BatchError).message).toMatch(msg);
  };
  const FP = 'f'.repeat(64);
  const outReq = req('move_out', { moveKey: KEY, entityId: 'e-cust', target: { areaId: TGT, ver: 1 }, fp: FP });
  const inReq = req('move_in', { moveKey: KEY, entityId: 'e-cust', source: { areaId: SRC, ver: 1 }, outBatchId: OUT, fp: FP });

  it('[ERD-06] TP5103-01 move_revert는 시스템 복구 — 실행자 · 판 고정을 다시 보지 않는 종류(이동 키에 묶인 빼기 묶음이 있을 때만)', async () => {
    expect(moveRevertKind.systemRecovery).toBe(true);
    for (const h of [moveOutKind, moveInKind, moveFollowKind]) expect(h.systemRecovery).toBeFalsy();
    // 복구 재응답은 실행자를 보지 않는다(권한이 회수된 뒤에도 같은 키로 결과를 받는다)
    const rv = req('move_revert', { moveKey: KEY, entityId: 'e-cust', outBatchId: OUT });
    await expect(moveRevertKind.replay(txOf({ [moveRequestKey('move_revert', KEY)]: { id: OUT, area_id: SRC, by: 'mod', file_hash: null } }), rv)).resolves.toMatchObject({ replayed: true });
  });

  it('[ERD-06] TP5103-02 재응답 — 실행자 재검사(원래 묶음 영역의 시스템 · 거부면 403) 뒤, 같은 키에 본문 지문 · 실행자가 다르면 409 stale', async () => {
    const row = { id: OUT, area_id: SRC, by: 'mod', file_hash: FP };
    const ok = async () => null;
    await expect(replayMove(txOf({ [k('move_out')]: row }), outReq, ok)).resolves.toMatchObject({ changeBatchId: OUT, replayed: true });
    await rejectsCode(replayMove(txOf({ [k('move_out')]: row }), outReq, async () => 'forbidden'), 'forbidden');
    await rejectsCode(replayMove(txOf({ [k('move_out')]: row }), outReq, async () => 'revoked'), 'revoked');
    await rejectsCode(replayMove(txOf({ [k('move_out')]: { ...row, file_hash: 'e'.repeat(64) } }), outReq, ok), 'stale', /^request_key_reused/);
    await rejectsCode(replayMove(txOf({ [k('move_out')]: { ...row, by: 'mod2' } }), outReq, ok), 'stale', /^request_key_reused/);
    await rejectsCode(replayMove(txOf({ [k('move_in')]: { ...row, area_id: TGT, file_hash: 'e'.repeat(64) } }), inReq, ok), 'stale');
    const seen: string[] = [];
    await replayMove(txOf({ [k('move_in')]: { ...row, area_id: TGT } }), inReq, async (_q, area) => { seen.push(area); return null; });
    expect(seen).toEqual([TGT]);
    await expect(replayMove(txOf({}), outReq, async () => 'forbidden')).resolves.toBeNull(); // 첫 요청은 공통 흐름이 트랜잭션에서 본다
    // 처리기 replay도 같은 길(기본 판정 = DB의 실행자 — 없으면 revoked)
    await rejectsCode(moveOutKind.replay(txOf({ [k('move_out')]: row }), outReq), 'revoked');
    // build는 지문을 change_batches.file_hash로 남긴다
    expect(moveOutKind.build(srcDoc(), outReq, ctxOf(SRC), docs([TGT, tgtDoc(true)])).fileHash).toBe(FP);
    const s = srcDoc();
    moveOutEntity(s, 'e-cust', { by: 'mod', grp: OUT, at: '2026-12-15T00:00:00.000Z' });
    expect(moveInKind.build(tgtDoc(true), inReq, ctxOf(TGT, 'c'), docs([SRC, s])).fileHash).toBe(FP);
  });

  it('[ERD-06] TP5103-04 move_out · move_in check — 두 영역의 시스템이 다르면 400 other_system(원본을 바꾸기 전), 대상 영역이 없으면 404', async () => {
    await expect(moveOutKind.check(txOf({}), outReq, ctxOf(SRC))).resolves.toBeUndefined();
    await rejectsCode(moveOutKind.check(txOf({}, { [SRC]: 'HR', [TGT]: 'FIN' }), outReq, ctxOf(SRC)), 'bad_request', /^other_system/);
    await rejectsCode(moveOutKind.check(txOf({}, { [SRC]: 'HR' }), outReq, ctxOf(SRC)), 'not_found');
    await rejectsCode(moveInKind.check(txOf({ [k('move_out')]: { id: OUT, area_id: SRC } }, { [SRC]: 'HR', [TGT]: 'FIN' }), inReq, ctxOf(TGT)), 'bad_request', /^other_system/);
  });

  it('[ERD-06] TP5103-03 이동 중 막기 — 대상 참조 사본의 좌표(보기) · 그 사본에 새로 잇는 관계, 원본의 좌표 · 새 관계도 moving · 다른 엔터티 좌표는 받는다', () => {
    const holds = new MoveHolds(60_000);
    const t = ctlOf(tgtDoc(true), TGT);
    t.ctl.moveGuard = (keys) => holds.blocked(t.d.name, keys) !== null;
    const s = ctlOf(srcDoc(), SRC);
    s.ctl.moveGuard = (keys) => holds.blocked(s.d.name, keys) !== null;
    holds.hold(KEY, [{ name: s.d.name, entity: 'e-cust', keys: ['e-cust', 'a-no', 'r-co'] }, { name: t.d.name, entity: 'e-cust', keys: ['e-cust', 'c-no'] }]);
    const moving = { ok: false, reason: 'moving' };
    // 대상 — 보기가 아직 없는 문서(보기를 새로 만들며 좌표) · 새 관계(양쪽 끝 어느 쪽이든)
    expect(t.ctl.trial(t.update((c) => setPositions(c, ALL_VIEW, new Map([['e-cust', { x: 5, y: 5 }]]))))).toEqual(moving);
    expect(t.ctl.trial(t.update((c) => addRelation(c, { id: 'r-new', from: 'e-cust', to: 'e-pay', kind: 'nonid' })))).toEqual(moving);
    expect(t.ctl.trial(t.update((c) => addRelation(c, { id: 'r-new2', from: 'e-pay', to: 'e-cust', kind: 'nonid' })))).toEqual(moving);
    expect(t.ctl.trial(t.update((c) => setPositions(c, ALL_VIEW, new Map([['e-pay', { x: 5, y: 5 }]]))))).toMatchObject({ ok: true, changed: true });
    // 원본 — 있는 보기의 좌표 · 새 관계
    expect(s.ctl.trial(s.update((c) => setPositions(c, ALL_VIEW, new Map([['e-cust', { x: 1, y: 1 }]]))))).toEqual(moving);
    expect(s.ctl.trial(s.update((c) => addRelation(c, { id: 'r-new3', from: 'e-ord', to: 'e-cust', kind: 'nonid' })))).toEqual(moving);
    expect(s.ctl.trial(s.update((c) => setPositions(c, ALL_VIEW, new Map([['e-ord', { x: 1, y: 1 }]]))))).toMatchObject({ ok: true, changed: true });
    holds.release(KEY);
    expect(t.ctl.trial(t.update((c) => setPositions(c, ALL_VIEW, new Map([['e-cust', { x: 5, y: 5 }]]))))).toMatchObject({ ok: true });
  });
});

/* ---------------- 4-1. 이동 요청 하나(D-161 포트) ---------------- */
describe('[ERD-06] runMove — D-161 이동 요청 → move_out · move_in(실패면 move_revert)', () => {
  const body = {
    kind: 'move', requestKey: 'api-key-1', from: { areaId: SRC, ver: 1, baseSeq: 7 }, to: { areaId: TGT, ver: 1 }, entityId: 'e-cust',
    actor: { id: 'mod', name: '시험', sessRev: 1 }, origin: { ip: null, ua: null, requestId: 'r1' }, audit: { act: '엔터티 영역 이동', kind: 'work', target: '고객', why: 'w', sysCode: 'HR' },
  };
  const reply = (id: string, created: string[] = [], replayed = false) => ({ status: 200, body: { seqFrom: 2, seqTo: 2, changeBatchId: id, createdIds: created, linkedRelIds: [], replayed } });
  const deps = { log: () => undefined } as unknown as Parameters<typeof runMove>[0];
  type Call = { area: string; kind: string; key: string; baseSeq: number; payload: Record<string, unknown>; after: unknown };
  const fake = (answers: Record<string, Array<{ status: number; body: unknown }>>) => {
    const calls: Call[] = [];
    const run = (async (_d: unknown, area: string, _v: number, b: unknown) => {
      const r = b as BatchRequest<Record<string, unknown>>;
      calls.push({ area, kind: r.kind, key: r.requestKey, baseSeq: r.baseSeq, payload: r.payload, after: r.audit.after });
      return answers[r.kind]!.shift()!;
    }) as unknown as Parameters<typeof runMove>[3];
    return { calls, run };
  };

  it('[ERD-06] 성공 — 원본 빼기(baseSeq = from.baseSeq) → 대상 넣기(outBatchId), 응답 = 대상 엔터티 id · 두 단계 응답', async () => {
    const { calls, run } = fake({ move_out: [reply(OUT)], move_in: [reply('44444444-4444-4444-8444-444444444444', ['e-cust'])] });
    const r = await runMove(deps, body, 'rid', run);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ entityId: 'e-cust', replayed: false, out: { changeBatchId: OUT }, in: { createdIds: ['e-cust'] } });
    const key = moveKeyFor('api-key-1');
    expect(key).toMatch(/^[0-9a-f]{32}$/);
    expect(calls.map((c) => [c.area, c.kind, c.key, c.baseSeq])).toEqual([[SRC, 'move_out', moveRequestKey('move_out', key), 7], [TGT, 'move_in', moveRequestKey('move_in', key), 0]]);
    const fp = moveFingerprint(parseMoveRequest(body)!);
    expect(fp).toMatch(/^[0-9a-f]{64}$/);
    expect(calls[0]!.payload).toEqual({ moveKey: key, entityId: 'e-cust', target: { areaId: TGT, ver: 1 }, fp });
    expect(calls[1]!.payload).toEqual({ moveKey: key, entityId: 'e-cust', source: { areaId: SRC, ver: 1 }, outBatchId: OUT, fp });
    expect(calls[0]!.after).toMatchObject({ side: 'source', step: 'out', requestKey: 'api-key-1' });
  });

  it('[ERD-06][D-163] API 요청 키 그대로 :out · :in을 붙이고 두 단계가 묶음 검증을 통과한다', async () => {
    const { calls, run } = fake({ move_out: [reply(OUT)], move_in: [reply(OUT, ['e-cust'])] });
    const requestKey = `move:i${'a'.repeat(32)}:${SRC}:e-cust:${TGT}:7`;
    expect((await runMove(deps, { ...body, requestKey }, null, run)).status).toBe(200);
    expect(calls.map((c) => c.key)).toEqual([`${requestKey}:out`, `${requestKey}:in`]);
    for (const c of calls) {
      expect(parseBatchRequest(req(c.kind as BatchRequest['kind'], c.payload, c.key))?.kind).toBe(c.kind);
    }
  });

  it('[ERD-06] 원본 실패(저장 확인 stale 등)는 그대로 — 대상에 쓰지 않는다', async () => {
    const { calls, run } = fake({ move_out: [{ status: 409, body: { code: 'stale', message: 'source_unsaved' } }] });
    const r = await runMove(deps, body, null, run);
    expect(r).toEqual({ status: 409, body: { code: 'stale', message: 'source_unsaved', step: 'out', reverted: false } });
    expect(calls).toHaveLength(1);
  });

  it('[ERD-06] 대상 실패면 원본을 되돌리고 대상 실패를 돌려준다(reverted) · 되돌리기 stale이면 대상 재응답으로 성공', async () => {
    const a = fake({ move_out: [reply(OUT)], move_in: [{ status: 423, body: { code: 'locked' } }], move_revert: [reply('66666666-6666-4666-8666-666666666666')] });
    expect(await runMove(deps, body, null, a.run)).toEqual({ status: 423, body: { code: 'locked', step: 'in', reverted: true } });
    expect(a.calls.map((c) => c.kind)).toEqual(['move_out', 'move_in', 'move_revert']);
    expect(a.calls[2]!.payload).toMatchObject({ outBatchId: OUT, entityId: 'e-cust' });
    const b = fake({ move_out: [reply(OUT)], move_in: [{ status: 503, body: { code: 'unavailable' } }, reply('77777777-7777-4777-8777-777777777777', ['e-cust'], true)], move_revert: [{ status: 409, body: { code: 'stale' } }] });
    expect((await runMove(deps, body, null, b.run)).status).toBe(200);
    const u503 = () => ({ status: 503, body: { code: 'unavailable' } });
    const c = fake({ move_out: [reply(OUT)], move_in: [u503()], move_revert: [u503(), u503(), u503()] });
    expect(await runMove(deps, body, null, c.run)).toEqual({ status: 503, body: { code: 'unavailable', step: 'in', reverted: false } });
    expect(c.calls.filter((x) => x.kind === 'move_revert')).toHaveLength(3); // TP5103-01 복구는 몇 번 더 시도한다
  });

  it('[ERD-06] TP5103-01 원본 되돌리기가 잠시 실패(503)해도 다시 시도해 되돌린다 — 복구 전에는 이동을 끝내지 않는다', async () => {
    const d = fake({ move_out: [reply(OUT)], move_in: [{ status: 403, body: { code: 'revoked' } }], move_revert: [{ status: 503, body: { code: 'unavailable' } }, reply('66666666-6666-4666-8666-666666666666')] });
    expect(await runMove(deps, body, null, d.run)).toEqual({ status: 403, body: { code: 'revoked', step: 'in', reverted: true } });
    expect(d.calls.map((c) => c.kind)).toEqual(['move_out', 'move_in', 'move_revert', 'move_revert']);
  });

  it('[ERD-06] TP5103-02 본문 지문 — from(영역 · 판 · baseSeq) · to(영역 · 판) · entityId · 실행자가 하나라도 다르면 다른 값, 단계 묶음 형식도 받는다', () => {
    const m = parseMoveRequest(body)!;
    const fp = moveFingerprint(m);
    expect(moveFingerprint(parseMoveRequest({ ...body, origin: { ip: '1.1.1.1', ua: null, requestId: 'x' } })!)).toBe(fp);
    for (const v of [{ ...body, from: { ...body.from, baseSeq: 8 } }, { ...body, from: { ...body.from, ver: 2 } }, { ...body, to: { areaId: OTH, ver: 1 } }, { ...body, to: { ...body.to, ver: 2 } }, { ...body, entityId: 'e-ord' }, { ...body, actor: { ...body.actor, id: 'mod2' } }]) {
      expect(moveFingerprint(parseMoveRequest(v)!)).not.toBe(fp);
    }
    const out = { ...req('move_out', { moveKey: moveKeyFor('k'), entityId: 'e', target: { areaId: TGT, ver: 1 }, fp }, moveRequestKey('move_out', moveKeyFor('k'))) };
    expect(parseBatchRequest(out)).not.toBeNull();
    expect(parseBatchRequest({ ...out, payload: { ...(out.payload as object), fp: 'x' } })).toBeNull();
  });

  it('[ERD-06] 형식 오류 · 같은 영역은 400(단계를 부르지 않음)', async () => {
    const { calls, run } = fake({});
    expect((await runMove(deps, { ...body, kind: 'bulk' }, null, run)).status).toBe(400);
    expect((await runMove(deps, { ...body, to: { areaId: SRC, ver: 2 } }, null, run)).body).toMatchObject({ code: 'bad_request' });
    expect(calls).toHaveLength(0);
    expect(parseMoveRequest(body)).toMatchObject({ kind: 'move', from: { baseSeq: 7 }, audit: { before: null, after: null } });
    for (const bad of [{ ...body, from: { ...body.from, baseSeq: -1 } }, { ...body, to: { areaId: 'x', ver: 1 } }, { ...body, entityId: '' }, { ...body, actor: { id: '', name: 'a', sessRev: 1 } }, { ...body, origin: { ip: 1, ua: null, requestId: null } }, { ...body, audit: { ...body.audit, act: '' } }, null]) {
      expect(parseMoveRequest(bad)).toBeNull();
    }
    expect(parseBatchRequest({ ...req('move_out', {}), kind: 'move' })).toBeNull(); // 묶음 경로로는 받지 않는다
    expect(movePath('/internal/v1')).toBe('/internal/v1/moves');
  });
});

describe('[RV-R01] import_ddl — DDL 가져오기 기존 영역 반영(D-161)', () => {
  it('[RV-R01] import_excel과 같은 규칙 · change_batches kind import_ddl · 시점 이름 ‘DDL 가져오기 전’ · 요청 키 import_ddl:{묶음}:{rev}', () => {
    expect(defaultBatchKinds().get('import_ddl')).toBe(importDdlKind);
    expect(importDdlKind).toMatchObject({ kind: 'import_ddl', batchKind: 'import_ddl', checkpointKind: 'before_import' });
    expect(batchRequestKey('import_ddl', OUT, 2)).toBe(`import_ddl:${OUT}:2`);
    const d = createDoc({ systemCode: 'HR', area: TGT, ver: 1 });
    const p = { batchId: OUT, fileHash: 'h', fileName: 'schema.sql', draft: { tables: [] }, plan: { tables: [], relations: [] }, otherEntities: {}, reviveEntities: {} };
    expect(importDdlKind.build(d, { ...req('import_ddl', p, `import_ddl:${OUT}:1`), expect: { importBatchId: OUT, importBatchRev: 1 } }, ctxOf(TGT)).checkpointLabel).toBe('DDL 가져오기 전 — schema.sql');
    expect(parseBatchRequest({ ...req('import_ddl', p, `import_ddl:${OUT}:1`), expect: { importBatchId: OUT, importBatchRev: 1 } })?.kind).toBe('import_ddl');
  });
});

/* ---------------- 5. 자동 배치 ---------------- */
describe('[DG-R02] 자동 배치 결과 — 쓰기 판정 한 번 · 갱신 한 건', () => {
  it('[DG-R02] 여러 좌표를 바꾼 자동 배치 갱신 하나가 통째로 판정을 통과한다(항목 키 = 보기)', () => {
    const { ctl, update } = ctlOf(srcDoc(), SRC);
    let n = 0;
    const u = update((c) => { n = applyAutoLayout(c, ALL_VIEW, new Map([['e-cust', { x: 0, y: 0 }], ['e-ord', { x: 240, y: 0 }]])); });
    expect(n).toBe(2);
    const r = ctl.trial(u);
    expect(r).toMatchObject({ ok: true, changed: true, keys: [ALL_VIEW] });
  });
});
