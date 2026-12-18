import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, inArray, lt, sql } from 'drizzle-orm';
import type { Pool } from 'pg';
import { consumeErdRenderNonce, readTypeRuleVer, schema, type DbTx } from '@neodb/db';
import {
  DDL_BASIS_KINDS, DDL_RENDERER_VER, ERD_NOTATIONS, ERD_ORIENTS, ERD_PAPERS, ERD_RENDER_DEFAULTS, ERD_RENDER_TOKEN_REJECTS, ERD_RENDERER_VER, EXPORT_FORMATS, EXPORT_KINDS,
  EXPORT_QUEUE_CHANNEL, EXPORT_SCOPES, ROLE_NAME, checkExportCreate, exportAuditAct, exportAuditAfter, exportFileName, exportKindSpec,
  exportNeedsReason, snapHashLabel, EXPORT_APPENDIX_KINDS, EXPORT_COVER_DEFAULT, EXPORT_TEMPLATE_DEFAULT, EXPORT_TEMPLATES, type ExportAppendix, type ExportAppendixKind,
  type Actor, type ErdRenderInput, type ErdRenderModel, type ErdRenderOptions, type ErdRenderTokenReject, type ExportCreateInput, type ExportFormat, type ExportKind, type ExportScope, type ExportTemplate,
} from '@neodb/domain';
import { InjectDb, POOL, type Db } from '../common/db.provider.js';
import { loadDomainSecurity } from '../dict/domain-security.js';
import { erdRenderSecret, verifyErdRenderToken } from './render-token.js';
import { fail } from '../common/errors.js';
import { filesDir, keyPath, recheckActor } from '../model-imports/access.js';
import { DOC_COLS, loadHist, toApprovalDoc, type DocRow } from '../approvals/approvals.sql.js';
import { PII_EXPORT_ROLES, canExportKind, canUserSeeDoc, exportAppendixEffective } from '@neodb/rules';
import { REVIEW_STEPS, areaFor, basisCtx, resolveBasis, type BasisCtx, type BasisQuery } from './basis.js';
import { badFormat, checkDownloadable, exportGate, malformed, type FileReply, type WriteOrigin } from './outputs.service.js';
import {
  contentDisposition, exportWhy, insertExport, piiColumns, safeFilePart, scopedEntities, toExport, userNames, writeAudit, type AuditJsonObject, type ExportDto, type ExportRow,
} from './outputs.sql.js';

type Q = Db | DbTx;
const X = schema.outputExports, D = schema.documents, SYS = schema.systems, MV = schema.modelVersions, SNAP = schema.snapshots;
export const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export interface CreateInput {
  basis: BasisQuery; x: ExportCreateInput; reason: string | null; /** 양식 · 표지(T-P4-001 · BH-outputs-019) — 없으면 기본값(org · true) */ template: ExportTemplate; cover: boolean;
  /** 부록(T-P5-301 · OUT-R05) — 요청한 그대로. 실제 넣을 것은 appendixOf */
  appendix?: ExportAppendix;
}

/** 거절 감사 한 줄(업무 트랜잭션 밖에서 result denied로) */
interface DeniedAudit { act: string; target: string; why: string; sysCode: string; after: AuditJsonObject | null }

/** 개인정보 산출물 역할 이름(403 piiRole 문구 — PII_EXPORT_ROLES 순서) */
const PII_ROLE_NAMES = PII_EXPORT_ROLES.map((r) => ROLE_NAME[r]).join(' · ');

/** 렌더 입력 거절 → 응답(ERD_RENDER_TOKEN_REJECTS — detail.reason = 키) */
export function renderReject(k: ErdRenderTokenReject) {
  const r = ERD_RENDER_TOKEN_REJECTS[k];
  return fail(r.code, r.code === 'CONFLICT_STATE' ? { action: 'ERD를 그리기' } : undefined, { detail: { reason: k } });
}

/** 표제란(목업 outputs.html erdTitle — 시스템 › 영역 · 버전 · 승인) */
export function erdTitleBlock(o: { system: string; area: string; ver: number; basis: 'confirmed' | 'review'; docId: string | null }): [string, string][] {
  return [
    ['시스템 › 영역', `${o.system} › ${o.area}`],
    ['버전', o.basis === 'review' ? `v${o.ver} 제출 사본 · ${o.docId ?? '—'} — 검토용 · 승인 전(공식 아님)` : `v${o.ver} 확정본`],
    ['승인', o.basis === 'review' ? '—' : o.docId ? `결재 ${o.docId}` : '결재 문서 기록 없음'],
  ];
}

