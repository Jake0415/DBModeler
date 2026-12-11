/**
 * 전체 검색 창(Ctrl+K) 규칙 — 순수 함수. 목업 app.js gsearchOpen(2966 ~ 2993줄)의 묶음 · 최대 수 · 글자를 제품 주소로 옮긴 것(BH-_shell-021 ~ 026).
 * 일치 판정은 @neodb/rules globalSearchMatches 하나(2글자 이하 앞부분 · 3글자 이상 포함 · 대소문자 무시 — BH-_shell-023).
 */
import type { DictSearchItem, GlobalSearchResult, Me } from '@neodb/api-client';
import { DICT_KIND_NAME, GLOBAL_SEARCH_LIMITS } from '@neodb/domain';
import { globalSearchMatches } from '@neodb/rules';
import { STEP_NAME } from '../pages/approvals/apprRules';
import { ADMIN_MENU, DICT_MENU, TOP_MENU, type Perms } from '../nav/menu';
import { SCREENS, type Screen } from '../screens';
import { accessFor } from '../session/access';

export type GroupName = '표준 사전' | '결재 문서' | '모델' | '화면';

export interface Hit {
  group: GroupName;
  /** 목록 안에서 하나뿐인 값 — 묶음이 늦게 와 줄이 밀려도 고른 줄을 지킨다 */
  key: string;
  text: string;
  /** 고정폭으로 보이는 글자(영문 약어 · 문서 번호 · 물리명) — 문서는 앞, 나머지는 뒤 */
  mono?: string;
  monoFirst?: boolean;
  sub: string;
  to: string;
}

/** 사전은 순위를 매겨 자르므로 넉넉히 받는다(서버도 같은 순위 · 길이 순이라 앞쪽에 있다) */
export const DICT_FETCH = 50;
const DICT_MAX = 6;
const SCREEN_MAX = 4;

/** 표준 사전 — 이름 · 약어 일치만(서버는 여러 단어를 붙여 쓴 말 · 단어마다로도 찾지만 목업은 공백을 포함한 그대로),정확 → 앞부분 → 나머지 · 짧은 이름 먼저, 삭제 보관 제외, 최대 6 */
export function dictHits(q: string, items: readonly DictSearchItem[]): Hit[] {
  const u = q.trim().toUpperCase();
  const rank = (x: DictSearchItem): number => {
    const vs = [x.name.toUpperCase(), x.abbr.toUpperCase()];
    return vs.includes(u) ? 0 : vs.some((v) => v.startsWith(u)) ? 1 : 2;
  };
  return items
    .filter((x) => x.life !== 'archived' && (globalSearchMatches(q, x.name) || globalSearchMatches(q, x.abbr)))
    .sort((a, b) => rank(a) - rank(b) || a.name.length - b.name.length)
    .slice(0, DICT_MAX)
    .map((x) => ({
      group: '표준 사전',
      key: `dict:${x.kind}/${x.id}`,
      text: x.name,
      mono: x.abbr,
      sub: `${DICT_KIND_NAME[x.kind]} · ${x.id}${x.status === 'retired' ? ' · 사용 중지' : ''}`,
      to: `/dictionary?${new URLSearchParams({ q: x.name, sel: `${x.kind}/${x.id}` }).toString()}`,
    }));
}

type DocItem = NonNullable<GlobalSearchResult['docs']>['items'][number];
type ModelItem = NonNullable<GlobalSearchResult['models']>['items'][number];

/** 결재 문서 — 서버가 준 순서(볼 수 있는 문서만), 최대 5 */
export const docHits = (items: readonly DocItem[]): Hit[] =>
  items.slice(0, GLOBAL_SEARCH_LIMITS.doc).map((d) => ({
    group: '결재 문서',
    key: `doc:${d.id}`,
    text: d.title,
    mono: d.id,
    monoFirst: true,
    sub: STEP_NAME[d.step],
    to: `/approvals?${new URLSearchParams({ doc: d.id }).toString()}`,
  }));

