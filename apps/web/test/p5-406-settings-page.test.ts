// @vitest-environment jsdom
// T-P5-406 — 설정 › 시스템 탭 › 시스템 컬럼 세트(PH-R05 · BH-settings-051 · 159 ~ 162) — 목업 settings.html 112 ~ 117 · 398 ~ 416.
// 가짜 서버(catalogServer)에 시스템 컬럼 후보 · 추가 · 빼기를 더해 화면 흐름(바로 저장 · 토스트 · 되돌리기 · 포커스 · 저장 바)을 본다. 실제 서버 흐름은 e2e p5-406-model-w2.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { SystemColumns } from '@neodb/api-client';
import { renderApp } from './render';
import { meOf } from './fixtures';
import { area, fakeCatalog, sentOf, sys } from './catalogServer';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const ERP = sys({ code: 'ERP', name: '통합ERP', description: '전사', rev: 3 });
const toasts = () => [...document.querySelectorAll('.toasts .toast .tx, #toasts .toast .tx')].map((t) => t.textContent ?? '');
const CAND = [
  { termId: 't-proc', term: '처리일시', name: 'PRCS_DT', domain: '일시', type: 'DATE', dup: false },
  { termId: 't-reg', term: '등록일시', name: 'REG_DT', domain: '일시', type: 'DATE', dup: true },
];

function setup(o: { addFail?: boolean } = {}) {
  const f = fakeCatalog(meOf('tadm'), [ERP], [area({ id: 'a1', name: '인사관리' })]);
  const sent: Array<{ method: string; path: string; body: unknown; q: string }> = [];
  renderApp('/settings?sys=ERP#sys', async (url, init) => {
    const u = new URL(url, 'http://x');
    const method = init.method ?? 'GET';
    const body = typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
    if (u.pathname === '/api/v1/system-columns/candidates') {
      sent.push({ method, path: u.pathname, body, q: u.searchParams.get('q') ?? '' });
      const q = (u.searchParams.get('q') ?? '').toLowerCase();
      return { status: 200, body: { items: CAND.filter((c) => !q || c.term.includes(q) || c.name.toLowerCase().includes(q)).map((c) => ({ ...c, dup: f.cols.cols.some((x) => x.name === c.name) })) } };
    }
    if (u.pathname === '/api/v1/system-columns/cols' && method === 'POST') {
      sent.push({ method, path: u.pathname, body, q: '' });
      if (o.addFail) return { status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: '저장하지 않았습니다. 그사이 다른 사람이 먼저 바꿨습니다. 최신 상태를 다시 읽은 뒤 하세요' } };
      const b = body as { termId: string; req: boolean };
      const c = CAND.find((x) => x.termId === b.termId)!;
      f.cols = { ...f.cols, cols: [...f.cols.cols, { termId: c.termId, term: c.term, name: c.name, type: c.type, req: b.req }], rev: f.cols.rev + 1 } as SystemColumns;
      return { status: 200, body: { ...f.cols, excl: f.cols.excl ?? [] } };
    }
    const del = /^\/api\/v1\/system-columns\/cols\/([^/]+)$/.exec(u.pathname);
    if (del && method === 'DELETE') {
      sent.push({ method, path: u.pathname, body, q: '' });
      f.cols = { ...f.cols, cols: f.cols.cols.filter((x) => x.name !== decodeURIComponent(del[1]!)), rev: f.cols.rev + 1 };
      return { status: 200, body: { ...f.cols, excl: f.cols.excl ?? [] } };
    }
    return f.responder(url, init);
  });
  return { f, sent };
}
const rows = () => [...document.querySelectorAll('#sc-body tr')];

describe('[PH-R05][BH-settings-159] 시스템 컬럼 표', () => {
  it('저장된 세트 · ‘비대상’ · 빼기 단추 · 제외 유형 칸(저장 값) · 도움말', async () => {
    const { f } = setup();
    await waitFor(() => expect(rows()).toHaveLength(f.cols.cols.length));
    expect([...document.querySelectorAll('#sc-tbl thead th')].map((t) => t.textContent)).toEqual(['#', '용어', '컬럼명', '타입', '필수', '표준 검사', '빼기']);
    expect(rows()[0]!.textContent).toContain('비대상');
    expect(screen.getByRole('button', { name: '등록일시 빼기' })).toBeTruthy();
    const sel = document.querySelector<HTMLSelectElement>('#sc-excl')!;
    expect([...sel.options].map((x) => x.textContent)).toEqual(['없음', '외부', '외부 · 가상', '외부 · 가상 · 폐기']);
    expect(sel.value).toBe('');
    expect(document.querySelector('#sc-excl-h')!.textContent).toContain('유형별 세트는 두지 않습니다(기관 공통 세트 하나)');
  });
});

