// 역할 시나리오 공용 도우미(T-P1-13) — 기대값은 목업(docs/ux/mockups) · 권한표(packages/rules PERMS)에서 옮긴 것이다. 구현에서 베끼지 않는다.
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { expect, request, type APIResponse, type Browser, type BrowserContext, type Locator, type Page, type Request, type Response } from '@playwright/test';
import { stopCollab, type CollabHandle } from './collab-server';

/** 목업 assets/app.js 41줄 ROLE_NAME */
export const ROLE_NAME: Record<string, string> = { modeler: '모델러', biz: '업무 담당자', da: 'DA', owner: '기관 담당자', admin: 'Admin', auditor: '감리' };

/** 목업 error.html 52줄 — ‘지금 역할: …’ (역할이 없으면 ‘조회만’) */
export const roleLine = (roles: readonly string[]): string => roles.map((r) => ROLE_NAME[r]).join(', ') || '조회만';

export function testPassword(): string {
  const pw = parseEnv(readFileSync(resolve(__dirname, '../../.env'), 'utf8')).TEST_PASSWORD;
  if (!pw) throw new Error('.env에 TEST_PASSWORD가 필요합니다.');
  return pw;
}

/** 값이 단계 이름 · 보고서에 남지 않게 입력한다(account-auth.ts와 같은 방식) */
export async function fillSecret(page: Page, label: string, value: string): Promise<void> {
  await page.getByLabel(label, { exact: true }).evaluate((input: HTMLInputElement, v) => {
    input.value = v;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
}

const isPost = (path: string) => (res: Response) => new URL(res.url()).pathname === path && res.request().method() === 'POST';

/** 로그인 화면을 실제로 거쳐 로그인한다 — 비밀번호를 지정할 수 있다(S-09 새 비밀번호) */
export async function loginWith(page: Page, id: string, password: string): Promise<Response> {
  await page.goto('/login');
  await page.getByLabel('ID', { exact: true }).fill(id);
  await fillSecret(page, '비밀번호', password);
  const [res] = await Promise.all([page.waitForResponse(isPost('/api/v1/auth/login')), page.getByRole('button', { name: '로그인', exact: true }).click()]);
  return res;
}

export const waitPost = (page: Page, path: string) => page.waitForResponse(isPost(path));

/** API 오류 응답 — 상태와 domain code */
export async function expectApiError(res: APIResponse, status: number, code: string): Promise<void> {
  expect(res.status(), `${res.url()} 상태`).toBe(status);
  const body = (await res.json()) as { code?: string };
  expect(body.code, `${res.url()} code`).toBe(code);
}

/** 목업 error.html 403 — 머리 · 제목 · 이유 줄 · 동작 */
export async function expect403Screen(page: Page, what: string, need: string, roles: readonly string[]): Promise<void> {
  await expect(page).toHaveURL(/\/error\?code=403/);
  const box = page.locator('#err');
  await expect(box.locator('.code')).toHaveText('403 · 권한 없음');
  await expect(box.getByRole('heading', { level: 1 })).toHaveText('이 화면을 볼 권한이 없습니다');
  const josa = (w: string) => {
    const c = w.charCodeAt(w.length - 1);
    return w + (c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 > 0 ? '은' : '는');
  };
  await expect(box.locator('p')).toHaveText(`${josa(what)} ${need} 역할이 필요합니다. 지금 역할: ${roleLine(roles)}.`);
  await expect(box.getByRole('link', { name: '역할 변경 요청', exact: true })).toBeVisible();
  await expect(box.getByRole('link', { name: '홈으로', exact: true })).toBeVisible();
}

// ── 결재 시나리오 도우미(T-P2-206 S-02 · S-03 · S-04) — 화면 조작으로만 상태를 만든다. API는 확인(GET) · 거부 경로 확인에만 ──
// 기대 근거: 목업 dictionary.html(바구니 · 신청 rq-go) · approvals.html(바닥 702 ~ 712 · MO-22 ~ 25) · settings.html(기관 › 결재).

/** 역할별 브라우저 컨텍스트 — 로그인 화면을 실제로 한 번 거친다 */
/** onContext — 컨텍스트를 만든 직후 부른다(로그인 · 화면 확인이 실패해도 부른 쪽이 닫을 수 있게) */
export async function openAs(browser: Browser, baseURL: string | undefined, id: string, onContext?: (c: BrowserContext) => void): Promise<Page> {
  const ctx = await browser.newContext({ baseURL });
  onContext?.(ctx);
  const page = await ctx.newPage();
  expect((await loginWith(page, id, testPassword())).status(), `${id} 로그인`).toBe(200);
  await expect(page.getByRole('navigation', { name: '주 메뉴' })).toBeVisible();
  return page;
}

/** 단계별 스크린샷 — test-results/s206/<시나리오>-<단계>-<계정>.png(커밋하지 않음) */
export async function shot(page: Page, name: string): Promise<void> {
  await page.screenshot({ path: resolve(__dirname, '../../test-results/s206', `${name}.png`), fullPage: false }).catch(() => undefined);
}

export interface NewWord { name: string; abbr: string; eng?: string }

/** 사전 바구니에 새 단어를 담는다(신청 화면 단어 칸 → 바구니에 담기) */
/**
 * 바구니에 항목이 있는 채 패널을 열면 새 항목 폼 · 종류 칩이 [새 항목 쓰기] 뒤로 접힌다(목업 dictionary.html 116 #bk-newform · basketFirst) — 접혀 있으면 편다.
 * 패널이 그려지기 전이면 잠깐 기다린다(폼 칩이나 [새 항목 쓰기] 중 하나가 보일 때까지).
 */
export async function openNewForm(page: Page): Promise<void> {
  const panel = page.getByRole('complementary', { name: '바구니 · 신청하기' });
  const nf = page.locator('#bk-newform');
  const chip = panel.locator('.chip[data-rq]').first();
  await expect.poll(async () => (await nf.isVisible()) || (await chip.isVisible()), { message: '바구니 패널 — 새 항목 폼 또는 [새 항목 쓰기]' }).toBe(true);
  if (await nf.isVisible()) await nf.click();
  await expect(chip).toBeVisible();
}

export async function basketWords(page: Page, words: readonly NewWord[]): Promise<void> {
  if (!/\/dictionary/.test(page.url())) await page.goto('/dictionary');
  const panel = page.getByRole('complementary', { name: '바구니 · 신청하기' });
  if (!(await panel.isVisible())) await page.locator('#b-req').click();
  await expect(panel).toBeVisible();
  const rows = page.locator('#q-body tr[data-key]');
  for (const w of words) {
    const before = await rows.count();
    await openNewForm(page);
    if (await panel.locator('.rq-form[data-rq="word"]').isHidden()) await panel.locator('[data-rq="word"].chip').click();
    await page.locator('#wd-name').fill(w.name);
    await page.locator('#wd-abbr').fill(w.abbr);
    await page.locator('#wd-eng').fill(w.eng ?? `${w.abbr} Word`);
    await page.locator('#add-word').click();
    await expect(rows, `${w.name} 바구니에 담김`).toHaveCount(before + 1);
  }
}

/** 바구니의 항목을 사유와 함께 신청한다 → POST 201 · 결재함(?new=1&doc=)으로. 문서 번호를 돌려준다 */
export async function submitBasket(page: Page, why: string): Promise<string> {
  await page.locator('#rq-why').fill(why);
  // 문서 번호는 신청 POST 응답에서만 받는다 — 화면이 결재함으로 넘어가는 중에 버튼 글을 읽지 않는다(F-725 ①)
  let res: Response | null = null;
  const created = page
    .waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/approvals' && r.request().method() === 'POST', { timeout: 60_000 })
    .then((r) => (res = r));
  void created.catch(() => undefined);
  const go = page.locator('#rq-go');
  const dup = page.locator('#dup-why');
  const emptyDup = async () => (await dup.isVisible().catch(() => false)) && !(await dup.inputValue().catch(() => 'x'));
  // 경고가 있으면 첫 누름은 신청을 보내지 않고 버튼이 ‘경고 확인 후 신청하기’로 바뀐다(목업 rq-go) · 중복 의심이면 사유 칸이 뜬다 — 그때만 다시 누른다
  const warned = async () => /경고 확인/.test((await go.textContent({ timeout: 1_000 }).catch(() => '')) ?? '');
  // 신청 POST 가 시작되었는가 — 시작되면 다시 누르지 않고 응답을 기다린다(TPG6F28-03)
  let posted = false;
  const onReq = (q: Request) => {
    if (q.method() === 'POST' && new URL(q.url()).pathname === '/api/v1/approvals') posted = true;
  };
  page.on('request', onReq);
  try {
    for (let i = 0; i < 4 && !posted; i++) {
      // 첫 클릭 전에도: 늦게 뜬 중복 사유 칸(서버 검사 결과)은 채우고, 제출 가능해질 때까지 함께 본다 — 빈 칸이 버튼을 막아도 시간 초과하지 않는다
      await expect
        .poll(
          async () => {
            if (await emptyDup()) await dup.fill('시험용 새 단어').catch(() => undefined);
            return !posted && (await go.isEnabled().catch(() => false));
          },
          { timeout: 15_000, intervals: [100, 250, 500], message: '중복 사유 칸 채움 · 제출 가능' },
        )
        .toBe(true);
      const before = await warned();
      // 누르기 직전에 칸이 떠 버튼이 다시 흐려지면 누르지 못한다 — 그때는 위 대기로 돌아간다
      if (!(await go.click({ timeout: 3_000 }).then(() => true, () => false))) continue;
      // POST 가 시작되거나 · POST 없이 새 확인 상태(새로 뜬 경고 · 빈 중복 사유 칸)가 뜰 때까지 — 그 상태일 때만 다시 누른다
      await expect
        .poll(async () => posted || (await emptyDup()) || (!before && (await warned())), { timeout: 30_000, message: '신청 POST 시작 또는 새 확인 상태' })
        .toBe(true);
    }
  } finally {
    page.off('request', onReq);
  }
  expect(posted, '신청 POST 가 시작됨').toBe(true);
  const r = (res ?? (await created)) as Response;
  expect(r.status(), `신청 POST — ${await r.text()}`).toBe(201);
  const id = ((await r.json()) as { id: string }).id;
  await expect(page).toHaveURL(/\/approvals\?/);
  return id;
}

export async function requestWords(page: Page, words: readonly NewWord[], why: string): Promise<string> {
  await page.goto('/dictionary');
  await basketWords(page, words);
  return submitBasket(page, why);
}

export interface ApprDoc {
  id: string;
  step: string;
  rev: number;
  req: string;
  myTurn: boolean;
  line: { steps: string[] };
  items: Array<{ key: string; name: string; status: string; rejectWhy?: string | null }>;
  history: Array<{ act: string; step: string; label: string; who: string; self: boolean; why: string }>;
  actions: Record<string, boolean>;
}
/** 상세 API(확인용 GET) */
export async function getDoc(page: Page, id: string): Promise<{ status: number; doc: ApprDoc | null }> {
  const r = await page.request.get(`/api/v1/approvals/${encodeURIComponent(id)}`);
  return { status: r.status(), doc: r.ok() ? ((await r.json()) as ApprDoc) : null };
}
/**
 * 상자 목록의 문서 번호(확인용 GET). 목록은 dict.view · model.view가 있으면 모든 상자가 200(approvals.controller list — 볼 수 없는 문서만 빠진다),
 * 없으면 403 FORBIDDEN_STALE_PERMISSION. 조회 실패를 ‘문서 없음’으로 읽어 부재 검사가 거짓 통과하지 않게, 기대 상태(기본 200)를 단언한다(TP2206-03).
 * 200이면 문서 번호 배열, 거부가 기대되면(expectStatus ≠ 200) 빈 배열.
 */
export async function boxIds(page: Page, box: 'queue' | 'mine' | 'cc' | 'all', expectStatus = 200): Promise<string[]> {
  const r = await page.request.get(`/api/v1/approvals?box=${box}&limit=100`);
  expect(r.status(), `GET /api/v1/approvals?box=${box} — ${await r.text()}`).toBe(expectStatus);
  if (expectStatus !== 200) return [];
  return ((await r.json()) as { items: Array<{ id: string }> }).items.map((x) => x.id);
}

/** 결재함 상자 화면을 열고 그 상자의 행 문서 번호 */
export async function boxRows(page: Page, box: 'queue' | 'mine' | 'cc' | 'all'): Promise<string[]> {
  await page.goto(`/approvals?box=${box}`);
  await expect(page.locator('#rows')).toBeVisible();
  await expect(page.locator('#rows')).not.toHaveAttribute('aria-busy', 'true');
  await page.waitForLoadState('networkidle');
  return page.locator('#rows tr[data-id]').evaluateAll((trs) => trs.map((t) => t.getAttribute('data-id') ?? ''));
}

/** 상세 열기(?doc=) — 결재 문서 패널 */
export async function openDoc(page: Page, id: string): Promise<Locator> {
  await page.goto(`/approvals?doc=${encodeURIComponent(id)}`);
  const pn = page.getByRole('complementary', { name: '결재 문서' });
  await expect(pn).toBeVisible();
  return pn;
}

const isAct = (id: string, act: string) => (r: Response) => new URL(r.url()).pathname === `/api/v1/approvals/${id}/${act}` && r.request().method() === 'POST';

/** 상세 바닥 [승인] → MO-24 승인(의견 선택) → 응답 */
export async function approveInPanel(page: Page, id: string, note = ''): Promise<Response> {
  await page.locator('#btn-apr').click();
  const dlg = page.locator('#mo-apr');
  await expect(dlg).toBeVisible();
  if (note) await dlg.locator('#apr-note').fill(note);
  const [res] = await Promise.all([page.waitForResponse(isAct(id, 'approve')), dlg.getByRole('button', { name: '승인', exact: true }).click()]);
  return res;
}

/** 상세 [반려] → MO-23(사유 빈칸이면 확인 막힘) → 사유 입력 → 반려 */
export async function rejectInPanel(page: Page, id: string, why: string, opener?: Locator): Promise<{ res: Response; blockedEmpty: boolean }> {
  await (opener ?? page.locator('#pn-doc [data-open="mo-reject"]').first()).click();
  const dlg = page.locator('#mo-reject');
  await expect(dlg).toBeVisible();
  const ok = dlg.getByRole('button', { name: '반려', exact: true });
  await dlg.locator('#rej-why').fill('');
  const blockedEmpty = (await ok.getAttribute('aria-disabled')) === 'true';
  await dlg.locator('#rej-why').fill(why);
  const [res] = await Promise.all([page.waitForResponse(isAct(id, 'reject')), ok.click()]);
  return { res, blockedEmpty };
}

/** 마지막 토스트 글 */
export async function lastToast(page: Page): Promise<string> {
  const t = page.locator('.toast').last();
  await expect(t).toBeVisible();
  return (await t.textContent())?.trim() ?? '';
}

export interface Policy { ver: number; finalDict: boolean; selfAppr: boolean; updatedAt: string | null; updatedBy: string | null }
export async function readPolicy(page: Page): Promise<Policy> {
  const r = await page.request.get('/api/v1/approval-policy');
  expect(r.status(), '결재 정책 조회').toBe(200);
  return (await r.json()) as Policy;
}

/**
 * 설정 › 기관 › 결재에서 정책을 바꾸고 사유를 넣어 저장(바뀔 것이 없으면 아무것도 안 함) — 저장 응답 상태.
 * 변경 전(지금 적용된 정책)과 바꿀 값으로 기대할 사유 창을 정해 그 창만 받는다(TP4G6S1-03, D-135 ②):
 * - 조이는 변경만(최종 승인 켬 · 자기 승인 비허용) → ‘결재 정책 저장’(변경 사유 · 저장) — 바로 적용, 확인 요청 없음
 * - 느슨해지는 변경(최종 승인 끔 · 자기 승인 허용)이 하나라도 있으면 → 목업 settings.html 488 askReason ‘결재 정책 — 기관 담당자 확인 요청’(사유 · 확인)
 *   — 응답에 확인 요청(adminRequest)이 있어야 하고, 기관 담당자가 확인하기 전에는 느슨해지는 칸이 적용되지 않아야 한다(목업 506).
 *   그다음 기관 담당자(town · 저장한 사람과 다른 계정)가 확인해 적용된 것을 확인한다
 */
export async function savePolicy(page: Page, want: { finalDict?: boolean; selfAppr?: boolean }, why: string): Promise<number | null> {
  // 이미 /settings에 있으면 같은 주소 goto는 다시 읽지 않는다(해시만 이동) — 다른 계정이 확인해 적용한 정책이 화면에 없을 수 있어 새로 연다
  if (new URL(page.url()).pathname === '/settings') {
    await page.goto('/settings#org');
    await page.reload();
  } else await page.goto('/settings#org');
  const fin = page.locator('#fin-dict');
  await expect(fin).toBeVisible();
  await expect(fin).toBeEnabled();
  const before = await readPolicy(page);
  let n = 0;
  if (want.finalDict !== undefined && (await fin.isChecked()) !== want.finalDict) {
    await fin.setChecked(want.finalDict);
    n++;
  }
  if (want.selfAppr !== undefined) {
    const r = page.locator(want.selfAppr ? '#self-on' : '#self-off');
    if (!(await r.isChecked())) {
      await r.check();
      n++;
    }
  }
  if (!n) return null;
  // 느슨해지는 칸 = 지금 적용된 값보다 풀리는 변경(켬 → 끔 최종 승인, 비허용 → 허용 자기 승인)
  const looseKeys = (['finalDict', 'selfAppr'] as const).filter((k) => (k === 'finalDict' ? before.finalDict && want.finalDict === false : !before.selfAppr && want.selfAppr === true));
  const isLoose = looseKeys.length > 0;
  await page.locator('#sb-save').click();
  const plain = page.getByRole('dialog', { name: '결재 정책 저장' });
  const loose = page.getByRole('dialog', { name: '결재 정책 — 기관 담당자 확인 요청' });
  const dlg = isLoose ? loose : plain;
  await expect(dlg, isLoose ? '느슨해지는 변경 — 기관 담당자 확인 요청 창' : '조이는 변경 — 결재 정책 저장 창').toBeVisible();
  await expect(isLoose ? plain : loose, '기대하지 않은 사유 창').toHaveCount(0);
  await dlg.getByLabel(isLoose ? '사유' : '변경 사유').fill(why);
  const [res] = await Promise.all([
    page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/approval-policy' && r.request().method() !== 'GET'),
    dlg.getByRole('button', { name: isLoose ? '확인' : '저장', exact: true }).click(),
  ]);
  if (res.status() !== 200) return res.status();
  const ar = ((await res.json()) as { adminRequest?: { id: string } | null }).adminRequest;
  if (isLoose) {
    // 느슨해지는 칸은 저장 200이어도 바로 적용되지 않는다 — 확인 요청이 만들어지고, 확인 전 정책은 그 칸이 예전 값 그대로(T-P4-102 · R-01 · D-135 ②)
    expect(ar?.id, '느슨해지는 변경 — 관리 변경 확인 요청 생성').toBeTruthy();
    const mid = await readPolicy(page);
    for (const k of looseKeys) expect(mid[k], `확인 전 결재 정책 ${k} 미적용`).toBe(before[k]);
    await confirmAdminRequest(new URL(page.url()).origin, ar!.id, 'town');
  } else expect(ar ?? null, '조이는 변경 — 확인 요청 없이 바로 저장').toBeNull();
  const now = await readPolicy(page);
  for (const k of ['finalDict', 'selfAppr'] as const) if (want[k] !== undefined) expect(now[k], `결재 정책 ${k} 적용`).toBe(want[k]);
  return res.status();
}

/** 관리 변경 확인 요청을 다른 계정(기본 기관 담당자 town)이 API로 확인 — 200 · 적용됨(applied)이어야 한다 */
export async function confirmAdminRequest(baseURL: string, id: string, by = 'town'): Promise<void> {
  const ctx = await request.newContext({ baseURL, extraHTTPHeaders: { origin: baseURL } });
  try {
    const l = await ctx.post('/api/v1/auth/login', { data: { id: by, password: testPassword() } });
    expect(l.status(), `${by} 로그인`).toBe(200);
    const c = await ctx.post(`/api/v1/admin-requests/${id}/confirm`, { headers: { 'if-match': '1' } });
    expect(c.status(), `관리 변경 확인 ${await c.text()}`).toBe(200);
    expect(((await c.json()) as { applied: boolean }).applied, '확인 요청 적용').toBe(true);
  } finally {
    await ctx.dispose();
  }
}

export interface AuditEv { act: string; target: string; why: string; result?: string; actor: { id: string | null; name?: string | null }; at: string }
/** 감사 조회(확인용 GET) — 검색어로 좁힌 행 */
export async function auditRows(page: Page, q: string): Promise<AuditEv[]> {
  const r = await page.request.get(`/api/v1/audit/events?q=${encodeURIComponent(q)}&limit=100`);
  expect(r.status(), '감사 조회').toBe(200);
  return ((await r.json()) as { items: AuditEv[] }).items;
}

/** 파일 끝(afterAll): 결재 정책을 화면(설정 › 기관 › 결재)으로 시작 상태로 되돌린다 — 앞 단계가 실패해도 돈다 */
export async function restorePolicy(adm: Page | undefined, start: Policy | undefined, why: string): Promise<void> {
  if (!adm || !start) return;
  const st = await savePolicy(adm, { finalDict: start.finalDict, selfAppr: start.selfAppr }, why);
  if (st !== null) expect(st, '정책 되돌림 저장').toBe(200);
  const now = await readPolicy(adm);
  expect({ finalDict: now.finalDict, selfAppr: now.selfAppr }, '시작 정책으로 되돌림').toEqual({ finalDict: start.finalDict, selfAppr: start.selfAppr });
}

/**
 * 목업 · 문서와 다른 점을 모은다 — 흐름의 뒤 단계를 막지 않게 그 자리에서 실패시키지 않고, 파일 끝 시험이 한꺼번에 판정한다(s13의 감사 판정과 같은 방식).
 * check가 던지면 그 첫 줄을 label과 함께 gaps에 넣고 false.
 */
export async function noteGap(gaps: string[], label: string, check: () => Promise<unknown>): Promise<boolean> {
  try {
    await check();
    return true;
  } catch (e) {
    gaps.push(`${label} — ${String((e as Error).message ?? e).split('\n').filter((l) => /Expected|Received|expected|received/.test(l)).slice(0, 2).join(' / ') || String(e).split('\n')[0]}`);
    return false;
  }
}

/** gapExpect가 돌려주는 단언 — expect의 같은 이름 단언을 부르고, 맞으면 true · 다르면 gaps에 넣고 false */
type GapMatcher = (...args: unknown[]) => Promise<boolean>;
type GapMatcherName = 'toBe' | 'toEqual' | 'toContain' | 'toBeNull' | 'toBeGreaterThan' | 'toHaveText' | 'toContainText' | 'toHaveAttribute' | 'toHaveCount' | 'toHaveURL' | 'toBeVisible' | 'toBeDisabled' | 'toBeEnabled' | 'toBeChecked' | 'toBeFocused';
export type GapMatchers = Record<GapMatcherName, GapMatcher> & { not: Record<GapMatcherName, GapMatcher> };

/**
 * expect와 같은 꼴로 쓰는 ‘차이 모으기’(T-P2-407) — serial 파일에서 목업 · 권한표와 다른 점 하나가 뒤 단계를 멈추지 않게,
 * 실패하면 그 자리에서 던지지 않고 ‘label — Expected / Received’를 gaps에 넣는다(파일 끝 시험이 gaps가 비었는지 판정 — noteGap과 같은 방식).
 * 사용: const sx = gapExpect(gaps); await sx(값, '라벨').toBe(기대) · await sx(locator, '라벨').not.toHaveText(...)
 */
export function gapExpect(gaps: string[]) {
  return (actual: unknown, label: string) => {
    const run = (neg: boolean): Record<string, (...args: unknown[]) => Promise<boolean>> =>
      new Proxy({} as Record<string, (...args: unknown[]) => Promise<boolean>>, {
        get: (_t, m: string) => {
          if (m === 'not') return run(!neg);
          return async (...args: unknown[]) => {
            try {
              const e = expect(actual, label) as unknown as Record<string, unknown> & { not: Record<string, unknown> };
              await (((neg ? e.not : e)[m] as (...a: unknown[]) => unknown)(...args));
              return true;
            } catch (err) {
              // 색 코드를 빼고 기대 · 받은 값 줄만(받은 값이 없으면 첫 줄)
              const lines = String((err as Error).message ?? err).replace(/\u001b\[[0-9;]*m/g, '').split('\n').map((l) => l.trim());
              const pick = lines.filter((l) => /^(Expected|Received)/.test(l)).slice(0, 3);
              gaps.push(`${label} — ${pick.length ? pick.join(' / ') : lines[0]}`);
              return false;
            }
          };
        },
      });
    return run(false) as unknown as GapMatchers;
  };
}

// ── collab(고정 포트) 도우미(T-P2-505 S-16) — s25의 같은 이름 함수를 옮겨 둔 것(s25는 고치지 않음). 끄기 · 핸들은 collab-server.ts(407) 그대로 ──
// API · 웹은 실행 환경 변수 COLLAB_PORT · COLLAB_RPC_URL · COLLAB_RPC_SECRET_FILE(test-results/ 아래)을 시작 때 받는다 — 시험 파일이 같은 값으로 collab을 띄운다.

/** 실행 환경 변수 확인 — 없거나 틀리면 ‘환경: …’ 이유 문장, 맞으면 null */
export function collabEnvProblem(): string | null {
  const root = resolve(__dirname, '../..');
  const url = process.env.COLLAB_RPC_URL, file = process.env.COLLAB_RPC_SECRET_FILE, ws = process.env.COLLAB_PORT;
  if (!url || !file || !ws) return '환경: collab RPC 미설정 — COLLAB_PORT · COLLAB_RPC_URL · COLLAB_RPC_SECRET_FILE을 실행 명령에 주어야 합니다(API · 웹이 같은 값을 받아야 함)';
  const u = new URL(url);
  if (!['127.0.0.1', 'localhost'].includes(u.hostname) || !u.port) return `환경: COLLAB_RPC_URL은 이 컴퓨터의 고정 포트여야 합니다(${u.host})`;
  const rel = relative(resolve(root, 'test-results'), resolve(file));
  if (rel.startsWith('..') || resolve(file) === resolve(root, 'test-results')) return '환경: COLLAB_RPC_SECRET_FILE은 test-results/ 아래여야 합니다';
  return null;
}

/** 환경 변수의 고정 포트 · 비밀 파일로 collab을 띄운다(비밀 값은 새로 만들어 파일에만 — 출력하지 않음). 끌 때는 collab-server.ts stopCollab */
export async function startFixedCollab(): Promise<CollabHandle> {
  const root = resolve(__dirname, '../..');
  const win = process.platform === 'win32';
  execFileSync(win ? 'npx.cmd' : 'npx', ['tsc', '-b', 'apps/collab'], { cwd: root, stdio: 'ignore', shell: win });
  const secretFile = resolve(process.env.COLLAB_RPC_SECRET_FILE!);
  mkdirSync(resolve(secretFile, '..'), { recursive: true });
  writeFileSync(secretFile, `${randomBytes(24).toString('hex')}\n`, { mode: 0o600 });
  const proc = spawn(process.execPath, ['--env-file-if-exists=.env', 'apps/collab/dist/main.js'], {
    cwd: root,
    env: { ...process.env, COLLAB_HOST: '127.0.0.1', COLLAB_RPC_PORT: new URL(process.env.COLLAB_RPC_URL!).port, COLLAB_RPC_SECRET_FILE: secretFile },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let err = '';
  proc.stderr!.on('data', (b: Buffer) => (err = (err + b.toString()).slice(-2000)));
  try {
    await new Promise<void>((ok, bad) => {
      const t = setTimeout(() => bad(new Error(`collab이 90초 안에 듣기 시작하지 않았습니다 — ${err.slice(-300)}`)), 90_000);
      let out = '';
      proc.stdout!.on('data', (b: Buffer) => {
        out += b.toString();
        if (/COLLAB_LISTENING \d+/.test(out)) {
          clearTimeout(t);
          ok();
        }
      });
      proc.on('exit', (code) => {
        clearTimeout(t);
        bad(new Error(`collab이 끝났습니다(종료 코드 ${code}) — ${err.slice(-300)}`));
      });
    });
  } catch (e) {
    await stopCollab({ proc, port: 0, url: '', secretFile });
    throw e;
  }
  const port = Number(process.env.COLLAB_PORT);
  return { proc, port, url: `ws://127.0.0.1:${port}`, secretFile };
}
