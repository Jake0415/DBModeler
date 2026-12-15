// T-P2-406g 순수 단위 — 표 보기(찾기 · 거르기 · 300행 · 바꾸기/일괄 계획) · 보기(목록 · 이름 검사 · 고르기 · 쓰기) · 사전 칸 · 트리 명령 실행기 · 명령 전달(15초).
import { describe, expect, it, vi } from 'vitest';
import { fromSnapshot, liveItems, viewsMap, type LiveItems } from '@neodb/model-doc';
import type { DictSearchItem } from '@neodb/api-client';
import { GRID_PAGE, bulkPlan, gridCount, gridRows, marks, replacePlan, applySig } from '../src/pages/model/grid/gridModel';
import { initialView, inView, viewDelToast, itemsInView, drawnItems, nameError, newViewName, viewKey, viewList } from '../src/pages/model/views/viewModel';
import * as vo from '../src/pages/model/views/viewOps';
import * as ed from '../src/pages/model/edits';
import { DICT_LIMIT, basketRowOf, dictMoreText, dictNoneText, srcBadge, termAttrInput, wizardHref } from '../src/pages/model/dict/dictModel';
import { findAttr, runTreeCmd, type TreeCmdDeps } from '../src/pages/model/treeCmd';
import { TREE_CMD_KEY, TREE_CMD_TTL, stashTreeCmd, takeTreeCmd } from '../src/shell/treeCmdBus';
import { makePerfSnapshot, sampleSnapshot } from './modelFixtures';

const itemsOf = (snap = sampleSnapshot()) => liveItems(fromSnapshot(snap));
const withView = (): LiveItems =>
  itemsOf(sampleSnapshot({ views: [...sampleSnapshot().views, { id: 'v1', name: '주문 보기', imp: null, pos: [{ entity: 'e-ord', x: 16, y: 24 }] }, { id: 'phys', name: '물리', imp: null, pos: [] }] }));

describe('표 보기 행(PN-31G)', () => {
  it('[BH-model-371][BH-model-457][PN-31G] 행 = 엔터티 순 · 속성 순, FK 표시 · 참조 제외 없음', () => {
    const r = gridRows(itemsOf(), { filter: 'all', find: '', layout: 'L' });
    expect(r.map((x) => `${x.e.name}.${x.a.name}`)).toEqual(['고객.고객번호', '고객.고객명', '고객.누적금액', '주문.주문번호', '주문.고객번호']);
    expect(r.find((x) => x.a.id === 'a-ocno')!.fk).toBe(true);
    expect(r.find((x) => x.a.id === 'a-cno')!.fk).toBe(false);
    expect(gridCount(r.length, 5, 'all')).toBe('5개');
    expect(gridCount(2, 5, 'sec')).toBe('2개 / 전체 5개');
  });
  it('[BH-model-373] 찾기 = 논리명, 통합 배치면 물리명(대문자)도 · 강조 조각', () => {
    expect(gridRows(itemsOf(), { filter: 'all', find: '번호', layout: 'L' }).length).toBe(3);
    expect(gridRows(itemsOf(), { filter: 'all', find: 'amt', layout: 'L' }).length).toBe(0);
    expect(gridRows(itemsOf(), { filter: 'all', find: 'amt', layout: 'A' }).map((x) => x.a.id)).toEqual(['a-amt']);
    expect(marks('고객번호', '번호')).toEqual([{ t: '고객', m: false }, { t: '번호', m: true }]);
    expect(marks('가가', '')).toEqual([{ t: '가가', m: false }]);
  });
  it('[BH-model-372] 표준 판정 · 보안 · 비대상 칸이 없는 거르기는 빈 목록', () => {
    for (const f of ['bad', 'sec', 'na'] as const) expect(gridRows(itemsOf(), { filter: f, find: '', layout: 'L' })).toEqual([]);
  });
  it('[BH-model-375] 300행씩 — 300 엔터티 모델은 첫 쪽 300행', () => {
    const items = liveItems(fromSnapshot(makePerfSnapshot(300, 0, 'a1')));
    const all = gridRows(items, { filter: 'all', find: '', layout: 'L' });
    expect(all.length).toBeGreaterThan(GRID_PAGE);
    expect(GRID_PAGE).toBe(300);
  });
  it('[BH-model-377] 바꾸기 계획 — 보이는 행 중 참조 엔터티 제외 · 찾은 말이 든 것만', () => {
    const items = itemsOf(sampleSnapshot({ entities: [...sampleSnapshot().entities, { id: 'e-ref', name: '공통코드', phys: 'CMM', desc: '', ref: { area: 'c1', id: 'x', name: '공통' } as never, imp: null, attrs: [{ id: 'a-r1', name: '코드번호', phys: 'CD_NO', type: 'V', len: 5, scale: null, pk: true, nn: true, dom: null, desc: '', imp: null }] }] }));
    const rows = gridRows(items, { filter: 'all', find: '번호', layout: 'L' });
    expect(rows.some((r) => r.a.id === 'a-r1')).toBe(true);
    const p = replacePlan(rows, '번호', 'NO');
    expect(p.map((x) => x.name)).toEqual(['고객NO', '주문NO', '고객NO']);
    expect(p.some((x) => x.aid === 'a-r1')).toBe(false);
  });
  it('[BH-model-383][BH-model-381] 일괄 계획 — 바꿀 항목 없음 · 참조 제외 수 · 이름', () => {
    const items = itemsOf();
    expect(bulkPlan(['a-cnm'], items, { dom: '', nn: '' })).toEqual({ error: '바꿀 항목을 고르세요' });
    const p = bulkPlan(['a-cnm', 'a-ono', 'gone'], items, { dom: '', nn: '1' });
    expect('error' in p).toBe(false);
    if ('error' in p) return;
    expect(p.targets.map((t) => t.label)).toEqual(['고객.고객명', '주문.주문번호']);
    expect(p.targets[0]!.patch).toEqual({ nn: true });
    expect(p.skipRef).toBe(0);
  });
  it('[BH-model-384] 두 번 확인 서명 — 선택이나 값이 바뀌면 다름', () => {
    expect(applySig(['b', 'a'], { dom: 'x', nn: '' })).toBe(applySig(['a', 'b'], { dom: 'x', nn: '' }));
    expect(applySig(['a'], { dom: 'x', nn: '' })).not.toBe(applySig(['a', 'b'], { dom: 'x', nn: '' }));
    expect(applySig(['a'], { dom: 'x', nn: '' })).not.toBe(applySig(['a'], { dom: 'x', nn: '1' }));
  });
});

