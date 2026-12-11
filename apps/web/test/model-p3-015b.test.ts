// @vitest-environment jsdom
// T-P3-015b 순수 단위 — 관계선 숨기기 · FK 만들기 메뉴 · FK 후보 묶음(모델 검증 일괄) · 정의 표 · 엑셀 불일치 · 문서 순서(F-821 · F-694) · 최근 연 엔터티 · 도메인 사전 값 우선(F-815).
// 기대 근거: 목업 model.html 1330 ~ 1495 · 3241 ~ 3266 · app.js 3007 ~ 3009 · 3232 · 3393 ~ 3396.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fromSnapshot, liveItems, viewsMap, type Snapshot } from '@neodb/model-doc';
import { createDocView } from '../src/pages/model/docView';
import { toFlow } from '../src/pages/model/canvas/toFlow';
import * as ed from '../src/pages/model/edits';
import * as vo from '../src/pages/model/views/viewOps';
import { runTreeCmd, type TreeCmdDeps } from '../src/pages/model/treeCmd';
import { menuOf, treeRows, withJudged, judgedKey, stdOf, type Judged } from '../src/shell/objTreeRows';
import type { TreeData } from '../src/shell/treeCmdBus';
import { applyCands, fkCandPlan } from '../src/pages/model/relations/fkCand';
import { needRows, planFk } from '../src/pages/model/relations/relOps';
import { fillColumn, csvRows, matchRows, defCsv, type DefTarget } from '../src/pages/model-confirm/defTable';
import { applyXdiff, xdiffBad } from '../src/pages/model-confirm/xdiff';
import { saveDescs, fixFkTypes } from '../src/pages/model-confirm/checkWrites';
import { listRecent, noteRecent, recentKey } from '../src/shell/recentEnts';
import { sampleSnapshot } from './modelFixtures';

afterEach(() => localStorage.clear());

type Ent = Snapshot['entities'][number];
type At = Ent['attrs'][number];
const at = (id: string, name: string, phys: string, o: Partial<At> = {}): At => ({ id, name, phys, type: 'V', len: 10, scale: null, pk: false, nn: false, dom: null, desc: '', imp: null, ...o });
const ent = (id: string, name: string, phys: string, attrs: At[], o: Partial<Ent> = {}): Ent => ({ id, name, phys, desc: '', ref: null, imp: null, attrs, ...o });
const docOf = (o: Partial<Snapshot> = {}) => fromSnapshot(sampleSnapshot(o));
const rel = (id: string, from: string, to: string, o: Partial<Snapshot['relations'][number]> = {}) => ({ id, from, to, kind: 'nonid' as const, name: '', card: '0n', opt: 'must', onDelete: 'none', imp: null, fk: [], ...o });

describe('관계선 숨기기 · 다시 보이기', () => {
  it('[BH-model-408][BH-model-190] 그 보기에서만 숨긴다 — 관계 · FK는 그대로, 다시 누르면 보인다, 다른 보기는 그대로', () => {
    const doc = docOf({ views: [...sampleSnapshot().views, { id: 'v1', name: '주문 보기', imp: null, pos: [{ entity: 'e-cust', x: 0, y: 0 }, { entity: 'e-ord', x: 400, y: 0 }] }] });
    const view = createDocView(doc);
    const edges = (viewId: string) => toFlow(view.get(), { viewId, layout: 'L', selected: null, editing: new Map() }).edges.length;
    expect(vo.toggleHide(doc, 'v1', 'r-co')).toBe(true);
    expect(view.get().views.find((v) => v.id === 'v1')!.hide).toEqual(['r-co']);
    expect([edges('v1'), edges('all')]).toEqual([0, 1]);
    expect(view.get().relations[0]!.fk).toHaveLength(1);
    expect(vo.toggleHide(doc, 'v1', 'r-co')).toBe(false);
    expect(edges('v1')).toBe(1);
    // 전체 보기에서 숨기면 물리 배치(phys)에서도 숨는다
    vo.toggleHide(doc, 'all', 'r-co');
    expect([edges('all'), edges('phys'), edges('v1')]).toEqual([0, 0, 1]);
    // 복제는 숨긴 관계선도 그대로(목업 3179)
    const id = vo.duplicateView(doc, 'all', '복사', view.get());
    expect(view.get().views.find((v) => v.id === id)!.hide).toEqual(['r-co']);
    view.destroy();
  });
  it('[BH-model-408] 전체 보기 칸이 아직 없는 문서에서도 숨길 수 있다(같은 갱신에서 만든다)', () => {
    const doc = docOf({ views: [] });
    expect(vo.toggleHide(doc, 'all', 'r-co')).toBe(true);
    expect(viewsMap(doc).has('all')).toBe(true);
  });
});

