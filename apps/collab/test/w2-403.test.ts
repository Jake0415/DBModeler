// T-P5-403 collab — 서브타입 칸 쓰기 검증(MODEL_SUBTYPE_INVALID detail entityId · reason) · lib_flag 묶음 처리기(D-169 §7) · 시스템 컬럼 세트 적용(문서에 복사 안 함).
import { Document } from '@hocuspocus/server';
import { afterEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
  LIB_FLAG_REJECT_REASONS, addEntity, createDoc, deleteEntity, docName, entitiesMap, liveItems, parseBatchRequest, setEntityLib, setEntitySubtype, setEntityType, toSnapshot,
  type BatchRequest, type ServerNotice,
} from '@neodb/model-doc';
import { syscolsFor } from '@neodb/rules';
import { loadConfig } from '../src/config.js';
import { DocCtl, type Conn } from '../src/doc-ctl.js';
import { Store } from '../src/store.js';
import { defaultBatchKinds } from '../src/batch/kinds/index.js';
import { libFlagKind, replayLibFlag } from '../src/batch/kinds/lib-flag.js';
import { BatchError } from '../src/batch/types.js';

const AREA = '00000000-0000-4000-8000-000000000001';
const SRC = '00000000-0000-4000-8000-000000000002';
const cfg = loadConfig({ DATABASE_URL: 'postgres://x@y/z' });
const ctls: DocCtl[] = [];
afterEach(() => { for (const c of ctls.splice(0)) c.dispose(); });

/** 슈퍼타입 e-sup(PK a-pk · 구분 a-disc) · 서브타입 후보 e-k1 · e-k2 · PK 없는 e-np · 참조 사본 e-ref */
function seedDoc(): Y.Doc {
  const seed = createDoc({ systemCode: 'HR', area: AREA, ver: 1 });
  addEntity(seed, { id: 'e-sup', name: '고객', phys: 'TB_CUST', attrs: [{ id: 'a-pk', name: '고객번호', phys: 'CUST_NO', pk: true }, { id: 'a-disc', name: '고객구분', phys: 'CUST_GB' }] });
  addEntity(seed, { id: 'e-k1', name: '개인고객', phys: 'TB_PCUST' });
  addEntity(seed, { id: 'e-k2', name: '법인고객', phys: 'TB_CCUST' });
  addEntity(seed, { id: 'e-np', name: '키없음', phys: 'TB_NP', attrs: [{ id: 'n1', name: '이름', phys: 'NM' }] });
  addEntity(seed, { id: 'e-ref', name: '코드', phys: 'TB_CD', ref: { area: SRC, id: 'e-src', ver: 1 }, attrs: [{ id: 'c1', name: '코드', phys: 'CD', pk: true }] });
  return seed;
}
function world(prep?: (d: Y.Doc) => void) {
  const d = new Document(docName(AREA, 1));
  const seed = seedDoc();
  prep?.(seed);
  Y.applyUpdate(d, Y.encodeStateAsUpdate(seed));
  const ctl = new DocCtl(d.name, d, AREA, 1, 'HR', 'edit', {} as Store, cfg);
  ctl.attach();
  ctls.push(ctl);
  /** 편집자 쪽에서 fn을 한 갱신(실제 문서에는 넣지 않는다 — 저장소가 가짜라서. 앞 상태는 prep으로) */
  const update = (fn: (c: Y.Doc) => void): Uint8Array => {
    const c = new Y.Doc();
    Y.applyUpdate(c, Y.encodeStateAsUpdate(d));
    const sv = Y.encodeStateVector(c);
    fn(c);
    return Y.encodeStateAsUpdate(c, sv);
  };
  const accept = (u: Uint8Array) => ctl.trial(u);
  return { d, ctl, update, accept };
}
/** prep 상태의 문서에서 fn 갱신 하나를 판정 */
const judge = (prep: ((d: Y.Doc) => void) | undefined, fn: (c: Y.Doc) => void) => { const w = world(prep); return w.accept(w.update(fn)); };
const bad = (entityId: string, reason: string) => ({ ok: false, reason: 'MODEL_SUBTYPE_INVALID', detail: { entityId, reason } });

