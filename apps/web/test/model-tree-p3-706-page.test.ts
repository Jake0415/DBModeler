// @vitest-environment jsdom
// T-P3-706 — 공용 모델 트리를 실제 셸(홈 화면)에서: 거르기 · 보는 법 · 찾기 · 키보드 · 메뉴 이동 · 열지 않은 영역 읽기. 기대 근거: 목업 app.js drawTree 3018 ~ 3548.
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderApp, type Responder } from './render';
import { area, fakeCatalog, sys } from './catalogServer';
import { meOf } from './fixtures';
import { installFlowFakes, sampleSnapshot, useMemoryPort } from './modelFixtures';
import { publishTree } from '../src/shell/treeCmdBus';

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
const SNAP = '/api/v1/areas/a2/versions/1/snapshot';

function home(o: { who?: string; snap?: { status: number; body?: unknown } } = {}) {
  restores.push(useMemoryPort({ seed: sampleSnapshot() }).restore);
  const f = fakeCatalog(meOf(o.who ?? 'tmod'), [ERP], [A1, A2]);
  const responder: Responder = (url, init) => (new URL(url, 'http://x').pathname === SNAP ? (o.snap ?? { status: 200, body: { body: { ...sampleSnapshot(), views: [] } } }) : f.responder(url, init));
  return renderApp('/', responder);
}
const row = (k: string) => $(`#tr-obj [data-k="${k}"]`)!;
const at = async (k: string) => (await waitFor(() => expect(row(k), k).toBeTruthy()), row(k));
const key = (k: string, o: object = {}) => fireEvent.keyDown(document.activeElement!, { key: k, ...o });
const focused = () => (document.activeElement as HTMLElement).dataset.k;
const loc = () => screen.getByTestId('location').textContent;
const toasts = () => [...document.querySelectorAll('#toasts .toast .tx')].map((t) => t.textContent);
const entKeys = () => [...document.querySelectorAll<HTMLElement>('#tr-obj .k-entity')].map((x) => x.dataset.k);
const btn = (name: string) => screen.getByRole('button', { name });

