// 로그인 SSO · 비상 로그인 · 비밀번호 기한 E2E(T-P4-304) — 목업 docs/ux/mockups/login.html 58 · 65 ~ 72 · 79 · 91 · 95 ~ 96줄 + behaviors/login.json
// BH-login-004 · 019 · 020 · 022 ~ 027 · 029 · MS-login-3. 실제 브라우저 · 실제 API(이 worktree 포트 · DB).
// - **서버 기다림**: 인증 방식 · SSO 시작 · 비상 로그인 · 기한 지남(authGetOptions · authSsoStart · authBreakGlass · /auth/policy · LoginResult.pwChangeReason)은
//   T-P4-302가 만든다 — 302 병합 전에는 004 · 023 · MS-login-3만 통과하고 나머지는 실패로 둔다(skip · fixme 없음).
// - SSO 설정: 인증 방식 저장(authUpdatePolicy)은 SSO 설정이 완전해야 받는다(TP4301-03). 화면이 넣지 않는 칸(인증서 참조 등)은 API 환경 변수
//   (e2e/fixtures/mock-idp.ts mockIdpSsoEnv('saml') — NEODB_SSO_IDP_CERT_FILE · NEODB_SECRETS_DIR)로 채운다. 모의 IdP(infra/dev/compose.sso-mail.yml)는
//   BH-login-022에서 이동 요청 + 인증 완료(mockIdpNext — 로그인 화면 없이 tsso1로 바로 응답 → ACS 콜백 → 돌아갈 화면)까지 쓴다(TP4304-04).
// - 각 시험이 방식을 스스로 맞춘다(행마다 결과가 따로 나오게 — 직렬 모드 없음). 방식은 tadm API(SSO만으로 바꾸기 전에 로그인한 세션 — 방식을 바꿔도 열린 세션은 끊기지 않는다)로 바꾼다. 파일 시작 · 끝에 DB를 시드 TEMPLATE으로(resetScenarioBeforeAll).
// - DB 직접 insert 없음. 기한 지남(029)만 login.spec과 같이 시각 칸(pw_at)을 과거로 옮긴다.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { expect, request, type APIRequestContext, type Page } from '@playwright/test';
import pg from 'pg';
import { test } from '../fixtures/account-auth';
import { mockIdpNext, mockIdpSsoEnv, mockIdpUrl } from '../fixtures/mock-idp';
import { databaseUrl, resetScenarioBeforeAll } from '../fixtures/scenario-db';

// ignoreHTTPSErrors: 브라우저는 모의 IdP의 시험 전용 CA를 모른다(e2e/fixtures/mock-idp.ts 사용 예)
test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 }, ignoreHTTPSErrors: true });
resetScenarioBeforeAll();

const PASSWORD = (() => {
  const v = parseEnv(readFileSync(resolve(__dirname, '../../.env'), 'utf8')).TEST_PASSWORD;
  if (!v) throw new Error('.env에 TEST_PASSWORD가 필요합니다.');
  return v;
})();
const SSO_FAIL = 'SSO 인증에 실패했습니다. 다시 시도하거나 기관 IT 지원(내선 1234)에 문의하세요.';
const HINT = 'SSO 장애 때 지정된 관리자만 ID · 비밀번호로 로그인합니다. 사용 기록이 남고 다른 관리자에게 알림이 갑니다.';

async function sql(text: string, values: unknown[] = []): Promise<void> {
  const c = new pg.Client({ connectionString: databaseUrl() });
  await c.connect();
  try {
    await c.query(text, values);
  } finally {
    await c.end();
  }
}
/** 값을 키보드 입력 대신 넣는다 — 비밀번호가 단계 이름에 남지 않게(login.spec과 같다) */
async function setValue(page: Page, label: string, value: string) {
  await page.getByLabel(label, { exact: true }).evaluate((input: HTMLInputElement, v) => {
    input.value = v;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
}
async function openLogin(page: Page, path = '/login') {
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1, name: '로그인' })).toBeVisible();
}

