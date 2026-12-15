// S-22 DB 카탈로그 권한 · 상태(T-P5-212, 역할 시나리오) — 01-task-list §2 72줄 전부.
// - tview(역할 없음): 화면 대신 ‘볼 권한 없음’ · API 403
// - taud(감리 — 담당 범위 안 보기만): 수집 버튼 흐리게 + 이유(숨김 아님, C1 계약 §1) · 수집 API 403
// - tda2(DA — 담당 RQMS, ERP는 담당 밖): ERP 수집 불가(CAT-10) — 흐리게 + 이유 · API 403, 담당 시스템(RQMS)은 수집 가능
// - 원천 관리 · 제외 규칙은 Admin만(tmod: [원천 관리] · [바꾸기] 없음 · API 403)
// - 수집 중지 원천 · 사용 중지 시스템 · 삭제한 시스템은 쓰기 막힘, 설정 권한 없는 계정(tmod)은 대체 시스템으로 열리고 쓰기 막힘
// - 카탈로그 원천이 남은 시스템 코드는 예약 해제 불가(CAT-9)
// 기대 근거: 목업 db-catalog.html · settings.html + docs/impl/trace/behaviors/{db-catalog,settings}.json, 권한표 packages/rules PERMS(dbcat.view · collect · source).
// 자료: 시스템 · 원천 · 판은 Admin API(DB 직접 insert 없음). 앞 시험 상태를 뒤 시험이 잇는다(serial).
import { test } from '../fixtures/account-auth';
import { apiLogin, expect, gotoIdle, ok, toastWith } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { C2_FILES, SCH } from '../behaviors/p5-206-db-catalog-c2-data';
import { NO_VIEW, asApi, audit, csvFile, ensureSystem, errOf, hdr, mkSource, openAs, pane, pickFiles, q, saveFiles, srcSel, tab, whyOf } from './dbcat-support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial', timeout: 120_000 });
resetScenarioBeforeAll();

const SYS = 'ERP';
const SYS_NAME = '통합ERP';
const RQ = 'RQMS';
const OFF = 'DCOFF22'; // 사용 중지할 시스템
const OFF_NAME = '카탈로그중지22';
const DEL = 'DCDEL22'; // 삭제할 시스템(원천 · 판 남김)
const PUR = 'DCPUR22'; // 영구 삭제할 시스템(원천 남음 → 코드 예약 해제 불가)
const base = () => test.info().project.use.baseURL!;
let SRC = '';
let SNAP = '';
let RQ_SRC = '';
let DEL_SRC = '';
const COLLECT_NO = 'Admin · 이 시스템 담당 DA · 담당 모델러만 할 수 있습니다';
const FILES = () => C2_FILES().map((f) => csvFile(f.name, f.text));
const filesFor = (schema: string) => C2_FILES().map((f) => ({ name: f.name, text: f.text.replaceAll(`${SCH},`, `${schema},`) }));
/** 원천에 미리보기를 올려 본다 — 응답 [상태, 코드] */
async function tryPreview(id: string, src: string): Promise<[number, string]> {
  return asApi(base(), id, async (c) => {
    const fd = new FormData();
    for (const f of C2_FILES()) fd.append('files', new Blob([Buffer.from(f.text, 'utf8')], { type: 'text/csv' }), f.name);
    return errOf(await c.post(`/api/v1/dbcat/sources/${src}/previews`, { headers: await hdr(c), multipart: fd }));
  });
}
const sysRev = async (c: Awaited<ReturnType<typeof apiLogin>>, code: string) => String((await ok<{ rev: number }>(await c.get(`/api/v1/systems/${code}`), '시스템')).rev);

