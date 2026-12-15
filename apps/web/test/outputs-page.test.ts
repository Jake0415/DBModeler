// @vitest-environment jsdom
// 산출물 화면(SC-38 최소분 · ST-R08) — 카드 · 오른쪽 패널(범위 · 기준 버전 · 형식 · 미리보기 · 안내) · 표준 준수검사 미리보기(준수율) ·
// 테이블 정의서 만들기(Idempotency-Key 재사용 F-318 · 진행 상태) · 최근 만든 산출물(다시 받기) · DDL 카드 링크 · 권한 · P3 카드 흐리게.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderApp } from './render';
import { complianceOf } from '@neodb/rules';
import { defaultCheckPolicy } from '@neodb/domain';
import { CONF, MODEL_OK, REVIEW, compliancePolicyOf, decodeCursor, encodeCursor, exportItem, uuidOf, fakeOutputs, installFetch, queryOf, sentOf, type FakeOutputs } from './outputsServer';
import type { DdlModel } from '@neodb/rules';
import { sys } from './catalogServer';
import { meOf } from './fixtures';
import { DDL_FILE_WHY } from '../src/pages/outputs/outputsRules';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const loc = () => screen.getByTestId('location').textContent;
const EXPORTS = '/api/v1/areas/a1/exports';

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
  renderApp(path, f.responder);
  await waitFor(() => expect(document.querySelector('#o-ver option')).not.toBeNull());
  return f;
}

describe('카드 · 패널', () => {
  it('[SC-38] 카드 배치 · 기본 테이블 정의서 · 기준 버전 · 형식 · 확정본 안내 · 경로', async () => {
    await open('/outputs?area=a1');
    expect([...document.querySelectorAll('#cards .ocard b')].map((b) => b.textContent)).toEqual(['테이블 정의서', '표준 준수검사 결과', '용어 사용 현황', '개인정보 컬럼 목록', 'ERD', '모델 검토 결과', '변경 이력', 'DDL 스크립트']);
    expect($('[data-k="tbl"]').getAttribute('aria-pressed')).toBe('true');
    expect($('#o-title').textContent).toBe('테이블 정의서');
    expect([...$<HTMLSelectElement>('#o-ver').options].map((o) => o.text)).toEqual(['v3 확정본 (공식)', 'v4 작업본 — 미리보기(승인 전)']);
    expect([...$<HTMLSelectElement>('#o-fmt').options].map((o) => o.text)).toEqual(['xlsx', 'pdf']);
    expect([...$<HTMLSelectElement>('#o-scope').options].map((o) => o.text)).toEqual(['업무 영역 · 인사관리', '선택한 테이블']);
    expect($('#o-note').textContent).toBe('공식 산출물은 확정본으로만 만듭니다.');
    expect($('#o-go').getAttribute('aria-disabled')).toBeNull();
    expect($('#crumb-area').textContent).toBe('인사관리');
    expect(screen.getByRole('link', { name: '산출물' }).getAttribute('aria-current')).toBe('page');
  });
  it('[ST-R08][SC-38] 표준 준수검사 결과 — 준수율 요약(서버 계산 그대로) · rate null = 미산정 · 만들기 가능(T-P3-503)', async () => {
    const f = await open('/outputs?area=a1&k=cmp');
    const c = complianceOf(MODEL_OK, { a11: { s: 'ok' }, a12: { s: 'ex' }, a13: { s: 'ok' }, a21: { s: 'ok' } });
    // T-P5-302 BH-outputs-013: 머리 끝 ‘ — 모델 화면과 같은 계산 · 검수 기준 vN’, 본문은 엔터티별 행(이름 순 — 값은 outputs-p5-302 시험이 확인)
    const tail = ` — 모델 화면과 같은 계산 · 검수 기준 v${defaultCheckPolicy().ver}`;
    await waitFor(() => expect($('#o-prev .ph').textContent).toBe(`요약 · 준수율 ${c.rate}% (미준수 ${c.bad}, 예외 ${c.ex}, 신청 중 ${c.req}, 비대상 ${c.na})${tail}`));
    expect(queryOf(sentOf(f, 'GET', '/api/v1/areas/a1/compliance')[0]!)).toMatchObject({ basis: 'confirmed', ver: '3' });
    await waitFor(() => expect([...document.querySelectorAll('#o-prev tbody tr')].map((tr) => tr.querySelector('td')!.textContent)).toEqual(['부서', '사원']));
    expect($('#o-go').getAttribute('aria-disabled')).toBeNull();
    cleanup();
    vi.unstubAllGlobals();
    await open('/outputs?area=a1&k=cmp', 'tmodin', (g) => {
      g.queue.compliance = [{ status: 200, body: { basis: { kind: 'confirmed', ver: 3, docId: null, snapshotHash: 'h', official: true }, rate: null, bad: 0, ex: 0, na: 2, req: 0, tot: 0, rule: 0, gone: 0, off: 1 } }];
    });
    // TP5302-01: 검수 기준 판은 사본 meta.checkVer — 이 가짜에는 해시 'h' 사본이 없어 판을 모르므로 판을 붙이지 않는다(지금 판으로 짐작하지 않음)
    await waitFor(() => expect($('#o-prev .ph').textContent).toBe('요약 · 준수율 미산정 (미준수 0, 예외 0, 신청 중 0, 비대상 2, 미적용 규칙 1개) — 모델 화면과 같은 계산'));
  });
  it('[SC-38] 기준을 작업본으로 — 안내 경고 · 만들기 흐리게 + 이유 · DDL 카드 링크가 기준을 따라감', async () => {
    await open('/outputs?area=a1');
    expect(screen.getByRole('link', { name: 'DDL 화면' }).getAttribute('href')).toBe('/ddl?area=a1&ver=3');
    fireEvent.change($('#o-ver'), { target: { value: 'work' } });
    expect($('#o-note').className).toBe('banner u-mt-12 warning');
    expect($('#o-note').textContent).toBe('미리보기 — 승인 전(비공식). 작업본은 미리보기만 할 수 있습니다 — 공식 산출물은 승인된 확정본에서 만드세요.');
    expect($('#o-go').getAttribute('aria-disabled')).toBe('true');
    expect($('#o-go').title).toBe('승인된 확정본만 내려받을 수 있습니다');
    expect(screen.getByRole('link', { name: 'DDL 화면' }).getAttribute('href')).toBe('/ddl?area=a1&src=work');
    fireEvent.click($('#o-go'));
    expect(await screen.findByText('승인된 확정본만 내려받을 수 있습니다 — 미리보기는 볼 수 있습니다')).toBeTruthy();
  });
  it('[SC-38] ERD 카드 — 형식은 목업대로 · 만들 수 있음 · 미리보기는 표제란(T-P3-503)', async () => {
    await open('/outputs?area=a1');
    fireEvent.click($('[data-k="erd"]'));
    expect($('#o-title').textContent).toBe('ERD');
    expect([...$<HTMLSelectElement>('#o-fmt').options].map((o) => o.text)).toEqual(['pdf', 'png', 'svg']);
    expect($('#o-go').getAttribute('aria-disabled')).toBeNull();
    expect($('#o-prev').textContent).toContain('시스템 › 영역');
  });
});

