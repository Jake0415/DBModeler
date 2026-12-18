// @vitest-environment jsdom
// T-P3-042 화면 — 최근 연 엔터티(F-1138) · 참조 갱신 단추 · 트리 메뉴(BH-model-249 · 407) · 마이페이지 ‘내 신청’(BH-_shell-041).
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { liveItems, type Snapshot } from '@neodb/model-doc';
import { renderApp, type Responder } from './render';
import { area, fakeCatalog, sys } from './catalogServer';
import { meOf } from './fixtures';
import { fakeIam } from './iamServer';
import { installFlowFakes, sampleSnapshot, useMemoryPort } from './modelFixtures';
import { noteRecent } from '../src/shell/recentEnts';
import { publishTree } from '../src/shell/treeCmdBus';

beforeAll(() => {
  installFlowFakes();
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
});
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
const toasts = () => [...document.querySelectorAll('#toasts .toast .tx')].map((t) => t.textContent);
const ERP = sys({ code: 'ERP', name: '통합ERP' });
const A1 = area({ id: 'a1', name: '인사관리', systemCode: 'ERP', version: { ver: 3, state: 'edit', baseVer: 2, rev: 1, work: null } });
const SRC = area({ id: 'src', name: '공통', systemCode: 'ERP', version: { ver: 3, state: 'edit', baseVer: 2, rev: 1, work: null } });

async function openModel(path: string, seed: Snapshot, extra: Responder = () => ({ status: 404 })) {
  const mp = useMemoryPort({ seed });
  restores.push(mp.restore);
  const cat = fakeCatalog(meOf('tmod'), [ERP], [A1, SRC]).responder;
  const view = renderApp(path, async (u, i) => (u.includes('/areas/src/versions') ? extra(u, i) : cat(u, i)));
  await waitFor(() => expect($('#world')).toBeTruthy());
  return { items: () => liveItems(mp.control.session!.doc), router: view.router };
}
const viewSeed = (): Snapshot => {
  const s = sampleSnapshot();
  s.views.push({ id: 'v9', name: '주문만', imp: null, pos: [{ entity: 'e-ord', x: 0, y: 0 }] });
  return s;
};
const viewNow = () => ($('#viewsel') as HTMLSelectElement).value;