describe('[PH-R05][BH-settings-051][BH-settings-160] [용어로 추가]', () => {
  it('고르기 전 흐리게 + 이유 · ‘이미 있음’ 고를 수 없음 · 찾는 용어 없음 · 추가 = 바로 저장 + 토스트 + 표 끝 행', async () => {
    const { f, sent } = setup();
    await waitFor(() => expect(rows().length).toBeGreaterThan(0));
    fireEvent.click(document.querySelector('#sc-add')!);
    const d = await screen.findByRole('dialog', { name: '시스템 컬럼 추가 — 사전 표준 용어에서 고르기' });
    const go = d.querySelector('#scd-go')!;
    expect(go.getAttribute('aria-disabled')).toBe('true');
    expect(go.getAttribute('title')).toBe('추가할 용어를 고르세요');
    fireEvent.click(go);
    expect(d.querySelector('#scd-msg')!.textContent).toBe('추가할 용어를 고르세요');
    await waitFor(() => expect(d.querySelectorAll('#scd-list tbody tr')).toHaveLength(2));
    const dupRow = [...d.querySelectorAll('#scd-list tbody tr')].find((r) => r.textContent!.includes('등록일시'))!;
    expect(dupRow.querySelector('.badge')!.textContent).toBe('이미 있음');
    expect(within(dupRow as HTMLElement).getByRole('radio').hasAttribute('disabled')).toBe(true);
    fireEvent.change(within(d).getByLabelText('찾기'), { target: { value: 'zzz' } });
    await waitFor(() => expect(d.querySelector('#scd-list')!.textContent).toBe('찾는 표준 용어가 없습니다 — 새 용어는 표준 사전에서 신청합니다'));
    expect(sent.some((x) => x.q === 'zzz')).toBe(true);
    fireEvent.change(within(d).getByLabelText('찾기'), { target: { value: '' } });
    const pick = await within(d).findByRole('radio', { name: '처리일시 고르기' });
    fireEvent.click(pick);
    expect(go.getAttribute('aria-disabled')).toBeNull();
    fireEvent.click(within(d).getByLabelText('필수(NOT NULL)'));
    fireEvent.click(go);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '시스템 컬럼 추가 — 사전 표준 용어에서 고르기' })).toBeNull());
    expect(sent.find((x) => x.method === 'POST')!.body).toEqual({ termId: 't-proc', req: true });
    expect(toasts()).toContain('시스템 컬럼 ‘처리일시’(PRCS_DT)을(를) 추가했습니다 — 모든 시스템의 물리 보기에 바로 붙고, 다음 DDL 만들기부터 DDL에도 붙습니다 · 감사 로그에 기록');
    await waitFor(() => expect(rows().at(-1)!.textContent).toContain('PRCS_DT'));
    expect(f.cols.cols.at(-1)).toMatchObject({ name: 'PRCS_DT', req: true });
    // 저장 바는 그대로(바로 저장)
    expect(document.querySelector('#sb-msg')?.textContent ?? '').not.toContain('저장하지 않은 변경');
  });
  it('추가가 서버에서 막히면(409) 창은 남고 이유 토스트', async () => {
    setup({ addFail: true });
    await waitFor(() => expect(rows().length).toBeGreaterThan(0));
    fireEvent.click(document.querySelector('#sc-add')!);
    const d = await screen.findByRole('dialog', { name: '시스템 컬럼 추가 — 사전 표준 용어에서 고르기' });
    fireEvent.click(await within(d).findByRole('radio', { name: '처리일시 고르기' }));
    fireEvent.click(d.querySelector('#scd-go')!);
    await waitFor(() => expect(toasts().some((t) => t.includes('그사이 다른 사람이 먼저 바꿨습니다'))).toBe(true));
    expect(screen.getByRole('dialog', { name: '시스템 컬럼 추가 — 사전 표준 용어에서 고르기' })).toBeTruthy();
  });
  it('[TP5406-04] 세트가 이미 30개면 고른 뒤에도 [추가] 흐리게 + 창 안 이유 · 누르면 요청하지 않음(rules syscolsUpdateErrors)', async () => {
    const { f, sent } = setup();
    f.cols = { ...f.cols, cols: Array.from({ length: 30 }, (_, i) => ({ termId: `t${i}`, term: `용어${i}`, name: `COL_${i}`, type: 'VARCHAR(10)', req: false })) };
    await waitFor(() => expect(rows()).toHaveLength(30));
    fireEvent.click(document.querySelector('#sc-add')!);
    const d = await screen.findByRole('dialog', { name: '시스템 컬럼 추가 — 사전 표준 용어에서 고르기' });
    const go = d.querySelector('#scd-go')!;
    const FULL = '시스템 컬럼은 30개까지입니다 — 다른 컬럼을 빼고 추가하세요';
    expect(d.querySelector('#scd-msg')!.textContent).toBe(FULL);
    fireEvent.click(await within(d).findByRole('radio', { name: '처리일시 고르기' }));
    expect(go.getAttribute('aria-disabled')).toBe('true');
    expect(go.getAttribute('title')).toBe(FULL);
    fireEvent.click(go);
    await new Promise((r) => setTimeout(r, 50));
    expect(sent.some((x) => x.method === 'POST')).toBe(false);
    expect(d.querySelector('#scd-msg')!.textContent).toBe(FULL);
    expect(toasts()).toEqual([]);
  });
});

