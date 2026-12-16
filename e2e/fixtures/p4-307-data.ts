// ③ SSO · 메일 · 기한 만료 E2E(T-P4-307) 공용 도우미 — e2e/behaviors/p4-307-*.spec.ts가 쓴다. 기존 도우미 동작은 바꾸지 않는다.
// - 자료는 API로만 만든다(DB 직접 insert 없음). 시각 앞당기기 · 계정 인증 칸만 그 행 한 줄 UPDATE(login.spec 029 · p4-304 선례) — shiftRow.
// - worker 정기 작업 실행(runWorkerJob): 시험이 띄운 worker(e2e/fixtures/import-worker.ts)가 받는 pg-boss 큐에 그 작업 한 건을 보낸다
//   — 예약(cron)이 정해진 시각에 하는 일과 같다(pg-boss send, 운영 경로에 시험용 엔드포인트를 만들지 않는다 — apps/worker/src/jobs/expiry.ts 머리말).
import { randomUUID } from 'node:crypto';
import { expect, request, type APIRequestContext } from '@playwright/test';
import pg from 'pg';
import { mockIdpSsoEnv } from './mock-idp';
import { testPassword } from './dict-data';
import { databaseUrl } from './scenario-db';

/**
 * 시험 바깥 서비스 주소(개발 compose infra/dev/compose.sso-mail.yml 기본값) — worker(호스트에서 돈다)가 보내는 SMTP.
 * 호스트는 127.0.0.1(T-P5-G6F3): Mailpit은 127.0.0.1에만 게시하는데, nodemailer가 'localhost'를 DNS(resolve4 · resolve6)로 풀면 가끔 ['::1']만
 * 나와(이 PC 30번 중 4번) 첫 발송이 ECONNREFUSED ::1로 실패하고 재시도가 시험 기다림을 넘겼다. 다른 주소가 필요하면 MAILPIT_SMTP_HOST.
 */
export const MAILPIT_SMTP = { host: process.env.MAILPIT_SMTP_HOST || '127.0.0.1', port: Number(process.env.MAILPIT_SMTP_PORT || 11025) } as const;
export const MAIL_FROM = 'neodb@test.localhost';
/** 시드 시험 계정 메일 주소(packages/db/src/test-accounts.ts TEST_MAIL_DOMAIN) */
export const seedMail = (id: string): string => `${id}@test.localhost`;

/** 이 실행의 시나리오 DB(DATABASE_URL — 이 worktree)에서 그 행 한 줄만 바꾼다. 바뀐 행 수가 1이 아니면 던진다(다른 행을 건드리지 않게) */
export async function shiftRow(text: string, values: unknown[]): Promise<void> {
  const c = new pg.Client({ connectionString: databaseUrl() });
  await c.connect();
  try {
    const r = await c.query(text, values);
    if (r.rowCount !== 1) throw new Error(`한 행만 바꿔야 합니다(${r.rowCount}행): ${text}`);
  } finally {
    await c.end();
  }
}

/** 로그인한 API 컨텍스트(origin 헤더 — 쓰기 요청의 Origin 검사) */
export async function apiLoginAs(baseURL: string, id: string, password = testPassword()): Promise<APIRequestContext> {
  const ctx = await request.newContext({ baseURL, extraHTTPHeaders: { origin: baseURL } });
  const r = await ctx.post('/api/v1/auth/login', { data: { id, password } });
  if (r.status() !== 200) {
    const t = await r.text();
    await ctx.dispose();
    throw new Error(`${id} 로그인 실패 ${r.status()} ${t}`);
  }
  return ctx;
}

