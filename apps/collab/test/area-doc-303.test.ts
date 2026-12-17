// T-P6-303 collab 단위 — 영역 옮기기 · 복제 작업본 묶음(area_retype · area_clone · area_revert) 처리기 · 재응답 · 실행자 판정(area.manage) · 문서 전체 막기 경로.
import { describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { AREA_HOLD_TTL_MS, addEntity, attrsOf, createDoc, docName, parseBatchRequest, readEntityById, type BatchRequest } from '@neodb/model-doc';
import { judgeBatchActor } from '../src/batch/tx.js';
import { areaCloneKind, areaDocFingerprint, areaHoldKey, areaRetypeKind, areaRevertKind, judgeAreaActorDb, replayAreaDoc } from '../src/batch/kinds/area-doc.js';
import { areaHoldRoute, runAreaHold } from '../src/batch/area-hold.js';
import { defaultBatchKinds } from '../src/batch/kinds/index.js';
import { BatchError } from '../src/batch/types.js';
import { MoveHolds } from '../src/move-hold.js';
import type { UserRow } from '../src/auth/session.js';

const A = '00000000-0000-4000-8000-0000000000a1';
const B = '00000000-0000-4000-8000-0000000000b1';
const B2 = '00000000-0000-4000-8000-0000000000b2';
const N = '00000000-0000-4000-8000-0000000000c1';
const ctx = { areaId: A, ver: 1, changeBatchId: '00000000-0000-4000-8000-0000000000cb', at: '2026-12-17T00:00:00Z' };

function doc(): Y.Doc {
  const d = createDoc({ systemCode: 'HR', area: A, ver: 1 });
  addEntity(d, { id: 'e1', name: '주문', attrs: [{ id: 'a1', name: '번호', type: 'VARCHAR2', len: 20 }] });
  addEntity(d, { id: 'r1', name: '고객', ref: { area: B, id: 'x1', ver: 2 } });
  return d;
}
const req = (kind: string, requestKey: string, payload: unknown, actor = 'adm'): BatchRequest => parseBatchRequest({
  kind, requestKey, baseSeq: 0, expect: { importBatchId: null, importBatchRev: null }, actor: { id: actor, name: '관리자', sessRev: 1 },
  origin: { ip: null, ua: null, requestId: null }, audit: { act: '업무 영역 옮기기', kind: 'admin', target: A, why: '', sysCode: 'HR' }, payload,
}) as BatchRequest;
const retypeP = { retype: [{ entityId: 'e1', attrId: 'a1', type: 'VARCHAR', len: 20, scale: null }], relink: [{ from: B, to: B2, toName: '고객' }] };
const user = (o: Partial<UserRow> = {}): UserRow => ({ id: 'adm', name: '관리자', sessRev: 1, status: 'active', kind: 'in', until: null, viewScope: null, pwTemp: false, roles: ['admin'], systems: [], ...o });

describe('T-P6-303 등록 · 실행자 판정', () => {
  it('기본 등록표에 세 종류 — 옮기기 · 복제는 area.manage로 재검사, 되돌림은 시스템 복구', () => {
    const k = defaultBatchKinds();
    expect(k.get('area_retype')).toBe(areaRetypeKind);
    expect(k.get('area_clone')).toBe(areaCloneKind);
    expect(k.get('area_revert')).toBe(areaRevertKind);
    expect([areaRetypeKind.actorPerm, areaCloneKind.actorPerm, areaRevertKind.systemRecovery]).toEqual(['area.manage', 'area.manage', true]);
    for (const h of [areaRetypeKind, areaCloneKind, areaRevertKind]) expect([h.batchKind, h.checkpointKind, h.recordRequestKey]).toEqual(['bulk', 'before_bulk', true]);
  });
  it.each([
    ['admin', user(), null],
    ['modeler는 area.manage 없음', user({ roles: ['modeler'], systems: ['HR'] }), 'forbidden'],
    ['세션 rev 다름', user({ sessRev: 2 }), 'revoked'],
  ] as const)('[RBAC area.manage] %s → %s', (_n, u, want) => {
    expect(judgeBatchActor(u, 1, 'HR', '2026-12-17', 'area.manage')).toBe(want);
  });
});

describe('T-P6-303 build', () => {
  it('area_retype — 타입 · 참조를 한 갱신으로, 결과 수 · 변경 전 값 · 지문을 감사 after에, 커밋 뒤 막기 풂', () => {
    const d = doc();
    const r = req('area_retype', `area_move:${A}:3`, retypeP);
    const b = areaRetypeKind.build(d, r, ctx);
    expect(b.areaDoc).toEqual({ converted: 1, relinked: 1, dropped: 0 });
    expect(b.applied).toBe(2);
    expect(b.auditAfter).toMatchObject({ areaDoc: b.areaDoc, fp: areaDocFingerprint(r), undo: { attrs: [{ entityId: 'e1', attrId: 'a1', type: 'VARCHAR2', len: 20, scale: null }] } });
    expect(b.validate?.refRepoint).toEqual([{ from: { area: B, id: 'x1' }, to: { area: B2, id: 'x1' } }]);
    expect(b.moveHold).toEqual({ key: areaHoldKey(r.requestKey), release: true });
    expect(attrsOf(d, 'e1')!.get('a1')!.get('type')).toBe('VARCHAR');
  });

  it('area_clone — 원본 문서(extraDocs)를 빈 대상에 복사, 비어 있지 않으면 422 rejected not_empty, 원본이 없으면 404', () => {
    const p = { from: { areaId: A, ver: 1 }, retype: [], relink: [], dropRefsTo: [B] };
    const r = req('area_clone', `area_clone:${A}:k1`, p);
    expect(areaCloneKind.extraDocs!(r)).toEqual([{ areaId: A, ver: 1 }]);
    const t = createDoc({ systemCode: 'FIN', area: N, ver: 1 });
    const b = areaCloneKind.build(t, r, { ...ctx, areaId: N }, { docs: new Map([[docName(A, 1), doc()]]) });
    expect(b.areaDoc).toEqual({ converted: 0, relinked: 0, dropped: 1 });
    expect(readEntityById(t, 'e1')?.name).toBe('주문');
    const err = (() => { try { areaCloneKind.build(t, r, ctx, { docs: new Map([[docName(A, 1), doc()]]) }); } catch (e) { return e as BatchError; } return null; })();
    expect([err?.code, err?.extra.issues]).toEqual(['rejected', [{ code: 'not_empty', path: 'doc' }]]);
    expect(() => areaCloneKind.build(createDoc({ systemCode: 'FIN', area: N, ver: 1 }), r, ctx, { docs: new Map() })).toThrow(BatchError);
  });

  it('area_revert — undo면 변경 전 값 복원(refRevert), clear면 비우기, none이면 그대로 — 모두 원래 묶음 막기를 푼다', () => {
    const d = doc();
    const of = `area_move:${A}:3`;
    const fwd = areaRetypeKind.build(d, req('area_retype', of, retypeP), ctx);
    const rv = req('area_revert', `area_revert:${of}`, { of });
    const b = areaRevertKind.build(d, rv, ctx, { base: { undo: fwd.auditAfter!.undo } });
    expect(b.areaDoc).toEqual({ converted: 2, relinked: 0, dropped: 0 });
    expect(b.validate?.refRevert).toEqual([{ id: 'r1', ref: { area: B, id: 'x1', ver: 2 } }]);
    expect(b.moveHold).toEqual({ key: areaHoldKey(of), release: true });
    expect(readEntityById(d, 'r1')!.ref).toEqual({ area: B, id: 'x1', ver: 2 });
    expect(attrsOf(d, 'e1')!.get('a1')!.get('type')).toBe('VARCHAR2');
    const c = doc();
    expect(areaRevertKind.build(c, req('area_revert', `area_revert:area_clone:${A}:k`, { of: `area_clone:${A}:k` }), ctx, { base: { clear: true } }).areaDoc!.converted).toBe(2);
    expect(areaRevertKind.build(doc(), rv, ctx, { base: { none: true } }).auditAfter).toMatchObject({ of, none: true });
  });
});

describe('T-P6-303 area_revert prepare — 근거는 원래 묶음(DB)', () => {
  const fake = (rows: unknown[][]) => ({ execute: async () => ({ rows: rows.shift() ?? [] }) }) as never;
  const of = `area_move:${A}:3`;
  const rv = req('area_revert', `area_revert:${of}`, { of });
  it('원래 묶음 없음 → none · 같은 문서면 감사 after.undo · 다른 문서면 409 stale · 복제면 clear', async () => {
    expect(await areaRevertKind.prepareTx!(fake([[]]), rv, { areaId: A, ver: 1 })).toEqual({ none: true });
    const undo = { attrs: [], refs: [] };
    expect(await areaRevertKind.prepareTx!(fake([[{ id: 'cb', area_id: A, ver: 1, seq_to: '4' }], [{ later: false }], [{ undo }]]), rv, { areaId: A, ver: 1 })).toEqual({ undo });
    await expect(areaRevertKind.prepareTx!(fake([[{ id: 'cb', area_id: N, ver: 1 }]]), rv, { areaId: A, ver: 1 })).rejects.toMatchObject({ code: 'stale' });
    const cof = `area_clone:${A}:k`;
    expect(await areaRevertKind.prepareTx!(fake([[{ id: 'cb', area_id: N, ver: 1 }]]), req('area_revert', `area_revert:${cof}`, { of: cof }), { areaId: N, ver: 1 })).toEqual({ clear: true });
  });
  it('[TP6303-01] 원래 묶음 뒤에 저장된 편집(순번)이 있으면 되돌리지 않는다 — 409 stale(changed_after) · 옮기기 · 복제 모두', async () => {
    const cb = { id: 'cb', area_id: A, ver: 1, seq_to: '4' };
    await expect(areaRevertKind.prepareTx!(fake([[cb], [{ later: true }]]), rv, { areaId: A, ver: 1 })).rejects.toMatchObject({ code: 'stale', message: expect.stringContaining('changed_after') });
    const cof = `area_clone:${A}:k`;
    await expect(areaRevertKind.prepareTx!(fake([[{ ...cb, area_id: N }], [{ later: true }]]), req('area_revert', `area_revert:${cof}`, { of: cof }), { areaId: N, ver: 1 }))
      .rejects.toMatchObject({ code: 'stale' });
    // 뒤 편집 없음 → 그대로 되돌림
    expect(await areaRevertKind.prepareTx!(fake([[cb], [{ later: false }], [{ undo: { attrs: [], refs: [] } }]]), rv, { areaId: A, ver: 1 })).toEqual({ undo: { attrs: [], refs: [] } });
  });
});

describe('[TP6303-02] 되돌림 표시(tombstone) — 되돌림이 먼저 커밋된 키의 원래 묶음은 늦게 와도 적용하지 않는다', () => {
  const calls: string[] = [];
  const fake = (rows: unknown[][]) => ({ execute: async (q: { queryChunks?: unknown[] }) => { calls.push(JSON.stringify(q.queryChunks ?? '')); return { rows: rows.shift() ?? [] }; } }) as never;
  const r = req('area_retype', `area_move:${A}:3`, retypeP);
  it('첫 묶음 없음 + area_revert:<키> 묶음 있음 → 409 stale(reverted), 없으면 null(처음 적용)', async () => {
    await expect(replayAreaDoc(fake([[], [{ x: 1 }]]), r, { areaId: A, ver: 1 }, async () => null)).rejects.toMatchObject({ code: 'stale', message: expect.stringContaining('reverted') });
    expect(await replayAreaDoc(fake([[], []]), r, { areaId: A, ver: 1 }, async () => null)).toBeNull();
  });
  it('(TP6303-RR1-02) 첫 묶음 있음 + 되돌림 묶음도 있음 → 원래 성공을 재응답하지 않고 409 stale(reverted) — 실행자 판정보다 먼저', async () => {
    const judge = vi.fn(async () => null);
    await expect(replayAreaDoc(fake([[{ id: 'cb-1', area_id: A, ver: 1, by: 'adm', tomb: true }]]), r, { areaId: A, ver: 1 }, judge)).rejects.toMatchObject({ code: 'stale', message: expect.stringContaining('reverted') });
    expect(judge).not.toHaveBeenCalled();
  });
});

describe('T-P6-303 재응답 — 같은 키 = 첫 결과, 다른 본문 · 문서 · 실행자 = 409, 권한 잃으면 403', () => {
  const fake = (rows: unknown[][]) => ({ execute: async () => ({ rows: rows.shift() ?? [] }) }) as never;
  const r = req('area_retype', `area_move:${A}:3`, retypeP);
  const first = { id: ctx.changeBatchId, area_id: A, ver: 1, by: 'adm' };
  const cb = { id: ctx.changeBatchId, seq_from: '4', seq_to: '4', created_ids: [], linked_rel_ids: [] };
  const audit = { fp: areaDocFingerprint(r), area_doc: { converted: 1, relinked: 1, dropped: 0 } };
  const at = { areaId: A, ver: 1 };
  const pass = async () => null;
  it('첫 결과 + areaDoc', async () => {
    expect(await replayAreaDoc(fake([[first], [audit], [cb]]), r, at, pass)).toMatchObject({ replayed: true, seqFrom: 4, areaDoc: audit.area_doc });
    expect(await replayAreaDoc(fake([[]]), r, at, pass)).toBeNull();
  });
  it('다른 본문(지문) · 다른 문서 · 다른 실행자 → stale, 권한 잃음 → revoked', async () => {
    const other = req('area_retype', r.requestKey, { ...retypeP, relink: [] });
    await expect(replayAreaDoc(fake([[first], [audit], [cb]]), other, at, pass)).rejects.toMatchObject({ code: 'stale' });
    await expect(replayAreaDoc(fake([[first], [audit], [cb]]), r, { areaId: A, ver: 2 }, pass)).rejects.toMatchObject({ code: 'stale' });
    await expect(replayAreaDoc(fake([[first], [audit], [cb]]), req('area_retype', r.requestKey, retypeP, 'adm2'), at, pass)).rejects.toMatchObject({ code: 'stale' });
    await expect(replayAreaDoc(fake([[first], [audit], [cb]]), r, at, async () => 'revoked')).rejects.toMatchObject({ code: 'revoked' });
  });
  it('되돌림 재응답은 실행자를 보지 않는다(시스템 복구)', async () => {
    const of = r.requestKey;
    const rv = req('area_revert', `area_revert:${of}`, { of }, 'other');
    const deny = async () => 'forbidden' as const;
    expect(await replayAreaDoc(fake([[first], [{ fp: areaDocFingerprint(rv), area_doc: null }], [cb]]), rv, at, deny)).toMatchObject({ replayed: true });
  });
});

describe('T-P6-303 문서 전체 막기(area-hold · MoveHolds keys *)', () => {
  it('on → 그 문서의 모든 쓰기 막음(moving 알림), off → 풂 · 형식 틀리면 400 · 막기 없으면 503', () => {
    const moveHolds = new MoveHolds(60_000);
    const sent: unknown[] = [];
    const ctls = new Map([[docName(A, 1), { dead: false, broadcast: (m: unknown) => sent.push(m) }]]) as never;
    const key = `area_move:${A}:3`;
    expect(runAreaHold({ ctls, moveHolds }, { key, on: true, docs: [{ areaId: A, ver: 1 }] })).toEqual({ status: 200, body: { held: 1 } });
    expect(moveHolds.blocked(docName(A, 1), ['아무거나'])).toBe(areaHoldKey(key));
    expect(moveHolds.blocked(docName(A, 1), [])).toBeNull();
    expect(moveHolds.blocked(docName(N, 1), ['e1'])).toBeNull();
    expect(sent).toEqual([{ t: 'moving', entity: '*', on: true, moveKey: areaHoldKey(key) }]);
    expect(runAreaHold({ ctls, moveHolds }, { key, on: false, docs: [] }).status).toBe(200);
    expect(moveHolds.blocked(docName(A, 1), ['e1'])).toBeNull();
    expect(runAreaHold({ ctls, moveHolds }, { key: 'bulk:x', on: true, docs: [] }).status).toBe(400);
    expect(runAreaHold({ ctls, moveHolds }, { key, on: true, docs: [{ areaId: A, ver: 1, x: 1 }] }).status).toBe(400);
    expect(runAreaHold({ ctls }, { key, on: true, docs: [] }).status).toBe(503);
  });
  it('[TP6303-05] 영역 막기 기한 = AREA_HOLD_TTL_MS(이동 막기 기한보다 김) — api 복구(120초) 전에 풀리지 않는다, 같은 키로 다시 걸면 기한 새로', () => {
    let t = 0;
    const moveHolds = new MoveHolds(60_000, () => t);
    const ctls = new Map() as never;
    const key = `area_move:${A}:3`;
    runAreaHold({ ctls, moveHolds }, { key, on: true, docs: [{ areaId: A, ver: 1 }] });
    t = 130_000;
    expect(moveHolds.blocked(docName(A, 1), ['e1'])).toBe(areaHoldKey(key));
    runAreaHold({ ctls, moveHolds }, { key, on: true, docs: [{ areaId: A, ver: 1 }] }); // 복구가 다시 건다
    t = 130_000 + AREA_HOLD_TTL_MS - 1;
    expect(moveHolds.blocked(docName(A, 1), ['e1'])).toBe(areaHoldKey(key));
    t = 130_000 + AREA_HOLD_TTL_MS;
    expect(moveHolds.blocked(docName(A, 1), ['e1'])).toBeNull();
  });
  it('경로 — {prefix}/area-docs/holds만 맞고, handle이 runAreaHold와 같은 답', async () => {
    const route = areaHoldRoute({ ctls: new Map() as never, moveHolds: new MoveHolds(1000) });
    expect(route.match('/internal/v1/area-docs/holds')).toEqual({});
    expect(route.match('/internal/v1/area-docs/holdsx')).toBeNull();
    expect(await route.handle({ params: {}, body: { key: `area_clone:${A}:k`, on: true, docs: [{ areaId: N, ver: 1 }] }, requestId: null })).toEqual({ status: 200, body: { held: 1 } });
  });
  it('실행자 판정(DB) — 사용자 행으로 area.manage 판정, 없으면 revoked', async () => {
    const q = (rows: unknown[]) => ({ execute: async () => ({ rows }) }) as never;
    const row = { id: 'adm', name: '관리자', sess_rev: 1, status: 'active', kind: 'in', until: null, view_scope: null, pw_temp: false, roles: ['admin'], systems: [] };
    expect(await judgeAreaActorDb(q([]), { id: 'adm', name: '', sessRev: 1 })).toBe('revoked');
    expect(await judgeAreaActorDb(q([row]), { id: 'adm', name: '', sessRev: 1 })).toBeNull();
    expect(await judgeAreaActorDb(q([{ ...row, roles: ['modeler'], systems: ['HR'] }]), { id: 'adm', name: '', sessRev: 1 })).toBe('forbidden');
  });
});
