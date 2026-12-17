// @vitest-environment jsdom
// 쓰기 요청 행위자 확인 — 화면 쪽(T-P3-003 · F-721 · D-077 뼈대 3 · D-056).
// ① 헤더 공급: 쓰기에만 · 요청마다 최신 계정 · 계정 모름이면 없음 · 로그인 화면 변경 단계는 로그인한 ID
// ② 공용 클라이언트 밖 쓰기(FormData 올리기 · DDL 내려받기)도 같은 헤더 · 같은 거절 감지
// ③ 409 SESSION_ACTOR_MISMATCH → /auth/me 다시 확인 → 바뀜(캐시 비움 · 첫 화면 · 바뀐 계정 안내) / 같음(오류 안내) / 확인 실패
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import { ACTOR_HEADER } from '@neodb/domain';
import { renderApp, type Responder } from './render';
import { fakeAuth, type FakeAuth } from './authServer';
import { meOf } from './fixtures';
import {
  ACTOR_SAME_TEXT,
  actorChangeHolderFor,
  actorChangedText,
  holdActorChange,
  createAppApi,
  currentActor,
  onActorMismatch,
  recheckActor,
  setLoginActor,
  watchActorFetch,
  type ActorHolder,
} from '../src/session/actor';
import { ME_QUERY_KEY, identityEpochNow } from '../src/session/sessionIdentity';
import { uploadModelImport } from '../src/pages/import-excel/uploadPort';
import { downloadDdl } from '../src/pages/ddl/outputsPort';
import { apiCheckpointPort } from '../src/pages/model/history/apiCheckpointPort';
import type { ApiClient } from '@neodb/api-client';

afterEach(() => {
  cleanup();
  setLoginActor(null);
  vi.unstubAllGlobals();
});

const MISMATCH = { code: 'SESSION_ACTOR_MISMATCH', message: '요청을 처리하지 않았습니다. 이 화면을 연 뒤 로그인한 계정이 바뀌었습니다. 화면을 새로 고친 뒤 다시 하세요', detail: { reason: 'mismatch' } };
const json = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** 보낸 요청의 메서드 · 주소 · 행위자 헤더를 적는 가짜 fetch */
function recorder(answer: (url: string, init: RequestInit) => Response = () => json(200, { ok: true })) {
  const sent: Array<{ method: string; url: string; actor: string | null }> = [];
  const fetchFn: typeof fetch = async (input, init = {}) => {
    sent.push({ method: init.method ?? 'GET', url: String(input), actor: new Headers(init.headers).get(ACTOR_HEADER) });
    return answer(String(input), init);
  };
  return { sent, fetchFn };
}

