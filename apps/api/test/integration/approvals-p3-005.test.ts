import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { eq, like } from 'drizzle-orm';
import { schema } from '@neodb/db';
import { APPR_OP_ID_USED_MSG, APPR_UNDO_MSG, type Role } from '@neodb/domain';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';
import { ApprovalsService } from '../../src/approvals/approvals.service.js';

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
  tbiz: { roles: ['biz'], systems: ['ERP'] }, // 승인 권한(업무 검토)은 있지만 사전 문서의 결재선이 아닌 계정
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
    // 느슨해지는 칸은 관리 변경 확인 요청(T-P4-102 · R-01) — 기관 담당자(town)가 확인해야 적용된다
    const ar = r.body.adminRequest as { id: string } | null;
    if (ar) {
      const c = await req('POST', `/admin-requests/${ar.id}/confirm`, { who: 'town', ifMatch: 1 });
      expect(c.status, c.raw).toBe(200);
      expect(c.body).toMatchObject({ applied: true });
    }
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
      // 결정한 적이 없으면 본 rev가 낡았어도 403(그사이 바뀜이 아니다)
      const stale = await undo('tda2', d.id, 1);
      expect([stale.status, stale.body.code, stale.body.detail]).toEqual([403, 'FORBIDDEN', { undo: 'UNDO_NOT_DECIDER' }]);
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

    it('[BH-approvals-132] 내가 승인한 뒤 다른 사람이 처리했으면 — 409 ‘그사이 바뀜’이고 문서는 최신 상태 그대로, 승인 권한이 있어도 열람 범위 밖이면 404', async () => {
      await setPolicy(true, true);
      const d = await submit('tmod', [word('이어처리')]);
      await act('tda', d.id, 'approve');
      // 승인 권한(업무 검토)은 있지만 이 문서의 결재선이 아닌 사람 — 낡은 rev · 지금 rev 모두 같은 404
      for (const rev of [1, 2]) {
        const hidden = await undo('tbiz', d.id, rev);
        expect([hidden.status, hidden.body.code], `rev ${rev}`).toEqual([404, 'NOT_FOUND']);
        expect(hidden.raw).not.toContain('UNDO_');
      }
      await act('town', d.id, 'reject', { why: '이어서 반려' });
      const before = await getDoc('tda', d.id);
      expect([before.step, before.rev]).toEqual(['rejected', 3]);
      const r = await undo('tda', d.id, 2);
      expect([r.status, r.body.code, r.body.message, r.body.detail]).toEqual([409, 'CONFLICT_STALE_REVISION', APPR_UNDO_MSG.UNDO_CHANGED, { undo: 'UNDO_CHANGED' }]);
      expect(await getDoc('tda', d.id)).toEqual(before);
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
      const op1 = randomUUID();
      await act('tda', d.id, 'reject-items', { items: [k1], why: '설명 부족', opId: op1 });
      const ap = await act('tda', d.id, 'approve', { opId: op1 });
      expect((await pg.owner.db.select({ op: H.opId }).from(H).where(eq(H.docId, d.id))).map((x) => x.op)).toEqual([null, op1, op1]);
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
      const op2 = randomUUID();
      await act('tda', d.id, 'reject-items', { items: [k1], why: '다시 반려', opId: op2 });
      const ap2 = await act('tda', d.id, 'approve', { opId: op2 });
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

    it('[TP3004-R1-02] 따로 끝낸 항목별 반려(처리 id 없음 · 다름) 뒤 승인을 되돌리면 승인만 — 반려 항목 · 예약 그대로, 처리함 참여는 남는다', async () => {
      await setPolicy(true, true);
      const d = await submit('tmod', [word('따로가'), word('따로나')]);
      const [k1, k2] = (await getDoc('tmod', d.id)).items.map((x) => x.key);
      await act('tdah', d.id, 'reject-items', { items: [k1], why: '따로 반려', opId: randomUUID() });
      const ap = await act('tdah', d.id, 'approve', { opId: randomUUID() });
      const r = await undo('tdah', d.id, ap.rev);
      expect(r.status, r.raw).toBe(200);
      const u = r.body as unknown as Doc & { items: Array<{ key: string; status: string }>; history: Array<{ act: string; items?: string[] }> };
      expect(u.items.map((x) => [x.key, x.status])).toEqual([[k1, 'rejected'], [k2, 'pending']]);
      expect([u.history.at(-1)!.act, u.history.at(-1)!.items ?? []]).toEqual(['undo', []]);
      expect(await reservations(d.id)).toEqual([k2]);
      // 남은 항목별 반려가 살아 있는 참여 — 처리함 판정(SQL liveCountSql)과 apprLiveHist가 같은 답
      expect(((await req('GET', '/approvals?box=all', { who: 'tdah' })).body as { handledAny: boolean }).handledAny).toBe(true);
    });

    it('[TP3004-R1-02] 처리 id 형식이 아니면 400 VALIDATION_FORMAT(field opId) · 반려 · 회수 본문에는 받지 않는다(MALFORMED)', async () => {
      await setPolicy(true, true);
      const d = await submit('tmod', [word('처리아이디')]);
      const bad = await req('POST', `/approvals/${d.id}/approve`, { who: 'tda', ifMatch: d.rev, body: { opId: 'not-uuid' } });
      expect([bad.status, bad.body.code, bad.body.field]).toEqual([400, 'VALIDATION_FORMAT', 'opId']);
      const rj = await req('POST', `/approvals/${d.id}/reject`, { who: 'tda', ifMatch: d.rev, body: { why: '반려', opId: randomUUID() } });
      expect([rj.status, rj.body.code]).toEqual([400, 'VALIDATION_MALFORMED']);
    });

    it('[TP3004-R2-01] 이미 결정이 쓴 처리 id로 다시 온 승인 · 반려 표시는 409 CONFLICT_STATE · OP_ID_USED(문서 · 이력 그대로) — 새 처리 id면 된다', async () => {
      await setPolicy(true, true);
      const d = await submit('tmod', [word('재사용가'), word('재사용나')]);
      const [k1] = (await getDoc('tmod', d.id)).items.map((x) => x.key);
      const op = randomUUID();
      await act('tda', d.id, 'reject-items', { items: [k1], why: '설명 부족', opId: op });
      const ap = await act('tda', d.id, 'approve', { opId: op });
      expect((await undo('tda', d.id, ap.rev)).status).toBe(200);
      const histN = async () => (await pg.owner.db.select({ id: H.id }).from(H).where(eq(H.docId, d.id))).length;
      const before = await histN();
      const rev = (await getDoc('tda', d.id)).rev;
      for (const [kind, body] of [['approve', { opId: op }], ['reject-items', { items: [k1], why: '다시', opId: op }]] as const) {
        const r = await req('POST', `/approvals/${d.id}/${kind}`, { who: 'tda', ifMatch: rev, body });
        expect([r.status, r.body.code, r.body.message, r.body.detail], kind).toEqual([409, 'CONFLICT_STATE', APPR_OP_ID_USED_MSG, { reason: 'OP_ID_USED' }]);
      }
      expect([await histN(), (await getDoc('tda', d.id)).rev]).toEqual([before, rev]);
      expect((await act('tda', d.id, 'approve', { opId: randomUUID() })).step).toBe('final');
    });

    it('[TP3005-03] 최종 승인 재검사가 실패한 뒤에는 앞 단계 승인을 되돌리지 않는다 — 409 UNDO_NONE · 단계 그대로', async () => {
      await setPolicy(true, true);
      const d = await submit('tmod', [word('재검실패')]);
      const ap = await act('tda', d.id, 'approve');
      const svc = api.app.get(ApprovalsService) as unknown as { apply: { applyFinal: (...a: unknown[]) => Promise<unknown> } };
      const spy = vi.spyOn(svc.apply, 'applyFinal').mockResolvedValue({ ok: false, problems: [{ key: 'w', message: '반영 재검사 실패' }] });
      try {
        const f = await req('POST', `/approvals/${d.id}/approve`, { who: 'town', ifMatch: ap.rev, body: {} });
        expect([f.status, f.body.code], f.raw).toEqual([409, 'CONFLICT_STATE']);
      } finally {
        spy.mockRestore();
      }
      expect((await pg.owner.db.select({ act: H.act }).from(H).where(eq(H.docId, d.id))).map((x) => x.act)).toEqual(['submit', 'approve', 'recheck_fail']);
      const r = await undo('tda', d.id, ap.rev);
      expect([r.status, r.body.code, r.body.detail], r.raw).toEqual([409, 'CONFLICT_STATE', { undo: 'UNDO_NONE' }]);
      expect((await getDoc('tda', d.id)).step).toBe('final');
    });
  });

  describe('실행 취소 잠금 순서(TP3005-01 · 02 — 설계 §13.4)', () => {
    /** 이 시험 DB에서 잠금을 기다리는 연결이 n개가 될 때까지(최대 15초) */
    async function waitLockWaiters(n: number) {
      for (let i = 0; i < 300; i++) {
        const r = await pg.owner.pool.query<{ n: number }>(`select count(distinct l.pid)::int as n from pg_locks l join pg_stat_activity a on a.pid = l.pid where not l.granted and a.datname = current_database()`);
        if (r.rows[0]!.n >= n) return;
        await new Promise((ok) => setTimeout(ok, 50));
      }
      throw new Error(`잠금 대기 ${n}개가 되지 않음`);
    }

    it('[TP3005-01] 사전 반려 되돌리기와 같은 바구니 · 같은 항목 재신청이 겹쳐도 교착 없이 한 건만 성공 · 나머지 409(500 없음)', async () => {
      await setPolicy(true, true);
      const basket = `p3005-race-${++seq}`;
      const w = word('경합복원');
      const s0 = await req('POST', '/approvals', { who: 'tmod', body: { type: 'dict', basket, title: '경합', why: '경합 시험', items: [w] } });
      expect(s0.status, s0.raw).toBe(201);
      const d = s0.body as unknown as Doc;
      const rj = await act('tda', d.id, 'reject', { why: '보완' });
      // 신청번호 잠금을 잡아 재신청을 ‘예약 · 바구니 잠금 다음’에 세운 뒤 실행 취소를 보낸다(옛 순서면 실행 취소가 문서 행을 잡고 예약 잠금을 기다려 교착)
      const c = await pg.owner.pool.connect();
      try {
        await c.query('begin');
        await c.query(`select pg_advisory_xact_lock(hashtextextended('appr:doc-id', 0))`);
        const again = req('POST', '/approvals', { who: 'tmod', body: { type: 'dict', basket, title: '재신청', why: '다시 신청', items: [w] } });
        await waitLockWaiters(1);
        const un = undo('tda', d.id, rj.rev);
        await waitLockWaiters(2);
        await c.query('commit');
        const [a, u] = await Promise.all([again, un]);
        expect([a.status, u.status], `${a.raw} | ${u.raw}`).toEqual([201, 409]);
        expect([u.body.code, u.body.detail]).toEqual(['CONFLICT_STALE_REVISION', { undo: 'UNDO_CHANGED' }]);
      } finally {
        c.release();
      }
      expect((await getDoc('tda', d.id)).step).toBe('rejected');
    });

    it('[TP3005-02] 모델 반려 되돌리기 — 버전 잠금을 기다리는 사이 편집이 커밋되면 409 UNDO_CHANGED · 버전 edit · 문서 반려 그대로', async () => {
      await setPolicy(true, true);
      const area = (await req('POST', '/systems/ERP/areas', { who: 'tadm', body: { name: `P3005 모델 ${++seq}` } })).body.id as string;
      await pg.owner.pool.query(`insert into model.model_versions (area_id, ver) values ($1, 1) on conflict do nothing`, [area]);
      const snap = (await pg.owner.pool.query<{ id: string }>(
        `insert into model.snapshots (area_id, ver, hash, body, seq, "by", check_ver) values ($1, 1, $2, '{}'::jsonb, 0, 'tmod', 1) returning id`, [area, 'c'.repeat(64)])).rows[0]!.id;
      await pg.owner.pool.query(`update model.model_versions set state = 'review', snapshot_id = $2 where area_id = $1 and ver = 1`, [area, snap]);
      const id = 'REQ-2026-9502';
      await pg.owner.db.insert(D).values({
        id, type: 'model', step: 'da', line: ['da', 'final'], systemCode: 'ERP', policyVer: 0, req: 'tmod', cc: [], key: `model:${area}:1`, area, modelVer: 1, title: 'P3005 모델 반려', why: '경합 시험',
        snapshotId: snap, snapshotHash: 'c'.repeat(64), snapshotLegacy: false,
      } as never);
      await pg.owner.db.insert(H).values({ docId: id, step: 'da', act: 'submit', who: 'tmod', why: '경합 시험' });
      const seen = await req('GET', `/approvals/${id}`, { who: 'tda' });
      expect(seen.status, seen.raw).toBe(200);
      const rj = await act('tda', id, 'reject', { why: '모델 보완' });
      const state = async () => (await pg.owner.pool.query<{ state: string }>(`select state from model.model_versions where area_id = $1 and ver = 1`, [area])).rows[0]!.state;
      expect(await state()).toBe('edit');
      // 버전 행을 잡은 편집 트랜잭션이 커밋되기 전에 실행 취소를 보낸다 — 잠금이 풀린 뒤 그 편집(사본 순번 뒤)을 봐야 한다
      const c = await pg.owner.pool.connect();
      try {
        await c.query('begin');
        await c.query('select 1 from model.model_versions where area_id = $1 and ver = 1 for update', [area]);
        await c.query(`insert into model.ydoc_updates (area_id, ver, seq, user_id, "update") values ($1, 1, 1, 'tmod', decode('00', 'hex'))`, [area]);
        const un = undo('tda', id, rj.rev);
        await waitLockWaiters(1);
        await c.query('commit');
        const u = await un;
        expect([u.status, u.body.code, u.body.detail], u.raw).toEqual([409, 'CONFLICT_STALE_REVISION', { undo: 'UNDO_CHANGED' }]);
      } finally {
        c.release();
      }
      expect(await state()).toBe('edit');
      expect((await getDoc('tda', id)).step).toBe('rejected');
    });

    it('[TP3005-R1-01] 모델 반려 되돌리기가 버전 잠금을 쥔 채 문서를 기다리는 사이 새 반려 — 같은 순서(버전 → 문서)라 교착 없이 반려 200 · 실행 취소 409(500 없음)', async () => {
      await setPolicy(true, true);
      const area = (await req('POST', '/systems/ERP/areas', { who: 'tadm', body: { name: `P3005 모델 ${++seq}` } })).body.id as string;
      await pg.owner.pool.query(`insert into model.model_versions (area_id, ver) values ($1, 1) on conflict do nothing`, [area]);
      const snap = (await pg.owner.pool.query<{ id: string }>(
        `insert into model.snapshots (area_id, ver, hash, body, seq, "by", check_ver) values ($1, 1, $2, '{}'::jsonb, 0, 'tmod', 1) returning id`, [area, 'd'.repeat(64)])).rows[0]!.id;
      await pg.owner.pool.query(`update model.model_versions set state = 'review', snapshot_id = $2 where area_id = $1 and ver = 1`, [area, snap]);
      const id = 'REQ-2026-9503';
      await pg.owner.db.insert(D).values({
        id, type: 'model', step: 'da', line: ['da', 'final'], systemCode: 'ERP', policyVer: 0, req: 'tmod', cc: [], key: `model:${area}:1`, area, modelVer: 1, title: 'P3005 모델 교착', why: '교착 시험',
        snapshotId: snap, snapshotHash: 'd'.repeat(64), snapshotLegacy: false,
      } as never);
      await pg.owner.db.insert(H).values({ docId: id, step: 'da', act: 'submit', who: 'tmod', why: '교착 시험' });
      const rj = await act('tda', id, 'reject', { why: '모델 보완' });
      // 다른 실행 취소(c)가 버전 · 문서를 쥐고 되돌리는 중 — 그 앞에서 읽은 실행 취소(un)는 반려를 보고 버전 행을 기다리고,
      // 새 반려(again — c가 커밋할 rev로)는 문서(옛 순서) 또는 버전(§13.4 순서)을 기다린다. c 커밋 뒤 옛 순서면 un(버전 → 문서) ↔ again(문서 → 버전) 교착 = 500
      const c = await pg.owner.pool.connect();
      try {
        await c.query('begin');
        await c.query('select 1 from model.model_versions where area_id = $1 and ver = 1 for update', [area]);
        await c.query(`update appr.documents set step = 'da', rev = rev + 1, done_at = null where id = $1`, [id]);
        await c.query(`insert into appr.doc_history (doc_id, step, act, who, why) values ($1, 'da', 'undo', 'tda', '실행 취소')`, [id]);
        await c.query(`update model.model_versions set state = 'review', snapshot_id = $2, rev = rev + 1 where area_id = $1 and ver = 1`, [area, snap]);
        const un = undo('tda', id, rj.rev);
        await waitLockWaiters(1);
        const again = req('POST', `/approvals/${id}/reject`, { who: 'tda', ifMatch: Number(rj.rev) + 1, body: { why: '다시 반려' } });
        await waitLockWaiters(2);
        await c.query('commit');
        const [u, a] = await Promise.all([un, again]);
        expect([a.status, u.status], `${a.raw} | ${u.raw}`).toEqual([200, 409]);
        expect(u.body.detail).toEqual({ undo: 'UNDO_NONE' });
      } finally {
        c.release();
      }
      expect((await getDoc('tda', id)).step).toBe('rejected');
      expect((await pg.owner.pool.query<{ state: string }>(`select state from model.model_versions where area_id = $1 and ver = 1`, [area])).rows[0]!.state).toBe('edit');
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
