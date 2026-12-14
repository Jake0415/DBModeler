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
export const DOC_ID = sql`substring(${t.target} from '\\(([^()]+)\\)$')`;
const IS_DOC = sql`exists (select 1 from appr.documents d where d.id = ${DOC_ID})`;

/**
 * 질의 조건(rules auditScopeFilter 그대로) — null = 조건 없음(전체). 감리:
 *   kind = work(기관 관리 기록 제외)
 *   AND 결재 문서 기록이면(대상 끝 ‘(문서 id)’에 맞는 결재 문서가 있으면) 그 문서의 지금 단계가 승인 완료(done)이고(반려 · 회수 · 진행 중 제외, D-144 ⑤)
 *       그 문서의 시스템이 담당 안(시스템 없는 문서 = 표준사전 신청 — 기관 공통이라 보임). 감사 행의 sys_code는 보지 않는다 —
 *       결재 서비스는 감사 행 sys_code를 비워 두므로(기존 행 포함) 비어 있다고 기관 전체로 보면 담당 밖 문서가 샌다(TP4202-01)
 *   / 아니면 (sys_code 없음 OR 담당 시스템) AND 내려받기 · 공표 · 사전 반영 · 영구 삭제. 조회 범위 기관 전체면 시스템 조건 없음
 */
export function auditScopeSql(s: AuditScopeR): SQL | undefined {
  const f = auditScopeFilter(s);
  if (f === null) return undefined;
  if (f === 'none') return sql`false`;
  const kinds = sql`${t.kind} in (${sql.join(f.kinds.map((k) => sql`${k}`), sql`, `)})`;
  const systems = f.systems === 'all' ? null : sql.param([...f.systems]);
  const sys = systems === null ? sql`true` : sql`(${t.sysCode} is null or ${t.sysCode} = any(${systems}::text[]))`;
  const docSys = systems === null ? sql`true` : sql`(d.system_code is null or d.system_code = any(${systems}::text[]))`;
  const acts = or(...f.acts.map((r) => sql`${t.act} like ${r.prefix !== undefined ? `${escapeLike(r.prefix)}%` : `%${escapeLike(r.contains!)}%`} escape '\\'`))!;
  const docOk = sql`exists (select 1 from appr.documents d where d.id = ${DOC_ID} and d.step in (${sql.join(f.docSteps.map((x) => sql`${x}`), sql`, `)}) and ${docSys})`;
  return sql`(${kinds} and (case when ${IS_DOC} then ${docOk} else (${sys} and ${acts}) end))`;
}

/** 응답 scope 칸(iam-me 조각 AuditViewScope — 감리 보기 띠 · 내보내기 범위 표기, T-P4-206) */
export function auditScopeDto(s: AuditScopeR): { kind: 'all' | 'auditor'; systems: string[] | null } {
  if (s.kind === 'auditor') return { kind: 'auditor', systems: s.systems === 'all' ? null : [...s.systems] };
  return { kind: 'all', systems: null };
}
