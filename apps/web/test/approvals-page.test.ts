// @vitest-environment jsdom
// 결재함(SC-20) · 문서 상세(PN-21) 화면 — 가짜 결재 서버로 상자 · 주소 · 목록 · 상세 · 승인 · 자기 승인 · 반려 · 항목별 반려 · 회수 · 오류 · 9계정 표.
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderApp, type Responder } from './render';
import { DECIDE, FORBIDDEN, NOT_FOUND, STALE, doc, fakeAppr, hist, item, sentOf, type FakeDoc } from './apprServer';
import { meOf } from './fixtures';

afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

const loc = () => screen.getByTestId('location').textContent ?? '';
const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s);
const boxBtns = () => [...document.querySelectorAll('#boxes button')].map((b) => [b.getAttribute('data-box'), b.textContent?.replace(/\s+/g, ' ').trim(), b.getAttribute('aria-pressed')]);
const rowIds = () => [...document.querySelectorAll('#rows tr[data-id]')].map((r) => r.getAttribute('data-id'));
const open = async (path: string, who: string, docs: FakeDoc[], policy = {}) => {
  const f = fakeAppr(meOf(who), docs, policy);
  const view = renderApp(path, f.responder, '2026-12-07');
  await waitFor(() => expect($('#boxes')?.children.length).toBeGreaterThan(0));
  return { f, view };
};
const waitRows = (n: number) => waitFor(() => expect(rowIds().length).toBe(n));
const panelText = () => $('#pn-doc')?.textContent ?? '';

const A = doc({ id: 'REQ-2026-0016', title: '고객 단어 신청', myTurn: true, actions: { ...DECIDE }, createdAt: '2026-12-01T01:00:00.000Z' });
const B = doc({ id: 'REQ-2026-0011', title: '계좌 용어', myTurn: true, actions: { ...DECIDE }, createdAt: '2026-12-06T01:00:00.000Z' });
const MINE = doc({ id: 'REQ-2026-0020', title: '내가 낸 신청', req: 'tda', reqName: '시험 DA' });
const DONE = doc({ id: 'REQ-2026-0007', title: '끝난 신청', step: 'done', history: [hist({ act: 'approve', step: 'da' }), hist({ act: 'approve', step: 'final', who: 'town', whoName: '시험 기관 담당자' })], items: [item({ key: 'k1', name: '고객', status: 'applied' })] });
const daDocs = (): FakeDoc[] => [
  { doc: A, boxes: ['queue'] },
  { doc: B, boxes: ['queue'] },
  { doc: MINE, boxes: ['mine'] },
  { doc: DONE, boxes: ['cc'] },
];

describe('상자 · 기본 상자 · 주소', () => {
  it('[BH-approvals-001][BH-approvals-003][SC-20] DA — 대기함이 기본, 버튼마다 건수, 대기함은 첫 문서(오래 머문 순)를 연다', async () => {
    await open('/approvals', 'tda', daDocs());
    await waitRows(2);
    await waitFor(() => expect(boxBtns()).toEqual([['queue', '대기함 2', 'true'], ['mine', '내 신청 1', 'false'], ['cc', '참조함 1', 'false'], ['stats', '집계', 'false']]));
    expect(rowIds()).toEqual(['REQ-2026-0016', 'REQ-2026-0011']);
    await waitFor(() => expect(loc()).toBe('/approvals?sel=REQ-2026-0016'));
    await waitFor(() => expect(panelText()).toContain('고객 단어 신청'));
  });
  it('[BH-approvals-002][MD-22] 모델러 — 대기함 버튼 없음, box=queue 주소도 내 신청, 내 신청 상자는 자동으로 열지 않는다', async () => {
    const m = doc({ id: 'REQ-1', req: 'tmod' });
    const { f } = await open('/approvals?box=queue', 'tmod', [{ doc: m, boxes: ['mine'] }]);
    await waitRows(1);
    expect(boxBtns()).toEqual([['mine', '내 신청 1', 'true'], ['cc', '참조함 0', 'false']]);
    expect(sentOf(f, 'GET', '/api/v1/approvals').some((s) => s.url.includes('box=queue'))).toBe(false);
    expect($('#pn-doc')?.classList.contains('open')).toBe(false);
  });
  it('[BH-approvals-006][BH-approvals-008] 상자 클릭은 주소 box=를 기록에 쌓고, 뒤로 가기는 그 상자를 되돌린다', async () => {
    const { view } = await open('/approvals', 'tda', daDocs());
    await waitRows(2);
    fireEvent.click(screen.getByRole('button', { name: /내 신청/ }));
    await waitFor(() => expect(loc()).toBe('/approvals?box=mine'));
    await waitRows(1);
    expect($('#pn-doc')?.classList.contains('open')).toBe(false);
    view.go(-1);
    await waitFor(() => expect(loc()).toBe('/approvals?sel=REQ-2026-0016'));
    await waitRows(2);
  });
  it('[BH-approvals-007] box=all — 눌린 버튼 없음 · 안내 문구 · 볼 수 있는 전체 문서', async () => {
    await open('/approvals?box=all', 'tda', daDocs());
    await waitRows(4);
    expect(boxBtns().every((b) => b[2] === 'false')).toBe(true);
    expect($('#boxhint')?.textContent).toBe('볼 수 있는 전체 문서 — 대기함 · 내 신청 · 참조함에 없는 문서도 함께 보입니다');
  });
  it('[BH-approvals-030][R-07] 참조함 — 서버가 준 것(볼 수 있는 것)만 세고 보인다(결재 중 참조 문서는 빠짐)', async () => {
    const live = doc({ id: 'REQ-L', cc: ['taud'] });
    const end = doc({ id: 'REQ-E', step: 'done', cc: ['taud'] });
    await open('/approvals?box=cc', 'taud', [{ doc: live, boxes: [] }, { doc: end, boxes: ['cc'] }]);
    await waitRows(1);
    expect(rowIds()).toEqual(['REQ-E']);
    expect(boxBtns()).toContainEqual(['cc', '참조함 1', 'true']);
  });
});

