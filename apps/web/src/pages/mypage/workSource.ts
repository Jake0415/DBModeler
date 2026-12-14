/**
 * 마이페이지 › 내 작업의 자료 모으기(T-P4-204 수정 1 — 리뷰 1 TP4204-02 · 03, BH-mypage-035).
 * - 02: 목록 API는 쪽(nextCursor)으로 온다. 첫 쪽만 받고 내 것을 거르면 다음 쪽의 내 기록이 빠져 빈 목록처럼 보인다 —
 *   끝까지(상한까지) 이어 읽고, 상한에 닿으면 more로 알린다(화면이 안내). 서버에 ‘내 기록만’ 읽기가 생기면 그쪽으로(BE 후속).
 * - 03: 목업 mypage.html 161줄 — 후보의 사용처(loc) 중 내가 등록한 것마다 한 행(남이 만든 후보에 내가 더한 사용처도).
 *   목록 응답에는 사용처가 없어 상세(candidatesGet places)를 읽는다. 사용처가 없는 남의 후보만 읽지 않는다(재리뷰 1 R01).
 */
import type { CandPlace, Candidate } from '@neodb/api-client';

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

/** 쪽을 이어 읽는다 — nextCursor가 없을 때까지, 최대 maxPages쪽. 남은 쪽이 있으면 more */
export async function collectPages<T>(fetch: (cursor?: string) => Promise<Page<T>>, maxPages: number): Promise<{ items: T[]; more: boolean }> {
  const items: T[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < maxPages; i++) {
    const p = await fetch(cursor);
    items.push(...p.items);
    if (!p.nextCursor) return { items, more: false };
    cursor = p.nextCursor;
  }
  return { items, more: true };
}

/**
 * 상세를 읽어 볼 후보 — 내가 만든 것 · 사용처가 하나라도 있는 것(남이 만든 후보에 내가 더했을 수 있음).
 * 재리뷰 1 TP4204-R01: 남이 사용처 없이 만든 후보에 내가 첫 사용처를 더하면 사용처가 1개다(candidates.ts 등록 허용) — 1개도 읽는다.
 */
export const mayHaveMine = (c: Pick<Candidate, 'createdBy' | 'placeCount'>, me: string): boolean => c.createdBy.id === me || c.placeCount > 0;

export interface CandRow {
  cand: Pick<Candidate, 'id' | 'kind' | 'name' | 'state' | 'createdAt' | 'createdBy'>;
  /** 내가 등록한 사용처 — 상세를 못 읽었으면 null */
  place: Pick<CandPlace, 'at' | 'entName' | 'attrName'> | null;
}

/** 후보 하나의 내 행들 — 내 사용처마다 한 행. 상세가 없고(404) 내가 만든 후보면 사용처 없이 한 행 */
export function candRowsOf(c: CandRow['cand'], places: ReadonlyArray<CandPlace> | null, me: string): CandRow[] {
  const mine = (places ?? []).filter((p) => p.by.id === me);
  if (mine.length) return mine.map((place) => ({ cand: c, place }));
  return c.createdBy.id === me ? [{ cand: c, place: null }] : [];
}

/** 행의 ‘엔터티.속성’(속성이 없으면 엔터티만) */
export const placeText = (p: Pick<CandPlace, 'entName' | 'attrName'>): string => (p.attrName ? `${p.entName}.${p.attrName}` : p.entName);

/** 동시에 n개까지 */
export async function mapLimited<T, R>(xs: readonly T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array<R>(xs.length);
  let next = 0;
  const run = async () => {
    while (next < xs.length) {
      const i = next++;
      out[i] = await fn(xs[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, xs.length) }, run));
  return out;
}