/** 렌더 입력의 모델 본문(D-096) — 사본 본문에서 그리는 데 쓰는 칸만(엔터티 · 관계 · 보기 배치 · extra), 거르지 않은 원본 */
export function erdModelOf(body: Record<string, unknown>): ErdRenderModel {
  const arr = (v: unknown) => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []);
  const extra = body.extra && typeof body.extra === 'object' && !Array.isArray(body.extra) ? (body.extra as Record<string, unknown>) : null;
  return { entities: arr(body.entities), relations: arr(body.relations), views: arr(body.views), extra };
}

const CREATE_KEYS = ['kind', 'format', 'basis', 'ver', 'snap', 'scope', 'entityIds', 'reason', 'fromVer', 'erd', 'template', 'cover', 'appendix'];

/** 부록 본문(T-P5-301 · OUT-R05 — model-w2 ExportAppendix) — 객체 · 자체 키 rate · unmap만 · 불리언. 틀리면 400 VALIDATION_FORMAT(field appendix) */
function parseAppendix(v: unknown): ExportAppendix {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw badFormat('appendix');
  const out: ExportAppendix = {};
  for (const k of Object.getOwnPropertyNames(v)) {
    const val = (v as Record<string, unknown>)[k];
    if (!(EXPORT_APPENDIX_KINDS as readonly string[]).includes(k) || typeof val !== 'boolean') throw badFormat('appendix');
    out[k as ExportAppendixKind] = val;
  }
  return out;
}

/**
 * 실제 넣을 부록(OUT-R05) · 뺀 부록과 이유(OUT-R03 같은 결과 옵션 중복 제거 · 이미지 형식) — @neodb/rules exportAppendixEffective 그대로(화면 흐리게 + 이유와 같은 판정).
 * 요청에 부록이 없으면 null(행에 칸을 남기지 않는다). 만든 행의 options.appendix → 응답 Export.appendix.
 */
export function appendixOf(kind: ExportKind, format: ExportFormat, req: ExportAppendix | undefined) {
  return req ? exportAppendixEffective(kind, format, req) : null;
}
const ERD_KEYS: Record<string, readonly string[]> = { paper: ERD_PAPERS, orient: ERD_ORIENTS, notation: ERD_NOTATIONS };
const PROBLEM_LABEL: Record<string, string> = { entityIds: '선택한 테이블', reason: '사유', format: '파일 형식', kind: '산출물 종류', fromVer: '비교 기준 버전', erd: 'ERD 옵션', template: '양식', cover: '표지' };
const isInt1 = (v: unknown) => typeof v === 'number' && Number.isInteger(v) && v >= 1;

/**
 * 만들기 본문(ExportCreate · T-P3-501 계약) — ① 모양(모르는 칸 · kind 없음 400 VALIDATION_MALFORMED, 칸 타입 · enum 400 VALIDATION_FORMAT) →
 * ② 업무 검사 @neodb/domain checkExportCreate(형식 짝 · 범위 · entityIds 개수 · 중복 · 빈 id · 종류 밖 칸 · 사유 길이).
 * 개인정보 컬럼 목록의 ‘사유 없음’만은 여기서 거절하지 않는다 — 역할 제한(403 piiRole)을 먼저 보고 거절을 감사(denied)에 남기려고 서비스가 exportNeedsReason으로 본다.
 * 검사 순서(F-473): 권한 가드(@Can out.export — 403)가 본문보다 먼저다(조회 전용 계정의 잘못된 본문도 403). 그 뒤 본문 400 → 범위 · 기준 → 역할 제한 403 piiRole → 사본 검사 400.
 */
