// 표준 맞추기 가짜 서버 — catalog(영역 · 시스템 · 인증) 가짜 위에 std-align 4개 + approvalsCreate. 모양은 계약 조각 std-align.openapi.json 그대로.
// 미리보기 · 적용 응답은 시험이 queue로 정하고, 없으면 고른 행마다 change 하나(was = 지금 행 값)를 돌려준다 — 판정 계산은 하지 않는다.
import type { Area, Me } from '@neodb/api-client';
import type { StdAlignValues, StdJudgeCounts } from '@neodb/domain';
import { area, fakeCatalog, sys, type FakeCatalog } from '../catalogServer';
import type { Responder } from '../render';
import type { StdAlignList, StdAlignPreview, StdAlignRow } from '../../src/pages/standardize/port';

export type Canned = { status: number; body?: unknown } | 'network';

export const ERP = sys({ code: 'ERP', name: '통합ERP' });
export const RQMS = sys({ code: 'RQMS', name: '요구사항관리' });
export const A1 = area({ id: 'a1', name: '인사관리', systemCode: 'ERP', version: { ver: 4, state: 'edit', baseVer: 3, rev: 1, work: null } });
export const A2 = area({ id: 'a2', name: '요구사항', systemCode: 'RQMS', version: { ver: 1, state: 'edit', baseVer: null, rev: 1, work: null } });

export const BASIS = { srcSeq: 128, dictGen: 42, typeGen: 7, policyGen: 3, rulesVer: 1 };

export const row = (o: Partial<StdAlignRow> & { itemId: string }): StdAlignRow => ({
  kind: 'attr',
  entityId: 'E1',
  entityName: '고객기본',
  name: o.itemId,
  phys: '',
  t: 'V',
  len: 20,
  scale: null,
  domainId: null,
  termId: null,
  st: 'ok',
  code: 'OK',
  reason: null,
  cand: null,
  s: 'ok',
  gone: false,
  xt: null,
  actions: [],
  proposal: null,
  ...o,
});

/** 시험 기본 행 — 사전에 있음 2 · 조합 가능 1(엔터티) · 미등록 1 · 검수 위반 1 · 표준 1 · 예외 1 · 신청 중(맞출 수 있음) 1 */
export const ROWS: StdAlignRow[] = [
  row({ itemId: 'E2', kind: 'entity', entityId: 'E2', entityName: '배송기본', name: '배송기본', st: 'comb', code: 'E-NAME', reason: 'entity_term_unset', s: 'comb', t: null, len: null, actions: ['request_term', 'keep_ex'], proposal: { termId: null, name: '배송기본', phys: 'DLV_M', domainId: null } }),
  row({ itemId: 'at1', name: '고객번호', phys: 'CUST_NUM', st: 'okapply', code: 'T-HAVE', reason: 'term_unset', s: 'comb', actions: ['apply_term', 'keep_ex', 'mark_na'], proposal: { termId: 'T-000123', name: '고객번호', phys: 'CUST_NO', domainId: 'D-0007' } }),
  row({ itemId: 'at2', name: '고객명', phys: 'CUST_NM', st: 'okapply', code: 'T-HAVE', reason: 'term_unset', s: 'comb', actions: ['apply_term', 'keep_ex', 'mark_na'], proposal: { termId: 'T-000124', name: '고객명', phys: 'CUST_NM', domainId: 'D-0001' } }),
  row({ itemId: 'at3', name: '고객수령자명', phys: 'CUST_RCV_NM', st: 'unreg', code: 'W-UNREG', reason: 'term_missing', cand: '수령자', s: 'unreg', actions: ['cand_register', 'keep_ex', 'mark_na'] }),
  row({ itemId: 'at4', name: '고객<b>메모</b>', phys: 'CUST_TMP', st: 'rule', code: 'P-RULE', reason: 'col_name_ne_term', s: 'ok', actions: ['keep_ex'] }),
  row({ itemId: 'at5', name: '등록일자', phys: 'REG_DT', st: 'ok', code: 'OK', s: 'ok', termId: 'T-1' }),
  row({ itemId: 'at6', name: '비고', phys: 'RMK', st: 'ex', code: 'X-EX', s: 'ex' }),
  row({ itemId: 'at7', name: '주문일자', phys: 'ORD_DT', entityId: 'E3', entityName: '주문기본', st: 'req', code: 'T-WAIT', s: 'req', actions: ['wait_term', 'keep_ex'], proposal: { termId: null, name: '주문일자', phys: 'ORD_DT', domainId: 'D-0002' }, doc: 'REQ-2026-0007' }),
];

