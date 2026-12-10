// 모델 화면 관계 · 키 · 물리(T-P2-406c) 순수 함수 — relOps 계획기 · keys(PK 끄기 = FK만 끊기) · physView(명명 · 타입 매핑) · gateA.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { applyFkPlan, checkStructure, fromSnapshot, liveItems, toSnapshot, type EntitySnap, type LiveItems, type Snapshot } from '@neodb/model-doc';
import { DEFAULT_NAMING_TEMPLATE } from '@neodb/domain';
import { sampleSnapshot } from './modelFixtures';
import { typeMap } from './catalogServer';
import * as ed from '../src/pages/model/edits';
import {
  changeText,
  createOpts,
  createdToast,
  issueText,
  mnPlan,
  needRows,
  planFk,
  relCols,
  relationCreate,
  statsOf,
  toFkPlan,
  ukOf,
  fkMissing,
  nullable,
  cascadeChain,
  cascadeBlockers,
  pkReach,
  tFam,
  relOf,
  staleRows,
  rebaseSeeds,
  cloneDoc,
  type Choice,
} from '../src/pages/model/relations/relOps';
import { deleteKeyAttr, dropPlain, keyOps, pkKids, pkOff, pkOffText, deleteText, pkOn, pkSeeds, kidsNote } from '../src/pages/model/keys';
import { deleteRel, remap, remapSeeds, setKind } from '../src/pages/model/relations/relEdits';
import { consOf, fkNameOf, physFkMissing, makePhysOf, physTypeOf, modeKey, parseMode, type PhysCtx } from '../src/pages/model/phys/physView';
import { cardBox, fitView, miniOf, zoomAt } from '../src/pages/model/system/sysLayout';
import { gateA, gateBannerText, gatePanelText, unmappedIn } from '../src/pages/model/phys/gateA';

const ent = (id: string, name: string, phys: string, attrs: EntitySnap['attrs'] = [], o: Partial<EntitySnap> = {}): EntitySnap => ({ id, name, phys, desc: '', ref: null, imp: null, attrs, ...o });
const at = (id: string, name: string, phys: string, o: Partial<EntitySnap['attrs'][number]> = {}) => ({ id, name, phys, type: 'V', len: 10, scale: null, pk: false, nn: false, dom: null, desc: '', imp: null, ...o });
const snapOf = (over: Partial<Snapshot>) => sampleSnapshot({ views: [], memos: [], ...over });
const docOf = (s: Snapshot) => fromSnapshot(s);
const NO = new Map<string, Choice>();
const updates = (doc: Y.Doc) => {
  let n = 0;
  doc.on('update', () => n++);
  return () => n;
};
let seq = 0;
const ids = () => `n${++seq}`;

/** 관계를 만들어 적용(겹침 없음 = 묻지 않음) */
function create(doc: Y.Doc, from: string, to: string, kind: 'nonid' | 'id' | 'one' | 'mn', ch: Map<string, Choice> = NO) {
  const items = liveItems(doc);
  const o = relationCreate(items, from, to, kind, `r-${from}-${to}-${kind}`)!;
  if (o.t !== 'plan') return { o, res: o.t === 'mn' || o.t === 'nokey' ? applyFkPlan(doc, { relations: [o.rel], rows: [] }) : null };
  const p = planFk(items, o.seeds, ch, createOpts(o));
  return { o, p, res: p.fail ? null : applyFkPlan(doc, toFkPlan(doc, p.rows, [o.rel], ids)) };
}

