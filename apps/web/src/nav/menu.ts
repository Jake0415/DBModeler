/**
 * 상단 메뉴 표 — 목업 assets/app.js buildShell(3505~3544줄)과 같은 묶음 · 순서 · 이름.
 * 항목마다 필요한 권한 id(packages/rules PERMS)를 두고 판정은 accessFor(canUser) 하나로 한다.
 * 근거:
 * - 표준 사전▾: DICT_TABS(2831줄) — 목업은 모든 사람에게 같은 목록을 보인다 = dict.view(모든 역할, 15-rbac §2 ‘표준 사전 · 변경 내역 보기’)
 * - 모델: 모든 사람에게(3531줄) = model.view(모든 역할 · 조회 범위)
 * - 결재함: 모든 사람에게(3532줄 — 대기함 · 내 신청 · 참조함) = 권한 id 없음(세션만)
 * - 관리▾: can('settings') || can('users')(3528줄), 안의 시스템 상태는 can('settings')(3535줄)
 * - 감사 로그(단독): 관리▾가 없고 can('audit.view')일 때(3536줄)
 */
import type { Me } from '@neodb/api-client';
import type { PermId } from '@neodb/rules';
import { accessFor, type Access } from '../session/access';
import type { Family } from '../screens';

export type Perms = PermId | readonly PermId[] | null;

export interface MenuLink {
  to: string;
  label: string;
  perm: Perms;
}
export type MenuEntry = MenuLink | 'sep';

export const DICT_MENU: readonly MenuEntry[] = [
  { to: '/dictionary', label: '통합 검색', perm: 'dict.view' },
  { to: '/excel-import', label: '사전 엑셀 일괄', perm: 'dict.view' },
  { to: '/uploads', label: '업로드 이력', perm: 'dict.view' },
  'sep',
  { to: '/dict-grid', label: '직접 등록', perm: 'dict.view' },
  'sep',
  { to: '/candidates', label: '후보 큐', perm: 'dict.view' },
  { to: '/dict-history', label: '변경 내역', perm: 'dict.view' },
  'sep',
  { to: '/domain-groups', label: '도메인 그룹 · 분류', perm: 'dict.view' },
  { to: '/datatypes', label: '데이터 타입 · 축약명', perm: 'dict.view' },
  { to: '/std-common', label: '공통표준 · 행정표준코드', perm: 'dict.view' },
  { to: '/rules', label: '검수 기준', perm: 'dict.view' },
];

export const ADMIN_MENU: readonly MenuEntry[] = [
  { to: '/settings', label: '설정', perm: ['settings', 'users'] },
  { to: '/audit', label: '감사 로그', perm: 'audit.view' },
  { to: '/ops-status', label: '시스템 상태', perm: 'settings' },
];

export interface TopItem {
  key: 'dict' | 'model' | 'appr' | 'admin' | 'audit';
  label: string;
  /** 켜지는 화면 묶음 */
  family: Family;
  perm: Perms;
  to?: string;
  menu?: readonly MenuEntry[];
}

export const TOP_MENU: readonly TopItem[] = [
  { key: 'dict', label: '표준 사전', family: 'dict', perm: 'dict.view', menu: DICT_MENU },
  { key: 'model', label: '모델', family: 'model', perm: 'model.view', to: '/system' },
  { key: 'appr', label: '결재함', family: 'appr', perm: null, to: '/approvals' },
  { key: 'admin', label: '관리', family: 'admin', perm: ['settings', 'users'], menu: ADMIN_MENU },
  { key: 'audit', label: '감사 로그', family: 'admin', perm: 'audit.view', to: '/audit' },
];

/** 사전 바구니(상단 바 아이콘) — can('dict.request')일 때만(3540줄) */
export const BASKET_PERM: PermId = 'dict.request';

export type Resolved<T> = T & { access: Access };
export type ResolvedEntry = Resolved<MenuLink> | 'sep';
export type ResolvedTop = Resolved<TopItem> & { items?: ResolvedEntry[] };

const HIDDEN: Access = { state: 'hidden' };

/** 구분선은 앞뒤에 보이는 항목이 있을 때만 남긴다 */
function tidy(entries: ResolvedEntry[]): ResolvedEntry[] {
  const out: ResolvedEntry[] = [];
  for (const e of entries) {
    if (e === 'sep') {
      if (out.length && out[out.length - 1] !== 'sep') out.push(e);
    } else if (e.access.state !== 'hidden') out.push(e);
  }
  while (out[out.length - 1] === 'sep') out.pop();
  return out;
}

export function resolveEntries(me: Me, entries: readonly MenuEntry[], today: string): ResolvedEntry[] {
  return tidy(entries.map((e) => (e === 'sep' ? e : { ...e, access: accessFor(me, e.perm, today) })));
}

export function resolveTopMenu(me: Me, today: string): ResolvedTop[] {
  const out: ResolvedTop[] = TOP_MENU.map((t) => {
    const r: ResolvedTop = { ...t, access: accessFor(me, t.perm, today) };
    if (t.menu) r.items = resolveEntries(me, t.menu, today);
    return r;
  });
  // 감사 로그 단독 링크는 관리▾가 없을 때만 (관리▾ 안에 같은 항목이 있다)
  const admin = out.find((t) => t.key === 'admin');
  const audit = out.find((t) => t.key === 'audit');
  if (admin && audit && admin.access.state !== 'hidden') audit.access = HIDDEN;
  return out;
}
