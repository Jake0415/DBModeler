import { Module } from '@nestjs/common';
import { MODEL_APPLY_PORT } from '../model-imports/apply.js';
import { collabApplyPortFromEnv } from '../model-imports/collab-apply.client.js';
import { JudgeProjectionController, StdAlignController } from './std-align.controller.js';
import { StdAlignService } from './std-align.service.js';

/**
 * 표준 맞추기(T-P2-503b) — 목록 · 미리보기 · 적용 · 이름 판정 · 투영 재구축 요청.
 * 적용의 collab 이음매(MODEL_APPLY_PORT — 403b 어댑터 그대로)는 collab 주소(COLLAB_RPC_URL)가 있을 때만. 없으면 적용은 409 CONFLICT_STATE(collab_apply_pending).
 */
@Module({ controllers: [StdAlignController, JudgeProjectionController], providers: [StdAlignService, { provide: MODEL_APPLY_PORT, useFactory: () => collabApplyPortFromEnv(process.env) ?? null }] })
export class StdAlignModule {}
