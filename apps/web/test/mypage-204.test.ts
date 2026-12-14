// @vitest-environment jsdom
// T-P4-204 마이페이지 ② — 내 작업 · 환경(테마 · 표 밀도 · 캔버스 밀도 · 진행 띠 · 시작 화면 · 단축키) · 저장 막대(보안 탭 주 버튼) ·
// F-1443(미리 채운 역할 변경 요청 창을 닫으면 주소의 req를 지움) · F-1444(권한표 = 서버 iamGetMyPermissions).
// 기대 근거(목업 = 사양): docs/ux/mockups/mypage.html 57 ~ 60 · 96 ~ 103 · 155 ~ 166 · 205 ~ 224줄, behaviors/mypage.json 035 ~ 037 · 051 ~ 055 · 063 · 064.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderApp, type Responder } from './render';
import { meOf } from './fixtures';
import { fakeIam } from './iamServer';
import { fakeMy, myCalls, type FakeMy } from './myServer';
import { readSingleKeys } from '../src/shell/prefs';

afterEach(() => {
  cleanup();
  localStorage.clear();
  delete document.documentElement.dataset.theme;
  delete document.documentElement.dataset.density;
  delete document.documentElement.dataset.cvDensity;
  vi.restoreAllMocks();
});

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel);
const $$ = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)];
const location = () => screen.getByTestId('location').textContent;
const toastText = () => $$('.toasts .toast .tx').map((t) => t.textContent ?? '');

function open(path: string, who = 'tmodin', mySetup?: (m: FakeMy) => void, extra?: Responder) {
  const me = meOf(who);
  const f = fakeIam(me, []);
  const my = fakeMy(me, f.responder, mySetup);
  // 알림 설정(GET · PUT /notify-prefs) — 끈 것만 저장(rev)
  let prefs = { rev: 1, appOff: [] as string[], mailOff: [] as string[] };
  const responder: Responder = (u, i) => {
    if (u.endsWith('/notify-prefs')) {
      if (i.method === 'PUT') prefs = { rev: prefs.rev + 1, ...(JSON.parse(String(i.body)) as { appOff: string[]; mailOff: string[] }) };
      return { status: 200, body: prefs };
    }
    return extra?.(u, i) ?? my.responder(u, i);
  };
  const view = renderApp(path, responder);
  return { f, view, my, me };
}

describe('탭 — 목업 mypage.html 26 ~ 34줄 순서', () => {
  it('[BH-mypage-002] 프로필 · 내 신청 · 내 작업 · 복구 사본 · 알림 설정 · 보안 · 환경 — #work · #env로 바로 열기', async () => {
    open('/mypage#env');
    const tabs = await screen.findAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['프로필', '내 신청', '내 작업', '복구 사본', '알림 설정', '보안', '환경']);
    expect(tabs[6]!.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByText('이 탭의 설정은 고르면 바로 적용됩니다. 저장할 필요가 없습니다.')).toBeTruthy();
    fireEvent.click(tabs[2]!);
    expect(within(screen.getByRole('tabpanel')).getByRole('link', { name: '결재함' })).toBeTruthy();
  });
});

