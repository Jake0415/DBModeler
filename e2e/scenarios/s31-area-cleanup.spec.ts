// S-31 업무 영역 정리 — 요청 → Admin 확인(삭제 30일 보관) → 정리 대기 → 되살리기 · 거절 · 사용 중지 영향 · 만료 자동 영구 삭제
// (T-P6-801, 역할 시나리오 · D-094 · BH-system-067 ~ 072 · BH-model-003 · 527 · T-P6-207 정리 요청 거절)
// 계정: tmod(담당 시스템 ERP 모델러 — 요청자) → tadm(Admin — area.manage, 요청을 받아 직접 정리 · 되살리기) · 관찰/거부 tmodin(조회 범위 기관 전체 ·
//   담당 ERP — RQMS 영역은 담당 밖) · tda(DA — 모델러 아님) · tbiz(업무 담당자) · tview(조회만).
// 기대 근거(목업 = 사양): docs/ux/mockups/system.html(amenu 184 · 정리 창 226 · 삭제(30일 보관) 168 · 되살리기 169 ~ 171 · 자동 영구 삭제 97 ~ 105) ·
//   assets/app.js · behaviors/system.json 023 · 025 · 048 · 054 · 067 ~ 072 · model.json 003 · 527 · 권한 PERMS area.manage(Admin) · model.edit(모델러).
// - 자료 준비는 공개 API(시스템 · 영역 만들기 · 확정 신청/승인)로, 흐름은 화면으로. API는 확인(GET)과 거부 경로 확인에 쓴다.
// - 만료(30일이 지난 삭제 영역)는 시험 전용 설정 NEODB_HOLD_DAYS=-1(F-903 — 202 지시서 · 통합 시험 p6-202-area-life가 쓰는 수단)로 만든다:
//   이 파일이 그 설정을 준 두 번째 API 프로세스를 같은 DB에 띄워 그 영역만 삭제한다(F-1838 — 같은 실행의 30일 보관 단계와 함께 쓰기 위해).
//   자동 영구 삭제는 Playwright가 띄운 원래 API(보관 30일)에서 Admin이 아닌 사람이 시스템 홈을 열 때 돈다.
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import { expect, request, test, type APIRequestContext, type Browser, type Locator, type Page } from '@playwright/test';
import { AREA_LIFE_AUDIT, AREA_LIFE_DENY } from '../../packages/domain/src/area-life';
import { apiAs } from '../fixtures/dict-changes-data';
import { areasOf, confirmArea, mkArea, mkSystem, startFixedCollab, type SysDef } from '../fixtures/area-admin-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { stopCollab, type CollabHandle } from './collab-server';
import { auditRows, openAs, testPassword } from './support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1600, height: 1000 } });
test.describe.configure({ mode: 'serial', timeout: 120_000 });

resetScenarioBeforeAll();

const ROOT = resolve(__dirname, '../..');
const S = Date.now().toString(36).slice(-4).toUpperCase();
const ERP: SysDef = { code: 'ERP', name: '통합ERP', dbms: 'Oracle', ver: '19c', schema: 'ERP' };
const RQ: SysDef = { code: 'RQMS', name: '요구사항관리', dbms: 'PostgreSQL', ver: '16', schema: 'RQMS' };
const N = { req: `S31요청${S}`, hist: `S31이력${S}`, rq: `S31범위밖${S}`, exp: `S31만료${S}`, live: `S31기간안${S}` };
const A = { req: '', hist: '', rq: '', exp: '', live: '' };
const WHY = `S-31 중복으로 만든 영역 ${S}`;

/** 한국 날짜 + n일(YYYY-MM-DD) */
const kstDay = (plus = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() + plus * 86_400_000));
async function shot(page: Page, name: string): Promise<void> {
  await page.screenshot({ path: resolve(ROOT, 'test-results/s31', `${name}.png`), fullPage: false }).catch(() => undefined);
}

let adm: APIRequestContext | null = null;
let collab: CollabHandle | null = null;
const pages = new Map<string, Page>();
async function as(browser: Browser, baseURL: string | undefined, who: string): Promise<Page> {
  const p = pages.get(who);
  if (p && !p.isClosed()) return p;
  const np = await openAs(browser, baseURL, who);
  pages.set(who, np);
  return np;
}

