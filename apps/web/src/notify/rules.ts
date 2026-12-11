/** 알림 센터 순수 함수(T-P3-703) — 목록 합치기 · 이동할 곳. 칩 · 종류는 @neodb/domain NOTIFY_CHIPS */
import type { Notification } from '@neodb/api-client';
import { isNotifyHref } from '@neodb/domain';
import { screenOf } from '../screens';

/** 최신순(id 내림차순 — 글자가 아니라 수) 목록에 하나를 넣는다. 같은 id는 새 것으로 바꾼다 */
export function mergeItem(items: readonly Notification[], item: Notification): Notification[] {
  return [...items.filter((x) => x.id !== item.id), item].sort((a, b) => Number(b.id) - Number(a.id));
}

/** 누르면 갈 곳 — 'about' = 제품 정보 창, null = 이동하지 않음(앱 밖 주소 · 아직 없는 화면) */
export function hrefTarget(href: string): { to: string } | 'about' | null {
  if (href === '/#about' || href === '#about') return 'about';
  if (!isNotifyHref(href) || !screenOf(href.split(/[?#]/)[0]!)) return null;
  return { to: href };
}