export function countsOf(rows: readonly StdAlignRow[]): StdJudgeCounts {
  const n = (st: string) => rows.filter((r) => r.st === st).length;
  const c = { ok: n('ok'), okapply: n('okapply'), comb: n('comb'), req: n('req'), unreg: n('unreg'), rule: n('rule'), ex: n('ex'), na: n('na') };
  return { ...c, total: rows.length, done: rows.filter((r) => r.code === 'T-DONE').length, todo: c.okapply + c.comb + c.unreg + c.rule, left: c.comb + c.unreg + c.rule };
}

export interface FakeStd extends FakeCatalog {
  rows: StdAlignRow[];
  state: 'fresh' | 'building' | 'stale' | 'failed';
  imports: Record<string, StdAlignList['import']>;
  /** 사전 검색(용어) — 다른 용어로 연결 고르기 */
  terms: Array<{ id: string; name: string; abbr: string; domainName: string | null; status: 'active' | 'retired' }>;
  /** 결재함 읽기(GET /approvals…) 횟수 — 신청 중 용어로 맞춤은 행의 doc을 쓰고 결재함을 읽지 않는다(F-610) */
  apprReads: number;
  /** 사전 도메인 id → 이름(GET /dictionary/domain/{id} — 신청 항목 dom, F-659) */
  domains: Record<string, string>;
  /**
   * 서버 모델의 원본 칸(itemId → 값) — 기본 미리보기 was에 덮어쓴다(TP3018-R1-01: 목록에 실리지 않는 s · doc · cand가 목록을 본 뒤 바뀌는 흉내).
   * 승인 용어(T-DONE) 행의 기본 원본 = 신청에 연결된 상태(s 'req' · doc `REQ-<itemId>` · cand 없음 — 실제 서버 alignWatch apply_term 형태)
   */
  raw: Record<string, StdAlignValues>;
  stdQueue: Partial<Record<'list' | 'preview' | 'apply' | 'judge' | 'request' | 'propose', Canned[]>>;
  stdSent: Array<{ op: string; url: string; body: unknown; headers: Headers }>;
  /** 적용 요청을 받은 뒤 부르는 시험 갈고리(그사이 바뀜 흉내) */
  onApply?: () => void;
  /** 영역 id → 버전 목록(GET /areas/{id}/versions — 결재 문서 docId · 사본 snapshot). 없으면 404 */
  versions: Record<string, Array<{ ver: number; state: 'edit' | 'review' | 'confirmed'; docId: string | null; snapshot: unknown }>>;
  /** 공통표준 판 목록(GET /dictionary/common-editions) — null이면 500 */
  editions: Array<{ round: number; ver: string; current: boolean }> | null;
}

const json = (init: RequestInit): unknown => (typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined);