describe('관계 만들기 계획(relOps)', () => {
  it('[BH-model-192][LG-R04][PH-R01] 1:N 비식별 — 겹침 없으면 묻지 않고 관계 1건 + 부모 식별자 FK(필수) 1개', () => {
    const doc = docOf(sampleSnapshot());
    const { o, p, res } = create(doc, 'e-cust', 'e-prod', 'nonid');
    expect(o.t).toBe('plan');
    expect(needRows(p!.rows)).toHaveLength(0);
    expect(p!.rows[0]!.choice).toBe('auto');
    expect(res!.ok).toBe(true);
    const it2 = liveItems(doc);
    const r = it2.relations.find((x) => x.id === 'r-e-cust-e-prod-nonid')!;
    expect(r.kind).toBe('nonid');
    expect(r.opt).toBe('must');
    const prod = it2.entities.find((e) => e.id === 'e-prod')!;
    expect(prod.attrs).toHaveLength(1);
    expect(prod.attrs[0]).toMatchObject({ name: '고객번호', phys: 'CUST_NO', pk: false, nn: true, type: 'V', len: 10, dom: '번호V10' });
    expect(r.fk).toEqual([{ child: prod.attrs[0]!.id, parent: 'a-cno' }]);
    expect(createdToast('고객', '상품', statsOf(p!.rows), false, false)).toBe('고객 → 상품 관계 · FK 1개 추가');
  });
  it('[BH-model-193][LG-R04] 1:N 식별 — FK가 자식 PK에 들어가고 식별 관계 손자까지 이어짐(한 번의 갱신)', () => {
    const doc = docOf(
      snapOf({
        entities: [ent('A', '갑', 'A_M', [at('a1', '갑번호', 'A_NO', { pk: true, nn: true })]), ent('B', '을', 'B_M', [at('b1', '을번호', 'B_NO', { pk: true, nn: true })]), ent('C', '병', 'C_M', [at('c1', '을번호', 'B_NO', { pk: true, nn: true })])],
        relations: [{ id: 'rbc', from: 'B', to: 'C', kind: 'id', name: '', card: '0n', opt: 'must', onDelete: 'none', imp: null, fk: [{ child: 'c1', parent: 'b1' }] }],
      }),
    );
    const n = updates(doc);
    const { p, res } = create(doc, 'A', 'B', 'id');
    expect(p!.rows).toHaveLength(2);
    expect(p!.rows[1]!.depth).toBe(1);
    expect(p!.rows[1]!.up).toBe(p!.rows[0]!.key);
    expect(res!.ok).toBe(true);
    expect(n()).toBe(1);
    const L = liveItems(doc);
    const b = L.entities.find((e) => e.id === 'B')!, c = L.entities.find((e) => e.id === 'C')!;
    const bA = b.attrs.find((a) => a.phys === 'A_NO')!, cA = c.attrs.find((a) => a.phys === 'A_NO')!;
    expect(bA.pk && bA.nn).toBe(true);
    expect(cA.pk).toBe(true);
    expect(L.relations.find((r) => r.id === 'rbc')!.fk).toContainEqual({ child: cA.id, parent: bA.id });
    expect(createdToast('갑', '을', statsOf(p!.rows), true, false)).toBe('갑 → 을 관계 · FK 2개 추가 (자식 식별자)');
  });
  it('[BH-model-194][LG-R05] 1:1 — card 1 · 자식 FK에 보장 UK(자식 PK가 정확히 그 컬럼이면 없음)', () => {
    const doc = docOf(sampleSnapshot());
    create(doc, 'e-cust', 'e-prod', 'one');
    const L = liveItems(doc);
    const r = L.relations.find((x) => x.id === 'r-e-cust-e-prod-one')!;
    expect(r.card).toBe('1');
    expect(ukOf(L, r)).toEqual(['CUST_NO']);
    expect(createdToast('고객', '상품', { n: 1, use: 0, neu: 0, auto: 1 }, false, true)).toContain(' · 1:1 보장 UK');
    // 식별 1:1 — 자식 PK가 그 FK뿐이면 UK 없음
    const d2 = docOf(sampleSnapshot());
    create(d2, 'e-cust', 'e-prod', 'id');
    const L2 = liveItems(d2);
    const r2 = { ...L2.relations.find((x) => x.id === 'r-e-cust-e-prod-id')!, card: '1' };
    expect(ukOf(L2, r2)).toBeNull();
  });
  it('[BH-model-195] M:N — FK 없이 관계만', () => {
    const doc = docOf(sampleSnapshot());
    const { o, res } = create(doc, 'e-cust', 'e-prod', 'mn');
    expect(o.t).toBe('mn');
    expect(res!.ok).toBe(true);
    const L = liveItems(doc);
    expect(L.relations.find((r) => r.kind === 'mn')!.fk).toEqual([]);
    expect(L.entities.find((e) => e.id === 'e-prod')!.attrs).toHaveLength(0);
  });
  it('[BH-model-196] 부모에 식별자가 없으면 관계만 만들고 FK 대기', () => {
    const doc = docOf(sampleSnapshot());
    const { o } = create(doc, 'e-prod', 'e-cust', 'nonid');
    expect(o.t).toBe('nokey');
    const L = liveItems(doc);
    const r = L.relations.find((x) => x.from === 'e-prod')!;
    expect(r.fk).toEqual([]);
    expect(fkMissing(L, r)).toBe('상품에 식별자가 없습니다(FK 대기)');
  });
  it('[BH-model-197] 자식이 참조 엔터티면 만들지 않음', () => {
    const items = liveItems(docOf(snapOf({ entities: [...sampleSnapshot().entities, ent('e-ref', '부서', 'DEPT', [], { ref: { area: 'cm', id: 'd1' } })] })));
    expect(relationCreate(items, 'e-cust', 'e-ref', 'nonid')).toEqual({ t: 'ref-child', msg: '다른 영역에서 참조한 엔터티는 자식이 될 수 없습니다 — 원본 영역에서 수정하세요' });
  });
  it('[BH-model-198][BH-model-445] 재귀 — 역할명 창(상위<키> · UPR_), 기존 속성 사용은 흐리게 + 이유, 비식별 · 관계명 상위 · 부모 없어도 됨', () => {
    const items = liveItems(docOf(sampleSnapshot()));
    const o = relationCreate(items, 'e-cust', 'e-cust', 'id')!;
    expect(o.t).toBe('plan');
    if (o.t !== 'plan') return;
    expect(o.rel).toMatchObject({ kind: 'nonid', name: '상위', opt: 'may' });
    const w = planFk(items, o.seeds, NO, createOpts(o)).rows[0]!;
    expect(w).toMatchObject({ self: true, clash: true, canUse: false, def: 'new', choice: 'new', newN: '상위고객번호', newP: 'UPR_CUST_NO' });
    expect(w.why).toBe('재귀 관계는 자기 식별자를 그대로 쓸 수 없습니다 — 역할명(상위○○)이 필요합니다');
  });
  it('[BH-model-464][BH-model-470] 식별 관계 순환 — 아무것도 만들지 않고 위험 문구', () => {
    const doc = docOf(sampleSnapshot());
    create(doc, 'e-cust', 'e-ord', 'id');
    const items = liveItems(doc);
    const o = relationCreate(items, 'e-ord', 'e-cust', 'id')!;
    expect(o.t).toBe('loop');
    if (o.t === 'loop') expect(o.msg).toBe('식별 관계가 돌아옵니다(주문 → 고객 → 주문 …) — 키를 끝없이 내려보내게 되어 계획을 만들지 못했습니다. 아무것도 바꾸지 않았습니다 — 순환하는 관계 하나를 비식별로 바꾼 뒤 다시 하세요');
  });
});

