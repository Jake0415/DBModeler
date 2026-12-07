import { Module } from '@nestjs/common';
import { DictionaryController } from './dict.controller.js';
import { DictService } from './dict.service.js';

/** 표준 사전 조회(읽기만, T-P2-102) — 검색 · 상세 · 공통표준 판 목록. 신청 · 반영(쓰기)은 T-P2-201 */
@Module({ controllers: [DictionaryController], providers: [DictService] })
export class DictModule {}
