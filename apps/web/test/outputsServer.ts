// outputs(DDL · 게이트 B · 내려받기 · 준수율 · 산출물) + 인증 · catalog(영역 · 시스템) 가짜 서버 — 화면 시험용(catalogServer.ts · dictServer.ts 방식).
// 모양은 계약 조각(outputs.openapi.json)의 스키마 그대로. 응답 SQL · 점검은 이 안에서 @neodb/rules ddl()로 만든다(지시서 ‘API 없음 처리 ②’).
// 계약 밖 선택 칸(테이블 목록 · 줄별 엔터티 · 물리 미반영 건수 — D-041 ②)은 extras가 켜져 있을 때만 채운다.
// 파일 내려받기는 화면이 같은 출처 fetch를 쓰므로 installFetch로 전역 fetch를 이 서버로 돌린다.
import { vi } from 'vitest';
import type { Area, Me, System } from '@neodb/api-client';
import { DDL_ENDED_STEP_NAME, DEFAULT_LOGICAL_TYPES, DEFAULT_NAMING_TEMPLATE, ddlFileName, type DdlBasisKind, type DdlPreset, type DdlScope } from '@neodb/domain';
import { complianceOf, ddl, type DdlModel } from '@neodb/rules';
import type { DdlBasis, ExportItem } from '../src/pages/ddl/outputsPort';
import type { Responder } from './render';
import { area, sys } from './catalogServer';

export type Canned = { status: number; body?: unknown; headers?: Record<string, string> } | 'network';

/** 고정 모델 — 사원 · 부서(관계 하나), 사원명은 예외(사유 있음) → 경고 하나 */
export const MODEL_OK: DdlModel = {
  entities: [
    {
      id: 'e1', name: '사원', phys: 'EMP', desc: '',
      attrs: [
        { id: 'a11', name: '사원번호', phys: 'EMP_NO', type: 'N', len: 10, scale: null, pk: true, nn: true, desc: '' },
        { id: 'a12', name: '사원명', phys: 'EMP_NM', type: 'V', len: 50, scale: null, pk: false, nn: true, desc: '' },
        { id: 'a13', name: '부서번호', phys: 'DEPT_NO', type: 'N', len: 4, scale: null, pk: false, nn: false, desc: '' },
      ],
    },
    {
      id: 'e2', name: '부서', phys: 'DEPT', desc: '',
      attrs: [{ id: 'a21', name: '부서번호', phys: 'DEPT_NO', type: 'N', len: 4, scale: null, pk: true, nn: true, desc: '' }],
    },
  ],
  relations: [{ id: 'r1', from: 'e2', to: 'e1', kind: '1:N', onDelete: 'none', fk: [{ child: 'a13', parent: 'a21' }] }],
  extra: { attrs: { a12: { s: 'ex', exReason: '기관 고유 용어' } } },
};

/** 차단이 있는 모델 — 테이블 물리명 없음(GB-TBL-PHYS) */
export const MODEL_BLOCK: DdlModel = {
  entities: [
    ...MODEL_OK.entities,
    { id: 'e3', name: '임시표', phys: '', desc: '', attrs: [{ id: 'a31', name: '번호', phys: 'NO', type: 'N', len: 4, scale: null, pk: true, nn: true, desc: '' }] },
  ],
  relations: MODEL_OK.relations,
  extra: MODEL_OK.extra,
};

/** 영역 하나의 사본 — key: 'conf' · 'work' · 'snap:<문서>' */
export interface FakeCopy {
  basis: DdlBasis;
  model: DdlModel;
  /** 그 사본을 볼 수 없으면 403 FORBIDDEN(결재 중 · 반려 · 회수 사본 — BH-ddl-005 · 038). detail.step을 실을 수 있다 */
  hidden?: { step?: 'rejected' | 'withdrawn' };
}

export interface FakeOutputs {
  responder: Responder;
  me: Me | null;
  system: System;
  area: Area;
  copies: Record<string, FakeCopy>;
  /** 계약 밖 선택 칸을 채우나(D-041 ②) */
  extras: boolean;
  syncPending: number;
  exports: ExportItem[];
  /** 만들기 응답은 queued로 주고 저장은 done으로(다음 진행 조회에서 끝남) */
  autoDone: boolean;
  /** 개인정보 컬럼이 들어 있어 사유(reason)가 필요한가 — 없으면 400 VALIDATION_REQUIRED_INPUT(field reason) */
  piiReason: boolean;
  /** 요청별 차례 응답 — 키: area · system · ddl · gate · download · compliance · createExport · exports · export · file */
  queue: Partial<Record<string, Canned[]>>;
  sent: Array<{ url: string; method: string; body: unknown; headers: Headers }>;
}

