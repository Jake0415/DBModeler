// @vitest-environment jsdom
// T-P3-803 개인정보 보호조치 화면 — 모델(속성 표 · 상세 · 보안 탭 · 표 보기 · ERD · 타입 칸) · 산출물 미리보기 · 사전 도메인 폼. 가짜 catalog + 메모리 포트.
import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { liveItems, type Snapshot } from '@neodb/model-doc';
import { renderApp, type Responder } from './render';
import { area, fakeCatalog, sys } from './catalogServer';
import { meOf } from './fixtures';
import { installFlowFakes, sampleSnapshot, useMemoryPort } from './modelFixtures';
import { MODEL_OK, fakeOutputs, installFetch } from './outputsServer';
import { bridgeState, publishTree, sendTree } from '../src/shell/treeCmdBus';
import { fakeRequest } from './dictRequestServer';
import { renderPanel } from './panelHarness';
import { rulesCheckPort } from '../src/pages/dictionary/request/check';
import { EMPTY_BASKET, readBasket, writeBasket } from '../src/pages/dictionary/request/basket';
import { act } from 'react';

beforeAll(() => installFlowFakes());
let restores: Array<() => void> = [];
beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  restores.forEach((r) => r());
  restores = [];
  publishTree(null);
});

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const $$ = (s: string) => [...document.querySelectorAll<HTMLElement>(s)];
const toasts = () => $$('#toasts .toast').map((t) => t.textContent ?? '').join(' | ');

/** 도메인: 주민C13(D-1) = 고유식별 · 암호화 없음, 명V100(D-2) = 지정 없음 */
const SECURITY = { personal: true, encrypted: false, encryptMethod: null, protectLevel: null, privacyKind: 'unique', privacyBasis: null };
const withDict = (next: Responder, fail: { on: boolean; detail?: boolean; gone?: boolean } = { on: false }): Responder => {
  let ctx = 0;
  return (url, init) => {
    // gone = 후보(검사 문맥)를 읽은 뒤 도메인이 지워짐 — 첫 문맥에는 있고 상세는 404, 다시 읽은 문맥에는 없다
    if (fail.gone && new URL(url, 'http://x').pathname === '/api/v1/dictionary/domain/D-1') return { status: 404, body: { code: 'NOT_FOUND', message: 'x. y. z' } };
    if (fail.gone && new URL(url, 'http://x').pathname === '/api/v1/dictionary/check-context' && new URL(url, 'http://x').searchParams.has('system') && ctx++) return { status: 200, body: { dict: [], open: [], classes: [], groups: [], types: [] } };
    return dictOf(next, fail)(url, init);
  };
};
const dictOf = (next: Responder, fail: { on: boolean; detail?: boolean }): Responder => (url, init) => {
  const p = new URL(url, 'http://x').pathname;
  if (p === '/api/v1/dictionary/domain/D-1' && fail.detail) return { status: 500, body: { code: 'SERVER_INTERNAL', message: 'x. y. z' } };
  if (p === '/api/v1/dictionary/check-context' && fail.on) return { status: 500, body: { code: 'SERVER_INTERNAL', message: 'x. y. z' } };
  if (p === '/api/v1/dictionary/check-context')
    return { status: 200, body: { dict: [{ id: 'D-1', kind: 'domain', name: '주민C13', abbr: '', ver: 1, status: 'active', privacyKind: 'unique', enc: 'none' }], open: [], classes: [], groups: [], types: [], sysName: {}, policy: {} } };
  if (p === '/api/v1/dictionary/search') return { status: 200, body: { items: [{ id: 'D-1', kind: 'domain', name: '주민C13', abbr: '', description: '', domainName: null, src: 'org', status: 'active', ver: 1 }, { id: 'D-2', kind: 'domain', name: '명V100', abbr: '', description: '', domainName: null, src: 'org', status: 'active', ver: 1 }], mode: 'all', nextCursor: null, total: 2, totalCapped: false } };
  if (p === '/api/v1/dictionary/domain/D-1') return { status: 200, body: { id: 'D-1', kind: 'domain', name: '주민C13', scope: 'common', targetSystem: null, domain: { dataType: 'CHAR', length: 13, scale: null, security: SECURITY } } };
  if (p === '/api/v1/dictionary/domain/D-2') return { status: 200, body: { id: 'D-2', kind: 'domain', name: '명V100', scope: 'common', targetSystem: null, domain: { dataType: 'VARCHAR', length: 100, scale: null, security: { ...SECURITY, personal: false, privacyKind: 'none' } } } };
  return next(url, init);
};
/** 고객 = 고객번호(PK) · 주민번호(a-cnm, 주민C13) · 누적금액 */
function seed(): Snapshot {
  const s = sampleSnapshot();
  Object.assign(s.entities[0]!.attrs[1]!, { name: '주민번호', phys: 'RRN', dom: '주민C13' });
  return s;
}
async function openModel(who = 'tmod', path = '/model?area=a1&focus=e-cust', fail?: { on: boolean; detail?: boolean; gone?: boolean }) {
  const mp = useMemoryPort({ seed: seed() });
  restores.push(mp.restore);
  const f = fakeCatalog(meOf(who), [sys({ code: 'ERP', name: '통합ERP' })], [area({ id: 'a1', name: '인사관리', systemCode: 'ERP', version: { ver: 3, state: 'edit', baseVer: 2, rev: 1, work: null } })]);
  renderApp(path, withDict(f.responder, fail));
  await waitFor(() => expect($('#world .react-flow__node')).toBeTruthy());
  const doc = () => mp.control.session!.doc;
  return { attr: (id: string) => liveItems(doc()).entities[0]!.attrs.find((a) => a.id === id)!, doc };
}
const openSec = () => fireEvent.click(screen.getByRole('tab', { name: '보안' }));
const secRow = (name: string) => $$('#rpp-sec tbody tr').find((r) => r.textContent?.includes(name))!;
const cells = (name: string) => [...secRow(name).querySelectorAll('td')].map((d) => d.textContent?.trim());