describe('서브타입 칸 쓰기 검증(MODEL_SUBTYPE_INVALID)', () => {
  it('[BH-model-548] 맞는 정의는 받고, 하위 목록 · 전략 전제를 어기면 detail { entityId, reason }으로 거부한다', () => {
    // 판정마다 새 문서(받은 갱신은 작업용 사본에 남아 다음 판정의 기준이 되므로)
    const sub = (id: string, def: Parameters<typeof setEntitySubtype>[2]) => judge(undefined, (c) => setEntitySubtype(c, id, def));
    expect(sub('e-sup', { kind: 'excl', disc: 'a-disc', kids: ['e-k1', 'e-k2'] })).toMatchObject({ ok: true, changed: true });
    expect(sub('e-sup', { kind: 'excl', disc: 'a-disc', kids: ['e-k1', 'e-sup'] })).toEqual(bad('e-sup', 'self'));
    expect(sub('e-sup', { kind: 'excl', disc: 'a-disc', kids: ['e-zz'] })).toEqual(bad('e-sup', 'missing'));
    expect(sub('e-sup', { kind: 'excl', disc: 'a-disc', kids: ['e-ref'] })).toEqual(bad('e-sup', 'ref'));
    expect(sub('e-sup', { kind: 'excl', disc: 'n1', kids: ['e-k1'] })).toEqual(bad('e-sup', 'disc'));
    expect(sub('e-sup', { kind: 'excl', disc: null, kids: ['e-k1'] })).toEqual(bad('e-sup', 'noDisc'));
    expect(sub('e-sup', { kind: 'incl', disc: null, kids: [], phys: 'split' })).toEqual(bad('e-sup', 'noKids'));
    expect(sub('e-np', { kind: 'incl', disc: null, kids: ['e-k2'], phys: 'each' })).toEqual(bad('e-np', 'noPk'));
    expect(sub('e-sup', { kind: 'incl', disc: null, kids: ['e-k1'], phys: 'split' })).toMatchObject({ ok: true });
    // e-k1이 이미 e-sup의 서브타입인 문서 — 다른 슈퍼타입이 고르면 taken, 정의를 지우는 갱신은 받는다
    const owned = (s: Y.Doc) => { setEntitySubtype(s, 'e-sup', { kind: 'excl', disc: 'a-disc', kids: ['e-k1'] }); };
    expect(judge(owned, (c) => setEntitySubtype(c, 'e-np', { kind: 'incl', disc: 'n1', kids: ['e-k1'] }))).toEqual(bad('e-np', 'taken'));
    expect(judge(owned, (c) => setEntitySubtype(c, 'e-sup', null))).toMatchObject({ ok: true, changed: true });
  });
  it('[BH-model-550] 하위 엔터티 지움 · 다른 칸 편집은 막지 않고, 지운 하위가 남은 정의도 전략만 바꿀 수 있다', () => {
    const split = (s: Y.Doc) => { setEntitySubtype(s, 'e-sup', { kind: 'excl', disc: 'a-disc', kids: ['e-k1', 'e-k2'], phys: 'split' }); };
    expect(judge(split, (c) => deleteEntity(c, 'e-k1', { by: 'u1' }))).toMatchObject({ ok: true });
    const gone = (s: Y.Doc) => { split(s); deleteEntity(s, 'e-k1', { by: 'u1' }); };
    // 수정 1 TP5403-06: split인데 남은 하위까지 지우면 전제(noKids)가 새로 깨진다 — 거부(sub 칸은 그대로여도 전제가 보는 칸이 바뀜)
    expect(judge(gone, (c) => deleteEntity(c, 'e-k2', { by: 'u1' }))).toEqual(bad('e-sup', 'noKids'));
    const allGone = (s: Y.Doc) => { gone(s); deleteEntity(s, 'e-k2', { by: 'u1' }); };
    expect(toSnapshot(world(allGone).d).entities.find((e) => e.id === 'e-sup')!.sub!.kids).toEqual([]);
    expect(judge(allGone, (c) => setEntityType(c, 'e-sup', 'virtual'))).toMatchObject({ ok: true });
    // 지운 하위는 빠진 것으로 본다 — one(구분 속성 있음)은 받고, split은 남은 하위가 없어 noKids
    expect(judge(gone, (c) => setEntitySubtype(c, 'e-sup', { kind: 'excl', disc: 'a-disc', kids: ['e-k1', 'e-k2'] }))).toMatchObject({ ok: true });
    expect(judge(gone, (c) => setEntitySubtype(c, 'e-sup', { kind: 'incl', disc: 'a-disc', kids: ['e-k1', 'e-k2'], phys: 'split' }))).toMatchObject({ ok: true });
    expect(judge(allGone, (c) => setEntitySubtype(c, 'e-sup', { kind: 'incl', disc: 'a-disc', kids: ['e-k1', 'e-k2'], phys: 'split' }))).toEqual(bad('e-sup', 'noKids'));
  });
  it('거부 알림에 detail이 실린다(reject.detail)', () => {
    const { ctl } = world();
    const sent: string[] = [];
    ctl.reject({ sendStateless: (s: string) => sent.push(s) } as unknown as Conn, 'MODEL_SUBTYPE_INVALID', undefined, { entityId: 'e-sup', reason: 'noKids' });
    const n = JSON.parse(sent[0]!) as Extract<ServerNotice, { t: 'reject' }>;
    expect(n).toMatchObject({ t: 'reject', reason: 'MODEL_SUBTYPE_INVALID', detail: { entityId: 'e-sup', reason: 'noKids' } });
    expect(ctl.stats.rejected.MODEL_SUBTYPE_INVALID).toBe(1);
  });
});

