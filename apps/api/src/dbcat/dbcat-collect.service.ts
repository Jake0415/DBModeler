/**
 * dbcat 수집 · 판 · 조회(T-P5-203) — 파일 올리기 → 미리보기(CSV는 바로, 엑셀은 worker) → 판 저장(불변) · 수집 이력 · 판 비교 · 테이블/컬럼 조회.
 * 계약 dbcat.openapi.json(dbcatCreatePreview · GetPreview · DiscardPreview · SaveSnapshot · ListSnapshots · DiffSnapshots · ListTables · GetTable).
 * - 미리보기는 만든 원천 지문(domain dbcatFingerprint — 원천 id · 스키마)에 묶인다(R-04). 저장 때 지금 원천 · 요청 지문과 모두 같아야 한다.
 * - 판 저장 = 원천 행을 잠그고 seq + 1, 판 · 판 행 · 감사를 한 트랜잭션에(감사 실패 → 되돌림). 판 · 판 행은 DB가 바꾸기 · 지우기를 막는다(0041).
 * - 미리보기 결과 = domain dbcatParse(CSV · 엑셀 같은 막음/경고) + 정수 칸 검사(F-1555). 이전 판 대비 변경(dbcatDiff)은 결과가 나온 뒤 한 번 계산해 둔다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { Injectable } from '@nestjs/common';
import { and, desc, eq, isNotNull, lt, sql } from 'drizzle-orm';
import {
  DBCAT_FMT, dbcatCsvRows, dbcatDecode, dbcatDiff, dbcatKindOf, dbcatFingerprint, dbcatParse, dbcatSnapshotFmt, dbcatSnapshotId, dbcatTypeText, dbcatWarnText,
  type Actor, type DbcatCounts, type DbcatCsvRow, type DbcatData, type DbcatDbms, type DbcatDiff, type DbcatInputFile, type DbcatKind, type DbcatWarn,
} from '@neodb/domain';
import { canUser, dbcatDdlParse } from '@neodb/rules';
import { InjectDb, type Db } from '../common/db.provider.js';
import { fail } from '../common/errors.js';
import { putOutbox } from '../common/outbox.js';
import { audit, filesDir, keyPath } from '../model-imports/access.js';
import { loadActorRow, rulesCtx } from '../model-imports/plan-context.js';
import {
  PRV, SC, SK, SNAP, SRC, ST, SYS, U, UUID_RE, assertArchiveReader, assertArchived, gateSystem, gateView, lastSnapshotId, loadSource, notFound, snapshotOwner, sourceDto, srcTarget, statusOf, writeRecheck,
  type Q, type SourceDto, type SourceRow, type WriteOrigin,
} from './dbcat-access.js';
import { columnOf, consOf, dbcatNumBlocks, insertSnapData, loadSnapData, tableOf } from './dbcat-data.js';
import { dbcatUploadLimits, uploadMethodOf, type DbcatReceivedFile, type DbcatUpload } from './dbcat-upload.js';
import { PREVIEW_DISCARDED, dbcatFileKey, dropPreviewFiles, lockFileKeys, readCsvBounded } from './dbcat-files.js';

/** 미리보기 보관 시간(계약 — 1시간 뒤 사라짐) */
export const PREVIEW_TTL_MS = 60 * 60 * 1000;

export interface FileMetaDto { name: string; size: number; sha256: string }
/** 읽은 방식 — file = CSV · 엑셀(domain dbcatParse), ddl = .sql · .ddl(@neodb/rules dbcatDdlParse, C3 §2) */
export type PreviewMethod = 'file' | 'ddl';
type Kinds = Partial<Record<DbcatKind | 'ddl', string>>;
export interface PreviewResult {
  ok: boolean; blocks: string[]; warns: DbcatWarn[]; counts: DbcatCounts; kinds: Kinds;
  prevSnapshotId?: string | null; diff?: DbcatDiff | null;
  /** 없으면 file(C1 때 저장한 미리보기 · worker 엑셀 결과) */
  method?: PreviewMethod;
}
export interface PreviewDto {
  id: string; sourceId: string; status: 'reading' | 'ready' | 'failed'; fingerprint: string; files: FileMetaDto[];
  ok: boolean | null; blocks: string[]; warns: DbcatWarn[]; counts: DbcatCounts | null; kinds: Kinds;
  prevSnapshotId: string | null; diff: DbcatDiff | null; createdAt: string; createdBy: string; expiresAt: string; method: PreviewMethod;
}
export interface SnapshotDto {
  id: string; sourceId: string; seq: number; method: 'file' | 'ddl' | 'conn'; fmt: 'v1' | 'ddl'; files: FileMetaDto[]; counts: DbcatCounts; warns: string[];
  collectedAt: string; collectedBy: string | null; collectedByName: string | null;
}
export interface ArchivedSourceDto {
  id: string; systemCode: string; sysName: string; archivedAt: string; env: SourceDto['env']; dbms: SourceDto['dbms']; schemas: string[]; snapCount: number; lastSnap: SourceDto['lastSnap'];
}
type PreviewRow = typeof PRV.$inferSelect;
type StoredFile = FileMetaDto & { key: string };

