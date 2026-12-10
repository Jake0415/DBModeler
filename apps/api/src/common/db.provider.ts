import { Global, Inject, Logger, Module, type OnApplicationShutdown } from '@nestjs/common';
import { appDbUrl, createDb, type Db } from '@neodb/db';
import { Client, type Pool } from 'pg';
import { EVENTS_APP_NAME, EVENTS_CONNECT } from '../notify/signal.js';
import { SESS_REV_APP_NAME, SESS_REV_CONNECT, type SessRevConn, type SessRevConnect } from './sess-rev.listener.js';

export const DB = Symbol('DB');
export const POOL = Symbol('POOL');
const CONN = Symbol('CONN');
export const InjectDb = () => Inject(DB);

const log = new Logger('Db');

/** 요청용 연결 풀 — 앱 인스턴스마다 하나. 주소는 createDb()가 만드는 순간의 DATABASE_URL에서 읽는다 */
function openPool() {
  const conn = createDb();
  // 쉬는 연결이 끊기면(DB 재시작 · 네트워크) 풀이 'error'를 낸다 — 듣는 곳이 없으면 프로세스가 죽는다. 풀은 다음 요청 때 새로 붙는다
  conn.pool.on('error', (e) => log.warn(`쉬는 DB 연결이 끊겼습니다: ${e.message}`));
  return conn;
}

/**
 * 회수 알림 수신 전용 연결(pg Client 하나)을 만드는 함수 — 요청 풀과 따로 둔다(LISTEN은 연결을 계속 붙잡는다).
 * 끊김('error' · 'end')은 onClose로 한 번 알린다 — 다시 붙기는 SessRevListener가 한다.
 * 주소 규칙은 요청 풀과 같다 — 앱 계정의 DATABASE_URL만(appDbUrl), 없으면 같은 이유로 멈춘다(리뷰 TP117-01).
 */
export function pgSessRevConnect(url: string = appDbUrl(), appName: string = SESS_REV_APP_NAME): SessRevConnect {
  return async (): Promise<SessRevConn> => {
    const client = new Client({ connectionString: url, application_name: appName, connectionTimeoutMillis: 5_000, keepAlive: true });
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

/**
 * 연결은 앱이 실제로 뜰 때(제공자를 만들 때) 만든다 — 모듈을 불러오기만 해서는 만들지 않는다.
 * 문서 내보내기(openapi/document.ts, preview 모드)는 제공자를 만들지 않으므로 DB에 붙지 않는다(T-P1-17b).
 * DATABASE_URL이 없으면 createDb()가 기본값 없이 멈춘다(리뷰 TP117-01) — 앱 시작이 같은 이유로 실패한다.
 * 요청 풀(CONN)과 회수 알림 수신 연결을 만드는 함수(SESS_REV_CONNECT)는 앱 인스턴스마다 하나다(T-P1-04) — 둘 다 같은 주소 규칙.
 */
@Global()
@Module({
  providers: [
    { provide: CONN, useFactory: openPool },
    { provide: DB, useFactory: (c: ReturnType<typeof createDb>) => c.db, inject: [CONN] },
    { provide: POOL, useFactory: (c: ReturnType<typeof createDb>) => c.pool, inject: [CONN] },
    { provide: SESS_REV_CONNECT, useFactory: () => pgSessRevConnect() },
    // SSE 신호 수신 연결(T-P3-702) — 회수 수신과 같은 방식의 전용 연결 하나 더
    { provide: EVENTS_CONNECT, useFactory: () => pgSessRevConnect(appDbUrl(), EVENTS_APP_NAME) },
  ],
  exports: [DB, POOL, SESS_REV_CONNECT, EVENTS_CONNECT],
})
export class DbModule implements OnApplicationShutdown {
  constructor(@Inject(POOL) private readonly pool: Pool) {}
  async onApplicationShutdown() { await this.pool.end(); }
}

export type { Db };
