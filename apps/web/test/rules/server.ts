// 검수 기준 가짜 서버 — 계약 조각 rules.openapi.json의 응답 모양만 흉내 낸다(서버는 T-P3-302)
import type { Me } from '@neodb/api-client';
import { POLICY_BASE_VER, defaultPolicyBody, policyProposalNo, type PolicyBody, type PolicyRuleKind } from '@neodb/domain';
import { policyChangeSummary, policyChanges, policyConflicts, type RulePolicy } from '@neodb/rules';
import type { PolicyImpact, PolicyImpactResult, PolicyProposal } from '../../src/pages/rules/policyPort';
import { fakeAuth } from '../authServer';
import type { Responder } from '../render';

type Reply = { status: number; body?: unknown } | 'network';

/** 기본값에서 고친 본문 */
export const bodyWith = (fn: (b: PolicyBody) => void): PolicyBody => {
  const b = defaultPolicyBody();
  fn(b);
  return b;
};
export const pol = (ver: number, body = defaultPolicyBody(), by = '이데이터'): RulePolicy =>
  ver === POLICY_BASE_VER ? { ver, at: null, by: null, body } : { ver, at: '2026-12-01T00:30:00Z', by: { id: 'tda', name: by }, body };
export const impactResult = (o: Partial<PolicyImpactResult> = {}): PolicyImpactResult => ({
  dict: { block: 0, warn: 0, pass: 0, exempt: 0, examples: [] },
  separator: null,
  openItems: 0,
  attrs: { block: 0, examples: [] },
  batches: 0,
  modelInput: null,
  ...o,
});
export const prop = (o: Partial<PolicyProposal> & { k?: PolicyRuleKind } = {}): PolicyProposal => ({
  id: 1, no: 'PP-001', rev: 1, k: 'word', f: 'abbr', label: '단어 · 단어 영문약어명', baseVer: 3, want: '최대 8자', why: '연계 시스템', state: 'open', by: { id: 'tmod', name: '박설계' }, at: '2026-12-01T00:00:00Z', doneBy: null, doneAt: null, ...o,
});
const IMPACT = '11111111-1111-4111-8111-111111111111';

export function rulesServer(me: Me, o: { policies?: RulePolicy[]; props?: PolicyProposal[] } = {}) {
  const auth = fakeAuth(me);
  const st = {
    policies: o.policies ?? [pol(3)],
    props: o.props ?? [],
    result: impactResult(),
    needsAck: false,
    /** 영향 작업이 끝날 때까지 읽어야 하는 횟수 */
    polls: 1,
    impacts: [] as Array<{ body: PolicyBody; key: string | null }>,
    reads: 0,
    saves: [] as Array<{ body: { body: PolicyBody; impactId: string; ack: boolean }; ifMatch: string | null }>,
    posts: [] as Array<{ url: string; body: Record<string, unknown>; headers: Headers }>,
    /** 다음 응답을 바꾼다 — 작업 이름마다 차례로 */
    next: { get: [] as Reply[], impact: [] as Reply[], read: [] as Reply[], save: [] as Reply[], propose: [] as Reply[], decide: [] as Reply[], versions: [] as Reply[] },
    /** 저장을 처리한 뒤 응답을 잃는다 */
    loseSave: false,
    pageSize: 50,
  };
  const cur = () => st.policies.at(-1)!;
  const queued = (q: Reply[]): { status: number; body?: unknown } | null => {
    const r = q.shift();
    if (r === 'network') throw new TypeError('Failed to fetch');
    return r ?? null;
  };
  const impact = (state: PolicyImpact['state']): PolicyImpact => {
    const body = st.impacts.at(-1)!.body;
    return {
      id: IMPACT, baseVer: cur().ver, state, createdAt: '2026-12-01T00:00:00Z', doneAt: null, changes: policyChanges(cur().body, body), conflicts: policyConflicts(body),
      needsAck: state === 'done' ? st.needsAck : null, result: state === 'done' ? st.result : null, errorCode: state === 'failed' ? 'SERVER_INTERNAL' : null,
    };
  };
  const responder: Responder = (url, init) => {
    const u = new URL(url, 'http://x');
    const m = /\/api\/v1\/rule-policy(.*)$/.exec(u.pathname);
    if (!m) return auth.responder(url, init);
    const at = m[1]!, method = init.method ?? 'GET', h = new Headers(init.headers);
    const body = init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
    if (method !== 'GET') st.posts.push({ url: at, body, headers: h });
    if (at === '' && method === 'GET') return queued(st.next.get) ?? { status: 200, body: cur() };
    if (at === '') {
      const save = body as unknown as { body: PolicyBody; impactId: string; ack: boolean };
      st.saves.push({ body: save, ifMatch: h.get('if-match') });
      const q = queued(st.next.save);
      if (q) return q;
      const before = cur();
      st.policies.push(pol(before.ver + 1, save.body));
      if (st.loseSave) throw new TypeError('Failed to fetch');
      const changes = policyChanges(before.body, save.body);
      return { status: 200, body: { policy: cur(), what: policyChangeSummary(changes), changes } };
    }
    if (at === '/impacts') {
      st.impacts.push({ body: body.body as PolicyBody, key: h.get('idempotency-key') });
      st.reads = 0;
      return queued(st.next.impact) ?? { status: 202, body: impact('queued') };
    }
    if (at.startsWith('/impacts/')) {
      st.reads += 1;
      return queued(st.next.read) ?? { status: 200, body: impact(st.reads >= st.polls ? 'done' : 'running') };
    }
    if (at === '/versions') {
      const q = queued(st.next.versions);
      if (q) return q;
      const rows = [...st.policies].reverse().map((p, i, all) => {
        const before = all[i + 1];
        const changes = before ? policyChanges(before.body, p.body) : [];
        return { ver: p.ver, at: p.at, by: p.by, what: p.ver === 3 ? '기본 검수 기준' : policyChangeSummary(changes), why: '', changes, current: i === 0 };
      });
      const s = Number(u.searchParams.get('cursor') ?? 0), e = s + st.pageSize;
      return { status: 200, body: { items: rows.slice(s, e), nextCursor: rows.length > e ? String(e) : null } };
    }
    if (at.startsWith('/versions/')) {
      const p = st.policies.find((x) => x.ver === Number(at.split('/')[2]));
      return p ? { status: 200, body: p } : { status: 404, body: { code: 'NOT_FOUND', message: '없음' } };
    }
    if (at === '/proposals' && method === 'GET') return { status: 200, body: { items: st.props } };
    if (at === '/proposals') {
      const q = queued(st.next.propose);
      if (q) return q;
      const id = st.props.length + 1;
      const p = prop({ id, no: policyProposalNo(id), ...(body as object), by: { id: me.id, name: me.name } });
      st.props = [p, ...st.props];
      return { status: 201, body: p };
    }
    const q = queued(st.next.decide);
    if (q) return q;
    const id = Number(at.split('/')[2]);
    st.props = st.props.map((p) => (p.id === id ? { ...p, rev: p.rev + 1, state: body.state as PolicyProposal['state'] } : p));
    return { status: 200, body: st.props.find((p) => p.id === id) };
  };
  return { st, responder, auth };
}
