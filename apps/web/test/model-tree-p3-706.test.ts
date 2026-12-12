// @vitest-environment jsdom
// T-P3-706 — 공용 모델 트리: 여러 영역 · 찾기 · 거르기 · 펼침 기억 · 메뉴 · 폭(순수 함수). 기대 근거: 목업 app.js drawTree 3018 ~ 3548.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useTreeMin } from '../src/shell/treeMin';
import { useTreeWidth } from '../src/shell/useTreeWidth';
import { area } from './catalogServer';
import { meOf } from './fixtures';
import type { EntitySnap } from '@neodb/model-doc';
import { NO_FLT, areaEditWhy, areaMenu, buildTree, findCount, fltText, hit, markParts, menuOf, treeRows, type Flt, type TreeNode } from '../src/shell/objTreeRows';
import { fitTree, maxTreeW, readTree, saveTree, treeBaseW } from '../src/shell/treeStore';
import type { TreeData } from '../src/shell/treeCmdBus';

const at = (id: string, name: string, phys: string, o: object = {}) => ({ id, name, phys, type: 'V', len: 10, scale: null, pk: false, nn: false, dom: null, desc: '', imp: null, ...o });
const ent = (id: string, name: string, phys: string, o: Partial<EntitySnap> = {}): EntitySnap => ({ id, name, phys, desc: '', ref: null, imp: null, attrs: [], ...o });
const ENTS: EntitySnap[] = [
  ent('e1', '사원', 'EMP_M', { attrs: [at('a1', '사원번호', 'EMP_NO', { pk: true, s: 'ok', dom: '번호V10' }), at('a2', '부서코드', 'DEPT_CD', { s: 'unreg' })] as never }),
  ent('e2', '부서', 'DEPT_M', { attrs: [at('a3', '부서명', 'DEPT_NM', { s: 'ex' })] as never }),
  ent('e3', '계좌', 'ACNT_M', { ref: { area: 'x', id: 'q', ver: 1 } as never }),
];
const data = (o: Partial<TreeData> = {}): TreeData => ({
  area: 'a1', areaName: '인사', entities: ENTS, rels: [{ from: 'e2', to: 'e1', id: 'r1', name: '소속된다', kind: 'nonid', miss: null, fkAttrs: ['a2'] }],
  views: [{ id: 'all', name: '전체', count: 3 }], viewId: 'all', inView: new Set(['e1', 'e2', 'e3']), selected: null, editWhy: null, user: 'u', system: 'ERP', ...o,
});
const A1 = area({ id: 'a1', name: '인사', version: { ver: 2, state: 'edit', baseVer: 1, rev: 1, work: null } });
const A2 = area({ id: 'a2', name: '재무', version: { ver: 1, state: 'review', baseVer: null, rev: 1, work: null } });
const tree = (o: { q?: string; flt?: Flt; tog?: Record<string, boolean>; d?: TreeData } = {}) =>
  buildTree([{ area: A1, data: o.d ?? data() }, { area: A2, data: null }], { cur: 'a1', q: o.q ?? '', flt: o.flt ?? NO_FLT, isOpen: (a, n, def) => o.tog?.[`${a}|${n}`] ?? def });
const keys = (t: TreeNode[]) => t.map((n) => n.id);

