/**
 * 엔터티 분류(문서 칸 cls — T-P5-405 엔터티 탭에서 K · M · A를 고름, 옛 값 포함) · 미준수 수.
 * 머리 · 부제의 분류 글자는 문서 값 그대로(목업 nodeHTML `<span class="cls">${e.c}</span>` · 1402 ‘분류 ’ + e.c — 이름 추정 없음).
 * TP5405-03: 예전(G6F08)에는 문서에 분류 칸이 없어 물리명 · 이름으로 추정했지만, 이제 분류는 문서 칸이고 ‘없음’으로 고르면 칸을 지운다(model-doc
 * setEntityClassLevel) — 추정하면 ‘없음’으로 바꿔도 캔버스가 추정 분류를 계속 보인다. 그래서 분류가 없으면 빈 글자.
 */
import type { AttrSnap, EntitySnap } from '@neodb/model-doc';

export type EntityCls = 'K' | 'M' | 'A' | 'H';
export const CLS_WORD: Record<EntityCls, string> = { K: '코드', M: '기본', A: '내역', H: '이력' };

/** 머리 · 부제의 분류 글자 — 문서 분류 값(BH-model-540 ‘캔버스 노드 분류 표시도 바뀜’), 없으면 빈 글자(분류 없음) */
export function entityCls(e: Pick<EntitySnap, 'cls'>): string {
  return e.cls ?? '';
}

/**
 * 보안 탭 ‘분류어 ‘<말>’ → _<글자>’ 안내의 분류(목업 1409 — 새 엔터티 용어의 접미 제안) — 문서 분류가 있으면 그 값, 없으면 물리명 접미(_K/_CD · _M · _A/_T/_D/_L · _H/_HIST)와
 * 이름 끝말(코드 · 분류 / 내역 · 상세 · 거래 / 이력)로 추정(G6F08 스스로 정함, 판정할 것이 없으면 기준 정보 M). 표시용 분류(entityCls)에는 쓰지 않는다.
 */
export function clsHint(e: Pick<EntitySnap, 'name' | 'phys' | 'cls'>): string {
  if (e.cls) return e.cls;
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