describe('도구 줄 · 목록', () => {
  it('[BH-approvals-014][BH-approvals-015][BH-approvals-021] 검색 — 주소 q= · 건수 줄 · 조건 칩 · Esc로 지움', async () => {
    await open('/approvals', 'tda', daDocs());
    await waitRows(2);
    const q = screen.getByRole('textbox', { name: '신청번호, 제목, 요청자 찾기' });
    fireEvent.change(q, { target: { value: '0011' } });
    await waitFor(() => expect(rowIds()).toEqual(['REQ-2026-0011']));
    await waitFor(() => expect(loc()).toContain('q=0011'));
    expect($('#alh')?.textContent).toContain('2건 중 1건 · 내 차례 우선 · 오래 머문 순');
    expect(screen.getByRole('button', { name: '검색: 0011 필터 지우기' })).toBeTruthy();
    fireEvent.keyDown(q, { key: 'Escape' });
    await waitRows(2);
    expect($('#alh')?.textContent).toContain('2건 · 내 차례 우선');
  });
  it('[BH-approvals-016][BH-approvals-017][BH-approvals-018][BH-approvals-019][BH-approvals-020] 필터 팝오버 — 첫 선택에 포커스 · 유형 · 단계 · 배지 · 초기화 · Esc', async () => {
    await open('/approvals?box=all', 'tda', daDocs());
    await waitRows(4);
    const btn = screen.getByRole('button', { name: /필터/ });
    fireEvent.click(btn);
    await waitFor(() => expect(document.activeElement?.id).toBe('f-type'));
    fireEvent.change($('#f-step')!, { target: { value: 'done' } });
    await waitFor(() => expect(rowIds()).toEqual(['REQ-2026-0007']));
    expect(loc()).toContain('step=done');
    expect($('#af-n')?.textContent).toBe('1');
    fireEvent.change($('#f-type')!, { target: { value: 'dict' } });
    await waitFor(() => expect($('#af-n')?.textContent).toBe('2'));
    fireEvent.click(screen.getByRole('button', { name: '필터 초기화' }));
    await waitRows(4);
    expect($('#af-n')).toBeNull();
    fireEvent.keyDown($('#af-pop')!, { key: 'Escape' });
    expect(document.activeElement).toBe(btn);
    expect(btn.getAttribute('aria-expanded')).toBe('false');
  });
  it('[BH-approvals-023][BH-approvals-024] 행 — 유형 · 요청자(나) · 상태 · 머문 일(기한 넘김) · 끝난 문서 흐리게', async () => {
    await open('/approvals?box=all', 'tda', daDocs());
    await waitRows(4);
    const a = $('#rows tr[data-id="REQ-2026-0016"]')!;
    expect(a.textContent).toContain('사전 신청');
    expect(a.textContent).toContain('6일 기한 넘김');
    expect($('#rows tr[data-id="REQ-2026-0020"]')!.textContent).toContain('시험 DA (나)');
    expect($('#rows tr[data-id="REQ-2026-0007"]')!.classList.contains('dim')).toBe(true);
    expect($('#rows tr[data-id="REQ-2026-0007"]')!.textContent).toContain('—');
  });
  it('[TP4107-R05] 머문 일(행 · 상세 요약 줄)은 결재 날짜(KST)로 센다 — 공용 오늘과 따로', async () => {
    const f = fakeAppr(meOf('tda'), daDocs());
    renderApp('/approvals?box=all&sel=REQ-2026-0016', f.responder, '2026-12-07', undefined, { apprToday: '2026-12-08' });
    await waitRows(4);
    expect($('#rows tr[data-id="REQ-2026-0016"]')!.textContent).toContain('7일 기한 넘김');
    await waitFor(() => expect($('.sumline')?.textContent).toContain('7일째 · 기한 넘김'));
  });
  it('[BH-approvals-025] 행 클릭 · Enter → 상세(포커스는 행), ↑ · ↓로 행 이동', async () => {
    await open('/approvals?box=all', 'tda', daDocs());
    await waitRows(4);
    fireEvent.click($('#rows tr[data-id="REQ-2026-0020"]')!);
    await waitFor(() => expect(loc()).toContain('sel=REQ-2026-0020'));
    const r = $('#rows tr[data-id="REQ-2026-0007"]')!;
    r.focus();
    fireEvent.keyDown(r, { key: 'Enter' });
    await waitFor(() => expect(loc()).toContain('sel=REQ-2026-0007'));
    await waitFor(() => expect(document.activeElement?.getAttribute('data-id')).toBe('REQ-2026-0007'));
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
    expect(document.activeElement?.getAttribute('data-id')).not.toBe('REQ-2026-0007');
  });
  it('[BH-approvals-026][BH-approvals-028][BH-approvals-029] 빈 결과 문구', async () => {
    await open('/approvals?q=zzz', 'tda', daDocs());
    await waitFor(() => expect($('#rows')?.textContent).toContain('필터에 맞는 대기 문서가 없습니다대기 2건이 필터에 가려져 있습니다.'));
    cleanup();
    await open('/approvals', 'tda', []);
    await waitFor(() => expect($('#rows')?.textContent).toContain('지금 처리할 결재가 없습니다새 신청이 들어오면 알림으로 알려 드립니다.'));
    cleanup();
    await open('/approvals?box=mine', 'tda', []);
    await waitFor(() => expect($('#rows')?.textContent).toContain('필터에 맞는 문서가 없습니다'));
  });
  it('[SC-20] 목록 실패 — 오류 줄 · 다시 시도, 401은 로그인으로', async () => {
    const { f } = await open('/approvals?box=mine', 'tmod', []);
    cleanup();
    f.queue.list = ['network'];
    renderApp('/approvals?box=mine', f.responder, '2026-12-07');
    await waitFor(() => expect($('#rows')?.textContent).toContain('불러오지 못했습니다'));
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect($('#rows')?.textContent).toContain('필터에 맞는 문서가 없습니다'));
    cleanup();
    f.queue.list = [{ status: 401, body: { code: 'SESSION_EXPIRED', message: '로그인하지 않았습니다. 세션이 끝났습니다. 다시 로그인하세요' } }];
    renderApp('/approvals?box=mine', f.responder, '2026-12-07');
    await waitFor(() => expect(loc().startsWith('/login')).toBe(true));
  });
  it('[SC-20][L-7] 많은 행 — 커서로 끝까지 이어 받아 센다', async () => {
    const many: FakeDoc[] = Array.from({ length: 5 }, (_, i) => ({ doc: doc({ id: `REQ-${i}` }), boxes: ['mine'] }));
    const f = fakeAppr(meOf('tmod'), many);
    f.pageSize = 2;
    renderApp('/approvals', f.responder, '2026-12-07');
    await waitRows(5);
    expect(sentOf(f, 'GET', '/api/v1/approvals').filter((s) => s.url.includes('box=mine')).length).toBe(3);
  });
});

describe('수정 1(TP2205-04) — 목록 끝까지 · 서버 필터', () => {
  const many = (n: number): FakeDoc[] =>
    Array.from({ length: n }, (_, i) => ({ doc: doc({ id: `REQ-2026-${String(i + 1).padStart(4, '0')}`, title: i === n - 1 ? '맨 끝 문서' : `신청 ${i + 1}`, step: i === n - 1 ? 'final' : 'da' }), boxes: ['mine'] as FakeDoc['boxes'] }));
  it('[TP2205-04][L-7] 2,000건 넘는 상자 — 커서로 끝까지 이어 받아 첫 범위 밖 문서를 검색으로 찾는다', async () => {
    const f = fakeAppr(meOf('tmod'), many(2105));
    f.pageSize = 500;
    renderApp('/approvals?box=mine&q=맨 끝', f.responder, '2026-12-07');
    await waitRows(1);
    expect(rowIds()).toEqual(['REQ-2026-2105']);
    expect(document.body.textContent).toContain('2105건 중 1건');
    expect(document.body.textContent).not.toContain('건만 받았습니다');
    expect(sentOf(f, 'GET', '/api/v1/approvals').filter((x) => x.url.includes('box=mine')).length).toBe(5);
  });
  it('[TP2205-04] 단계 필터는 서버 질의(step=)로 — 첫 범위 밖 문서도 나온다', async () => {
    const f = fakeAppr(meOf('tmod'), many(2105));
    f.pageSize = 500;
    renderApp('/approvals?box=mine&step=final', f.responder, '2026-12-07');
    await waitRows(1);
    expect(rowIds()).toEqual(['REQ-2026-2105']);
    const q = sentOf(f, 'GET', '/api/v1/approvals').filter((x) => x.url.includes('step=final'));
    expect(q.length).toBe(1);
    expect(new URL(q[0]!.url, 'http://x').searchParams.get('box')).toBe('mine');
  });
});

describe('수정 2(TP2205-R1-02) — 전체 건수의 받는 중 · 실패를 따로', () => {
  /** 거르지 않은 대기함 조회만 gate가 정한 답으로(없으면 보통 답) */
  const gated = (f: ReturnType<typeof fakeAppr>, gate: (url: string, init: RequestInit) => ReturnType<Responder> | undefined) => (url: string, init: RequestInit) => {
    const u = new URL(url, 'http://x');
    const plainQueue = u.pathname === '/api/v1/approvals' && (init.method ?? 'GET') === 'GET' && (u.searchParams.get('box') ?? 'queue') === 'queue' && !u.searchParams.get('type') && !u.searchParams.get('step');
    const g = plainQueue ? gate(url, init) : undefined;
    return g ?? f.responder(url, init);
  };
  const qDocs = (): FakeDoc[] => [
    { doc: { ...A, step: 'final' }, boxes: ['queue'] },
    { doc: B, boxes: ['queue'] },
  ];
  const head = () => $('#alh')?.textContent ?? '';
  it('[TP2205-R1-02][L-5] 필터 결과가 전체 조회보다 먼저 오면 전체 건수 자리에 일치 건수를 쓰지 않고 ‘불러오는 중’', async () => {
    const f = fakeAppr(meOf('tda'), qDocs());
    let release!: () => void;
    const hold = new Promise<void>((r) => (release = r));
    renderApp('/approvals?step=final', gated(f, (url, init) => hold.then(() => f.responder(url, init))), '2026-12-07');
    await waitRows(1);
    expect(head()).not.toContain('1건 중 1건');
    expect(head()).toContain('전체 건수 불러오는 중');
    release();
    await waitFor(() => expect(head()).toContain('2건 중 1건'));
  });
  it('[TP2205-R1-02][L-6] 일치 0건 — 전체 조회가 오기 전에도 ‘처리할 결재가 없습니다’가 아니라 필터 해제, 전체 조회 실패는 다시 시도', async () => {
    const f = fakeAppr(meOf('tda'), qDocs());
    let fail = true;
    renderApp('/approvals?step=done', gated(f, () => (fail ? { status: 500, body: { code: 'INTERNAL', message: '불러오지 못했습니다. 잠시 뒤 다시 시도하세요' } } : undefined)), '2026-12-07');
    await waitFor(() => expect($('#rows tr.er')).not.toBeNull());
    expect($('#rows')?.textContent).not.toContain('처리할 결재가 없습니다');
    expect($('#rows tr.er')?.className).toContain('none');
    expect(within($('#rows')!).getByRole('button', { name: '모두 지우기' })).toBeTruthy();
    await waitFor(() => expect(head()).toContain('전체 건수를 불러오지 못했습니다'));
    expect(head()).not.toContain('0건 중 0건');
    fail = false;
    fireEvent.click(within($('#alh')!).getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(head()).toContain('2건 중 0건'));
    expect($('#rows')?.textContent).toContain('대기 2건이 필터에 가려져 있습니다.');
  });
  it('[TP2205-R2-02][L-5][L-6] 전체 건수를 한 번 받은 뒤 재조회만 실패하면 옛 건수 대신 실패 표시 · 다시 시도, 성공하면 새 건수', async () => {
    const f = fakeAppr(meOf('tda'), qDocs());
    let fail = false;
    const view = renderApp('/approvals', gated(f, () => (fail ? { status: 500, body: { code: 'INTERNAL', message: '불러오지 못했습니다. 잠시 뒤 다시 시도하세요' } } : undefined)), '2026-12-07');
    await waitRows(2);
    await view.go('/approvals?step=final');
    await waitFor(() => expect(head()).toContain('2건 중 1건'));
    // 그사이 대기 문서가 하나 늘었다 — 전체 건수 재조회만 실패
    f.docs.push({ doc: { ...B, id: 'REQ-2026-0099' }, boxes: ['queue'] });
    fail = true;
    await act(async () => void (await view.queryClient.invalidateQueries({ queryKey: ['approvals', 'list'] })));
    await waitFor(() => expect(head()).toContain('전체 건수를 불러오지 못했습니다'));
    expect(head()).not.toContain('2건 중 1건');
    fail = false;
    fireEvent.click(within($('#alh')!).getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(head()).toContain('3건 중 1건'));
    expect(within($('#alh')!).queryByRole('button', { name: '다시 시도' })).toBeNull();
  });
});

