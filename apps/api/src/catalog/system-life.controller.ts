import { Body, Controller, Delete, Get, Headers, HttpCode, Injectable, Logger, Param, Post, Put, Query, Req, Res, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import { ApiBody, ApiHeader, ApiOkResponse, ApiOperation, ApiParam, ApiQuery } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Actor } from '@neodb/domain';
import { Can, CurrentActor } from '../auth/guards.js';
import { Errors } from '../common/error-meta.js';
import { ref } from '../openapi/schemas.js';
import type { WriteOrigin } from './catalog.service.js';
import { SYSTEM_LIFE_OPS as OPS } from './system-life-contract.js';
import { SystemLifeService } from './system-life.service.js';

const origin = (req: FastifyRequest): WriteOrigin => ({ ip: req.ip ?? null, rev: req.session?.rev ?? null });
/** 성공 응답 ETag 머리 — 조각 model-w2(systemLifeAddColumn · systemLifeRemoveColumn)와 같은 선언(F-1666) */
const ETAG_HEADER = { ETag: { description: '현재 rev — 다음 수정 요청의 If-Match', schema: { type: 'string' as const } } };
const etag = async <T extends { system: { rev: number } } | { rev: number }>(reply: FastifyReply, p: Promise<T>): Promise<T> => {
  const r = await p;
  void reply.header('ETag', String('system' in r ? r.system.rev : r.rev));
  return r;
};
const WRITE_ERRORS = ['FORBIDDEN_STALE_PERMISSION', 'NOT_FOUND', 'CONFLICT_STALE_REVISION', 'CONFLICT_STATE', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'VALIDATION_MALFORMED', 'SERVER_INTERNAL', 'SERVER_AUDIT_FAILED'] as const;

/**
 * 시스템 정리 · 삭제(30일 보관) · 영구 삭제 · 코드 예약 · 시스템 컬럼(T-P4-105b · F-1428) — 계약 system-life-contract.ts(operationId = systemLife{핸들러}).
 * 권한: settings(Admin) — 가드(@Can) + 서비스 실행 직전 재검사. 시스템 컬럼 읽기 · 만료 정리는 model.view(역할 무관 — 목업 app.js 358줄).
 */
@Controller()
export class SystemLifeController {
  constructor(private readonly svc: SystemLifeService) {}

