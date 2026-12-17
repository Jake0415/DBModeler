// @vitest-environment jsdom
/**
 * T-P3-044 P3 관문 전 — 건너뛴 시험을 푸는 화면 고침.
 * F-857(시스템 홈 세션 회수) · F-1194(트리 DDL 이동이 고른 사본 유지) · 셸(후보 큐 대기 건수 · 제정 차수) · 결재함(화면 안내 · 빈 칸 표시 · 건수 알림 · 다음 단계) ·
 * 업로드 이력 검색 빠른 입력 · 엑셀 일괄 소문자 약어 제안.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ApprovalDetail } from '@neodb/api-client';
import { renderApp, type Responder } from './render';
import { area, fakeCatalog, sys } from './catalogServer';
import { DECIDE, doc, fakeAppr, item, type FakeDoc } from './apprServer';
import { fakeAuth } from './authServer';
import { CONF, MODEL_OK, WORK, fakeOutputs, hash64, installFetch, queryOf, sentOf } from './outputsServer';
import { installFlowFakes, sampleSnapshot, useMemoryPort } from './modelFixtures';
import { meOf } from './fixtures';
import { basisQuery } from '../src/shell/ModelObjTree';
import { suggestFix } from '../src/pages/excel-import/review';
import type { ApprBatchRef } from '../src/pages/approvals/apprRules';
import { publishTree } from '../src/shell/treeCmdBus';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const loc = () => screen.getByTestId('location').textContent ?? '';

beforeAll(() => installFlowFakes());
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  publishTree(null);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/* ───────────── F-857 ───────────── */
describe('F-857 시스템 홈 — 열어 둔 창에서 세션이 회수되면 로그인 화면', () => {
  const ERP = sys({ code: 'ERP', name: '통합ERP' });
  const A1 = area({ id: 'a1', name: '인사관리', systemCode: 'ERP', version: { ver: 3, state: 'edit', baseVer: 2, rev: 1, work: null } });
  const open = async () => {
    const g = { deny: null as null | { status: number; code: string } };
    const f = fakeCatalog(meOf('tmod'), [ERP], [A1]);
    renderApp('/system?system=ERP', (url, init) => {
      if (g.deny && new URL(url, 'http://x').pathname === '/api/v1/auth/me') return { status: g.deny.status, body: { code: g.deny.code, message: 'x. y. z' } };
      return f.responder(url, init);
    });
    await screen.findByRole('heading', { level: 1, name: '통합ERP' });
    await waitFor(() => expect($('#area-a1')).not.toBeNull());
    return { g, f };
  };
  // 페이지를 열 때 한 번 부르는 만료 영역 자동 영구 삭제(T-P6-402 · BH-system-071 — POST …/areas/purge-expired)는 만들기 · 저장이 아니므로 세지 않는다
  const posts = (f: Awaited<ReturnType<typeof open>>['f'], m: string) => f.sent.filter((s) => s.method === m && !s.url.includes('/purge-expired')).length;
  const CASES = [
    ['SESSION_REVOKED', 401, '&revoked=1'],
    ['SESSION_EXPIRED', 401, '&expired=1'],
    ['SESSION_PASSWORD_CHANGE_REQUIRED', 403, ''],
  ] as const;

  it.each(CASES)('[BH-system-013] [만들기] 직전 확인이 %s(%d) → 로그인 화면(온 곳 · 이유) · 만들지 않음', async (code, status, extra) => {
    const { g, f } = await open();
    fireEvent.click($('#add-area')!);
    await screen.findByRole('dialog', { name: '새 업무 영역' });
    fireEvent.change($('#ma-name')!, { target: { value: '산출물' } });
    g.deny = { status, code };
    fireEvent.click(screen.getByRole('button', { name: '만들기' }));
    await waitFor(() => expect(loc()).toBe(`/login?from=${encodeURIComponent('/system?system=ERP')}${extra}`));
    if (code === 'SESSION_REVOKED') expect(await screen.findByText(/계정 상태나 비밀번호가 바뀌어 로그아웃됐습니다/)).toBeTruthy();
    expect(posts(f, 'POST')).toBe(0);
  });
  it('[BH-system-032] [저장] 직전 확인이 SESSION_REVOKED → 로그인 화면 · 저장하지 않음', async () => {
    const { g, f } = await open();
    fireEvent.click($('#area-a1 [data-menu-btn]')!);
    fireEvent.click(await screen.findByRole('menuitem', { name: /영역 정보 수정/ }));
    await screen.findByRole('dialog', { name: '영역 정보 수정' });
    fireEvent.change($('#ae-desc')!, { target: { value: '새 설명' } });
    g.deny = { status: 401, code: 'SESSION_REVOKED' };
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(loc()).toContain('/login?from='));
    expect(loc()).toContain('revoked=1');
    expect(posts(f, 'PATCH')).toBe(0);
  });
  it('[BH-system-026] ⋯ ‘영역 정보 수정’을 누를 때 이미 회수됐으면 창을 열지 않고 로그인 화면', async () => {
    const { g } = await open();
    g.deny = { status: 401, code: 'SESSION_REVOKED' };
    fireEvent.click($('#area-a1 [data-menu-btn]')!);
    fireEvent.click(await screen.findByRole('menuitem', { name: /영역 정보 수정/ }));
    await waitFor(() => expect(loc()).toContain('revoked=1'));
    expect(screen.queryByRole('dialog', { name: '영역 정보 수정' })).toBeNull();
  });
});

