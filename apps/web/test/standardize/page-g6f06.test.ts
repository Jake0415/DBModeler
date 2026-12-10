// @vitest-environment jsdom
// 표준 맞추기 화면 보강(T-P2-G6F06) — 사전 기준 문구 · 결재 문서 번호 조회 전용 · 열람 제한 · 처리 칸 링크 · 기록 뒤 체크 · 칩 수 ·
// ⋯ 메뉴 Esc · 바깥 클릭 · [다시 분석] 진행 표시 · 검토 모드 주소 · 모델 트리 선택 · 사용자 바뀜 · 적용 순간 잠김 문구.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderApp } from '../render';
import { meOf } from '../fixtures';
import { area } from '../catalogServer';
import { A1, A2, BASIS, ROWS, countsOf, defaultPreview, fakeStd, row, stdSentOf, type Canned, type FakeStd } from './stdServer';
import { sendTree, bridgeState } from '../../src/shell/treeCmdBus';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const trOf = (id: string) => $(`#rows tr[data-id="${id}"]`)!;
const box = (id: string) => trOf(id).querySelector<HTMLInputElement>('input[type=checkbox]')!;
const toasts = () => $('#toasts')?.textContent ?? '';
const REVIEW = area({ id: 'a4', name: '결재영역', systemCode: 'ERP', version: { ver: 1, state: 'review', baseVer: null, rev: 1, work: null } });

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function open(path: string, who = 'tmodin', setup?: (f: FakeStd) => void, areas = [A1, A2, REVIEW]) {
  const f = fakeStd(meOf(who), { areas });
  setup?.(f);
  renderApp(path, f.responder);
  await waitFor(() => expect($('#chips')).not.toBeNull());
  return f;
}
const rowsReady = () => waitFor(() => expect(document.querySelectorAll('#rows tr[data-id]').length).toBeGreaterThan(0));

describe('문구 · 결재 중', () => {
  it('[BH-standardize-019] 칩 줄 오른쪽 — 사전 기준 현재(제정 N차 + 승인 반영분), 판을 못 읽으면 차수 없이', async () => {
    await open('/standardize?area=a1');
    await waitFor(() => expect($('#analyzed')!.textContent).toMatch(/^분석 .+ · 사전 기준 현재\(제정 8차 \+ 승인 반영분\)$/));
    cleanup();
    await open('/standardize?area=a1', 'tmodin', (f) => (f.editions = null));
    await rowsReady();
    expect($('#analyzed')!.textContent).toMatch(/· 사전 기준 현재\(승인 반영분\)$/);
  });

  it('[BH-standardize-048] 확정 결재 중 — ‘조회 전용 — <문서> 확정 결재 중이라 고칠 수 없습니다.’ · 편집 요소 숨김', async () => {
    await open('/standardize?area=a4', 'tmodin', (f) => (f.versions = { a4: [{ ver: 1, state: 'review', docId: 'REQ-2026-0042', snapshot: { areaId: 'a4' } }] }));
    await waitFor(() => expect($('#ro-band')!.textContent).toContain('조회 전용 — REQ-2026-0042 확정 결재 중이라 고칠 수 없습니다.'));
    await rowsReady();
    expect($('#sd-bar')).toBeNull();
    expect(document.querySelectorAll('#rows input[type=checkbox]').length).toBe(0);
    expect($('#hidden-band')).toBeNull();
  });

  it('[BH-standardize-062] 결재 중 버전을 볼 수 없는 사용자 — 목록을 읽지 않고 열람 제한 띠 + [모델로] · 빈 줄 문구', async () => {
    const f = await open('/standardize?area=a4&audit=1&as=tview', 'tview', (x) => (x.versions = { a4: [{ ver: 1, state: 'review', docId: null, snapshot: null }] }));
    await waitFor(() => expect($('#hidden-band')).not.toBeNull());
    expect($('#hidden-band')!.textContent).toContain('v1은 결재 중이라 신청자와 결재 담당자만 볼 수 있습니다. 표준 맞추기는 작업 중인 버전을 다루므로 보여 줄 내용이 없습니다.');
    expect($('#hidden-band a')!.getAttribute('href')).toBe('/model?area=a4&audit=1&as=tview');
    expect($('#rows')!.textContent).toContain('결재 중인 버전이라 열람이 제한됩니다.');
    expect(document.querySelectorAll('#rows tr[data-id]').length).toBe(0);
    expect(stdSentOf(f, 'list').length).toBe(0);
  });
});

