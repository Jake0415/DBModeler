// catalog(시스템 · 업무 영역 · 타입 매핑 · 명명 미리보기) + 인증 가짜 서버 — 화면 시험용(iamServer.ts 방식). 모양은 계약 조각(catalog.openapi.json)의 스키마 그대로.
// 목록은 커서로 나눠 주고, 쓰기 요청은 차례로 정한 응답(없으면 성공)을 준다. 성공한 쓰기는 목록에 반영하고 rev를 올린다(If-Match가 다르면 409). 보낸 요청을 남긴다.
import type { Area, Me, NamingPreview, ReservedSystemCode, System, SystemAdmin, SystemColumns, SystemTypeMap } from '@neodb/api-client';
import { DEFAULT_NAMING_TEMPLATE } from '@neodb/domain';
import { lookupDenyCode, namingPreview } from '@neodb/rules';
import { meToActor, rulesCtxFor } from '../src/session/access';
import { TODAY } from './fixtures';
import type { Responder } from './render';

export type Canned = { status: number; body?: unknown } | 'network';

export interface FakeCatalog {
  responder: Responder;
  me: Me | null;
  systems: System[];
  areas: Area[];
  maps: Record<string, SystemTypeMap>;
  pageSize: number;
  /** 요청별 차례 응답 — 키: systems · system · createSystem · updateSystem · areas · getArea · createArea · updateArea · typeMap · preview */
  queue: Partial<Record<string, Canned[]>>;
  /** T-P4-105b 시스템 상태(없으면 active) · 영구 삭제 코드 예약 · 시스템 컬럼 — 키: admin · stop · resume · delete · restore · purge · purgeExpired · reserved · release · columns · updateColumns */
  life: Record<string, Pick<SystemAdmin, 'state' | 'deletedAt' | 'deletedByName' | 'purgeAt'>>;
  reserved: ReservedSystemCode[];
  cols: SystemColumns;
  sent: Array<{ url: string; method: string; body: unknown; headers: Headers }>;
}

const json = (init: RequestInit): unknown => (typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined);
const notFound = { status: 404, body: { code: 'NOT_FOUND', message: '찾지 못했습니다. 찾는 대상이 없습니다. 주소를 확인하세요' } };

export const sys = (o: Partial<System> & { code: string }): System => ({
  name: `시스템${o.code}`,
  description: '',
  dbms: 'Oracle',
  dbmsVersion: '19c',
  schema: o.code,
  editorCount: 1,
  naming: { ...DEFAULT_NAMING_TEMPLATE },
  namingRef: { id: 'default', ver: 1 },
  finalModel: true,
  rev: 1,
  ...o,
});

export const area = (o: Partial<Area> & { id: string }): Area => ({
  systemCode: 'ERP',
  name: `영역${o.id}`,
  description: '',
  owner: null,
  ownerName: null,
  reviewStep: null,
  submittedAt: null,
  tables: 0,
  off: false,
  rev: 1,
  version: { ver: 1, state: 'edit', baseVer: null, rev: 1, work: null },
  ...o,
});

export const typeMap = (systemCode: string, over: Partial<SystemTypeMap> = {}): SystemTypeMap => ({
  systemCode,
  dbms: 'Oracle',
  types: [
    { ab: 'V', name: '가변 문자', arg: 'n', kind: 'std', scope: '공통', status: '사용' },
    { ab: 'N', name: '숫자', arg: 'p,s', kind: 'std', scope: '공통', status: '사용' },
    { ab: 'JS', name: 'JSON', arg: '', kind: 'dbms', dbms: 'Oracle', scope: '공통', status: '사용' },
  ] as SystemTypeMap['types'],
  rules: { V: [{ lo: 1, hi: null, t: 'VARCHAR2(n)' }], N: [{ lo: null, hi: null, t: 'NUMBER(p,s)' }] },
  rev: 2,
  ...over,
});