let admin: APIRequestContext;
/** 인증 방식을 바꾼다(tadm API — If-Match = 지금 rev). SSO 칸 = 모의 IdP SAML(화면이 넣지 않는 칸은 API 환경 변수) */
async function setMode(mode: 'local' | 'both' | 'sso') {
  const g = await admin.get('/api/v1/auth/policy');
  expect(g.status(), `인증 방식 읽기 ${await g.text()}`).toBe(200);
  const cur = (await g.json()) as { rev: number };
  const env = mockIdpSsoEnv('saml');
  const sso = mode === 'local' ? null : { protocol: 'saml', entryUrl: env.entryUrl, issuer: env.NEODB_SSO_ISSUER, spEntityId: env.NEODB_SSO_SP_ENTITY_ID, idClaim: env.NEODB_SSO_ID_CLAIM };
  const r = await admin.put('/api/v1/auth/policy', { headers: { 'if-match': String(cur.rev) }, data: { mode, sso, breakGlassNets: [] } });
  expect(r.status(), `인증 방식 ${mode} 저장 ${await r.text()}`).toBe(200);
}

test.beforeAll(async ({ baseURL }) => {
  admin = await request.newContext({ baseURL });
  const r = await admin.post('/api/v1/auth/login', { data: { id: 'tadm', password: PASSWORD } });
  if (r.status() !== 200) throw new Error(`tadm 로그인 실패 ${r.status()}`);
});
test.afterAll(async () => {
  await admin?.dispose();
});

test.describe('SSO 돌아오기 실패(서버 없이)', () => {
  test('[MS-login-3][BH-login-004] ?fail=1&err=오류 ID — 빨간 배너 + ‘오류 ID E-20261118-SSO1’(글자)', async ({ page }) => {
    await openLogin(page, '/login?fail=1&err=E-20261118-SSO1');
    const ban = page.locator('#lg-banner .banner.danger');
    await expect(ban).toHaveText(`${SSO_FAIL} 오류 ID E-20261118-SSO1`);
    await expect(ban.locator('.mono.caption')).toHaveText('오류 ID E-20261118-SSO1');
  });

  test('[BH-login-004] 오류 ID 모양이 아니면(HTML) 보이지 않는다', async ({ page }) => {
    await openLogin(page, '/login?fail=1&err=%3Cimg%20src%3Dx%3E');
    const ban = page.locator('#lg-banner .banner.danger');
    await expect(ban).toHaveText(SSO_FAIL);
    await expect(ban.locator('img')).toHaveCount(0);
  });

  test('[BH-login-023] IdP가 확인한 계정이 사용 중지(?fail=stopped) — ‘사용이 중지된 계정입니다. 관리자에게 문의하세요’', async ({ page }) => {
    await openLogin(page, '/login?fail=stopped&err=E-20261118-AB12');
    const shown = page.getByRole('alert').filter({ hasText: '사용이 중지된 계정입니다. 관리자에게 문의하세요' });
    await expect(shown).toHaveCount(1);
    await expect(shown).toBeVisible();
  });
});

