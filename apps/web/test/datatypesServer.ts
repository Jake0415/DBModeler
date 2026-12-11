// 데이터 타입 가짜 서버 — 모양은 계약 조각(datatypes.openapi.json). 시스템 · 매핑 · 인증은 catalogServer가 답한다.
import { DEFAULT_LOGICAL_TYPES } from '@neodb/domain';
import type { SystemTypeMap } from '@neodb/api-client';
import type { DataType, TypeDetail, TypeImpact, TypeLogEntry, TypeRequest } from '../src/pages/datatypes/port';
import { fakeCatalog, sys, typeMap } from './catalogServer';
import { meOf } from './fixtures';
import type { Responder } from './render';

export const dt = (o: Partial<DataType> & { ab: string }): DataType => ({ name: `타입${o.ab}`, arg: '', kind: 'add', dbms: null, scope: '공통', scopeName: null, status: '사용', phys: {}, description: '', why: '', movedTo: null, rev: 1, by: 'system', at: '2026-12-01T00:00:00.000Z', usage: { domains: 0, attrs: 0 }, ...o });
const std = DEFAULT_LOGICAL_TYPES.map((t) => dt({ ab: t.ab, name: t.name, arg: t.arg, kind: t.kind, dbms: t.dbms ?? null, scope: t.scope, phys: t.phys ?? {}, description: t.description ?? '', ...(t.ab === 'V' ? { usage: { domains: 2, attrs: 7 } } : {}) }));
export const TYPES: DataType[] = [
  ...std,
  dt({ ab: 'JS', name: 'JSON 문서', phys: { Oracle: 'JSONDOC' }, why: '연계 원문' }),
  dt({ ab: 'GE', name: '공간 정보', scope: 'ERP', scopeName: '통합ERP', phys: { Oracle: 'SDO_GEOMETRY' }, usage: { domains: 1, attrs: 3 } }),
  dt({ ab: 'RQ', name: '요구 전용', scope: 'RQMS', scopeName: '요구관리' }),
  dt({ ab: 'OLD', name: '옛 타입', status: '중지' }),
  dt({ ab: 'MV', name: '옮긴 타입', status: '중지', movedTo: 'JS' }),
];
export const logRow = (o: Partial<TypeLogEntry> = {}): TypeLogEntry => ({ id: 1, ver: 4, act: 'add', abs: ['JS'], target: 'JS · JSON 문서', why: '연계 원문', at: '2026-12-01T01:00:00.000Z', by: { id: 'tda', name: '시험 DA' }, ...o });
export const reqRow = (o: Partial<TypeRequest> = {}): TypeRequest => ({ id: 'TR-2026-0001', rev: 1, system: { code: 'ERP', name: '통합ERP' }, phys: 'jsonb', where: '영업 · 주문.원문', why: '연계 원문 저장', by: { id: 'tmod', name: '시험 모델러(외주)' }, at: '2026-12-01T01:00:00.000Z', state: 'open', ab: null, rejectWhy: null, doneBy: null, doneAt: null, canHandle: true, ...o });
const impact0: TypeImpact = { ver: 4, nextVer: 5, systems: [{ code: 'ERP', name: '통합ERP', blank: false }, { code: 'RQMS', name: '요구관리', blank: true }], domains: [], attrs: 0, direct: 0, terms: 0, renames: [], conflicts: [], partial: false };

export type Reply = { status: number; body?: unknown } | 'network' | Promise<{ status: number; body?: unknown }>;
export interface Sent {
  method: string;
  path: string;
  body: Record<string, unknown>;
  headers: Headers;
}

