import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { expect, type Browser, type BrowserContext, type Locator, type Page, type Response, type TestInfo } from '@playwright/test';
import { TEST_ACCOUNTS, type TestAccount } from '../../packages/domain/src/test-accounts';
import { test as authTest } from '../fixtures/account-auth';
import matrix from '../rbac/perm-matrix.json';
import { prepareCatalogSnapshot, prepareCatalogSource, type CatalogSetup } from './catalog-setup';
import { judgeBlocked, judgeCurrentStep, judgePrefix, type ButtonItem } from './judge';
import { ensureMockSystems, prepareMockData, startMockServers, stopMockServers, type MockIds, type MockServers } from './mock-data';
import { XLSX_MIME, badRows, defXlsx } from '../fixtures/model-def-data';

/** 상태 진입 전에 올리는 시험 파일 — 모델 엑셀 가져오기 #xi-file(BH-import-excel-007). bad-def = 막는 오류가 있는 정의서(정상 1 · 타입 빈 1 · 컬럼 겹침 1) */
const UPLOADS = {
  'bad-def': { selector: '#xi-file', name: 'MS오류예시.xlsx', mime: XLSX_MIME, file: () => defXlsx(badRows('MSXB')), ready: 'section[data-step="3"] #xi-sum' },
  // DB 카탈로그 C3 — DDL 파일 수집 미리보기(MS-db-catalog-10, 목업 demo=ddl의 실제 경로: 수집 탭 #dc-file에 .sql)
  'catalog-ddl': {
    selector: '#dc-file', name: 'QA_MS_CATALOG.sql', mime: 'text/plain',
    file: async () => Buffer.from('CREATE TABLE QA_MS_CATALOG.QA_DDL_M ( -- 시험기본\n  QA_ID VARCHAR2(10) NOT NULL, -- 시험ID\n  CONSTRAINT QA_DDL_M_PK PRIMARY KEY (QA_ID)\n);\n'),
    ready: '#dc-prev',
  },
} as const;

/**
 * 기준 화면별 추가 단언(T-P6-602) — 생성 자료의 checks(글자 보임)만으로는 빈 화면 · 다른 탭에서도 통과하는 상태.
 * - import__s1(MS-import-1, F-1725): 목업 import.html 33 · 39 · 45줄 — 원천 선택 DDL 눌림 · 엑셀 정의서 안 눌림, DDL 입력란 편집 가능, 미리보기 빈 안내.
 * - db-catalog__s13 · s14(MS-db-catalog-13 · 14, F-1724 · C3 계약 §4): Admin · 감리는 읽기 전용 표지 · 원천 고르기(원천 관리 없음),
 *   모델러는 안내만 — 원천 고르기 · 탭 · [DB 카탈로그로] 대신 탭 없음. 영구 삭제한 시스템의 판 · 테이블 내용은 이 공용 DB에서 만들지 않고
 *   (영구 삭제는 시나리오 DB를 되돌리는 파일에서만) s29-dbcat-c3 ⑪ [MS-db-catalog-13][MS-db-catalog-14]가 준비해 확인한다.
 */