const malformed = (field: string) => fail('VALIDATION_MALFORMED', undefined, { field });

/**
 * 읽은 파일 → 미리보기 결과(CSV · 엑셀 공용 — worker도 같은 순서: 행 상한 → domain dbcatParse → 정수 칸 검사).
 * rows 상한(dbcatUploadLimits.rows — 시험이 줄인다)은 파일마다 원본 데이터 행 수로 본다(R-08). 넘으면 그 파일은 읽지 못한 것으로 막는다.
 */
export function judgeFiles(files: ReadonlyArray<{ name: string; size: number; rows?: DbcatCsvRow[]; text?: string; err?: string; over?: number }>, src: { id: string; dbms: DbcatDbms; schemas: readonly string[] }, rowsMax = dbcatUploadLimits.rows): { result: PreviewResult; data: DbcatData } {
  const over: string[] = [];
  const overKinds = new Set<string>();
  const input: DbcatInputFile[] = [];
  for (const f of files) {
    if (f.err) { input.push({ name: f.name, size: f.size, err: f.err }); continue; }
    let rows = f.rows ?? null;
    if (!rows && f.text !== undefined) { const r = dbcatCsvRows(f.text); rows = r.err ? null : r.rows; }
    if (!rows) { input.push({ name: f.name, size: f.size, text: f.text ?? '' }); continue; }
    const n = f.over ?? rows.slice(1).filter((r) => !(r.v.length === 1 && !r.q && (r.v[0] ?? '').trim() === '')).length;
    if (n > rowsMax) {
      // 상한 넘음(R-08) — domain과 같은 글 모양(파일(종류): …). 종류를 알면 그 종류 ‘파일이 없습니다’ 막음은 빼 둔다(같은 원인 두 번)
      const kind = dbcatKindOf((rows[0]?.v ?? []).map((x) => String(x ?? '').trim().toUpperCase())).kind;
      if (kind) { overKinds.add(DBCAT_FMT[kind].n); over.push(`${f.name}(${DBCAT_FMT[kind].n}): ${rowsOverText(rowsMax, n)}`); continue; }
      input.push({ name: f.name, size: f.size, err: rowsOverText(rowsMax, n) });
      continue;
    }
    input.push({ name: f.name, size: f.size, rows });
  }
  const p = dbcatParse(input, src);
  const kept = p.blocks.filter((b) => !(over.length && b === '파일을 고르세요') && ![...overKinds].some((k) => b.startsWith(`${k} 파일이 없습니다`)));
  const num = dbcatNumBlocks(input.filter((f) => f.rows).map((f) => ({ name: f.name, rows: f.rows! })));
  const blocks = [...over, ...kept, ...num];
  return { result: { ok: blocks.length === 0, blocks, warns: p.warns, counts: p.counts, kinds: p.kinds }, data: p.data };
}

/**
 * DDL 파일 → 미리보기 결과(C3 §2 · T-P5-209) — @neodb/rules dbcatDdlParse(T-P5-101 자체 파서 · 원천 첫 스키마 = 스키마 없는 이름 · DBMS 이름 규칙) 그대로.
 * 막음이 있어도 미리보기는 만든다(ok=false) — 판 저장이 422 DBCAT_DDL_INVALID로 막는다.
 */
export function judgeDdlFiles(files: ReadonlyArray<{ name: string; size: number; text?: string; err?: string }>, src: { id: string; dbms: DbcatDbms; schemas: readonly string[] }): { result: PreviewResult & { method: 'ddl' }; data: DbcatData } {
  const p = dbcatDdlParse(files.map((f) => (f.err ? { name: f.name, size: f.size, err: f.err } : { name: f.name, size: f.size, text: f.text ?? '' })), src);
  return { result: { ok: p.ok, blocks: p.blocks, warns: p.warns, counts: p.counts, kinds: p.kinds, method: 'ddl' }, data: p.data };
}

/** DDL 파일 하나 읽기(임시 파일 → 엄격 UTF-8 → CP949, domain dbcatDecode). 크기는 받기에서 100MB로 이미 막았다 */
export async function readDdlFile(f: Pick<DbcatReceivedFile, 'tmpPath' | 'name' | 'size'>): Promise<{ name: string; size: number; text?: string; err?: string }> {
  try {
    const d = dbcatDecode(new Uint8Array(await fs.promises.readFile(f.tmpPath)));
    if ('err' in d) return { name: f.name, size: f.size, err: d.err };
    return { name: f.name, size: f.size, text: d.text.charCodeAt(0) === 0xfeff ? d.text.slice(1) : d.text };
  } catch (e) {
    return { name: f.name, size: f.size, err: `읽기 오류 — ${(e as Error).message}` };
  }
}

