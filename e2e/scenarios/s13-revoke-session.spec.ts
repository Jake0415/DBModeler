// S-13 권한 회수 · 사용 중지 → 열린 세션 종료(다른 창 · API 모두)(T-P1-13, 역할 시나리오 QA · 수정 1)
// 두 창: tadm(설정 › 사용자) ‖ tmod(외주 모델러, 열린 세션).
// 기대 근거: 목업 settings.html 702 · 707줄(역할 빼기 · 담당 줄이기 = 세션 회수) · 사용 중지 확인 문구 ‘열려 있는 세션은 바로 끝납니다’,
// 감사 행: settings.html 709줄(역할 변경 — 대상 ‘이름 (ID)’ · 내용 ‘역할 이전 → 이후’) · 719줄(계정 다시 사용) · 724줄(계정 사용 중지 — 사유),
// BH-_shell-059(회수 · 중지 → 다음 화면 열기에서 login.html?revoked=1) · BH-login-006(revoked 배너) · BH-login-013(중지 계정 로그인 거부),
// BH-_shell-029(dict.request 없으면 바구니 숨김) · 권한표(modeler = dict.request · model.edit · model.submit).
// 배정 단계로 미룬 칸: 회수된 모델러 권한의 API 거부(사전 신청 API — P2② · 모델 편집 · 확정 신청 API — P2④) — 지금은 그 API가 없어 /auth/me 의 can · 메뉴로 확인한다.
// 정리(TP113-03): 파일 시작 · 끝(afterAll)에 시나리오 DB를 시드로 다시 만든다(fixtures/scenario-db.ts). 앱 안 이동 시험은 시험마다 시드로 되돌린 뒤 시작한다.
import { expect, test, type Browser, type Page, type Request } from '@playwright/test';
import { readSeedState, resetScenarioBeforeAll, restoreSeed, seedState } from '../fixtures/scenario-db';
import { expect403Screen, expectApiError, loginWith, testPassword, waitPost } from './support';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
resetScenarioBeforeAll();

const MODELER_PERMS = ['dict.request', 'model.edit', 'model.submit'];
const REVOKED_BANNER = '계정 상태나 비밀번호가 바뀌어 로그아웃됐습니다. 다시 로그인하세요.';
/** 목업 settings.html 709 · 719 · 724줄 감사 대상 — `${u.name} (${u.id})` */
const TMOD_TARGET = '시험 모델러(외주) (tmod)';

async function meOf(page: Page) {
  const r = await page.request.get('/api/v1/auth/me');
  expect(r.status()).toBe(200);
  return (await r.json()) as { id: string; roles: string[]; can: string[] };
}

/** tadm: 설정 › 사용자에서 tmod 행을 고른다 */
async function openTmod(adm: Page) {
  await adm.goto('/settings#users');
  await adm.locator('#u-rows tr[data-u="tmod"]').click();
  await expect(adm.locator('#uf-save')).toHaveText('시험 모델러(외주) 저장');
}

async function saveTmod(adm: Page) {
  // 시드 시험 계정은 전화번호가 비어 있다 — 목업 양식은 전화번호가 필수(settings.html 사용자 양식 *)라 관리자가 채워 저장한다
  const phone = adm.locator('#uf-phone');
  if (!(await phone.inputValue())) await phone.fill('010-1234-5678');
  // 역할이 바뀌면 [저장]은 먼저 영향 띠를 보이고 [이대로 저장]에서 저장한다(목업 settings.html 538 ~ 548 ‘저장하면 이렇게 바뀝니다’ · pv-yes, T-P4-104)
  await adm.locator('#uf-save').click();
  await expect(adm.getByText('저장하면 이렇게 바뀝니다')).toBeVisible();
  const [res] = await Promise.all([
    adm.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/users/tmod' && r.request().method() === 'PATCH'),
    adm.locator('#pv-yes').click(),
  ]);
  expect(res.status()).toBe(200);
}

async function stopTmod(adm: Page, why: string) {
  await openTmod(adm);
  await adm.locator('#ua-stop').click();
  await adm.locator('#ua-why').fill(why);
  const [res] = await Promise.all([waitPost(adm, '/api/v1/users/tmod/stop'), adm.locator('#ua-yes').click()]);
  expect(res.status()).toBe(200);
}