describe('모델 — 보안 탭(목업 secRows 1219 ~ 1223)', () => {
  it('[BH-model-295][LG-R10] 속성별 개인정보 · 암호화 · 출처 + 개수 안내', async () => {
    await openModel();
    openSec();
    await waitFor(() => expect(cells('주민번호').slice(1, 3)).toEqual(['고유식별정보', '없음']));
    expect(cells('주민번호')[3]).toContain('도메인 상속');
    expect(cells('누적금액').slice(1, 3)).toEqual(['—', '없음']);
    expect($('#rpp-sec')!.textContent).toContain('개인정보 1개 · 암호화 0개 — 산출물 ‘개인정보 컬럼 목록’에 포함됩니다.');
  });
  it('[BH-model-296][LG-R10] [변경] — 사유 없이는 저장 안 함, 사유를 적으면 직접 지정 · [도메인으로 되돌리기]로 칸을 지움', async () => {
    const m = await openModel();
    openSec();
    await waitFor(() => expect(cells('주민번호')[1]).toBe('고유식별정보'));
    fireEvent.click(within(secRow('주민번호')).getByRole('button', { name: '주민번호 보안 속성 변경' }));
    const form = screen.getByRole('group', { name: '주민번호 보안 속성 직접 지정' });
    const enc = within(form).getByLabelText('암호화');
    expect(document.activeElement).toBe(within(form).getByLabelText('개인정보 구분'));
    // 도메인보다 약하게는 안 된다(rules attrSecurityEdit 문구 그대로)
    fireEvent.change(within(form).getByLabelText('개인정보 구분'), { target: { value: 'general' } });
    fireEvent.change(enc, { target: { value: 'two' } });
    fireEvent.click(within(form).getByRole('button', { name: '저장' }));
    expect(within(form).getAllByRole('alert').map((x) => x.textContent)).toEqual(['도메인보다 약하게 바꿀 수 없습니다 — 도메인 값: 고유식별정보', '도메인과 다르게 정하는 사유를 적으세요']);
    expect(m.attr('a-cnm').sec).toBeUndefined();
    fireEvent.change(within(form).getByLabelText('개인정보 구분'), { target: { value: 'unique' } });
    fireEvent.change(within(form).getByLabelText(/^사유/), { target: { value: '암호화 대상 컬럼' } });
    fireEvent.click(within(form).getByRole('button', { name: '저장' }));
    await waitFor(() => expect(m.attr('a-cnm').sec).toEqual({ kind: null, enc: 'two', basis: null, why: '암호화 대상 컬럼' }));
    expect(toasts()).toContain('‘주민번호’ 보안 속성을 직접 지정했습니다 — 확정 결재에서 DA가 확인합니다');
    await waitFor(() => expect(cells('주민번호')[3]).toContain('직접 지정'));
    expect(secRow('주민번호').textContent).toContain('암호화 대상 컬럼');
    expect(cells('주민번호')[2]).toBe('양방향');
    // T-P5-406(BH-model-558 · 목업 openSec 1323 secd-back): [도메인으로 되돌리기]는 행이 아니라 직접 지정 창 안에 있다
    expect(within(secRow('주민번호')).queryByRole('button', { name: '주민번호 도메인으로 되돌리기' })).toBeNull();
    fireEvent.click(within(secRow('주민번호')).getByRole('button', { name: '주민번호 보안 속성 변경' }));
    fireEvent.click(within(screen.getByRole('group', { name: '주민번호 보안 속성 직접 지정' })).getByRole('button', { name: '주민번호 도메인으로 되돌리기' }));
    await waitFor(() => expect(m.attr('a-cnm').sec).toBeUndefined());
    expect(cells('주민번호')[3]).toContain('도메인 상속');
  });
  it('[BH-model-296][R-17] 조회 전용 역할은 [변경]을 숨기되 값은 본다(사전 신청 권한이 없어도)', async () => {
    await openModel('tview');
    openSec();
    await waitFor(() => expect(cells('주민번호')[1]).toBe('고유식별정보'));
    expect($('#rpp-sec')!.querySelector('button')).toBeNull();
  });
  it('[BH-model-295] 도메인 값을 못 읽으면 ‘—’로 보이지 않고 안내 + [다시 시도]', async () => {
    const fail = { on: true };
    await openModel('tmod', undefined, fail);
    openSec();
    await waitFor(() => expect($('#rpp-sec [role="alert"]')!.textContent).toContain('도메인의 보안 속성을 불러오지 못했습니다'));
    fail.on = false;
    fireEvent.click(within($('#rpp-sec')!).getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(cells('주민번호')[1]).toBe('고유식별정보'));
  });
});

