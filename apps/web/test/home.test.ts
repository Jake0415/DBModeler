// @vitest-environment jsdom
// 홈 틀(SC-55) — 목업 home.html. 역할별 배치 · 섹션 머리는 목업대로, 값의 API가 없는 섹션은 빈 상태(조정자 판정 ⑤ — 거짓 ‘없음’ · 0 금지).
// 실제 값: Admin ‘7일 안 만료 계정’(iamListUsers) · DA 사전 구축 순서 카드(사용자별 닫기).
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { renderApp } from './render';
import { meOf, userItem } from './fixtures';
import { fakeIam, sentOf } from './iamServer';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel);
const cols = () => [...document.querySelectorAll('#home .hl > div')].map((c) => [...c.querySelectorAll(':scope > section h2, :scope > section .bguide b')].map((h) => h.textContent));
const NOT_YET = '아직 연결되지 않았습니다';

function open(who: string, users = [userItem({ id: 'tadm', roles: ['admin'] })]) {
  const f = fakeIam(meOf(who), users);
  const view = renderApp('/', f.responder);
  return { f, view };
}

describe('머리 — home.html 53 ~ 57 · 70줄', () => {
  it('[BH-home-001][SC-55] 제목 ‘홈’ 옆에 오늘 날짜 M/D(요일)', async () => {
    open('tmod');
    expect(await screen.findByRole('heading', { level: 1, name: '홈' })).toBeTruthy();
    expect($('#today')!.textContent).toBe('12/3(목)');
  });
});

describe('[BH-home-051] 역할별 배치 — home.html 231 ~ 235줄', () => {
  it('[BH-home-051][BH-home-037] 모델러(tmod ≈ 박설계) 8:4 — 오늘 할 일 · 업무 영역 / 내 신청, 등록한 후보가 없으면 내 후보 섹션 없음 · 내 결재 섹션 없음', async () => {
    open('tmod');
    await screen.findByRole('heading', { level: 1, name: '홈' });
    expect($('#home .hl')!.className).toBe('hl');
    expect(cols()).toEqual([['오늘 할 일', '업무 영역'], ['내 신청']]);
    expect(screen.queryByText('내 결재 · 기한 넘김')).toBeNull();
  });

  it('[BH-home-051][BH-home-049] 겸임(tmulti ≈ 김모델, 대표 DA) 8:4 — 사전 구축 순서 카드 포함', async () => {
    open('tmulti');
    await screen.findByRole('heading', { level: 1, name: '홈' });
    expect(cols()).toEqual([
      ['오늘 할 일', '사전 구축 순서', '업무 영역', '결재 흐름', '막힘 사유'],
      ['현황', '내 신청', '오래 머무는 결재', '사전 변경 · 최근 6주'],
    ]);
  });

  it('[BH-home-051][BH-home-045][BH-home-047] 기관 담당자(town ≈ 이현업) 4:8 — 맨 앞 ‘내 결재 · 기한 넘김’ + 트리 안내', async () => {
    open('town');
    await screen.findByRole('heading', { level: 1, name: '홈' });
    expect($('#home .hl')!.className).toBe('hl lf');
    expect(cols()).toEqual([
      ['내 결재 · 기한 넘김', '현황', '오래 머무는 결재', '사전 변경 · 최근 6주'],
      ['오늘 할 일', '업무 영역', '결재 흐름', '막힘 사유'],
    ]);
    const appr = $('#my-appr')!;
    expect(within(appr).getByRole('link', { name: '결재함' }).getAttribute('href')).toBe('/approvals?box=queue');
    expect(appr.textContent).toContain('모델 편집 권한이 없어 왼쪽 모델 트리는 접어 두었습니다. 트리 아래 [접기] 단추로 펼칠 수 있습니다.');
  });

  it('[BH-home-051] Admin(tadm) 4:8 · 조회만(tview)은 모델러 배치 + 내 결재 · 감리(taud)도 모델러 배치', async () => {
    open('tadm');
    await screen.findByRole('heading', { level: 1, name: '홈' });
    expect(cols()).toEqual([
      ['내 결재 · 기한 넘김', '현황', '오래 머무는 결재', '사전 변경 · 최근 6주'],
      ['오늘 할 일', '업무 영역', '결재 흐름', '막힘 사유'],
    ]);
    cleanup();
    open('tview');
    await screen.findByRole('heading', { level: 1, name: '홈' });
    expect(cols()).toEqual([['내 결재 · 기한 넘김', '오늘 할 일', '업무 영역'], ['내 신청']]);
    cleanup();
    open('taud');
    await screen.findByRole('heading', { level: 1, name: '홈' });
    expect(cols()).toEqual([['내 결재 · 기한 넘김', '오늘 할 일', '업무 영역'], ['내 신청']]);
  });

  it('[SC-55] 섹션 머리 링크는 제품 경로(목업 139 · 174 · 199 · 202 · 207줄)', async () => {
    open('tmulti');
    await screen.findByRole('heading', { level: 1, name: '홈' });
    const href = (name: string) => within($('#home')!).getByRole('link', { name }).getAttribute('href');
    expect(href('시스템 홈')).toBe('/system');
    expect(href('전체')).toBe('/approvals?box=mine');
    expect(href('검수 기준')).toBe('/rules');
    expect(href('결재함')).toBe('/approvals');
    expect(href('변경 내역')).toBe('/dict-history');
  });

  it('[BH-home-008] 값을 읽지 못하면 접지 않고 실패 한 줄 — 거짓 ‘처리할 일이 없습니다’ · 0건 · 빈 상태를 쓰지 않는다(T-P4-107 · G6S8)', async () => {
    open('tmod');
    await screen.findByRole('heading', { level: 1, name: '홈' });
    expect(await screen.findByText('할 일 일부를 불러오지 못했습니다. 화면을 새로 고치세요')).toBeTruthy();
    expect(screen.queryAllByText(NOT_YET)).toHaveLength(0);
    expect(await within($('#areas')!).findByText('불러오지 못했습니다. 화면을 새로 고치세요')).toBeTruthy();
    expect(document.body.textContent).not.toContain('처리할 일이 없습니다');
    expect(document.body.textContent).not.toMatch(/0건/);
  });
});

