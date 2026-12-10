import { Module } from '@nestjs/common';
import { SearchController } from './search.controller.js';
import { SearchService } from './search.service.js';

/** search(T-P3-014a) — 전체 검색(Ctrl+K). 자기 표는 없다: 결재 문서 열람 조건 · 판정 투영을 읽기만 한다 */
@Module({ controllers: [SearchController], providers: [SearchService] })
export class SearchModule {}