test.beforeAll('준비 — ERP 원천 · 판, RQMS 원천, 사용 중지 시스템, 삭제한 시스템, 영구 삭제한 시스템(원천 남음)', async () => {
  test.setTimeout(240_000);
  const adm = await apiLogin(base(), 'tadm');
  try {
    await ensureSystem(adm, SYS, SYS_NAME, SCH);
    SRC = await mkSource(adm, SYS, [SCH]);
    SNAP = await saveFiles(adm, SRC, C2_FILES());
    await ensureSystem(adm, RQ, '요구사항관리', RQ);
    RQ_SRC = await mkSource(adm, RQ, [RQ]);
    // 사용 중지 시스템 — 원천 하나를 두고 중지
    await ensureSystem(adm, OFF, OFF_NAME, OFF);
    await mkSource(adm, OFF, [OFF]);
    await ok(await adm.post(`/api/v1/systems/${OFF}/stop`, { headers: { ...(await hdr(adm)), 'if-match': await sysRev(adm, OFF) }, data: {} }), '사용 중지');
    // 삭제한 시스템 — 원천 · 판을 남기고 삭제(영구 삭제 아님)
    await ensureSystem(adm, DEL, '카탈로그삭제22', DEL);
    DEL_SRC = await mkSource(adm, DEL, [DEL]);
    await saveFiles(adm, DEL_SRC, filesFor(DEL));
    await ok(await adm.post(`/api/v1/systems/${DEL}/delete`, { headers: { ...(await hdr(adm)), 'if-match': await sysRev(adm, DEL) } }), '시스템 삭제');
    // 영구 삭제한 시스템 — 원천이 보관으로 남는다(CAT-9)
    await ensureSystem(adm, PUR, '카탈로그영구22', PUR);
    await saveFiles(adm, await mkSource(adm, PUR, [PUR]), filesFor(PUR));
    const del = await ok<{ system: { rev: number } }>(await adm.post(`/api/v1/systems/${PUR}/delete`, { headers: { ...(await hdr(adm)), 'if-match': await sysRev(adm, PUR) } }), '시스템 삭제');
    const pr = await adm.post(`/api/v1/systems/${PUR}/purge`, { headers: { ...(await hdr(adm)), 'if-match': String(del.system.rev) }, data: { confirm: true } });
    expect(pr.ok(), `영구 삭제 — ${await pr.text()}`).toBe(true);
  } finally {
    await adm.dispose();
  }
});