describe('단축키', () => {
  it('[TP2205-06][L-9] 한 글자 단축키를 끄면 J · K · A · R가 아무것도 하지 않는다', async () => {
    localStorage.setItem('dbm-single-keys', '0');
    try {
      await open('/approvals', 'tda', daDocs());
      await waitFor(() => expect(loc()).toBe('/approvals?sel=REQ-2026-0016'));
      await waitFor(() => expect($('#btn-apr')).not.toBeNull());
      for (const key of ['j', 'k', 'a', 'r']) fireEvent.keyDown(document.activeElement ?? document.body, { key });
      await act(async () => void (await new Promise((r) => setTimeout(r, 30))));
      expect(loc()).toBe('/approvals?sel=REQ-2026-0016');
      expect($('#mo-apr')).toBeNull();
      expect($('#mo-reject')).toBeNull();
    } finally {
      localStorage.removeItem('dbm-single-keys');
    }
  });
  it('[BH-approvals-035][BH-approvals-036][BH-approvals-037][BH-approvals-038][BH-approvals-157] J · K 이동, A 승인 창, R 반려 창, 입력 칸 · 창 · 조합 키에서는 무시', async () => {
    await open('/approvals', 'tda', daDocs());
    await waitFor(() => expect(loc()).toBe('/approvals?sel=REQ-2026-0016'));
    await waitFor(() => expect($('#btn-apr')).not.toBeNull());
    fireEvent.keyDown(document.body, { key: 'j' });
    await waitFor(() => expect(loc()).toBe('/approvals?sel=REQ-2026-0011'));
    fireEvent.keyDown(document.body, { key: 'k', ctrlKey: true });
    fireEvent.keyDown(document.body, { key: 'k', metaKey: true });
    fireEvent.keyDown(document.body, { key: 'k', isComposing: true });
    // Ctrl+K · Cmd+K는 셸의 전체 검색 창을 연다(BH-_shell-020) — 닫으면 초점이 검색 단추로 간다(목업 app.js gsearchOpen close). 닫고 선택 행으로 돌아가 이어 간다
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    ($('#rows tr[aria-selected="true"]') as HTMLElement | null)?.focus();
    expect(loc()).toBe('/approvals?sel=REQ-2026-0011');
    fireEvent.keyDown($('#f-q')!, { key: 'k' });
    expect(loc()).toBe('/approvals?sel=REQ-2026-0011');
    // 실제 브라우저처럼 포커스가 있는 곳(선택 행)에서 누른다
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'k' });
    await waitFor(() => expect(loc()).toBe('/approvals?sel=REQ-2026-0016'));
    await waitFor(() => expect($('#pn-doc h2')?.textContent).toBe('고객 단어 신청'));
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'a' });
    await waitFor(() => expect($('#mo-apr')).not.toBeNull());
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'r' });
    expect($('#mo-reject')).toBeNull();
    fireEvent.keyDown($('#mo-apr')!, { key: 'Escape' });
    await waitFor(() => expect($('#mo-apr')).toBeNull());
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'r' });
    await waitFor(() => expect($('#mo-reject')).not.toBeNull());
  });
});