describe('lib_flag 묶음(D-169 §7 — 공통 엔터티 등록 · 해제)', () => {
  const req = (payload: unknown, requestKey = `lib_flag:${AREA}:k1`): unknown => ({
    kind: 'lib_flag', requestKey, baseSeq: 0, expect: { importBatchId: null, importBatchRev: null },
    actor: { id: 'u1', name: '모델러', sessRev: 0 }, origin: { ip: null, ua: null, requestId: null },
    audit: { act: '공통 엔터티 등록', kind: 'work', target: 'e-k1', why: '', sysCode: 'HR' }, payload,
  });
  const ctx = { areaId: AREA, ver: 1, changeBatchId: '00000000-0000-4000-8000-0000000000cb', at: '2026-12-15T00:00:00.000Z' };
  it('요청 형식 — payload { entityId, lib } · 접두사 lib_flag: · 가져오기 묶음 칸 null만', () => {
    expect(parseBatchRequest(req({ entityId: 'e-k1', lib: true }))).toMatchObject({ kind: 'lib_flag', payload: { entityId: 'e-k1', lib: true } });
    for (const p of [{ entityId: 'e-k1' }, { entityId: '', lib: true }, { entityId: 'e-k1', lib: 'y' }, { entityId: 'e-k1', lib: true, x: 1 }]) expect(parseBatchRequest(req(p))).toBeNull();
    expect(parseBatchRequest(req({ entityId: 'e-k1', lib: true }, 'bulk:x'))).toBeNull();
    expect(defaultBatchKinds().get('lib_flag')).toBe(libFlagKind);
    expect([libFlagKind.batchKind, libFlagKind.checkpointKind, libFlagKind.recordRequestKey]).toEqual(['bulk', 'before_bulk', true]);
  });
  it('[BH-model-549] 등록은 lib = true, 해제는 칸 삭제 — 갱신 하나 · 이미 같은 값이면 applied 0', () => {
    const d = seedDoc();
    let updates = 0;
    d.on('update', () => { updates++; });
    const r = libFlagKind.build(d, parseBatchRequest(req({ entityId: 'e-k1', lib: true })) as BatchRequest, ctx);
    expect(r).toMatchObject({ review: [], applied: 1, auditAfter: { entityId: 'e-k1', lib: true, changed: true }, checkpointLabel: '공통 엔터티 등록 전' });
    expect(updates).toBe(1);
    expect(entitiesMap(d).get('e-k1')!.get('lib')).toBe(true);
    expect(libFlagKind.build(d, parseBatchRequest(req({ entityId: 'e-k1', lib: true })) as BatchRequest, ctx).applied).toBe(0);
    expect(libFlagKind.build(d, parseBatchRequest(req({ entityId: 'e-k1', lib: false })) as BatchRequest, ctx)).toMatchObject({ applied: 1, checkpointLabel: '공통 엔터티 등록 해제 전' });
    expect(entitiesMap(d).get('e-k1')!.has('lib')).toBe(false);
  });
  it('멱등 재응답 — 같은 requestKey의 change_batches 행이 있으면 그 결과(replayed), 없으면 null · check · businessTx는 DB를 건드리지 않는다', async () => {
    const r = parseBatchRequest(req({ entityId: 'e-k1', lib: true })) as BatchRequest;
    const cb = { id: ctx.changeBatchId, seq_from: '7', seq_to: '7', created_ids: [], linked_rel_ids: [] };
    const fake = (rows: unknown[][]) => ({ execute: async () => ({ rows: rows.shift() ?? [] }) }) as never;
    const pass = async () => null;
    const first = { id: cb.id, area_id: AREA, ver: 1, by: 'u1' };
    expect(await replayLibFlag(fake([[first], [{ entity_id: 'e-k1', lib: 'true' }], [cb]]), r, { areaId: AREA, ver: 1 }, pass))
      .toEqual({ seqFrom: 7, seqTo: 7, changeBatchId: cb.id, createdIds: [], linkedRelIds: [], replayed: true });
    expect(await libFlagKind.replay(fake([[]]), r, { areaId: AREA, ver: 1 })).toBeNull();
    const none = { execute: () => { throw new Error('DB 호출 없음이어야 함'); } } as never;
    await libFlagKind.check(none, r, ctx);
    await libFlagKind.businessTx(none, r, { ...ctx, seqFrom: 7, seqTo: 7 });
  });
  it('없는 · 지운 엔터티는 deleted, 참조 엔터티는 ref로 400 bad_request(문서 그대로)', () => {
    const d = seedDoc();
    deleteEntity(d, 'e-k2', { by: 'u1' });
    const sv = Y.encodeStateVector(d);
    const fail = (entityId: string): BatchError => {
      try { libFlagKind.build(d, parseBatchRequest(req({ entityId, lib: true })) as BatchRequest, ctx); } catch (e) { return e as BatchError; }
      throw new Error('거부되지 않음');
    };
    for (const [id, code] of [['e-zz', 'deleted'], ['e-k2', 'deleted'], ['e-ref', 'ref']] as const) {
      const e = fail(id);
      expect(e).toBeInstanceOf(BatchError);
      expect(e.code).toBe('bad_request');
      expect(e.extra.issues).toEqual([{ code, path: `entities.${id}` }]);
    }
    expect(LIB_FLAG_REJECT_REASONS).toEqual(['deleted', 'ref']);
    expect(Y.encodeStateVector(d)).toEqual(sv);
  });
});

describe('시스템 컬럼 세트 적용(33 §3-1 — 모델 문서에 복사하지 않음)', () => {
  it('[BH-settings-160] 문서 스냅샷 엔터티로 rules syscolsFor — 유형 칸(ty)의 제외 · 참조 제외 · 겹침은 엔터티가 이김, 문서에는 시스템 컬럼이 없다', () => {
    const d = seedDoc();
    setEntityType(d, 'e-k2', 'external');
    setEntityLib(d, 'e-k1', true);
    const set = { cols: [{ termId: null, term: '등록일시', name: 'REG_DT', type: 'DATE', req: true }, { termId: null, term: '고객번호', name: 'CUST_NO', type: 'VARCHAR(10)', req: false }], excl: ['external'] as const, codeTableRegOnly: true };
    const by = new Map(liveItems(d).entities.map((e) => [e.id, syscolsFor(e, set).map((c) => c.name)]));
    expect(Object.fromEntries(by)).toEqual({ 'e-sup': ['REG_DT'], 'e-k1': ['REG_DT', 'CUST_NO'], 'e-k2': [], 'e-np': ['REG_DT', 'CUST_NO'], 'e-ref': [] });
    expect(JSON.stringify(toSnapshot(d))).not.toContain('REG_DT');
  });
});
