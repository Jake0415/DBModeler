// 설치 명령(npm run worker:install) — 소유 계정(DATABASE_OWNER_URL)으로 실행. 다시 실행해도 안전하다.
// ① pg-boss 스키마 설치 · 판 올림 ② 등록표의 큐 만들기 · 설정 맞추기(partition 없음 — 표를 만들지 않는 DML)
// ③ 등록표의 예약(cron) 등록 · 정의에서 뺀 예약 지우기(T-P2-203 — outbox.dispatch 1분 깨우기, 다시 실행해도 예약 하나)
// ④ 앱 계정에 스키마 USAGE · 표 SELECT + 런타임이 쓰는 표만 쓰기(F-299 근거 표) · 시퀀스 · 함수 실행 권한(CREATE · TRUNCATE 없음)
import pg from 'pg';
import { PgBoss } from 'pg-boss';
import { installBossOptions, PGBOSS_SCHEMA } from './boss.js';
import { queueOptions, type JobRegistry } from './jobs/registry.js';
import { errText, type Logger } from './log.js';

const SAFE_IDENT = /^[a-z_][a-z0-9_]{0,62}$/;

export class InstallError extends Error {
  override name = 'InstallError';
}

/** PostgreSQL 식별자 인용(큰따옴표 · 안의 큰따옴표는 두 번) — pg escapeIdentifier와 같은 규칙 */
export const quoteIdent = (s: string): string => `"${s.replace(/"/g, '""')}"`;

/** 권한 받을 앱 계정 이름 검사 — 특수 역할 PUBLIC(대소문자 무관)과 안전하지 않은 식별자를 거부한다 */
export function assertAppRoleName(appRole: string): void {
  if (appRole.toLowerCase() === 'public') {
    throw new InstallError(`권한 받을 대상 '${appRole}'은 특수 역할 PUBLIC(모든 역할)입니다 — DATABASE_URL의 앱 계정(neodb_app)만 허용합니다`);
  }
  if (!SAFE_IDENT.test(appRole)) throw new InstallError(`안전하지 않은 식별자: '${appRole}' — 소문자 · 숫자 · _만 허용합니다`);
}

type TablePriv = 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE';

/**
 * F-299 근거 표 — 런타임(neodb_app, runtimeBossOptions: migrate · createSchema · reindex 끔)이 pg-boss 12.41 plans.js에서 실제로 쓰는 문장 기준.
 * 표를 만들거나 지우는 일 · version 행 넣기(판 올림) · 큐 만들기 · 지우기 · 예약 등록 · 구독은 설치(소유 계정) 몫이라 런타임 권한에 넣지 않는다.
 * 여기 없는 표(pg-boss 판 올림으로 새로 생긴 표)는 SELECT만 — 통합 시험이 ‘모르는 표 없음’으로 판 올림을 알린다.
 */
export const RUNTIME_TABLE_PRIVILEGES: Readonly<Record<string, { privs: readonly TablePriv[]; why: string }>> = Object.freeze({
  job: { privs: ['SELECT', 'INSERT', 'UPDATE', 'DELETE'], why: '작업 보내기(INSERT) · 가져오기 · 완료 · 실패 · 재시도(UPDATE) · 보존 기간 정리(DELETE) — 분할 표(job_common · 큐별)도 같다' },
  job_dependency: { privs: ['SELECT', 'INSERT', 'UPDATE', 'DELETE'], why: '의존 작업 등록 · 부모 완료 반영 · 정리' },
  queue: { privs: ['SELECT', 'INSERT', 'UPDATE'], why: '시작 때 내부 큐 행 넣기(INSERT — 2026-12-07 실측: 없으면 시작이 permission denied) · 큐 통계 · 감시(monitor) 시각 칸 갱신 — 큐 지우기(DELETE)는 설치 · 운영 몫' },
  queue_stats: { privs: ['SELECT', 'INSERT', 'UPDATE', 'DELETE'], why: '유지 작업이 큐 통계 행을 쓰고 지운다' },
  version: { privs: ['SELECT', 'UPDATE'], why: '유지 · 예약 · 감시 시각 칸(maintained_on · cron_on · monitor_backoff_on) 갱신 — 판 행 넣기 · 판 올림은 설치' },
  instance: { privs: ['SELECT', 'INSERT', 'UPDATE', 'DELETE'], why: '런타임 인스턴스 등록 · 생존 신호 · 멈춤 표시 · 오래된 인스턴스 정리' },
  warning: { privs: ['SELECT', 'INSERT', 'DELETE'], why: '느린 질의 · 큰 큐 경고 기록 · 보존 정리(고치지 않음)' },
  bam: { privs: ['SELECT', 'UPDATE'], why: '설치가 넣은 비동기 판 올림 명령을 런타임 유지 작업이 실행하고 상태만 갱신' },
  schedule: { privs: ['SELECT', 'UPDATE'], why: '예약(cron) 실행 시각 갱신 — 예약 등록(schedule())은 쓰지 않는다' },
  subscription: { privs: ['SELECT'], why: '발행 · 구독(publish · subscribe)을 쓰지 않는다 — 읽기만' },
});