export function parseCreate(v: unknown): CreateInput {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw malformed();
  const o = v as Record<string, unknown>;
  for (const k of Object.keys(o)) if (!CREATE_KEYS.includes(k)) throw malformed(k);
  if (o.kind === undefined || o.kind === null) throw malformed('kind');
  if (typeof o.kind !== 'string' || !(EXPORT_KINDS as readonly string[]).includes(o.kind)) throw badFormat('kind');
  if (o.format !== undefined && (typeof o.format !== 'string' || !(EXPORT_FORMATS as readonly string[]).includes(o.format))) throw badFormat('format');
  if (o.basis !== undefined && (typeof o.basis !== 'string' || !(DDL_BASIS_KINDS as readonly string[]).includes(o.basis))) throw badFormat('basis');
  if (o.ver !== undefined && !isInt1(o.ver)) throw badFormat('ver');
  if (o.snap !== undefined && o.snap !== null && (typeof o.snap !== 'string' || o.snap.length > 64)) throw badFormat('snap');
  if (o.scope !== undefined && (typeof o.scope !== 'string' || !(EXPORT_SCOPES as readonly string[]).includes(o.scope))) throw badFormat('scope');
  if (o.entityIds !== undefined && (!Array.isArray(o.entityIds) || o.entityIds.some((x) => typeof x !== 'string'))) throw badFormat('entityIds');
  if (o.reason !== undefined && o.reason !== null && typeof o.reason !== 'string') throw badFormat('reason');
  if (o.fromVer !== undefined && !isInt1(o.fromVer)) throw badFormat('fromVer');
  if (o.template !== undefined && (typeof o.template !== 'string' || !(EXPORT_TEMPLATES as readonly string[]).includes(o.template))) throw badFormat('template');
  if (o.cover !== undefined && typeof o.cover !== 'boolean') throw badFormat('cover');
  const appendix = o.appendix !== undefined ? parseAppendix(o.appendix) : undefined;
  if (o.erd !== undefined) {
    if (!o.erd || typeof o.erd !== 'object' || Array.isArray(o.erd)) throw badFormat('erd');
    // 허용 목록의 자체 키만(TP3502-01) — __proto__ · constructor · toString 같은 상속 이름은 400
    for (const [k, val] of Object.entries(o.erd as Record<string, unknown>)) {
      const allowed = Object.hasOwn(ERD_KEYS, k) ? ERD_KEYS[k] : undefined;
      if (!allowed || typeof val !== 'string' || !allowed.includes(val)) throw badFormat('erd');
    }
  }
  const x: ExportCreateInput = {
    kind: o.kind as ExportKind,
    ...(o.format !== undefined ? { format: o.format as ExportFormat } : {}),
    ...(o.scope !== undefined ? { scope: o.scope as ExportScope } : {}),
    ...(o.entityIds !== undefined ? { entityIds: o.entityIds as string[] } : {}),
    ...(typeof o.reason === 'string' ? { reason: o.reason } : {}),
    ...(o.fromVer !== undefined ? { fromVer: o.fromVer as number } : {}),
    ...(o.erd !== undefined ? { erd: o.erd as Partial<ErdRenderOptions> } : {}),
  };
  const p = checkExportCreate(x);
  if (p && !(p.code === 'VALIDATION_REQUIRED_INPUT' && p.detail.field === 'reason')) {
    const label = PROBLEM_LABEL[p.detail.field] ?? p.detail.field;
    throw fail(p.code, { label }, { field: p.detail.field, ...(p.code === 'VALIDATION_FORMAT' ? { detail: p.detail } : {}) });
  }
  const reason = typeof o.reason === 'string' && o.reason.trim() ? o.reason.trim() : null;
  return {
    basis: { ...(o.basis ? { basis: o.basis as BasisQuery['basis'] } : {}), ...(o.ver !== undefined ? { ver: o.ver as number } : {}), ...(o.snap ? { snap: o.snap as string } : {}) },
    x, reason,
    template: (o.template as ExportTemplate | undefined) ?? EXPORT_TEMPLATE_DEFAULT, cover: (o.cover as boolean | undefined) ?? EXPORT_COVER_DEFAULT,
    ...(appendix ? { appendix } : {}),
  };
}

/** 파일 형식 → Content-Type */
export function exportContentType(f: ExportFormat): string {
  return { sql: 'application/sql; charset=utf-8', xlsx: XLSX_TYPE, pdf: 'application/pdf', png: 'image/png', svg: 'image/svg+xml', html: 'text/html; charset=utf-8' }[f];
}

