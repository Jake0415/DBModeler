// 결재(approvals) + 인증 가짜 서버 — 화면 시험용(catalogServer.ts 방식). 모양은 계약 조각(approvals.openapi.json) 그대로.
// 문서마다 이 사용자에게 보이는 상자(boxes)를 정한다 — 열람 판정 · 대기함 판정은 서버(202) 몫이라 시험이 답을 정한다. boxes가 비면 볼 수 없는 문서(404).
// 전이는 If-Match ≠ rev면 409, actions에 없으면 403, 성공하면 단계 · 이력 · rev를 바꾸고 actions를 지운다. 차례 응답(queue)이 있으면 그것을 먼저 준다.
import type { ApprovalDetail, ApprovalHistoryEntry, ApprovalItem, ApprovalPolicy, ApprovalStep, ApprovalSummary, Me } from '@neodb/api-client';
import type { Responder } from './render';

export type Box = 'queue' | 'mine' | 'cc' | 'all';
export type Canned = { status: number; body?: unknown } | 'network' | Promise<{ status: number; body?: unknown }>;
export interface FakeDoc {
  doc: ApprovalDetail;
  /** 이 사용자에게 보이는 상자 — all은 자동(하나라도 있으면) */
  boxes: Box[];
}
export interface FakeAppr {
  responder: Responder;
  me: Me | null;
  docs: FakeDoc[];
  policy: ApprovalPolicy;
  pageSize: number;
  /** 대기함 목록 응답의 handledAny(빈 대기함 문구 갈래 — BH-approvals-027). undefined면 칸을 싣지 않는다 */
  handledAny?: boolean;
  /** 요청별 차례 응답 — 키: list · get · approve · reject · rejectItems · withdraw · getPolicy · updatePolicy */
  queue: Partial<Record<string, Canned[]>>;
  sent: Array<{ url: string; method: string; body: unknown; headers: Headers }>;
  /** 승인 · 반려 직전 문서(실행 취소가 되돌릴 상태 — T-P3-004 approvalsUndo). 문서 ID → 그때 상세 · 그 상자 */
  prior: Record<string, { doc: ApprovalDetail; boxes: Box[] }>;
  /** 처리 id(opId — 004 수정 2)별 그 처리 첫 요청 직전 문서. 반려 표시(reject-items)와 승인(approve)이 같은 opId면 승인의 실행 취소가 반려 표시 전으로 되돌린다 */
  opPrior: Record<string, { opId: string; doc: ApprovalDetail; boxes: Box[] }>;
}

export const NOT_FOUND = { status: 404, body: { code: 'NOT_FOUND', message: '찾지 못했습니다. 찾는 대상이 없습니다. 주소를 확인하세요' } };
export const STALE = { status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: '저장하지 않았습니다. 그사이 다른 사람이 먼저 바꿨습니다. 최신 상태를 다시 불러온 뒤 고치세요' } };
export const FORBIDDEN = { status: 403, body: { code: 'FORBIDDEN', message: '하지 않았습니다. 권한이 없습니다. 담당자에게 문의하세요' } };

export const item = (o: Partial<ApprovalItem> & { key: string; name: string }): ApprovalItem => ({ abbr: '', dep: [], itemId: null, itemVer: null, kind: 'word', op: 'add', rejectWhy: null, seq: 1, status: 'pending', ...o });
export const hist = (o: Partial<ApprovalHistoryEntry> & Pick<ApprovalHistoryEntry, 'act' | 'step'>): ApprovalHistoryEntry => ({ at: '2026-12-06T02:03:00.000Z', forId: null, items: [], label: '', self: false, who: 'tda', whoName: '시험 DA', why: '', ...o });
export const NO_ACTS = { approve: false, reject: false, rejectItems: false, withdraw: false };
export const DECIDE = { approve: true, reject: true, rejectItems: true, withdraw: false };
export const doc = (o: Partial<ApprovalDetail> & { id: string }): ApprovalDetail => ({
  area: null,
  createdAt: '2026-12-05T01:00:00.000Z',
  doneAt: null,
  line: { policyVer: 1, steps: ['da', 'final'], systemCode: null },
  myTurn: false,
  req: 'tmod',
  reqName: '시험 모델러(외주)',
  rev: 1,
  step: 'da',
  title: `제목 ${o.id}`,
  type: 'dict',
  actions: { ...NO_ACTS },
  cc: [],
  history: [],
  items: [item({ key: 'k1', name: '고객', abbr: 'CUST' }), item({ key: 'k2', name: '고객번호', kind: 'term', dep: ['고객'], seq: 2 })],
  why: '신청 사유입니다',
  ...o,
});
const summaryOf = (d: ApprovalDetail): ApprovalSummary => {
  const { actions: _a, cc: _c, history: _h, items: _i, why: _w, ...s } = d;
  return s;
};
const json = (init: RequestInit): unknown => (typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined);
const nextOf = (d: ApprovalDetail): ApprovalStep => {
  const i = d.line.steps.indexOf(d.step as never);
  return d.line.steps[i + 1] ?? 'done';
};

