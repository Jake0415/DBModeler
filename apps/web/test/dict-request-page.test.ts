// @vitest-environment jsdom
// 사전 신청 화면(T-P2-204 — PN-12 · SC-11): 권한(9계정 — 숨김 · 보임, s14 조건 ①②③) · 바구니 담기/빼기 · 배지 · 폼 · 변경 · 복사해서 신규 ·
// 일괄 처리 · 같은 값 일괄 변경 · 초안 · 신청 제출(201 · 400 · 401 · 403 · 409 세 가지 · 네트워크 같은 키) · 주소(?req · ?basket · ?sel 단독) · 직접 등록.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { DictSearchItem } from '@neodb/api-client';
import { permOf } from '@neodb/rules';
import { renderApp, type Responder } from './render';
import { fakeAuth } from './authServer';
import { denyTextOf, meOf } from './fixtures';
import { detailOf, fakeDict, searchItem } from './dictServer';
import { fakeRequest } from './dictRequestServer';
import { basketStorageKey, readBasket, writeBasket, EMPTY_BASKET } from '../src/pages/dictionary/request/basket';

configure({ asyncUtilTimeout: 4000 });
afterEach(() => cleanup());
beforeEach(() => localStorage.clear());

const ITEMS: DictSearchItem[] = [
  searchItem({ id: 'T-1', kind: 'term', name: '고객번호', abbr: 'CUST_NO', domainName: '번호V20', description: '고객을 구별하는 번호', ver: 3 }),
  searchItem({ id: 'W-1', kind: 'word', name: '고객', abbr: 'CUST', description: '사람', ver: 2 }),
  searchItem({ id: 'C-1', kind: 'code', src: 'common', name: '성별코드', abbr: 'SEX_CD' }),
];
const DETAILS = [
  detailOf('term', { id: 'T-1' }),
  detailOf('word', { id: 'W-1', name: '고객', abbr: 'CUST', ver: 2 }),
  detailOf('code', { id: 'C-1' }),
  detailOf('word', { id: 'W-P', name: '진행', abbr: 'PRG', pending: [{ visible: true, docId: 'REQ-2026-0009', step: 'da', op: 'change', req: 'tda', reqName: '시험 DA' }] }),
];

function server(id = 'tmod', opts: { meAfter?: string } = {}) {
  const auth = fakeAuth(meOf(id));
  let meCalls = 0;
  const authR: Responder = (url, init) => {
    if (opts.meAfter && new URL(url, 'http://x').pathname === '/api/v1/auth/me' && ++meCalls > 1) return { status: 200, body: meOf(opts.meAfter) };
    return auth.responder(url, init);
  };
  const d = fakeDict({ responder: authR }, ITEMS, DETAILS);
  const r = fakeRequest(d.responder);
  return { d, r, responder: r.responder };
}
/** 직접 등록 화면용 — 서버 미리 검사가 통과로 답한다(담기 · 반영은 서버 판정이 끝난 결과로 실행 — TPG6F04-06) */
function gridServer() {
  const s = server();
  s.r.check = (b) => ({ status: 200, body: { results: b.items.map((it) => ({ key: it.key, problems: [] })) } });
  return s;
}
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s);
const loc = () => screen.getByTestId('location').textContent ?? '';
const rowsReady = () => waitFor(() => expect(document.querySelectorAll('#rows tr[data-id]').length).toBe(3));
const qRows = () => [...document.querySelectorAll('#q-body tr[data-key]')];
const toastText = () => [...document.querySelectorAll('.toast')].map((t) => t.textContent ?? '').join(' | ');
const type = (id: string, v: string) => fireEvent.change($(`#${id}`)!, { target: { value: v } });

async function openPanel(id = 'tmod', path = '/dictionary?all=1', opts = {}) {
  const s = server(id, opts);
  const view = renderApp(path, s.responder);
  await rowsReady();
  fireEvent.click($('#b-req')!);
  await screen.findByRole('complementary', { name: '바구니 · 신청하기' });
  return { ...s, view };
}
async function addWord(name = '제출', abbr = 'SBMT') {
  fireEvent.click($('[data-rq="word"].chip')!);
  type('wd-name', name);
  type('wd-abbr', abbr);
  fireEvent.click($('#add-word')!);
  await waitFor(() => expect(qRows().some((r) => r.textContent?.includes(name))).toBe(true));
}

describe('권한 — dict.request(modeler · biz · da) 보임, 나머지 숨김(F-40 · R-17 · s14)', () => {
  const SHOW = ['tmod', 'tmodin', 'tda', 'tda2'];
  const HIDE = ['tadm', 'town', 'town2', 'taud', 'tview'];
  it.each(SHOW)('[PN-12][MD-13][BH-dictionary-093][F-344] %s — [바구니 · 신청] · 결과 체크 칸 · 기관 상세 하단 data-slot 정확히 1개(s14 ①) · 공통은 0개(s14 ③)', async (id) => {
    const s = server(id);
    renderApp('/dictionary?all=1&sel=word%2FW-1', s.responder);
    await rowsReady();
    expect($('#b-req')).not.toBeNull();
    expect($('#btn-basket')).not.toBeNull();
    expect($('#ck-all')).not.toBeNull();
    await waitFor(() => expect(document.querySelectorAll('#pn-detail .rp-foot [data-slot="request"]').length).toBe(1));
    const slot = $('#pn-detail [data-slot="request"]')!;
    expect(within(slot).getByRole('button', { name: '변경 담기' })).toBeTruthy();
    expect(within(slot).getByRole('button', { name: '사용 중지 담기' })).toBeTruthy();
    expect(within(slot).getByRole('button', { name: '삭제 담기' })).toBeTruthy();
    expect(within(slot).getByRole('button', { name: '복사해서 신규' })).toBeTruthy();
    cleanup();
    renderApp('/dictionary?all=1&sel=code%2FC-1', server(id).responder);
    await screen.findByText('공통 표준은 신청할 수 없습니다');
    expect(document.querySelectorAll('[data-slot]').length).toBe(0);
  });
  it.each(HIDE)('[R-17][F-40][BH-dictionary-093][F-344] %s — 머리 · 상단 바 바구니 · 체크 칸 · 일괄 막대 · data-slot이 DOM에 없다(s14 ②)', async (id) => {
    const s = server(id);
    renderApp('/dictionary?all=1&sel=word%2FW-1', s.responder);
    await rowsReady();
    await screen.findByText(/조회 전용 — 사전 품의/);
    expect(document.querySelectorAll('[data-slot="request"], [data-slot="basket"], #btn-basket, #b-req, #ck-all, [data-ck], #bulk').length).toBe(0);
    expect($('#pn-detail .rp-foot button')).toBeNull();
  });
  it('[SC-11][F-40][BH-dict-grid-003] 권한 없는 계정의 직접 등록 — 조회 전용 안내, [사전 바구니] · [담기] 없음', async () => {
    renderApp('/dict-grid', server('tview').responder);
    await screen.findByRole('heading', { level: 1, name: '직접 등록' });
    expect($('#ro-banner')!.textContent).toContain('조회 전용');
    expect($('#ro-perm')!.textContent).toBe(permOf('dict.request').n);
    expect($('#b-basket')).toBeNull();
    // 담기 · 모두 지우기는 흐리게(숨김 아님 — 목업 applyRO)
    expect($('#b-send')!.getAttribute('aria-disabled')).toBe('true');
    expect($('#b-clear')!.getAttribute('aria-disabled')).toBe('true');
    expect(document.querySelectorAll('#gb .gi:not(:disabled)')).toHaveLength(0);
    expect(document.querySelectorAll('#gb [data-act]')).toHaveLength(0);
  });
});