describe('환경 — mypage.html 96 ~ 103 · 205 ~ 224줄', () => {
  const env = async () => {
    const r = open('/mypage#env');
    await screen.findByRole('group', { name: '테마' });
    return r;
  };
  const seg = (group: string, name: string) => within(screen.getByRole('group', { name: group })).getByRole('button', { name });

  it('[BH-mypage-051] 테마 — 바로 적용 · 저장 · 토스트 · 고른 값 눌림, 입력 중인 값(알림 설정)은 그대로', async () => {
    const { me } = await env();
    expect(seg('테마', '라이트').getAttribute('aria-pressed')).toBe('true');
    // 알림 설정에서 값 하나를 바꿔 둔다(저장 안 함)
    fireEvent.click(screen.getByRole('tab', { name: '알림 설정' }));
    const box = await screen.findByLabelText<HTMLInputElement>('내 신청 결과 (승인·반려·회수) 앱 알림');
    fireEvent.click(box);
    await waitFor(() => expect($('#sb-msg')!.textContent).toContain('저장하지 않은 변경 1건'));
    fireEvent.click(screen.getByRole('tab', { name: /^환경/ }));
    fireEvent.click(seg('테마', '다크'));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorage.getItem('neodb-theme')).toBe('dark');
    expect(seg('테마', '다크').getAttribute('aria-pressed')).toBe('true');
    expect(seg('테마', '라이트').getAttribute('aria-pressed')).toBe('false');
    await waitFor(() => expect(toastText()).toContain('테마를 ‘다크’로 바꿨습니다'));
    expect($('#sb-msg')!.textContent).toContain('저장하지 않은 변경 1건');
    expect(me.id).toBe('tmodin');
  });

  it('[BH-mypage-052] 표 밀도 — 문서 data-density · 저장 · 토스트', async () => {
    await env();
    expect(seg('표 밀도', '기본 36').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(seg('표 밀도', '촘촘 32'));
    expect(document.documentElement.dataset.density).toBe('compact');
    expect(localStorage.getItem('neodb-density')).toBe('compact');
    expect(seg('표 밀도', '촘촘 32').getAttribute('aria-pressed')).toBe('true');
    await waitFor(() => expect(toastText()).toContain('표 밀도를 ‘촘촘 32’ 높이로 바꿨습니다 — 목록 · 표(모델 표 보기 · 속성 그리드 포함)에 바로 적용됩니다'));
  });

  it('[BH-mypage-063] 캔버스 밀도 — 이 브라우저에 저장 · 문서 data-cv-density · 토스트(표 밀도와 따로)', async () => {
    await env();
    const den = document.documentElement.dataset.density;
    expect(seg('캔버스 밀도', '기본 20').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(seg('캔버스 밀도', '넓게 24'));
    expect(localStorage.getItem('neodb-cv-density')).toBe('comfy');
    expect(document.documentElement.dataset.cvDensity).toBe('comfy');
    expect(document.documentElement.dataset.density).toBe(den);
    expect(localStorage.getItem('neodb-density')).toBeNull();
    expect(seg('캔버스 밀도', '넓게 24').getAttribute('aria-pressed')).toBe('true');
    await waitFor(() => expect(toastText()).toContain('캔버스 밀도를 ‘넓게 24px’ 높이로 바꿨습니다 — 모델 화면의 엔터티 속성 줄에 적용됩니다'));
  });

  it('[BH-mypage-064] 닫은 진행 띠 다시 켜기 — 내 것만 지우고 n개 영역 토스트, 없으면 ‘닫아 둔 진행 띠가 없습니다’', async () => {
    localStorage.setItem('neodb-flow-off-tmodin', JSON.stringify({ a1: 1, a2: 1 }));
    localStorage.setItem('neodb-flow-off-tother', JSON.stringify({ a1: 1 }));
    await env();
    fireEvent.click(screen.getByRole('button', { name: '닫은 띠 다시 켜기' }));
    await waitFor(() => expect(toastText()).toContain('닫았던 진행 띠 2개 영역을 다시 켰습니다 — 그 영역의 모델 · 표준 맞추기 · 용어 자동분석에 다시 보입니다'));
    expect(localStorage.getItem('neodb-flow-off-tmodin')).toBeNull();
    expect(localStorage.getItem('neodb-flow-off-tother')).toBe(JSON.stringify({ a1: 1 }));
    fireEvent.click(screen.getByRole('button', { name: '닫은 띠 다시 켜기' }));
    await waitFor(() => expect(toastText()).toContain('닫아 둔 진행 띠가 없습니다'));
  });

  it('[BH-mypage-053] 시작 화면 — 저장 · 토스트 ‘… 다음 로그인부터’, 다시 열면 고른 값', async () => {
    await env();
    const sel = screen.getByLabelText<HTMLSelectElement>('로그인 후 첫 화면');
    expect([...sel.options].map((o) => o.textContent)).toEqual(['홈', '결재함', '최근 업무 영역']);
    expect(sel.selectedOptions[0]!.textContent).toBe('홈');
    fireEvent.change(sel, { target: { value: 'approvals' } });
    expect(localStorage.getItem('neodb-start')).toBe('approvals');
    await waitFor(() => expect(toastText()).toContain('시작 화면을 ‘결재함’(으)로 바꿨습니다 — 다음 로그인부터'));
    cleanup();
    await env();
    expect(screen.getByLabelText<HTMLSelectElement>('로그인 후 첫 화면').selectedOptions[0]!.textContent).toBe('결재함');
  });

  it('[BH-mypage-054] 한 글자 단축키 — 끄고 켜면 저장 · 토스트', async () => {
    await env();
    const k = screen.getByLabelText<HTMLInputElement>('한 글자 단축키(V·E·R·M) 사용');
    expect(k.checked).toBe(true);
    fireEvent.click(k);
    expect(readSingleKeys()).toBe(false);
    await waitFor(() => expect(toastText()).toContain('한 글자 단축키를 껐습니다'));
    fireEvent.click(k);
    expect(readSingleKeys()).toBe(true);
    await waitFor(() => expect(toastText()).toContain('한 글자 단축키를 켰습니다'));
  });
});

describe('내 작업 — mypage.html 57 ~ 60 · 158 ~ 166줄', () => {
  const doc = { id: 'REQ-2026-0009', type: 'dict', step: 'da', title: '<b>용어</b> 신청', req: 'tda', reqName: '시험 DA', line: { steps: ['da', 'final'], kind: 'dict' }, area: null, createdAt: '2026-12-02T01:00:00Z', doneAt: null, rev: 1, myTurn: false, n: 1 };
  const batch = { id: 'b-1', no: 'UP-0003', kind: 'term', state: '신청됨', by: 'tda', byName: '시험 DA', createdAt: '2026-12-03T02:00:00Z', rowsTotal: 12, holdLeft: 2, fileName: '용어<i>.xlsx' };
  const cand = (id: string, by: string, at: string) => ({ id, rev: 1, kind: 'word', name: `후보${id}`, abbr: 'X', state: 'open', placeCount: 1, createdAt: at, createdBy: { id: by, name: by }, doc: null, similar: [], here: null });
  const ev = (id: string, by: string, at: string) => ({ id, act: '분류어 추가', actor: { id: by, name: by }, at, category: 'admin', changed: [], for: null, ip: null, kind: 'set', result: 'ok', sysCode: null, target: `대상${id}`, why: '' });
  const server = (calls: string[]): Responder => (u) => {
    const url = new URL(u, 'http://x');
    const p = url.pathname;
    if (p === '/api/v1/approvals' && url.searchParams.get('box') === 'mine') return { status: 200, body: { items: [doc], nextCursor: null } };
    if (p === '/api/v1/dict-batches') {
      calls.push(`batches?${url.searchParams.toString()}`);
      return { status: 200, body: { items: [batch], nextCursor: null } };
    }
    // 사용처(목업 161줄 loc — 등록자 · 엔터티 · 속성)는 상세에만 있다(TP4204-03)
    if (p === '/api/v1/candidates/c1') {
      const pl = { areaId: 'a1', areaName: '인사', at: '2026-12-01T03:00:00Z', attrId: 'at1', attrName: '사번', by: { id: 'tda', name: '시험 DA' }, entId: 'e1', entName: '사원', systemName: 'ERP', ver: 1 };
      return { status: 200, body: { ...cand('c1', 'tda', '2026-12-01T03:00:00Z'), places: [pl], requesters: [], why: '', closed: null, openRequest: null } };
    }
    if (p === '/api/v1/candidates') {
      calls.push('cands');
      return { status: 200, body: { items: [cand('c1', 'tda', '2026-12-01T03:00:00Z'), cand('c2', 'tmod', '2026-12-04T03:00:00Z')], nextCursor: null, total: 2, counts: {} } };
    }
    if (p === '/api/v1/audit/events') {
      calls.push('audit');
      return { status: 200, body: { items: [ev('e1', 'tda', '2026-12-04T05:00:00Z'), ev('e2', 'tmod', '2026-12-05T05:00:00Z')], nextCursor: null, counts: { inPeriod: 2, matched: 2, older: 0 } } };
    }
    return undefined as never;
  };

  it('[BH-mypage-035][BH-mypage-037] 결재 문서 · 엑셀 묶음 · 후보 등록 · 설정 · 관리 — 내 것만 최신순, [열기] 주소, 글자로만', async () => {
    const calls: string[] = [];
    open('/mypage#work', 'tda', undefined, server(calls));
    await waitFor(() => expect($$('#work-body tr')).toHaveLength(4));
    const rows = $$('#work-body tr').map((r) => [...r.querySelectorAll('td')].map((td) => td.textContent));
    expect(rows.map((r) => r[1])).toEqual(['설정·관리', '엑셀 묶음', '사전 신청', '후보 등록']);
    expect(rows[0]![2]).toBe('분류어 추가 · 대상e1');
    expect(rows[1]![2]).toBe('용어<i>.xlsx · 용어 12행 UP-0003');
    expect(rows[1]![3]).toBe('신청됨 · 보류 2 남음');
    expect(rows[2]![2]).toBe('<b>용어</b> 신청 REQ-2026-0009');
    expect(rows[3]![2]).toBe("단어 '후보c1' · 사원.사번");
    expect($('#work-body b')).toBeNull();
    expect($('#work-body i')).toBeNull();
    const hrefs = $$('#work-body a').map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['/audit', '/uploads?b=b-1', '/approvals?box=mine&doc=REQ-2026-0009', '/candidates?c=c1']);
    expect(calls).toContain('batches?who=me&limit=100');
    fireEvent.click(within(screen.getByRole('tabpanel')).getByRole('link', { name: '결재함' }));
    await waitFor(() => expect(location()).toBe('/approvals'));
  });

  it('[BH-mypage-035] 감사 로그를 볼 권한(audit.view)이 없으면 설정 · 관리 기록을 읽지 않는다(PERMS)', async () => {
    const calls: string[] = [];
    open('/mypage#work', 'tmodin', undefined, server(calls));
    await waitFor(() => expect(calls).toContain('cands'));
    await waitFor(() => expect($$('#work-body tr').length).toBeGreaterThan(0));
    expect(calls).not.toContain('audit');
    expect($$('#work-body tr td:nth-child(2)').map((t) => t.textContent)).not.toContain('설정·관리');
  });

  it('[BH-mypage-036] 작업이 없으면 ‘아직 작업이 없습니다’', async () => {
    open('/mypage#work', 'tmodin', undefined, (u) => {
      const p = new URL(u, 'http://x').pathname;
      if (p === '/api/v1/approvals' || p === '/api/v1/dict-batches' || p === '/api/v1/candidates') return { status: 200, body: { items: [], nextCursor: null, total: 0, counts: {} } };
      return undefined as never;
    });
    await waitFor(() => expect($('#work-body')!.textContent).toBe('아직 작업이 없습니다'));
  });
});

