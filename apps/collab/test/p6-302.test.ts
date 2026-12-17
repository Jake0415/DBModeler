// T-P6-302 단위(DB 없이) — F-1195-02 시점 되돌리기 묶음이 옛 값 근거(restoreValues)를 넘긴다.
import { describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import type { AttrSecurity } from '@neodb/domain';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import {
  addEntity, addMemo, addView, attrsOf, batchRequestKey, checkStructure, checkpointDiff, createDoc, defaultPick, deleteMemo, fromSnapshot, itemKeysOfTransaction, liveItems, newIssuesSince,
  parseBatchRequest, setAttr, structureBaseline, toSnapshot, viewsMap, type BatchRequest, type CheckpointRestorePayload,
} from '@neodb/model-doc';
import { defaultBatchKinds } from '../src/batch/kinds/index.js';
import { restoreKind, type RestorePrepared } from '../src/batch/kinds/restore.js';
import { checkpointRestoreKind } from '../src/batch/kinds/checkpoint-restore.js';
import type { BatchCtx } from '../src/batch/types.js';
import { loadConfig } from '../src/config.js';
import { RefReadBusy, RefReadLimit } from '../src/ref-read-limit.js';

const META = { systemCode: 'HR', area: '00000000-0000-4000-8000-000000000001', ver: 1 };
const CTX: BatchCtx = { areaId: META.area, ver: 1, changeBatchId: '11111111-1111-4111-8111-111111111111', at: '2026-12-18T00:00:00.000Z' };
const SEC: AttrSecurity = { kind: 'unique', enc: 'two', basis: '개인정보 보호법 24조', why: '주민번호를 담음' };
const req = (payload: Partial<CheckpointRestorePayload>): BatchRequest => ({
  kind: 'checkpoint_restore', requestKey: `checkpoint_restore:${META.area}:1:abc`, baseSeq: 3,
  expect: { importBatchId: null, importBatchRev: null }, actor: { id: 'u-me', name: '나', sessRev: 1 }, origin: { ip: null, ua: null, requestId: null },
  audit: { act: '작업본 되돌리기', kind: 'work', target: 't', why: '', sysCode: 'HR' },
  payload: { source: { kind: 'checkpoint', seq: 2, cpKind: 'before_import' }, mode: 'pick', keys: [], label: '작업본 되돌리기 전', ...payload },
});

describe('[F-1195] checkpoint_restore — 500자를 넘는 옛 사유가 든 시점으로 되돌리기', () => {
  it('[F-1195] 묶음 검증 옵션의 옛 값 근거로 새 손상 없음 · 그 시점 값이 그대로 돌아온다', () => {
    const d0 = createDoc(META);
    addEntity(d0, { id: 'e-a', name: '갑', phys: 'A', attrs: [{ id: 'a-a', name: 'k', phys: 'K', pk: true }, { id: 'a-r', name: '주민번호', phys: 'RRN' }] });
    const s = toSnapshot(d0);
    const LONG: AttrSecurity = { ...SEC, why: '가'.repeat(600) };
    s.entities[0]!.attrs.find((a) => a.id === 'a-r')!.sec = LONG;
    const d = fromSnapshot(s);
    const cp = toSnapshot(d);
    setAttr(d, 'e-a', 'a-r', { sec: SEC });
    const base = structureBaseline(d);
    const keys = defaultPick(checkpointDiff(cp, d));
    const r = checkpointRestoreKind.build(d, req({ keys }), CTX, { cp });
    expect(r.review).toEqual([]);
    expect(attrsOf(d, 'e-a')!.get('a-r')!.get('sec')).toEqual(LONG);
    expect(newIssuesSince(base, d, r.validate)).toEqual([]);
    // 근거 없이(일반 쓰기와 같은 판정)면 새로 쓴 값으로 검사해 거절된다
    expect(newIssuesSince(base, d, { ...r.validate, restoreValues: undefined }).map((i) => i.path)).toEqual(['entities.e-a.attrs.a-r.sec']);
    void Y;
  });
});

describe('[F-1672] DB 카탈로그 가져오기 취소(restore) — 그 묶음이 만든 가져온 테이블 보기도 지운다', () => {
  const AREA = '00000000-0000-4000-8000-0000000000a1';
  const B = '00000000-0000-4000-8000-0000000000b1';
  const ctxI: BatchCtx = { areaId: AREA, ver: 1, changeBatchId: '00000000-0000-4000-8000-0000000000c1', at: '2026-12-18T00:00:00.000Z' };
  const ctxR: BatchCtx = { ...ctxI, changeBatchId: '00000000-0000-4000-8000-0000000000c2', at: '2026-12-18T01:00:00.000Z' };
  const col = (phys: string, pk = false) => ({ phys, logical: phys, t: 'VARCHAR2', len: '10', scale: null, pk, required: pk, defaultValue: null, desc: null, fkCand: null });
  const table = (phys: string) => ({ phys, logical: `표 ${phys}`, desc: null, logicalAlts: [], descAlts: [], columns: [col('ID', true), col('NM')] });
  const VIEW = '가져온 테이블 (DB 카탈로그 CAT-HR-OP-2)';
  const dbcat = (tables: string[]): BatchRequest => parseBatchRequest({
    kind: 'import_dbcat', requestKey: batchRequestKey('import_dbcat', B, 1), baseSeq: 0, expect: { importBatchId: B, importBatchRev: 1, planSeq: 0 },
    actor: { id: 'mod', name: '모델러', sessRev: 1 }, origin: { ip: null, ua: null, requestId: null },
    audit: { act: 'DB 카탈로그에서 모델로 가져오기', kind: 'work', target: 't', why: 'w', sysCode: 'HR' },
    payload: {
      batchId: B, fileHash: 'h', fileName: 'DB 카탈로그 CAT-HR-OP-2', draft: { tables: tables.map(table) },
      plan: { tables: tables.map((phys) => ({ phys, action: 'add', revive: null })), relations: [] }, otherEntities: {}, reviveEntities: {}, view: { name: VIEW },
    },
  })!;
  const undo = (removeIds: string[]): BatchRequest => parseBatchRequest({
    kind: 'restore', requestKey: batchRequestKey('restore', B, 2), baseSeq: 1, expect: { importBatchId: B, importBatchRev: 2 },
    actor: { id: 'mod', name: '모델러', sessRev: 1 }, origin: { ip: null, ua: null, requestId: null },
    audit: { act: '가져오기 취소', kind: 'work', target: 't', why: 'w', sysCode: 'HR' },
    payload: { changeBatchId: ctxI.changeBatchId, alsoRemove: [], removeIds },
  })!;
  const viewOf = (d: Y.Doc) => viewsMap(d).get([...viewsMap(d).keys()].find((k) => viewsMap(d).get(k)!.get('imp') === B)!)!;
  /** 가져오기 묶음을 문서에 쓰고, 그 묶음이 쓴 항목 키(= DB item_changes — prepare가 읽는 근거)를 함께 돌려준다 */
  function imported(d: Y.Doc, tables: string[]) {
    const keys = new Set<string>();
    const on = (tr: Y.Transaction) => { for (const k of itemKeysOfTransaction(tr)) keys.add(k); };
    d.on('afterTransaction', on);
    const r = defaultBatchKinds().get('import_dbcat')!.build(d, dbcat(tables), ctxI);
    d.off('afterTransaction', on);
    return { r, made: { madeKeys: [...keys] } satisfies RestorePrepared, viewId: viewOf(d).get('id') as string };
  }
  const restore = (d: Y.Doc, removeIds: string[], made?: RestorePrepared) => restoreKind.build(d, undo(removeIds), ctxR, made);
  const allMine = (d: Y.Doc, but: string[] = []) => liveItems(d).entities.filter((e) => !but.includes(e.id)).map((e) => e.id);

  it('[F-1672] 만든 엔터티를 모두 지우면 그 묶음이 만든 보기(imp = 묶음 id)도 같은 grp로 지워 목록에서 사라진다 · 지울 보기는 동료 편집 보호 대상(watch view)', () => {
    const d = createDoc({ systemCode: 'HR', area: AREA, ver: 1 });
    const { r, made, viewId } = imported(d, ['EMP_M', 'DEPT_M']);
    expect(made.madeKeys).toContain(viewId);
    expect(liveItems(d).views.map((v) => v.name)).toContain(VIEW);
    const ents = liveItems(d).entities.map((e) => e.id);
    const u = restore(d, r.createdIds.filter((id) => ents.includes(id)), made);
    expect(u.review).toEqual([]);
    expect(u.watch.get(viewId)).toBe('view');
    expect(u.whyOf!(viewId)).toBe('changed');
    expect(liveItems(d).entities).toEqual([]);
    expect(liveItems(d).views.map((v) => v.name)).not.toContain(VIEW);
    expect(viewOf(d).get('del')).toEqual({ at: ctxR.at, by: 'mod', grp: ctxR.changeBatchId });
    expect(checkStructure(d)).toEqual([]);
  });

  it('[F-1672] 보기에 살아 있는 엔터티가 남으면(일부만 취소 · 사용자가 다른 엔터티를 놓음) 보기는 그대로 · watch에 없음', () => {
    const d = createDoc({ systemCode: 'HR', area: AREA, ver: 1 });
    const { made, viewId } = imported(d, ['EMP_M', 'DEPT_M']);
    const emp = liveItems(d).entities.find((e) => e.phys === 'EMP_M')!.id;
    expect(restore(d, [emp], made).watch.has(viewId)).toBe(false);
    expect(liveItems(d).views.map((v) => v.name)).toContain(VIEW);
    // 사용자가 기존 엔터티를 그 보기에 놓았으면 가져온 엔터티를 모두 지워도 남긴다
    const d2 = createDoc({ systemCode: 'HR', area: AREA, ver: 1 });
    addEntity(d2, { id: 'e-old', name: '기존', phys: 'OLD_M' });
    const i2 = imported(d2, ['EMP_M']);
    (viewOf(d2).get('pos') as Y.Map<unknown>).set('e-old', { x: 1, y: 2 });
    expect(restore(d2, allMine(d2, ['e-old']), i2.made).watch.has(i2.viewId)).toBe(false);
    expect(liveItems(d2).views.map((v) => v.name)).toContain(VIEW);
    expect(viewOf(d2).get('del')).toBeUndefined();
  });

  it('[TP6302-02] 살아 있는 메모가 있는 보기는 엔터티가 모두 지워져도 남긴다(메모에 닿을 수 있게) · 지운 메모만 있으면 지운다', () => {
    const d = createDoc({ systemCode: 'HR', area: AREA, ver: 1 });
    const { made, viewId } = imported(d, ['EMP_M']);
    const memo = addMemo(d, { text: '가져온 표 확인할 것', view: viewId, x: 5, y: 5, by: 'u2' });
    const u = restore(d, allMine(d), made);
    expect(liveItems(d).entities).toEqual([]);
    expect(u.watch.has(viewId)).toBe(false);
    expect(viewOf(d).get('del')).toBeUndefined();
    expect(liveItems(d).memos.map((m) => m.id)).toEqual([memo]);
    // 메모를 지운 문서(다른 보기의 살아 있는 메모는 상관없다)
    const d2 = createDoc({ systemCode: 'HR', area: AREA, ver: 1 });
    const i2 = imported(d2, ['EMP_M']);
    const m2 = addMemo(d2, { text: '지울 메모', view: i2.viewId });
    deleteMemo(d2, m2, 'u2');
    const other = addView(d2, { name: '다른 보기' });
    addMemo(d2, { text: '다른 보기 메모', view: other });
    expect(restore(d2, allMine(d2), i2.made).watch.get(i2.viewId)).toBe('view');
    expect(viewOf(d2).get('del')).toMatchObject({ grp: ctxR.changeBatchId });
  });

  it('[TP6302-02] 그 묶음이 실제로 만든 보기만 — imp 표지만 같은 다른 보기 · 근거(prepare) 없음 · 이미 지운 보기는 건드리지 않는다', () => {
    const d = createDoc({ systemCode: 'HR', area: AREA, ver: 1 });
    const { made, viewId } = imported(d, ['EMP_M']);
    const copy = addView(d, { name: '복제한 보기', imp: B, pos: [] }); // 같은 imp 표지, 그 묶음이 만든 것은 아님
    const u = restore(d, allMine(d), made);
    expect([...u.watch].filter(([, k]) => k === 'view')).toEqual([[viewId, 'view']]);
    expect(viewsMap(d).get(copy)!.get('del')).toBeUndefined();
    expect(viewOf(d).get('del')).toBeDefined();
    // 근거 없이(prepare를 거치지 않음) 부르면 보기를 지우지 않는다(안전한 쪽)
    const d2 = createDoc({ systemCode: 'HR', area: AREA, ver: 1 });
    const i2 = imported(d2, ['EMP_M']);
    expect([...restore(d2, allMine(d2)).watch.values()]).not.toContain('view');
    expect(viewOf(d2).get('del')).toBeUndefined();
    // 가져오기 묶음 id가 없는 요청 · 이미 지운 보기
    const d3 = createDoc({ systemCode: 'HR', area: AREA, ver: 1 });
    const i3 = imported(d3, ['EMP_M']);
    const noImp: BatchRequest = { ...undo(allMine(d3)), expect: { importBatchId: null, importBatchRev: null } };
    expect([...restoreKind.build(d3, noImp, ctxR, i3.made).watch.values()]).not.toContain('view');
    expect(viewOf(d3).get('del')).toBeUndefined();
    const d4 = createDoc({ systemCode: 'HR', area: AREA, ver: 1 });
    const i4 = imported(d4, ['EMP_M']);
    viewOf(d4).set('del', { at: ctxI.at, by: 'u2', grp: 'g-old' });
    expect(restore(d4, allMine(d4), i4.made).watch.has(i4.viewId)).toBe(false);
    expect(viewOf(d4).get('del')).toEqual({ at: ctxI.at, by: 'u2', grp: 'g-old' });
    void i2;
  });

  it('[TP6302-02] prepare — 취소할 묶음의 순번 구간 · batch_id로 그 묶음이 쓴 항목 키를 읽는다', async () => {
    const seen: string[] = [];
    const q = { execute: vi.fn(async (s: SQL) => { seen.push(new PgDialect().sqlToQuery(s).sql); return { rows: [{ k: 'v-1' }, { k: 'e-1' }] }; }) };
    expect(await restoreKind.prepare!(q as never, undo([]), { areaId: AREA, ver: 1 })).toEqual({ madeKeys: ['v-1', 'e-1'] });
    expect(new PgDialect().sqlToQuery(q.execute.mock.calls[0]![0]).params).toEqual([ctxI.changeBatchId]);
    expect(seen[0]).toMatch(/ic\.batch_id = cb\.id/);
    expect(seen[0]).toMatch(/ic\.seq >= cb\.seq_from/);
  });
});

describe('[F-1143] 참조 사본 갱신의 원본 읽기 — 프로세스 전체 동시 수 상한', () => {
  const tick = () => new Promise<void>((r) => setTimeout(r, 0));

  it('[F-1143] 동시 요청 20개 — 한때 실행 중인 읽기가 상한(3)을 넘지 않고 모두 끝난다(넘친 것은 차례로 대기)', async () => {
    const lim = new RefReadLimit({ max: 3, waitMs: 5_000, queueMax: 100 });
    let now = 0, peak = 0;
    const opens: Array<() => void> = [];
    const jobs = Array.from({ length: 20 }, (_, i) => lim.run(async () => {
      now++; peak = Math.max(peak, now);
      await new Promise<void>((r) => opens.push(r));
      now--;
      return i;
    }));
    for (let k = 0; k < 40 && (opens.length > 0 || lim.waiting > 0 || lim.running > 0); k++) {
      await tick();
      expect(lim.running).toBeLessThanOrEqual(3);
      opens.splice(0).forEach((f) => f());
    }
    expect(await Promise.all(jobs)).toEqual(Array.from({ length: 20 }, (_, i) => i));
    expect(peak).toBe(3);
    expect([lim.running, lim.waiting]).toEqual([0, 0]);
  });

  it('[F-1143] 대기열이 차면 바로, 대기가 기한을 넘으면 그때 재시도 가능한 거절(RefReadBusy) — 실행 중 수는 그대로', async () => {
    vi.useFakeTimers();
    try {
      const lim = new RefReadLimit({ max: 1, waitMs: 1_000, queueMax: 1 });
      let open!: () => void;
      const first = lim.run(() => new Promise<string>((r) => { open = () => r('a'); }));
      const second = lim.run(async () => 'b');
      await expect(lim.run(async () => 'c')).rejects.toBeInstanceOf(RefReadBusy); // 대기열 1 가득
      const late = expect(second).rejects.toBeInstanceOf(RefReadBusy);
      await vi.advanceTimersByTimeAsync(1_000);
      await late;
      expect([lim.running, lim.waiting]).toEqual([1, 0]);
      open();
      expect(await first).toBe('a');
      expect(await lim.run(async () => 'd')).toBe('d'); // 자리가 돌아온다
      expect(lim.running).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('[F-1143] 읽기가 던져도 자리를 돌려준다', async () => {
    const lim = new RefReadLimit({ max: 1, waitMs: 1_000, queueMax: 10 });
    await expect(lim.run(async () => { throw new Error('db'); })).rejects.toThrow('db');
    expect(await lim.run(async () => 1)).toBe(1);
    expect(lim.running).toBe(0);
  });

  it('[F-1143] 설정 — 기본 동시 2 · 대기 5초 · 대기열 100, 환경 변수로 조정, 0 · 풀(8) 초과는 멈춘다', () => {
    const c = loadConfig({ DATABASE_URL: 'postgres://a@b/c' });
    expect([c.refReadMax, c.refReadWaitMs, c.refReadQueueMax]).toEqual([2, 5_000, 100]);
    const d = loadConfig({ DATABASE_URL: 'postgres://a@b/c', COLLAB_REF_READ_MAX: '4', COLLAB_REF_READ_WAIT_MS: '200', COLLAB_REF_READ_QUEUE_MAX: '0' });
    expect([d.refReadMax, d.refReadWaitMs, d.refReadQueueMax]).toEqual([4, 200, 0]);
    expect(() => loadConfig({ DATABASE_URL: 'x', COLLAB_REF_READ_MAX: '0' })).toThrow(/COLLAB_REF_READ_MAX/);
    expect(() => loadConfig({ DATABASE_URL: 'x', COLLAB_REF_READ_MAX: '9' })).toThrow(/COLLAB_REF_READ_MAX/);
  });
});
