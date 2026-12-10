import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiQuery } from '@nestjs/swagger';
import type { Actor } from '@neodb/domain';
import { Can, CurrentActor } from '../auth/guards.js';
import { Errors } from '../common/error-meta.js';
import { ref } from '../openapi/schemas.js';
import { SEARCH_OPS } from './search-contract.js';
import { SearchService } from './search.service.js';

const OP = SEARCH_OPS.searchGlobal;
const P = OP.params as unknown as Record<'q' | 'group' | 'limit' | 'cursor', never>;

/** 전체 검색(T-P3-014a) — 계약 조각 search.openapi.json 그대로(operationId searchGlobal). 가드 model.view + 서비스 재검사 */
@Controller('search')
export class SearchController {
  constructor(private readonly svc: SearchService) {}

  @Can('model.view')
  @Errors('VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['search'], summary: OP.summary, description: OP.description })
  @ApiQuery(P.q)
  @ApiQuery(P.group)
  @ApiQuery(P.limit)
  @ApiQuery(P.cursor)
  @ApiOkResponse({ description: OP.ok.description, schema: ref('GlobalSearchResult') })
  @Get()
  global(@CurrentActor() me: Actor, @Query() q: Record<string, unknown>) {
    return this.svc.global(me, q ?? {});
  }
}
