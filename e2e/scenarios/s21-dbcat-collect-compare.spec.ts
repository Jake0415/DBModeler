// S-21 DB 카탈로그 수집 → 비교 → 진단(T-P5-212, 역할 시나리오) — 01-task-list §2 71줄.
// 흐름: tadm 원천(환경 · 스키마 · 비교 제외 규칙) 등록 → tmod 추출 SQL 내려받기 → CSV 3개 올리기 → 미리보기(막음 · 경고) → 판 저장(감사)
//   → 두 번째 판 · 이전 판 비교 → 모델 비교(확정본 · 작업본, 일치율 · 영역 미배정) → ALTER 초안 · 결과 CSV → tda 표준 준수 진단
//   → 시스템 홈 · ddl ‘DBMS 비교’ 패널 · 산출물 카드 숫자가 DB 카탈로그 화면과 같음 · tview는 볼 수 없음.
// 거부: 깨진 CSV(칸 수 다름) · 같은 키 다른 내용은 막힘, 미리보기 뒤 Admin이 원천 스키마를 바꾸면 저장 막힘(409 DBCAT_PREVIEW_CHANGED).
// 기대 근거: 목업 db-catalog.html · system.html · ddl.html · outputs.html + docs/impl/trace/behaviors/{db-catalog,system,ddl,outputs}.json 문장.
// 자료: 실제 API · DB · collab. 모델은 p5-206 자료 도우미(영역 A v1 확정 → v2 작업, 영역 B 확정본 없음), 원천 · 판은 화면으로(DB 직접 insert 없음).
// 숫자(57.1% · 80.0% · 55.6% · 14.3%)는 p5-206과 같은 자료의 계산 값 — 판 2가 C2_FILES 그대로이고, 추가한 제외 패턴(*_OLD)은 이 판의 어떤 테이블에도 걸리지 않는다.
// 앞 시험 결과를 뒤 시험이 잇는다(serial).
import { randomUUID } from 'node:crypto';
import type { Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { startFixedCollab } from '../fixtures/area-admin-data';
import { apiLogin, expect, gotoIdle, ok, pageAs, toastWith } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { C2_FILES, SCH, buildModel, type C2Model } from '../behaviors/p5-206-db-catalog-c2-data';
import { stopCollab, type CollabHandle } from './collab-server';
import { collabEnvProblem } from './support';
import { BOM, NO_VIEW, asApi, audit, csvFile, errOf, hdr, download, ensureSystem, openAs, pane, pickCompare, pickFiles, q, rowsOf, saveSnapshot, srcSel, tab, whyOf } from './dbcat-support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial', timeout: 180_000 });

let collab: CollabHandle | null = null;
test.afterAll('collab 끄기', async () => {
  const h = collab;
  collab = null;
  await stopCollab(h);
});
resetScenarioBeforeAll();

const SYS = 'ERP';
const SYS_NAME = '통합ERP';
const SRC = `SRC-${SYS}-OP`;
const RUN = randomUUID().slice(0, 6).toUpperCase();
const base = () => test.info().project.use.baseURL!;
let M: C2Model;
let SNAP1 = '';
let SNAP2 = '';
/** DB 카탈로그 화면에서 읽은 숫자 — 다른 화면과 맞춰 본다 */
const SEEN = { match: '', conform: '', areaA: '' };

/** 판 1 = C2 자료에서 PRJ_M을 빼고 코멘트 없는 테이블 NO_CM_T(경고)를 더한 것, 판 2 = C2 자료 그대로 */
const FILES1 = () =>
  C2_FILES().map((f) => {
    const lines = f.text.split('\n').filter((l) => !l.includes(',PRJ_M,'));
    if (f.name === 'tables.csv') lines.splice(lines.length - 1, 0, `${SCH},NO_CM_T,TABLE,,1`);
    if (f.name === 'columns.csv') lines.splice(lines.length - 1, 0, `${SCH},NO_CM_T,1,NO_CM_ID,VARCHAR2,10,B,,,N,번호`);
    return csvFile(f.name, lines.join('\n'));
  });
