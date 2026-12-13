import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { authPolicyToStore, normalizeHttpsUrl, parseAuthPolicy, resolveSsoIssuer, AUTH_MODES, MAIL_KINDS, MAIL_STATUSES, mailTestBizKey, OUTBOX_TOPICS, SMTP_SECURITY, SSO_FLOW_TTL_SEC, SSO_PROTOCOLS, USERS_EXPIRE_WHERE } from '@neodb/domain';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, type Db } from '../../src/index.js';
import { AUTH_MODES_DB, SSO_PROTOCOLS_DB } from '../../src/schema-auth.js';
import { MAIL_KINDS_DB, MAIL_STATUSES_DB } from '../../src/schema-notify.js';
import { SMTP_SECURITY_DB } from '../../src/schema-org.js';
import { OUTBOX_TOPICS_DB } from '../../src/schema-appr.js';
import type { Pool } from 'pg';

// T-P4-301 — 0037 인증 · SSO · 메일: 0036까지 쓰던 DB를 지우지 않고 올리고, 제약(비밀값은 참조만 · 연결 키 · 재생 막기) · 앱 계정 권한 · 되돌리기를 확인한다
const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
type Conn = { db: Db; pool: Pool };
interface Journal { entries: Array<{ idx: number; tag: string }> }
async function pgErr(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) {
    const x = e as { code?: string; constraint?: string };
    return [x.code ?? 'unknown', x.constraint].filter(Boolean).join(' ');
  }
  return 'ok';
}
function upTo(last: number): string {
  const dir = mkdtempSync(join(tmpdir(), `neodb-${last}-`));
  cpSync(migrations, dir, { recursive: true });
  const file = join(dir, 'meta', '_journal.json');
  const j = JSON.parse(readFileSync(file, 'utf8')) as Journal;
  for (const e of j.entries.filter((x) => x.idx > last)) rmSync(join(dir, `${e.tag}.sql`));
  j.entries = j.entries.filter((x) => x.idx <= last);
  writeFileSync(file, JSON.stringify(j));
  return dir;
}