const json = (init: RequestInit): unknown => (typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined);
const err = (status: number, code: string, message: string, detail?: unknown) => ({ status, body: detail === undefined ? { code, message } : { code, message, detail } });
const notFound = err(404, 'NOT_FOUND', '요청을 처리하지 않았습니다. 찾는 대상이 없습니다. 주소를 확인하세요');

/** 배지(머리 주석) — 목업 label과 같은 꼴 */
const badgeOf = (b: DdlBasis): string =>
  b.kind === 'confirmed' ? `v${b.ver} 확정본${b.docId ? ` · ${b.docId}` : ''}` : b.kind === 'work' ? `v${b.ver} 작업본` : b.kind === 'review' ? `v${b.ver} 제출 사본 · ${b.docId} — 검토용` : `v${b.ver} 제출 사본 · ${b.docId}`;

export const CONF: DdlBasis = { kind: 'confirmed', ver: 3, docId: 'AP-2026-0012', snapshotHash: 'sha256:9f2c41d0', official: true };
export const WORK: DdlBasis = { kind: 'work', ver: 4, docId: null, snapshotHash: null, official: false };
export const REVIEW: DdlBasis = { kind: 'review', ver: 4, docId: 'REQ-2026-0011', snapshotHash: 'sha256:77aa01', official: false };
export const ENDED: DdlBasis = { kind: 'ended', ver: 4, docId: 'REQ-2026-0009', snapshotHash: 'sha256:55bb02', official: false, step: 'withdrawn' };

export const ERP = sys({ code: 'ERP', name: '통합ERP', schema: 'ERP', dbms: 'Oracle', dbmsVersion: '19c' });

export const exportItem = (o: Partial<ExportItem> & { id: string }): ExportItem => ({
  kind: 'table_def', systemCode: 'ERP', areaId: 'a1', ver: 3, basisKind: 'confirmed', docId: 'AP-2026-0012', snapshotHash: 'sha256:9f2c41d0',
  fileName: 'ERP_a1_v3_테이블정의서.xlsx', by: 'tmodin', at: '2026-12-08T09:00:00Z', status: 'done', ...o,
});

