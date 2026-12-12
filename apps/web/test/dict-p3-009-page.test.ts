// @vitest-environment jsdom
// T-P3-009 사전 화면 — 빈 검색 최근 변경(BH-dictionary-031 · 032) · 필터 팝오버 질의(F-305 · F-819 · BH-dictionary-219) · 영문명 열(F-814 · BH-dictionary-213)
// · 시스템 전용 배지(F-801) · 삭제 담기 영향 나눔 확인 창(F-802 · BH-dictionary-216). 가짜 서버로 요청 질의 · 화면 글자를 본다.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { DictSearchItem } from '@neodb/api-client';
import { renderApp } from './render';
import { fakeAuth } from './authServer';
import { meOf } from './fixtures';
import { detailOf, fakeDict, searchItem } from './dictServer';
import { reqSig } from '../src/pages/dictionary/DictionaryPage';
import type { DictCheckRequest } from '@neodb/api-client';
import type { Responder } from './render';
import { fakeRequest } from './dictRequestServer';
import { readBasket } from '../src/pages/dictionary/request/basket';
import { afterOf } from '../src/pages/dictionary/request/values';

configure({ asyncUtilTimeout: 4000 });
const location = () => screen.getByTestId('location').textContent ?? '';
const listhead = () => document.querySelector('#lh')?.textContent ?? '';
const rowsText = () => [...document.querySelectorAll('#rows tr[data-id]')].map((tr) => tr.textContent ?? '');

const ITEMS: DictSearchItem[] = [
  searchItem({ id: 'T-1', kind: 'term', name: '고객번호', abbr: 'CUST_NO', description: '고객을 구별하는 번호', eng: 'Customer Number', enactRound: '8' }),
  searchItem({ id: 'W-1', kind: 'word', name: '고객', abbr: 'CUST', description: '설명만', scope: 'system', targetSystem: 'ERP' }),
  searchItem({ id: 'C-1', kind: 'code', src: 'common', name: '성별코드', abbr: 'SEX_CD', enactRound: '7차(2024-11)' }),
];

