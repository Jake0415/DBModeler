// 표준 맞추기 E2E(T-P2-504) — SC-34 /standardize, 실제 API.
// 기대: docs/ux/mockups/standardize.html(머리 28 ~ 34 · 조회 전용 303 ~ 304 · 가져오기 띠 42 ~ 44 · 칩 292) + docs/impl/trace/behaviors/standardize.json 문장.
// - 시드에는 시스템이 없다 — 파일 시작에 tadm이 API로 시스템 ERP · RQMS와 업무 영역을 하나씩 만든다(DB 직접 삽입 없음).
// - 목록 · 미리보기 · 적용(stdAlign*)은 T-P2-503b가 서버에 만든다. 그 전(목록 주소가 404)이면 목록이 필요한 사례는 ‘실행하지 않음’(skip — 통과로 세지 않음).
//   적용 E2E는 503c(collab bulk) 병합 뒤에만 의미가 있다(S-16 전체는 505).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { expect, request, type APIRequestContext, type Page } from '@playwright/test';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { test } from '../fixtures/account-auth';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial' });

resetScenarioBeforeAll();

const ROOT = resolve(__dirname, '../..');
const ENV = parseEnv(readFileSync(resolve(ROOT, '.env'), 'utf8'));
const BASE = `http://localhost:${process.env.WEB_PORT || ENV.WEB_PORT || 5173}`;
let erpArea = '';
let rqmsArea = '';
let hasStdApi = false;
const NO_API = 'T-P2-503b(stdAlign*) 미병합 — 목록 API가 없어 실행하지 않음';

async function apiAs(id: string): Promise<APIRequestContext> {
  const ctx = await request.newContext({ baseURL: BASE, extraHTTPHeaders: { origin: BASE } });
  const r = await ctx.post('/api/v1/auth/login', { data: { id, password: ENV.TEST_PASSWORD } });
  expect(r.status(), `${id} 로그인`).toBe(200);
  return ctx;
}
const idem = () => ({ 'idempotency-key': `e2e504-${Date.now()}-${Math.random().toString(36).slice(2)}` });

test.beforeAll('시스템 · 업무 영역 만들기 · 목록 API 확인', async () => {
  test.setTimeout(120_000);
  const adm = await apiAs('tadm');
  for (const [code, name] of [
    ['ERP', '통합ERP'],
    ['RQMS', '요구사항관리'],
  ] as const) {
    const r = await adm.post('/api/v1/systems', { data: { code, name, dbms: 'Oracle', dbmsVersion: '19c', schema: code }, headers: idem() });
    expect(r.status(), await r.text()).toBe(201);
  }
  const a1 = await adm.post('/api/v1/systems/ERP/areas', { data: { name: '인사관리', description: '' }, headers: idem() });
  expect(a1.status(), await a1.text()).toBe(201);
  erpArea = ((await a1.json()) as { id: string }).id;
  const a2 = await adm.post('/api/v1/systems/RQMS/areas', { data: { name: '요구사항', description: '' }, headers: idem() });
  expect(a2.status(), await a2.text()).toBe(201);
  rqmsArea = ((await a2.json()) as { id: string }).id;
  await adm.dispose();
  const mod = await apiAs('tmod');
  const l = await mod.get(`/api/v1/areas/${erpArea}/versions/1/std-align`);
  hasStdApi = l.status() === 200;
  await mod.dispose();
});

async function open(page: Page, auth: { login: (a: (typeof TEST_ACCOUNTS)[number]) => Promise<unknown> }, id: string, url: string) {
  const account = TEST_ACCOUNTS.find((a) => a.id === id);
  if (!account) throw new Error(`시험 계정 없음: ${id}`);
  await auth.login(account);
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto(url);
}

test('[SC-34][BH-standardize-001][BH-standardize-002] tmod — 경로(시스템 / 영역) · 제목 · 영역 메뉴 ‘표준 맞추기’ 눌림', async ({ page, accountAuth }) => {
  await open(page, accountAuth, 'tmod', `/standardize?area=${erpArea}`);
  await expect(page.locator('h1')).toHaveText('표준 맞추기');
  await expect(page.locator('#crumb-sys')).toHaveText('통합ERP');
  await expect(page.locator('#crumb-area')).toHaveText('인사관리');
  await expect(page.getByRole('link', { name: '표준 맞추기', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('#ro-band')).toHaveCount(0);
});

test('[BH-standardize-046] tview(역할 없음) — 조회 전용 띠 · 일괄 막대 없음', async ({ page, accountAuth }) => {
  await open(page, accountAuth, 'tview', `/standardize?area=${erpArea}`);
  await expect(page.locator('#ro-band')).toContainText('조회 전용 — 표준 맞추기는 모델러 역할만 할 수 있습니다.');
  await expect(page.locator('#ro-band').getByRole('link', { name: '모델로' })).toHaveAttribute('href', `/model?area=${erpArea}`);
  await expect(page.locator('#sd-bar')).toHaveCount(0);
});

test('[BH-standardize-047] tmodin(담당 밖 시스템) — ‘내 담당 시스템에 요구사항관리가 없어’ + 추가 요청 링크', async ({ page, accountAuth }) => {
  await open(page, accountAuth, 'tmodin', `/standardize?area=${rqmsArea}`);
  await expect(page.locator('#ro-band')).toContainText('내 담당 시스템에 요구사항관리가 없어 조회만 할 수 있습니다.');
  await expect(page.getByRole('link', { name: '담당 시스템 추가 요청' })).toHaveAttribute('href', /\/mypage\?req=sys&sys=/);
});

test('[SC-34] tmod(외주 · 범위 밖 영역) — 403 화면', async ({ page, accountAuth }) => {
  await open(page, accountAuth, 'tmod', `/standardize?area=${rqmsArea}`);
  await page.waitForURL(/\/error\?code=403/);
});

test('[BH-standardize-006][BH-import-excel-074] 가져오기 완료 주소(&from=import&imp=) — 경로가 열리고 가져오기 띠', async ({ page, accountAuth }) => {
  await open(page, accountAuth, 'tmod', `/standardize?area=${erpArea}&from=import&imp=3e9f5d41-9a4c-4c6d-8d84-5ca04f2a7e43`);
  await expect(page.locator('h1')).toHaveText('표준 맞추기');
  await expect(page.locator('#from-import-t')).toContainText('가져오기가 끝나 열었습니다.');
});

test('[BH-standardize-018][BH-standardize-017] 목록 — 칩 열 개 · 빈 영역 문구(또는 판정 만드는 중)', async ({ page, accountAuth }) => {
  test.skip(!hasStdApi, NO_API);
  await open(page, accountAuth, 'tmod', `/standardize?area=${erpArea}`);
  await expect(page.locator('#chips .chip')).toHaveCount(10);
  await expect(page.locator('#rows')).toContainText(/이 업무 영역에 분석할 속성이 없습니다\.|판정을 만드는 중입니다/);
});
