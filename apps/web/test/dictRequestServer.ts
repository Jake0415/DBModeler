// 사전 신청 가짜 서버 — 화면 시험용(iamServer.ts · dictServer.ts 방식). 계약 approvals.openapi.json의 approvalsCreate(POST /api/v1/approvals)만.
// + dictionaryCheckItems(POST /api/v1/dictionary/check — 202b): check가 있으면 그 답, 없으면 501(껍데기). 받은 본문은 checks에.
// 받은 본문 · Idempotency-Key를 남기고, 차례로 정한 응답(queue)이 있으면 그것을 먼저 준다. 같은 키 두 번째는 첫 응답을 그대로(05 §1 멱등).
import type { ApprovalCreate, ApprovalDetail, DictCheckRequest } from '@neodb/api-client';
import type { Canned } from './dictServer';
import type { Responder } from './render';

export interface FakeRequest {
  responder: Responder;
  queue: Canned[];
  sent: Array<{ body: ApprovalCreate; key: string | null }>;
  /** 서버 미리 검사 답 — 없으면 501 */
  check?: (body: DictCheckRequest) => { status: number; body?: unknown } | Promise<{ status: number; body?: unknown }>;
  checks: DictCheckRequest[];
}

/** 201 응답 — 계약 ApprovalDetail 꼴(조각 예시 기준) */
export function createdDoc(body: ApprovalCreate, id = 'REQ-2026-0101'): ApprovalDetail {
  return {
    id,
    type: 'dict',
    title: body.title,
    step: 'da',
    req: 'tmod',
    area: null,
    rev: 1,
    myTurn: false,
    createdAt: '2026-12-07T00:00:00.000Z',
    doneAt: null,
    line: { steps: ['da', 'final'], systemCode: null, policyVer: 1 },
    why: body.why,
    cc: [],
    history: [],
    actions: { approve: false, reject: false, rejectItems: false, withdraw: true },
    items: body.items.map((x, i) => ({
      key: x.key,
      seq: i + 1,
      kind: x.kind,
      op: x.op,
      itemId: x.itemId ?? null,
      itemVer: x.itemVer ?? null,
      name: x.name,
      abbr: x.abbr ?? '',
      dep: [],
      status: 'pending',
      rejectWhy: null,
    })),
  } as ApprovalDetail;
}

/** next = 사전 · 인증 가짜 서버(신청 경로가 아니면 넘긴다) */
export function fakeRequest(next: Responder): FakeRequest {
  const seen = new Map<string, { status: number; body?: unknown }>();
  const f: FakeRequest = {
    queue: [],
    sent: [],
    checks: [],
    responder: (url, init) => {
      const path = new URL(url, 'http://x').pathname;
      if (path === '/api/v1/dictionary/check' && init.method === 'POST') {
        const body = JSON.parse(String(init.body)) as DictCheckRequest;
        f.checks.push(body);
        // 정하지 않으면 문제 없음 — 제출 때 검사 답을 받지 못하면 올리지 않는다(TP3054-02)
        return f.check ? f.check(body) : { status: 200, body: { policyVer: 1, blocking: false, results: body.items.map((x) => ({ key: x.key, problems: [] })) } };
      }
      if (path === '/api/v1/approvals' && init.method === 'POST') {
        const body = JSON.parse(String(init.body)) as ApprovalCreate;
        const key = new Headers(init.headers).get('idempotency-key');
        f.sent.push({ body, key });
        const r = f.queue.shift();
        if (r === 'network') throw new TypeError('Failed to fetch');
        if (r) return r;
        if (key && seen.has(key)) return seen.get(key)!;
        const ok = { status: 201, body: createdDoc(body) };
        if (key) seen.set(key, ok);
        return ok;
      }
      return next(url, init);
    },
  };
  return f;
}
