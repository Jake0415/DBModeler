/** 표준 맞추기 → 용어 자동분석으로 행 넘기기(BH-standardize-055 · 056 — 목업 standardize.html 255 ~ 268). 행 종류를 함께 보낸다: E:엔터티 | A:엔터티.속성 */
import type { StdAlignRow } from '../standardize/port';

export const HANDOFF_KEY = 'neodb-wiz-rows';
export const NO_TARGET = '넘길 행이 없습니다 — 지금 필터에 보이는 행 중 사전에 없는 단어 · 용어(조합 가능 · 미등록 단어)가 없습니다. [할 일] 칩으로 바꾸거나 행을 고르세요';

type Row = Pick<StdAlignRow, 'kind' | 'entityId' | 'itemId' | 'st'>;
const noDict = (r: Row) => r.st === 'comb' || r.st === 'unreg';
/** 고른 행 중 사전에 없는 것, 없으면 보이는 행 중 — 넓히지 않는다 */
export function noDictTargets<T extends Row>(visible: readonly T[], chosen: readonly T[]): T[] {
  const c = chosen.filter(noDict);
  return c.length ? c : visible.filter(noDict);
}

/** 마법사 주소 — 열쇠가 길면 세션 저장(rows=@s) */
export function wizardHandoff(areaId: string, rows: readonly Row[]): string {
  const keys = rows.map((r) => (r.kind === 'entity' ? `E:${r.entityId}` : `A:${r.entityId}.${r.itemId}`));
  const enc = encodeURIComponent;
  let q = enc(keys.join('|'));
  if (q.length > 1500) {
    try {
      sessionStorage.setItem(HANDOFF_KEY, JSON.stringify({ area: areaId, rows: keys }));
      q = '@s';
    } catch {
      /* 저장이 막힘 — 긴 주소 그대로 */
    }
  }
  return `/term-wizard?area=${enc(areaId)}&from=standardize&ents=${enc([...new Set(rows.map((r) => r.entityId))].join(','))}&rows=${q}&auto=1`;
}
