// @vitest-environment jsdom
// T-P3-706 수정 1 — 리뷰 1 지적(01 ~ 10): 떠난 작업본 · 최근 목록 · 메뉴 닫기 · 물리 트리 · M:N 해소/되살리기 메뉴 · 전체 ERD 링크 · 사용자 전환 · 건수.
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { liveItems, type EntitySnap, type Snapshot } from '@neodb/model-doc';
import { renderApp, type Responder } from './render';
import { area, fakeCatalog, sys } from './catalogServer';
import { meOf } from './fixtures';
import { installFlowFakes, sampleSnapshot, useMemoryPort } from './modelFixtures';
import { publishTree, type TreeCmd, type TreeData } from '../src/shell/treeCmdBus';
import { NO_FLT, buildTree, findCount, menuOf, treeRows } from '../src/shell/objTreeRows';
import { listRecent, noteRecent } from '../src/shell/recentEnts';
import { runTreeCmd, type TreeCmdDeps } from '../src/pages/model/treeCmd';

beforeAll(() => installFlowFakes());
let restores: Array<() => void> = [];
afterEach(() => {
  cleanup();
  restores.forEach((r) => r());
  restores = [];
  localStorage.clear();
  sessionStorage.clear();
  publishTree(null);
});

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const ERP = sys({ code: 'ERP', name: '통합ERP' });
const A1 = area({ id: 'a1', name: '인사관리', systemCode: 'ERP', version: { ver: 3, state: 'edit', baseVer: 2, rev: 1, work: null } });
const A2 = area({ id: 'a2', name: '재무관리', systemCode: 'ERP', version: { ver: 1, state: 'review', baseVer: null, rev: 1, work: null } });
const NOT_FOUND = { status: 404, body: { code: 'NOT_FOUND', message: 'x' } };

function start(path: string, o: { who?: string; seed?: Snapshot; areas?: typeof A1[]; snaps?: Record<string, unknown> } = {}) {
  const mp = useMemoryPort({ seed: o.seed ?? sampleSnapshot() });
  restores.push(mp.restore);
  const f = fakeCatalog(meOf(o.who ?? 'tmod'), [ERP], o.areas ?? [A1, A2]);
  const responder: Responder = (url, init) => {
    const m = /^\/api\/v1\/areas\/([^/]+)\/versions\/(\d+)\/snapshot$/.exec(new URL(url, 'http://x').pathname);
    if (m) {
      const b = o.snaps?.[`${m[1]}/${m[2]}`];
      return b ? { status: 200, body: { body: b } } : NOT_FOUND;
    }
    return f.responder(url, init);
  };
  return { f, control: mp.control, view: renderApp(path, responder) };
}
async function openModel(path = '/model?area=a1', o: Parameters<typeof start>[1] = {}) {
  const s = start(path, o);
  await waitFor(() => expect($('#world .react-flow__node')).toBeTruthy());
  return { ...s, items: () => liveItems(s.control.session!.doc) };
}
const loc = () => screen.getByTestId('location').textContent;
const toasts = () => [...document.querySelectorAll('#toasts .toast .tx')].map((t) => t.textContent);
const find = (k: string) => $(`#tr-obj [data-k="${k}"]`);
const row = (k: string) => {
  for (let i = 0; i < 4 && !find(k); i++) document.querySelectorAll<HTMLElement>('#tr-obj .k-folder[aria-expanded="false"]').forEach((x) => fireEvent.click(x));
  return find(k)!;
};
const at = async (k: string) => (await waitFor(() => expect(row(k), k).toBeTruthy()), row(k));
const menu = async (k: string, id: string) => {
  fireEvent.contextMenu(await at(k));
  return $(`#tr-ctx [data-cmd="${id}"]`)!;
};
const treeText = () => $('#tr-obj')?.textContent ?? '';

describe('[01] 모델 화면을 떠난 뒤의 트리', () => {
  it('[BH-_shell-080] 제출돼 볼 수 없게 되면 작업본 이름이 남지 않고 확정본을 보인다', async () => {
    const base = sampleSnapshot();
    base.entities[1]!.name = '확정주문';
    const s = await openModel('/model?area=a1', { areas: [{ ...A1 }, A2], snaps: { 'a1/2': base } });
    await at('e:e-ord');
    s.f.areas[0]!.version = { ...A1.version, state: 'review' };
    s.view.go('/system');
    await waitFor(() => expect(treeText()).toContain('확정주문'));
    expect(row('e:e-ord').querySelector('.tn1')!.textContent).toBe('확정주문');
  });
  it('[BH-_shell-080] 다른 화면의 행은 올린 작업본이 아니라 다시 읽은 것', async () => {
    const s = await openModel();
    act(() => s.control.remote((doc) => (doc.getMap('entities').get('e-ord') as { set(k: string, v: unknown): void }).set('name', '화면에만있는이름')));
    await waitFor(() => expect(treeText()).toContain('화면에만있는이름'));
    s.view.go('/system');
    await waitFor(() => expect(loc()).toBe('/system'));
    expect(treeText()).not.toContain('화면에만있는이름');
    await at('e:e-ord');
  });
});