describe('중복 속성 해소 계획(LG-R07)', () => {
  it('[BH-model-199][BH-model-438][LG-R07] 같은 두 엔터티의 두 번째 관계 · 다른 관계의 FK — 기존 속성 사용 흐리게 + 이유, 새 이름(원<키> · ORG_)', () => {
    const items = liveItems(docOf(sampleSnapshot()));
    const o = relationCreate(items, 'e-cust', 'e-ord', 'nonid')!;
    if (o.t !== 'plan') throw new Error(o.t);
    expect(o.twin?.id).toBe('r-co');
    const rows = needRows(planFk(items, o.seeds, NO, createOpts(o)).rows);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ canUse: false, def: 'new', newN: '원고객번호', newP: 'ORG_CUST_NO' });
    expect(rows[0]!.why).toBe('고객 → 주문 관계의 FK입니다 — 한 컬럼은 관계 하나의 FK만 됩니다');
  });
  it('[BH-model-436][BH-model-437][BH-model-440] 물리명만 같음(대소문자 무시) — 겹침, 기본 = 기존 속성 사용, 확정하면 이름 그대로 · 타입 · 필수를 부모 키에 맞춤', () => {
    const doc = docOf(snapOf({ entities: [...sampleSnapshot().entities.slice(0, 1), ent('e-x', '청구', 'BILL', [at('x1', '청구고객', 'cust_no', { type: 'V', len: 20 })])], relations: [] }));
    const items = liveItems(doc);
    const o = relationCreate(items, 'e-cust', 'e-x', 'nonid')!;
    if (o.t !== 'plan') throw new Error(o.t);
    const p = planFk(items, o.seeds, NO, createOpts(o));
    const w = needRows(p.rows)[0]!;
    expect(w).toMatchObject({ canUse: true, def: 'use', choice: 'use' });
    expect(changeText(w)).toBe('타입 · 길이 V(20) → V(10) · 도메인 없음 → 번호V10 · 필수 아니오 → 예');
    const res = applyFkPlan(doc, toFkPlan(doc, p.rows, [o.rel], ids));
    expect(res.ok).toBe(true);
    const x = liveItems(doc).entities.find((e) => e.id === 'e-x')!.attrs;
    expect(x).toHaveLength(1);
    expect(x[0]).toMatchObject({ id: 'x1', name: '청구고객', phys: 'cust_no', len: 10, dom: '번호V10', nn: true });
  });
  it('[BH-model-440] 바뀌는 값이 없으면 ‘바뀌는 값 없음 — FK 표시만 붙습니다’', () => {
    const items = liveItems(docOf(snapOf({ entities: [sampleSnapshot().entities[0]!, ent('e-x', '청구', 'BILL', [at('x1', '고객번호', 'CUST_NO', { dom: '번호V10', nn: true })])], relations: [] })));
    const o = relationCreate(items, 'e-cust', 'e-x', 'nonid')!;
    if (o.t !== 'plan') throw new Error(o.t);
    expect(changeText(needRows(planFk(items, o.seeds, NO, createOpts(o)).rows)[0]!)).toBe('바뀌는 값 없음 — FK 표시만 붙습니다');
  });
  it('[BH-model-439] 비식별인데 자식 PK — 기존 속성 사용 흐리게 + 이유', () => {
    const items = liveItems(docOf(snapOf({ entities: [sampleSnapshot().entities[0]!, ent('e-x', '청구', 'BILL', [at('x1', '고객번호', 'CUST_NO', { pk: true, nn: true })])], relations: [] })));
    const o = relationCreate(items, 'e-cust', 'e-x', 'nonid')!;
    if (o.t !== 'plan') throw new Error(o.t);
    const w = needRows(planFk(items, o.seeds, NO, createOpts(o)).rows)[0]!;
    expect(w.canUse).toBe(false);
    expect(w.why).toBe('청구의 식별자(PK)입니다 — 비식별 관계의 FK로 쓸 수 없습니다');
  });
  it('[BH-model-463] 복합 PK — 한 속성이 두 키에 맞으면 앞 행만 쓸 수 있고, 앞 행을 새 이름으로 바꾸면 풀림', () => {
    const items = liveItems(
      docOf(
        snapOf({
          entities: [ent('P', '계약', 'CTRT', [at('k1', '계약번호', 'CTRT_NO', { pk: true, nn: true }), at('k2', '차수', 'SEQ', { pk: true, nn: true })]), ent('C', '청구', 'BILL', [at('x', '차수', 'CTRT_NO')])],
          relations: [],
        }),
      ),
    );
    const o = relationCreate(items, 'P', 'C', 'nonid')!;
    if (o.t !== 'plan') throw new Error(o.t);
    const rows = needRows(planFk(items, o.seeds, NO, createOpts(o)).rows);
    expect(rows).toHaveLength(2);
    expect(rows[0]!.choice).toBe('use');
    expect(rows[1]!.canUse).toBe(false);
    expect(rows[1]!.why).toBe('이 창에서 부모 키 ‘계약번호’이(가) 이미 이 속성을 쓰기로 했습니다 — 한 속성은 부모 키 하나만 받습니다');
    const ch = new Map<string, Choice>([[rows[0]!.key, { choice: 'new' }]]);
    const again = needRows(planFk(items, o.seeds, ch, createOpts(o)).rows);
    expect(again[1]!.canUse).toBe(true);
  });
  it('[BH-model-469] 이미 이 관계의 다른 부모 키 짝 — 흐리게 + 이유', () => {
    const items = liveItems(
      docOf(
        snapOf({
          entities: [ent('P', '계약', 'CTRT', [at('k1', '계약번호', 'CTRT_NO', { pk: true, nn: true }), at('k2', '차수', 'CTRT_NO2', { pk: true, nn: true })]), ent('C', '청구', 'BILL', [at('x', '차수', 'X_NO')])],
          relations: [{ id: 'rpc', from: 'P', to: 'C', kind: 'nonid', name: '', card: '0n', opt: 'must', onDelete: 'none', imp: null, fk: [{ child: 'x', parent: 'k1' }] }],
        }),
      ),
    );
    const rel = items.relations[0]!;
    const w = planFk(items, [{ rel, key: items.entities.find((e) => e.id === 'P')!.attrs.find((a) => a.id === 'k2')! }], NO).rows[0]!;
    expect(w.canUse).toBe(false);
    expect(w.why).toBe('이 관계에서 이미 부모 키 ‘계약번호’의 짝입니다 — 한 속성은 부모 키 하나만 받습니다');
  });
  it('[BH-model-441][BH-model-442][BH-model-443] 새 이름 즉시 검사 · 모두 새 이름 · 겹치지 않는 FK 수', () => {
    const items = liveItems(
      docOf(
        snapOf({
          entities: [ent('P', '계약', 'CTRT', [at('k1', '계약번호', 'CTRT_NO', { pk: true, nn: true }), at('k2', '차수', 'SEQ', { pk: true, nn: true }), at('k3', '구분', 'SE', { pk: true, nn: true })]), ent('C', '청구', 'BILL', [at('x', '계약번호', 'CTRT_NO'), at('y', '차수', 'SEQ')])],
          relations: [],
        }),
      ),
    );
    const o = relationCreate(items, 'P', 'C', 'nonid')!;
    if (o.t !== 'plan') throw new Error(o.t);
    const p = planFk(items, o.seeds, NO, createOpts(o));
    expect(needRows(p.rows)).toHaveLength(2);
    expect(p.rows.length - needRows(p.rows).length).toBe(1);
    const [r0, r1] = needRows(p.rows);
    const err = (n: string) => needRows(planFk(items, o.seeds, new Map([[r0!.key, { choice: 'new' as const, newN: n }]]), createOpts(o)).rows)[0]!.err;
    expect(err('')).toBe('이름을 입력하세요');
    expect(err('차수')).toBe('청구에 이미 있는 이름입니다');
    const all = new Map<string, Choice>([[r0!.key, { choice: 'new' }], [r1!.key, { choice: 'new', newN: '원계약번호' }]]);
    expect(needRows(planFk(items, o.seeds, all, createOpts(o)).rows)[1]!.err).toBe('이 창의 다른 새 이름과 겹칩니다');
  });
  it('[BH-model-200][BH-model-201] 확정 = applyFkPlan 한 번(갱신 1) · 그사이 바뀌면 stale 행 오류 · 취소 = 갱신 0', () => {
    const doc = docOf(snapOf({ entities: [sampleSnapshot().entities[0]!, ent('e-x', '청구', 'BILL', [at('x1', '청구고객', 'CUST_NO')])], relations: [] }));
    const items = liveItems(doc);
    const o = relationCreate(items, 'e-cust', 'e-x', 'nonid')!;
    if (o.t !== 'plan') throw new Error(o.t);
    const p = planFk(items, o.seeds, NO, createOpts(o));
    const plan = toFkPlan(doc, p.rows, [o.rel], ids);
    ed.setAttr(doc, 'e-x', 'x1', { name: '청구고객2' });
    const n = updates(doc);
    const r = applyFkPlan(doc, plan);
    expect(r.ok).toBe(false);
    expect(n()).toBe(0);
    if (!r.ok) expect(issueText(r.issues[0]!)).toBe('모델이 그사이 바뀌었습니다 — 항목을 다시 확인하고 확정하세요');
    expect(issueText({ row: 0, code: 'clash', path: '', message: '' })).toContain('같은 속성이 생겼습니다');
    expect(issueText({ row: 0, code: 'taken', path: '', message: '' })).toContain('관계 하나의 FK만');
    expect(issueText({ row: 0, code: 'gone', path: '', message: '' })).toContain('지워졌습니다');
    expect(issueText({ row: 0, code: 'key', path: '', message: '키 규칙' })).toBe('키 규칙');
  });
  it('[BH-model-314] M:N 해소 제안 이름 · 키 · 식별자 없는 쪽', () => {
    const items = liveItems(docOf(sampleSnapshot()));
    const r = { id: 'm', from: 'e-cust', to: 'e-ord', kind: 'mn' as const, name: '', card: '0n', opt: 'must', onDelete: 'none', imp: null, fk: [] };
    expect(mnPlan(items, r)).toEqual({ name: '고객주문관계', phys: 'CUST_ORD_R', cols: ['고객번호', '주문번호'], wait: [] });
    expect(mnPlan(items, { ...r, to: 'e-prod' })!.wait).toEqual(['상품']);
  });
  it('[BH-model-316][BH-model-317][BH-model-318] 관계 상태 · SET NULL 가능 · CASCADE 연쇄', () => {
    const doc = docOf(sampleSnapshot());
    create(doc, 'e-ord', 'e-prod', 'nonid');
    const L = liveItems(doc);
    const co = L.relations.find((r) => r.id === 'r-co')!;
    expect(relOf(L, co)).toEqual({ card: '0n', opt: 'must', del: 'none' });
    expect(nullable(L, co)).toBe(false);
    expect(relCols(L, co).map((a) => a.id)).toEqual(['a-ocno']);
    const op = L.relations.find((r) => r.from === 'e-ord')!;
    const L2 = { ...L, relations: L.relations.map((r) => ({ ...r, onDelete: 'cascade' })) };
    expect(cascadeChain(L2, L2.relations.find((r) => r.id === 'r-co')!)).toEqual(['e-ord', 'e-prod']);
    expect(cascadeBlockers(L, co)).toEqual({ under: ['e-prod'], sib: [] });
    expect(pkReach(L, 'e-cust', 'a-cno').map((x) => x.attr.id)).toEqual(['a-ocno']);
    expect(op.kind).toBe('nonid');
    expect(tFam('V')).toBe('C');
    expect(tFam('N')).toBe('N');
    expect(tFam('DT')).toBe('D');
  });
});

