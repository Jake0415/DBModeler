// @vitest-environment jsdom
// 설정 › 기관 탭 › 결재(SC-40 — 205 최소분): 사전 신청 최종 승인 토글 · 자기 승인 허용/비허용 · 마지막 변경 · 저장 바(사유 · If-Match ver · 409) · 권한.
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ApprovalPolicy } from '@neodb/api-client';
import { renderApp, type Responder } from './render';
import { fakeAppr, sentOf } from './apprServer';
import { meOf, userItem } from './fixtures';
import { LAST_PAGE_MAX, LAST_UNKNOWN, findRowLast, isRowAudit, lastText, finText, rowLastText, orgChanges, orgDirtyN, orgEdit, orgRebase, orgView } from '../src/pages/settings/org/orgRules';

afterEach(() => cleanup());

const POLICY: ApprovalPolicy = { finalDict: true, selfAppr: false, ver: 3, updatedAt: '2026-12-01T02:00:00.000Z', updatedBy: 'tadm' };
const ev = (act: string, target: string, id: string, name: string, at: string) => ({ id: String(Math.random()), at, actor: { id, name }, act, target, why: '' });
/** 감사(최신이 앞) — 결재선은 시험 Admin(12-01), 자기 승인은 기관 담당(12-03), 시스템 대상 결재선 변경(12-05)은 기관 행 기준이 아니다 */
const AUDIT = [ev('설정 변경 — 결재선', '통합ERP (ERP)', 'tadm', '시험 Admin', '2026-12-05T02:00:00.000Z'), ev('설정 변경 — 자기 승인', '기관·시스템 설정', 'town', '기관 담당', '2026-12-03T02:00:00.000Z'), ev('설정 변경 — 결재선', '기관·시스템 설정', 'tadm', '시험 Admin', '2026-12-01T02:00:00.000Z')];
const loc = () => screen.getByTestId('location').textContent ?? '';
const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s);
/** 결재 정책 + 사용자 목록(기관 담당자 수 · 마지막 변경 이름) */
const open = async (path = '/settings#org', who = 'tadm', policy: Partial<ApprovalPolicy> = POLICY) => {
  const f = fakeAppr(meOf(who), [], policy);
  const users = [userItem({ id: 'tadm', name: '시험 Admin', roles: ['admin'] }), userItem({ id: 'town', roles: ['owner'] }), userItem({ id: 'town2', roles: ['owner'], status: 'stopped' })];
  const responder: Responder = (url, init) => {
    const u = new URL(url, 'http://x');
    if (u.pathname === '/api/v1/users') return { status: 200, body: { items: users, nextCursor: null } };
    // 감사 목록(최신이 앞) — 행 이름 검색(q)으로 거른다. 행마다 마지막 변경이 다르다(BH-settings-024)
    if (u.pathname === '/api/v1/audit/events') { const q = u.searchParams.get('q') ?? ''; return { status: 200, body: { items: AUDIT.filter((x) => x.act.includes(q.replace(/^설정 변경 — /, ''))), nextCursor: null } }; }
    return f.responder(url, init);
  };
  const view = renderApp(path, responder, '2026-12-07');
  return { f, view };
};
const saveWith = async (why: string) => {
  fireEvent.click(screen.getByRole('button', { name: '저장' }));
  const dlg = await screen.findByRole('dialog', { name: /^결재 정책( 저장| — 기관 담당자 확인 요청)$/ });
  if (why) fireEvent.change(within(dlg).getByLabelText(/사유/), { target: { value: why } });
  fireEvent.click(within(dlg).getByRole('button', { name: /^(저장|확인)$/ }));
  return dlg;
};

