// 도메인 그룹 · 분류 가짜 서버 — 계약 조각(domain-groups.openapi.json)의 응답 모양만 흉내 낸다(서버 T-P3-302)
import type { Me } from '@neodb/api-client';
import { fakeAuth } from '../authServer';
import type { Responder } from '../render';
import type { DomainClass, DomainClassDetail, DomainGroup, DomainGroupList, DomainGroupLogRow, DomainClassHistoryRow } from '../../src/pages/domain-groups/dgPort';

export const cls = (o: Partial<DomainClass> & { id: string; name: string }): DomainClass => ({
  ver: 1, src: 'org', groupId: 'G4', fw: o.name, description: '', status: 'active', domainCount: 0, termCount: 0, request: null, ...o,
});
export const grp = (o: Partial<DomainGroup> & { id: string; name: string }): DomainGroup => ({
  rev: 1, src: 'org', description: `${o.name} 설명`, status: 'active', domainCount: 0, termCount: 0, classes: [], blocks: { edit: null, status: null, name: null }, ...o,
});

/** 공통 그룹 하나(공통 분류 · 기관 분류) · 쓰는 기관 그룹 · 빈 기관 그룹 · 사용 중지 그룹 */
export const sample = (): DomainGroupList => ({
  items: [
    grp({ id: 'G1', name: '날짜/시간', src: 'common', domainCount: 2, termCount: 3, classes: [cls({ id: 'K01', name: '연월일', fw: '일자', groupId: 'G1', src: 'common', domainCount: 2, termCount: 3 })] }),
    grp({
      id: 'G4', name: '코드', domainCount: 5, termCount: 22,
      classes: [
        cls({ id: 'K08', name: '코드', domainCount: 5, termCount: 22 }),
        cls({ id: 'K09', name: '여부' }),
        cls({ id: 'K10', name: '구분', status: 'retired' }),
        cls({ id: 'K11', name: '상태', request: { doc: 'REQ-2026-0007', op: 'change' } }),
      ],
    }),
    grp({ id: 'G7', name: '빈그룹' }),
    grp({ id: 'G8', name: '옛그룹', status: 'retired' }),
  ],
  pending: [{ doc: 'REQ-2026-0012', groupId: 'G7', name: '순번', fw: '순번', description: '차례' }],
});

type Reply = { status: number; body?: unknown } | 'network';
export const codeDomains = ['코드C1', '코드C2', '코드C3', '코드C4', '코드C5'].map((name, i) => ({ id: `D-O00${i + 1}`, name }));

export function dgServer(me: Me | null, list: DomainGroupList = sample()) {
  const auth = fakeAuth(me);
  const st = {
    list,
    log: [] as DomainGroupLogRow[],
    history: [] as DomainClassHistoryRow[],
    domains: { K08: codeDomains } as Record<string, Array<{ id: string; name: string }>>,
    posts: [] as Array<{ method: string; url: string; body: Record<string, string>; headers: Headers }>,
    fail: [] as Reply[],
    listFail: [] as Reply[],
    getFail: [] as Reply[],
    words: ['코드', '여부', '구분', '상태', '일자', '율'],
    lists: 0,
  };
  const reply = (r: Reply) => {
    if (r === 'network') throw new TypeError('Failed to fetch');
    return r;
  };
  const responder: Responder = (url, init) => {
    const u = new URL(url, 'http://x');
    const method = init.method ?? 'GET';
    if (u.pathname.endsWith('/dictionary/check-context'))
      return {
        status: 200,
        body: {
          classes: st.list.items.flatMap((g) => g.classes.map((c) => ({ name: c.name, group: c.groupId, fw: c.fw, active: c.status === 'active' }))),
          groups: st.list.items.map((g) => ({ id: g.id, name: g.name, active: g.status === 'active' })),
          dict: st.words.map((w, i) => ({ id: `W-O${i}`, kind: 'word', name: w, abbr: `W${i}`, ver: 1, status: 'active', isFormat: true })),
          open: [], types: [],
        },
      };
    const c = /\/api\/v1\/domain-classes\/([^/]+)$/.exec(u.pathname);
    if (c) {
      if (st.getFail.length) return reply(st.getFail.shift()!);
      const x = st.list.items.flatMap((g) => g.classes).find((k) => k.id === c[1]);
      const g = st.list.items.find((y) => y.id === x?.groupId);
      if (!x || !g) return { status: 404, body: { code: 'NOT_FOUND', message: '찾을 수 없습니다' } };
      const terms = Array.from({ length: Math.min(x.termCount, 20) }, (_, i) => ({ id: `T-O${i}`, name: `용어${i}` }));
      const d: DomainClassDetail = { class: x, group: { id: g.id, name: g.name, src: g.src }, domains: st.domains[x.id] ?? [], terms, history: x.id === 'K08' ? st.history : [] };
      return { status: 200, body: d };
    }
    const m = /\/api\/v1\/domain-groups(?:\/([^/]+))?(\/status)?$/.exec(u.pathname);
    if (!m) return auth.responder(url, init);
    const id = m[1];
    if (method === 'GET') {
      if (!id) {
        st.lists++;
        if (st.listFail.length) return reply(st.listFail.shift()!);
        return { status: 200, body: st.list };
      }
      if (st.getFail.length) return reply(st.getFail.shift()!);
      const g = st.list.items.find((x) => x.id === id);
      return g ? { status: 200, body: { group: g, domains: g.classes.flatMap((x) => st.domains[x.id] ?? []), log: st.log } } : { status: 404, body: { code: 'NOT_FOUND', message: '찾을 수 없습니다' } };
    }
    const body = JSON.parse(String(init.body)) as Record<string, string>;
    st.posts.push({ method, url: u.pathname, body, headers: new Headers(init.headers) });
    if (st.fail.length) return reply(st.fail.shift()!);
    const by = { id: me!.id, name: me!.name };
    const at = '2026-12-11T01:02:00.000Z';
    if (!id) {
      const g = grp({ id: 'G9', name: body.name!, description: body.description! });
      st.list = { ...st.list, items: [...st.list.items, g] };
      st.log = [{ at, act: 'add', target: g.name, detail: {}, why: body.why!, by }];
      return { status: 201, body: g };
    }
    const old = st.list.items.find((x) => x.id === id)!;
    const g: DomainGroup = m[2] ? { ...old, rev: old.rev + 1, status: body.status as 'active' } : { ...old, rev: old.rev + 1, name: body.name!, description: body.description! };
    st.list = { ...st.list, items: st.list.items.map((x) => (x.id === id ? g : x)) };
    const detail: DomainGroupLogRow['detail'] = {};
    if (old.name !== g.name) detail.name = [old.name, g.name];
    if (old.description !== g.description) detail.description = [old.description, g.description];
    st.log = [{ at, act: m[2] ? (g.status === 'retired' ? 'retire' : 'reuse') : 'edit', target: g.name, detail, why: body.why!, by }];
    return { status: 200, body: g };
  };
  return { st, auth, responder };
}
