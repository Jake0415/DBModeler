import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { expect } from '@playwright/test';
import { TEMP_PASSWORD_HOURS } from '../../packages/domain/src/password';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { test } from '../fixtures/account-auth';

// T-P1-13s 수정 1(TP113S-01) — 만료된 TEMPLATE 에서 실제 e2e:db:reset 경로(resetScenarioDb)로 복제한 뒤
//   ① 복제 DB 의 tdatmp 기한 = 지금 + TEMP_PASSWORD_HOURS(초기화 시작 · 끝 DB 시각 사이, 여유 ±2초) · TEMPLATE 값은 지난 값 그대로
//   ② 대상 외 보존 — iam.users(pw_temp_until 열 제외) · user_roles · audit.events 지문과 tdatmp 외 계정의 pw_temp_until 을
//      TEMPLATE 을 바꾸기 **전**에 저장해(수정 2 · TP113S-03) (가) 복제 DB, (나) 정리 뒤 TEMPLATE 각각과 대조
//   ③ tdatmp 로그인 200 · pwChangeRequired true(변경 전용 세션)
// TEMPLATE 은 시험 안에서만 지난 값으로 바꾸고 끝에 원래 값으로 되돌린 뒤 다시 초기화한다(지문으로 원상 확인).
// RED 확인용 인자: runExpiredTemplateCheck({ skipRefresh: true }) — 시험 쪽 exec 주입으로 새로 고침 UPDATE 만 건너뛴다(명령 · lib 에 끄기 옵션 없음).

test.use({ trace: 'off', screenshot: 'off', video: 'off' });

const ROOT = resolve(__dirname, '../..');
const TARGET = 'tdatmp';
const SLACK_SEC = 2;

type ExecResult = { code: number; stdout: string; stderr: string };
type Exec = (cmd: string, args: string[], opts?: object) => ExecResult;

async function libs() {
  const reset = await import('../../scripts/e2e-db-reset-lib.mjs');
  const prepare = await import('../../scripts/e2e-db-prepare-lib.mjs');
  return { reset, prepare };
}

