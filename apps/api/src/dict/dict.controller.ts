import { Body, Controller, Get, Headers, HttpCode, Param, Post, Query, Req, Res } from '@nestjs/common';
import { ApiBody, ApiHeader, ApiOkResponse, ApiOperation, ApiParam, ApiQuery, ApiResponse } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Actor } from '@neodb/domain';
import { Can, CurrentActor } from '../auth/guards.js';
import { Errors } from '../common/error-meta.js';
import { ref } from '../openapi/schemas.js';
import { DictService } from './dict.service.js';
import { DictCheckService } from './dict-check.service.js';
import { DICT_CHANGES_OPS as COPS } from './dict-changes-contract.js';
import { DICT_CHECK_CONTEXT_OPS as XOPS } from './dict-check-context-contract.js';
import { DICT_PUBLISH_OPS as POPS } from './dict-publish-contract.js';
import { CODES_OPS as GOPS } from './codes-contract.js';
import { DictHistoryService } from './dict-history.service.js';
import { DictCompareService } from './dict-compare.service.js';
import { DICT_COMPARE_OPS as MOPS } from './dict-compare-contract.js';
import { DictPurgeService } from './dict-purge.service.js';
import { DictRelatedService } from './dict-related.service.js';
import { parseItemParams, parseItemVer, parseSearchQuery } from './dict.query.js';
import { DICT_VERSION_OPS as VOPS } from './dict-version-contract.js';
import { XLSX_TYPE } from '../dict-batch/xlsx-write.js';
import { DICT_OPS } from './dict-ops.js';

/**
 * 표준 사전 조회(T-P2-102) — 통합 검색(SC-10) · 항목 상세 · 공통표준 판 목록. 계약 조각 packages/api-client/contract/fragments/dict.openapi.json 그대로.
 * 권한: 셋 모두 dict.view(PERMS 역할 * — 로그인한 모든 계정). 가드(@Can) + 서비스 실행 직전 재검사(canUser).
 */
@Controller('dictionary')
export class DictionaryController {
  constructor(
    private readonly dict: DictService, private readonly checks: DictCheckService,
    private readonly history: DictHistoryService, private readonly purges: DictPurgeService, private readonly rel: DictRelatedService,
    private readonly compares: DictCompareService,
  ) {}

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