describe('[02] 최근 연 엔터티(R-11)', () => {
  const rec = (areaId: string, name: string) => ({ area: areaId, areaName: areaId, system: 'ERP', id: `e-${areaId}`, name });
  it('[BH-_shell-080] 서버가 준 영역 목록에 없는 영역은 보이지 않고 저장에서도 지운다', async () => {
    const uid = meOf('tmod').id;
    noteRecent(uid, rec('gone', '사라진것'));
    noteRecent(uid, rec('a1', '남는것'));
    start('/');
    await waitFor(() => expect($('#tr-rec')!.textContent).toContain('남는것'));
    expect($('#tr-rec')!.textContent).not.toContain('사라진것');
    await waitFor(() => expect(listRecent(uid).map((r) => r.area)).toEqual(['a1']));
  });
  it('[BH-_shell-080] 목록을 읽지 못했으면 보이지 않되 지우지 않는다', async () => {
    const uid = meOf('tmod').id;
    noteRecent(uid, rec('a1', '남는것'));
    const s = start('/');
    // 홈(T-P4-107)도 모델러의 미준수 수를 영역 목록(areasList bad=true)으로 읽는다 — 홈과 트리 두 호출 모두 실패로
    const E500 = { status: 500, body: { code: 'INTERNAL', message: 'x' } };
    s.f.queue.areas = [E500, E500];
    await waitFor(() => expect(s.f.queue.areas).toHaveLength(0));
    expect($('#tr-rec')!.textContent).not.toContain('남는것');
    expect(listRecent(uid)).toHaveLength(1);
  });
});

describe('[03] 메뉴를 연 행이 바뀌면 닫힌다', () => {
  it('[BH-_shell-095] 행이 사라짐(다른 사람이 지움 · 찾기)', async () => {
    const s = await openModel();
    await menu('e:e-prod', 'rename');
    expect($('#tr-ctx')).toBeTruthy();
    act(() => s.control.remote((doc) => void doc.getMap('entities').delete('e-prod')));
    await waitFor(() => expect($('#tr-ctx')).toBeNull());
    await menu('e:e-cust', 'rename');
    fireEvent.change($('#tr-q')!, { target: { value: '없는말입니다' } });
    await waitFor(() => expect($('#tr-ctx')).toBeNull());
  });
  it('[BH-_shell-095] 그 영역의 버전 상태가 바뀜', async () => {
    const s = start('/', { areas: [{ ...A1 }, A2] });
    await menu('area:a1', 'open');
    expect($('#tr-ctx')).toBeTruthy();
    s.f.areas[0]!.version = { ...A1.version, state: 'review' };
    await act(() => s.view.queryClient.invalidateQueries());
    await waitFor(() => expect(find('area:a1')!.textContent).toContain('검토'));
    expect($('#tr-ctx')).toBeNull();
  });
});

describe('[04] 물리 보기의 다른 영역', () => {
  it('[BH-_shell-089] 다른 영역도 테이블 · 컬럼 · 관계 (FK) · 제약조건 · 인덱스로', async () => {
    // jsdom은 창이 좁아 트리가 접혀 시작한다 — 접힌 트리는 다른 영역을 읽지 않는다
    localStorage.setItem(`neodb-tree-min-${meOf('tmod').id}`, '0');
    await openModel('/model?area=a1&mode=P', { snaps: { 'a2/1': sampleSnapshot() } });
    await waitFor(() => expect($('#tr-obj')!.getAttribute('aria-label')).toContain('물리'));
    fireEvent.click((await at('area:a2')).querySelector('.ttw')!);
    await at('a2|pr:r-co');
    expect(row('a2|egrp').getAttribute('aria-label')).toBe('테이블 3');
    expect(row('a2|cgrp').getAttribute('aria-label')).toMatch(/^제약조건 · PK 3 · FK 1 · UK 0/);
    expect(row('a2|igrp').getAttribute('aria-label')).toBe('인덱스 1');
    fireEvent.click(row('a2|e:e-cust').querySelector('.ttw')!);
    expect(row('a2|a:a-cnm').textContent).toContain('CUST_NM');
  });
});