describe('순수 함수', () => {
  it('[BH-settings-021] 사전 신청 최종 승인 옆 글 — 켬 = 사용 · 기관 담당자 n명, 끔 = DA 승인으로 반영', () => {
    expect(finText(true, 1)).toBe('사용 · 기관 담당자 역할 1명');
    expect(finText(true, null)).toBe('사용 · 기관 담당자 역할');
    expect(finText(false, 3)).toBe('사용 안 함 — DA 승인으로 반영');
  });
  it('[BH-settings-024] 마지막 변경 — 이름 · 날짜, 기록이 없으면 빈 글', () => {
    // 목업 settings.html 436 — 행 이름이 든 최신 감사(대상 ‘기관·시스템 설정’)의 사람 · 날짜, 없으면 빈 글
    expect(rowLastText(AUDIT, '결재선')).toBe('마지막 변경: 시험 Admin · 2026-12-01');
    expect(rowLastText(AUDIT, '자기 승인')).toBe('마지막 변경: 기관 담당 · 2026-12-03');
    expect(rowLastText([], '결재선')).toBe('');
    expect(rowLastText(undefined, '결재선')).toBe('');
  });
  // TP4G6S7-03 — 첫 페이지에 기대지 않는다: act · 대상 정확 일치 · 다음 페이지 · 상한
  const pages = (...ps: Array<ReturnType<typeof ev>[]>) => {
    const asked: Array<string | null> = [];
    const page = async (cursor: string | null) => {
      asked.push(cursor);
      const i = cursor === null ? 0 : Number(cursor);
      return { items: ps[i] ?? [], nextCursor: i + 1 < ps.length ? String(i + 1) : null };
    };
    return { page, asked };
  };
  const sysLine = (n: number) => Array.from({ length: n }, (_, i) => ev('설정 변경 — 결재선', '통합ERP (ERP)', 'tadm', '시험 Admin', `2026-12-10T0${i % 10}:00:00.000Z`));
  it('[TP4G6S7-03] 마지막 변경 — act · 대상이 정확히 맞는 건만(부분 일치 · 시스템 대상 · 다른 행은 빼고)', async () => {
    const goal = ev('설정 변경 — 결재선 · 운영 목표', '기관·시스템 설정', 'tda', '시험 DA', '2026-12-09T00:00:00.000Z');
    const hit = ev('설정 변경 — 결재선', '기관·시스템 설정', 'town', '기관 담당', '2026-12-02T00:00:00.000Z');
    const { page } = pages([goal, ...sysLine(3), hit]);
    expect(lastText(await findRowLast(page, '결재선'))).toBe('마지막 변경: 기관 담당 · 2026-12-02');
    expect(isRowAudit(goal, '결재선')).toBe(false);
  });
  it('[TP4G6S7-03] 마지막 변경 — 첫 페이지가 시스템 결재선 감사로 차도 다음 페이지(nextCursor)에서 찾는다', async () => {
    const hit = ev('설정 변경 — 결재선', '기관·시스템 설정', 'town', '기관 담당', '2026-12-01T00:00:00.000Z');
    const { page, asked } = pages(sysLine(100), sysLine(100), [hit]);
    expect(lastText(await findRowLast(page, '결재선'))).toBe('마지막 변경: 기관 담당 · 2026-12-01');
    expect(asked).toEqual([null, '1', '2']);
    // 끝까지 없으면 빈 글(기록 없음)
    expect(lastText(await findRowLast(pages(sysLine(2), sysLine(2)).page, '결재선'))).toBe('');
  });
  it('[TP4G6S7-03] 마지막 변경 — 상한(LAST_PAGE_MAX)까지 못 찾고 더 있으면 틀린 이름 · 날짜 대신 ‘확인할 수 없음’', async () => {
    const hit = ev('설정 변경 — 결재선', '기관·시스템 설정', 'town', '기관 담당', '2026-12-01T00:00:00.000Z');
    const many = Array.from({ length: LAST_PAGE_MAX }, () => sysLine(5));
    const { page, asked } = pages(...many, [hit]);
    const r = await findRowLast(page, '결재선');
    expect(r).toBe('unknown');
    expect(asked.length).toBe(LAST_PAGE_MAX);
    expect(lastText(r)).toBe(LAST_UNKNOWN);
    expect(LAST_UNKNOWN).toBe('마지막 변경: 확인할 수 없음(감사 로그에서 찾기)');
  });
  it('[SC-40] 저장 알림 문장 — 바뀐 칸만(목업 settings.html 493 ~ 495)', () => {
    expect(orgChanges(POLICY, POLICY)).toEqual([]);
    expect(orgChanges(POLICY, { finalDict: false, selfAppr: true })).toEqual(['자기 승인: 비허용 → 허용', '결재선: 사전 최종 승인 끔']);
    expect(orgChanges({ finalDict: false, selfAppr: true }, POLICY)).toEqual(['자기 승인: 허용 → 비허용', '결재선: 사전 최종 승인 켬']);
  });
  it('[BH-settings-039] 바뀐 것 수 — 같으면 0', () => {
    expect(orgDirtyN(POLICY, null)).toBe(0);
    expect(orgDirtyN(POLICY, { finalDict: true, selfAppr: false })).toBe(0);
    expect(orgDirtyN(POLICY, { finalDict: false, selfAppr: true })).toBe(2);
  });
});

