import { Module } from '@nestjs/common';
import { DbcatCollectService } from './dbcat-collect.service.js';
import { DbcatController } from './dbcat.controller.js';
import { DbcatSourcesService } from './dbcat-sources.service.js';
import { DbcatUploadReceiver } from './dbcat-upload.js';

/** DB 카탈로그 C1(T-P5-203) — 자기 표(dbcat 스키마)만 쓴다. 시스템 상태 · 실행자는 읽기만(catalog · iam 표) */
@Module({ controllers: [DbcatController], providers: [DbcatSourcesService, DbcatCollectService, DbcatUploadReceiver] })
export class DbcatModule {}
