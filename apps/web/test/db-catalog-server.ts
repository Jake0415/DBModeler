// DB 카탈로그 가짜 서버 — 모양은 계약 조각(packages/api-client/contract/fragments/dbcat.openapi.json). 시스템 · 인증은 catalogServer가 답한다.
// 서버(T-P5-203)가 아직 없어 화면 시험은 이 응답만 정하는 서버로 실제 앱을 그린다.
import { dbcatWriteGate } from '@neodb/domain';
import { canUser } from '@neodb/rules';
import type { System } from '@neodb/api-client';
import type { DbcatPreview, DbcatSnapshot, DbcatSource, DbcatSourceList, DbcatTableDetail, DbcatTableRow } from '../src/pages/db-catalog/port';
import { meToActor, rulesCtxFor } from '../src/session/access';
import { fakeCatalog, sys } from './catalogServer';
import { TODAY, meOf } from './fixtures';
import type { Responder } from './render';

export const src = (o: Partial<DbcatSource> & { id: string }): DbcatSource => ({
  systemCode: o.id.split('-')[1]!,
  env: '운영',
  dbms: 'Oracle',
  schemas: ['RQMS'],
  status: '사용',
  method: 'file',
  ex: { tables: [], cols: [], views: true },
  exIsDefault: true,
  snapCount: 0,
  lastSnap: null,
  rev: 1,
  createdAt: '2026-11-01T00:00:00.000Z',
  createdBy: 'tadm',
  updatedAt: '2026-11-01T00:00:00.000Z',
  updatedBy: 'tadm',
  ...o,
});
export const snap = (o: Partial<DbcatSnapshot> & { id: string; seq: number }): DbcatSnapshot => ({
  sourceId: 'SRC-RQMS-OP',
  method: 'file',
  fmt: 'v1',
  files: [{ name: 'tables.csv', size: 2048, sha256: 'a' }],
  counts: { t: 5, c: 30, k: 8 },
  warns: [],
  collectedAt: '2026-11-17T05:02:00.000Z',
  collectedBy: 'tda2',
  collectedByName: '시험 DA2',
  ...o,
});
export const trow = (o: Partial<DbcatTableRow> & { t: string }): DbcatTableRow => ({ s: 'RQMS', ty: 'TABLE', cm: `${o.t} 코멘트`, rows: 1200, an: '2026-11-16', pt: 'N', cols: 4, pk: true, ...o });
export const preview = (o: Partial<DbcatPreview> = {}): DbcatPreview => ({
  id: '00000000-0000-4000-8000-000000000001',
  sourceId: 'SRC-RQMS-OP',
  status: 'ready',
  fingerprint: 'SRC-RQMS-OP|RQMS',
  files: [
    { name: 'tables.csv', size: 1024, sha256: 'a' },
    { name: 'columns.csv', size: 4096, sha256: 'b' },
    { name: 'constraints.csv', size: 512, sha256: 'c' },
  ],
  ok: true,
  blocks: [],
  warns: [],
  counts: { t: 6, c: 31, k: 9 },
  kinds: { tables: 'tables.csv', columns: 'columns.csv', cons: 'constraints.csv' },
  prevSnapshotId: 'CAT-RQMS-OP-2',
  diff: { tAdd: ['RQMS.NEW_T'], tDel: [], cAdd: [], cDel: [], cChg: [], total: 1 },
  createdAt: '2026-12-03T00:00:00.000Z',
  createdBy: 'tadm',
  expiresAt: '2026-12-03T01:00:00.000Z',
  ...o,
});