describe('상세 패널(PN-21)', () => {
  it('[BH-approvals-045][BH-approvals-046][BH-approvals-050][BH-approvals-052][BH-approvals-053] 머리 · 요약 줄 · 결재선 · 각주 · 탭', async () => {
    await open('/approvals?sel=REQ-2026-0016', 'tda', daDocs());
    await waitFor(() => expect($('#pn-doc h2')?.textContent).toBe('고객 단어 신청'));
    const head = $('#pn-doc .rp-head')!.textContent!;
    expect(head).toContain('REQ-2026-0016사전 신청DA 승인 · 내 차례');
    expect($('.sumline')?.textContent).toContain('내 차례');
    expect($('.sumline')?.textContent).toContain('확인할 항목 2건');
    expect($('.sumline')?.textContent).toContain('6일째 · 기한 넘김');
    expect([...document.querySelectorAll('.al-step b')].map((b) => b.textContent)).toEqual(['신청', 'DA 승인', '내 차례', '최종 승인']);
    expect($('.al-note')?.textContent).toBe('결재선은 신청 당시 설정 기준 — 기관 설정: 사전 신청 최종 승인 사용');
    expect([...document.querySelectorAll('#pn-doc [role=tab]')].map((t) => t.textContent)).toEqual(['항목 2', '검사 결과', '처리 이력 1']);
    expect($('#pn-doc')?.classList.contains('dictw')).toBe(true);
    expect(panelText()).toContain('신청 사유입니다');
  });
  it('[BH-approvals-056][BH-approvals-058][BH-approvals-059][BH-approvals-060][BH-approvals-061] 항목 카드 · 거르기 칩 · 검색 · 개수 줄 · 빈 결과', async () => {
    const C = doc({ id: 'REQ-C', items: [item({ key: 'k1', name: '고객', abbr: 'CUST' }), item({ key: 'k2', name: '주소', op: 'change', itemId: 'W-9', before: { abbr: 'ADR' }, after: { abbr: 'ADDR' } })] });
    await open('/approvals?box=all&sel=REQ-C', 'tda', [{ doc: C, boxes: ['cc'] }, { doc: DONE, boxes: ['cc'] }]);
    await waitFor(() => expect($('#itf-m')?.textContent).toContain('항목 2건 · 신청 순'));
    expect($('[data-key="k1"]')?.textContent).toContain('단어 추가고객');
    expect($('[data-key="k2"]')?.textContent).toContain('영문약어명 ADR → ADDR');
    expect(within($('[data-key="k2"]')!).getByRole('link', { name: 'W-9' }).getAttribute('href')).toBe('/dictionary?sel=W-9');
    fireEvent.click($('[data-itf="chg"]')!);
    await waitFor(() => expect($('#itf-m')?.textContent).toContain('2건 중 1건'));
    fireEvent.change($('#itf-q')!, { target: { value: 'zz' } });
    await waitFor(() => expect($('#itf-empty')?.textContent).toContain('필터에 맞는 항목이 없습니다'));
    fireEvent.keyDown($('#itf-q')!, { key: 'Escape' });
    fireEvent.click($('#itf-m .fchip')!);
    await waitFor(() => expect($('#itf-m')?.textContent).toContain('항목 2건'));
    fireEvent.click($('[data-itf="chg"]')!);
    fireEvent.click($('#rows tr[data-id="REQ-2026-0007"]')!);
    await waitFor(() => expect($('#itf-m')?.textContent).toContain('항목 1건'));
  });
  it('[BH-approvals-039][BH-approvals-040][BH-approvals-042][BH-approvals-043][MD-29] 결재선 밖 문서 주소(404) → 찾을 수 없음 · 신청번호 찾기 · 내 신청으로', async () => {
    const hidden = doc({ id: 'REQ-H' });
    await open('/approvals?doc=REQ-H', 'tda', [{ doc: hidden, boxes: [] }, ...daDocs()]);
    await waitFor(() => expect($('#pn-doc h2')?.textContent).toBe('문서를 찾을 수 없습니다'));
    expect(panelText()).toContain('REQ-H 결재 문서가 없거나 볼 수 없습니다. 신청번호로 다시 찾거나 목록으로 돌아가세요.');
    fireEvent.submit($('#de-f')!);
    expect(document.activeElement?.id).toBe('de-q');
    fireEvent.change($('#de-q')!, { target: { value: 'req-x' } });
    fireEvent.submit($('#de-f')!);
    await waitFor(() => expect($('#de-m')?.textContent).toBe('REQ-X 신청을 찾을 수 없거나 볼 수 없습니다.'));
    fireEvent.change($('#de-q')!, { target: { value: 'req-2026-0020' } });
    fireEvent.submit($('#de-f')!);
    await waitFor(() => expect(loc()).toBe('/approvals?box=mine&sel=REQ-2026-0020'));
    await waitFor(() => expect($('#pn-doc h2')?.textContent).toBe('내가 낸 신청'));
    cleanup();
    await open('/approvals?doc=REQ-H', 'tda', [{ doc: hidden, boxes: [] }, ...daDocs()]);
    await waitFor(() => expect($('#de-list')).not.toBeNull());
    fireEvent.click($('#de-mine')!);
    // 막다른 곳 버튼은 그 상자의 첫 문서를 연다(목업 onBox autoPick — G6F05)
    await waitFor(() => expect(loc()).toBe('/approvals?box=mine&sel=REQ-2026-0020'));
  });
  it('[BH-approvals-044] 닫기(×) → 패널 닫힘 · 선택 풀림', async () => {
    await open('/approvals?box=mine&sel=REQ-2026-0020', 'tda', daDocs());
    await waitFor(() => expect($('#pn-x')).not.toBeNull());
    fireEvent.click($('#pn-x')!);
    await waitFor(() => expect(loc()).toBe('/approvals?box=mine'));
    expect($('#pn-doc')?.classList.contains('open')).toBe(false);
  });
  it('[BH-approvals-092][BH-approvals-099] 신청자 — 진행 중 문서에 회수(actions.withdraw), 결재 버튼 없음 · 이유 문구', async () => {
    const m = doc({ id: 'REQ-M', req: 'tmod', actions: { approve: false, reject: false, rejectItems: false, withdraw: true } });
    await open('/approvals?sel=REQ-M', 'tmod', [{ doc: m, boxes: ['mine'] }]);
    await waitFor(() => expect($('#btn-wd')).not.toBeNull());
    expect($('#btn-apr')).toBeNull();
    expect($('#foot-note')?.textContent).toBe('지금은 DA 차례입니다 · 내 역할로는 조회만 가능');
    expect($('.rp-foot')?.textContent).toContain('신청자로서');
  });
  it('[BH-approvals-097][BH-approvals-084][MD-23] 완료 문서 — 완료 문구 · 검사 결과 탭 반영 안내 · 처리 이력 라벨', async () => {
    await open('/approvals?box=cc&sel=REQ-2026-0007', 'taud', [{ doc: DONE, boxes: ['cc'] }]);
    await waitFor(() => expect($('#foot-note')?.textContent).toContain('완료 · '));
    expect($('#foot-note')?.textContent).toContain('시험 기관 담당자');
    fireEvent.click(screen.getByRole('tab', { name: '검사 결과' }));
    expect(panelText()).toContain('최종 승인 때 검사를 통과해 반영했습니다. 반영 1건.');
    fireEvent.click(screen.getByRole('tab', { name: /처리 이력/ }));
    const rows = [...document.querySelectorAll('#pn-doc [role=tabpanel] tr')].map((r) => r.children[2]?.textContent);
    // 최종 단계 승인 = 목업 approvals.html 905줄 `${stepRole} 승인` · STEP_ROLE.final ‘기관 담당자’(F-1465)
    expect(rows).toEqual(['신청', 'DA 승인', '기관 담당자 승인']);
  });
  it('[BH-approvals-100] 반려된 내 신청 — 보완해서 다시 신청(/dictionary?redo=)', async () => {
    const r = doc({ id: 'REQ-R', step: 'rejected', req: 'tmod', history: [hist({ act: 'reject', step: 'da', why: '보완' })] });
    await open('/approvals?sel=REQ-R', 'tmod', [{ doc: r, boxes: ['mine'] }]);
    const a = await screen.findByRole('link', { name: '보완해서 다시 신청' });
    expect(a.getAttribute('href')).toBe('/dictionary?redo=REQ-R');
    expect(panelText()).toContain('새 신청번호로 만들어집니다');
    expect([...document.querySelectorAll('.al-step')].map((s) => s.className)).toEqual(['al-step done', 'al-step rej', 'al-step skip']);
  });
});