describe('[PH-R05][BH-settings-161] 행 빼기', () => {
  it('바로 저장 · 토스트 + [되돌리기](옛 기본 줄은 같은 이름의 사용 중 용어를 찾아 다시 더함) · 포커스 [용어로 추가]', async () => {
    const { f, sent } = setup();
    await waitFor(() => expect(rows().length).toBeGreaterThan(0));
    const n = rows().length;
    fireEvent.click(screen.getByRole('button', { name: '등록일시 빼기' }));
    await waitFor(() => expect(rows()).toHaveLength(n - 1));
    expect(sent.find((x) => x.method === 'DELETE')!.path).toBe('/api/v1/system-columns/cols/REG_DT');
    expect(document.activeElement).toBe(document.querySelector('#sc-add'));
    expect(toasts()).toContain('시스템 컬럼 ‘등록일시’(REG_DT)을(를) 뺐습니다 — 모든 시스템의 물리 보기에서 바로 빠지고, 다음 DDL 만들기부터 DDL에서도 빠집니다 · 감사 로그에 기록');
    fireEvent.click(screen.getByRole('button', { name: '되돌리기' }));
    await waitFor(() => expect(rows()).toHaveLength(n));
    expect(sent.some((x) => x.path.endsWith('/candidates') && x.q === 'REG_DT')).toBe(true);
    expect(sent.filter((x) => x.method === 'POST').at(-1)!.body).toEqual({ termId: 't-reg', req: true });
    expect(f.cols.cols.at(-1)!.name).toBe('REG_DT');
  });
});

describe('[PH-R05][BH-settings-162] 제외할 테이블 유형', () => {
  it('바꾸면 저장 바 1건 · [저장]하면 PUT excl(정규화한 값)', async () => {
    const { f } = setup();
    await waitFor(() => expect(document.querySelector('#sc-excl')).toBeTruthy());
    fireEvent.change(document.querySelector('#sc-excl')!, { target: { value: 'external,virtual' } });
    await waitFor(() => expect(document.querySelector('#sb-msg')!.textContent).toBe('저장하지 않은 변경 1건 · 시스템'));
    fireEvent.click(document.querySelector('#sb-save')!);
    await waitFor(() => expect(sentOf(f, 'PUT', '/api/v1/system-columns')).toHaveLength(1));
    expect(sentOf(f, 'PUT', '/api/v1/system-columns')[0]!.body).toEqual({ excl: ['external', 'virtual'] });
    await waitFor(() => expect(document.querySelector('#sb-msg')!.textContent).toContain('저장됨'));
  });
});
