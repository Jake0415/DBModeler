import { Module } from '@nestjs/common';
import { ModelEntitiesController, ModelRefsController } from './cross-area.controller.js';
import { CrossAreaService } from './cross-area.service.js';
import { MODEL_MOVE_PORT } from './move-port.js';

/**
 * 영역 넘나들기(T-P5-102) — 엔터티 다른 영역으로 옮기기(ERD-06) · 참조 가져오기 후보.
 * 문서 반영 collab 이음매(MODEL_MOVE_PORT — D-161)는 103의 collab move 종류가 붙을 때 등록한다. 지금은 없음(null) — 옮기기 실행은 판정을 모두 지난 뒤
 * 409 CONFLICT_STATE(collab_apply_pending, 엑셀 기존 영역 적용과 같은 D-038 선례).
 */
@Module({ controllers: [ModelEntitiesController, ModelRefsController], providers: [CrossAreaService, { provide: MODEL_MOVE_PORT, useValue: null }] })
export class CrossAreaModule {}
