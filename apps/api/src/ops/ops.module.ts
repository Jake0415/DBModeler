import { Module } from '@nestjs/common';
import { OpsProbe } from './ops-probe.js';
import { OpsController } from './ops.controller.js';
import { OpsService } from './ops.service.js';

/** 시스템 상태(SC-OPS · T-P6-201). 서비스 준비 상태 묻기(OpsProbe)는 OPS_READYZ_URLS(만드는 순간의 환경 값) — 시험은 바꿔 끼운다 */
@Module({
  controllers: [OpsController],
  providers: [OpsService, { provide: OpsProbe, useFactory: () => new OpsProbe() }],
})
export class OpsModule {}