/** 목록 커서 — (at 마이크로초 문자열, id) base64url */
export const encodeCursor = (at: string, id: string) => Buffer.from(JSON.stringify([at, id])).toString('base64url');
const CURSOR_AT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;
const CURSOR_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** 커서 해석(TP2702-09) — DB에 보내기 전에 시각(마이크로초 UTC · 실제 날짜) · UUID를 엄격히 본다. 틀리면 400 VALIDATION_MALFORMED(field cursor) */
export function decodeCursor(c: string): { at: string; id: string } {
  try {
    const v = JSON.parse(Buffer.from(c, 'base64url').toString('utf8')) as unknown;
    if (Array.isArray(v) && v.length === 2 && typeof v[0] === 'string' && typeof v[1] === 'string') {
      const [at, id] = v as [string, string];
      // 연도 0000은 Date가 받아도 Postgres timestamptz가 받지 않는다(R1-03) — 0001 ~ 9999만
      if (CURSOR_AT_RE.test(at) && !at.startsWith('0000') && CURSOR_ID_RE.test(id)) {
        const d = new Date(`${at.slice(0, 23)}Z`);
        // 2026-02-30처럼 없는 날짜는 Date가 넘겨 계산하므로 다시 글로 맞춰 본다
        if (!Number.isNaN(d.getTime()) && d.toISOString().slice(0, 19) === at.slice(0, 19)) return { at, id };
      }
    }
  } catch { /* 아래 */ }
  throw fail('VALIDATION_MALFORMED', undefined, { field: 'cursor' });
}

@Injectable()
export class ExportsService {
  constructor(@InjectDb() private readonly db: Db, @Inject(POOL) private readonly pool: Pool) {}

  /** 멱등 키 범위 검사(가드 다음 · 키 잡기 전) — 영역 범위 · out.export */
  async assertCreateScope(me: Actor, areaId: string): Promise<void> {
    const b = await basisCtx(this.db, me);
    const { area } = await areaFor(this.db, b, areaId, 'model.view', '산출물을 만들기');
    exportGate(b, area, '산출물을 만들기');
  }

  /** 문서 열람(결재 문서 id → 볼 수 있나) — 한 번에 여러 문서 */
  private async visibleDocs(db: Q, b: BasisCtx, ids: readonly string[]): Promise<Set<string>> {
    const uniq = [...new Set(ids)];
    if (!uniq.length) return new Set();
    const docs = (await db.select(DOC_COLS).from(D).where(inArray(D.id, uniq))) as DocRow[];
    const hist = await loadHist(db, docs.map((d) => d.id));
    return new Set(docs.filter((d) => canUserSeeDoc(b.ctx, b.actor, toApprovalDoc(d, hist.get(d.id) ?? []))).map((d) => d.id));
  }

  /** 행 → 응답(docId는 그 문서를 볼 수 있을 때만 — F-449) */
  private async dtos(db: Q, b: BasisCtx, rows: readonly ExportRow[]): Promise<ExportDto[]> {
    const [names, seen] = await Promise.all([userNames(db, rows.map((r) => r.by)), this.visibleDocs(db, b, rows.flatMap((r) => (r.docId ? [r.docId] : [])))]);
    return rows.map((r) => toExport(r, names.get(r.by), r.docId && seen.has(r.docId) ? r.docId : null));
  }

  /** 거절 감사(R-14 · AUDIT_TX_RULE denied = 자기 트랜잭션) — 업무 트랜잭션이 되돌려진 뒤 따로 쓴다 */
  private async writeDenied(me: Actor, o: WriteOrigin, d: DeniedAudit | undefined): Promise<void> {
    if (!d) return;
    await this.db.transaction((tx) => writeAudit(tx, me, o.ip, { ...d, result: 'denied' }));
  }

