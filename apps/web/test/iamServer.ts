// 사용자 관리(iam) + 인증 가짜 서버 — 화면 시험용. 목록(iamListUsers)은 커서로 나눠 주고, 쓰기 요청은 차례로 정한 응답(없으면 성공)을 준다.
// 성공한 쓰기는 목록에도 반영한다(화면이 목록을 다시 읽으면 바뀐 값이 보이게). 보낸 요청(본문 포함)을 남긴다.
import type { ApprovalGap, Me, UserDeleteCheck, UserItem, UserSystemOption } from '@neodb/api-client';
import { userDeleteHint } from '@neodb/domain';
import type { Responder } from './render';
import type { AdminRequest, Project, RoleImpact } from '../src/pages/settings/org/orgApi';

/** 영향 보기 기본 응답 — 바뀌는 것 없음 · 바로 적용(gate ok) · 확인할 사람 1명 */
export const noImpact = (o: Partial<RoleImpact> = {}): RoleImpact => ({
  activeOwners: 1,
  confirm: null,
  confirmers: 1,
  gate: 'ok',
  lostDocs: [],
  minus: [],
  orphanDocs: [],
  plus: [],
  risky: null,
  systems: null,
  ...o,
});

export type Canned = { status: number; body?: unknown } | 'network';

export interface FakeIam {
  responder: Responder;
  me: Me | null;
  users: UserItem[];
  /** 한 페이지 크기(커서 시험용) */
  pageSize: number;
  /** 쓰기 요청별로 차례로 줄 응답 — 키: create · patch · reset · unlock · resume · stop · password · list */
  queue: Partial<Record<string, Canned[]>>;
  /** 임시 비밀번호(등록 · 초기화가 돌려줄 값) */
  temp: string;
  sent: Array<{ url: string; method: string; body: unknown }>;
  /** 사업 목록(orgListProjects) */
  projects: Project[];
  /** 대기 중인 관리 변경 확인 요청(orgListAdminRequests) */
  requests: AdminRequest[];
  /** 영향 보기 응답(orgGetRoleImpact) — 정하지 않으면 noImpact(). 키 impact로 차례 응답도 줄 수 있다 */
  impact: RoleImpact | null;
  /** 담당 시스템 선택지(iamListUserSystemOptions — T-P5-001) */
  sysOptions: UserSystemOption[];
  /** 결재 공백(iamGetApprovalGaps) */
  gaps: ApprovalGap[];
  /** 계정별 삭제 확인(iamGetUserDeleteCheck) — 없으면 이력 없음 · 삭제 가능. 키 delete로 삭제 차례 응답 */
  deleteChecks: Record<string, Partial<UserDeleteCheck>>;
}

const NO_HISTORY = { docs: 0, batches: 0, audits: 0, cands: 0 };

const json = (init: RequestInit): unknown => (typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined);

