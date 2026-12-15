// @vitest-environment jsdom
// DB 카탈로그(SC-50, T-P5-205) — 목업 docs/ux/mockups/db-catalog.html. 서버(T-P5-203)가 아직 없어 계약 조각 모양의 가짜 서버(db-catalog-server)로 실제 앱을 그린다.
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeDbcat, preview, snap, src } from './db-catalog-server';
import { sys } from './catalogServer';
import { renderApp } from './render';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const $$ = (s: string, root: ParentNode = document) => [...root.querySelectorAll<HTMLElement>(s)];
const text = (s: string) => $(s)?.textContent ?? '';
const toasts = () => text('#toasts');
const loc = () => screen.getByTestId('location').textContent ?? '';
const q = () => new URLSearchParams(loc().split('?')[1] ?? '');
const click = (s: string) => fireEvent.click($(s)!);
const dim = (s: string) => $(s)?.getAttribute('aria-disabled') === 'true';
const why = (s: string) => {
  const id = $(s)?.getAttribute('aria-describedby');
  return id ? (document.getElementById(id)?.textContent ?? '') : '';
};
const ready = () => waitFor(() => expect($('#dc-src option')).toBeTruthy());
const pane = () => text('#dc-pane');
const tabs = () => $$('#dc-tabs [role="tab"]').map((t) => t.textContent);
const pick = async (files: File[]) => {
  const input = $<HTMLInputElement>('#dc-file')!;
  Object.defineProperty(input, 'files', { value: files, configurable: true });
  await act(async () => {
    fireEvent.change(input);
  });
};
const csv = (name: string, size = 10) => {
  const f = new File(['x'], name, { type: 'text/csv' });
  Object.defineProperty(f, 'size', { value: size });
  return f;
};
const three = () => [csv('tables.csv'), csv('columns.csv'), csv('constraints.csv')];
const dialog = () => screen.getByRole('dialog');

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

describe('머리 · 권한 · 탭', () => {
  it('[SC-50][BH-db-catalog-001] 제목 · ‘시스템 이름 · DBMS’ 배지 · 원천 고르기(사용 중 첫 원천) · 주소에 system · src · tab', async () => {
    const s = fakeDbcat('tadm', { sources: { RQMS: [src({ id: 'SRC-RQMS-DV', env: '개발', status: '중지' }), src({ id: 'SRC-RQMS-OP', snapCount: 2 })], ERP: [] } });
    renderApp('/db-catalog?system=RQMS', s.responder);
    await ready();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('DB 카탈로그');
    expect(text('#dc-sys')).toBe('요구사항관리 · Oracle 19c');
    expect($$('#dc-src option').map((o) => o.textContent)).toEqual(['개발 · RQMS (수집 중지)', '운영 · RQMS']);
    expect($<HTMLSelectElement>('#dc-src')!.value).toBe('SRC-RQMS-OP');
    await waitFor(() => expect([q().get('system'), q().get('src'), q().get('tab')]).toEqual(['RQMS', 'SRC-RQMS-OP', 'collect']));
  });
  it('[BH-db-catalog-002] dbcat.view가 없는 계정 — 탭 · 목록 대신 ‘볼 권한이 없습니다’ + 이유, 머리의 원천 고르기 · 버튼 숨김, 서버를 부르지 않음', async () => {
    const s = fakeDbcat('tview');
    renderApp('/db-catalog?system=RQMS', s.responder);
    await waitFor(() => expect(text('#dc-gate')).toContain('DB 카탈로그를 볼 권한이 없습니다'));
    expect(text('#dc-gate')).toContain('역할이 있는 계정(모델러 · DA · 기관 담당자 · Admin · 감리)이 조회 범위 안의 시스템만 봅니다');
    expect([$('#dc-src'), $('#dc-srcmgr'), $('#dc-back'), $('#dc-tabs')]).toEqual([null, null, null, null]);
    expect(s.sent.filter((x) => x.path.includes('/dbcat/'))).toEqual([]);
  });
  it('[BH-db-catalog-002] 조회 범위 밖(외주 모델러가 다른 시스템) — 서버 403이면 같은 안내', async () => {
    const s = fakeDbcat('tmod');
    renderApp('/db-catalog?system=RQMS', s.responder);
    await waitFor(() => expect(text('#dc-gate')).toContain('DB 카탈로그를 볼 권한이 없습니다'));
    expect($('#dc-src')).toBeNull();
  });
  it('[BH-db-catalog-004] [원천 관리]는 dbcat.source(Admin)만 — 기관 담당자에게는 숨김', async () => {
    const a = fakeDbcat('tadm');
    renderApp('/db-catalog?system=RQMS', a.responder);
    await ready();
    expect($('#dc-srcmgr')?.textContent).toBe('원천 관리');
    cleanup();
    const o = fakeDbcat('town');
    renderApp('/db-catalog?system=RQMS', o.responder);
    await ready();
    expect($('#dc-srcmgr')).toBeNull();
  });
  it('[BH-db-catalog-005] [시스템 홈]은 /system?system=<시스템>', async () => {
    renderApp('/db-catalog?system=RQMS', fakeDbcat('town').responder);
    await ready();
    expect($('#dc-back')?.getAttribute('href')).toBe('/system?system=RQMS');
    click('#dc-back');
    await waitFor(() => expect(loc()).toBe('/system?system=RQMS'));
  });
  it('[BH-db-catalog-006][BH-db-catalog-042] 탭 다섯 — 수집 · 수집 이력(판 수) · 테이블 · 컬럼 · 모델 비교 · 표준 준수, 클릭 · ←/→/Home/End로 옮기고 tab=이 바뀌며 열린 패널은 닫힘', async () => {
    renderApp('/db-catalog?system=RQMS', fakeDbcat('tadm').responder);
    await ready();
    await waitFor(() => expect(tabs()).toEqual(['수집', '수집 이력 2', '테이블 · 컬럼', '모델 비교', '표준 준수']));
    click('#dc-srcmgr');
    await waitFor(() => expect($('#pn-dc')?.classList.contains('open')).toBe(true));
    click('#dt-hist');
    await waitFor(() => expect(q().get('tab')).toBe('hist'));
    expect($('#pn-dc')?.classList.contains('open')).toBe(false);
    expect($('#dt-hist')?.getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown($('#dt-hist')!, { key: 'ArrowRight' });
    await waitFor(() => expect(q().get('tab')).toBe('tables'));
    expect(document.activeElement?.id).toBe('dt-tables');
    fireEvent.keyDown($('#dt-tables')!, { key: 'End' });
    await waitFor(() => expect(q().get('tab')).toBe('conform'));
    fireEvent.keyDown($('#dt-conform')!, { key: 'ArrowRight' });
    await waitFor(() => expect(q().get('tab')).toBe('collect'));
    fireEvent.keyDown($('#dt-collect')!, { key: 'ArrowLeft' });
    await waitFor(() => expect(q().get('tab')).toBe('conform'));
    fireEvent.keyDown($('#dt-conform')!, { key: 'Home' });
    await waitFor(() => expect(q().get('tab')).toBe('collect'));
    click('#dt-match');
    await waitFor(() => expect(q().get('tab')).toBe('match'));
    // 빠른 키 — 주소가 바뀐 뒤 다시 그리기 전에 다음 키가 와도 누른 탭 기준으로 옮긴다(E2E에서 찾은 결함)
    act(() => {
      fireEvent.keyDown($('#dt-match')!, { key: 'End' });
      fireEvent.keyDown($('#dt-conform')!, { key: 'ArrowRight' });
    });
    await waitFor(() => expect(q().get('tab')).toBe('collect'));
  });
  it('[BH-db-catalog-007] 원천이 없으면 ‘수집 원천이 없습니다’ — Admin은 [원천 만들기], 그 밖은 ‘원천은 Admin이 만듭니다’', async () => {
    renderApp('/db-catalog?system=ERP', fakeDbcat('tadm').responder);
    await waitFor(() => expect(pane()).toContain('수집 원천이 없습니다'));
    expect(text('#dc-src')).toBe('원천 없음');
    expect($<HTMLSelectElement>('#dc-src')!.disabled).toBe(true);
    expect(pane()).not.toContain('원천은 Admin이 만듭니다');
    expect(dim('#dc-srcnew')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: '원천 만들기' }));
    await waitFor(() => expect(text('#pn-dc')).toContain('새 원천'));
    cleanup();
    renderApp('/db-catalog?system=ERP', fakeDbcat('town').responder);
    await waitFor(() => expect(pane()).toContain('원천은 Admin이 만듭니다'));
    expect(screen.queryByRole('button', { name: '원천 만들기' })).toBeNull();
  });
  it('[BH-db-catalog-033] 어느 탭이든 하단 안내 ‘접속 수집(서버가 직접 조회)은 다음 단계(C4)에서 열립니다.’', async () => {
    renderApp('/db-catalog?system=RQMS&tab=hist', fakeDbcat('town').responder);
    await waitFor(() => expect(pane()).toContain('접속 수집(서버가 직접 조회)은 다음 단계(C4)에서 열립니다.'));
    click('#dt-tables');
    await waitFor(() => expect(pane()).toContain('접속 수집(서버가 직접 조회)은 다음 단계(C4)에서 열립니다.'));
    click('#dt-collect');
    await waitFor(() => expect(pane()).toContain('접속 수집(서버가 직접 조회)은 다음 단계(C4)에서 열립니다.'));
  });
  it('[BH-db-catalog-041] 머리에 [화면 안내] — 펼치면 하는 일 · 순서, 수집 권한이 없으면 ‘보기만 — 수집은 …’', async () => {
    renderApp('/db-catalog?system=RQMS', fakeDbcat('town').responder);
    await ready();
    const b = within($('.page-header')!).getByRole('button', { name: /화면 안내/ });
    fireEvent.click(b);
    await waitFor(() => expect(b.getAttribute('aria-expanded')).toBe('true'));
    const g = document.getElementById(b.getAttribute('aria-controls')!)!;
    expect(g.textContent).toContain('보기만 — 수집은 Admin · 그 시스템 담당 DA · 담당 모델러');
    expect(g.textContent).toContain('수집한 DB 구조(판)');
    // F-038 — 보기 전용 안내에는 수집 단계(추출 SQL · CSV 올리기 · 판 저장)가 없고 보기 순서만(F-1588)
    const steps = $$('.pg-steps li', g).map((li) => li.textContent ?? '');
    expect(steps.length).toBe(3);
    expect(steps.join(' ')).not.toMatch(/추출 SQL|CSV|판으로 저장/);
    expect(steps[0]).toContain('[수집 이력]');
  });
  it.each([
    ['tda', true],
    ['tda2', false],
  ] as const)('[BH-db-catalog-041] 화면 안내는 그 시스템의 수집 권한으로 고름 — %s(담당 밖 DA면 보기만 · 수집 단계 없음, 담당 DA면 수집 단계)(F-1588 · F-038)', async (who, ro) => {
    renderApp('/db-catalog?system=RQMS', fakeDbcat(who).responder);
    await ready();
    const b = within($('.page-header')!).getByRole('button', { name: /화면 안내/ });
    fireEvent.click(b);
    const g = document.getElementById(b.getAttribute('aria-controls')!)!;
    const steps = $$('.pg-steps li', g).map((li) => li.textContent ?? '').join(' ');
    expect(g.textContent?.includes('보기만 — 수집은 Admin · 그 시스템 담당 DA · 담당 모델러')).toBe(ro);
    expect(/추출 SQL/.test(steps)).toBe(!ro);
    expect(g.classList.contains('ro')).toBe(ro);
  });
});