describe('수정 1(TP2205-01) — 고친 칸만 최신 정책 위에', () => {
  const old = { finalDict: true, selfAppr: false };
  it('편집값은 고친 칸만 — 저장값으로 돌아가면 빠지고, 보이는 값은 최신 정책 + 고친 칸', () => {
    expect(orgEdit(old, null, { selfAppr: true })).toEqual({ selfAppr: true });
    expect(orgEdit(old, { selfAppr: true }, { selfAppr: false })).toBeNull();
    expect(orgView({ finalDict: false, selfAppr: false }, { selfAppr: true })).toEqual({ finalDict: false, selfAppr: true });
    expect(orgDirtyN(old, { selfAppr: true })).toBe(1);
  });
  it('409 뒤 다시 얹기 — 남이 바꾼 다른 칸은 최신 값, 같은 칸을 남도 바꿨으면 내 편집을 빼고 알린다', () => {
    expect(orgRebase(old, { finalDict: false, selfAppr: false }, { selfAppr: true })).toEqual({ draft: { selfAppr: true }, clash: [] });
    expect(orgRebase(old, { finalDict: true, selfAppr: true }, { selfAppr: true })).toEqual({ draft: null, clash: ['자기 승인'] });
    expect(orgRebase(old, { finalDict: false, selfAppr: true }, { finalDict: false, selfAppr: true })).toEqual({ draft: null, clash: ['사전 신청 최종 승인', '자기 승인'] });
    expect(orgRebase(old, old, null)).toEqual({ draft: null, clash: [] });
  });
  it('[TP2205-01] 서로 다른 칸을 고친 두 관리자 — 재시도가 남이 바꾼 칸을 되돌리지 않는다', async () => {
    const { f } = await open();
    await waitFor(() => expect($('#fin-dict')).not.toBeNull());
    // 다른 관리자가 그사이 최종 승인을 껐다(ver 4)
    f.policy = { ...f.policy, ver: 4, finalDict: false };
    fireEvent.click($('#self-on')!);
    await saveWith('겸임자 지원');
    await screen.findByText('저장하지 않았습니다. 그사이 다른 사람이 먼저 바꿨습니다. 최신 상태를 다시 불러온 뒤 고치세요');
    await waitFor(() => expect($<HTMLInputElement>('#fin-dict')!.checked).toBe(false));
    expect($<HTMLInputElement>('#self-on')!.checked).toBe(true);
    expect($('#sb-msg')?.textContent).toContain('저장하지 않은 변경 1건');
    await saveWith('겸임자 지원');
    await waitFor(() => expect(sentOf(f, 'PUT', '/api/v1/approval-policy').length).toBe(2));
    const s = sentOf(f, 'PUT', '/api/v1/approval-policy')[1]!;
    expect(s.headers.get('if-match')).toBe('4');
    expect(s.body).toEqual({ finalDict: false, selfAppr: true, why: '겸임자 지원' });
    expect(f.policy).toMatchObject({ finalDict: false, selfAppr: true, ver: 5 });
  });
  it('[TP2205-R1-01] 409 뒤 최신 정책을 받는 동안 편집 · 되돌리기 · 저장을 잠그고, 끝나면 저장 시점 편집만 다시 얹는다', async () => {
    const { f } = await open();
    await waitFor(() => expect($('#fin-dict')).not.toBeNull());
    f.policy = { ...f.policy, ver: 4, finalDict: false };
    let release!: () => void;
    f.queue.getPolicy = [new Promise((res) => (release = () => res({ status: 200, body: f.policy })))];
    fireEvent.click($('#self-on')!);
    await saveWith('겸임자 지원');
    await screen.findByText('최신 정책을 확인하는 중');
    expect($<HTMLInputElement>('#fin-dict')!.disabled).toBe(true);
    expect($<HTMLInputElement>('#self-on')!.disabled).toBe(true);
    expect($<HTMLInputElement>('#self-off')!.disabled).toBe(true);
    expect($<HTMLButtonElement>('#sb-revert')!.disabled).toBe(true);
    expect($<HTMLButtonElement>('#sb-save')!.disabled).toBe(true);
    // 잠긴 동안 누른 것은 반영되지 않는다
    fireEvent.click($('#sb-revert')!);
    fireEvent.click($('#self-off')!);
    expect($<HTMLInputElement>('#self-on')!.checked).toBe(true);
    release();
    await waitFor(() => expect(screen.queryByText('최신 정책을 확인하는 중')).toBeNull());
    expect($<HTMLInputElement>('#fin-dict')!.checked).toBe(false);
    expect($<HTMLInputElement>('#self-on')!.checked).toBe(true);
    expect($<HTMLInputElement>('#self-on')!.disabled).toBe(false);
    expect($('#sb-msg')?.textContent).toContain('저장하지 않은 변경 1건');
    // 끝난 뒤 되돌리기는 다시 된다
    fireEvent.click($('#sb-revert')!);
    expect($<HTMLInputElement>('#self-on')!.checked).toBe(false);
  });
  const expectLocked = () => {
    expect($<HTMLInputElement>('#fin-dict')!.disabled).toBe(true);
    expect($<HTMLInputElement>('#self-on')!.disabled).toBe(true);
    expect($<HTMLInputElement>('#self-off')!.disabled).toBe(true);
    expect($<HTMLButtonElement>('#sb-revert')!.disabled).toBe(true);
    expect($<HTMLButtonElement>('#sb-save')!.disabled).toBe(true);
  };
  it('[TP2205-R2-01] 409 뒤 최신 정책을 받는 중 다른 탭에 갔다 와도 잠금 · 표시가 남고, 응답이 오면 풀린다', async () => {
    const { f } = await open();
    await waitFor(() => expect($('#fin-dict')).not.toBeNull());
    f.policy = { ...f.policy, ver: 4, finalDict: false };
    let release!: () => void;
    f.queue.getPolicy = [new Promise((res) => (release = () => res({ status: 200, body: f.policy })))];
    fireEvent.click($('#self-on')!);
    await saveWith('겸임자 지원');
    await screen.findByText('최신 정책을 확인하는 중');
    fireEvent.click(screen.getByRole('tab', { name: '시스템' }));
    await waitFor(() => expect($('#fin-dict')).toBeNull());
    fireEvent.click(await screen.findByRole('tab', { name: /^기관( — 저장하지 않은 변경 \d+건)?$/ }));
    await waitFor(() => expect($('#fin-dict')).not.toBeNull());
    expect(screen.getByText('최신 정책을 확인하는 중')).toBeTruthy();
    expectLocked();
    fireEvent.click($('#self-off')!);
    fireEvent.click($('#sb-revert')!);
    expect($<HTMLInputElement>('#self-on')!.checked).toBe(true);
    release();
    await waitFor(() => expect(screen.queryByText('최신 정책을 확인하는 중')).toBeNull());
    expect($<HTMLInputElement>('#fin-dict')!.checked).toBe(false);
    expect($<HTMLInputElement>('#self-on')!.checked).toBe(true);
    expect($<HTMLInputElement>('#self-on')!.disabled).toBe(false);
    expect($('#sb-msg')?.textContent).toContain('저장하지 않은 변경 1건');
    await saveWith('겸임자 지원');
    await waitFor(() => expect(sentOf(f, 'PUT', '/api/v1/approval-policy').length).toBe(2));
    expect(sentOf(f, 'PUT', '/api/v1/approval-policy')[1]!.headers.get('if-match')).toBe('4');
  });
  it('[TP2205-R3-01] 복구 요청 지연 중 탭 왕복 — 돌아와서 일반 정책 조회가 실패해도 오류 화면이 ‘확인 중’을 가리지 않고, 복구가 끝나면 풀린다', async () => {
    const { f } = await open();
    await waitFor(() => expect($('#fin-dict')).not.toBeNull());
    f.policy = { ...f.policy, ver: 4, finalDict: false };
    let release!: () => void;
    const fail500 = { status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } };
    // 첫째 = 409 복구 요청(지연), 둘째 = 돌아왔을 때의 일반 조회(실패)
    f.queue.getPolicy = [new Promise((res) => (release = () => res({ status: 200, body: f.policy }))), fail500];
    fireEvent.click($('#self-on')!);
    await saveWith('겸임자 지원');
    await screen.findByText('최신 정책을 확인하는 중');
    fireEvent.click(screen.getByRole('tab', { name: '시스템' }));
    await waitFor(() => expect($('#fin-dict')).toBeNull());
    fireEvent.click(await screen.findByRole('tab', { name: /^기관( — 저장하지 않은 변경 \d+건)?$/ }));
    await waitFor(() => expect(f.queue.getPolicy!.length).toBe(0));
    await act(async () => void (await new Promise((r) => setTimeout(r, 30))));
    expect($('#org-err')).toBeNull();
    expect(screen.getByText('최신 정책을 확인하는 중')).toBeTruthy();
    expectLocked();
    release();
    await waitFor(() => expect(screen.queryByText('최신 정책을 확인하는 중')).toBeNull());
    expect($('#org-err')).toBeNull();
    expect($<HTMLInputElement>('#fin-dict')!.checked).toBe(false);
    expect($<HTMLInputElement>('#self-on')!.checked).toBe(true);
    expect($<HTMLInputElement>('#self-on')!.disabled).toBe(false);
    expect($('#sb-msg')?.textContent).toContain('저장하지 않은 변경 1건');
  });
  it('[TP2205-R3-01] 복구 요청 실패 뒤 탭 왕복 + 일반 조회도 실패 — 잠긴 채 [다시 시도]가 보이고, 다시 시도가 복구 요청을 보내 성공하면 풀린다', async () => {
    const { f } = await open();
    await waitFor(() => expect($('#fin-dict')).not.toBeNull());
    f.policy = { ...f.policy, ver: 4, finalDict: false };
    const fail500 = { status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } };
    f.queue.getPolicy = [fail500, fail500];
    fireEvent.click($('#self-on')!);
    await saveWith('겸임자 지원');
    await screen.findByText(/^최신 정책을 확인하지 못했습니다/);
    fireEvent.click(screen.getByRole('tab', { name: '시스템' }));
    await waitFor(() => expect($('#fin-dict')).toBeNull());
    fireEvent.click(await screen.findByRole('tab', { name: /^기관( — 저장하지 않은 변경 \d+건)?$/ }));
    await waitFor(() => expect(f.queue.getPolicy!.length).toBe(0));
    await act(async () => void (await new Promise((r) => setTimeout(r, 30))));
    expect($('#org-err')).toBeNull();
    await screen.findByText(/^최신 정책을 확인하지 못했습니다/);
    expectLocked();
    const gets = sentOf(f, 'GET', '/api/v1/approval-policy').length;
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(screen.queryByText(/^최신 정책을 확인하지 못했습니다/)).toBeNull());
    await waitFor(() => expect($<HTMLInputElement>('#self-on')!.disabled).toBe(false));
    expect(sentOf(f, 'GET', '/api/v1/approval-policy').length).toBeGreaterThan(gets);
    expect($('#org-err')).toBeNull();
    expect($<HTMLInputElement>('#fin-dict')!.checked).toBe(false);
    expect($<HTMLInputElement>('#self-on')!.checked).toBe(true);
    await saveWith('겸임자 지원');
    await waitFor(() => expect(sentOf(f, 'PUT', '/api/v1/approval-policy').length).toBe(2));
    expect(sentOf(f, 'PUT', '/api/v1/approval-policy')[1]!.headers.get('if-match')).toBe('4');
  });
  it('[TP2205-R2-01] 409 뒤 최신 정책을 받지 못하면 캐시 정책을 최신으로 쓰지 않고 잠긴 채 [다시 시도] — 탭을 오가도 그대로, 성공하면 풀린다', async () => {
    const { f } = await open();
    await waitFor(() => expect($('#fin-dict')).not.toBeNull());
    f.policy = { ...f.policy, ver: 4, finalDict: false };
    f.queue.getPolicy = [{ status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } }];
    fireEvent.click($('#self-on')!);
    await saveWith('겸임자 지원');
    await screen.findByText(/^최신 정책을 확인하지 못했습니다/);
    expectLocked();
    expect(screen.getByRole('button', { name: '다시 시도' })).toBeTruthy();
    expect($('#org-err')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: '시스템' }));
    fireEvent.click(await screen.findByRole('tab', { name: /^기관( — 저장하지 않은 변경 \d+건)?$/ }));
    await waitFor(() => expect($('#fin-dict')).not.toBeNull());
    await screen.findByText(/^최신 정책을 확인하지 못했습니다/);
    expectLocked();
    expect(sentOf(f, 'PUT', '/api/v1/approval-policy').length).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(screen.queryByText(/^최신 정책을 확인하지 못했습니다/)).toBeNull());
    await waitFor(() => expect($<HTMLInputElement>('#self-on')!.disabled).toBe(false));
    expect($<HTMLInputElement>('#fin-dict')!.checked).toBe(false);
    expect($<HTMLInputElement>('#self-on')!.checked).toBe(true);
    await saveWith('겸임자 지원');
    await waitFor(() => expect(sentOf(f, 'PUT', '/api/v1/approval-policy').length).toBe(2));
    expect(sentOf(f, 'PUT', '/api/v1/approval-policy')[1]!.headers.get('if-match')).toBe('4');
    expect(f.policy).toMatchObject({ finalDict: false, selfAppr: true, ver: 5 });
  });
  it('[TP2205-01] 같은 칸을 남도 바꿨으면 내 편집을 빼고 다시 확인하라고 알린다', async () => {
    const { f } = await open();
    await waitFor(() => expect($('#fin-dict')).not.toBeNull());
    f.policy = { ...f.policy, ver: 4, selfAppr: true };
    fireEvent.click($('#self-on')!);
    await saveWith('사유');
    await screen.findByText('다른 관리자가 자기 승인도 바꿨습니다. 최신 값을 확인한 뒤 다시 고르세요');
    expect($<HTMLInputElement>('#self-on')!.checked).toBe(true);
    expect(screen.queryByRole('button', { name: '저장' })).toBeNull();
    expect(sentOf(f, 'PUT', '/api/v1/approval-policy').length).toBe(1);
  });
});