test.describe('S-22 DB 카탈로그 권한 · 상태', () => {
  test('[S-22][BH-db-catalog-002] ① tview(역할 없음) — 화면 대신 ‘볼 권한 없음’, 원천 · 판 · 비교 API 403', async ({ page, accountAuth }) => {
    await openAs(page, accountAuth, 'tview', `/db-catalog?system=${SYS}&src=${SRC}&tab=match`);
    await expect(page.locator('#dc-gate')).toContainText(NO_VIEW);
    await expect(page.getByRole('tablist', { name: 'DB 카탈로그' })).toHaveCount(0);
    await expect(srcSel(page)).toHaveCount(0);
    await asApi(base(), 'tview', async (c) => {
      for (const path of [`/api/v1/systems/${SYS}/dbcat/sources`, `/api/v1/dbcat/sources/${SRC}/snapshots`, `/api/v1/dbcat/snapshots/${SNAP}/match?basis=conf`, `/api/v1/systems/${SYS}/dbcat/summary`]) {
        expect((await c.get(path)).status(), path).toBe(403);
      }
    });
  });

  test('[S-22][BH-db-catalog-010] ② taud(감리 — 담당 범위 안 보기만) — 판 · 비교는 보이고 수집 버튼은 흐리게 + 이유(숨김 아님), 수집 API 403', async ({ page, accountAuth }) => {
    await openAs(page, accountAuth, 'taud', `/db-catalog?system=${SYS}&src=${SRC}`);
    for (const s of ['#dc-sql', '#dc-pick']) {
      await expect(page.locator(s)).toBeVisible();
      await expect(page.locator(s)).toHaveAttribute('aria-disabled', 'true');
      expect(await whyOf(page, s)).toBe(COLLECT_NO);
    }
    await expect(pane(page)).toContainText(`수집(추출 SQL · 파일 올리기 · 판 저장)은 ${COLLECT_NO}.`);
    let chooser = false;
    page.once('filechooser', () => (chooser = true));
    await page.locator('#dc-pick').click({ force: true });
    await expect(toastWith(page, COLLECT_NO)).toBeVisible();
    expect(chooser).toBe(false);
    await expect(page.getByRole('button', { name: '원천 관리', exact: true })).toHaveCount(0);
    await tab(page, /^수집 이력/).click();
    await expect(pane(page).locator('table.dc-hist tbody tr')).toHaveCount(1);
    expect(await tryPreview('taud', SRC)).toEqual([403, 'FORBIDDEN']);
    await asApi(base(), 'taud', async (c) => expect((await errOf(await c.get(`/api/v1/dbcat/sources/${SRC}/extract-sql`)))[0]).toBe(403));
  });

  test('[S-22] ③ tda2(DA — 담당 RQMS) — ERP는 보기만(수집 흐리게 + 이유 · API 403, CAT-10), 담당 RQMS는 수집 가능', async ({ page, accountAuth }) => {
    await openAs(page, accountAuth, 'tda2', `/db-catalog?system=${SYS}&src=${SRC}`);
    await expect(page.locator('#dc-sys')).toContainText(SYS_NAME);
    for (const s of ['#dc-sql', '#dc-pick']) {
      await expect(page.locator(s)).toHaveAttribute('aria-disabled', 'true');
      expect(await whyOf(page, s)).toBe(COLLECT_NO);
    }
    const [st, code] = await tryPreview('tda2', SRC);
    expect(st).toBe(403);
    expect(code).toMatch(/^FORBIDDEN_/);
    // 담당 시스템 RQMS — 수집 버튼이 살아 있고 실제로 미리보기가 열린다
    await gotoIdle(page, `/db-catalog?system=${RQ}&src=${RQ_SRC}`);
    await expect(page.locator('#dc-pick')).not.toHaveAttribute('aria-disabled', 'true');
    await pickFiles(page, filesFor(RQ).map((f) => csvFile(f.name, f.text)));
    await expect(page.locator('#dc-prev .dc-kv b').first()).toHaveText('6');
    await page.locator('#dc-cancel').click();
  });

  test('[S-22][BH-db-catalog-004][BH-db-catalog-048] ④ 원천 관리 · 제외 규칙은 Admin만 — tmod는 [원천 관리] · [바꾸기] 없음 · API 403, tadm은 보임', async ({ page, accountAuth }) => {
    await openAs(page, accountAuth, 'tmod', `/db-catalog?system=${SYS}&src=${SRC}`);
    await expect(srcSel(page).getByRole('option').first()).toHaveAttribute('value', SRC);
    await expect(page.getByRole('button', { name: '원천 관리', exact: true })).toHaveCount(0);
    await tab(page, '모델 비교').click();
    await expect(page.locator('#dc-exline')).toContainText('(Admin이 원천 관리에서 바꿉니다)', { timeout: 20_000 });
    await expect(page.locator('#dc-exedit')).toHaveCount(0);
    await asApi(base(), 'tmod', async (c) => {
      const rev = String((await ok<{ items: { id: string; rev: number }[] }>(await c.get(`/api/v1/systems/${SYS}/dbcat/sources`), '원천')).items.find((x) => x.id === SRC)!.rev);
      const h = { ...(await hdr(c)), 'if-match': rev };
      expect((await errOf(await c.post(`/api/v1/systems/${SYS}/dbcat/sources`, { headers: await hdr(c), data: { env: '검증', schemas: [SCH] } })))[0]).toBe(403);
      expect((await errOf(await c.patch(`/api/v1/dbcat/sources/${SRC}`, { headers: h, data: { schemas: [SCH, 'X'] } })))[0]).toBe(403);
      expect((await errOf(await c.post(`/api/v1/dbcat/sources/${SRC}/stop`, { headers: h })))[0]).toBe(403);
      expect((await errOf(await c.put(`/api/v1/dbcat/sources/${SRC}/exclusions`, { headers: h, data: { tables: [], cols: [], views: false } })))[0]).toBe(403);
    });
    expect((await audit(base(), SRC)).filter((e) => e.actor.id === 'tmod')).toEqual([]);
    await openAs(page, accountAuth, 'tadm', `/db-catalog?system=${SYS}&src=${SRC}&tab=match`);
    await expect(page.getByRole('button', { name: '원천 관리', exact: true })).toBeVisible();
    await expect(page.locator('#dc-exedit')).toBeVisible({ timeout: 20_000 });
  });

  test('[S-22][BH-db-catalog-011] ⑤ tadm이 원천을 수집 중지 → tmod 수집 흐리게 + 이유 · API 막힘, 판은 그대로 → 다시 사용하면 수집 가능', async ({ page, accountAuth }) => {
    await openAs(page, accountAuth, 'tadm', `/db-catalog?system=${SYS}&src=${SRC}`);
    await page.getByRole('button', { name: '원천 관리', exact: true }).click();
    await page.locator('#sf-st').selectOption('중지');
    await page.locator('#sf-save').click();
    await expect(toastWith(page, `원천 ${SRC}을(를) 저장했습니다 — 감사 로그에 남았습니다`)).toBeVisible();
    await expect(srcSel(page).locator('option:checked')).toHaveText(`운영 · ${SCH} (수집 중지)`);
    await openAs(page, accountAuth, 'tmod', `/db-catalog?system=${SYS}&src=${SRC}`);
    const banner = pane(page).locator('.banner.warning');
    await expect(banner).toContainText('이 원천은 수집 중지 상태입니다');
    const why = (await banner.textContent())!.trim();
    for (const s of ['#dc-sql', '#dc-pick']) {
      await expect(page.locator(s)).toHaveAttribute('aria-disabled', 'true');
      expect(await whyOf(page, s)).toBe(why);
    }
    const [st, code] = await tryPreview('tmod', SRC);
    expect([st, code]).toEqual([409, 'DBCAT_WRITE_LOCKED']);
    await tab(page, /^수집 이력/).click();
    await expect(pane(page).locator('table.dc-hist tbody tr').first()).toContainText(SNAP);
    // 다시 사용
    await openAs(page, accountAuth, 'tadm', `/db-catalog?system=${SYS}&src=${SRC}`);
    await page.getByRole('button', { name: '원천 관리', exact: true }).click();
    await page.locator('#sf-st').selectOption('사용');
    await page.locator('#sf-save').click();
    await expect(srcSel(page).locator('option:checked')).toHaveText(`운영 · ${SCH}`);
    await openAs(page, accountAuth, 'tmod', `/db-catalog?system=${SYS}&src=${SRC}`);
    await expect(page.locator('#dc-pick')).not.toHaveAttribute('aria-disabled', 'true');
    await pickFiles(page, FILES());
    await expect(page.locator('#dc-save')).not.toHaveAttribute('aria-disabled', 'true');
    await page.locator('#dc-cancel').click();
    expect((await audit(base(), SRC)).filter((e) => e.act === 'DB 카탈로그 원천 변경').length).toBeGreaterThanOrEqual(2);
  });

  test('[S-22][BH-db-catalog-039] ⑥ 사용 중지 시스템 — tadm은 열리지만 경고 띠 · 쓰기 흐림, 원천 만들기 · 수집 API 막힘', async ({ page, accountAuth }) => {
    await openAs(page, accountAuth, 'tadm', `/db-catalog?system=${OFF}`);
    const W = '사용 중지한 시스템입니다 — 수집 · 원천 변경을 할 수 없습니다';
    await expect(page.locator('#dc-sysw')).toContainText(W);
    for (const s of ['#dc-sql', '#dc-pick']) {
      await expect(page.locator(s)).toHaveAttribute('aria-disabled', 'true');
      expect(await whyOf(page, s)).toBe(W);
    }
    // 원천 관리 패널 — 저장 흐림 + 같은 이유
    await page.getByRole('button', { name: '원천 관리', exact: true }).click();
    await expect(page.locator('#sf-save')).toHaveAttribute('aria-disabled', 'true');
    expect(await whyOf(page, '#sf-save')).toBe(W);
    const offSrc = (await srcSel(page).getByRole('option').first().getAttribute('value'))!;
    expect(await tryPreview('tadm', offSrc)).toEqual([409, 'DBCAT_WRITE_LOCKED']);
    await asApi(base(), 'tadm', async (c) => {
      expect(await errOf(await c.post(`/api/v1/systems/${OFF}/dbcat/sources`, { headers: await hdr(c), data: { env: '검증', schemas: [OFF] } }))).toEqual([409, 'DBCAT_WRITE_LOCKED']);
    });
  });

  test('[S-22] ⑦ 삭제한 시스템(30일 보관) — tadm 화면은 경고 띠 · 쓰기 흐림, 남은 원천에 수집 · 원천 만들기 API 409', async ({ page, accountAuth }) => {
    const W = '삭제한 시스템(30일 보관)입니다 — 수집 · 원천 변경을 할 수 없습니다';
    await openAs(page, accountAuth, 'tadm', `/db-catalog?system=${DEL}&src=${DEL_SRC}`);
    await expect(page.locator('#dc-sysw')).toContainText(W);
    for (const s of ['#dc-sql', '#dc-pick']) {
      await expect(page.locator(s)).toHaveAttribute('aria-disabled', 'true');
      expect(await whyOf(page, s)).toBe(W);
    }
    expect(await tryPreview('tadm', DEL_SRC)).toEqual([409, 'DBCAT_WRITE_LOCKED']);
    await asApi(base(), 'tadm', async (c) => {
      const r = await c.post(`/api/v1/systems/${DEL}/dbcat/sources`, { headers: await hdr(c), data: { env: '검증', schemas: [DEL] } });
      const j = (await r.json()) as { code: string; detail?: { why?: string } };
      expect([r.status(), j.code, j.detail?.why]).toEqual([409, 'DBCAT_WRITE_LOCKED', W]);
    });
  });

  test('[S-22][BH-db-catalog-040][BH-db-catalog-002] ⑧ 설정 권한 없는 tda(내부 DA)가 사용 중지 시스템을 열면 담당 시스템(통합ERP)으로 열리고 쓰기 흐림 + 이유, 조회 범위 밖 tmod(외주)는 볼 권한 없음', async ({ page, accountAuth }) => {
    // 외주 모델러 tmod — 조회 범위(ERP) 밖 시스템이라 대체 시스템으로 옮기지 않고 ‘볼 권한 없음’
    await openAs(page, accountAuth, 'tmod', `/db-catalog?system=${OFF}`);
    await expect(page.locator('#dc-gate')).toContainText(NO_VIEW);
    await expect(srcSel(page)).toHaveCount(0);
    await openAs(page, accountAuth, 'tda', `/db-catalog?system=${OFF}`);
    await expect(toastWith(page, new RegExp(`^요청한 시스템 ‘${OFF_NAME}’은\\(는\\) 사용 중지됨 — 지금은 ‘${SYS_NAME}’을\\(를\\) 엽니다`))).toBeVisible();
    const REDIR = `요청한 시스템 ‘${OFF_NAME}’은(는) 사용 중지됨 — 지금 보는 것은 ‘${SYS_NAME}’입니다. ‘${SYS_NAME}’에 수집하려면 시스템 홈에서 다시 여세요`;
    await expect(page.locator('#dc-sysw')).toHaveText(REDIR);
    await expect(page.locator('#dc-sys')).toContainText(SYS_NAME);
    expect(q(page).get('system')).toBe(OFF);
    for (const s of ['#dc-sql', '#dc-pick']) {
      await expect(page.locator(s)).toHaveAttribute('aria-disabled', 'true');
      expect(await whyOf(page, s)).toBe(REDIR);
    }
  });

  test('[S-22][BH-settings-154] ⑨ 카탈로그 원천이 남은(영구 삭제한) 시스템 코드는 예약 해제 불가(CAT-9) — 화면 · API 409', async ({ page, accountAuth }) => {
    await openAs(page, accountAuth, 'tadm', '/settings#sys');
    await expect(page.locator('#resv-list .badge', { hasText: PUR })).toHaveCount(1, { timeout: 20_000 });
    const sent: number[] = [];
    page.on('response', (r) => {
      if (r.request().method() === 'DELETE' && r.url().endsWith(`/system-codes/reserved/${PUR}`)) sent.push(r.status());
    });
    await page.getByRole('button', { name: `코드 ${PUR} 예약 풀기` }).click();
    await page.getByRole('dialog', { name: `코드 ${PUR} 예약 풀기` }).getByRole('button', { name: '예약 풀기' }).click();
    await expect(toastWith(page, /^이 코드의 DB 카탈로그 원천( \d+개)?이 남아 있습니다 — 영구 삭제한 시스템의 카탈로그는 보관하므로 이 코드는 다시 쓸 수 없습니다/)).toBeVisible({ timeout: 20_000 });
    expect(sent).toEqual([409]);
    await expect(page.locator('#resv-list .badge', { hasText: PUR })).toHaveCount(1);
    // 같은 코드로 새 시스템도 만들 수 없다
    await asApi(base(), 'tadm', async (c) => {
      const r = await c.post('/api/v1/systems', { headers: await hdr(c), data: { code: PUR, name: '다시쓰기', dbms: 'Oracle', dbmsVersion: '19c', schema: PUR } });
      expect(r.status()).toBeGreaterThanOrEqual(400);
    });
  });
});