describe('바구니 · 폼(PN-12 · MD-13)', () => {
  it('[MD-13][BH-dictionary-021][BH-dictionary-022][BH-dictionary-135][BH-_shell-027] 단어 담기 → 바구니 줄 · 머리 배지 · 상단 바 건수, 빼기 → 배지 숨김', async () => {
    await openPanel();
    await addWord();
    expect($('#bk-n')!.textContent).toBe('1');
    expect(screen.getByRole('link', { name: '표준 사전 바구니 1건 — 열어서 신청하기' })).toBeTruthy();
    expect(toastText()).toContain('‘제출’을 바구니에 담았습니다');
    // 담은 뒤 폼이 비워진다(목업 resetForm)
    expect($<HTMLInputElement>('#wd-name')!.value).toBe('');
    fireEvent.click(screen.getByRole('button', { name: '제출 바구니에서 빼기' }));
    await waitFor(() => expect($('#bk-n')).toBeNull());
  });
  it('[PN-12][BH-dictionary-137] 필수 칸이 비면 담지 않고 그 칸 표시 · 포커스', async () => {
    await openPanel();
    fireEvent.click($('[data-rq="word"].chip')!);
    type('wd-name', '제출');
    fireEvent.click($('#add-word')!);
    await waitFor(() => expect($('#wd-abbr')!.getAttribute('aria-invalid')).toBe('true'));
    await waitFor(() => expect(document.activeElement).toBe($('#wd-abbr')));
    expect(qRows()).toHaveLength(0);
  });
  it('[ST-R05][ST-R06][BH-dictionary-121][BH-dictionary-124][BH-dictionary-126] 용어 — 0.5초 뒤 분석 · 분류어로 도메인 추천 · 미등록 단어면 담지 않음', async () => {
    await openPanel();
    type('tm-name', '고객일자');
    // 입력 직후 — 분석 중, 약어 빈칸
    expect($('#tm-n')!.textContent).toBe('분석 중…');
    expect($<HTMLInputElement>('#tm-abbr')!.value).toBe('');
    await waitFor(() => expect($('#tm-n')!.textContent).toBe('확인 필요'));
    expect($<HTMLSelectElement>('#tm-dom')!.value).toBe('연월일C8');
    expect($('#tm-cands')!.textContent).toContain('고객 + 일자?');
    expect($('#tm-cands')!.textContent).toContain('미등록 단어');
    expect($('#tm-cands')!.textContent).toContain('‘일자’는 사전에 없는 단어입니다 — 단어부터 신청하세요.');
    expect($('#tm-abbr-h')!.textContent).toBe('분석이 끝나야 정해집니다');
    fireEvent.click($('#add-term')!);
    expect(toastText()).toContain('분석이 끝나지 않았거나 분해할 수 없습니다 — 분석 결과를 확인하세요');
    expect(qRows()).toHaveLength(0);
  });
  it('[MD-14][BH-dictionary-122][BH-dictionary-174] 새 단어를 담으면 분석이 풀리고 약어 자동 · 바구니는 단어 → 용어 순, ‘함께 올린 … 다음에 판정’', async () => {
    // 사전에 도메인 ‘연월일C8’이 있어야 용어가 담긴다(rules — 도메인이 사전에 없으면 막힘)
    const s = server();
    s.d.items = [...s.d.items, searchItem({ id: 'D-9', kind: 'domain', src: 'common', name: '연월일C8', abbr: '' })];
    renderApp('/dictionary?all=1', s.responder);
    await waitFor(() => expect(document.querySelectorAll('#rows tr[data-id]').length).toBe(4));
    fireEvent.click($('#b-req')!);
    await screen.findByRole('complementary', { name: '바구니 · 신청하기' });
    await addWord('일자', 'DT');
    fireEvent.click($('[data-rq="term"].chip')!);
    type('tm-name', '고객일자');
    await waitFor(() => expect($('#tm-n')!.textContent).toBe('후보 1'));
    expect($('#tm-cands')!.textContent).toContain('고객 + 일자(바구니)');
    expect($<HTMLInputElement>('#tm-abbr')!.value).toBe('CUST_DT');
    expect($<HTMLInputElement>('#tm-abbr')!.readOnly).toBe(true);
    expect($('#tm-abbr-h')!.textContent).toBe('구성 단어 약어를 _로 결합 · 7/30자');
    fireEvent.click($('#add-term')!);
    await waitFor(() => expect(qRows(), toastText()).toHaveLength(2));
    expect(qRows().map((r) => r.querySelector('b')!.textContent)).toEqual(['일자', '고객일자']);
    expect(qRows()[1]!.textContent).toContain('연월일C8');
    expect(qRows()[1]!.textContent).toContain('함께 올린 일자 다음에 판정');
  });
  it('[BH-dictionary-124] R2-02 — 용어명 끝에 공백만 붙이면 분석 완료 상태를 그대로 두어 담을 수 있다(정규화한 이름이 같으면 재분석 없음 — 목업 642 ~ 644 · 656 · 662 ~ 663)', async () => {
    const s = server();
    s.d.items = [...s.d.items, searchItem({ id: 'D-9', kind: 'domain', src: 'common', name: '연월일C8', abbr: '' })];
    renderApp('/dictionary?all=1', s.responder);
    await waitFor(() => expect(document.querySelectorAll('#rows tr[data-id]').length).toBe(4));
    fireEvent.click($('#b-req')!);
    await screen.findByRole('complementary', { name: '바구니 · 신청하기' });
    await addWord('일자', 'DT');
    fireEvent.click($('[data-rq="term"].chip')!);
    type('tm-name', '고객일자');
    await waitFor(() => expect($('#tm-n')!.textContent).toBe('후보 1'));
    type('tm-name', '고객일자 ');
    // 공백만 붙였으니 분석 중으로 돌아가지 않고 약어도 그대로
    expect($('#tm-n')!.textContent).toBe('후보 1');
    expect($<HTMLInputElement>('#tm-abbr')!.value).toBe('CUST_DT');
    fireEvent.click($('#add-term')!);
    await waitFor(() => expect(qRows(), toastText()).toHaveLength(2));
    expect(qRows()[1]!.querySelector('b')!.textContent).toBe('고객일자');
  });
  it('[PN-12][BH-dictionary-144][BH-dictionary-146][BH-dictionary-151] 도메인 — ?req=domain으로 열고, 그룹 · 분류는 선택 목록 · 이름은 분류 + 축약 + 길이 · 타입별 길이 칸', async () => {
    const s = server();
    renderApp('/dictionary?all=1&req=domain', s.responder);
    await screen.findByRole('complementary', { name: '바구니 · 신청하기' });
    expect($('[data-rq="domain"].rq-form')!.hasAttribute('hidden')).toBe(false);
    expect($('#dm-grp')!.tagName).toBe('SELECT');
    expect([...$('#dm-grp')!.querySelectorAll('option')].map((o) => o.textContent)).toEqual(['날짜/시간', '번호', '명칭', '코드', '금액', '수량']);
    expect($<HTMLSelectElement>('#dm-grp')!.value).toBe('코드');
    expect([...$('#dm-fw')!.querySelectorAll('option')].map((o) => o.textContent)).toEqual(['코드 · 형식단어 코드', '여부 · 형식단어 여부', '구분 · 형식단어 구분']);
    expect($('#dm-name')!.textContent).toBe('코드C3');
    // 그룹을 바꾸면 그 그룹의 첫 분류
    type('dm-grp', '금액');
    expect($<HTMLSelectElement>('#dm-fw')!.value).toBe('금액');
    // 타입별 길이 칸(목업 801 ~ 805줄)
    type('dm-type', 'N');
    expect($('#dm-len-l')!.textContent).toBe('정밀도 *');
    expect($<HTMLInputElement>('#dm-sc')!.disabled).toBe(false);
    type('dm-type', 'D');
    expect($('#dm-len-l')!.textContent).toBe('길이 — 쓰지 않음');
    expect($<HTMLInputElement>('#dm-len')!.disabled).toBe(true);
    expect($('#dm-name')!.textContent).toBe('금액D');
    type('dm-type', 'XML');
    expect($('#dm-type-h')!.textContent).toBe('Oracle 전용 — 다른 DBMS 시스템에서는 변환 불가');
    type('dm-type', 'C');
    type('dm-grp', '코드');
    expect($('#dm-name')!.textContent).toBe('코드C3');
    fireEvent.click($('#add-domain')!);
    await waitFor(() => expect(qRows(), toastText()).toHaveLength(1));
  });
  it('[MD-34][BH-dictionary-160][BH-dictionary-161][BH-dictionary-163] 엔터티 용어 폼 — 분석 결과(분류어 · 물리명) · 모르는 단어면 담지 않고, 알면 물리명으로 담는다', async () => {
    await openPanel();
    fireEvent.click($('[data-rq="entity"].chip')!);
    expect($('#en-res')!.textContent).toBe('—');
    type('en-name', '산출물기본');
    await waitFor(() => expect($('#en-res')!.textContent).toContain('엔터티 분류어 → _'));
    expect($('#en-res')!.textContent).toContain('사전에 없는 단어 — 단어를 같은 바구니에 먼저 담으면 함께 판정합니다');
    fireEvent.click($('#add-entity')!);
    expect(toastText()).toContain('모르는 단어가 있습니다 — 단어를 먼저 바구니에 담으세요');
    expect(qRows()).toHaveLength(0);
    type('en-name', '고객기본');
    await waitFor(() => expect($('#en-res')!.textContent).toContain('물리명 CUST_'));
    expect($('#en-res')!.textContent).toContain('도메인 없음(엔터티 용어)');
    type('en-name', '고객');
    await waitFor(() => expect($('#en-res')!.textContent).toContain('엔터티 분류어로 끝나지 않음'));
    type('en-name', '고객기본');
    await waitFor(() => expect($('#en-res')!.textContent).toContain('물리명 CUST_'));
    fireEvent.click($('#add-entity')!);
    await waitFor(() => expect(qRows()[0]!.textContent).toContain('신규 · 엔터티 용어'));
    expect(qRows()[0]!.textContent).toContain('CUST_');
  });
  it('[MD-13][BH-dictionary-012] 다른 탭이 바구니를 바꾸면 배지가 따라간다(storage 이벤트)', async () => {
    const s = server();
    renderApp('/dictionary?all=1', s.responder);
    await rowsReady();
    act(() => {
      writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [{ key: 'x', kind: 'word', op: 'add', name: '다른탭', abbr: 'OT' }] }, new Date());
      window.dispatchEvent(new StorageEvent('storage', { key: basketStorageKey('tmod') }));
    });
    await waitFor(() => expect($('#bk-n')?.textContent).toBe('1'));
  });
  it('[BH-_shell-027][PN-12] ?basket=1(상단 바 바구니)로 패널이 열린다 · 닫으면 주소에서 빠진다', async () => {
    renderApp('/dictionary?all=1&basket=1', server().responder);
    await screen.findByRole('complementary', { name: '바구니 · 신청하기' });
    fireEvent.click(screen.getByRole('button', { name: '바구니 닫기 — 담은 항목은 그대로' }));
    await waitFor(() => expect(loc()).toBe('/dictionary?all=1'));
  });
  it('[BH-dictionary-049][F-349] 빈 결과 — [‘{검색어}’ 등록 신청]이 용어 폼을 그 이름으로 연다', async () => {
    renderApp('/dictionary?q=%EC%97%86%EB%8A%94%EB%A7%90', server().responder);
    const b = await screen.findByRole('button', { name: '‘없는말’ 등록 신청' });
    fireEvent.click(b);
    await screen.findByRole('complementary', { name: '바구니 · 신청하기' });
    expect($<HTMLInputElement>('#tm-name')!.value).toBe('없는말');
  });
});

