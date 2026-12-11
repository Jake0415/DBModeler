/**
 * 알림 조회 문(T-P3-703 수정 1) — 이 화면의 사람과 지금 세션의 사람이 다를 수 있으면 알림을 묻지도 보이지도 않는다(BH-_shell-062).
 * - open: 평소 / checking: 세션이 끝났다는 신호(bye)를 받고 누구의 세션인지 아직 모름 / switched: 다른 사람으로 바뀜 — 새로고침 전까지
 * 여닫는 곳은 NotifyWatch 하나(셸이 사라지거나 계정이 바뀌면 다시 open).
 */
import { useSyncExternalStore } from 'react';

export type NotifyGate = 'open' | 'checking' | 'switched';

let gate: NotifyGate = 'open';
const subs = new Set<() => void>();
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};

export const gateNow = (): NotifyGate => gate;
export const useGate = (): NotifyGate => useSyncExternalStore(subscribe, gateNow);
export function setGate(next: NotifyGate): void {
  if (gate === next) return;
  gate = next;
  subs.forEach((f) => f());
}
