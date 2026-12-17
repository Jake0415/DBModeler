// pg-boss 12 연결 설정 — 설치(소유 계정)와 런타임(앱 계정)을 한 곳에서 정한다.
// pg-boss는 자체 스키마(pgboss)에 표 · 함수를 만든다(설계 §4.2 `jobs`). 마이그레이션(packages/db)은 만들지 않는다.
import type { ConstructorOptions } from 'pg-boss';
import { WORKER_POOLS } from './config.js';

export const PGBOSS_SCHEMA = 'pgboss';

/** 런타임 — 앱 계정(neodb_app). 자동 스키마 변경(migrate · createSchema)과 DDL이 필요한 색인 재구성(reindex)을 끈다 */
export function runtimeBossOptions(databaseUrl: string): ConstructorOptions {
  return {
    connectionString: databaseUrl,
    schema: PGBOSS_SCHEMA,
    application_name: 'neodb-worker',
    instanceName: 'neodb-worker',
    // F-1019 — 연결 예산(config.ts workerDbConnections)에 든 pg-boss 풀 크기를 명시(기본값 10이 바뀌어도 예산과 어긋나지 않게)
    max: WORKER_POOLS.boss,
    migrate: false,
    createSchema: false,
    // REINDEX INDEX CONCURRENTLY는 표 소유 계정만 할 수 있다 — 앱 계정에서는 끈다(색인 정리는 P6 운영 작업)
    reindex: false,
  };
}

/** 설치 — 소유 계정(neodb_owner). 스키마 설치 · 판 올림(migrate)만 하고 유지 작업 · 예약 · 인스턴스 등록은 하지 않는다 */
export function installBossOptions(ownerUrl: string): ConstructorOptions {
  return {
    connectionString: ownerUrl,
    schema: PGBOSS_SCHEMA,
    application_name: 'neodb-worker-install',
    migrate: true,
    createSchema: true,
    supervise: false,
    schedule: false,
    registerInstance: false,
    reindex: false,
  };
}
