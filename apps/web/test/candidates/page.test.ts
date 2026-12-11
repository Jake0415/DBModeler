// @vitest-environment jsdom
// 후보 큐 화면(SC-14) — 가짜 서버로 목록 · 선택 · 주소 · 처리 · 실패를 본다.
import { createElement } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { createApiClient, type CandidateDetail } from '@neodb/api-client';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ApiContext, MeContext } from '../../src/context';
import { CandidatePanel } from '../../src/pages/candidates/CandidatePanel';
import { renderApp } from '../render';
import { meOf } from '../fixtures';
import { cand, candServer, std } from './server';

afterEach(cleanup);
const $ = (s: string) => document.querySelector(s) as HTMLElement;
const loc = () => decodeURIComponent(screen.getByTestId('location').textContent ?? '').replaceAll('+', ' ');
const foot = () => within($('#cd-foot'));
const name = () => $('#cd-name').textContent;
const open = (list: CandidateDetail[], q = '', who = 'tda') => {
  const s = candServer(meOf(who), list);
  renderApp(`/candidates${q}`, s.responder);
  return s;
};
const L = () => [
  cand({ id: 'c1', name: '수령자', similar: { ...std }, abbr: 'RCP' }),
  cand({ id: 'c2', name: '<b>&"x', kind: 'term', openRequest: { docId: 'REQ-2026-0009', itemKey: 'i1' }, createdBy: { id: 'u9', name: null } }),
  cand({ id: 'c3', name: '납기', state: 'rejected', closed: { state: 'rejected', why: '<i>안 씀', by: { id: 'tda', name: 'DA' }, at: '', standard: null } }),
  cand({ id: 'c4', name: '전환됨', state: 'converting', doc: { id: 'REQ-2026-0001', visible: true } }),
  cand({ id: 'c5', name: '숨은신청', state: 'converting', doc: { id: null, visible: false } }),
];