test.beforeAll(async ({ baseURL }) => {
  test.setTimeout(300_000);
  collab = await startFixedCollab();
  adm = await apiAs(baseURL!, 'tadm');
  await mkSystem(adm, ERP);
  await mkSystem(adm, RQ);
  for (const k of ['req', 'exp', 'live'] as const) A[k] = await mkArea(adm, ERP.code, { name: N[k], owner: 'tmod' });
  A.hist = await mkArea(adm, ERP.code, { name: N.hist, owner: 'tmod' });
  A.rq = await mkArea(adm, RQ.code, { name: N.rq });
  // 확정본 · 결재 이력이 있는 영역(삭제할 수 없고 사용 중지만 — BH-system-045)
  const mod = await apiAs(baseURL!, 'tmod');
  await confirmArea(baseURL!, mod, A.hist, `S31 이력 ${S}`);
  await mod.dispose();
});
test.afterAll(async () => {
  for (const p of pages.values()) await p.context().close().catch(() => undefined);
  pages.clear();
  await adm?.dispose();
  adm = null;
  const h = collab;
  collab = null;
  await stopCollab(h);
});

/** 시스템 홈을 열고 다 그려질 때까지 */
async function home(page: Page, code: string, rest = ''): Promise<void> {
  await page.goto(`/system?system=${code}${rest}`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('group', { name: '작성 상태' })).toBeVisible();
  await page.waitForLoadState('networkidle');
}
const toasts = (p: Page) => p.locator('#toasts');
const row = (p: Page, areaId: string) => p.locator(`#area-${areaId}`);
const menuBtn = (p: Page, areaId: string) => row(p, areaId).getByRole('button', { name: /관리$/ });
async function openMenu(p: Page, areaId: string): Promise<Locator> {
  await menuBtn(p, areaId).click();
  const m = p.getByRole('menu');
  await expect(m).toBeVisible();
  return m;
}
const offDlg = (p: Page) => p.getByRole('dialog', { name: /^‘.+’ (사용 중지|삭제\(30일 보관\))$/ });
const reqDlg = (p: Page, name: string) => p.getByRole('dialog', { name: `‘${name}’ 삭제 요청` });
const archive = (p: Page) => p.locator('#content details').filter({ has: p.locator('summary', { hasText: '보관함' }) });
const archRow = (p: Page, name: string) => archive(p).getByRole('row').filter({ hasText: name });
async function openArchive(p: Page): Promise<void> {
  if ((await archive(p).getAttribute('open')) === null) await archive(p).locator('summary').click();
  await expect(archive(p)).toHaveAttribute('open', '');
}
async function archiveApi(api: APIRequestContext, code: string) {
  const r = await api.get(`/api/v1/systems/${code}/areas/archive`);
  expect(r.status(), `보관함 ${code}`).toBe(200);
  return (await r.json()) as { off: Array<{ id: string; name: string }>; deleted: Array<{ id: string; name: string; purgeDate: string | null; leftText: string | null; expired: boolean }>; holdDays: number };
}
async function errOf(r: Awaited<ReturnType<APIRequestContext['post']>>): Promise<[number, string | undefined, string | undefined, string | undefined]> {
  const b = (await r.json().catch(() => ({}))) as { code?: string; message?: string; detail?: { reason?: string } };
  return [r.status(), b.code, b.detail?.reason, b.message];
}

