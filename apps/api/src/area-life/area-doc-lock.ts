/**
 * 작업본 일(D-186) 키별 직렬화 잠금 — (수정 2 TP6303-RR1-03) 요청 풀과 따로 둔 작은 연결 풀에서 권고 잠금(트랜잭션 잠금)을 쥔다.
 * 잠금을 쥔 동안 하는 일(최종 상태 확인 · tx2 · 보상)은 요청 풀에서 연결을 구한다 — 잠금이 요청 풀 연결을 잡고 있으면
 * 서로 다른 키 일이 풀 크기(기본 10)만큼 겹칠 때 모두 두 번째 연결을 기다리는 교착이 난다. 잠금 풀이 차면 다음 일은 잠금 연결만 기다린다
 * (이때 아무 연결도 쥐지 않으므로 교착이 없다). 행은 잠그지 않는다(collab 묶음 · 다른 요청과 겹치지 않음). 연결이 끊기면 잠금도 풀린다.
 */
import { Logger, type OnApplicationShutdown } from '@nestjs/common';
import { appDbUrl, dbPoolOptions } from '@neodb/db';
import { Pool, type PoolClient } from 'pg';
import { docPending } from './area-life-plan.js';

/** 잠금 풀 크기 — 동시에 잠금을 쥘 작업본 일 수(나머지는 잠금 연결을 기다린다) */
export const AREA_DOC_LOCK_POOL_MAX = 4;
const log = new Logger('AreaDocKeyLocks');

export class AreaDocKeyLocks implements OnApplicationShutdown {
  private readonly pool: Pool;

  /** 주소는 만드는 순간의 앱 계정 DATABASE_URL(요청 풀과 같은 규칙) */
  constructor(url: string = appDbUrl(), max = AREA_DOC_LOCK_POOL_MAX) {
    this.pool = new Pool({
      connectionString: url, max, application_name: 'neodb-api-area-doc-lock', ...dbPoolOptions(),
      connectionTimeoutMillis: 2_000, lock_timeout: 3_000,
    });
    this.pool.on('error', (e) => log.warn(`쉬는 잠금 연결이 끊겼습니다: ${e.message}`));
  }

  /** key 잠금을 쥔 채 fn. wait false면 잡혀 있을 때 null(기다리지 않음) */
  async run<T>(key: string, wait: boolean, fn: () => Promise<T>): Promise<{ v: T } | null> {
    const c: PoolClient = await this.pool.connect().catch((e: Error) => {
      log.warn(`작업본 잠금 연결 획득 실패: ${e.message}`);
      throw docPending();
    });
    let broken: Error | undefined;
    let acquired = false;
    try {
      try {
        await c.query('begin');
      } catch (e) {
        broken = e as Error; // begin이 안 되는 연결은 버린다
        throw docPending();
      }
      try {
        const id = `area_doc:${key}`;
        if (wait) await c.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [id]);
        else if (!(await c.query<{ ok: boolean }>('select pg_try_advisory_xact_lock(hashtextextended($1, 0)) as ok', [id])).rows[0]?.ok) {
          await c.query('rollback');
          return null;
        }
        acquired = true;
        const v = await fn();
        await c.query('commit');
        return { v };
      } catch (e) {
        await c.query('rollback').catch((re: Error) => { broken = re; });
        if (!acquired) throw docPending();
        throw e;
      }
    } finally {
      c.release(broken);
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end().catch(() => undefined);
  }
}
