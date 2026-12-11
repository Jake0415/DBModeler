// 모델 버전 · 확정 신청 · 스냅샷(model-versions.openapi.json) + 모델 결재 문서 조회 · 회수 + catalog 시스템 가짜 서버 — 화면 시험용(outputsServer.ts 방식).
// 모양은 계약 조각 스키마 · 예시 그대로(해시 `sha256:` + 64자 · UUID · 필수 칸 — F-442). 계약 밖 선택 칸(D-042 ②)은 extras가 켜져 있을 때만 채운다.
// 열람 판정은 서버(602) 몫이라 시험이 문서마다 visible로 답을 정한다 — 못 보면 404(존재를 숨김 — APPR_HIDDEN_ERROR, 없는 문서와 같은 응답).
// 사본 · 항목의 열람은 계약(modelVersionsGetSnapshot 설명)대로 연결 문서를 따른다 — 확정본은 조회 범위 안 누구나(문서 링크가 없어도), 그 밖은 연결 문서를 볼 수 있을 때만.
// 그 밖의 경로는 fallback(예: fakeAppr 결재 서버)으로 넘긴다.
import type { ApprovalDetail, Me } from '@neodb/api-client';
import { defaultPolicyBody, type ModelSnapshotMeta } from '@neodb/domain';
import type { ModelSnapshot, ModelVersionSummary, SnapshotItemRow } from '../src/pages/model-confirm/modelVersionsPort';
import type { Responder } from './render';

export type Canned = { status: number; body?: unknown } | 'network' | Promise<{ status: number; body?: unknown }>;

export const AREA = '7d1c0e2a-4b5f-4c6d-8e9f-0a1b2c3d4e5f';
export const AREA2 = '8e2d1f3b-5c6a-4d7e-9fa0-1b2c3d4e5f60';
export const hash = (c: string): string => `sha256:${c.repeat(64).slice(0, 64)}`;
export const uuid = (n: number): string => `5d4c3b2a-1f0e-4d9c-8b7a-${String(n).padStart(12, '0')}`;

export const meta = (o: Partial<ModelSnapshotMeta> & { ver: number }): ModelSnapshotMeta => ({
  id: uuid(o.ver),
  areaId: AREA,
  hash: hash('a'),
  seq: 128,
  typeRulesVer: 4,
  namingTemplateId: 'default',
  namingTemplateVer: 1,
  baseVer: o.ver > 1 ? o.ver - 1 : null,
  baseHash: o.ver > 1 ? hash('b') : null,
  origin: 'submit',
  by: 'tmod',
  at: '2026-12-08T01:00:00.000Z',
  ...o,
});

export const ver = (o: Partial<ModelVersionSummary> & { ver: number }): ModelVersionSummary => ({
  state: 'edit',
  baseVer: o.ver > 1 ? o.ver - 1 : null,
  rev: 3,
  freeze: null,
  snapshot: null,
  docId: null,
  work: null,
  ...o,
});

/** 사본 본문 — model-doc Snapshot 모양(사원 · 부서) */
export const body = (o: { emp?: string; extraAttr?: boolean } = {}): Record<string, unknown> => ({
  schemaVer: 1,
  meta: { systemCode: 'ERP', area: AREA, ver: 3 },
  entities: [
    {
      id: 'e1', name: '사원', phys: 'TB_EMP', desc: '사원 정보', ref: null, imp: null,
      attrs: [
        { id: 'a11', name: '사원번호', phys: 'EMP_NO', type: 'V', len: 10, scale: null, pk: true, nn: true, dom: null, desc: '', imp: null },
        { id: 'a12', name: o.emp ?? '사원명', phys: 'EMP_NM', type: 'V', len: 50, scale: null, pk: false, nn: true, dom: null, desc: '', imp: null },
        ...(o.extraAttr ? [{ id: 'a13', name: '퇴사일', phys: 'RETIRE_DT', type: 'D', len: null, scale: null, pk: false, nn: false, dom: null, desc: '', imp: null }] : []),
      ],
    },
  ],
  relations: [],
  views: [],
  memos: [],
});

export const snapshot = (o: Partial<ModelSnapshot> & { meta: ModelSnapshotMeta }): ModelSnapshot => ({ kind: 'review', docId: null, body: body(), ...o });