describe('T-P4-301 인증 · SSO · 메일 스키마(0037)', () => {
  let pg: RolePg, owner: Conn, app: Conn, ro: Conn;
  const q = (s: string, v?: unknown[]) => pgErr(app.pool.query(s, v));
  beforeAll(async () => {
    pg = await startRolePg();
    owner = createDb(pg.uri('neodb_owner'), 2);
    const d36 = upTo(36);
    await migrate(owner.db, { migrationsFolder: d36 });
    rmSync(d36, { recursive: true, force: true });
    // 0036까지의 DB — 계정 · 전달 전 outbox 행이 있다
    await owner.pool.query(`insert into iam.users (id, name, mail, until) values ('tadm', '관리자', 'tadm@example.test', null), ('tout', '외주', 'tout@example.test', '2026-12-01')`);
    await owner.pool.query(`insert into outbox.events (biz_key, topic) values ('appr:D-1:1:notify', 'appr.notify')`);
    const d37 = upTo(37);
    await migrate(owner.db, { migrationsFolder: d37 });
    rmSync(d37, { recursive: true, force: true });
    app = createDb(pg.uri('neodb_app'), 2);
    ro = createDb(pg.uri('neodb_ro'), 1);
  });
  afterAll(async () => {
    await ro?.pool.end();
    await app?.pool.end();
    await owner?.pool.end();
    await pg?.container.stop();
  });

  it('값 목록이 domain과 같다', () => {
    expect([...AUTH_MODES_DB]).toEqual([...AUTH_MODES]);
    expect([...SSO_PROTOCOLS_DB]).toEqual([...SSO_PROTOCOLS]);
    expect([...MAIL_KINDS_DB]).toEqual([...MAIL_KINDS]);
    expect([...MAIL_STATUSES_DB]).toEqual([...MAIL_STATUSES]);
    expect([...SMTP_SECURITY_DB]).toEqual([...SMTP_SECURITY]);
    expect([...OUTBOX_TOPICS_DB]).toEqual([...OUTBOX_TOPICS]);
  });

  it('올리기 — 기존 계정 · outbox 행은 그대로, 새 칸 expired_at은 비어 있고 새 토픽을 받는다', async () => {
    const us = await owner.pool.query('select id, until::text, expired_at from iam.users order by id');
    expect(us.rows).toEqual([{ id: 'tadm', until: null, expired_at: null }, { id: 'tout', until: '2026-12-01', expired_at: null }]);
    expect((await owner.pool.query('select count(*)::int n from outbox.events')).rows[0].n).toBe(1);
    expect(await q("insert into outbox.events (biz_key, topic) values ('break-glass:1', 'auth.break_glass'), ('ar:AR-001', 'org.admin_request')")).toBe('ok');
    expect(await q("insert into outbox.events (biz_key, topic) values ('x', 'mail.send')")).toBe('23514 events_topic_ck');
  });

  it('[TP4301-09] 사용 기한 만료 작업 — 처음 1건 · 다시 0건 · 기한을 늘린 뒤 다시 지나면 1건 · sess_rev 오름(domain USERS_EXPIRE_WHERE 한 식, 날짜는 KST)', async () => {
    // worker iam.users_expire와 같은 식 — $1 = 오늘(KST), 처리 시각은 KST 00:05(UTC로는 전날 15:05 — UTC 날짜로 비교하면 같은 날 다시 처리하는 경계)
    const run = async (today: string, at: string): Promise<string[]> =>
      (await app.pool.query(`update iam.users set expired_at = $2::timestamptz, sess_rev = sess_rev + 1 where ${USERS_EXPIRE_WHERE} returning id`, [today, at])).rows.map((x: { id: string }) => x.id);
    const rev = async (): Promise<number> => Number((await owner.pool.query("select sess_rev from iam.users where id = 'tout'")).rows[0].sess_rev);
    const r0 = await rev();
    expect(await run('2026-12-01', '2026-12-01T00:05:00+09:00')).toEqual([]); // until = 쓸 수 있는 마지막 날 — 그날은 아직
    expect(await run('2026-12-02', '2026-12-02T00:05:00+09:00')).toEqual(['tout']); // 처음 1건(기한 없는 tadm은 대상 아님)
    expect(await rev()).toBe(r0 + 1);
    expect(await run('2026-12-02', '2026-12-02T01:00:00+09:00')).toEqual([]); // 같은 날 다시 0건
    expect(await run('2026-12-03', '2026-12-03T00:05:00+09:00')).toEqual([]); // 다음 날도 0건
    expect(await rev()).toBe(r0 + 1);
    await owner.pool.query("update iam.users set until = '2026-12-10' where id = 'tout'"); // 기한 연장
    expect(await run('2026-12-10', '2026-12-10T00:05:00+09:00')).toEqual([]);
    expect(await run('2026-12-11', '2026-12-11T00:05:00+09:00')).toEqual(['tout']); // 늘린 기한이 지나면 다시 1건
    expect(await rev()).toBe(r0 + 2);
    expect(await run('2026-12-11', '2026-12-11T09:00:00+09:00')).toEqual([]);
    expect(await rev()).toBe(r0 + 2);
  });

  it('[BH-login-019][BH-login-020] 인증 방식 — 한 행 · SSO 모드는 프로토콜 · https IdP 주소 필수 · 비밀값은 참조만 · 이메일 클레임 금지', async () => {
    const ins = 'insert into iam.auth_policy (mode, sso_protocol, sso_entry_url, sso_cert_ref, sso_client_secret_ref, sso_id_claim) values ($1, $2, $3, $4, $5, $6)';
    expect(await q(ins, ['sso', null, null, null, null, null])).toBe('23514 auth_policy_sso_ck');
    expect(await q(ins, ['both', 'saml', 'http://sso.kda.local', null, null, null])).toBe('23514 auth_policy_url_ck');
    expect(await q(ins, ['both', 'ldap', 'https://sso.kda.local', null, null, null])).toBe('23514 auth_policy_protocol_ck');
    expect(await q(ins, ['both', 'saml', 'https://sso.kda.local', '-----BEGIN CERTIFICATE-----', null, null])).toBe('23514 auth_policy_cert_ref_ck');
    expect(await q(ins, ['both', 'saml', 'https://sso.kda.local', 'file:/run/../etc/passwd', null, null])).toBe('23514 auth_policy_cert_ref_ck');
    expect(await q(ins, ['both', 'oidc', 'https://idp', null, 'hunter2', null])).toBe('23514 auth_policy_secret_ref_ck');
    expect(await q(ins, ['both', 'oidc', 'https://idp', null, 'env:NEODB_OIDC_SECRET', 'Email'])).toBe('23514 auth_policy_id_claim_ck');
    expect(await q(ins, ['sso', 'saml', 'https://sso.kda.local/saml', 'file:/run/secrets/idp.pem', null, 'employee_no'])).toBe('ok');
    expect(await q("insert into iam.auth_policy (id, mode) values (2, 'local')")).toBe('23514 auth_policy_one_row_ck');
    expect(await q("update iam.auth_policy set warn_min = 30 where id = 1")).toBe('23514 auth_policy_days_ck');
    expect(await q("update iam.auth_policy set break_glass_nets = '{10.0.0.0/8}', rev = rev + 1 where id = 1")).toBe('ok');
    expect(await q('delete from iam.auth_policy')).toBe('42501');
  });
  it('[TP4301-R10] 수정 5 — 발급자를 비운 OIDC: 저장 칸(sso_entry_url)은 IdP 주소 원문, 읽은 행으로 결정한 발급자 = 원문(원문 iss 통과 · 정규화 iss 실패) · 접속 주소는 정규화', async () => {
    const RAW = 'https://IDP.example.test:443/realm';
    const p = parseAuthPolicy({ mode: 'both', sso: { protocol: 'oidc', issuer: '', entryUrl: RAW, clientId: 'neodb', clientSecretRef: 'env:NEODB_SSO_CLIENT_SECRET' } });
    if (!p.ok) throw new Error(p.message);
    const s = authPolicyToStore(p.value).sso!;
    const upd = 'update iam.auth_policy set mode = $1, sso_protocol = $2, sso_entry_url = $3, sso_issuer = $4, sso_client_id = $5, sso_client_secret_ref = $6, sso_cert_ref = null, sso_id_claim = null, rev = rev + 1 where id = 1';
    expect(await q(upd, ['both', s.protocol, s.entryUrl, s.issuer, s.clientId, s.clientSecretRef])).toBe('ok');
    const { rows } = await app.pool.query<{ sso_protocol: 'oidc' | 'saml'; sso_entry_url: string; sso_issuer: string | null }>('select sso_protocol, sso_entry_url, sso_issuer from iam.auth_policy where id = 1');
    expect(rows[0]).toEqual({ sso_protocol: 'oidc', sso_entry_url: RAW, sso_issuer: null });
    const row = rows[0]!;
    const iss = resolveSsoIssuer({ protocol: row.sso_protocol, entryUrl: row.sso_entry_url, issuer: row.sso_issuer }, {});
    expect(iss).toEqual({ ok: true, issuer: RAW, from: 'entryUrl' });
    // 비교는 글자 그대로(rules ssoIssuerMatches와 같은 식 — db는 rules에 기대지 않는다)
    expect(iss.issuer === RAW).toBe(true);
    expect(iss.issuer === 'https://idp.example.test/realm').toBe(false);
    expect(normalizeHttpsUrl(row.sso_entry_url, { query: true })).toBe('https://idp.example.test/realm');
  });
  it('[TP4301-R13] 301b — IdP 주소 스킴은 소문자 https:// 만: 대문자 스킴은 domain 검사 · DB 제약 모두 거절, 소문자는 원문 그대로 왕복', async () => {
    const upd = "update iam.auth_policy set mode = 'both', sso_protocol = 'saml', sso_entry_url = $1, rev = rev + 1 where id = 1";
    for (const bad of ['HTTPS://idp.example.test/realm', 'Https://idp.example.test/realm']) {
      expect(parseAuthPolicy({ mode: 'both', sso: { protocol: 'saml', entryUrl: bad } }), bad).toMatchObject({ ok: false, code: 'VALIDATION_FORMAT', field: 'sso.entryUrl' });
      expect(await q(upd, [bad]), bad).toBe('23514 auth_policy_url_ck');
    }
    const RAW = 'https://IDP.example.test:443/realm';
    const p = parseAuthPolicy({ mode: 'both', sso: { protocol: 'saml', entryUrl: RAW } });
    if (!p.ok) throw new Error(p.message);
    const s = authPolicyToStore(p.value).sso!;
    expect(s.entryUrl).toBe(RAW);
    expect(await q(upd, [s.entryUrl])).toBe('ok');
    const { rows } = await app.pool.query<{ sso_entry_url: string }>('select sso_entry_url from iam.auth_policy where id = 1');
    expect(rows[0]!.sso_entry_url).toBe(RAW);
  });

  it('계정 연결 — (발급자, 불변 식별자) 하나에 계정 하나 · 계정은 발급자마다 하나 · 계정을 지우면 연결도', async () => {
    const ins = "insert into iam.sso_links (issuer, subject, user_id) values ($1, $2, $3)";
    expect(await q(ins, ['https://sso.kda.local', 's-1', 'tadm'])).toBe('ok');
    expect(await q(ins, ['https://sso.kda.local', 's-1', 'tout'])).toBe('23505 sso_links_issuer_subject_pk');
    expect(await q(ins, ['https://sso.kda.local', 's-2', 'tadm'])).toBe('23505 sso_links_user_issuer_uq');
    expect(await q(ins, ['https://sso.kda.local', 's-3', 'nobody'])).toBe('23503 sso_links_user_id_users_id_fk');
    expect(await q(ins, ['https://other.idp', 's-1', 'tadm'])).toBe('ok');
    expect(await q("update iam.sso_links set last_login_at = now() where subject = 's-1'")).toBe('ok');
    expect(await q("update iam.sso_links set user_id = 'tout' where subject = 's-1'")).toBe('42501');
    await owner.pool.query("insert into iam.users (id, name, mail) values ('tgone', '지울', 'tgone@example.test')");
    expect(await q(ins, ['https://sso.kda.local', 's-9', 'tgone'])).toBe('ok');
    await owner.pool.query("delete from iam.users where id = 'tgone'");
    expect((await app.pool.query("select count(*)::int n from iam.sso_links where subject = 's-9'")).rows[0].n).toBe(0);
  });

  it('SSO 흐름 · 재생 막기 — state 해시 하나에 한 행, 수명 600초 이하, 돌아갈 경로는 같은 출처, OIDC는 nonce · PKCE(소비 전) · SAML은 요청 ID 필수, 쓰면 consumed_at · pkce_verifier만 바뀐다(TP4301-06)', async () => {
    expect(SSO_FLOW_TTL_SEC).toBe(600);
    const ins = "insert into iam.sso_flows (state_hash, protocol, bind_hash, nonce_hash, request_id, pkce_verifier, return_to, expires_at) values ($1, $2, 'b', $3, $4, $5, $6, now() + $7::interval)";
    expect(await q(ins, ['h1', 'oidc', 'n', null, 'v', '/model?area=rq', '600 seconds'])).toBe('ok');
    expect(await q(ins, ['h1', 'oidc', 'n', null, 'v', '/', '10 minutes'])).toBe('23505 sso_flows_pkey');
    expect(await q(ins, ['h2', 'oidc', null, null, 'v', '/', '10 minutes'])).toBe('23514 sso_flows_oidc_ck');
    expect(await q(ins, ['h2', 'oidc', 'n', null, null, '/', '10 minutes'])).toBe('23514 sso_flows_oidc_ck');
    expect(await q(ins, ['h2', 'saml', null, null, null, '/', '10 minutes'])).toBe('23514 sso_flows_saml_ck');
    expect(await q(ins, ['h2', 'saml', null, '_r1', null, '//evil.example', '10 minutes'])).toBe('23514 sso_flows_return_ck');
    expect(await q(ins, ['h2', 'saml', null, '_r1', null, '/', '601 seconds'])).toBe('23514 sso_flows_expires_ck');
    expect(await q(ins, ['h2', 'saml', null, '_r1', null, '/', '2 hours'])).toBe('23514 sso_flows_expires_ck');
    expect(await q(ins, ['h2', 'saml', null, '_r1', null, '/', '10 minutes'])).toBe('ok');
    // 소비 전에는 PKCE 검증값을 지울 수 없고, 소비하면서 지운다
    expect(await q("update iam.sso_flows set pkce_verifier = null where state_hash = 'h1'")).toBe('23514 sso_flows_oidc_ck');
    expect(await q("update iam.sso_flows set consumed_at = now(), pkce_verifier = null where state_hash = 'h1' and consumed_at is null")).toBe('ok');
    expect((await owner.pool.query("select pkce_verifier, consumed_at is not null as used from iam.sso_flows where state_hash = 'h1'")).rows).toEqual([{ pkce_verifier: null, used: true }]);
    expect(await q("update iam.sso_flows set bind_hash = 'x' where state_hash = 'h2'")).toBe('42501');
    expect(await q("delete from iam.sso_flows where expires_at < now() + interval '1 day'")).toBe('ok');
    const seen = "insert into iam.sso_seen (issuer, assertion_id, expires_at) values ('https://sso.kda.local', $1, now() + interval '5 minutes')";
    expect(await q(seen, ['_a1'])).toBe('ok');
    expect(await q(seen, ['_a1'])).toBe('23505 sso_seen_issuer_assertion_id_pk');
    expect(await q("delete from iam.sso_seen where expires_at < now() + interval '1 day'")).toBe('ok');
  });

  it('[F-779] 메일 설정 — 한 행 · 켜짐이면 포트 · 보안 · 발신 주소 모두 · 비밀번호는 참조만 · 앱 계정은 지우지 못한다', async () => {
    const ins = 'insert into org.mail (host, port, security, from_addr, password_ref) values ($1, $2, $3, $4, $5)';
    expect(await q(ins, ['mail.kda.go.kr', null, 'starttls', 'neodb@kda.go.kr', null])).toBe('23514 mail_on_ck');
    expect(await q(ins, ['mail.kda.go.kr', 587, 'ssl', 'neodb@kda.go.kr', null])).toBe('23514 mail_security_ck');
    expect(await q(ins, ['mail.kda.go.kr', 70000, 'tls', 'neodb@kda.go.kr', null])).toBe('23514 mail_port_ck');
    expect(await q(ins, ['mail.kda.go.kr', 587, 'starttls', 'neodb@kda.go.kr', 'hunter2'])).toBe('23514 mail_password_ref_ck');
    expect(await q(ins, ['mail.kda.go.kr', 587, 'starttls', 'neodb@kda.go.kr', 'env:SMTP_PASSWORD'])).toBe('ok');
    expect(await q("update org.mail set host = null, port = null, security = null, from_addr = null, rev = rev + 1 where id = 1")).toBe('ok');
    expect(await q('delete from org.mail')).toBe('42501');
  });

  it('[N-07] 메일 발송 기록 — 업무 키 하나에 한 통 · 상태와 시각 짝 · 앱 계정(worker)은 상태 칸만 고친다', async () => {
    const ins = "insert into notify.mails (biz_key, topic, to_user, to_addr, subject) values ($1, $2, 'towner', 'towner@example.test', '관리 변경 확인 요청 — AR-001')";
    expect(await q(ins, ['mail:admin.confirm:AR-001:towner', 'admin.confirm'])).toBe('ok');
    expect(await q(ins, ['mail:admin.confirm:AR-001:towner', 'admin.confirm'])).toBe('23505 mails_biz_key_uq');
    expect(await q(ins, ['mail:x', 'cand'])).toBe('23514 mails_topic_ck');
    expect(await q("update notify.mails set status = 'sent' where id = 1")).toBe('23514 mails_status_ck');
    expect(await q("update notify.mails set attempts = attempts + 1, next_at = now() + interval '1 minute', last_error = 'ECONNREFUSED' where id = 1")).toBe('ok');
    expect(await q("update notify.mails set status = 'failed', failed_at = now() where id = 1")).toBe('ok');
    expect(await q("update notify.mails set to_addr = 'x@example.test' where id = 1")).toBe('42501');
    expect((await ro.pool.query('select count(*)::int n from notify.mails')).rows[0].n).toBe(1);
    expect(await pgErr(ro.pool.query('select pkce_verifier from iam.sso_flows'))).toBe('42501');
  });

  it('[F-779] 테스트 발송 재시도 — 키 (사용자 · operation · Idempotency-Key), 주소가 바뀐 재시도도 새 줄 없이 처음 mailId · to(TP4301-R07 · F-1383)', async () => {
    const key = mailTestBizKey('towner', 'k-r07');
    const ins = "insert into notify.mails (biz_key, topic, to_user, to_addr, subject) values ($1, 'test', 'towner', $2, '테스트 메일')";
    expect(await q(ins, [key, 'towner@example.test'])).toBe('ok');
    const first = (await ro.pool.query('select id, to_addr from notify.mails where biz_key = $1', [key])).rows[0];
    // 처음 요청 뒤 요청한 사람의 메일 주소가 바뀌고 같은 Idempotency-Key로 다시 보냄 — 키에 주소가 없어 유일 인덱스에 걸린다
    expect(mailTestBizKey('towner', 'k-r07')).toBe(key);
    expect(await q(ins, [mailTestBizKey('towner', 'k-r07'), 'towner.new@example.test'])).toBe('23505 mails_biz_key_uq');
    const rows = (await ro.pool.query('select id, to_addr from notify.mails where biz_key = $1', [key])).rows;
    expect(rows).toEqual([{ id: first.id, to_addr: 'towner@example.test' }]);
    expect(await q(ins, [mailTestBizKey('towner', 'k-r07b'), 'towner.new@example.test'])).toBe('ok');
  });

  // 마지막에 둔다 — 성공하면 0037 표를 지운다
  it('되돌리기(rollback/0037-down.sql) — 마지막 적용이 0037이 아니거나 새 토픽 outbox 행이 남으면 멈추고, 맞으면 표 · 칸을 떼고 기록을 뺀다', async () => {
    const sql = readFileSync(fileURLToPath(new URL('../../rollback/0037-down.sql', import.meta.url)), 'utf8');
    const run = async (): Promise<string> => {
      const c = await owner.pool.connect();
      try { await c.query(sql); return 'ok'; } catch (e) { await c.query('ROLLBACK'); return String((e as Error).message); } finally { c.release(); }
    };
    const tables = async () => (await owner.pool.query("select count(*)::int n from information_schema.tables where (table_schema, table_name) in (('iam','auth_policy'),('iam','sso_links'),('iam','sso_flows'),('iam','sso_seen'),('org','mail'),('notify','mails'))")).rows[0].n as number;
    const last = async () => (await owner.pool.query('select hash, created_at::text c from drizzle.__drizzle_migrations order by created_at desc limit 1')).rows[0] as { hash: string; c: string };
    const real = await last();
    await owner.pool.query("insert into drizzle.__drizzle_migrations (hash, created_at) values ('later', 9999999999999)");
    expect(await run()).toMatch(/0037/);
    expect(await tables()).toBe(6);
    await owner.pool.query("delete from drizzle.__drizzle_migrations where hash = 'later'");
    expect(real.c).toBe('1797127597759');
    // 새 토픽 outbox 행이 남아 있으면 멈춘다
    expect(await run()).toMatch(/outbox/);
    expect(await tables()).toBe(6);
    await owner.pool.query("delete from outbox.events where topic in ('auth.break_glass', 'org.admin_request')");
    expect(await run()).toBe('ok');
    expect(await tables()).toBe(0);
    expect((await owner.pool.query("select count(*)::int n from information_schema.columns where table_schema = 'iam' and table_name = 'users' and column_name = 'expired_at'")).rows[0].n).toBe(0);
    expect(await pgErr(owner.pool.query("insert into outbox.events (biz_key, topic) values ('y', 'auth.break_glass')"))).toBe('23514 events_topic_ck');
    expect((await owner.pool.query('select count(*)::int n from outbox.events')).rows[0].n).toBe(1);
    expect((await last()).c).not.toBe(real.c);
  });
});