describe('만들기 · 최근 산출물', () => {
  it('[ST-R08][SC-38] 테이블 정의서 만들기 — Idempotency-Key · 진행 상태 · 끝나면 최근 목록 · 토스트', async () => {
    const f = await open('/outputs?area=a1');
    await waitFor(() => expect($('#recent').textContent).toContain('이 업무 영역에서 만든 산출물이 아직 없습니다'));
    fireEvent.click($('#o-go'));
    await waitFor(() => expect(sentOf(f, 'POST', EXPORTS)).toHaveLength(1));
    const s = sentOf(f, 'POST', EXPORTS)[0]!;
    expect(s.body).toEqual({ kind: 'table_def', basis: 'confirmed', ver: 3 });
    expect(s.headers.get('idempotency-key')).toBeTruthy();
    expect(await screen.findByText('인사관리_테이블 정의서_v3.xlsx을(를) 만들었습니다 — 최근 만든 산출물에서 내려받으세요 · 기관 양식 · 표지 포함')).toBeTruthy();
    await waitFor(() => expect($('#recent').textContent).toContain('테이블 정의서'));
    expect(sentOf(f, 'GET', `/api/v1/exports/${uuidOf(1)}`).length).toBeGreaterThan(0);
  });
  it('[F-318][SC-38] 결과가 불명확(네트워크)하면 다시 눌러도 같은 키 · 409는 알리고 다시 읽음', async () => {
    const f = await open('/outputs?area=a1');
    f.queue.createExport = ['network'];
    fireEvent.click($('#o-go'));
    expect(await screen.findByText(/^산출물을 만들지 않았습니다\. /)).toBeTruthy();
    await waitFor(() => expect($('#o-go').getAttribute('aria-busy')).toBeNull());
    fireEvent.click($('#o-go'));
    await waitFor(() => expect(sentOf(f, 'POST', EXPORTS)).toHaveLength(2));
    const [a, b] = sentOf(f, 'POST', EXPORTS);
    expect(b!.headers.get('idempotency-key')).toBe(a!.headers.get('idempotency-key'));
    await screen.findByText(/을\(를\) 만들었습니다/);
    f.queue.createExport = [{ status: 409, body: { code: 'CONFLICT_STATE', message: '산출물을 만들지 않았습니다. 그사이 상태가 바뀌었습니다. 최신 상태로 다시 불러온 뒤 다시 하세요' } }];
    const lists = sentOf(f, 'GET', EXPORTS).length;
    await waitFor(() => expect($('#o-go').getAttribute('aria-busy')).toBeNull());
    fireEvent.click($('#o-go'));
    expect(await screen.findByText('산출물을 만들지 않았습니다. 그사이 상태가 바뀌었습니다. 최신 상태로 다시 불러온 뒤 다시 하세요')).toBeTruthy();
    await waitFor(() => expect(sentOf(f, 'GET', EXPORTS).length).toBeGreaterThan(lists));
    expect(sentOf(f, 'POST', EXPORTS)[2]!.headers.get('idempotency-key')).not.toBe(a!.headers.get('idempotency-key'));
  });
  it('[ST-R08] 최근 만든 산출물 — 행 · 다시 받기(파일 이름 = Content-Disposition) · 만드는 중 표시', async () => {
    await open('/outputs?area=a1', 'tmodin', (f) => {
      f.exports = [exportItem({ id: uuidOf(9), fileName: '인사관리_테이블 정의서_v3.xlsx' }), exportItem({ id: uuidOf(8), status: 'running', kind: 'ddl', basisKind: 'review', ver: 4 })];
    });
    await waitFor(() => expect(document.querySelectorAll('#recent tr')).toHaveLength(2));
    const rows = [...document.querySelectorAll('#recent tr')];
    expect(rows[0]!.textContent).toContain('테이블 정의서인사관리 · v3 확정본김모델');
    expect(rows[1]!.textContent).toContain('DDL 스크립트 (검토용)인사관리 · v4 제출 사본 — 검토용');
    expect(rows[1]!.textContent).toContain('만드는 중');
    fireEvent.click(screen.getByRole('button', { name: '내려받기' }));
    await waitFor(() => expect(clicks).toEqual(['인사관리_테이블 정의서_v3.xlsx']));
  });
});

