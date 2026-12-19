// 사전 엑셀 일괄 가짜 서버 — 화면 시험용(MSW 없음). 응답 모양은 계약 조각 packages/api-client/contract/fragments/dict-batch.openapi.json(T-P3-101) 그대로.
// 묶음: 올리기(202 reading) → GET마다 진행(readSteps번) → ready(임시 저장 · counts) | failed(fail 코드). 쓰기(매핑 · 취소)는 If-Match = rev(다르면 409).
import { DICT_BATCH_HEADER_SPECS, DICT_ROW_STATES, type DictBatchCounts, type DictBatchKind, type DictBatchMode } from '@neodb/domain';
import { dictBatchDocSub, dictBatchItems, dictBatchPlan, mapHeaders, type HeaderSpec } from '@neodb/rules';
import type { Me } from '@neodb/api-client';
import type { DictBatch, DictBatchEdit, DictBatchFixes, DictBatchItem, DictBatchPlan, DictBatchRow, HeaderMap } from '../src/pages/excel-import/types';
import { fakeAuth } from './authServer';
import type { Responder } from './render';

/** then — 그 응답을 돌려준 뒤 서버 상태를 바꿈(예: 취소 거절 뒤 묶음이 submitted) */
type Answer = { status: number; body?: unknown; then?: (b: DictBatch | null) => void };

/**
 * 열 매핑 PUT — 실제 서버처럼 파일 머리글에 요청 overrides만 rules mapHeaders로 적용(계약 1136줄).
 * 복사 구현을 두지 않는다 — 중복 머리글 우선순위(수동 연결 우선) · 필수 열 해제 누락을 서버와 같게 계산(TP3104-R3-01).
 */
function applyOverrides(kind: DictBatchKind, hm: HeaderMap, ov: Record<string, string | null>): HeaderMap {
  const m = mapHeaders(
    hm.columns.map((c) => c.header),
    DICT_BATCH_HEADER_SPECS[kind] as unknown as HeaderSpec,
    Object.fromEntries(Object.entries(ov).map(([i, k]) => [Number(i), k])),
  );
  return { columns: m.columns, missing: m.missing, req: m.req, legacy: m.legacy };
}

export const COUNTS: DictBatchCounts = { new: 3, chg: 2, same: 1, waitSame: 1, waitDiff: 1, conflict: 1, pick: 1, pre: 1, err: 4, missing: 1 };

export function batchOf(o: Partial<DictBatch> = {}): DictBatch {
  return {
    id: 'b-new',
    no: 'UP-2026-0007',
    kind: 'term',
    mode: 'roundtrip',
    status: 'reading',
    state: '검증 중',
    by: 'tmod',
    byName: '시험 모델러(외주)',
    createdAt: '2026-11-16T00:12:00Z',
    updatedAt: '2026-11-16T00:19:00Z',
    expiresAt: null,
    submittedAt: null,
    rowsTotal: 128,
    rowsDone: 0,
    progress: 0,
    counts: null,
    holdLeft: 0,
    errorCode: null,
    errorMsg: null,
    rev: 1,
    fixRev: 0,
    lastStep: 4,
    fileName: '요구사항관리_용어_2차.xlsx',
    fileSha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    fileBytes: 38000,
    fileType: 'xlsx',
    encoding: null,
    baselineId: 'BL-20261116-0905',
    checkVer: 3,
    dictRev: 120,
    parentId: null,
    holdNext: null,
    basketN: null,
    roundTripAt: null,
    docs: [],
    ...o,
  };
}

