// @vitest-environment jsdom
// 업로드 이력(SC-15) — 가짜 서버(계약 조각 dict-batch.openapi.json 응답 모양)로 목록 · 칩 · 검색 · 주소 · 상세 패널 · 이어서 작업 · 내려받기 · 보류 행 다시 검증 · 권한.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { Me } from '@neodb/api-client';
import { renderApp, type Responder } from './render';
import { fakeAuth } from './authServer';
import { TODAY, denyTextOf, meOf } from './fixtures';
import type { DictBatch, DictBatchPage } from '../src/pages/uploads/uploadsRules';
import { canNow } from '../src/session/access';

const ID7 = '5b2f0c1e-8a7d-4c3b-9e21-6d4f8a0b7c19';
/** 계약 예시(dictBatchesList 200) 그대로 + 덮어쓰기 */
const batch = (o: Partial<DictBatch> = {}): DictBatch => ({
  id: ID7,
  no: 'UP-2026-0007',
  kind: 'term',
  mode: 'roundtrip',
  status: 'submitted',
  state: '신청됨',
  by: 'tmod',
  byName: '김모델',
  createdAt: '2026-11-16T00:12:00Z',
  updatedAt: '2026-11-16T00:19:00Z',
  expiresAt: '2026-12-16T00:19:00Z',
  submittedAt: '2026-11-16T00:20:00Z',
  rowsTotal: 128,
  rowsDone: 128,
  progress: 100,
  counts: { new: 112, chg: 4, same: 4, waitSame: 0, waitDiff: 0, conflict: 0, pick: 4, pre: 0, err: 4, missing: 0 },
  holdLeft: 0,
  errorCode: null,
  errorMsg: null,
  rev: 3,
  fixRev: 1,
  lastStep: 6,
  fileName: '요구사항_용어_1차.xlsx',
  fileSha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  fileBytes: 48213,
  fileType: 'xlsx',
  encoding: null,
  baselineId: 'BL-20261116-0905',
  checkVer: 3,
  dictRev: 120,
  parentId: null,
  holdNext: null,
  basketN: null,
  roundTripAt: null,
  docs: [{ id: 'REQ-2026-0016', step: 'da', title: '엑셀 일괄 — 용어 120건 (요구사항_용어_1차.xlsx)', part: 0, n: 120, sub: { new: 112, chg: 4, pick: 4, conflict: 0, unuse: 0, hold: 0, ex: 8 } }],
  ...o,
});
const draft = (o: Partial<DictBatch> = {}) =>
  batch({ id: 'b8-id', no: 'UP-2026-0008', status: 'ready', state: '임시 저장', fileName: '단어_2차.xlsx', kind: 'word', docs: [], submittedAt: null, ...o });
const other = (o: Partial<DictBatch> = {}) => batch({ id: 'b9-id', no: 'UP-2026-0009', by: 'tbiz', byName: '박업무', fileName: '남의파일.xlsx', docs: [], state: '임시 저장', status: 'ready', ...o });

