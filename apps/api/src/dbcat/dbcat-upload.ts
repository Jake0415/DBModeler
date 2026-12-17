/**
 * 카탈로그 파일 올리기 받기(T-P5-203) — POST /dbcat/sources/{sourceId}/previews(multipart: files × 1 ~ 10, CSV · .xlsx).
 *
 * 받기(DbcatUploadReceiver — 메서드 가드): 전역 가드(세션 · 출처 · @Can) **뒤**, 멱등 인터셉터 **앞**에서 multipart를 흘려 받는다(model-imports UploadReceiver와 같은 자리).
 * - 상한(R-08 · CAT-5): **읽기 전에** Content-Length가 `파일 합계 상한 + 머리 여유`를 넘으면 본문을 읽지 않고 413 DBCAT_FILE_TOO_LARGE.
 *   파일 합계 상한은 받는 동안 실제 파일 바이트 합계로 본다 — 합계가 정확히 상한(100MB)이면 받는다(F-1556: multipart 머리 · 경계 글자는 파일 크기가 아니다).
 * - 이름 .csv · .xlsx가 아니면 400 DBCAT_FILE_TYPE(field files). .xlsx는 첫 4바이트 `PK\x03\x04`, CSV는 첫 조각에 NUL 바이트가 없어야 한다(Content-Type은 믿지 않는다).
 * - 받는 동안 sha256 · 바이트를 세며 FILES_DIR/tmp/<uuid>로 흘려 쓴다(메모리에 올리지 않음). 응답이 끝나면 남은 임시 파일을 지운다(재생 · 실패 경로 포함).
 * - req.body = { files: [{ name, size, sha256 }] } — 멱등 인터셉터가 이 본문으로 요청 지문을 만든다(같은 키 · 다른 파일 = 409 CONFLICT_DUPLICATE).
 */
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { DBCAT_LIMIT, dbcatUploadKind, type Actor } from '@neodb/domain';
import { AppError, fail } from '../common/errors.js';
import { displayName } from '../model-imports/upload.service.js';
import { filesDir } from '../model-imports/access.js';

/** 파일 종류 — CSV · 엑셀(C1) · DDL(.sql · .ddl — C3 §2-1, 읽기는 @neodb/rules dbcatDdlParse) */
export type DbcatFileExt = 'csv' | 'xlsx' | 'ddl';
export interface DbcatReceivedFile { tmpPath: string; name: string; size: number; sha256: string; ext: DbcatFileExt }
export interface DbcatUpload { files: DbcatReceivedFile[] }
type UploadRequest = FastifyRequest & { neodbDbcatUpload?: DbcatUpload };

/**
 * 받기 · 읽기 상한 — 시험이 줄인다(작은 상한을 넣어 경계 확인). 운영 값 = domain DBCAT_LIMIT.
 * headroom = multipart 머리 여유(파일 10개의 경계 · Content-Disposition 줄 — 파일 하나에 1KB 안팎이라 넉넉히 1MB).
 */
export const dbcatUploadLimits = { bytes: DBCAT_LIMIT.bytes, headroom: 1024 * 1024, rows: DBCAT_LIMIT.rows, files: 10 };

const PK = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
export const tooLarge = () => fail('DBCAT_FILE_TOO_LARGE', undefined, { field: 'files', detail: { maxBytes: dbcatUploadLimits.bytes } });
const badType = (file: string) => fail('DBCAT_FILE_TYPE', { file }, { field: 'files' });
const malformed = (field: string) => fail('VALIDATION_MALFORMED', undefined, { field });

export const extOf = (name: string): DbcatFileExt | null => {
  const n = name.toLowerCase();
  return n.endsWith('.csv') ? 'csv' : n.endsWith('.xlsx') ? 'xlsx' : n.endsWith('.sql') || n.endsWith('.ddl') ? 'ddl' : null;
};

/**
 * 올린 파일 이름들 → 읽을 방식(C3 §2-1 · domain dbcatUploadKind) — 한 판은 한 방식: DDL과 CSV · 엑셀을 함께 고르면 422 DBCAT_MIXED_FORMAT(읽지 않음).
 * 모르는 꼬리는 받는 동안 이미 400 DBCAT_FILE_TYPE으로 막는다.
 */
export function uploadMethodOf(names: readonly string[]): 'file' | 'ddl' {
  const k = dbcatUploadKind(names);
  if (k.ok) return k.method;
  if (k.code === 'DBCAT_FILE_TYPE') throw badType(k.file);
  throw fail('DBCAT_MIXED_FORMAT', undefined, { field: 'files' });
}

export const uploadOfDbcat = (req: FastifyRequest): DbcatUpload => {
  const u = (req as UploadRequest).neodbDbcatUpload;
  if (!u || !u.files.length) throw fail('VALIDATION_REQUIRED_INPUT', { label: '파일' }, { field: 'files' });
  return u;
};

