// DB 카탈로그(SC-50, T-P5-205) — 기대 = 목업 docs/ux/mockups/db-catalog.html + docs/impl/trace/behaviors/db-catalog.json 문장.
// - 실제 API · 실제 DB. 자료는 화면 · API로만 만든다(DB 직접 insert 금지) — 시스템은 Admin API, 원천은 Admin 화면, 판은 모델러 화면에서 CSV로.
// - dbcat 서버(T-P5-203)가 main에 병합돼 서버가 필요한 행도 모두 실행한다(T-P5-213에서 fixme 풂).
// - 태그는 그 시험이 실제로 확인한 동작에만 붙인다(D-094 §6) — [원천 관리] 표시(004) · 패널 닫힘(006)은 원천 응답이 있어야 확인되므로 서버 필요 행.
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { acct, apiLogin, expect, gotoIdle, ok, toastWith } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { BH034_WARN, dbcatBaseCsv, dbcatBh034Csv } from './p5-205-db-catalog-csv';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
// 시작 · 끝에 이 worktree DB를 시드 TEMPLATE에서 다시 만든다(시험 시스템을 API로 만들므로)
resetScenarioBeforeAll();

const SYS = 'ERP';
const base = () => test.info().project.use.baseURL!;
type Login = { login: (a: ReturnType<typeof acct>) => Promise<unknown> };

/** 시험 시스템 — 있으면 그대로, 없으면 Admin API로 만든다 */
async function ensureSystem(code = SYS, name = '통합ERP') {
  const adm = await apiLogin(base(), 'tadm');
  try {
    const L = await ok<{ items: { code: string }[] }>(await adm.get('/api/v1/systems?limit=200'), '시스템 목록');
    if (L.items.some((x) => x.code === code)) return;
    const r = await adm.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code, name, dbms: 'Oracle', dbmsVersion: '19c', schema: code } });
    if (r.status() !== 201) throw new Error(`시스템 만들기 실패 ${r.status()} ${await r.text()}`);
  } finally {
    await adm.dispose();
  }
}
async function open(page: Page, auth: Login, id: string, url = `/db-catalog?system=${SYS}`) {
  await page.context().clearCookies();
  await auth.login(acct(id));
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await gotoIdle(page, url);
}
const srcSel = (p: Page) => p.getByRole('combobox', { name: '수집 원천' });
const tab = (p: Page, name: string | RegExp) => p.getByRole('tablist', { name: 'DB 카탈로그' }).getByRole('tab', { name, exact: typeof name === 'string' });
const pane = (p: Page) => p.locator('#dc-pane');
const q = (p: Page) => new URL(p.url()).searchParams;
/** 흐린 단추의 이유(aria-describedby) */
async function whyOf(p: Page, sel: string): Promise<string> {
  const id = await p.locator(sel).getAttribute('aria-describedby');
  return id ? ((await p.locator(`#${id}`).textContent()) ?? '') : '';
}
const csv = (name: string, text: string) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text, 'utf8') });
const FILES = (schema: string, extra = '') => dbcatBaseCsv(schema, extra).map((f) => csv(f.name, f.text));
/** Admin 화면에서 원천을 만든다(없을 때만) — 반환 = 원천 id */
async function ensureSource(p: Page, env: '운영' | '검증' | '개발', schema: string): Promise<string> {
  const name = `${env} · ${schema}`;
  if (!(await srcSel(p).getByRole('option', { name, exact: true }).count())) {
    await p.getByRole('button', { name: '원천 관리', exact: true }).click();
    if (await p.locator('#sf-new').isVisible()) await p.locator('#sf-new').click();
    await p.getByLabel('환경', { exact: true }).selectOption({ label: env });
    await p.getByLabel(/^대상 스키마/).fill(schema);
    // 패널의 저장 단추(빈 상태 안내의 [원천 만들기]와 이름이 같다)
    await p.locator('#sf-save').click();
  }
  const opt = srcSel(p).getByRole('option', { name, exact: true });
  await expect(opt).toHaveCount(1);
  return (await opt.getAttribute('value'))!;
}
/** 쓰기 요청 머리 — 행위자(X-NeoDB-Actor, F-1585) · 멱등 키 · If-Match */
async function meId(c: Awaited<ReturnType<typeof apiLogin>>): Promise<string> {
  return (await ok<{ id: string }>(await c.get('/api/v1/auth/me'), '나')).id;
}
/** 원천에 판 하나를 API로 저장한다(미리보기 → 저장) — 반환 = 판 id */
async function apiSnap(who: string, srcId: string, files: ReturnType<typeof csv>[]): Promise<string> {
  const c = await apiLogin(base(), who);
  try {
    const actor = await meId(c);
    const fd = new FormData();
    for (const f of files) fd.append('files', new Blob([f.buffer], { type: f.mimeType }), f.name);
    let pv = await ok<{ id: string; fingerprint: string; status: string }>(
      await c.post(`/api/v1/dbcat/sources/${srcId}/previews`, { headers: { 'idempotency-key': randomUUID(), 'x-neodb-actor': actor }, multipart: fd }),
      '미리보기',
    );
    for (let i = 0; pv.status === 'reading' && i < 50; i++) {
      await new Promise((r) => setTimeout(r, 200));
      pv = await ok(await c.get(`/api/v1/dbcat/previews/${pv.id}`), '미리보기 상태');
    }
    const saved = await ok<{ snapshot: { id: string } }>(
      await c.post(`/api/v1/dbcat/sources/${srcId}/snapshots`, { headers: { 'idempotency-key': randomUUID(), 'x-neodb-actor': actor }, data: { previewId: pv.id, fingerprint: pv.fingerprint } }),
      '판 저장',
    );
    return saved.snapshot.id;
  } finally {
    await c.dispose();
  }
}
async function pickFiles(p: Page, files: ReturnType<typeof csv>[]) {
  const chooser = p.waitForEvent('filechooser');
  await p.locator('#dc-pick').click();
  await (await chooser).setFiles(files);
}