describe('상세 하단 · 변경 · 복사(MD-10 · MD-15 · MD-17 · MD-19)', () => {
  it('[MD-15][BH-dictionary-105][BH-dictionary-109] [변경 담기] → 변경 폼(지금 값) → 바뀐 칸만 바구니에 반영', async () => {
    const s = server();
    renderApp('/dictionary?all=1&sel=word%2FW-1', s.responder);
    fireEvent.click(await screen.findByRole('button', { name: '변경 담기' }));
    await screen.findByText('바꾸고 싶은 칸만 고치세요 — 바뀐 칸만 신청에 담깁니다.');
    const desc = within($('#chg-body')!).getByLabelText('설명');
    fireEvent.change(desc, { target: { value: '손님' } });
    expect($('#cf-n')!.textContent).toBe('바뀐 칸 1개');
    fireEvent.click($('#cf-ok')!);
    await waitFor(() => expect(qRows()).toHaveLength(1));
    expect(qRows()[0]!.textContent).toContain('변경 · 단어');
    expect(qRows()[0]!.textContent).toContain('칸 1');
  });
  it('[MD-17][BH-dictionary-184] [사용 중지 담기] → 사유 칸, 사유가 없으면 신청 흐리게 + 이유', async () => {
    const s = server();
    renderApp('/dictionary?all=1&sel=word%2FW-1', s.responder);
    fireEvent.click(await screen.findByRole('button', { name: '사용 중지 담기' }));
    await waitFor(() => expect(qRows()).toHaveLength(1));
    type('rq-why', '정리');
    const go = $('#rq-go')!;
    expect(go.getAttribute('aria-disabled')).toBe('true');
    expect(go.getAttribute('title')).toBe('사용 중지 · 삭제 사유를 입력하세요');
    expect($('.needs-msg')!.textContent).toBe('사용 중지 · 삭제 사유를 입력하세요');
    fireEvent.change(screen.getByLabelText('고객 사용 중지 사유'), { target: { value: '안 씀' } });
    await waitFor(() => expect($('#rq-go')!.getAttribute('aria-disabled')).toBeNull());
  });
  it('[MD-19][DG-R05][BH-dictionary-099] [복사해서 신규] → 같은 종류 폼에 값 · 이름 칸 선택 · 알림(공통 항목도)', async () => {
    renderApp('/dictionary?all=1&sel=word%2FW-1', server().responder);
    fireEvent.click(await screen.findByRole('button', { name: /복사해서 신규/ }));
    await waitFor(() => expect($<HTMLInputElement>('#wd-name')?.value).toBe('고객'));
    expect($<HTMLInputElement>('#wd-abbr')!.value).toBe('CUST');
    await waitFor(() => expect(document.activeElement).toBe($('#wd-name')));
    expect(toastText()).toContain('‘고객’ 값으로 새 신청을 시작합니다');
  });
  it('[MD-10][BH-dictionary-092][BH-dictionary-095] 진행 중 신청이 있는 항목 — 하단 ‘… 진행 중이라 새 신청 불가’ · 탭에 문서 링크', async () => {
    renderApp('/dictionary?all=1&sel=word%2FW-P', server().responder);
    await screen.findByText('REQ-2026-0009 진행 중이라 새 신청 불가');
    expect(screen.queryByRole('button', { name: '변경 담기' })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: '진행 중 신청 1' }));
    const a = await screen.findByRole('link', { name: '신청 내용 보기' });
    expect(a.getAttribute('href')).toBe('/approvals?doc=REQ-2026-0009');
  });
  it('[F-308][BH-dictionary-060] ?sel={ID} 단독 — 종류를 찾아 그 항목 상세를 연다', async () => {
    renderApp('/dictionary?all=1&sel=W-1', server().responder);
    await waitFor(() => expect(loc()).toBe('/dictionary?all=1&sel=word%2FW-1'));
    expect(await screen.findByRole('heading', { level: 2, name: '고객' })).toBeTruthy();
  });
});