describe('처리 칸 링크', () => {
  it('[BH-standardize-015] 진행 중 신청 문서가 있는 행 — ‘· <문서>’ 링크(approvals?doc=)', async () => {
    await open('/standardize?area=a1', 'tmodin', (f) => (f.rows = ROWS.map((r) => (r.itemId === 'at7' ? { ...r, doc: 'REQ-2026-0016' } : r))));
    await rowsReady();
    const a = trOf('at7').querySelector('a')!;
    expect(a.textContent).toBe('REQ-2026-0016');
    expect(a.getAttribute('href')).toBe('/approvals?doc=REQ-2026-0016');
    expect(trOf('at7').textContent).toContain('· REQ-2026-0016');
    // 처리가 하나뿐인 행 · 처리 없는 행에도
    cleanup();
    await open('/standardize?area=a1', 'tmodin', (f) => (f.rows = [row({ itemId: 'x1', st: 'req', code: 'T-WAIT', s: 'req', actions: [], doc: 'REQ-2026-0017' }), row({ itemId: 'x2', st: 'req', code: 'T-WAIT', s: 'req', actions: ['wait_term'], doc: 'REQ-2026-0018' })]));
    await rowsReady();
    expect(trOf('x1').querySelector('a')!.getAttribute('href')).toBe('/approvals?doc=REQ-2026-0017');
    expect(trOf('x2').querySelector('a')!.getAttribute('href')).toBe('/approvals?doc=REQ-2026-0018');
  });

  it('[BH-standardize-009] 검수 기준 위반 — 처리가 둘 이상이어도 ‘모델에서 이름 고치기’(검토 모드 유지)', async () => {
    await open('/standardize?area=a1&audit=1&as=tmodin', 'tmodin', (f) => (f.rows = [row({ itemId: 'r1', st: 'rule', code: 'P-RULE', s: 'ok', actions: ['keep_ex', 'mark_na'] })]));
    await rowsReady();
    expect(trOf('r1').querySelector('select.sd-proc')).not.toBeNull();
    const a = [...trOf('r1').querySelectorAll('a')].find((x) => x.textContent === '모델에서 이름 고치기')!;
    expect(a.getAttribute('href')).toBe('/model?area=a1&focus=E1&audit=1&as=tmodin');
  });
});

