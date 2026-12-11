import { describe, expect, it } from 'vitest';
import { classFields, classNameLocks, itemReservation, orderItems, type BasketItem } from '../../src/approvals/class-items.js';
import { parseApprovalCreate } from '../../src/approvals/approvals-input.js';
import { withItemIndex } from '../../src/approvals/approvals.service.js';
import { AppError, fail } from '../../src/common/errors.js';

// T-P3-302 — 분류(class) 신청 항목: 본문 · 순서 · 예약 · 이름 잠금 · 항목 오류의 순번
const it0 = (o: Partial<BasketItem> & Pick<BasketItem, 'key' | 'kind' | 'op' | 'name'>): BasketItem => ({ abbr: '', ...o });
const body = (items: unknown[]) => ({ type: 'dict', basket: 'b', title: 't', why: 'w', items });
const ADD = { kind: 'class', op: 'add', name: '일련', after: { name: ' 일련 ', fw: '번호', groupId: 'DG-O01', description: '' } };
const thrown = (f: () => unknown): Record<string, unknown> => { try { f(); } catch (e) { return (e as AppError).getResponse() as Record<string, unknown>; } throw new Error('던지지 않음'); };

describe('[T-P3-302] 분류 신청 본문', () => {
  it('계약 조각 모양 그대로(key 없이) 받는다 — 추가 · 변경 · 사용 중지', () => {
    const x = parseApprovalCreate(body([ADD, { kind: 'class', op: 'change', id: 'DC-1', ver: 2, name: '금액', after: { description: '새' } }, { kind: 'class', op: 'retire', id: 'DC-2', ver: 1, name: '옛', why: ' 안 씀 ' }]));
    expect(x.items).toEqual([
      { key: 'class-1', kind: 'class', op: 'add', name: '일련', abbr: '', after: { name: '일련', fw: '번호', groupId: 'DG-O01', description: '' } },
      { key: 'class-2', kind: 'class', op: 'change', name: '금액', abbr: '', itemId: 'DC-1', itemVer: 2, after: { description: '새' } },
      { key: 'class-3', kind: 'class', op: 'retire', name: '옛', abbr: '', itemId: 'DC-2', itemVer: 1, why: '안 씀' },
    ]);
  });

  it('모양이 틀리면 400 — 어느 항목의 어느 칸인지', () => {
    const field = (item: object) => thrown(() => parseApprovalCreate(body([ADD, item]))).field;
    expect(field({ ...ADD, itemId: 'x' })).toBe('items[1].itemId');
    expect(field({ kind: 'class', op: 'delete', id: 'x', ver: 1, name: 'a' })).toBe('items[1].op');
    expect(field({ kind: 'class', op: 'retire', id: 'x', ver: 1, name: 'a' })).toBe('items[1].why');
    expect(field({ kind: 'class', op: 'change', id: 'x', ver: 1, name: 'a', after: {} })).toBe('items[1].after');
    expect(field({ ...ADD, name: `a${String.fromCharCode(0)}b` })).toBe('items[1].name');
  });
});

describe('[T-P3-302] 순서 · 예약 · 잠금', () => {
  it('새 단어 → 새 분류 → 도메인 → 용어, 분류의 변경 · 사용 중지는 맨 뒤. 새 분류 이름으로 시작하는 새 도메인은 그 분류에 기댄다', () => {
    const got = orderItems([
      it0({ key: 't', kind: 'term', op: 'add', name: '고객순번' }), it0({ key: 'r', kind: 'class', op: 'retire', name: '옛', id: 'DC-9', ver: 1 }),
      it0({ key: 'd', kind: 'domain', op: 'add', name: '순번N5' }), it0({ key: 'c', kind: 'class', op: 'add', name: '순번' }), it0({ key: 'w', kind: 'word', op: 'add', name: '순번' }),
    ]);
    expect(got.map((x) => x.key)).toEqual(['w', 'c', 'd', 't', 'r']);
    expect(got.find((x) => x.key === 'd')!.dep).toContain('순번');
  });

  it('예약은 (class, 이름) 또는 (class, id · 버전), 이름 잠금은 이름이 생기거나 남는 것만(그룹과 상관없이)', () => {
    expect(itemReservation(it0({ key: 'c', kind: 'class', op: 'add', name: '순번' }))).toMatchObject({ res: 'new', kind: 'class' });
    expect(itemReservation(it0({ key: 'c', kind: 'class', op: 'change', name: '순번', id: 'DC-1', ver: 3 }))).toMatchObject({ res: 'edit', kind: 'class', itemId: 'DC-1', expectedVer: 3 });
    const locks = classNameLocks([
      { kind: 'class', op: 'add', name: '가', after: { name: '가', groupId: 'A' } }, { kind: 'class', op: 'change', name: '옛', after: { name: '가', groupId: 'B' } },
      { kind: 'class', op: 'retire', name: '나' }, { kind: 'word', op: 'add', name: '다' },
    ]);
    expect(locks).toHaveLength(2);
    expect(locks[0]).toBe(locks[1]);
  });

  it('분류의 칸만 고른다(앞뒤 공백 없이)', () => expect(classFields({ name: ' 가 ', fw: '번호', warnAtSubmit: ['x'], groupId: 3 })).toEqual({ name: '가', fw: '번호' }));
});

describe('[T-P3-302] 항목 오류 — 분류는 요청 순번으로', () => {
  const items = [{ key: 'w', kind: 'word' }, { key: 'class-2', kind: 'class' }];
  const of = (e: unknown) => (withItemIndex(e, items) as AppError).getResponse();
  it('409의 key 목록 · 400의 항목별 문제에서 분류만 바꾸고 상태 · 코드 · 문구는 그대로', () => {
    const stale = fail('CONFLICT_STALE_REVISION', undefined, { field: 'items', detail: { items: ['w', 'class-2'] } });
    expect(of(stale)).toEqual({ ...(stale.getResponse() as object), detail: { items: ['w', 1] } });
    expect((withItemIndex(stale, items) as AppError).getStatus()).toBe(409);
    const bad = fail('VALIDATION_FORMAT', { label: '신청 항목' }, { field: 'items', detail: { reason: 'r', items: [{ key: 'class-2', problems: [1] }, { key: 'w', problems: [] }] } });
    expect((of(bad) as { detail: unknown }).detail).toEqual({ reason: 'r', items: [{ index: 1, problems: [1] }, { key: 'w', problems: [] }] });
  });
  it('분류가 없거나 항목 오류가 아니면 그대로', () => {
    const e = fail('CONFLICT_STALE_REVISION', undefined, { detail: { items: ['w'] } }), other = fail('NOT_FOUND'), raw = new Error('x');
    expect(withItemIndex(e, [items[0]!])).toBe(e);
    expect(withItemIndex(other, items)).toBe(other);
    expect(withItemIndex(raw, items)).toBe(raw);
  });
});
