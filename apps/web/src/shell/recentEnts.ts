/** 최근 연 엔터티(목업 app.js 3007 ~ 3009줄 noteRecent — BH-model-137). 이 브라우저에 사용자마다 셋까지 */
export interface RecentEnt {
  area: string;
  areaName: string;
  /** 영역의 시스템 코드 — 그릴 때 지금 조회 범위(model.view)를 다시 본다 */
  system: string;
  id: string;
  name: string;
}

export const RECENT_EVENT = 'neodb-recent';
const MAX = 3;
export const recentKey = (uid: string): string => `neodb-recent-ent-${uid}`;

const isRecent = (x: unknown): x is RecentEnt => !!x && typeof x === 'object' && (['area', 'areaName', 'system', 'id', 'name'] as const).every((k) => typeof (x as Record<string, unknown>)[k] === 'string');

export function listRecent(uid: string): RecentEnt[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(recentKey(uid)) ?? '[]');
    return Array.isArray(v) ? v.filter(isRecent).slice(0, MAX) : [];
  } catch {
    return [];
  }
}

/** 그 영역들의 기록을 지운다 */
export function dropRecent(uid: string, areas: readonly string[]): void {
  try {
    localStorage.setItem(recentKey(uid), JSON.stringify(listRecent(uid).filter((x) => !areas.includes(x.area))));
  } catch {
    return; // 지우지 못해도 그릴 때마다 거른다
  }
  window.dispatchEvent(new Event(RECENT_EVENT));
}

/** 기록 — 맨 위가 이미 그 엔터티면 그대로 */
export function noteRecent(uid: string, r: RecentEnt): void {
  const was = listRecent(uid);
  if (was[0] && was[0].area === r.area && was[0].id === r.id) return;
  try {
    localStorage.setItem(recentKey(uid), JSON.stringify([r, ...was.filter((x) => !(x.area === r.area && x.id === r.id))].slice(0, MAX)));
  } catch {
    return; // 기억하지 못하면 목록도 그대로
  }
  window.dispatchEvent(new Event(RECENT_EVENT));
}
