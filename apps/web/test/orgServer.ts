// 설정 › 기관 · 사업(T-P4-103) 모의 서버 — org 조각(org.openapi.json) 경로 + 결재 정책 저장의 느슨해짐 → 관리 변경 요청(approvals 조각 approvalsUpdatePolicy).
// 결재 · 정책 읽기 · 그 밖 경로는 fakeAppr에 넘긴다. 차례 응답(queue[키])이 있으면 그것을 먼저 준다.
import type { ApprovalPolicy, Me, System, UserItem } from '@neodb/api-client';
import { fakeAppr, type FakeAppr } from './apprServer';
import { sys } from './catalogServer';
import { userItem } from './fixtures';
import type { AdminRequest, OrgInfo, Project, ProjectClosePlan } from '../src/pages/settings/org/orgApi';

type Canned = { status: number; body?: unknown } | 'network';
const err = (status: number, code: string, detail?: Record<string, unknown>, field?: string) => ({ status, body: { code, message: code, ...(field ? { field } : {}), ...(detail ? { detail } : {}) } });

export const project = (o: Partial<Project> & { id: string }): Project => ({
  name: `사업${o.id}`, vendor: '(주)데이터웍스', kind: 'out', from: '2026-01-01', to: '2027-06-30', systems: ['ERP'], endedAt: null, endWhy: null, accounts: 2, rev: 1, ...o,
});
export const adminReq = (o: Partial<AdminRequest> & { id: string }): AdminRequest => ({
  no: 'AR-001', kind: 'policy_loosen', status: 'wait', title: '결재 정책 — 자기 승인 허용', requester: 'tadm', requesterName: '시험 Admin', target: null, targetName: null,
  why: '겸임 지원', impact: '', before: { selfAppr: false }, after: { selfAppr: true }, createdAt: '2026-12-07T01:30:00.000Z', until: '2026-12-14T01:30:00.000Z',
  decidedAt: null, decidedBy: null, decidedByName: null, rejectWhy: null, rev: 1, canConfirm: false, deny: 'self_request', ...o,
});

export interface FakeOrg {
  appr: FakeAppr;
  info: OrgInfo;
  projects: Project[];
  plans: Record<string, ProjectClosePlan>;
  reqs: AdminRequest[];
  users: UserItem[];
  systems: System[];
  /** 결재 정책 저장에서 확인할 기관 담당자가 없다고 볼지(409 no_confirmer) */
  noConfirmer: boolean;
  queue: Partial<Record<string, Canned[]>>;
  /** 응답을 붙잡아 둘 경로 키(close · updateProject) — 약속이 풀릴 때까지 기다렸다가 답한다(요청 중 상태 시험) */
  hold: Partial<Record<string, Promise<void>>>;
  sent: Array<{ url: string; method: string; body: unknown; headers: Headers }>;
  responder: (url: string, init: RequestInit) => Promise<{ status: number; body?: unknown }> | { status: number; body?: unknown };
}