const data = (o: Partial<TreeData> = {}): TreeData => {
  const it = liveItems(docOf());
  return { area: 'a1', areaName: '인사관리', entities: it.entities, rels: it.relations.map((r) => ({ from: r.from, to: r.to, id: r.id, kind: r.kind, miss: '없음' })), views: [{ id: 'all', name: '전체', count: 3 }], viewId: 'all', inView: new Set(), selected: null, editWhy: null, user: 'u1', system: 'ERP', ...o };
};
describe('트리 메뉴 — 관계', () => {
  const rows = (d: TreeData) => treeRows(d, new Set());
  it('[BH-model-408][BH-model-409] 숨기기 · FK 만들기가 켜져 있다 — 숨긴 선은 ‘다시 보이기’, 다른 화면에서는 흐리게 + 이유', () => {
    const d = data();
    const r = rows(d).find((x) => x.key === 'r:r-co')!;
    const m = menuOf(d, r);
    expect(m.find((x) => x.id === 'hideline')).toMatchObject({ label: '관계선만 숨기기', why: null });
    expect(m.find((x) => x.id === 'mkfk')).toMatchObject({ label: 'FK 만들기', why: null });
    expect(menuOf(data({ hiddenRels: new Set(['r-co']) }), r).find((x) => x.id === 'hideline')!.label).toBe('관계선 다시 보이기');
    expect(menuOf(d, r, { onPage: false }).find((x) => x.id === 'hideline')!.why).toBe('모델 화면에서 보기를 열고 정합니다');
    const p = data({ mode: 'P' });
    expect(menuOf(p, rows(p).find((x) => x.key === 'pr:r-co')!).find((x) => x.id === 'mkfk')).toMatchObject({ label: 'FK 만들기 (게이트 A)', why: null });
    expect(menuOf(data({ editWhy: '결재 중' }), r).find((x) => x.id === 'mkfk')!.why).toBe('결재 중');
    expect(menuOf(data({ editWhy: 'hidden' }), r).map((x) => x.id)).toEqual(['select', 'fit']);
  });
  it('[BH-model-408][BH-model-409] 명령 — 숨기기는 표를 닫지 않고, FK 만들기는 표를 닫고 실행 · 막히면 아무것도 안 함', () => {
    const calls: string[] = [];
    const base = { items: liveItems(docOf()), viewId: 'all', guard: () => true, closeGrid: () => calls.push('closeGrid'), relOp: (id: string, op: string) => calls.push(`${id}:${op}`), toast: (t: string) => calls.push(t) } as unknown as TreeCmdDeps;
    runTreeCmd({ cmd: 'hideline', area: 'a1', rid: 'r-co' }, base);
    runTreeCmd({ cmd: 'mkfk', area: 'a1', rid: 'r-co' }, base);
    expect(calls).toEqual(['r-co:hideline', 'closeGrid', 'r-co:mkfk']);
    runTreeCmd({ cmd: 'mkfk', area: 'a1', rid: 'r-co' }, { ...base, guard: () => false });
    expect(calls).toHaveLength(3);
  });
});