test('① 담당 모델러(tmod): ⋯ [Admin에게 삭제 요청…] → 요청 사유 → [요청 보내기] — 토스트 · 영역은 그대로 · 감사 ‘업무 영역 삭제 요청’, DA · 업무 담당자 메뉴에는 요청 · 정리 항목 없음', async ({ browser, baseURL }) => {
  const p = await as(browser, baseURL, 'tmod');
  await home(p, ERP.code);
  const m = await openMenu(p, A.req);
  await expect(m.getByRole('menuitem', { name: /^(사용 중지|삭제\(30일 보관\))…$/ }), '모델러는 직접 정리 항목 없음(Admin 전용 — BH-system-025)').toHaveCount(0);
  await m.getByRole('menuitem', { name: 'Admin에게 삭제 요청…' }).click();
  const d = reqDlg(p, N.req);
  await expect(d).toBeVisible();
  await shot(p, '1-request-dialog-tmod');
  await d.getByRole('textbox', { name: '요청 사유' }).fill(WHY);
  await d.getByRole('button', { name: '요청 보내기', exact: true }).click();
  await expect(toasts(p)).toContainText(`Admin에게 ‘${N.req}’ 삭제 요청을 보냈습니다 · 감사 로그에 기록`);
  const live = (await areasOf(adm!, ERP.code)).find((x) => x.id === A.req);
  expect(live, '요청만 — 영역은 사용 중 그대로').toBeTruthy();
  expect(live!.off).toBe(false);
  const ap = await as(browser, baseURL, 'tadm');
  const ev = (await auditRows(ap, N.req)).filter((e) => e.act === AREA_LIFE_AUDIT.request_delete);
  expect(ev, '감사 — 삭제 요청 한 건(요청자 · 사유)').toHaveLength(1);
  expect(ev[0].actor.id).toBe('tmod');
  expect(ev[0].why).toContain(WHY);
  // 모델러가 아닌 역할 — 요청 · 정리 항목이 없다(⋯ 버튼이 있으면 열어서, 없으면 버튼 부재)
  for (const who of ['tda', 'tbiz'] as const) {
    const q = await as(browser, baseURL, who);
    await home(q, ERP.code);
    await expect(row(q, A.req), `${who} 영역 행`).toBeVisible();
    if ((await menuBtn(q, A.req).count()) > 0) {
      const qm = await openMenu(q, A.req);
      await expect(qm.getByRole('menuitem', { name: /삭제 요청|사용 중지|삭제\(30일 보관\)|다른 시스템으로/ }), `${who} 정리 · 요청 항목 없음`).toHaveCount(0);
      await q.keyboard.press('Escape');
    } else {
      await expect(q.getByRole('menuitem', { name: /삭제 요청|사용 중지|삭제\(30일 보관\)/ }), `${who} 정리 · 요청 항목 없음`).toHaveCount(0);
    }
    await shot(q, `1-menu-${who}`);
  }
});

test('② Admin(tadm): 알림 ‘업무 영역 삭제 요청 — <영역>’ → 눌러 정리 창(act=off) → [삭제(30일 보관)] — 표에서 빠지고 보관함 ‘삭제됨’ · ‘30일 뒤 영구 삭제 · <날짜>’ · 감사', async ({ browser, baseURL }) => {
  const p = await as(browser, baseURL, 'tadm');
  await p.goto('/');
  await expect(p.locator('#btn-bell')).toBeVisible();
  await p.locator('#btn-bell').click();
  const panel = p.getByRole('dialog', { name: '알림', exact: true });
  await expect(panel).toBeVisible();
  const it = panel.locator('.ni').filter({ hasText: `업무 영역 삭제 요청 — ${N.req}` });
  await expect(it, 'Admin 알림 — 제목').toHaveCount(1);
  await expect(it, 'Admin 알림 — 요청자 · 사유').toContainText(`시험 모델러(외주) · ${WHY}`);
  await shot(p, '2-notice-tadm');
  await it.click();
  await expect(p).toHaveURL(new RegExp(`/system\\?system=${ERP.code}&area=${A.req}&act=off`));
  const d = offDlg(p);
  await expect(d).toHaveAccessibleName(`‘${N.req}’ 삭제(30일 보관)`);
  await expect(d, '확인 창 — 되살리기 · 자동 영구 삭제 날짜 안내(BH-system-067)').toContainText(kstDay(30));
  await shot(p, '2-delete-dialog-tadm');
  await d.getByRole('button', { name: '삭제(30일 보관)', exact: true }).click();
  await expect(toasts(p)).toContainText('삭제했습니다 — 보관함 › 삭제된 영역에서');
  await expect(row(p, A.req), '사용 중 표에서 빠짐').toHaveCount(0);
  await openArchive(p);
  const r = archRow(p, N.req);
  await expect(r.locator('.badge', { hasText: '삭제됨' })).toBeVisible();
  await expect(r).toContainText(`30일 뒤 영구 삭제 · ${kstDay(30)}`);
  await expect(r.getByRole('button', { name: '되살리기' })).toBeVisible();
  await expect(r.getByRole('button', { name: '영구 삭제' })).toBeVisible();
  await shot(p, '2-archive-tadm');
  const arch = await archiveApi(adm!, ERP.code);
  expect(arch.deleted.find((x) => x.id === A.req), 'API 보관함 — 삭제됨 · 예정일').toMatchObject({ purgeDate: kstDay(30), expired: false });
  const ev = (await auditRows(p, N.req)).filter((e) => e.act === AREA_LIFE_AUDIT.delete);
  expect(ev, '감사 — 삭제(30일 보관) 한 건 · Admin').toHaveLength(1);
  expect(ev[0].actor.id).toBe('tadm');
});

