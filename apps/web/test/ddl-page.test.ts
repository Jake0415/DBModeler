// @vitest-environment jsdom
// DDL 출력 화면(SC-37 · M-7) — 가짜 outputs 서버로 기준 4종 · 띠 · 기준 선택 · 범위 칩 · 프리셋 · 옵션 · SQL 미리보기 · 출력 전 점검(게이트 B) ·
// 고칠 곳 링크 · 복사 · 내려받기(200 · 409 · 403 · 네트워크) · 권한(흐리게 + 이유) · 403 범위 밖 · 401 · 물리 미반영 띠 · ?focus= 강조.
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { provenanceLine } from '@neodb/rules';
import { renderApp } from './render';
import { CONF, ENDED, MODEL_BLOCK, MODEL_OK, REVIEW, WORK, fakeOutputs, hash64 as hashOf, installFetch, queryOf, sentOf, type FakeOutputs } from './outputsServer';
import { sys } from './catalogServer';
import { meOf } from './fixtures';
import { sampleSnapshot, useMemoryPort } from './modelFixtures';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const loc = () => screen.getByTestId('location').textContent;
const DDL = '/api/v1/areas/a1/ddl';
const sqlText = () => [...document.querySelectorAll('#sql .ln')].map((l) => l.textContent!.replace(/^\d+/, ''));

let clicks: string[] = [];
beforeEach(() => {
  clicks = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    clicks.push(this.download);
  });
  Object.defineProperty(URL, 'createObjectURL', { value: vi.fn(() => 'blob:x'), configurable: true });
  Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function open(path: string, who = 'tmodin', setup?: (f: FakeOutputs) => void) {
  const f = fakeOutputs(meOf(who));
  setup?.(f);
  installFetch(f);
  const view = renderApp(path, f.responder);
  await waitFor(() => expect(document.querySelectorAll('#sql .ln').length).toBeGreaterThan(0));
  return { f, view };
}

describe('기준 · 머리 · 띠(M-7)', () => {
  it('[BH-ddl-032][SC-37] 기준 없이 열면 서버 기본 = 최신 확정본 — 배지(성공 색) · 경로 · 제목 툴팁 · 띠 없음', async () => {
    const { f } = await open('/ddl?area=a1');
    expect(queryOf(sentOf(f, 'GET', DDL)[0]!)).not.toHaveProperty('basis');
    expect($('#vbadge').textContent).toBe('v3 확정본 · AP-2026-0012');
    expect($('#vbadge').className).toBe('badge b-success');
    expect($('#crumb-sys').textContent).toBe('통합ERP');
    expect($('#crumb-area').textContent).toBe('인사관리');
    expect($('#crumb-area').closest('a')!.getAttribute('href')).toBe('/system?system=ERP#area-a1');
    expect($('h1').getAttribute('title')).toBe('Oracle 19c · 스키마 ERP');
    expect($('#src-banner').hidden).toBe(true);
    expect($('#dl').getAttribute('aria-disabled')).toBeNull();
  });
  it('[BH-ddl-036][BH-ddl-011] SQL은 서버 문장 그대로 · 줄 번호 · 출처 주석 · ‘-- 오류:’ 줄은 경고 색 · 마크업 해석 없음', async () => {
    const { f } = await open('/ddl?area=a1');
    expect(sqlText()[1]).toBe(provenanceLine(CONF));
    expect($('#sql .ln i').textContent).toBe('1');
    f.queue.ddl = [
      {
        status: 200,
        body: { basis: CONF, sql: '-- 머리\n  NO <b>X</b>  -- 오류: 물리명 없음·무효\n', lineCount: 9, gate: { block: [], warn: [], counts: { tables: 1, relations: 0, block: 0, warn: 0 } }, provenance: { snapshotHash: null, typeRulesVer: 1, namingTemplate: { id: 'd', ver: 1 }, rendererVer: 1 }, fileName: 'x.sql' },
      },
    ];
    fireEvent.click($('#o-cm'));
    await waitFor(() => expect(sqlText()).toEqual(['-- 머리', '  NO <b>X</b>  -- 오류: 물리명 없음·무효']));
    expect(document.querySelectorAll('#sql .ln')[1]!.className).toBe('ln warn');
    expect(document.querySelector('#sql b')).toBeNull();
  });
  it('[BH-ddl-034] 작업본 — 경고 띠 · [v3 확정본으로 보기] · 내려받기 흐리게 + #dl-why 낭독 연결(F-011) · 눌러도 받지 않음 · 복사는 됨', async () => {
    const { f } = await open('/ddl?area=a1&src=work');
    expect(queryOf(sentOf(f, 'GET', DDL)[0]!).basis).toBe('work');
    expect($('#vbadge').textContent).toBe('v4 작업본 — 미리보기 · 승인 전(비공식)');
    expect($('#vbadge').className).toBe('badge b-warning');
    expect($('#src-banner').className).toBe('banner warning u-mb-8');
    expect($('#src-banner').textContent).toContain('미리보기 — 승인 전(비공식). 결재를 거치지 않은 작업본의 DDL입니다. 운영 반영용 DDL은 승인된 확정본에서 내려받으세요.');
    expect(screen.getByRole('link', { name: 'v3 확정본으로 보기' }).getAttribute('href')).toBe('/ddl?area=a1');
    expect($('#dl').getAttribute('aria-disabled')).toBe('true');
    expect($('#dl').title).toBe('승인된 확정본만 내려받을 수 있습니다');
    expect($('#dl').getAttribute('aria-describedby')).toBe('dl-why');
    expect($('#dl-why').textContent).toBe('내려받기: 승인된 확정본만 내려받을 수 있습니다');
    fireEvent.click($('#dl'));
    expect(await screen.findByText('승인된 확정본만 내려받을 수 있습니다 — 미리보기는 볼 수 있습니다')).toBeTruthy();
    expect(sentOf(f, 'POST', `${DDL}/download`)).toHaveLength(0);
    expect($('#copy').getAttribute('aria-disabled')).toBeNull();
  });
  it('[BH-ddl-032] 확정본이 없으면 서버가 작업본 — ‘아직 확정본이 없어’ 띠, 확정본 링크 없음', async () => {
    await open('/ddl?area=a1', 'tmodin', (f) => {
      f.copies = { work: { basis: WORK, model: MODEL_OK } };
      f.area.version = { ver: 1, state: 'edit', baseVer: null, rev: 1, work: null };
    });
    expect($('#src-banner').textContent).toContain('아직 확정본이 없어 작업본 미리보기를 보여 줍니다 — 확정 신청이 승인되면 내려받을 수 있습니다.');
    expect(screen.queryByRole('link', { name: /확정본으로 보기/ })).toBeNull();
    expect([...$<HTMLSelectElement>('#basis').options].map((o) => o.text)).toEqual(['v1 작업본 — 미리보기(승인 전)']);
  });
  it('[BH-ddl-035][BH-ddl-027] 결재 중 제출 사본(신청자 · 결재 담당자) — info 띠 · 검토용 배지 · 내려받기 가능 · 기준 선택에 제출 사본', async () => {
    const { f } = await open('/ddl?area=a1&snap=REQ-2026-0011', 'tmodin', (f) => {
      f.copies['snap:REQ-2026-0011'] = { basis: REVIEW, model: MODEL_OK };
      f.area.version = { ver: 4, state: 'review', baseVer: 3, rev: 1, work: null };
    });
    expect(queryOf(sentOf(f, 'GET', DDL)[0]!).snap).toBe('REQ-2026-0011');
    expect($('#vbadge').textContent).toBe('v4 제출 사본 · REQ-2026-0011 — 검토용');
    expect($('#src-banner').className).toBe('banner info u-mb-8');
    expect($('#src-banner').textContent).toContain('검토용 — 결재 중인 제출 사본(REQ-2026-0011). 신청자와 결재 담당자만 보고 내려받을 수 있습니다. 승인되면 이 사본이 확정본(공식)이 됩니다.');
    expect($('#dl').getAttribute('aria-disabled')).toBeNull();
    expect($<HTMLSelectElement>('#basis').value).toBe('snap:REQ-2026-0011');
    expect([...$<HTMLSelectElement>('#basis').options].map((o) => o.text)).toEqual(['v3 확정본 (공식)', 'v4 제출 사본 — 검토용(결재 중)']);
  });
  it('[BH-ddl-038] 반려 · 회수 사본 — 띠 · 배지 · 내려받기 흐리게 + 이유', async () => {
    await open('/ddl?area=a1&snap=REQ-2026-0009', 'tmodin', (f) => {
      f.copies['snap:REQ-2026-0009'] = { basis: ENDED, model: MODEL_OK };
    });
    expect($('#vbadge').textContent).toBe('v4 제출 사본 · REQ-2026-0009 (회수됨)');
    expect($('#src-banner').textContent).toContain('회수됨 제출 사본(REQ-2026-0009) — 공식 DDL이 아닙니다. 미리보기만 할 수 있습니다.');
    expect($('#dl').title).toBe('반려 · 회수된 제출 사본은 내려받을 수 없습니다 — 미리보기만');
  });
  it('[BH-ddl-005][BH-ddl-004] 볼 수 없는 결재 중 사본(403 FORBIDDEN) — 빈 미리보기 · 열람 제한 배지 · 띠 · 토스트 · 내려받기 이유', async () => {
    const f = fakeOutputs(meOf('tmodin'));
    f.copies['snap:REQ-2026-0011'] = { basis: REVIEW, model: MODEL_OK, hidden: {} };
    installFetch(f);
    renderApp('/ddl?area=a1&snap=REQ-2026-0011', f.responder);
    await waitFor(() => expect($('#vbadge')?.textContent).toBe('REQ-2026-0011 결재 중 · 열람 제한'));
    expect($('#src-banner').textContent).toContain('REQ-2026-0011 결재 중 · 열람 제한. 결재 중인 제출본은 신청자와 결재 담당자만 볼 수 있습니다.');
    expect(screen.getByRole('link', { name: 'v3 확정본으로 보기' })).toBeTruthy();
    expect(await screen.findByText('결재 중인 제출본은 신청자와 결재 담당자만 볼 수 있습니다')).toBeTruthy();
    expect($('#dl').title).toBe('결재 중인 제출 사본은 신청자와 결재 담당자만 내려받을 수 있습니다');
    expect(document.querySelectorAll('#sql .ln')).toHaveLength(0);
    expect($('#copy').getAttribute('aria-disabled')).toBe('true');
    expect(loc()).toBe('/ddl?area=a1&snap=REQ-2026-0011');
  });
  it('[BH-ddl-038] 볼 수 없는 반려 사본(403 detail.step) — 반려됨 · 열람 제한', async () => {
    const f = fakeOutputs(meOf('tmodin'));
    f.copies['snap:REQ-2026-0009'] = { basis: ENDED, model: MODEL_OK, hidden: { step: 'rejected' } };
    installFetch(f);
    renderApp('/ddl?area=a1&snap=REQ-2026-0009', f.responder);
    await waitFor(() => expect($('#vbadge')?.textContent).toBe('REQ-2026-0009 반려됨 · 열람 제한'));
    expect($('#dl').title).toBe('그 결재 문서를 볼 수 있는 사람만 내려받을 수 있습니다');
  });
  it('[BH-ddl-033] 기준을 바꾸면 주소를 바꿔 다시 읽고 초점은 #basis에(F-011)', async () => {
    const { f } = await open('/ddl?area=a1');
    $<HTMLSelectElement>('#basis').focus();
    fireEvent.change($('#basis'), { target: { value: 'work' } });
    await waitFor(() => expect(loc()).toBe('/ddl?area=a1&src=work'));
    await waitFor(() => expect($('#vbadge').textContent).toBe('v4 작업본 — 미리보기 · 승인 전(비공식)'));
    expect(queryOf(sentOf(f, 'GET', DDL).at(-1)!).basis).toBe('work');
    expect(document.activeElement).toBe($('#basis'));
  });
  it('[BH-ddl-003] 영역 화면 메뉴 — DDL 눌림, 사본이면 &snap= 유지 · 표준 맞추기 툴팁 ‘· 작업본 기준’', async () => {
    await open('/ddl?area=a1');
    const nav = screen.getByRole('navigation', { name: '인사관리 화면' });
    const links = [...nav.querySelectorAll('a')];
    expect(links.map((a) => a.textContent)).toEqual(['모델', '표준 맞추기', 'DDL', '산출물']);
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/model?area=a1', '/standardize?area=a1', '/ddl?area=a1', '/outputs?area=a1']);
    expect(links[2]!.getAttribute('aria-current')).toBe('page');
    cleanup();
    await open('/ddl?area=a1&snap=REQ-2026-0011', 'tmodin', (f) => {
      f.copies['snap:REQ-2026-0011'] = { basis: REVIEW, model: MODEL_OK };
    });
    const l2 = [...screen.getByRole('navigation', { name: '인사관리 화면' }).querySelectorAll('a')];
    expect(l2.map((a) => a.getAttribute('href'))).toEqual(['/model?area=a1&snap=REQ-2026-0011', '/standardize?area=a1', '/ddl?area=a1&snap=REQ-2026-0011', '/outputs?area=a1&snap=REQ-2026-0011']);
    expect(l2[1]!.title).toBe('표준 맞추기 · 작업본 기준');
  });
});

