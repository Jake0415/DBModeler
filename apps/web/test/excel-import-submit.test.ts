// @vitest-environment jsdom
// 사전 엑셀 일괄 6단계 신청 · 이어서 작업 · 반영본 확인 · 다시 검증 · 예시 · 조회 전용 배너(SC-13).
// 가짜 서버(dictBatchServer.ts — 계약 조각 dict-batch.openapi.json 모양: GET 묶음 · plan · POST submit · revalidate · basket).
// 기준: docs/ux/mockups/excel-import.html 466 ~ 531줄(배너) · data-step="6" · 934 ~ 1031줄(바구니 · 신청).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { ACTOR_HEADER } from '@neodb/domain';
import type { Me } from '@neodb/api-client';
import { renderApp } from './render';
import { ME_QUERY_KEY } from '../src/session/sessionIdentity';
import { meOf } from './fixtures';
import { sys } from './catalogServer';
import { batchOf, fakeBatches, rowOf, sentTo, type FakeBatches } from './dictBatchServer';
import type { DictBatch, DictBatchRow, DictBatchSubmit } from '../src/pages/excel-import/types';
import { readBasket } from '../src/pages/dictionary/request/basket';
import { pageReload } from '../src/shell/reload';
import { actorChangedText, recheckActor, watchActorFetch } from '../src/session/actor';

const ROWS = (): DictBatchRow[] => [
  rowOf({ n: 1, values: { name: '산출물승인일자', abbr: 'DLVRBL_APRV_YMD', dom: '연월일C8', desc: '승인한 날짜' } }),
  rowOf({ n: 2, st: 'chg', itemId: 'T-0425', itemVer: 2, warn: '도메인 변경 — 사용 중 컬럼 재검토 알림', old: { name: '산출물제출자명', dom: '명V50', desc: '제출자 이름' }, values: { name: '산출물제출자명', abbr: 'DLVRBL_SBMTR_NM', dom: '명V100', desc: '제출한 사람 이름' } }),
  rowOf({ n: 3, st: 'waitDiff', itemId: 'T-0411', doc: 'REQ-2026-0016', values: { name: '산출물명' } }),
  rowOf({ n: 4, st: 'err', rule: 'D-NOTFOUND', bad: 'dom', why: "도메인 '연월일C9' 없음", values: { name: '프로젝트종료일자', dom: '연월일C9' } }),
  rowOf({ n: 5, st: 'same', itemId: 'T-0101', values: { name: '요구사항ID' } }),
];
const ready = (o: Partial<DictBatch> = {}) => batchOf({ id: 'b-7', status: 'ready', state: '임시 저장', progress: 100, rowsDone: 5, rowsTotal: 5, counts: null, rev: 3, fixRev: 1, ...o });

let lp: { da: number; final: boolean; finalN: number } | null = null;
let policy: { selfAppr: boolean } | null = null;
let meNow: string | null = null;
/** main.tsx와 같은 앱 API(행위자 거절 감지 → 셸 ActorMismatchWatch) */
let appApi = false;
/** 마지막으로 그린 앱(앱 안 이동 go) */
let view: ReturnType<typeof renderApp> | null = null;
/** 앱 트리 커밋마다(DOM 반영 직후 · 효과 실행 전) — 첫 렌더 결과 확인(TP3106-R3-01) */
let onCommit: (() => void) | undefined;
/** 다음 /auth/me 한 번을 이 약속이 풀릴 때 tda로 답한다(엑셀 계정 확인을 붙잡아 둠 — TP3106-R3-02). 받은 요청의 취소 신호를 적는다 */
let meHold: Promise<void> | null = null;
let meHoldSignal: AbortSignal | null | undefined;
/** meNow 계정의 역할을 바꿔 답한다(같은 id · 역할 변경 — TP3106-R4-02) */
let rolesNow: Me['roles'] | null = null;
/** 있으면 최근 업로드 ‘내 것’ 응답을 이 약속이 풀릴 때까지 늦춘다 */
let listMeHold: Promise<void> | null = null;
/** 시스템 목록(지금 시스템 = 마지막으로 연 시스템, 없으면 첫 시스템 — BH-excel-import-139 판정 대상) */
let systems: string[] = ['ERP'];
/** 2단계 — 엑셀 파일 고르기 */
async function pickXlsx() {
  const input = await findEl<HTMLInputElement>('#file-in');
  const file = new File(['x'], '요구사항관리_용어_2차.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  Object.defineProperty(file, 'size', { value: 38 * 1024 });
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  fireEvent.change(input);
}
function setup(meId = 'tmod', path = '/excel-import?resume=b-7', prep?: (f: FakeBatches) => void) {
  const f = fakeBatches(meOf(meId));
  f.readSteps = 1;
  f.rows = ROWS();
  f.countRows = true;
  f.state.batch = ready();
  prep?.(f);
  if (f.state.batch) f.state.batch.counts = { new: 0, chg: 0, same: 0, waitSame: 0, waitDiff: 0, conflict: 0, pick: 0, pre: 0, err: 0, missing: 0, ...Object.fromEntries(['new', 'chg', 'same', 'waitDiff', 'err'].map((s) => [s, f.rows.filter((r) => r.st === s).length])) };
  view = renderApp(path, (url, init) => {
    const p = new URL(url, 'http://x').pathname;
    if (p === '/api/v1/dictionary/check-context') return lp ? { status: 200, body: { dict: [], linePreview: lp } } : { status: 404, body: { code: 'NOT_FOUND', message: '없음' } };
    if (p === '/api/v1/approval-policy') return policy ? { status: 200, body: { ver: 1, finalDict: true, updatedAt: null, updatedBy: null, ...policy } } : { status: 403, body: { code: 'FORBIDDEN', message: '설정 권한' } };
    if (p === '/api/v1/auth/me' && meHold) {
      const h = meHold;
      meHold = null;
      meHoldSignal = init?.signal;
      const roles = rolesNow ?? meOf('tda').roles;
      return h.then(() => ({ status: 200, body: { ...meOf('tda'), roles } }));
    }
    if (p === '/api/v1/systems') return { status: 200, body: { items: systems.map((code) => sys({ code })), nextCursor: null } };
    if (p === '/api/v1/auth/me' && meNow) return { status: 200, body: { ...meOf(meNow), ...(rolesNow ? { roles: rolesNow } : {}) } };
    const listed = f.responder(url, init);
    // 최근 업로드 ‘내 것’ — 서버처럼 내 묶음만, listMeHold가 있으면 풀릴 때까지 늦춘다
    if (p === '/api/v1/dict-batches' && (init?.method ?? 'GET') === 'GET' && new URL(url, 'http://x').searchParams.get('who') === 'me') {
      const mine = { status: 200, body: { items: f.recent.filter((b) => b.by === meId), nextCursor: null } };
      return listMeHold ? listMeHold.then(() => mine) : mine;
    }
    return listed;
  }, undefined, undefined, { appApi, ...(onCommit ? { onCommit } : {}) });
  return f;
}
const $ = <E extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<E>(sel);
const findEl = <E extends HTMLElement = HTMLElement>(sel: string) =>
  waitFor(() => {
    const el = document.querySelector<E>(sel);
    if (!el) throw new Error(`없음: ${sel}`);
    return el;
  });
const onStep = () => $('.stepview.on')?.getAttribute('data-step');
const toasts = () => $('#toasts')?.textContent ?? '';
const toastBtn = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('#toasts button')].reverse().find((b) => b.textContent === label)!;
const banner = () => $('#resume-banner')?.textContent ?? '';
const nextBtn = () => $<HTMLButtonElement>('#next')!;
const loc = () => screen.getByTestId('location').textContent;
const submits = (f: FakeBatches) => sentTo(f, 'POST', /\/submit$/).map((s) => s.body as DictBatchSubmit);
const sumRow = (head: string) => [...document.querySelectorAll<HTMLTableRowElement>('#sum6 tr')].find((tr) => tr.cells[0]!.textContent!.startsWith(head))!;
/** 이어서 작업(5단계) → [신청 준비] → 6단계(계획을 받을 때까지) */
async function toSubmit() {
  await waitFor(() => expect(onStep()).toBe('5'));
  await waitFor(() => expect(nextBtn().disabled).toBe(false));
  fireEvent.click(nextBtn());
  await waitFor(() => expect(onStep()).toBe('6'));
  await findEl('#sum6 tr');
}
const typeWhy = (v: string) => fireEvent.change($('#why6')!, { target: { value: v } });