describe('일괄 처리 막대 · 같은 값(MD-16)', () => {
  it('[MD-16][BH-dictionary-061][BH-dictionary-062][BH-dictionary-063] 기관 항목만 고르기 · 머리 체크 칸 · 막대 건수 · 선택 해제', async () => {
    renderApp('/dictionary?all=1', server().responder);
    await rowsReady();
    const common = $<HTMLInputElement>('[data-ck="code/C-1"]')!;
    expect(common.disabled).toBe(true);
    expect(common.title).toBe('공통 표준은 신청할 수 없습니다');
    fireEvent.click($('#ck-all')!);
    await waitFor(() => expect($('#bulk-n')!.textContent).toBe('2건 선택'));
    fireEvent.click($('#bk-clear')!);
    await waitFor(() => expect($('#bulk')).toBeNull());
  });
  it('[MD-16][MD-17][BH-dictionary-067] 고른 항목 [삭제 담기] → 삭제 행 2건 · 알림', async () => {
    renderApp('/dictionary?all=1', server().responder);
    await rowsReady();
    fireEvent.click($('#ck-all')!);
    fireEvent.click(await screen.findByRole('button', { name: '삭제 담기' }));
    await waitFor(() => expect(qRows()).toHaveLength(2));
    expect(toastText()).toContain('삭제 2건을 바구니에 담았습니다');
  });
  it('[MD-16][BH-dictionary-069][BH-dictionary-071][BH-dictionary-073] 같은 값 일괄 변경 — 미리보기 · 바뀌는 항목만 변경으로', async () => {
    renderApp('/dictionary?all=1', server().responder);
    await rowsReady();
    fireEvent.click($('#ck-all')!);
    fireEvent.click(await screen.findByRole('button', { name: '같은 값 일괄 변경…' }));
    await screen.findByRole('dialog', { name: '같은 값 일괄 변경' });
    // 바꿀 칸 = 고른 항목 상세의 공통 편집 칸(목업 EDIT_FIELDS 순서 — 첫 칸은 영문약어명, T-P2-G6F34) → 설명을 고른다
    fireEvent.change($('#same-f')!, { target: { value: '설명' } });
    fireEvent.change($('#same-m')!, { target: { value: 'suf' } });
    fireEvent.change($('#same-v')!, { target: { value: '(표준)' } });
    await waitFor(() => expect($('#same-n')!.textContent).toBe('2'));
    fireEvent.click($('#same-go')!);
    await waitFor(() => expect(qRows()).toHaveLength(2));
    expect(qRows()[0]!.textContent).toContain('(표준)');
    expect(toastText()).toContain('설명을 2건 바꾸는 변경을 바구니에 담았습니다');
  });
  it('[MD-16][BH-dict-grid-074] [표에서 고치기] → 직접 등록 기존 항목 고치기(?mode=edit&ids=)', async () => {
    renderApp('/dictionary?all=1', server().responder);
    await rowsReady();
    fireEvent.click($('#ck-all')!);
    fireEvent.click(await screen.findByRole('button', { name: '표에서 고치기' }));
    await waitFor(() => expect(loc()).toBe('/dict-grid?mode=edit&ids=T-1,W-1'));
    await waitFor(() => expect($('#ktabs [data-k="term"] .n')!.textContent).toBe('1'));
    expect($('#ktabs [data-k="word"] .n')!.textContent).toBe('1');
    expect($('#crumb')!.textContent).toBe('기관 사전 · 기존 항목 고치기');
    expect($('#ktabs [data-k="term"]')!.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByLabelText<HTMLInputElement>('용어명 1행').value).toBe('고객번호');
  });
});

