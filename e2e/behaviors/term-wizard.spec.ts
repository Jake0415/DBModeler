// T-P3-603 — 용어 자동분석 마법사(SC-35 · MD-56). 기대 = 목업 docs/ux/mockups/term-wizard.html + docs/impl/trace/behaviors/term-wizard.json.
// 실제 API · 실제 DB(파일 시작에 worktree DB를 시드로 되돌린다). 시험 자료는 API로만: 단어 3 · 용어 1 신청 → 승인 → 반영, 엑셀 정의서 가져오기로 영역 2개.
// ⑤ 반영은 collab 내부 RPC로 저장한다(Playwright webServer에는 collab이 없다) — model-history.spec.ts와 같은 꼴로 이 파일이 띄운다.
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Page } from '@playwright/test';
import { stopCollab, type CollabHandle } from '../scenarios/collab-server';
import { test } from '../fixtures/account-auth';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { acct, apiLogin, expect, gotoIdle, importModel, makeSystem, ok, requestDict, search, toastWith, type Item } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial' });

const ROOT = resolve(__dirname, '../..');
let worker: ChildProcess | null = null;
let collab: CollabHandle | null = null;
// DB 복원(resetScenarioBeforeAll의 afterAll)보다 먼저 끈다
test.afterAll('가져오기 워커 · collab 끄기', async () => {
  stopImportWorker(worker);
  worker = null;
  const h = collab;
  collab = null;
  await stopCollab(h);
});
resetScenarioBeforeAll();

