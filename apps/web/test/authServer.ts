// 인증 가짜 서버 — 로그인 · 비밀번호 변경 · 로그아웃이 세션(나)을 바꾼다. 응답은 차례로 정하고, 요청 본문을 남긴다.
// 지금 서버(F-138 전)는 소문자 code를 보낸다 — lowerUnauth 등으로 그 모양을 그대로 만든다.
import type { Me } from '@neodb/api-client';
import type { Responder } from './render';

export type Reply = { status: number; body?: unknown; /** 성공 뒤 세션의 나(null = 세션 없음) */ me?: Me | null } | 'network';

export interface FakeAuth {
  responder: Responder;
  /** 지금 세션의 나 — null이면 authGetMe가 401 */
  state: { me: Me | null; meError: { status: number; body: unknown } | null };
  login: Reply[];
  password: Reply[];
  logout: Reply[];
  /** 보낸 요청(본문 포함) */
  sent: Array<{ url: string; method: string; body: unknown }>;
}

export const lowerUnauth = (message = '로그인이 필요합니다'): Reply => ({ status: 401, body: { code: 'unauthenticated', message } });

export function fakeAuth(me: Me | null): FakeAuth {
  const f: FakeAuth = {
    state: { me, meError: null },
    login: [],
    password: [],
    logout: [],
    sent: [],
    responder: (url, init) => {
      const method = init.method ?? 'GET';
      const body = typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
      f.sent.push({ url, method, body });
      const take = (q: Reply[], dflt: Reply) => {
        const r = q.shift() ?? dflt;
        if (r === 'network') throw new TypeError('Failed to fetch');
        if (r.me !== undefined) f.state.me = r.me;
        return { status: r.status, body: r.body };
      };
      if (url.endsWith('/api/v1/auth/me')) {
        if (f.state.meError) return f.state.meError;
        return f.state.me ? { status: 200, body: f.state.me } : { status: 401, body: { code: 'unauthenticated', message: '로그인이 필요합니다' } };
      }
      if (url.endsWith('/api/v1/auth/login') && method === 'POST') return take(f.login, { status: 200, body: { ok: true, pwChangeRequired: false } });
      if (url.endsWith('/api/v1/auth/password') && method === 'POST') return take(f.password, { status: 200, body: { ok: true } });
      if (url.endsWith('/api/v1/auth/logout') && method === 'POST') return take(f.logout, { status: 200, body: { ok: true }, me: null });
      return { status: 404 };
    },
  };
  return f;
}

/** 보낸 요청 중 주소가 끝나는 것 */
export const sentTo = (f: FakeAuth, path: string) => f.sent.filter((s) => s.url.endsWith(path) && s.method === 'POST');