describe('권한', () => {
  it('[SC-38] 조회 전용 · 담당 밖 모델러 — 만들기 흐리게 + 이유(산출물 문구), 다시 받기도 흐리게', async () => {
    await open('/outputs?area=a1', 'tview', (f) => {
      f.exports = [exportItem({ id: uuidOf(9) })];
    });
    expect($('#o-go').title).toBe('조회 전용 — 내려받기는 모델러 · DA · 기관 담당자 · 감리');
    await waitFor(() => expect(screen.getByRole('button', { name: '내려받기' }).getAttribute('aria-disabled')).toBe('true'));
    cleanup();
    vi.unstubAllGlobals();
    await open('/outputs?area=a1', 'tmodin', (f) => {
      f.system = sys({ code: 'RQMS', name: '요구사항관리', schema: 'RQMS' });
      f.area.systemCode = 'RQMS';
    });
    expect($('#o-go').title).toBe('담당 시스템의 산출물만 내려받을 수 있습니다');
  });
  it('[SC-38] 조회 범위 밖(403 FORBIDDEN_SCOPE) → 오류 화면(what ‘<시스템> 산출물’)', async () => {
    const f = fakeOutputs(meOf('tmod'));
    f.queue.exports = [{ status: 403, body: { code: 'FORBIDDEN_SCOPE', message: 'x' } }];
    renderApp('/outputs?area=a1', f.responder);
    await waitFor(() => expect(loc()).toBe(`/error?code=403&need=${encodeURIComponent('이 시스템 조회 범위').replace(/%20/g, '+')}&what=${encodeURIComponent('통합ERP 산출물').replace(/%20/g, '+')}`));
  });
});

describe('수정 1(TP2703)', () => {
  it('[TP2703-02] 주소의 사본 — 열람 확인 전에는 만들기 흐리게, 거절되면 확정본 기준 유지 + 알림(오류 화면으로 가지 않음)', async () => {
    const f = fakeOutputs(meOf('tmodin'));
    f.copies['snap:REQ-2026-0011'] = { basis: REVIEW, model: MODEL_OK, hidden: {} };
    installFetch(f);
    let release: () => void = () => {};
    const held = new Promise<void>((r) => (release = r));
    renderApp('/outputs?area=a1&snap=REQ-2026-0011', async (url, init) => {
      if (new URL(url, 'http://x').pathname === '/api/v1/areas/a1/compliance') await held;
      return f.responder(url, init);
    });
    await waitFor(() => expect($('#o-go')?.title).toBe('사본 열람을 확인하는 중'));
    expect($('#o-go').getAttribute('aria-disabled')).toBe('true');
    release();
    expect(await screen.findByText('결재 중인 제출본은 신청자와 결재 담당자만 볼 수 있습니다')).toBeTruthy();
    await waitFor(() => expect($<HTMLSelectElement>('#o-ver').value).toBe('conf'));
    expect([...$<HTMLSelectElement>('#o-ver').options].map((o) => o.value)).toEqual(['conf', 'work']);
    expect($('#o-go').getAttribute('aria-disabled')).toBeNull();
    expect(loc()).toBe('/outputs?area=a1&snap=REQ-2026-0011');
  });
  it('[TP2703-02] 볼 수 있는 사본 — 서버가 허용하면 그 사본으로 만들기(검토용 안내)', async () => {
    const f = await open('/outputs?area=a1&snap=REQ-2026-0011', 'tmodin', (g) => {
      g.copies['snap:REQ-2026-0011'] = { basis: REVIEW, model: MODEL_OK };
    });
    await waitFor(() => expect($('#o-go').getAttribute('aria-disabled')).toBeNull());
    expect($<HTMLSelectElement>('#o-ver').value).toBe('snap:REQ-2026-0011');
    expect($('#o-note').className).toBe('banner u-mt-12 info');
    fireEvent.click($('#o-go'));
    await waitFor(() => expect(sentOf(f, 'POST', EXPORTS)).toHaveLength(1));
    expect(sentOf(f, 'POST', EXPORTS)[0]!.body).toEqual({ kind: 'table_def', snap: 'REQ-2026-0011' });
  });
  it('[TP2703-04] 테이블 정의서 만들기 — 사유를 요구하면 사유 창, 넣어 다시 요청', async () => {
    const f = await open('/outputs?area=a1', 'tmodin', (g) => {
      g.piiAttrs = ['a12'];
    });
    fireEvent.click($('#o-go'));
    await screen.findByRole('dialog', { name: '개인정보 컬럼이 든 테이블 정의서 만들기' });
    fireEvent.change($('#rsn-in'), { target: { value: '정기 보고' } });
    fireEvent.click(screen.getByRole('button', { name: '확인' }));
    await waitFor(() => expect(sentOf(f, 'POST', EXPORTS)).toHaveLength(2));
    expect(sentOf(f, 'POST', EXPORTS)[1]!.body).toEqual({ kind: 'table_def', basis: 'confirmed', ver: 3, reason: '정기 보고' });
    expect(await screen.findByText(/을\(를\) 만들었습니다/)).toBeTruthy();
  });
  it('[TP2703-05] 진행 조회 403 — 알림 · 조회 멈춤 · 만들기 풀림 / 401 — 로그인 / 500 — [다시 시도]', async () => {
    const f = await open('/outputs?area=a1');
    f.queue.export = [{ status: 403, body: { code: 'FORBIDDEN', message: '이 산출물을 볼 수 없습니다' } }];
    fireEvent.click($('#o-go'));
    expect(await screen.findByText('이 산출물을 볼 수 없습니다')).toBeTruthy();
    await waitFor(() => expect($('#o-go').getAttribute('aria-busy')).toBeNull());
    const n = sentOf(f, 'GET', `/api/v1/exports/${uuidOf(1)}`).length;
    await new Promise((r) => setTimeout(r, 1300));
    expect(sentOf(f, 'GET', `/api/v1/exports/${uuidOf(1)}`).length).toBe(n);
    cleanup();
    vi.unstubAllGlobals();
    const g = await open('/outputs?area=a1');
    g.queue.export = [{ status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } }];
    fireEvent.click($('#o-go'));
    expect(await screen.findByText('진행 상태를 확인하지 못했습니다')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(await screen.findByText(/을\(를\) 만들었습니다/)).toBeTruthy();
    cleanup();
    vi.unstubAllGlobals();
    const h = await open('/outputs?area=a1');
    h.queue.export = [{ status: 401, body: { code: 'SESSION_EXPIRED', message: 'x' } }];
    fireEvent.click($('#o-go'));
    await waitFor(() => expect(loc()).toBe('/login?from=%2Foutputs%3Farea%3Da1&expired=1'));
  });
});

