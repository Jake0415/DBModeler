import { Module } from '@nestjs/common';
import { DictionaryController } from './dict.controller.js';
import { DictCheckService } from './dict-check.service.js';
import { DictHistoryService } from './dict-history.service.js';
import { DictCompareService } from './dict-compare.service.js';
import { DictPurgeService } from './dict-purge.service.js';
import { DictRelatedService } from './dict-related.service.js';
import { DictService } from './dict.service.js';
import { DomainClassesController, DomainGroupsController } from './domain-groups.controller.js';
import { DomainGroupsService } from './domain-groups.service.js';

/** 표준 사전 조회(읽기만, T-P2-102) — 검색 · 상세 · 공통표준 판 목록 + 신청 미리 검사 · 변경 내역(T-P2-202b) + 영구 삭제 · 연관 재진단(T-P3-202b). 신청 · 반영(쓰기)은 approvals */
@Module({ controllers: [DictionaryController, DomainGroupsController, DomainClassesController], providers: [DomainGroupsService, DictService, DictCheckService, DictHistoryService, DictPurgeService, DictRelatedService, DictCompareService] })
export class DictModule {}
