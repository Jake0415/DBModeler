// @vitest-environment jsdom
// DB 카탈로그 C2(T-P5-206) — 탭 ④ 모델 비교 · ⑤ 표준 준수 · 원천 관리 제외 규칙 · 주소 basis · mf · cf. 기대 = 목업 db-catalog.html drawMatch · drawConform · srcPanel.
// 계약 조각 모양의 가짜 서버(db-catalog-server — 계약 예시 숫자)로 실제 앱을 그린다. 실제 서버 계산은 E2E(e2e/behaviors/p5-206-db-catalog-c2.spec.ts).
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONFORM, MATCH, TABLES, fakeDbcat, src, trow } from './db-catalog-server';
import { renderApp } from './render';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const $$ = (s: string, root: ParentNode = document) => [...root.querySelectorAll<HTMLElement>(s)];
const text = (s: string) => $(s)?.textContent ?? '';
const toasts = () => text('#toasts');
const loc = () => screen.getByTestId('location').textContent ?? '';
const q = () => new URLSearchParams(loc().split('?')[1] ?? '');
const click = (s: string) => fireEvent.click($(s)!);
const rows = (s: string) => $$(`${s} tbody tr`).map((r) => $$('td', r).map((d) => d.textContent?.trim()));
const chip = (name: string) => $$('#dc-pane .chip').find((c) => c.textContent?.startsWith(name))!;
const mReady = () => waitFor(() => expect($('#dc-msum')).toBeTruthy());
const cReady = () => waitFor(() => expect($('#dc-csum')).toBeTruthy());
/** 볼 권한 403 — 목업 db-catalog.html 95~97: 페이지 본문(탭 목록 포함) · 머리 도구를 숨기고 페이지 접근 거부 화면(TP5206-02) */
const pageGated = () => {
  expect(text('#dc-gate .caption')).toBe('역할이 있는 계정(모델러 · DA · 기관 담당자 · Admin · 감리)이 조회 범위 안의 시스템만 봅니다. 필요하면 Admin에게 요청하세요.');
  for (const id of ['#dc-body', '#dc-tabs', '#dc-pane', '#dc-src', '#dc-srcmgr', '#dc-back', '.page-header .actions']) expect($(id), id).toBeNull();
};

