/**
 * 엑셀 정의서 올리기(T-P2-302 할 일 1) — POST /systems/{code}/model-imports(multipart: file · target · areaId | areaName).
 *
 * 받기(UploadReceiver — 메서드 가드): 전역 가드(세션 · 출처 · @Can) **뒤**, 멱등 인터셉터 **앞**에서 multipart를 흘려 받는다.
 * - 이 경로만 @fastify/multipart 한도: 파일 1개 · fileSize = MODEL_DEF_LIMITS.fileBytes(넘으면 스트림을 끊고 임시 파일을 지운 뒤 413 VALIDATION_FILE_TOO_LARGE) · 필드 수 상한.
 * - 이름 .xlsx + 첫 4바이트 `PK\x03\x04`가 아니면 400 VALIDATION_FILE_TYPE(Content-Type은 믿지 않는다).
 * - 받는 동안 sha256 · 바이트를 세며 FILES_DIR/tmp/<uuid>로 흘려 쓴다. 응답이 끝나면 남은 임시 파일을 지운다(재생 · 실패 경로 포함).
 * - req.body = domain modelImportFingerprintBody(서버가 계산한 해시 + 정규화한 대상) — 멱등 인터셉터가 이 본문으로 요청 지문을 만든다(계약 조각 설명).
 * 저장: 키는 uploadFileKey(sha, now)로만 만든다(파일 이름은 표시용 — 경로에 쓰지 않음). 같은 키가 있으면 그 파일을 쓴다(파일만 중복 제거, 묶음은 매번 새로).
 */
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { and, eq, sql } from 'drizzle-orm';
import { writeOutbox } from '@neodb/db';
import { DEFAULT_IMPORT_CHOICES, MODEL_DEF_FILE_EXT, MODEL_DEF_LIMITS, modelImportFingerprintBody, uploadFileKey, type Actor } from '@neodb/domain';
import { InjectDb, type Db } from '../common/db.provider.js';
import { AppError, fail } from '../common/errors.js';
import {
  AREA, B, SYS, areaGate, audit, filesDir, keyPath, openVersion, recheckActor, systemGate, toDto, uniqueViolation, userName, writePerms,
  type ModelImportDto, type WriteOrigin,
} from './access.js';
import { malformed, parseTarget, type TargetInput } from './model-imports-input.js';
import { loadDoc, systemTypeMap } from './plan-context.js';

/** worker intake/wake.ts와 같은 이름 — outbox를 넣은 트랜잭션이 커밋되면 worker가 바로 전달한다(D-038 ④) */
export const OUTBOX_WAKE_CHANNEL = 'neodb_outbox_wake';

/** 받은 파일(가드가 req에 붙인다) */
export interface ReceivedUpload {
  tmpPath: string;
  sha256: string;
  bytes: number;
  fileName: string;
  fields: { target?: string; areaId?: string; areaName?: string };
}
type UploadRequest = FastifyRequest & { neodbUpload?: ReceivedUpload };

export const uploadOf = (req: FastifyRequest): ReceivedUpload => {
  const u = (req as UploadRequest).neodbUpload;
  if (!u) throw fail('VALIDATION_REQUIRED_INPUT', { label: '파일' }, { field: 'file' });
  return u;
};

const PK = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const FIELDS = new Set(['target', 'areaId', 'areaName']);
const tooLarge = (file: string) => fail('VALIDATION_FILE_TOO_LARGE', { file }, { field: 'file', detail: { maxBytes: MODEL_DEF_LIMITS.fileBytes } });
const badType = (file: string) => fail('VALIDATION_FILE_TYPE', { file }, { field: 'file' });

/** 표시용 파일 이름 — 경로 부분 · 제어 문자를 빼고 255자까지(경로에는 쓰지 않는다) */
export const displayName = (raw: string): string => ([...path.basename(raw.split(String.fromCharCode(92)).join('/'))].filter((ch) => { const c = ch.charCodeAt(0); return c >= 0x20 && c !== 0x7f; }).join('').trim() || 'upload.xlsx').slice(0, 255);

/** 받기 한도 — 시험이 줄인다 */
export const uploadLimits = { fileBytes: MODEL_DEF_LIMITS.fileBytes };

