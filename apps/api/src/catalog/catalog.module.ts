import { Module } from '@nestjs/common';
import { AuditService } from '../common/audit.service.js';
import { AreasController, CatalogController, TypesController } from './catalog.controller.js';
import { CatalogService } from './catalog.service.js';

/** catalog(T-P2-404) — 시스템 · 업무 영역 · 명명 템플릿 · 시스템 타입 매핑. 감사는 같은 트랜잭션(AuditService — 상태 없는 쓰기 도우미) */
@Module({ controllers: [CatalogController, AreasController, TypesController], providers: [CatalogService, AuditService] })
export class CatalogModule {}
