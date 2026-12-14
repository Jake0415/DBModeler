// 마이페이지 가짜 서버(T-P4-203) — 내 계정 · 결재 위임 · 역할/이름 · 부서 수정 요청 · 인증 방식 · 시스템 목록. 나머지는 base(fakeIam)로 넘긴다.
// 쓰기는 차례로 정한 응답(queue — 키: deleg-set · deleg-end · role-create · role-withdraw · prof-create · prof-withdraw)이 없으면 성공하고 상태에 반영한다.
import type { AdminRequest, AuthOptions, Me, MyAccount, MyDelegationState, MyLogin, MyPermTable, MyProfile, MyRoleRequest, MySession } from '@neodb/api-client';
import { myPermTable } from '@neodb/rules';
import { PERM_TABLE_NOTE } from '@neodb/domain';
import { meToActor, rulesCtxFor } from '../src/session/access';
import type { Responder } from './render';
import type { Canned } from './iamServer';
import { daysLeftOf } from '@neodb/domain';

export interface FakeMy {
  account: MyAccount;
  deleg: MyDelegationState;
  role: MyRoleRequest;
  prof: AdminRequest | null;
  options: AuthOptions;
  systems: Array<{ code: string; name: string }>;
  queue: Partial<Record<string, Canned[]>>;
  confirmers: number;
  /** 권한표(GET /me/permissions — 서버 myPermTable 그대로) */
  perms: MyPermTable;
  /** 내 연락처 · 표시 이름(T-P4-203b) — PUT은 저장하고 rev+1, 다른 사용자 메일(대소문자 무시)이면 409 */
  profile: MyProfile;
  otherMails: string[];
  sessions: MySession[];
  logins: MyLogin[];
  sent: Array<{ path: string; method: string; body: unknown; headers: Record<string, string>; query: Record<string, string> }>;
  responder: Responder;
}

export const accountOf = (me: Me, o: Partial<MyAccount> = {}): MyAccount => ({
  id: me.id,
  name: me.name,
  company: '한국데이터진흥원',
  org: '정보화팀',
  kind: me.kind ?? 'in',
  roles: [...me.roles],
  systems: [...me.systems],
  areas: [],
  project: null,
  until: me.until,
  daysLeft: daysLeftOf(me.until, '2026-12-03'),
  viewScope: me.kind === 'out' || me.kind === 'aud' ? 'sys' : 'org',
  viewScopeException: false,
  viewWhy: null,
  pendingRoles: [],
  pwTemp: false,
  canDelegate: me.roles.includes('da') || me.roles.includes('owner'),
  ...o,
});

export const adminReq = (o: Partial<AdminRequest> & Pick<AdminRequest, 'kind' | 'title'>): AdminRequest => ({
  id: 'r1',
  no: 'AR-2026-001',
  status: 'wait',
  rev: 1,
  requester: 'x',
  requesterName: 'x',
  target: 'x',
  targetName: 'x',
  why: '사유',
  before: { name: '', org: '' },
  after: { name: '', org: '' },
  impact: '',
  canConfirm: false,
  deny: null,
  createdAt: new Date(2026, 11, 3, 9, 5).toISOString(),
  until: '2026-12-10T00:00:00.000Z',
  decidedAt: null,
  decidedBy: null,
  decidedByName: null,
  rejectWhy: null,
  ...o,
});

const ROLE_OPTS = (me: Me) =>
  [
    ...(['owner', 'da', 'modeler', 'admin'] as const).filter((r) => !me.roles.includes(r)).map((r) => ({ key: r, label: { owner: '기관 담당자 추가', da: 'DA 추가', modeler: '모델러 추가', admin: 'Admin 추가' }[r] })),
    { key: 'off', label: '역할 해제' },
  ] as Array<{ key: string; label: string }>;

/** 서버(me.service permissions)와 같은 권한표 — rules myPermTable */
export function permsOf(me: Me, today = '2026-12-03'): MyPermTable {
  const a = meToActor(me);
  const t = myPermTable(rulesCtxFor(a, today), a);
  return { cols: t.cols.map(([role, label]) => ({ role, label })), rows: t.rows.map((r) => ({ ...r })), note: PERM_TABLE_NOTE };
}