  // 검사 문맥(T-P2-G6F14 계약 · G6F11 구현) — 계약 조각 dict-check-context.openapi.json. 읽기만, ETag · If-None-Match → 304
  @Can('dict.request')
  @Errors('FORBIDDEN_STALE_PERMISSION', 'FORBIDDEN_SCOPE', 'VALIDATION_FORMAT', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['dictionary'], summary: XOPS.dictionaryGetCheckContext.summary, description: XOPS.dictionaryGetCheckContext.description })
  @ApiQuery(XOPS.dictionaryGetCheckContext.params.system)
  @ApiHeader({ name: 'If-None-Match', required: false, description: '직전 응답의 ETag — 같으면 304(본문 없음)', schema: { type: 'string' } })
  @ApiOkResponse({ description: XOPS.dictionaryGetCheckContext.ok, schema: ref('DictCheckContext'), headers: XOPS.dictionaryGetCheckContext.headers })
  @ApiResponse({ status: 304, description: XOPS.dictionaryGetCheckContext.notModified, headers: { ETag: { description: '지금 ETag(요청과 같음)', schema: { type: 'string' } } } })
  @Get('check-context')
  async getCheckContext(
    @CurrentActor() me: Actor, @Query() query: Record<string, unknown>, @Headers('if-none-match') ifNoneMatch: string | undefined,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const r = await this.checks.checkContext(me, query ?? {}, ifNoneMatch);
    void reply.header('ETag', r.etag).header('Cache-Control', 'private, no-cache');
    if (r.body === null) { void reply.status(304); return undefined; }
    return r.body;
  }

  // 변경 내역(SC-16, T-P2-202b) — dict.view(로그인한 모든 계정)
  @Can('dict.view')
  @Errors('VALIDATION_FORMAT', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['dictionary'], summary: COPS.dictionaryListChanges.summary, description: COPS.dictionaryListChanges.description })
  @ApiQuery(COPS.dictionaryListChanges.params.q)
  @ApiQuery(COPS.dictionaryListChanges.params.act)
  @ApiQuery(COPS.dictionaryListChanges.params.per)
  @ApiQuery(COPS.dictionaryListChanges.params.pub)
  @ApiQuery(COPS.dictionaryListChanges.params.page)
  @ApiQuery(COPS.dictionaryListChanges.params.limit)
  @ApiOkResponse({ description: '변경 내역 한 쪽', schema: ref('DictChangePage') })
  @Get('changes')
  listChanges(@CurrentActor() me: Actor, @Query() query: Record<string, unknown>) {
    return this.history.list(me, query ?? {});
  }

  // 사전 시점 비교(T-P5-301 · SC-16 W2) — dict.view. a ≥ b는 200 + why(화면 경고 띠), 틀린 시점 값은 400
  @Can('dict.view')
  @Errors('VALIDATION_FORMAT', 'VALIDATION_MALFORMED', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['dictionary'], summary: MOPS.dictionaryCompareChanges.summary, description: MOPS.dictionaryCompareChanges.description })
  @ApiQuery(MOPS.dictionaryCompareChanges.params.a)
  @ApiQuery(MOPS.dictionaryCompareChanges.params.b)
  @ApiOkResponse({ description: '비교 결과', schema: ref('DictCompareResult') })
  @Get('changes/compare')
  compareChanges(@CurrentActor() me: Actor, @Query() query: Record<string, unknown>) {
    return this.compares.compare(me, query ?? {});
  }

  // 사전 시점 비교 내려받기(T-P5-301 · BH-dict-history-027) — 내려받을 때마다 감사, 감사를 남긴 뒤에만 파일을 준다
  @Can('dict.view')
  @Errors('FORBIDDEN_STALE_PERMISSION', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'CONFLICT_STATE', 'SERVER_AUDIT_FAILED')
  @ApiOperation({ tags: ['dictionary'], summary: MOPS.dictionaryDownloadCompare.summary, description: MOPS.dictionaryDownloadCompare.description })
  @ApiBody({ schema: ref('DictCompareDownload') })
  @ApiOkResponse({ description: MOPS.dictionaryDownloadCompare.ok.description, headers: MOPS.dictionaryDownloadCompare.ok.headers as never, content: MOPS.dictionaryDownloadCompare.ok.content as never })
  @HttpCode(200)
  @Post('changes/compare/download')
  async downloadCompare(@CurrentActor() me: Actor, @Body() body: unknown, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const f = await this.compares.download(me, body, req.ip ?? null);
    void reply.header('Content-Type', 'text/csv; charset=utf-8').header('Content-Disposition', f.disposition).header('Cache-Control', 'no-store');
    return f.body;
  }

  // 변경 내역 내려받기(T-P3-202b) — 감사를 남긴 뒤에만 파일을 준다
  @Can('dict.view')
  @Errors('VALIDATION_FORMAT', 'SERVER_AUDIT_FAILED', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['dictionary'], summary: POPS.dictionaryExportChanges.summary, description: POPS.dictionaryExportChanges.description })
  @ApiQuery(POPS.dictionaryExportChanges.params.q)
  @ApiQuery(POPS.dictionaryExportChanges.params.act)
  @ApiQuery(POPS.dictionaryExportChanges.params.per)
  @ApiOkResponse({ description: POPS.dictionaryExportChanges.ok.description, headers: POPS.dictionaryExportChanges.ok.headers as never, content: POPS.dictionaryExportChanges.ok.content as never })
  @Get('changes/export')
  async exportChanges(@CurrentActor() me: Actor, @Query() query: Record<string, unknown>, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const f = await this.history.exportCsv(me, query ?? {}, req.ip ?? null);
    void reply.header('Content-Type', 'text/csv; charset=utf-8').header('Content-Disposition', f.disposition).header('Cache-Control', 'no-store');
    return f.body;
  }

  // 사전 항목 한 버전 엑셀(T-P3-056 · BH-dictionary-086) — 권한 · 404는 상세와 같고, 감사를 남긴 뒤에만 파일을 준다
  @Can('dict.view')
  @Errors('NOT_FOUND', 'VALIDATION_FORMAT', 'SERVER_AUDIT_FAILED', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['dictionary'], summary: VOPS.dictionaryExportVersion.summary, description: VOPS.dictionaryExportVersion.description })
  @ApiParam(VOPS.dictionaryExportVersion.params.kind as never)
  @ApiParam(VOPS.dictionaryExportVersion.params.id)
  @ApiParam(VOPS.dictionaryExportVersion.params.ver)
  @ApiOkResponse({ description: VOPS.dictionaryExportVersion.ok.description, headers: VOPS.dictionaryExportVersion.ok.headers as never, content: VOPS.dictionaryExportVersion.ok.content as never })
  @Get(':kind/:id/versions/:ver/xlsx')
  async exportVersion(@CurrentActor() me: Actor, @Param('kind') kind: string, @Param('id') id: string, @Param('ver') ver: string, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const p = parseItemParams(kind, id);
    const f = await this.dict.exportVersion(me, p.kind, p.id, parseItemVer(ver), req.ip ?? null);
    void reply.header('Content-Type', XLSX_TYPE).header('Content-Disposition', f.disposition).header('Cache-Control', 'no-store');
    return f.body;
  }

  // 영구 삭제 로그(T-P3-202b)
  @Can('dict.purge', 'audit.view')
  @Errors('FORBIDDEN_STALE_PERMISSION', 'VALIDATION_FORMAT', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['dictionary'], summary: POPS.dictionaryListPurged.summary, description: POPS.dictionaryListPurged.description })
  @ApiQuery(POPS.dictionaryListPurged.params.cursor)
  @ApiQuery(POPS.dictionaryListPurged.params.limit)
  @ApiOkResponse({ description: POPS.dictionaryListPurged.ok.description, schema: ref('PurgeLogPage') })
  @Get('purge-log')
  listPurged(@CurrentActor() me: Actor, @Query() query: Record<string, unknown>) {
    return this.purges.log(me, query ?? {});
  }

  @Can('dict.view')
  @Errors('VALIDATION_FORMAT', 'VALIDATION_MALFORMED')
  @ApiOperation({ tags: ['dictionary'], summary: DICT_OPS.search.summary, description: DICT_OPS.search.description })
  @ApiQuery(DICT_OPS.search.params.q)
  @ApiQuery(DICT_OPS.search.params.kind)
  @ApiQuery(DICT_OPS.search.params.src)
  @ApiQuery(DICT_OPS.search.params.match)
  @ApiQuery(DICT_OPS.search.params.st)
  @ApiQuery(DICT_OPS.search.params.dg)
  @ApiQuery(DICT_OPS.search.params.fscope)
  @ApiQuery(DICT_OPS.search.params.fcha)
  @ApiQuery(DICT_OPS.search.params.since)
  @ApiQuery(DICT_OPS.search.params.flen)
  @ApiQuery(DICT_OPS.search.params.fdom)
  @ApiQuery(DICT_OPS.search.params.disc)
  @ApiQuery(DICT_OPS.search.params.sort)
  @ApiQuery(DICT_OPS.search.params.org)
  @ApiQuery(DICT_OPS.search.params.part)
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

  // 모델 컬럼의 코드 그룹 후보(T-P3-902) — 계약 조각 codes.openapi.json
  @Can('dict.view')
  @Errors('VALIDATION_FORMAT', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['dictionary'], summary: GOPS.dictionaryListCodeGroups.summary, description: GOPS.dictionaryListCodeGroups.description })
  @ApiQuery(GOPS.dictionaryListCodeGroups.params.system)
  @ApiQuery(GOPS.dictionaryListCodeGroups.params.domain)
  @ApiQuery(GOPS.dictionaryListCodeGroups.params.term)
  @ApiQuery(GOPS.dictionaryListCodeGroups.params.q)
  @ApiOkResponse({ description: '후보', schema: ref('CodeGroupList') })
  @Get('code-groups')
  listCodeGroups(@CurrentActor() me: Actor, @Query() query: Record<string, unknown>) {
    return this.dict.listCodeGroups(me, query ?? {});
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

  // 영구 삭제 · 연관 재진단(T-P3-202b) — 계약 조각 dict-publish.openapi.json
  @Can('dict.purge')
  @Errors('FORBIDDEN_STALE_PERMISSION', 'NOT_FOUND', 'VALIDATION_FORMAT', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['dictionary'], summary: POPS.dictionaryCheckPurge.summary, description: POPS.dictionaryCheckPurge.description })
  @ApiParam(POPS.dictionaryCheckPurge.params.kind as never)
  @ApiParam(POPS.dictionaryCheckPurge.params.id)
  @ApiOkResponse({ description: POPS.dictionaryCheckPurge.ok.description, headers: POPS.dictionaryCheckPurge.ok.headers as never, schema: ref('PurgeCheck') })
  @Get(':kind/:id/purge')
  async checkPurge(@CurrentActor() me: Actor, @Param('kind') kind: string, @Param('id') id: string, @Res({ passthrough: true }) reply: FastifyReply) {
    const p = parseItemParams(kind, id);
    const r = await this.purges.check(me, p.kind, p.id);
    void reply.header('ETag', String(r.ver));
    return r;
  }

  @Can('dict.purge')
  @Errors('FORBIDDEN_STALE_PERMISSION', 'SERVER_AUDIT_FAILED', 'VALIDATION_REQUIRED_INPUT', 'NOT_FOUND', 'CONFLICT_STALE_REVISION', 'CONFLICT_STATE', 'VALIDATION_FORMAT', 'VALIDATION_MALFORMED', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['dictionary'], summary: POPS.dictionaryPurge.summary, description: POPS.dictionaryPurge.description })
  @ApiParam(POPS.dictionaryPurge.params.kind as never)
  @ApiParam(POPS.dictionaryPurge.params.id)
  @ApiHeader(POPS.dictionaryPurge.params['If-Match'])
  @ApiBody({ required: true, schema: ref('PurgeRequest') })
  @ApiOkResponse({ description: POPS.dictionaryPurge.ok.description, schema: ref('PurgeLogEntry') })
  @ApiResponse({ status: 409, description: '충돌', schema: ref('PurgeConflict') })
  @HttpCode(200)
  @Post(':kind/:id/purge')
  purge(
    @CurrentActor() me: Actor, @Param('kind') kind: string, @Param('id') id: string, @Headers('if-match') ifMatch: string | undefined, @Body() body: unknown,
    @Req() req: FastifyRequest,
  ) {
    const p = parseItemParams(kind, id);
    return this.purges.purge(me, p.kind, p.id, ifMatch, body, { ip: req.ip ?? null, rev: req.session?.rev ?? null });
  }

  @Can('dict.view')
  @Errors('NOT_FOUND', 'VALIDATION_FORMAT', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['dictionary'], summary: POPS.dictionaryGetRelated.summary, description: POPS.dictionaryGetRelated.description })
  @ApiParam(POPS.dictionaryGetRelated.params.kind as never)
  @ApiParam(POPS.dictionaryGetRelated.params.id)
  @ApiOkResponse({ description: POPS.dictionaryGetRelated.ok.description, schema: ref('DictRelated') })
  @Get(':kind/:id/related')
  getRelated(@CurrentActor() me: Actor, @Param('kind') kind: string, @Param('id') id: string) {
    const p = parseItemParams(kind, id);
    return this.rel.get(me, p.kind, p.id);
  }

  @Can('dict.view')
  @Errors('NOT_FOUND', 'VALIDATION_FORMAT', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['dictionary'], summary: POPS.dictionaryRediagnose.summary, description: POPS.dictionaryRediagnose.description })
  @ApiParam(POPS.dictionaryRediagnose.params.kind as never)
  @ApiParam(POPS.dictionaryRediagnose.params.id)
  @ApiOkResponse({ description: POPS.dictionaryRediagnose.ok.description, schema: ref('DictRelated') })
  @ApiResponse({ status: 409, description: '충돌', schema: ref('ActorConflict') })
  @HttpCode(200)
  @Post(':kind/:id/rediagnose')
  rediagnose(@CurrentActor() me: Actor, @Param('kind') kind: string, @Param('id') id: string) {
    const p = parseItemParams(kind, id);
    return this.rel.rediagnose(me, p.kind, p.id);
  }
}