/** API가 시작 때 받은 고정 포트 · 비밀 파일(playwright.config.ts applyCollabEnv)로 collab을 띄운다 */
async function startFixedCollab(): Promise<CollabHandle> {
  const rpc = process.env.COLLAB_RPC_URL, file = process.env.COLLAB_RPC_SECRET_FILE, port = Number(process.env.COLLAB_PORT);
  if (!rpc || !file || !port) throw new Error('환경: collab RPC 미설정 — COLLAB_PORT · COLLAB_RPC_URL · COLLAB_RPC_SECRET_FILE');
  const win = process.platform === 'win32';
  execFileSync(win ? 'npx.cmd' : 'npx', ['tsc', '-b', 'apps/collab'], { cwd: ROOT, stdio: 'ignore', shell: win });
  const secretFile = resolve(file);
  mkdirSync(resolve(secretFile, '..'), { recursive: true });
  writeFileSync(secretFile, `${randomBytes(24).toString('hex')}\n`, { mode: 0o600 });
  const proc = spawn(process.execPath, ['--env-file-if-exists=.env', 'apps/collab/dist/main.js'], {
    cwd: ROOT,
    env: { ...process.env, COLLAB_HOST: '127.0.0.1', COLLAB_RPC_PORT: new URL(rpc).port, COLLAB_RPC_SECRET_FILE: secretFile },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const h: CollabHandle = { proc, port, url: `ws://127.0.0.1:${port}`, secretFile };
  let err = '';
  proc.stderr.on('data', (b: Buffer) => (err = (err + b.toString()).slice(-2000)));
  try {
    await new Promise<void>((done, bad) => {
      const t = setTimeout(() => bad(new Error(`collab이 90초 안에 듣기 시작하지 않았습니다 — ${err.slice(-300)}`)), 90_000);
      let out = '';
      proc.stdout.on('data', (b: Buffer) => {
        out += b.toString();
        if (!/COLLAB_LISTENING \d+/.test(out)) return;
        clearTimeout(t);
        done();
      });
      proc.on('exit', (code) => {
        clearTimeout(t);
        bad(new Error(`collab이 끝났습니다(종료 코드 ${code}) — ${err.slice(-300)}`));
      });
    });
  } catch (e) {
    await stopCollab(h);
    throw e;
  }
  return h;
}

const SYS = 'ERP';
const A = { name: '육공삼가', abbr: 'YGSA' };
const B = { name: '육공삼나', abbr: 'YGSB' };
const C = { name: '육공삼다', abbr: 'YGSC' };
/** 사전 용어 — 끝 단어(나)의 도메인 관례가 된다 */
const T = { name: `${A.name}${B.name}`, abbr: `${A.abbr}_${B.abbr}` };
/** 조합 가능 — 도메인 추천 있음(끝 단어 나) · 없음(끝 단어 다) */
const COMB = { name: `${C.name}${B.name}`, abbr: `${C.abbr}_${B.abbr}` };
const NODOM = { name: `${B.name}${C.name}`, abbr: `${B.abbr}_${C.abbr}` };
const UNKNOWN = '빙긋퐁';
const ENT = '육공삼표';
const AREA1 = '육공삼영역';
const AREA2 = '육공삼둘째';
let area1 = '';
let area2 = '';

test.beforeAll(async () => {
  test.setTimeout(300_000);
  const base = test.info().project.use.baseURL!;
  const dom = (await search(base, '', '&kind=domain&src=common'))[0]?.name;
  if (!dom) throw new Error('공통 도메인이 없다');
  const word = (key: string, w: typeof A): Item => ({ key, kind: 'word', op: 'add', name: w.name, abbr: w.abbr });
  await requestDict(base, 'P3603 단어', [word('a', A), word('b', B), word('c', C)]);
  collab = await startFixedCollab();
  worker = await startImportWorker();
  await makeSystem(base, SYS, '통합ERP');
  const col = (c: string, n: string) => ({ table_name: 'YGS_TB', table_logical_name: ENT, column_name: c, column_logical_name: n, data_type: 'VARCHAR2(20)' });
  area1 = await importModel(base, SYS, AREA1, [col('YGS_OLD', T.name), col('YGS_COMB', COMB.name), col('YGS_ND', NODOM.name), col('YGS_UNK', `${A.name}${UNKNOWN}`), col('YGS_UNK2', `${C.name}${UNKNOWN}`), col('YGS_TMP', `${B.name}임시`)]);
  area2 = await importModel(base, SYS, AREA2, [{ ...col('YGS_OLD', T.name), table_name: 'YGS_TB2', table_logical_name: '육공삼둘째표' }]); // 한 시스템에 같은 테이블은 막힌다
  // 사전 용어는 가져온 뒤에 만든다 — 가져온 속성의 표준 상태는 그때 사전 기준(목업 import.html 143 · 253 stdOf: 용어 이름이 같으면 ok → ‘미준수만’ 분석에서 빠짐).
  // 가져올 때 조합 이름(comb)이던 속성이 분석 때 사전에 있으면 ‘이미 표준’ + ‘사전에 있음 · 모델 반영 필요’(목업 term-wizard.html 396 · 589 — D-180)
  await requestDict(base, 'P3603 용어', [{ key: 't', kind: 'term', op: 'add', name: T.name, abbr: T.abbr, dom, parts: [A.name, B.name] }]);
});

type Login = { login: (a: ReturnType<typeof acct>) => Promise<unknown> };
async function open(page: Page, auth: Login, id: string, q: string) {
  await page.context().clearCookies();
  await auth.login(acct(id));
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await gotoIdle(page, `/term-wizard?${q}`);
}
/** 저장한 분석을 비운다(앞 시험의 자동 저장) */
async function clearDraft(id: string) {
  const ctx = await apiLogin(test.info().project.use.baseURL!, id);
  const me = await ok<{ id: string }>(await ctx.get('/api/v1/auth/me'), '내 정보');
  for (const a of [area1, area2]) await ctx.delete(`/api/v1/areas/${a}/term-draft`, { headers: { 'x-neodb-actor': me.id } });
  await ctx.dispose();
}
/** ① 기본 조건으로 분석해 ②로 */
async function analyzed(page: Page, auth: Login, id = 'tmod', q = `area=${area1}`) {
  await clearDraft(id);
  await open(page, auth, id, q);
  await expect(page.locator('#o-ents input:checked')).toHaveCount(1);
  await page.locator('#next').click();
  await expect(page.locator('#h-p2')).toBeFocused();
}
const resRow = (p: Page, name: string) => p.locator('#r-rows tr').filter({ has: p.locator(`td.tw-nm[title="${name}"]`) });
const stepBtn = (p: Page, n: number) => p.locator(`#steps [data-go="${n}"]`);
async function to(p: Page, n: number) {
  for (let i = Number(await p.locator('#steps [aria-current="step"]').getAttribute('data-go')); i < n; i++) await p.locator('#next').click();
  await expect(p.locator(`#h-p${n}`)).toBeFocused();
}

test('[SC-35][MS-term-wizard-1][BH-term-wizard-001][BH-term-wizard-008][BH-term-wizard-011][BH-term-wizard-012] ① — 경로 · 범위 · 테이블 목록 · 모두 해제/선택', async ({ page, accountAuth }) => {
  await clearDraft('tmod');
  await open(page, accountAuth, 'tmod', `area=${area1}`);
  await expect(page.getByRole('heading', { level: 1, name: '용어 자동분석' })).toBeVisible();
  await expect(page.locator('#crumb-sys')).toHaveText('통합ERP');
  await expect(page.locator('#crumb-area')).toHaveText(new RegExp(`^${AREA1} · v\\d+$`));
  await expect(page.locator('#scope')).toHaveText('테이블 1개 · 속성 6개');
  await expect(page.locator('#o-ents')).toContainText(`${ENT} YGS_TB`);
  await expect(page.locator('#o-ents')).toContainText(/속성 6 · 미준수 \d/);
  await page.locator('#ents-none').click();
  await expect(page.locator('#foot-note')).toHaveText('테이블 0개 선택 · [분석]을 누르면 결과를 계산합니다');
  await page.locator('#ents-all').click();
  await expect(page.locator('#ents-n')).toHaveText('1/1');
  // 내용이 짧아도 [이전] · [분석] 줄은 화면 바닥(목업)
  const foot = (await page.locator('.rp-foot').boundingBox())!;
  expect(Math.abs(foot.y + foot.height - 1080)).toBeLessThan(2);
  await open(page, accountAuth, 'tmod', 'area=nope');
  await expect(page).toHaveURL((u) => [area1, area2].includes(u.searchParams.get('area') ?? ''));
});

test('[MS-term-wizard-2][BH-term-wizard-010] 업무 영역을 바꾸면 그 영역으로 다시 연다', async ({ page, accountAuth }) => {
  await open(page, accountAuth, 'tmod', `area=${area1}&from=standardize`);
  await page.locator('#o-area').selectOption({ label: await page.locator('#o-area option', { hasText: AREA2 }).innerText() });
  await expect(page).toHaveURL((u) => u.searchParams.get('area') === area2 && u.searchParams.get('from') === 'standardize');
  await expect(page.locator('#crumb-area')).toContainText(AREA2);
  await expect(page.locator('#scope')).toHaveText('테이블 1개 · 속성 1개');
});

test('[BH-term-wizard-006][BH-term-wizard-007][BH-term-wizard-009][BH-term-wizard-022][BH-term-wizard-024] 단계 · 초점 · Ctrl+Enter · 테이블 없이 분석 · 다시 분석', async ({ page, accountAuth }) => {
  await clearDraft('tmod');
  await open(page, accountAuth, 'tmod', `area=${area1}`);
  await expect(page.locator('#prev')).toBeDisabled();
  await expect(stepBtn(page, 2)).toBeDisabled();
  await page.locator('#ents-none').click();
  await page.getByRole('button', { name: '분석', exact: true }).click();
  await expect(toastWith(page, '분석할 테이블을 하나 이상 고르세요')).toBeVisible();
  await page.locator('#ents-all').click();
  await page.keyboard.press('Control+Enter');
  await expect(page.locator('#h-p2')).toBeFocused();
  await to(page, 5);
  await expect(page.locator('#next')).toHaveCount(0);
  await stepBtn(page, 1).click();
  await expect(page.locator('#h-p1')).toBeFocused();
  await page.locator('#next').click();
  await expect(toastWith(page, '조건이 바뀌어 다시 분석했습니다 — 단어 구성 선택은 새로 계산됐습니다')).toBeVisible();
});

test('[BH-term-wizard-003][BH-term-wizard-028][BH-term-wizard-029][BH-term-wizard-030] ② — 모델 맥락 · 요약 · 표 · 칩 · 포함', async ({ page, accountAuth }) => {
  const ctx = await apiLogin(test.info().project.use.baseURL!, 'tmod');
  const ver = (await ok<{ version: { ver: number } }>(await ctx.get(`/api/v1/areas/${area1}`), '영역')).version.ver;
  const list = await ok<{ items: Array<{ entityId: string; name: string }> }>(await ctx.get(`/api/v1/areas/${area1}/versions/${ver}/std-align?limit=500`), '표준 맞추기 목록');
  await ctx.dispose();
  const e = list.items.find((x) => x.name === COMB.name)!.entityId;
  await analyzed(page, accountAuth, 'tmod', `area=${area1}&e=${e}&a=${encodeURIComponent(COMB.name)}`);
  await expect(page.locator('#ctx-t')).toHaveText(`모델의 ${ENT}.${COMB.name}에서 왔습니다 — ② 분석 결과에서 이 행을 표시합니다.`);
  await expect(page.locator('#r-rows tr.thl')).toHaveCount(1);
  await expect(resRow(page, T.name)).toContainText('사전에 있음 · 모델 반영 필요');
  await expect(resRow(page, COMB.name)).toContainText('조합 가능');
  await expect(resRow(page, COMB.name)).toContainText(COMB.abbr);
  await expect(resRow(page, `${A.name}${UNKNOWN}`)).toContainText('미등록 단어 포함');
  await expect(resRow(page, `${B.name}임시`)).toContainText('비대상 규칙 *_TMP 일치');
  const foot = page.locator('#foot-note');
  const n = Number((await foot.innerText()).match(/포함 (\d+)건/)![1]);
  await resRow(page, COMB.name).getByRole('checkbox').uncheck();
  await expect(foot).toContainText(`포함 ${n - 1}건`);
  await page.locator('#r-chips [data-f="unknown"]').click();
  // 미등록 조각이 있는 속성 둘 + 테이블명(육공삼표)
  await expect(page.locator('#r-rows tr')).toHaveCount(3);
  for (const x of [`${A.name}${UNKNOWN}`, `${C.name}${UNKNOWN}`, ENT]) await expect(resRow(page, x)).toContainText('미등록 단어 포함');
  await page.locator('#r-all').uncheck();
  await expect(foot).toContainText(`포함 ${n - 4}건`);
});

test('[BH-term-wizard-031][BH-term-wizard-032][BH-term-wizard-033][BH-term-wizard-034][BH-term-wizard-035][BH-term-wizard-036] ② 키보드 → ③ 목록 · 상세', async ({ page, accountAuth }) => {
  await analyzed(page, accountAuth);
  const r = resRow(page, COMB.name);
  await r.focus();
  await page.keyboard.press('Space');
  await expect(r.getByRole('checkbox')).not.toBeChecked();
  await page.keyboard.press('Enter');
  await expect(page.locator('#d-box h3')).toHaveText(`${ENT} . ${COMB.name}`);
  await expect(page.getByRole('button', { name: '전체', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#l-items [aria-current="true"]')).toContainText('· 미포함');
  await page.locator('#d-inc').check();
  await expect(page.locator('#l-items [aria-current="true"]')).not.toContainText('· 미포함');
  await page.locator('#l-items [aria-current="true"]').focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#d-box h3')).not.toHaveText(`${ENT} . ${COMB.name}`);
});

test('[BH-term-wizard-037][BH-term-wizard-038][BH-term-wizard-039][BH-term-wizard-040][BH-term-wizard-041][BH-term-wizard-047] ③ 대안 · 조각 바꾸기', async ({ page, accountAuth }) => {
  await analyzed(page, accountAuth);
  await resRow(page, `${A.name}${UNKNOWN}`).getByRole('button', { name: /^대안/ }).click();
  const alts = page.locator('#d-box input[name="alt"]');
  if ((await alts.count()) > 1) {
    await alts.nth(1).check();
    await expect(alts.nth(1)).toBeChecked();
    await alts.nth(0).check();
  }
  const chip = page.locator('#d-box .tw-pb').last();
  await chip.click();
  await expect(page.locator('#d-edit')).toContainText(`‘${UNKNOWN}’ — 사전에 없는 조각입니다`);
  await expect(page.locator('#d-word')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#d-edit')).toHaveCount(0);
  await expect(chip).toBeFocused();
  await chip.click();
  await page.locator('#d-swap').click();
  await expect(page.locator('#d-word')).toBeFocused();
  await page.locator('#d-word').fill('뷁뷁단어');
  await page.locator('#d-swap').click();
  await expect(toastWith(page, /‘뷁뷁단어’.+사전·공통표준에 없는 단어입니다/)).toBeVisible();
  await page.locator('#d-word').fill(B.name);
  await page.keyboard.press('Enter');
  await expect(toastWith(page, `‘${UNKNOWN}’ → ‘${B.name}’로 바꿨습니다 · ${T.name} ${T.abbr}`)).toBeVisible();
  await expect(page.locator('.tw-alt.on')).toContainText('직접 고침');
});

test('[BH-term-wizard-042][BH-term-wizard-043][BH-term-wizard-044][BH-term-wizard-045][BH-term-wizard-046] ③ 새 단어로 지정 · 취소', async ({ page, accountAuth }) => {
  await analyzed(page, accountAuth);
  await resRow(page, `${A.name}${UNKNOWN}`).getByRole('button', { name: /^대안/ }).click();
  const chip = page.locator('#d-box .tw-pb').last();
  await chip.click();
  await expect(page.locator('#d-abbr')).toHaveAttribute('placeholder', '예: RCPNT');
  await page.locator('#d-abbr').fill('');
  await page.locator('#d-new').click();
  await expect(toastWith(page, '약어를 입력하세요')).toBeVisible();
  await expect(page.locator('#d-abbr')).toBeFocused();
  await page.locator('#d-abbr').fill('TOOLONGABBR');
  await page.locator('#d-new').click();
  await expect(toastWith(page, /검수 기준 v\d+/)).toBeVisible();
  await page.locator('#d-abbr').fill('bgp');
  await page.keyboard.press('Enter');
  await expect(toastWith(page, new RegExp(`‘${UNKNOWN}’을 새 단어\\(BGP\\)로 지정했습니다 — 이 조각이 있는 2개 항목에 반영`))).toBeVisible();
  await chip.click();
  await expect(page.locator('#d-new')).toHaveText('약어 바꾸기');
  await page.locator('#d-unnew').click();
  await expect(toastWith(page, `‘${UNKNOWN}’ 새 단어 지정을 취소했습니다`)).toBeVisible();
});

test('[BH-term-wizard-004][BH-term-wizard-052] 모델러가 아니면 분석만 — ④ · ⑤ 처리 단추 없음', async ({ page, accountAuth }) => {
  await analyzed(page, accountAuth, 'tview');
  await expect(page.locator('#ro-band')).toContainText('분석만 가능 — 용어 등록·모델 반영은 모델러 역할만 할 수 있습니다');
  await to(page, 4);
  await expect(page.locator('#g-req')).toHaveCount(0);
  await to(page, 5);
  await expect(page.locator('#m-go')).toHaveCount(0);
});

test('[BH-term-wizard-070][BH-term-wizard-071][BH-term-wizard-072][BH-term-wizard-075] 자동 저장 · 이어서 · 새로 분석', async ({ page, accountAuth }) => {
  await analyzed(page, accountAuth);
  const put = page.waitForResponse((r) => r.url().includes('/term-draft') && r.request().method() === 'PUT' && r.ok());
  await to(page, 3);
  await put;
  await page.waitForTimeout(1_500);
  await gotoIdle(page, `/term-wizard?area=${area1}`);
  await expect(page.locator('#resume-t')).toContainText(/분석을 이어서 할까요\? .+에 저장한 분석이 있습니다 — 단어 구성 단계 · 포함 \d+건/);
  await page.locator('#resume-go').click();
  await expect(toastWith(page, /에 저장한 분석을 이어서 엽니다 — 단어 구성 단계/)).toBeVisible();
  await expect(page.locator('#p3')).toBeVisible();
  await page.waitForTimeout(1_500);
  await gotoIdle(page, `/term-wizard?area=${area1}`);
  await page.locator('#resume-new').click();
  await expect(toastWith(page, '저장한 분석을 지웠습니다 — 대상을 고르고 [분석]을 누르세요')).toBeVisible();
  await gotoIdle(page, `/term-wizard?area=${area1}`);
  await expect(page.locator('#h-p1')).toBeVisible();
  await expect(page.locator('#resume')).toHaveCount(0);
});

test('[BH-standardize-005][BH-standardize-055][BH-term-wizard-002][BH-term-wizard-076][BH-term-wizard-078] 표준 맞추기에서 넘기기 → 넘긴 행만 포함 → 돌아가기', async ({ page, accountAuth }) => {
  await clearDraft('tmod');
  await page.context().clearCookies();
  await accountAuth.login(acct('tmod'));
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await gotoIdle(page, `/standardize?area=${area1}&f=comb`);
  await expect(page.locator('#to-wiz')).toHaveAttribute('href', `/term-wizard?area=${area1}&from=standardize`);
  const vis = await page.locator('#rows tr[data-id]').count();
  expect(vis).toBeGreaterThan(0);
  await page.locator('#to-wiz2').click();
  await expect(page).toHaveURL((u) => u.pathname === '/term-wizard' && u.searchParams.get('auto') === '1' && !!u.searchParams.get('rows'));
  await expect(page.locator('#p2')).toBeVisible();
  await expect(page.locator('#ctx-t')).toHaveText(`표준 맞추기에서 넘겨받은 사전에 없는 단어 · 용어 ${vis}건(엔터티 1개) — ② 분석 결과에서 이 행들만 포함해 둡니다.`);
  await expect(page.locator('#foot-note')).toContainText(`포함 ${vis}건`);
  await page.getByRole('link', { name: '표준 맞추기로 돌아가기' }).click();
  await expect(page).toHaveURL((u) => u.pathname === '/standardize' && u.searchParams.get('area') === area1);
});

test('[BH-term-wizard-048][BH-term-wizard-049][BH-term-wizard-051][BH-term-wizard-053][BH-term-wizard-054][BH-term-wizard-061] ④ 목록 · 바구니 · 후보 큐', async ({ page, accountAuth }) => {
  await analyzed(page, accountAuth);
  await to(page, 4);
  const box = (n: string) => page.getByRole('checkbox', { name: `${n} 선택`, exact: true });
  const item = (n: string) => page.locator('#g-rows tr').filter({ has: box(n) });
  await expect(item(COMB.name)).toContainText('등록 전');
  await page.locator('#g-all').uncheck();
  await expect(page.locator('#g-n')).toHaveText('처리할 항목을 고르세요');
  await box(UNKNOWN).check();
  await expect(page.locator('#g-why')).toHaveText('미등록 단어는 바구니·신청 대신 후보 큐로 보냅니다');
  await expect(page.locator('#g-req')).toBeDisabled();
  await page.locator('#g-cand').click();
  await expect(toastWith(page, '후보 큐에 1건(발생 위치 2곳)을 등록했습니다 — DA가 검토합니다')).toBeVisible();
  await expect(item(UNKNOWN)).toContainText('후보 대기');
  await box(NODOM.name).check();
  await page.locator('#g-basket').click();
  await expect(toastWith(page, '바구니에 1건 담았습니다')).toBeVisible();
  await expect(item(NODOM.name)).toContainText('바구니에 있음');
  await page.locator('#p4').getByRole('link', { name: '표준 사전' }).click();
  await expect(page).toHaveURL((u) => u.pathname === '/dictionary');
  await page.getByRole('link', { name: '용어 자동분석으로 돌아가기' }).click();
  await expect(page).toHaveURL((u) => u.pathname === '/term-wizard');
  await expect(toastWith(page, /저장한 분석을 이어서 엽니다 — 용어 등록 단계/)).toBeVisible();
});

test('[BH-term-wizard-055][BH-term-wizard-056][BH-term-wizard-058][BH-term-wizard-060] ④ 바로 신청 — 검사에 막힘 · 통과', async ({ page, accountAuth }) => {
  await analyzed(page, accountAuth);
  await to(page, 4);
  const only = async (n: string) => {
    const all = page.locator('#g-all');
    // 앞 시험이 후보 큐에 보낸 조각이 있어, 후보 목록이 도착하면 기본 체크가 한 번 바뀐다
    await expect(async () => {
      await all.check({ timeout: 1_000 });
      await all.uncheck({ timeout: 1_000 });
    }).toPass({ timeout: 10_000 });
    await page.getByRole('checkbox', { name: `${n} 선택` }).check();
  };
  await only(NODOM.name);
  await page.locator('#g-req').click();
  await expect(page.locator('#rq-go')).toBeDisabled();
  await expect(page.locator('#rq-need')).toHaveText('사유를 입력해야 합니다');
  await page.locator('#rq-why').fill('시험');
  await page.locator('#rq-go').click();
  await expect(toastWith(page, new RegExp(`검사에서 1건이 막힙니다 — ${NODOM.name}: `))).toBeVisible();
  await only(COMB.name);
  await page.locator('#g-req').click();
  await expect(page.getByRole('dialog')).toContainText('바로 신청 (1건)');
  await page.locator('#rq-why').fill('새 테이블에 쓰는 용어');
  await page.locator('#rq-go').click();
  await expect(toastWith(page, /결재 문서를 만들었습니다 — REQ-.+ \(1건\)/)).toBeVisible();
  const row = page.locator('#g-rows tr').filter({ has: page.getByRole('checkbox', { name: `${COMB.name} 선택`, exact: true }) });
  await expect(row).toContainText(/신청 중 · REQ-/);
  await expect(row.getByRole('checkbox')).toBeDisabled();
});

test('[SC-35][BH-term-wizard-062][BH-term-wizard-063][BH-term-wizard-065][BH-term-wizard-066][BH-term-wizard-068][BH-term-wizard-086] ⑤ 모델 반영 — 목록 · 반영 · 모델 값 · 반영 직전 기록 · [실행 취소]', async ({ page, accountAuth }) => {
  await analyzed(page, accountAuth);
  await to(page, 5);
  const m = (n: string) => page.locator('#m-rows tr').filter({ hasText: n });
  await expect(m(T.name)).toContainText(T.abbr);
  await expect(page.getByRole('checkbox', { name: `${ENT}.${T.name} 반영` })).toBeChecked();
  await expect(m(`${B.name}임시`)).toContainText('자동분석 비대상 규칙 *_TMP');
  await expect(page.locator('#m-note')).toHaveText('물리명이 바뀌는 행은 다음 DDL 출력에서 변경분(ALTER)으로 나갑니다');
  await page.locator('#m-all').check();
  await page.locator('#m-all').uncheck();
  await expect(page.locator('#m-go')).toBeDisabled();
  await page.getByRole('checkbox', { name: `${ENT}.${T.name} 반영` }).check();
  // 앞 시험이 신청한 용어를 쓰는 행도 함께 — ‘신청 중’으로 반영되고 되돌려도 신청 문서는 남는다
  await page.getByRole('checkbox', { name: `${ENT}.${COMB.name} 반영` }).check();
  const docId = /REQ-[0-9-]+/.exec((await m(COMB.name).textContent()) ?? '')?.[0];
  expect(docId, '신청 중 행의 문서 번호').toBeTruthy();
  const ctx = await apiLogin(test.info().project.use.baseURL!, 'tmod');
  const ver = (await ok<{ version: { ver: number } }>(await ctx.get(`/api/v1/areas/${area1}`), '영역')).version.ver;
  const bulk = async () => (await ok<{ items: Array<{ id: string; kind: string }> }>(await ctx.get(`/api/v1/areas/${area1}/versions/${ver}/checkpoints`), '작업본 기록')).items.filter((x) => x.kind === 'before_bulk').map((x) => x.id);
  const docStep = async () => (await ok<{ step: string }>(await ctx.get(`/api/v1/approvals/${docId!}`), '신청 문서')).step;
  const itemOf = async (n: string) => (await ok<{ items: Array<{ name: string; phys: string; st: string }> }>(await ctx.get(`/api/v1/areas/${area1}/versions/${ver}/std-align?limit=500`), '목록')).items.find((x) => x.name === n);
  const bulkBefore = await bulk();
  const stepBefore = await docStep();
  const combBefore = await itemOf(COMB.name);
  await page.locator('#m-go').click();
  await expect(page.locator('#m-done')).toContainText('1반영(표준 1 · 이름만 0)');
  await expect(page.locator('#m-done')).toContainText('1신청 중');
  const done = toastWith(page, '용어 자동분석 — 반영 2건 · 재검토로 남김 0건 · 반영 직전 시점을 작업본 기록에 남겼습니다');
  await expect(done).toBeVisible();
  await expect(page.locator('#m-view')).toBeFocused();
  // 토스트가 사라지기 전에 붙잡아 둔다
  await done.hover();
  await expect(page.locator('#m-go')).toBeDisabled();
  expect((await bulk()).filter((x) => !bulkBefore.includes(x)), '반영 직전 기록 하나').toHaveLength(1);
  await expect.poll(() => itemOf(T.name), { timeout: 8_000 }).toMatchObject({ phys: T.abbr, st: 'ok' });
  await done.getByRole('button', { name: '실행 취소' }).click();
  await expect(toastWith(page, /용어 자동분석 실행 취소 — \d+개 항목을/)).toBeVisible();
  await expect.poll(() => itemOf(T.name), { timeout: 30_000 }).toMatchObject({ phys: 'YGS_OLD' });
  expect(await itemOf(COMB.name)).toMatchObject({ phys: combBefore!.phys });
  expect(await docStep(), '되돌려도 신청 문서는 그대로').toBe(stepBefore);
  await ctx.dispose();
  await page.locator('#m-view').click();
  await expect(page).toHaveURL((u) => u.pathname === '/model' && u.searchParams.get('area') === area1);
});