/** pg-boss 표 하나 — 분할 표는 부모 이름(parent)을 함께. 설치가 소유 계정 연결로 읽는다(TABLES_SQL) */
export interface BossTable {
  name: string;
  parent?: string | null;
}

/** 표 → 런타임 권한(분할 표는 부모의 권한, 근거 표에 없으면 SELECT만) */
export function runtimePrivilegesOf(t: BossTable): readonly TablePriv[] {
  const key = t.parent ?? t.name;
  return Object.hasOwn(RUNTIME_TABLE_PRIVILEGES, key) ? RUNTIME_TABLE_PRIVILEGES[key]!.privs : ['SELECT'];
}

/**
 * 앱 계정 권한 — 지금 있는 개체에 다시 준다(설치 · 판 올림 뒤마다). 기본 권한(ALTER DEFAULT PRIVILEGES)은 쓰지 않는다.
 * 표 권한(F-299): 옛 권한을 모두 거두고 → 모든 표 SELECT → 근거 표(RUNTIME_TABLE_PRIVILEGES)의 쓰기 권한만 표마다 더한다.
 * 분할 표에 넣는 쓰기는 부모 표 권한으로 검사되므로(PostgreSQL 분할 라우팅) 새 분할이 생겨도 런타임 쓰기는 막히지 않는다.
 */
export function grantStatements(appRole: string, schema = PGBOSS_SCHEMA, tables: readonly BossTable[] = []): string[] {
  assertAppRoleName(appRole);
  if (!SAFE_IDENT.test(schema)) throw new InstallError(`안전하지 않은 식별자: '${schema}'`);
  for (const t of tables) {
    if (!SAFE_IDENT.test(t.name) || (t.parent && !SAFE_IDENT.test(t.parent))) throw new InstallError(`안전하지 않은 식별자: '${t.name}'`);
  }
  const s = quoteIdent(schema);
  const r = quoteIdent(appRole);
  const writes = tables
    .map((t) => ({ t, privs: runtimePrivilegesOf(t) }))
    .filter((x) => x.privs.some((p) => p !== 'SELECT'))
    .map((x) => `GRANT ${x.privs.join(', ')} ON ${s}.${quoteIdent(x.t.name)} TO ${r}`);
  return [
    `REVOKE ALL ON SCHEMA ${s} FROM PUBLIC`,
    `REVOKE CREATE ON SCHEMA ${s} FROM ${r}`,
    `GRANT USAGE ON SCHEMA ${s} TO ${r}`,
    `REVOKE ALL ON ALL TABLES IN SCHEMA ${s} FROM ${r}`,
    `GRANT SELECT ON ALL TABLES IN SCHEMA ${s} TO ${r}`,
    ...writes,
    `GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA ${s} TO ${r}`,
    `GRANT EXECUTE ON ALL ROUTINES IN SCHEMA ${s} TO ${r}`,
  ];
}