export function fakeMy(me: Me, base: Responder, setup?: (f: FakeMy) => void): FakeMy {
  const f: FakeMy = {
    account: accountOf(me),
    deleg: { canDelegate: me.roles.includes('da') || me.roles.includes('owner'), candidates: [], current: null },
    role: { options: ROLE_OPTS(me), pending: null },
    prof: null,
    options: { mode: 'local', protocol: null, protocolLabel: null },
    systems: [],
    queue: {},
    confirmers: 1,
    perms: permsOf(me),
    profile: { dispName: me.name, phone: '010-1234-5678', mail: me.mail ?? `${me.id}@example.go.kr`, rev: 1 },
    otherMails: ['taken@example.go.kr'],
    sessions: [
      { id: 's-this', device: 'Windows · Chrome', ip: '10.12.3.41', lastSeen: '2026-12-03T08:52:00Z', current: true },
      { id: 's-edge', device: 'Windows · Edge', ip: '10.12.7.18', lastSeen: '2026-11-16T09:40:00Z', current: false },
    ],
    logins: [
      { at: '2026-12-03T08:52:00Z', ip: '10.12.3.41', result: 'ok' },
      { at: '2026-12-02T08:47:00Z', ip: '10.12.3.41', result: 'failed' },
    ],
    sent: [],
    responder: (url, init) => {
      const u = new URL(url, 'http://x');
      const path = u.pathname;
      const method = init.method ?? 'GET';
      const body = typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
      const headers = Object.fromEntries(new Headers(init.headers).entries());
      const query = Object.fromEntries(u.searchParams.entries());
      const take = (k: string) => {
        const r = f.queue[k]?.shift();
        if (r === 'network') throw new TypeError('Failed to fetch');
        return r;
      };
      const mine = path.startsWith('/api/v1/me/') || path === '/api/v1/auth/options' || path === '/api/v1/systems';
      if (mine) f.sent.push({ path, method, body, headers, query });
      if (path === '/api/v1/me/permissions') return take('perms') ?? { status: 200, body: f.perms };
      if (path === '/api/v1/me/account') return take('account') ?? { status: 200, body: f.account };
      if (path === '/api/v1/me/profile' && method === 'GET') return take('profile') ?? { status: 200, body: f.profile };
      if (path === '/api/v1/me/profile/mail-check') {
        const m = (query.mail ?? '').trim().toLowerCase();
        return take('mail-check') ?? { status: 200, body: { mail: m, taken: f.otherMails.some((x) => x.toLowerCase() === m) } };
      }
      if (path === '/api/v1/me/profile' && method === 'PUT') {
        const r = take('profile-set');
        if (r) return r;
        const b = body as { dispName: string; phone: string; mail: string };
        if (headers['if-match'] !== String(f.profile.rev)) return { status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: '저장하지 않았습니다. 그사이 다른 곳에서 바뀌었습니다' } };
        const mail = b.mail.trim().toLowerCase();
        if (f.otherMails.some((x) => x.toLowerCase() === mail)) return { status: 409, body: { code: 'CONFLICT_DUPLICATE', message: '다른 사용자가 쓰는 이메일입니다', field: 'mail' } };
        f.profile = { dispName: b.dispName.trim(), phone: b.phone.trim(), mail, rev: f.profile.rev + 1 };
        return { status: 200, body: f.profile };
      }
      if (path === '/api/v1/me/sessions') return take('sessions') ?? { status: 200, body: { items: f.sessions } };
      if (path === '/api/v1/me/sessions/end') {
        const r = take('session-end');
        if (r) return r;
        if (!f.sessions.some((x) => x.id === query.sessionId)) return { status: 404, body: { code: 'NOT_FOUND', message: '찾을 수 없습니다' } };
        f.sessions = f.sessions.filter((x) => x.id !== query.sessionId);
        return { status: 200, body: { items: f.sessions } };
      }
      if (path === '/api/v1/me/logins') return take('logins') ?? { status: 200, body: { items: f.logins } };
      if (path === '/api/v1/auth/options') return { status: 200, body: f.options };
      if (path === '/api/v1/systems') return { status: 200, body: { items: f.systems.map((s) => ({ ...s, rev: 1 })), nextCursor: null } };
      if (path === '/api/v1/me/delegation' && method === 'GET') return take('deleg') ?? { status: 200, body: f.deleg };
      if (path === '/api/v1/me/delegation' && method === 'PUT') {
        const r = take('deleg-set');
        if (r) return r;
        const b = body as { to: string; from: string; until: string };
        const c = f.deleg.candidates.find((x) => x.id === b.to)!;
        f.deleg = { ...f.deleg, current: { id: 'd1', rev: 1, to: b.to, toName: c.name, from: b.from, until: b.until, state: b.from <= '2026-12-03' ? 'active' : 'scheduled', createdAt: '2026-12-03T00:00:00Z' } };
        return { status: 200, body: f.deleg };
      }
      if (path === '/api/v1/me/delegation/end') {
        const r = take('deleg-end');
        if (r) return r;
        f.deleg = { ...f.deleg, current: null };
        return { status: 200, body: f.deleg };
      }
      if (path === '/api/v1/me/role-request' && method === 'GET') return { status: 200, body: f.role };
      if (path === '/api/v1/me/role-request' && method === 'POST') {
        const r = take('role-create');
        if (r) return r;
        const b = body as { want: string; role?: string; system?: string; why: string };
        const label = b.want === 'off' ? '역할 해제' : b.want === 'system' ? `담당 시스템 추가 — ${b.system}` : (f.role.options.find((o) => o.key === b.role)?.label ?? '');
        const pending = adminReq({ kind: 'role_change', title: `역할 · 담당 변경 요청 — ${me.name}: ${label}`, why: b.why });
        f.role = { ...f.role, pending };
        return { status: 201, body: { request: pending, confirmers: f.confirmers } };
      }
      if (path === '/api/v1/me/role-request/withdraw') {
        const r = take('role-withdraw');
        if (r) return r;
        const p = f.role.pending!;
        f.role = { ...f.role, pending: null };
        return { status: 200, body: { ...p, status: 'withdrawn' } };
      }
      if (path === '/api/v1/me/profile-request' && method === 'GET') return f.prof ? { status: 200, body: f.prof } : { status: 204 };
      if (path === '/api/v1/me/profile-request' && method === 'POST') {
        const r = take('prof-create');
        if (r) return r;
        const b = body as { name: string; org: string; why: string };
        f.prof = adminReq({ kind: 'profile', title: `이름 · 부서 수정 — 부서 ${f.account.org} → ${b.org}`, why: b.why });
        return { status: 201, body: { request: f.prof, confirmers: f.confirmers } };
      }
      if (path === '/api/v1/me/profile-request/withdraw') {
        const r = take('prof-withdraw');
        if (r) return r;
        const p = f.prof!;
        f.prof = null;
        return { status: 200, body: { ...p, status: 'withdrawn' } };
      }
      return base(url, init);
    },
  };
  setup?.(f);
  return f;
}

export const myCalls = (f: FakeMy, method: string, path: string) => f.sent.filter((s) => s.method === method && s.path === path);