describe('다이어그램 보기(DG-R01)', () => {
  it('[BH-model-114][DG-R01] 목록 = 전체(엔터티 수) + 사용자 보기 · 예약 보기 phys 거름', () => {
    expect(viewList(withView())).toEqual([{ id: 'all', name: '전체', count: 3 }, { id: 'v1', name: '주문 보기', count: 1 }]);
    expect(viewList(itemsOf(sampleSnapshot({ views: [] })))).toEqual([{ id: 'all', name: '전체', count: 3 }]);
  });
  it('[BH-model-115] 보기 안 엔터티만 · 두 끝이 다 있는 관계만 · 그 보기 메모만', () => {
    const it2 = itemsInView(withView(), 'v1');
    expect(it2.entities.map((e) => e.id)).toEqual(['e-ord']);
    expect(it2.relations).toEqual([]);
    expect(it2.memos).toEqual([]);
    expect(itemsInView(withView(), 'all').entities.length).toBe(3);
    expect(inView(withView(), 'v1', 'e-cust')).toBe(false);
    expect(inView(withView(), 'all', 'e-cust')).toBe(true);
  });
  it('[TP3017-R1-02][BH-model-065] 그리는 것 = 물리 배치는 모든 엔터티(phys 좌표가 없어도) · 사용자 보기는 그 보기 안만 — ‘미준수’ 이동의 보기 밖 판정 기준', () => {
    const it0 = withView();
    // phys 보기에 좌표가 하나도 없어도 물리 배치는 모든 엔터티를 그린다(ModelPage shown — 406c) → 보이는 대상이라 전체 보기로 바꾸지 않음
    expect(it0.views.find((v) => v.id === 'phys')?.pos.some((p) => p.entity === 'e-cust') ?? false).toBe(false);
    expect(drawnItems(it0, 'phys').entities.map((e) => e.id)).toEqual(it0.entities.map((e) => e.id));
    expect(drawnItems(it0, 'phys').entities.some((e) => e.id === 'e-cust')).toBe(true);
    // 사용자 보기 밖 대상 → 그리지 않음(전체 보기로 바꿀 대상)
    expect(drawnItems(it0, 'v1').entities.some((e) => e.id === 'e-cust')).toBe(false);
    expect(drawnItems(it0, 'v1').entities.map((e) => e.id)).toEqual(['e-ord']);
    expect(drawnItems(it0, 'all')).toBe(it0);
  });
  it('[BH-model-011] 주소 → 기억 → 전체, 없거나 지운 보기는 전체', () => {
    const items = withView();
    expect(initialView(items, 'v1', null)).toBe('v1');
    expect(initialView(items, null, 'v1')).toBe('v1');
    expect(initialView(items, 'gone', 'v1')).toBe('all');
    expect(initialView(items, null, 'phys')).toBe('all');
    expect(initialView(items, null, null)).toBe('all');
    expect(viewKey('u1', 'a1')).toBe('neodb-model-view-u1-a1');
  });
  it('[BH-model-412] 이름 검사 — 빈 이름 · 겹침(자기 제외) · 기본 이름', () => {
    const items = withView();
    expect(nameError('  ', items)).toBe('보기 이름을 입력하세요');
    expect(nameError('주문 보기', items)).toBe('‘주문 보기’ 보기가 이미 있습니다');
    expect(nameError('전체', items)).toBe('‘전체’ 보기가 이미 있습니다');
    expect(nameError('주문 보기', items, 'v1')).toBeNull();
    expect(newViewName(items)).toBe('보기 2');
  });
  it('[BH-model-117][BH-model-412][BH-model-413] 만들기 · 복제 · 이름 · 삭제 = views 맵만, 삭제는 del 표시', () => {
    const doc = fromSnapshot(sampleSnapshot());
    const before = JSON.stringify(liveItems(doc).entities);
    const id = vo.createView(doc, '새 보기', [{ entity: 'e-cust', x: 8, y: 8 }]);
    const dup = vo.duplicateView(doc, id, '새 보기 복사', liveItems(doc));
    const dupAll = vo.duplicateView(doc, 'all', '전체 복사', liveItems(doc));
    expect(vo.renameView(doc, id, '고친 보기')).toBe(true);
    expect(vo.renameView(doc, id, '고친 보기')).toBe(false);
    vo.deleteView(doc, dup, 'u1');
    const items = liveItems(doc);
    expect(items.views.find((v) => v.id === id)!.name).toBe('고친 보기');
    expect(items.views.find((v) => v.id === dup)).toBeUndefined();
    expect(viewsMap(doc).get(dup)!.get('del')).toMatchObject({ by: 'u1' });
    expect(items.views.find((v) => v.id === dupAll)!.pos.map((p) => p.entity)).toEqual(['e-cust', 'e-ord', 'e-prod']);
    expect(JSON.stringify(items.entities)).toBe(before);
  });
  it('[BH-model-393][BH-model-405][BH-model-406] 배치(8px 격자) · 여러 보기 배치/빼기 · 빼기', () => {
    const doc = fromSnapshot(sampleSnapshot());
    const v1 = vo.createView(doc, 'A', []);
    const v2 = vo.createView(doc, 'B', [{ entity: 'e-cust', x: 0, y: 0 }]);
    vo.placeAt(doc, v1, 'e-prod', 13, 21);
    expect(liveItems(doc).views.find((v) => v.id === v1)!.pos).toEqual([{ entity: 'e-prod', x: 16, y: 24 }]);
    expect(vo.setPlacement(doc, 'e-cust', new Set([v1]), [v1, v2])).toEqual({ add: 1, del: 1 });
    expect(vo.setPlacement(doc, 'e-cust', new Set([v1]), [v1, v2])).toEqual({ add: 0, del: 0 });
    expect(vo.unplace(doc, v1, 'e-prod')).toBe(true);
    expect(vo.unplace(doc, v1, 'e-prod')).toBe(false);
    expect(liveItems(doc).views.find((v) => v.id === v1)!.pos.map((p) => p.entity)).toEqual(['e-cust']);
  });
});

