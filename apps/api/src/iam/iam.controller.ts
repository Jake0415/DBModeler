import { Body, Controller, Get, Header, HttpCode, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBody, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiParam, ApiQuery } from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import type { Actor, ErrorCode } from '@neodb/domain';
import { Can, CurrentActor } from '../auth/guards.js';
import { Errors } from '../common/error-meta.js';
import { ref } from '../openapi/schemas.js';
import { IAM_USERS_OPS as P } from './iam-users-contract.js';
import { USER_LIST_LIMIT_DEFAULT, USER_LIST_LIMIT_MAX, USER_Q_MAX, USER_STATUS_FILTERS } from './user-input.js';
import { UsersService, type WriteOrigin } from './users.service.js';

/** x-errors는 조각 그대로(가드 코드는 routes.ts가 합친다) — iam-users 조각 operation(T-P5-002) */
const errs = (op: { errors: readonly string[] }) => Errors(...(op.errors as readonly ErrorCode[]));

const ID_PARAM = { name: 'id', description: '사용자 ID(로그인 ID)', schema: { type: 'string' } } as const;
/** 응답에 임시 비밀번호가 실린다 — 어디에도 저장하지 않게(목업 143줄 ‘이 창을 닫으면 다시 볼 수 없습니다’) */
const NO_STORE = ['Cache-Control', 'no-store'] as const;
/** 쓰기 요청의 출처 — 감사 IP와 이 요청 세션의 rev(가드가 읽은 세션 — 잠근 뒤 회수 검사, TP105-01). 세션이 없으면 null = 회수로 본다 */
const origin = (req: FastifyRequest): WriteOrigin => ({ ip: req.ip ?? null, rev: req.session?.rev ?? null });

/**
 * 설정 › 사용자(SC-42 · 목업 settings.html 128 ~ 155 · 508 ~ 724줄) — 사용자 · 역할 · 담당 관리. 권한 `users`(Admin, 기관 전체).
 * operationId = iam{동사}{대상}(05 §1). 숨김 · 흐리게는 화면 몫이고 API는 403만 돌려준다.
 */
@Controller('users')
export class IamController {
  constructor(private readonly users: UsersService) {}

  @Can('users')
  @Errors('VALIDATION_MALFORMED')
  @ApiQuery({ name: 'q', required: false, description: `이름 · ID · 회사 · 부서 부분 일치(대소문자 무시 · 앞뒤 공백 제거 · ${USER_Q_MAX}자까지). NUL 글자는 400`, schema: { type: 'string', maxLength: USER_Q_MAX } })
  @ApiQuery({ name: 'status', required: false, description: '상태 칩 — 사용 · 중지 · 잠김 · 7일 안 만료(사용 기한까지 7일 이하, 지난 기한 포함). 비우면 전체', schema: { type: 'string', enum: [...USER_STATUS_FILTERS] } })
  @ApiQuery({ name: 'cursor', required: false, description: '앞 응답의 nextCursor(첫 페이지는 비움) — 같은 찾기 · 상태에서만(다르거나 깨지면 400)', schema: { type: 'string' } })
  @ApiQuery({ name: 'limit', required: false, description: `한 번에 받을 수(기본 ${USER_LIST_LIMIT_DEFAULT} · 최대 ${USER_LIST_LIMIT_MAX})`, schema: { type: 'integer', minimum: 1, maximum: USER_LIST_LIMIT_MAX, default: USER_LIST_LIMIT_DEFAULT } })
  @ApiOkResponse({ description: '사용자 한 페이지 — ID 순(키셋)', schema: ref('UserPage') })
  @Get()
  listUsers(@CurrentActor() me: Actor, @Query() query: Record<string, unknown>) {
    return this.users.list(me, query);
  }

