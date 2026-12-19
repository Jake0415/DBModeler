/**
 * 엑셀 일괄 파일(T-P3-103) — 올리기(multipart · 20MB · .xlsx · .xls · .csv) · 묶음 파일 내려받기(원본 · 보정본 · 오류 가이드 · 반영본) · 편집용 내려받기(기준본 + 행 서명).
 *
 * 받기(DictUploadReceiver — 메서드 가드): 전역 가드(세션 · 출처 · @Can) 뒤, 멱등 인터셉터 앞에서 multipart를 흘려 받는다(model-imports UploadReceiver와 같은 방식).
 * - 이 경로만 한도 fileSize = DICT_BATCH_LIMITS.fileBytes(20MB — 앱 전역 multipart 한도 MODEL_DEF_LIMITS 10MiB와 따로, req.parts 호출 한도가 덮는다).
 * - 확장자 · 첫 바이트: .xlsx = zip(PK\x03\x04) · .xls = OLE(D0 CF 11 E0 A1 B1 1A E1) · .csv = 글자(NUL 없음). 아니면 400 VALIDATION_FILE_TYPE.
 * - req.body = domain dictBatchUploadFingerprintBody(서버 해시 + 정규화 칸) — 멱등 지문.
 * 저장 키 = uploads/<yyyy>/<mm>/<sha256>.<확장자>(불변 — 파일 이름은 표시용). 묶음 = 업로드 번호(intake.dict_batch_no_seq) + status reading + outbox intake.read.
 *
 * 행 서명(07 E1 · 102와 맞춘 조정자 결정): _sig = HMAC-SHA256(DICT_ROW_SIG_KEY, dictRowSigBody) 소문자 hex 64자. 키가 없으면 _sig 칸을 비우고 경고 로그 한 번(키 값은 남기지 않는다).
 */
