import { Module } from '@nestjs/common';
import { MODEL_APPLY_PORT } from '../model-imports/apply.js';
import { collabApplyPortFromEnv } from '../model-imports/collab-apply.client.js';
import { ModelCheckpointController, ModelCheckpointsController } from './model-checkpoints.controller.js';
import { ModelCheckpointsService } from './model-checkpoints.service.js';

/**
 * 작업본 시점 목록 · 조회 · 변경자 · 되돌리기(T-P2-406kb).
 * 되돌리기의 collab 이음매(MODEL_APPLY_PORT — 403b 묶음 어댑터를 import해 쓴다, 파일은 model-imports 그대로)는 collab 주소(COLLAB_RPC_URL)가 있을 때만.
 * 없으면(개발 · 시험 기본) 되돌리기는 409 CONFLICT_STATE(collab_apply_pending).
 */
@Module({ controllers: [ModelCheckpointsController, ModelCheckpointController], providers: [ModelCheckpointsService, { provide: MODEL_APPLY_PORT, useFactory: () => collabApplyPortFromEnv(process.env) ?? null }] })
export class ModelCheckpointsModule {}