describe('수정 2(TP2703-R1)', () => {
  const holdCompliance = (f: FakeOutputs) => {
    // 준수율 요청은 사본 확인 · 미리보기(테이블 목록 — T-P3-503)로 여럿이 함께 걸릴 수 있다 — 놓을 때 모두 놓는다
    const waiting: Array<() => void> = [];
    const st = { hold: false, release: () => waiting.splice(0).forEach((r) => r()) };
    const responder: typeof f.responder = async (url, init) => {
      if (st.hold && new URL(url, 'http://x').pathname === '/api/v1/areas/a1/compliance') await new Promise<void>((r) => waiting.push(r));
      return f.responder(url, init);
    };
    return { st, responder };
  };
  it('[TP2703-R1-02] 확인 전 사본은 선택지 · 기준 · DDL 링크에 없음, 주소 사본이 A → B로 바뀌면 A 선택이 남지 않음', async () => {
    const f = fakeOutputs(meOf('tmodin'));
    f.copies['snap:REQ-A'] = { basis: { ...REVIEW, docId: 'REQ-A' }, model: MODEL_OK };
    f.copies['snap:REQ-B'] = { basis: { ...REVIEW, docId: 'REQ-B' }, model: MODEL_OK };
    installFetch(f);
    const h = holdCompliance(f);
    h.st.hold = true;
    const view = renderApp('/outputs?area=a1&snap=REQ-A', h.responder);
    await waitFor(() => expect(document.querySelector('#o-ver option')).not.toBeNull());
    expect([...$<HTMLSelectElement>('#o-ver').options].map((o) => o.value)).toEqual(['conf', 'work']);
    expect(screen.getByRole('link', { name: 'DDL 화면' }).getAttribute('href')).toBe('/ddl?area=a1&ver=3');
    expect($('#o-go').title).toBe('사본 열람을 확인하는 중');
    h.st.hold = false;
    h.st.release();
    await waitFor(() => expect($<HTMLSelectElement>('#o-ver').value).toBe('snap:REQ-A'));
    expect(screen.getByRole('link', { name: 'DDL 화면' }).getAttribute('href')).toBe('/ddl?area=a1&snap=REQ-A');
    h.st.hold = true;
    view.go('/outputs?area=a1&snap=REQ-B');
    await waitFor(() => expect($<HTMLSelectElement>('#o-ver').value).toBe('conf'));
    expect([...$<HTMLSelectElement>('#o-ver').options].map((o) => o.value)).toEqual(['conf', 'work']);
    expect(screen.getByRole('link', { name: 'DDL 화면' }).getAttribute('href')).toBe('/ddl?area=a1&ver=3');
    fireEvent.click($('#o-go'));
    expect(sentOf(f, 'POST', EXPORTS)).toHaveLength(0);
    h.st.hold = false;
    h.st.release();
    await waitFor(() => expect($<HTMLSelectElement>('#o-ver').value).toBe('snap:REQ-B'));
    fireEvent.click($('#o-go'));
    await waitFor(() => expect(sentOf(f, 'POST', EXPORTS)).toHaveLength(1));
    expect(sentOf(f, 'POST', EXPORTS)[0]!.body).toEqual({ kind: 'table_def', snap: 'REQ-B' });
  });
  it('[TP2703-R1-03] 사본 확인 실패(500) — 안내 + [다시 시도], 그동안 확정본으로 만들 수 있음', async () => {
    const f = await open('/outputs?area=a1&snap=REQ-2026-0011', 'tmodin', (g) => {
      g.copies['snap:REQ-2026-0011'] = { basis: REVIEW, model: MODEL_OK };
      g.queue.compliance = [{ status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } }];
    });
    const alert = await screen.findByText(/^사본 열람을 확인하지 못했습니다\. /);
    expect(alert).toBeTruthy();
    expect($<HTMLSelectElement>('#o-ver').value).toBe('conf');
    expect($('#o-go').getAttribute('aria-disabled')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect($<HTMLSelectElement>('#o-ver').value).toBe('snap:REQ-2026-0011'));
    expect(screen.queryByText(/^사본 열람을 확인하지 못했습니다/)).toBeNull();
    fireEvent.click($('#o-go'));
    await waitFor(() => expect(sentOf(f, 'POST', EXPORTS)).toHaveLength(1));
  });
  it('[TP2703-R1-04][F-318] 사유를 넣은 만들기가 불명확(네트워크)하면 다시 눌러도 같은 본문(사유 포함) · 같은 키', async () => {
    const f = await open('/outputs?area=a1', 'tmodin', (g) => {
      g.piiAttrs = ['a12'];
    });
    fireEvent.click($('#o-go'));
    await screen.findByRole('dialog', { name: '개인정보 컬럼이 든 테이블 정의서 만들기' });
    f.queue.createExport = ['network'];
    fireEvent.change($('#rsn-in'), { target: { value: '정기 보고' } });
    fireEvent.click(screen.getByRole('button', { name: '확인' }));
    expect(await screen.findByText(/^산출물을 만들지 않았습니다\. /)).toBeTruthy();
    await waitFor(() => expect($('#o-go').getAttribute('aria-busy')).toBeNull());
    fireEvent.click($('#o-go'));
    await waitFor(() => expect(sentOf(f, 'POST', EXPORTS)).toHaveLength(3));
    const [, b, c] = sentOf(f, 'POST', EXPORTS);
    expect(c!.body).toEqual({ kind: 'table_def', basis: 'confirmed', ver: 3, reason: '정기 보고' });
    expect(c!.headers.get('idempotency-key')).toBe(b!.headers.get('idempotency-key'));
    expect(await screen.findByText(/을\(를\) 만들었습니다/)).toBeTruthy();
  });
});