test('③ 정리 대기 영역 — 계정마다: 요청자(tmod) · 조회만(tview)은 보관함에서 보지만 [되살리기] · [영구 삭제] 없음, tmod · tbiz · tview 되살리기 · 영구 삭제 API 403',async ({ browser, baseURL }) => {
  const p = await as(browser, baseURL, 'tmod');
  await home(p, ERP.code);
  await expect(row(p, A.req)).toHaveCount(0);
  await openArchive(p);
  const r = archRow(p, N.req);
  await expect(r.locator('.badge', { hasText: '삭제됨' })).toBeVisible();
  await expect(r.getByRole('button', { name: '되살리기' }), '모델러 — 되살리기 없음').toHaveCount(0);
  await expect(r.getByRole('button', { name: '영구 삭제' }), '모델러 — 영구 삭제 없음').toHaveCount(0);
  await shot(p, '3-archive-tmod');
  // 조회만(tview — 내부 계정이라 조회 범위 기관 전체): 보관함은 보이지만 되살리기 · 영구 삭제 버튼이 없다(BH-system-056 — Admin만)
  const v = await as(browser, baseURL, 'tview');
  await home(v, ERP.code);
  await openArchive(v);
  await expect(archRow(v, N.req).locator('.badge', { hasText: '삭제됨' })).toBeVisible();
  await expect(archRow(v, N.req).getByRole('button', { name: /되살리기|영구 삭제/ }), 'tview — 버튼 없음').toHaveCount(0);
  await shot(v, '3-archive-tview');
  for (const who of ['tmod', 'tbiz', 'tview'] as const) {
    const api = await apiAs(baseURL!, who);
    try {
      expect((await api.post(`/api/v1/areas/${A.req}/revive`, { headers: { 'If-Match': '1' }, data: {} })).status(), `${who} 되살리기 API`).toBe(403);
      expect((await api.post(`/api/v1/areas/${A.req}/purge`, { headers: { 'If-Match': '1' }, data: { confirm: true } })).status(), `${who} 영구 삭제 API`).toBe(403);
    } finally {
      await api.dispose();
    }
  }
  expect((await archiveApi(adm!, ERP.code)).deleted.some((x) => x.id === A.req), '거부 뒤에도 삭제됨 그대로').toBe(true);
});

test('④ 정리 요청 거절(T-P6-207): 담당 밖 모델러(tmodin · RQMS) ⋯ 항목 흐림 + 이유 · API 403 FORBIDDEN_SCOPE not_scope, Admin 단독 403 admin_direct, DA 403 not_modeler — 감사 · 알림 없음', async ({ browser, baseURL }) => {
  const p = await as(browser, baseURL, 'tmodin');
  await home(p, RQ.code);
  const item = (await openMenu(p, A.rq)).getByRole('menuitem', { name: 'Admin에게 삭제 요청…' });
  await expect(item).toHaveAttribute('aria-disabled', 'true');
  const ids = (await item.getAttribute('aria-describedby')) ?? '';
  expect(await p.evaluate((x) => document.getElementById(x)?.textContent ?? '', ids)).toBe(AREA_LIFE_DENY.not_scope.msg({}));
  await shot(p, '4-out-of-scope-tmodin');
  await p.keyboard.press('Escape');
  const cases: Array<[string, string, string, number, string, string]> = [
    ['tmodin', A.rq, '담당 밖 모델러', 403, 'FORBIDDEN_SCOPE', 'not_scope'],
    ['tadm', A.live, 'Admin 단독', 403, 'FORBIDDEN', 'admin_direct'],
    ['tda', A.live, 'DA', 403, 'FORBIDDEN', 'not_modeler'],
  ];
  for (const [who, area, label, st, code, reason] of cases) {
    const api = await apiAs(baseURL!, who);
    try {
      const r = await api.post(`/api/v1/areas/${area}/cleanup-requests`, { data: { why: `S31 거절 ${label}` } });
      expect(await errOf(r), `${label}(${who}) 요청 거절`).toEqual([st, code, reason, AREA_LIFE_DENY[reason as keyof typeof AREA_LIFE_DENY].msg({})]);
    } finally {
      await api.dispose();
    }
  }
  const ap = await as(browser, baseURL, 'tadm');
  for (const n of [N.rq, N.live]) {
    expect((await auditRows(ap, n)).some((e) => e.act === AREA_LIFE_AUDIT.request_delete), `${n} 거절된 요청은 감사 없음`).toBe(false);
  }
  const notes = JSON.stringify(await (await adm!.get('/api/v1/notifications?limit=50')).json());
  expect(notes, '거절된 요청은 Admin 알림 없음').not.toContain('S31 거절');
});