describe('범위 · 프리셋 · 옵션', () => {
  it('[BH-ddl-006][UIR-02][OUT-R01][ST-R09] 칩 — 기본 업무 영역 전체(숫자 = 점검 counts.tables), 시스템 전체 숫자는 scope=sys 점검으로, ‘범위 *’', async () => {
    const { f } = await open('/ddl?area=a1');
    await waitFor(() => expect($('[data-sc="all"]').textContent).toBe('업무 영역 전체 (2)'));
    expect($('[data-sc="all"]').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('범위 *')).toBeTruthy();
    await waitFor(() => expect(sentOf(f, 'GET', `${DDL}/gate`).some((s) => queryOf(s).scope === 'sys')).toBe(true));
    await waitFor(() => expect($('[data-sc="sys"]').textContent).toMatch(/^시스템 전체 \(\d+\) · 조회$/));
    expect($('[data-sc="pick"]').textContent).toBe('선택한 테이블 (0)');
  });
  it('[BH-ddl-008][OUT-R01] 시스템 전체 → 다시 읽고 차단 ‘시스템 전체는 조회용입니다’ · 복사 · 내려받기 흐리게', async () => {
    const { f } = await open('/ddl?area=a1');
    fireEvent.click($('[data-sc="sys"]'));
    await waitFor(() => expect(queryOf(sentOf(f, 'GET', DDL).at(-1)!).scope).toBe('sys'));
    await waitFor(() => expect($('#gb-body').textContent).toContain('시스템 전체는 조회용입니다 — 업무 영역별로 출력하세요'));
    expect($('#gb-banner').className).toBe('banner danger');
    expect($('#copy').getAttribute('aria-disabled')).toBe('true');
    expect($('#copy').title).toBe('차단 항목을 고쳐야 복사할 수 있습니다');
    expect($('#dl').title).toBe('차단 항목을 고쳐야 내려받을 수 있습니다');
  });
  it('[BH-ddl-007][BH-ddl-009][OUT-R01] 선택한 테이블 — 고르기 상자(물리명) · 0개면 차단 · 고르면 tables 쿼리 · 칩 숫자', async () => {
    const { f } = await open('/ddl?area=a1');
    fireEvent.click($('[data-sc="pick"]'));
    await waitFor(() => expect($('#gb-body').textContent).toContain('출력할 테이블이 없습니다 — 범위를 고르세요'));
    const sel = $<HTMLSelectElement>('#pick-t');
    // 702: 참조 · 지운 항목 제외, 물리명 순
    expect([...sel.options].map((o) => o.text)).toEqual(['DEPT', 'EMP']);
    sel.options[1]!.selected = true;
    fireEvent.change(sel);
    await waitFor(() => expect(queryOf(sentOf(f, 'GET', DDL).at(-1)!).tables).toBe('e1'));
    expect($('[data-sc="pick"]').textContent).toBe('선택한 테이블 (1)');
  });
  it('[BH-ddl-015][BH-ddl-014][BH-ddl-013] 프리셋 ALTER면 FK 끔(CREATE에서만) · 주석 끄면 COMMENT 문이 빠짐', async () => {
    const { f } = await open('/ddl?area=a1');
    expect(sqlText().some((l) => l.includes('COMMENT ON'))).toBe(true);
    fireEvent.click($('#o-cm'));
    await waitFor(() => expect(queryOf(sentOf(f, 'GET', DDL).at(-1)!).comments).toBe('false'));
    await waitFor(() => expect(sqlText().some((l) => l.includes('COMMENT ON'))).toBe(false));
    fireEvent.change($('#preset'), { target: { value: 'alter' } });
    await waitFor(() => expect(queryOf(sentOf(f, 'GET', DDL).at(-1)!)).toMatchObject({ preset: 'alter', fk: 'false' }));
    expect($<HTMLInputElement>('#o-fk').disabled).toBe(true);
    await waitFor(() => expect($('#dl').getAttribute('aria-disabled')).toBeNull());
  });
});

