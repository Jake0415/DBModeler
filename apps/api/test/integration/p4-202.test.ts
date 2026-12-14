import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { schema } from '@neodb/db';
import { PERMS } from '@neodb/rules';
import { PROXY_DENY_TEXT, type Role } from '@neodb/domain';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { todayStr } from '../../src/auth/session.service.js';
import { ApprovalsService } from '../../src/approvals/approvals.service.js';
import { IAM_USERS_LOCK_KEY } from '../../src/iam/users.service.js';
import type { ModelEffectsPort } from '../../src/approvals/model-effects.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

/*
 * T-P4-202 통합 — 위임 · 감리 서버(실제 DB · 앱 계정 neodb_app):
 * 마이페이지 API(내 계정 · 권한표 · 결재 위임 등록 · 조회 · 끝내기) · 판정 입력에 실제 위임 공급(judge-ctx deleg) → 대리 반려 · 이력 forId · forName ·
 * 위임 끝난 뒤 실행 순간 거절 · 감리 감사 조회 범위(관리 기록 · 담당 밖 · 승인 완료 아닌 문서 제외 + scope 칸) · 역할 · 시스템 변경 요청(role_change — 존재 숨김 ·
 * not_applied · 반영 뒤 ok · 취소) · 사업 기간 미리보기 · 운영 목표 저장 · 사업 종료 인계 act · 조회만 계정 내려받기 거부.
 */
const D = schema.documents, H = schema.docHistory, AE = schema.auditEvents, N = schema.notifications, U = schema.users, UR = schema.userRoles, DL = schema.delegations, AR = schema.adminRequests;
type Method = 'GET' | 'POST' | 'PATCH' | 'PUT';
/** xlsx(zip) 안 파일 하나를 글자로 — 쓰는 쪽(xlsx-write)은 deflate 또는 저장만 쓴다(dict-version.test와 같은 방식) */
function zipText(buf: Buffer, name: string): string {
  for (let o = 0; o + 30 <= buf.length && buf.readUInt32LE(o) === 0x04034b50;) {
    const method = buf.readUInt16LE(o + 8), size = buf.readUInt32LE(o + 18), nl = buf.readUInt16LE(o + 26), xl = buf.readUInt16LE(o + 28);
    const n = buf.subarray(o + 30, o + 30 + nl).toString('utf8'), at = o + 30 + nl + xl, data = buf.subarray(at, at + size);
    if (n === name) return (method === 8 ? inflateRawSync(data) : data).toString('utf8');
    o = at + size;
  }
  throw new Error(`zip에 ${name}이 없다`);
}
interface MkUser { roles: Role[]; systems: string[]; kind?: 'in' | 'out' | 'aud' }
const ACCOUNTS: Record<string, MkUser> = {
  tda: { roles: ['da'], systems: ['ERP'] }, // 위임하는 DA(ERP 담당)
  tda2: { roles: ['da'], systems: ['RQMS'] }, // 대리인 — 내부(조회 범위 기관 전체), ERP 담당이 아니라 혼자서는 ERP 문서를 처리할 수 없다
  tda3: { roles: ['da'], systems: ['ERP'] }, // 상호 위임 확인용
  tdaout: { roles: ['da'], systems: ['ERP'], kind: 'out' }, // 외주 DA — 대리인 후보가 아님(delegAgentFits 내부만)
  tmod: { roles: ['modeler'], systems: ['ERP'] },
  tout: { roles: ['modeler'], systems: ['ERP'], kind: 'out' }, // 조회 범위 = 담당(외주 기본)
  taud: { roles: ['auditor'], systems: ['ERP'], kind: 'aud' },
  taud2: { roles: ['auditor'], systems: ['RQMS'], kind: 'aud' }, // 다른 시스템 감리 — 내보내기 감사 열람 범위(TP4202-R01)
  tview: { roles: [], systems: ['ERP'] }, // 조회만
};

