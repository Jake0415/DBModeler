// 설치 명령(npm run worker:install) — 소유 계정(DATABASE_OWNER_URL)으로 실행. 다시 실행해도 안전하다.
// ① pg-boss 스키마 설치 · 판 올림 ② 등록표의 큐 만들기 · 설정 맞추기(partition 없음 — 표를 만들지 않는 DML)
// ③ 앱 계정에 스키마 USAGE · 표 SELECT/INSERT/UPDATE/DELETE · 시퀀스 · 함수 실행 권한(CREATE · TRUNCATE 없음)
import { PgBoss } from 'pg-boss';
import { installBossOptions, PGBOSS_SCHEMA } from './boss.js';
import { queueOptions, type JobRegistry } from './jobs/registry.js';
import { errText, type Logger } from './log.js';

const SAFE_IDENT = /^[a-z_][a-z0-9_]{0,62}$/;

/** 앱 계정 권한 — 지금 있는 개체에 다시 준다(설치 · 판 올림 뒤마다). 기본 권한(ALTER DEFAULT PRIVILEGES)은 쓰지 않는다 */
export function grantStatements(appRole: string, schema = PGBOSS_SCHEMA): string[] {
  if (!SAFE_IDENT.test(appRole) || !SAFE_IDENT.test(schema)) throw new Error(`안전하지 않은 식별자: ${appRole} · ${schema}`);
  return [
    `REVOKE ALL ON SCHEMA ${schema} FROM PUBLIC`,
    `REVOKE CREATE ON SCHEMA ${schema} FROM ${appRole}`,
    `GRANT USAGE ON SCHEMA ${schema} TO ${appRole}`,
    `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA ${schema} TO ${appRole}`,
    `GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA ${schema} TO ${appRole}`,
    `GRANT EXECUTE ON ALL ROUTINES IN SCHEMA ${schema} TO ${appRole}`,
  ];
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
        const { policy: _policy, ...settings } = want;
        await boss.updateQueue(def.name, settings);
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