export function defaultPreview(f: FakeStd, picks: Array<{ itemId: string; kind: 'entity' | 'attr'; entityId?: string; action: string; why?: string; docId?: string }>): StdAlignPreview {
  const changes = picks.map((p) => {
    // F-1212 — 서버처럼 (entityId, itemId) 쌍으로 찾는다(entityId 없는 옛 고름은 첫 행)
    const r = f.rows.find((x) => x.itemId === p.itemId && x.kind === p.kind && (p.entityId === undefined || x.entityId === p.entityId));
    // 승인 용어 행의 ‘용어 적용’ was = 그 처리가 쓰는 칸 전부의 지금 원본 값(실제 서버 형태 — 승인 대기 연결 s 'req' · 신청 문서 ID). 그 밖 행은 예전 그대로
    const was: StdAlignValues = !r
      ? {}
      : r.code === 'T-DONE' && p.action === 'apply_term'
        ? { name: r.name, phys: r.phys, t: r.t, len: r.len, scale: r.scale, domain: r.domainId, term: r.termId, s: 'req', doc: `REQ-${r.itemId}`, cand: null, ...f.raw[r.itemId] }
        : { name: r.name, phys: r.phys, s: r.s, ...f.raw[r.itemId] };
    const fields =
      p.action === 'apply_term' && r?.proposal
        ? { phys: { before: r.phys, after: r.proposal.phys }, term: { before: null, after: r.proposal.termId } }
        : p.action === 'keep_ex'
          ? { s: { before: r?.s ?? null, after: 'ex' }, why: { before: null, after: p.why ?? null } }
          : p.action === 'mark_na'
            ? { s: { before: r?.s ?? null, after: 'na' } }
            : p.action === 'wait_term'
              ? { s: { before: r?.s ?? null, after: 'req' }, doc: { before: null, after: p.docId ?? null } }
              : {};
    // 서버처럼 고름의 entityId를 그대로 돌려준다(사라진 행도 — 옛 고름은 행의 엔터티)
    return { itemId: p.itemId, kind: p.kind, entityId: p.entityId ?? r?.entityId ?? '', action: p.action, fields, was, ...(r ? {} : { skip: 'gone' }) };
  });
  const phys = changes.filter((c) => 'phys' in c.fields && (c.fields as { phys: { before: string; after: string } }).phys.before !== (c.fields as { phys: { before: string; after: string } }).phys.after).length;
  const req = picks.filter((p) => p.action === 'request_term' || p.action === 'decompose_request').length;
  const cand = picks.filter((p) => p.action === 'cand_register').length;
  const mod = changes.filter((c) => Object.keys(c.fields).length && !('skip' in c)).length;
  return {
    basis: BASIS,
    changes: changes as StdAlignPreview['changes'],
    summary: { modelChanges: mod, dictRequests: req, candidates: cand, left: 2, physChanges: phys },
    review: changes.filter((c) => 'skip' in c).map((c) => ({ itemId: c.itemId, kind: c.kind, entityId: c.entityId, why: 'gone' as const })),
  };
}

