import { Module } from '@nestjs/common';
import { DbcatCollectService } from './dbcat-collect.service.js';
import { DbcatController } from './dbcat.controller.js';
import { DbcatMatchService } from './dbcat-match.service.js';
import { DbcatSourcesService } from './dbcat-sources.service.js';
import { DbcatUploadReceiver } from './dbcat-upload.js';

/**
 * DB 카탈로그 C1(T-P5-203) · C2(T-P5-204) — 자기 표(dbcat 스키마)만 쓴다. 시스템 상태 · 실행자 · 모델(확정본 · 작업본) · 사전은 읽기만
 * (catalog · iam · model · dict 표 — 모델 기준 고르기는 outputs resolveBasis 하나)
 */
@Module({ controllers: [DbcatController], providers: [DbcatSourcesService, DbcatCollectService, DbcatMatchService, DbcatUploadReceiver] })
export class DbcatModule {}
