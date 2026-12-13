import type { Actor, Role } from '@neodb/domain';
import { canUser, inScope, type RulesCtx } from './access.js';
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

/** 요청 창의 고를 수 있는 값(목업 RQ) — 내게 없는 역할 추가 · 담당이 아닌 사용 중 시스템(systems = 사용 중 시스템) · 역할 해제 */
export function roleChangeOptions(me: Actor, systems: ReadonlyArray<{ code: string; name: string }>): RoleChangeOptionR[] {
  return [
    ...ROLE_CHANGE_ROLES_R.filter((r) => !me.roles.includes(r)).map((r) => ({ key: r, label: ROLE_LABEL[r] })),
    ...systems.filter((s) => !inScope(me, s.code)).map((s) => ({ key: `sys:${s.code}`, label: `담당 시스템 추가 — ${s.name}` })),
    { key: 'off', label: '역할 해제' },
  ];
}

const keyOf = (v: RoleChangeValuesR): string => (v.want === 'role' ? v.role : v.want === 'system' ? `sys:${v.system}` : 'off');
/** 서버 재검사 — 고를 수 없는 값이면 not_option(400 VALIDATION_REQUIRED_SELECT) */
export const roleChangeDeny = (opts: readonly RoleChangeOptionR[], v: RoleChangeValuesR): 'not_option' | null => (opts.some((o) => o.key === keyOf(v)) ? null : 'not_option');

/**
 * 403 화면 · 모델 화면에서 온 주소로 창을 미리 채운다(목업 mypage 208 · 209줄, BH-mypage-021 · 022). null = 창을 열지 않음.
 * - ?req=sys&sys=<코드 또는 이름>: ‘담당 시스템 추가 — {시스템}’ + 사유 ‘{시스템} 모델 편집 필요’ — 이미 담당 · 없는 시스템이면 null
 * - ?req=<역할 글자>&what=<화면>: 목록 순서대로 처음 맞는 역할(없으면 key null — 창은 연다) + 사유 ‘{화면} 화면 사용 필요’(화면이 없으면 빈 칸)
 */
export function roleChangePrefill(q: { req?: string | null; what?: string | null; sys?: string | null }, opts: readonly RoleChangeOptionR[], systems: ReadonlyArray<{ code: string; name: string }> = []): { key: string | null; why: string } | null {
  if (q.req === 'sys') {
    const s = q.sys ? systems.find((x) => x.code === q.sys || x.name === q.sys) : undefined;
    if (!s || !opts.some((o) => o.key === `sys:${s.code}`)) return null;
    return { key: `sys:${s.code}`, why: `${s.name} 모델 편집 필요` };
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