const STATE_EXTRA: Partial<Record<string, (p: Page) => Promise<void>>> = {
  'db-catalog__s13': async (p) => {
    await expect(p.locator('#dc-sys')).toHaveText('삭제한 시스템 보관 · 읽기 전용');
    await expect(p.getByRole('combobox', { name: '수집 원천' })).toBeVisible();
    await expect(p.locator('#dc-srcmgr')).toHaveCount(0);
    await expect(p.locator('#dc-gate')).toHaveCount(0);
  },
  'db-catalog__s14': async (p) => {
    await expect(p.locator('#dc-gate .et')).toHaveText('삭제한 시스템의 카탈로그 보관은 Admin · 감리만 봅니다');
    await expect(p.locator('#dc-src')).toHaveCount(0);
    await expect(p.locator('#dc-srcmgr')).toHaveCount(0);
    await expect(p.getByRole('tablist', { name: 'DB 카탈로그' })).toHaveCount(0);
    await expect(p.locator('#dc-gate-back')).toHaveAttribute('href', '/db-catalog');
  },
  import__s1: async (p) => {
    await expect(p.getByRole('button', { name: 'DDL', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(p.getByRole('button', { name: '엑셀 정의서', exact: true })).toHaveAttribute('aria-pressed', 'false');
    const ddl = p.getByRole('textbox', { name: 'DDL', exact: true });
    await expect(ddl).toBeVisible();
    await expect(ddl).toBeEditable();
    await expect(p.locator('#prev')).toContainText('왼쪽에 DDL을 넣고 [읽기]를 누르세요');
  },
};

/** 목업 예시 데이터(T-P2-G6F13) — 처음 쓰는 시험에서 collab · worker를 띄우고 API로 만든 뒤, 작업자 프로세스가 끝날 때 끈다 */
export type MockData = { get: () => Promise<MockIds> };

export const test = authTest.extend<object, { mockData: MockData }>({
  mockData: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      let servers: MockServers | null = null;
      let ids: Promise<MockIds> | null = null;
      await use({
        get: () => (ids ??= (async () => {
          servers = await startMockServers();
          return prepareMockData();
        })()),
      });
      await stopMockServers(servers);
    },
    { scope: 'worker' },
  ],
});

// 공통 로그인 fixture가 비밀번호를 입력하는 과정은 첨부에 담지 않는다.
test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });

type Check = string | readonly [role: Parameters<Page['getByRole']>[0], name: string];
type Link = [name: string, href: string];

type State = {
  account: string;
  anonymous: boolean;
  url: string;
  baseline: string;
  heading: string;
  accountHeading: boolean;
  checks: Check[];
  error: boolean;
  forbidden: boolean;
  login: boolean;
  entry: string[];
  /** 진입 버튼 전에 올릴 시험 파일(states-gen upload) — 목업 데모 예시 버튼 대신 실제 경로(D-091 덧붙임 21) */
  upload?: keyof typeof UPLOADS;
  /** 진입 단추(entry) 전에 고를 체크 상자 이름 */
  pick?: string[];
  actions: [permission: string, name: string, denied: 'hidden' | 'disabled', scope?: 'system'][];
  system: string;
  tab?: string;
  panel?: Check;
  setup?: CatalogSetup;
  history?: Check;
  links?: Link[];
  loginReturn?: { screen: string; url: string };
  /** 준비 데이터 주소 자리(area · doc · snap → MockIds 열쇠). 빈 객체 = 자리 없이 데이터만 */
  ids?: Partial<Record<Key, string>>;
  /** 영역 한정 단언: [영역(역할 · 이름, 또는 목업과 같은 id 선택자 '#…'), 그 안에 보일 요소] */
  scoped?: [container: Container, checks: Check[]][];
  /** 영역 안 현재 단계(aria-current="step") 항목이 하나이고 그 단계 이름 */
  currentStep?: [container: Container, label: string];
  /** 결과 표(열 머리 이름으로 찾음): 보일 행 글 · 모든 행이 맞아야 할 [열 머리(null = 행 전체), 글] */
  rows?: { table: string; has?: string[]; every?: [column: string | null, text: string]; prefix?: [columns: string[], text: string] };
  /** 묶음(group) 안에서 눌린(aria-pressed) 버튼: [묶음 이름, 버튼 이름 앞부분] */
  pressed?: [group: string, name: string][];
  /** 보이면 안 되는 글 */
  absent?: string[];
  /** 쓸 수 없어야 하는 버튼: [이름 앞부분 또는 '#id', 'dim' = 보이고 흐림 | 'hidden-or-dim' = 숨김 또는 흐림] */
  blocked?: [name: string, rule: 'dim' | 'hidden-or-dim'][];
};

type Key = 'area' | 'doc' | 'snap' | 'resume' | 'verify' | 'b';
type Container = readonly [role: Parameters<Page['getByRole']>[0], name: string] | string;

function region(page: Page, container: Container) {
  return typeof container === 'string' ? page.locator(container) : page.getByRole(container[0], { name: container[1], exact: true });
}
const regionName = (container: Container) => (typeof container === 'string' ? container : container[1]);