describe('기록 · 메뉴 · 다시 분석', () => {
  it('[BH-standardize-031][BH-standardize-053] 기록하면 그 행은 체크가 풀리고 칩 수가 바뀐다 — 실행 취소 뒤에도 체크는 풀린 채, 두 번째 기록의 실행 취소는 그 건수만', async () => {
    await open('/standardize?area=a1');
    await rowsReady();
    const exN = () => $('#chips .chip[data-filter="ex"] .n')!.textContent;
    const naN = () => $('#chips .chip[data-filter="na"] .n')!.textContent;
    expect(exN()).toBe('1');
    // 기본 체크(사전에 있음 · 신청 중)를 풀고 두 행만 고른다
    fireEvent.click($('#sd-clear')!);
    fireEvent.click(box('at3'));
    fireEvent.click(box('at4'));
    fireEvent.click($('#sd-ex')!);
    fireEvent.change($('#sx-why')!, { target: { value: '외부 연계' } });
    fireEvent.click($('#sx-go')!);
    await waitFor(() => expect(exN()).toBe('3'));
    expect($('#chips .chip[data-filter="todo"] .n')!.textContent).toBe('3');
    expect($('#chips .chip[data-filter="unreg"] .n')!.textContent).toBe('0');
    fireEvent.click(screen.getByRole('button', { name: '실행 취소' }));
    await waitFor(() => expect(toasts()).toContain('2건을 되돌렸습니다'));
    expect(exN()).toBe('1');
    expect(box('at3').checked).toBe(false);
    expect(box('at4').checked).toBe(false);
    // 비대상 — 하나만 골라 기록하고 되돌리면 ‘1건을 되돌렸습니다’
    fireEvent.click(box('at3'));
    fireEvent.click($('#sd-more')!);
    fireEvent.click(screen.getByRole('menuitem', { name: '비대상으로 지정' }));
    fireEvent.change($('#na-why')!, { target: { value: '임시' } });
    fireEvent.click($('#na-go')!);
    await waitFor(() => expect(naN()).toBe('1'));
    const undo = screen.getAllByRole('button', { name: '실행 취소' }).at(-1)!;
    fireEvent.click(undo);
    await waitFor(() => expect(toasts()).toContain('1건을 되돌렸습니다'));
    expect(naN()).toBe('0');
  });

  it('[BH-standardize-032] ⋯ 메뉴 — 고른 행이 없으면 항목 흐리게(누르면 이유) · Esc · 바깥 클릭으로 닫힘', async () => {
    await open('/standardize?area=a1');
    await rowsReady();
    fireEvent.click($('#sd-clear')!);
    fireEvent.click($('#sd-more')!);
    const item = screen.getByRole('menuitem', { name: '비대상으로 지정' });
    expect(item.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(item);
    await waitFor(() => expect(toasts()).toContain('비대상으로 지정할 행을 먼저 고르세요'));
    expect($('#mo-na')).toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menuitem')).toBeNull());
    expect(document.activeElement?.id).toBe('sd-more');
    fireEvent.click($('#sd-more')!);
    expect(screen.getByRole('menuitem')).toBeTruthy();
    fireEvent.mouseDown($('h1')!);
    await waitFor(() => expect(screen.queryByRole('menuitem')).toBeNull());
    // 메뉴 안을 누르면 닫히지 않는다
    fireEvent.click($('#sd-more')!);
    fireEvent.mouseDown(screen.getByRole('menuitem'));
    expect(screen.getByRole('menuitem')).toBeTruthy();
  });

  it('[BH-standardize-004] [다시 분석] — 다시 읽는 동안 aria-busy · loading, 끝나면 풀림', async () => {
    const f = await open('/standardize?area=a1');
    await rowsReady();
    const re = $('#reanalyze')!;
    expect(re.getAttribute('aria-busy')).toBeNull();
    // 다시 읽기 응답을 붙잡아 두었다가 놓는다(응답 내용은 지금 목록 그대로)
    let release!: () => void;
    const gate = new Promise<{ status: number; body: unknown }>((r) => {
      release = () => r({ status: 200, body: { head: { state: 'fresh', basis: BASIS, counts: countsOf(f.rows), builtAt: '2026-12-08T09:12:30Z', stale: false }, items: f.rows, nextCursor: null, import: null } });
    });
    f.stdQueue.list = [gate as unknown as Canned];
    const n = stdSentOf(f, 'list').length;
    fireEvent.click(re);
    await waitFor(() => expect(re.getAttribute('aria-busy')).toBe('true'));
    expect(re.classList.contains('loading')).toBe(true);
    release();
    await waitFor(() => expect(re.getAttribute('aria-busy')).toBeNull());
    expect(re.classList.contains('loading')).toBe(false);
    expect(stdSentOf(f, 'list').length).toBeGreaterThan(n);
  });
});

describe('이동 · 트리', () => {
  it('[BH-standardize-051] 검토 모드(&audit=1&as=) — [모델에서 보기] · [모델로]가 주소를 유지', async () => {
    await open('/standardize?area=a1&e=E1&audit=1&as=tview', 'tview');
    await waitFor(() => expect($('#ctx-back')).not.toBeNull());
    expect($('#ctx-back')!.getAttribute('href')).toBe('/model?area=a1&focus=E1&audit=1&as=tview');
    expect($('#ro-band a.btn')!.getAttribute('href')).toBe('/model?area=a1&focus=E1&audit=1&as=tview');
  });

  it('[BH-standardize-052] 모델 트리에서 엔터티 선택 — 그 엔터티의 보이는 행 강조, 필터에 모두 가려지면 안내 · 행이 없으면 안내', async () => {
    await open('/standardize?area=a1');
    await rowsReady();
    // 모델 화면을 거치지 않았으면 판정 행으로 트리 자료를 올린다(사전 탭은 켜지 않음)
    await waitFor(() => expect(bridgeState().data?.area).toBe('a1'));
    expect(bridgeState().data!.entities.map((e) => e.name)).toEqual(['배송기본', '고객기본', '주문기본']);
    expect(bridgeState().onPage).toBe(false);
    act(() => void sendTree({ type: 'select', area: 'a1', kind: 'entity', id: 'E3' }));
    await waitFor(() => expect(trOf('at7').classList.contains('thl')).toBe(true));
    expect(trOf('at1').classList.contains('thl')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: /^비대상/ }));
    let ok = false;
    act(() => void (ok = sendTree({ type: 'select', area: 'a1', kind: 'entity', id: 'E3' })));
    expect(ok).toBe(true);
    await waitFor(() => expect(toasts()).toContain('이 엔터티의 행 1개가 지금 필터에 가려져 있습니다 — [전체]를 누르세요'));
    act(() => void sendTree({ type: 'select', area: 'a1', kind: 'entity', id: 'E9' }));
    await waitFor(() => expect(toasts()).toContain('이 엔터티는 맞출 항목이 없습니다(미준수 없음)'));
    // 다른 영역 · 보기 선택은 받지 않는다
    expect(sendTree({ type: 'select', area: 'a2', kind: 'entity', id: 'E3' })).toBe(false);
    expect(sendTree({ type: 'select', area: 'a1', kind: 'view', id: null, view: 'v1' })).toBe(false);
  });
});

