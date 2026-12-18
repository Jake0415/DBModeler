// outputs(DDL · 게이트 B · 내려받기 · 준수율 · 산출물) + 인증 · catalog(영역 · 시스템) 가짜 서버 — 화면 시험용(catalogServer.ts · dictServer.ts 방식).
// 응답 꼴 · 오류 · 검사 순서는 T-P2-702 실제 서버(apps/api/src/outputs) 그대로(F-442) — 타입은 api-client 생성물.
// 응답 SQL · 점검은 이 안에서 @neodb/rules ddl()로 만든다. 파일 내려받기는 화면이 같은 출처 fetch를 쓰므로 installFetch로 전역 fetch를 이 서버로 돌린다.
import { vi } from 'vitest';
import type { Area, DdlBasis, DdlView, Export, Me, System } from '@neodb/api-client';
import { EXPORT_APPENDIX_KINDS, EXPORT_COVER_DEFAULT, EXPORT_TEMPLATES, EXPORT_TEMPLATE_DEFAULT, type ExportAppendix, type ExportTemplate } from '@neodb/domain';
import { DDL_ENDED_STEP_NAME, DDL_PRESETS, DDL_SCOPES, DEFAULT_LOGICAL_TYPES, DEFAULT_NAMING_TEMPLATE, ERD_RENDER_TOKEN_HEADER, ERD_RENDER_TOKEN_REJECTS, EXPORT_FORMATS, EXPORT_KINDS, EXPORT_SCOPES, checkExportCreate, ddlFileName, defaultCheckPolicy, exportFileName, exportKindSpec, exportNeedsReason, type DdlBasisKind, type DdlPreset, type DdlScope, type ExportCreateInput, type ExportFormat, type ExportKind, type ExportScope } from '@neodb/domain';
import { canExportKind, complianceOf, ddl, denyCodeOf, exportAppendixEffective, type CompliancePolicy, type DdlModel } from '@neodb/rules';
import { meToActor, rulesCtxFor } from '../src/session/access';
import type { Responder } from './render';
import { area, sys } from './catalogServer';
import { TODAY } from './fixtures';

export type Canned = { status: number; body?: unknown; headers?: Record<string, string> } | 'network';

/** 고정 모델 — 사원 · 부서(관계 하나), 판정은 extra(실제 judgeOf와 같이 — 판정 없는 속성은 미준수). 사원명은 예외(사유 있음) → 경고 하나 */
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
  extra: { attrs: { a11: { s: 'ok' }, a12: { s: 'ex', exReason: '기관 고유 용어' }, a13: { s: 'ok' }, a21: { s: 'ok' } } },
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

/** 영역 하나의 사본 — key: 'conf' · 'work' · 'ver:<n>' · 'snap:<문서>' */
export interface FakeCopy {
  basis: DdlBasis;
  model: DdlModel;
  /**
   * 그 결재 문서를 볼 수 없음 — snap(결재 중 · 반려 · 회수)은 403 FORBIDDEN detail { reason: 'snapshot', step? }(BH-ddl-005 · 038).
   * 완료 문서 snap은 막지 않고 docId만 바꾼다(702 basis.ts docBasis). 작업본(work)에는 쓰지 않는다 — 영역 버전이 review면 결재 중 제출 사본의 hidden으로 판정(702 workBasis).
   */
  hidden?: { step?: 'rejected' | 'withdrawn' };
  /**
   * 사본 ID(702 snapshots.id — approval_docs.snapshot_id · model_versions.snapshot_id). 내용이 같으면 해시가 같아도 별개 사본일 수 있어 대조는 이 값으로 한다(TP2704-01).
   * 없으면 basis.snapshotHash를 사본 ID로 쓴다(사본마다 해시가 다른 기존 시험용 기본값).
   */
  snapshotId?: string;
  /** 결재 문서 만든 때(702 approval_docs.created_at) — 같은 사본 문서 중 '가장 최근'을 고를 때(at · docId 내림차순). 없으면 '' */
  at?: string;
}

export interface FakeOutputs {
  responder: Responder;
  me: Me | null;
  system: System;
  area: Area;
  copies: Record<string, FakeCopy>;
  /** 계약의 선택 칸(tables · lineEntity)을 채우나 — 실제 서버는 늘 채운다. 끄면 화면이 그 부분을 숨기는지 본다 */
  extras: boolean;
  /** 물리 미반영 건수 — 실제 서버는 보내지 않는다(0 = 칸 없음). 계약의 선택 칸이라 화면 띠 시험에만 켠다 */
  syncPending: number;
  /** 적용한 타입 매핑 판(type_maps.rev — 시스템을 만들면 1) */
  typeRulesVer: number;
  exports: Export[];
  /** 만들기 응답은 queued로 주고 저장은 done으로(다음 진행 조회에서 끝남) */
  autoDone: boolean;
  /** 개인정보 컬럼(속성 id — 실제는 사전 도메인의 개인정보 여부). 범위 안에 있는데 reason이 없으면 400 VALIDATION_REQUIRED_INPUT(field reason · detail.piiCount) */
  piiAttrs: string[];
  /** 요청별 차례 응답 — 키: area · system · ddl · gate · download · compliance · createExport · exports · export · file */
  queue: Partial<Record<string, Canned[]>>;
  /** 열린 버전에 연결된 사본 ID(702 model_versions.snapshot_id — FakeCopy.snapshotId, 없으면 해시와 대조) — null이면 연결 없음(결재 중 사본을 고르지 않는다, F-496) */
  openSnap: string | null;
  sent: Array<{ url: string; method: string; body: unknown; headers: Headers }>;
  /** 렌더 입력(501 계약 GET /exports/{id}/render-input — 세션 없음 · 일회 토큰은 헤더 X-NeoDB-Render-Token, F-1054). running이면 첫 사용에 consumed */
  renders: Record<string, { rt: string; input: unknown; state: 'running' | 'consumed' | 'queued' }>;
}

