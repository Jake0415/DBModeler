// DB 카탈로그 가짜 서버 — 모양은 계약 조각(packages/api-client/contract/fragments/dbcat.openapi.json). 시스템 · 인증은 catalogServer가 답한다.
// 서버(T-P5-203)가 아직 없어 화면 시험은 이 응답만 정하는 서버로 실제 앱을 그린다.
import { DBCAT_IMPORT_WHY, dbcatWriteGate } from '@neodb/domain';
import { canUser } from '@neodb/rules';
import type { Area, System } from '@neodb/api-client';
import type {
  DbcatArchivedSource,
  DbcatConform,
  DbcatConformRow,
  DbcatImportCand,
  DbcatMatch,
  DbcatMatchRow,
  DbcatPreview,
  DbcatSnapshot,
  DbcatSource,
  DbcatSourceList,
  DbcatTableDetail,
  DbcatTableRow,
} from '../src/pages/db-catalog/port';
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
  method: 'file',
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
/* C2 — 계약 예시(DbcatMatch · DbcatConform) 모양. 숫자는 목업 RQMS 시드 꼴(56.7% · 17/30, 30.4% · 8.7%) */
const AREA = '3b6f2e1d-8c4a-4f7b-b2d9-61a0c5e7f824';
const mrow = (o: Partial<DbcatMatchRow> & { t: string; c: string; kind: DbcatMatchRow['kind'] }): DbcatMatchRow => ({ area: AREA, areaName: '요구사항', s: 'RQMS', mt: 'VARCHAR2(20)', dt: 'VARCHAR2(20 BYTE)', items: [], ...o });
export const MATCH: DbcatMatch = {
  runId: '0f6d3b2a-1c4e-4a7b-9e8d-5f2a6c1b3d47',
  snapshotId: 'CAT-RQMS-OP-2',
  sourceId: 'SRC-RQMS-OP',
  dbms: 'Oracle',
  basis: 'conf',
  used: [{ area: AREA, name: '요구사항', ver: 3, label: 'v3 확정본', basis: 'conf', seq: null }],
  noConf: ['위험관리'],
  dup: [{ t: 'CM_USER', keep: '요구사항', skip: '공통' }],
  dbDup: ['RQMS2.RQRM_M'],
  sys: { same: 17, total: 30, rate: 56.666 },
  counts: { same: 2, diff: 2, model: 1, db: 1, ex: 1 },
  ex: { tables: ['RQRM_D_BAK(테이블 패턴 *_BAK)'], cols: 4, views: ['V_PRJ_SUMM'], rules: { tables: ['*_BAK', '*_TMP', 'TMP_*', '*_YYYYMMDD'], cols: ['REG_DT', 'REGR_ID', 'MDFCN_DT', 'MDFR_ID'], views: true }, isDefault: true },
  areas: [
    { area: AREA, name: '요구사항', ver: 3, label: 'v3 확정본', tables: 4, same: 17, total: 29, rate: 58.6 },
    { area: null, name: '영역 미배정', ver: null, label: '', tables: 1, same: 0, total: 1, rate: 0 },
  ],
  tables: [],
  rows: [
    mrow({ t: 'RQRM_M', c: 'RQ_ID', kind: 'same' }),
    mrow({ t: 'RQRM_M', c: 'RQ_NM', kind: 'same' }),
    mrow({ t: 'RQRM_D', c: 'DEMND_MATER_NM', kind: 'diff', mt: 'VARCHAR2(100)', dt: 'VARCHAR2(200 BYTE)', items: ['길이'] }),
    mrow({ t: 'RQRM_D', c: 'DEMND_MATER_CN', kind: 'diff', mt: 'VARCHAR2(1000)', dt: 'CLOB', items: ['타입', '길이'] }),
    mrow({ t: 'RQRM_D', c: 'NEW_COL', kind: 'model', dt: '' }),
    mrow({ area: null, areaName: '영역 미배정', t: 'CD_M', c: 'CD', kind: 'db', mt: '' }),
    mrow({ t: 'RQRM_M', c: 'REG_DT', kind: 'ex', mt: 'DATE', dt: 'DATE', why: '시스템 컬럼' }),
  ],
};
export const MATCH_WORK: DbcatMatch = {
  ...MATCH,
  basis: 'work',
  used: [{ area: AREA, name: '요구사항', ver: 4, label: 'v4 작업본', basis: 'work', seq: 12 }],
  noConf: [],
  dup: [],
  dbDup: [],
  sys: { same: 18, total: 30, rate: 60 },
};
const crow = (o: Partial<DbcatConformRow> & { t: string; c: string; st: DbcatConformRow['st'] }): DbcatConformRow => ({ s: 'RQMS', type: 'VARCHAR2(20 BYTE)', cm: '', ...o });
export const CONFORM: DbcatConform = {
  runId: '7a2c4e6b-3d1f-4b8a-9c0e-2f5d8b1a6c39',
  snapshotId: 'CAT-RQMS-OP-2',
  sourceId: 'SRC-RQMS-OP',
  dictGen: '2026-11-20T00:00:00.000Z',
  counts: { ok: 7, dom: 1, term: 1, word: 1, ex: 1 },
  judged: 23,
  okCommon: 2,
  rate: { org: 30.434, common: 8.695 },
  tables: [],
  rules: MATCH.ex.rules,
  rows: [
    crow({ t: 'EMP_M', c: 'EMP_NM', st: 'ok', cm: '사원명', cmHit: true, term: { name: '사원명', abbr: 'EMP_NM', src: 'common', dom: '명V100' }, termType: 'VARCHAR2(100)' }),
    crow({ t: 'EMP_M', c: 'EMP_NO', st: 'dom', type: 'NUMBER(6)', term: { name: '사원번호', abbr: 'EMP_NO', src: 'org', dom: '번호V20' }, termType: 'VARCHAR2(20)' }),
    crow({ t: 'EMP_M', c: 'DEPT_NM', st: 'term', cm: '부서 이름' }),
    crow({ t: 'PRJ_M', c: 'PRJ_CD', st: 'word', miss: ['PRJ'] }),
    crow({ t: 'PRJ_M', c: 'REG_DT', st: 'ex', type: 'DATE', why: '시스템 컬럼' }),
  ],
};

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
  o: { systems?: System[]; sources?: Record<string, DbcatSource[]>; snaps?: Record<string, DbcatSnapshot[]>; tables?: DbcatTableRow[]; life?: Record<string, 'off' | 'deleted'>; areas?: Area[]; archived?: DbcatArchivedSource[]; cands?: DbcatImportCand[] } = {},
) {
  const me = meOf(id);
  const systems = o.systems ?? [sys({ code: 'RQMS', name: '요구사항관리', dbms: 'Oracle', dbmsVersion: '19c' }), sys({ code: 'ERP', name: '통합ERP', dbms: 'Oracle', dbmsVersion: '19c' })];
  const cat = fakeCatalog(me, systems);
  for (const [code, st] of Object.entries(o.life ?? {})) cat.life[code] = { state: st === 'off' ? 'off' : 'deleted', deletedAt: null, deletedByName: null, purgeAt: null } as never;
  const st = {
    sources: Object.fromEntries(Object.entries(o.sources ?? { RQMS: [src({ id: 'SRC-RQMS-OP', snapCount: 2, lastSnap: { id: 'CAT-RQMS-OP-2', seq: 2, collectedAt: SNAPS[0]!.collectedAt } })], ERP: [] }).map(([k, v]) => [k, v.map((x) => ({ ...x }))])),
    snaps: Object.fromEntries(Object.entries(o.snaps ?? { 'SRC-RQMS-OP': SNAPS }).map(([k, v]) => [k, v.map((x) => ({ ...x }))])),
    tables: o.tables ?? TABLES,
    ex: null as DbcatSource['ex'] | null,
    archived: o.archived ?? [],
    /** 가져오기 후보(서버 dbcatListImportCandidates 응답 그대로) — 기본 = 판 TABLE 전부(모델 물리명 없음) */
    cands: o.cands ?? null,
  };
  if (o.areas) cat.areas.push(...o.areas);
  const sent: Sent[] = [];
  const queue: Record<string, Reply[]> = {};
  const actor = meToActor(me);
  const ctx = rulesCtxFor(actor, TODAY);
  const life = (code: string) => o.life?.[code];
  const sysRef = (code: string) => {
    const s = systems.find((x) => x.code === code)!;
    return { code, name: s.name, dbms: s.dbms as 'Oracle', off: life(code) === 'off', deleted: life(code) === 'deleted' };
  };
  // 가져오기 표시 판정(계약 DbcatImportGate · C3 §1 3단) — 역할 없음 → role=false, 담당 밖 · 사용 중지 → 흐리게 + why
  const importGate = (code: string): DbcatSourceList['perms']['import'] => {
    if (!canUser(ctx, actor, 'dbcat.import')) return { role: false, why: DBCAT_IMPORT_WHY.role };
    if (!canUser(ctx, actor, 'dbcat.import', { system: code })) return { role: true, why: DBCAT_IMPORT_WHY.scope };
    return { role: true, why: null };
  };
  const listOf = (code: string): DbcatSourceList => {
    const r = sysRef(code);
    const items = st.sources[code] ?? [];
    const can = canUser(ctx, actor, 'dbcat.collect', { system: code });
    const first = items[0];
    const g = dbcatWriteGate({ action: 'collect', can, sys: r, sourceStatus: first?.status ?? null });
    return { sys: r, items, picked: items.find((x) => x.snapCount > 0)?.id ?? first?.id ?? null, perms: {
        collect: g.ok ? { ok: true, reason: null, why: null } : { ok: false, reason: g.reason, why: g.why },
        source: canUser(ctx, actor, 'dbcat.source'),
        import: importGate(code),
        archive: canUser(ctx, actor, 'dbcat.archive'),
      },
    };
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
      if (tail === '/exclusions') {
        if (headers.get('if-match') !== String(s.rev)) return { status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: '그사이 바뀌었습니다' } };
        const ex = body as DbcatSource['ex'];
        st.ex = ex;
        Object.assign(s, { ex, exIsDefault: false, rev: s.rev + 1 });
        return { status: 200, body: s };
      }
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
    // C2 — 모델 비교 · 표준 준수 · 내려받기 · 제외 규칙
    m = /^\/api\/v1\/dbcat\/snapshots\/([^/]+)\/(match|conform)(\/export)?$/.exec(path);
    if (m) {
      const basis = u.searchParams.get('basis') === 'work' ? 'work' : 'conf';
      if (m[3]) {
        const name = m[2] === 'match' ? `neodb-model-db-match-${m[1]}-${basis}.csv` : `neodb-db-conform-${m[1]}.csv`;
        return new Response('﻿업무 영역,테이블\r\n', { status: 200, headers: { 'content-type': 'text/csv', 'content-disposition': `attachment; filename="${name}"` } });
      }
      if (m[2] === 'conform') return { status: 200, body: { ...CONFORM, snapshotId: m[1] } };
      const M = basis === 'work' ? MATCH_WORK : MATCH;
      return { status: 200, body: { ...M, snapshotId: m[1], ex: { ...M.ex, rules: st.ex ?? M.ex.rules, isDefault: !st.ex } } };
    }
    m = /^\/api\/v1\/dbcat\/snapshots\/([^/]+)\/alter$/.exec(path);
    if (m) return new Response('-- NeoDB DB 카탈로그 ALTER 초안\n', { status: 200, headers: { 'content-type': 'text/plain', 'content-disposition': `attachment; filename="neodb-alter-${m[1]}.sql"` } });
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
    // C3 §3-1 — 가져오기 후보(서버가 같은 시스템 모든 영역 기준으로 정한 목록 — 화면은 그대로 그린다, T-P5-216)
    m = /^\/api\/v1\/dbcat\/snapshots\/([^/]+)\/import-candidates$/.exec(path);
    if (m) {
      const items = st.cands ?? st.tables.filter((t) => t.ty === 'TABLE').map((t) => ({ key: `${t.s}.${t.t}`, s: t.s, t: t.t, cm: t.cm, total: t.cols, dup: '' }));
      return { status: 200, body: { snapshotId: m[1], items } };
    }
    // C3 — DB에만 있는 테이블 가져오기(미리보기 · 실행). 판정은 고른 테이블 모두 ‘추가’(서버 판정을 그대로 그리는지 보는 자료)
    m = /^\/api\/v1\/dbcat\/snapshots\/([^/]+)\/(import-preview|import)$/.exec(path);
    if (m) {
      if (!canUser(ctx, actor, 'dbcat.import')) return { status: 403, body: { code: 'DBCAT_IMPORT_FORBIDDEN', message: DBCAT_IMPORT_WHY.role } };
      const b = body as { areaId: string; tables: string[]; sig?: string; rev?: number };
      const a = cat.areas.find((x) => x.id === b.areaId);
      const tables = b.tables.map((k) => {
        const [s, t] = k.split('.') as [string, string];
        const row = st.tables.find((x) => x.s === s && x.t === t);
        return { key: k, s, t, cm: row?.cm ?? '', cols: row?.cols ?? 0, verdict: 'add' as const, why: null };
      });
      const counts = { add: tables.length, skip: 0, out: 0, rels: 0, fkOnly: 0 };
      if (m[2] === 'import-preview')
        return { status: 200, body: { snapshotId: m[1], sourceId: 'SRC-RQMS-OP', systemCode: 'RQMS', areaId: b.areaId, areaName: a?.name ?? b.areaId, ver: a?.version.ver ?? 1, rev: 7, sig: 'SIG-1', tables, rels: [], counts } };
      return { status: 201, body: { importId: 'IMP-1', areaId: b.areaId, ver: a?.version.ver ?? 1, changeBatchId: 'CB-1', viewName: `가져온 테이블 (DB 카탈로그 ${m[1]})`, counts } };
    }
    // C3 — 삭제한 시스템 보관(dbcat.archive — 권한 확인이 원천 조회보다 먼저)
    if (/^\/api\/v1\/dbcat\/archive\//.test(path)) {
      if (!canUser(ctx, actor, 'dbcat.archive')) return { status: 403, body: { code: 'DBCAT_ARCHIVE_FORBIDDEN', message: '삭제한 시스템의 카탈로그 보관은 Admin · 감리만 봅니다' } };
      if (path === '/api/v1/dbcat/archive/sources') return { status: 200, body: { items: st.archived } };
      if (/\/archive\/sources\/[^/]+\/snapshots$/.test(path)) return { status: 200, body: { items: [snap({ id: 'CAT-OLDS-OP-1', seq: 1, sourceId: 'SRC-OLDS-OP', method: 'ddl', fmt: 'ddl' })], nextCursor: null } };
      if (/\/tables$/.test(path)) return { status: 200, body: { items: [trow({ s: 'OLDS', t: 'CV_M', cm: '민원' })], nextCursor: null, total: 1, chips: { all: 1, noPk: 0, noCm: 0, views: 0 } } };
      if (/\/table$/.test(path)) return { status: 200, body: { ...DETAIL, snapshotId: 'CAT-OLDS-OP-1' } };
    }
    return { status: 404, body: { code: 'NOT_FOUND', message: '없음' } };
  };
  return { responder, sent, queue, st, cat };
}
