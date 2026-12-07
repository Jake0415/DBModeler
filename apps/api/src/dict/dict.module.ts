import { Module } from '@nestjs/common';
import { DictionaryController } from './dict.controller.js';
import { DictCheckService } from './dict-check.service.js';
import { DictService } from './dict.service.js';

/** 표준 사전 조회(읽기만, T-P2-102) — 검색 · 상세 · 공통표준 판 목록 + 신청 미리 검사 · 변경 내역(T-P2-202b). 신청 · 반영(쓰기)은 approvals */
@Module({ controllers: [DictionaryController], providers: [DictService, DictCheckService] })
export class DictModule {}
