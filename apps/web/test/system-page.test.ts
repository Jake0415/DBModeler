// @vitest-environment jsdom
// 시스템 홈(SC-30) 화면 — 가짜 catalog 서버로 목록 · 만들기 · 영역 정보 수정 · 오류 · 권한(숨김 · 흐리게 + 이유 · 보임)
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderApp } from './render';
import { area, fakeCatalog, sentOf, sys } from './catalogServer';
import { meOf } from './fixtures';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// 영역 창 보관 값(F-1203 — 401 뒤 sessionStorage)이 다음 사례의 시스템 홈에서 되살아나지 않게 사례마다 비운다
afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

const ERP = sys({ code: 'ERP', name: '통합ERP', schema: 'ERP' });
const RQMS = sys({ code: 'RQMS', name: '요구사항관리', schema: 'RQMS' });
const AREAS = [
  area({ id: 'a1', name: '인사관리', description: '인사 · 급여', owner: 'tmod', ownerName: '시험 모델러(외주)', tables: 4, version: { ver: 2, state: 'edit', baseVer: 1, rev: 1, work: null } }),
  area({ id: 'a2', name: '회계', reviewStep: 'da', reviewDocId: 'REQ-2026-0007', submittedAt: '2026-12-05T02:00:00.000Z', version: { ver: 1, state: 'review', baseVer: null, rev: 1, work: null } }),
  area({ id: 'a3', name: '구매', version: { ver: 3, state: 'confirmed', baseVer: 2, rev: 1, work: null } }),
  area({ id: 'r1', systemCode: 'RQMS', name: '요구사항' }),
];
const loc = () => screen.getByTestId('location').textContent;
const rows = () => [...document.querySelectorAll('#areas tr[id^="area-"]')].map((tr) => tr.id);
const open = async (who: string, path = '/system?system=ERP') => {
  const f = fakeCatalog(meOf(who), [ERP, RQMS], AREAS);
  const view = renderApp(path, f.responder);
  await screen.findByRole('heading', { level: 1, name: path.includes('RQMS') ? '요구사항관리' : '통합ERP' });
  await waitFor(() => expect(document.querySelector('#areas tr')).not.toBeNull());
  return { f, view };
};

describe('머리 · 요약 · 표', () => {
  it('[BH-system-001][MS-system-1][SC-30] 시스템 이름 · ‘DBMS 버전 · 스키마’ 배지 · 브라우저 제목', async () => {
    await open('tmod');
    expect(document.querySelector('#sys-badge')!.textContent).toBe('Oracle 19c · ERP');
    await waitFor(() => expect(document.title).toBe('통합ERP · 시스템 홈 · NeoDB'));
  });
  it('[BH-system-009] 요약 — 영역 수 · 테이블 · 컬럼 ‘—’ · 명명 템플릿 · 최종 승인', async () => {
    await open('tmod');
    expect(document.querySelector('#k-areas')!.textContent).toBe('3');
    expect(document.querySelector('#k-tc')!.textContent).toBe('—');
    expect(document.querySelector('#k-naming')!.textContent).toBe('%(EntityStdName)%(ClassSuffix)');
    expect(document.querySelector('#k-final')!.textContent).toBe('사용');
  });
  it('[BH-system-019][BH-system-020][BH-system-076] 행 — 이름 링크 · 설명 · 상태 배지 · 작업 버전 · 준수율 ‘—’ · 담당', async () => {
    await open('tmod');
    expect(rows()).toEqual(['area-a1', 'area-a2', 'area-a3']);
    const r1 = document.querySelector('#area-a1')!;
    expect(within(r1 as HTMLElement).getByRole('link', { name: '인사관리' }).getAttribute('href')).toBe('/model?area=a1');
    expect(r1.textContent).toContain('인사 · 급여');
    expect(r1.textContent).toContain('작업 중');
    expect(r1.textContent).toContain('v2 (v1 확정 기준)');
    expect(r1.children[7]!.textContent).toBe('시험 모델러(외주)');
    expect(r1.children[3]!.textContent).toBe('4');
    expect(r1.children[4]!.textContent).toBe('—');
    expect(r1.children[8]!.textContent).toBe('—');
    expect(r1.getAttribute('data-ws')).toBe('doing');
    const r2 = document.querySelector('#area-a2')!;
    expect(r2.querySelector('.badge')!.textContent).toBe('검토 중(DA 승인)');
    // 배지 아래 문서 번호(검토 중만 · 볼 수 없는 문서면 서버가 칸을 뺀다) → 시작 · 완료일(목업 system.html 146)
    expect([...r2.children[1]!.children].map((x) => x.textContent)).toEqual(['검토 중(DA 승인)', 'REQ-2026-0007', '완료 12-05']);
    expect(document.querySelector('#area-a3')!.children[1]!.textContent, '확정에는 번호 없음').not.toContain('REQ-');
    expect(r2.children[8]!.textContent).toBe('2026-12-05');
    expect(document.querySelector('#area-a2')!.textContent).toContain('(확정본 없음)');
    expect(document.querySelector('#area-a3')!.textContent).toContain('확정 v3');
  });
  it('[BH-system-076] 검토 중 영역 — 배지 아래 결재 문서 번호(system.html 146). 서버가 번호를 주지 않으면(볼 수 없는 사람) 그리지 않음', async () => {
    const review = { ver: 1, state: 'review' as const, baseVer: null, rev: 1, work: null };
    const f = fakeCatalog(meOf('tmod'), [ERP], [area({ id: 'd1', name: '보임', reviewStep: 'da', version: review, reviewDocId: 'REQ-2026-0042' }), area({ id: 'd2', name: '숨김', reviewStep: 'da', version: review })]);
    renderApp('/system?system=ERP', f.responder);
    await waitFor(() => expect(document.querySelector('#area-d2')).not.toBeNull());
    const st = (id: string) => document.querySelector(`#area-${id}`)!.children[1]!;
    expect(st('d1').querySelector('.caption.faint.mono')!.textContent).toBe('REQ-2026-0042');
    expect(st('d1').querySelector('.badge')!.nextElementSibling!.textContent).toBe('REQ-2026-0042');
    expect(st('d2').querySelector('.mono')).toBeNull();
  });
  it('[BH-system-021] 행 빈 곳 클릭 → /model?area=<id>', async () => {
    await open('tmod');
    fireEvent.click(document.querySelector('#area-a2 td:nth-child(3)')!);
    await waitFor(() => expect(loc()).toBe('/model?area=a2'));
  });
  it('[BH-system-022] #area-<id>로 오면 그 행 강조', async () => {
    await open('tmod', '/system?system=ERP#area-a3');
    expect(document.querySelector('#area-a3')!.classList.contains('area-hl')).toBe(true);
    expect(document.querySelector('#area-a1')!.classList.contains('area-hl')).toBe(false);
  });
  it('[BH-system-077] 작성 상태 칩 — 거르고 ‘{n}개’, ?ws= 로 연 채', async () => {
    await open('tmod', '/system?system=ERP&ws=review');
    expect(rows()).toEqual(['area-a2']);
    expect(document.querySelector('#ws-n')!.textContent).toBe('1개');
    fireEvent.click(within(screen.getByRole('group', { name: '작성 상태' })).getByRole('button', { name: '확정' }));
    await waitFor(() => expect(loc()).toBe('/system?system=ERP&ws=confirmed'));
    expect(rows()).toEqual(['area-a3']);
    fireEvent.click(within(screen.getByRole('group', { name: '작성 상태' })).getByRole('button', { name: '전체' }));
    await waitFor(() => expect(rows()).toHaveLength(3));
  });
  it('?system= 없으면 목록의 첫 시스템', async () => {
    await open('tmod', '/system');
    expect(rows()).toEqual(['area-a1', 'area-a2', 'area-a3']);
  });
  // BH-system-053(‘사용 중지 영역이 없으면 보관함 숨김’)은 지금 목업(W-6 · WC-15 — 보관함을 늘 두고 빈 상태)과 충돌해 072로 대체됐다(D-094 3 · F-902) — T-P6-402에서 보관함을 만들었다
  it('[BH-system-072] 보관함은 늘 있음 · 사용 중지 영역은 표에서 빠짐(053은 072로 대체 — D-094 3)', async () => {
    const f = fakeCatalog(meOf('tmod'), [ERP], [...AREAS, area({ id: 'x', name: '옛 영역', off: true })]);
    renderApp('/system?system=ERP', f.responder);
    await waitFor(() => expect(rows()).toHaveLength(3));
    expect(document.querySelector('#arch summary')?.textContent).toMatch(/^보관함 \d* — 사용 중지 · 삭제한 업무 영역$/);
    expect(document.querySelector('#area-x')).toBeNull();
  });
});