import { createHash, createHmac, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { Injectable, Logger, type CanActivate, type ExecutionContext } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { eq, inArray, sql } from 'drizzle-orm';
import { schema, type DbTx } from '@neodb/db';
import {
  BASELINE_ID_RE, DICT_BATCH_DRAFT_DAYS, DICT_BATCH_FILE_EXTS, DICT_BATCH_HEADER_SPECS, DICT_BATCH_KINDS, DICT_BATCH_KIND_NAME, DICT_BATCH_LIMITS, DICT_BATCH_MODES,
  DICT_BASELINE_OUT_STATUS, baselineId as makeBaselineId, dictBaselineOutNote, dictBaselineScopeRecord, dictBatchGuideRows, type DictBaseline, dictBatchUploadFingerprintBody, dictRowSigBody, isFileSha256, type Actor, type DictBatchKind, type DictBatchMode,
  type DictRowValues,
} from '@neodb/domain';
import { canUser, canUserSeeDoc, dictFixedCells } from '@neodb/rules';
import { baseCtx } from '../auth/guards.js';
import { InjectDb, type Db } from '../common/db.provider.js';
import { AppError, fail } from '../common/errors.js';
import { DOC_COLS, loadHist, toApprovalDoc, type DocRow } from '../approvals/approvals.sql.js';
import { filesDir, keyPath } from '../model-imports/access.js';
import { hiddenCodeSystems } from '../dict/code-groups.js';
import { currentBasis } from './dict-batch-ctx.js';
import { hiddenCodeIds, hiddenRows, shownRows } from './dict-batch-visible.js';
import { badFormat, malformed, parseExport, required, DOWNLOAD_VARIANTS, type DownloadVariant, type ExportInput } from './dict-batch-input.js';
import { nextBatchNo, queueRead } from './dict-batch.service.js';
import { BL, BLI, BT, allRows, auditBatch, baselineDto, batchDto, batchFor, fileItemOf, freshMe, freshWriter, latestBaselineDto, loadDocs, outRows, rowValues, type DictBatchDto, type WriteOrigin } from './dict-batch.sql.js';
import { XLSX_TYPE, attachment, writeXlsx, type XlsxSheet } from './xlsx-write.js';

/* ---------- 받기 ---------- */

export interface ReceivedDictUpload {
  tmpPath: string; sha256: string; bytes: number; fileName: string; ext: 'xlsx' | 'xls' | 'csv';
  fields: { kind?: string; mode?: string; baselineId?: string };
}
type UploadRequest = FastifyRequest & { neodbDictUpload?: ReceivedDictUpload };

export const dictUploadOf = (req: FastifyRequest): ReceivedDictUpload => {
  const u = (req as UploadRequest).neodbDictUpload;
  if (!u) throw required('file');
  return u;
};

/** 받기 한도 — 시험이 줄인다 */
export const dictUploadLimits = { fileBytes: DICT_BATCH_LIMITS.fileBytes };

const PK = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const OLE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
const FIELDS = new Set(['kind', 'mode', 'baselineId']);
const tooLarge = (file: string) => fail('VALIDATION_FILE_TOO_LARGE', { file }, { field: 'file', detail: { maxBytes: dictUploadLimits.fileBytes } });
const badType = (file: string) => fail('VALIDATION_FILE_TYPE', { file }, { field: 'file' });

/** 표시용 파일 이름 — 경로 부분 · 제어 문자를 빼고 255자까지 */
export const displayName = (raw: string): string =>
  ([...path.basename(raw.split(String.fromCharCode(92)).join('/'))].filter((ch) => { const c = ch.charCodeAt(0); return c >= 0x20 && c !== 0x7f; }).join('').trim() || 'upload.xlsx').slice(0, 255);

/** 확장자 · 첫 바이트 판정 — 맞으면 확장자 */
export function sniffType(fileName: string, head: Buffer): 'xlsx' | 'xls' | 'csv' | null {
  const ext = (DICT_BATCH_FILE_EXTS as readonly string[]).find((e) => fileName.toLowerCase().endsWith(e))?.slice(1) as 'xlsx' | 'xls' | 'csv' | undefined;
  if (!ext) return null;
  if (ext === 'xlsx') return head.subarray(0, 4).equals(PK) ? ext : null;
  if (ext === 'xls') return head.subarray(0, 8).equals(OLE) ? ext : null;
  return head.includes(0) ? null : ext;
}

@Injectable()
export class DictUploadReceiver implements CanActivate {
  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<UploadRequest>();
    const reply = ctx.switchToHttp().getResponse<FastifyReply>();
    if (typeof (req as { isMultipart?: () => boolean }).isMultipart !== 'function' || !req.isMultipart()) throw malformed('file');
    const tmpDir = path.join(filesDir(), 'tmp');
    await fs.promises.mkdir(tmpDir, { recursive: true });
    const tmpPath = path.join(tmpDir, randomUUID());
    reply.raw.once('close', () => { fs.promises.rm(tmpPath, { force: true }).catch(() => {}); });
    const fields: ReceivedDictUpload['fields'] = {};
    let got: Omit<ReceivedDictUpload, 'tmpPath' | 'fields'> | null = null;
    let curName = 'upload.xlsx';
    try {
      const limit = dictUploadLimits.fileBytes;
      for await (const part of req.parts({ limits: { fileSize: limit, files: 1, fields: 8, fieldSize: 1024, parts: 10 } })) {
        if (part.type === 'field') {
          if (!FIELDS.has(part.fieldname) || typeof part.value !== 'string') throw malformed(part.fieldname);
          (fields as Record<string, string>)[part.fieldname] = part.value;
          continue;
        }
        if (part.fieldname !== 'file' || got) { part.file.resume(); throw malformed(part.fieldname); }
        const fileName = displayName(part.filename ?? '');
        curName = fileName;
        if (!(DICT_BATCH_FILE_EXTS as readonly string[]).some((e) => fileName.toLowerCase().endsWith(e))) { part.file.resume(); throw badType(fileName); }
        const hash = createHash('sha256');
        let bytes = 0;
        let head = Buffer.alloc(0);
        const tap = new Transform({
          transform(chunk: Buffer, _e, cb) {
            if (head.length < 8) head = Buffer.concat([head, chunk.subarray(0, 8 - head.length)]);
            bytes += chunk.length;
            if (bytes > limit) return cb(tooLarge(fileName));
            hash.update(chunk);
            cb(null, chunk);
          },
        });
        await pipeline(part.file, tap, fs.createWriteStream(tmpPath, { flags: 'wx' }));
        if (part.file.truncated) throw tooLarge(fileName);
        const ext = sniffType(fileName, head);
        if (!ext || bytes === 0) throw badType(fileName);
        got = { sha256: hash.digest('hex'), bytes, fileName, ext };
      }
    } catch (e) {
      await fs.promises.rm(tmpPath, { force: true }).catch(() => {});
      if (e instanceof AppError) throw e;
      const code = (e as { code?: string }).code ?? '';
      if (code === 'FST_REQ_FILE_TOO_LARGE') throw tooLarge(curName);
      if (code.startsWith('FST_')) throw malformed('file');
      throw e;
    }
    if (!got) throw required('file');
    const kind = fields.kind;
    if (!kind) throw required('kind');
    if (!(DICT_BATCH_KINDS as readonly string[]).includes(kind)) throw badFormat('kind');
    if (fields.mode !== undefined && !(DICT_BATCH_MODES as readonly string[]).includes(fields.mode)) throw badFormat('mode');
    if (fields.baselineId && !BASELINE_ID_RE.test(fields.baselineId.trim())) throw badFormat('baselineId');
    req.neodbDictUpload = { tmpPath, ...got, fields };
    (req as { body: unknown }).body = dictBatchUploadFingerprintBody({ fileSha256: got.sha256, kind: kind as DictBatchKind, mode: (fields.mode as DictBatchMode | undefined) ?? null, baselineId: fields.baselineId ?? null });
    return true;
  }
}