beforeEach(() => {
  localStorage.clear();
  lp = null;
  policy = null;
  meNow = null;
  appApi = false;
  onCommit = undefined;
  meHold = null;
  meHoldSignal = undefined;
  rolesNow = null;
  listMeHold = null;
  systems = ['ERP'];
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('6단계 신청 — 요약 · 바구니 안내 · 결재선 · 막는 이유', () => {
  it('[BH-excel-import-111][BH-excel-import-112][BH-excel-import-116] 요약표(분류별 건수 · ‘{행}행 {이름}’) · 바구니 안내 · 결재선 미리보기(최종 승인 사용)', async () => {
    setup();
    await toSubmit();
    expect(sumRow('신청 대상').textContent).toContain('2');
    expect(sumRow('신청 대상').cells[2]!.textContent).toBe('2행 산출물승인일자, 3행 산출물제출자명');
    expect(sumRow('사용 중지 신청').cells[1]!.textContent).toBe('0');
    expect(sumRow('보류').cells[2]!.textContent).toBe('4행 산출물명');
    expect(sumRow('보류').textContent).toContain('다른 신청이 끝난 뒤 업로드 이력에서 다시 검증');
    expect(sumRow('오류로 제외').cells[2]!.textContent).toBe('5행 프로젝트종료일자');
    expect(sumRow('변경 없음').cells[2]!.textContent).toBe('6행 요구사항ID');
    expect($('#sum6')!.textContent).not.toContain('후보 미선택으로 제외');
    expect($('#basket-cap')!.textContent).toContain('[바구니로 보내기]는 신청할 행을 내 바구니에 담습니다.');
    const line = $('ol.approval-line')!.textContent;
    expect(line).toContain('신청나 · 지금');
    expect(line).toContain('DA 승인필수');
    expect($('#x-final')!.textContent).toContain('최종 승인기관 담당자 · 기관 설정 사용 중');
    expect(nextBtn().textContent).toBe('2건 신청');
  });

  it('[F-1072][BH-excel-import-111] 요약 행이 30개를 넘으면 ‘외 n행’ + [모두 보기]로 나머지까지 보이고 [접기]로 되돌린다(30개 이하면 단추 없음)', async () => {
    setup('tmod', undefined, (x) => (x.rows = [...Array.from({ length: 33 }, (_, i) => rowOf({ n: i + 1, values: { name: `용어${i + 1}` } })), rowOf({ n: 34, st: 'err', values: { name: '오류용어' } })]));
    await toSubmit();
    const names = () => sumRow('신청 대상').cells[2]!;
    const more = () => names().querySelector<HTMLButtonElement>('button');
    expect(names().textContent).toContain('31행 용어30 외 3행');
    expect(names().textContent).not.toContain('34행 용어33');
    expect(more()!.textContent).toBe('모두 보기');
    expect(more()!.getAttribute('aria-expanded')).toBe('false');
    expect(sumRow('오류로 제외').querySelector('button')).toBeNull();
    fireEvent.click(more()!);
    expect(names().textContent).toContain('31행 용어30, 32행 용어31, 33행 용어32, 34행 용어33');
    expect(names().textContent).not.toContain('외 3행');
    expect(more()!.textContent).toBe('접기');
    expect(more()!.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(more()!);
    expect(names().textContent).toContain('외 3행');
  });

  it('[BH-excel-import-116] 기관 설정에서 사전 최종 승인이 꺼져 있으면 ‘최종 승인 없음 · DA 승인으로 완료(기관 설정)’', async () => {
    lp = { da: 2, final: false, finalN: 0 };
    setup();
    await toSubmit();
    await waitFor(() => expect($('#x-final')!.textContent).toContain('최종 승인 없음'));
    expect($('#x-final')!.textContent).toContain('DA 승인으로 완료(기관 설정)');
    expect($('#x-final')!.className).toContain('skip');
  });

  it('[BH-excel-import-115][BH-excel-import-114] 사유가 비면 [신청] 흐리게 + ‘사유를 입력해야 합니다’ · 칸 aria-invalid, 경고 행은 확인 체크 전까지 막힘', async () => {
    setup();
    await toSubmit();
    expect($('label[for="why6"]')!.textContent).toContain('1~1,000자');
    expect($('#ack6-w')).not.toBeNull();
    expect($('#ack6-t')!.textContent).toBe('경고 1건을 확인했습니다 — 3행 산출물제출자명: 도메인 변경 — 사용 중 컬럼 재검토 알림');
    expect(nextBtn().disabled).toBe(true);
    expect($('.needs-msg[data-btn="next"]')!.textContent).toBe('경고 행을 확인했다고 표시하세요');
    fireEvent.click($('#ack6')!);
    await waitFor(() => expect($('.needs-msg[data-btn="next"]')!.textContent).toBe('사유를 입력해야 합니다'));
    expect(nextBtn().getAttribute('aria-disabled')).toBe('true');
    expect($('#why6')!.getAttribute('aria-invalid')).toBe('true');
    typeWhy('   ');
    expect(nextBtn().disabled).toBe(true);
    typeWhy('요구사항 2차 용어 반영');
    await waitFor(() => expect(nextBtn().disabled).toBe(false));
    expect($('.needs-msg[data-btn="next"]')).toBeNull();
    expect($('#why6')!.getAttribute('aria-invalid')).toBe('false');
  });

  it('[BH-excel-import-118] 사용 중지 신청 행에 사유가 없으면 막힘', async () => {
    setup('tmod', undefined, (f) => f.rows.push(rowOf({ n: 6, r: null, st: 'missing', itemId: 'T-0410', choice: 'unuse', unuseWhy: '', values: { name: '산출물ID' } })));
    await toSubmit();
    expect(sumRow('사용 중지 신청').cells[2]!.textContent).toBe('—행 산출물ID');
    expect($('.needs-msg[data-btn="next"]')!.textContent).toBe('사용 중지 신청 행의 사유를 입력하세요(결과 검토 단계)');
    expect(nextBtn().textContent).toBe('3건 신청');
  });

  it('[BH-excel-import-119] 신청 대상 + 사용 중지가 0건이면 ‘신청할 행이 없습니다’', async () => {
    setup('tmod', undefined, (f) => (f.rows = f.rows.filter((r) => r.st !== 'new' && r.st !== 'chg')));
    await toSubmit();
    typeWhy('사유');
    expect($('.needs-msg[data-btn="next"]')!.textContent).toBe('신청할 행이 없습니다');
    expect(nextBtn().disabled).toBe(true);
  });

  it('[BH-excel-import-113] DA 역할도 있는 올린 사람 — 자기 승인 안내(결재 정책을 못 읽으면 기본값 허용 문구), DA가 아니면 숨김', async () => {
    setup('tda', undefined, (f) => (f.state.batch = ready({ by: 'tda' })));
    await toSubmit();
    expect($('#selfnote')!.textContent).toBe('DA 역할도 있어 이 문서를 직접 승인하면 자기 승인입니다(사유 필수 · 감사 로그에 남음). 건수가 많으면 기관 담당자 최종 승인을 권장합니다.');
    cleanup();
    setup();
    await toSubmit();
    expect($('#selfnote')).toBeNull();
  });
});

describe('6단계 — 신청 · 바구니로 보내기 · 실패', () => {
  async function ready6(f: FakeBatches) {
    await toSubmit();
    fireEvent.click($('#ack6')!);
    typeWhy('요구사항 2차 용어 반영');
    await waitFor(() => expect(nextBtn().disabled).toBe(false));
    return f;
  }

  it('[BH-excel-import-121] [2건 신청] — 계획의 token · 사유 · 경고 확인을 보내고(If-Match = rev) 결재함 approvals?new=1&doc={신청번호}로', async () => {
    const f = await ready6(setup());
    fireEvent.click(nextBtn());
    await waitFor(() => expect(loc()).toBe('/approvals?new=1&doc=REQ-2026-0040'));
    const s = sentTo(f, 'POST', /\/submit$/)[0]!;
    expect(s.headers['if-match']).toBe('3');
    expect(s.headers['idempotency-key']).toBeTruthy();
    expect(submits(f)[0]).toMatchObject({ why: '요구사항 2차 용어 반영', ackWarn: true });
    expect(submits(f)[0]!.token).toMatch(/^[0-9a-f]{64}$/);
    expect(f.state.batch!.status).toBe('submitted');
  });

  it('[BH-excel-import-122] 화면을 연 사이 검수 기준이 바뀌면(409 DICT_BATCH_CHANGED) 신청하지 않고 토스트 + [새로고침], 단추 막힘', async () => {
    const f = setup();
    f.submitAnswer.push({ status: 409, body: { code: 'DICT_BATCH_CHANGED', message: '신청하지 않았습니다', detail: { what: 'policy', from: 3, to: 4, rows: [] } } });
    await ready6(f);
    fireEvent.click(nextBtn());
    await waitFor(() => expect(toasts()).toContain('검증한 뒤 검수 기준이 v3 → v4로 바뀌었습니다 — 새로고침해서 [다시 검증]한 뒤 신청하세요'));
    expect(toastBtn('새로고침')).toBeTruthy();
    expect(loc()).toBe('/excel-import?resume=b-7');
    expect(nextBtn().disabled).toBe(true);
    expect($('.needs-msg[data-btn="next"]')!.textContent).toBe('검증 뒤 기준이 바뀌었습니다 — [다시 검증] 후 신청하세요');
  });

  it('[BH-excel-import-125] 다른 탭에서 이 묶음을 신청했으면(409) 신청하지 않고 ‘{ID}가 다른 탭에서 바뀌었습니다({상태})’ + 저장 표시 ‘저장 안 함 · 다른 탭 변경’', async () => {
    const f = setup();
    f.submitAnswer.push({ status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: '그사이 바뀜', detail: { rev: 5 } }, then: (b) => Object.assign(b!, { status: 'submitted', state: '신청됨', rev: 5 }) });
    await ready6(f);
    fireEvent.click(nextBtn());
    await waitFor(() => expect(toasts()).toContain('UP-2026-0007가 다른 탭에서 바뀌었습니다(신청됨) — 이 탭의 내용은 저장하지 않았습니다. 새로고침하세요'));
    expect(toastBtn('새로고침')).toBeTruthy();
    expect($('#saved')!.textContent).toBe('저장 안 함 · 다른 탭 변경');
    expect(loc()).toBe('/excel-import?resume=b-7');
  });

  it('[BH-excel-import-126] 다른 탭에서 사용자가 바뀌었으면 신청 · 바구니로 보내기를 하지 않고 안내 + ‘저장 안 함 · 사용자 바뀜’', async () => {
    const f = await ready6(setup());
    meNow = 'tda';
    fireEvent.click(nextBtn());
    await waitFor(() => expect(toasts()).toContain('다른 탭에서 사용자가 바뀌었습니다(지금 시험 DA) — 새로고침한 뒤 다시 처리하세요'));
    expect($('#saved')!.textContent).toBe('저장 안 함 · 사용자 바뀜');
    // 사용자 바뀜 — 새로고침 전: 안내 + [새로고침]만 남고 신청 · 바구니로 보내기 단추가 없다(TP3106-R2-01)
    await waitFor(() => expect($('#actor-gone')).not.toBeNull());
    expect($('#to-basket')).toBeNull();
    expect($('#next')).toBeNull();
    expect(submits(f).length).toBe(0);
    expect(sentTo(f, 'POST', /\/basket$/).length).toBe(0);
    expect(readBasket(localStorage, 'tmod').items.length).toBe(0);
  });

  it('[BH-excel-import-120] [바구니로 보내기] — 신청 대상 행을 바구니에(출처 ‘엑셀 {파일} · {ID} {행}행’) · 건수 기록 · 토스트 + [바구니 열기]', async () => {
    const f = setup();
    await toSubmit();
    expect($('#to-basket')!.hidden).toBe(false);
    fireEvent.click($('#to-basket')!);
    await waitFor(() => expect(toasts()).toContain('바구니에 2건 담음(중복 0건 제외)'));
    const items = readBasket(localStorage, 'tmod').items;
    expect(items.map((x) => [x.op, x.name, x.from])).toEqual([
      ['add', '산출물승인일자', '엑셀 요구사항관리_용어_2차.xlsx · UP-2026-0007 2행'],
      ['change', '산출물제출자명', '엑셀 요구사항관리_용어_2차.xlsx · UP-2026-0007 3행'],
    ]);
    expect(items[1]!.chg).toEqual({ 도메인: ['명V50', '명V100'], 설명: ['제출자 이름', '제출한 사람 이름'] });
    await waitFor(() => expect(sentTo(f, 'POST', /\/basket$/)[0]?.body).toEqual({ n: 2 }));
    fireEvent.click($('#to-basket')!);
    await waitFor(() => expect(toasts()).toContain('바구니에 0건 담음(중복 2건 제외)'));
    fireEvent.click(toastBtn('바구니 열기'));
    await waitFor(() => expect(loc()).toBe('/dictionary?basket=1'));
  });

  it('[BH-excel-import-125][TP3106-05] 5단계 행 저장이 409(다른 탭에서 바뀜)면 ‘{ID}가 다른 탭에서 바뀌었습니다’ + 저장 표시 ‘저장 안 함 · 다른 탭 변경’', async () => {
    const f = setup();
    await findEl('#grid-body tr[data-n="4"]');
    f.fixAnswer = Array.from({ length: 4 }, () => ({ status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: '그사이 바뀜', detail: { rev: 5 } } }));
    const td = await findEl('#grid-body tr[data-n="4"] td[data-f="dom"]');
    td.focus();
    td.textContent = '연월일C8';
    fireEvent.keyDown(td, { key: 'Enter' });
    await waitFor(() => expect(toasts()).toContain('UP-2026-0007가 다른 탭에서 바뀌었습니다(임시 저장) — 이 탭의 내용은 저장하지 않았습니다. 새로고침하세요'));
    expect(toastBtn('새로고침')).toBeTruthy();
    expect($('#saved')!.textContent).toBe('저장 안 함 · 다른 탭 변경');
    expect(toasts()).not.toContain('저장하지 않았습니다 —');
  });

  it('[BH-excel-import-126][TP3106-R1-02] 5단계 저장 응답이 사용자 바뀜(셸 계정 다시 확인 → 바뀜)이면 첫 화면으로 옮기지 않고 안내 + [새로고침], 처리는 막힘', async () => {
    appApi = true;
    const reload = vi.fn();
    vi.spyOn(pageReload, 'run').mockImplementation(reload);
    const f = setup();
    await findEl('#grid-body tr[data-n="4"]');
    meNow = 'tda';
    f.fixAnswer = Array.from({ length: 4 }, () => ({ status: 409, body: { code: 'SESSION_ACTOR_MISMATCH', message: '다른 사용자' } }));
    const td = await findEl('#grid-body tr[data-n="4"] td[data-f="dom"]');
    td.focus();
    td.textContent = '연월일C8';
    fireEvent.keyDown(td, { key: 'Enter' });
    await waitFor(() => expect(toasts()).toContain('다른 탭에서 사용자가 바뀌었습니다(지금 시험 DA) — 새로고침한 뒤 다시 처리하세요'));
    expect(loc()).toBe('/excel-import?resume=b-7');
    expect($('#saved')!.textContent).toBe('저장 안 함 · 사용자 바뀜');
    expect(toasts()).not.toContain('첫 화면에서 다시 시작하세요');
    fireEvent.click(toastBtn('새로고침'));
    expect(reload).toHaveBeenCalledTimes(1);
    // 새로고침 전까지 이 화면의 고치기는 보내지 않는다 — 편집할 표 자체가 없다(목업 liveCan · TP3106-R2-01)
    expect($('#grid-body')).toBeNull();
    fireEvent.click($('#actor-gone button')!);
    expect(reload).toHaveBeenCalledTimes(2);
    expect(toasts()).not.toContain('계정 확인 정보가 없습니다');
  });

  it('[BH-excel-import-126][TP3106-R2-01] 사용자 바뀜을 알면 이전 계정의 묶음 ID · 검토 행 · 최근 업로드를 비우고 안내 + [새로고침]만 남긴다(excel.viewall · D-056)', async () => {
    appApi = true;
    const f = setup();
    await findEl('#grid-body tr[data-n="4"]');
    expect($('#xi2')!.textContent).toContain('UP-2026-0007');
    meNow = 'tda';
    f.fixAnswer = Array.from({ length: 4 }, () => ({ status: 409, body: { code: 'SESSION_ACTOR_MISMATCH', message: '다른 사용자' } }));
    const td = await findEl('#grid-body tr[data-n="4"] td[data-f="dom"]');
    td.focus();
    td.textContent = '연월일C8';
    fireEvent.keyDown(td, { key: 'Enter' });
    await waitFor(() => expect($('#actor-gone')).not.toBeNull());
    const page = $('#xi2')!.textContent!;
    for (const old of ['UP-2026-0007', 'b-7', '요구사항관리_용어_2차.xlsx', '산출물승인일자', '프로젝트종료일자', '연월일C9', '연월일C8']) expect(page).not.toContain(old);
    expect($('#grid-body')).toBeNull();
    expect($('#actor-gone')!.textContent).toContain('다른 탭에서 사용자가 바뀌었습니다(지금 시험 DA) — 새로고침한 뒤 다시 처리하세요');
    expect([...document.querySelectorAll('#actor-gone button')].map((b) => b.textContent)).toEqual(['새로고침']);
    expect(loc()).toBe('/excel-import?resume=b-7');
  });

  it('[TP3106-R2-02] 다른 화면에서 보낸 쓰기의 409가 엑셀 화면 진입 뒤 도착하면 엑셀이 가로채지 않는다 — 공용 처리(첫 화면 · 계정 변경 안내)', async () => {
    appApi = true;
    // 엑셀 화면을 열기 전(다른 화면)에 보낸 쓰기 — 응답은 엑셀 화면에 들어온 뒤 도착
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const other = watchActorFetch(async () => {
      await gate;
      return new Response(JSON.stringify({ code: 'SESSION_ACTOR_MISMATCH', message: '다른 사용자' }), { status: 409, headers: { 'content-type': 'application/json' } });
    });
    const sent = other('/api/v1/auth/password', { method: 'POST' });
    setup();
    await findEl('#grid-body tr[data-n="4"]');
    meNow = 'tda';
    release();
    await sent;
    await waitFor(() => expect(loc()).toBe('/'));
    expect(await screen.findByText(actorChangedText(meOf('tda')))).toBeTruthy();
    expect(toasts()).not.toContain('다른 탭에서 사용자가 바뀌었습니다');
  });

  it('[TP3106-R2-02] 엑셀 화면에서 보낸 쓰기라도 응답 전에 화면을 떠났다 다시 들어왔으면(다른 화면 인스턴스) 공용 처리', async () => {
    appApi = true;
    let release!: () => void;
    const f = setup('tmod', '/excel-import', (x) => {
      x.upload.push({ status: 409, body: { code: 'SESSION_ACTOR_MISMATCH', message: '다른 사용자' } });
      x.uploadGate = new Promise<void>((r) => (release = r));
    });
    await findEl('#next');
    fireEvent.click(nextBtn());
    await pickXlsx();
    await waitFor(() => expect(nextBtn().disabled).toBe(false));
    fireEvent.click(nextBtn());
    await waitFor(() => expect(sentTo(f, 'POST', /\/dict-batches$/).length).toBe(1));
    view!.go('/dictionary');
    view!.go('/excel-import');
    await findEl('#next');
    meNow = 'tda';
    release();
    await waitFor(() => expect(loc()).toBe('/'));
    expect(await screen.findByText(actorChangedText(meOf('tda')))).toBeTruthy();
  });

  it('[BH-excel-import-126][TP3106-R2-03] 2단계 업로드가 사용자 불일치(409)로 거절되면 남은 파일을 비우고 [다음]을 다시 눌러도 올리지 않는다', async () => {
    appApi = true;
    const f = setup('tmod', '/excel-import', (x) => x.upload.push({ status: 409, body: { code: 'SESSION_ACTOR_MISMATCH', message: '다른 사용자' } }));
    await findEl('#next');
    fireEvent.click(nextBtn());
    await pickXlsx();
    await waitFor(() => expect(nextBtn().disabled).toBe(false));
    meNow = 'tda';
    fireEvent.click(nextBtn());
    await waitFor(() => expect(toasts()).toContain('다른 탭에서 사용자가 바뀌었습니다(지금 시험 DA) — 새로고침한 뒤 다시 처리하세요'));
    // [다음]이 남아 있으면 다시 눌러 본다 — 새로고침 전에는 어떤 쓰기도 보내지 않는다
    const nx = $<HTMLButtonElement>('#next');
    if (nx && !nx.disabled) fireEvent.click(nx);
    await new Promise((r) => setTimeout(r, 50));
    expect(sentTo(f, 'POST', /\/dict-batches$/).length).toBe(1);
    expect($('#actor-gone')).not.toBeNull();
    expect($('#xi2')!.textContent).not.toContain('요구사항관리_용어_2차.xlsx');
    expect(loc()).toBe('/excel-import');
  });

  it('[F-1084] 늦게 온 업로드 사용자 불일치(409)는 그 사이 고른 새 파일을 비우지 않는다', async () => {
    let release!: () => void;
    const f = setup('tmod', '/excel-import', (x) => {
      x.upload.push({ status: 409, body: { code: 'SESSION_ACTOR_MISMATCH', message: '다른 사용자' } });
      x.uploadGate = new Promise<void>((r) => (release = r));
    });
    await findEl('#next');
    fireEvent.click(nextBtn());
    await pickXlsx();
    await waitFor(() => expect(nextBtn().disabled).toBe(false));
    fireEvent.click(nextBtn());
    await waitFor(() => expect(sentTo(f, 'POST', /\/dict-batches$/).length).toBe(1));
    // 응답을 기다리는 사이 다른 파일로 바꾼다
    const input = await findEl<HTMLInputElement>('#file-in');
    Object.defineProperty(input, 'files', { value: [new File(['y'], '새로_고른_용어.csv', { type: 'text/csv' })], configurable: true });
    fireEvent.change(input);
    await waitFor(() => expect($('#xi2')!.textContent).toContain('새로_고른_용어.csv'));
    release();
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect($('#xi2')!.textContent).toContain('새로_고른_용어.csv');
    await waitFor(() => expect(nextBtn().disabled).toBe(false));
  });

  it('[BH-excel-import-126][TP3106-05] 5단계 사용 중지 사유 저장이 행위자 거절(409 SESSION_ACTOR_MISMATCH)이면 저장 표시 ‘저장 안 함 · 사용자 바뀜’', async () => {
    const f = setup('tmod', undefined, (x) => x.rows.push(rowOf({ n: 9, r: null, st: 'missing', choice: 'unuse', unuseWhy: '', itemId: 'T-0300', values: { name: '산출물ID' } })));
    const tr = await findEl('#grid-body tr[data-n="9"]');
    fireEvent.click(tr);
    const why = await findEl<HTMLInputElement>('#ms-why');
    f.fixAnswer = Array.from({ length: 4 }, () => ({ status: 409, body: { code: 'SESSION_ACTOR_MISMATCH', message: '다른 사용자' } }));
    fireEvent.change(why, { target: { value: '더 쓰지 않음' } });
    await waitFor(() => expect($('#saved')!.textContent).toBe('저장 안 함 · 사용자 바뀜'), { timeout: 2000 });
    expect(toasts()).not.toContain('사용 중지 사유를 저장하지 않았습니다');
  });

  it('[BH-excel-import-126][TP3106-R3-01] 나 계정 id가 바뀐 첫 렌더(효과 실행 전)부터 이전 묶음 ID · 검토 행 값을 그리지 않는다 — 안내 + [새로고침]만', async () => {
    // 셸이 새 계정(시험 DA)으로 그린 커밋만 적는다 — 그 전의 무관한 커밋(조회 응답 등)은 아직 앞 계정의 화면이다
    const shots: string[] = [];
    let watch = false;
    onCommit = () => {
      if (watch && document.querySelector('[aria-label="사용자 메뉴 · 시험 DA"]')) shots.push(document.querySelector('#xi2')?.textContent ?? '');
    };
    setup();
    await findEl('#grid-body tr[data-n="4"]');
    expect($('#xi2')!.textContent).toContain('UP-2026-0007');
    // 다른 곳에서 계정이 바뀌어 셸의 나가 새 계정이 됨 — 이 갱신의 커밋마다 DOM을 적는다(효과는 커밋 뒤에 돈다)
    watch = true;
    await act(async () => {
      view!.queryClient.setQueryData(ME_QUERY_KEY, meOf('tda'));
    });
    await waitFor(() => expect($('#actor-gone')).not.toBeNull());
    watch = false;
    expect(shots.length).toBeGreaterThan(0);
    // 첫 커밋(효과 전)부터 안내만 — 이전 계정의 묶음 ID · 파일 · 행 값이 한 번도 그려지지 않는다
    expect(shots[0]).toContain('다른 탭에서 사용자가 바뀌었습니다(지금 시험 DA) — 새로고침한 뒤 다시 처리하세요');
    for (const s of shots) for (const old of ['UP-2026-0007', 'b-7', '요구사항관리_용어_2차.xlsx', '산출물승인일자', '프로젝트종료일자', '연월일C9']) expect(s).not.toContain(old);
    expect($('#grid-body')).toBeNull();
    expect([...document.querySelectorAll('#actor-gone button')].map((b) => b.textContent)).toEqual(['새로고침']);
  });

  it('[BH-excel-import-126][TP3106-R3-02] 엑셀 신청 전 계정 확인이 바뀜을 안 뒤 다른 화면 요청의 늦은 409가 도착하면 — 보낸 계정 기준 판정 · 공용 처리(첫 화면 · 계정 변경 안내)', async () => {
    appApi = true;
    const f = setup();
    await findEl('#grid-body tr[data-n="4"]');
    // 다른 화면(엑셀 밖)에서 tmod로 보낸 쓰기 — 응답은 엑셀 화면이 계정 바뀜을 안 뒤에 도착
    view!.go('/dictionary');
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const other = watchActorFetch(async () => {
      await gate;
      return new Response(JSON.stringify({ code: 'SESSION_ACTOR_MISMATCH', message: '다른 사용자' }), { status: 409, headers: { 'content-type': 'application/json' } });
    });
    const sent = other('/api/v1/auth/password', { method: 'POST', headers: { [ACTOR_HEADER]: 'tmod' } });
    view!.go('/excel-import?resume=b-7');
    await ready6(f);
    meNow = 'tda';
    fireEvent.click(nextBtn());
    await waitFor(() => expect($('#actor-gone')).not.toBeNull());
    expect(submits(f).length).toBe(0);
    release();
    await sent;
    await waitFor(() => expect(loc()).toBe('/'));
    expect(await screen.findByText(actorChangedText(meOf('tda')))).toBeTruthy();
    expect(toasts()).not.toContain('계정 확인 정보가 없습니다');
  });

  it('[TP3106-R3-02] 엑셀 신청 전 계정 확인 중에 화면을 떠나면 확인을 취소하고, 늦게 온 응답은 공용 나 캐시를 덮지 않는다', async () => {
    const f = await ready6(setup());
    let release!: () => void;
    meHold = new Promise<void>((r) => (release = r));
    fireEvent.click(nextBtn());
    await waitFor(() => expect(meHold).toBeNull());
    view!.go('/dictionary');
    expect(meHoldSignal?.aborted).toBe(true);
    release();
    await new Promise((r) => setTimeout(r, 50));
    expect(view!.queryClient.getQueryData<Me>(ME_QUERY_KEY)!.id).toBe('tmod');
    expect(loc()).toBe('/dictionary');
    expect(submits(f).length).toBe(0);
    expect(toasts()).not.toContain('다른 탭에서 사용자가 바뀌었습니다');
  });

  /** DA(excel.viewall)가 자기 묶음을 이어서 작업 — 최근 업로드에 남의 묶음도 보인다. 6단계까지 */
  async function daReady6() {
    const f = setup('tda', undefined, (x) => {
      x.state.batch = ready({ by: 'tda', byName: '시험 DA' });
      x.recent = [x.state.batch, batchOf({ id: 'b-9', no: 'UP-2026-0099', status: 'ready', state: '임시 저장', by: 'tmodin', fileName: '남의_용어.xlsx' })];
    });
    await waitFor(() => expect(lists(f)).toEqual(['all']));
    return ready6(f);
  }
  const lists = (f: FakeBatches) => sentTo(f, 'GET', /^\/api\/v1\/dict-batches$/).map((s) => new URL(s.url, 'http://x').searchParams.get('who'));
  /** 1단계(방식 · 종류)로 돌아가 최근 업로드 표를 연다 */
  const openRecent = async () => {
    fireEvent.click(await findEl('[data-goto="1"]'));
    return findEl('#recent');
  };

  it('[TP3106-R4-02] 같은 id의 excel.viewall이 회수되면 신청 전 확인 뒤 다른 사람의 최근 업로드가 바로 사라지고(목록 응답 전) 권한을 새 역할로 판정한다', async () => {
    const f = await daReady6();
    view!.queryClient.setQueryData(['probe'], 'DA');
    meNow = 'tda';
    rolesNow = ['modeler'];
    let release!: () => void;
    listMeHold = new Promise<void>((r) => (release = r));
    fireEvent.click($('#to-basket')!);
    await waitFor(() => expect(view!.queryClient.getQueryData<Me>(ME_QUERY_KEY)!.roles).toEqual(['modeler']));
    await waitFor(() => expect(lists(f)).toEqual(['all', 'me']));
    // 목록 응답이 아직 없어도 이전 권한(전체 보기)의 목록은 남지 않는다
    expect((await openRecent()).textContent).not.toContain('UP-2026-0099');
    // 공용 처리(D-056) — 나 밖 캐시를 비운다
    expect(view!.queryClient.getQueryData(['probe'])).toBeUndefined();
    release();
    await waitFor(() => expect($('#recent')!.textContent).toContain('UP-2026-0007'));
    expect($('#recent')!.textContent).not.toContain('UP-2026-0099');
    // 계정은 그대로 — 사용자 바뀜 화면이 아니고, 사전 신청 권한이 남아 보내던 일은 이어진다
    expect($('#actor-gone')).toBeNull();
    await waitFor(() => expect(toasts()).toContain('바구니에 2건 담음'));
  });

  it('[F-1090] 신청 전 확인의 첫 /auth/me로 excel.viewall 회수를 알면 공용 재확인(두 번째 /auth/me)을 기다리는 사이에도 다른 사람 업로드를 가리고 내 업로드는 그대로 보인다', async () => {
    const f = await daReady6();
    rolesNow = ['modeler'];
    let first!: () => void;
    let second!: () => void;
    let listed!: () => void;
    const secondGate = new Promise<void>((r) => (second = r));
    listMeHold = new Promise<void>((r) => (listed = r));
    meHold = new Promise<void>((r) => (first = r));
    fireEvent.click($('#to-basket')!);
    await waitFor(() => expect(meHold).toBeNull());
    // 두 번째 /auth/me(공용 재확인)를 붙잡아 둔다
    meHold = secondGate;
    first();
    await waitFor(() => expect(meHold).toBeNull());
    const recent = await openRecent();
    expect(view!.queryClient.getQueryData<Me>(ME_QUERY_KEY)!.roles).toEqual(['da']);
    expect(recent.textContent).not.toContain('UP-2026-0099');
    // 내 목록 응답 전에도 이미 받은 내 업로드는 보인다 · 전체 보기가 꺼져 ‘내 것’만 묻는다
    expect(recent.textContent).toContain('UP-2026-0007');
    expect(lists(f)).toEqual(['all', 'me']);
    listed();
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect($('#recent')!.textContent).toContain('UP-2026-0007');
    expect($('#recent')!.textContent).not.toContain('UP-2026-0099');
    second();
    await waitFor(() => expect(view!.queryClient.getQueryData<Me>(ME_QUERY_KEY)!.roles).toEqual(['modeler']));
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect($('#recent')!.textContent).toContain('UP-2026-0007');
    expect($('#recent')!.textContent).not.toContain('UP-2026-0099');
    expect(lists(f)).toEqual(['all', 'me']);
  });

  it('[F-1090] 첫 확인 뒤 공용 재확인에서 excel.viewall이 그대로면(다시 부여) 전체 보기로 돌아온다', async () => {
    const f = await daReady6();
    rolesNow = ['modeler'];
    let first!: () => void;
    meHold = new Promise<void>((r) => (first = r));
    fireEvent.click($('#to-basket')!);
    await waitFor(() => expect(meHold).toBeNull());
    rolesNow = ['da'];
    meNow = 'tda';
    first();
    await waitFor(() => expect(toasts()).toContain('바구니에 2건 담음'));
    const recent = await openRecent();
    await waitFor(() => expect(recent.textContent).toContain('UP-2026-0099'));
    expect(lists(f).at(-1)).toBe('all');
  });

  describe('[F-1090][TP3110-01] 회수를 알기 전에 시작한 /auth/me가 늦게 온다', () => {
    /** 지금 시작해 두고 나중에 ‘옛 권한(DA) + 달라진 이름’으로 답하는 공용 다시 확인(셸 recheckActor) */
    function slowRecheck() {
      let answer!: () => void;
      const res = new Promise((r) => (answer = () => r({ ok: true, status: 200, data: { ...meOf('tda'), name: '바뀐 이름' } })));
      const done = recheckActor({ call: () => res } as unknown as Parameters<typeof recheckActor>[0], view!.queryClient, { prevId: 'tda' });
      return () =>
        act(async () => {
          answer();
          await done;
          await new Promise((r) => setTimeout(r, 50));
        });
    }
    const cached = () => view!.queryClient.getQueryData<Me>(ME_QUERY_KEY)!;
    const hidden = () => {
      expect($('#recent')!.textContent).toContain('UP-2026-0007');
      expect($('#recent')!.textContent).not.toContain('UP-2026-0099');
    };

    it('첫 확인으로 회수를 안 뒤 공용 재확인을 기다리는 사이에 와도 다른 사람 업로드를 되살리지 않는다', async () => {
      const f = await daReady6();
      const late = slowRecheck();
      rolesNow = ['modeler'];
      let first!: () => void;
      let second!: () => void;
      meHold = new Promise<void>((r) => (first = r));
      fireEvent.click($('#to-basket')!);
      await waitFor(() => expect(meHold).toBeNull());
      meHold = new Promise<void>((r) => (second = r));
      first();
      await waitFor(() => expect(meHold).toBeNull());
      await openRecent();
      hidden();
      await late();
      expect(cached()).toMatchObject({ name: '바뀐 이름', roles: ['da'] });
      hidden();
      second();
      await waitFor(() => expect(cached().roles).toEqual(['modeler']));
      hidden();
      expect(lists(f)).toEqual(['all', 'me']);
    });

    it('공용 재확인까지 마친 뒤에 와도 되살리지 않고, 그 뒤에 시작한 확인이 다시 부여를 알려야 되살린다', async () => {
      const f = await daReady6();
      const late = slowRecheck();
      meNow = 'tda';
      rolesNow = ['modeler'];
      fireEvent.click($('#to-basket')!);
      await waitFor(() => expect(cached().roles).toEqual(['modeler']));
      await openRecent();
      await late();
      expect(cached()).toMatchObject({ name: '바뀐 이름', roles: ['da'] });
      hidden();
      expect(lists(f).filter((w) => w === 'all').length).toBe(1);
      rolesNow = ['da'];
      await act(() => view!.queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY }));
      await waitFor(() => expect($('#recent')!.textContent).toContain('UP-2026-0099'));
    });

    it('이 화면이 나중에 시작한 신청 전 확인이 전체 보기를 다시 확인해도 되살린다', async () => {
      await daReady6();
      const late = slowRecheck();
      meNow = 'tda';
      rolesNow = ['modeler'];
      fireEvent.click($('#to-basket')!);
      await waitFor(() => expect(cached().roles).toEqual(['modeler']));
      await late();
      rolesNow = ['da'];
      fireEvent.click($('#to-basket')!);
      await waitFor(() => expect(toasts()).toContain('바구니에 2건 담음'));
      const recent = await openRecent();
      await waitFor(() => expect(recent.textContent).toContain('UP-2026-0099'));
    });
  });

  it('[TP3106-R4-02] 같은 id의 사전 신청 권한이 회수되면 신청 전 확인에서 멈춘다 — 신청 · 바구니를 보내지 않고 조회 전용', async () => {
    const f = await daReady6();
    meNow = 'tda';
    rolesNow = ['auditor'];
    fireEvent.click(nextBtn());
    await waitFor(() => expect(toasts()).toContain('조회 전용'));
    expect(submits(f).length).toBe(0);
    expect($('#actor-gone')).toBeNull();
    expect((await openRecent()).textContent).not.toContain('UP-2026-0099');
    expect(readBasket(localStorage, 'tda').items).toEqual([]);
  });

  it('[TP3106-R4-02] 신청 전 확인의 정체(id · 역할 · 범위)가 그대로면 공용 캐시를 비우지 않고 그대로 신청한다', async () => {
    const f = await daReady6();
    view!.queryClient.setQueryData(['probe'], 'DA');
    meNow = 'tda';
    f.submitAnswer = [{ status: 500, body: { code: 'INTERNAL', message: '오류' } }];
    fireEvent.click(nextBtn());
    await waitFor(() => expect(submits(f).length).toBe(1));
    expect(view!.queryClient.getQueryData(['probe'])).toBe('DA');
    expect(lists(f)).toEqual(['all']);
    expect((await openRecent()).textContent).toContain('UP-2026-0099');
  });

  it('[TP3106-R4-02] 역할이 바뀐 확인 응답도 엑셀을 떠난 뒤에 오면 버린다 — 공용 나 캐시 그대로', async () => {
    await daReady6();
    let release!: () => void;
    meHold = new Promise<void>((r) => (release = r));
    rolesNow = ['modeler']; // 붙잡아 둔 확인 응답만 새 역할 — 떠난 뒤의 세션 확인은 보통 응답(DA)
    fireEvent.click(nextBtn());
    await waitFor(() => expect(meHold).toBeNull());
    view!.go('/dictionary');
    expect(meHoldSignal?.aborted).toBe(true);
    release();
    await new Promise((r) => setTimeout(r, 50));
    expect(view!.queryClient.getQueryData<Me>(ME_QUERY_KEY)!.roles).toEqual(['da']);
  });

  it('[BH-excel-import-126][TP3106-R3-03] 사용 중지 사유 저장을 기다리는 중 계정이 바뀌어 검토 단계가 내려가도 사유를 보내지 않는다', async () => {
    const f = setup('tmod', undefined, (x) => x.rows.push(rowOf({ n: 9, r: null, st: 'missing', choice: 'unuse', unuseWhy: '', itemId: 'T-0300', values: { name: '산출물ID' } })));
    const tr = await findEl('#grid-body tr[data-n="9"]');
    fireEvent.click(tr);
    const why = await findEl<HTMLInputElement>('#ms-why');
    fireEvent.change(why, { target: { value: '더 쓰지 않음' } });
    await act(async () => {
      view!.queryClient.setQueryData(ME_QUERY_KEY, meOf('tda'));
    });
    await waitFor(() => expect($('#actor-gone')).not.toBeNull());
    await new Promise((r) => setTimeout(r, 600));
    expect(sentTo(f, 'POST', /\/fixes$/).length).toBe(0);
  });

  /* T-P3-105 + 106 통합 — 저장 · 되돌리기는 한 차례 줄(saveNow · undoNow)이라, 줄에서 기다리던 것도 잠금 뒤에는 보내지 않아야 한다 */
  describe('통합(T-P3-105 · 106) — 사용자 바뀜으로 잠긴 뒤 차례 줄', () => {
    const all = (f: FakeBatches) => sentTo(f, 'POST', /\/fixes$/).length;
    const withConflict = (x: FakeBatches) =>
      x.rows.push(rowOf({ n: 6, st: 'conflict', itemId: 'T-0201', why: '같은 칸을 서로 고침', three: [{ field: 'desc', base: '가', cur: '나', file: '다' }], values: { name: '수주금액', abbr: 'WINCON_AMT', dom: '금액N15', desc: '다' } }));
    const radio = (v: string) => findEl(`#pn-row input[name="cf"][value="${v}"]`);
    /** 작업 두 건(충돌 선택 · 도메인 칸)을 저장해 되돌리기 (2)로 */
    async function twoOps() {
      fireEvent.click(await findEl('#grid-body tr[data-n="6"]'));
      fireEvent.click(await radio('file'));
      await waitFor(() => expect($('#undo-btn')!.textContent).toBe('되돌리기 (1)'));
      const td = await findEl('#grid-body tr[data-n="4"] td[data-f="dom"]');
      td.focus();
      td.textContent = '연월일C8';
      fireEvent.keyDown(td, { key: 'Enter' });
      await waitFor(() => expect($('#undo-btn')!.textContent).toBe('되돌리기 (2)'));
    }
    const hold = (f: FakeBatches) => {
      let release!: () => void;
      f.fixGate = new Promise<void>((r) => (release = r));
      return () => {
        f.fixGate = null;
        release();
      };
    };
    const switchActor = async () => {
      await act(async () => {
        view!.queryClient.setQueryData(ME_QUERY_KEY, meOf('tda'));
      });
      await waitFor(() => expect($('#actor-gone')).not.toBeNull());
    };
    const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 100)));

    it('[BH-excel-import-126] 앞 되돌리기가 끝나기를 기다리던 다음 되돌리기는 보내지 않는다', async () => {
      const f = setup('tmod', undefined, withConflict);
      await twoOps();
      const n0 = all(f);
      const release = hold(f);
      fireEvent.click($('#undo-btn')!);
      fireEvent.click($('#undo-btn')!);
      await waitFor(() => expect(all(f)).toBe(n0 + 1));
      await switchActor();
      release();
      await settle();
      expect(all(f)).toBe(n0 + 1);
      expect(toasts()).not.toContain('되돌렸습니다');
    });

    it('[BH-excel-import-126] 차례를 기다리던 저장은 보내지 않는다', async () => {
      const f = setup('tmod', undefined, withConflict);
      await twoOps();
      fireEvent.click(await findEl('#grid-body tr[data-n="6"]'));
      const cur = await radio('keep');
      const n0 = all(f);
      const release = hold(f);
      fireEvent.click($('#undo-btn')!);
      fireEvent.click(cur);
      await waitFor(() => expect(all(f)).toBe(n0 + 1));
      await switchActor();
      release();
      await settle();
      expect(all(f)).toBe(n0 + 1);
    });

    it('[BH-excel-import-126] 1000행씩 저장하는 중이면 다음 묶음을 보내지 않는다', async () => {
      const f = setup('tmod', undefined, (x) => {
        x.rows = Array.from({ length: 1500 }, (_, i) => rowOf({ n: i + 1, values: { name: `용어 ${i}`, abbr: '—', dom: '연월일C8', desc: '날짜' } }));
      });
      await findEl('#grid-body tr[data-n="1"]');
      await waitFor(() => expect($('#rows-loading')).toBeNull());
      fireEvent.click($('#fr-open')!);
      await findEl('#mo-fr .overlay.open');
      fireEvent.change($('#fr-col')!, { target: { value: 'name' } });
      fireEvent.change($('#fr-find')!, { target: { value: ' ' } });
      await waitFor(() => expect($('#fr-go')!.textContent).toBe('1500칸 바꾸기'));
      const n0 = all(f);
      const release = hold(f);
      fireEvent.click($('#fr-go')!);
      await waitFor(() => expect(all(f)).toBe(n0 + 1));
      await switchActor();
      release();
      await settle();
      expect(all(f)).toBe(n0 + 1);
    }, 30_000);

    it('[BH-excel-import-125] 되돌리기가 409(다른 탭 변경)여도 충돌 안내 · 저장 표시가 나오고 기록은 남는다', async () => {
      const f = setup('tmod', undefined, withConflict);
      await twoOps();
      f.fixAnswer = [{ status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: '그사이 바뀜', detail: { rev: 9 } } }];
      fireEvent.click($('#undo-btn')!);
      await waitFor(() => expect(toasts()).toContain('가 다른 탭에서 바뀌었습니다('));
      expect($('#saved')!.textContent).toBe('저장 안 함 · 다른 탭 변경');
      expect($('#undo-btn')!.textContent).toBe('되돌리기 (2)');
      expect(toasts()).not.toContain('되돌렸습니다');
    });
  });

  it('[BH-excel-import-120] 담을 정상 행이 없으면 ‘바구니에 담을 정상 행이 없습니다’', async () => {
    setup('tmod', undefined, (f) => (f.rows = f.rows.filter((r) => r.st !== 'new' && r.st !== 'chg')));
    await toSubmit();
    fireEvent.click($('#to-basket')!);
    await waitFor(() => expect(toasts()).toContain('바구니에 담을 정상 행이 없습니다'));
  });
});