function psql(psqlArgs: (db: string, extra: string[]) => string[], db: string, sql: string): string {
  const r = spawnSync('docker', psqlArgs(db, ['-tA', '-c', sql]), { cwd: ROOT, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`psql 실패(${db}, 종료 코드 ${r.status}) — ${String(r.stderr).trim()}`);
  return String(r.stdout).trim();
}

const FINGERPRINT_SQL = {
  users: `SELECT count(*) || ':' || md5(coalesce(string_agg((to_jsonb(u) - 'pw_temp_until')::text, '|' ORDER BY u.id), '')) FROM iam.users u`,
  userRoles: `SELECT count(*) || ':' || md5(coalesce(string_agg(to_jsonb(r)::text, '|' ORDER BY to_jsonb(r)::text), '')) FROM iam.user_roles r`,
  audit: `SELECT count(*) || ':' || md5(coalesce(string_agg(to_jsonb(e)::text, '|' ORDER BY e.id, e.at), '')) FROM audit.events e`,
  otherTempUntil: `SELECT count(*) || ':' || md5(coalesce(string_agg(id || '=' || coalesce(pw_temp_until::text, '-'), '|' ORDER BY id), '')) FROM iam.users WHERE id <> '${TARGET}'`,
  fullUsers: `SELECT count(*) || ':' || md5(coalesce(string_agg(to_jsonb(u)::text, '|' ORDER BY u.id), '')) FROM iam.users u`,
} as const;

function fingerprints(q: (sql: string) => string) {
  return {
    users: q(FINGERPRINT_SQL.users),
    userRoles: q(FINGERPRINT_SQL.userRoles),
    audit: q(FINGERPRINT_SQL.audit),
    otherTempUntil: q(FINGERPRINT_SQL.otherTempUntil),
  };
}

const epochOf = (q: (sql: string) => string, expr: string) => Number(q(`SELECT extract(epoch FROM ${expr})`));

async function runExpiredTemplateCheck(
  { accountAuth }: { accountAuth: { login: (a: (typeof TEST_ACCOUNTS)[number]) => Promise<import('@playwright/test').Response> } },
  { skipRefresh = false }: { skipRefresh?: boolean } = {},
) {
  const { reset, prepare } = await libs();
  const account = TEST_ACCOUNTS.find((a) => a.id === TARGET);
  if (!account?.pwTemp) throw new Error(`${TARGET} 는 임시 비밀번호 시험 계정이어야 한다`);

  // 기준 상태: 지금 TEMPLATE 에서 한 번 복원해 DB · TEMPLATE 이름을 받는다.
  const { db, template } = await reset.resetScenarioDb();
  const qTpl = (sql: string) => psql(prepare.psqlArgs, template, sql);
  const qDb = (sql: string) => psql(prepare.psqlArgs, db, sql);
  const tplBefore = qTpl(FINGERPRINT_SQL.fullUsers);
  // TP113S-03: 비교 기준 지문은 TEMPLATE 을 바꾸기 전에 저장한다(복제 뒤 TEMPLATE 과 비교하면 TEMPLATE 이 바뀐 채 물려받아도 통과하므로).
  const fpBefore = fingerprints(qTpl);
  const original = qTpl(`SELECT coalesce(pw_temp_until::text, 'NULL') FROM iam.users WHERE id = '${TARGET}'`);
  expect(original, `TEMPLATE ${template} 에 ${TARGET} 행이 있어야 한다`).not.toBe('');

  try {
    // 1) TEMPLATE 의 tdatmp 기한을 지난 값으로(시험 안에서만 — finally 에서 되돌림)
    qTpl(`UPDATE iam.users SET pw_temp_until = clock_timestamp() - interval '1 day' WHERE id = '${TARGET}'`);
    const expiredTpl = epochOf(qTpl, `(SELECT pw_temp_until FROM iam.users WHERE id = '${TARGET}')`);

    // 2) 실제 초기화 경로(resetScenarioDb = npm run e2e:db:reset 과 같은 resetCore). skipRefresh 는 RED 확인용 시험 쪽 주입.
    const base = reset.nodeResetDeps(ROOT);
    const exec: Exec = skipRefresh
      ? (cmd, args, opts) => (args.some((a) => a.includes('UPDATE iam.users SET pw_temp_until')) ? { code: 0, stdout: '', stderr: '' } : base.exec(cmd, args, opts))
      : base.exec;
    const t0 = epochOf(qTpl, 'clock_timestamp()');
    await reset.resetScenarioDb({ deps: { ...base, exec, log: () => {}, error: () => {} } });
    const t1 = epochOf(qDb, 'clock_timestamp()');

    // 3) 복제 DB 기한 = 지금 + TEMP_PASSWORD_HOURS(초기화 시작 · 끝 사이 ± SLACK_SEC) · TEMPLATE 은 지난 값 그대로
    const hours = TEMP_PASSWORD_HOURS * 3600;
    const until = epochOf(qDb, `(SELECT pw_temp_until FROM iam.users WHERE id = '${TARGET}')`);
    expect(until, `복제 DB ${TARGET} pw_temp_until(초) — 기대 ${t0 + hours} ~ ${t1 + hours}`).toBeGreaterThanOrEqual(t0 + hours - SLACK_SEC);
    expect(until).toBeLessThanOrEqual(t1 + hours + SLACK_SEC);
    expect(epochOf(qTpl, `(SELECT pw_temp_until FROM iam.users WHERE id = '${TARGET}')`), 'TEMPLATE 의 기한은 지난 값 그대로').toBe(expiredTpl);
    expect(expiredTpl).toBeLessThan(t0);

    // 5) (가) 대상 외 보존 — 로그인(마지막 로그인 · 감사 행이 바뀜) 전에, 변경 전 지문과 비교
    const fpDb = fingerprints(qDb);
    test.info().annotations.push({ type: '지문', description: JSON.stringify({ before: fpBefore, db: fpDb }) });
    expect(fpDb, '복제 DB 지문 = TEMPLATE 변경 전 지문').toEqual(fpBefore);

    // 4) tdatmp 로그인 → 200 · 변경 전용 세션
    const login = await accountAuth.login(account);
    expect(login.status()).toBe(200);
    expect(await login.json()).toMatchObject({ pwChangeRequired: true });
  } finally {
    // TEMPLATE 원래 값으로 되돌리고(지문으로 확인) DB 도 다시 복원
    qTpl(`UPDATE iam.users SET pw_temp_until = ${original === 'NULL' ? 'NULL' : `'${original}'::timestamptz`} WHERE id = '${TARGET}'`);
    expect(qTpl(FINGERPRINT_SQL.fullUsers), `TEMPLATE ${template} 원상 복구`).toBe(tplBefore);
    // (나) 정리 뒤 TEMPLATE 지문 = 변경 전 지문
    expect(fingerprints(qTpl), `정리 뒤 TEMPLATE ${template} 지문 = 변경 전 지문`).toEqual(fpBefore);
    await reset.resetScenarioDb();
  }
}

test('[S-09][R-05][T-P1-13s][TP113S-01][TP113S-02][TP113S-03] 만료된 TEMPLATE 에서 초기화한 뒤 tdatmp 기한 새로 고침 · 변경 전용 로그인 · 다른 행 보존', async ({ accountAuth }) => {
  await runExpiredTemplateCheck({ accountAuth });
});
