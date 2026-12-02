import { Global, Inject, Logger, Module, type OnApplicationShutdown } from '@nestjs/common';
import { appDbUrl, createDb, type Db } from '@neodb/db';
import { Client, type Pool } from 'pg';
import { SESS_REV_APP_NAME, SESS_REV_CONNECT, type SessRevConn, type SessRevConnect } from './sess-rev.listener.js';

export const DB = Symbol('DB');
export const POOL = Symbol('POOL');
const CONN = Symbol('DB_CONN');
export const InjectDb = () => Inject(DB);

const log = new Logger('Db');
/**
 * 앱이 붙을 주소 — 앱 계정(neodb_app)의 DATABASE_URL만이다. 없으면 이유를 보이며 멈춘다(개발 DB 슈퍼유저 기본값으로 넘어가지 않는다 — T-P1-17 TP117-01).
 * 제공자를 만들 때(앱이 실제로 뜰 때) 읽는다 — 모듈을 불러오는 것만으로는 읽지 않아, DB에 붙지 않는 문서 내보내기(preview)는 주소 없이 돈다.
 */
const databaseUrl = () => appDbUrl();

/** 요청용 연결 풀 — 앱 인스턴스마다 하나(만드는 순간의 DATABASE_URL) */
function openPool() {
  const conn = createDb(databaseUrl());
  // 쉬는 연결이 끊기면(DB 재시작 · 네트워크) 풀이 'error'를 낸다 — 듣는 곳이 없으면 프로세스가 죽는다. 풀은 다음 요청 때 새로 붙는다
  conn.pool.on('error', (e) => log.warn(`쉬는 DB 연결이 끊겼습니다: ${e.message}`));
  return conn;
}

/**
 * 회수 알림 수신 전용 연결(pg Client 하나)을 만드는 함수 — 요청 풀과 따로 둔다(LISTEN은 연결을 계속 붙잡는다).
 * 끊김('error' · 'end')은 onClose로 한 번 알린다 — 다시 붙기는 SessRevListener가 한다.
 */
export function pgSessRevConnect(url: string = databaseUrl()): SessRevConnect {
  return async (): Promise<SessRevConn> => {
    const client = new Client({ connectionString: url, application_name: SESS_REV_APP_NAME, connectionTimeoutMillis: 5_000, keepAlive: true });
    let gone: { err?: Error } | null = null;
    const closeCbs: Array<(err?: Error) => void> = [];
    const lost = (err?: Error) => {
      if (gone) return;
      gone = { err };
      for (const cb of closeCbs) cb(err);
    };
    client.on('error', (e) => lost(e)); // 서버가 끊음 · 네트워크 오류 — 듣지 않으면 프로세스가 죽는다
    client.on('end', () => lost());
    try { await client.connect(); }
    catch (e) {
      gone = {};
      void client.end().catch(() => {});
      throw e;
    }
    return {
      query: async <R = unknown>(text: string, params?: unknown[]) => ({ rows: (await client.query(text, params)).rows as R[] }),
      onNotification: (cb) => { client.on('notification', (m) => cb(m.channel, m.payload)); },
      onClose: (cb) => {
        if (gone) { const { err } = gone; queueMicrotask(() => cb(err)); }
        else closeCbs.push(cb);
      },
      close: async () => {
        gone ??= {};
        // 죽은 소켓에서는 end()가 돌아오지 않을 수 있다 — 2초만 기다린다
        await Promise.race([client.end().catch(() => {}), new Promise<void>((r) => { setTimeout(r, 2_000).unref(); })]);
      },
    };
  };
}

type Conn = ReturnType<typeof openPool>;

@Global()
@Module({
  providers: [
    { provide: CONN, useFactory: openPool },
    { provide: DB, useFactory: (c: Conn) => c.db, inject: [CONN] },
    { provide: POOL, useFactory: (c: Conn) => c.pool, inject: [CONN] },
    { provide: SESS_REV_CONNECT, useFactory: () => pgSessRevConnect() },
  ],
  exports: [DB, POOL, SESS_REV_CONNECT],
})
export class DbModule implements OnApplicationShutdown {
  constructor(@Inject(POOL) private readonly pool: Pool) {}
  async onApplicationShutdown() { await this.pool.end(); }
}

export type { Db };