describe('문서 id 규칙', () => {
  it('[BH-model-468] 이름 · 물리명을 바꿔도 엔터티 · 속성 · 관계 id 그대로', () => {
    const doc = docOf(sampleSnapshot());
    const before = toSnapshot(doc);
    ed.renameEntity(doc, 'e-cust', '고객기본', 'CUST_M');
    ed.setAttr(doc, 'e-cust', 'a-cno', { name: '고객식별번호', phys: 'CUST_ID' });
    const after = toSnapshot(doc);
    const idsOf = (s: Snapshot) => ({ e: s.entities.map((e) => e.id), a: s.entities.flatMap((e) => e.attrs.map((a) => a.id)), r: s.relations.map((r) => r.id) });
    expect(idsOf(after)).toEqual(idsOf(before));
    expect(after.entities[0]!.attrs[0]!.phys).toBe('CUST_ID');
  });
});

describe('키 연산(keys) — PK 끄기 · 지움 = FK만 끊기', () => {
  it('[BH-model-259][BH-model-257][BH-model-270][BH-model-272] 잠김 · 확인 띠 문구', () => {
    const L = liveItems(docOf(sampleSnapshot()));
    const [cust, ord] = L.entities;
    expect(keyOps.pkLock(ord!, ord!.attrs[1]!, L)).toBe('FK의 PK 여부는 관계 유형이 정합니다 — 관계선을 선택해 식별/비식별로 전환하세요');
    expect(keyOps.pkLock(cust!, cust!.attrs[0]!, L)).toBeNull();
    expect(keyOps.nnLock(cust!, cust!.attrs[0]!, L)).toBe('PK는 항상 필수입니다');
    expect(pkKids(L, 'e-cust', 'a-cno').map((k) => k.attr.id)).toEqual(['a-ocno']);
    expect(pkOffText(L, cust!, cust!.attrs[0]!)).toBe('이 PK를 받은 자식 FK 1개는 FK만 풀리고 속성은 남습니다. 관계는 그대로입니다 · 마지막 식별자라 관계는 FK 대기가 됩니다');
    expect(deleteText(L, cust!, cust!.attrs[0]!)).toContain('마지막 식별자입니다 — 지우면 이 엔터티는 식별자 없음이 되고, 자식 관계의 FK를 만들 수 없습니다.');
    expect(deleteText(L, cust!, cust!.attrs[0]!)).toContain('이 PK를 받은 자식 FK 1개는 FK만 풀리고 속성은 남습니다. 관계는 그대로입니다');
    expect(deleteText(L, ord!, ord!.attrs[1]!)).toBe('관계 고객 → 주문의 FK입니다. 속성만 지우면 관계는 남고 FK 누락으로 표시됩니다.');
    expect(keyOps.deleteImpact(cust!, cust!.attrs[1]!, L)).toBeNull();
    expect(keyOps.deleteImpact(cust!, cust!.attrs[0]!, L)).not.toBeNull();
  });
  it('[BH-model-258][BH-model-256] PK 끄기 — 자식 FK 짝만 빼고 속성은 일반 속성 · 관계 유지 · 갱신 1', () => {
    const doc = docOf(sampleSnapshot());
    const n = updates(doc);
    const kids = pkOff(doc, liveItems(doc), 'e-cust', 'a-cno');
    expect(n()).toBe(1);
    const L = liveItems(doc);
    expect(kids).toHaveLength(1);
    expect(L.entities[0]!.attrs.find((a) => a.id === 'a-cno')!.pk).toBe(false);
    const r = L.relations.find((x) => x.id === 'r-co')!;
    expect(r.fk).toEqual([]);
    expect(L.entities[1]!.attrs.find((a) => a.id === 'a-ocno')).toBeTruthy();
    expect(kidsNote(kids)).toBe(' · 자식 FK 1개는 일반 속성으로 남김 · 관계 유지');
  });
  it('[BH-model-258] 식별 관계 자식은 자식 PK로 남음', () => {
    const doc = docOf(sampleSnapshot());
    create(doc, 'e-cust', 'e-prod', 'id');
    const kids = pkOff(doc, liveItems(doc), 'e-cust', 'a-cno');
    const prod = liveItems(doc).entities.find((e) => e.id === 'e-prod')!;
    expect(prod.attrs[0]!.pk).toBe(true);
    expect(kidsNote(kids)).toBe(' · 자식 FK 2개는 일반 속성으로 남김(식별 관계 1개는 자식 식별자로) · 관계 유지');
  });
  it('[BH-model-273][BH-model-271] PK 지움 = FK만 끊기 · FK 속성 + 관계까지 지움', () => {
    const doc = docOf(sampleSnapshot());
    const n = updates(doc);
    deleteKeyAttr(doc, liveItems(doc), 'e-cust', 'a-cno', 'u1', 'del');
    expect(n()).toBe(1);
    let L = liveItems(doc);
    expect(L.entities[0]!.attrs.some((a) => a.id === 'a-cno')).toBe(false);
    expect(L.relations.find((r) => r.id === 'r-co')!.fk).toEqual([]);
    expect(L.entities[1]!.attrs.some((a) => a.id === 'a-ocno')).toBe(true);
    const d2 = docOf(sampleSnapshot());
    deleteKeyAttr(d2, liveItems(d2), 'e-ord', 'a-ocno', 'u1', 'rel');
    L = liveItems(d2);
    expect(L.relations).toHaveLength(0);
    expect(L.entities[1]!.attrs.some((a) => a.id === 'a-ocno')).toBe(false);
  });
  it('[BH-model-447][BH-model-323] [이 컬럼도 지우기] — 누르는 순간 다시 확인해 아직 일반 속성인 것만', () => {
    const doc = docOf(sampleSnapshot());
    pkOff(doc, liveItems(doc), 'e-cust', 'a-cno');
    expect(dropPlain(doc, liveItems(doc), [{ eid: 'e-ord', aid: 'a-ocno' }], 'u1')).toEqual({ n: 1, skip: 0 });
    expect(liveItems(doc).entities[1]!.attrs.some((a) => a.id === 'a-ocno')).toBe(false);
    const d2 = docOf(sampleSnapshot());
    pkOff(d2, liveItems(d2), 'e-cust', 'a-cno');
    ed.setAttr(d2, 'e-ord', 'a-ocno', { pk: true });
    expect(dropPlain(d2, liveItems(d2), [{ eid: 'e-ord', aid: 'a-ocno' }, { eid: 'e-ord', aid: 'gone' }], 'u1')).toEqual({ n: 0, skip: 2 });
  });
  it('[BH-model-255][BH-model-444] PK 켜기 — 필수 켜짐 · 자식에 FK 전파(겹침 없음 = 한 갱신)', () => {
    const doc = docOf(
      snapOf({
        entities: [ent('P', '상품', 'PROD', [at('p1', '상품번호', 'PROD_NO')]), ent('C', '주문상품', 'ORD_PROD', [at('c0', '수량', 'QTY')])],
        relations: [{ id: 'rpc', from: 'P', to: 'C', kind: 'nonid', name: '', card: '0n', opt: 'must', onDelete: 'none', imp: null, fk: [] }],
      }),
    );
    const L = liveItems(doc);
    const plan = planFk(L, pkSeeds(L, 'P', 'p1'), NO);
    expect(needRows(plan.rows)).toHaveLength(0);
    const n = updates(doc);
    const res = pkOn(doc, 'P', 'p1', plan.rows, ids);
    expect(res.ok).toBe(true);
    expect(n()).toBe(1);
    const L2 = liveItems(doc);
    const p1 = L2.entities.find((e) => e.id === 'P')!.attrs[0]!;
    expect(p1.pk && p1.nn).toBe(true);
    const c = L2.entities.find((e) => e.id === 'C')!.attrs.find((a) => a.phys === 'PROD_NO')!;
    expect(L2.relations[0]!.fk).toEqual([{ child: c.id, parent: 'p1' }]);
  });
});