/** 인증 방식을 바꾼다(Admin API — If-Match = 지금 rev). SSO 칸 = 모의 IdP SAML(화면이 넣지 않는 칸은 API 환경 변수 — p4-304-login-sso.spec.ts setMode와 같다) */
export async function setAuthMode(admin: APIRequestContext, mode: 'local' | 'both' | 'sso'): Promise<void> {
  const g = await admin.get('/api/v1/auth/policy');
  expect(g.status(), `인증 방식 읽기 ${await g.text()}`).toBe(200);
  const cur = (await g.json()) as { rev: number };
  const env = mockIdpSsoEnv('saml');
  const sso = mode === 'local' ? null : { protocol: 'saml', entryUrl: env.entryUrl, issuer: env.NEODB_SSO_ISSUER, spEntityId: env.NEODB_SSO_SP_ENTITY_ID, idClaim: env.NEODB_SSO_ID_CLAIM };
  const r = await admin.put('/api/v1/auth/policy', { headers: { 'if-match': String(cur.rev) }, data: { mode, sso, breakGlassNets: [] } });
  expect(r.status(), `인증 방식 ${mode} 저장 ${await r.text()}`).toBe(200);
}

/** 기관 메일(SMTP)을 로컬 수신기(Mailpit)로 켠다 — 설정 API(DB insert 없음) */
export async function mailToMailpit(admin: APIRequestContext): Promise<void> {
  const g = await admin.get('/api/v1/org/mail');
  expect(g.status(), `메일 설정 읽기 ${await g.text()}`).toBe(200);
  const cur = (await g.json()) as { rev: number };
  const r = await admin.put('/api/v1/org/mail', {
    headers: { 'if-match': String(cur.rev) },
    data: { host: MAILPIT_SMTP.host, port: MAILPIT_SMTP.port, security: 'none', from: MAIL_FROM, user: null, passwordRef: null },
  });
  expect(r.status(), `메일 설정 저장 ${await r.text()}`).toBe(200);
}

export interface AdminRequestRef { id: string; no: string }
export interface MadeUser { id: string; adminRequest: AdminRequestRef | null }
/**
 * 시험 전용 계정을 등록 API로 만든다(공용 시험 계정 상태를 바꾸지 않게). 높은 역할이면 확인 요청이 생긴다 — confirmBy가 있으면 그 계정이 확인 API로 적용.
 * setPassword면 임시 비밀번호로 로그인해 시험 비밀번호로 바꾼다(pwTemp가 남으면 /auth/me가 변경 요구로 로그인 화면에 되돌린다 — TP4304-R01).
 */
export async function makeUser(
  baseURL: string, admin: APIRequestContext,
  u: { id: string; name: string; roles: string[]; systems?: string[]; mail?: string },
  o: { confirmBy?: string; setPassword?: boolean } = {},
): Promise<MadeUser> {
  const r = await admin.post('/api/v1/users', {
    headers: { 'idempotency-key': randomUUID() },
    data: { id: u.id, name: u.name, company: '시험 기관', org: '정보화팀', phone: '02-555-0307', mail: u.mail ?? `${u.id}@example.com`, kind: 'in', roles: u.roles, systems: u.systems ?? ['ERP'] },
  });
  expect([200, 201], `사용자 등록 ${u.id} — ${await r.text()}`).toContain(r.status());
  const made = (await r.json()) as { tempPassword: string; adminRequest: AdminRequestRef | null };
  if (made.adminRequest && o.confirmBy) {
    const c = await apiLoginAs(baseURL, o.confirmBy);
    try {
      const l = (await (await c.get('/api/v1/admin-requests?status=all&limit=200')).json()) as { items: Array<{ id: string; rev: number }> };
      const x = l.items.find((y) => y.id === made.adminRequest!.id);
      expect(x, `확인 요청 ${made.adminRequest.no}`).toBeTruthy();
      const ok = await c.post(`/api/v1/admin-requests/${x!.id}/confirm`, { headers: { 'If-Match': String(x!.rev) } });
      expect(ok.status(), `높은 역할 확인 — ${await ok.text()}`).toBe(200);
    } finally {
      await c.dispose();
    }
  }
  if (o.setPassword) {
    const first = await request.newContext({ baseURL, extraHTTPHeaders: { origin: baseURL } });
    try {
      const l = await first.post('/api/v1/auth/login', { data: { id: u.id, password: made.tempPassword } });
      expect(l.status(), `임시 비밀번호 로그인 ${u.id} — ${await l.text()}`).toBe(200);
      const ch = await first.post('/api/v1/auth/password', { data: { current: made.tempPassword, next: testPassword() } });
      expect(ch.status(), `비밀번호 바꾸기 ${u.id} — ${await ch.text()}`).toBe(200);
    } finally {
      await first.dispose();
    }
  }
  return { id: u.id, adminRequest: made.adminRequest };
}