describe('출력 전 점검(게이트 B)', () => {
  it('[OUT-R02][BH-ddl-016][BH-ddl-020][BH-ddl-021] 차단(작업본) — 띠 · 요약 · 표 · [모델에서 열기] · [표준 맞추기] · 버튼 흐리게', async () => {
    await open('/ddl?area=a1&src=work', 'tmodin', (f) => {
      f.copies.work = { basis: WORK, model: MODEL_BLOCK };
    });
    expect($('#gb-banner').className).toBe('banner danger');
    expect($('#gb-text').textContent).toMatch(/^출력 전 점검: 차단 [1-9]\d* · 경고 \d+\. 차단 항목/);
    expect($('#gb-body .mline').textContent).toMatch(/^3테이블1관계[1-9]\d*차단\d+경고$/);
    const row = [...document.querySelectorAll('#gb-body tbody tr')].find((r) => r.textContent!.includes('임시표'))!;
    expect(row.querySelector('.badge')!.textContent).toBe('차단');
    expect(row.querySelector<HTMLAnchorElement>('a')!.getAttribute('href')).toBe('/model?area=a1&focus=e3');
    expect([...row.querySelectorAll('a')].map((a) => a.textContent)).toEqual(['모델에서 열기', '표준 맞추기']);
    expect($('#copy').getAttribute('aria-disabled')).toBe('true');
    expect($('#dl').title).toBe('승인된 확정본만 내려받을 수 있습니다');
  });
  it('[OUT-R02][BH-ddl-020][BH-ddl-021] 사본에 차단 — 사본 문구 · [모델에서 열기]는 &snap= 유지 · [표준 맞추기] 없음', async () => {
    await open('/ddl?area=a1&snap=REQ-2026-0011', 'tmodin', (f) => {
      f.copies['snap:REQ-2026-0011'] = { basis: REVIEW, model: MODEL_BLOCK };
    });
    expect($('#gb-text').textContent).toContain('이 사본에 차단 항목');
    const row = [...document.querySelectorAll('#gb-body tbody tr')].find((r) => r.textContent!.includes('임시표'))!;
    expect([...row.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')])).toEqual([['모델에서 열기', '/model?area=a1&focus=e3&snap=REQ-2026-0011']]);
    expect($('#dl').title).toBe('차단 항목을 고쳐야 내려받을 수 있습니다');
  });
  it('[OUT-R02][BH-ddl-017] 경고만 — 노랑 띠 · 경고 행(서버 문구 그대로) · 차단 0이면 버튼 켬', async () => {
    await open('/ddl?area=a1');
    expect($('#gb-banner').className).toBe('banner warning');
    expect($('#gb-text').textContent).toBe('출력 전 점검: 차단 0 · 경고 1. 표준 위반은 경고로 남고 예외 사유와 함께 출력합니다.');
    expect($('#gb-body').textContent).toContain('사원.사원명: 비표준 · 예외 사유 있음');
    expect($('#copy').getAttribute('aria-disabled')).toBeNull();
    expect($('#gb-body').textContent).toContain('문법·물리명 누락은 차단, 표준 위반은 경고 + 예외 사유로 진행합니다.');
  });
  it('[OUT-R02] 문제 없음 — 초록 띠 · 표 ‘문제 없음’', async () => {
    await open('/ddl?area=a1', 'tmodin', (f) => {
      f.copies.conf = { basis: CONF, model: { ...MODEL_OK, extra: {} } };
    });
    expect($('#gb-banner').className).toBe('banner success');
    expect($('#gb-body tbody').textContent).toBe('문제 없음');
  });
});

describe('복사 · 내려받기', () => {
  it('[BH-ddl-022] 복사 — sql 그대로 클립보드 · 토스트 줄 수(F-413) · 못 쓰면 ‘복사해서 쓰세요’', async () => {
    const write = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: write }, configurable: true });
    await open('/ddl?area=a1');
    const n = document.querySelectorAll('#sql .ln').length;
    fireEvent.click($('#copy'));
    expect(await screen.findByText(`SQL ${n}줄을 클립보드에 복사했습니다`)).toBeTruthy();
    expect((write.mock.calls[0] as unknown as [string])[0].split('\n')).toHaveLength(n);
    const prompt = vi.spyOn(window, 'prompt').mockReturnValue(null);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('no')) }, configurable: true });
    fireEvent.click($('#copy'));
    await waitFor(() => expect(prompt).toHaveBeenCalledWith('복사해서 쓰세요', (write.mock.calls[0] as unknown as [string])[0]));
  });
  it('[BH-ddl-023] 내려받기 200 — 본문(기준 · 옵션 · expectedHash = 받은 해시) · Content-Disposition 이름으로 저장 · 토스트', async () => {
    const { f } = await open('/ddl?area=a1');
    const n = document.querySelectorAll('#sql .ln').length;
    fireEvent.click($('#dl'));
    expect(await screen.findByText(`ERP_인사관리_v3.sql을(를) 내려받았습니다 — ${n}줄 · UTF-8 · 감사 로그에 기록`)).toBeTruthy();
    expect(sentOf(f, 'POST', `${DDL}/download`)[0]!.body).toEqual({ basis: 'confirmed', ver: 3, preset: 'create', scope: 'area', comments: true, fk: true, expectedHash: CONF.snapshotHash });
    expect(clicks).toEqual(['ERP_인사관리_v3.sql']);
  });
  it('[BH-ddl-023][BH-ddl-035] 검토용 사본 내려받기 — snap 본문 · 파일 이름 _REVIEW', async () => {
    const { f } = await open('/ddl?area=a1&snap=REQ-2026-0011', 'tmodin', (f) => {
      f.copies['snap:REQ-2026-0011'] = { basis: REVIEW, model: MODEL_OK };
    });
    fireEvent.click($('#dl'));
    await waitFor(() => expect(clicks).toEqual(['ERP_인사관리_v4_REVIEW.sql']));
    expect(sentOf(f, 'POST', `${DDL}/download`)[0]!.body).toMatchObject({ snap: 'REQ-2026-0011', expectedHash: REVIEW.snapshotHash });
  });
  it('[BH-ddl-039] 409 세 가지 · 403 — 받지 않고 다시 읽어 오류 알림', async () => {
    const cases: Array<[number, string, string]> = [
      [409, 'CONFLICT_STALE_REVISION', 'v3 확정본이 바뀌어 내려받지 않았습니다 — 지금 상태로 다시 열었습니다'],
      [409, 'CONFLICT_STATE', 'v3 확정본이 바뀌어 내려받지 않았습니다 — 지금 상태로 다시 열었습니다'],
      [409, 'CONFLICT_GATE_BLOCKED', '내려받지 않았습니다. 출력 전 점검에 차단 항목이 있습니다. 차단 항목을 고친 뒤 다시 하세요'],
      [403, 'FORBIDDEN_STALE_PERMISSION', '내려받기 권한이 바뀌어 내려받지 않았습니다 — 지금 권한으로 다시 열었습니다'],
    ];
    for (const [status, code, text] of cases) {
      const { f } = await open('/ddl?area=a1', 'tmodin', (f) => {
        f.copies.conf = { basis: { ...CONF, docId: null }, model: MODEL_OK };
        delete f.copies['snap:AP-2026-0012']; // 완료 문서 없음 → docId null(702 confirmedDoc)
      });
      const before = sentOf(f, 'GET', DDL).length;
      f.queue.download = [{ status, body: { code, message: code === 'CONFLICT_GATE_BLOCKED' ? text : '요청을 처리하지 않았습니다. 원인. 다음' } }];
      fireEvent.click($('#dl'));
      expect(await screen.findByText(text)).toBeTruthy();
      await waitFor(() => expect(sentOf(f, 'GET', DDL).length).toBeGreaterThan(before));
      expect(clicks).toEqual([]);
      cleanup();
      vi.unstubAllGlobals();
    }
  });
  it('[BH-ddl-039] 결재 중 사본 403 FORBIDDEN — 신청자 · 결재 담당자 문구 · 네트워크 실패는 다시 읽지 않음', async () => {
    const { f } = await open('/ddl?area=a1&snap=REQ-2026-0011', 'tmodin', (f) => {
      f.copies['snap:REQ-2026-0011'] = { basis: REVIEW, model: MODEL_OK };
    });
    f.queue.download = [{ status: 403, body: { code: 'FORBIDDEN', message: 'x', detail: { reason: 'snapshot' } } }, 'network'];
    fireEvent.click($('#dl'));
    expect(await screen.findByText('결재 중인 제출 사본은 신청자와 결재 담당자만 내려받을 수 있습니다 — 지금 권한으로 다시 열었습니다')).toBeTruthy();
    await waitFor(() => expect($('#dl').getAttribute('aria-busy')).toBeNull());
    const before = sentOf(f, 'GET', DDL).length;
    fireEvent.click($('#dl'));
    expect(await screen.findByText(/^내려받지 않았습니다\. /)).toBeTruthy();
    expect(sentOf(f, 'GET', DDL).length).toBe(before);
  });
});

describe('[F-489] 검토용 내려받기 403', () => {
  it('[F-489][BH-ddl-039] 결재 중 사본에서 일반 403 FORBIDDEN(detail.perm out.export) — 열람 제한이 아니라 권한 변경 안내 · 다시 읽기', async () => {
    const { f } = await open('/ddl?area=a1&snap=REQ-2026-0011', 'tmodin', (f) => {
      f.copies['snap:REQ-2026-0011'] = { basis: REVIEW, model: MODEL_OK };
    });
    f.queue.download = [{ status: 403, body: { code: 'FORBIDDEN', message: 'x', detail: { perm: 'out.export' } } }];
    const before = sentOf(f, 'GET', DDL).length;
    fireEvent.click($('#dl'));
    expect(await screen.findByText('내려받기 권한이 바뀌어 내려받지 않았습니다 — 지금 권한으로 다시 열었습니다')).toBeTruthy();
    expect(screen.queryByText(/신청자와 결재 담당자만 내려받을 수 있습니다/)).toBeNull();
    await waitFor(() => expect(sentOf(f, 'GET', DDL).length).toBeGreaterThan(before));
  });
});