/** 스키마의 표 · 분할 부모 — 설치 끝에 읽어 표마다 권한을 준다 */
const TABLES_SQL = `SELECT c.relname AS name,
  (SELECT p.relname FROM pg_inherits h JOIN pg_class p ON p.oid = h.inhparent WHERE h.inhrelid = c.oid LIMIT 1) AS parent
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = $1 AND c.relkind IN ('r', 'p') ORDER BY 1`;

/** 앱 계정의 DB 사실 — 설치 전에 소유 계정 연결로 읽는다 */
export interface RoleFacts {
  exists: boolean;
  superuser: boolean;
  /** 설치를 실행하는 소유 계정(current_user) 자신 */
  isOwner: boolean;
  /** 소유 계정의 권한을 물려받는 구성원(소유 계정 권한을 그대로 가짐) */
  memberOfOwner: boolean;
}

/** 앱 계정 확인 — 존재하지 않음 · superuser · 소유 계정 · 소유 계정 구성원이면 거부 */
export function checkAppRole(appRole: string, f: RoleFacts): void {
  if (!f.exists) throw new InstallError(`권한 받을 앱 계정 '${appRole}'이 DB에 없습니다 — DATABASE_URL의 사용자를 확인하세요`);
  if (f.superuser) throw new InstallError(`권한 받을 앱 계정 '${appRole}'이 superuser입니다 — 런타임은 권한이 제한된 앱 계정(neodb_app)이어야 합니다`);
  if (f.isOwner || f.memberOfOwner) throw new InstallError(`권한 받을 앱 계정 '${appRole}'이 소유 계정(또는 그 구성원)입니다 — 런타임은 DDL이 없는 앱 계정(neodb_app)이어야 합니다`);
}

const ROLE_FACTS_SQL = `SELECT
  EXISTS (SELECT 1 FROM pg_roles WHERE rolname = $1) AS exists,
  COALESCE((SELECT rolsuper FROM pg_roles WHERE rolname = $1), false) AS superuser,
  $1 = current_user AS "isOwner",
  COALESCE((SELECT pg_has_role(r.oid, current_user, 'USAGE') FROM pg_roles r WHERE r.rolname = $1), false) AS "memberOfOwner"`;

/** 설치 전 확인 — pg-boss 시작(DDL) · GRANT보다 먼저, 읽기 전용 질의 하나 */
export async function preflightAppRole(ownerUrl: string, appRole: string): Promise<void> {
  assertAppRoleName(appRole);
  const c = new pg.Client({ connectionString: ownerUrl, application_name: 'neodb-worker-install' });
  await c.connect();
  try {
    const { rows } = await c.query<RoleFacts>(ROLE_FACTS_SQL, [appRole]);
    checkAppRole(appRole, rows[0]!);
  } finally {
    await c.end();
  }
}

export interface InstallResult {
  /** 등록표의 큐 전체 */
  queues: string[];
  /** 이번에 새로 만든 큐 */
  created: string[];
  /** 예약(cron)을 등록한 작업 */
  scheduled: string[];
}

/** pg-boss 예약 API 중 설치가 쓰는 것 — 시험은 가짜로 */
export interface ScheduleBoss {
  schedule(name: string, cron: string, data: object, options: { tz: string; singletonKey?: string }): Promise<void>;
  /** pg-boss 12: key를 빼면 빈 키('') 예약만 지운다(F-368) */
  unschedule(name: string, key?: string): Promise<void>;
  getSchedules(): Promise<Array<{ name: string; key?: string; cron?: string }>>;
}

/** 예약 행 표시 — 빈 키는 이름만, 키가 있으면 이름#키 */
const scheduleLabel = (name: string, key: string) => (key ? `${name}#${key}` : name);

/**
 * 예약 맞추기(T-P2-203) — 정의에 cron이 있으면 schedule(이름, cron, {}, UTC): pg-boss는 (이름, 키) 하나에 한 행(upsert)이라 다시 실행해도 예약 하나.
 * 등록표에 있지만 cron이 없는 작업의 옛 예약은 지운다(등록표가 정본). 등록표 밖 예약은 건드리지 않는다.
 * 설치(소유 계정)만 부른다 — 런타임(앱 계정)은 pgboss.schedule 표에 SELECT · UPDATE(실행 시각)만 있다(F-299 근거 표).
 */