/** 준비한 id로 주소 자리를 채운다 — 만들 수 없던 데이터면 그 이유로 실패한다(건너뛰지 않음) */
export function fillIds(url: string, ids: State['ids'], data: Pick<MockIds, Key | 'problems'>) {
  const target = new URL(url, 'http://localhost');
  const values: Partial<Record<Key, string>> = {};
  for (const [param, key] of Object.entries(ids ?? {}) as [Key, string][]) {
    const value = (data[param] as Record<string, string | null>)[key];
    if (!value) throw new Error(`시험 데이터 ${param}:${key} 없음 — ${data.problems[key] ?? '준비 결과에 없음'}`);
    target.searchParams.set(param, value);
    values[param] = value;
  }
  return { url: `${target.pathname}${target.search}${target.hash}`, values };
}

/** 단언 글의 {area} · {doc} · {snap} · {resume} · {verify} · {b} 자리를 준비한 id로 */
export function fillCheck(check: Check, values: Partial<Record<Key, string>>): Check {
  const fill = (s: string) => s.replace(/\{(area|doc|snap|resume|verify|b)\}/g, (all, k: Key) => values[k] ?? all);
  return typeof check === 'string' ? fill(check) : [check[0], fill(check[1])];
}

type Fixtures = {
  browser: Browser;
  baseURL?: string;
  page: Page;
  accountAuth: { login: (account: TestAccount) => Promise<Response> };
  mockData: MockData;
};

function locate(target: Page | Locator, check: Check) {
  return typeof check === 'string'
    ? target.getByText(check) : target.getByRole(check[0], { name: check[1], exact: true });
}

export async function checkCatalogTab(page: Page, tab: string, panel: Check) {
  const name = tab === '수집 이력' ? /^수집 이력(?: \d+)?$/ : tab;
  const selected = page.getByRole('tab', { name, exact: true, selected: true });
  await expect(selected, `${tab} 탭 선택`).toBeVisible();
  await expect(page.getByRole('tab', { selected: true })).toHaveCount(1);
  const visiblePanel = page.getByRole('tabpanel', { includeHidden: true }).filter({ visible: true });
  await expect(visiblePanel, '보이는 카탈로그 패널 수').toHaveCount(1);
  await expect(selected).toHaveAttribute('id', /\S+/);
  await expect(visiblePanel).toHaveAttribute('id', /\S+/);
  await expect(visiblePanel).toHaveAttribute('aria-labelledby', (await selected.getAttribute('id'))!);
  await expect(selected).toHaveAttribute('aria-controls', (await visiblePanel.getAttribute('id'))!);
  await expect(locate(visiblePanel, panel), `${tab} 패널의 ${panel}`).toBeVisible();
}

/** 영역 안 결재선의 현재 단계 — 하나만 있고 단계 이름이 label(TPG6F13-01) */
export async function checkCurrentStep(page: Page, where: Container, label: string) {
  const container = region(page, where);
  await expect(container, `${regionName(where)} 영역`).toBeVisible();
  // 숨은 항목도 함께 센다 — 숨은 항목 + 맞는 항목 1개로 통과하지 않는다
  const all = container.locator('[aria-current="step"]');
  await expect.poll(async () => judgeCurrentStep(await all.evaluateAll((els) => els.map((el) => ({
    visible: el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden',
    texts: [el, ...el.querySelectorAll('*')].map((e) => (e.textContent ?? '').trim()),
  }))), label), `현재 단계 = ${label}`).toBe('');
}

