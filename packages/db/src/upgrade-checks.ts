import { ATTR_REASONS_DB, ENTITY_REASONS_DB } from './schema-judge.js';

/**
 * 설치 · 업그레이드 · 되돌림 사전 점검(T-P6-103 — F-562 · F-471 · F-1657). 읽기만 한다(행을 고치거나 지우지 않는다).
 *
 * - UPGRADE_PRECHECKS: 그 마이그레이션을 **적용하기 전에** 0건이어야 하는 행. 0건이 아니면 적용이 제약 위반(23514)으로 멈춘다 —
 *   fix의 처리(보통 투영 · 판정 행은 다시 계산되므로 사유를 비우고 재판정)를 한 뒤 다시 점검한다.
 * - ROLLBACK_PRECHECKS: 그 마이그레이션을 **되돌리기 전에** 세어 볼 행(되돌리면 옛 제약에 걸리거나 값이 사라짐). 0건이 아니면
 *   packages/db/rollback/<번호>-notes.md의 보존 · 복원 절차를 따른다.
 *
 * 쓰는 곳: 업그레이드 점검(설치 묶음 · 운영 확인), 통합 시험(p6-103-hygiene). 표가 아직 없으면(그 마이그레이션 전 단계 · 새 설치) 건너뛴다.
 */
export interface DbPrecheck {
  /** 안정 id `<번호>.<무엇>` */
  id: string;
  /** 대상 마이그레이션 태그(journal tag) */
  migration: string;
  /** 이 표가 있을 때만 돈다 */
  table: string;
  /** `select count(*)::int as n …` 꼴 — 읽기 전용 */
  sql: string;
  /** 0건이 아닐 때 할 일 */
  fix: string;
}

const inList = (xs: readonly string[]) => `(${xs.map((x) => `'${x}'`).join(', ')})`;

export const UPGRADE_PRECHECKS: readonly DbPrecheck[] = [
  {
    id: '0014.attr_reason',
    migration: '0014_judge_reason_kind',
    table: 'model.attr_idx',
    sql: `select count(*)::int as n from model.attr_idx where reason is not null and reason not in ${inList(ATTR_REASONS_DB)}`,
    fix: '속성(컬럼) 행에 엔터티 사유가 있음 — 판정 투영이라 reason을 비우고(update … set reason = null) 0014 적용 뒤 재판정(judge_dirty)으로 다시 채운다',
  },
  {
    id: '0014.entity_reason',
    migration: '0014_judge_reason_kind',
    table: 'model.entity_idx',
    sql: `select count(*)::int as n from model.entity_idx where reason is not null and (code is null or reason not in ${inList(ENTITY_REASONS_DB)})`,
    fix: '엔터티 행에 속성 사유가 있거나 판정 없는(code is null) 행에 사유가 있음 — reason을 비우고 0014 적용 뒤 재판정한다',
  },
];

export const ROLLBACK_PRECHECKS: readonly DbPrecheck[] = [
  {
    id: '0010.new_acts',
    migration: '0010_user_areas_hist_acts',
    table: 'appr.doc_history',
    sql: "select count(*)::int as n from appr.doc_history where act in ('attach_final', 'biz_unassigned')",
    fix: '0010이 넓힌 이력 값이 기록됨 — 0010 이전 CHECK를 다시 만들 수 없다. 스키마를 유지하고 이전 앱으로만 돌아간다(rollback/0010-notes.md)',
  },
  {
    id: '0010.user_areas',
    migration: '0010_user_areas_hist_acts',
    table: 'iam.user_areas',
    sql: 'select count(*)::int as n from iam.user_areas',
    fix: '할당 업무 영역 행이 있음 — 표를 지우기 전에 pg_dump -t iam.user_areas로 보존(rollback/0010-notes.md)',
  },
  {
    id: '0045.excl_types',
    migration: '0045_p5_402_w2',
    table: 'catalog.system_columns',
    sql: "select count(*)::int as n from catalog.system_columns where excl_types <> '{}'::text[]",
    fix: '시스템 컬럼 제외 유형이 저장됨 — 칸을 지우기 전에 보존 표로 복사(rollback/0045-notes.md ‘보존’)',
  },
  {
    id: '0045.applied_seq',
    migration: '0045_p5_402_w2',
    table: 'appr.doc_items',
    sql: 'select count(*)::int as n from appr.doc_items where applied_seq is not null',
    fix: '사전 항목 반영 순번이 매겨짐 — 칸을 지우기 전에 보존 표로 복사, 다시 올릴 때 복원(rollback/0045-notes.md)',
  },
  {
    id: '0045.lib_changed_pending',
    migration: '0045_p5_402_w2',
    table: 'outbox.events',
    sql: "select count(*)::int as n from outbox.events where topic = 'model.lib_changed' and delivered_at is null and failed_at is null",
    fix: "처리 안 된 'model.lib_changed' 행(0046 토픽)이 있음 — 0046부터 되돌리기 전에 worker가 전달을 끝내게 기다린다(rollback/0045-notes.md ‘새 토픽 행’)",
  },
];

export interface PrecheckResult {
  id: string;
  migration: string;
  /** 표가 없으면 null(건너뜀) */
  n: number | null;
  fix: string;
}

/** 점검 실행(읽기만) — 표가 없는 점검은 n null. pg Pool · Client 어느 것이든(query만 쓴다) */
export async function runPrechecks(
  q: { query: (text: string, values?: unknown[]) => Promise<{ rows: Array<Record<string, unknown>> }> },
  checks: readonly DbPrecheck[],
): Promise<PrecheckResult[]> {
  const out: PrecheckResult[] = [];
  for (const c of checks) {
    const has = (await q.query('select to_regclass($1) is not null as ok', [c.table])).rows[0]?.ok === true;
    const n = has ? Number((await q.query(c.sql)).rows[0]?.n ?? 0) : null;
    out.push({ id: c.id, migration: c.migration, n, fix: c.fix });
  }
  return out;
}
