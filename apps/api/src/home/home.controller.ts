import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { Actor, ErrorCode } from '@neodb/domain';
import { CurrentActor } from '../auth/guards.js';
import { SessionOnly } from '../auth/perm-meta.js';
import { Errors } from '../common/error-meta.js';
import { ref } from '../openapi/schemas.js';
import { HOME_OPS as P } from './home-contract.js';
import { HomeService } from './home.service.js';

/** x-errors는 조각 그대로(가드 코드는 routes.ts가 합친다) */
const errs = (op: { errors: readonly string[] }) => Errors(...(op.errors as readonly ErrorCode[]));

/**
 * 홈 집계(T-P5-002 — 계약 조각 home.openapi.json, T-P5-001). 세션 전용(@session — open-operations.json 허용 목록): 대상은 늘 세션 사용자 자신이고
 * 모든 수는 그 사람이 볼 수 있는 것만 센다. operationId = home{핸들러}.
 */
@Controller('home')
export class HomeController {
  constructor(private readonly home: HomeService) {}

  @SessionOnly()
  @errs(P.homeGetSummary)
  @ApiOperation({ tags: ['home'], summary: P.homeGetSummary.summary, description: P.homeGetSummary.description })
  @ApiOkResponse({ description: P.homeGetSummary.ok.description, schema: ref('HomeSummary') })
  @Get('summary')
  getSummary(@CurrentActor() me: Actor) {
    return this.home.summary(me);
  }
}
