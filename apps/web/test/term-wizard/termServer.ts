// 용어 자동분석 가짜 서버 — 표준 맞추기 가짜 위에 term-analysis · term-draft(계약 조각 그대로). 분해 · 점수는 실제 rules(analyzeTerms)로 만든다.
import type { Me } from '@neodb/api-client';
import { parseTermDraft, parseTermOptions, type StdAlignValues, type TermDraft, type TermTarget } from '@neodb/domain';
import { analyzeTerms, termLexicon, type TermSource } from '@neodb/rules';
import { area } from '../catalogServer';
import { BASIS, A1, A2, fakeStd, row, type Canned, type FakeStd } from '../standardize/stdServer';

const w = (name: string, abbr: string, src: 'common' | 'org' = 'common') => ({ id: `W-${abbr}`, kind: 'word', name, abbr, status: 'active', ver: 1, src }) as unknown as TermSource['dict'][number];
/** 고객 · 번호 · 명 · 일자 단어 + 사전 용어 고객번호 */
export const SRC: TermSource = {
  dict: [w('고객', 'CUST'), w('번호', 'NO'), w('명', 'NM'), w('일자', 'YMD'), w('배송', 'DLVR', 'org')],
  terms: [{ id: 'T-1', kind: 'term', name: '고객번호', abbr: 'CUST_NO', domainId: 'D1' }],
  domains: [{ id: 'D1', name: '번호V20' }, { id: 'D2', name: '명V100' }],
  open: [],
  areaDomains: new Map([['명', 'D2']]),
};
const target = (o: Partial<TermTarget> & { itemId: string }): TermTarget => ({ kind: 'attr', entityId: 'E1', entityName: '고객기본', name: o.itemId, phys: '', st: 'comb', code: 'T-NONE' as TermTarget['code'], domainId: null, ...o });
/** 표준 1 · 사전에 있음 1 · 조합 가능 1 · 미등록 2 · 자동 비대상 1 + 테이블명 1(배송일자) */
export const TARGETS: TermTarget[] = [
  target({ kind: 'entity', entityId: 'E2', itemId: 'E2', entityName: '배송', name: '배송일자', phys: '' }),
  target({ itemId: 'a1', name: '고객번호', phys: 'CUST_NUM', st: 'okapply' }),
  target({ itemId: 'a2', name: '고객명', phys: 'CUSTNM' }),
  target({ itemId: 'a3', name: '고객수령자명', phys: 'RCV_NM', st: 'unreg' }),
  target({ itemId: 'a4', name: '수령자번호', phys: 'RCV_NO', st: 'unreg' }),
  target({ itemId: 'a5', name: '고객임시', phys: 'CUST_TMP', st: 'unreg' }),
  target({ itemId: 'a6', name: '고객일자', phys: 'CUST_YMD', st: 'ok' }),
];

export interface FakeTerm extends FakeStd {
  src: TermSource;
  targets: TermTarget[];
  suggest: Record<string, string>;
  draft: { rev: number; savedAt: string; draft: TermDraft } | null;
  termQueue: Partial<Record<'run' | 'draftPut' | 'wizPreview' | 'wizApply' | 'check', Canned[]>>;
  /** 분석 응답을 늦춘다(시험이 푼다) */
  hold: Array<() => void> | null;
  /** 저장(PUT)을 늦춘다 */
  holdPut: Array<() => void> | null;
  /** 분석한 작업본 순번 — 판정 목록(BASIS.srcSeq)과 다르게 */
  srcSeq: number;
  /** 서버 모델의 지금 값(itemId → 값) — 미리보기 was에 덮어쓴다(동료 편집 흉내) */
  now: Record<string, StdAlignValues>;
  gone: Set<string>;
  cands: Array<{ name: string; state: string }>;
  entities: Array<{ entityId: string; name: string; phys: string }>;
}

type Pick = { itemId: string; kind: 'attr' | 'entity'; action: string; termId?: string; docId?: string; proposal?: { name: string; phys?: string } };