export function fakeCatalog(me: Me | null, systems: System[], areas: Area[] = []): FakeCatalog {
  const f: FakeCatalog = {
    me,
    systems: systems.map((s) => ({ ...s })),
    areas: areas.map((a) => ({ ...a })),
    maps: {},
    life: {},
    reserved: [],
    cols: {
      cols: [
        { term: '등록일시', name: 'REG_DT', type: 'DATE', req: true },
        { term: '등록자ID', name: 'REGR_ID', type: 'VARCHAR2(20)', req: true },
        { term: '수정일시', name: 'MDFCN_DT', type: 'DATE', req: false },
        { term: '수정자ID', name: 'MDFR_ID', type: 'VARCHAR2(20)', req: false },
      ],
      hideInLogical: true,
      codeTableRegOnly: true,
      rev: 1,
    },
    pageSize: 50,
    queue: {},
    sent: [],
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
      const page = <T,>(list: T[]) => {
        const start = Number(u.searchParams.get('cursor') ?? 0);
        const next = start + f.pageSize < list.length ? String(start + f.pageSize) : null;
        return { status: 200, body: { items: list.slice(start, start + f.pageSize), nextCursor: next } };
      };
      const stale = (rev: number) => headers.get('if-match') !== String(rev);
      const staleBody = { status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: '저장하지 않았습니다. 그사이 다른 사람이 먼저 바꿨습니다. 최신 상태를 다시 불러온 뒤 고치세요' } };

      if (path === '/api/v1/auth/me') return f.me ? { status: 200, body: f.me } : { status: 401, body: { code: 'AUTH_REQUIRED', message: 'x' } };
      // 상단 시스템 목록 — 실제 서버처럼 사용 중지 · 삭제(보관)한 시스템은 빠진다(catalog.listSystems)
      if (path === '/api/v1/systems' && method === 'GET') return take('systems') ?? page(f.systems.filter((x) => (f.life[x.code]?.state ?? 'active') === 'active'));
      if (path === '/api/v1/systems' && method === 'POST') {
        const r = take('createSystem');
        if (r) return r;
        const b = body as Partial<System>;
        const s = sys({ ...b, code: b.code!, description: b.description ?? '', dbmsVersion: b.dbmsVersion ?? '', finalModel: b.finalModel ?? true });
        f.systems.push(s);
        return { status: 201, body: s };
      }
      // ---- T-P4-105b 시스템 정리 · 코드 예약 · 시스템 컬럼
      const adminOf = (x: System): SystemAdmin => {
        const l = f.life[x.code] ?? { state: 'active', deletedAt: null, deletedByName: null, purgeAt: null };
        const mine = f.areas.filter((a) => a.systemCode === x.code);
        return { system: x, ...l, areas: { live: mine.filter((a) => !a.off).map((a) => a.name), total: mine.length } };
      };
      if (path === '/api/v1/system-admin/systems' && method === 'GET') return take('admin') ?? { status: 200, body: { items: f.systems.map(adminOf) } };
      if (path === '/api/v1/systems/purge-expired' && method === 'POST') return take('purgeExpired') ?? { status: 200, body: { purged: [] } };
      if (path === '/api/v1/system-codes/reserved' && method === 'GET') return take('reserved') ?? { status: 200, body: { items: f.reserved } };
      const rv = /^\/api\/v1\/system-codes\/reserved\/([^/]+)$/.exec(path);
      if (rv && method === 'DELETE') {
        const r = take('release');
        if (r) return r;
        const code = decodeURIComponent(rv[1]!);
        if (!f.reserved.some((x) => x.code === code)) return notFound;
        f.reserved = f.reserved.filter((x) => x.code !== code);
        return { status: 200, body: { code } };
      }
      if (path === '/api/v1/system-columns' && method === 'GET') return take('columns') ?? { status: 200, body: f.cols };
      if (path === '/api/v1/system-columns' && method === 'PUT') {
        const r = take('updateColumns');
        if (r) return r;
        if (stale(f.cols.rev)) return staleBody;
        f.cols = { ...f.cols, ...(body as Partial<SystemColumns>), rev: f.cols.rev + 1 };
        return { status: 200, body: f.cols };
      }
      const lm = /^\/api\/v1\/systems\/([^/]+)\/(stop|resume|delete|restore|purge)$/.exec(path);
      if (lm && method === 'POST') {
        const code = decodeURIComponent(lm[1]!);
        const op = lm[2]!;
        const r = take(op);
        if (r) return r;
        const x = f.systems.find((y) => y.code === code);
        if (!x) return notFound;
        if (stale(x.rev)) return staleBody;
        if (op === 'purge') {
          f.systems = f.systems.filter((y) => y !== x);
          f.reserved.push({ code, name: x.name, purgedAt: '2026-12-14T00:00:00.000Z' });
          return { status: 200, body: { code, name: x.name, refs: { users: 0, projects: 0 } } };
        }
        x.rev += 1;
        f.life[code] =
          op === 'stop' ? { state: 'off', deletedAt: null, deletedByName: null, purgeAt: null }
          : op === 'delete' ? { state: 'deleted', deletedAt: '2026-12-14T01:02:00.000Z', deletedByName: '시험 Admin', purgeAt: '2027-01-13' }
          : { state: 'active', deletedAt: null, deletedByName: null, purgeAt: null };
        return { status: 200, body: adminOf(x) };
      }
      let m = /^\/api\/v1\/systems\/([^/]+)(?:\/(areas|type-map|naming-preview))?$/.exec(path);
      if (m) {
        const code = decodeURIComponent(m[1]!);
        const s = f.systems.find((x) => x.code === code);
        const sub = m[2];
        if (!sub && method === 'GET') return take('system') ?? (s ? { status: 200, body: s } : notFound);
        if (!sub && method === 'PATCH') {
          const r = take('updateSystem');
          if (r) return r;
          if (!s) return notFound;
          if (stale(s.rev)) return staleBody;
          Object.assign(s, body as Partial<System>, { rev: s.rev + 1 });
          return { status: 200, body: s };
        }
        if (sub === 'areas' && method === 'GET') return take('areas') ?? (s ? page(f.areas.filter((a) => a.systemCode === code)) : notFound);
        if (sub === 'areas' && method === 'POST') {
          const r = take('createArea');
          if (r) return r;
          const b = body as { name: string; description?: string };
          const a = area({ id: `a${f.areas.length + 1}`, systemCode: code, name: b.name, description: b.description ?? '' });
          f.areas.push(a);
          return { status: 201, body: a };
        }
        if (sub === 'type-map') return take('typeMap') ?? { status: 200, body: f.maps[code] ?? typeMap(code) };
        if (sub === 'naming-preview') {
          const r = take('preview');
          if (r) return r;
          const b = body as { template: System['naming']; samples?: Parameters<typeof namingPreview>[2] };
          const before = s?.naming ?? DEFAULT_NAMING_TEMPLATE;
          const out: NamingPreview = { dbms: s?.dbms ?? 'Oracle', before, after: b.template, rows: namingPreview(before, b.template, b.samples ?? [], s?.dbms) };
          return { status: 200, body: out };
        }
      }
      m = /^\/api\/v1\/areas\/([^/]+)$/.exec(path);
      if (m && method === 'GET') {
        const r = take('getArea');
        if (r) return r;
        const id = decodeURIComponent(m![1]!);
        const a = f.areas.find((x) => x.id === id);
        // F-469: 실제 areaGate(apps/api model-imports/access.ts · catalog)와 같은 판정 — lookupDenyCode(model.view, 영역).
        // 범위 제한 계정(외주 · 감리)은 모르는 영역 · 범위 밖 영역 모두 403 FORBIDDEN_SCOPE, 기관 전체 조회 계정은 모르는 영역 404
        if (f.me) {
          const actor = meToActor(f.me);
          const ctx = { ...rulesCtxFor(actor, TODAY), systemOfArea: (x: string) => (a && x === a.id ? a.systemCode : null) };
          const d = lookupDenyCode(ctx, actor, 'model.view', { area: id }, !!a);
          if (d === 'FORBIDDEN' || d === 'FORBIDDEN_SCOPE') return { status: 403, body: { code: d, message: '권한이 없습니다', detail: { perm: 'model.view' } } };
        }
        return a ? { status: 200, body: a } : notFound;
      }
      if (m && method === 'PATCH') {
        const r = take('updateArea');
        if (r) return r;
        const a = f.areas.find((x) => x.id === decodeURIComponent(m![1]!));
        if (!a) return notFound;
        if (stale(a.rev)) return staleBody;
        Object.assign(a, body as Partial<Area>, { rev: a.rev + 1 });
        return { status: 200, body: a };
      }
      return notFound;
    },
  };
  return f;
}

/** 보낸 요청 중 경로(검색 빼고)와 방법이 맞는 것 */
export const sentOf = (f: FakeCatalog, method: string, path: string) => f.sent.filter((s) => s.method === method && new URL(s.url, 'http://x').pathname === path);