  /**
   * 산출물 만들기(OUT-R04 · T-P3-502) — 한 트랜잭션: 범위 · out.export → 기준(work · ended 409) → 역할 제한(403 piiRole, 감사 denied) →
   * 선택한 테이블이 사본에 있는지(400 unknownEntities) → 개인정보 사유(exportNeedsReason — 400 reason, 감사 denied) → 실행자 재검사 →
   * outputs.exports 행(queued — 작업 줄 · format · entity_ids · options) → 감사(산출물 만들기 — after는 범위 · 개수만, 사유는 why에 한 번 — F-1015) →
   * pg_notify(EXPORT_QUEUE_CHANNEL, id)(커밋될 때 전달). worker가 만든다.
   */
  async create(me: Actor, areaId: string, body: unknown, o: WriteOrigin): Promise<ExportDto> {
    const input = parseCreate(body);
    const kind = input.x.kind;
    const spec = exportKindSpec(kind);
    const st: { denied?: DeniedAudit } = {};
    try {
      return await this.db.transaction(async (tx) => {
        const b = await basisCtx(tx, me);
        const { area, system } = await areaFor(tx, b, areaId, 'model.view', '산출물을 만들기');
        exportGate(b, area, '산출물을 만들기');
        const basis = await resolveBasis(tx, b, area, system, input.basis, true);
        // F-1269 · BH-outputs-031 — 요청 당시 기준 상태(basis=review — 제출 사본)를 같은 트랜잭션의 지금 문서 상태(문서 행 FOR SHARE)와 대조한다.
        // 그사이 승인 완료 · 회수 · 반려되면 같은 사본을 확정본(공식)이나 끝난 사본으로 바꿔 만들지 않는다 — 409 CONFLICT_STATE detail.step = 지금 단계
        if (input.basis.basis === 'review' && basis.kind !== 'review') {
          throw fail('CONFLICT_STATE', { action: '산출물을 만들기' }, { detail: { basis: 'review', reason: 'state_changed', step: basis.kind === 'ended' && basis.step ? basis.step : 'done' } });
        }
        checkDownloadable(basis, '산출물을 만들기');
        const bk = basis.kind as 'confirmed' | 'review';
        const format = input.x.format ?? spec.formats[0]!;
        const pick = input.x.scope === 'pick';
        const ids = pick ? [...(input.x.entityIds ?? [])] : [];
        const erd: ErdRenderOptions | undefined = kind === 'erd' ? { ...ERD_RENDER_DEFAULTS, ...input.x.erd } : undefined;
        const fileName = exportFileName({ model: safeFilePart(area.name), kind, ver: basis.ver, basis: bk, format });
        const src = { system: system.name, ver: basis.ver, basis: bk, docId: basis.docId, hash: `sha256:${basis.snapshotHex}` };
        const act = exportAuditAct('create', kind, bk);
        const after = (pii: number): AuditJsonObject => {
          // F-1015 — after에는 범위 · 선택 개수만(선택 id 목록 · 자유 입력 사유는 싣지 않는다 — 사유는 why에 한 번)
          const { entityIds: _ids, reason: _reason, ...rest } = exportAuditAfter({
            kind, format, entityIds: pick ? ids : null, piiCols: pii, reason: input.reason, basis: bk, ver: basis.ver, docId: basis.docId, snapshotHash: src.hash,
          });
          return rest as AuditJsonObject;
        };
        const deny = (e: Error, pii: number, why: string) => { st.denied = { act, target: fileName, sysCode: system.code, why, after: after(pii) }; return e; };
        if (!canExportKind(me.roles, kind)) {
          throw deny(fail('FORBIDDEN', { roles: PII_ROLE_NAMES, action: `${spec.title}을(를) 내려받기` }, { detail: { reason: 'piiRole' } }), 0, `${exportWhy({ ...src, pii: 0, reason: null })} · 거절: 역할 제한`);
        }
        const live = scopedEntities(basis.model, 'area', []);
        let ents = live;
        if (pick) {
          const have = new Set(live.map((e) => e.id));
          const unknown = ids.filter((id) => !have.has(id));
          if (unknown.length) throw fail('VALIDATION_FORMAT', { label: '선택한 테이블' }, { field: 'entityIds', detail: { field: 'entityIds', reason: 'unknownEntities', ids: unknown } });
          const want = new Set(ids);
          ents = live.filter((e) => want.has(e.id));
        }
        // 개인정보 열을 싣는 산출물만 pii_cols를 적는다 — never 종류 · 논리 ERD는 비움(DB exports_pii_reason_ck · exportNeedsReason)
        const carries = spec.reason !== 'never' && !(kind === 'erd' && erd!.notation !== 'physical');
        const pii = carries ? piiColumns(ents, await loadDomainSecurity(tx, area.id)) : [];
        if (exportNeedsReason(kind, pii.length, erd) && !input.reason) {
          throw deny(fail('VALIDATION_REQUIRED_INPUT', { label: '사유' }, { field: 'reason', detail: { piiCount: pii.length } }), pii.length,
            `${exportWhy({ ...src, pii: 0, reason: null })}${pii.length ? ` · 개인정보 ${pii.length}개` : ''} · 거절: 사유 없음`);
        }
        const fromVer = kind === 'change_log' ? await this.changeFromVer(tx, area.id, basis.ver, input.x.fromVer) : undefined;
        // 부록(OUT-R05 · OUT-R03) — 넣을 수 없거나 본문과 같은 부록은 400이 아니라 빼고 이유를 행에 남긴다(worker가 options.appendix대로 붙인다)
        const apx = appendixOf(kind, format, input.appendix);
        await recheckActor(tx, me, o, [{ pid: 'out.export', system: system.code }]);
        // TP2702-06 — worker가 만들 때 쓰는 판 = 지금 기관의 타입 규칙 판(D-110 3). worker는 그사이 판이 바뀌면 failed
        const row = await insertExport(tx, {
          kind, system, areaId: area.id, basis: { ...basis, typeRulesVer: await readTypeRuleVer(tx) }, preset: null,
          options: {
            scope: pick ? 'pick' : 'area', ...(erd ? { erd } : {}), ...(fromVer !== undefined ? { fromVer } : {}), template: input.template, cover: input.cover,
            ...(apx ? { appendix: apx } : {}),
          },
          fileName, fileSha256: null, bytes: null, lineCount: null, piiCols: pii, reason: input.reason, by: me.id, status: 'queued',
          rendererVer: kind === 'erd' ? ERD_RENDERER_VER : DDL_RENDERER_VER, format, entityIds: ids,
        });
        await writeAudit(tx, me, o.ip, { act, target: fileName, sysCode: system.code, why: exportWhy({ ...src, pii: pii.length, reason: input.reason }), after: after(pii.length) });
        await tx.execute(sql`select pg_notify(${EXPORT_QUEUE_CHANNEL}, ${row.id})`);
        return (await this.dtos(tx, b, [row]))[0]!;
      });
    } catch (e) {
      await this.writeDenied(me, o, st.denied);
      throw e;
    }
  }