export function fakeTerm(me: Me | null, o: { areas?: Parameters<typeof fakeStd>[1] extends infer T ? (T extends { areas?: infer A } ? A : never) : never } = {}): FakeTerm {
  const std = fakeStd(me, {
    areas: o.areas ?? [A1, A2, area({ id: 'a9', name: '중지영역', systemCode: 'ERP', off: true })],
    rows: TARGETS.map((t) => row({ itemId: t.itemId, kind: t.kind, entityId: t.entityId, entityName: t.entityName, name: t.name, phys: t.phys, st: t.st, t: t.kind === 'entity' ? null : 'V', len: t.kind === 'entity' ? null : 20 })),
  });
  const f = std as FakeTerm;
  Object.assign(f, { src: SRC, targets: TARGETS, suggest: { 수령자: 'RCPNT' }, draft: null, termQueue: {}, hold: null, holdPut: null, srcSeq: BASIS.srcSeq, now: {}, gone: new Set(), cands: [], entities: [{ entityId: 'E1', name: '고객기본', phys: 'CUST_BAS' }, { entityId: 'E2', name: '배송', phys: '' }, { entityId: 'E9', name: '빈테이블', phys: 'EMPTY' }] });
  const inner = std.responder;
  const take = (k: keyof FakeTerm['termQueue']) => {
    const r = f.termQueue[k]?.shift();
    if (r === 'network') throw new TypeError('Failed to fetch');
    return r;
  };
  const was = (p: Pick): StdAlignValues => {
    const t = f.targets.find((x) => x.itemId === p.itemId)!;
    return { ...(p.kind === 'attr' ? { name: t.name, t: 'V', len: 20, scale: null, s: t.st === 'unreg' ? 'unreg' : 'comb' } : { name: t.name }), phys: t.phys, ...f.now[p.itemId] };
  };
  const change = (p: Pick) => {
    const t = f.targets.find((x) => x.itemId === p.itemId)!;
    const base = { itemId: p.itemId, kind: p.kind, entityId: t.entityId, action: p.action };
    if (f.gone.has(p.itemId)) return { ...base, fields: {}, was: {}, skip: 'gone' };
    const b = was(p);
    const term = p.termId ? f.src.terms.find((x) => x.id === p.termId) : null;
    const to: StdAlignValues =
      p.action === 'mark_na' ? { s: 'na' } : p.action === 'apply_term' ? { name: term!.name, phys: term!.abbr, t: 'C', len: 10, term: term!.id } : { ...(p.kind === 'attr' && p.proposal ? { name: p.proposal.name } : {}), ...(p.proposal?.phys ? { phys: p.proposal.phys } : {}), ...(p.action === 'wait_term' ? { doc: p.docId! } : {}) };
    const fields = Object.fromEntries(Object.entries(to).filter(([k, v]) => (b[k as 'name'] ?? null) !== v).map(([k, v]) => [k, { before: b[k as 'name'] ?? null, after: v }]));
    return { ...base, fields, was: b };
  };
  f.responder = async (url, init) => {
    const method = init.method ?? 'GET';
    const u = new URL(url, 'http://x');
    const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
    const headers = new Headers(init.headers);
    const log = (op: string) => f.stdSent.push({ op, url, body, headers });
    if (/\/term-analysis$/.test(u.pathname)) {
      log('run');
      const q = take('run');
      const b = body as { options: unknown; entities?: string[]; chosen?: Record<string, string[]> };
      const opt = parseTermOptions(b.options);
      if (!opt.ok) return { status: 400, body: { code: 'VALIDATION_FORMAT', message: `틀린 칸 ${opt.field}`, field: opt.field } };
      const rows = analyzeTerms(f.targets.filter((t) => !b.entities || b.entities.includes(t.entityId)), opt.value, termLexicon(f.src, opt.value.newWords), b.chosen ?? {});
      const a = f.areas.find((x) => u.pathname.includes(`/areas/${x.id}/`))!;
      if (f.hold) await new Promise<void>((res) => f.hold!.push(res));
      return q ?? { status: 200, body: { ver: a.version.ver, srcSeq: f.srcSeq, locked: null, rows, domains: { D1: { name: '번호V20', type: 'V', length: 20, scale: null }, D2: { name: '명V100', type: 'V', length: 100, scale: null } }, suggest: f.suggest } };
    }
    if (/\/term-draft$/.test(u.pathname)) {
      log(`draft${method}`);
      if (method === 'GET') return f.draft ? { status: 200, body: f.draft } : { status: 404, body: { code: 'NOT_FOUND', message: '없음' } };
      if (method === 'DELETE') {
        f.draft = null;
        return { status: 204 };
      }
      if (f.holdPut) await new Promise<void>((res) => f.holdPut!.push(res));
      const q = take('draftPut');
      if (q) return q;
      if (headers.get('if-match') !== String(f.draft?.rev ?? 0)) return { status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: '그사이 바뀜' } };
      const p = parseTermDraft(body);
      if (!p.ok) return { status: 400, body: { code: 'VALIDATION_FORMAT', message: `틀린 칸 ${p.field}`, field: p.field } };
      f.draft = { rev: (f.draft?.rev ?? 0) + 1, savedAt: '2026-12-11T01:00:00.000Z', draft: p.value };
      return { status: 200, body: f.draft };
    }
    const al = /\/std-align\/(preview|apply)$/.exec(u.pathname);
    if (al && (body as { source?: string }).source === 'wizard') {
      const picks = (body as { picks: Pick[] }).picks;
      log(`wiz-${al[1]}`);
      if (al[1] === 'preview') return take('wizPreview') ?? { status: 200, body: { basis: BASIS, changes: picks.map(change), summary: {}, review: [] } };
      return take('wizApply') ?? { status: 200, body: { changeBatchId: 'cb', seqFrom: 129, seqTo: 130, checkpointId: '128-before_bulk', applied: picks.length, review: [], counts: { ok: 1, okapply: 0, comb: 1, req: 0, unreg: 2, rule: 0, ex: 0, na: 1, total: 5, done: 0, todo: 3, left: 3 } } };
    }
    if (/\/outputs\/compliance$|\/compliance$/.test(u.pathname)) return { status: 200, body: { bad: 0, basis: {}, ex: 0, gone: 0, na: 0, off: 0, rate: null, req: 0, rule: 0, tot: 0, entities: f.entities.map((e) => ({ ...e, bad: 0, tot: 0, violations: [] })) } };
    if (u.pathname === '/api/v1/dictionary/check') {
      log('check');
      return take('check') ?? { status: 200, body: { policyVer: 3, blocking: false, results: [] } };
    }
    if (u.pathname === '/api/v1/candidates' && method === 'GET') return { status: 200, body: { items: f.cands.map((c, i) => ({ id: `C${i}`, kind: 'word', abbr: '', ...c })), counts: {}, nextCursor: null } };
    if (u.pathname === '/api/v1/candidates' && method === 'POST') {
      log('cand');
      const items = (body as { items: Array<{ name: string; places: unknown[] }> }).items;
      for (const x of items) f.cands.push({ name: x.name, state: 'open' });
      return { status: 201, body: { items: items.map((x) => ({ added: x.places.length, created: true, reopened: false, candidate: {} })) } };
    }
    return inner(url, init);
  };
  return f;
}
export const sent = (f: FakeTerm, op: string) => f.stdSent.filter((s) => s.op === op);
export const body = <T>(f: FakeTerm, op: string): T => sent(f, op).at(-1)!.body as T;
