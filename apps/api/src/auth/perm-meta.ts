import { SetMetadata } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import type { PermId } from '@neodb/rules';

/**
 * 권한 표시 메타데이터 — 키 · 데코레이터 · 읽기 함수를 한 곳에 둔다.
 * 가드(AppGuard)와 OpenAPI 내보내기(x-perm)가 **같은 읽기 함수 readPermMeta**로 판정 입력을 얻는다(05 §4-1 2).
 */

export const PUBLIC = 'neodb:public';
/** 로그인 전 흐름(05 §1-1 `@public`) */
export const Public = () => SetMetadata(PUBLIC, true);
export const CAN = 'neodb:can';
/**
 * @Can('dict.request') — 권한표의 id 하나. 대상 범위가 필요한 판정은 서비스 안에서 다시 한다.
 * 여러 id 중 하나(05 §1-1 OR 판정 · x-perm 배열)는 가드가 지원하기 전이라 받지 않는다.
 */
export const Can = (pid: PermId) => SetMetadata(CAN, pid);
export const PW_CHANGE_OK = 'neodb:pwchange';
/** 임시 비밀번호 변경 전용 세션도 부를 수 있는 경로 */
export const PwChangeAllowed = () => SetMetadata(PW_CHANGE_OK, true);
export const SESSION_ONLY = 'neodb:session';
/**
 * 로그인만 있으면 되는 경로(권한 id 없음 — 05 §1-1 `@session`: 자기 자신 대상만).
 * 가드 판정에는 쓰이지 않는다 — 공개가 아니면 세션은 언제나 필요하다. 권한 표시를 빠뜨린 경로와 구분하려는 명시 표시다.
 */
export const SessionOnly = () => SetMetadata(SESSION_ONLY, true);

/** x-perm 값 — 단일 값(배열은 가드 OR 판정을 지원할 때) */
export type PermMark = '@public' | '@session' | PermId;

export interface PermMeta {
  /** x-perm 값 — 표시가 없으면 undefined(가드는 세션만 확인 · 대조 시험과 계약 검사는 실패로 잡는다) */
  perm: PermMark | undefined;
  /** 임시 비밀번호 변경 전용 세션도 부를 수 있는가 */
  pwChangeAllowed: boolean;
}

type Target = Parameters<Reflector['getAllAndOverride']>[1];

/**
 * 판정 순서: 공개면 다른 표시를 보지 않고, 그다음 권한 id, 그다음 세션 표시.
 * 키는 `reflector.getAllAndOverride(키, [핸들러, 컨트롤러])`로 읽는다(핸들러 표시가 컨트롤러 표시보다 앞선다).
 */
export function readPermMeta(reflector: Reflector, targets: Target): PermMeta {
  const meta = <T>(k: string) => reflector.getAllAndOverride<T>(k, targets);
  const pwChangeAllowed = !!meta<boolean>(PW_CHANGE_OK);
  if (meta<boolean>(PUBLIC)) return { perm: '@public', pwChangeAllowed };
  const pid = meta<PermId>(CAN);
  if (pid) return { perm: pid, pwChangeAllowed };
  if (meta<boolean>(SESSION_ONLY)) return { perm: '@session', pwChangeAllowed };
  return { perm: undefined, pwChangeAllowed };
}