describe('최근 연 엔터티 — 지금 보기에 없는 것', () => {
  it('[F-1138][BH-model-137] 한 번 눌러 전체 보기로 바꾸고 그 엔터티를 연다(‘지금 보기에 없습니다’ 안내 없음)', async () => {
    noteRecent(meOf('tmod').id, { area: 'a1', areaName: '인사관리', system: 'ERP', id: 'e-cust', name: '고객' });
    await openModel('/model?area=a1&view=v9', viewSeed());
    await waitFor(() => expect(viewNow()).toBe('v9'));
    fireEvent.click(within($('#tr-rec')!).getByRole('link', { name: /고객/ }));
    await waitFor(() => expect(viewNow()).toBe('all'));
    expect($('#sel-info')!.textContent).toBe('선택: 고객');
    expect(toasts().some((t) => t?.includes('지금 보기'))).toBe(false);
  });
  it('[BH-model-388] 일반 트리 더블클릭 · ‘맞춤’은 지금 보기와 속성 선택을 그대로 두고 안내한다(목업 model.html 2924)', async () => {
    await openModel('/model?area=a1&view=v9', viewSeed());
    await waitFor(() => expect(viewNow()).toBe('v9'));
    const row = (k: string) => $(`#tr-obj [data-k="${k}"]`)!;
    // 펼침 삼각형은 화면 낭독기에 숨긴다(목업 app.js 3256 — 펼침 상태는 행의 aria-expanded)
    await waitFor(() => expect(row('e:e-cust')?.getAttribute('aria-expanded')).toBe('false'));
    fireEvent.click(row('e:e-cust').querySelector('button.ttw[aria-label="속성 펼치기"]')!);
    expect(row('e:e-cust').getAttribute('aria-expanded')).toBe('true');
    fireEvent.doubleClick(row('a:a-cnm'));
    await waitFor(() => expect(toasts().at(-1)).toMatch(/^‘고객’은 지금 보기\(주문만\)에 없습니다/));
    expect(viewNow()).toBe('v9');
    expect($('#sel-info')!.textContent).toBe('선택: 고객');
    await waitFor(() => expect($('.rpanel tr[data-a="a-cnm"]')?.className).toBe('hl'));
    fireEvent.contextMenu(row('e:e-cust'));
    fireEvent.click(await waitFor(() => $('#tr-ctx [data-cmd="fit"]')!));
    expect(viewNow()).toBe('v9');
  });
  it('[BH-model-244] 우측 패널 ‘미준수 엔터티’ — 지금 보기에 없으면 전체 보기로 바꿔 그 엔터티로 이동한다(목업 model.html 1244)', async () => {
    const s = viewSeed();
    s.entities[0]!.attrs[1]!.s = 'unreg';
    await openModel('/model?area=a1&view=v9', s);
    await waitFor(() => expect(viewNow()).toBe('v9'));
    if (!$('[data-goto="e-cust"]')) fireEvent.click($('#rp-tab')!);
    fireEvent.click(await screen.findByRole('button', { name: /^고객\s*1$/ }));
    await waitFor(() => expect(viewNow()).toBe('all'));
    expect($('#sel-info')!.textContent).toBe('선택: 고객');
    expect(toasts().some((t) => t?.includes('지금 보기'))).toBe(false);
  });
  it('[F-1138][BH-model-009] 다른 화면에서 ?focus=로 와도 기억한 보기에 없으면 전체 보기로 바꿔 연다', async () => {
    await openModel('/model?area=a1&view=v9&focus=e-cust', viewSeed());
    await waitFor(() => expect($('#sel-info')!.textContent).toBe('선택: 고객'));
    await waitFor(() => expect(viewNow()).toBe('all'));
  });
  it('[F-1173][BH-model-009] 같은 영역에서 두 번째 ?focus=로 와도 그 엔터티를 연다(첫 이동만 받던 결함 05)', async () => {
    const o = await openModel('/model?area=a1&focus=e-cust', sampleSnapshot());
    await waitFor(() => expect($('#sel-info')!.textContent).toBe('선택: 고객'));
    await o.router.navigate('/model?area=a1&focus=e-ord');
    await waitFor(() => expect($('#sel-info')!.textContent).toBe('선택: 주문'));
  });
  it('[F-1173][BH-model-009] focus 없는 주소를 거쳐 다른 엔터티를 고른 뒤 뒤로 가기로 같은 ?focus=에 돌아와도 그 엔터티를 연다(TP6G6B3-01)', async () => {
    const o = await openModel('/model?area=a1&focus=e-cust', sampleSnapshot());
    await waitFor(() => expect($('#sel-info')!.textContent).toBe('선택: 고객'));
    await o.router.navigate('/model?area=a1');
    fireEvent.click($('#n-e-ord')!);
    await waitFor(() => expect($('#sel-info')!.textContent).toBe('선택: 주문'));
    await o.router.navigate(-1);
    await waitFor(() => expect(o.router.state.location.search).toBe('?area=a1&focus=e-cust'));
    await waitFor(() => expect($('#sel-info')!.textContent).toBe('선택: 고객'));
  });
});

describe('참조 갱신 — 화면', () => {
  const seed = (): Snapshot => {
    const s = sampleSnapshot();
    s.entities[0] = { ...s.entities[0]!, ref: { area: 'src', id: 'e-src', ver: 1 } };
    return s;
  };
  const server: Responder = (u) => {
    if (/\/versions\/2\/snapshot/.test(u)) return { status: 200, body: { kind: 'confirmed', docId: null, meta: { areaId: 'src', ver: 2 }, body: { entities: [{ id: 'e-src', name: '고객', phys: 'CUST', desc: '', attrs: [{ id: 'x', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10, scale: null, pk: true, nn: true, dom: null, desc: '' }] }] } } };
    return { status: 200, body: { items: [], latestConfirmed: 2 } };
  };
  it('[BH-model-249] 패널 [원본 v2로 갱신] → 참조가 새 판 · 단추가 사라지고 [실행 취소] 없는 토스트', async () => {
    const o = await openModel('/model?area=a1&focus=e-cust', seed(), server);
    fireEvent.click(await screen.findByRole('button', { name: '원본 v2로 갱신' }));
    await waitFor(() => expect(o.items().entities.find((e) => e.id === 'e-cust')!.ref!.ver).toBe(2));
    await waitFor(() => expect(toasts().at(-1)).toMatch(/^‘고객’ 참조를 v1 → v2 확정본으로 갱신했습니다/));
    expect(within([...document.querySelectorAll<HTMLElement>('#toasts .toast')].at(-1)!).queryByRole('button', { name: '실행 취소' })).toBeNull();
    expect(screen.queryByRole('button', { name: '원본 v2로 갱신' })).toBeNull();
  });
  it('[F-1173][BH-model-249] 사본을 읽는 동안 원본 새 판(v3)이 확정되면 — v2로 갱신한 뒤 바로 [원본 v3로 갱신]을 보인다(앞 판에 머문 줄 모르던 결함 04)', async () => {
    let latest = 2;
    const racing: Responder = (u, i) => {
      if (/\/versions\/2\/snapshot/.test(u)) latest = 3; // 읽는 사이 v3 확정
      return /\/versions\/2\/snapshot/.test(u) ? server(u, i) : { status: 200, body: { items: [], latestConfirmed: latest } };
    };
    const o = await openModel('/model?area=a1&focus=e-cust', seed(), racing);
    fireEvent.click(await screen.findByRole('button', { name: '원본 v2로 갱신' }));
    await waitFor(() => expect(o.items().entities.find((e) => e.id === 'e-cust')!.ref!.ver).toBe(2));
    await waitFor(() => expect(screen.queryByRole('button', { name: '원본 v3로 갱신' })).not.toBeNull());
  });
  it('[BH-model-407] 트리 메뉴 ‘갱신 · 원본 v2 확정본으로’ = 같은 갱신', async () => {
    const o = await openModel('/model?area=a1', seed(), server);
    // 참조 엔터티는 ‘다른 영역에서 참조’ 묶음 안 — 처음엔 접힘(목업 app.js 3113)
    await waitFor(() => expect($('#tr-obj [data-k="fgrp"]')?.getAttribute('aria-expanded')).toBe('false'));
    expect($('#tr-obj [data-k="e:e-cust"]')).toBeNull();
    fireEvent.click($('#tr-obj [data-k="fgrp"] .ttw')!);
    const row = $('#tr-obj [data-k="e:e-cust"]')!;
    expect(row).toBeTruthy();
    await waitFor(() => {
      fireEvent.contextMenu(row);
      expect($('#tr-ctx [data-cmd="refresh"]')!.textContent).toContain('갱신 · 원본 v2 확정본으로');
    });
    fireEvent.click($('#tr-ctx [data-cmd="refresh"]')!);
    await waitFor(() => expect(o.items().entities.find((e) => e.id === 'e-cust')!.ref!.ver).toBe(2));
  });
});

