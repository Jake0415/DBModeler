// S-14 사전 검색 · 상세는 모두 가능, 신청 버튼은 조회만 · Admin에게 숨김(T-P2-105, 역할 시나리오 QA)
// 기대 근거(구현에서 베끼지 않음):
// - 권한표 packages/rules PERMS: dict.view = 모든 역할('*') · dict.request = modeler · biz · da(admin 없음). 역할 없음 = 숨김(29-rbac-r2 R-17 · F-40).
// - 목업 dictionary.html: 건수 줄 313줄(‘N건’) · 상세 detail() 374줄 ~ — 머리 출처 배지(공통/기관) · 이름 h2 · 부제의 ID,
//   공통 안내 381줄(BH-dictionary-080), 하단 391 ~ 395줄: dict.request가 없으면 버튼 없이 조회 전용 문구(BH-dictionary-093),
//   있으면 공통 → ‘공통 표준은 신청할 수 없습니다’(02-flows §3.1 공통 → 하단 신청 버튼 없음), 기관 → 신청 버튼(T-P2-204에서 동작 · 이름).
// - 계정: packages/domain test-accounts — tview(역할 없음) · tadm(admin) · tmodin(modeler, 내부 — 기관 전체 조회).
// 시나리오 데이터: 시드에는 기관 사전 항목이 없고 사전 신청 API도 아직 없다(T-P2-204) → 파일 시작에 기관 단어 1건을 DB에 넣는다.
//   파일 끝 종료 정리(resetScenarioBeforeAll의 afterAll)가 DB를 TEMPLATE에서 다시 만들므로 남지 않는다.
// 배정 단계로 미룬 칸(시험을 만들지 않음): 신청 버튼 · [바구니 · 신청] · 일괄 처리 막대의 실제 버튼과 동작(T-P2-204, BH-dictionary-077 · 192),
//   tview · tadm의 신청 API 직접 호출 403(신청 API가 생기는 T-P2-204), 결재 흐름 S-02 ~ S-04(T-P2-206).
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import pg from "pg";
import { TEST_ACCOUNTS } from "../../packages/domain/src/test-accounts";
import { databaseUrl, resetScenarioBeforeAll } from "../fixtures/scenario-db";
import { loginWith, testPassword } from "./support";

test.use({ trace: "off", screenshot: "off", video: "off" });
// serial 아님(TP2105-02): 시험마다 openSearch/openDetail로 새로 들어간다. 앞 시험이 실패해 작업자가 다시 뜨면
// resetScenarioBeforeAll(먼저 등록) → 아래 beforeAll 순서로 DB 초기화 · 기관 단어 · 로그인을 다시 한다.
resetScenarioBeforeAll();

/** 계정별 기대 — 권한표 dict.request 열에서 손으로 옮김 */
const ACCOUNTS = [
  { id: "tview", request: false },
  { id: "tadm", request: false },
  { id: "tmodin", request: true },
] as const;
type Id = (typeof ACCOUNTS)[number]["id"];

const Q = "산출";
/** 시나리오가 넣는 기관 단어(검색어 ‘산출’ 앞부분 일치) */
const ORG = {
  kind: "word",
  id: "W-S14-01",
  name: "산출검증",
  chosung: "ㅅㅊㄱㅈ",
};
/** 시드 공통 단어 — 공통표준 원문(common-2025.11)에 있는 ‘산출’ */
const COMMON = { kind: "word", id: "W-C1258", name: "산출" };

/** 목업 dictionary.html 391줄 · BH-dictionary-093 */
const RO_FOOT =
  "조회 전용 — 사전 품의(변경 · 사용 중지 · 삭제 · 복사해서 신규)는 모델러 · DA만 올릴 수 있습니다";
/** 목업 381줄 · BH-dictionary-080 */
const COMMON_BANNER = "공통 표준 — 조회 전용입니다. 기관에서 바꿀 수 없습니다.";
/** 목업 392줄 — 신청 권한이 있어도 공통 항목은 신청 불가 */
const COMMON_FOOT = "공통 표준은 신청할 수 없습니다";
/** 목업 57 · 391 ~ 395줄 · BH-dictionary-077 — 신청 관련 버튼 이름 */
const REQUEST_BUTTONS =
  /변경 담기|사용 중지 담기|삭제 담기|복사해서 신규|바구니 · 신청|표에서 고치기|같은 값 일괄 변경|영구 삭제/;

/** 신청 관련 요소 — 숨김 여부와 상관없이 DOM에서 찾는다(TP2105-01: getByRole은 숨겨진 요소를 뺀다).
 *  신청 버튼 자리(T-P2-103 계약 data-slot="request") · 바구니 · 신청 버튼 id(목업 #btn-basket · #b-req) */
const REQUEST_SLOTS =
  '[data-slot="request"], [data-slot="basket"], #btn-basket, #b-req';
/** 숨긴 것까지 포함한 페이지 전체의 신청 관련 버튼 · 링크(이름이 REQUEST_BUTTONS) */
const requestControls = (page: Page) =>
  page
    .locator('button, a, [role="button"], [role="link"]')
    .filter({ hasText: REQUEST_BUTTONS });