/** 저장 키 — uploads/<yyyy>/<mm>/<sha256>.<확장자>(UTC 연월 — domain uploadFileKey와 같은 규칙, 확장자만 다르다) */
export function dictUploadKey(sha256: string, ext: string, at: Date): string {
  if (!isFileSha256(sha256)) throw new Error('파일 해시는 소문자 16진수 64자입니다');
  return `uploads/${at.getUTCFullYear()}/${String(at.getUTCMonth() + 1).padStart(2, '0')}/${sha256}.${ext}`;
}

/* ---------- 행 서명 ---------- */

let warnedNoKey = false;
const log = new Logger('DictBatch');
/** 행 서명(HMAC-SHA256 hex) — 키(DICT_ROW_SIG_KEY)가 없으면 빈 값(경고 한 번, 키 값은 로그에 남기지 않는다) */
export function rowSig(r: { baselineId: string; itemId: string; ver: number }, env: NodeJS.ProcessEnv = process.env): string {
  const key = env.DICT_ROW_SIG_KEY;
  if (!key) {
    if (!warnedNoKey) { warnedNoKey = true; log.warn('DICT_ROW_SIG_KEY가 없어 편집용 파일의 행 서명(_sig)을 비웁니다 — 올릴 때 이름+약어로 짝짓습니다'); }
    return '';
  }
  return createHmac('sha256', Buffer.from(key, 'utf8')).update(dictRowSigBody(r)).digest('hex');
}

/* ---------- 시트 모양 ---------- */

/** 종류별 보이는 열(머리글 명세 순서 — 계산 칸 포함) + 숨김 열 */
const VISIBLE: Record<DictBatchKind, ReadonlyArray<keyof DictRowValues>> = {
  term: ['name', 'abbr', 'dom', 'desc'], word: ['name', 'abbr', 'eng', 'desc'], domain: ['dg', 'type', 'len', 'scale', 'desc', 'name'], code: ['grp', 'v', 'nm', 'ord'],
};
const HIDDEN = ['_id', '_ver', '_bl', '_sig'] as const;
const label = (kind: DictBatchKind, k: string): string => (DICT_BATCH_HEADER_SPECS[kind].labels as Record<string, string>)[k] ?? k;

