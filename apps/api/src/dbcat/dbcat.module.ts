import { Module } from '@nestjs/common';
import { ModelImportsModule } from '../model-imports/model-imports.module.js';
import { DbcatCollectService } from './dbcat-collect.service.js';
import { DbcatController } from './dbcat.controller.js';
import { DbcatImportService } from './dbcat-import.service.js';
import { DbcatMatchService } from './dbcat-match.service.js';
import { DbcatSourcesService } from './dbcat-sources.service.js';
import { DBCAT_COLLECT_SCOPE, DbcatUploadReceiver, type DbcatCollectScope } from './dbcat-upload.js';

/**
 * DB 카탈로그(T-P5-203 C1 · 204 C2 · 209 C3). 가져오기(C3 §3)는 model-imports 모듈의 공개 서비스(ModelImportsService.importFromDbcat)로 쓴다 —
 * 다른 모듈의 표를 직접 쓰지 않는다.
 */
@Module({
  imports: [ModelImportsModule],
  controllers: [DbcatController],
  providers: [DbcatSourcesService, DbcatCollectService, DbcatMatchService, DbcatImportService, DbcatUploadReceiver,
    // 받기 가드의 원천 범위 판정(F-1705) — 수집 서비스의 assertCollectScope 그대로
    { provide: DBCAT_COLLECT_SCOPE, inject: [DbcatCollectService], useFactory: (s: DbcatCollectService): DbcatCollectScope => (actor, id) => s.assertCollectScope(actor, id) }],
})
export class DbcatModule {}