@Injectable()
export class UploadReceiver implements CanActivate {
  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<UploadRequest>();
    const reply = ctx.switchToHttp().getResponse<FastifyReply>();
    if (typeof (req as { isMultipart?: () => boolean }).isMultipart !== 'function' || !req.isMultipart()) throw malformed('file');
    const tmpDir = path.join(filesDir(), 'tmp');
    await fs.promises.mkdir(tmpDir, { recursive: true });
    const tmpPath = path.join(tmpDir, randomUUID());
    // 응답이 끝나면(성공 · 실패 · 멱등 재생) 남은 임시 파일을 지운다 — 서비스는 성공하면 옮겨 둔다
    reply.raw.once('close', () => { fs.promises.rm(tmpPath, { force: true }).catch(() => {}); });
    const fields: ReceivedUpload['fields'] = {};
    let got: { sha256: string; bytes: number; fileName: string } | null = null;
    let curName = 'upload.xlsx';
    try {
      const limit = uploadLimits.fileBytes;
      for await (const part of req.parts({ limits: { fileSize: limit, files: 1, fields: 8, fieldSize: 1024, parts: 10 } })) {
        if (part.type === 'field') {
          if (!FIELDS.has(part.fieldname) || typeof part.value !== 'string') throw malformed(part.fieldname);
          (fields as Record<string, string>)[part.fieldname] = part.value;
          continue;
        }
        if (part.fieldname !== 'file' || got) { part.file.resume(); throw malformed(part.fieldname); }
        const fileName = displayName(part.filename ?? '');
        curName = fileName;
        if (!fileName.toLowerCase().endsWith(MODEL_DEF_FILE_EXT)) { part.file.resume(); throw badType(fileName); }
        const hash = createHash('sha256');
        let bytes = 0;
        let head = Buffer.alloc(0);
        const tap = new Transform({
          transform(chunk: Buffer, _e, cb) {
            if (head.length < 4) {
              head = Buffer.concat([head, chunk.subarray(0, 4 - head.length)]);
              if (head.length >= 4 && !head.equals(PK)) return cb(badType(fileName));
            }
            bytes += chunk.length;
            if (bytes > limit) return cb(tooLarge(fileName));
            hash.update(chunk);
            cb(null, chunk);
          },
        });
        await pipeline(part.file, tap, fs.createWriteStream(tmpPath, { flags: 'wx' }));
        if (part.file.truncated) throw tooLarge(fileName);
        if (head.length < 4 || !head.equals(PK)) throw badType(fileName);
        got = { sha256: hash.digest('hex'), bytes, fileName };
      }
    } catch (e) {
      await fs.promises.rm(tmpPath, { force: true }).catch(() => {});
      if (e instanceof AppError) throw e;
      const code = (e as { code?: string }).code ?? '';
      if (code === 'FST_REQ_FILE_TOO_LARGE') throw tooLarge(curName);
      if (code.startsWith('FST_')) throw malformed('file');
      throw e;
    }
    if (!got) throw fail('VALIDATION_REQUIRED_INPUT', { label: '파일' }, { field: 'file' });
    let body: ReturnType<typeof modelImportFingerprintBody>;
    try {
      body = modelImportFingerprintBody({ fileSha256: got.sha256, target: fields.target ?? null, areaId: fields.areaId ?? null, areaName: fields.areaName ?? null });
    } catch {
      throw fail('VALIDATION_FORMAT', { label: '가져올 위치' }, { field: 'target' });
    }
    req.neodbUpload = { tmpPath, ...got, fields };
    (req as { body: unknown }).body = body;
    return true;
  }
}

@Injectable()
export class UploadService {
  constructor(@InjectDb() private readonly db: Db) {}

  /** 멱등 키 차지 · 재생 전 대상 범위 검사(TP2011-01) — 업로드 첫 판정과 같다 */
  async assertScope(actor: Actor, code: string, fields: ReceivedUpload['fields']): Promise<void> {
    let t: TargetInput;
    try { t = parseTarget(fields); } catch { t = { target: (fields.target as 'existing_area') ?? 'new_area', areaId: null, areaName: null }; }
    await this.gate(actor, code, t);
  }

  private async gate(actor: Actor, code: string, t: TargetInput): Promise<void> {
    await systemGate(this.db, actor, writePerms(t.target), code, '모델 엑셀 가져오기');
    if (t.target === 'existing_area' && t.areaId) {
      const a = await areaGate(this.db, actor, 'model.edit', t.areaId, '모델 엑셀 가져오기');
      if (a.systemCode !== code) throw fail('NOT_FOUND');
    }
  }

