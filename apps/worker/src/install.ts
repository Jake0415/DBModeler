// 설치 명령(npm run worker:install) — 소유 계정(DATABASE_OWNER_URL)으로 실행. 다시 실행해도 안전하다.
// ① pg-boss 스키마 설치 · 판 올림 ② 등록표의 큐 만들기 · 설정 맞추기(partition 없음 — 표를 만들지 않는 DML)
// ③ 앱 계정에 스키마 USAGE · 표 SELECT/INSERT/UPDATE/DELETE · 시퀀스 · 함수 실행 권한(CREATE · TRUNCATE 없음)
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

/** 앱 계정 권한 — 지금 있는 개체에 다시 준다(설치 · 판 올림 뒤마다). 기본 권한(ALTER DEFAULT PRIVILEGES)은 쓰지 않는다 */
export function grantStatements(appRole: string, schema = PGBOSS_SCHEMA): string[] {
  assertAppRoleName(appRole);
  if (!SAFE_IDENT.test(schema)) throw new InstallError(`안전하지 않은 식별자: '${schema}'`);
  const s = quoteIdent(schema);
  const r = quoteIdent(appRole);
  return [
    `REVOKE ALL ON SCHEMA ${s} FROM PUBLIC`,
    `REVOKE CREATE ON SCHEMA ${s} FROM ${r}`,
    `GRANT USAGE ON SCHEMA ${s} TO ${r}`,
    `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA ${s} TO ${r}`,
    `GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA ${s} TO ${r}`,
    `GRANT EXECUTE ON ALL ROUTINES IN SCHEMA ${s} TO ${r}`,
  ];
}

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
}

export async function installWorkerSchema(opts: { ownerUrl: string; appRole: string; registry: JobRegistry; log: Logger }): Promise<InstallResult> {
  const { registry, log } = opts;
  const grants = grantStatements(opts.appRole);
  await preflightAppRole(opts.ownerUrl, opts.appRole);
  const boss = new PgBoss(installBossOptions(opts.ownerUrl));
  boss.on('error', (e) => log.error('pg-boss 오류(설치)', { err: errText(e) }));
  await boss.start();
  const created: string[] = [];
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
    const db = boss.getDb();
    for (const sql of grants) await db.executeSql(sql);
  } finally {
    await boss.stop({ graceful: false });
  }
  const queues = registry.list().map((d) => d.name);
  log.info('worker 스키마 설치 완료', { schema: PGBOSS_SCHEMA, appRole: opts.appRole, queues, created });
  return { queues, created };
}
