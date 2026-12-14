// ③ E2E — 모의 IdP SSO 로그인 성공 · 거절(T-P4-307). 실제 브라우저 · 실제 API · 모의 IdP(infra/dev/compose.sso-mail.yml — T-P4-306).
// 기대 근거: behaviors/login.json BH-login-004 · 022 · 023(목업 login.html 58 · 67 · 89줄), 설계 docs/arch/02-dev-setup.md ‘SSO · 메일 시험 도구’ 표
// (거절 사례 → 우리 쪽 원인 SsoFailReason), 계약 auth-sso(실패 → 감사 ‘SSO 로그인 실패’(원인 · 오류 ID) · 로그인 화면 ?fail=1|stopped|expired&err=오류 ID).
// - 실행 환경: API 프로세스에 모의 IdP 값(NODE_EXTRA_CA_CERTS · NEODB_SECRETS_DIR · NEODB_SSO_*) — e2e/fixtures/mock-idp.ts mockIdpSsoEnv('saml'),
//   Windows에서는 비밀 폴더 · 인증서 경로를 드라이브 없는 POSIX 절대 경로(/Users/…)로 준다(domain secretRefScope는 POSIX 경로만 받는다).
// - 자료: SSO 계정 tsso1은 등록 API로 만든다(DB insert 없음). 계정 인증 칸(auth = sso)만 p4-304 BH-login-022처럼 그 행 한 줄 UPDATE(계정 인증을 바꾸는 API가 없다).
//   파일 시작 · 끝에 DB를 시드 TEMPLATE으로(resetScenarioBeforeAll) — 인증 방식 · 계정은 파일 끝에 되돌아간다.
// - 각 거절은 화면(배너 · 문구 · 오류 ID)과 API(감사 행의 원인 · 같은 오류 ID · 결과 denied, 세션 없음)를 함께 단언한다.
import { expect, request, type APIRequestContext, type Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { mockIdpNext, mockIdpReset, mockIdpSsoEnv, type MockIdpFault, type MockIdpUserKey } from '../fixtures/mock-idp';
import { apiLoginAs, auditItems, makeUser, setAuthMode, shiftRow } from '../fixtures/p4-307-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

// ignoreHTTPSErrors: 브라우저는 모의 IdP의 시험 전용 CA를 모른다(e2e/fixtures/mock-idp.ts 사용 예)
test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1600, height: 1000 }, ignoreHTTPSErrors: true });
resetScenarioBeforeAll();

const SSO_FAIL = 'SSO 인증에 실패했습니다. 다시 시도하거나 기관 IT 지원(내선 1234)에 문의하세요.';
const SP = mockIdpSsoEnv('saml').NEODB_SSO_SP_ENTITY_ID;
/**
 * SSO 계정 — 모의 IdP의 SSO 사용자(tsso1, 안 되면 tsso2). 한 시험이 실패해 작업자가 다시 뜨면 파일 초기화(DB 되돌리기) 뒤 beforeAll이 다시 돈다.
 * 그때 api 프로세스는 메모리에 그 사람의 옛 sess_rev(비밀번호 변경으로 오른 값)를 들고 있어 같은 ID로 다시 만든 계정(rev 0)의 세션을 회수된 것으로 본다
 * (실행 중인 api 아래에서 DB를 되돌린 시험 환경에서만 — 운영에서는 DB가 되돌아가지 않는다). 그래서 다시 돌 때는 다른 모의 사용자로 나머지 행을 판정한다.
 */
let SSO_USER: 'tsso1' | 'tsso2' = 'tsso1';

let admin: APIRequestContext;

test.beforeAll(async ({ baseURL }) => {
  test.setTimeout(120_000);
  admin = await apiLoginAs(baseURL!, 'tadm');
  let made = false;
  for (const id of ['tsso1', 'tsso2'] as const) {
    try {
      await makeUser(baseURL!, admin, { id, name: `SSO 시험 사용자 ${id.slice(-1)}`, roles: ['modeler'] }, { setPassword: true });
      SSO_USER = id;
      made = true;
      break;
    } catch (e) {
      console.warn(`SSO 계정 ${id} 준비 실패 — 다음 모의 사용자로: ${(e as Error).message.slice(0, 200)}`);
    }
  }
  expect(made, 'SSO 계정 준비(tsso1 · tsso2)').toBe(true);
  await shiftRow(`UPDATE iam.users SET auth = 'sso' WHERE id = $1`, [SSO_USER]);
  await setAuthMode(admin, 'both');
  await mockIdpReset();
});
test.afterAll(async () => {
  await admin?.dispose();
});

