import { ALL_SYSTEMS, type Actor, type Step } from '@neodb/domain';
import { canUser, viewScopeOf, type RulesCtx } from './access.js';

/**
 * 감사 로그 조회 범위(T-P4-201 · F-003 · 29 R-12 · R-15 · 목업 audit.html 52 ~ 63줄) — 서버 질의 · 화면 · 권한 검사 표가 같은 판정을 쓴다.
 * - 전체(all): 감리 역할을 뺀 나머지 역할로도 audit.view가 있음(DA · Admin · 기관 담당자 — 여러 역할 = 넓은 쪽)
 * - 감리(auditor): 감리 역할로만 audit.view — **기관 관리 기록(kind admin — 설정 · 계정) 제외**, **담당 밖 시스템 기록 제외**(기관 전체 기록 sys_code null은 보임),
 *   결재 문서 기록은 **승인 완료(done) 문서만**(진행 중 · 반려 · 회수 제외 — act와 상관없이, D-144 ⑤), 그 밖의 기록은 내려받기 · 공표 · 사전 반영 · 영구 삭제만(목업 audOnly · 감리 보기 띠)
 * - 없음(none): audit.view 없음(사용 중지 · 기한 지남 포함 — canUser가 판정). 서버는 403(화면은 error.html 403, BH-audit-001)
 * 감사 전용 권한 id는 새로 만들지 않는다(PERMS 그대로) — 좁은 범위는 감리 역할에 붙은 규칙이다(apps/api audit/scope.ts가 이것으로 바뀐다 — T-P4-202).
 */
export type AuditScopeR = { kind: 'none' } | { kind: 'all' } | { kind: 'auditor'; systems: string[] | 'all' };

export function auditScopeOf(ctx: RulesCtx, u: Actor | undefined): AuditScopeR {
  if (!u || !canUser(ctx, u, 'audit.view')) return { kind: 'none' };
  if (canUser(ctx, { ...u, roles: u.roles.filter((r) => r !== 'auditor') }, 'audit.view')) return { kind: 'all' };
  return { kind: 'auditor', systems: viewScopeOf(u) === 'org' || u.systems.includes(ALL_SYSTEMS) ? 'all' : [...u.systems] };
}

/** 감리에게 보이는 기록 act(결재 문서 기록이 아닌 것) — 앞글자(prefix) 또는 포함(contains). 서버 LIKE 조건과 같은 표 */
export const AUDITOR_ACT_RULES_R: ReadonlyArray<{ readonly prefix?: string; readonly contains?: string }> = [
  { prefix: '내려받기' },
  { contains: '공표' },
  { contains: '사전 반영' },
  { prefix: '영구 삭제' },
];
export const auditorActOk = (act: string): boolean => AUDITOR_ACT_RULES_R.some((r) => (r.prefix !== undefined ? act.startsWith(r.prefix) : act.includes(r.contains!)));

/**
 * 감리 감사 화면에 보이는 결재 문서 단계 — **승인 완료(done)만**(TP4201-06 · D-144 ⑤ · 목업 audit.html 55줄 · BH-audit-003).
 * 반려 · 회수는 감사 화면에서 뺀다. 결재함 열람(appr-visibility docVisibility — 끝난 문서 = done · rejected · withdrawn)과는 따로 둔 규칙이다.
 */
export const AUDITOR_DOC_STEPS_R = ['done'] as const satisfies readonly Step[];

/**
 * 감사 한 줄 — kind = audit.events.kind(admin 기관 관리 · work 업무), sysCode = audit.events.sys_code(null = 기관 전체),
 * docStep = 결재 문서에 딸린 기록이면 그 문서의 지금 단계(appr.docs.step — da · biz · final · done · rejected · withdrawn), 문서 기록이 아니면 null
 */
export interface AuditRowR { kind: 'admin' | 'work'; sysCode: string | null; act: string; docStep: Step | null }

export function auditRowVisible(s: AuditScopeR, row: AuditRowR): boolean {
  if (s.kind === 'none') return false;
  if (s.kind === 'all') return true;
  if (row.kind === 'admin') return false;
  if (row.sysCode !== null && s.systems !== 'all' && !s.systems.includes(row.sysCode)) return false;
  return row.docStep !== null ? (AUDITOR_DOC_STEPS_R as readonly Step[]).includes(row.docStep) : auditorActOk(row.act);
}

/**
 * 서버 질의 조건 설명 — null = 조건 없음(전체), 'none' = 403, 객체 = 감리 조건:
 *   kind IN kinds AND (sys_code IS NULL [nullSystem] OR sys_code IN systems [systems = 'all'이면 시스템 조건 없음])
 *   AND (문서 기록이면 문서 단계 IN docSteps [승인 완료 done만] , 아니면 act가 acts 중 하나에 맞음)
 */
export interface AuditScopeFilterR {
  kinds: Array<'work'>;
  systems: string[] | 'all';
  nullSystem: true;
  docSteps: Step[];
  acts: ReadonlyArray<{ readonly prefix?: string; readonly contains?: string }>;
}
export function auditScopeFilter(s: AuditScopeR): AuditScopeFilterR | 'none' | null {
  if (s.kind === 'none') return 'none';
  if (s.kind === 'all') return null;
  return { kinds: ['work'], systems: s.systems, nullSystem: true, docSteps: [...AUDITOR_DOC_STEPS_R], acts: AUDITOR_ACT_RULES_R };
}
