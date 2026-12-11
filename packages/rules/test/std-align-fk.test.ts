import { describe, expect, it } from 'vitest';
import { defaultCheckPolicy, type CheckDictEntry, type StdAlignChange, type StdAlignPick } from '@neodb/domain';
import { alignChanges, alignFkChanges, stdJudge, type ModelCheckAttr, type ModelCheckModel, type StdAlignDict } from '@neodb/rules';

/** T-P3-046 · F-052(D-005 F4-05-N2) — PK를 다른 도메인 용어로 다시 연결하면 자식 FK(여러 단계)의 타입 · 도메인도 함께 바꾼다 */
const A = (id: string, name: string, o: Partial<ModelCheckAttr> = {}): ModelCheckAttr => ({ id, name, phys: id.toUpperCase(), type: 'V', len: 10, scale: null, pk: false, nn: false, desc: '', ...o });
const T = (name: string, status: CheckDictEntry['status'] = 'active'): CheckDictEntry => ({ id: `t-${name}`, kind: 'term', name, abbr: name === '고객번호' ? 'CUST_NO' : 'OLD', ver: 1, status });
const entries = [T('옛번호', 'archived'), T('고객번호')];
const dict: StdAlignDict = {
  terms: [{ id: 't-고객번호', kind: 'term', name: '고객번호', abbr: 'CUST_NO', domainId: 'D-NO', codeId: null, ver: 1, status: 'active' }],
  domainTypes: { 'D-NO': { t: 'N', len: 12, scale: 0 } },
};
/** 고객(옛번호 PK) → 주문(FK) → 주문상세(FK의 FK), 주문 → 주문 재귀 */
function model(): ModelCheckModel {
  const E = (id: string, attrs: ModelCheckAttr[]) => ({ id, name: id, phys: `TB_${id}`, desc: '', ref: null, attrs });
  const R = (id: string, from: string, to: string, child: string, parent: string) => ({ id, from, to, kind: 'id', onDelete: null, fk: [{ child, parent }] });
  return {
    entities: [E('c', [A('c1', '옛번호', { pk: true, nn: true })]), E('o', [A('o1', '주문고객', { pk: true }), A('o2', '설명')]), E('d', [A('d1', '상세고객')])],
    relations: [R('r1', 'c', 'o', 'o1', 'c1'), R('r2', 'o', 'd', 'd1', 'o1')],
    extra: { attrs: { c1: { s: 'ok', term: 't-옛번호', domain: 'D-OLD' }, o1: { domain: 'D-OLD' } } },
  } as unknown as ModelCheckModel;
}
const relink: StdAlignPick = { itemId: 'c1', kind: 'attr', action: 'relink', termId: 't-고객번호' };
const run = (m: ModelCheckModel, picks: StdAlignPick[] = [relink], hold?: (id: string) => boolean): StdAlignChange[] =>
  alignFkChanges(m, alignChanges(stdJudge(m, { entries, open: [] }, { policy: defaultCheckPolicy() }), m, dict, picks), hold);

describe('alignFkChanges — 다시 연결의 자식 FK 전파(F-052)', () => {
  it('[F-052] 자식 · 손자 FK의 타입 · 길이 · 소수 · 도메인이 부모 키와 같아지고 이름 · 물리명 · 용어는 그대로', () => {
    const out = run(model());
    expect(out.map((c) => [c.entityId, c.itemId, c.action, c.skip])).toEqual([['o', 'o1', 'relink', undefined], ['d', 'd1', 'relink', undefined]]);
    expect(out[0]!.fields).toEqual({ t: { before: 'V', after: 'N' }, len: { before: 10, after: 12 }, scale: { before: null, after: 0 }, domain: { before: 'D-OLD', after: 'D-NO' } });
    expect(out[1]!.fields.domain).toEqual({ before: null, after: 'D-NO' });
    // 비교 필드(동료 편집 보호)는 다시 연결과 같은 칸 전부
    expect(Object.keys(out[0]!.was).sort()).toEqual(['domain', 'len', 'name', 'phys', 's', 'scale', 't', 'term'].sort());
  });

  it('[F-052] 이미 같은 자식은 빼되 그 아래 손자는 맞춘다 · 순환 관계여도 끝난다', () => {
    const m = model();
    const o1 = m.entities[1]!.attrs[0]!;
    Object.assign(o1, { type: 'N', len: 12, scale: 0 });
    m.extra!.attrs!.o1 = { domain: 'D-NO' };
    (m.relations as unknown[]).push({ id: 'r3', from: 'd', to: 'c', kind: 'nonid', fk: [{ child: 'c1', parent: 'd1' }] });
    expect(run(m).map((c) => c.itemId)).toEqual(['d1']);
  });

  it('[F-052] 건드리지 않는 것 — 지운 관계 · 지운 속성 · 참조 엔터티 · 자식을 직접 고른 행 · 동료가 바꾼 자식(hold)과 그 아래', () => {
    const del = { at: 't', by: 'u', grp: 'g' };
    const m1 = model(); Object.assign(m1.relations[0]!, { del });
    expect(run(m1)).toEqual([]);
    const m2 = model(); Object.assign(m2.entities[1]!.attrs[0]!, { del });
    expect(run(m2)).toEqual([]);
    const m3 = model(); Object.assign(m3.entities[1]!, { ref: { area: 'x', id: 'y' } });
    expect(run(m3)).toEqual([]);
    const m4 = model();
    m4.extra!.attrs!.o1 = { s: 'ok', term: 't-옛번호' };
    m4.entities[1]!.attrs[0]!.name = '옛번호';
    expect(run(m4, [relink, { ...relink, itemId: 'o1' }]).map((c) => c.itemId)).toEqual(['d1']);
    expect(run(model(), [relink], (id) => id === 'o1')).toEqual([]);
  });

  it('[F-052] 다시 연결이 아니거나 건너뛴 고름 · 타입과 도메인이 그대로면 자식을 바꾸지 않는다', () => {
    expect(run(model(), [{ itemId: 'c1', kind: 'attr', action: 'keep_ex', why: '사유' }])).toEqual([]);
    expect(run(model(), [{ ...relink, termId: 't-없음' }])).toEqual([]);
    const m = model();
    Object.assign(m.entities[0]!.attrs[0]!, { type: 'N', len: 12, scale: 0 });
    m.extra!.attrs!.c1!.domain = 'D-NO';
    expect(run(m)).toEqual([]);
  });
});
