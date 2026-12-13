import { or, sql, type SQL } from 'drizzle-orm';
import { schema } from '@neodb/db';
import type { Actor } from '@neodb/domain';
import { auditScopeFilter, auditScopeOf, type AuditScopeR, type RulesCtx } from '@neodb/rules';
import { escapeLike } from './query.js';

/** 감사 로그를 볼 수 있는 범위 — 전체 · 감리 좁은 범위 · 없음 */
export type AuditViewScope = 'all' | 'auditor' | 'none';

/**
 * 판정은 @neodb/rules auditScopeOf 한 곳(T-P4-202 · F-003 — 29 R-12 · R-15 · 목업 audit.html 52 ~ 63줄):
 * 지금 역할로 audit.view가 없으면 없음(사용 중지 · 기한 지남 포함), 감리 역할을 뺀 나머지로도 audit.view가 있으면 전체(여러 역할 = 넓은 쪽), 아니면 감리.
 * 감사 전용 권한 id는 없다(PERMS 그대로) — 감리의 좁은 범위는 감리 역할에 붙은 규칙이다.
 */
export function auditViewScope(ctx: RulesCtx, actor: Actor): AuditViewScope {
  return auditScopeOf(ctx, actor).kind;
}

const t = schema.auditEvents;
/** 감사 대상 글 끝의 ‘(문서 id)’ — 결재 감사는 대상이 `{제목}({신청번호})`다(approvals.service audit). 맞는 결재 문서가 없으면 문서 기록이 아니다 */
const DOC_STEP = sql`(select d.step from appr.documents d where d.id = substring(${t.target} from '\\(([^()]+)\\)$'))`;

/**
 * 질의 조건(rules auditScopeFilter 그대로) — null = 조건 없음(전체). 감리:
 *   kind = work(기관 관리 기록 제외) AND (sys_code 없음 OR 담당 시스템 — 조회 범위 기관 전체면 시스템 조건 없음)
 *   AND (결재 문서 기록이면 그 문서의 지금 단계가 승인 완료(done) — 반려 · 회수 · 진행 중 제외, D-144 ⑤ / 아니면 내려받기 · 공표 · 사전 반영 · 영구 삭제)
 */
export function auditScopeSql(s: AuditScopeR): SQL | undefined {
  const f = auditScopeFilter(s);
  if (f === null) return undefined;
  if (f === 'none') return sql`false`;
  const kinds = sql`${t.kind} in (${sql.join(f.kinds.map((k) => sql`${k}`), sql`, `)})`;
  const sys = f.systems === 'all' ? sql`true` : sql`(${t.sysCode} is null or ${t.sysCode} = any(${sql.param([...f.systems])}::text[]))`;
  const acts = or(...f.acts.map((r) => sql`${t.act} like ${r.prefix !== undefined ? `${escapeLike(r.prefix)}%` : `%${escapeLike(r.contains!)}%`} escape '\\'`))!;
  const steps = sql`${DOC_STEP} in (${sql.join(f.docSteps.map((x) => sql`${x}`), sql`, `)})`;
  return sql`(${kinds} and ${sys} and (case when ${DOC_STEP} is not null then ${steps} else ${acts} end))`;
}

/** 응답 scope 칸(iam-me 조각 AuditViewScope — 감리 보기 띠 · 내보내기 범위 표기, T-P4-206) */
export function auditScopeDto(s: AuditScopeR): { kind: 'all' | 'auditor'; systems: string[] | null } {
  if (s.kind === 'auditor') return { kind: 'auditor', systems: s.systems === 'all' ? null : [...s.systems] };
  return { kind: 'all', systems: null };
}
