// @vitest-environment jsdom
// 결재함 › 확인 요청 탭(T-P4-106) · 검수 기준 변경 제안 띠(BH-approvals-009 · F-1367) — 가짜 서버로 박스 · 숫자 · 목록 · 상세 · 상태 · 확인 · 거절 · 취소 · 문구 · 이미 처리됨.
// 기대 근거: 목업 approvals.html 106 ~ 109 · 205 ~ 248줄 + docs/impl/trace/behaviors/approvals.json(BH-approvals-004 · 009 · 143 ~ 156).
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { AdminRequest } from '../src/pages/settings/org/orgApi';
import { meOf } from './fixtures';
import { renderApp } from './render';
import { fakeAppr } from './apprServer';
import {
  AR_EMPTY,
  AR_NOTE,
  arBoxCount,
  arDaysLeft,
  arDenyText,
  arFailOf,
  arFieldRows,
  arLinkState,
  arPick,
  arPrecheck,
  arSorted,
  arValText,
  canArBox,
} from '../src/pages/approvals/confirmRules';
import { readUrl, resolveBox, writeUrl } from '../src/pages/approvals/apprRules';

afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

const TODAY = '2026-12-07';
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();
function ar(o: Partial<AdminRequest> = {}): AdminRequest {
  return {
    id: 'ar-1',
    no: 'AR-001',
    kind: 'role_grant',
    status: 'wait',
    title: '역할 부여 — 시험 모델러(외주): DA',
    requester: 'tadm',
    requesterName: '시험 Admin',
    target: 'tmod',
    targetName: '시험 모델러(외주)',
    why: 'DA 업무 지원',
    impact: '결재 1단계를 맡게 됩니다',
    before: { roles: ['modeler'], systems: ['ERP'], areas: [] },
    after: { roles: ['modeler', 'da'], systems: ['ERP'], areas: [] },
    createdAt: '2026-12-06T01:00:00.000Z',
    until: inDays(3.5),
    decidedAt: null,
    decidedBy: null,
    decidedByName: null,
    rejectWhy: null,
    rev: 1,
    canConfirm: true,
    deny: null,
    ...o,
  } as AdminRequest;
}

type Sent = { method: string; path: string; body: unknown; headers: Headers };
type Ans = { status: number; body?: unknown };
/** 결재 가짜 서버 + 관리 변경 확인 요청 · 검수 기준 제안 */
/**
 * o.pages = 커서별 목록 쪽(키 '' = 첫 쪽 — 그 쪽 items의 id로 s.ars에서 지금 모습을 읽는다) · o.systems = 시스템 목록(코드 → 이름) ·
 * GET /admin-requests/{id} = 상세(s.ars에 없으면 404) · POST /me/profile-request/withdraw = 내 이름 · 부서 요청 취소
 */
function server(
  who: string,
  ars: AdminRequest[],
  o: { props?: Array<{ state: string }>; list?: Ans[]; act?: Ans[]; pages?: Record<string, { ids: string[]; next: string | null }>; systems?: Array<{ code: string; name: string }>; gates?: Gate[] } = {},
) {
  const base = fakeAppr(meOf(who), []);
  const s = { ars: ars.map((x) => structuredClone(x)), sent: [] as Sent[], list: o.list ?? [], act: o.act ?? [], listCalls: 0, gates: o.gates ?? [] };
  const page = (cursor: string) => {
    const pg = o.pages?.[cursor];
    const items = pg ? pg.ids.map((id) => s.ars.find((x) => x.id === id)!) : s.ars;
    return { items, nextCursor: pg ? pg.next : null, waitMine: s.ars.filter((x) => x.status === 'wait' && x.canConfirm).length };
  };
  const decideTo = (x: AdminRequest, verb: string, body: unknown) => {
    x.status = verb === 'confirm' ? 'ok' : verb === 'reject' ? 'no' : 'withdrawn';
    x.decidedAt = '2026-12-07T02:00:00.000Z';
    x.decidedBy = who;
    x.decidedByName = meOf(who).name;
    x.canConfirm = false;
    x.deny = null;
    if (verb === 'reject') x.rejectWhy = (body as { why: string }).why;
    x.rev += 1;
  };
  const responder = (url: string, init: RequestInit) => {
    const u = new URL(url, 'http://x');
    const method = init.method ?? 'GET';
    const body = typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
    if (u.pathname === '/api/v1/rule-policy/proposals') return { status: 200, body: { items: o.props ?? [] } };
    if (u.pathname === '/api/v1/systems' && o.systems) return { status: 200, body: { items: o.systems, nextCursor: null } };
    if (u.pathname === '/api/v1/admin-requests' || u.pathname === '/api/v1/me/admin-requests') {
      s.sent.push({ method, path: `${u.pathname}${u.search}`, body, headers: new Headers(init.headers) });
      s.listCalls++;
      const q = s.list.shift();
      if (q) return q;
      return u.pathname === '/api/v1/admin-requests' ? { status: 200, body: page(u.searchParams.get('cursor') ?? '') } : { status: 200, body: { items: s.ars } };
    }
    const one = /^\/api\/v1\/admin-requests\/([^/]+)$/.exec(u.pathname);
    if (one && method === 'GET') {
      s.sent.push({ method, path: u.pathname, body, headers: new Headers(init.headers) });
      const x = s.ars.find((y) => y.id === one[1] || y.no === decodeURIComponent(one[1]!)); // id 또는 요청 번호(D-142)
      return x ? { status: 200, body: x } : { status: 404, body: { code: 'NOT_FOUND', message: '찾을 수 없습니다' } };
    }
    if (u.pathname === '/api/v1/me/profile-request/withdraw' && method === 'POST') {
      s.sent.push({ method, path: `${u.pathname}${u.search}`, body, headers: new Headers(init.headers) });
      const q = s.act.shift();
      if (q) return q;
      const x = s.ars.find((y) => y.id === u.searchParams.get('requestId') && y.kind === 'profile' && y.requester === who && y.status === 'wait');
      if (!x) return { status: 404, body: { code: 'NOT_FOUND', message: '찾을 수 없습니다' } };
      decideTo(x, 'withdraw', body);
      return { status: 200, body: x };
    }
    const m = /^\/api\/v1\/admin-requests\/([^/]+)\/(confirm|reject|withdraw)$/.exec(u.pathname);
    if (m && method === 'POST') {
      s.sent.push({ method, path: u.pathname, body, headers: new Headers(init.headers) });
      const q = s.act.shift();
      if (q) return q;
      if (m[2] === 'withdraw' && s.ars.find((y) => y.id === m[1])?.kind === 'profile') return { status: 403, body: { code: 'FORBIDDEN', message: 'settings · users 권한이 필요합니다' } };
      const x = s.ars.find((y) => y.id === m[1])!;
      decideTo(x, m[2]!, body);
      return { status: 200, body: m[2] === 'withdraw' ? x : { applied: m[2] === 'confirm', request: x } };
    }
    return base.responder(url, init);
  };
  /** 문 — 맞는 첫 요청 하나를 열릴 때까지 붙잡는다(지연 응답) · ans면 그 응답 */
  const gated = (url: string, init: RequestInit) => {
    const u = new URL(url, 'http://x');
    const i = s.gates.findIndex((g) => g.method === (init.method ?? 'GET') && g.path === `${u.pathname}${u.search}`);
    if (i < 0) return responder(url, init);
    const [g] = s.gates.splice(i, 1);
    const go = () => {
      if (!g!.ans) return responder(url, init);
      s.sent.push({ method: g!.method, path: u.pathname, body: undefined, headers: new Headers(init.headers) });
      return g!.ans;
    };
    return g!.wait ? g!.wait.then(go) : go();
  };
  return { s, responder: gated };
}
type Gate = { method: string; path: string; wait?: Promise<void>; ans?: Ans };
function gate() {
  let open!: () => void;
  const wait = new Promise<void>((r) => (open = r));
  return { wait, open };
}

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel);
const loc = () => screen.getByTestId('location').textContent ?? '';
const boxBtns = () => [...document.querySelectorAll('#boxes button')].map((b) => [b.getAttribute('data-box'), b.textContent?.replace(/\s+/g, ' ').trim(), b.getAttribute('aria-pressed')]);
const arRows = () => [...document.querySelectorAll('#ar-rows tr[data-ar]')].map((r) => r.getAttribute('data-ar'));
const detail = () => $('#ar-detail')?.textContent ?? '';
async function open(path: string, who: string, ars: AdminRequest[], o?: Parameters<typeof server>[2]) {
  const f = server(who, ars, o);
  renderApp(path, f.responder, TODAY);
  await waitFor(() => expect($('#boxes')?.children.length).toBeGreaterThan(0));
  return f;
}
const acts = (f: ReturnType<typeof server>) => f.s.sent.filter((x) => x.method === 'POST');