  @Can('settings')
  @Errors('VALIDATION_MALFORMED', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['catalog'], summary: OPS.list.summary })
  @ApiOkResponse({ description: '모든 시스템(상태 · 영역 요약)', schema: ref('SystemAdminList') })
  @Get('system-admin/systems')
  list(@CurrentActor() me: Actor) {
    return this.svc.list(me);
  }

  @Can('settings')
  @Errors(...WRITE_ERRORS)
  @ApiOperation({ tags: ['catalog'], summary: OPS.stop.summary, description: OPS.stop.description })
  @ApiParam(OPS.stop.params.code)
  @ApiHeader(OPS.stop.params['If-Match'])
  @ApiOkResponse({ description: '사용 중지함', schema: ref('SystemAdmin') })
  @HttpCode(200)
  @Post('systems/:code/stop')
  stop(@CurrentActor() me: Actor, @Param('code') code: string, @Headers('if-match') ifMatch: string | undefined, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return etag(reply, this.svc.stop(me, code, ifMatch, origin(req)));
  }

  @Can('settings')
  @Errors(...WRITE_ERRORS)
  @ApiOperation({ tags: ['catalog'], summary: OPS.resume.summary, description: OPS.resume.description })
  @ApiParam(OPS.resume.params.code)
  @ApiHeader(OPS.resume.params['If-Match'])
  @ApiOkResponse({ description: '다시 사용함', schema: ref('SystemAdmin') })
  @HttpCode(200)
  @Post('systems/:code/resume')
  resume(@CurrentActor() me: Actor, @Param('code') code: string, @Headers('if-match') ifMatch: string | undefined, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return etag(reply, this.svc.resume(me, code, ifMatch, origin(req)));
  }

  @Can('settings')
  @Errors(...WRITE_ERRORS)
  @ApiOperation({ tags: ['catalog'], summary: OPS.remove.summary, description: OPS.remove.description })
  @ApiParam(OPS.remove.params.code)
  @ApiHeader(OPS.remove.params['If-Match'])
  @ApiOkResponse({ description: '삭제함(30일 보관)', schema: ref('SystemAdmin') })
  @HttpCode(200)
  @Post('systems/:code/delete')
  remove(@CurrentActor() me: Actor, @Param('code') code: string, @Headers('if-match') ifMatch: string | undefined, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return etag(reply, this.svc.remove(me, code, ifMatch, origin(req)));
  }

  @Can('settings')
  @Errors(...WRITE_ERRORS, 'CONFLICT_DUPLICATE')
  @ApiOperation({ tags: ['catalog'], summary: OPS.restore.summary, description: OPS.restore.description })
  @ApiParam(OPS.restore.params.code)
  @ApiHeader(OPS.restore.params['If-Match'])
  @ApiOkResponse({ description: '되살림', schema: ref('SystemAdmin') })
  @HttpCode(200)
  @Post('systems/:code/restore')
  restore(@CurrentActor() me: Actor, @Param('code') code: string, @Headers('if-match') ifMatch: string | undefined, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return etag(reply, this.svc.restore(me, code, ifMatch, origin(req)));
  }

  @Can('settings')
  @Errors(...WRITE_ERRORS, 'VALIDATION_REQUIRED_SELECT')
  @ApiOperation({ tags: ['catalog'], summary: OPS.purge.summary, description: OPS.purge.description })
  @ApiParam(OPS.purge.params.code)
  @ApiHeader(OPS.purge.params['If-Match'])
  @ApiBody({ schema: ref('SystemPurgeRequest') })
  @ApiOkResponse({ description: '영구 삭제함', schema: ref('SystemPurged') })
  @HttpCode(200)
  @Post('systems/:code/purge')
  purge(@CurrentActor() me: Actor, @Param('code') code: string, @Headers('if-match') ifMatch: string | undefined, @Body() body: unknown, @Req() req: FastifyRequest) {
    return this.svc.purge(me, code, ifMatch, body, origin(req));
  }

  @Can('model.view')
  @Errors('SERVER_INTERNAL')
  @ApiOperation({ tags: ['catalog'], summary: OPS.purgeExpired.summary, description: OPS.purgeExpired.description })
  @ApiOkResponse({ description: '이번에 자동 영구 삭제한 시스템(설정 권한 · 조회 범위 안만 — 그 밖은 빈 목록)', schema: ref('SystemPurgeExpired') })
  @HttpCode(200)
  @Post('systems/purge-expired')
  purgeExpired(@CurrentActor() me: Actor) {
    return this.svc.purgeExpired(me);
  }

  @Can('settings')
  @Errors('SERVER_INTERNAL')
  @ApiOperation({ tags: ['catalog'], summary: OPS.listReservedCodes.summary })
  @ApiOkResponse({ description: '예약된 코드', schema: ref('ReservedSystemCodeList') })
  @Get('system-codes/reserved')
  listReservedCodes(@CurrentActor() me: Actor) {
    return this.svc.listReservedCodes(me);
  }

  @Can('settings')
  @Errors('FORBIDDEN_STALE_PERMISSION', 'NOT_FOUND', 'CONFLICT_STATE', 'DBCAT_CODE_HELD', 'SERVER_INTERNAL', 'SERVER_AUDIT_FAILED')
  @ApiOperation({ tags: ['catalog'], summary: OPS.releaseCode.summary, description: OPS.releaseCode.description })
  @ApiParam(OPS.releaseCode.params.code)
  @ApiOkResponse({ description: '예약을 풀었음', schema: { type: 'object', required: ['code'], properties: { code: { type: 'string' } } } })
  @Delete('system-codes/reserved/:code')
  releaseCode(@CurrentActor() me: Actor, @Param('code') code: string, @Req() req: FastifyRequest) {
    return this.svc.releaseCode(me, code, origin(req));
  }

  @Can('model.view')
  @Errors('SERVER_INTERNAL')
  @ApiOperation({ tags: ['catalog'], summary: OPS.getColumns.summary })
  @ApiOkResponse({ description: '시스템 컬럼', schema: ref('SystemColumns') })
  @Get('system-columns')
  getColumns(@CurrentActor() me: Actor, @Res({ passthrough: true }) reply: FastifyReply) {
    return etag(reply, this.svc.getColumns(me));
  }

  @Can('settings')
  @Errors('FORBIDDEN_STALE_PERMISSION', 'CONFLICT_STALE_REVISION', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'VALIDATION_MALFORMED', 'NOT_FOUND', 'SERVER_INTERNAL', 'SERVER_AUDIT_FAILED')
  @ApiOperation({ tags: ['catalog'], summary: OPS.updateColumns.summary, description: OPS.updateColumns.description })
  @ApiHeader(OPS.updateColumns.params['If-Match'])
  @ApiBody({ schema: ref('SystemColumnsUpdate') })
  @ApiOkResponse({ description: '저장함(바뀐 것이 없으면 지금 값)', schema: ref('SystemColumns') })
  @Put('system-columns')
  updateColumns(@CurrentActor() me: Actor, @Headers('if-match') ifMatch: string | undefined, @Body() body: unknown, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return etag(reply, this.svc.updateColumns(me, ifMatch, body, origin(req)));
  }

  // T-P5-404 — 시스템 컬럼 세트 W2(조각 model-w2): [용어로 추가] 후보 · 추가 · 빼기. 권한 settings — 가드 + 서비스 재검사(CatalogService.write)
  @Can('settings')
  @Errors('VALIDATION_FORMAT', 'VALIDATION_MALFORMED', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['catalog'], summary: OPS.listColumnCandidates.summary, description: OPS.listColumnCandidates.description })
  @ApiQuery(OPS.listColumnCandidates.params.q)
  @ApiOkResponse({ description: '후보', schema: ref('SystemColumnCandidateList') })
  @Get('system-columns/candidates')
  listColumnCandidates(@CurrentActor() me: Actor, @Query('q') q: unknown) {
    return this.svc.listColumnCandidates(me, q);
  }

  @Can('settings')
  @Errors('FORBIDDEN_STALE_PERMISSION', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'VALIDATION_MALFORMED', 'CONFLICT_STALE_REVISION', 'SERVER_INTERNAL', 'SERVER_AUDIT_FAILED')
  @ApiOperation({ tags: ['catalog'], summary: OPS.addColumn.summary, description: OPS.addColumn.description })
  @ApiHeader(OPS.addColumn.params['If-Match'])
  @ApiBody({ schema: ref('SystemColumnAdd') })
  @ApiOkResponse({ description: '더함(이미 있으면 지금 값)', schema: ref('SystemColumnsW2'), headers: ETAG_HEADER }) // F-1666 — 조각 model-w2 성공 응답 머리
  @HttpCode(200)
  @Post('system-columns/cols')
  addColumn(@CurrentActor() me: Actor, @Headers('if-match') ifMatch: string | undefined, @Body() body: unknown, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return etag(reply, this.svc.addColumn(me, ifMatch, body, origin(req)));
  }

  @Can('settings')
  @Errors('FORBIDDEN_STALE_PERMISSION', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'VALIDATION_MALFORMED', 'CONFLICT_STALE_REVISION', 'SERVER_INTERNAL', 'SERVER_AUDIT_FAILED')
  @ApiOperation({ tags: ['catalog'], summary: OPS.removeColumn.summary, description: OPS.removeColumn.description })
  @ApiParam(OPS.removeColumn.params.name)
  @ApiHeader(OPS.removeColumn.params['If-Match'])
  @ApiOkResponse({ description: '뺌(없으면 지금 값)', schema: ref('SystemColumnsW2'), headers: ETAG_HEADER })
  @Delete('system-columns/cols/:name')
  removeColumn(@CurrentActor() me: Actor, @Param('name') name: string, @Headers('if-match') ifMatch: string | undefined, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return etag(reply, this.svc.removeColumn(me, name, ifMatch, origin(req)));
  }

  // T-P5-407 F-1690 — 빼기 [되돌리기]: 원래 위치 · 원래 값(빼기 감사 기록에서 — 본문 없음)
  @Can('settings')
  @Errors('FORBIDDEN_STALE_PERMISSION', 'NOT_FOUND', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'VALIDATION_MALFORMED', 'CONFLICT_STALE_REVISION', 'SERVER_INTERNAL', 'SERVER_AUDIT_FAILED')
  @ApiOperation({ tags: ['catalog'], summary: OPS.restoreColumn.summary, description: OPS.restoreColumn.description })
  @ApiParam(OPS.restoreColumn.params.name)
  @ApiHeader(OPS.restoreColumn.params['If-Match'])
  @ApiOkResponse({ description: '되살림(이미 있으면 지금 값)', schema: ref('SystemColumnsW2'), headers: ETAG_HEADER })
  @HttpCode(200)
  @Post('system-columns/cols/:name/restore')
  restoreColumn(@CurrentActor() me: Actor, @Param('name') name: string, @Headers('if-match') ifMatch: string | undefined, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return etag(reply, this.svc.restoreColumn(me, name, ifMatch, origin(req)));
  }
}

/** 시스템 자동 영구 삭제 주기(목업 ‘구현은 서버 예약 작업’ — app.js 358줄). 페이지를 열 때(systems/purge-expired)와 같은 절차 */
export const SYSTEM_PURGE_SWEEP_MS = 60 * 60_000;

/** IdempotencySweeper와 같은 꼴 — 프로세스마다 돌아도 같은 잠금 · 다시 읽기로 한 번만 지운다. 실패는 기록만 */
@Injectable()
export class SystemPurgeSweeper implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('SystemPurgeSweeper');
  private timer: ReturnType<typeof setInterval> | null = null;
  constructor(private readonly svc: SystemLifeService) {}
  onModuleInit() {
    if (this.timer) return;
    this.timer = setInterval(() => { void this.tick(); }, SYSTEM_PURGE_SWEEP_MS);
    this.timer.unref();
  }
  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
  async tick(): Promise<number> {
    try {
      return (await this.svc.purgeExpired()).purged.length;
    } catch (e) {
      this.log.warn(`자동 영구 삭제 실패: ${e instanceof Error ? e.message : String(e)}`);
      return 0;
    }
  }
}
