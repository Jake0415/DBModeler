import { Module } from '@nestjs/common';
import { CatalogService } from '../catalog/catalog.service.js';
import { AREA_DOC_PORT, AreaDocPortRef, areaDocPortFromEnv } from './area-doc.port.js';
import { AreasController as AreaLifeController } from './area-life.controller.js';
import { AreaLifeService } from './area-life.service.js';

/**
 * 업무 영역 정리(T-P6-202). 작업본 포트 연결 자리는 여기 한 곳(D-185 ③) — T-P6-303이 areaDocPortFromEnv를 실제 collab 포트로 바꾼다.
 * CatalogService는 상태 없는 판정 · 쓰기 도우미(catalog 모듈과 같은 클래스를 이 모듈에도 둔다).
 */
@Module({
  controllers: [AreaLifeController],
  providers: [CatalogService, AreaLifeService, { provide: AREA_DOC_PORT, useFactory: () => new AreaDocPortRef(areaDocPortFromEnv()) }],
  exports: [AreaLifeService],
})
export class AreaLifeModule {}
