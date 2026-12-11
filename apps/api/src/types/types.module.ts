import { Module } from '@nestjs/common';
import { TypeRequestsController, TypesController } from './types.controller.js';
import { TypeRequestsService } from './type-requests.service.js';
import { TypesService } from './types.service.js';

/** 데이터 타입 · 타입 추가 요청(T-P3-402) */
@Module({ controllers: [TypesController, TypeRequestsController], providers: [TypesService, TypeRequestsService] })
export class TypesModule {}