export function fakeTypes(id: string, o: { types?: DataType[]; reqs?: TypeRequest[]; log?: TypeLogEntry[]; partial?: boolean; impact?: Partial<TypeImpact>; detail?: (t: DataType) => Partial<TypeDetail> } = {}) {
  const cat = fakeCatalog(meOf(id), [sys({ code: 'ERP', name: '통합ERP', dbms: 'Oracle', dbmsVersion: '19c' }), sys({ code: 'RQMS', name: '요구관리', dbms: 'PostgreSQL', dbmsVersion: '16' })]);
  const st = { ver: 4, types: (o.types ?? TYPES).map((t) => ({ ...t })), reqs: (o.reqs ?? []).map((r) => ({ ...r })) };
  cat.maps.ERP = typeMap('ERP', { types: [], rules: { C: [{ lo: 1, hi: 2000, t: 'CHAR(n)' }], V: [{ lo: 1, hi: 4000, t: 'VARCHAR2(n)' }, { lo: 4001, hi: null, t: 'CLOB' }], N: [{ lo: 1, hi: 38, t: 'NUMBER(p,s)' }], D: [{ lo: null, hi: null, t: 'DATE' }], T: [{ lo: 0, hi: 6, t: 'TIMESTAMP(n)' }], L: [{ lo: null, hi: null, t: 'CLOB' }], B: [{ lo: null, hi: null, t: 'BLOB' }], XML: [{ lo: null, hi: null, t: 'XMLTYPE' }], GE: [], JS: [{ lo: null, hi: null, t: 'JSONDOC' }] } });
  cat.maps.RQMS = typeMap('RQMS', { dbms: 'PostgreSQL', types: [], rules: {} });
  const sent: Sent[] = [];
  /** ‘POST /api/v1/types’ 같은 요청의 다음 응답 */
  const queue: Record<string, Reply[]> = {};
  const stale = (rev: number) => ({ status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: 'x', detail: { rev } } });
  const responder: Responder = async (url, init) => {
    const method = init.method ?? 'GET';
    const u = new URL(url, 'http://x');
    const path = decodeURIComponent(u.pathname);
    if (!/^\/api\/v1\/(types|type-|systems\/[^/]+\/type-map)/.test(path)) return cat.responder(url, init);
    const headers = new Headers(init.headers);
    const body = (typeof init.body === 'string' ? JSON.parse(init.body) : {}) as Record<string, unknown>;
    if (method !== 'GET') sent.push({ method, path, body, headers });
    const r = await queue[`${method} ${path}`]?.shift();
    if (r === 'network') throw new TypeError('Failed to fetch');
    if (r) return r;
    const at = (ab: string) => st.types.find((t) => t.ab === ab);
    const saved = (t: DataType) => ({ type: t, ver: ++st.ver, noMap: [], remapped: [], request: null });
    if (path.endsWith('/type-map')) {
      const code = path.split('/')[4]!;
      const m = cat.maps[code] as SystemTypeMap;
      if (method === 'GET') return { status: 200, body: m };
      if (headers.get('if-match') !== String(m.rev)) return stale(m.rev);
      cat.maps[code] = { ...m, rev: m.rev + 1, rules: { ...m.rules, ...(body.rules as SystemTypeMap['rules']) } };
      return { status: 200, body: cat.maps[code] };
    }
    if (path === '/api/v1/types' && method === 'GET') return { status: 200, body: { ver: st.ver, partial: !!o.partial, items: st.types } };
    if (path === '/api/v1/types') {
      const { requestId, requestRev: _r, ...b } = body;
      const t = dt(b as unknown as DataType);
      st.types.push(t);
      const q = st.reqs.find((x) => x.id === requestId);
      if (q) Object.assign(q, { state: 'registered', ab: t.ab });
      return { status: 201, body: { ...saved(t), noMap: ['요구관리'] } };
    }
    if (path === '/api/v1/type-impacts') return { status: 200, body: { ...impact0, ...o.impact } };
    if (path === '/api/v1/type-log') return { status: 200, body: { ver: st.ver, items: o.log ?? [], nextCursor: null } };
    if (path === '/api/v1/type-requests' && method === 'GET') return { status: 200, body: { items: st.reqs, open: st.reqs.filter((x) => x.state === 'open').length, total: st.reqs.length } };
    if (path === '/api/v1/type-requests') {
      const n = reqRow({ ...(body as Partial<TypeRequest>), id: 'TR-2026-0009', system: { code: String(body.system), name: '통합ERP' } });
      st.reqs.unshift(n);
      return { status: 201, body: n };
    }
    const rej = /^\/api\/v1\/type-requests\/([^/]+)\/reject$/.exec(path);
    if (rej) {
      const q = st.reqs.find((x) => x.id === rej[1])!;
      if (headers.get('if-match') !== String(q.rev)) return stale(q.rev);
      Object.assign(q, { state: 'rejected', rejectWhy: body.why, rev: q.rev + 1 });
      return { status: 200, body: q };
    }
    const m = /^\/api\/v1\/types\/([^/]+)(?:\/(move|promote|status))?$/.exec(path);
    const t = m && at(m[1]!);
    if (!m || !t) return { status: 404, body: { code: 'NOT_FOUND', message: 'x' } };
    if (method === 'GET') {
      const d: TypeDetail = { type: t, systems: [{ code: 'ERP', name: '통합ERP', dbms: 'Oracle', dbmsVersion: '19c', state: t.ab === 'V' ? 'ok' : 'no_map', rules: t.ab === 'V' ? cat.maps.ERP!.rules.V! : [] }, { code: 'RQMS', name: '요구관리', dbms: 'PostgreSQL', dbmsVersion: '16', state: 'not_target', rules: [] }], domains: t.ab === 'GE' ? ['위치GE'] : t.ab === 'V' ? ['명V100', '내용V1000'] : [], direct: t.ab === 'GE' ? ['영업 · 지점.위치'] : [], directCount: t.ab === 'GE' ? 1 : 0, terms: 0, partial: !!o.partial, log: [], ...o.detail?.(t) };
      return { status: 200, body: d };
    }
    if (headers.get('if-match') !== String(t.rev)) return stale(t.rev);
    if (m[2] === 'status') Object.assign(t, { status: body.status, rev: t.rev + 1 });
    else if (m[2]) {
      const n = { ...t, ab: String(body.to), rev: 1, ...(m[2] === 'promote' ? { kind: 'std' as const, scope: '공통', scopeName: null } : {}) };
      Object.assign(t, { status: '중지', movedTo: n.ab, rev: t.rev + 1 });
      st.types.push(n);
      return { status: 200, body: { from: t.ab, type: n, ver: ++st.ver, renames: [], counts: { domains: 1, terms: 2, attrs: 3 } } };
    } else Object.assign(t, body, { rev: t.rev + 1 });
    return { status: 200, body: saved(t) };
  };
  return { responder, sent, queue, st, cat, of: (method: string, path: string) => sent.filter((s) => s.method === method && s.path === path) };
}