describe('처리 — 승인 · 자기 승인 · 반려 · 회수', () => {
  it('[BH-approvals-101][BH-approvals-117][BH-approvals-131][MD-20] DA 승인 — 창 요약 · If-Match rev · 최종 단계로 · 대기함 다음 문서', async () => {
    const { f } = await open('/approvals', 'tda', daDocs());
    await waitFor(() => expect($('#btn-apr')?.textContent).toBe('승인'));
    fireEvent.click($('#btn-apr')!);
    await waitFor(() => expect($('#apr-sum')?.textContent).toContain('승인하면 다음 단계 ‘최종 승인’(기관 담당자)로 넘어갑니다.'));
    await waitFor(() => expect(document.activeElement?.tagName).toBe('H3'));
    fireEvent.change($('#apr-note')!, { target: { value: '좋습니다' } });
    fireEvent.click(within($('#mo-apr')!).getByRole('button', { name: '승인' }));
    await waitFor(() => expect(sentOf(f, 'POST', '/api/v1/approvals/REQ-2026-0016/approve').length).toBe(1));
    const s = sentOf(f, 'POST', '/api/v1/approvals/REQ-2026-0016/approve')[0]!;
    expect(s.headers.get('if-match')).toBe('1');
    expect(s.body).toEqual({ why: '좋습니다', step: 'da' });
    await screen.findByText('DA 승인. 최종 승인 담당자에게 알렸습니다 · 다음 문서(REQ-2026-0011)를 열었습니다');
    await waitFor(() => expect(loc()).toBe('/approvals?sel=REQ-2026-0011'));
    await waitRows(1);
  });
  it('[BH-approvals-120] 최종 승인(owner) → 완료 · 사전 반영 문구 · 대기함을 모두 처리', async () => {
    const F = doc({ id: 'REQ-2026-0010', step: 'final', myTurn: true, actions: { approve: true, reject: true, rejectItems: true, withdraw: false }, history: [hist({ act: 'approve', step: 'da' })] });
    const { f } = await open('/approvals', 'town', [{ doc: F, boxes: ['queue'] }]);
    await waitFor(() => expect($('#btn-apr')).not.toBeNull());
    fireEvent.click($('#btn-apr')!);
    await waitFor(() => expect($('#apr-sum')?.textContent).toContain('승인하면 사전에 반영되고 각 항목의 버전이 올라갑니다.'));
    fireEvent.click(within($('#mo-apr')!).getByRole('button', { name: '승인' }));
    await screen.findByText('최종 승인. 사전에 2건 반영 · 항목 버전이 올라갔습니다(제정차수는 DA 공표 때만) · 대기함을 모두 처리했습니다');
    expect(f.docs[0]!.doc.step).toBe('done');
  });
  it('[BH-approvals-101][S-25] 대기함 승인 — 알린 사람 n명 / 0명이면 멈춤 문구가 danger(role=alert)로 대기함 꼬리와 함께(목업 917 · 953줄)', async () => {
    const D = (id: string, n: number) => doc({ id, step: 'da', myTurn: true, actions: { approve: true, reject: true, rejectItems: true, withdraw: false }, stepApprovers: n });
    await open('/approvals', 'tda', [{ doc: D('REQ-Z', 0), boxes: ['queue'] }]);
    await waitFor(() => expect($('#btn-apr')).not.toBeNull());
    fireEvent.click($('#btn-apr')!);
    fireEvent.click(within($('#mo-apr')!).getByRole('button', { name: '승인' }));
    const t = await screen.findByText('DA 승인. 이 시스템을 맡은 최종 승인자가 없어 결재가 멈춰 있습니다 — Admin에게 담당 지정을 요청하세요 · 대기함을 모두 처리했습니다');
    expect(t.closest('.toast')?.getAttribute('role')).toBe('alert');
  });
  it('[BH-approvals-093][BH-approvals-105][BH-approvals-106][BH-approvals-107][MD-25][R-02] 자기 승인 — 창 · 사유 필수 · 최종 승인 단계가 붙음', async () => {
    const S = doc({ id: 'REQ-S', req: 'tmulti', reqName: '시험 겸임', myTurn: true, line: { policyVer: 1, steps: ['da'], systemCode: null }, actions: { approve: true, reject: true, rejectItems: true, withdraw: true } });
    const { f } = await open('/approvals?box=mine&sel=REQ-S', 'tmulti', [{ doc: S, boxes: ['queue', 'mine'] }], { selfAppr: true });
    await waitFor(() => expect($('#btn-apr')?.textContent).toBe('자기 승인'));
    fireEvent.click($('#btn-apr')!);
    await waitFor(() => expect($('#mo-self')).not.toBeNull());
    expect($('#self-step')?.textContent).toBe('REQ-S · DA');
    expect(document.activeElement?.id).toBe('self-why');
    const ok = within($('#mo-self')!).getByRole('button', { name: '사유 남기고 승인' });
    expect(ok.getAttribute('aria-disabled')).toBe('true');
    expect($('#mo-self')?.textContent).toContain('사유를 입력해야 합니다');
    fireEvent.change($('#self-why')!, { target: { value: '   ' } });
    fireEvent.click(ok);
    expect(sentOf(f, 'POST', '/api/v1/approvals/REQ-S/approve').length).toBe(0);
    fireEvent.change($('#self-why')!, { target: { value: '급한 반영' } });
    expect(ok.getAttribute('aria-disabled')).toBeNull();
    fireEvent.click(ok);
    await screen.findByText('DA 승인. 최종 승인 담당자에게 알렸습니다');
    expect(sentOf(f, 'POST', '/api/v1/approvals/REQ-S/approve')[0]!.body).toEqual({ why: '급한 반영', step: 'da' });
    await waitFor(() => expect($('.al-step .badge')?.textContent).toContain('자기 승인'));
    expect([...document.querySelectorAll('.al-step b')].map((b) => b.textContent)).toContain('최종 승인');
  });
  it('[BH-approvals-108][BH-approvals-109] 자기 승인 403 → 서버 자기 승인 문구 그대로 · 상세 다시 받음', async () => {
    const S = doc({ id: 'REQ-S', req: 'tmulti', myTurn: true, actions: { approve: true, reject: true, rejectItems: true, withdraw: true } });
    const { f } = await open('/approvals?box=mine&sel=REQ-S', 'tmulti', [{ doc: S, boxes: ['mine'] }]);
    const t = '자기 승인이 비허용으로 바뀌었습니다 — 승인하지 않았습니다. 같은 단계의 다른 결재자가 승인합니다';
    f.queue.approve = [{ status: 403, body: { code: 'FORBIDDEN', message: t } }];
    await waitFor(() => expect($('#btn-apr')).not.toBeNull());
    fireEvent.click($('#btn-apr')!);
    fireEvent.change($('#self-why')!, { target: { value: '사유' } });
    fireEvent.click(within($('#mo-self')!).getByRole('button', { name: '사유 남기고 승인' }));
    await screen.findByText(t);
    expect(sentOf(f, 'GET', '/api/v1/approvals/REQ-S').length).toBeGreaterThanOrEqual(2);
  });
  it('[BH-approvals-125][BH-approvals-126][BH-approvals-127][BH-approvals-104] 반려 — 창 · 의견 필수 · 취소는 연 버튼으로 · 반려 실행', async () => {
    const { f } = await open('/approvals?box=all&sel=REQ-2026-0016', 'tda', daDocs());
    const rb = await screen.findByRole('button', { name: '반려' });
    rb.focus();
    fireEvent.click(rb);
    await waitFor(() => expect($('#mo-reject h3')?.textContent).toBe('반려 · REQ-2026-0016'));
    expect($('#mo-reject')?.textContent).toContain('반려 의견을 입력해야 합니다');
    fireEvent.click(within($('#mo-reject')!).getByRole('button', { name: '취소' }));
    await waitFor(() => expect($('#mo-reject')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(rb));
    fireEvent.click(rb);
    fireEvent.change($('#rej-why')!, { target: { value: '약어 확인 필요' } });
    fireEvent.click(within($('#mo-reject')!).getByRole('button', { name: '반려' }));
    await screen.findByText(/^반려했습니다[.] 신청자에게 의견과 함께 알렸습니다/);
    expect(sentOf(f, 'POST', '/api/v1/approvals/REQ-2026-0016/reject')[0]!.body).toEqual({ why: '약어 확인 필요', step: 'da' });
    await waitFor(() => expect($('#foot-note')?.textContent).toBe('반려됨. 더 처리할 일이 없습니다'));
  });
  it('[BH-approvals-062][BH-approvals-063][BH-approvals-064][BH-approvals-065][BH-approvals-066][BH-approvals-067][BH-approvals-123][MD-28] 항목 반려 표시 → 승인 때 reject-items 먼저(rev 이어서) · 버튼 문구', async () => {
    const { f } = await open('/approvals?box=all&sel=REQ-2026-0016', 'tda', daDocs());
    await waitFor(() => expect($('[data-rej="k1"]')).not.toBeNull());
    expect(panelText()).toContain('일부 항목만 문제가 있으면 항목마다 [이 항목 반려]로 빼고 나머지를 승인할 수 있습니다.');
    fireEvent.click($('[data-rej="k1"]')!);
    await waitFor(() => expect(document.activeElement?.id).toBe('rej-in'));
    fireEvent.keyDown($('#rej-in')!, { key: 'Escape' });
    await waitFor(() => expect($('#rej-in')).toBeNull());
    fireEvent.click($('[data-rej="k2"]')!);
    fireEvent.keyDown($('#rej-in')!, { key: 'Enter' });
    await screen.findByText('반려 사유를 입력해야 합니다');
    fireEvent.change($('#rej-in')!, { target: { value: '중복 용어' } });
    fireEvent.keyDown($('#rej-in')!, { key: 'Enter' });
    await waitFor(() => expect($('[data-unrej="k2"]')).not.toBeNull());
    expect($('[data-key="k2"]')?.textContent).toContain('반려 표시 중복 용어');
    expect($('#btn-apr')?.textContent).toBe('1건 승인 · 1건 반려');
    expect(screen.getByRole('button', { name: '문서 전체 반려' })).toBeTruthy();
    expect(JSON.parse(sessionStorage.getItem('apr-marks:tda:REQ-2026-0016:da')!).m).toEqual({ k2: '중복 용어' });
    fireEvent.click($('#btn-apr')!);
    await waitFor(() => expect($('#apr-sum')?.textContent).toContain('항목 1건 반려 — 반영하지 않고 신청자(시험 모델러(외주)) 바구니로 돌려보냅니다.'));
    fireEvent.click(within($('#mo-apr')!).getByRole('button', { name: '승인' }));
    await waitFor(() => expect(sentOf(f, 'POST', '/api/v1/approvals/REQ-2026-0016/approve').length).toBe(1));
    const ri = sentOf(f, 'POST', '/api/v1/approvals/REQ-2026-0016/reject-items')[0]!;
    const apOp = (sentOf(f, 'POST', '/api/v1/approvals/REQ-2026-0016/approve')[0]!.body as { opId?: string }).opId;
    // 반려 표시 + 승인 = 한 처리 — 같은 처리 id(opId · 004 수정 2)
    expect(apOp).toMatch(/^[0-9a-f-]{36}$/);
    expect(ri.body).toEqual({ items: ['k2'], why: '중복 용어', step: 'da', opId: apOp });
    expect(ri.headers.get('if-match')).toBe('1');
    expect(sentOf(f, 'POST', '/api/v1/approvals/REQ-2026-0016/approve')[0]!.headers.get('if-match')).toBe('2');
    // 다른 신청자의 문서 — 결재자 브라우저에서는 바구니로 돌려보내지 않는다(문구도 없음, G6F05 수정 1)
    await screen.findByText('DA 승인. 최종 승인 담당자에게 알렸습니다 · 항목 1건 반려');
    expect(sessionStorage.getItem('apr-marks:tda:REQ-2026-0016:da')).toBeNull();
  });
  it('[BH-approvals-067][BH-approvals-068][BH-approvals-069][BH-approvals-070] 반려 취소 · 의존 경고 · 함께 반려 · 그대로 둠', async () => {
    await open('/approvals?box=all&sel=REQ-2026-0016', 'tda', daDocs());
    await waitFor(() => expect($('[data-rej="k1"]')).not.toBeNull());
    fireEvent.click($('[data-rej="k1"]')!);
    fireEvent.change($('#rej-in')!, { target: { value: '표준 아님' } });
    fireEvent.click($('[data-rej-ok="k1"]')!);
    await waitFor(() => expect($('.dep-ban')?.textContent).toContain('이 단어에 기대는 1건(고객번호) — 함께 반려하지 않으면 승인 재검사에서 걸립니다'));
    expect($('#dep-warn')?.textContent).toContain('의존 미처리 1');
    await waitFor(() => expect(document.activeElement?.getAttribute('data-dep-rej')).toBe('k1'));
    fireEvent.click($('[data-dep-keep="k1"]')!);
    await waitFor(() => expect($('.dep-ban')).toBeNull());
    expect($('#dep-warn')).toBeNull();
    fireEvent.click($('[data-unrej="k1"]')!);
    await waitFor(() => expect(document.activeElement?.getAttribute('data-rej')).toBe('k1'));
    fireEvent.click($('[data-rej="k1"]')!);
    fireEvent.change($('#rej-in')!, { target: { value: '표준 아님' } });
    fireEvent.click($('[data-rej-ok="k1"]')!);
    await waitFor(() => expect($('[data-dep-rej="k1"]')).not.toBeNull());
    fireEvent.click($('[data-dep-rej="k1"]')!);
    await screen.findByText('‘고객’에 기대는 1건(고객번호)을 함께 반려 표시했습니다');
    expect($('[data-key="k2"]')?.textContent).toContain('‘고객’ 반려에 따름 — 표준 아님');
  });
  it('[BH-approvals-096][BH-approvals-116] 모든 항목 반려 표시 → 문서 반려(항목 사유가 의견에 미리 채워짐)', async () => {
    const { f } = await open('/approvals?box=all&sel=REQ-2026-0016', 'tda', daDocs());
    await waitFor(() => expect($('[data-rej="k1"]')).not.toBeNull());
    for (const [k, w] of [
      ['k1', '가'],
      ['k2', '나'],
    ]) {
      fireEvent.click($(`[data-rej="${k}"]`)!);
      fireEvent.change($('#rej-in')!, { target: { value: w } });
      fireEvent.keyDown($('#rej-in')!, { key: 'Enter' });
      await waitFor(() => expect($(`[data-unrej="${k}"]`)).not.toBeNull());
    }
    expect($('.rp-foot')?.textContent).toContain('모든 항목을 반려해 문서 반려로 처리합니다');
    expect($('#btn-apr')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '문서 반려 (항목 2건)' }));
    await waitFor(() => expect(($('#rej-why') as HTMLTextAreaElement).value).toBe('항목 전체 반려 — 고객: 가 · 고객번호: 나'));
    fireEvent.click(within($('#mo-reject')!).getByRole('button', { name: '반려' }));
    await waitFor(() => expect(sentOf(f, 'POST', '/api/v1/approvals/REQ-2026-0016/reject').length).toBe(1));
  });
  it('[BH-approvals-072][BH-approvals-073] 같은 탭 새로고침 뒤 남은 표시 — 이어서 · 지우기', async () => {
    sessionStorage.setItem('apr-marks:tda:REQ-2026-0016:da', JSON.stringify({ m: { k1: '남은 사유' }, keep: {} }));
    await open('/approvals?box=all&sel=REQ-2026-0016', 'tda', daDocs());
    await waitFor(() => expect(panelText()).toContain('이 문서에 저장되지 않은 반려 표시 1건이 남아 있습니다 (고객).'));
    fireEvent.click($('#mk-resume')!);
    await screen.findByText('반려 표시 1건을 이어서 처리합니다');
    expect($('[data-unrej="k1"]')).not.toBeNull();
    cleanup();
    sessionStorage.setItem('apr-marks:tda:REQ-2026-0016:da', JSON.stringify({ m: { k1: '남은 사유' }, keep: {} }));
    await open('/approvals?box=all&sel=REQ-2026-0016', 'tda', daDocs());
    await waitFor(() => expect($('#mk-clear')).not.toBeNull());
    fireEvent.click($('#mk-clear')!);
    await screen.findByText('남아 있던 반려 표시를 지웠습니다');
    expect(sessionStorage.getItem('apr-marks:tda:REQ-2026-0016:da')).toBeNull();
    cleanup();
    sessionStorage.setItem('apr-marks:tda:REQ-2026-0016:da', JSON.stringify({ m: { k1: '남은 사유' }, keep: {} }));
    await open('/approvals?box=all&sel=REQ-2026-0016', 'tda', daDocs());
    await waitFor(() => expect($('#mk-resume')).not.toBeNull());
    fireEvent.click($('[data-rej="k2"]')!);
    fireEvent.change($('#rej-in')!, { target: { value: '새 사유' } });
    fireEvent.keyDown($('#rej-in')!, { key: 'Enter' });
    await waitFor(() => expect(JSON.parse(sessionStorage.getItem('apr-marks:tda:REQ-2026-0016:da')!).m).toEqual({ k1: '남은 사유', k2: '새 사유' }));
  });
  it('[BH-approvals-128][BH-approvals-129][MD-21] 회수 — 신청자 · 사유 필수 · 회수됨', async () => {
    const m = doc({ id: 'REQ-M', req: 'tmod', actions: { approve: false, reject: false, rejectItems: false, withdraw: true } });
    const { f } = await open('/approvals?sel=REQ-M', 'tmod', [{ doc: m, boxes: ['mine'] }]);
    fireEvent.click(await screen.findByRole('button', { name: '회수' }));
    await waitFor(() => expect($('#mo-wd h3')?.textContent).toBe('회수 · REQ-M'));
    expect($('#mo-wd')?.textContent).toContain('회수하면 결재가 취소되고, 모델 확정이면 업무 영역 잠금이 풀려 다시 편집할 수 있습니다.');
    expect(document.activeElement?.id).toBe('wd-why');
    fireEvent.change($('#wd-why')!, { target: { value: '다시 쓰겠습니다' } });
    fireEvent.click(within($('#mo-wd')!).getByRole('button', { name: '회수' }));
    await screen.findByText('회수했습니다');
    expect(sentOf(f, 'POST', '/api/v1/approvals/REQ-M/withdraw')[0]!.body).toEqual({ why: '다시 쓰겠습니다' });
    await waitFor(() => expect(screen.getByRole('link', { name: '보완해서 다시 신청' })).toBeTruthy());
  });
  it('[BH-approvals-130] 회수 403 → 신청자만 회수할 수 있습니다', async () => {
    const m = doc({ id: 'REQ-M', req: 'tmod', actions: { approve: false, reject: false, rejectItems: false, withdraw: true } });
    const { f } = await open('/approvals?sel=REQ-M', 'tmod', [{ doc: m, boxes: ['mine'] }]);
    f.queue.withdraw = [FORBIDDEN];
    fireEvent.click(await screen.findByRole('button', { name: '회수' }));
    fireEvent.change($('#wd-why')!, { target: { value: '사유' } });
    fireEvent.click(within($('#mo-wd')!).getByRole('button', { name: '회수' }));
    await screen.findByText('신청자만 회수할 수 있습니다');
  });
  it('[BH-approvals-110][MD-20] 같은 문서를 다른 탭에서 먼저 처리(409 rev) → 지금 단계로 알리고 상세를 다시 받음', async () => {
    const { f } = await open('/approvals?box=all&sel=REQ-2026-0016', 'tda', daDocs());
    await waitFor(() => expect($('#btn-apr')).not.toBeNull());
    // 다른 탭에서 승인됨 — 서버 문서는 최종 단계 · rev 2
    Object.assign(f.docs[0]!.doc, { step: 'final', rev: 2, myTurn: false, actions: { approve: false, reject: false, rejectItems: false, withdraw: false } });
    fireEvent.click($('#btn-apr')!);
    fireEvent.click(within($('#mo-apr')!).getByRole('button', { name: '승인' }));
    await screen.findByText('REQ-2026-0016의 상태가 바뀌어 처리하지 않았습니다(지금 최종 승인). 최신 상태를 다시 확인하세요');
    await waitFor(() => expect($('#btn-apr')).toBeNull());
    expect($('#foot-note')?.textContent).toBe('지금은 기관 담당자 차례입니다 · 내 역할로는 조회만 가능');
  });
  it('[BH-approvals-110] 처리 중 문서가 사라짐(404) → 지금 없음 · 찾을 수 없음 패널', async () => {
    const { f } = await open('/approvals?box=all&sel=REQ-2026-0016', 'tda', daDocs());
    await waitFor(() => expect($('[data-open="mo-reject"]')).not.toBeNull());
    f.docs[0]!.boxes = [];
    f.queue.reject = [NOT_FOUND];
    fireEvent.click($('[data-open="mo-reject"]')!);
    fireEvent.change($('#rej-why')!, { target: { value: '의견' } });
    fireEvent.click(within($('#mo-reject')!).getByRole('button', { name: '반려' }));
    await screen.findByText('REQ-2026-0016의 상태가 바뀌어 처리하지 않았습니다(지금 없음). 최신 상태를 다시 확인하세요');
    await waitFor(() => expect($('#pn-doc h2')?.textContent).toBe('문서를 찾을 수 없습니다'));
  });
  it('[BH-approvals-115] 재검사 실패(409 detail.recheck) · 네트워크 실패', async () => {
    const { f } = await open('/approvals?box=all&sel=REQ-2026-0016', 'tda', daDocs());
    await waitFor(() => expect($('#btn-apr')).not.toBeNull());
    f.queue.approve = [{ status: 409, body: { code: 'CONFLICT_STATE', message: 'x', detail: { recheck: [{ name: '고객' }] } } }, 'network'];
    fireEvent.click($('#btn-apr')!);
    fireEvent.click(within($('#mo-apr')!).getByRole('button', { name: '승인' }));
    await screen.findByText('재검사 실패 1건. 사전에 반영하지 않았습니다. [검사 결과] 탭과 이력을 확인하고 반려하세요');
    fireEvent.click($('#btn-apr')!);
    fireEvent.click(within($('#mo-apr')!).getByRole('button', { name: '승인' }));
    await screen.findByText(/^승인하지 않았습니다\./);
    void STALE;
  });
  it('[SC-20] 처리 중 세션 만료(401) → 로그인으로', async () => {
    const { f } = await open('/approvals?box=all&sel=REQ-2026-0016', 'tda', daDocs());
    await waitFor(() => expect($('#btn-apr')).not.toBeNull());
    f.queue.approve = [{ status: 401, body: { code: 'SESSION_EXPIRED', message: '로그인하지 않았습니다. 세션이 끝났습니다. 다시 로그인하세요' } }];
    fireEvent.click($('#btn-apr')!);
    fireEvent.click(within($('#mo-apr')!).getByRole('button', { name: '승인' }));
    await waitFor(() => expect(loc().startsWith('/login')).toBe(true));
  });
});