export const row = (o: Partial<SnapshotItemRow> & { attrId: string; attr: string }): SnapshotItemRow => ({
  entityId: 'e1', entity: '사원', table: 'TB_EMP', column: o.attrId.toUpperCase(), type: 'V', len: 10, scale: null, desc: '', change: 'same', ...o,
});

export const modelDoc = (o: Partial<ApprovalDetail> & { id: string }): ApprovalDetail => ({
  area: AREA,
  createdAt: '2026-12-08T01:00:00.000Z',
  doneAt: null,
  line: { policyVer: 1, steps: ['da', 'final'], systemCode: 'ERP' },
  myTurn: false,
  req: 'tmod',
  reqName: '시험 모델러(외주)',
  rev: 1,
  step: 'da',
  title: `통합ERP › 인사관리 v4 확정`,
  type: 'model',
  actions: { approve: false, reject: false, rejectItems: false, withdraw: false },
  cc: [],
  history: [],
  items: [],
  why: '인사 테이블 추가에 따른 확정',
  ...o,
});

export interface FakeVersions {
  responder: Responder;
  me: Me | null;
  areaId: string;
  versions: ModelVersionSummary[];
  latestConfirmed: number | null;
  /** 사본 — 열람은 연결 문서를 따른다(seeSnap) */
  snapshots: Array<{ snap: ModelSnapshot }>;
  /** 작업본의 지금 저장 순번 — 고정 순번이 이것(expectedSeq보다 크면 409 CONFLICT_STALE_REVISION) */
  seq: number;
  /** 모델 결재 문서 — visible이 아니면 404 */
  docs: Array<{ doc: ApprovalDetail; visible: boolean }>;
  /** 제출 사본 항목 — 문서별, 없으면 404 */
  items: Record<string, SnapshotItemRow[]>;
  system: { code: string; name: string; finalModel: boolean };
  /** 계약 밖 선택 칸을 채우나(D-042 ②) — 문서에 ver · snapshotId · snapshotHash */
  extras: boolean;
  pageSize: number;
  /** 요청별 차례 응답 — 키: list · submit · snapshot · items · get · withdraw · system */
  queue: Partial<Record<string, Canned[]>>;
  sent: Array<{ url: string; method: string; body: unknown; headers: Headers }>;
  /** 멱등 — 키별 첫 본문과 결과 */
  idem: Map<string, { sig: string; result: unknown }>;
}

const json = (init: RequestInit): unknown => (typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined);
export const err = (status: number, code: string, message: string, detail?: unknown) => ({ status, body: detail === undefined ? { code, message } : { code, message, detail } });
export const NOT_FOUND = err(404, 'NOT_FOUND', '요청을 처리하지 않았습니다. 찾는 대상이 없습니다 — 삭제됐거나 다른 곳으로 옮겨졌을 수 있습니다. 목록을 새로고침하거나 홈에서 다시 시작하세요');

