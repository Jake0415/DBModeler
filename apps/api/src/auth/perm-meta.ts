import { SetMetadata } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import type { Actor } from '@neodb/domain';
import type { PermId } from '@neodb/rules';
import type { AppError } from '../common/errors.js';
import { REQUEST_DEADLINE } from '../common/request-deadline.js';

/**
 * 권한 표시 메타데이터 — 키 · 데코레이터 · 읽기 함수를 한 곳에 둔다.
 * 가드(AppGuard)와 OpenAPI 내보내기(x-perm)가 **같은 읽기 함수 readPermMeta**로 판정 입력을 얻는다(05 §4-1 2).
 */

export const PUBLIC = 'neodb:public';
/** 로그인 전 흐름(05 §1-1 `@public`) */
export const Public = () => SetMetadata(PUBLIC, true);
export const CAN = 'neodb:can';
/**
 * @Can('dict.request') — 권한표의 id. 대상 범위가 필요한 판정은 서비스 안에서 다시 한다.
 * id를 여럿 주면 05 §1-1 OR 판정(x-perm 배열 — 그중 하나가 있으면 가드 통과, 어느 것이 맞는지는 서비스가 대상 상태로, T-P2-202).
 * 하나면 지금처럼 단일 값(문자열)으로 적는다.
 */
export const Can = (pid: PermId, ...more: PermId[]) => SetMetadata(CAN, more.length ? [pid, ...more] : pid);
export const PW_CHANGE_OK = 'neodb:pwchange';
/** 임시 비밀번호 변경 전용 세션도 부를 수 있는 경로 */
export const PwChangeAllowed = () => SetMetadata(PW_CHANGE_OK, true);
export const CROSS_SITE_FORM = 'neodb:crosssite';
/**
 * 다른 사이트(IdP)가 브라우저로 보내는 폼 POST를 받는 공개 경로 — 쓰기 요청 출처(Origin) 검사를 하지 않는다(T-P4-302 — SAML ACS만,
 * 계약 authSsoSamlAcs ‘행위자 헤더 확인 · Origin 검사 제외’). 대신 흐름 쿠키 · RelayState · 서명 · InResponseTo · 재생 막기로 확인한다.
 * 공개(@Public)와 함께만 쓴다 — 세션 경로에 붙어도 가드는 무시한다.
 */
export const CrossSiteForm = () => SetMetadata(CROSS_SITE_FORM, true);
export const SESSION_ONLY = 'neodb:session';
/**
 * 로그인만 있으면 되는 경로(권한 id 없음 — 05 §1-1 `@session`: 자기 자신 대상만).
 * 가드 판정에는 쓰이지 않는다 — 공개가 아니면 세션은 언제나 필요하다. 권한 표시를 빠뜨린 경로와 구분하려는 명시 표시다.
 */
export const SessionOnly = () => SetMetadata(SESSION_ONLY, true);
/**
 * 권한 거부(403) 본문에 붙일 detail — 계약이 403 detail을 정한 operation만(예: opsAckAlert detail.reason no_perm, TP6201-08).
 * 가드 403의 detail = { perm, ...이 값 } — 서비스 재검사 403과 같은 detail.reason을 낸다. @Can과 함께 쓸 때만 읽는다.
 */
export const DENY_DETAIL = 'neodb:denyDetail';
export const DenyDetail = (detail: Readonly<Record<string, string>>) => SetMetadata(DENY_DETAIL, detail);
export const DENY_BY = 'neodb:denyBy';
/**
 * 가드 권한 거부(403)를 역할별 사유로 바꾸는 판정 — 계약이 역할마다 다른 403 detail.reason을 정한 operation만(F-1806 · TP6202-07 — 정리 요청 admin_direct · not_modeler).
 * 가드가 @Can 권한이 없다고 판정한 **뒤에만** 부른다(허용 · 거부 판정과 x-perm은 그대로 — 거부 본문만 바뀐다). null이면 기본 403.
 */
export type DenyResolver = (actor: Actor) => AppError | null;
export const DenyBy = (fn: DenyResolver) => SetMetadata(DENY_BY, fn);

/** x-perm 값 — 단일 값 또는 권한 id 배열(OR 판정, 05 §1-1) */
export type PermMark = '@public' | '@session' | PermId | readonly PermId[];

/** 표시가 가리키는 권한 id 목록(공개 · 세션 · 표시 없음은 빈 목록) */
export const permIdsOf = (m: PermMark | undefined): readonly PermId[] =>
  m === undefined || m === '@public' || m === '@session' ? [] : typeof m === 'string' ? [m] : m;

export interface PermMeta {
  /** x-perm 값 — 표시가 없으면 undefined(가드는 세션만 확인 · 대조 시험과 계약 검사는 실패로 잡는다) */
  perm: PermMark | undefined;
  /** 임시 비밀번호 변경 전용 세션도 부를 수 있는가 */
  pwChangeAllowed: boolean;
  /** 출처(Origin) 검사 제외 — 공개 경로이면서 CrossSiteForm 표시가 있을 때만 */
  crossSiteForm: boolean;
  /** 권한 거부(가드 403) 본문 detail에 더할 값 — DenyDetail 표시가 있는 권한 operation만(TP6201-08) */
  denyDetail?: Readonly<Record<string, string>>;
  /** 가드 403의 역할별 사유 판정 — DenyBy 표시가 있는 권한 operation만(F-1806) */
  denyBy?: DenyResolver;
  /** 요청 마감(ms, 요청 수신부터) — @RequestDeadline 표시가 있는 operation만(TP6201-RR1-03) */
  deadlineMs?: number;
}

type Target = Parameters<Reflector['getAllAndOverride']>[1];

/**
 * 판정 순서: 공개면 다른 표시를 보지 않고, 그다음 권한 id, 그다음 세션 표시.
 * 키는 `reflector.getAllAndOverride(키, [핸들러, 컨트롤러])`로 읽는다(핸들러 표시가 컨트롤러 표시보다 앞선다).
 */
export function readPermMeta(reflector: Reflector, targets: Target): PermMeta {
  const meta = <T>(k: string) => reflector.getAllAndOverride<T>(k, targets);
  const pwChangeAllowed = !!meta<boolean>(PW_CHANGE_OK);
  if (meta<boolean>(PUBLIC)) return { perm: '@public', pwChangeAllowed, crossSiteForm: !!meta<boolean>(CROSS_SITE_FORM) };
  // 요청 마감(@RequestDeadline — 세션이 필요한 경로만, TP6201-RR1-03): 가드가 세션 조회부터 이 마감 안에서
  const ms = meta<number>(REQUEST_DEADLINE);
  const dl = ms ? { deadlineMs: ms } : {};
  const pid = meta<PermId | readonly PermId[]>(CAN);
  if (pid) {
    const denyDetail = meta<Readonly<Record<string, string>>>(DENY_DETAIL);
    const denyBy = meta<DenyResolver | undefined>(DENY_BY);
    return { perm: pid, pwChangeAllowed, crossSiteForm: false, ...(denyDetail ? { denyDetail } : {}), ...(denyBy ? { denyBy } : {}), ...dl };
  }
  if (meta<boolean>(SESSION_ONLY)) return { perm: '@session', pwChangeAllowed, crossSiteForm: false, ...dl };
  return { perm: undefined, pwChangeAllowed, crossSiteForm: false, ...dl };
}
