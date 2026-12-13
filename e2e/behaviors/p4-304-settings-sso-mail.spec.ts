// 설정 › 기관 메일 알림(SMTP — F-779) · 설정 › 사용자 · 역할 인증 방식 막대 E2E(T-P4-304) — 목업 docs/ux/mockups/settings.html 89 ~ 92 · 130 · 557 ~ 570줄,
// behaviors/settings.json BH-settings-030 · 031 · 076 ~ 080. 실제 브라우저 · 실제 API(이 worktree 포트 · DB).
// - **서버 기다림**: /org/mail · /org/mail/test = T-P4-303, /auth/policy = T-P4-302. 병합 전에는 실패로 둔다(skip · fixme 없음).
// - 인증 방식 저장은 SSO 설정이 완전해야 받는다 — 화면은 프로토콜 · IdP 주소만 넣고 나머지(발급자 · 인증서 참조 · SP entityID)는 API 환경 변수
//   (e2e/fixtures/mock-idp.ts mockIdpSsoEnv('saml')). 파일 시작 · 끝에 DB를 시드 TEMPLATE으로(resetScenarioBeforeAll). DB 직접 insert 없음.
// - 권한: 두 설정 모두 Admin만(계약 권한 settings · users) — tmod API는 403.
import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { test } from '../fixtures/account-auth';
import { apiAs } from '../fixtures/dict-changes-data';
import { mockIdpSsoEnv } from '../fixtures/mock-idp';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
resetScenarioBeforeAll();

type Login = { login: (a: (typeof TEST_ACCOUNTS)[number]) => Promise<unknown> };
async function open(page: Page, auth: Login, url: string, who = 'tadm') {
  await auth.login(TEST_ACCOUNTS.find((a) => a.id === who)!);
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto(url);
  await page.waitForLoadState('networkidle');
}
const toast = (page: Page, text: string) => page.locator('.toast').filter({ hasText: text });
const auditActs = async (api: APIRequestContext) => {
  const r = await api.get('/api/v1/audit/events?limit=50');
  expect(r.status()).toBe(200);
  return ((await r.json()) as { items: Array<{ act: string }> }).items.map((x) => x.act);
};

test.describe('설정 › 기관 — 메일 알림(303 기다림)', () => {
  test('[F-779][BH-settings-030] SMTP 서버 · 발신 주소를 고치면 저장 바에 잡히고 저장하면 값이 남는다(감사 ‘설정 변경 — 메일’)', async ({ page, accountAuth, baseURL }) => {
    await open(page, accountAuth, '/settings#org');
    const host = page.getByLabel('SMTP 서버', { exact: true });
    const from = page.getByLabel('발신 주소', { exact: true });
    await expect(host).toBeEnabled();
    await host.fill('mail.kda.go.kr:587');
    await from.fill('neodb@kda.go.kr');
    await expect(page.locator('#sb-msg')).toContainText('저장하지 않은 변경');
    const [res] = await Promise.all([
      page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/org/mail' && r.request().method() === 'PUT'),
      page.locator('#sb-save').click(),
    ]);
    expect(res.status()).toBe(200);
    const sent = res.request().postDataJSON() as Record<string, unknown>;
    expect(sent).toMatchObject({ host: 'mail.kda.go.kr', port: 587, security: 'starttls', from: 'neodb@kda.go.kr' });
    expect(Object.keys(sent)).not.toContain('password');
    await expect(toast(page, '저장했습니다 — 메일 알림')).toBeVisible();
    await page.reload();
    await expect(page.getByLabel('SMTP 서버', { exact: true })).toHaveValue('mail.kda.go.kr:587');
    await expect(page.getByLabel('발신 주소', { exact: true })).toHaveValue('neodb@kda.go.kr');
    const api = await apiAs(baseURL!, 'tadm');
    expect((await auditActs(api)).some((a) => a.startsWith('설정 변경 — 메일'))).toBe(true);
    await api.dispose();
  });

  test('[BH-settings-031] [테스트 발송] — ‘테스트 메일을 보냈습니다’', async ({ page, accountAuth, baseURL }) => {
    // 이 시험이 스스로 SMTP 설정을 준비한다(앞 시험에 기대지 않음 — 메일 설정 API, DB insert 없음. TP4304-05)
    const api = await apiAs(baseURL!, 'tadm');
    try {
      const g = await api.get('/api/v1/org/mail');
      expect(g.status(), `메일 설정 읽기 ${await g.text()}`).toBe(200);
      const cur = (await g.json()) as { rev: number; user: string | null; passwordRef: string | null };
      const put = await api.put('/api/v1/org/mail', {
        headers: { 'if-match': String(cur.rev) },
        data: { host: 'mail.kda.go.kr', port: 587, security: 'starttls', from: 'neodb@kda.go.kr', user: cur.user, passwordRef: cur.passwordRef },
      });
      expect(put.status(), `메일 설정 저장 ${await put.text()}`).toBe(200);
    } finally {
      await api.dispose();
    }
    await open(page, accountAuth, '/settings#org');
    const [res] = await Promise.all([
      page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/org/mail/test'),
      page.getByRole('button', { name: '테스트 발송' }).click(),
    ]);
    expect(res.status()).toBe(202);
    expect(res.request().headers()['idempotency-key']).toBeTruthy();
    await expect(toast(page, '테스트 메일을 보냈습니다')).toBeVisible();
  });
});