type Reply = { status: number; body?: unknown } | Response;
interface Srv {
  responder: Responder;
  auth: ReturnType<typeof fakeAuth>;
  lists: URLSearchParams[];
  gets: string[];
  files: string[];
  posts: Array<{ url: string; body: unknown; headers: Headers }>;
}
function server(
  me: Me,
  o: {
    list?: (q: URLSearchParams) => Reply;
    get?: (id: string) => Reply;
    file?: (id: string, v: string) => Reply;
    revalidate?: (id: string) => Reply;
  } = {},
): Srv {
  const auth = fakeAuth(me);
  const s: Srv = { responder: () => ({ status: 500 }), auth, lists: [], gets: [], files: [], posts: [] };
  const page = (items: DictBatch[], nextCursor: string | null = null): DictBatchPage => ({ items, nextCursor });
  s.responder = (url, init) => {
    const u = new URL(url, 'http://x');
    const m = /^\/api\/v1\/dict-batches(?:\/([^/]+))?(?:\/(files)\/([^/]+)|\/(revalidate))?$/.exec(u.pathname);
    if (m) {
      if (!m[1]) {
        s.lists.push(u.searchParams);
        return o.list ? o.list(u.searchParams) : { status: 200, body: page([batch(), draft()]) };
      }
      const id = decodeURIComponent(m[1]);
      if (m[2]) {
        s.files.push(`${id}/${m[3]}`);
        return o.file ? o.file(id, m[3]!) : new Response(new Blob(['xlsx']), { status: 200, headers: { 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(`${m[3]}_${id}.xlsx`)}` } });
      }
      if (m[4]) {
        s.posts.push({ url: u.pathname, body: init.body ? JSON.parse(String(init.body)) : undefined, headers: new Headers(init.headers) });
        return o.revalidate ? o.revalidate(id) : { status: 409, body: { code: 'CONFLICT_STATE', message: '…' } };
      }
      s.gets.push(id);
      if (o.get) return o.get(id);
      const all = [batch(), draft(), other()];
      // 계약: 볼 수 없는 묶음(남의 묶음 · excel.viewall 없음)은 있는지 알리지 않고 404(BH-uploads-018)
      const b = all.find((x) => x.id === id && (x.by === me.id || canNow(me, 'excel.viewall', TODAY)));
      return b ? { status: 200, body: { batch: b, headerMap: null, stale: null } } : { status: 404, body: { code: 'NOT_FOUND', message: '요청을 처리하지 않았습니다. 찾는 대상이 없습니다' } };
    }
    return auth.responder(url, init);
  };
  return s;
}

const location = () => screen.getByTestId('location').textContent ?? '';
const rows = () => [...document.querySelectorAll<HTMLTableRowElement>('#ub tr')];
const rowsText = () => rows().map((tr) => tr.textContent ?? '');
const listhead = () => document.querySelector('#ulh')?.textContent ?? '';
const search = () => screen.getByRole('textbox', { name: '파일명, 업로드 번호, 신청번호 찾기' }) as HTMLInputElement;
const chip = (name: string) => within(screen.getByRole('group', { name: '상태' })).getByRole('button', { name });
const panel = () => document.querySelector('#pn-up') as HTMLElement;
/** 패널이 생길 때까지 기다린 뒤 그 안에서 찾는다 */
const inPanel = async (role: string, o: { name: string }) => {
  await waitFor(() => expect(panel()).toBeTruthy());
  return within(panel()).findByRole(role, o);
};
const toastText = () => [...document.querySelectorAll('.toast .tx')].map((t) => t.textContent ?? '').join(' | ');

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('IntersectionObserver', class {
    observe() {}
    disconnect() {}
    unobserve() {}
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('[SC-15] 업로드 이력 — 화면 틀 · 목록', () => {
  it('[SC-15][MS-uploads-1][BH-uploads-002][BH-uploads-009] 제목 · [사전 엑셀 일괄] · 9칸 표 · 행 칸(번호 · 시각 · 파일 · 종류 · 올린 사람 · 기준본 · 행 · 결과 · 연결 신청 · 상태)', async () => {
    const s = server(meOf('tmod'));
    renderApp('/uploads', s.responder);
    expect(await screen.findByRole('heading', { name: '업로드 이력' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: '업로드 이력' }).getAttribute('title')).toBe('사전 엑셀 일괄(왕복 편집) 묶음 · 30일 임시 보관 · 원본 열람은 올린 사람·DA');
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect([...document.querySelectorAll('thead th')].map((t) => t.textContent)).toEqual(['업로드', '파일', '종류', '올린 사람', '기준본', '행', '결과', '연결 신청', '상태']);
    const cells = [...rows()[0]!.querySelectorAll('td')].map((t) => t.textContent);
    const at = new Date('2026-11-16T00:12:00Z');
    const p2 = (n: number) => String(n).padStart(2, '0');
    expect(cells).toEqual([
      `UP-2026-0007${p2(at.getMonth() + 1)}/${p2(at.getDate())} ${p2(at.getHours())}:${p2(at.getMinutes())}`,
      '요구사항_용어_1차.xlsx',
      '용어',
      '김모델',
      'BL-20261116-0905',
      '128',
      '신규 112 · 변경 4 · 후보 4 · 동일 4 · 보류 0 · 오류 4',
      'REQ-2026-0016 DA 승인',
      '신청됨',
    ]);
    expect(within(document.querySelector('.page-header') as HTMLElement).getByRole('link', { name: '사전 엑셀 일괄' }).getAttribute('href')).toBe('/excel-import');
    expect(listhead()).toContain('2건 · 최근 업로드 순');
    // 처음 열 때 자동 선택 없음(L-9)
    expect(panel().className).not.toContain('open');
    expect(location()).toBe('/uploads');
  });

  it('[BH-uploads-001] 머리 [사전 엑셀 일괄] → /excel-import', async () => {
    const s = server(meOf('tmod'));
    renderApp('/uploads', s.responder);
    await screen.findByRole('heading', { name: '업로드 이력' });
    fireEvent.click(within(document.querySelector('.page-header') as HTMLElement).getByRole('link', { name: '사전 엑셀 일괄' }));
    await waitFor(() => expect(location()).toBe('/excel-import'));
  });

  it('[BH-uploads-003] excel.viewall 없는 모델러는 who=me · DA는 who=all로 묻는다', async () => {
    const a = server(meOf('tmod'));
    renderApp('/uploads', a.responder);
    await waitFor(() => expect(a.lists.length).toBeGreaterThan(0));
    expect(Object.fromEntries(a.lists[0]!.entries())).toEqual({ who: 'me', limit: '50' });
    cleanup();
    const b = server(meOf('tda'));
    renderApp('/uploads', b.responder);
    await waitFor(() => expect(b.lists.length).toBeGreaterThan(0));
    expect(Object.fromEntries(b.lists[0]!.entries())).toEqual({ who: 'all', limit: '50' });
  });

  it('[BH-uploads-009] 파일명 · 올린 사람 · 결과 메모는 글자 그대로(HTML로 해석하지 않음) · 실패 묶음은 메모', async () => {
    const s = server(meOf('tmod'), { list: () => ({ status: 200, body: { items: [draft({ fileName: '<img src=x>.xlsx', counts: null, errorMsg: '필수 열 ‘용어명’이 없습니다', status: 'failed' })], nextCursor: null } }) });
    renderApp('/uploads', s.responder);
    await waitFor(() => expect(rowsText()[0]).toContain('<img src=x>.xlsx'));
    expect(document.querySelector('#ub img')).toBeNull();
    expect(rowsText()[0]).toContain('필수 열 ‘용어명’이 없습니다');
  });

  it('[BH-uploads-010] 보류가 남은 묶음 — 상태 옆 ‘보류 n 남음’(툴팁)', async () => {
    const s = server(meOf('tmod'), { list: () => ({ status: 200, body: { items: [batch({ holdLeft: 3 })], nextCursor: null } }) });
    renderApp('/uploads', s.responder);
    await waitFor(() => expect(rowsText()[0]).toContain('보류 3 남음'));
    const b = [...document.querySelectorAll('#ub .badge.b-warning')].find((x) => x.textContent === '보류 3 남음')!;
    expect(b.getAttribute('title')).toBe('앞선 신청이 끝나면 업로드 이력에서 [보류 행 다시 검증]으로 이어서 신청');
  });

  it('[BH-uploads-012] 연결 신청 링크 → /approvals?doc=', async () => {
    const s = server(meOf('tmod'));
    renderApp('/uploads', s.responder);
    await waitFor(() => expect(rows()).toHaveLength(2));
    const a = within(rows()[0]!).getByRole('link', { name: 'REQ-2026-0016' });
    expect(a.getAttribute('href')).toBe('/approvals?doc=REQ-2026-0016');
  });

  it('[BH-uploads-015] 업로드가 하나도 없음 — 안내 + [사전 엑셀 일괄](보조 단추)', async () => {
    const s = server(meOf('tmod'), { list: () => ({ status: 200, body: { items: [], nextCursor: null } }) });
    renderApp('/uploads', s.responder);
    await waitFor(() => expect(rowsText()[0]).toContain('아직 업로드가 없습니다'));
    expect(rowsText()[0]).toContain('사전에서 편집용 엑셀을 내려받아 고친 뒤 올리면 여기에 묶음으로 남습니다.');
    expect(within(document.querySelector('.page-header') as HTMLElement).getByRole('link', { name: '사전 엑셀 일괄' }).className).toBe('btn primary');
    expect(within(rows()[0]!).getByRole('link', { name: '사전 엑셀 일괄' }).className).toBe('btn sm');
  });

  it('[SC-15] 목록을 받지 못하면 빈 목록이 아니라 실패 안내 + [다시 시도] → 다시 받는다', async () => {
    let n = 0;
    const s = server(meOf('tmod'), { list: () => (++n === 1 ? { status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } } : { status: 200, body: { items: [batch()], nextCursor: null } }) });
    renderApp('/uploads', s.responder);
    await waitFor(() => expect(rowsText()[0]).toContain('불러오지 못했습니다'));
    expect(rowsText()[0]).not.toContain('아직 업로드가 없습니다');
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(rowsText()[0]).toContain('UP-2026-0007'));
  });

  it('[SC-15] 목록 403 — 빈 목록이 아니라 권한 안내 화면으로', async () => {
    const s = server(meOf('tmod'), { list: () => ({ status: 403, body: { code: 'FORBIDDEN', message: '…만 …할 수 있습니다' } }) });
    renderApp('/uploads', s.responder);
    await waitFor(() => expect(location()).toMatch(/^\/error\?code=403/));
  });

  it('[SC-15] 이어 받기 — nextCursor가 있으면 끝 감시 행에서 다음 쪽(cursor=)', async () => {
    let cb: IntersectionObserverCallback | null = null;
    vi.stubGlobal('IntersectionObserver', class {
      constructor(c: IntersectionObserverCallback) {
        cb = c;
      }
      observe() {}
      disconnect() {}
      unobserve() {}
    });
    const s = server(meOf('tmod'), { list: (q) => ({ status: 200, body: q.get('cursor') ? { items: [draft()], nextCursor: null } : { items: [batch()], nextCursor: 'c2' } }) });
    renderApp('/uploads', s.responder);
    await waitFor(() => expect(rows().length).toBe(2)); // 행 + 감시 행
    act(() => cb!([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
    await waitFor(() => expect(rowsText().join()).toContain('UP-2026-0008'));
    expect(s.lists[1]!.get('cursor')).toBe('c2');
  });

  it('[SC-15][L-7] 받은 쪽에 검색 · 상태와 맞는 행이 0개여도 다음 쪽이 남아 있으면 감시 행 · 실패 [다시 시도]를 유지 — 맞는 행은 둘째 쪽에만', async () => {
    let cb: IntersectionObserverCallback | null = null;
    vi.stubGlobal('IntersectionObserver', class {
      constructor(c: IntersectionObserverCallback) {
        cb = c;
      }
      observe() {}
      disconnect() {}
      unobserve() {}
    });
    let n = 0;
    const s = server(meOf('tmod'), {
      list: (q) => {
        if (!q.get('cursor')) return { status: 200, body: { items: [draft()], nextCursor: 'c2' } };
        return ++n === 1 ? { status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } } : { status: 200, body: { items: [batch()], nextCursor: null } };
      },
    });
    renderApp('/uploads?q=REQ-2026-0016', s.responder);
    // 첫 쪽(UP-2026-0008)은 검색과 맞지 않는다 — 빈 안내 대신 감시 행만
    await waitFor(() => expect(s.lists).toHaveLength(1));
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(rowsText().join()).not.toContain('필터에 맞는 업로드가 없습니다');
    expect(rows()[0]!.getAttribute('aria-hidden')).toBe('true');
    act(() => cb!([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
    // 둘째 쪽 실패 — [다시 시도]가 남는다
    await waitFor(() => expect(rowsText().join()).toContain('불러오지 못했습니다'));
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(rowsText().join()).toContain('UP-2026-0007'));
    expect(s.lists.map((q) => q.get('cursor'))).toEqual([null, 'c2', 'c2']);
  });
});

describe('[SC-15] 검색 · 상태 칩 · 주소(L-3)', () => {
  it('[BH-uploads-004][BH-uploads-007] 검색(파일명 · 업로드 번호 · 신청번호) — 즉시 걸러지고 주소 q · 건수 ‘전체 중 n’ · 칩 ‘검색: …’', async () => {
    const s = server(meOf('tmod'));
    renderApp('/uploads', s.responder);
    await waitFor(() => expect(rows()).toHaveLength(2));
    fireEvent.change(search(), { target: { value: 'REQ-2026-0016' } });
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(rowsText()[0]).toContain('UP-2026-0007');
    expect(listhead()).toContain('2건 중 1건 · 최근 업로드 순');
    expect(screen.getByRole('button', { name: '검색어 지우기' }).textContent).toBe('검색: REQ-2026-0016');
    await waitFor(() => expect(location()).toBe('/uploads?q=REQ-2026-0016'));
    fireEvent.change(search(), { target: { value: '단어_2' } });
    await waitFor(() => expect(rowsText()[0]).toContain('UP-2026-0008'));
    fireEvent.change(search(), { target: { value: 'up-2026-0007' } });
    await waitFor(() => expect(rowsText()[0]).toContain('UP-2026-0007'));
  });

  it('[BH-uploads-005] 검색창 Esc — 지우고 다시 그림 · ↓ — 첫 행으로 포커스', async () => {
    const s = server(meOf('tmod'));
    renderApp('/uploads', s.responder);
    await waitFor(() => expect(rows()).toHaveLength(2));
    fireEvent.change(search(), { target: { value: '단어' } });
    await waitFor(() => expect(rows()).toHaveLength(1));
    fireEvent.keyDown(search(), { key: 'Escape' });
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(search().value).toBe('');
    fireEvent.keyDown(search(), { key: 'ArrowDown' });
    expect(document.activeElement).toBe(rows()[0]);
  });

  it('[BH-uploads-006][BH-uploads-007][BH-uploads-014][BH-uploads-008] 칩 — 그 상태만 · 주소 f · ‘상태: 반려·회수’ · 비면 안내 + [모두 지우기] → 풀리고 검색창 포커스', async () => {
    const s = server(meOf('tmod'));
    renderApp('/uploads?sel=' + ID7, s.responder);
    await waitFor(() => expect(rows()).toHaveLength(2));
    fireEvent.click(chip('임시 저장'));
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(rowsText()[0]).toContain('UP-2026-0008');
    expect(chip('임시 저장').getAttribute('aria-pressed')).toBe('true');
    // 칩을 누르면 선택이 풀린다
    await waitFor(() => expect(location()).toBe('/uploads?f=%EC%9E%84%EC%8B%9C+%EC%A0%80%EC%9E%A5'));
    expect(screen.getByRole('button', { name: '상태 필터 지우기' }).textContent).toBe('상태: 임시 저장');
    fireEvent.click(chip('반려·회수'));
    await waitFor(() => expect(rowsText()[0]).toContain('필터에 맞는 업로드가 없습니다'));
    expect(screen.getByRole('button', { name: '상태 필터 지우기' }).textContent).toBe('상태: 반려·회수');
    fireEvent.click(within(rows()[0]!).getByRole('button', { name: '모두 지우기' }));
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(document.activeElement).toBe(search());
    expect(chip('전체').getAttribute('aria-pressed')).toBe('true');
  });

  it('[BH-uploads-006] 상태는 연결 신청 단계를 따른 서버 state — 반려·회수 칩은 state 보완만', async () => {
    const s = server(meOf('tmod'), { list: () => ({ status: 200, body: { items: [batch({ state: '보완', docs: [{ ...batch().docs[0]!, step: 'rejected' }] }), batch({ id: 'x', no: 'UP-2026-0010', state: '반영됨' })], nextCursor: null } }) });
    renderApp('/uploads', s.responder);
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(rowsText()[0]).toContain('반려·회수 — 보완 필요');
    expect(rowsText()[0]).toContain('REQ-2026-0016 반려됨');
    fireEvent.click(chip('반려·회수'));
    await waitFor(() => expect(rows()).toHaveLength(1));
    fireEvent.click(chip('반영됨'));
    await waitFor(() => expect(rowsText()[0]).toContain('UP-2026-0010'));
  });

  it('[BH-uploads-008] 칩 × — 그 필터만 풀린다', async () => {
    const s = server(meOf('tmod'));
    renderApp('/uploads?f=%EC%8B%A0%EC%B2%AD%EB%90%A8&q=REQ', s.responder);
    await waitFor(() => expect(rows()).toHaveLength(1));
    fireEvent.click(screen.getByRole('button', { name: '상태 필터 지우기' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: '상태 필터 지우기' })).toBeNull());
    expect(search().value).toBe('REQ');
    expect(document.activeElement).toBe(search());
  });
});

describe('[SC-15] 상세 패널', () => {
  it('[MS-uploads-2][BH-uploads-016][BH-uploads-019][BH-uploads-021][BH-uploads-022][BH-uploads-023] ?b= 별칭으로 열기 — 머리 · 결과 표 · 신청한 내용 · 연결 신청, 주소는 sel로', async () => {
    const s = server(meOf('tmod'));
    renderApp('/uploads?b=' + ID7, s.responder);
    await waitFor(() => expect(panel().textContent).toContain('요구사항_용어_1차.xlsx'));
    expect(panel().className).toContain('open');
    const head = panel().querySelector('.rp-head')!.textContent;
    expect(head).toContain('UP-2026-0007');
    expect(panel().querySelector('.rp-head .badge')!.textContent).toBe('용어');
    expect(panel().querySelector('.rp-sub')!.textContent).toMatch(/^김모델 · \d\d\/\d\d \d\d:\d\d · 기준본 BL-20261116-0905$/);
    const kv = [...panel().querySelectorAll('dl.kv dt')].map((d) => `${d.textContent}=${d.nextElementSibling?.textContent}`);
    expect(kv).toEqual(['신규=112', '변경=4', '동일=4', '동일 내용 대기=0', '다른 내용 대기(보류)=0', '버전 충돌=0', '후보 선택=4', '선행 승인(보류)=0', '오류=4', '파일에서 빠짐=0']);
    expect(panel().textContent).toContain('신청한 내용신규 112 · 변경 4 · 후보 4 · 사용 중지 0 — 보류 0 · 제외 8');
    const link = within(panel()).getByRole('link', { name: 'REQ-2026-0016' });
    expect(link.getAttribute('href')).toBe('/approvals?doc=REQ-2026-0016');
    expect(link.parentElement!.textContent).toBe('REQ-2026-0016DA 승인120건');
    await waitFor(() => expect(location()).toBe(`/uploads?sel=${ID7}`));
    expect(rows()[0]!.className).toContain('sel');
  });

  it('[MS-uploads-2][BH-uploads-016] 업로드 번호 주소(?b=UP-2026-0007 — 목업 · 알림 링크)도 연다 — 받은 쪽에 없으면 이어 받아 찾고 그 id로 상세', async () => {
    const s = server(meOf('tmod'), { list: (q) => ({ status: 200, body: q.get('cursor') ? { items: [batch()], nextCursor: null } : { items: [draft()], nextCursor: 'c2' } }) });
    renderApp('/uploads?b=UP-2026-0007', s.responder);
    await waitFor(() => expect(panel().textContent).toContain('요구사항_용어_1차.xlsx'));
    expect(s.lists.map((q) => q.get('cursor'))).toEqual([null, 'c2']);
    await waitFor(() => expect(s.gets).toEqual([ID7]));
    expect(rows().find((r) => r.dataset.b === ID7)!.className).toContain('sel');
  });

  it('[BH-uploads-017] 없는 업로드 번호 — 끝까지 찾아도 없으면 ‘찾을 수 없습니다’(상세 요청 없음)', async () => {
    const s = server(meOf('tmod'));
    renderApp('/uploads?b=UP-2026-0999', s.responder);
    await waitFor(() => expect(panel().querySelector('.banner.danger')?.textContent).toBe('UP-2026-0999 업로드를 찾을 수 없습니다. 다른 사람이 올린 업로드는 올린 사람과 DA만 볼 수 있습니다.'));
    expect(s.gets).toEqual([]);
  });

  it('[BH-uploads-013][BH-uploads-020] 행 클릭 · Enter → 선택 · 주소 sel / 닫기 → 선택 해제 · 포커스는 그 행', async () => {
    const s = server(meOf('tmod'));
    renderApp('/uploads', s.responder);
    await waitFor(() => expect(rows()).toHaveLength(2));
    fireEvent.click(rows()[1]!);
    await waitFor(() => expect(location()).toBe('/uploads?sel=b8-id'));
    expect(panel().textContent).toContain('단어_2차.xlsx');
    expect(document.activeElement).toBe(rows()[1]);
    fireEvent.keyDown(rows()[0]!, { key: 'Enter' });
    await waitFor(() => expect(location()).toBe(`/uploads?sel=${ID7}`));
    fireEvent.click(screen.getByRole('button', { name: '상세 닫기 — 묶음은 그대로' }));
    await waitFor(() => expect(location()).toBe('/uploads'));
    expect(panel().className).not.toContain('open');
    expect(document.activeElement).toBe(rows()[0]);
  });

  it('[BH-uploads-021][BH-uploads-023] 결과 없는 묶음 — 경고 배너(메모 또는 ‘검증 결과 없음’) · ‘아직 신청하지 않았습니다’', async () => {
    const s = server(meOf('tmod'), {
      list: () => ({ status: 200, body: { items: [draft({ counts: null, errorMsg: null })], nextCursor: null } }),
      get: () => ({ status: 200, body: { batch: draft({ counts: null, errorMsg: null }), headerMap: null, stale: null } }),
    });
    renderApp('/uploads?sel=b8-id', s.responder);
    await waitFor(() => expect(panel().querySelector('.banner.warning')?.textContent).toBe('검증 결과 없음'));
    expect(panel().textContent).toContain('연결 신청아직 신청하지 않았습니다');
    expect(panel().textContent).not.toContain('신청한 내용');
  });

  it('[BH-uploads-017][BH-uploads-018] 없는(또는 볼 수 없는 — 서버는 404로 숨김) 업로드 ID → ‘{ID} 업로드를 찾을 수 없습니다.’', async () => {
    const s = server(meOf('tmod'));
    renderApp('/uploads?sel=nope', s.responder);
    await waitFor(() => expect(panel().querySelector('.banner.danger')?.textContent).toBe('nope 업로드를 찾을 수 없습니다. 다른 사람이 올린 업로드는 올린 사람과 DA만 볼 수 있습니다.'));
    expect(s.gets).toContain('nope');
    expect(panel().className).toContain('open');
  });

  it('[BH-uploads-018] 다른 사람 묶음(excel.viewall — DA)은 목록 · 상세 모두 보인다', async () => {
    const s = server(meOf('tda'), { list: () => ({ status: 200, body: { items: [other()], nextCursor: null } }) });
    renderApp('/uploads?sel=b9-id', s.responder);
    await waitFor(() => expect(panel().textContent).toContain('남의파일.xlsx'));
    expect(rowsText()[0]).toContain('박업무');
    // 남의 묶음 — [이어서 작업]은 올린 사람만
    expect(within(panel()).queryByRole('link', { name: '이어서 작업' })).toBeNull();
  });

  it('[BH-uploads-024][BH-uploads-011] 재검증 필요(서버 stale) 임시 저장 묶음 — 경고 배너 · 상태 옆 ‘재검증 필요’', async () => {
    const s = server(meOf('tmod'), { get: () => ({ status: 200, body: { batch: draft(), headerMap: null, stale: { what: 'policy', msg: '검수 기준이 바뀌었습니다' } } }) });
    renderApp('/uploads?sel=b8-id', s.responder);
    await waitFor(() => expect(panel().textContent).toContain('검증 뒤 검수 기준 또는 사전이 바뀌었습니다 — [이어서 작업]에서 다시 검증해야 신청할 수 있습니다. 화면에서 고친 값은 유지됩니다.'));
    const b = [...document.querySelectorAll('#ub .badge.b-warning')].find((x) => x.textContent === '재검증 필요')!;
    expect(b.getAttribute('title')).toBe('검증 뒤 검수 기준·사전이 바뀜');
  });

  it('[BH-uploads-011] 목록 응답의 stale — 상세를 열지 않아도 재검증 필요한 행마다 배지, 아닌 행 · 신청한 행에는 없음', async () => {
    const stale = { what: 'dict' as const, msg: '사전이 바뀌었습니다' };
    const items = [draft({ id: 'l1', stale }), draft({ id: 'l2', stale }), draft({ id: 'l3', stale: null }), batch({ id: 'l4', stale })];
    const s = server(meOf('tmod'), { list: () => ({ status: 200, body: { items, nextCursor: null } }) });
    renderApp('/uploads', s.responder);
    await waitFor(() => expect(document.querySelectorAll('#ub tr[data-b]')).toHaveLength(4)); // 불러오는 중 자리 줄은 세지 않는다
    expect(rows().map((r) => [...r.querySelectorAll('.badge.b-warning')].some((x) => x.textContent === '재검증 필요'))).toEqual([true, true, false, false]);
    expect(panel()?.textContent ?? '').not.toContain('검증 뒤 검수 기준 또는 사전이 바뀌었습니다');
  });

  it('[BH-uploads-011] 고른 행은 새로 받은 상세의 stale을 따른다 — 목록이 낡았어도', async () => {
    const s = server(meOf('tmod'), {
      list: () => ({ status: 200, body: { items: [draft({ stale: { what: 'dict', msg: 'x' } })], nextCursor: null } }),
      get: () => ({ status: 200, body: { batch: draft(), headerMap: null, stale: null } }),
    });
    renderApp('/uploads?sel=b8-id', s.responder);
    await waitFor(() => expect(panel()?.textContent ?? '').toContain('단어_2차.xlsx'));
    await waitFor(() => expect(document.querySelector('#ub')!.textContent).not.toContain('재검증 필요'));
  });

  it('[BH-uploads-025][BH-uploads-033] 반려·회수 묶음 — 경고 배너 · 올린 사람에게 [이어서 작업] → /excel-import?resume=', async () => {
    const b = batch({ state: '보완', docs: [{ ...batch().docs[0]!, step: 'withdrawn' }] });
    const s = server(meOf('tmod'), { list: () => ({ status: 200, body: { items: [b], nextCursor: null } }), get: () => ({ status: 200, body: { batch: b, headerMap: null, stale: null } }) });
    renderApp('/uploads?sel=' + ID7, s.responder);
    await waitFor(() => expect(panel().textContent).toContain('반려·회수됐습니다. 이어서 보정한 뒤 다시 신청하면 새 신청번호가 만들어지고 이 묶음에 연결됩니다.'));
    const go = within(panel()).getByRole('link', { name: '이어서 작업' });
    expect(go.getAttribute('href')).toBe(`/excel-import?resume=${ID7}`);
    fireEvent.click(go);
    await waitFor(() => expect(location()).toBe(`/excel-import?resume=${ID7}`));
  });

  it('[BH-uploads-033] 신청됨 묶음에는 [이어서 작업]이 없다', async () => {
    const s = server(meOf('tmod'));
    renderApp('/uploads?sel=' + ID7, s.responder);
    await waitFor(() => expect(panel().textContent).toContain('요구사항_용어_1차.xlsx'));
    expect(within(panel()).queryByRole('link', { name: '이어서 작업' })).toBeNull();
  });

  it('[BH-uploads-031][BH-uploads-032] 이어진 · 이어받은 묶음 링크 · 왕복 완료 기록', async () => {
    const b = batch({ state: '반영됨', holdNext: 'b8-id', parentId: 'b9-id', roundTripAt: '2026-11-20T01:00:00Z' });
    const s = server(meOf('tmod'), { list: () => ({ status: 200, body: { items: [b, draft()], nextCursor: null } }), get: () => ({ status: 200, body: { batch: b, headerMap: null, stale: null } }) });
    renderApp('/uploads?sel=' + ID7, s.responder);
    await waitFor(() => expect(panel().textContent).toContain('보류 행은 UP-2026-0008로 이어졌습니다.'));
    expect(within(panel()).getByRole('link', { name: 'UP-2026-0008' }).getAttribute('href')).toBe('/uploads?sel=b8-id');
    expect(within(panel()).getByRole('link', { name: 'b9-id' }).getAttribute('href')).toBe('/uploads?sel=b9-id');
    expect(panel().textContent).toContain('원 묶음 b9-id의 보류 행입니다.');
    expect(panel().textContent).toMatch(/왕복 완료 — 반영본 재업로드 128행 모두 동일 \(\d\d\/\d\d \d\d:\d\d\)/);
  });

  it('[BH-uploads-031] 후속 묶음 · 원 묶음 링크를 누르면 주소 sel이 바뀌고 그 묶음 상세가 열린다', async () => {
    const b = batch({ state: '반영됨', holdNext: 'b8-id' });
    const nb = draft({ parentId: ID7 });
    const s = server(meOf('tmod'), {
      list: () => ({ status: 200, body: { items: [b, nb], nextCursor: null } }),
      get: (id) => ({ status: 200, body: { batch: id === ID7 ? b : nb, headerMap: null, stale: null } }),
    });
    renderApp('/uploads?sel=' + ID7, s.responder);
    fireEvent.click(await inPanel('link', { name: 'UP-2026-0008' }));
    await waitFor(() => expect(location()).toBe('/uploads?sel=b8-id'));
    await waitFor(() => expect(panel().querySelector('.rp-head')?.textContent).toContain('UP-2026-0008'));
    expect(panel().textContent).toContain('단어_2차.xlsx');
    expect(rows().find((r) => r.dataset.b === 'b8-id')!.className).toContain('sel');
    expect(s.gets).toContain('b8-id');
    // 거꾸로 — 원 묶음 링크
    fireEvent.click(within(panel()).getByRole('link', { name: 'UP-2026-0007' }));
    await waitFor(() => expect(location()).toBe(`/uploads?sel=${ID7}`));
    await waitFor(() => expect(panel().textContent).toContain('요구사항_용어_1차.xlsx'));
  });

  it('[BH-uploads-018] excel.viewall 없는 사람이 실제로 있는 남의 묶음 ID로 열면 — 서버 404 → ‘찾을 수 없습니다’(내용 없음)', async () => {
    const s = server(meOf('tmod'), { list: () => ({ status: 200, body: { items: [batch()], nextCursor: null } }) });
    renderApp('/uploads?sel=b9-id', s.responder);
    await waitFor(() => expect(panel().querySelector('.banner.danger')?.textContent).toBe('b9-id 업로드를 찾을 수 없습니다. 다른 사람이 올린 업로드는 올린 사람과 DA만 볼 수 있습니다.'));
    expect(s.gets).toEqual(['b9-id']);
    expect(panel().textContent).not.toContain('남의파일.xlsx');
    expect(panel().textContent).not.toContain('박업무');
  });

  it('[BH-uploads-018] 상세 조회 403 — 빈 패널이 아니라 권한 안내 화면으로', async () => {
    const s = server(meOf('tmod'), { get: () => ({ status: 403, body: { code: 'FORBIDDEN', message: denyTextOf('excel.viewall') } }) });
    renderApp('/uploads?sel=b9-id', s.responder);
    await waitFor(() => expect(location()).toMatch(/^\/error\?code=403/));
  });
});

describe('[SC-15] 보류 행 다시 검증(dictBatchesRevalidate holds)', () => {
  const held = () => batch({ counts: { ...batch().counts!, waitDiff: 2, pre: 1 }, holdLeft: 3 });
  it('[BH-uploads-026][BH-uploads-027] 올린 사람에게 배너 + [보류 행 다시 검증] → 새 묶음 선택 · 토스트 [이어서 작업]', async () => {
    const nb = draft({ id: 'nb-id', no: 'UP-2026-0011', parentId: ID7, status: 'reading', state: '검증 중' });
    const s = server(meOf('tmod'), {
      list: () => ({ status: 200, body: { items: [held()], nextCursor: null } }),
      get: (id) => (id === ID7 ? { status: 200, body: { batch: held(), headerMap: null, stale: null } } : { status: 200, body: { batch: nb, headerMap: null, stale: null } }),
      revalidate: () => ({ status: 202, body: { ...nb, holdResult: { ready: 2, waiting: 1 } } }),
    });
    renderApp('/uploads?sel=' + ID7, s.responder);
    await waitFor(() => expect(panel().textContent).toContain('보류 3행 — 앞선 신청이 끝나면 다시 검증해 새 업로드 묶음으로 이어서 신청합니다.'));
    fireEvent.click(within(panel()).getByRole('button', { name: '보류 행 다시 검증' }));
    await waitFor(() => expect(s.posts).toHaveLength(1));
    expect(s.posts[0]!.body).toEqual({ holds: true });
    expect(s.posts[0]!.headers.get('if-match')).toBe('3');
    expect(s.posts[0]!.headers.get('idempotency-key')).toBeTruthy();
    await waitFor(() => expect(toastText()).toContain('보류 3행 다시 검증 — 신청 가능 2 · 아직 대기 1. 새 묶음 UP-2026-0011에서 이어서 신청하세요'));
    await waitFor(() => expect(location()).toBe('/uploads?sel=nb-id'));
    fireEvent.click(screen.getByRole('button', { name: '이어서 작업' }));
    await waitFor(() => expect(location()).toBe('/excel-import?resume=nb-id'));
  });

  const heldSrv = (revalidate: (id: string) => Reply) =>
    server(meOf('tmod'), { list: () => ({ status: 200, body: { items: [held()], nextCursor: null } }), get: () => ({ status: 200, body: { batch: held(), headerMap: null, stale: null } }), revalidate });

  it('[BH-uploads-028] 보류 행이 모두 아직 대기(409 CONFLICT_STATE · detail holds n · ready 0) — 새 묶음 없이 대기 이유 안내', async () => {
    const s = heldSrv(() => ({ status: 409, body: { code: 'CONFLICT_STATE', message: '…', detail: { holds: 3, ready: 0 } } }));
    renderApp('/uploads?sel=' + ID7, s.responder);
    fireEvent.click(await inPanel('button', { name: '보류 행 다시 검증' }));
    await waitFor(() => expect(toastText()).toContain('보류 3행 모두 아직 앞선 신청이 진행 중입니다 — 끝나면 다시 검증하세요'));
    expect(toastText()).not.toContain('다시 검증할 보류 행이 없습니다');
    expect(s.posts).toHaveLength(1);
    expect(location()).toBe(`/uploads?sel=${ID7}`);
  });

  it('[BH-uploads-029] 다시 검증할 보류 행이 없음(409 CONFLICT_STATE · detail holds 0) — 새 묶음 없이 안내', async () => {
    const s = heldSrv(() => ({ status: 409, body: { code: 'CONFLICT_STATE', message: '…', detail: { holds: 0, ready: 0 } } }));
    renderApp('/uploads?sel=' + ID7, s.responder);
    fireEvent.click(await inPanel('button', { name: '보류 행 다시 검증' }));
    await waitFor(() => expect(toastText()).toContain('이 묶음에는 다시 검증할 보류 행이 없습니다'));
    expect(toastText()).not.toContain('앞선 신청이 진행 중');
    expect(location()).toBe(`/uploads?sel=${ID7}`);
  });

  it('[BH-uploads-029] 서버의 보류 행 없음 응답(409 CONFLICT_STATE · detail { status, reason: noHolds }) — 실패 문구가 아니라 같은 안내', async () => {
    const s = heldSrv(() => ({ status: 409, body: { code: 'CONFLICT_STATE', message: '처리하지 않았습니다', detail: { status: 'submitted', reason: 'noHolds' } } }));
    renderApp('/uploads?sel=' + ID7, s.responder);
    fireEvent.click(await inPanel('button', { name: '보류 행 다시 검증' }));
    await waitFor(() => expect(toastText()).toContain('이 묶음에는 다시 검증할 보류 행이 없습니다'));
    expect(toastText()).not.toContain('다시 검증하지 못했습니다');
    expect(location()).toBe(`/uploads?sel=${ID7}`);
  });

  it('[BH-uploads-030] 다른 탭에서 계정이 바뀐 뒤 — POST 없이 ‘사용자가 바뀌었습니다(지금 {이름})’ + [새로고침]', async () => {
    const s = heldSrv(() => ({ status: 202, body: draft({ id: 'nb-id' }) }));
    renderApp('/uploads?sel=' + ID7, s.responder);
    const btn = await inPanel('button', { name: '보류 행 다시 검증' });
    const them = meOf('tda');
    s.auth.state.me = them;
    fireEvent.click(btn);
    await waitFor(() => expect(toastText()).toContain(`다른 탭에서 사용자가 바뀌었습니다(지금 ${them.name}) — 새로고침한 뒤 다시 처리하세요`));
    expect(screen.getByRole('button', { name: '새로고침' })).toBeTruthy();
    expect(s.posts).toHaveLength(0);
  });

  it('[BH-uploads-026] 남의 묶음(DA가 봄)에는 배너만 · 단추 없음(DOM 0)', async () => {
    const o = other({ counts: { ...batch().counts!, waitDiff: 2 }, state: '신청됨', status: 'submitted' });
    const s = server(meOf('tda'), { list: () => ({ status: 200, body: { items: [o], nextCursor: null } }), get: () => ({ status: 200, body: { batch: o, headerMap: null, stale: null } }) });
    renderApp('/uploads?sel=b9-id', s.responder);
    await waitFor(() => expect(panel().textContent).toContain('보류 2행'));
    expect(within(panel()).queryByRole('button', { name: '보류 행 다시 검증' })).toBeNull();
  });

  it('[BH-uploads-026] 신청 권한(dict.request)이 없는 올린 사람 — 단추 숨김(DOM 0)', async () => {
    const mine = { ...held(), by: 'tview' };
    const s = server(meOf('tview'), { list: () => ({ status: 200, body: { items: [mine], nextCursor: null } }), get: () => ({ status: 200, body: { batch: mine, headerMap: null, stale: null } }) });
    renderApp('/uploads?sel=' + ID7, s.responder);
    await waitFor(() => expect(panel().textContent).toContain('보류 3행'));
    expect(within(panel()).queryByRole('button', { name: '보류 행 다시 검증' })).toBeNull();
  });

  it('[BH-uploads-026] 다시 검증 403 — 권한 안내 토스트(빈 처리 아님)', async () => {
    const s = server(meOf('tmod'), {
      list: () => ({ status: 200, body: { items: [held()], nextCursor: null } }),
      get: () => ({ status: 200, body: { batch: held(), headerMap: null, stale: null } }),
      revalidate: () => ({ status: 403, body: { code: 'FORBIDDEN', message: denyTextOf('dict.request') } }),
    });
    renderApp('/uploads?sel=' + ID7, s.responder);
    fireEvent.click(await inPanel('button', { name: '보류 행 다시 검증' }));
    await waitFor(() => expect([...document.querySelectorAll('.toast .tx')].map((t) => t.textContent)).toContain(denyTextOf('dict.request')));
  });
});

describe('[SC-15] 파일 내려받기(dictBatchesDownload)', () => {
  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
  });

  it('[BH-uploads-034][BH-uploads-035] [원본] · [보정본] → files/original · files/fixed 를 받아 저장', async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const s = server(meOf('tmod'));
    renderApp('/uploads?sel=' + ID7, s.responder);
    fireEvent.click(await inPanel('button', { name: '원본' }));
    await waitFor(() => expect(s.files).toEqual([`${ID7}/original`]));
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    fireEvent.click(within(panel()).getByRole('button', { name: '보정본' }));
    await waitFor(() => expect(s.files).toEqual([`${ID7}/original`, `${ID7}/fixed`]));
    expect(within(panel()).queryByRole('button', { name: '반영본' })).toBeNull();
    click.mockRestore();
  });

  it('[BH-uploads-035] 결과 없는 묶음에는 [보정본]이 없다', async () => {
    const s = server(meOf('tmod'), { get: () => ({ status: 200, body: { batch: draft({ counts: null }), headerMap: null, stale: null } }), list: () => ({ status: 200, body: { items: [draft({ counts: null })], nextCursor: null } }) });
    renderApp('/uploads?sel=b8-id', s.responder);
    await inPanel('button', { name: '원본' });
    expect(within(panel()).queryByRole('button', { name: '보정본' })).toBeNull();
  });

  it('[BH-uploads-036][BH-uploads-037] 반영됨 — [반영본](이어서 작업이 없으면 주 단추) · [반영본 다시 올려 확인] → /excel-import?verify=', async () => {
    const b = batch({ state: '반영됨', docs: [{ ...batch().docs[0]!, step: 'done' }] });
    const s = server(meOf('tmod'), { list: () => ({ status: 200, body: { items: [b], nextCursor: null } }), get: () => ({ status: 200, body: { batch: b, headerMap: null, stale: null } }) });
    renderApp('/uploads?sel=' + ID7, s.responder);
    const ap = await inPanel('button', { name: '반영본' });
    expect(ap.className).toBe('btn sm primary');
    const saved: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      saved.push(this.download);
    });
    fireEvent.click(ap);
    await waitFor(() => expect(s.files).toEqual([`${ID7}/applied`]));
    // 파일 이름 ‘반영본_{ID}.xlsx’(목업 uploads.html 84줄 · 결재 화면 [반영본 내려받기]와 같은 이름) — 서버 이름을 따르지 않는다
    await waitFor(() => expect(saved).toEqual(['반영본_UP-2026-0007.xlsx']));
    const v = within(panel()).getByRole('link', { name: '반영본 다시 올려 확인' });
    expect(v.getAttribute('href')).toBe(`/excel-import?verify=${ID7}`);
  });

  it('[BH-uploads-034] 내려받기 실패 — 서버 문구로 안내(저장하지 않음)', async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const s = server(meOf('tmod'), { file: () => ({ status: 404, body: { code: 'NOT_FOUND', message: '요청을 처리하지 않았습니다. 찾는 대상이 없습니다 — 삭제됐거나 다른 곳으로 옮겨졌을 수 있습니다. 목록을 새로고침하거나 홈에서 다시 시작하세요' } }) });
    renderApp('/uploads?sel=' + ID7, s.responder);
    fireEvent.click(await inPanel('button', { name: '원본' }));
    await waitFor(() => expect(toastText()).toContain('내려받지 못했습니다. 찾는 대상이 없습니다'));
    expect(click).not.toHaveBeenCalled();
    click.mockRestore();
  });
});
