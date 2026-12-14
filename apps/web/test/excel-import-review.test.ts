// @vitest-environment jsdom
// 사전 엑셀 일괄 5단계 결과 검토 · 보정(SC-13) — 가상화 표 · 칸 보정 · 되돌리기 · 행 상세 · 자동 수정 미리보기 · 찾아 바꾸기 · 내려받기.
// 가짜 서버(dictBatchServer.ts — 계약 조각 dict-batch.openapi.json 모양: rows 키셋 쪽 · POST fixes 재판정 · files). 기준: docs/ux/mockups/excel-import.html data-step="5".
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement, createRef } from 'react';
import { MemoryRouter } from 'react-router';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { DICT_BATCH_UNDO_MAX } from '@neodb/rules';
import { renderApp } from './render';
import { meOf } from './fixtures';
import { batchOf, fakeBatches, rowOf, sentTo, type FakeBatches } from './dictBatchServer';
import { ReviewStep } from '../src/pages/excel-import/ReviewStep';
import type { DictBatchPort } from '../src/pages/excel-import/dictBatchPort';
import { ToastProvider, Toasts } from '../src/shell/Toast';
import type { DictBatch, DictBatchFixes, DictBatchRow } from '../src/pages/excel-import/types';

const ROWS = (): DictBatchRow[] => [
  rowOf({ n: 1, values: { name: '산출물승인일자', abbr: 'DLVRBL_APRV_YMD', dom: '연월일C8', desc: '승인한 날짜' } }),
  rowOf({ n: 2, st: 'err', rule: 'D-NOTFOUND', bad: 'dom', why: "도메인 '연월일C9' 없음", values: { name: '프로젝트종료일자', abbr: 'PRJ_END_YMD', dom: '연월일C9', desc: '종료 날짜' } }),
  rowOf({ n: 3, st: 'err', rule: 'T-SPACE', bad: 'name', why: '용어명에 공백', values: { name: '산출물 검수 일자', abbr: '—', dom: '연월일C8', desc: '검수한 날짜' } }),
  rowOf({ n: 4, st: 'chg', itemId: 'T-0425', itemVer: 3, why: '설명 1칸 바뀜', warn: '도메인 변경 — 사용 중 컬럼 재검토 알림', old: { desc: '제출자 이름' }, values: { name: '산출물제출자명', abbr: 'DLVRBL_SBMTR_NM', dom: '명V100', desc: '제출한 사람 이름' } }),
  rowOf({ n: 5, st: 'conflict', itemId: 'T-0201', why: '같은 칸을 서로 고침', three: [{ field: 'desc', base: '수주한 금액', cur: '계약 수주 금액(원)', file: '계약 수주 금액' }], values: { name: '수주금액', abbr: 'WINCON_AMT', dom: '금액N15', desc: '계약 수주 금액' } }),
  rowOf({ n: 6, st: 'pick', why: '분해 후보 2개', cands: ['검사+결과+의견+내용 · INSP_RSLT_OPNN_CN', '검+사+결과+의견+내용 · INSP_RSLT_OPNN_CN'], pick: null, values: { name: '검사결과의견내용', abbr: '—', dom: '내용V1000', desc: '의견' } }),
  rowOf({ n: 7, st: 'waitDiff', itemId: 'T-0411', doc: 'REQ-2026-0016', why: 'REQ-2026-0016 진행 중', values: { name: '산출물명', abbr: 'DLVRBL_NM', dom: '명V100', desc: '정식 이름' } }),
  rowOf({ n: 8, st: 'pre', doc: 'REQ-2026-0014', word: '품질검토', why: "단어 '품질검토' 승인 후 재검증(REQ-2026-0014)", values: { name: '품질검토일자', abbr: 'QLTRVW_YMD', dom: '연월일C8', desc: '품질 검토 날짜' } }),
  rowOf({ n: 9, r: null, st: 'missing', itemId: 'T-0410', why: '기준본에 있었는데 파일에 없음', values: { name: '산출물ID', abbr: 'DLVRBL_ID', dom: 'ID V10', desc: '식별자' } }),
  rowOf({ n: 10, st: 'waitSame', itemId: 'T-0430', doc: 'REQ-2026-0013', why: 'REQ-2026-0013 진행 중(같은 내용)', values: { name: '산출물기본', abbr: 'DLVRBL_M', dom: '—', desc: '기본 정보' } }),
  rowOf({ n: 11, st: 'same', itemId: 'T-0101', why: '바뀐 것 없음', values: { name: '요구사항ID', abbr: 'DEMND_MATER_ID', dom: 'ID V10', desc: '요구사항 식별자' } }),
  rowOf({ n: 12, st: 'err', rule: 'T-SPACE', bad: 'name', why: '용어명에 공백', values: { name: '검수 결과 일자', abbr: '—', dom: '연월일C8', desc: '결과 날짜' } }),
];

function setup(meId = 'tmod', prep?: (f: FakeBatches) => void, path = '/excel-import') {
  const f = fakeBatches(meOf(meId));
  f.readSteps = 1;
  f.rows = ROWS();
  f.countRows = true;
  prep?.(f);
  renderApp(path, f.responder);
  return f;
}
const $ = <E extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<E>(sel);
const $$ = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)];
const findEl = <E extends HTMLElement = HTMLElement>(sel: string) =>
  waitFor(() => {
    const el = document.querySelector<E>(sel);
    if (!el) throw new Error(`없음: ${sel}`);
    return el;
  });
