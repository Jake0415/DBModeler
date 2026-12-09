/**
 * 엔터티 분류(K · M · A · H — 03-erd-editor 64 · 13-erp-sample-tree-review 93: 코드 · 분류 K, 기준 정보 M, 거래 A, 이력 H) · 미준수 수.
 * 문서(model-doc)에는 분류 칸이 없어 물리명 접미(_K/_CD · _M · _A/_T/_D/_L · _H/_HIST)와 이름 끝말(코드 · 분류 / 내역 · 상세 · 거래 / 이력)로 판정한다
 * (G6F08 스스로 정함 — 목업 데이터의 e.c를 대신. 판정할 것이 없으면 기준 정보 M).
 */
import type { AttrSnap, EntitySnap } from '@neodb/model-doc';

export type EntityCls = 'K' | 'M' | 'A' | 'H';
export const CLS_WORD: Record<EntityCls, string> = { K: '코드', M: '기본', A: '내역', H: '이력' };

export function entityCls(e: Pick<EntitySnap, 'name' | 'phys'>): EntityCls {
  const p = (e.phys || '').toUpperCase();
  const n = e.name || '';
  if (/_(H|HIST|HST)$/.test(p) || /이력$/.test(n)) return 'H';
  if (/_(K|CD)$/.test(p) || /(코드|분류)$/.test(n)) return 'K';
  if (/_(A|T|D|L|DTL|TXN)$/.test(p) || /(내역|상세|거래|명세)$/.test(n)) return 'A';
  return 'M';
}

/** 미준수 속성 수(조합 가능 · 미등록 단어) — 판정이 있으면 그것, 없으면 문서 표시 s */
export function badCount(e: EntitySnap, judge?: ReadonlyMap<string, string>): number {
  if (e.ref) return 0;
  return e.attrs.filter((a: AttrSnap) => {
    const s = judge?.get(a.id) ?? a.s;
    return s === 'comb' || s === 'unreg';
  }).length;
}