describe('초안(MD-18)', () => {
  it('[MD-18][BH-dictionary-203][BH-dictionary-204][BH-dictionary-205] 보관하면 바구니가 비고, 불러오면 돌아온다 · 지우기', async () => {
    await openPanel();
    await addWord();
    fireEvent.click($('#dr-save')!);
    // 이름 상자 — 기본 이름 ‘{첫 항목} 외 {n}건 · {시각}’, [취소]면 그대로
    expect($<HTMLInputElement>('#dr-name')!.value).toMatch(/^제출 외 0건 · [0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}$/);
    fireEvent.click($('#dr-x')!);
    expect($('#dr-box')).toBeNull();
    expect(qRows()).toHaveLength(1);
    fireEvent.click($('#dr-save')!);
    type('dr-name', '초안 1');
    fireEvent.click($('#dr-ok')!);
    await waitFor(() => expect(qRows()).toHaveLength(0));
    expect(toastText()).toContain('초안으로 보관했습니다 — [초안]에서 다시 불러옵니다');
    expect($('#dr-n')!.textContent).toBe('1');
    fireEvent.click($('#dr-open')!);
    fireEvent.click(screen.getByRole('button', { name: '불러오기' }));
    await waitFor(() => expect(qRows()).toHaveLength(1));
    // 불러온 초안은 목록에서 빠진다(목업 dr-load)
    expect($('#dr-n')!.textContent).toBe('');
    fireEvent.click($('#dr-save')!);
    type('dr-name', '초안 1');
    fireEvent.keyDown($('#dr-name')!, { key: 'Enter' });
    await waitFor(() => expect($('#dr-n')!.textContent).toBe('1'));
    fireEvent.click($('#dr-open')!);
    fireEvent.click(screen.getByRole('button', { name: '초안 1 초안 지우기' }));
    await waitFor(() => expect($('#dr-n')!.textContent).toBe(''));
  });
});

describe('머리 체크 — 그린 행 최대 500(목업 297 · 326 ~ 330줄 CAP)', () => {
  it('[BH-dictionary-062][BH-dictionary-064] 고를 수 있는 결과 510건 — 머리 체크는 앞 500행만, [필터에 맞는 전체 510건 고르기]가 나머지까지 · 풀면 모두 풀림', async () => {
    const s = server();
    s.d.items = Array.from({ length: 510 }, (_, i) => searchItem({ id: `W-${String(i).padStart(4, '0')}`, kind: 'word', src: 'org', name: `대량${String(i).padStart(4, '0')}`, abbr: `BK${i}`, ver: 1 }));
    renderApp('/dictionary?all=1', s.responder);
    const all = await screen.findByRole('checkbox', { name: '보이는 기관 항목 모두 선택' });
    await waitFor(() => expect((all as HTMLInputElement).disabled).toBe(false));
    fireEvent.click(all);
    await waitFor(() => expect($('#bulk-n')!.textContent).toBe('500건 선택'));
    expect((all as HTMLInputElement).checked).toBe(true);
    const more = await screen.findByRole('button', { name: '필터에 맞는 전체 510건 고르기' });
    fireEvent.click(more);
    await waitFor(() => expect($('#bulk-n')!.textContent).toBe('510건 선택'));
    fireEvent.click(all);
    await waitFor(() => expect($('#bulk-n')).toBeNull());
  });
});