function server(id = 'tmod', details = [detailOf('term', { id: 'T-1', name: '고객번호' })]) {
  const f = fakeDict(fakeAuth(meOf(id)), ITEMS, details);
  const base = f.responder;
  f.responder = (url, init) => {
    const u = new URL(url, 'http://x');
    if (u.pathname === '/api/v1/systems') return { status: 200, body: { items: [{ code: 'ERP', name: '통합ERP' }], total: 1, nextCursor: null } };
    return base(url, init);
  };
  return f;
}
/** 목록 요청(건수 칩 limit 1 · 기관 건수는 뺀다) */
const listCalls = (f: ReturnType<typeof server>) => f.searches.filter((q) => q.get('limit') !== '1');
const last = (f: ReturnType<typeof server>) => Object.fromEntries(listCalls(f).at(-1)!.entries());

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('빈 검색 = 기관 사전 최근 변경(BH-dictionary-031 · 032)', () => {
  it('[BH-dictionary-064] TP3009-02 — 최근 변경 결과를 모두 골라도 [필터에 맞는 전체 고르기]가 없다(최근 결과 안에서만 — 목업 288 · 329)', async () => {
    const many = Array.from({ length: 12 }, (_, i) => searchItem({ id: `W-${100 + i}`, kind: 'word', name: `단어${i}`, abbr: `W${i}` }));
    const f = fakeDict(fakeAuth(meOf('tmod')), many, []);
    renderApp('/dictionary', f.responder);
    await waitFor(() => expect(listhead()).toContain('검색어가 없어 기관 사전 최근 변경을 보여 줍니다'));
    await waitFor(() => expect(rowsText()).toHaveLength(8));
    const before = f.searches.length;
    fireEvent.click(document.querySelector('#ck-all')!);
    await waitFor(() => expect(document.querySelector('#bulk-n')?.textContent).toBe('8건 선택'));
    await new Promise((r) => setTimeout(r, 300));
    expect(document.querySelector('#bk-allf')).toBeNull();
    // 모두 골라도 화면 밖 기관 건수(src=org · limit=1)를 묻지 않는다
    expect(f.searches.slice(before).some((q) => q.get('src') === 'org' && q.get('limit') === '1')).toBe(false);
  });
  it('[BH-dictionary-031] 조건 없이 열면 sort=recent&src=org&limit=8 · ‘검색어가 없어 기관 사전 최근 변경을 보여 줍니다’ + [전체 보기]', async () => {
    const s = server();
    renderApp('/dictionary', s.responder);
    await waitFor(() => expect(listhead()).toContain('검색어가 없어 기관 사전 최근 변경을 보여 줍니다'));
    expect(last(s)).toEqual({ sort: 'recent', src: 'org', limit: '8' });
    await waitFor(() => expect(listhead()).toMatch(/^2건/)); // 받은 행 수(기관 2건)
    fireEvent.click(within(document.querySelector('#lh') as HTMLElement).getByRole('button', { name: '전체 보기' }));
    await waitFor(() => expect(location()).toBe('/dictionary?all=1'));
    await waitFor(() => expect(last(s)).toEqual({ limit: '200' }));
    await waitFor(() => expect(listhead()).toContain('전체 사전(원본 폐기 · V0 삭제 보관 제외)'));
  });
  it('[BH-dictionary-032] [전체 보기] 뒤 검색어를 넣으면 전체 보기가 풀린다(주소 all 없음)', async () => {
    const s = server();
    renderApp('/dictionary?all=1', s.responder);
    await waitFor(() => expect(rowsText()).toHaveLength(3));
    fireEvent.change(screen.getByRole('textbox', { name: '사전 검색' }), { target: { value: '고객' } });
    await waitFor(() => expect(location()).toBe('/dictionary?q=%EA%B3%A0%EA%B0%9D'));
  });
});

