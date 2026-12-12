// @vitest-environment jsdom
// 사전 [내려받기 ▾] 편집용 엑셀(T-P3-107 · 07 E1) — 가짜 서버(계약 조각 dict-batch.openapi.json dictExportsCreate 응답 모양: 파일 + Content-Disposition + X-Baseline-Id).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { DictSearchItem } from '@neodb/api-client';
import { renderApp } from './render';
import { fakeAuth } from './authServer';
import { denyTextOf, meOf } from './fixtures';
import { fakeDict, searchItem } from './dictServer';
import { exportKindOf } from '../src/pages/dictionary/exportPort';
import { filterNote } from '../src/pages/dictionary/DownloadMenu';

configure({ asyncUtilTimeout: 4000 });

const ITEMS: DictSearchItem[] = [
  searchItem({ id: 'T-1', kind: 'term', name: '고객번호', abbr: 'CUST_NO' }),
  searchItem({ id: 'W-1', kind: 'word', name: '고객', abbr: 'CUST' }),
  searchItem({ id: 'C-1', kind: 'code', src: 'common', name: '성별코드', abbr: 'SEX_CD' }),
];

type Sent = { url: string; body: Record<string, unknown>; headers: Headers };
/** 편집용 내려받기는 같은 출처 fetch(exportPort)라 전역 fetch를 바꿔 받는다 */
function exportServer(reply: (b: Record<string, unknown>) => Response) {
  const sent: Sent[] = [];
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    sent.push({ url: String(input), body, headers: new Headers(init.headers) });
    return reply(body);
  });
  return sent;
}
const fileReply = (name: string, bl: string | null) => () =>
  new Response(new Blob(['PK']), { status: 200, headers: { 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}`, ...(bl ? { 'x-baseline-id': bl } : {}) } });

const toastText = () => [...document.querySelectorAll('.toast .tx')].map((t) => t.textContent ?? '').join(' | ');
const dlBtn = () => screen.getByRole('button', { name: '내려받기' });
const item = (re: RegExp) => within(document.querySelector('#dl-menu') as HTMLElement).getByRole('menuitem', { name: re });
let click: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('IntersectionObserver', class {
    observe() {}
    disconnect() {}
    unobserve() {}
  });
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
  click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  click.mockRestore();
  vi.unstubAllGlobals();
});

async function open(id: string, path = '/dictionary') {
  const f = fakeDict(fakeAuth(meOf(id)), ITEMS);
  renderApp(path, f.responder, undefined, undefined, { appApi: true });
  await waitFor(() => expect(dlBtn()).toBeTruthy());
  fireEvent.click(dlBtn());
  await waitFor(() => expect(document.querySelector('#dl-n')!.textContent).not.toBe(''));
  return f;
}

describe('[MS-dictionary-3] 사전 [내려받기 ▾] — 편집용 엑셀', () => {
  it('[MS-dictionary-3] 조회만 계정(tview, dict.view)도 [내려받기] — 메뉴 세 항목 · 건수 안내 · 열면 첫 항목에 포커스', async () => {
    exportServer(fileReply('x.xlsx', null));
    await open('tview');
    expect(dlBtn().getAttribute('aria-expanded')).toBe('true');
    const menu = document.querySelector('#dl-menu') as HTMLElement;
    expect([...menu.querySelectorAll('[role=menuitem] b')].map((b) => b.textContent)).toEqual(['편집용 엑셀 — 현재 검색 결과', '편집용 엑셀 — 기관 사전 전체', '빈 양식']);
    expect(document.querySelector('#dl-n')!.textContent).toBe('기관 2건(공통 1건은 참고 시트) · 숨김 열(항목 ID·버전·기준본)');
    expect(menu.textContent).toContain('공통 항목은 ‘참고’ 시트(조회 전용)로만 들어갑니다. 신청 중 항목은 승인된 값 + ‘진행 중 신청’ 표시.');
    expect(document.activeElement).toBe(item(/현재 검색 결과/));
  });

  it('[BH-dictionary-016] 현재 검색 결과 → POST /dict-exports(scope filter · 종류 · 검색 조건) · 파일 저장 · 알림(기관 n건 · 기준본) · 메뉴 닫고 [내려받기]로 포커스', async () => {
    const sent = exportServer(fileReply('KDA표준사전_단어_20261203-0930_기준.xlsx', 'BL-20261203-0930'));
    await open('tmod', '/dictionary?kind=word&all=1');
    fireEvent.click(item(/현재 검색 결과/));
    await waitFor(() => expect(toastText()).toContain('KDA표준사전_단어_20261203-0930_기준.xlsx — 기관 1건 · 기준본 BL-20261203-0930 기록(빠짐·충돌 판정 기준)'));
    expect(sent).toHaveLength(1);
    expect(sent[0]!.url).toBe('/api/v1/dict-exports');
    expect(sent[0]!.body).toEqual({ kind: 'word', scope: 'filter', filters: { kind: 'word', all: '1' } });
    expect(sent[0]!.headers.get('x-neodb-actor')).toBe('tmod');
    expect(click).toHaveBeenCalledTimes(1);
    expect(dlBtn().getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(dlBtn());
  });

  it('[BH-dictionary-017] 기관 사전 전체 → scope org(검색 조건 없이) · 기준본 알림', async () => {
    const sent = exportServer(fileReply('KDA표준사전_용어_20261203-0931_기준.xlsx', 'BL-20261203-0931'));
    await open('tda', '/dictionary?q=%EA%B3%A0%EA%B0%9D');
    fireEvent.click(item(/기관 사전 전체/));
    await waitFor(() => expect(toastText()).toContain('KDA표준사전_용어_20261203-0931_기준.xlsx — 기준본 BL-20261203-0931 기록(빠짐·충돌 판정 기준)'));
    expect(sent[0]!.body).toEqual({ kind: 'term', scope: 'org' });
  });

  it('[BH-dictionary-018] 빈 양식 → scope blank(기준본 기록 없음) · 서버 파일 이름 ‘KDA표준사전_{종류}_{시각}_빈양식.xlsx — 안내·{종류}·목록 시트’(T-P4-010 F-1267 · F-1294)', async () => {
    const sent = exportServer(fileReply('KDA표준사전_용어_20261203-0932_빈양식.xlsx', null));
    await open('tview');
    fireEvent.click(item(/빈 양식/));
    await waitFor(() => expect(toastText()).toContain('KDA표준사전_용어_20261203-0932_빈양식.xlsx — 안내·용어·목록 시트'));
    expect(sent[0]!.body).toEqual({ kind: 'term', scope: 'blank' });
    expect(toastText()).not.toContain('기준본');
    expect(toastText()).not.toContain('안내·단어·도메인·용어·코드·목록');
    cleanup();
    // 종류 칩이 단어면 단어 한 종류 양식
    const sent2 = exportServer(fileReply('KDA표준사전_단어_20261203-0933_빈양식.xlsx', null));
    await open('tview', '/dictionary?kind=word');
    fireEvent.click(item(/빈 양식/));
    await waitFor(() => expect(toastText()).toContain('KDA표준사전_단어_20261203-0933_빈양식.xlsx — 안내·단어·목록 시트'));
    expect(sent2[0]!.body).toEqual({ kind: 'word', scope: 'blank' });
  });

  it('[BH-dictionary-016] 공통만 보는 중 — 현재 검색 결과는 고를 수 없고 이유 안내', async () => {
    exportServer(fileReply('x.xlsx', null));
    await open('tview', '/dictionary?src=common&all=1');
    expect(document.querySelector('#dl-n')!.textContent).toBe('이 검색 결과에는 편집할 기관 항목이 없습니다 — 공통표준은 기관에서 편집할 수 없습니다');
    expect(item(/현재 검색 결과/).getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(item(/기관 사전 전체/));
  });

  it('[MS-dictionary-3] Esc — 메뉴를 닫고 [내려받기]로 · 바깥 클릭 — 닫기', async () => {
    exportServer(fileReply('x.xlsx', null));
    await open('tview');
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await waitFor(() => expect(dlBtn().getAttribute('aria-expanded')).toBe('false'));
    expect(document.activeElement).toBe(dlBtn());
    fireEvent.click(dlBtn());
    await waitFor(() => expect(dlBtn().getAttribute('aria-expanded')).toBe('true'));
    fireEvent.click(document.body);
    await waitFor(() => expect(dlBtn().getAttribute('aria-expanded')).toBe('false'));
  });

  it('[MS-dictionary-3] 403 — 서버 권한 문구 그대로 알림(조용히 넘기지 않음) · 저장 안 함', async () => {
    exportServer(() => new Response(JSON.stringify({ code: 'FORBIDDEN', message: denyTextOf('dict.view') }), { status: 403, headers: { 'content-type': 'application/json' } }));
    await open('tview');
    fireEvent.click(item(/기관 사전 전체/));
    await waitFor(() => expect(toastText()).toBe(denyTextOf('dict.view')));
    expect(click).not.toHaveBeenCalled();
  });

  it('[MS-dictionary-3] 서버 오류 · 네트워크 — ‘내려받지 못했습니다’ 안내', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('Failed to fetch');
    });
    await open('tview');
    fireEvent.click(item(/빈 양식/));
    await waitFor(() => expect(toastText()).toContain('내려받지 못했습니다'));
  });

  it('[MS-dictionary-3] #download로 오면 메뉴가 열린 채 시작하고 해시는 지운다', async () => {
    exportServer(fileReply('x.xlsx', null));
    const f = fakeDict(fakeAuth(meOf('tview')), ITEMS);
    renderApp('/dictionary#download', f.responder);
    await waitFor(() => expect(dlBtn().getAttribute('aria-expanded')).toBe('true'));
    await waitFor(() => expect(screen.getByTestId('location-hash').textContent).toBe(''));
  });
});

describe('[MS-dictionary-3] 규칙', () => {
  it('[MS-dictionary-3] 내려받기 종류 — 엑셀 일괄 대상이면 그대로, 전체 · 엔터티 용어는 용어', () => {
    expect(['word', 'domain', 'term', 'code', '', 'entity'].map(exportKindOf)).toEqual(['word', 'domain', 'term', 'code', 'term', 'term']);
  });
  it('[BH-dictionary-016] 건수 안내 — 기관 0이면 고를 수 없다는 문구', () => {
    expect(filterNote(3, 5)).toBe('기관 3건(공통 2건은 참고 시트) · 숨김 열(항목 ID·버전·기준본)');
    expect(filterNote(0, 5)).toBe('이 검색 결과에는 편집할 기관 항목이 없습니다 — 공통표준은 기관에서 편집할 수 없습니다');
  });
});