describe('① 헤더 공급 — createAppApi(main.tsx와 같은 것)', () => {
  it('[F-721] 쓰기에만 붙고 · 요청마다 지금 나 캐시의 id를 읽고 · 계정을 모르면 붙이지 않는다', async () => {
    const qc = new QueryClient();
    const { sent, fetchFn } = recorder();
    const api = createAppApi(qc, fetchFn);
    // 계정 모름(로그인 전) — 쓰기에도 헤더 없음
    await api.call('authChangePassword', { body: { current: 'a', next: 'b' } });
    qc.setQueryData(ME_QUERY_KEY, meOf('tmodin'));
    await api.call('authChangePassword', { body: { current: 'a', next: 'b' } });
    await api.call('authGetMe', {});
    // 나 캐시가 바뀌면 다음 요청부터 새 id(공급 함수를 요청마다 부른다)
    qc.setQueryData(ME_QUERY_KEY, meOf('tda'));
    await api.call('authChangePassword', { body: { current: 'a', next: 'b' } });
    // 로그인 · 로그아웃은 제외 operation — 계정을 알아도 붙이지 않는다
    await api.call('authLogout', {});
    await api.call('authLogin', { body: { id: 'tda', password: 'x' } });
    expect(sent.map((s) => [s.method, s.url.replace('/api/v1', ''), s.actor])).toEqual([
      ['POST', '/auth/password', null],
      ['POST', '/auth/password', 'tmodin'],
      ['GET', '/auth/me', null],
      ['POST', '/auth/password', 'tda'],
      ['POST', '/auth/logout', null],
      ['POST', '/auth/login', null],
    ]);
    // 로그아웃 뒤(캐시 비움) 다시 모름
    qc.clear();
    expect(currentActor()).toBeNull();
  });

  it('[F-721] 나 캐시가 없으면 로그인 화면이 아는 계정(임시 비밀번호 변경 단계) — 지우면 다시 없음 · 나 캐시가 우선', async () => {
    const qc = new QueryClient();
    const { sent, fetchFn } = recorder();
    const api = createAppApi(qc, fetchFn);
    setLoginActor('tdatmp');
    await api.call('authChangePassword', { body: { current: 'a', next: 'b' } });
    qc.setQueryData(ME_QUERY_KEY, meOf('tda'));
    expect(currentActor()).toBe('tda');
    qc.clear();
    setLoginActor(null);
    await api.call('authChangePassword', { body: { current: 'a', next: 'b' } });
    expect(sent.map((s) => s.actor)).toEqual(['tdatmp', null]);
  });

  it('[F-721] 로그인 화면 임시 비밀번호 변경 → 변경 요청에 로그인한 ID를 붙인다(/auth/me 전)', async () => {
    const f = fakeAuth(null);
    f.login.push({ status: 200, body: { ok: true, pwChangeRequired: true }, me: meOf('tdatmp') });
    const actors: Array<[string, string | null]> = [];
    const responder: Responder = (url, init) => {
      actors.push([`${init.method ?? 'GET'} ${url.replace('/api/v1', '')}`, new Headers(init.headers).get(ACTOR_HEADER)]);
      return f.responder(url, init);
    };
    renderApp('/login', responder, undefined, undefined, { appApi: true });
    await screen.findByRole('heading', { name: '로그인' });
    const type = (label: string, v: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: v } });
    type('ID', 'tdatmp');
    type('비밀번호', 'Login!pw1x');
    fireEvent.click(screen.getByRole('button', { name: '로그인' }));
    await waitFor(() => expect(document.querySelector<HTMLFormElement>('#lg-change')!.hidden).toBe(false));
    type('새 비밀번호', 'Fresh!pw2y');
    type('새 비밀번호 확인', 'Fresh!pw2y');
    fireEvent.click(screen.getByRole('button', { name: '비밀번호 바꾸고 계속' }));
    await waitFor(() => expect(actors.some(([k]) => k === 'POST /auth/password')).toBe(true));
    expect(actors.find(([k]) => k === 'POST /auth/login')![1]).toBeNull();
    expect(actors.find(([k]) => k === 'POST /auth/password')![1]).toBe('tdatmp');
  });
});

