// @vitest-environment jsdom
// 표준 사전(SC-10 · PN-11) · 공통표준(SC-18) 화면 — 경로 가드 · 검색 → 목록 · 건수 줄 · 칩 · 출처 · 주소 복원 · 상세 · 저장한 검색 · 오류 · 권한. 가짜 서버로 응답만 정한다.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { DictSearchItem } from '@neodb/api-client';
import { searchCapMessage } from '@neodb/domain';
import { renderApp } from './render';
import { fakeAuth } from './authServer';
import { meOf } from './fixtures';
import { commonEdition, detailOf, fakeDict, drawnFrom, loadedRows, searchItem } from './dictServer';
import { SAVED_MAX, savedKey } from '../src/pages/dictionary/saved';

const location = () => screen.getByTestId('location').textContent ?? '';
const listhead = () => document.querySelector('#lh')?.textContent ?? '';
const rowsText = () => [...document.querySelectorAll('#rows tr')].map((tr) => tr.textContent ?? '');
const search = () => screen.getByRole('textbox', { name: '사전 검색' }) as HTMLInputElement;
const last = (a: URLSearchParams[]) => Object.fromEntries(a[a.length - 1]!.entries());
const panel = () => document.querySelector('#pn-detail') as HTMLElement;

const ITEMS: DictSearchItem[] = [
  searchItem({ id: 'T-1', kind: 'term', name: '고객번호', abbr: 'CUST_NO', domainName: '번호V20', description: '고객을 구별하는 번호', ver: 3 }),
  searchItem({ id: 'W-1', kind: 'word', name: '고객', abbr: 'CUST' }),
  searchItem({ id: 'C-1', kind: 'code', src: 'common', name: '성별코드', abbr: 'SEX_CD', status: 'retired' }),
];
const DETAILS = [detailOf('term', { id: 'T-1' }), detailOf('word', { id: 'W-1', name: '고객', abbr: 'CUST' }), detailOf('code', { id: 'C-1' })];

function server(id = 'tda', items = ITEMS) {
  const auth = fakeAuth(meOf(id));
  return fakeDict(auth, items, DETAILS);
}

// 첫 화면은 질의 9개(목록 · 판 · 칩 건수 5 · 기관 건수)를 받은 뒤 그린다 — jsdom에서 1초를 넘길 때가 있어 기다림을 늘린다
configure({ asyncUtilTimeout: 4000 });