test('⑤ Admin [되살리기] — 사용 중 표로 돌아오고 ‘‘<영역>’을(를) 되살렸습니다 — 삭제하기 전 그대로입니다’ · 감사 ‘삭제(30일 보관)에서 되살림’ · 요청자 화면에도 다시 보임', async ({ browser, baseURL }) => {
  const p = await as(browser, baseURL, 'tadm');
  await home(p, ERP.code);
  await openArchive(p);
  await archRow(p, N.req).getByRole('button', { name: '되살리기' }).click();
  await expect(toasts(p)).toContainText(`‘${N.req}’을(를) 되살렸습니다 — 삭제하기 전 그대로입니다 · 감사 로그에 기록`);
  await expect(row(p, A.req)).toBeVisible();
  await expect(archRow(p, N.req)).toHaveCount(0);
  await shot(p, '5-revived-tadm');
  const ev = (await auditRows(p, N.req)).filter((e) => e.act === AREA_LIFE_AUDIT.revive);
  expect(ev, '감사 — 되살리기 한 건').toHaveLength(1);
  expect(ev[0].why).toContain('삭제(30일 보관)에서 되살림');
  expect((await archiveApi(adm!, ERP.code)).deleted.some((x) => x.id === A.req), 'API 보관함에서 빠짐').toBe(false);
  const m = await as(browser, baseURL, 'tmod');
  await home(m, ERP.code);
  await expect(row(m, A.req), '요청자 화면 — 다시 사용 중').toBeVisible();
});

test('⑥ 이력 있는 영역 사용 중지 → 모델 영향: 담당 모델러가 보관함 링크로 열면 조회 전용 · 토스트 · 편집 도구 흐림 + 이유(BH-model-003)', async ({ browser, baseURL }) => {
  const p = await as(browser, baseURL, 'tadm');
  await home(p, ERP.code);
  await (await openMenu(p, A.hist)).getByRole('menuitem', { name: /^사용 중지…$/ }).click();
  const d = offDlg(p);
  await expect(d).toHaveAccessibleName(`‘${N.hist}’ 사용 중지`);
  await d.getByRole('textbox', { name: '사유 *' }).fill(`S31 사용 중지 ${S}`);
  await d.getByRole('button', { name: '사용 중지', exact: true }).click();
  await expect(toasts(p)).toContainText(`‘${N.hist}’을(를) 사용 중지했습니다 — 아래 보관함에서 다시 쓸 수 있습니다`);
  await expect(row(p, A.hist)).toHaveCount(0);
  expect((await auditRows(p, N.hist)).some((e) => e.act === AREA_LIFE_AUDIT.off && e.why.includes(`S31 사용 중지 ${S}`)), '감사 — 사용 중지 · 사유').toBe(true);
  const m = await as(browser, baseURL, 'tmod');
  await home(m, ERP.code);
  await openArchive(m);
  await archRow(m, N.hist).getByRole('link', { name: N.hist }).click();
  await expect(m).toHaveURL(new RegExp(`/model\\?area=${A.hist}$`));
  await expect(toasts(m)).toContainText('사용 중지한 업무 영역입니다 — 조회 전용 · 다시 쓰려면 시스템 홈 보관함에서 [다시 사용]');
  await expect(m.locator('[aria-disabled="true"][title*="사용 중지한 업무 영역이라 편집할 수 없습니다"]').first()).toBeVisible();
  await shot(m, '6-model-readonly-tmod');
});

