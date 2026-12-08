// @vitest-environment jsdom
// 표준 맞추기 화면 — 진단 문구 · 미등록 표시(BH-012 · 013) · ‘처음 표준화’ 진행 띠(BH-054 · 060) 화면 시험(T-P2-505w).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, waitFor } from '@testing-library/react';
import { renderApp } from '../render';
import { meOf } from '../fixtures';
import { area } from '../catalogServer';
import { A1, A2, ROWS, fakeStd, row, type FakeStd } from './stdServer';
import type { StdAlignRow } from '../../src/pages/standardize/port';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const trOf = (id: string) => $(`#rows tr[data-id="${id}"]`)!;
/** 확정한 적 없는 ERP 영역(tmodin이 편집할 수 있음) */
const NEW = area({ id: 'a3', name: '신규영역', systemCode: 'ERP', version: { ver: 1, state: 'edit', baseVer: null, rev: 1 } });
const REVIEW = area({ id: 'a4', name: '결재영역', systemCode: 'ERP', version: { ver: 1, state: 'review', baseVer: null, rev: 1 } });

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

async function open(path: string, who = 'tmodin', rows?: StdAlignRow[], setup?: (f: FakeStd) => void) {
  const f = fakeStd(meOf(who), { areas: [A1, A2, NEW, REVIEW], ...(rows ? { rows } : {}) });
  setup?.(f);
  renderApp(path, f.responder);
  await waitFor(() => expect($('#chips')).not.toBeNull());
  await waitFor(() => expect(document.querySelectorAll('#rows tr').length).toBeGreaterThan(0));
  return f;
}

describe('진단 문구 · 미등록 표시', () => {
  it('[BH-standardize-012] 판정 칸 — 코드 + 목업 진단 문구(사유 라벨 아님)', async () => {
    await open('/standardize?area=a1');
    expect(trOf('at1').querySelector('.dx')!.textContent).toBe('T-HAVE 사전에 있음 T-000123');
    expect(trOf('at7').querySelector('.dx')!.textContent).toBe('T-WAIT 용어 신청 진행 중');
    expect(trOf('E2').querySelector('.dx')!.textContent).toBe('E-NAME 테이블명 미정 — 엔터티 용어 신청');
    expect(trOf('at1').querySelector('.dx')!.textContent).not.toContain('용어 미지정');
  });
  it('[BH-standardize-013] 미등록 행 — ‘W-UNREG 미등록 단어 ‘X’’ · 이름 칸 아랫줄 ‘‘X’ 미등록’(서버가 단어를 안 주면 이름)', async () => {
    await open('/standardize?area=a1', 'tmodin', [...ROWS, row({ itemId: 'u2', name: '빙글코드', st: 'unreg', code: 'W-UNREG', reason: 'term_missing', s: 'unreg', actions: ['cand_register', 'keep_ex'] })]);
    expect(trOf('at3').querySelector('.dx')!.textContent).toBe('W-UNREG 미등록 단어 ‘수령자’');
    expect(trOf('u2').querySelector('.dx')!.textContent).toBe('W-UNREG 미등록 단어 ‘빙글코드’');
    expect(trOf('u2').textContent).toContain('‘빙글코드’ 미등록');
  });
});