describe('물리 값(physView) · 게이트 A', () => {
  const sysCtx = (o: Partial<PhysCtx> = {}): PhysCtx => ({ dbms: 'Oracle', naming: { ...DEFAULT_NAMING_TEMPLATE }, map: typeMap('ERP'), ...o });
  it('[PH-R04][BH-model-177][LG-R05] 컬럼 · 타입 = physType(시스템 DBMS · 매핑) — 6칸 값', () => {
    const L = liveItems(docOf(sampleSnapshot()));
    const phys = makePhysOf(sysCtx());
    const [cust] = L.entities;
    expect(phys(cust!.attrs[0]!, cust!)).toEqual({ name: 'CUST_NO', type: 'VARCHAR2', len: '10', scale: '' });
    expect(phys(cust!.attrs[2]!, cust!)).toEqual({ name: 'ACC_AMT', type: 'NUMBER', len: '15', scale: '2' });
  });
  it('[BH-model-178][PH-R02] 매핑 없음(NO_MAP) = ‘— 타입 미정’ · 물리명 없음 = ‘— 미매핑’', () => {
    const a = at('z', '메모', '', { type: 'ZZ', len: null });
    expect(physTypeOf(a, sysCtx())).toMatchObject({ missing: true, type: '— 타입 미정' });
    expect(makePhysOf(sysCtx())(a, ent('e', '엔', 'E'))).toEqual({ name: '— 미매핑', type: '— 타입 미정', len: '', scale: '' });
    expect(physTypeOf(at('n', '없음', 'X', { type: null }), sysCtx()).missing).toBe(true);
    expect(physTypeOf(at('j', 'JSON', 'J', { type: 'JS', len: null }), sysCtx({ map: typeMap('ERP', { rules: { JS: [{ lo: null, hi: null, t: 'JSON' }] } }) }))).toMatchObject({ type: 'JSON', missing: false });
    expect(physTypeOf(at('v', '지도없음', 'V', { type: 'V' }), sysCtx({ map: null })).missing).toBe(true);
  });
  it('[PH-R03][BH-model-291][BH-model-292] 제약 · 인덱스 — namesFor(명명 템플릿) · FK 누락 · 테이블명 없음', () => {
    const L = liveItems(docOf(sampleSnapshot()));
    const ord = L.entities[1]!;
    const c = consOf(L, ord, sysCtx());
    expect(c.warn).toBeNull();
    expect(c.rows).toEqual([
      { kind: 'PK', name: 'ORD_PK', cols: 'ORD_NO', note: '인덱스 자동' },
      { kind: 'FK', name: 'ORD_CUST_FK1', cols: 'CUST_NO', note: '→ CUST' },
      { kind: 'IX', name: 'ORD_IX01', cols: 'CUST_NO', note: 'FK 인덱스' },
    ]);
    const L2 = { ...L, relations: L.relations.map((r) => ({ ...r, fk: [], onDelete: 'cascade' })) };
    expect(consOf(L2, ord, sysCtx()).rows[1]).toMatchObject({ kind: 'FK', name: 'FK 누락', cols: '—', warn: true });
    expect(consOf(L, { ...ord, phys: '' }, sysCtx()).warn).toBe('테이블 물리명이 정해지지 않아 제약조건 이름을 만들 수 없습니다 — 게이트 A 경고');
    const L3 = { ...L, relations: L.relations.map((r) => ({ ...r, onDelete: 'setnull', card: '1' })) };
    const c3 = consOf(L3, ord, sysCtx());
    expect(c3.rows.find((x) => x.kind === 'FK')!.note).toBe('→ CUST · ON DELETE SET NULL');
    expect(c3.rows.find((x) => x.kind === 'UK')).toMatchObject({ name: 'ORD_UK1', cols: 'CUST_NO' });
  });
  // G6F35: 엔터티 UK 묶음(EntitySnap.uks — 602m)도 PK 다음 ‘<테이블>_UK<n>’ 행(목업 consRows 1184 · app.js 789 e.uk). 지운 · 없는 속성 id는 빼고, 1:1 관계 UK와 같은 열이면 한 번만
  it('[BH-model-291] 제약 · 인덱스 — 엔터티 UK 묶음(uks) = PK 다음 <테이블>_UK<n> · 1:1 관계 UK와 겹치면 한 번', () => {
    const L = liveItems(docOf(sampleSnapshot()));
    const cust = L.entities.find((e) => e.id === 'e-cust')!;
    const nm = cust.attrs.find((a) => !a.pk)!;
    const c = consOf(L, { ...cust, uks: [[nm.id], ['없는속성']] }, sysCtx());
    expect(c.rows.slice(0, 2)).toEqual([
      { kind: 'PK', name: 'CUST_PK', cols: cust.attrs.filter((a) => a.pk).map((a) => a.phys).join(', '), note: '인덱스 자동' },
      { kind: 'UK', name: 'CUST_UK1', cols: nm.phys, note: '' },
    ]);
    expect(c.rows.filter((x) => x.kind === 'UK')).toHaveLength(1);
    const L3 = { ...L, relations: L.relations.map((r) => ({ ...r, card: '1' })) };
    const ord = L3.entities[1]!;
    const fkCol = ord.attrs.find((a) => a.phys === 'CUST_NO')!;
    const c3 = consOf(L3, { ...ord, uks: [[fkCol.id]] }, sysCtx());
    expect(c3.rows.filter((x) => x.kind === 'UK')).toEqual([{ kind: 'UK', name: 'ORD_UK1', cols: 'CUST_NO', note: '' }]);
  });
  // G6F35: FK 제외 관계(602m noFk)는 ‘FK 제외’ · 이유(경고 아님) · FK 인덱스 없음 — 목업 consRows 1182(f.st === 'ex')
  it('[BH-model-291] 제약 · 인덱스 — FK 제외 관계 = ‘FK 제외’ + 이유 · 인덱스 행 없음', () => {
    const L = liveItems(docOf(sampleSnapshot()));
    const ord = L.entities[1]!;
    const LX = { ...L, relations: L.relations.map((r) => ({ ...r, noFk: '외부 연계 테이블 — FK를 걸지 않음' })) };
    const c = consOf(LX, ord, sysCtx());
    expect(c.rows).toEqual([
      { kind: 'PK', name: 'ORD_PK', cols: 'ORD_NO', note: '인덱스 자동' },
      { kind: 'FK', name: 'FK 제외', cols: '—', note: '외부 연계 테이블 — FK를 걸지 않음' },
    ]);
  });
  it('[BH-model-012][BH-model-099] 보기 기억 키 · 주소 값', () => {
    expect(modeKey('u1', 'a1')).toBe('neodb-model-mode-u1-a1');
    expect(parseMode('P')).toBe('P');
    expect(parseMode('A')).toBe('A');
    expect(parseMode('x')).toBeNull();
    expect(parseMode(null)).toBeNull();
  });
  it('[PN-35][BH-model-131][F-009] 게이트 A — 테이블명 미정 · 미매핑 · 타입 미정 · 명명 경고, 모두 경고 · 참조 제외', () => {
    const items: LiveItems = {
      ...liveItems(docOf(sampleSnapshot())),
    };
    items.entities = [
      ...items.entities,
      ent('e-u', '미정', '', [at('u1', '메모', '', { type: 'ZZ' })]),
      ent('e-r', '참조', '', [at('r1', '참조', '')], { ref: { area: 'cm', id: 'x' } }),
    ];
    const g = gateA(items, sysCtx());
    expect(g.rows.every((r) => r.level === 'warning')).toBe(true);
    expect(g.rows.map((r) => [r.code, r.label])).toEqual([
      ['table', '테이블명 미정'],
      ['attr', '미매핑·타입 미정'],
    ]);
    expect(g).toMatchObject({ count: 2, unmapped: 2, untyped: 1 });
    expect(gateBannerText(g, 'P')).toBe('게이트 A · 경고 2 — 미매핑 2 · 타입 미정 1. 진행은 막지 않습니다.');
    expect(gateBannerText(g, 'A')).toBe('게이트 A · 경고 2 — 미매핑 2 · 타입 미정 1. 물리에 반영하기 전에 고칠 항목입니다 — [다음 미매핑으로]로 차례로 보세요.');
    expect(unmappedIn(g, 'e-u')).toBe(2);
    expect(gatePanelText(3)).toBe('물리 반영 전 점검(게이트 A) — 테이블명 · 미매핑 · 타입 미정 경고 3건이 아래 표준 · 구조에 있습니다. 진행은 막지 않습니다.');
    expect(gatePanelText(0)).toBe('물리 반영 전 점검(게이트 A) — 남은 경고가 없습니다.');
    const ok = gateA(liveItems(docOf(sampleSnapshot())), sysCtx());
    expect(ok.count).toBe(0);
    expect(gateBannerText(ok, 'P')).toBe('게이트 A · 통과 — 물리 반영 전 점검에서 남은 경고가 없습니다.');
    const long = gateA({ ...items, entities: [ent('e-l', '긴', 'X'.repeat(40), [])] }, sysCtx());
    expect(long.rows[0]).toMatchObject({ code: 'naming', level: 'warning' });
  });
});