const onStep = () => $('.stepview.on')?.getAttribute('data-step');
const next = () => fireEvent.click($('#next')!);
const toasts = () => $('#toasts')?.textContent ?? '';
const gridNs = () => $$('#grid-body tr[data-n]').map((tr) => Number(tr.dataset.n));
const rowTr = (n: number) => $(`#grid-body tr[data-n="${n}"]`)!;
const fixes = (f: FakeBatches) => sentTo(f, 'POST', /\/fixes$/).map((s) => s.body as DictBatchFixes);
const saves = (f: FakeBatches) => fixes(f).filter((b) => !b.preview);
const toastBtn = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('#toasts button')].reverse().find((b) => b.textContent === label)!;
const xlsx = () => {
  const f = new File(['x'], '요구사항관리_용어_2차.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  Object.defineProperty(f, 'size', { value: 38 * 1024 });
  return f;
};
/** 1 → 2 → 파일 → 3 → 4 → 5(결과 검토, 행을 다 받을 때까지) */
async function toReview(rowsN = ROWS().length, loaded = true) {
  await findEl('#next');
  next();
  const input = await findEl<HTMLInputElement>('#file-in');
  Object.defineProperty(input, 'files', { value: [xlsx()], configurable: true });
  fireEvent.change(input);
  await waitFor(() => expect($<HTMLButtonElement>('#next')!.disabled).toBe(false));
  next();
  await waitFor(() => expect(onStep()).toBe('3'));
  await findEl('#map-body tr');
  next();
  await waitFor(() => expect(onStep()).toBe('5'));
  if (loaded) await waitFor(() => expect($('#rows-loading')).toBeNull());
  await waitFor(() => expect(gridNs().length).toBe(Math.min(rowsN, 35)));
}
/** 오류 칸에 값을 넣고 Enter */
async function typeCell(n: number, f: string, v: string) {
  const td = await findEl(`#grid-body tr[data-n="${n}"] td[data-f="${f}"]`);
  td.focus();
  td.textContent = v;
  fireEvent.keyDown(td, { key: 'Enter' });
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('결과 표 · 칩 · 범례', () => {
  it('[BH-excel-import-058][BH-excel-import-061] 행마다 원본 행 · 상태 배지 · 행 색 · 경고 아이콘 · 종류별 칸 · 사유 · 규칙, 범례', async () => {
    setup();
    await toReview();
    expect($$('#grid-head th').map((t) => t.textContent)).toEqual(['행', '상태', '용어명', '약어 계산', '도메인', '설명', '사유 · 규칙']);
    const r2 = [...rowTr(2).querySelectorAll('td')].map((td) => td.textContent);
    expect(r2).toEqual(['3', '오류', '프로젝트종료일자', 'PRJ_END_YMD', '연월일C9', '종료 날짜', "D-NOTFOUND 도메인 '연월일C9' 없음"]);
    expect(rowTr(2).className).toContain('row-danger');
    expect(rowTr(1).querySelector('.badge')!.className).toBe('badge b-success');
    expect(rowTr(11).className).toContain('row-mute');
    expect(rowTr(4).querySelector('[aria-label="경고"]')).not.toBeNull();
    expect(rowTr(9).querySelector('td')!.textContent).toBe('—');
    expect($('#legend')!.textContent).toBe('녹색 신청회색 제외파랑 같은 내용 결재 중주황 확인·선택·보류붉은색 오류 경고(신청 가능, 기록)전후 = 바뀐 칸');
  });

  it('[BH-excel-import-041] 칩 — 전체 · 오류 · 충돌 · 후보 선택 · 신규 · 변경(건수, 0건 흐리게), 누르면 그 상태만 · 눌림 · 포커스 유지', async () => {
    setup('tmod', (f) => (f.rows = ROWS().filter((r) => r.st !== 'conflict')));
    await toReview(11);
    expect($$('#chips [role="group"] .chip').map((c) => c.textContent)).toEqual(['전체 11', '오류 3', '충돌 0', '후보 선택 1', '신규 1', '변경 1']);
    expect($('#chips [data-f="conflict"]')!.className).toContain('zero');
    fireEvent.click($('#chips [data-f="err"]')!);
    await waitFor(() => expect(gridNs()).toEqual([2, 3, 12]));
    expect($('#chips [data-f="err"]')!.getAttribute('aria-pressed')).toBe('true');
    await waitFor(() => expect(document.activeElement).toBe($('#chips [data-f="err"]')));
  });

  it('[BH-excel-import-042] 더보기… 에서 다른 상태로 거르면 첫 항목이 ‘다른 상태 해제’', async () => {
    setup();
    await toReview();
    const sel = $<HTMLSelectElement>('#more-f')!;
    expect([...sel.options].map((o) => o.textContent)).toEqual(['더보기…', '동일 1', '같은 내용 결재 중 1', '다른 내용 결재 중 1', '선행 승인 1', '빠짐 1']);
    fireEvent.change(sel, { target: { value: 'same' } });
    await waitFor(() => expect(gridNs()).toEqual([11]));
    expect($<HTMLSelectElement>('#more-f')!.options[0]!.textContent).toBe('다른 상태 해제');
  });

  it('[BH-excel-import-060][BH-excel-import-059] 맞는 행이 없으면 표 · 패널 안내, 행 클릭 · Enter로 패널이 그 행으로', async () => {
    setup();
    await toReview();
    fireEvent.click(rowTr(4));
    await waitFor(() => expect($('#pn-row h2')!.textContent).toBe('5행 · 산출물제출자명'));
    expect(rowTr(4).className).toContain('sel');
    fireEvent.keyDown(rowTr(5), { key: 'Enter' });
    await waitFor(() => expect($('#pn-row h2')!.textContent).toBe('6행 · 수주금액'));
    fireEvent.click($('#chips [data-f="err"]')!);
    fireEvent.click($('#errbar [data-rule="D-NOTFOUND"]')!);
    fireEvent.click($('#recent-f')!);
    // 방금 바꾼 행이 없으면 켜지지 않는다 → 오류 규칙만
    await waitFor(() => expect(gridNs()).toEqual([2]));
  });
});

describe('오류 요약 · 다음 오류', () => {
  it('[BH-excel-import-053][BH-excel-import-054] 오류 n · 규칙별 단추(코드 · 이름 · 건수), 누르면 그 규칙만 · 다시 누르면 해제 · 포커스 유지', async () => {
    setup();
    await toReview();
    expect($('#errbar b')!.textContent).toBe('오류 3');
    expect($$('#errbar [data-rule]').map((b) => b.textContent)).toEqual(["D-NOTFOUND 도메인 없음 1", 'T-SPACE 이름 공백 2']);
    fireEvent.click($('#errbar [data-rule="T-SPACE"]')!);
    await waitFor(() => expect(gridNs()).toEqual([3, 12]));
    await waitFor(() => expect(document.activeElement).toBe($('#errbar [data-rule="T-SPACE"]')));
    expect($('#errbar [data-rule="T-SPACE"]')!.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click($('#errbar [data-rule="T-SPACE"]')!);
    await waitFor(() => expect(gridNs().length).toBe(12));
  });

  it('[BH-excel-import-056] F8 · [다음 오류] = 다음 오류 행 선택 + 고칠 칸에 포커스, 지금 보기에 없으면 필터를 풀고, 없으면 토스트', async () => {
    const f = setup();
    await toReview();
    fireEvent.change($('#more-f')!, { target: { value: 'same' } });
    await waitFor(() => expect(gridNs()).toEqual([11]));
    fireEvent.keyDown(document.body, { key: 'F8' });
    await waitFor(() => expect(gridNs().length).toBe(12));
    await waitFor(() => expect(document.activeElement).toBe($('#grid-body tr[data-n="2"] td[data-f="dom"]')));
    expect($('#pn-row h2')!.textContent).toBe('3행 · 프로젝트종료일자');
    fireEvent.click($('#next-err')!);
    await waitFor(() => expect(document.activeElement).toBe($('#grid-body tr[data-n="3"] td[data-f="name"]')));
    // 오류가 없으면
    f.judge = (n) => ({ ...n, st: 'new', rule: null, bad: null, why: '신규' });
    for (const n of [2, 3, 12]) {
      await typeCell(n, n === 2 ? 'dom' : 'name', n === 2 ? '연월일C8' : `고친이름${n}`);
      await waitFor(() => expect(rowTr(n).querySelector('.badge')!.textContent).toBe('신규'));
    }
    fireEvent.keyDown(document.body, { key: 'F8' });
    await waitFor(() => expect(toasts()).toContain('남은 오류가 없습니다'));
  });

  it('[BH-excel-import-055][BH-excel-import-093] 오류가 없으면 ‘오류 없음 · 처음 오류 n → 0’ + 남은 확인, 하단 안내', async () => {
    const f = setup();
    await toReview();
    expect($('#hint')!.textContent).toBe('오류 3행은 신청에서 빠집니다 · F8 다음 오류');
    f.judge = (n) => ({ ...n, st: 'new', rule: null, bad: null, why: '신규' });
    for (const n of [2, 3, 12]) {
      await typeCell(n, n === 2 ? 'dom' : 'name', n === 2 ? '연월일C8' : `고친이름${n}`);
      await waitFor(() => expect(rowTr(n).querySelector('.badge')!.textContent).toBe('신규'));
    }
    await waitFor(() => expect($('#errbar')!.textContent).toBe('오류 없음 처음 오류 3 → 0 남은 확인: 경고 확인 1 · 후보 미선택 1 · 충돌 1 · 보류 2 · 빠짐 1'));
    expect($('#hint')!.textContent).toBe('오류 없음 · 남은 확인: 경고 확인 1 · 후보 미선택 1 · 충돌 1 · 보류 2 · 빠짐 1');
    expect($('#next')!.textContent).toBe('신청 준비');
    fireEvent.click($('#prev')!);
    await waitFor(() => expect(onStep()).toBe('3'));
  });
});

describe('칸 보정 · 다시 검증', () => {
  it('[BH-excel-import-063][BH-excel-import-064][BH-excel-import-062] 오류 칸(붉은 칸 · 툴팁 · 화면 읽기) → 고친 뒤 Enter = 같은 규칙으로 다시 판정 · 저장 · 토스트 + [실행 취소], 고친 칸은 파일 값 취소선', async () => {
    const f = setup();
    await toReview();
    const td = $('#grid-body tr[data-n="2"] td[data-f="dom"]')!;
    expect(td.className).toBe('cell-err mono');
    expect(td.getAttribute('contenteditable')).toBe('true');
    expect(td.title).toBe("D-NOTFOUND: 도메인 '연월일C9' 없음");
    expect(td.getAttribute('aria-label')).toBe("3행 도메인명 — 오류 D-NOTFOUND: 도메인 '연월일C9' 없음 · Enter 다시 검증 · Esc 파일 값");
    await typeCell(2, 'dom', '연월일C8');
    await waitFor(() => expect(toasts()).toContain('3행 다시 검증 — 통과 · 신규'));
    expect(toastBtn('실행 취소')).toBeTruthy();
    // 미리보기(저장 없음) → 저장, 둘 다 칸 입력(source cell) · If-Match
    expect(fixes(f).map((b) => [b.source, !!b.preview, b.edits])).toEqual([
      ['cell', true, [{ n: 2, values: { dom: '연월일C8' } }]],
      ['cell', false, [{ n: 2, values: { dom: '연월일C8' } }]],
    ]);
    const fixed = rowTr(2).querySelector<HTMLElement>('td.cell-fix')!;
    expect(fixed.title).toBe('파일 값: 연월일C9');
    expect(fixed.textContent).toBe('연월일C9파일 값 연월일C9, 고친 값 연월일C8');
    expect(rowTr(4).querySelector('td.cell-chg')!.textContent).toBe('제출자 이름현재 사전 제출자 이름, 파일 값 제출한 사람 이름');
    expect($('#saved')!.textContent).toMatch(/^UP-2026-0007 · 임시 저장 \d\d:\d\d$/);
    expect($('#chips [data-f="err"]')!.textContent).toBe('오류 2');
  });

  it('[BH-excel-import-065][BH-excel-import-072][BH-excel-import-073] 빈 값 · 검증 실패 값은 저장하지 않고 칸에 남김(붉게 · aria-invalid · 표 위 알림), Esc = 파일 값', async () => {
    const f = setup();
    await toReview();
    await typeCell(2, 'dom', '');
    await waitFor(() => expect($('#cellmsg')!.textContent).toBe("3행 도메인명 ‘’ — 빈 값은 쓸 수 없습니다. 저장하지 않았습니다 · 고친 뒤 Enter, 파일 값으로 되돌리려면 Esc"));
    expect(fixes(f)).toEqual([]);
    // 서버 미리보기가 같은 칸 오류를 돌려주면 저장하지 않는다
    await typeCell(2, 'dom', 'BAD도메인');
    await waitFor(() => expect($('#cellmsg')!.textContent).toBe('3행 도메인명 ‘BAD도메인’ — 규칙 위반 — BAD도메인. 저장하지 않았습니다 · 고친 뒤 Enter, 파일 값으로 되돌리려면 Esc'));
    const td = $('#grid-body tr[data-n="2"] td[data-f="dom"]')!;
    expect(td.className).toBe('cell-bad mono');
    expect(td.getAttribute('aria-invalid')).toBe('true');
    expect(td.textContent).toBe('BAD도메인');
    expect($('#cellmsg')!.hidden).toBe(false);
    expect(saves(f)).toEqual([]);
    fireEvent.keyDown($('#grid-body tr[data-n="2"] td[data-f="dom"]')!, { key: 'Escape' });
    await waitFor(() => expect($('#cellmsg')!.hidden).toBe(true));
    expect($('#grid-body tr[data-n="2"] td[data-f="dom"]')!.textContent).toBe('연월일C9');
  });

  it('[BH-excel-import-064] 칸은 통과했지만 행이 아직 오류 · 구성 단어 승인 대기 보류 — 서버 판정 그대로 알림', async () => {
    const f = setup();
    await toReview();
    f.judge = (n, _p, src) => (n.n === 3 ? { ...n, st: 'pre', rule: null, bad: null, why: "단어 '검수' 승인 후 재검증" } : src === 'cell' ? { ...n, st: 'err', rule: 'D-NOTFOUND', bad: 'desc', why: '다른 칸 문제' } : n);
    await typeCell(2, 'dom', '연월일C8');
    await waitFor(() => expect(toasts()).toContain('3행 다시 검증 — 칸은 통과했지만 아직 오류: 다른 칸 문제'));
    await typeCell(3, 'name', '산출물검수일자');
    await waitFor(() => expect(toasts()).toContain('4행 다시 검증 — 형식은 통과 · 구성 단어 승인 대기로 보류'));
    expect(rowTr(3).querySelector('.badge')!.textContent).toBe('선행 승인 필요');
  });
});

describe('되돌리기', () => {
  it('[BH-excel-import-044][BH-excel-import-045][BH-excel-import-043] 마지막 작업 · 시각(최근 6개 툴팁), [되돌리기 (n)] = 가장 최근 작업을 서버에 되돌림 · 토스트 · 방금 바꾼 행만', async () => {
    const f = setup();
    await toReview();
    fireEvent.click($('#recent-f')!);
    await waitFor(() => expect(toasts()).toContain('아직 바꾼 행이 없습니다'));
    expect($('#recent-f')!.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click($('#undo-btn')!);
    await waitFor(() => expect(toasts()).toContain('되돌릴 작업이 없습니다'));
    await typeCell(2, 'dom', '연월일C8');
    await waitFor(() => expect($('#undo-last')!.textContent).toMatch(/^마지막 작업: 3행 도메인명 고침 · \d\d:\d\d$/));
    await typeCell(3, 'name', '산출물검수일자');
    await waitFor(() => expect($('#undo-btn')!.textContent).toBe('되돌리기 (2)'));
    expect($('#undo-last')!.title).toMatch(/^\d\d:\d\d 4행 용어명 고침 \/ \d\d:\d\d 3행 도메인명 고침$/);
    fireEvent.click($('#recent-f')!);
    await waitFor(() => expect(gridNs()).toEqual([3]));
    fireEvent.click($('#recent-f')!);
    fireEvent.click($('#undo-btn')!);
    await waitFor(() => expect(toasts()).toContain('되돌렸습니다 — 4행 용어명 고침 · 남은 작업 1개'));
    const u = saves(f).filter((b) => b.source === 'undo');
    expect(u).toEqual([{ source: 'undo', edits: [{ n: 3, values: { name: '산출물 검수 일자' } }] }]);
    expect(rowTr(3).querySelector('.badge')!.textContent).toBe('오류');
    expect($('#undo-btn')!.textContent).toBe('되돌리기 (1)');
  });

  it('[BH-excel-import-074][TP3105-R4-01] 토스트 [실행 취소] — 뒤 작업이 저장을 끝냈어도 다른 칸이면 그 작업만 되돌림(D-102), 남은 작업은 Ctrl+Z', async () => {
    const f = setup();
    await toReview();
    await typeCell(2, 'dom', '연월일C8');
    await waitFor(() => expect(toasts()).toContain('3행 다시 검증'));
    const first = toastBtn('실행 취소');
    await typeCell(3, 'name', '산출물검수일자');
    await waitFor(() => expect(toasts()).toContain('4행 다시 검증'));
    await waitFor(() => expect($('#undo-btn')!.textContent).toBe('되돌리기 (2)'));
    fireEvent.click(first);
    await waitFor(() => expect(toasts()).toContain('되돌렸습니다 — 3행 도메인명 고침 · 남은 작업 1개'));
    expect(toasts()).not.toContain('이 작업 뒤에');
    expect(saves(f).filter((b) => b.source === 'undo')).toEqual([{ source: 'undo', edits: [{ n: 2, values: { dom: '연월일C9' } }] }]);
    expect($('#undo-last')!.textContent).toMatch(/^마지막 작업: 4행 용어명 고침 · \d\d:\d\d$/);
    fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true });
    await waitFor(() => expect(toasts()).toContain('되돌렸습니다 — 4행 용어명 고침'));
    expect($('#undo-btn')!.textContent).toBe('되돌리기 (0)');
    expect(saves(f).filter((b) => b.source === 'undo').length).toBe(2);
  });

  it('[BH-excel-import-045][TP4002b-R06] 되돌리기 기록은 최근 DICT_BATCH_UNDO_MAX(50)개 — 51번째 작업(가장 오래된)은 목록에서 빠져 서버에 되돌리지 않는다', async () => {
    expect(DICT_BATCH_UNDO_MAX).toBe(50);
    const f = setup();
    await toReview();
    // 저장된 칸이 다시 오류 칸으로 남게 판정 — 같은 칸을 계속 고칠 수 있게(표에서는 오류 칸만 고친다). 칸 고치기 = 미리보기(홀수 번째) → 저장(짝수 번째)
    let calls = 0;
    f.judge = (n, _p, src) => (src !== 'cell' || n.n !== 2 ? n : ++calls % 2 ? { ...n, st: 'new', rule: null, bad: null, why: '신규' } : { ...n, st: 'err', rule: 'D-NOTFOUND', bad: 'dom', why: '없는 도메인' });
    const N = DICT_BATCH_UNDO_MAX + 1;
    for (let i = 1; i <= N; i += 1) {
      await typeCell(2, 'dom', `연월일C${i}`);
      await waitFor(() => expect($('#undo-btn')!.textContent).toBe(`되돌리기 (${Math.min(i, DICT_BATCH_UNDO_MAX)})`));
    }
    for (let i = DICT_BATCH_UNDO_MAX; i >= 1; i -= 1) {
      fireEvent.click($('#undo-btn')!);
      await waitFor(() => expect($('#undo-btn')!.textContent).toBe(`되돌리기 (${i - 1})`));
    }
    const u = saves(f).filter((b) => b.source === 'undo').map((b) => b.edits[0]!.values?.dom);
    // N번째부터 2번째 작업까지 되돌림 = 앞 값 연월일C(N-1) … 연월일C1 — 첫 작업(파일 값 연월일C9로 되돌림)은 빠졌다
    expect(u).toEqual(Array.from({ length: DICT_BATCH_UNDO_MAX }, (_, j) => `연월일C${N - 1 - j}`));
    fireEvent.click($('#undo-btn')!);
    await waitFor(() => expect(toasts()).toContain('되돌릴 작업이 없습니다'));
    expect(saves(f).filter((b) => b.source === 'undo')).toHaveLength(DICT_BATCH_UNDO_MAX);
  }, 60_000);

  it('[BH-excel-import-046] Ctrl+Z — 입력 칸에 포커스가 있거나 창이 열려 있으면 동작하지 않음', async () => {
    const f = setup();
    await toReview();
    await typeCell(2, 'dom', '연월일C8');
    await waitFor(() => expect($('#undo-btn')!.textContent).toBe('되돌리기 (1)'));
    fireEvent.keyDown($('#more-f')!, { key: 'z', ctrlKey: true });
    fireEvent.keyDown($('#grid-body tr[data-n="3"] td[data-f="name"]')!, { key: 'z', ctrlKey: true });
    fireEvent.keyDown(document.body, { key: 'h', ctrlKey: true });
    await findEl('#mo-fr .overlay.open');
    fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true });
    await new Promise((r) => setTimeout(r, 30));
    expect(saves(f).filter((b) => b.source === 'undo')).toEqual([]);
    expect($('#undo-btn')!.textContent).toBe('되돌리기 (1)');
  });
});