describe('처음 표준화 진행 띠', () => {
  it('[BH-standardize-054] 확정한 적 없는 영역 — 띠 4단계 · 끝난 단계 ✓ + 건수 · ②에 목록 안내', async () => {
    await open('/standardize?area=a3');
    const band = $('#flow-slot .flowband')!;
    expect(band.getAttribute('aria-label')).toBe('처음 표준화 진행 — 지금 2단계 표준 입히기');
    const li = [...band.querySelectorAll('li')];
    expect(li.map((x) => x.className)).toEqual(['done', 'cur', 'todo', 'todo']);
    expect(li[0]!.textContent).toBe('✓모델 등록 끝남엔터티 3 · 속성 7');
    expect(li[1]!.getAttribute('aria-current')).toBe('step');
    expect(li[1]!.textContent).toContain('사전에 있음 2');
    expect(li[1]!.textContent).toContain('아래 목록에서 [사전에 있음]을 골라 [선택 적용]');
    expect(li[2]!.textContent).toContain('조합 가능 1 · 미등록 단어 · 기준 위반 2 · 신청 중 1');
    // 배너 순서 — 띠 다음에 승인 띠 · 맥락 띠(목업 35줄)
    expect(band.closest('#flow-slot')!.previousElementSibling!.className).toBe('page-header');
  });
  it('[BH-standardize-054] 확정한 적 있는 영역 — 띠 없음', async () => {
    await open('/standardize?area=a1');
    expect($('.flowband')).toBeNull();
  });
  it('[BH-standardize-054] [닫기] — 이 영역에서 다시 안 보이고 초점은 켜진 상태 칩으로', async () => {
    await open('/standardize?area=a3');
    fireEvent.click($('[data-flow-x]')!);
    await waitFor(() => expect($('.flowband')).toBeNull());
    expect(document.activeElement).toBe($('#chips .chip.on'));
    expect(document.body.textContent).toContain('‘처음 표준화’ 진행 띠를 닫았습니다');
    cleanup();
    await open('/standardize?area=a3');
    expect($('.flowband')).toBeNull();
  });
  it('[BH-standardize-054] 화면의 주 버튼([선택 적용] 켜짐)이 보이면 띠 버튼은 보조, 선택을 지우면 다시 주 버튼', async () => {
    const rows = ROWS.filter((r) => r.st !== 'okapply' && r.st !== 'req'); // 기본 체크 행 없음
    await open('/standardize?area=a3', 'tmodin', rows);
    const wiz = () => $('#flow-slot a[data-flow-act="wiz"]')!;
    expect(wiz().textContent).toBe('용어 자동분석');
    expect(wiz().getAttribute('href')).toBe('/term-wizard?area=a3&from=standardize');
    expect(wiz().classList.contains('primary')).toBe(true);
    // 예외 처리 행 고르기 → [선택 적용] 주 버튼 → 띠는 보조
    fireEvent.click(trOf('at4').querySelector('input[type=checkbox]')!);
    await waitFor(() => expect($('#sd-apply')!.classList.contains('primary')).toBe(true));
    expect(wiz().classList.contains('primary')).toBe(false);
    fireEvent.click(trOf('at4').querySelector('input[type=checkbox]')!);
    await waitFor(() => expect(wiz().classList.contains('primary')).toBe(true));
  });
  it('[BH-standardize-060] ③ 단계에서 용어 신청 · 후보 등록을 고르면 [선택 적용]은 보조', async () => {
    const rows = ROWS.filter((r) => r.st !== 'okapply' && r.st !== 'req'); // 기본 체크 행 없음
    await open('/standardize?area=a3', 'tmodin', rows);
    fireEvent.click(trOf('E2').querySelector('input[type=checkbox]')!);
    await waitFor(() => expect($('#sd-n')!.textContent).toBe('1건 선택'));
    expect($('#sd-apply')!.classList.contains('primary')).toBe(false);
    // 확정한 적 있는 영역(띠 없음)에서는 그대로 주 버튼
    cleanup();
    await open('/standardize?area=a1', 'tmodin', rows);
    fireEvent.click(trOf('E2').querySelector('input[type=checkbox]')!);
    await waitFor(() => expect($('#sd-n')!.textContent).toBe('1건 선택'));
    expect($('#sd-apply')!.classList.contains('primary')).toBe(true);
  });
  it('[BH-standardize-054] 승인 띠 [반영]이 보이면 띠 버튼은 보조', async () => {
    const rows = [...ROWS.filter((r) => r.st !== 'okapply'), row({ itemId: 'd1', st: 'okapply', code: 'T-DONE', actions: ['apply_term'], proposal: { termId: 'T-9', name: 'd1', phys: 'D1', domainId: null } })];
    await open('/standardize?area=a3', 'tmodin', rows);
    expect($('#done-band')).not.toBeNull();
    expect($('#flow-slot')!.nextElementSibling!.id).toBe('done-band');
  });
  it('[BH-standardize-054] 모델러가 아닌 사용자 — 조회 전용 띠 다음에 진행 띠, 버튼 대신 ‘모델러가 처리할 단계’', async () => {
    await open('/standardize?area=a3', 'tview');
    const band = $('#flow-slot .flowband')!;
    expect($('#ro-band')!.nextElementSibling!.id).toBe('flow-slot');
    expect(band.textContent).toContain('모델러가 처리할 단계');
    expect(band.querySelector('a.btn')).toBeNull();
  });
  it('[BH-standardize-054] 결재 중 — 버튼 흐리게 + 이유, 누르면 이유 알림', async () => {
    await open('/standardize?area=a4');
    const band = $('#flow-slot .flowband')!;
    expect(band.querySelector('#fb-why')!.textContent).toBe('확정 결재 중이라 지금은 바꿀 수 없습니다');
    const dim = band.querySelector<HTMLElement>('[data-flow-no]')!;
    expect(dim.getAttribute('aria-disabled')).toBe('true');
    expect(dim.getAttribute('aria-describedby')).toBe('fb-why');
    fireEvent.click(dim);
    await waitFor(() => expect($('#toasts')!.textContent).toContain('확정 결재 중이라 지금은 바꿀 수 없습니다'));
  });
});
