// 세션 종료 이동 표지 — 미저장 확인(useBlocker)의 예외는 경로가 아니라 로그아웃 성공 · 401 처리가 세운 표지로만(TP109-14).
import { describe, expect, it } from 'vitest';
import { exitState, isSessionExitNav, leaveNeedsConfirm } from '../src/session/sessionExit';

const loc = (pathname: string, state: unknown = null) => ({ pathname, search: '', hash: '', state, key: 'k' });
const here = loc('/settings');

describe('세션 종료 표지 — TP109-14', () => {
  it('[TP109-14][BH-settings-141] 표지 없는 /login · /error 이동(밀기 · 바꾸기 · 이력)은 확인을 묻는다', () => {
    for (const action of ['PUSH', 'REPLACE', 'POP'] as const) {
      expect(leaveNeedsConfirm(true, { currentLocation: here, nextLocation: loc('/login'), historyAction: action })).toBe(true);
      expect(leaveNeedsConfirm(true, { currentLocation: here, nextLocation: loc('/error'), historyAction: action })).toBe(true);
    }
  });

  it('[TP109-14][BH-settings-141] 로그아웃 · 401 처리가 세운 표지 이동만 예외 — 이력 이동(뒤로 · 앞으로)은 표지가 남아 있어도 묻는다', () => {
    const marked = loc('/login', exitState(null));
    expect(leaveNeedsConfirm(true, { currentLocation: here, nextLocation: marked, historyAction: 'REPLACE' })).toBe(false);
    expect(leaveNeedsConfirm(true, { currentLocation: here, nextLocation: marked, historyAction: 'PUSH' })).toBe(false);
    expect(leaveNeedsConfirm(true, { currentLocation: here, nextLocation: marked, historyAction: 'POP' })).toBe(true);
    expect(isSessionExitNav({ sessionExit: 'yes' }, 'REPLACE')).toBe(false);
    expect(isSessionExitNav(null, 'REPLACE')).toBe(false);
  });

  it('[TP109-14] 같은 화면 안 이동 · 미저장 입력 없음은 묻지 않고, 표지는 기존 이유(reason)를 지키며 덧붙는다', () => {
    expect(leaveNeedsConfirm(true, { currentLocation: here, nextLocation: loc('/settings'), historyAction: 'REPLACE' })).toBe(false);
    expect(leaveNeedsConfirm(false, { currentLocation: here, nextLocation: loc('/login'), historyAction: 'PUSH' })).toBe(false);
    expect(exitState({ reason: '권한 없음' })).toEqual({ reason: '권한 없음', sessionExit: true });
  });
});