/** 행 상한 넘음 글(R-08 — 원본 데이터 행 수) */
export const rowsOverText = (max: number, n: number) => `데이터 행이 상한(${max.toLocaleString('en-US')}행)을 넘습니다 — ${n.toLocaleString('en-US')}행`;

/** CSV 파일 하나 읽기(임시 파일 → 엄격 UTF-8 → CP949) — 읽으면서 원본 데이터 행을 세고 상한 + 1행까지만 모은다(TP5203-04 · dbcat-files readCsvBounded) */
export async function readCsvFile(f: Pick<DbcatReceivedFile, 'tmpPath' | 'name' | 'size'>, rowsMax = dbcatUploadLimits.rows): Promise<{ name: string; size: number; text?: string; err?: string; over?: number }> {
  try {
    const d = await readCsvBounded(f.tmpPath, rowsMax);
    return 'err' in d ? { name: f.name, size: f.size, err: d.err } : { name: f.name, size: f.size, ...d };
  } catch (e) {
    return { name: f.name, size: f.size, err: `읽기 오류 — ${(e as Error).message}` };
  }
}

const fileMeta = (x: { name: string; size: number; sha256?: string; hash?: string }): FileMetaDto => ({ name: x.name, size: x.size, sha256: String(x.sha256 ?? x.hash ?? '') });

export function previewDto(r: PreviewRow): PreviewDto {
  const res = (r.result ?? null) as PreviewResult | null;
  const ready = r.status === 'ready' && !!res;
  return {
    id: r.id, sourceId: r.sourceId, status: r.status as PreviewDto['status'], fingerprint: r.fingerprint, files: (r.files as StoredFile[]).map(fileMeta),
    ok: ready ? res!.ok : null, blocks: res?.blocks ?? [], warns: res?.warns ?? [], counts: ready ? res!.counts : null, kinds: res?.kinds ?? {},
    prevSnapshotId: ready ? res!.prevSnapshotId ?? null : null, diff: ready ? res!.diff ?? null : null,
    createdAt: r.createdAt.toISOString(), createdBy: r.createdBy, expiresAt: r.expiresAt.toISOString(), method: res?.method ?? 'file',
  };
}

/** 목록 질의 — limit 1 ~ 200(기본 50) · cursor 형식이 틀리면 400 VALIDATION_MALFORMED */
export function pageQuery(q: Record<string, unknown>, cursorRe: RegExp): { limit: number; cursor: string | null } {
  const l = q.limit === undefined || q.limit === '' ? 50 : Number(q.limit);
  if (!Number.isInteger(l) || l < 1 || l > 200) throw malformed('limit');
  const c = q.cursor === undefined || q.cursor === '' ? null : String(q.cursor);
  if (c !== null && !cursorRe.test(c)) throw malformed('cursor');
  return { limit: l, cursor: c };
}

const b64 = (v: unknown) => Buffer.from(JSON.stringify(v), 'utf8').toString('base64url');
const unb64 = (c: string): [string, string] => {
  try {
    const v = JSON.parse(Buffer.from(c, 'base64url').toString('utf8')) as unknown;
    if (Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === 'string')) return v as [string, string];
  } catch { /* 아래 */ }
  throw malformed('cursor');
};
export const TABLE_FILTERS = ['all', 'noPk', 'noCm', 'views'] as const;

@Injectable()
export class DbcatCollectService {
  constructor(@InjectDb() private readonly db: Db) {}

  /** 멱등 키 차지 · 재생 전 범위 검사 — 올리기 첫 판정과 같다 */
  async assertCollectScope(actor: Actor, sourceId: string): Promise<SourceRow> {
    const r = await loadSource(this.db, sourceId);
    gateSystem(actor, 'dbcat.collect', r.systemCode, true, '카탈로그 파일 올리기');
    return r;
  }

  /** 실행자를 DB에서 다시 읽어 수집 권한 — 회수면 403 FORBIDDEN_STALE_PERMISSION(읽기 쪽 재검사) */
  private async freshCollect(actor: Actor, code: string): Promise<void> {
    const fresh = await loadActorRow(this.db, actor.id);
    if (!fresh || !canUser(rulesCtx(), fresh, 'dbcat.collect', { system: code })) throw fail('FORBIDDEN_STALE_PERMISSION');
  }

  // ───────────────────────── 미리보기 ─────────────────────────

