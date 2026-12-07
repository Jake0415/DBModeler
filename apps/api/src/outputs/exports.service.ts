import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { Injectable } from '@nestjs/common';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { schema, type DbTx } from '@neodb/db';
import { DDL_BASIS_KINDS, DDL_RENDERER_VER, EXPORT_QUEUE_CHANNEL, type Actor } from '@neodb/domain';
import { InjectDb, type Db } from '../common/db.provider.js';
import { fail } from '../common/errors.js';
import { filesDir, keyPath, recheckActor } from '../model-imports/access.js';
import { DOC_COLS, loadHist, toApprovalDoc, type DocRow } from '../approvals/approvals.sql.js';
import { canUserSeeDoc } from '@neodb/rules';
import { REVIEW_STEPS, areaFor, basisCtx, resolveBasis, type BasisCtx, type BasisQuery } from './basis.js';
import { systemTypeMap } from '../model-imports/plan-context.js';
import { appliedTypeRulesVer, badFormat, checkDownloadable, exportGate, malformed, type FileReply, type WriteOrigin } from './outputs.service.js';
import {
  contentDisposition, exportAct, exportWhy, insertExport, personalDomains, piiColumns, scopedEntities, tableDefFileName, toExport, userNames, writeAudit, type ExportDto, type ExportRow,
} from './outputs.sql.js';

type Q = Db | DbTx;
const X = schema.outputExports, D = schema.documents, SYS = schema.systems;
export const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export interface CreateInput { basis: BasisQuery; reason: string | null }

/** 만들기 본문(ExportCreate) — kind table_def만 */
export function parseCreate(v: unknown): CreateInput {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw malformed();
  const o = v as Record<string, unknown>;
  for (const k of Object.keys(o)) if (!['kind', 'basis', 'ver', 'snap', 'reason'].includes(k)) throw malformed(k);
  if (o.kind === undefined || o.kind === null) throw malformed('kind');
  if (o.kind !== 'table_def') throw badFormat('kind');
  if (o.basis !== undefined && (typeof o.basis !== 'string' || !(DDL_BASIS_KINDS as readonly string[]).includes(o.basis))) throw badFormat('basis');
  if (o.ver !== undefined && (typeof o.ver !== 'number' || !Number.isInteger(o.ver) || o.ver < 1)) throw badFormat('ver');
  if (o.snap !== undefined && o.snap !== null && (typeof o.snap !== 'string' || o.snap.length > 64)) throw badFormat('snap');
  if (o.reason !== undefined && o.reason !== null && (typeof o.reason !== 'string' || o.reason.length > 500)) throw badFormat('reason');
  const reason = typeof o.reason === 'string' && o.reason.trim() ? o.reason.trim() : null;
  return {
    basis: { ...(o.basis ? { basis: o.basis as BasisQuery['basis'] } : {}), ...(o.ver !== undefined ? { ver: o.ver as number } : {}), ...(o.snap ? { snap: o.snap as string } : {}) },
    reason,
  };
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
  constructor(@InjectDb() private readonly db: Db) {}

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

  /**
   * 테이블 정의서 만들기(OUT-R04) — 한 트랜잭션: 범위 · out.export → 기준(work · ended 409) → 개인정보 사유(400 reason) → 실행자 재검사 →
   * outputs.exports 행(queued — 작업 줄) → pg_notify(EXPORT_QUEUE_CHANNEL, id)(커밋될 때 전달). worker가 만든다.
   */
  async create(me: Actor, areaId: string, body: unknown, o: WriteOrigin): Promise<ExportDto> {
    const input = parseCreate(body);
    return this.db.transaction(async (tx) => {
      const b = await basisCtx(tx, me);
      const { area, system } = await areaFor(tx, b, areaId, 'model.view', '산출물을 만들기');
      exportGate(b, area, '산출물을 만들기');
      const basis = await resolveBasis(tx, b, area, system, input.basis, true);
      checkDownloadable(basis, '산출물을 만들기');
      const pii = piiColumns(scopedEntities(basis.model, 'area', []), await personalDomains(tx));
      if (pii.length && !input.reason) throw fail('VALIDATION_REQUIRED_INPUT', { label: '사유' }, { field: 'reason', detail: { piiCount: pii.length } });
      await recheckActor(tx, me, o, [{ pid: 'out.export', system: system.code }]);
      // TP2702-06 — worker가 만들 때 쓰는 판 = 지금 시스템 타입 매핑 판(사본 판으로 다시 계산할 수 없다). worker는 그사이 판이 바뀌면 failed
      const tm = await systemTypeMap(tx, system.code, system.dbms);
      const row = await insertExport(tx, {
        kind: 'table_def', system, areaId: area.id, basis: { ...basis, typeRulesVer: appliedTypeRulesVer(tm.rev) }, preset: null, options: { scope: 'area' },
        fileName: tableDefFileName({ area: area.name, ver: basis.ver, basis: basis.kind }), fileSha256: null, bytes: null, lineCount: null,
        piiCols: pii, reason: input.reason, by: me.id, status: 'queued', rendererVer: DDL_RENDERER_VER,
      });
      await tx.execute(sql`select pg_notify(${EXPORT_QUEUE_CHANNEL}, ${row.id})`);
      return (await this.dtos(tx, b, [row]))[0]!;
    });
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
    const root = filesDir();
    const got = await this.db.transaction(async (tx) => {
      const b = await basisCtx(tx, me);
      const { row, system } = await this.rowFor(tx, b, id, 'out.export', '산출물을 내려받기', true);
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
        act: exportAct(row.kind, row.basisKind), target: row.fileName, sysCode: row.systemCode,
        why: exportWhy({
          system: s?.name ?? system.name, lines: row.kind === 'ddl' ? row.lineCount : null, ver: row.ver, basis: row.basisKind,
          docId: row.docId && seen.has(row.docId) ? row.docId : null, hash: `sha256:${row.snapshotHash}`, pii: row.piiCols.length, reason: row.reason,
        }),
      });
      return { file, bytes: st.size, row };
    });
    return {
      body: createReadStream(got.file), contentType: got.row.kind === 'ddl' ? 'application/sql; charset=utf-8' : XLSX_TYPE,
      disposition: contentDisposition(got.row.fileName), exportId: got.row.id, bytes: got.bytes,
    };
  }
}
