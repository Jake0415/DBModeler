// @vitest-environment jsdom
// T-P2-406w 화면 시험 — 실제 포트(hocusPort)에 가짜 provider(LinkFactory)를 끼워 서버 알림 · 닫기 · ACK를 흉내 낸다.
// 저장 표시 · 끊김 띠 · 재연결 문구 · 쓰기 거부 · 저장 실패 · 상태 바뀜 잠금 · 로그인 · 문서 없음 · 활동 요청(F-393).
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import * as Y from 'yjs';
import * as encoding from 'lib0/encoding';
import { fromSnapshot, type ServerNotice } from '@neodb/model-doc';
import { renderApp } from './render';
import { area, fakeCatalog, sys } from './catalogServer';
import { meOf } from './fixtures';
import { installFlowFakes, sampleSnapshot } from './modelFixtures';
import { installCollabPort } from '../src/pages/model/collabPort';
import { hocusPort, collabUrl, awarenessOthers, colorOf, type LinkFactory } from '../src/pages/model/collab/hocusPort';
import { RO, type Feed } from '../src/pages/model/collab/session';

const AREA = '0b6f3c1e-2d4a-4b8e-9c1f-3a5d7e9f1b2c';
const ERP = sys({ code: 'ERP', name: '통합ERP' });
const A1 = area({ id: AREA, name: '인사관리', systemCode: 'ERP', version: { ver: 3, state: 'edit', baseVer: 2, rev: 1 } });

beforeAll(() => installFlowFakes());
let restores: Array<() => void> = [];
afterEach(() => {
  cleanup();
  restores.forEach((r) => r());
  restores = [];
  vi.useRealTimers();
});

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const loc = () => screen.getByTestId('location').textContent;
const toasts = () => [...document.querySelectorAll('#toasts .toast .tx')].map((t) => t.textContent);
const node = (id: string) => $(`#n-${id}`)!;
const cv = () => $('#cv')!;
const key = (k: string, o: Record<string, unknown> = {}) => fireEvent.keyDown(cv(), { key: k, ...o });

function msg(name: string, type: number, sub: number): Uint8Array {
  const e = encoding.createEncoder();
  encoding.writeVarString(e, name);
  encoding.writeVarUint(e, type);
  encoding.writeVarUint(e, sub);
  encoding.writeVarUint8Array(e, new Uint8Array([0, 0]));
  return encoding.toUint8Array(e);
}

/** 가짜 provider + 서버 — 연결되면 쌓인 갱신을 보내고, accept()로 서버본 · synced · state를 준다 */
function fakeHocus() {
  const origin = { provider: true };
  const h = {
    connects: 0,
    disconnects: 0,
    connected: false,
    doc: null as Y.Doc | null,
    name: '',
    feed: null as (() => Feed) | null,
    queued: [] as Uint8Array[],
    seeded: false,
    sent: 0,
  };
  const factory: LinkFactory = ({ name, doc, feed }) => {
    h.doc = doc;
    h.name = name;
    h.feed = feed;
    doc.on('update', (_u: Uint8Array, o: unknown) => {
      if (o === origin) return;
      const m = msg(name, 0, 2);
      if (h.connected) {
        h.sent += 1;
        feed().sent(m);
      } else h.queued.push(m);
    });
    return {
      link: {
        connect: () => void (h.connects += 1),
        disconnect: () => {
          h.disconnects += 1;
          h.connected = false;
        },
        destroy: () => {},
        setLocal: () => {},
      },
      isRemote: (o) => o === origin,
      setMode: () => {},
    };
  };
  const f = () => h.feed!();
  return {
    h,
    factory,
    /** 서버가 받아 줌 — 처음이면 서버본을 보내고, 쌓인 갱신 · 접속 동기화 응답을 보낸 뒤 synced + state */
    accept(o: { readOnly?: boolean; state?: 'edit' | 'review' | 'confirmed' } = {}) {
      act(() => {
        h.connected = true;
        f().status('connected');
        if (!h.seeded) {
          h.seeded = true;
          Y.applyUpdate(h.doc!, Y.encodeStateAsUpdate(fromSnapshot(sampleSnapshot({ meta: { systemCode: 'ERP', area: AREA, ver: 3 } }))), origin);
        }
        for (const m of h.queued.splice(0)) f().sent(m);
        f().synced();
        f().sent(msg(h.name, 4, 1));
        f().notice({ t: 'state', state: o.state ?? 'edit', readOnly: !!o.readOnly });
      });
    },
    notice: (n: ServerNotice) => act(() => f().notice(n)),
    close: (reason: string) =>
      act(() => {
        h.connected = false;
        f().closed(reason);
      }),
  };
}