describe('모델 — 도메인 조회가 끝나지 않았을 때(TP3803-01 · 05)', () => {
  it('[BH-model-295] 도메인 상세만 실패해도 [변경]을 열지 않고 안내 + [다시 시도]', async () => {
    const fail = { on: false, detail: true };
    await openModel('tmod', undefined, fail);
    openSec();
    await waitFor(() => expect($('#rpp-sec [role="alert"]')!.textContent).toContain('도메인의 보안 속성을 불러오지 못했습니다'));
    expect(within($('#rpp-sec')!).queryByRole('button', { name: /보안 속성 변경/ })).toBeNull();
    fail.detail = false;
    fireEvent.click(within($('#rpp-sec')!).getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(within($('#rpp-sec')!).queryByRole('button', { name: /주민번호 보안 속성 변경/ })).not.toBeNull());
  });
  it('[TP3803-R1-01] 후보를 읽은 뒤 도메인이 지워졌으면(상세 404) 없는 도메인으로 — 오류도 신청 보류도 없다', async () => {
    await openModel('tmod', undefined, { on: false, gone: true });
    openSec();
    await waitFor(() => expect(within($('#rpp-sec')!).queryByRole('button', { name: /주민번호 보안 속성 변경/ })).not.toBeNull());
    expect($('#rpp-sec [role="alert"]')).toBeNull();
    expect(cells('주민번호')[1]).toBe('—');
    expect($('#b-review')!.getAttribute('title')).not.toContain('개인정보 검사');
  });
  it('[BH-model-525] 머리 ‘모델 검증’도 개인정보 검사가 끝나기 전에는 0건이라고 말하지 않는다 → 다시 조회하면 건수', async () => {
    const fail = { on: true };
    await openModel('tmod', undefined, fail);
    await waitFor(() => expect($('#b-review')!.getAttribute('title')).toContain('개인정보 검사를 마치지 못했습니다'));
    fail.on = false;
    fireEvent.click($('#b-review')!);
    fireEvent.click(await waitFor(() => $('#ck-reprivacy')!));
    await waitFor(() => expect($('#b-review')!.getAttribute('title')).not.toContain('개인정보 검사'));
    expect($('#ck-privacy-wait')).toBeNull();
  });
});