describe('703b(F-446 · 702 실제 계약)', () => {
  it('[F-446][SC-38] 사본 A → 주소 B(확인 실패) → A로 돌아오면 다시 사본 A가 기준', async () => {
    const f = fakeOutputs(meOf('tmodin'));
    f.copies['snap:REQ-A'] = { basis: { ...REVIEW, docId: 'REQ-A' }, model: MODEL_OK };
    f.copies['snap:REQ-B'] = { basis: { ...REVIEW, docId: 'REQ-B' }, model: MODEL_OK };
    installFetch(f);
    const view = renderApp('/outputs?area=a1&snap=REQ-A', f.responder);
    await waitFor(() => expect($<HTMLSelectElement>('#o-ver')?.value).toBe('snap:REQ-A'));
    f.queue.compliance = [{ status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } }];
    view.go('/outputs?area=a1&snap=REQ-B');
    expect(await screen.findByText(/^사본 열람을 확인하지 못했습니다\. /)).toBeTruthy();
    expect($<HTMLSelectElement>('#o-ver').value).toBe('conf');
    view.go('/outputs?area=a1&snap=REQ-A');
    await waitFor(() => expect($<HTMLSelectElement>('#o-ver').value).toBe('snap:REQ-A'));
    expect(screen.getByRole('link', { name: 'DDL 화면' }).getAttribute('href')).toBe('/ddl?area=a1&snap=REQ-A');
  });
  it('[F-446][SC-38] 이미 고른 사본의 재확인이 500이면 사본을 기준 · DDL 링크에서 빼고 확정본 + [다시 시도]', async () => {
    const f = await open('/outputs?area=a1&snap=REQ-2026-0011', 'tmodin', (g) => {
      g.copies['snap:REQ-2026-0011'] = { basis: REVIEW, model: MODEL_OK };
    });
    await waitFor(() => expect($<HTMLSelectElement>('#o-ver').value).toBe('snap:REQ-2026-0011'));
    f.queue.createExport = [{ status: 409, body: { code: 'CONFLICT_STATE', message: '산출물을 만들지 않았습니다. 그사이 상태가 바뀌었습니다. 최신 상태로 다시 불러온 뒤 다시 하세요', detail: { reason: 'ended' } } }];
    f.queue.compliance = [{ status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } }];
    fireEvent.click($('#o-go'));
    expect(await screen.findByText(/^사본 열람을 확인하지 못했습니다\. /)).toBeTruthy();
    await waitFor(() => expect($<HTMLSelectElement>('#o-ver').value).toBe('conf'));
    expect([...$<HTMLSelectElement>('#o-ver').options].map((o) => o.value)).toEqual(['conf', 'work']);
    expect(screen.getByRole('link', { name: 'DDL 화면' }).getAttribute('href')).toBe('/ddl?area=a1&ver=3');
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect($<HTMLSelectElement>('#o-ver').value).toBe('snap:REQ-2026-0011'));
  });
});