describe('마이페이지 · 내 신청', () => {
  const doc = (n: number, step: string, type = 'dict') => ({ id: `REQ-2026-000${n}`, type, step, title: `신청 ${n}`, req: 'tmodin', reqName: '시험 모델러', line: { steps: ['da', 'final'], kind: 'dict' }, area: null, createdAt: `2026-12-0${n}T01:00:00Z`, doneAt: null, rev: 1, myTurn: false, n: 1 });
  function open(items: unknown[] | null) {
    const f = fakeIam(meOf('tmodin'), []);
    renderApp('/mypage#mine', (u, i) => (u.includes('/api/v1/approvals?') && u.includes('box=mine') ? (items ? { status: 200, body: { items, nextCursor: null } } : { status: 500, body: { code: 'x', message: '서버 오류' } }) : f.responder(u, i)));
  }
  it('[BH-_shell-041][SC-51] #mine = ‘내 신청’ 탭 — 수 요약 · 최근 5건 · 열기 · 결재함에서 모두 보기', async () => {
    open([doc(1, 'done'), doc(2, 'da', 'model'), doc(3, 'rejected'), doc(4, 'withdrawn'), doc(5, 'final'), doc(6, 'biz')]);
    expect((await screen.findByRole('tab', { name: '내 신청' })).getAttribute('aria-selected')).toBe('true');
    await waitFor(() => expect($('#mine-sum')!.textContent).toBe('내 신청 6건 · 진행 중 3 · 보완 필요 2 · 완료 1 · 최근 신청 순'));
    const rows = [...document.querySelectorAll('#mine-body tr')];
    expect(rows.map((r) => r.querySelector('td')!.textContent)).toEqual([6, 5, 4, 3, 2].map((n) => `REQ-2026-000${n}`));
    expect(rows[4]!.textContent).toContain('모델 확정');
    expect(rows[0]!.querySelector('.mstep')).toBeTruthy();
    expect(within(rows[0] as HTMLElement).getByRole('link', { name: /열기/ }).getAttribute('href')).toBe('/approvals?box=mine&doc=REQ-2026-0006');
    expect($('#mine-more')!.textContent).toBe('최근 5건만 보여 줍니다 — 나머지 1건은 결재함에서');
    expect(screen.getByRole('link', { name: '결재함 › 내 신청에서 모두 보기' }).getAttribute('href')).toBe('/approvals?box=mine');
  });
  it('[BH-_shell-041] 신청이 없으면 빈 줄 · 나머지 안내 없음', async () => {
    open([]);
    await waitFor(() => expect($('#mine-body')!.textContent).toBe('신청한 문서가 없습니다'));
    expect($('#mine-more')!.textContent).toBe('');
  });
  it('[BH-_shell-041] 목록을 읽지 못하면 ‘없음’이라 하지 않고 이유를 보인다', async () => {
    open(null);
    expect((await screen.findByRole('alert')).textContent).toContain('불러오지 못했습니다');
    expect($('#mine-body')?.textContent ?? '').not.toContain('신청한 문서가 없습니다');
  });
});
