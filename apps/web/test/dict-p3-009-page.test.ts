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
  it('[BH-dictionary-213] 영문명·설명 열은 영문명(없으면 설명) · 시스템 전용 항목은 종류 옆 ‘{시스템} 전용’', async () => {
    renderApp('/dictionary?all=1', server().responder);
    await waitFor(() => expect(rowsText()).toHaveLength(3));
    const [t, w] = rowsText();
    expect(t).toContain('Customer Number');
    expect(t).not.toContain('고객을 구별하는 번호');
    expect(w).toContain('설명만');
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
    expect(dlg.textContent).toContain('확정본 1 — 인사 V2');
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
