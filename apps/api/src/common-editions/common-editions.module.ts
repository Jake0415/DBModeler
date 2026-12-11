import { Module } from '@nestjs/common';
import { ApprovalsModule } from '../approvals/approvals.module.js';
import { CommonBatchesController, CommonEditionsController } from './common-editions.controller.js';
import { EditionUploadReceiver } from './common-editions-files.js';
import { CommonEditionsService } from './common-editions.service.js';
import { CommonEditionItemsService } from './editions.service.js';

/** 공통표준 새 판(T-P3-602a) — 읽기 · 비교 · 반영은 worker, 결재 문서는 approvals 공개 명령(createCommon) */
@Module({ imports: [ApprovalsModule], controllers: [CommonBatchesController, CommonEditionsController], providers: [CommonEditionsService, CommonEditionItemsService, EditionUploadReceiver] })
export class CommonEditionsModule {}