describe('규칙 — confirmRules · 주소', () => {
  it('[BH-approvals-004] 박스 보이기 · 숫자 · box=confirm 주소', () => {
    expect(canArBox(meOf('town'), TODAY, undefined)).toBe(true);
    expect(canArBox(meOf('tadm'), TODAY, undefined)).toBe(true);
    expect(canArBox(meOf('tmod'), TODAY, [])).toBe(false);
    expect(canArBox(meOf('tmod'), TODAY, [{ target: 'tmod' }])).toBe(true);
    expect(canArBox(meOf('tmod'), TODAY, [{ target: 'tda' }])).toBe(false);
    expect(arBoxCount([], 0)).toBe('');
    expect(arBoxCount(undefined, 2)).toBe('2');
    expect(arBoxCount([{ status: 'wait', canConfirm: true }, { status: 'ok', canConfirm: false }])).toBe('1');
    expect(arBoxCount([{ status: 'wait', canConfirm: false }])).toBe('');
    expect(resolveBox('confirm', true, true, false)).toBe('mine');
    expect(resolveBox('confirm', true, true, true)).toBe('confirm');
    expect(readUrl('?box=confirm&ar=ar-9', false, false, true)).toMatchObject({ box: 'confirm', ar: 'ar-9' });
    const u = readUrl('?box=confirm&ar=ar-9', false, false, true);
    expect(writeUrl('', u, false)).toBe('?box=confirm&ar=ar-9');
    expect(writeUrl('', { ...u, box: 'mine' }, false)).toBe('');
  });
  it('[BH-approvals-143][BH-approvals-145] 대기 먼저 · ar= 고르기(없으면 첫 요청)', () => {
    const L = arSorted([ar({ id: 'a', status: 'ok' }), ar({ id: 'b' }), ar({ id: 'c', status: 'no' }), ar({ id: 'd' })]);
    expect(L.map((x) => x.id)).toEqual(['b', 'd', 'a', 'c']);
    expect(arPick(L, 'c')?.id).toBe('c');
    expect(arPick(L, 'AR-001')?.id).toBe('b');
    expect(arPick(L, 'zz')?.id).toBe('b');
    expect(arPick([], null)).toBeNull();
  });
  it('[BH-approvals-145][TP4106-R02] 링크 대상 확인 상태 — 목록 조회 상태와 따로, 찾음 · 없음이 확정되기 전에는 pending · error', () => {
    const Z = ar({ id: 'z' });
    const b = { ar: 'z', inList: false, listRead: true, perm: true, one: undefined, oneFailed: false };
    expect(arLinkState({ ...b, ar: null })).toBe('none');
    expect(arLinkState({ ...b, inList: true })).toBe('found');
    expect(arLinkState({ ...b, listRead: false })).toBe('pending');
    expect(arLinkState(b)).toBe('pending');
    expect(arLinkState({ ...b, oneFailed: true })).toBe('error');
    expect(arLinkState({ ...b, one: Z })).toBe('found');
    expect(arLinkState({ ...b, one: Z, oneFailed: true })).toBe('found'); // 읽은 뒤 다시 읽기 실패 — 읽은 모습 그대로
    expect(arLinkState({ ...b, one: null })).toBe('notFound');
    expect(arLinkState({ ...b, perm: false })).toBe('notFound'); // 내 신청 목록이 전부
  });
  it('[BH-approvals-146][BH-approvals-147] 값 글 · 남은 일', () => {
    expect(arValText('roles', ['modeler', 'da'])).toBe('모델러 · DA');
    expect(arValText('roles', [])).toBe('조회만');
    expect(arValText('systems', [])).toBe('—');
    expect(arValText('areas', ['e_hr'])).toBe('e_hr');
    expect(arValText('finalDict', false)).toBe('사전 최종 승인 끔');
    expect(arValText('finalDict', true)).toBe('사전 최종 승인 켬');
    expect(arValText('selfAppr', true)).toBe('자기 승인 허용');
    expect(arValText('selfAppr', false)).toBe('자기 승인 비허용');
    expect(arValText('finalModel', { ERP: false, RQMS: true })).toBe('ERP 끔 · RQMS 켬');
    expect(arValText('name', '김모델')).toBe('김모델');
    expect(arValText('org', null)).toBe('—');
    // 서버(jsonb)가 칸 차례를 바꿔도 목업 표 차례 · 빈 할당 업무 영역 줄은 없음
    const jb = ar({ before: { areas: [], roles: ['modeler'], systems: ['ERP'] }, after: { areas: [], roles: ['modeler', 'da'], systems: ['ERP'] } });
    expect(arFieldRows(jb).map((r) => [r.label, r.before, r.after])).toEqual([
      ['역할', '모델러', '모델러 · DA'],
      ['담당 시스템', 'ERP', 'ERP'],
    ]);
    const bz = ar({ before: { areas: [], roles: ['biz'], systems: ['ERP'] }, after: { zz: 1, areas: ['e_hr'], roles: ['biz'], systems: ['ERP'] } as never });
    expect(arFieldRows(bz).map((r) => r.label)).toEqual(['역할', '담당 시스템', '할당 업무 영역', 'zz']);
    const now = Date.parse('2026-12-07T00:00:00Z');
    expect(arDaysLeft('2026-12-09T12:00:00Z', now)).toBe(3);
    expect(arDaysLeft('2026-12-01T00:00:00Z', now)).toBe(0);
    expect(arDaysLeft('x', now)).toBe(0);
  });
  it('[BH-approvals-149][BH-approvals-150][BH-approvals-151] 확인할 수 없는 문구 — 서버 deny, 없으면 신청자 · 받는 사람 · 그 밖', () => {
    expect(arDenyText(ar({ canConfirm: true }), 'town')).toBeNull();
    expect(arDenyText(ar({ status: 'ok', canConfirm: false }), 'tadm')).toBeNull();
    expect(arDenyText(ar({ canConfirm: false, deny: 'self_request' }), 'x')).toBe('내가 신청한 변경은 확인할 수 없습니다');
    expect(arDenyText(ar({ canConfirm: false, deny: 'self_target' }), 'x')).toBe('나에게 주는 역할은 내가 확인할 수 없습니다');
    expect(arDenyText(ar({ canConfirm: false, deny: 'no_perm' }), 'x')).toBe('기관 담당자가 확인합니다');
    expect(arDenyText(ar({ canConfirm: false }), 'tadm')).toBe('내가 신청한 변경은 확인할 수 없습니다');
    expect(arDenyText(ar({ canConfirm: false }), 'tmod')).toBe('나에게 주는 역할은 내가 확인할 수 없습니다');
    expect(arDenyText(ar({ canConfirm: false }), 'tda')).toBe('기관 담당자가 확인합니다');
  });
  it('[BH-approvals-156] 처리 전 확인 · 실패 응답 문구', () => {
    expect(arPrecheck('ok', undefined, 'town')).toEqual({ text: '이미 처리된 요청입니다', tone: 'info' });
    expect(arPrecheck('ok', ar({ status: 'expired' }), 'town')?.text).toBe('이미 처리된 요청입니다');
    expect(arPrecheck('ok', ar({ canConfirm: false }), 'town')?.text).toBe('지금 계정으로는 확인할 수 없습니다');
    expect(arPrecheck('wd', ar(), 'town')?.text).toBe('신청한 사람만 요청을 취소할 수 있습니다');
    expect(arPrecheck('wd', ar(), 'tadm')).toBeNull();
    expect(arPrecheck('no', ar(), 'town')).toBeNull();
    const c = (code: string, reason?: string) => ({ code, message: 'm', detail: reason ? { reason } : undefined }) as Parameters<typeof arFailOf>[2];
    expect(arFailOf('ok', 409, c('CONFLICT_STATE', 'stale'))).toEqual({ text: '신청 뒤 값이 바뀌어 적용하지 않았습니다 — 신청자에게 다시 신청하도록 알렸습니다', tone: 'danger', reload: true });
    expect(arFailOf('ok', 409, c('CONFLICT_STATE', 'already_decided')).text).toBe('이미 처리된 요청입니다');
    expect(arFailOf('no', 409, c('CONFLICT_STATE', 'already_decided')).text).toBe('그 사이 처리된 요청입니다');
    expect(arFailOf('wd', 409, c('CONFLICT_STALE_REVISION')).text).toBe('이미 처리된 요청입니다');
    expect(arFailOf('ok', 403, c('FORBIDDEN')).text).toBe('지금 계정으로는 확인할 수 없습니다');
    expect(arFailOf('wd', 404, c('NOT_FOUND')).text).toBe('신청한 사람만 요청을 취소할 수 있습니다');
    const e = arFailOf('ok', 500, { code: 'SERVER_INTERNAL', message: '처리하지 못했습니다. 일시적인 오류입니다. 잠시 뒤 다시 시도하세요' });
    expect(e).toMatchObject({ tone: 'danger', reload: false });
    expect(e.text.startsWith('처리하지 않았습니다')).toBe(true);
  });
});

