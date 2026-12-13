import { Module } from '@nestjs/common';
import { ApprovalsModule } from '../approvals/approvals.module.js';
import { DictBaselinesController, DictBatchesController, DictExportsController, DictReadinessController } from './dict-batch.controller.js';
import { DictBatchFilesService, DictUploadReceiver } from './dict-batch-files.js';
import { DictBatchService } from './dict-batch.service.js';

/**
 * 사전 엑셀 일괄(T-P3-103) — 올리기 · 묶음 조회 · 행 쪽 · 열 매핑 · 보정 · 계획 · 신청 · 다시 검증 · 바구니 · 버리기 · 묶음 파일 · 편집용 내려받기.
 * 읽기 · 판정은 worker(T-P3-102, outbox intake.read), 결재 문서는 approvals 공개 명령(ApprovalsService.createDict — 같은 트랜잭션).
 * multipart 해석기는 앱 조립(configureApp)에서 한 번 등록 — 이 경로의 한도(20MB)는 DictUploadReceiver가 req.parts 호출로 정한다.
 */
@Module({ imports: [ApprovalsModule], controllers: [DictBatchesController, DictExportsController, DictBaselinesController, DictReadinessController], providers: [DictBatchService, DictBatchFilesService, DictUploadReceiver] })
export class DictBatchModule {}
