/**
 * 세션 종료 이동 표지 — 미저장 입력 확인(useBlocker)의 예외는 경로(/login · /error)가 아니라 이 표지로만 판정한다(TP109-14).
 * - 표지를 세우는 곳: 로그아웃 성공(shell/UserMenu) · 401 · 변경 전용 세션 처리(SessionGate · 설정 화면의 요청 실패 — useSessionExit)
 * - 예외는 그 이동 자체(밀기 · 바꾸기)에만 — 이력 이동(뒤로 · 앞으로)은 그 항목에 표지가 남아 있어도 확인을 묻는다
 * - 같은 경로 /login · /error로 가도 표지가 없으면(오류 화면 [다시 시도] 뒤 뒤로 가기 · 주소 입력 · 일반 링크) 확인을 묻는다
 */
import type { Location } from 'react-router';

type Exit = { sessionExit: true };

/** 이동 상태(navigation state)에 표지를 덧붙인다 — 이미 있는 값(예: 오류 화면 이유 reason)은 그대로 */
export function exitState<T extends object>(state: T | null): T & Exit;
export function exitState(state: null): Exit;
export function exitState(state: object | null): object {
  return { ...(state ?? {}), sessionExit: true };
}

/** 표지를 세운 이동인가 — 이력 이동(POP)은 아니다 */
export function isSessionExitNav(state: unknown, historyAction: string): boolean {
  return historyAction !== 'POP' && typeof state === 'object' && state !== null && (state as { sessionExit?: unknown }).sessionExit === true;
}

type Leave = { currentLocation: Pick<Location, 'pathname'>; nextLocation: Pick<Location, 'pathname' | 'state'>; historyAction: string };

/** 다른 화면으로 떠나는 이동을 멈추고 확인을 물어야 하는가 — 같은 화면 안(해시 탭 · 검색)과 표지 이동은 묻지 않는다 */
export function leaveNeedsConfirm(dirty: boolean, { currentLocation, nextLocation, historyAction }: Leave): boolean {
  return dirty && currentLocation.pathname !== nextLocation.pathname && !isSessionExitNav(nextLocation.state, historyAction);
}
