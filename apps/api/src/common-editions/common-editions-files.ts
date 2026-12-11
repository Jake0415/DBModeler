/**
 * 공통표준 원본 받기(T-P3-602a) — 엑셀 일괄 받기(dict-batch-files)와 같은 격리 · 검사: 임시 폴더로 흘려 받으며 20MB · 첫 바이트(zip)를 보고, 불변 키(sha256)로 옮긴다.
 * 압축 폭탄 · 수식은 worker의 엑셀 읽기(xlsx-reader)가 막는다. req.body = 멱등 지문(파일 해시 + 판).
 */
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { COMMON_LIMITS, COMMON_VER_RE } from '@neodb/domain';
import { AppError, fail } from '../common/errors.js';
import { displayName, sniffType } from '../dict-batch/dict-batch-files.js';
import { filesDir } from '../model-imports/access.js';
import { badFormat, malformed, required } from './common-editions-input.js';

export interface ReceivedEdition { tmpPath: string; sha256: string; bytes: number; fileName: string; ver: string }
type UploadRequest = FastifyRequest & { neodbEdition?: ReceivedEdition };

export const editionOf = (req: FastifyRequest): ReceivedEdition => {
  const u = (req as UploadRequest).neodbEdition;
  if (!u) throw required('file');
  return u;
};

/** 받기 한도 — 시험이 줄인다 */
export const editionUploadLimits: { fileBytes: number } = { fileBytes: COMMON_LIMITS.fileBytes };
const tooLarge = (file: string) => fail('VALIDATION_FILE_TOO_LARGE', { file }, { field: 'file', detail: { maxBytes: editionUploadLimits.fileBytes } });
const badType = (file: string) => fail('VALIDATION_FILE_TYPE', { file }, { field: 'file' });

@Injectable()
export class EditionUploadReceiver implements CanActivate {
  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<UploadRequest>();
    const reply = ctx.switchToHttp().getResponse<FastifyReply>();
    if (typeof (req as { isMultipart?: () => boolean }).isMultipart !== 'function' || !req.isMultipart()) throw malformed('file');
    const tmpDir = path.join(filesDir(), 'tmp');
    await fs.promises.mkdir(tmpDir, { recursive: true });
    const tmpPath = path.join(tmpDir, randomUUID());
    const drop = () => fs.promises.rm(tmpPath, { force: true }).catch(() => {});
    reply.raw.once('close', () => { void drop(); });
    let ver: string | undefined;
    let got: Omit<ReceivedEdition, 'tmpPath' | 'ver'> | null = null;
    let name = 'upload.xlsx';
    try {
      const limit = editionUploadLimits.fileBytes;
      for await (const part of req.parts({ limits: { fileSize: limit, files: 1, fields: 4, fieldSize: 1024, parts: 6 } })) {
        if (part.type === 'field') {
          if (part.fieldname !== 'ver' || typeof part.value !== 'string') throw malformed(part.fieldname);
          ver = part.value;
          continue;
        }
        if (part.fieldname !== 'file' || got) { part.file.resume(); throw malformed(part.fieldname); }
        const fileName = (name = displayName(part.filename ?? ''));
        if (!fileName.toLowerCase().endsWith('.xlsx')) { part.file.resume(); throw badType(fileName); }
        const hash = createHash('sha256');
        let bytes = 0, head = Buffer.alloc(0);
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
        if (sniffType(fileName, head) !== 'xlsx') throw badType(fileName);
        got = { sha256: hash.digest('hex'), bytes, fileName };
      }
      if (!got) throw required('file');
      if (!ver) throw required('ver');
      if (!COMMON_VER_RE.test(ver)) throw badFormat('ver');
    } catch (e) {
      await drop();
      if (e instanceof AppError) throw e;
      const code = (e as { code?: string }).code ?? '';
      if (code === 'FST_REQ_FILE_TOO_LARGE') throw tooLarge(name);
      if (code.startsWith('FST_')) throw malformed('file');
      throw e;
    }
    req.neodbEdition = { tmpPath, ...got, ver };
    (req as { body: unknown }).body = { fileSha256: got.sha256, ver };
    return true;
  }
}