describe('필터 팝오버(F-305 · F-819)', () => {
  const openPop = async () => {
    await waitFor(() => expect(rowsText().length).toBeGreaterThan(0));
    fireEvent.click(document.querySelector('#f-btn')!);
    return screen.findByRole('dialog', { name: '상세 필터' });
  };
  it('[BH-dictionary-219] 제정 차수 ‘8차에 제정’ — 질의 fcha=8 · 조건 칩 · 주소 fcha · 필터 수 1', async () => {
    const s = server();
    renderApp('/dictionary?all=1', s.responder);
    await waitFor(() => expect(rowsText()).toHaveLength(3));
    const pop = await openPop();
    const sel = within(pop).getByLabelText('제정 차수') as HTMLSelectElement;
    expect([...sel.options].map((o) => o.text)).toEqual(['전체', '7차에 제정', '8차에 제정']); // 판 8 + 행의 7차 · 8
    fireEvent.change(sel, { target: { value: '8' } });
    await waitFor(() => expect(last(s)).toMatchObject({ fcha: '8', limit: '200' }));
    expect(location()).toContain('fcha=8');
    expect(listhead()).toContain('제정 차수: 8차에 제정');
    expect(document.querySelector('#f-n')?.textContent).toBe('1');
    // 칩 [x] — 조건 지움
    fireEvent.click(screen.getByRole('button', { name: '제정 차수: 8차에 제정 필터 지우기' }));
    await waitFor(() => expect(location()).not.toContain('fcha'));
  });
  it('[BH-dictionary-219] ?fcha=8로 열면 팝오버 · 질의 · 칩이 같은 조건', async () => {
    const s = server();
    renderApp('/dictionary?fcha=8', s.responder);
    await waitFor(() => expect(last(s)).toMatchObject({ fcha: '8' }));
    expect(last(s).sort).toBeUndefined(); // 조건이 있으면 최근 변경이 아니다
    await waitFor(() => expect(listhead()).toContain('제정 차수: 8차에 제정'));
  });
  it('[BH-dictionary-039] 상태 칩 하나만 · 다시 누르면 해제 — 질의 st · 주소 st(목업 글자)', async () => {
    const s = server();
    renderApp('/dictionary?all=1', s.responder);
    const pop = await openPop();
    const chip = (n: string) => within(pop).getByRole('button', { name: n });
    fireEvent.click(chip('신청 중'));
    await waitFor(() => expect(last(s)).toMatchObject({ st: 'pending' }));
    expect(chip('신청 중').getAttribute('aria-pressed')).toBe('true');
    expect(new URLSearchParams(location().split('?')[1]).get('st')).toBe('신청 중');
    fireEvent.click(chip('안 씀(모델에서)'));
    await waitFor(() => expect(last(s)).toMatchObject({ st: 'unused' }));
    expect(chip('신청 중').getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(chip('안 씀(모델에서)'));
    await waitFor(() => expect(last(s).st).toBeUndefined());
  });
  it('[BH-dictionary-040][BH-dictionary-041][BH-dictionary-042][BH-dictionary-043][BH-dictionary-045] 그룹 · 적용 범위 · 변경일 · 길이 · 도메인 연결 · 원본 폐기 → 계약 질의, [필터 초기화]는 검색어 · 종류를 둔다', async () => {
    const s = server();
    renderApp('/dictionary?q=%EA%B3%A0%EA%B0%9D&kind=term', s.responder);
    const pop = await openPop();
    const dg = within(pop).getByLabelText('도메인 그룹') as HTMLSelectElement;
    await waitFor(() => expect(dg.options.length).toBeGreaterThan(1));
    fireEvent.change(dg, { target: { value: dg.options[1]!.value } });
    const sc = within(pop).getByLabelText('적용 범위') as HTMLSelectElement;
    await waitFor(() => expect([...sc.options].map((o) => o.text)).toEqual(['전체', '통합ERP 전용 + 기관 공통', '시스템 전용만']));
    fireEvent.change(sc, { target: { value: 'ERP' } });
    fireEvent.change(within(pop).getByLabelText('변경일'), { target: { value: '7' } });
    fireEvent.change(within(pop).getByLabelText('길이'), { target: { value: '11-100' } });
    fireEvent.change(within(pop).getByLabelText('도메인 연결'), { target: { value: 'y' } });
    fireEvent.click(within(pop).getByLabelText('원본 폐기 포함'));
    await waitFor(() => expect(last(s)).toMatchObject({ q: '고객', kind: 'term', dg: dg.options[1]!.value, fscope: 'ERP', since: '7', flen: '11-100', fdom: 'y', disc: '1' }));
    expect(listhead()).toContain('적용 범위: 통합ERP 전용 + 기관 공통');
    expect(listhead()).toContain('원본 폐기 포함');
    expect(document.querySelector('#f-n')?.textContent).toBe('6');
    fireEvent.click(within(pop).getByRole('button', { name: '필터 초기화' }));
    await waitFor(() => expect(last(s)).toEqual({ q: '고객', kind: 'term', limit: '200' }));
    expect(document.querySelector('#f-n')).toBeNull();
  });
});

describe('목록 행 — 영문명 · 적용 범위 배지(F-814 · F-801)', () => {
  it('[BH-dictionary-213] 영문명·설명 열은 영문명(없으면 빈 칸 — 목업 318 it.eng, TP3009-08) · 시스템 전용 항목은 종류 옆 ‘{시스템} 전용’', async () => {
    renderApp('/dictionary?all=1', server().responder);
    await waitFor(() => expect(rowsText()).toHaveLength(3));
    const [t, w] = rowsText();
    expect(t).toContain('Customer Number');
    expect(t).not.toContain('고객을 구별하는 번호');
    expect(w).not.toContain('설명만');
    await waitFor(() => expect(rowsText()[1]).toContain('통합ERP 전용'));
  });
});

describe('삭제 담기 영향 나눔(F-802 · BH-dictionary-216)', () => {
  const used = detailOf('term', {
    id: 'T-1',
    name: '고객번호',
    usageTotal: 2,
    usageSplit: { work: 1, review: 0, confirmed: 1 },
    usages: [
      { areaId: 'A', areaName: '회계', entityId: 'E', entityName: '전표', itemId: 'I', kind: 'attr', name: 'n', phys: 'p', state: 'edit', systemCode: 'S', ver: 1 },
      { areaId: 'A', areaName: '인사', entityId: 'E2', entityName: '사원', itemId: 'I2', kind: 'attr', name: 'n', phys: 'p', state: 'confirmed', systemCode: 'S', ver: 2 },
    ],
  });
  it('[BH-dictionary-216] 모델에서 쓰는 용어 — 확인 창(작업본 · 결재 중 · 확정본 + 안내), 취소면 그대로 · [경고를 확인하고 담기]면 삭제 행', async () => {
    renderApp('/dictionary?all=1&sel=term%2FT-1', server('tmod', [used]).responder);
    const del = await screen.findByRole('button', { name: '삭제 담기' });
    fireEvent.click(del);
    const dlg = await screen.findByRole('dialog', { name: '모델에서 쓰는 용어 삭제' });
    expect(dlg.textContent).toContain('용어 ‘고객번호’를 모델에서 씁니다. 삭제가 승인되면:');
    expect(dlg.textContent).toContain('작업본 1 — 회계 › 전표');
    expect(dlg.textContent).toContain('결재 중 0');
    expect(dlg.textContent).toContain('확정본 1 — 인사 v2');
    expect(dlg.textContent).toContain('작업본은 일괄로 고치지 않고 표준 연결 끊김(재검토)으로 판정됩니다');
    fireEvent.click(within(dlg).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '모델에서 쓰는 용어 삭제' })).toBeNull());
    expect(document.querySelector('#pn-request')).toBeNull();
    fireEvent.click(del);
    fireEvent.click(within(await screen.findByRole('dialog', { name: '모델에서 쓰는 용어 삭제' })).getByRole('button', { name: '경고를 확인하고 담기' }));
    const basket = await screen.findByRole('complementary', { name: '바구니 · 신청하기' });
    await waitFor(() => expect(basket.textContent).toContain('고객번호'));
    expect(basket.textContent).toContain('삭제');
  });
  it('[BH-dictionary-216] 쓰는 곳이 없으면 확인 창 없이 담는다', async () => {
    renderApp('/dictionary?all=1&sel=term%2FT-1', server('tmod', [detailOf('term', { id: 'T-1', name: '고객번호', usageSplit: { work: 0, review: 0, confirmed: 0 } })]).responder);
    fireEvent.click(await screen.findByRole('button', { name: '삭제 담기' }));
    expect(screen.queryByRole('dialog', { name: '모델에서 쓰는 용어 삭제' })).toBeNull();
    await screen.findByRole('complementary', { name: '바구니 · 신청하기' });
  });
});