describe('트리 쌓기(buildTree)', () => {
  it('[BH-_shell-089][BH-_shell-090] 지금 영역과 엔터티 묶음만 펼쳐 시작 · 참조는 따로 · 다른 영역은 접힘', () => {
    const t = tree();
    expect(keys(t)).toEqual(['area:a1', 'vgrp', 'egrp', 'e:e1', 'e:e2', 'fgrp', 'rgrp', 'sgrp', 'area:a2']);
    expect(t.find((n) => n.id === 'e:e1')).toMatchObject({ lv: 3, open: false, parent: 'egrp' });
    expect(t.find((n) => n.id === 'rgrp')).toMatchObject({ lv: 2, open: false });
    expect(keys(tree({ tog: { 'a1|fgrp': true } }))).toContain('e:e3');
    expect(keys(tree({ tog: { 'a1|area': false } }))).toEqual(['area:a1', 'area:a2']);
  });
  it('[BH-_shell-089] 종류가 둘 이상이면 기준 정보 · 거래로 묶음 머리(목업 groupEnts)', () => {
    const d = data({ entities: Array.from({ length: 7 }, (_, i) => ent(`e${i}`, `엔${i}`, `E${i}`, { cls: i < 3 ? 'A' : 'M' })), rels: [] });
    const g = tree({ d }).flatMap((n) => (n.row.kind === 'entity' && n.row.grp ? [[n.row.grp.label, n.row.grp.n]] : []));
    expect(g).toEqual([['기준 정보', 4], ['거래', 3]]);
  });
  it('[BH-_shell-081] 찾기 — 속성이 맞으면 그 엔터티를 펼치고 맞는 속성만 · 2글자 이하는 앞부분 · 영역 이름이 맞으면 전부', () => {
    expect(keys(tree({ q: '부서코드' }))).toEqual(['area:a1', 'egrp', 'e:e1', 'a:a2']);
    expect(hit('원번', '사원번호')).toBe(false);
    expect(hit('사원', '사원번호')).toBe(true);
    expect(hit('원번호', '사원번호')).toBe(true);
    expect(hit('em', 'EMP_M')).toBe(true);
    expect(keys(tree({ q: '소속' }))).toEqual(['area:a1', 'rgrp', 'r:r1']);
    expect(keys(tree({ q: '재무' }))).toEqual(['area:a2']);
    expect(keys(tree({ q: '없는말입니다' }))).toEqual([]);
    expect(findCount([{ area: A1, data: data() }], '부서코드', NO_FLT)).toBe(1);
    expect(findCount([{ area: A1, data: data() }], '없는말', NO_FLT)).toBe(0);
  });
  it('[BH-_shell-081] 일치 부분 강조', () => {
    expect(markParts('사원번호', '원번호')).toEqual(['사', '원번호', '']);
    expect(markParts('사원번호', '')).toEqual(['사원번호', '', '']);
  });
  it('[BH-_shell-084] 거르기 — 미준수만 · 예외 · 참조 숨기기 · 분류, 조건 요약', () => {
    const e = (f: Partial<Flt>, d = data()) => keys(tree({ flt: { ...NO_FLT, ...f }, d, tog: { 'a1|fgrp': true } })).filter((k) => k.startsWith('e:'));
    expect(e({ bad: true })).toEqual(['e:e1']);
    expect(e({ ex: true })).toEqual(['e:e2']);
    expect(e({ noref: true })).toEqual(['e:e1', 'e:e2']);
    expect(e({ cls: 'M' }, data({ entities: [ent('m', '고객', 'C', { cls: 'M' }), ent('k', '직급', 'K', { cls: 'K' })] }))).toEqual(['e:m']);
    expect(fltText({ bad: true, ex: false, noref: true, cls: 'A' })).toBe('미준수만 · 참조 숨김 · 거래만');
    expect(fltText(NO_FLT)).toBe('');
  });
});

describe('메뉴 — 목업 menuOf', () => {
  const ctx = (id: string) => ({ me: meOf(id), today: '2026-12-03', sysName: '통합ERP' });
  it('[BH-_shell-095][BH-_shell-097] 영역 메뉴 — Admin이 아니면 옮기기 · 사용 중지 잠금 ‘Admin만 할 수 있습니다’', () => {
    const m = areaMenu(A1, ctx('tmod'));
    expect(m.map((x) => x.id)).toEqual(expect.arrayContaining(['open', 'std', 'ddl', 'outputs', 'hist', 'vnew', 'areamove', 'areaoff', 'expand', 'collapse']));
    for (const id of ['areamove', 'areaoff']) expect(m.find((x) => x.id === id)!.why).toBe('Admin만 할 수 있습니다');
    expect(areaMenu(A1, ctx('tadm')).find((x) => x.id === 'areamove')!.why).not.toBe('Admin만 할 수 있습니다');
  });
  it('[BH-_shell-096] 편집 잠금 이유 — 결재 중 · 확정본 · 담당 밖 · 역할 없음(숨김 R-17)', () => {
    const erp = (v: typeof A1.version.state) => area({ id: 'x', systemCode: 'ERP', version: { ver: 1, state: v, baseVer: null, rev: 1, work: null } });
    expect(areaEditWhy(erp('edit'), ctx('tmod'))).toBeNull();
    expect(areaEditWhy(erp('review'), ctx('tmod'))).toBe('결재 중이라 편집할 수 없습니다 — 회수하거나 결재가 끝난 뒤 편집하세요');
    expect(areaEditWhy(erp('confirmed'), ctx('tmod'))).toBe('확정본은 고칠 수 없습니다 — 다음 작업 버전에서 편집하세요');
    expect(areaEditWhy(area({ id: 'x', systemCode: 'RQMS' }), { ...ctx('tmodin'), sysName: '요구사항관리' })).toBe('담당 시스템에 요구사항관리 영역이 없어 조회만 할 수 있습니다');
    expect(areaEditWhy(erp('edit'), ctx('taud'))).toBe('hidden');
  });
  it('[BH-_shell-095] 엔터티 메뉴 — 표준 맞추기 · DDL 미리보기 · 다른 영역으로 옮기기 · 참조는 원본 열기', () => {
    const rows = treeRows(data(), new Set());
    const m = menuOf(data(), rows.find((r) => r.key === 'e:e1')!).map((x) => x.label);
    for (const l of ['선택', '위치 맞춤', '이름 바꾸기', '속성 추가', '표준 맞추기', 'DDL 미리보기', '사용처 (관계)', '보기에 배치…', '보기에서 빼기', '다른 영역으로 옮기기…', '엔터티 삭제']) expect(m).toContain(l);
    expect(menuOf(data(), rows.find((r) => r.key === 'e:e3')!).map((x) => x.id)).toContain('src');
  });
  it('[BH-_shell-102] 관계 FK 메뉴 — 목업 표시 항목 ‘이름 규칙 다시 적용’은 흐리지 않고 안내 문구(mock)를 단다(목업 3396)', () => {
    const d = data({ mode: 'P' });
    const m = menuOf(d, treeRows(d, new Set()).find((r) => r.key === 'pr:r1')!);
    expect(m.map((x) => x.label)).toEqual(['관계 선택', 'DDL 미리보기', '이름 규칙 다시 적용']);
    expect(m.at(-1)).toMatchObject({ id: 'rule', mock: '제약조건 이름을 명명 템플릿대로 다시 만듭니다(목업) — 시스템 설정 › 명명 템플릿' });
    expect(m.at(-1)!.why).toBeUndefined();
  });
});