describe('FK 후보 → 관계(모델 검증 일괄 처리)', () => {
  const cust = ent('p', '고객', 'CUST', [at('k', '고객번호', 'CUST_NO', { pk: true, nn: true, len: 12, dom: '번호V12' })]);
  const plan = (ents: Ent[], relations: Snapshot['relations'] = []) => {
    const doc = docOf({ entities: ents, relations, memos: [], views: [] });
    return { doc, plan: fkCandPlan(liveItems(doc)) };
  };
  const cand = (table: string, column: string | null) => ({ fkCand: { table, column } });
  it('[BH-model-482] 단일 키 — 후보마다 관계 하나 · 타입 · 길이 · 도메인은 부모 키에 · 후보 표시는 지움 · 묻지 않음', () => {
    const { doc, plan: p } = plan([cust, ent('c', '주문', 'ORD', [at('o', '주문번호', 'ORD_NO', { pk: true, nn: true }), at('c1', '주문고객번호', 'ORD_CUST_NO', { nn: true, ...cand('cust', 'cust_no') }), at('c2', '수령고객번호', 'RCV_CUST_NO', cand('CUST', 'CUST_NO'))])]);
    expect([p.rels.length, p.seeds.length, p.miss]).toEqual([2, 2, []]);
    expect(p.rels.map((r) => [r.from, r.to, r.kind, r.opt])).toEqual([['p', 'c', 'nonid', 'must'], ['p', 'c', 'nonid', 'may']]);
    const w = planFk(liveItems(doc), p.seeds, new Map(), { rels: p.rels.map((r) => ({ ...r, fk: [] })) as never });
    expect(needRows(w.rows)).toEqual([]);
    let n = 0;
    doc.on('update', () => n++);
    expect(applyCands(doc, w.rows, p.rels).ok).toBe(true);
    expect(n, '갱신 하나 = 되돌리기 한 번').toBe(1);
    const c = liveItems(doc).entities.find((e) => e.id === 'c')!;
    expect(c.attrs.find((a) => a.id === 'c1')).toMatchObject({ name: '주문고객번호', len: 12, dom: '번호V12', nn: true });
    expect(c.attrs.every((a) => !a.fkCand)).toBe(true);
    expect(liveItems(doc).relations.flatMap((r) => r.fk)).toHaveLength(2);
  });
  it('[BH-model-482] 자기 테이블 = 재귀 관계 ‘상위’ · 부모의 PK를 자식 PK가 가리키면 창에서 묻는다(비식별 FK로 쓸 수 없음)', () => {
    const self = plan([ent('d', '부서', 'DEPT', [at('k', '부서번호', 'DEPT_NO', { pk: true, nn: true }), at('u', '상위부서번호', 'UP_DEPT_NO', cand('DEPT', 'DEPT_NO'))])]);
    expect(self.plan.rels[0]).toMatchObject({ from: 'd', to: 'd', name: '상위', opt: 'may' });
    expect(needRows(planFk(liveItems(self.doc), self.plan.seeds, new Map()).rows)).toEqual([]);
    const pk = plan([cust, ent('c', '고객상세', 'CUST_D', [at('c1', '고객번호', 'CUST_NO', { pk: true, nn: true, ...cand('CUST', 'CUST_NO') })])]);
    expect(needRows(planFk(liveItems(pk.doc), pk.plan.seeds, new Map()).rows)).toHaveLength(1);
  });
  it('[BH-model-482] 부모를 못 찾음 · 키가 아님 · 자기 자신 = 이유 한 줄씩(논리명으로 넘겨짚지 않음)', () => {
    const { plan: p } = plan([cust, ent('c', '주문', 'ORD', [at('a', '가', 'A', cand('고객', 'CUST_NO')), at('b', '나', 'B', cand('CUST', 'XX'))]), ent('s', '자기', 'SELF', [at('sk', '키', 'SK', { pk: true, ...cand('SELF', 'SK') })])]);
    expect(p.seeds).toEqual([]);
    expect(p.miss).toEqual([
      '주문.가 — 부모 테이블 ‘고객’(물리명)을 이 영역에서 찾지 못했습니다',
      '주문.나 — 고객(CUST)의 식별자에 컬럼 ‘XX’이(가) 없습니다',
      '자기.키 — 자기 자신을 가리킵니다(자기 식별자는 FK가 될 수 없습니다)',
    ]);
  });
  const two = ent('p', '계약', 'CTRT', [at('k1', '키1', 'K1', { pk: true, nn: true }), at('k2', '키2', 'K2', { pk: true, nn: true })]);
  it('[BH-model-482] 복합 키 — 접두어가 같은 것끼리 한 관계, 섞이면 미처리, 일부면 새 관계를 만들지 않음 · 다른 묶음은 제 규칙대로', () => {
    const { plan: p } = plan([two, ent('c', '실적', 'RSLT', [
      at('a1', 'A1', 'A_K1', cand('CTRT', 'K1')), at('a2', 'A2', 'A_K2', cand('CTRT', 'K2')),
      at('b1', 'B1', 'B_K1', cand('CTRT', 'K1')),
      at('x', 'X', 'ZZZ', cand('CTRT', 'K2')),
    ])]);
    expect(p.rels).toHaveLength(1);
    expect(p.seeds.map((s) => s.x!.id)).toEqual(['a1', 'a2']);
    expect(p.miss).toHaveLength(2);
    expect(p.miss.some((t) => t.includes('역할 접두어 ‘B_’ 묶음은 계약의 식별자 2개 중 K2에 맞는 후보가 없고'))).toBe(true);
    expect(p.miss.some((t) => t.startsWith('실적.X — 계약의 복합 식별자 후보인데'))).toBe(true);
  });
  it('[BH-model-482] 이미 그려진 관계 — FK가 누락된 것만 · 같은 접두어일 때만 채움(빠진 키 하나) · FK 제외는 쓰지 않음', () => {
    const child = ent('c', '실적', 'RSLT', [at('a1', 'A1', 'A_K1'), at('a2', 'A2', 'A_K2', cand('CTRT', 'K2'))]);
    const fill = plan([two, child], [rel('r1', 'p', 'c', { fk: [{ child: 'a1', parent: 'k1' }] })]).plan;
    expect([fill.rels.length, fill.reused, fill.seeds.map((s) => [s.rel.id, s.key.id, s.x!.id])]).toEqual([0, 1, [['r1', 'k2', 'a2']]]);
    const no = plan([two, child], [rel('r1', 'p', 'c', { noFk: '이력', fk: [{ child: 'a1', parent: 'k1' }] })]).plan;
    expect([no.seeds.length, no.miss.length]).toEqual([0, 1]);
    // 짝이 없는 관계 하나 · 묶음 하나 = 그 관계를 쓴다, 둘이면 어느 것인지 몰라 미처리
    const one = ent('c', '주문', 'ORD', [at('c1', '고객번호', 'CUST_NO', cand('CUST', 'CUST_NO'))]);
    expect(plan([cust, one], [rel('r1', 'p', 'c')]).plan).toMatchObject({ rels: [], reused: 1 });
    const amb = plan([cust, one], [rel('r1', 'p', 'c'), rel('r2', 'p', 'c')]).plan;
    expect(amb.miss[0]).toContain('FK가 누락된 관계가 2개 있는데');
  });
});