let ioCallbacks: Array<() => void> = [];
class FakeIO {
  private readonly fire = () => this.cb([{ isIntersecting: true } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
  constructor(private cb: IntersectionObserverCallback) {}
  observe() {
    ioCallbacks.push(this.fire);
  }
  disconnect() {
    ioCallbacks = ioCallbacks.filter((f) => f !== this.fire);
  }
  unobserve() {}
}

beforeEach(() => {
  localStorage.clear();
  ioCallbacks = [];
  vi.stubGlobal('IntersectionObserver', FakeIO);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** 목록 검색(limit 200) 요청만 — 칩 건수 · 빈 사전 판정(limit 1)은 뺀다 */
const listCalls = (f: ReturnType<typeof server>) => f.searches.filter((q) => q.get('limit') === '200');

/** TP2103-02: 첫 목록 응답의 nextCursor를 깨진 값(BAD)으로 바꾸고, BAD cursor는 늘 400으로 거부하는 가짜 서버 */
function badCursor(f: ReturnType<typeof server>, hold = false) {
  let n = 0;
  let firstDone = false;
  let release: () => void = () => {};
  const gate = new Promise<void>((r) => (release = r));
  const responder: typeof f.responder = async (url, init) => {
    const q = new URL(url, 'http://x').searchParams;
    // TP2103-R1-01: hold면 400 뒤 첫 쪽 다시 받기 응답을 release()까지 늦춘다
    if (hold && firstDone && q.get('limit') === '200' && !q.get('cursor')) await gate;
    if (q.get('cursor') === 'BAD') {
      n++;
      f.searches.push(q);
      return { status: 400, body: { code: 'VALIDATION_MALFORMED', message: '검색하지 않았습니다. 목록 위치(cursor)를 읽을 수 없습니다. 처음 쪽부터 다시 검색하세요', field: 'cursor' } };
    }
    const r = (await f.responder(url, init)) as { status: number; body?: { nextCursor?: string | null } };
    if (!firstDone && q.get('limit') === '200' && !q.get('cursor') && r.body?.nextCursor) {
      firstDone = true;
      return { ...r, body: { ...r.body, nextCursor: 'BAD' } };
    }
    return r;
  };
  return { responder, bad: () => n, release: () => release() };
}

describe('경로 가드 · 머리', () => {
  it('[SC-10][SC-18] dict.view(역할 *) — 시험 계정 9개 모두 /dictionary · /std-common이 열린다(403 없음)', async () => {
    for (const id of ['tadm', 'tda', 'tda2', 'tmod', 'tmodin', 'town', 'town2', 'taud', 'tview']) {
      const s = server(id);
      renderApp('/dictionary?all=1', s.responder);
      expect(await screen.findByRole('heading', { name: '표준 사전' }), id).toBeTruthy();
      cleanup();
      renderApp('/std-common', s.responder);
      expect(await screen.findByRole('heading', { name: '공통표준 · 행정표준코드' }), id).toBeTruthy();
      expect(location(), id).not.toContain('/error');
      cleanup();
    }
  });
  it('[BH-dictionary-001] 제목 옆 배지 — ‘공통표준 {n}차({판})’', async () => {
    renderApp('/dictionary?all=1', server().responder);
    await waitFor(() => expect(document.querySelector('#dictver')?.textContent).toBe('공통표준 8차(2025.11)'));
  });
});

describe('SC-10 검색 → 목록 · 건수 줄', () => {
  it('[ST-R03][BH-dictionary-048][BH-dictionary-058] 빈 검색 = 전체 — q 없이 limit 200, 건수 줄 ‘3건 · 전체 사전’, 행은 상태 · 종류 · 출처 · 이름 · 약어 · 도메인 · 설명 · 버전', async () => {
    const s = server();
    renderApp('/dictionary?all=1', s.responder);
    await waitFor(() => expect(listhead()).toContain('3건 · 전체 사전'));
    expect(last(listCalls(s))).toEqual({ limit: '200' });
    // 변경일 · 사용 여부(목업 95줄) — 이 가짜 응답에는 updatedAt · use 칸이 없어 ‘—’(T-P2-G6F34)
    expect(rowsText()[0]).toBe('유효용어기관고객번호CUST_NO번호V20V3——'); // 영문명이 없으면 영문명·설명 칸은 빈 칸(목업 318 it.eng · TP3009-08)
    expect(rowsText()[2]).toContain('사용 중지');
    expect(rowsText()[2]).toContain('공통');
  });
  it('[ST-R03][BH-dictionary-023][BH-dictionary-026] 입력 즉시(디바운스) 조회 · 2글자는 서버 앞부분 일치 문구 · 주소 q', async () => {
    const s = server();
    renderApp('/dictionary?all=1', s.responder);
    await waitFor(() => expect(listhead()).toContain('3건'));
    fireEvent.change(search(), { target: { value: '고객' } });
    await waitFor(() => expect(last(listCalls(s)).q).toBe('고객'));
    await waitFor(() => expect(listhead()).toContain('‘고객’ 검색 — 2글자 이하는 앞부분 일치로 찾습니다'));
    await waitFor(() => expect(location()).toBe('/dictionary?q=%EA%B3%A0%EA%B0%9D'));
    expect(rowsText()).toHaveLength(2);
    expect(document.querySelector('#rows mark')?.textContent).toBe('고객');
  });
  it('[BH-dictionary-027] 초성 검색 — ‘ㄱㄱ’ 검색 (초성) · 일치 이유 ‘초성’', async () => {
    const s = server();
    s.over = { mode: 'prefix' };
    s.items = [ITEMS[0]!];
    renderApp('/dictionary?q=ㄱㄱㅂㅎ', s.responder);
    await waitFor(() => expect(listhead()).toContain('‘ㄱㄱㅂㅎ’ 검색 (초성)'));
  });
  it('[BH-dictionary-024] 3글자 검색 — 약어 · 설명으로 맞으면 이름 옆에 맞은 곳 배지', async () => {
    const s = server();
    renderApp('/dictionary?q=구별하', s.responder);
    await waitFor(() => expect(document.querySelector('#rows .mt')?.textContent).toBe('영문·설명'));
    expect(listhead()).toContain('‘구별하’ 검색');
    expect(listhead()).not.toContain('앞부분');
  });
  it('[BH-dictionary-029][ST-R03] 1,000건 상한 — totalCapped면 ‘1,000건 · … searchCapMessage()’, 아니면 안내 없음', async () => {
    const s = server();
    s.over = { total: 1000, totalCapped: true };
    renderApp('/dictionary?q=고객정보', s.responder);
    await waitFor(() => expect(listhead()).toContain(`1,000건 · ‘고객정보’ 검색 · ${searchCapMessage()}`));
    cleanup();
    const s2 = server();
    s2.over = { total: 1000, totalCapped: false };
    renderApp('/dictionary?q=고객정보', s2.responder);
    await waitFor(() => expect(listhead()).toContain('1,000건'));
    expect(listhead()).not.toContain(searchCapMessage());
  });
  it('[F-302] 6단어 검색 — 단어 수 안내 한 줄', async () => {
    renderApp('/dictionary?q=가 나 다 라 마 바', server().responder);
    await waitFor(() => expect(listhead()).toContain('검색어가 5단어를 넘어 앞 5단어로 찾았습니다'));
  });
  it('[BH-dictionary-049][BH-dictionary-051] 맞는 항목이 없으면 ‘‘{검색어}’에 맞는 표준이 없습니다’ + [모두 지우기] → 검색어를 지우고 전체', async () => {
    const s = server();
    renderApp('/dictionary?q=없는말', s.responder);
    await screen.findByText('‘없는말’에 맞는 표준이 없습니다');
    expect(screen.getByText('필터를 지우고 다시 찾거나, 없으면 등록 신청하세요.')).toBeTruthy();
    fireEvent.click(document.querySelector('#clr')!);
    // 모두 지우기 = 조건을 지우고 전체 사전(목업 dictionary.html 322줄 clearAll + showAll — TP3009-01)
    await waitFor(() => expect(location()).toBe('/dictionary?all=1'));
    await waitFor(() => expect(listhead()).toContain('전체 사전(원본 폐기 · V0 삭제 보관 제외)'));
    expect(search().value).toBe('');
  });
  it('[BH-dictionary-036] 종류 칩 — 종류별 전체 건수, 누르면 aria-pressed · 주소 kind · 그 종류만 요청', async () => {
    const s = server();
    renderApp('/dictionary?all=1', s.responder);
    const group = await screen.findByRole('group', { name: '종류' });
    await waitFor(() => expect(within(group).getByRole('button', { name: /^용어/ }).textContent).toBe('용어 1'));
    expect(within(group).getByRole('button', { name: /^전체/ }).textContent).toBe('전체 3');
    fireEvent.click(within(group).getByRole('button', { name: /^용어/ }));
    await waitFor(() => expect(last(listCalls(s)).kind).toBe('term'));
    expect(within(group).getByRole('button', { name: /^용어/ }).getAttribute('aria-pressed')).toBe('true');
    expect(location()).toBe('/dictionary?kind=term&all=1');
    await waitFor(() => expect(listhead()).toContain('1건 · 필터 결과'));
  });
  it('[BH-dictionary-037][BH-dictionary-038][BH-dictionary-047] 필터 팝오버 출처 — 공통을 끄면 src=org · 배지 1 · 조건 칩, 남은 하나를 끄려 하면 알림, ×로 지우면 [필터]로 포커스', async () => {
    const s = server();
    renderApp('/dictionary?all=1', s.responder);
    await waitFor(() => expect(listhead()).toContain('3건'));
    fireEvent.click(screen.getByRole('button', { name: '필터' }));
    const pop = screen.getByRole('dialog', { name: '상세 필터' });
    await waitFor(() => expect(document.activeElement).toBe(within(pop).getByRole('button', { name: '공통' })));
    fireEvent.click(within(pop).getByRole('button', { name: '공통' }));
    await waitFor(() => expect(last(listCalls(s)).src).toBe('org'));
    await waitFor(() => expect(location()).toBe('/dictionary?src=%EA%B8%B0%EA%B4%80&all=1'));
    expect(document.querySelector('#f-n')?.textContent).toBe('1');
    fireEvent.click(within(pop).getByRole('button', { name: '기관' }));
    expect(await screen.findByText('출처는 하나 이상 골라야 합니다')).toBeTruthy();
    expect(last(listCalls(s)).src).toBe('org');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(pop.className).not.toContain('open');
    fireEvent.click(screen.getByRole('button', { name: '출처: 기관 필터 지우기' }));
    await waitFor(() => expect(listCalls(s).at(-1)!.get('src')).toBeNull());
    await waitFor(() => expect(document.activeElement?.id).toBe('f-btn'));
  });
  it('[BH-dictionary-034] [검색 도움말] — 도움말 알림', async () => {
    renderApp('/dictionary?all=1', server().responder);
    fireEvent.click(await screen.findByRole('button', { name: '검색 도움말' }));
    expect(await screen.findByText('이름 · 영문약어 · 영문명 · 이음동의어 · 금칙어 · 과거 이름 · 초성(ㅅㅊㅁ)으로 찾습니다. 2글자 이하는 앞부분 일치.')).toBeTruthy();
  });
  it('[BH-dictionary-035] 검색칸 ↓는 첫 행으로, Enter는 첫 행 상세 · 행 ↑↓ 이동', async () => {
    const s = server();
    renderApp('/dictionary?all=1', s.responder);
    await waitFor(() => expect(rowsText()).toHaveLength(3));
    fireEvent.keyDown(search(), { key: 'ArrowDown' });
    const rows = document.querySelectorAll<HTMLElement>('#rows tr[data-id]');
    expect(document.activeElement).toBe(rows[0]);
    fireEvent.keyDown(rows[0]!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(rows[1]);
    fireEvent.keyDown(rows[1]!, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(rows[0]);
    fireEvent.keyDown(search(), { key: 'Enter' });
    await waitFor(() => expect(s.gets).toContain('term/T-1'));
  });
  it('[BH-dictionary-030] 많은 행(L-7) — 200건씩 받아 표 끝에 닿으면 nextCursor로 이어 받는다(앞 500건에서 자르지 않음)', async () => {
    const many = Array.from({ length: 450 }, (_, i) => searchItem({ id: `X-${i}`, name: `항목${i}` }));
    const s = server('tview', many); // 쪽 넘김만 본다 — 신청 권한이 있으면 머리 체크용으로 앞 500행을 미리 읽는다(TPG6F03-07)
    renderApp('/dictionary?all=1', s.responder);
    await waitFor(() => expect(loadedRows()).toBe(200));
    expect(listhead()).toContain('450건');
    act(() => ioCallbacks.at(-1)!());
    await waitFor(() => expect(loadedRows()).toBe(400));
    expect(last(listCalls(s)).cursor).toBe('200');
    // F-426: 이어 받은 구간으로 스크롤해 새 행이 실제로 그려지는지 · 순서까지
    expect(drawnFrom(200).slice(0, 5)).toEqual(['X-200', 'X-201', 'X-202', 'X-203', 'X-204'].map((x) => `term/${x}`));
    act(() => ioCallbacks.at(-1)!());
    await waitFor(() => expect(loadedRows()).toBe(450));
    expect(drawnFrom(420)).toEqual(Array.from({ length: 30 }, (_, i) => `term/X-${420 + i}`));
  });
});

describe('많은 행 — 검색어가 있을 때(D-032)', () => {
  it('[BH-dictionary-030][ST-R03] 검색어가 있으면 cursor 없이 page=2 · 3으로 이어 받는다', async () => {
    const many = Array.from({ length: 450 }, (_, i) => searchItem({ id: `X-${i}`, name: `고객${i}` }));
    const s = server('tview', many); // 쪽 넘김만 본다 — 신청 권한이 있으면 머리 체크용으로 앞 500행을 미리 읽는다(TPG6F03-07)
    renderApp('/dictionary?q=고객', s.responder);
    await waitFor(() => expect(loadedRows()).toBe(200));
    act(() => ioCallbacks.at(-1)!());
    await waitFor(() => expect(loadedRows()).toBe(400));
    expect(last(listCalls(s))).toEqual({ q: '고객', limit: '200', page: '2' });
    act(() => ioCallbacks.at(-1)!());
    await waitFor(() => expect(loadedRows()).toBe(450));
    expect(drawnFrom(420)).toEqual(Array.from({ length: 30 }, (_, i) => `term/X-${420 + i}`));
    expect(listCalls(s).some((x) => x.get('cursor'))).toBe(false);
    expect(document.querySelector('#rows tr.er.fail')).toBeNull();
  });
  it('[SC-18][ST-R03] 공통표준 코드 검색도 page로 이어 받는다', async () => {
    const many = Array.from({ length: 250 }, (_, i) => searchItem({ id: `C-${i}`, kind: 'code', src: 'common', name: `코드${i}` }));
    const s = server('tview', many); // 쪽 넘김만 본다 — 신청 권한이 있으면 머리 체크용으로 앞 500행을 미리 읽는다(TPG6F03-07)
    renderApp('/std-common?q=코드', s.responder);
    await waitFor(() => expect(loadedRows()).toBe(200));
    act(() => ioCallbacks.at(-1)!());
    await waitFor(() => expect(loadedRows()).toBe(250));
    expect(last(listCalls(s))).toEqual({ kind: 'code', src: 'common', limit: '200', q: '코드', match: 'list', page: '2' });
  });
});

describe('주소 복원(MD-36) · 상세(PN-11)', () => {
  it('[MD-36][BH-dictionary-052][BH-dictionary-060] 주소 q · kind · src · sel로 열면 같은 목록 · 상세가 열리고 다른 키는 남는다', async () => {
    const s = server();
    renderApp('/dictionary?q=고객번&kind=term&src=org&sel=term%2FT-1&as=lee', s.responder);
    await waitFor(() => expect(last(listCalls(s))).toEqual({ q: '고객번', kind: 'term', src: 'org', limit: '200' }));
    expect(search().value).toBe('고객번');
    await waitFor(() => expect(within(panel()).getByRole('heading', { name: '고객번호' })).toBeTruthy());
    await waitFor(() => expect(location()).toContain('as=lee'));
  });
  it('[BH-dictionary-060] 꼴이 틀리거나 없는 sel은 ‘찾을 수 없거나 볼 권한이 없습니다’ + [목록으로]', async () => {
    const s = server();
    renderApp('/dictionary?all=1&sel=%22%3E%3Cimg', s.responder);
    expect(await screen.findByText(/찾을 수 없거나 볼 권한이 없습니다/)).toBeTruthy();
    expect(s.gets).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: '목록으로' }));
    await waitFor(() => expect(location()).toBe('/dictionary?all=1'));
    cleanup();
    renderApp('/dictionary?all=1&sel=term%2FNOPE', s.responder);
    expect(await screen.findByText(/찾을 수 없거나 볼 권한이 없습니다/)).toBeTruthy();
  });
  it('[BH-dictionary-059][BH-dictionary-078][BH-dictionary-081][BH-dictionary-084] 행 클릭 → 상세(머리 · 기본 칸 · 탭 건수) · 행 선택 · 주소 sel', async () => {
    const s = server();
    renderApp('/dictionary?all=1', s.responder);
    await waitFor(() => expect(rowsText()).toHaveLength(3));
    fireEvent.click(document.querySelector('#rows tr[data-id="term/T-1"]')!);
    const p = await waitFor(() => {
      within(panel()).getByRole('heading', { name: '고객번호' });
      return panel();
    });
    await waitFor(() => expect(location()).toBe('/dictionary?all=1&sel=term%2FT-1'));
    expect(document.querySelector('#rows tr[data-id="term/T-1"]')!.className).toContain('sel');
    expect(p.textContent).toContain('기관용어유효');
    expect(p.textContent).toContain('CUST_NO · Customer Number · T-1');
    expect(p.textContent).toContain('도메인 / 형식번호V20');
    expect(within(p).getAllByRole('tab').map((t) => t.textContent)).toEqual(['이력 0', '연관 3', '사용처 0', '진행 중 신청 0']);
    expect(p.textContent).toContain('이력이 없습니다.');
    fireEvent.click(within(p).getByRole('tab', { name: '사용처 0' }));
    expect(p.textContent).toContain('저장된 작업 모델에서 쓰지 않습니다(안 씀).');
    fireEvent.click(within(p).getByRole('tab', { name: '진행 중 신청 0' }));
    expect(p.textContent).toContain('진행 중 신청이 없습니다.');
    fireEvent.click(within(p).getByRole('button', { name: '상세 닫기 — 항목은 그대로' }));
    await waitFor(() => expect(location()).toBe('/dictionary?all=1'));
    expect(document.querySelector('#pn-detail')).toBeNull();
  });
  it('[MD-23][ST-R10] 이력 탭 — 판마다 한 줄(.ev): 버전 · 변경 배지 · 시각 · 처리자 · 문서 링크, 바뀐 칸 이전 → 이후 표(목업 dictionary.html 377)', async () => {
    const H = [
      { docId: 'REQ-2', title: '설명 변경', op: 'change' as const, ver: 2, at: '2026-12-02T01:00:00.000Z', by: 'tda', byName: '이데이터', why: null, before: { name: '고객', description: '옛 설명' }, after: { name: '고객', description: '새 설명' } },
      { docId: 'REQ-1', title: '단어 추가', op: 'add' as const, ver: 1, at: '2026-12-01T01:00:00.000Z', by: 'tda', byName: '이데이터', why: null, before: null, after: { name: '고객', abbr: 'CUST' } },
    ];
    const s = fakeDict(fakeAuth(meOf('tda')), ITEMS, [detailOf('word', { id: 'W-1', name: '고객', abbr: 'CUST', ver: 2, history: H })]);
    renderApp('/dictionary?all=1&sel=word%2FW-1', s.responder);
    fireEvent.click(await screen.findByRole('tab', { name: '이력 2' }));
    const ev = panel().querySelectorAll('.tl .ev');
    expect(ev).toHaveLength(2);
    expect(ev[0]!.textContent).toContain('V2');
    expect(ev[0]!.textContent).toContain('변경');
    expect(ev[0]!.textContent).toContain('이데이터');
    expect(within(ev[0] as HTMLElement).getByRole('link', { name: 'REQ-2' }).getAttribute('href')).toBe('/approvals?doc=REQ-2');
    expect(within(ev[0] as HTMLElement).getByRole('table').textContent).toContain('옛 설명');
    expect(within(ev[0] as HTMLElement).getByRole('table').textContent).toContain('새 설명');
    expect(ev[1]!.textContent).toContain('V1');
    expect(ev[1]!.textContent).toContain('추가');
  });
  it('[BH-dictionary-085] 이력 탭 — 처리 사유(· 사유: …), 이전 값 빈 문자열은 ‘(빈 문자열)’ · NULL은 ‘(NULL)’로 구분(목업 dictionary.html 377, TPG6F37-03)', async () => {
    const H = [
      { docId: 'REQ-3', title: '설명 변경', op: 'change' as const, ver: 3, at: '2026-12-03T01:00:00.000Z', by: 'tda', byName: '이데이터', why: '표준 문구 맞춤',
        before: { name: '고객', description: '', eng: null, abbr: 'CUST' }, after: { name: '고객', description: '새 설명', eng: 'Customer', abbr: 'CUST_NO' } },
    ];
    const s = fakeDict(fakeAuth(meOf('tda')), ITEMS, [detailOf('word', { id: 'W-1', name: '고객', abbr: 'CUST', ver: 3, history: H })]);
    renderApp('/dictionary?all=1&sel=word%2FW-1', s.responder);
    fireEvent.click(await screen.findByRole('tab', { name: '이력 1' }));
    const ev = panel().querySelector('.tl .ev') as HTMLElement;
    expect(ev.querySelector('.caption.muted')!.textContent).toContain(' · 사유: 표준 문구 맞춤');
    const olds = [...ev.querySelectorAll('tbody tr')].map((tr) => [tr.children[0]!.textContent, tr.querySelector('.old-v')!.textContent]);
    expect(olds).toEqual(expect.arrayContaining([
      [expect.any(String), '(빈 문자열)'],
      [expect.any(String), '(NULL)'],
      [expect.any(String), 'CUST'],
    ]));
    expect(ev.textContent).not.toContain('(빈 값)');
  });
  it('[BH-dictionary-086] 이력 탭 — 버전의 [이 버전 엑셀] → 그 버전 엑셀 API를 받아 저장 + ‘{이름}_{버전}.xlsx — 그 버전의 값’ 알림, 실패는 오류 알림', async () => {
    const H = [
      { docId: 'REQ-2', title: '설명 변경', op: 'change' as const, ver: 2, at: '2026-12-02T01:00:00.000Z', by: 'tda', byName: '이데이터', why: null, before: { name: '고객', description: '옛 설명' }, after: { name: '고객', description: '새 설명' } },
      { docId: 'REQ-1', title: '단어 추가', op: 'add' as const, ver: 1, at: '2026-12-01T01:00:00.000Z', by: 'tda', byName: '이데이터', why: null, before: null, after: { name: '고객', abbr: 'CUST' } },
    ];
    const s = fakeDict(fakeAuth(meOf('tda')), ITEMS, [detailOf('word', { id: 'W-1', name: '고객', abbr: 'CUST', ver: 2, history: H })]);
    const got: string[] = [];
    let fail = false;
    const responder: typeof s.responder = (url, init) => {
      const p = new URL(url, 'http://x').pathname;
      if (!/\/versions\/\d+\/xlsx$/.test(p)) return s.responder(url, init);
      got.push(`${init.method ?? 'GET'} ${p}`);
      if (fail) return { status: 404, body: { code: 'NOT_FOUND', message: '요청을 처리하지 않았습니다. 찾는 대상이 없습니다' } };
      const ver = /versions\/(\d+)/.exec(p)![1];
      return new Response(new Blob(['PK']), { status: 200, headers: { 'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(`고객_V${ver}.xlsx`)}` } });
    };
    const created: Blob[] = [];
    const U = URL as unknown as Record<string, unknown>;
    U.createObjectURL = (b: Blob) => (created.push(b), 'blob:x');
    U.revokeObjectURL = () => {};
    const saved: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      saved.push(this.download);
    });
    try {
      renderApp('/dictionary?all=1&sel=word%2FW-1', responder);
      fireEvent.click(await screen.findByRole('tab', { name: '이력 2' }));
      const ev = panel().querySelectorAll<HTMLElement>('.tl .ev');
      expect(ev.length).toBe(2);
      expect(within(ev[1]!).getAllByRole('button', { name: '이 버전 엑셀' })).toHaveLength(1);
      fireEvent.click(within(ev[1]!).getByRole('button', { name: '이 버전 엑셀' }));
      expect(await screen.findByText('고객_V1.xlsx — 그 버전의 값')).toBeTruthy();
      expect(got).toEqual(['GET /api/v1/dictionary/word/W-1/versions/1/xlsx']);
      expect(saved).toEqual(['고객_V1.xlsx']);
      expect(created).toHaveLength(1);
      fail = true;
      fireEvent.click(within(ev[0]!).getByRole('button', { name: '이 버전 엑셀' }));
      expect(await screen.findByText(/이 버전 엑셀을 내려받지 못했습니다/)).toBeTruthy();
      expect(got[1]).toBe('GET /api/v1/dictionary/word/W-1/versions/2/xlsx');
      expect(saved).toEqual(['고객_V1.xlsx']);
    } finally {
      delete U.createObjectURL;
      delete U.revokeObjectURL;
      vi.restoreAllMocks();
    }
  });
  it('[BH-dictionary-087][BH-dictionary-088] 연관 탭 — 관계 · 항목, 이름을 누르면 그 항목 상세로', async () => {
    const s = server();
    renderApp('/dictionary?all=1&sel=term%2FT-1', s.responder);
    const tab = await screen.findByRole('tab', { name: '연관 3' });
    fireEvent.click(tab);
    await waitFor(() => expect(panel().textContent).toContain('구성 단어고객'));
    fireEvent.click(within(panel()).getByRole('link', { name: '고객' }));
    await waitFor(() => expect(s.gets).toContain('word/W-1'));
    await waitFor(() => expect(location()).toBe('/dictionary?all=1&sel=word%2FW-1'));
    await waitFor(() => expect(within(panel()).getByRole('heading', { name: '고객' })).toBeTruthy());
    expect(screen.getByRole('tab', { name: '이력 0' }).getAttribute('aria-selected')).toBe('true');
  });
  it('[BH-dictionary-080][BH-dictionary-082][BH-dictionary-083] 공통 행정표준코드 — 조회 전용 안내 · 행정표준코드 안내 · [원문 보기] · 코드값 표', async () => {
    renderApp('/dictionary?all=1&sel=code%2FC-1', server().responder);
    await screen.findByText('코드값');
    const p = panel();
    expect(p.textContent).toContain('공통 표준 — 조회 전용입니다. 기관에서 바꿀 수 없습니다.');
    expect(p.textContent).toContain('행정표준코드 · 소관기관 행정안전부 · 제정 3차');
    expect(within(p).getByRole('link', { name: '원문 보기' }).getAttribute('href')).toBe('/std-common?code=C-1');
    expect([...p.querySelectorAll('table.box tbody tr')].map((tr) => tr.textContent)).toEqual(['1남자1사용', '9기타3미사용']);
  });
  it('[PN-11][BH-dictionary-080] 상세 하단 — dict.request가 없으면(조회만 · 감리 · Admin) ‘조회 전용 — …’, 있으면(모델러 · DA) 안내 없이 버튼 자리', async () => {
    for (const id of ['tview', 'taud', 'tadm']) {
      renderApp('/dictionary?all=1&sel=term%2FT-1', server(id).responder);
      expect(await screen.findByText('조회 전용 — 사전 품의(변경 · 사용 중지 · 삭제 · 복사해서 신규)는 모델러 · DA만 올릴 수 있습니다'), id).toBeTruthy();
      cleanup();
    }
    for (const id of ['tmod', 'tda']) {
      renderApp('/dictionary?all=1&sel=term%2FT-1', server(id).responder);
      await waitFor(() => expect(within(panel()).getByRole('heading', { name: '고객번호' })).toBeTruthy());
      expect(panel().textContent, id).not.toContain('조회 전용');
      expect(panel().querySelector('[data-slot="request"]'), id).toBeTruthy();
      cleanup();
      renderApp('/dictionary?all=1&sel=code%2FC-1', server(id).responder);
      expect(await screen.findByText('공통 표준은 신청할 수 없습니다'), id).toBeTruthy();
      cleanup();
    }
  });
});

describe('오류 갈래 — 공통 오류 처리', () => {
  it('[SC-10] 400 깨진 cursor(이어 받기) — 이어 받기 실패 행 + [다시 시도](첫 쪽부터), 받은 행은 그대로', async () => {
    const many = Array.from({ length: 250 }, (_, i) => searchItem({ id: `X-${i}`, name: `항목${i}` }));
    const s = server('tview', many); // 쪽 넘김만 본다 — 신청 권한이 있으면 머리 체크용으로 앞 500행을 미리 읽는다(TPG6F03-07)
    renderApp('/dictionary?all=1', s.responder);
    await waitFor(() => expect(loadedRows()).toBe(200));
    s.queue.search = [{ status: 400, body: { code: 'VALIDATION_MALFORMED', message: '검색하지 않았습니다. 목록 위치(cursor)를 읽을 수 없습니다. 처음 쪽부터 다시 검색하세요', field: 'cursor' } }];
    act(() => ioCallbacks.at(-1)!());
    await waitFor(() => expect(document.querySelector('#rows tr.er.fail')).toBeTruthy());
    expect(document.querySelector('#rows tr.er.fail')!.textContent).toContain('불러오지 못했습니다');
    expect(loadedRows()).toBe(200);
    fireEvent.click(within(document.querySelector('#rows tr.er.fail') as HTMLElement).getByRole('button', { name: '다시 시도' }));
    // TP2103-02: 400 뒤에는 첫 쪽부터 다시(cursor 없음) — 받은 첫 쪽 행은 그대로, 다시 표 끝에 닿으면 이어 받는다
    await waitFor(() => expect(document.querySelector('#rows tr.er.fail')).toBeNull());
    expect(last(listCalls(s)).cursor).toBeUndefined();
    expect(loadedRows()).toBe(200);
    act(() => ioCallbacks.at(-1)!());
    await waitFor(() => expect(loadedRows()).toBe(250));
  });
  it('[TP2103-02][L-6] 깨진 cursor를 서버가 계속 거부해도 [다시 시도]는 필터를 둔 채 첫 쪽(cursor 없음)부터 다시 받는다', async () => {
    const many = Array.from({ length: 250 }, (_, i) => searchItem({ id: `X-${i}`, kind: 'word', name: `항목${i}` }));
    const s = server('tview', many); // 쪽 넘김만 본다 — 신청 권한이 있으면 머리 체크용으로 앞 500행을 미리 읽는다(TPG6F03-07)
    const { responder, bad } = badCursor(s);
    renderApp('/dictionary?all=1&kind=word', responder);
    await waitFor(() => expect(loadedRows()).toBe(200));
    act(() => ioCallbacks.at(-1)!());
    await waitFor(() => expect(document.querySelector('#rows tr.er.fail')).toBeTruthy());
    expect(bad()).toBe(1);
    const before = listCalls(s).length;
    fireEvent.click(within(document.querySelector('#rows tr.er.fail') as HTMLElement).getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(listCalls(s).length).toBeGreaterThan(before));
    const again = Object.fromEntries(listCalls(s)[before]!.entries());
    expect(again.cursor).toBeUndefined();
    expect(again.kind).toBe('word');
    await waitFor(() => expect(document.querySelector('#rows tr.er.fail')).toBeNull());
    expect(loadedRows()).toBe(200);
    expect(bad()).toBe(1);
    // 주소 다시 쓰기(키 순서)는 효과에서 — 부하에서 늦을 수 있어 기다린다(F-370)
    await waitFor(() => expect(location()).toBe('/dictionary?kind=word&all=1'));
    act(() => ioCallbacks.at(-1)!());
    await waitFor(() => expect(loadedRows()).toBe(250));
    expect(bad()).toBe(1);
  });
  it('[TP2103-02][SC-18] 공통표준 코드 — 깨진 cursor 400 뒤 [다시 시도]는 첫 쪽부터', async () => {
    const many = Array.from({ length: 250 }, (_, i) => searchItem({ id: `C-${i}`, kind: 'code', src: 'common', name: `코드${i}` }));
    const s = server('tview', many); // 쪽 넘김만 본다 — 신청 권한이 있으면 머리 체크용으로 앞 500행을 미리 읽는다(TPG6F03-07)
    const { responder, bad } = badCursor(s);
    renderApp('/std-common', responder);
    await waitFor(() => expect(loadedRows()).toBe(200));
    act(() => ioCallbacks.at(-1)!());
    await waitFor(() => expect(document.querySelector('#rows tr.er.fail')).toBeTruthy());
    const before = listCalls(s).length;
    fireEvent.click(within(document.querySelector('#rows tr.er.fail') as HTMLElement).getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(listCalls(s).length).toBeGreaterThan(before));
    expect(listCalls(s)[before]!.get('cursor')).toBeNull();
    await waitFor(() => expect(document.querySelector('#rows tr.er.fail')).toBeNull());
    expect(bad()).toBe(1);
    act(() => ioCallbacks.at(-1)!());
    await waitFor(() => expect(loadedRows()).toBe(250));
  });
  it.each([
    ['사전', '/dictionary?all=1', (i: number) => searchItem({ id: `X-${i}`, name: `항목${i}` })],
    ['공통표준', '/std-common', (i: number) => searchItem({ id: `C-${i}`, kind: 'code', src: 'common', name: `코드${i}` })],
  ] as const)('[TP2103-R1-01] %s — 400 뒤 첫 쪽을 다시 받는 동안 표 끝에 닿아도 깨진 cursor를 다시 보내지 않고 첫 쪽이 그려진다', async (_n, path, mk) => {
    const s = server('tview', Array.from({ length: 250 }, (_, i) => mk(i))); // 쪽 넘김만 본다(TPG6F03-07 — 신청 권한이 있으면 앞 500행을 미리 읽음)
    const { responder, bad, release } = badCursor(s, true);
    renderApp(path, responder);
    await waitFor(() => expect(loadedRows()).toBe(200));
    act(() => ioCallbacks.at(-1)!());
    await waitFor(() => expect(document.querySelector('#rows tr.er.fail')).toBeTruthy());
    const before = listCalls(s).length;
    fireEvent.click(within(document.querySelector('#rows tr.er.fail') as HTMLElement).getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(document.querySelector('#rows tr.er.fail')).toBeNull());
    // 첫 쪽 응답이 늦는 동안 표 끝 감시가 불려도 이어 받기(옛 BAD cursor)는 나가지 않는다
    await act(async () => {
      for (const f of [...ioCallbacks]) f();
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(bad()).toBe(1);
    expect(listCalls(s).slice(before).every((x) => !x.get('cursor'))).toBe(true);
    await act(async () => release());
    await waitFor(() => expect(loadedRows()).toBe(200));
    expect(document.querySelector('#rows tr.er.fail')).toBeNull();
    expect(bad()).toBe(1);
    // 첫 쪽이 그려진 뒤에는 새 cursor로 이어 받는다
    await waitFor(() => expect(ioCallbacks.length).toBeGreaterThan(0));
    act(() => ioCallbacks.at(-1)!());
    await waitFor(() => expect(loadedRows()).toBe(250));
    expect(bad()).toBe(1);
  });
  it('[SC-10] 첫 쪽 네트워크 실패 — ‘불러오지 못했습니다’ + [다시 시도] → 다시 받으면 목록', async () => {
    const s = server();
    s.queue.search = ['network', 'network', 'network', 'network', 'network', 'network', 'network'];
    renderApp('/dictionary?all=1', s.responder);
    const fail = await waitFor(() => {
      const el = document.querySelector('#rows tr.er.fail');
      if (!el) throw new Error('없음');
      return el as HTMLElement;
    });
    expect(fail.textContent).toContain('불러오지 못했습니다');
    s.queue.search = [];
    fireEvent.click(within(fail).getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(rowsText()).toHaveLength(3));
  });
  it('[SC-10] 401 세션 만료 → /login(expired) · 403 임시 비밀번호 → /login', async () => {
    const s = server();
    s.queue.search = [{ status: 401, body: { code: 'SESSION_EXPIRED', message: '요청을 처리하지 않았습니다. 세션이 만료됐습니다. 다시 로그인하세요' } }];
    renderApp('/dictionary?all=1', s.responder);
    await waitFor(() => expect(location()).toMatch(/^\/login\?.*expired=1/));
    cleanup();
    const s2 = server();
    s2.queue.search = [{ status: 403, body: { code: 'SESSION_PASSWORD_CHANGE_REQUIRED', message: '요청을 처리하지 않았습니다. 임시 비밀번호로 로그인했습니다. 새 비밀번호를 먼저 정하세요' } }];
    renderApp('/dictionary?all=1', s2.responder);
    await waitFor(() => expect(location()).toMatch(/^\/login/));
  });
  it('[PN-11] 상세 500 — 실패 문구 + [다시 시도]', async () => {
    const s = server();
    s.queue.item = [{ status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } }];
    renderApp('/dictionary?all=1&sel=term%2FT-1', s.responder);
    const retry = await screen.findByRole('button', { name: '다시 시도' });
    expect(panel().textContent).toContain('불러오지 못했습니다');
    fireEvent.click(retry);
    await waitFor(() => expect(within(panel()).getByRole('heading', { name: '고객번호' })).toBeTruthy());
  });
});

describe('저장한 검색(MD-36 · BH-dictionary-053 ~ 057)', () => {
  it('[F-340][BH-dictionary-053] 처음엔 닫힌 버튼(메뉴 숨김 · aria-expanded=false) · 누르면 열림 · Esc / 바깥 클릭 → 닫힘 · 포커스 버튼으로', async () => {
    renderApp('/dictionary?all=1', server().responder);
    const btn = await screen.findByRole('button', { name: '저장한 검색' });
    const menu = document.querySelector('#ss-menu') as HTMLElement;
    expect(btn.getAttribute('aria-haspopup')).toBe('true');
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    expect(menu.getAttribute('role')).toBe('menu');
    expect(menu.hidden).toBe(true);
    expect(menu.className).not.toContain('open');
    expect(screen.queryByRole('textbox', { name: '저장할 검색 이름' })).toBeNull();
    expect(btn.querySelector('svg')).not.toBeNull();
    expect(screen.getByRole('button', { name: '필터' }).querySelector('svg')).not.toBeNull();
    // 누르면 열림
    fireEvent.click(btn);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    expect(menu.hidden).toBe(false);
    expect(menu.className).toContain('open');
    expect(screen.getByRole('textbox', { name: '저장할 검색 이름' })).toBeTruthy();
    // Esc → 닫힘 · 포커스 버튼
    (document.querySelector('#ss-name') as HTMLElement).focus();
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(btn.getAttribute('aria-expanded')).toBe('false'));
    expect(menu.hidden).toBe(true);
    expect(document.activeElement).toBe(btn);
    // 다시 열고 바깥 클릭 → 닫힘 · 포커스 버튼
    fireEvent.click(btn);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    btn.blur();
    realClick(document.querySelector('#lh') as HTMLElement);
    await waitFor(() => expect(btn.getAttribute('aria-expanded')).toBe('false'));
    expect(menu.hidden).toBe(true);
    expect(document.activeElement).toBe(btn);
  });
  // 브라우저 기본 동작 흉내(userEvent.click과 같은 순서): mousedown → 포커스 이동(못 받으면 본문) → mouseup → click
  const realClick = (el: HTMLElement) => {
    fireEvent.mouseDown(el);
    const f = el.closest<HTMLElement>('button, input, select, textarea, a[href], [tabindex]');
    if (f) f.focus();
    else (document.activeElement as HTMLElement | null)?.blur();
    fireEvent.mouseUp(el);
    fireEvent.click(el);
  };
  it('[TP2103b-01] 바깥 버튼 클릭 → 닫힘 · 포커스는 그 버튼 / 포커스 못 받는 제목 클릭 → 닫힘 · 포커스 [저장한 검색]', async () => {
    renderApp('/dictionary?all=1', server().responder);
    const btn = await screen.findByRole('button', { name: '저장한 검색' });
    const menu = document.querySelector('#ss-menu') as HTMLElement;
    const other = screen.getByRole('button', { name: '검색 도움말' });
    fireEvent.click(btn);
    (document.querySelector('#ss-name') as HTMLElement).focus();
    realClick(other);
    await waitFor(() => expect(btn.getAttribute('aria-expanded')).toBe('false'));
    expect(menu.hidden).toBe(true);
    expect(document.activeElement).toBe(other);
    // 포커스 못 받는 제목: 본문으로 풀린 포커스를 [저장한 검색]으로
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(btn);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    (document.querySelector('#ss-name') as HTMLElement).focus();
    realClick(document.querySelector('#lh') as HTMLElement);
    await waitFor(() => expect(btn.getAttribute('aria-expanded')).toBe('false'));
    await waitFor(() => expect(document.activeElement).toBe(btn));
  });
  it('[TP2103b-01] 키보드(Tab → Enter)로 바깥 컨트롤 활성화 → 닫힘 · 포커스 그 컨트롤 / mousedown만으로는 닫히지 않음', async () => {
    renderApp('/dictionary?all=1', server().responder);
    const btn = await screen.findByRole('button', { name: '저장한 검색' });
    const other = screen.getByRole('button', { name: '검색 도움말' });
    fireEvent.click(btn);
    // mousedown만(끌기 시작 등)으로는 닫지 않는다 — 목업은 click
    fireEvent.mouseDown(document.querySelector('#lh') as HTMLElement);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    // Tab으로 바깥 버튼에 포커스 → Enter(버튼 기본 동작 = click)
    other.focus();
    fireEvent.keyDown(other, { key: 'Enter' });
    fireEvent.click(other, { detail: 0 });
    await waitFor(() => expect(btn.getAttribute('aria-expanded')).toBe('false'));
    await waitFor(() => expect(document.activeElement).toBe(other));
  });
  it('[BH-dictionary-053] 조건이 없으면 이름 칸 · [저장]이 흐리고 ‘저장할 조건이 없습니다’', async () => {
    renderApp('/dictionary?all=1', server().responder);
    fireEvent.click(await screen.findByRole('button', { name: '저장한 검색' }));
    const add = document.querySelector('#ss-add') as HTMLButtonElement;
    expect(add.disabled).toBe(true);
    expect(add.title).toBe('저장할 조건이 없습니다');
    expect((document.querySelector('#ss-name') as HTMLInputElement).disabled).toBe(true);
  });
  it('[BH-dictionary-054][BH-dictionary-055][BH-dictionary-057][MD-36] 저장 → 사용자별 저장소 · 알림 · 맨 위 · 20개 상한, 이름 클릭은 그 조건으로, [지우기]는 빠짐', async () => {
    localStorage.setItem(savedKey('tda'), JSON.stringify(Array.from({ length: SAVED_MAX }, (_, i) => ({ name: `옛${i}`, c: { kind: 'word' } }))));
    const s = server();
    renderApp('/dictionary?q=고객번&kind=term', s.responder);
    fireEvent.click(await screen.findByRole('button', { name: '저장한 검색' }));
    fireEvent.change(screen.getByRole('textbox', { name: '저장할 검색 이름' }), { target: { value: '내 용어' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByText('검색 ‘내 용어’를 저장했습니다')).toBeTruthy();
    const stored = JSON.parse(localStorage.getItem(savedKey('tda'))!) as Array<{ name: string; c: Record<string, string> }>;
    expect(stored).toHaveLength(SAVED_MAX);
    expect(stored[0]).toEqual({ name: '내 용어', c: { q: '고객번', kind: 'term' } });
    expect(localStorage.getItem(savedKey('tmod'))).toBeNull();
    const menu = document.querySelector('#ss-menu') as HTMLElement;
    expect(menu.textContent).toContain('내 용어 · 2개 조건');
    fireEvent.click(within(menu).getByRole('button', { name: '옛0 지우기' }));
    expect(JSON.parse(localStorage.getItem(savedKey('tda'))!)).toHaveLength(SAVED_MAX - 1);
    fireEvent.click(within(menu).getByRole('button', { name: /^옛1 ?·/ }));
    await waitFor(() => expect(last(listCalls(s))).toEqual({ kind: 'word', limit: '200' }));
    expect(search().value).toBe('');
    expect(menu.className).not.toContain('open');
  });
  it('[BH-dictionary-056] [링크] — 조건 주소를 클립보드에 복사하고 알림', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    localStorage.setItem(savedKey('tda'), JSON.stringify([{ name: '코드', c: { kind: 'code' } }]));
    renderApp('/dictionary?all=1', server().responder);
    fireEvent.click(await screen.findByRole('button', { name: '저장한 검색' }));
    fireEvent.click(screen.getByRole('button', { name: '코드 링크 복사' }));
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/dictionary?kind=code`);
    expect(await screen.findByText('검색 링크를 복사했습니다 — 같은 조건으로 열립니다')).toBeTruthy();
  });
});

describe('빈 사전 안내(BH-dictionary-211)', () => {
  it('[BH-dictionary-211] 기관 항목이 0건이면 안내 + [엑셀로 초기 적재], 결과 줄은 ‘기관 사전이 비어 있어 공통표준만 보입니다’', async () => {
    const s = server('tda', [ITEMS[2]!]);
    renderApp('/dictionary?all=1', s.responder);
    expect(await screen.findByText('기관 사전이 비어 있습니다')).toBeTruthy();
    expect(screen.getByRole('link', { name: '엑셀로 초기 적재' }).getAttribute('href')).toBe('/excel-import?mode=init');
    await waitFor(() => expect(listhead()).toContain('기관 사전이 비어 있어 공통표준만 보입니다'));
    expect(document.body.textContent).toContain('공통표준 8차(2025.11) 전체 16,648건');
  });
});

describe('SC-18 공통표준 보기', () => {
  it('[SC-18][BH-std-common-001][BH-std-common-002][BH-std-common-051] 머리 배지 · 현재 판 카드 · [사전에서 공통 항목 보기]', async () => {
    renderApp('/std-common', server().responder);
    await waitFor(() => expect(document.querySelector('#sum')?.textContent).toBe('공통표준 8차(2025.11)'));
    const card = document.querySelector('#ed-card')!.textContent!;
    expect(card).toContain('공공데이터 공통표준 8차(2025.11)');
    expect(card).toContain('단어 3,284');
    expect(card).toContain('행정안전부 배포 원문을 시스템이 적재한 판입니다');
    expect(screen.getByRole('link', { name: '사전에서 공통 항목 보기' }).getAttribute('href')).toBe('/dictionary?src=공통');
  });
  it('[BH-std-common-001] [사전에서 공통 항목 보기] → 사전이 출처 공통으로 열린다', async () => {
    const s = server();
    renderApp('/std-common', s.responder);
    fireEvent.click(await screen.findByRole('link', { name: '사전에서 공통 항목 보기' }));
    await waitFor(() => expect(last(listCalls(s))).toEqual({ src: 'common', limit: '200' }));
  });
  it('[BH-std-common-004][BH-std-common-005][BH-std-common-008][BH-std-common-009] 행정표준코드 목록 — kind=code · src=common, 검색 · 결과 줄 · 빈 결과', async () => {
    const s = server();
    renderApp('/std-common', s.responder);
    await waitFor(() => expect(document.querySelector('#lh')?.textContent).toBe('행정표준코드 1종'));
    expect(last(listCalls(s))).toEqual({ kind: 'code', src: 'common', limit: '200' });
    expect(rowsText()[0]).toBe('성별코드SEX_CD————');
    fireEvent.change(screen.getByRole('searchbox', { name: '코드명 · 영문 · 연결 용어 검색' }), { target: { value: '없는코드' } });
    await waitFor(() => expect(last(listCalls(s)).q).toBe('없는코드'));
    expect(await screen.findByText('필터에 맞는 행정표준코드가 없습니다')).toBeTruthy();
    await waitFor(() => expect(document.querySelector('#lh')?.textContent).toContain('1종 중 0종'));
    fireEvent.click(screen.getAllByRole('button', { name: '모두 지우기' })[0]!);
    await waitFor(() => expect(document.querySelector('#lh')?.textContent).toBe('행정표준코드 1종'));
  });
  it('[SC-18][BH-std-common-010][BH-std-common-011][BH-std-common-013] 코드 상세 — 행 클릭 · 주소 sel · 코드값 표 · 연결 용어, [× 닫기]로 sel 지움 · ?code= 별칭', async () => {
    const s = server();
    renderApp('/std-common', s.responder);
    await waitFor(() => expect(rowsText()).toHaveLength(1));
    fireEvent.click(document.querySelector('#rows tr[data-id="C-1"]')!);
    const p = await waitFor(() => {
      const el = document.querySelector('#pn-code');
      if (!el || !el.textContent?.includes('성별코드')) throw new Error('없음');
      return el as HTMLElement;
    });
    await waitFor(() => expect(location()).toBe('/std-common?sel=C-1'));
    expect(p.textContent).toContain('공통행정표준코드');
    expect(p.textContent).toContain('소관기관행정안전부');
    expect([...p.querySelectorAll('table tbody tr')].map((tr) => tr.textContent)).toEqual(['1남자1사용', '9기타3미사용']);
    expect(p.textContent).toContain('연결된 용어가 없습니다.');
    fireEvent.click(within(p).getByRole('button', { name: '상세 닫기 — 코드는 그대로' }));
    await waitFor(() => expect(location()).toBe('/std-common'));
    cleanup();
    const s2 = server();
    renderApp('/std-common?code=C-1', s2.responder);
    await waitFor(() => expect(s2.gets).toContain('code/C-1'));
    await waitFor(() => expect(location()).toBe('/std-common?sel=C-1'));
  });
  it('[BH-std-common-012] 원문 일부 코드 — ‘소관기관 원본으로 보완 필요’ 경고', async () => {
    const auth = fakeAuth(meOf('tda'));
    const d = detailOf('code', { id: 'C-1' });
    const s = fakeDict(auth, ITEMS, [{ ...d, code: { ...d.code!, partial: true } }]);
    renderApp('/std-common?sel=C-1', s.responder);
    expect(await screen.findByText('소관기관 원본으로 보완 필요')).toBeTruthy();
    expect(document.querySelector('#pn-code')!.textContent).toContain('소관기관(행정안전부) 원본으로 코드값을 채우는 변경 신청을 올리세요');
  });
  it('[BH-std-common-015][PN-11] 공통표준 신청 권한이 없으면(조회만) ‘조회 전용 — 공통표준 보완은 DA · Admin만 담을 수 있습니다’, DA는 안내 없음', async () => {
    renderApp('/std-common?sel=C-1', server('tview').responder);
    expect(await screen.findByText('조회 전용 — 공통표준 보완은 DA · Admin만 담을 수 있습니다')).toBeTruthy();
    cleanup();
    renderApp('/std-common?sel=C-1', server('tda').responder);
    await waitFor(() => expect(document.querySelector('#pn-code')?.textContent).toContain('성별코드'));
    expect(document.querySelector('#pn-code')!.textContent).not.toContain('조회 전용');
  });
  it('[BH-std-common-003][BH-std-common-050][BH-std-common-053] 탭 — ?tab=hist면 적재 이력(초기 적재 · 보관 판), 탭 건수, 새 판 반영은 조회만에게 읽기 안내', async () => {
    const auth = fakeAuth(meOf('tview'));
    const s = fakeDict(auth, ITEMS, DETAILS, [commonEdition({ ver: '2026.05', round: 9, current: true, loadedAt: '2026-05-20T00:00:00Z' }), commonEdition({ current: false })]);
    renderApp('/std-common?tab=hist', s.responder);
    await waitFor(() => expect(screen.getByRole('tab', { name: '적재 이력 2' }).getAttribute('aria-selected')).toBe('true'));
    expect([...document.querySelectorAll('#h-rows tr')].map((tr) => tr.textContent)).toEqual([
      '9차(2026.05)새 판 반영—현재 판2026-05-20—단어 3,284 · 용어 13,176 · 도메인 129 ',
      '8차(2025.11)초기 적재—이전 판2025-11-30시스템단어 3,284 · 용어 13,176 · 도메인 129 · 행정표준코드 59 ',
    ]);
    expect(document.querySelector('#ed-card')!.textContent).toContain('이전 판 8차(2025.11)(적재 이력에 보관)');
    fireEvent.click(screen.getByRole('tab', { name: '새 판 반영' }));
    await waitFor(() => expect(location()).toBe('/std-common?tab=new'));
    expect(document.body.textContent).toContain('공통표준 새 판 신청은 DA · Admin만 작성합니다(지금 시험 조회만) — 내용은 읽기만 할 수 있습니다');
    fireEvent.click(screen.getByRole('tab', { name: /^행정표준코드/ }));
    await waitFor(() => expect(location()).toBe('/std-common'));
    await waitFor(() => expect(screen.getByRole('tab', { name: /^행정표준코드/ }).textContent).toBe('행정표준코드 1'));
  });
  it('[SC-18] 목록 401 → /login', async () => {
    const s = server();
    s.queue.search = [{ status: 401, body: { code: 'AUTH_REQUIRED', message: '요청을 처리하지 않았습니다. 로그인이 필요합니다. 로그인한 뒤 다시 시도하세요' } }];
    renderApp('/std-common', s.responder);
    await waitFor(() => expect(location()).toMatch(/^\/login/));
  });
});

describe('TP2103-01 같은 경로의 주소 → 화면 상태', () => {
  it('[TP2103-01][L-3] 같은 경로에서 주소만 바뀌면(링크 · 주소 창) 검색어 · 칩 · 상세가 새 주소를 따른다', async () => {
    const s = server();
    const { go } = renderApp('/dictionary?q=고객', s.responder);
    await waitFor(() => expect(last(listCalls(s)).q).toBe('고객'));
    go('/dictionary?q=성별&kind=code&sel=code/C-1');
    await waitFor(() => expect(search().value).toBe('성별'));
    await waitFor(() => expect(last(listCalls(s))).toMatchObject({ q: '성별', kind: 'code' }));
    expect(within(screen.getByRole('group', { name: '종류' })).getByRole('button', { name: /^코드/ }).getAttribute('aria-pressed')).toBe('true');
    await waitFor(() => expect(s.gets).toContain('code/C-1'));
    await waitFor(() => expect(panel()?.textContent ?? '').toContain('성별코드'));
    await waitFor(() => expect(location()).toBe('/dictionary?q=%EC%84%B1%EB%B3%84&kind=code&sel=code%2FC-1'));
  });
  it('[TP2103-01][L-3] 뒤로 · 앞으로 가기 — 앞 주소의 검색어 · 칩 · 선택을 되살리고 주소를 다시 덮어쓰지 않는다', async () => {
    const s = server();
    const { go } = renderApp('/dictionary?q=고객&sel=term/T-1', s.responder);
    await waitFor(() => expect(s.gets).toContain('term/T-1'));
    go('/dictionary?all=1&kind=word');
    await waitFor(() => expect(search().value).toBe(''));
    await waitFor(() => expect(last(listCalls(s))).toEqual({ kind: 'word', limit: '200' }));
    go(-1);
    await waitFor(() => expect(search().value).toBe('고객'));
    await waitFor(() => expect(last(listCalls(s)).q).toBe('고객'));
    expect(last(listCalls(s)).kind).toBeUndefined();
    await waitFor(() => expect(document.querySelector('#rows tr.sel')?.getAttribute('data-id')).toBe('term/T-1'));
    await waitFor(() => expect(location()).toBe('/dictionary?q=%EA%B3%A0%EA%B0%9D&sel=term%2FT-1'));
    go(1);
    await waitFor(() => expect(last(listCalls(s))).toEqual({ kind: 'word', limit: '200' }));
    expect(search().value).toBe('');
    expect(location()).toBe('/dictionary?kind=word&all=1');
  });
  it('[TP2103-01][L-3] 같은 경로에서 src만 바뀌어도 출처 조건을 되살린다', async () => {
    const s = server();
    const { go } = renderApp('/dictionary?all=1', s.responder);
    await waitFor(() => expect(last(listCalls(s))).toEqual({ limit: '200' }));
    go('/dictionary?all=1&src=org');
    await waitFor(() => expect(last(listCalls(s))).toMatchObject({ src: 'org' }));
    go('/dictionary?all=1');
    await waitFor(() => expect(last(listCalls(s)).src).toBeUndefined());
    await waitFor(() => expect(location()).toBe('/dictionary?all=1'));
  });
  it('[TP2103-01][L-3] 주소 정규화(별칭 · 빈 값 정리)는 replace — 기록을 쌓지 않아 뒤로 가기 한 번에 앞 화면으로', async () => {
    const s = server();
    const { go, router } = renderApp('/dictionary?q=고객', s.responder);
    await waitFor(() => expect(last(listCalls(s)).q).toBe('고객'));
    go('/dictionary?q=%20%EC%84%B1%EB%B3%84%20&kind=code&x=1');
    await waitFor(() => expect(last(listCalls(s))).toMatchObject({ q: '성별', kind: 'code' }));
    await waitFor(() => expect(location()).not.toContain('%20'));
    expect(new URLSearchParams(location().split('?')[1])).toEqual(new URLSearchParams({ x: '1', q: '성별', kind: 'code' }));
    expect(router.state.historyAction).toBe('REPLACE');
    go(-1);
    await waitFor(() => expect(location()).toBe('/dictionary?q=%EA%B3%A0%EA%B0%9D'));
    await waitFor(() => expect(search().value).toBe('고객'));
  });
});

describe('TP2103-R1-02 공통표준 같은 경로의 주소 → 화면 상태', () => {
  it('[TP2103-R1-02][L-3] 같은 경로에서 tab · q · sel 주소가 바뀌면 화면이 따르고, 뒤로 가기도 되살린다', async () => {
    const s = server('tda');
    const { go } = renderApp('/std-common', s.responder);
    await waitFor(() => expect(listCalls(s).length).toBeGreaterThan(0));
    go('/std-common?q=성별&sel=C-1');
    await waitFor(() => expect(last(listCalls(s)).q).toBe('성별'));
    await waitFor(() => expect(s.gets).toContain('code/C-1'));
    await waitFor(() => expect(location()).toBe('/std-common?q=%EC%84%B1%EB%B3%84&sel=C-1'));
    go('/std-common?tab=hist');
    await waitFor(() => expect(screen.getByRole('tab', { name: /적재 이력/ }).getAttribute('aria-selected')).toBe('true'));
    await waitFor(() => expect(location()).toBe('/std-common?tab=hist'));
    go(-1);
    await waitFor(() => expect(screen.getByRole('tab', { name: /행정표준코드/ }).getAttribute('aria-selected')).toBe('true'));
    await waitFor(() => expect(last(listCalls(s)).q).toBe('성별'));
    await waitFor(() => expect(location()).toBe('/std-common?q=%EC%84%B1%EB%B3%84&sel=C-1'));
  });
});