async function openLogin(page: Page, path = '/login'): Promise<void> {
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1, name: '로그인' })).toBeVisible();
}
/** [사내 SSO로 로그인] → 모의 IdP(다음 한 번 = user · fault) → ACS → 돌아온 화면 주소 */
async function ssoRound(page: Page, user: MockIdpUserKey, fault: MockIdpFault, from = '/login?from=%2Fdictionary'): Promise<URL> {
  await mockIdpNext({ user, fault, proto: 'saml', key: SP });
  await openLogin(page, from);
  await page.getByRole('button', { name: /사내 SSO로 로그인/ }).click();
  await page.waitForURL((u) => u.pathname === '/dictionary' || (u.pathname === '/login' && u.searchParams.has('fail')), { timeout: 30_000 });
  return new URL(page.url());
}
/** 브라우저 세션이 없다(로그인 안 됨) */
async function expectNoSession(page: Page): Promise<void> {
  const me = await page.request.get('/api/v1/auth/me');
  expect(me.status(), '로그인되지 않음(/auth/me)').toBe(401);
}
/** 사용자 잠금 상태 — 관리자 API(GET /users/:id)의 상태 · 잠금 시각 · 실패 횟수 */
async function userLock(id: string): Promise<{ status: string; lockUntil: string | null; fails: number }> {
  const r = await admin.get(`/api/v1/users/${id}`);
  expect(r.status(), `사용자 ${id} 읽기 ${r.status()}`).toBe(200);
  const b = (await r.json()) as { status: string; lockUntil: string | null; fails: number };
  return { status: b.status, lockUntil: b.lockUntil, fails: b.fails };
}
/** 감사 ‘SSO 로그인 실패’ — 원인 · 화면과 같은 오류 ID · 결과 denied */
async function expectFailAudit(reason: string, errId: string): Promise<void> {
  const hit = (await auditItems(admin)).find((x) => x.act === 'SSO 로그인 실패' && String(x.why ?? '').includes(errId));
  expect(hit, `감사 ‘SSO 로그인 실패’(오류 ID ${errId})`).toBeTruthy();
  expect(hit!.why).toBe(`${reason} · 오류 ID ${errId}`);
  expect(hit!.result).toBe('denied');
}