describe('수정 1 — 처리 대상 고정 · 항목 반려 반영 · 초안 계정 분리', () => {
  it('[TP2205-03] 반려 창을 연 채 뒤로 가기로 다른 문서가 선택되면 창을 닫고 그 문서로 보내지 않는다', async () => {
    const { f, view } = await open('/approvals?box=all&sel=REQ-2026-0011', 'tda', daDocs());
    await waitFor(() => expect($('#pn-doc h2')?.textContent).toBe('계좌 용어'));
    fireEvent.click(screen.getByRole('button', { name: /대기함/ }));
    await waitFor(() => expect(loc()).toBe('/approvals?sel=REQ-2026-0016'));
    await waitFor(() => expect($('#pn-doc h2')?.textContent).toBe('고객 단어 신청'));
    fireEvent.click(await screen.findByRole('button', { name: '반려' }));
    await waitFor(() => expect($('#mo-reject h3')?.textContent).toBe('반려 · REQ-2026-0016'));
    fireEvent.change($('#rej-why')!, { target: { value: '약어 확인 필요' } });
    act(() => void view.go(-1));
    await waitFor(() => expect(loc()).toBe('/approvals?box=all&sel=REQ-2026-0011'));
    await waitFor(() => expect($('#pn-doc h2')?.textContent).toBe('계좌 용어'));
    const m = $('#mo-reject');
    if (m) fireEvent.click(within(m).getByRole('button', { name: '반려' }));
    await act(async () => void (await new Promise((r) => setTimeout(r, 30))));
    expect($('#mo-reject')).toBeNull();
    expect(sentOf(f, 'POST', '/api/v1/approvals/REQ-2026-0011/reject').length).toBe(0);
    expect(sentOf(f, 'POST', '/api/v1/approvals/REQ-2026-0016/reject').length).toBe(0);
  });
  it('[TP2205-02] 항목 반려 성공 뒤 승인이 5xx로 실패 → 상세를 다시 받아 확정된 반려를 보이고, 다음 승인은 새 rev로', async () => {
    const { f } = await open('/approvals?box=all&sel=REQ-2026-0016', 'tda', daDocs());
    await waitFor(() => expect($('[data-rej="k2"]')).not.toBeNull());
    fireEvent.click($('[data-rej="k2"]')!);
    fireEvent.change($('#rej-in')!, { target: { value: '중복 용어' } });
    fireEvent.keyDown($('#rej-in')!, { key: 'Enter' });
    await waitFor(() => expect($('#btn-apr')?.textContent).toBe('1건 승인 · 1건 반려'));
    f.queue.approve = [{ status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } }];
    const gets = sentOf(f, 'GET', '/api/v1/approvals/REQ-2026-0016').length;
    fireEvent.click($('#btn-apr')!);
    fireEvent.click(within($('#mo-apr')!).getByRole('button', { name: '승인' }));
    await screen.findByText(/^승인하지 않았습니다\./);
    expect(sentOf(f, 'POST', '/api/v1/approvals/REQ-2026-0016/reject-items').length).toBe(1);
    await waitFor(() => expect(sentOf(f, 'GET', '/api/v1/approvals/REQ-2026-0016').length).toBeGreaterThan(gets));
    // 확정된 반려 — 더는 고칠 수 있는 표시가 아니고 버튼도 남은 초안 없이
    await waitFor(() => expect($('#btn-apr')?.textContent).toBe('승인'));
    expect($('[data-unrej="k2"]')).toBeNull();
    expect(sessionStorage.getItem('apr-marks:tda:REQ-2026-0016:da')).toBeNull();
    fireEvent.click($('#btn-apr')!);
    fireEvent.click(within($('#mo-apr')!).getByRole('button', { name: '승인' }));
    await waitFor(() => expect(sentOf(f, 'POST', '/api/v1/approvals/REQ-2026-0016/approve').length).toBe(2));
    expect(sentOf(f, 'POST', '/api/v1/approvals/REQ-2026-0016/reject-items').length).toBe(1);
    expect(sentOf(f, 'POST', '/api/v1/approvals/REQ-2026-0016/approve')[1]!.headers.get('if-match')).toBe('2');
  });
  it('[TP2205-02] 두 사유 묶음 중 첫 항목 반려 성공 → 둘째 실패(400) — 첫 반려는 확정, 둘째 초안은 남고 다음 시도는 새 rev로', async () => {
    const T = doc({ id: 'REQ-2026-0030', title: '세 항목', myTurn: true, actions: { ...DECIDE }, items: [item({ key: 'k1', name: '가' }), item({ key: 'k2', name: '나', seq: 2 }), item({ key: 'k3', name: '다', seq: 3 })] });
    const { f } = await open('/approvals?box=all&sel=REQ-2026-0030', 'tda', [{ doc: T, boxes: ['queue'] }]);
    const mark = async (k: string, why: string) => {
      await waitFor(() => expect($(`[data-rej="${k}"]`)).not.toBeNull());
      fireEvent.click($(`[data-rej="${k}"]`)!);
      fireEvent.change($('#rej-in')!, { target: { value: why } });
      fireEvent.keyDown($('#rej-in')!, { key: 'Enter' });
      await waitFor(() => expect($(`[data-unrej="${k}"]`)).not.toBeNull());
    };
    await mark('k1', '사유 하나');
    await mark('k2', '사유 둘');
    await waitFor(() => expect($('#btn-apr')?.textContent).toBe('1건 승인 · 2건 반려'));
    // 첫 묶음은 가짜 서버가 처리(차례 응답 없음), 둘째 묶음은 400
    f.queue.rejectItems = [undefined as never, { status: 400, body: { code: 'VALIDATION_FORMAT', message: 'x' } }];
    fireEvent.click($('#btn-apr')!);
    fireEvent.click(within($('#mo-apr')!).getByRole('button', { name: '승인' }));
    await screen.findByText(/^항목을 반려하지 않았습니다./);
    expect(sentOf(f, 'POST', '/api/v1/approvals/REQ-2026-0030/reject-items').length).toBe(2);
    await waitFor(() => expect($('[data-unrej="k1"]')).toBeNull());
    expect($('[data-unrej="k2"]')).not.toBeNull();
    expect($('#btn-apr')?.textContent).toBe('1건 승인 · 1건 반려');
    expect(JSON.parse(sessionStorage.getItem('apr-marks:tda:REQ-2026-0030:da')!).m).toEqual({ k2: '사유 둘' });
    fireEvent.click($('#btn-apr')!);
    fireEvent.click(within($('#mo-apr')!).getByRole('button', { name: '승인' }));
    await waitFor(() => expect(sentOf(f, 'POST', '/api/v1/approvals/REQ-2026-0030/approve').length).toBe(1));
    const ri = sentOf(f, 'POST', '/api/v1/approvals/REQ-2026-0030/reject-items');
    expect(ri.length).toBe(3);
    // 다시 시도는 새 처리 — 승인과 같은 새 처리 id(앞 시도의 반려 성공은 따로 끝난 반려)
    const op2 = (sentOf(f, 'POST', '/api/v1/approvals/REQ-2026-0030/approve')[0]!.body as { opId?: string }).opId;
    expect(ri[2]!.body).toEqual({ items: ['k2'], why: '사유 둘', step: 'da', opId: op2 });
    expect(op2).not.toBe((ri[0]!.body as { opId?: string }).opId);
    expect(ri[2]!.headers.get('if-match')).toBe('2');
    expect(sentOf(f, 'POST', '/api/v1/approvals/REQ-2026-0030/approve')[0]!.headers.get('if-match')).toBe('3');
  });
  it('[TP2205-08] 같은 탭에서 계정을 바꾸면 앞 계정의 반려 초안이 보이지 않는다', async () => {
    sessionStorage.setItem('apr-marks:tother:REQ-2026-0016:da', JSON.stringify({ m: { k1: '앞 계정 사유' }, keep: {} }));
    await open('/approvals?box=all&sel=REQ-2026-0016', 'tda', daDocs());
    await waitFor(() => expect($('[data-rej="k1"]')).not.toBeNull());
    expect(panelText()).not.toContain('저장되지 않은 반려 표시');
    expect($('[data-unrej="k1"]')).toBeNull();
    expect($('#mk-resume')).toBeNull();
  });
});

