/**
 * 일괄 처리 창의 쓰기 확인 — 창이 열린 동안 동료가 바꾼 값을 덮지 않는다(정의 한 번에 입력 · 값 고르기 공용, T-P3-015b 수정 1).
 * 화면은 칸마다 사용자가 본 값(was)을 들고 있고, 쓰기 직전 문서의 지금 값과 다르면 그 칸은 쓰지 않는다.
 */
import type { ModelCheckItems } from './modelCheckPort';

/** 칸 하나 — ai null = 엔터티 · was = 사용자가 본 값 */
export interface SeenField {
  e: string;
  ai: string | null;
  f: 'name' | 'desc';
  was: string;
}

/** 그 칸의 지금 값 — 지워졌으면 null */
export function fieldNow(items: ModelCheckItems, x: Pick<SeenField, 'e' | 'ai' | 'f'>): string | null {
  const e = items.entities.find((y) => y.id === x.e);
  const o = x.ai ? e?.attrs.find((a) => a.id === x.ai) : e;
  return o ? (o[x.f] ?? '') : null;
}

/** 본 값과 지금 값이 다른가(지워짐 포함) */
export const movedField = (items: ModelCheckItems, x: SeenField): boolean => fieldNow(items, x) !== x.was;