  /** 파일 올리기(dbcatCreatePreview) — CSV만이면 201 ready, 엑셀이 있으면 202 reading(worker가 읽음) */
  async createPreview(actor: Actor, sourceId: string, up: DbcatUpload, origin: WriteOrigin, now = new Date()): Promise<{ status: 201 | 202; dto: PreviewDto }> {
    const r0 = await this.assertCollectScope(actor, sourceId);
    const method = uploadMethodOf(up.files.map((f) => f.name)); // 받기에서 이미 봤지만 서비스도 한 방식만(C3 §2-1 — 422 DBCAT_MIXED_FORMAT)
    const xlsx = up.files.some((f) => f.ext === 'xlsx');
    const src0 = { id: r0.id, dbms: r0.dbms as DbcatDbms, schemas: r0.schemas };
    // CSV · DDL은 트랜잭션 밖에서 읽고 판정한다(잠금 · 연결을 오래 잡지 않게). 판정은 읽기 시작 때 원천 지문에 묶는다(R-04 · TP5203-03) —
    // 잠근 뒤 원천 지문이 달라졌으면 새 스키마로 다시 판정하지 않고 결과를 버린다(409 DBCAT_PREVIEW_CHANGED — 다시 올리면 새 스키마로 판정).
    // DDL은 원천 첫 스키마(스키마 없는 이름) · DBMS 이름 규칙이 원천에 달려 있어 같은 묶음 규칙이 더 중요하다(C3 §2-3)
    const fp0 = dbcatFingerprint(src0);
    let judged: { result: PreviewResult; data: DbcatData } | null = null;
    if (method === 'ddl') judged = judgeDdlFiles(await Promise.all(up.files.map((f) => readDdlFile(f))), src0);
    else if (!xlsx) judged = judgeFiles(await Promise.all(up.files.map((f) => readCsvFile(f))), src0);
    const root = filesDir();
    const stored: StoredFile[] = up.files.map((f) => ({ name: f.name, size: f.size, sha256: f.sha256, key: dbcatFileKey(f.sha256, f.ext, now) }));
    const row = await this.db.transaction(async (tx) => {
      const r = await loadSource(tx, sourceId, 'share');
      await writeRecheck(tx, actor, origin, { action: 'collect', pid: 'dbcat.collect', code: r.systemCode, sourceStatus: statusOf(r.status), label: '파일을 올리' });
      const src = { id: r.id, dbms: r.dbms as DbcatDbms, schemas: r.schemas };
      const fp = dbcatFingerprint(src);
      if (fp !== fp0) throw fail('DBCAT_PREVIEW_CHANGED', undefined, { detail: { preview: fp0, current: fp } });
      // 만료된 미리보기 · 참조가 끊긴 파일은 worker 주기 정리(dbcat.preview_purge — TP5203-05)가 지운다. 조회는 만료 시각으로 이미 숨긴다
      let result: PreviewResult | null = null;
      if (judged) {
        const prev = await lastSnapshotId(tx, r.id);
        result = { ...judged.result, prevSnapshotId: prev, diff: prev ? dbcatDiff(await loadSnapData(tx, prev), judged.data) : null };
      }
      const [p] = await tx.insert(PRV).values({
        sourceId: r.id, fingerprint: fp, status: judged ? 'ready' : 'reading', files: stored, result, data: judged ? judged.data : null,
        createdBy: actor.id, createdAt: now, updatedAt: now, expiresAt: new Date(now.getTime() + PREVIEW_TTL_MS),
      }).returning();
      if (!judged) await putOutbox(tx, { bizKey: `dbcat:${p!.id}:read`, topic: 'intake.read', payload: { dbcatPreviewId: p!.id } });
      // 파일을 불변 키로(같은 해시 · 같은 달이면 이미 있는 파일) — 트랜잭션 안에서 옮겨 실패하면 미리보기도 남지 않는다.
      // 키 권고 잠금: 주기 정리가 ‘가리키는 곳 없음’을 본 뒤 지우는 사이에 이 요청이 ‘이미 있음’으로 보고 건너뛰지 않게(커밋까지 잡는다)
      await lockFileKeys(tx, stored.map((s) => s.key));
      for (let i = 0; i < up.files.length; i++) {
        const final = keyPath(root, stored[i]!.key);
        await fs.promises.mkdir(path.dirname(final), { recursive: true });
        if (!fs.existsSync(final)) await fs.promises.rename(up.files[i]!.tmpPath, final).catch(async () => { await fs.promises.copyFile(up.files[i]!.tmpPath, final); });
      }
      return p!;
    });
    return { status: judged ? 201 : 202, dto: previewDto(row) };
  }

  /** 내 미리보기(만든 사람 · 만료 전) — 아니면 404. lock = 행 잠금(판 저장 · 버리기를 직렬화 — TP5203-06) */
  private async myPreview(db: Q, actor: Actor, id: string, lock = false, now = new Date()): Promise<PreviewRow> {
    if (!UUID_RE.test(String(id ?? ''))) throw notFound();
    const q = db.select().from(PRV).where(eq(PRV.id, id));
    const [p] = lock ? await q.for('update') : await q;
    if (!p || p.createdBy !== actor.id || p.expiresAt.getTime() <= now.getTime() || p.errorCode === PREVIEW_DISCARDED) throw notFound();
    return p;
  }

