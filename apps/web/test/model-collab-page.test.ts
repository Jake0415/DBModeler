// @vitest-environment jsdom
// T-P2-406w 화면 시험 — 실제 포트(hocusPort)에 가짜 provider(LinkFactory)를 끼워 서버 알림 · 닫기 · ACK를 흉내 낸다.
// 저장 표시 · 끊김 띠 · 재연결 문구 · 쓰기 거부 · 저장 실패 · 상태 바뀜 잠금 · 로그인 · 문서 없음 · 활동 요청(F-393).
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import * as Y from 'yjs';
import { fromSnapshot, liveItems } from '@neodb/model-doc';
import { renderApp } from './render';
import { area, fakeCatalog, sys } from './catalogServer';
import { meOf } from './fixtures';
import { installFlowFakes, sampleSnapshot } from './modelFixtures';
import { installCollabPort } from '../src/pages/model/collabPort';
import { hocusPort, collabUrl, awarenessOthers, colorOf, type LinkFactory } from '../src/pages/model/collab/hocusPort';
import { RO } from '../src/pages/model/collab/session';
import { FakeServer } from './collabFake';
import { installCheckpointPort, memoryCheckpointPort, type MemoryCheckpoint } from '../src/pages/model/history/checkpointPort';

const AREA = '0b6f3c1e-2d4a-4b8e-9c1f-3a5d7e9f1b2c';
const ERP = sys({ code: 'ERP', name: '통합ERP' });
const A1 = area({ id: AREA, name: '인사관리', systemCode: 'ERP', version: { ver: 3, state: 'edit', baseVer: 2, rev: 1, work: null } });

beforeAll(() => installFlowFakes());
let restores: Array<() => void> = [];
afterEach(() => {
  cleanup();
  restores.forEach((r) => r());
  restores = [];
  vi.useRealTimers();
});

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const $$ = (s: string) => [...document.querySelectorAll<HTMLElement>(s)];
const loc = () => screen.getByTestId('location').textContent;
const toasts = () => [...document.querySelectorAll('#toasts .toast .tx')].map((t) => t.textContent);
const node = (id: string) => $(`#n-${id}`)!;
const cv = () => $('#cv')!;
const key = (k: string, o: Record<string, unknown> = {}) => fireEvent.keyDown(cv(), { key: k, ...o });


/** 가짜 provider + 서버 — 연결되면 쌓인 갱신을 보내고, accept()로 서버본 · synced · state를 준다 */
/**
 * 가짜 provider + 가짜 서버(collabFake.ts — apps/collab 계약: 내용 없는 2단계는 쓰기 가능일 때만 ACK, ACK는 보낸 연결에만, 저장 실패 · 복구).
 * 시험은 ACK를 직접 넣지 않는다 — 서버 동작(늦춘 ACK flush · 저장 실패 · 복구 · 거부 · 상태 바뀜)으로만 몬다.
 */
function fakeHocus() {
  let srv: FakeServer | null = null;
  const factory: LinkFactory = ({ name, feed }) => {
    srv ??= new FakeServer(name, (d) => Y.applyUpdate(d, Y.encodeStateAsUpdate(fromSnapshot(sampleSnapshot({ meta: { systemCode: 'ERP', area: AREA, ver: 3 } })))));
    return srv.makeLink(feed());
  };
  const s = () => srv!;
  return {
    get srv() {
      return s();
    },
    h: {
      get connects() {
        return s().last.connects;
      },
      get disconnects() {
        return s().last.disconnects;
      },
      /** 실제로 소켓에 나간 갱신 메시지 수 */
      get sent() {
        return s().conns.reduce((n, c) => n + c.delivered.filter((a) => a.kind === 'update').length, 0);
      },
    },
    factory,
    accept(o: { readOnly?: boolean; state?: 'edit' | 'review' | 'confirmed' } = {}) {
      act(() => {
        if (o.readOnly) s().roUser = true;
        if (o.state) s().state = o.state;
        s().accept();
      });
    },
    /** 서버 동작을 act 안에서 */
    run: (fn: (srv: FakeServer) => void) => act(() => fn(s())),
    close: (reason: string) => act(() => s().close(s().last, reason)),
  };
}

