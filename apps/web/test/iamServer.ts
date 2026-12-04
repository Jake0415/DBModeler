// 사용자 관리(iam) + 인증 가짜 서버 — 화면 시험용. 목록(iamListUsers)은 커서로 나눠 주고, 쓰기 요청은 차례로 정한 응답(없으면 성공)을 준다.
// 성공한 쓰기는 목록에도 반영한다(화면이 목록을 다시 읽으면 바뀐 값이 보이게). 보낸 요청(본문 포함)을 남긴다.
import type { Me, UserItem } from '@neodb/api-client';
import type { Responder } from './render';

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
}

const json = (init: RequestInit): unknown => (typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined);

export function fakeIam(me: Me | null, users: UserItem[]): FakeIam {
  const f: FakeIam = {
    me,
    users: users.map((u) => ({ ...u })),
    pageSize: 50,
    queue: {},
    temp: 'Tmp#9xQ2vL7p',
    sent: [],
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
          Object.assign(target!, { status: act === 'stop' ? 'stopped' : 'active' });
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