describe('신청 제출(approvalsCreate — 목업 686 ~ 710줄)', () => {
  async function ready(opts = {}) {
    const s = await openPanel('tmod', '/dictionary?all=1', opts);
    await addWord();
    type('rq-why', '산출물 관리');
    return s;
  }
  it('[PN-12][MD-13][BH-dictionary-193] 201 — 본문(사유 · 제목 · 바구니 ID · Idempotency-Key) · 바구니 비움 · /approvals?new=1', async () => {
    const s = await ready();
    expect($('#rq-go')!.textContent).toBe('1건 신청하기');
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect(loc()).toBe('/approvals?new=1&doc=REQ-2026-0101'));
    const sent = s.r.sent[0]!;
    expect(sent.body).toMatchObject({ type: 'dict', title: '단어 제출 등록', why: '산출물 관리', items: [{ kind: 'word', op: 'add', name: '제출', abbr: 'SBMT' }] });
    expect(sent.body.basket).toBeTruthy();
    expect(sent.key).toBeTruthy();
    expect(readBasket(localStorage, 'tmod').items).toEqual([]);
  });
  it('[PN-12][BH-dictionary-186] 사유가 비면 신청 흐리게 + 이유 · 누르면 사유 칸으로', async () => {
    await openPanel();
    await addWord();
    const go = $('#rq-go')!;
    expect(go.getAttribute('aria-disabled')).toBe('true');
    expect(go.title).toBe('신청 사유·중복 사유를 입력해야 올릴 수 있습니다');
  });
  it('[F-318][BH-dictionary-199] 네트워크 실패 → 같은 키 · 같은 본문으로 다시 시도 → 201', async () => {
    const s = await ready();
    s.r.queue.push('network');
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect(toastText()).toMatch(/신청하지 않았습니다\. /));
    await waitFor(() => expect($('#rq-go')!.getAttribute('aria-disabled')).toBeNull());
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect(loc()).toBe('/approvals?new=1&doc=REQ-2026-0101'));
    expect(s.r.sent).toHaveLength(2);
    expect(s.r.sent[1]!.key).toBe(s.r.sent[0]!.key);
    expect(s.r.sent[1]!.body).toEqual(s.r.sent[0]!.body);
  });
  it('[MD-10] 409 CONFLICT_DUPLICATE — 그 항목에 ‘다른 신청이 진행 중’ · 목업 토스트 · 다음 제출은 새 키', async () => {
    const s = await ready();
    const key = () => s.r.sent[0]!.body.items[0]!.key;
    s.r.queue.push({ status: 409, body: { code: 'CONFLICT_DUPLICATE', message: 'x. y. z', field: 'items', detail: { items: [] } } });
    // 키를 알기 전이라 첫 응답은 빈 items → 서버 문구, 두 번째에 실제 키
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect(s.r.sent).toHaveLength(1));
    s.r.queue.push({ status: 409, body: { code: 'CONFLICT_DUPLICATE', message: 'x. y. z', detail: { items: [key()] } } });
    await waitFor(() => expect($('#rq-go')!.getAttribute('aria-disabled')).toBeNull());
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect(qRows()[0]!.textContent).toContain('다른 신청이 진행 중'));
    expect(toastText()).toContain('다른 신청이 먼저 들어왔습니다 — 제출. 그 항목을 바구니에서 빼고 다시 신청하세요');
    expect(s.r.sent[1]!.key).not.toBe(s.r.sent[0]!.key);
  });
  it('[MD-10][BH-dictionary-196] 409 CONFLICT_STALE_REVISION — ‘사전이 바뀌었습니다 — 다시 불러오기’', async () => {
    const s = await ready();
    s.r.queue.push({ status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: 'x. y. z', detail: { items: [] } } });
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect(s.r.sent).toHaveLength(1));
    const k = s.r.sent[0]!.body.items[0]!.key;
    s.r.queue.push({ status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: 'x. y. z', detail: { items: [k] } } });
    await waitFor(() => expect($('#rq-go')!.getAttribute('aria-disabled')).toBeNull());
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect(qRows()[0]!.textContent).toContain('사전이 바뀌었습니다 — 다시 불러오기'));
  });
  it('[PN-12][BH-dictionary-197] 409 CONFLICT_STATE(결재선 공백) — ‘다른 DA가 없어 결재가 멈춥니다’', async () => {
    const s = await ready();
    s.r.queue.push({ status: 409, body: { code: 'CONFLICT_STATE', message: 'x. y. z', detail: { gaps: ['da'] } } });
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect(toastText()).toContain('다른 DA가 없어 결재가 멈춥니다'));
    expect(loc()).toBe('/dictionary?all=1');
  });
  it('[PN-12] 400 field why — 사유 칸 아래 서버 문구 · 포커스', async () => {
    const s = await ready();
    s.r.queue.push({ status: 400, body: { code: 'VALIDATION_REQUIRED_INPUT', message: '신청하지 않았습니다. 사유가 없습니다. 사유를 1 ~ 1,000자로 입력하세요', field: 'why' } });
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect($('#rq-why-err')?.textContent).toBe('신청하지 않았습니다. 사유가 없습니다. 사유를 1 ~ 1,000자로 입력하세요'));
    await waitFor(() => expect(document.activeElement).toBe($('#rq-why')));
  });
  it('[PN-12][BH-dictionary-198] 403 — 권한표(PERMS)에서 만든 권한 안내', async () => {
    const s = await ready();
    s.r.queue.push({ status: 403, body: { code: 'FORBIDDEN', message: 'x. y. z' } });
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect([...document.querySelectorAll('.toast .tx')].map((t) => t.textContent)).toContain(denyTextOf('dict.request')));
  });
  it('[PN-12] 401 — 로그인으로(돌아올 주소 포함)', async () => {
    const s = await ready();
    s.r.queue.push({ status: 401, body: { code: 'SESSION_EXPIRED', message: 'x. y. z' } });
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect(loc()).toMatch(/^\/login\?/));
  });
  it('[BH-dictionary-012] 다른 탭에서 사용자가 바뀌었으면 신청하지 않는다', async () => {
    const s = await ready({ meAfter: 'tda' });
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect(toastText()).toContain('다른 탭에서 사용자가 바뀌었습니다(지금 시험 DA) — 새로고침한 뒤 다시 처리하세요'));
    expect(s.r.sent).toHaveLength(0);
  });
});