async function open(who = 'tmod', o: { touch?: (url: string) => void } = {}) {
  const fh = fakeHocus();
  basis.done = 0;
  restores.push(installCollabPort(hocusPort({ link: fh.factory, url: () => 'ws://x/collab' })));
  const f = fakeCatalog(meOf(who), [ERP], [A1]);
  const base = f.responder;
  const view = renderApp(
    `/model?area=${AREA}`,
    async (url, init) => {
      const path = new URL(url, 'http://x').pathname;
      if (path === '/api/v1/auth/me') o.touch?.(url);
      if (!path.endsWith('/phys-basis')) return base(url, init);
      const r = await base(url, init);
      basis.done++;
      return r;
    },
    undefined,
    undefined,
  );
  await waitFor(() => expect(fh.h.connects).toBe(1));
  return { fh, view, basis };
}
/** 처음 물리 기준 요청(연 직후 한 번) — 끝날 때까지 편집은 보류된다(TP6R06-03). 편집 시험은 끝난 뒤에 */
const basis = { done: 0 };
const basisSettled = async (n = 1) => {
  await waitFor(() => expect(basis.done).toBe(n));
  await act(() => new Promise<void>((f) => setTimeout(f, 10)));
};
const ready = () => waitFor(() => expect($('#world .react-flow__node')).toBeTruthy());

describe('실제 포트 — 접속 · 저장 ACK(BH-model-029 · ARCH-13.1)', () => {
  it('[BH-model-029][ARCH-13.1] 접속 완료 전 = 편집 막힘(이유) · synced + state 뒤 서버본 · 저장됨(서버) · 편집 → 저장 중 → ACK 뒤에만 저장됨(서버) · HH:MM', async () => {
    const { fh } = await open();
    await waitFor(() => expect($('#b-layout')).toBeTruthy());
    expect($('#b-layout')!.getAttribute('aria-disabled')).toBe('true');
    expect($('#b-layout')!.title).toBe(`자동 배치 — ${RO.connecting}`);
    fh.run((s) => (s.deferAcks = true)); // 서버는 커밋 뒤 ACK
    fh.accept();
    await ready();
    expect($('#b-layout')!.getAttribute('aria-disabled')).toBeNull();
    expect($('#savest')!.textContent).toBe('저장 중'); // 2단계 응답 ACK 전(TP2406w-01)
    fh.run((s) => s.flush());
    expect($('#savest')!.textContent).toMatch(/^저장됨\(서버\) · \d\d:\d\d$/);
    await basisSettled();
    fireEvent.click(node('e-cust'));
    key('ArrowDown', { shiftKey: true });
    expect(fh.h.sent).toBe(1);
    expect($('#savest')!.textContent).toBe('저장 중');
    fh.run((s) => s.flush());
    expect($('#savest')!.textContent).toMatch(/^저장됨\(서버\) · \d\d:\d\d$/);
    expect(liveItems(fh.srv.doc).entities.length).toBeGreaterThan(0);
  });
  it('[BH-model-037][model.edit] tview = 서버도 readOnly · 편집 도구 숨김 + ‘조회 전용’', async () => {
    const { fh } = await open('tview');
    fh.accept({ readOnly: true });
    await ready();
    expect(screen.queryByRole('button', { name: /엔터티/ })).toBeNull();
    expect($('#savest')!.textContent).toBe('조회 전용');
  });
  it('[BH-model-037][model.edit] tmod인데 서버가 readOnly = 흐리게 + 이유(포트)', async () => {
    const { fh } = await open('tmod');
    fh.accept({ readOnly: true });
    await ready();
    expect($('#b-layout')!.getAttribute('aria-disabled')).toBe('true');
    expect($('#b-layout')!.title).toBe(`자동 배치 — ${RO.start}`);
  });
});

