// 사전 신청 전환(candLinks) · 표준 맞추기 후보 묶기(T-P3-203)
import { describe, expect, it } from 'vitest';
import * as C from '../../src/pages/dictionary/request/candLink';
import type { BasketRow } from '../../src/pages/dictionary/request/basket';
import { candItems } from '../../src/pages/standardize/candReg';
import { actionDim, applyFlash } from '../../src/pages/standardize/rules';

const open: C.CandOpen = { id: 'c1', name: '수령자', kind: 'word', abbr: '', places: 3 };
const row = (o: Partial<BasketRow> = {}): BasketRow => ({ key: 'k1', kind: 'word', op: 'add', name: '수령자', ...o });
const marked = C.markCand(row(), open);

describe('candLinks', () => {
  it('cand.decide가 있고 이름 · 종류를 바꾸지 않은 추가 항목에만', () => {
    expect(C.candLinksOf([marked], true)).toEqual([{ candId: 'c1', itemKey: 'k1' }]);
    expect(C.candLinksOf([marked], false)).toEqual([]);
    expect(C.candLinksOf([{ ...marked, name: '수취인' }, { ...marked, kind: 'term' }, { ...marked, op: 'change' }, row()], true)).toEqual([]);
    expect(C.candLinksOf([marked, { ...marked, key: 'k2' }], true)).toHaveLength(1);
    const body = { type: 'dict' } as never;
    expect(C.withCandLinks(body, [marked], false)).toBe(body);
    expect(C.withCandLinks(body, [marked], true).candLinks).toHaveLength(1);
  });
  it('100건을 넘으면 조용히 버리지 않고 막는다 — 100건까지 · 권한이 없으면 막지 않는다', () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => ({ ...marked, key: `k${i}`, cand: { ...marked.cand!, id: `c${i}` } }));
    expect(C.candLinksOf(many(101), true)).toHaveLength(101);
    expect(C.candLinkBlock(many(100), true)).toBeNull();
    expect(C.candLinkBlock(many(101), false)).toBeNull();
    expect(C.candLinkBlock(many(101), true)).toBe('후보 연결은 한 번에 100건까지입니다(지금 101건) — 바구니를 나눠 신청하세요');
  });
  it('다른 이름 · 종류로 담은 행에는 후보를 적지 않는다', () => {
    expect(marked.cand).toEqual({ id: 'c1', name: '수령자', kind: 'word' });
    for (const r of [row({ name: 'x' }), row({ kind: 'term' })]) expect(C.markCand(r, open).cand).toBeUndefined();
    expect(C.markCand(row(), undefined).cand).toBeUndefined();
  });
  it('연결 거절 — 그 후보(또는 전부)의 표시를 뺀다', () => {
    expect(C.candRefused(409, { code: 'CONFLICT_STATE', message: '', detail: { reason: 'cand', candId: 'c1' } } as never)).toBe('c1');
    expect(C.candRefused(409, { code: 'CONFLICT_STATE', message: '', detail: { reason: 'cand' } } as never)).toBe('all');
    expect(C.candRefused(400, { code: 'VALIDATION_FORMAT', message: '', field: 'candLinks' } as never)).toBe('all');
    expect(C.candRefused(409, { code: 'CONFLICT_DUPLICATE', message: '' } as never)).toBeNull();
    const b = { items: [marked, { ...marked, key: 'k2', cand: { ...marked.cand!, id: 'c2' } }], reason: '', dupWhy: '', at: '' };
    expect(C.dropCand(b, 'c1').items.map((x) => x.cand?.id)).toEqual([undefined, 'c2']);
    expect(C.dropCand(b, 'all').items.every((x) => !x.cand)).toBe(true);
  });
  it('띠 · 사유 문구', () => {
    expect(C.candBannerHead(open, () => '를')).toBe('후보 ‘수령자’를 단어 신청으로 전환');
    expect(C.candBannerRest(open, true)).toContain('후보가 이 신청에 연결됩니다');
    expect(C.candBannerRest(open, false)).not.toContain('연결');
    expect(C.candReason(open)).toBe('후보 큐 3곳 발생 — 수령자');
  });
});

describe('표준 맞추기 후보 등록', () => {
  const r = (o: object) => ({ kind: 'attr', itemId: 'a1', entityId: 'e1', entityName: '고객', name: '수령자명', cand: '수령자', ...o }) as never;
  it('같은 단어는 한 항목, 속성 · 엔터티 위치', () => {
    expect(candItems([r({}), r({ itemId: 'a2', name: '수령자코드' }), r({ kind: 'entity', itemId: 'e1', name: '납기', cand: null }), r({ name: ' ', cand: null })], 'A', 2)).toEqual([
      { kind: 'word', name: '수령자', places: [{ areaId: 'A', ver: 2, entId: 'e1', entName: '고객', attrId: 'a1', attrName: '수령자명' }, { areaId: 'A', ver: 2, entId: 'e1', entName: '고객', attrId: 'a2', attrName: '수령자코드' }] },
      { kind: 'word', name: '납기', places: [{ areaId: 'A', ver: 2, entId: 'e1', entName: '고객', attrId: null, attrName: null }] },
    ]);
  });
  it('흐리게 이유 · 결과 알림', () => {
    expect(actionDim('cand_register', true)).toBeNull();
    expect(actionDim('wait_prior', false)).toBeNull();
    expect(actionDim('cand_register', false)).toBe('후보 등록 권한이 없습니다');
    expect(applyFlash({ applied: 0, kept: 0, confirmed: 0, requested: 0, docId: null, cand: 2 })).toContain('후보 발생 위치 2건 등록');
  });
});