  @Can('users')
  @Errors('NOT_FOUND')
  @ApiParam(ID_PARAM)
  @ApiOkResponse({ description: '사용자 한 명', schema: ref('UserItem') })
  @Get(':id')
  getUser(@CurrentActor() me: Actor, @Param('id') id: string) {
    return this.users.get(me, id);
  }

  @Can('users')
  @Errors('FORBIDDEN_STALE_PERMISSION', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_REQUIRED_SELECT', 'VALIDATION_FORMAT', 'VALIDATION_MALFORMED', 'CONFLICT_DUPLICATE', 'CONFLICT_STATE', 'SERVER_AUDIT_FAILED')
  @ApiBody({ schema: ref('CreateUserRequest') })
  @ApiCreatedResponse({ description: '등록함 — 임시 비밀번호(12자 · 24시간)는 이 응답에만 한 번 실린다(Cache-Control: no-store). 높은 역할 부여(기관 담당자 확인 필요)는 빼고 저장하고 그 부분은 관리 변경 확인 요청으로 — adminRequest(T-P4-102). 확인할 기관 담당자가 없으면 409 CONFLICT_STATE(detail.reason no_confirmer — 아무것도 저장하지 않음)', schema: ref('TempPasswordResult') })
  @Header(...NO_STORE)
  @Post()
  createUser(@CurrentActor() me: Actor, @Body() body: unknown, @Req() req: FastifyRequest) {
    return this.users.create(me, body, origin(req));
  }

  @Can('users')
  @Errors('FORBIDDEN_SELF_ROLE_CHANGE', 'FORBIDDEN_STALE_PERMISSION', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_REQUIRED_SELECT', 'VALIDATION_FORMAT', 'VALIDATION_MALFORMED', 'NOT_FOUND', 'CONFLICT_DUPLICATE', 'CONFLICT_STATE', 'SERVER_AUDIT_FAILED')
  @ApiParam(ID_PARAM)
  @ApiBody({ schema: ref('UpdateUserRequest') })
  @ApiOkResponse({ description: '저장함(바뀐 것이 없으면 changed: false — 쓰기 · 감사 없음). 역할을 빼거나 담당 시스템을 줄이면 그 사람의 열린 세션이 끝난다', schema: ref('UpdateUserResult') })
  @Patch(':id')
  updateUser(@CurrentActor() me: Actor, @Param('id') id: string, @Body() body: unknown, @Req() req: FastifyRequest) {
    return this.users.update(me, id, body, origin(req));
  }

  @Can('users')
  @Errors('FORBIDDEN_SELF_ROLE_CHANGE', 'FORBIDDEN_STALE_PERMISSION', 'NOT_FOUND', 'CONFLICT_STATE', 'SERVER_AUDIT_FAILED')
  @ApiParam(ID_PARAM)
  @ApiOkResponse({ description: '비밀번호를 초기화함 — 새 임시 비밀번호는 이 응답에만 한 번(Cache-Control: no-store). 잠김이면 풀리고, 열린 세션은 모두 끝난다. SSO 계정은 409(detail.reason sso_account)', schema: ref('TempPasswordResult') })
  @Header(...NO_STORE)
  @Post(':id/password-reset')
  @HttpCode(200)
  resetUserPassword(@CurrentActor() me: Actor, @Param('id') id: string, @Req() req: FastifyRequest) {
    return this.users.resetPassword(me, id, origin(req));
  }

  @Can('users')
  @Errors('FORBIDDEN_SELF_ROLE_CHANGE', 'FORBIDDEN_STALE_PERMISSION', 'NOT_FOUND', 'CONFLICT_STATE', 'SERVER_AUDIT_FAILED')
  @ApiParam(ID_PARAM)
  @ApiOkResponse({ description: '잠금을 풀었음 — 잠긴 계정이 아니면 409(detail.reason not_locked)', schema: ref('UserItem') })
  @Post(':id/unlock')
  @HttpCode(200)
  unlockUser(@CurrentActor() me: Actor, @Param('id') id: string, @Req() req: FastifyRequest) {
    return this.users.unlock(me, id, origin(req));
  }

  @Can('users')
  @Errors('FORBIDDEN_SELF_ROLE_CHANGE', 'FORBIDDEN_STALE_PERMISSION', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'VALIDATION_MALFORMED', 'NOT_FOUND', 'CONFLICT_STATE', 'SERVER_AUDIT_FAILED')
  @ApiParam(ID_PARAM)
  @ApiBody({ schema: ref('StopUserRequest') })
  @ApiOkResponse({ description: '사용을 중지함 — 열린 세션은 바로 끝난다. 마지막 Admin이면 409(detail.reason last_admin)', schema: ref('UserItem') })
  @Post(':id/stop')
  @HttpCode(200)
  stopUser(@CurrentActor() me: Actor, @Param('id') id: string, @Body() body: unknown, @Req() req: FastifyRequest) {
    return this.users.stop(me, id, body, origin(req));
  }

  @Can('users')
  @Errors('FORBIDDEN_SELF_ROLE_CHANGE', 'FORBIDDEN_STALE_PERMISSION', 'NOT_FOUND', 'CONFLICT_STATE', 'SERVER_AUDIT_FAILED')
  @ApiParam(ID_PARAM)
  @ApiOkResponse({ description: '다시 사용함 — 중지된 계정이 아니면 409(detail.reason not_stopped)', schema: ref('UserItem') })
  @Post(':id/resume')
  @HttpCode(200)
  resumeUser(@CurrentActor() me: Actor, @Param('id') id: string, @Req() req: FastifyRequest) {
    return this.users.resume(me, id, origin(req));
  }

  // ---- T-P5-002 — iam-users 조각(T-P5-001): 계정 삭제 · 인증 방식 변경(operationId = 조각 그대로)

  @Can('users')
  @errs(P.iamGetUserDeleteCheck)
  @ApiOperation({ tags: ['iam'], summary: P.iamGetUserDeleteCheck.summary, description: P.iamGetUserDeleteCheck.description })
  @ApiParam(P.iamGetUserDeleteCheck.params.id)
  @ApiOkResponse({ description: P.iamGetUserDeleteCheck.ok.description, schema: ref('UserDeleteCheck') })
  @Get(':id/delete-check')
  getUserDeleteCheck(@CurrentActor() me: Actor, @Param('id') id: string) {
    return this.users.deleteCheck(me, id);
  }

  @Can('users')
  @errs(P.iamDeleteUser)
  @ApiOperation({ tags: ['iam'], summary: P.iamDeleteUser.summary, description: P.iamDeleteUser.description })
  @ApiParam(P.iamDeleteUser.params.id)
  @ApiBody({ schema: ref('UserDeleteRequest') })
  @ApiOkResponse({ description: P.iamDeleteUser.ok.description, schema: ref('UserDeleteResult') })
  @Post(':id/delete')
  @HttpCode(200)
  deleteUser(@CurrentActor() me: Actor, @Param('id') id: string, @Body() body: unknown, @Req() req: FastifyRequest) {
    return this.users.deleteUser(me, id, body, origin(req));
  }

  @Can('users')
  @errs(P.iamChangeUserAuth)
  @ApiOperation({ tags: ['iam'], summary: P.iamChangeUserAuth.summary, description: P.iamChangeUserAuth.description })
  @ApiParam(P.iamChangeUserAuth.params.id)
  @ApiBody({ schema: ref('UserAuthChangeRequest') })
  @ApiOkResponse({ description: P.iamChangeUserAuth.ok.description, schema: ref('UserAuthChangeResult') })
  @Header(...NO_STORE)
  @Post(':id/auth')
  @HttpCode(200)
  changeUserAuth(@CurrentActor() me: Actor, @Param('id') id: string, @Body() body: unknown, @Req() req: FastifyRequest) {
    return this.users.changeAuth(me, id, body, origin(req));
  }
}
