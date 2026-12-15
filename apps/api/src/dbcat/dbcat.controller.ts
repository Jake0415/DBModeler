import { Body, Controller, Delete, Get, Headers, HttpCode, Param, Patch, Post, Put, Query, Req, Res, UseFilters, UseGuards } from '@nestjs/common';
import {
  ApiAcceptedResponse, ApiBody, ApiConsumes, ApiCreatedResponse, ApiHeader, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiParam, ApiProduces, ApiQuery,
} from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Actor } from '@neodb/domain';
import { Can, CurrentActor } from '../auth/guards.js';
import { Errors } from '../common/error-meta.js';
import { IdempotencyScope } from '../common/idempotency.interceptor.js';
import { ref } from '../openapi/schemas.js';
import { DBCAT_OPS as OPS } from './dbcat-contract.js';
import { DbcatCollectService } from './dbcat-collect.service.js';
import { ArchiveDenyFilter, ImportDenyFilter } from './dbcat-deny.filter.js';
import { DbcatImportService } from './dbcat-import.service.js';
import { DbcatMatchService } from './dbcat-match.service.js';
import { DbcatSourcesService } from './dbcat-sources.service.js';
import { DbcatUploadReceiver, uploadOfDbcat } from './dbcat-upload.js';
import type { WriteOrigin } from './dbcat-access.js';

/** 쓰기 요청의 출처 — 감사 IP와 이 요청 세션의 rev(잠근 뒤 실행자 재확인) */
const origin = (req: FastifyRequest): WriteOrigin => ({ ip: req.ip ?? null, rev: req.session?.rev ?? null });
/** 원천 rev를 ETag로(api-client가 다음 변경 요청의 If-Match로 쓴다) */
const withEtag = async <T extends { rev: number }>(reply: FastifyReply, p: Promise<T>): Promise<T> => {
  const r = await p;
  void reply.header('ETag', String(r.rev));
  return r;
};
/** 열람 · 수집 · 원천 공통 오류(가드가 더하는 세션 · 권한 오류 밖) */
const VIEW = ['FORBIDDEN_SCOPE', 'NOT_FOUND'] as const;
/** 글 내려받기(CSV는 BOM이 domain 글 안에 있다) — 캐시하지 않는다 */
const download = (reply: FastifyReply, type: 'text/csv' | 'text/plain', f: { text: string; fileName: string }): string => {
  void reply.header('Content-Type', `${type}; charset=utf-8`).header('Content-Disposition', `attachment; filename="${f.fileName}"`).header('Cache-Control', 'no-store');
  return f.text;
};
const WRITE = [...VIEW, 'FORBIDDEN_STALE_PERMISSION', 'SERVER_AUDIT_FAILED', 'DBCAT_WRITE_LOCKED'] as const;
/** 보관 조회 공통 — 권한 없음 403 DBCAT_ARCHIVE_FORBIDDEN(원천 조회보다 먼저) · 보관 원천이 아니면 404 */
const ARCH = ['FORBIDDEN_SCOPE', 'NOT_FOUND', 'VALIDATION_MALFORMED', 'DBCAT_ARCHIVE_FORBIDDEN'] as const;
/** 가져오기 미리보기 · 실행 공통(C3 §5 — D-167 실제 코드) */
const IMPORT = [
  ...VIEW, 'VALIDATION_MALFORMED', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'DBCAT_IMPORT_FORBIDDEN', 'DBCAT_AREA_MISMATCH', 'DBCAT_IMPORT_EMPTY',
  'DBCAT_SNAPSHOT_NOT_LATEST', 'DBCAT_WRITE_LOCKED', 'CONFLICT_STATE', 'LOCK_HELD',
] as const;

/**
 * DB 카탈로그 C1(T-P5-203) — 수집 원천 · 추출 SQL · 파일 올리기 · 미리보기 · 판 저장 · 수집 이력 · 판 비교 · 테이블/컬럼 조회.
 * 계약 조각 packages/api-client/contract/fragments/dbcat.openapi.json 그대로(operationId = dbcat{핸들러}).
 * 권한: 보기 dbcat.view(조회 범위) · 수집 dbcat.collect(담당 시스템, Admin 전체 — CAT-10) · 원천 dbcat.source(Admin · 기관).
 * 가드(@Can) + 서비스가 대상 시스템 범위로 다시 판정 · 쓰기 직전 실행자 재확인 + dbcatWriteGate(시스템 사용 중지 · 삭제 · 원천 수집 중지 = 409 DBCAT_WRITE_LOCKED).
 */
