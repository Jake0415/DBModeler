// 시스템 홈(SC-30 · system.html) 업무 영역 정리 E2E — T-P3-030(P1 ~ P2 추적 행 채우기 · F-837).
// 기대 근거(목업 = 사양): docs/ux/mockups/system.html(머리 27 · 보관함 45 ~ 49 · 창 54 ~ 84 · amenu 196 ~ 200 · move 200 ~ 219 · off 220 ~ 233 · req 234 ~ 244
//   · 실행 251 ~ 268 · 보관함 269 ~ 300 · 모두 옮기기 301 ~ 344 · 주소 345) + assets/app.js(areaActWhy 286 ~ 293) + behaviors/system.json.
// - 실제 브라우저 · 실제 API. 파일 시작 · 끝에 DB를 시드 TEMPLATE에서 다시 만든다(resetScenarioBeforeAll). 자료는 API로만(fixtures/area-admin-data).
// - T-P6-402(P6)에서 옮기기 · 복제 · 사용 중지 · 삭제 · 보관함 · 모두 옮기기 화면을 만들어 fixme를 풀었다(단언은 그대로 — D-091). 남은 fixme는 행마다 사유(F-1838).
// - 행 문구와 지금 목업(W-6 · 30일 보관)이 다른 곳은 목업을 따른다: 046 · 049 ‘삭제’ → ‘삭제(30일 보관)’ · 054 요약 ‘사용 중지 · 삭제한 업무 영역’ ·
//   050 결재 중 영역은 ⋯ 항목이 흐려지고(이유), 창 배너는 창을 연 뒤 결재가 시작됐을 때.
// - BH-system-053(사용 중지한 영역이 없으면 보관함 숨김)은 시험을 만들지 않는다 — 지금 목업(W-6 · WC-15)은 보관함을 늘 두고 빈 상태를 보여 072가 대신한다(D-094 3 · F-902).
import { randomUUID } from 'node:crypto';
import { expect, type APIRequestContext, type Browser, type Locator, type Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { apiAs } from '../fixtures/dict-changes-data';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { okRows } from '../fixtures/model-def-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { areasOf, confirmArea, importArea, mkArea, mkSystem, startFixedCollab, submitArea, type SysDef } from '../fixtures/area-admin-data';
import { addEntity, liveItems, transactAtomic, type AttrInput, type EntityInput } from '../../packages/model-doc/src/index';
import { CollabClient, sidOf, stopCollab, waitUntil, type CollabHandle } from '../scenarios/collab-server';
import { auditRows, loginWith, openAs, testPassword } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1600, height: 1000 } });
test.describe.configure({ timeout: 120_000 });

resetScenarioBeforeAll();

// T-P6-402: 화면 · API(T-P6-101 · 202)가 생겨 describe 단위 fixme를 풀었다. 남은 fixme는 행마다 사유를 단다.
// 작업본을 바꿔야 하는 옮기기(타입 변환 · 다시 잇기) · 복제 · 모두 처리 실행(040 · 043 · 062 ~ 064)은 T-P6-303 병합(collab 작업본 포트)으로 풀었다(수정 1 TP6402-01) —
// 각 describe가 실제 collab을 띄우고(startFixedCollab) Playwright가 API에 collab RPC 환경을 넘긴다.

const S = Date.now().toString(36).slice(-4).toUpperCase();
const ERP: SysDef = { code: 'ERP', name: '통합ERP', dbms: 'Oracle', ver: '19c', schema: 'ERP' };
const RQ: SysDef = { code: 'RQMS', name: '요구사항관리', dbms: 'PostgreSQL', ver: '16', schema: 'RQMS' };
const NOMO: SysDef = { code: 'NOMO', name: '무담당시스템', dbms: 'Oracle', ver: '19c', schema: 'NOMO' };
const LONE: SysDef = { code: 'LONE', name: '홀로시스템', dbms: 'Oracle', ver: '19c', schema: 'LONE' };
const BLK: SysDef = { code: 'BLK', name: '일괄원본', dbms: 'Oracle', ver: '19c', schema: 'BLK' };
const BSK: SysDef = { code: 'BSK', name: '일괄건너뜀', dbms: 'Oracle', ver: '19c', schema: 'BSK' };

let adm: APIRequestContext | null = null;
async function admin(baseURL: string): Promise<APIRequestContext> {
  adm ??= await apiAs(baseURL, 'tadm');
  return adm;
}
const made = new Set<string>();
/** 시스템을 한 번만 만든다(등록 순서 = ERP → RQMS → NOMO — 가장 최근 등록 = NOMO) */
async function ensureSystems(baseURL: string, list: SysDef[] = [ERP, RQ, NOMO]): Promise<void> {
  const a = await admin(baseURL);
  for (const s of list) {
    if (made.has(s.code)) continue;
    await mkSystem(a, s);
    made.add(s.code);
  }
}
async function areaIn(baseURL: string, code: string, areaId: string) {
  return (await areasOf(await admin(baseURL), code)).find((x) => x.id === areaId);
}

const pages = new Map<string, Page>();
async function as(browser: Browser, baseURL: string | undefined, who: string): Promise<Page> {
  const p = pages.get(who);
  if (p && !p.isClosed()) return p;
  const np = await openAs(browser, baseURL, who);
  pages.set(who, np);
  return np;
}
test.afterAll(async () => {
  for (const p of pages.values()) await p.context().close().catch(() => undefined);
  pages.clear();
  await adm?.dispose();
  adm = null;
});

/** 시스템 홈을 열고 다 그려질 때까지(머리 · 칩 · 표) */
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
const MOVE_ITEM = '다른 시스템으로 옮기기 · 복제';
const moveDlg = (p: Page) => p.getByRole('dialog', { name: /^다른 시스템으로 (옮기기|복제)$/ });
const offDlg = (p: Page) => p.getByRole('dialog', { name: /^‘.+’ (사용 중지|삭제\(30일 보관\))$/ });
const bulkDlg = (p: Page) => p.getByRole('dialog', { name: '사용 중인 업무 영역 모두 다른 시스템으로' });
const purgeDlg = (p: Page) => p.getByRole('dialog', { name: /^‘.+’ 영구 삭제$/ });
const bulkBtn = (p: Page) => p.getByRole('button', { name: '사용 중인 영역 모두 옮기기 · 복제', exact: true });
const archive = (p: Page) => p.locator('#content details').filter({ has: p.locator('summary', { hasText: '보관함' }) });
const archRow = (p: Page, name: string) => archive(p).getByRole('row').filter({ hasText: name });
/** 옵션 글 ‘<시스템 이름> · …’로 대상 시스템을 고른다(값은 제품이 정한다) */
async function pickTarget(sel: Locator, sysName: string): Promise<void> {
  const v = await sel.locator('option').filter({ hasText: new RegExp(`^${sysName} · `) }).first().getAttribute('value');
  expect(v, `${sysName} 옵션`).toBeTruthy();
  await sel.selectOption(v!);
}
/** 한국 날짜 + n일(YYYY-MM-DD) — 30일 보관 자동 영구 삭제일 */
const kstDay = (plus = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() + plus * 86_400_000));
async function openMove(p: Page, areaId: string): Promise<Locator> {
  await (await openMenu(p, areaId)).getByRole('menuitem', { name: MOVE_ITEM }).click();
  const d = moveDlg(p);
  await expect(d).toBeVisible();
  return d;
}

