// @vitest-environment jsdom
/** T-P3-703 마이페이지 › 알림 설정(목업 mypage.html 70 ~ 75 · 166 ~ 170) · 결재함 집계(approvals.html drawStats) */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ApprovalStats } from '@neodb/api-client';
import { renderApp } from './render';
import { meOf } from './fixtures';
import { durText } from '../src/pages/approvals/StatsBox';

afterEach(() => {
  cleanup();
  localStorage.clear();
});
const $ = (s: string) => document.querySelector<HTMLElement>(s);
const toasts = () => [...document.querySelectorAll('.toasts .toast .tx')].map((t) => t.textContent ?? '');

describe('알림 설정', () => {
  function open(put: Array<{ status: number; body?: unknown }> = []) {
    const f = { prefs: { rev: 2, appOff: ['cc'] as string[], mailOff: [] as string[] }, puts: [] as Array<{ body: unknown; ifMatch: string | null }> };
    renderApp('/mypage#notify', (url, init) => {
      if (url.endsWith('/auth/me')) return { status: 200, body: meOf('tmodin') };
      if (url.endsWith('/notify-prefs') && init.method === 'PUT') {
        const body = JSON.parse(String(init.body)) as { appOff: string[]; mailOff: string[] };
        f.puts.push({ body, ifMatch: new Headers(init.headers).get('if-match') });
        const r = put.shift();
        if (r) return r;
        f.prefs = { rev: f.prefs.rev + 1, ...body };
        return { status: 200, body: f.prefs };
      }
      if (url.endsWith('/notify-prefs')) return { status: 200, body: f.prefs };
      return { status: 404 };
    });
    return f;
  }
  const box = (name: string) => screen.findByRole<HTMLInputElement>('checkbox', { name });
  const CC = '참조 앱 알림';

  it('[BH-_shell-038] 표 — 목업 순서 · 필수는 끌 수 없음 · 메일 없음은 ‘—’ · 지금 끈 종류', async () => {
    open();
    expect((await box(CC)).checked).toBe(false);
    expect([...document.querySelectorAll('#nt-body tr td:first-child')].map((x) => x.textContent)).toEqual([
      '결재 요청 (내 차례)', '내 신청 결과 (승인·반려·회수)', '참조', '후보 등록·처리 결과', '긴 작업 완료 (엑셀 검증·산출물)', '표준 재검토 가능 · 공동 편집 충돌',
    ]);
    expect((await box('결재 요청 (내 차례) 앱 알림')).disabled).toBe(true);
    expect((await box('결재 요청 (내 차례) 메일(정책상 필수)')).disabled).toBe(true);
    expect((await box('내 신청 결과 (승인·반려·회수) 메일')).checked).toBe(true);
    expect(document.querySelectorAll('#nt-body tr')[2]!.querySelectorAll('td')[2]!.textContent).toBe('—');
    expect($('#nt-state')!.textContent).toBe('앱 알림 끔: 참조');
    expect($('#setbar')!.classList.contains('show')).toBe(false);
  });

  it('바꾸면 저장 바(건수) → [저장] = If-Match로 통째로 바꾸기 · 저장됨', async () => {
    const f = open();
    fireEvent.click(await box(CC));
    fireEvent.click(await box('긴 작업 완료 (엑셀 검증·산출물) 앱 알림'));
    expect($('#sb-msg')!.textContent).toBe('저장하지 않은 변경 2건 · 알림 설정');
    // 탭을 바꿔도 남는다
    fireEvent.click(screen.getByRole('tab', { name: '프로필' }));
    expect($('#sb-msg')!.textContent).toContain('2건');
    fireEvent.click($('#sb-save')!);
    await waitFor(() => expect(f.puts).toEqual([{ body: { appOff: ['job'], mailOff: [] }, ifMatch: '2' }]));
    await waitFor(() => expect(toasts()).toContain('저장했습니다 — 알림 설정'));
    expect($('#sb-msg')!.textContent).toContain('저장됨');
  });

  it('[되돌리기] → 마지막 저장값', async () => {
    const f = open();
    fireEvent.click(await box(CC));
    fireEvent.click($('#sb-revert')!);
    expect((await box(CC)).checked).toBe(false);
    expect(f.puts).toEqual([]);
    expect(toasts()).toContain('마지막 저장값으로 되돌렸습니다');
  });

  it('Ctrl+S · Cmd+S → 저장(브라우저 저장 창은 막음), 바뀐 것이 없으면 안내 — 어느 탭에서든', async () => {
    const f = open();
    fireEvent.click(await box(CC));
    fireEvent.click(screen.getByRole('tab', { name: '프로필' }));
    expect(fireEvent.keyDown(document.body, { key: 's' })).toBe(true);
    expect(fireEvent.keyDown(document.body, { key: 's', ctrlKey: true })).toBe(false);
    await waitFor(() => expect(toasts()).toContain('저장했습니다 — 알림 설정'));
    expect(f.puts).toEqual([{ body: { appOff: [], mailOff: [] }, ifMatch: '2' }]);
    expect(fireEvent.keyDown(document.body, { key: 'S', metaKey: true })).toBe(false);
    expect(toasts()).toContain('바뀐 내용이 없습니다');
    expect(f.puts).toHaveLength(1);
  });

  it('[변경 보기] — 바꾸기 전 → 후 값, 바깥 누르기 · Esc(초점은 단추로) · 되돌리면 닫힘', async () => {
    open();
    const cc = await box(CC);
    expect($('#sb-diff')).toBeNull();
    fireEvent.click(cc);
    fireEvent.click(await box('내 신청 결과 (승인·반려·회수) 메일'));
    const b = screen.getByRole('button', { name: '변경 보기' });
    expect(b.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(b);
    const pop = screen.getByRole('dialog', { name: '저장하지 않은 변경' });
    expect(b.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(pop);
    expect(pop.querySelector('.caption')!.textContent).toBe('저장하지 않은 변경 2건');
    expect([...pop.querySelectorAll('li')].map((x) => x.textContent)).toEqual([
      '알림 설정 · 알림 받기 · 내 신청 결과 (승인·반려·회수) 메일 켬 → 끔',
      '알림 설정 · 알림 받기 · 참조 앱 알림 끔 → 켬',
    ]);
    fireEvent.keyDown(pop, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: '저장하지 않은 변경' })).toBeNull();
    expect(document.activeElement).toBe(b);
    fireEvent.click(b);
    fireEvent.click(document.body);
    expect(screen.queryByRole('dialog', { name: '저장하지 않은 변경' })).toBeNull();
    fireEvent.click(b);
    fireEvent.click($('#sb-revert')!);
    expect($('#sb-pop')).toBeNull();
    fireEvent.click(await box(CC));
    expect($('#sb-pop')).toBeNull();
  });

  it('저장 실패 → 되돌리고 알림', async () => {
    open([{ status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } }]);
    fireEvent.click(await box(CC));
    fireEvent.click($('#sb-save')!);
    await waitFor(() => expect(toasts().some((t) => t.startsWith('저장하지 않았습니다'))).toBe(true));
    expect((await box(CC)).checked).toBe(false);
  });

  it('다른 곳에서 먼저 바꿈(409) → 서버의 지금 값으로 맞추고 알림', async () => {
    const f = open([{ status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: '저장하지 않았습니다. 그사이 다른 사람이 먼저 바꿨습니다. 최신 상태를 다시 불러온 뒤 고치세요' } }]);
    fireEvent.click(await box(CC));
    f.prefs = { rev: 5, appOff: ['rev'], mailOff: [] };
    fireEvent.click($('#sb-save')!);
    await waitFor(async () => expect((await box('표준 재검토 가능 · 공동 편집 충돌 앱 알림')).checked).toBe(false));
    expect((await box(CC)).checked).toBe(true);
    expect(toasts().some((t) => t.includes('먼저 바꿨습니다'))).toBe(true);
  });
});

