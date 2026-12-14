import type { Actor, Role } from '@neodb/domain';
import { canUser, inScope, viewScopeOf, type RulesCtx } from './access.js';
import { PERMS, type PermId } from './perms.js';

/**
 * 마이페이지 판정(T-P4-201) — 권한표 읽기(R-09 · 목업 mypage.html 293 ~ 296줄) · 역할 · 시스템 변경 요청 창(F-1260 · 187 ~ 210줄 · error.html 46 ~ 57줄) ·
 * 사업 기간 변경 미리보기(F-1365 · settings.html 778줄). 값 · 문구는 @neodb/domain me.ts · org.ts(여기는 접합 때문에 값 목록을 한 번 더 — 시험이 같은지 본다).
 */
export const PERM_TABLE_COLS_R: ReadonlyArray<readonly [Role, string]> = [['modeler', '모델러'], ['da', 'DA'], ['owner', '기관 담당자'], ['admin', 'Admin'], ['auditor', '감리']];
export interface MyPermRowR { id: PermId; g: string; n: string; cells: boolean[]; mine: boolean }

/** 권한표(읽기 전용) — PERMS 줄마다 역할 열의 허용(● · —)과 나(canUser, 대상 없음 — 범위는 설정 › 권한표에서) */
export function myPermTable(ctx: RulesCtx, me: Actor): { cols: ReadonlyArray<readonly [Role, string]>; rows: MyPermRowR[] } {
  return {
    cols: PERM_TABLE_COLS_R,
    rows: PERMS.map((p) => ({ id: p.id, g: p.g, n: p.n, cells: PERM_TABLE_COLS_R.map(([r]) => p.roles.includes('*') || p.roles.includes(r)), mine: canUser(ctx, me, p.id) })),
  };
}

// ---- 역할 · 시스템 변경 요청 ----

export const ROLE_CHANGE_ROLES_R = ['owner', 'da', 'modeler', 'admin'] as const satisfies readonly Role[];
const ROLE_LABEL: Record<(typeof ROLE_CHANGE_ROLES_R)[number], string> = { owner: '기관 담당자 추가', da: 'DA 추가', modeler: '모델러 추가', admin: 'Admin 추가' };
export interface RoleChangeOptionR { key: string; label: string }
export type RoleChangeValuesR = { want: 'role'; role: string } | { want: 'system'; system: string } | { want: 'off' };

/**
 * 이 사람이 볼 수 있는 시스템(조회 범위 — R-15) — 조회 범위가 기관 전체면 모두, 담당 시스템이면 담당만(deny.ts visibleSystems(ctx, 나, 'model.view', 코드)와 같은 결과 — 사용 가능한 사람 기준).
 * 요청 창의 선택지 · 미리 채우기 · 내 요청 이름 표시(roleChangeLabel의 sysName)는 이 목록에서만 이름을 찾는다(TP4201-04 · D-144 ③ — 범위 밖 시스템 존재 숨김).
 */
const seenSystems = <S extends { code: string }>(me: Actor, systems: readonly S[]): S[] => systems.filter((s) => viewScopeOf(me) === 'org' || inScope(me, s.code));
/** 시스템 코드 꼴(domain SYSTEM_CODE_RE와 같음 — 접합 때문에 여기 한 번 더) */
const SYS_CODE_RE = /^[A-Z][A-Z0-9]{1,9}$/;
/** 조회 범위 밖 시스템을 코드로만 다루는 사람(조회 범위 = 담당) — 이 사람에게는 범위 밖 · 없는 시스템이 같은 모양이어야 한다 */
const hidesOthers = (me: Actor | undefined): me is Actor => !!me && viewScopeOf(me) !== 'org';

/**
 * 요청 창의 고를 수 있는 값(목업 RQ) — 내게 없는 역할 추가 · 담당이 아닌 사용 중 시스템 중 **조회 범위 안**(visibleSystems — systems = 사용 중 시스템) · 역할 해제.
 * 조회 범위가 담당 시스템인 사람(외주 · 감리 기본)에게는 시스템 선택지가 없다 — 범위 밖 시스템은 403에서 넘어온 코드(roleChangePrefill)로만 요청한다.
 */
export function roleChangeOptions(me: Actor, systems: ReadonlyArray<{ code: string; name: string }>): RoleChangeOptionR[] {
  return [
    ...ROLE_CHANGE_ROLES_R.filter((r) => !me.roles.includes(r)).map((r) => ({ key: r, label: ROLE_LABEL[r] })),
    ...seenSystems(me, systems).filter((s) => !inScope(me, s.code)).map((s) => ({ key: `sys:${s.code}`, label: `담당 시스템 추가 — ${s.name}` })),
    { key: 'off', label: '역할 해제' },
  ];
}