describe('FK 타입 맞춤 · 정의 저장', () => {
  it('[BH-model-481] 부모 키 타입으로 맞추기 — 관계의 짝 그대로 타입 · 길이 · 도메인, 갱신 한 번', () => {
    const s = sampleSnapshot();
    s.entities[1]!.attrs[1]! = { ...s.entities[1]!.attrs[1]!, type: 'N', len: 5, dom: null };
    const doc = fromSnapshot(s);
    let n = 0;
    doc.on('update', () => n++);
    expect(fixFkTypes(doc, [{ grp: 'struct', code: 'fkType', lvl: 'warn', e: 'e-ord', en: '주문', ai: 'a-ocno', a: '고객번호', msg: '', rel: 'r-co' }])).toBe(1);
    expect(n).toBe(1);
    expect(liveItems(doc).entities.find((e) => e.id === 'e-ord')!.attrs[1]).toMatchObject({ type: 'V', len: 10, dom: '번호V10' });
  });
  it('[BH-model-485] 여러 정의를 갱신 한 번에 — 없어진 대상은 건너뛴다', () => {
    const doc = docOf();
    let n = 0;
    doc.on('update', () => n++);
    const was = (e: string, ai: string) => liveItems(doc).entities.find((x) => x.id === e)!.attrs.find((a) => a.id === ai)!.desc;
    // 본 값(was)과 다른 칸 · 없어진 칸은 쓰지 않고 돌려준다
    expect(saveDescs(doc, [{ e: 'e-ord', ai: null, v: '주문 기본', was: '' }, { e: 'e-cust', ai: 'a-cnm', v: '고객 이름', was: was('e-cust', 'a-cnm') }, { e: 'e-cust', ai: null, v: '덮기', was: '예전 값' }, { e: 'gone', ai: null, v: 'x', was: '' }])).toEqual({
      n: 2,
      moved: [{ e: 'e-cust', ai: null, now: '고객 기본' }, { e: 'gone', ai: null, now: null }],
    });
    expect(n).toBe(1);
    const it0 = liveItems(doc);
    expect(it0.entities.find((e) => e.id === 'e-ord')!.desc).toBe('주문 기본');
  });
});