describe('행 상세 패널', () => {
  it('[BH-excel-import-079][BH-excel-import-091] 머리(행 · 이름) · 상태 배지 · 처리, 값 비교 3열(현재 사전 · 파일 원본 · 보정 값) · 항목 ID, 경고 배너', async () => {
    setup();
    await toReview();
    fireEvent.click(rowTr(4));
    await waitFor(() => expect($('#pn-row h2')!.textContent).toBe('5행 · 산출물제출자명'));
    expect($('#pn-row .rp-sub')!.textContent).toBe('변경 · 처리: 변경 신청');
    const cmp = $$('#pn-cmp tbody tr').map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent));
    expect(cmp).toEqual([
      ['용어명', '산출물제출자명', '산출물제출자명', '—'],
      ['도메인명', '명V100', '명V100', '—'],
      ['설명', '제출자 이름', '제출한 사람 이름', '—'],
      ['항목 ID', 'T-0425'],
    ]);
    expect($('#pn-warn')!.textContent).toBe('도메인 변경 — 사용 중 컬럼 재검토 알림');
    fireEvent.click(rowTr(1));
    await waitFor(() => expect($('#pn-row h2')!.textContent).toBe('2행 · 산출물승인일자'));
    expect($$('#pn-cmp tbody tr').at(-1)!.textContent).toBe('항목 ID(없음 — 이름+약어로 짝짓기)');
    expect($('#pn-cmp tbody td.nov')!.textContent).toBe('—');
  });

  it('[BH-excel-import-080] 충돌 — 칸 단위 3방향 비교, 기본 현재 값 유지, 파일 값을 고르면 선택 저장 · 되돌리기 기록', async () => {
    const f = setup();
    await toReview();
    fireEvent.click(rowTr(5));
    await waitFor(() => expect($('#pn-row .section-t')!.textContent).toBe('칸 단위 3방향 비교 · 설명'));
    expect($$('#pn-row .three td').map((t) => t.textContent)).toEqual(['내려받은 값', '수주한 금액', '현재 사전', '계약 수주 금액(원)', '파일 값', '계약 수주 금액']);
    expect($<HTMLInputElement>('#pn-row input[value="keep"]')!.checked).toBe(true);
    fireEvent.click($('#pn-row input[value="file"]')!);
    await waitFor(() => expect($<HTMLInputElement>('#pn-row input[value="file"]')!.checked).toBe(true));
    expect(saves(f)).toEqual([{ source: 'choice', edits: [{ n: 5, choice: 'file' }] }]);
    expect($('#undo-last')!.textContent).toMatch(/^마지막 작업: 6행 충돌 처리 선택/);
  });

  it('[BH-excel-import-081][BH-excel-import-083] 결재 중 · 선행 승인 배너 + [결재 보기]', async () => {
    setup();
    await toReview();
    fireEvent.click(rowTr(10));
    await waitFor(() => expect($('#pn-wait')!.textContent).toBe('REQ-2026-0013 진행 중 — 같은 내용이라 제외합니다.결재 보기'));
    expect($('#pn-wait a')!.getAttribute('href')).toBe('/approvals?doc=REQ-2026-0013');
    fireEvent.click(rowTr(7));
    await waitFor(() => expect($('#pn-wait')!.textContent).toBe('REQ-2026-0016 진행 중 — 고친 값은 보류로 보존됩니다. 그 신청이 끝나면 [보류 행 다시 검증]으로 이어갑니다.결재 보기'));
    fireEvent.click(rowTr(8));
    await waitFor(() => expect($('#pn-pre')!.textContent).toBe('다른 신청(REQ-2026-0014)의 새 단어 ‘품질검토’가 아직 승인 전입니다. 이 행은 보류되고, 단어가 승인되면 업로드 이력에서 다시 검증해 이어서 신청합니다.결재 보기'));
    expect($('#pn-pre a')!.getAttribute('href')).toBe('/approvals?doc=REQ-2026-0014');
  });

  it('[BH-excel-import-082] 분해 후보 선택 — 고른 후보 저장, 1음절 의심 후보면 토스트', async () => {
    const f = setup();
    await toReview();
    fireEvent.click(rowTr(6));
    await findEl('#pn-row input[name="pk"]');
    fireEvent.click($$('#pn-row input[name="pk"]')[1]!);
    await waitFor(() => expect(toasts()).toContain('1음절 분해는 의심 — 확인 후 선택했습니다'));
    expect(saves(f)).toEqual([{ source: 'pick', edits: [{ n: 6, pick: 1 }] }]);
    expect($$('#pn-row label.cand')[1]!.className).toBe('cand on');
  });

  it('[BH-excel-import-084][BH-excel-import-085][BH-excel-import-086] 오류 행 — 무엇이 틀렸나 · 고치는 법 · 기준 보기 링크 · 수정 제안(검사 미리보기) → [제안 적용]', async () => {
    const f = setup();
    await toReview();
    fireEvent.click(rowTr(3));
    await waitFor(() => expect($('#pn-err .section-t')!.textContent).toBe('무엇이 틀렸나 · T-SPACE'));
    expect($('#pn-err .caption')!.textContent).toBe('용어명에 공백.고치는 법 · 용어명의 공백을 지우세요(예: 산출물 검수 일자 → 산출물검수일자) 기준 보기 · v3.표에서 붉은 칸(용어명)을 바로 고치면 즉시 다시 검증합니다(Enter 확인 · Esc 파일 값).');
    expect($('#pn-err a.rule-ref')!.getAttribute('href')).toBe('/rules?k=term&f=name');
    await waitFor(() => expect($('#pn-sug .chk-line')!.textContent).toBe('검사: 통과 · 신규'));
    expect($('#pn-sug')!.textContent).toContain('산출물 검수 일자용어명 산출물 검수 일자에서 산출물검수일자');
    expect(fixes(f)[0]).toEqual({ source: 'suggest', preview: true, edits: [{ n: 3, values: { name: '산출물검수일자' } }] });
    fireEvent.click($('#apply-fix')!);
    await waitFor(() => expect(toasts()).toContain('4행을 보정했습니다 — 통과 · 신규'));
    expect(saves(f)).toEqual([{ source: 'suggest', edits: [{ n: 3, values: { name: '산출물검수일자' } }] }]);
    // 칸 하나로 풀리지 않는 오류
    fireEvent.click(rowTr(2));
    await waitFor(() => expect($('#pn-err .section-t')!.textContent).toBe('무엇이 틀렸나 · D-NOTFOUND'));
    expect($('#pn-err a.rule-ref')).toBeNull();
    expect($('#pn-sug')).toBeNull();
  });

  it('[BH-excel-import-089][BH-excel-import-090] 빠짐 — 기본 무시, 사용 중지 신청이면 사유 칸 · 안내, 사유는 저장되고 되돌려도 유지', async () => {
    const f = setup();
    await toReview();
    fireEvent.click(rowTr(9));
    await waitFor(() => expect($('#pn-row h2')!.textContent).toBe('—행 · 산출물ID'));
    expect($<HTMLInputElement>('#pn-row input[value="ignore"]')!.checked).toBe(true);
    expect($('#pn-row')!.textContent).toContain('삭제(V0)는 W2 — 여기서는 하지 않습니다.');
    expect($('#ms-why')).toBeNull();
    fireEvent.click($('#pn-row input[value="unuse"]')!);
    const why = await findEl<HTMLInputElement>('#ms-why');
    expect($('label[for="ms-why"]')!.textContent).toBe('사용 중지 사유 *');
    fireEvent.change(why, { target: { value: '더 쓰지 않음' } });
    await waitFor(() => expect(saves(f).at(-1)).toEqual({ source: 'choice', edits: [{ n: 9, unuseWhy: '더 쓰지 않음' }] }), { timeout: 2000 });
    expect(saves(f)[0]).toEqual({ source: 'choice', edits: [{ n: 9, choice: 'unuse' }] });
    fireEvent.click($('#undo-btn')!);
    await waitFor(() => expect(toasts()).toContain('되돌렸습니다 — —행 빠짐 처리 선택'));
    // 되돌리기 본문에 사유가 없다 — 사유는 유지
    expect(saves(f).at(-1)).toEqual({ source: 'undo', edits: [{ n: 9, choice: null }] });
    expect(f.rows.find((r) => r.n === 9)!.unuseWhy).toBe('더 쓰지 않음');
  });
});