describe('일괄 쓰기(edits.setAttrs)', () => {
  it('[BH-model-383] 여러 속성 = 한 갱신 · 한 되돌리기 단위', () => {
    const doc = fromSnapshot(sampleSnapshot());
    const um = ed.createUndo(doc);
    let tx = 0;
    doc.on('afterTransaction', () => (tx += 1));
    const n = ed.setAttrs(doc, [
      { eid: 'e-cust', aid: 'a-cnm', patch: { nn: true } },
      { eid: 'e-ord', aid: 'a-ono', patch: { name: '주문NO' } },
      { eid: 'e-cust', aid: 'a-gone', patch: { nn: true } },
    ]);
    expect(n).toBe(2);
    expect(tx).toBe(1);
    expect(um.undoStack.length).toBe(1);
    um.undo();
    expect(liveItems(doc).entities.find((e) => e.id === 'e-ord')!.attrs[0]!.name).toBe('주문번호');
  });
});

describe('사전 칸(PN-32)', () => {
  const T = (o: Partial<DictSearchItem> = {}): DictSearchItem => ({ id: 't1', name: '고객등급', abbr: 'CUST_GRD', description: '', domainName: '코드C2', kind: 'term', src: 'org', status: 'active', ver: 1, ...o });
  it('[BH-model-071][BH-model-072][BH-model-073] 80건 제한 문구 · 없음 문구 · 출처 배지', () => {
    expect(DICT_LIMIT).toBe(80);
    expect(dictMoreText(13000, 80)).toBe('13,000건 중 80건 — 이름이나 약어를 더 입력하세요');
    expect(dictMoreText(80, 80)).toBeNull();
    // [F-765] 상한 도달
    expect(dictMoreText(1000, 80, true)).toBe('1,000건 이상 중 80건 — 이름이나 약어를 더 입력하세요');
    expect(dictNoneText('없는말')).toBe('‘없는말’에 맞는 표준 용어가 없습니다 — 아래 [후보 등록]으로 후보 큐에 올리세요.');
    expect(srcBadge(T({ src: 'common' }))).toEqual({ text: '공통', cls: 'b-info' });
    expect(srcBadge(T())).toEqual({ text: '기관', cls: 'b-neutral' });
  });
  it('[BH-model-076][MD-50] 용어 → 속성 입력(이름 · 물리명 · 도메인 · 타입 · 표준 표시 s ok + term — 목업 fromTerm 1678 · G6F35 BH-model-064)', () => {
    expect(termAttrInput(T(), { type: 'C', len: 2, scale: null })).toEqual({ name: '고객등급', phys: 'CUST_GRD', dom: '코드C2', type: 'C', len: 2, scale: null, pk: false, nn: false, s: 'ok', term: T().id });
    expect(termAttrInput(T({ domainName: null }), null)).toEqual({ name: '고객등급', phys: 'CUST_GRD', dom: null, pk: false, nn: false, s: 'ok', term: T().id });
  });
  it('[BH-model-084][BH-model-086] 바구니 줄 · 자동분석 주소', () => {
    expect(basketRowOf('배송일자', '인사관리', '고객')).toMatchObject({ kind: 'term', op: 'add', name: '배송일자', from: '모델 인사관리 › 고객' });
    expect(basketRowOf('배송일자', '인사관리', null).from).toBe('모델 인사관리');
    expect(wizardHref('a1', null)).toBe('/term-wizard?area=a1&from=model');
    // 엔터티가 선택돼 있으면 &ents + 문맥 &e(고른 속성이 있으면 &a) — 목업 wizUrl · ctxQ(model.html 262 · 266)
    expect(wizardHref('a 1', 'e-cust')).toBe('/term-wizard?area=a%201&from=model&ents=e-cust&e=e-cust');
    expect(wizardHref('a1', 'e-cust', 'at-1')).toBe('/term-wizard?area=a1&from=model&ents=e-cust&e=e-cust&a=at-1');
    expect(wizardHref('a1', null, 'at-1')).toBe('/term-wizard?area=a1&from=model');
  });
});