describe('정의 · 설명 표(붙여 넣기 · 양식)', () => {
  it('[BH-model-485] 붙여 넣기 — 셀 시작 따옴표만 인용, 빈 줄은 그 칸 그대로, 넘치면 버림', () => {
    expect(csvRows('12" 모니터\n"a\tb ""c"""', '\t', true)).toEqual([['12" 모니터'], ['a\tb "c"']]);
    expect(fillColumn(['', '', ''], 1, csvRows('가\n\n나\n다', '\t', true))).toMatchObject({ values: ['', '가', ''], msg: '붙여 넣은 4줄 중 1칸을 채웠습니다 · 빈 줄 1개는 그 칸을 그대로 두었습니다 · 2줄은 칸이 모자라 버렸습니다' });
    expect(fillColumn([''], 0, csvRows('"가\n나"', '\t', true))).toMatchObject({ values: ['가 나'], nl: 1 });
  });
  it('[BH-model-485] 3열은 이름으로 짝짓는다 — 목록 밖은 extra, 겹치거나 없는 이름은 못 찾은 행', () => {
    const items = liveItems(docOf());
    const L: DefTarget[] = [{ e: 'e-ord', ai: null }, { e: 'e-cust', ai: 'a-cnm' }];
    const r = matchRows([['엔터티명', '속성명', '정의'], ['주문', '', '주문 기본'], ['고객', '고객번호', '번호'], ['없음', '', 'x'], ['상품', '', '가'], ['상품', '', '나'], ['고객', '고객명', '']], items, L);
    expect(r.values).toEqual({ 0: '주문 기본' });
    expect(r.extra).toEqual([{ e: 'e-cust', ai: 'a-cno', v: '번호', was: '' }]);
    expect(r.msg).toBe('올린 파일에서 정의 2건을 읽었습니다(목록 밖 1건 포함) · 못 찾은 행 3건: 없음, 상품(입력 중복), 상품(입력 중복) — [저장]하면 반영됩니다');
    const csv = defCsv(items);
    expect(csv.rows).toBe(8);
    expect(csv.text.startsWith(String.fromCharCode(0xfeff) + '엔터티명,속성명,정의\r\n고객,,고객 기본')).toBe(true);
  });
});