describe('거르기 · 보는 법 · 찾기', () => {
  it('[BH-_shell-084][BH-_shell-085][BH-_shell-086] 거르기는 고르는 동안 열린 채 · 조건 줄 · [지우기] · 행 간격은 사용자마다 저장', async () => {
    home();
    await at('e:e-cust');
    fireEvent.click(btn('거르기'));
    fireEvent.click($('[data-tf="noref"]')!);
    fireEvent.click($('[data-tc="M"]')!);
    expect($('#tr-fbar')!.textContent).toContain('참조 숨김 · 기준 정보만');
    expect($('[data-tc="M"]')!.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click($('[data-tden="comfy"]')!);
    expect($('nav.mtree')!.className).toContain('tden-comfy');
    expect(JSON.parse(localStorage.getItem('neodb-tree3-' + meOf('tmod').id)!).den).toBe('comfy');
    fireEvent.click($('#tr-fclr')!);
    expect($('#tr-fbar')).toBeNull();
    expect(document.activeElement).toBe($('#tr-q'));
    expect(entKeys()).toEqual(['e:e-cust', 'e:e-ord', 'e:e-prod']);
  });
  it('[BH-_shell-088] 트리 보는 법 — 아이콘 뜻 12줄 + 준수 상태', async () => {
    home();
    await at('e:e-cust');
    fireEvent.click(btn('트리 보는 법'));
    const m = await waitFor(() => $('.thelp')!);
    expect(m.querySelectorAll('.thelp-r')).toHaveLength(12);
    expect(m.textContent).toContain('미준수 있음(숫자 = 개수)');
  });
  it('[BH-_shell-081][BH-_shell-082] 찾기 — 건수 알림 · 강조 · 없으면 ‘맞는 객체가 없습니다’ · ↓는 첫 행 · Esc는 지움', async () => {
    home();
    await at('e:e-cust');
    const q = $<HTMLInputElement>('#tr-q')!;
    fireEvent.change(q, { target: { value: '고객명' } });
    await waitFor(() => expect($('#tr-live')!.textContent).toMatch(/^\d+건 찾음$/));
    expect(row('a:a-cnm').querySelector('mark')!.textContent).toBe('고객명');
    q.focus();
    key('ArrowDown');
    expect(focused()).toBe('area:a1');
    fireEvent.change(q, { target: { value: '없는말입니다' } });
    await waitFor(() => expect($('#tr-live')!.textContent).toBe('맞는 객체가 없습니다'));
    q.focus();
    key('Escape');
    expect(q.value).toBe('');
    expect(row('e:e-cust')).toBeTruthy();
  });
});

describe('키보드 · 메뉴', () => {
  it('[BH-_shell-093][BH-_shell-094] ↓ ↑ Home End → ← * · 글자 키 · F2/Delete 안내', async () => {
    home();
    const first = await at('area:a1');
    await at('e:e-cust');
    first.focus();
    key('ArrowDown');
    expect(focused()).toBe('vgrp');
    key('ArrowUp');
    expect(focused()).toBe('area:a1');
    key('End');
    expect(focused()).toBe('area:a2');
    key('Home');
    expect(focused()).toBe('area:a1');
    key('고');
    expect(focused()).toBe('e:e-cust');
    key('ArrowRight');
    expect(row('e:e-cust').getAttribute('aria-expanded')).toBe('true');
    key('ArrowRight');
    expect(focused()).toBe('a:a-cno');
    key('ArrowLeft');
    expect(focused()).toBe('e:e-cust');
    key('ArrowLeft');
    expect(row('e:e-cust').getAttribute('aria-expanded')).toBe('false');
    key('*');
    expect(row('a:a-ono')).toBeTruthy();
    key('ArrowLeft');
    key('ArrowLeft');
    expect(focused()).toBe('egrp');
    key('F2');
    expect(toasts().at(-1)).toBe('이 항목은 이름을 바꿀 수 없습니다');
    key('Delete');
    expect(toasts().at(-1)).toBe('이 항목은 트리에서 지울 수 없습니다');
  });
  it('[BH-_shell-094][BH-_shell-095] Shift+F10 메뉴 — ↑ ↓ Home End 글자 키로 옮기고 Esc는 닫고 행으로 초점 · 잠긴 항목은 이유', async () => {
    home();
    (await at('area:a1')).focus();
    key('F10', { shiftKey: true });
    const cmd = () => (document.activeElement as HTMLElement).dataset.cmd;
    expect(cmd()).toBe('open');
    key('ArrowDown');
    expect(cmd()).toBe('std');
    key('End');
    expect(cmd()).toBe('collapse');
    key('Home');
    key('ArrowUp');
    expect(cmd()).toBe('collapse');
    key('산');
    expect(cmd()).toBe('outputs');
    fireEvent.click($('#tr-ctx [data-cmd="areamove"]')!);
    expect(toasts().at(-1)).toBe('Admin만 할 수 있습니다');
    expect($('#tr-ctx')).toBeTruthy();
    key('Escape');
    expect($('#tr-ctx')).toBeNull();
    expect(focused()).toBe('area:a1');
    fireEvent.click(row('area:a1').querySelector('.tmore')!);
    expect($('#tr-ctx')).toBeTruthy();
    fireEvent.mouseDown(document.body);
    expect($('#tr-ctx')).toBeNull();
  });
  it.each([
    ['area:a1', 'std', '/standardize?area=a1&f=todo'],
    ['area:a1', 'outputs', '/outputs?area=a1'],
    ['area:a1', 'hist', '/approvals'],
    ['e:e-ord', 'ddl', '/ddl?area=a1&focus=e-ord'],
  ])('[BH-_shell-095] 메뉴 이동 — %s %s → %s', async (k, cmd, to) => {
    home();
    fireEvent.contextMenu(await at(k));
    fireEvent.click($(`#tr-ctx [data-cmd="${cmd}"]`)!);
    await waitFor(() => expect(loc()).toBe(to));
  });
  it('[BH-_shell-095] 사용처 — 모델 화면이 아니면 부모 · 자식을 토스트로', async () => {
    home();
    fireEvent.contextMenu(await at('e:e-ord'));
    fireEvent.click($('#tr-ctx [data-cmd="used"]')!);
    expect(toasts().at(-1)).toBe('‘주문’ — 부모 1: 고객 · 자식 0: 없음');
  });
  it('[BH-_shell-091][BH-_shell-092] 홈에서 한 번 누르면 고르기 + 안내는 이 탭에서 한 번, 두 번 누르면 모델 화면', async () => {
    home();
    fireEvent.click(await at('e:e-cust'));
    fireEvent.click(row('e:e-ord'));
    expect(loc()).toBe('/');
    expect(toasts().filter((t) => t === '두 번 누르거나 Enter를 누르면 모델 화면에서 엽니다')).toHaveLength(1);
    expect(row('e:e-ord').getAttribute('aria-selected')).toBe('true');
    fireEvent.doubleClick(row('e:e-ord'));
    await waitFor(() => expect(loc()).toContain('/model?area=a1'));
  });
  it('[BH-_shell-103] 엔터티 끌기 — 어느 영역의 어떤 엔터티인지 건넨다', async () => {
    home();
    const got: Record<string, string> = {};
    const dataTransfer = { setData: (t: string, v: string) => void (got[t] = v), effectAllowed: '' };
    fireEvent.dragStart(await at('e:e-cust'), { dataTransfer });
    expect(JSON.parse(got['application/x-neodb-ent']!)).toEqual({ area: 'a1', id: 'e-cust' });
    expect(got['text/plain']).toBe('고객');
  });
});

describe('열지 않은 영역', () => {
  it('[BH-_shell-089] 결재 중 영역을 펼치면 사본을 읽어 보인다 · 모두 펼치기는 읽은 뒤 이어서', async () => {
    home();
    await at('area:a2');
    fireEvent.contextMenu(row('area:a2'));
    fireEvent.click($('#tr-ctx [data-cmd="expand"]')!);
    await at('a2|e:e-cust');
    await at('a2|r:r-co');
    expect(row('area:a2').textContent).toContain('검토');
    // 읽은 뒤 접기
    fireEvent.contextMenu(row('area:a2'));
    fireEvent.click($('#tr-ctx [data-cmd="collapse"]')!);
    expect(row('a2|r:r-co')).toBeNull();
  });
  it('[BH-_shell-089] 읽지 못하면 그 자리에 ‘모델을 불러오지 못했습니다’', async () => {
    home({ snap: { status: 500, body: { code: 'INTERNAL', message: 'x' } } });
    fireEvent.click((await at('area:a2')).querySelector('.ttw')!);
    await waitFor(() => expect($('#tr-obj')!.textContent).toContain('모델을 불러오지 못했습니다'));
  });
  it('[BH-_shell-080] 볼 수 없는 사본(404 — 검토 중 §13.2)은 빈 영역', async () => {
    home({ snap: { status: 404, body: { code: 'NOT_FOUND', message: 'x' } } });
    fireEvent.click((await at('area:a2')).querySelector('.ttw')!);
    await at('a2|egrp');
    expect(entKeys().filter((k) => k!.startsWith('a2|'))).toEqual([]);
  });
});
