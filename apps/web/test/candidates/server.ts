// 후보 큐 가짜 서버 — 계약 candidates 조각의 목록 · 상세 · 처리 응답 모양만 흉내 낸다
import type { CandState, Candidate, CandidateDetail, Me } from '@neodb/api-client';
import { fakeAuth } from '../authServer';
import type { Responder } from '../render';

export const std = { id: 'W-C1', kind: 'word', src: 'common', name: '수신자', abbr: 'RCVR' } as const;
export const cand = (o: Partial<CandidateDetail> & Pick<Candidate, 'here'> = {}): CandidateDetail & Candidate => ({
  id: 'c1', rev: 1, kind: 'word', name: '수령자', abbr: '', state: 'open', placeCount: 1, createdAt: '2026-12-01T00:00:00Z', createdBy: { id: 'tmod', name: '김모델' }, doc: null, similar: null, why: '',
  places: [{ areaId: 'A1', areaName: '고객', systemName: '고객시스템', ver: 1, entId: 'e1', entName: '고객기본', attrId: 'a1', attrName: '수령자명', by: { id: 'tmod', name: '김모델' }, at: '2026-12-01T00:00:00Z' }],
  requesters: [{ id: 'tmod', name: '김모델' }], openRequest: null, closed: null, ...o,
});
type Reply = { status: number; body?: unknown } | 'network';

export function candServer(me: Me, list: CandidateDetail[]) {
  const auth = fakeAuth(me);
  const st = { list, posts: [] as Array<{ url: string; body: unknown; headers: Headers }>, fail: [] as Reply[], listFail: [] as Reply[], getFail: [] as Reply[], lists: [] as URLSearchParams[] };
  const reply = (r: Reply) => {
    if (r === 'network') throw new TypeError('Failed to fetch');
    return r;
  };
  const responder: Responder = (url, init) => {
    const u = new URL(url, 'http://x');
    const m = /\/api\/v1\/candidates(?:\/([^/]+))?(?:\/(\w+))?$/.exec(u.pathname);
    if (!m) return auth.responder(url, init);
    const [, id, act] = m;
    if (!id) {
      st.lists.push(u.searchParams);
      if (st.listFail.length) return reply(st.listFail.shift()!);
      const s = u.searchParams.get('state') ?? 'open';
      const hit = st.list.filter((c) => s === 'all' || c.state === s);
      const n = (x: CandState) => st.list.filter((c) => c.state === x).length;
      const at = Number(u.searchParams.get('cursor') ?? 0);
      return { status: 200, body: { items: hit.slice(at, at + 50), nextCursor: hit.length > at + 50 ? String(at + 50) : null, total: hit.length, counts: { all: st.list.length, open: n('open'), converting: n('converting'), done: n('done'), rejected: n('rejected'), guided: n('guided') } } };
    }
    const c = st.list.find((x) => x.id === id);
    if (!act) {
      if (st.getFail.length) return reply(st.getFail.shift()!);
      return c ? { status: 200, body: c } : { status: 404, body: { code: 'NOT_FOUND', message: '찾을 수 없습니다' } };
    }
    const body = (init.body ? JSON.parse(String(init.body)) : {}) as { why?: string; docId?: string };
    st.posts.push({ url: u.pathname, body, headers: new Headers(init.headers) });
    if (st.fail.length) return reply(st.fail.shift()!);
    const by = { id: me.id, name: me.name };
    const state = act === 'reject' ? 'rejected' : 'guided';
    const next: CandidateDetail =
      act === 'reopen' ? { ...c!, state: 'open', closed: null }
      : act === 'link' ? { ...c!, state: 'converting', doc: { id: body.docId!, visible: true }, openRequest: null }
      : { ...c!, state, closed: { state, why: body.why ?? '', by, at: '2026-12-02T00:00:00Z', standard: null } };
    next.rev += 1;
    st.list = st.list.map((x) => (x.id === id ? next : x));
    return { status: 200, body: { candidate: next, notified: act === 'reopen' ? 0 : 1 } };
  };
  return { responder, st, auth };
}
