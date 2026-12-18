/**
 * T-P2-406r2 — 실제 작업본 기록 포트(406kb API 어댑터) 단위 시험.
 * 생성 클라이언트(api.call)를 가짜로 바꿔 응답 → CheckpointMeta · Checkpoint 변환, 403 · 404 · 409 처리, 멱등 키(F-318)를 확인한다.
 */
import { describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { TYPE_CONFLICT_MSG } from '@neodb/domain';
import type { ApiClient, ApiResult } from '@neodb/api-client';
import { deleteEntity, fromSnapshot, liveItems } from '@neodb/model-doc';
import { apiCheckpointPort, CP_MSG, readErrorText, restoreErrorOf } from '../src/pages/model/history/apiCheckpointPort';
import { carryPick, CheckpointError, GONE_USER, historyCompare, NOTHING_RESTORED, type Checkpoint } from '../src/pages/model/history/checkpointPort';
import * as checkpointPortModule from '../src/pages/model/history/checkpointPort';
import { sampleSnapshot } from './modelFixtures';

type Call = { id: string; args: Record<string, unknown> };
const ok = <T,>(data: T): ApiResult<T> => ({ ok: true, status: 200, data, etag: null });
const fail = (status: number, code: string, detail?: unknown): ApiResult<never> => ({ ok: false, status, error: { code, message: `서버 ${code}`, ...(detail ? { detail } : {}) } as never });

/** 응답 표(operationId → 응답 또는 응답 함수)로 api.call을 흉내낸다 */
function fakeApi(table: Record<string, ApiResult<unknown> | ((args: Record<string, unknown>, n: number) => ApiResult<unknown>)>) {
  const calls: Call[] = [];
  const api = {
    call: vi.fn(async (id: string, args: Record<string, unknown>) => {
      calls.push({ id, args });
      const r = table[id];
      if (!r) throw new Error(`예상하지 못한 호출 ${id}`);
      return typeof r === 'function' ? r(args, calls.filter((c) => c.id === id).length) : r;
    }),
  } as unknown as ApiClient;
  return { api, calls };
}

const stats = { entities: 3, attrs: 5, relations: 1 };
const item = (seq: number, kind: string, label: string | null = null) => ({ id: `${seq}-${kind}`, seq, kind, label, at: '2026-12-08T01:00:00.000Z', by: 'u1', byName: '김모델', stats });

describe('실제 작업본 기록 포트 — 목록 · 조회 변환', () => {
  it('[BH-model-519][W-4] 목록 = 페이지를 끝까지 · 이름이 없으면 종류 이름 · 끝에 ‘v<n> 확정본’(첫 페이지 confirmed) · 수 없는 시점은 n=null', async () => {
    const { api, calls } = fakeApi({
      modelCheckpointsList: (args, n) =>
        n === 1
          ? ok({ items: [item(9, 'before_import', '엑셀 가져오기 직전'), item(7, 'daily_first')], nextCursor: 'c2', confirmed: { id: 'confirmed', at: '2026-12-01T00:00:00.000Z', baseVer: 2, stats: null }, versionState: 'edit' })
          : ok({ items: [{ ...item(3, 'before_restore'), stats: null, by: null, byName: null }], nextCursor: null, confirmed: null, versionState: 'edit' }),
    });
    const L = await apiCheckpointPort(api).list('a1', 3);
    expect(calls.map((c) => c.args)).toEqual([
      { path: { areaId: 'a1', ver: 3 }, query: { limit: 100 } },
      { path: { areaId: 'a1', ver: 3 }, query: { limit: 100, cursor: 'c2' } },
    ]);
    expect(L.map((c) => [c.id, c.kindLabel, c.label])).toEqual([
      ['9-before_import', '가져오기 직전', '엑셀 가져오기 직전'],
      ['7-daily_first', '하루 첫 저장', '하루 첫 저장'],
      ['3-before_restore', '되돌리기 직전', '되돌리기 직전'],
      ['confirmed', 'v2 확정본', 'v2 확정본 — 마지막 확정본으로'],
    ]);
    expect(L[0]!.n).toEqual({ E: 3, A: 5, R: 1 });
    expect(L[2]!.n).toBeNull();
    expect(L[2]!.byName).toBeNull();
    expect(L[3]!.kind).toBe('confirmed');
  });

  it('[BH-model-519] 확정본이 없으면 끝 행 없음 · 403은 목업 문구로 CheckpointError', async () => {
    const empty = fakeApi({ modelCheckpointsList: ok({ items: [], nextCursor: null, confirmed: null, versionState: 'edit' }) });
    expect(await apiCheckpointPort(empty.api).list('a1', 3)).toEqual([]);
    const denied = fakeApi({ modelCheckpointsList: fail(403, 'FORBIDDEN_SCOPE') });
    const e = await apiCheckpointPort(denied.api).list('a1', 3).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(CheckpointError);
    expect((e as CheckpointError).message).toBe(CP_MSG.noView);
    expect((e as CheckpointError).status).toBe(403);
  });

  it('[BH-model-520] 조회 = 시점 문서 + baseSeq(changes.toSeq) + 항목별 변경자 · 확정본은 그 이름', async () => {
    const snap = sampleSnapshot();
    const { api, calls } = fakeApi({
      modelCheckpointGet: (args) =>
        (args.path as { cpId: string }).cpId === 'confirmed'
          ? ok({ id: 'confirmed', kind: 'confirmed', label: 'v2 확정본', at: '2026-12-01T00:00:00.000Z', by: null, byName: null, schemaVer: 1, seq: null, snapshot: snap, stats: null })
          : ok({ id: '9-before_import', kind: 'before_import', label: null, at: '2026-12-08T01:00:00.000Z', by: 'u1', byName: '김모델', schemaVer: 1, seq: 9, snapshot: snap, stats }),
      modelCheckpointChanges: ok({ fromSeq: 9, toSeq: 42, items: [{ itemKey: 'e-cust', lastAt: '2026-12-08T02:00:00.000Z', lastSeq: 40, users: [{ id: 'u2', name: '박동료' }, { id: 'u3', name: null }] }] }),
    });
    const port = apiCheckpointPort(api);
    const cp = (await port.get('a1', 3, '9-before_import'))!;
    expect(calls.map((c) => [c.id, c.args.path])).toEqual([
      ['modelCheckpointGet', { areaId: 'a1', ver: 3, cpId: '9-before_import' }],
      ['modelCheckpointChanges', { areaId: 'a1', ver: 3, cpId: '9-before_import' }],
    ]);
    expect(cp.label).toBe('가져오기 직전');
    expect(cp.kindLabel).toBe('가져오기 직전');
    expect(cp.baseSeq).toBe(42);
    expect(cp.n).toEqual({ E: 3, A: 5, R: 1 });
    expect(cp.doc.entities.map((e) => e.id)).toEqual(snap.entities.map((e) => e.id));
    expect([...cp.changes.get('e-cust')!]).toEqual([{ id: 'u2', name: '박동료' }, { id: 'u3', name: null }]);
    const base = (await port.get('a1', 3, 'confirmed'))!;
    expect([base.kind, base.kindLabel, base.label, base.n]).toEqual(['confirmed', 'v2 확정본', 'v2 확정본', null]);
  });

  it('[TP2406r2-03][BH-model-520] 확정본 원시 본문(정규화 제출본 — 참조 엔터티는 { id, ref }만 · attrs 없음)을 서버와 같은 규칙으로 정규화한 뒤 비교한다', async () => {
    const snap = sampleSnapshot();
    // @neodb/rules submissionOf 꼴: schemaVer · meta · imp 없음, 참조 사본은 { id, ref }만
    const body = {
      entities: [...snap.entities.map(({ imp: _i, ...e }) => e), { id: 'e-ref', ref: { area: 'a9', id: 'e-x', ver: 1 } }],
      relations: snap.relations.map(({ imp: _i, ...r }) => r),
      views: snap.views.map(({ imp: _i, ...v }) => v),
      memos: snap.memos.map(({ imp: _i, ...m }) => m),
    };
    const { api } = fakeApi({
      modelCheckpointGet: ok({ id: 'confirmed', kind: 'confirmed', label: 'v2 확정본', at: '2026-12-01T00:00:00.000Z', by: null, byName: null, schemaVer: 1, seq: null, snapshot: body, stats: null }),
      modelCheckpointChanges: ok({ fromSeq: 0, toSeq: 5, items: [] }),
    });
    const cp = (await apiCheckpointPort(api).get('a1', 3, 'confirmed'))!;
    const ref = cp.doc.entities.find((e) => e.id === 'e-ref')!;
    expect(ref.attrs).toEqual([]);
    expect(ref.ref).toEqual({ area: 'a9', id: 'e-x', ver: 1 });
    const doc = fromSnapshot(sampleSnapshot());
    const h = historyCompare(cp, doc, 'u1'); // 던지지 않는다(e.attrs 순회)
    expect(h.rows.map((r) => [r.key, r.op])).toContainEqual(['E:e-ref', 'add']);
  });

  it('[BH-model-520] 조회 404(시점 · 변경자 어느 쪽이든) = null · 403 · 모양이 틀린 본문 = CheckpointError', async () => {
    const snap = sampleSnapshot();
    const detail = ok({ id: '1-manual', kind: 'manual', label: 'x', at: '2026-12-08T01:00:00.000Z', by: null, byName: null, schemaVer: 1, seq: 1, snapshot: snap, stats });
    const changes = ok({ fromSeq: 1, toSeq: 2, items: [] });
    expect(await apiCheckpointPort(fakeApi({ modelCheckpointGet: fail(404, 'NOT_FOUND'), modelCheckpointChanges: changes }).api).get('a1', 3, 'x')).toBeNull();
    expect(await apiCheckpointPort(fakeApi({ modelCheckpointGet: detail, modelCheckpointChanges: fail(404, 'NOT_FOUND') }).api).get('a1', 3, 'x')).toBeNull();
    const e1 = await apiCheckpointPort(fakeApi({ modelCheckpointGet: fail(403, 'FORBIDDEN'), modelCheckpointChanges: changes }).api).get('a1', 3, 'x').catch((x: unknown) => x);
    expect((e1 as CheckpointError).message).toBe(CP_MSG.noView);
    const e2 = await apiCheckpointPort(fakeApi({ modelCheckpointGet: detail, modelCheckpointChanges: fail(403, 'FORBIDDEN_STALE_PERMISSION') }).api).get('a1', 3, 'x').catch((x: unknown) => x);
    expect((e2 as CheckpointError).message).toBe('권한이 바뀌었습니다 — 새로고침한 뒤 다시 하세요');
    const bad = ok({ ...detail.ok ? detail.data : {}, snapshot: { entities: 'x' } });
    const e3 = await apiCheckpointPort(fakeApi({ modelCheckpointGet: bad, modelCheckpointChanges: changes }).api).get('a1', 3, 'x').catch((x: unknown) => x);
    expect(e3).toBeInstanceOf(CheckpointError);
    expect((e3 as CheckpointError).status).toBe(500);
  });
});

describe('실제 작업본 기록 포트 — 되돌리기', () => {
  const cpOf = (over: Partial<Checkpoint> = {}): Checkpoint => ({ id: '9-before_import', kind: 'before_import', kindLabel: '가져오기 직전', label: '가져오기 직전', at: null, by: null, byName: null, n: null, doc: sampleSnapshot(), baseSeq: 42, changes: new Map(), ...over });
  const restored = ok({ applied: 2, changeBatchId: 'b1', replayed: false, seqFrom: 43, seqTo: 43 });

  it('[BH-model-521][BH-model-522] 고른 항목 = mode pick · keys · baseSeq · Idempotency-Key — 문서는 서버가 바꾼다(로컬 문서 그대로) · 전체 = mode all · keys []', async () => {
    const { api, calls } = fakeApi({ modelCheckpointRestore: restored });
    const port = apiCheckpointPort(api);
    const doc = fromSnapshot(sampleSnapshot());
    deleteEntity(doc, 'e-prod', { by: 'u1', grp: 'g' });
    let n = 0;
    doc.on('update', () => (n += 1));
    expect(await port.restore({ area: 'a1', ver: 3, cp: cpOf(), baseSeq: 42, keys: ['E:e-prod'], doc, by: 'u1' })).toEqual({ ok: true, n: 2 });
    expect(await port.restore({ area: 'a1', ver: 3, cp: cpOf(), baseSeq: 42, keys: 'all', doc, by: 'u1' })).toEqual({ ok: true, n: 2 });
    expect(n).toBe(0);
    expect(liveItems(doc).entities.map((e) => e.id)).not.toContain('e-prod');
    const [a, b] = calls.map((c) => c.args as { path: unknown; body: unknown; headers: Record<string, string> });
    expect(a!.path).toEqual({ areaId: 'a1', ver: 3, cpId: '9-before_import' });
    expect(a!.body).toEqual({ mode: 'pick', keys: ['E:e-prod'], baseSeq: 42 });
    expect(b!.body).toEqual({ mode: 'all', keys: [], baseSeq: 42 });
    expect(a!.headers['Idempotency-Key']).toBeTruthy();
    expect(b!.headers['Idempotency-Key']).not.toBe(a!.headers['Idempotency-Key']);
  });

  it('[BH-model-521] 결과 불명확(네트워크 0 · 5xx)이면 같은 본문 재시도에 같은 키 · 확정(4xx · 성공) 뒤에는 새 키', async () => {
    const seq = [fail(0, 'SERVER_UNAVAILABLE'), fail(503, 'SERVER_UNAVAILABLE'), restored, restored];
    const { api, calls } = fakeApi({ modelCheckpointRestore: (_a, n) => seq[n - 1]! });
    const port = apiCheckpointPort(api);
    const doc = fromSnapshot(sampleSnapshot());
    const req = { area: 'a1', ver: 3, cp: cpOf(), baseSeq: 42, keys: ['E:e-cust'], doc, by: 'u1' };
    expect((await port.restore(req)).ok).toBe(false);
    expect((await port.restore(req)).ok).toBe(false);
    expect(await port.restore(req)).toEqual({ ok: true, n: 2 });
    await port.restore(req);
    const keys = calls.map((c) => (c.args.headers as Record<string, string>)['Idempotency-Key']);
    expect(keys[0]).toBe(keys[1]);
    expect(keys[1]).toBe(keys[2]);
    expect(keys[3]).not.toBe(keys[2]);
  });

  it('[F-624][TP2406r2-02][BH-model-521] min(toSeq, ACK) 분기(restoreBaseSeq)는 없다 — 포트는 받은 baseSeq(collab 반영 순번)를 그대로 보내고 409 저장본 바뀜은 다시 비교로', async () => {
    expect('restoreBaseSeq' in checkpointPortModule).toBe(false);
    const { api, calls } = fakeApi({ modelCheckpointRestore: fail(409, 'RESTORE_PLAN_CHANGED') });
    const cp = cpOf({ baseSeq: 42 }); // /changes toSeq = 42 — baseSeq로 쓰지 않는다
    const r = await apiCheckpointPort(api).restore({ area: 'a1', ver: 3, cp, baseSeq: 40, keys: 'all', doc: fromSnapshot(sampleSnapshot()), by: 'u1' });
    expect((calls[0]!.args.body as { baseSeq: number }).baseSeq).toBe(40);
    expect(r).toMatchObject({ ok: false, again: true, plan: true });
  });

  it('[TP2406r2-05][BH-model-521] 409 CONFLICT_DUPLICATE — idempotency_in_progress면 키를 유지해 같은 키로 재시도 · idempotency_key_reused(같은 키 다른 본문)면 키를 버린다', async () => {
    const doc = fromSnapshot(sampleSnapshot());
    const req = { area: 'a1', ver: 3, cp: cpOf(), baseSeq: 42, keys: ['E:e-cust'], doc, by: 'u1' };
    const keysOf = (calls: Call[]) => calls.map((c) => (c.args.headers as Record<string, string>)['Idempotency-Key']);
    const busy = fakeApi({ modelCheckpointRestore: (_a, n) => (n === 1 ? fail(409, 'CONFLICT_DUPLICATE', { reason: 'idempotency_in_progress' }) : restored) });
    const p1 = apiCheckpointPort(busy.api);
    expect((await p1.restore(req)).ok).toBe(false);
    expect(await p1.restore(req)).toEqual({ ok: true, n: 2 });
    expect(keysOf(busy.calls)[1]).toBe(keysOf(busy.calls)[0]);
    const reused = fakeApi({ modelCheckpointRestore: (_a, n) => (n === 1 ? fail(409, 'CONFLICT_DUPLICATE', { reason: 'idempotency_key_reused' }) : restored) });
    const p2 = apiCheckpointPort(reused.api);
    expect((await p2.restore(req)).ok).toBe(false);
    await p2.restore(req);
    expect(keysOf(reused.calls)[1]).not.toBe(keysOf(reused.calls)[0]);
  });

  it('[BH-model-521][BH-model-523] 409 · 403 · 404 · 400 → 목업 문구(다시 비교 여부)', async () => {
    const cases: Array<[number, string, { why: string; again?: boolean; plan?: boolean }]> = [
      [409, 'RESTORE_PLAN_CHANGED', { why: '되돌리지 않았습니다. 그사이 저장본이 바뀌었습니다. 다시 비교한 뒤 되돌리세요', again: true, plan: true }],
      [409, 'LOCK_HELD', { why: '결재 중에는 되돌릴 수 없습니다 — 신청을 회수한 뒤 하세요' }],
      // F-622: 일시 고정(확정 신청 처리 중)은 회수 안내가 아니라 잠시 뒤 재시도
      [409, 'CONFLICT_FROZEN', { why: CP_MSG.frozen }],
      [409, 'CONFLICT_STATE', { why: '확정본은 고칠 수 없습니다 — 다음 작업 버전에서 하세요' }],
      [409, 'CONFLICT_DUPLICATE', { why: CP_MSG.idem, again: true }],
      [403, 'FORBIDDEN', { why: CP_MSG.noEdit }],
      [403, 'FORBIDDEN_SCOPE', { why: CP_MSG.noEdit }],
      [403, 'FORBIDDEN_STALE_PERMISSION', { why: '권한이 바뀌었습니다 — 새로고침한 뒤 다시 하세요' }],
      [404, 'NOT_FOUND', { why: CP_MSG.notFound }],
      [400, 'VALIDATION_REQUIRED_SELECT', { why: '되돌릴 항목을 고르세요' }],
      [500, 'SERVER_INTERNAL', { why: '요청을 처리하지 못했습니다. 일시적인 오류입니다. 잠시 후 다시 시도하세요' }],
    ];
    for (const [status, code, want] of cases) {
      const { api } = fakeApi({ modelCheckpointRestore: fail(status, code) });
      const r = await apiCheckpointPort(api).restore({ area: 'a1', ver: 3, cp: cpOf(), baseSeq: 42, keys: ['E:e-cust'], doc: new Y.Doc(), by: 'u1' });
      expect([code, r]).toEqual([code, { ok: false, ...want }]);
    }
    // [F-622] CONFLICT_STATE는 detail.reason별 — 확정본(confirmed) · 서버 적용 대기(collab_apply_pending) · 모르는 사유는 서버 message
    expect(CP_MSG.frozen).toBe('확정 신청을 처리하는 중이라 지금은 되돌릴 수 없습니다 — 잠시 후 다시 시도하세요');
    expect(restoreErrorOf(409, { code: 'CONFLICT_STATE', message: 'm', detail: { reason: 'confirmed', state: 'confirmed' } } as never)).toEqual({ why: CP_MSG.confirmed });
    expect(restoreErrorOf(409, { code: 'CONFLICT_STATE', message: 'm', detail: { reason: 'collab_apply_pending' } } as never)).toEqual({ why: CP_MSG.applyPending });
    expect(CP_MSG.applyPending).toBe('지금은 서버에서 되돌리기를 적용할 수 없습니다 — 잠시 후 다시 시도하세요');
    expect(restoreErrorOf(409, { code: 'CONFLICT_STATE', message: '서버 상태 문구', detail: { reason: 'other' } } as never)).toEqual({ why: '서버 상태 문구' });
    // [TP6G7B-03] 시점이 사용 중지한 타입을 다시 씀 — 타입 중지 거절과 같은 문구
    expect(restoreErrorOf(409, { code: 'CONFLICT_STATE', message: 'm', detail: { reason: 'retired', issues: [] } } as never)).toEqual({ why: TYPE_CONFLICT_MSG.retired });
    for (const code of ['LOCK_HELD', 'CONFLICT_FROZEN', 'CONFLICT_STATE']) {
      const why = restoreErrorOf(409, { code, message: 'm', detail: code === 'CONFLICT_STATE' ? { reason: 'collab_apply_pending' } : { reason: 'frozen' } } as never).why;
      if (code !== 'LOCK_HELD') expect(why).not.toContain('회수');
    }
    // 자리 값이 필요한 문구 · 모르는 코드는 서버 message
    expect(restoreErrorOf(400, { code: 'VALIDATION_FORMAT', message: '서버 형식 오류' } as never).why).toBe('서버 형식 오류');
    expect(readErrorText(500, { code: 'WHAT', message: '' } as never)).toBe('요청을 처리하지 못했습니다. 일시적인 오류입니다. 잠시 후 다시 시도하세요');
    expect(readErrorText(404, { code: 'NOT_FOUND', message: '' } as never)).toBe(CP_MSG.notFound);
  });

  it('[BH-model-521] 서버가 바꾼 항목 0 = 되돌린 항목 없음 문구', async () => {
    const { api } = fakeApi({ modelCheckpointRestore: ok({ applied: 0, changeBatchId: 'b', replayed: true, seqFrom: 1, seqTo: 1 }) });
    expect(await apiCheckpointPort(api).restore({ area: 'a1', ver: 3, cp: cpOf(), baseSeq: 42, keys: ['E:e-cust'], doc: new Y.Doc(), by: 'u1' })).toEqual({ ok: false, why: NOTHING_RESTORED });
  });
});

describe('시점 비교(서버와 같은 규칙) — historyCompare', () => {
  it('[BH-model-520] 남이 바꾼 항목 = ‘남이 바꿈 · 이름’ 기본 해제 · 내 변경은 남이 아님 · 지운 사용자 이름', () => {
    const cp = sampleSnapshot();
    const doc = fromSnapshot(cp);
    doc.transact(() => (doc.getMap('entities').get('e-cust') as Y.Map<unknown>).set('name', '고객(지금)'));
    doc.transact(() => (doc.getMap('entities').get('e-prod') as Y.Map<unknown>).set('name', '상품(지금)'));
    const changes = new Map([
      ['e-cust', [{ id: 'u2', name: '박동료' }, { id: 'u9', name: null }]],
      ['e-prod', [{ id: 'me', name: '나' }]],
    ]);
    const h = historyCompare({ id: 'c', kind: 'daily_first', kindLabel: '', label: '', at: null, by: null, byName: null, n: null, doc: cp, baseSeq: 1, changes }, doc, 'me');
    const cust = h.rows.find((r) => r.key === 'E:e-cust')!;
    const prod = h.rows.find((r) => r.key === 'E:e-prod')!;
    expect([cust.both, cust.by]).toEqual([true, ['박동료', GONE_USER]]);
    expect([prod.both, prod.by]).toEqual([false, undefined]);
    expect(h.initial).toContain('E:e-prod');
    expect(h.initial).not.toContain('E:e-cust');
    expect(h.pick(['E:e-cust'], []).keys).toEqual(['E:e-cust']);
  });

  it('[BH-model-520] 지운 항목에 보관된 값이 더 나중 = 덮기 행(W:) 기본 해제 · keep · cover', () => {
    const cp = sampleSnapshot();
    const doc = fromSnapshot(cp);
    doc.transact(() => (doc.getMap('entities').get('e-prod') as Y.Map<unknown>).set('name', '상품(나중)'));
    deleteEntity(doc, 'e-prod', { by: 'u1', grp: 'g' });
    const h = historyCompare({ id: 'c', kind: 'daily_first', kindLabel: '', label: '', at: null, by: null, byName: null, n: null, doc: cp, baseSeq: 1, changes: new Map() }, doc, 'u1');
    const w = h.rows.find((r) => r.key.startsWith('W:E:e-prod'));
    expect(w).toBeTruthy();
    expect([w!.kind, w!.op, w!.both, w!.keep, w!.cover]).toEqual(['E', 'mod', true, true, true]);
    expect(h.initial).not.toContain(w!.key);
  });

  it('[TP2406r2-R1-03][BH-model-521] 재비교 — 덮기 행(W:)은 지운 항목의 보관값으로 판정: 보관값 B → C(바뀐 칸 이름은 같음)면 이전 수동 선택을 잇지 않는다', () => {
    const cp = sampleSnapshot();
    const doc = fromSnapshot(cp);
    const prodName = (v: string) => doc.transact(() => (doc.getMap('entities').get('e-prod') as Y.Map<unknown>).set('name', v));
    prodName('상품B');
    deleteEntity(doc, 'e-prod', { by: 'u1', grp: 'g' });
    const mk = () => historyCompare({ id: 'c', kind: 'daily_first', kindLabel: '', label: '', at: null, by: null, byName: null, n: null, doc: cp, baseSeq: 1, changes: new Map() }, doc, 'u1');
    const h1 = mk();
    const W = 'W:E:e-prod';
    expect(h1.initial).not.toContain(W);
    const keys = h1.pick([...h1.initial, W], []).keys; // 수동으로 덮기 선택(보관값 B를 보고)
    expect(keys).toContain(W);
    // 같은 조건(보관값 그대로)이면 수동 선택을 잇는다
    expect(carryPick({ sigs: h1.sigs, keys, lone: [] }, mk()).keys).toContain(W);
    prodName('상품C'); // 지운 항목의 보관값이 B → C(바뀐 칸은 여전히 name)
    const h2 = mk();
    expect(h2.cpRows.find((r) => r.key === W)!.fields).toEqual(h1.cpRows.find((r) => r.key === W)!.fields);
    expect(carryPick({ sigs: h1.sigs, keys, lone: [] }, h2).keys).not.toContain(W); // 다시 기본(해제)
  });

  it('[F-631][BH-model-521] 재비교 — 덮기 행(W:) 보관값이 유니코드 표현(NFC ↔ NFD)만 바뀌면 같은 값 = 이전 수동 선택을 잇는다', () => {
    const cp = sampleSnapshot();
    const doc = fromSnapshot(cp);
    const prodName = (v: string) => doc.transact(() => (doc.getMap('entities').get('e-prod') as Y.Map<unknown>).set('name', v));
    prodName('상품B'.normalize('NFC'));
    deleteEntity(doc, 'e-prod', { by: 'u1', grp: 'g' });
    const mk = () => historyCompare({ id: 'c', kind: 'daily_first', kindLabel: '', label: '', at: null, by: null, byName: null, n: null, doc: cp, baseSeq: 1, changes: new Map() }, doc, 'u1');
    const h1 = mk();
    const W = 'W:E:e-prod';
    const keys = h1.pick([...h1.initial, W], []).keys;
    expect(keys).toContain(W);
    prodName('상품B'.normalize('NFD')); // 같은 글자, 표현만 다름(정규화 값은 같다)
    expect('상품B'.normalize('NFD')).not.toBe('상품B'.normalize('NFC'));
    const h2 = mk();
    expect(h2.cpRows.some((r) => r.key === W)).toBe(true);
    expect(carryPick({ sigs: h1.sigs, keys, lone: [] }, h2).keys).toContain(W);
  });
});