/** 종류별 머리글 매핑(목업 KC.map 예시) */
export const HEADERS: Record<DictBatchKind, HeaderMap> = {
  term: {
    columns: [
      { index: 0, header: '용어명', key: 'name', status: 'auto' },
      { index: 1, header: '표준도메인', key: 'dom', status: 'auto' },
      { index: 2, header: '용어설명', key: 'desc', status: 'auto' },
      { index: 3, header: '영문약어', key: 'abbr', status: 'auto' },
      { index: 4, header: '항목ID', key: '_id', status: 'auto' },
      { index: 5, header: '담당자', key: null, status: 'ignored' },
    ],
    missing: [],
    req: '2/2',
    legacy: false,
  },
  word: {
    columns: [
      { index: 0, header: '단어명', key: 'name', status: 'auto' },
      { index: 1, header: '영문약어', key: 'abbr', status: 'auto' },
      { index: 2, header: '영문명', key: 'eng', status: 'auto' },
    ],
    missing: [],
    req: '3/3',
    legacy: false,
  },
  domain: {
    columns: [
      { index: 0, header: '도메인분류명', key: 'dg', status: 'auto' },
      { index: 1, header: '데이터타입', key: 'type', status: 'auto' },
      { index: 2, header: '데이터길이', key: 'len', status: 'auto' },
      { index: 3, header: '소수점길이', key: 'scale', status: 'auto' },
      { index: 4, header: '도메인명', key: 'name', status: 'auto' },
    ],
    missing: [],
    req: '3/3',
    legacy: false,
  },
  code: {
    columns: [
      { index: 0, header: '코드ID', key: 'grp', status: 'auto' },
      { index: 1, header: '코드값', key: 'v', status: 'auto' },
      { index: 2, header: '코드값명', key: 'nm', status: 'auto' },
    ],
    missing: [],
    req: '3/3',
    legacy: false,
  },
};

export const rowOf = (o: Partial<DictBatchRow> & { n: number }): DictBatchRow => ({
  r: o.n + 1,
  itemId: null,
  itemVer: null,
  values: { name: '산출물제출일자', dom: '연월일C8', desc: '산출물을 제출한 날짜', abbr: 'DLVRBL_SBMT_YMD' },
  st: 'new',
  rule: null,
  bad: null,
  why: '신규',
  doc: null,
  warn: null,
  // 생성 DictBatchRow의 필수 칸(서버는 늘 싣는다 — 값 없음 = null)
  probs: null, word: null, old: null, three: null, cands: null, pick: null, choice: null, unuseWhy: null, fixed: null,
  ...o,
});

export interface FakeBatches {
  responder: Responder;
  state: { batch: DictBatch | null; reads: number };
  /** 올리기 응답을 차례로 정함(없으면 202 새 묶음) */
  upload: Answer[];
  /** 읽는 중 → 끝까지 GET 횟수 */
  readSteps: number;
  /** 끝날 때 failed로(errorCode · errorMsg) */
  fail: { code: string; msg: string | null } | null;
  /** 검증이 끝날 때의 fixRev(이어서 고친 묶음 흉내) */
  readyFixRev: number;
  /** 검증이 끝날 때 counts를 rows에서 센다(5단계 시험) — 아니면 COUNTS */
  countRows: boolean;
  /** 최근 업로드 목록 */
  recent: DictBatch[];
  /** 목록 응답을 바꿈(예: 500) */
  listAnswer: Answer | null;
  rows: DictBatchRow[];
  /** 취소 응답을 차례로 정함(없으면 200 discarded) */
  discard: Answer[];
  /** 있으면 올리기 응답을 이 약속이 풀릴 때까지 늦춘다(늦은 응답 시험) */
  uploadGate: Promise<void> | null;
  /** 종류별 머리글 매핑을 바꿈(예: 필수 열 빠짐) — 열 매핑 PUT 뒤에는 고른 열을 반영한 매핑으로 */
  headerMap: Partial<Record<DictBatchKind, HeaderMap>>;
  /**
   * 5단계 고치기 재판정(서버 rules classifyDictRow 흉내) — 값을 얹은 행을 받아 판정한 행을 돌려준다.
   * 없으면 기본: 오류 칸을 고치면 신규, 값이 'BAD'로 시작하면 오류(그 칸 · ‘규칙 위반 — …’)
   */
  judge: ((next: DictBatchRow, prev: DictBatchRow, source: DictBatchFixes['source']) => DictBatchRow) | null;
  /** 고치기 응답을 차례로 정함(없으면 판정 — null 칸도 판정) */
  fixAnswer: Array<Answer | null>;
  /** 고치기에서 서버가 건너뛸 행(사유) — 저장하지 않고 skipped로 돌려준다 */
  skip: ((e: DictBatchFixes['edits'][number]) => string | null) | null;
  /** 있으면 고치기 응답을 이 약속이 풀릴 때까지 늦춘다(겹친 요청 시험) — 판정은 풀린 뒤 도착 순서대로 */
  fixGate: Promise<void> | null;
  /** 결과 행 쪽(limit 1000) 응답을 차례로 정함(null = 보통 응답) */
  rowsAnswer: Array<Answer | null>;
  /** 있으면 둘째 쪽부터(cursor 있음) 응답을 이 약속이 풀릴 때까지 늦춘다(받는 중 시험) */
  rowsGate: Promise<void> | null;
  /** 파일 응답(없으면 200 XLSX) */
  fileAnswer: Answer | null;
  /** GET 묶음의 stale(다시 검증 배너) — 다시 검증하면 비운다 */
  stale: { what: 'policy' | 'dict'; msg: string } | null;
  /** 6단계 신청 계획 응답(없으면 rules dictBatchPlan · dictBatchItems로 계산) · 막는 이유 */
  planAnswer: Answer | null;
  planBlocks: string[];
  /** 신청 응답을 차례로 정함(없으면 token · If-Match 확인 뒤 201 · 결재 문서 REQ-2026-0040) */
  submitAnswer: Answer[];
  /** 다시 검증 응답을 차례로 정함(없으면 202 reading → readSteps번 뒤 ready) */
  revalidateAnswer: Answer[];
  /** 보낸 요청 */
  sent: Array<{ url: string; method: string; body: unknown; headers: Record<string, string>; form?: Record<string, string> }>;
}

