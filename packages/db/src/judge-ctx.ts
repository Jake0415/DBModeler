/**
 * 판정 문맥 읽기(F-999 · T-P4-001) — apps/api(approvals.sql loadUsers · loadRulesCtx, dict-check.ctx loadCheckBase)와
 * apps/worker(dict-batch-ctx loadRulesCtx · loadBase)가 같은 SQL을 두 벌 두던 것을 한 곳으로. 조립(행 → RulesCtx · 검사 바탕)은
 * @neodb/rules judge-ctx(rulesCtxFrom · checkBaseFrom)가 한다 — 이 파일은 읽기만(쓰기 없음, 부르는 쪽 트랜잭션 · 스냅샷 그대로).
 * 순서는 늘 같다(같은 DB면 같은 순서 — 검사 문맥 ETag가 기댄다): 사용자 id · 단어 id(apps/api와 같이 기본 정렬) · 도메인 id(collate "C") · 분류 이름 · id · 그룹 id · 타입 축약명.
 */
import { sql } from 'drizzle-orm';
import type { AccountKind, Actor, ApprovalPolicy, CheckType, Role } from '@neodb/domain';
import type { DbTx } from './audit.js';
import type { Db } from './index.js';
import { latestApprovalPolicy } from './appr.js';

type Q = Db | DbTx;
const rowsOf = <T>(r: { rows: unknown[] }) => r.rows as T[];

/** 판정에 쓰는 사용자 — Actor + 세션 판(sessRev — 권한 바뀜 판정) */
export type JudgeActor = Actor & { sessRev: number };

/**
 * 사용자 전체(활성 · 중지 포함 — 결재 후보 · 위임 계산) — 역할 · 담당 시스템 · 할당 영역 · 열린 위임(T-P4-202)을 함께.
 * deleg = iam.delegations의 열린 행(ended_at null — 사람마다 하나, 0038 delegations_open_uq). 기간 안인지는 판정이 오늘과 비교한다(rules delegActive) —
 * 기간이 지난 열린 행도 그대로 싣는다(worker iam.delegations_end가 닫기 전이라도 판정이 막는다).
 */
export async function loadJudgeActors(db: Q): Promise<JudgeActor[]> {
  const rows = rowsOf<{ id: string; name: string; status: Actor['status']; kind: AccountKind; until: string | null; view_scope: Actor['viewScope'] | null; pw_temp: boolean; sess_rev: string | number; roles: Role[]; systems: string[]; areas: string[]; deleg: { to: string; from: string; until: string } | null }>(
    await db.execute(sql`select u.id, u.name, u.status, u.kind, u.until::text as until, u.view_scope, u.pw_temp, u.sess_rev,
      coalesce((select array_agg(r.role order by r.role) from iam.user_roles r where r.user_id = u.id), '{}') as roles,
      coalesce((select array_agg(y.system_code order by y.system_code) from iam.user_systems y where y.user_id = u.id), '{}') as systems,
      coalesce((select array_agg(a.area_id::text order by a.area_id) from iam.user_areas a where a.user_id = u.id), '{}') as areas,
      (select json_build_object('to', d.to_id, 'from', d.date_from::text, 'until', d.date_until::text) from iam.delegations d where d.user_id = u.id and d.ended_at is null) as deleg
      from iam.users u order by u.id`));
  return rows.map((u) => ({
    id: u.id, name: u.name, roles: u.roles, systems: u.systems, areas: u.areas, status: u.status, kind: u.kind,
    until: u.until ?? undefined, viewScope: u.view_scope ?? undefined, pwTemp: u.pw_temp, sessRev: Number(u.sess_rev), // bigint는 문자열로 온다
    ...(u.deleg ? { deleg: { to: u.deleg.to, from: u.deleg.from, until: u.deleg.until } } : {}),
  }));
}

/** 결재 정책(최신 판 — 없으면 undefined, 조립이 기본값) · 지우지 않은 시스템(모델 최종 승인) · 영역 → 시스템 — @neodb/rules JudgeOrgRows 모양 */
export async function loadJudgeOrgRows(db: Q): Promise<{ policy: ApprovalPolicy | undefined; systems: Array<{ code: string; finalModel: boolean }>; areas: Array<{ id: string; systemCode: string }> }> {
  const policy = await latestApprovalPolicy(db);
  const systems = rowsOf<{ code: string; finalModel: boolean }>(await db.execute(sql`select code, final_model as "finalModel" from catalog.systems where deleted_at is null order by code`));
  const areas = rowsOf<{ id: string; systemCode: string }>(await db.execute(sql`select id::text as id, system_code as "systemCode" from catalog.areas order by id`));
  return { policy, systems, areas };
}

/** 분류의 연결 형식단어 — format_word, 없으면 이 분류를 가리키는 사용 중 형식단어(이름 · id 순 첫째). c = domain_classes 별칭(apps/api classFwSql과 같은 식) */
const CLASS_FW = sql.raw(`coalesce(c.format_word, (select w.name from dict.words w where w.domain_class_id = c.id and w.is_format and w.status = 'active' order by w.name, w.id limit 1), '')`);

/** 이름과 상관없는 검사 입력의 행 — @neodb/rules JudgeBaseRows 모양(단어 · 도메인 전부 · 분류 · 그룹 · 타입 · 시스템 이름) */
export async function loadJudgeBaseRows(db: Q): Promise<{
  words: Array<{ id: string; name: string; abbr: string; ver: number; status: 'active' | 'retired'; syn: string[]; forbid: string[]; isFormat: boolean; cls: string | null; eng: string; description: string }>;
  domains: Array<{ id: string; name: string; abbr: string; ver: number; status: 'active' | 'retired'; description: string; dataType: string; length: number | null; allowed: string }>;
  classes: Array<{ id: string; name: string; fw: string; group: string; active: boolean }>;
  groups: Array<{ id: string; name: string; active: boolean }>;
  types: CheckType[];
  systems: Array<{ code: string; name: string }>;
}> {
  const words = rowsOf<{ id: string; name: string; abbr: string; ver: number; status: 'active' | 'retired'; syn: string[]; forbid: string[]; isFormat: boolean; cls: string | null; eng: string; description: string }>(
    await db.execute(sql`select w.id, w.name, w.abbr, w.ver, w.status, w.synonyms as syn, w.forbidden as forbid, w.is_format as "isFormat", c.name as cls, w.eng, w.description
      from dict.words w left join dict.domain_classes c on c.id = w.domain_class_id order by w.id`));
  const domains = rowsOf<{ id: string; name: string; abbr: string; ver: number; status: 'active' | 'retired'; description: string; dataType: string; length: number | null; allowed: string }>(
    await db.execute(sql`select id, name, abbr, ver, status, description, data_type as "dataType", length, allowed from dict.domains order by id collate "C"`));
  const classes = rowsOf<{ id: string; name: string; fw: string; group: string; active: boolean }>(
    await db.execute(sql`select c.id, c.name, ${CLASS_FW} as fw, c.group_id as "group", c.status = 'active' as active from dict.domain_classes c order by c.name, c.id`));
  const groups = rowsOf<{ id: string; name: string; active: boolean }>(await db.execute(sql`select id, name, status = 'active' as active from dict.domain_groups order by id`));
  const types = rowsOf<CheckType>(await db.execute(sql`select ab, name as n, arg, status = '사용' as active, scope from types.logical_types order by ab`));
  const systems = rowsOf<{ code: string; name: string }>(await db.execute(sql`select code, name from catalog.systems where deleted_at is null order by code`));
  return { words, domains, classes, groups, types, systems };
}