describe('② 공용 클라이언트 밖 쓰기 — FormData 올리기 · DDL 내려받기', () => {
  it('[F-721] modelImportsUpload(FormData)에 지금 계정 헤더 · 거절이면 셸에 알림', async () => {
    const qc = new QueryClient();
    createAppApi(qc, recorder().fetchFn);
    qc.setQueryData(ME_QUERY_KEY, meOf('tmodin'));
    const seen = vi.fn();
    const off = onActorMismatch(seen);
    const { sent, fetchFn } = recorder(() => json(409, MISMATCH));
    const file = new File(['PK'], '인사.xlsx');
    const r = await uploadModelImport({ system: 'ERP', file, target: 'new_area', areaName: '인사', idempotencyKey: 'k1' }, fetchFn);
    off();
    expect(sent[0]!.actor).toBe('tmodin');
    expect(r.ok ? '' : r.error.code).toBe('SESSION_ACTOR_MISMATCH');
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it('[F-721] DDL 내려받기(POST)에 지금 계정 헤더 · 계정 모르면 없음', async () => {
    const qc = new QueryClient();
    createAppApi(qc, recorder().fetchFn);
    const { sent, fetchFn } = recorder(() => new Response('create table x();', { status: 200 }));
    vi.stubGlobal('fetch', fetchFn);
    const body = { expectedHash: `sha256:${'0'.repeat(64)}` } as never;
    await downloadDdl('a1', body, 'x.sql');
    qc.setQueryData(ME_QUERY_KEY, meOf('tda'));
    await downloadDdl('a1', body, 'x.sql');
    expect(sent.map((s) => [s.method, s.actor])).toEqual([
      ['POST', null],
      ['POST', 'tda'],
    ]);
  });
});

describe('③ 거절 감지 · 다시 확인', () => {
  it('[F-721] watchActorFetch — 409 SESSION_ACTOR_MISMATCH만 알리고 응답 본문은 그대로 읽힌다', async () => {
    const seen = vi.fn();
    const off = onActorMismatch(seen);
    const bodies = [json(409, MISMATCH), json(409, { code: 'CONFLICT_STATE', message: 'x' }), json(200, { ok: true }), new Response('not json', { status: 409 })];
    const w = watchActorFetch(async () => bodies.shift()!);
    const first = await w('/api/v1/x', { method: 'POST' });
    expect(((await first.json()) as { code: string }).code).toBe('SESSION_ACTOR_MISMATCH');
    await w('/api/v1/x', { method: 'POST' });
    await w('/api/v1/x', { method: 'POST' });
    await w('/api/v1/x', { method: 'POST' });
    off();
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it('[TP3106-R2-02] 제자리 처리는 요청을 시작한 화면과 지금 화면이 같은 등록일 때만 — 시작 때 없던 · 떠난 · 다시 들어온 화면은 공용 처리', async () => {
    const origins: Array<ActorHolder | undefined> = [];
    const off = onActorMismatch((o) => origins.push(o));
    let release!: () => void;
    const w = watchActorFetch(async () => {
      await new Promise<void>((r) => (release = r));
      return json(409, MISMATCH);
    });
    // ① 다른 화면(등록 없음)에서 시작 → 엑셀 화면 등록 뒤 도착 → 제자리 처리 아님
    let p = w('/api/v1/x', { method: 'POST' });
    const a = vi.fn();
    const offA = holdActorChange(a);
    release();
    await p;
    expect(actorChangeHolderFor(origins)).toBeUndefined();
    // ② 엑셀 화면에서 시작 → 같은 화면에서 도착 → 제자리 처리
    origins.length = 0;
    p = w('/api/v1/x', { method: 'POST' });
    release();
    await p;
    expect(actorChangeHolderFor(origins)).toBe(a);
    // ③ 엑셀 화면에서 시작 → 떠남(해제) → 다시 들어옴(새 등록) → 도착 → 제자리 처리 아님
    origins.length = 0;
    p = w('/api/v1/x', { method: 'POST' });
    offA();
    expect(actorChangeHolderFor([a])).toBeUndefined();
    const b = vi.fn();
    const offB = holdActorChange(b);
    release();
    await p;
    expect(actorChangeHolderFor(origins)).toBeUndefined();
    // ④ 겹친 거절이 모두 지금 화면에서 왔을 때만 제자리 — 하나라도 다른 화면이면 공용 처리
    expect(actorChangeHolderFor([b, b])).toBe(b);
    expect(actorChangeHolderFor([b, undefined])).toBeUndefined();
    expect(actorChangeHolderFor([])).toBeUndefined();
    offB();
    off();
  });

  it('[F-721] recheckActor — 계정이 바뀌면 나 밖 캐시를 비우고(D-056) 나를 새 계정으로 · epoch 오름', async () => {
    const qc = new QueryClient();
    const api = createAppApi(qc, async () => json(200, meOf('tda')));
    qc.setQueryData(ME_QUERY_KEY, meOf('tmodin'));
    qc.setQueryData(['systems'], ['ERP']);
    const ep = identityEpochNow();
    const out = await recheckActor(api, qc);
    expect(out).toEqual({ kind: 'changed', me: meOf('tda') });
    expect(qc.getQueryData(['systems'])).toBeUndefined();
    expect(qc.getQueryData<{ id: string }>(ME_QUERY_KEY)!.id).toBe('tda');
    expect(identityEpochNow()).toBe(ep + 1);
  });

  it('[F-721] recheckActor — 같은 계정이면 캐시를 그대로 두고 same', async () => {
    const qc = new QueryClient();
    const api = createAppApi(qc, async () => json(200, meOf('tmodin')));
    qc.setQueryData(ME_QUERY_KEY, meOf('tmodin'));
    qc.setQueryData(['systems'], ['ERP']);
    const ep = identityEpochNow();
    expect(await recheckActor(api, qc)).toEqual({ kind: 'same' });
    expect(qc.getQueryData(['systems'])).toEqual(['ERP']);
    expect(identityEpochNow()).toBe(ep);
  });

  it('[F-721] recheckActor — 다시 확인이 실패하면(401) 나 조회를 무효화해 세션 확인 갈래로', async () => {
    const qc = new QueryClient();
    const api = createAppApi(qc, async () => json(401, { code: 'SESSION_EXPIRED', message: 'x' }));
    qc.setQueryData(ME_QUERY_KEY, meOf('tmodin'));
    expect(await recheckActor(api, qc)).toEqual({ kind: 'failed' });
    expect(qc.getQueryState(ME_QUERY_KEY)!.isInvalidated).toBe(true);
  });

  it('[TP3106-R3-02] watchActorFetch — 거절 알림에 그 요청에 실어 보낸 계정 id(행위자 헤더)를 함께 넘긴다 · 헤더가 없으면 null', async () => {
    const got: Array<string | null> = [];
    const off = onActorMismatch((_o, sent) => got.push(sent));
    const w = watchActorFetch(async () => json(409, MISMATCH));
    await w('/api/v1/x', { method: 'POST', headers: { [ACTOR_HEADER]: 'tmodin' } });
    await w('/api/v1/x', { method: 'POST' });
    off();
    expect(got).toEqual(['tmodin', null]);
  });

  it('[TP3106-R4-01] recheckActor — /auth/me를 기다리는 사이 묶인 거절의 계정까지 응답을 받은 뒤 판정한다(하나라도 다르면 changed) · 헤더 없는 거절은 확인을 시작할 때의 나 캐시 기준', async () => {
    const run = async (cached: string, sent: Array<string | null>, late: string | null) => {
      const qc = new QueryClient();
      qc.setQueryData(ME_QUERY_KEY, meOf(cached));
      const api = createAppApi(qc, async () => {
        sent.push(late); // 확인 대기 중에 다른 거절이 도착
        return json(200, meOf('tda'));
      });
      return (await recheckActor(api, qc, { sent })).kind;
    };
    // 첫 거절은 헤더 없음 · 나 캐시는 이미 새 계정 — 뒤따른 거절의 계정이 다르다
    expect(await run('tda', [null], 'tmodin')).toBe('changed');
    expect(await run('tda', ['tda'], 'tmodin')).toBe('changed');
    // 첫 거절(헤더 없음)은 앞 계정 화면의 것 — 뒤따른 거절이 지금 계정이어도 바뀜
    expect(await run('tmodin', [null], 'tda')).toBe('changed');
    // 모두 지금 계정이면 같은 계정
    expect(await run('tda', [null], 'tda')).toBe('same');
    expect(await run('tda', [null], null)).toBe('same');
  });

  it('[TP3106-R3-02] recheckActor — 판정은 거절된 요청을 보낸 때의 계정 id 기준: 나 캐시가 이미 새 계정이어도 changed(캐시는 다시 비우지 않음)', async () => {
    const qc = new QueryClient();
    const api = createAppApi(qc, async () => json(200, meOf('tda')));
    // 다른 화면 확인이 나 캐시를 먼저 새 계정으로 바꿔 둔 상태
    qc.setQueryData(ME_QUERY_KEY, meOf('tda'));
    qc.setQueryData(['systems'], ['ERP']);
    const ep = identityEpochNow();
    expect(await recheckActor(api, qc, { sent: ['tmodin'] })).toEqual({ kind: 'changed', me: meOf('tda') });
    expect(qc.getQueryData(['systems'])).toEqual(['ERP']);
    expect(identityEpochNow()).toBe(ep);
    // 보낸 id가 없으면(헤더 빠짐) 나 캐시 기준 → 같은 계정
    expect(await recheckActor(api, qc, { sent: [null] })).toEqual({ kind: 'same' });
    // 보낸 id가 지금 계정이고 나 캐시가 앞 계정이면 정체 전환은 캐시 기준(나 밖 캐시 비움 · epoch 오름) — 거절 판정은 같은 계정
    qc.setQueryData(ME_QUERY_KEY, meOf('tmodin'));
    expect(await recheckActor(api, qc, { sent: ['tda'] })).toEqual({ kind: 'same' });
    expect(qc.getQueryData(['systems'])).toBeUndefined();
    expect(identityEpochNow()).toBe(ep + 1);
    expect(qc.getQueryData<{ id: string }>(ME_QUERY_KEY)!.id).toBe('tda');
  });
});

describe('③ 화면 흐름 — 셸(ActorMismatchWatch)', () => {
  const NEXT = 'Fresh!pw2y';
  /** 마이페이지 › 보안에서 비밀번호 변경을 보낸다 — 응답은 f.password 차례 */
  async function sendPwChange(f: FakeAuth) {
    const actors: Array<[string, string | null]> = [];
    const responder: Responder = (url, init) => {
      actors.push([`${init.method ?? 'GET'} ${url.replace('/api/v1', '')}`, new Headers(init.headers).get(ACTOR_HEADER)]);
      return f.responder(url, init);
    };
    const view = renderApp('/mypage#security', responder, undefined, undefined, { appApi: true });
    await screen.findByLabelText('지금 비밀번호');
    const type = (label: string, v: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: v } });
    type('지금 비밀번호', 'Old!pw1234');
    type('새 비밀번호', NEXT);
    type('새 비밀번호 확인', NEXT);
    fireEvent.click(screen.getByRole('button', { name: '비밀번호 변경' }));
    return { view, actors };
  }
  const location = () => screen.getByTestId('location').textContent;
  const meCalls = (actors: Array<[string, string | null]>) => actors.filter(([k]) => k === 'GET /auth/me').length;

  it('[F-721] 409 → /auth/me 다시 확인 → 계정이 바뀌었으면 캐시 비움 · 첫 화면 · 바뀐 계정 안내(‘다른 탭’ 표현 없음)', async () => {
    const f = fakeAuth(meOf('tmodin'));
    // 다른 곳에서 tda로 로그인해 쿠키가 바뀐 상태 — 서버가 거절하고, 이제 /auth/me는 tda
    f.password.push({ status: 409, body: MISMATCH, me: meOf('tda') });
    const { view, actors } = await sendPwChange(f);
    await waitFor(() => expect(location()).toBe('/'));
    expect(actors.find(([k]) => k === 'POST /auth/password')![1]).toBe('tmodin');
    const text = actorChangedText(meOf('tda'));
    expect(await screen.findByText(text)).toBeTruthy();
    expect(text).not.toContain('다른 탭');
    expect(view.queryClient.getQueryData<{ id: string }>(ME_QUERY_KEY)!.id).toBe('tda');
    // 보낸 쓰기는 다시 보내지 않는다(같은 멱등 키 재사용 없음)
    expect(actors.filter(([k]) => k === 'POST /auth/password')).toHaveLength(1);
  });

  it('[F-721] 409 → /auth/me 다시 확인 → 같은 계정(헤더 빠짐 등)이면 화면은 그대로 · 오류 안내', async () => {
    const f = fakeAuth(meOf('tmodin'));
    f.password.push({ status: 409, body: { ...MISMATCH, detail: { reason: 'missing' } } });
    const { actors } = await sendPwChange(f);
    expect(await screen.findByText(ACTOR_SAME_TEXT)).toBeTruthy();
    // 거절 뒤 /auth/me를 다시 물었다
    const post = actors.findIndex(([k]) => k === 'POST /auth/password');
    expect(meCalls(actors.slice(post + 1))).toBeGreaterThanOrEqual(1);
    expect(location()).toBe('/mypage');
    expect(actors.filter(([k]) => k === 'POST /auth/password')).toHaveLength(1);
    // 안내는 셸 한 번만 — 화면 자체 실패 문구(서버 문구 · ‘바꾸지 않았습니다’)를 함께 내지 않는다(TP3003-02)
    expect(screen.queryByText(/이 화면을 연 뒤 로그인한 계정이 바뀌었습니다/)).toBeNull();
    expect(screen.getAllByText(ACTOR_SAME_TEXT)).toHaveLength(1);
  });

  it('[TP3106-R4-01] 확인을 기다리는 중 다른 계정의 두 번째 409가 도착하면(첫 거절은 헤더 없음) 첫 화면 이동 · 계정 변경 안내', async () => {
    const f = fakeAuth(meOf('tda'));
    let hold: Promise<void> | null = null;
    let asked = 0;
    const responder: Responder = (url, init) => {
      if (hold && url.endsWith('/auth/me')) {
        asked++;
        return hold.then(() => ({ status: 200, body: meOf('tda') }));
      }
      return f.responder(url, init);
    };
    renderApp('/mypage#security', responder, undefined, undefined, { appApi: true });
    await screen.findByLabelText('지금 비밀번호');
    let release!: () => void;
    hold = new Promise<void>((r) => (release = r));
    const refused = watchActorFetch(async () => json(409, MISMATCH));
    // 첫 거절 — 헤더 없음 → 다시 확인 시작(응답 대기)
    await refused('/api/v1/x', { method: 'POST' });
    await waitFor(() => expect(asked).toBe(1));
    // 기다리는 사이 앞 계정(tmodin)으로 보낸 요청의 거절
    await refused('/api/v1/y', { method: 'POST', headers: { [ACTOR_HEADER]: 'tmodin' } });
    expect(asked).toBe(1);
    hold = null;
    release();
    await waitFor(() => expect(location()).toBe('/'));
    expect(await screen.findByText(actorChangedText(meOf('tda')))).toBeTruthy();
    expect(screen.queryByText(ACTOR_SAME_TEXT)).toBeNull();
  });

  /** 나 캐시 tmodin에서 첫 거절(sent 계정)의 확인을 붙잡아 둔 채, 나 캐시가 tda로 바뀐 뒤 헤더 없는 거절이 겹친다 — 확인 응답은 tda */
  async function overlapHeaderless(sent: string) {
    const f = fakeAuth(meOf('tmodin'));
    let hold: Promise<void> | null = null;
    let asked = 0;
    const responder: Responder = (url, init) => {
      if (url.endsWith('/auth/me')) {
        if (hold) {
          asked++;
          return hold.then(() => ({ status: 200, body: meOf('tda') }));
        }
        if (asked) return { status: 200, body: meOf('tda') };
      }
      return f.responder(url, init);
    };
    const view = renderApp('/mypage#security', responder, undefined, undefined, { appApi: true });
    await screen.findByLabelText('지금 비밀번호');
    let release!: () => void;
    hold = new Promise<void>((r) => (release = r));
    const refused = watchActorFetch(async () => json(409, MISMATCH));
    await refused('/api/v1/x', { method: 'POST', headers: { [ACTOR_HEADER]: sent } });
    await waitFor(() => expect(asked).toBe(1));
    // 다른 확인이 나 캐시를 먼저 새 계정으로 바꿔 둔다
    await act(async () => {
      view.queryClient.setQueryData(ME_QUERY_KEY, meOf('tda'));
    });
    await refused('/api/v1/y', { method: 'POST' });
    hold = null;
    release();
  }

  it('[F-1091] 헤더 있는 409(지금 계정)와 헤더 없는 409가 겹치면 — 헤더 없는 쪽에 확인 시작 때의 이전 캐시 계정을 씌우지 않는다(화면 그대로 · 오류 안내)', async () => {
    await overlapHeaderless('tda');
    expect(await screen.findByText(ACTOR_SAME_TEXT)).toBeTruthy();
    expect(location()).toBe('/mypage');
    expect(screen.queryByText(actorChangedText(meOf('tda')))).toBeNull();
  });

  it('[F-1091] 겹친 거절 중 헤더 있는 쪽이 앞 계정이면(실제로 사람이 바뀜) 그대로 첫 화면 이동', async () => {
    await overlapHeaderless('tmodin');
    await waitFor(() => expect(location()).toBe('/'));
    expect(await screen.findByText(actorChangedText(meOf('tda')))).toBeTruthy();
  });
});

describe('④ 로그인 화면 임시 비밀번호 변경의 행위자 거절(TP3003-01 — 셸 밖이라 화면이 직접 처리)', () => {
  /** 임시 비밀번호로 로그인 → 변경 단계에서 바꾸기 — 변경 응답은 f.password 차례 */
  async function changeOnLogin(f: FakeAuth) {
    renderApp('/login', f.responder, undefined, undefined, { appApi: true });
    await screen.findByRole('heading', { name: '로그인' });
    const type = (label: string, v: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: v } });
    type('ID', 'tdatmp');
    type('비밀번호', 'Login!pw1x');
    fireEvent.click(screen.getByRole('button', { name: '로그인' }));
    await waitFor(() => expect(document.querySelector<HTMLFormElement>('#lg-change')!.hidden).toBe(false));
    expect(currentActor()).toBe('tdatmp');
    type('새 비밀번호', 'Fresh!pw2y');
    type('새 비밀번호 확인', 'Fresh!pw2y');
    const epochBeforeSubmit = identityEpochNow();
    fireEvent.click(screen.getByRole('button', { name: '비밀번호 바꾸고 계속' }));
    return epochBeforeSubmit;
  }
  const location = () => screen.getByTestId('location').textContent;
  const loginWithTemp = () => {
    const f = fakeAuth(null);
    f.login.push({ status: 200, body: { ok: true, pwChangeRequired: true }, me: { ...meOf('tdatmp'), pwChangeRequired: true } });
    return f;
  };

  it('[TP3003-01] 409 → /auth/me가 다른 계정이면 보관한 비밀번호 · 로그인 계정을 버리고 첫 화면 · 바뀐 계정 안내', async () => {
    const f = loginWithTemp();
    f.password.push({ status: 409, body: MISMATCH, me: meOf('tda') });
    await changeOnLogin(f);
    await waitFor(() => expect(location()).toBe('/'));
    expect(await screen.findByText(actorChangedText(meOf('tda')))).toBeTruthy();
    expect(currentActor()).toBe('tda');
    expect(f.sent.filter((s) => s.url.endsWith('/auth/password'))).toHaveLength(1);
    expect(f.sent.some((s) => s.url.endsWith('/auth/me'))).toBe(true);
  });

  it('[TP3003-R1-01] 로그인 화면 거절 → 다른 계정 확인은 셸과 같은 계정 전환 경로 — epoch가 오르고 앱 시작 때 설치된 복원 포트가 앞 키를 다시 쓰지 않는다', async () => {
    // 앱 시작 때 설치된 복원 포트 — 앞 계정에서 결과 모름으로 끝나 키를 간직하고 있다
    const keys: string[] = [];
    const portApi = {
      call: (_op: string, o: { headers: Record<string, string> }) => {
        keys.push(o.headers['Idempotency-Key']!);
        return Promise.resolve({ ok: false, status: 503, error: { code: 'INTERNAL', message: 'x' } });
      },
    } as unknown as ApiClient;
    const port = apiCheckpointPort(portApi);
    const req = { area: 'A1', ver: 2, cp: { id: 'cp1' }, keys: 'all', baseSeq: 3 } as never;
    await port.restore(req);
    await port.restore(req);
    expect(keys[1]).toBe(keys[0]); // 같은 정체 · 결과 모름 → 같은 키
    const f = loginWithTemp();
    f.password.push({ status: 409, body: MISMATCH, me: meOf('tda') });
    const before = await changeOnLogin(f);
    await waitFor(() => expect(location()).toBe('/'));
    expect(identityEpochNow()).toBe(before + 1);
    await port.restore(req);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it('[TP3003-R1-01] recheckActor — 나 캐시가 비었어도 알려 준 앞 계정과 다르면 epoch를 올리고 나를 새 계정으로', async () => {
    const qc = new QueryClient();
    const api = { call: () => Promise.resolve({ ok: true, data: meOf('tda') }) } as unknown as ApiClient;
    const before = identityEpochNow();
    const out = await recheckActor(api, qc, { prevId: 'tdatmp' });
    expect(out).toEqual({ kind: 'changed', me: meOf('tda') });
    expect(identityEpochNow()).toBe(before + 1);
    expect(qc.getQueryData(ME_QUERY_KEY)).toEqual(meOf('tda'));
    // 같은 계정이면 epoch 그대로 · 'same'
    expect(await recheckActor(api, qc, { prevId: 'tda' })).toEqual({ kind: 'same' });
    expect(identityEpochNow()).toBe(before + 1);
  });

  it('[TP3003-R2-01] recheckActor — /auth/me 응답이 도착한 뒤 · 처리 전에 취소되면 캐시 · epoch · 계정 전환 · 무효화 없이 끊는다(TP108-03)', async () => {
    // 응답(다른 계정)이 도착한 바로 그 순간 화면을 떠남(abort) — 처리는 그 뒤에 이어진다
    const qc = new QueryClient();
    qc.setQueryData(['systems'], ['ERP']);
    const ac = new AbortController();
    const api = {
      call: () => {
        ac.abort();
        return Promise.resolve({ ok: true, data: meOf('tda') });
      },
    } as unknown as ApiClient;
    const before = identityEpochNow();
    await expect(recheckActor(api, qc, { prevId: 'tdatmp', signal: ac.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(identityEpochNow()).toBe(before);
    expect(qc.getQueryData(ME_QUERY_KEY)).toBeUndefined();
    expect(qc.getQueryData(['systems'])).toEqual(['ERP']);

    // 실패 응답(401)이 도착한 뒤 취소돼도 나 조회를 무효화하지 않는다
    qc.setQueryData(ME_QUERY_KEY, meOf('tmodin'));
    const ac2 = new AbortController();
    const failing = {
      call: () => {
        ac2.abort();
        return Promise.resolve({ ok: false, status: 401, error: { code: 'SESSION_EXPIRED', message: 'x' } });
      },
    } as unknown as ApiClient;
    await expect(recheckActor(failing, qc, { signal: ac2.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(qc.getQueryState(ME_QUERY_KEY)!.isInvalidated).toBe(false);
    expect(qc.getQueryData(ME_QUERY_KEY)).toEqual(meOf('tmodin'));
    expect(identityEpochNow()).toBe(before);
  });

  it('[TP3003-01] 409 → /auth/me가 같은 계정이면 변경 단계에 남아 오류 안내(서버 문구 · 업무 해석 없음)', async () => {
    const f = loginWithTemp();
    f.password.push({ status: 409, body: { ...MISMATCH, detail: { reason: 'missing' } } });
    await changeOnLogin(f);
    expect(await screen.findByText(ACTOR_SAME_TEXT)).toBeTruthy();
    expect(location()).toBe('/login');
    expect(document.querySelector<HTMLFormElement>('#lg-change')!.hidden).toBe(false);
    expect(screen.queryByText(/이 화면을 연 뒤 로그인한 계정이 바뀌었습니다/)).toBeNull();
    expect(currentActor()).toBe('tdatmp');
  });

  it('[TP3003-01] 409 → /auth/me 확인 실패(세션 없음)면 로그인 단계로 돌아가고 로그인 계정을 버린다', async () => {
    const f = loginWithTemp();
    f.password.push({ status: 409, body: MISMATCH, me: null });
    await changeOnLogin(f);
    await waitFor(() => expect(document.querySelector<HTMLFormElement>('#lg-change')!.hidden).toBe(true));
    expect(currentActor()).toBeNull();
    expect(location()).toBe('/login');
  });
});