describe('엑셀 논리명 · 설명 불일치', () => {
  const doc = () => docOf({ entities: [ent('a', '고객', 'CUST', [], { xDiff: { n: ['거래처'], d: ['새 설명'] } }), ent('b', '거래처', 'BCNC', [])], relations: [], memos: [], views: [] });
  it('[BH-model-481] 고른 값이 새 위반을 만들면 막고, 아니면 이름 · 설명을 바꾸고 표시를 지운다(갱신 한 번)', () => {
    const d = doc();
    expect(xdiffBad(liveItems(d), [{ e: 'a', name: '거래처', seen: [], alts: { n: [], d: [] } }])).toContain('이 값으로는 정리할 수 없습니다 — 같은 이름의 엔터티가 이 영역에 또 있음');
    expect(xdiffBad(liveItems(d), [{ e: 'a', desc: '새 설명', seen: [], alts: { n: [], d: [] } }])).toBeNull();
    let n = 0;
    d.on('update', () => n++);
    expect(applyXdiff(d, [{ e: 'a', desc: '새 설명', seen: [], alts: { n: [], d: [] } }])).toBe(1);
    expect(n).toBe(1);
    expect(liveItems(d).entities.find((e) => e.id === 'a')).toMatchObject({ desc: '새 설명' });
    expect(liveItems(d).entities.find((e) => e.id === 'a')!.xDiff).toBeUndefined();
  });
});

describe('문서 순서(F-821 · F-694)', () => {
  it('[BH-model-065] 새 엔터티는 그린 순서로 끝에 — 화면 읽기(docView) = model-doc liveItems', () => {
    const doc = docOf();
    const view = createDocView(doc);
    const a = ed.createEntity(doc, { name: '가', x: 0, y: 0 }), b = ed.createEntity(doc, { name: '나', x: 0, y: 0 }), c = ed.createEntity(doc, { name: '다', x: 0, y: 0 });
    expect(view.get().entities.slice(-3).map((e) => e.id)).toEqual([a, b, c]);
    expect(view.get()).toEqual(liveItems(doc));
    view.destroy();
  });
  it('[BH-model-114] 보기 순서 칸(ord)이 있는 문서 — 목록이 그 순서 · 새 보기는 맨 끝', () => {
    const doc = docOf({ views: [{ id: 'a', name: 'A', imp: null, pos: [], ord: 2 }, { id: 'b', name: 'B', imp: null, pos: [], ord: 1 }] });
    const view = createDocView(doc);
    expect(view.get().views.map((v) => v.id)).toEqual(['b', 'a']);
    const id = vo.createView(doc, '0새', []);
    expect(view.get().views.map((v) => v.id)).toEqual(['b', 'a', id]);
    expect(view.get()).toEqual(liveItems(doc));
    view.destroy();
  });
});

describe('트리 도메인(F-815)', () => {
  it('[BH-model-389] 사전 값이 문서의 옛 도메인보다 우선', () => {
    const ents = liveItems(docOf()).entities;
    const j = new Map<string, Judged>([[judgedKey('e-cust', 'a-cno'), { s: 'ok', dom: '번호V20' }]]);
    expect(stdOf(data({ entities: withJudged(ents, j) })).doms.map((x) => x.name)).toEqual(['번호V20']);
  });
});

describe('최근 연 엔터티', () => {
  it('[BH-model-137] 사용자마다 최근 셋 · 같은 것은 맨 위로 · 바뀌면 알림', () => {
    const f = vi.fn();
    window.addEventListener('neodb-recent', f);
    const r = (id: string) => ({ area: 'a1', areaName: '인사관리', system: 'ERP', id, name: id });
    for (const id of ['1', '2', '3', '4', '2', '2']) noteRecent('u1', r(id));
    expect(listRecent('u1').map((x) => x.id)).toEqual(['2', '4', '3']);
    expect(f, '맨 위와 같으면 쓰지 않음').toHaveBeenCalledTimes(5);
    expect(listRecent('u2')).toEqual([]);
    localStorage.setItem(recentKey('u2'), '{깨짐');
    expect(listRecent('u2')).toEqual([]);
    window.removeEventListener('neodb-recent', f);
  });
});
