// @vitest-environment jsdom
/**
 * T-P3-708 전체 검색 창 — 묶음 순서 · 최대 수 · 앞부분 일치 · 권한 · 한 묶음 실패 · 늦은 응답 · 키보드 이동 · 한글 조합 · 닫기.
 * 실제 App(메모리 라우터) + 가짜 서버. 실제 브라우저 단언은 e2e/behaviors/global-search.spec.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { DictSearchItem, GlobalSearchResult, Me } from '@neodb/api-client';
import { canUser, type PermId } from '@neodb/rules';
import { SCREENS } from '../src/screens';
import { meToActor, rulesCtxFor } from '../src/session/access';
import { renderApp, type Responder } from './render';
import { meOf, TODAY } from './fixtures';
import { dictHits, docHits, modelHits, openTarget, screenHits } from '../src/shell/globalSearchRules';
import { setTreeHandler, type TreeEvent } from '../src/shell/treeCmdBus';

const dict = (id: string, name: string, abbr = '', o: Partial<DictSearchItem> = {}): DictSearchItem => ({ id, name, abbr, kind: 'word', description: '', domainName: null, src: 'common', status: 'active', ver: 1, ...o });
const docs = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `REQ-2026-000${i + 1}`, title: `고객 신청 ${i + 1}`, type: 'dict' as const, step: 'da' as const }));
const model = (i: number, attr = false) => ({ areaId: 'ar-1', areaName: '고객관리', systemCode: 'ERP', ver: 1, entityId: `e-${i}`, entityName: `고객${i}`, entityPhys: `CUST_${i}`, attrId: attr ? `a-${i}` : null, attrName: attr ? '고객번호' : null, attrPhys: attr ? 'CUST_NO' : null });
const result = (d: unknown[], m: unknown[]): GlobalSearchResult => ({ docs: { items: d, nextCursor: null }, models: { items: m, nextCursor: null } }) as GlobalSearchResult;

const qOf = (url: string) => new URL(url, 'http://x').searchParams.get('q') ?? '';
interface Opt {
  me?: Me;
  dict?: (q: string) => ReturnType<Responder>;
  global?: (q: string, group: string | null) => ReturnType<Responder>;
}
const groupOf = (url: string) => new URL(url, 'http://x').searchParams.get('group');
const dictPage = (items: DictSearchItem[]) => ({ status: 200, body: { items, mode: 'contains', nextCursor: null, total: items.length, totalCapped: false } });
function server(o: Opt = {}): Responder {
  return (url) => {
    if (url.endsWith('/api/v1/auth/me')) return { status: 200, body: o.me ?? meOf('tda') };
    if (url.includes('/api/v1/dictionary/search') && qOf(url)) return o.dict ? o.dict(qOf(url)) : dictPage([dict('W-1', '고객', 'CUST')]);
    if (url.includes('/api/v1/search?')) return o.global ? o.global(qOf(url), groupOf(url)) :{ status: 200, body: result(docs(1), [model(1), model(1, true)]) };
    return { status: 404 };
  };
}
const open = async () => {
  fireEvent.click(await screen.findByRole('button', { name: '전체 검색 (Ctrl+K)' }));
  const dlg = await screen.findByRole('dialog', { name: '전체 검색' });
  return { dlg, q: within(dlg).getByRole('searchbox', { name: '검색어' }) as HTMLInputElement };
};
const type = (q: HTMLInputElement, v: string) => fireEvent.change(q, { target: { value: v } });
const groups = (dlg: HTMLElement) => [...dlg.querySelectorAll('.gs-g')].map((x) => x.textContent);
const opts = (dlg: HTMLElement) => within(dlg).queryAllByRole('option');
const at = () => screen.getByTestId('location').textContent;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  setTreeHandler(null);
});

describe('규칙', () => {
  it('[BH-_shell-023] 2글자 이하는 앞부분 일치만(대소문자 무시), 3글자 이상은 포함 — 사전 · 화면', () => {
    const items = [dict('W-1', '신고객', 'NCUST'), dict('W-2', '고객', 'CUST'), dict('W-3', '고객번호', 'CUST_NO'), dict('W-4', '주고객명', 'MCUST_NM')];
    expect(dictHits('고객', items).map((x) => x.text)).toEqual(['고객', '고객번호']);
    expect(dictHits('cu', items).map((x) => x.text)).toEqual(['고객', '고객번호']);
    expect(dictHits('고객명', items).map((x) => x.text)).toEqual(['주고객명']);
    expect(dictHits('ust', items)).toHaveLength(4);
    const me = meOf('tda');
    expect(screenHits('사전', me, TODAY).map((x) => x.text)).toEqual(['사전 엑셀 일괄']);
    expect(screenHits('sc-10', me, TODAY).map((x) => x.to)).toEqual(['/dictionary']);
  });

  it('사전 — 정확 → 앞부분 → 나머지, 같으면 짧은 이름 먼저 · 삭제 보관 제외 · 사용 중지 표시 · 최대 6', () => {
    const hits = dictHits('고객번', [
      dict('W-5', '신고객번호', 'X'),
      dict('W-4', '고객번호목록', 'X'),
      dict('W-3', '고객번호', 'X', { life: 'retired', status: 'retired', kind: 'term' }),
      dict('W-2', '고객번', 'X'),
      dict('W-1', '고객번지', 'X', { life: 'archived' }),
      ...Array.from({ length: 5 }, (_, i) => dict(`W-9${i}`, `우리고객번호${i}`, 'X')),
    ]);
    expect(hits.slice(0, 4).map((x) => x.text)).toEqual(['고객번', '고객번호', '고객번호목록', '신고객번호']);
    expect(hits).toHaveLength(6);
    expect(hits[1]).toMatchObject({ sub: '용어 · W-3 · 사용 중지', to: '/dictionary?q=%EA%B3%A0%EA%B0%9D%EB%B2%88%ED%98%B8&sel=term%2FW-3' });
  });

  it('결재 문서 5 · 모델 8 · 화면 4까지, 주소는 제품 경로', () => {
    expect(docHits(docs(7))).toHaveLength(5);
    expect(docHits(docs(1))[0]).toMatchObject({ mono: 'REQ-2026-0001', text: '고객 신청 1', sub: 'DA 승인', to: '/approvals?doc=REQ-2026-0001' });
    expect(modelHits(Array.from({ length: 12 }, (_, i) => model(i)))).toHaveLength(8);
    expect(modelHits([model(1), model(1, true)])).toMatchObject([
      { text: '고객1', mono: 'CUST_1', sub: '고객관리 · 엔터티', to: '/model?area=ar-1&focus=e-1' },
      { text: '고객1.고객번호', sub: '고객관리 · 속성', to: '/model?area=ar-1&focus=e-1' },
    ]);
    expect(screenHits('sc-', meOf('tda'), TODAY)).toHaveLength(4);
  });

  it('화면 — 권한이 없어 메뉴에 없는 화면은 나오지 않는다', () => {
    const names = (id: string, q: string) => screenHits(q, meOf(id), TODAY).map((x) => x.to);
    expect(names('tadm', '시스템 상태')).toEqual(['/ops-status']);
    expect(names('tview', '시스템 상태')).toEqual([]);
    expect(names('tview', '감사 로그')).toEqual([]);
    expect(names('taud', '감사 로그')).toEqual(['/audit']);
    expect(names('tview', '마이페이지')).toEqual(['/mypage']);
    expect(names('tview', 'DDL 출력')).toEqual(['/ddl']);
  });

  it('화면 목록 전체 — 계정마다 그 화면의 권한이 있을 때만 나온다(권한을 안 정한 화면이 없다)', () => {
    // 기대 = 화면마다 라우트 · 화면 안의 보기 권한(구현 표를 베끼지 않고 따로 적는다). null = 세션만
    const need: Record<string, PermId | null> = {
      '/': null, '/mypage': null, '/approvals': null,
      '/dictionary': 'dict.view', '/excel-import': 'dict.view', '/uploads': 'dict.view', '/dict-grid': 'dict.view', '/candidates': 'dict.view', '/dict-history': 'dict.view',
      '/domain-groups': 'dict.view', '/datatypes': 'dict.view', '/std-common': 'dict.view', '/rules': 'dict.view',
      '/system': 'model.view', '/model': 'model.view', '/standardize': 'model.view', '/term-wizard': 'model.view', '/ddl': 'model.view', '/outputs': 'model.view',
      '/db-catalog': 'dbcat.view', '/import-excel': 'model.edit', '/import': 'model.edit',
      '/settings': 'settings', '/audit': 'audit.view', '/ops-status': 'settings',
    };
    expect(Object.keys(need).sort()).toEqual(SCREENS.map((s) => s.path).sort());
    const expired = { ...meOf('tmod'), until: '2026-01-01' };
    for (const me of [...['tadm', 'tda', 'tmod', 'tmodin', 'tbiz', 'town', 'taud', 'tview'].map((x) => meOf(x)), expired]) {
      const a = meToActor(me);
      for (const s of SCREENS) {
        const p = need[s.path]!;
        const want = p === null || canUser(rulesCtxFor(a, TODAY), a, p);
        expect(screenHits(s.title, me, TODAY).some((x) => x.to === s.path), `${me.id} ${s.path}`).toBe(want);
      }
    }
    expect(screenHits('DB 카탈로그', meOf('tview'), TODAY)).toEqual([]);
    expect(screenHits('DB 카탈로그', meOf('taud'), TODAY).map((x) => x.to)).toEqual(['/db-catalog']);
  });

  it('사전 — 공백이 있는 검색어도 그대로 이름 · 약어와 견준다', () => {
    const items = [dict('W-1', '고객번호', 'CUST_NO'), dict('W-2', '신규 고객 번호', 'NCUST'), dict('W-3', '번호고객', 'NO_CUST')];
    expect(dictHits('고객 번호', items).map((x) => x.text)).toEqual(['신규 고객 번호']);
    expect(dictHits(' 고객번호 ', items).map((x) => x.text)).toEqual(['고객번호']);
  });

  it('같은 모델 영역 안의 이동인지 가린다', () => {
    expect(openTarget('/model?area=ar-1&focus=e-2', '/model', '?area=ar-1')).toEqual({ area: 'ar-1', id: 'e-2' });
    expect(openTarget('/model?area=ar-1&focus=e-2', '/model', '?area=ar-9')).toBeNull();
    expect(openTarget('/model?area=ar-1&focus=e-2', '/ddl', '?area=ar-1')).toBeNull();
    expect(openTarget('/audit', '/model', '?area=ar-1')).toBeNull();
  });
});

describe('전체 검색 창', () => {
  it('빈 검색어 안내 → 입력하면 사전 · 결재 문서 · 모델 · 화면 순서, 첫 결과 선택', async () => {
    renderApp('/', server({ dict: () => dictPage([dict('W-1', '결재', 'APRV')]), global: () => ({ status: 200, body: result(docs(1), [model(1)]) }) }));
    const { dlg, q } = await open();
    expect(dlg.querySelector('.gs-empty')!.textContent).toBe('검색어를 입력하세요. 최근 연 화면·문서는 여기에 보입니다(실제 제품).');
    expect(q.placeholder).toBe('단어·용어·도메인, 신청번호, 엔터티·속성, 화면 이름');
    expect(dlg.querySelector('.gs-foot')!.textContent).toBe('↑↓ 이동 · Enter 열기 · 사전은 2글자 이하면 앞부분 일치(23 §6-1)');
    type(q, '결재');
    await waitFor(() => expect(groups(dlg)).toEqual(['표준 사전', '결재 문서', '모델', '화면']));
    expect(opts(dlg).map((o) => o.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false', 'false']);
    expect(q.getAttribute('aria-activedescendant')).toBe(opts(dlg)[0]!.id);
    type(q, '');
    await waitFor(() => expect(dlg.querySelector('.gs-empty')!.textContent).toContain('검색어를 입력하세요'));
  });

  it('결과 없음 문구 — 모든 묶음의 답이 온 뒤에만', async () => {
    const wait: Array<(v: { status: number; body: unknown }) => void> = [];
    renderApp('/', server({ dict: () => dictPage([]), global: () => new Promise((r) => wait.push(r)) }));
    const { dlg, q } = await open();
    type(q, '없는말');
    await waitFor(() => expect(wait).toHaveLength(2));
    expect(dlg.textContent).not.toContain('결과가 없습니다');
    await act(async () => wait[0]!({ status: 200, body: result([], []) }));
    expect(dlg.textContent, '한 묶음의 답이 아직 없다').not.toContain('결과가 없습니다');
    await act(async () => wait[1]!({ status: 200, body: result([], []) }));
    await waitFor(() => expect(dlg.querySelector('.gs-empty')!.textContent).toBe('‘없는말’ 결과가 없습니다. 사전에 없는 단어면 모델에서 후보 등록을 하세요.'));
    expect(dlg.querySelector('.gs-empty b')!.textContent).toBe('후보 등록');
  });

  it('한 묶음이 실패해도 나머지는 보이고 실패를 알린다', async () => {
    renderApp('/', server({ dict: () => ({ status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } }) }));
    const { dlg, q } = await open();
    type(q, '고객');
    await waitFor(() => expect(groups(dlg)).toEqual(['결재 문서', '모델']));
    await waitFor(() => expect(dlg.textContent).toContain('표준 사전을 찾지 못했습니다'));
    expect(dlg.textContent).not.toContain('결과가 없습니다');
  });

  it('전체 검색 조회가 실패해도 사전은 보인다', async () => {
    renderApp('/', server({ global: () => ({ status: 403, body: { code: 'FORBIDDEN', message: 'x' } }) }));
    const { dlg, q } = await open();
    type(q, '고객');
    await waitFor(() => expect(groups(dlg)).toEqual(['표준 사전']));
    await waitFor(() => expect(dlg.textContent).toContain('결재 문서를 찾지 못했습니다'));
    expect(dlg.textContent).toContain('모델을 찾지 못했습니다');
  });

  it.each([
    ['doc', '결재 문서를', ['표준 사전', '모델']],
    ['model', '모델을', ['표준 사전', '결재 문서']],
  ])('결재 문서 · 모델은 따로 묻는다 — %s만 실패하면 그 묶음만 안내하고 나머지는 보인다', async (bad, name, shown) => {
    const { calls } = renderApp('/', server({ global: (_q, g) => (g === bad ? { status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } } : { status: 200, body: result(docs(1), [model(1)]) }) }));
    const { dlg, q } = await open();
    type(q, '고객');
    await waitFor(() => expect(dlg.textContent).toContain(`${name} 찾지 못했습니다`));
    await waitFor(() => expect(groups(dlg)).toEqual(shown));
    expect(dlg.querySelectorAll('[role="status"]')).toHaveLength(1);
    expect(calls.filter((c) => c.url.includes('/api/v1/search?')).map((c) => groupOf(c.url)).sort()).toEqual(['doc', 'model']);
  });

  it('늦게 온 옛 검색어의 결과는 새 결과를 덮지 않는다', async () => {
    const wait = new Map<string, (v: { status: number; body: unknown }) => void>();
    renderApp('/', server({ dict: (s) => new Promise((r) => wait.set(s, r)), global: () => ({ status: 200, body: result([], []) }) }));
    const { dlg, q } = await open();
    type(q, '고객');
    await waitFor(() => expect(wait.has('고객')).toBe(true));
    type(q, '사원');
    await waitFor(() => expect(wait.has('사원')).toBe(true));
    await act(async () => wait.get('사원')!(dictPage([dict('W-2', '사원', 'EMP')])));
    await waitFor(() => expect(opts(dlg).map((o) => o.textContent)).toEqual(['사원 EMP단어 · W-2']));
    await act(async () => wait.get('고객')!(dictPage([dict('W-1', '고객', 'CUST')])));
    expect(opts(dlg).map((o) => o.textContent)).toEqual(['사원 EMP단어 · W-2']);
  });

  it('권한이 없는 묶음은 묻지도 보이지도 않는다(사용 기한이 지난 계정)', async () => {
    const { calls } = renderApp('/mypage', server({ me: { ...meOf('tmod'), until: '2026-01-01' } }));
    const { dlg, q } = await open();
    type(q, '마이');
    await waitFor(() => expect(groups(dlg)).toEqual(['화면']));
    await act(() => new Promise((r) => setTimeout(r, 400)));
    expect(calls.filter((c) => qOf(c.url) === '마이')).toEqual([]);
    expect(groups(dlg)).toEqual(['화면']);
  });

  it('↑ ↓ · Enter 이동, 한글 조합 중 Enter는 이동하지 않는다 · 이동하면 창이 닫힌다', async () => {
    renderApp('/', server());
    const { dlg, q } = await open();
    type(q, '고객');
    await waitFor(() => expect(opts(dlg)).toHaveLength(4));
    const sel = () => opts(dlg).findIndex((o) => o.getAttribute('aria-selected') === 'true');
    fireEvent.keyDown(q, { key: 'ArrowUp' });
    expect(sel()).toBe(0);
    fireEvent.keyDown(q, { key: 'ArrowDown' });
    expect(sel()).toBe(1);
    for (let i = 0; i < 9; i++) fireEvent.keyDown(q, { key: 'ArrowDown' });
    expect(sel()).toBe(3);
    fireEvent.keyDown(q, { key: 'ArrowUp' });
    fireEvent.keyDown(q, { key: 'ArrowUp' });
    expect(sel()).toBe(1);
    fireEvent.keyDown(q, { key: 'Enter', isComposing: true });
    fireEvent.keyDown(q, { key: 'Enter', keyCode: 229 });
    expect(at()).toBe('/');
    expect(screen.queryByRole('dialog', { name: '전체 검색' })).not.toBeNull();
    fireEvent.keyDown(q, { key: 'Enter' });
    await waitFor(() => expect(at()).toContain('/approvals'));
    expect(screen.queryByRole('dialog', { name: '전체 검색' })).toBeNull();
  });

  it('결과를 눌러도 이동하고 닫힌다 · 결과가 없으면 Enter는 아무 일도 하지 않는다', async () => {
    renderApp('/', server({ dict: () => dictPage([]), global: () => ({ status: 200, body: result([], []) }) }));
    const { dlg, q } = await open();
    fireEvent.keyDown(q, { key: 'Enter' });
    fireEvent.keyDown(q, { key: 'ArrowDown' });
    expect(at()).toBe('/');
    type(q, '마이페이지');
    fireEvent.click(await within(dlg).findByRole('option'));
    await waitFor(() => expect(at()).toBe('/mypage'));
    expect(screen.queryByRole('dialog', { name: '전체 검색' })).toBeNull();
  });

  it('Esc(조합 중은 아님) · 바깥 클릭으로 닫히고 검색 단추로 초점 복귀, 창 안 클릭 · 안에서 끌어 나온 클릭은 닫지 않는다', async () => {
    renderApp('/', server());
    let { dlg, q } = await open();
    fireEvent.keyDown(q, { key: 'Escape', isComposing: true });
    fireEvent.mouseDown(q);
    fireEvent.click(dlg);
    fireEvent.click(dlg.querySelector('.gs-foot')!);
    expect(screen.queryByRole('dialog', { name: '전체 검색' })).not.toBeNull();
    fireEvent.keyDown(q, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: '전체 검색' })).toBeNull();
    expect(document.activeElement!.id).toBe('gsearch');
    ({ dlg, q } = await open());
    expect(q.value).toBe('');
    fireEvent.mouseDown(dlg);
    fireEvent.click(dlg);
    expect(screen.queryByRole('dialog', { name: '전체 검색' })).toBeNull();
    expect(document.activeElement!.id).toBe('gsearch');
  });

  it('지금 연 모델 영역의 엔터티를 고르면 화면에도 선택을 건넨다', async () => {
    const base = server({ dict: () => dictPage([]), global: () => ({ status: 200, body: result([], [model(3)]) }) });
    // 모델 화면의 자료는 답하지 않는다 — 화면이 오류로 떠나지 않고 주소만 남는다
    renderApp('/model?area=ar-1', (url, init) => (/auth\/me$|\/search\?/.test(url) ? base(url, init) : new Promise(() => {})));
    const { dlg, q } = await open();
    const got: TreeEvent[] = [];
    setTreeHandler((ev) => !!got.push(ev));
    type(q, '고객3');
    await waitFor(() => expect(opts(dlg)).toHaveLength(1));
    fireEvent.keyDown(q, { key: 'Enter' });
    await waitFor(() => expect(at()).toBe('/model?area=ar-1&focus=e-3'));
    expect(got).toEqual([{ type: 'select', area: 'ar-1', kind: 'entity', id: 'e-3', fit: true }]);
  });
});

describe('404 [검색으로 찾기]', () => {
  it('[BH-error-008] 전체 검색 창이 열리고 what이 검색어로 채워져 결과가 바로 보인다', async () => {
    const spy = vi.fn((q: string) => ({ status: 200, body: result(q === 'REQ-2026-0001' ? docs(1) : [], []) }));
    renderApp('/error?code=404&what=REQ-2026-0001', server({ dict: () => dictPage([]), global: spy }));
    fireEvent.click(await screen.findByRole('button', { name: '검색으로 찾기' }));
    const dlg = await screen.findByRole('dialog', { name: '전체 검색' });
    expect((within(dlg).getByRole('searchbox') as HTMLInputElement).value).toBe('REQ-2026-0001');
    await waitFor(() => expect(groups(dlg)).toEqual(['결재 문서']));
    expect(at()).toBe('/error?code=404&what=REQ-2026-0001');
  });
});