  /** 변경 이력 비교 기준 — fromVer(그 영역의 확정본이고 기준 버전보다 앞) 또는 직전 확정본. 없으면 null(worker가 ‘비교할 이전 확정본 없음’) */
  private async changeFromVer(tx: DbTx, areaId: string, ver: number, want: number | undefined): Promise<number | null> {
    const rows = await tx.select({ ver: MV.ver }).from(MV).where(and(eq(MV.areaId, areaId), eq(MV.state, 'confirmed'), lt(MV.ver, ver))).orderBy(desc(MV.ver));
    if (want === undefined) return rows[0]?.ver ?? null;
    if (!rows.some((r) => r.ver === want)) throw fail('VALIDATION_FORMAT', { label: '비교 기준 버전' }, { field: 'fromVer', detail: { field: 'fromVer', reason: 'notConfirmed' } });
    return want;
  }

  /** 영역 산출물 기록(최근 순 · cursor) — review 기준 행은 그 문서를 볼 수 있는 사람에게만 */
  async list(me: Actor, areaId: string, q: Record<string, unknown>) {
    const limRaw = q.limit;
    let limit = 50;
    if (limRaw !== undefined) {
      if (typeof limRaw !== 'string' || !/^\d{1,3}$/.test(limRaw) || Number(limRaw) < 1 || Number(limRaw) > 200) throw fail('VALIDATION_MALFORMED', undefined, { field: 'limit' });
      limit = Number(limRaw);
    }
    if (q.cursor !== undefined && typeof q.cursor !== 'string') throw fail('VALIDATION_MALFORMED', undefined, { field: 'cursor' });
    // 빈 커서(cursor=)도 400 — 없음과 구분한다(R1-03)
    let cur = typeof q.cursor === 'string' ? decodeCursor(q.cursor) : null;
    const b = await basisCtx(this.db, me);
    const { area } = await areaFor(this.db, b, areaId, 'model.view', '산출물 기록을 조회');
    const atUs = sql<string>`to_char(${X.at} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
    const out: { row: ExportRow; at: string }[] = [];
    // 열람 거름으로 빠지는 행이 있어 모자라면 더 읽는다
    for (;;) {
      const chunk = (limit + 1) * 2;
      const rows = await this.db.select({ x: X, at: atUs }).from(X)
        .where(and(eq(X.areaId, area.id), cur ? sql`(${X.at}, ${X.id}) < (${cur.at}::timestamptz, ${cur.id}::uuid)` : undefined))
        .orderBy(desc(X.at), desc(X.id)).limit(chunk);
      const seen = await this.visibleDocs(this.db, b, rows.filter((r) => r.x.basisKind === 'review' && r.x.docId).map((r) => r.x.docId!));
      for (const r of rows) {
        if (r.x.basisKind === 'review' && !(r.x.docId && seen.has(r.x.docId))) continue;
        out.push({ row: r.x, at: r.at });
        if (out.length > limit) break;
      }
      if (out.length > limit || rows.length < chunk) break;
      const last = rows[rows.length - 1]!;
      cur = { at: last.at, id: last.x.id };
    }
    const page = out.slice(0, limit);
    const more = out.length > limit;
    return { items: await this.dtos(this.db, b, page.map((p) => p.row)), nextCursor: more && page.length ? encodeCursor(page[page.length - 1]!.at, page[page.length - 1]!.row.id) : null };
  }

  /** 한 행 — 없음 · review 문서를 볼 수 없음 404, 영역 범위 밖 403 FORBIDDEN_SCOPE */
  private async rowFor(db: Q, b: BasisCtx, id: string, pid: 'model.view' | 'out.export', action: string, lock = false) {
    const valid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
    const q = db.select().from(X).where(eq(X.id, valid ? id.toLowerCase() : '00000000-0000-0000-0000-000000000000'));
    const [r] = valid ? (lock ? await q.for('share') : await q) : [];
    if (!r) throw fail('NOT_FOUND');
    const { area, system } = await areaFor(db, b, r.areaId, 'model.view', action);
    if (pid === 'out.export') exportGate(b, area, action);
    if (r.basisKind === 'review' && !(r.docId && (await this.visibleDocs(db, b, [r.docId])).has(r.docId))) throw fail('NOT_FOUND');
    return { row: r, area, system };
  }

  async get(me: Actor, id: string): Promise<ExportDto> {
    const b = await basisCtx(this.db, me);
    const { row } = await this.rowFor(this.db, b, id, 'model.view', '산출물을 조회');
    return (await this.dtos(this.db, b, [row]))[0]!;
  }

  /**
   * 파일 받기(R-14 · §13.7 — 인증된 핸들러로만) — out.export + 열람 재검사 → 끝나지 않음 · 실패 · 파일 없는 행 409 CONFLICT_STATE →
   * review 기준인데 그 문서가 반려 · 회수됐으면 409(완료로 확정본이 됐으면 허용) → 실행자 재검사 → 감사(받을 때마다) → 커밋 뒤 스트리밍.
   */
  async downloadFile(me: Actor, id: string, o: WriteOrigin): Promise<FileReply> {
    const st: { denied?: DeniedAudit } = {};
    try {
      return await this.downloadFileTx(me, id, o, st);
    } catch (e) {
      await this.writeDenied(me, o, st.denied);
      throw e;
    }
  }

  private async downloadFileTx(me: Actor, id: string, o: WriteOrigin, dn: { denied?: DeniedAudit }): Promise<FileReply> {
    const root = filesDir();
    const got = await this.db.transaction(async (tx) => {
      const b = await basisCtx(tx, me);
      const { row, system } = await this.rowFor(tx, b, id, 'out.export', '산출물을 내려받기', true);
      // 개인정보 컬럼 목록은 받을 때도 DA · 기관 담당자 · 감리만(만든 뒤 역할이 바뀐 경우) — 거절은 감사 denied
      if (!canExportKind(me.roles, row.kind)) {
        dn.denied = {
          act: exportAuditAct('download', row.kind, row.basisKind), target: row.fileName, sysCode: row.systemCode, after: null,
          why: `${exportWhy({ system: system.name, ver: row.ver, basis: row.basisKind, docId: null, hash: `sha256:${row.snapshotHash}`, pii: 0, reason: null })} · 거절: 역할 제한`,
        };
        throw fail('FORBIDDEN', { roles: PII_ROLE_NAMES, action: `${exportKindSpec(row.kind).title}을(를) 내려받기` }, { detail: { reason: 'piiRole' } });
      }
      if (row.status !== 'done' || !row.fileKey) throw fail('CONFLICT_STATE', { action: '산출물을 내려받기' }, { detail: { status: row.status } });
      if (row.basisKind === 'review' && row.docId) {
        const [d] = await tx.select({ step: D.step }).from(D).where(eq(D.id, row.docId)).for('share');
        if (!d || d.step === 'rejected' || d.step === 'withdrawn') throw fail('CONFLICT_STATE', { action: '산출물을 내려받기' }, { detail: { reason: 'ended', ...(d ? { step: d.step } : {}) } });
        if (!REVIEW_STEPS.includes(d.step) && d.step !== 'done') throw fail('CONFLICT_STATE', { action: '산출물을 내려받기' });
      }
      const file = keyPath(root, row.fileKey);
      const st = await stat(file).catch(() => null);
      if (!st || !st.isFile()) throw new Error(`산출물 파일이 없습니다: ${row.id}`);
      await recheckActor(tx, me, o, [{ pid: 'out.export', system: row.systemCode }]);
      const [s] = await tx.select({ name: SYS.name }).from(SYS).where(eq(SYS.code, row.systemCode));
      const seen = row.docId ? await this.visibleDocs(tx, b, [row.docId]) : new Set<string>();
      await writeAudit(tx, me, o.ip, {
        act: exportAuditAct('download', row.kind, row.basisKind), target: row.fileName, sysCode: row.systemCode,
        why: exportWhy({
          system: s?.name ?? system.name, lines: row.kind === 'ddl' ? row.lineCount : null, ver: row.ver, basis: row.basisKind,
          docId: row.docId && seen.has(row.docId) ? row.docId : null, hash: `sha256:${row.snapshotHash}`, pii: row.piiCols.length, reason: row.reason,
        }),
      });
      return { file, bytes: st.size, row };
    });
    return {
      body: createReadStream(got.file), contentType: exportContentType(got.row.format ?? exportKindSpec(got.row.kind).formats[0]!),
      disposition: contentDisposition(got.row.fileName), exportId: got.row.id, bytes: got.bytes,
    };
  }

  /**
   * 렌더 입력(D-095 ③ · T-P3-502) — 세션 없이 일회 토큰으로. 순서: 토큰 없음 · 모양 · 서명 · 경로 id · 만료(행 조회 전 — 모두 401) →
   * consumeErdRenderNonce(UPDATE 한 줄 — 첫 사용만 1행) → 0행이면 행을 읽어 없음 404 · running 아님 409 notRunning · 그 밖 409 consumed.
   * 감사 없음(만들기 · 내려받기 감사가 남는다). 토큰 · 비밀 값은 로그 · 응답에 싣지 않는다.
   */
  async renderInput(id: string, rt: unknown, tokenInQuery = false): Promise<ErdRenderInput> {
    // F-1054 — 쿼리에 실린 토큰은 요청 줄(접근 로그)에 드러났다: 쓰지도 소비하지도 않는다(헤더가 함께 와도)
    if (tokenInQuery) throw renderReject('tokenInQuery');
    const v = verifyErdRenderToken(typeof rt === 'string' ? rt : null, id, erdRenderSecret(), Math.floor(Date.now() / 1000));
    if (!v.ok) throw renderReject(v.reason);
    const key = v.claims.exportId.toLowerCase();
    const consumed = await consumeErdRenderNonce(this.pool, key, v.claims.nonce);
    const [row] = await this.db.select().from(X).where(eq(X.id, key));
    if (!row) throw renderReject('notFound');
    if (!consumed) throw renderReject(row.status !== 'running' ? 'notRunning' : 'consumed');
    const [s] = await this.db.select({ name: SYS.name }).from(SYS).where(eq(SYS.code, row.systemCode));
    const [a] = await this.db.select({ name: schema.areas.name }).from(schema.areas).where(eq(schema.areas.id, row.areaId));
    const [snap] = await this.db.select({ body: SNAP.body, hash: SNAP.hash }).from(SNAP).where(eq(SNAP.id, row.snapshotId));
    if (!snap || snap.hash !== row.snapshotHash) throw new Error(`산출물의 스냅샷을 읽을 수 없습니다: ${row.id}`);
    const opts = { ...ERD_RENDER_DEFAULTS, ...((row.options as { erd?: Partial<ErdRenderOptions> }).erd ?? {}) };
    const fmt = (row.format ?? 'pdf') as ErdRenderInput['format'];
    return {
      exportId: row.id, areaId: row.areaId, ver: row.ver, basis: row.basisKind, docId: row.docId, snapshotHash: snapHashLabel(row.snapshotHash),
      entityIds: row.entityIds.length ? [...row.entityIds] : null, format: fmt, options: opts,
      titleBlock: erdTitleBlock({ system: s?.name ?? row.systemCode, area: a?.name ?? '', ver: row.ver, basis: row.basisKind, docId: row.docId }),
      model: erdModelOf(snap.body),
    };
  }
}