describe('주소 서명(reqSig) — 패널은 req · basket이 바뀔 때만 다시 연다', () => {
  it('[TPG6F03-09] 다른 키 · 순서가 바뀌어도 같은 서명', () => {
    expect(reqSig('?basket=1&all=1')).toBe(reqSig('?all=1&basket=1&q=x'));
    expect(reqSig('?req=word')).not.toBe(reqSig('?req=term'));
    expect(reqSig('')).toBe('|');
  });
});

describe('신청 패널 — 적용 범위 폼 · 분해 약어 채움(F-801 · F-373 · F-798)', () => {
  const W: DictSearchItem[] = [searchItem({ id: 'W-1', kind: 'word', name: '고객', abbr: 'CUST', ver: 2 }), searchItem({ id: 'W-2', kind: 'word', name: '번호', abbr: 'NO', ver: 1 })];
  function reqServer(opts: { ctxFail?: boolean } = {}) {
    const d = fakeDict(fakeAuth(meOf('tmod')), W, [detailOf('word', { id: 'W-1', name: '고객', abbr: 'CUST', ver: 2 })]);
    const r = fakeRequest(d.responder);
    const responder: Responder = (url, init) => {
      const u = new URL(url, 'http://x');
      if (u.pathname === '/api/v1/systems') return { status: 200, body: { items: [{ code: 'ERP', name: '통합ERP' }], total: 1, nextCursor: null } };
      // 사전 문맥(종류별 한 쪽 200건) 읽기 실패 → 화면 분석 없음(check.ready false)
      if (opts.ctxFail && u.pathname === '/api/v1/dictionary/search' && u.searchParams.get('limit') === '200' && ['word', 'domain'].includes(u.searchParams.get('kind') ?? '')) return { status: 500, body: { code: 'SERVER_INTERNAL', message: 'a. b. c' } };
      return r.responder(url, init);
    };
    return { d, r, responder };
  }
  const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s);
  it('[BH-dictionary-069][BH-dictionary-105] 변경 폼 ‘적용 범위’ — 기관 공통 · 시스템 고르기, 담으면 신청 값 scope · targetSystem', async () => {
    const s = reqServer();
    renderApp('/dictionary?all=1&sel=word%2FW-1', s.responder);
    fireEvent.click(await screen.findByRole('button', { name: '변경 담기' }));
    await screen.findByText('바구니에 반영');
    const row = $('#chg-body [data-l="적용 범위"]')!;
    const sel = row.querySelector('select') as HTMLSelectElement;
    await waitFor(() => expect([...sel.options].map((o) => o.text)).toEqual(['기관 공통', '통합ERP']));
    expect(sel.value).toBe('공통');
    fireEvent.change(sel, { target: { value: 'ERP' } });
    fireEvent.click($('#cf-ok')!);
    await waitFor(() => expect(readBasket(localStorage, 'tmod').items).toHaveLength(1));
    const it = readBasket(localStorage, 'tmod').items[0]!;
    expect(it.chg).toEqual({ '적용 범위': ['공통', 'ERP'] });
    expect(afterOf(it)).toEqual({ scope: 'system', targetSystem: 'ERP' });
  });
  it('[MD-06][ST-R05] 사전 문맥을 못 읽으면 미리 검사 분해 결과(decomp)의 결합 약어로 용어 약어를 채운다(F-373 — 의심 분해는 확인 전 비워 둔다: dict-request-g6f5-sus G6F5-05)', async () => {
    const s = reqServer({ ctxFail: true });
    s.r.check = (body: DictCheckRequest) => ({
      status: 200,
      body: { policyVer: 1, blocking: false, results: body.items.map((x) => ({ key: x.key, problems: [], decomp: { abbr: 'CUST_NO', parts: [{ w: '고객', abbr: 'CUST', ok: true }, { w: '번호', abbr: 'NO', ok: true }], sus: false, unknown: [] } })) },
    });
    renderApp('/dictionary?all=1&req=term', s.responder);
    const name = await waitFor(() => {
      const el = $<HTMLInputElement>('#tm-name');
      if (!el) throw new Error('용어 폼 없음');
      return el;
    });
    fireEvent.change(name, { target: { value: '고객번호' } });
    await waitFor(() => expect($<HTMLInputElement>('#tm-abbr')!.value).toBe('CUST_NO'), { timeout: 5000 });
    expect(s.r.checks.some((b) => b.items.some((x) => x.key === '_tm' && x.name === '고객번호'))).toBe(true);
  });
  it('[F-373] TP3009-05 — 이름을 고치면 채운 약어를 지금 이름의 분해로 다시 채우고, 엔터티 용어도 같은 자동 채움(목업 615 · 649)', async () => {
    const s = reqServer({ ctxFail: true });
    const AB: Record<string, string> = { 고객번호: 'CUST_NO', 고객명: 'CUST_NM', 고객정보: 'CUST_INFO' };
    s.r.check = (body: DictCheckRequest) => ({
      status: 200,
      body: {
        policyVer: 1,
        blocking: false,
        results: body.items.map((x) => ({ key: x.key, problems: [], decomp: AB[x.name] ? { abbr: AB[x.name]!, parts: [], sus: false, unknown: [] } : { abbr: '?', parts: [], sus: false, unknown: [x.name] } })),
      },
    });
    renderApp('/dictionary?all=1&req=term', s.responder);
    const name = await waitFor(() => {
      const el = $<HTMLInputElement>('#tm-name');
      if (!el) throw new Error('용어 폼 없음');
      return el;
    });
    fireEvent.change(name, { target: { value: '고객번호' } });
    await waitFor(() => expect($<HTMLInputElement>('#tm-abbr')!.value).toBe('CUST_NO'), { timeout: 5000 });
    fireEvent.change(name, { target: { value: '고객명' } });
    await waitFor(() => expect($<HTMLInputElement>('#tm-abbr')!.value).toBe('CUST_NM'), { timeout: 5000 });
    // 분해가 없는 이름이면 옛 약어를 남기지 않는다
    fireEvent.change(name, { target: { value: '모름말' } });
    await waitFor(() => expect($<HTMLInputElement>('#tm-abbr')!.value).toBe(''), { timeout: 5000 });
    // 엔터티 용어 폼 — 같은 미리 검사 자동 채움(_en)
    const en = $<HTMLInputElement>('#en-name')!;
    fireEvent.change(en, { target: { value: '고객정보' } });
    await waitFor(() => expect($<HTMLInputElement>('#en-abbr')!.value).toBe('CUST_INFO'), { timeout: 5000 });
    expect(s.r.checks.some((b) => b.items.some((x) => x.key === '_en' && x.kind === 'entity-term' && x.name === '고객정보'))).toBe(true);
  });
  it('[F-373] R1-04 — 이름을 바꾸는 즉시 이전 자동 약어를 비운다(분해 응답 전 · 이름을 비워도 — 목업 656), 사람이 쓴 약어는 둔다', async () => {
    const s = reqServer({ ctxFail: true });
    s.r.check = (body: DictCheckRequest) => ({
      status: 200,
      body: { policyVer: 1, blocking: false, results: body.items.map((x) => ({ key: x.key, problems: [], decomp: x.name === '고객번호' || x.name === '고객정보' ? { abbr: x.name === '고객번호' ? 'CUST_NO' : 'CUST_INFO', parts: [], sus: false, unknown: [] } : null })) },
    });
    renderApp('/dictionary?all=1&req=term', s.responder);
    const name = await waitFor(() => {
      const el = $<HTMLInputElement>('#tm-name');
      if (!el) throw new Error('용어 폼 없음');
      return el;
    });
    fireEvent.change(name, { target: { value: '고객번호' } });
    await waitFor(() => expect($<HTMLInputElement>('#tm-abbr')!.value).toBe('CUST_NO'), { timeout: 5000 });
    // 바꾸는 그 자리에서(0.5초 분석 · 응답 전) 옛 약어가 빠진다
    fireEvent.change(name, { target: { value: '고객명' } });
    expect($<HTMLInputElement>('#tm-abbr')!.value).toBe('');
    fireEvent.change(name, { target: { value: '고객번호' } });
    await waitFor(() => expect($<HTMLInputElement>('#tm-abbr')!.value).toBe('CUST_NO'), { timeout: 5000 });
    fireEvent.change(name, { target: { value: '' } });
    expect($<HTMLInputElement>('#tm-abbr')!.value).toBe('');
    // 사람이 쓴 약어는 이름을 바꿔도 둔다
    fireEvent.change($<HTMLInputElement>('#tm-abbr')!, { target: { value: 'MY_AB' } });
    fireEvent.change(name, { target: { value: '고객명' } });
    expect($<HTMLInputElement>('#tm-abbr')!.value).toBe('MY_AB');
    // 엔터티 용어도 같다
    const en = $<HTMLInputElement>('#en-name')!;
    fireEvent.change(en, { target: { value: '고객정보' } });
    await waitFor(() => expect($<HTMLInputElement>('#en-abbr')!.value).toBe('CUST_INFO'), { timeout: 5000 });
    fireEvent.change(en, { target: { value: '고객정' } });
    expect($<HTMLInputElement>('#en-abbr')!.value).toBe('');
  });
  it('[F-373] R2-02 — 이름 끝에 공백만 붙이면 자동 약어 · 분석 상태를 그대로 두고 다시 묻지 않는다, 실제 이름을 바꾸면 즉시 비운다(R1-04 유지)', async () => {
    const s = reqServer({ ctxFail: true });
    s.r.check = (body: DictCheckRequest) => ({
      status: 200,
      body: { policyVer: 1, blocking: false, results: body.items.map((x) => ({ key: x.key, problems: [], decomp: x.name === '고객번호' || x.name === '고객정보' ? { abbr: x.name === '고객번호' ? 'CUST_NO' : 'CUST_INFO', parts: [], sus: false, unknown: [] } : null })) },
    });
    renderApp('/dictionary?all=1&req=term', s.responder);
    const name = await waitFor(() => {
      const el = $<HTMLInputElement>('#tm-name');
      if (!el) throw new Error('용어 폼 없음');
      return el;
    });
    const asked = (k: string) => s.r.checks.filter((b) => b.items.some((x) => x.key === k)).length;
    fireEvent.change(name, { target: { value: '고객번호' } });
    await waitFor(() => expect($<HTMLInputElement>('#tm-abbr')!.value).toBe('CUST_NO'), { timeout: 5000 });
    const n0 = asked('_tm');
    fireEvent.change(name, { target: { value: '고객번호 ' } });
    expect($<HTMLInputElement>('#tm-abbr')!.value).toBe('CUST_NO');
    await new Promise((r) => setTimeout(r, 700));
    expect($<HTMLInputElement>('#tm-abbr')!.value).toBe('CUST_NO');
    expect(asked('_tm')).toBe(n0);
    // 실제 이름을 바꾸면 즉시 비운다(R1-04)
    fireEvent.change(name, { target: { value: '고객명 ' } });
    expect($<HTMLInputElement>('#tm-abbr')!.value).toBe('');
    // 엔터티 용어도 같다
    const en = $<HTMLInputElement>('#en-name')!;
    fireEvent.change(en, { target: { value: '고객정보' } });
    await waitFor(() => expect($<HTMLInputElement>('#en-abbr')!.value).toBe('CUST_INFO'), { timeout: 5000 });
    const e0 = asked('_en');
    fireEvent.change(en, { target: { value: ' 고객정보 ' } });
    expect($<HTMLInputElement>('#en-abbr')!.value).toBe('CUST_INFO');
    await new Promise((r) => setTimeout(r, 600));
    expect($<HTMLInputElement>('#en-abbr')!.value).toBe('CUST_INFO');
    expect(asked('_en')).toBe(e0);
    fireEvent.change(en, { target: { value: '고객정' } });
    expect($<HTMLInputElement>('#en-abbr')!.value).toBe('');
  });
});

