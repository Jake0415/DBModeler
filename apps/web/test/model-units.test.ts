// 모델 화면(SC-31) 순수 모듈 — 표시 단계 · 밀도 · 맞춤(lod) · Flow 변환(toFlow) · 편집(edits — transactAtomic · del 표시 · 되돌리기) ·
// 자동 배치(layout — 동기 엔진) · 화면 규칙(modelRules — 주소 · 배지 · 권한 · 실행 시점 확인 · 저장 표시 · 기본값 형식) · 포트(memoryPort) · 갱신 구독(docView).
import { describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import ELK from 'elkjs/lib/elk.bundled.js';
import { fromSnapshot, liveItems, toSnapshot, viewsMap, type LiveItems } from '@neodb/model-doc';
import type { Area, System } from '@neodb/api-client';
import { ATTR_PX, boundsOf, fitViewport, initialViewport, lodFor, readCvDensity, ROW_PX, zoomLabel, zoomStep } from '../src/pages/model/canvas/lod';
import { autoPos, positionsOf, relEnds, toFlow } from '../src/pages/model/canvas/toFlow';
import { runLayout, type LayoutEngine } from '../src/pages/model/canvas/layout';
import * as ed from '../src/pages/model/edits';
import { createAttrQueue } from '../src/pages/model/attrQueue';
import { LOCAL, REMOTE, memoryPort } from '../src/pages/model/collabPort';
import { createDocView } from '../src/pages/model/docView';
import {
  bigBanner,
  deletedAreaOf,
  editAccessOf,
  normalizeDefault,
  parseLength,
  parseModelSearch,
  pickArea,
  presenceLabel,
  runtimeBlock,
  saveLabel,
  verBadge,
} from '../src/pages/model/modelRules';
import { makePerfSnapshot, sampleSnapshot } from './modelFixtures';
import { meOf } from './fixtures';
import { area as mkArea, sys } from './catalogServer';

const docOf = () => fromSnapshot(sampleSnapshot());
const updatesOf = (doc: Y.Doc) => {
  const seen: unknown[] = [];
  doc.on('update', (_u: Uint8Array, origin: unknown) => seen.push(origin));
  return seen;
};
const attr = (items: LiveItems, eid: string, aid: string) => items.entities.find((e) => e.id === eid)!.attrs.find((a) => a.id === aid);

describe('표시 단계 · 밀도 · 확대(lod)', () => {
  it('[BH-model-182][DG-R03] 자동 단계 — 속성 글자 11px 이상 전체 · 9 ~ 11 키만 · 9 미만 이름만(경계 포함)', () => {
    expect(ATTR_PX).toBe(12);
    expect(lodFor(11 / 12, 'auto')).toBe('full');
    expect(lodFor(10.9 / 12, 'auto')).toBe('mid');
    expect(lodFor(9 / 12, 'auto')).toBe('mid');
    expect(lodFor(8.9 / 12, 'auto')).toBe('low');
    expect(lodFor(1, 'auto')).toBe('full');
  });
  it('[BH-model-183] 고정 단계는 배율과 상관없이 그 단계', () => {
    expect(lodFor(0.2, 'full')).toBe('full');
    expect(lodFor(2, 'low')).toBe('low');
    expect(lodFor(1, 'mid')).toBe('mid');
  });
  it('[BH-model-230][BH-model-231] [−] · [+] 1.2배 · 15 ~ 200% · 배율 글자', () => {
    expect(zoomStep(1, 1)).toBeCloseTo(1.2);
    expect(zoomStep(1, -1)).toBeCloseTo(1 / 1.2);
    expect(zoomStep(1.9, 1)).toBe(2);
    expect(zoomStep(0.16, -1)).toBe(0.15);
    expect(zoomLabel(1.2)).toBe('120%');
  });
  it('[BH-model-461] 캔버스 밀도 — 저장값 촘촘 16 · 기본 20 · 넓게 24, 모르는 값 = 기본', () => {
    const st = (v: string | null) => ({ getItem: () => v });
    expect(ROW_PX[readCvDensity(st('compact'))]).toBe(16);
    expect(ROW_PX[readCvDensity(st(null))]).toBe(20);
    expect(ROW_PX[readCvDensity(st('comfy'))]).toBe(24);
    expect(readCvDensity(st('x'))).toBe('default');
    expect(readCvDensity({ getItem: () => { throw new Error('막힘'); } })).toBe('default');
  });
  it('[BH-model-013][BH-model-232][BH-model-223] 처음 = 100% 왼쪽 위 · 맞춤은 범위 안 배율', () => {
    const b = boundsOf([{ x: 100, y: 50, w: 200, h: 100 }, { x: 500, y: 300, w: 200, h: 100 }])!;
    expect(b).toEqual({ x: 100, y: 50, w: 600, h: 350 });
    expect(initialViewport(b, { x: 0, y: 80, w: 1000, h: 600 })).toEqual({ zoom: 1, x: -76, y: 54 });
    const f = fitViewport(b, { x: 0, y: 0, w: 400, h: 300 }, 0.15, 1.2);
    expect(f.zoom).toBeCloseTo(Math.min(320 / 600, 220 / 350));
    expect(fitViewport({ x: 0, y: 0, w: 10, h: 10 }, { x: 0, y: 0, w: 1000, h: 1000 }, 0.5, 1.2).zoom).toBe(1.2);
    expect(boundsOf([])).toBeNull();
  });
});

describe('Flow 변환(toFlow) · IE 끝 모양', () => {
  it('[BH-model-185][BH-model-458][LG-R05] 관계 끝 — 식별 실선 · 비식별 · 1:1 비식별 점선, 자식 쪽 0 이상 · 1 이상 · 0 ~ 1 · 정확히 1, 부모 쪽 반드시/없어도 됨', () => {
    const base = { id: 'r', from: 'a', to: 'b', name: '', onDelete: 'none', imp: null, fk: [] };
    expect(relEnds({ ...base, kind: 'id', card: '1n', opt: 'must' })).toEqual({ start: 'm-one', end: 'm-many', dashed: false, warn: null });
    expect(relEnds({ ...base, kind: 'nonid', card: '0n', opt: 'may' })).toEqual({ start: 'm-one0', end: 'm-many0', dashed: true, warn: null });
    expect(relEnds({ ...base, kind: 'one', card: '01', opt: 'must' })).toMatchObject({ end: 'm-one0', dashed: true });
    expect(relEnds({ ...base, kind: 'one', card: '1', opt: 'must' })).toMatchObject({ end: 'm-one', dashed: true });
  });
  it('[BH-model-186] M:N은 양쪽 까마귀발 + ‘M:N 해소 필요’', () => {
    const r = relEnds({ id: 'r', from: 'a', to: 'b', kind: 'mn', name: '', card: '0n', opt: 'must', onDelete: 'none', imp: null, fk: [] });
    expect(r).toEqual({ start: 'm-many', end: 'm-many', dashed: true, warn: 'M:N 해소 필요' });
  });
  it('[DG-R03][BH-model-140] 위치 — 전체 보기(all)의 pos, 없으면 자동 격자(쓰지 않음)', () => {
    const items = liveItems(docOf());
    const p = positionsOf(items, 'all');
    expect(p.get('e-cust')).toEqual({ x: 40, y: 40 });
    expect(p.get('e-prod')).toEqual(autoPos(2, 3));
    expect(autoPos(0, 9)).not.toEqual(autoPos(1, 9));
  });
  it('[DG-R03][BH-model-190][BH-model-145] 노드 · 선 · 메모 — 선택 · 편집 중 표시 · 숨긴 관계선은 안 그림', () => {
    const items = liveItems(docOf());
    const f = toFlow(items, { viewId: 'all', layout: 'L', selected: 'e-ord', editing: new Map([['e-cust', { id: 'u2', name: '홍설계', mode: 'edit', editing: 'e-cust', color: 'var(--p-1)' }]]) });
    expect(f.nodes.filter((n) => n.type === 'entity').map((n) => n.id)).toEqual(['e-cust', 'e-ord', 'e-prod']);
    expect(f.nodes.find((n) => n.id === 'e-ord')!.selected).toBe(true);
    expect(f.nodes.find((n) => n.id === 'e-cust')!.data).toMatchObject({ remote: { name: '홍설계' } });
    expect(f.nodes.find((n) => n.id === 'memo:m-1')).toMatchObject({ type: 'memo', position: { x: 40, y: 400 } });
    expect(f.edges).toHaveLength(1);
    expect(f.edges[0]).toMatchObject({ source: 'e-cust', target: 'e-ord', type: 'rel' });
    expect(toFlow(items, { viewId: 'all', layout: 'L', selected: null, editing: new Map(), hiddenRels: new Set(['r-co']) }).edges).toHaveLength(0);
  });
  it('[DG-R03] 같은 엔터티 값은 같은 객체를 넘긴다(바뀌지 않은 노드는 다시 그리지 않게)', () => {
    const items = liveItems(docOf());
    const a = toFlow(items, { viewId: 'all', layout: 'L', selected: null, editing: new Map() });
    const b = toFlow(items, { viewId: 'all', layout: 'L', selected: 'e-cust', editing: new Map() });
    expect((a.nodes[1]!.data as { entity: unknown }).entity).toBe((b.nodes[1]!.data as { entity: unknown }).entity);
  });
});

describe('편집(edits) — transactAtomic 한 번 · del 표시 · 되돌리기', () => {
  it('[BH-model-149][LG-R02][MD-50] 엔터티 만들기 = 갱신 1건(LOCAL) · 전체 보기가 없으면 같은 트랜잭션에서 all 보기 + 위치', () => {
    const doc = fromSnapshot(sampleSnapshot({ views: [] }));
    const seen = updatesOf(doc);
    const id = ed.createEntity(doc, { name: '배송', x: 96, y: 200 });
    expect(seen).toEqual([LOCAL]);
    const items = liveItems(doc);
    expect(items.entities.find((e) => e.id === id)).toMatchObject({ name: '배송', attrs: [] });
    expect(items.views).toEqual([{ id: 'all', name: '전체', imp: null, pos: [{ entity: id, x: 96, y: 200 }] }]);
  });
  it('[BH-model-158][BH-model-173] 이름 바꾸기 — 같은 이름 · 빈 값은 쓰지 않음(갱신 0)', () => {
    const doc = docOf();
    const seen = updatesOf(doc);
    expect(ed.renameEntity(doc, 'e-cust', '고객')).toBe(false);
    expect(ed.renameEntity(doc, 'e-cust', '  ')).toBe(false);
    expect(seen).toHaveLength(0);
    expect(ed.renameEntity(doc, 'e-cust', '회원')).toBe(true);
    expect(seen).toHaveLength(1);
    expect(liveItems(doc).entities[0]!.name).toBe('회원');
  });
  it('[BH-model-161][BH-model-165][LG-R03] 속성 추가 = 끝 순번(lastOrd + 1) · 타입은 type · len · scale 세 칸(M-8)', () => {
    const doc = docOf();
    const id = ed.addAttribute(doc, 'e-cust', { name: '가입일자', phys: 'JOIN_DT', type: 'D', dom: '일자' });
    const items = liveItems(doc);
    expect(items.entities[0]!.attrs.map((a) => a.name)).toEqual(['고객번호', '고객명', '누적금액', '가입일자']);
    expect(attr(items, 'e-cust', id)).toMatchObject({ type: 'D', len: null, scale: null, dom: '일자' });
    expect(ed.setAttr(doc, 'e-cust', 'a-amt', { len: 18, scale: 3 })).toBe(true);
    expect(attr(liveItems(doc), 'e-cust', 'a-amt')).toMatchObject({ type: 'N', len: 18, scale: 3 });
    expect(ed.setAttr(doc, 'e-cust', 'a-amt', { len: 18 })).toBe(false);
  });
  it('[BH-model-260][BH-model-454] 필수 · 정의 칸 쓰기', () => {
    const doc = docOf();
    expect(ed.setAttr(doc, 'e-cust', 'a-cnm', { nn: true })).toBe(true);
    expect(ed.setEntityDesc(doc, 'e-cust', '고객 정보')).toBe(true);
    expect(ed.setEntityDesc(doc, 'e-cust', '고객 정보')).toBe(false);
    const items = liveItems(doc);
    expect(attr(items, 'e-cust', 'a-cnm')!.nn).toBe(true);
    expect(items.entities[0]!.desc).toBe('고객 정보');
  });
  it('[BH-model-266] 위아래 — 같은 묶음(식별자끼리 · 일반끼리) 안에서만, 끝이면 edge', () => {
    const doc = docOf();
    expect(ed.moveAttr(doc, 'e-cust', 'a-amt', -1)).toBe('moved');
    expect(liveItems(doc).entities[0]!.attrs.map((a) => a.id)).toEqual(['a-cno', 'a-amt', 'a-cnm']);
    expect(ed.moveAttr(doc, 'e-cust', 'a-amt', -1)).toBe('edge');
    expect(ed.moveAttr(doc, 'e-cust', 'a-cno', 1)).toBe('edge');
  });
  it('[BH-model-269][BH-model-513] 속성 지움 = 맵에서 빼지 않고 del 표시(at · by · grp)', () => {
    const doc = docOf();
    const grp = ed.deleteAttr(doc, 'e-cust', 'a-cnm', 'tmod');
    expect(attr(liveItems(doc), 'e-cust', 'a-cnm')).toBeUndefined();
    const raw = (doc.getMap('entities').get('e-cust') as Y.Map<unknown>).get('attrs') as Y.Map<Y.Map<unknown>>;
    expect(raw.get('a-cnm')!.get('del')).toMatchObject({ by: 'tmod', grp });
  });
  it('[BH-model-216][BH-model-218][BH-model-512][BH-model-513] 엔터티 지움 — childFk keep: 자식 FK 속성 남김 · 관계는 같은 grp / delete: FK 속성도 같은 grp', () => {
    const d1 = docOf();
    const r1 = ed.removeEntity(d1, 'e-cust', 'tmod', 'keep');
    expect(r1).toMatchObject({ ok: true, relations: ['r-co'], attrs: [] });
    const i1 = liveItems(d1);
    expect(i1.entities.map((e) => e.id)).toEqual(['e-ord', 'e-prod']);
    expect(attr(i1, 'e-ord', 'a-ocno')).toBeTruthy();
    expect(i1.relations).toHaveLength(0);
    const d2 = docOf();
    const r2 = ed.removeEntity(d2, 'e-cust', 'tmod', 'delete');
    expect(r2).toMatchObject({ ok: true, attrs: ['a-ocno'] });
    expect(attr(liveItems(d2), 'e-ord', 'a-ocno')).toBeUndefined();
    const raw = d2.getMap('relations').get('r-co') as Y.Map<unknown>;
    expect((raw.get('del') as { grp: string }).grp).toBe(r2.ok ? r2.grp : '');
  });
  it('[BH-model-211][BH-model-212][BH-model-213][BH-model-214] 메모 만들기 · 본문(바뀔 때만) · 위치 · 지움(del)', () => {
    const doc = docOf();
    const id = ed.createMemo(doc, { text: '', x: 10, y: 20, view: 'all' });
    expect(ed.setMemoText(doc, id, '')).toBe(false);
    expect(ed.setMemoText(doc, id, '확인 필요')).toBe(true);
    ed.moveMemo(doc, id, 30, 40);
    expect(liveItems(doc).memos.find((m) => m.id === id)).toMatchObject({ text: '확인 필요', x: 30, y: 40 });
    ed.deleteMemo(doc, id, 'tmod');
    expect(liveItems(doc).memos.find((m) => m.id === id)).toBeUndefined();
  });
  it('[BH-model-140][BH-model-106] 위치 여러 개 = 갱신 1건', () => {
    const doc = docOf();
    const seen = updatesOf(doc);
    ed.setPositions(doc, 'all', new Map([['e-cust', { x: 8, y: 16 }], ['e-prod', { x: 800, y: 16 }]]));
    expect(seen).toHaveLength(1);
    expect(positionsOf(liveItems(doc), 'all').get('e-prod')).toEqual({ x: 800, y: 16 });
  });
  it('[BH-model-118][BH-model-119] 되돌리기는 이 탭(LOCAL) 편집만 — 다른 사람 편집은 그대로 · 다시 실행', () => {
    const doc = docOf();
    const um = ed.createUndo(doc);
    ed.renameEntity(doc, 'e-cust', '회원');
    doc.transact(() => (doc.getMap('entities').get('e-ord') as Y.Map<unknown>).set('name', '주문서'), REMOTE);
    expect(um.undoStack.length).toBe(1);
    um.undo();
    const items = liveItems(doc);
    expect(items.entities.find((e) => e.id === 'e-cust')!.name).toBe('고객');
    expect(items.entities.find((e) => e.id === 'e-ord')!.name).toBe('주문서');
    um.redo();
    expect(liveItems(doc).entities[0]!.name).toBe('회원');
  });
  it('[BH-model-118] 되돌리기 기록은 50건까지', () => {
    const doc = docOf();
    const um = ed.createUndo(doc);
    for (let i = 0; i < 60; i++) ed.renameEntity(doc, 'e-cust', `이름${i}`);
    expect(um.undoStack.length).toBe(50);
  });
  it('[MD-50] 실패한 편집은 문서를 바꾸지 않는다(없는 엔터티)', () => {
    const doc = docOf();
    const before = JSON.stringify(toSnapshot(doc));
    expect(() => ed.addAttribute(doc, 'nope', { name: 'x' })).toThrow();
    expect(JSON.stringify(toSnapshot(doc))).toBe(before);
  });
});

describe('갱신 구독(docView) — 바뀐 항목만 다시', () => {
  it('[MD-50][DG-R03] 증분 값은 liveItems와 같고, 바뀌지 않은 엔터티는 같은 객체', () => {
    const doc = docOf();
    const v = createDocView(doc);
    const first = v.get();
    expect(first).toEqual(liveItems(doc));
    ed.renameEntity(doc, 'e-cust', '회원');
    ed.addAttribute(doc, 'e-ord', { name: '주문일자' });
    ed.createMemo(doc, { text: 'm', x: 1, y: 2, view: 'all' });
    const next = v.get();
    expect(next).toEqual(liveItems(doc));
    expect(next.entities.find((e) => e.id === 'e-prod')).toBe(first.entities.find((e) => e.id === 'e-prod'));
    expect(next.entities.find((e) => e.id === 'e-cust')).not.toBe(first.entities.find((e) => e.id === 'e-cust'));
    ed.removeEntity(doc, 'e-cust', 'tmod', 'keep');
    expect(v.get()).toEqual(liveItems(doc));
    v.destroy();
  });
  it('[MD-50] 구독자는 갱신마다 한 번 불린다', () => {
    const doc = docOf();
    const v = createDocView(doc);
    const fn = vi.fn();
    const off = v.subscribe(fn);
    ed.setPositions(doc, 'all', new Map([['e-cust', { x: 0, y: 0 }]]));
    expect(fn).toHaveBeenCalledTimes(1);
    off();
    v.destroy();
  });
});

describe('자동 배치(layout) — 주입 엔진', () => {
  const engine = (): LayoutEngine => new ELK() as unknown as LayoutEngine;
  it('[BH-model-105][BH-model-106] elkjs layered로 모든 엔터티 위치를 계산(8px 격자)', async () => {
    const items = liveItems(docOf());
    const pos = await runLayout(engine(), items, () => ({ w: 200, h: 100 }));
    expect([...pos.keys()].sort()).toEqual(['e-cust', 'e-ord', 'e-prod']);
    for (const p of pos.values()) expect(p.x % 8 === 0 && p.y % 8 === 0).toBe(true);
    expect(pos.get('e-cust')).not.toEqual(pos.get('e-ord'));
  });
  it('[BH-model-107] 취소하면 위치 없이 끝나고 엔진을 멈춘다', async () => {
    const items = liveItems(docOf());
    const ctl = new AbortController();
    const stop = vi.fn();
    const slow: LayoutEngine = { layout: () => new Promise(() => {}), terminate: stop };
    const p = runLayout(slow, items, () => ({ w: 1, h: 1 }), ctl.signal);
    ctl.abort();
    await expect(p).rejects.toThrow('취소');
    expect(stop).toHaveBeenCalled();
  });
});

describe('화면 규칙(modelRules)', () => {
  const S = sys({ code: 'ERP', name: '통합ERP' });
  const RQ = sys({ code: 'RQMS', name: '요구사항관리' });
  const A = (o: Partial<Area> = {}) => mkArea({ id: 'a1', name: '인사관리', ...o });
  const acc = (who: string, o: { system?: System; area?: Area; readOnly?: string | null } = {}) =>
    editAccessOf({ me: meOf(who), today: '2026-12-03', system: o.system ?? S, area: o.area ?? A(), readOnly: o.readOnly ?? null, lock: null });

  it('[BH-model-001] 주소 · 영역 고르기 — 편집할 수 있는 첫 영역, 없으면 첫 영역', () => {
    expect(parseModelSearch('?area=a2&focus=e1&attr=3&perf=300&rels=500')).toEqual({ area: 'a2', focus: 'e1', attr: 3, perf: 300, rels: 500 });
    expect(parseModelSearch('')).toEqual({ area: null, focus: null, attr: null, perf: null, rels: null });
    const list = [A({ id: 'x1', off: true }), A({ id: 'x2' }), A({ id: 'x3' })];
    expect(pickArea(list, (a) => !a.off)?.id).toBe('x2');
    expect(pickArea(list, () => false)?.id).toBe('x1');
    expect(pickArea([], () => true)).toBeNull();
  });
  it('[BH-model-028] 버전 배지 — 작업 중(기준 확정본 · 확정본 없음) · 검토 중 · 확정본', () => {
    expect(verBadge({ ver: 5, state: 'edit', baseVer: 4, rev: 1, work: null })).toEqual({ text: 'v5 작업 중', title: 'v4 확정본 기준' });
    expect(verBadge({ ver: 1, state: 'edit', baseVer: null, rev: 1, work: null })).toEqual({ text: 'v1 작업 중', title: '확정본 없음 — 첫 작업 버전' });
    expect(verBadge({ ver: 3, state: 'review', baseVer: 2, rev: 1, work: null }).text).toBe('v3 검토 중');
    expect(verBadge({ ver: 3, state: 'confirmed', baseVer: 2, rev: 1, work: null }).text).toBe('v3 확정본');
  });
  it('[BH-model-095][BH-model-096][BH-model-097][R-17] 9계정 — 편집 / 흐리게 + 이유 / 숨김', () => {
    for (const w of ['tmod', 'tbiz', 'tmulti', 'tmodin']) expect(acc(w).state).toBe('show');
    for (const w of ['tda', 'town', 'taud', 'tview', 'tadm']) expect(acc(w)).toMatchObject({ state: 'hidden', head: '조회 전용' });
    expect(acc('tmodin', { system: RQ, area: A({ systemCode: 'RQMS' }) })).toMatchObject({ state: 'dim', reason: '담당 시스템이 아니라 편집할 수 없습니다', cause: 'scope' });
    expect(acc('tmod', { area: A({ off: true }) })).toMatchObject({ state: 'dim', reason: '사용 중지한 업무 영역이라 편집할 수 없습니다', cause: 'off' });
    expect(acc('tmod', { area: A({ version: { ver: 3, state: 'review', baseVer: 2, rev: 1, work: null } }) })).toMatchObject({ state: 'dim', cause: 'review' });
    expect(acc('tmod', { area: A({ version: { ver: 3, state: 'confirmed', baseVer: 2, rev: 1, work: null } }) })).toMatchObject({ state: 'dim', cause: 'confirmed' });
    expect(acc('tmod', { readOnly: '서버가 조회 전용으로 열었습니다' })).toMatchObject({ state: 'dim', cause: 'port' });
  });
  it('[BH-model-127][T-P2-407f D6] 담당 밖 띠 = 내 담당 시스템 이름(sysNames — 모르는 코드는 그대로) · 한글 아닌 끝 글자 조사 ‘가’(목업 josa)', () => {
    const names = new Map([['ERP', '통합ERP'], ['RQMS', '요구사항관리']]);
    const inRq = { me: { ...meOf('tmodin'), systems: ['RQMS', 'ZZZ'] }, today: '2026-12-03', system: S, area: A(), readOnly: null, lock: null, sysNames: names };
    const d = editAccessOf(inRq);
    expect(d.state === 'dim' && d.banner).toEqual({ text: '조회 전용 — 내 담당 시스템(요구사항관리, ZZZ)에 통합ERP가 없습니다.', href: '/mypage?req=sys&sys=ERP' });
  });
  it('[BH-model-127][BH-model-128][BH-model-037] 담당 밖 = 띠 + 요청 링크, 역할 없음 = 띠 없음 · 머리 ‘조회 전용’ 툴팁', () => {
    const d = acc('tmodin', { system: RQ, area: A({ systemCode: 'RQMS' }) });
    expect(d.state === 'dim' && d.banner).toEqual({ text: '조회 전용 — 내 담당 시스템(ERP)에 요구사항관리가 없습니다.', href: '/mypage?req=sys&sys=RQMS' });
    const h = acc('tview');
    expect(h.state === 'hidden' && h.tip).toBe('조회 전용 — 모델 편집은 모델러 · 업무 담당자 역할만 할 수 있습니다 · 지금 역할: 없음');
    expect(h.state === 'hidden' && 'banner' in h).toBe(false);
    expect(acc('tda').state === 'hidden' && (acc('tda') as { tip: string }).tip).toContain('지금 역할: DA');
  });
  it('[BH-model-003][BH-model-094] 사용 중지 영역 — 열 때 토스트 문구', () => {
    const d = acc('tmod', { area: A({ off: true }) });
    expect(d.state === 'dim' && d.openToast).toBe('사용 중지한 업무 영역입니다 — 조회 전용 · 다시 쓰려면 시스템 홈 보관함에서 [다시 사용]');
  });
  it('[BH-model-527] 삭제(30일 보관)된 영역(가짜 응답 lifeState — F-1836) — 조회 전용 · 안내 · 흐리게 이유', () => {
    const del = A({ off: true, ...({ lifeState: 'deleted', purgeDate: '2027-01-17' } as object) });
    const d = acc('tmod', { area: del });
    expect(d.state).toBe('dim');
    expect(d.state === 'dim' && d.reason).toBe('사용 중지 · 삭제한 업무 영역입니다');
    expect(d.state === 'dim' && d.openToast).toBe('삭제한 업무 영역입니다(30일 보관 · 2027-01-17 영구 삭제) — 조회 전용 · 되살리려면 시스템 홈 보관함에서 [되살리기]');
    const noDate = acc('tmod', { area: A({ off: true, ...({ lifeState: 'deleted' } as object) }) });
    expect(noDate.state === 'dim' && noDate.openToast).toBe('삭제한 업무 영역입니다(30일 보관) — 조회 전용 · 되살리려면 시스템 홈 보관함에서 [되살리기]');
    // 상태 칸이 없으면 삭제로 짐작하지 않는다(사용 중지 그대로)
    expect(deletedAreaOf(A({ off: true }))).toBeNull();
  });
  it('[BH-model-426][BH-model-428][BH-model-429][BH-model-430][BH-model-431][BH-model-432][BH-model-433] 실행 시점 확인 — 막는 이유 문구', () => {
    expect(runtimeBlock(acc('tmod'), null)).toBeNull();
    expect(runtimeBlock(acc('tview'), null)).toBe('모델 편집은 모델러 · 업무 담당자 역할만 할 수 있습니다');
    expect(runtimeBlock(acc('tmodin', { system: RQ, area: A({ systemCode: 'RQMS' }) }), null)).toBe('담당 시스템에 요구사항관리가 없어 조회만 할 수 있습니다');
    expect(runtimeBlock(acc('tmod', { area: A({ version: { ver: 3, state: 'confirmed', baseVer: 2, rev: 1, work: null } }) }), null)).toBe('확정본은 고칠 수 없습니다 — [v4 작업 시작]으로 다음 작업 버전을 여세요');
    expect(runtimeBlock(acc('tmod', { area: A({ version: { ver: 3, state: 'review', baseVer: 2, rev: 1, work: null } }) }), null)).toBe('검토 중이라 편집할 수 없습니다 — 회수하거나 결재가 끝난 뒤 다음 작업 버전에서 편집하세요');
    expect(runtimeBlock(acc('tmod'), { reason: 'stale-tab' })).toBe('다른 탭에서 이 버전을 먼저 저장했습니다 — 덮어쓰지 않도록 편집을 막았습니다. 새로고침하세요');
    expect(runtimeBlock(acc('tmod'), { reason: 'revoked' })).toBe('편집 권한이 바뀌었습니다(다른 탭에서 역할 · 담당 시스템이 회수됨) — 새로고침하면 조회 전용으로 열립니다');
    expect(runtimeBlock(acc('tmod'), { reason: 'next', ver: 4 })).toBe('이 업무 영역의 상태가 바뀌었습니다(v1은 확정됨 · 지금 v4 작업 중) — 최신 상태로 다시 여세요');
  });
  it('[BH-model-029][BH-model-030][BH-model-129][BH-model-037] 저장 표시 4단계 · 조회 전용', () => {
    const at = new Date(2026, 11, 3, 9, 5);
    expect(saveLabel({ kind: 'ok', at, why: null, retry: false }, null)).toMatchObject({ text: '저장됨(서버) · 09:05', dot: 'ok' });
    expect(saveLabel({ kind: 'run', at, why: null, retry: false }, null)).toMatchObject({ text: '저장 중', dot: 'run' });
    expect(saveLabel({ kind: 'kept', at, why: '서버 저장 실패', retry: true }, null)).toMatchObject({ text: '브라우저에 보관됨 · 서버 저장 실패', dot: 'kept', retry: true });
    expect(saveLabel({ kind: 'err', at, why: '연결 끊김', retry: false }, null)).toMatchObject({ text: '저장 안 됨 · 연결 끊김', dot: 'err' });
    expect(saveLabel({ kind: 'run', at: null, why: null, retry: false, perf: true }, null).text).toBe('속도 측정 · 저장 안 함');
    expect(saveLabel({ kind: 'ok', at, why: null, retry: false }, { ver: 3, state: 'confirmed', tip: null }).text).toBe('v3 확정본 · 조회 전용');
    expect(saveLabel({ kind: 'ok', at, why: null, retry: false }, { ver: 3, state: 'review', tip: null }).text).toBe('검토 중 · 조회 전용');
    expect(saveLabel({ kind: 'ok', at, why: null, retry: false }, { ver: 3, state: 'edit', tip: '이유' })).toMatchObject({ text: '조회 전용', title: '이유' });
  });
  it('[BH-model-038][BH-model-129] 접속자 글 — n명 접속 · m명 편집 / 잠김 = 모두 조회 전용 / 끊김', () => {
    const o = [{ id: 'u2', name: '홍', mode: 'edit' as const, editing: null, color: 'a' }, { id: 'u3', name: '박', mode: 'view' as const, editing: null, color: 'b' }];
    expect(presenceLabel(o, 'edit', 'online', false)).toBe('3명 접속 · 2명 편집');
    expect(presenceLabel(o, 'view', 'online', false)).toBe('3명 접속 · 1명 편집');
    expect(presenceLabel(o, 'edit', 'online', true)).toBe('3명 접속 · 모두 조회 전용');
    expect(presenceLabel(o, 'edit', 'offline', false)).toBe('연결 끊김 · 로컬 보관 중');
  });
  it('[BH-model-135] 엔터티 300개를 넘으면 경고 띠 글', () => {
    expect(bigBanner(300)).toBeNull();
    expect(bigBanner(301)).toBe('엔터티 301개 — 업무 영역 권장 상한 300개를 넘었습니다. 계속 편집할 수 있지만 화면이 느려질 수 있습니다. 영역을 나누는 것을 검토하세요.');
  });
  it('[BH-model-286] 문자 타입 기본값 — 따옴표를 붙임 · 함수는 그대로', () => {
    expect(normalizeDefault('Y', 'V')).toEqual({ ok: true, value: "'Y'", toast: "문자 타입이라 따옴표를 붙여 'Y'(으)로 저장했습니다" });
    expect(normalizeDefault("'N'", 'V')).toEqual({ ok: true, value: "'N'", toast: null });
    expect(normalizeDefault('NULL', 'V')).toEqual({ ok: true, value: 'NULL', toast: null });
    expect(normalizeDefault('SYSDATE', 'C')).toEqual({ ok: true, value: 'SYSDATE', toast: null });
  });
  it('[BH-model-287] 숫자 타입 기본값 — 숫자가 아니면 저장하지 않음', () => {
    expect(normalizeDefault('0', 'N')).toEqual({ ok: true, value: '0', toast: null });
    expect(normalizeDefault('-1.5', 'N').ok).toBe(true);
    expect(normalizeDefault('abc', 'N')).toEqual({ ok: false, toast: '숫자 타입(N)에는 숫자만 넣을 수 있습니다 — 예: 0' });
  });
  it('[BH-model-288] 날짜 타입 기본값 — 함수가 아니면 저장하지 않음', () => {
    expect(normalizeDefault('SYSDATE', 'D').ok).toBe(true);
    expect(normalizeDefault("TO_DATE('2026-01-01','YYYY-MM-DD')", 'D').ok).toBe(true);
    expect(normalizeDefault('2026-01-01', 'D')).toEqual({ ok: false, toast: "날짜 타입(D)은 SYSDATE나 TO_DATE('2026-01-01','YYYY-MM-DD')로 넣습니다" });
  });
  it('[BH-model-280][BH-model-281] 길이 칸 — 숫자만', () => {
    expect(parseLength('12')).toEqual({ ok: true, value: 12 });
    expect(parseLength('')).toEqual({ ok: true, value: null });
    expect(parseLength('1a')).toEqual({ ok: false, toast: '길이는 숫자로 입력하세요' });
  });
});

describe('메모리 포트(memoryPort)', () => {
  const meta = { systemCode: 'ERP', area: 'a1', ver: 3 };
  it('[BH-model-029][BH-model-031] 내 편집 = 저장 중 → ACK 뒤 저장됨 · 실패 = [다시 시도]', () => {
    vi.useFakeTimers();
    const port = memoryPort({ seed: sampleSnapshot(), ackDelay: 50 });
    const s = port.open('model:a1:3', meta, null);
    ed.renameEntity(s.doc, 'e-cust', '회원');
    expect(s.getState().save.kind).toBe('run');
    vi.advanceTimersByTime(60);
    expect(s.getState().save.kind).toBe('ok');
    port.control.failNextSave();
    ed.renameEntity(s.doc, 'e-cust', '고객');
    vi.advanceTimersByTime(60);
    expect(s.getState().save).toMatchObject({ kind: 'err', why: '서버 저장 실패', retry: true });
    expect(s.retry()).toBe(true);
    expect(s.getState().save.kind).toBe('ok');
    vi.useRealTimers();
    s.close();
  });
  it('[BH-model-129][BH-model-130] 끊김 동안 편집 = 저장 안 됨 · 다시 연결하면 저장', async () => {
    const port = memoryPort({ seed: sampleSnapshot(), others: [{ id: 'u2', name: '홍', mode: 'edit', editing: null, color: 'x' }] });
    const s = port.open('model:a1:3', meta, null);
    port.control.setConn('offline');
    expect(s.getState().others).toEqual([]);
    ed.renameEntity(s.doc, 'e-cust', '회원');
    expect(s.getState().save).toMatchObject({ kind: 'err', why: '연결 끊김' });
    expect(await s.reconnect()).toEqual({ n: 1, ok: true });
    expect(s.getState().others).toHaveLength(1);
    expect(await s.reconnect()).toEqual({ n: 0, ok: true });
  });
  it('[BH-model-032][BH-model-035] 잠김 뒤 편집은 서버에 쓰지 않음 · 다른 사람 편집은 내 저장 수가 아님', () => {
    const port = memoryPort({ seed: sampleSnapshot(), canKeep: true });
    const s = port.open('model:a1:3', meta, null);
    port.control.remote((d) => (d.getMap('entities').get('e-ord') as Y.Map<unknown>).set('name', '주문서'));
    expect(s.getState().unsaved).toBe(0);
    port.control.lock('stale-tab');
    ed.renameEntity(s.doc, 'e-cust', '회원');
    expect(s.getState().save).toMatchObject({ kind: 'kept', why: '다른 탭 저장과 충돌' });
    expect(port.control.saves).toBe(0);
  });
  it('[BH-model-135] 속도 측정 모드는 저장하지 않음', () => {
    const port = memoryPort({ seed: makePerfSnapshot(10, 5), perf: true });
    const s = port.open('model:perf:1', meta, null);
    expect(liveItems(s.doc).entities).toHaveLength(10);
    expect(liveItems(s.doc).relations).toHaveLength(5);
    ed.renameEntity(s.doc, liveItems(s.doc).entities[0]!.id, 'x');
    expect(s.getState().save).toMatchObject({ kind: 'run', perf: true });
    expect(viewsMap(s.doc).size).toBe(1);
  });
});

describe('되돌리기 안전 확인(remoteGuard — TP2406-03)', () => {
  it('[TP2406-03][BH-model-118] 내 편집이 닿은 항목을 그 뒤 다른 사람이 고치면 remote, 다른 항목이면 ok, 없으면 none', () => {
    const doc = docOf();
    const um = ed.createUndo(doc);
    const g = ed.remoteGuard(doc, um);
    expect(g.check('undo')).toBe('none');
    const id = ed.createEntity(doc, { name: '배송', x: 0, y: 0 });
    doc.transact(() => (doc.getMap('entities').get('e-ord') as Y.Map<unknown>).set('name', '주문서'), REMOTE);
    expect(g.check('undo')).toBe('ok');
    doc.transact(() => (doc.getMap('entities').get(id) as Y.Map<unknown>).set('desc', '남이 씀'), REMOTE);
    expect(g.check('undo')).toBe('remote');
    ed.renameEntity(doc, 'e-prod', '제품');
    expect(g.check('undo')).toBe('ok');
    um.undo();
    expect(g.check('redo')).toBe('ok');
    g.destroy();
  });
});

describe('엔터티별 속성 쓰기 대기열(TP2406R2-01)', () => {
  const gate = () => {
    let open!: () => void;
    const p = new Promise<void>((r) => (open = r));
    return { p, open };
  };
  it('[TP2406R2-01] 다른 줄은 기다리지 않고 · 같은 줄은 순서대로 · 비어 있으면 그 자리에서 실행', async () => {
    const q = createAttrQueue();
    const log: string[] = [];
    const g = gate();
    q.push('A', { run: async () => { await g.p; log.push('A1'); }, fallback: () => log.push('A1-fb') });
    q.push('A', { run: async () => { log.push('A2'); }, fallback: () => log.push('A2-fb') });
    q.push('B', { run: async () => { log.push('B1'); }, fallback: () => log.push('B1-fb') });
    expect(log).toEqual(['B1']);
    expect(q.pending('A')).toBe(2);
    g.open();
    await new Promise((r) => setTimeout(r, 0));
    expect(log).toEqual(['B1', 'A1', 'A2']);
    expect(q.pending()).toBe(0);
  });
  it('[TP2406R2-01] flush = 끝나지 않은 일을 줄 순서대로 fallback · 늦은 응답은 settled로 쓰지 않음 · 실패해도 다음 일 계속', async () => {
    const q = createAttrQueue();
    const log: string[] = [];
    const g = gate();
    q.push('A', { run: async (settled) => { await g.p; if (!settled()) log.push('A1'); }, fallback: () => log.push('A1-fb') });
    q.push('A', { run: async () => { log.push('A2'); }, fallback: () => { throw new Error('x'); } });
    q.push('A', { run: async () => { log.push('A3'); }, fallback: () => log.push('A3-fb') });
    expect(q.flush()).toBe(3);
    expect(log).toEqual(['A1-fb', 'A3-fb']);
    expect(q.flush()).toBe(0);
    g.open();
    await new Promise((r) => setTimeout(r, 0));
    expect(log).toEqual(['A1-fb', 'A3-fb']);
    expect(q.pending()).toBe(0);
    // 실패한 일도 줄을 막지 않는다
    q.push('C', { run: async () => { throw new Error('boom'); }, fallback: () => undefined });
    q.push('C', { run: async () => { log.push('C2'); }, fallback: () => undefined });
    await new Promise((r) => setTimeout(r, 0));
    expect(log).toContain('C2');
  });
});