describe('트리 저장 · 폭(treeStore)', () => {
  beforeEach(() => localStorage.clear());
  it('[BH-_shell-090] 펼침은 사용자마다 — 깨진 값은 처음 값', () => {
    saveTree('u1', { tog: { 'ERP:a1@2': { rgrp: true } } });
    expect(readTree('u1').tog).toEqual({ 'ERP:a1@2': { rgrp: true } });
    expect(readTree('u2').tog).toEqual({});
    localStorage.setItem('neodb-tree3-u1', '{oops');
    expect(readTree('u1').tog).toEqual({});
    localStorage.setItem('neodb-tree3-u1', 'null');
    expect(readTree('u1')).toMatchObject({ tog: {}, w: 0, manual: false, tab: 'm', den: '' });
  });
  it('[BH-_shell-111] 240 ~ 캔버스 760을 남기는 폭 · 홈은 최대 400 · 기본 380/280', () => {
    expect(maxTreeW(1920, 420, true)).toBe(740);
    expect(maxTreeW(1200, 420, true)).toBe(240);
    expect(maxTreeW(1920, 0, false)).toBe(400);
    expect([treeBaseW(1920), treeBaseW(1899)]).toEqual([380, 280]);
    expect(fitTree({ w: 100, app: 1920, panels: 0, model: true })).toBe(240);
    expect(fitTree({ w: 9999, app: 1920, panels: 420, model: true })).toBe(740);
  });
  it('[BH-_shell-110] 캔버스 760 + 트리 240이 들어가지 않으면 null(트리를 접는다) — 모델 계열만', () => {
    expect(fitTree({ w: 380, app: 1600, panels: 620, model: true })).toBeNull();
    expect(fitTree({ w: 380, app: 900, panels: 0, model: false })).toBe(380);
  });
  it('[BH-_shell-110][BH-_shell-111][BH-_shell-112] useTreeWidth — 자리가 없으면 onNoRoom(저장 안 함), 키로 ±16 저장 · reset = 기본 폭', () => {
    document.body.innerHTML = '<div id="app"><div id="content"></div></div>';
    const app = document.getElementById('app')!;
    let cw = 1920;
    Object.defineProperty(app, 'clientWidth', { get: () => cw });
    const onNoRoom = vi.fn();
    const { result, unmount } = renderHook(() => useTreeWidth({ uid: 'u1', min: false, model: true, onNoRoom }));
    const nav = () => app.style.getPropertyValue('--nav');
    const base = `${treeBaseW(window.innerWidth)}px`;
    expect(nav()).toBe(base);
    const key = (k: string) => act(() => result.current.onKeyDown({ key: k, preventDefault() {}, stopPropagation() {} } as never));
    key('ArrowRight');
    key('ArrowRight');
    key('ArrowLeft');
    expect(nav()).toBe(`${treeBaseW(window.innerWidth) + 16}px`);
    expect(readTree('u1')).toMatchObject({ manual: true, w: treeBaseW(window.innerWidth) + 16 });
    act(() => void result.current.reset());
    expect(nav()).toBe(base);
    // 끌기
    const el = document.createElement('div');
    act(() => result.current.onPointerDown({ button: 0, clientX: 300, pointerId: 1, currentTarget: el, preventDefault() {} } as never));
    act(() => void el.dispatchEvent(new MouseEvent('pointermove', { clientX: 5000 })));
    act(() => void el.dispatchEvent(new MouseEvent('pointerup', { clientX: 5000 })));
    expect(nav(), '캔버스 760을 남김').toBe('1160px');
    expect(onNoRoom).not.toHaveBeenCalled();
    cw = 990;
    key('ArrowLeft');
    expect(onNoRoom).toHaveBeenCalled();
    expect(Object.keys(localStorage).filter((k) => k.startsWith('neodb-tree-min'))).toEqual([]);
    unmount();
    expect(nav()).toBe('');
  });
  it('[BH-_shell-110] useTreeMin — 저절로 접힘은 저장된 펼침보다 앞서고 저장하지 않는다, 사용자가 펼치면 알림', () => {
    localStorage.setItem('neodb-tree-min-u1', '0');
    const onUser = vi.fn();
    const { result } = renderHook(() => useTreeMin('u1', true, false, true, onUser));
    expect(result.current[0]).toBe(true);
    expect(localStorage.getItem('neodb-tree-min-u1')).toBe('0');
    act(() => result.current[1](false));
    expect(onUser).toHaveBeenCalled();
  });
});
