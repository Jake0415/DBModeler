/**
 * 내 계정 · 권한표 읽기(T-P4-201 · R-09 · R-11 · 목업 mypage.html 286 ~ 296줄) + 사업 기간 변경 확인 문구(F-1365 · settings.html 778줄).
 * 판정(권한표의 ‘나’ 열 · 조회 범위)은 @neodb/rules — 여기는 모양 · 문구.
 */
import { ACCT_KIND, type AccountKind, type Role, type ViewScope } from './index.js';

/** 사용 기한 경고(D-n 배지) — 남은 날이 이 값 이하(목업 290줄) */
export const UNTIL_WARN_DAYS = 30;
/** 남은 날(오늘 = 0, 지남 = 음수). 기한 없음 = null. 날짜는 YYYY-MM-DD(KST) */
export function daysLeftOf(until: string | null, today: string): number | null {
  if (!until) return null;
  return Math.round((Date.parse(`${until}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
}

/** 내 계정(API 응답 — iam-me.openapi.json MyAccount) */
export interface MyAccount {
  id: string;
  name: string;
  org: string;
  kind: AccountKind;
  project: { id: string; name: string } | null;
  until: string | null;
  daysLeft: number | null;
  viewScope: ViewScope;
  /** 소속 기본과 다른 예외 범위인가 — 예외면 viewWhy */
  viewScopeException: boolean;
  viewWhy: string | null;
  roles: Role[];
  systems: string[];
  areas: string[];
  pwTemp: boolean;
  /** 확인 대기 역할(관리 변경 요청 — 결재 판정 밖) */
  pendingRoles: Array<{ no: string; title: string }>;
  /** 결재 위임 행을 보이는가(rules canDelegate) */
  canDelegate: boolean;
}

/** 조회 범위 줄(목업 291줄) — ‘조회 범위: 기관 전체 (예외 — 사유)’ 또는 ‘조회 범위: 담당 시스템만 — 외주 기본’ */
export function myScopeLine(a: Pick<MyAccount, 'kind' | 'viewScope' | 'viewScopeException' | 'viewWhy'>): string {
  const s = a.viewScope === 'org' ? '기관 전체' : '담당 시스템만';
  return `조회 범위: ${s}${a.viewScopeException ? ` (예외 — ${a.viewWhy ?? ''})` : ` — ${ACCT_KIND[a.kind]} 기본`}`;
}

/** 권한표 열(목업 295줄 COLS) — 설정 › 권한표와 같은 데이터 */
export const PERM_TABLE_COLS: ReadonlyArray<readonly [Role, string]> = [['modeler', '모델러'], ['da', 'DA'], ['owner', '기관 담당자'], ['admin', 'Admin'], ['auditor', '감리']];
export const PERM_TABLE_NOTE = '설정 › 권한표와 같은 데이터입니다. 범위(전체 · 담당 시스템 · 조회 범위)는 설정 › 권한표에서 봅니다.';
/** 권한표 한 줄 — cells = PERM_TABLE_COLS 순서의 허용, mine = 나(canUser, 대상 없음) */
export interface MyPermRow { id: string; g: string; n: string; cells: boolean[]; mine: boolean }

/** 사업 기간 변경 확인 창(F-1365 · settings.html 778줄) — 기한이 함께 바뀔 계정 수(orgGetProjectPeriodPlan usersFollow) */
export function projectPeriodConfirmText(name: string, from: string, to: string, n: number): string {
  return `${name} 종료일을 ${from} → ${to}로 바꿉니다.${n ? ` 이 사업 계정 ${n}명의 사용 기한도 함께 바뀝니다.` : ''} 바로 적용되고 감사 로그에 남습니다.`;
}
