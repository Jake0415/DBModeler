// 권한별 메뉴 판정 — 역할상 할 일이 없으면 숨김, 지금만 못 하면 흐리게 + 이유 (15-rbac · 29 R-17). 판정은 canUser 하나.
import { describe, expect, it } from 'vitest';
import { accessFor, meToActor } from '../src/session/access';
import { resolveTopMenu, DICT_MENU, TOP_MENU } from '../src/nav/menu';
import { meOf, TODAY } from './fixtures';

const labels = (id: string) => resolveTopMenu(meOf(id), TODAY).filter((m) => m.access.state !== 'hidden').map((m) => m.label);

describe('Me → Actor', () => {
  it('서버가 준 역할 · 담당 시스템 · 기한 · 임시 비밀번호를 그대로 옮긴다', () => {
    const a = meToActor(meOf('tdatmp'));
    expect(a).toMatchObject({ id: 'tdatmp', roles: ['da'], systems: ['ERP'], status: 'active', pwTemp: true });
    expect(meToActor(meOf('tmod')).until).toBe('2027-02-01');
    expect(meToActor(meOf('tadm')).until).toBeUndefined();
  });
});

describe('accessFor — 숨김 · 흐리게 · 보임', () => {
  it('권한 id가 없는 항목(결재함 등)은 모두에게 보인다', () => {
    expect(accessFor(meOf('tview'), null, TODAY)).toEqual({ state: 'show' });
  });
  it('역할상 할 일이 없으면 숨김 — 모델러는 설정이 없다', () => {
    expect(accessFor(meOf('tmod'), 'settings', TODAY)).toEqual({ state: 'hidden' });
  });
  it('여러 권한 중 하나만 있어도 보인다(관리 = 설정 · 사용자)', () => {
    expect(accessFor(meOf('tadm'), ['settings', 'users'], TODAY)).toEqual({ state: 'show' });
    expect(accessFor(meOf('town'), ['settings', 'users'], TODAY)).toEqual({ state: 'hidden' });
  });
  it('지금만 못 하면 흐리게 + 이유 — 임시 비밀번호 DA의 1단계 승인', () => {
    const r = accessFor(meOf('tdatmp'), 'appr.da', TODAY);
    expect(r.state).toBe('dim');
    expect(r.state === 'dim' && r.reason).toBe('임시 비밀번호로 로그인했습니다. 새 비밀번호를 먼저 정하세요');
    // 임시 비밀번호여도 결재가 아닌 일은 그대로
    expect(accessFor(meOf('tdatmp'), 'dict.view', TODAY)).toEqual({ state: 'show' });
  });
  it('지금만 못 하면 흐리게 + 이유 — 사용 기한이 지난 모델러', () => {
    const r = accessFor(meOf('texp'), 'model.view', TODAY);
    expect(r).toEqual({ state: 'dim', reason: '사용 기한(2026-12-02)이 지난 계정입니다. 사업 담당자나 관리자에게 기한 연장을 요청하세요' });
  });
  it('기한이 지나도 역할상 없는 일은 숨김(흐리게가 아니다)', () => {
    expect(accessFor(meOf('texp'), 'settings', TODAY)).toEqual({ state: 'hidden' });
  });
});

describe('상단 메뉴 — 목업 buildShell(app.js 3527~3537)과 같은 묶음 · 순서', () => {
  it('묶음 순서: 표준 사전 · 모델 · 결재함 · 관리 · 감사 로그(관리가 없을 때만)', () => {
    expect(TOP_MENU.map((m) => m.label)).toEqual(['표준 사전', '모델', '결재함', '관리', '감사 로그']);
  });
  it('표준 사전 메뉴 순서는 목업 DICT_TABS와 같다(구분선 포함)', () => {
    expect(DICT_MENU.map((m) => (m === 'sep' ? '|' : m.label))).toEqual([
      '통합 검색', '사전 엑셀 일괄', '업로드 이력', '|', '직접 등록', '|', '후보 큐', '변경 내역', '|',
      '도메인 그룹 · 분류', '데이터 타입 · 축약명', '공통표준 · 행정표준코드', '검수 기준',
    ]);
  });
  it('Admin — 관리▾ 메뉴(설정 · 감사 로그 · 시스템 상태), 감사 로그 단독 링크는 없다', () => {
    expect(labels('tadm')).toEqual(['표준 사전', '모델', '결재함', '관리']);
    const admin = resolveTopMenu(meOf('tadm'), TODAY).find((m) => m.key === 'admin');
    expect(admin?.items?.map((i) => (i === 'sep' ? '|' : i.label))).toEqual(['설정', '감사 로그', '시스템 상태']);
  });
  it('모델러 · 조회만 — 관리 · 감사 로그 모두 숨김', () => {
    expect(labels('tmod')).toEqual(['표준 사전', '모델', '결재함']);
    expect(labels('tview')).toEqual(['표준 사전', '모델', '결재함']);
  });
  it('DA · 기관 담당자 · 감리 — 관리 대신 감사 로그 링크', () => {
    expect(labels('tda')).toEqual(['표준 사전', '모델', '결재함', '감사 로그']);
    expect(labels('town')).toEqual(['표준 사전', '모델', '결재함', '감사 로그']);
    expect(labels('taud')).toEqual(['표준 사전', '모델', '결재함', '감사 로그']);
  });
  it('기한이 지난 계정 — 메뉴는 남고 흐리게 + 이유', () => {
    const top = resolveTopMenu(meOf('texp'), TODAY);
    const model = top.find((m) => m.key === 'model');
    expect(model?.access.state).toBe('dim');
    expect(top.find((m) => m.key === 'appr')?.access.state).toBe('show');
  });
});