describe('조회 전용(dict.request 없음)', () => {
  it('[BH-excel-import-047][BH-excel-import-092][BH-excel-import-094] 되돌리기 · 찾아 바꾸기 · 자동 수정 제안 흐리게 + 사유, 누르면 토스트, 패널 입력 · 표 칸 막힘, [신청 준비] 숨김', async () => {
    const f = setup('town');
    await toReview();
    const ro = '조회 전용 — 사전 신청 권한이 없어 검증 결과 보기까지만 할 수 있습니다';
    for (const id of ['#undo-btn', '#fr-open', '#auto-all']) {
      expect($(id)!.getAttribute('aria-disabled')).toBe('true');
      expect($(id)!.title).toBe(ro);
    }
    fireEvent.click($('#fr-open')!);
    await waitFor(() => expect(toasts()).toContain(ro));
    fireEvent.click($('#auto-all')!);
    fireEvent.keyDown(document.body, { key: 'h', ctrlKey: true });
    expect($('#mo-fr')).toBeNull();
    expect($('#mo-auto')).toBeNull();
    expect($('#grid-body tr[data-n="2"] td[data-f="dom"]')!.getAttribute('contenteditable')).toBe('false');
    fireEvent.click(rowTr(5));
    await waitFor(() => expect($('#pn-ro')!.textContent).toBe('조회 전용 — 사전 신청 권한이 없어 검증 결과 보기까지만 할 수 있습니다. 고치기·선택은 할 수 없습니다.'));
    expect($$('#pn-row input').every((i) => (i as HTMLInputElement).disabled)).toBe(true);
    expect($('#next')).toBeNull();
    expect($('#hint')!.textContent).toBe(ro);
    // 내려받기는 된다(가이드는 dict.view)
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => 'blob:x');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    fireEvent.click($('#dl-err')!);
    await waitFor(() => expect(toasts()).toContain('_오류가이드.xlsx 내려받았습니다'));
    await waitFor(() => expect(sentTo(f, 'GET', /\/files\/guide$/).length).toBe(1));
    expect(fixes(f).filter((b) => !b.preview)).toEqual([]);
  });
});

describe('내려받기', () => {
  it('[BH-excel-import-049][BH-excel-import-051] 오류 가이드 · 보정본 — 서버 파일(필터와 관계없이 전체), 토스트에 건수', async () => {
    const f = setup();
    const created: string[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => 'blob:x');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      created.push(this.download);
    });
    await toReview();
    fireEvent.click($('#chips [data-f="new"]')!);
    expect($('#dl-err')!.textContent).toBe('오류 가이드 (전체 3행)');
    fireEvent.click($('#dl-err')!);
    await waitFor(() => expect(toasts()).toContain('_오류가이드.xlsx 내려받았습니다 — 화면 필터와 관계없이 전체 오류 3행 + 확인 필요 5행'));
    fireEvent.click($('#dl-fix')!);
    await waitFor(() => expect(toasts()).toContain('_보정본.xlsx 내려받았습니다 — 파일의 모든 12행(빠짐 1 포함, 상태 열로 구분) · 숨김 열 · 고친 0행'));
    expect(created.map((x) => x.slice(x.lastIndexOf('_') + 1))).toEqual(['오류가이드.xlsx', '보정본.xlsx']);
    expect(sentTo(f, 'GET', /\/files\/(guide|fixed)$/).length).toBe(2);
  });

  it('[BH-excel-import-050] 오류도 확인 행도 없으면 가이드 없음 토스트', async () => {
    const f = setup('tmod', (x) => (x.rows = [rowOf({ n: 1 }), rowOf({ n: 2, st: 'same', itemId: 'T-1' })]));
    await toReview(2);
    fireEvent.click($('#dl-err')!);
    await waitFor(() => expect(toasts()).toContain('남은 오류도 확인할 행도 없습니다 — 내려받을 가이드가 없습니다'));
    expect(sentTo(f, 'GET', /\/files\//).length).toBe(0);
  });
});

describe('자동 수정 미리보기', () => {
  it('[BH-excel-import-057][BH-excel-import-095][BH-excel-import-097][BH-excel-import-098] 보이는 대상으로 창 — 부제 · 행별 규칙 · 칸 · 파일 값 → 바뀔 값 · 검사, 통과 못 하면 해제, 첫 체크박스 포커스, 머리 체크박스 중간 상태 · 단추 문구', async () => {
    const f = setup();
    await toReview();
    f.judge = (n) => (n.n === 12 ? { ...n, st: 'err', why: '미등록 단어: 검수결과' } : { ...n, st: 'new', rule: null, bad: null, why: '신규' });
    expect($('#auto-all')!.textContent).toBe('자동 수정 제안 2건 미리보기');
    fireEvent.click($('#auto-all')!);
    await findEl('#mo-auto .overlay.open');
    expect($('#auto-sub')!.textContent).toBe('지금 표에 보이는 오류 행 중 자동으로 고칠 수 있는 2건입니다. 그중 1건은 고쳐도 검사를 통과하지 못해 고르지 않았습니다. 적용할 행만 고르세요.');
    expect(fixes(f)[0]).toEqual({ source: 'auto', preview: true, edits: [{ n: 3, values: { name: '산출물검수일자' } }, { n: 12, values: { name: '검수결과일자' } }] });
    const lines = $$('#auto-body tr').map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent));
    expect(lines).toEqual([
      ['', '4', 'T-SPACE', '용어명', '산출물 검수 일자', '산출물검수일자', '통과 · 신규'],
      ['', '13', 'T-SPACE', '용어명', '검수 결과 일자', '검수결과일자', '오류 · 미등록 단어: 검수결과'],
    ]);
    await waitFor(() => expect(document.activeElement).toBe($('#auto-body [data-ap="3"]')));
    expect($<HTMLInputElement>('#auto-body [data-ap="12"]')!.checked).toBe(false);
    expect($$('#auto-body tr')[1]!.className).toBe('skip');
    expect($<HTMLInputElement>('#auto-ck')!.indeterminate).toBe(true);
    expect($('#auto-go')!.textContent).toBe('1건 적용');
    fireEvent.click($('#auto-body [data-ap="3"]')!);
    await waitFor(() => expect($('#auto-go')!.textContent).toBe('적용할 행을 고르세요'));
    expect($<HTMLButtonElement>('#auto-go')!.disabled).toBe(true);
    fireEvent.click($('#auto-ck')!);
    await waitFor(() => expect($('#auto-go')!.textContent).toBe('2건 적용'));
    expect($('#auto-rules')!.children.length).toBe(0);
  });

  it('[BH-excel-import-096][BH-excel-import-099] 규칙이 둘 이상이면 규칙 칩(포커스 유지 · 다른 규칙 포함 건수), [n건 적용] = 창 닫고 고침 · 방금 바꾼 행만 · 토스트 + [실행 취소]', async () => {
    const f = setup('tmod', (x) => {
      x.rows.push(rowOf({ n: 13, st: 'err', rule: 'X-CHECK', bad: 'dom', why: '전각 문자', values: { name: '검토일자', abbr: 'RVW_YMD', dom: '연월일Ｃ８', desc: '검토 날짜' } }));
    });
    await toReview(13);
    f.judge = (n) => (n.n === 12 ? { ...n, st: 'err', bad: 'desc', why: '설명 문제' } : { ...n, st: 'new', rule: null, bad: null, why: '신규' });
    fireEvent.click($('#auto-all')!);
    await findEl('#mo-auto .overlay.open');
    expect($$('#auto-rules .chip').map((c) => c.textContent)).toEqual(['전체 3', 'T-SPACE 이름 공백 2', 'X-CHECK 결재 재검사 1']);
    // 창이 열 때의 첫 포커스(Dialog 효과)가 끝나 포커스가 창 안으로 옮겨진 뒤에 칩을 누른다 — 부하에서 효과가 늦게 돌면 칩 포커스를 덮어쓴다(F-1417)
    await waitFor(() => expect($('#mo-auto')!.contains(document.activeElement)).toBe(true));
    fireEvent.click($('#auto-rules [data-ar="X-CHECK"]')!);
    await waitFor(() => expect($$('#auto-body tr').length).toBe(1));
    await waitFor(() => expect(document.activeElement).toBe($('#auto-rules [data-ar="X-CHECK"]')));
    expect($('#auto-go')!.textContent).toBe('2건 적용(다른 규칙 1건 포함)');
    fireEvent.click($('#auto-go')!);
    await waitFor(() => expect($('#mo-auto')).toBeNull());
    await waitFor(() => expect(toasts()).toContain('자동 수정 2건 적용 · 1건은 고르지 않아 그대로'));
    expect(saves(f)).toEqual([{ source: 'auto', edits: [{ n: 3, values: { name: '산출물검수일자' } }, { n: 13, values: { dom: '연월일C8' } }] }]);
    await waitFor(() => expect(gridNs()).toEqual([3, 13]));
    expect($('#recent-f')!.getAttribute('aria-pressed')).toBe('true');
    expect(toastBtn('실행 취소')).toBeTruthy();
  });

  it('[BH-excel-import-100][BH-excel-import-057] [취소] · Esc = 아무것도 바꾸지 않고 닫고 연 단추로 포커스, 보이는 대상이 없으면 토스트', async () => {
    const f = setup();
    await toReview();
    fireEvent.click($('#auto-all')!);
    await findEl('#mo-auto .overlay.open');
    fireEvent.keyDown($('#mo-auto .overlay')!, { key: 'Escape' });
    await waitFor(() => expect($('#mo-auto')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe($('#auto-all')));
    expect(saves(f)).toEqual([]);
    fireEvent.click($('#errbar [data-rule="D-NOTFOUND"]')!);
    await waitFor(() => expect($('#auto-all')).toBeNull());
    // 대상이 없는 보기에서 단추는 없다 — 모든 대상 행이 보이지 않을 때도 같은 안내(목업 auto-all 0건)
    fireEvent.click($('#errbar [data-rule="D-NOTFOUND"]')!);
    fireEvent.click($('#recent-f')!);
    await waitFor(() => expect(toasts()).toContain('아직 바꾼 행이 없습니다'));
  });
});