describe('703b — 702 실제 응답 · 오류(F-442)', () => {
  it('[F-442][ST-R08] 다시 받기 — 그 검토용 문서가 반려 · 회수됐으면 409 CONFLICT_STATE(서버 문구) · 받지 않고 목록 다시 읽음', async () => {
    const f = await open('/outputs?area=a1', 'tmodin', (g) => {
      g.copies['snap:REQ-2026-0009'] = { basis: { ...REVIEW, docId: 'REQ-2026-0009', kind: 'ended', step: 'rejected' }, model: MODEL_OK };
      g.exports = [exportItem({ id: uuidOf(5), basisKind: 'review', ver: 4, docId: 'REQ-2026-0009' })];
    });
    await waitFor(() => expect(document.querySelectorAll('#recent tr')).toHaveLength(1));
    const before = sentOf(f, 'GET', EXPORTS).length;
    fireEvent.click(screen.getByRole('button', { name: '내려받기' }));
    expect(await screen.findByText('산출물을 내려받기하지 않았습니다. 그사이 상태가 바뀌었습니다. 최신 상태로 다시 불러온 뒤 다시 하세요')).toBeTruthy();
    await waitFor(() => expect(sentOf(f, 'GET', EXPORTS).length).toBeGreaterThan(before));
    expect(clicks).toEqual([]);
  });
  it('[F-442][SC-38] 만들기 응답은 생성물 Export 꼴(UUID · 필수 칸) — 진행 조회도 그 id로', async () => {
    const f = await open('/outputs?area=a1');
    fireEvent.click($('#o-go'));
    await waitFor(() => expect(sentOf(f, 'POST', EXPORTS)).toHaveLength(1));
    await waitFor(() => expect(sentOf(f, 'GET', `/api/v1/exports/${uuidOf(1)}`).length).toBeGreaterThan(0));
    expect(f.exports[0]).toMatchObject({ id: uuidOf(1), dbms: 'Oracle', typeRulesVer: 1, namingTemplate: { id: 'default', ver: 1 }, piiCols: 0, snapshotHash: CONF.snapshotHash });
  });
});

/** 가짜 서버를 직접 부른다 — 702 실제 판정 · 순서와 같은지(화면 없이) */
async function call(f: FakeOutputs, method: string, url: string, body?: unknown): Promise<{ status: number; body: { code?: string; field?: string; detail?: Record<string, unknown>; basis?: { docId: string | null } } }> {
  const r = await f.responder(url, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }), headers: { 'content-type': 'application/json' } });
  if (r instanceof Response) return { status: r.status, body: {} };
  return r as { status: number; body: never };
}
const DL = '/api/v1/areas/a1/ddl/download';
const dlBody = (o: Record<string, unknown> = {}) => ({ preset: 'create', scope: 'area', expectedHash: CONF.snapshotHash, ...o });