export function fakeIam(me: Me | null, users: UserItem[]): FakeIam {
  const f: FakeIam = {
    me,
    users: users.map((u) => ({ ...u })),
    pageSize: 50,
    queue: {},
    temp: 'Tmp#9xQ2vL7p',
    sent: [],
    projects: [],
    requests: [],
    impact: null,
    sysOptions: [],
    gaps: [],
    deleteChecks: {},
    responder: (url, init) => {
      const method = init.method ?? 'GET';
      const body = json(init);
      f.sent.push({ url, method, body });
      const u = new URL(url, 'http://x');
      const path = u.pathname;
      const take = (k: string) => {
        const r = f.queue[k]?.shift();
        if (r === 'network') throw new TypeError('Failed to fetch');
        return r;
      };
      if (path === '/api/v1/auth/me') return f.me ? { status: 200, body: f.me } : { status: 401, body: { code: 'unauthenticated', message: 'x' } };
      if (path === '/api/v1/auth/password' && method === 'POST') return take('password') ?? { status: 200, body: { ok: true } };
      if (path === '/api/v1/users' && method === 'GET') {
        const r = take('list');
        if (r) return r;
        const start = Number(u.searchParams.get('cursor') ?? 0);
        const items = f.users.slice(start, start + f.pageSize);
        const next = start + f.pageSize < f.users.length ? String(start + f.pageSize) : null;
        return { status: 200, body: { items, nextCursor: next } };
      }
      if (path === '/api/v1/users' && method === 'POST') {
        const r = take('create');
        if (r) return r;
        const b = body as Record<string, unknown>;
        const nu = {
          ...(f.users[0] as UserItem),
          ...(b as Partial<UserItem>),
          status: 'active',
          auth: 'local',
          pwTemp: true,
          until: (b.until as string | null) ?? null,
          viewScope: (b.viewScope as UserItem['viewScope']) ?? null,
          viewWhy: (b.viewWhy as string | null) ?? null,
          lastLogin: null,
        } as UserItem;
        delete (nu as Partial<Record<string, unknown>>).viewOnly;
        f.users.push(nu);
        return { status: 201, body: { user: nu, tempPassword: f.temp } };
      }
      if (path === '/api/v1/role-impact' && method === 'POST') return take('impact') ?? { status: 200, body: f.impact ?? noImpact() };
      if (path === '/api/v1/projects' && method === 'GET') return take('projects') ?? { status: 200, body: { items: f.projects, nextCursor: null } };
      if (path === '/api/v1/admin-requests' && method === 'GET') return take('requests') ?? { status: 200, body: { items: f.requests, nextCursor: null, waitMine: 0 } };
      const ar = /^\/api\/v1\/admin-requests\/([^/]+)\/(confirm|reject)$/.exec(path);
      if (ar && method === 'POST') {
        const r = take(ar[2]!);
        if (r) return r;
        const q = f.requests.find((x) => x.id === ar[1]);
        if (!q) return { status: 404, body: { code: 'NOT_FOUND', message: '요청을 처리하지 않았습니다. 찾는 대상이 없습니다' } };
        f.requests = f.requests.filter((x) => x !== q);
        const ok = ar[2] === 'confirm';
        if (ok && q.kind === 'profile' && q.target) Object.assign(f.users.find((x) => x.id === q.target)!, q.after);
        return { status: 200, body: { applied: ok, request: { ...q, status: ok ? 'ok' : 'no' } } };
      }
      if (path === '/api/v1/user-system-options' && method === 'GET') return take('sysOptions') ?? { status: 200, body: { items: f.sysOptions } };
      if (path === '/api/v1/approval-gaps' && method === 'GET') return take('gaps') ?? { status: 200, body: { gaps: f.gaps } };
      const del = /^\/api\/v1\/users\/([^/]+)\/(delete-check|delete)$/.exec(path);
      if (del) {
        const id = decodeURIComponent(del[1]!);
        const target = f.users.find((x) => x.id === id);
        if (!target) return { status: 404, body: { code: 'NOT_FOUND', message: '요청을 처리하지 않았습니다. 찾는 대상이 없습니다' } };
        if (del[2] === 'delete-check' && method === 'GET') {
          const r = take('deleteCheck');
          if (r) return r;
          const c = f.deleteChecks[id] ?? {};
          const history = c.history ?? NO_HISTORY;
          return { status: 200, body: { deletable: true, reason: null, hint: userDeleteHint(history), ...c, history } };
        }
        if (del[2] === 'delete' && method === 'POST') {
          const r = take('delete');
          if (r) return r;
          f.users = f.users.filter((x) => x !== target);
          return { status: 200, body: { id, name: target.name, reserved: true } };
        }
      }
      const m = /^\/api\/v1\/users\/([^/]+)(?:\/(password-reset|resume|stop|unlock))?$/.exec(path);
      if (m) {
        const id = decodeURIComponent(m[1]!);
        const target = f.users.find((x) => x.id === id);
        const act = m[2];
        if (!act && method === 'PATCH') {
          const r = take('patch');
          if (r) return r;
          const b = body as Partial<UserItem> & { viewOnly?: boolean };
          const changed = Object.keys(b).length > 0;
          const { viewOnly: _v, ...rest } = b;
          Object.assign(target!, rest);
          return { status: 200, body: { changed, user: target } };
        }
        if (act === 'password-reset') {
          const r = take('reset');
          if (r) return r;
          Object.assign(target!, { pwTemp: true, status: target!.status === 'locked' ? 'active' : target!.status });
          return { status: 200, body: { user: target, tempPassword: f.temp } };
        }
        if (act) {
          const r = take(act);
          if (r) return r;
          const why = act === 'stop' ? ((body as { why?: string } | undefined)?.why ?? null) : null;
          Object.assign(target!, { status: act === 'stop' ? 'stopped' : 'active', stopWhy: why });
          return { status: 200, body: target };
        }
      }
      return { status: 404, body: { code: 'NOT_FOUND', message: '요청을 처리하지 않았습니다. 찾는 대상이 없습니다' } };
    },
  };
  return f;
}

/** 보낸 요청 중 경로(검색 빼고)와 방법이 맞는 것 */
export const sentOf = (f: FakeIam, method: string, path: string) => f.sent.filter((s) => s.method === method && new URL(s.url, 'http://x').pathname === path);