describe('찾아 바꾸기', () => {
  it('[BH-excel-import-048][BH-excel-import-101][BH-excel-import-102][BH-excel-import-103][BH-excel-import-109] Ctrl+H = 창 · 찾을 값 포커스, 범위 문구, 입력하면 미리보기 · 요약, 칸 · 옵션 범위 줄, Enter는 바꾸지 않음', async () => {
    const f = setup();
    await toReview();
    fireEvent.keyDown(document.body, { key: 'h', ctrlKey: true });
    await findEl('#mo-fr .overlay.open');
    expect(document.activeElement).toBe($('#fr-find'));
    expect($('#fr-scope')!.textContent).toBe('지금 표에 보이는 8행이 대상입니다. 결재 중·충돌·파일에서 빠짐 4행은 바꾸지 않습니다. 약어는 계산 값이라 바꾸지 않습니다. 항목 ID가 있는 행의 이름은 짝짓기 키라 바꾸지 않습니다.');
    expect($('#fr-sum')!.textContent).toBe('범위: 바꿀 수 있는 칸 전체 · 일부 일치 · 대소문자 무시찾을 값을 입력하면 바뀔 칸과 검사 결과를 미리 보여 줍니다');
    fireEvent.change($('#fr-find')!, { target: { value: '날짜' } });
    fireEvent.change($('#fr-rep')!, { target: { value: '일자' } });
    await waitFor(() => expect($('#fr-sum')!.textContent).toBe('범위: 바꿀 수 있는 칸 전체 · 일부 일치 · 대소문자 무시5칸(5행)을 바꿉니다'));
    expect($$('#fr-body tr')[0]!.textContent).toBe('2설명승인한 날짜승인한 일자통과 · 신규');
    expect($('#fr-body mark.xhit')!.textContent).toBe('날짜');
    expect($('#fr-go')!.textContent).toBe('5칸 바꾸기');
    const pv = fixes(f).filter((b) => b.preview).at(-1)!;
    expect(pv.source).toBe('replace');
    expect(pv.edits.length).toBe(5);
    fireEvent.change($('#fr-col')!, { target: { value: 'name' } });
    fireEvent.click($('#fr-whole')!);
    fireEvent.click($('#fr-case')!);
    await waitFor(() => expect($('#fr-sum')!.textContent).toBe("범위: 용어명 칸 · 칸 전체 일치 · 대소문자 구분‘날짜’ — 보이는 행에서 찾지 못했습니다"));
    fireEvent.keyDown($('#fr-find')!, { key: 'Enter' });
    expect(saves(f)).toEqual([]);
    expect($('#mo-fr')).not.toBeNull();
    // 고른 칸은 다시 열어도 유지
    fireEvent.click($('#mo-fr .m-foot .btn')!);
    await waitFor(() => expect($('#mo-fr')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe($('#fr-open')));
    fireEvent.click($('#fr-open')!);
    await findEl('#mo-fr .overlay.open');
    expect($<HTMLSelectElement>('#fr-col')!.value).toBe('name');
    expect($<HTMLInputElement>('#fr-find')!.value).toBe('날짜');
  });

  it('[BH-excel-import-104][BH-excel-import-105][BH-excel-import-107] 건너뜀 — 짝짓기 키 · 칸 형식 · 바꾸면 오류(서버 판정)', async () => {
    const f = setup();
    await toReview();
    f.judge = (n, p) => (n.n === 1 ? { ...n, st: 'err', rule: 'T-UNKWORD', bad: 'name', why: '미등록 단어: 산출물허가' } : p.st === 'err' ? { ...n, st: 'new', rule: null, bad: null, why: '신규' } : n);
    fireEvent.click($('#fr-open')!);
    await findEl('#mo-fr .overlay.open');
    fireEvent.change($('#fr-find')!, { target: { value: '산출물' } });
    fireEvent.change($('#fr-rep')!, { target: { value: '산출물허가' } });
    await waitFor(() => expect($('#fr-sum')!.textContent).toContain('칸은 건너뜁니다(짝짓기 키 · 규칙)'));
    const line = (n: string, col: string) => $$('#fr-body tr').find((tr) => tr.children[0]!.textContent === n && tr.children[1]!.textContent === col)!.children[4]!.textContent;
    expect(line('5', '용어명')).toBe('건너뜀 · 짝짓기 키라 바꾸지 않음');
    expect(line('2', '용어명')).toBe('건너뜀 · 바꾸면 오류 · 미등록 단어: 산출물허가');
    expect(line('4', '용어명')).toBe('통과 · 신규');
    fireEvent.change($('#fr-find')!, { target: { value: '산출물 검수 일자' } });
    fireEvent.change($('#fr-rep')!, { target: { value: '' } });
    await waitFor(() => expect($$('#fr-body tr')[0]!.children[4]!.textContent).toBe('건너뜀 · 빈 값은 쓸 수 없습니다'));
    expect($<HTMLButtonElement>('#fr-go')!.disabled).toBe(true);
    expect($('#fr-go')!.textContent).toBe('바꾸기');
  });

  it('[BH-excel-import-106] 바꾼 값끼리 겹치면 건너뜀', async () => {
    setup();
    await toReview();
    fireEvent.click($('#fr-open')!);
    await findEl('#mo-fr .overlay.open');
    fireEvent.change($('#fr-col')!, { target: { value: 'name' } });
    fireEvent.change($('#fr-find')!, { target: { value: ' ' } });
    fireEvent.change($('#fr-rep')!, { target: { value: '' } });
    // ‘산출물 검수 일자’ · ‘검수 결과 일자’는 서로 다른 값 — 겹치지 않는다
    await waitFor(() => expect($('#fr-sum')!.textContent).toContain('2칸(2행)을 바꿉니다'));
    fireEvent.change($('#fr-find')!, { target: { value: '산출물 검수' } });
    fireEvent.change($('#fr-rep')!, { target: { value: '검수 결과' } });
    // 4행이 ‘검수 결과 일자’가 되지만 13행은 바뀌지 않으니 겹침 아님 → 서버 판정
    await waitFor(() => expect($('#fr-sum')!.textContent).toContain('1칸(1행)을 바꿉니다'));
    fireEvent.change($('#fr-find')!, { target: { value: '일자' } });
    fireEvent.change($('#fr-rep')!, { target: { value: '' } });
    await waitFor(() => expect($$('#fr-body tr').map((tr) => tr.children[4]!.textContent).filter((t) => t === '건너뜀 · 바꾼 값끼리 겹침').length).toBe(0));
  });

  it('[BH-excel-import-108] 바뀔 칸이 200칸을 넘으면 앞 200칸만 + 안내', async () => {
    setup('tmod', (x) => (x.rows = Array.from({ length: 250 }, (_, i) => rowOf({ n: i + 1, values: { name: `항목${i}일자`, abbr: 'A', dom: '연월일C8', desc: '날짜' } }))));
    await toReview(250);
    fireEvent.click($('#fr-open')!);
    await findEl('#mo-fr .overlay.open');
    fireEvent.change($('#fr-col')!, { target: { value: 'desc' } });
    fireEvent.change($('#fr-find')!, { target: { value: '날짜' } });
    fireEvent.change($('#fr-rep')!, { target: { value: '일자' } });
    await waitFor(() => expect($('#fr-cap')!.textContent).toBe('앞 200칸만 보여 줍니다 — 나머지 50칸도 같은 규칙으로 바뀝니다. 칸이나 필터로 범위를 좁혀 확인하세요'));
    expect($$('#fr-body tr').length).toBe(201);
    await waitFor(() => expect($('#fr-go')!.textContent).toBe('250칸 바꾸기'));
  });

  it('[BH-excel-import-110] [n칸 바꾸기] = 창 닫고 바꾼 뒤 다시 판정 · 여러 행이면 방금 바꾼 행만 · 토스트 + [실행 취소], 되돌리기 한 번', async () => {
    const f = setup();
    await toReview();
    f.judge = (n) => (n.n === 12 ? { ...n, st: 'err', bad: 'desc', why: '아직 문제' } : n.st === 'err' ? { ...n, st: 'new', rule: null, bad: null, why: '신규' } : n);
    fireEvent.click($('#fr-open')!);
    await findEl('#mo-fr .overlay.open');
    fireEvent.change($('#fr-col')!, { target: { value: 'name' } });
    fireEvent.change($('#fr-find')!, { target: { value: ' ' } });
    await waitFor(() => expect($('#fr-go')!.textContent).toBe('2칸 바꾸기'));
    fireEvent.click($('#fr-go')!);
    await waitFor(() => expect($('#mo-fr')).toBeNull());
    await waitFor(() => expect(toasts()).toContain('찾아 바꾸기 — 2칸(2행) 바꿨습니다 · 1행은 아직 오류'));
    expect(saves(f)).toEqual([{ source: 'replace', edits: [{ n: 3, values: { name: '산출물검수일자' } }, { n: 12, values: { name: '검수결과일자' } }] }]);
    await waitFor(() => expect(gridNs()).toEqual([3, 12]));
    fireEvent.click($('#undo-btn')!);
    await waitFor(() => expect(toasts()).toContain('되돌렸습니다 — 찾아 바꾸기 2칸'));
    expect(saves(f).at(-1)).toEqual({ source: 'undo', edits: [{ n: 3, values: { name: '산출물 검수 일자' } }, { n: 12, values: { name: '검수 결과 일자' } }] });
  });
});

describe('가상화 표(10만 행)', () => {
  it('[SC-13] 10만 행 — 쪽(1000행)으로 끝까지 받고, 그리는 DOM 행은 약 40 · 스크롤 · 키보드 이동에도 그대로', async () => {
    const N = 100_000;
    const big = Array.from({ length: N }, (_, i) => rowOf({ n: i + 1, st: i % 50 === 0 ? 'err' : 'new', rule: i % 50 === 0 ? 'D-NOTFOUND' : null, bad: i % 50 === 0 ? 'dom' : null, why: i % 50 === 0 ? '도메인 없음' : '신규', values: { name: `용어${i}`, abbr: `T${i}`, dom: '연월일C8', desc: '' } }));
    const f = setup('tmod', (x) => (x.rows = big));
    const t0 = performance.now();
    await toReview(N);
    const pages = sentTo(f, 'GET', /\/rows$/).map((s) => new URL(s.url, 'http://x').searchParams).filter((q) => q.get('limit') !== '1');
    expect(pages.length).toBe(100);
    expect(pages.every((q) => q.get('limit') === '1000')).toBe(true);
    expect(pages[1]!.get('cursor')).toBe('1000');
    expect($('#chips [data-f=""]')!.textContent).toBe('전체 100000');
    const drawn = () => $$('#grid-body tr[data-n]').length;
    expect(drawn()).toBeLessThanOrEqual(40);
    expect($('#grid-body tr.vpad')!.style.height).toBe(`${(N - 35) * 36}px`);
    // 스크롤 — 5만 번째 근처를 그린다
    const sc = $('#grid-scroll')!;
    act(() => {
      sc.scrollTop = 50_000 * 36;
      fireEvent.scroll(sc);
    });
    await waitFor(() => expect(gridNs()[0]).toBe(49_996));
    expect(drawn()).toBeLessThanOrEqual(41);
    expect(rowTr(50_001).getAttribute('aria-rowindex')).toBe('50002');
    // 키보드 — ↓ · End · Home
    fireEvent.keyDown(rowTr(50_001), { key: 'ArrowDown' });
    await waitFor(() => expect($('#pn-row h2')!.textContent).toBe('50003행 · 용어50001'));
    await waitFor(() => expect(document.activeElement).toBe(rowTr(50_002)));
    fireEvent.keyDown(rowTr(50_002), { key: 'End' });
    await waitFor(() => expect(document.activeElement).toBe(rowTr(N)));
    expect(drawn()).toBeLessThanOrEqual(41);
    fireEvent.keyDown(rowTr(N), { key: 'Home' });
    await waitFor(() => expect(document.activeElement).toBe(rowTr(1)));
    // 오류 칩 — 2000행만, 여전히 약 40
    fireEvent.click($('#chips [data-f="err"]')!);
    await waitFor(() => expect(gridNs()[0]).toBe(1));
    expect(drawn()).toBeLessThanOrEqual(41);
    expect(performance.now() - t0).toBeLessThan(60_000);
  }, 90_000);
});

describe('수정 1(TP3105) — skipped · 부분 저장 · 차례 저장 · 밀도 · 쪽 실패 · 미리보기 무효', () => {
  const many = (N: number, spaced: (i: number) => boolean) =>
    Array.from({ length: N }, (_, i) => rowOf({ n: i + 1, values: { name: spaced(i) ? `용어 ${i}` : `용어${i}`, abbr: '—', dom: '연월일C8', desc: '날짜' } }));
  const SKIP = '다른 행과 이름이 겹쳐 바꾸지 않음';
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const openFr = async (find: string) => {
    fireEvent.click($('#fr-open')!);
    await findEl('#mo-fr .overlay.open');
    fireEvent.change($('#fr-col')!, { target: { value: 'name' } });
    fireEvent.change($('#fr-find')!, { target: { value: find } });
  };

  it('[TP3105-01][BH-excel-import-107] 미리보기에서 서버가 건너뛴 행은 서버 사유로 건너뜀 · 대상에서 뺀다', async () => {
    const f = setup();
    await toReview();
    f.skip = (e) => (e.n === 12 ? SKIP : null);
    await openFr(' ');
    await waitFor(() => expect($('#fr-go')!.textContent).toBe('1칸 바꾸기'));
    expect($('#fr-body')!.textContent).toContain(SKIP);
  });

  it('[TP3105-01][BH-excel-import-110] 저장에서 건너뛴 행은 건수 · 되돌리기에서 빼고 사유를 알린다', async () => {
    const f = setup();
    await toReview();
    f.judge = (n) => (n.st === 'err' ? { ...n, st: 'new', rule: null, bad: null, why: '신규' } : n);
    await openFr(' ');
    await waitFor(() => expect($('#fr-go')!.textContent).toBe('2칸 바꾸기'));
    f.skip = (e) => (e.n === 12 ? SKIP : null);
    fireEvent.click($('#fr-go')!);
    await waitFor(() => expect(toasts()).toContain(`찾아 바꾸기 — 1칸(1행) 바꿨습니다 · 1행은 건너뜀(13행 ${SKIP})`));
    expect($('#undo-last')!.textContent).toContain('찾아 바꾸기 1칸');
    fireEvent.click($('#undo-btn')!);
    await waitFor(() => expect(toasts()).toContain('되돌렸습니다 — 찾아 바꾸기 1칸'));
    expect(saves(f).at(-1)).toEqual({ source: 'undo', edits: [{ n: 3, values: { name: '산출물 검수 일자' } }] });
  });

  it('[TP3105-01] 칸 보정을 서버가 건너뛰면 칸에 서버 사유를 남기고 저장하지 않는다', async () => {
    const f = setup();
    await toReview();
    f.skip = (e) => (e.n === 2 ? SKIP : null);
    await typeCell(2, 'dom', '연월일C8');
    await waitFor(() => expect($('#cellmsg')!.textContent).toContain(SKIP));
    expect(saves(f)).toEqual([]);
  });

  it('[TP3105-02][BH-excel-import-099] 1000행씩 저장하다 둘째 요청이 실패하면 저장된 앞 행은 되돌리기 기록 · 부분 저장 알림', async () => {
    const N = 1500;
    const f = setup('tmod', (x) => (x.rows = many(N, () => true)));
    await toReview(N);
    f.fixAnswer = [null, null, null, { status: 500, body: { code: 'SERVER_INTERNAL', message: '요청을 처리하지 못했습니다. 일시적인 오류입니다' } }];
    await openFr(' ');
    await waitFor(() => expect($('#fr-go')!.textContent).toBe('1500칸 바꾸기'));
    fireEvent.click($('#fr-go')!);
    await waitFor(() => expect(toasts()).toContain('1500행 중 1000행만 저장했습니다 — 나머지 500행은 저장하지 않았습니다'));
    expect(saves(f).map((b) => b.edits.length)).toEqual([1000, 500]);
    expect($('#undo-btn')!.textContent).toBe('되돌리기 (1)');
    expect($('#undo-last')!.textContent).toContain('찾아 바꾸기 1000칸');
    fireEvent.click($('#undo-btn')!);
    await waitFor(() => expect(toasts()).toContain('되돌렸습니다 — 찾아 바꾸기 1000칸'));
    const u = saves(f).at(-1)!;
    expect(u.source).toBe('undo');
    expect(u.edits.length).toBe(1000);
    expect(u.edits[0]).toEqual({ n: 1, values: { name: '용어 0' } });
  }, 30_000);

  it('[TP3106-R1-03][BH-excel-import-125] 1000행씩 저장하다 둘째 요청이 409(다른 탭 변경)면 저장된 n행 안내 + 충돌 안내, 저장 표시는 일부 저장', async () => {
    const N = 1500;
    const f = setup('tmod', (x) => (x.rows = many(N, () => true)));
    await toReview(N);
    f.fixAnswer = [null, null, null, { status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: '그사이 바뀜', detail: { rev: 9 } } }];
    await openFr(' ');
    await waitFor(() => expect($('#fr-go')!.textContent).toBe('1500칸 바꾸기'));
    fireEvent.click($('#fr-go')!);
    await waitFor(() => expect(toasts()).toContain('다른 탭에서 바뀌었습니다('));
    expect(toasts()).toContain('1500행 중 1000행만 저장했습니다 — 나머지 500행은 저장하지 않았습니다');
    expect(toasts()).not.toContain('이 탭의 내용은 저장하지 않았습니다');
    expect(toastBtn('새로고침')).toBeTruthy();
    expect($('#saved')!.textContent).toBe('일부 저장(1000행) · 다른 탭 변경');
    expect($('#undo-btn')!.textContent).toBe('되돌리기 (1)');
  }, 30_000);

  it('[TP3105-03][BH-excel-import-090] 사유 저장과 다른 고치기가 겹쳐도 차례로 보낸다(If-Match 충돌 없음)', async () => {
    const f = setup();
    await toReview();
    fireEvent.click(rowTr(9));
    fireEvent.click(await findEl('#pn-row input[value="unuse"]'));
    const why = await findEl<HTMLInputElement>('#ms-why');
    await waitFor(() => expect(saves(f).length).toBe(1));
    let release!: () => void;
    f.fixGate = new Promise<void>((r) => (release = r));
    fireEvent.change(why, { target: { value: '더 쓰지 않음' } });
    fireEvent.click($('#pn-row input[value="ignore"]')!);
    await act(() => sleep(600));
    f.fixGate = null;
    release();
    await waitFor(() => expect(saves(f).length).toBe(3));
    expect(saves(f).slice(1)).toEqual([
      { source: 'choice', edits: [{ n: 9, unuseWhy: '더 쓰지 않음' }] },
      { source: 'choice', edits: [{ n: 9, choice: null }] },
    ]);
    await act(() => sleep(50));
    expect(toasts()).not.toContain('저장하지 않았습니다');
    expect(f.rows.find((r) => r.n === 9)!.unuseWhy).toBe('더 쓰지 않음');
  });

  it('[TP3105-03][BH-excel-import-090] 사유를 입력하자마자 단계를 떠나도 입력을 저장한다', async () => {
    const f = setup();
    await toReview();
    fireEvent.click(rowTr(9));
    fireEvent.click(await findEl('#pn-row input[value="unuse"]'));
    const why = await findEl<HTMLInputElement>('#ms-why');
    await waitFor(() => expect(saves(f).length).toBe(1));
    fireEvent.change(why, { target: { value: '바로 떠남' } });
    next();
    await waitFor(() => expect(onStep()).toBe('6'));
    await waitFor(() => expect(saves(f).at(-1)).toEqual({ source: 'choice', edits: [{ n: 9, unuseWhy: '바로 떠남' }] }));
    await waitFor(() => expect(f.rows.find((r) => r.n === 9)!.unuseWhy).toBe('바로 떠남'));
  });

  it.each([32, 44])('[TP3105-04] 밀도 행 높이 %ipx — 가상화 여백 · 스크롤 · 키보드 이동이 실제 행 높이를 쓴다', async (h) => {
    vi.spyOn(HTMLTableRowElement.prototype, 'getBoundingClientRect').mockReturnValue({ height: h } as DOMRect);
    vi.spyOn(HTMLTableSectionElement.prototype, 'getBoundingClientRect').mockReturnValue({ height: h + 1 } as DOMRect);
    const N = 3000;
    setup('tmod', (x) => (x.rows = many(N, () => false)));
    await toReview(N);
    await waitFor(() => expect($$('#grid-body tr.vpad').at(-1)!.style.height).toBe(`${(N - 35) * h}px`));
    const sc = $('#grid-scroll')!;
    act(() => {
      sc.scrollTop = 1000 * h;
      fireEvent.scroll(sc);
    });
    await waitFor(() => expect(gridNs()[0]).toBe(996));
    expect($('#grid-body tr.vpad')!.style.height).toBe(`${995 * h}px`);
    fireEvent.keyDown(rowTr(1001), { key: 'End' });
    await waitFor(() => expect(document.activeElement).toBe(rowTr(N)));
    // 끝 행이 머리(h + 1) 아래 화면(30행) 맨 아래에 오도록
    expect(sc.scrollTop).toBe(N * h - (30 * h - (h + 1)));
  }, 30_000);

  it('[TP3105-05][BH-excel-import-101] 쪽 조회 실패는 완료가 아니다 — 실패 알림 · 실패한 커서부터 [다시 시도]', async () => {
    const N = 1500;
    const f = setup('tmod', (x) => {
      x.rows = many(N, () => false);
      x.rowsAnswer = [null, { status: 500, body: { code: 'SERVER_INTERNAL', message: '요청을 처리하지 못했습니다. 일시적인 오류입니다' } }];
    });
    await toReview(N, false);
    const bar = await findEl('#rows-failed');
    expect(bar.textContent).toContain('1000 / 1500행만 받았습니다');
    expect($('#rows-loading')).toBeNull();
    fireEvent.click($('#rows-retry')!);
    const pages = () => sentTo(f, 'GET', /\/rows$/).map((s) => new URL(s.url, 'http://x').searchParams).filter((q) => q.get('limit') === '1000');
    await waitFor(() => expect(pages().map((q) => q.get('cursor'))).toEqual([null, '1000', '1000']));
    await waitFor(() => expect($('#rows-failed')).toBeNull());
    await waitFor(() => expect($('#rows-loading')).toBeNull());
    await waitFor(() => expect($$('#grid-body tr.vpad').at(-1)!.style.height).toBe(`${(N - 35) * 36}px`));
    fireEvent.keyDown(rowTr(1), { key: 'End' });
    await waitFor(() => expect(document.activeElement).toBe(rowTr(N)));
  }, 30_000);

  it('[TP3105-05][BH-excel-import-102] 받는 중에 연 찾아 바꾸기 — 새 행이 범위에 들어오면 이전 미리보기를 버리고 다시 판정', async () => {
    const N = 1500;
    let release!: () => void;
    const f = setup('tmod', (x) => {
      x.rows = many(N, (i) => i === 0 || i >= 1000);
      x.rowsGate = new Promise<void>((r) => (release = r));
    });
    await toReview(N, false);
    await openFr(' ');
    await waitFor(() => expect($('#fr-go')!.textContent).toBe('1칸 바꾸기'));
    release();
    await waitFor(() => expect($('#rows-loading')).toBeNull());
    await waitFor(() => expect($('#fr-go')!.textContent).toBe('501칸 바꾸기'));
    expect(fixes(f).filter((b) => b.preview).at(-1)!.edits.length).toBe(501);
  }, 30_000);

  it('[F-1074][BH-excel-import-102] 찾아 바꾸기를 연 채 범위가 같은 행 수의 다른 행으로 바뀌면 이전 미리보기를 버리고 그 행을 다시 판정', async () => {
    const f = setup('tmod', (x) => (x.skip = (e) => (e.n === 4 && e.values ? SKIP : null)));
    await toReview();
    fireEvent.click($('#chips [data-f="new"]')!);
    await waitFor(() => expect(gridNs()).toEqual([1]));
    // 설명 칸 — 변경 행의 용어명은 짝짓기 키라 원래 건너뛴다
    await openFr('한 ');
    fireEvent.change($('#fr-col')!, { target: { value: 'desc' } });
    fireEvent.change($('#fr-rep')!, { target: { value: '한 그 ' } });
    await waitFor(() => expect($('#fr-go')!.textContent).toBe('1칸 바꾸기'));
    const previews = () => fixes(f).filter((b) => b.preview).map((b) => b.edits.map((e) => e.n));
    expect(previews().at(-1)).toEqual([1]);
    // 신규 1행 → 변경 1행 — 행 수 · 행 내용 · 묶음 버전은 그대로
    fireEvent.click($('#chips [data-f="chg"]')!);
    await waitFor(() => expect(gridNs()).toEqual([4]));
    expect($<HTMLButtonElement>('#fr-go')!.disabled).toBe(true);
    await waitFor(() => expect(previews().at(-1)).toEqual([4]));
    await waitFor(() => expect($('#mo-fr')!.textContent).toContain(SKIP));
    expect($<HTMLButtonElement>('#fr-go')!.disabled).toBe(true);
  });

  it('[F-1074][BH-excel-import-102] 행은 그대로이고 묶음 버전만 바뀌어도 이전 미리보기를 버리고 새 버전으로 다시 판정', async () => {
    const calls: number[] = [];
    const row = rowOf({ n: 1 });
    const port = {
      rowsPage: () => Promise.resolve({ ok: true, status: 200, data: { items: [row], nextCursor: null, total: 1 } }),
      fixes: (_id: string, rev: number) => {
        calls.push(rev);
        // 새 버전에서는 서버가 그 행을 건너뛴다
        return Promise.resolve({ ok: true, status: 200, data: { rev, fixRev: 0, counts: null, rows: rev === 1 ? [row] : [], skipped: rev === 1 ? [] : [{ n: 1, why: SKIP }] } });
      },
    } as unknown as DictBatchPort;
    const batch = batchOf({ id: 'b-7', status: 'ready', state: '임시 저장', rev: 1 });
    const chipsRef = createRef<HTMLDivElement>();
    const tree = (b: DictBatch) =>
      createElement(
        MemoryRouter,
        null,
        createElement(ToastProvider, null, createElement(ReviewStep, { kind: 'term', batch: b, port, canWrite: true, roReason: '', onBatch: () => {}, onHint: () => {}, handleAuth: () => false, chipsRef })),
      );
    const r = render(tree(batch));
    await waitFor(() => expect(gridNs()).toEqual([1]));
    await openFr('산출물');
    await waitFor(() => expect($('#fr-go')!.textContent).toBe('1칸 바꾸기'));
    expect(calls).toEqual([1]);
    r.rerender(tree({ ...batch, rev: 2 }));
    expect($<HTMLButtonElement>('#fr-go')!.disabled).toBe(true);
    await waitFor(() => expect(calls).toEqual([1, 2]));
    await waitFor(() => expect($('#mo-fr')!.textContent).toContain(SKIP));
    expect($<HTMLButtonElement>('#fr-go')!.disabled).toBe(true);
  });
});

