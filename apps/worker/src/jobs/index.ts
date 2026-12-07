// 제품 작업 등록표 — 작업은 여기에만 더한다(T-P2-201 outbox 전달 · T-P2-502 투영 …). 이름 · 재시도 · 시간 제한 규칙은 ./registry.ts.
// 큐를 더하거나 재시도 · 시간 제한을 바꾸면 `npm run worker:install`(소유 계정)을 다시 실행해야 런타임이 시작된다.
import pg from 'pg';
import { createOutboxDispatchJob } from './outbox.js';
import { createRegistry, type JobDefinition } from './registry.js';

/** 작업이 쓰는 앱 계정 풀 — 처음 쓸 때 DATABASE_URL(neodb_app)로 만든다. 놀면 프로세스 종료를 막지 않는다 */
let pool: pg.Pool | undefined;
const appPool = (): pg.Pool => {
  if (!pool) {
    const url = process.env.DATABASE_URL?.trim();
    if (!url) throw new Error('DATABASE_URL이 없습니다 — 작업은 앱 계정(neodb_app) 주소로만 DB에 붙습니다');
    pool = new pg.Pool({ connectionString: url, max: 2, allowExitOnIdle: true, application_name: 'neodb-worker-jobs' });
  }
  return pool;
};

export const productionJobs: readonly JobDefinition<never>[] = [createOutboxDispatchJob(appPool) as JobDefinition<never>];

export const productionRegistry = () => createRegistry(productionJobs);