describe('직접 등록(SC-11)', () => {
  it('[SC-11][BH-dict-grid-049][BH-dict-grid-077][BH-dict-grid-078][BH-dict-grid-002] 붙여넣기 → 행 채움 · 결과 알림 · 정상 행 바구니에 담기', async () => {
    renderApp('/dict-grid', gridServer().responder);
    await screen.findByRole('heading', { level: 1, name: '직접 등록' });
    fireEvent.click(document.querySelector('#ktabs [data-k="word"]')!); // 첫 탭은 도메인분류(목업 fresh — F-1325) → 단어 탭으로
    const cell = screen.getByLabelText('단어명 1행');
    fireEvent.paste(cell, { clipboardData: { getData: () => '제출\tSBMT\n일자\tDT\n' } });
    await waitFor(() => expect($('#paste-t')!.textContent).toBe('2행 붙임 · 칸마다 바로 검사했습니다'));
    await waitFor(() => expect($('#b-send-t')!.textContent).toBe('정상 행 바구니에 담기 (2)'));
    fireEvent.click($('#b-send')!);
    await waitFor(() => expect(readBasket(localStorage, 'tmod').items.map((x) => x.name)).toEqual(['제출', '일자']));
    expect(toastText()).toContain('2건을 바구니에 담았습니다');
    expect($('#bk-n')!.textContent).toBe('2');
  });
  it('[SC-11][BH-dict-grid-037][BH-dict-grid-076] 오류 행 — 칸 표시 · 상태 문구 · 오류 건수, 담지 않는다', async () => {
    // 규칙 판정은 서버 미리 검사 한 번(표의 모든 행 — D-036) — 약어가 빈 단어 행은 막는다
    const s = server();
    s.r.check = (b) => ({ status: 200, body: { results: b.items.map((it) => ({ key: it.key, problems: it.kind === 'word' && !it.abbr ? [{ f: 'abbr', lvl: 'block', msg: '영문약어명이 비어 있음' }] : [] })) } });
    renderApp('/dict-grid', s.responder);
    await screen.findByRole('heading', { level: 1, name: '직접 등록' });
    fireEvent.click(document.querySelector('#ktabs [data-k="word"]')!); // 첫 탭은 도메인분류(목업 fresh — F-1325) → 단어 탭으로
    fireEvent.change(screen.getByLabelText('단어명 1행'), { target: { value: '제출' } });
    await waitFor(() => expect(screen.getByLabelText('영문약어명 1행').getAttribute('aria-invalid')).toBe('true'));
    expect($('#gb tr.gr td.c-st')!.textContent).toBe('오류 1');
    expect($('#gb tr.mrow .msg.er')!.textContent).toBe('영문약어명 영문약어명이 비어 있음'); // ‘{열 이름} {문구}’
    expect($('#ktabs [data-k="word"] .terr')!.textContent).toBe('오류 1');
    expect($('#cnt')!.textContent).toContain('오류 1');
    expect($('#b-send')!.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click($('#b-send')!);
    await waitFor(() => expect(toastText()).toContain('담을 행이 없습니다 — 오류 1행을 먼저 고치세요'));
  });
  it('[SC-11][BH-dict-grid-010][BH-dict-grid-039][BH-dict-grid-041][BH-dict-grid-045] 키보드 — Enter 다음 행(마지막이면 새 행) · 빈 행 Delete 삭제', async () => {
    renderApp('/dict-grid', gridServer().responder);
    await screen.findByRole('heading', { level: 1, name: '직접 등록' });
    fireEvent.click(document.querySelector('#ktabs [data-k="word"]')!); // 첫 탭은 도메인분류(목업 fresh — F-1325) → 단어 탭으로
    fireEvent.keyDown(await screen.findByLabelText('단어명 3행'), { key: 'Enter' });
    await waitFor(() => expect(screen.getByLabelText('단어명 4행')).toBeTruthy());
    fireEvent.keyDown(screen.getByLabelText('단어명 4행'), { key: 'Delete' });
    await waitFor(() => expect(screen.queryByLabelText('단어명 4행')).toBeNull());
    // 행 복제(BH-dict-grid-045)
    fireEvent.change(screen.getByLabelText('단어명 1행'), { target: { value: '복제' } });
    fireEvent.click(screen.getAllByRole('button', { name: '행 복제' })[0]!);
    await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>('단어명 2행').value).toBe('복제'));
  });
  it('[SC-11][MD-13][BH-dict-grid-081][BH-dict-grid-084] ?mode=basket — 바구니의 추가 행을 표로 열고 고쳐 반영', async () => {
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [{ key: 'k1', kind: 'word', op: 'add', name: '제출', abbr: 'SB' }] }, new Date());
    renderApp('/dict-grid?mode=basket', gridServer().responder);
    await screen.findByText(/바구니 1건을 표로 열었습니다/);
    fireEvent.click(document.querySelector('#ktabs [data-k="word"]')!); // 첫 탭은 도메인분류(목업 fresh — F-1325) → 단어 탭으로
    expect($('#crumb')!.textContent).toBe('기관 사전 · 바구니 표 편집');
    expect($('#b-clear')).toBeNull();
    fireEvent.change(screen.getByLabelText('영문약어명 1행'), { target: { value: 'SBMT' } });
    fireEvent.click($('#b-send')!);
    await waitFor(() => expect(readBasket(localStorage, 'tmod').items.map((x) => [x.key, x.abbr])).toEqual([['k1', 'SBMT']]));
  });
});

describe('직접 등록(SC-11) — T-P2-G6F04', () => {
  it('[SC-11][BH-dict-grid-054] [첫 오류로]는 다른 탭을 보고 있어도 보이고, 누르면 붙인 탭의 첫 오류 칸으로', async () => {
    const s = server();
    s.r.check = (b) => ({ status: 200, body: { results: b.items.map((it) => ({ key: it.key, problems: it.name === '나쁨' ? [{ f: 'name', lvl: 'block', msg: '허용되지 않은 문자' }] : [] })) } });
    renderApp('/dict-grid', s.responder);
    await screen.findByRole('heading', { level: 1, name: '직접 등록' });
    fireEvent.click(document.querySelector('#ktabs [data-k="word"]')!); // 첫 탭은 도메인분류(목업 fresh — F-1325) → 단어 탭으로
    fireEvent.paste(screen.getByLabelText('단어명 1행'), { clipboardData: { getData: () => '좋음\tGD\n나쁨\tBD\n' } });
    await waitFor(() => expect($('#b-paste-err')).not.toBeNull());
    fireEvent.click(screen.getByRole('tab', { name: /^4용어/ }));
    await screen.findByLabelText('용어명 1행');
    expect($('#b-paste-err')).not.toBeNull();
    fireEvent.click($('#b-paste-err')!);
    await waitFor(() => expect($('#ktabs [data-k="word"]')!.getAttribute('aria-selected')).toBe('true'));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('단어명 2행')));
  });
  it('[SC-11][BH-dict-grid-066] 찾기 결과가 50건을 넘으면 결과 표 안에 안내 행 + 낭독 건수, 없으면 안내', async () => {
    const many = Array.from({ length: 51 }, (_, i) => searchItem({ id: `W-${100 + i}`, kind: 'word', name: `대량${i}`, abbr: `BK${i}` }));
    // 상세를 읽지 못한 항목은 건수에서 빠진다(TPG6F04-R1-07) — 항목마다 상세를 준다
    const d = fakeDict(
      fakeAuth(meOf('tmod')),
      many,
      many.map((x) => detailOf('word', { id: x.id, name: x.name, abbr: x.abbr })),
    );
    renderApp('/dict-grid?mode=edit', fakeRequest(d.responder).responder);
    await waitFor(() => expect(document.querySelectorAll('#eres tr input[type="checkbox"]')).toHaveLength(50));
    expect($('#eres tr.er-more')!.textContent).toBe('51건 중 앞 50건만 보여 줍니다 — 이름 · 약어를 더 입력하거나 종류로 좁히세요');
    await waitFor(() => expect($('#list-live')!.textContent).toBe('51건, 앞 50건 표시'));
    fireEvent.change($('#q')!, { target: { value: '없는이름' } });
    await waitFor(() => expect($('#eres')!.textContent).toContain('필터에 맞는 고칠 수 있는 항목이 없습니다 (신청 중 · 공통 · 삭제 보관 제외)'));
    await waitFor(() => expect($('#list-live')!.textContent).toBe('0건'));
  });
});