describe('들어온 길 — 이어서 작업 · 신청된 묶음 · 다른 사람 것 · 없는 ID', () => {
  it('[MS-excel-import-3][BH-excel-import-127] ?resume={내 임시 저장} — 5단계로 바로, 배너 ‘{ID} · {파일} 이어서 작업’ · 고칠 수 있음', async () => {
    setup();
    await waitFor(() => expect(onStep()).toBe('5'));
    expect(banner()).toBe('UP-2026-0007 · 요구사항관리_용어_2차.xlsx 이어서 작업');
    expect($('#resume-banner .banner')!.className).toContain('info');
    expect(nextBtn().textContent).toBe('신청 준비');
  });

  it('[BH-excel-import-127] 반려된 묶음(보완)은 ‘… 반려됨: 보완해서 다시 신청하면 새 신청번호가 만들어집니다’', async () => {
    setup('tmod', undefined, (f) => (f.state.batch = ready({ state: '보완', docs: [{ id: 'REQ-2026-0031', step: 'rejected', title: 't', part: 0, n: 2, sub: { new: 0, chg: 0, pick: 0, conflict: 0, unuse: 0, hold: 0, ex: 0 } }] })));
    await waitFor(() => expect(banner()).toContain('이어서 작업 — REQ-2026-0031 반려됨: 보완해서 다시 신청하면 새 신청번호가 만들어집니다'));
    expect($('#resume-banner .banner')!.className).toContain('warning');
  });

  it('[MS-excel-import-3][BH-excel-import-128][BH-excel-import-139] ?resume={결재 중} — 조회 전용(고치기 · 신청 불가) + 모델 편집 권한이면 다음 단계 안내', async () => {
    setup('tmod', undefined, (f) => (f.state.batch = ready({ status: 'submitted', state: '신청됨', docs: [{ id: 'REQ-2026-0031', step: 'da', title: 't', part: 0, n: 2, sub: { new: 0, chg: 0, pick: 0, conflict: 0, unuse: 0, hold: 0, ex: 0 } }] })));
    await waitFor(() => expect(onStep()).toBe('5'));
    expect(banner()).toContain('UP-2026-0007 · 요구사항관리_용어_2차.xlsx — REQ-2026-0031 DA 승인. 신청된 묶음은 조회 전용입니다(결재 문서 내용을 바꾸지 않음). 보완하려면 반려·회수 뒤에 다시 여세요.');
    expect(banner()).toContain('사전이 준비되면(승인 뒤) 모델을 가져오세요.');
    expect($('#resume-banner a[href="/import-excel"]')!.textContent).toBe('모델 엑셀 가져오기');
    expect($('#next')).toBeNull();
    expect($('#saved')!.textContent).toBe('조회 전용');
    expect($('#ro-banner')).toBeNull();
  });

  it('[BH-excel-import-139] 모델 편집 권한이 없으면(기관 담당자) 다음 단계 줄을 숨긴다', async () => {
    setup('town', undefined, (f) => (f.state.batch = ready({ by: 'town', status: 'submitted', state: '반영됨', docs: [{ id: 'REQ-2026-0031', step: 'done', title: 't', part: 0, n: 2, sub: { new: 0, chg: 0, pick: 0, conflict: 0, unuse: 0, hold: 0, ex: 0 } }] })));
    await waitFor(() => expect(banner()).toContain('REQ-2026-0031 완료. 신청된 묶음은 조회 전용입니다'));
    expect(banner()).not.toContain('모델을 가져오세요');
    expect($('#resume-banner a[href="/import-excel"]')).toBeNull();
  });

  it('[BH-excel-import-139] 지금 시스템이 담당 밖이면(다른 시스템만 담당하는 모델러) 다음 단계 줄을 숨긴다(TP4003-04)', async () => {
    systems = ['MES', 'ERP'];
    localStorage.setItem('neodb-tree3-tmod', JSON.stringify({ sys: 'MES' }));
    setup('tmod', undefined, (f) => (f.state.batch = ready({ status: 'submitted', state: '신청됨', docs: [{ id: 'REQ-2026-0031', step: 'da', title: 't', part: 0, n: 2, sub: { new: 0, chg: 0, pick: 0, conflict: 0, unuse: 0, hold: 0, ex: 0 } }] })));
    await waitFor(() => expect(banner()).toContain('REQ-2026-0031 DA 승인. 신청된 묶음은 조회 전용입니다'));
    await act(async () => new Promise((r) => setTimeout(r, 50)));
    expect(banner()).not.toContain('모델을 가져오세요');
    expect($('#resume-banner a[href="/import-excel"]')).toBeNull();
  });

  it('[BH-excel-import-129] ?resume={다른 사람이 올린 묶음} — ‘{이름}이 올린 묶음이라 열람만 할 수 있습니다.’ 조회 전용', async () => {
    setup('tda', undefined, (f) => (f.state.batch = ready({ by: 'tmod', byName: '시험 모델러(외주)' })));
    await waitFor(() => expect(banner()).toBe('UP-2026-0007 — 시험 모델러(외주)이 올린 묶음이라 열람만 할 수 있습니다.'));
    await waitFor(() => expect(onStep()).toBe('5'));
    expect($('#next')).toBeNull();
    expect($('#saved')!.textContent).toBe('조회 전용');
  });

  it('[BH-excel-import-130] ?resume= 없는 ID · 빈 값 — 1단계 + ‘… 찾을 수 없거나 열람 권한이 없습니다’ + [업로드 이력] · [새 업로드]', async () => {
    setup('tmod', '/excel-import?resume=UP-2099-0001');
    await waitFor(() => expect(banner()).toContain('UP-2099-0001 업로드를 찾을 수 없거나 열람 권한이 없습니다. 새 업로드는 1단계부터 시작하세요 — 이 화면은 아무것도 저장하지 않습니다.'));
    expect(onStep()).toBe('1');
    expect($('#resume-banner a[href="/uploads"]')!.textContent).toBe('업로드 이력');
    expect($('#resume-banner a[href="/excel-import"]')!.textContent).toBe('새 업로드');
    cleanup();
    setup('tmod', '/excel-import?verify=');
    await waitFor(() => expect(banner()).toContain('(빈 값) 업로드를 찾을 수 없거나'));
  });

  it('[BH-excel-import-127] ?resume=UP-… 업로드 번호로도 연다(업로드 이력 쪽을 넘겨 찾음)', async () => {
    setup('tmod', '/excel-import?resume=UP-2026-0007', (f) => (f.recent = [f.state.batch!]));
    await waitFor(() => expect(onStep()).toBe('5'));
    expect(banner()).toContain('UP-2026-0007 · 요구사항관리_용어_2차.xlsx 이어서 작업');
  });
});