describe('적용 직전 확인', () => {
  async function openApply(f?: (x: FakeStd) => void) {
    const fake = await open('/standardize?area=a1', 'tmodin', f);
    await rowsReady();
    fireEvent.click($('#sd-apply')!);
    await waitFor(() => expect($('#mo-apply')).not.toBeNull());
    return fake;
  }

  it('[BH-standardize-045] 다른 탭에서 사용자가 바뀌었으면 — 토스트 + [새로고침], 적용 요청 없음 · 창 그대로', async () => {
    const f = await openApply();
    f.me = meOf('tmod');
    fireEvent.click($('#ap-go')!);
    await waitFor(() => expect(toasts()).toContain(`다른 탭에서 사용자가 바뀌었습니다(지금 ${meOf('tmod').name}) — 새로고침한 뒤 다시 처리하세요`));
    expect(screen.getByRole('button', { name: '새로고침' })).toBeTruthy();
    expect(stdSentOf(f, 'apply').length).toBe(0);
    expect($('#mo-apply')).not.toBeNull();
  });

  it('[BH-standardize-043] 적용 순간 잠김(409) — 다시 읽은 ‘<문서> <단계>’로 알림 + [새로고침] · 창 닫힘, 못 읽으면 기본 문구', async () => {
    const f = await openApply((x) => {
      x.stdQueue.apply = [{ status: 409, body: { code: 'LOCK_HELD', message: '잠김' } }];
    });
    // 그사이 확정 신청 — 영역은 결재 중(DA 승인), 버전 목록에 문서
    f.areas = f.areas.map((a) => (a.id === 'a1' ? { ...a, version: { ...a.version, state: 'review' as const }, reviewStep: 'da' as const } : a));
    f.versions = { a1: [{ ver: 4, state: 'review', docId: 'REQ-2026-0077', snapshot: { areaId: 'a1' } }] };
    fireEvent.click($('#ap-go')!);
    await waitFor(() => expect(toasts()).toContain('지금은 적용할 수 없습니다 — REQ-2026-0077 DA 승인. 선택은 그대로 두었습니다'));
    expect(screen.getByRole('button', { name: '새로고침' })).toBeTruthy();
    expect($('#mo-apply')).toBeNull();
    cleanup();
    await openApply((x) => {
      x.stdQueue.apply = [{ status: 409, body: { code: 'LOCK_HELD', message: '잠김' } }];
    });
    fireEvent.click($('#ap-go')!);
    await waitFor(() => expect(toasts()).toContain('지금은 적용할 수 없습니다 — 결재 중입니다. 선택은 그대로 두었습니다'));
  });
});