type AuditRow = { act: string; target: string; why: string; result: string; actor: { id: string | null }; at: string };
type AuditFound = { want: { act: string; why: string | null }; row: AuditRow | undefined; seen: string };
/**
 * 관리자 감사 조회(GET /api/v1/audit/events — SC-58)에서 그 작업의 감사 행 — 내용(act)이 같고 since(작업 직전 시각) 뒤에 생긴 가장 최근 행.
 * 여기서는 단언하지 않는다 — 흐름 끝 시험이 한꺼번에 판정한다(감사 결함이 흐름의 뒤 단계를 건너뛰게 하지 않게).
 */
async function findAuditRow(adm: Page, act: string, why: string | null, since: string): Promise<AuditFound> {
  const r = await adm.request.get(`/api/v1/audit/events?q=${encodeURIComponent('tmod')}&limit=50`);
  expect(r.status(), '관리자 감사 조회').toBe(200);
  const { items } = (await r.json()) as { items: AuditRow[] };
  const fresh = items.filter((i) => Date.parse(i.at) >= Date.parse(since));
  return {
    want: { act, why },
    row: fresh.find((i) => i.act === act && i.target.includes('tmod')),
    seen: fresh.slice(0, 5).map((i) => `${i.act} | ${i.target} | ${i.why}`).join(' / ') || '(작업 뒤 새 행 없음)',
  };
}
/** DB 시각(UTC · 마이크로초)과 비교할 작업 직전 시각 — 1초 여유 */
const nowIso = () => new Date(Date.now() - 1000).toISOString();

/** 열린 tmod 창: API는 401 SESSION_REVOKED, 새 문서로 화면을 열면 로그인(revoked 배너)으로 */
async function expectSessionEndedOnApiAndNewDocument(mod: Page) {
  await expectApiError(await mod.request.get('/api/v1/auth/me'), 401, 'SESSION_REVOKED');
  await mod.goto('/approvals');
  await expect(mod).toHaveURL(/\/login\?.*revoked=1/);
  await expect(mod.locator('#lg-banner')).toHaveText(REVOKED_BANNER);
  await expect(mod.getByRole('navigation', { name: '주 메뉴' })).toHaveCount(0);
}

/** 두 창 — tmod(홈) · tadm(설정 › 사용자 tmod) */
async function openWindows(browser: Browser, baseURL: string | undefined) {
  const adm = await (await browser.newContext({ baseURL })).newPage();
  const mod = await (await browser.newContext({ baseURL })).newPage();
  expect((await loginWith(mod, 'tmod', testPassword())).status()).toBe(200);
  await expect(mod).toHaveURL('/');
  await expect(mod.getByRole('navigation', { name: '주 메뉴' })).toBeVisible();
  expect((await loginWith(adm, 'tadm', testPassword())).status()).toBe(200);
  await openTmod(adm);
  return { adm, mod };
}