export async function syncSchedules(boss: ScheduleBoss, registry: JobRegistry): Promise<{ scheduled: string[]; removed: string[] }> {
  const scheduled: string[] = [];
  for (const d of registry.list()) {
    if (!d.cron) continue;
    // 예약이 넣는 작업({})도 다른 경로로 보낸 작업과 같은 singletonKey(F-570 — exclusive 큐에서 겹치지 않게)
    const key = d.dedupeKey?.({} as never);
    await boss.schedule(d.name, d.cron, {}, { tz: 'UTC', ...(key ? { singletonKey: key } : {}) });
    scheduled.push(d.name);
  }
  // F-368: 등록표 작업의 예약은 (이름, 빈 키) 하나뿐이다 — cron 없는 작업의 예약은 키와 상관없이, cron 작업은 키 있는 옛 예약을 지운다.
  // unschedule(name)은 빈 키만 지우므로 행마다 키를 넘기고, 다시 읽어 실제로 사라진 행만 removed로 알린다.
  const cronNames = new Set(registry.list().filter((d) => d.cron).map((d) => d.name));
  const plain = new Set(registry.list().filter((d) => !d.cron).map((d) => d.name));
  const stale = (await boss.getSchedules())
    .map((s) => ({ name: s.name, key: s.key ?? '' }))
    .filter((s) => plain.has(s.name) || (cronNames.has(s.name) && s.key !== ''));
  for (const s of stale) await boss.unschedule(s.name, s.key);
  const left = new Set((await boss.getSchedules()).map((s) => scheduleLabel(s.name, s.key ?? '')));
  const removed = [...new Set(stale.map((s) => scheduleLabel(s.name, s.key)))].filter((l) => !left.has(l)).sort();
  return { scheduled, removed };
}

export async function installWorkerSchema(opts: { ownerUrl: string; appRole: string; registry: JobRegistry; log: Logger }): Promise<InstallResult> {
  const { registry, log } = opts;
  grantStatements(opts.appRole); // 이름 검사를 DB에 붙기 전에
  await preflightAppRole(opts.ownerUrl, opts.appRole);
  const boss = new PgBoss(installBossOptions(opts.ownerUrl));
  boss.on('error', (e) => log.error('pg-boss 오류(설치)', { err: errText(e) }));
  await boss.start();
  const created: string[] = [];
  let scheduled: string[] = [];
  try {
    for (const def of registry.list()) {
      const want = queueOptions(def);
      const have = await boss.getQueue(def.name);
      if (!have) {
        await boss.createQueue(def.name, { ...want, partition: false });
        created.push(def.name);
      } else if (have.policy !== want.policy) {
        throw new Error(`큐 '${def.name}'의 정책이 ${have.policy}인데 정의는 ${want.policy}입니다 — pg-boss는 정책을 바꿀 수 없습니다(새 이름으로 정의하세요)`);
      } else {
        // 정의에서 뺀 상한은 null로 보내 DB의 옛 값을 지운다(pg-boss updateQueue는 키가 없으면 그대로 둔다)
        const { policy: _policy, ...settings } = want;
        await boss.updateQueue(def.name, { ...settings, retryDelayMax: want.retryDelayMax ?? null });
      }
    }
    scheduled = (await syncSchedules(boss as unknown as ScheduleBoss, registry)).scheduled;
    const db = boss.getDb();
    const tables = (await db.executeSql(TABLES_SQL, [PGBOSS_SCHEMA])).rows as BossTable[];
    for (const sql of grantStatements(opts.appRole, PGBOSS_SCHEMA, tables)) await db.executeSql(sql);
  } finally {
    await boss.stop({ graceful: false });
  }
  const queues = registry.list().map((d) => d.name);
  log.info('worker 스키마 설치 완료', { schema: PGBOSS_SCHEMA, appRole: opts.appRole, queues, created, scheduled });
  return { queues, created, scheduled };
}
