import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, like } from 'drizzle-orm';
import { schema } from '@neodb/db';
import { APPR_UNDO_MSG, type Role } from '@neodb/domain';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

/*
 * T-P3-005 통합 — 결재 고도화(실제 DB · 실제 반영 포트): 처리 [실행 취소](POST /approvals/{id}/undo — 판정 순서 · 효과 · 이력 · 감사 · 알림 · 판정 이력에서 빼기) ·
 * 반려 표시 재검사(POST /approvals/{id}/recheck) · 목록 docVisible(사전 변경 내역 · 항목 이력).
 * 추적 ID: BH-approvals-131 · 132 · F-690 · F-828 · F-437 · D-097.
 */
const H = schema.docHistory, O = schema.outboxEvents, AE = schema.auditEvents, R = schema.itemReservations, D = schema.documents;
type Method = 'GET' | 'POST' | 'PUT';
const ACCOUNTS: Record<string, { roles: Role[]; systems: string[] }> = {
  tda: { roles: ['da'], systems: ['ERP'] },
  tda2: { roles: ['da'], systems: ['ERP'] },
  tdal: { roles: ['da'], systems: ['ERP'] }, // 실행 취소 전에 다른 문서를 처리하는 DA
  tdah: { roles: ['da'], systems: ['ERP'] }, // 승인을 되돌린 뒤 ‘처리함’이 비는 DA
  tmod: { roles: ['modeler'], systems: ['ERP'] },
  tnew: { roles: ['modeler'], systems: ['ERP'] }, // 어떤 문서에도 참여하지 않은 계정
  town: { roles: ['owner'], systems: ['ERP'] },
  tmulti: { roles: ['modeler', 'da'], systems: ['ERP'] },
};
type Doc = { id: string; rev: number; step: string; doneAt: string | null; line: { steps: string[] }; history: Array<{ act: string; label: string; why: string; who: string; step: string }>; items: Array<{ key: string }> };

