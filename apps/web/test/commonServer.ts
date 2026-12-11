// 공통표준 새 판 가짜 서버(T-P3-604) — 계약 조각 common-editions.openapi.json의 응답 모양. 공통표준 경로가 아니면 next(dictServer)로 넘긴다.
import type { Responder } from './render';
import type { CommonBatch, CommonRow, EditionItem } from '../src/pages/std-common/port';

export const COUNTS = { add: 3, change: 1, retire: 2, word: 3, domain: 0, term: 2, code: 1, newWord: 2, newDomain: 0, newTerm: 1, block: 1, warn: 1, satisfied: 0 };
export const batch = (o: Partial<CommonBatch> = {}): CommonBatch => ({
  id: 'b1', no: 'CE-2026-0001', status: 'ready', ver: '2026.05', baseVer: '2025.11', baseRound: 8, round: null, by: 'tda', byName: '시험 DA', mine: true,
  createdAt: '2026-12-11T01:00:00.000Z', submittedAt: null, expiresAt: null, fileName: '공공데이터 공통표준(2026.05월).xlsx', rowsTotal: 16600, rowsDone: 16600,
  counts: COUNTS, picked: 4, errorCode: null, errorMsg: null, rev: 2, stale: false, doc: null, apply: { state: 'none', done: 0, error: null, at: null }, ...o,
});
export const row = (o: Partial<CommonRow> & { n: number; name: string }): CommonRow => ({
  key: `add:word:${o.name}:AB`, change: 'add', kind: 'word', abbr: 'AB', itemId: null, itemVer: null, missing: false, supplement: false, fields: {}, values: {}, issues: [], uses: 0, usesPartial: false, picked: true, ...o,
});
const hit = (id: string, name: string, abbr: string, domain: string | null = null) => ({ id, name, abbr, domain });
export const ROWS: CommonRow[] = [
  row({ n: 1, name: '탄소', abbr: 'CRBN', key: 'add:word:탄소:CRBN' }),
  row({ n: 2, name: '산출물', abbr: 'OTPT', key: 'add:word:산출물:OTPT', picked: false, issues: [{ code: 'same_name', level: 'block', n: 1, items: [hit('W-O0102', '산출물', 'DLVRBL')] }] }),
  row({ n: 3, name: '고객요청명', kind: 'term', abbr: 'CUST_REQ_NM', key: 'add:term:고객요청명:CUST_REQ_NM', values: { domain: '명V100' }, issues: [{ code: 'same_words', level: 'warn', n: 1, items: [hit('T-O00007', '요청고객명', 'REQ_CUST_NM', '명V100')] }] }),
  row({ n: 4, name: '가족관계', kind: 'code', abbr: 'FAM_REL', change: 'change', itemId: 'C-S001', key: 'change:C-S001', fields: { values: { before: [{ value: '01', meaning: '본인' }], after: [{ value: '01', meaning: '본인' }, { value: '03', meaning: '자녀' }] } } }),
  row({ n: 5, name: '옛단어', change: 'retire', itemId: 'W-C0003', key: 'retire:W-C0003', uses: 2 }),
  row({ n: 6, name: '빠진용어', kind: 'term', change: 'retire', itemId: 'T-C00022', key: 'retire:T-C00022', missing: true, picked: false }),
];
type Reply = { status: number; body?: unknown };

export interface FakeCommon {
  responder: Responder;
  batches: CommonBatch[];
  rows: CommonRow[];
  /** 정하면 올리기 응답을 바꾼다 — 없으면 reading 묶음을 만들고 다음 조회에서 ready가 된다 */
  onUpload: Reply | null;
  submit: Reply | null;
  supplement: Reply | null;
  pick: Reply | null;
  items: EditionItem[];
  sent: Array<{ method: string; path: string; body: unknown; ifMatch: string | null; query: URLSearchParams }>;
}
const NOT_FOUND = { status: 404, body: { code: 'NOT_FOUND', message: '찾지 못했습니다. 찾는 대상이 없습니다. 주소를 확인하세요' } };
const STALE = { status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: '저장하지 않았습니다. 그사이 바뀌었습니다. 다시 불러오세요' } };
const levelOf = (r: CommonRow) => (r.issues.some((i) => i.level === 'block') ? 'block' : r.issues.length ? 'warn' : null);