describe('권한(흐리게 + 이유)', () => {
  it('[BH-ddl-024] 담당 시스템 밖 모델러 — 내려받기 흐리게 ‘담당 시스템의 DDL만’ · 미리보기 · 복사는 됨', async () => {
    await open('/ddl?area=a1', 'tmodin', (f) => {
      f.system = sys({ code: 'RQMS', name: '요구사항관리', schema: 'RQMS' });
      f.area.systemCode = 'RQMS';
    });
    expect($('#dl').getAttribute('aria-disabled')).toBe('true');
    expect($('#dl-why').textContent).toBe('내려받기: 담당 시스템의 DDL만 내려받을 수 있습니다');
    expect($('#copy').getAttribute('aria-disabled')).toBeNull();
    fireEvent.click($('#dl'));
    expect(await screen.findByText('담당 시스템의 DDL만 내려받을 수 있습니다 — 미리보기는 볼 수 있습니다')).toBeTruthy();
  });
  it('[BH-ddl-025] out.export 없는 계정(조회 전용 · Admin) — ‘조회 전용 — 내려받기는 …’ · 눌러도 토스트만', async () => {
    for (const who of ['tview', 'tadm']) {
      const { f } = await open('/ddl?area=a1', who);
      expect($('#dl').title).toBe('조회 전용 — 내려받기는 모델러 · DA · 기관 담당자 · 감리');
      fireEvent.click($('#dl'));
      expect(await screen.findByText('DDL 내려받기는 모델러 · DA · 기관 담당자 · 감리만 할 수 있습니다 — 조회 전용 계정은 미리보기만')).toBeTruthy();
      expect(sentOf(f, 'POST', `${DDL}/download`)).toHaveLength(0);
      cleanup();
      vi.unstubAllGlobals();
    }
  });
  it('[BH-ddl-001] 조회 범위 밖(403 FORBIDDEN_SCOPE) → 오류 화면(need · what) · 401 → 로그인', async () => {
    const f = fakeOutputs(meOf('tmod'));
    f.queue.ddl = [{ status: 403, body: { code: 'FORBIDDEN_SCOPE', message: 'x' } }];
    renderApp('/ddl?area=a1', f.responder);
    await waitFor(() => expect(loc()).toBe(`/error?code=403&need=${encodeURIComponent('이 시스템 조회 범위').replace(/%20/g, '+')}&what=${encodeURIComponent('통합ERP DDL').replace(/%20/g, '+')}`));
    cleanup();
    const g = fakeOutputs(meOf('tmod'));
    g.queue.ddl = [{ status: 401, body: { code: 'SESSION_EXPIRED', message: 'x' } }];
    renderApp('/ddl?area=a1', g.responder);
    await waitFor(() => expect(loc()).toBe('/login?from=%2Fddl%3Farea%3Da1&expired=1'));
  });
});

describe('영역 읽기 실패', () => {
  it('[BH-ddl-001] 영역 자체가 범위 밖(403 FORBIDDEN_SCOPE) → 오류 화면 · 서버 오류는 [다시 시도] · 영역 없음은 404', async () => {
    const f = fakeOutputs(meOf('tmod'));
    f.queue.area = [{ status: 403, body: { code: 'FORBIDDEN_SCOPE', message: 'x' } }];
    renderApp('/ddl?area=a1', f.responder);
    // 영역 거부는 시스템 코드가 없다 — 빈 &scope=로 범위 문구 분기(F-1769 · 목업 ddl.html 87)
    await waitFor(() => expect(loc()).toBe(`/error?code=403&need=${encodeURIComponent('이 시스템 조회 범위').replace(/%20/g, '+')}&what=DDL&scope=`));
    cleanup();
    const g = fakeOutputs(meOf('tmodin'));
    g.queue.area = [{ status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } }];
    installFetch(g);
    renderApp('/ddl?area=a1', g.responder);
    fireEvent.click(await screen.findByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(document.querySelectorAll('#sql .ln').length).toBeGreaterThan(0));
    cleanup();
    renderApp('/ddl', g.responder);
    await waitFor(() => expect(loc()).toBe('/error?code=404'));
  });
});

describe('범위 거부의 시스템 코드(F-1260 · D-123 ⑤ · TP4203-01)', () => {
  const need = encodeURIComponent('이 시스템 조회 범위').replace(/%20/g, '+');
  it('[TP4203-01] 서버가 detail.systemCode(사용자 입력 코드)를 돌려주면 403 주소에 &scope= — 오류 화면 [담당 시스템 추가 요청]으로 이어진다', async () => {
    const f = fakeOutputs(meOf('tmod'));
    f.queue.ddl = [{ status: 403, body: { code: 'FORBIDDEN_SCOPE', message: 'x', detail: { systemCode: 'SCM' } } }];
    renderApp('/ddl?area=a1', f.responder);
    await waitFor(() => expect(loc()).toBe(`/error?code=403&need=${need}&what=${encodeURIComponent('통합ERP DDL').replace(/%20/g, '+')}&scope=SCM`));
    cleanup();
    const g = fakeOutputs(meOf('tmod'));
    g.queue.area = [{ status: 403, body: { code: 'FORBIDDEN_SCOPE', message: 'x', detail: { systemCode: 'SCM' } } }];
    renderApp('/ddl?area=a1', g.responder);
    await waitFor(() => expect(loc()).toBe(`/error?code=403&need=${need}&what=DDL&scope=SCM`));
  });
  it('[TP4203-01][F-1769] 코드가 없거나(영역 거부) 꼴이 틀리면 코드를 싣지 않고 빈 &scope=(존재 숨김 + 범위 문구 — 목업 ddl.html 87 · outputs.html 101)', async () => {
    const f = fakeOutputs(meOf('tmod'));
    f.queue.area = [{ status: 403, body: { code: 'FORBIDDEN_SCOPE', message: 'x', detail: { systemCode: 'a b<' } } }];
    renderApp('/ddl?area=a1', f.responder);
    await waitFor(() => expect(loc()).toBe(`/error?code=403&need=${need}&what=DDL&scope=`));
    cleanup();
    const g = fakeOutputs(meOf('tmod'));
    g.queue.area = [{ status: 403, body: { code: 'FORBIDDEN_SCOPE', message: 'x' } }];
    renderApp('/outputs?area=a1', g.responder);
    await waitFor(() => expect(loc()).toBe(`/error?${new URLSearchParams({ code: '403', need: '이 시스템 조회 범위', what: '산출물', scope: '' }).toString()}`));
  });
  it('[F-1769] FORBIDDEN(역할 거부)은 범위 분기가 아니다 — scope 없이 역할 문구 갈래', async () => {
    const f = fakeOutputs(meOf('tmod'));
    f.queue.area = [{ status: 403, body: { code: 'FORBIDDEN', message: 'x' } }];
    renderApp('/ddl?area=a1', f.responder);
    await waitFor(() => expect(loc()).toMatch(/^\/error\?code=403/));
    expect(loc()).not.toContain('scope=');
  });
});

describe('계약 밖 선택 칸(D-041 ②) · 상태', () => {
  it('[BH-ddl-042] 물리 미반영 n건 — 경고 띠 + [모델에서 반영](model.edit만)', async () => {
    await open('/ddl?area=a1&src=work', 'tmodin', (f) => {
      f.syncPending = 2;
    });
    expect($('#sync-banner').hidden).toBe(false);
    expect($('#sync-banner').textContent).toContain('논리 변경 2건이 물리에 반영되지 않았습니다 — 이 DDL에는 빠져 있습니다');
    expect(screen.getByRole('link', { name: '모델에서 반영' }).getAttribute('href')).toBe('/model?area=a1&mode=P');
    cleanup();
    vi.unstubAllGlobals();
    await open('/ddl?area=a1&src=work', 'tview', (f) => {
      f.syncPending = 2;
    });
    expect($('#sync-banner').hidden).toBe(false);
    expect(screen.queryByRole('link', { name: '모델에서 반영' })).toBeNull();
  });
  it('[BH-ddl-026] ?focus=<엔터티> — 그 테이블 첫 줄 강조, 범위에 없으면 토스트', async () => {
    await open('/ddl?area=a1&focus=e2');
    await waitFor(() => expect(document.querySelector('#sql .ln.thl')?.textContent).toContain('DEPT'));
    cleanup();
    vi.unstubAllGlobals();
    const f = fakeOutputs(meOf('tmodin'));
    f.queue.ddl = [{ status: 200, body: { basis: CONF, sql: '-- 머리', lineCount: 1, gate: { block: [], warn: [], counts: { tables: 0, relations: 0, block: 0, warn: 0 } }, provenance: { snapshotHash: 'h', typeRulesVer: 1, namingTemplate: { id: 'd', ver: 1 }, rendererVer: 1 }, fileName: 'x.sql', tables: [{ id: 'e2', phys: 'DEPT', name: '부서' }], lineEntity: [null] } }];
    installFetch(f);
    renderApp('/ddl?area=a1&focus=e2', f.responder);
    expect(await screen.findByText('‘부서’은(는) 지금 범위의 DDL에 없습니다')).toBeTruthy();
  });
  it('[BH-ddl-043][BH-ddl-044][BH-ddl-045][BH-ddl-037] 지움 · 물리 반영 대기 · 변경 없음 · 재추가 주석은 서버 문장 그대로 보여 줌', async () => {
    const lines = ['-- 논리에서 지움 — 물리에 반영 대기(반영하면 이 테이블이 빠집니다)', '-- 변경 없음 — v3 확정본과 같습니다', '-- 재추가: 운영 데이터 확인 필요 (컬럼 X을(를) 지우고 다시 추가함)', 'ALTER TABLE ERP.EMP ADD CONSTRAINT F FOREIGN KEY (A) REFERENCES ERP.DEPT (A) ON DELETE CASCADE;'];
    const f = fakeOutputs(meOf('tmodin'));
    f.queue.ddl = [{ status: 200, body: { basis: WORK, sql: lines.join('\n'), lineCount: 4, gate: { block: [], warn: [{ id: 'GB-READD', lvl: 'warn', msg: '사원.X: 같은 컬럼명으로 다시 추가됨 — 운영 데이터 확인 필요', entityId: 'e1', attrId: 'a1', fix: 'model' }], counts: { tables: 2, relations: 1, block: 0, warn: 1 } }, provenance: { snapshotHash: null, typeRulesVer: 1, namingTemplate: { id: 'd', ver: 1 }, rendererVer: 1 }, fileName: 'x.sql' } }];
    installFetch(f);
    renderApp('/ddl?area=a1&src=work', f.responder);
    await waitFor(() => expect(sqlText()).toEqual(lines));
    expect($('#gb-body').textContent).toContain('사원.X: 같은 컬럼명으로 다시 추가됨 — 운영 데이터 확인 필요');
    // 계약 밖 칸이 없으면 선택한 테이블 칩 · 물리 미반영 띠를 숨긴다
    expect(document.querySelector('[data-sc="pick"]')).toBeNull();
    expect($('#sync-banner').hidden).toBe(true);
  });
  it('[SC-37] 불러오기 실패 — 문구 + [다시 시도]로 다시 읽음 · 로딩 표시', async () => {
    const f = fakeOutputs(meOf('tmodin'));
    f.queue.ddl = [{ status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } }];
    installFetch(f);
    let release: () => void = () => {};
    const held = new Promise<void>((r) => (release = r));
    renderApp('/ddl?area=a1', async (url, init) => {
      if (new URL(url, 'http://x').pathname === DDL) await held;
      return f.responder(url, init);
    });
    expect(await screen.findByText('불러오는 중…')).toBeTruthy();
    release();
    const retry = await screen.findByRole('button', { name: '다시 시도' });
    expect(screen.getByRole('alert').textContent).toContain('DDL을 불러오지 못했습니다');
    await act(async () => {
      fireEvent.click(retry);
    });
    await waitFor(() => expect(document.querySelectorAll('#sql .ln').length).toBeGreaterThan(0));
  });
});