describe('트리 명령 전달(R-17 · BH-model-417)', () => {
  const store = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m } as unknown as Storage & { m: Map<string, string> };
  };
  it('[BH-model-417][R-17] 15초 안 · 같은 사용자 · 같은 영역이면 한 번만', () => {
    const s = store();
    stashTreeCmd({ cmd: 'addattr', area: 'a1', id: 'e-cust' }, 'u1', 1000, s);
    expect(s.m.has(TREE_CMD_KEY)).toBe(true);
    expect(takeTreeCmd({ user: 'u1', area: 'a1', now: 1000 + TREE_CMD_TTL - 1 }, s)).toMatchObject({ cmd: 'addattr', id: 'e-cust' });
    expect(takeTreeCmd({ user: 'u1', area: 'a1', now: 1001 }, s)).toBeNull();
  });
  it('[BH-model-417] 늦음 · 다른 사용자 · 다른 영역 · 깨진 값 = 실행 안 함(그래도 지움)', () => {
    for (const [who, area, at] of [['u1', 'a1', 1000 + TREE_CMD_TTL], ['u2', 'a1', 1001], ['u1', 'a2', 1001]] as const) {
      const s = store();
      stashTreeCmd({ cmd: 'addattr', area: 'a1', id: 'e-cust' }, 'u1', 1000, s);
      expect(takeTreeCmd({ user: who, area, now: at }, s)).toBeNull();
      expect(s.m.has(TREE_CMD_KEY)).toBe(false);
    }
    const s = store();
    s.setItem(TREE_CMD_KEY, '{x');
    expect(takeTreeCmd({ user: 'u1', area: 'a1', now: 1 }, s)).toBeNull();
  });
});

