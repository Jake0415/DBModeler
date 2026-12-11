import { describe, expect, it } from 'vitest';
import { defaultCheckPolicy, type CheckDictEntry, type StdAlignChange, type StdAlignPick } from '@neodb/domain';
import { alignChanges, alignFkPlan, stdJudge, type AlignFkPlan, type ModelCheckAttr, type ModelCheckModel, type StdAlignDict } from '@neodb/rules';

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
  plan(m, picks, hold).changes;
const plan = (m: ModelCheckModel, picks: StdAlignPick[] = [relink], hold?: (id: string) => boolean, d = dict): AlignFkPlan =>
  alignFkPlan(m, alignChanges(stdJudge(m, { entries, open: [] }, { policy: defaultCheckPolicy() }), m, d, picks), hold && ((r) => hold(r.itemId)));

describe('alignFkPlan — 다시 연결의 자식 FK 전파(F-052)', () => {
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

  it('[F-052] 수정 1 [03] 속성 id는 엔터티 안에서만 고유하다 — 같은 id의 다른 엔터티 속성은 건드리지 않고 관계가 가리키는 엔터티의 자식만 · 값 비교도 그 짝으로', () => {
    const m = model();
    // 주문(o)의 자식 FK와 같은 id를 관계 없는 엔터티(z — 먼저 나온다)가 쓴다. z의 속성은 이미 새 타입이라 id만 보면 ‘바꿀 것 없음’이 된다
    (m.entities as unknown[]).unshift({ id: 'z', name: 'z', phys: 'TB_z', desc: '', ref: null, attrs: [A('o1', '남의속성', { type: 'N', len: 12, scale: 0 })] });
    (m.relations as unknown[]).push({ id: 'r9', from: 'z', to: 'd', kind: 'nonid', fk: [{ child: 'd9', parent: 'o1' }] });
    (m.entities.find((e) => e.id === 'd')!.attrs as unknown[]).push(A('d9', '남의자식'));
    delete m.extra!.attrs!.o1;
    const out = run(m);
    expect(out.map((c) => [c.entityId, c.itemId])).toEqual([['o', 'o1'], ['d', 'd1']]);
    expect(out[0]!.was).toMatchObject({ name: '주문고객', t: 'V', len: 10 });
  });

  it('[F-052] 수정 1 [04] 한 자식을 물고 있는 다른 부모와 목표 타입 · 도메인이 다르면 그 자식과 아래는 바꾸지 않는다(안 바뀌는 부모 · 다시 연결하는 부모 둘 다)', () => {
    const m = model();
    (m.entities as unknown[]).push({ id: 'x', name: 'x', phys: 'TB_x', desc: '', ref: null, attrs: [A('x1', '옛번호', { pk: true })] });
    (m.relations as unknown[]).push({ id: 'r8', from: 'x', to: 'o', kind: 'nonid', fk: [{ child: 'o1', parent: 'x1' }] });
    m.extra!.attrs!.x1 = { s: 'ok', term: 't-옛번호', domain: 'D-OLD' };
    expect(run(m)).toEqual([]);
    expect(plan(m).review).toEqual([{ entityId: 'o', itemId: 'o1' }, { entityId: 'd', itemId: 'd1' }]);
    // 두 부모를 같은 용어로 다시 연결하면 목표가 같다 → 바꾼다
    expect(run(m, [relink, { ...relink, itemId: 'x1' }]).map((c) => c.itemId)).toEqual(['o1', 'd1']);
    // 서로 다른 용어
    const d2: StdAlignDict = { terms: [...dict.terms, { ...dict.terms[0]!, id: 't-다른', name: '다른번호', domainId: 'D-V' }], domainTypes: { ...dict.domainTypes, 'D-V': { t: 'V', len: 3, scale: null } } };
    const p = plan(m, [relink, { ...relink, itemId: 'x1', termId: 't-다른' }], undefined, d2);
    expect([p.changes, p.review.map((r) => r.itemId)]).toEqual([[], ['o1', 'd1']]);
  });

  it('[F-052] 수정 1 [05] 묶음 — 자식마다 함께 적용돼야 할 위쪽 속성 · 경로 서명은 FK 연결 · 충돌이 바뀌면 달라지고 값만 바뀌면 그대로', () => {
    const p = plan(model());
    const ref = (entityId: string, itemId: string) => ({ entityId, itemId });
    expect(p.needs.get(p.changes[0]!)).toEqual([ref('c', 'c1')]);
    expect(p.needs.get(p.changes[1]!)).toEqual([ref('o', 'o1')]);
    // 가운데 자식이 이미 같아 변경에 없으면 그 위의 변경되는 속성까지 올라간다(사슬이 끊기지 않게)
    const mid = model();
    Object.assign(mid.entities[1]!.attrs[0]!, { type: 'N', len: 12, scale: 0 });
    mid.extra!.attrs!.o1 = { domain: 'D-NO' };
    const pm = plan(mid);
    expect(pm.changes.map((c) => [c.itemId, pm.needs.get(c)])).toEqual([['d1', [ref('c', 'c1')]]]);
    const sig = (m: ModelCheckModel) => [...plan(m).groups.values()].map((x) => x.sig);
    expect([...p.groups.values()][0]!.members).toEqual([ref('o', 'o1'), ref('d', 'd1')]);
    const cut = model();
    (cut.relations as unknown[]).pop();
    expect(sig(cut)).not.toEqual(sig(model()));
    const val = model();
    Object.assign(val.entities[2]!.attrs[0]!, { len: 99 });
    expect(sig(val)).toEqual(sig(model()));
  });

  it('[F-052] 수정 2 [08] 긴 FK 경로(900단계) — needs 크기가 경로 길이에 비례한다(자식마다 바로 위 하나)', () => {
    const m = model();
    const ents = m.entities as unknown[], rels = m.relations as unknown[];
    let prev = { e: 'd', a: 'd1' };
    for (let i = 0; i < 900; i++) {
      const e = `n${i}`, a = `k${i}`;
      ents.push({ id: e, name: e, phys: `TB_${e}`, desc: '', ref: null, attrs: [A(a, `이름${i}`)] });
      rels.push({ id: `rn${i}`, from: prev.e, to: e, kind: 'nonid', fk: [{ child: a, parent: prev.a }] });
      prev = { e, a };
    }
    const p = plan(m);
    expect(p.changes).toHaveLength(902);
    expect([...p.needs.values()].reduce((n, x) => n + x.length, 0)).toBe(902);
  });

  it('[F-052] 수정 2 [04] 부모끼리 목표가 갈리면 자식의 지금 값이 다시 연결한 부모의 목표와 같아도 그 자식과 아래 모두 재검토에 남는다', () => {
    const m = model();
    (m.entities as unknown[]).push({ id: 'x', name: 'x', phys: 'TB_x', desc: '', ref: null, attrs: [A('x1', '남의키', { pk: true })] });
    (m.relations as unknown[]).push({ id: 'r8', from: 'x', to: 'o', kind: 'nonid', fk: [{ child: 'o1', parent: 'x1' }] });
    for (const e of [m.entities[1]!, m.entities[2]!]) Object.assign(e.attrs[0]!, { type: 'N', len: 12, scale: 0 });
    m.extra!.attrs!.o1 = { domain: 'D-NO' };
    m.extra!.attrs!.d1 = { domain: 'D-NO' };
    const p = plan(m);
    expect([p.changes, p.review.map((r) => r.itemId)]).toEqual([[], ['o1', 'd1']]);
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