@Controller()
export class DbcatController {
  constructor(
    private readonly sources: DbcatSourcesService, private readonly collect: DbcatCollectService, private readonly c2: DbcatMatchService, private readonly c3: DbcatImportService,
  ) {}

  @Can('dbcat.view')
  @Errors(...VIEW, 'VALIDATION_MALFORMED')
  @ApiOperation({ tags: ['dbcat'], summary: OPS.dbcatListSources.summary, description: OPS.dbcatListSources.description })
  @ApiParam(OPS.dbcatListSources.params.code)
  @ApiOkResponse({ description: '원천 목록 · 시스템 상태 · 표시 판정', schema: ref('DbcatSourceList') })
  @Get('systems/:code/dbcat/sources')
  listSources(@CurrentActor() me: Actor, @Param('code') code: string) {
    return this.sources.list(me, code);
  }

  @Can('dbcat.source')
  @Errors(...WRITE, 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_REQUIRED_SELECT', 'VALIDATION_FORMAT', 'CONFLICT_DUPLICATE')
  @ApiOperation({ tags: ['dbcat'], summary: OPS.dbcatCreateSource.summary, description: OPS.dbcatCreateSource.description })
  @ApiParam(OPS.dbcatCreateSource.params.code)
  @ApiHeader(OPS.dbcatCreateSource.params['Idempotency-Key'])
  @ApiBody({ schema: ref('DbcatSourceCreate') })
  @ApiCreatedResponse({ description: '등록함', schema: ref('DbcatSource') })
  @Post('systems/:code/dbcat/sources')
  createSource(@CurrentActor() me: Actor, @Param('code') code: string, @Body() body: unknown, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return withEtag(reply, this.sources.create(me, code, body, origin(req)));
  }

  @Can('dbcat.source')
  @Errors(...WRITE, 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'CONFLICT_STALE_REVISION')
  @ApiOperation({ tags: ['dbcat'], summary: OPS.dbcatUpdateSource.summary, description: OPS.dbcatUpdateSource.description })
  @ApiParam(OPS.dbcatUpdateSource.params.sourceId)
  @ApiHeader(OPS.dbcatUpdateSource.params['If-Match'])
  @ApiBody({ schema: ref('DbcatSourceUpdate') })
  @ApiOkResponse({ description: '저장함(바뀐 것이 없으면 저장 · 감사 없이 지금 값)', schema: ref('DbcatSource') })
  @Patch('dbcat/sources/:sourceId')
  updateSource(
    @CurrentActor() me: Actor, @Param('sourceId') id: string, @Headers('if-match') ifMatch: string | undefined, @Body() body: unknown,
    @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    return withEtag(reply, this.sources.update(me, id, ifMatch, body, origin(req)));
  }

  @Can('dbcat.source')
  @Errors(...WRITE, 'VALIDATION_REQUIRED_INPUT', 'CONFLICT_STALE_REVISION', 'CONFLICT_STATE')
  @ApiOperation({ tags: ['dbcat'], summary: OPS.dbcatStopSource.summary, description: OPS.dbcatStopSource.description })
  @ApiParam(OPS.dbcatStopSource.params.sourceId)
  @ApiHeader(OPS.dbcatStopSource.params['If-Match'])
  @ApiOkResponse({ description: '수집 중지함', schema: ref('DbcatSource') })
  @HttpCode(200)
  @Post('dbcat/sources/:sourceId/stop')
  stopSource(@CurrentActor() me: Actor, @Param('sourceId') id: string, @Headers('if-match') ifMatch: string | undefined, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return withEtag(reply, this.sources.setStatus(me, id, ifMatch, 'stopped', origin(req)));
  }

  @Can('dbcat.source')
  @Errors(...WRITE, 'VALIDATION_REQUIRED_INPUT', 'CONFLICT_STALE_REVISION', 'CONFLICT_STATE')
  @ApiOperation({ tags: ['dbcat'], summary: OPS.dbcatResumeSource.summary, description: OPS.dbcatResumeSource.description })
  @ApiParam(OPS.dbcatResumeSource.params.sourceId)
  @ApiHeader(OPS.dbcatResumeSource.params['If-Match'])
  @ApiOkResponse({ description: '다시 사용함', schema: ref('DbcatSource') })
  @HttpCode(200)
  @Post('dbcat/sources/:sourceId/resume')
  resumeSource(@CurrentActor() me: Actor, @Param('sourceId') id: string, @Headers('if-match') ifMatch: string | undefined, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return withEtag(reply, this.sources.setStatus(me, id, ifMatch, 'active', origin(req)));
  }

  @Can('dbcat.source')
  @Errors(...WRITE, 'VALIDATION_MALFORMED', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'CONFLICT_STALE_REVISION')
  @ApiOperation({ tags: ['dbcat'], summary: OPS.dbcatSaveExclusions.summary, description: OPS.dbcatSaveExclusions.description })
  @ApiParam(OPS.dbcatSaveExclusions.params.sourceId)
  @ApiHeader(OPS.dbcatSaveExclusions.params['If-Match'])
  @ApiBody({ schema: ref('DbcatExRulesInput') })
  @ApiOkResponse({ description: '성공', schema: ref('DbcatSource'), headers: { ETag: { description: '원천 rev(= If-Match에 보낼 값)', schema: { type: 'string' } } } })
  @Put('dbcat/sources/:sourceId/exclusions')
  saveExclusions(
    @CurrentActor() me: Actor, @Param('sourceId') id: string, @Headers('if-match') ifMatch: string | undefined, @Body() body: unknown,
    @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    return withEtag(reply, this.sources.saveExclusions(me, id, ifMatch, body, origin(req)));
  }

  @Can('dbcat.view')
  @Errors(...VIEW, 'VALIDATION_MALFORMED', 'VALIDATION_FORMAT')
  @ApiOperation({ tags: ['dbcat'], summary: OPS.dbcatGetMatch.summary, description: OPS.dbcatGetMatch.description })
  @ApiParam(OPS.dbcatGetMatch.params.snapshotId)
  @ApiQuery(OPS.dbcatGetMatch.params.basis)
  @ApiOkResponse({ description: '모델 비교', schema: ref('DbcatMatch') })
  @Get('dbcat/snapshots/:snapshotId/match')
  getMatch(@CurrentActor() me: Actor, @Param('snapshotId') id: string, @Query('basis') basis: unknown) {
    return this.c2.match(me, id, basis);
  }

  @Can('dbcat.view')
  @Errors(...VIEW, 'VALIDATION_MALFORMED', 'VALIDATION_FORMAT')
  @ApiOperation({ tags: ['dbcat'], summary: OPS.dbcatExportMatch.summary, description: OPS.dbcatExportMatch.description })
  @ApiParam(OPS.dbcatExportMatch.params.snapshotId)
  @ApiQuery(OPS.dbcatExportMatch.params.basis)
  @ApiProduces('text/csv')
  @ApiOkResponse({ description: '비교 결과 CSV(BOM · 수식 주입 무력화)', schema: { type: 'string' }, headers: { 'Content-Disposition': { description: 'attachment; filename="neodb-model-db-match-<판>-<conf|work>.csv"', schema: { type: 'string' } } } })
  @Get('dbcat/snapshots/:snapshotId/match/export')
  async exportMatch(@CurrentActor() me: Actor, @Param('snapshotId') id: string, @Query('basis') basis: unknown, @Res({ passthrough: true }) reply: FastifyReply) {
    return download(reply, 'text/csv', await this.c2.exportMatch(me, id, basis));
  }

  @Can('dbcat.view')
  @Errors(...VIEW, 'VALIDATION_MALFORMED', 'VALIDATION_FORMAT')
  @ApiOperation({ tags: ['dbcat'], summary: OPS.dbcatExportAlter.summary, description: OPS.dbcatExportAlter.description })
  @ApiParam(OPS.dbcatExportAlter.params.snapshotId)
  @ApiQuery(OPS.dbcatExportAlter.params.basis)
  @ApiProduces('text/plain')
  @ApiOkResponse({ description: 'ALTER 초안(UTF-8, BOM 없음 · 실행하지 않음)', schema: { type: 'string' }, headers: { 'Content-Disposition': { description: 'attachment; filename="neodb-alter-<판>.sql"', schema: { type: 'string' } } } })
  @Get('dbcat/snapshots/:snapshotId/alter')
  async exportAlter(@CurrentActor() me: Actor, @Param('snapshotId') id: string, @Query('basis') basis: unknown, @Res({ passthrough: true }) reply: FastifyReply) {
    return download(reply, 'text/plain', await this.c2.exportAlter(me, id, basis));
  }

  @Can('dbcat.view')
  @Errors(...VIEW, 'VALIDATION_MALFORMED')
  @ApiOperation({ tags: ['dbcat'], summary: OPS.dbcatGetConform.summary, description: OPS.dbcatGetConform.description })
  @ApiParam(OPS.dbcatGetConform.params.snapshotId)
  @ApiOkResponse({ description: '표준 준수', schema: ref('DbcatConform') })
  @Get('dbcat/snapshots/:snapshotId/conform')
  getConform(@CurrentActor() me: Actor, @Param('snapshotId') id: string) {
    return this.c2.conform(me, id);
  }

  @Can('dbcat.view')
  @Errors(...VIEW, 'VALIDATION_MALFORMED')
  @ApiOperation({ tags: ['dbcat'], summary: OPS.dbcatExportConform.summary, description: OPS.dbcatExportConform.description })
  @ApiParam(OPS.dbcatExportConform.params.snapshotId)
  @ApiProduces('text/csv')
  @ApiOkResponse({ description: '준수 결과 CSV(BOM · 수식 주입 무력화)', schema: { type: 'string' }, headers: { 'Content-Disposition': { description: 'attachment; filename="neodb-db-conform-<판>.csv"', schema: { type: 'string' } } } })
  @Get('dbcat/snapshots/:snapshotId/conform/export')
  async exportConform(@CurrentActor() me: Actor, @Param('snapshotId') id: string, @Res({ passthrough: true }) reply: FastifyReply) {
    return download(reply, 'text/csv', await this.c2.exportConform(me, id));
  }

  @Can('dbcat.view')
  @Errors(...VIEW, 'VALIDATION_MALFORMED')
  @ApiOperation({ tags: ['dbcat'], summary: OPS.dbcatGetSystemSummary.summary, description: OPS.dbcatGetSystemSummary.description })
  @ApiParam(OPS.dbcatGetSystemSummary.params.code)
  @ApiOkResponse({ description: '시스템 홈 DB 카탈로그 요약', schema: ref('DbcatSystemSummary') })
  @Get('systems/:code/dbcat/summary')
  getSystemSummary(@CurrentActor() me: Actor, @Param('code') code: string) {
    return this.c2.systemSummary(me, code);
  }

  @Can('dbcat.view')
  @Errors(...VIEW, 'VALIDATION_MALFORMED', 'VALIDATION_FORMAT')
  @ApiOperation({ tags: ['dbcat'], summary: OPS.dbcatGetAreaSummary.summary, description: OPS.dbcatGetAreaSummary.description })
  @ApiParam(OPS.dbcatGetAreaSummary.params.areaId)
  @ApiQuery(OPS.dbcatGetAreaSummary.params.sourceId)
  @ApiQuery(OPS.dbcatGetAreaSummary.params.basis)
  @ApiOkResponse({ description: 'ddl DBMS 비교 패널 요약', schema: ref('DbcatAreaSummary') })
  @Get('areas/:areaId/dbcat/summary')
  getAreaSummary(@CurrentActor() me: Actor, @Param('areaId') areaId: string, @Query() q: Record<string, unknown>) {
    return this.c2.areaSummary(me, areaId, q ?? {});
  }

  @Can('dbcat.view')
  @Errors(...VIEW, 'VALIDATION_MALFORMED')
  @ApiOperation({ tags: ['dbcat'], summary: OPS.dbcatListOutputs.summary, description: OPS.dbcatListOutputs.description })
  @ApiParam(OPS.dbcatListOutputs.params.code)
  @ApiOkResponse({ description: '산출물 2종', schema: ref('DbcatOutputList') })
  @Get('systems/:code/dbcat/outputs')
  listOutputs(@CurrentActor() me: Actor, @Param('code') code: string) {
    return this.c2.outputs(me, code);
  }

  @Can('dbcat.collect')
  @Errors(...VIEW, 'VALIDATION_MALFORMED', 'FORBIDDEN_STALE_PERMISSION', 'DBCAT_WRITE_LOCKED')
  @ApiOperation({ tags: ['dbcat'], summary: OPS.dbcatGetExtractSql.summary, description: OPS.dbcatGetExtractSql.description })
  @ApiParam(OPS.dbcatGetExtractSql.params.sourceId)
  @ApiProduces('text/plain')
  @ApiOkResponse({ description: '추출 SQL 글(UTF-8, BOM 없음)', schema: { type: 'string' }, headers: { 'Content-Disposition': { description: 'attachment; filename="neodb-catalog-<원천>-<dbms>.sql"', schema: { type: 'string' } } } })
  @Get('dbcat/sources/:sourceId/extract-sql')
  async getExtractSql(@CurrentActor() me: Actor, @Param('sourceId') id: string, @Res({ passthrough: true }) reply: FastifyReply) {
    const f = await this.sources.extractSql(me, id);
    void reply.header('Content-Type', 'text/plain; charset=utf-8').header('Content-Disposition', `attachment; filename="${f.fileName}"`).header('Cache-Control', 'no-store');
    return f.text;
  }

  @Can('dbcat.collect')
  @UseGuards(DbcatUploadReceiver)
  @Errors(...WRITE, 'VALIDATION_REQUIRED_INPUT', 'DBCAT_FILE_TYPE', 'DBCAT_FILE_TOO_LARGE', 'CONFLICT_DUPLICATE', 'DBCAT_MIXED_FORMAT')
  @IdempotencyScope(async ({ req, actor, moduleRef }) => {
    await moduleRef.get(DbcatCollectService, { strict: false }).assertCollectScope(actor, String((req.params as { sourceId?: string }).sourceId ?? ''));
  })
  @ApiOperation({ tags: ['dbcat'], summary: OPS.dbcatCreatePreview.summary, description: OPS.dbcatCreatePreview.description })
  @ApiParam(OPS.dbcatCreatePreview.params.sourceId)
  @ApiHeader(OPS.dbcatCreatePreview.params['Idempotency-Key'])
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: ref('DbcatPreviewUpload') })
  @ApiCreatedResponse({ description: 'CSV — 읽고 판정함(ready)', schema: ref('DbcatPreview') })
  @ApiAcceptedResponse({ description: '엑셀 — worker가 읽는 중(reading)', schema: ref('DbcatPreview') })
  @Post('dbcat/sources/:sourceId/previews')
  async createPreview(@CurrentActor() me: Actor, @Param('sourceId') id: string, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const r = await this.collect.createPreview(me, id, uploadOfDbcat(req), origin(req));
    void reply.status(r.status);
    return r.dto;
  }

  @Can('dbcat.collect')
  @Errors(...VIEW, 'VALIDATION_MALFORMED', 'FORBIDDEN_STALE_PERMISSION')
  @ApiOperation({ tags: ['dbcat'], summary: OPS.dbcatGetPreview.summary, description: OPS.dbcatGetPreview.description })
  @ApiParam(OPS.dbcatGetPreview.params.previewId)
  @ApiOkResponse({ description: '미리보기', schema: ref('DbcatPreview') })
  @Get('dbcat/previews/:previewId')
  getPreview(@CurrentActor() me: Actor, @Param('previewId') id: string) {
    return this.collect.getPreview(me, id);
  }

  @Can('dbcat.collect')
  @Errors(...VIEW)
  @ApiOperation({ tags: ['dbcat'], summary: OPS.dbcatDiscardPreview.summary, description: OPS.dbcatDiscardPreview.description })
  @ApiParam(OPS.dbcatDiscardPreview.params.previewId)
  @ApiNoContentResponse({ description: '버림' })
  @HttpCode(204)
  @Delete('dbcat/previews/:previewId')
  async discardPreview(@CurrentActor() me: Actor, @Param('previewId') id: string): Promise<void> {
    await this.collect.discardPreview(me, id);
  }

  @Can('dbcat.collect')
  @Errors(...WRITE, 'VALIDATION_REQUIRED_INPUT', 'CONFLICT_DUPLICATE', 'DBCAT_PREVIEW_CHANGED', 'DBCAT_PREVIEW_NOT_READY', 'DBCAT_BLOCKED', 'DBCAT_DDL_INVALID')
  @IdempotencyScope(async ({ req, actor, moduleRef }) => {
    await moduleRef.get(DbcatCollectService, { strict: false }).assertCollectScope(actor, String((req.params as { sourceId?: string }).sourceId ?? ''));
  })
  @ApiOperation({ tags: ['dbcat'], summary: OPS.dbcatSaveSnapshot.summary, description: OPS.dbcatSaveSnapshot.description })
  @ApiParam(OPS.dbcatSaveSnapshot.params.sourceId)
  @ApiHeader(OPS.dbcatSaveSnapshot.params['Idempotency-Key'])
  @ApiBody({ schema: ref('DbcatSnapshotSave') })
  @ApiCreatedResponse({ description: '판을 저장함(불변)', schema: ref('DbcatSnapshotSaved') })
  @Post('dbcat/sources/:sourceId/snapshots')
  saveSnapshot(@CurrentActor() me: Actor, @Param('sourceId') id: string, @Body() body: unknown, @Req() req: FastifyRequest) {
    return this.collect.saveSnapshot(me, id, body, origin(req));
  }

  @Can('dbcat.view')
  @Errors(...VIEW, 'VALIDATION_MALFORMED')
  @ApiOperation({ tags: ['dbcat'], summary: OPS.dbcatListSnapshots.summary, description: OPS.dbcatListSnapshots.description })
  @ApiParam(OPS.dbcatListSnapshots.params.sourceId)
  @ApiQuery(OPS.dbcatListSnapshots.params.cursor)
  @ApiQuery(OPS.dbcatListSnapshots.params.limit)
  @ApiOkResponse({ description: '판 목록(최신 먼저)', schema: ref('DbcatSnapshotPage') })
  @Get('dbcat/sources/:sourceId/snapshots')
  listSnapshots(@CurrentActor() me: Actor, @Param('sourceId') id: string, @Query() q: Record<string, unknown>) {
    return this.collect.listSnapshots(me, id, q ?? {});
  }

  @Can('dbcat.view')
  @Errors(...VIEW, 'VALIDATION_MALFORMED', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT')
  @ApiOperation({ tags: ['dbcat'], summary: OPS.dbcatDiffSnapshots.summary, description: OPS.dbcatDiffSnapshots.description })
  @ApiParam(OPS.dbcatDiffSnapshots.params.snapshotId)
  @ApiQuery(OPS.dbcatDiffSnapshots.params.from)
  @ApiOkResponse({ description: '판 비교(from → 이 판)', schema: ref('DbcatDiff') })
  @Get('dbcat/snapshots/:snapshotId/diff')
  diffSnapshots(@CurrentActor() me: Actor, @Param('snapshotId') id: string, @Query('from') from: unknown) {
    return this.collect.diff(me, id, from);
  }

  @Can('dbcat.view')
  @Errors(...VIEW, 'VALIDATION_MALFORMED', 'VALIDATION_FORMAT')
  @ApiOperation({ tags: ['dbcat'], summary: OPS.dbcatListTables.summary, description: OPS.dbcatListTables.description })
  @ApiParam(OPS.dbcatListTables.params.snapshotId)
  @ApiQuery(OPS.dbcatListTables.params.q)
  @ApiQuery(OPS.dbcatListTables.params.f)
  @ApiQuery(OPS.dbcatListTables.params.cursor)
  @ApiQuery(OPS.dbcatListTables.params.limit)
  @ApiOkResponse({ description: '테이블 한 페이지 · 필터 칩 수', schema: ref('DbcatTablePage') })
  @Get('dbcat/snapshots/:snapshotId/tables')
  listTables(@CurrentActor() me: Actor, @Param('snapshotId') id: string, @Query() q: Record<string, unknown>) {
    return this.collect.listTables(me, id, q ?? {});
  }

  // ───────────── C3 삭제한 시스템 보관(T-P5-209 · 12-c3-contract §4 · F-036 · CAT-9) — 보기만 ─────────────
  // 권한 dbcat.archive(Admin · 감리, org — C3-1 · D-164): 가드 + 서비스(assertArchiveReader — DB에서 다시 읽은 계정)를 원천 조회보다 먼저.
  // 역할 없는 세션의 가드 거부도 ArchiveDenyFilter가 403 DBCAT_ARCHIVE_FORBIDDEN으로. 모양은 원래 조회와 같고 영구 삭제 끝의 원천 · 판만 — 아니면 404.

  @Can('dbcat.archive')
  @UseFilters(ArchiveDenyFilter)
  @Errors('FORBIDDEN_SCOPE', 'NOT_FOUND', 'VALIDATION_MALFORMED', 'DBCAT_ARCHIVE_FORBIDDEN')
  @ApiOperation({ tags: ['dbcat'], summary: OPS.dbcatListArchivedSources.summary, description: OPS.dbcatListArchivedSources.description })
  @ApiOkResponse({ description: '보관 원천 목록(없으면 빈 목록)', schema: ref('DbcatArchivedSourceList') })
  @Get('dbcat/archive/sources')
  listArchivedSources(@CurrentActor() me: Actor) {
    return this.collect.archivedSources(me);
  }

  @Can('dbcat.archive')
  @UseFilters(ArchiveDenyFilter)
  @Errors(...ARCH)
  @ApiOperation({ tags: ['dbcat'], summary: OPS.dbcatListArchivedSnapshots.summary, description: OPS.dbcatListArchivedSnapshots.description })
  @ApiParam(OPS.dbcatListArchivedSnapshots.params.sourceId)
  @ApiQuery(OPS.dbcatListArchivedSnapshots.params.cursor)
  @ApiQuery(OPS.dbcatListArchivedSnapshots.params.limit)
  @ApiOkResponse({ description: '보관 판 목록(최신 먼저)', schema: ref('DbcatSnapshotPage') })
  @Get('dbcat/archive/sources/:sourceId/snapshots')
  listArchivedSnapshots(@CurrentActor() me: Actor, @Param('sourceId') id: string, @Query() q: Record<string, unknown>) {
    return this.collect.listSnapshots(me, id, q ?? {}, true);
  }

  @Can('dbcat.archive')
  @UseFilters(ArchiveDenyFilter)
  @Errors(...ARCH, 'VALIDATION_FORMAT')
  @ApiOperation({ tags: ['dbcat'], summary: OPS.dbcatListArchivedTables.summary, description: OPS.dbcatListArchivedTables.description })
  @ApiParam(OPS.dbcatListArchivedTables.params.snapshotId)
  @ApiQuery(OPS.dbcatListArchivedTables.params.q)
  @ApiQuery(OPS.dbcatListArchivedTables.params.f)
  @ApiQuery(OPS.dbcatListArchivedTables.params.cursor)
  @ApiQuery(OPS.dbcatListArchivedTables.params.limit)
  @ApiOkResponse({ description: '보관 판 테이블 한 페이지 · 필터 칩 수', schema: ref('DbcatTablePage') })
  @Get('dbcat/archive/snapshots/:snapshotId/tables')
  listArchivedTables(@CurrentActor() me: Actor, @Param('snapshotId') id: string, @Query() q: Record<string, unknown>) {
    return this.collect.listTables(me, id, q ?? {}, true);
  }

  @Can('dbcat.archive')
  @UseFilters(ArchiveDenyFilter)
  @Errors(...ARCH, 'VALIDATION_REQUIRED_INPUT')
  @ApiOperation({ tags: ['dbcat'], summary: OPS.dbcatGetArchivedTable.summary, description: OPS.dbcatGetArchivedTable.description })
  @ApiParam(OPS.dbcatGetArchivedTable.params.snapshotId)
  @ApiQuery(OPS.dbcatGetArchivedTable.params.schema)
  @ApiQuery(OPS.dbcatGetArchivedTable.params.name)
  @ApiOkResponse({ description: '보관 판 테이블 상세', schema: ref('DbcatTableDetail') })
  @Get('dbcat/archive/snapshots/:snapshotId/table')
  getArchivedTable(@CurrentActor() me: Actor, @Param('snapshotId') id: string, @Query('schema') schemaName: unknown, @Query('name') name: unknown) {
    return this.collect.getTable(me, id, schemaName, name, true);
  }

  @Can('dbcat.archive')
  @UseFilters(ArchiveDenyFilter)
  @Errors(...ARCH, 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT')
  @ApiOperation({ tags: ['dbcat'], summary: OPS.dbcatDiffArchivedSnapshots.summary, description: OPS.dbcatDiffArchivedSnapshots.description })
  @ApiParam(OPS.dbcatDiffArchivedSnapshots.params.snapshotId)
  @ApiQuery(OPS.dbcatDiffArchivedSnapshots.params.from)
  @ApiOkResponse({ description: '보관 판 비교(from → 이 판, 같은 보관 원천)', schema: ref('DbcatDiff') })
  @Get('dbcat/archive/snapshots/:snapshotId/diff')
  diffArchivedSnapshots(@CurrentActor() me: Actor, @Param('snapshotId') id: string, @Query('from') from: unknown) {
    return this.collect.diff(me, id, from, true);
  }

  // ───────────── C3 가져오기(T-P5-209) — 가드 dbcat.import + 서비스 재검사(판 시스템 범위 · 대상 영역 model.edit · 요청 시점 계정) ─────────────

  @Can('dbcat.import')
  @UseFilters(ImportDenyFilter)
  @Errors(...IMPORT, 'FORBIDDEN_STALE_PERMISSION')
  @ApiOperation({ tags: ['dbcat'], summary: OPS.dbcatImportPreview.summary, description: OPS.dbcatImportPreview.description })
  @ApiParam(OPS.dbcatImportPreview.params.snapshotId)
  @ApiBody({ schema: ref('DbcatImportPreviewRequest') })
  @ApiOkResponse({ description: '가져오기 계획(저장하지 않음)', schema: ref('DbcatImportPlan') })
  @HttpCode(200)
  @Post('dbcat/snapshots/:snapshotId/import-preview')
  importPreview(@CurrentActor() me: Actor, @Param('snapshotId') id: string, @Body() body: unknown) {
    return this.c3.preview(me, id, body);
  }

  @Can('dbcat.import')
  @UseFilters(ImportDenyFilter)
  @Errors(...IMPORT, 'FORBIDDEN_STALE_PERMISSION', 'SERVER_AUDIT_FAILED', 'CONFLICT_DUPLICATE', 'DBCAT_IMPORT_STALE')
  @IdempotencyScope(async ({ req, actor, moduleRef }) => {
    await moduleRef.get(DbcatImportService, { strict: false }).assertImportScope(actor, String((req.params as { snapshotId?: string }).snapshotId ?? ''));
  })
  @ApiOperation({ tags: ['dbcat'], summary: OPS.dbcatImportSnapshot.summary, description: OPS.dbcatImportSnapshot.description })
  @ApiParam(OPS.dbcatImportSnapshot.params.snapshotId)
  @ApiHeader(OPS.dbcatImportSnapshot.params['Idempotency-Key'])
  @ApiBody({ schema: ref('DbcatImportRequest') })
  @ApiCreatedResponse({ description: '가져옴(model-imports 이력 한 건)', schema: ref('DbcatImportResult') })
  @Post('dbcat/snapshots/:snapshotId/import')
  importSnapshot(@CurrentActor() me: Actor, @Param('snapshotId') id: string, @Body() body: unknown, @Req() req: FastifyRequest) {
    return this.c3.run(me, id, body, origin(req));
  }

  // 가져오기 후보(T-P5-214 · F-1665 · C3 §3-1) — 가드 dbcat.view + 서비스가 판 원천 시스템 조회 범위로 다시 판정
  @Can('dbcat.view')
  @Errors(...VIEW)
  @ApiOperation({ tags: ['dbcat'], summary: OPS.dbcatListImportCandidates.summary, description: OPS.dbcatListImportCandidates.description })
  @ApiParam(OPS.dbcatListImportCandidates.params.snapshotId)
  @ApiOkResponse({ description: '성공', schema: ref('DbcatImportCandidates') })
  @Get('dbcat/snapshots/:snapshotId/import-candidates')
  listImportCandidates(@CurrentActor() me: Actor, @Param('snapshotId') id: string) {
    return this.c3.candidates(me, id);
  }

  @Can('dbcat.view')
  @Errors(...VIEW, 'VALIDATION_MALFORMED', 'VALIDATION_REQUIRED_INPUT')
  @ApiOperation({ tags: ['dbcat'], summary: OPS.dbcatGetTable.summary, description: OPS.dbcatGetTable.description })
  @ApiParam(OPS.dbcatGetTable.params.snapshotId)
  @ApiQuery(OPS.dbcatGetTable.params.schema)
  @ApiQuery(OPS.dbcatGetTable.params.name)
  @ApiOkResponse({ description: '테이블 상세', schema: ref('DbcatTableDetail') })
  @Get('dbcat/snapshots/:snapshotId/table')
  getTable(@CurrentActor() me: Actor, @Param('snapshotId') id: string, @Query('schema') schemaName: unknown, @Query('name') name: unknown) {
    return this.collect.getTable(me, id, schemaName, name);
  }
}