export const SNAPS: DbcatSnapshot[] = [
  snap({ id: 'CAT-RQMS-OP-2', seq: 2, collectedAt: '2026-11-17T05:02:00.000Z', warns: ['PK 없는 테이블'] }),
  snap({ id: 'CAT-RQMS-OP-1', seq: 1, collectedAt: '2026-11-05T01:10:00.000Z', counts: { t: 4, c: 28, k: 8 }, files: [{ name: 'a.csv', size: 1, sha256: 'x' }, { name: 'b.csv', size: 1, sha256: 'y' }] }),
];
export const TABLES: DbcatTableRow[] = [
  trow({ t: 'PRJ_M', cm: '프로젝트', cols: 6 }),
  trow({ t: 'PRJ_MBR_D', cm: '프로젝트 구성원', cols: 5 }),
  trow({ t: 'TMP_LOG', cm: '', pk: false, rows: null }),
  trow({ t: 'V_PRJ', ty: 'VIEW', cm: '프로젝트 뷰', pk: false, rows: null }),
];
export const DETAIL: DbcatTableDetail = {
  snapshotId: 'CAT-RQMS-OP-2',
  table: { s: 'RQMS', t: 'PRJ_MBR_D', ty: 'TABLE', cm: '프로젝트 구성원', rows: 1200, an: '2026-11-16', pt: 'N' },
  columns: [
    { s: 'RQMS', t: 'PRJ_MBR_D', i: 2, c: 'MBR_ID', dt: 'VARCHAR2', len: 20, cu: 'B', p: null, sc: null, nl: 'N', df: '', cm: '구성원 ID', typeText: 'VARCHAR2(20 BYTE)', pk: true },
    { s: 'RQMS', t: 'PRJ_MBR_D', i: 1, c: 'PRJ_ID', dt: 'NUMBER', len: null, cu: '', p: 15, sc: null, nl: 'N', df: '', cm: '', typeText: 'NUMBER(15)', pk: true },
    { s: 'RQMS', t: 'PRJ_MBR_D', i: 3, c: 'ROLE_NM', dt: 'VARCHAR2', len: 100, cu: 'C', p: null, sc: null, nl: 'Y', df: '', cm: '역할', typeText: 'VARCHAR2(100 CHAR)', pk: false },
  ],
  cons: [
    { s: 'RQMS', t: 'PRJ_MBR_D', k: 'PK_PRJ_MBR_D', ty: 'P', c: 'PRJ_ID', pos: 1, rs: '', rt: '', rc: '', dr: '' },
    { s: 'RQMS', t: 'PRJ_MBR_D', k: 'PK_PRJ_MBR_D', ty: 'P', c: 'MBR_ID', pos: 2, rs: '', rt: '', rc: '', dr: '' },
    { s: 'RQMS', t: 'PRJ_MBR_D', k: 'FK_MBR_PRJ', ty: 'R', c: 'PRJ_ID', pos: 1, rs: 'RQMS', rt: 'PRJ_M', rc: 'PRJ_ID', dr: 'CASCADE' },
    { s: 'RQMS', t: 'PRJ_MBR_D', k: '__proto__', ty: 'R', c: 'MBR_ID', pos: 1, rs: 'HR', rt: 'EMP_M', rc: 'EMP_NO', dr: '' },
  ],
};

type Reply = { status: number; body?: unknown } | 'network' | Promise<{ status: number; body?: unknown }>;
export interface Sent {
  method: string;
  path: string;
  query: URLSearchParams;
  body: unknown;
  headers: Headers;
}

/**
 * id = 시험 계정. systems = 시스템(사용 중지 · 삭제는 life로). sources = 시스템 코드 → 원천.
 * perms는 실제 서버처럼 rules canUser + domain dbcatWriteGate로 만든다(화면 판정과 같은 함수).
 */