describe('수정 1(TP2703b)', () => {
  it('[TP2703b-01] DDL 내려받기 기록(파일 보관 없음) — 가짜 서버도 실제처럼 409 detail.status done, 화면은 내려받기 흐리게 + 이유 · 요청 안 함', async () => {
    const f = await open('/outputs?area=a1', 'tmodin', (g) => {
      g.exports = [exportItem({ id: uuidOf(7), kind: 'ddl', preset: 'create', fileName: 'ERP_인사관리_v3.sql' })];
    });
    const r = await call(f, 'GET', `/api/v1/exports/${uuidOf(7)}/file`);
    expect(r).toMatchObject({ status: 409, body: { code: 'CONFLICT_STATE', detail: { status: 'done' } } });
    const before = sentOf(f, 'GET', `/api/v1/exports/${uuidOf(7)}/file`).length;
    const btn = await screen.findByRole('button', { name: '내려받기' });
    expect(btn.getAttribute('aria-disabled')).toBe('true');
    expect(btn.title).toBe(DDL_FILE_WHY);
    fireEvent.click(btn);
    expect(await screen.findByText(DDL_FILE_WHY)).toBeTruthy();
    expect(sentOf(f, 'GET', `/api/v1/exports/${uuidOf(7)}/file`).length).toBe(before);
    expect(clicks).toEqual([]);
  });
  it('[TP2703b-02] 완료 문서 snap — 그 문서를 못 봐도 확정본 규칙으로 열고 docId = 볼 수 있는 완료 문서 또는 null', async () => {
    const f = fakeOutputs(meOf('tmodin'));
    f.copies['snap:AP-2026-0012'] = { basis: CONF, model: MODEL_OK, hidden: {} };
    const a = await call(f, 'GET', '/api/v1/areas/a1/ddl?snap=AP-2026-0012');
    expect(a.status).toBe(200);
    expect(a.body.basis!.docId).toBeNull();
    f.copies['snap:AP-2026-0013'] = { basis: { ...CONF, docId: 'AP-2026-0013' }, model: MODEL_OK };
    const b = await call(f, 'GET', '/api/v1/areas/a1/ddl?snap=AP-2026-0012');
    expect(b.status).toBe(200);
    expect(b.body.basis!.docId).toBe('AP-2026-0013');
  });
  it('[TP2703b-02] 결재 중 버전의 작업본 — 그 결재 문서를 못 보면 403 snapshot(작업본 사본에 hidden 없이도), 볼 수 있으면 열림', async () => {
    const f = fakeOutputs(meOf('tmodin'), { area: { version: { ver: 4, state: 'review', baseVer: 3, rev: 1, work: null } } });
    f.copies['snap:REQ-2026-0011'] = { basis: REVIEW, model: MODEL_OK, hidden: {} };
    f.openSnap = REVIEW.snapshotHash; // 열린 버전 v4에 연결된 사본(702 model_versions.snapshot_id — F-496)
    const a = await call(f, 'GET', '/api/v1/areas/a1/ddl?basis=work');
    expect(a).toMatchObject({ status: 403, body: { code: 'FORBIDDEN', detail: { reason: 'snapshot' } } });
    delete f.copies['snap:REQ-2026-0011']!.hidden;
    expect((await call(f, 'GET', '/api/v1/areas/a1/ddl?basis=work')).status).toBe(200);
  });
  it('[TP2703b-03] 내려받기 · 만들기 — 본문 형식 오류 · 사유 정규화가 기준 선택 · 사유 요구보다 먼저', async () => {
    const f = fakeOutputs(meOf('tmodin'));
    f.piiAttrs = ['a12'];
    expect(await call(f, 'POST', DL, dlBody({ extra: 1 }))).toMatchObject({ status: 400, body: { code: 'VALIDATION_MALFORMED', field: 'extra' } });
    expect(await call(f, 'POST', DL, dlBody({ preset: 'drop' }))).toMatchObject({ status: 400, body: { code: 'VALIDATION_FORMAT', field: 'preset' } });
    expect(await call(f, 'POST', DL, dlBody({ reason: 'x'.repeat(501) }))).toMatchObject({ status: 400, body: { code: 'VALIDATION_FORMAT', field: 'reason' } });
    expect(await call(f, 'POST', DL, dlBody({ snap: 'NONE', ver: 0 }))).toMatchObject({ status: 400, body: { code: 'VALIDATION_FORMAT', field: 'ver' } });
    expect(await call(f, 'POST', DL, dlBody({ reason: '   ' }))).toMatchObject({ status: 400, body: { code: 'VALIDATION_REQUIRED_INPUT', field: 'reason' } });
    expect(await call(f, 'POST', EXPORTS, { kind: 'table_def', ver: 0 })).toMatchObject({ status: 400, body: { code: 'VALIDATION_FORMAT', field: 'ver' } });
    expect(await call(f, 'POST', EXPORTS, { kind: 'table_def', reason: '  ' })).toMatchObject({ status: 400, body: { code: 'VALIDATION_REQUIRED_INPUT', field: 'reason' } });
    expect(await call(f, 'POST', EXPORTS, { kind: 'xlsx' })).toMatchObject({ status: 400, body: { code: 'VALIDATION_FORMAT', field: 'kind' } });
  });
  it('[TP2703b-03] 조회 범위 밖 — 사유 요구보다 먼저 403 FORBIDDEN_SCOPE(out.export 거절 FORBIDDEN과 구분)', async () => {
    // 외주 모델러(조회 범위 = 담당 ERP) — 다른 시스템(RQMS) 영역
    const f = fakeOutputs(meOf('tmod'));
    f.system = { ...f.system, code: 'RQMS' };
    f.piiAttrs = ['a12'];
    expect(await call(f, 'POST', DL, dlBody())).toMatchObject({ status: 403, body: { code: 'FORBIDDEN_SCOPE' } });
    expect(await call(f, 'POST', EXPORTS, { kind: 'table_def' })).toMatchObject({ status: 403, body: { code: 'FORBIDDEN_SCOPE' } });
    const v = fakeOutputs(meOf('tview'));
    v.piiAttrs = ['a12'];
    expect(await call(v, 'POST', DL, dlBody())).toMatchObject({ status: 403, body: { code: 'FORBIDDEN' } });
    expect(await call(v, 'POST', EXPORTS, { kind: 'table_def' })).toMatchObject({ status: 403, body: { code: 'FORBIDDEN' } });
  });
  it('[TP2703b-03] 만들기가 403 FORBIDDEN_SCOPE면 사유 창 없이 알리고 다시 읽어 범위 오류 화면으로', async () => {
    const f = await open('/outputs?area=a1');
    // 그사이 조회 범위가 바뀜(외주 모델러 · 영역 시스템이 담당 밖)
    f.piiAttrs = ['a12'];
    f.me = meOf('tmod');
    f.system = { ...f.system, code: 'RQMS' };
    fireEvent.click($('#o-go'));
    await waitFor(() => expect(sentOf(f, 'POST', EXPORTS)).toHaveLength(1));
    await waitFor(() => expect(loc()).toBe(`/error?code=403&need=${encodeURIComponent('이 시스템 조회 범위').replace(/%20/g, '+')}&what=${encodeURIComponent('통합ERP 산출물').replace(/%20/g, '+')}`));
  });
});

