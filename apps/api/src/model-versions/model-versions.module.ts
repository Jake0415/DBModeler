import { Module } from '@nestjs/common';
import { COLLAB_RPC, HttpCollabRpc } from './collab-rpc.client.js';
import { COLLAB_EDIT_RPC, HttpCollabEditRpc } from './collab-edit.client.js';
import { ModelEditService } from './model-edit.service.js';
import { ModelReadService } from './model-read.service.js';
import { ModelVersionsController } from './model-versions.controller.js';
import { ModelVersionsService } from './model-versions.service.js';

/**
 * model-versions(T-P2-602) — 모델 버전 목록 · 확정 신청(고정 → 검증 → 커밋) · 사본 조회 · 제출 사본 항목 · 다음 작업 버전 · 참조자 후보.
 * collab 내부 RPC 포트 COLLAB_RPC: HttpCollabRpc(@neodb/domain collab-rpc.ts 전송 계약 — COLLAB_RPC_URL · COLLAB_RPC_SECRET_FILE).
 * T-P3-014a — 작업본을 고치는 명령(완전히 지우기 · 물리에 반영 — COLLAB_EDIT_RPC)과 버전 부가 읽기(물리 기준 · 사전 연결 · 사람 이름).
 */
@Module({
  controllers: [ModelVersionsController],
  providers: [ModelVersionsService, ModelEditService, ModelReadService, { provide: COLLAB_EDIT_RPC, useFactory: () => new HttpCollabEditRpc() }, { provide: COLLAB_RPC, useFactory: () => new HttpCollabRpc() }],
  exports: [ModelVersionsService],
})
export class ModelVersionsModule {}