describe('모델 — 속성 표 · 상세 · 표 보기 · ERD', () => {
  it('[BH-model-251][BH-model-276] 속성 행의 자물쇠 · 상세의 ‘보안’ · ERD 컬럼 자물쇠 — 색이 아니라 읽는 글이 있다', async () => {
    await openModel();
    const lock = await waitFor(() => {
      const x = $('tr[data-a="a-cnm"] .lk');
      expect(x).toBeTruthy();
      return x!;
    });
    expect(lock.getAttribute('aria-label')).toBe('개인정보 · 고유식별정보 · 암호화 없음 · 도메인 상속(주민C13)');
    expect(lock.getAttribute('title')).toBe(lock.getAttribute('aria-label'));
    expect($('tr[data-a="a-amt"] .lk')).toBeNull();
    expect($('#n-e-cust [data-a="a-cnm"] .lk')!.getAttribute('aria-label')).toContain('고유식별정보');
    expect($('#n-e-cust [data-a="a-amt"] .lk')).toBeNull();
    fireEvent.click($('tr[data-a="a-cnm"]')!);
    await waitFor(() => expect($('.ag-det')!.textContent).toContain('보안고유식별정보 · 도메인 상속'));
  });
  it('[BH-model-371][BH-model-372] 표 보기 ‘보안’ 열 배지 · [보안] 거르기', async () => {
    await openModel();
    fireEvent.click($('#b-grid')!);
    await waitFor(() => expect($('#grid tr[data-a="a-cnm"] td:last-child .badge')?.textContent).toBe('고유식별정보'));
    expect($('#grid tr[data-a="a-amt"] td:last-child')!.textContent).toBe('');
    fireEvent.click($('#grid [data-gf="sec"]')!);
    expect($$('#grid tbody tr[data-a]').map((r) => r.dataset.a)).toEqual(['a-cnm']);
  });
});

describe('산출물 미리보기', () => {
  async function openOut(path: string) {
    const f = fakeOutputs(meOf('tda'));
    f.copies.conf!.model = { ...MODEL_OK, entities: MODEL_OK.entities.map((e) => ({ ...e, attrs: e.attrs.map((a) => (a.id === 'a12' ? { ...a, dom: '주민C13' } : a)) })) };
    installFetch(f);
    renderApp(path, withDict(f.responder));
    await waitFor(() => expect($('#o-ver option')).toBeTruthy());
  }
  it('[SC-38][OUT-R04] 개인정보 컬럼 목록 — 테이블.컬럼 · 개인정보 구분 · 암호화 · 출처', async () => {
    await openOut('/outputs?area=a1&k=sec');
    await waitFor(() => expect($$('#o-prev tbody tr').map((r) => [...r.querySelectorAll('td')].map((d) => d.textContent))).toEqual([['EMP.EMP_NM', '고유식별정보', '없음', '도메인 상속(주민C13)']]));
    expect($$('#o-prev thead th').map((t) => t.textContent)).toEqual(['테이블.컬럼', '개인정보 구분', '암호화', '출처']);
    expect($('#o-prev .ph')!.textContent).toContain('개인정보 1 · 암호화 0');
  });
  it('[SC-38] 테이블 정의서 시트 — 뒤에 개인정보 구분 · 암호화 · 출처 열', async () => {
    await openOut('/outputs?area=a1');
    await waitFor(() => expect(bridgeState().data?.entities.length).toBe(2));
    act(() => {
      sendTree({ type: 'select', area: 'a1', kind: 'entity', id: 'e1' });
    });
    await waitFor(() => expect($$('#o-prev tbody tr').map((r) => [...r.querySelectorAll('td')].slice(8).map((d) => d.textContent))).toEqual([['없음', '없음', '—'], ['고유식별정보', '없음', '도메인 상속(주민C13)'], ['없음', '없음', '—']]));
    expect($$('#o-prev thead th').slice(8).map((t) => t.textContent)).toEqual(['개인정보 구분', '암호화', '출처']);
  });
});