describe('끊김 · 재연결(BH-model-129 · 130)', () => {
  it('[BH-model-129][BH-model-130] 끊김 = 띠 · 캡션 · 편집 2건 저장 안 됨 · 연결 끊김 → [다시 연결] → ACK 끝 = 1738 문구 · 띠 사라짐', async () => {
    const { fh } = await open();
    fh.accept();
    await ready();
    fh.close('');
    // 끊긴 직후(편집 전) = 목업 107줄 문구(T-P2-706f)
    expect($('#ban-off')!.textContent).toContain('서버에 저장되지 않은 편집은 이 브라우저에 복구 사본으로 보관합니다(마이페이지 › 복구 사본)');
    expect($('#avcap')!.textContent).toBe('연결 끊김 · 로컬 보관 중');
    fireEvent.click(node('e-cust'));
    key('ArrowDown', { shiftKey: true });
    key('ArrowDown', { shiftKey: true });
    expect($('#savest')!.textContent).toBe('저장 안 됨 · 연결 끊김');
    fireEvent.click(screen.getByRole('button', { name: '다시 연결' }));
    expect(fh.h.connects).toBe(2);
    fh.run((s) => (s.deferAcks = true));
    fh.accept();
    expect($('#ban-off')).toBeNull();
    expect($('#savest')!.textContent).toBe('저장 중');
    expect(fh.srv.rejects).toEqual([]);
    fh.run((s) => s.flush());
    await waitFor(() => expect(toasts()).toContain('다시 연결했습니다 — 끊긴 동안의 내 편집 2건을 서버에 저장했습니다'));
    expect($('#savest')!.textContent).toMatch(/^저장됨\(서버\)/);
  });
  it('[BH-model-130] 끊김 → 편집 0건 → 자동 재연결(1초) = 1736 문구', async () => {
    const { fh } = await open();
    fh.accept();
    await ready();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fh.close('server-shutdown');
    act(() => void vi.advanceTimersByTime(1000));
    expect(fh.h.connects).toBe(2);
    fh.accept();
    vi.useRealTimers();
    await waitFor(() => expect(toasts()).toContain('다시 연결했습니다 — 끊긴 동안 내 편집이 없어 그대로입니다'));
  });
  it('[BH-model-130] 재연결됐지만 ACK 전에 저장 실패 = 1739 문구', async () => {
    const { fh } = await open();
    fh.accept();
    await ready();
    fh.close('');
    fireEvent.click(node('e-cust'));
    key('ArrowDown', { shiftKey: true });
    fireEvent.click(screen.getByRole('button', { name: '다시 연결' }));
    fh.run((s) => (s.failing = true));
    fh.accept();
    fh.run((s) => s.fail());
    await waitFor(() => expect(toasts()).toContain('다시 연결했지만 서버에 저장하지 못했습니다(서버 저장 실패) — 편집 1건은 이 브라우저에도 보관하지 못했습니다 — 편집은 이 화면에만 있습니다'));
  });
});

describe('쓰기 거부 · 저장 실패(BH-model-030 · 031)', () => {
  it('[F-1176] reject CONFLICT_STATE(사용 중지한 타입) = 기본 ‘저장 실패’가 아니라 타입 중지 문구(api 거절과 같음) · 저장 표시 ‘사용 중지한 타입’', async () => {
    const { fh } = await open();
    fh.accept();
    await ready();
    fh.run((s) => (s.rejectNext = 'CONFLICT_STATE'));
    fireEvent.click(node('e-cust'));
    key('ArrowDown', { shiftKey: true });
    expect($('#savest')!.textContent).toBe('저장 안 됨 · 사용 중지한 타입');
    await waitFor(() =>
      expect(toasts()).toContain('저장하지 않았습니다. 사용 중지한 타입입니다. 목록을 새로고침하세요 — 이 편집은 화면에만 반영했고 이 브라우저에도 보관하지 못했습니다 — 편집은 이 화면에만 있습니다'),
    );
    expect(toasts().some((t) => t.includes('(저장 실패)'))).toBe(false);
  });
  it('[BH-model-030][ARCH-13.1][F-105] reject = 저장 안 됨 · 이유 · 거부 토스트 + [새로고침] · 연결 끊음 · 이후 편집은 이유 토스트로 막힘', async () => {
    const { fh } = await open();
    fh.accept();
    await ready();
    fh.run((s) => (s.rejectNext = 'dangling-relation'));
    fireEvent.click(node('e-cust'));
    key('ArrowDown', { shiftKey: true });
    expect($('#savest')!.textContent).toBe('저장 안 됨 · 저장 실패');
    await waitFor(() =>
      expect(toasts()).toContain('이 편집은 화면에는 반영했지만 서버에 저장하지 못했습니다(저장 실패). 이 브라우저에도 보관하지 못했습니다 — 편집은 이 화면에만 있습니다 · 이력 · 감사 · 알림에는 남기지 않았습니다 — 새로고침한 뒤 다시 하세요'),
    );
    expect(fh.h.disconnects).toBe(1);
    const sent = fh.h.sent;
    key('ArrowDown', { shiftKey: true });
    await waitFor(() => expect(toasts()).toContain(RO.rejected));
    expect(fh.h.sent).toBe(sent);
  });
  it('[BH-model-030][BH-model-031] save-failed = 저장 안 됨 · 서버 저장 실패 + [다시 시도] → 다시 연결 · 서버 복구 + ACK = 저장했습니다', async () => {
    const { fh } = await open();
    fh.accept();
    await ready();
    fh.run((s) => (s.failing = true));
    fireEvent.click(node('e-cust'));
    key('ArrowDown', { shiftKey: true });
    fh.run((s) => s.fail());
    expect($('#savest')!.textContent).toContain('저장 안 됨 · 서버 저장 실패');
    await waitFor(() => expect(toasts()).toContain('서버에 저장하지 못했습니다 — 편집은 화면에 있고 이 브라우저에도 보관하지 못했습니다 — 편집은 이 화면에만 있습니다. [다시 시도]를 누르세요'));
    fireEvent.click($('#save-retry')!);
    expect(fh.h.connects).toBe(2);
    fh.accept();
    expect($('#savest')!.textContent).toContain('저장 안 됨 · 서버 저장 실패');
    fh.run((s) => s.recover());
    await waitFor(() => expect(toasts()).toContain('저장했습니다'));
    expect($('#savest')!.textContent).toMatch(/^저장됨\(서버\)/);
  });
});