/* ───────────── F-1194 ───────────── */
describe('F-1194 모델 트리 이동 — 지금 고른 기준을 주소에 남긴다(목업 app.js 3420 sn)', () => {
  it('[BH-_shell-095] 같은 영역 · DDL 화면이면 DDL로는 기준(사본 · 이전 확정본 · 작업본) 그대로, 모델 · 산출물로는 사본만', () => {
    const at = (search: string, pathname = '/ddl') => ({ pathname, search });
    expect(basisQuery(at('?area=a1&snap=REQ-1&focus=e1'), 'a1', 'ddl')).toBe('&snap=REQ-1');
    expect(basisQuery(at('?area=a1&ver=2'), 'a1', 'ddl')).toBe('&ver=2');
    expect(basisQuery(at('?area=a1&src=work'), 'a1', 'ddl')).toBe('&src=work');
    expect(basisQuery(at('?area=a1&ver=2'), 'a1', 'model')).toBe('');
    expect(basisQuery(at('?area=a1&snap=REQ-1'), 'a1', 'model')).toBe('&snap=REQ-1');
    expect(basisQuery(at('?area=a1&snap=A%26B', '/model'), 'a1', 'outputs')).toBe('&snap=A%26B');
  });
  it('[BH-_shell-095] 다른 영역 · 기준을 고르지 않은 주소 · 기준이 없는 화면이면 붙이지 않는다', () => {
    expect(basisQuery({ pathname: '/ddl', search: '?area=a1&snap=REQ-1' }, 'a2', 'ddl')).toBe('');
    expect(basisQuery({ pathname: '/ddl', search: '?area=a1' }, 'a1', 'ddl')).toBe('');
    expect(basisQuery({ pathname: '/standardize', search: '?area=a1&ver=2' }, 'a1', 'ddl')).toBe('');
  });
  // 옛 사본(v2)에만 있는 테이블 e9 — 지금 확정본(v3)에는 없다. [DDL 미리보기]를 누르면 focus가 붙고 기준과 그 테이블이 그대로여야 한다
  it.each([
    ['사본', '&snap=AP-OLD', 'e9'],
    ['이전 확정본', '&ver=2', 'e9'],
    ['작업본', '&src=work', 'e-cust'],
  ])('[BH-_shell-095] DDL에서 %s(%s)을 고른 채 트리 엔터티의 [DDL 미리보기] → 기준 유지 + focus, 그 테이블이 남는다', async (_n, basis, ent) => {
    const old = { basis: { ...CONF, ver: 2, docId: 'AP-OLD', snapshotHash: hash64('old') }, model: { ...MODEL_OK, entities: [...MODEL_OK.entities, { ...MODEL_OK.entities[0]!, id: 'e9', name: '옛테이블', phys: 'OLD_TB' }] } };
    const f = fakeOutputs(meOf('tmodin'), { copies: { conf: { basis: CONF, model: MODEL_OK }, 'snap:AP-OLD': old, 'ver:2': old, work: { basis: WORK, model: MODEL_OK } } });
    f.extras = true;
    installFetch(f);
    const port = useMemoryPort({ seed: sampleSnapshot() });
    try {
      renderApp(`/ddl?area=a1${basis}`, (url, init) => {
        const p = new URL(url, 'http://x').pathname;
        if (p === '/api/v1/systems') return { status: 200, body: { items: [f.system] } };
        if (p === `/api/v1/systems/${f.system.code}/areas`) return { status: 200, body: { items: [f.area] } };
        return f.responder(url, init);
      });
      const row = () => $(`#tr-obj [data-k="e:${ent}"]`);
      await waitFor(() => expect(row()).not.toBeNull());
      fireEvent.contextMenu(row()!);
      fireEvent.click($('#tr-ctx [data-cmd="ddl"]')!);
      await waitFor(() => expect(loc()).toBe(`/ddl?area=a1${basis}&focus=${ent}`));
      await act(async () => void (await new Promise((r) => setTimeout(r, 50))));
      expect(row(), '고른 기준의 테이블이 트리에 남는다').not.toBeNull();
      if (ent === 'e9') expect($('#sql')!.textContent).toContain('OLD_TB');
      const last = sentOf(f, 'GET', '/api/v1/areas/a1/ddl').at(-1)!;
      if (ent === 'e9') expect(JSON.stringify(queryOf(last))).toMatch(/AP-OLD|"ver":"?2/);
      else expect(queryOf(last)).toMatchObject({ basis: 'work' });
    } finally {
      port.restore();
    }
  });
});

/* ───────────── 셸 ───────────── */
describe('셸 — 후보 큐 대기 건수 · 제품 정보 제정 차수', () => {
  const server =
    (o: { open?: number; round?: number } = {}): Responder =>
    (url) => {
      const p = new URL(url, 'http://x').pathname;
      if (p === '/api/v1/auth/me') return { status: 200, body: meOf('tda') };
      if (p === '/api/v1/candidates' && o.open !== undefined) return { status: 200, body: { items: [], nextCursor: null, counts: { all: o.open, open: o.open, converting: 0, done: 0, guided: 0, rejected: 0 } } };
      if (p === '/api/v1/publication-state' && o.round !== undefined) return { status: 200, body: { round: o.round, at: null, by: null, pending: { adds: 0, chgs: 0, dels: 0, items: 0, changes: 0 } } };
      if (p === '/api/v1/dictionary/common-editions') return { status: 200, body: { items: [{ ver: '2025.11', round: 8, current: true, baseDate: '2025-11-01', codes: 1, domains: 1, entityTerms: 0, terms: 1, words: 1 }] } };
      return { status: 404 };
    };
  const openMenu = async () => {
    fireEvent.click(await screen.findByRole('button', { name: '표준 사전' }));
    return screen.findByRole('link', { name: /^후보 큐/ });
  };
  it('[BH-_shell-005] 대기 후보 3건 → ‘후보 큐’ 옆 3', async () => {
    renderApp('/', server({ open: 3 }));
    const a = await openMenu();
    await waitFor(() => expect(a.querySelector('.mcount')?.textContent).toBe('3'));
  });
  it.each([[0], [undefined]])('[BH-_shell-005] 대기 %s건(없음 · 못 읽음) → 숫자 없음', async (open) => {
    renderApp('/', server({ open }));
    const a = await openMenu();
    await act(async () => void (await new Promise((r) => setTimeout(r, 30))));
    expect(a.querySelector('.mcount')).toBeNull();
  });
  it('[BH-_shell-045] 제품 정보의 사전 기준 = 공통표준 n차(판) · 기관 사전 제정 N차', async () => {
    renderApp('/', server({ round: 4 }));
    fireEvent.click(await screen.findByRole('button', { name: /^사용자 메뉴 · / }));
    fireEvent.click(screen.getByRole('menuitem', { name: /^제품 정보/ }));
    const dlg = await screen.findByRole('dialog', { name: '제품 정보' });
    await waitFor(() => expect(dlg.querySelectorAll('dl.kv dd')[4]!.textContent).toBe('공통표준 8차(2025.11) · 기관 사전 제정 4차'));
  });
});

/* ───────────── 결재함 ───────────── */
describe('결재함 — 화면 안내 · 빈 필수 칸 · 건수 알림 · 다음 단계', () => {
  const BATCH = { id: 'b1', no: 'UP-2026-0007', part: 0, kind: 'term', fileName: 'a.xlsx', sub: { new: 1, chg: 0, pick: 0, conflict: 0, unuse: 0, hold: 0, excl: 0 } } as unknown as ApprBatchRef;
  const open = async (path: string, who: string, docs: FakeDoc[], setup?: (f: ReturnType<typeof fakeAppr>) => void, codes = ['ERP', 'RQMS']) => {
    const f = fakeAppr(meOf(who), docs);
    setup?.(f);
    const systems = codes.map((code) => sys({ code }));
    renderApp(path, (url, init) => (new URL(url, 'http://x').pathname === '/api/v1/systems' ? { status: 200, body: { items: systems } } : f.responder(url, init)), '2026-12-07');
    await waitFor(() => expect($('#boxes')?.children.length).toBeGreaterThan(0));
    return f;
  };
  const D = doc({ id: 'REQ-2026-0016', title: '고객', myTurn: true, actions: { ...DECIDE }, items: [item({ key: 'k1', name: '고객', seq: 1 }), item({ key: 'k2', name: '주소', op: 'add', seq: 2 })] });

  it('[BH-_shell-053] 머리 끝 ‘화면 안내’ — 접힘이 기본, 펼치면 결재함 안내', async () => {
    await open('/approvals', 'tda', []);
    const b = within($('.page-header')!).getByRole('button', { name: '화면 안내' });
    expect(b.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(b);
    expect(screen.getByRole('region', { name: '결재함 화면 안내' }).hidden).toBe(false);
    expect($('.page-header')!.nextElementSibling).toBe(screen.getByRole('region', { name: '결재함 화면 안내' }));
  });
  it('[BH-_shell-070] 반려 창 — 빈 의견 칸은 aria-invalid, 채우면 풀린다(공백만은 빈 값)', async () => {
    await open('/approvals?sel=REQ-2026-0016', 'tda', [{ doc: D, boxes: ['queue'] }]);
    fireEvent.click(await screen.findByRole('button', { name: '반려' }));
    const t = $('#rej-why')!;
    expect(t.getAttribute('aria-invalid')).toBe('true');
    fireEvent.change(t, { target: { value: '   ' } });
    expect(t.getAttribute('aria-invalid')).toBe('true');
    fireEvent.change(t, { target: { value: '약어 확인' } });
    expect(t.getAttribute('aria-invalid')).toBe('false');
  });
  it('[BH-_shell-073] 항목 칩으로 거르면 화면 낭독기에 ‘N건’', async () => {
    await open('/approvals?sel=REQ-2026-0016', 'tda', [{ doc: D, boxes: ['queue'] }]);
    await waitFor(() => expect($('[data-itf="chg"]')).not.toBeNull());
    fireEvent.click($('[data-itf="chg"]')!);
    const live = $('#itf-live')!;
    expect(live.getAttribute('role')).toBe('status');
    await waitFor(() => expect(live.textContent).toBe('0건'), { timeout: 2000 });
    fireEvent.click($('[data-itf="add"]')!);
    await waitFor(() => expect(live.textContent).toBe('2건'), { timeout: 2000 });
  });

  const NEW = (o: Partial<ApprovalDetail>, batch: ApprBatchRef | null = null) => ({ ...doc({ id: 'REQ-2026-0030', title: '새 신청', req: 'tmod', ...o }), batch }) as ApprovalDetail;
  const path = '/approvals?new=1&doc=REQ-2026-0030';
  it('[BH-approvals-162] 사전 엑셀 일괄 신청 직후 — 띠 아래 ‘사전이 준비되면(승인 뒤) 모델을 가져오세요.’ + [모델 엑셀 가져오기]', async () => {
    await open(path, 'tmod', [{ doc: NEW({}, BATCH), boxes: ['mine'] }]);
    await waitFor(() => expect($('#new-banner')?.textContent).toContain('사전이 준비되면(승인 뒤) 모델을 가져오세요.'));
    expect(within($('#new-banner')!).getByRole('link', { name: '모델 엑셀 가져오기' }).getAttribute('href')).toBe('/import-excel');
  });
  it('[BH-approvals-162] 지금 보는 시스템이 담당이 아니면(model.edit 없음) [모델 엑셀 가져오기]를 보이지 않는다(목업 678줄)', async () => {
    expect(meOf('tmod').systems, '전제').toEqual(['ERP']);
    localStorage.setItem(`neodb-tree3-${meOf('tmod').id}`, JSON.stringify({ sys: 'RQMS' }));
    await open(path, 'tmod', [{ doc: NEW({}, BATCH), boxes: ['mine'] }]);
    await waitFor(() => expect($('#new-banner')?.textContent).toContain('신청됨'));
    await act(async () => void (await new Promise((r) => setTimeout(r, 50))));
    expect($('#new-banner a')).toBeNull();
  });
  // 목업 app.js 253 curSys — 마지막 시스템이 중지돼 목록에 없으면 담당하는 사용 중 시스템으로 판정한다(목록 맨 앞이 담당이 아니어도)
  it.each([
    ['새 신청 띠', '/approvals?new=1&doc=REQ-2026-0030', {}, '#new-banner a'],
    ['완료 문서 띠', '/approvals?sel=REQ-2026-0030&box=mine', { step: 'done' as const }, '#batch-next a'],
  ])('[BH-approvals-162][BH-approvals-163] %s — 마지막으로 본 시스템이 중지됐으면 담당 시스템으로 판정해 [모델 엑셀 가져오기]를 보인다', async (_n, p, o, link) => {
    localStorage.setItem(`neodb-tree3-${meOf('tmod').id}`, JSON.stringify({ sys: 'GONE' }));
    await open(p, 'tmod', [{ doc: NEW(o, BATCH), boxes: ['mine'] }], undefined, ['RQMS', 'ERP']);
    await waitFor(() => expect($(link)?.textContent).toBe('모델 엑셀 가져오기'));
  });
  it('[BH-approvals-163] 완료 문서 띠 — 지금 보는 시스템이 담당이 아니면 보이지 않는다', async () => {
    localStorage.setItem(`neodb-tree3-${meOf('tmod').id}`, JSON.stringify({ sys: 'RQMS' }));
    await open('/approvals?sel=REQ-2026-0030&box=mine', 'tmod', [{ doc: NEW({ step: 'done' }, BATCH), boxes: ['mine'] }]);
    await waitFor(() => expect($('#pn-doc')?.textContent).toContain('REQ-2026-0030'));
    await act(async () => void (await new Promise((r) => setTimeout(r, 50))));
    expect($('#batch-next')).toBeNull();
  });
  it('[BH-approvals-162] 업무 영역에서 낸 용어 신청 — ‘승인되면 표준 맞추기에서 모델에 반영합니다.’ + [표준 맞추기에서 반영]', async () => {
    await open(path, 'tmod', [{ doc: NEW({ area: 'a1' }), boxes: ['mine'] }], (f) => {
      f.queue.area = [{ status: 200, body: area({ id: 'a1', name: '인사', systemCode: meOf('tmod').systems[0]! }) }];
    });
    await waitFor(() => expect($('#new-banner')?.textContent).toContain('승인되면 표준 맞추기에서 모델에 반영합니다.'));
    expect(within($('#new-banner')!).getByRole('link', { name: '표준 맞추기에서 반영' }).getAttribute('href')).toBe('/standardize?area=a1&f=todo');
  });
  it('[BH-approvals-162] 그 밖의 사전 신청 · model.edit 없음 · 새 신청 결과가 아님 → 다음 단계 없음', async () => {
    await open(path, 'tmod', [{ doc: NEW({}), boxes: ['mine'] }]);
    await waitFor(() => expect($('#new-banner')?.textContent).toContain('신청됨'));
    expect($('#new-banner a')).toBeNull();
    cleanup();
    await open(path, 'tda', [{ doc: NEW({ req: 'tda' }, BATCH), boxes: ['mine'] }]);
    await waitFor(() => expect($('#new-banner')?.textContent).toContain('신청됨'));
    expect($('#new-banner a')).toBeNull();
    cleanup();
    await open(path, 'tmod', [{ doc: NEW({ step: 'done' }, BATCH), boxes: ['mine'] }]);
    await waitFor(() => expect($('#new-banner')?.textContent).toContain('새 신청 결과 화면이 아닙니다'));
    expect($('#new-banner a')).toBeNull();
  });
});

/* ───────────── 업로드 이력 · 엑셀 일괄 ───────────── */
describe('업로드 이력 검색 · 엑셀 일괄 제안', () => {
  it('검색창 — 주소가 바뀌기 전에 글자를 잇달아 넣어도 남는다 · 밖에서 바뀐 주소는 받는다', async () => {
    const auth = fakeAuth(meOf('tmod'));
    renderApp('/uploads', (url, init) => (new URL(url, 'http://x').pathname === '/api/v1/dict-batches' ? { status: 200, body: { items: [], nextCursor: null } } : auth.responder(url, init)));
    const q = (await screen.findByRole('textbox', { name: '파일명, 업로드 번호, 신청번호 찾기' })) as HTMLInputElement;
    for (let round = 0; round < 3; round++) {
      fireEvent.change(q, { target: { value: '' } });
      for (let i = 1; i <= 10; i++) fireEvent.change(q, { target: { value: 'abcdefghij'.slice(0, i) } });
      await act(async () => void (await new Promise((r) => setTimeout(r, 30))));
      expect(q.value).toBe('abcdefghij');
      await waitFor(() => expect(loc()).toBe('/uploads?q=abcdefghij'));
    }
  });
  it('[BH-uploads-004] 빠른 입력의 주소 바꾸기가 남은 채 뒤로 가기 — 뒤로 간 주소가 대기 중이던 값과 같아도 그 주소의 검색어 · 필터 · 선택을 되살린다', async () => {
    const auth = fakeAuth(meOf('tmod'));
    const view = renderApp('/uploads?q=a', (url, init) => (new URL(url, 'http://x').pathname === '/api/v1/dict-batches' ? { status: 200, body: { items: [], nextCursor: null } } : auth.responder(url, init)));
    const q = (await screen.findByRole('textbox', { name: '파일명, 업로드 번호, 신청번호 찾기' })) as HTMLInputElement;
    view.go('/uploads?q=b');
    await waitFor(() => expect(q.value).toBe('b'));
    // 입력의 주소 바꾸기가 아직 화면에 나타나지 않은 동안 뒤로 — 라우터의 replace를 붙잡아 같은 상황을 만든다
    const real = view.router.navigate.bind(view.router);
    const hold = vi.spyOn(view.router, 'navigate').mockImplementation((async (to: never, o: { replace?: boolean } | undefined) => (o?.replace ? undefined : real(to, o as never))) as never);
    fireEvent.change(q, { target: { value: 'a' } });
    fireEvent.change(q, { target: { value: 'ab' } });
    expect(hold.mock.calls.length, '전제 — 대기 중인 자체 바꾸기').toBeGreaterThanOrEqual(2);
    expect(loc()).toBe('/uploads?q=b');
    hold.mockRestore();
    view.go(-1);
    await waitFor(() => expect(q.value).toBe('a'));
    expect(loc()).toBe('/uploads?q=a');
    // 그 뒤의 입력은 다시 주소에 반영된다
    fireEvent.change(q, { target: { value: 'ac' } });
    await waitFor(() => expect(loc()).toBe('/uploads?q=ac'));
  });
  it('[BH-excel-import-057] 소문자 · 전각 약어(P-CHARS)는 대문자 제안 · 다른 금지 문자나 이름 칸은 제안 없음', () => {
    const r = (o: object) => ({ n: 1, st: 'err', rule: 'P-CHARS', bad: 'abbr', values: {}, ...o }) as never;
    expect(suggestFix('word', r({ values: { abbr: 'wkza' } }))).toEqual({ values: { abbr: 'WKZA' }, auto: true });
    expect(suggestFix('word', r({ values: { abbr: 'ｗkＺ１' } }))).toEqual({ values: { abbr: 'WKZ1' }, auto: true });
    expect(suggestFix('word', r({ values: { abbr: 'w가z' } }))).toBeNull();
    expect(suggestFix('word', r({ values: { abbr: '1ab' } }))).toBeNull();
    expect(suggestFix('word', r({ bad: 'name', values: { name: 'ab#', abbr: 'ab' } }))).toBeNull();
  });
});