describe('코드 변경 폼 — 대상 시스템(R1-01 · 목업 app.js 1104 · dictionary.html 541)', () => {
  it('[BH-dictionary-069][BH-dictionary-105] 대상 시스템만 바꿔 담으면 신청 값 scope=system · targetSystem', async () => {
    const C1 = [searchItem({ id: 'C-1', kind: 'code', name: '성별코드', abbr: 'SEX_CD', ver: 1 })];
    const d = fakeDict(fakeAuth(meOf('tmod')), C1, [detailOf('code', { id: 'C-1', name: '성별코드', abbr: 'SEX_CD', ver: 1 })]);
    renderApp('/dictionary?all=1', (url, init) => {
      if (new URL(url, 'http://x').pathname === '/api/v1/systems') return { status: 200, body: { items: [{ code: 'ERP', name: '통합ERP' }], total: 1, nextCursor: null } };
      return d.responder(url, init);
    });
    // 코드는 상세에 [변경 담기]가 없다 — 목록에서 고른 뒤 선택 막대 [변경 담기](하나면 변경 폼)
    await waitFor(() => expect(document.querySelectorAll('#rows tr[data-id]').length).toBe(1));
    fireEvent.click(document.querySelector('[data-ck="code/C-1"]')!);
    fireEvent.click(await screen.findByRole('button', { name: '변경 담기' }));
    await screen.findByText('바구니에 반영');
    const sel = document.querySelector('#chg-body [data-l="대상 시스템"] select') as HTMLSelectElement;
    await waitFor(() => expect([...sel.options].map((o) => o.text)).toEqual(['(없음 — 공통 코드)', '통합ERP']));
    expect(sel.value).toBe('');
    fireEvent.change(sel, { target: { value: 'ERP' } });
    fireEvent.click(document.querySelector('#cf-ok')!);
    await waitFor(() => expect(readBasket(localStorage, 'tmod').items).toHaveLength(1));
    const it = readBasket(localStorage, 'tmod').items[0]!;
    expect(it.chg).toEqual({ '대상 시스템': ['', 'ERP'] });
    expect(afterOf(it)).toEqual({ scope: 'system', targetSystem: 'ERP' });
  });
});