export function fakeOutputs(me: Me | null, o: { copies?: Record<string, FakeCopy>; area?: Partial<Area> } = {}): FakeOutputs {
  const f: FakeOutputs = {
    me,
    system: ERP,
    area: area({ id: 'a1', name: '인사관리', systemCode: 'ERP', version: { ver: 4, state: 'edit', baseVer: 3, rev: 1 }, ...o.area }),
    copies: o.copies ?? { conf: { basis: CONF, model: MODEL_OK }, work: { basis: WORK, model: MODEL_OK } },
    extras: true,
    syncPending: 0,
    exports: [],
    autoDone: true,
    piiReason: false,
    queue: {},
    sent: [],
    responder: (url, init) => {
      const method = init.method ?? 'GET';
      const body = json(init);
      const headers = new Headers(init.headers);
      f.sent.push({ url, method, body, headers });
      const u = new URL(url, 'http://x');
      const path = u.pathname;
      const q = u.searchParams;
      const take = (k: string) => {
        const r = f.queue[k]?.shift();
        if (r === 'network') throw new TypeError('Failed to fetch');
        if (r && r.headers) return new Response(r.body === undefined ? null : typeof r.body === 'string' ? r.body : JSON.stringify(r.body), { status: r.status, headers: r.headers });
        return r;
      };
      /** 기준 고르기 — snap · basis/ver · 기본(최신 확정본, 없으면 작업본) */
      const pick = (b: { basis?: string | null; ver?: number | null; snap?: string | null }): FakeCopy | { status: number; body: unknown } => {
        if (b.snap) {
          const c = f.copies[`snap:${b.snap}`];
          if (!c) return notFound;
          if (c.hidden) return err(403, 'FORBIDDEN', '결재 중인 제출본은 신청자와 결재 담당자만 볼 수 있습니다', c.hidden.step ? { step: c.hidden.step } : undefined);
          return c;
        }
        if (b.basis === 'work') return f.copies.work ?? notFound;
        if (b.basis === 'confirmed') {
          if (!b.ver) return err(400, 'VALIDATION_FORMAT', '저장하지 않았습니다. 입력 형식이 맞지 않습니다. 고친 뒤 다시 저장하세요');
          const c = f.copies[`ver:${b.ver}`] ?? (f.copies.conf?.basis.ver === b.ver ? f.copies.conf : undefined);
          return c ?? notFound;
        }
        const d = f.copies.conf ?? f.copies.work ?? Object.values(f.copies).find((c) => !c.hidden);
        if (!d) return err(403, 'FORBIDDEN', '결재 중인 제출본은 신청자와 결재 담당자만 볼 수 있습니다');
        return d;
      };
      const isCopy = (x: unknown): x is FakeCopy => !!x && typeof x === 'object' && 'model' in x;
      const build = (c: FakeCopy, o2: { preset: DdlPreset; scope: DdlScope; tables: string[]; comments: boolean; fk: boolean }) =>
        ddl({
          model: c.model,
          dbms: 'Oracle',
          schema: f.system.schema,
          types: DEFAULT_LOGICAL_TYPES,
          naming: DEFAULT_NAMING_TEMPLATE,
          opts: { preset: o2.preset, scope: o2.scope, tables: o2.tables, comments: o2.comments, fk: o2.fk },
          header: { system: f.system.name, area: f.area.name, badge: badgeOf(c.basis), provenance: { ...c.basis, ...(c.basis.step ? { step: c.basis.step } : {}) } },
        });
      const optsOfQuery = () => ({
        preset: (q.get('preset') ?? 'create') as DdlPreset,
        scope: (q.get('scope') ?? 'area') as DdlScope,
        tables: (q.get('tables') ?? '').split(',').filter(Boolean),
        comments: q.get('comments') !== 'false',
        fk: q.get('fk') !== 'false',
      });
      const basisOfQuery = () => ({ basis: q.get('basis'), ver: q.get('ver') ? Number(q.get('ver')) : null, snap: q.get('snap') });

      if (path === '/api/v1/auth/me') return f.me ? { status: 200, body: f.me } : err(401, 'AUTH_REQUIRED', 'x');
      if (path === `/api/v1/areas/${f.area.id}` && method === 'GET') return take('area') ?? { status: 200, body: f.area };
      if (path === `/api/v1/systems/${f.system.code}` && method === 'GET') return take('system') ?? { status: 200, body: f.system };
      if (path === `/api/v1/areas/${f.area.id}/ddl` && method === 'GET') {
        const r = take('ddl');
        if (r) return r;
        const c = pick(basisOfQuery());
        if (!isCopy(c)) return c;
        const o2 = optsOfQuery();
        const d = build(c, o2);
        const view: Record<string, unknown> = {
          basis: c.basis,
          sql: d.text,
          lineCount: d.lineCount,
          gate: d.gate,
          provenance: { snapshotHash: c.basis.snapshotHash, typeRulesVer: 4, namingTemplate: { id: 'default', ver: 1 }, rendererVer: 1 },
          fileName: ddlFileName({ schema: f.system.schema, area: f.area.id, ver: c.basis.ver, basis: c.basis.kind, preset: o2.preset }),
        };
        if (f.extras) {
          view.tables = c.model.entities.map((e) => ({ id: e.id, phys: e.phys || null, name: e.name }));
          view.lineEntity = d.lines.map((l) => l.entityId ?? null);
          view.syncPending = c.basis.kind === 'work' ? f.syncPending : 0;
        }
        return { status: 200, body: view };
      }
      if (path === `/api/v1/areas/${f.area.id}/ddl/gate` && method === 'GET') {
        const r = take('gate');
        if (r) return r;
        const c = pick(basisOfQuery());
        if (!isCopy(c)) return c;
        return { status: 200, body: { basis: c.basis, gate: build(c, optsOfQuery()).gate } };
      }
      if (path === `/api/v1/areas/${f.area.id}/ddl/download` && method === 'POST') {
        const r = take('download');
        if (r) return r;
        if (f.piiReason && !(body as { reason?: string }).reason) return { status: 400, body: { code: 'VALIDATION_REQUIRED_INPUT', message: '사유를 입력하세요', field: 'reason' } };
        const b = body as { basis?: DdlBasisKind; ver?: number; snap?: string; preset: DdlPreset; scope: DdlScope; tables?: string[]; comments?: boolean; fk?: boolean; expectedHash: string };
        const c = pick({ basis: b.basis ?? null, ver: b.ver ?? null, snap: b.snap ?? null });
        if (!isCopy(c)) return c;
        if (c.basis.kind === 'work' || c.basis.kind === 'ended') return err(409, 'CONFLICT_STATE', 'DDL을 내려받기하지 않았습니다. 그사이 상태가 바뀌었습니다. 최신 상태로 다시 불러온 뒤 다시 하세요');
        if (b.expectedHash !== c.basis.snapshotHash) return err(409, 'CONFLICT_STALE_REVISION', '저장하지 않았습니다. 그사이 다른 사람이 먼저 바꿨습니다. 최신 상태를 다시 불러온 뒤 고치세요');
        const d = build(c, { preset: b.preset, scope: b.scope, tables: b.tables ?? [], comments: b.comments ?? true, fk: b.fk ?? true });
        if (d.gate.block.length) return err(409, 'CONFLICT_GATE_BLOCKED', '내려받지 않았습니다. 출력 전 점검에 차단 항목이 있습니다. 차단 항목을 고친 뒤 다시 하세요', { block: d.gate.block.length });
        const name = ddlFileName({ schema: f.system.schema, area: f.area.id, ver: c.basis.ver, basis: c.basis.kind, preset: b.preset });
        return new Response(String.fromCharCode(0xfeff) + d.text, { status: 200, headers: { 'content-type': 'application/sql; charset=utf-8', 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}` } });
      }
      if (path === `/api/v1/areas/${f.area.id}/compliance` && method === 'GET') {
        const r = take('compliance');
        if (r) return r;
        const c = pick(basisOfQuery());
        if (!isCopy(c)) return c;
        const judge = Object.fromEntries(c.model.entities.flatMap((e) => e.attrs.map((a) => [a.id, { s: c.model.extra?.attrs?.[a.id]?.s ?? 'ok' }])));
        return { status: 200, body: { basis: c.basis, ...complianceOf(c.model, judge) } };
      }
      if (path === `/api/v1/areas/${f.area.id}/exports` && method === 'POST') {
        const r = take('createExport');
        if (r) return r;
        if (f.piiReason && !(body as { reason?: string }).reason) return { status: 400, body: { code: 'VALIDATION_REQUIRED_INPUT', message: '사유를 입력하세요', field: 'reason' } };
        const b = body as { kind: 'table_def'; basis?: DdlBasisKind; ver?: number; snap?: string };
        const c = pick({ basis: b.basis ?? null, ver: b.ver ?? null, snap: b.snap ?? null });
        if (!isCopy(c)) return c;
        if (c.basis.kind === 'work' || c.basis.kind === 'ended') return err(409, 'CONFLICT_STATE', '산출물을 만들지 않았습니다. 그사이 상태가 바뀌었습니다. 최신 상태로 다시 불러온 뒤 다시 하세요');
        const x = exportItem({ id: `x${f.exports.length + 1}`, ver: c.basis.ver, basisKind: c.basis.kind as 'confirmed' | 'review', docId: c.basis.docId, status: 'queued', fileName: `ERP_a1_v${c.basis.ver}_테이블정의서.xlsx` });
        f.exports.unshift(f.autoDone ? { ...x, status: 'done' } : x);
        return { status: 202, body: x };
      }
      if (path === `/api/v1/areas/${f.area.id}/exports` && method === 'GET') return take('exports') ?? { status: 200, body: { items: f.exports, nextCursor: null } };
      let m = /^\/api\/v1\/exports\/([^/]+)$/.exec(path);
      if (m && method === 'GET') {
        const r = take('export');
        if (r) return r;
        const x = f.exports.find((e) => e.id === decodeURIComponent(m![1]!));
        return x ? { status: 200, body: x } : notFound;
      }
      m = /^\/api\/v1\/exports\/([^/]+)\/file$/.exec(path);
      if (m && method === 'GET') {
        const r = take('file');
        if (r) return r;
        const x = f.exports.find((e) => e.id === decodeURIComponent(m![1]!));
        if (!x) return notFound;
        return new Response(new Uint8Array([0x50, 0x4b, 3, 4]), { status: 200, headers: { 'content-type': 'application/octet-stream', 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(x.fileName)}` } });
      }
      return notFound;
    },
  };
  return f;
}

/** 화면의 같은 출처 fetch(파일 내려받기)를 이 서버로 — 시험 끝에 vi.unstubAllGlobals() */
export function installFetch(f: FakeOutputs): void {
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const r = await f.responder(String(input), init);
    if (r instanceof Response) return r;
    return new Response(r.body === undefined ? null : JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json' } });
  });
}

/** 보낸 요청 중 경로(검색 빼고)와 방법이 맞는 것 */
export const sentOf = (f: FakeOutputs, method: string, path: string) => f.sent.filter((s) => s.method === method && new URL(s.url, 'http://x').pathname === path);
export const queryOf = (s: { url: string }) => Object.fromEntries(new URL(s.url, 'http://x').searchParams);
export { DDL_ENDED_STEP_NAME };