test.describe('흐름: 회수 → 세션 종료 → 중지 → 되돌림', () => {
  test.describe.configure({ mode: 'serial' });
  let adm: Page; // tadm 창
  let mod: Page; // tmod 창
  const audits: AuditFound[] = []; // 단계에서 모은 감사 행 — 끝 시험에서 판정

  test.afterAll(async () => {
    await adm?.context().close();
    await mod?.context().close();
  });

  test('[S-13] 두 창 로그인: tmod는 모델러로 화면 · API를 쓰는 중, tadm은 설정 › 사용자', async ({ browser, baseURL }) => {
    ({ adm, mod } = await openWindows(browser, baseURL));
    await expect(mod.locator('#btn-basket')).toBeVisible();
    const m = await meOf(mod);
    expect(m.roles).toEqual(['modeler']);
    for (const p of MODELER_PERMS) expect(m.can).toContain(p);
    await expect(adm.locator('input[data-role="modeler"]')).toBeChecked();
  });

  test('[S-13] tadm이 tmod 역할을 빼고(조회만) 저장한다', async () => {
    const since = nowIso();
    await adm.locator('#uf-viewonly').check();
    await expect(adm.locator('input[data-role="modeler"]')).not.toBeChecked();
    await saveTmod(adm);
    await expect(adm.locator('#u-rows tr[data-u="tmod"]')).toContainText('조회만');
    audits.push(await findAuditRow(adm, '역할 변경', '역할 모델러 → 조회만', since));
  });

  test('[S-13][BH-login-006] 역할 회수 → tmod 열린 세션이 다음 요청에서 끝난다(API 401 · 새 화면 열기는 로그인 + 안내)', async () => {
    await expectSessionEndedOnApiAndNewDocument(mod);
  });

  test('[S-13][BH-_shell-029] 역할 회수만이면 다시 로그인은 되지만 회수된 메뉴 · 권한은 거부된다', async () => {
    const res = await loginWith(mod, 'tmod', testPassword());
    expect(res.status()).toBe(200);
    await expect(mod).toHaveURL('/');
    await expect(mod.getByRole('navigation', { name: '주 메뉴' })).toBeVisible();
    await expect(mod.locator('#btn-basket')).toHaveCount(0);
    const m = await meOf(mod);
    expect(m.roles).toEqual([]);
    for (const p of MODELER_PERMS) expect(m.can, `회수 뒤 can에 ${p}가 없어야 한다`).not.toContain(p);
    // 권한 없는 화면 · API는 여전히 거부 — 지금 역할 ‘조회만’
    await mod.goto('/settings');
    await expect403Screen(mod, '설정', 'Admin', []);
    await expectApiError(await mod.request.get('/api/v1/audit/events'), 403, 'FORBIDDEN');
  });

  test('[S-13] tadm이 tmod를 사용 중지한다(사유 필수)', async () => {
    await openTmod(adm);
    await adm.locator('#ua-stop').click();
    await expect(adm.locator('#ua-ask')).toContainText('열려 있는 세션은 바로 끝납니다');
    // 거부 경로: 사유 없이 중지 — 요청을 보내지 않고 사유 칸 오류
    let stopSent = false;
    const onReq = (r: { url(): string; method(): string }) => {
      if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/v1/users/tmod/stop') stopSent = true;
    };
    adm.on('request', onReq);
    await adm.locator('#ua-yes').click();
    await expect(adm.locator('#ua-whyerr')).toHaveText('사유를 입력하세요');
    await expect(adm.locator('#ua-why')).toBeFocused();
    adm.off('request', onReq);
    expect(stopSent, '사유 없이 중지 요청을 보내면 안 된다').toBe(false);
    expect((await meOf(mod)).id).toBe('tmod'); // 아직 세션이 살아 있다
    const since = nowIso();
    await adm.locator('#ua-why').fill('S-13 시험: 계약 종료');
    const [res] = await Promise.all([waitPost(adm, '/api/v1/users/tmod/stop'), adm.locator('#ua-yes').click()]);
    expect(res.status()).toBe(200);
    await expect(adm.locator('#ua-resume')).toBeVisible();
    // 관리자 자신의 세션은 그대로
    expect((await adm.request.get('/api/v1/users')).status()).toBe(200);
    audits.push(await findAuditRow(adm, '계정 사용 중지', 'S-13 시험: 계약 종료', since));
  });

  test('[S-13][BH-login-006] 사용 중지 → tmod 열린 세션이 다음 요청에서 끝난다(API 401 · 새 화면 열기는 로그인 + 안내)', async () => {
    await expectSessionEndedOnApiAndNewDocument(mod);
  });

  test('[S-13][BH-login-013] 사용 중지된 tmod의 다시 로그인은 거부된다(이유 문구 · API 401)', async () => {
    const res = await loginWith(mod, 'tmod', testPassword());
    expect(res.status()).toBe(401);
    expect(((await res.json()) as { code: string }).code).toBe('AUTH_ACCOUNT_STOPPED');
    await expect(mod).toHaveURL(/\/login/);
    await expect(mod.locator('#lg-err')).toHaveText('사용이 중지된 계정입니다. 관리자에게 문의하세요');
    expect((await mod.request.get('/api/v1/auth/me')).status()).toBe(401);
  });

  test('[S-13] 되돌림: tadm이 다시 사용 · 모델러 역할 복구', async () => {
    await openTmod(adm);
    const since = nowIso();
    const [res] = await Promise.all([waitPost(adm, '/api/v1/users/tmod/resume'), adm.locator('#ua-resume').click()]);
    expect(res.status()).toBe(200);
    await expect(adm.locator('#ua-stop')).toBeVisible();
    audits.push(await findAuditRow(adm, '계정 다시 사용', null, since));
    const since2 = nowIso();
    await adm.locator('input[data-role="modeler"]').check();
    await expect(adm.locator('#uf-viewonly')).not.toBeChecked();
    await saveTmod(adm);
    await expect(adm.locator('#u-rows tr[data-u="tmod"]')).toContainText('모델러');
    audits.push(await findAuditRow(adm, '역할 변경', '역할 조회만 → 모델러', since2));
  });

  test('[S-13] 되돌린 뒤 tmod는 정상 로그인 · 모델러 메뉴 · 권한이 돌아온다', async () => {
    const res = await loginWith(mod, 'tmod', testPassword());
    expect(res.status()).toBe(200);
    await expect(mod).toHaveURL('/');
    await expect(mod.locator('#btn-basket')).toBeVisible();
    const m = await meOf(mod);
    expect(m.roles).toEqual(['modeler']);
    for (const p of MODELER_PERMS) expect(m.can).toContain(p);
  });

  // 시험 계획 §1 T8 — 단계마다 감사 로그 행. 목업 settings.html 709줄(역할 변경 · 대상 ‘이름 (ID)’ · ‘역할 이전 → 이후’) · 724줄(계정 사용 중지 · 사유) · 719줄(계정 다시 사용)
  test('[S-13] 감사 로그: 역할 회수 · 사용 중지(사유) · 다시 사용 · 역할 복구가 관리자 감사 조회에 대상 tmod · 내용 · 사유로 남는다', async () => {
    expect(audits.map((a) => a.want.act)).toEqual(['역할 변경', '계정 사용 중지', '계정 다시 사용', '역할 변경']);
    for (const { want, row, seen } of audits) {
      const label = `감사 행 ‘${want.act}’${want.why ? ` · ‘${want.why}’` : ''} — 작업 뒤 조회된 행: ${seen}`;
      expect.soft(row, label).toBeTruthy();
      if (!row) continue;
      expect.soft(row.target, `${label} · 대상(목업 ‘이름 (ID)’)`).toBe(TMOD_TARGET);
      if (want.why !== null) expect.soft(row.why, `${label} · 내용 · 사유`).toBe(want.why);
      expect.soft(row.actor.id, `${label} · 사용자 = 작업한 관리자`).toBe('tadm');
      expect.soft(row.result, label).toBe('ok');
    }
  });
});