describe('E2E 뒤 보강(T-P2-G6F06)', () => {
  it('[BH-standardize-068][BH-standardize-057] 승인된 용어(T-DONE) 행은 서버가 처리를 주지 않아도(표준 행) 띠에 모아 [반영] — 용어 적용으로 미리보기', async () => {
    const f = await open('/standardize?area=a1', 'tmodin', (x) => x.rows.push(row({ itemId: 'd1', st: 'ok', code: 'T-DONE', actions: [], proposal: { termId: 'T-9', name: 'd1', phys: 'D1', domainId: null } })));
    await rowsReady();
    await waitFor(() => expect($('#done-band-t')!.textContent).toContain('승인된 용어 1건 반영 가능'));
    fireEvent.click($('#done-apply')!);
    await waitFor(() => expect(stdSentOf(f, 'preview').length).toBe(1));
    expect((stdSentOf(f, 'preview')[0]!.body as { picks: Array<{ itemId: string; action: string }> }).picks).toEqual([expect.objectContaining({ itemId: 'd1', action: 'apply_term' })]);
  });

  it('[BH-standardize-044] 적용 순간 신청 행이 새로 ‘고를 수 없음’(같은 용어가 그사이 진행 중인 신청) — 창 닫힘 · 겹침 토스트 · 신청 · 적용 없음', async () => {
    const f = await open('/standardize?area=a1');
    await rowsReady();
    fireEvent.click($('#sd-clear')!);
    fireEvent.click(box('E2'));
    fireEvent.click($('#sd-apply')!);
    await waitFor(() => expect($('#mo-apply')).not.toBeNull());
    fireEvent.change($('#ap-why')!, { target: { value: '신청 사유' } });
    const pv = defaultPreview(f, [{ itemId: 'E2', kind: 'entity', action: 'request_term' }]);
    f.stdQueue.preview = [{ status: 200, body: { ...pv, changes: pv.changes.map((c) => ({ ...c, skip: 'not_allowed' })) } }];
    fireEvent.click($('#ap-go')!);
    await waitFor(() => expect(toasts()).toContain('이미 진행 중인 신청과 겹칩니다 — 배송기본. 그 행은 선택에서 빼고 다시 적용하세요'));
    expect($('#mo-apply')).toBeNull();
    expect(stdSentOf(f, 'request').length).toBe(0);
    expect(stdSentOf(f, 'apply').length).toBe(0);
  });

  it('[BH-standardize-043] 적용 순간 404(작업 버전 없음) — 다시 읽어 잠겼으면 잠김 문구, 잠기지 않았으면 일반 실패 문구', async () => {
    const f = await open('/standardize?area=a1');
    await rowsReady();
    fireEvent.click($('#sd-apply')!);
    await waitFor(() => expect($('#mo-apply')).not.toBeNull());
    f.stdQueue.apply = [{ status: 404, body: { code: 'NOT_FOUND', message: '없음' } }];
    f.areas = f.areas.map((a) => (a.id === 'a1' ? { ...a, version: { ...a.version, state: 'review' as const }, reviewStep: 'biz' as const } : a));
    f.versions = { a1: [{ ver: 4, state: 'review', docId: 'REQ-2026-0078', snapshot: { areaId: 'a1' } }] };
    fireEvent.click($('#ap-go')!);
    await waitFor(() => expect(toasts()).toContain('지금은 적용할 수 없습니다 — REQ-2026-0078 업무 검토. 선택은 그대로 두었습니다'));
    expect($('#mo-apply')).toBeNull();
    cleanup();
    const g = await open('/standardize?area=a1');
    await rowsReady();
    fireEvent.click($('#sd-apply')!);
    await waitFor(() => expect($('#mo-apply')).not.toBeNull());
    g.stdQueue.apply = [{ status: 404, body: { code: 'NOT_FOUND', message: '없음' } }];
    fireEvent.click($('#ap-go')!);
    await waitFor(() => expect(toasts()).toContain('적용하지 않았습니다'));
    expect(toasts()).not.toContain('지금은 적용할 수 없습니다');
  });
});