const FILES2 = () => C2_FILES().map((f) => csvFile(f.name, f.text));
/** 테이블 파일만 바꾼 세 파일 */
const withTables = (extra: string) => FILES2().map((f) => (f.name === 'tables.csv' ? csvFile(f.name, `${f.buffer.toString('utf8')}${extra}`) : f));

test.beforeAll('준비 — collab · ERP · 영역 A(v1 확정 · v2 작업) · 영역 B(확정본 없음), 원천 · 판은 없음', async () => {
  test.setTimeout(300_000);
  const problem = collabEnvProblem();
  expect(problem, problem ?? '').toBeNull();
  collab = await startFixedCollab();
  const adm = await apiLogin(base(), 'tadm');
  const mod = await apiLogin(base(), 'tmod');
  try {
    await ensureSystem(adm, SYS, SYS_NAME, SCH);
    const L = await ok<{ items: unknown[] }>(await adm.get(`/api/v1/systems/${SYS}/dbcat/sources`), '원천 목록');
    expect(L.items, '시작할 때 ERP 원천은 없다(Admin이 이 시나리오에서 등록)').toEqual([]);
    const sid = (await mod.storageState()).cookies.find((c) => c.name === 'neodb_sid')!.value;
    M = await buildModel(base(), collab.url, adm, mod, sid, SYS, RUN);
  } finally {
    await adm.dispose();
    await mod.dispose();
  }
});