type Reply = { status: number; body: unknown };
const json = (init: RequestInit): unknown => (typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined);
const err = (status: number, code: string, message: string, extra: { field?: string; detail?: unknown } = {}): Reply => ({ status, body: { code, message, ...extra } });
const notFound = err(404, 'NOT_FOUND', '요청을 처리하지 않았습니다. 찾는 대상이 없습니다. 주소를 확인하세요');
const badFormat = (field: string) => err(400, 'VALIDATION_FORMAT', '저장하지 않았습니다. 입력 형식이 맞지 않습니다. 고친 뒤 다시 저장하세요', { field });
const malformed = (field?: string) => err(400, 'VALIDATION_MALFORMED', '요청을 처리하지 않았습니다. 요청 형식이 올바르지 않습니다. 화면을 새로 고친 뒤 다시 하세요', field ? { field } : {});
const forbiddenCopy = (step?: 'rejected' | 'withdrawn') => err(403, 'FORBIDDEN', '신청자 · 결재 담당자만 이 제출 사본을 열람할 수 있습니다', { detail: { reason: 'snapshot', ...(step ? { step } : {}) } });
const isReply = (x: unknown): x is Reply => !!x && typeof x === 'object' && 'status' in x;

/** 늘 sha256: + 64자(702 — 짧은 꼴 없음) */
export const hash64 = (seed: string): string => `sha256:${seed.repeat(Math.ceil(64 / seed.length)).slice(0, 64)}`;
const HASH_RE = /^sha256:[0-9a-f]{64}$/;
/** 산출물 id — UUID 꼴 */
export const uuidOf = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 배지(머리 주석) — 목업 label과 같은 꼴 */
const badgeOf = (b: DdlBasis): string =>
  b.kind === 'confirmed' ? `v${b.ver} 확정본${b.docId ? ` · ${b.docId}` : ''}` : b.kind === 'work' ? `v${b.ver} 작업본` : b.kind === 'review' ? `v${b.ver} 제출 사본 · ${b.docId} — 검토용` : `v${b.ver} 제출 사본 · ${b.docId}`;

export const CONF: DdlBasis = { kind: 'confirmed', ver: 3, docId: 'AP-2026-0012', snapshotHash: hash64('9f2c41d0'), official: true };
export const WORK: DdlBasis = { kind: 'work', ver: 4, docId: null, snapshotHash: null, official: false };
export const REVIEW: DdlBasis = { kind: 'review', ver: 4, docId: 'REQ-2026-0011', snapshotHash: hash64('77aa0102'), official: false };
export const ENDED: DdlBasis = { kind: 'ended', ver: 4, docId: 'REQ-2026-0009', snapshotHash: hash64('55bb0203'), official: false, step: 'withdrawn' };

export const ERP = sys({ code: 'ERP', name: '통합ERP', schema: 'ERP', dbms: 'Oracle', dbmsVersion: '19c' });

/** 파일 이름 조각 — 경로 · 예약 글자 · 제어 글자는 _ 로(702 safeFilePart) */
const BAD_FILE_CHARS = String.fromCharCode(92) + '/:*?"<>|';
export const safeFilePart = (s: string): string =>
  [...s.normalize('NFC')].map((c) => (c.charCodeAt(0) < 0x20 || c.charCodeAt(0) === 0x7f || BAD_FILE_CHARS.includes(c) ? '_' : c)).join('').replace(/_+/g, '_').trim() || '_';
/** 테이블 정의서 파일 이름(702) — `<영역>_테이블 정의서_v<n>(_검토용).xlsx` */
export const tableDefName = (areaName: string, ver: number, kind: DdlBasisKind): string => `${safeFilePart(areaName)}_테이블 정의서_v${ver}${kind === 'review' ? '_검토용' : ''}.xlsx`;
/** Content-Disposition(702) — ASCII 대체 filename + UTF-8 filename* */
export function contentDisposition(name: string): string {
  const ascii = [...name].map((c) => (c.charCodeAt(0) < 0x20 || c.charCodeAt(0) > 0x7e || c === '"' || c.charCodeAt(0) === 92 ? '_' : c)).join('');
  const enc = encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${ascii}"; filename*=UTF-8''${enc}`;
}

/** 산출물 행 — 생성물 Export의 필수 칸을 모두 채운다(F-442) */
export const exportItem = (o: Partial<Export> & { id: string }): Export => ({
  kind: 'table_def', systemCode: 'ERP', areaId: 'a1', ver: 3, basisKind: 'confirmed', docId: 'AP-2026-0012', snapshotHash: CONF.snapshotHash!,
  fileName: tableDefName('인사관리', o.ver ?? 3, o.basisKind ?? 'confirmed'), by: 'tmodin', byName: '김모델', at: '2026-12-08T09:00:00.000000Z', status: 'done',
  dbms: 'Oracle', preset: null, options: {}, namingTemplate: { id: 'default', ver: 1 }, typeRulesVer: 1, rendererVer: 1,
  fileSha256: o.status && o.status !== 'done' ? null : 'a'.repeat(64), bytes: o.status && o.status !== 'done' ? null : 4, lineCount: null, piiCols: 0, reason: null, format: 'xlsx', entityIds: null, renderMeta: null, ...o,
});

/** 702 compliancePolicy(outputs.service.ts) — 기본 검사 기준 + 시스템 DBMS(F-491) */
export function compliancePolicyOf(dbms: System['dbms']): CompliancePolicy {
  const p = defaultCheckPolicy();
  return { ver: p.ver, dbms, fields: p.fields, naming: p.naming as unknown as Record<string, unknown>, model: p.model as unknown as CompliancePolicy['model'] };
}