  async upload(actor: Actor, code: string, up: ReceivedUpload, origin: WriteOrigin, now = new Date()): Promise<ModelImportDto> {
    const t = parseTarget(up.fields);
    await this.gate(actor, code, t);
    const key = uploadFileKey(up.sha256, now);
    const root = filesDir();
    const final = keyPath(root, key);
    try {
      const out = await this.db.transaction(async (tx) => {
        // 업무 잠금 — 시스템 행(새 영역 이름 · 영역 만들기와 직렬화) 또는 대상 영역의 열린 버전 행
        const [s] = await tx.select({ dbms: SYS.dbms, tid: SYS.namingTemplateId, tver: SYS.namingTemplateVer }).from(SYS).where(eq(SYS.code, code)).for('no key update');
        if (!s) throw fail('NOT_FOUND');
        let base: { ver: number; seq: number } | null = null;
        if (t.target === 'existing_area') {
          const [a] = await tx.select({ id: AREA.id }).from(AREA).where(and(eq(AREA.id, t.areaId!), eq(AREA.systemCode, code), sql`${AREA.deletedAt} is null`)).for('share');
          if (!a) throw fail('NOT_FOUND');
          const v = await openVersion(tx, a.id, '가져오기', true);
          base = { ver: v.ver, seq: (await loadDoc(tx, a.id, v.ver))?.seq ?? 0 };
        }
        await recheckActor(tx, actor, origin, writePerms(t.target).map((pid) => ({ pid, system: code })));
        if (t.target === 'new_area') {
          // 살아 있는 · 보관 중(삭제 30일) 영역 이름과 겹치면 409 — 적용 때 영역을 만들므로 미리 막는다
          const dup = await tx.select({ id: AREA.id }).from(AREA).where(and(eq(AREA.systemCode, code), eq(AREA.name, t.areaName!)));
          if (dup.length) throw fail('CONFLICT_DUPLICATE', { label: '업무 영역 이름' }, { field: 'areaName' });
        }
        const tm = await systemTypeMap(tx, code, s.dbms);
        const id = randomUUID();
        const [row] = await tx.insert(B).values({
          id, kind: 'model_def', systemCode: code, target: t.target, areaId: t.areaId, areaName: t.areaName, status: 'reading', by: actor.id,
          fileName: up.fileName, fileKey: key, fileSha256: up.sha256, fileBytes: up.bytes, baseVer: base?.ver ?? null, baseSeq: base?.seq ?? null,
          basis: { namingTemplateId: s.tid, namingTemplateVer: s.tver, typeMapRev: tm.rev, editionVer: null, rulesVer: null, dictRev: null },
          choices: { ...DEFAULT_IMPORT_CHOICES },
        }).returning();
        await audit(tx, actor, origin, {
          act: '모델 엑셀 올리기', target: `${up.fileName} (${id})`, sysCode: code,
          why: `${t.target === 'new_area' ? `새 업무 영역 ‘${t.areaName}’` : `기존 업무 영역 ${t.areaId} · 추가만`} · ${up.bytes}바이트 · sha256 ${up.sha256.slice(0, 12)}`,
          after: { fileName: up.fileName, fileSha256: up.sha256, fileBytes: up.bytes, target: t.target, areaId: t.areaId, areaName: t.areaName },
        }, '올리');
        await writeOutbox(tx, { bizKey: `intake:${id}:read`, topic: 'intake.read', payload: { batchId: id } });
        await tx.execute(sql`select pg_notify(${OUTBOX_WAKE_CHANNEL}, ${id})`);
        // 파일을 불변 키로 — 같은 해시 · 같은 달이면 이미 있는 파일을 쓴다. 트랜잭션 안에서 옮겨 실패하면 묶음도 남지 않는다
        await fs.promises.mkdir(path.dirname(final), { recursive: true });
        if (!fs.existsSync(final)) await fs.promises.rename(up.tmpPath, final).catch(async () => { await fs.promises.copyFile(up.tmpPath, final); });
        return row!;
      });
      return toDto(out, await userName(this.db, actor.id));
    } catch (e) {
      if (e instanceof AppError) throw e;
      if (uniqueViolation(e) !== null) throw fail('CONFLICT_DUPLICATE', { label: '업무 영역 이름' }, { field: 'areaName' });
      throw e;
    }
  }
}