describe('새 신청 띠', () => {
  it('[BH-approvals-010] 내가 1단계를 처리할 수 있는 내 신청 → 띠 · 대기함', async () => {
    const S = doc({ id: 'REQ-N', title: '새 단어', req: 'tmulti', myTurn: true, actions: { ...DECIDE, withdraw: true } });
    await open('/approvals?new=1&doc=REQ-N', 'tmulti', [{ doc: S, boxes: ['queue', 'mine'] }], { selfAppr: true });
    await waitFor(() => expect($('#new-banner')?.textContent).toBe('REQ-N 신청됨. 새 단어. 1단계를 내가 처리할 수 있어 바로 대기함에 들어왔습니다. 직접 승인하면 ‘자기 승인’으로 남습니다.'));
    await waitFor(() => expect(loc()).toBe('/approvals?sel=REQ-N'));
    expect(boxBtns()[0]![2]).toBe('true');
  });
  it('[BH-approvals-011][BH-approvals-012] 처리할 수 없으면 내 신청 · dup=1 문구', async () => {
    const S = doc({ id: 'REQ-N', title: '새 단어', req: 'tmod' });
    await open('/approvals?new=1&doc=REQ-N', 'tmod', [{ doc: S, boxes: ['mine'] }]);
    await waitFor(() => expect($('#new-banner')?.textContent).toBe('REQ-N 신청됨. 새 단어. 1단계 담당에게 알렸습니다.'));
    await waitFor(() => expect(loc()).toBe('/approvals?sel=REQ-N'));
    cleanup();
    await open('/approvals?new=1&dup=1&doc=REQ-N', 'tmod', [{ doc: S, boxes: ['mine'] }]);
    await waitFor(() => expect($('#new-banner')?.textContent).toContain('REQ-N 이미 신청돼 있습니다. 새 단어. 같은 내용의 진행 중 신청이 있어 새로 만들지 않았습니다.'));
  });
  it('[BH-approvals-013] 없거나 볼 수 없는 신청 → 빨간 띠', async () => {
    await open('/approvals?new=1&doc=REQ-Z', 'tmod', []);
    await waitFor(() => expect($('#new-banner .banner.danger')?.textContent).toBe('REQ-Z 신청을 찾을 수 없거나 볼 수 없습니다. 신청이 만들어지지 않았을 수 있습니다. 내 신청에서 확인하세요.'));
  });
});