describe('[TP2406c-01] 속성 del 뒤 원본 Y.Doc 참조 무결성 — 살아 있는 관계에 지운 속성 짝이 남지 않음', () => {
  const dangling = (doc: Y.Doc) => checkStructure(doc).filter((i) => i.code === 'dangling-fk' || i.code === 'dangling-relation');
  /** 고객 →(식별) 상품 →(식별) 상품상세 — 손자까지 */
  const chain = () => {
    const doc = docOf(
      snapOf({
        entities: [
          ent('A', '고객', 'CUST', [at('a1', '고객번호', 'CUST_NO', { pk: true, nn: true })]),
          ent('B', '계좌', 'ACCT', [at('b1', '계좌번호', 'ACCT_NO', { pk: true, nn: true })]),
          ent('C', '거래', 'TRX', [at('c1', '거래번호', 'TRX_NO', { pk: true, nn: true })]),
        ],
        relations: [],
      }),
    );
    create(doc, 'A', 'B', 'id');
    create(doc, 'B', 'C', 'id');
    return doc;
  };
  it('[BH-model-271] [속성만 삭제 (관계 유지)] — 관계는 살고 그 FK 짝은 빠짐', () => {
    const doc = docOf(sampleSnapshot());
    deleteKeyAttr(doc, liveItems(doc), 'e-ord', 'a-ocno', 'u1', 'del');
    const r = toSnapshot(doc).relations.find((x) => x.id === 'r-co')!;
    expect(r.imp ?? null).toBeNull();
    expect(liveItems(doc).relations.map((x) => x.id)).toEqual(['r-co']);
    expect(r.fk).toEqual([]);
    expect(dangling(doc)).toEqual([]);
  });
  it('[BH-model-322] 식별 관계 삭제(FK도) — 손자 관계의 짝도 정리', () => {
    const doc = chain();
    const L = liveItems(doc);
    const rab = L.relations.find((x) => x.from === 'A')!;
    deleteRel(doc, L, rab, 'del', 'u1');
    expect(liveItems(doc).relations.map((x) => x.from)).toEqual(['B']);
    expect(dangling(doc)).toEqual([]);
  });
  it('[BH-model-303] 식별 → 비식별 — 손자 FK 지움 뒤 짝 정리', () => {
    const doc = chain();
    const L = liveItems(doc);
    const rab = L.relations.find((x) => x.from === 'A')!;
    expect(setKind(doc, L, rab, false, [], 'u1').ok).toBe(true);
    expect(dangling(doc)).toEqual([]);
  });
  it('[BH-model-273] PK 지움 — 손자까지 dangling 없음', () => {
    const doc = chain();
    deleteKeyAttr(doc, liveItems(doc), 'A', 'a1', 'u1', 'del');
    expect(dangling(doc)).toEqual([]);
  });
});