describe('수정 2(TP3105-R1) — 늦은 응답 · 연속 되돌리기', () => {
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

  it('[TP3105-R1-02][BH-excel-import-090] 사유 저장 응답이 늦어도 5단계를 떠나 [파일 바꾸기]로 비운 묶음을 되살리지 않는다', async () => {
    const f = setup();
    await toReview();
    fireEvent.click(rowTr(9));
    fireEvent.click(await findEl('#pn-row input[value="unuse"]'));
    const why = await findEl<HTMLInputElement>('#ms-why');
    await waitFor(() => expect(saves(f).length).toBe(1));
    let release!: () => void;
    f.fixGate = new Promise<void>((r) => (release = r));
    fireEvent.change(why, { target: { value: '늦은 응답' } });
    fireEvent.click($('#prev')!);
    await waitFor(() => expect(onStep()).toBe('3'));
    await waitFor(() => expect(saves(f).at(-1)).toEqual({ source: 'choice', edits: [{ n: 9, unuseWhy: '늦은 응답' }] }));
    fireEvent.click(await findEl('#map-repick'));
    await waitFor(() => expect(onStep()).toBe('2'));
    fireEvent.click(await findEl('#repick'));
    await waitFor(() => expect($('#filecard')).toBeNull());
    const crumb = $('#crumb')!.textContent;
    expect(crumb).not.toMatch(/ · [A-Z]+-/);
    f.fixGate = null;
    release();
    await waitFor(() => expect(f.rows.find((r) => r.n === 9)!.unuseWhy).toBe('늦은 응답'));
    await act(() => sleep(50));
    expect($('#crumb')!.textContent).toBe(crumb);
    const input = await findEl<HTMLInputElement>('#file-in');
    Object.defineProperty(input, 'files', { value: [xlsx()], configurable: true });
    fireEvent.change(input);
    await waitFor(() => expect($<HTMLButtonElement>('#next')!.disabled).toBe(false));
    next();
    await waitFor(() => expect(sentTo(f, 'POST', /^\/api\/v1\/dict-batches$/).length).toBe(2));
  });

  it('[TP3105-R1-01][BH-excel-import-045] [되돌리기]를 연달아 두 번 — 작업별로 한 번씩 보내고 기록도 하나씩 지운다', async () => {
    const f = setup();
    await toReview();
    await typeCell(2, 'dom', '연월일C8');
    await waitFor(() => expect($('#undo-btn')!.textContent).toBe('되돌리기 (1)'));
    await typeCell(3, 'name', '산출물검수일자');
    await waitFor(() => expect($('#undo-btn')!.textContent).toBe('되돌리기 (2)'));
    let release!: () => void;
    f.fixGate = new Promise<void>((r) => (release = r));
    fireEvent.click($('#undo-btn')!);
    fireEvent.click($('#undo-btn')!);
    await act(() => sleep(50));
    f.fixGate = null;
    release();
    await waitFor(() => expect($('#undo-btn')!.textContent).toBe('되돌리기 (0)'));
    await act(() => sleep(50));
    expect(saves(f).filter((b) => b.source === 'undo')).toEqual([
      { source: 'undo', edits: [{ n: 3, values: { name: '산출물 검수 일자' } }] },
      { source: 'undo', edits: [{ n: 2, values: { dom: '연월일C9' } }] },
    ]);
    expect(toasts()).toContain('되돌렸습니다 — 4행 용어명 고침 · 남은 작업 1개');
    expect(toasts()).toContain('되돌렸습니다 — 3행 도메인명 고침');
    expect(toasts()).not.toContain('되돌릴 작업이 없습니다');
  });
});