describe('보강 — 바구니 줄 고치기 · 초안 합치기 · 고치기 표', () => {
  it('[MD-13][BH-dictionary-176] 신규 줄 [폼으로 불러와 고치기] → 그 종류 폼에 값이 돌아오고 바구니에서 빠진다', async () => {
    await openPanel();
    fireEvent.click($('[data-rq="domain"].chip')!);
    fireEvent.click($('#add-domain')!);
    await waitFor(() => expect(qRows(), toastText()).toHaveLength(1));
    fireEvent.click($('[data-rq="term"].chip')!);
    fireEvent.click(screen.getByRole('button', { name: '코드C3 폼으로 불러와 고치기' }));
    await waitFor(() => expect(qRows()).toHaveLength(0));
    expect($('[data-rq="domain"].rq-form')!.hasAttribute('hidden')).toBe(false);
    expect($<HTMLInputElement>('#dm-grp')!.value).toBe('코드');
    expect(toastText()).toContain('폼으로 불러왔습니다');
  });
  it('[MD-18][BH-dictionary-206] 초안 [바구니에 합치기] — 지금 바구니에 더한다', async () => {
    await openPanel();
    await addWord('제출', 'SBMT');
    fireEvent.click($('#dr-save')!);
    fireEvent.click($('#dr-ok')!);
    await waitFor(() => expect(qRows()).toHaveLength(0));
    await addWord('일자', 'DT');
    fireEvent.click($('#dr-open')!);
    fireEvent.click(screen.getByRole('button', { name: '바구니에 합치기' }));
    await waitFor(() => expect(qRows()).toHaveLength(2));
  });
  it('[MD-15] 변경 폼 [닫기] · 바뀐 칸 없이 [바구니에 반영] → 담지 않음', async () => {
    renderApp('/dictionary?all=1&sel=term%2FT-1', server().responder);
    fireEvent.click(await screen.findByRole('button', { name: '변경 담기' }));
    await screen.findByText('바구니에 반영');
    fireEvent.click($('#cf-ok')!);
    await waitFor(() => expect(toastText()).toContain('바뀐 칸이 없습니다'));
    fireEvent.click($('#cf-cancel')!);
    await waitFor(() => expect($('#chg-body')).toBeNull());
    expect(qRows()).toHaveLength(0);
  });
  it('[SC-11][BH-dict-grid-064][BH-dict-grid-068][BH-dict-grid-077] 기존 항목 고치기 — 찾아 추가 · 칸 고침 · 변경 행 담기', async () => {
    renderApp('/dict-grid?mode=edit', gridServer().responder);
    await screen.findByRole('heading', { level: 1, name: '직접 등록' });
    fireEvent.change(screen.getByLabelText('고칠 항목 찾기 — 이름, 영문약어명, 초성'), { target: { value: '고객' } });
    expect($('#b-pick')!.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(await screen.findByLabelText('고객 선택'));
    fireEvent.click($('#b-pick')!);
    const desc = await screen.findByLabelText('설명 1행');
    fireEvent.change(desc, { target: { value: '바뀐 설명' } });
    await waitFor(() => expect($('#b-send-t')!.textContent).toBe('변경 행 바구니에 담기 (1)'));
    expect($('#gb td.c-st')!.textContent).toBe('정상 1칸');
    expect($('#gb td.chg')!.getAttribute('title')).toBe('원래 값: 고객을 구별하는 번호');
    fireEvent.click($('#b-send')!);
    await waitFor(() => expect(readBasket(localStorage, 'tmod').items[0]).toMatchObject({ op: 'change', id: 'W-1', chg: { 설명: ['고객을 구별하는 번호', '바뀐 설명'] } }));
    fireEvent.click($('#b-clear')!);
    await screen.findByText(/위에서 검색해 고칠 단어를 고르고 \[고칠 항목 추가\]를 누르세요/);
  });
  it('[SC-11][BH-dict-grid-011][BH-dict-grid-055][BH-dict-grid-040][BH-dict-grid-008] 5행 추가 · 붙여넣기 되돌리기 · Ctrl+Enter · 종류 탭', async () => {
    renderApp('/dict-grid', gridServer().responder);
    await screen.findByRole('heading', { level: 1, name: '직접 등록' });
    fireEvent.click(document.querySelector('#ktabs [data-k="word"]')!); // 첫 탭은 도메인분류(목업 fresh — F-1325) → 단어 탭으로
    fireEvent.click($('#b-add5')!);
    await waitFor(() => expect(screen.getByLabelText('단어명 8행')).toBeTruthy());
    fireEvent.paste(screen.getByLabelText('단어명 1행'), { clipboardData: { getData: () => '가\tGA\n' } });
    await screen.findByText(/1행 붙임/);
    fireEvent.click($('#b-paste-undo')!);
    await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>('단어명 1행').value).toBe(''));
    expect($('#paste-banner')).toBeNull();
    expect(toastText()).toContain('붙여넣기를 되돌렸습니다');
    fireEvent.click(screen.getByRole('tab', { name: /^4용어/ }));
    fireEvent.keyDown(await screen.findByLabelText('용어명 1행'), { key: 'Enter', ctrlKey: true });
    await waitFor(() => expect(screen.getByLabelText('용어명 4행')).toBeTruthy());
    fireEvent.click($('#b-clear')!);
    await waitFor(() => expect(screen.queryByLabelText('용어명 4행')).toBeNull());
    expect(toastText()).toContain('작성 중인 행을 모두 지웠습니다');
  });
});
