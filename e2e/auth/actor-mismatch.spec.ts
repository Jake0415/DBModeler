import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { expect } from '@playwright/test';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { test } from '../fixtures/account-auth';
import { RESET_HOOK_TIMEOUT_MS, readSeedState, resetScenarioBeforeAll, seedState } from '../fixtures/scenario-db';

// TP3037-R1-01(T-P3-037 수정 2): 가드가 회귀해 비밀번호가 실제로 바뀌면 API로 되돌려도 해시 · 변경 시각 · 세션 리비전이 남아 시드 지문이 달라진다 —
// 그래서 시드 복원 절차(파일 시작 · 끝 TEMPLATE에서 다시 만들기 + 지문 비교)로 격리한다.
// TP3037-R2-01(수정 3): 시험 본문에서는 복원하지 않는다 — 본문 시간 제한을 넘긴 복원이 종료 정리의 복원과 같은 DB DROP/CREATE로 겹칠 수 있다.
//   본문은 실패 경로에 들어갔다는 표시만 남기고, 복원 + 지문 비교는 종료 정리(afterAll — resetScenarioBeforeAll이 등록) 한 곳에서 한 번만 한다:
//   시작 초기화가 아직 돌면 끝날 때까지 기다린 뒤(startWork) restoreSeed() → 시작 지문과 다르면 던짐. 그 훅의 시간 제한 = RESET_HOOK_TIMEOUT_MS × 3(540초) > 복원 실측 32 ~ 40초.
//   지문 읽기를 감싸 실패 경로 뒤 종료 정리가 읽은 지문을 로그로 남긴다(증거 — 읽기만, DB를 바꾸지 않음).
let failedPath = false;
resetScenarioBeforeAll({
  timeoutMs: RESET_HOOK_TIMEOUT_MS,
  read: async (url) => {
    const s = await readSeedState(url);
    if (failedPath) console.log(`[TP3037-R2-01] 종료 정리 지문 읽기 — ${s.fingerprint} / 시작 지문 ${seedState().fingerprint}`);
    return s;
  },
});

// 쓰기 요청 행위자 확인(F-721 · D-077 · T-P3-003) — 두 탭 E2E.
// 탭 A가 계정 A로 로그인해 있는 동안 같은 브라우저의 세션 쿠키가 계정 B로 바뀐 뒤(다른 컨텍스트에서 B로 로그인해 쿠키를 옮김),
// A가 쓰기를 보내면 서버가 409 SESSION_ACTOR_MISMATCH로 거절하고(쓰기 안 됨) 화면은 /auth/me를 다시 확인해 첫 화면 · 바뀐 계정 안내로 간다.
const A = TEST_ACCOUNTS.find((a) => a.id === 'tmodin')!;
const B = TEST_ACCOUNTS.find((a) => a.id === 'tda')!;

// T-P3-001 · 002 · 003 병합 뒤 해제(T-P3-037) — 서버 전역 가드 + 화면 계정 바뀜 처리.
test('[F-721] 탭 A 로그인 뒤 쿠키가 계정 B로 바뀌면 A의 쓰기는 거절되고 첫 화면 · 바뀐 계정 안내', async ({ accountAuth, page, browser, baseURL }) => {
  expect((await accountAuth.login(A)).status()).toBe(200);
  await page.goto('/mypage#security');
  await expect(page.getByLabel('지금 비밀번호', { exact: true })).toBeVisible();

  // 다른 컨텍스트에서 B로 로그인 → 그 세션 쿠키를 A의 브라우저로 옮긴다(같은 브라우저 다른 탭에서 B로 로그인한 것과 같은 상태)
  const password = parseEnv(readFileSync(resolve(__dirname, '../../.env'), 'utf8')).TEST_PASSWORD;
  if (!password) throw new Error('.env에 TEST_PASSWORD가 필요합니다.');
  const other = await browser.newContext({ baseURL });
  try {
    const p2 = await other.newPage();
    await p2.goto('/login');
    await p2.getByLabel('ID', { exact: true }).fill(B.id);
    await p2.getByLabel('비밀번호', { exact: true }).fill(password);
    await Promise.all([
      p2.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/auth/login' && r.status() === 200),
      p2.getByRole('button', { name: '로그인', exact: true }).click(),
    ]);
    await page.context().addCookies(await other.cookies());
  } finally {
    await other.close();
  }

  // 탭 A(아직 A로 알고 있음)에서 쓰기 — 헤더는 A, 쿠키는 B.
  // 가드가 없으면 실제로 바뀌는 입력(TP3037-01): 지금 비밀번호는 A · B 둘 다 맞는 값(시험 계정 공통 비밀번호), 새 비밀번호는 규칙을 지키는 값
  const fresh = 'Fresh!pw2y9';
  await page.getByLabel('지금 비밀번호', { exact: true }).fill(password);
  await page.getByLabel('새 비밀번호', { exact: true }).fill(fresh);
  await page.getByLabel('새 비밀번호 확인', { exact: true }).fill(fresh);
  const check = await browser.newContext({ baseURL });
  const loginStatus = async (id: string, pw: string) => (await check.request.post('/api/v1/auth/login', { data: { id, password: pw } })).status();
  let verified = false;
  try {
    const [res] = await Promise.all([
      page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/auth/password' && r.request().method() === 'POST'),
      page.getByRole('button', { name: '비밀번호 변경', exact: true }).click(),
    ]);
    expect(res.status()).toBe(409);
    expect(((await res.json()) as { code: string }).code).toBe('SESSION_ACTOR_MISMATCH');
    expect(res.request().headers()['x-neodb-actor']).toBe(A.id);

    // 계정 바뀜 처리 — 첫 화면 + 바뀐 계정 안내(‘다른 탭’ 표현 없음)
    await expect(page).toHaveURL('/');
    const notice = page.getByRole('alert').filter({ hasText: '로그인한 계정이 바뀌었습니다' });
    await expect(notice).toContainText(`${B.name} · ${B.id}`);
    await expect(notice).not.toContainText('다른 탭');

    // 쓰기 안 됨(F-721) — 쿠키 주인 B도 헤더의 A도 비밀번호가 그대로: 새 비밀번호는 실패, 옛 비밀번호는 성공(실패 횟수는 성공 로그인이 되돌린다)
    for (const acc of [B, A]) {
      expect(await loginStatus(acc.id, fresh), `${acc.id} 새 비밀번호`).toBe(401);
      expect(await loginStatus(acc.id, password), `${acc.id} 옛 비밀번호`).toBe(200);
    }
    verified = true;
  } finally {
    await check.close();
    // 실패 경로 격리(TP3037-R1-01 · R2-01) — 단언이 하나라도 실패했으면(비밀번호 · 실패 횟수 · 세션이 바뀌었을 수 있음) 표시만 남긴다.
    // 시드 TEMPLATE에서 다시 만들기 + 시작 지문 비교는 종료 정리(afterAll)가 한 번 한다(위 설명).
    if (!verified) {
      failedPath = true;
      console.log('[TP3037-R2-01] 실패 경로 — 복원 · 지문 비교는 종료 정리(afterAll) 한 번에서');
    }
  }
});