describe('다시 검증 · 반영본 확인 · 예시 · 조회 전용', () => {
  it('[BH-excel-import-136][BH-excel-import-117][BH-excel-import-137] 기준이 바뀐 내 묶음 — 배너 + [다시 검증], 6단계 [신청] 막힘, 다시 검증하면 배너가 사라지고 토스트', async () => {
    const f = setup('tmod', undefined, (x) => (x.stale = { what: 'policy', msg: '검증한 뒤 검수 기준이 v3 → v4로 바뀌었습니다 — 새로고침해서 [다시 검증]한 뒤 신청하세요' }));
    await waitFor(() => expect($('#stale-banner')!.textContent).toBe('다시 검증하세요 — 이 묶음을 검증한 뒤 검수 기준이 v3 → v4로 바뀌었습니다. 화면에서 고친 값은 그대로 두고 현재 기준으로 다시 검증합니다.다시 검증'));
    await toSubmit();
    typeWhy('사유');
    fireEvent.click($('#ack6')!);
    expect($('.needs-msg[data-btn="next"]')!.textContent).toBe('검증 뒤 기준이 바뀌었습니다 — [다시 검증] 후 신청하세요');
    expect(nextBtn().disabled).toBe(true);
    fireEvent.click($('#revalidate')!);
    await waitFor(() => expect(toasts()).toContain('현재 기준으로 다시 검증했습니다 — 고친 값은 유지'));
    expect(sentTo(f, 'POST', /\/revalidate$/)[0]!.body).toEqual({ holds: false });
    expect($('#stale-banner')).toBeNull();
    await waitFor(() => expect(nextBtn().disabled).toBe(false));
  });

  it('[F-1073][BH-excel-import-136][BH-excel-import-137] 5단계에서 [다시 검증] — 새 기준으로 다시 나눈 행을 새로 읽어 그리고, 화면에서 고친 값은 유지 · 6단계 요약도 새 분류', async () => {
    const f = setup('tmod', undefined, (x) => {
      x.stale = { what: 'policy', msg: '검증한 뒤 검수 기준이 v3 → v4로 바뀌었습니다' };
      const inner = x.responder;
      x.responder = (url, init) => {
        // 서버의 재분류 — 새 기준에서 1행은 오류로, 4행(고친 값)은 그대로 신규
        if (init.method === 'POST' && /\/revalidate$/.test(url)) x.rows = x.rows.map((r) => (r.n === 1 ? { ...r, st: 'err' as const, rule: 'T-UNKWORD', bad: 'name', why: '미등록 단어(v4)' } : r));
        return inner(url, init);
      };
    });
    const td = await findEl('#grid-body tr[data-n="4"] td[data-f="dom"]');
    td.focus();
    td.textContent = '연월일C8';
    fireEvent.keyDown(td, { key: 'Enter' });
    await waitFor(() => expect($('#grid-body tr[data-n="4"] .badge')!.textContent).toBe('신규'));
    expect(f.rows.find((r) => r.n === 4)!.fixed).toEqual({ dom: '연월일C9' });
    expect($('#grid-body tr[data-n="1"] .badge')!.textContent).toBe('신규');
    fireEvent.click($('#revalidate')!);
    await waitFor(() => expect(toasts()).toContain('현재 기준으로 다시 검증했습니다 — 고친 값은 유지'));
    // 재분류
    await waitFor(() => expect($('#grid-body tr[data-n="1"] .badge')!.textContent).toBe('오류'));
    expect($('#grid-body tr[data-n="1"]')!.textContent).toContain('T-UNKWORD 미등록 단어(v4)');
    await waitFor(() => expect($('#chips [data-f="err"]')!.textContent).toBe('오류 1'));
    // 고친 값 유지 — 칸은 보정 값, 상세 패널에 파일 원본과 보정 값이 함께
    expect($('#grid-body tr[data-n="4"] td[data-f="dom"], #grid-body tr[data-n="4"]')!.textContent).toContain('연월일C8');
    expect($('#grid-body tr[data-n="4"] .badge')!.textContent).toBe('신규');
    fireEvent.click($('#grid-body tr[data-n="4"]')!);
    await waitFor(() => expect($('#pn-row')!.textContent).toContain('연월일C9'));
    expect($('#pn-row')!.textContent).toContain('연월일C8');
    await toSubmit();
    expect(sumRow('신청 대상').cells[1]!.textContent).toBe('2');
    expect(sumRow('신청 대상').cells[2]!.textContent).toBe('3행 산출물제출자명, 5행 프로젝트종료일자');
    expect(sumRow('오류로 제외').cells[2]!.textContent).toBe('2행 산출물승인일자');
  });

  it('[BH-excel-import-136] 다른 사람 묶음 · 조회 전용이면 다시 검증 배너를 띄우지 않는다', async () => {
    setup('tda', undefined, (x) => {
      x.stale = { what: 'dict', msg: '검증한 뒤 사전이 바뀌었습니다' };
    });
    await waitFor(() => expect(banner()).toContain('열람만 할 수 있습니다'));
    expect($('#stale-banner')).toBeNull();
  });

  it('[MS-excel-import-4][BH-excel-import-133] ?verify={아직 반영 안 된 묶음} — ‘아직 반영 완료된 묶음이 아닙니다({단계})’, 행 없음', async () => {
    setup('tmod', '/excel-import?verify=b-7', (f) => (f.state.batch = ready({ status: 'submitted', state: '신청됨', docs: [{ id: 'REQ-2026-0031', step: 'final', title: 't', part: 0, n: 2, sub: { new: 0, chg: 0, pick: 0, conflict: 0, unuse: 0, hold: 0, ex: 0 } }] })));
    await waitFor(() => expect(banner()).toBe('UP-2026-0007는 아직 반영 완료된 묶음이 아닙니다(최종 승인) — 반영본 확인은 최종 승인 뒤에 할 수 있습니다.'));
    expect($('#resume-banner .banner')!.className).toContain('danger');
    expect(onStep()).toBe('5');
    expect($('#grid-body')).toBeNull();
    expect($('#saved')!.textContent).toBe('예시 · 저장 안 함');
  });

  /** 반영본 확인(POST verify) 응답을 끼운다 — calls에 보낸 멱등 키를 남긴다 */
  const withVerify = (status: number, body: unknown, calls: Array<string | null> = [], o: Partial<DictBatch> = {}) => (f: FakeBatches) => {
    f.state.batch = ready({ status: 'submitted', state: '반영됨', docs: [{ id: 'REQ-2026-0031', step: 'done', title: 't', part: 0, n: 12, sub: { new: 0, chg: 0, pick: 0, conflict: 0, unuse: 0, hold: 0, ex: 0 } } as never], ...o });
    const next = f.responder;
    f.responder = (url, init) => {
      if (!new URL(url, 'http://x').pathname.endsWith('/b-7/verify')) return next(url, init);
      calls.push(new Headers(init?.headers).get('idempotency-key'));
      return { status, body };
    };
  };
  const verified = (total: number, diff: number, rows: unknown[] = []) => ({ total, diff, rows, batch: { id: 'b-7', no: 'UP-2026-0007', rev: 3, roundTripAt: diff ? null : '2026-12-11T00:00:00Z' } });

  it('[BH-excel-import-131] ?verify= — 서버가 견준 결과를 보인다: 다르면 다른 행까지, 요청은 한 번', async () => {
    const calls: Array<string | null> = [];
    setup('tmod', '/excel-import?verify=b-7', withVerify(200, verified(12, 1, [{ n: 3, r: 4, itemId: 'T-1', name: '고객번호', fields: [], why: '반영본과 다름 — 사전에 없음' }]), calls));
    await waitFor(() => expect(banner()).toContain('1행이 현재 사전과 다릅니다'));
    expect($('#resume-banner .banner')!.className).toContain('warning');
    expect($('#verify-rows')!.textContent).toBe('4행 고객번호 — 반영본과 다름 — 사전에 없음');
    expect(calls).toHaveLength(1);
    expect(calls[0]).toBeTruthy();
  });
  it('[BH-excel-import-131] ?verify= — 비교할 행이 없으면(409) · 서버 오류면 왕복 완료라고 하지 않는다', async () => {
    setup('tmod', '/excel-import?verify=b-7', withVerify(409, { code: 'CONFLICT_STATE', message: '확인하지 않았습니다', detail: { status: 'submitted', reason: 'noRows' } }));
    await waitFor(() => expect(banner()).toContain('제출 행 상세가 없어 행 단위로 비교할 수 없습니다'));
    cleanup();
    setup('tmod', '/excel-import?verify=b-7', withVerify(500, { code: 'SERVER_INTERNAL', message: '요청을 처리하지 못했습니다. 일시적인 오류입니다. 잠시 후 다시 시도하세요' }, [], { roundTripAt: '2026-11-20T00:00:00Z' }));
    await waitFor(() => expect(banner()).toContain('반영본을 확인하지 못했습니다'));
    expect(banner()).not.toContain('왕복 완료.');
  });
  it('[BH-excel-import-131] ?verify= — 못 보는 행을 빼고 모두 같으면(roundTripAt null) 왕복 완료라고 하지 않는다(T-P3-902)', async () => {
    const r = verified(12, 0);
    setup('tmod', '/excel-import?verify=b-7', withVerify(200, { ...r, batch: { ...r.batch, roundTripAt: null } }));
    await waitFor(() => expect(banner()).toContain('왕복 완료로 기록하지 않았습니다'));
    expect($('#resume-banner .banner')!.className).toContain('warning');
    expect(banner()).not.toContain('→ 왕복 완료');
  });
  it('[BH-excel-import-131] ?verify= 409 — 견줄 행이 없음(noRows)과 반영 완료가 아님을 나눠 알린다(T-P3-902)', async () => {
    const no = (detail: object) => withVerify(409, { code: 'CONFLICT_STATE', message: '확인하지 않았습니다', detail });
    setup('tmod', '/excel-import?verify=b-7', no({ status: 'submitted', reason: 'noRows' }));
    await waitFor(() => expect(banner()).toContain('제출 행 상세가 없어 행 단위로 비교할 수 없습니다'));
    cleanup();
    setup('tmod', '/excel-import?verify=b-7', no({ status: 'ready' }));
    await waitFor(() => expect(banner()).toContain('아직 반영 완료된 묶음이 아닙니다'));
    expect(banner()).not.toContain('제출 행 상세가 없어');
    expect(banner()).not.toContain('최종 승인 완료');
  });
  it('[BH-excel-import-131] 남의 묶음(전체 보기) — 확인을 요청하지 않는다', async () => {
    const calls: Array<string | null> = [];
    setup('tda', '/excel-import?verify=b-7', withVerify(200, verified(12, 0), calls));
    await waitFor(() => expect(banner()).toContain('올린 사람만 할 수 있습니다'));
    expect(calls).toEqual([]);
  });

  it('[MS-excel-import-4] ?verify={반영 완료 · 왕복 완료 기록} — 성공 배너 + 다음 단계 안내', async () => {
    setup('tmod', '/excel-import?verify=b-7', withVerify(200, verified(12, 0)));
    await waitFor(() => expect(banner()).toContain('반영본 재업로드 확인 — UP-2026-0007의 반영본(REQ-2026-0031 반영 12행)을 현재 사전과 칸 단위로 비교했습니다. 12행 모두 동일 → 왕복 완료.'));
    expect($('#resume-banner .banner')!.className).toContain('success');
    expect(banner()).toContain('사전이 준비됐습니다 — 이제 모델을 가져오세요.');
  });

  it('[MS-excel-import-2][TP3106-01] ?step=5 — 5단계 예시로 열고 배너 · 조회 전용, 돌아가 파일을 골라도 올리지 않는다(쓰기 요청 0건)', async () => {
    const f = setup('tmod', '/excel-import?step=5', (x) => (x.state.batch = null));
    await waitFor(() => expect(banner()).toBe('예시 화면 — 주소로 바로 연 결과 화면이라 저장하지 않습니다. 실제 작업은 1단계부터 하세요.'));
    expect(onStep()).toBe('5');
    expect($('#steps [aria-current="step"]')!.textContent).toContain('결과 검토');
    expect($('#ro-banner')).toBeNull();
    expect($('#next')).toBeNull();
    expect($('#saved')!.textContent).toBe('예시 · 저장 안 함');
    fireEvent.click($('#steps button[data-goto="2"]')!);
    await waitFor(() => expect(onStep()).toBe('2'));
    const input = $<HTMLInputElement>('#file-in')!;
    Object.defineProperty(input, 'files', { value: [new File(['x'], '용어.xlsx')], configurable: true });
    fireEvent.change(input);
    await waitFor(() => expect(nextBtn().disabled).toBe(false));
    fireEvent.click(nextBtn());
    await waitFor(() => expect(toasts()).toContain('조회 전용 — 예시 화면이라 저장하지 않습니다'));
    expect(onStep()).toBe('2');
    expect(f.sent.filter((s) => s.method !== 'GET').length).toBe(0);
  });

  it('[TP3106-01] ?step=6도 6단계 예시로 연다(신청 · 바구니 단추 없음)', async () => {
    const f = setup('tmod', '/excel-import?step=6', (x) => (x.state.batch = null));
    await waitFor(() => expect(onStep()).toBe('6'));
    expect($('#to-basket')).toBeNull();
    expect($('#next')).toBeNull();
    expect(f.sent.filter((s) => s.method !== 'GET').length).toBe(0);
  });

  it('[TP3106-02] ?verify={반영 완료} — [반영본 내려받기]는 files/applied를 받는다(반영 전이면 단추 없음)', async () => {
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => 'blob:x');
    const f = setup('tmod', '/excel-import?verify=b-7', (x) => (x.state.batch = ready({ status: 'submitted', state: '반영됨', roundTripAt: '2026-11-20T00:00:00Z', docs: [{ id: 'REQ-2026-0031', step: 'done', title: 't', part: 0, n: 12, sub: { new: 0, chg: 0, pick: 0, conflict: 0, unuse: 0, hold: 0, ex: 0 } }] })));
    fireEvent.click(await findEl('#dl-applied'));
    await waitFor(() => expect(sentTo(f, 'GET', /\/files\/applied$/).length).toBe(1));
    await waitFor(() => expect(toasts()).toContain('내려받았습니다 — 반영된 새 버전 · ID가 들어간 편집용 엑셀'));
  });

  it('[TP3106-02] ?verify={반영 전} — [반영본 내려받기] 없음', async () => {
    setup('tmod', '/excel-import?verify=b-7', (f) => (f.state.batch = ready({ status: 'submitted', state: '신청됨', docs: [{ id: 'REQ-2026-0031', step: 'final', title: 't', part: 0, n: 2, sub: { new: 0, chg: 0, pick: 0, conflict: 0, unuse: 0, hold: 0, ex: 0 } }] })));
    await waitFor(() => expect(banner()).toContain('아직 반영 완료된 묶음이 아닙니다'));
    expect($('#dl-applied')).toBeNull();
  });

  it('[BH-excel-import-122][BH-excel-import-136][TP3106-03] 새 업로드 — 검증을 마치면 주소에 ?resume={묶음}, 신청이 409(기준 바뀜)면 [다시 검증] 배너로 이어진다', async () => {
    const f = setup('tmod', '/excel-import', (x) => (x.state.batch = null));
    f.submitAnswer.push({ status: 409, body: { code: 'DICT_BATCH_CHANGED', message: '신청하지 않았습니다', detail: { what: 'policy', from: 3, to: 4, rows: [] } } });
    fireEvent.click(await findEl('#next'));
    const input = await findEl<HTMLInputElement>('#file-in');
    Object.defineProperty(input, 'files', { value: [new File(['x'], '요구사항관리_용어_2차.xlsx')], configurable: true });
    fireEvent.change(input);
    await waitFor(() => expect(nextBtn().disabled).toBe(false));
    fireEvent.click(nextBtn());
    await waitFor(() => expect(onStep()).toBe('3'));
    await findEl('#map-body tr');
    fireEvent.click(nextBtn());
    await waitFor(() => expect(onStep()).toBe('5'), { timeout: 4000 });
    await waitFor(() => expect(loc()).toBe(`/excel-import?resume=${f.state.batch!.id}`));
    expect($('#stale-banner')).toBeNull();
    await waitFor(() => expect(nextBtn().disabled).toBe(false));
    fireEvent.click(nextBtn());
    await waitFor(() => expect(onStep()).toBe('6'));
    await findEl('#sum6 tr');
    fireEvent.click($('#ack6')!);
    typeWhy('사유');
    await waitFor(() => expect(nextBtn().disabled).toBe(false));
    fireEvent.click(nextBtn());
    await waitFor(() => expect(toasts()).toContain('검증한 뒤 검수 기준이 v3 → v4로 바뀌었습니다'));
    expect($('#stale-banner')!.textContent).toContain('이 묶음을 검증한 뒤 검수 기준이 v3 → v4로 바뀌었습니다');
    fireEvent.click($('#revalidate')!);
    await waitFor(() => expect(toasts()).toContain('현재 기준으로 다시 검증했습니다 — 고친 값은 유지'));
    expect(sentTo(f, 'POST', /\/revalidate$/).length).toBe(1);
    expect($('#stale-banner')).toBeNull();
  });

  it('[MS-excel-import-1][BH-excel-import-135] 사전 신청 권한 없는 역할(감리)이 새 업로드로 열면 조회 전용 배너 + [업로드 이력], 들어온 길 배너는 없음', async () => {
    setup('taud', '/excel-import', (x) => (x.state.batch = null));
    const ban = await findEl('#ro-banner');
    expect(ban.textContent).toContain('조회 전용 — 시험 감리님 역할은 사전 신청 권한이 없어 검증 결과 보기까지만 할 수 있습니다. 파일을 올려 오류를 확인하고 가이드를 내려받을 수는 있지만, 고치기와 신청은 할 수 없습니다. 신청은 DA·모델러에게 요청하세요.');
    expect(ban.querySelector('a[href="/uploads"]')).not.toBeNull();
    expect($('#resume-banner')).toBeNull();
    expect(onStep()).toBe('1');
  });
});