// ─────────────────────────────────────────────────────────────────────────────
// 다른 사용 시스템이 없을 때 — 등록 순서가 맞아야 하므로(LONE 하나만 있는 때) 시스템을 따로 만든다
test.describe('옮길 시스템 없음', () => {
  let area = '';
  let lone: APIRequestContext;
  test.beforeAll(async ({ baseURL }) => {
    lone = await apiAs(baseURL!, 'tadm');
    // 이 파일의 다른 시스템보다 먼저 — 자기 시스템만 있는 DB(시드에는 catalog가 없다 — D-043)
    const r = await lone.get('/api/v1/systems');
    expect(((await r.json()) as { items: unknown[] }).items, '시스템이 아직 없음').toHaveLength(0);
    await mkSystem(lone, LONE);
    area = await mkArea(lone, LONE.code, { name: `홀로${S}` });
  });
  test.afterAll(async () => {
    await lone?.dispose();
  });

  test('[BH-system-036] 옮길 수 있는 다른 시스템이 없을 때 — 목록 ‘옮길 수 있는 시스템이 없습니다’ · ‘설정 › 시스템’ 링크 · 버튼 비활성 · 포커스 [취소]', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tadm');
    await home(p, LONE.code);
    const d = await openMove(p, area);
    await expect(d.getByLabel('대상 시스템', { exact: true }).locator('option')).toHaveText(['옮길 수 있는 시스템이 없습니다']);
    await expect(d.getByRole('link', { name: '설정 › 시스템' })).toHaveAttribute('href', /\/settings#sys$/);
    await expect(d.getByRole('button', { name: '옮기기', exact: true })).toBeDisabled();
    await expect(d.getByRole('button', { name: '취소', exact: true })).toBeFocused();
  });

  test('[BH-system-008] 머리 [사용 중인 영역 모두 옮기기 · 복제] — 사용 중인 영역이 있어도 다른 사용 시스템이 없으면 숨김', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tadm');
    await home(p, LONE.code);
    await expect(row(p, area)).toBeVisible();
    await expect(bulkBtn(p)).toHaveCount(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 지금 제품으로 판정하는 행 — Admin이 아닌 역할에는 정리 항목이 없고 주소로도 열리지 않는다
test.describe('정리 메뉴 — Admin 아닌 역할', () => {
  let area = '';
  test.beforeAll(async ({ baseURL }) => {
    await ensureSystems(baseURL!);
    area = await mkArea(await admin(baseURL!), ERP.code, { name: `정리숨김${S}`, owner: 'tmod' });
  });

  test('[BH-system-025] ⋯ 메뉴에 ‘다른 시스템으로 옮기기 · 복제’ · ‘사용 중지 · 삭제’ 없음(Admin 전용 — R-17), ?area=…&act=move|off로 열어도 실행 안 됨', async ({ browser, baseURL }) => {
    for (const who of ['tmod', 'tda', 'tbiz']) {
      const p = await as(browser, baseURL, who);
      await home(p, ERP.code);
      await expect(row(p, area), `${who} 영역 행`).toBeVisible();
      // 메뉴가 있는 역할(모델러)은 메뉴를 연 채로 항목 부재를 단언한다 — 없는 역할은 ⋯ 버튼 자체가 없다(열 메뉴가 없음)
      if ((await menuBtn(p, area).count()) > 0) {
        const m = await openMenu(p, area);
        await expect(m.getByRole('menuitem'), `${who} 메뉴 항목이 그려짐`).not.toHaveCount(0);
        await expect(m.getByRole('menuitem', { name: MOVE_ITEM }), `${who} 열린 메뉴에 옮기기 · 복제 항목 없음`).toHaveCount(0);
        await expect(m.getByRole('menuitem', { name: /^(사용 중지|삭제\(30일 보관\))…$/ }), `${who} 열린 메뉴에 사용 중지 · 삭제 항목 없음`).toHaveCount(0);
        await expect(m.getByRole('menuitem', { name: /다른 시스템으로|사용 중지|삭제\(30일 보관\)/ }), `${who} 열린 메뉴에 정리 항목 없음(이름 변형 포함)`).toHaveCount(0);
        await p.keyboard.press('Escape');
      } else {
        await expect(row(p, area).getByRole('button', { name: /관리$/ }), `${who} ⋯ 관리 버튼 없음`).toHaveCount(0);
        await expect(p.getByRole('menuitem', { name: /다른 시스템으로|사용 중지|삭제\(30일 보관\)/ }), `${who} 화면에 정리 항목 없음`).toHaveCount(0);
      }
      // 주소(?act=move|off)로 와도 직접 정리 창(옮기기 · 사용 중지 · 삭제)은 열리지 않고 영역도 그대로다.
      // 담당 모델러의 act=off → [Admin에게 삭제 요청] 창 분기(목업 system.html 345 · W-7)는 아래 fixme 시험이 본다.
      for (const act of ['move', 'off']) {
        await home(p, ERP.code, `&area=${area}&act=${act}`);
        await expect(row(p, area), `${who} act=${act} 뒤에도 표`).toBeVisible();
        await expect(moveDlg(p), `${who} act=${act} 옮기기 창 안 열림`).toHaveCount(0);
        await expect(offDlg(p), `${who} act=${act} 사용 중지 · 삭제 창 안 열림`).toHaveCount(0);
        const now = await areaIn(baseURL!, ERP.code, area);
        expect(now, `${who} act=${act} 영역이 그대로 ${ERP.code}에`).toBeTruthy();
        expect(now!.off, `${who} act=${act} 사용 중지 안 됨`).toBe(false);
      }
    }
  });

  test('[BH-system-025] 담당 모델러가 ?area=…&act=off로 오면 직접 정리 대신 ‘Admin에게 삭제 요청’ 창이 열림(목업 system.html 345 · W-7)', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    await home(p, ERP.code, `&area=${area}&act=off`);
    const d = p.getByRole('dialog', { name: `‘정리숨김${S}’ 삭제 요청` });
    await expect(d, '삭제 요청 창').toBeVisible();
    await expect(d.getByRole('textbox', { name: '요청 사유' })).toBeVisible();
    await expect(offDlg(p), '직접 사용 중지 · 삭제 창은 아님').toHaveCount(0);
    expect((await areaIn(baseURL!, ERP.code, area))?.off, '창만 열림 — 영역은 그대로').toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
test.describe('다른 시스템으로 옮기기 · 복제 창', () => {
  let collab: CollabHandle | null = null;
  const A = { plain: '', typed: '', conf: '', conf2: '', review: '', dup: '', fail: '' };
  const N = { plain: `옮김${S}`, typed: `타입${S}`, conf: `확정${S}`, conf2: `복제실패${S}`, review: `검토${S}`, dup: `같은${S}`, fail: `옮김실패${S}` };
  test.beforeAll(async ({ baseURL }) => {
    test.setTimeout(300_000);
    collab = await startFixedCollab();
    await ensureSystems(baseURL!);
    const a = await admin(baseURL!);
    const mod = await apiAs(baseURL!, 'tmod');
    const worker = await startImportWorker();
    try {
      A.typed = await importArea(mod, ERP.code, N.typed, okRows(`P3M${S}`));
    } finally {
      stopImportWorker(worker);
    }
    A.plain = await mkArea(a, ERP.code, { name: N.plain, owner: 'tmod' });
    A.conf = await mkArea(a, ERP.code, { name: N.conf });
    A.conf2 = await mkArea(a, ERP.code, { name: N.conf2 });
    A.review = await mkArea(a, ERP.code, { name: N.review });
    A.dup = await mkArea(a, ERP.code, { name: N.dup });
    await mkArea(a, RQ.code, { name: N.dup });
    A.fail = await mkArea(a, ERP.code, { name: N.fail });
    await confirmArea(baseURL!, mod, A.conf, `P3 확정 ${S}`);
    await confirmArea(baseURL!, mod, A.conf2, `P3 확정2 ${S}`);
    await submitArea(mod, A.review, `P3 검토 ${S}`);
    await mod.dispose();
  });
  test.afterAll(async () => {
    const h = collab;
    collab = null;
    await stopCollab(h);
  });

  test('[BH-system-033] 확정본 · 결재 이력이 없는 영역 — 제목 ‘다른 시스템으로 옮기기’ · 안내 · [옮기기]', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tadm');
    await home(p, ERP.code);
    const d = await openMove(p, A.plain);
    await expect(d).toHaveAccessibleName('다른 시스템으로 옮기기');
    await expect(d).toContainText('확정본 · 결재 이력이 없어 영역을 그대로 옮깁니다.');
    await expect(d.getByRole('button', { name: '옮기기', exact: true })).toBeVisible();
    await expect(d.getByLabel('복제본 이름')).toBeHidden();
    await d.getByRole('button', { name: '취소', exact: true }).click();
  });

  test('[BH-system-034] 확정본 · 결재 이력이 있는 영역 — 제목 ‘다른 시스템으로 복제’ · 배너 · ‘복제본 이름’ · [복제]', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tadm');
    await home(p, ERP.code);
    const d = await openMove(p, A.conf);
    await expect(d).toHaveAccessibleName('다른 시스템으로 복제');
    await expect(d).toContainText('확정본 · 결재 이력이 있어 옮길 수 없습니다.');
    await expect(d.getByLabel('복제본 이름')).toHaveValue(N.conf);
    await expect(d.getByRole('button', { name: '복제', exact: true })).toBeVisible();
    await d.getByRole('button', { name: '취소', exact: true }).click();
  });

  test('[BH-system-035] 창 열림 — 대상 목록 = 지금 시스템을 뺀 사용 시스템, 가장 최근 등록 시스템이 골라짐', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tadm');
    await home(p, ERP.code);
    const d = await openMove(p, A.plain);
    const sel = d.getByLabel('대상 시스템', { exact: true });
    const opts = (await sel.locator('option').allTextContents()).map((t) => t.trim());
    expect(opts.some((t) => t.startsWith(`${ERP.name} · `)), '지금 시스템 빠짐').toBe(false);
    expect(opts.some((t) => t.startsWith(`${RQ.name} · `)), RQ.name).toBe(true);
    expect(opts.some((t) => t.startsWith(`${NOMO.name} · `)), NOMO.name).toBe(true);
    await expect(sel.locator('option:checked'), '가장 최근 등록(NOMO)').toHaveText(new RegExp(`^${NOMO.name} · `));
    await expect(sel).toBeFocused();
    await d.getByRole('button', { name: '취소', exact: true }).click();
  });

  test('[BH-system-037] 대상 시스템을 바꿀 때마다 영향 목록 갱신 — 타입 변환 수 · 같은 DBMS · 모델러 없음 경고 · 버전 안내', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tadm');
    await home(p, ERP.code);
    const d = await openMove(p, A.typed);
    const sel = d.getByLabel('대상 시스템', { exact: true });
    await pickTarget(sel, NOMO.name);
    await expect(d).toContainText('컬럼 타입은 그대로입니다(같은 DBMS)');
    await expect(d).toContainText(`${NOMO.name}을(를) 맡은 모델러가 없습니다`);
    await expect(d.getByRole('link', { name: '설정 › 사용자 · 역할' })).toHaveAttribute('href', /\/settings#users$/);
    await expect(d).toContainText('버전 · 작업 내용은 그대로입니다 · 감사 로그에 남습니다');
    await pickTarget(sel, RQ.name);
    await expect(d).toContainText(/컬럼 타입 [1-9]\d*개를 PostgreSQL에 맞게 바꿉니다/);
    await expect(d).not.toContainText('컬럼 타입은 그대로입니다(같은 DBMS)');
    await expect(d).toContainText('버전 · 작업 내용은 그대로입니다 · 감사 로그에 남습니다');
    await d.getByRole('button', { name: '취소', exact: true }).click();
  });

  test('[BH-system-038] 대상 시스템에 같은 이름의 영역 — ‘…같은 이름의 업무 영역이 있어 옮길 수 없습니다 — 먼저 [영역 정보 수정]으로 이름을 바꾸세요’ · [옮기기] 비활성', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tadm');
    await home(p, ERP.code);
    const d = await openMove(p, A.dup);
    await pickTarget(d.getByLabel('대상 시스템', { exact: true }), RQ.name);
    await expect(d).toContainText(`${RQ.name}에 같은 이름의 업무 영역이 있어 옮길 수 없습니다 — 먼저 [영역 정보 수정]으로 이름을 바꾸세요`);
    await expect(d.getByRole('button', { name: '옮기기', exact: true })).toBeDisabled();
    await d.getByRole('button', { name: '취소', exact: true }).click();
  });

  test('[BH-system-039] 결재가 진행 중인 영역 — 경고 배너 · ‘결재함 열기’ · 실행 버튼 비활성 · 포커스 [취소]', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tadm');
    await home(p, ERP.code);
    const d = await openMove(p, A.review);
    await expect(d).toContainText('결재가 진행 중입니다 — 결재함에서 회수한 뒤 다시 하세요');
    await expect(d.getByRole('link', { name: '결재함 열기' })).toHaveAttribute('href', /\/approvals/);
    await expect(d.getByRole('button', { name: /^(옮기기|복제)$/ })).toBeDisabled();
    await expect(d.getByRole('button', { name: '취소', exact: true })).toBeFocused();
    await d.getByRole('button', { name: '취소', exact: true }).click();
  });

  test('[BH-system-041] [옮기기] — 창을 연 뒤 대상에 같은 이름이 생겨 실행 중 실패: 토스트 ‘옮기지 못했습니다 — 이름이 겹치거나 상태가 바뀌었습니다’', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tadm');
    await home(p, ERP.code);
    const d = await openMove(p, A.fail);
    await pickTarget(d.getByLabel('대상 시스템', { exact: true }), RQ.name);
    await expect(d.getByRole('button', { name: '옮기기', exact: true })).toBeEnabled();
    await mkArea(await admin(baseURL!), RQ.code, { name: N.fail });
    await d.getByRole('button', { name: '옮기기', exact: true }).click();
    await expect(toasts(p)).toContainText('옮기지 못했습니다 — 이름이 겹치거나 상태가 바뀌었습니다');
    expect((await areaIn(baseURL!, ERP.code, A.fail))?.systemCode, '옮겨지지 않음').toBe(ERP.code);
    await d.getByRole('button', { name: '취소', exact: true }).click();
  });

  test('[BH-system-042] [복제] — 복제본 이름이 대상에 이미 있음: 이름 칸 아래 ‘<시스템>에 같은 이름의 업무 영역이 있습니다’ · 포커스', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tadm');
    await home(p, ERP.code);
    const d = await openMove(p, A.conf);
    await pickTarget(d.getByLabel('대상 시스템', { exact: true }), RQ.name);
    const nm = d.getByLabel('복제본 이름');
    await nm.fill(N.dup);
    await d.getByRole('button', { name: '복제', exact: true }).click();
    await expect(d).toContainText(`${RQ.name}에 같은 이름의 업무 영역이 있습니다`);
    await expect(nm).toHaveAttribute('aria-invalid', 'true');
    await expect(nm).toBeFocused();
    await d.getByRole('button', { name: '취소', exact: true }).click();
  });

  test('[BH-system-044] [복제] — 창을 연 뒤 대상에 같은 이름이 생겨 실패: 토스트 ‘복제하지 못했습니다 — 새로고침한 뒤 다시 하세요’', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tadm');
    await home(p, ERP.code);
    const d = await openMove(p, A.conf2);
    await pickTarget(d.getByLabel('대상 시스템', { exact: true }), RQ.name);
    const copyName = `복제실패본${S}`;
    await d.getByLabel('복제본 이름').fill(copyName);
    await mkArea(await admin(baseURL!), RQ.code, { name: copyName });
    await d.getByRole('button', { name: '복제', exact: true }).click();
    await expect(toasts(p)).toContainText('복제하지 못했습니다 — 새로고침한 뒤 다시 하세요');
    expect((await areasOf(await admin(baseURL!), RQ.code)).filter((x) => x.name === copyName), '복제본을 더 만들지 않음').toHaveLength(1);
    await d.getByRole('button', { name: '취소', exact: true }).click();
  });

  test('[BH-system-043] [복제] — 대상에 v1 작업 중 복제본 · 원본 시스템 홈에 머문 채 원본 ‘사용 중지’ 창(배너 · ‘복제본 열기’ · 사유 미리 채움)', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tadm');
    await home(p, ERP.code);
    const d = await openMove(p, A.conf);
    await pickTarget(d.getByLabel('대상 시스템', { exact: true }), RQ.name);
    const copyName = `복제본${S}`;
    await d.getByLabel('복제본 이름').fill(copyName);
    await d.getByRole('button', { name: '복제', exact: true }).click();
    await expect(p).toHaveURL((u) => u.pathname === '/system' && u.searchParams.get('system') === ERP.code);
    await expect(toasts(p)).toContainText(`${RQ.name}에 ‘${copyName}’을(를) 복제했습니다 — v1 작업 중`);
    const off = offDlg(p);
    await expect(off).toHaveAccessibleName(`‘${N.conf}’ 사용 중지`);
    await expect(off).toContainText(`${RQ.name}에 복제본 ‘${copyName}’을(를) 만들었습니다.`);
    const copy = (await areasOf(await admin(baseURL!), RQ.code)).find((x) => x.name === copyName);
    expect(copy, '대상 시스템에 복제본').toBeTruthy();
    expect(copy!.version, '복제본 v1 작업 중').toMatchObject({ ver: 1, state: 'edit' });
    await expect(off.getByRole('link', { name: '복제본 열기' })).toHaveAttribute('href', new RegExp(`/model\\?area=${copy!.id}$`));
    await expect(off.getByRole('textbox', { name: /^사유/ })).toHaveValue(`‘${RQ.name}’ 시스템으로 복제함 — 복제본 ‘${copyName}’`);
    expect((await areaIn(baseURL!, ERP.code, A.conf))?.off, '원본은 아직 사용 중').toBe(false);
    await off.getByRole('button', { name: '취소', exact: true }).click();
  });

  test('[BH-system-040] [옮기기] — 대상 시스템으로 옮겨지고 새로고침 후 ‘‘<영역>’을(를) <시스템>(으)로 옮겼습니다 · 컬럼 타입 <n>개 변환 · 감사 로그에 기록’ · 표에서 빠짐', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tadm');
    await home(p, ERP.code);
    const d = await openMove(p, A.typed);
    await pickTarget(d.getByLabel('대상 시스템', { exact: true }), RQ.name);
    await d.getByRole('button', { name: '옮기기', exact: true }).click();
    await expect(toasts(p)).toContainText(new RegExp(`‘${N.typed}’을\\(를\\) ${RQ.name}\\(으\\)로 옮겼습니다 · 컬럼 타입 [1-9]\\d*개 변환 · 감사 로그에 기록`));
    await expect(row(p, A.typed)).toHaveCount(0);
    expect((await areaIn(baseURL!, RQ.code, A.typed))?.systemCode, '대상 시스템에').toBe(RQ.code);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
test.describe('사용 중지 · 삭제(30일 보관) · 보관함', () => {
  let collab: CollabHandle | null = null;
  const A = { hist: '', del: '', late: '', revive: '', race: '', purge: '', req: '' };
  const N = { hist: `중지${S}`, del: `삭제${S}`, late: `늦은결재${S}`, revive: `되살림${S}`, race: `경합${S}`, purge: `영구${S}`, req: `요청${S}` };
  let reqRq = '';
  test.beforeAll(async ({ baseURL }) => {
    test.setTimeout(300_000);
    collab = await startFixedCollab();
    await ensureSystems(baseURL!);
    const a = await admin(baseURL!);
    const mod = await apiAs(baseURL!, 'tmod');
    A.hist = await mkArea(a, ERP.code, { name: N.hist });
    await confirmArea(baseURL!, mod, A.hist, `P3 중지 ${S}`);
    for (const k of ['del', 'late', 'revive', 'race', 'purge', 'req'] as const) A[k] = await mkArea(a, ERP.code, { name: N[k], owner: 'tmod' });
    reqRq = await mkArea(a, RQ.code, { name: `요청범위밖${S}` });
    await mod.dispose();
  });
  test.afterAll(async () => {
    const h = collab;
    collab = null;
    await stopCollab(h);
  });
  async function openOff(p: Page, areaId: string, item: RegExp): Promise<Locator> {
    await (await openMenu(p, areaId)).getByRole('menuitem', { name: item }).click();
    const d = offDlg(p);
    await expect(d).toBeVisible();
    return d;
  }
  async function softDelete(p: Page, areaId: string): Promise<void> {
    await home(p, ERP.code);
    const d = await openOff(p, areaId, /^삭제\(30일 보관\)…$/);
    await d.getByRole('button', { name: '삭제(30일 보관)', exact: true }).click();
    await expect(toasts(p)).toContainText('삭제했습니다 — 보관함 › 삭제된 영역에서');
  }

  test('[BH-system-045][BH-system-067] 이력 있는 영역 — ⋯ ‘사용 중지…’, 창 제목 ‘‘<영역>’ 사용 중지’ · 삭제할 수 없는 이유 · 보관 안내 · ‘사유 *’ · [사용 중지] · 포커스 사유', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tadm');
    await home(p, ERP.code);
    const m = await openMenu(p, A.hist);
    await expect(m.getByRole('menuitem', { name: /^삭제\(30일 보관\)…$/ }), '067 이력 있으면 삭제 항목 없음').toHaveCount(0);
    await m.getByRole('menuitem', { name: '사용 중지…' }).click();
    const d = offDlg(p);
    await expect(d).toHaveAccessibleName(`‘${N.hist}’ 사용 중지`);
    await expect(d).toContainText(/이력이 있어 삭제할 수 없습니다\(확정본 v1 · 결재 문서 1건\)/);
    await expect(d).toContainText('사용 중지하면 트리 · 시스템 홈에서 숨고, 이력과 결재 기록은 그대로 남습니다. 아래 ‘보관함’에서 언제든 다시 쓸 수 있습니다.');
    await expect(d.getByRole('textbox', { name: '사유 *' })).toBeFocused();
    await expect(d.getByRole('button', { name: '사용 중지', exact: true })).toBeVisible();
  });

  test('[BH-system-047] 사유 없이 [사용 중지] — 사유 칸 오류 표시 · 포커스 · 토스트 ‘사유를 입력하세요’', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tadm');
    const d = offDlg(p);
    if (!(await d.isVisible())) {
      await home(p, ERP.code);
      await openOff(p, A.hist, /^사용 중지…$/);
    }
    const why = d.getByRole('textbox', { name: '사유 *' });
    await why.fill('');
    await d.getByRole('button', { name: '사용 중지', exact: true }).click();
    await expect(why).toHaveAttribute('aria-invalid', 'true');
    await expect(why).toBeFocused();
    await expect(toasts(p)).toContainText('사유를 입력하세요');
    expect((await areaIn(baseURL!, ERP.code, A.hist))?.off, '사용 중지 안 됨').toBe(false);
  });

  test('[BH-system-048] 사유 입력 후 [사용 중지] — 표에서 빠짐 · ‘…사용 중지했습니다 — 아래 보관함에서 다시 쓸 수 있습니다’ · 보관함 펼쳐짐 · 감사 로그', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tadm');
    await home(p, ERP.code);
    const d = await openOff(p, A.hist, /^사용 중지…$/);
    await d.getByRole('textbox', { name: '사유 *' }).fill(`P3COV 중복 정리 ${S}`);
    await d.getByRole('button', { name: '사용 중지', exact: true }).click();
    await expect(toasts(p)).toContainText(`‘${N.hist}’을(를) 사용 중지했습니다 — 아래 보관함에서 다시 쓸 수 있습니다`);
    await expect(row(p, A.hist)).toHaveCount(0);
    await expect(archive(p)).toHaveAttribute('open', '');
    await expect(archRow(p, N.hist)).toBeVisible();
    expect((await areaIn(baseURL!, ERP.code, A.hist))?.off, 'API 사용 중지').toBe(true);
    const ev = await auditRows(p, N.hist);
    expect(ev.some((e) => /사용 중지/.test(e.act) && e.why.includes(`P3COV 중복 정리 ${S}`)), '감사 로그 — 사용 중지 · 사유').toBe(true);
  });

  test('[BH-system-054] 사용 중지한 영역이 있을 때 — ‘보관함 <n> — …’ 아래 영역 · 버전 · 사유 · 중지한 사람과 시각, 이름은 model?area=<id> 링크', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    await home(p, ERP.code);
    await expect(archive(p).locator('summary')).toHaveText(/^보관함 \d+ — 사용 중지 · 삭제한 업무 영역$/);
    await archive(p).locator('summary').click();
    const r = archRow(p, N.hist);
    await expect(r.getByRole('link', { name: N.hist })).toHaveAttribute('href', new RegExp(`/model\\?area=${A.hist}$`));
    await expect(r).toContainText('사용 중지');
    await expect(r).toContainText(/v1/);
    await expect(r).toContainText(`P3COV 중복 정리 ${S}`);
    await expect(r).toContainText(/시험 Admin · \d+\/\d+ \d{2}:\d{2}/);
  });

  test('[BH-model-003] 보관함의 사용 중지 영역 링크로 열면 — 조회 전용 · 토스트 ‘사용 중지한 업무 영역입니다 — …[다시 사용]’ · 편집 도구 흐리게 + 이유', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    await home(p, ERP.code);
    await archive(p).locator('summary').click();
    await archRow(p, N.hist).getByRole('link', { name: N.hist }).click();
    await expect(p).toHaveURL(new RegExp(`/model\\?area=${A.hist}$`));
    await expect(toasts(p)).toContainText('사용 중지한 업무 영역입니다 — 조회 전용 · 다시 쓰려면 시스템 홈 보관함에서 [다시 사용]');
    await expect(p.locator('[aria-disabled="true"][title*="사용 중지한 업무 영역이라 편집할 수 없습니다"]').first()).toBeVisible();
  });

  test('[BH-system-056] Admin이 아닐 때 — 보관함에 [다시 사용] 버튼이 없음', async ({ browser, baseURL }) => {
    for (const who of ['tmod', 'tda']) {
      const p = await as(browser, baseURL, who);
      await home(p, ERP.code);
      await archive(p).locator('summary').click();
      await expect(archRow(p, N.hist), `${who} 행은 보임`).toBeVisible();
      await expect(archive(p).getByRole('button', { name: '다시 사용' }), `${who} [다시 사용] 숨김`).toHaveCount(0);
    }
  });

  test('[BH-system-055] 보관함 [다시 사용] — 다시 사용 중 · 새로고침 후 ‘‘<영역>’을(를) 다시 씁니다’', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tadm');
    await home(p, ERP.code);
    await archive(p).locator('summary').click();
    await archRow(p, N.hist).getByRole('button', { name: '다시 사용' }).click();
    await expect(toasts(p)).toContainText(`‘${N.hist}’을(를) 다시 씁니다`);
    await expect(row(p, A.hist)).toBeVisible();
    expect((await areaIn(baseURL!, ERP.code, A.hist))?.off, 'API 다시 사용').toBe(false);
  });

  test('[BH-system-046][BH-system-067] 이력 없는 영역 — ⋯ ‘삭제(30일 보관)…’, 창 제목 ‘‘<영역>’ 삭제(30일 보관)’ · 위험 배너(엔터티 n개 · 되살리기 · 자동 영구 삭제일 · 감사 로그) · 위험 버튼 · 포커스 [취소]', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tadm');
    await home(p, ERP.code);
    const m = await openMenu(p, A.del);
    await expect(m.getByRole('menuitem', { name: '사용 중지…' }), '이력 없으면 사용 중지 항목 없음').toHaveCount(0);
    await m.getByRole('menuitem', { name: '삭제(30일 보관)…' }).click();
    const d = offDlg(p);
    await expect(d).toHaveAccessibleName(`‘${N.del}’ 삭제(30일 보관)`);
    await expect(d).toContainText('확정본 · 결재 문서 · 참조가 없어 삭제할 수 있습니다.');
    await expect(d).toContainText('보관함 › 삭제된 영역에 30일 동안 엔터티 0개와 함께 남습니다.');
    await expect(d).toContainText(`${kstDay(30)}에 자동으로 영구 삭제됩니다. 감사 로그에 남습니다.`);
    const go = d.getByRole('button', { name: '삭제(30일 보관)', exact: true });
    await expect(go).toHaveClass(/danger/);
    await expect(d.getByRole('button', { name: '취소', exact: true })).toBeFocused();
  });

  test('[BH-system-049][BH-system-067] [삭제(30일 보관)] — 표에서 빠짐 · ‘…삭제했습니다 — 보관함 › 삭제된 영역에서 <날짜>까지 되살릴 수 있습니다 · 감사 로그에 기록’ · 보관함 ‘삭제됨’ · ‘30일 뒤 영구 삭제’', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tadm');
    await home(p, ERP.code);
    const d = await openOff(p, A.del, /^삭제\(30일 보관\)…$/);
    await d.getByRole('button', { name: '삭제(30일 보관)', exact: true }).click();
    await expect(toasts(p)).toContainText(`‘${N.del}’을(를) 삭제했습니다 — 보관함 › 삭제된 영역에서 ${kstDay(30)}까지 되살릴 수 있습니다 · 감사 로그에 기록`);
    await expect(row(p, A.del)).toHaveCount(0);
    await expect(archive(p)).toHaveAttribute('open', '');
    const r = archRow(p, N.del);
    await expect(r).toContainText('삭제됨');
    await expect(r).toContainText(`30일 뒤 영구 삭제 · ${kstDay(30)}`);
    const ev = await auditRows(p, N.del);
    expect(ev.some((e) => e.act === '업무 영역 삭제(30일 보관)'), '감사 ‘업무 영역 삭제(30일 보관)’').toBe(true);
  });

  test('[BH-system-050] 결재가 진행 중 — ⋯ 항목이 흐리고 이유, 창을 연 뒤 결재가 시작되면 경고 배너 · ‘결재함 열기’ · 버튼 비활성', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tadm');
    await home(p, ERP.code);
    const d = await openOff(p, A.late, /^삭제\(30일 보관\)…$/);
    const mod = await apiAs(baseURL!, 'tmod');
    await submitArea(mod, A.late, `P3 늦은 결재 ${S}`);
    await mod.dispose();
    await d.getByRole('button', { name: '삭제(30일 보관)', exact: true }).click();
    await expect(d).toContainText('결재가 진행 중입니다 — 결재함에서 회수한 뒤 다시 하세요');
    await expect(d.getByRole('link', { name: '결재함 열기' })).toHaveAttribute('href', /\/approvals/);
    await expect(d.getByRole('button', { name: '삭제(30일 보관)', exact: true })).toBeDisabled();
    await d.getByRole('button', { name: '취소', exact: true }).click();
    // 새로 그린 표 — 결재 중 영역의 정리 항목은 흐리고 이유가 이어진다(R-17 · areaActWhy)
    await home(p, ERP.code);
    const item = (await openMenu(p, A.late)).getByRole('menuitem', { name: '사용 중지…' });
    await expect(item).toHaveAttribute('aria-disabled', 'true');
    const ids = (await item.getAttribute('aria-describedby')) ?? '';
    expect(await p.evaluate((x) => document.getElementById(x)?.textContent ?? '', ids)).toBe('결재가 진행 중입니다 — 결재함에서 회수한 뒤 다시 하세요');
    expect((await areaIn(baseURL!, ERP.code, A.late))?.off, '지우지 않음').toBe(false);
  });

  test('[BH-system-069] 삭제됨 행 [되살리기] — 다시 판정(권한 바뀜 → ‘권한이 바뀌었습니다…’) · 되살림 · 감사 · 이미 처리됨 → ‘이미 되살렸거나 영구 삭제한 영역입니다…’', async ({ browser, baseURL }) => {
    const p = await openAs(browser, baseURL, 'tadm');
    try {
      await softDelete(p, A.revive);
      await softDelete(p, A.race);
      // 권한 바뀜 — 같은 브라우저의 다른 탭에서 Admin이 아닌 사용자로 로그인한 뒤
      await home(p, ERP.code);
      await archive(p).locator('summary').click();
      const other = await p.context().newPage();
      expect((await loginWith(other, 'tda', testPassword())).status()).toBe(200);
      await other.close();
      await p.bringToFront();
      await archRow(p, N.revive).getByRole('button', { name: '되살리기' }).click();
      await expect(toasts(p)).toContainText('권한이 바뀌었습니다 — 새로고침한 뒤 다시 하세요');
      expect((await areaIn(baseURL!, ERP.code, A.revive)), '되살리지 않음').toBeFalsy();
      expect((await loginWith(p, 'tadm', testPassword())).status()).toBe(200);
      // 되살리기
      await home(p, ERP.code);
      await archive(p).locator('summary').click();
      await archRow(p, N.revive).getByRole('button', { name: '되살리기' }).click();
      await expect(toasts(p)).toContainText(`‘${N.revive}’을(를) 되살렸습니다 — 삭제하기 전 그대로입니다 · 감사 로그에 기록`);
      await expect(row(p, A.revive)).toBeVisible();
      expect((await auditRows(p, N.revive)).some((e) => e.act === '업무 영역 되살리기' && e.why.includes('삭제(30일 보관)에서 되살림')), '감사 되살리기').toBe(true);
      // 이미 처리됨 — 다른 Admin 화면이 먼저 되살린 뒤
      await home(p, ERP.code);
      await archive(p).locator('summary').click();
      const q = await openAs(browser, baseURL, 'tadm');
      try {
        await home(q, ERP.code);
        await archive(q).locator('summary').click();
        await archRow(q, N.race).getByRole('button', { name: '되살리기' }).click();
        await expect(toasts(q)).toContainText(`‘${N.race}’을(를) 되살렸습니다`);
      } finally {
        await q.context().close();
      }
      await archRow(p, N.race).getByRole('button', { name: '되살리기' }).click();
      await expect(toasts(p)).toContainText('이미 되살렸거나 영구 삭제한 영역입니다 — 새로고침하세요');
    } finally {
      await p.context().close();
    }
  });

  test('[BH-system-070] 삭제됨 행 [영구 삭제] — 두 번 확인(경고 · 확인 칸 없으면 ‘되돌릴 수 없다는 것을 확인해 주세요’) 뒤 지움 · 감사 ‘업무 영역 영구 삭제’', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tadm');
    await softDelete(p, A.purge);
    await home(p, ERP.code);
    await archive(p).locator('summary').click();
    await archRow(p, N.purge).getByRole('button', { name: '영구 삭제' }).click();
    const d = purgeDlg(p);
    await expect(d).toHaveAccessibleName(`‘${N.purge}’ 영구 삭제`);
    await expect(d).toContainText('지금 영구 삭제하면 되돌릴 수 없습니다. 엔터티 0개와 작업 내용이 모두 지워집니다.');
    await expect(d.getByRole('button', { name: '취소', exact: true })).toBeFocused();
    const ok = d.getByRole('checkbox', { name: '되돌릴 수 없다는 것을 확인했습니다' });
    await d.getByRole('button', { name: '영구 삭제', exact: true }).click();
    await expect(d.getByRole('alert')).toHaveText('되돌릴 수 없다는 것을 확인해 주세요');
    await expect(ok).toBeFocused();
    await expect(archRow(p, N.purge), '확인 전에는 지우지 않음').toBeVisible();
    await ok.check();
    await d.getByRole('button', { name: '영구 삭제', exact: true }).click();
    await expect(toasts(p)).toContainText(`‘${N.purge}’을(를) 영구 삭제했습니다 · 감사 로그에 기록`);
    await expect(archRow(p, N.purge)).toHaveCount(0);
    const r = await (await admin(baseURL!)).get(`/api/v1/areas/${A.purge}`);
    expect(r.status(), '영역이 지워짐').toBe(404);
    expect((await auditRows(p, N.purge)).some((e) => e.act === '업무 영역 영구 삭제'), '감사 영구 삭제').toBe(true);
  });

  test('[BH-system-068] 담당 모델러 ⋯ [Admin에게 삭제 요청…] — 요청 사유 창 · [요청 보내기] · 알림, 담당 밖이면 흐리게 + 이유', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    await home(p, ERP.code);
    await (await openMenu(p, A.req)).getByRole('menuitem', { name: 'Admin에게 삭제 요청…' }).click();
    const d = p.getByRole('dialog', { name: `‘${N.req}’ 삭제 요청` });
    await expect(d).toBeVisible();
    await d.getByRole('textbox', { name: '요청 사유' }).fill(`P3COV 중복 생성 ${S}`);
    await d.getByRole('button', { name: '요청 보내기', exact: true }).click();
    await expect(toasts(p)).toContainText(`Admin에게 ‘${N.req}’ 삭제 요청을 보냈습니다 · 감사 로그에 기록`);
    expect((await areaIn(baseURL!, ERP.code, A.req)), '요청만 — 영역은 그대로').toBeTruthy();
    // (TP6402-02) Admin 알림 도착 — 제목 ‘업무 영역 삭제 요청 — <영역>’ · 본문 ‘<요청자> · <사유>’ · 링크 = 그 영역의 정리 창
    const notes = JSON.stringify(await (await (await admin(baseURL!)).get('/api/v1/notifications?limit=50')).json());
    expect(notes, 'Admin 알림 — 제목').toContain(`업무 영역 삭제 요청 — ${N.req}`);
    expect(notes, 'Admin 알림 — 요청자 · 사유').toContain(`시험 모델러(외주) · P3COV 중복 생성 ${S}`);
    expect(notes, 'Admin 알림 — 정리 창 링크').toContain(`/system?system=${ERP.code}&area=${A.req}&act=off`);
  });

  test('[BH-system-068] 담당 밖 영역이면 ⋯ [Admin에게 삭제 요청…] 흐리게 + ‘내 담당 시스템의 영역만 정리를 요청할 수 있습니다’', async ({ browser, baseURL }) => {
    // (TP6402-02) 내부 모델러 tmodin = 조회 범위 기관 전체 · 담당 ERP뿐 — RQMS 홈은 열리지만 RQMS 영역의 정리 요청은 담당 밖
    const p = await as(browser, baseURL, 'tmodin');
    await home(p, RQ.code);
    const item = (await openMenu(p, reqRq)).getByRole('menuitem', { name: 'Admin에게 삭제 요청…' });
    await expect(item).toHaveAttribute('aria-disabled', 'true');
    const ids = (await item.getAttribute('aria-describedby')) ?? '';
    expect(await p.evaluate((x) => document.getElementById(x)?.textContent ?? '', ids)).toBe('내 담당 시스템의 영역만 정리를 요청할 수 있습니다');
  });

  test('[BH-system-072] 보관함 — 삭제된 영역이 없으면 ‘삭제된 업무 영역이 없습니다’, 둘 다 없으면 ‘보관함이 비어 있습니다’ · 30일 안내', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tadm');
    await home(p, NOMO.code);
    await archive(p).locator('summary').click();
    await expect(archive(p)).toContainText('보관함이 비어 있습니다');
    await expect(archive(p)).toContainText('사용 중지한 영역은 여기서 다시 쓰고, 삭제한 영역은 30일 동안 여기서 되살립니다.');
    await archive(p).getByRole('button', { name: /^삭제된 영역/ }).click();
    await expect(archive(p)).toContainText('삭제된 업무 영역이 없습니다');
    await expect(archive(p)).toContainText('이력 없는 영역을 삭제하면 여기에 30일 동안 남고, 그 뒤 자동으로 영구 삭제됩니다.');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// BH-system-071 — 삭제(30일 보관) 기간이 끝난 영역 자동 영구 삭제(목업 assets/app.js 355 ~ 364 purgeExpiredAreas · WR-08 · W-6).
//   기준 m.del && m.purgeAt < 오늘 · 감사 한 사람 ‘시스템’ · act ‘업무 영역 자동 영구 삭제’ · 결재 중 · 확정본 · 결재 이력 · 참조가 있으면 건드리지 않음.
//   제품에 기능이 없고 만료 시각을 옮길 수단(시험 전용 서버 시계 · 만료 기준 시각 매개변수)도 없다 → fixme(D-094 4 · F-903).
test.describe('삭제(30일 보관) 만료 — 자동 영구 삭제', () => {
  // T-P6-402 조정자 답: 화면은 페이지를 열 때 areasPurgeExpired를 부른다(단위 · 통합 시험은 202). 만료 영역을 만들 수단은 API 환경값 NEODB_HOLD_DAYS=-1뿐이라
  // 같은 실행의 049(30일 뒤 날짜)와 함께 쓸 수 없고 별도 API 픽스처는 만들지 않는다. 또 이 시험의 ‘삭제 영역 GET 200’ 단언은 서버가 404를 주는 빈틈(F-1836)과 같다
  test.fixme(true, 'F-1838 만료 영역 픽스처 · 삭제 영역 GET(F-1836) 대기 — 화면은 열 때 자동 영구 삭제를 부름(T-P6-402)');
  const A = { exp: '', live: '', hist: '', review: '' };
  const N = { exp: `만료${S}`, live: `기간안${S}`, hist: `만료이력${S}`, review: `만료결재${S}` };
  let collab: CollabHandle | null = null;
  /** F-903: 구현 때 시험 전용 수단(서버 시계 주입 또는 만료 기준 시각 매개변수)으로 바꾼다 — 그 영역을 ‘삭제(30일 보관) · 예정일 = 어제’로 만든다 */
  async function expireAsDeleted(_baseURL: string, _areaId: string): Promise<void> {
    throw new Error('F-903 만료 시각 이동 수단 없음');
  }
  test.beforeAll(async ({ baseURL }) => {
    test.setTimeout(300_000);
    collab = await startFixedCollab();
    await ensureSystems(baseURL!);
    const a = await admin(baseURL!);
    const mod = await apiAs(baseURL!, 'tmod');
    for (const k of ['exp', 'live', 'hist', 'review'] as const) A[k] = await mkArea(a, ERP.code, { name: N[k], owner: 'tmod' });
    await confirmArea(baseURL!, mod, A.hist, `P3 만료이력 ${S}`);
    await submitArea(mod, A.review, `P3 만료결재 ${S}`);
    await mod.dispose();
    // exp · hist · review = 예정일이 지난 삭제(30일 보관), live = 기간 안(예정일 = 오늘 + 30일 — 화면으로 삭제)
    for (const k of ['exp', 'hist', 'review'] as const) await expireAsDeleted(baseURL!, A[k]);
  });
  test.afterAll(async () => {
    const h = collab;
    collab = null;
    await stopCollab(h);
  });

  test('[BH-system-071] 페이지를 열면(역할과 무관) 만료 영역 자동 영구 삭제 · 감사 ‘시스템’ · 결재 중 · 확정본 · 이력 영역과 기간 안 영역은 그대로', async ({ browser, baseURL }) => {
    // 기간 안 영역 — 화면으로 삭제(30일 보관)
    const adm1 = await as(browser, baseURL, 'tadm');
    await home(adm1, ERP.code);
    await (await openMenu(adm1, A.live)).getByRole('menuitem', { name: /^삭제\(30일 보관\)…$/ }).click();
    await offDlg(adm1).getByRole('button', { name: '삭제(30일 보관)', exact: true }).click();
    await expect(toasts(adm1)).toContainText('삭제했습니다 — 보관함 › 삭제된 영역에서');
    // Admin이 아닌 사람이 페이지를 연다 — 누가 열든 돈다
    const p = await as(browser, baseURL, 'tbiz');
    await home(p, ERP.code);
    const a = await admin(baseURL!);
    expect((await a.get(`/api/v1/areas/${A.exp}`)).status(), '만료 · 이력 없음 → 영구 삭제됨').toBe(404);
    for (const k of ['live', 'hist', 'review'] as const) {
      expect((await a.get(`/api/v1/areas/${A[k]}`)).status(), `${N[k]} 그대로 남음`).toBe(200);
    }
    const ev = await auditRows(adm1, N.exp);
    const auto = ev.filter((e) => e.act === '업무 영역 자동 영구 삭제');
    expect(auto, '감사 — 자동 영구 삭제 한 건').toHaveLength(1);
    expect(auto[0].actor.id, '감사 한 사람 = 시스템(AREA_AUTO_PURGE_ACTOR id system — T-P6-405 · D-190)').toBe('system');
    expect(auto[0].actor.name, '감사 한 사람 이름').toBe('시스템');
    expect(auto[0].why).toMatch(/^삭제\(30일 보관\) 기간 만료 · 예정일 \d{4}-\d{2}-\d{2} · 엔터티 \d+개와 작업 내용 영구 삭제\(자동\)$/);
    for (const k of ['live', 'hist', 'review'] as const) {
      expect((await auditRows(adm1, N[k])).some((e) => e.act === '업무 영역 자동 영구 삭제'), `${N[k]} 자동 영구 삭제 기록 없음`).toBe(false);
    }
    // 보관함 — 기간 안 영역은 ‘삭제된 영역’에 남고, 영구 삭제된 영역은 없다
    await home(adm1, ERP.code);
    await archive(adm1).locator('summary').click();
    await archive(adm1).getByRole('button', { name: /^삭제된 영역/ }).click();
    await expect(archive(adm1)).toContainText(N.live);
    await expect(archive(adm1)).not.toContainText(N.exp);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
test.describe('사용 중인 영역 모두 옮기기 · 복제', () => {
  let collab: CollabHandle | null = null;
  const A = { plain: '', conf: '', skip: '' };
  // (TP6402-RR1-01) 처리 순서 고정 — 계획은 이름순으로 훑으며 참조되는 영역을 먼저 둔다(rules areaBulkOrder). 서로 참조하면 먼저 훑은 쪽이 뒤로 가므로
  // 확정(1)을 먼저 훑게 해 ‘옮김 → 복제’ 순서로 처리한다 — 옮길 때는 아직 복제본이 없어 회차 끝 후처리(relinkRun)가 옮긴 영역의 참조를 복제본으로 다시 잇는다
  const N = { plain: `일괄2옮김${S}`, conf: `일괄1확정${S}`, skip: `일괄검토${S}` };
  const E = { plainOwn: `e-bo-${S}`, plainRef: `e-bor-${S}`, confOwn: `e-bp-${S}`, confRef: `e-bpr-${S}` };
  const pk = (id: string, name: string, phys: string): AttrInput => ({ id, name, phys, type: 'V', len: 10, scale: null, pk: true, nn: true, dom: null, desc: `${name}을 나타내는 값입니다` });
  const own = (id: string, name: string, phys: string): EntityInput => ({ id, name, phys, desc: `${name}을 관리한다`, attrs: [pk(`${id}-a`, `${name}번호`, `${phys}_NO`)] });
  /** 영역의 작업 버전 문서(model:<영역>:<버전>)에 collab으로 접속 — 세션은 API 요청 문맥의 쿠키 */
  async function docOf(c: APIRequestContext, area: string): Promise<CollabClient> {
    const r = await c.get(`/api/v1/areas/${area}/versions`);
    expect(r.status(), `버전 목록 — ${await r.text()}`).toBe(200);
    const v = ((await r.json()) as { items: Array<{ ver: number; state: string }> }).items.find((x) => x.state === 'edit');
    expect(v, `${area} 작업 버전(edit)`).toBeTruthy();
    const sid = await sidOf({ cookies: async () => (await c.storageState()).cookies });
    return CollabClient.open({ url: collab!.url, name: `model:${area}:${v!.ver}`, sid });
  }
  async function seedDoc(c: APIRequestContext, area: string, ents: EntityInput[]): Promise<void> {
    const ws = await docOf(c, area);
    try {
      const before = ws.acked;
      transactAtomic(ws.doc, (d) => {
        for (const e of ents) addEntity(d, e);
      });
      await waitUntil(() => ws.acked > before || ws.of('reject').length > 0, 20_000, '공동 편집 저장 ACK');
      expect(ws.of('reject').map((x) => x.reason), '공동 편집 쓰기 거부 없음').toEqual([]);
    } finally {
      ws.destroy();
    }
  }
  /** 영역 작업본의 참조 엔터티 → 참조하는 영역 id */
  async function refsOf(c: APIRequestContext, area: string): Promise<Record<string, string | null>> {
    const ws = await docOf(c, area);
    try {
      return Object.fromEntries(liveItems(ws.doc).entities.map((e) => [e.id, e.ref?.area ?? null]));
    } finally {
      ws.destroy();
    }
  }
  let p: Page;
  test.beforeAll(async ({ browser, baseURL }) => {
    test.setTimeout(300_000);
    collab = await startFixedCollab();
    await ensureSystems(baseURL!);
    await ensureSystems(baseURL!, [BLK, BSK]);
    const a = await admin(baseURL!);
    A.plain = await mkArea(a, BLK.code, { name: N.plain });
    A.conf = await mkArea(a, BLK.code, { name: N.conf });
    A.skip = await mkArea(a, BSK.code, { name: N.skip });
    // 확정 신청은 담당 모델러만 — tmodin에게 BLK · BSK를 잠시 맡겨 신청 · 결재한 뒤 ERP만으로 되돌린다(060: BLK 담당자 없음)
    const setScope = async (systems: string[]) => {
      const r = await a.patch('/api/v1/users/tmodin', { headers: { 'idempotency-key': randomUUID() }, data: { systems } });
      expect(r.status(), `tmodin 담당 ${systems.join(',')} — ${await r.text()}`).toBe(200);
    };
    // 새 시스템(BLK · BSK)에는 DA 승인 · 최종 승인 담당이 없어 확정 신청이 409(승인 담당 없음)로 막힌다 — 결재자(tda · town)에게도 잠시 맡기고 원래대로 되돌린다
    const scopeOf = async (id: string): Promise<string[]> => {
      const r = await a.get(`/api/v1/users/${id}`);
      expect(r.status(), `${id} 읽기 — ${await r.text()}`).toBe(200);
      return ((await r.json()) as { systems: string[] }).systems;
    };
    const setUserScope = async (id: string, systems: string[]) => {
      const r = await a.patch(`/api/v1/users/${id}`, { headers: { 'idempotency-key': randomUUID() }, data: { systems } });
      expect(r.status(), `${id} 담당 ${systems.join(',')} — ${await r.text()}`).toBe(200);
      // 결재 역할의 담당 넓히기는 저장 200이어도 바로 적용되지 않는다 — 다른 기관 담당자가 관리 변경 확인 요청을 확인해야 적용(T-P4-102 · dictionary-p3cov-b finalDict)
      const ar = ((await r.json()) as { adminRequest?: { id: string } | null }).adminRequest;
      if (ar) {
        const own = await apiAs(baseURL!, id === 'town' ? 'town2' : 'town');
        try {
          const c = await own.post(`/api/v1/admin-requests/${ar.id}/confirm`, { headers: { 'If-Match': '1' } });
          expect(c.status(), `${id} 담당 넓히기 확인 — ${await c.text()}`).toBe(200);
        } finally {
          await own.dispose();
        }
      }
      expect(await scopeOf(id), `${id} 담당 적용`).toEqual(expect.arrayContaining(systems));
    };
    const approvers = ['tda', 'town'];
    const before = new Map<string, string[]>();
    for (const id of approvers) before.set(id, await scopeOf(id));
    await setScope([ERP.code, BLK.code, BSK.code]);
    try {
      for (const id of approvers) {
        const cur = before.get(id)!;
        if (!cur.includes('전체')) await setUserScope(id, [...new Set([...cur, BLK.code, BSK.code])]);
      }
      const mod = await apiAs(baseURL!, 'tmodin');
      // (TP6402-01) 서로 참조하는 두 영역 — 일괄옮김(작업 중 · 옮김) ↔ 일괄확정(확정 · 복제). 참조 엔터티는 collab 쓰기(EntityRef)로 만든다(DB 직접 쓰기 없음).
      // 확정 전에 써야 확정본(스냅숏)에도 참조가 들어간다
      // 자기 엔터티의 속성은 시드 공통표준 용어에 연결(부서번호 T-C04594 — approvals-g6b11-b STD) — 확정 신청의 표준 검사(attrStd)에 막히지 않게
      const std = (id: string): AttrInput => ({ id, name: '부서번호', phys: 'DEPT_NO', type: 'VARCHAR2', len: 10, scale: null, pk: true, nn: true, term: 'T-C04594', dom: '번호V10', s: 'ok', desc: '부서번호 설명' });
      await seedDoc(mod, A.plain, [{ ...own(E.plainOwn, '일괄주문', 'BLK_ORD'), attrs: [std(`${E.plainOwn}-a`)] }, { id: E.plainRef, name: '일괄상품참조', phys: 'BLK_PRD_RF', ref: { area: A.conf, id: E.confOwn, ver: 1 }, attrs: [pk('a-pr', '상품번호', 'PRD_NO')] }]);
      await seedDoc(mod, A.conf, [{ ...own(E.confOwn, '일괄상품', 'BLK_PRD'), attrs: [std(`${E.confOwn}-a`)] }, { id: E.confRef, name: '일괄주문참조', phys: 'BLK_ORD_RF', ref: { area: A.plain, id: E.plainOwn, ver: 1 }, attrs: [pk('a-cr', '주문번호', 'ORD_NO')] }]);
      await confirmArea(baseURL!, mod, A.conf, `P3 일괄 확정 ${S}`);
      await submitArea(mod, A.skip, `P3 일괄 검토 ${S}`);
      await mod.dispose();
    } finally {
      await setScope([ERP.code]);
      for (const id of approvers) {
        const cur = before.get(id)!;
        if (!cur.includes('전체')) await setUserScope(id, cur);
      }
      // 담당을 줄이면 그 계정의 세션이 모두 끊긴다 — 앞 묶음이 열어 둔 공용 페이지(as)를 버려 다음 묶음이 새로 로그인하게
      for (const id of ['tmodin', ...approvers]) {
        await pages.get(id)?.context().close().catch(() => undefined);
        pages.delete(id);
      }
    }
    p = await openAs(browser, baseURL, 'tadm');
  });
  test.afterAll(async () => {
    await p?.context().close();
    const h = collab;
    collab = null;
    await stopCollab(h);
  });

  test('[BH-system-008] 머리 버튼 표시 — Admin + 사용 중 영역 + 다른 사용 시스템이면 보임, Admin 아니면 · 사용 중 영역 없으면 숨김', async ({ browser, baseURL }) => {
    await home(p, BLK.code);
    await expect(bulkBtn(p)).toBeVisible();
    await home(p, NOMO.code);
    await expect(bulkBtn(p), '사용 중 영역 없음').toHaveCount(0);
    const m = await as(browser, baseURL, 'tmod');
    await home(m, ERP.code);
    await expect(bulkBtn(m), 'Admin 아님').toHaveCount(0);
  });

  test('[BH-system-057] [모두 옮기기 · 복제] — 대상(가장 최근 등록) · 처리 순서표(순서 · 영역 · 처리 · 타입 변환 · 참조) · 대상 선택 포커스', async () => {
    await home(p, BLK.code);
    await bulkBtn(p).click();
    const d = bulkDlg(p);
    await expect(d).toBeVisible();
    const sel = d.getByLabel('대상 시스템', { exact: true });
    await expect(sel).toBeFocused();
    await expect(sel.locator('option:checked')).toHaveText(new RegExp(`^${BSK.name} · `));
    await expect(d.getByRole('columnheader')).toHaveText(['순서', '업무 영역', '처리', '타입 변환', '참조']);
    const rows = d.getByRole('row').filter({ has: p.getByRole('cell') });
    await expect(rows).toHaveCount(2);
    await expect(rows.filter({ hasText: N.plain })).toContainText('옮기기');
    await expect(rows.filter({ hasText: N.conf })).toContainText(/복제 — .+ 있음 · 확정 결재 다시 받음/);
  });

  test('[BH-system-060] 옮길 시스템 담당자가 있으면 ‘담당 시스템도 함께 옮기기 — <이름들>에게 …’(기본 켬), 없으면 숨김', async () => {
    await home(p, BLK.code);
    await bulkBtn(p).click();
    await expect(bulkDlg(p).getByRole('checkbox', { name: /^담당 시스템도 함께 옮기기/ }), 'BLK 담당자 없음').toBeHidden();
    await p.keyboard.press('Escape');
    await home(p, ERP.code);
    await bulkBtn(p).click();
    const own = bulkDlg(p).getByRole('checkbox', { name: /^담당 시스템도 함께 옮기기 — .*시험 모델러\(외주\).*에게 대상 시스템 담당을 더합니다$/ });
    await expect(own).toBeVisible();
    await expect(own).toBeChecked();
    await p.keyboard.press('Escape');
  });

  test('[BH-system-059] 모든 영역이 건너뜀 — [모두 처리] 비활성', async () => {
    await home(p, BSK.code);
    await bulkBtn(p).click();
    const d = bulkDlg(p);
    await expect(d.getByRole('row').filter({ hasText: N.skip })).toContainText('건너뜀 — 결재가 진행 중입니다');
    await expect(d.getByRole('button', { name: '모두 처리', exact: true })).toBeDisabled();
    await p.keyboard.press('Escape');
  });

  test('[BH-system-065] [모두 처리] — 실행 시점에 Admin이 아니면 토스트 ‘Admin만 할 수 있습니다’', async () => {
    await home(p, BLK.code);
    await bulkBtn(p).click();
    const other = await p.context().newPage();
    expect((await loginWith(other, 'tda', testPassword())).status()).toBe(200);
    await other.close();
    await p.bringToFront();
    await bulkDlg(p).getByRole('button', { name: '모두 처리', exact: true }).click();
    await expect(toasts(p)).toContainText('Admin만 할 수 있습니다');
    expect((await loginWith(p, 'tadm', testPassword())).status()).toBe(200);
  });

  test('[BH-system-058][BH-system-061] [모두 처리] 첫 클릭 — ‘<n>개 처리 확인’ · 경고, 대상을 바꾸면 다시 계산 · ‘모두 처리’로 복귀', async ({ baseURL }) => {
    await home(p, BLK.code);
    await bulkBtn(p).click();
    const d = bulkDlg(p);
    await pickTarget(d.getByLabel('대상 시스템', { exact: true }), RQ.name);
    await d.getByRole('button', { name: '모두 처리', exact: true }).click();
    await expect(d.getByRole('button', { name: '2개 처리 확인', exact: true })).toBeVisible();
    await expect(d).toContainText(`한 번 더 누르면 2개 영역을 ${RQ.name}(으)로 처리합니다 — 복제한 1개는 확정 결재를 다시 받습니다.`);
    expect((await areaIn(baseURL!, BLK.code, A.plain))?.systemCode, '첫 클릭은 실행 안 함').toBe(BLK.code);
    await pickTarget(d.getByLabel('대상 시스템', { exact: true }), NOMO.name);
    await expect(d.getByRole('button', { name: '모두 처리', exact: true }), '058 확인 단계 풀림').toBeVisible();
    await expect(d).not.toContainText('한 번 더 누르면');
    await expect(d.getByRole('row').filter({ hasText: N.plain }), '058 다시 계산').toContainText('옮기기');
  });

  test('[BH-system-062][BH-system-063][BH-system-064] 두 번째 클릭 — 영역별 처리 · 결과 목록(열기) · 남은 영역 없음 안내 · [닫기] → 새로고침', async ({ baseURL }) => {
    // F-906: 앞 시험이 연 창에 기대지 않는다 — 열린 창이 있으면 닫고 시스템 홈에서 다시 연다(단독 실행 가능)
    if (await bulkDlg(p).isVisible()) {
      await bulkDlg(p).getByRole('button', { name: '취소', exact: true }).click();
      await expect(bulkDlg(p)).toBeHidden();
    }
    await home(p, BLK.code);
    await bulkBtn(p).click();
    const d = bulkDlg(p);
    await expect(d).toBeVisible();
    await pickTarget(d.getByLabel('대상 시스템', { exact: true }), RQ.name);
    await d.getByRole('button', { name: '모두 처리', exact: true }).click();
    await d.getByRole('button', { name: '2개 처리 확인', exact: true }).click();
    await expect(d.getByRole('heading', { name: /^처리 결과 — 완료 2 · 실패 0 · 건너뜀 0$/ })).toBeVisible();
    await expect(d.getByRole('link', { name: /열기/ })).toHaveCount(2);
    // 062 — 옮긴 영역은 대상으로, 복제 원본은 사용 중지, 감사 기록
    expect((await areaIn(baseURL!, RQ.code, A.plain))?.systemCode, '옮김').toBe(RQ.code);
    expect((await areaIn(baseURL!, BLK.code, A.conf))?.off, '복제 원본 사용 중지').toBe(true);
    const clone = (await areasOf(await admin(baseURL!), RQ.code)).find((x) => x.name === N.conf && x.version.ver === 1 && x.version.state === 'edit');
    expect(clone, '복제본 v1 작업 중').toBeTruthy();
    // (TP6402-01) 서로 참조하는 영역의 재연결 — 옮긴 영역의 참조는 복제본으로 다시 잇고, 복제본의 참조는 (같은 대상으로 옮긴) 옮긴 영역을 그대로 가리킨다
    const a = await admin(baseURL!);
    expect((await refsOf(a, A.plain))[E.plainRef], '옮긴 영역 → 복제본으로 다시 이음').toBe(clone!.id);
    expect((await refsOf(a, clone!.id))[E.confRef], '복제본 → 옮긴 영역(새 영역끼리)').toBe(A.plain);
    // 감사 기록 — 단계마다 그 단계가 실제로 기록하는 값(area-life.service bulkRun · finishDoc · relinkRun)
    const ev = await auditRows(p, BLK.name);
    const sum = ev.find((e) => e.act === '시스템 전체 업무 영역 옮기기' && e.target === `${BLK.name} → ${RQ.name}`);
    expect(sum, '감사 — 시스템 전체 업무 영역 옮기기').toBeTruthy();
    // 처리 순서(옮김 → 복제) · 옮길 때는 다시 잇지 않음(복제할 영역 참조는 회차 끝으로)
    expect(sum!.why).toMatch(new RegExp(`^완료 2 · 실패 0 · 건너뜀 0 · 참조 1개 다시 이음 / ${N.plain} — 옮김(?: · 타입 \\d+)? / ${N.conf} — 복제(?: · 타입 \\d+)? · 원본 사용 중지$`));
    // 영역별 작업본 반영 — 옮김 · 복제 단계 자체는 다시 이은 참조 0(복제본의 참조는 같은 회차에 옮긴 영역 id 그대로)
    const done = (await auditRows(p, '작업본 반영')).filter((e) => e.act === '업무 영역 작업본 반영');
    const doneOf = (target: string) => done.find((e) => e.target === target);
    expect(doneOf(`${N.conf} (${clone!.id})`)?.why, '감사 — 복제 작업본 반영').toMatch(/^복제 작업본 반영 · 컬럼 타입 \d+개 변환 · 참조 0개 다시 이음$/);
    // 옮기기 작업본 반영은 작업본을 고칠 때만 생긴다 — BLK(Oracle) → RQ는 타입 변환이 있어 생긴다
    expect(doneOf(`${N.plain} (${A.plain})`)?.why, '감사 — 옮기기 작업본 반영').toMatch(/^옮기기 작업본 반영 · 컬럼 타입 [1-9]\d*개 변환 · 참조 0개 다시 이음$/);
    // 063 — 남은 영역 없음
    await expect(d).toContainText(`${BLK.name}에 남은 업무 영역이 없습니다.`);
    await expect(d.getByRole('link', { name: /^설정 › 시스템 › \[시스템 정보\]/ })).toHaveAttribute('href', /\/settings#sys$/);
    await expect(d).toContainText(`원래 이름 ‘${BLK.name}’을 새 시스템에 쓰려면: 이 시스템을 사용 중지한 뒤 [시스템 정보]에서 ‘${RQ.name}’의 이름을 바꿉니다(코드는 바꾸지 않습니다).`);
    // 064 — [취소]가 [닫기]로, 닫으면 새로고침되어 표가 결과를 반영
    await expect(d.getByRole('button', { name: '닫기', exact: true })).toBeVisible();
    await d.getByRole('button', { name: '닫기', exact: true }).click();
    await expect(d).toBeHidden();
    await p.waitForLoadState('networkidle');
    await expect(row(p, A.plain)).toHaveCount(0);
    await expect(row(p, A.conf)).toHaveCount(0);
  });
});
// ─────────────────────────────────────────────────────────────────────────────
test.describe('삭제 · 사용 중지한 시스템의 시스템 홈', () => {
  const DEL: SysDef = { code: 'DELS', name: '삭제될시스템', dbms: 'Oracle', ver: '19c', schema: 'DELS' };
  const OFF: SysDef = { code: 'OFFS', name: '중지될시스템', dbms: 'Oracle', ver: '19c', schema: 'OFFS' };
  test.beforeAll(async ({ baseURL }) => {
    await ensureSystems(baseURL!);
    await mkSystem(await admin(baseURL!), DEL);
    await mkSystem(await admin(baseURL!), OFF);
  });
  /** 준비 자료는 API로(설정 › 시스템 화면은 이 시험 대상이 아니다) — delete = 삭제(30일 보관), stop = 사용 중지 */
  async function retire(baseURL: string, code: string, op: 'delete' | 'stop'): Promise<void> {
    const a = await admin(baseURL);
    const g = await a.get(`/api/v1/systems/${code}`);
    expect(g.status(), `시스템 ${code} 읽기`).toBe(200);
    const rev = ((await g.json()) as { rev: number }).rev;
    const r = await a.post(`/api/v1/systems/${code}/${op}`, { headers: { 'If-Match': String(rev) } });
    expect(r.ok(), `시스템 ${code} ${op} — ${await r.text()}`).toBe(true);
  }
  /** 설정 권한자(tadm) — 그 시스템 홈이 그대로 열리고 안내 · 설정 링크, 영역 표는 없음 */
  async function adminSees(browser: Browser, baseURL: string | undefined, s: SysDef, note: string, link: string): Promise<void> {
    const p = await as(browser, baseURL, 'tadm');
    await p.goto(`/system?system=${s.code}`);
    await expect(p.getByRole('heading', { level: 1 })).toHaveText(s.name);
    await expect(p.getByRole('note')).toContainText(note);
    await expect(p.getByRole('link', { name: link })).toHaveAttribute('href', /\/settings#sys$/);
    await expect(p).toHaveURL((u) => u.searchParams.get('system') === s.code);
    await expect(p.locator('#areas')).toHaveCount(0);
  }
  /** 조회 범위 안의 다른 역할(tmodin — 내부 · 기관 전체 조회 · dbcat.view) — 다른 시스템으로 바뀌고 이름 있는 토스트 */
  async function otherMoves(browser: Browser, baseURL: string | undefined, s: SysDef, what: string): Promise<void> {
    const m = await as(browser, baseURL, 'tmodin');
    await m.goto(`/system?system=${s.code}`);
    await expect(m).toHaveURL((u) => u.pathname === '/system' && !!u.searchParams.get('system') && u.searchParams.get('system') !== s.code);
    await expect(m.getByRole('heading', { level: 1 })).not.toHaveText(s.name);
    // F-907: 대체 시스템 이름을 ‘.+’로 넓히지 않는다 — 실제로 연 시스템(h1) 이름과 같아야 한다(목업 app.js 3988 SYS_REDIRECT.toName)
    const alt = ((await m.getByRole('heading', { level: 1 }).textContent()) ?? '').trim();
    expect(alt, '대체 시스템 이름').not.toBe('');
    await expect(toasts(m)).toContainText(`요청한 시스템 ‘${s.name}’은(는) ${what} — 지금은 ‘${alt}’을(를) 엽니다`);
  }
  /** 조회 범위 밖(tmod — 외주 · 담당 ERP만) — 상태와 상관없이 범위 판정이 먼저: 403 화면(이름 숨김) */
  async function outOfScope(browser: Browser, baseURL: string | undefined, s: SysDef): Promise<void> {
    const o = await as(browser, baseURL, 'tmod');
    await o.goto(`/system?system=${s.code}`);
    await expect(o).toHaveURL(/\/error\?code=403/);
    await expect(o.locator('body')).not.toContainText(s.name);
  }

  test('[BH-system-073] 지금 시스템이 삭제(30일 보관) — 설정 권한자는 그대로 열림(안내 · [시스템 설정에서 되살리기]), 그 밖의 역할은 다른 시스템 + 토스트, 범위 밖은 403', async ({ browser, baseURL }) => {
    await retire(baseURL!, DEL.code, 'delete');
    await adminSees(browser, baseURL, DEL, '삭제된 시스템(30일 보관)입니다 — 업무 영역을 열거나 만들 수 없습니다.', '시스템 설정에서 되살리기');
    await otherMoves(browser, baseURL, DEL, '삭제됨(30일 보관)');
    await outOfScope(browser, baseURL, DEL);
  });

  test('[BH-system-073] 지금 시스템이 사용 중지 — 설정 권한자는 그대로 열림(안내 · [시스템 설정에서 다시 사용]), 그 밖의 역할은 다른 시스템 + 토스트, 범위 밖은 403', async ({ browser, baseURL }) => {
    // (TP6402-03) 사용 중지 시스템의 상세는 200(삭제만 404) — 화면은 사용 중 시스템 목록에 없음으로 알아챈다
    await retire(baseURL!, OFF.code, 'stop');
    await adminSees(browser, baseURL, OFF, '사용 중지한 시스템입니다 — 업무 영역을 열거나 만들 수 없습니다.', '시스템 설정에서 다시 사용');
    await otherMoves(browser, baseURL, OFF, '사용 중지됨');
    await outOfScope(browser, baseURL, OFF);
  });
});

test.describe('[F-1904 · D-196] 사용 중지된 시스템 아래 보관함', () => {
  test('[BH-system-055][BH-system-069] 열어 둔 사이 시스템이 사용 중지됨 — [다시 사용] → 409 문구 알림 · 두 버튼 흐리게 + 이유(title · 낭독) · [되살리기]도 같은 이유 · 영역 그대로', async ({ browser, baseURL }) => {
    const a = await admin(baseURL!);
    const SO: SysDef = { code: `SO${S}`, name: `중지보관${S}`, dbms: 'Oracle', ver: '19c', schema: `SO${S}` };
    await mkSystem(a, SO);
    const offId = await mkArea(a, SO.code, { name: `보관중지${S}` });
    const delId = await mkArea(a, SO.code, { name: `보관삭제${S}` });
    const cleanup = async (id: string, kind: 'off' | 'delete') => {
      const rev = ((await (await a.get(`/api/v1/areas/${id}`)).json()) as { rev: number }).rev;
      const r = await a.post(`/api/v1/areas/${id}/cleanup`, { headers: { 'If-Match': String(rev) }, data: { kind, why: kind === 'off' ? `F1904 정리 ${S}` : '' } });
      expect(r.ok(), `영역 ${kind} — ${await r.text()}`).toBe(true);
    };
    await cleanup(offId, 'off');
    await cleanup(delId, 'delete');
    const p = await as(browser, baseURL, 'tadm');
    await home(p, SO.code);
    await archive(p).locator('summary').click();
    const restoreBtn = archRow(p, `보관중지${S}`).getByRole('button', { name: '다시 사용' });
    const reviveBtn = archRow(p, `보관삭제${S}`).getByRole('button', { name: /되살리기/ });
    await expect(restoreBtn).not.toHaveAttribute('aria-disabled', 'true');
    // 화면을 열어 둔 채 시스템 사용 중지(사용 중 영역이 없어 멈출 수 있음 — API로 준비)
    const srev = String(((await (await a.get(`/api/v1/systems/${SO.code}`)).json()) as { rev: number }).rev);
    const st = await a.post(`/api/v1/systems/${SO.code}/stop`, { headers: { 'if-match': srev } });
    expect(st.status(), `시스템 사용 중지 — ${await st.text()}`).toBeLessThan(300);
    const R = `시스템 ‘${SO.name}’이(가) 사용 중지돼 있어 이 영역을 다시 사용할 수 없습니다 — 설정 › 시스템에서 시스템을 먼저 다시 사용하세요`;
    const V = `시스템 ‘${SO.name}’이(가) 사용 중지돼 있어 이 영역을 되살릴 수 없습니다 — 설정 › 시스템에서 시스템을 먼저 다시 사용하세요`;
    await restoreBtn.click();
    await expect(toasts(p)).toContainText(R);
    // 보관함을 다시 읽어 흐리게 + 이유(목업 sysDim: class disabled · aria-disabled · title · aria-describedby)
    for (const [b, why] of [[restoreBtn, R], [reviveBtn, V]] as const) {
      await expect(b).toHaveAttribute('aria-disabled', 'true');
      await expect(b).toHaveClass(/\bdisabled\b/);
      await expect(b).toHaveAttribute('title', why);
      await expect(b).toHaveAccessibleDescription(why);
    }
    const posts: string[] = [];
    p.on('request', (q) => { if (q.method() === 'POST' && /\/areas\/[^/]+\/revive$/.test(q.url())) posts.push(q.url()); });
    // 흐린 버튼(aria-disabled)도 누를 수 있다(목업 — 누르면 이유 알림). Playwright는 aria-disabled를 비활성으로 보고 기다리므로 force
    await reviveBtn.click({ force: true });
    await expect(toasts(p)).toContainText(V);
    expect(posts, '흐린 [되살리기]는 요청하지 않음').toEqual([]);
    const sys = (await (await a.get(`/api/v1/systems/${SO.code}/areas/archive`)).json()) as { system: { state: string }; off: Array<{ id: string }>; deleted: Array<{ id: string }> };
    expect(sys.system.state, '시스템 그대로 사용 중지').toBe('off');
    expect(sys.off.map((x) => x.id), '영역 그대로 사용 중지').toContain(offId);
    expect(sys.deleted.map((x) => x.id), '삭제 영역 그대로 보관').toContain(delId);
  });
  test('[BH-system-055][BH-system-069][TP6410-01] 이미 사용 중지된 시스템 홈을 새로 열면 — 안내 배너와 보관함 · [다시 사용] · [되살리기] 흐리게 + 이유(title · 낭독) · 누르면 같은 이유 알림 · 요청 없음', async ({ browser, baseURL }) => {
    const a = await admin(baseURL!);
    const SF: SysDef = { code: `SF${S}`, name: `먼저중지${S}`, dbms: 'Oracle', ver: '19c', schema: `SF${S}` };
    await mkSystem(a, SF);
    const offId = await mkArea(a, SF.code, { name: `먼저중지영역${S}` });
    const delId = await mkArea(a, SF.code, { name: `먼저삭제영역${S}` });
    for (const [id, kind] of [[offId, 'off'], [delId, 'delete']] as const) {
      const rev = ((await (await a.get(`/api/v1/areas/${id}`)).json()) as { rev: number }).rev;
      const r = await a.post(`/api/v1/areas/${id}/cleanup`, { headers: { 'If-Match': String(rev) }, data: { kind, why: kind === 'off' ? `TP6410 정리 ${S}` : '' } });
      expect(r.ok(), `영역 ${kind} — ${await r.text()}`).toBe(true);
    }
    // 페이지에 들어가기 전에 시스템 사용 중지(API로 준비 — 사용 중 영역이 없어 멈출 수 있음)
    const srev = String(((await (await a.get(`/api/v1/systems/${SF.code}`)).json()) as { rev: number }).rev);
    const st = await a.post(`/api/v1/systems/${SF.code}/stop`, { headers: { 'if-match': srev } });
    expect(st.status(), `시스템 사용 중지 — ${await st.text()}`).toBeLessThan(300);
    const p = await as(browser, baseURL, 'tadm');
    await p.goto(`/system?system=${SF.code}`);
    await expect(p.getByRole('heading', { level: 1 })).toHaveText(SF.name);
    await expect(p.getByRole('note')).toContainText('사용 중지한 시스템입니다');
    await archive(p).locator('summary').click();
    const R = `시스템 ‘${SF.name}’이(가) 사용 중지돼 있어 이 영역을 다시 사용할 수 없습니다 — 설정 › 시스템에서 시스템을 먼저 다시 사용하세요`;
    const V = `시스템 ‘${SF.name}’이(가) 사용 중지돼 있어 이 영역을 되살릴 수 없습니다 — 설정 › 시스템에서 시스템을 먼저 다시 사용하세요`;
    const restoreBtn = archRow(p, `먼저중지영역${S}`).getByRole('button', { name: '다시 사용' });
    const reviveBtn = archRow(p, `먼저삭제영역${S}`).getByRole('button', { name: /되살리기/ });
    for (const [b, why] of [[restoreBtn, R], [reviveBtn, V]] as const) {
      await expect(b).toHaveAttribute('aria-disabled', 'true');
      await expect(b).toHaveClass(/\bdisabled\b/);
      await expect(b).toHaveAttribute('title', why);
      await expect(b).toHaveAccessibleDescription(why);
    }
    const posts: string[] = [];
    p.on('request', (q) => { if (q.method() === 'POST' && /\/areas\/[^/]+\/(restore|revive)$/.test(q.url())) posts.push(q.url()); });
    // 흐린 버튼(aria-disabled)도 누를 수 있다(목업 — 누르면 이유 알림). Playwright는 aria-disabled를 비활성으로 보고 기다리므로 force
    await restoreBtn.click({ force: true });
    await expect(toasts(p)).toContainText(R);
    await reviveBtn.click({ force: true });
    await expect(toasts(p)).toContainText(V);
    expect(posts, '흐린 버튼은 요청하지 않음').toEqual([]);
  });
});
