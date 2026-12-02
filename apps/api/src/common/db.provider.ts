import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { createDb, type Db } from '@neodb/db';
import type { Pool } from 'pg';

export const DB = Symbol('DB');
export const POOL = Symbol('POOL');
const CONN = Symbol('CONN');
export const InjectDb = () => Inject(DB);

/**
 * 연결은 앱이 실제로 뜰 때(제공자를 만들 때) 만든다 — 모듈을 불러오기만 해서는 만들지 않는다.
 * 문서 내보내기(openapi/document.ts, preview 모드)는 제공자를 만들지 않으므로 DB에 붙지 않는다(T-P1-17b).
 * DATABASE_URL이 없으면 createDb()가 기본값 없이 멈춘다(리뷰 TP117-01) — 앱 시작이 같은 이유로 실패한다.
 */
@Global()
@Module({
  providers: [
    { provide: CONN, useFactory: () => createDb() },
    { provide: DB, useFactory: (c: ReturnType<typeof createDb>) => c.db, inject: [CONN] },
    { provide: POOL, useFactory: (c: ReturnType<typeof createDb>) => c.pool, inject: [CONN] },
  ],
  exports: [DB, POOL],
})
export class DbModule implements OnApplicationShutdown {
  constructor(@Inject(POOL) private readonly pool: Pool) {}
  async onApplicationShutdown() { await this.pool.end(); }
}

export type { Db };
