// 사전 신청 실제 API 흐름(T-P2-204b · TP2204-03 — D-039): 화면에서 담아 올린 신청 값(after)이 서버 반영 모양(배열 · boolean)과 맞아
// tmod 신청 → tda 승인 → town 마지막 승인 뒤 사전 상세에 그대로 반영되는지. 가짜 응답 없이 이 worktree의 API · DB를 쓴다.
// DB는 파일 시작에 시드로 다시 만들고 끝에 되돌린다(resetScenarioBeforeAll — behaviors 폴더 = chromium-db 프로젝트, 차례로).
import { expect, type Page } from '@playwright/test';
import pg from 'pg';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { test } from '../fixtures/account-auth';
import { ORG_ITEMS, insertOrgItems } from '../fixtures/dict-data';
import { databaseUrl, resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });

resetScenarioBeforeAll();

type Login = { login: (a: (typeof TEST_ACCOUNTS)[number]) => Promise<unknown> };
async function loginAs(page: Page, auth: Login, id: string) {
  const account = TEST_ACCOUNTS.find((a) => a.id === id);
  if (!account) throw new Error(`시험 계정 없음: ${id}`);
  await page.context().clearCookies();
  await auth.login(account);
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}
async function sql<T extends pg.QueryResultRow = pg.QueryResultRow>(text: string, values: unknown[] = []): Promise<T[]> {
  const c = new pg.Client({ connectionString: databaseUrl() });
  await c.connect();
  try {
    return (await c.query<T>(text, values)).rows;
  } finally {
    await c.end();
  }
}

const OLD = ORG_ITEMS[0]; // 기존 기관 단어 ‘이투이시험’ — 설명 변경 대상
const NEW = { name: '이투신규', abbr: 'ETNWWD', eng: 'New Word', syn: ['이투새말', '이투새낱말'], forbid: ['이투신귀'] };
const NEW_DESC = '실제 API 흐름으로 바꾼 설명';

test.beforeAll(async () => {
  await insertOrgItems();
});
// 표지 행 정리는 resetScenarioBeforeAll의 종료 정리(시드 TEMPLATE에서 DB를 다시 만듦 — 초기화 잠금 아래)가 한다(F-403).
//   따로 지우지 않는다 — 예전 removeMarked afterAll은 그 정리 뒤 · 잠금 해제 뒤에 잠금 없이 DB에 썼고, 초기화가 실패했을 때도 돌았다.