describe('사전 — 도메인 신청 폼', () => {
  it('[BH-dictionary-158] 구분 · 암호화 · 법정 근거를 골라 담는다 — 고유식별인데 암호화가 없으면 담기 전에 안내(막지 않음)', async () => {
    writeBasket(localStorage, 'tmod', EMPTY_BASKET, new Date());
    const f = fakeRequest((url) => (new URL(url, 'http://x').pathname === '/api/v1/auth/me' ? { status: 200, body: meOf('tmod') } : { status: 404, body: { code: 'NOT_FOUND', message: 'x. y. z' } }));
    f.check = (b) => ({ status: 200, body: { policyVer: 3, blocking: false, results: b.items.map((x) => ({ key: x.key, problems: [] })) } });
    const ctx = { dict: [], types: [{ ab: 'C', n: '고정문자', arg: 'n', active: true, scope: '공통' }], groups: [{ id: 'G4', name: '코드', active: true }], classes: [{ name: '코드', group: 'G4', fw: '코드', active: true }] };
    renderPanel('tmod', f.responder, rulesCheckPort(ctx as never));
    fireEvent.click(screen.getByRole('button', { name: '도메인' }));
    const form = $('.rq-form[data-rq="domain"]')!;
    const texts = (id: string) => [...$<HTMLSelectElement>(id)!.options].map((o) => o.text);
    expect(texts('#dm-sec')).toEqual(['없음', '일반 개인정보', '고유식별정보', '민감정보']);
    expect(texts('#dm-enc')).toEqual(['없음', '양방향', '단방향']);
    expect(form.textContent).toContain('이 도메인을 쓰는 속성이 상속합니다');
    // TP3803-04: 구분이 ‘없음’이면 법정 근거는 흐리게 + 이유
    const basis = $<HTMLInputElement>('#dm-basis')!;
    expect(basis.getAttribute('aria-disabled')).toBe('true');
    expect(basis.readOnly).toBe(true);
    // TP3803-R1-04: 흐린 모양(디자인 기준 ‘비활성 = gray-100 바탕 · gray-700 글자’) — .input 색보다 우선하는 규칙이 이 칸에 걸린다
    const lockCss = readFileSync('apps/web/src/styles/pages.css', 'utf8').split('\n').find((l) => l.includes('.input[aria-disabled="true"]')) ?? '';
    expect(lockCss).toMatch(/background:var\(--ds-gray-100\).*color:var\(--ds-gray-700\)/);
    expect(basis.matches('.input[aria-disabled="true"]')).toBe(true);
    expect(document.getElementById(basis.getAttribute('aria-describedby')!)!.textContent).toContain('개인정보 구분이 ‘없음’');
    fireEvent.change($('#dm-sec')!, { target: { value: 'unique' } });
    expect(basis.getAttribute('aria-disabled')).toBeNull();
    expect(basis.readOnly).toBe(false);
    await waitFor(() => expect($('#dm-sec-w')!.textContent).toBe('고유식별정보인데 암호화가 없음'));
    fireEvent.change($('#dm-enc')!, { target: { value: 'two' } });
    await waitFor(() => expect($('#dm-sec-w')!.textContent).toBe(''));
    fireEvent.change(within(form).getByLabelText('법정 근거'), { target: { value: '개인정보 보호법 제24조' } });
    fireEvent.click($('#add-domain')!);
    await waitFor(() => expect(readBasket(localStorage, 'tmod').items).toHaveLength(1));
    expect(readBasket(localStorage, 'tmod').items[0]!.vals).toMatchObject({ sec: '고유식별정보 · 암호화(양방향)', basis: '개인정보 보호법 제24조' });
  });
});