/** 목업 기준 스크린샷(e2e/baseline/mockups)과 같은 크기 */
const VIEW = { width: 1920, height: 1080 };
const SHOT_DIR = resolve(__dirname, "../../test-results/s14-dict-view");
const pages = {} as Record<Id, Page>;
const contexts: BrowserContext[] = [];

async function shot(id: Id, step: string): Promise<void> {
  await pages[id].screenshot({
    path: resolve(SHOT_DIR, `${id}-${step}.png`),
    fullPage: false,
  });
}

/** 로그인 화면을 한 번 실제로 거친 뒤, 저장한 로그인 상태로 새 브라우저 컨텍스트를 연다(계획 §9.2) */
async function openAs(
  browser: Browser,
  baseURL: string | undefined,
  id: Id,
): Promise<Page> {
  const account = TEST_ACCOUNTS.find((a) => a.id === id)!;
  const first = await browser.newContext({ baseURL, viewport: VIEW });
  const p = await first.newPage();
  const res = await loginWith(p, account.id, testPassword());
  expect(res.status(), `${id} 로그인`).toBe(200);
  await expect(p.getByRole("navigation", { name: "주 메뉴" })).toBeVisible();
  const state = await first.storageState();
  await first.close();
  const ctx = await browser.newContext({
    baseURL,
    storageState: state,
    viewport: VIEW,
  });
  contexts.push(ctx);
  return ctx.newPage();
}

test.beforeAll(async ({ browser, baseURL }) => {
  mkdirSync(SHOT_DIR, { recursive: true });
  const c = new pg.Client({ connectionString: databaseUrl() });
  await c.connect();
  try {
    await c.query(
      `insert into dict.words (id, src, name, chosung, abbr, eng, description) values ($1, 'org', $2, $3, 'CALC_VRFC', 'Calculation Verification', 'S-14 시나리오 기관 단어')`,
      [ORG.id, ORG.name, ORG.chosung],
    );
  } finally {
    await c.end();
  }
  for (const a of ACCOUNTS) pages[a.id] = await openAs(browser, baseURL, a.id);
});
test.afterAll(async () => {
  for (const ctx of contexts) await ctx.close();
});

async function openSearch(id: Id): Promise<void> {
  const page = pages[id];
  await page.goto(`/dictionary?q=${encodeURIComponent(Q)}`);
  await expect(page, `${id}: 403 화면이 아니다`).toHaveURL(/\/dictionary\?/);
  await expect(page.locator("#err")).toHaveCount(0);
  await expect(page.getByLabel("사전 검색", { exact: true })).toHaveValue(Q);
  await expect(page.locator("#rows tr", { hasText: ORG.name })).toBeVisible();
}

async function openDetail(
  id: Id,
  item: { name: string; id: string },
): Promise<Page> {
  const page = pages[id];
  await openSearch(id);
  await page
    .locator("#rows tr")
    .filter({
      has: page.locator("b", { hasText: new RegExp(`^${item.name}$`) }),
    })
    .click();
  const panel = page.locator("#pn-detail");
  await expect(panel.getByRole("heading", { level: 2 })).toHaveText(item.name);
  await expect(panel.locator(".rp-sub .mono")).toHaveText(item.id);
  return page;
}

test("[S-14][SC-10] 세 계정 모두 /dictionary가 열리고 같은 검색어의 결과 행 · 건수 줄이 같다", async () => {
  const seen: Record<string, { count: string; rows: string[] }> = {};
  for (const { id } of ACCOUNTS) {
    const page = pages[id];
    await openSearch(id);
    const api = await page.request.get(
      `/api/v1/dictionary/search?q=${encodeURIComponent(Q)}`,
    );
    expect(api.status()).toBe(200);
    const total = ((await api.json()) as { total: number }).total;
    // 목업 313줄 — 건수 줄 머리 ‘N건’
    await expect(page.locator("#lh > b").first()).toHaveText(
      `${total.toLocaleString("en-US")}건`,
    );
    await expect(page.locator("#rows tr[data-id]")).toHaveCount(total);
    seen[id] = {
      count: (await page.locator("#lh").innerText()).trim(),
      rows: await page
        .locator("#rows tr[data-id]")
        .evaluateAll((trs) => trs.map((t) => t.getAttribute("data-id") ?? "")),
    };
    await shot(id, "1-search");
  }
  expect(seen.tview.rows.length).toBeGreaterThan(1);
  expect(seen.tadm, "tadm 결과 = tview 결과").toEqual(seen.tview);
  expect(seen.tmodin, "tmodin 결과 = tview 결과").toEqual(seen.tview);
});