describe('링크 · 권한', () => {
  it('[BH-system-002][BH-system-003] [시스템 설정] — Admin은 보임(→ /settings#sys), 그 밖은 숨김', async () => {
    await open('tadm');
    expect(document.querySelector('#sys-set')!.getAttribute('href')).toBe('/settings?sys=ERP#sys');
    cleanup();
    await open('tmod');
    expect(document.querySelector('#sys-set')).toBeNull();
  });
  it('[BH-system-004] [시스템 전체 ERD] → /model?sys=1', async () => {
    await open('tview');
    expect(within(document.querySelector<HTMLElement>('.page-header')!).getByRole('link', { name: '시스템 전체 ERD' }).getAttribute('href')).toBe('/model?sys=1');
  });
  it('[BH-system-005][BH-system-007] 모델러 · DA · Admin은 [+ 업무 영역], 업무 · 기관 · 감리 · 조회만은 숨김', async () => {
    for (const id of ['tmod', 'tda', 'tadm']) {
      await open(id);
      expect(document.querySelector('#add-area')!.getAttribute('aria-disabled')).toBeNull();
      cleanup();
    }
    for (const id of ['tbiz', 'town', 'taud', 'tview']) {
      await open(id);
      expect(document.querySelector('#add-area')).toBeNull();
      cleanup();
    }
  });
  it('[BH-system-006] 담당 밖(DA2 · 통합ERP) — 흐리게 + 이유(툴팁 · aria-describedby), 누르면 같은 문구 토스트 · 창 없음', async () => {
    await open('tda2');
    const b = document.querySelector<HTMLButtonElement>('#add-area')!;
    const why = '내 담당 시스템에 통합ERP가 없어 업무 영역을 만들 수 없습니다';
    expect(b.getAttribute('aria-disabled')).toBe('true');
    expect(b.title).toBe(why);
    expect(document.getElementById(b.getAttribute('aria-describedby')!)!.textContent).toBe(why);
    fireEvent.click(b);
    expect(await screen.findByText(why, { selector: '.toast *' })).toBeTruthy();
    expect(document.querySelector('#mo-area')).toBeNull();
  });
  it('[BH-system-018] #new — 할 수 있으면 창이 열리고 #new는 지워짐, 흐리게면 열지 않음', async () => {
    await open('tmod', '/system?system=ERP#new');
    expect(await screen.findByRole('dialog', { name: '새 업무 영역' })).toBeTruthy();
    expect(loc()).toBe('/system?system=ERP');
    cleanup();
    await open('tda2', '/system?system=ERP#new');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('[BH-system-023][BH-system-024] ⋯ — 모델러 · Admin만, 담당 밖 모델러는 흐리게 + 이유 토스트 후 ⋯로 포커스', async () => {
    await open('tda');
    expect(document.querySelector('#area-a1 [data-menu-btn]')).toBeNull();
    cleanup();
    await open('tmodin', '/system?system=RQMS');
    await waitFor(() => expect(rows()).toEqual(['area-r1']));
    const btn = document.querySelector<HTMLButtonElement>('#area-r1 [data-menu-btn]')!;
    fireEvent.click(btn);
    const item = await screen.findByRole('menuitem', { name: /영역 정보 수정/ });
    expect(item.getAttribute('aria-disabled')).toBe('true');
    expect(document.getElementById(item.getAttribute('aria-describedby')!)!.textContent).toBe('이 영역을 바꿀 권한이 없습니다(담당 모델러 · Admin)');
    fireEvent.click(item);
    expect(await screen.findByText('이 영역을 바꿀 권한이 없습니다(담당 모델러 · Admin)', { selector: '.toast *' })).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(btn));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('[T-P2-407f D1][R-11] 조회 범위 밖 시스템 주소(403 FORBIDDEN_SCOPE) → 403 화면(need · what — app.js 990, 이름은 존재 숨김으로 ‘이 시스템’) · 없는 시스템(404) → 404 화면', async () => {
    const f = fakeCatalog(meOf('tmod'), [ERP]);
    f.queue.system = [{ status: 403, body: { code: 'FORBIDDEN_SCOPE', message: '열지 않았습니다. 조회 범위 밖입니다. 담당자에게 요청하세요' } }];
    renderApp('/system?system=RQMS', f.responder);
    await waitFor(() => expect(loc()).toMatch(/^\/error\?code=403/));
    const q = new URLSearchParams(loc()!.split('?')[1]);
    expect(q.get('need')).toBe('이 시스템 조회 범위 — 외주 · 감리는 담당 시스템만');
    expect(q.get('what')).toBe('이 시스템');
    cleanup();
    renderApp('/system?system=NONE', fakeCatalog(meOf('tmod'), [ERP]).responder);
    await waitFor(() => expect(loc()).toBe('/error?code=404'));
  });
  it('목록 실패(네트워크) → 실패 문구 + [다시 시도]', async () => {
    const f = fakeCatalog(meOf('tmod'), [ERP], AREAS);
    f.queue.areas = ['network'];
    renderApp('/system?system=ERP', f.responder);
    const retry = await screen.findByRole('button', { name: '다시 시도' });
    fireEvent.click(retry);
    await waitFor(() => expect(rows()).toHaveLength(3));
  });
});

describe('새 업무 영역 창', () => {
  const openNew = async (who = 'tmod') => {
    const r = await open(who);
    fireEvent.click(document.querySelector('#add-area')!);
    await screen.findByRole('dialog', { name: '새 업무 영역' });
    return r;
  };
  const name = () => document.querySelector<HTMLInputElement>('#ma-name')!;
  it('[BH-system-005][BH-system-010] 이름 칸 포커스 · 공백만이면 [만들기] 비활성', async () => {
    await openNew();
    await waitFor(() => expect(document.activeElement).toBe(name()));
    const go = screen.getByRole('button', { name: '만들기' }) as HTMLButtonElement;
    expect(go.disabled).toBe(true);
    fireEvent.change(name(), { target: { value: '   ' } });
    expect(go.disabled).toBe(true);
    fireEvent.change(name(), { target: { value: '산출물' } });
    expect(go.disabled).toBe(false);
  });
  it('[BH-system-011][SC-30] 만들기 → /model?area=<새 id> + 알림, 요청에 Idempotency-Key', async () => {
    const { f } = await openNew('tda');
    fireEvent.change(name(), { target: { value: ' 산출물 관리 ' } });
    fireEvent.click(screen.getByRole('button', { name: '만들기' }));
    await waitFor(() => expect(loc()).toBe('/model?area=a5'));
    expect(await screen.findByText('업무 영역 ‘산출물 관리’을(를) 만들었습니다 — v1 작업 버전')).toBeTruthy();
    const s = sentOf(f, 'POST', '/api/v1/systems/ERP/areas')[0]!;
    expect(s.body).toEqual({ name: '산출물 관리' });
    expect(s.headers.get('idempotency-key')).toBeTruthy();
  });
  it('[F-318][BH-system-011] 네트워크 실패 · 5xx 뒤 같은 이름 재시도는 같은 Idempotency-Key, 409 확정 뒤에는 새 키', async () => {
    const { f } = await openNew('tda');
    f.queue.createArea = ['network', { status: 503, body: { code: 'SERVER_INTERNAL', message: 'x. y. z' } }, { status: 409, body: { code: 'CONFLICT_DUPLICATE', message: 'x. y. z', field: 'name' } }];
    fireEvent.change(name(), { target: { value: '산출물' } });
    const click = async (n: number, last = false) => {
      fireEvent.click(document.querySelector('#ma-go')!);
      await waitFor(() => expect(sentOf(f, 'POST', '/api/v1/systems/ERP/areas').length).toBe(n));
      if (last) return;
      await new Promise((r) => setTimeout(r, 30));
      await waitFor(() => expect(document.querySelector<HTMLButtonElement>('#ma-go')?.disabled).toBe(false));
    };
    await click(1);
    await click(2);
    await click(3);
    await click(4, true);
    const keys = sentOf(f, 'POST', '/api/v1/systems/ERP/areas').map((s) => s.headers.get('idempotency-key'));
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).toBe(keys[0]);
    expect(keys[3]).not.toBe(keys[0]);
  });
  it('[BH-system-013] 실행 시점 403 → 만들지 않고 ‘이 시스템에 업무 영역을 만들 권한이 없습니다’', async () => {
    const { f } = await openNew();
    f.queue.createArea = [{ status: 403, body: { code: 'FORBIDDEN_SCOPE', message: 'x. y. z' } }];
    fireEvent.change(name(), { target: { value: '산출물' } });
    fireEvent.click(screen.getByRole('button', { name: '만들기' }));
    expect(await screen.findByText('이 시스템에 업무 영역을 만들 권한이 없습니다', { selector: '.toast *' })).toBeTruthy();
    expect(loc()).toBe('/system?system=ERP');
  });
  it('[BH-system-012] 다른 탭에서 권한이 바뀜(403 FORBIDDEN_STALE_PERMISSION) → 권한 바뀜 안내', async () => {
    const { f } = await openNew();
    f.queue.createArea = [{ status: 403, body: { code: 'FORBIDDEN_STALE_PERMISSION', message: 'x. y. z' } }];
    fireEvent.change(name(), { target: { value: '산출물' } });
    fireEvent.click(screen.getByRole('button', { name: '만들기' }));
    expect(await screen.findByText('권한이 바뀌었습니다 — 새로고침한 뒤 다시 하세요', { selector: '.toast *' })).toBeTruthy();
  });
  it('409 이름 중복 → 이름 칸 아래 오류 · 포커스', async () => {
    const { f } = await openNew();
    f.queue.createArea = [{ status: 409, body: { code: 'CONFLICT_DUPLICATE', message: 'x. y. z', field: 'name' } }];
    fireEvent.change(name(), { target: { value: '인사관리' } });
    fireEvent.click(screen.getByRole('button', { name: '만들기' }));
    await waitFor(() => expect(document.querySelector('#ma-name-e')!.textContent).toBe('이 시스템에 같은 이름의 업무 영역이 있습니다(보관함 포함)'));
    expect(name().getAttribute('aria-invalid')).toBe('true');
  });
  it('401 → 로그인으로', async () => {
    const { f } = await openNew();
    f.queue.createArea = [{ status: 401, body: { code: 'SESSION_EXPIRED', message: 'x' } }];
    fireEvent.change(name(), { target: { value: '산출물' } });
    fireEvent.click(screen.getByRole('button', { name: '만들기' }));
    await waitFor(() => expect(loc()).toMatch(/^\/login\?.*expired=1/));
    // 세션 만료(401)라 입력을 보관한다(F-1203 · D-200)
    expect(Object.keys(sessionStorage).filter((k) => k.startsWith('neodb.areaDraft:'))).toEqual(['neodb.areaDraft:tmod:ERP:new']);
  });
  it('[BH-system-015][BH-system-016] 엑셀로 만들기 → /import-excel?name= · DDL로 만들기 → /import', async () => {
    await openNew();
    expect(screen.getByRole('link', { name: '엑셀로 만들기' }).getAttribute('href')).toBe('/import-excel');
    fireEvent.change(name(), { target: { value: '산출물' } });
    expect(screen.getByRole('link', { name: '엑셀로 만들기' }).getAttribute('href')).toBe('/import-excel?name=%EC%82%B0%EC%B6%9C%EB%AC%BC');
    expect(screen.getByRole('link', { name: 'DDL로 만들기' }).getAttribute('href')).toBe('/import');
  });
  it('[BH-system-017] Esc · [취소] → 창이 닫히고 [+ 업무 영역]으로 포커스', async () => {
    await openNew();
    fireEvent.keyDown(name(), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(document.querySelector('#add-area')));
    fireEvent.click(document.querySelector('#add-area')!);
    fireEvent.click(await screen.findByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});

describe('영역 정보 수정 창', () => {
  const openEdit = async (who = 'tmod', id = 'a1') => {
    const r = await open(who);
    fireEvent.click(document.querySelector(`#area-${id} [data-menu-btn]`)!);
    fireEvent.click(await screen.findByRole('menuitem', { name: /영역 정보 수정/ }));
    await screen.findByRole('dialog', { name: '영역 정보 수정' });
    return r;
  };
  const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
  it('[BH-system-027] 지금 값으로 채움 · 이름 칸 포커스 · 담당 후보(정하지 않음 + 지금 담당 + 나)', async () => {
    await openEdit();
    expect($<HTMLInputElement>('#ae-name').value).toBe('인사관리');
    expect($<HTMLTextAreaElement>('#ae-desc').value).toBe('인사 · 급여');
    expect($<HTMLSelectElement>('#ae-owner').value).toBe('tmod');
    expect([...$<HTMLSelectElement>('#ae-owner').options].map((o) => o.textContent)).toEqual(['(정하지 않음)', '시험 모델러(외주) (나)']);
    expect(document.activeElement).toBe($('#ae-name'));
  });
  it('[BH-system-028] 이름 비우고 저장 → ‘이름을 입력하세요’ · 오류 표시 · 포커스, 요청 없음', async () => {
    const { f } = await openEdit();
    fireEvent.change($('#ae-name'), { target: { value: '  ' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect($('#ae-name-e').textContent).toBe('이름을 입력하세요');
    expect($('#ae-name').getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe($('#ae-name'));
    expect(sentOf(f, 'PATCH', '/api/v1/areas/a1')).toHaveLength(0);
  });
  it('[BH-system-030] 바뀐 것 없이 저장 → 닫히고 ‘바뀐 내용이 없습니다’', async () => {
    const { f } = await openEdit();
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByText('바뀐 내용이 없습니다', { selector: '.toast *' })).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(sentOf(f, 'PATCH', '/api/v1/areas/a1')).toHaveLength(0);
  });
  it('[BH-system-031] 바꾼 뒤 저장 → 바뀐 칸만 · If-Match rev, ‘업무 영역 정보를 바꿨습니다 · n건 · 감사 로그에 기록’, 표에 새 이름', async () => {
    const { f } = await openEdit();
    fireEvent.change($('#ae-name'), { target: { value: '인사 관리' } });
    fireEvent.change($('#ae-owner'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByText('업무 영역 정보를 바꿨습니다 · 2건 · 감사 로그에 기록', { selector: '.toast *' })).toBeTruthy();
    const s = sentOf(f, 'PATCH', '/api/v1/areas/a1')[0]!;
    expect(s.body).toEqual({ name: '인사 관리', owner: null });
    expect(s.headers.get('if-match')).toBe('1');
    await waitFor(() => expect($('#area-a1').textContent).toContain('인사 관리'));
    expect($('#area-a1').textContent).toContain('담당 없음');
  });
  it('[BH-system-029] 같은 이름 409 → ‘이 시스템에 같은 이름의 업무 영역이 있습니다(보관함 포함)’', async () => {
    const { f } = await openEdit();
    f.queue.updateArea = [{ status: 409, body: { code: 'CONFLICT_DUPLICATE', message: 'x. y. z', field: 'name' } }];
    fireEvent.change($('#ae-name'), { target: { value: '회계' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect($('#ae-name-e').textContent).toBe('이 시스템에 같은 이름의 업무 영역이 있습니다(보관함 포함)'));
  });
  it('[BH-system-032] 실행 시점 403 → 저장하지 않고 이유 토스트', async () => {
    const { f } = await openEdit();
    f.queue.updateArea = [{ status: 403, body: { code: 'FORBIDDEN_SCOPE', message: 'x. y. z' } }];
    fireEvent.change($('#ae-desc'), { target: { value: '새 설명' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByText('이 영역을 바꿀 권한이 없습니다(담당 모델러 · Admin)', { selector: '.toast *' })).toBeTruthy();
  });
  it('[BH-system-026] 다른 탭에서 권한 바뀜 → ‘권한이 바뀌었습니다 — 새로고침한 뒤 다시 하세요’', async () => {
    const { f } = await openEdit();
    f.queue.updateArea = [{ status: 403, body: { code: 'FORBIDDEN_STALE_PERMISSION', message: 'x. y. z' } }];
    fireEvent.change($('#ae-desc'), { target: { value: '새 설명' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByText('권한이 바뀌었습니다 — 새로고침한 뒤 다시 하세요', { selector: '.toast *' })).toBeTruthy();
  });
  it('409 rev 경합(다른 사람이 먼저 바꿈) → 다시 불러오라는 안내', async () => {
    const { f } = await openEdit();
    f.areas[0]!.rev = 9;
    fireEvent.change($('#ae-desc'), { target: { value: '새 설명' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByText(/그사이 다른 사람이 먼저 바꿨습니다/, { selector: '.toast *' })).toBeTruthy();
  });
  it('[BH-system-051] Esc → 닫히고 ⋯로 포커스', async () => {
    await openEdit();
    fireEvent.keyDown($('#ae-name'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe($('#area-a1 [data-menu-btn]')));
  });
  it('[BH-system-052] ?area=<id>&act=edit → 그 영역 창이 바로 열림(주소의 area · act는 지움), 흐리면 이유 토스트만', async () => {
    await open('tmod', '/system?system=ERP&area=a2&act=edit');
    expect(await screen.findByRole('dialog', { name: '영역 정보 수정' })).toBeTruthy();
    expect($<HTMLInputElement>('#ae-name').value).toBe('회계');
    await waitFor(() => expect(loc()).toBe('/system?system=ERP'));
    cleanup();
    await open('tmodin', '/system?system=RQMS&area=r1&act=edit');
    expect(await screen.findByText('이 영역을 바꿀 권한이 없습니다(담당 모델러 · Admin)', { selector: '.toast *' })).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('담당 없는 행 — 바꿀 수 있는 사람에게 [지정]', async () => {
    await open('tmod');
    fireEvent.click(screen.getByRole('button', { name: '회계 담당 지정' }));
    expect(await screen.findByRole('dialog', { name: '영역 정보 수정' })).toBeTruthy();
  });
});

describe('수정 1 — 리뷰 지적(TP2405-01 · 02 · 05)', () => {
  const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
  it('[TP2405-01] 이름만 고치는 동안 남이 설명 · 담당을 바꿈 → 409 → 최신 값 다시 읽기 → 다시 저장은 이름만 · 최신 rev(남의 변경 보존)', async () => {
    const { f } = await open('tmod');
    fireEvent.click(document.querySelector('#area-a1 [data-menu-btn]')!);
    fireEvent.click(await screen.findByRole('menuitem', { name: /영역 정보 수정/ }));
    await screen.findByRole('dialog', { name: '영역 정보 수정' });
    fireEvent.change($('#ae-name'), { target: { value: '인사' } });
    // 다른 사용자가 설명 · 담당을 바꿈(rev 1 → 2)
    Object.assign(f.areas[0]!, { description: '남이 쓴 설명', owner: null, rev: 2 });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByText(/그사이 다른 사람이 먼저 바꿨습니다/, { selector: '.toast *' })).toBeTruthy();
    await waitFor(() => expect($<HTMLTextAreaElement>('#ae-desc').value).toBe('남이 쓴 설명'));
    expect($<HTMLSelectElement>('#ae-owner').value).toBe('');
    expect($<HTMLInputElement>('#ae-name').value).toBe('인사');
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(sentOf(f, 'PATCH', '/api/v1/areas/a1')).toHaveLength(2));
    const s = sentOf(f, 'PATCH', '/api/v1/areas/a1')[1]!;
    expect(s.body).toEqual({ name: '인사' });
    expect(s.headers.get('if-match')).toBe('2');
    expect(f.areas[0]).toMatchObject({ name: '인사', description: '남이 쓴 설명', owner: null, rev: 3 });
  });
  it('[TP2405-02][BH-system-052] system 없이 다른 시스템 영역의 ?area=<id>&act=edit → 소속 시스템으로 바꿔 창을 엶 · 못 찾으면 area · act만 지우고 첫 시스템', async () => {
    const f = fakeCatalog(meOf('tadm'), [ERP, RQMS], AREAS);
    renderApp('/system?area=r1&act=edit', f.responder);
    expect(await screen.findByRole('dialog', { name: '영역 정보 수정' })).toBeTruthy();
    expect($<HTMLInputElement>('#ae-name').value).toBe('요구사항');
    expect(screen.getByRole('heading', { level: 1, name: '요구사항관리' })).toBeTruthy();
    await waitFor(() => expect(loc()).toBe('/system?system=RQMS'));
    expect(sentOf(f, 'GET', '/api/v1/areas/r1')).toHaveLength(1);
    cleanup();
    const g = fakeCatalog(meOf('tadm'), [ERP, RQMS], AREAS);
    renderApp('/system?area=zz&act=edit', g.responder);
    await screen.findByRole('heading', { level: 1, name: '통합ERP' });
    await waitFor(() => expect(loc()).toBe('/system'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('[TP2405-05][BH-system-022] #area-<id> 강조는 시스템 표 전용 클래스 — 홈 레이아웃 .hl(display:grid)이 행에 걸리지 않음', async () => {
    const css = readFileSync(resolve(process.cwd(), 'apps/web/src/styles/pages.css'), 'utf8');
    const st = document.createElement('style');
    st.textContent = css;
    document.head.appendChild(st);
    try {
      await open('tmod', '/system?system=ERP#area-a3');
      const row = $('#area-a3');
      expect(row.classList.contains('area-hl')).toBe(true);
      expect(row.classList.contains('hl')).toBe(false);
      expect($('#area-a1').classList.contains('area-hl')).toBe(false);
      expect(getComputedStyle(row).display).not.toBe('grid');
      expect(css).toMatch(/\.tbl tr\.area-hl > td \{ background:var\(--ds-blue-100\); \}/);
      expect(css).toMatch(/\.tbl tr\.area-hl > td:first-child \{ box-shadow:inset 3px 0 0 var\(--info\); \}/);
      // 다른 .hl 규칙(홈 레이아웃)과 이름이 겹치지 않음
      expect(css.match(/tr\.area-hl\b/g)!.length).toBe(2);
      expect(css).not.toMatch(/tr\.hl\b/);
    } finally {
      st.remove();
    }
  });
});

describe('모델 트리 머리 · 시스템 바꾸기(D-054)', () => {
  const sw = () => screen.getByRole('button', { name: '시스템 바꾸기' });
  const items = () => [...document.querySelectorAll<HTMLAnchorElement>('.tsys .menu.open a.mi')];
  it('[BH-_shell-080][D-054] [시스템 바꾸기] → 받은 시스템 목록(model.view 범위 — API가 거른 그대로)이 열리고, 고르면 /system?system=<코드>', async () => {
    await open('tmod');
    fireEvent.click(sw());
    await waitFor(() => expect(items().map((a) => a.querySelector('span')!.textContent)).toEqual(['통합ERP', '요구사항관리']));
    const cur = items().find((a) => a.getAttribute('aria-current') === 'true');
    expect(cur?.textContent).toContain('통합ERP');
    expect(items()[1]!.getAttribute('href')).toBe('/system?system=RQMS');
    expect(sw().getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(items()[1]!);
    await waitFor(() => expect(loc()).toBe('/system?system=RQMS'));
  });
  it('[BH-_shell-080][D-054][R-11] 외주(목록이 담당 시스템만) → 메뉴에 그 시스템만 — 범위 밖 이름 없음', async () => {
    const f = fakeCatalog(meOf('tmod'), [ERP], AREAS);
    renderApp('/system?system=ERP', f.responder);
    await screen.findByRole('heading', { level: 1, name: '통합ERP' });
    fireEvent.click(sw());
    await waitFor(() => expect(items().map((a) => a.querySelector('span')!.textContent)).toEqual(['통합ERP']));
    expect(document.querySelector('.tsys .menu')!.textContent).not.toContain('요구사항관리');
  });
});

describe('시스템 바꾸기 — 재리뷰 1(R1-01 ~ 03)', () => {
  const sw = () => screen.getByRole('button', { name: '시스템 바꾸기' });
  const items = () => [...document.querySelectorAll<HTMLAnchorElement>('.tsys .menu.open a.mi')];
  const names = () => items().map((a) => a.querySelector('span')!.textContent);
  /** 시스템 목록 답을 잡아 두는 응답기 — hold.on이면 release()까지 기다린다 */
  const holding = (f: ReturnType<typeof fakeCatalog>) => {
    const hold = { on: false, release: () => {} };
    let gate = Promise.resolve();
    const arm = () => {
      gate = new Promise<void>((r) => (hold.release = r));
      hold.on = true;
    };
    const responder: typeof f.responder = (url, init) => {
      const p = new URL(url, 'http://x').pathname;
      return p === '/api/v1/systems' && hold.on ? gate.then(() => f.responder(url, init)) : f.responder(url, init);
    };
    return { hold, arm, responder };
  };
  it('[TP2407f-R1-01][D-054] 다른 계정으로 바뀌면 앞 계정의 시스템 목록 캐시를 보이지 않음 — 새 목록이 올 때까지 이름 없음', async () => {
    const f = fakeCatalog(meOf('tmod'), [ERP, RQMS], AREAS);
    const h = holding(f);
    renderApp('/system?system=ERP', h.responder);
    await screen.findByRole('heading', { level: 1, name: '통합ERP' });
    fireEvent.click(sw());
    await waitFor(() => expect(names()).toEqual(['통합ERP', '요구사항관리']));
    fireEvent.click(sw());
    f.me = meOf('taud');
    f.systems = [ERP];
    h.arm();
    fireEvent.click(document.querySelector<HTMLAnchorElement>('a[href="/"]')!);
    await waitFor(() => expect(loc()).toBe('/'));
    await waitFor(() => expect(f.sent.filter((s) => s.url.endsWith('/auth/me')).length).toBeGreaterThanOrEqual(2));
    await new Promise((r) => setTimeout(r, 50));
    fireEvent.click(sw());
    expect(document.querySelector('.tsys .menu')!.textContent).not.toContain('요구사항관리');
    h.hold.release();
    await waitFor(() => expect(names()).toEqual(['통합ERP']));
  });
  it('[TP2407f-R1-02][D-054] 캐시가 빈 채 ↓로 열면 목록이 온 뒤 첫 항목에 초점 · ↓ ↑ Home End로 이동 · 팝업 역할 menu', async () => {
    const f = fakeCatalog(meOf('tmod'), [ERP, RQMS, sys({ code: 'SCM', name: '공급망' })], AREAS);
    const h = holding(f);
    h.arm();
    renderApp('/system?system=ERP', h.responder);
    await screen.findByRole('heading', { level: 1, name: '통합ERP' });
    const b = sw();
    b.focus();
    fireEvent.keyDown(b, { key: 'ArrowDown' });
    await waitFor(() => expect(b.getAttribute('aria-expanded')).toBe('true'));
    expect(items()).toHaveLength(0);
    h.hold.on = false;
    h.hold.release();
    await waitFor(() => expect(document.activeElement).toBe(items()[0]));
    const menu = document.getElementById(b.getAttribute('aria-controls')!)!;
    expect(menu.getAttribute('role')).toBe('menu');
    expect(b.getAttribute('aria-haspopup')).toMatch(/^(true|menu)$/);
    expect(items().every((a) => a.getAttribute('role') === 'menuitem')).toBe(true);
    const key = (k: string) => fireEvent.keyDown(document.activeElement!, { key: k });
    key('ArrowDown');
    expect(document.activeElement).toBe(items()[1]);
    key('End');
    expect(document.activeElement).toBe(items()[2]);
    key('Home');
    expect(document.activeElement).toBe(items()[0]);
    key('ArrowUp');
    expect(document.activeElement).toBe(items()[2]);
  });
  it('[TP2407f-R1-03][D-054] 주소에 시스템이 없는 기본 시스템 홈 — 화면이 연 시스템(목록 첫 시스템)이 지금 시스템', async () => {
    await open('tmod', '/system');
    fireEvent.click(sw());
    await waitFor(() => expect(names()).toEqual(['통합ERP', '요구사항관리']));
    const cur = items().filter((a) => a.getAttribute('aria-current') === 'true');
    expect(cur.map((a) => a.querySelector('span')!.textContent)).toEqual(['통합ERP']);
    expect(cur[0]!.className).toContain('on');
  });
});

describe('시스템 바꾸기 — 수정 3(R1-01 방식 바꿈: 메뉴는 열 때마다 지금 세션으로 새로 받고 공유 캐시를 그리지 않음)', () => {
  const sw = () => screen.getByRole('button', { name: '시스템 바꾸기' });
  const items = () => [...document.querySelectorAll<HTMLAnchorElement>('.tsys .menu.open a.mi')];
  const names = () => items().map((a) => a.querySelector('span')!.textContent);
  const menuText = () => document.querySelector('.tsys .menu')?.textContent ?? '';

  /** 지켜보는 동안 모델 트리 머리(.tsys)에 그 이름이 한 번이라도 그려졌는지 — DOM이 바뀔 때마다 본다 */
  const watch = (name: string) => {
    const seen = { hit: menuText().includes(name) };
    const mo = new MutationObserver(() => {
      if ((document.querySelector('.tsys')?.textContent ?? '').includes(name)) seen.hit = true;
    });
    mo.observe(document.body, { subtree: true, childList: true, characterData: true });
    return { seen, stop: () => mo.disconnect() };
  };
  /** 길(pathname)마다 답을 잡아 두는 응답기 — arm(길)이면 release(길)까지 기다린다 */
  const holding = (f: ReturnType<typeof fakeCatalog>) => {
    const hits: string[] = [];
    const gates = new Map<string, { p: Promise<void>; release: () => void }>();
    const arm = (path: string) => {
      let release = () => {};
      const p = new Promise<void>((r) => (release = r));
      gates.set(path, { p, release });
    };
    const release = (path: string) => {
      const g = gates.get(path);
      gates.delete(path);
      g?.release();
    };
    const responder: typeof f.responder = (url, init) => {
      const path = new URL(url, 'http://x').pathname;
      hits.push(path);
      const g = gates.get(path);
      return g ? g.p.then(() => f.responder(url, init)) : f.responder(url, init);
    };
    return { arm, release, responder, sent: (path: string) => hits.filter((p) => p === path).length };
  };
  const firstOpen = async () => {
    const f = fakeCatalog(meOf('tmod'), [ERP, RQMS], AREAS);
    const h = holding(f);
    renderApp('/system?system=ERP', h.responder);
    await screen.findByRole('heading', { level: 1, name: '통합ERP' });
    fireEvent.click(sw());
    await waitFor(() => expect(names()).toEqual(['통합ERP', '요구사항관리']));
    fireEvent.click(sw()); // 닫음 — 앞 목록이 어딘가에 남아 있는 상태
    await waitFor(() => expect(sw().getAttribute('aria-expanded')).toBe('false'));
    return { f, h };
  };
  it('[TP2407f-R1-01][D-054] 이전 목록이 남은 채 같은 탭의 계정이 바뀜(나 다시 묻기 없음) — 다시 열면 새로 받고, 앞 계정 이름은 한 번도 그리지 않음', async () => {
    const { f, h } = await firstOpen();
    f.me = meOf('taud');
    f.systems = [ERP];
    h.arm('/api/v1/systems');
    const before = h.sent('/api/v1/systems');
    const w = watch('요구사항관리');
    fireEvent.click(sw());
    expect(menuText()).toContain('불러오는 중');
    await waitFor(() => expect(h.sent('/api/v1/systems')).toBe(before + 1));
    h.release('/api/v1/systems');
    await waitFor(() => expect(names()).toEqual(['통합ERP']));
    w.stop();
    expect(w.seen.hit).toBe(false);
  });
  it('[TP2407f-R1-01][D-054][R-11] 같은 계정의 조회 범위(viewScope)만 좁아짐 — 나 응답은 그대로여도 다시 열면 새 범위 목록만, 앞 범위 이름은 한 번도 그리지 않음', async () => {
    const { f, h } = await firstOpen();
    f.systems = [ERP]; // 기관 전체 → 담당 시스템(/auth/me에는 없는 값)
    h.arm('/api/v1/systems');
    const w = watch('요구사항관리');
    fireEvent.click(sw());
    expect(menuText()).toContain('불러오는 중');
    h.release('/api/v1/systems');
    await waitFor(() => expect(names()).toEqual(['통합ERP']));
    w.stop();
    expect(w.seen.hit).toBe(false);
  });
  it('[TP2407f-R1-01][D-054] 세션 확인 중 메뉴를 열면 ‘불러오는 중’만 — 목록 요청은 확인이 끝난 뒤 새 세션으로, 앞 계정 이름은 한 번도 그리지 않음', async () => {
    const { f, h } = await firstOpen();
    f.me = meOf('taud');
    f.systems = [ERP];
    h.arm('/api/v1/auth/me');
    const meSent = () => h.sent('/api/v1/auth/me');
    const me0 = meSent();
    const w = watch('요구사항관리');
    fireEvent.click(document.querySelector<HTMLAnchorElement>('a[href="/"]')!);
    await waitFor(() => expect(loc()).toBe('/'));
    await waitFor(() => expect(meSent()).toBe(me0 + 1)); // 확인 중(답을 잡아 둠)
    const before = h.sent('/api/v1/systems');
    fireEvent.click(sw());
    expect(sw().getAttribute('aria-expanded')).toBe('true');
    await new Promise((r) => setTimeout(r, 50));
    expect(menuText()).toContain('불러오는 중');
    expect(h.sent('/api/v1/systems')).toBe(before); // 확인 중에는 목록을 묻지 않음
    h.release('/api/v1/auth/me');
    await waitFor(() => expect(names()).toEqual(['통합ERP']));
    w.stop();
    expect(w.seen.hit).toBe(false);
  });
});

describe('시스템 바꾸기 · 시스템 홈 — 수정 4(D-056: 계정 정체가 바뀐 /auth/me에서만 캐시를 비움)', () => {
  const ME_KEY = ['auth', 'me'] as const;
  const sw = () => screen.getByRole('button', { name: '시스템 바꾸기' });
  const items = () => [...document.querySelectorAll<HTMLAnchorElement>('.tsys .menu.open a.mi')];
  const names = () => items().map((a) => a.querySelector('span')!.textContent);
  const menuText = () => document.querySelector('.tsys .menu')?.textContent ?? '';
  /** 지켜보는 동안 sel 안에 그 이름이 한 번이라도 그려졌는지 */
  const watch = (sel: string, name: string) => {
    const seen = { hit: (document.querySelector(sel)?.textContent ?? '').includes(name) };
    const mo = new MutationObserver(() => {
      if ((document.querySelector(sel)?.textContent ?? '').includes(name)) seen.hit = true;
    });
    mo.observe(document.body, { subtree: true, childList: true, characterData: true });
    return { seen, stop: () => mo.disconnect() };
  };
  /** 길(pathname)마다 답을 잡아 두는 응답기 + 받은 요청(신호 포함) */
  const holding = (f: ReturnType<typeof fakeCatalog>) => {
    const hits: Array<{ path: string; signal: AbortSignal | null | undefined }> = [];
    const gates = new Map<string, { p: Promise<void>; release: () => void }>();
    const arm = (path: string) => {
      let release = () => {};
      const p = new Promise<void>((r) => (release = r));
      gates.set(path, { p, release });
    };
    const release = (path: string) => {
      const g = gates.get(path);
      gates.delete(path);
      g?.release();
    };
    const responder: typeof f.responder = (url, init) => {
      const path = new URL(url, 'http://x').pathname;
      hits.push({ path, signal: init.signal });
      const g = gates.get(path);
      return g ? g.p.then(() => f.responder(url, init)) : f.responder(url, init);
    };
    return { arm, release, responder, hits, sent: (path: string) => hits.filter((h) => h.path === path).length };
  };
  it('[TP2407f-R3-01][D-056] 메뉴가 열린 채 같은 경로에서 나를 다시 확인(DDL 권한 재확인과 같은 무효화) — 확인 중에는 목록을 가리고, 계정이 바뀌었으면 새 목록만', async () => {
    const f = fakeCatalog(meOf('tmod'), [ERP, RQMS], AREAS);
    const h = holding(f);
    const view = renderApp('/system?system=ERP', h.responder);
    await screen.findByRole('heading', { level: 1, name: '통합ERP' });
    fireEvent.click(sw());
    await waitFor(() => expect(names()).toEqual(['통합ERP', '요구사항관리']));
    f.me = meOf('taud');
    f.systems = [ERP];
    h.arm('/api/v1/auth/me');
    const me0 = h.sent('/api/v1/auth/me');
    void view.queryClient.invalidateQueries({ queryKey: ME_KEY });
    await waitFor(() => expect(h.sent('/api/v1/auth/me')).toBe(me0 + 1));
    await waitFor(() => expect(menuText()).not.toContain('요구사항관리'));
    expect(menuText()).toContain('불러오는 중');
    const w = watch('.tsys', '요구사항관리');
    h.arm('/api/v1/systems');
    h.release('/api/v1/auth/me');
    await waitFor(() => expect(h.sent('/api/v1/systems')).toBeGreaterThanOrEqual(2));
    h.release('/api/v1/systems');
    await waitFor(() => expect(names()).toEqual(['통합ERP']));
    w.stop();
    expect(w.seen.hit).toBe(false);
  });
  it('[TP2407f-R3-02][D-056][R-11] 계정이 바뀐 뒤 기본 시스템 홈 — 새 계정의 목록이 올 때까지 기다려 고르고, 앞 계정의 첫 시스템 이름은 한 번도 그리지 않음', async () => {
    const f = fakeCatalog(meOf('tmod'), [RQMS, ERP], AREAS);
    const h = holding(f);
    const view = renderApp('/system', h.responder);
    await screen.findByRole('heading', { level: 1, name: '요구사항관리' }); // 앞 계정의 기본 = 첫 시스템(목록 캐시에 남음)
    view.go('/');
    await waitFor(() => expect(loc()).toBe('/'));
    f.me = meOf('taud');
    f.systems = [ERP];
    h.arm('/api/v1/systems');
    const w = watch('#content', '요구사항관리');
    view.go('/system');
    await waitFor(() => expect(h.sent('/api/v1/auth/me')).toBeGreaterThanOrEqual(3));
    await new Promise((r) => setTimeout(r, 80));
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    h.release('/api/v1/systems');
    await screen.findByRole('heading', { level: 1, name: '통합ERP' });
    w.stop();
    expect(w.seen.hit).toBe(false);
  });
  it('[TP2407f-R2-01][D-056] 같은 계정으로 나를 다시 확인하면 아무것도 지우지 않음 — 진행 중인 영역 재조회를 취소하지 않고, 화면 · 메뉴 목록 그대로', async () => {
    const f = fakeCatalog(meOf('tmod'), [ERP, RQMS], AREAS);
    const h = holding(f);
    const view = renderApp('/system?system=ERP', h.responder);
    await screen.findByRole('heading', { level: 1, name: '통합ERP' });
    await waitFor(() => expect(document.querySelector('#areas tr')).not.toBeNull());
    const AREAS_PATH = '/api/v1/systems/ERP/areas';
    h.arm(AREAS_PATH);
    const a0 = h.sent(AREAS_PATH);
    void view.queryClient.invalidateQueries({ queryKey: ['catalog', 'areas', 'ERP'] });
    await waitFor(() => expect(h.sent(AREAS_PATH)).toBe(a0 + 1));
    const inflight = h.hits.filter((x) => x.path === AREAS_PATH).at(-1)!;
    const me0 = h.sent('/api/v1/auth/me');
    await view.queryClient.invalidateQueries({ queryKey: ME_KEY });
    expect(h.sent('/api/v1/auth/me')).toBe(me0 + 1);
    expect(inflight.signal?.aborted ?? false).toBe(false);
    expect(h.sent(AREAS_PATH)).toBe(a0 + 1);
    expect(view.queryClient.getQueryData(['catalog', 'systems'])).toBeTruthy(); // 모델 트리(T-P3-706)가 읽은 시스템 목록 — 지우지 않음
    expect(view.queryClient.getQueryData(['catalog', 'system', 'ERP'])).toBeTruthy(); // 지우지 않음
    h.release(AREAS_PATH);
    await waitFor(() => expect(document.querySelector('#areas tr')).not.toBeNull());
    expect(screen.getByRole('heading', { level: 1, name: '통합ERP' })).toBeTruthy();
  });
});

describe('사용자 바뀜 · 담당 후보 · 무담당 경고(T-P2-G6F07)', () => {
  type Extra = (path: string, method: string) => { status: number; body: unknown } | undefined;
  /** 가짜 catalog 앞에 사용자 목록 · 참조자 후보 응답을 끼운다(catalogServer는 고치지 않음) */
  const hits: string[] = [];
  const openWith = async (who: string, extra: Extra, path = '/system?system=ERP') => {
    hits.length = 0;
    const f = fakeCatalog(meOf(who), [ERP, RQMS], AREAS);
    renderApp(path, (url, init) => {
      const p = new URL(url, 'http://x').pathname;
      hits.push(p);
      return extra(p, init.method ?? 'GET') ?? f.responder(url, init);
    });
    await screen.findByRole('heading', { level: 1, name: '통합ERP' });
    await waitFor(() => expect(document.querySelector('#areas tr')).not.toBeNull());
    return f;
  };
  const user = (id: string, name: string, roles: string[], systems: string[], org = '', status = 'active') => ({ id, name, org, roles, systems, status });
  const users = (items: unknown[]): Extra => (p) => (p === '/api/v1/users' ? { status: 200, body: { items, nextCursor: null } } : undefined);
  const newArea = async (nm: string) => {
    fireEvent.click(document.querySelector('#add-area')!);
    await screen.findByRole('dialog', { name: '새 업무 영역' });
    fireEvent.change(document.querySelector('#ma-name')!, { target: { value: nm } });
  };
  const NO_EDITOR = '통합ERP을(를) 맡은 모델러가 없어 아무도 이 영역을 편집할 수 없습니다 — 담당 지정이 필요합니다';

  it('[BH-system-012] 다른 탭에서 다른 계정으로 로그인 → 만들지 않고 ‘다른 탭에서 사용자가 바뀌었습니다(지금 …)’ + [새로고침]', async () => {
    const f = await openWith('tmod', () => undefined);
    await newArea('산출물');
    f.me = meOf('tda');
    fireEvent.click(screen.getByRole('button', { name: '만들기' }));
    expect(await screen.findByText('다른 탭에서 사용자가 바뀌었습니다(지금 시험 DA) — 새로고침한 뒤 다시 처리하세요', { selector: '.toast *' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '새로고침' })).toBeTruthy();
    expect(sentOf(f, 'POST', '/api/v1/systems/ERP/areas')).toHaveLength(0);
    expect(loc()).toBe('/system?system=ERP');
  });
  it('[BH-system-026] ⋯ ‘영역 정보 수정’ — 다른 탭에서 사용자가 바뀐 뒤: 창을 열지 않고 ‘권한이 바뀌었습니다 — 새로고침한 뒤 다시 하세요’ · ⋯로 초점', async () => {
    const f = await openWith('tmod', () => undefined);
    const btn = document.querySelector<HTMLElement>('#area-a1 [data-menu-btn]')!;
    fireEvent.click(btn);
    const item = await screen.findByRole('menuitem', { name: /영역 정보 수정/ });
    f.me = meOf('tmodin');
    fireEvent.click(item);
    expect(await screen.findByText('권한이 바뀌었습니다 — 새로고침한 뒤 다시 하세요', { selector: '.toast *' })).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: '영역 정보 수정' })).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(btn));
  });
  it('[BH-system-014] Admin — 이 시스템을 편집할 수 있는 사용자가 없으면 영역은 만들고 경고(사용 중지 · 다른 시스템 · 편집 역할 없음은 세지 않음)', async () => {
    const f = await openWith('tadm', users([user('tadm', '시험 Admin', ['admin'], ['전체']), user('x1', '중지', ['modeler'], ['ERP'], '', 'stopped'), user('x2', '남', ['modeler'], ['RQMS']), user('x3', 'DA', ['da'], ['ERP'])]));
    await newArea('무담당');
    fireEvent.click(screen.getByRole('button', { name: '만들기' }));
    await waitFor(() => expect(loc()).toBe('/model?area=a5'));
    expect(await screen.findByText(NO_EDITOR, { selector: '.toast *' })).toBeTruthy();
    expect(sentOf(f, 'POST', '/api/v1/systems/ERP/areas')).toHaveLength(1);
  });
  it('[BH-system-014] 편집할 수 있는 사용자가 있으면 경고 없음 · 판정할 수 없는 계정(DA — 목록 권한 없음)과 조회 실패(500)는 경고를 지어내지 않음', async () => {
    const cases: Array<[string, Extra]> = [
      ['tadm', users([user('m1', '모델러', ['modeler'], ['ERP'])])],
      ['tda', () => undefined],
      ['tadm', (p) => (p === '/api/v1/users' ? { status: 500, body: { code: 'SERVER_INTERNAL', message: 'x. y. z' } } : undefined)],
    ];
    for (const [who, extra] of cases) {
      const f = await openWith(who, extra);
      await newArea(`영역-${who}`);
      fireEvent.click(screen.getByRole('button', { name: '만들기' }));
      await waitFor(() => expect(loc()).toBe('/model?area=a5'));
      await screen.findByText(`업무 영역 ‘영역-${who}’을(를) 만들었습니다 — v1 작업 버전`);
      expect(screen.queryByText(NO_EDITOR, { selector: '.toast *' }), who).toBeNull();
      expect(hits.filter((h) => h === '/api/v1/users').length, `${who} 사용자 목록 조회`).toBe(who === 'tda' ? 0 : 1);
      expect(sentOf(f, 'POST', '/api/v1/systems/ERP/areas')).toHaveLength(1);
      cleanup();
    }
  });
  /** 담당 모델러 후보 API(G6F23 — GET /areas/{id}/modeler-candidates) 응답 */
  const cands =
    (body: unknown, status = 200): Extra =>
    (p) =>
      p === '/api/v1/areas/a1/modeler-candidates' ? { status, body } : undefined;
  const editA1 = async () => {
    fireEvent.click(document.querySelector('#area-a1 [data-menu-btn]')!);
    fireEvent.click(await screen.findByRole('menuitem', { name: /영역 정보 수정/ }));
    await screen.findByRole('dialog', { name: '영역 정보 수정' });
  };
  const labels = () => [...document.querySelector<HTMLSelectElement>('#ae-owner')!.options].map((o) => o.textContent);
  it('[F-737][BH-system-027] 담당 후보 = 후보 API 결과(이름 · 소속) — 모델러 · Admin 같은 길, 참조자 · 사용자 목록은 부르지 않음, 지금 담당 유지', async () => {
    const body = {
      items: [
        { id: 'tmodin', name: '시험 모델러(내부)', org: '정보화팀' },
        { id: 'tmodmix', name: '시험 겸임(모델러+DA)', org: '' },
        { id: 'tmod', name: '시험 모델러(외주)', org: '외주' },
      ],
      truncated: false,
    };
    for (const who of ['tmod', 'tadm']) {
      await openWith(who, cands(body));
      await editA1();
      const last = who === 'tmod' ? '시험 모델러(외주) (나)' : '시험 모델러(외주) · 외주';
      await waitFor(() => expect(labels()).toEqual(['(정하지 않음)', '시험 모델러(내부) · 정보화팀', '시험 겸임(모델러+DA)', last]));
      expect(document.querySelector<HTMLSelectElement>('#ae-owner')!.value, who).toBe('tmod');
      expect(hits.includes('/api/v1/areas/a1/modeler-candidates'), who).toBe(true);
      expect(hits.some((h) => h === '/api/v1/users' || h.endsWith('/cc-candidates')), `${who} 옛 조회 없음`).toBe(false);
      expect(document.querySelector('#ae-owner-more'), who).toBeNull();
      cleanup();
    }
    // 지금 담당이 후보 밖이면 값을 지키려 덧붙인다
    await openWith('tadm', cands({ items: [{ id: 'tmodin', name: '시험 모델러(내부)', org: '' }], truncated: false }));
    await editA1();
    await waitFor(() => expect(labels()).toEqual(['(정하지 않음)', '시험 모델러(내부)', 'tmod']));
    expect(document.querySelector<HTMLSelectElement>('#ae-owner')!.value).toBe('tmod');
  });
  it('[F-737][BH-system-027] truncated(500명 넘음) → 고르기 아래 ‘후보가 많아 500명까지만 보입니다’', async () => {
    await openWith('tadm', cands({ items: [{ id: 'tmodin', name: '시험 모델러(내부)', org: '' }], truncated: true }));
    await editA1();
    const note = await waitFor(() => {
      const n = document.querySelector('#ae-owner-more');
      expect(n).not.toBeNull();
      return n!;
    });
    expect(note.textContent).toBe('후보가 많아 500명까지만 보입니다');
    expect(document.querySelector('#ae-owner')!.getAttribute('aria-describedby')).toContain('ae-owner-more');
  });
  it('[F-737][R-17] 후보 조회 403 → 고르기 흐리게(disabled · aria-disabled) + 이유(목업 app.js 289) · 값은 지금 담당 그대로', async () => {
    await openWith('tmod', cands({ code: 'FORBIDDEN_SCOPE', message: 'x. y. z' }, 403));
    await editA1();
    const why = await waitFor(() => {
      const n = document.querySelector('#ae-owner-why');
      expect(n).not.toBeNull();
      return n!;
    });
    const sel = document.querySelector<HTMLSelectElement>('#ae-owner')!;
    expect(why.textContent).toBe('이 영역을 바꿀 권한이 없습니다(담당 모델러 · Admin)');
    expect(sel.disabled).toBe(true);
    expect(sel.getAttribute('aria-disabled')).toBe('true');
    expect(sel.getAttribute('aria-describedby')).toContain('ae-owner-why');
    expect(sel.value).toBe('tmod');
    expect(screen.getByRole('dialog', { name: '영역 정보 수정' })).toBeTruthy();
  });
  it('[F-737] 후보 조회 실패(500) → 지어내지 않음: 지금 담당 + 나만, 흐리게 아님', async () => {
    await openWith('tmod', cands({ code: 'SERVER_INTERNAL', message: 'x. y. z' }, 500));
    await editA1();
    await waitFor(() => expect(hits.includes('/api/v1/areas/a1/modeler-candidates')).toBe(true));
    expect(labels()).toEqual(['(정하지 않음)', '시험 모델러(외주) (나)']);
    expect(document.querySelector<HTMLSelectElement>('#ae-owner')!.disabled).toBe(false);
    expect(document.querySelector('#ae-owner-why')).toBeNull();
  });
});

describe('무담당 경고 — 서버 noEditor(G6F18 계약)', () => {
  it('[BH-system-014] areasCreate 응답 noEditor가 있으면 그 값 — true면 경고(목록 권한 없는 DA도), false면 경고 · 목록 조회 없음', async () => {
    for (const [who, no] of [['tda', true], ['tadm', false]] as const) {
      const f = fakeCatalog(meOf(who), [ERP, RQMS], AREAS);
      const seen: string[] = [];
      renderApp('/system?system=ERP', async (url, init) => {
        const p = new URL(url, 'http://x').pathname;
        seen.push(p);
        const r = await f.responder(url, init);
        if (p === '/api/v1/systems/ERP/areas' && init.method === 'POST' && r && 'body' in r && r.status === 201) return { ...r, body: { ...(r.body as object), noEditor: no } };
        return r;
      });
      await screen.findByRole('heading', { level: 1, name: '통합ERP' });
      fireEvent.click(await screen.findByRole('button', { name: /업무 영역/ }));
      await screen.findByRole('dialog', { name: '새 업무 영역' });
      fireEvent.change(document.querySelector('#ma-name')!, { target: { value: `영역${who}` } });
      fireEvent.click(screen.getByRole('button', { name: '만들기' }));
      await waitFor(() => expect(loc()).toBe('/model?area=a5'));
      await screen.findByText(`업무 영역 ‘영역${who}’을(를) 만들었습니다 — v1 작업 버전`);
      const warn = screen.queryByText('통합ERP을(를) 맡은 모델러가 없어 아무도 이 영역을 편집할 수 없습니다 — 담당 지정이 필요합니다', { selector: '.toast *' });
      expect(!!warn, who).toBe(no);
      expect(seen.includes('/api/v1/users'), `${who} 목록 조회 없음`).toBe(false);
      cleanup();
    }
  });
});

describe('수정 1 — 리뷰 지적(TPG6F07-01 · 02 · 03)', () => {
  /** /auth/me를 화면이 뜬 뒤에만 바꿀 수 있게 — mode: ok(가짜 서버) · fail(500) · hold(잡아 둠) */
  const gate = () => {
    const g = { mode: 'ok' as 'ok' | 'fail' | 'hold', holds: [] as Array<() => void>, usersHold: null as null | Promise<void>, usersGo: () => {} };
    return g;
  };
  const openG = async (who: string, g: ReturnType<typeof gate>, extra: (p: string, m: string) => { status: number; body: unknown } | undefined = () => undefined) => {
    const f = fakeCatalog(meOf(who), [ERP, RQMS], AREAS);
    renderApp('/system?system=ERP', async (url, init) => {
      const p = new URL(url, 'http://x').pathname;
      if (p === '/api/v1/auth/me' && g.mode === 'fail') return { status: 500, body: { code: 'SERVER_INTERNAL', message: 'x. y. z' } };
      if (p === '/api/v1/auth/me' && g.mode === 'hold') await new Promise<void>((r) => g.holds.push(r));
      if (p === '/api/v1/users' && g.usersHold) await g.usersHold;
      return extra(p, init.method ?? 'GET') ?? f.responder(url, init);
    });
    await screen.findByRole('heading', { level: 1, name: '통합ERP' });
    await waitFor(() => expect(document.querySelector('#areas tr')).not.toBeNull());
    return f;
  };
  const POSTS = (f: ReturnType<typeof fakeCatalog>) => sentOf(f, 'POST', '/api/v1/systems/ERP/areas').length;
  const newArea = async (nm: string) => {
    fireEvent.click(document.querySelector('#add-area')!);
    await screen.findByRole('dialog', { name: '새 업무 영역' });
    fireEvent.change(document.querySelector('#ma-name')!, { target: { value: nm } });
  };
  const editA1 = async () => {
    fireEvent.click(document.querySelector('#area-a1 [data-menu-btn]')!);
    fireEvent.click(await screen.findByRole('menuitem', { name: /영역 정보 수정/ }));
    await screen.findByRole('dialog', { name: '영역 정보 수정' });
  };
  const USER_UNKNOWN = '지금 사용자를 확인하지 못했습니다 — 잠시 뒤 다시 누르세요';

  it('[TPG6F07-01][BH-system-012] 만들기 직전 사용자 확인 실패 → POST 0 · 창 · 입력 그대로 · 이유 알림, 다시 누르면 다시 확인해 만든다', async () => {
    const g = gate();
    const f = await openG('tmod', g);
    await newArea('산출물');
    g.mode = 'fail';
    fireEvent.click(screen.getByRole('button', { name: '만들기' }));
    expect(await screen.findByText(USER_UNKNOWN, { selector: '.toast *' })).toBeTruthy();
    expect(POSTS(f)).toBe(0);
    expect(screen.getByRole('dialog', { name: '새 업무 영역' })).toBeTruthy();
    expect(document.querySelector<HTMLInputElement>('#ma-name')!.value).toBe('산출물');
    g.mode = 'ok';
    await waitFor(() => expect(document.querySelector<HTMLButtonElement>('#ma-go')!.disabled).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: '만들기' }));
    await waitFor(() => expect(loc()).toBe('/model?area=a5'));
    expect(POSTS(f)).toBe(1);
  });
  it('[TPG6F07-01][BH-system-026] 영역 정보 수정 — 저장 직전 사용자 확인: 실패 · 다른 사용자면 PATCH 0 · 창 · 입력 그대로, 다시 누르면 저장', async () => {
    const g = gate();
    const f = await openG('tmod', g);
    await editA1();
    fireEvent.change(document.querySelector('#ae-desc')!, { target: { value: '새 설명' } });
    g.mode = 'fail';
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByText(USER_UNKNOWN, { selector: '.toast *' })).toBeTruthy();
    expect(sentOf(f, 'PATCH', '/api/v1/areas/a1')).toHaveLength(0);
    expect(document.querySelector<HTMLTextAreaElement>('#ae-desc')!.value).toBe('새 설명');
    g.mode = 'ok';
    f.me = meOf('tmodin');
    await waitFor(() => expect(document.querySelector<HTMLButtonElement>('#ae-go')!.disabled).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByText('권한이 바뀌었습니다 — 새로고침한 뒤 다시 하세요', { selector: '.toast *' })).toBeTruthy();
    expect(sentOf(f, 'PATCH', '/api/v1/areas/a1')).toHaveLength(0);
    expect(screen.getByRole('dialog', { name: '영역 정보 수정' })).toBeTruthy();
    f.me = meOf('tmod');
    await waitFor(() => expect(document.querySelector<HTMLButtonElement>('#ae-go')!.disabled).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByText(/업무 영역 정보를 바꿨습니다 · 1건/, { selector: '.toast *' })).toBeTruthy();
    expect(sentOf(f, 'PATCH', '/api/v1/areas/a1')).toHaveLength(1);
  });
  it('[TPG6F07-02][BH-system-012] 사용자 확인을 기다리는 동안 [취소] → 확인 결과는 버리고 POST 0', async () => {
    const g = gate();
    const f = await openG('tmod', g);
    await newArea('산출물');
    g.mode = 'hold';
    fireEvent.click(screen.getByRole('button', { name: '만들기' }));
    await waitFor(() => expect(g.holds.length).toBe(1));
    fireEvent.click(screen.getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    g.mode = 'ok';
    g.holds.forEach((r) => r());
    await new Promise((r) => setTimeout(r, 50));
    expect(POSTS(f)).toBe(0);
    expect(loc()).toBe('/system?system=ERP');
  });
  it('[TPG6F07-02][BH-system-011] 만들기 성공 뒤 후보 조회를 기다리는 동안 [만들기] 연속 클릭 → POST 1 · 버튼은 잠긴 채', async () => {
    const g = gate();
    let go = () => {};
    g.usersHold = new Promise<void>((r) => (go = r));
    const f = await openG('tadm', g, (p) => (p === '/api/v1/users' ? { status: 200, body: { items: [], nextCursor: null } } : undefined));
    await newArea('무담당');
    fireEvent.click(screen.getByRole('button', { name: '만들기' }));
    await waitFor(() => expect(POSTS(f)).toBe(1));
    for (let i = 0; i < 3; i++) {
      await new Promise((r) => setTimeout(r, 20));
      const b = document.querySelector<HTMLButtonElement>('#ma-go');
      if (b) {
        expect(b.disabled).toBe(true);
        fireEvent.click(b);
      }
    }
    go();
    await waitFor(() => expect(loc()).toBe('/model?area=a5'));
    expect(POSTS(f)).toBe(1);
  });
  it('[TPG6F07-03][BH-system-027] 담당 저장을 서버가 거부(400 owner 자격 · 403) → 창을 닫지 않고 서버 이유 알림', async () => {
    const g = gate();
    const f = await openG('tmod', g);
    await editA1();
    f.queue.updateArea = [
      { status: 400, body: { code: 'VALIDATION_FORMAT', message: 'x. y. z', field: 'owner', detail: { reason: '이 시스템을 편집할 수 있는 사용자만 담당으로 정할 수 있습니다' } } },
      { status: 403, body: { code: 'FORBIDDEN_SCOPE', message: 'x. y. z' } },
    ];
    fireEvent.change(document.querySelector('#ae-owner')!, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByText('저장하지 않았습니다 — 이 시스템을 편집할 수 있는 사용자만 담당으로 정할 수 있습니다', { selector: '.toast *' })).toBeTruthy();
    expect(screen.getByRole('dialog', { name: '영역 정보 수정' })).toBeTruthy();
    await waitFor(() => expect(document.querySelector<HTMLButtonElement>('#ae-go')!.disabled).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByText('이 영역을 바꿀 권한이 없습니다(담당 모델러 · Admin)', { selector: '.toast *' })).toBeTruthy();
    expect(screen.getByRole('dialog', { name: '영역 정보 수정' })).toBeTruthy();
    expect(document.querySelector<HTMLSelectElement>('#ae-owner')!.value).toBe('');
    expect(sentOf(f, 'PATCH', '/api/v1/areas/a1')).toHaveLength(2);
  });
});

describe('수정 2 — 재리뷰 1 지적(TPG6F07-R1-01 · 03): 서버 쓰기 성공의 목록 반영은 창이 닫혀도 항상, 알림 · 이동은 열린 창일 때만', () => {
  const POSTS = (f: ReturnType<typeof fakeCatalog>) => sentOf(f, 'POST', '/api/v1/systems/ERP/areas').length;
  const LISTS = (f: ReturnType<typeof fakeCatalog>) => sentOf(f, 'GET', '/api/v1/systems/ERP/areas').length;
  const nap = (ms = 40) => new Promise((r) => setTimeout(r, ms));
  /** 영역 쓰기(POST 만들기 · PATCH a1)와 /users를 잡아 둘 수 있는 가짜 서버 */
  const openH = async (who: string, opt: { method?: string; users?: Promise<void> } = {}) => {
    const f = fakeCatalog(meOf(who), [ERP, RQMS], AREAS);
    const w = { hit: 0, go: () => {}, on: !!opt.method };
    const wait = new Promise<void>((r) => (w.go = r));
    renderApp('/system?system=ERP', async (url, init) => {
      const p = new URL(url, 'http://x').pathname;
      const m = init.method ?? 'GET';
      if (p === '/api/v1/users') {
        if (opt.users) await opt.users;
        return { status: 200, body: { items: [], nextCursor: null } };
      }
      if (w.on && m === opt.method && (p === '/api/v1/systems/ERP/areas' || p === '/api/v1/areas/a1')) {
        w.hit++;
        await wait;
      }
      return f.responder(url, init);
    });
    await screen.findByRole('heading', { level: 1, name: '통합ERP' });
    await waitFor(() => expect(document.querySelector('#areas tr')).not.toBeNull());
    return { f, w };
  };
  const closeDialog = async () => {
    fireEvent.click(screen.getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  };

  it('[TPG6F07-R1-03][BH-system-026] 저장(PATCH)을 보낸 뒤 창을 닫아도 성공하면 목록 캐시에 반영 — 다시 열면 새 값 · 새 rev(다음 저장 409 없음), 닫힌 창 알림 없음', async () => {
    const { f, w } = await openH('tmod', { method: 'PATCH' });
    fireEvent.click(document.querySelector('#area-a1 [data-menu-btn]')!);
    fireEvent.click(await screen.findByRole('menuitem', { name: /영역 정보 수정/ }));
    await screen.findByRole('dialog', { name: '영역 정보 수정' });
    fireEvent.change(document.querySelector('#ae-desc')!, { target: { value: '닫힌 뒤 저장' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(w.hit).toBe(1));
    await closeDialog();
    const lists = LISTS(f);
    w.on = false;
    w.go();
    await waitFor(() => expect(LISTS(f)).toBeGreaterThan(lists));
    await nap();
    expect(screen.queryByText(/업무 영역 정보를 바꿨습니다/, { selector: '.toast *' })).toBeNull();
    fireEvent.click(document.querySelector('#area-a1 [data-menu-btn]')!);
    fireEvent.click(await screen.findByRole('menuitem', { name: /영역 정보 수정/ }));
    await screen.findByRole('dialog', { name: '영역 정보 수정' });
    expect(document.querySelector<HTMLTextAreaElement>('#ae-desc')!.value).toBe('닫힌 뒤 저장');
    fireEvent.change(document.querySelector('#ae-desc')!, { target: { value: '두 번째' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByText(/업무 영역 정보를 바꿨습니다 · 1건/, { selector: '.toast *' })).toBeTruthy();
    expect(sentOf(f, 'PATCH', '/api/v1/areas/a1')).toHaveLength(2);
  });
  it('[TPG6F07-R1-01][BH-system-011] 만들기(POST)를 보낸 뒤 창을 닫으면 → 성공해도 이동 없음, 목록에는 새 영역 반영', async () => {
    const { f, w } = await openH('tmod', { method: 'POST' });
    fireEvent.click(document.querySelector('#add-area')!);
    await screen.findByRole('dialog', { name: '새 업무 영역' });
    fireEvent.change(document.querySelector('#ma-name')!, { target: { value: '늦은 성공' } });
    fireEvent.click(screen.getByRole('button', { name: '만들기' }));
    await waitFor(() => expect(w.hit).toBe(1));
    await closeDialog();
    w.on = false;
    w.go();
    await waitFor(() => expect(document.querySelector('#area-a5')).not.toBeNull());
    await nap();
    expect(loc()).toBe('/system?system=ERP');
    expect(POSTS(f)).toBe(1);
  });
  it('[TPG6F07-R1-01][BH-system-014] 만들기 성공 뒤 담당 후보 조회 중 창을 닫으면 → 무담당 경고 · 이동 없음, 목록에는 반영', async () => {
    let go = () => {};
    const users = new Promise<void>((r) => (go = r));
    const { f } = await openH('tadm', { users });
    fireEvent.click(document.querySelector('#add-area')!);
    await screen.findByRole('dialog', { name: '새 업무 영역' });
    fireEvent.change(document.querySelector('#ma-name')!, { target: { value: '무담당' } });
    fireEvent.click(screen.getByRole('button', { name: '만들기' }));
    await waitFor(() => expect(POSTS(f)).toBe(1));
    await waitFor(() => expect(document.querySelector('#area-a5')).not.toBeNull());
    await closeDialog();
    go();
    await nap();
    expect(loc()).toBe('/system?system=ERP');
    expect(screen.queryByText(/맡은 모델러가 없어/, { selector: '.toast *' })).toBeNull();
    expect(POSTS(f)).toBe(1);
  });
});
