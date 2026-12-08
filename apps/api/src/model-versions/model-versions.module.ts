import { Module } from '@nestjs/common';
import { COLLAB_RPC, HttpCollabRpc } from './collab-rpc.client.js';
import { ModelVersionsController } from './model-versions.controller.js';
import { ModelVersionsService } from './model-versions.service.js';

/**
 * model-versions(T-P2-602) — 모델 버전 목록 · 확정 신청(고정 → 검증 → 커밋) · 사본 조회 · 제출 사본 항목 · 다음 작업 버전 · 참조자 후보.
 * collab 내부 RPC 포트 COLLAB_RPC: HttpCollabRpc(@neodb/domain collab-rpc.ts 전송 계약 — COLLAB_RPC_URL · COLLAB_RPC_SECRET_FILE).
 */
@Module({
  controllers: [ModelVersionsController],
  providers: [ModelVersionsService, { provide: COLLAB_RPC, useFactory: () => new HttpCollabRpc() }],
  exports: [ModelVersionsService],
})
export class ModelVersionsModule {}
