import { Module } from '@nestjs/common';
import { ModelController } from './entity-library.controller.js';
import { EntityLibraryService } from './entity-library.service.js';
import { LIB_FLAG_PORT, libFlagPortFromEnv } from './lib-flag.port.js';

/** 공통 엔터티 라이브러리(T-P5-404). lib 칸 쓰기 포트는 collab 주소(COLLAB_RPC_URL)가 있을 때만 — 없으면 쓰기 503 SERVER_UNAVAILABLE */
@Module({ controllers: [ModelController], providers: [EntityLibraryService, { provide: LIB_FLAG_PORT, useFactory: () => libFlagPortFromEnv() }] })
export class EntityLibraryModule {}