test.describe('설정 › 사용자 · 역할 — 인증 방식(302 기다림)', () => {
  test('[BH-settings-076][BH-settings-077][BH-settings-078] 세 방식 · 설명 · 정책 요약, SSO만 미리보기 · 주소가 비면 ‘SSO를 쓰려면 IdP 주소를 입력하세요’', async ({ page, accountAuth }) => {
    await open(page, accountAuth, '/settings#users');
    const seg = page.getByRole('group', { name: '인증 방식' });
    await expect(seg.getByRole('button')).toHaveText(['ID · 비밀번호', '+ SSO 선택', 'SSO만']);
    await expect(seg.getByRole('button', { name: 'ID · 비밀번호' })).toHaveClass('on');
    await expect(page.locator('#au-desc')).toHaveText('독립 인트라넷 기본 · 계정을 이 화면에서 만듭니다');
    await expect(page.locator('#authbar')).toContainText(/비밀번호 \d+자 이상 · 영문·숫자·특수문자 · \d+일마다 변경 · \d+회 틀리면 \d+분 잠김/);
    await seg.getByRole('button', { name: 'SSO만' }).click();
    await expect(page.locator('#au-desc')).toHaveText('SSO로만 로그인 · 장애 때는 Admin만 ID · 비밀번호로 비상 로그인');
    const url = page.getByLabel('IdP 주소');
    await url.fill('');
    await page.getByRole('button', { name: '인증 설정 저장' }).click();
    await expect(toast(page, 'SSO를 쓰려면 IdP 주소를 입력하세요')).toBeVisible();
    await expect(url).toBeFocused();
  });

  test('[BH-settings-080] 올바르게 저장 — ‘인증 방식을 저장했습니다 — ID · 비밀번호 + SSO(선택) · 감사 로그에 기록’ · 감사 ‘인증 방식 변경’ · 되돌리기', async ({ page, accountAuth, baseURL }) => {
    await open(page, accountAuth, '/settings#users');
    const seg = page.getByRole('group', { name: '인증 방식' });
    await seg.getByRole('button', { name: '+ SSO 선택' }).click();
    await page.getByLabel('SSO', { exact: true }).selectOption('saml');
    await page.getByLabel('IdP 주소').fill(mockIdpSsoEnv('saml').entryUrl);
    const [res] = await Promise.all([
      page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/auth/policy' && r.request().method() === 'PUT'),
      page.getByRole('button', { name: '인증 설정 저장' }).click(),
    ]);
    expect(res.status(), await res.text()).toBe(200);
    await expect(toast(page, '인증 방식을 저장했습니다 — ID · 비밀번호 + SSO(선택) · 감사 로그에 기록')).toBeVisible();
    const api = await apiAs(baseURL!, 'tadm');
    expect(await auditActs(api)).toContain('인증 방식 변경');
    await api.dispose();
    // 되돌리기(다음 시험 파일이 ID · 비밀번호 화면을 가정한다)
    await seg.getByRole('button', { name: 'ID · 비밀번호' }).click();
    await page.getByRole('button', { name: '인증 설정 저장' }).click();
    await expect(toast(page, '인증 방식을 저장했습니다 — ID · 비밀번호 · 감사 로그에 기록')).toBeVisible();
  });

  test('[BH-settings-076] 권한 — Admin이 아니면 인증 방식 · 메일 설정 API 403', async ({ baseURL }) => {
    const api = await apiAs(baseURL!, 'tmod');
    expect((await api.get('/api/v1/auth/policy')).status()).toBe(403);
    expect((await api.get('/api/v1/org/mail')).status()).toBe(403);
    expect((await api.post('/api/v1/org/mail/test', { headers: { 'idempotency-key': 'k-tmod-0001' } })).status()).toBe(403);
    await api.dispose();
  });

  // TP4304-06: 화면 — settings · users 권한을 지금 쓸 수 없으면(canNow) 기관 · 사용자 탭 자체가 없다(SettingsPage 탭 = 권한별).
  // 인증 방식 · SMTP 조작은 숨김이라 흐리게 + 이유로 보일 조작이 없다 — 그래도 흐리게 된 조작이 보이면 이유(title)가 있어야 한다.
  test('[BH-settings-076][BH-settings-030] 권한 — Admin이 아니면(tmod) 인증 방식 막대 · SMTP 칸 · [테스트 발송]이 화면에 없다', async ({ page, accountAuth }) => {
    for (const url of ['/settings#users', '/settings#org']) {
      await open(page, accountAuth, url, 'tmod');
      // 실제 권한 거절 경로(settings-org.spec.ts BH-settings-001과 같다) — 로그인 · 다른 오류 화면에서는 통과하지 않게(TP4304-R02)
      await expect(page).toHaveURL(/\/error\?code=403&need=Admin&what=/);
      const box = page.locator('#err');
      await expect(box.locator('.code')).toHaveText('403 · 권한 없음');
      await expect(box.getByRole('heading', { level: 1 })).toHaveText('이 화면을 볼 권한이 없습니다');
      await expect(page.getByRole('tab', { name: '기관' })).toHaveCount(0);
      await expect(page.getByRole('tab', { name: /사용자/ })).toHaveCount(0);
      await expect(page.getByRole('group', { name: '인증 방식' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: '인증 설정 저장' })).toHaveCount(0);
      await expect(page.getByLabel('SMTP 서버', { exact: true })).toHaveCount(0);
      await expect(page.getByLabel('발신 주소', { exact: true })).toHaveCount(0);
      await expect(page.getByRole('button', { name: '테스트 발송' })).toHaveCount(0);
      // 보이는 조작 중 흐리게 된 것은 이유(title)가 있어야 한다
      const dim = page.locator('#authbar [aria-disabled="true"], #st-pane-org [aria-disabled="true"]');
      for (const el of await dim.all()) await expect(el).toHaveAttribute('title', /.+/);
    }
  });
});