test.beforeAll(async () => {
  await ensureSystem();
});

/* ───────────── 서버 없이 되는 행(실행) ───────────── */

test('[SC-50][BH-db-catalog-002] dbcat.view가 없는 계정(역할 없음) — 탭 · 목록 대신 ‘DB 카탈로그를 볼 권한이 없습니다’ + 이유, 머리의 원천 고르기 · 버튼 숨김', async ({ page, accountAuth }) => {
  await open(page, accountAuth, 'tview');
  await expect(page.getByRole('heading', { level: 1, name: 'DB 카탈로그' })).toBeVisible();
  await expect(page.locator('#dc-gate')).toContainText('DB 카탈로그를 볼 권한이 없습니다');
  await expect(page.locator('#dc-gate')).toContainText('역할이 있는 계정(모델러 · DA · 기관 담당자 · Admin · 감리)이 조회 범위 안의 시스템만 봅니다. 필요하면 Admin에게 요청하세요.');
  await expect(srcSel(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: '원천 관리' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: '시스템 홈' })).toHaveCount(0);
  await expect(page.getByRole('tablist', { name: 'DB 카탈로그' })).toHaveCount(0);
});

test('[BH-db-catalog-002] 조회 범위 밖 직접 진입(외주 모델러 tmod — 범위 ERP가 RQMS 주소를 엶) — 탭 · 목록 대신 ‘DB 카탈로그를 볼 권한이 없습니다’, 원천 목록을 부르지 않음', async ({ page, accountAuth }) => {
  const calls: string[] = [];
  page.on('request', (r) => {
    if (/\/api\/v1\/systems\/RQMS\/dbcat\//.test(r.url())) calls.push(r.url());
  });
  await open(page, accountAuth, 'tmod', '/db-catalog?system=RQMS');
  await expect(page.locator('#dc-gate')).toContainText('DB 카탈로그를 볼 권한이 없습니다');
  await expect(srcSel(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: '원천 관리' })).toHaveCount(0);
  await expect(page.getByRole('tablist', { name: 'DB 카탈로그' })).toHaveCount(0);
  expect(q(page).get('system')).toBe('RQMS');
  expect(calls).toEqual([]);
});

test('[BH-db-catalog-005] [시스템 홈]을 누르면 /system?system=<시스템>으로 이동', async ({ page, accountAuth }) => {
  await open(page, accountAuth, 'town');
  await expect(page.getByRole('link', { name: '시스템 홈', exact: true })).toHaveAttribute('href', `/system?system=${SYS}`);
  await page.getByRole('link', { name: '시스템 홈', exact: true }).click();
  await page.waitForURL((u) => u.pathname === '/system' && u.searchParams.get('system') === SYS);
});

// BH-006의 ‘열린 패널은 닫힘’은 패널(원천 관리)이 원천 응답을 받아야 열려 아래 서버 필요 행에서 확인한다 — 여기는 BH-042(탭 다섯 · tab=match · conform)만
test('[BH-db-catalog-042] 탭 다섯(수집 · 수집 이력 · 테이블 · 컬럼 · 모델 비교 · 표준 준수) — 클릭 · ←/→/Home/End로 옮기고 주소 tab=이 바뀜(match · conform 포함)', async ({ page, accountAuth }) => {
  await open(page, accountAuth, 'town');
  const names = await page.getByRole('tablist', { name: 'DB 카탈로그' }).getByRole('tab').allTextContents();
  expect(names.map((x) => x.replace(/\s*\d+$/, ''))).toEqual(['수집', '수집 이력', '테이블 · 컬럼', '모델 비교', '표준 준수']);
  await expect(tab(page, '수집')).toHaveAttribute('aria-selected', 'true');
  await tab(page, /^수집 이력/).click();
  await expect.poll(() => q(page).get('tab')).toBe('hist');
  await expect(tab(page, /^수집 이력/)).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => q(page).get('tab')).toBe('tables');
  await expect(tab(page, '테이블 · 컬럼')).toBeFocused();
  await page.keyboard.press('End');
  await expect.poll(() => q(page).get('tab')).toBe('conform');
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => q(page).get('tab')).toBe('collect');
  await page.keyboard.press('ArrowLeft');
  await expect.poll(() => q(page).get('tab')).toBe('conform');
  await page.keyboard.press('Home');
  await expect.poll(() => q(page).get('tab')).toBe('collect');
  await tab(page, '모델 비교').click();
  await expect.poll(() => q(page).get('tab')).toBe('match');
});