// 새로 고침 · 주소 입력(goto) 없이 앱 안 메뉴로 다른 화면을 여는 경로 — 목업은 화면을 열 때마다 세션을 확인한다(BH-_shell-059).
// 시험마다 시드로 되돌리고 두 창을 새로 연다(앞 시험의 실패 · 남은 상태와 무관하게).
test.describe('앱 안 이동: 회수 · 중지 직후 열린 창에서 메뉴 클릭', () => {
  let adm: Page | undefined;
  let mod: Page | undefined;
  test.beforeEach(async () => {
    await restoreSeed();
  });
  test.afterEach(async () => {
    await adm?.context().close();
    await mod?.context().close();
    adm = mod = undefined;
  });

  /** 열린 tmod 창(홈)에서 주 메뉴 ‘결재함’ 클릭 → 로그인(revoked=1) + 안내, 그 뒤 API도 401 */
  // TP113-01: 앱 안 이동(SPA 경로 이동)이어야 한다 — 클릭 뒤 주 프레임 문서 요청(navigation · document)이 없고,
  // 클릭 전에 창(window)에 둔 표식이 로그인 화면 도착 뒤에도 남아 있다(전체 페이지 이동 · 문서 진입 가드면 표식이 사라진다).
  async function expectMenuClickEndsSession(m: Page) {
    const docs: string[] = [];
    const onRequest = (r: Request) => {
      if (r.isNavigationRequest() && r.resourceType() === 'document' && r.frame() === m.mainFrame()) docs.push(r.url());
    };
    await m.evaluate(() => ((globalThis as { __tp113Mark?: string }).__tp113Mark = 'spa'));
    m.on('request', onRequest);
    await m.getByRole('navigation', { name: '주 메뉴' }).getByRole('link', { name: '결재함', exact: true }).click();
    await expect(m, '메뉴 클릭(새로 고침 · goto 없음) 뒤 login?revoked=1').toHaveURL(/\/login\?.*revoked=1/);
    m.off('request', onRequest);
    expect(docs, '메뉴 클릭 뒤 주 프레임 문서 요청(전체 페이지 이동)이 없어야 한다 — 앱 안 이동').toEqual([]);
    expect(await m.evaluate(() => (globalThis as { __tp113Mark?: string }).__tp113Mark), '클릭 전 창 표식이 로그인 화면에서도 남아 있다(같은 문서)').toBe('spa');
    await expect(m.locator('#lg-banner')).toHaveText(REVOKED_BANNER);
    await expect(m.getByRole('navigation', { name: '주 메뉴' })).toHaveCount(0);
    await expectApiError(await m.request.get('/api/v1/auth/me'), 401, 'SESSION_REVOKED');
  }

  test('[S-13][BH-_shell-059] 역할 회수 직후 열린 창에서 메뉴로 다른 화면을 열면(새로 고침 없이) 로그인 + 안내로 이동한다', async ({ browser, baseURL }) => {
    ({ adm, mod } = await openWindows(browser, baseURL));
    await adm.locator('#uf-viewonly').check();
    await saveTmod(adm);
    await expectMenuClickEndsSession(mod);
  });

  test('[S-13][BH-_shell-059] 사용 중지 직후 열린 창에서 메뉴로 다른 화면을 열면(새로 고침 없이) 로그인 + 안내로 이동한다', async ({ browser, baseURL }) => {
    ({ adm, mod } = await openWindows(browser, baseURL));
    await stopTmod(adm, 'S-13 시험: 앱 안 이동');
    await expectMenuClickEndsSession(mod);
  });
});