describe('기관 탭 · 결재', () => {
  it('[SC-40][BH-settings-021][BH-settings-022][BH-settings-023][BH-settings-024] Admin — 기관 탭(목업 순서 첫째) · 정책 값 · 결재선 템플릿 · 마지막 변경', async () => {
    await open();
    await waitFor(() => expect($<HTMLInputElement>('#fin-dict')).not.toBeNull());
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['기관', '시스템', '사용자 · 역할', '권한표']);
    expect(screen.getByRole('tab', { name: /^기관( — 저장하지 않은 변경 \d+건)?$/ }).getAttribute('aria-selected')).toBe('true');
    expect($<HTMLInputElement>('#fin-dict')!.checked).toBe(true);
    await waitFor(() => expect($('#fin-dict-t')?.textContent).toBe('사용 · 기관 담당자 역할 1명'));
    expect($<HTMLInputElement>('#self-off')!.checked).toBe(true);
    expect($<HTMLInputElement>('#self-on')!.checked).toBe(false);
    await waitFor(() => expect($('[data-last="결재선"]')?.textContent).toBe('마지막 변경: 시험 Admin · 2026-12-01'));
    await waitFor(() => expect($('[data-last="자기 승인"]')?.textContent).toBe('마지막 변경: 기관 담당 · 2026-12-03'));
    expect($('.set-wrap')?.textContent).toContain('저장하면 다음 신청부터 적용됩니다.');
    expect($('.set-wrap')?.textContent).toContain('결재함의 [자기 승인] 버튼이 이 설정을 따릅니다.');
    expect($('.set-wrap')?.textContent).toContain('결재선 템플릿');
    expect($('#setbar')?.classList.contains('show')).toBe(false);
  });
  it('[BH-settings-021] 토글하면 옆 글이 바뀌고 저장 바에 변경 수', async () => {
    await open();
    await waitFor(() => expect($('#fin-dict')).not.toBeNull());
    fireEvent.click($('#fin-dict')!);
    expect($('#fin-dict-t')?.textContent).toBe('사용 안 함 — DA 승인으로 반영');
    expect($('#sb-msg')?.textContent).toContain('저장하지 않은 변경 1건 · 기관');
    fireEvent.click($('#self-on')!);
    expect($('#sb-msg')?.textContent).toContain('저장하지 않은 변경 2건');
    fireEvent.click(screen.getByRole('button', { name: '되돌리기' }));
    expect($<HTMLInputElement>('#fin-dict')!.checked).toBe(true);
    expect($<HTMLInputElement>('#self-off')!.checked).toBe(true);
    await screen.findByText('마지막 저장값으로 되돌렸습니다');
  });
  it('[BH-settings-039][BH-settings-023] 조이는 저장(자기 승인 비허용) — 사유 필수 · If-Match ver · 바로 적용 · 저장됨', async () => {
    const { f } = await open('/settings#org', 'tadm', { ...POLICY, selfAppr: true });
    await waitFor(() => expect($<HTMLInputElement>('#self-on')?.checked).toBe(true));
    fireEvent.click($('#self-off')!);
    const dlg = await saveWith('');
    expect(within(dlg).getByRole('button', { name: '저장' }).getAttribute('aria-disabled')).toBe('true');
    expect(dlg.textContent).toContain('사유를 입력해야 합니다');
    fireEvent.change(within(dlg).getByLabelText(/변경 사유/), { target: { value: '겸임자 업무 지원' } });
    fireEvent.click(within(dlg).getByRole('button', { name: '저장' }));
    await waitFor(() => expect(sentOf(f, 'PUT', '/api/v1/approval-policy').length).toBe(1));
    const s = sentOf(f, 'PUT', '/api/v1/approval-policy')[0]!;
    expect(s.headers.get('if-match')).toBe('3');
    expect(s.body).toEqual({ finalDict: true, selfAppr: false, why: '겸임자 업무 지원' });
    await waitFor(() => expect($('#sb-msg')?.textContent).toMatch(/저장됨 · \d\d:\d\d/));
    // 목업 settings.html 499: 저장 바 ‘저장됨’과 함께 바뀐 결재 정책을 알림으로(G6F37 — MD-41 · SC-40)
    expect(await screen.findByText('저장했습니다 — 자기 승인: 허용 → 비허용. 다음 신청부터 적용되고 감사 로그에 남았습니다', { selector: '.toast *' })).toBeTruthy();
    expect($<HTMLInputElement>('#self-off')!.checked).toBe(true);
    expect(f.policy.ver).toBe(4);
  });
  it('[BH-settings-039] 바뀐 것이 없으면 저장 버튼이 없다(저장 요청 없음)', async () => {
    const { f } = await open();
    await waitFor(() => expect($('#fin-dict')).not.toBeNull());
    expect(screen.queryByRole('button', { name: '저장' })).toBeNull();
    fireEvent.click($('#fin-dict')!);
    fireEvent.click($('#fin-dict')!);
    expect(screen.queryByRole('button', { name: '저장' })).toBeNull();
    expect(sentOf(f, 'PUT', '/api/v1/approval-policy').length).toBe(0);
  });
  it('[BH-settings-039] 다른 사람이 먼저 바꿈(409) → 경합 안내 · 정책을 다시 받는다', async () => {
    const { f } = await open();
    await waitFor(() => expect($('#fin-dict')).not.toBeNull());
    f.policy = { ...f.policy, ver: 4, selfAppr: true };
    fireEvent.click($('#fin-dict')!);
    await saveWith('사유');
    await screen.findByText('저장하지 않았습니다. 그사이 다른 사람이 먼저 바꿨습니다. 최신 상태를 다시 불러온 뒤 고치세요');
    await waitFor(() => expect(sentOf(f, 'GET', '/api/v1/approval-policy').length).toBeGreaterThanOrEqual(2));
  });
  it('[SC-40] 저장 실패(네트워크) → 오류 알림, 편집값 그대로', async () => {
    const { f } = await open();
    await waitFor(() => expect($('#fin-dict')).not.toBeNull());
    f.queue.updatePolicy = ['network'];
    fireEvent.click($('#fin-dict')!);
    await saveWith('사유');
    await screen.findByText(/^저장하지 않았습니다\./);
    expect($<HTMLInputElement>('#fin-dict')!.checked).toBe(false);
  });
  it('[SC-40] 정책을 읽지 못하면 오류 글', async () => {
    const f = fakeAppr(meOf('tadm'), [], POLICY);
    f.queue.getPolicy = [{ status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } }];
    renderApp('/settings#org', f.responder, '2026-12-07');
    await waitFor(() => expect($('#org-err')?.textContent).toContain('불러오지 못했습니다'));
  });
  it('[SC-40][R-17] settings 권한 없음(조회만 · DA) → 기존 403 화면', async () => {
    for (const who of ['tview', 'tda']) {
      renderApp('/settings#org', fakeAppr(meOf(who)).responder, '2026-12-07');
      await waitFor(() => expect(loc()).toBe('/error?code=403&need=Admin&what=%EC%84%A4%EC%A0%95'));
      cleanup();
    }
  });
  it('[SC-40] 저장하지 않은 기관 변경이 있으면 다른 화면으로 가기 전에 묻는다 · 탭을 바꿔도 남는다', async () => {
    const { view } = await open();
    await waitFor(() => expect($('#fin-dict')).not.toBeNull());
    fireEvent.click($('#fin-dict')!);
    fireEvent.click(screen.getByRole('tab', { name: '시스템' }));
    fireEvent.click(await screen.findByRole('tab', { name: /^기관( — 저장하지 않은 변경 \d+건)?$/ }));
    await waitFor(() => expect($<HTMLInputElement>('#fin-dict')!.checked).toBe(false));
    view.go('/mypage');
    const dlg = await screen.findByRole('dialog', { name: '저장하지 않은 변경' });
    expect(dlg.textContent).toContain('기관 설정에 저장하지 않은 변경이 있습니다. 버리면 되돌릴 수 없습니다.');
    fireEvent.click(within(dlg).getByRole('button', { name: '버리고 이동' }));
    await waitFor(() => expect(loc()).toBe('/mypage'));
  });
});