describe('서버 묶음 사건(406kc checkpoint_restore)', () => {
  it('[BH-model-519][ARCH-13.1] 동료가 작업본을 되돌린 묶음(checkpoint_restore)이 오면 작업본 시점 목록을 다시 읽는다', async () => {
    const seed: MemoryCheckpoint[] = [{ id: 'c1', kind: 'daily_first', at: '2026-12-08T01:00:00.000Z', by: 'tmod', byName: '시험 모델러', label: '하루 첫 저장', doc: sampleSnapshot() }];
    restores.push(installCheckpointPort(memoryCheckpointPort(seed)));
    const { fh } = await open();
    fh.accept();
    await ready();
    fireEvent.click(screen.getByRole('button', { name: '더 보기' }));
    fireEvent.click($('#mi-work')!);
    await waitFor(() => expect($$('#wk-cps .wk-row:not(.wk-w2)')).toHaveLength(1));
    // 동료의 되돌리기 — 서버가 ‘되돌리기 직전’ 시점을 남기고 묶음 사건을 보낸다
    seed.push({ id: 'c2', kind: 'before_restore', at: '2026-12-08T02:00:00.000Z', by: 'tmod2', byName: '동료', label: '되돌리기 직전', doc: sampleSnapshot() });
    fh.run((s) => s.last.notice({ t: 'batch', kind: 'checkpoint_restore', changeBatchId: 'b9', seqTo: 12 }));
    await waitFor(() => expect($$('#wk-cps .wk-row:not(.wk-w2)')).toHaveLength(2));
    expect($$('#wk-cps .wk-row:not(.wk-w2)')[0]!.textContent).toContain('되돌리기 직전');
  });
});

