import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { Actor, ErrorCode } from '@neodb/domain';
import { Can, CurrentActor } from '../auth/guards.js';
import { Errors } from '../common/error-meta.js';
import { ref } from '../openapi/schemas.js';
import { IAM_USERS_OPS as P } from './iam-users-contract.js';
import { UsersService } from './users.service.js';

/** x-errors는 조각 그대로(가드 코드는 routes.ts가 합친다) */
const errs = (op: { errors: readonly string[] }) => Errors(...(op.errors as readonly ErrorCode[]));

/**
 * 설정 › 사용자 보조 읽기(T-P5-002 — iam-users 조각, T-P5-001): 담당 시스템 옵션(/user-system-options · BH-settings-128 · 149) · 결재 공백(/approval-gaps · 129).
 * 경로가 /users 밖이라 따로 둔다. 클래스 이름이 operationId 모듈(iam — operation-id.ts)이라 IamController — app.module은 IamExtraController로 들여온다.
 */
@Controller()
export class IamController {
  constructor(private readonly users: UsersService) {}

  @Can('users')
  @errs(P.iamListUserSystemOptions)
  @ApiOperation({ tags: ['iam'], summary: P.iamListUserSystemOptions.summary, description: P.iamListUserSystemOptions.description })
  @ApiOkResponse({ description: P.iamListUserSystemOptions.ok.description, schema: ref('UserSystemOptions') })
  @Get('user-system-options')
  listUserSystemOptions(@CurrentActor() me: Actor) {
    return this.users.systemOptions(me);
  }

  @Can('users', 'settings')
  @errs(P.iamGetApprovalGaps)
  @ApiOperation({ tags: ['iam'], summary: P.iamGetApprovalGaps.summary, description: P.iamGetApprovalGaps.description })
  @ApiOkResponse({ description: P.iamGetApprovalGaps.ok.description, schema: ref('ApprovalGaps') })
  @Get('approval-gaps')
  getApprovalGaps(@CurrentActor() me: Actor) {
    return this.users.approvalGaps(me);
  }
}