describe('[F-363] 409 복구가 끝난 뒤 늦게 실패한 일반 조회', () => {
  it('[F-363] 응답 순서 뒤집기 — 복구 성공이 먼저, 탭 왕복 때 시작된 일반 정책 조회 실패가 나중에 와도 #org-err로 화면을 가리지 않는다', async () => {
    const { f } = await open();
    await waitFor(() => expect($('#fin-dict')).not.toBeNull());
    f.policy = { ...f.policy, ver: 4, finalDict: false };
    let releaseRecover!: () => void;
    let releaseGeneral!: () => void;
    const fail500 = { status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } };
    // 첫째 = 409 복구 요청(지연), 둘째 = 돌아왔을 때의 일반 조회(더 늦게 실패)
    f.queue.getPolicy = [
      new Promise((res) => (releaseRecover = () => res({ status: 200, body: f.policy }))),
      new Promise((res) => (releaseGeneral = () => res(fail500))),
    ];
    fireEvent.click($('#self-on')!);
    await saveWith('겸임자 지원');
    await screen.findByText('최신 정책을 확인하는 중');
    fireEvent.click(screen.getByRole('tab', { name: '시스템' }));
    await waitFor(() => expect($('#fin-dict')).toBeNull());
    fireEvent.click(await screen.findByRole('tab', { name: /^기관( — 저장하지 않은 변경 \d+건)?$/ }));
    await waitFor(() => expect(f.queue.getPolicy!.length).toBe(0));
    releaseRecover();
    await waitFor(() => expect(screen.queryByText('최신 정책을 확인하는 중')).toBeNull());
    await act(async () => {
      releaseGeneral();
      await new Promise((r) => setTimeout(r, 30));
    });
    expect($('#org-err')).toBeNull();
    expect($<HTMLInputElement>('#fin-dict')!.checked).toBe(false);
    expect($<HTMLInputElement>('#self-on')!.checked).toBe(true);
    expect($<HTMLInputElement>('#self-on')!.disabled).toBe(false);
    expect($('#sb-msg')?.textContent).toContain('저장하지 않은 변경 1건');
  });
});