const stats = (o: Partial<ApprovalStats> = {}): ApprovalStats => ({
  period: 'month', type: '', from: '2026-11-30T15:00:00.000Z', total: 10, totalAll: 12, live: 4, late: 1, done: 3, rejected: 2, withdrawn: 1, items: 25, approvePct: 60, itemRejected: 3,
  avgMs: 90 * 60_000, ended: 6, slaDays: 3,
  waiting: [{ step: 'da', n: 3, late: 1 }, { step: 'final', n: 1, late: 0 }],
  oldest: [{ id: 'REQ-1', title: '오래된 문서', days: 5, late: true }],
  reasons: [{ text: '중복 용어', kinds: ['doc', 'item'], n: 4 }],
  requesters: [{ id: 'tda', name: '시험 DA', n: 6, live: 2, late: 1, done: 3, rejected: 1, withdrawn: 0, items: 20 }, { id: 'tmod', name: '시험 모델러', n: 4, live: 2, late: 0, done: 0, rejected: 1, withdrawn: 1, items: 5 }],
  ...o,
});
const EMPTY = stats({ total: 0, live: 0, late: 0, done: 0, rejected: 0, withdrawn: 0, items: 0, approvePct: null, itemRejected: 0, avgMs: null, ended: 0, waiting: [], oldest: [], reasons: [], requesters: [] });