describe('[TP2406c-02] 식별 관계 FK 짝 바꾸기 — 손자 정리 · 새 키 전파(목업 relMap 3080 ~ 3104)', () => {
  it('[BH-model-310] 앞 짝의 손자 FK는 지우고 새 짝을 손자에 FK로 전파 · 한 갱신 · dangling 없음', () => {
    const doc = docOf(
      snapOf({
        entities: [
          ent('A', '고객', 'CUST', [at('a1', '고객번호', 'CUST_NO', { pk: true, nn: true })]),
          ent('B', '계좌', 'ACCT', [at('b1', '계좌번호', 'ACCT_NO', { pk: true, nn: true }), at('b2', '대표고객번호', 'REP_CUST_NO')]),
          ent('C', '거래', 'TRX', [at('c1', '거래번호', 'TRX_NO', { pk: true, nn: true })]),
        ],
        relations: [],
      }),
    );
    create(doc, 'A', 'B', 'id');
    create(doc, 'B', 'C', 'id');
    let L = liveItems(doc);
    const rab = L.relations.find((x) => x.from === 'A')!;
    const oldB = rab.fk[0]!.child;
    const rbc = L.relations.find((x) => x.from === 'B')!;
    const oldC = rbc.fk.find((f) => f.parent === oldB)!.child;
    const seeds = remapSeeds(L, rab, 'b2', 'a1');
    expect(seeds).toHaveLength(1);
    const plan = planFk(L, seeds, NO);
    expect(needRows(plan.rows)).toHaveLength(0);
    const n = updates(doc);
    const res = remap(doc, L, rab, 'a1', 'b2', 'u1', plan.rows);
    expect(res.ok).toBe(true);
    expect(n()).toBe(1);
    L = liveItems(doc);
    expect(checkStructure(doc).filter((i) => i.code === 'dangling-fk')).toEqual([]);
    const C = L.entities.find((e) => e.id === 'C')!;
    expect(C.attrs.some((a) => a.id === oldC)).toBe(false);
    const rbc2 = L.relations.find((x) => x.from === 'B')!;
    const nc = rbc2.fk.find((f) => f.parent === 'b2');
    expect(nc).toBeTruthy();
    expect(C.attrs.find((a) => a.id === nc!.child)!.pk).toBe(true);
    expect(res.gn).toBe(2);
    expect(L.entities.find((e) => e.id === 'B')!.attrs.find((a) => a.id === 'b2')!.pk).toBe(true);
  });
});

describe('[TP2406c-03] 해소 창 — 사용자가 본 미리보기 기준으로 확정 검사', () => {
  it('[BH-model-201][LG-R07] 창을 연 뒤 부모 키 타입이 바뀌면 stale 행 오류 · 다시 맞춘 씨앗은 새 타입으로 미리보기', () => {
    const doc = docOf(sampleSnapshot());
    const base = cloneDoc(doc);
    const L0 = liveItems(doc);
    const o = relationCreate(L0, 'e-cust', 'e-ord', 'nonid', 'r2')!;
    if (o.t !== 'plan') throw new Error('plan');
    const p0 = planFk(L0, o.seeds, NO, createOpts(o));
    expect(staleRows(base, doc, p0.rows).size).toBe(0);
    ed.setAttr(doc, 'e-cust', 'a-cno', { len: 20 });
    const L1 = liveItems(doc);
    const p1 = planFk(L1, o.seeds, NO, createOpts(o));
    const st = staleRows(base, doc, p1.rows);
    expect([...st.values()]).toEqual(['모델이 그사이 바뀌었습니다 — 항목을 다시 확인하고 확정하세요']);
    const seeds2 = rebaseSeeds(L1, o.seeds);
    expect(seeds2[0]!.key.len).toBe(20);
    expect(staleRows(cloneDoc(doc), doc, planFk(L1, seeds2, NO, createOpts(o)).rows).size).toBe(0);
  });
});

describe('[TP2406c-05] 시스템 전체 카드 배치 · 맞춤 · 미니맵(sysLayout)', () => {
  it('[BH-model-109][BH-model-113] 카드는 겹치지 않고, 맞춤은 모든 카드 경계 기준', () => {
    const boxes = [0, 1, 2, 3, 4].map(cardBox);
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i]!, b = boxes[j]!;
        expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
      }
    const v = fitView(boxes, 800, 500, 112);
    expect(v.z).toBeCloseTo(Math.max(0.3, Math.min(1.2, 720 / 930, (500 - 112 - 110) / 320)));
    expect(v.y).toBeCloseTo(112 - 130 * v.z);
    expect(fitView(boxes, 0, 0, 112).z).toBe(0.3);
    const z = zoomAt({ z: 1, x: 0, y: 0 }, 100, 100, 2);
    expect(z).toEqual({ z: 2, x: -100, y: -100 });
    const m = miniOf(boxes, v, 800, 500)!;
    expect(m.rects).toHaveLength(5);
    expect(m.frame.w).toBeGreaterThan(0);
  });
});

