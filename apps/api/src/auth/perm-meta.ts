import { SetMetadata } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import { CAN, PUBLIC, PW_CHANGE_OK } from './guards.js';

/**
 * 권한 표시 메타데이터 읽기 — 가드(AppGuard)가 보는 키(PUBLIC · CAN · PW_CHANGE_OK)를 가드와 같은 방식
 * (`reflector.getAllAndOverride(키, [핸들러, 컨트롤러])`)으로 읽는다. OpenAPI 내보내기의 x-perm은 여기서만 나온다(05 §4-1).
 */

export const SESSION_ONLY = 'neodb:session';
/**
 * 로그인만 있으면 되는 경로(권한 id 없음 — 05 §1-1 `@session`: 자기 자신 대상만).
 * 가드 동작은 바꾸지 않는다 — 공개가 아니면 세션은 언제나 필요하다. 권한 표시를 빠뜨린 경로와 구분하려는 명시 표시다.
 */
export const SessionOnly = () => SetMetadata(SESSION_ONLY, true);

export type PermMark = '@public' | '@session' | string | readonly string[];

export interface PermMeta {
  /** x-perm 값 — 표시가 없으면 undefined(대조 시험 · 계약 검사가 실패로 잡는다) */
  perm: PermMark | undefined;
  /** 임시 비밀번호 변경 전용 세션도 부를 수 있는가 */
  pwChangeAllowed: boolean;
}

type Target = Parameters<Reflector['getAllAndOverride']>[1];

/** 판정 순서도 가드와 같다 — 공개면 다른 표시를 보지 않고, 그다음 권한 id, 그다음 세션 표시 */
export function readPermMeta(reflector: Reflector, targets: Target): PermMeta {
  const meta = <T>(k: string) => reflector.getAllAndOverride<T>(k, targets);
  const pwChangeAllowed = !!meta<boolean>(PW_CHANGE_OK);
  if (meta<boolean>(PUBLIC)) return { perm: '@public', pwChangeAllowed };
  const pid = meta<string | readonly string[]>(CAN);
  if (pid !== undefined && pid !== null) return { perm: pid, pwChangeAllowed };
  if (meta<boolean>(SESSION_ONLY)) return { perm: '@session', pwChangeAllowed };
  return { perm: undefined, pwChangeAllowed };
}