test.describe('사전 신청 → 승인 → 반영(실제 API)', () => {
  test('[TP2204-03] tmod 단어 추가(이음동의어 2 · 금칙어 1 · 형식단어 Y) + 기존 단어 설명 변경 → tda 승인 → town 마지막 승인 → 사전 상세에 배열 · boolean 그대로', async ({ page, accountAuth }) => {
    test.setTimeout(120_000);
    // ── 1. tmod — 기존 단어 설명 변경 담기 ──
    await loginAs(page, accountAuth, 'tmod');
    await page.goto(`/dictionary?sel=${encodeURIComponent(`word/${OLD.id}`)}`);
    await page.getByRole('button', { name: '변경 담기' }).first().click();
    const chg = page.locator('#chg-body');
    await expect(chg).toBeVisible();
    await chg.getByLabel('설명').fill(NEW_DESC);
    await page.locator('#cf-ok').click();

    // ── 2. 새 단어 담기 ──
    if (!(await page.getByRole('complementary', { name: '바구니 · 신청하기' }).isVisible())) await page.locator('#b-req').click();
    const panel = page.getByRole('complementary', { name: '바구니 · 신청하기' });
    await expect(panel).toBeVisible();
    await panel.locator('[data-rq="word"].chip').click();
    await page.locator('#wd-name').fill(NEW.name);
    await page.locator('#wd-abbr').fill(NEW.abbr);
    await page.locator('#wd-eng').fill(NEW.eng);
    await page.locator('#wd-fmt').selectOption('Y');
    await page.locator('#wd-syn').fill(NEW.syn.join(', '));
    await page.locator('#wd-forbid').fill(NEW.forbid.join(', '));
    await page.locator('#add-word').click();
    await expect(page.locator('#q-body tr[data-key]')).toHaveCount(2);

    // ── 3. 신청 — 서버에 간 본문이 반영 모양인지 함께 본다 ──
    await page.locator('#rq-why').fill('실제 API 흐름 시험');
    if (await page.locator('#dup-why').isVisible()) await page.locator('#dup-why').fill('시험용 새 약어');
    const created = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/approvals' && r.request().method() === 'POST');
    const go = page.locator('#rq-go');
    await expect(go).toBeEnabled({ timeout: 15_000 });
    await go.click();
    // 경고가 있으면 미리 검사 뒤 버튼이 ‘경고 확인 후 신청하기’로 바뀐다 — 한 번 더 누른다(목업 rq-go).
    // F-404: 고정 대기(500ms) 대신 POST 응답과 경고 확인 버튼 중 먼저 오는 쪽으로 가른다(미리 검사가 늦게 끝나도 놓치지 않게).
    const first = await Promise.race([
      created.then(() => 'posted' as const),
      expect(go).toContainText('경고 확인', { timeout: 30_000 }).then(() => 'warn' as const, () => 'none' as const),
    ]);
    if (first === 'warn') await go.click();
    const res = await created;
    const sent = res.request().postDataJSON() as { items: Array<{ kind: string; op: string; name: string; itemId?: string; after?: Record<string, unknown> }> };
    expect(res.status(), await res.text()).toBe(201);
    const docId = ((await res.json()) as { id: string }).id;
    expect(sent.items.find((x) => x.op === 'add')!.after).toEqual({ eng: NEW.eng, isFormat: true, synonyms: NEW.syn, forbidden: NEW.forbid, scope: 'common', targetSystem: null }); // 적용 범위 기본 ‘기관 공통’(목업 신청 폼 적용 범위 · T-P3-009 after.scope)
    expect(sent.items.find((x) => x.op === 'change')!.after).toEqual({ description: NEW_DESC });

    // ── 4. tda 승인(1단계) → town 마지막 승인 ──
    await loginAs(page, accountAuth, 'tda');
    const a1 = await page.request.post(`/api/v1/approvals/${docId}/approve`, { headers: { 'if-match': '1' }, data: {} });
    expect(a1.status(), await a1.text()).toBe(200);
    await loginAs(page, accountAuth, 'town');
    const a2 = await page.request.post(`/api/v1/approvals/${docId}/approve`, { headers: { 'if-match': '2' }, data: {} });
    expect(a2.status(), await a2.text()).toBe(200);
    expect(await a2.json()).toMatchObject({ step: 'done' });

    // ── 5. 반영 확인 — DB · 상세 API · 상세 화면 ──
    const [row] = await sql<{ id: string; synonyms: string[]; forbidden: string[]; is_format: boolean; eng: string }>(
      `select id, synonyms, forbidden, is_format, eng from dict.words where name = $1 and status = 'active'`, [NEW.name],
    );
    expect(row).toMatchObject({ synonyms: NEW.syn, forbidden: NEW.forbid, is_format: true, eng: NEW.eng });
    const [old] = await sql<{ description: string; ver: number }>(`select description, ver from dict.words where id = $1`, [OLD.id]);
    expect(old).toEqual({ description: NEW_DESC, ver: 2 });

    await loginAs(page, accountAuth, 'tmod');
    const det = await page.request.get(`/api/v1/dictionary/word/${row!.id}`);
    expect(det.status()).toBe(200);
    expect(await det.json()).toMatchObject({ name: NEW.name, synonyms: NEW.syn, forbidden: NEW.forbid, word: { isFormat: true } });
    await page.goto(`/dictionary?sel=${encodeURIComponent(`word/${row!.id}`)}`);
    const pane = page.getByRole('complementary', { name: '항목 상세' });
    await expect(pane).toContainText(NEW.syn.join(', '));
    await expect(pane).toContainText(NEW.forbid[0]!);
    await expect(pane).toContainText('형식단어');
    await page.goto(`/dictionary?sel=${encodeURIComponent(`word/${OLD.id}`)}`);
    await expect(page.getByRole('complementary', { name: '항목 상세' })).toContainText(NEW_DESC);
  });
});