describe('통합: 결재 고도화(T-P3-005)', () => {
  let pg: TestPg;
  let api: TestApi;
  const ck: Record<string, string> = {};
  let seq = 0;

  async function req(method: Method, url: string, o: { who?: string; body?: unknown; ifMatch?: string | number } = {}): Promise<Reply> {
    const headers: Record<string, string> = {};
    if (o.ifMatch !== undefined) headers['if-match'] = String(o.ifMatch);
    if (method === 'POST' && (url === '/approvals' || url.startsWith('/systems'))) headers['idempotency-key'] = `k-${Math.random()}`;
    const res = await api.app.inject({ method, url: `/api/v1${url}`, headers, ...(o.body !== undefined ? { payload: o.body as object } : {}), ...(o.who ? { cookies: { neodb_sid: ck[o.who]! } } : {}) });
    let body: Record<string, unknown> = {};
    try { body = res.json(); } catch { body = { raw: res.body }; }
    return { status: res.statusCode, body, cookie: null, headers: res.headers as Record<string, unknown>, raw: res.body };
  }
  const word = (name: string) => ({ key: `w-${name}`, kind: 'word', op: 'add', name, abbr: `UN${++seq}`, after: { eng: `Un ${seq}`, description: `${name} 설명` } });
  async function submit(who: string, items: unknown[]): Promise<Doc> {
    const r = await req('POST', '/approvals', { who, body: { type: 'dict', basket: `p3005-${++seq}`, title: `신청 ${seq}`, why: '업무 용어 추가', items } });
    expect(r.status, r.raw).toBe(201);
    return r.body as unknown as Doc;
  }
  const getDoc = async (who: string, id: string) => (await req('GET', `/approvals/${id}`, { who })).body as unknown as Doc;
  const act = async (who: string, id: string, kind: 'approve' | 'reject' | 'reject-items' | 'withdraw', body: unknown = {}) => {
    const r = await req('POST', `/approvals/${id}/${kind}`, { who, ifMatch: (await getDoc(who, id)).rev, body });
    expect(r.status, r.raw).toBe(200);
    return r.body as unknown as Doc;
  };
  const undo = (who: string, id: string, ifMatch?: string | number) => req('POST', `/approvals/${id}/undo`, { who, ...(ifMatch !== undefined ? { ifMatch } : {}) });
  const recheck = (who: string, id: string, body: unknown) => req('POST', `/approvals/${id}/recheck`, { who, body });
  const reservations = async (id: string) => (await pg.owner.db.select({ k: R.itemKey }).from(R).where(eq(R.docId, id))).map((r) => r.k).sort();
  async function setPolicy(finalDict: boolean, selfAppr: boolean) {
    const p = (await req('GET', '/approval-policy', { who: 'tadm' })).body as { ver: number; finalDict: boolean; selfAppr: boolean };
    if (p.finalDict === finalDict && p.selfAppr === selfAppr) return;
    const r = await req('PUT', '/approval-policy', { who: 'tadm', ifMatch: p.ver, body: { finalDict, selfAppr, why: '시험 정책' } });
    expect(r.status, r.raw).toBe(200);
  }

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg));
    await addUser(pg.db, { id: 'tadm', roles: ['admin'] });
    ck.tadm = (await api.login('tadm', PW)).cookie!;
    const s = await req('POST', '/systems', { who: 'tadm', body: { code: 'ERP', name: 'ERP 시스템', dbms: 'Oracle', dbmsVersion: '19c', schema: 'erp' } });
    expect(s.status, s.raw).toBe(201);
    for (const [id, o] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles: o.roles });
      await pg.db.update(schema.users).set({ name: `시험 ${id}` }).where(eq(schema.users.id, id));
      for (const systemCode of o.systems) await pg.db.insert(schema.userSystems).values({ userId: id, systemCode });
      const r = await api.login(id, PW);
      expect(r.status, id).toBe(200);
      ck[id] = r.cookie!;
    }
  }, 180_000);

  afterAll(async () => {
    await api?.close();
    await pg?.stop();
  });

  describe('POST /approvals/{id}/undo', () => {
    it('[BH-approvals-131][BH-approvals-132] 승인 되돌리기 — 200 결정 단계 · rev + 1 · ETag · 이력 undo(지운 행 없음) · 감사 ‘결재 실행 취소’ · 알림 outbox · 다시 승인할 수 있다', async () => {
      await setPolicy(true, true);
      const d = await submit('tmod', [word('취소승인')]);
      const ap = await act('tda', d.id, 'approve');
      expect([ap.step, ap.rev]).toEqual(['final', 2]);
      const r = await undo('tda', d.id, 2);
      expect(r.status, r.raw).toBe(200);
      expect(r.headers.etag).toBe('3');
      const u = r.body as unknown as Doc;
      expect([u.step, u.rev]).toEqual(['da', 3]);
      expect(u.history.map((h) => [h.act, h.label, h.why, h.who])).toEqual([
        ['submit', '신청', '업무 용어 추가', 'tmod'], ['approve', 'DA 승인', '', 'tda'], ['undo', '실행 취소', 'DA 승인', 'tda'],
      ]);
      const audit = await pg.owner.db.select({ act: AE.act, why: AE.why }).from(AE).where(like(AE.target, `%(${d.id})`));
      expect(audit.map((a) => a.act)).toContain('결재 실행 취소');
      const box = await pg.owner.db.select({ payload: O.payload }).from(O).where(eq(O.bizKey, `appr:${d.id}:3:notify`));
      expect(box.map((b) => b.payload)).toEqual([expect.objectContaining({ docId: d.id, act: 'undo', undone: 'approve', from: 'final', to: 'da', rev: 3, req: 'tmod' })]);
      // 되돌린 승인은 판정 이력에서 빠진다 — 같은 DA가 다시 승인할 수 있고, 예약은 그대로
      expect(await reservations(d.id)).toEqual([`w-취소승인`]);
      expect((await act('tda', d.id, 'approve')).step).toBe('final');
    });

    it('[F-690][D-097] 거부 판정 순서 — If-Match 없음 400 · 결정 없음 409 UNDO_NONE · 다른 사람 403 · 문서 바뀜 409 UNDO_CHANGED · 이후 다른 결재 409 UNDO_LATER · 5분 지남 409 UNDO_EXPIRED', async () => {
      await setPolicy(true, true);
      const d = await submit('tmod', [word('거부순서')]);
      expect((await undo('tda', d.id)).body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'If-Match' });
      expect((await undo('tda', d.id, 1)).body).toMatchObject({ code: 'CONFLICT_STATE', message: APPR_UNDO_MSG.UNDO_NONE, detail: { undo: 'UNDO_NONE' } });
      await act('tda', d.id, 'approve');
      const other = await undo('tda2', d.id, 2);
      expect([other.status, other.body.code, other.body.message, other.body.detail]).toEqual([403, 'FORBIDDEN', APPR_UNDO_MSG.UNDO_NOT_DECIDER, { undo: 'UNDO_NOT_DECIDER' }]);
      for (const bad of [1, 'abc']) expect((await undo('tda', d.id, bad)).body, String(bad)).toMatchObject({ code: 'CONFLICT_STALE_REVISION', detail: { undo: 'UNDO_CHANGED' } });
      // 결재선의 다른 단계 승인자(최종 승인 권한)도 그 결정을 한 사람이 아니면 403
      expect((await undo('town', d.id, 2)).status).toBe(403);
      // 5분 지남 — 결정 시각을 옮긴다(시험 준비)
      await pg.owner.db.update(H).set({ at: new Date(Date.now() - 6 * 60_000) }).where(eq(H.docId, d.id));
      expect((await undo('tda', d.id, 2)).body).toMatchObject({ code: 'CONFLICT_STATE', message: APPR_UNDO_MSG.UNDO_EXPIRED, detail: { undo: 'UNDO_EXPIRED' } });
      // 이후 다른 결재 — tdal이 a를 승인한 뒤 b를 승인하면 a는 되돌릴 수 없다(목업 832줄)
      const a = await submit('tmod', [word('나중결재가')]);
      const b = await submit('tmod', [word('나중결재나')]);
      await act('tdal', a.id, 'approve');
      await act('tdal', b.id, 'approve');
      expect((await undo('tdal', a.id, 2)).body).toMatchObject({ code: 'CONFLICT_STATE', message: APPR_UNDO_MSG.UNDO_LATER, detail: { undo: 'UNDO_LATER' } });
      expect((await undo('tdal', b.id, 2)).status).toBe(200);
      // 되돌린 뒤 다시 되돌리기 = 결정 없음
      expect((await undo('tdal', b.id, 3)).body).toMatchObject({ code: 'CONFLICT_STATE', detail: { undo: 'UNDO_NONE' } });
    });

    it('[D-097] 최종 승인으로 반영된 문서(done)는 409 UNDO_APPLIED — 반영 · 단계 그대로', async () => {
      await setPolicy(false, true);
      const d = await submit('tmod', [word('반영됨')]);
      expect((await act('tda', d.id, 'approve')).step).toBe('done');
      const r = await undo('tda', d.id, 2);
      expect([r.status, r.body.code, r.body.detail]).toEqual([409, 'CONFLICT_STATE', { undo: 'UNDO_APPLIED' }]);
      expect((await getDoc('tda', d.id)).step).toBe('done');
      await setPolicy(true, true);
    });

    it('[BH-approvals-132] 사전 반려 되돌리기 — 예약을 다시 잡고 문서는 진행 중 / 그사이 다른 신청이 같은 항목을 잡았으면 409 UNDO_CHANGED · 반려 그대로', async () => {
      await setPolicy(true, true);
      const d = await submit('tmod', [word('반려복원'), word('반려복원둘')]);
      const rj = await act('tda', d.id, 'reject', { why: '설명 보완' });
      expect([rj.step, rj.doneAt === null]).toEqual(['rejected', false]);
      expect(await reservations(d.id)).toEqual([]);
      const r = await undo('tda', d.id, rj.rev);
      expect(r.status, r.raw).toBe(200);
      expect(r.body).toMatchObject({ step: 'da', doneAt: null, rev: rj.rev + 1 });
      expect(await reservations(d.id)).toEqual(['w-반려복원', 'w-반려복원둘']);
      // 다시 반려 → 같은 이름 · 약어를 다른 신청이 잡음 → 되돌리기 409(전부 롤백)
      const rj2 = await act('tda', d.id, 'reject', { why: '다시 반려' });
      const it0 = (await getDoc('tmod', d.id)) as unknown as { items: Array<{ name: string; abbr: string; after: Record<string, unknown> }> };
      const x = it0.items[0]!;
      const other = await req('POST', '/approvals', { who: 'tmod', body: { type: 'dict', basket: `p3005-${++seq}`, title: '같은 항목', why: '같은 항목 신청', items: [{ key: 'w-x', kind: 'word', op: 'add', name: x.name, abbr: x.abbr, after: x.after }] } });
      expect(other.status, other.raw).toBe(201);
      const no = await undo('tda', d.id, rj2.rev);
      expect([no.status, no.body.code, no.body.detail]).toEqual([409, 'CONFLICT_STALE_REVISION', { undo: 'UNDO_CHANGED' }]);
      const now = await getDoc('tda', d.id);
      expect([now.step, now.rev]).toEqual(['rejected', rj2.rev]);
      expect((await pg.owner.db.select({ act: H.act }).from(H).where(eq(H.docId, d.id))).filter((h) => h.act === 'undo')).toHaveLength(1);
    });

    it('[BH-approvals-132] 자기 승인으로 붙인 최종 단계 — 되돌리면 결재선에서 뗀다(line.detach_final)', async () => {
      await setPolicy(false, true);
      const d = await submit('tmulti', [word('자기승인취소')]);
      expect(d.line.steps).toEqual(['da']);
      const ap = await act('tmulti', d.id, 'approve', { why: '긴급 반영 — 자기 승인' });
      expect([ap.step, ap.line.steps]).toEqual(['final', ['da', 'final']]);
      const r = await undo('tmulti', d.id, ap.rev);
      expect(r.status, r.raw).toBe(200);
      expect(r.body).toMatchObject({ step: 'da', line: { steps: ['da'] } });
      await setPolicy(true, true);
    });

    it('[TP3004-02][BH-approvals-132] 반려 표시와 함께 한 승인 되돌리기 — 반려 항목을 대기로(사유 · 사람 · 때 비움) · 그 항목 예약 복원 · undo 이력 items / 그사이 같은 항목을 다른 신청이 잡으면 409', async () => {
      await setPolicy(true, true);
      const d = await submit('tmod', [word('표시가'), word('표시나')]);
      const [k1, k2] = (await getDoc('tmod', d.id)).items.map((x) => x.key);
      await act('tda', d.id, 'reject-items', { items: [k1], why: '설명 부족' });
      const ap = await act('tda', d.id, 'approve');
      expect(await reservations(d.id)).toEqual([k2]);
      const r = await undo('tda', d.id, ap.rev);
      expect(r.status, r.raw).toBe(200);
      const u = r.body as unknown as Doc & { items: Array<{ key: string; status: string; rejectWhy: string | null }> };
      expect([u.step, u.rev]).toEqual(['da', ap.rev + 1]);
      expect(u.items.map((x) => [x.key, x.status, x.rejectWhy])).toEqual([[k1, 'pending', null], [k2, 'pending', null]]);
      expect(u.history.at(-1)).toMatchObject({ act: 'undo', why: 'DA 승인', items: [k1] });
      expect(await reservations(d.id)).toEqual([k1, k2].sort());
      const row = await pg.owner.db.select({ by: schema.docItems.rejectedBy, at: schema.docItems.rejectedAt }).from(schema.docItems).where(eq(schema.docItems.key, k1!));
      expect(row.filter((x) => x.by !== null || x.at !== null)).toEqual([]);
      // 되돌린 항목 반려 · 승인은 판정에서 빠진다 — 같은 DA가 다시 처리할 수 있다
      await act('tda', d.id, 'reject-items', { items: [k1], why: '다시 반려' });
      const ap2 = await act('tda', d.id, 'approve');
      // 그사이 다른 신청이 반려된 항목(같은 이름 · 약어)을 잡음 → 409 · 전부 롤백
      const x = (await getDoc('tmod', d.id) as unknown as { items: Array<{ key: string; name: string; abbr: string; after: Record<string, unknown> }> }).items.find((i) => i.key === k1)!;
      const other = await req('POST', '/approvals', { who: 'tmod', body: { type: 'dict', basket: `p3005-${++seq}`, title: '같은 항목', why: '같은 항목 신청', items: [{ key: 'w-y', kind: 'word', op: 'add', name: x.name, abbr: x.abbr, after: x.after }] } });
      expect(other.status, other.raw).toBe(201);
      const no = await undo('tda', d.id, ap2.rev);
      expect([no.status, no.body.code, no.body.detail]).toEqual([409, 'CONFLICT_STALE_REVISION', { undo: 'UNDO_CHANGED' }]);
      const now = (await getDoc('tda', d.id)) as unknown as { step: string; items: Array<{ key: string; status: string }> };
      expect([now.step, now.items.find((i) => i.key === k1)!.status]).toEqual(['final', 'rejected']);
    });

    it('[TP3004-01] 결정한 사람이 지금은 그 단계를 처리할 수 없으면 403 UNDO_FORBIDDEN(문서는 볼 수 있어도) — 결정 그대로', async () => {
      await setPolicy(true, true);
      const d = await submit('tmod', [word('권한잃음')]);
      const ap = await act('tda2', d.id, 'approve');
      await pg.db.delete(schema.userRoles).where(eq(schema.userRoles.userId, 'tda2'));
      await pg.db.insert(schema.userRoles).values({ userId: 'tda2', role: 'owner' });
      ck.tda2 = (await api.login('tda2', PW)).cookie!;
      try {
        const r = await undo('tda2', d.id, ap.rev);
        expect([r.status, r.body.code, r.body.message, r.body.detail]).toEqual([403, 'FORBIDDEN', APPR_UNDO_MSG.UNDO_FORBIDDEN, { undo: 'UNDO_FORBIDDEN' }]);
        expect((await getDoc('tmod', d.id)).step).toBe('final');
      } finally {
        await pg.db.delete(schema.userRoles).where(eq(schema.userRoles.userId, 'tda2'));
        await pg.db.insert(schema.userRoles).values({ userId: 'tda2', role: 'da' });
        ck.tda2 = (await api.login('tda2', PW)).cookie!;
      }
    });

    it('[BH-approvals-132] 되돌린 결정은 열람 · 처리함 판정에서 빠진다 — 그 결정만 했던 DA의 handledAny false', async () => {
      await setPolicy(true, true);
      const d = await submit('tmod', [word('처리함빠짐')]);
      await act('tdah', d.id, 'approve');
      expect(((await req('GET', '/approvals?box=all', { who: 'tdah' })).body as { handledAny: boolean }).handledAny).toBe(true);
      expect((await undo('tdah', d.id, 2)).status).toBe(200);
      expect(((await req('GET', '/approvals?box=all', { who: 'tdah' })).body as { handledAny: boolean }).handledAny).toBe(false);
      expect(await pg.owner.db.select({ step: D.step }).from(D).where(eq(D.id, d.id))).toEqual([{ step: 'da' }]);
    });
  });

  describe('POST /approvals/{id}/recheck(F-828)', () => {
    it('[F-828] 제외 항목을 뺀 나머지만 문서 순서로 · 빈 제외 = 반려되지 않은 항목 전부 · 읽기만(rev · 이력 그대로)', async () => {
      const d = await submit('tmod', [word('재검가'), word('재검나'), word('재검다')]);
      const keys = (await getDoc('tmod', d.id)).items.map((x) => x.key);
      const all = await recheck('tda', d.id, { exclude: [] });
      expect(all.status, all.raw).toBe(200);
      expect((all.body.items as Array<{ key: string }>).map((x) => x.key)).toEqual(keys);
      expect(typeof all.body.rulesVer).toBe('number');
      const some = await recheck('tda', d.id, { exclude: [keys[1]] });
      expect((some.body.items as Array<{ key: string }>).map((x) => x.key)).toEqual([keys[0], keys[2]]);
      const after = await getDoc('tmod', d.id);
      expect([after.rev, after.history.length]).toEqual([d.rev, d.history.length]);
      // 항목별 반려된 항목은 제외 목록과 상관없이 빠진다(키를 넣어도 된다)
      await act('tda', d.id, 'reject-items', { items: [keys[0]], why: '중복' });
      const rest = await recheck('tda', d.id, { exclude: [keys[0]] });
      expect((rest.body.items as Array<{ key: string }>).map((x) => x.key)).toEqual([keys[1], keys[2]]);
    });

    it('[F-828] 문서에 없는 키 400 VALIDATION_FORMAT(field exclude) · 형식 400 · 볼 수 없는 문서 404 · 끝난 문서 409', async () => {
      const d = await submit('tmod', [word('재검오류')]);
      const bad = await recheck('tda', d.id, { exclude: ['nope'] });
      expect([bad.status, bad.body.code, bad.body.field]).toEqual([400, 'VALIDATION_FORMAT', 'exclude']);
      expect((await recheck('tda', d.id, { exclude: 'x' })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'exclude' });
      expect((await recheck('tda', d.id, { exclude: [], x: 1 })).body.code).toBe('VALIDATION_MALFORMED');
      expect((await recheck('tnew', d.id, { exclude: [] })).status).toBe(404);
      expect((await recheck('tda', 'REQ-2099-9999', { exclude: [] })).status).toBe(404);
      await act('tmod', d.id, 'withdraw', { why: '다시 쓰기' });
      const done = await recheck('tmod', d.id, { exclude: [] });
      expect([done.status, done.body.code]).toEqual([409, 'CONFLICT_STATE']);
    });
  });

  describe('docVisible(F-437)', () => {
    it('[F-437] 사전 변경 내역 · 항목 이력 — 번호는 그대로, 볼 수 있는 사람만 docVisible true', async () => {
      await setPolicy(false, true);
      const d = await submit('tmod', [word('공개범위')]);
      expect((await act('tda', d.id, 'approve')).step).toBe('done');
      await setPolicy(true, true);
      const row = async (who: string) => {
        const r = await req('GET', '/dictionary/changes?per=all&limit=200', { who });
        expect(r.status, r.raw).toBe(200);
        return (r.body.items as Array<{ docId: string; docVisible: boolean; itemId: string; kind: string }>).find((x) => x.docId === d.id)!;
      };
      const mine = await row('tmod');
      expect(mine.docVisible).toBe(true);
      expect(await row('tda')).toMatchObject({ docId: d.id, docVisible: true });
      expect(await row('tnew')).toMatchObject({ docId: d.id, docVisible: false });
      const hist = async (who: string) => ((await req('GET', `/dictionary/${mine.kind}/${mine.itemId}`, { who })).body.history as Array<{ docId: string; docVisible: boolean }>).find((x) => x.docId === d.id)!;
      expect(await hist('tmod')).toMatchObject({ docVisible: true });
      expect(await hist('tnew')).toMatchObject({ docVisible: false });
    });
  });
});