describe('기관 정보(T-P2-G6F07 → T-P4-103 orgGetInfo)', () => {
  it('[SC-40] 설정 › 기관 절 순서(목업 57 ~ 97줄) — 기관 정보 · 사업 · 외부 계정 · 결재 · 알림 · 연결(메일 알림 · 도메인 그룹 · 분류 — T-P4-304). 기관 정보를 읽지 못하면 칸을 잠그고 이유', async () => {
    await open();
    const pane = await waitFor(() => {
      const p = document.querySelector<HTMLElement>('#st-pane-org');
      expect(p?.textContent).toContain('결재');
      return p!;
    });
    const secs = [...pane.querySelectorAll('h3.set-sec')].map((h) => h.textContent);
    expect(secs).toEqual(['기관 정보', '사업 · 외부 계정', '결재', '알림 · 연결']);
    // 알림 · 연결 절 = 메일 알림 행 다음 도메인 그룹 · 분류 행(목업 89 ~ 94줄)
    expect([...pane.querySelectorAll('.set-row .l > b')].slice(-2).map((b) => b.textContent)).toEqual(['메일 알림', '도메인 그룹 · 분류']);
    // 이 시험의 모의 서버는 /api/v1/org/info를 주지 않는다 — 편집 칸은 잠기고 이유가 보인다(결재 절은 그대로)
    await waitFor(() => expect(document.getElementById('org-info-err')?.textContent).toContain('기관 정보를 불러오지 못했습니다'));
    expect((screen.getByLabelText('기관명') as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByLabelText('기관 사전 이름') as HTMLInputElement).disabled).toBe(true);
    expect($('#fin-dict')).not.toBeNull();
  });
});