describe('704 — 가짜 서버 목록 cursor · 준수율 정책을 702 실제와 맞춤(F-490 · F-491)', () => {
  const asciiB64url = (s: string) => btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const list = (f: FakeOutputs, qs = '') => call(f, 'GET', `${EXPORTS}${qs}`) as Promise<{ status: number; body: { code?: string; field?: string; items?: Array<{ id: string; at: string }>; nextCursor?: string | null } }>;

  it('[F-490] 목록 cursor 왕복 — [마이크로초 UTC 시각, UUID] JSON 배열 base64url · (at, id) 내림차순 · 다음 쪽 · 마지막 쪽 nextCursor null', async () => {
    const f = fakeOutputs(meOf('tmodin'));
    f.exports = [
      exportItem({ id: uuidOf(1), at: '2026-12-01T09:00:00.000001Z' }),
      exportItem({ id: uuidOf(3), at: '2026-12-03T09:00:00.123456Z' }),
      exportItem({ id: uuidOf(2), at: '2026-12-03T09:00:00.123456Z' }),
    ];
    const a = await list(f, '?limit=2');
    expect(a.status).toBe(200);
    expect(a.body.items!.map((x) => x.id)).toEqual([uuidOf(3), uuidOf(2)]);
    expect(a.body.nextCursor).toBe(encodeCursor('2026-12-03T09:00:00.123456Z', uuidOf(2)));
    expect(JSON.parse(atob(a.body.nextCursor!.replace(/-/g, '+').replace(/_/g, '/')))).toEqual(['2026-12-03T09:00:00.123456Z', uuidOf(2)]);
    expect(decodeCursor(a.body.nextCursor!)).toEqual({ at: '2026-12-03T09:00:00.123456Z', id: uuidOf(2) });
    const b = await list(f, `?limit=2&cursor=${a.body.nextCursor}`);
    expect([b.status, b.body.items!.map((x) => x.id), b.body.nextCursor]).toEqual([200, [uuidOf(1)], null]);
    // 기본 limit 50 — 한 쪽에 다 들어가면 nextCursor null
    expect((await list(f)).body).toMatchObject({ nextCursor: null });
  });

  it('[F-490] 잘못된 cursor · limit은 400 VALIDATION_MALFORMED — 옛 ‘시각|UUID’ · 없는 날짜 · 연도 0000 · 밀리초 · 대문자 UUID · 빈 값 · limit 0 · 201', async () => {
    const f = fakeOutputs(meOf('tmodin'));
    const id = uuidOf(7);
    const bad = [
      `2026-12-08T09:00:00.000000Z|${id}`,
      asciiB64url(JSON.stringify(['2026-02-30T09:00:00.000000Z', id])),
      asciiB64url(JSON.stringify(['0000-01-01T00:00:00.000000Z', id])),
      asciiB64url(JSON.stringify(['2026-12-08T09:00:00.000Z', id])),
      asciiB64url(JSON.stringify(['2026-12-08T09:00:00.000000Z', 'ABCDEF00-0000-4000-8000-000000000007'])),
      asciiB64url(JSON.stringify(['2026-12-08T09:00:00.000000Z'])),
      asciiB64url('not json'),
      '',
    ];
    for (const c of bad) expect(await list(f, `?cursor=${encodeURIComponent(c)}`), c).toMatchObject({ status: 400, body: { code: 'VALIDATION_MALFORMED', field: 'cursor' } });
    for (const l of ['0', '201', 'x', '1000']) expect(await list(f, `?limit=${l}`), l).toMatchObject({ status: 400, body: { code: 'VALIDATION_MALFORMED', field: 'limit' } });
    expect((await list(f, `?cursor=${encodeCursor('2026-12-08T09:00:00.000000Z', id)}`)).status).toBe(200);
  });

  /** 판정은 모두 ok(준수)인데 물리명 규칙(예약어)에 걸리는 모델 — 판정 상태와 규칙 결과가 엇갈린다 */
  const MODEL_RULE: DdlModel = {
    entities: [
      {
        id: 'e1', name: '주문', phys: 'ORDER_M', desc: '',
        attrs: [
          { id: 'a1', name: '주문번호', phys: 'ORDER_NO', type: 'N', len: 10, scale: null, pk: true, nn: true, desc: '' },
          { id: 'a2', name: '사용자', phys: 'USER', type: 'V', len: 20, scale: null, pk: false, nn: false, desc: '' },
        ],
      },
    ],
    relations: [],
    // 엔터티는 엔터티 용어에 연결(MD-54 · D-089) — 이 사례는 속성 규칙 위반만 본다
    extra: { attrs: { a1: { s: 'ok' }, a2: { s: 'ok' } }, entities: { e1: { term: 'et1' } } },
  };
  const judge = { a1: { s: 'ok' as const }, a2: { s: 'ok' as const } };

  it('[F-491][ST-R08] 준수율에 시스템 검사 정책 적용 — 판정 ok여도 예약어 물리명(USER)은 규칙 위반으로 미준수 · 엔터티 위반 목록에 그 속성', async () => {
    const f = fakeOutputs(meOf('tmodin'));
    f.copies.conf = { basis: CONF, model: MODEL_RULE };
    const r = (await call(f, 'GET', '/api/v1/areas/a1/compliance')) as unknown as { status: number; body: Record<string, unknown> & { entities: Array<{ entityId: string; tot: number; bad: number; violations: unknown[] }> } };
    expect(r.status).toBe(200);
    const want = complianceOf(MODEL_RULE, judge, compliancePolicyOf('Oracle'));
    expect(want).toMatchObject({ rule: 1, bad: 1, tot: 3 });
    // 정책 없이 판정만 보면 모두 준수 — 엇갈리는 사례
    expect(complianceOf(MODEL_RULE, judge)).toMatchObject({ rule: 0, bad: 0, rate: 100 });
    expect(r.body).toMatchObject({ rate: want.rate, bad: 1, rule: 1, tot: 3, off: want.off });
    expect(r.body.entities).toEqual([{ entityId: 'e1', name: '주문', phys: 'ORDER_M', tot: 2, bad: 1, violations: [{ entityId: 'e1', attrId: 'a2' }] }]);
  });

  it('[F-491] 정책의 DBMS는 시스템 DBMS — 같은 모델 · 판정이라도 DBMS마다 예약어 판정이 다르면 결과가 다르다', async () => {
    const out: Record<string, unknown> = {};
    for (const dbms of ['Oracle', 'MySQL'] as const) {
      const f = fakeOutputs(meOf('tmodin'));
      f.system = sys({ code: 'ERP', name: '통합ERP', schema: 'ERP', dbms, dbmsVersion: dbms === 'Oracle' ? '19c' : '8.0' });
      f.copies.conf = { basis: CONF, model: MODEL_RULE };
      const r = (await call(f, 'GET', '/api/v1/areas/a1/compliance')) as unknown as { status: number; body: { rule: number; bad: number } };
      const want = complianceOf(MODEL_RULE, judge, compliancePolicyOf(dbms));
      expect({ rule: r.body.rule, bad: r.body.bad }).toEqual({ rule: want.rule, bad: want.bad });
      out[dbms] = want.rule;
    }
    expect(out.Oracle).not.toEqual(out.MySQL);
  });
});
