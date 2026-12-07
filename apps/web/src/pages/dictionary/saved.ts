/**
 * 저장한 검색(DX-20 · MD-36) — 목업 dictionary.html 763 ~ 776줄. 사용자별 브라우저 저장(`dbm-saved-search-{사용자 id}`) · 맨 위에 넣고 최대 20개.
 * 서버 저장 계약이 없어 브라우저 저장소에만 둔다(BH-dictionary-053 ~ 057). 조건은 주소 키 모양(condParams) 그대로.
 */
import type { Cond } from './cond';
import { condParams } from './cond';

export const SAVED_MAX = 20;
export interface Saved {
  name: string;
  /** 주소 키 모양 조건(q · kind · src) */
  c: Record<string, string>;
}
type Store = Pick<Storage, 'getItem' | 'setItem'>;

export const savedKey = (userId: string): string => `dbm-saved-search-${userId}`;

const isSaved = (v: unknown): v is Saved =>
  typeof v === 'object' && v !== null && typeof (v as Saved).name === 'string' && typeof (v as Saved).c === 'object' && (v as Saved).c !== null;

/** 읽기 — 깨진 값 · 모양이 다른 항목은 버린다 */
export function loadSaved(s: Store, userId: string): Saved[] {
  try {
    const v: unknown = JSON.parse(s.getItem(savedKey(userId)) ?? '[]');
    return Array.isArray(v) ? v.filter(isSaved) : [];
  } catch {
    return [];
  }
}

export const storeSaved = (s: Store, userId: string, list: readonly Saved[]): void => s.setItem(savedKey(userId), JSON.stringify(list.slice(0, SAVED_MAX)));

const p2 = (n: number) => String(n).padStart(2, '0');
/** 이름이 빈 저장 검색의 시각 — YYYY-MM-DD HH:mm(§11.3) */
export const nowStr = (d: Date): string => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;

/** 맨 위에 넣고 20개만 — 이름이 비면 ‘{검색어 또는 검색} · {시각}’ */
export function addSaved(list: readonly Saved[], name: string, c: Cond, now: Date): Saved[] {
  const nm = name.trim() || `${c.q.trim() || '검색'} · ${nowStr(now)}`;
  return [{ name: nm, c: condParams(c) }, ...list].slice(0, SAVED_MAX);
}

export const removeSaved = (list: readonly Saved[], i: number): Saved[] => list.filter((_, j) => j !== i);

/** [링크] — 그 조건이 담긴 주소 */
export const savedLink = (origin: string, pathname: string, c: Record<string, string>): string => {
  const s = new URLSearchParams(c).toString();
  return `${origin}${pathname}${s ? `?${s}` : ''}`;
};
