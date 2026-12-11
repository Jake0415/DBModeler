/**
 * 표준 맞추기 ‘후보 등록’(BH-standardize-060 · 목업 standardize.html 464줄) — 적용한 행을 (단어 후보 + 발생 위치)로 바꾼다.
 * 단어 = 서버 판정이 알려 준 모르는 단어(cand), 없으면 이름. 같은 단어는 한 항목으로 묶는다. 빠진 행(재검토 · 사라짐)은 부르는 쪽이 뺀다.
 */
import type { CandPlaceInput, CandRegisterItem } from '@neodb/api-client';
import type { StdAlignRow } from './port';

export function candItems(rows: readonly StdAlignRow[], areaId: string, ver: number): CandRegisterItem[] {
  const by = new Map<string, CandPlaceInput[]>();
  for (const r of rows) {
    const word = (r.cand ?? r.name).trim();
    if (!word || !r.entityName.trim()) continue;
    const attr = r.kind === 'attr' && !!r.name.trim();
    const places = by.get(word) ?? [];
    places.push({ areaId, ver, entId: r.entityId, entName: r.entityName, attrId: attr ? r.itemId : null, attrName: attr ? r.name : null });
    by.set(word, places);
  }
  return [...by].map(([name, places]) => ({ kind: 'word', name, places }));
}