async function open(who = 'tmod', o: { touch?: (url: string) => void } = {}) {
  const fh = fakeHocus();
  restores.push(installCollabPort(hocusPort({ link: fh.factory, url: () => 'ws://x/collab' })));
  const f = fakeCatalog(meOf(who), [ERP], [A1]);
  const base = f.responder;
  const view = renderApp(
    `/model?area=${AREA}`,
    async (url, init) => {
      if (new URL(url, 'http://x').pathname === '/api/v1/auth/me') o.touch?.(url);
      return base(url, init);
    },
    undefined,
    undefined,
  );
  await waitFor(() => expect(fh.h.connects).toBe(1));
  return { fh, view };
}
const ready = () => waitFor(() => expect($('#world .react-flow__node')).toBeTruthy());

describe('실제 포트 — 접속 · 저장 ACK(BH-model-029 · ARCH-13.1)', () => {
  it('[BH-model-029][ARCH-13.1] 접속 완료 전 = 편집 막힘(이유) · synced + state 뒤 서버본 · 저장됨(서버) · 편집 → 저장 중 → ACK 뒤에만 저장됨(서버) · HH:MM', async () => {
    const { fh } = await open();
    await waitFor(() => expect($('#b-layout')).toBeTruthy());
    expect($('#b-layout')!.getAttribute('aria-disabled')).toBe('true');
    expect($('#b-layout')!.title).toBe(`자동 배치 — ${RO.connecting}`);
    fh.accept();
    await ready();
    expect($('#b-layout')!.getAttribute('aria-disabled')).toBeNull();
    expect($('#savest')!.textContent).toMatch(/^저장됨\(서버\) · \d\d:\d\d$/);
    fireEvent.click(node('e-cust'));
    key('ArrowDown', { shiftKey: true });
    expect(fh.h.sent).toBe(1);
    expect($('#savest')!.textContent).toBe('저장 중');
    fh.notice({ t: 'ack', seq: 4, n: 1 }); // 접속 동기화 응답 몫
    expect($('#savest')!.textContent).toBe('저장 중');
    fh.notice({ t: 'ack', seq: 5, n: 1 });
    expect($('#savest')!.textContent).toMatch(/^저장됨\(서버\) · \d\d:\d\d$/);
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
    expect($('#ban-off')!.textContent).toContain('서버에 저장되지 않은 편집은 이 화면에만 있습니다');
    expect($('#avcap')!.textContent).toBe('연결 끊김 · 로컬 보관 중');
    fireEvent.click(node('e-cust'));
    key('ArrowDown', { shiftKey: true });
    key('ArrowDown', { shiftKey: true });
    expect($('#savest')!.textContent).toBe('저장 안 됨 · 연결 끊김');
    fireEvent.click(screen.getByRole('button', { name: '다시 연결' }));
    expect(fh.h.connects).toBe(2);
    fh.accept();
    expect($('#ban-off')).toBeNull();
    expect($('#savest')!.textContent).toBe('저장 중');
    fh.notice({ t: 'ack', seq: 9, n: 3 });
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
    fh.accept();
    fh.notice({ t: 'save-failed' });
    await waitFor(() => expect(toasts()).toContain('다시 연결했지만 서버에 저장하지 못했습니다(서버 저장 실패) — 편집 1건은 이 브라우저에도 보관하지 못했습니다 — 편집은 이 화면에만 있습니다'));
  });
});

