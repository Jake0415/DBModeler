import { Module } from '@nestjs/common';
import { CatalogService } from '../catalog/catalog.service.js';
import { AreaDocKeyLocks } from './area-doc-lock.js';
import { AREA_DOC_PORT, AreaDocPortRef, areaDocPortFromEnv } from './area-doc.port.js';
import { AreasController as AreaLifeController } from './area-life.controller.js';
import { AreaLifeService } from './area-life.service.js';

/**
 * 업무 영역 정리(T-P6-202). 작업본 포트 연결 자리는 여기 한 곳(D-185 ③) — areaDocPortFromEnv: COLLAB_RPC_URL이 있으면 collab 실제 포트(T-P6-303 · D-186), 없으면 null(503 area_doc_pending).
 * CatalogService는 상태 없는 판정 · 쓰기 도우미(catalog 모듈과 같은 클래스를 이 모듈에도 둔다).
 */
@Module({
  controllers: [AreaLifeController],
  // AreaDocKeyLocks — 작업본 일 키 잠금 전용 작은 풀(요청 풀과 따로 — TP6303-RR1-03). 만드는 순간의 DATABASE_URL을 쓴다
  providers: [
    CatalogService, AreaLifeService, { provide: AREA_DOC_PORT, useFactory: () => new AreaDocPortRef(areaDocPortFromEnv()) },
    { provide: AreaDocKeyLocks, useFactory: () => new AreaDocKeyLocks() },
  ],
  exports: [AreaLifeService],
})
export class AreaLifeModule {}
