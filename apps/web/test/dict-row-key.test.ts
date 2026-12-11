// @vitest-environment jsdom
// 바구니 행 키(T-P3-048 · F-761 · F-830 · F-855) — 같은 ms에 많은 행을 담아도 키가 겹치지 않아 행을 잃지 않는다
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_BASKET, newRowKey, orderRows, readBasket, removeRow, writeBasket, type BasketRow } from '../src/pages/dictionary/request/basket';

beforeEach(() => {
  localStorage.clear();
  // 시각 · 난수가 모두 같은 최악의 경우
  vi.spyOn(Date, 'now').mockReturnValue(1_800_000_000_000);
  vi.spyOn(Math, 'random').mockReturnValue(0.123456789);
});
afterEach(() => vi.restoreAllMocks());

const word = (key: string, name: string): BasketRow => ({ key, kind: 'word', op: 'add', name, abbr: name }) as BasketRow;

describe('newRowKey', () => {
  it('같은 시각 · 같은 난수로 5,000개를 만들어도 모두 다르고, 신청 항목 키 상한(64자) 안이다', () => {
    const keys = Array.from({ length: 5000 }, () => newRowKey());
    expect(new Set(keys).size).toBe(5000);
    expect(Math.max(...keys.map((k) => k.length))).toBeLessThanOrEqual(64);
  });
  it('다른 탭 · 새로고침(모듈을 다시 읽음)에서 만든 키와도 겹치지 않는다', async () => {
    const all = Array.from({ length: 1000 }, () => newRowKey());
    for (let i = 0; i < 3; i++) {
      vi.resetModules();
      const tab = await import('../src/pages/dictionary/request/basket');
      all.push(...Array.from({ length: 1000 }, () => tab.newRowKey()));
    }
    expect(new Set(all).size).toBe(4000);
  });
  it('한꺼번에 담은 501행이 순서를 정한 뒤에도 모두 남는다', () => {
    const rows = Array.from({ length: 501 }, (_, i) => word(newRowKey(), `대량${i}`));
    expect(new Set(orderRows(rows).map((x) => x.name)).size).toBe(501);
  });
  it('저장된 옛 모양의 키도 그대로 읽고 · 순서를 정하고 · 뺀다(새 키와 섞여도)', () => {
    const old = word('bmj8x2k1tab3d', '옛행');
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [old, word(newRowKey(), '새행')] }, new Date());
    const b = readBasket(localStorage, 'tmod');
    expect(b.items[0]!.key).toBe('bmj8x2k1tab3d');
    expect(orderRows(b.items).map((x) => x.name)).toEqual(['옛행', '새행']);
    expect(removeRow(b, 'bmj8x2k1tab3d').items.map((x) => x.name)).toEqual(['새행']);
  });
});
