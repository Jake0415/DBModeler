// @vitest-environment jsdom
// 산출물 나머지 카드(T-P3-503) — SC-38 나머지 카드 만들기(종류 · 형식은 @neodb/domain EXPORT_KIND_SPECS) · 카드 전환 .on(F-827) ·
// 범위 ‘선택한 테이블’(F-808 · OUT-R04 — 트리 선택 pickEnt · entityIds) · 개인정보 사유 상자(R-14 · 목업 askReason) · 역할 밖 흐리게 + 이유(secBlocked).
// 가짜 서버는 501 계약 조각(ExportCreate · Export) 응답 모양 — 업무 검사는 domain checkExportCreate · exportNeedsReason · rules canExportKind(F-1013) 그대로.
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { EXPORT_KIND_SPECS } from '@neodb/domain';
import { renderApp } from './render';
import { exportItem, fakeOutputs, installFetch, sentOf, uuidOf, type FakeOutputs } from './outputsServer';
import { meOf } from './fixtures';
import { sampleSnapshot, useMemoryPort } from './modelFixtures';
import { bridgeState, sendTree } from '../src/shell/treeCmdBus';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const EXPORTS = '/api/v1/areas/a1/exports';

beforeEach(() => {
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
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
  renderApp(path, f.responder);
  await waitFor(() => expect(document.querySelector('#o-ver option')).not.toBeNull());
  return f;
}
const card = (k: string) => $(`#cards .ocard[data-k="${k}"]`);
const fmts = () => [...$<HTMLSelectElement>('#o-fmt').options].map((o) => o.text);

describe('나머지 카드(SC-38)', () => {
  it('[SC-38][F-827] 카드 전환 — 고른 카드만 .on · aria-pressed, 직전 카드에서 .on이 빠짐 · 제목 · 형식 목록 = 도메인 종류표', async () => {
    await open('/outputs?area=a1');
    const specs = EXPORT_KIND_SPECS.filter((s) => s.kind !== 'ddl');
    expect([...document.querySelectorAll('#cards button.ocard')].map((b) => (b as HTMLElement).dataset.k)).toEqual(specs.map((s) => s.card));
    let prev = 'tbl';
    for (const s of specs.slice(1)) {
      fireEvent.click(card(s.card));
      expect(card(s.card).classList.contains('on')).toBe(true);
      expect(card(s.card).getAttribute('aria-pressed')).toBe('true');
      expect(card(prev).classList.contains('on')).toBe(false);
      expect(card(prev).getAttribute('aria-pressed')).toBe('false');
      expect(document.querySelectorAll('#cards .ocard.on')).toHaveLength(1);
      expect($('#o-title').textContent).toBe(s.title);
      expect(fmts()).toEqual([...s.formats]);
      prev = s.card;
    }
  });
  it('[SC-38] 나머지 카드도 만들기 — 용어 사용 현황 · 변경 이력(html) · 모델 검토 결과: 종류 · 고른 형식을 보낸다', async () => {
    const f = await open('/outputs?area=a1');
    fireEvent.click(card('term'));
    expect($('#o-go').getAttribute('aria-disabled')).toBeNull();
    fireEvent.click($('#o-go'));
    await waitFor(() => expect(sentOf(f, 'POST', EXPORTS)).toHaveLength(1));
    expect(sentOf(f, 'POST', EXPORTS)[0]!.body).toEqual({ kind: 'term_usage', basis: 'confirmed', ver: 3 });
    expect(await screen.findByText('인사관리_용어 사용 현황_v3.xlsx을(를) 만들었습니다 — 최근 만든 산출물에서 내려받으세요 · 기관 양식 · 표지 포함')).toBeTruthy();
    fireEvent.click(card('chg'));
    fireEvent.change($('#o-fmt'), { target: { value: 'html' } });
    fireEvent.click($('#o-go'));
    await waitFor(() => expect(sentOf(f, 'POST', EXPORTS)).toHaveLength(2));
    expect(sentOf(f, 'POST', EXPORTS)[1]!.body).toEqual({ kind: 'change_log', format: 'html', basis: 'confirmed', ver: 3 });
    expect(await screen.findByText('인사관리_변경 이력_v3.html을(를) 만들었습니다 — 최근 만든 산출물에서 내려받으세요 · 기관 양식 · 표지 포함')).toBeTruthy();
    // 카드를 바꾸면 형식은 그 카드의 첫 형식으로
    fireEvent.click(card('rev'));
    expect($<HTMLSelectElement>('#o-fmt').value).toBe('xlsx');
  });
  it('[SC-38] ERD(공식) — 형식 png · 진행 문구 ‘서버에서 공식 ERD를 그리는 중’ · 미리보기 표제란 · 최근 행 ‘ERD (공식)’', async () => {
    const f = await open('/outputs?area=a1', 'tmodin', (g) => {
      g.autoDone = false;
    });
    fireEvent.click(card('erd'));
    expect($('#o-prev .ph').textContent).toBe('논리 ERD · v3 확정본 배치 · A3 가로 1쪽');
    expect($('#o-prev').textContent).toContain('시스템 › 영역');
    fireEvent.change($('#o-fmt'), { target: { value: 'png' } });
    fireEvent.click($('#o-go'));
    await waitFor(() => expect(sentOf(f, 'POST', EXPORTS)).toHaveLength(1));
    expect(sentOf(f, 'POST', EXPORTS)[0]!.body).toEqual({ kind: 'erd', format: 'png', basis: 'confirmed', ver: 3 });
    await waitFor(() => expect($('#o-prog').textContent).toBe('서버에서 공식 ERD를 그리는 중… (v3 확정본)'));
    f.exports[0] = { ...f.exports[0]!, status: 'done' };
    await waitFor(() => expect($('#recent').textContent).toContain('ERD (공식)'), { timeout: 3000 });
  });
  it('[SC-38] 최근 만든 산출물 — 종류 이름은 도메인 종류표(검토용 표시 · ERD 확정본은 공식)', async () => {
    await open('/outputs?area=a1', 'tmodin', (g) => {
      g.exports = [
        exportItem({ id: uuidOf(9), kind: 'compliance', fileName: 'x.xlsx' }),
        exportItem({ id: uuidOf(8), kind: 'pii_cols', basisKind: 'review', fileName: 'y.xlsx' }),
        exportItem({ id: uuidOf(7), kind: 'erd', format: 'pdf', fileName: 'z.pdf' }),
      ];
    });
    await waitFor(() => expect(document.querySelectorAll('#recent tr')).toHaveLength(3));
    expect([...document.querySelectorAll('#recent tr td:nth-child(2)')].map((t) => t.textContent)).toEqual(['표준 준수검사 결과', '개인정보 컬럼 목록 (검토용)', 'ERD (공식)']);
  });
});

describe('개인정보 컬럼 목록 — 역할 · 사유(R-14)', () => {
  it('[SC-38] 모델러 — 개인정보 카드 만들기 흐리게 + 이유, 눌러도 요청 없이 안내', async () => {
    const f = await open('/outputs?area=a1&k=sec');
    expect($('#o-go').getAttribute('aria-disabled')).toBe('true');
    expect($('#o-go').title).toBe('개인정보 컬럼 목록은 DA · 기관 담당자 · 감리만 내려받을 수 있습니다');
    fireEvent.click($('#o-go'));
    await waitFor(() => expect(document.querySelector('.toast .tx')?.textContent).toBe('개인정보 컬럼 목록은 DA · 기관 담당자 · 감리만 내려받을 수 있습니다'));
    expect(sentOf(f, 'POST', EXPORTS)).toHaveLength(0);
    // 다른 카드로 바꾸면 풀린다
    fireEvent.click(card('tbl'));
    expect($('#o-go').getAttribute('aria-disabled')).toBeNull();
  });
  it('[SC-38] 기준이 작업본이면 역할 이유보다 기준 이유가 먼저인 것은 out.export가 있을 때만 — 조회 전용은 권한 이유', async () => {
    await open('/outputs?area=a1&k=sec', 'tbiz');
    expect($('#o-go').title).toBe('조회 전용 — 내려받기는 모델러 · DA · 기관 담당자 · 감리');
  });
  it('[SC-38] DA — 만들기 전에 사유 상자(‘개인정보 컬럼 목록 내려받기’), 취소면 요청 없음 · 넣으면 사유와 함께', async () => {
    const f = await open('/outputs?area=a1&k=sec', 'tda');
    expect($('#o-go').getAttribute('aria-disabled')).toBeNull();
    fireEvent.click($('#o-go'));
    await screen.findByRole('dialog', { name: '개인정보 컬럼 목록 내려받기' });
    expect(screen.getByText('내려받기 기록과 함께 감사 로그에 남습니다')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '취소' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(sentOf(f, 'POST', EXPORTS)).toHaveLength(0);
    fireEvent.click($('#o-go'));
    await screen.findByRole('dialog', { name: '개인정보 컬럼 목록 내려받기' });
    // 빈 사유는 거절(창 유지)
    fireEvent.click(screen.getByRole('button', { name: '확인' }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.change($('#rsn-in'), { target: { value: '  감리 자료 제출  ' } });
    fireEvent.click(screen.getByRole('button', { name: '확인' }));
    await waitFor(() => expect(sentOf(f, 'POST', EXPORTS)).toHaveLength(1));
    expect(sentOf(f, 'POST', EXPORTS)[0]!.body).toEqual({ kind: 'pii_cols', basis: 'confirmed', ver: 3, reason: '감리 자료 제출' });
    expect(await screen.findByText('인사관리_개인정보 컬럼 목록_v3.xlsx을(를) 만들었습니다 — 최근 만든 산출물에서 내려받으세요 · 기관 양식 · 표지 포함')).toBeTruthy();
  });
  it('[SC-38] 사유 500자 넘으면 상자에서 거절 — 요청 없음', async () => {
    const f = await open('/outputs?area=a1&k=sec', 'tda');
    fireEvent.click($('#o-go'));
    await screen.findByRole('dialog', { name: '개인정보 컬럼 목록 내려받기' });
    fireEvent.change($('#rsn-in'), { target: { value: '가'.repeat(501) } });
    fireEvent.click(screen.getByRole('button', { name: '확인' }));
    expect($('#rsn-e').textContent).not.toBe('');
    expect(sentOf(f, 'POST', EXPORTS)).toHaveLength(0);
  });
  it('[SC-38] 서버가 403 piiRole이면(그사이 역할이 바뀜) 사유 창 없이 서버 문구로 알림', async () => {
    await open('/outputs?area=a1&k=sec', 'tda', (g) => {
      g.queue.createExport = [{ status: 403, body: { code: 'FORBIDDEN', message: '개인정보 컬럼 목록은 DA · 기관 담당자 · 감리만 내려받을 수 있습니다', detail: { reason: 'piiRole' } } }];
    });
    fireEvent.click($('#o-go'));
    await screen.findByRole('dialog', { name: '개인정보 컬럼 목록 내려받기' });
    fireEvent.change($('#rsn-in'), { target: { value: '점검' } });
    fireEvent.click(screen.getByRole('button', { name: '확인' }));
    expect(await screen.findByText('개인정보 컬럼 목록은 DA · 기관 담당자 · 감리만 내려받을 수 있습니다')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('[SC-38][TP3503-05] 최근 목록의 개인정보 산출물 — 모델러는 내려받기 흐리게 + 이유, 눌러도 요청 0건 · 다른 종류는 받는다', async () => {
    const f = await open('/outputs?area=a1', 'tmodin', (g) => {
      g.exports = [exportItem({ id: uuidOf(8), kind: 'pii_cols', fileName: 'y.xlsx' }), exportItem({ id: uuidOf(9), kind: 'compliance', fileName: 'x.xlsx' })];
    });
    await waitFor(() => expect(document.querySelectorAll('#recent tr')).toHaveLength(2));
    const rowBtn = (what: string) => [...document.querySelectorAll('#recent tr')].find((tr) => tr.querySelector('td:nth-child(2)')!.textContent === what)!.querySelector<HTMLButtonElement>('button');
    const [pii, cmp] = [rowBtn('개인정보 컬럼 목록'), rowBtn('표준 준수검사 결과')];
    expect(pii!.getAttribute('aria-disabled')).toBe('true');
    expect(pii!.title).toBe('개인정보 컬럼 목록은 DA · 기관 담당자 · 감리만 내려받을 수 있습니다');
    fireEvent.click(pii!);
    await waitFor(() => expect(document.querySelector('.toast .tx')?.textContent).toBe('개인정보 컬럼 목록은 DA · 기관 담당자 · 감리만 내려받을 수 있습니다'));
    expect(f.sent.filter((s) => s.url.includes('/file'))).toHaveLength(0);
    expect(cmp!.getAttribute('aria-disabled')).toBeNull();
    fireEvent.click(cmp!);
    await waitFor(() => expect(f.sent.filter((s) => s.url.includes('/file'))).toHaveLength(1));
  });
  it('[TP3503-05] 가짜 서버도 개인정보 파일 받기는 역할 밖이면 403 piiRole · DA는 받는다', async () => {
    const f = fakeOutputs(meOf('tmodin'));
    f.exports = [exportItem({ id: uuidOf(8), kind: 'pii_cols', fileName: 'y.xlsx' })];
    installFetch(f);
    const r = await fetch(`/api/v1/exports/${uuidOf(8)}/file`);
    expect(r.status).toBe(403);
    expect(await r.json()).toMatchObject({ code: 'FORBIDDEN', detail: { reason: 'piiRole' } });
    const g = fakeOutputs(meOf('tda'));
    g.exports = [exportItem({ id: uuidOf(8), kind: 'pii_cols', fileName: 'y.xlsx' })];
    installFetch(g);
    expect((await fetch(`/api/v1/exports/${uuidOf(8)}/file`)).status).toBe(200);
  });
  it('[TP3503-05] DA가 받는 사이 역할이 바뀌어 서버가 403 piiRole이면 서버 문구로 알림', async () => {
    await open('/outputs?area=a1', 'tda', (g) => {
      g.exports = [exportItem({ id: uuidOf(8), kind: 'pii_cols', fileName: 'y.xlsx' })];
      g.queue.file = [{ status: 403, body: { code: 'FORBIDDEN', message: '개인정보 컬럼 목록은 DA · 기관 담당자 · 감리만 내려받을 수 있습니다', detail: { reason: 'piiRole' } } }];
    });
    await waitFor(() => expect(document.querySelectorAll('#recent button')).toHaveLength(1));
    const b = $('#recent button');
    expect(b.getAttribute('aria-disabled')).toBeNull();
    fireEvent.click(b);
    await waitFor(() => expect(document.querySelector('.toast .tx')?.textContent).toBe('개인정보 컬럼 목록은 DA · 기관 담당자 · 감리만 내려받을 수 있습니다'));
  });
  it('[SC-38] 물리 정보가 든 산출물(정의서 등)은 서버가 사유를 요구할 때 그 산출물 이름으로 사유 창', async () => {
    const f = await open('/outputs?area=a1&k=rev', 'tmodin', (g) => {
      g.queue.createExport = [{ status: 400, body: { code: 'VALIDATION_REQUIRED_INPUT', message: 'x', field: 'reason', detail: { piiCount: 2 } } }];
    });
    fireEvent.click($('#o-go'));
    await screen.findByRole('dialog', { name: '개인정보 컬럼이 든 모델 검토 결과 만들기' });
    fireEvent.change($('#rsn-in'), { target: { value: '보고' } });
    fireEvent.click(screen.getByRole('button', { name: '확인' }));
    await waitFor(() => expect(sentOf(f, 'POST', EXPORTS)).toHaveLength(2));
    expect(sentOf(f, 'POST', EXPORTS)[1]!.body).toEqual({ kind: 'model_review', basis: 'confirmed', ver: 3, reason: '보고' });
  });
});

describe('범위 ‘선택한 테이블’(F-808)', () => {
  it('[OUT-R04] 선택한 테이블 — 고른 엔터티만 entityIds로(scope pick), 고르기 전에는 만들기 흐리게 + 이유', async () => {
    const f = await open('/outputs?area=a1');
    expect($('#o-pick')).toBeNull();
    fireEvent.change($('#o-scope'), { target: { value: 'pick' } });
    await waitFor(() => expect(document.querySelectorAll('#o-pick input[type="checkbox"]')).toHaveLength(2));
    expect([...document.querySelectorAll('#o-pick label')].map((l) => l.textContent)).toEqual(['DEPT부서', 'EMP사원']);
    expect($('#o-go').getAttribute('aria-disabled')).toBe('true');
    expect($('#o-go').title).toBe('범위에 넣을 테이블을 고르세요 — 왼쪽 트리나 아래 목록에서');
    fireEvent.click(within($('#o-pick')).getByText('EMP', { exact: true }));
    expect($('#o-go').getAttribute('aria-disabled')).toBeNull();
    expect($('#o-pick-n').textContent).toBe('고른 테이블 1 / 2');
    fireEvent.click($('#o-go'));
    await waitFor(() => expect(sentOf(f, 'POST', EXPORTS)).toHaveLength(1));
    expect(sentOf(f, 'POST', EXPORTS)[0]!.body).toEqual({ kind: 'table_def', basis: 'confirmed', ver: 3, scope: 'pick', entityIds: ['e1'] });
    expect(f.exports[0]!.entityIds).toEqual(['e1']);
    // 범위를 업무 영역으로 되돌리면 entityIds · scope를 보내지 않는다
    await screen.findByText(/을\(를\) 만들었습니다/);
    fireEvent.change($('#o-scope'), { target: { value: 'area' } });
    expect($('#o-pick')).toBeNull();
    fireEvent.click($('#o-go'));
    await waitFor(() => expect(sentOf(f, 'POST', EXPORTS)).toHaveLength(2));
    expect(sentOf(f, 'POST', EXPORTS)[1]!.body).toEqual({ kind: 'table_def', basis: 'confirmed', ver: 3 });
  });
  it('[OUT-R04] 왼쪽 트리에서 테이블을 고르면(pickEnt) 범위 = 선택한 테이블 · 그 테이블 체크 · 테이블 정의서 카드로', async () => {
    const f = await open('/outputs?area=a1&k=cmp');
    await waitFor(() => expect(bridgeState().data?.entities.map((e) => e.id)).toEqual(['e2', 'e1']));
    expect(bridgeState().data?.area).toBe('a1');
    let took = false;
    act(() => {
      took = sendTree({ type: 'select', area: 'a1', kind: 'entity', id: 'e2' });
    });
    expect(took).toBe(true);
    await waitFor(() => expect($<HTMLSelectElement>('#o-scope').value).toBe('pick'));
    expect(card('tbl').classList.contains('on')).toBe(true);
    expect(card('cmp').classList.contains('on')).toBe(false);
    expect($<HTMLInputElement>('#o-pick input[value="e2"]').checked).toBe(true);
    expect($<HTMLInputElement>('#o-pick input[value="e1"]').checked).toBe(false);
    expect($('#o-prev .ph').textContent).toContain('시트 1/2 · DEPT 부서');
    fireEvent.click($('#o-go'));
    await waitFor(() => expect(sentOf(f, 'POST', EXPORTS)).toHaveLength(1));
    expect(sentOf(f, 'POST', EXPORTS)[0]!.body).toMatchObject({ kind: 'table_def', scope: 'pick', entityIds: ['e2'] });
  });
  it('[OUT-R04][TP3503-04] 트리에서 A → B 차례로 누르면 범위는 B 하나(쌓지 않음) · B의 시트를 보인다 — 여러 개는 #o-pick 목록에서만', async () => {
    const f = await open('/outputs?area=a1');
    await waitFor(() => expect(bridgeState().data?.entities.length).toBe(2));
    act(() => {
      sendTree({ type: 'select', area: 'a1', kind: 'entity', id: 'e2' });
    });
    await waitFor(() => expect($<HTMLSelectElement>('#o-scope').value).toBe('pick'));
    act(() => {
      sendTree({ type: 'select', area: 'a1', kind: 'entity', id: 'e1' });
    });
    await waitFor(() => expect($<HTMLInputElement>('#o-pick input[value="e1"]').checked).toBe(true));
    expect($<HTMLInputElement>('#o-pick input[value="e2"]').checked).toBe(false);
    expect($('#o-pick-n').textContent).toBe('고른 테이블 1 / 2');
    expect($('#o-prev .ph').textContent).toContain('시트 2/2 · EMP 사원');
    fireEvent.click($('#o-go'));
    await waitFor(() => expect(sentOf(f, 'POST', EXPORTS)).toHaveLength(1));
    expect(sentOf(f, 'POST', EXPORTS)[0]!.body).toMatchObject({ scope: 'pick', entityIds: ['e1'] });
  });
  it('[TP3503-R1-02] 트리에서 A → B — 미리보기 본문은 B의 컬럼(목업 P.tbl 칸), A의 컬럼은 없다 · 사본은 기존 조회(modelVersionsGetSnapshot)', async () => {
    const f = await open('/outputs?area=a1');
    await waitFor(() => expect(bridgeState().data?.entities.length).toBe(2));
    act(() => {
      sendTree({ type: 'select', area: 'a1', kind: 'entity', id: 'e1' });
    });
    await waitFor(() => expect($('#o-prev tbody').textContent).toContain('EMP_NM'));
    expect([...document.querySelectorAll('#o-prev thead th')].map((t) => t.textContent)).toEqual(['컬럼명', '논리명', '타입', 'PK', '필수', '기본값', '도메인', '정의', '개인정보 구분', '암호화', '출처']);
    act(() => {
      sendTree({ type: 'select', area: 'a1', kind: 'entity', id: 'e2' });
    });
    await waitFor(() => expect($('#o-prev .ph').textContent).toContain('DEPT 부서'));
    await waitFor(() => expect($('#o-prev tbody').textContent).toContain('DEPT_NO'));
    const body = $('#o-prev tbody').textContent!;
    expect(body).not.toContain('EMP_NO');
    expect(body).not.toContain('사원명');
    const row = [...document.querySelectorAll('#o-prev tbody tr')].map((r) => [...r.querySelectorAll('td')].map((d) => d.textContent));
    expect(row).toEqual([['DEPT_NO', '부서번호', 'N(4)', 'Y', 'Y', '', '—', '', '없음', '없음', '—']]);
    // 확정본 v3 사본 조회 — 해시로 같은 사본(새 API 없음)
    const snaps = f.sent.filter((s) => new URL(s.url, 'http://x').pathname === '/api/v1/areas/a1/versions/3/snapshot');
    expect(snaps.length).toBeGreaterThanOrEqual(1);
    expect(new URL(snaps[0]!.url, 'http://x').searchParams.get('hash')).toMatch(/^sha256:/);
  });

  it('[TP3503-R1-02] 사본 조회가 실패하면 안내 + [다시 시도] → 컬럼', async () => {
    await open('/outputs?area=a1', 'tmodin', (f) => {
      f.queue.snapshot = [{ status: 503, body: { code: 'UNAVAILABLE', message: 'x' } }];
    });
    await waitFor(() => expect(bridgeState().data?.entities.length).toBe(2));
    act(() => {
      sendTree({ type: 'select', area: 'a1', kind: 'entity', id: 'e2' });
    });
    const alert = await screen.findByText(/컬럼을 불러오지 못했습니다/);
    fireEvent.click(within(alert).getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect($('#o-prev tbody').textContent).toContain('DEPT_NO'));
  });

  it('[TP3503-R1-02] 작업본 기준이면 사본 조회 없이 안내(작업본 컬럼은 모델 화면에서)', async () => {
    const f = await open('/outputs?area=a1');
    fireEvent.change($('#o-ver'), { target: { value: 'work' } });
    await waitFor(() => expect(bridgeState().data?.entities.length).toBe(2));
    act(() => {
      sendTree({ type: 'select', area: 'a1', kind: 'entity', id: 'e2' });
    });
    await waitFor(() => expect($('#o-prev .ph').textContent).toContain('DEPT 부서'));
    expect($('#o-prev tbody').textContent).toContain('작업본');
    expect(f.sent.some((s) => new URL(s.url, 'http://x').pathname.endsWith('/snapshot'))).toBe(false);
  });

  it('[OUT-R04] 트리에서 고른 테이블이 지금 고른 버전에 없으면 안내만(목업 ‘이 테이블은 지금 고른 버전에 없습니다’)', async () => {
    await open('/outputs?area=a1');
    await waitFor(() => expect(bridgeState().data?.entities.length).toBe(2));
    act(() => {
      sendTree({ type: 'select', area: 'a1', kind: 'entity', id: 'zz' });
    });
    expect(await screen.findByText('이 테이블은 지금 고른 버전에 없습니다')).toBeTruthy();
    expect($<HTMLSelectElement>('#o-scope').value).toBe('area');
  });
  it('[OUT-R04] 여러 테이블 — 고른 차례와 상관없이 목록 차례로 · 다시 누르면 빠진다', async () => {
    const f = await open('/outputs?area=a1');
    fireEvent.change($('#o-scope'), { target: { value: 'pick' } });
    await waitFor(() => expect(document.querySelectorAll('#o-pick input')).toHaveLength(2));
    fireEvent.click(within($('#o-pick')).getByText('EMP', { exact: true }));
    fireEvent.click(within($('#o-pick')).getByText('DEPT', { exact: true }));
    expect($('#o-pick-n').textContent).toBe('고른 테이블 2 / 2');
    fireEvent.click($('#o-go'));
    await waitFor(() => expect(sentOf(f, 'POST', EXPORTS)).toHaveLength(1));
    expect(sentOf(f, 'POST', EXPORTS)[0]!.body).toMatchObject({ scope: 'pick', entityIds: ['e2', 'e1'] });
    await screen.findByText(/을\(를\) 만들었습니다/);
    fireEvent.click(within($('#o-pick')).getByText('EMP', { exact: true }));
    fireEvent.click($('#o-go'));
    await waitFor(() => expect(sentOf(f, 'POST', EXPORTS)).toHaveLength(2));
    expect(sentOf(f, 'POST', EXPORTS)[1]!.body).toMatchObject({ scope: 'pick', entityIds: ['e2'] });
  });
  it('[BH-ddl-026][OUT-R04] 왼쪽 트리는 고른 버전의 사본 — 확정본이면 확정본, 작업본으로 바꾸면 작업본', async () => {
    const mp = useMemoryPort({ seed: sampleSnapshot({ entities: [{ id: 'e9', name: '작업전용', phys: 'WORK_T', desc: '', ref: null, imp: null, attrs: [] }], relations: [], views: [], memos: [] }) });
    onTestFinished(mp.restore);
    const f = fakeOutputs(meOf('tmodin'));
    installFetch(f);
    const list = (items: unknown[]) => ({ status: 200, body: { items, nextCursor: null } });
    renderApp('/outputs?area=a1', (url, init) => {
      const p = new URL(url, 'http://x').pathname;
      return p === '/api/v1/systems' ? list([f.system]) : p === '/api/v1/systems/ERP/areas' ? list([f.area]) : f.responder(url, init);
    });
    const text = () => document.querySelector('#tr-tree')?.textContent ?? '';
    await waitFor(() => expect(text()).toContain('EMP'));
    expect(text()).not.toContain('WORK_T');
    fireEvent.change($('#o-ver'), { target: { value: 'work' } });
    await waitFor(() => expect(text()).toContain('WORK_T'));
    expect(text()).not.toContain('EMP');
  });
});