describe('트리 명령 실행기(treeCmd)', () => {
  const deps = (o: Partial<TreeCmdDeps> = {}): TreeCmdDeps & { calls: string[] } => {
    const calls: string[] = [];
    const rec = (name: string) => (...a: unknown[]) => void calls.push([name, ...a].join(':'));
    return {
      calls,
      items: itemsOf(),
      viewId: 'all',
      guard: () => true,
      toast: rec('toast'),
      closeGrid: rec('closeGrid'),
      openGrid: rec('openGrid'),
      setTool: rec('setTool'),
      focusEnt: rec('focusEnt'),
      renameEnt: rec('renameEnt'),
      renameAttr: rec('renameAttr'),
      addAttr: rec('addAttr'),
      deleteEnt: rec('deleteEnt'),
      attrOp: rec('attrOp'),
      newRel: rec('newRel'),
      relOp: rec('relOp'),
      openTrash: rec('openTrash'),
      trashOp: rec('trashOp'),
      setView: rec('setView'),
      newView: rec('newView'),
      renameView: rec('renameView'),
      deleteView: rec('deleteView'),
      placeIn: rec('placeIn'),
      unplace: rec('unplace'),
      refreshRef: rec('refreshRef'),
      moveTo: rec('moveTo'),
      ...o,
    };
  };
  it('[BH-model-399] 새 엔터티 · 새 테이블 = 표 닫고 엔터티 도구 + 안내', () => {
    for (const cmd of ['newent', 'newtable']) {
      const d = deps();
      runTreeCmd({ cmd, area: 'a1' }, d);
      expect(d.calls).toEqual(['closeGrid', 'setTool:entity', 'toast:캔버스에서 엔터티를 놓을 곳을 클릭하세요 · Enter = 보이는 곳 가운데 · Esc 취소:info']);
    }
  });
  it('[BH-model-401][BH-model-402][BH-model-403] 이름 바꾸기 · 속성 추가 · 삭제 — 엔터티 · 속성(이름으로 다시 찾음)', () => {
    const d = deps();
    runTreeCmd({ cmd: 'rename', area: 'a1', id: 'e-cust' }, d);
    runTreeCmd({ cmd: 'rename', area: 'a1', id: 'e-cust', akey: { n: '고객명', p: 'CUST_NM' } }, d);
    runTreeCmd({ cmd: 'addattr', area: 'a1', id: 'e-ord' }, d);
    runTreeCmd({ cmd: 'addcol', area: 'a1', id: 'e-ord' }, d);
    runTreeCmd({ cmd: 'delete', area: 'a1', id: 'e-ord' }, d);
    runTreeCmd({ cmd: 'delete', area: 'a1', id: 'e-ord', akey: { n: '주문번호', p: 'ORD_NO' } }, d);
    expect(d.calls).toEqual([
      'closeGrid', 'focusEnt:e-cust', 'renameEnt:e-cust',
      'closeGrid', 'focusEnt:e-cust', 'renameAttr:e-cust:a-cnm',
      'closeGrid', 'focusEnt:e-ord', 'addAttr:e-ord',
      'closeGrid', 'focusEnt:e-ord', 'addAttr:e-ord',
      'closeGrid', 'focusEnt:e-ord', 'deleteEnt:e-ord',
      'closeGrid', 'focusEnt:e-ord', 'attrOp:e-ord:a-ono:delete',
    ]);
  });
  it('[BH-model-403][BH-model-404] 속성 위로 · 아래로 · PK · 삭제 = 속성 표의 같은 동작(attrOp)', () => {
    const d = deps();
    for (const cmd of ['up', 'down', 'pk']) runTreeCmd({ cmd, area: 'a1', id: 'e-ord', aid: 'a-ono' }, d);
    expect(d.calls).toEqual(['closeGrid', 'focusEnt:e-ord', 'attrOp:e-ord:a-ono:up', 'closeGrid', 'focusEnt:e-ord', 'attrOp:e-ord:a-ono:down', 'closeGrid', 'focusEnt:e-ord', 'attrOp:e-ord:a-ono:pk']);
    const g = deps({ guard: () => false });
    runTreeCmd({ cmd: 'pk', area: 'a1', id: 'e-ord', aid: 'a-ono' }, g);
    expect(g.calls, '막히면 실행 안 함').toEqual([]);
  });
  it('[BH-model-400][BH-model-411][BH-model-514] 새 관계 · 식별 전환 · 관계 삭제(관계 id 우선) · 지운 항목', () => {
    const d = deps();
    runTreeCmd({ cmd: 'newrel', area: 'a1' }, d);
    runTreeCmd({ cmd: 'ident', area: 'a1', rid: 'r-co', rkey: { f: 'nope', t: 'nope' } }, d);
    runTreeCmd({ cmd: 'delrel', area: 'a1', rkey: { f: 'e-cust', t: 'e-ord' } }, d);
    runTreeCmd({ cmd: 'mkfk', area: 'a1', rkey: { f: 'e-cust', t: 'e-ord' } }, d);
    runTreeCmd({ cmd: 'trashopen', area: 'a1', kind: 'trash' }, d);
    expect(d.calls).toEqual(['closeGrid', 'newRel', 'closeGrid', 'relOp:r-co:ident', 'closeGrid', 'relOp:r-co:delrel', 'closeGrid', 'relOp:r-co:mkfk', 'openTrash']);
    const g = deps({ guard: () => false });
    runTreeCmd({ cmd: 'newrel', area: 'a1' }, g);
    runTreeCmd({ cmd: 'delrel', area: 'a1', rid: 'r-co' }, g);
    expect(g.calls).toEqual([]);
  });
  it('[BH-model-411][BH-model-416][TPG6F09-01] 관계 id가 사라짐 = 끝점으로 대신 고르지 않음 · 끝점 후보가 둘 이상 = 실행 안 함 · 이어받기는 하나일 때만', () => {
    const it2 = itemsOf();
    const two = { ...it2, relations: [...it2.relations, { ...it2.relations[0]!, id: 'r-co2' }] };
    const d = deps({ items: two });
    runTreeCmd({ cmd: 'delrel', area: 'a1', rid: 'gone', rkey: { f: 'e-cust', t: 'e-ord' } }, d);
    runTreeCmd({ cmd: 'delrel', area: 'a1', rkey: { f: 'e-cust', t: 'e-ord' } }, d);
    runTreeCmd({ cmd: 'delrel', area: 'a1', rid: 'gone', rkey: { f: 'e-cust', t: 'e-ord' } }, d, { arrived: true });
    runTreeCmd({ cmd: 'ident', area: 'a1', rid: 'r-co2', rkey: { f: 'e-cust', t: 'e-ord' } }, d);
    expect(d.calls).toEqual([
      'toast:그 관계를 찾지 못해 실행하지 않았습니다:danger',
      'toast:같은 두 엔터티를 잇는 관계가 둘 이상이라 실행하지 않았습니다 — 트리에서 다시 고르세요:danger',
      'toast:작업본에 같은 두 엔터티를 잇는 관계가 둘 이상이라 실행하지 않았습니다 — 트리에서 다시 고르세요:danger',
      'closeGrid',
      'relOp:r-co2:ident',
    ]);
    const one = deps();
    runTreeCmd({ cmd: 'delrel', area: 'a1', rid: 'gone', rkey: { f: 'e-cust', t: 'e-ord' } }, one, { arrived: true });
    expect(one.calls).toEqual(['closeGrid', 'relOp:r-co:delrel']);
  });
  it('[BH-model-416] 대상 없음 = 실행 안 함 + 문구(엔터티 · 속성 · 관계)', () => {
    const d = deps();
    runTreeCmd({ cmd: 'rename', area: 'a1', id: 'gone' }, d);
    runTreeCmd({ cmd: 'rename', area: 'a1', id: 'e-cust', akey: { n: '없는속성', p: 'X' } }, d);
    runTreeCmd({ cmd: 'hideline', area: 'a1', rkey: { f: 'x', t: 'y' } }, d);
    expect(d.calls).toEqual(['toast:이 객체를 찾지 못했습니다 — 이름이 바뀌었거나 삭제됐습니다:danger', 'toast:‘없는속성’ 속성을 찾지 못해 실행하지 않았습니다:danger', 'toast:그 관계를 찾지 못해 실행하지 않았습니다:danger']);
  });
  it('[BH-model-417] 이어받은 명령의 속성을 못 찾으면 ‘작업본에서 …’', () => {
    const d = deps();
    runTreeCmd({ cmd: 'rename', area: 'a1', id: 'e-cust', akey: { n: '없는속성', p: 'X' } }, d, { arrived: true });
    expect(d.calls).toEqual(['toast:작업본에서 ‘없는속성’ 속성을 찾지 못해 실행하지 않았습니다:danger']);
  });
  it('[BH-model-407] 참조 갱신 명령 — 편집할 수 있을 때만', () => {
    const d = deps();
    runTreeCmd({ cmd: 'refresh', area: 'a1', id: 'e-cust' }, d);
    runTreeCmd({ cmd: 'refresh', area: 'a1', id: 'e-cust' }, { ...d, guard: () => false });
    expect(d.calls).toEqual(['refreshRef:e-cust']);
  });
  it('[BH-model-419] 다른 영역으로 옮기기… = 편집할 수 있을 때만 옮기기 창(표 닫고)', () => {
    const d = deps();
    runTreeCmd({ cmd: 'moveto', area: 'a1', id: 'e-cust' }, d);
    runTreeCmd({ cmd: 'moveto', area: 'a1', id: 'e-cust' }, { ...d, guard: () => false });
    expect(d.calls).toEqual(['closeGrid', 'moveTo:e-cust']);
  });
  it('[BH-model-418] 처리하지 않는 명령(엔터티 · 관계의 모르는 명령)', () => {
    const d = deps();
    runTreeCmd({ cmd: 'nosuch', area: 'a1', id: 'e-cust' }, d);
    runTreeCmd({ cmd: 'relmove', area: 'a1', rkey: { f: 'e-cust', t: 'e-ord' } }, d);
    expect(d.calls).toEqual(['toast:이 명령은 이 화면에서 실행할 수 없습니다:info', 'toast:이 명령은 이 화면에서 실행할 수 없습니다:info']);
  });
  it('[BH-model-405][BH-model-406][BH-model-412][BH-model-413][BH-model-414] 보기 명령 · 배치 · 빼기 · 표 보기', () => {
    const d = deps();
    runTreeCmd({ cmd: 'vopen', area: 'a1', view: 'v1' }, d);
    runTreeCmd({ cmd: 'vnew', area: 'a1' }, d);
    runTreeCmd({ cmd: 'vdup', area: 'a1', view: 'v1' }, d);
    runTreeCmd({ cmd: 'vren', area: 'a1', view: 'v1' }, d);
    runTreeCmd({ cmd: 'delete', area: 'a1', kind: 'view', view: 'v1' }, d);
    runTreeCmd({ cmd: 'place', area: 'a1', id: 'e-cust' }, d);
    runTreeCmd({ cmd: 'unplace', area: 'a1', id: 'e-cust' }, d);
    runTreeCmd({ cmd: 'grid', area: 'a1' }, d);
    expect(d.calls).toEqual(['setView:v1', 'newView', 'newView:v1', 'renameView:v1', 'deleteView:v1', 'placeIn:e-cust', 'unplace:e-cust', 'openGrid']);
  });
  it('[BH-model-403] 편집 명령은 실행 순간 다시 판정 — 막히면 아무것도 안 함', () => {
    const guard = vi.fn(() => false);
    const d = deps({ guard });
    runTreeCmd({ cmd: 'newent', area: 'a1' }, d);
    runTreeCmd({ cmd: 'addattr', area: 'a1', id: 'e-cust' }, d);
    expect(guard).toHaveBeenCalledTimes(2);
    expect(d.calls).toEqual([]);
  });
  it('findAttr — 이름 + 물리명 → 물리명 → 이름', () => {
    const e = itemsOf().entities.find((x) => x.id === 'e-cust')!;
    expect(findAttr(e, { n: '고객명', p: 'CUST_NM' })!.id).toBe('a-cnm');
    expect(findAttr(e, { n: '바뀐이름', p: 'CUST_NM' })!.id).toBe('a-cnm');
    expect(findAttr(e, { n: '고객명', p: '—' })!.id).toBe('a-cnm');
    expect(findAttr(e, { n: '없음', p: '—' })).toBeNull();
  });
  /** e-cust에 고객명(CUST_NM)과 이름 · 물리명이 같은 속성 a-dup를 하나 더 둔 자료 */
  const dupItems = (): LiveItems => {
    const it = itemsOf();
    return { ...it, entities: it.entities.map((e) => (e.id === 'e-cust' ? { ...e, attrs: [...e.attrs, { ...e.attrs.find((a) => a.id === 'a-cnm')!, id: 'a-dup' }] } : e)) };
  };
  it('[BH-model-403][TP2406g-02] 같은 작업본 = 트리 행의 속성 id로 대상 — 이름 · 물리명이 같은 두 번째 속성을 지우면 두 번째가 지워짐', () => {
    const d = deps({ items: dupItems() });
    runTreeCmd({ cmd: 'delete', area: 'a1', id: 'e-cust', aid: 'a-dup', akey: { n: '고객명', p: 'CUST_NM' } }, d);
    runTreeCmd({ cmd: 'rename', area: 'a1', id: 'e-cust', aid: 'a-dup', akey: { n: '고객명', p: 'CUST_NM' } }, d);
    expect(d.calls).toEqual(['closeGrid', 'focusEnt:e-cust', 'attrOp:e-cust:a-dup:delete', 'closeGrid', 'focusEnt:e-cust', 'renameAttr:e-cust:a-dup']);
  });
  it('[BH-model-416][TP2406g-02] 같은 작업본에서 그 속성 id가 없으면(삭제됨) 이름으로 다른 속성을 고르지 않음', () => {
    const d = deps();
    runTreeCmd({ cmd: 'delete', area: 'a1', id: 'e-cust', aid: 'a-gone', akey: { n: '고객명', p: 'CUST_NM' } }, d);
    expect(d.calls).toEqual(['toast:‘고객명’ 속성을 찾지 못해 실행하지 않았습니다:danger']);
  });
  it('[BH-model-417][TP2406g-02] 이어받은 명령 — 속성 id가 맞으면 그것 · 이름으로 찾을 때 후보가 둘 이상이면 실행 안 함', () => {
    const d = deps({ items: dupItems() });
    runTreeCmd({ cmd: 'delete', area: 'a1', id: 'e-cust', aid: 'a-dup', akey: { n: '고객명', p: 'CUST_NM' } }, d, { arrived: true });
    runTreeCmd({ cmd: 'delete', area: 'a1', id: 'e-cust', aid: 'a-other', akey: { n: '고객명', p: 'CUST_NM' } }, d, { arrived: true });
    runTreeCmd({ cmd: 'delete', area: 'a1', id: 'e-cust', aid: 'a-other', akey: { n: '고객번호', p: 'CUST_NO' } }, d, { arrived: true });
    expect(d.calls).toEqual([
      'closeGrid', 'focusEnt:e-cust', 'attrOp:e-cust:a-dup:delete',
      'toast:작업본에 ‘고객명’ 속성이 둘 이상이라 실행하지 않았습니다 — 트리에서 다시 고르세요:danger',
      'closeGrid', 'focusEnt:e-cust', 'attrOp:e-cust:a-cno:delete',
    ]);
  });
  it('[TP2406g-02] findAttr — 같은 단계에서 후보가 둘 이상이면 고르지 않음(null)', () => {
    const e = dupItems().entities.find((x) => x.id === 'e-cust')!;
    expect(findAttr(e, { n: '고객명', p: 'CUST_NM' })).toBeNull();
    expect(findAttr(e, { n: '고객번호', p: 'CUST_NO' })!.id).toBe('a-cno');
  });
});

describe('보기 삭제 토스트(BH-model-413 · 목업 model.html 3182)', () => {
  it('문구에 되살리는 곳까지 — ‘지운 항목에서 되살릴 수 있습니다’', () => {
    expect(viewDelToast('보기A')).toBe('‘보기A’ 보기를 지웠습니다 · 엔터티는 그대로입니다 — 지운 항목에서 되살릴 수 있습니다');
  });
});