describe('쓰기 거부 · 저장 실패(BH-model-030 · 031)', () => {
  it('[BH-model-030][ARCH-13.1][F-105] reject = 저장 안 됨 · 이유 · 거부 토스트 + [새로고침] · 연결 끊음 · 이후 편집은 이유 토스트로 막힘', async () => {
    const { fh } = await open();
    fh.accept();
    await ready();
    const sv = btoa(String.fromCharCode(...Y.encodeStateVector(fh.h.doc!)));
    fireEvent.click(node('e-cust'));
    key('ArrowDown', { shiftKey: true });
    fh.notice({ t: 'reject', reason: 'dangling-relation', seq: 3, sv, issues: [{ code: 'dangling-relation', path: 'relations.r1' }] });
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
    fireEvent.click(node('e-cust'));
    key('ArrowDown', { shiftKey: true });
    fh.notice({ t: 'save-failed' });
    expect($('#savest')!.textContent).toContain('저장 안 됨 · 서버 저장 실패');
    await waitFor(() => expect(toasts()).toContain('서버에 저장하지 못했습니다 — 편집은 화면에 있고 이 브라우저에도 보관하지 못했습니다 — 편집은 이 화면에만 있습니다. [다시 시도]를 누르세요'));
    fh.notice({ t: 'state', state: 'edit', readOnly: true });
    fireEvent.click($('#save-retry')!);
    expect(fh.h.connects).toBe(2);
    fh.accept();
    fh.notice({ t: 'ack', seq: 7, n: 1 });
    await waitFor(() => expect(toasts()).toContain('저장했습니다'));
    expect($('#savest')!.textContent).toMatch(/^저장됨\(서버\)/);
  });
});

describe('상태 알림 · 닫기 사유(BH-model-028 · 033 · 034 · 035 · 431)', () => {
  it('[BH-model-033][BH-model-028][BH-model-431] 열 때 edit → state review = 잠금 토스트 · 배지 · 머리 ‘검토 중 · 조회 전용’ · 편집 막음', async () => {
    const { fh } = await open();
    fh.accept();
    await ready();
    fh.notice({ t: 'state', state: 'review', readOnly: true });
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
    key('ArrowDown', { shiftKey: true });
    fh.notice({ t: 'state', state: 'confirmed', readOnly: true });
    await waitFor(() => expect(toasts()).toContain('v3은 다른 탭에서 확정됐습니다 — 이 탭의 편집은 저장하지 않았습니다'));
    expect($('#savest')!.textContent).toBe('저장 안 됨 · 버전 잠김');
    expect($('#ver')!.textContent).toBe('v3 확정본');
  });
  it('[BH-model-034] session-revoked = 권한 회수 잠금 토스트', async () => {
    const { fh } = await open();
    fh.accept();
    await ready();
    fireEvent.click(node('e-cust'));
    key('ArrowDown', { shiftKey: true });
    fh.close('session-revoked');
    await waitFor(() => expect(toasts()).toContain('편집 권한이 회수되어 이 탭의 편집은 서버에 저장하지 않았습니다 — 이 브라우저에도 보관하지 못했습니다 — 편집은 이 화면에만 있습니다'));
  });
  it('[BH-model-035] 열린 뒤 not-found = 영역 정리 안내', async () => {
    const { fh } = await open();
    fh.accept();
    await ready();
    fh.close('not-found');
    await waitFor(() => expect(toasts()).toContain('이 업무 영역이 다른 곳에서 삭제되거나 사용 중지되었습니다 — 최신 상태로 다시 여세요'));
  });
  it('[BH-model-034] session-expired = 로그인으로(만료 표시 · 돌아올 곳)', async () => {
    const { fh } = await open();
    fh.close('session-expired');
    await waitFor(() => expect(loc()).toBe(`/login?from=%2Fmodel%3Farea%3D${AREA}&expired=1`));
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