describe('수정 1(TP2703)', () => {
  /** 다음 DDL 요청을 붙잡아 두는 응답기 — 새 미리보기를 기다리는 동안 */
  const holdable = (f: FakeOutputs) => {
    const st = { hold: false, release: () => {} };
    const responder: typeof f.responder = async (url, init) => {
      if (st.hold && new URL(url, 'http://x').pathname === DDL) {
        await new Promise<void>((r) => (st.release = r));
      }
      return f.responder(url, init);
    };
    return { st, responder };
  };
  it('[TP2703-01] 옵션을 바꾼 뒤 새 미리보기가 올 때까지 복사 · 내려받기 흐리게, 내려받기는 보이는 미리보기와 같은 조건', async () => {
    const f = fakeOutputs(meOf('tmodin'));
    installFetch(f);
    const h = holdable(f);
    renderApp('/ddl?area=a1', h.responder);
    await waitFor(() => expect(document.querySelectorAll('#sql .ln').length).toBeGreaterThan(0));
    h.st.hold = true;
    fireEvent.click($('#o-cm'));
    await waitFor(() => expect($('#dl').title).toBe('새 미리보기를 받는 중'));
    expect($('#copy').getAttribute('aria-disabled')).toBe('true');
    expect($('#copy').title).toBe('새 미리보기를 받는 중');
    fireEvent.click($('#dl'));
    fireEvent.click($('#copy'));
    expect(sentOf(f, 'POST', `${DDL}/download`)).toHaveLength(0);
    h.st.hold = false;
    h.st.release();
    await waitFor(() => expect($('#dl').getAttribute('aria-disabled')).toBeNull());
    fireEvent.click($('#dl'));
    await waitFor(() => expect(sentOf(f, 'POST', `${DDL}/download`)).toHaveLength(1));
    expect(sentOf(f, 'POST', `${DDL}/download`)[0]!.body).toMatchObject({ comments: false, expectedHash: CONF.snapshotHash });
  });
  it('[TP2703-03] 403 · 409 뒤 계정 권한 · 영역 버전도 다시 읽어 버튼 · 선택지 갱신, FORBIDDEN_SCOPE는 범위 오류 화면', async () => {
    const { f } = await open('/ddl?area=a1');
    expect([...$<HTMLSelectElement>('#basis').options].map((o) => o.value)).toEqual(['conf', 'work']);
    f.me = meOf('tview');
    f.area = { ...f.area, version: { ver: 4, state: 'review', baseVer: 3, rev: 2, work: null } };
    f.queue.download = [{ status: 403, body: { code: 'FORBIDDEN_STALE_PERMISSION', message: 'x' } }];
    fireEvent.click($('#dl'));
    expect(await screen.findByText('내려받기 권한이 바뀌어 내려받지 않았습니다 — 지금 권한으로 다시 열었습니다')).toBeTruthy();
    await waitFor(() => expect($('#dl').title).toBe('조회 전용 — 내려받기는 모델러 · DA · 기관 담당자 · 감리'));
    await waitFor(() => expect([...$<HTMLSelectElement>('#basis').options].map((o) => o.value)).toEqual(['conf']));
    cleanup();
    vi.unstubAllGlobals();
    const g = await open('/ddl?area=a1');
    g.f.queue.download = [{ status: 403, body: { code: 'FORBIDDEN_SCOPE', message: 'x' } }];
    fireEvent.click($('#dl'));
    await waitFor(() => expect(loc()).toBe(`/error?code=403&need=${encodeURIComponent('이 시스템 조회 범위').replace(/%20/g, '+')}&what=${encodeURIComponent('통합ERP DDL').replace(/%20/g, '+')}`));
  });
  it('[TP2703-04][BH-ddl-023] 미리보기 piiCount가 있으면 내려받기 전에 사유 창(개인정보 컬럼 수 안내) — 빈 값 · 500자 넘음 검사 · 사유를 넣어 한 번에 요청', async () => {
    const { f } = await open('/ddl?area=a1', 'tmodin', (x) => {
      x.piiAttrs = ['a12'];
    });
    fireEvent.click($('#dl'));
    const dlg = await screen.findByRole('dialog', { name: '개인정보 컬럼이 든 DDL 내려받기' });
    expect(sentOf(f, 'POST', `${DDL}/download`)).toHaveLength(0);
    expect(dlg.textContent).toContain('개인정보 컬럼 1개가 들어 있습니다 — 내려받기 기록과 함께 감사 로그에 남습니다');
    fireEvent.click(screen.getByRole('button', { name: '확인' }));
    expect(screen.getByText('사유을(를) 적어 주세요')).toBeTruthy();
    fireEvent.change($('#rsn-in'), { target: { value: 'x'.repeat(501) } });
    fireEvent.click(screen.getByRole('button', { name: '확인' }));
    expect(screen.getByText('사유는 500자까지 적을 수 있습니다')).toBeTruthy();
    fireEvent.change($('#rsn-in'), { target: { value: '  감리 제출용  ' } });
    fireEvent.click(screen.getByRole('button', { name: '확인' }));
    await waitFor(() => expect(clicks).toEqual(['ERP_인사관리_v3.sql']));
    const posts = sentOf(f, 'POST', `${DDL}/download`);
    expect(posts).toHaveLength(1);
    expect(posts[0]!.body).toMatchObject({ reason: '감리 제출용', expectedHash: CONF.snapshotHash });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('[TP2703-04][BH-ddl-023] 미리보기가 몰라도 서버가 사유를 요구하면(400 field reason · detail.piiCount) 사유 창 → 사유를 넣어 다시 요청', async () => {
    const { f } = await open('/ddl?area=a1');
    f.queue.download = [{ status: 400, body: { code: 'VALIDATION_REQUIRED_INPUT', message: '저장하지 않았습니다. 사유을(를) 입력하지 않았습니다. 사유을(를) 입력하세요', field: 'reason', detail: { piiCount: 3 } } }];
    fireEvent.click($('#dl'));
    const dlg = await screen.findByRole('dialog', { name: '개인정보 컬럼이 든 DDL 내려받기' });
    expect(dlg.textContent).toContain('개인정보 컬럼 3개가 들어 있습니다');
    fireEvent.change($('#rsn-in'), { target: { value: '감리' } });
    fireEvent.click(screen.getByRole('button', { name: '확인' }));
    await waitFor(() => expect(clicks).toEqual(['ERP_인사관리_v3.sql']));
    const posts = sentOf(f, 'POST', `${DDL}/download`);
    expect(posts).toHaveLength(2);
    expect(posts[0]!.body).not.toHaveProperty('reason');
    expect(posts[1]!.body).toMatchObject({ reason: '감리' });
  });
});

describe('수정 2(TP2703-R1)', () => {
  it('[TP2703-R1-01] 옵션 A → B → A — 캐시된 A가 보여도 새 A 응답이 올 때까지 복사 · 내려받기 흐리게', async () => {
    const f = fakeOutputs(meOf('tmodin'));
    installFetch(f);
    const st = { hold: false, release: () => {} };
    renderApp('/ddl?area=a1', async (url, init) => {
      if (st.hold && new URL(url, 'http://x').pathname === DDL) await new Promise<void>((r) => (st.release = r));
      return f.responder(url, init);
    });
    await waitFor(() => expect(document.querySelectorAll('#sql .ln').length).toBeGreaterThan(0));
    fireEvent.click($('#o-cm'));
    await waitFor(() => expect($('#dl').getAttribute('aria-disabled')).toBeNull());
    st.hold = true;
    fireEvent.click($('#o-cm'));
    await waitFor(() => expect($('#dl').title).toBe('새 미리보기를 받는 중'));
    expect($('#copy').getAttribute('aria-disabled')).toBe('true');
    fireEvent.click($('#dl'));
    expect(sentOf(f, 'POST', `${DDL}/download`)).toHaveLength(0);
    st.hold = false;
    st.release();
    await waitFor(() => expect($('#dl').getAttribute('aria-disabled')).toBeNull());
    fireEvent.click($('#dl'));
    await waitFor(() => expect(sentOf(f, 'POST', `${DDL}/download`)).toHaveLength(1));
    expect(sentOf(f, 'POST', `${DDL}/download`)[0]!.body).toMatchObject({ comments: true });
  });
});

describe('703b(F-446 · 702 실제 계약)', () => {
  it('[F-446][BH-ddl-022][BH-ddl-023] 옵션 A → B → A 뒤 새 A 조회가 500이면 캐시된 A로 복사 · 내려받기를 켜지 않음 · [다시 시도] 성공 뒤 켬', async () => {
    const { f } = await open('/ddl?area=a1');
    fireEvent.click($('#o-cm'));
    await waitFor(() => expect($('#dl').getAttribute('aria-disabled')).toBeNull());
    f.queue.ddl = [{ status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } }];
    fireEvent.click($('#o-cm'));
    const again = await screen.findByRole('button', { name: '다시 시도' });
    expect(document.querySelectorAll('#sql .ln').length).toBeGreaterThan(0);
    expect($('#dl').getAttribute('aria-disabled')).toBe('true');
    expect($('#copy').getAttribute('aria-disabled')).toBe('true');
    fireEvent.click($('#dl'));
    fireEvent.click($('#copy'));
    expect(sentOf(f, 'POST', `${DDL}/download`)).toHaveLength(0);
    fireEvent.click(again);
    await waitFor(() => expect($('#dl').getAttribute('aria-disabled')).toBeNull());
    expect($('#copy').getAttribute('aria-disabled')).toBeNull();
  });
});

describe('703b — 702 실제 응답 · 오류(F-442)', () => {
  it('[F-442][BH-ddl-005][BH-ddl-032] 볼 수 있는 기준이 없으면 403 FORBIDDEN detail.reason snapshot → 열람 제한(오류 화면 아님)', async () => {
    const f = fakeOutputs(meOf('tmodin'), { area: { version: { ver: 4, state: 'review', baseVer: null, rev: 1, work: null } } });
    f.copies = { 'snap:REQ-2026-0011': { basis: REVIEW, model: MODEL_OK, hidden: {} }, work: { basis: WORK, model: MODEL_OK, hidden: {} } };
    installFetch(f);
    renderApp('/ddl?area=a1', f.responder);
    await waitFor(() => expect($('#vbadge')?.textContent).toBe('v4 결재 중 · 열람 제한'));
    expect(loc()).toBe('/ddl?area=a1');
    expect($('#dl').title).toBe('결재 중인 제출 사본은 신청자와 결재 담당자만 내려받을 수 있습니다');
  });
  it('[F-442][BH-ddl-005] snapshot 사유가 없는 403 FORBIDDEN은 열람 제한으로 그리지 않음', async () => {
    const f = fakeOutputs(meOf('tmodin'));
    f.queue.ddl = [{ status: 403, body: { code: 'FORBIDDEN', message: '이 화면을 볼 수 없습니다' } }];
    installFetch(f);
    renderApp('/ddl?area=a1&snap=REQ-2026-0011', f.responder);
    await waitFor(() => expect(loc()).not.toBe('/ddl?area=a1&snap=REQ-2026-0011'));
    expect(document.querySelector('#vbadge')?.textContent ?? '').not.toContain('열람 제한');
  });
  it('[F-442][BH-ddl-039] 그사이 반려 · 회수됨 — 409 CONFLICT_STATE detail { reason ended, step } → 지금 단계를 알리고 다시 읽음', async () => {
    const { f } = await open('/ddl?area=a1&snap=REQ-2026-0011', 'tmodin', (x) => {
      x.copies['snap:REQ-2026-0011'] = { basis: REVIEW, model: MODEL_OK };
    });
    f.copies['snap:REQ-2026-0011'] = { basis: { ...REVIEW, kind: 'ended', step: 'withdrawn' }, model: MODEL_OK };
    fireEvent.click($('#dl'));
    expect(await screen.findByText('REQ-2026-0011의 상태가 바뀌어(회수됨) 내려받지 않았습니다 — 지금 상태로 다시 열었습니다')).toBeTruthy();
    await waitFor(() => expect($('#vbadge').textContent).toBe('v4 제출 사본 · REQ-2026-0011 (회수됨)'));
    expect(clicks).toEqual([]);
  });
  it('[F-442][BH-ddl-039] 그사이 승인됨 — 본문 basis와 지금 kind가 달라 409 CONFLICT_STALE_REVISION detail.kind → ‘확정됨’', async () => {
    const { f } = await open('/ddl?area=a1&snap=REQ-2026-0011', 'tmodin', (x) => {
      x.copies['snap:REQ-2026-0011'] = { basis: REVIEW, model: MODEL_OK };
    });
    f.copies['snap:REQ-2026-0011'] = { basis: { ...REVIEW, kind: 'confirmed', official: true }, model: MODEL_OK };
    fireEvent.click($('#dl'));
    expect(await screen.findByText('REQ-2026-0011의 상태가 바뀌어(확정됨) 내려받지 않았습니다 — 지금 상태로 다시 열었습니다')).toBeTruthy();
    expect(sentOf(f, 'POST', `${DDL}/download`)[0]!.body).toMatchObject({ basis: 'review', snap: 'REQ-2026-0011', expectedHash: REVIEW.snapshotHash });
    expect(clicks).toEqual([]);
  });
  it('[F-442][BH-ddl-042] 실제 서버는 syncPending을 보내지 않음 — 작업본이어도 물리 미반영 띠 없음', async () => {
    const { f } = await open('/ddl?area=a1&src=work');
    expect(sentOf(f, 'GET', DDL).length).toBeGreaterThan(0);
    expect($('#sync-banner').hidden).toBe(true);
  });
});

describe('703b 수정 2 — 가짜 서버 판정 · 본문 검사를 702 실제와 맞춤(TP2703b-02 · 03)', () => {
  const call = async (f: FakeOutputs, url: string, init: RequestInit = {}) => (await f.responder(url, init)) as { status: number; body: { code?: string; field?: string; basis?: { docId: string | null } } };
  const post = (f: FakeOutputs, body: unknown) => call(f, `${DDL}/download`, { method: 'POST', body: JSON.stringify(body) });
  const H = hashOf('c0ffee12');
  const done = (docId: string, at: string, hidden?: boolean) => ({ basis: { ...CONF, docId, snapshotHash: H }, model: MODEL_OK, at, ...(hidden ? { hidden: {} } : {}) });

  it('[TP2703b-02] 같은 사본 완료 문서 2개 — 최근 것이 숨겨지면 볼 수 있는 이전 것, 둘 다 보이면 최근 것(요청 문서와 상관없이 at 내림차순)', async () => {
    const f = fakeOutputs(meOf('tmodin'));
    f.copies['snap:AP-OLD'] = done('AP-OLD', '2026-11-01T00:00:00Z');
    f.copies['snap:AP-NEW'] = done('AP-NEW', '2026-12-01T00:00:00Z', true);
    expect((await call(f, `${DDL}?snap=AP-NEW`)).body.basis?.docId).toBe('AP-OLD');
    f.copies['snap:AP-NEW'] = done('AP-NEW', '2026-12-01T00:00:00Z');
    expect((await call(f, `${DDL}?snap=AP-OLD`)).body.basis?.docId).toBe('AP-NEW');
    f.copies['snap:AP-OLD'] = done('AP-OLD', '2026-11-01T00:00:00Z', true);
    f.copies['snap:AP-NEW'] = done('AP-NEW', '2026-12-01T00:00:00Z', true);
    expect((await call(f, `${DDL}?snap=AP-OLD`)).body.basis?.docId).toBeNull();
  });
  it('[TP2703b-02] 결재 중 사본이 여럿 — 작업본 열람은 열린 버전에 연결된 문서로 판정', async () => {
    const f = fakeOutputs(meOf('tmodin'), { area: { version: { ver: 4, state: 'review', baseVer: 3, rev: 1, work: null } } });
    const OTHER = hashOf('0dd0dd00');
    f.copies['snap:REQ-STALE'] = { basis: { ...REVIEW, docId: 'REQ-STALE', snapshotHash: OTHER }, model: MODEL_OK, hidden: {} };
    f.copies['snap:REQ-2026-0011'] = { basis: REVIEW, model: MODEL_OK };
    f.openSnap = REVIEW.snapshotHash;
    expect((await call(f, `${DDL}?basis=work`)).status).toBe(200);
    f.copies['snap:REQ-STALE'] = { basis: { ...REVIEW, docId: 'REQ-STALE', snapshotHash: OTHER }, model: MODEL_OK };
    f.copies['snap:REQ-2026-0011'] = { basis: REVIEW, model: MODEL_OK, hidden: {} };
    const r = await call(f, `${DDL}?basis=work`);
    expect([r.status, r.body.code]).toEqual([403, 'FORBIDDEN']);
  });
  it('[F-496] 기본 · basis=confirmed — 같은 사본을 가리키는 완료 문서가 없으면 docId null(702 confirmedDoc), 있으면 그 문서', async () => {
    const f = fakeOutputs(meOf('tmodin'));
    delete f.copies['snap:AP-2026-0012'];
    expect((await call(f, DDL)).body.basis?.docId).toBeNull();
    expect((await call(f, `${DDL}?basis=confirmed&ver=3`)).body.basis?.docId).toBeNull();
    // 다른 사본(해시 다름)을 가리키는 완료 문서는 고르지 않는다
    f.copies['snap:AP-OTHER'] = { basis: { ...CONF, docId: 'AP-OTHER', snapshotHash: hashOf('abcabc12') }, model: MODEL_OK };
    expect((await call(f, DDL)).body.basis?.docId).toBeNull();
    f.copies['snap:AP-2026-0012'] = { basis: CONF, model: MODEL_OK };
    expect((await call(f, DDL)).body.basis?.docId).toBe('AP-2026-0012');
    expect((await call(f, `${DDL}?basis=confirmed&ver=3`)).body.basis?.docId).toBe('AP-2026-0012');
  });
  it('[F-496] 열린 버전(결재 중)에 연결된 사본이 없으면 다른 결재 중 사본을 고르지 않음 — 작업본 403 snapshot · basis=review 404', async () => {
    const f = fakeOutputs(meOf('tmodin'), { area: { version: { ver: 4, state: 'review', baseVer: 3, rev: 1, work: null } } });
    f.copies = { 'snap:REQ-OTHER': { basis: { ...REVIEW, docId: 'REQ-OTHER', ver: 2, snapshotHash: hashOf('0be0be00') }, model: MODEL_OK }, work: { basis: WORK, model: MODEL_OK } };
    f.openSnap = null;
    const w = await call(f, `${DDL}?basis=work`);
    expect([w.status, w.body.code]).toEqual([403, 'FORBIDDEN']);
    expect((await call(f, `${DDL}?basis=review`)).status).toBe(404);
    const d = await call(f, DDL);
    expect([d.status, d.body.code]).toEqual([403, 'FORBIDDEN']);
  });
  it('[F-496] 열린 버전이 작업 중(edit)이면 기본 · basis=review가 결재 중 사본을 돌려주지 않음 — 기본 = 작업본 · review 404', async () => {
    const f = fakeOutputs(meOf('tmodin'));
    f.copies = { 'snap:REQ-2026-0011': { basis: REVIEW, model: MODEL_OK }, work: { basis: WORK, model: MODEL_OK } };
    f.openSnap = REVIEW.snapshotHash;
    const d = await call(f, DDL);
    expect([d.status, (d.body as { basis?: { kind: string } }).basis?.kind]).toEqual([200, 'work']);
    expect((await call(f, `${DDL}?basis=review`)).status).toBe(404);
  });
  it('[TP2704-01] 해시는 같고 사본 ID가 다른 사본 — 열린 버전 · 확정본 docId는 사본 ID로 대조(702 reviewDocOf · confirmedDoc snapshotId)', async () => {
    // 결재 중: 같은 내용(해시)의 다른 사본에 더 최근 결재 중 문서가 있어도 열린 버전에 연결된 사본의 문서를 고른다
    const f = fakeOutputs(meOf('tmodin'), { area: { version: { ver: 4, state: 'review', baseVer: 3, rev: 1, work: null } } });
    f.copies = {
      'snap:REQ-2026-0011': { basis: REVIEW, model: MODEL_OK, snapshotId: 'S-OPEN', at: '2026-11-01T00:00:00Z' },
      'snap:REQ-TWIN': { basis: { ...REVIEW, docId: 'REQ-TWIN' }, model: MODEL_OK, snapshotId: 'S-TWIN', at: '2026-12-01T00:00:00Z', hidden: {} },
      work: { basis: WORK, model: MODEL_OK },
    };
    f.openSnap = 'S-OPEN';
    const r = await call(f, `${DDL}?basis=review`);
    expect([r.status, r.body.basis?.docId]).toEqual([200, 'REQ-2026-0011']);
    expect((await call(f, `${DDL}?basis=work`)).status).toBe(200);
    // 연결이 다른 사본이면 해시가 같아도 고르지 않는다
    f.openSnap = 'S-NONE';
    expect((await call(f, `${DDL}?basis=review`)).status).toBe(404);
    // 확정본: 같은 해시의 다른 사본을 가리키는 더 최근 완료 문서의 docId를 붙이지 않는다
    const g = fakeOutputs(meOf('tmodin'));
    g.copies = {
      conf: { basis: CONF, model: MODEL_OK, snapshotId: 'S-CONF' },
      'snap:AP-2026-0012': { basis: CONF, model: MODEL_OK, snapshotId: 'S-CONF', at: '2026-11-01T00:00:00Z' },
      'snap:AP-TWIN': { basis: { ...CONF, docId: 'AP-TWIN' }, model: MODEL_OK, snapshotId: 'S-TWIN', at: '2026-12-01T00:00:00Z' },
    };
    expect((await call(g, DDL)).body.basis?.docId).toBe('AP-2026-0012');
    expect((await call(g, `${DDL}?basis=confirmed&ver=3`)).body.basis?.docId).toBe('AP-2026-0012');
    expect((await call(g, `${DDL}?snap=AP-TWIN`)).body.basis?.docId).toBe('AP-TWIN');
    delete g.copies['snap:AP-2026-0012'];
    expect((await call(g, DDL)).body.basis?.docId).toBeNull();
  });
  it('[TP2703b-03] 내려받기 본문 — 숫자 snap 400 VALIDATION_FORMAT · tables 2,000개 초과 400 VALIDATION_MALFORMED, 권한 없는 계정도 400이 먼저', async () => {
    const base = { preset: 'create', scope: 'area', expectedHash: CONF.snapshotHash };
    for (const who of ['tmodin', 'tview']) {
      const f = fakeOutputs(meOf(who));
      const a = await post(f, { ...base, snap: 12 });
      expect([a.status, a.body.code, a.body.field]).toEqual([400, 'VALIDATION_FORMAT', 'snap']);
      const b = await post(f, { ...base, snap: 'x'.repeat(65) });
      expect([b.status, b.body.code, b.body.field]).toEqual([400, 'VALIDATION_FORMAT', 'snap']);
      const c = await post(f, { ...base, scope: 'pick', tables: Array.from({ length: 2001 }, (_, i) => `e${i}`) });
      expect([c.status, c.body.code, c.body.field]).toEqual([400, 'VALIDATION_MALFORMED', 'tables']);
      // 순서 — snap 꼴이 preset 값보다 먼저(702 parseDownload)
      const d = await post(f, { ...base, preset: 'nope', snap: 1 });
      expect(d.body.field).toBe('snap');
    }
    const g = await post(fakeOutputs(meOf('tview')), { ...base });
    expect(g.status).toBe(403);
  });
  it('[TP2703b-03] DDL · 게이트 쿼리 — preset · scope · comments · fk 값 · ver 자릿수 · tables 길이를 권한 검사 전에 400 VALIDATION_FORMAT', async () => {
    const f = fakeOutputs(null);
    for (const [qs, field] of [['preset=x', 'preset'], ['scope=x', 'scope'], ['comments=1', 'comments'], ['fk=no', 'fk'], ['ver=1234567890', 'ver'], [`tables=${'e'.repeat(20001)}`, 'tables']] as const) {
      for (const p of [DDL, `${DDL}/gate`]) {
        const r = await call(f, `${p}?${qs}`);
        expect([r.status, r.body.code, r.body.field]).toEqual([400, 'VALIDATION_FORMAT', field]);
      }
    }
  });
});

describe('기본 영역 · 이전 확정본 · 물리 트리(T-P2-G6F07)', () => {
  type Extra = (path: string) => { status: number; body: unknown } | undefined;
  const openWith = async (path: string, extra: Extra, who = 'tmodin') => {
    const f = fakeOutputs(meOf(who));
    installFetch(f);
    renderApp(path, (url, init) => extra(new URL(url, 'http://x').pathname) ?? f.responder(url, init));
    return f;
  };
  const listOf = (items: unknown[]) => ({ status: 200, body: { items, nextCursor: null } });
  it('[MS-ddl-1][BH-ddl-001] 주소에 area가 없으면 404가 아니라 기본 영역(편집할 수 있는 첫 영역)으로 연다 · 열 영역이 없으면 빈 상태', async () => {
    const f = fakeOutputs(meOf('tmodin'));
    await openWith('/ddl', (p) => (p === '/api/v1/systems' ? listOf([f.system]) : p === '/api/v1/systems/ERP/areas' ? listOf([{ ...f.area, id: 'off1', off: true }, f.area]) : undefined));
    await waitFor(() => expect(loc()).toBe('/ddl?area=a1'));
    await waitFor(() => expect(document.querySelectorAll('#sql .ln').length).toBeGreaterThan(0));
    cleanup();
    vi.unstubAllGlobals();
    await openWith('/ddl', (p) => (p === '/api/v1/systems' ? listOf([f.system]) : p === '/api/v1/systems/ERP/areas' ? listOf([]) : undefined));
    expect(await screen.findByText('열 수 있는 업무 영역이 없습니다')).toBeTruthy();
    expect(loc()).toBe('/ddl');
  });
  it('[BH-ddl-027] 기준 선택에 이전 확정본 — 결재 문서를 볼 수 있는 계정(서버 문서 조회 200) — ‘v2 확정본 (공식) · <문서>’ · 문서 없으면 ‘결재 문서 기록 없음’, 고르면 &snap= · &ver=', async () => {
    const v = (ver: number, state: string, docId: string | null) => ({ ver, state, docId, baseVer: null, rev: 1, freeze: null, snapshot: null, work: null });
    await openWith('/ddl?area=a1', (p) => (p.startsWith('/api/v1/approvals/') ? { status: 200, body: {} } : p === '/api/v1/areas/a1/versions' ? { status: 200, body: { items: [v(1, 'confirmed', null), v(2, 'confirmed', 'AP-2026-0005'), v(3, 'confirmed', 'AP-2026-0012'), v(4, 'edit', null)], latestConfirmed: 3 } } : undefined), 'tda');
    await waitFor(() => expect([...$<HTMLSelectElement>('#basis').options].map((o) => o.textContent)).toEqual(['v3 확정본 (공식)', 'v2 확정본 (공식) · AP-2026-0005', 'v1 확정본 (공식) · 결재 문서 기록 없음', 'v4 작업본 — 미리보기(승인 전)']));
    fireEvent.change($('#basis'), { target: { value: 'snap:AP-2026-0005' } });
    await waitFor(() => expect(loc()).toBe('/ddl?area=a1&snap=AP-2026-0005'));
  });
  it('[TPG6F07-04][BH-ddl-027] 결재 문서를 볼 수 없는 계정(서버 문서 조회 404) → 이전 확정본에 번호 없음 · 고르면 &ver= · 항목 1개', async () => {
    const v = (ver: number, state: string, docId: string | null) => ({ ver, state, docId, baseVer: null, rev: 1, freeze: null, snapshot: null, work: null });
    await openWith('/ddl?area=a1', (p) => (p.startsWith('/api/v1/approvals/') ? { status: 404, body: { code: 'NOT_FOUND', message: 'x. y. z' } } : p === '/api/v1/areas/a1/versions' ? { status: 200, body: { items: [v(1, 'confirmed', null), v(2, 'confirmed', 'AP-2026-0005'), v(3, 'confirmed', 'AP-2026-0012'), v(4, 'edit', null)], latestConfirmed: 3 } } : undefined), 'tmodin');
    await waitFor(() => expect([...$<HTMLSelectElement>('#basis').options].map((o) => o.textContent)).toEqual(['v3 확정본 (공식)', 'v2 확정본 (공식)', 'v1 확정본 (공식) · 결재 문서 기록 없음', 'v4 작업본 — 미리보기(승인 전)']));
    expect(document.querySelector('#basis')!.innerHTML).not.toContain('AP-2026-0005');
    fireEvent.change($('#basis'), { target: { value: 'ver:2' } });
    await waitFor(() => expect(loc()).toBe('/ddl?area=a1&ver=2'));
  });
  it('[TPG6F07-05][MS-ddl-1] 두 시스템 · ?system=B → B의 영역(첫 시스템 A로 가지 않음) · B에 열 영역이 없으면 빈 상태', async () => {
    const f = fakeOutputs(meOf('tadm'));
    const B = sys({ code: 'RQMS', name: '요구사항관리', schema: 'RQMS' });
    await openWith('/ddl?system=RQMS', (p) => (p === '/api/v1/systems' ? listOf([f.system, B]) : p === '/api/v1/systems/ERP/areas' ? listOf([f.area]) : p === '/api/v1/systems/RQMS/areas' ? listOf([{ ...f.area, id: 'r9', systemCode: 'RQMS' }]) : undefined), 'tadm');
    await waitFor(() => expect(loc()).toBe('/ddl?system=RQMS&area=r9'));
    cleanup();
    vi.unstubAllGlobals();
    await openWith('/ddl?system=RQMS', (p) => (p === '/api/v1/systems' ? listOf([f.system, B]) : p === '/api/v1/systems/ERP/areas' ? listOf([f.area]) : p === '/api/v1/systems/RQMS/areas' ? listOf([]) : undefined), 'tadm');
    expect(await screen.findByText('열 수 있는 업무 영역이 없습니다')).toBeTruthy();
    expect(loc()).toBe('/ddl?system=RQMS');
  });
  it('[BH-ddl-026] 왼쪽 모델 트리 — 이 영역 테이블을 물리명 · 읽기 전용(편집 명령 없음)으로, 고르면 그 테이블 첫 줄 강조(?focus=)', async () => {
    // 트리는 서버 모델(작업본)을 읽는다 — DDL 화면의 요약(이름만)이 아니라 컬럼 · 관계 (FK) · 제약조건까지(T-P3-706 수정 1 [04])
    const at = (id: string, name: string, phys: string, pk = false) => ({ id, name, phys, type: 'N', len: 4, scale: null, pk, nn: pk, dom: null, desc: '', imp: null });
    const mp = useMemoryPort({
      seed: sampleSnapshot({
        entities: [
          { id: 'e1', name: '사원', phys: 'EMP', desc: '', ref: null, imp: null, attrs: [at('a11', '사원번호', 'EMP_NO', true), at('a13', '부서번호', 'DEPT_NO')] },
          { id: 'e2', name: '부서', phys: 'DEPT', desc: '', ref: null, imp: null, attrs: [at('a21', '부서번호', 'DEPT_NO', true)] },
        ],
        relations: [{ ...sampleSnapshot().relations[0]!, id: 'r1', from: 'e2', to: 'e1', fk: [{ child: 'a13', parent: 'a21' }] }],
        views: [],
        memos: [],
      }),
    });
    onTestFinished(mp.restore);
    const f0 = fakeOutputs(meOf('tmodin'));
    await openWith('/ddl?area=a1&src=work', (p) => (p === '/api/v1/systems' ? listOf([f0.system]) : p === '/api/v1/systems/ERP/areas' ? listOf([f0.area]) : undefined));
    const tree = await waitFor(() => {
      const t = document.querySelector<HTMLElement>('#tr-tree');
      expect(t?.textContent).toContain('DEPT');
      return t!;
    });
    const folders = [...tree.querySelectorAll('.k-folder')].map((x) => x.getAttribute('aria-label'));
    expect(folders).toEqual(expect.arrayContaining(['테이블 2', '관계 (FK) 1', expect.stringMatching(/^제약조건 · PK 2 · FK 1/), '인덱스 1']));
    const row = [...tree.querySelectorAll<HTMLElement>('.tn1')].find((x) => x.textContent === 'DEPT')!;
    fireEvent.click(row.closest('[role="treeitem"]')!.querySelector('.ttw')!);
    expect(tree.querySelector('.k-attr')!.textContent).toContain('DEPT_NO');
    fireEvent.click(row);
    await waitFor(() => expect(loc()).toContain('focus=e2'));
    await waitFor(() => expect(document.querySelector('#sql .ln.thl')?.textContent).toContain('DEPT'));
    // 읽기 전용 — 메뉴에 편집 명령(이름 바꾸기 · 속성 추가 …)이 없다
    fireEvent.contextMenu(row);
    await waitFor(() => expect(document.querySelectorAll('[role="menuitem"]').length).toBeGreaterThan(0));
    expect([...document.querySelectorAll('[role="menuitem"]')].map((m) => m.textContent ?? '').some((t) => /이름 바꾸기|속성 추가/.test(t))).toBe(false);
  });
  const workSeed = () => {
    const mp = useMemoryPort({ seed: sampleSnapshot({ entities: [{ id: 'e9', name: '작업전용', phys: 'WORK_T', desc: '', ref: null, imp: null, attrs: [] }], relations: [], views: [], memos: [] }) });
    onTestFinished(mp.restore);
  };
  const lists: Extra = (p) => {
    const f0 = fakeOutputs(meOf('tmodin'));
    return p === '/api/v1/systems' ? listOf([f0.system]) : p === '/api/v1/systems/ERP/areas' ? listOf([f0.area]) : undefined;
  };
  const treeText = () => document.querySelector('#tr-tree')?.textContent ?? '';
  it('[BH-ddl-026] 트리는 이 화면이 고른 버전 — 확정본은 그 사본(버전 + 해시), 작업본으로 바꾸면 작업본, 화면을 떠나면 영역의 지금 모델', async () => {
    workSeed();
    const f = await openWith('/ddl?area=a1', lists);
    await waitFor(() => expect(treeText()).toContain('EMP'));
    expect(treeText()).not.toContain('WORK_T');
    const snaps = f.sent.map((s) => new URL(s.url, 'http://x')).filter((u) => u.pathname.endsWith('/snapshot'));
    expect(snaps.map((u) => [u.pathname, u.searchParams.get('hash')])).toEqual([['/api/v1/areas/a1/versions/3/snapshot', CONF.snapshotHash]]);
    fireEvent.change($('#basis'), { target: { value: 'work' } });
    await waitFor(() => expect(treeText()).toContain('WORK_T'));
    expect(treeText()).not.toContain('EMP');
    fireEvent.change($('#basis'), { target: { value: 'conf' } });
    await waitFor(() => expect(treeText()).toContain('EMP'));
    fireEvent.click(document.querySelector<HTMLAnchorElement>('a[href="/"]')!);
    await waitFor(() => expect(loc()).toBe('/'));
    await waitFor(() => expect(treeText()).toContain('작업전용'));
    expect(treeText()).not.toContain('사원');
  });
  it('[BH-ddl-026] 그 버전의 사본을 볼 수 없으면 다른 버전으로 바꿔 보이지 않는다', async () => {
    workSeed();
    await openWith('/ddl?area=a1', (p) => (p.endsWith('/snapshot') ? { status: 404, body: { code: 'NOT_FOUND', message: 'x' } } : lists(p)));
    await waitFor(() => expect(treeText()).toContain('모델을 불러오지 못했습니다'));
    expect(treeText()).not.toContain('WORK_T');
  });
});