test.describe('SSO 로그인 성공', () => {
  test('[BH-login-022] 모의 IdP 정상 응답 — IdP가 확인한 계정으로 로그인(로컬 비밀번호 잠금 상태여도) · 로컬 잠금은 그대로 · 돌아갈 화면 · 감사 ‘SSO 로그인’(처음 연결 → 다음부터 연결 그대로) · 같은 단언 재생은 거절', async ({ page, baseURL }) => {
    test.setTimeout(180_000);
    // 0) 로컬 잠금 만들기(TP4307-02) — 비밀번호 5회 실패(로그인 API, DB insert 없음). 실패 기록은 ID · 비밀번호 계정에만 쌓이므로
    //    잠그는 동안만 인증 칸을 local로(같은 한 줄 UPDATE — beforeAll), 잠근 뒤 sso로 되돌린다.
    await shiftRow(`UPDATE iam.users SET auth = 'local' WHERE id = $1 AND auth = 'sso'`, [SSO_USER]);
    try {
      const anon = await request.newContext({ baseURL, extraHTTPHeaders: { origin: baseURL! } });
      try {
        for (let i = 0; i < 5; i++) {
          const r = await anon.post('/api/v1/auth/login', { data: { id: SSO_USER, password: `wrong-${i}-Password!` } });
          expect(r.status(), `틀린 비밀번호 ${i + 1}회`).toBeGreaterThanOrEqual(400);
        }
      } finally {
        await anon.dispose();
      }
    } finally {
      await shiftRow(`UPDATE iam.users SET auth = 'sso' WHERE id = $1 AND auth = 'local'`, [SSO_USER]);
    }
    const before = await userLock(SSO_USER);
    expect(before.status, '잠금 만든 뒤 — 로컬 잠금').toBe('locked');
    expect(before.lockUntil, '잠금 시각 있음').not.toBeNull();
    expect(new Date(before.lockUntil!).getTime(), '잠금 시각이 지금보다 뒤').toBeGreaterThan(Date.now());

    // 1) 첫 로그인 — 발급자 + 불변 식별자로 연결(처음 연결). 로컬 잠금은 SSO 로그인을 막지 않는다
    const u1 = await ssoRound(page, SSO_USER, 'none');
    expect(u1.pathname, `돌아온 화면 ${u1.href}`).toBe('/dictionary');
    await expect(page.locator('main').getByRole('heading', { level: 1, name: '표준 사전' })).toBeVisible({ timeout: 15_000 });
    const me = await page.request.get('/api/v1/auth/me');
    expect(me.status()).toBe(200);
    expect(((await me.json()) as { id: string }).id, 'IdP가 확인한 계정').toBe(SSO_USER);
    // 로컬 잠금은 그대로 — SSO 성공 전후 상태 · 잠금 시각 · 실패 횟수가 같다(SSO 성공이 잠금을 풀지 않는다)
    const after = await userLock(SSO_USER);
    expect(after, 'SSO 로그인 뒤에도 로컬 잠금 그대로(상태 · 잠금 시각 · 실패 횟수)').toEqual(before);
    const ok1 = (await auditItems(admin)).filter((x) => x.act === 'SSO 로그인' && String(x.target ?? '').includes(`(${SSO_USER})`));
    expect(ok1.length, '감사 ‘SSO 로그인’ 1건').toBe(1);
    expect(ok1[0].why).toBe('처음 연결');
    expect(ok1[0].result).toBe('ok');

    // 2) 로그아웃 → 다시 SSO — 이미 연결된 계정(처음 연결 아님)
    expect((await page.request.post('/api/v1/auth/logout', { headers: { origin: new URL(page.url()).origin } })).status()).toBeLessThan(300);
    await expectNoSession(page);
    const u2 = await ssoRound(page, SSO_USER, 'none');
    expect(u2.pathname).toBe('/dictionary');
    const ok2 = (await auditItems(admin)).filter((x) => x.act === 'SSO 로그인' && String(x.target ?? '').includes(`(${SSO_USER})`));
    expect(ok2.length, '감사 ‘SSO 로그인’ 2건').toBe(2);
    expect(ok2[0].why, '두 번째는 연결 그대로').toBe('');

    // 3) 직전 정상 응답의 단언을 이번 흐름에 다시 씀(replay) → 거절 · 세션 없음
    expect((await page.request.post('/api/v1/auth/logout', { headers: { origin: new URL(page.url()).origin } })).status()).toBeLessThan(300);
    const u3 = await ssoRound(page, SSO_USER, 'replay');
    expect(u3.searchParams.get('fail')).toBe('1');
    const err = u3.searchParams.get('err')!;
    await expect(page.locator('#lg-banner .banner.danger')).toHaveText(`${SSO_FAIL} 오류 ID ${err}`);
    await expectNoSession(page);
    await expectFailAudit('replay', err);
  });
});

test.describe('SSO 거절 — 응답 검증', () => {
  // 거절 사례 → 우리 쪽 원인(docs/arch/02-dev-setup.md 표)
  const CASES: ReadonlyArray<[MockIdpFault, string, string]> = [
    ['bad_signature', 'signature', '서명 뒤 NameID를 바꿈'],
    ['unsigned', 'signature', '서명 없음'],
    ['expired', 'assertion_expired', '단언 NotOnOrAfter 지남'],
    ['wrong_audience', 'audience', 'Audience 다름'],
    ['wrong_issuer', 'issuer', 'Issuer 다름'],
    ['in_response_to_mismatch', 'in_response_to', '요청과 다른 InResponseTo'],
    ['idp_error', 'idp_error', 'IdP가 오류(AuthnFailed)로 돌려보냄'],
  ];
  for (const [fault, reason, what] of CASES) {
    test(`[BH-login-004] ${fault}(${what}) — 빨간 배너 + 오류 ID · 세션 없음 · 감사 ‘SSO 로그인 실패’(${reason} · 같은 오류 ID)`, async ({ page }) => {
      const u = await ssoRound(page, SSO_USER, fault);
      expect(u.pathname, `거절이면 로그인 화면으로 — ${u.href}`).toBe('/login');
      expect(u.searchParams.get('fail')).toBe('1');
      const err = u.searchParams.get('err') ?? '';
      expect(err, '오류 ID 모양').toMatch(/^E-\d{8}-[0-9A-Za-z]+$/);
      const ban = page.locator('#lg-banner .banner.danger');
      await expect(ban).toHaveText(`${SSO_FAIL} 오류 ID ${err}`);
      await expect(ban.locator('.mono.caption')).toHaveText(`오류 ID ${err}`);
      await expectNoSession(page);
      await expectFailAudit(reason, err);
    });
  }
});