describe('9계정 표 — 상자 · 결재 버튼(서버 actions) · 끝난 문서', () => {
  // 서버(202)가 계정마다 줄 상자 · actions를 정하고, 화면이 그것을 그대로 그리는지 본다(역할 판정은 hasQueue = canUser)
  const live = (o: Partial<Parameters<typeof doc>[0]> = {}) => doc({ id: 'REQ-L', ...o });
  const cases: Array<{ who: string; boxes: string[]; def: string; acts: boolean; foot: string | null }> = [
    { who: 'tmod', boxes: ['mine', 'cc'], def: 'mine', acts: false, foot: '지금은 DA 차례입니다 · 내 역할로는 조회만 가능' },
    // 목업 hasQueue(204줄)는 appr.biz도 대기함으로 센다 — 업무 담당자는 대기함이 있다(사전 문서 업무 검토는 605라 서버가 비워 준다)
    { who: 'tbiz', boxes: ['queue', 'mine', 'cc'], def: 'queue', acts: false, foot: '지금은 DA 차례입니다 · 내 역할로는 조회만 가능' },
    { who: 'tda', boxes: ['queue', 'mine', 'cc', 'stats'], def: 'queue', acts: true, foot: null },
    { who: 'tmulti', boxes: ['queue', 'mine', 'cc', 'stats'], def: 'queue', acts: true, foot: null },
    { who: 'town', boxes: ['queue', 'mine', 'cc', 'confirm', 'stats'], def: 'queue', acts: false, foot: '지금은 DA 차례입니다 · 내 역할로는 조회만 가능' },
    { who: 'taud', boxes: ['mine', 'cc'], def: 'mine', acts: false, foot: '지금은 DA 차례입니다 · 내 역할로는 조회만 가능' },
    { who: 'tadm', boxes: ['mine', 'cc', 'confirm', 'stats'], def: 'mine', acts: false, foot: '지금은 DA 차례입니다 · 내 역할로는 조회만 가능' },
    { who: 'tview', boxes: ['mine', 'cc'], def: 'mine', acts: false, foot: '지금은 DA 차례입니다 · 내 역할로는 조회만 가능' },
    { who: 'tmodin', boxes: ['mine', 'cc'], def: 'mine', acts: false, foot: '지금은 DA 차례입니다 · 내 역할로는 조회만 가능' },
  ];
  for (const c of cases) {
    it(`[R-06][R-07][BH-approvals-030][BH-approvals-092] ${c.who} — 상자 ${c.boxes.join(' · ')} · 기본 ${c.def} · 결재 버튼 ${c.acts ? '보임' : '숨김'}`, async () => {
      const d = live({ myTurn: c.acts, actions: c.acts ? { ...DECIDE } : { approve: false, reject: false, rejectItems: false, withdraw: false } });
      await open('/approvals?box=all&sel=REQ-L', c.who, [{ doc: d, boxes: c.acts ? ['queue'] : ['cc'] }]);
      await waitFor(() => expect($('#pn-doc h2')?.textContent).toBe('제목 REQ-L'));
      expect(boxBtns().map((b) => b[0])).toEqual(c.boxes);
      expect(!!$('#btn-apr')).toBe(c.acts);
      expect(!!$('[data-rej="k1"]')).toBe(c.acts);
      if (c.foot) expect($('#foot-note')?.textContent).toBe(c.foot);
      cleanup();
      await open('/approvals', c.who, []);
      await waitFor(() => expect(boxBtns().find((b) => b[2] === 'true')?.[0]).toBe(c.def));
    });
  }
  it('[BH-approvals-032][R-17] 신청자 · 1단계 승인자인 기관 담당자 — 최종 단계 문서에 버튼 없이 이유', async () => {
    const d = doc({ id: 'REQ-F', step: 'final', req: 'town', history: [hist({ act: 'approve', step: 'da' })] });
    await open('/approvals?box=all&sel=REQ-F', 'town', [{ doc: d, boxes: ['mine'] }]);
    await waitFor(() => expect($('#foot-note')?.textContent).toBe('조회 전용 · 신청자는 최종 승인할 수 없습니다(최종 승인 독립성)'));
    expect($('#btn-apr')).toBeNull();
    act(() => void 0);
  });
});
