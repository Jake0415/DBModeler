import { Module } from '@nestjs/common';
import { DB } from '../common/db.provider.js';
import { collabMovePortFromEnv } from './collab-move.client.js';
import { ModelEntitiesController, ModelRefsController } from './cross-area.controller.js';
import { CrossAreaService } from './cross-area.service.js';
import { MODEL_MOVE_PORT } from './move-port.js';

@Module({ controllers: [ModelEntitiesController, ModelRefsController], providers: [CrossAreaService,
  { provide: MODEL_MOVE_PORT, useFactory: collabMovePortFromEnv, inject: [DB] }] })
export class CrossAreaModule {}