describe('수정 1(TPG6F06-04 · 05 · 06 · 08)', () => {
  type Resp = FakeStd['responder'];
  async function openW(path: string, who = 'tmodin', setup?: (f: FakeStd) => void, wrap?: (r: Resp) => Resp, areas = [A1, A2, REVIEW]) {
    const f = fakeStd(meOf(who), { areas });
    setup?.(f);
    const v = renderApp(path, wrap ? wrap(f.responder) : f.responder);
    return { f, qc: v.queryClient };
  }
  const loc = () => screen.getByTestId('location').textContent ?? '';
  const chipN = () => [...document.querySelectorAll('#chips .n')].map((x) => x.textContent);

  it('[BH-standardize-062] 열어 둔 영역이 결재 중 · 열람 제한으로 바뀌면 — 판정을 기다리는 동안과 제한 뒤 모두 캐시 행 · 칩 수를 그리지 않는다', async () => {
    let gate: (() => void) | null = null;
    let holdV = false;
    const { f, qc } = await openW('/standardize?area=a1', 'tmodin', undefined, (r) => async (url, init) => {
      if (holdV && /\/areas\/a1\/versions$/.test(new URL(url, 'http://x').pathname)) await new Promise<void>((ok) => (gate = ok));
      return r(url, init);
    });
    await rowsReady();
    expect(chipN().some((n) => n !== '0')).toBe(true);
    holdV = true;
    f.areas = f.areas.map((a) => (a.id === 'a1' ? { ...a, version: { ...a.version, state: 'review' as const } } : a));
    f.versions = { a1: [{ ver: 4, state: 'review', docId: null, snapshot: null }] };
    await act(() => qc.invalidateQueries({ queryKey: ['catalog'] }));
    // 열람 판정(버전 목록) 대기 중 — 행 · 칩 수를 그리지 않는다
    await waitFor(() => expect(gate).not.toBeNull());
    expect(document.querySelectorAll('#rows tr[data-id]').length).toBe(0);
    expect(chipN().every((n) => n === '0')).toBe(true);
    gate!();
    await waitFor(() => expect($('#hidden-band')).not.toBeNull());
    expect(document.querySelectorAll('#rows tr[data-id]').length).toBe(0);
    expect(chipN().every((n) => n === '0')).toBe(true);
    expect($('#rows')!.textContent).toContain('결재 중인 버전이라 열람이 제한됩니다.');
  });

  it('[BH-standardize-045] 인증 확인(authGetMe)을 기다리는 동안 [적용]을 두 번 눌러도 흐름은 한 번', async () => {
    const holds: Array<() => void> = [];
    let hold = false;
    let meCalls = 0;
    const { f } = await openW('/standardize?area=a1', 'tmodin', undefined, (r) => async (url, init) => {
      if (hold && new URL(url, 'http://x').pathname === '/api/v1/auth/me') {
        meCalls++;
        await new Promise<void>((ok) => holds.push(ok));
      }
      return r(url, init);
    });
    await rowsReady();
    fireEvent.click($('#sd-apply')!);
    await waitFor(() => expect($('#mo-apply')).not.toBeNull());
    hold = true;
    fireEvent.click($('#ap-go')!);
    fireEvent.click($('#ap-go')!);
    await waitFor(() => expect(holds.length).toBe(1));
    await new Promise((ok) => setTimeout(ok, 30));
    expect(meCalls).toBe(1);
    hold = false;
    holds.forEach((ok) => ok());
    await waitFor(() => expect(stdSentOf(f, 'apply').length).toBe(1));
    await new Promise((ok) => setTimeout(ok, 50));
    expect(stdSentOf(f, 'apply').length).toBe(1);
  });

  it('[BH-standardize-043] 적용 순간 404 · 남의 확정 신청 — 결재선 밖(문서 번호 null)이어도 버전 상태(review)로 잠김 · 창 닫힘 · 조회 전용', async () => {
    const { f } = await openW('/standardize?area=a1');
    await rowsReady();
    fireEvent.click($('#sd-apply')!);
    await waitFor(() => expect($('#mo-apply')).not.toBeNull());
    f.stdQueue.apply = [{ status: 404, body: { code: 'NOT_FOUND', message: '없음' } }];
    f.areas = f.areas.map((a) => (a.id === 'a1' ? { ...a, version: { ...a.version, state: 'review' as const }, reviewStep: 'da' as const } : a));
    f.versions = { a1: [{ ver: 4, state: 'review', docId: null, snapshot: null }] };
    fireEvent.click($('#ap-go')!);
    await waitFor(() => expect(toasts()).toContain('지금은 적용할 수 없습니다 — 결재 중입니다. 선택은 그대로 두었습니다'));
    expect(toasts()).not.toContain('null');
    expect($('#mo-apply')).toBeNull();
    expect($('#sd-apply')).toBeNull();
  });

  const meWith = (systems: string[]) => {
    const m = meOf('tmodin');
    return { ...m, systems };
  };
  it('[R-18] 영역 없는 /standardize — 첫 담당 시스템에 편집할 영역이 없으면 다음 담당 시스템의 편집 가능 영역으로', async () => {
    await openW('/standardize?f=todo', 'tmodin', (x) => (x.me = meWith(['ERP', 'RQMS'])), undefined, [REVIEW, A2]);
    await waitFor(() => expect(loc()).toBe('/standardize?f=todo&area=a2'));
  });

  it('[R-18] 같은 시스템에서 첫 영역이 결재 중이면 뒤의 작업 영역으로 · 편집할 영역이 어디에도 없으면 볼 수 있는 첫 영역', async () => {
    const A5 = area({ id: 'a5', name: '작업영역', systemCode: 'ERP', version: { ver: 2, state: 'edit', baseVer: 1, rev: 1, work: null } });
    await openW('/standardize', 'tmodin', (x) => (x.me = meWith(['ERP'])), undefined, [REVIEW, A5]);
    await waitFor(() => expect(loc()).toBe('/standardize?area=a5'));
    cleanup();
    await openW('/standardize', 'tmodin', (x) => (x.me = meWith(['ERP', 'RQMS'])), undefined, [REVIEW]);
    await waitFor(() => expect(loc()).toBe('/standardize?area=a4'));
  });

  it('[R-18][R-11] 영역 없는 /standardize — 영역 목록 403(조회 범위 밖)은 빈 목록과 구분해 403 화면, 모두 비면 404', async () => {
    const scope403 = { status: 403, body: { code: 'FORBIDDEN_SCOPE', message: '조회 범위 밖입니다' } };
    await openW(
      '/standardize',
      'tmodin',
      (x) => {
        x.me = meWith(['ERP', 'RQMS']);
        x.queue.areas = [scope403];
      },
      undefined,
      [],
    );
    await waitFor(() => expect(loc()).toMatch(/^\/error\?code=403/));
    cleanup();
    await openW('/standardize', 'tmodin', (x) => (x.me = meWith(['ERP', 'RQMS'])), undefined, []);
    await waitFor(() => expect(loc()).toBe('/error?code=404'));
  });
});