export function fakeCommon(next: Responder, batches: CommonBatch[] = []): FakeCommon {
  const f: FakeCommon = {
    batches, rows: structuredClone(ROWS), onUpload: null, submit: null, supplement: null, pick: null, items: [], sent: [],
    responder: (url, init) => {
      const u = new URL(url, 'http://x');
      const path = u.pathname, method = init.method ?? 'GET';
      if (!path.startsWith('/api/v1/common-')) return next(url, init);
      const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : init.body instanceof FormData ? Object.fromEntries(init.body.entries()) : undefined;
      const ifMatch = new Headers(init.headers).get('if-match');
      f.sent.push({ method, path, body, ifMatch, query: u.searchParams });
      const m = /^\/api\/v1\/common-batches(?:\/([^/]+))?(?:\/(.+))?$/.exec(path);
      if (!m) {
        if (path.endsWith('/compare')) return { status: 200, body: { counts: { add: 1, change: 0, retire: 0 }, items: [{ change: 'add', kind: 'word', id: 'W-C3285', name: '탄소', fields: {} }], nextCursor: null } };
        return { status: 200, body: { items: f.items, nextCursor: null } };
      }
      if (!m[1]) {
        if (method === 'GET') return { status: 200, body: { items: f.batches.filter((b) => b.status !== 'discarded'), nextCursor: null } };
        if (f.onUpload) return f.onUpload;
        const up = body as { file: File; ver: string };
        const b = batch({ id: `b${f.batches.length + 1}`, status: 'reading', counts: null, rowsTotal: 0, rowsDone: 0, picked: 0, rev: 1, fileName: up.file.name, ver: up.ver });
        f.batches.unshift(b);
        return { status: 202, body: { ...b } };
      }
      const b = f.batches.find((x) => x.id === m[1]);
      if (!b) return NOT_FOUND;
      const act = m[2] ?? '';
      if (!act) {
        if (b.status === 'reading') Object.assign(b, { status: 'ready', counts: COUNTS, rowsTotal: 16600, rowsDone: 16600, picked: 4, rev: 2 });
        return { status: 200, body: { ...b } };
      }
      if (act === 'rows') {
        const q = u.searchParams;
        const all = f.rows.filter((r) => (!q.get('change') || r.change === q.get('change')) && (!q.get('kind') || r.kind === q.get('kind')) && (!q.get('level') || levelOf(r) === q.get('level')) && (!q.get('picked') || String(r.picked) === q.get('picked')));
        const from = Number(q.get('cursor') ?? 0), limit = Number(q.get('limit') ?? 200);
        return { status: 200, body: { items: structuredClone(all.slice(from, from + limit)), nextCursor: from + limit < all.length ? String(from + limit) : null } };
      }
      if (act === 'conflicts') return new Response('csv', { status: 200, headers: { 'content-type': 'text/csv', 'content-disposition': "attachment; filename*=UTF-8''a.csv" } });
      const canned = act === 'submit' ? f.submit : act === 'picks' ? f.pick : act.startsWith('supplements') ? f.supplement : null;
      if (canned) return canned;
      if (ifMatch !== String(b.rev)) return STALE;
      b.rev += 1;
      if (act === 'picks') {
        const p = body as { picked: boolean; keys?: string[]; all?: { change?: string; kind?: string } };
        const want = (r: CommonRow) => (p.keys ? p.keys.includes(r.key) : (!p.all?.change || r.change === p.all.change) && (!p.all?.kind || r.kind === p.all.kind));
        for (const r of f.rows) if (want(r) && !(p.picked && levelOf(r) === 'block')) r.picked = p.picked;
        b.picked = f.rows.filter((r) => r.picked).length;
      }
      if (act === 'discard') b.status = 'discarded';
      if (act === 'submit') {
        Object.assign(b, { status: 'submitted', round: (body as { round: number }).round });
        return { status: 201, body: { docId: 'REQ-2026-0031', title: '공통표준 9차(2026.05) 반영 — 4건', n: 4 } };
      }
      return { status: 200, body: { ...b } };
    },
  };
  return f;
}