describe('같은 값 일괄 변경 — 문맥 조회 중 취소(R1-03 · SameDialog 취소)', () => {
  it('[BH-dictionary-070] 도메인그룹 일괄 변경을 담는 중(문맥 조회 대기) [취소]하면 늦게 온 응답이 바구니에 담지 않는다', async () => {
    const dom = (id: string, name: string) => detailOf('domain', { id, name });
    const D: DictSearchItem[] = [searchItem({ id: 'D-1', kind: 'domain', name: '금액N15', abbr: '' }), searchItem({ id: 'D-2', kind: 'domain', name: '금액N20', abbr: '' })];
    const f = fakeDict(fakeAuth(meOf('tmod')), D, [dom('D-1', '금액N15'), dom('D-2', '금액N20')]);
    let open: () => void = () => undefined;
    const gate = new Promise<void>((res) => (open = res));
    const CX = { dict: [], open: [], classes: [], groups: [{ id: 'G1', name: '번호', active: true }], types: [], sysName: {} };
    renderApp('/dictionary?all=1', async (url, init) => {
      const u = new URL(url, 'http://x');
      if (u.pathname === '/api/v1/systems') return { status: 200, body: { items: [], total: 0, nextCursor: null } };
      if (u.pathname === '/api/v1/dictionary/check-context') {
        await gate;
        return { status: 200, body: CX };
      }
      return f.responder(url, init);
    });
    await waitFor(() => expect(document.querySelectorAll('#rows tr[data-id]').length).toBe(2));
    fireEvent.click(document.querySelector('[data-ck="domain/D-1"]')!);
    fireEvent.click(document.querySelector('[data-ck="domain/D-2"]')!);
    fireEvent.click(screen.getByRole('button', { name: '같은 값 일괄 변경…' }));
    const dlg = await screen.findByRole('dialog', { name: '같은 값 일괄 변경' });
    fireEvent.change(document.querySelector('#same-f')!, { target: { value: '도메인그룹' } });
    fireEvent.change(document.querySelector('#same-v')!, { target: { value: '번호' } });
    await waitFor(() => expect(document.querySelector('#same-n')!.textContent).toBe('2'));
    fireEvent.click(document.querySelector('#same-go')!);
    fireEvent.click(within(dlg).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '같은 값 일괄 변경' })).toBeNull());
    open();
    await new Promise((r) => setTimeout(r, 50));
    expect(readBasket(localStorage, 'tmod').items).toEqual([]);
  });
});