describe('수정 2(TPG6F06-R1-04 · 08 · 09)', () => {
  type Resp = FakeStd['responder'];
  async function openW(path: string, who = 'tmodin', setup?: (f: FakeStd) => void, wrap?: (r: Resp) => Resp, areas = [A1, A2, REVIEW]) {
    const f = fakeStd(meOf(who), { areas });
    setup?.(f);
    const v = renderApp(path, wrap ? wrap(f.responder) : f.responder);
    return { f, qc: v.queryClient };
  }
  const loc = () => screen.getByTestId('location').textContent ?? '';
  const chipN = () => [...document.querySelectorAll('#chips .n')].map((x) => x.textContent);
  const meWith = (systems: string[], who = 'tmodin') => ({ ...meOf(who), systems });
  const fail500 = { status: 500, body: { code: 'SERVER_INTERNAL', message: '불러오지 못했습니다. 잠시 뒤 다시 시도하세요' } };
  const isAreas = (url: string, code: string) => new URL(url, 'http://x').pathname === `/api/v1/systems/${code}/areas`;

  it('[BH-standardize-062] 결재 중으로 바뀐 뒤 버전 목록 조회가 실패하면 — 열람 가능을 확인하지 못했으니 캐시 행 · 칩 수를 숨긴 채 오류 + [다시 시도], 다시 읽어 제한이면 제한 띠', async () => {
    let failV = false;
    const { f, qc } = await openW('/standardize?area=a1', 'tmodin', undefined, (r) => async (url, init) => {
      if (failV && /\/areas\/a1\/versions$/.test(new URL(url, 'http://x').pathname)) return fail500;
      return r(url, init);
    });
    await rowsReady();
    expect(chipN().some((n) => n !== '0')).toBe(true);
    failV = true;
    f.areas = f.areas.map((a) => (a.id === 'a1' ? { ...a, version: { ...a.version, state: 'review' as const } } : a));
    f.versions = { a1: [{ ver: 4, state: 'review', docId: null, snapshot: null }] };
    await act(() => qc.invalidateQueries({ queryKey: ['catalog'] }));
    await waitFor(() => expect($('#vers-failed')).not.toBeNull());
    expect(document.querySelectorAll('#rows tr[data-id]').length).toBe(0);
    expect(chipN().every((n) => n === '0')).toBe(true);
    failV = false;
    fireEvent.click($('#vers-failed button')!);
    await waitFor(() => expect($('#hidden-band')).not.toBeNull());
    expect($('#vers-failed')).toBeNull();
    expect(document.querySelectorAll('#rows tr[data-id]').length).toBe(0);
  });

  it('[R-18] 담당 범위 ‘전체’ 모델러 — 첫 시스템에 영역이 없으면 둘째 시스템의 편집 가능 영역으로', async () => {
    await openW('/standardize', 'tmodin', (x) => (x.me = meWith(['전체'])), undefined, [A2]);
    await waitFor(() => expect(loc()).toBe('/standardize?area=a2'));
  });

  it('[R-18] 조회 전용 사용자(model.edit 없음) — 작업 중 영역을 찾아 건너뛰지 않고 볼 수 있는 첫 영역', async () => {
    const A5 = area({ id: 'a5', name: '작업영역', systemCode: 'ERP', version: { ver: 2, state: 'edit', baseVer: 1, rev: 1, work: null } });
    await openW('/standardize', 'tview', (x) => (x.me = meWith(['ERP'], 'tview')), undefined, [REVIEW, A5]);
    await waitFor(() => expect(loc()).toBe('/standardize?area=a4'));
  });

  it('[R-18] 앞 시스템에서 후보(볼 수 있는 영역)를 찾았으면 다음 시스템 영역 목록 500은 무시하고 그 후보로', async () => {
    await openW('/standardize', 'tmodin', (x) => (x.me = meWith(['ERP', 'RQMS'])), (r) => async (url, init) => (isAreas(url, 'RQMS') ? fail500 : r(url, init)), [REVIEW, A2]);
    await waitFor(() => expect(loc()).toBe('/standardize?area=a4'));
  });

  it('[F-744][R-18] 시스템 목록 직후 그 시스템이 지워져 영역 목록 404 · 후보 없음 — 오류 화면(404)이 아니라 오류 + [다시 시도] · 다시 시도는 시스템 목록부터 다시 읽는다', async () => {
    let gone = true;
    let sysGets = 0;
    const notFound = { status: 404, body: { code: 'NOT_FOUND', message: '찾을 수 없습니다' } };
    await openW(
      '/standardize',
      'tmodin',
      (x) => (x.me = meWith(['ERP'])),
      (r) => async (url, init) => {
        if (new URL(url, 'http://x').pathname === '/api/v1/systems') sysGets += 1;
        return gone && isAreas(url, 'ERP') ? notFound : r(url, init);
      },
      [A1, A2],
    );
    const retry = await screen.findByRole('button', { name: '다시 시도' });
    expect(loc()).toBe('/standardize');
    const before = sysGets;
    gone = false;
    fireEvent.click(retry);
    await waitFor(() => expect(sysGets).toBeGreaterThan(before));
    await waitFor(() => expect(loc()).toMatch(/^\/standardize\?area=/));
  });
  it('[R-18] 후보가 없는데 영역 목록 조회가 실패하면 404가 아니라 오류 + [다시 시도] — 다시 시도가 되면 이어서 찾는다', async () => {
    let failE = true;
    await openW('/standardize', 'tmodin', (x) => (x.me = meWith(['ERP', 'RQMS'])), (r) => async (url, init) => (failE && isAreas(url, 'ERP') ? fail500 : r(url, init)), [A2]);
    const retry = await screen.findByRole('button', { name: '다시 시도' });
    expect(loc()).toBe('/standardize');
    failE = false;
    fireEvent.click(retry);
    await waitFor(() => expect(loc()).toBe('/standardize?area=a2'));
  });
});