describe('결재함 집계', () => {
  function open(who = 'tda', path = '/approvals?box=stats', reply: (u: URL) => { status: number; body?: unknown } = () => ({ status: 200, body: stats() })) {
    const asked: string[] = [];
    renderApp(path, (url) => {
      const u = new URL(url, 'http://x');
      if (u.pathname.endsWith('/auth/me')) return { status: 200, body: meOf(who) };
      if (u.pathname === '/api/v1/approval-stats') {
        asked.push(u.search);
        return reply(u);
      }
      if (u.pathname === '/api/v1/approvals') return { status: 200, body: { items: [], nextCursor: null } };
      return { status: 404 };
    });
    return asked;
  }
  const btn = (n: string) => screen.findByRole('button', { name: n });

  it('[BH-approvals-137] 박스 ‘집계’ — 검색 · 목록 대신 집계, 기간 · 유형 선택(포커스 유지)', async () => {
    const asked = open('tda', '/approvals');
    fireEvent.click(await btn('집계'));
    expect((await btn('집계')).getAttribute('aria-pressed')).toBe('true');
    await waitFor(() => expect($('#stats')!.textContent).toContain('문서 10건 (전체 기간 12건)'));
    expect($('#stats')!.textContent).toMatch(/\d+\/\d+ ~ 오늘 · 신청일 기준/);
    expect($('#f-q')).toBeNull();
    expect($('#rows')).toBeNull();
    const week = await btn('이번 주');
    week.focus();
    fireEvent.click(week);
    await waitFor(() => expect(asked.at(-1)).toContain('period=week'));
    const seg = screen.getByRole('group', { name: '문서 유형' });
    fireEvent.click(within(seg).getByRole('button', { name: '표준 사전' }));
    await waitFor(() => expect(asked.at(-1)).toContain('type=dict'));
    expect(document.activeElement).toBe(week);
    expect(week.getAttribute('aria-pressed')).toBe('true');
  });

  it('[BH-approvals-137] 보는 사람 — DA · 기관 담당자 · Admin만 단추, 나머지는 단추도 요청도 없음', async () => {
    for (const [who, on] of [['tda', true], ['town', true], ['tadm', true], ['tmod', false], ['taud', false]] as const) {
      const asked = open(who);
      await btn('내 신청 0');
      expect(!!screen.queryByRole('button', { name: '집계' }), who).toBe(on);
      if (on) await waitFor(() => expect(asked.length, who).toBeGreaterThan(0));
      else expect(asked, who).toEqual([]);
      cleanup();
    }
  });

  it('[BH-approvals-138] 카드 다섯 — 기한 넘김 빨강 · 승인율 · 반려·회수 · 평균 시간 · 처리 항목 / 없을 때 문구', async () => {
    open();
    await waitFor(() => expect(document.querySelectorAll('.kpi')).toHaveLength(5));
    const k = () => [...document.querySelectorAll('.kpi')].map((x) => [...x.children].map((c) => c.textContent!.trim()).join('|'));
    expect(k()).toEqual(['4|진행 중|기한 넘김 1', '3|완료|승인율 60%', '2 · 1|반려 · 회수|항목 반려 3건', '1.5시간|평균 처리 시간|끝난 문서 6건 기준', '25|처리 항목|문서 10건에 든 항목']);
    expect(document.querySelector('.kpi')!.classList.contains('warn')).toBe(true);
    cleanup();
    open('tda', '/approvals?box=stats', () => ({ status: 200, body: stats({ late: 0, approvePct: null, avgMs: null, ended: 0 }) }));
    await waitFor(() => expect(document.querySelectorAll('.kpi')).toHaveLength(5));
    expect(k().slice(0, 4)).toEqual(['4|진행 중|기한 넘김 없음', '3|완료|결정된 문서 없음', '2 · 1|반려 · 회수|항목 반려 3건', '—|평균 처리 시간|끝난 문서 없음']);
    expect([30_000, 59 * 60_000, 36e5, 47 * 36e5, 60 * 36e5].map(durText)).toEqual(['1분', '59분', '1.0시간', '47.0시간', '2.5일']);
  });

  it('[BH-approvals-139][BH-approvals-140][BH-approvals-141] 어디서 기다리나 · 상태 분포 · 반려 사유 · 요청자별', async () => {
    open();
    const w = await screen.findByRole('region', { name: '진행 중 — 어디서 기다리나' });
    expect([...w.querySelectorAll('tbody tr')].map((r) => r.textContent)).toEqual(['DA 승인 대기DA31', '최종 승인 대기기관 담당자10']);
    expect(within(w).getByRole('link', { name: 'REQ-1' }).getAttribute('href')).toBe('/approvals?doc=REQ-1');
    expect(w.textContent).toContain('오래된 문서5일');
    expect(w.textContent).toContain('기한 = 설정 › 기관 › 운영 목표의 결재 기한(3일)');
    const s = screen.getByRole('region', { name: '상태 분포' });
    expect(within(s).getByRole('img', { name: '진행 중 4건, 완료 3건, 반려 2건, 회수 1건' })).toBeTruthy();
    expect([...s.querySelectorAll('.st-leg li')].map((x) => x.textContent)).toEqual(['진행 중440%', '완료330%', '반려220%', '회수110%']);
    expect(s.querySelector('tbody')!.textContent).toBe('중복 용어문서 반려 · 항목 반려4');
    const p = screen.getByRole('region', { name: '요청자별' });
    expect([...p.querySelectorAll('tbody tr')].map((r) => r.querySelector('td')!.textContent)).toEqual(['시험 DA (나)', '시험 모델러']);
    expect(p.querySelector('progress')!.getAttribute('aria-label')).toBe('시험 DA 60%');
    cleanup();
    open('tda', '/approvals?box=stats', () => ({ status: 200, body: stats({ live: 0, oldest: [], reasons: [] }) }));
    expect(await screen.findByText('진행 중인 문서가 없습니다.')).toBeTruthy();
    expect(screen.getByText('이 기간에 반려가 없습니다.')).toBeTruthy();
  });

  it('[BH-approvals-142] 문서 0건 — 기간 · 유형 문구', async () => {
    open('tda', '/approvals?box=stats', () => ({ status: 200, body: EMPTY }));
    expect(await screen.findByText('이번 달에 들어온 문서가 없습니다. 기간을 넓혀 보세요.')).toBeTruthy();
    fireEvent.click(await btn('모델 확정'));
    expect(await screen.findByText('이번 달에 들어온 모델 확정 문서가 없습니다. 기간을 넓혀 보세요.')).toBeTruthy();
  });

  it('못 읽으면 실패 문구 + [다시 시도]', async () => {
    let bad = true;
    open('tda', '/approvals?box=stats', () => (bad ? { status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } } : { status: 200, body: stats() }));
    const again = await btn('다시 시도');
    bad = false;
    fireEvent.click(again);
    await waitFor(() => expect(document.querySelectorAll('.kpi')).toHaveLength(5));
  });
});