test.describe('S-21 DB 카탈로그 수집 → 비교 → 진단', () => {
  test('[S-21][BH-db-catalog-007][BH-db-catalog-029][BH-db-catalog-055] ① tadm — 원천(운영 · 스키마 ERP) 등록 · 비교 제외 규칙 저장, 감사 두 건', async ({ page, accountAuth }) => {
    await openAs(page, accountAuth, 'tadm', `/db-catalog?system=${SYS}`);
    await expect(pane(page)).toContainText('수집 원천이 없습니다');
    await expect(pane(page).getByRole('button', { name: '원천 만들기' })).toBeVisible();
    await page.getByRole('button', { name: '원천 관리', exact: true }).click();
    if (await page.locator('#sf-new').isVisible()) await page.locator('#sf-new').click();
    await page.getByLabel('환경', { exact: true }).selectOption({ label: '운영' });
    await page.locator('#sf-sch').fill(SCH);
    await page.locator('#sf-save').click();
    await expect(toastWith(page, `원천 ${SRC}을(를) 만들었습니다 — 이제 추출 SQL을 내려받을 수 있습니다`)).toBeVisible();
    await expect.poll(() => q(page).get('src')).toBe(SRC);
    await expect(srcSel(page).locator('option:checked')).toHaveText(`운영 · ${SCH}`);
    // 비교 제외 규칙 — 기본 테이블 패턴에 *_OLD를 더해 저장(이 판의 숫자는 바뀌지 않는다)
    await page.getByRole('button', { name: '원천 관리', exact: true }).click();
    await expect(page.locator('#sf-ext')).toHaveValue('*_BAK, *_TMP, TMP_*, *_YYYYMMDD');
    await page.locator('#sf-ext').fill('*_BAK, *_TMP, TMP_*, *_YYYYMMDD, *_OLD');
    await page.locator('#sf-save').click();
    await expect(toastWith(page, '비교 제외 규칙을 바꿨습니다 — 감사 로그에 남았습니다')).toBeVisible();
    const ev = await audit(base(), SRC);
    expect(ev.map((e) => e.act)).toEqual(expect.arrayContaining(['DB 카탈로그 원천 등록', 'DB 카탈로그 비교 제외 규칙 변경']));
    expect(ev.filter((e) => e.act === 'DB 카탈로그 원천 등록').every((e) => e.actor.id === 'tadm')).toBe(true);
  });

  test('[S-21][BH-db-catalog-009][BH-db-catalog-020] ② tmod(담당 모델러) — 첫 판 저장 전 수집 이력은 빈 안내 · [수집으로], 추출 SQL 내려받기(Oracle · 원천 스키마)', async ({ page, accountAuth }) => {
    await openAs(page, accountAuth, 'tmod', `/db-catalog?system=${SYS}&src=${SRC}`);
    // 판이 하나도 없을 때의 수집 이력 — 빈 안내 + [수집으로]
    await tab(page, /^수집 이력/).click();
    await expect.poll(() => q(page).get('tab')).toBe('hist');
    await expect(pane(page).locator('table.dc-hist')).toHaveCount(0);
    await expect(pane(page).locator('.empty .et')).toHaveText('아직 수집한 판이 없습니다');
    await expect(pane(page).locator('.empty')).toContainText('[수집] 탭에서 추출 SQL을 내려받아 시작하세요.');
    await pane(page).getByRole('button', { name: '수집으로', exact: true }).click();
    await expect.poll(() => q(page).get('tab')).toBe('collect');
    await expect(page.locator('#dc-sql')).not.toHaveAttribute('aria-disabled', 'true');
    const d = await download(page, '#dc-sql');
    expect(d.name).toBe(`neodb-catalog-${SRC}-oracle.sql`);
    const sql = d.buf.toString('utf8');
    expect(sql).toContain('ALL_TAB_COLUMNS');
    expect(sql).toContain(`'${SCH}'`);
    await expect(toastWith(page, '추출 SQL(Oracle)을 내려받았습니다 — DBA에게 전달해 실행하세요')).toBeVisible();
  });

  test('[S-21][BH-db-catalog-015][BH-db-catalog-016][BH-db-catalog-017] ③ tmod — CSV 3개 미리보기: 깨진 CSV · 같은 키 다른 내용은 막힘, 경고만이면 판 1 저장(감사)', async ({ page, accountAuth }) => {
    await openAs(page, accountAuth, 'tmod', `/db-catalog?system=${SYS}&src=${SRC}`);
    const danger = page.locator('#dc-prev .banner.danger');
    // 거부 ① 깨진 CSV — 칸 수가 첫 줄과 다른 행
    await pickFiles(page, withTables(`${SCH},BAD_T,TABLE,깨짐,1,넘친칸\n`));
    await expect(danger.locator('b')).toHaveText(/^저장할 수 없습니다 — 막는 문제 \d+건$/);
    await expect(danger).toContainText('tables.csv: 칸 수가 첫 줄(5칸)과 다른 행 1개');
    await expect(page.locator('#dc-save')).toHaveAttribute('aria-disabled', 'true');
    expect(await whyOf(page, '#dc-save')).toBe('막는 문제를 먼저 해결하세요');
    // 거부 ② 같은 키(스키마.테이블) 다른 내용
    await pickFiles(page, withTables(`${SCH},DUP_T,TABLE,첫째,1\n${SCH},DUP_T,TABLE,둘째,2\n`));
    await expect(danger).toContainText(/tables\.csv: 같은 .+에 내용이 다른 행 1쌍 — \d+행 ↔ \d+행 · 어느 쪽이 맞는지 정할 수 없어 저장하지 않습니다/);
    await expect(page.locator('#dc-save')).toHaveAttribute('aria-disabled', 'true');
    // 막힌 미리보기는 서버도 저장하지 않는다(DBCAT_BLOCKED) — 판이 아직 없다
    await asApi(base(), 'tmod', async (c) => {
      const fd = new FormData();
      for (const f of withTables(`${SCH},DUP_T,TABLE,첫째,1\n${SCH},DUP_T,TABLE,둘째,2\n`)) fd.append('files', new Blob([f.buffer], { type: f.mimeType }), f.name);
      let pv = await ok<{ id: string; fingerprint: string; status: string }>(await c.post(`/api/v1/dbcat/sources/${SRC}/previews`, { headers: await hdr(c), multipart: fd }), '미리보기');
      for (let i = 0; pv.status === 'reading' && i < 50; i++) {
        await new Promise((r) => setTimeout(r, 200));
        pv = await ok(await c.get(`/api/v1/dbcat/previews/${pv.id}`), '미리보기 상태');
      }
      const r = await c.post(`/api/v1/dbcat/sources/${SRC}/snapshots`, { headers: await hdr(c), data: { previewId: pv.id, fingerprint: pv.fingerprint } });
      expect((await errOf(r))[1]).toBe('DBCAT_BLOCKED');
      expect((await ok<{ items: unknown[] }>(await c.get(`/api/v1/dbcat/sources/${SRC}/snapshots`), '판 목록')).items).toEqual([]);
    });
    // 경고만(코멘트 없는 테이블) — 저장할 수 있음
    await pickFiles(page, FILES1());
    await expect(danger).toHaveCount(0);
    await expect(page.locator('#dc-prev .banner.warning b')).toHaveText(/^경고 \d+종 — 저장할 수 있습니다$/);
    await expect(page.locator('#dc-prev .banner.warning')).toContainText('코멘트 없는 테이블');
    await saveSnapshot(page);
    await expect(toastWith(page, /^판 CAT-ERP-OP-\d+을\(를\) 저장했습니다 — .* · 감사 로그에 남았습니다$/)).toBeVisible();
    await expect.poll(() => q(page).get('tab')).toBe('hist');
    const first = pane(page).locator('table.dc-hist tbody tr').first();
    SNAP1 = ((await first.locator('td').first().textContent()) ?? '').trim();
    expect(SNAP1).toMatch(/^CAT-ERP-OP-\d+$/);
    await expect(first.locator('td').nth(2)).toHaveText('시험 모델러(외주)');
    await expect(first.locator('td').nth(3)).toHaveText('파일');
    const ev = await audit(base(), SNAP1);
    expect(ev.filter((e) => e.act === 'DB 카탈로그 판 저장').map((e) => e.actor.id)).toEqual(['tmod']);
  });

  test('[S-21][BH-db-catalog-020][BH-db-catalog-022] ④ tmod — 판 2(C2 자료) 저장 → 이전 판 비교(테이블 +PRJ_M · −NO_CM_T)', async ({ page, accountAuth }) => {
    await openAs(page, accountAuth, 'tmod', `/db-catalog?system=${SYS}&src=${SRC}`);
    await pickFiles(page, FILES2());
    await expect(page.locator('#dc-prev')).toContainText(`이전 판(${SNAP1})`);
    await saveSnapshot(page);
    await expect.poll(() => q(page).get('tab')).toBe('hist');
    await expect(pane(page).locator('table.dc-hist tbody tr')).toHaveCount(2);
    const hist = await rowsOf(page, 'table.dc-hist');
    SNAP2 = hist[0]![0]!;
    expect(SNAP2).not.toBe(SNAP1);
    expect(hist.map((r) => r[0])).toEqual([SNAP2, SNAP1]);
    // 두 판을 화면에서 골라 비교 — 행마다 구분(판 2에 생긴 PRJ_M = 추가, 판 2에 없는 NO_CM_T = 삭제), 나머지 테이블 · 컬럼은 같다
    expect(await pickCompare(page, SNAP1, SNAP2)).toEqual([
      ['테이블 추가', `${SCH}.PRJ_M`, '', ''],
      ['테이블 삭제', `${SCH}.NO_CM_T`, '', ''],
    ]);
    await expect(page.locator('#dc-cmp > .caption b')).toHaveText('테이블 +1 · 테이블 −1');
    expect((await audit(base(), SNAP2)).filter((e) => e.act === 'DB 카탈로그 판 저장').map((e) => e.actor.id)).toEqual(['tmod']);
  });

  test('[S-21][BH-db-catalog-037] ⑤ 거부 — tmod가 미리보기를 연 사이 tadm이 원천 스키마를 바꾸면 판을 저장하지 않음', async ({ page, accountAuth, browser }) => {
    await openAs(page, accountAuth, 'tmod', `/db-catalog?system=${SYS}&src=${SRC}`);
    await pickFiles(page, FILES2());
    await expect(page.locator('#dc-prev .banner.danger')).toHaveCount(0);
    await expect(page.locator('#dc-save')).not.toHaveAttribute('aria-disabled', 'true');
    const adm = await pageAs(browser, base(), 'tadm');
    try {
      await gotoIdle(adm, `/db-catalog?system=${SYS}&src=${SRC}`);
      await adm.getByRole('button', { name: '원천 관리', exact: true }).click();
      await adm.locator('#sf-sch').fill(`${SCH}, ${SCH}2`);
      await adm.locator('#sf-save').click();
      await expect(toastWith(adm, `원천 ${SRC}을(를) 저장했습니다 — 감사 로그에 남았습니다`)).toBeVisible();
      // tmod — 저장 누름 → 서버 409 → 미리보기가 풀리고 이유
      const [res] = await Promise.all([page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith(`/dbcat/sources/${SRC}/snapshots`)), saveSnapshot(page)]);
      expect(res.status()).toBe(409);
      expect(((await res.json()) as { code: string }).code).toBe('DBCAT_PREVIEW_CHANGED');
      await expect(toastWith(page, '미리보기를 만든 뒤 원천이나 대상 스키마가 바뀌었습니다 — 파일을 다시 올려 미리보기를 새로 만드세요')).toBeVisible();
      await expect(page.locator('#dc-prev')).toHaveCount(0);
      await tab(page, /^수집 이력/).click();
      await expect.poll(async () => (await rowsOf(page, 'table.dc-hist')).map((r) => r[0])).toEqual([SNAP2, SNAP1]);
      // 원천을 되돌린다(Admin 화면)
      await adm.getByRole('button', { name: '원천 관리', exact: true }).click();
      // 다시 연 패널은 방금 저장한 스키마를 보여야 한다(앞 알림이 남아 있어 알림만으로는 두 번째 저장을 확인할 수 없다)
      await expect(adm.locator('#sf-sch')).toHaveValue(`${SCH}, ${SCH}2`);
      await adm.locator('#sf-sch').fill(SCH);
      const [back] = await Promise.all([
        adm.waitForResponse((r) => r.request().method() !== 'GET' && new URL(r.url()).pathname === `/api/v1/dbcat/sources/${SRC}`),
        adm.locator('#sf-save').click(),
      ]);
      expect(back.status(), await back.text()).toBe(200);
      await expect(toastWith(adm, `원천 ${SRC}을(를) 저장했습니다 — 감사 로그에 남았습니다`)).toBeVisible();
    } finally {
      await adm.context().close();
    }
    const ch = (await audit(base(), SRC)).filter((e) => e.act === 'DB 카탈로그 원천 변경');
    expect(ch.length, JSON.stringify(ch.map((e) => [e.at, e.why]))).toBeGreaterThanOrEqual(2);
  });

  test('[S-21][BH-db-catalog-043][BH-db-catalog-045][BH-db-catalog-047][BH-db-catalog-048] ⑥ tmod — 모델 비교: 확정본(일치율 · 영역 미배정) → 작업본', async ({ page, accountAuth }) => {
    await openAs(page, accountAuth, 'tmod', `/db-catalog?system=${SYS}&src=${SRC}&tab=match`);
    await expect(page.locator('#dc-msum')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('#dc-snap')).toHaveValue(SNAP2);
    await expect(page.locator('#dc-basis')).toHaveValue('conf');
    await expect(page.locator('#dc-mrate')).toHaveText('57.1%');
    const kpi = (await page.locator('#dc-msum .dc-kpi').textContent()) ?? '';
    for (const t of ['4/ 7 컬럼 일치', '1다름', '0모델에만', '2DB에만']) expect(kpi).toContain(t);
    // 업무 영역 표 — 마지막 줄 영역 미배정(DB에만 있는 테이블)
    expect(await rowsOf(page, '#dc-areas')).toEqual([
      [`${M.aName} v1`, '2', '5', '4', '80.0%'],
      ['영역 미배정 DB에만 있는 테이블', '2', '2', '0', '0.0%'],
    ]);
    // Admin이 바꾼 제외 규칙이 비교 기준 줄에 보인다(기본값과 다름)
    await expect(page.locator('#dc-exline')).toContainText('*_OLD');
    await expect(page.locator('#dc-exline .badge.b-warning')).toHaveText('기본값과 다름');
    await expect(page.locator('#dc-exline')).toContainText('(Admin이 원천 관리에서 바꿉니다)');
    SEEN.match = (await page.locator('#dc-mrate').textContent())!.trim();
    SEEN.areaA = (await rowsOf(page, '#dc-areas'))[0]![4]!;
    // 작업본
    await page.locator('#dc-basis').selectOption('work');
    await expect.poll(() => q(page).get('basis')).toBe('work');
    await expect(page.locator('#dc-mrate')).toHaveText('55.6%');
    await expect(page.locator('#dc-mused')).toContainText(`${M.aName} v2 작업본 · ${M.bName} v1 작업본`);
    expect((await rowsOf(page, '#dc-areas')).map((r) => r[0])).toEqual([`${M.aName} v2`, `${M.bName} v1`, '영역 미배정 DB에만 있는 테이블']);
  });

  test('[S-21][BH-db-catalog-049][BH-db-catalog-050] ⑦ tmod — ALTER 초안(SQL) · 결과 CSV 내려받기', async ({ page, accountAuth }) => {
    await openAs(page, accountAuth, 'tmod', `/db-catalog?system=${SYS}&src=${SRC}&tab=match`);
    await expect(page.locator('#dc-msum')).toBeVisible({ timeout: 20_000 });
    const c = await download(page, '#dc-mcsv');
    expect(c.name).toBe(`neodb-model-db-match-${SNAP2}-conf.csv`);
    expect(c.buf.subarray(0, 3).equals(BOM)).toBe(true);
    const lines = c.buf.subarray(3).toString('utf8').split(/\r?\n/);
    expect(lines[0]).toBe('업무 영역,스키마,테이블,컬럼,구분,모델,DB,다른 항목,제외 이유');
    expect(lines.some((l) => l.includes('EMP_M,EMP_NM,다름') && l.includes('길이'))).toBe(true);
    expect(lines.some((l) => l.includes('CD_M,CD,DB에만'))).toBe(true);
    await expect(toastWith(page, '모델-DB 일치 검증 결과(CSV)를 내려받았습니다 — 엑셀에서 열 수 있습니다')).toBeVisible();
    const a = await download(page, '#dc-alter');
    expect(a.name).toBe(`neodb-alter-${SNAP2}.sql`);
    const S = a.buf.toString('utf8').split(/\r?\n/);
    expect(S[0]).toBe('-- NeoDB DB 카탈로그 ALTER 초안 — 모델 기준으로 DB를 맞추는 글 (실행 전 DBA 검토 필수)');
    expect(S[1]).toContain(`-- 원천 ${SRC} · 판 ${SNAP2} · 기준 모델 ${M.aName} v1 확정본`);
    expect(S).toContain(`ALTER TABLE ${SCH}.EMP_M MODIFY (EMP_NM VARCHAR2(100));`);
    // DB에만 있는 테이블(CD_M · PRJ_M)의 DROP은 주석으로만 — 줄이 실제로 있어야 한다
    expect(S).toContain(`-- DROP TABLE ${SCH}.CD_M;`);
    expect(S).toContain(`-- DROP TABLE ${SCH}.PRJ_M;`);
    const drops = S.filter((x) => /DROP/.test(x));
    expect(drops.length).toBeGreaterThanOrEqual(2);
    for (const l of drops) expect(l.trimStart().startsWith('--'), l).toBe(true);
    await expect(toastWith(page, 'ALTER 초안을 내려받았습니다 — DBA가 검토한 뒤 실행하세요(지우는 문장은 주석)')).toBeVisible();
  });

  test('[S-21][BH-db-catalog-051][BH-db-catalog-053] ⑧ tda(담당 DA) — 표준 준수 진단 · 결과 CSV', async ({ page, accountAuth }) => {
    await openAs(page, accountAuth, 'tda', `/db-catalog?system=${SYS}&src=${SRC}&tab=conform`);
    await expect(page.locator('#dc-csum')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('#dc-snap')).toHaveValue(SNAP2);
    await expect(page.locator('#dc-crate')).toHaveText('14.3%');
    await expect(page.locator('#dc-csum .dc-kpi')).toContainText('전체 사전 기준(공통 + 기관) 표준 1 / 판정 7');
    const R = await rowsOf(page, '#dc-crows');
    expect(R).toContainEqual(['EMP_M', 'EMP_NO', 'VARCHAR2(20 BYTE)', '표준', '직원번호 공통 · VARCHAR2(20)', '코멘트 ‘사원번호’']);
    expect(R).toContainEqual(['PRJ_M', 'PRJ_ID', 'NUMBER(15)', '단어 미등록', '', '없는 단어 PRJ · 코멘트 ‘프로젝트ID’']);
    SEEN.conform = (await page.locator('#dc-crate').textContent())!.trim();
    const d = await download(page, '#dc-ccsv');
    expect(d.name).toBe(`neodb-db-conform-${SNAP2}.csv`);
    expect(d.buf.subarray(0, 3).equals(BOM)).toBe(true);
    expect(d.buf.subarray(3).toString('utf8')).toContain('EMP_NO');
  });

  test('[S-21][BH-system-075][BH-ddl-029][BH-outputs-033] ⑨ 숫자 같음 — 시스템 홈 · ddl DBMS 비교 패널 · 산출물 카드 = DB 카탈로그 화면, tview는 볼 수 없음', async ({ page, accountAuth }) => {
    expect([SEEN.match, SEEN.conform, SEEN.areaA]).toEqual(['57.1%', '14.3%', '80.0%']);
    await openAs(page, accountAuth, 'tmod', `/system?system=${SYS}`);
    await expect(page.locator('#k-cat')).toContainText(`일치율 ${SEEN.match} · DB 준수(전체 사전) ${SEEN.conform} · 운영 판 `);
    const qs = `system=${SYS}&src=${SRC}&snap=${SNAP2}`;
    await expect(page.locator('#k-cat').getByRole('link', { name: '비교' })).toHaveAttribute('href', `/db-catalog?${qs}&tab=match`);
    // ddl — 영역 A의 DBMS 비교(확정본) 일치율 = DB 카탈로그 업무 영역 표의 영역 A 줄
    await gotoIdle(page, `/ddl?area=${M.a}`);
    await page.getByRole('button', { name: 'DBMS 비교', exact: true }).click();
    await expect(page.locator('#pn-cmp #cmp-src option')).toHaveText([new RegExp(`^운영 · 판 ${SNAP2} \\(`)]);
    await expect(page.locator('#pn-cmp #cmp-line > span').first()).toHaveText(`${SEEN.areaA}이 영역 일치율`);
    // 산출물 카드
    await gotoIdle(page, `/outputs?area=${M.a}`);
    await expect(page.locator('#catm-c')).toContainText(`판 ${SNAP2}(`);
    await expect(page.locator('#catm-c')).toContainText(`일치율 ${SEEN.match}(확정본)`);
    await expect(page.locator('#catc-c')).toContainText(`전체 사전(공통 + 기관) 기준 ${SEEN.conform}`);
    expect(await page.locator('#catm-a').getAttribute('href')).toBe(`/db-catalog?${qs}&tab=match`);
    // tview(역할 없음) — 카탈로그 · 시스템 홈 칸 · 산출물 묶음 모두 없음
    await openAs(page, accountAuth, 'tview', `/db-catalog?system=${SYS}`);
    await expect(page.locator('#dc-gate')).toContainText(NO_VIEW);
    await gotoIdle(page, `/system?system=${SYS}`);
    await expect(page.locator('#sys-name')).toHaveText(SYS_NAME);
    await expect(page.locator('#k-cat')).toHaveCount(0);
  });
});