describe('상태 알림 · 닫기 사유(BH-model-028 · 033 · 034 · 035 · 431)', () => {
  it('[BH-model-033][BH-model-028][BH-model-431] 열 때 edit → state review = 잠금 토스트 · 배지 · 머리 ‘검토 중 · 조회 전용’ · 편집 막음', async () => {
    const { fh } = await open();
    fh.accept();
    await ready();
    fh.run((s) => s.setState('review'));
    await waitFor(() => expect(toasts()).toContain('이 업무 영역의 상태가 바뀌었습니다(v3 확정 신청됨) — 최신 상태로 다시 여세요'));
    expect($('#ver')!.textContent).toBe('v3 검토 중');
    expect($('#savest')!.textContent).toBe('검토 중 · 조회 전용');
    fireEvent.click(node('e-cust'));
    key('Delete');
    expect($('[role="dialog"]')).toBeNull();
  });
  it('[BH-model-033] 미저장 편집이 있는데 확정됨 = 잠금 토스트(저장하지 않았습니다) · 저장 안 됨 · 버전 잠김', async () => {
    const { fh } = await open();
    fh.accept();
    await ready();
    fireEvent.click(node('e-cust'));
    fh.run((s) => (s.deferAcks = true)); // 커밋 전에 확정됨 — ACK 없음
    key('ArrowDown', { shiftKey: true });
    fh.run((s) => {
      s.setState('confirmed');
      s.pending = [];
    });
    await waitFor(() => expect(toasts()).toContain('v3은 다른 탭에서 확정됐습니다 — 이 탭의 편집은 저장하지 않았습니다'));
    expect($('#savest')!.textContent).toBe('저장 안 됨 · 버전 잠김');
    expect($('#ver')!.textContent).toBe('v3 확정본');
  });
  it('[BH-model-034] session-revoked = 권한 회수 잠금 토스트', async () => {
    const { fh } = await open();
    fh.accept();
    await ready();
    fh.run((s) => (s.deferAcks = true)); // 커밋 전에 회수 — 이 편집은 서버가 확인하지 않음
    fireEvent.click(node('e-cust'));
    key('ArrowDown', { shiftKey: true });
    fh.close('session-revoked');
    await waitFor(() => expect(toasts()).toContain('편집 권한이 회수되어 이 탭의 편집은 서버에 저장하지 않았습니다 — 이 브라우저에도 보관하지 못했습니다 — 편집은 이 화면에만 있습니다'));
  });
  it('[F-1239][T-P4-305] account-expired = 사용 기한 만료 잠금 토스트(다시 붙지 않음)', async () => {
    const { fh } = await open();
    fh.accept();
    await ready();
    fh.run((s) => (s.deferAcks = true));
    fireEvent.click(node('e-cust'));
    key('ArrowDown', { shiftKey: true });
    fh.close('account-expired');
    await waitFor(() => expect(toasts()).toContain('사용 기한이 지난 계정이라 이 탭의 편집은 서버에 저장하지 않았습니다 — 이 브라우저에도 보관하지 못했습니다 — 편집은 이 화면에만 있습니다. 사업 담당자나 관리자에게 기한 연장을 요청하세요'));
    expect($('#savest')!.textContent).toBe('저장 안 됨 · 사용 기한 지남');
  });
  it('[BH-model-035] 열린 뒤 not-found = 영역 정리 안내', async () => {
    const { fh } = await open();
    fh.accept();
    await ready();
    fh.close('not-found');
    await waitFor(() => expect(toasts()).toContain('이 업무 영역이 다른 곳에서 삭제되거나 사용 중지되었습니다 — 최신 상태로 다시 여세요'));
  });
  it('[BH-model-035][F-1837] 열린 뒤 state areaClosed(사용 중지) + 미저장 편집 = 서버에 쓰지 않음 토스트 · 저장 표시 ‘영역 정리됨’ · 편집 막음', async () => {
    const { fh } = await open();
    fh.accept();
    await ready();
    fh.run((s) => (s.deferAcks = true)); // 커밋 전에 영역 정리 — ACK 없음
    fireEvent.click(node('e-cust'));
    key('ArrowDown', { shiftKey: true });
    fh.run((s) => {
      s.closeArea('off');
      s.pending = [];
    });
    await waitFor(() => expect(toasts()).toContain('이 업무 영역이 다른 곳에서 삭제되거나 사용 중지되어 서버에 저장하지 않았습니다 — 이 브라우저에도 보관하지 못했습니다 — 편집은 이 화면에만 있습니다'));
    expect($('#savest')!.textContent).toBe('저장 안 됨 · 영역 정리됨');
    fireEvent.click(node('e-cust'));
    key('Delete');
    expect($('[role="dialog"]')).toBeNull();
  });
  it('[BH-model-035][F-1837] 열린 뒤 state areaClosed(삭제) · 미저장 없음 = 영역 정리 안내', async () => {
    const { fh } = await open();
    fh.accept();
    await ready();
    fh.run((s) => s.closeArea('deleted'));
    await waitFor(() => expect(toasts()).toContain('이 업무 영역이 다른 곳에서 삭제되거나 사용 중지되었습니다 — 최신 상태로 다시 여세요'));
  });
  it('[BH-model-034] session-expired = 로그인으로(만료 표시 · 돌아올 곳)', async () => {
    const { fh } = await open();
    fh.close('session-expired');
    await waitFor(() => expect(loc()).toBe(`/login?from=%2Fmodel%3Farea%3D${AREA}&expired=1`));
  });
  it('[TP2406r-09][BH-model-034] 미저장 편집 + 브라우저 보관 실패여도 session-expired = 이동 확인 창 없이 로그인으로', async () => {
    const { fh } = await open();
    fh.accept();
    await ready();
    fh.run((s) => (s.deferAcks = true));
    fireEvent.click(node('e-cust'));
    key('ArrowDown', { shiftKey: true });
    fh.close('session-expired');
    await waitFor(() => expect(loc()).toBe(`/login?from=%2Fmodel%3Farea%3D${AREA}&expired=1`));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
  it('[BH-model-035] 처음 열 때 not-found(조회 범위 밖 · 없는 영역) = 406의 403 오류 화면', async () => {
    const { fh } = await open();
    fh.close('not-found');
    await waitFor(() => expect(loc()).toMatch(/^\/error\?code=403&need=/));
  });
});

describe('활동 요청(F-393)', () => {
  it('[F-393] 포인터 · 키 활동이 있으면 5분에 한 번 authGetMe — 없으면 부르지 않음', async () => {
    const seen: string[] = [];
    const { fh } = await open('tmod', { touch: (u) => seen.push(u) });
    fh.accept();
    await ready();
    const base = seen.length; // SessionGate 등 화면이 연 요청
    const now = Date.now();
    const spy = vi.spyOn(Date, 'now').mockReturnValue(now + 6 * 60_000);
    fireEvent.pointerDown(cv());
    fireEvent.keyDown(cv(), { key: 'Shift' });
    await waitFor(() => expect(seen.length).toBe(base + 1));
    spy.mockReturnValue(now + 7 * 60_000);
    fireEvent.pointerDown(cv());
    await new Promise((r) => setTimeout(r, 20));
    expect(seen.length).toBe(base + 1);
    spy.mockRestore();
  });
});

describe('provider 연결부 조각', () => {
  it('[ARCH-13.1] 같은 출처 /collab 주소(http → ws · https → wss)', () => {
    expect(collabUrl({ protocol: 'http:', host: 'localhost:5750' })).toBe('ws://localhost:5750/collab');
    expect(collabUrl({ protocol: 'https:', host: 'neodb.go.kr' })).toBe('wss://neodb.go.kr/collab');
  });
  it('[BH-model-129] 인식 정보 → 접속자(나 · 같은 사람 다른 탭 하나로 · 편집 중 엔터티 · 색 토큰)', () => {
    const states = new Map<number, Record<string, unknown>>([
      [1, { user: { id: 'me', name: '나' } }],
      [2, { user: { id: 'u2', name: '홍설계' }, mode: 'view' }],
      [3, { user: { id: 'u2', name: '홍설계' }, mode: 'edit', editing: 'e-cust' }],
      [4, { user: { id: 'me', name: '나' }, mode: 'edit' }],
      [5, {}],
      [6, { user: { id: 'u3' }, mode: 'view' }],
    ]);
    expect(awarenessOthers(states, 1, 'me')).toEqual([
      { id: 'u2', name: '홍설계', mode: 'edit', editing: 'e-cust', color: colorOf('u2') },
      { id: 'u3', name: 'u3', mode: 'view', editing: null, color: colorOf('u3') },
    ]);
    expect(['var(--p-1)', 'var(--p-2)']).toContain(colorOf('u2'));
  });
  it('[ARCH-13.1] 형식 밖 문서 이름 = 서버에 묻지 않고 처음 열 때 not-found(gone)', async () => {
    const s = hocusPort({ link: () => { throw new Error('부르면 안 됨'); } }).open('model:a1:3', { systemCode: 'ERP', area: 'a1', ver: 3 }, null);
    const got: unknown[] = [];
    s.onEvent((e) => got.push(e));
    await Promise.resolve();
    expect(got).toEqual([{ t: 'gone' }]);
    s.close();
  });
});