describe('저장 막대 — 한 화면에 주 버튼 하나(BH-mypage-055)', () => {
  it('[BH-mypage-055] 막대가 떠 있으면 [비밀번호 변경]은 보조 버튼, 사라지면 다시 주 버튼 · 바뀐 탭 툴팁', async () => {
    open('/mypage#notify');
    const box = await screen.findByLabelText<HTMLInputElement>('내 신청 결과 (승인·반려·회수) 앱 알림');
    fireEvent.click(box);
    const nt = screen.getByRole('tab', { name: /^알림 설정/ });
    expect(nt.getAttribute('title')).toBe('저장하지 않은 변경 1건');
    fireEvent.click(screen.getByRole('tab', { name: '보안' }));
    const pw = await screen.findByRole('button', { name: '비밀번호 변경' });
    expect(pw.classList.contains('primary')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: '되돌리기' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '비밀번호 변경' }).classList.contains('primary')).toBe(true));
  });
});

describe('F-1443 · F-1444 — 프로필', () => {
  it('[BH-mypage-021][F-1443] 미리 채운 역할 변경 요청 창을 닫으면 주소의 req를 지워, 탭을 다녀와도 다시 열리지 않는다', async () => {
    open('/mypage?req=Admin&what=%EC%84%A4%EC%A0%95#profile', 'tmod');
    const dlg = await screen.findByRole('dialog', { name: '역할 변경 요청' });
    fireEvent.click(within(dlg).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(location()).toBe('/mypage'));
    fireEvent.click(screen.getByRole('tab', { name: '보안' }));
    await screen.findByLabelText('지금 비밀번호');
    fireEvent.click(screen.getByRole('tab', { name: '프로필' }));
    await screen.findByRole('button', { name: '역할 변경 요청' });
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole('dialog', { name: '역할 변경 요청' })).toBeNull();
  });

  it('[BH-mypage-014][F-1444] 권한표 열 · 칸 · 나 = 서버 iamGetMyPermissions 값(화면이 다시 계산하지 않음)', async () => {
    const { my } = open('/mypage', 'tmod', (m) => {
      m.perms = {
        cols: [
          { role: 'modeler', label: '모델러' },
          { role: 'da', label: 'DA' },
        ],
        rows: [{ id: 'model.edit', g: '모델', n: '서버가 준 이름', cells: [false, true], mine: false }],
        note: '서버 안내 문구',
      };
    });
    fireEvent.click(await screen.findByRole('button', { name: '권한표 보기' }));
    await waitFor(() => expect($$('#p-perms tbody tr')).toHaveLength(1));
    expect($$('#p-perms thead th').map((t) => t.textContent)).toEqual(['할 수 있는 일', '모델러', 'DA', '나']);
    expect($$('#p-perms tbody td').map((t) => t.textContent)).toEqual(['서버가 준 이름', '—', '●', '—']);
    expect(screen.getByText('서버 안내 문구')).toBeTruthy();
    expect(myCalls(my, 'GET', '/api/v1/me/permissions')).toHaveLength(1);
  });
});