// 종료 정리(TP113-03): afterAll 과 같은 정리 함수로 되돌리고, 다음 파일이 받을 tmod 상태가 시드와 같은지 본다(afterAll 은 따로 스스로 확인한다).
test('[S-13] 종료 정리: tmod를 중지 · 회수한 상태에서 시드로 되돌리면 활성 · 모델러 · 계정 지문이 시작 때와 같다(다음 파일이 받는 상태)', async ({ browser, baseURL }) => {
  // DB 초기화(TEMPLATE 복제)를 두 번 한다 — 한 번에 15 ~ 30초(관문 · 동시 작업 부하)라 기본 30초로는 도중에 끊기고,
  // 끊긴 초기화가 afterAll 초기화와 겹쳐 DB 복제가 충돌한다(G6S1 관문 실패 원인). 단언은 그대로
  test.setTimeout(180_000);
  // 앞 시험(앱 안 이동 — tmod 중지로 끝남)의 남은 상태와 무관하게 시드에서 시작한다
  await restoreSeed();
  const { adm, mod } = await openWindows(browser, baseURL);
  try {
    await adm.locator('#uf-viewonly').check();
    await saveTmod(adm);
    await stopTmod(adm, 'S-13 시험: 정리 확인');
  } finally {
    await adm.context().close();
    await mod.context().close();
  }
  const dirty = await readSeedState();
  expect(dirty.accounts.tmod).toMatchObject({ status: 'stopped', roles: [] });
  expect(dirty.fingerprint).not.toBe(seedState().fingerprint);
  const clean = await restoreSeed();
  expect(clean.fingerprint).toBe(seedState().fingerprint);
  expect(clean.accounts.tmod).toEqual({ id: 'tmod', status: 'active', pwTemp: false, roles: ['modeler'] });
  // 되돌린 tmod는 시드 비밀번호로 로그인 · 모델러
  const page = await (await browser.newContext({ baseURL })).newPage();
  try {
    expect((await loginWith(page, 'tmod', testPassword())).status()).toBe(200);
    expect((await meOf(page)).roles).toEqual(['modeler']);
  } finally {
    await page.context().close();
  }
});