test.describe('인증 방식 — 겸용(302 기다림)', () => {
  test('[BH-login-019] 겸용 — ID · 비밀번호 폼 아래 ‘또는’ + [사내 SSO로 로그인 SAML 2.0]', async ({ page }) => {
    await setMode('both');
    await openLogin(page);
    const b = page.getByRole('button', { name: /사내 SSO로 로그인/ });
    await expect(b).toHaveText('사내 SSO로 로그인 SAML 2.0');
    await expect(page.locator('#lg-sso .lg-sep')).toHaveText('또는');
    await expect(page.getByLabel('ID', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'SSO 장애 · 관리자 비상 로그인' })).toHaveCount(0);
  });

  test('[BH-login-022] [사내 SSO로 로그인] → 시작 요청 → 모의 IdP SSO 주소로 이동', async ({ page }) => {
    await setMode('both');
    await openLogin(page, '/login?from=%2Fdictionary');
    const idp = mockIdpUrl();
    const [start, out] = await Promise.all([
      page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/auth/sso/start'),
      page.waitForRequest((r) => r.url().startsWith(`${idp}/saml/sso`)),
      page.getByRole('button', { name: /사내 SSO로 로그인/ }).click(),
    ]);
    expect(start.status()).toBe(200);
    expect(new URL(start.url()).searchParams.get('returnTo')).toBe('/dictionary');
    // SAML AuthnRequest는 HTTP-Redirect 바인딩(설계 02-dev-setup SAML 행 · sso-saml) — GET + 쿼리에 SAMLRequest · RelayState(F-1431)
    expect(out.method()).toBe('GET');
    const outUrl = new URL(out.url());
    expect(outUrl.searchParams.get('SAMLRequest'), 'IdP 주소 쿼리의 SAMLRequest').toBeTruthy();
    expect(outUrl.searchParams.get('RelayState'), 'IdP 주소 쿼리의 RelayState').toBeTruthy();
  });

  test('[BH-login-022] 모의 IdP 인증을 끝까지 — IdP가 확인한 계정(tsso1)으로 로그인 · 돌아갈 화면 · 로컬 잠금은 그대로', async ({ page, baseURL }) => {
    test.setTimeout(90_000);
    // SSO 계정 준비: 등록 API(DB insert 없음) → 임시 비밀번호를 API로 바꿔 pwTemp를 푼다(TP4304-R01 — 남겨 두면 /auth/me가 pwChangeRequired로 /login에 되돌린다)
    // → 로컬 비밀번호 5번 실패로 잠금 → 인증을 SSO로(계정 인증을 바꾸는 API가 아직 없어 029 · login.spec처럼 칸만 UPDATE)
    const id = 'tsso1';
    const made = await admin.post('/api/v1/users', {
      data: { id, name: 'SSO 시험 사용자 1', company: '시험 기관', org: '정보화팀', phone: '02-555-0111', mail: `${id}@example.com`, kind: 'in', roles: ['modeler'], systems: ['ERP'] },
    });
    expect([200, 201], `사용자 등록 ${await made.text()}`).toContain(made.status());
    const { tempPassword } = (await made.json()) as { tempPassword: string };
    expect(tempPassword, '등록 응답의 임시 비밀번호').toBeTruthy();
    const first = await request.newContext({ baseURL, extraHTTPHeaders: { origin: baseURL! } });
    try {
      const l = await first.post('/api/v1/auth/login', { data: { id, password: tempPassword } });
      expect(l.status(), `임시 비밀번호 로그인 ${await l.text()}`).toBe(200);
      const ch = await first.post('/api/v1/auth/password', { data: { current: tempPassword, next: PASSWORD } });
      expect(ch.status(), `비밀번호 바꾸기 ${await ch.text()}`).toBe(200);
      // /auth/me = 200 · pwChangeRequired: false를 명시 단언(칸이 빠지거나 다른 상태 코드면 실패 — F-1414)
      const meRes = await first.get('/api/v1/auth/me');
      expect(meRes.status(), `/auth/me ${await meRes.text()}`).toBe(200);
      const meLocal = (await meRes.json()) as { pwChangeRequired?: boolean };
      expect(meLocal, '임시 비밀번호가 풀렸다').toHaveProperty('pwChangeRequired', false);
    } finally {
      await first.dispose();
    }
    const anon = await request.newContext({ baseURL });
    try {
      for (let i = 0; i < 5; i++) {
        const r = await anon.post('/api/v1/auth/login', { data: { id, password: 'Wrong#pass9x' } });
        expect(r.status(), `틀린 비밀번호 ${i + 1}`).toBe(401);
      }
      await sql(`UPDATE iam.users SET auth = 'sso' WHERE id = $1`, [id]);
      const lockedBefore = (await (await admin.get(`/api/v1/users/${id}`)).json()) as { status: string; lockUntil: string | null };
      expect(lockedBefore.status).toBe('locked');
      expect(lockedBefore.lockUntil).not.toBeNull();

      await setMode('both');
      await mockIdpNext({ user: id, proto: 'saml', key: mockIdpSsoEnv('saml').NEODB_SSO_SP_ENTITY_ID });
      await openLogin(page, '/login?from=%2Fdictionary');
      await page.getByRole('button', { name: /사내 SSO로 로그인/ }).click();
      // IdP → ACS(콜백) → 돌아갈 화면
      await page.waitForURL((u) => u.pathname === '/dictionary', { timeout: 30_000 });
      // 사전 화면이 실제로 그려지고 머문다(세션 확인 뒤 /login으로 되돌아가지 않는다 — TP4304-R01)
      const heading = page.locator('main').getByRole('heading', { level: 1, name: '표준 사전' });
      await expect(heading).toBeVisible({ timeout: 15_000 });
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(1_500);
      await expect(page).toHaveURL((u) => u.pathname === '/dictionary');
      await expect(heading).toBeVisible();
      await expect(page.getByRole('heading', { level: 1, name: '로그인' })).toHaveCount(0);
      const me = await page.request.get('/api/v1/auth/me');
      expect(me.status()).toBe(200);
      const meBody = (await me.json()) as { id: string; pwChangeRequired?: boolean };
      expect(meBody.id, 'IdP가 확인한 계정으로 로그인').toBe(id);
      expect(meBody.pwChangeRequired ?? false, '비밀번호 변경 요구 없음').toBe(false);

      // 로컬 잠금은 그대로 — 상태 · 잠금 시각이 바뀌지 않고, ID · 비밀번호 로그인은 여전히 거절
      const after = (await (await admin.get(`/api/v1/users/${id}`)).json()) as { status: string; lockUntil: string | null };
      expect(after.status).toBe('locked');
      expect(after.lockUntil).toBe(lockedBefore.lockUntil);
      const local = await anon.post('/api/v1/auth/login', { data: { id, password: PASSWORD } });
      expect(local.status(), '로컬 로그인 거절').not.toBe(200);
    } finally {
      await anon.dispose();
    }
  });
});

