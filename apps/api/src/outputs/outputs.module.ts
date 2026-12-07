import { Module } from '@nestjs/common';
import { ExportsController } from './exports.controller.js';
import { ExportsService } from './exports.service.js';
import { OutputsController } from './outputs.controller.js';
import { OutputsService } from './outputs.service.js';

/**
 * 산출물(T-P2-702) — DDL 미리보기 · 게이트 B · 내려받기(.sql) · 준수율 · 테이블 정의서(xlsx — worker가 만든다) · 산출물 기록 · 내려받기 감사.
 * 기준 사본 고르기 · 열람 판정은 basis.ts 한 곳(조회 · 게이트 · 준수율 · 내려받기 · 만들기 공용).
 */
@Module({ controllers: [OutputsController, ExportsController], providers: [OutputsService, ExportsService] })
export class OutputsModule {}