test("[S-14] API dictionarySearchItems · dictionaryGetItem 직접 호출 — 세 계정 모두 200 · 같은 내용", async () => {
  const bodies: unknown[] = [];
  for (const { id } of ACCOUNTS) {
    const req = pages[id].request;
    const s = await req.get(
      `/api/v1/dictionary/search?q=${encodeURIComponent(Q)}`,
    );
    expect(s.status(), `${id} dictionarySearchItems`).toBe(200);
    const sb = (await s.json()) as {
      total: number;
      items: { id: string; src: string }[];
    };
    expect(
      sb.items.some((i) => i.id === ORG.id && i.src === "org"),
      `${id}: 기관 항목이 결과에 있다`,
    ).toBe(true);
    expect(
      sb.items.some((i) => i.id === COMMON.id && i.src === "common"),
      `${id}: 공통 항목이 결과에 있다`,
    ).toBe(true);
    const got: unknown[] = [];
    for (const it of [ORG, COMMON]) {
      const g = await req.get(`/api/v1/dictionary/${it.kind}/${it.id}`);
      expect(g.status(), `${id} dictionaryGetItem ${it.id}`).toBe(200);
      const gb = (await g.json()) as { id: string; name: string };
      expect(gb).toMatchObject({ id: it.id, name: it.name });
      got.push(gb);
    }
    bodies.push({ total: sb.total, ids: sb.items.map((i) => i.id), got });
  }
  expect(bodies[1]).toEqual(bodies[0]);
  expect(bodies[2]).toEqual(bodies[0]);
});

test("[S-14][PN-11] 세 계정 모두 기관 항목 · 공통 항목 상세가 열린다(출처 배지)", async () => {
  for (const { id } of ACCOUNTS) {
    const org = await openDetail(id, ORG);
    await expect(org.locator("#pn-detail .rp-head .badge").first()).toHaveText(
      "기관",
    );
    await shot(id, "2-detail-org");
    const common = await openDetail(id, COMMON);
    await expect(
      common.locator("#pn-detail .rp-head .badge").first(),
    ).toHaveText("공통");
    await shot(id, "3-detail-common");
  }
});

for (const id of ["tview", "tadm"] as const) {
  test(`[S-14][BH-dictionary-093][PN-11] ${id}(dict.request 없음) 기관 항목 상세 하단: 버튼 없이 조회 전용 안내 · 신청 버튼이 DOM에 없다(숨김)`, async () => {
    const page = await openDetail(id, ORG);
    const foot = page.locator("#pn-detail .rp-foot");
    await expect(foot).toHaveText(RO_FOOT);
    await expect(foot.locator("button, a, [data-slot]")).toHaveCount(0);
    // R-17 · F-40: 흐리게가 아니라 숨김 — 화면 전체에서 신청 관련 버튼 · 바구니가 없다
    // 숨김 여부와 상관없는 DOM 셀렉터로 0건(대조: tmodin 시험에서 같은 REQUEST_SLOTS가 1건 이상 잡힌다)
    await expect(page.locator(REQUEST_SLOTS)).toHaveCount(0);
    await expect(requestControls(page)).toHaveCount(0);
    await expect(page.locator("#pn-detail")).not.toContainText(COMMON_BANNER);
  });

  test(`[S-14][BH-dictionary-080][BH-dictionary-093] ${id} 공통 항목 상세: 공통 표준 안내 · 하단은 조회 전용 안내`, async () => {
    const page = await openDetail(id, COMMON);
    await expect(
      page.locator("#pn-detail .rp-body .banner").first(),
    ).toHaveText(COMMON_BANNER);
    const foot = page.locator("#pn-detail .rp-foot");
    await expect(foot).toHaveText(RO_FOOT);
    await expect(foot.locator("button, a, [data-slot]")).toHaveCount(0);
    await expect(page.locator(REQUEST_SLOTS)).toHaveCount(0);
    await expect(requestControls(page)).toHaveCount(0);
  });
}

test("[S-14][BH-dictionary-093][PN-11] 대조 — tmodin(dict.request 있음) 기관 항목: 조회 전용 안내 없음 · 신청 버튼 자리가 있다", async () => {
  const page = await openDetail("tmodin", ORG);
  const foot = page.locator("#pn-detail .rp-foot");
  await expect(foot).toBeVisible();
  await expect(foot).not.toContainText("조회 전용");
  await expect(foot).not.toContainText(COMMON_FOOT);
  // 버튼 동작 · 이름은 T-P2-204 — 지금은 자리만(T-P2-103 계약)
  await expect(foot.locator('[data-slot="request"]')).toHaveCount(1);
  // TP2105-01 대조: tview · tadm에서 0건을 단언한 같은 페이지 전체 셀렉터가 여기서는 실제로 잡는다
  expect(await page.locator(REQUEST_SLOTS).count()).toBeGreaterThanOrEqual(1);
  await expect(page.locator("#pn-detail")).not.toContainText(COMMON_BANNER);
});

test("[S-14][BH-dictionary-080] 대조 — tmodin 공통 항목: 공통 표준 안내 · 하단은 신청 불가 안내(신청 버튼 자리 없음)", async () => {
  const page = await openDetail("tmodin", COMMON);
  await expect(page.locator("#pn-detail .rp-body .banner").first()).toHaveText(
    COMMON_BANNER,
  );
  const foot = page.locator("#pn-detail .rp-foot");
  await expect(foot).toContainText(COMMON_FOOT);
  await expect(foot).not.toContainText("조회 전용 — 사전 품의");
  await expect(foot.locator('[data-slot="request"]')).toHaveCount(0);
  await shot("tmodin", "4-detail-common-foot");
});