test('[BH-db-catalog-041] 머리 오른쪽 [화면 안내] — 펼치면 하는 일 · 순서, 수집 권한이 없으면 ‘보기만 — 수집은 Admin · 그 시스템 담당 DA · 담당 모델러’', async ({ page, accountAuth }) => {
  await open(page, accountAuth, 'town');
  const b = page.locator('.page-header').getByRole('button', { name: /화면 안내/ });
  await expect(b).toBeVisible();
  await b.click();
  await expect(b).toHaveAttribute('aria-expanded', 'true');
  const g = page.getByRole('region', { name: 'DB 카탈로그 화면 안내' });
  await expect(g).toContainText('수집한 DB 구조(판) · 판 사이 변경 · 모델과의 일치율 · DB 기준 표준 준수를 봅니다.');
  await expect(g).toContainText('보기만 — 수집은 Admin · 그 시스템 담당 DA · 담당 모델러');
});

/* ───────────── 서버(T-P5-203)가 필요한 행 — 203 병합 대기 ───────────── */

test.describe('원천 · 수집 · 이력 · 테이블(서버 필요)', () => {
  test.describe.configure({ mode: 'serial' });

  test('[BH-db-catalog-007][BH-db-catalog-029][BH-db-catalog-028] 원천이 없으면 안내 — Admin [원천 만들기] → SRC-<시스템>-OP가 생기고 골라짐 · 원천 관리 패널 표 · 고치기 폼', async ({ page, accountAuth }) => {
    // 빈 상태(007)는 원천을 만들지 않는 전용 시스템으로 늘 확인한다(TP5213-03 — 조건부 건너뜀 없음)
    await ensureSystem('DCNOSRC', '카탈로그원천없음');
    await open(page, accountAuth, 'town', '/db-catalog?system=DCNOSRC');
    await expect.poll(() => q(page).get('system')).toBe('DCNOSRC');
    await expect(srcSel(page).locator('option[value^="SRC-"]')).toHaveCount(0);
    await expect(pane(page)).toContainText('수집 원천이 없습니다');
    await expect(pane(page)).toContainText('원천은 Admin이 만듭니다.');
    await expect(pane(page).getByRole('button', { name: '원천 만들기' })).toHaveCount(0);
    await open(page, accountAuth, 'tadm', '/db-catalog?system=DCNOSRC');
    await expect(pane(page)).toContainText('수집 원천이 없습니다');
    await expect(pane(page).getByRole('button', { name: '원천 만들기' })).toBeVisible();
    await expect(pane(page)).not.toContainText('원천은 Admin이 만듭니다.');
    await open(page, accountAuth, 'tadm');
    const id = await ensureSource(page, '운영', SYS);
    expect(id).toBe(`SRC-${SYS}-OP`);
    await expect.poll(() => q(page).get('src')).toBe(id);
    await page.getByRole('button', { name: '원천 관리', exact: true }).click();
    const pn = page.getByRole('complementary', { name: '상세' });
    await expect(pn.getByRole('heading', { name: '수집 원천 관리' })).toBeVisible();
    await expect(pn.locator('tbody tr').first()).toContainText(id);
    await expect(pn.getByRole('heading', { name: `고치기 — ${id}` })).toBeVisible();
    await expect(pn.getByLabel('환경', { exact: true })).toBeDisabled();
    await expect(pn).toContainText('파일 수집(CSV · DDL) 지금 · 접속 수집 다음 단계');
    await expect(pn.locator('#sf-new')).toBeVisible();
  });

  test('[BH-db-catalog-004] [원천 관리] — 원천 목록을 받은 화면에서 dbcat.source가 있으면(Admin) 보이고, 없으면(기관 담당자) 숨김', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tadm');
    await expect(srcSel(page).getByRole('option').first()).toHaveAttribute('value', /^SRC-/);
    await expect(page.getByRole('button', { name: '원천 관리', exact: true })).toBeVisible();
    await open(page, accountAuth, 'town');
    // 같은 시스템 · 같은 원천 목록을 받은 뒤에도 숨는다(응답이 없어 숨는 것이 아님)
    await expect(srcSel(page).getByRole('option').first()).toHaveAttribute('value', /^SRC-/);
    await expect(page.getByRole('link', { name: '시스템 홈', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: '원천 관리', exact: true })).toHaveCount(0);
  });

  test('[BH-db-catalog-006] 탭 클릭 · ←/→/Home/End — 탭을 옮기고 주소 tab=이 바뀌며, 열린 패널(원천 관리)은 닫힘', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tadm');
    // 닫힌 패널은 숨겨져 역할로 찾을 수 없다 — id로 잡아 열림 표시(open)를 본다
    const pn = page.locator('#pn-dc');
    await page.getByRole('button', { name: '원천 관리', exact: true }).click();
    await expect(pn).toHaveClass(/\bopen\b/);
    await expect(pn.getByRole('heading', { name: '수집 원천 관리' })).toBeVisible();
    await tab(page, /^수집 이력/).click();
    await expect.poll(() => q(page).get('tab')).toBe('hist');
    await expect(pn).not.toHaveClass(/\bopen\b/);
    await expect(pn.getByRole('heading', { name: '수집 원천 관리' })).toHaveCount(0);
    await page.getByRole('button', { name: '원천 관리', exact: true }).click();
    await expect(pn).toHaveClass(/\bopen\b/);
    await tab(page, /^수집 이력/).focus();
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => q(page).get('tab')).toBe('tables');
    await expect(tab(page, '테이블 · 컬럼')).toBeFocused();
    await expect(pn).not.toHaveClass(/\bopen\b/);
    await page.keyboard.press('Home');
    await expect.poll(() => q(page).get('tab')).toBe('collect');
    await page.keyboard.press('End');
    await expect.poll(() => q(page).get('tab')).toBe('conform');
  });

  test('[BH-db-catalog-030][BH-db-catalog-032] 스키마가 비거나 규칙 · 시스템 스키마면 폼 오류 · 저장 안 함, 모든 환경이 있으면 [새 원천] 없음', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tadm');
    await page.getByRole('button', { name: '원천 관리', exact: true }).click();
    for (const [v, msg] of [
      ['', '대상 스키마를 하나 이상 입력하세요'],
      ['1AB', '스키마 이름 규칙(Oracle)에 맞지 않습니다 — 1AB'],
      ['SYS', '시스템 스키마는 수집 대상이 될 수 없습니다 — SYS'],
    ] as const) {
      await page.locator('#sf-sch').fill(v);
      await page.locator('#sf-save').click();
      await expect(page.locator('#sf-err')).toContainText(msg);
      await expect(page.locator('#sf-sch')).toHaveAttribute('aria-invalid', 'true');
    }
    await page.getByRole('button', { name: '닫기' }).first().click();
    await ensureSource(page, '검증', 'QA_DC');
    await ensureSource(page, '개발', 'DV_DC');
    await page.getByRole('button', { name: '원천 관리', exact: true }).click();
    await expect(page.locator('#sf-new')).toHaveCount(0);
    await expect(page.locator('#pn-dc')).toContainText('이 시스템에는 운영 · 검증 · 개발 원천이 모두 있습니다');
  });

  test('[BH-db-catalog-001][BH-db-catalog-008][BH-db-catalog-033] 머리 · 원천 고르기 · 주소, 수집 탭 원천 요약 · 3단계 카드 · 하단 안내', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmulti');
    await expect(page.locator('#dc-sys')).toHaveText('통합ERP · Oracle 19c');
    await expect(srcSel(page).getByRole('option', { name: `운영 · ${SYS}`, exact: true })).toHaveCount(1);
    await expect.poll(() => [q(page).get('system'), q(page).get('src'), q(page).get('tab')]).toEqual([SYS, `SRC-${SYS}-OP`, 'collect']);
    await expect(pane(page)).toContainText(`운영 · Oracle · 스키마 ${SYS} · 마지막 판`);
    await expect(page.locator('.dc-step b')).toHaveText(['1추출 SQL 내려받기', '2DBA가 실행해 CSV 3개로 저장', '3파일 올리기 → 미리보기 → 판으로 저장']);
    await expect(pane(page)).toContainText('접속 수집(서버가 직접 조회)은 다음 단계(C4)에서 열립니다.');
  });

  test('[BH-db-catalog-009] [추출 SQL 내려받기] — neodb-catalog-<원천>-oracle.sql을 받고 ‘DBA에게 전달해 실행하세요’', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmulti');
    const dl = page.waitForEvent('download');
    await page.locator('#dc-sql').click();
    const d = await dl;
    expect(d.suggestedFilename()).toBe(`neodb-catalog-SRC-${SYS}-OP-oracle.sql`);
    // 스트림 read()는 데이터가 오기 전이면 null — 내려받은 파일을 다 받은 뒤 통째로 읽는다
    const sql = await readFile(await d.path(), 'utf8');
    expect(sql.charCodeAt(0)).not.toBe(0xfeff);
    expect(sql).toContain('ALL_TAB_COLUMNS');
    expect(sql).toContain(`'${SYS}'`);
    await expect(toastWith(page, '추출 SQL(Oracle)을 내려받았습니다 — DBA에게 전달해 실행하세요')).toBeVisible();
  });

  test('[BH-db-catalog-010] 수집 권한이 없는 기관 담당자 — [추출 SQL 내려받기] · [파일 고르기] 흐리게 + 이유, 아래 같은 안내', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'town');
    const W = 'Admin · 이 시스템 담당 DA · 담당 모델러만 할 수 있습니다';
    for (const s of ['#dc-sql', '#dc-pick']) {
      await expect(page.locator(s)).toHaveAttribute('aria-disabled', 'true');
      expect(await whyOf(page, s)).toBe(W);
    }
    await expect(pane(page)).toContainText(`수집(추출 SQL · 파일 올리기 · 판 저장)은 ${W}. 지금은 수집 이력과 테이블 · 컬럼을 볼 수 있습니다.`);
  });

  test('[BH-db-catalog-012][BH-db-catalog-014][BH-db-catalog-036][BH-db-catalog-018] CSV 3개 → 미리보기(저장 전) · 수 · 첫 판/이전 판 대비 · 주 버튼 [판으로 저장] 하나 · [취소]', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmulti');
    await expect(page.locator('#dc-pick')).toHaveText('파일 고르기');
    await pickFiles(page, FILES(SYS));
    const box = page.locator('#dc-prev');
    await expect(box.getByRole('heading', { name: '미리보기 — 아직 저장하지 않았습니다' })).toBeVisible();
    await expect(box).toContainText('파일: tables.csv');
    // 키 = 제약 이름 수(목업 dbcat.js counts — 스키마.테이블.제약 이름 고유 수): PK_PRJ_M · PK_PRJ_MBR_D · FK_MBR_PRJ = 3(행은 4)
    await expect(box.locator('.dc-kv b')).toHaveText(['2', '3', '3']);
    await expect(box).toContainText(/첫 판입니다|이전 판\(CAT-/);
    await expect(page.locator('#dc-pick')).toHaveText('파일 다시 고르기');
    await expect(pane(page).locator('.btn.primary')).toHaveText(['판으로 저장']);
    await page.locator('#dc-cancel').click();
    await expect(box).toHaveCount(0);
  });

  test('[BH-db-catalog-015][BH-db-catalog-016] 막는 문제 — 빨간 띠 · [판으로 저장] 흐리게(‘막는 문제를 먼저 해결하세요’), 경고 — 노란 띠 ‘경고 n종 — 저장할 수 있습니다’', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmulti');
    await pickFiles(page, FILES(SYS).slice(0, 2));
    await expect(page.locator('#dc-prev .banner.danger b')).toHaveText(/^저장할 수 없습니다 — 막는 문제 \d+건$/);
    await expect(page.locator('#dc-save')).toHaveAttribute('aria-disabled', 'true');
    expect(await whyOf(page, '#dc-save')).toBe('막는 문제를 먼저 해결하세요');
    await pickFiles(page, FILES(SYS, `${SYS},NO_CM_T,TABLE,,1\n`));
    await expect(page.locator('#dc-prev .banner.warning b')).toHaveText(/^경고 \d+종 — 저장할 수 있습니다$/);
    await expect(page.locator('#dc-prev .banner.warning')).toContainText('코멘트 없는 테이블');
    await expect(page.locator('#dc-save')).not.toHaveAttribute('aria-disabled', 'true');
    await page.locator('#dc-cancel').click();
  });

  test('[BH-db-catalog-034] 대소문자만 다른 테이블 이름(CI_T · ci_t) — 경고 ‘대소문자만 다른 이름(따로 저장 — …)’, 저장하면 둘 다 원래 철자로 따로 남음', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmulti');
    // 같은 CSV를 실제 파서에 넣은 건수 = 2(테이블 묶음 CI_T/ci_t + 컬럼 묶음 CI_T.ID/ci_t.ID — 목업 dbcat.js와 같음): apps/web/test/db-catalog-parse.test.ts
    await pickFiles(page, dbcatBh034Csv(SYS).map((f) => csv(f.name, f.text)));
    const warn = page.locator('#dc-prev .banner.warning');
    await expect(warn).toContainText(`${BH034_WARN.k} ${BH034_WARN.n}건`);
    for (const s of BH034_WARN.samples) await expect(warn).toContainText(s);
    await expect(page.locator('#dc-prev .banner.danger')).toHaveCount(0);
    await expect(page.locator('#dc-prev .dc-kv b').first()).toHaveText('4');
    await page.locator('#dc-save').click();
    await page.getByRole('dialog', { name: '판으로 저장' }).getByRole('button', { name: '판으로 저장' }).click();
    await expect.poll(() => q(page).get('tab')).toBe('hist');
    await pane(page).locator('table.dc-hist tbody tr').first().getByRole('button', { name: '테이블 보기' }).click();
    await expect.poll(() => q(page).get('tab')).toBe('tables');
    // 둘 다 따로 — 이름은 원래 철자 그대로(대소문자 구분)
    await expect(pane(page).locator(`tr[data-t]`).filter({ hasText: /\bCI_T\b/ })).toHaveCount(1);
    await expect(pane(page).locator(`tr[data-t]`).filter({ hasText: /\bci_t\b/ })).toHaveCount(1);
  });

  test('[BH-db-catalog-035] 테이블 파일의 모르는 열(COLUMN_NAME)은 ‘모르는 열(무시)’ 경고로 읽고, DATA_TYPE 없는 컬럼 파일은 ‘컬럼 파일로 보이지만 필수 열이 없습니다 — DATA_TYPE’ 하나로 막음(‘컬럼 파일이 없습니다’ 겹치지 않음)', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmulti');
    // ① 테이블 파일에 모르는 열 COLUMN_NAME — 테이블 파일로 읽고 경고만
    const tUnk = csv('tables.csv', `SCHEMA_NAME,TABLE_NAME,TABLE_TYPE,COMMENTS,NUM_ROWS,COLUMN_NAME\n${SYS},PRJ_M,TABLE,프로젝트,10,X\n${SYS},PRJ_MBR_D,TABLE,프로젝트 구성원,20,Y\n`);
    const [, c, k] = FILES(SYS);
    await pickFiles(page, [tUnk, c!, k!]);
    await expect(page.locator('#dc-prev .banner.warning')).toContainText('모르는 열(무시)');
    await expect(page.locator('#dc-prev .banner.warning')).toContainText('tables.csv: COLUMN_NAME');
    await expect(page.locator('#dc-prev .banner.danger')).toHaveCount(0);
    await expect(page.locator('#dc-prev .dc-kv b').first()).toHaveText('2');
    // ② 컬럼 고유 열(COLUMN_ID)은 있는데 DATA_TYPE이 없는 파일 — 필수 열 누락 하나로 막고 ‘컬럼 파일이 없습니다’를 겹쳐 내지 않음
    const cNoType = csv('columns.csv', `SCHEMA_NAME,TABLE_NAME,COLUMN_ID,COLUMN_NAME,NULLABLE\n${SYS},PRJ_M,1,PRJ_ID,N\n`);
    const [t] = FILES(SYS);
    await pickFiles(page, [t!, cNoType, k!]);
    const danger = page.locator('#dc-prev .banner.danger');
    await expect(danger).toContainText('컬럼 파일로 보이지만 필수 열이 없습니다 — DATA_TYPE');
    await expect(danger).not.toContainText('컬럼 파일이 없습니다');
    await expect(danger.locator('li').filter({ hasText: '필수 열이 없습니다' })).toHaveCount(1);
    await expect(page.locator('#dc-save')).toHaveAttribute('aria-disabled', 'true');
    await page.locator('#dc-cancel').click();
  });

  test('[BH-db-catalog-017][BH-db-catalog-019][BH-db-catalog-021] [판으로 저장] → 확인 → 새 판 · 수집 이력 탭 · 안내, 이력 목록 열 · [테이블 보기]', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmulti');
    await pickFiles(page, FILES(SYS));
    await page.locator('#dc-save').click();
    const dlg = page.getByRole('dialog', { name: '판으로 저장' });
    await expect(dlg).toContainText(`SRC-${SYS}-OP의 새 판으로 저장합니다. 판은 저장 뒤 고치거나 지울 수 없습니다.`);
    await dlg.getByRole('button', { name: '판으로 저장' }).click();
    await expect(toastWith(page, /^판 CAT-ERP-OP-\d+을\(를\) 저장했습니다 — .* · 감사 로그에 남았습니다$/)).toBeVisible();
    await expect.poll(() => q(page).get('tab')).toBe('hist');
    await expect(pane(page).locator('.listhead')).toContainText('최근 순 · 판은 저장 뒤 바뀌지 않습니다');
    await expect(pane(page).locator('table.dc-hist thead th')).toHaveText(['판', '수집 시각', '수집자', '방식', '파일', '테이블', '컬럼', '제약', '경고', '']);
    const first = pane(page).locator('table.dc-hist tbody tr').first();
    await expect(first.locator('td').nth(2)).toHaveText('시험 겸임(모델러+DA)');
    await expect(first.locator('td').nth(3)).toHaveText('파일');
    await expect(pane(page).getByRole('button', { name: /고치기|지우기|삭제/ })).toHaveCount(0);
    const id = (await first.locator('td').first().textContent())!;
    await first.getByRole('button', { name: '테이블 보기' }).click();
    await expect.poll(() => [q(page).get('tab'), q(page).get('snap')]).toEqual(['tables', id]);
  });

  test('[BH-db-catalog-020][BH-db-catalog-022] 판이 없는 원천은 ‘아직 수집한 판이 없습니다’ + [수집으로], 두 판 비교(같은 판 · 다른 판)', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmulti', `/db-catalog?system=${SYS}&src=SRC-${SYS}-DV&tab=hist`);
    await expect(pane(page)).toContainText('아직 수집한 판이 없습니다');
    await pane(page).getByRole('button', { name: '수집으로' }).click();
    await expect.poll(() => q(page).get('tab')).toBe('collect');
    await open(page, accountAuth, 'tmulti', `/db-catalog?system=${SYS}&src=SRC-${SYS}-OP`);
    await pickFiles(page, FILES(SYS, `${SYS},NEW_T,TABLE,새 테이블,1\n`));
    await page.locator('#dc-save').click();
    await page.getByRole('dialog', { name: '판으로 저장' }).getByRole('button', { name: '판으로 저장' }).click();
    await expect.poll(() => q(page).get('tab')).toBe('hist');
    await expect(page.locator('#dc-cmp')).toContainText('테이블 +1');
    await expect(page.locator('#dc-cmp tbody')).toContainText(`${SYS}.NEW_T`);
    await page.locator('#dc-ca').selectOption({ index: 0 });
    await expect(page.locator('#dc-cmp')).toHaveText('서로 다른 두 판을 고르세요');
  });

  test('[BH-db-catalog-023][BH-db-catalog-024][BH-db-catalog-025][BH-db-catalog-026][BH-db-catalog-027] 테이블 · 컬럼 — 판 고르기(최신) · 찾기(q=) · 칩(f=) · 행 → 패널(sel=) · 판 바꾸면 패널 닫힘', async ({ page, accountAuth }) => {
    // 판 바꾸기(027)를 늘 확인하도록 두 판을 API로 준비한다(F-1585 — 조건부 건너뜀 없음)
    const snapOld = await apiSnap('tmulti', `SRC-${SYS}-OP`, FILES(SYS));
    const snapNew = await apiSnap('tmulti', `SRC-${SYS}-OP`, FILES(SYS, `${SYS},T027_T,TABLE,판 바꾸기,1\n`));
    expect(snapNew).not.toBe(snapOld);
    await open(page, accountAuth, 'town', `/db-catalog?system=${SYS}&src=SRC-${SYS}-OP&tab=tables`);
    await expect(page.locator('#dc-snap option').first()).toContainText('(최신)');
    expect(await page.locator('#dc-snap option').count()).toBeGreaterThanOrEqual(2);
    await expect(pane(page).locator('table.dc-tables thead th')).toHaveText(['테이블', '종류', '코멘트', '컬럼', '행 수(추정)', 'PK']);
    await page.locator('#dc-q').fill('구성원');
    await expect.poll(() => q(page).get('q')).toBe('구성원');
    await expect(page.locator('#dc-lh')).toContainText('개 중 1개');
    await page.locator('#dc-q').fill('');
    await page.locator('[data-tf="nopk"]').click();
    await expect.poll(() => q(page).get('f')).toBe('nopk');
    await page.locator('[data-tf=""]').click();
    await page.locator(`tr[data-t="${SYS}.PRJ_MBR_D"]`).click();
    await expect.poll(() => q(page).get('sel')).toBe(`${SYS}.PRJ_MBR_D`);
    const pn = page.locator('#pn-dc');
    await expect(pn.getByRole('heading', { name: 'PRJ_MBR_D' })).toBeVisible();
    await expect(pn.locator('table.dc-cols tbody tr').first()).toContainText('PRJ_ID PK');
    await expect(pn.locator('table.dc-keys')).toContainText('PRJ_M(PRJ_ID) · CASCADE');
    // 027 — 최신 판(snapNew)에는 T027_T가 있고, 앞 판(snapOld)으로 바꾸면 주소 snap · 테이블 목록이 그 판으로(TP5213-04)
    await expect(page.locator('#dc-snap')).toHaveValue(snapNew);
    await expect(pane(page).locator(`tr[data-t="${SYS}.T027_T"]`)).toHaveCount(1);
    await page.locator('#dc-snap').selectOption(snapOld);
    await expect.poll(() => q(page).get('snap')).toBe(snapOld);
    await expect(page.locator('#dc-snap')).toHaveValue(snapOld);
    await expect(pane(page).locator(`tr[data-t="${SYS}.T027_T"]`)).toHaveCount(0);
    await expect(pane(page).locator(`tr[data-t="${SYS}.PRJ_MBR_D"]`)).toHaveCount(1);
    await expect.poll(() => q(page).get('sel')).toBeNull();
    await expect(pn).not.toHaveClass(/open/);
    // 다시 최신 판으로 — T027_T가 돌아온다
    await page.locator('#dc-snap').selectOption(snapNew);
    await expect.poll(() => q(page).get('snap')).toBe(snapNew);
    await expect(pane(page).locator(`tr[data-t="${SYS}.T027_T"]`)).toHaveCount(1);
  });

  test('[BH-db-catalog-003][BH-db-catalog-037] 원천을 바꾸면 미리보기 · 판 · 선택이 풀림', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmulti', `/db-catalog?system=${SYS}&src=SRC-${SYS}-OP`);
    await pickFiles(page, FILES(SYS));
    await expect(page.locator('#dc-prev')).toBeVisible();
    await srcSel(page).selectOption(`SRC-${SYS}-QA`);
    await expect(page.locator('#dc-prev')).toHaveCount(0);
    await expect.poll(() => q(page).get('src')).toBe(`SRC-${SYS}-QA`);
  });

  test('[BH-db-catalog-011][BH-db-catalog-031] Admin이 원천을 수집 중지로 저장 → 경고 띠 · 수집 버튼 흐리게, 판은 그대로 보임 → 다시 사용', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tadm', `/db-catalog?system=${SYS}&src=SRC-${SYS}-OP`);
    await page.getByRole('button', { name: '원천 관리', exact: true }).click();
    await page.locator('#sf-st').selectOption('중지');
    await page.locator('#sf-save').click();
    await expect(toastWith(page, `원천 SRC-${SYS}-OP을(를) 저장했습니다 — 감사 로그에 남았습니다`)).toBeVisible();
    const W = '이 원천은 수집 중지 상태입니다 — 원천 관리에서 다시 사용으로 바꾸세요';
    await expect(pane(page).locator('.banner.warning')).toHaveText(W);
    expect(await whyOf(page, '#dc-pick')).toBe(W);
    await expect(srcSel(page).locator('option:checked')).toHaveText(`운영 · ${SYS} (수집 중지)`);
    await tab(page, /^수집 이력/).click();
    await expect(pane(page).locator('table.dc-hist tbody tr').first()).toBeVisible();
    await page.getByRole('button', { name: '원천 관리', exact: true }).click();
    await page.locator('#sf-st').selectOption('사용');
    await page.locator('#sf-save').click();
    await expect(toastWith(page, `원천 SRC-${SYS}-OP을(를) 저장했습니다 — 감사 로그에 남았습니다`)).toBeVisible();
    // 첫 저장의 같은 글 알림이 남아 있을 수 있어, 다시 사용이 실제로 반영됐는지 원천 고르기로 확인한다(다음 행이 수집하므로)
    await expect(srcSel(page).locator('option:checked')).toHaveText(`운영 · ${SYS}`);
  });

  test('[BH-db-catalog-038] 확인 창을 연 사이 원천이 수집 중지되면 저장하지 않고 ‘이 원천은 수집 중지 상태입니다 — 저장하지 않았습니다’', async ({ page, accountAuth, browser }) => {
    await open(page, accountAuth, 'tmulti', `/db-catalog?system=${SYS}&src=SRC-${SYS}-OP`);
    await pickFiles(page, FILES(SYS));
    await page.locator('#dc-save').click();
    const adm = await apiLogin(base(), 'tadm');
    try {
      const L = await ok<{ items: { id: string; rev: number }[] }>(await adm.get(`/api/v1/systems/${SYS}/dbcat/sources`), '원천');
      const s = L.items.find((x) => x.id === `SRC-${SYS}-OP`)!;
      const actor = await meId(adm);
      await ok(await adm.post(`/api/v1/dbcat/sources/${s.id}/stop`, { headers: { 'if-match': String(s.rev), 'x-neodb-actor': actor } }), '수집 중지');
      await page.getByRole('dialog', { name: '판으로 저장' }).getByRole('button', { name: '판으로 저장' }).click();
      await expect(toastWith(page, '이 원천은 수집 중지 상태입니다 — 저장하지 않았습니다')).toBeVisible();
      const L2 = await ok<{ items: { id: string; rev: number }[] }>(await adm.get(`/api/v1/systems/${SYS}/dbcat/sources`), '원천');
      await ok(await adm.post(`/api/v1/dbcat/sources/${s.id}/resume`, { headers: { 'if-match': String(L2.items.find((x) => x.id === s.id)!.rev), 'x-neodb-actor': actor } }), '다시 사용');
    } finally {
      await adm.dispose();
    }
    void browser;
  });

  test('[BH-db-catalog-039] 사용 중지한 시스템 — Admin은 그대로 열고 경고 띠 · 쓰기 흐림', async ({ page, accountAuth }) => {
    // 시스템 사용 중지 · 되살리기는 시스템 설정 API로(시험 시스템 따로)
    await ensureSystem('DCOFF', '카탈로그중지');
    const adm = await apiLogin(base(), 'tadm');
    try {
      const s = await ok<{ rev: number }>(await adm.get('/api/v1/systems/DCOFF'), '시스템');
      await ok(await adm.post('/api/v1/systems/DCOFF/stop', { headers: { 'if-match': String(s.rev), 'x-neodb-actor': await meId(adm) }, data: {} }), '사용 중지');
    } finally {
      await adm.dispose();
    }
    await open(page, accountAuth, 'tadm', '/db-catalog?system=DCOFF');
    await expect(page.locator('#dc-sysw')).toContainText('사용 중지한 시스템입니다 — 수집 · 원천 변경을 할 수 없습니다');
    expect(await page.locator('#dc-srcnew').getAttribute('aria-disabled')).toBe('true');
    expect(await whyOf(page, '#dc-srcnew')).toBe('사용 중지한 시스템입니다 — 수집 · 원천 변경을 할 수 없습니다');
  });

  // F-1602(T-P5-204가 서버 404를 고침) · F-1604: BH-039 상태에 기대지 않고 전용 시스템(DCOFF40)을 이 시험에서 직접 사용 중지한다.
  // 바뀐 시스템(통합ERP)에 원천을 API로 두어 수집 버튼이 그려지게 하고, 쓰기 잠금(흐림 + 이유)까지 단언한다.
  test('[BH-db-catalog-040] 사용 중지한 시스템을 설정 권한 없는 계정이 열면 다른 시스템을 열고 안내, 주소 system은 요청한 시스템, 바뀐 시스템의 쓰기는 흐림 + 이유', async ({ page, accountAuth }) => {
    await ensureSystem('DCOFF40', '카탈로그중지40');
    const adm = await apiLogin(base(), 'tadm');
    try {
      const actor = await meId(adm);
      const s = await ok<{ rev: number; state?: string }>(await adm.get('/api/v1/systems/DCOFF40'), '시스템');
      const st = await adm.post('/api/v1/systems/DCOFF40/stop', { headers: { 'if-match': String(s.rev), 'x-neodb-actor': actor }, data: {} });
      expect([200, 409], `사용 중지 — ${await st.text()}`).toContain(st.status());
      // 바뀐 시스템(ERP)에 원천이 없으면 만든다(있으면 409 — 그대로 씀)
      const L = await ok<{ items: { env: string }[] }>(await adm.get(`/api/v1/systems/${SYS}/dbcat/sources`), '원천 목록');
      if (!L.items.length) await ok(await adm.post(`/api/v1/systems/${SYS}/dbcat/sources`, { headers: { 'idempotency-key': randomUUID(), 'x-neodb-actor': actor }, data: { env: '운영', schemas: [SYS] } }), '원천');
    } finally {
      await adm.dispose();
    }
    // 서버 — 사용 중지 시스템의 원천 목록이 404가 아니라 시스템 상태와 함께 온다(F-1602)
    const tm = await apiLogin(base(), 'tmulti');
    try {
      const r = await ok<{ sys: { code: string; name: string; off: boolean } }>(await tm.get('/api/v1/systems/DCOFF40/dbcat/sources'), '중지 시스템 원천 목록');
      expect(r.sys).toMatchObject({ code: 'DCOFF40', name: '카탈로그중지40', off: true });
    } finally {
      await tm.dispose();
    }
    await open(page, accountAuth, 'tmulti', '/db-catalog?system=DCOFF40');
    await expect(toastWith(page, /^요청한 시스템 ‘카탈로그중지40’은\(는\) 사용 중지됨 — 지금은 ‘통합ERP’을\(를\) 엽니다/)).toBeVisible();
    const REDIR = '요청한 시스템 ‘카탈로그중지40’은(는) 사용 중지됨 — 지금 보는 것은 ‘통합ERP’입니다. ‘통합ERP’에 수집하려면 시스템 홈에서 다시 여세요';
    await expect(page.locator('#dc-sysw')).toHaveText(REDIR);
    await expect(page.locator('#dc-sys')).toContainText('통합ERP');
    expect(q(page).get('system')).toBe('DCOFF40');
    // 바뀐 시스템에서도 쓰기(추출 SQL · 파일 고르기)는 흐리게 + 같은 이유(WR5-03, UV-02)
    for (const sel of ['#dc-sql', '#dc-pick']) {
      await expect(page.locator(sel)).toHaveAttribute('aria-disabled', 'true');
      expect(await whyOf(page, sel)).toBe(REDIR);
    }
    // 눌러도 파일 고르기 창이 열리지 않는다
    let chooser = false;
    page.once('filechooser', () => (chooser = true));
    // aria-disabled(흐림)는 Playwright가 ‘누를 수 없음’으로 보므로 force로 누른다 — 화면은 이유 알림만
    await page.locator('#dc-pick').click({ force: true });
    await expect(toastWith(page, REDIR)).toBeVisible();
    expect(chooser).toBe(false);
  });
});