/** domId = 용어의 도메인 ID(같은 행 조회 값 — 기준본 도메인 이름 맵, D-101) */
export interface EditRow { values: DictRowValues; id: string | null; ver: number | null; pending?: string; domId?: string | null }
/** 편집용 시트 — 보이는 열 + ‘진행 중 신청’ + 숨김 열(_id · _ver · _bl · _sig) */
export function editSheet(kind: DictBatchKind, rows: readonly EditRow[], bl: string | null, name = DICT_BATCH_KIND_NAME[kind]): XlsxSheet {
  const vis = VISIBLE[kind];
  const head = [...vis.map((k) => label(kind, k)), '진행 중 신청', ...HIDDEN.map((k) => label(kind, k))];
  const body = rows.map((r) => [
    ...vis.map((k) => r.values[k] ?? ''), r.pending ?? '',
    r.id ?? '', r.ver ?? '', r.id && bl ? bl : '', r.id && r.ver != null && bl ? rowSig({ baselineId: bl, itemId: r.id, ver: r.ver }) : '',
  ]);
  return { name, rows: [head, ...body], hidden: HIDDEN.map((_, i) => vis.length + 1 + i) };
}

const guideSheet = (kind: DictBatchKind, rows: ReadonlyArray<{ r: number | null; st: string; rule: string | null; bad: string | null; why: string }>): XlsxSheet => ({
  name: '오류 · 수정 가이드',
  rows: [['원본 행', '오류 칸', '규칙', '규칙 이름', '내용', '고치는 법'], ...dictBatchGuideRows(kind, rows as never).map((g) => [g.row ?? '', g.col, g.rule, g.label, g.why, g.guide])],
});