export function fakeVersions(me: Me | null, o: Partial<Pick<FakeVersions, 'versions' | 'latestConfirmed' | 'snapshots' | 'docs' | 'items' | 'system' | 'extras' | 'seq'>> = {}, fallback?: Responder): FakeVersions {
  const f: FakeVersions = {
    me,
    areaId: AREA,
    versions: o.versions ?? [ver({ ver: 4 }), ver({ ver: 3, state: 'confirmed', snapshot: meta({ ver: 3 }), docId: 'AP-2026-0012' })],
    latestConfirmed: o.latestConfirmed === undefined ? 3 : o.latestConfirmed,
    snapshots: o.snapshots ?? [{ snap: snapshot({ meta: meta({ ver: 3 }), kind: 'confirmed', docId: 'AP-2026-0012' }) }],
    seq: o.seq ?? 128,
    docs: o.docs ?? [],
    items: o.items ?? {},
    system: o.system ?? { code: 'ERP', name: '통합ERP', finalModel: true },
    extras: o.extras ?? false,
    pageSize: 50,
    queue: {},
    sent: [],
    idem: new Map(),
    responder: async (url, init) => {
      const method = init.method ?? 'GET';
      const b = json(init);
      const headers = new Headers(init.headers);
      const u = new URL(url, 'http://x');
      const path = u.pathname;
      const q = u.searchParams;
      const take = (k: string) => {
        const r = f.queue[k]?.shift();
        if (r === 'network') throw new TypeError('Failed to fetch');
        return r;
      };
      const record = () => f.sent.push({ url, method, body: b, headers });
      /** 계약: 확정본 = 조회 범위 안 누구나, 결재 중 · 반려 · 회수 사본 = 연결 문서를 볼 수 있는 사람만(문서가 이 서버에 없으면 결재 서버가 보여 주는 문서) */
      const seeSnap = (sn: ModelSnapshot) => sn.kind === 'confirmed' || (f.docs.find((d) => d.doc.id === sn.docId)?.visible ?? true);
      // 저장된 검수 기준(신청 직전에도 읽는다 — T-P3-304)
      if (path === '/api/v1/rule-policy') return take('policy') ?? { status: 200, body: { ver: 3, at: null, by: null, body: defaultPolicyBody() } };
      if (path === '/api/v1/auth/me') return f.me ? { status: 200, body: f.me } : err(401, 'AUTH_REQUIRED', 'x');
      if (path === `/api/v1/systems/${f.system.code}` && method === 'GET') {
        record();
        return take('system') ?? { status: 200, body: { code: f.system.code, name: f.system.name, finalModel: f.system.finalModel, dbms: 'Oracle', dbmsVersion: '19c', description: '', rev: 1, schema: 'ERP' } };
      }
      if (path === `/api/v1/areas/${f.areaId}/versions` && method === 'GET') {
        record();
        return take('list') ?? { status: 200, body: { items: f.versions, latestConfirmed: f.latestConfirmed } };
      }
      let m = new RegExp(`^/api/v1/areas/${f.areaId}/versions/(\\d+)/submit$`).exec(path);
      if (m && method === 'POST') {
        record();
        const key = headers.get('idempotency-key') ?? '';
        const r = take('submit');
        if (r) return r;
        const sig = JSON.stringify(b);
        const prev = f.idem.get(key);
        if (prev) return prev.sig === sig ? { status: 201, body: prev.result } : err(409, 'CONFLICT_DUPLICATE', '등록하지 않았습니다. 같은 요청이(가) 이미 있습니다. 다른 값을 입력하세요', { reason: 'idempotency_key_reused' });
        const v = f.versions.find((x) => x.ver === Number(m![1]));
        if (!v) return NOT_FOUND;
        const req = b as { expectedRev: number; expectedSeq: number; title: string; why: string };
        if (v.state !== 'edit') return err(409, 'CONFLICT_STATE', '확정 신청하지 않았습니다. 그사이 상태가 바뀌었습니다. 최신 상태로 다시 불러온 뒤 다시 하세요', { state: v.state });
        if (req.expectedRev !== v.rev || req.expectedSeq < f.seq) return err(409, 'CONFLICT_STALE_REVISION', '저장하지 않았습니다. 그사이 다른 사람이 먼저 바꿨습니다. 최신 상태를 다시 불러온 뒤 고치세요', { frozenSeq: f.seq, expectedSeq: req.expectedSeq });
        const docId = 'AP-2026-0031';
        const sm = meta({ ver: v.ver, id: uuid(900 + v.ver), hash: hash('7'), by: f.me?.id ?? 'tmod' });
        const result = { docId, snapshotId: sm.id, snapshotHash: sm.hash, frozenSeq: f.seq };
        f.idem.set(key, { sig, result });
        v.state = 'review';
        v.snapshot = sm;
        v.docId = docId;
        v.rev += 1;
        f.snapshots.push({ snap: snapshot({ meta: sm, kind: 'review', docId }) });
        f.docs.push({ doc: modelDoc({ id: docId, req: f.me?.id ?? 'tmod', reqName: f.me?.name ?? '', actions: { approve: false, reject: false, rejectItems: false, withdraw: true } }), visible: true });
        return { status: 201, body: result };
      }
      m = new RegExp(`^/api/v1/areas/${f.areaId}/versions/(\\d+)/snapshot$`).exec(path);
      if (m && method === 'GET') {
        record();
        const r = take('snapshot');
        if (r) return r;
        const vn = Number(m[1]);
        const sid = q.get('snapshotId');
        const h = q.get('hash');
        const L = f.snapshots.filter((x) => x.snap.meta.ver === vn && (!sid || x.snap.meta.id === sid) && (!h || x.snap.meta.hash === h));
        const cur = !sid && !h ? f.versions.find((x) => x.ver === vn)?.snapshot?.id : null;
        const hit = (cur ? L.filter((x) => x.snap.meta.id === cur) : L).find((x) => seeSnap(x.snap)) ?? null;
        return hit ? { status: 200, body: hit.snap } : NOT_FOUND;
      }
      m = /^\/api\/v1\/approvals\/([^/]+)\/snapshot\/items$/.exec(path);
      if (m && method === 'GET') {
        record();
        const r = take('items');
        if (r) return r;
        const id = decodeURIComponent(m[1]!);
        const all = f.items[id];
        const d = f.docs.find((x) => x.doc.id === id);
        if (!all || (d && !d.visible)) return NOT_FOUND;
        const qq = (q.get('q') ?? '').toLowerCase();
        const L = all.filter((x) => (q.get('changed') !== 'true' || x.change !== 'same') && (!qq || [x.entity, x.table, x.attr, x.column].some((s) => s.toLowerCase().includes(qq))));
        const start = Number(q.get('cursor') ?? 0);
        const size = Number(q.get('limit') ?? f.pageSize);
        const sm = f.snapshots.find((x) => x.snap.docId === id)?.snap.meta;
        return {
          status: 200,
          body: { items: L.slice(start, start + size), nextCursor: start + size < L.length ? String(start + size) : null, total: L.length, snapshotHash: sm?.hash ?? hash('7'), baseVer: sm?.baseVer ?? null, baseHash: sm?.baseHash ?? null },
        };
      }
      m = /^\/api\/v1\/approvals\/([^/]+)(\/withdraw)?$/.exec(path);
      const md = m ? f.docs.find((x) => x.doc.id === decodeURIComponent(m![1]!)) : undefined;
      if (m && md) {
        record();
        if (!m[2] && method === 'GET') {
          const r = take('get');
          if (r) return r;
          if (!md.visible) return NOT_FOUND;
          const sm = f.snapshots.find((x) => x.snap.docId === md.doc.id)?.snap.meta;
          return { status: 200, body: f.extras && sm ? { ...md.doc, ver: sm.ver, snapshotId: sm.id, snapshotHash: sm.hash } : md.doc };
        }
        if (m[2] && method === 'POST') {
          const r = take('withdraw');
          if (r) return r;
          if (!md.visible) return NOT_FOUND;
          if (headers.get('if-match') !== String(md.doc.rev)) return err(409, 'CONFLICT_STALE_REVISION', '저장하지 않았습니다. 그사이 다른 사람이 먼저 바꿨습니다. 최신 상태를 다시 불러온 뒤 고치세요');
          if (!md.doc.actions.withdraw) return err(409, 'CONFLICT_STATE', '회수하지 않았습니다. 그사이 상태가 바뀌었습니다. 최신 상태로 다시 불러온 뒤 다시 하세요');
          md.doc = { ...md.doc, step: 'withdrawn', rev: md.doc.rev + 1, actions: { approve: false, reject: false, rejectItems: false, withdraw: false } };
          const v = f.versions.find((x) => x.docId === md.doc.id && x.state === 'review');
          if (v) Object.assign(v, { state: 'edit', snapshot: null, docId: null, rev: v.rev + 1 });
          return { status: 202, body: md.doc };
        }
      }
      if (fallback) return fallback(url, init);
      // G6F02 수정 1: 표준 판정 투영(std-align) 기본 응답 — 최신 · 항목 없음(판정을 따로 주는 시험은 fallback으로)
      if (path.startsWith('/api/v1/areas/') && path.endsWith('/std-align') && method === 'GET')
        return { status: 200, body: { head: { state: 'fresh', basis: { srcSeq: 1_000_000_000 }, stale: false }, items: [], nextCursor: null } };
      return NOT_FOUND;
    },
  };
  return f;
}

/** 보낸 요청 중 방법 · 경로(검색 빼고)가 맞는 것 */
export const sentOf = (f: FakeVersions, method: string, path: string) => f.sent.filter((s) => s.method === method && new URL(s.url, 'http://x').pathname === path);
export const queryOf = (s: { url: string }) => Object.fromEntries(new URL(s.url, 'http://x').searchParams);