describe('[TP2406c-09] 물리 FK 성립 판정 — 부모 테이블 · 부모 PK · 자식 FK 컬럼 물리명이 없으면 FK 누락(목업 fkOf)', () => {
  const L = () => liveItems(docOf(sampleSnapshot()));
  const withAttr = (items: LiveItems, eid: string, aid: string, o: Partial<EntitySnap['attrs'][number]>): LiveItems => ({
    ...items,
    entities: items.entities.map((e) => (e.id !== eid ? e : { ...e, attrs: e.attrs.map((a) => (a.id === aid ? { ...a, ...o } : a)) })),
  });
  const withEnt = (items: LiveItems, eid: string, o: Partial<EntitySnap>): LiveItems => ({ ...items, entities: items.entities.map((e) => (e.id === eid ? { ...e, ...o } : e)) });
  const ordOf = (items: LiveItems) => items.entities.find((e) => e.id === 'e-ord')!;
  const sysCtx = (): PhysCtx => ({ dbms: 'Oracle', naming: { ...DEFAULT_NAMING_TEMPLATE }, map: typeMap('ERP') });
  it('[BH-model-291][BH-model-310][PH-R03] 자식 FK 컬럼 물리명 없음 → FK 누락 · 인덱스 없음 · 논리명이 제약 열에 들어가지 않음', () => {
    const a = withAttr(L(), 'e-ord', 'a-ocno', { phys: '' });
    const r = a.relations[0]!;
    expect(physFkMissing(a, r)).toBe('FK 컬럼 물리명 없음');
    const c = consOf(a, ordOf(a), sysCtx());
    expect(c.rows.filter((x) => x.kind === 'FK')).toEqual([{ kind: 'FK', name: 'FK 누락', cols: '—', note: 'FK 컬럼 물리명 없음', warn: true }]);
    expect(c.rows.some((x) => x.kind === 'IX')).toBe(false);
    expect(fkNameOf(a, r, sysCtx())).toBeNull();
  });
  it('[BH-model-291] 부모 PK 물리명 없음 · 부모 테이블 물리명 없음 → FK 누락', () => {
    const b = withAttr(L(), 'e-cust', 'a-cno', { phys: '' });
    expect(physFkMissing(b, b.relations[0]!)).toBe('고객 PK 물리명 없음');
    expect(consOf(b, ordOf(b), sysCtx()).rows.find((x) => x.kind === 'FK')).toMatchObject({ name: 'FK 누락', warn: true });
    const t = withEnt(L(), 'e-cust', { phys: '' });
    expect(physFkMissing(t, t.relations[0]!)).toBe('고객 테이블 물리명 없음');
    expect(consOf(t, ordOf(t), sysCtx()).rows.find((x) => x.kind === 'FK')).toMatchObject({ name: 'FK 누락', note: '고객 테이블 물리명 없음' });
    expect(physFkMissing(L(), L().relations[0]!)).toBeNull();
  });
  it('[BH-model-188] 부모 식별자 없음 → ‘<부모> PK 없음’(목업 app.js 767 fkOf) · 테이블 물리명 없음이 먼저(766)', () => {
    const noPk = withAttr(L(), 'e-cust', 'a-cno', { pk: false });
    expect(physFkMissing(noPk, noPk.relations[0]!)).toBe('고객 PK 없음');
    expect(consOf(noPk, ordOf(noPk), sysCtx()).rows.find((x) => x.kind === 'FK')).toMatchObject({ name: 'FK 누락', note: '고객 PK 없음', warn: true });
    const both = withEnt(noPk, 'e-ord', { phys: '' });
    expect(physFkMissing(both, both.relations[0]!)).toBe('주문 테이블 물리명 없음');
  });
});

describe('[TP2406c-02 수정 2] FK 짝 바꾸기 손자 전파 — 미리보기 타입 = 확정 때 적용 타입(변경 후)', () => {
  const build = () => {
    const doc = docOf(
      snapOf({
        entities: [
          ent('A', '고객', 'CUST', [at('a1', '고객번호', 'CUST_NO', { pk: true, nn: true, type: 'N', len: 12, dom: '번호N12' })]),
          ent('B', '계좌', 'ACCT', [at('b1', '계좌번호', 'ACCT_NO', { pk: true, nn: true }), at('b2', '대표고객번호', 'REP_CUST_NO', { type: 'V', len: 10 })]),
          ent('C', '거래', 'TRX', [at('c1', '거래번호', 'TRX_NO', { pk: true, nn: true }), at('c2', '대표고객', 'rep_cust_no', { type: 'V', len: 10 })]),
        ],
        relations: [],
      }),
    );
    create(doc, 'A', 'B', 'id');
    create(doc, 'B', 'C', 'id');
    return doc;
  };
  it('[BH-model-310] 씨앗 · 손자 행 미리보기는 부모 키 타입(N(12) · 번호N12) — 확정 뒤 손자 속성도 같은 값', () => {
    const doc = build();
    const L = liveItems(doc);
    const rab = L.relations.find((x) => x.from === 'A')!;
    const seeds = remapSeeds(L, rab, 'b2', 'a1');
    expect(seeds[0]!.key).toMatchObject({ id: 'b2', type: 'N', len: 12, dom: '번호N12', pk: true });
    const plan = planFk(L, seeds, NO);
    const w = needRows(plan.rows)[0]!;
    expect(w.x!.id).toBe('c2');
    expect(changeText(w)).toContain('타입 · 길이 V(10) → N(12)');
    const ch = new Map<string, Choice>([[w.key, { choice: 'use' }]]);
    const p2 = planFk(L, seeds, ch);
    const res = remap(doc, L, rab, 'a1', 'b2', 'u1', p2.rows);
    expect(res.ok).toBe(true);
    const c2 = liveItems(doc).entities.find((e) => e.id === 'C')!.attrs.find((a) => a.id === 'c2')!;
    expect(c2).toMatchObject({ type: 'N', len: 12, dom: '번호N12', pk: true });
  });
  it('[BH-model-201] 창을 연 뒤 부모 키 타입이 바뀌면 stale · 다시 맞춘 씨앗은 바뀐 부모 키 타입', () => {
    const doc = build();
    const base = cloneDoc(doc);
    const L = liveItems(doc);
    const rab = L.relations.find((x) => x.from === 'A')!;
    const seeds = remapSeeds(L, rab, 'b2', 'a1');
    ed.setAttr(doc, 'A', 'a1', { len: 15 });
    const L1 = liveItems(doc);
    expect(staleRows(base, doc, planFk(L1, seeds, NO).rows).size).toBeGreaterThan(0);
    const s2 = rebaseSeeds(L1, seeds);
    expect(s2[0]!.key).toMatchObject({ id: 'b2', type: 'N', len: 15, pk: true });
  });
});

describe('[TP2406c-03 수정 2] staleRows — FK 계획이 읽거나 덮어쓰는 칸(필수 nn 포함)을 미리보기 기준으로', () => {
  it('[BH-model-201][LG-R07] 사용할 속성의 필수를 그사이 바꾸면 stale 행 오류', () => {
    const doc = docOf(snapOf({ entities: [...sampleSnapshot().entities.slice(0, 1), ent('e-x', '청구', 'BILL', [at('x1', '청구고객', 'cust_no', { type: 'V', len: 20 })])], relations: [] }));
    const base = cloneDoc(doc);
    const items = liveItems(doc);
    const o = relationCreate(items, 'e-cust', 'e-x', 'nonid')!;
    if (o.t !== 'plan') throw new Error(o.t);
    const p = planFk(items, o.seeds, NO, createOpts(o));
    expect(needRows(p.rows)[0]!.choice).toBe('use');
    expect(staleRows(base, doc, p.rows).size).toBe(0);
    ed.setAttr(doc, 'e-x', 'x1', { nn: true });
    expect(staleRows(base, doc, planFk(liveItems(doc), o.seeds, NO, createOpts(o)).rows).size).toBe(1);
  });
  it('[LG-R07] 새로 만드는 행(auto · new)은 부모 키 설명(desc)이 바뀌어도 stale', () => {
    const doc = docOf(sampleSnapshot());
    const base = cloneDoc(doc);
    const o = relationCreate(liveItems(doc), 'e-cust', 'e-ord', 'nonid', 'r2')!;
    if (o.t !== 'plan') throw new Error('plan');
    ed.setAttr(doc, 'e-cust', 'a-cno', { desc: '바뀐 정의' });
    expect(staleRows(base, doc, planFk(liveItems(doc), o.seeds, NO, createOpts(o)).rows).size).toBe(1);
  });
});