describe('통합: 위임 · 감리 서버(T-P4-202)', () => {
  let pg: TestPg;
  let api: TestApi;
  const ck: Record<string, string> = {};
  const today = todayStr();

  async function req(method: Method, url: string, o: { who: string; body?: unknown; ifMatch?: number | string; idem?: boolean }): Promise<Reply> {
    const headers: Record<string, string> = {};
    if (o.ifMatch !== undefined) headers['if-match'] = String(o.ifMatch);
    if (o.idem) headers['idempotency-key'] = `k-${randomUUID()}`;
    return api.call(method, `/api/v1${url}`, { cookie: ck[o.who]!, ...(o.body !== undefined ? { body: o.body } : {}), headers });
  }
  async function login(id: string) {
    const r = await api.login(id, PW);
    expect(r.status, `${id} 로그인`).toBe(200);
    ck[id] = r.cookie!;
  }
  async function mkUser(id: string, o: MkUser) {
    await addUser(pg.db, { id, roles: o.roles });
    await pg.db.update(U).set({ name: `시험 ${id}`, company: '시험회사', org: '시험팀', phone: '010-1234-5678', kind: o.kind ?? 'in', ...(o.kind && o.kind !== 'in' ? { until: '2099-12-31' } : {}) }).where(eq(U.id, id));
    for (const systemCode of o.systems) await pg.db.insert(schema.userSystems).values({ userId: id, systemCode });
    await login(id);
  }
  const reason = (r: Reply) => (r.body.detail as { reason?: string } | undefined)?.reason;
  const acts = async (act: string) => pg.owner.db.select({ act: AE.act, target: AE.target, why: AE.why, kind: AE.kind, actorId: AE.actorId }).from(AE).where(eq(AE.act, act)).orderBy(desc(AE.id));
  type DelegState = { canDelegate: boolean; current: { id: string; to: string; toName: string; from: string; until: string; state: string; rev: number } | null; candidates: Array<{ id: string; name: string; roles: string[] }> };
  const delegOf = async (who: string) => (await req('GET', '/me/delegation', { who })).body as unknown as DelegState;
  const setDeleg = (who: string, to: string, from = today, until = '2099-12-31') => req('PUT', '/me/delegation', { who, body: { to, from, until } });
  const endDeleg = async (who: string) => {
    const s = await delegOf(who);
    return req('POST', `/me/delegation/end?delegationId=${s.current!.id}`, { who, ifMatch: s.current!.rev });
  };
  /** ERP 모델 문서(DA 단계) — 판정 입력만 필요한 대리 반려 시험용(제출 사본 · 영역 포함) */
  let seq = 0;
  async function modelDoc(sys = 'ERP', line: string[] = ['da', 'final']): Promise<string> {
    const ar = await req('POST', `/systems/${sys}/areas`, { who: 'tadm', idem: true, body: { name: `위임 영역 ${++seq}` } });
    expect(ar.status, ar.raw).toBe(201);
    const area = ar.body.id as string;
    const id = `REQ-2026-92${String(seq).padStart(2, '0')}`;
    const snap = (await pg.owner.pool.query<{ id: string }>(
      `insert into model.snapshots (area_id, ver, hash, body, seq, "by", check_ver) values ($1, 1, $2, '{}'::jsonb, 0, 'tmod', 1) returning id`, [area, 'c'.repeat(64)])).rows[0]!.id;
    await pg.owner.db.insert(D).values({
      id, type: 'model', step: 'da', line, systemCode: sys, policyVer: 0, req: 'tmod', cc: [], key: `model:${area}:1`, area, modelVer: 1, title: `위임 모델 ${seq}`, why: '대리 시험',
      snapshotId: snap, snapshotHash: 'c'.repeat(64), snapshotLegacy: false,
    } as never);
    await pg.owner.db.insert(H).values({ docId: id, step: 'da', act: 'submit', who: 'tmod', why: '대리 시험' });
    return id;
  }
  const getDoc = async (who: string, id: string) => (await req('GET', `/approvals/${id}`, { who })).body as { rev: number; step: string; history: Array<{ act: string; who: string; forId: string | null; forName?: string | null; label: string }>; actions?: Record<string, boolean> };

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg));
    await addUser(pg.db, { id: 'tadm', roles: ['admin'] });
    await pg.db.update(U).set({ name: '관리자', company: '시험회사', org: '시험팀', phone: '010-1234-5678' }).where(eq(U.id, 'tadm'));
    await login('tadm');
    for (const [code, dbms] of [['ERP', 'Oracle'], ['RQMS', 'PostgreSQL']] as const) {
      const r = await req('POST', '/systems', { who: 'tadm', idem: true, body: { code, name: `${code} 시스템`, dbms, dbmsVersion: '1', schema: code.toLowerCase() } });
      expect(r.status, r.raw).toBe(201);
    }
    await pg.db.insert(schema.userSystems).values({ userId: 'tadm', systemCode: '전체' });
    for (const [id, o] of Object.entries(ACCOUNTS)) await mkUser(id, o);
  });
  afterAll(async () => { await api?.close(); await pg?.stop(); });

  describe('마이페이지 — 내 계정 · 권한표', () => {
    it('[BH-mypage-012] 내 계정 — 소속 · 기한 · 조회 범위(외주 기본 = 담당) · 결재 위임 행 여부', async () => {
      const a = await req('GET', '/me/account', { who: 'tout' });
      expect(a.status, a.raw).toBe(200);
      expect(a.body).toMatchObject({ id: 'tout', name: '시험 tout', org: '시험팀', kind: 'out', until: '2099-12-31', viewScope: 'sys', viewScopeException: false, viewWhy: null, roles: ['modeler'], systems: ['ERP'], pendingRoles: [], canDelegate: false, project: null });
      expect(typeof a.body.daysLeft).toBe('number');
      const d = await req('GET', '/me/account', { who: 'tda' });
      expect(d.body).toMatchObject({ kind: 'in', viewScope: 'org', until: null, daysLeft: null, canDelegate: true });
    });

    it('[BH-mypage-014] 권한표 읽기 — PERMS 전체 × 역할 5열 + 나(조회만은 내 칸이 dict.view 같은 모두 권한만)', async () => {
      const r = await req('GET', '/me/permissions', { who: 'tview' });
      expect(r.status, r.raw).toBe(200);
      const t = r.body as { cols: Array<{ role: string }>; rows: Array<{ id: string; cells: boolean[]; mine: boolean }>; note: string };
      expect(t.cols.map((c) => c.role)).toEqual(['modeler', 'da', 'owner', 'admin', 'auditor']);
      expect(t.rows.map((x) => x.id)).toEqual(PERMS.map((p) => p.id));
      expect(t.rows.find((x) => x.id === 'out.export')!.mine).toBe(false);
      expect(t.rows.find((x) => x.id === 'dict.view')!.mine).toBe(true);
      expect(t.note).toContain('설정 › 권한표');
    });
  });

  describe('결재 위임(R-08)', () => {
    it('[BH-mypage-023][BH-mypage-024] 후보 = 같은 결재 역할 · 내부 · 조회 범위가 내 담당을 덮음(외주 DA 빠짐) · 모델러는 행 없음', async () => {
      const s = await delegOf('tda');
      expect(s).toMatchObject({ canDelegate: true, current: null });
      expect(s.candidates.map((c) => c.id).sort()).toEqual(['tda2', 'tda3']);
      expect((await delegOf('tmod')).canDelegate).toBe(false);
    });

    it('[BH-mypage-026][BH-mypage-027][BH-mypage-028] 저장 거절 — 모델러 403 not_approver · 자기 자신 409 self · 외주 DA 409 not_candidate · 날짜 뒤집힘 400 · 달력에 없는 날짜 400', async () => {
      const m = await setDeleg('tmod', 'tda');
      expect([m.status, m.body.code, reason(m)]).toEqual([403, 'FORBIDDEN', 'not_approver']);
      const s = await setDeleg('tda', 'tda');
      expect([s.status, s.body.code, reason(s)]).toEqual([409, 'CONFLICT_STATE', 'self']);
      const o = await setDeleg('tda', 'tdaout');
      expect([o.status, reason(o)]).toEqual([409, 'not_candidate']);
      const b = await setDeleg('tda', 'tda2', '2099-12-31', '2099-01-01');
      expect([b.status, b.body.code]).toEqual([400, 'VALIDATION_FORMAT']);
      const c = await setDeleg('tda', 'tda2', '2026-02-30', '2099-01-01');
      expect([c.status, c.body.code]).toEqual([400, 'VALIDATION_FORMAT']);
      expect(await pg.db.select().from(DL)).toEqual([]);
    });

    it('[BH-mypage-026][BH-mypage-029] 저장 → 바로 적용 · 감사 ‘결재 위임’ · 대리인 알림 · 다시 저장하면 앞 위임은 replaced', async () => {
      const r = await setDeleg('tda', 'tda3');
      expect(r.status, r.raw).toBe(200);
      expect(r.body).toMatchObject({ current: { to: 'tda3', toName: '시험 tda3', from: today, until: '2099-12-31', state: 'active', rev: 1 } });
      expect(r.headers.etag).toBe('1');
      const r2 = await setDeleg('tda', 'tda2');
      expect(r2.status, r2.raw).toBe(200);
      const rows = await pg.db.select({ to: DL.toId, endKind: DL.endKind }).from(DL).where(eq(DL.userId, 'tda')).orderBy(DL.createdAt);
      expect(rows).toEqual([{ to: 'tda3', endKind: 'replaced' }, { to: 'tda2', endKind: null }]);
      expect((await acts('결재 위임'))[0]).toMatchObject({ target: '시험 tda → 시험 tda2', why: `${today} ~ 2099-12-31`, actorId: 'tda' });
      const notes = await pg.db.select({ title: N.title, href: N.href }).from(N).where(eq(N.userId, 'tda2'));
      expect(notes).toContainEqual({ title: '결재 위임 — 시험 tda', href: '/approvals?box=queue' });
    });

    it('[BH-mypage-028] 상호 위임 — 상대가 지금 나에게 위임 중이면 409 mutual', async () => {
      const r = await setDeleg('tda2', 'tda');
      expect([r.status, reason(r)]).toEqual([409, 'mutual']);
    });

    it('[R-08][BH-approvals-089][BH-approvals-124] 판정 입력에 실제 위임 공급 — 대리인이 원 담당자 차례를 반려 · 이력 forId · forName(대리 — 원 담당자)', async () => {
      const id = await modelDoc();
      const before = await getDoc('tda2', id);
      expect(before.step).toBe('da');
      // 모델 반영 포트(작업 버전 되돌리기)는 이 시험의 관심 밖 — 판정 · 이력만 본다(approvals-g6f11과 같은 방식)
      const svc = api.app.get(ApprovalsService) as unknown as { model: ModelEffectsPort };
      const real = svc.model;
      svc.model = { ...real, backToEdit: async () => ({ ver: 1 }) } as ModelEffectsPort;
      let r: Reply;
      try {
        r = await req('POST', `/approvals/${id}/reject`, { who: 'tda2', ifMatch: before.rev, body: { why: '대리 반려' } });
      } finally {
        svc.model = real;
      }
      expect(r.status, r.raw).toBe(200);
      const h = (await getDoc('tda', id)).history.find((x) => x.act === 'reject')!;
      // [F-1439] 이력 문구 = 목업 940줄 ‘반려’(단계 접두 없음) — 화면이 forName으로 ‘ (대리 — 시험 tda)’를 붙인다
      expect(h).toMatchObject({ who: 'tda2', forId: 'tda', forName: '시험 tda', label: '반려' });
      const row = (await pg.db.select({ forId: H.forId }).from(H).where(and(eq(H.docId, id), eq(H.act, 'reject'))))[0]!;
      expect(row.forId).toBe('tda');
    });

    it('[BH-mypage-030][BH-approvals-111] 위임 끝 — 화면이 본 위임 id · rev만(다르면 409) · 감사 ‘결재 위임 끝’ · 그 뒤 대리 처리는 실행 순간 거절', async () => {
      const id = await modelDoc();
      const s = await delegOf('tda');
      const wrong = await req('POST', `/me/delegation/end?delegationId=${randomUUID()}`, { who: 'tda', ifMatch: s.current!.rev });
      expect([wrong.status, reason(wrong)]).toEqual([409, 'request_changed']);
      const stale = await req('POST', `/me/delegation/end?delegationId=${s.current!.id}`, { who: 'tda', ifMatch: s.current!.rev + 5 });
      expect([stale.status, stale.body.code]).toEqual([409, 'CONFLICT_STALE_REVISION']);
      const none = await req('POST', '/me/delegation/end?delegationId=x', { who: 'tda', ifMatch: 1 });
      expect([none.status, none.body.code]).toEqual([400, 'VALIDATION_MALFORMED']);
      const e = await endDeleg('tda');
      expect(e.status, e.raw).toBe(200);
      expect(e.body).toMatchObject({ current: null });
      expect((await pg.db.select({ endKind: DL.endKind, endedBy: DL.endedBy }).from(DL).where(and(eq(DL.userId, 'tda'), eq(DL.toId, 'tda2'))))[0]).toEqual({ endKind: 'self', endedBy: 'tda' });
      expect((await acts('결재 위임 끝'))[0]).toMatchObject({ target: '시험 tda → 시험 tda2', actorId: 'tda' });
      const again = await req('POST', `/me/delegation/end?delegationId=${s.current!.id}`, { who: 'tda', ifMatch: s.current!.rev + 1 });
      expect(again.status).toBe(404);
      // 대리인은 이제 ERP 문서를 처리할 수 없다(실행 순간 canUserAct 재검사 — 404 존재 숨김이 아니라 403 + 대리 거절 사유, 상태 · rev 그대로)
      const before = await getDoc('tda', id);
      const r = await req('POST', `/approvals/${id}/reject`, { who: 'tda2', ifMatch: before.rev, body: { why: '대리 반려' } });
      expect([r.status, r.body.code, reason(r)], r.raw).toEqual([403, 'FORBIDDEN', 'not_delegated']);
      expect(r.body.message).toBe(`지금 역할(DA)로는 ${id}의 DA 승인 단계를 처리할 수 없습니다 — ${PROXY_DENY_TEXT.not_delegated}`);
      expect((r.body.detail as { step?: string }).step).toBe('da');
      const after = await getDoc('tda', id);
      expect([after.step, after.rev, after.history.length]).toEqual(['da', before.rev, before.history.length]);
      // 위임을 받은 적 없는 사람에게는 그대로 존재 숨김(404) — 대리 거절 구분은 원 담당자가 볼 수 있는 문서에서만
      const stranger = await req('POST', `/approvals/${id}/reject`, { who: 'tdaout', ifMatch: before.rev, body: { why: '반려' } });
      expect(stranger.status).not.toBe(200);
      expect(reason(stranger)).not.toBe('not_delegated');
      expect(await pg.db.select().from(DL).where(and(eq(DL.userId, 'tda'), isNull(DL.endedAt)))).toEqual([]);
      // 위임이 끝난 뒤 새로 만들어진 문서 — 대리인이 한 번도 대리할 수 없었으므로 대리 맥락이 아니다 → 없는 문서와 똑같은 404(존재 숨김, TP4202-R02)
      const fresh = await modelDoc();
      const fb = await getDoc('tda', fresh);
      const late = await req('POST', `/approvals/${fresh}/reject`, { who: 'tda2', ifMatch: fb.rev, body: { why: '대리 반려' } });
      const ghost = await req('POST', '/approvals/REQ-2026-9999/reject', { who: 'tda2', ifMatch: fb.rev, body: { why: '대리 반려' } });
      expect(ghost.status).toBe(404);
      expect([late.status, late.body], late.raw).toEqual([404, ghost.body]);
      const fa = await getDoc('tda', fresh);
      expect([fa.step, fa.rev, fa.history.length]).toEqual(['da', fb.rev, fb.history.length]);
    });

    it('[R-08][BH-approvals-111] 같은 잠금 규칙(29-rbac-r2:88) — 위임 끝내기가 사용자 잠금을 쥔 채 먼저 커밋되면 대리 반려는 기다렸다가 끝난 위임으로 다시 판정 → 403 · 상태 그대로', async () => {
      expect((await setDeleg('tda', 'tda2')).status).toBe(200);
      const id = await modelDoc();
      const before = await getDoc('tda2', id);
      expect(before.actions?.reject).toBeTruthy();
      const svc = api.app.get(ApprovalsService) as unknown as { model: ModelEffectsPort };
      const real = svc.model;
      svc.model = { ...real, backToEdit: async () => ({ ver: 1 }) } as ModelEffectsPort;
      let pending: Promise<Reply> | undefined;
      try {
        // 위임 끝내기(me.service endDelegation)와 같은 순서 — 사용자 잠금(IAM_USERS_LOCK_KEY) → 위임 행 닫기. 커밋 전에 대리 반려가 들어온다
        await pg.owner.db.transaction(async (tx) => {
          await tx.execute(sql`select pg_advisory_xact_lock(${IAM_USERS_LOCK_KEY}::bigint)`);
          await tx.update(DL).set({ endedAt: new Date(), endedBy: 'tda', endKind: 'self', rev: sql`${DL.rev} + 1` }).where(and(eq(DL.userId, 'tda'), isNull(DL.endedAt)));
          pending = req('POST', `/approvals/${id}/reject`, { who: 'tda2', ifMatch: before.rev, body: { why: '경합 대리 반려' } });
          await new Promise((res) => setTimeout(res, 600));
        });
        const r = await pending!;
        expect([r.status, r.body.code, reason(r)], r.raw).toEqual([403, 'FORBIDDEN', 'not_delegated']);
      } finally {
        svc.model = real;
      }
      const after = await getDoc('tda', id);
      expect([after.step, after.rev, after.history.length]).toEqual(['da', before.rev, before.history.length]);
      expect(await pg.db.select().from(H).where(and(eq(H.docId, id), eq(H.act, 'reject')))).toEqual([]);
    });

    it('[R-08][BH-approvals-111] 실행 취소로 단계에 복귀한 시각 = 단계 재진입(TP4202-R02) — 위임 끝난 뒤 복귀 → 없는 문서와 같은 404 · 위임 중 복귀 → 403 대리 거절', async () => {
      const svc = api.app.get(ApprovalsService) as unknown as { model: ModelEffectsPort };
      const real = svc.model;
      // 모델 반영 포트(버전 되돌리기)는 관심 밖 — 단계 이동 이력과 판정만 본다
      svc.model = { ...real, recheckBeforeConfirm: async () => ({ ok: true }), backToEdit: async () => ({ ver: 1 }), backToReview: async () => true } as ModelEffectsPort;
      const approveThenUndo = async (id: string) => {
        const a = await req('POST', `/approvals/${id}/approve`, { who: 'tda', ifMatch: (await getDoc('tda', id)).rev, body: {} });
        expect(a.status, a.raw).toBe(200);
        expect((a.body as { step: string }).step).toBe('final');
        const u = await req('POST', `/approvals/${id}/undo`, { who: 'tda', ifMatch: (a.body as { rev: number }).rev });
        expect(u.status, u.raw).toBe(200);
        expect((u.body as { step: string }).step).toBe('da');
      };
      try {
        // ① 위임 중에 DA 단계에 배정(신청) → DA 승인으로 넘김 → 위임 끝 → 그 뒤 실행 취소로 DA 단계에 복귀: 대리인은 복귀한 차례를 대리한 적이 없다 → 404
        expect((await setDeleg('tda', 'tda2')).status).toBe(200);
        const late = await modelDoc();
        const a = await req('POST', `/approvals/${late}/approve`, { who: 'tda', ifMatch: (await getDoc('tda', late)).rev, body: {} });
        expect(a.status, a.raw).toBe(200);
        expect((a.body as { step: string }).step).toBe('final');
        expect((await endDeleg('tda')).status).toBe(200);
        await new Promise((res) => setTimeout(res, 20));
        const u = await req('POST', `/approvals/${late}/undo`, { who: 'tda', ifMatch: (a.body as { rev: number }).rev });
        expect(u.status, u.raw).toBe(200);
        const lb = await getDoc('tda', late);
        expect([lb.step, lb.history.map((x) => x.act)]).toEqual(['da', ['submit', 'approve', 'final_unassigned', 'undo']]);
        const r = await req('POST', `/approvals/${late}/reject`, { who: 'tda2', ifMatch: lb.rev, body: { why: '대리 반려' } });
        const ghost = await req('POST', '/approvals/REQ-2026-9999/reject', { who: 'tda2', ifMatch: lb.rev, body: { why: '대리 반려' } });
        expect(ghost.status).toBe(404);
        expect([r.status, r.body], r.raw).toEqual([404, ghost.body]);
        const la = await getDoc('tda', late);
        expect([la.step, la.rev, la.history.length]).toEqual(['da', lb.rev, lb.history.length]);

        // ② 위임 중에 실행 취소로 복귀 → 그 뒤 위임 끝: 대리할 수 있던 차례 → 403 대리 거절 · 사유 · 상태 그대로
        expect((await setDeleg('tda', 'tda2')).status).toBe(200);
        const inside = await modelDoc();
        await approveThenUndo(inside);
        expect((await endDeleg('tda')).status).toBe(200);
        const ib = await getDoc('tda', inside);
        const d = await req('POST', `/approvals/${inside}/reject`, { who: 'tda2', ifMatch: ib.rev, body: { why: '대리 반려' } });
        expect([d.status, d.body.code, reason(d)], d.raw).toEqual([403, 'FORBIDDEN', 'not_delegated']);
        expect(d.body.message).toBe(`지금 역할(DA)로는 ${inside}의 DA 승인 단계를 처리할 수 없습니다 — ${PROXY_DENY_TEXT.not_delegated}`);
        expect((d.body.detail as { step?: string }).step).toBe('da');
        const ia = await getDoc('tda', inside);
        expect([ia.step, ia.rev, ia.history.length]).toEqual(['da', ib.rev, ib.history.length]);
      } finally {
        svc.model = real;
      }
    });

    it('[R-08][BH-approvals-111] 실행 취소가 문서 잠금을 기다리는 사이 위임이 먼저 끝나면 — 복귀 시각 = 잠금을 얻은 뒤(트랜잭션 시작이 아님) → 대리인은 없는 문서와 같은 404(TP4202-R02)', async () => {
      const svc = api.app.get(ApprovalsService) as unknown as { model: ModelEffectsPort };
      const real = svc.model;
      svc.model = { ...real, recheckBeforeConfirm: async () => ({ ok: true }), backToEdit: async () => ({ ver: 1 }), backToReview: async () => true } as ModelEffectsPort;
      // 실행 취소 트랜잭션이 이 시험의 문서 행 잠금(FOR UPDATE)에 막혀 기다리는 중인지 — 잠금을 쥔 연결(holder)이 막고 있는 세션
      const waitBlocked = async (holder: number) => {
        for (let i = 0; i < 100; i++) {
          const { rows } = await pg.owner.pool.query<{ n: number }>(`select count(*)::int as n from (select distinct pid from pg_locks where not granted) w where $1 = any(pg_blocking_pids(w.pid))`, [holder]);
          if (rows[0]!.n > 0) return;
          await new Promise((res) => setTimeout(res, 50));
        }
        throw new Error('실행 취소가 문서 잠금을 기다리지 않았습니다');
      };
      try {
        // 위임 중에 DA 승인으로 넘김(final 단계)
        expect((await setDeleg('tda', 'tda2')).status).toBe(200);
        const id = await modelDoc();
        const a = await req('POST', `/approvals/${id}/approve`, { who: 'tda', ifMatch: (await getDoc('tda', id)).rev, body: {} });
        expect(a.status, a.raw).toBe(200);
        expect((a.body as { step: string }).step).toBe('final');
        let pending: Promise<Reply> | undefined;
        // 문서 행을 쥔 채 실행 취소를 보냄(트랜잭션 시작 = 위임 중) → 잠금 대기 중 위임 끝내기 확정 → 잠금을 놓으면 실행 취소 확정
        await pg.owner.db.transaction(async (tx) => {
          await tx.select({ id: D.id }).from(D).where(eq(D.id, id)).for('update');
          const holder = ((await tx.execute(sql`select pg_backend_pid() as pid`)).rows[0] as { pid: number }).pid;
          pending = req('POST', `/approvals/${id}/undo`, { who: 'tda', ifMatch: (a.body as { rev: number }).rev });
          await waitBlocked(holder);
          expect((await endDeleg('tda')).status).toBe(200);
          await new Promise((res) => setTimeout(res, 20));
        });
        const u = await pending!;
        expect(u.status, u.raw).toBe(200);
        const lb = await getDoc('tda', id);
        expect([lb.step, lb.history.map((x) => x.act)]).toEqual(['da', ['submit', 'approve', 'final_unassigned', 'undo']]);
        const r = await req('POST', `/approvals/${id}/reject`, { who: 'tda2', ifMatch: lb.rev, body: { why: '대리 반려' } });
        const ghost = await req('POST', '/approvals/REQ-2026-9999/reject', { who: 'tda2', ifMatch: lb.rev, body: { why: '대리 반려' } });
        expect(ghost.status).toBe(404);
        expect([r.status, r.body], r.raw).toEqual([404, ghost.body]);
        const la = await getDoc('tda', id);
        expect([la.step, la.rev, la.history.length]).toEqual(['da', lb.rev, lb.history.length]);
      } finally {
        svc.model = real;
      }
    });

    it('[R-08][BH-approvals-111] 위임 종료 · 단계 진입이 같은 밀리초 안이면 DB 정밀도(마이크로초)로 비교 — 종료가 진입보다 먼저 → 없는 문서와 같은 404 · 뒤 → 403 대리 거절(TP4202-R02)', async () => {
      const svc = api.app.get(ApprovalsService) as unknown as { model: ModelEffectsPort };
      const real = svc.model;
      svc.model = { ...real, recheckBeforeConfirm: async () => ({ ok: true }), backToEdit: async () => ({ ver: 1 }), backToReview: async () => true } as ModelEffectsPort;
      try {
        // 위임 중에 DA 승인 → 실행 취소로 DA 단계 복귀 → 위임 끝(실제 API 경로)
        expect((await setDeleg('tda', 'tda2')).status).toBe(200);
        const id = await modelDoc();
        const a = await req('POST', `/approvals/${id}/approve`, { who: 'tda', ifMatch: (await getDoc('tda', id)).rev, body: {} });
        expect(a.status, a.raw).toBe(200);
        const u = await req('POST', `/approvals/${id}/undo`, { who: 'tda', ifMatch: (a.body as { rev: number }).rev });
        expect(u.status, u.raw).toBe(200);
        expect((await endDeleg('tda')).status).toBe(200);
        const [undo] = await pg.owner.db.select({ id: H.id }).from(H).where(and(eq(H.docId, id), eq(H.act, 'undo')));
        const [dl] = await pg.owner.db.select({ id: DL.id }).from(DL).where(and(eq(DL.userId, 'tda'), eq(DL.toId, 'tda2'))).orderBy(desc(DL.createdAt)).limit(1);
        // 시각 고정 — 복귀(단계 진입) = 밀리초 경계 B + 0.8ms(B = 복귀 시각을 밀리초로 올림 — 앞 이력 순서 유지), 위임 종료 = B + offset(같은 밀리초 안)
        await pg.owner.db.execute(sql`update appr.doc_history set at = date_trunc('milliseconds', at) + interval '1800 microseconds' where id = ${undo!.id}`);
        const pin = async (endOffsetUs: number) => {
          await pg.owner.db.execute(sql`update iam.delegations set ended_at = (select date_trunc('milliseconds', at) from appr.doc_history where id = ${undo!.id}) + make_interval(secs => ${endOffsetUs}::float8 / 1000000) where id = ${dl!.id}`);
          const { rows } = await pg.owner.pool.query<{ before: boolean; same_ms: boolean }>(
            `select d.ended_at < h.at as before, date_trunc('milliseconds', d.ended_at) = date_trunc('milliseconds', h.at) as same_ms from iam.delegations d, appr.doc_history h where d.id = $1 and h.id = $2`, [dl!.id, undo!.id]);
          return rows[0]!;
        };
        // ① 종료(B + 0.3ms)가 진입(B + 0.8ms)보다 먼저 — 대리인은 복귀한 차례를 대리한 적이 없다 → 404(존재 숨김)
        expect(await pin(300)).toEqual({ before: true, same_ms: true });
        const lb = await getDoc('tda', id);
        expect([lb.step, lb.history.map((x) => x.act)]).toEqual(['da', ['submit', 'approve', 'final_unassigned', 'undo']]);
        const r = await req('POST', `/approvals/${id}/reject`, { who: 'tda2', ifMatch: lb.rev, body: { why: '대리 반려' } });
        const ghost = await req('POST', '/approvals/REQ-2026-9999/reject', { who: 'tda2', ifMatch: lb.rev, body: { why: '대리 반려' } });
        expect(ghost.status).toBe(404);
        expect([r.status, r.body], r.raw).toEqual([404, ghost.body]);
        const la = await getDoc('tda', id);
        expect([la.step, la.rev, la.history.length]).toEqual(['da', lb.rev, lb.history.length]);
        // ② 반대 경계 — 종료(B + 0.9ms)가 진입보다 뒤(같은 밀리초): 대리할 수 있던 차례 → 403 대리 거절 · 상태 그대로
        expect(await pin(900)).toEqual({ before: false, same_ms: true });
        const d = await req('POST', `/approvals/${id}/reject`, { who: 'tda2', ifMatch: lb.rev, body: { why: '대리 반려' } });
        expect([d.status, d.body.code, reason(d)], d.raw).toEqual([403, 'FORBIDDEN', 'not_delegated']);
        expect(d.body.message).toBe(`지금 역할(DA)로는 ${id}의 DA 승인 단계를 처리할 수 없습니다 — ${PROXY_DENY_TEXT.not_delegated}`);
        const ld = await getDoc('tda', id);
        expect([ld.step, ld.rev, ld.history.length]).toEqual(['da', lb.rev, lb.history.length]);
      } finally {
        svc.model = real;
      }
    });

    it('[F-1466][BH-mypage-029] 기간이 모두 지난 위임 저장 — 상태는 위임 중(active)이 아니라 예약(목업 mypage 302 · 303줄 delegActive = 기간 안) · 판정 날짜 = DB 시각(KST)', async () => {
      const dbDay = async (off: number) => ((await pg.owner.pool.query<{ d: string }>(`select to_char((now() at time zone 'Asia/Seoul')::date + $1::int, 'YYYY-MM-DD') as d`, [off])).rows[0]!.d);
      const [d3, d1, d0, p1] = [await dbDay(-3), await dbDay(-1), await dbDay(0), await dbDay(1)];
      const past = await setDeleg('tda3', 'tda2', d3, d1);
      expect(past.status, past.raw).toBe(200);
      expect(past.body).toMatchObject({ current: { from: d3, until: d1, state: 'scheduled' } });
      expect((await delegOf('tda3')).current).toMatchObject({ from: d3, until: d1, state: 'scheduled' });
      // 경계 — 오늘 하루(시작 = 끝 = 오늘)는 위임 중, 내일 시작은 예약
      expect((await setDeleg('tda3', 'tda2', d0, d0)).body).toMatchObject({ current: { from: d0, until: d0, state: 'active' } });
      expect((await setDeleg('tda3', 'tda2', p1, p1)).body).toMatchObject({ current: { from: p1, until: p1, state: 'scheduled' } });
      expect((await endDeleg('tda3')).status).toBe(200);
    });
  });

  describe('감리 감사 조회 범위(F-003 서버 몫)', () => {
    it('[F-003][BH-audit-003][BH-audit-001] 감리 = 기관 관리 기록 · 담당 밖 시스템 · 승인 완료가 아닌 문서 기록 제외 + 응답 scope · 전체 범위는 모두 · 조회만은 403', async () => {
      const ins = (v: { act: string; target: string; kind?: 'admin' | 'work'; sysCode?: string | null }) =>
        pg.owner.db.insert(AE).values({ actorId: 'tadm', actorName: '관리자', act: v.act, target: v.target, why: 'F-003', kind: v.kind ?? 'work', sysCode: v.sysCode ?? null } as never);
      const doc = async (id: string, step: string) => pg.owner.db.insert(D).values({ id, type: 'dict', step, line: ['da', 'final'], systemCode: null, policyVer: 0, req: 'tmod', cc: [], key: `dict:${id}`, title: id, why: 'F-003', doneAt: step === 'da' ? null : new Date() } as never);
      await doc('AUD-DONE', 'done');
      await doc('AUD-REJ', 'rejected');
      await doc('AUD-RUN', 'da');
      await ins({ act: 'DA 승인', target: '완료 문서(AUD-DONE)', sysCode: 'ERP' });
      await ins({ act: '반려', target: '반려 문서(AUD-REJ)', sysCode: 'ERP' });
      await ins({ act: 'DA 승인', target: '진행 문서(AUD-RUN)', sysCode: 'ERP' });
      await ins({ act: '내려받기 — DDL', target: 'ERP 영역', sysCode: 'ERP' });
      await ins({ act: '내려받기 — DDL', target: 'RQMS 영역', sysCode: 'RQMS' });
      await ins({ act: '설정 변경 — 결재선', target: '기관·시스템 설정', kind: 'admin' });
      const a = await req('GET', '/audit/events?period=all&limit=200', { who: 'taud' });
      expect(a.status, a.raw).toBe(200);
      const targets = (a.body.items as Array<{ target: string }>).map((x) => x.target);
      expect(targets).toContain('완료 문서(AUD-DONE)');
      expect(targets).toContain('ERP 영역');
      for (const hidden of ['반려 문서(AUD-REJ)', '진행 문서(AUD-RUN)', 'RQMS 영역', '기관·시스템 설정']) expect(targets, hidden).not.toContain(hidden);
      expect(a.body.scope).toEqual({ kind: 'auditor', systems: ['ERP'] });
      const all = await req('GET', '/audit/events?period=all&limit=200', { who: 'tadm' });
      expect(all.body.scope).toEqual({ kind: 'all', systems: null });
      const allT = (all.body.items as Array<{ target: string }>).map((x) => x.target);
      for (const t of ['반려 문서(AUD-REJ)', 'RQMS 영역', '기관·시스템 설정']) expect(allT).toContain(t);
      expect((await req('GET', '/audit/events', { who: 'tview' })).status).toBe(403);
    });

    it('[F-003][BH-audit-003][F-195] 실제 결재 API가 남긴 감사 행(sys_code 없음)도 연결된 문서의 시스템으로 — 감리 목록 · 내보내기에 담당 밖(RQMS) 승인 완료 문서 기록 없음, 담당 안(ERP) 있음 · 내보내기 = 목록과 같은 범위 · 필터 · 내보내기 감사 1행 · 조회만 403', async () => {
      const svc = api.app.get(ApprovalsService) as unknown as { model: ModelEffectsPort };
      const real = svc.model;
      svc.model = { ...real, recheckBeforeConfirm: async () => ({ ok: true }), confirm: async () => ({ ver: 1 }) } as ModelEffectsPort;
      const rq = await modelDoc('RQMS', ['da']);
      const erp = await modelDoc('ERP', ['da']);
      try {
        for (const [who, id] of [['tda2', rq], ['tda3', erp]] as const) {
          const d = await getDoc(who, id);
          const r = await req('POST', `/approvals/${id}/approve`, { who, ifMatch: d.rev, body: {} });
          expect(r.status, r.raw).toBe(200);
          expect((await getDoc(who, id)).step).toBe('done');
        }
      } finally {
        svc.model = real;
      }
      const ofDoc = (id: string) => (x: string) => x.endsWith(`(${id})`);
      const raw = await pg.owner.db.select({ target: AE.target, sysCode: AE.sysCode }).from(AE);
      expect(raw.filter((x) => ofDoc(rq)(x.target)).length).toBeGreaterThan(0);
      expect(raw.filter((x) => ofDoc(rq)(x.target)).every((x) => x.sysCode === null)).toBe(true);
      const a = await req('GET', '/audit/events?period=all&limit=200', { who: 'taud' });
      expect(a.status, a.raw).toBe(200);
      const targets = (a.body.items as Array<{ target: string }>).map((x) => x.target);
      expect(targets.some(ofDoc(erp))).toBe(true);
      expect(targets.filter(ofDoc(rq))).toEqual([]);
      // 전체 범위(관리자)에는 RQMS 문서 기록도 있다
      const all = (await req('GET', '/audit/events?period=all&limit=200', { who: 'tadm' })).body.items as Array<{ target: string }>;
      expect(all.map((x) => x.target).some(ofDoc(rq))).toBe(true);

      // 내보내기 — 목록과 같은 쿼리 · 같은 범위(같은 판정 함수)
      const ex = await req('GET', '/audit/events/export?period=all', { who: 'taud' });
      expect(ex.status, ex.raw).toBe(200);
      expect(String(ex.headers['content-type'])).toContain('text/csv');
      expect(String(ex.headers['content-disposition'])).toContain(`${a.body.counts && (a.body.counts as { matched: number }).matched}`);
      const lines = ex.raw.replace(/^\ufeff/, '').trimEnd().split('\r\n');
      expect(lines[0]).toContain('필터: 전체 기간');
      expect(lines.length - 2).toBe((a.body.counts as { matched: number }).matched);
      expect(ex.raw).toContain(`(${erp})`);
      for (const hidden of [`(${rq})`, '반려 문서(AUD-REJ)', '진행 문서(AUD-RUN)', 'RQMS 영역', '기관·시스템 설정']) expect(ex.raw, hidden).not.toContain(hidden);
      // 같은 필터 — 종류 · 검색어가 목록과 같게 걸린다
      const fa = await req('GET', `/audit/events?period=all&limit=200&q=${encodeURIComponent(erp)}`, { who: 'taud' });
      const fx = await req('GET', `/audit/events/export?period=all&q=${encodeURIComponent(erp)}`, { who: 'taud' });
      expect(fx.raw.replace(/^\ufeff/, '').trimEnd().split('\r\n').length - 2).toBe((fa.body.counts as { matched: number }).matched);
      expect(fx.raw.replace(/^\ufeff/, '').split('\r\n')[0]).toContain(`검색 ‘${erp}’`);
      // 내보내기 자체를 감사에 남긴다(누가 · 어떤 필터 · 행 수) — 두 번 내보냈으니 2행
      const ea = await acts('내려받기 — 감사 로그');
      expect(ea).toHaveLength(2);
      expect(ea[1]).toMatchObject({ actorId: 'taud', kind: 'work', target: `감사 로그 ${(a.body.counts as { matched: number }).matched}건` });
      expect(ea[1]!.why).toContain('전체 기간');
      expect(ea[0]!.why).toContain(`검색 ‘${erp}’`);
      // 조회만 = 403(가드 · 서비스 재검사), 잘못된 쿼리 = 400(목록과 같은 검사)
      expect((await req('GET', '/audit/events/export', { who: 'tview' })).status).toBe(403);
      expect((await req('GET', '/audit/events/export?period=7', { who: 'taud' })).status).toBe(400);
    });

    it('[F-003][BH-audit-003][F-195] 내보내기 감사 기록의 열람 범위 = 내보낸 사람의 조회 범위 — 전체 범위 · 다른 시스템 감리의 내보내기(검색어 · 건수)는 좁은 감리 목록 · CSV 어디에도 없음, 같은 범위는 보임(TP4202-R01)', async () => {
      const ex = async (who: string, q: string) => {
        const r = await req('GET', `/audit/events/export?period=all&q=${encodeURIComponent(q)}`, { who });
        expect(r.status, r.raw).toBe(200);
      };
      await ex('tadm', '전체범위비밀어');
      await ex('taud2', '다른감리비밀어');
      await ex('taud', '같은범위검색어');
      const rows = await acts('내려받기 — 감사 로그');
      expect(rows.find((x) => x.actorId === 'tadm')).toMatchObject({ kind: 'admin' });
      const seen = async (who: string) => {
        const l = await req('GET', '/audit/events?period=all&limit=200', { who });
        expect(l.status, l.raw).toBe(200);
        const items = l.body.items as Array<{ act: string; actor: { id: string | null } }>;
        const csv = await req('GET', '/audit/events/export?period=all', { who });
        expect(csv.status, csv.raw).toBe(200);
        return { items, text: JSON.stringify(items) + csv.raw };
      };
      const narrow = await seen('taud');
      for (const hidden of ['전체범위비밀어', '다른감리비밀어']) expect(narrow.text, hidden).not.toContain(hidden);
      expect(narrow.items.filter((x) => x.act === '내려받기 — 감사 로그').every((x) => x.actor.id === 'taud')).toBe(true);
      expect(narrow.text).toContain('같은범위검색어');
      const other = await seen('taud2');
      for (const hidden of ['전체범위비밀어', '같은범위검색어']) expect(other.text, hidden).not.toContain(hidden);
      expect(other.text).toContain('다른감리비밀어');
      // 전체 범위는 모두 본다
      const all = await seen('tadm');
      for (const t of ['전체범위비밀어', '다른감리비밀어', '같은범위검색어']) expect(all.text, t).toContain(t);
    });
  });

  describe('역할 · 시스템 변경 요청(role_change — F-1260 · D-123 ⑦ · D-144 ③ ④)', () => {
    type MyRole = { pending: { id: string; rev: number; title: string; kind: string; status: string } | null; options: Array<{ key: string; label: string }> };
    const myRole = async (who: string) => (await req('GET', '/me/role-request', { who })).body as unknown as MyRole;

    it('[BH-mypage-015][BH-mypage-016] 선택지 — 내게 없는 역할 · 담당 아닌 조회 범위 안 시스템 · 역할 해제(외주는 범위 밖 시스템 선택지 없음)', async () => {
      const m = await myRole('tmod');
      expect(m.pending).toBeNull();
      expect(m.options.map((o) => o.key)).toEqual(['owner', 'da', 'admin', 'sys:RQMS', 'off']);
      expect(m.options.find((o) => o.key === 'sys:RQMS')!.label).toBe('담당 시스템 추가 — RQMS 시스템');
      expect((await myRole('tout')).options.map((o) => o.key)).not.toContain('sys:RQMS');
    });

    it('[BH-mypage-018][BH-mypage-020] 요청 → 대기 하나(둘째 409 pending_exists) · 감사 · Admin 알림 · 고를 수 없는 값 400 · 취소는 본 요청 id + rev', async () => {
      const bad = await req('POST', '/me/role-request', { who: 'tmod', idem: true, body: { want: 'role', role: 'admin', why: ' ' } });
      expect([bad.status, bad.body.code, bad.body.field]).toEqual([400, 'VALIDATION_REQUIRED_INPUT', 'why']);
      const no = await req('POST', '/me/role-request', { who: 'tmod', idem: true, body: { want: 'system', system: 'ERP', why: '이미 담당' } });
      expect([no.status, no.body.code, no.body.field]).toEqual([400, 'VALIDATION_REQUIRED_SELECT', 'want']);
      const r = await req('POST', '/me/role-request', { who: 'tmod', idem: true, body: { want: 'role', role: 'da', why: '감사 로그 화면 사용 필요' } });
      expect(r.status, r.raw).toBe(201);
      expect(r.body).toMatchObject({ request: { kind: 'role_change', status: 'wait', title: '역할 · 담당 변경 요청 — 시험 tmod: DA 추가', target: 'tmod' } });
      expect(r.body.confirmers).toBeGreaterThanOrEqual(1);
      // 감사 = org-contract orgCreateMyRoleRequest ‘역할 · 담당 변경 요청’(T-P4-203 수정 2 — ‘관리 변경 확인 요청’이 아님)
      const no1 = (r.body.request as { no: string }).no;
      expect((await acts('역할 · 담당 변경 요청'))[0]).toMatchObject({ kind: 'admin', actorId: 'tmod', target: '역할 · 담당 변경 요청 — 시험 tmod: DA 추가', why: `${no1} · 감사 로그 화면 사용 필요` });
      expect((await acts('관리 변경 확인 요청')).filter((x) => x.actorId === 'tmod')).toEqual([]);
      const dup = await req('POST', '/me/role-request', { who: 'tmod', idem: true, body: { want: 'off', why: '둘째' } });
      expect([dup.status, reason(dup)]).toEqual([409, 'pending_exists']);
      expect((await pg.db.select({ title: N.title }).from(N).where(eq(N.userId, 'tadm'))).map((x) => x.title)).toContain('역할 · 담당 변경 요청 — 시험 tmod: DA 추가');
      const p = (await myRole('tmod')).pending!;
      const wrong = await req('POST', `/me/role-request/withdraw?requestId=${randomUUID()}`, { who: 'tmod', ifMatch: p.rev });
      expect([wrong.status, reason(wrong)]).toEqual([409, 'request_changed']);
      const w = await req('POST', `/me/role-request/withdraw?requestId=${p.id}`, { who: 'tmod', ifMatch: p.rev });
      expect(w.status, w.raw).toBe(200);
      expect(w.body).toMatchObject({ status: 'withdrawn' });
      expect((await acts('역할 · 담당 변경 요청 취소'))[0]).toMatchObject({ actorId: 'tmod' });
      expect((await myRole('tmod')).pending).toBeNull();
    });

    it('[TP4201-05][D-144] 확인 — 반영 전 409 not_applied(대기 그대로) · Admin이 설정에서 반영한 뒤 확인하면 ok(역할을 다시 바꾸지 않음)', async () => {
      const r = await req('POST', '/me/role-request', { who: 'tmod', idem: true, body: { want: 'role', role: 'da', why: '결재 참여' } });
      expect(r.status, r.raw).toBe(201);
      const id = (r.body.request as { id: string }).id;
      const c1 = await req('POST', `/admin-requests/${id}/confirm`, { who: 'tadm', ifMatch: 1 });
      expect([c1.status, c1.body.code, reason(c1), (c1.body.detail as { status?: string }).status]).toEqual([409, 'CONFLICT_STATE', 'not_applied', 'wait']);
      expect((await pg.db.select({ status: AR.status }).from(AR).where(eq(AR.id, id)))[0]!.status).toBe('wait');
      // Admin이 설정 › 사용자에서 반영(여기서는 같은 결과를 DB에 — 역할 저장 경로는 iam 시험이 본다)
      await pg.db.insert(UR).values({ userId: 'tmod', role: 'da' });
      const c2 = await req('POST', `/admin-requests/${id}/confirm`, { who: 'tadm', ifMatch: 1 });
      expect(c2.status, c2.raw).toBe(200);
      expect(c2.body).toMatchObject({ applied: true, request: { status: 'ok' } });
      expect((await pg.db.select({ r: UR.role }).from(UR).where(eq(UR.userId, 'tmod'))).map((x) => x.r).sort()).toEqual(['da', 'modeler']);
      expect((await acts('역할 · 담당 변경 요청 처리함'))[0]).toMatchObject({ actorId: 'tadm' });
    });

    it('[BH-mypage-021][D-144] 존재 숨김 — 외주(조회 범위 = 담당)의 범위 밖 · 없는 시스템 요청은 같은 모양(제목은 넣은 코드 그대로)', async () => {
      const a = await req('POST', '/me/role-request', { who: 'tout', idem: true, body: { want: 'system', system: 'RQMS', why: 'RQMS 모델 편집 필요' } });
      expect(a.status, a.raw).toBe(201);
      const ta = (a.body.request as { title: string }).title;
      expect(ta).toBe('역할 · 담당 변경 요청 — 시험 tout: 담당 시스템 추가 — RQMS');
      const p = (await myRole('tout')).pending!;
      expect((await req('POST', `/me/role-request/withdraw?requestId=${p.id}`, { who: 'tout', ifMatch: p.rev })).status).toBe(200);
      const b = await req('POST', '/me/role-request', { who: 'tout', idem: true, body: { want: 'system', system: 'ZZZ9', why: 'ZZZ9 모델 편집 필요' } });
      expect(b.status, b.raw).toBe(201);
      expect((b.body.request as { title: string }).title).toBe('역할 · 담당 변경 요청 — 시험 tout: 담당 시스템 추가 — ZZZ9');
    });
  });

  describe('사업 기간 미리보기 · 운영 목표 · 인계 act', () => {
    it('[F-1365] 사업 기간 미리보기 — 종료일이 같은 외주 · 감리 계정 수 · settings만(모델러 403) · 없는 사업 404', async () => {
      const c = await req('POST', '/projects', { who: 'tadm', idem: true, body: { name: '기간', vendor: '용역사', kind: 'out', from: '2026-01-01', to: '2026-12-31', systems: ['ERP'] } });
      expect(c.status, c.raw).toBe(201);
      const pj = c.body.id as string;
      await pg.db.update(U).set({ projectId: pj, until: '2026-12-31' }).where(eq(U.id, 'tout'));
      const r = await req('GET', `/projects/${pj}/period-plan`, { who: 'tadm' });
      expect(r.status, r.raw).toBe(200);
      expect(r.body).toMatchObject({ project: pj, rev: 1, to: '2026-12-31', usersFollow: 1 });
      expect((await req('GET', `/projects/${pj}/period-plan`, { who: 'tmod' })).status).toBe(403);
      expect((await req('GET', '/projects/NOPE/period-plan', { who: 'tadm' })).status).toBe(404);
      await pg.db.update(U).set({ projectId: null, until: '2099-12-31' }).where(eq(U.id, 'tout'));
    });

    it('[F-1357][BH-settings-025][BH-settings-039] 운영 목표 — 응답에 늘 있고(기본 90 · 3) 저장하면 새 판 · 감사 ‘설정 변경 — 운영 목표’ · 범위 밖 400 · 정책 확인으로 새 판이 생겨도 유지', async () => {
      const p0 = (await req('GET', '/approval-policy', { who: 'tadm' })).body as { ver: number; finalDict: boolean; selfAppr: boolean; goalPct: number; slaDays: number };
      expect([p0.goalPct, p0.slaDays]).toEqual([90, 3]);
      const bad = await req('PUT', '/approval-policy', { who: 'tadm', ifMatch: p0.ver, body: { finalDict: p0.finalDict, selfAppr: p0.selfAppr, why: '목표', slaDays: 31 } });
      expect([bad.status, bad.body.code, bad.body.field]).toEqual([400, 'VALIDATION_FORMAT', 'slaDays']);
      const r = await req('PUT', '/approval-policy', { who: 'tadm', ifMatch: p0.ver, body: { finalDict: p0.finalDict, selfAppr: p0.selfAppr, why: '목표 조정', goalPct: 95, slaDays: 5 } });
      expect(r.status, r.raw).toBe(200);
      expect(r.body).toMatchObject({ ver: p0.ver + 1, goalPct: 95, slaDays: 5 });
      expect((await acts('설정 변경 — 운영 목표'))[0]).toMatchObject({ why: '운영 목표: 준수율 90% → 95% · 결재 기한 3일 → 5일 — 목표 조정', kind: 'admin' });
      // 다른 칸만 저장(조이기 — 바로 적용)해도 운영 목표는 그대로
      const r2 = await req('PUT', '/approval-policy', { who: 'tadm', ifMatch: p0.ver + 1, body: { finalDict: p0.finalDict, selfAppr: false, why: '자기 승인 끄기' } });
      expect(r2.status, r2.raw).toBe(200);
      const p2 = (await req('GET', '/approval-policy', { who: 'tadm' })).body;
      expect([p2.goalPct, p2.slaDays]).toEqual([95, 5]);
    });

    it('[F-1372][D-135] 사업 종료 인계 — 진행 중 신청의 인계 이력 act = handover(라벨 인계)', async () => {
      const c = await req('POST', '/projects', { who: 'tadm', idem: true, body: { name: '종료', vendor: '용역사', kind: 'out', from: '2026-01-01', to: '2099-12-31', systems: ['ERP'] } });
      const pj = c.body.id as string;
      await addUser(pg.db, { id: 'their', roles: ['modeler'] }); // 인수자 — 내부 모델러 · ERP 담당 · 결재선 밖(rules isProjectHeir)
      await pg.db.update(U).set({ name: '시험 their' }).where(eq(U.id, 'their'));
      await pg.db.insert(schema.userSystems).values({ userId: 'their', systemCode: 'ERP' });
      await addUser(pg.db, { id: 'tleave', roles: ['modeler'] });
      await pg.db.update(U).set({ name: '시험 tleave', kind: 'out', until: '2099-12-31', projectId: pj }).where(eq(U.id, 'tleave'));
      await pg.db.insert(schema.userSystems).values({ userId: 'tleave', systemCode: 'ERP' });
      await pg.owner.db.insert(D).values({ id: 'HND-1', type: 'dict', step: 'da', line: ['da', 'final'], systemCode: null, policyVer: 0, req: 'tleave', cc: [], key: 'dict:HND-1', title: '인계 문서', why: '인계' } as never);
      await pg.owner.db.insert(H).values({ docId: 'HND-1', step: 'da', act: 'submit', who: 'tleave', why: '인계' });
      const plan = await req('GET', `/projects/${pj}/close-plan`, { who: 'tadm' });
      expect(plan.status, plan.raw).toBe(200);
      const close = await req('POST', `/projects/${pj}/close`, { who: 'tadm', idem: true, ifMatch: (plan.body.project as { rev: number }).rev, body: { pick: ['tleave'], heir: 'their', why: '사업 종료' } });
      expect(close.status, close.raw).toBe(200);
      const h = await pg.db.select({ act: H.act, why: H.why, forId: H.forId }).from(H).where(eq(H.docId, 'HND-1')).orderBy(H.id);
      expect(h.map((x) => x.act)).toEqual(['submit', 'handover']);
      expect(h[1]!.why).toContain('인계 — 원래 신청자 시험 tleave(tleave) → 인수자');
      expect(h[1]!.forId).toBeNull();
      await login('their');
      const lbl = (await getDoc('their', 'HND-1')).history.find((x) => x.act === 'handover');
      expect(lbl?.label).toBe('인계');
    });
  });

  describe('조회만 · 외주 계정(S-17 서버 몫)', () => {
    // F-1485: 사전 이력(F-1467) · 결재 상세(TP4207b-02) 시험이 함께 쓰는 단어 · 완료 결재 문서 — 시험 하나만 골라 돌려도(-t) 있도록 공통 준비
    beforeAll(async () => {
      const q = (t: string, v: unknown[] = []) => pg.owner.pool.query(t, v);
      await q(`insert into dict.words (id, src, name, abbr, chosung, scope, target_system) values ('W-F1467', 'org', '범위이력단어', 'RHW', '', 'system', 'RQMS'), ('W-F1468', 'org', '범위이력단어2', 'RHW2', '', 'system', 'ERP')`);
      for (const [doc, item, sys, prev] of [['REQ-2026-1467', 'W-F1467', 'RQMS', 'ERP'], ['REQ-2026-1468', 'W-F1468', 'ERP', 'ERP']] as const) {
        // 외주 tout = 참조자(TP4207b-02 — 결재 상세에서도 같은 가림)
        await q(`insert into appr.documents (id, type, step, line, req, cc, key, title, why, done_at) values ($1, 'dict', 'done', '{da}', 'tmod', '{tout}', $1, '범위 이력', '사유', now())`, [doc]);
        await q(`insert into appr.doc_items (doc_id, key, seq, kind, op, item_id, item_ver, name, abbr, status, before, after) values ($1, 'w', 1, 'word', 'change', $2, 2, '범위이력단어', 'RHW', 'applied', $3, $4)`,
          [doc, item, JSON.stringify({ scope: 'system', targetSystem: prev }), JSON.stringify({ scope: 'system', targetSystem: sys, ver: 2 })]);
      }
    });

    it('[F-1237] 외주(조회 범위 = 담당)는 사전 상세 · 검색에서 범위 밖 시스템 코드(targetSystem)를 보지 않는다 — 내부 · 담당 안은 그대로', async () => {
      await pg.owner.pool.query(`insert into dict.domains (id, src, name, abbr, chosung, data_type, scope, target_system) values ('D-F1237', 'org', '범위시험V9', '', '', 'VARCHAR', 'system', 'RQMS'), ('D-F1238', 'org', '범위시험V8', '', '', 'VARCHAR', 'system', 'ERP')`);
      const out = await req('GET', '/dictionary/domain/D-F1237', { who: 'tout' });
      expect(out.status, out.raw).toBe(200);
      expect([out.body.scope, out.body.targetSystem]).toEqual(['system', null]);
      const own = await req('GET', '/dictionary/domain/D-F1238', { who: 'tout' });
      expect([own.body.scope, own.body.targetSystem]).toEqual(['system', 'ERP']);
      const inner = await req('GET', '/dictionary/domain/D-F1237', { who: 'tmod' });
      expect([inner.body.scope, inner.body.targetSystem]).toEqual(['system', 'RQMS']);
      const s = await req('GET', `/dictionary/search?kind=domain&q=${encodeURIComponent('범위시험')}`, { who: 'tout' });
      expect(s.status, s.raw).toBe(200);
      const got = Object.fromEntries((s.body.items as Array<{ id: string; targetSystem?: string | null }>).map((x) => [x.id, x.targetSystem]));
      expect(got).toMatchObject({ 'D-F1237': null, 'D-F1238': 'ERP' });
    });

    it('[F-1467][F-1237] 외주는 사전 상세 이력(history[].before · after)에서도 범위 밖 시스템 코드(targetSystem)를 보지 않는다 — 내부 · 담당 안은 그대로', async () => {
      const sysOf = (b: Record<string, unknown>) => (b.history as Array<{ before: { targetSystem?: unknown } | null; after: { targetSystem?: unknown } | null }>).map((h) => [h.before?.targetSystem, h.after?.targetSystem]);
      const out = await req('GET', '/dictionary/word/W-F1467', { who: 'tout' });
      expect(out.status, out.raw).toBe(200);
      expect(out.body.targetSystem).toBeNull();
      expect(sysOf(out.body)).toEqual([['ERP', null]]);
      expect(out.raw).not.toContain('RQMS');
      const own = await req('GET', '/dictionary/word/W-F1468', { who: 'tout' });
      expect(sysOf(own.body)).toEqual([['ERP', 'ERP']]);
      const inner = await req('GET', '/dictionary/word/W-F1467', { who: 'tmod' });
      expect(sysOf(inner.body)).toEqual([['ERP', 'RQMS']]);
      // 변경 내역(SC-16) 목록 · CSV의 칸별 전후도 같은 판정
      const chg = (who: string) => req('GET', `/dictionary/changes?q=${encodeURIComponent('범위이력단어')}`, { who });
      const sysField = (b: Record<string, unknown>) => (b.items as Array<{ itemId: string; fields: Array<{ label: string; before: string; after: string }> }>)
        .filter((i) => i.itemId === 'W-F1467').map((i) => i.fields.filter((fl) => fl.label === '대상 시스템').map((fl) => [fl.before, fl.after]));
      // 대상 행이 응답에 있는지 먼저(TP4207b-03 — 행이 빠지면 실패) · 범위 밖은 가리고 범위 안(W-F1468 ERP)은 그대로
      const sysOfRow = (b: Record<string, unknown>, id: string) => {
        const rows = (b.items as Array<{ itemId: string; fields: Array<{ label: string; before: string; after: string }> }>).filter((i) => i.itemId === id);
        expect(rows.length, `${id} 행`).toBe(1);
        return rows[0]!.fields.filter((fl) => fl.label === '대상 시스템').map((fl) => [fl.before, fl.after]);
      };
      const oc = await chg('tout');
      expect(oc.status, oc.raw).toBe(200);
      expect(oc.raw).not.toContain('RQMS');
      expect(sysOfRow(oc.body, 'W-F1467')).toEqual([['ERP', '']]);
      expect(sysOfRow(oc.body, 'W-F1468')).toEqual([]); // ERP → ERP — 바뀌지 않은 칸은 없다
      expect(sysField((await chg('tmod')).body)).toEqual([[['ERP', 'RQMS']]]);
      const csvOf = async (who: string) => {
        const r = await req('GET', `/dictionary/changes/export?q=${encodeURIComponent('범위이력단어')}`, { who });
        expect(r.status, r.raw).toBe(200);
        return { raw: r.raw, lines: r.raw.split(/\r?\n/).filter((l) => l.includes('W-F1467') && l.includes('대상 시스템')) };
      };
      const csvOut = await csvOf('tout');
      expect(csvOut.lines.length, 'CSV W-F1467 대상 시스템 줄').toBe(1);
      expect(csvOut.lines[0]).toContain('ERP');
      // TP4207b-03 — 대상 줄만이 아니라 외주 CSV 전체에 범위 밖 코드가 없어야 한다(다른 줄 노출도 실패)
      expect(csvOut.raw, '외주 CSV 전체').not.toContain('RQMS');
      const csvIn = await csvOf('tmod');
      expect(csvIn.lines.length).toBe(1);
      expect(csvIn.lines[0]).toContain('RQMS');      // 버전 엑셀(V2) — 내려받은 파일의 ‘대상 시스템’ 줄: 범위 밖은 값이 없어 줄이 빠지고(가림) 범위 안은 그대로
      const xlsxSys = async (who: string, id: string) => {
        const res = await api.app.inject({ method: 'GET', url: `/api/v1/dictionary/word/${id}/versions/2/xlsx`, cookies: { neodb_sid: ck[who]! } });
        expect(res.statusCode, res.body).toBe(200);
        const xml = zipText(res.rawPayload, 'xl/worksheets/sheet1.xml');
        const rows = [...xml.matchAll(/<row [^>]*>(.*?)<\/row>/g)].map((r) => [...r[1]!.matchAll(/<t[^>]*>(.*?)<\/t>|<v>(.*?)<\/v>/g)].map((c) => c[1] ?? c[2]!));
        expect(rows.some((r) => r[0] === '항목 ID' && r[1] === id), `${id} 엑셀 머리`).toBe(true);
        return { xml, sys: rows.filter((r) => r[0] === '대상 시스템').map((r) => r[1] ?? '') };
      };
      const xo = await xlsxSys('tout', 'W-F1467');
      expect(xo.xml).not.toContain('RQMS');
      expect(xo.sys).toEqual([]);
      expect((await xlsxSys('tout', 'W-F1468')).sys).toEqual(['ERP']);
      expect((await xlsxSys('tmod', 'W-F1467')).sys).toEqual(['RQMS']);
    });

    it('[TP4207b-02][F-1467][D-115] 외주 참조자는 완료된 사전 결재 상세(items[].before · after)에서도 범위 밖 시스템 코드를 보지 않는다 — 범위 안 사용자 · 범위 안 코드는 그대로', async () => {
      type It = { itemId: string; before: { targetSystem?: unknown } | null; after: { targetSystem?: unknown } | null };
      const docSys = async (who: string, id: string) => {
        const r = await req('GET', `/approvals/${id}`, { who });
        expect(r.status, r.raw).toBe(200);
        const items = r.body.items as It[];
        expect(items.length, `${id} 항목`).toBe(1);
        return { raw: r.raw, sys: items.map((x) => [x.before?.targetSystem, x.after?.targetSystem]) };
      };
      const out = await docSys('tout', 'REQ-2026-1467');
      expect(out.sys).toEqual([['ERP', null]]);
      expect(out.raw).not.toContain('RQMS');
      expect((await docSys('tout', 'REQ-2026-1468')).sys).toEqual([['ERP', 'ERP']]);
      expect((await docSys('tmod', 'REQ-2026-1467')).sys).toEqual([['ERP', 'RQMS']]);
    });

    it('[S-17][R-14] 조회만 계정은 산출물 내려받기 403(out.export 없음) — 감사 로그도 403', async () => {
      const area = (await req('POST', '/systems/ERP/areas', { who: 'tadm', idem: true, body: { name: '내려받기 영역' } })).body.id as string;
      const r = await req('POST', `/areas/${area}/exports`, { who: 'tview', idem: true, body: { kind: 'ddl', format: 'sql' } });
      expect([r.status, r.body.code]).toEqual([403, 'FORBIDDEN']);
    });
  });
  describe('[T-P4-APL] 감사 종류 · 행 꼬리 자료(F-1449 · F-1450) — 결재 이력 반려 문구(F-1439)', () => {
    type Item = { id: string; act: string; target: string; for: string | null; kind: string | null; kinds: string[]; doc: { id: string; type: string; step: string } | null; docCompletes: boolean; purge: { itemKind: string | null; itemKindName: string | null; docId: string | null } | null };
    /** 끝까지 이어 받기(기간 전체) */
    const all = async (who: string, q = '') => {
      const out: Item[] = [];
      let cursor: string | null = null;
      do {
        const r = await req('GET', `/audit/events?period=all&limit=200${q}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`, { who });
        expect(r.status, r.raw).toBe(200);
        out.push(...(r.body.items as Item[]));
        cursor = r.body.nextCursor as string | null;
      } while (cursor);
      return out;
    };
    const S = { done: '', rej: '' };

    beforeAll(async () => {
      await mkUser('town', { roles: ['owner'], systems: ['ERP'] });
      const s = await delegOf('tda');
      if (s.current?.to !== 'tda2') {
        if (s.current) expect((await endDeleg('tda')).status).toBe(200);
        expect((await setDeleg('tda', 'tda2')).status).toBe(200);
      }
      // 실제 결재 API — ERP 모델 문서 둘: ① 대리 DA 승인(tda2 → 원 담당자 tda) → 최종 승인(town) = 완료 · ② 대리 반려(tda2 → tda)
      const svc = api.app.get(ApprovalsService) as unknown as { model: ModelEffectsPort };
      const real = svc.model;
      // 모델 반영 포트(확정 · 재검사 · 작업 버전 되돌리기)는 관심 밖 — 판정 · 이력 · 감사만 본다(R-08 · F-003 시험과 같은 방식)
      svc.model = { ...real, recheckBeforeConfirm: async () => ({ ok: true }), confirm: async () => ({ ver: 1 }), backToEdit: async () => ({ ver: 1 }) } as ModelEffectsPort;
      try {
        S.done = await modelDoc('ERP', ['da', 'final']);
        S.rej = await modelDoc('ERP', ['da', 'final']);
        const a1 = await req('POST', `/approvals/${S.done}/approve`, { who: 'tda2', ifMatch: (await getDoc('tda2', S.done)).rev, body: {} });
        expect(a1.status, a1.raw).toBe(200);
        const a2 = await req('POST', `/approvals/${S.done}/approve`, { who: 'town', ifMatch: (await getDoc('town', S.done)).rev, body: {} });
        expect(a2.status, a2.raw).toBe(200);
        expect((await getDoc('town', S.done)).step).toBe('done');
        const rj = await req('POST', `/approvals/${S.rej}/reject`, { who: 'tda2', ifMatch: (await getDoc('tda2', S.rej)).rev, body: { why: 'APL 대리 반려' } });
        expect(rj.status, rj.raw).toBe(200);
      } finally {
        svc.model = real;
      }
      // 사전 문서 · 영구 삭제 감사 — 판정 입력(문서 단계 · before · after)만 필요한 행은 직접 넣는다
      const doc = (id: string, step: string) => pg.owner.db.insert(D).values({ id, type: 'dict', step, line: ['da', 'final'], systemCode: null, policyVer: 0, req: 'tmod', cc: [], key: `dict:${id}`, title: id, why: 'APL', doneAt: step === 'done' ? new Date() : null } as never);
      await doc('APL-DICT', 'done');
      await doc('APL-SELF', 'done');
      await doc('APL-BACK', 'final'); // 완료했다가 실행 취소로 되돌아간 문서
      await doc('APL-RUN', 'da');
      const ins = (act: string, target: string, before: object | null, after: object | null) =>
        pg.owner.db.insert(AE).values({ actorId: 'tda', actorName: '시험 tda', act, target, why: 'APL', kind: 'work', sysCode: null, before, after } as never);
      await ins('DA 승인', '사전 신청(APL-DICT)', { step: 'da' }, { step: 'final' });
      await ins('최종 승인', '사전 신청(APL-DICT)', { step: 'final' }, { step: 'done' });
      await ins('자기 승인', '사전 신청(APL-SELF)', { step: 'da' }, { step: 'done', self: true });
      await ins('최종 승인', '사전 신청(APL-BACK)', { step: 'final' }, { step: 'done' });
      await ins('DA 반려', '옛 반려 문구(APL-RUN)', { step: 'da' }, { step: 'rejected' });
      await ins('영구 삭제', '고객번호 (T-APL1)', { kind: 'term', id: 'T-APL1', name: '고객번호', ver: 2, docId: 'APL-DICT' }, null);
      await ins('영구 삭제', '고객 (W-APL2)', { kind: 'word', id: 'W-APL2', name: '고객', ver: 1, docId: 'APL-RUN' }, null);
      await ins('역할 · 담당 변경 요청', '역할 추가 — DA', null, null);
      await ins('이름 · 부서 수정 요청', '시험 tmod (tmod)', null, null);
    });

    it('[F-1439][BH-approvals-124] 대리 반려 감사 = ‘반려’ + 원 담당자(for) — 결재 칩, 문서 = 반려됨', async () => {
      const rows = await pg.owner.db.select({ act: AE.act, forId: AE.forId }).from(AE).where(sql`${AE.target} like ${`%(${S.rej})`}`);
      expect(rows).toContainEqual({ act: '반려', forId: 'tda' });
      const row = (await all('tadm')).find((x) => x.target.endsWith(`(${S.rej})`) && x.act === '반려')!;
      expect(row).toMatchObject({ for: 'tda', kind: 'appr', kinds: ['appr'], doc: { id: S.rej, type: 'model', step: 'rejected' }, docCompletes: false, purge: null });
    });

    it('[F-1449][F-1450][BH-audit-005][BH-audit-012] 결재 이력 행 — 종류 칩 전부 · 문서 · 완료 꼬리(모델 = 확정본 자료 · 사전 = 사전 반영 자료)', async () => {
      const items = await all('tadm');
      const one = (act: string, docId: string) => items.find((x) => x.act === act && x.target.endsWith(`(${docId})`))!;
      expect(one('DA 승인', S.done)).toMatchObject({ for: 'tda', kind: 'appr', kinds: ['appr'], doc: { id: S.done, type: 'model', step: 'done' }, docCompletes: false });
      expect(one('기관 담당자 승인', S.done)).toMatchObject({ kind: 'appr', kinds: ['appr', 'model'], doc: { id: S.done, type: 'model', step: 'done' }, docCompletes: true });
      expect(one('최종 승인', 'APL-DICT')).toMatchObject({ kinds: ['appr', 'dict'], doc: { id: 'APL-DICT', type: 'dict', step: 'done' }, docCompletes: true });
      expect(one('DA 승인', 'APL-DICT')).toMatchObject({ kinds: ['appr'], docCompletes: false });
      expect(one('자기 승인', 'APL-SELF')).toMatchObject({ kind: 'self', kinds: ['self', 'appr', 'dict'], docCompletes: true });
      expect(one('최종 승인', 'APL-BACK')).toMatchObject({ kinds: ['appr'], doc: { step: 'final' }, docCompletes: false });
      expect(one('DA 반려', 'APL-RUN')).toMatchObject({ kind: 'appr', kinds: ['appr'] });
      // 신청 감사(모델 = 확정 신청 · 사전 = 신청)도 결재 칩 — 모델 확정 신청은 모델 확정 칩에도
      expect(items.find((x) => x.act === '역할 · 담당 변경 요청')).toMatchObject({ kind: 'role', kinds: ['role'], doc: null, docCompletes: false, purge: null });
      expect(items.find((x) => x.act === '이름 · 부서 수정 요청')).toMatchObject({ kind: 'set', kinds: ['set'], doc: null });
      // doc = 대상 끝 ‘(신청번호)’의 그 문서뿐 — 결재 문서가 아닌 기록(영구 삭제 ‘이름 (항목 id)’ · 사용자 ‘이름 (id)’ 등)은 null
      for (const x of items) if (x.doc) expect(x.target.endsWith(`(${x.doc.id})`), `${x.act} ${x.target}`).toBe(true);
      for (const x of items.filter((i) => i.act === '영구 삭제' || i.act === '이름 · 부서 수정 요청')) expect(x.doc, `${x.act} ${x.target}`).toBeNull();
    });

    it('[F-1449][BH-audit-012] 종류 질의(kind) = 응답 kinds와 같은 규칙 — 칩마다 서버가 거른 행 = 전체 행 가운데 그 칩이 든 행', async () => {
      const every = await all('tadm');
      for (const k of ['self', 'purge', 'appr', 'role', 'set', 'dict', 'model']) {
        const got = (await all('tadm', `&kind=${k}`)).map((x) => x.id).sort();
        const want = every.filter((x) => x.kinds.includes(k)).map((x) => x.id).sort();
        expect(got, k).toEqual(want);
        expect(got.length, k).toBeGreaterThan(0);
      }
      const model = await all('tadm', '&kind=model');
      expect(model.some((x) => x.act === '기관 담당자 승인' && x.target.endsWith(`(${S.done})`))).toBe(true);
      expect(model.some((x) => x.act === 'DA 승인' && x.target.endsWith(`(${S.done})`))).toBe(false);
      const dict = await all('tadm', '&kind=dict');
      expect(dict.filter((x) => /\(APL-/.test(x.target)).map((x) => x.target).sort()).toEqual(['사전 신청(APL-DICT)', '사전 신청(APL-SELF)']);
    });

    it('[F-1450][BH-audit-008] 영구 삭제 꼬리 — 항목 종류 · 근거 신청번호, 감리에게는 범위 밖(진행 중) 근거 번호를 숨긴다', async () => {
      const purge = (items: Item[]) => Object.fromEntries(items.filter((x) => x.act === '영구 삭제' && /APL/.test(x.target)).map((x) => [x.target, x.purge]));
      expect(purge(await all('tadm'))).toEqual({
        '고객번호 (T-APL1)': { itemKind: 'term', itemKindName: '용어', docId: 'APL-DICT' },
        '고객 (W-APL2)': { itemKind: 'word', itemKindName: '단어', docId: 'APL-RUN' },
      });
      expect(purge(await all('taud'))).toEqual({
        '고객번호 (T-APL1)': { itemKind: 'term', itemKindName: '용어', docId: 'APL-DICT' },
        '고객 (W-APL2)': { itemKind: 'word', itemKindName: '단어', docId: null },
      });
    });

    it('[F-003][R-12][BH-audit-003] 감리 — 새 칸도 범위 그대로: 담당(ERP) 승인 완료 문서 기록만 · 대리 처리는 원 담당자(for)까지 목업처럼 · 반려 · 진행 중 · 다른 시스템 정보 없음', async () => {
      const a = await req('GET', '/audit/events?period=all&limit=200', { who: 'taud' });
      expect(a.status, a.raw).toBe(200);
      const items = a.body.items as Item[];
      // 완료 문서의 대리 DA 승인 — 목업 감리 보기도 ‘DA 승인 (대리 — 원 담당자)’를 보인다
      expect(items.find((x) => x.act === 'DA 승인' && x.target.endsWith(`(${S.done})`))).toMatchObject({ for: 'tda', doc: { id: S.done, type: 'model', step: 'done' } });
      expect(items.find((x) => x.act === '기관 담당자 승인' && x.target.endsWith(`(${S.done})`))).toMatchObject({ kinds: ['appr', 'model'], docCompletes: true });
      // 대리 반려(반려됨 문서) · 진행 중 · 되돌아간 문서 기록 · 관리 변경 요청은 감리에게 없다
      for (const x of items) {
        expect(x.doc === null || x.doc.step === 'done', `${x.act} ${x.target}`).toBe(true);
        expect([S.rej, 'APL-RUN', 'APL-BACK'].some((id) => x.target.endsWith(`(${id})`)), x.target).toBe(false);
      }
      expect(items.some((x) => /변경 요청|수정 요청/.test(x.act))).toBe(false);
      // 새 칸이 다른 시스템(RQMS) 코드 · 이름을 드러내지 않는다
      expect(a.raw).not.toContain('RQMS');
      const kinds = await req('GET', '/audit/events?period=all&limit=200&kind=model', { who: 'taud' });
      for (const x of kinds.body.items as Item[]) expect(x.doc === null || x.doc.step === 'done').toBe(true);
    });

    it('[F-1449][F-1450][F-195] 내보내기 — 종류 칸(칩 이름 전부) · 문서 종류 · 문서 단계 · 내용 보충(확정본 · 사전 반영 · 영구 삭제 꼬리)', async () => {
      const ex = await req('GET', '/audit/events/export?period=all', { who: 'tadm' });
      expect(ex.status, ex.raw).toBe(200);
      const lines = ex.raw.replace(/^\ufeff/, '').trimEnd().split('\r\n');
      expect(lines[1]).toBe('시각(UTC),사용자,아이디,종류,내용,대상,사유,구분,결과,대리(원 담당자),시스템,IP,문서 종류,문서 단계,내용 보충');
      const line = (act: string, target: string) => lines.find((l) => l.includes(`,${act},${target},`))!;
      expect(line('기관 담당자 승인', `위임 모델 ${seq - 1}(${S.done})`)).toMatch(/,결재 · 모델 확정,기관 담당자 승인,.*,모델,완료,확정본$/);
      expect(line('자기 승인', '사전 신청(APL-SELF)')).toMatch(/,자기 승인 · 결재 · 사전 반영,자기 승인,.*,사전,완료,사전 반영$/);
      expect(line('반려', `위임 모델 ${seq}(${S.rej})`)).toMatch(/,결재,반려,.*,tda,.*,모델,반려됨,$/);
      expect(line('영구 삭제', '고객번호 (T-APL1)')).toMatch(/,영구 삭제,영구 삭제,.*,,,용어 항목 영구 삭제 · 근거 APL-DICT$/);
      expect(line('역할 · 담당 변경 요청', '역할 추가 — DA')).toMatch(/,역할·권한,역할 · 담당 변경 요청,/);
    });
  });

  describe('[T-P4-APL 수정 1] 공통표준 반영 완료 꼬리(TP4APL-01) · 감사 행위 단계(TP4APL-02) — 목록 · 칩 필터 · CSV', () => {
    type Item = { id: string; act: string; target: string; why: string; kinds: string[]; changed: string[]; doc: { id: string; type: string; step: string } | null; docCompletes: boolean };
    const all = async (who: string, q = '') => {
      const out: Item[] = [];
      let cursor: string | null = null;
      do {
        const r = await req('GET', `/audit/events?period=all&limit=200${q}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`, { who });
        expect(r.status, r.raw).toBe(200);
        out.push(...(r.body.items as Item[]));
        cursor = r.body.nextCursor as string | null;
      } while (cursor);
      return out;
    };
    const csv = async () => {
      const ex = await req('GET', '/audit/events/export?period=all', { who: 'tadm' });
      expect(ex.status, ex.raw).toBe(200);
      return ex.raw.replace(/^\ufeff/, '').trimEnd().split('\r\n');
    };
    const M = { fail: '', undo: '' };

    beforeAll(async () => {
      // 공통표준 신청(APL-CMN) — 반영 1회째 실패(rev 4 대기 승인) 뒤 다시 승인(rev 5 대기 승인), 문서는 아직 최종 단계(worker 반영 전)
      await pg.owner.db.insert(D).values({ id: 'APL-CMN', type: 'dict', step: 'final', rev: 5, line: ['da', 'final'], systemCode: null, policyVer: 0, req: 'tmod', cc: [], key: 'dict:APL-CMN', title: '공통표준', why: 'APL' } as never);
      const ins = (why: string, before: object, after: object) =>
        pg.owner.db.insert(AE).values({ actorId: 'tda', actorName: '시험 tda', act: '최종 승인', target: '공통표준(APL-CMN)', why, kind: 'work', sysCode: null, before, after } as never);
      await ins('APL 회차1', { step: 'final', rev: 3 }, { step: 'final', rev: 4, apply: 'queued', run: 1 });
      await ins('APL 회차2', { step: 'final', rev: 4 }, { step: 'final', rev: 5, apply: 'queued', run: 2 });

      // 모델 문서 — 실제 결재 API: ① 최종 단계 재검사 실패 ② DA 승인 → 실행 취소 → 다시 DA 승인(지금 단계 final)
      if ((await delegOf('tda')).current) expect((await endDeleg('tda')).status).toBe(200);
      const svc = api.app.get(ApprovalsService) as unknown as { model: ModelEffectsPort };
      const real = svc.model;
      let failFinal = false;
      svc.model = {
        ...real,
        recheckBeforeConfirm: async () => (failFinal ? { ok: false, problems: [{ key: 'APL', message: '미준수' }] } : { ok: true }),
        confirm: async () => ({ ver: 1 }), backToEdit: async () => ({ ver: 1 }), backToReview: async () => true,
      } as ModelEffectsPort;
      try {
        M.fail = await modelDoc('ERP', ['da', 'final']);
        M.undo = await modelDoc('ERP', ['da', 'final']);
        const a = await req('POST', `/approvals/${M.fail}/approve`, { who: 'tda', ifMatch: (await getDoc('tda', M.fail)).rev, body: {} });
        expect(a.status, a.raw).toBe(200);
        failFinal = true;
        await req('POST', `/approvals/${M.fail}/approve`, { who: 'town', ifMatch: (await getDoc('town', M.fail)).rev, body: {} });
        failFinal = false;
        expect((await getDoc('town', M.fail)).step).toBe('final');
        const b = await req('POST', `/approvals/${M.undo}/approve`, { who: 'tda', ifMatch: (await getDoc('tda', M.undo)).rev, body: {} });
        expect(b.status, b.raw).toBe(200);
        const u = await req('POST', `/approvals/${M.undo}/undo`, { who: 'tda', ifMatch: (b.body as { rev: number }).rev });
        expect(u.status, u.raw).toBe(200);
        const c = await req('POST', `/approvals/${M.undo}/approve`, { who: 'tda', ifMatch: (u.body as { rev: number }).rev, body: {} });
        expect(c.status, c.raw).toBe(200);
        expect((await getDoc('tda', M.undo)).step).toBe('final');
      } finally {
        svc.model = real;
      }
    });

    it('[TP4APL-01][BH-audit-005] 공통표준 마지막 승인(반영 대기) — 반영 전에는 사전 반영 아님, worker가 완료한 뒤 마지막 대기 승인만 사전 반영(목록 · 칩 · CSV)', async () => {
      const cmn = (items: Item[]) => Object.fromEntries(items.filter((x) => x.target === '공통표준(APL-CMN)').map((x) => [x.why, [x.kinds, x.docCompletes]]));
      const tail = (lines: string[], why: string) => lines.find((l) => l.includes(`,최종 승인,공통표준(APL-CMN),${why},`))!.split(',').slice(-3).join(',');
      // 반영 전
      expect(cmn(await all('tadm'))).toEqual({ 'APL 회차1': [['appr'], false], 'APL 회차2': [['appr'], false] });
      expect(cmn(await all('tadm', '&kind=dict'))).toEqual({});
      expect(tail(await csv(), 'APL 회차2')).toBe('사전,최종 승인,');
      // worker(common-apply)가 반영을 끝낸다 — 같은 rev로 done(apps/worker jobs/common-apply.ts ⑤와 같은 갱신)
      await pg.owner.db.execute(sql`update appr.documents set step = 'done', done_at = now(), updated_at = now() where id = 'APL-CMN' and rev = 5`);
      expect(cmn(await all('tadm'))).toEqual({ 'APL 회차1': [['appr'], false], 'APL 회차2': [['appr', 'dict'], true] });
      expect(cmn(await all('tadm', '&kind=dict'))).toEqual({ 'APL 회차2': [['appr', 'dict'], true] });
      const lines = await csv();
      expect(tail(lines, 'APL 회차2')).toBe('사전,완료,사전 반영');
      expect(tail(lines, 'APL 회차1')).toBe('사전,완료,');
      expect(lines.find((l) => l.includes(',공통표준(APL-CMN),APL 회차2,'))).toMatch(/,결재 · 사전 반영,최종 승인,/);
    });

    it('[TP4APL-02][BH-audit-012] 모델 확정 칩 = 감사 행위가 일어난 단계 — 최종 재검사 실패 포함 · DA 승인 실행 취소는 지금 단계가 final이어도 제외(목록 · 칩 · CSV)', async () => {
      const items = await all('tadm');
      const one = (act: string, id: string) => items.filter((x) => x.act === act && x.target.endsWith(`(${id})`));
      expect(one('재검사 실패', M.fail).map((x) => x.kinds)).toEqual([['appr', 'model']]);
      expect(one('결재 실행 취소', M.undo).map((x) => [x.kinds, x.doc?.step])).toEqual([[['appr'], 'final']]);
      const rf = (await pg.owner.db.select({ before: AE.before, after: AE.after }).from(AE).where(and(eq(AE.act, '재검사 실패'), sql`${AE.target} like ${`%(${M.fail})`}`)))[0]!;
      expect(rf.before).toMatchObject({ step: 'final' });
      // TP4APL-R01(BH-audit-004 · AuditListItem.changed) — 재검사 실패는 단계 · rev가 그대로라 before = after, 바뀐 칸 없음
      expect(rf.after).toEqual(rf.before);
      expect(one('재검사 실패', M.fail).map((x) => x.changed)).toEqual([[]]);
      const model = await all('tadm', '&kind=model');
      expect(model.some((x) => x.act === '재검사 실패' && x.target.endsWith(`(${M.fail})`))).toBe(true);
      expect(model.some((x) => x.act === '결재 실행 취소' && x.target.endsWith(`(${M.undo})`))).toBe(false);
      expect(model.some((x) => x.act === 'DA 승인' && x.target.endsWith(`(${M.undo})`))).toBe(false);
      const appr = await all('tadm', '&kind=appr');
      expect(appr.some((x) => x.act === '결재 실행 취소' && x.target.endsWith(`(${M.undo})`))).toBe(true);
      const lines = await csv();
      expect(lines.find((l) => l.includes(',재검사 실패,') && l.includes(`(${M.fail}),`))).toMatch(/,결재 · 모델 확정,재검사 실패,/);
      expect(lines.find((l) => l.includes(',결재 실행 취소,') && l.includes(`(${M.undo}),`))).toMatch(/,결재,결재 실행 취소,.*,모델,최종 승인,$/);
    });
  });
});