describe('[05] M:N 해소 · 되살리기 · 완전히 지우기', () => {
  const data = (o: Partial<TreeData> = {}): TreeData => ({
    area: 'a1', areaName: 'x', entities: [], rels: [], views: [{ id: 'all', name: '전체', count: 0 }], viewId: 'all', inView: new Set(), selected: null, editWhy: null, user: 'u', system: 'ERP', ...o,
  });
  const ids = (d: TreeData, r: Parameters<typeof menuOf>[1]) => menuOf(d, r).map((x) => [x.id, x.label, x.why ?? null]);
  const trash = { key: 'x:g1', kind: 'trash' as const, grp: 'g1', label: '엔터티 삭제', meta: '', lv: 2 };
  const mn = { key: 'r:r1', kind: 'rel' as const, rel: { from: 'a', to: 'b', id: 'r1', kind: 'mn' }, label: '', meta: '', lv: 2 };
  it('[BH-_shell-095] 메뉴 — 편집 역할이 없으면 숨김, 지금 못 하면 흐리게 + 이유', () => {
    expect(ids(data(), trash)).toEqual([['trashopen', '지운 항목 보기', null], ['trestore', '되살리기 (같은 id)', null], ['tpurge', '완전히 지우기…', null]]);
    expect(ids(data({ editWhy: '결재 중' }), trash).slice(1).map((x) => x[2])).toEqual(['결재 중', '결재 중']);
    expect(ids(data({ editWhy: 'hidden' }), trash).map((x) => x[0])).toEqual(['trashopen']);
    expect(ids(data(), mn)).toContainEqual(['mn', 'M:N 해소', null]);
    expect(ids(data({ editWhy: 'hidden' }), mn).map((x) => x[0])).not.toContain('mn');
  });
  it('[BH-_shell-095] 실행 — 권한은 실행하는 순간 다시 본다', () => {
    const calls: string[] = [];
    const dep = (ok: boolean) =>
      ({ items: { ...liveItems2(), relations: [{ id: 'r1', from: 'a', to: 'b', kind: 'mn' }] }, guard: () => ok, closeGrid: () => {}, toast: () => {}, relOp: (id: string, op: string) => calls.push(`${op}:${id}`), trashOp: (g: string, op: string) => calls.push(`${op}:${g}`) }) as unknown as TreeCmdDeps;
    const cmds: TreeCmd[] = [{ cmd: 'mn', area: 'a1', rid: 'r1' }, { cmd: 'trestore', area: 'a1', kind: 'trash', grp: 'g1' }, { cmd: 'tpurge', area: 'a1', kind: 'trash', grp: 'g1' }];
    cmds.forEach((c) => runTreeCmd(c, dep(false)));
    expect(calls).toEqual([]);
    cmds.forEach((c) => runTreeCmd(c, dep(true)));
    expect(calls).toEqual(['mn:r1', 'trestore:g1', 'tpurge:g1']);
  });
  const liveItems2 = () => ({ entities: [], relations: [], views: [], memos: [] });
  it('[BH-_shell-095] M:N 해소 → 관계 패널의 [교차 엔터티로 해소]로', async () => {
    const seed = sampleSnapshot();
    seed.relations[0] = { ...seed.relations[0]!, kind: 'mn', fk: [] };
    await openModel('/model?area=a1', { seed });
    fireEvent.click(await menu('r:r-co', 'mn'));
    await waitFor(() => expect(document.activeElement?.id).toBe('mn-go'));
  });
  it('[BH-_shell-095] 트리에서 되살리기 = 같은 id로 · 완전히 지우기 = 확인 창 먼저', async () => {
    const s = await openModel();
    const del = async () => {
      fireEvent.click(await menu('e:e-prod', 'delete'));
      fireEvent.click(within(await waitFor(() => screen.getByRole('dialog'))).getByRole('button', { name: '삭제' }));
      await waitFor(() => expect(s.items().entities.map((e) => e.id)).not.toContain('e-prod'));
      await at('xgrp');
      if (!$('#tr-obj .k-trash')) fireEvent.click(row('xgrp'));
      fireEvent.contextMenu($('#tr-obj .k-trash')!);
    };
    await del();
    fireEvent.click($('#tr-ctx [data-cmd="trestore"]')!);
    await waitFor(() => expect(s.items().entities.map((e) => e.id)).toContain('e-prod'));
    await del();
    fireEvent.click($('#tr-ctx [data-cmd="tpurge"]')!);
    await waitFor(() => expect(screen.getByRole('dialog', { name: /완전히 지우기/ })).toBeTruthy());
  });
});