export function fakeAppr(me: Me | null, docs: FakeDoc[] = [], policy: Partial<ApprovalPolicy> = {}): FakeAppr {
  const f: FakeAppr = {
    me,
    docs: docs.map((x) => ({ doc: structuredClone(x.doc), boxes: [...x.boxes] })),
    policy: { finalDict: true, selfAppr: false, updatedAt: null, updatedBy: null, ver: 0, ...policy },
    pageSize: 50,
    queue: {},
    sent: [],
    prior: {},
    opPrior: {},
    responder: (url, init) => {
      const method = init.method ?? 'GET';
      const body = json(init);
      const headers = new Headers(init.headers);
      f.sent.push({ url, method, body, headers });
      const u = new URL(url, 'http://x');
      const path = u.pathname;
      const take = (k: string) => {
        const r = f.queue[k]?.shift();
        if (r === 'network') throw new TypeError('Failed to fetch');
        return r;
      };
      if (path === '/api/v1/auth/me') {
        const r = take('me');
        if (r) return r;
      }
      // 영역 읽기(표준 맞추기 띠의 영역 기준 권한 — G6F05 수정 1). 차례 응답(area)이 없으면 404
      if (path.startsWith('/api/v1/areas/') && path.split('/').length === 5 && method === 'GET') return take('area') ?? NOT_FOUND;
      if (path === '/api/v1/auth/me') return f.me ? { status: 200, body: f.me } : { status: 401, body: { code: 'AUTH_REQUIRED', message: 'x' } };
      if (path === '/api/v1/approval-policy' && method === 'GET') return take('getPolicy') ?? { status: 200, body: f.policy };
      if (path === '/api/v1/approval-policy' && method === 'PUT') {
        const r = take('updatePolicy');
        if (r) return r;
        if (headers.get('if-match') !== String(f.policy.ver)) return STALE;
        const b = body as { finalDict: boolean; selfAppr: boolean; goalPct?: number; slaDays?: number };
        // 운영 목표(goalPct · slaDays — T-P5-005)는 정책에 있거나 본문에 왔을 때만 싣는다(없던 정책의 응답 모양은 그대로)
        const goal = (k: 'goalPct' | 'slaDays') => (b[k] ?? f.policy[k]) !== undefined ? { [k]: b[k] ?? f.policy[k] } : {};
        f.policy = { finalDict: b.finalDict, selfAppr: b.selfAppr, ver: f.policy.ver + 1, updatedAt: '2026-12-07T03:00:00.000Z', updatedBy: f.me?.id ?? null, ...goal('goalPct'), ...goal('slaDays') };
        return { status: 200, body: f.policy };
      }
      if (path === '/api/v1/approvals' && method === 'GET') {
        const r = take('list');
        if (r) return r;
        const box = (u.searchParams.get('box') ?? 'queue') as Box;
        const ty = u.searchParams.get('type');
        const sp = u.searchParams.get('step');
        const list = f.docs
          .filter((x) => (box === 'all' ? x.boxes.length > 0 : x.boxes.includes(box)))
          .filter((x) => (!ty || x.doc.type === ty) && (!sp || x.doc.step === sp))
          .map((x) => summaryOf(x.doc));
        const start = Number(u.searchParams.get('cursor') ?? 0);
        const next = start + f.pageSize < list.length ? String(start + f.pageSize) : null;
        const handled = box === 'queue' && f.handledAny !== undefined ? { handledAny: f.handledAny } : {};
        return { status: 200, body: { items: list.slice(start, start + f.pageSize), nextCursor: next, ...handled } };
      }
      // 사전 미리 검사(결재 검사 결과 포트 — G6F05). 차례 응답(check)이 없으면 404(검사 결과 없음)
      if (path === '/api/v1/dictionary/check' && method === 'POST') return take('check') ?? NOT_FOUND;
      // 사전 항목 상세(변경 항목의 지금 도메인 — TPG6F34-R1-02). 차례 응답(item)이 없으면 404
      if (/^\/api\/v1\/dictionary\/(word|domain|term|entity-term|code)\/[^/]+$/.test(path) && method === 'GET') return take('item') ?? NOT_FOUND;
      const m = /^\/api\/v1\/approvals\/([^/]+)(?:\/(approve|reject|reject-items|withdraw|comments|undo|recheck))?$/.exec(path);
      if (!m) return NOT_FOUND;
      // 실행 취소는 결정 뒤 상자에서 빠진 문서도 찾는다(결정 전 상태가 있을 때)
      const x = f.docs.find((y) => y.doc.id === decodeURIComponent(m[1]!) && (y.boxes.length > 0 || (m[2] === 'undo' && !!f.prior[y.doc.id])));
      const op = m[2];
      if (!op) return take('get') ?? (x ? { status: 200, body: x.doc } : NOT_FOUND);
      const key = op === 'reject-items' ? 'rejectItems' : op;
      const r = take(key);
      if (r) return r;
      if (!x) return NOT_FOUND;
      const d = x.doc;
      if (op === 'comments') {
        // 의견 — 결재에 영향 없음(단계 · rev 그대로), 붙은 이력 행을 돌려줌(계약 ApprovalsCommentResponses 201)
        const me1 = f.me!;
        const h = hist({ act: 'comment', step: d.step as 'da', at: '2026-12-07T04:00:00.000Z', who: me1.id, whoName: me1.name, why: (body as { text: string }).text.trim(), label: '의견' });
        d.history.push(h);
        return { status: 201, body: h };
      }
      if (op === 'recheck') {
        // 반려 표시 재검사(F-828) — 차례 응답이 없으면 뺀 항목 · 반려된 항목을 빼고 모두 통과
        const ex = (body as { exclude: string[] }).exclude;
        return { status: 200, body: { rulesVer: 1, items: d.items.filter((it) => it.status !== 'rejected' && !ex.includes(it.key)).map((it) => ({ key: it.key, problems: [] })) } };
      }
      if (op === 'undo') {
        // 실행 취소(T-P3-004) — 차례 응답이 없으면 rev가 같을 때 결정 전 상태로(rev + 1 · 이력 undo)
        const p = f.prior[d.id];
        if (!p) return { status: 409, body: { code: 'CONFLICT_STATE', message: '되돌릴 결정이 없습니다 — 문서를 새로 읽은 뒤 확인하세요', detail: { undo: 'UNDO_NONE' } } };
        if (headers.get('if-match') !== String(d.rev)) return { status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: '그사이 다른 화면에서 바뀐 내용이 있어 되돌리지 않았습니다', detail: { undo: 'UNDO_CHANGED' } } };
        const back = structuredClone(p.doc);
        back.rev = d.rev + 1;
        back.history = [...d.history, hist({ act: 'undo' as ApprovalHistoryEntry['act'], step: back.step, who: f.me!.id, whoName: f.me!.name })];
        x.doc = back;
        x.boxes = [...p.boxes];
        delete f.prior[d.id];
        return { status: 200, body: back };
      }
      if (headers.get('if-match') !== String(d.rev)) return STALE;
      // 처리 id(opId — 계약 ApprovalActBody · ApprovalRejectItemsBody 선택 칸 uuid). 형식이 틀리면 400
      const opId = (body as { opId?: unknown } | undefined)?.opId;
      if (opId !== undefined && (typeof opId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(opId)))
        return { status: 400, body: { code: 'VALIDATION_FORMAT', message: '처리 id 형식이 틀립니다' } };
      if (op === 'reject-items' && typeof opId === 'string' && f.opPrior[d.id]?.opId !== opId) f.opPrior[d.id] = { opId, doc: structuredClone(d), boxes: [...x.boxes] };
      if (op === 'approve' || op === 'reject') {
        // 같은 처리 id의 반려 표시가 앞섰으면 그 직전 상태로 되돌린다(rules apprUndoWithItems — 같은 op_id의 reject_items만 복원)
        const same = op === 'approve' && typeof opId === 'string' && f.opPrior[d.id]?.opId === opId ? f.opPrior[d.id]! : null;
        f.prior[d.id] = same ? { doc: same.doc, boxes: same.boxes } : { doc: structuredClone(d), boxes: [...x.boxes] };
        delete f.opPrior[d.id];
      }
      const why = (body as { why?: string }).why ?? '';
      const me2 = f.me!;
      const base = { at: '2026-12-07T04:00:00.000Z', who: me2.id, whoName: me2.name, why };
      if (op === 'approve') {
        if (!d.actions.approve) return FORBIDDEN;
        const self = d.req === me2.id;
        d.history.push(hist({ ...base, act: 'approve', step: d.step, self }));
        if (self && d.step === 'da' && !d.line.steps.includes('final')) d.line = { ...d.line, steps: [...d.line.steps, 'final'] };
        d.step = nextOf(d);
        if (d.step === 'done') {
          d.doneAt = base.at;
          d.items = d.items.map((it) => (it.status === 'pending' ? { ...it, status: 'applied' } : it));
        }
      } else if (op === 'reject') {
        if (!d.actions.reject) return FORBIDDEN;
        d.history.push(hist({ ...base, act: 'reject', step: d.step }));
        d.step = 'rejected';
      } else if (op === 'reject-items') {
        if (!d.actions.rejectItems) return FORBIDDEN;
        const keys = (body as { items: string[] }).items;
        d.items = d.items.map((it) => (keys.includes(it.key) ? { ...it, status: 'rejected', rejectWhy: why } : it));
        d.history.push(hist({ ...base, act: 'reject_items', step: d.step, items: keys }));
        d.rev += 1;
        return { status: 200, body: d };
      } else {
        if (!d.actions.withdraw) return FORBIDDEN;
        d.history.push(hist({ ...base, act: 'withdraw', step: d.step }));
        d.step = 'withdrawn';
      }
      d.rev += 1;
      d.myTurn = false;
      d.actions = { ...NO_ACTS };
      x.boxes = x.boxes.filter((b) => b !== 'queue');
      return { status: 200, body: d };
    },
  };
  return f;
}

/** 보낸 요청 중 경로(검색 빼고)와 방법이 맞는 것 */
export const sentOf = (f: FakeAppr, method: string, path: string) => f.sent.filter((s) => s.method === method && new URL(s.url, 'http://x').pathname === path);