beforeEach(() => {
  localStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('④ 모델 비교', () => {
  it('[BH-db-catalog-043] 탭 열기 — 판 고르기(최신) · 기준 모델(확정본 기본 · 작업본) · 두 내려받기 · 요약(일치율 · 일치/대상 · 다름 · 모델에만 · DB에만 · 제외) · 비교 기준 줄', async () => {
    const s = fakeDbcat('tda2');
    renderApp('/db-catalog?system=RQMS&tab=match', s.responder);
    await mReady();
    expect($<HTMLSelectElement>('#dc-snap')!.value).toBe('CAT-RQMS-OP-2');
    expect($$('#dc-snap option')[0]!.textContent).toMatch(/^CAT-RQMS-OP-2 · .* \(최신\)$/);
    expect($$('#dc-basis option').map((o) => o.textContent)).toEqual(['확정본', '작업본']);
    expect($<HTMLSelectElement>('#dc-basis')!.value).toBe('conf');
    expect(text('#dc-mcsv')).toBe('결과 내려받기');
    expect(text('#dc-alter')).toBe('ALTER 초안 내려받기');
    expect(text('#dc-mrate')).toBe('56.7%');
    const kpi = text('#dc-msum .dc-kpi');
    for (const t of ['일치율', '17/ 30 컬럼 일치', '2다름', '1모델에만', '1DB에만', '제외 컬럼 4 (테이블 1 · 뷰 1)']) expect(kpi).toContain(t);
    expect(text('#dc-mused')).toBe(
      '판 CAT-RQMS-OP-2 ↔ 요구사항 v3 확정본 · 짝 = 물리 테이블명 · 컬럼명(대소문자 무시) · 비교 = 타입 · 길이 · 소수점 · NULL · PK · FK (단위는 모델에 없어 보지 않음)',
    );
    expect(s.sent.find((x) => x.path === '/api/v1/dbcat/snapshots/CAT-RQMS-OP-2/match')?.query.get('basis')).toBe('conf');
    expect(text('#dc-pane')).toContain('접속 수집(서버가 직접 조회)은 다음 단계(C4)에서 열립니다.');
  });

  it('[BH-db-catalog-044] 다른 항목 배지 — 길이 · 타입(단위는 보지 않음), 모델 · DB 타입 글 그대로', async () => {
    renderApp('/db-catalog?system=RQMS&tab=match&mf=diff', fakeDbcat('tda2').responder);
    await mReady();
    const r = rows('#dc-mrows');
    expect(r).toEqual([
      ['요구사항', 'RQRM_D', 'DEMND_MATER_NM', '다름', 'VARCHAR2(100)', 'VARCHAR2(200 BYTE)', '길이'],
      ['요구사항', 'RQRM_D', 'DEMND_MATER_CN', '다름', 'VARCHAR2(1000)', 'CLOB', '타입 길이'],
    ]);
    expect($$('#dc-mrows tbody tr:first-child .badge.b-warning').map((b) => b.textContent)).toEqual(['다름', '길이']);
  });

  it('[BH-db-catalog-045] 업무 영역 표 — 영역(버전) · 테이블 · 컬럼 · 일치 · 일치율, 마지막 줄 ‘영역 미배정 — DB에만 있는 테이블’', async () => {
    renderApp('/db-catalog?system=RQMS&tab=match', fakeDbcat('tda2').responder);
    await mReady();
    expect($$('#dc-areas thead th').map((t) => t.textContent)).toEqual(['업무 영역', '테이블', '컬럼', '일치', '일치율']);
    expect(rows('#dc-areas')).toEqual([
      ['요구사항 v3', '4', '29', '17', '58.6%'],
      ['영역 미배정 DB에만 있는 테이블', '1', '1', '0', '0.0%'],
    ]);
  });

  it('[BH-db-catalog-046] 칩 · 찾기 — 거르고 건수 표시, 주소 mf · mq, 맞는 것이 없으면 안내 + [필터 지우기]', async () => {
    // 판 테이블에 CD_M이 있어야 ‘DB에만 있는 테이블’ 후보가 된다(C3 §3-1 — 후보는 판 테이블 목록으로 계산)
    renderApp('/db-catalog?system=RQMS&tab=match', fakeDbcat('tda2', { tables: [...TABLES, trow({ t: 'CD_M', cm: '코드', cols: 1 })] }).responder);
    await mReady();
    expect($$('#dc-pane .chip').map((c) => c.textContent)).toEqual(['전체 7', '다름 2', '모델에만 1', 'DB에만 1', '일치 2', '제외 1']);
    expect(text('#dc-mlh')).toBe('7개 · 컬럼 단위');
    fireEvent.click(chip('DB에만'));
    await waitFor(() => expect(q().get('mf')).toBe('db'));
    expect(chip('DB에만').getAttribute('aria-pressed')).toBe('true');
    expect(text('#dc-mlh')).toBe('7개 중 1개 · 컬럼 단위');
    // DB에만 있는 테이블(영역 미배정) 행 — 가져올 수 있는 줄은 위 상자 안내(C3 — 목업 db-catalog.html 215행)
    await waitFor(() => expect(rows('#dc-mrows')).toEqual([['영역 미배정', 'CD_M', 'CD', 'DB에만', '없음', 'VARCHAR2(20 BYTE)', '위 ‘DB에만 있는 테이블’에서 모델로 가져올 수 있음']]));
    fireEvent.change($('#dc-mq')!, { target: { value: 'rq_' } });
    await waitFor(() => expect(q().get('mq')).toBe('rq_'));
    expect(text('#dc-mrows')).toContain('조건에 맞는 컬럼이 없습니다');
    click('[data-mclr]');
    await waitFor(() => expect([q().get('mf'), q().get('mq')]).toEqual([null, null]));
    expect($<HTMLInputElement>('#dc-mq')!.value).toBe('');
    expect(rows('#dc-mrows')).toHaveLength(7);
  });

  it('[BH-db-catalog-047] [기준 모델] 작업본 — 다시 계산(주소 basis=work) · 확정본에서 뺀 영역 · 두 영역 같은 테이블 · 여러 스키마 안내, 실제 기준 글 표시', async () => {
    const s = fakeDbcat('tda2');
    renderApp('/db-catalog?system=RQMS&tab=match', s.responder);
    await mReady();
    const pane = text('#dc-msum');
    expect(pane).toContain('확정본이 없어 뺀 업무 영역: 위험관리 — [기준 모델]을 작업본으로 바꾸면 함께 비교합니다');
    expect(pane).toContain('같은 물리 테이블이 두 업무 영역에 있어 앞 영역으로 비교: CM_USER — ‘요구사항’로 비교, ‘공통’ 것은 뺌');
    expect(pane).toContain('같은 이름의 테이블이 여러 스키마에 있어 원천의 첫 스키마와 짝지음(나머지는 DB에만): RQMS2.RQRM_M');
    fireEvent.change($('#dc-basis')!, { target: { value: 'work' } });
    await waitFor(() => expect(q().get('basis')).toBe('work'));
    await waitFor(() => expect(text('#dc-mrate')).toBe('60.0%'));
    // C3: DB에만 있는 테이블 후보가 두 기준을 함께 보므로 작업본 요청이 겹칠 수 있다 — 기준 바꾸기 뒤 작업본으로 다시 계산했는지만 본다
    expect([...new Set(s.sent.filter((x) => x.path.endsWith('/match')).map((x) => x.query.get('basis')))]).toEqual(['conf', 'work']);
    expect(text('#dc-mused')).toContain('요구사항 v4 작업본');
    expect(text('#dc-msum')).not.toContain('확정본이 없어 뺀 업무 영역');
    // 다른 탭으로 옮기면 주소에서 basis가 빠진다(목업 urlSync)
    click('#dt-conform');
    await waitFor(() => expect(q().get('tab')).toBe('conform'));
    expect(q().get('basis')).toBeNull();
  });

  it('[BH-db-catalog-048] 제외 규칙 줄 — Admin은 [바꾸기](원천 관리 패널 · 패턴 칸 포커스), 다른 역할은 ‘(Admin이 원천 관리에서 바꿉니다)’, 제외 행은 구분 ‘제외’ + 사유', async () => {
    const a = fakeDbcat('tadm');
    renderApp('/db-catalog?system=RQMS&tab=match', a.responder);
    await mReady();
    expect(text('#dc-exline')).toBe('비교 제외 규칙 — 테이블 *_BAK, *_TMP, TMP_*, *_YYYYMMDD · 시스템 컬럼 REG_DT, REGR_ID, MDFCN_DT, MDFR_ID · 뷰 제외 바꾸기');
    expect($('#dc-exline .badge')).toBeNull();
    click('#dc-exedit');
    await waitFor(() => expect(document.activeElement?.id).toBe('sf-ext'));
    expect($<HTMLInputElement>('#sf-ext')!.value).toBe('');
    cleanup();
    renderApp('/db-catalog?system=RQMS&tab=match&mf=ex', fakeDbcat('tda2').responder);
    await mReady();
    expect(text('#dc-exline')).toContain('뷰 제외 (Admin이 원천 관리에서 바꿉니다)');
    expect($('#dc-exedit')).toBeNull();
    expect(rows('#dc-mrows')).toEqual([['요구사항', 'RQRM_M', 'REG_DT', '제외', 'DATE', 'DATE', '시스템 컬럼']]);
  });

  it('[BH-db-catalog-048] 기본값과 다르면 ‘기본값과 다름’ 배지, 사용 중지 시스템이면 [바꾸기] 흐리게 + 이유', async () => {
    const s = fakeDbcat('tadm', { life: { RQMS: 'off' } });
    s.st.ex = { tables: ['*_OLD'], cols: [], views: false };
    renderApp('/db-catalog?system=RQMS&tab=match', s.responder);
    await mReady();
    expect(text('#dc-exline')).toContain('비교 제외 규칙 — 테이블 *_OLD · 시스템 컬럼 없음 · 뷰 포함 기본값과 다름');
    expect($('#dc-exline .badge.b-warning')?.textContent).toBe('기본값과 다름');
    expect($('#dc-exedit')?.getAttribute('aria-disabled')).toBe('true');
    expect(text('#dc-exedit-why')).toBe('사용 중지한 시스템입니다 — 수집 · 원천 변경을 할 수 없습니다');
    click('#dc-exedit');
    await waitFor(() => expect(toasts()).toContain('사용 중지한 시스템입니다'));
    expect($('#sf-ext')).toBeNull();
  });

  it('[BH-db-catalog-049][BH-db-catalog-050] [결과 내려받기] · [ALTER 초안 내려받기] — 서버 파일(기준 basis) · 이름 · 토스트', async () => {
    const s = fakeDbcat('tda2');
    const a = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    renderApp('/db-catalog?system=RQMS&tab=match&basis=work', s.responder);
    await mReady();
    click('#dc-mcsv');
    await waitFor(() => expect(toasts()).toContain('모델-DB 일치 검증 결과(CSV)를 내려받았습니다 — 엑셀에서 열 수 있습니다'));
    const csv = s.sent.find((x) => x.path === '/api/v1/dbcat/snapshots/CAT-RQMS-OP-2/match/export')!;
    expect(csv.query.get('basis')).toBe('work');
    expect((a.mock.contexts[0] as HTMLAnchorElement).download).toBe('neodb-model-db-match-CAT-RQMS-OP-2-work.csv');
    click('#dc-alter');
    await waitFor(() => expect(toasts()).toContain('ALTER 초안을 내려받았습니다 — DBA가 검토한 뒤 실행하세요(지우는 문장은 주석)'));
    expect(s.sent.find((x) => x.path === '/api/v1/dbcat/snapshots/CAT-RQMS-OP-2/alter')!.query.get('basis')).toBe('work');
    expect((a.mock.contexts[1] as HTMLAnchorElement).download).toBe('neodb-alter-CAT-RQMS-OP-2.sql');
  });

  it('[BH-db-catalog-049] 내려받기 403(권한 회수 · 결재 사본 열람 회수 — C2X-01)이면 서버 응답대로 ‘권한이 바뀌어 …’, 파일 없음', async () => {
    const s = fakeDbcat('tda2');
    const a = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    s.queue['GET /api/v1/dbcat/snapshots/CAT-RQMS-OP-2/match/export'] = [{ status: 403, body: { code: 'FORBIDDEN', message: '권한이 없습니다' } }];
    renderApp('/db-catalog?system=RQMS&tab=match', s.responder);
    await mReady();
    click('#dc-mcsv');
    await waitFor(() => expect(toasts()).toContain('권한이 바뀌어 이 작업을 할 수 없습니다 — 화면을 새로 고치세요'));
    expect(a).not.toHaveBeenCalled();
  });

  it('[BH-db-catalog-049][TP5206-02] 내려받기 403 뒤 비교 결과를 다시 받아 403이면 탭 · 도구 모음 대신 ‘DB 카탈로그를 볼 권한이 없습니다’', async () => {
    const s = fakeDbcat('tda2');
    const a = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    renderApp('/db-catalog?system=RQMS&tab=match', s.responder);
    await mReady();
    const deny = { status: 403, body: { code: 'FORBIDDEN', message: '권한이 없습니다' } };
    s.queue['GET /api/v1/dbcat/snapshots/CAT-RQMS-OP-2/match/export'] = [deny];
    s.queue['GET /api/v1/dbcat/snapshots/CAT-RQMS-OP-2/match'] = [deny];
    click('#dc-mcsv');
    await waitFor(() => expect(toasts()).toContain('권한이 바뀌어 이 작업을 할 수 없습니다 — 화면을 새로 고치세요'));
    await waitFor(() => expect(text('#dc-gate')).toBe('DB 카탈로그를 볼 권한이 없습니다역할이 있는 계정(모델러 · DA · 기관 담당자 · Admin · 감리)이 조회 범위 안의 시스템만 봅니다. 필요하면 Admin에게 요청하세요.'));
    pageGated();
    for (const id of ['#dc-snap', '#dc-basis', '#dc-mcsv', '#dc-alter', '#dc-msum', '#dc-mrows']) expect($(id), id).toBeNull();
    expect(a).not.toHaveBeenCalled();
  });

  it('[BH-db-catalog-049][TP5206-02] 내려받기 403이 결재 사본 열람 제한(detail.reason=snapshot — C2X-01)이고 다시 받은 결과가 열리면 탭 · 결과는 그대로, 알림만', async () => {
    const s = fakeDbcat('tda2');
    const a = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    renderApp('/db-catalog?system=RQMS&tab=match', s.responder);
    await mReady();
    s.queue['GET /api/v1/dbcat/snapshots/CAT-RQMS-OP-2/match/export'] = [{ status: 403, body: { code: 'FORBIDDEN', message: '이 제출 사본을 열람할 권한이 없습니다', detail: { reason: 'snapshot' } } }];
    click('#dc-mcsv');
    await waitFor(() => expect(toasts()).toContain('권한이 바뀌어 이 작업을 할 수 없습니다 — 화면을 새로 고치세요'));
    await mReady();
    expect($('#dc-gate')).toBeNull();
    for (const id of ['#dc-tabs', '#dc-src', '#dc-snap', '#dc-mcsv', '#dc-mrows']) expect($(id), id).toBeTruthy();
    expect(a).not.toHaveBeenCalled();
  });

  it('[BH-db-catalog-043][TP5206-02] 비교 결과 조회가 열람 제한 403(detail.reason=snapshot)이면 페이지는 그대로 · 탭 안에 서버 안내', async () => {
    const s = fakeDbcat('tda2');
    s.queue['GET /api/v1/dbcat/snapshots/CAT-RQMS-OP-2/match'] = [{ status: 403, body: { code: 'FORBIDDEN', message: '이 제출 사본을 열람할 권한이 없습니다', detail: { reason: 'snapshot' } } }];
    renderApp('/db-catalog?system=RQMS&tab=match', s.responder);
    await waitFor(() => expect(text('#dc-pane #dc-deny .et')).toBe('이 제출 사본을 열람할 권한이 없습니다'));
    expect($('#dc-gate')).toBeNull();
    for (const id of ['#dc-tabs', '#dc-src', '#dc-back']) expect($(id), id).toBeTruthy();
    expect(text('#dc-pane')).not.toContain('DB 카탈로그를 볼 권한이 없습니다');
  });

  it('[BH-db-catalog-043][TP5206-02] 비교 결과 조회가 403(카탈로그 접근 거부)이면 탭 · 도구 모음 대신 전용 안내', async () => {
    const s = fakeDbcat('tda2');
    s.queue['GET /api/v1/dbcat/snapshots/CAT-RQMS-OP-2/match'] = [{ status: 403, body: { code: 'FORBIDDEN', message: '권한이 없습니다' } }];
    renderApp('/db-catalog?system=RQMS&tab=match', s.responder);
    await waitFor(() => expect(text('#dc-gate .et')).toBe('DB 카탈로그를 볼 권한이 없습니다'));
    pageGated();
    for (const id of ['#dc-snap', '#dc-basis', '#dc-mcsv', '#dc-alter']) expect($(id), id).toBeNull();
    expect(text('#dc-pane')).not.toContain('불러오지 못했습니다');
  });

  it('[BH-db-catalog-043] 비교 결과를 못 받으면(서버 오류) 안내 + [다시 시도]', async () => {
    const s = fakeDbcat('tda2');
    s.queue['GET /api/v1/dbcat/snapshots/CAT-RQMS-OP-2/match'] = [{ status: 500, body: { code: 'SERVER_INTERNAL', message: '서버 오류' } }];
    renderApp('/db-catalog?system=RQMS&tab=match', s.responder);
    await waitFor(() => expect(text('#dc-pane')).toContain('모델 비교 결과을(를) 불러오지 못했습니다'));
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    await mReady();
    expect(text('#dc-mrate')).toBe('56.7%');
  });
});

describe('⑤ 표준 준수', () => {
  it('[BH-db-catalog-051][TP5206-02] 준수 결과 조회가 403이면 탭 · 도구 모음 대신 ‘DB 카탈로그를 볼 권한이 없습니다’', async () => {
    const s = fakeDbcat('tda2');
    s.queue['GET /api/v1/dbcat/snapshots/CAT-RQMS-OP-2/conform'] = [{ status: 403, body: { code: 'FORBIDDEN', message: '권한이 없습니다' } }];
    renderApp('/db-catalog?system=RQMS&tab=conform', s.responder);
    await waitFor(() => expect(text('#dc-gate .et')).toBe('DB 카탈로그를 볼 권한이 없습니다'));
    pageGated();
    for (const id of ['#dc-snap', '#dc-ccsv', '#dc-csum']) expect($(id), id).toBeNull();
  });

  it('[BH-db-catalog-051][TP5206-02] 준수 결과 조회가 범위 밖 403(FORBIDDEN_SCOPE)이어도 페이지 차단', async () => {
    const s = fakeDbcat('tda2');
    s.queue['GET /api/v1/dbcat/snapshots/CAT-RQMS-OP-2/conform'] = [{ status: 403, body: { code: 'FORBIDDEN_SCOPE', message: '조회 범위 밖입니다' } }];
    renderApp('/db-catalog?system=RQMS&tab=conform', s.responder);
    await waitFor(() => expect(text('#dc-gate .et')).toBe('DB 카탈로그를 볼 권한이 없습니다'));
    pageGated();
  });

  it('[BH-db-catalog-051] 탭 열기 — 판 고르기 · [결과 내려받기], 요약(전체 사전 기준 % + 표준 n / 판정 n · 그중 공통표준 % · 제외), 판정 설명', async () => {
    renderApp('/db-catalog?system=RQMS&tab=conform', fakeDbcat('tda2').responder);
    await cReady();
    expect($<HTMLSelectElement>('#dc-snap')!.value).toBe('CAT-RQMS-OP-2');
    expect(text('#dc-ccsv')).toBe('결과 내려받기');
    expect(text('#dc-crate')).toBe('30.4%');
    expect(text('#dc-csum .dc-kpi')).toContain('전체 사전 기준(공통 + 기관) 표준 7 / 판정 23');
    expect(text('#dc-ccommon')).toBe('그중 공통표준 8.7% 표준 2 / 판정 23');
    expect(text('#dc-csum .dc-kpi')).toContain('제외 1');
    expect(text('#dc-csum')).toContain('모델이 없어도 판만으로 진단합니다.');
    expect(text('#dc-csum')).toContain('제외 규칙은 모델 비교와 같습니다(테이블 패턴 · 시스템 컬럼 · 뷰).');
  });

  it('[BH-db-catalog-052] 컬럼 판정 — 표준(코멘트 일치) · 도메인 다름(도메인 타입) · 용어 미등록(신청 후보) · 단어 미등록(없는 단어) · 제외', async () => {
    renderApp('/db-catalog?system=RQMS&tab=conform', fakeDbcat('tda2').responder);
    await cReady();
    expect($$('#dc-crows thead th').map((t) => t.textContent)).toEqual(['테이블', '컬럼', 'DB 타입', '판정', '표준 용어 · 도메인 타입', '단서 · 없는 단어']);
    expect(rows('#dc-crows')).toEqual([
      ['EMP_M', 'EMP_NM', 'VARCHAR2(20 BYTE)', '표준', '사원명 공통 · VARCHAR2(100)', '코멘트 ‘사원명’ 코멘트 일치'],
      ['EMP_M', 'EMP_NO', 'NUMBER(6)', '도메인 다름', '사원번호 기관 · VARCHAR2(20)', ''],
      ['EMP_M', 'DEPT_NM', 'VARCHAR2(20 BYTE)', '용어 미등록', '단어는 모두 표준 — 용어로 신청할 후보', '코멘트 ‘부서 이름’'],
      ['PRJ_M', 'PRJ_CD', 'VARCHAR2(20 BYTE)', '단어 미등록', '', '없는 단어 PRJ'],
      ['PRJ_M', 'REG_DT', 'DATE', '제외', '시스템 컬럼', ''],
    ]);
    expect($('#dc-crows .badge.b-danger')?.textContent).toBe('단어 미등록');
  });

  it('[BH-db-catalog-053] 판정 칩 + 건수 · 찾기(코멘트 포함) — 주소 cf · cq, [결과 내려받기] neodb-db-conform-<판>.csv', async () => {
    const s = fakeDbcat('tda2');
    const a = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    renderApp('/db-catalog?system=RQMS&tab=conform', s.responder);
    await cReady();
    expect($$('#dc-pane .chip').map((c) => c.textContent)).toEqual(['전체 5', '표준 7', '도메인 다름 1', '용어 미등록 1', '단어 미등록 1', '제외 1']);
    fireEvent.click(chip('도메인 다름'));
    await waitFor(() => expect(q().get('cf')).toBe('dom'));
    expect(rows('#dc-crows').map((r) => r[1])).toEqual(['EMP_NO']);
    expect(text('#dc-clh')).toBe('5개 중 1개 · 판 CAT-RQMS-OP-2 기준');
    fireEvent.click(chip('전체'));
    fireEvent.change($('#dc-cq')!, { target: { value: '부서' } });
    await waitFor(() => expect(q().get('cq')).toBe('부서'));
    expect(rows('#dc-crows').map((r) => r[1])).toEqual(['DEPT_NM']);
    fireEvent.change($('#dc-cq')!, { target: { value: 'zzz' } });
    await waitFor(() => expect(text('#dc-crows')).toContain('조건에 맞는 컬럼이 없습니다'));
    click('[data-cclr]');
    await waitFor(() => expect(q().get('cq')).toBeNull());
    click('#dc-ccsv');
    await waitFor(() => expect(toasts()).toContain('DB 표준 준수 진단 결과(CSV)를 내려받았습니다 — 엑셀에서 열 수 있습니다'));
    expect(s.sent.some((x) => x.path === '/api/v1/dbcat/snapshots/CAT-RQMS-OP-2/conform/export')).toBe(true);
    expect((a.mock.contexts[0] as HTMLAnchorElement).download).toBe('neodb-db-conform-CAT-RQMS-OP-2.csv');
    expect(CONFORM.rows).toHaveLength(5);
  });
});

describe('판 없음 · 주소 상태', () => {
  it.each(['match', 'conform'] as const)('[BH-db-catalog-054] 판이 없는 원천(%s) — ‘아직 수집한 판이 없습니다 — …’ + [수집으로], 비교 · 준수를 부르지 않음', async (tab) => {
    const s = fakeDbcat('tda2', { sources: { RQMS: [src({ id: 'SRC-RQMS-OP' })], ERP: [] }, snaps: {} });
    renderApp(`/db-catalog?system=RQMS&tab=${tab}`, s.responder);
    await waitFor(() => expect(text('#dc-pane')).toContain('아직 수집한 판이 없습니다'));
    expect(text('#dc-pane')).toContain('판을 저장하면 모델과 비교하고 DB 기준 표준 준수를 진단할 수 있습니다.');
    fireEvent.click(screen.getByRole('button', { name: '수집으로' }));
    await waitFor(() => expect(q().get('tab')).toBe('collect'));
    expect(s.sent.some((x) => /\/(match|conform)/.test(x.path))).toBe(false);
  });

  it('[MS-db-catalog-8] 주소 basis=work&mf=diff로 열면 같은 화면 — 기준 작업본 · 칩 다름 · 다른 행만', async () => {
    renderApp('/db-catalog?system=RQMS&tab=match&basis=work&mf=diff&mq=demnd', fakeDbcat('tda2').responder);
    await mReady();
    expect($<HTMLSelectElement>('#dc-basis')!.value).toBe('work');
    expect(chip('다름').getAttribute('aria-pressed')).toBe('true');
    expect($<HTMLInputElement>('#dc-mq')!.value).toBe('demnd');
    expect(rows('#dc-mrows').map((r) => r[2])).toEqual(['DEMND_MATER_NM', 'DEMND_MATER_CN']);
    expect([q().get('basis'), q().get('mf'), q().get('mq')]).toEqual(['work', 'diff', 'demnd']);
  });

  it('[MS-db-catalog-9] 주소 cf=word로 열면 단어 미등록만 — 모르는 값(mf=xx)은 무시', async () => {
    renderApp('/db-catalog?system=RQMS&tab=conform&cf=word&mf=xx', fakeDbcat('tda2').responder);
    await cReady();
    expect(chip('단어 미등록').getAttribute('aria-pressed')).toBe('true');
    expect(rows('#dc-crows').map((r) => r[1])).toEqual(['PRJ_CD']);
    await waitFor(() => expect(q().get('mf')).toBeNull());
    expect(MATCH.rows).toHaveLength(7);
  });
});

describe('원천 관리 — 비교 제외 규칙(BH-db-catalog-055)', () => {
  const openEdit = async (s: ReturnType<typeof fakeDbcat>) => {
    renderApp('/db-catalog?system=RQMS', s.responder);
    await waitFor(() => expect($('#dc-srcmgr')).toBeTruthy());
    click('#dc-srcmgr');
    await waitFor(() => expect($('#sf-ext')).toBeTruthy());
  };

  it('[BH-db-catalog-055] Admin이 패턴 · 시스템 컬럼 · 뷰를 바꿔 [저장] — 다듬은 규칙을 If-Match로 저장(원천 변경 요청 없음) · 토스트 ‘비교 제외 규칙을 바꿨습니다 — 감사 로그에 남았습니다’', async () => {
    const s = fakeDbcat('tadm', { sources: { RQMS: [src({ id: 'SRC-RQMS-OP', snapCount: 2, rev: 3, ex: { tables: ['*_BAK'], cols: ['REG_DT'], views: true } })], ERP: [] } });
    await openEdit(s);
    expect([$<HTMLInputElement>('#sf-ext')!.value, $<HTMLInputElement>('#sf-exc')!.value, $<HTMLInputElement>('#sf-exv')!.checked]).toEqual(['*_BAK', 'REG_DT', true]);
    fireEvent.change($('#sf-ext')!, { target: { value: ' *_bak, tmp_* ,*_BAK' } });
    fireEvent.change($('#sf-exc')!, { target: { value: 'reg_dt, MDFR_ID' } });
    fireEvent.click($('#sf-exv')!);
    click('#sf-save');
    await waitFor(() => expect(toasts()).toContain('비교 제외 규칙을 바꿨습니다 — 감사 로그에 남았습니다'));
    const put = s.sent.find((x) => x.path === '/api/v1/dbcat/sources/SRC-RQMS-OP/exclusions')!;
    expect(put.method).toBe('PUT');
    expect(put.headers.get('if-match')).toBe('3');
    expect(put.body).toEqual({ tables: ['*_BAK', 'TMP_*'], cols: ['REG_DT', 'MDFR_ID'], views: false });
    // 스키마 · 상태가 그대로면 원천 변경(PATCH · stop · resume)은 부르지 않는다
    expect(s.sent.filter((x) => x.method !== 'GET' && x.path !== put.path)).toEqual([]);
    expect($('#sf-ext')).toBeNull();
  });

  it('[BH-db-catalog-055] 패턴에 영문 · 숫자 · _ $ # * 외 글자가 있으면 폼 오류 · 저장 안 함', async () => {
    const s = fakeDbcat('tadm');
    await openEdit(s);
    fireEvent.change($('#sf-ext')!, { target: { value: '*_BAK, 임시-*' } });
    click('#sf-save');
    await waitFor(() => expect(text('#sf-err')).toBe('테이블 패턴은 영문 · 숫자 · _ $ # 와 * 만 씁니다 — 임시-*'));
    fireEvent.change($('#sf-ext')!, { target: { value: '' } });
    fireEvent.change($('#sf-exc')!, { target: { value: 'REG.DT' } });
    click('#sf-save');
    await waitFor(() => expect(text('#sf-err')).toBe('시스템 컬럼은 이름을 그대로 씁니다(영문 · 숫자 · _ $ #) — REG.DT'));
    expect(s.sent.some((x) => x.method !== 'GET')).toBe(false);
  });

  it('[BH-db-catalog-055] 스키마와 제외 규칙을 함께 바꾸면 둘 다 저장 · ‘원천과 비교 제외 규칙을 저장했습니다’, 제외 규칙만 실패하면 ‘스키마 · 상태는 저장했지만 …’', async () => {
    const s = fakeDbcat('tadm');
    await openEdit(s);
    fireEvent.change($('#sf-sch')!, { target: { value: 'RQMS, RQMS2' } });
    fireEvent.change($('#sf-ext')!, { target: { value: '*_OLD' } });
    click('#sf-save');
    await waitFor(() => expect(toasts()).toContain('원천과 비교 제외 규칙을 저장했습니다 — 감사 로그에 남았습니다'));
    const w = s.sent.filter((x) => x.method !== 'GET');
    expect(w.map((x) => `${x.method} ${x.path} ${x.headers.get('if-match')}`)).toEqual(['PATCH /api/v1/dbcat/sources/SRC-RQMS-OP 1', 'PUT /api/v1/dbcat/sources/SRC-RQMS-OP/exclusions 2']);
    cleanup();
    const f = fakeDbcat('tadm');
    f.queue['PUT /api/v1/dbcat/sources/SRC-RQMS-OP/exclusions'] = [{ status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: '그사이 바뀌었습니다' } }];
    await openEdit(f);
    fireEvent.change($('#sf-sch')!, { target: { value: 'RQMS, RQMS2' } });
    fireEvent.change($('#sf-ext')!, { target: { value: '*_OLD' } });
    click('#sf-save');
    await waitFor(() => expect(text('#sf-err')).toBe('스키마 · 상태는 저장했지만 그사이 다른 사람이 원천을 바꿨습니다 — 원천 관리를 다시 열어 확인하세요'));
    expect($('#sf-ext')).toBeTruthy();
  });

  it('[BH-db-catalog-055] 제외 규칙만 바꿔 서버가 거절(409 쓰기 잠금)하면 서버 이유 알림, 아무것도 안 바꾸면 ‘바뀐 것이 없습니다’', async () => {
    const s = fakeDbcat('tadm');
    s.queue['PUT /api/v1/dbcat/sources/SRC-RQMS-OP/exclusions'] = [{ status: 409, body: { code: 'DBCAT_WRITE_LOCKED', message: '잠김', detail: { reason: 'sys_off', why: '사용 중지한 시스템입니다 — 수집 · 원천 변경을 할 수 없습니다' } } }];
    await openEdit(s);
    fireEvent.change($('#sf-ext')!, { target: { value: '*_OLD' } });
    click('#sf-save');
    await waitFor(() => expect(toasts()).toContain('사용 중지한 시스템입니다 — 수집 · 원천 변경을 할 수 없습니다'));
    fireEvent.change($('#sf-ext')!, { target: { value: '' } });
    click('#sf-save');
    await waitFor(() => expect(toasts()).toContain('바뀐 것이 없습니다'));
  });

  it('[BH-db-catalog-055] 사용 중지 시스템이면 제외 규칙 칸 · 뷰 체크가 흐림(입력 막힘)', async () => {
    const s = fakeDbcat('tadm', { life: { RQMS: 'off' } });
    await openEdit(s);
    expect([$<HTMLInputElement>('#sf-ext')!.disabled, $<HTMLInputElement>('#sf-exc')!.disabled, $<HTMLInputElement>('#sf-exv')!.disabled]).toEqual([true, true, true]);
  });
});