describe('수집 탭', () => {
  it('[BH-db-catalog-008] 원천 요약(환경 · DBMS · 스키마 · 마지막 판)과 3단계 카드', async () => {
    renderApp('/db-catalog?system=RQMS', fakeDbcat('tda2').responder);
    await waitFor(() => expect(pane()).toContain('마지막 판 CAT-RQMS-OP-2 (2026-11-17 14:02)'));
    expect(pane()).toContain('운영 · Oracle · 스키마 RQMS');
    expect($$('.dc-step b').map((b) => b.textContent)).toEqual(['1추출 SQL 내려받기', '2DBA가 실행해 CSV 3개로 저장', '3파일 올리기 → 미리보기 → 판으로 저장']);
  });
  it('[BH-db-catalog-009] [추출 SQL 내려받기] — 서버 SQL 파일을 받고 ‘DBA에게 전달해 실행하세요’', async () => {
    const s = fakeDbcat('tda2');
    const a = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    renderApp('/db-catalog?system=RQMS', s.responder);
    await ready();
    click('#dc-sql');
    await waitFor(() => expect(toasts()).toContain('추출 SQL(Oracle)을 내려받았습니다 — DBA에게 전달해 실행하세요'));
    expect(s.sent.some((x) => x.path === '/api/v1/dbcat/sources/SRC-RQMS-OP/extract-sql')).toBe(true);
    const el = a.mock.contexts[0] as HTMLAnchorElement;
    expect(el.download).toBe('neodb-catalog-SRC-RQMS-OP-oracle.sql');
  });
  it('[BH-db-catalog-010] 수집 권한이 없는 기관 담당자 — 세 버튼 흐리게 + 이유, 아래 같은 안내 문구, 눌러도 서버를 부르지 않음', async () => {
    const s = fakeDbcat('town');
    renderApp('/db-catalog?system=RQMS', s.responder);
    await ready();
    await waitFor(() => expect(dim('#dc-sql')).toBe(true));
    expect(dim('#dc-pick')).toBe(true);
    expect(why('#dc-sql')).toBe('Admin · 이 시스템 담당 DA · 담당 모델러만 할 수 있습니다');
    expect(why('#dc-pick')).toBe('Admin · 이 시스템 담당 DA · 담당 모델러만 할 수 있습니다');
    expect(pane()).toContain('수집(추출 SQL · 파일 올리기 · 판 저장)은 Admin · 이 시스템 담당 DA · 담당 모델러만 할 수 있습니다. 지금은 수집 이력과 테이블 · 컬럼을 볼 수 있습니다.');
    click('#dc-sql');
    click('#dc-pick');
    await act(async () => {});
    expect(s.sent.filter((x) => /extract-sql|previews/.test(x.path))).toEqual([]);
    expect(toasts()).toContain('Admin · 이 시스템 담당 DA · 담당 모델러만 할 수 있습니다');
  });
  it('[BH-db-catalog-010] 담당 밖 DA(서버 판정 forbidden) — 같은 흐림 + 이유', async () => {
    const s = fakeDbcat('tda');
    renderApp('/db-catalog?system=RQMS', s.responder);
    await ready();
    await waitFor(() => expect(dim('#dc-sql')).toBe(true));
    expect(why('#dc-sql')).toBe('Admin · 이 시스템 담당 DA · 담당 모델러만 할 수 있습니다');
  });
  it('[BH-db-catalog-011] 원천 수집 중지 — 경고 띠 ‘이 원천은 수집 중지 상태입니다 — 원천 관리에서 다시 사용으로 바꾸세요’ + 버튼 흐리게(이유 같음)', async () => {
    renderApp('/db-catalog?system=RQMS', fakeDbcat('tadm', { sources: { RQMS: [src({ id: 'SRC-RQMS-OP', status: '중지' })] } }).responder);
    await ready();
    await waitFor(() => expect(text('#dc-pane .banner.warning')).toBe('이 원천은 수집 중지 상태입니다 — 원천 관리에서 다시 사용으로 바꾸세요'));
    expect([dim('#dc-sql'), dim('#dc-pick')]).toEqual([true, true]);
    expect(why('#dc-pick')).toBe('이 원천은 수집 중지 상태입니다 — 원천 관리에서 다시 사용으로 바꾸세요');
  });
  it('[BH-db-catalog-012][BH-db-catalog-014] [파일 고르기] → CSV 여러 개를 multipart로 올려 미리보기(저장 아님) — 파일 이름 · 크기 · 수 · 이전 판 대비', async () => {
    const s = fakeDbcat('tda2');
    renderApp('/db-catalog?system=RQMS', s.responder);
    await ready();
    expect($('#dc-file')?.getAttribute('accept')).toBe('.csv,.xlsx,.sql,.ddl,text/csv');
    await pick(three());
    await waitFor(() => expect(text('#dc-prev h3')).toBe('미리보기 — 아직 저장하지 않았습니다'));
    const sent = s.sent.find((x) => x.path.endsWith('/previews'))!;
    expect((sent.body as FormData).getAll('files').map((f) => (f as File).name)).toEqual(['tables.csv', 'columns.csv', 'constraints.csv']);
    expect(text('#dc-prev')).toContain('파일: tables.csv (1.0KB) · columns.csv (4.0KB) · constraints.csv (0.5KB)');
    expect($$('#dc-prev .dc-kv b').map((b) => b.textContent)).toEqual(['6', '31', '9']);
    expect(text('#dc-prev')).toContain('이전 판(CAT-RQMS-OP-2) 대비: 테이블 +1');
    expect(text('#dc-prev')).toContain('경고 없음');
    expect(s.sent.some((x) => x.method === 'POST' && x.path.endsWith('/snapshots'))).toBe(false);
  });
  it('[BH-db-catalog-014] 이전 판이 없으면 ‘첫 판입니다’', async () => {
    const s = fakeDbcat('tda2');
    s.queue['POST /api/v1/dbcat/sources/SRC-RQMS-OP/previews'] = [{ status: 201, body: preview({ prevSnapshotId: null, diff: null }) }];
    renderApp('/db-catalog?system=RQMS', s.responder);
    await ready();
    await pick(three());
    await waitFor(() => expect(text('#dc-prev')).toContain('첫 판입니다'));
  });
  it('[BH-db-catalog-012] 합계 100MB를 넘으면 올리지 않고 막음, CSV · 엑셀이 아닌 파일은 안내만', async () => {
    const s = fakeDbcat('tda2');
    renderApp('/db-catalog?system=RQMS', s.responder);
    await ready();
    await pick([csv('tables.csv', 60 * 1048576), csv('columns.csv', 50 * 1048576)]);
    await waitFor(() => expect(text('#dc-prev')).toContain('저장할 수 없습니다 — 막는 문제 1건'));
    expect(text('#dc-prev')).toContain('파일 합계가 상한(100MB)을 넘어 읽지 않았습니다 — 110.0MB');
    expect(s.sent.some((x) => x.path.endsWith('/previews'))).toBe(false);
    await pick([csv('a.zip'), csv('b.txt')]);
    await waitFor(() => expect(toasts()).toContain('a.zip, b.txt은(는) 올릴 수 없습니다 — CSV · 엑셀(.xlsx) · DDL(.sql · .ddl) 파일만 받습니다'));
    expect(s.sent.some((x) => x.path.endsWith('/previews'))).toBe(false);
  });
  it('[BH-db-catalog-012] 엑셀(.xlsx)은 서버가 읽는 동안 ‘읽는 중’ → 다 읽으면 미리보기', async () => {
    const s = fakeDbcat('tda2');
    s.queue['POST /api/v1/dbcat/sources/SRC-RQMS-OP/previews'] = [{ status: 202, body: preview({ status: 'reading', ok: null, counts: null, diff: null }) }];
    renderApp('/db-catalog?system=RQMS', s.responder);
    await ready();
    await pick([csv('catalog.xlsx')]);
    await waitFor(() => expect(text('#dc-prev')).toContain('파일을 읽는 중입니다'));
    expect(dim('#dc-save')).toBe(true);
    await waitFor(() => expect($$('#dc-prev .dc-kv b').map((b) => b.textContent)).toEqual(['6', '31', '9']), { timeout: 3000 });
  });
  it('[BH-db-catalog-015][BH-db-catalog-035] 막는 문제 — 빨간 띠 ‘저장할 수 없습니다 — 막는 문제 n건’과 목록, [판으로 저장] 흐리게(이유 ‘막는 문제를 먼저 해결하세요’)', async () => {
    const s = fakeDbcat('tda2');
    const blocks = ['columns.csv: 컬럼 파일로 보이지만 필수 열이 없습니다 — DATA_TYPE', 'tables.csv 3행: 닫히지 않은 따옴표'];
    s.queue['POST /api/v1/dbcat/sources/SRC-RQMS-OP/previews'] = [{ status: 201, body: preview({ ok: false, blocks, counts: { t: 0, c: 0, k: 0 }, diff: null, warns: [{ k: '모르는 열(무시)', n: 1, sample: 'tables.csv: COLUMN_NAME' }] }) }];
    renderApp('/db-catalog?system=RQMS', s.responder);
    await ready();
    await pick(three());
    await waitFor(() => expect(text('#dc-prev .banner.danger b')).toBe('저장할 수 없습니다 — 막는 문제 2건'));
    expect($$('#dc-prev .banner.danger li').map((l) => l.textContent)).toEqual(blocks);
    expect(dim('#dc-save')).toBe(true);
    expect(why('#dc-save')).toBe('막는 문제를 먼저 해결하세요');
    // F-039: 막혔으면 판 대비 문구를 숨긴다 · F-042: 경고 띠는 ‘막는 문제를 풀면 저장할 수 있습니다’
    expect(text('#dc-prev')).not.toContain('대비');
    expect(text('#dc-prev .banner.warning b')).toBe('경고 1종 — 막는 문제를 풀면 저장할 수 있습니다');
    click('#dc-save');
    await act(async () => {});
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('[BH-db-catalog-016][BH-db-catalog-034] 경고 — 노란 띠 ‘경고 n종 — 저장할 수 있습니다’, 종류별 건수 · 앞 5건(행 번호)', async () => {
    const s = fakeDbcat('tda2');
    const warns = [
      { k: '대소문자만 다른 이름(따로 저장 — 모델 비교에서는 구분되지 않을 수 있음)', n: 1, sample: 'RQMS.Foo · RQMS.foo' },
      { k: '원천 스키마 밖 행(빼고 저장)', n: 7, sample: 'tables.csv 2행 · 3행 · 4행 · 5행 · 6행 외 2' },
      { k: '제약이 하나도 없음', n: null, sample: 'constraints.csv' },
    ];
    s.queue['POST /api/v1/dbcat/sources/SRC-RQMS-OP/previews'] = [{ status: 201, body: preview({ warns }) }];
    renderApp('/db-catalog?system=RQMS', s.responder);
    await ready();
    await pick(three());
    await waitFor(() => expect(text('#dc-prev .banner.warning b')).toBe('경고 3종 — 저장할 수 있습니다'));
    expect($$('#dc-prev .banner.warning li').map((l) => l.textContent)).toEqual([
      '대소문자만 다른 이름(따로 저장 — 모델 비교에서는 구분되지 않을 수 있음) 1건 — RQMS.Foo · RQMS.foo',
      '원천 스키마 밖 행(빼고 저장) 7건 — tables.csv 2행 · 3행 · 4행 · 5행 · 6행 외 2',
      '제약이 하나도 없음 — constraints.csv',
    ]);
    expect(dim('#dc-save')).toBe(false);
  });
  it('[BH-db-catalog-036] 미리보기가 열리면 주 버튼은 [판으로 저장] 하나, 3단계 버튼은 보조 [파일 다시 고르기]', async () => {
    renderApp('/db-catalog?system=RQMS', fakeDbcat('tda2').responder);
    await ready();
    expect($('#dc-pick')?.textContent).toBe('파일 고르기');
    expect($('#dc-pick')?.classList.contains('primary')).toBe(true);
    await pick(three());
    await waitFor(() => expect($('#dc-pick')?.textContent).toBe('파일 다시 고르기'));
    expect($('#dc-pick')?.classList.contains('primary')).toBe(false);
    expect($$('#dc-pane .btn.primary').map((b) => b.textContent)).toEqual(['판으로 저장']);
  });
  it('[BH-db-catalog-017] [판으로 저장] → 확인 창 → 새 판 저장 · 수집 이력 탭으로 · ‘판 … 저장했습니다 — 이전 판 대비 …’', async () => {
    const s = fakeDbcat('tda2');
    renderApp('/db-catalog?system=RQMS', s.responder);
    await ready();
    await pick(three());
    await waitFor(() => expect(dim('#dc-save')).toBe(false));
    click('#dc-save');
    expect(within(dialog()).getByText('테이블 6 · 컬럼 31 · 제약 9을(를) SRC-RQMS-OP의 새 판으로 저장합니다. 판은 저장 뒤 고치거나 지울 수 없습니다.')).toBeTruthy();
    fireEvent.click(within(dialog()).getByRole('button', { name: '판으로 저장' }));
    await waitFor(() => expect(toasts()).toContain('판 CAT-RQMS-OP-3을(를) 저장했습니다 — 이전 판 대비 테이블 +1 · 감사 로그에 남았습니다'));
    const post = s.sent.find((x) => x.method === 'POST' && x.path.endsWith('/snapshots'))!;
    expect(post.body).toEqual({ previewId: '00000000-0000-4000-8000-000000000001', fingerprint: 'SRC-RQMS-OP|RQMS' });
    expect(post.headers.get('idempotency-key')).toBeTruthy();
    await waitFor(() => expect(q().get('tab')).toBe('hist'));
    await waitFor(() => expect(text('#dc-pane tbody tr')).toContain('CAT-RQMS-OP-3'));
  });
  it('[BH-db-catalog-018] [취소] — 미리보기를 지우고(서버 미리보기 버림) 아무것도 저장하지 않음', async () => {
    const s = fakeDbcat('tda2');
    renderApp('/db-catalog?system=RQMS', s.responder);
    await ready();
    await pick(three());
    await waitFor(() => expect($('#dc-prev')).toBeTruthy());
    click('#dc-cancel');
    await waitFor(() => expect($('#dc-prev')).toBeNull());
    expect(s.sent.some((x) => x.method === 'DELETE' && x.path === '/api/v1/dbcat/previews/00000000-0000-4000-8000-000000000001')).toBe(true);
    expect(s.sent.some((x) => x.method === 'POST' && x.path.endsWith('/snapshots'))).toBe(false);
  });
  it('[BH-db-catalog-037] 읽는 사이 원천이 바뀌면 결과를 버리고 안내, 저장 때 서버가 지문이 다르다고 하면 막고 미리보기를 지움', async () => {
    const s = fakeDbcat('tadm', { sources: { RQMS: [src({ id: 'SRC-RQMS-OP', snapCount: 2 }), src({ id: 'SRC-RQMS-DV', env: '개발' })] } });
    let release: (v: { status: number; body?: unknown }) => void = () => {};
    s.queue['POST /api/v1/dbcat/sources/SRC-RQMS-OP/previews'] = [new Promise((r) => (release = r))];
    renderApp('/db-catalog?system=RQMS', s.responder);
    await ready();
    await pick(three());
    fireEvent.change($('#dc-src')!, { target: { value: 'SRC-RQMS-DV' } });
    await act(async () => release({ status: 201, body: preview() }));
    await waitFor(() => expect(toasts()).toContain('읽는 사이 원천이나 대상 스키마가 바뀌어 읽은 파일을 버렸습니다 — 다시 고르세요'));
    expect($('#dc-prev')).toBeNull();
    // 저장 순간 서버 409 DBCAT_PREVIEW_CHANGED
    fireEvent.change($('#dc-src')!, { target: { value: 'SRC-RQMS-OP' } });
    await waitFor(() => expect($<HTMLSelectElement>('#dc-src')!.value).toBe('SRC-RQMS-OP'));
    s.queue['POST /api/v1/dbcat/sources/SRC-RQMS-OP/snapshots'] = [{ status: 409, body: { code: 'DBCAT_PREVIEW_CHANGED', message: 'x' } }];
    await pick(three());
    await waitFor(() => expect(dim('#dc-save')).toBe(false));
    click('#dc-save');
    fireEvent.click(within(dialog()).getByRole('button', { name: '판으로 저장' }));
    await waitFor(() => expect(toasts()).toContain('미리보기를 만든 뒤 원천이나 대상 스키마가 바뀌었습니다 — 파일을 다시 올려 미리보기를 새로 만드세요'));
    await waitFor(() => expect($('#dc-prev')).toBeNull());
  });
  it('[BH-db-catalog-003] 원천 고르기를 바꾸면 그 원천으로 다시 그리고 미리보기 · 고른 판 · 선택 테이블이 풀림', async () => {
    const s = fakeDbcat('tadm', { sources: { RQMS: [src({ id: 'SRC-RQMS-OP', snapCount: 2 }), src({ id: 'SRC-RQMS-DV', env: '개발', schemas: ['RQDEV'] })] } });
    renderApp('/db-catalog?system=RQMS', s.responder);
    await ready();
    await pick(three());
    await waitFor(() => expect($('#dc-prev')).toBeTruthy());
    fireEvent.change($('#dc-src')!, { target: { value: 'SRC-RQMS-DV' } });
    await waitFor(() => expect(pane()).toContain('스키마 RQDEV'));
    expect($('#dc-prev')).toBeNull();
    expect(q().get('src')).toBe('SRC-RQMS-DV');
    cleanup();
    renderApp('/db-catalog?system=RQMS&tab=tables&snap=CAT-RQMS-OP-1&sel=RQMS.PRJ_MBR_D', s.responder);
    await waitFor(() => expect($('#pn-dc')?.classList.contains('open')).toBe(true));
    await waitFor(() => expect(q().get('src')).toBe('SRC-RQMS-OP'));
    fireEvent.change($('#dc-src')!, { target: { value: 'SRC-RQMS-DV' } });
    await waitFor(() => expect([q().get('src'), q().get('snap'), q().get('sel')]).toEqual(['SRC-RQMS-DV', null, null]));
    expect($('#pn-dc')?.classList.contains('open')).toBe(false);
  });
  it('[BH-db-catalog-038] 확인 창을 연 사이 권한 회수 · 원천 수집 중지 · 시스템 사용 중지 — 서버가 막은 이유를 그대로 알림', async () => {
    const s = fakeDbcat('tda2');
    renderApp('/db-catalog?system=RQMS', s.responder);
    await ready();
    const save = async () => {
      await pick(three());
      await waitFor(() => expect(dim('#dc-save')).toBe(false));
      click('#dc-save');
      fireEvent.click(within(dialog()).getByRole('button', { name: '판으로 저장' }));
    };
    s.queue['POST /api/v1/dbcat/sources/SRC-RQMS-OP/snapshots'] = [
      { status: 403, body: { code: 'FORBIDDEN_STALE_PERMISSION', message: 'x' } },
      { status: 409, body: { code: 'DBCAT_WRITE_LOCKED', message: 'x', detail: { reason: 'src_stopped', why: '이 원천은 수집 중지 상태입니다 — 저장하지 않았습니다' } } },
      { status: 409, body: { code: 'DBCAT_WRITE_LOCKED', message: 'x', detail: { reason: 'sys_off', why: '사용 중지한 시스템입니다 — 수집 · 원천 변경을 할 수 없습니다' } } },
    ];
    await save();
    await waitFor(() => expect(toasts()).toContain('권한이 바뀌어 이 작업을 할 수 없습니다 — 화면을 새로 고치세요'));
    await save();
    await waitFor(() => expect(toasts()).toContain('이 원천은 수집 중지 상태입니다 — 저장하지 않았습니다'));
    await save();
    await waitFor(() => expect(toasts()).toContain('사용 중지한 시스템입니다 — 수집 · 원천 변경을 할 수 없습니다'));
    expect(s.st.snaps['SRC-RQMS-OP']!.length).toBe(2);
  });
});

describe('수집 이력 탭', () => {
  it('[BH-db-catalog-019] 판 목록(판 · 수집 시각 · 수집자 · 방식 · 파일 · 수 · 경고 종 수) 최근 순, ‘판은 저장 뒤 바뀌지 않습니다’, 고치기 · 지우기 없음', async () => {
    renderApp('/db-catalog?system=RQMS&tab=hist', fakeDbcat('town').responder);
    await waitFor(() => expect($$('#dc-pane table.dc-hist tbody tr').length).toBe(2));
    expect(text('#dc-pane .listhead')).toBe('2개 판 · 최근 순 · 판은 저장 뒤 바뀌지 않습니다');
    expect($$('#dc-pane table.dc-hist thead th').map((t) => t.textContent)).toEqual(['판', '수집 시각', '수집자', '방식', '파일', '테이블', '컬럼', '제약', '경고', '']);
    const cells = $$('#dc-pane table.dc-hist tbody tr:first-child td').map((t) => t.textContent);
    expect(cells).toEqual(['CAT-RQMS-OP-2', '2026-11-17 14:02', '시험 DA2', '파일', 'tables.csv', '5', '30', '8', '1종', '테이블 보기']);
    expect($$('#dc-pane table.dc-hist tbody tr:nth-child(2) td')[8]?.textContent).toBe('—');
    expect(screen.queryByRole('button', { name: /고치기|지우기|삭제/ })).toBeNull();
  });
  it('[BH-db-catalog-020] 판이 없으면 ‘아직 수집한 판이 없습니다’ + [수집으로]', async () => {
    renderApp('/db-catalog?system=RQMS&tab=hist', fakeDbcat('tadm', { sources: { RQMS: [src({ id: 'SRC-RQMS-OP' })] }, snaps: {} }).responder);
    await waitFor(() => expect(pane()).toContain('아직 수집한 판이 없습니다'));
    expect(pane()).toContain('[수집] 탭에서 추출 SQL을 내려받아 시작하세요.');
    fireEvent.click(screen.getByRole('button', { name: '수집으로' }));
    await waitFor(() => expect(q().get('tab')).toBe('collect'));
  });
  it('[BH-db-catalog-021] 행의 [테이블 보기] — 테이블 · 컬럼 탭으로 옮기고 그 판을 고름', async () => {
    renderApp('/db-catalog?system=RQMS&tab=hist', fakeDbcat('town').responder);
    await waitFor(() => expect($('[data-view="CAT-RQMS-OP-1"]')).toBeTruthy());
    click('[data-view="CAT-RQMS-OP-1"]');
    await waitFor(() => expect([q().get('tab'), q().get('snap')]).toEqual(['tables', 'CAT-RQMS-OP-1']));
    await waitFor(() => expect($<HTMLSelectElement>('#dc-snap')?.value).toBe('CAT-RQMS-OP-1'));
  });
  it('[BH-db-catalog-022] 두 판 비교 — 바로 비교 표 · 요약, 같은 판이면 ‘서로 다른 두 판을 고르세요’, 차이 없으면 ‘두 판의 구조가 같습니다’', async () => {
    const s = fakeDbcat('town');
    renderApp('/db-catalog?system=RQMS&tab=hist', s.responder);
    await waitFor(() => expect(text('#dc-cmp')).toContain('테이블 +1 · 컬럼 변경 1'));
    expect([$<HTMLSelectElement>('#dc-ca')!.value, $<HTMLSelectElement>('#dc-cb')!.value]).toEqual(['CAT-RQMS-OP-1', 'CAT-RQMS-OP-2']);
    expect(s.sent.some((x) => x.path === '/api/v1/dbcat/snapshots/CAT-RQMS-OP-2/diff' && x.query.get('from') === 'CAT-RQMS-OP-1')).toBe(true);
    expect($$('#dc-cmp tbody tr').map((r) => [...r.querySelectorAll('td')].map((t) => t.textContent))).toEqual([
      ['테이블 추가', 'RQMS.PRJ_MBR_D', '', ''],
      ['컬럼 변경', 'RQMS.PRJ_M.PRJ_NM', 'VARCHAR2(100 BYTE)', 'VARCHAR2(200 BYTE)'],
    ]);
    fireEvent.change($('#dc-ca')!, { target: { value: 'CAT-RQMS-OP-2' } });
    await waitFor(() => expect(text('#dc-cmp')).toBe('서로 다른 두 판을 고르세요'));
    // F-039: 이후 칸에 더 옛 판을 고르면 순서를 맞춘다(이전 = 옛 판)
    fireEvent.change($('#dc-cb')!, { target: { value: 'CAT-RQMS-OP-1' } });
    await waitFor(() => expect([$<HTMLSelectElement>('#dc-ca')!.value, $<HTMLSelectElement>('#dc-cb')!.value]).toEqual(['CAT-RQMS-OP-1', 'CAT-RQMS-OP-2']));
    s.queue['GET /api/v1/dbcat/snapshots/CAT-RQMS-OP-2/diff'] = [{ status: 200, body: { tAdd: [], tDel: [], cAdd: [], cDel: [], cChg: [], total: 0 } }];
    cleanup();
    renderApp('/db-catalog?system=RQMS&tab=hist', s.responder);
    await waitFor(() => expect(text('#dc-cmp')).toBe('두 판의 구조가 같습니다'));
  });
});

describe('테이블 · 컬럼 탭', () => {
  it('[BH-db-catalog-023] 판 고르기(기본 최신 ‘(최신)’) · 찾기 · 필터 칩(개수) · 목록 열', async () => {
    renderApp('/db-catalog?system=RQMS&tab=tables', fakeDbcat('town').responder);
    await waitFor(() => expect($$('#dc-pane tr[data-t]').length).toBe(4));
    expect($$('#dc-snap option').map((o) => o.textContent)).toEqual(['CAT-RQMS-OP-2 · 2026-11-17 14:02 (최신)', 'CAT-RQMS-OP-1 · 2026-11-05 10:10']);
    expect($('#dc-q')?.getAttribute('placeholder')).toBe('테이블 · 컬럼 · 코멘트 찾기');
    expect($$('#dc-pane [data-tf]').map((c) => c.textContent)).toEqual(['전체', 'PK 없음 1', '코멘트 없음 1', '뷰 1']);
    expect($$('#dc-pane table.dc-tables thead th').map((t) => t.textContent)).toEqual(['테이블', '종류', '코멘트', '컬럼', '행 수(추정)', 'PK']);
    expect($$('tr[data-t="RQMS.TMP_LOG"] td').map((t) => t.textContent)).toEqual(['TMP_LOG', '테이블', '없음', '4', '—', '없음']);
    expect($$('tr[data-t="RQMS.V_PRJ"] td').map((t) => t.textContent)).toEqual(['V_PRJ', '뷰', '프로젝트 뷰', '4', '—', '—']);
    expect($$('tr[data-t="RQMS.PRJ_M"] td')[4]?.textContent).toBe('1,200');
    expect(text('#dc-lh')).toBe('4개 · 판 CAT-RQMS-OP-2 기준 · 행 수는 통계 추정치');
  });
  it('[BH-db-catalog-024] 찾기 입력 — 서버가 거르고 주소 q=, 개수 ‘n개 중 m개’', async () => {
    const s = fakeDbcat('town');
    renderApp('/db-catalog?system=RQMS&tab=tables', s.responder);
    await waitFor(() => expect($$('#dc-pane tr[data-t]').length).toBe(4));
    fireEvent.change($('#dc-q')!, { target: { value: '구성원' } });
    await waitFor(() => expect(q().get('q')).toBe('구성원'));
    await waitFor(() => expect($$('#dc-pane tr[data-t]').length).toBe(1));
    expect(text('#dc-lh')).toContain('4개 중 1개');
    expect(s.sent.some((x) => x.path.endsWith('/tables') && x.query.get('q') === '구성원')).toBe(true);
    // F-037: Esc는 찾기를 비운다
    fireEvent.keyDown($('#dc-q')!, { key: 'Escape' });
    await waitFor(() => expect(q().get('q')).toBeNull());
  });
  it('[BH-db-catalog-025] 필터 칩 — 주소 f=, 결과가 없으면 ‘조건에 맞는 테이블이 없습니다’ + [필터 지우기]', async () => {
    const s = fakeDbcat('town');
    renderApp('/db-catalog?system=RQMS&tab=tables', s.responder);
    await waitFor(() => expect($$('#dc-pane tr[data-t]').length).toBe(4));
    click('[data-tf="nopk"]');
    await waitFor(() => expect(q().get('f')).toBe('nopk'));
    await waitFor(() => expect($$('#dc-pane tr[data-t]').map((r) => r.dataset.t)).toEqual(['RQMS.TMP_LOG']));
    expect(s.sent.some((x) => x.path.endsWith('/tables') && x.query.get('f') === 'noPk')).toBe(true);
    expect($('[data-tf="nopk"]')?.getAttribute('aria-pressed')).toBe('true');
    fireEvent.change($('#dc-q')!, { target: { value: '없는이름' } });
    await waitFor(() => expect(pane()).toContain('조건에 맞는 테이블이 없습니다'));
    fireEvent.click(screen.getByRole('button', { name: '필터 지우기' }));
    await waitFor(() => expect([q().get('f'), q().get('q')]).toEqual([null, null]));
    await waitFor(() => expect($$('#dc-pane tr[data-t]').length).toBe(4));
  });
  it('[BH-db-catalog-026] 행 클릭 · Enter — 오른쪽 패널(이름 · 스키마 · 종류 · 코멘트 · 행 수, 컬럼 표 · 키 표), 주소 sel=', async () => {
    renderApp('/db-catalog?system=RQMS&tab=tables', fakeDbcat('town').responder);
    await waitFor(() => expect($('tr[data-t="RQMS.PRJ_MBR_D"]')).toBeTruthy());
    fireEvent.keyDown($('tr[data-t="RQMS.PRJ_MBR_D"]')!, { key: 'Enter' });
    await waitFor(() => expect(q().get('sel')).toBe('RQMS.PRJ_MBR_D'));
    await waitFor(() => expect(text('#pn-dc h2')).toBe('PRJ_MBR_D'));
    expect(text('#pn-dc .rp-head .caption')).toBe('RQMS · 테이블 · 프로젝트 구성원 · 행 1,200(추정, 2026-11-16)');
    expect($$('#pn-dc table.dc-cols tbody tr').map((r) => [...r.querySelectorAll('td')].map((t) => t.textContent))).toEqual([
      ['1', 'PRJ_ID PK', 'NUMBER(15)', 'NOT NULL', '—'],
      ['2', 'MBR_ID PK', 'VARCHAR2(20 BYTE)', 'NOT NULL', '구성원 ID'],
      ['3', 'ROLE_NM', 'VARCHAR2(100 CHAR)', '', '역할'],
    ]);
    expect($('#pn-dc table.dc-cols tbody tr td:nth-child(2) b')?.textContent).toBe('PRJ_ID');
    expect($$('#pn-dc table.dc-keys tbody tr').map((r) => [...r.querySelectorAll('td')].map((t) => t.textContent))).toEqual([
      ['PK_PRJ_MBR_D', 'PK', 'PRJ_ID, MBR_ID', ''],
      ['FK_MBR_PRJ', 'FK', 'PRJ_ID', 'PRJ_M(PRJ_ID) · CASCADE'],
      ['__proto__', 'FK', 'MBR_ID', 'HR.EMP_M(EMP_NO)'],
    ]);
    expect($('tr[data-t="RQMS.PRJ_MBR_D"]')?.classList.contains('sel')).toBe(true);
    // F-037: 닫으면 그 행으로 포커스를 돌려준다
    fireEvent.click(within($('#pn-dc')!).getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(q().get('sel')).toBeNull());
    await waitFor(() => expect(document.activeElement?.getAttribute('data-t')).toBe('RQMS.PRJ_MBR_D'));
    click('tr[data-t="RQMS.PRJ_M"]');
    await waitFor(() => expect(q().get('sel')).toBe('RQMS.PRJ_M'));
  });
  it('[BH-db-catalog-027] 판 고르기를 바꾸면 그 판으로 다시 그리고 선택 패널을 닫음, 주소 snap=', async () => {
    const s = fakeDbcat('town');
    renderApp('/db-catalog?system=RQMS&tab=tables&sel=RQMS.PRJ_MBR_D', s.responder);
    await waitFor(() => expect($('#pn-dc')?.classList.contains('open')).toBe(true));
    await waitFor(() => expect($('#dc-snap')).toBeTruthy());
    fireEvent.change($('#dc-snap')!, { target: { value: 'CAT-RQMS-OP-1' } });
    await waitFor(() => expect([q().get('snap'), q().get('sel')]).toEqual(['CAT-RQMS-OP-1', null]));
    expect($('#pn-dc')?.classList.contains('open')).toBe(false);
    await waitFor(() => expect(s.sent.some((x) => x.path === '/api/v1/dbcat/snapshots/CAT-RQMS-OP-1/tables')).toBe(true));
  });
  it('[BH-db-catalog-023] 판이 없으면 ‘아직 수집한 판이 없습니다’ + [수집으로]', async () => {
    renderApp('/db-catalog?system=RQMS&tab=tables', fakeDbcat('town', { snaps: {} }).responder);
    await waitFor(() => expect(pane()).toContain('판을 저장하면 테이블 · 컬럼을 여기서 찾아볼 수 있습니다.'));
    expect(screen.getByRole('button', { name: '수집으로' })).toBeTruthy();
  });
});

describe('원천 관리 패널', () => {
  it('[BH-db-catalog-028] 원천 표(원천 · 환경 · 스키마 · 상태 · [고치기])와 고치기 폼(환경 고정 · 스키마 · 상태 · 수집 방식), 남은 환경이 있으면 [새 원천]', async () => {
    renderApp('/db-catalog?system=RQMS', fakeDbcat('tadm').responder);
    await ready();
    click('#dc-srcmgr');
    await waitFor(() => expect(text('#pn-dc h2')).toBe('수집 원천 관리'));
    expect(text('#pn-dc .rp-head .caption')).toBe('요구사항관리 · DBMS Oracle(시스템에서 정해지고 바꾸지 않습니다)');
    expect($$('#pn-dc table tbody tr').map((r) => [...r.querySelectorAll('td')].map((t) => t.textContent))).toEqual([['SRC-RQMS-OP', '운영', 'RQMS', '사용', '고치기']]);
    expect(text('#pn-dc h3')).toBe('고치기 — SRC-RQMS-OP');
    expect($<HTMLInputElement>('#sf-env')!.disabled).toBe(true);
    expect($<HTMLInputElement>('#sf-sch')!.value).toBe('RQMS');
    expect($<HTMLSelectElement>('#sf-st')!.value).toBe('사용');
    expect(text('#pn-dc')).toContain('파일 수집(CSV · DDL) 지금 · 접속 수집 다음 단계');
    expect($('#sf-new')?.textContent).toBe('새 원천');
    expect($('#sf-save')?.textContent).toBe('저장');
  });
  it('[BH-db-catalog-029] [새 원천] → 환경(남은 것만) · 스키마 → [원천 만들기] — SRC-<시스템>-<환경>이 생기고 골라지며 안내', async () => {
    const s = fakeDbcat('tadm');
    renderApp('/db-catalog?system=RQMS', s.responder);
    await ready();
    click('#dc-srcmgr');
    await waitFor(() => expect($('#sf-new')).toBeTruthy());
    click('#sf-new');
    await waitFor(() => expect(text('#pn-dc h3')).toBe('새 원천'));
    expect($$('#sf-env option').map((o) => o.textContent)).toEqual(['검증', '개발']);
    fireEvent.change($('#sf-env')!, { target: { value: '개발' } });
    fireEvent.change($('#sf-sch')!, { target: { value: 'rqdev' } });
    click('#sf-save');
    await waitFor(() => expect(toasts()).toContain('원천 SRC-RQMS-DV을(를) 만들었습니다 — 이제 추출 SQL을 내려받을 수 있습니다'));
    const post = s.sent.find((x) => x.method === 'POST' && x.path === '/api/v1/systems/RQMS/dbcat/sources')!;
    expect(post.body).toEqual({ env: '개발', schemas: ['RQDEV'] });
    expect(post.headers.get('idempotency-key')).toBeTruthy();
    await waitFor(() => expect(q().get('src')).toBe('SRC-RQMS-DV'));
    expect($('#pn-dc')?.classList.contains('open')).toBe(false);
  });
  it('[BH-db-catalog-030] 스키마를 비우거나 규칙에 어긋나거나 시스템 스키마면 폼 아래 오류, 저장 안 함', async () => {
    const s = fakeDbcat('tadm');
    renderApp('/db-catalog?system=RQMS', s.responder);
    await ready();
    click('#dc-srcmgr');
    await waitFor(() => expect($('#sf-sch')).toBeTruthy());
    for (const [v, msg] of [
      [' , ', '대상 스키마를 하나 이상 입력하세요'],
      ['1AB', '스키마 이름 규칙(Oracle)에 맞지 않습니다 — 1AB'],
      ['SYS', '시스템 스키마는 수집 대상이 될 수 없습니다 — SYS'],
    ] as const) {
      fireEvent.change($('#sf-sch')!, { target: { value: v } });
      click('#sf-save');
      await waitFor(() => expect(text('#sf-err')).toContain(msg));
      expect($('#sf-sch')?.getAttribute('aria-invalid')).toBe('true');
    }
    expect(s.sent.filter((x) => x.method !== 'GET')).toEqual([]);
  });
  it('[BH-db-catalog-031] 고치기 폼에서 스키마 · 상태를 바꿔 [저장] — 저장하고 안내(감사 로그), 바뀐 것이 없으면 ‘바뀐 것이 없습니다’', async () => {
    const s = fakeDbcat('tadm');
    renderApp('/db-catalog?system=RQMS', s.responder);
    await ready();
    click('#dc-srcmgr');
    await waitFor(() => expect($('#sf-save')).toBeTruthy());
    click('#sf-save');
    await waitFor(() => expect(toasts()).toContain('바뀐 것이 없습니다'));
    click('#dc-srcmgr');
    await waitFor(() => expect($('#sf-sch')).toBeTruthy());
    fireEvent.change($('#sf-sch')!, { target: { value: 'RQMS, RQ2' } });
    fireEvent.change($('#sf-st')!, { target: { value: '중지' } });
    click('#sf-save');
    await waitFor(() => expect(toasts()).toContain('원천 SRC-RQMS-OP을(를) 저장했습니다 — 감사 로그에 남았습니다'));
    const w = s.sent.filter((x) => x.method !== 'GET');
    expect(w.map((x) => [x.method, x.path, x.headers.get('if-match')])).toEqual([
      ['PATCH', '/api/v1/dbcat/sources/SRC-RQMS-OP', '1'],
      ['POST', '/api/v1/dbcat/sources/SRC-RQMS-OP/stop', '2'],
    ]);
    expect(w[0]!.body).toEqual({ schemas: ['RQMS', 'RQ2'] });
    // 중지해도 저장한 판은 그대로 보인다
    await waitFor(() => expect(text('#dc-src')).toBe('운영 · RQMS, RQ2 (수집 중지)'));
    click('#dt-hist');
    await waitFor(() => expect($$('#dc-pane table.dc-hist tbody tr').length).toBe(2));
  });
  it('[BH-db-catalog-032] 모든 환경에 원천이 있으면 [새 원천] 대신 ‘운영 · 검증 · 개발 원천이 모두 있습니다’', async () => {
    const all = [src({ id: 'SRC-RQMS-OP' }), src({ id: 'SRC-RQMS-QA', env: '검증' }), src({ id: 'SRC-RQMS-DV', env: '개발' })];
    renderApp('/db-catalog?system=RQMS', fakeDbcat('tadm', { sources: { RQMS: all } }).responder);
    await ready();
    click('#dc-srcmgr');
    await waitFor(() => expect(text('#pn-dc h2')).toBe('수집 원천 관리'));
    expect($('#sf-new')).toBeNull();
    expect(text('#pn-dc')).toContain('이 시스템에는 운영 · 검증 · 개발 원천이 모두 있습니다');
  });
});

describe('시스템 상태(R-14)', () => {
  it('[BH-db-catalog-039] 사용 중지한 시스템을 Admin이 열면 그대로 열리고 경고 띠 · 수집 버튼 흐리게 · 원천 관리 입력 · [저장] 흐리게 + 같은 띠', async () => {
    const s = fakeDbcat('tadm', { life: { RQMS: 'off' } });
    renderApp('/db-catalog?system=RQMS', s.responder);
    await ready();
    await waitFor(() => expect(text('#dc-sysw')).toContain('사용 중지한 시스템입니다 — 수집 · 원천 변경을 할 수 없습니다'));
    expect(text('#dc-sys')).toBe('요구사항관리 · Oracle');
    expect([dim('#dc-sql'), dim('#dc-pick')]).toEqual([true, true]);
    expect(why('#dc-sql')).toBe('사용 중지한 시스템입니다 — 수집 · 원천 변경을 할 수 없습니다');
    // F-042: Admin에게는 시스템 설정에서 되살리기 링크
    expect(within($('#dc-sysw')!).getByRole('link', { name: '시스템 설정에서 되살리기' }).getAttribute('href')).toBe('/settings?sys=RQMS#sys');
    click('#dc-srcmgr');
    await waitFor(() => expect(text('#pn-dc .banner.warning')).toContain('사용 중지한 시스템입니다'));
    expect([$<HTMLInputElement>('#sf-sch')!.disabled, dim('#sf-save')]).toEqual([true, true]);
    click('#sf-save');
    await act(async () => {});
    expect(s.sent.filter((x) => x.method !== 'GET')).toEqual([]);
    cleanup();
    renderApp('/db-catalog?system=RQMS', fakeDbcat('tadm', { life: { RQMS: 'deleted' } }).responder);
    await waitFor(() => expect(text('#dc-sysw')).toContain('삭제한 시스템(30일 보관)입니다 — 수집 · 원천 변경을 할 수 없습니다'));
  });
  it.each([
    ['off', '사용 중지한 시스템입니다 — 수집 · 원천 변경을 할 수 없습니다'],
    ['deleted', '삭제한 시스템(30일 보관)입니다 — 수집 · 원천 변경을 할 수 없습니다'],
  ] as const)('[BH-db-catalog-007][BH-db-catalog-039] %s 시스템에 원천이 없으면 [원천 만들기] 흐리게 + 같은 이유, 눌러도 패널을 열지 않음(목업 129, F-1587)', async (life, msg) => {
    const s = fakeDbcat('tadm', { life: { ERP: life } });
    renderApp('/db-catalog?system=ERP', s.responder);
    await waitFor(() => expect(pane()).toContain('수집 원천이 없습니다'));
    expect(dim('#dc-srcnew')).toBe(true);
    expect(why('#dc-srcnew')).toBe(msg);
    expect($('#dc-srcnew')!.getAttribute('title')).toBe(msg);
    click('#dc-srcnew');
    await act(async () => {});
    expect($('#pn-dc')?.textContent ?? '').not.toContain('새 원천');
    expect(s.sent.filter((x) => x.method !== 'GET')).toEqual([]);
  });
  it('[BH-db-catalog-040] 사용 중지한 시스템을 설정 권한이 없는 계정이 열면 볼 수 있는 다른 시스템을 열고 안내, 쓰기는 흐리게 + ‘요청한 시스템 … — 지금 보는 것은 …’', async () => {
    const s = fakeDbcat('tmulti', {
      systems: [sys({ code: 'ERP', name: '통합ERP', dbms: 'Oracle', dbmsVersion: '19c' }), sys({ code: 'RQMS', name: '요구사항관리', dbms: 'Oracle', dbmsVersion: '19c' })],
      sources: { RQMS: [src({ id: 'SRC-RQMS-OP' })], ERP: [src({ id: 'SRC-ERP-OP', schemas: ['ERP'], snapCount: 0 })] },
      life: { RQMS: 'off' },
    });
    renderApp('/db-catalog?system=RQMS', s.responder);
    await waitFor(() => expect(toasts()).toContain('요청한 시스템 ‘요구사항관리’은(는) 사용 중지됨 — 지금은 ‘통합ERP’을(를) 엽니다. 되살리기는 Admin이 시스템 설정에서 합니다'));
    await waitFor(() => expect(text('#dc-sys')).toBe('통합ERP · Oracle 19c'));
    const r = '요청한 시스템 ‘요구사항관리’은(는) 사용 중지됨 — 지금 보는 것은 ‘통합ERP’입니다. ‘통합ERP’에 수집하려면 시스템 홈에서 다시 여세요';
    await waitFor(() => expect(text('#dc-sysw')).toContain(r));
    expect(why('#dc-sql')).toBe(r);
    expect(dim('#dc-pick')).toBe(true);
    // 주소의 system은 요청한 시스템 그대로(새로 고쳐도 같은 경고 — UV-02)
    expect(q().get('system')).toBe('RQMS');
    expect(q().get('src')).toBe('SRC-ERP-OP');
  });
});

describe('그 밖', () => {
  it('[BH-db-catalog-042] 모델 비교 · 표준 준수 탭 — 판이 없으면 ‘아직 수집한 판이 없습니다 — 판을 저장하면 …’ + [수집으로]', async () => {
    renderApp('/db-catalog?system=RQMS&tab=match', fakeDbcat('town', { sources: { RQMS: [src({ id: 'SRC-RQMS-OP' })] }, snaps: {} }).responder);
    await waitFor(() => expect(pane()).toContain('판을 저장하면 모델과 비교하고 DB 기준 표준 준수를 진단할 수 있습니다.'));
    click('#dt-conform');
    await waitFor(() => expect(q().get('tab')).toBe('conform'));
    expect(pane()).toContain('아직 수집한 판이 없습니다');
  });
  it('[BH-db-catalog-001] 서버가 원천 목록을 못 주면 오류 안내 + [다시 시도]', async () => {
    const s = fakeDbcat('tadm');
    s.queue['GET /api/v1/systems/RQMS/dbcat/sources'] = [{ status: 500, body: { code: 'SERVER_INTERNAL', message: '서버 오류' } }];
    renderApp('/db-catalog?system=RQMS', s.responder);
    await waitFor(() => expect(pane()).toContain('수집 원천을 불러오지 못했습니다'));
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    await ready();
    expect(snap).toBeTruthy();
  });
});

describe('리뷰 1 수정(TP5205-01 ~ 04)', () => {
  // 없는 시스템(404)의 대체 경로 — BH-001(정상 진입의 제목 · 원천 목록 · 탭)은 ‘머리’ 묶음의 [BH-db-catalog-001] 시험이 단언하므로 행 태그를 달지 않는다(D-094 §6, TP5213-01). BH-040은 ‘시스템 상태(R-14)’ 묶음 시험이 단언
  it('요청한 시스템이 없으면(404) 볼 수 있는 시스템을 열고 주소의 system도 그 시스템으로 — 주소와 쓰기 대상이 어긋나지 않음(TP5205-01)', async () => {
    const s = fakeDbcat('tadm');
    renderApp('/db-catalog?system=NOPE', s.responder);
    await waitFor(() => expect(text('#dc-sys')).toBe('요구사항관리 · Oracle 19c'));
    await waitFor(() => expect(q().get('system')).toBe('RQMS'));
    expect(q().get('src')).toBe('SRC-RQMS-OP');
    expect(dim('#dc-pick')).toBe(false);
  });
  it('[BH-db-catalog-029] 원천을 만든 뒤 목록 응답이 늦어도 새 원천이 골라진 채로 — 주소 정규화가 이전 원천으로 덮지 않음(TP5205-02)', async () => {
    const s = fakeDbcat('tadm');
    renderApp('/db-catalog?system=RQMS', s.responder);
    await ready();
    // 늦은 목록 응답 — 풀면 가짜 서버의 기본 응답(새 원천이 든 목록)을 준다
    let release: () => void = () => {};
    s.queue['GET /api/v1/systems/RQMS/dbcat/sources'] = [new Promise((r) => (release = () => r(undefined as never)))];
    click('#dc-srcmgr');
    await waitFor(() => expect($('#sf-new')).toBeTruthy());
    click('#sf-new');
    fireEvent.change($('#sf-env')!, { target: { value: '개발' } });
    fireEvent.change($('#sf-sch')!, { target: { value: 'rqdev' } });
    click('#sf-save');
    await waitFor(() => expect(toasts()).toContain('원천 SRC-RQMS-DV을(를) 만들었습니다'));
    await waitFor(() => expect(q().get('src')).toBe('SRC-RQMS-DV'));
    await act(async () => new Promise((r) => setTimeout(r, 50)));
    expect(q().get('src')).toBe('SRC-RQMS-DV');
    expect($<HTMLSelectElement>('#dc-src')!.value).toBe('SRC-RQMS-DV');
    await act(async () => release());
    await waitFor(() => expect($$('#dc-src option').map((o) => o.getAttribute('value'))).toContain('SRC-RQMS-DV'));
    expect(q().get('src')).toBe('SRC-RQMS-DV');
    expect($<HTMLSelectElement>('#dc-src')!.value).toBe('SRC-RQMS-DV');
  });
  it('[BH-db-catalog-012] 엑셀 읽기 상태 조회가 잠깐 실패(네트워크 · 503)해도 다시 조회해 다 읽으면 미리보기(TP5205-03)', async () => {
    const s = fakeDbcat('tda2');
    s.queue['POST /api/v1/dbcat/sources/SRC-RQMS-OP/previews'] = [{ status: 202, body: preview({ status: 'reading', ok: null, counts: null, diff: null }) }];
    s.queue[`GET /api/v1/dbcat/previews/${preview().id}`] = ['network', { status: 503, body: { code: 'SERVER_INTERNAL', message: '잠시 뒤 다시' } }, { status: 200, body: preview({ status: 'reading', ok: null, counts: null, diff: null }) }];
    renderApp('/db-catalog?system=RQMS', s.responder);
    await ready();
    await pick([csv('catalog.xlsx')]);
    await waitFor(() => expect(text('#dc-prev')).toContain('파일을 읽는 중입니다'));
    await waitFor(() => expect($$('#dc-prev .dc-kv b').map((b) => b.textContent)).toEqual(['6', '31', '9']), { timeout: 8000 });
    expect(s.sent.filter((x) => x.method === 'GET' && /previews\//.test(x.path)).length).toBe(4);
    expect(dim('#dc-save')).toBe(false);
  }, 12000);
  it.each([
    [404, 'NOT_FOUND', '미리보기가 만료됐거나 찾을 수 없습니다 — 파일을 다시 올리세요'],
    [403, 'FORBIDDEN', '권한이 바뀌어 이 작업을 할 수 없습니다 — 화면을 새로 고치세요'],
  ])('[BH-db-catalog-012] 엑셀 읽기 상태 조회가 %s(만료 · 권한)이면 ‘읽는 중’에 머물지 않고 이유를 보이고 저장을 막음(TP5205-03)', async (status, code, msg) => {
    const s = fakeDbcat('tda2');
    s.queue['POST /api/v1/dbcat/sources/SRC-RQMS-OP/previews'] = [{ status: 202, body: preview({ status: 'reading', ok: null, counts: null, diff: null }) }];
    s.queue[`GET /api/v1/dbcat/previews/${preview().id}`] = [{ status, body: { code, message: 'x' } }];
    renderApp('/db-catalog?system=RQMS', s.responder);
    await ready();
    await pick([csv('catalog.xlsx')]);
    await waitFor(() => expect(text('#dc-prev')).toContain(msg), { timeout: 3000 });
    expect(text('#dc-prev')).not.toContain('파일을 읽는 중입니다');
    expect(dim('#dc-save')).toBe(true);
    await act(async () => new Promise((r) => setTimeout(r, 1300)));
    expect(s.sent.filter((x) => x.method === 'GET' && /previews\//.test(x.path)).length).toBe(1);
  });
  // 비동기 읽기 무효화(C1 계약 V1-04) — 추적표에 V1-04 행이 없고, BH-012(파일 읽기 규칙) · R-04(추적표에서는 RBAC 행)를 단언하지 않으므로 행 태그를 달지 않는다(D-094 §6, TP5213-02). BH-037은 ‘수집 탭’ 묶음 시험이 단언
  it('V1-04 — 파일 A를 올리다 탭을 나갔다 와서 B를 올리면 늦게 끝난 A는 버리고 B 미리보기를 지킴(TP5205-04)', async () => {
    const s = fakeDbcat('tda2');
    let releaseA: (v: { status: number; body?: unknown }) => void = () => {};
    const idA = '00000000-0000-4000-8000-00000000000a';
    const idB = '00000000-0000-4000-8000-00000000000b';
    s.queue['POST /api/v1/dbcat/sources/SRC-RQMS-OP/previews'] = [new Promise((r) => (releaseA = r)), { status: 201, body: preview({ id: idB, counts: { t: 2, c: 3, k: 1 } }) }];
    renderApp('/db-catalog?system=RQMS', s.responder);
    await ready();
    await pick(three());
    await waitFor(() => expect(text('#dc-prev')).toContain('파일을 읽는 중입니다'));
    click('#dt-hist');
    await waitFor(() => expect(q().get('tab')).toBe('hist'));
    click('#dt-collect');
    await waitFor(() => expect($('#dc-file')).toBeTruthy());
    await pick(three());
    await waitFor(() => expect($$('#dc-prev .dc-kv b').map((b) => b.textContent)).toEqual(['2', '3', '1']));
    await act(async () => releaseA({ status: 201, body: preview({ id: idA, counts: { t: 9, c: 9, k: 9 } }) }));
    await waitFor(() => expect(s.sent.some((x) => x.method === 'DELETE' && x.path === `/api/v1/dbcat/previews/${idA}`)).toBe(true));
    expect($$('#dc-prev .dc-kv b').map((b) => b.textContent)).toEqual(['2', '3', '1']);
    expect(text('#dc-prev')).not.toContain('파일을 읽는 중입니다');
  });
});