/** 모델 — 엔터티 · 속성, 서버가 준 순서(볼 수 있는 영역만), 최대 8 */
export const modelHits = (items: readonly ModelItem[]): Hit[] =>
  items.slice(0, GLOBAL_SEARCH_LIMITS.model).map((m) => ({
    group: '모델',
    key: `model:${m.areaId}:${m.entityId}:${m.attrId ?? ''}`,
    ...(m.attrId === null ? { text: m.entityName, mono: m.entityPhys } : { text: `${m.entityName}.${m.attrName ?? ''}` }),
    sub: `${m.areaName} · ${m.attrId === null ? '엔터티' : '속성'}`,
    to: `/model?${new URLSearchParams({ area: m.areaId, focus: m.entityId }).toString()}`,
  }));

/** 화면 번호 — 목업 SCREENS ids(app.js 2884줄). 검색어로도 찾고 오른쪽에 보인다 */
const SCREEN_IDS: Readonly<Record<string, string>> = {
  '/': 'SC-55',
  '/dictionary': 'SC-10 · PN-11 · PN-12',
  '/dict-history': 'SC-16',
  '/excel-import': 'SC-13',
  '/dict-grid': 'SC-11',
  '/domain-groups': 'SC-17',
  '/rules': 'SC-43',
  '/datatypes': 'SC-19',
  '/std-common': 'SC-18',
  '/uploads': 'SC-15',
  '/candidates': 'SC-14',
  '/approvals': 'SC-20 · PN-21 · MO-22 · MO-23',
  '/db-catalog': 'SC-50',
  '/system': 'SC-30',
  '/model': 'SC-31 · PN-32 · PN-33 · PN-31G · PN-39 · PN-35 · PN-38',
  '/standardize': 'SC-34',
  '/term-wizard': 'SC-35',
  '/import-excel': 'SC-36a',
  '/import': 'SC-36',
  '/ddl': 'SC-37 · PN-37',
  '/outputs': 'SC-38',
  '/settings': 'SC-40 · SC-41 · SC-42',
  '/audit': 'SC-58',
  '/ops-status': 'SC-OPS',
  '/mypage': 'SC-51 · PN-50',
};

/** 메뉴에 있는 화면의 권한은 메뉴 표(nav/menu) 그대로 */
const MENU_PERMS: ReadonlyMap<string, Perms> = new Map(
  [...TOP_MENU, ...DICT_MENU, ...ADMIN_MENU].flatMap((e) => (e !== 'sep' && e.to ? [[e.to, e.perm] as const] : [])),
);
/** 메뉴에 없거나 메뉴와 다른 화면 — 라우트 · 화면 안의 보기 권한. 가져오기는 편집 권한(역할이 없으면 화면이 조작을 숨긴다), null = 세션만 */
const SCREEN_PERMS: Readonly<Record<string, Perms>> = {
  '/': null,
  '/mypage': null,
  '/model': 'model.view',
  '/standardize': 'model.view',
  '/term-wizard': 'model.view',
  '/ddl': 'model.view',
  '/outputs': 'model.view',
  '/db-catalog': 'dbcat.view',
  '/import-excel': 'model.edit',
  '/import': 'model.edit',
  '/settings': 'settings',
};
/** 권한을 정하지 않은 화면은 열 수 있는 것으로 보지 않는다 */
const canOpen = (s: Screen, me: Me, today: string): boolean => {
  const p = s.path in SCREEN_PERMS ? SCREEN_PERMS[s.path] : MENU_PERMS.get(s.path);
  return p !== undefined && accessFor(me, p, today).state === 'show';
};

/** 화면 — 이름 · 화면 번호 일치, 지금 열 수 있는 것만, 최대 4 */
export const screenHits = (q: string, me: Me, today: string): Hit[] =>
  SCREENS.filter((s) => (globalSearchMatches(q, s.title) || globalSearchMatches(q, SCREEN_IDS[s.path])) && canOpen(s, me, today))
    .slice(0, SCREEN_MAX)
    .map((s) => ({ group: '화면', key: `screen:${s.path}`, text: s.title, sub: SCREEN_IDS[s.path] ?? '', to: s.path }));

/** 지금 연 모델 화면과 같은 영역의 엔터티로 가는 것이면 그 대상 — 주소의 focus는 처음 열 때만 쓰이므로 화면에도 선택을 건넨다 */
export function openTarget(to: string, pathname: string, search: string): { area: string; id: string } | null {
  const u = new URL(to, 'http://x');
  const area = u.searchParams.get('area');
  const id = u.searchParams.get('focus');
  return u.pathname === '/model' && pathname === '/model' && area && id && new URLSearchParams(search).get('area') === area ? { area, id } : null;
}