/** 702 exports.service encodeCursor — [at(마이크로초 UTC 문자열), id] JSON 배열 → base64url(F-490) */
const b64url = (s: string): string => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const encodeCursor = (at: string, id: string): string => b64url(JSON.stringify([at, id]));
const CURSOR_AT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;
const CURSOR_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** 702 decodeCursor — 시각(마이크로초 UTC · 연도 0001 ~ 9999 · 실제 날짜) · 소문자 UUID가 아니면 null(→ 400 VALIDATION_MALFORMED field cursor) */
export function decodeCursor(c: string): { at: string; id: string } | null {
  try {
    const bin = atob(c.replace(/-/g, '+').replace(/_/g, '/'));
    const v = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0)))) as unknown;
    if (!Array.isArray(v) || v.length !== 2 || typeof v[0] !== 'string' || typeof v[1] !== 'string') return null;
    const [at, id] = v as [string, string];
    if (!CURSOR_AT_RE.test(at) || at.startsWith('0000') || !CURSOR_ID_RE.test(id)) return null;
    const d = new Date(`${at.slice(0, 23)}Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 19) === at.slice(0, 19) ? { at, id } : null;
  } catch {
    return null;
  }
}

/** 물리명 순(없는 것 뒤 · 논리명 순) — 702 byPhysThenName */
const byPhysThenName = (a: { phys: string; name: string; id: string }, b: { phys: string; name: string; id: string }) => {
  if (!!a.phys !== !!b.phys) return a.phys ? -1 : 1;
  return (a.phys || a.name).localeCompare(b.phys || b.name) || a.id.localeCompare(b.id);
};
const live = (m: DdlModel) => m.entities.filter((e) => !e.ref && !e.del);
const scoped = (m: DdlModel, scope: DdlScope, tables: readonly string[]) => live(m).filter((e) => scope !== 'pick' || tables.includes(e.id));
const KINDS: readonly string[] = ['confirmed', 'review', 'work', 'ended'];

export function fakeOutputs(me: Me | null, o: { copies?: Record<string, FakeCopy>; area?: Partial<Area> } = {}): FakeOutputs {
  const f: FakeOutputs = {
    me,
    system: ERP,
    area: area({ id: 'a1', name: '인사관리', systemCode: 'ERP', version: { ver: 4, state: 'edit', baseVer: 3, rev: 1, work: null }, ...o.area }),
    // 확정본 v3의 완료 문서(AP-2026-0012)도 사본 목록에 둔다 — docId는 같은 사본을 가리키는 완료 문서로만 정한다(702 confirmedDoc, F-496)
    copies: o.copies ?? { conf: { basis: CONF, model: MODEL_OK }, 'snap:AP-2026-0012': { basis: CONF, model: MODEL_OK }, work: { basis: WORK, model: MODEL_OK } },
    extras: true,
    syncPending: 0,
    typeRulesVer: 1,
    exports: [],
    autoDone: true,
    piiAttrs: [],
    queue: {},
    openSnap: null,
    sent: [],
    renders: {},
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
      /** 사본 ID(702 snapshot_id) — 해시가 아니라 이 값으로 같은 사본을 찾는다(TP2704-01) */
      const sid = (c: FakeCopy): string | null => c.snapshotId ?? c.basis.snapshotHash;
      const snaps = () => Object.entries(f.copies).filter(([k]) => k.startsWith('snap:')).map(([, c]) => c);
      /** 가장 최근 먼저(702 orderBy createdAt desc, id desc) */
      const newest = (a: FakeCopy, b: FakeCopy) => (b.at ?? '').localeCompare(a.at ?? '') || (b.basis.docId ?? '').localeCompare(a.basis.docId ?? '');
      /**
       * 702 reviewDocOf — 열린 버전이 결재 중(review)일 때만, 그 버전에 실제로 연결된 사본(openSnap)을 가리키는 결재 중 문서 중 가장 최근(F-496).
       * 열린 버전이 작업 중(edit)이거나 연결이 없으면 없음 — 다른 결재 중 사본으로 대신하지 않는다.
       */
      const reviewCopy = (): FakeCopy | undefined => {
        if (f.area.version.state !== 'review' || !f.openSnap) return undefined;
        return snaps().filter((c) => c.basis.kind === 'review' && sid(c) === f.openSnap).sort(newest)[0];
      };
      /** 702 resolveBasis — ① snap ② basis=confirmed&ver ③ basis=work ④ basis=review(결재 중 제출 사본) · ended(snap 필요) ⑤ 기본(최신 확정본 → 볼 수 있는 제출 사본 → 작업본) */
      const pick = (b: { basis?: string | null; ver?: number | null; snap?: string | null }): FakeCopy | Reply => {
        const hide = (c: FakeCopy | undefined): FakeCopy | Reply => (!c ? notFound : c.hidden ? forbiddenCopy(c.hidden.step) : c);
        /** 702 docBasis(TP2702-03) — 완료 문서는 확정본 규칙: 그 문서 열람과 상관없이 열고, docId = 같은 사본을 가리키는 볼 수 있는 완료 문서(없으면 null) */
        const confirmedSnap = (c: FakeCopy): FakeCopy => {
          const shown = snaps().filter((x) => x.basis.kind === 'confirmed' && sid(x) === sid(c)).sort(newest).find((x) => !x.hidden);
          return { ...c, basis: { ...c.basis, docId: shown?.basis.docId ?? null } };
        };
        /** 702 confirmedBasis — 확정 버전 사본도 같은 규칙: 같은 사본을 가리키는 볼 수 있는 완료 문서가 없으면 docId null(넣은 docId를 쓰지 않는다, F-496) */
        const confirmedVer = confirmedSnap;
        /** 702 workBasis — 열린 버전이 결재 중이면 그 결재 문서(제출 사본)를 볼 수 있는 사람만, 아니면 403 snapshot */
        const work = (): FakeCopy | Reply => {
          if (!f.copies.work) return notFound;
          if (f.area.version.state === 'review') {
            const r = reviewCopy();
            if (!r || r.hidden) return forbiddenCopy();
          }
          return f.copies.work;
        };
        if (b.snap) {
          const c = f.copies[`snap:${b.snap}`];
          return c && c.basis.kind === 'confirmed' ? confirmedSnap(c) : hide(c);
        }
        if (b.basis === 'confirmed') {
          if (!b.ver) return badFormat('ver');
          const c = f.copies[`ver:${b.ver}`] ?? (f.copies.conf?.basis.ver === b.ver ? f.copies.conf : undefined);
          return c ? confirmedVer(c) : notFound;
        }
        if (b.basis === 'work') return work();
        if (b.basis === 'ended') return badFormat('snap');
        if (b.basis === 'review') return hide(reviewCopy());
        if (f.copies.conf) return confirmedVer(f.copies.conf);
        const r = reviewCopy();
        if (r && !r.hidden) return r;
        return f.copies.work ? work() : forbiddenCopy();
      };
      const basisOfQuery = (): { basis: string | null; ver: number | null; snap: string | null } | Reply => {
        const basis = q.get('basis');
        if (basis !== null && !KINDS.includes(basis)) return badFormat('basis');
        const v = q.get('ver');
        if (v !== null && !/^[1-9][0-9]{0,8}$/.test(v)) return badFormat('ver');
        const snap = q.get('snap');
        if (snap !== null && snap.length > 64) return badFormat('snap');
        return { basis, ver: v ? Number(v) : null, snap: snap || null };
      };
      /** 702 parseDdlQuery — tables 길이 → 기준(basis · ver · snap) → preset · scope · comments · fk 값(모두 권한 검사 전) */
      const ddlQuery = (): ReturnType<typeof basisOfQuery> => {
        if ((q.get('tables') ?? '').length > 20000) return badFormat('tables');
        const bq = basisOfQuery();
        if (isReply(bq)) return bq;
        const pr = q.get('preset');
        if (pr !== null && !(DDL_PRESETS as readonly string[]).includes(pr)) return badFormat('preset');
        const sc = q.get('scope');
        if (sc !== null && !(DDL_SCOPES as readonly string[]).includes(sc)) return badFormat('scope');
        for (const k of ['comments', 'fk']) {
          const x = q.get(k);
          if (x !== null && x !== 'true' && x !== 'false') return badFormat(k);
        }
        return bq;
      };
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
        tables: (q.get('tables') ?? '').split(',').map((x) => x.trim()).filter(Boolean),
        comments: q.get('comments') !== 'false',
        fk: q.get('fk') !== 'false',
      });
      const piiOf = (c: FakeCopy, scope: DdlScope, tables: readonly string[]) => scoped(c.model, scope, tables).flatMap((e) => e.attrs.filter((a) => !a.del && f.piiAttrs.includes(a.id))).length;
      const fileName = (c: FakeCopy, preset: DdlPreset) => ddlFileName({ schema: safeFilePart(f.system.schema), area: safeFilePart(f.area.name), ver: c.basis.ver, basis: c.basis.kind, preset });
      /** 702 areaFor(model.view) → exportGate(out.export) — denyCodeOf: 역할 없음 · 중지 = FORBIDDEN, 역할은 있는데 범위 밖 = FORBIDDEN_SCOPE */
      const denied = (action: string, exp: boolean): Reply | null => {
        const a = f.me ? meToActor(f.me) : undefined;
        const ctx = a ? rulesCtxFor(a, TODAY) : undefined;
        const d = ctx ? denyCodeOf(ctx, a, 'model.view', { system: f.system.code }) : 'FORBIDDEN';
        if (d) return err(403, d, d === 'FORBIDDEN_SCOPE' ? `${action}하지 않았습니다. 담당 범위 밖 영역입니다` : `${action}할 수 없습니다`);
        const e = exp ? denyCodeOf(ctx!, a, 'out.export', { system: f.system.code }) : null;
        return e ? err(403, e, `모델러 · DA · 기관 담당자 · 감리만 ${action}할 수 있습니다`) : null;
      };
      const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
      const reasonOf = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
      /** 702 parseDownload — 기준 선택보다 먼저. 객체 아님 · 모르는 칸 · 빠진 필수 칸 · 타입 = MALFORMED, 값 꼴 = FORMAT */
      const parseDownload = (v: unknown): Reply | { basis: DdlBasisKind | null; ver: number | null; snap: string | null; preset: DdlPreset; scope: DdlScope; tables: string[]; comments: boolean; fk: boolean; expectedHash: string; reason: string | null } => {
        if (!isObj(v)) return malformed();
        const keys = ['basis', 'ver', 'snap', 'preset', 'scope', 'tables', 'comments', 'fk', 'expectedHash', 'reason'];
        for (const k of Object.keys(v)) if (!keys.includes(k)) return malformed(k);
        for (const k of ['preset', 'scope', 'expectedHash']) if (v[k] === undefined || v[k] === null || typeof v[k] !== 'string') return malformed(k);
        if (!HASH_RE.test(v.expectedHash as string)) return badFormat('expectedHash');
        if (v.basis !== undefined && typeof v.basis !== 'string') return malformed('basis');
        if (v.basis !== undefined && !KINDS.includes(v.basis as string)) return badFormat('basis');
        if (v.ver !== undefined && (typeof v.ver !== 'number' || !Number.isInteger(v.ver) || v.ver < 1)) return badFormat('ver');
        if (v.tables !== undefined && (!Array.isArray(v.tables) || v.tables.length > 2000 || v.tables.some((t) => typeof t !== 'string'))) return malformed('tables');
        for (const k of ['comments', 'fk']) if (v[k] !== undefined && typeof v[k] !== 'boolean') return malformed(k);
        if (v.reason !== undefined && v.reason !== null && (typeof v.reason !== 'string' || v.reason.length > 500)) return badFormat('reason');
        // 702 snapOf — 빈 값 · null은 없음, 문자열 아님 · 64자 초과는 FORMAT(preset · scope 값보다 먼저)
        if (v.snap !== undefined && v.snap !== null && v.snap !== '' && (typeof v.snap !== 'string' || v.snap.length > 64)) return badFormat('snap');
        if (!(DDL_PRESETS as readonly string[]).includes(v.preset as string)) return badFormat('preset');
        if (!(DDL_SCOPES as readonly string[]).includes(v.scope as string)) return badFormat('scope');
        return {
          basis: (v.basis as DdlBasisKind | undefined) ?? null, ver: (v.ver as number | undefined) ?? null, snap: typeof v.snap === 'string' && v.snap ? v.snap : null,
          preset: v.preset as DdlPreset, scope: v.scope as DdlScope, tables: ((v.tables as string[] | undefined) ?? []).filter(Boolean),
          comments: (v.comments as boolean | undefined) ?? true, fk: (v.fk as boolean | undefined) ?? true, expectedHash: v.expectedHash as string, reason: reasonOf(v.reason),
        };
      };
      /**
       * 702 parseCreate + 501 계약(ExportCreate — kind 7종 · format · scope · entityIds · fromVer · erd). 모양(타입 · 모르는 칸)은 MALFORMED,
       * 업무 검사는 @neodb/domain checkExportCreate 그대로(첫 문제 하나 → 400)
       */
      const parseCreate = (v: unknown): Reply | { kind: ExportKind; format: ExportFormat; basis: DdlBasisKind | null; ver: number | null; snap: string | null; reason: string | null; entityIds: string[] | null; erd: ExportCreateInput['erd']; template: ExportTemplate; cover: boolean; appendix: ExportAppendix | undefined } => {
        if (!isObj(v)) return malformed();
        for (const k of Object.keys(v)) if (!['kind', 'format', 'basis', 'ver', 'snap', 'scope', 'entityIds', 'reason', 'fromVer', 'erd', 'template', 'cover', 'appendix'].includes(k)) return malformed(k);
        // T-P4-001 계약 — 양식 org · basic, 표지 boolean(빠지면 기본값 org · true)
        if (v.template !== undefined && !(EXPORT_TEMPLATES as readonly unknown[]).includes(v.template)) return badFormat('template');
        if (v.cover !== undefined && typeof v.cover !== 'boolean') return badFormat('cover');
        // 부록(T-P5-301 parseAppendix) — 객체 · 자체 키 rate · unmap만 · 불리언, 틀리면 400 VALIDATION_FORMAT(field appendix)
        if (v.appendix !== undefined && (!isObj(v.appendix) || Object.entries(v.appendix).some(([k, x]) => !(EXPORT_APPENDIX_KINDS as readonly string[]).includes(k) || typeof x !== 'boolean'))) return badFormat('appendix');
        if (v.kind === undefined || v.kind === null) return malformed('kind');
        if (typeof v.kind !== 'string' || !(EXPORT_KINDS as readonly string[]).includes(v.kind) || v.kind === 'ddl') return badFormat('kind');
        if (v.format !== undefined && (typeof v.format !== 'string' || !(EXPORT_FORMATS as readonly string[]).includes(v.format))) return badFormat('format');
        if (v.basis !== undefined && (typeof v.basis !== 'string' || !KINDS.includes(v.basis))) return badFormat('basis');
        if (v.ver !== undefined && (typeof v.ver !== 'number' || !Number.isInteger(v.ver) || v.ver < 1)) return badFormat('ver');
        if (v.snap !== undefined && v.snap !== null && (typeof v.snap !== 'string' || v.snap.length > 64)) return badFormat('snap');
        if (v.scope !== undefined && (typeof v.scope !== 'string' || !(EXPORT_SCOPES as readonly string[]).includes(v.scope))) return badFormat('scope');
        if (v.entityIds !== undefined && (!Array.isArray(v.entityIds) || v.entityIds.some((x) => typeof x !== 'string'))) return malformed('entityIds');
        if (v.reason !== undefined && v.reason !== null && (typeof v.reason !== 'string' || v.reason.length > 500)) return badFormat('reason');
        const input: ExportCreateInput = {
          kind: v.kind as ExportKind,
          ...(v.format !== undefined ? { format: v.format as ExportFormat } : {}),
          ...(v.scope !== undefined ? { scope: v.scope as ExportScope } : {}),
          ...(v.entityIds !== undefined ? { entityIds: v.entityIds as string[] } : {}),
          ...(typeof v.reason === 'string' ? { reason: v.reason } : {}),
          ...(v.fromVer !== undefined ? { fromVer: v.fromVer as number } : {}),
          ...(v.erd !== undefined ? { erd: v.erd as ExportCreateInput['erd'] } : {}),
        };
        const p = checkExportCreate(input);
        if (p) return err(400, p.code, '저장하지 않았습니다. 입력 형식이 맞지 않습니다. 고친 뒤 다시 저장하세요', { field: p.detail.field, detail: p.detail });
        return {
          kind: input.kind, format: input.format ?? exportKindSpec(input.kind).formats[0]!, basis: (v.basis as DdlBasisKind | undefined) ?? null, ver: (v.ver as number | undefined) ?? null,
          snap: typeof v.snap === 'string' && v.snap ? v.snap : null, reason: reasonOf(v.reason), entityIds: input.entityIds ? [...input.entityIds] : null, erd: input.erd,
          template: (v.template as ExportTemplate | undefined) ?? EXPORT_TEMPLATE_DEFAULT, cover: (v.cover as boolean | undefined) ?? EXPORT_COVER_DEFAULT, appendix: v.appendix as ExportAppendix | undefined,
        };
      };
      /** 내려받기 · 만들기 기준 — 확정본 · 결재 중 제출 사본만(M-7). 작업본 · 반려 · 회수는 409 CONFLICT_STATE detail { reason, step? } */
      const notDownloadable = (c: FakeCopy, action: string): Reply | null =>
        c.basis.kind === 'work' || c.basis.kind === 'ended'
          ? err(409, 'CONFLICT_STATE', `${action}하지 않았습니다. 그사이 상태가 바뀌었습니다. 최신 상태로 다시 불러온 뒤 다시 하세요`, { detail: { reason: c.basis.kind, ...(c.basis.kind === 'ended' && c.basis.step ? { step: c.basis.step } : {}) } })
          : null;

      if (path === '/api/v1/auth/me') return f.me ? { status: 200, body: f.me } : err(401, 'AUTH_REQUIRED', 'x');
      if (path === `/api/v1/areas/${f.area.id}` && method === 'GET') return take('area') ?? { status: 200, body: f.area };
      if (path === `/api/v1/systems/${f.system.code}` && method === 'GET') return take('system') ?? { status: 200, body: f.system };
      if (path === `/api/v1/areas/${f.area.id}/ddl` && method === 'GET') {
        const r = take('ddl');
        if (r) return r;
        const bq = ddlQuery();
        if (isReply(bq)) return bq;
        const no = denied('DDL을 조회', false);
        if (no) return no;
        const c = pick(bq);
        if (isReply(c)) return c;
        const o2 = optsOfQuery();
        const d = build(c, o2);
        const view: DdlView = {
          basis: c.basis,
          sql: d.text,
          lineCount: d.text.split('\n').length,
          gate: d.gate,
          provenance: { snapshotHash: c.basis.snapshotHash, typeRulesVer: f.typeRulesVer, namingTemplate: { id: 'default', ver: 1 }, rendererVer: 1 },
          fileName: fileName(c, o2.preset),
          piiCount: piiOf(c, o2.scope, o2.tables),
        };
        if (f.extras) {
          view.tables = live(c.model)
            .map((e) => ({ id: e.id, phys: e.phys, name: e.name }))
            .sort(byPhysThenName)
            .map((e) => ({ id: e.id, phys: e.phys || null, name: e.name }));
          view.lineEntity = d.lines.flatMap((l) => l.text.split('\n').map(() => l.entityId ?? null));
        }
        if (f.syncPending > 0 && c.basis.kind === 'work') view.syncPending = f.syncPending;
        return { status: 200, body: view };
      }
      if (path === `/api/v1/areas/${f.area.id}/ddl/gate` && method === 'GET') {
        const r = take('gate');
        if (r) return r;
        const bq = ddlQuery();
        if (isReply(bq)) return bq;
        const no = denied('DDL을 조회', false);
        if (no) return no;
        const c = pick(bq);
        if (isReply(c)) return c;
        return { status: 200, body: { basis: c.basis, gate: build(c, optsOfQuery()).gate } };
      }
      if (path === `/api/v1/areas/${f.area.id}/ddl/download` && method === 'POST') {
        const r = take('download');
        if (r) return r;
        // ① 본문 형식 · 사유 정규화(702 parseDownload — 기준 선택 전)
        const b = parseDownload(body);
        if (isReply(b)) return b;
        // ② 범위(FORBIDDEN_SCOPE) · out.export · 사본 열람 ③ 없음
        const no = denied('DDL을 내려받기', true);
        if (no) return no;
        const c = pick(b);
        if (isReply(c)) return c;
        // ④ 기준 work · ended
        const st = notDownloadable(c, 'DDL을 내려받기');
        if (st) return st;
        // ⑤ 해시 · 기준 종류가 본 것과 다름
        if (b.expectedHash !== c.basis.snapshotHash || (b.basis && b.basis !== c.basis.kind)) {
          return err(409, 'CONFLICT_STALE_REVISION', '저장하지 않았습니다. 그사이 다른 사람이 먼저 바꿨습니다. 최신 상태를 다시 불러온 뒤 고치세요', { detail: { kind: c.basis.kind, snapshotHash: c.basis.snapshotHash } });
        }
        // ⑥ 게이트 B 차단
        const opts = { preset: b.preset, scope: b.scope, tables: b.tables, comments: b.comments, fk: b.fk };
        const d = build(c, opts);
        if (d.gate.block.length) return err(409, 'CONFLICT_GATE_BLOCKED', '내려받지 않았습니다. 출력 전 점검에 차단 항목이 있습니다. 차단 항목을 고친 뒤 다시 하세요', { detail: { block: d.gate.block.length } });
        // ⑦ 개인정보 사유
        const pii = piiOf(c, opts.scope, opts.tables);
        if (pii && !b.reason) return err(400, 'VALIDATION_REQUIRED_INPUT', '저장하지 않았습니다. 사유을(를) 입력하지 않았습니다. 사유을(를) 입력하세요', { field: 'reason', detail: { piiCount: pii } });
        // ⑧ 산출물 행(done) · 응답
        const name = fileName(c, b.preset);
        const id = uuidOf(f.exports.length + 1);
        f.exports.unshift(exportItem({ id, kind: 'ddl', ver: c.basis.ver, basisKind: c.basis.kind as 'confirmed' | 'review', docId: c.basis.docId, snapshotHash: c.basis.snapshotHash!, fileName: name, preset: b.preset, piiCols: pii, reason: b.reason }));
        return new Response(String.fromCharCode(0xfeff) + d.text, { status: 200, headers: { 'content-type': 'application/sql; charset=utf-8', 'content-disposition': contentDisposition(name), 'x-export-id': id } });
      }
      // 602 modelVersionsGetSnapshot — 그 버전 · 해시의 확정본 · 제출 사본(작업본은 사본이 없음). body = model-doc Snapshot(엔터티 · 속성)
      const snapM = /^\/api\/v1\/areas\/([^/]+)\/versions\/([0-9]+)\/snapshot$/.exec(path);
      if (snapM && snapM[1] === f.area.id && method === 'GET') {
        const r = take('snapshot');
        if (r) return r;
        const ver = Number(snapM[2]);
        const hash = q.get('hash');
        const c = Object.values(f.copies).find((x) => x.basis.kind !== 'work' && x.basis.ver === ver && (!hash || x.basis.snapshotHash === hash));
        if (!c) return notFound;
        if (c.hidden) return forbiddenCopy(c.hidden.step);
        const entities = live(c.model).map((e) => ({ ...e, ref: null, imp: null, attrs: e.attrs.filter((a) => !a.del).map((a) => ({ dom: null, imp: null, ...a })) }));
        return { status: 200, body: { body: { schemaVer: 1, entities, relations: [], views: [], memos: [] }, docId: c.basis.docId, kind: c.basis.kind === 'confirmed' ? 'confirmed' : 'review', meta: { areaId: f.area.id, at: '2026-12-01T00:00:00.000Z', baseHash: null, baseVer: null, by: 'u1' } } };
      }
      if (path === `/api/v1/areas/${f.area.id}/compliance` && method === 'GET') {
        const r = take('compliance');
        if (r) return r;
        const bq = basisOfQuery();
        if (isReply(bq)) return bq;
        const no = denied('준수율을 조회', false);
        if (no) return no;
        const c = pick(bq);
        if (isReply(c)) return c;
        // 판정은 extra에서만(702 judgeOf) — 없는 속성은 미준수
        const judge = Object.fromEntries(Object.entries(c.model.extra?.attrs ?? {}).flatMap(([id, x]) => (x?.s ? [[id, { s: x.s }]] : [])));
        // F-491: 702 compliancePolicy · complianceEntities와 같게 — 시스템 검사 정책(기본 검사 기준 + 시스템 DBMS)을 rules complianceOf에 그대로 넘긴다
        const policy = compliancePolicyOf(f.system.dbms);
        const extra = c.model.extra;
        const of = (e: DdlModel['entities'][number], attrs: DdlModel['entities'][number]['attrs']) =>
          complianceOf({ entities: [{ ...e, attrs: [...attrs] }], relations: [], ...(extra ? { extra } : {}) }, judge, policy);
        const entities = live(c.model)
          .map((e) => {
            const none = of(e, []);
            const all = of(e, e.attrs);
            const violations = e.attrs.filter((a) => !a.del).filter((a) => of(e, [a]).bad > none.bad).map((a) => ({ entityId: e.id, attrId: a.id }));
            return { entityId: e.id, name: e.name, phys: e.phys || null, tot: all.tot - none.tot, bad: all.bad - none.bad, violations };
          })
          .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.entityId < b.entityId ? -1 : 1));
        return { status: 200, body: { basis: c.basis, ...complianceOf(c.model, judge, policy), entities } };
      }
      if (path === `/api/v1/areas/${f.area.id}/exports` && method === 'POST') {
        const r = take('createExport');
        if (r) return r;
        const b = parseCreate(body);
        if (isReply(b)) return b;
        const no = denied('산출물을 만들기', true);
        if (no) return no;
        const c = pick(b);
        if (isReply(c)) return c;
        const st = notDownloadable(c, '산출물을 만들기');
        if (st) return st;
        // 501: 개인정보 산출물 역할 제한(canExportKind — 403 FORBIDDEN detail.reason piiRole) · 사본에 없는 엔터티(400 unknownEntities)
        if (!canExportKind(f.me ? meToActor(f.me).roles : [], b.kind)) return err(403, 'FORBIDDEN', '개인정보 컬럼 목록은 DA · 기관 담당자 · 감리만 내려받을 수 있습니다', { detail: { reason: 'piiRole' } });
        if (b.entityIds) {
          const have = new Set(live(c.model).map((e) => e.id));
          const ids = b.entityIds.filter((id) => !have.has(id));
          if (ids.length) return err(400, 'VALIDATION_FORMAT', '저장하지 않았습니다. 입력 형식이 맞지 않습니다. 고친 뒤 다시 저장하세요', { field: 'entityIds', detail: { field: 'entityIds', reason: 'unknownEntities', ids } });
        }
        const pii = piiOf(c, b.entityIds ? 'pick' : 'area', b.entityIds ?? []);
        if (exportNeedsReason(b.kind, pii, b.erd) && !b.reason) return err(400, 'VALIDATION_REQUIRED_INPUT', '저장하지 않았습니다. 사유을(를) 입력하지 않았습니다. 사유을(를) 입력하세요', { field: 'reason', detail: { piiCount: pii } });
        const x = exportItem({
          id: uuidOf(f.exports.length + 1), kind: b.kind, format: b.format, entityIds: b.entityIds, ver: c.basis.ver, basisKind: c.basis.kind as 'confirmed' | 'review', docId: c.basis.docId, snapshotHash: c.basis.snapshotHash!, status: 'queued',
          fileName: exportFileName({ model: safeFilePart(f.area.name), kind: b.kind, ver: c.basis.ver, basis: c.basis.kind as 'confirmed' | 'review', format: b.format }), piiCols: pii, reason: b.reason,
          // 만든 행은 template · cover를 늘 싣는다(T-P4-001 계약 Export.options)
          options: { template: b.template, cover: b.cover },
          // 부록(T-P5-301 appendixOf) — 요청에 있을 때만 rules exportAppendixEffective(넣지 않는 것은 dropped에 이유)
          ...(b.appendix ? { appendix: exportAppendixEffective(b.kind, b.format, b.appendix) } : {}),
        });
        f.exports.unshift(f.autoDone ? { ...x, status: 'done', fileSha256: 'b'.repeat(64), bytes: 4 } : x);
        return { status: 202, body: x };
      }
      if (path === `/api/v1/areas/${f.area.id}/exports` && method === 'GET') {
        const r = take('exports');
        if (r) return r;
        const no = denied('산출물을 조회', false);
        if (no) return no;
        // F-490: 702 list와 같게 — limit 1 ~ 200(기본 50) · cursor = [마이크로초 UTC 시각, UUID] JSON 배열 base64url · (at, id) 내림차순 · 다음 cursor = 쪽 끝 행
        const limRaw = q.get('limit');
        if (limRaw !== null && (!/^\d{1,3}$/.test(limRaw) || Number(limRaw) < 1 || Number(limRaw) > 200)) return malformed('limit');
        const limit = limRaw === null ? 50 : Number(limRaw);
        const cur = q.get('cursor');
        const after = cur === null ? null : decodeCursor(cur);
        if (cur !== null && !after) return malformed('cursor');
        const rest = [...f.exports]
          .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : a.id < b.id ? 1 : a.id > b.id ? -1 : 0))
          .filter((x) => !after || x.at < after.at || (x.at === after.at && x.id < after.id));
        const page = rest.slice(0, limit);
        const last = page[page.length - 1];
        return { status: 200, body: { items: page, nextCursor: rest.length > limit && last ? encodeCursor(last.at, last.id) : null } };
      }
      let m = /^\/api\/v1\/exports\/([^/]+)$/.exec(path);
      if (m && method === 'GET') {
        const r = take('export');
        if (r) return r;
        const id = decodeURIComponent(m[1]!);
        if (!UUID_RE.test(id)) return malformed('id');
        const x = f.exports.find((e) => e.id === id);
        return x ? { status: 200, body: x } : notFound;
      }
      // 501 exportsRenderInput — 세션을 보지 않는다(security 비움). 검사 순서: rt 없음 401 missing → 토큰 틀림 401 signature → 없음 404 → running 아님 409 notRunning · 이미 씀 409 consumed
      m = /^\/api\/v1\/exports\/([^/]+)\/render-input$/.exec(path);
      if (m && method === 'GET') {
        const r = take('renderInput');
        if (r) return r;
        const id = decodeURIComponent(m[1]!);
        // F-1054 — 토큰은 헤더 X-NeoDB-Render-Token으로만. 쿼리 rt는 400 tokenInQuery
        const rt = headers.get(ERD_RENDER_TOKEN_HEADER);
        const deny = (reason: keyof typeof ERD_RENDER_TOKEN_REJECTS) => {
          const d = ERD_RENDER_TOKEN_REJECTS[reason];
          return err(d.status, d.code, '렌더 입력을 줄 수 없습니다', { detail: { reason } });
        };
        if (q.has('rt')) return deny('tokenInQuery');
        if (!rt) return deny('missing');
        const x = f.renders[id];
        if (x && x.rt !== rt) return deny('signature');
        if (!x) return deny('notFound');
        if (x.state === 'consumed') return deny('consumed');
        if (x.state !== 'running') return deny('notRunning');
        x.state = 'consumed';
        return { status: 200, body: x.input };
      }
      m = /^\/api\/v1\/exports\/([^/]+)\/file$/.exec(path);
      if (m && method === 'GET') {
        const r = take('file');
        if (r) return r;
        const id = decodeURIComponent(m[1]!);
        if (!UUID_RE.test(id)) return malformed('id');
        const x = f.exports.find((e) => e.id === id);
        if (!x) return notFound;
        const no = denied('산출물을 내려받기', true);
        if (no) return no;
        // 501 계약 exportsFile 403 piiRole — 역할 제한 종류(개인정보)는 받기에도 canExportKind(TP3503-05)
        if (!canExportKind(f.me ? meToActor(f.me).roles : [], x.kind)) return err(403, 'FORBIDDEN', '개인정보 컬럼 목록은 DA · 기관 담당자 · 감리만 내려받을 수 있습니다', { detail: { reason: 'piiRole' } });
        // 끝나지 않음 · 실패 · 파일 없는 행(DDL 기록 — 702는 fileKey를 저장하지 않는다) → 409 detail { status }, 검토용 행인데 그 문서가 반려 · 회수됨 → 409 detail { reason: 'ended', step }
        if (x.status !== 'done' || x.kind === 'ddl') return err(409, 'CONFLICT_STATE', '산출물을 내려받기하지 않았습니다. 그사이 상태가 바뀌었습니다. 최신 상태로 다시 불러온 뒤 다시 하세요', { detail: { status: x.status } });
        const doc = x.basisKind === 'review' && x.docId ? f.copies[`snap:${x.docId}`] : undefined;
        if (doc && doc.basis.kind === 'ended') return err(409, 'CONFLICT_STATE', '산출물을 내려받기하지 않았습니다. 그사이 상태가 바뀌었습니다. 최신 상태로 다시 불러온 뒤 다시 하세요', { detail: { reason: 'ended', ...(doc.basis.step ? { step: doc.basis.step } : {}) } });
        return new Response(new Uint8Array([0x50, 0x4b, 3, 4]), { status: 200, headers: { 'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'content-disposition': contentDisposition(x.fileName) } });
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