/** Content-Length 미리 보기(읽기 전) — 파일 합계 상한 + 머리 여유를 넘으면 413 */
export function contentLengthTooLarge(header: unknown, limits = dbcatUploadLimits): boolean {
  const n = Number(Array.isArray(header) ? header[0] : header);
  return Number.isFinite(n) && n > limits.bytes + limits.headroom;
}

/** 원천 범위 판정(F-1705) — DbcatCollectService.assertCollectScope(순환 import를 피해 이름으로 찾는다) */
export const DBCAT_COLLECT_SCOPE = Symbol('DBCAT_COLLECT_SCOPE');
export type DbcatCollectScope = (actor: Actor, sourceId: string) => Promise<unknown>;

@Injectable()
export class DbcatUploadReceiver implements CanActivate {
  constructor(@Inject(DBCAT_COLLECT_SCOPE) private readonly scope: DbcatCollectScope) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<UploadRequest>();
    const reply = ctx.switchToHttp().getResponse<FastifyReply>();
    // F-1705 — 원천 범위(담당 시스템 · 없음 404)를 파일 검사(형식 · 크기 · 본문 읽기)보다 먼저: 담당 밖 계정은 무엇을 올리든 403 FORBIDDEN_SCOPE · 임시 파일 없음
    const actor = req.session?.actor;
    if (actor) await this.scope(actor, String((req.params as { sourceId?: string } | undefined)?.sourceId ?? ''));
    const limits = dbcatUploadLimits;
    if (contentLengthTooLarge(req.headers['content-length'], limits)) {
      // 본문을 읽지 않는다(R-08) — 연결을 닫아 클라이언트가 나머지를 보내지 않게
      void reply.header('Connection', 'close');
      throw tooLarge();
    }
    if (typeof (req as { isMultipart?: () => boolean }).isMultipart !== 'function' || !req.isMultipart()) throw malformed('files');
    const tmpDir = path.join(filesDir(), 'tmp');
    await fs.promises.mkdir(tmpDir, { recursive: true });
    const got: DbcatReceivedFile[] = [];
    const tmps: string[] = [];
    reply.raw.once('close', () => { for (const p of tmps) fs.promises.rm(p, { force: true }).catch(() => {}); });
    let total = 0;
    try {
      for await (const part of req.parts({ limits: { fileSize: limits.bytes, files: limits.files + 1, fields: 0, parts: limits.files + 1 } })) {
        if (part.type === 'field') throw malformed(part.fieldname);
        if (part.fieldname !== 'files') { part.file.resume(); throw malformed(part.fieldname); }
        if (got.length >= limits.files) { part.file.resume(); throw malformed('files'); }
        const name = displayName(part.filename ?? '');
        const ext = extOf(name);
        if (!ext) { part.file.resume(); throw badType(name); }
        const tmpPath = path.join(tmpDir, randomUUID());
        tmps.push(tmpPath);
        const hash = createHash('sha256');
        let bytes = 0;
        let head = Buffer.alloc(0);
        let first = true;
        const tap = new Transform({
          transform(chunk: Buffer, _e, cb) {
            if (ext === 'xlsx' && head.length < 4) {
              head = Buffer.concat([head, chunk.subarray(0, 4 - head.length)]);
              if (head.length >= 4 && !head.equals(PK)) return cb(badType(name));
            }
            if (ext !== 'xlsx' && first && chunk.includes(0)) return cb(badType(name)); // CSV · DDL은 글 파일 — NUL 바이트면 종류가 틀림
            first = false;
            bytes += chunk.length;
            total += chunk.length;
            if (total > limits.bytes) return cb(tooLarge());
            hash.update(chunk);
            cb(null, chunk);
          },
        });
        await pipeline(part.file, tap, fs.createWriteStream(tmpPath, { flags: 'wx' }));
        if (part.file.truncated) throw tooLarge();
        if (ext === 'xlsx' && (head.length < 4 || !head.equals(PK))) throw badType(name);
        got.push({ tmpPath, name, size: bytes, sha256: hash.digest('hex'), ext });
      }
    } catch (e) {
      for (const p of tmps) await fs.promises.rm(p, { force: true }).catch(() => {});
      if (e instanceof AppError) throw e;
      const code = (e as { code?: string }).code ?? '';
      if (code === 'FST_REQ_FILE_TOO_LARGE') throw tooLarge();
      if (code.startsWith('FST_')) throw malformed('files');
      throw e;
    }
    if (!got.length) throw fail('VALIDATION_REQUIRED_INPUT', { label: '파일' }, { field: 'files' });
    try {
      uploadMethodOf(got.map((f) => f.name));
    } catch (e) {
      for (const p of tmps) await fs.promises.rm(p, { force: true }).catch(() => {});
      throw e;
    }
    req.neodbDbcatUpload = { files: got };
    (req as { body: unknown }).body = { files: got.map((f) => ({ name: f.name, size: f.size, sha256: f.sha256 })) };
    return true;
  }
}