  /** 미리보기 읽기(dbcatGetPreview) — 엑셀 읽기 진행. ready면 이전 판 대비 변경을 한 번 계산해 둔다 */
  async getPreview(actor: Actor, id: string): Promise<PreviewDto> {
    const p = await this.myPreview(this.db, actor, id);
    const r = await loadSource(this.db, p.sourceId);
    await gateView(this.db, actor, 'dbcat.collect', r.systemCode, '카탈로그 미리보기 보기');
    await this.freshCollect(actor, r.systemCode);
    const res = p.result as PreviewResult | null;
    if (p.status === 'ready' && res && res.prevSnapshotId === undefined) {
      const prev = await lastSnapshotId(this.db, p.sourceId);
      const diff = prev ? dbcatDiff(await loadSnapData(this.db, prev), p.data as DbcatData) : null;
      const next = { ...res, prevSnapshotId: prev, diff };
      await this.db.update(PRV).set({ result: next, updatedAt: new Date() }).where(eq(PRV.id, p.id));
      return previewDto({ ...p, result: next });
    }
    return previewDto(p);
  }

  /**
   * 미리보기 버리기(dbcatDiscardPreview) — 아무것도 저장하지 않는다(감사 없음). 이미 없으면 404.
   * 미리보기 행을 잠그고 지운다(TP5203-06): 판 저장이 먼저 잠갔으면 저장이 끝날 때까지 기다린 뒤 행이 없어 404 — 둘 중 하나만 성공한다.
   * 같은 트랜잭션(저장점)에서 행을 지우고 가리키는 곳이 없어진 dbcat 파일을 지운다(TP5203-05 — dropPreviewFiles).
   * 파일 삭제가 실패하면 저장점을 되돌려 행(파일 키)을 남기고 ‘버림’ 표시(status failed + error_code PREVIEW_DISCARDED — 앱 계정은 이 열만 고칠 수 있다)를 단다 —
   * 사용자에게는 버려졌고(다시 404), 주기 정리가 만료 행처럼 다시 지운다.
   */
  async discardPreview(actor: Actor, id: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const p = await this.myPreview(tx, actor, id, true);
      const r = await loadSource(tx, p.sourceId);
      gateSystem(actor, 'dbcat.collect', r.systemCode, true, '카탈로그 미리보기 버리기');
      try {
        await tx.transaction((sp) => dropPreviewFiles(sp, filesDir(), p.id, p.files as StoredFile[]));
      } catch {
        await tx.update(PRV).set({ status: 'failed', errorCode: PREVIEW_DISCARDED, updatedAt: new Date() }).where(eq(PRV.id, p.id));
      }
    });
  }

  // ───────────────────────── 판 저장 ─────────────────────────

  /** 판 저장(dbcatSaveSnapshot) — 저장 직전 지문 · 상태 · 막음 · 권한 · 시스템/원천 상태를 다시 본다 */
  async saveSnapshot(actor: Actor, sourceId: string, body: unknown, origin: WriteOrigin): Promise<{ snapshot: SnapshotDto; diff: DbcatDiff | null }> {
    const r0 = await this.assertCollectScope(actor, sourceId);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw malformed('body');
    const b = body as Record<string, unknown>;
    if (b.previewId === undefined || b.previewId === null || b.previewId === '') throw fail('VALIDATION_REQUIRED_INPUT', { label: '미리보기' }, { field: 'previewId' });
    if (typeof b.previewId !== 'string' || !UUID_RE.test(b.previewId)) throw malformed('previewId');
    if (b.fingerprint === undefined || b.fingerprint === null || b.fingerprint === '') throw fail('VALIDATION_REQUIRED_INPUT', { label: '미리보기 지문' }, { field: 'fingerprint' });
    if (typeof b.fingerprint !== 'string' || b.fingerprint.length > 8000) throw malformed('fingerprint');
    const previewId = b.previewId, fingerprint = b.fingerprint;
    const out = await this.db.transaction(async (tx) => {
      const r = await loadSource(tx, r0.id, 'update');
      await writeRecheck(tx, actor, origin, { action: 'collect', pid: 'dbcat.collect', code: r.systemCode, sourceStatus: statusOf(r.status), label: '판을 저장' });
      // 미리보기 행 잠금(TP5203-06) — 버리기와 직렬화. 버리기가 먼저 지웠으면 404
      const p = await this.myPreview(tx, actor, previewId, true);
      const cur = dbcatFingerprint({ id: r.id, schemas: r.schemas });
      // 내 미리보기가 다른 원천의 것 — 계약대로 409 DBCAT_PREVIEW_CHANGED(T-P5-413 · 951 P5A-4). detail은 지금 원천 지문만(미리보기 쪽 원천을 드러내지 않음).
      // 남의 미리보기는 위 myPreview가 이미 404로 막는다
      if (p.sourceId !== r.id) throw fail('DBCAT_PREVIEW_CHANGED', undefined, { detail: { fingerprint: cur } });
      if (p.fingerprint !== cur || fingerprint !== cur) throw fail('DBCAT_PREVIEW_CHANGED', undefined, { detail: { preview: p.fingerprint, current: cur } });
      const res = p.result as PreviewResult | null;
      if (p.status !== 'ready' || !res || !p.data) throw fail('DBCAT_PREVIEW_NOT_READY', undefined, { detail: { status: p.status } });
      const method: PreviewMethod = res.method ?? 'file';
      // DDL 미리보기의 막음은 422 DBCAT_DDL_INVALID(detail.blocks — 파일 · 줄 번호, C3 §5 · T-P5-208), CSV · 엑셀은 DBCAT_BLOCKED
      if (!res.ok) throw fail(method === 'ddl' ? 'DBCAT_DDL_INVALID' : 'DBCAT_BLOCKED', { count: res.blocks.length }, { detail: { blocks: res.blocks } });
      const data = p.data as DbcatData;
      const [m] = await tx.select({ seq: sql<number>`coalesce(max(${SNAP.seq}), 0)::int` }).from(SNAP).where(eq(SNAP.sourceId, r.id));
      const seq = (m?.seq ?? 0) + 1;
      const id = dbcatSnapshotId(r.id, seq);
      const prev = await lastSnapshotId(tx, r.id);
      const diff = prev ? dbcatDiff(await loadSnapData(tx, prev), data) : null;
      const files = (p.files as StoredFile[]).map((f) => ({ name: f.name, size: f.size, hash: f.sha256 }));
      const warns = res.warns.map(dbcatWarnText);
      // 판 형식: DDL 판 = method ddl · fmt ddl(C3 §2-3 · D-167 — DB snapshots_fmt_ck), 파일 판 v1
      const [s] = await tx.insert(SNAP).values({ id, sourceId: r.id, seq, method, fmt: dbcatSnapshotFmt(method), fingerprint: cur, files, counts: res.counts, warns, collectedBy: actor.id }).returning();
      await insertSnapData(tx, id, data);
      await audit(tx, actor, origin, {
        act: 'DB 카탈로그 판 저장', target: `${id} · ${srcTarget(r)}`, sysCode: r.systemCode,
        why: `${method === 'ddl' ? 'DDL 파일 · ' : ''}테이블 ${res.counts.t} · 컬럼 ${res.counts.c} · 제약 ${res.counts.k} · 경고 ${res.warns.length}종 · 파일 ${files.map((f) => f.name).join(', ')}${diff ? ` · 이전 판 ${prev} 대비 변경 ${diff.total}건` : ' · 첫 판'}`,
        after: { id, seq, tables: res.counts.t, columns: res.counts.c, constraints: res.counts.k },
      }, '저장하');
      const used = await tx.delete(PRV).where(eq(PRV.id, p.id)).returning({ id: PRV.id });
      if (!used.length) throw notFound(); // 잠금으로 막히지만 그래도 지운 행이 없으면 되돌린다
      return { s: s!, diff };
    });
    return { snapshot: await this.snapshotDto(this.db, out.s), diff: out.diff };
  }

  // ───────────────────────── 조회 ─────────────────────────

  /**
   * 조회 판정 하나 — 원래 화면(dbcat.view · 열람 범위, 영구 삭제 시스템은 보이지 않음 — TP5203-01) 또는
   * 보관(dbcat.archive — 부르는 쪽이 원천 조회 전에 assertArchiveReader로 권한을 먼저 봤다): 영구 삭제한 시스템의 원천 · 판만, 아니면 404(C3 §4 · §5)
   */
  private async readGate(actor: Actor, sourceId: string, code: string, action: string, archive: boolean): Promise<void> {
    if (archive) await assertArchived(this.db, sourceId);
    else await gateView(this.db, actor, 'dbcat.view', code, action);
  }

  private async snapshotDto(db: Q, s: typeof SNAP.$inferSelect): Promise<SnapshotDto> {
    const [u] = s.collectedBy ? await db.select({ name: U.name }).from(U).where(eq(U.id, s.collectedBy)) : [];
    return {
      id: s.id, sourceId: s.sourceId, seq: s.seq, method: s.method as SnapshotDto['method'], fmt: s.fmt === 'ddl' ? 'ddl' : 'v1',
      files: (s.files as Array<{ name: string; size: number; hash: string }>).map(fileMeta), counts: s.counts as DbcatCounts, warns: s.warns as string[],
      collectedAt: s.collectedAt.toISOString(), collectedBy: s.collectedBy, collectedByName: u?.name ?? null,
    };
  }

  /**
   * 보관 원천 목록(dbcatListArchivedSources · C3 §4 · CAT-9) — 권한(dbcat.archive)을 원천 조회보다 먼저.
   * 영구 삭제 끝(archived_at 있음 · 시스템 행 없음)의 원천만. 이름 = 영구 삭제 때 남긴 사본(sys_name_snapshot). 순서 = 영구 삭제일 최근 먼저 → id
   */
  async archivedSources(actor: Actor): Promise<{ items: ArchivedSourceDto[] }> {
    await assertArchiveReader(this.db, actor);
    const rows = await this.db.select().from(SRC)
      .where(and(isNotNull(SRC.archivedAt), sql`not exists (select 1 from ${SYS} s where s.code = ${SRC.systemCode})`))
      .orderBy(desc(SRC.archivedAt), SRC.id);
    const items: ArchivedSourceDto[] = [];
    for (const r of rows) {
      const d = await sourceDto(this.db, r);
      items.push({ id: d.id, systemCode: d.systemCode, sysName: r.sysNameSnapshot!, archivedAt: r.archivedAt!.toISOString(), env: d.env, dbms: d.dbms, schemas: d.schemas, snapCount: d.snapCount, lastSnap: d.lastSnap });
    }
    return { items };
  }

  /** 수집 이력(dbcatListSnapshots) — 최신 먼저, cursor = 앞 페이지 마지막 판 seq */
  async listSnapshots(actor: Actor, sourceId: string, q: Record<string, unknown>, archive = false): Promise<{ items: SnapshotDto[]; nextCursor: string | null }> {
    if (archive) await assertArchiveReader(this.db, actor); // 보관(C3 §4): 권한을 원천 조회보다 먼저
    const r = await loadSource(this.db, sourceId);
    await this.readGate(actor, r.id, r.systemCode, '수집 이력 보기', archive);
    const pq = pageQuery(q, /^[1-9]\d{0,9}$/);
    const rows = await this.db.select().from(SNAP)
      .where(pq.cursor ? and(eq(SNAP.sourceId, r.id), lt(SNAP.seq, Number(pq.cursor))) : eq(SNAP.sourceId, r.id))
      .orderBy(desc(SNAP.seq)).limit(pq.limit + 1);
    const page = rows.slice(0, pq.limit);
    return { items: await Promise.all(page.map((s) => this.snapshotDto(this.db, s))), nextCursor: rows.length > pq.limit ? String(page[page.length - 1]!.seq) : null };
  }

  /** 판 비교(dbcatDiffSnapshots) — from → 이 판. from은 같은 원천의 판 */
  async diff(actor: Actor, snapshotId: string, from: unknown, archive = false): Promise<DbcatDiff> {
    if (archive) await assertArchiveReader(this.db, actor);
    const b = await snapshotOwner(this.db, snapshotId);
    await this.readGate(actor, b.sourceId, b.systemCode, '판 비교', archive);
    if (from === undefined || from === null || from === '') throw fail('VALIDATION_REQUIRED_INPUT', { label: '비교할 판' }, { field: 'from' });
    const a = typeof from === 'string' ? await snapshotOwner(this.db, from).catch(() => null) : null;
    if (!a || a.sourceId !== b.sourceId) throw fail('VALIDATION_FORMAT', { label: '비교할 판' }, { field: 'from', detail: { why: '같은 원천의 판이어야 합니다' } });
    return dbcatDiff(await loadSnapData(this.db, a.id), await loadSnapData(this.db, b.id));
  }

  /** 테이블 목록(dbcatListTables) — q = 테이블명 · 테이블 코멘트 · 컬럼명 · 컬럼 코멘트(대소문자 무시 부분 일치), f = 필터 칩, 정렬 = 원래 철자(바이트 순) */
  async listTables(actor: Actor, snapshotId: string, q: Record<string, unknown>, archive = false) {
    if (archive) await assertArchiveReader(this.db, actor);
    const o = await snapshotOwner(this.db, snapshotId);
    await this.readGate(actor, o.sourceId, o.systemCode, '테이블 · 컬럼 보기', archive);
    const pq = pageQuery(q, /^[A-Za-z0-9_-]{1,2000}$/);
    const cur = pq.cursor ? unb64(pq.cursor) : null;
    if (q.q !== undefined && (typeof q.q !== 'string' || q.q.length > 200)) throw fail('VALIDATION_FORMAT', { label: '검색어' }, { field: 'q' });
    const f = q.f === undefined || q.f === '' ? 'all' : String(q.f);
    if (!(TABLE_FILTERS as readonly string[]).includes(f)) throw fail('VALIDATION_FORMAT', { label: '필터' }, { field: 'f' });
    const term = typeof q.q === 'string' ? q.q.trim().toLowerCase() : '';
    const hit = term
      ? sql`and (strpos(lower(t.table_name), ${term}) > 0 or strpos(lower(t.comments), ${term}) > 0 or exists (select 1 from ${SC} c where c.snapshot_id = t.snapshot_id and c.schema_name = t.schema_name and c.table_name = t.table_name and (strpos(lower(c.column_name), ${term}) > 0 or strpos(lower(c.comments), ${term}) > 0)))`
      : sql``;
    const base = sql`select t.schema_name s, t.table_name t, t.table_type ty, t.comments cm, t.num_rows rws, t.last_analyzed an, t.partitioned pt,
        (select count(*) from ${SC} c where c.snapshot_id = t.snapshot_id and c.schema_name = t.schema_name and c.table_name = t.table_name)::int cols,
        exists (select 1 from ${SK} k where k.snapshot_id = t.snapshot_id and k.schema_name = t.schema_name and k.table_name = t.table_name and k.constraint_type = 'P') pk
      from ${ST} t where t.snapshot_id = ${o.id} ${hit}`;
    const chipsQ = await this.db.execute(sql`with b as (${base}) select count(*)::int "all", (count(*) filter (where not pk))::int "noPk", (count(*) filter (where cm = ''))::int "noCm", (count(*) filter (where ty in ('VIEW', 'MVIEW')))::int "views" from b`);
    const chips = (chipsQ.rows[0] ?? { all: 0, noPk: 0, noCm: 0, views: 0 }) as { all: number; noPk: number; noCm: number; views: number };
    const fw = f === 'noPk' ? sql`and not pk` : f === 'noCm' ? sql`and cm = ''` : f === 'views' ? sql`and ty in ('VIEW', 'MVIEW')` : sql``;
    const after = cur ? sql`and (s collate "C", t collate "C") > (${cur[0]} collate "C", ${cur[1]} collate "C")` : sql``;
    const pageQ = await this.db.execute(sql`with b as (${base}) select * from b where true ${fw} ${after} order by s collate "C", t collate "C" limit ${pq.limit + 1}`);
    const rows = pageQ.rows as Array<{ s: string; t: string; ty: string; cm: string; rws: string | number | null; an: string; pt: string; cols: number; pk: boolean }>;
    const page = rows.slice(0, pq.limit);
    const total = f === 'all' ? chips.all : chips[f as 'noPk' | 'noCm' | 'views'];
    return {
      items: page.map((x) => ({ s: x.s, t: x.t, ty: x.ty, cm: x.cm, rows: x.rws == null ? null : Number(x.rws), an: x.an, pt: x.pt === 'Y' ? 'Y' : 'N', cols: Number(x.cols), pk: !!x.pk })),
      nextCursor: rows.length > pq.limit ? b64([page[page.length - 1]!.s, page[page.length - 1]!.t]) : null,
      total, chips,
    };
  }

  /** 테이블 상세(dbcatGetTable) — 이름은 질의로(원래 철자 · 공백 · 점 · __proto__ 그대로) */
  async getTable(actor: Actor, snapshotId: string, schemaName: unknown, name: unknown, archive = false) {
    if (archive) await assertArchiveReader(this.db, actor);
    const o = await snapshotOwner(this.db, snapshotId);
    await this.readGate(actor, o.sourceId, o.systemCode, '테이블 상세 보기', archive);
    if (typeof schemaName !== 'string') throw fail('VALIDATION_REQUIRED_INPUT', { label: '스키마' }, { field: 'schema' });
    if (typeof name !== 'string' || name === '') throw fail('VALIDATION_REQUIRED_INPUT', { label: '테이블 이름' }, { field: 'name' });
    const key = (T: typeof ST | typeof SC | typeof SK) => and(eq(T.snapshotId, o.id), eq(T.schemaName, schemaName), eq(T.tableName, name));
    const [t] = await this.db.select().from(ST).where(key(ST));
    if (!t) throw notFound();
    const cols = await this.db.select().from(SC).where(key(SC)).orderBy(sql`${SC.columnId} asc nulls last`, sql`${SC.columnName} collate "C"`);
    const cons = await this.db.select().from(SK).where(key(SK)).orderBy(sql`${SK.constraintName} collate "C"`, SK.position);
    const pkCols = new Set(cons.filter((k) => k.constraintType === 'P').map((k) => k.columnName));
    return {
      snapshotId: o.id, table: tableOf(t),
      columns: cols.map((r) => { const c = columnOf(r); return { ...c, typeText: dbcatTypeText(c), pk: pkCols.has(c.c) }; }),
      cons: cons.map(consOf),
    };
  }
}