describe('[06][08] 전체 ERD 링크 · 사용자 전환', () => {
  it('[BH-_shell-107] [시스템 전체 ERD]는 지금 시스템의 볼 수 있는 영역으로(접힌 레일도)', async () => {
    start('/');
    await at('e:e-cust');
    expect(screen.getAllByRole('link', { name: '시스템 전체 ERD', hidden: true }).map((x) => x.getAttribute('href'))).toEqual(['/model?sys=1&area=a1', '/model?sys=1&area=a1']);
  });
  it('[BH-_shell-081][BH-_shell-084] 사용자가 바뀌면 찾기 · 거르기를 비운다', async () => {
    const s = start('/');
    await at('e:e-cust');
    fireEvent.click(screen.getByRole('button', { name: '거르기' }));
    fireEvent.click($('[data-tf="bad"]')!);
    fireEvent.change($('#tr-q')!, { target: { value: '고객' } });
    expect($('#tr-fbar')).toBeTruthy();
    s.f.me = meOf('tadm');
    await act(() => s.view.queryClient.invalidateQueries());
    await waitFor(() => expect($<HTMLInputElement>('#tr-q')!.value).toBe(''));
    expect($('#tr-fbar')).toBeNull();
  });
});

describe('[10] 건수 = 보이는 행', () => {
  const e = (id: string, name: string, o: Partial<EntitySnap> = {}): EntitySnap => ({ id, name, phys: id, desc: '', ref: null, imp: null, attrs: [], ...o });
  const d: TreeData = {
    area: 'a1', areaName: '인사', entities: [e('e1', '사원'), e('e2', '참조사원', { ref: { area: 'x', id: 'q', ver: 1 } as never })],
    rels: [{ from: 'e1', to: 'e2', id: 'r1', name: '소속된다' }, { from: 'e1', to: 'e1', id: 'r2', name: '상위' }],
    views: [{ id: 'all', name: '전체', count: 2 }], viewId: 'all', inView: new Set(), selected: null, editWhy: null, user: 'u', system: 'ERP',
  };
  it('[BH-_shell-082] 거르기로 숨은 관계는 세지 않고, 끝 엔터티 이름으로 보인 관계는 센다', () => {
    const flt = { ...NO_FLT, noref: true };
    expect(treeRows(d, new Set(), { q: '소속', flt })).toEqual([]);
    expect(findCount([{ area: A1, data: d }], '소속', flt)).toBe(0);
    // ‘사원’ — 엔터티 사원 + 사원의 관계 둘
    expect(findCount([{ area: A1, data: d }], '사원', NO_FLT)).toBe(3);
  });
  it('[BH-_shell-089] 형제 수 · 차례는 그대로', () => {
    const t = buildTree([{ area: A1, data: d }, { area: A2, data: null }], { cur: 'a1', q: '', flt: NO_FLT, isOpen: (_a, _n, def) => def });
    expect(t.map((n) => [n.id, n.pos, n.size])).toEqual([['area:a1', 1, 2], ['vgrp', 1, 5], ['egrp', 2, 5], ['e:e1', 1, 1], ['fgrp', 3, 5], ['rgrp', 4, 5], ['sgrp', 5, 5], ['area:a2', 2, 2]]);
  });
});

describe('[07] 잠금 · 저장 거절 뒤', () => {
  it('[BH-_shell-096] 이름을 바꾸는 사이 잠기면 쓰지 않고 트리는 원래 이름 · 메뉴는 흐리게 + 이유', async () => {
    const s = await openModel();
    fireEvent.click(await menu('e:e-prod', 'rename'));
    const inp = await waitFor(() => (expect($('#n-e-prod input')).toBeTruthy(), $<HTMLInputElement>('#n-e-prod input')!));
    act(() => s.control.lock('review'));
    if (inp.isConnected) {
      fireEvent.change(inp, { target: { value: '바뀐상품' } });
      fireEvent.keyDown(inp, { key: 'Enter' });
    }
    await waitFor(() => expect($('#n-e-prod input')).toBeNull());
    expect(s.items().entities.find((x) => x.id === 'e-prod')!.name).toBe('상품');
    expect(row('e:e-prod').querySelector('.tn1')!.textContent).toBe('상품');
    const it0 = await menu('e:e-prod', 'rename');
    expect(it0.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(it0);
    expect(toasts().at(-1)).toBe(it0.getAttribute('title'));
  });
  it('[BH-_shell-096] 저장이 거절된 삭제는 화면을 떠나면 서버 것으로 되돌아온다', async () => {
    const s = await openModel();
    s.control.failNextSave();
    fireEvent.click(await menu('e:e-prod', 'delete'));
    fireEvent.click(within(await waitFor(() => screen.getByRole('dialog'))).getByRole('button', { name: '삭제' }));
    await waitFor(() => expect(find('e:e-prod')).toBeNull());
    expect(s.control.session!.getState().save.kind).toBe('err');
    act(() => publishTree(null));
    cleanup();
    restores.forEach((r) => r());
    start('/');
    await at('e:e-prod');
  });
});