const keyOf = (v: RoleChangeValuesR): string => (v.want === 'role' ? v.role : v.want === 'system' ? `sys:${v.system}` : 'off');
/**
 * 서버 재검사 — 고를 수 없는 값이면 not_option(400 VALIDATION_REQUIRED_SELECT).
 * me를 주면: 조회 범위가 담당인 사람의 시스템 요청은 선택지에 없어도 **내 담당이 아닌 코드면 받는다**(있는 · 없는 시스템을 같은 응답으로 — 존재를 알리지 않음, D-144 ③).
 * 조회 범위가 기관 전체면 모든 시스템이 보이므로 선택지에 없는 코드(없는 시스템 · 내 담당)는 not_option.
 */
export const roleChangeDeny = (opts: readonly RoleChangeOptionR[], v: RoleChangeValuesR, me?: Actor): 'not_option' | null => {
  if (opts.some((o) => o.key === keyOf(v))) return null;
  if (v.want === 'system' && hidesOthers(me) && SYS_CODE_RE.test(v.system) && !inScope(me, v.system)) return null;
  return 'not_option';
};

/**
 * 403 화면 · 모델 화면에서 온 주소로 창을 미리 채운다(목업 mypage 208 · 209줄, BH-mypage-021 · 022). null = 창을 열지 않음.
 * - ?req=sys&sys=<코드 또는 이름>: 조회 범위 안 시스템(visibleSystems)이면 ‘담당 시스템 추가 — {이름}’ + 사유 ‘{이름} 모델 편집 필요’, 이미 담당이면 null.
 *   조회 범위 안에 없으면 — 조회 범위가 담당인 사람(me)에게는 **사용자가 넣은 코드 그대로**(서버가 이름을 찾지 않음) key sys:<코드> · label ‘담당 시스템 추가 — {코드}’ ·
 *   사유 ‘{코드} 모델 편집 필요’ — 범위 밖 시스템과 없는 시스템이 같은 모양(TP4201-04 · D-144 ③). 코드 꼴이 아니거나(이름) 조회 범위가 기관 전체면 null.
 *   label이 있으면 선택지에 없는 값이다 — 화면은 이 값을 선택지에 더해 고른 채로 보인다.
 * - ?req=<역할 글자>&what=<화면>: 목록 순서대로 처음 맞는 역할(없으면 key null — 창은 연다) + 사유 ‘{화면} 화면 사용 필요’(화면이 없으면 빈 칸)
 */
export function roleChangePrefill(
  q: { req?: string | null; what?: string | null; sys?: string | null },
  opts: readonly RoleChangeOptionR[],
  systems: ReadonlyArray<{ code: string; name: string }> = [],
  me?: Actor,
): { key: string | null; why: string; label?: string } | null {
  if (q.req === 'sys') {
    if (!q.sys) return null;
    const vis = me ? seenSystems(me, systems) : systems;
    const s = vis.find((x) => x.code === q.sys || x.name === q.sys);
    if (s) return opts.some((o) => o.key === `sys:${s.code}`) ? { key: `sys:${s.code}`, why: `${s.name} 모델 편집 필요` } : null;
    if (!hidesOthers(me) || !SYS_CODE_RE.test(q.sys) || inScope(me, q.sys)) return null;
    return { key: `sys:${q.sys}`, label: `담당 시스템 추가 — ${q.sys}`, why: `${q.sys} 모델 편집 필요` };
  }
  if (!q.req) return null;
  const need = q.req;
  const m = opts.find((o) => need.toLowerCase().includes(o.key) || (need.includes('DA') && o.key === 'da') || (need.includes('Admin') && o.key === 'admin') || (need.includes('기관') && o.key === 'owner'));
  return { key: m ? m.key : null, why: q.what ? `${q.what} 화면 사용 필요` : '' };
}

// ---- 사업 기간 변경 미리보기(F-1365) ----

/** 종료일을 바꾸면 사용 기한이 함께 바뀔 계정 — 이 사업 · 외주 · 감리 · 사용 기한 = 지금 종료일(중지 포함 — 서버 updateProject와 같은 조건) */
export function projectPeriodFollowers(users: ReadonlyArray<{ id: string; projectId: string | null; kind: 'in' | 'out' | 'aud'; until: string | null }>, p: { id: string; to: string }): string[] {
  return users.filter((u) => u.projectId === p.id && (u.kind === 'out' || u.kind === 'aud') && u.until === p.to).map((u) => u.id);
}