export function fakeOrg(me: Me, policy: Partial<ApprovalPolicy> = {}): FakeOrg {
  const appr = fakeAppr(me, [], policy);
  const f: FakeOrg = {
    appr,
    info: { name: '한국데이터진흥원', dictName: 'KDA 표준사전', rev: 2, updatedAt: null, updatedBy: null },
    projects: [project({ id: 'PJ-01', name: '차세대 1단계', to: '2026-12-20', accounts: 3 }), project({ id: 'PJ-02', name: '감리 2025', kind: 'aud', from: '2025-01-01', to: '2025-12-31', endedAt: '2025-12-31', accounts: 0 })],
    plans: {},
    reqs: [],
    users: [userItem({ id: 'tadm', name: '시험 Admin', roles: ['admin'] }), userItem({ id: 'town', name: '기관 담당', roles: ['owner'] })],
    systems: [sys({ code: 'ERP', name: '전사 ERP' })],
    noConfirmer: false,
    queue: {},
    hold: {},
    sent: [],
    responder: async (url, init) => {
      const method = init.method ?? 'GET';
      const body = typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
      const headers = new Headers(init.headers);
      const u = new URL(url, 'http://x');
      const path = u.pathname;
      const take = (k: string) => {
        const r = f.queue[k]?.shift();
        if (r === 'network') throw new TypeError('Failed to fetch');
        return r;
      };
      const record = () => f.sent.push({ url, method, body, headers });
      if (path === '/api/v1/users' && method === 'GET') return { status: 200, body: { items: f.users, nextCursor: null } };
      if (path === '/api/v1/systems' && method === 'GET') return { status: 200, body: { items: f.systems } };
      if (path === '/api/v1/org/info') {
        record();
        if (method === 'GET') return take('getInfo') ?? { status: 200, body: f.info };
        const c = take('updateInfo');
        if (c) return c;
        if (headers.get('if-match') !== String(f.info.rev)) return err(409, 'CONFLICT_STALE_REVISION');
        const b = body as { name: string; dictName: string };
        f.info = { ...b, rev: f.info.rev + 1, updatedAt: '2026-12-07T03:00:00.000Z', updatedBy: me.id };
        return { status: 200, body: f.info };
      }
      if (path === '/api/v1/projects') {
        record();
        if (method === 'GET') return take('listProjects') ?? { status: 200, body: { items: f.projects, nextCursor: null } };
        const c = take('createProject');
        if (c) return c;
        const b = body as Omit<Project, 'id'>;
        const p = project({ ...b, id: `PJ-${String(f.projects.length + 1).padStart(2, '0')}`, vendor: b.vendor ?? '', accounts: 0 });
        f.projects = [...f.projects, p];
        return { status: 201, body: p };
      }
      const pm = /^\/api\/v1\/projects\/([^/]+)(\/close-plan|\/close)?$/.exec(path);
      if (pm) {
        record();
        const p = f.projects.find((x) => x.id === pm[1]);
        if (!p) return err(404, 'NOT_FOUND');
        if (pm[2] === '/close-plan') return take('closePlan') ?? { status: 200, body: f.plans[p.id] ?? { project: p, stop: [], inner: [], docs: [], areas: [], batches: [], heirs: [] } };
        if (pm[2] === '/close') {
          if (f.hold.close) await f.hold.close;
          const c = take('close');
          if (c) return c;
          if (headers.get('if-match') !== String(p.rev)) return err(409, 'CONFLICT_STALE_REVISION');
          const b = body as { pick: string[]; heir: string | null; why: string };
          const plan = f.plans[p.id];
          const ended = { ...p, endedAt: '2026-12-07', endWhy: b.why, accounts: 0, rev: p.rev + 1 };
          f.projects = f.projects.map((x) => (x.id === p.id ? ended : x));
          const n = (xs: Array<{ req?: string; owner?: string; by?: string }> | undefined) => (xs ?? []).filter((x) => b.pick.includes(x.req ?? x.owner ?? x.by ?? '')).length;
          return { status: 200, body: { project: ended, stopped: b.pick, unlinked: plan?.inner.map((x) => x.id) ?? [], docs: n(plan?.docs), areas: n(plan?.areas), batches: n(plan?.batches), heir: b.heir } };
        }
        // PATCH 종료일
        if (f.hold.updateProject) await f.hold.updateProject;
        const c = take('updateProject');
        if (c) return c;
        if (headers.get('if-match') !== String(p.rev)) return err(409, 'CONFLICT_STALE_REVISION');
        const to = (body as { to: string }).to;
        if (to < p.from) return err(400, 'VALIDATION_FORMAT', undefined, 'to');
        const next = { ...p, to, rev: p.rev + 1 };
        f.projects = f.projects.map((x) => (x.id === p.id ? next : x));
        return { status: 200, body: { project: next, usersUpdated: 2 } };
      }
      if (path === '/api/v1/admin-requests' && method === 'GET') {
        record();
        return take('listReqs') ?? { status: 200, body: { items: f.reqs.filter((r) => r.status === 'wait'), nextCursor: null, waitMine: 0 } };
      }
      const wm = /^\/api\/v1\/admin-requests\/([^/]+)\/withdraw$/.exec(path);
      if (wm && method === 'POST') {
        record();
        const c = take('withdraw');
        if (c) return c;
        const r = f.reqs.find((x) => x.id === wm[1]);
        if (!r || r.status !== 'wait') return err(409, 'CONFLICT_STATE', { reason: 'already_decided' });
        r.status = 'withdrawn';
        return { status: 200, body: r };
      }
      if (path === '/api/v1/approval-policy' && method === 'PUT') {
        record();
        const c = take('updatePolicy');
        if (c) return c;
        const cur = appr.policy;
        if (headers.get('if-match') !== String(cur.ver)) return err(409, 'CONFLICT_STALE_REVISION');
        const b = body as { finalDict: boolean; selfAppr: boolean; why: string };
        const lf = cur.finalDict && !b.finalDict;
        const ls = !cur.selfAppr && b.selfAppr;
        if ((lf || ls) && f.noConfirmer) return err(409, 'CONFLICT_STATE', { reason: 'no_confirmer' });
        appr.policy = { ...cur, finalDict: lf ? cur.finalDict : b.finalDict, selfAppr: ls ? cur.selfAppr : b.selfAppr, ver: cur.ver + 1, updatedAt: '2026-12-07T03:00:00.000Z', updatedBy: me.id };
        let adminRequest = null;
        if (lf || ls) {
          const what = [lf ? '사전 신청 최종 승인 끔' : '', ls ? '자기 승인 허용' : ''].filter(Boolean).join(' · ');
          const r = adminReq({ id: `ar-${f.reqs.length + 1}`, no: `AR-00${f.reqs.length + 1}`, title: `결재 정책 — ${what}`, requester: me.id, requesterName: '시험 Admin', why: b.why, createdAt: new Date().toISOString(), until: new Date(Date.now() + 7 * 86_400_000).toISOString() });
          f.reqs = [...f.reqs, r];
          adminRequest = { id: r.id, no: r.no, kind: r.kind, until: r.until };
        }
        return { status: 200, body: { ...appr.policy, adminRequest } };
      }
      return appr.responder(url, init);
    },
  };
  return f;
}

export const orgSent = (f: FakeOrg, method: string, path: string) => f.sent.filter((s) => s.method === method && new URL(s.url, 'http://x').pathname === path);