describe('[BH-home-014] Admin 오늘 할 일 — 7일 안 만료 계정', () => {
  it('[BH-home-014] users 권한이면 사용 중이고 0 ~ 7일 남은 사람만 ‘{이름} D-n · …’ + [사용자 · 역할]', async () => {
    const { f } = open('tadm', [
      userItem({ id: 'a1', name: '가', until: '2026-12-05' }),
      userItem({ id: 'a2', name: '나', until: '2026-12-10' }),
      userItem({ id: 'a3', name: '다', until: '2026-12-11' }),
      userItem({ id: 'a4', name: '라', until: '2026-12-02' }),
      userItem({ id: 'a5', name: '마', until: '2026-12-04', status: 'stopped' }),
    ]);
    const row = await screen.findByRole('row', { name: /7일 안 만료 계정/ });
    const cells = within(row).getAllByRole('cell').map((c) => c.textContent);
    expect(cells).toEqual(['7일 안 만료 계정', '2', '—', '가 D-2 · 나 D-7', '사용자 · 역할']);
    expect(within(row).getByRole('link', { name: '사용자 · 역할' }).getAttribute('href')).toBe('/settings?tab=users');
    expect(sentOf(f, 'GET', '/api/v1/users').length).toBeGreaterThan(0);
  });

  it('[BH-home-014] 만료가 가까운 사람이 없으면 ‘문제 없음: 7일 안 만료 계정 0건’ 한 줄', async () => {
    open('tadm', [userItem({ id: 'z', until: null })]);
    expect((await screen.findByText(/^문제 없음: /, { selector: '.ok-line' })).textContent).toContain('7일 안 만료 계정 0건');
  });

  it('[BH-home-014] users 권한이 없으면 사용자 목록을 부르지 않고 빈 상태', async () => {
    const { f } = open('tda');
    await screen.findByRole('heading', { level: 1, name: '홈' });
    expect(sentOf(f, 'GET', '/api/v1/users')).toHaveLength(0);
    expect(screen.queryByText(/7일 안 만료 계정/)).toBeNull();
  });
});

describe('[BH-home-049] 사전 구축 순서 — home.html 226 ~ 229 · 236줄', () => {
  it('[BH-home-049] DA 카드 — 단계 · 꼬리표 · 링크 · 설명', async () => {
    open('tda');
    const card = await screen.findByText('사전 구축 순서');
    const g = card.closest('section')!;
    expect([...g.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['도메인그룹', '/domain-groups'],
      ['분류', '/domain-groups'],
      ['직접 등록', '/dict-grid'],
      ['신청', '/dictionary?basket=1'],
    ]);
    expect(g.textContent).toContain('즉시 저장');
    expect(g.textContent).toContain('그룹은 DA가 바로 저장하고 감사 로그에 남습니다. 분류와 단어 · 도메인 · 용어는 결재가 끝나야 사전에 반영됩니다.');
  });

  it('[BH-home-050] [다시 보지 않기] → 카드가 사라지고 토스트 · 사용자별로 기억(다시 열어도 안 보임, 다른 사용자는 보임)', async () => {
    open('tda');
    fireEvent.click(await screen.findByRole('button', { name: '다시 보지 않기' }));
    expect(screen.queryByText('사전 구축 순서')).toBeNull();
    expect(document.querySelector('.toasts')!.textContent).toContain('사전 구축 순서 안내를 닫았습니다');
    expect(localStorage.getItem('dbm-home-buildguide-tda')).toBe('1');
    cleanup();
    open('tda');
    await screen.findByRole('heading', { level: 1, name: '홈' });
    expect(screen.queryByText('사전 구축 순서')).toBeNull();
    cleanup();
    open('tda2');
    expect(await screen.findByText('사전 구축 순서')).toBeTruthy();
  });
});

describe('사람이 친 값은 글자로만(R-01)', () => {
  it('[BH-home-014] 이름의 태그는 글자로', async () => {
    open('tadm', [userItem({ id: 'x1', name: '<img src=x onerror=alert(1)>', until: '2026-12-04' })]);
    const row = await screen.findByRole('row', { name: /7일 안 만료 계정/ });
    expect(row.querySelector('img')).toBeNull();
    expect(row.textContent).toContain('<img src=x onerror=alert(1)> D-1');
  });
});