function headersOf(init: RequestInit): Record<string, string> {
  const h = new Headers(init.headers);
  const o: Record<string, string> = {};
  h.forEach((v, k) => (o[k] = v));
  return o;
}

export function fakeBatches(me: Me): FakeBatches {
  const auth = fakeAuth(me);
  /** 파일 머리글로 정한 처음 매핑(첫 열 매핑 PUT 때 붙잡음) — 매핑 PUT은 늘 이것에 요청 overrides만 적용 */
  const baseMap: Partial<Record<DictBatchKind, HeaderMap>> = {};
  const f: FakeBatches = {
    state: { batch: null, reads: 0 },
    upload: [],
    readSteps: 2,
    fail: null,
    readyFixRev: 0,
    countRows: false,
    recent: [],
    listAnswer: null,
    rows: [rowOf({ n: 1 }), rowOf({ n: 2, st: 'err', rule: 'D-NOTFOUND', bad: 'dom', why: "도메인 '연월일C9' 없음", values: { name: '프로젝트종료일자', dom: '연월일C9' } })],
    discard: [],
    judge: null,
    fixAnswer: [],
    skip: null,
    fixGate: null,
    rowsAnswer: [],
    rowsGate: null,
    fileAnswer: null,
    uploadGate: null,
    headerMap: {},
    stale: null,
    planAnswer: null,
    planBlocks: [],
    submitAnswer: [],
    revalidateAnswer: [],
    sent: [],
    responder: (url, init) => {
      const method = init.method ?? 'GET';
      const u = new URL(url, 'http://x');
      const p = u.pathname;
      if (!p.startsWith('/api/v1/dict-batches') && p !== '/api/v1/dict-exports') return auth.responder(url, init);
      let form: Record<string, string> | undefined;
      let body: unknown;
      if (init.body instanceof FormData) {
        form = {};
        for (const [k, v] of init.body.entries()) form[k] = typeof v === 'string' ? v : `file:${(v as File).name}`;
      } else if (typeof init.body === 'string') body = JSON.parse(init.body) as unknown;
      const headers = headersOf(init);
      f.sent.push({ url, method, body, headers, ...(form ? { form } : {}) });
      const b = f.state.batch;
      const stale = (): Answer | null => (b && headers['if-match'] !== String(b.rev) ? { status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: '다른 곳에서 바뀌었습니다' } } : null);

      if (p === '/api/v1/dict-exports' && method === 'POST') {
        const k = (body as { kind?: DictBatchKind } | undefined)?.kind ?? 'term';
        // 서버 이름 규칙(apps/api dict-batch-files — KDA표준사전_{종류}_{KST 시각}_빈양식.xlsx, T-P4-010 F-1267)
        const name = `KDA표준사전_${({ term: '용어', word: '단어', domain: '도메인', code: '코드값' } as const)[k]}_20261118-0930_빈양식.xlsx`;
        return new Response(new Blob(['PK']), {
          status: 200,
          headers: { 'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}` },
        });
      }
      if (p === '/api/v1/dict-batches' && method === 'POST') {
        const gate = f.uploadGate;
        f.uploadGate = null;
        const q = f.upload.shift();
        let ans: Answer;
        if (q) ans = q;
        else {
          const kind = (form?.kind ?? 'term') as DictBatchKind;
          const fileName = (form?.file ?? 'file:x.xlsx').slice(5);
          f.state.batch = batchOf({ kind, mode: (form?.mode ?? 'roundtrip') as DictBatchMode, fileName, baselineId: form?.mode === 'init' ? null : 'BL-20261116-0905' });
          f.state.reads = 0;
          ans = { status: 202, body: f.state.batch };
        }
        return gate ? gate.then(() => ans) : ans;
      }
      if (p === '/api/v1/dict-batches' && method === 'GET') {
        if (f.listAnswer) return f.listAnswer;
        return { status: 200, body: { items: f.recent, nextCursor: null } };
      }
      const m = /^\/api\/v1\/dict-batches\/([^/]+)(\/[a-z]+)?(?:\/(?:original|fixed|guide|applied))?$/.exec(p);
      if (!m || !b || m[1] !== b.id) return { status: 404, body: { code: 'NOT_FOUND', message: '찾을 수 없습니다' } };
      const sub = m[2] ?? '';
      if (sub === '' && method === 'GET') {
        if (b.status === 'reading') {
          f.state.reads++;
          const pct = Math.min(100, Math.round((100 * f.state.reads) / f.readSteps));
          if (f.state.reads >= f.readSteps) {
            if (f.fail) Object.assign(b, { status: 'failed', state: '검증 중', errorCode: f.fail.code, errorMsg: f.fail.msg, rev: b.rev + 1 });
            else Object.assign(b, { status: 'ready', state: '임시 저장', progress: 100, rowsDone: b.rowsTotal, counts: f.countRows ? countsOf(f.rows) : COUNTS, fixRev: f.readyFixRev, rev: b.rev + 1, updatedAt: '2026-11-16T00:21:00Z' });
          } else Object.assign(b, { progress: pct, rowsDone: Math.round((b.rowsTotal * pct) / 100) });
        }
        return { status: 200, body: { batch: { ...b }, headerMap: f.headerMap[b.kind] ?? HEADERS[b.kind], stale: f.stale } };
      }
      if (sub === '/plan' && method === 'GET') {
        if (f.planAnswer) return f.planAnswer;
        return { status: 200, body: planOf(f, b) };
      }
      if (sub === '/submit' && method === 'POST') {
        const q = f.submitAnswer.shift();
        if (q) {
          q.then?.(b);
          return { status: q.status, body: q.body };
        }
        const s = stale();
        if (s) return s;
        if (b.status !== 'ready') return { status: 409, body: { code: 'CONFLICT_STATE', message: '그사이 상태가 바뀌었습니다', detail: { status: b.status } } };
        if ((body as { token?: string }).token !== planOf(f, b).token) return { status: 409, body: { code: 'DICT_BATCH_CHANGED', message: '신청하지 않았습니다', detail: { what: 'fix', rows: [] } } };
        const p = planOf(f, b);
        const doc = { id: 'REQ-2026-0040', step: 'da' as const, title: `엑셀 일괄 — 용어 ${p.items.length}건 (${b.fileName})`, part: 0, n: p.items.length, sub: p.sub };
        Object.assign(b, { status: 'submitted', state: '신청됨', rev: b.rev + 1, submittedAt: '2026-11-16T00:30:00Z', docs: [...b.docs, doc] });
        return { status: 201, body: { batch: { ...b }, docs: b.docs } };
      }
      if (sub === '/revalidate' && method === 'POST') {
        const q = f.revalidateAnswer.shift();
        if (q) return { status: q.status, body: q.body };
        const s = stale();
        if (s) return s;
        f.stale = null;
        Object.assign(b, { status: 'reading', state: '검증 중', progress: 0, rowsDone: 0, rev: b.rev + 1 });
        f.state.reads = 0;
        return { status: 202, body: { ...b } };
      }
      if (sub === '/basket' && method === 'POST') {
        const s = stale();
        if (s) return s;
        Object.assign(b, { basketN: (body as { n: number }).n, rev: b.rev + 1 });
        return { status: 200, body: { ...b } };
      }
      if (sub === '/rows' && method === 'GET') {
        if (f.rowsGate && u.searchParams.get('cursor')) return f.rowsGate.then(() => rowsPage());
        return rowsPage();
      }
      function rowsPage(): Answer {
        // 키셋 쪽 — st 거르기 · cursor(마지막 순번 n) 뒤 limit개(계약 RowLimit 최대 1000)
        if (u.searchParams.get('limit') === '1000') {
          const ra = f.rowsAnswer.shift();
          if (ra) return ra;
        }
        const st = u.searchParams.getAll('st');
        const after = Number(u.searchParams.get('cursor') ?? 0);
        const limit = Math.min(1000, Number(u.searchParams.get('limit') ?? 200));
        const all = st.length ? f.rows.filter((r) => st.includes(r.st)) : f.rows;
        const from = after ? all.findIndex((r) => r.n > after) : 0;
        const items = from < 0 ? [] : all.slice(from, from + limit);
        const more = from >= 0 && from + limit < all.length;
        return { status: 200, body: { items, nextCursor: more ? String(items[items.length - 1]!.n) : null, total: all.length } };
      }
      if (sub === '/fixes' && method === 'POST') {
        const fb = b;
        if (f.fixGate) return f.fixGate.then(() => fixes(fb));
        return fixes(fb);
      }
      function fixes(b: DictBatch): Answer {
        const q = f.fixAnswer.shift();
        if (q) return { status: q.status, body: q.body };
        if (b.status !== 'ready') return { status: 409, body: { code: 'CONFLICT_STATE', message: '지금 상태에서는 할 수 없습니다' } };
        const s = stale();
        if (s) return s;
        const req = body as DictBatchFixes;
        const skipped = f.skip ? req.edits.flatMap((e) => { const why = f.skip!(e); return why ? [{ n: e.n, why }] : []; }) : [];
        const out = req.edits.filter((e) => !skipped.some((x) => x.n === e.n)).map((e) => fixRow(f, e, req.source));
        if (!req.preview) {
          for (const r of out) f.rows[f.rows.findIndex((x) => x.n === r.n)] = r;
          Object.assign(b, { rev: b.rev + 1, fixRev: b.fixRev + 1, counts: countsOf(f.rows) });
        }
        return { status: 200, body: { rev: b.rev, fixRev: b.fixRev, counts: req.preview ? b.counts : countsOf(f.rows), rows: out, skipped } };
      }
      if (sub === '/files') {
        if (f.fileAnswer) return f.fileAnswer;
        const v = p.split('/').pop();
        const name = `${b.fileName.replace(/\.[^.]+$/, '')}_${v === 'guide' ? '오류가이드' : '보정본'}.xlsx`;
        return new Response(new Blob(['PK']), { status: 200, headers: { 'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}` } });
      }
      if (sub === '/mapping' && method === 'PUT') {
        // 계약: ready · failed가 아니면 409 CONFLICT_STATE(읽는 중에는 매핑을 바꾸지 않는다)
        if (b.status !== 'ready' && b.status !== 'failed') return { status: 409, body: { code: 'CONFLICT_STATE', message: '지금 상태에서는 할 수 없습니다' } };
        const s = stale();
        if (s) return s;
        const ov = ((body as { overrides?: Record<string, string | null> } | undefined)?.overrides ?? {}) as Record<string, string | null>;
        // 계약(1136줄): 요청 overrides만 mapHeaders에 적용 — 이전 PUT의 선택에 덧씌우지 않고 파일 머리글(처음 매핑)에서 다시 계산(TP3104-R2-01)
        const base = (baseMap[b.kind] ??= f.headerMap[b.kind] ?? HEADERS[b.kind]);
        let m: HeaderMap;
        try {
          m = applyOverrides(b.kind, base, ov);
        } catch (e) {
          return { status: 400, body: { code: 'VALIDATION', message: (e as Error).message } };
        }
        f.headerMap = { [b.kind]: m };
        // 필수 열이 여전히 없으면 다시 failed(HEADER_MISSING)
        if (m.missing.length) f.fail = { code: 'HEADER_MISSING', msg: '필수 열이 없습니다' };
        else if (f.fail?.code === 'HEADER_MISSING') f.fail = null;
        Object.assign(b, { status: 'reading', state: '검증 중', errorCode: null, errorMsg: null, progress: 0, rowsDone: 0, counts: null, rev: b.rev + 1 });
        f.state.reads = 0;
        return { status: 202, body: { ...b } };
      }
      if (sub === '/discard' && method === 'POST') {
        const q = f.discard.shift();
        if (q) {
          q.then?.(b);
          return { status: q.status, body: q.body };
        }
        const s = stale();
        if (s) return s;
        Object.assign(b, { status: 'discarded', state: '취소', rev: b.rev + 1 });
        return { status: 200, body: { ...b } };
      }
      return { status: 404, body: { code: 'NOT_FOUND', message: '찾을 수 없습니다' } };
    },
  };
  return f;
}

/** 신청 계획 — 서버처럼 공용 rules dictBatchPlan · dictBatchDocSub · dictBatchItems. token = 고친 횟수 · 행 상태의 지문 흉내 */
function planOf(f: FakeBatches, b: DictBatch): DictBatchPlan {
  const p = dictBatchPlan(f.rows.map((r) => ({ n: r.n, r: r.r, st: r.st, itemId: r.itemId, itemVer: r.itemVer, curVer: r.itemVer, values: r.values, choice: r.choice ?? null, pick: r.pick ?? null, unuseWhy: r.unuseWhy ?? null })));
  const token = (String(b.fixRev) + f.rows.map((r) => r.st).join('')).padEnd(64, '0').slice(0, 64).replace(/[^0-9a-f]/g, 'a');
  return { sub: dictBatchDocSub(p), items: dictBatchItems(b.kind, p) as unknown as DictBatchItem[], blocks: f.planBlocks, token };
}

/** 분류별 건수 */
export function countsOf(rows: readonly DictBatchRow[]): DictBatchCounts {
  const c = Object.fromEntries(DICT_ROW_STATES.map((s) => [s, 0])) as DictBatchCounts;
  for (const r of rows) c[r.st]++;
  return c;
}

/** 고치기 한 건 — 값 · 후보 · 선택을 얹고(파일 값은 fixed에) 판정 */
const ORIG = new WeakMap<FakeBatches, Map<number, DictBatchRow>>();
/** 처음 판정(되돌려 파일 값이 되면 그 판정으로) */
function origOf(f: FakeBatches, r: DictBatchRow): DictBatchRow {
  const m = ORIG.get(f) ?? new Map<number, DictBatchRow>();
  ORIG.set(f, m);
  if (!m.has(r.n)) m.set(r.n, r);
  return m.get(r.n)!;
}
function fixRow(f: FakeBatches, e: DictBatchEdit, source: DictBatchFixes['source']): DictBatchRow {
  const prev = f.rows.find((r) => r.n === e.n)!;
  origOf(f, prev);
  const fixed: Record<string, string> = { ...(prev.fixed ?? {}) };
  const values = { ...prev.values } as Record<string, string>;
  for (const [k, v] of Object.entries(e.values ?? {})) {
    if (!(k in fixed)) fixed[k] = values[k] ?? '';
    values[k] = v as string;
    if (fixed[k] === v) delete fixed[k];
  }
  let next: DictBatchRow = {
    ...prev,
    values,
    fixed: Object.keys(fixed).length ? fixed : null,
    ...(e.pick !== undefined ? { pick: e.pick } : {}),
    ...(e.choice !== undefined ? { choice: e.choice } : {}),
    ...(e.unuseWhy !== undefined ? { unuseWhy: e.unuseWhy } : {}),
  };
  if (f.judge) return f.judge(next, prev, source);
  const touched = Object.keys(e.values ?? {});
  const bad = touched.find((k) => values[k]!.startsWith('BAD'));
  if (bad) next = { ...next, st: 'err', rule: 'X-CHECK', bad, why: `규칙 위반 — ${values[bad]}` };
  else if (prev.st === 'err' && prev.bad && touched.includes(prev.bad)) next = { ...next, st: 'new', rule: null, bad: null, why: '신규' };
  else if (source === 'undo' && Object.keys(fixed).length === 0) next = { ...origOf(f, prev), pick: next.pick, choice: next.choice, unuseWhy: next.unuseWhy };
  return next;
}

export const sentTo = (f: FakeBatches, method: string, path: RegExp) => f.sent.filter((s) => s.method === method && path.test(new URL(s.url, 'http://x').pathname));