describe('확인 요청 박스 · 목록 · 상세', () => {
  it('[BH-approvals-004][BH-approvals-143][BH-approvals-148] 기관 담당자 — 박스 숫자 = 내가 확인할 대기 수, 클릭하면 안내 · 목록(대기 먼저) · 상세 · 거절 · 확인 버튼', async () => {
    const done = ar({ id: 'ar-0', no: 'AR-000', status: 'ok', canConfirm: false, decidedAt: '2026-12-06T05:00:00.000Z', decidedBy: 'town2', decidedByName: '시험 기관 담당자2' });
    const f = await open('/approvals', 'town', [done, ar()]);
    await waitFor(() => expect(boxBtns()).toContainEqual(['confirm', '확인 요청 1', 'false']));
    // 목록 권한이 있으면 전체(status all)를 부른다
    expect(f.s.sent.some((x) => x.path.startsWith('/api/v1/admin-requests?') && x.path.includes('status=all'))).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /확인 요청/ }));
    await waitFor(() => expect(loc()).toBe('/approvals?box=confirm'));
    await waitFor(() => expect(arRows()).toEqual(['AR-001', 'AR-000']));
    expect($('#arview')?.textContent).toContain(AR_NOTE);
    expect($('#tb')).toBeNull();
    expect($('#rows')).toBeNull();
    expect($('#ar-rows tr[data-ar="AR-001"] .badge.b-warning')?.textContent).toBe('확인 대기');
    expect($('#ar-rows tr[data-ar="AR-000"] .badge')?.textContent).toBe('확인됨 · 적용');
    expect($('#ar-no')?.textContent).toBe('관리 변경 거절');
    expect($('#ar-ok')?.textContent).toBe('확인하고 적용');
    expect($('#ar-wd')).toBeNull();
  });
  it('[BH-approvals-004] 권한 없는 모델러 — 박스 없음, box=confirm 주소는 내 신청. 나를 받는 사람으로 한 요청이 있으면 박스(숫자 없음)', async () => {
    const f = await open('/approvals?box=confirm', 'tmod', []);
    await waitFor(() => expect(f.s.listCalls).toBeGreaterThan(0));
    expect(f.s.sent.every((x) => x.path === '/api/v1/me/admin-requests')).toBe(true);
    await waitFor(() => expect(boxBtns()).toEqual([['mine', '내 신청 0', 'true'], ['cc', '참조함 0', 'false']]));
    cleanup();
    await open('/approvals?box=confirm', 'tmod', [ar({ canConfirm: false, deny: 'self_target' })]);
    await waitFor(() => expect(boxBtns()).toContainEqual(['confirm', '확인 요청', 'true']));
    await waitFor(() => expect(detail()).toContain('나에게 주는 역할은 내가 확인할 수 없습니다'));
    expect($('#ar-ok')).toBeNull();
    expect($('#ar-no')).toBeNull();
  });
  it('[BH-approvals-144] 볼 요청이 없으면 빈 줄 문구', async () => {
    await open('/approvals?box=confirm', 'town', []);
    await waitFor(() => expect($('#ar-rows')?.textContent).toBe(AR_EMPTY));
    expect($('#ar-detail')).toBeNull();
    expect(boxBtns()).toContainEqual(['confirm', '확인 요청', 'true']);
  });
  it('[BH-approvals-145] 행 클릭 · Enter · 주소 ar= 로 상세, 없는 ar=이면 첫 요청', async () => {
    const A = ar({ id: 'ar-a', no: 'AR-010', title: '첫 요청' });
    const B = ar({ id: 'ar-b', no: 'AR-011', title: '둘째 요청' });
    await open('/approvals?box=confirm&ar=nope', 'town', [A, B]);
    await waitFor(() => expect(detail()).toContain('AR-010 · 첫 요청'));
    fireEvent.click($('#ar-rows tr[data-ar="AR-011"]')!);
    await waitFor(() => expect(loc()).toBe('/approvals?box=confirm&ar=ar-b'));
    await waitFor(() => expect(detail()).toContain('AR-011 · 둘째 요청'));
    expect($('#ar-rows tr[data-ar="AR-011"]')?.classList.contains('sel')).toBe(true);
    fireEvent.keyDown($('#ar-rows tr[data-ar="AR-010"]')!, { key: 'Enter' });
    await waitFor(() => expect(loc()).toBe('/approvals?box=confirm&ar=ar-a'));
    await waitFor(() => expect(detail()).toContain('AR-010 · 첫 요청'));
  });
  it('[BH-approvals-146][BH-approvals-147] 상세 — 신청 · 받는 사람 · 사유 · 영향 · 처리, 항목 · 지금 · 바뀐 뒤 표, 대기면 n일 안에 자동 취소', async () => {
    const W = ar();
    const N = ar({ id: 'ar-n', no: 'AR-002', status: 'no', canConfirm: false, decidedAt: '2026-12-06T05:00:00.000Z', decidedBy: 'town', decidedByName: '시험 기관 담당자', rejectWhy: '근거 부족' });
    const X = ar({ id: 'ar-x', no: 'AR-003', status: 'expired', canConfirm: false });
    const P = ar({ id: 'ar-p', no: 'AR-004', kind: 'policy_loosen', status: 'stale', target: null, targetName: null, title: '결재 정책 느슨해짐', canConfirm: false, before: { finalDict: true }, after: { finalDict: false } });
    const Wd = ar({ id: 'ar-w', no: 'AR-005', status: 'withdrawn', canConfirm: false });
    await open('/approvals?box=confirm', 'town', [W, N, X, P, Wd]);
    await waitFor(() => expect(detail()).toContain('AR-001 · 역할 부여 — 시험 모델러(외주): DA'));
    const d = within($('#ar-detail')!);
    expect(detail()).toContain('시험 Admin · ');
    expect(d.getByText('받는 사람').nextElementSibling?.textContent).toBe('시험 모델러(외주) tmod');
    expect(d.getByText('사유').nextElementSibling?.textContent).toBe('DA 업무 지원');
    expect(d.getByText('영향').nextElementSibling?.textContent).toBe('결재 1단계를 맡게 됩니다');
    expect(d.queryByText('처리')).toBeNull();
    const rows = [...$('#ar-detail')!.querySelectorAll('.set-tbl tbody tr')].map((tr) => [...tr.children].map((c) => c.textContent));
    expect(rows[0]).toEqual(['역할', '모델러', '모델러 · DA']);
    expect(detail()).toContain('4일 안에 확인하지 않으면 자동 취소됩니다.');
    // 끝난 상태 이름(서버 상태값 그대로) — 자동 취소는 expired만 읽는다
    const badge = (no: string) => $(`#ar-rows tr[data-ar="${no}"] .badge`)?.textContent;
    expect([badge('AR-002'), badge('AR-003'), badge('AR-004'), badge('AR-005')]).toEqual(['거절', '7일 지나 자동 취소', '값이 바뀌어 적용 안 함', '요청 취소']);
    fireEvent.click($('#ar-rows tr[data-ar="AR-002"]')!);
    await waitFor(() => expect(detail()).toContain('AR-002'));
    expect(d.getByText('처리').nextElementSibling?.textContent).toMatch(/시험 기관 담당자 · 근거 부족$/);
    expect(detail()).not.toContain('자동 취소됩니다');
    expect($('#ar-ok')).toBeNull();
    fireEvent.click($('#ar-rows tr[data-ar="AR-004"]')!);
    await waitFor(() => expect(detail()).toContain('AR-004'));
    expect(within($('#ar-detail')!).queryByText('받는 사람')).toBeNull();
    expect([...$('#ar-detail')!.querySelectorAll('.set-tbl tbody td')].map((c) => c.textContent)).toEqual(['사전 최종 승인', '사전 최종 승인 켬', '사전 최종 승인 끔']);
  });
  it('[BH-approvals-149][BH-approvals-151] 신청자(Admin) — 확인 요청 취소 + ‘내가 신청한 변경은 확인할 수 없습니다’, 그 밖 사람 — ‘기관 담당자가 확인합니다’', async () => {
    await open('/approvals?box=confirm', 'tadm', [ar({ canConfirm: false, deny: 'self_request' }), ar({ id: 'ar-o', no: 'AR-009', requester: 'town2', requesterName: '시험 기관 담당자2', canConfirm: false, deny: 'no_perm' })]);
    await waitFor(() => expect(detail()).toContain('내가 신청한 변경은 확인할 수 없습니다'));
    expect($('#ar-wd')?.textContent).toBe('확인 요청 취소');
    expect($('#ar-ok')).toBeNull();
    expect(boxBtns()).toContainEqual(['confirm', '확인 요청', 'true']);
    fireEvent.click($('#ar-rows tr[data-ar="AR-009"]')!);
    await waitFor(() => expect(detail()).toContain('기관 담당자가 확인합니다'));
    expect($('#ar-wd')).toBeNull();
  });
});