describe('수정 3(TP3105-R2) — 토스트 [실행 취소]는 그 작업만, 도구 줄 [되돌리기]는 실행 시점 마지막 작업', () => {
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const undos = (f: FakeBatches) => saves(f).filter((b) => b.source === 'undo');

  it('[T-P3-111] 파일 값을 고른 충돌 행이 규칙에 막혀 오류가 돼도 선택 칸이 남아 현재 값 유지로 되돌릴 수 있다', async () => {
    const f = setup('tmod', (x) => (x.rows = ROWS().map((r) => (r.n === 5 ? { ...r, st: 'err' as const, rule: 'D-NOTFOUND', bad: 'dom', why: '도메인 없음', choice: 'file' as const } : r))));
    await toReview();
    fireEvent.click(rowTr(5));
    expect(((await findEl('#pn-row input[name="cf"][value="file"]')) as HTMLInputElement).checked).toBe(true);
    expect($('#pn-row')!.textContent).toContain('도메인 없음');
    fireEvent.click($('#pn-row input[name="cf"][value="keep"]')!);
    await waitFor(() => expect(saves(f).at(-1)).toEqual({ source: 'choice', edits: [{ n: 5, choice: 'keep' }] }));
  });

  it('[TP3105-R2-01][BH-excel-import-074] A 토스트 [실행 취소] 뒤 저장 대기 중인 B가 먼저 끝나도 A만 되돌린다', async () => {
    const f = setup();
    await toReview();
    await typeCell(2, 'dom', '연월일C8');
    await waitFor(() => expect(toasts()).toContain('3행 다시 검증'));
    const a = toastBtn('실행 취소');
    let release!: () => void;
    f.fixGate = new Promise<void>((r) => (release = r));
    fireEvent.click(rowTr(5));
    fireEvent.click(await findEl('#pn-row input[name="cf"][value="file"]'));
    await waitFor(() => expect(saves(f).at(-1)).toEqual({ source: 'choice', edits: [{ n: 5, choice: 'file' }] }));
    fireEvent.click(a);
    await act(() => sleep(30));
    f.fixGate = null;
    release();
    await waitFor(() => expect(toasts()).toContain('되돌렸습니다 — 3행 도메인명 고침 · 남은 작업 1개'));
    await act(() => sleep(50));
    expect(undos(f)).toEqual([{ source: 'undo', edits: [{ n: 2, values: { dom: '연월일C9' } }] }]);
    expect($('#undo-btn')!.textContent).toBe('되돌리기 (1)');
    expect($('#undo-last')!.textContent).toMatch(/^마지막 작업: 6행 충돌 처리 선택 · \d\d:\d\d$/);
  });

  it('[TP3105-R2-01][BH-excel-import-074] 같은 토스트 [실행 취소]를 두 번 — 그 작업을 한 번만 되돌리고 앞 작업은 건드리지 않는다', async () => {
    const f = setup();
    await toReview();
    await typeCell(2, 'dom', '연월일C8');
    await waitFor(() => expect($('#undo-btn')!.textContent).toBe('되돌리기 (1)'));
    await typeCell(3, 'name', '산출물검수일자');
    await waitFor(() => expect($('#undo-btn')!.textContent).toBe('되돌리기 (2)'));
    // 토스트는 누르면 닫히므로, 닫히기 전에 두 번 눌린 경우(빠른 두 번 누름)를 단추의 onClick을 두 번 불러 재현한다
    const b = toastBtn('실행 취소') as HTMLButtonElement & Record<string, { onClick?: () => void }>;
    const press = b[Object.keys(b).find((k) => k.startsWith('__reactProps'))!]!.onClick!;
    let release!: () => void;
    f.fixGate = new Promise<void>((r) => (release = r));
    act(() => {
      press();
      press();
    });
    await act(() => sleep(30));
    f.fixGate = null;
    release();
    await waitFor(() => expect(toasts()).toContain('되돌렸습니다 — 4행 용어명 고침 · 남은 작업 1개'));
    await act(() => sleep(50));
    expect(undos(f)).toEqual([{ source: 'undo', edits: [{ n: 3, values: { name: '산출물 검수 일자' } }] }]);
    expect($('#undo-btn')!.textContent).toBe('되돌리기 (1)');
    expect(toasts()).not.toContain('되돌릴 작업이 없습니다');
  });
});

describe('수정 4(TP3105-R3 · D-102) — 토스트 [실행 취소]는 뒤 작업이 같은 칸을 다시 바꿨으면 막는다', () => {
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const undos = (f: FakeBatches) => saves(f).filter((b) => b.source === 'undo');
  const BLOCKED = '뒤에 같은 칸을 다시 바꿔 이 작업만 되돌릴 수 없습니다 — [되돌리기]로 최근 작업부터 되돌리세요';
  const dom2 = (f: FakeBatches) => f.rows.find((r) => r.n === 2)!.values.dom;
  /**
   * A = 3행 도메인 칸 고침(연월일X7). B = 찾아 바꾸기로 3행의 col 칸을 find → rep(1칸). B 저장이 대기 중일 때 A 토스트 [실행 취소]를 누르고 B를 끝낸다.
   */
  async function aThenB(f: FakeBatches, col: string, find: string, rep: string) {
    await typeCell(2, 'dom', '연월일X7');
    await waitFor(() => expect($('#undo-btn')!.textContent).toBe('되돌리기 (1)'));
    const a = toastBtn('실행 취소');
    fireEvent.click($('#fr-open')!);
    await findEl('#mo-fr .overlay.open');
    fireEvent.change($('#fr-col')!, { target: { value: col } });
    fireEvent.change($('#fr-find')!, { target: { value: find } });
    fireEvent.change($('#fr-rep')!, { target: { value: rep } });
    await waitFor(() => expect($('#fr-go')!.textContent).toBe('1칸 바꾸기'));
    let release!: () => void;
    f.fixGate = new Promise<void>((r) => (release = r));
    fireEvent.click($('#fr-go')!);
    await waitFor(() => expect(saves(f).at(-1)!.source).toBe('replace'));
    expect(a.isConnected).toBe(true);
    fireEvent.click(a);
    await act(() => sleep(30));
    f.fixGate = null;
    release();
    await waitFor(() => expect(toasts()).toContain('찾아 바꾸기 — 1칸(1행) 바꿨습니다'));
  }

  it('[TP3105-R3-01][BH-excel-import-074] 같은 칸 A → B, B 저장 대기 중 A 토스트 — 요청 없음 · 알림 · B 값 · 기록 2건 유지, 도구 줄 [되돌리기] 두 번 = B → A 차례로 원래 값', async () => {
    const f = setup();
    await toReview();
    await aThenB(f, 'dom', '연월일X7', '연월일X6');
    await waitFor(() => expect(toasts()).toContain(BLOCKED));
    await act(() => sleep(50));
    expect(undos(f)).toEqual([]);
    expect(dom2(f)).toBe('연월일X6');
    expect($('#undo-btn')!.textContent).toBe('되돌리기 (2)');
    expect(toasts()).not.toContain('되돌렸습니다');
    fireEvent.click($('#undo-btn')!);
    await waitFor(() => expect(toasts()).toContain('되돌렸습니다 — 찾아 바꾸기 1칸 · 남은 작업 1개'));
    expect(dom2(f)).toBe('연월일X7');
    fireEvent.click($('#undo-btn')!);
    await waitFor(() => expect($('#undo-btn')!.textContent).toBe('되돌리기 (0)'));
    expect(undos(f)).toEqual([
      { source: 'undo', edits: [{ n: 2, values: { dom: '연월일X7' } }] },
      { source: 'undo', edits: [{ n: 2, values: { dom: '연월일C9' } }] },
    ]);
    expect(dom2(f)).toBe('연월일C9');
  });

  it('[TP3105-R3-01][BH-excel-import-074] 같은 행의 다른 칸 A · B — A만 되돌리고 B 값 · B 기록은 그대로', async () => {
    const f = setup();
    await toReview();
    await aThenB(f, 'name', '프로젝트종료', '과제종료');
    await waitFor(() => expect(toasts()).toContain('되돌렸습니다 — 3행 도메인명 고침 · 남은 작업 1개'));
    await act(() => sleep(50));
    expect(undos(f)).toEqual([{ source: 'undo', edits: [{ n: 2, values: { dom: '연월일C9' } }] }]);
    expect(toasts()).not.toContain(BLOCKED);
    expect(f.rows.find((r) => r.n === 2)!.values.name).toBe('과제종료일자');
    expect($('#undo-btn')!.textContent).toBe('되돌리기 (1)');
    expect($('#undo-last')!.textContent).toMatch(/^마지막 작업: 찾아 바꾸기 1칸 · \d\d:\d\d$/);
  });
});