/** 열 머리로 찾은 결과 표: 보일 행 · 모든 행이 맞아야 할 글(TPG6F13-04) */
export async function checkRows(page: Page, rows: NonNullable<State['rows']>) {
  const header = page.getByRole('columnheader', { name: rows.table, exact: true });
  const table = page.getByRole('table').filter({ has: header }).filter({ visible: true });
  await expect(table, `‘${rows.table}’ 열이 있는 결과 표`).toHaveCount(1);
  const body = table.locator('tbody').getByRole('row').filter({ visible: true });
  for (const text of rows.has ?? []) {
    await expect.soft(body.filter({ hasText: text }).first(), `결과 표에 ${text}`).toBeVisible();
  }
  if (rows.prefix) {
    const [columns, text] = rows.prefix;
    const heads = (await table.getByRole('columnheader').allInnerTexts()).map((t) => t.trim());
    const indexes = columns.map((c) => heads.indexOf(c));
    expect(indexes, `‘${columns.join(' · ')}’ 열`).not.toContain(-1);
    await expect.poll(async () => {
      const cells = await Promise.all((await body.all()).map((row) => row.getByRole('cell').allInnerTexts()));
      return judgePrefix(cells.map((c) => indexes.map((i) => c[i] ?? '')), text);
    }, `모든 행의 ${columns.join(' · ')}이 ‘${text}’로 시작`).toBe('');
  }
  if (!rows.every) return;
  const [column, text] = rows.every;
  await expect(body.first(), '결과 표 행').toBeVisible();
  let index = -1;
  if (column !== null) {
    index = (await table.getByRole('columnheader').allInnerTexts()).findIndex((t) => t.trim() === column);
    expect(index, `‘${column}’ 열`).toBeGreaterThanOrEqual(0);
  }
  const all = await body.all();
  for (const [i, row] of all.entries()) {
    if (index < 0) await expect.soft(row, `${i + 1}번째 행에 ${text}`).toContainText(text);
    else await expect.soft(row.getByRole('cell').nth(index), `${i + 1}번째 행 ${column} = ${text}`).toHaveText(text);
  }
}