// ── 만료 자동 영구 삭제 — 보관 일수 -1(예정일 = 어제)로 삭제하는 두 번째 API ──
async function freePort(): Promise<number> {
  return new Promise((ok, bad) => {
    const s = createServer();
    s.once('error', bad);
    s.listen(0, '127.0.0.1', () => {
      const a = s.address();
      s.close(() => (a && typeof a === 'object' ? ok(a.port) : bad(new Error('빈 포트 없음'))));
    });
  });
}
async function startHoldApi(): Promise<{ proc: ChildProcess; url: string }> {
  const port = await freePort();
  const proc = spawn(process.execPath, ['--env-file-if-exists=.env', 'apps/api/dist/main.js'], {
    cwd: ROOT,
    env: { ...process.env, API_PORT: String(port), NEODB_HOLD_DAYS: '-1' },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let err = '';
  proc.stderr!.on('data', (b: Buffer) => (err = (err + b.toString()).slice(-2000)));
  const url = `http://127.0.0.1:${port}`;
  const until = Date.now() + 90_000;
  for (;;) {
    if (proc.exitCode !== null) throw new Error(`보관 -1 API가 끝났습니다(${proc.exitCode}) — ${err.slice(-300)}`);
    const ok = await fetch(`${url}/healthz`).then((r) => r.ok).catch(() => false);
    if (ok) return { proc, url };
    if (Date.now() > until) {
      proc.kill();
      throw new Error(`보관 -1 API가 90초 안에 뜨지 않았습니다 — ${err.slice(-300)}`);
    }
    await new Promise((r) => setTimeout(r, 500));
  }
}
async function stopProc(proc: ChildProcess | null): Promise<void> {
  if (!proc || proc.exitCode !== null) return;
  await new Promise<void>((ok) => {
    const t = setTimeout(() => ok(), 10_000);
    proc.once('exit', () => {
      clearTimeout(t);
      ok();
    });
    proc.kill();
  });
}

test('⑦ 만료 자동 영구 삭제(BH-system-071): 예정일이 지난 삭제 영역은 Admin이 아닌 사람(tmod)이 시스템 홈을 열 때 영구 삭제 · 감사 ‘시스템’, 기간 안 삭제 영역 · 사용 중지 영역은 그대로', async ({ browser, baseURL }) => {
  test.setTimeout(240_000);
  // 기간 안 — 원래 API(보관 30일)에서 Admin이 화면으로 삭제
  const p = await as(browser, baseURL, 'tadm');
  await home(p, ERP.code);
  await (await openMenu(p, A.live)).getByRole('menuitem', { name: /^삭제\(30일 보관\)…$/ }).click();
  await offDlg(p).getByRole('button', { name: '삭제(30일 보관)', exact: true }).click();
  await expect(toasts(p)).toContainText('삭제했습니다 — 보관함 › 삭제된 영역에서');
  // 만료 — 보관 일수 -1 API에서 Admin이 삭제(예정일 = 어제)
  let hold: { proc: ChildProcess; url: string } | null = null;
  let api2: APIRequestContext | null = null;
  try {
    hold = await startHoldApi();
    api2 = await request.newContext({ baseURL: hold.url });
    expect((await api2.post('/api/v1/auth/login', { data: { id: 'tadm', password: testPassword() } })).status(), '보관 -1 API 로그인').toBe(200);
    const g = await api2.get(`/api/v1/areas/${A.exp}`);
    expect(g.status()).toBe(200);
    const rev = ((await g.json()) as { rev: number }).rev;
    const r = await api2.post(`/api/v1/areas/${A.exp}/cleanup`, { headers: { 'If-Match': String(rev) }, data: { kind: 'delete', why: '' } });
    expect(r.status(), `만료 영역 삭제 — ${await r.text()}`).toBe(200);
  } finally {
    await api2?.dispose();
    await stopProc(hold?.proc ?? null);
  }
  const before = await archiveApi(adm!, ERP.code);
  expect(before.deleted.find((x) => x.id === A.exp), '만료 영역 — 예정일 어제 · 보관 기간 지남').toMatchObject({ purgeDate: kstDay(-1), expired: true, leftText: '보관 기간 지남 — Admin 확인 필요' });
  expect(before.deleted.find((x) => x.id === A.live), '기간 안 영역 — 30일 뒤').toMatchObject({ purgeDate: kstDay(30), expired: false });
  // Admin이 아닌 사람이 시스템 홈을 연다 — 누가 열든 돈다
  const m = await as(browser, baseURL, 'tmod');
  await home(m, ERP.code);
  await expect
    .poll(async () => (await archiveApi(adm!, ERP.code)).deleted.some((x) => x.id === A.exp), { timeout: 20_000, message: '만료 영역이 영구 삭제됨' })
    .toBe(false);
  const after = await archiveApi(adm!, ERP.code);
  expect(after.deleted.some((x) => x.id === A.live), '기간 안 삭제 영역 그대로').toBe(true);
  expect(after.off.some((x) => x.id === A.hist), '사용 중지(이력) 영역 그대로').toBe(true);
  expect((await areasOf(adm!, ERP.code)).some((x) => x.id === A.req), '사용 중 영역 그대로').toBe(true);
  const auto = (await auditRows(p, N.exp)).filter((e) => e.act === AREA_LIFE_AUDIT.auto_purge);
  expect(auto, '감사 — 자동 영구 삭제 한 건').toHaveLength(1);
  expect(auto[0].actor.id === null || auto[0].actor.id === 'system', `감사 한 사람 id는 사람 계정이 아님(${auto[0].actor.id})`).toBe(true);
  // 한 사람 이름 ‘시스템’(목업 who) 판정은 ⑧에서(알려진 결함과 함께 — 이 단계가 막혀 뒤 단계가 안 도는 일이 없게)
  expect(auto[0].why).toMatch(/^삭제\(30일 보관\) 기간 만료 · 예정일 \d{4}-\d{2}-\d{2} · 엔터티 \d+개와 작업 내용 영구 삭제\(자동\)$/);
  for (const n of [N.live, N.hist, N.req]) {
    expect((await auditRows(p, n)).some((e) => e.act === AREA_LIFE_AUDIT.auto_purge), `${n} 자동 영구 삭제 기록 없음`).toBe(false);
  }
  // 화면 — Admin 보관함: 기간 안 영역은 남고 만료 영역은 없다
  await home(p, ERP.code);
  await openArchive(p);
  await expect(archRow(p, N.live)).toContainText(`30일 뒤 영구 삭제 · ${kstDay(30)}`);
  await expect(archive(p)).not.toContainText(N.exp);
  await shot(p, '7-auto-purged-tadm');
});

// 마지막 단계 — 판정 두 가지를 모두 본다(expect.soft: 하나가 실패해도 다른 하나를 판정하고, 시험은 실패로 남는다 · 앞 단계를 막지 않게 맨 끝)
test('⑧ 자동 영구 삭제 감사의 한 사람 ‘시스템’(API · 감사 화면, BH-system-071) · 정리 대기(삭제 30일 보관) 영역의 모델 열기 — 조회 전용 · 안내 · 편집 흐림(BH-model-527)', async ({ browser, baseURL }) => {
  // (가) 감사 — 목업 audOf who ‘시스템’(system.html 105 · AREA_AUTO_PURGE_ACTOR)
  const p = await as(browser, baseURL, 'tadm');
  const auto = (await auditRows(p, N.exp)).filter((e) => e.act === AREA_LIFE_AUDIT.auto_purge);
  expect.soft(auto[0]?.actor.name, '감사 API — 한 사람 이름 = 시스템').toBe('시스템');
  await p.goto(`/audit?q=${encodeURIComponent(N.exp)}`);
  const arow = p.locator('table.tbl tbody tr', { hasText: AREA_LIFE_AUDIT.auto_purge });
  await expect(arow, '감사 화면 — 자동 영구 삭제 행').toHaveCount(1);
  await expect.soft(arow, '감사 화면 — 한 사람 ‘시스템’').toContainText('시스템');
  await shot(p, '8-audit-auto-purge-tadm');
  // (나) 모델 — 삭제(30일 보관) 영역을 담당 모델러가 연다
  const m = await as(browser, baseURL, 'tmod');
  await m.goto(`/model?area=${A.live}`);
  await expect.soft(m.getByText(/되살리려면 시스템 홈 보관함에서 \[되살리기\]/).first(), '모델 — 되살리기 안내').toBeVisible();
  await expect.soft(m.locator('[aria-disabled="true"][title*="사용 중지 · 삭제한 업무 영역입니다"]').first(), '모델 — 편집 흐림 + 이유').toBeVisible();
  await shot(m, '8-model-deleted-tmod');
});