describe('수정 5(TP3105-R4) — 토스트 [실행 취소] 판정은 차례 줄 안 실행 직전 한 곳(D-102)', () => {
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const undos = (f: FakeBatches) => saves(f).filter((b) => b.source === 'undo');
  const BLOCKED = '뒤에 같은 칸을 다시 바꿔 이 작업만 되돌릴 수 없습니다 — [되돌리기]로 최근 작업부터 되돌리세요';
  const OLD = '이 작업 뒤에';
  /** A = 3행 도메인 칸 고침(연월일X7). B = 찾아 바꾸기로 3행의 col 칸 find → rep(1칸). B 저장이 **끝난 뒤** A 토스트 [실행 취소]를 누른다. */
  async function aThenBDone(f: FakeBatches, col: string, find: string, rep: string, before?: () => Promise<void>) {
    await typeCell(2, 'dom', '연월일X7');
    await waitFor(() => expect($('#undo-btn')!.textContent).toBe('되돌리기 (1)'));
    const a = toastBtn('실행 취소');
    fireEvent.click($('#fr-open')!);
    await findEl('#mo-fr .overlay.open');
    fireEvent.change($('#fr-col')!, { target: { value: col } });
    fireEvent.change($('#fr-find')!, { target: { value: find } });
    fireEvent.change($('#fr-rep')!, { target: { value: rep } });
    await waitFor(() => expect($('#fr-go')!.textContent).toBe('1칸 바꾸기'));
    fireEvent.click($('#fr-go')!);
    await waitFor(() => expect(toasts()).toContain('찾아 바꾸기 — 1칸(1행) 바꿨습니다'));
    await waitFor(() => expect($('#undo-btn')!.textContent).toBe('되돌리기 (2)'));
    await before?.();
    expect(a.isConnected).toBe(true);
    fireEvent.click(a);
  }

  it('[TP3105-R4-01][BH-excel-import-074] B 저장이 끝난 뒤 A 토스트, 같은 칸 — D-102 알림 · 요청 없음 · 기록 2건 유지(옛 안내 없음)', async () => {
    const f = setup();
    await toReview();
    await aThenBDone(f, 'dom', '연월일X7', '연월일X6');
    await waitFor(() => expect(toasts()).toContain(BLOCKED));
    await act(() => sleep(50));
    expect(toasts()).not.toContain(OLD);
    expect(undos(f)).toEqual([]);
    expect(f.rows.find((r) => r.n === 2)!.values.dom).toBe('연월일X6');
    expect($('#undo-btn')!.textContent).toBe('되돌리기 (2)');
  });

  it('[F-1086][BH-excel-import-074][BH-excel-import-090] 막힌 [실행 취소]는 입력 중이던 사용 중지 사유 저장을 앞당기지 않는다 — 사유는 입력이 멈춘 뒤(400ms) 저장', async () => {
    const f = setup();
    await toReview();
    // 사유 저장 기다림(400ms)만 1.5초로 늘린다 — 느린 실행에서도 ‘아직 기다리는 중’을 확인할 수 있게
    const real = globalThis.setTimeout;
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void, ms?: number) => real(fn, ms === 400 ? 1500 : ms)) as typeof setTimeout);
    await aThenBDone(f, 'dom', '연월일X7', '연월일X6', async () => {
      // 찾아 바꾸기 뒤 ‘방금 바꾼 행만’ 거르기를 풀고 빠짐 행의 사유를 입력하는 중
      fireEvent.click($('#chips [data-f="all"]') ?? $('#chips .chip')!);
      await waitFor(() => expect(gridNs()).toContain(9));
      fireEvent.click(rowTr(9));
      fireEvent.click(await findEl('#pn-row input[value="unuse"]'));
      await waitFor(() => expect($('#undo-btn')!.textContent).toBe('되돌리기 (3)'));
      fireEvent.change(await findEl('#ms-why'), { target: { value: '더 쓰지 않음' } });
    });
    const whys = () => saves(f).filter((b) => b.edits.some((e) => e.unuseWhy !== undefined));
    await waitFor(() => expect(toasts()).toContain(BLOCKED));
    await act(() => sleep(20));
    expect(whys()).toEqual([]);
    expect(undos(f)).toEqual([]);
    await waitFor(() => expect(whys()).toEqual([{ source: 'choice', edits: [{ n: 9, unuseWhy: '더 쓰지 않음' }] }]));
    expect($('#undo-btn')!.textContent).toBe('되돌리기 (3)');
  });

  it('[TP3105-R4-01][BH-excel-import-074] B 저장이 끝난 뒤 A 토스트, 다른 칸 — A만 되돌리고 B 값 · B 기록은 그대로', async () => {
    const f = setup();
    await toReview();
    await aThenBDone(f, 'name', '프로젝트종료', '과제종료');
    await waitFor(() => expect(toasts()).toContain('되돌렸습니다 — 3행 도메인명 고침 · 남은 작업 1개'));
    await act(() => sleep(50));
    expect(toasts()).not.toContain(OLD);
    expect(toasts()).not.toContain(BLOCKED);
    expect(undos(f)).toEqual([{ source: 'undo', edits: [{ n: 2, values: { dom: '연월일C9' } }] }]);
    expect(f.rows.find((r) => r.n === 2)!.values.name).toBe('과제종료일자');
    expect($('#undo-btn')!.textContent).toBe('되돌리기 (1)');
    expect($('#undo-last')!.textContent).toMatch(/^마지막 작업: 찾아 바꾸기 1칸 · \d\d:\d\d$/);
  });
});

describe('[F-1390] 이름 다시 계산 제안 적용 · ID 지우고 새 항목으로도 되돌리기 목록에(T-P4-002c · 목업 excel-import.html 412 · 690 · 723)', () => {
  /** 서버 흉내 — 미리보기 · 저장 · 되돌리기를 then(row, body)로 답한다 */
  const portOf = (start: DictBatchRow, then: (cur: DictBatchRow, b: DictBatchFixes) => DictBatchRow) => {
    const sent: DictBatchFixes[] = [];
    let cur = start;
    const port = {
      rowsPage: () => Promise.resolve({ ok: true, status: 200, data: { items: [cur], nextCursor: null, total: 1 } }),
      fixes: (_id: string, rev: number, b: DictBatchFixes) => {
        sent.push(b);
        const next = then(cur, b);
        if (!b.preview) cur = next;
        return Promise.resolve({ ok: true, status: 200, data: { rev, fixRev: 0, counts: null, rows: [next], skipped: [] } });
      },
    } as unknown as DictBatchPort;
    return { port, sent, saves: () => sent.filter((b) => !b.preview) };
  };
  const mount = (kind: 'domain' | 'word', port: DictBatchPort) =>
    render(
      createElement(
        MemoryRouter,
        null,
        createElement(ToastProvider, null, createElement(ReviewStep, { kind, batch: batchOf({ id: 'b-9', kind, status: 'ready', state: '임시 저장', rev: 1 }), port, canWrite: true, roReason: '', onBatch: () => {}, onHint: () => {}, handleAuth: () => false, chipsRef: createRef<HTMLDivElement>() }), createElement(Toasts)),
      ),
    );

  it('[F-1390][BH-excel-import-086][BH-excel-import-045] 목업 5행 — 제안 적용 CNT_N5 → QTY_N5가 되돌리기 목록에 남고 [되돌리기]가 앞 이름 · 약어를 보내 CNT_N5로', async () => {
    const r5 = rowOf({ n: 4, r: 5, st: 'err', rule: 'D-NAMERULE', bad: 'name', why: "도메인명 '건수N5' ≠ 분류+타입+길이 '수량N5'", values: { dg: '수량', type: 'N', len: '5', desc: '5자리 건수', name: '건수N5', abbr: 'CNT_N5' } });
    const s = portOf(r5, (cur, b) =>
      b.source === 'undo' ? r5 : { ...cur, st: 'new', rule: null, bad: null, why: '신규', values: { ...cur.values, name: '수량N5', abbr: 'QTY_N5' }, fixed: { name: '건수N5', abbr: 'CNT_N5' } },
    );
    mount('domain', s.port);
    await waitFor(() => expect(gridNs()).toEqual([4]));
    fireEvent.click(rowTr(4));
    const ap = await findEl<HTMLButtonElement>('#apply-fix');
    await waitFor(() => expect(s.sent.some((b) => b.preview)).toBe(true));
    fireEvent.click(ap);
    await waitFor(() => expect(toasts()).toContain('5행을 보정했습니다'));
    expect(s.saves()).toEqual([{ source: 'suggest', edits: [{ n: 4, values: { dg: '수량' } }] }]);
    expect(rowTr(4).textContent).toContain('고친 값 수량N5');
    // 되돌리기 목록 · 토스트 [실행 취소](목업 afterEdit)
    expect($('#undo-btn')!.textContent).toBe('되돌리기 (1)');
    expect($('#undo-last')!.textContent).toMatch(/^마지막 작업: 5행 수정 제안 적용 · \d\d:\d\d$/);
    expect(toastBtn('실행 취소')).toBeTruthy();
    fireEvent.click($('#undo-btn')!);
    await waitFor(() => expect(toasts()).toContain('되돌렸습니다 — 5행 수정 제안 적용'));
    expect(s.saves().filter((b) => b.source === 'undo')).toEqual([{ source: 'undo', edits: [{ n: 4, values: { name: '건수N5', abbr: 'CNT_N5' } }] }]);
    await waitFor(() => expect(rowTr(4).querySelector('.badge')!.textContent).toBe('오류'));
    expect(rowTr(4).textContent).toContain('건수N5');
    expect(rowTr(4).textContent).not.toContain('고친 값');
    expect($('#undo-btn')!.textContent).toBe('되돌리기 (0)');
  });

  it('[F-1390][BH-excel-import-087][BH-excel-import-045] ‘ID 지우고 새 항목으로’가 되돌리기 목록에 남고 [되돌리기]가 원래 ID를 다시 붙인다', async () => {
    const r = rowOf({ n: 4, r: 5, st: 'err', rule: 'X-DUPID', bad: 'id', itemId: 'W-0102', itemVer: 1, why: '같은 항목 ID(W-0102)가 4행에도 있음 — 행 복사?', values: { name: '산출물', abbr: 'DLVRBL', eng: 'deliverable', desc: '복사' } });
    const s = portOf(r, (cur, b) =>
      b.source === 'undo' ? r : { ...cur, itemId: null, itemVer: null, st: 'err', rule: 'X-NAMEDUP', bad: 'name', dupOf: 'W-0102', why: '같은 이름의 단어가 이미 있음(W-0102)', fixed: { id: 'W-0102' } as DictBatchRow['fixed'] },
    );
    mount('word', s.port);
    await waitFor(() => expect(gridNs()).toEqual([4]));
    fireEvent.click(rowTr(4));
    fireEvent.click(await findEl('#as-new'));
    await waitFor(() => expect(toasts()).toContain('5행: 새 항목으로도 신청할 수 없습니다'));
    expect(s.saves()).toEqual([{ source: 'choice', edits: [{ n: 4, itemId: null }] }]);
    expect($('#undo-btn')!.textContent).toBe('되돌리기 (1)');
    expect($('#undo-last')!.textContent).toMatch(/^마지막 작업: 5행 새 항목으로 · \d\d:\d\d$/);
    fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true });
    await waitFor(() => expect(toasts()).toContain('되돌렸습니다 — 5행 새 항목으로'));
    expect(s.saves().filter((b) => b.source === 'undo')).toEqual([{ source: 'undo', edits: [{ n: 4, itemId: 'W-0102' }] }]);
    await waitFor(() => expect($('#as-new')).toBeTruthy());
    expect($('#undo-btn')!.textContent).toBe('되돌리기 (0)');
  });
});