export function fakeDbcat(
  id: string,
  o: { systems?: System[]; sources?: Record<string, DbcatSource[]>; snaps?: Record<string, DbcatSnapshot[]>; tables?: DbcatTableRow[]; life?: Record<string, 'off' | 'deleted'> } = {},
) {
  const me = meOf(id);
  const systems = o.systems ?? [sys({ code: 'RQMS', name: '요구사항관리', dbms: 'Oracle', dbmsVersion: '19c' }), sys({ code: 'ERP', name: '통합ERP', dbms: 'Oracle', dbmsVersion: '19c' })];
  const cat = fakeCatalog(me, systems);
  for (const [code, st] of Object.entries(o.life ?? {})) cat.life[code] = { state: st === 'off' ? 'off' : 'deleted', deletedAt: null, deletedByName: null, purgeAt: null } as never;
  const st = {
    sources: Object.fromEntries(Object.entries(o.sources ?? { RQMS: [src({ id: 'SRC-RQMS-OP', snapCount: 2, lastSnap: { id: 'CAT-RQMS-OP-2', seq: 2, collectedAt: SNAPS[0]!.collectedAt } })], ERP: [] }).map(([k, v]) => [k, v.map((x) => ({ ...x }))])),
    snaps: Object.fromEntries(Object.entries(o.snaps ?? { 'SRC-RQMS-OP': SNAPS }).map(([k, v]) => [k, v.map((x) => ({ ...x }))])),
    tables: o.tables ?? TABLES,
  };
  const sent: Sent[] = [];
  const queue: Record<string, Reply[]> = {};
  const actor = meToActor(me);
  const ctx = rulesCtxFor(actor, TODAY);
  const life = (code: string) => o.life?.[code];
  const sysRef = (code: string) => {
    const s = systems.find((x) => x.code === code)!;
    return { code, name: s.name, dbms: s.dbms as 'Oracle', off: life(code) === 'off', deleted: life(code) === 'deleted' };
  };
  const listOf = (code: string): DbcatSourceList => {
    const r = sysRef(code);
    const items = st.sources[code] ?? [];
    const can = canUser(ctx, actor, 'dbcat.collect', { system: code });
    const first = items[0];
    const g = dbcatWriteGate({ action: 'collect', can, sys: r, sourceStatus: first?.status ?? null });
    return { sys: r, items, picked: items.find((x) => x.snapCount > 0)?.id ?? first?.id ?? null, perms: { collect: g.ok ? { ok: true, reason: null, why: null } : { ok: false, reason: g.reason, why: g.why }, source: canUser(ctx, actor, 'dbcat.source') } };
  };
  const responder: Responder = async (url, init) => {
    const method = init.method ?? 'GET';
    const u = new URL(url, 'http://x');
    const path = decodeURIComponent(u.pathname);
    if (!/\/dbcat\//.test(path)) return cat.responder(url, init);
    const headers = new Headers(init.headers);
    const body = typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : init.body instanceof FormData ? init.body : undefined;
    sent.push({ method, path, query: u.searchParams, body, headers });
    const r = await queue[`${method} ${path}`]?.shift();
    if (r === 'network') throw new TypeError('Failed to fetch');
    if (r) return r;
    let m = /^\/api\/v1\/systems\/([^/]+)\/dbcat\/sources$/.exec(path);
    if (m && method === 'GET') {
      const code = m[1]!;
      if (!canUser(ctx, actor, 'dbcat.view', { system: code })) return { status: 403, body: { code: 'FORBIDDEN', message: '권한이 없습니다' } };
      if (!systems.some((x) => x.code === code)) return { status: 404, body: { code: 'NOT_FOUND', message: '찾지 못했습니다' } };
      return { status: 200, body: listOf(code) };
    }
    if (m && method === 'POST') {
      const code = m[1]!;
      const b = body as { env: '운영' | '검증' | '개발'; schemas: string[] };
      const n = src({ id: `SRC-${code}-${{ 운영: 'OP', 검증: 'QA', 개발: 'DV' }[b.env]}`, env: b.env, schemas: b.schemas, systemCode: code });
      (st.sources[code] ??= []).push(n);
      return { status: 201, body: n };
    }
    m = /^\/api\/v1\/dbcat\/sources\/([^/]+)(\/[a-z-]+)?$/.exec(path);
    if (m) {
      const all = Object.values(st.sources).flat();
      const s = all.find((x) => x.id === m![1])!;
      const tail = m[2] ?? '';
      if (tail === '/snapshots' && method === 'GET') return { status: 200, body: { items: st.snaps[s.id] ?? [], nextCursor: null } };
      if (tail === '/extract-sql') return new Response('SELECT 1 FROM DUAL;\n', { status: 200, headers: { 'content-type': 'text/plain', 'content-disposition': `attachment; filename="neodb-catalog-${s.id}-oracle.sql"` } });
      if (tail === '/previews') return { status: 201, body: preview({ sourceId: s.id, fingerprint: `${s.id}|${s.schemas.join('|')}` }) };
      if (tail === '/snapshots' && method === 'POST') {
        const L = (st.snaps[s.id] ??= []);
        const sn = snap({ id: `CAT-${s.id.slice(4)}-${L.length + 1}`, seq: L.length + 1, sourceId: s.id, collectedAt: '2026-12-03T02:00:00.000Z' });
        L.unshift(sn);
        s.snapCount = L.length;
        s.lastSnap = { id: sn.id, seq: sn.seq, collectedAt: sn.collectedAt };
        return { status: 201, body: { snapshot: sn, diff: L.length > 1 ? { tAdd: ['RQMS.NEW_T'], tDel: [], cAdd: [], cDel: [], cChg: [], total: 1 } : null } };
      }
      if (headers.get('if-match') !== String(s.rev)) return { status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: '그사이 바뀌었습니다' } };
      if (tail === '/stop' || tail === '/resume') Object.assign(s, { status: tail === '/stop' ? '중지' : '사용', rev: s.rev + 1 });
      else Object.assign(s, { schemas: (body as { schemas: string[] }).schemas, rev: s.rev + 1 });
      return { status: 200, body: s };
    }
    if (/^\/api\/v1\/dbcat\/previews\//.test(path)) return method === 'DELETE' ? { status: 204 } : { status: 200, body: preview() };
    m = /^\/api\/v1\/dbcat\/snapshots\/([^/]+)\/(diff|tables|table)$/.exec(path);
    if (m?.[2] === 'diff') {
      const from = u.searchParams.get('from');
      return { status: 200, body: from === m[1] ? { tAdd: [], tDel: [], cAdd: [], cDel: [], cChg: [], total: 0 } : { tAdd: ['RQMS.PRJ_MBR_D'], tDel: [], cAdd: [], cDel: [], cChg: [{ key: 'RQMS.PRJ_M.PRJ_NM', from: 'VARCHAR2(100 BYTE)', to: 'VARCHAR2(200 BYTE)', fields: ['길이'] }], total: 2 } };
    }
    if (m?.[2] === 'tables') {
      const q = (u.searchParams.get('q') ?? '').toUpperCase();
      const f = u.searchParams.get('f') ?? 'all';
      const T = st.tables;
      const fl: Record<string, (t: DbcatTableRow) => boolean> = { all: () => true, noPk: (t) => t.ty === 'TABLE' && !t.pk, noCm: (t) => !t.cm, views: (t) => t.ty !== 'TABLE' };
      const items = T.filter((t) => !q || t.t.toUpperCase().includes(q) || t.cm.toUpperCase().includes(q)).filter(fl[f] ?? fl.all!);
      return { status: 200, body: { items, nextCursor: null, total: items.length, chips: { all: T.length, noPk: T.filter(fl.noPk!).length, noCm: T.filter(fl.noCm!).length, views: T.filter(fl.views!).length } } };
    }
    if (m?.[2] === 'table') return { status: 200, body: { ...DETAIL, snapshotId: m[1] } };
    return { status: 404, body: { code: 'NOT_FOUND', message: '없음' } };
  };
  return { responder, sent, queue, st, cat };
}