describe('[SC-14] 후보 큐', () => {
  it('대기 큐는 첫 후보를 저절로 열고, 글자는 그대로 보인다 [BH-candidates-038]', async () => {
    open(L());
    await waitFor(() => expect(name()).toBe('수령자'));
    expect($('#clh').textContent).toContain('2건 · 같은 이름은');
    await waitFor(() => expect(loc()).toBe('/candidates?sel=c1'));
    fireEvent.click(screen.getByText('<b>&"x'));
    await waitFor(() => expect(name()).toBe('<b>&"x'));
    expect($('#crows b').innerHTML).not.toContain('<b>');
    expect(foot().getByText('REQ-2026-0009에 연결')).toBeTruthy();
    expect(foot().queryByText('기존 표준어 사용 안내')).toBeNull();
    expect(foot().getByText('용어 신청으로 전환').getAttribute('href')).toBe('/dictionary?cand=c2');
    fireEvent.click(screen.getByRole('button', { name: /^반려/, pressed: false }));
    fireEvent.click(await screen.findByText('납기'));
    await waitFor(() => expect($('#cd-body').textContent).toContain('반려 — <i>안 씀'));
  });

  it('칩을 바꾸면 선택이 풀리고, 볼 수 없는 신청은 번호 없이, × 닫기 뒤 다시 저절로 열지 않는다', async () => {
    open(L());
    await waitFor(() => expect(name()).toBe('수령자'));
    fireEvent.click(screen.getByRole('button', { name: '상세 닫기 — 후보는 그대로' }));
    await waitFor(() => expect($('#pn-cand').className).toBe('rpanel'));
    expect(loc()).toBe('/candidates');
    expect((document.activeElement as HTMLElement).dataset.c).toBe('c1');
    fireEvent.click(screen.getByRole('button', { name: /^신청 전환/ }));
    const row = (await screen.findByText('숨은신청')).closest('tr')!;
    expect(row.textContent).not.toContain('REQ');
    expect(screen.getByRole('link', { name: 'REQ-2026-0001' }).getAttribute('href')).toBe('/approvals?doc=REQ-2026-0001');
    expect(loc()).toBe('/candidates?f=신청 전환');
    expect(name()).toBe('후보를 고르세요');
    fireEvent.keyDown(row, { key: 'Enter' });
    await waitFor(() => expect(name()).toBe('숨은신청'));
    expect(foot().queryByText('결재 보기')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '상태 필터 지우기' }));
    await waitFor(() => expect((document.activeElement as HTMLElement).textContent).toContain('대기'));
  });

  it('?c=는 그 후보의 상태로, ?sel=은 필터에 있을 때만, 없는 후보는 선택 해제', async () => {
    open(L(), '?c=c3');
    await waitFor(() => expect(loc()).toBe('/candidates?f=반려&sel=c3'));
    expect(name()).toBe('납기');
    cleanup();
    open(L(), `?f=${encodeURIComponent('등록 완료')}&sel=c3`);
    await waitFor(() => expect(loc()).toBe('/candidates?f=등록 완료'));
    expect($('#crows').textContent).toContain('‘등록 완료’ 후보가 없습니다');
    cleanup();
    open(L(), '?c=zz');
    await waitFor(() => expect(loc()).toBe('/candidates?sel=c1'));
  });

  it('빈 상태 — 후보가 없음 · 모두 처리', async () => {
    open([]);
    expect(await screen.findByText('아직 등록된 후보가 없습니다')).toBeTruthy();
    cleanup();
    open([cand({ state: 'done' })]);
    expect(await screen.findByText('대기 중인 후보를 모두 처리했습니다')).toBeTruthy();
  });

  it('cand.decide가 없으면 안내만', async () => {
    open(L(), '', 'tmod');
    await waitFor(() => expect(name()).toBe('수령자'));
    expect($('#cd-foot').textContent).toBe('후보 처리는 DA만 할 수 있습니다 — 내가 등록한 후보의 처리 결과는 알림으로 받습니다.');
  });

  it('임시 비밀번호 DA — 흐리게 + 이유 [BH-candidates-022]', () => {
    const me = { ...meOf('tda'), pwChangeRequired: true };
    const c = cand();
    const ui = (m: typeof me) => createElement(QueryClientProvider, { client: new QueryClient() }, createElement(ApiContext.Provider, { value: createApiClient({}) }, createElement(MeContext.Provider, { value: m }, createElement(MemoryRouter, null, createElement(CandidatePanel, { c, loading: false, failed: false, onRetry: async () => true, onClose: () => {} })))));
    render(ui(me));
    for (const b of [screen.getByText('반려'), screen.getByText('단어 신청으로 전환')]) expect(b.getAttribute('aria-disabled')).toBe('true');
    expect($('#cd-foot').textContent).toContain('임시 비밀번호를 바꾼 뒤 처리할 수 있습니다 — 마이페이지에서 바꾸기');
    expect(screen.getByRole('link', { name: '마이페이지에서 바꾸기' }).getAttribute('href')).toBe('/mypage#security');
  });

  it('반려 — 사유가 비면 막고, If-Match로 보낸 뒤 알림 · 다음 후보로', async () => {
    const s = open(L());
    await waitFor(() => expect(name()).toBe('수령자'));
    fireEvent.click(foot().getByText('반려'));
    const dlg = screen.getByRole('dialog');
    expect(document.activeElement!.id).toBe('crej-why');
    expect(dlg.textContent).toContain('발생 위치 1곳의 요청자 김모델에게 앱 알림이 갑니다');
    fireEvent.change($('#crej-why'), { target: { value: '   ' } });
    fireEvent.click($('#crej-go'));
    expect(dlg.textContent).toContain('사유를 입력해야 합니다');
    expect(s.st.posts).toHaveLength(0);
    fireEvent.change($('#crej-why'), { target: { value: ' 안 씀 ' } });
    fireEvent.click($('#crej-go'));
    expect(await screen.findByText('수령자: 반려 — 요청자 1명에게 알림')).toBeTruthy();
    expect(s.st.posts[0]).toMatchObject({ url: '/api/v1/candidates/c1/reject', body: { why: '안 씀' } });
    expect(s.st.posts[0]!.headers.get('If-Match')).toBe('1');
    await waitFor(() => expect(name()).toBe('<b>&"x'));
  });

  it('안내 · 연결 · 다시 열기', async () => {
    const s = open(L());
    await waitFor(() => expect(name()).toBe('수령자'));
    fireEvent.click(foot().getByText('기존 표준어 사용 안내'));
    expect(($('#cstd-msg') as HTMLTextAreaElement).value).toContain('‘수령자’ 대신 같은 뜻의 공통 표준 ‘수신자(RCVR)’를 쓰세요');
    fireEvent.click($('#cstd-go'));
    expect(await screen.findByText('수령자: 기존 표준어 안내 — 요청자 1명에게 알림')).toBeTruthy();
    expect(s.st.posts[0]!.body).toMatchObject({ itemId: 'W-C1' });
    await waitFor(() => expect($('#c-link')).toBeTruthy());
    fireEvent.click($('#c-link'));
    expect(await screen.findByText('<b>&"x 후보를 REQ-2026-0009에 연결했습니다')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^반려/ }));
    fireEvent.click(await screen.findByText('납기'));
    await waitFor(() => expect($('#c-reopen')).toBeTruthy());
    fireEvent.click($('#c-reopen'));
    await waitFor(() => expect(s.st.list.find((x) => x.id === 'c3')!.state).toBe('open'));
    await waitFor(() => expect($('#pn-cand').className).toBe('rpanel'));
  });

  it('409 — 낡은 판은 다시 읽고 입력을 남긴 채 새 rev로, 이미 처리됨은 창을 닫는다', async () => {
    const s = open(L());
    await waitFor(() => expect(name()).toBe('수령자'));
    s.st.fail.push({ status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: 'm', detail: { rev: 5 } } }, { status: 409, body: { code: 'CONFLICT_STATE', message: 'm', detail: { reason: 'state', state: 'guided' } } });
    s.st.list = s.st.list.map((x) => (x.id === 'c1' ? { ...x, rev: 5, placeCount: 2 } : x));
    fireEvent.click(foot().getByText('반려'));
    fireEvent.change($('#crej-why'), { target: { value: '사유' } });
    fireEvent.click($('#crej-go'));
    expect(await screen.findByText(/그사이 후보가 바뀌어 처리하지 않았습니다/)).toBeTruthy();
    await waitFor(() => expect(screen.getByRole('dialog').textContent).toContain('발생 위치 2곳'));
    expect(await screen.findByText('최신 내용을 다시 읽었습니다 — 확인하고 다시 처리하세요')).toBeTruthy();
    await waitFor(() => expect($('#crej-go').getAttribute('aria-disabled')).toBeNull());
    expect(($('#crej-why') as HTMLTextAreaElement).value).toBe('사유');
    fireEvent.click($('#crej-go'));
    expect(await screen.findByText(/다른 사람이 이 후보를 처리했습니다/)).toBeTruthy();
    expect(s.st.posts[1]!.headers.get('If-Match')).toBe('5');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('409 뒤 새 내용을 못 읽으면 처리를 모두 막고 [다시 읽기]를 보인다 — 읽은 뒤에만 풀린다', async () => {
    const s = open(L());
    await waitFor(() => expect(name()).toBe('수령자'));
    s.st.fail.push({ status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: 'm', detail: { rev: 5 } } });
    s.st.getFail.push('network', 'network');
    s.st.list = s.st.list.map((x) => (x.id === 'c1' ? { ...x, rev: 5, placeCount: 2 } : x));
    fireEvent.click(foot().getByText('반려'));
    fireEvent.change($('#crej-why'), { target: { value: '사유' } });
    fireEvent.click($('#crej-go'));
    const dlg = () => within(screen.getByRole('dialog'));
    expect(await dlg().findByText('최신 내용을 읽지 못했습니다 — 다시 읽은 뒤 처리할 수 있습니다')).toBeTruthy();
    expect(screen.queryByText(/다시 읽었습니다/)).toBeNull();
    expect($('#crej-go').getAttribute('aria-disabled')).toBe('true');
    fireEvent.click($('#crej-go'));
    fireEvent.click(dlg().getByRole('button', { name: '다시 읽기' }));
    await waitFor(() => expect(s.st.getFail).toHaveLength(0));
    fireEvent.click(await dlg().findByRole('button', { name: '다시 읽기' }));
    expect(await screen.findByText('최신 내용을 다시 읽었습니다 — 확인하고 다시 처리하세요')).toBeTruthy();
    expect(s.st.posts).toHaveLength(1);
    await waitFor(() => expect($('#crej-go').getAttribute('aria-disabled')).toBeNull());
    fireEvent.click($('#crej-go'));
    await waitFor(() => expect(s.st.posts).toHaveLength(2));
    expect(s.st.posts[1]!.headers.get('If-Match')).toBe('5');
  });

  it('창 없이 처리(연결)하다 409 — 아래 단추가 모두 흐려지고 [다시 읽기]가 보인다', async () => {
    const t = open([cand({ id: 'c2', similar: { ...std }, openRequest: { docId: 'REQ-2026-0009', itemKey: 'i1' } })]);
    t.st.fail.push({ status: 409, body: { code: 'CONFLICT_STATE', message: 'm', detail: { reason: 'doc' } } });
    await screen.findByText('REQ-2026-0009에 연결');
    t.st.getFail.push({ status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } });
    fireEvent.click(foot().getByText('REQ-2026-0009에 연결'));
    await foot().findByRole('button', { name: '다시 읽기' });
    for (const x of ['반려', '기존 표준어 사용 안내', 'REQ-2026-0009에 연결', '단어 신청으로 전환']) expect(foot().getByText(x).getAttribute('aria-disabled'), x).toBe('true');
    fireEvent.click(foot().getByText('반려'));
    fireEvent.click(foot().getByText('기존 표준어 사용 안내'));
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(foot().getByRole('button', { name: '다시 읽기' }));
    await waitFor(() => expect(foot().getByText('반려').getAttribute('aria-disabled')).toBeNull());
    expect(foot().getByText('단어 신청으로 전환').getAttribute('href')).toBe('/dictionary?cand=c2');
  });

  it('다른 탭에서 사용자가 바뀌었으면 보내지 않는다', async () => {
    const s = open(L());
    await waitFor(() => expect(name()).toBe('수령자'));
    fireEvent.click(foot().getByText('반려'));
    fireEvent.change($('#crej-why'), { target: { value: '사유' } });
    s.auth.state.me = meOf('tmod');
    fireEvent.click($('#crej-go'));
    expect(await screen.findByText(/다른 탭에서 사용자가 바뀌었습니다\(지금 /)).toBeTruthy();
    expect(s.st.posts).toHaveLength(0);
  });

  it('목록 · 상세 실패 — [다시 시도]', async () => {
    const s = candServer(meOf('tda'), L());
    s.st.listFail.push('network');
    renderApp('/candidates', s.responder);
    fireEvent.click(await screen.findByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(name()).toBe('수령자'));
    s.st.getFail.push({ status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } });
    fireEvent.click(screen.getByText('<b>&"x'));
    fireEvent.click(await screen.findByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(name()).toBe('<b>&"x'));
  });
});