export interface AuditItem { act: string; target?: string; why?: string; result?: string; actor?: unknown; [k: string]: unknown }
/** 감사 기록(최근 것 먼저) — q로 좁힌다 */
export async function auditItems(c: APIRequestContext, q = '', limit = 100): Promise<AuditItem[]> {
  const r = await c.get(`/api/v1/audit/events?limit=${limit}${q ? `&q=${encodeURIComponent(q)}` : ''}`);
  expect(r.status(), `감사 기록 ${await r.text()}`).toBe(200);
  return ((await r.json()) as { items: AuditItem[] }).items;
}

/** 조건이 참이 될 때까지 다시 본다(기본 20초). 끝까지 거짓이면 what을 넣어 던진다 */
export async function eventually<T>(read: () => Promise<T>, ok: (v: T) => boolean, what: string, ms = 20_000, every = 500): Promise<T> {
  const until = Date.now() + ms;
  let last: T = await read();
  while (!ok(last)) {
    if (Date.now() > until) throw new Error(`${ms / 1000}초 안에 ${what} — 마지막 값 ${JSON.stringify(last).slice(0, 500)}`);
    await new Promise((r) => setTimeout(r, every));
    last = await read();
  }
  return last;
}

/**
 * worker 정기 작업 한 건 실행 — 시험이 띄운 worker가 받는 pg-boss 큐로 보낸다(예약이 하는 일과 같다). 앱 계정(DATABASE_URL — 이 worktree DB).
 * 유지 작업 · 예약 · 인스턴스 등록은 하지 않는다(보내기만 — apps/worker/src/boss.ts runtimeBossOptions와 같은 스키마 · 자동 스키마 변경 끔).
 */
export async function runWorkerJob(name: string): Promise<string> {
  const { PgBoss } = await import('pg-boss');
  const boss = new PgBoss({
    connectionString: databaseUrl(), schema: 'pgboss', application_name: 'neodb-e2e-307', migrate: false, createSchema: false,
    supervise: false, schedule: false, registerInstance: false, reindex: false,
  } as ConstructorParameters<typeof PgBoss>[0]);
  boss.on('error', () => undefined);
  await boss.start();
  try {
    const id = await boss.send(name, {});
    if (!id) throw new Error(`worker 작업 ${name}을 보내지 못했습니다`);
    return id;
  } finally {
    await boss.stop({ graceful: false, close: true }).catch(() => undefined);
  }
}

/** Node 쪽 SSE 연결(/api/v1/events — 세션 쿠키) — 받은 이벤트 · 끝남을 모은다 */
export class SseProbe {
  readonly events: Array<{ event: string; data: unknown }> = [];
  ended = false;
  status = 0;
  private ctrl = new AbortController();
  private constructor() {}
  static async open(url: string, sid: string): Promise<SseProbe> {
    const p = new SseProbe();
    const r = await fetch(url, { headers: { cookie: `neodb_sid=${sid}`, accept: 'text/event-stream' }, signal: p.ctrl.signal });
    p.status = r.status;
    if (r.status !== 200 || !r.body) {
      p.ended = true;
      return p;
    }
    void (async () => {
      const dec = new TextDecoder();
      let buf = '';
      try {
        for await (const chunk of r.body as unknown as AsyncIterable<Uint8Array>) {
          buf += dec.decode(chunk, { stream: true });
          let i: number;
          while ((i = buf.indexOf('\n\n')) >= 0) {
            const block = buf.slice(0, i);
            buf = buf.slice(i + 2);
            const ev = /^event: (.*)$/m.exec(block)?.[1];
            const data = /^data: (.*)$/m.exec(block)?.[1];
            if (ev) p.events.push({ event: ev, data: data ? JSON.parse(data) : null });
          }
        }
      } catch {
        // 끊김(abort · 서버 닫음)
      }
      p.ended = true;
    })();
    return p;
  }
  of(name: string): unknown[] {
    return this.events.filter((e) => e.event === name).map((e) => e.data);
  }
  close(): void {
    this.ctrl.abort();
  }
}