describe('확인 · 거절 · 취소 · 이미 처리됨', () => {
  it('[BH-approvals-152] 확인하고 적용 — 다시 읽고 If-Match로 보냄, 알림 · 상태 확인됨 · 적용', async () => {
    const f = await open('/approvals?box=confirm', 'town', [ar({ rev: 3 })]);
    await waitFor(() => expect($('#ar-ok')).not.toBeNull());
    const before = f.s.listCalls;
    fireEvent.click($('#ar-ok')!);
    await screen.findByText('AR-001를 확인하고 적용했습니다 · 감사 로그에 남았습니다');
    expect(f.s.listCalls).toBeGreaterThan(before);
    expect(acts(f).map((x) => [x.path, x.headers.get('if-match')])).toEqual([['/api/v1/admin-requests/ar-1/confirm', '3']]);
    await waitFor(() => expect($('#ar-rows tr[data-ar="AR-001"] .badge')?.textContent).toBe('확인됨 · 적용'));
    expect($('#ar-ok')).toBeNull();
    await waitFor(() => expect(boxBtns()).toContainEqual(['confirm', '확인 요청', 'true']));
  });
  it('[BH-approvals-153] 시작 값이 바뀜 — 409 stale면 적용 안 함 문구(danger) · 목록 다시 읽음', async () => {
    const f = await open('/approvals?box=confirm', 'town', [ar()], { act: [{ status: 409, body: { code: 'CONFLICT_STATE', message: 'x', detail: { reason: 'stale', status: 'stale' } } }] });
    await waitFor(() => expect($('#ar-ok')).not.toBeNull());
    fireEvent.click($('#ar-ok')!);
    const t = await screen.findByText('신청 뒤 값이 바뀌어 적용하지 않았습니다 — 신청자에게 다시 신청하도록 알렸습니다');
    expect(t.closest('.toast')?.getAttribute('role')).toBe('alert');
    expect(acts(f)).toHaveLength(1);
  });
  it('[BH-approvals-154] 거절 — 사유 창, 빈 값이면 오류, 취소 · Esc는 아무것도 안 함, 사유를 넣으면 거절', async () => {
    const f = await open('/approvals?box=confirm', 'town', [ar()]);
    await waitFor(() => expect($('#ar-no')).not.toBeNull());
    fireEvent.click($('#ar-no')!);
    const dlg = await screen.findByRole('dialog', { name: 'AR-001 거절' });
    expect(within(dlg).getByLabelText(/거절 사유/)).toBeTruthy();
    fireEvent.click(within(dlg).getByRole('button', { name: '확인' }));
    expect(within(dlg).getByText('거절 사유을(를) 적어 주세요')).toBeTruthy();
    fireEvent.keyDown(dlg, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click($('#ar-no')!);
    const d2 = await screen.findByRole('dialog', { name: 'AR-001 거절' });
    fireEvent.click(within(d2).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(acts(f)).toHaveLength(0);
    fireEvent.click($('#ar-no')!);
    const d3 = await screen.findByRole('dialog', { name: 'AR-001 거절' });
    fireEvent.change(within(d3).getByLabelText(/거절 사유/), { target: { value: '  근거가 부족합니다 ' } });
    fireEvent.click(within(d3).getByRole('button', { name: '확인' }));
    await screen.findByText('AR-001를 거절했습니다');
    expect(acts(f).map((x) => [x.path, x.body])).toEqual([['/api/v1/admin-requests/ar-1/reject', { why: '근거가 부족합니다' }]]);
    await waitFor(() => expect($('#ar-rows tr[data-ar="AR-001"] .badge')?.textContent).toBe('거절'));
  });
  it('[BH-approvals-155] 신청자의 확인 요청 취소', async () => {
    const f = await open('/approvals?box=confirm', 'tadm', [ar({ canConfirm: false, deny: 'self_request' })]);
    await waitFor(() => expect($('#ar-wd')).not.toBeNull());
    fireEvent.click($('#ar-wd')!);
    await screen.findByText('AR-001 확인 요청을 취소했습니다');
    expect(acts(f).map((x) => x.path)).toEqual(['/api/v1/admin-requests/ar-1/withdraw']);
    await waitFor(() => expect($('#ar-rows tr[data-ar="AR-001"] .badge')?.textContent).toBe('요청 취소'));
  });
  it('[BH-approvals-156] 이미 처리됨 — 다시 읽은 목록에서 끝났으면 보내지 않음, 서버 409 · 거절 사유를 쓰는 사이 처리됨 · 403 · 신청자 아닌 취소', async () => {
    // ① 다시 읽으니 이미 처리됨(다른 사람이 확인) — 보내지 않는다
    const f = await open('/approvals?box=confirm', 'town', [ar()]);
    await waitFor(() => expect($('#ar-ok')).not.toBeNull());
    f.s.list.push({ status: 200, body: { items: [ar({ status: 'ok', canConfirm: false })], nextCursor: null, waitMine: 0 } });
    fireEvent.click($('#ar-ok')!);
    await screen.findByText('이미 처리된 요청입니다');
    expect(acts(f)).toHaveLength(0);
    cleanup();
    // ② 서버 409 already_decided
    const g = await open('/approvals?box=confirm', 'town', [ar()], { act: [{ status: 409, body: { code: 'CONFLICT_STATE', message: 'x', detail: { reason: 'already_decided', status: 'expired' } } }] });
    await waitFor(() => expect($('#ar-ok')).not.toBeNull());
    fireEvent.click($('#ar-ok')!);
    await screen.findByText('이미 처리된 요청입니다');
    expect(acts(g)).toHaveLength(1);
    cleanup();
    // ③ 거절 사유를 쓰는 사이 처리됨
    const h = await open('/approvals?box=confirm', 'town', [ar()]);
    await waitFor(() => expect($('#ar-no')).not.toBeNull());
    fireEvent.click($('#ar-no')!);
    const dlg = await screen.findByRole('dialog', { name: 'AR-001 거절' });
    h.s.list.push({ status: 200, body: { items: [ar({ status: 'withdrawn', canConfirm: false })], nextCursor: null, waitMine: 0 } });
    fireEvent.change(within(dlg).getByLabelText(/거절 사유/), { target: { value: '사유' } });
    fireEvent.click(within(dlg).getByRole('button', { name: '확인' }));
    await screen.findByText('그 사이 처리된 요청입니다');
    expect(acts(h)).toHaveLength(0);
    cleanup();
    // ④ 서버 403(권한이 그사이 빠짐)
    const k = await open('/approvals?box=confirm', 'town', [ar()], { act: [{ status: 403, body: { code: 'FORBIDDEN', message: 'x', detail: { reason: 'no_perm' } } }] });
    await waitFor(() => expect($('#ar-ok')).not.toBeNull());
    fireEvent.click($('#ar-ok')!);
    await screen.findByText('지금 계정으로는 확인할 수 없습니다');
    expect(acts(k)).toHaveLength(1);
    cleanup();
    // ⑤ 다시 읽으니 확인할 수 없게 됨 — 보내지 않는다
    const m = await open('/approvals?box=confirm', 'town', [ar()]);
    await waitFor(() => expect($('#ar-ok')).not.toBeNull());
    m.s.list.push({ status: 200, body: { items: [ar({ canConfirm: false, deny: 'no_perm' })], nextCursor: null, waitMine: 0 } });
    fireEvent.click($('#ar-ok')!);
    await screen.findByText('지금 계정으로는 확인할 수 없습니다');
    expect(acts(m)).toHaveLength(0);
    cleanup();
    // ⑥ 신청자 아닌 취소(서버 403)
    const n = await open('/approvals?box=confirm', 'tadm', [ar({ canConfirm: false, deny: 'self_request' })], { act: [{ status: 403, body: { code: 'FORBIDDEN', message: 'x' } }] });
    await waitFor(() => expect($('#ar-wd')).not.toBeNull());
    fireEvent.click($('#ar-wd')!);
    await screen.findByText('신청한 사람만 요청을 취소할 수 있습니다');
    expect(acts(n).map((x) => x.path)).toEqual(['/api/v1/admin-requests/ar-1/withdraw']);
  });
  it('목록을 못 읽으면 실패 문구 + 다시 시도', async () => {
    const f = await open('/approvals?box=confirm', 'town', [ar()], { list: [{ status: 500, body: { code: 'SERVER_INTERNAL', message: '처리하지 못했습니다. 일시적인 오류입니다. 잠시 뒤 다시 시도하세요' } }] });
    await screen.findByText(/^확인 요청을 불러오지 않았습니다/);
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(arRows()).toEqual(['AR-001']));
    expect(f.s.listCalls).toBe(2);
  });
});

describe('검수 기준 변경 제안 띠(BH-approvals-009 · F-1367)', () => {
  it('[BH-approvals-009] rules.edit(DA) + 검토 대기 제안 → 띠 · [검토하기](/rules?sec=props), 대기 없음 · 권한 없음이면 띠 없음', async () => {
    await open('/approvals', 'tda', [], { props: [{ state: 'open' }, { state: 'open' }, { state: 'applied' }] });
    const note = await waitFor(() => {
      const b = $('#pol-props-note .banner');
      expect(b).not.toBeNull();
      return b!;
    });
    expect(note.textContent).toContain('검수 기준 변경 제안 2건이 검토를 기다립니다 — 모델러가 보낸 기준 변경 요청입니다.');
    expect(within(note).getByRole('link', { name: '검토하기' }).getAttribute('href')).toBe('/rules?sec=props');
    cleanup();
    await open('/approvals', 'tda', [], { props: [{ state: 'rejected' }] });
    await waitFor(() => expect($('#pol-props-note')).not.toBeNull());
    expect($('#pol-props-note .banner')).toBeNull();
    cleanup();
    const f = server('tmod', [], { props: [{ state: 'open' }] });
    renderApp('/approvals', f.responder, TODAY);
    await waitFor(() => expect($('#boxes')?.children.length).toBeGreaterThan(0));
    expect($('#pol-props-note .banner')).toBeNull();
  });
});

describe('수정 1 — 이름 · 부서 요청 취소 · 이어 읽기 · 목록 밖 ar= · 재조회 실패 · 이름 표시(TP4106-01 · 03 · 05 · 06)', () => {
  const PF = () =>
    ar({
      id: 'ar-pf',
      no: 'AR-020',
      kind: 'profile',
      title: '이름 · 부서 수정 — 시험 모델러(외주) → 새이름',
      requester: 'tmod',
      requesterName: '시험 모델러(외주)',
      target: 'tmod',
      targetName: '시험 모델러(외주)',
      before: { name: '시험 모델러(외주)', org: '외주' },
      after: { name: '새이름', org: '외주' },
      rev: 3,
      canConfirm: false,
      deny: 'self_request',
    });
  it('[BH-approvals-155][TP4106-01] 일반 사용자(settings · users 없음)의 이름 · 부서 요청 취소 = /me/profile-request/withdraw(requestId + If-Match)', async () => {
    const f = await open('/approvals?box=confirm', 'tmod', [PF()]);
    await waitFor(() => expect($('#ar-wd')).not.toBeNull());
    fireEvent.click($('#ar-wd')!);
    await screen.findByText('AR-020 확인 요청을 취소했습니다');
    const sent = acts(f);
    expect(sent.map((x) => x.path)).toEqual(['/api/v1/me/profile-request/withdraw?requestId=ar-pf']);
    expect(sent[0]!.headers.get('If-Match')).toBe('3');
    await waitFor(() => expect($('#ar-rows tr[data-ar="AR-020"] .badge')?.textContent).toBe('요청 취소'));
    expect(screen.queryByText('신청한 사람만 요청을 취소할 수 있습니다')).toBeNull();
  });
  it('[BH-approvals-156][TP4106-01] 이름 · 부서 요청 취소 — 그사이 끝남(404) · 다른 요청(409 request_changed)이면 ‘이미 처리된 요청입니다’', async () => {
    const f = await open('/approvals?box=confirm', 'tmod', [PF()], { act: [{ status: 404, body: { code: 'NOT_FOUND', message: 'x' } }] });
    await waitFor(() => expect($('#ar-wd')).not.toBeNull());
    fireEvent.click($('#ar-wd')!);
    await screen.findByText('이미 처리된 요청입니다');
    expect(acts(f)).toHaveLength(1);
    cleanup();
    const g = await open('/approvals?box=confirm', 'tmod', [PF()], { act: [{ status: 409, body: { code: 'CONFLICT_STATE', message: 'x', detail: { reason: 'request_changed' } } }] });
    await waitFor(() => expect($('#ar-wd')).not.toBeNull());
    fireEvent.click($('#ar-wd')!);
    await screen.findByText('이미 처리된 요청입니다');
    expect(acts(g)).toHaveLength(1);
  });
  it('[BH-approvals-143][TP4106-03] 다음 쪽이 있으면 [더 보기] — 커서로 이어 읽고, 다 읽으면 버튼 없음', async () => {
    const A = ar({ id: 'ar-a', no: 'AR-030', title: '첫 쪽' });
    const B = ar({ id: 'ar-b', no: 'AR-031', title: '둘째 쪽', status: 'ok', canConfirm: false });
    const f = await open('/approvals?box=confirm', 'town', [A, B], { pages: { '': { ids: ['ar-a'], next: 'c2' }, c2: { ids: ['ar-b'], next: null } } });
    await waitFor(() => expect(arRows()).toEqual(['AR-030']));
    fireEvent.click(screen.getByRole('button', { name: '더 보기' }));
    await waitFor(() => expect(arRows()).toEqual(['AR-030', 'AR-031']));
    expect(f.s.sent.filter((x) => x.method === 'GET').map((x) => x.path)).toContain('/api/v1/admin-requests?status=all&limit=200&cursor=c2');
    expect(screen.queryByRole('button', { name: '더 보기' })).toBeNull();
    fireEvent.click($('#ar-rows tr[data-ar="AR-031"]')!);
    await waitFor(() => expect(detail()).toContain('AR-031 · 둘째 쪽'));
  });
  it('[BH-approvals-145][TP4106-03] ar=가 읽은 쪽 밖이면 상세 API로 그 요청을 연다 — 없거나 볼 수 없으면(404) 첫 요청', async () => {
    const A = ar({ id: 'ar-a', no: 'AR-030', title: '첫 쪽' });
    const Z = ar({ id: 'ar-z', no: 'AR-099', title: '먼 쪽 요청' });
    const f = await open('/approvals?box=confirm&ar=ar-z', 'town', [A, Z], { pages: { '': { ids: ['ar-a'], next: 'c2' }, c2: { ids: ['ar-z'], next: null } } });
    await waitFor(() => expect(detail()).toContain('AR-099 · 먼 쪽 요청'));
    expect(f.s.sent.map((x) => x.path)).toContain('/api/v1/admin-requests/ar-z');
    expect($('#ar-ok')).not.toBeNull();
    // 그 요청을 바로 확인할 수 있다(처리 전 다시 읽기도 상세 API)
    fireEvent.click($('#ar-ok')!);
    await screen.findByText('AR-099를 확인하고 적용했습니다 · 감사 로그에 남았습니다');
    expect(acts(f).map((x) => x.path)).toEqual(['/api/v1/admin-requests/ar-z/confirm']);
    cleanup();
    await open('/approvals?box=confirm&ar=ar-nope', 'town', [A, Z], { pages: { '': { ids: ['ar-a'], next: 'c2' }, c2: { ids: ['ar-z'], next: null } } });
    await waitFor(() => expect(detail()).toContain('AR-030 · 첫 쪽'));
  });
  it('[BH-approvals-156][TP4106-05] 처리 직전 다시 읽기가 실패하면 보내지 않고 조회 오류를 보인다', async () => {
    const f = await open('/approvals?box=confirm', 'town', [ar()]);
    await waitFor(() => expect($('#ar-ok')).not.toBeNull());
    f.s.list.push({ status: 500, body: { code: 'SERVER_INTERNAL', message: '처리하지 못했습니다. 일시적인 오류입니다. 잠시 뒤 다시 시도하세요' } });
    fireEvent.click($('#ar-ok')!);
    await screen.findByText(/^확인 요청을 불러오지 않았습니다/);
    expect(acts(f)).toHaveLength(0);
    expect(screen.queryByText('이미 처리된 요청입니다')).toBeNull();
  });
  it('[BH-approvals-146][TP4106-06] 담당 시스템 · 모델 확정 최종 승인 대상은 이름으로(못 찾으면 코드)', async () => {
    const R = ar({ before: { roles: ['modeler'], systems: ['ERP'], areas: [] }, after: { roles: ['modeler', 'da'], systems: ['ERP', 'ZZZ'], areas: [] } });
    const P = ar({ id: 'ar-p', no: 'AR-004', kind: 'policy_loosen', target: null, targetName: null, title: '결재 정책 느슨해짐', before: { finalModel: { ERP: true } }, after: { finalModel: { ERP: false, ZZZ: false } } });
    await open('/approvals?box=confirm', 'town', [R, P], { systems: [{ code: 'ERP', name: '전사 자원 관리' }] });
    const cells = () => [...$('#ar-detail')!.querySelectorAll('.set-tbl tbody tr')].map((tr) => [...tr.children].map((c) => c.textContent));
    await waitFor(() => expect(cells()[1]).toEqual(['담당 시스템', '전사 자원 관리', '전사 자원 관리, ZZZ']));
    fireEvent.click($('#ar-rows tr[data-ar="AR-004"]')!);
    await waitFor(() => expect(cells()[0]).toEqual(['모델 확정 최종 승인', '전사 자원 관리 켬', '전사 자원 관리 끔 · ZZZ 끔']));
  });
});

describe('수정 2 — 알림 링크 ar=번호 · 상세 조회 중 처리 막기 · 처리 중 [더 보기] 막기(TP4106-R01 · R02 · R03)', () => {
  const pages = { '': { ids: ['ar-a'], next: 'c2' }, c2: { ids: ['ar-z'], next: null } };
  const A = () => ar({ id: 'ar-a', no: 'AR-030', title: '첫 쪽' });
  const Z = () => ar({ id: 'ar-z', no: 'AR-099', title: '먼 쪽 요청' });
  it('[BH-approvals-145][TP4106-R01] 알림 링크(ar=요청 번호)가 첫 쪽 밖이면 번호로 상세를 읽어 그 요청을 연다 — 처리는 그 요청 id로', async () => {
    const f = await open('/approvals?box=confirm&ar=AR-099', 'town', [A(), Z()], { pages });
    await waitFor(() => expect(detail()).toContain('AR-099 · 먼 쪽 요청'));
    expect(f.s.sent.map((x) => x.path)).toContain('/api/v1/admin-requests/AR-099');
    expect(detail()).not.toContain('AR-030');
    fireEvent.click($('#ar-ok')!);
    await screen.findByText('AR-099를 확인하고 적용했습니다 · 감사 로그에 남았습니다');
    expect(acts(f).map((x) => x.path)).toEqual(['/api/v1/admin-requests/ar-z/confirm']);
  });
  it('[BH-approvals-145][TP4106-R02] 링크 대상 상세를 읽는 동안 첫 요청 · 처리 버튼을 보이지 않는다 — 응답 뒤 그 요청, 없음(404)이 확인된 뒤에만 첫 요청', async () => {
    const g = gate();
    const f = await open('/approvals?box=confirm&ar=AR-099', 'town', [A(), Z()], { pages, gates: [{ method: 'GET', path: '/api/v1/admin-requests/AR-099', wait: g.wait }] });
    await waitFor(() => expect(arRows()).toEqual(['AR-030']));
    await waitFor(() => expect(f.s.gates).toHaveLength(0)); // 상세 요청이 나갔다(문에 붙잡힘)
    expect($('#ar-detail')?.getAttribute('aria-busy')).toBe('true');
    expect(detail()).toContain('불러오는 중');
    expect(detail()).not.toContain('AR-030');
    expect($('#ar-ok')).toBeNull();
    expect($('#ar-no')).toBeNull();
    expect($('#ar-rows tr.sel')).toBeNull();
    g.open();
    await waitFor(() => expect(detail()).toContain('AR-099 · 먼 쪽 요청'));
    expect($('#ar-ok')).not.toBeNull();
    expect(acts(f)).toHaveLength(0);
    cleanup();
    const h = gate();
    const f2 = await open('/approvals?box=confirm&ar=AR-404', 'town', [A(), Z()], { pages, gates: [{ method: 'GET', path: '/api/v1/admin-requests/AR-404', wait: h.wait }] });
    await waitFor(() => expect(f2.s.gates).toHaveLength(0));
    await waitFor(() => expect(arRows()).toEqual(['AR-030']));
    expect($('#ar-ok')).toBeNull();
    h.open();
    await waitFor(() => expect(f2.s.sent.map((x) => x.path)).toContain('/api/v1/admin-requests/AR-404'));
    await waitFor(() => expect(detail()).toContain('AR-030 · 첫 쪽'));
    expect($('#ar-ok')).not.toBeNull();
  });
  it('[BH-approvals-145][TP4106-R02] 링크 대상 상세 조회가 실패(500)하면 첫 요청을 열지 않고 오류 + [다시 시도]', async () => {
    const f = await open('/approvals?box=confirm&ar=AR-099', 'town', [A(), Z()], {
      pages,
      gates: [{ method: 'GET', path: '/api/v1/admin-requests/AR-099', ans: { status: 500, body: { code: 'SERVER_INTERNAL', message: '처리하지 못했습니다. 일시적인 오류입니다. 잠시 뒤 다시 시도하세요' } } }],
    });
    await waitFor(() => expect(detail()).toMatch(/^확인 요청을 불러오지 않았습니다/));
    expect(detail()).not.toContain('AR-030');
    expect($('#ar-ok')).toBeNull();
    fireEvent.click(within($('#ar-detail')!).getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(detail()).toContain('AR-099 · 먼 쪽 요청'));
    expect(f.s.sent.filter((x) => x.path === '/api/v1/admin-requests/AR-099')).toHaveLength(2);
  });
  it('[BH-approvals-156][TP4106-R03] 처리 직전 다시 읽는 중에는 [더 보기]가 막힌다 — 그사이 끝난 요청은 보내지 않는다', async () => {
    const f = await open('/approvals?box=confirm', 'town', [A(), Z()], { pages });
    await waitFor(() => expect($('#ar-ok')).not.toBeNull());
    const g = gate();
    f.s.gates.push({ method: 'GET', path: '/api/v1/admin-requests?status=all&limit=200', wait: g.wait });
    const calls = f.s.listCalls;
    fireEvent.click($('#ar-ok')!);
    await waitFor(() => expect(f.s.gates).toHaveLength(0)); // 다시 읽기가 나갔다(문에 붙잡힘)
    f.s.ars.find((x) => x.id === 'ar-a')!.status = 'ok'; // 그사이 다른 사람이 처리
    const more = screen.getByRole('button', { name: '더 보기' }) as HTMLButtonElement;
    expect(more.disabled).toBe(true);
    fireEvent.click(more);
    expect(f.s.sent.some((x) => x.path.includes('cursor=c2'))).toBe(false);
    g.open();
    await screen.findByText('이미 처리된 요청입니다');
    expect(f.s.listCalls).toBe(calls + 1);
    expect(acts(f)).toHaveLength(0);
    await waitFor(() => expect((screen.getByRole('button', { name: '더 보기' }) as HTMLButtonElement).disabled).toBe(false));
  });
});

describe('수정 3 — 링크 대상 확인 상태를 목록 조회와 떼어 둔다(TP4106-R02 남은 몫)', () => {
  const pages = { '': { ids: ['ar-a'], next: 'c2' }, c2: { ids: ['ar-z'], next: null } };
  const A = () => ar({ id: 'ar-a', no: 'AR-030', title: '첫 쪽' });
  const Z = () => ar({ id: 'ar-z', no: 'AR-099', title: '먼 쪽 요청' });
  const ERR = { status: 500, body: { code: 'SERVER_INTERNAL', message: '처리하지 못했습니다. 일시적인 오류입니다. 잠시 뒤 다시 시도하세요' } };
  const page2Fail: Gate = { method: 'GET', path: '/api/v1/admin-requests?status=all&limit=200&cursor=c2', ans: ERR };
  /** [더 보기]를 눌러 다음 쪽 읽기가 실패하게 한다(목록 캐시는 남고 목록 쿼리는 오류 상태) */
  const moreFails = async (f: Awaited<ReturnType<typeof open>>) => {
    fireEvent.click(screen.getByRole('button', { name: '더 보기' }));
    await waitFor(() => expect(f.s.gates.some((g) => g.path.includes('cursor=c2'))).toBe(false));
    await waitFor(() => expect((screen.getByRole('button', { name: '더 보기' }) as HTMLButtonElement).disabled).toBe(false));
    expect(arRows()).toEqual(['AR-030']);
  };
  it('[BH-approvals-145][TP4106-R02] 상세 조회가 늦는 동안 [더 보기]가 실패해도 대기를 지키고 첫 요청 처리 버튼을 보이지 않는다 — 응답 뒤 그 요청', async () => {
    const g = gate();
    const f = await open('/approvals?box=confirm&ar=AR-099', 'town', [A(), Z()], {
      pages,
      gates: [{ method: 'GET', path: '/api/v1/admin-requests/AR-099', wait: g.wait }, page2Fail],
    });
    await waitFor(() => expect(arRows()).toEqual(['AR-030']));
    await waitFor(() => expect(f.s.gates.some((x) => x.path.endsWith('/AR-099'))).toBe(false)); // 상세 요청이 문에 붙잡힘
    await moreFails(f);
    expect($('#ar-detail')?.getAttribute('aria-busy')).toBe('true');
    expect(detail()).toContain('불러오는 중');
    expect(detail()).not.toContain('AR-030');
    expect($('#ar-ok')).toBeNull();
    expect($('#ar-no')).toBeNull();
    expect($('#ar-wd')).toBeNull();
    expect($('#ar-rows tr.sel')).toBeNull();
    g.open();
    await waitFor(() => expect(detail()).toContain('AR-099 · 먼 쪽 요청'));
    expect($('#ar-ok')).not.toBeNull();
    expect(acts(f)).toHaveLength(0);
  });
  it('[BH-approvals-145][TP4106-R02] 상세 조회가 실패(500)한 뒤 [더 보기]가 실패해도 오류 + [다시 시도]를 지키고 첫 요청을 열지 않는다', async () => {
    const f = await open('/approvals?box=confirm&ar=AR-099', 'town', [A(), Z()], {
      pages,
      gates: [{ method: 'GET', path: '/api/v1/admin-requests/AR-099', ans: ERR }, page2Fail],
    });
    await waitFor(() => expect(detail()).toMatch(/^확인 요청을 불러오지 않았습니다/));
    await moreFails(f);
    expect(detail()).toMatch(/^확인 요청을 불러오지 않았습니다/);
    expect(detail()).not.toContain('AR-030');
    expect($('#ar-ok')).toBeNull();
    expect($('#ar-no')).toBeNull();
    expect($('#ar-rows tr.sel')).toBeNull();
    fireEvent.click(within($('#ar-detail')!).getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(detail()).toContain('AR-099 · 먼 쪽 요청'));
    expect($('#ar-ok')).not.toBeNull();
    expect(acts(f)).toHaveLength(0);
  });
  it('[BH-approvals-145][TP4106-R02] 상세 조회 중 [더 보기]가 실패하고 없음(404)이 확정되면 그때 첫 요청 — 처리는 첫 요청 id로', async () => {
    const g = gate();
    const f = await open('/approvals?box=confirm&ar=AR-404', 'town', [A(), Z()], {
      pages,
      gates: [{ method: 'GET', path: '/api/v1/admin-requests/AR-404', wait: g.wait }, page2Fail],
    });
    await waitFor(() => expect(arRows()).toEqual(['AR-030']));
    await waitFor(() => expect(f.s.gates.some((x) => x.path.endsWith('/AR-404'))).toBe(false));
    await moreFails(f);
    expect(detail()).toContain('불러오는 중');
    expect($('#ar-ok')).toBeNull();
    g.open();
    await waitFor(() => expect(detail()).toContain('AR-030 · 첫 쪽'));
    expect($('#ar-rows tr.sel')?.getAttribute('data-ar')).toBe('AR-030');
    fireEvent.click($('#ar-ok')!);
    await screen.findByText('AR-030를 확인하고 적용했습니다 · 감사 로그에 남았습니다');
    expect(acts(f).map((x) => x.path)).toEqual(['/api/v1/admin-requests/ar-a/confirm']);
  });
});
