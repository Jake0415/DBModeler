/**
 * 사전 칸(PN-32 · T-P2-406g) 순수 판정 — 목업 model.html renderDict 217 · 바구니 231 · 용어 자동분석 229.
 * - 보안(개인정보) · 신청 중 문서는 사전 검색 결과(DictSearchItem)에 칸이 없다 — 배지는 출처만.
 */
import type { AttrInput } from '@neodb/model-doc';
import type { DictSearchItem } from '@neodb/api-client';
import type { BasketRow } from '../../dictionary/request/basket';
import { newRowKey } from '../../dictionary/request/basket';

export const DICT_LIMIT = 80;

export const dictMoreText = (total: number, shown: number): string | null => (total > shown ? `${total.toLocaleString()}건 중 ${shown}건 — 이름이나 약어를 더 입력하세요` : null);
export const dictNoneText = (q: string): string => `‘${q}’에 맞는 표준 용어가 없습니다 — 아래 [후보 등록]으로 후보 큐에 올리세요.`;
export const srcBadge = (t: DictSearchItem): { text: string; cls: string } => (t.src === 'common' ? { text: '공통', cls: 'b-info' } : { text: '기관', cls: 'b-neutral' });

/** 용어 → 속성(이름 · 물리명 · 도메인 · 타입 — MD-50). 도메인 타입을 못 읽었으면 타입 칸은 넣지 않는다 */
export function termAttrInput(t: DictSearchItem, dt: { type: string | null; len: number | null; scale: number | null } | null): AttrInput {
  return { name: t.name, phys: t.abbr, dom: t.domainName, ...(dt ? { type: dt.type, len: dt.len, scale: dt.scale } : {}), pk: false, nn: false };
}

/** 바구니 ‘용어 추가’ 줄(BH-model-084) — 분해 · 약어는 사전 화면에서 */
export function basketRowOf(name: string, areaName: string, entName: string | null): BasketRow {
  return { key: newRowKey(), kind: 'term', op: 'add', name, from: `모델 ${areaName}${entName ? ` › ${entName}` : ''}` };
}

export const wizardHref = (area: string, ent: string | null): string => `/term-wizard?area=${encodeURIComponent(area)}&from=model${ent ? `&ents=${encodeURIComponent(ent)}` : ''}`;