export function fakeStd(me: Me | null, o: { rows?: StdAlignRow[]; areas?: Area[] } = {}): FakeStd {
  const cat = fakeCatalog(me, [ERP, RQMS], o.areas ?? [A1, A2]);
  const f = cat as FakeStd;
  f.rows = (o.rows ?? ROWS).map((r) => ({ ...r }));
  f.state = 'fresh';
  f.imports = {};
  f.terms = [{ id: 'T-500', name: '고객식별번호', abbr: 'CUST_ID', domainName: 'ID V10', status: 'active' }];
  f.apprReads = 0;
  f.domains = { 'D-0002': '일자V8', 'D-0009': '번호V20' };
  f.stdQueue = {};
  f.raw = {};
  f.stdSent = [];
  f.versions = {};
  f.editions = [{ round: 8, ver: '2025.11', current: true }];
  const catalog = cat.responder;
  const take = (k: keyof FakeStd['stdQueue']) => {
    const r = f.stdQueue[k]?.shift();
    if (r === 'network') throw new TypeError('Failed to fetch');
    return r;
  };
  const responder: Responder = (url, init) => {
    const method = init.method ?? 'GET';
    const u = new URL(url, 'http://x');
    const m = /^\/api\/v1\/areas\/([^/]+)\/versions\/(\d+)\/std-align(?:\/(preview|apply|judge))?$/.exec(u.pathname);
    const body = json(init);
    const headers = new Headers(init.headers);
    if (m) {
      const op = m[3] ?? 'list';
      f.stdSent.push({ op, url, body, headers });
      if (op === 'list') {
        const r = take('list');
        if (r) return r;
        const st = u.searchParams.get('st');
        const items = f.state === 'building' ? [] : f.rows.filter((x) => !st || x.st === st);
        const imp = u.searchParams.get('importId');
        const head = {
          state: f.state,
          basis: f.state === 'building' ? null : BASIS,
          counts: countsOf(f.state === 'building' ? [] : f.rows),
          builtAt: f.state === 'building' ? null : '2026-12-08T09:12:30Z',
          stale: f.state !== 'fresh',
        };
        return { status: 200, body: { head, items, nextCursor: null, import: imp ? (f.imports[imp] ?? null) : null } satisfies StdAlignList };
      }
      if (op === 'preview') return take('preview') ?? { status: 200, body: defaultPreview(f, (body as { picks: Parameters<typeof defaultPreview>[1] }).picks) };
      if (op === 'apply') {
        const r = take('apply');
        f.onApply?.();
        if (r) return r;
        const picks = (body as { picks: unknown[] }).picks;
        return { status: 200, body: { changeBatchId: 'cb1', seqFrom: 129, seqTo: 131, checkpointId: '128-before_bulk', applied: picks.length, review: [], counts: countsOf(f.rows) } };
      }
      return take('judge') ?? { status: 200, body: { basis: BASIS, items: [] } };
    }
    const vl = /^\/api\/v1\/areas\/([^/]+)\/versions$/.exec(u.pathname);
    if (vl && method === 'GET') {
      const xs = f.versions[decodeURIComponent(vl[1]!)];
      if (!xs) return { status: 404, body: { code: 'NOT_FOUND', message: '없음' } };
      return { status: 200, body: { items: xs.map((x) => ({ baseVer: null, freeze: null, rev: 1, work: null, ...x })), latestConfirmed: null } };
    }
    if (u.pathname === '/api/v1/dictionary/common-editions' && method === 'GET') {
      if (!f.editions) return { status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } };
      return { status: 200, body: { items: f.editions.map((e) => ({ baseDate: '2025-11-30', codes: 59, domains: 129, entityTerms: 0, loadedAt: '2026-12-01T00:00:00Z', terms: 13176, words: 3284, ...e })) } };
    }
    if (u.pathname === '/api/v1/dictionary/search') {
      const q = u.searchParams.get('q') ?? '';
      const items = f.terms.filter((t) => t.name.includes(q)).map((t) => ({ ...t, kind: 'term', src: 'org', description: '', ver: 1 }));
      return { status: 200, body: { items, mode: 'contains', nextCursor: null, total: items.length, totalCapped: false } };
    }
    const dom = /^\/api\/v1\/dictionary\/domain\/([^/]+)$/.exec(u.pathname);
    if (dom && method === 'GET') {
      const name = f.domains[decodeURIComponent(dom[1]!)];
      return name ? { status: 200, body: { id: dom[1], kind: 'domain', name, abbr: '', description: '' } } : { status: 404, body: { code: 'NOT_FOUND', message: '없음' } };
    }
    // 검수 기준 제안(표준 제외 규칙 추가 신청 — BH-standardize-035)
    if (u.pathname === '/api/v1/rule-policy/proposals' && method === 'POST') {
      f.stdSent.push({ op: 'propose', url, body, headers });
      const b = body as { k: string; f: string; want: string; why: string };
      return take('propose') ?? { status: 201, body: { id: 7, no: 'PP-007', rev: 1, ...b, label: '속성(모델) · 표준 제외 규칙 이름 패턴', baseVer: 3, state: 'open', by: { id: 'tmodin', name: '김모델' }, at: '2026-12-12T00:00:00.000Z', doneBy: null, doneAt: null } };
    }
    if (u.pathname.startsWith('/api/v1/approvals') && method === 'GET') f.apprReads += 1;
    if (u.pathname === '/api/v1/approvals' && method === 'POST') {
      f.stdSent.push({ op: 'request', url, body, headers });
      return take('request') ?? { status: 201, body: { id: 'REQ-2026-0101' } };
    }
    return catalog(url, init);
  };
  f.responder = responder;
  return f;
}

export const stdSentOf = (f: FakeStd, op: string) => f.stdSent.filter((s) => s.op === op);
