import { Module, type OnModuleInit } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import multipart from '@fastify/multipart';
import { MODEL_DEF_LIMITS } from '@neodb/domain';
import { ModelImportsController } from './model-imports.controller.js';
import { ModelImportsService } from './model-imports.service.js';
import { UploadReceiver, UploadService } from './upload.service.js';

/**
 * 엑셀 정의서 가져오기(T-P2-302) — 올리기 · 조회 · 선택 · 적용 · 버리기 · 취소.
 * multipart 해석기(@fastify/multipart)는 여기서 한 번 등록한다 — 본문을 미리 읽지 않고(req.parts) 한도는 올리기 경로가 정한다(UploadReceiver).
 * 기존 영역 적용 · 항목 단위 취소의 collab 이음매(MODEL_APPLY_PORT)는 T-P2-403b가 제공한다 — 지금은 등록하지 않아 409 CONFLICT_STATE.
 */
@Module({ controllers: [ModelImportsController], providers: [ModelImportsService, UploadService, UploadReceiver] })
export class ModelImportsModule implements OnModuleInit {
  constructor(private readonly http: HttpAdapterHost) {}

  async onModuleInit(): Promise<void> {
    const app = this.http.httpAdapter?.getInstance?.() as { register?: (p: unknown, o: unknown) => unknown; hasContentTypeParser?: (t: string) => boolean } | undefined;
    if (!app?.register || app.hasContentTypeParser?.('multipart/form-data')) return;
    await app.register(multipart, { limits: { fileSize: MODEL_DEF_LIMITS.fileBytes, files: 1, fields: 8, fieldSize: 1024, parts: 10 } });
  }
}
