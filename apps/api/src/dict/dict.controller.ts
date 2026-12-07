import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiBody, ApiOkResponse, ApiOperation, ApiParam, ApiQuery } from '@nestjs/swagger';
import type { Actor } from '@neodb/domain';
import { Can, CurrentActor } from '../auth/guards.js';
import { Errors } from '../common/error-meta.js';
import { ref } from '../openapi/schemas.js';
import { DictService } from './dict.service.js';
import { DictCheckService } from './dict-check.service.js';
import { DICT_CHANGES_OPS as COPS } from './dict-changes-contract.js';
import { parseItemParams, parseSearchQuery } from './dict.query.js';
import { DICT_OPS } from './dict-ops.js';

/**
 * 표준 사전 조회(T-P2-102) — 통합 검색(SC-10) · 항목 상세 · 공통표준 판 목록. 계약 조각 packages/api-client/contract/fragments/dict.openapi.json 그대로.
 * 권한: 셋 모두 dict.view(PERMS 역할 * — 로그인한 모든 계정). 가드(@Can) + 서비스 실행 직전 재검사(canUser).
 */
@Controller('dictionary')
export class DictionaryController {
  constructor(private readonly dict: DictService, private readonly checks: DictCheckService) {}

  // 신청 미리 검사(T-P2-202b, D-036) — 계약 조각 dict-changes.openapi.json. 읽기만(감사 · 멱등 없음), 200
  @Can('dict.request')
  @Errors('FORBIDDEN_STALE_PERMISSION', 'VALIDATION_FORMAT', 'VALIDATION_MALFORMED', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['dictionary'], summary: COPS.dictionaryCheckItems.summary, description: COPS.dictionaryCheckItems.description })
  @ApiBody({ schema: ref('DictCheckRequest') })
  @ApiOkResponse({ description: '항목마다 검사 결과(요청 순서 그대로)', schema: ref('DictCheckResult') })
  @HttpCode(200)
  @Post('check')
  checkItems(@CurrentActor() me: Actor, @Body() body: unknown) {
    return this.checks.check(me, body);
  }

  // 변경 내역(SC-16, T-P2-202b) — dict.view(로그인한 모든 계정)
  @Can('dict.view')
  @Errors('VALIDATION_FORMAT', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['dictionary'], summary: COPS.dictionaryListChanges.summary, description: COPS.dictionaryListChanges.description })
  @ApiQuery(COPS.dictionaryListChanges.params.q)
  @ApiQuery(COPS.dictionaryListChanges.params.act)
  @ApiQuery(COPS.dictionaryListChanges.params.per)
  @ApiQuery(COPS.dictionaryListChanges.params.page)
  @ApiQuery(COPS.dictionaryListChanges.params.limit)
  @ApiOkResponse({ description: '변경 내역 한 쪽', schema: ref('DictChangePage') })
  @Get('changes')
  listChanges(@CurrentActor() me: Actor, @Query() query: Record<string, unknown>) {
    return this.checks.listChanges(me, query ?? {});
  }

  @Can('dict.view')
  @Errors('VALIDATION_FORMAT', 'VALIDATION_MALFORMED')
  @ApiOperation({ tags: ['dictionary'], summary: DICT_OPS.search.summary, description: DICT_OPS.search.description })
  @ApiQuery(DICT_OPS.search.params.q)
  @ApiQuery(DICT_OPS.search.params.kind)
  @ApiQuery(DICT_OPS.search.params.src)
  @ApiQuery(DICT_OPS.search.params.page)
  @ApiQuery(DICT_OPS.search.params.limit)
  @ApiQuery(DICT_OPS.search.params.cursor)
  @ApiOkResponse({ description: '검색 결과 한 쪽', schema: ref('DictSearchPage') })
  @Get('search')
  searchItems(@CurrentActor() me: Actor, @Query() query: Record<string, unknown>) {
    return this.dict.search(me, parseSearchQuery(query));
  }

  @Can('dict.view')
  @ApiOperation({ tags: ['dictionary'], summary: DICT_OPS.editions.summary, description: DICT_OPS.editions.description })
  @ApiOkResponse({ description: '공통표준 판 목록', schema: ref('CommonEditionList') })
  @Get('common-editions')
  listCommonEditions(@CurrentActor() me: Actor) {
    return this.dict.listCommonEditions(me);
  }

  @Can('dict.view')
  @Errors('VALIDATION_FORMAT', 'NOT_FOUND')
  @ApiOperation({ tags: ['dictionary'], summary: DICT_OPS.item.summary, description: DICT_OPS.item.description })
  @ApiParam(DICT_OPS.item.params.kind)
  @ApiParam(DICT_OPS.item.params.id)
  @ApiOkResponse({ description: '항목 상세', schema: ref('DictItemDetail') })
  @Get(':kind/:id')
  getItem(@CurrentActor() me: Actor, @Param('kind') kind: string, @Param('id') id: string) {
    const p = parseItemParams(kind, id);
    return this.dict.getItem(me, p.kind, p.id);
  }
}