/** 이름이 name으로 시작하는 버튼을 쓸 수 없음 — dim은 버튼이 보이는지 먼저 본다(0개로 통과하지 않음, TPG6F13-02) */
export async function checkBlocked(page: Page, name: string, rule: 'dim' | 'hidden-or-dim') {
  if (name.startsWith('#')) {
    // 목업 · 구현에 함께 있는 id(예: #confirm-btn)로 찾는다 — 이름이 비슷한 다른 버튼(‘확정 신청 계속’)으로 통과하지 않는다
    await expect.poll(async () => judgeBlocked(await page.locator(name).evaluateAll((els): ButtonItem[] => els.map((el) => ({
      visible: el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden',
      off: (el as HTMLButtonElement).disabled === true || el.getAttribute('aria-disabled') === 'true',
    }))), rule, name), `${name} 쓸 수 없음(${rule})`).toBe('');
    return;
  }
  // 이름에 name이 들어간 보이는 버튼 중 접근성 이름이 name이거나 ‘name …’(예: ‘확정 신청 (불가: …)’)인 것
  const matching: Locator[] = [];
  if (rule === 'dim') await expect(page.getByRole('button', { name }).filter({ visible: true }).first(), `${name} 버튼 표시`).toBeVisible();
  for (const button of await page.getByRole('button', { name }).filter({ visible: true }).all()) {
    const accessible = (await button.getAttribute('aria-label')) ?? (await button.innerText());
    if (accessible.trim() === name || accessible.trim().startsWith(`${name} `)) matching.push(button);
  }
  if (rule === 'dim') expect(matching.length, `${name} 버튼 표시`).toBeGreaterThan(0);
  for (const button of matching) {
    const off = await button.evaluate((el) => (el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true');
    expect.soft(off, `${name} 쓸 수 없음(흐림)`).toBe(true);
  }
}

export async function checkLinks(page: Page, links: Link[]) {
  for (const [name, href] of links) {
    const link = page.getByRole('link', { name, exact: true });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', href);
  }
}

export async function checkControls(page: Page, state: Pick<State, 'account' | 'actions' | 'system'>) {
  for (const [perm, name, denied, scope] of state.actions) {
    const target = scope === 'system' ? `sys:${state.system}` : '-';
    const cell = matrix.perms.find((row) => row.account === state.account && row.perm === perm && row.target === target);
    expect(cell, `${state.account} · ${perm} · ${target}`).toBeDefined();
    // ‘#id’로 적은 컨트롤은 권한이 있으면 보여야 한다(id가 바뀌어 숨김 단언이 헛도는 것을 막는다)
    const byId = name.startsWith('#');
    if (cell?.allow) {
      if (byId) await expect(page.locator(name), `${name} · ${perm} 표시`).toBeVisible();
      continue;
    }

    const options = { name, exact: true, includeHidden: true };
    const controls = (byId ? page.locator(name) : page.getByRole('button', options)
      .or(page.getByRole('link', options))
      .or(page.getByRole('menuitem', options))).filter({ visible: true });
    if (denied === 'hidden') {
      await expect(controls, `${name} · ${perm} 숨김`).toHaveCount(0);
      continue;
    }

    await expect(controls.first(), `${name} · ${perm} 표시`).toBeVisible();
    for (const control of await controls.all()) {
      await expect(control, `${name} · ${perm}`).toBeDisabled();
      await expect(control).toHaveAttribute('aria-disabled', 'true');
      const reason = await control.evaluate((el) => {
        const description = (el.getAttribute('aria-describedby') ?? '').split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent ?? '').join(' ');
        return el.getAttribute('aria-description') || el.getAttribute('title') || description;
      });
      expect(reason.trim(), `${name}을(를) 사용할 수 없는 이유`).not.toBe('');
    }
  }
}

async function checkReturnNotice(page: Page, screen: string) {
  const notice = page.getByText(/^세션이 만료됐습니다\..*화면으로 돌아가 이어서 작업합니다\.$/);
  await expect(notice, `${screen} 화면으로 복귀 안내`).toBeVisible();
  await expect(notice).toContainText(`로그인하면 ${screen} 화면으로 돌아가 이어서 작업합니다.`);
}

export async function screenshotDifference(page: Page, info: TestInfo, name: string) {
  const directory = resolve(__dirname, '../baseline/mockups');
  const indexFile = resolve(directory, 'index.json');
  const index: { name: string; dupOf?: string }[] = existsSync(indexFile)
    ? JSON.parse(readFileSync(indexFile, 'utf8')) : [];
  const file = resolve(directory, `${index.find((item) => item.name === name)?.dupOf ?? name}.png`);
  try {
    const actual = await page.screenshot({ animations: 'disabled', timeout: 5_000 });
    await info.attach('앱 화면', { body: actual, contentType: 'image/png' });
    if (!existsSync(file)) throw new Error(`기준 이미지 없음: ${name}.png`);
    const baseline = readFileSync(file);
    const { png, ...metrics } = await page.evaluate(async ([reference, screenshot]) => {
      async function load(encoded: string) {
        const img = new Image();
        img.src = `data:image/png;base64,${encoded}`;
        await img.decode();
        return img;
      }
      const [before, after] = await Promise.all([load(reference), load(screenshot)]);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(before.width, after.width);
      canvas.height = Math.max(before.height, after.height);
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      const read = (img: HTMLImageElement) => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0);
        return ctx.getImageData(0, 0, canvas.width, canvas.height);
      };
      const a = read(before).data;
      const diff = read(after);
      let different = 0;
      for (let i = 0; i < a.length; i += 4) {
        const b = diff.data;
        if (Math.abs(a[i] - b[i]) <= 16 && Math.abs(a[i + 1] - b[i + 1]) <= 16
          && Math.abs(a[i + 2] - b[i + 2]) <= 16 && Math.abs(a[i + 3] - b[i + 3]) <= 16) continue;
        b.set([220, 25, 105, 255], i);
        different++;
      }
      ctx.putImageData(diff, 0, 0);
      const total = canvas.width * canvas.height;
      return {
        png: canvas.toDataURL().split(',')[1], different, total, percent: 100 * different / total,
        baselineSize: [before.width, before.height], actualSize: [after.width, after.height],
      };
    }, [baseline.toString('base64'), actual.toString('base64')]);
    await info.attach('목업 기준 화면', { body: baseline, contentType: 'image/png' });
    await info.attach('차이 픽셀', { body: Buffer.from(png, 'base64'), contentType: 'image/png' });
    await info.attach('스크린샷 차이', { body: JSON.stringify(metrics), contentType: 'application/json' });
  } catch (error) {
    await info.attach('스크린샷 비교 불가', { body: String(error), contentType: 'text/plain' });
  }
}