/**
 * 시드의 tstop(중지) · texp(기한 지남)은 ID · 비밀번호 계정이라 SSO로 오면 상태보다 먼저 local_account(자동 연결 안 함)로 거절된다(아래 마지막 시험).
 * 계정 상태 문구를 보려면 그 계정을 잠시 SSO 계정으로 — 인증 칸 한 줄 UPDATE(p4-304 BH-login-022 선례), 시험 끝에 local로 되돌린다(파일 끝 DB 되돌리기와 별개).
 */
async function asSsoAccount(id: 'tstop' | 'texp', body: () => Promise<void>): Promise<void> {
  await shiftRow(`UPDATE iam.users SET auth = 'sso' WHERE id = $1 AND auth = 'local'`, [id]);
  try {
    await body();
  } finally {
    await shiftRow(`UPDATE iam.users SET auth = 'local' WHERE id = $1 AND auth = 'sso'`, [id]);
  }
}

test.describe('SSO 거절 — 계정', () => {
  test('[BH-login-023] IdP가 확인한 SSO 계정이 사용 중지(tstop) — ‘사용이 중지된 계정입니다. 관리자에게 문의하세요’ · 세션 없음 · 감사 stopped', async ({ page }) => {
    await asSsoAccount('tstop', async () => {
      const u = await ssoRound(page, 'tstop', 'none');
      expect(u.searchParams.get('fail'), u.href).toBe('stopped');
      const shown = page.getByRole('alert').filter({ hasText: '사용이 중지된 계정입니다. 관리자에게 문의하세요' });
      await expect(shown).toHaveCount(1);
      await expect(shown).toBeVisible();
      await expectNoSession(page);
      await expectFailAudit('stopped', u.searchParams.get('err')!);
    });
  });

  // 행 태그 없음 — BH-login-004는 fail=1 빨간 배너 + 오류 ID(위 ‘응답 검증’ · 아래 마지막 시험이 덮는다), 기한 지남(fail=expired) 문구는 login.json에 행이 없다(TP4307-01)
  test('IdP가 확인한 SSO 계정의 사용 기한이 지남(texp) — 기한 지남 문구 · 세션 없음 · 감사 account_expired', async ({ page }) => {
    await asSsoAccount('texp', async () => {
      const u = await ssoRound(page, 'texp', 'none');
      expect(u.searchParams.get('fail'), u.href).toBe('expired');
      const shown = page.getByRole('alert').filter({ hasText: '사용 기한이 지난 계정입니다. 사업 담당자나 관리자에게 기한 연장을 요청하세요' });
      await expect(shown).toHaveCount(1);
      await expect(shown).toBeVisible();
      await expectNoSession(page);
      await expectFailAudit('account_expired', u.searchParams.get('err')!);
    });
  });

  test('[BH-login-004] 우리 쪽 계정 없음(nobody) · ID · 비밀번호 계정(tadm · tstop — 자동 연결 안 함, 상태보다 먼저) — 빨간 배너 + 오류 ID · 감사 unlinked · local_account', async ({ page }) => {
    for (const [user, reason] of [['nobody', 'unlinked'], ['tadm', 'local_account'], ['tstop', 'local_account']] as const) {
      const u = await ssoRound(page, user, 'none');
      expect(u.searchParams.get('fail'), `${user} ${u.href}`).toBe('1');
      const err = u.searchParams.get('err')!;
      await expect(page.locator('#lg-banner .banner.danger')).toHaveText(`${SSO_FAIL} 오류 ID ${err}`);
      await expectNoSession(page);
      await expectFailAudit(reason, err);
    }
  });
});