const kst = (at: Date) => {
  const k = new Date(at.getTime() + 9 * 3600 * 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${k.getUTCFullYear()}${p(k.getUTCMonth() + 1)}${p(k.getUTCDate())}-${p(k.getUTCHours())}${p(k.getUTCMinutes())}`;
};
const stem = (f: string) => f.replace(/\.(xlsx|xls|csv)$/i, '');

export interface FileOut { body: Buffer | fs.ReadStream; contentType: string; disposition: string; bytes: number | null; baselineId?: string }

@Injectable()
export class DictBatchFilesService {
  constructor(@InjectDb() private readonly db: Db) {}

  /** 멱등 키 차지 · 재생 전 범위 검사 — 권한을 지금 DB의 계정으로(올리기 dict.view · 신청 · 다시 검증 dict.request) */
  async assertScope(actor: Actor, pids: ReadonlyArray<'dict.view' | 'dict.request'> = ['dict.view']): Promise<void> {
    await freshMe(this.db, actor, pids);
  }

  /** done = 업무 트랜잭션 안에서 부를 마무리(멱등 키 끝남 기록 — F-1545). 묶음 · 감사 · outbox와 같은 커밋 */
  async upload(actor: Actor, up: ReceivedDictUpload, origin: WriteOrigin, now = new Date(), done?: (tx: DbTx, dto: DictBatchDto) => Promise<void>): Promise<DictBatchDto> {
    const kind = up.fields.kind as DictBatchKind;
    const mode = (up.fields.mode as DictBatchMode | undefined) ?? 'roundtrip';
    const bl = up.fields.baselineId?.trim() || null;
    const key = dictUploadKey(up.sha256, up.ext, now);
    const final = keyPath(filesDir(), key);
    return this.db.transaction(async (tx) => {
      const { me } = await freshWriter(tx, actor, origin, ['dict.view']);
      if (bl) {
        const [b] = await tx.select({ id: BL.id, kind: BL.kind, by: BL.by }).from(BL).where(eq(BL.id, bl));
        // 남의 기준본은 없는 기준본과 같다 — 묶음 보기와 같은 판정(내려받은 사람 · excel.viewall, TP3052-02). 워커도 같은 판정으로 다시 본다
        if (!b || (b.by !== me.id && !canUser(baseCtx(), me, 'excel.viewall'))) throw fail('NOT_FOUND');
        if (b.kind !== kind) throw badFormat('baselineId', `기준본 종류(${DICT_BATCH_KIND_NAME[b.kind]})와 올린 종류(${DICT_BATCH_KIND_NAME[kind]})가 다릅니다`);
      }
      const basis = await currentBasis(tx);
      const id = randomUUID();
      const no = await nextBatchNo(tx, now);
      const [row] = await tx.insert(BT).values({
        id, no, kind, mode, status: 'reading', by: me.id, fileName: up.fileName, fileKey: key, fileSha256: up.sha256, fileBytes: up.bytes, fileType: up.ext,
        // CSV 글자(utf8 · utf8bom · cp949)는 worker가 판별해 고친다 — 형식 제약상 CSV는 처음에 utf8
        encoding: up.ext === 'csv' ? 'utf8' : null, baselineId: bl, checkVer: basis.checkVer, dictRev: basis.dictRev, lastStep: 4,
        expiresAt: new Date(now.getTime() + DICT_BATCH_DRAFT_DAYS * 86_400_000), createdAt: now, updatedAt: now,
      }).returning();
      await auditBatch(tx, me, origin, {
        act: '엑셀 일괄 올리기', target: `${no}(${up.fileName})`, why: `${DICT_BATCH_KIND_NAME[kind]} · ${up.bytes}바이트 · sha256 ${up.sha256.slice(0, 12)}`,
        after: { no, kind, mode, baselineId: bl, fileName: up.fileName, fileSha256: up.sha256, fileBytes: up.bytes },
      });
      await queueRead(tx, id, 1);
      await fs.promises.mkdir(path.dirname(final), { recursive: true });
      if (!fs.existsSync(final)) await fs.promises.rename(up.tmpPath, final).catch(async () => { await fs.promises.copyFile(up.tmpPath, final); });
      const dto = await batchDto(tx, row!);
      await done?.(tx, dto);
      return dto;
    });
  }

  /* ---------- 묶음 파일 ---------- */

  async download(actor: Actor, id: string, variantRaw: string): Promise<FileOut> {
    if (!(DOWNLOAD_VARIANTS as readonly string[]).includes(variantRaw)) throw malformed('variant');
    const variant = variantRaw as DownloadVariant;
    const { me, rctx } = await freshMe(this.db, actor, ['dict.view']);
    const b = await batchFor(this.db, me, id, 'view');
    if (variant === 'original') {
      const p = keyPath(filesDir(), b.fileKey);
      const st = await fs.promises.stat(p).catch(() => null);
      if (!st) throw fail('NOT_FOUND');
      const type = b.fileType === 'csv' ? 'text/csv; charset=utf-8' : b.fileType === 'xls' ? 'application/vnd.ms-excel' : XLSX_TYPE;
      return { body: fs.createReadStream(p), contentType: type, disposition: attachment(b.fileName), bytes: st.size };
    }
    if (b.status === 'reading') throw fail('CONFLICT_STATE', { action: '처리' }, { detail: { status: b.status } });
    const rows = shownRows(await hiddenRows(this.db, rctx, me, b), await allRows(this.db, b.id));
    if (variant === 'guide') {
      const body = writeXlsx([guideSheet(b.kind, rows)]);
      return { body, contentType: XLSX_TYPE, disposition: attachment(`${stem(b.fileName)}_오류가이드.xlsx`), bytes: body.length };
    }
    if (variant === 'fixed') {
      // 보정본 — 고친 값 + 변경점 시트(파일 값 → 보정 값), 숨김 열은 파일 값 그대로(기준본 · 버전 — 07 E4)
      // 기준본 범위 밖 행(st 'out' — applyScope, BH-excel-import-052)은 비교 · 신청에서 뺐지만 보정본에는 파일 값 그대로 남기고 상태를 적는다
      const out = await outRows(this.db, b.id);
      const live = [...rows.filter((r) => r.r !== null), ...out].sort((x, y) => x.n - y.n);
      // 숨김 열 = 파일의 항목 ID · 버전(F-1211 — 코드 칸을 바꿔 판정이 ID를 바꿔도 처음 파일 값)
      // 파일 값도 범위 검사(TP6205-01 · D-118 §T-P3-055) — 판정이 바꾼 지금 항목이 보여도 원래 항목이 못 보는 전용 코드면 ID · 버전을 비운다
      const items = live.map((r) => fileItemOf(r));
      const hideSys = b.kind === 'code' ? await hiddenCodeSystems(this.db, rctx, me) : [];
      const cut = await hiddenCodeIds(this.db, hideSys, items.map((x) => x.id));
      const sheet = editSheet(b.kind, live.map((r, i) => ({ values: rowValues(r), ...(cut.has(items[i]!.id ?? '') ? { id: null, ver: null } : items[i]!) })), b.baselineId);
      const outSheet: XlsxSheet[] = out.length
        ? [{ name: '기준본 범위 밖', rows: [[dictBaselineOutNote(b.baselineId ?? '', (await baselineDto(this.db, b.baselineId))?.scopeLabel ?? '', out.length)], ['원본 행', '상태'], ...out.map((r) => [r.r ?? '', DICT_BASELINE_OUT_STATUS])] }]
        : [];
      const changes: XlsxSheet = {
        name: '변경점',
        rows: [['원본 행', '칸', '파일 값', '보정 값'], ...live.flatMap((r) => Object.entries(dictFixedCells(r.fixed as Record<string, string> | null) ?? {}).map(([k, v]) => [r.r ?? '', label(b.kind, k), v, (rowValues(r) as Record<string, string>)[k] ?? '']))],
      };
      const body = writeXlsx([sheet, changes, ...outSheet]);
      return { body, contentType: XLSX_TYPE, disposition: attachment(`${stem(b.fileName)}_보정본.xlsx`), bytes: body.length };
    }
    // applied — 반영본: 연결 문서가 완료일 때만, 반영된 항목의 지금 ID · 버전으로 새 기준본(왕복 다음 차례)
    const docs = (await loadDocs(this.db, [b.id])).get(b.id) ?? [];
    if (docs[docs.length - 1]?.step !== 'done') throw fail('CONFLICT_STATE', { action: '처리' }, { detail: { status: b.status } });
    // 완료 문서에서 반영된 항목만(TP3103-08 — 항목 ID 기준: 일부 반려된 항목 · 같은 이름의 다른 항목은 넣지 않는다). 신규는 반영 뒤 after.id(doc_items_ref_ck).
    //    미사용(retire)은 사용 중지라 사용 중 목록에 나오지 않는다
    const ids = await appliedItemIds(this.db, docs[docs.length - 1]!.id);
    const out = await this.exportFile(me, { kind: b.kind, scope: 'filter', q: null, filters: { ids } }, { ids, title: `${stem(b.fileName)}_반영본` });
    return out;
  }

  /* ---------- 올리기 전 기준본(GET /dict-baselines/latest — T-P4-002 · F-1272, BH-excel-import-003) ---------- */

  /** 내가 내려받은 이 종류의 가장 최근 기준본 — 없으면 null(204). 다른 사람의 기준본은 보지 않는다. 읽기만(감사 없음) */
  async latestBaseline(actor: Actor, kindRaw: unknown): Promise<DictBaseline | null> {
    if (typeof kindRaw !== 'string' || !(DICT_BATCH_KINDS as readonly string[]).includes(kindRaw)) {
      throw new AppError(400, 'VALIDATION_FORMAT', '기준본을 불러오지 않았습니다. 종류는 word · domain · term · code 중 하나입니다. 종류를 고른 뒤 다시 시도하세요', 'kind');
    }
    const { me } = await freshMe(this.db, actor, ['dict.view']);
    return latestBaselineDto(this.db, me.id, kindRaw as DictBatchKind);
  }

  /* ---------- 편집용 내려받기(POST /dict-exports) ---------- */

  async createExport(actor: Actor, raw: unknown, origin: WriteOrigin): Promise<FileOut> {
    const input = parseExport(raw);
    const { me } = await freshMe(this.db, actor, ['dict.view']);
    return this.exportFile(me, input, { origin });
  }

  private async exportFile(me: Actor, input: ExportInput, o: { ids?: readonly string[]; title?: string; origin?: WriteOrigin }): Promise<FileOut> {
    const now = new Date();
    const items = input.scope === 'blank' ? [] : await loadOrgItems(this.db, me, input.kind, input.q, o.ids);
    const kindName = DICT_BATCH_KIND_NAME[input.kind];
    const file = o.title ? `${o.title}.xlsx` : `KDA표준사전_${kindName}_${kst(now)}${input.scope === 'blank' ? '_빈양식' : '_기준'}.xlsx`;
    let bl: string | null = null;
    if (input.scope !== 'blank') {
      bl = await this.db.transaction(async (tx) => {
        const basis = await currentBasis(tx);
        // 용어: 파일에 쓰는 바로 그 행 값으로 { 도메인 ID: 도메인 칸 } — 다시 조회하지 않는다(TP3103-R3-01 · D-101). 병합 기준값은 이 값만 쓴다
        const domNames = input.kind === 'term' ? Object.fromEntries(items.filter((r) => r.domId).map((r) => [r.domId!, r.values.dom ?? ''])) : null;
        // 기준본 항목 = 항목 ID · 버전(코드값 파일은 코드 단위 — 같은 코드의 값 행은 한 번). 기준본 행은 앱 계정이 고칠 수 없다(0023 — INSERT만) → 건수를 먼저 센다
        const uniq = new Map(items.filter((r) => r.id && r.ver != null).map((r) => [r.id!, r.ver!]));
        const list = [...uniq.entries()];
        const id = await insertBaseline(tx, now, { kind: input.kind, scope: { ...dictBaselineScopeRecord({ scope: input.scope, q: input.q, filters: input.filters }, o.ids ?? null), ...basis, ...(domNames ? { domNames } : {}) }, by: me.id, itemsN: list.length, fileName: file });
        for (let i = 0; i < list.length; i += 1000) await tx.insert(BLI).values(list.slice(i, i + 1000).map(([itemId, ver]) => ({ baselineId: id, itemId, ver })));
        if (o.origin) await auditBatch(tx, me, o.origin, { act: '사전 편집용 내려받기', target: `${kindName} ${list.length}건(${id})`, why: input.scope, after: { baselineId: id, scope: input.scope, q: input.q } });
        return id;
      });
    }
    const guide: XlsxSheet = {
      name: '안내',
      rows: [
        ['편집용 파일 — 표준 사전 엑셀 왕복(07 E1)'],
        ['종류', kindName], ['기준본', bl ?? '(빈 양식 — 기준본 없음)'], ['내려받은 시각', now.toISOString()],
        ['숨김 열(항목 ID · 버전 · 기준본 · 행 서명)은 지우거나 고치지 마세요 — 지워도 이름+약어로 다시 짝짓습니다'],
        ['계산 칸(용어 영문약어명 · 도메인명)은 고쳐도 반영되지 않습니다'],
      ],
    };
    const body = writeXlsx([guide, editSheet(input.kind, items, bl)]);
    return { body, contentType: XLSX_TYPE, disposition: attachment(file), bytes: body.length, ...(bl ? { baselineId: bl } : {}) };
  }
}

/** 기준본 행 — 같은 분에 둘 이상이면 꼬리(domain baselineId) */
async function insertBaseline(tx: DbTx, at: Date, v: { kind: DictBatchKind; scope: Record<string, unknown>; by: string; itemsN: number; fileName: string }): Promise<string> {
  for (let i = 0; i < 5; i++) {
    const id = makeBaselineId(at, i === 0 ? undefined : randomUUID().replace(/-/g, '').slice(0, 6));
    const r = await tx.insert(BL).values({ id, ...v, at }).onConflictDoNothing().returning({ id: BL.id });
    if (r.length) return id;
  }
  throw new Error('기준본 ID를 만들지 못했습니다');
}

/** 기관 사전 항목(사용 중) — 편집용 시트 행. 진행 중 신청은 볼 수 있는 문서면 번호, 아니면 ‘진행 중’ */
async function loadOrgItems(db: Db, me: Actor, kind: DictBatchKind, q: string | null, only?: readonly string[]): Promise<EditRow[]> {
  const like = q ? `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
  const nameCond = (col: string) => sql.join([
    like ? sql`(${sql.raw(col)} ilike ${like} or t.abbr ilike ${like})` : sql`true`,
    only ? sql`t.id = any(${sql.param([...only])}::text[])` : sql`true`,
  ], sql` and `);
  type R = { id: string; ver: number; name: string; abbr: string; eng?: string; description?: string; dom?: string | null; did?: string | null; dg?: string | null; data_type?: string; length?: number | null; scale?: number | null; v?: string; nm?: string; ord?: number };
  // 코드는 남의 시스템 전용을 뺀다(T-P3-902 · R-28 — 사전 목록 · 상세와 같은 기준)
  const hide = kind === 'code' ? await hiddenCodeSystems(db, (await freshMe(db, me, ['dict.view'])).rctx, me) : [];
  const base = sql`t.src = 'org' and t.status = 'active' and not (t.scope = 'system' and t.target_system = any(${sql.param(hide)}::text[]))`;
  // 도메인그룹 칸 = 연결된 분류 이름 우선, 그룹만 연결이면 그룹 이름 — 다시 올리면 이 칸으로 도메인명을 계산하므로 반영본 그대로가 동일(07 §E4 · TP6G7C1-02)
  const qq = kind === 'word' ? sql`select t.id, t.ver, t.name, t.abbr, t.eng, t.description from dict.words t where ${base} and ${nameCond('t.name')} order by t.name, t.id`
    : kind === 'domain' ? sql`select t.id, t.ver, t.name, t.abbr, t.description, coalesce(c.name, g.name) as dg, t.data_type, t.length, t.scale from dict.domains t left join dict.domain_classes c on c.id = t.class_id left join dict.domain_groups g on g.id = t.group_id where ${base} and ${nameCond('t.name')} order by t.name, t.id`
      : kind === 'term' ? sql`select t.id, t.ver, t.name, t.abbr, t.description, m.name as dom, t.domain_id as did from dict.terms t left join dict.domains m on m.id = t.domain_id where ${base} and ${nameCond('t.name')} order by t.name, t.id`
        : sql`select t.id, t.ver, t.name, t.abbr, v.value as v, v.meaning as nm, v.sort as ord from dict.codes t join dict.code_values v on v.code_id = t.id where ${base} and ${nameCond('t.name')} order by t.name, v.sort, v.value`;
  const rs = (await db.execute(qq)) as unknown as { rows: R[] };
  const s = (x: unknown) => (x === null || x === undefined ? '' : String(x));
  const rows = rs.rows.map((r): EditRow => ({
    id: r.id, ver: Number(r.ver), ...(kind === 'term' ? { domId: r.did ?? null } : {}),
    values: kind === 'word' ? { name: r.name, abbr: r.abbr, eng: s(r.eng), desc: s(r.description) }
      : kind === 'domain' ? { name: r.name, dg: s(r.dg), type: s(r.data_type), len: s(r.length), scale: s(r.scale), desc: s(r.description) }
        : kind === 'term' ? { name: r.name, abbr: r.abbr, dom: s(r.dom), desc: s(r.description) }
          : { grp: r.name, v: s(r.v), nm: s(r.nm), ord: s(r.ord) },
  }));
  // 진행 중 신청(같은 항목의 수정 예약) — 승인된 값 + 신청번호 열(07 E1)
  const ids = [...new Set(rows.map((r) => r.id!))];
  if (ids.length) {
    const rv = (await db.execute(sql`select item_id, doc_id from dict.item_reservations where res = 'edit' and kind = ${kind} and item_id = any(${sql.param([...ids])}::text[])`)) as unknown as { rows: Array<{ item_id: string; doc_id: string }> };
    if (rv.rows.length) {
      const docIds = [...new Set(rv.rows.map((r) => r.doc_id))];
      const D = schema.documents;
      const docs = (await db.select(DOC_COLS).from(D).where(inArray(D.id, docIds))) as DocRow[];
      const hist = await loadHist(db, docIds);
      const { rctx } = await freshMe(db, me, ['dict.view']);
      const seen = new Map(docs.map((d) => [d.id, canUserSeeDoc(rctx, me, toApprovalDoc(d, hist.get(d.id) ?? []))]));
      const by = new Map(rv.rows.map((r) => [r.item_id, seen.get(r.doc_id) ? r.doc_id : '진행 중']));
      for (const r of rows) { const p = by.get(r.id!); if (p) r.pending = p; }
    }
  }
  return rows;
}


/** 완료 문서의 반영 항목 ID(TP3103-08) — status applied, 사용 중지(retire) 제외. 신규는 반영 뒤 after.id */
async function appliedItemIds(db: Db, docId: string): Promise<string[]> {
  const r = (await db.execute(sql`select distinct coalesce(i.item_id, i.after->>'id') as id from appr.doc_items i
    where i.doc_id = ${docId} and i.status = 'applied' and i.op <> 'retire' and coalesce(i.item_id, i.after->>'id') is not null`)) as unknown as { rows: Array<{ id: string }> };
  return r.rows.map((x) => x.id);
}