test.describe('SSO만 · 관리자 비상 로그인(302 기다림)', () => {
  test('[BH-login-020] SSO만 — 안내 · ID 폼 숨김 · SSO 주 버튼 · 비상 로그인 버튼 · 도움말', async ({ page }) => {
    await setMode('sso');
    await openLogin(page);
    await expect(page.locator('#lg-sub')).toHaveText('기관 통합 인증(SSO)으로 로그인합니다.');
    await expect(page.getByRole('button', { name: /사내 SSO로 로그인/ })).toHaveClass('btn primary');
    await expect(page.getByLabel('ID', { exact: true })).toBeHidden();
    await expect(page.getByRole('button', { name: 'SSO 장애 · 관리자 비상 로그인' })).toBeVisible();
    await expect(page.locator('#lg-help')).toHaveText('SSO에 문제가 있으면 기관 IT 지원(내선 1234)에 문의하세요.');
  });

  test('[BH-login-023] SSO만(ID 폼 숨김) — ‘사용이 중지된 계정입니다. 관리자에게 문의하세요’가 숨은 폼 밖에 보인다', async ({ page }) => {
    await setMode('sso');
    await openLogin(page, '/login?fail=stopped&err=E-20261118-AB12');
    await expect(page.getByLabel('ID', { exact: true })).toBeHidden();
    const shown = page.getByRole('alert').filter({ hasText: '사용이 중지된 계정입니다. 관리자에게 문의하세요' });
    await expect(shown).toHaveCount(1);
    await expect(shown).toBeVisible();
  });

  test('[BH-login-024][BH-login-025] 비상 로그인 — 사유 칸(맨 위 · 포커스 · 예시) · 안내, 사유를 비우면 ‘비상 로그인 사유를 입력하세요’', async ({ page }) => {
    await setMode('sso');
    await openLogin(page);
    await page.getByRole('button', { name: 'SSO 장애 · 관리자 비상 로그인' }).click();
    const why = page.getByLabel('비상 로그인 사유 *');
    await expect(why).toBeFocused();
    await expect(why).toHaveAttribute('placeholder', '예: SSO 서버 응답 없음(11/19 09:10)');
    await expect(page.getByRole('button', { name: 'SSO 장애 · 관리자 비상 로그인' })).toHaveCount(0);
    await expect(page.locator('#lg-sub')).toHaveText(HINT);
    let sent = 0;
    page.on('request', (r) => {
      if (new URL(r.url()).pathname === '/api/v1/auth/break-glass') sent++;
    });
    await setValue(page, 'ID', 'tadm');
    await setValue(page, '비밀번호', PASSWORD);
    await page.getByRole('button', { name: '로그인', exact: true }).click();
    await expect(page.locator('#lg-err')).toHaveText('비상 로그인 사유를 입력하세요');
    await expect(why).toBeFocused();
    expect(sent).toBe(0);
  });

  test('[BH-login-026] Admin이 아닌 계정 — 비상 로그인 403 · ID 로그인 403(AUTH_SSO_ONLY) — ‘지금은 SSO 로그인만 허용됩니다 …’', async ({ page, baseURL }) => {
    await setMode('sso');
    await openLogin(page);
    await page.getByRole('button', { name: 'SSO 장애 · 관리자 비상 로그인' }).click();
    await setValue(page, '비상 로그인 사유 *', 'SSO 서버 응답 없음');
    await setValue(page, 'ID', 'tmod');
    await setValue(page, '비밀번호', PASSWORD);
    const [res] = await Promise.all([
      page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/auth/break-glass'),
      page.getByRole('button', { name: '로그인', exact: true }).click(),
    ]);
    expect(res.status()).toBe(403);
    await expect(page.locator('#lg-err')).toHaveText('지금은 SSO 로그인만 허용됩니다. 비상 로그인은 관리자만 할 수 있습니다');
    await expect(page).toHaveURL(/\/login/);
    // 비상 모드가 아닌 ID 로그인(API)도 같은 거절
    const ctx = await request.newContext({ baseURL });
    const r = await ctx.post('/api/v1/auth/login', { data: { id: 'tmod', password: PASSWORD } });
    expect(r.status()).toBe(403);
    expect(((await r.json()) as { code: string }).code).toBe('AUTH_SSO_ONLY');
    await ctx.dispose();
  });

  test('[BH-login-027] Admin 비상 로그인 성공 — 첫 화면으로 · 감사 ‘관리자 비상 로그인’(사유)', async ({ page }) => {
    const why = `SSO 서버 응답 없음 ${Date.now()}`;
    await setMode('sso');
    await openLogin(page);
    await page.getByRole('button', { name: 'SSO 장애 · 관리자 비상 로그인' }).click();
    await setValue(page, '비상 로그인 사유 *', why);
    await setValue(page, 'ID', 'tadm');
    await setValue(page, '비밀번호', PASSWORD);
    const [res] = await Promise.all([
      page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/auth/break-glass'),
      page.getByRole('button', { name: '로그인', exact: true }).click(),
    ]);
    expect(res.status()).toBe(200);
    await page.waitForURL((u) => !u.pathname.startsWith('/login'));
    const a = await admin.get('/api/v1/audit/events?limit=50');
    expect(a.status()).toBe(200);
    const items = ((await a.json()) as { items: Array<{ act: string }> }).items;
    const hit = items.find((x) => x.act === '관리자 비상 로그인');
    expect(hit, '감사 ‘관리자 비상 로그인’').toBeTruthy();
    expect(JSON.stringify(hit)).toContain(why);
  });
});

test.describe('비밀번호 기한(302 기다림)', () => {
  test('[BH-login-029] 바꾼 지 설정 일수(기본 90일)가 지남 — 변경 폼 ‘비밀번호를 바꾼 지 90일이 지났습니다. 새 비밀번호를 정하세요.’', async ({ page }) => {
    await setMode('local');
    await sql(`UPDATE iam.users SET pw_at = now() - interval '91 days' WHERE id = 'town'`);
    await openLogin(page);
    await setValue(page, 'ID', 'town');
    await setValue(page, '비밀번호', PASSWORD);
    const [res] = await Promise.all([
      page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/auth/login' && r.request().method() === 'POST'),
      page.getByRole('button', { name: '로그인', exact: true }).click(),
    ]);
    expect(res.status()).toBe(200);
    await expect(page.locator('#lg-change-why')).toHaveText('비밀번호를 바꾼 지 90일이 지났습니다. 새 비밀번호를 정하세요.');
    await expect(page.getByLabel('새 비밀번호', { exact: true })).toBeFocused();
  });
});
