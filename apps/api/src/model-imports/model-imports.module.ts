import { Module } from '@nestjs/common';
import { ModelImportsController } from './model-imports.controller.js';
import { ModelImportsService } from './model-imports.service.js';
import { UploadReceiver, UploadService } from './upload.service.js';

/**
 * 엑셀 정의서 가져오기(T-P2-302) — 올리기 · 조회 · 선택 · 적용 · 버리기 · 취소.
 * multipart 해석기(@fastify/multipart)는 앱 조립(configureApp — openapi/routes.ts)에서 Nest 초기화 전에 한 번 등록한다
 * — 모듈 초기화에서 등록하면 본문 해석 오류가 전역 예외 필터를 지나지 않는다. 한도는 올리기 경로가 정한다(UploadReceiver).
 * 기존 영역 적용 · 항목 단위 취소의 collab 이음매(MODEL_APPLY_PORT)는 T-P2-403b가 제공한다 — 지금은 등록하지 않아 409 CONFLICT_STATE.
 */
@Module({ controllers: [ModelImportsController], providers: [ModelImportsService, UploadService, UploadReceiver] })
export class ModelImportsModule {}