export async function verifyState({ accountAuth, baseURL, browser, page, mockData }: Fixtures, info: TestInfo, state: State) {
  const account = TEST_ACCOUNTS.find(({ id }) => id === state.account);
  if (!account) throw new Error(`등록되지 않은 시험 계정: ${state.account}`);
  let url = state.url;
  let values: Partial<Record<Key, string>> = {};
  if (state.ids) {
    // 처음 준비(collab · worker 시작 + 확정 결재 여러 번)는 몇 분 걸릴 수 있다 — 그만큼 이 시험 시간을 늘린다
    info.setTimeout(info.timeout + 600_000);
    ({ url, values } = fillIds(url, state.ids, await mockData.get()));
  }
  if (state.setup) {
    // 시드에는 시스템이 없다(D-043) — 영역 준비(state.ids)가 없는 카탈로그 상태도 원천을 만들 시스템(ERP)은 있어야 한다
    await ensureMockSystems();
    // 원천 만들기 · 판 저장(CSV 3개 올리기) 준비가 화면으로 돈다 — 그만큼 시간을 늘린다(기본 30초에서 전체 실행 때 넘침)
    info.setTimeout(info.timeout + 60_000);
    const admin = TEST_ACCOUNTS.find(({ id }) => id === 'tadm')!;
    expect((await accountAuth.login(admin)).status(), '원천 준비 관리자 세션').toBe(200);
    const source = await prepareCatalogSource(page, url, state.setup);
    url = `${url}&src=${encodeURIComponent(source)}`;
    // 판도 관리자가 준비한다(dbcat.collect adminAll) — 수집 권한이 없는 계정(기관 담당자 · 담당 밖 시스템)의 상태도 판이 있게
    if (state.setup === 'catalog-with-snapshot') {
      await page.goto(url);
      await prepareCatalogSnapshot(page);
    }
    await page.context().clearCookies();
  }
  let storageState: Awaited<ReturnType<BrowserContext['storageState']>> = { cookies: [], origins: [] };
  if (!state.anonymous) {
    const response = await accountAuth.login(account);
    expect(response.status(), `${account.id} 세션 생성`).toBe(200);
    storageState = await page.context().storageState();
  }
  const context = await browser.newContext({ baseURL, viewport: page.viewportSize(), storageState });
  try {
    const statePage = await context.newPage();
    const consoleErrors: string[] = [];
    statePage.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
    statePage.on('pageerror', (error) => consoleErrors.push(error.message));
    try {
      const response = await statePage.goto(url);
      expect(response?.ok(), url).toBe(true);
      if (state.error) await expect(statePage).toHaveURL(/\/error\?/);
      else if (!state.login) await expect(statePage).not.toHaveURL(/\/(?:error|login)(?:[?#]|$)/);
      if (state.login) {
        await expect(statePage).toHaveURL(/\/login(?:[?#]|$)/);
        await expect(statePage.getByLabel('ID', { exact: true })).toBeVisible();
        await expect(statePage.getByLabel('비밀번호', { exact: true })).toBeVisible();
        const submit = statePage.getByRole('button', { name: '로그인', exact: true });
        await expect(submit).toBeVisible();
        await expect(submit).toBeEnabled();
        await expect(submit).toHaveAttribute('type', 'submit');
      }
      if (state.forbidden) await expect(statePage).toHaveURL(/code=403/);

      const heading = state.accountHeading ? account.name : state.heading;
      await expect(statePage.getByRole('heading', { name: heading, exact: true })).toBeVisible();
      if (state.upload) {
        const u = UPLOADS[state.upload];
        await statePage.locator(u.selector).setInputFiles({ name: u.name, mimeType: u.mime, buffer: await u.file() });
      }
      // 진입 전에 고를 칸(체크 상자 — 모델 비교 ‘DB에만 있는 테이블’ 고르기 등)
      for (const name of state.pick ?? []) await statePage.getByRole('checkbox', { name, exact: true }).check();
      // 진입 버튼은 나타나 누를 수 있을 때까지 기다린다(파일 읽기 뒤 ② 등 — 상태 기반)
      for (const name of state.entry) {
        const b = statePage.getByRole('button', { name, exact: true });
        await expect(b).toBeEnabled({ timeout: 30_000 });
        await b.click();
      }
      // 올린 파일은 읽기 worker가 읽은 뒤 다음 단계가 그려진다 — 그 화면(ready)이 보일 때까지(상태 기반, 고정 대기 없음)
      if (state.upload) await expect(statePage.locator(UPLOADS[state.upload].ready)).toBeVisible({ timeout: 90_000 });
      // 생성 자료(scripts/states-gen.mjs)가 담지 못한 기준 화면별 추가 단언 — 목업 근거 줄과 함께(STATE_EXTRA)
      await STATE_EXTRA[state.baseline]?.(statePage);
      for (const check of state.checks) {
        const filled = fillCheck(check, values);
        await expect.soft(locate(statePage, filled).filter({ visible: true }).first(), String(filled)).toBeVisible();
      }
      for (const [where, checks] of state.scoped ?? []) {
        const name = regionName(where);
        const container = region(statePage, where);
        await expect(container, `${name} 영역`).toBeVisible();
        for (const check of checks) {
          const filled = fillCheck(check, values);
          await expect.soft(locate(container, filled).filter({ visible: true }).first(), `${name} 안 ${String(filled)}`).toBeVisible();
        }
      }
      for (const [group, name] of state.pressed ?? []) {
        const button = statePage.getByRole('group', { name: group, exact: true }).getByRole('button', { name: new RegExp(`^${name}(?:\\s|$)`) });
        await expect.soft(button, `${group} · ${name} 눌림`).toHaveAttribute('aria-pressed', 'true');
      }
      for (const text of state.absent ?? []) {
        await expect.soft(statePage.getByText(text).filter({ visible: true }), `${text} 없음`).toHaveCount(0);
      }
      if (state.currentStep) await checkCurrentStep(statePage, ...state.currentStep);
      if (state.rows) await checkRows(statePage, state.rows);
      for (const [name, rule] of state.blocked ?? []) await checkBlocked(statePage, name, rule);
      if (state.tab && state.panel) await checkCatalogTab(statePage, state.tab, state.panel);
      if (state.links) await checkLinks(statePage, state.links);
      if (state.loginReturn) await checkReturnNotice(statePage, state.loginReturn.screen);
      await checkControls(statePage, state);
      if (state.history) {
        await statePage.getByRole('tab', { name: /^수집 이력(?: \d+)?$/ }).click();
        const panel = statePage.getByRole('tabpanel');
        await expect(locate(panel, state.history).first()).toBeVisible();
        const opposite = typeof state.history === 'string' ? ['button', '테이블 보기'] as const : '아직 수집한 판이 없습니다';
        await expect(locate(panel, opposite).filter({ visible: true })).toHaveCount(0);
        await statePage.getByRole('tab', { name: '수집', exact: true }).click();
      }
    } finally {
      await screenshotDifference(statePage, info, state.baseline);
      await info.attach('콘솔 · 페이지 오류', { body: JSON.stringify(consoleErrors), contentType: 'application/json' });
      expect.soft(consoleErrors).toEqual([]);
    }
    if (state.loginReturn) {
      const password = parseEnv(readFileSync(resolve(__dirname, '../../.env'), 'utf8')).TEST_PASSWORD;
      if (!password) throw new Error('.env에 TEST_PASSWORD가 필요합니다.');
      await statePage.getByLabel('ID', { exact: true }).fill(account.id);
      // account-auth fixture와 같이 시험 단계 이름에 비밀번호를 남기지 않는다.
      await statePage.getByLabel('비밀번호', { exact: true }).evaluate((input: HTMLInputElement, value) => {
        input.value = value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }, password);
      await statePage.getByRole('button', { name: '로그인', exact: true }).click();
      await expect(statePage, '로그인 뒤 원래 주소로 복귀').toHaveURL(state.loginReturn.url);
    }
  } finally {
    await context.close();
  }
}
