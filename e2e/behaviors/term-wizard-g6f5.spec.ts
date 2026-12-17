// T-P3-G6F5 — 용어 자동분석 마법사(SC-35) 실제 화면 E2E 채우기: 단위 테스트만 · 테스트 없음이던 행.
// 기대 = 목업 docs/ux/mockups/term-wizard.html + docs/impl/trace/behaviors/term-wizard.json. 실제 API · 실제 DB(파일 시작에 시드로 되돌린다).
// 시험 자료는 API · 화면으로만: 단어 · 용어 신청 → 승인, 엑셀 정의서 가져오기로 영역 3개(일반 · 이미 표준 · 확정 결재).
// ⑤ 반영 · 표준 맞추기 적용은 collab 내부 RPC로 저장한다 — term-wizard.spec.ts와 같은 꼴로 이 파일이 collab을 띄운다.
import { randomUUID } from 'node:crypto';
import type { ChildProcess } from 'node:child_process';
import type { Browser, Page } from '@playwright/test';
import { stopCollab, type CollabHandle } from '../scenarios/collab-server';
import { startFixedCollab, testPassword } from '../scenarios/support';
import { test } from '../fixtures/account-auth';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { acct, apiLogin, expect, gotoIdle, importModel, makeSystem, ok, requestDict, search, toastWith, type Item } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial' });

let worker: ChildProcess | null = null;
let collab: CollabHandle | null = null;
test.afterAll('가져오기 워커 · collab 끄기', async () => {
  stopImportWorker(worker);
  worker = null;
  const h = collab;
  collab = null;
  await stopCollab(h);
});
resetScenarioBeforeAll();

const SYS = 'ERP';
const A = { name: '육공오가', abbr: 'YGOA' };
const B = { name: '육공오나', abbr: 'YGOB' };
const C = { name: '육공오다', abbr: 'YGOC' };
/** 사전 용어 — 끝 단어(나)의 도메인 관례 */
const T = { name: `${A.name}${B.name}`, abbr: `${A.abbr}_${B.abbr}` };
const COMB = { name: `${C.name}${B.name}`, abbr: `${C.abbr}_${B.abbr}` };
/** 바로 신청이 통과하는 세 단어 조합(끝 단어 나 → 도메인 관례) */
const COMB3 = { name: `${A.name}${C.name}${B.name}`, abbr: `${A.abbr}_${C.abbr}_${B.abbr}` };
const UNKNOWN = '빙긋퐁';
/** 테이블 논리명 = 같은 이름 속성(YGO_ENTN) — 단어 둘의 조합이라 두 행 모두 체크할 수 있고 ⑤에 따로 나온다(BH-term-wizard-082) */
const ENT = `${B.name}${C.name}`;
const AREA1 = '육공오영역';
const AREA_S = '육공오표준';
const AREA_R = '육공오잠금';
let area1 = '';
let areaS = '';
let areaR = '';
let base = '';
let dom = '';
/** 1음절 단어(공통표준 · 기관 사전에서 찾은 한 글자 단어) */
let one = '';

const key = () => ({ 'idempotency-key': randomUUID() });
const col = (t: string, tl: string, c: string, n: string) => ({ table_name: t, table_logical_name: tl, column_name: c, column_logical_name: n, data_type: 'VARCHAR2(20)' });

test.beforeAll(async () => {
  test.setTimeout(400_000);
  base = test.info().project.use.baseURL!;
  dom = (await search(base, '', '&kind=domain&src=common'))[0]?.name ?? '';
  if (!dom) throw new Error('공통 도메인이 없다');
  // 1음절 단어 — 사전에 있는 한 글자 단어(‘명’ · ‘자’는 1음절 의심에서 빠지므로 제외)
  // ‘일’은 분류어 보정(일 → 일자) 대안이 앞서 점수 계산이 달라지므로 쓰지 않는다
  for (const w of ['수', '값', '량', '율', '액', '번']) {
    if ((await search(base, w, '&kind=word')).some((f) => f.name === w)) {
      one = w;
      break;
    }
  }
  const word = (k: string, w: typeof A): Item => ({ key: k, kind: 'word', op: 'add', name: w.name, abbr: w.abbr });
  await requestDict(base, 'G6F5 단어', [word('a', A), word('b', B), word('c', C)]);
  collab = await startFixedCollab();
  worker = await startImportWorker();
  await makeSystem(base, SYS, '통합ERP');
  const c1 = (c: string, n: string) => col('YGO_TB', ENT, c, n);
  area1 = await importModel(base, SYS, AREA1, [
    c1('YGO_OLD', T.name),
    c1('YGO_COMB', COMB.name),
    c1('YGO_ACB', COMB3.name),
    c1('YGO_UNK', `${A.name}${UNKNOWN}`),
    c1('YGO_TMP', `${B.name}임시`),
    ...(one ? [c1('YGO_ONE', `${A.name}${one}`)] : []),
    c1('YGO_ENTN', ENT),
  ]);
  areaS = await importModel(base, SYS, AREA_S, [col('YGO_TS', '육공오둘표', 'YGO_OLD2', T.name)]);
  // 확정 신청이 모델 검증에 막히지 않게 — 테이블 · 컬럼 설명, PK, 길이
  const full = (c: string, n: string, pk = false) => ({ ...col('YGO_CUST_M', '고객', c, n), data_type: 'VARCHAR2', length: '20', table_description: '고객 정보를 관리한다', description: `고객의 ${n} 값`, ...(pk ? { pk_yn: 'Y', required: 'Y' } : {}) });
  areaR = await importModel(base, SYS, AREA_R, [full(T.abbr, T.name, true), full('YGO_COMB3', COMB.name)]);
  // 사전 용어는 가져온 뒤에 만든다 — 가져온 속성의 표준 상태는 그때 사전 기준(목업 import.html 143 · 253 stdOf: 용어 이름이 같으면 ok → ‘미준수만’ 분석에서 빠짐).
  // 가져올 때 조합 이름(comb)이던 속성이 분석 때 사전에 있으면 ‘이미 표준’ + ‘사전에 있음 · 모델 반영 필요’(목업 term-wizard.html 396 · 589 — D-180)
  await requestDict(base, 'G6F5 용어', [{ key: 't', kind: 'term', op: 'add', name: T.name, abbr: T.abbr, dom, parts: [A.name, B.name] }]);
});

type Login = { login: (a: ReturnType<typeof acct>) => Promise<unknown> };
async function open(page: Page, auth: Login, id: string, q: string) {
  await page.context().clearCookies();
  await auth.login(acct(id));
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await gotoIdle(page, `/term-wizard?${q}`);
}
async function clearDraft(id: string, areas = [area1, areaS, areaR]) {
  const ctx = await apiLogin(base, id);
  const me = await ok<{ id: string }>(await ctx.get('/api/v1/auth/me'), '내 정보');
  for (const a of areas) await ctx.delete(`/api/v1/areas/${a}/term-draft`, { headers: { 'x-neodb-actor': me.id } });
  await ctx.dispose();
}
/** ① 조건으로 분석해 ②로(fn = 분석 전 옵션 손보기) */
async function analyzed(page: Page, auth: Login, o: { id?: string; area?: string; q?: string; before?: (p: Page) => Promise<void> } = {}) {
  const id = o.id ?? 'tmod';
  await clearDraft(id);
  await open(page, auth, id, `area=${o.area ?? area1}${o.q ?? ''}`);
  await expect(page.locator('#o-ents input:checked')).toHaveCount(1);
  if (o.before) await o.before(page);
  await page.locator('#next').click();
  await expect(page.locator('#h-p2')).toBeFocused();
}
const resRows = (p: Page, name: string) => p.locator('#r-rows tr').filter({ has: p.locator(`td.tw-nm[title="${name}"]`) });
const resRow = (p: Page, name: string) => resRows(p, name).first();
async function to(p: Page, n: number) {
  for (let i = Number(await p.locator('#steps [aria-current="step"]').getAttribute('data-go')); i < n; i++) await p.locator('#next').click();
  await expect(p.locator(`#h-p${n}`)).toBeFocused();
}
/** 저장(PUT term-draft)이 끝날 때까지 */
const saved = (p: Page) => p.waitForResponse((r) => r.url().includes('/term-draft') && r.request().method() === 'PUT' && r.ok(), { timeout: 15_000 });

/** 표준 맞추기(다른 탭 · 같은 모델러) — ‘사전에 있음’ 행 적용 = 다른 사람이 대상 속성을 저장한 것과 같은 모델 변경 */
async function applyStd(browser: Browser, areaId: string): Promise<void> {
  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1920, height: 1080 } });
  const p = await ctx.newPage();
  const r = await p.request.post('/api/v1/auth/login', { data: { id: 'tmod', password: testPassword() } });
  expect(r.status()).toBe(200);
  await gotoIdle(p, `/standardize?area=${areaId}`);
  await p.locator('#chips').getByRole('button', { name: /^사전에 있음 [1-9]/ }).click({ timeout: 60_000 });
  await expect(p.locator('#rows tr').first()).toBeVisible();
  await p.locator('#sd-apply').click();
  await p.getByRole('dialog', { name: '표준 맞추기 적용' }).getByRole('button', { name: '적용', exact: true }).click();
  await expect(p.locator('.toast').filter({ hasText: /표준 맞추기 — 적용 [1-9]/ }).last()).toBeVisible({ timeout: 30_000 });
  await ctx.close();
}

type Ver = { ver: number; rev: number; state: string };
async function versions(areaId: string): Promise<Ver[]> {
  const c = await apiLogin(base, 'tmod');
  const v = (await ok<{ items: Ver[] }>(await c.get(`/api/v1/areas/${areaId}/versions`), '버전')).items;
  await c.dispose();
  return v;
}
/** 작업 버전을 확정 신청(결재 중으로 잠김) — 문서 번호 */
async function submit(areaId: string): Promise<string> {
  const mod = await apiLogin(base, 'tmod');
  const v = (await versions(areaId)).find((x) => x.state === 'edit')!;
  // 모델 검증은 판정 투영을 읽는다 — 최신이 될 때까지
  type Head = { head: { state: string; stale: boolean }; items: Array<{ name: string; st: string }> };
  await expect
    .poll(async () => {
      const l = (await (await mod.get(`/api/v1/areas/${areaId}/versions/${v.ver}/std-align?limit=200`)).json()) as Head;
      return l.head.state === 'fresh' && !l.head.stale ? 'ok' : JSON.stringify([l.head, l.items.map((x) => `${x.name}:${x.st}`)]);
    }, { timeout: 90_000, message: '판정 최신 · 막는 판정 없음' })
    .toBe('ok');
  const post = (seq: number) => mod.post(`/api/v1/areas/${areaId}/versions/${v.ver}/submit`, { headers: key(), data: { expectedRev: v.rev, expectedSeq: seq, title: `G6F5 v${v.ver} 확정`, why: 'G6F5 확정' } });
  let r = await post(0);
  if (r.status() === 409) {
    const b = (await r.json()) as { code?: string; detail?: { frozenSeq?: number } };
    if (b.code === 'CONFLICT_STALE_REVISION' && typeof b.detail?.frozenSeq === 'number') r = await post(b.detail.frozenSeq);
  }
  expect(r.status(), `확정 신청 — ${await r.text()}`).toBe(201);
  const doc = ((await r.json()) as { docId: string }).docId;
  await mod.dispose();
  return doc;
}
async function approveAll(id: string): Promise<void> {
  for (const who of ['tda', 'town']) {
    const c = await apiLogin(base, who);
    const g = await ok<{ rev: number }>(await c.get(`/api/v1/approvals/${id}`), '결재 문서');
    const r = await c.post(`/api/v1/approvals/${id}/approve`, { headers: { 'If-Match': String(g.rev) }, data: { why: 'G6F5 승인' } });
    expect(r.status(), `${who} 승인 — ${await r.text()}`).toBe(200);
    const step = ((await r.json()) as { step: string }).step;
    await c.dispose();
    if (step === 'done') return;
  }
  throw new Error(`문서 ${id} 승인이 끝나지 않음`);
}

test('[BH-term-wizard-013] ① ‘테이블명(엔터티 용어)도 분석’ — 기본 체크면 테이블명 행(도메인 ‘엔터티 용어’), 해제하면 결과에서 빠진다', async ({ page, accountAuth }) => {
  await analyzed(page, accountAuth, { q: '&range=all' });
  const ent = page.locator('#r-rows tr').filter({ hasText: '· 테이블명' });
  await expect(ent).toHaveCount(1);
  await expect(ent).toContainText(ENT);
  await expect(ent).toContainText('엔터티 용어');
  await page.locator('#prev').click();
  await expect(page.locator('#o-entrow')).toBeChecked();
  await page.locator('#o-entrow').uncheck();
  await page.locator('#next').click();
  await expect(page.locator('#h-p2')).toBeFocused();
  await expect(page.locator('#r-rows tr').filter({ hasText: '· 테이블명' })).toHaveCount(0);
  // 같은 이름의 속성(YGO_ENTN)은 남는다 — 테이블명 행만 빠짐
  await expect(resRows(page, ENT)).toHaveCount(1);
});

test('[BH-term-wizard-016] ① ‘항목당 최대 결과 수’(3 · 5 · 10, 기본 5) — ③ 대안을 그 수만큼 · 안내 ‘대안 N개 중 M개 표시(최대 결과 수 K)’', async ({ page, accountAuth }) => {
  await clearDraft('tmod');
  await open(page, accountAuth, 'tmod', `area=${area1}`);
  await expect(page.locator('#o-max')).toHaveValue('5');
  for (const k of [3, 10]) {
    await page.locator('#steps [data-go="1"]').click().catch(() => {});
    await expect(page.locator('#h-p1')).toBeVisible();
    await page.locator('#o-max').selectOption(String(k));
    await page.locator('#next').click();
    await expect(page.locator('#h-p2')).toBeFocused();
    await resRow(page, `${A.name}${UNKNOWN}`).getByRole('button', { name: /^대안/ }).click();
    const cap = page.locator('#d-box').getByText(/대안 \d+개 중 \d+개 표시\(최대 결과 수 \d+\)/);
    await expect(cap).toContainText(`(최대 결과 수 ${k})`);
    const [, total, shown] = /대안 (\d+)개 중 (\d+)개 표시/.exec(await cap.innerText())!.map(Number);
    expect(shown).toBe(Math.min(k, total!));
    // 선택한 대안이 범위 안이면 그 수만큼(범위 밖이면 하나 더)
    const n = await page.locator('#d-box input[name="alt"]').count();
    expect(n === shown || n === shown! + 1).toBe(true);
    if (total! > 3 && k === 3) expect(n).toBeLessThan(total!);
  }
});

test('[BH-term-wizard-025][BH-term-wizard-026] ② 판정 · 점수 · 근거 — 이미 표준 · 조합 가능 · 미등록 · 비대상 · 1음절 의심, 점수순 · 근거 문구', async ({ page, accountAuth }) => {
  expect(one, '사전에 1음절 단어가 있어야 한다(1음절 의심 판정 · 감점)').not.toBe('');
  // 점수 계산의 우선순위 — 기본 ‘긴 단어 우선’(조각 수 감점 3 · 출처 가점 없음)
  await analyzed(page, accountAuth, { before: async (p) => expect(p.locator('#o-prio')).toHaveValue('long') });
  // 025 판정
  await expect(resRow(page, T.name)).toContainText('이미 표준');
  await expect(resRow(page, T.name)).toContainText('사전에 있음 · 모델 반영 필요');
  await expect(resRow(page, COMB.name)).toContainText('조합 가능');
  await expect(resRow(page, `${A.name}${UNKNOWN}`)).toContainText('미등록 단어 포함');
  await expect(resRow(page, `${B.name}임시`)).toContainText('비대상');
  await expect(resRow(page, `${A.name}${one}`)).toContainText('1음절 의심');
  // 026 근거 — 사전 용어 · 모두 일치 · 끝 단어 도메인 관례 · 미등록 · 1음절
  await expect(resRow(page, T.name)).toContainText(/사전 용어/);
  await expect(resRow(page, COMB.name)).toContainText('단어 2개 모두 일치');
  await expect(resRow(page, COMB.name)).toContainText(new RegExp(`끝 단어 ${B.name}→\\S+\\((이 영역 표준 속성 \\d+개|사전 용어) 관례\\)`));
  await expect(resRow(page, `${A.name}${UNKNOWN}`)).toContainText(`미등록 ‘${UNKNOWN}’`);
  await expect(resRow(page, `${A.name}${one}`)).toContainText(`1음절 ‘${one}’ 의심`);
  // 026 점수 — 100 − 미등록 조각 30(+글자당 4) − 1음절 15 − 조각 수 감점(긴 단어 우선 3 × (조각 − 1))
  const score = (n: string) => resRow(page, n).locator('td.num');
  await expect(score(COMB.name)).toHaveText('97'); // 단어 2개: 100 − 3
  await expect(score(`${A.name}${one}`)).toHaveText('82'); // 1음절 하나: 100 − 15 − 3
  await expect(score(`${A.name}${UNKNOWN}`)).toHaveText(String(100 - (30 + 4 * (UNKNOWN.length - 1)) - 3)); // 미등록 3글자: 100 − 38 − 3 = 59
  // ③ 대안 — 점수순(높은 것부터) · 같은 분해는 하나만, 이름 전체를 미등록 한 조각으로 본 대안도 정확한 점수
  await resRow(page, `${A.name}${UNKNOWN}`).getByRole('button', { name: /^대안/ }).click();
  const labels = await page.locator('#d-box input[name="alt"]').evaluateAll((xs) => xs.map((x) => x.getAttribute('aria-label') ?? ''));
  expect(labels[0]).toBe(`대안 1: ${A.name} + 미등록 ${UNKNOWN} · 점수 59`);
  const scores = labels.map((l) => Number(/점수 (\d+)/.exec(l)![1]));
  expect([...scores].sort((a, b) => b - a)).toEqual(scores);
  const splits = labels.map((l) => l.replace(/ · 점수 \d+$/, '').replace(/^대안 \d+: /, ''));
  expect(new Set(splits).size).toBe(splits.length);
  // 025 — 대안 라디오를 실제로 바꾸면 판정 · 점수가 바뀐다: 조합 가능 행(단어 2개)에서 ‘이름 전체 미등록’ 대안 → 미등록 단어 포함, 되돌리면 조합 가능
  const whole = 100 - (30 + 4 * (COMB.name.length - 1));
  await page.locator('#steps [data-go="2"]').click();
  await resRow(page, COMB.name).getByRole('button', { name: /^대안/ }).click();
  await expect(page.locator('#d-box input[name="alt"]').first()).toHaveAttribute('aria-label', `대안 1: ${C.name} + ${B.name} · 점수 97`);
  await page.locator('#d-box').getByRole('radio', { name: `미등록 ${COMB.name} · 점수 ${whole}` }).check();
  await page.locator('#steps [data-go="2"]').click();
  await expect(resRow(page, COMB.name)).toContainText('미등록 단어 포함');
  await expect(resRow(page, COMB.name)).toContainText(`미등록 ‘${COMB.name}’`);
  await expect(score(COMB.name)).toHaveText(String(whole));
  await resRow(page, COMB.name).getByRole('button', { name: /^대안/ }).click();
  await page.locator('#d-box').getByRole('radio', { name: `${C.name} + ${B.name} · 점수 97` }).check();
  await page.locator('#steps [data-go="2"]').click();
  await expect(resRow(page, COMB.name)).toContainText('조합 가능');
  await expect(score(COMB.name)).toHaveText('97');
});

test('[BH-term-wizard-082] ② · ⑤ 행 키 = 종류 + id — 테이블명 행과 같은 이름 속성은 따로 체크 · 저장 · 되살리기', async ({ page, accountAuth }) => {
  await analyzed(page, accountAuth, { q: '&range=all' });
  const both = page.getByRole('checkbox', { name: `${ENT}.${ENT} 포함`, exact: true });
  await expect(both).toHaveCount(2);
  const entRow = page.locator('#r-rows tr').filter({ hasText: '· 테이블명' });
  const attrRow = resRows(page, ENT).filter({ hasNotText: '· 테이블명' });
  const entBox = entRow.getByRole('checkbox'), attrBox = attrRow.getByRole('checkbox');
  // 두 행 모두 조합 가능(단어 2개) — 체크할 수 있다
  await expect(entRow).toContainText('조합 가능');
  await expect(attrRow).toContainText('조합 가능');
  await expect(entBox).toBeEnabled();
  await expect(attrBox).toBeEnabled();
  // 테이블명 행만 끈다 — 속성 행은 그대로
  const attrBefore = await attrBox.isChecked();
  expect(attrBefore, '속성 행은 처음에 포함').toBe(true);
  let put = saved(page);
  await entBox.setChecked(false);
  await put;
  await expect(entBox).not.toBeChecked();
  await expect(attrBox).toBeChecked();
  // 속성 행만 끄고 테이블명 행을 다시 켠다 — 서로 바뀌지 않는다
  put = saved(page);
  await attrBox.setChecked(false);
  await put;
  await expect(entBox).not.toBeChecked();
  put = saved(page);
  await entBox.setChecked(true);
  await put;
  await expect(entBox).toBeChecked();
  await expect(attrBox).not.toBeChecked();
  // 저장 → 다시 열기(이어서) — 두 행이 각자 값으로 되살아난다(테이블명 켬 · 속성 끔)
  await page.waitForTimeout(1_200);
  await gotoIdle(page, `/term-wizard?area=${area1}`);
  await page.locator('#resume-go').click();
  await expect(page.locator('#p2')).toBeVisible();
  await expect(page.locator('#r-rows tr').filter({ hasText: '· 테이블명' }).getByRole('checkbox')).toBeChecked();
  await expect(resRows(page, ENT).filter({ hasNotText: '· 테이블명' }).getByRole('checkbox')).not.toBeChecked();
  // 속성 행도 다시 켠다 → ⑤에서 테이블명 행과 속성 행이 따로 반영 대상(각자 체크 상자)
  put = saved(page);
  await resRows(page, ENT).filter({ hasNotText: '· 테이블명' }).getByRole('checkbox').setChecked(true);
  await put;
  await to(page, 5);
  const m = page.locator('#m-rows tr').filter({ has: page.getByRole('checkbox', { name: new RegExp(`^${ENT}\\.${ENT} 반영`) }) });
  await expect(m).toHaveCount(2);
  const mEnt = m.filter({ hasText: '· 테이블명' }), mAttr = m.filter({ hasNotText: '· 테이블명' });
  await expect(mEnt).toHaveCount(1);
  await expect(mAttr).toHaveCount(1);
  // 반영 선택도 행마다 — 하나를 바꿔도 다른 하나는 그대로
  const eOn = mEnt.getByRole('checkbox'), aOn = mAttr.getByRole('checkbox');
  const aBefore = await aOn.isChecked();
  await eOn.setChecked(!(await eOn.isChecked()));
  await expect(aOn).toBeChecked({ checked: aBefore });
  const eNow = await eOn.isChecked();
  await aOn.setChecked(!aBefore);
  await expect(eOn).toBeChecked({ checked: eNow });
  // G6F5-R1-09 — 속성 행 하나만 실제로 [모델에 반영] → 모델에서 그 속성만 바뀌고, 같은 이름의 테이블명 행 · 다른 대상은 그대로
  type Item = { kind: string; itemId: string; entityName: string; name: string; phys: string; t: string | null; len: number | null; scale: number | null; domainId: string | null };
  const model = async (): Promise<Map<string, string>> => {
    const c = await apiLogin(base, 'tmod');
    const ver = (await ok<{ version: { ver: number } }>(await c.get(`/api/v1/areas/${area1}`), '영역')).version.ver;
    const l = await ok<{ items: Item[] }>(await c.get(`/api/v1/areas/${area1}/versions/${ver}/std-align?limit=500`), '목록');
    await c.dispose();
    return new Map(l.items.map((x) => [`${x.kind}:${x.itemId}`, JSON.stringify([x.entityName, x.name, x.phys, x.t, x.len, x.scale, x.domainId])]));
  };
  // 모두 끈다(모두 반영 상자는 일부만 켜져 있으면 이미 꺼진 표시라 행마다 끈다) → 속성 행만 켠다
  const onBoxes = page.locator('#m-rows input[type="checkbox"]:checked:not([disabled])');
  while ((await onBoxes.count()) > 0) await onBoxes.first().setChecked(false);
  await aOn.setChecked(true);
  await expect(eOn).not.toBeChecked();
  await expect(page.locator('#m-rows input[type="checkbox"]:checked')).toHaveCount(1);
  const attrKey = await mAttr.getAttribute('data-key');
  const entKey = await mEnt.getAttribute('data-key');
  expect(attrKey, '속성 행 키 = 종류 + 엔터티id + 속성id').toMatch(/^attr:[0-9a-f-]{36}:[0-9a-f-]{36}$/);
  expect(entKey, '테이블명 행 키 = 종류 + 엔터티id').toMatch(/^entity:[0-9a-f-]{36}:[0-9a-f-]{36}$/);
  expect(entKey!.split(':')[2], '테이블명 행의 대상 id = 엔터티 id').toBe(entKey!.split(':')[1]);
  expect(attrKey!.split(':')[1], '같은 엔터티').toBe(entKey!.split(':')[1]);
  const before = await model();
  const attrBefore0 = [...before.entries()].filter(([k, v]) => !k.startsWith('entity') && JSON.parse(v)[0] === ENT && JSON.parse(v)[1] === ENT);
  expect(attrBefore0, '같은 이름 속성 하나').toHaveLength(1);
  const [aK, aV] = attrBefore0[0]!;
  // 고른 속성 행이 보이는 변경값(용어명 · 물리명 칸의 굵은 ‘바뀜’ 값) — 반영 뒤 모델 값과 맞춘다(G6F5-R2-04)
  const nextOf = (td: number) =>
    mAttr.locator('td').nth(td).locator('b').evaluateAll((bs) => bs.map((b) => [...b.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent ?? '').join('').trim()).find(Boolean) ?? null);
  const nextName = await nextOf(2), nextPhys = await nextOf(3);
  expect(nextName ?? nextPhys, '속성 행에 바뀔 값(용어명 또는 물리명)이 보인다').toBeTruthy();
  await page.locator('#m-go').click();
  await expect(page.locator('#m-done')).toContainText('모델에 반영했습니다', { timeout: 30_000 });
  await expect(page.locator('#m-done')).toContainText(/(^|\D)1반영\(표준 \d · 이름만 \d\)/);
  await expect(page.locator('#m-done')).not.toContainText('반영(요청');
  // 모델에서 고른 속성만 바뀌었다 — 테이블명(엔터티) 행과 그 밖의 대상은 그대로
  await expect.poll(async () => (await model()).get(aK), { timeout: 60_000, message: '고른 속성이 바뀜' }).not.toBe(aV);
  const after = await model();
  // 같은 id의 속성이 남아 있고(지워져 undefined로 통과하지 않게) 고른 변경값으로 바뀌었다(G6F5-R2-04)
  const aNow = after.get(aK);
  expect(aNow, '같은 id의 속성이 모델에 남아 있다').toBeDefined();
  const [, nameNow, physNow] = JSON.parse(aNow!) as [string, string, string];
  const [, nameWas, physWas] = JSON.parse(aV) as [string, string, string];
  expect(nameNow, '용어명 = 고른 변경값(없으면 그대로)').toBe(nextName ?? nameWas);
  expect(physNow, '물리명 = 고른 변경값(없으면 그대로)').toBe(nextPhys ?? physWas);
  for (const [k, v] of before) if (k !== aK) expect(after.get(k), `${k} 그대로`).toBe(v);
});

test('[BH-term-wizard-077] 머리 아래 진행 띠 — 가져오기로 만든 영역은 ‘처음 표준화’ 띠, ③이면 ‘아래에서 용어를 만들어 신청합니다’, [닫기] → 다시 안 보임 · 초점은 단계 줄', async ({ page, accountAuth }) => {
  await clearDraft('tmod');
  await open(page, accountAuth, 'tmod', `area=${area1}`);
  const band = page.locator('#flow-slot .flowband');
  await expect(band).toBeVisible({ timeout: 30_000 });
  await expect(band).toContainText('처음 표준화');
  const cur = band.locator('li[aria-current="step"]');
  await expect(cur).toHaveCount(1);
  if (/남은 용어/.test(await cur.innerText())) await expect(cur).toContainText('아래에서 용어를 만들어 신청합니다');
  await band.getByRole('button', { name: '닫기' }).click();
  await expect(page.locator('#flow-slot')).toHaveCount(0);
  await expect(page.locator('#steps [aria-current]')).toBeFocused();
  await gotoIdle(page, `/term-wizard?area=${area1}`);
  await expect(page.locator('#h-p1')).toBeVisible();
  await expect(page.locator('#flow-slot')).toHaveCount(0);
});

test('[BH-term-wizard-059] ④ 바로 신청 — 그사이 같은 항목을 진행 중인 신청이 있으면 창이 닫히고 ‘이미 진행 중인 신청과 겹칩니다’', async ({ page, accountAuth }) => {
  await analyzed(page, accountAuth);
  await to(page, 4);
  const all = page.locator('#g-all');
  await expect(async () => {
    await all.check({ timeout: 1_000 });
    await all.uncheck({ timeout: 1_000 });
  }).toPass({ timeout: 10_000 });
  await page.getByRole('checkbox', { name: `${COMB.name} 선택`, exact: true }).check();
  await page.locator('#g-req').click();
  await page.locator('#rq-why').fill('겹침 시험');
  // 미리 검사가 끝난 뒤 · 신청을 만들기 직전에 다른 사람이 같은 용어를 올린다(진행 중으로 둠) — 서버가 신청을 겹침(409 CONFLICT_DUPLICATE)으로 막는다
  let raced = false;
  await page.route((u) => u.pathname === '/api/v1/approvals', async (route) => {
    if (route.request().method() === 'POST' && !raced) {
      raced = true;
      await requestDict(base, 'G6F5 겹침', [{ key: 'x', kind: 'term', op: 'add', name: COMB.name, abbr: COMB.abbr, dom, parts: [C.name, B.name] }], 'none', 'tmodin');
    }
    await route.continue();
  });
  const created = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/approvals' && r.request().method() === 'POST');
  await page.locator('#rq-go').click();
  expect((await created).status(), '겹침 — 서버가 막음').toBe(409);
  // 059 — 겹침 안내만(검사 막힘 문구가 아님), 창이 닫힌다
  await expect(toastWith(page, `이미 진행 중인 신청과 겹칩니다 — ${COMB.name}. 그 항목은 선택에서 빼고 다시 신청하세요`)).toBeVisible();
  await expect(toastWith(page, '검사에서')).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('[BH-term-wizard-080] ④ 바로 신청 뒤 — 띠를 다시 그리고 아래 한 줄 ‘용어 신청 <문서>(N건)을 만들었습니다 — ⑤에서 모델에 반영하면 ‘남은 용어’가 끝납니다’', async ({ page, accountAuth }) => {
  await analyzed(page, accountAuth);
  await expect(page.locator('#flow-slot .flowband')).toBeVisible({ timeout: 30_000 });
  await to(page, 4);
  const all = page.locator('#g-all');
  await expect(async () => {
    await all.check({ timeout: 1_000 });
    await all.uncheck({ timeout: 1_000 });
  }).toPass({ timeout: 10_000 });
  await page.getByRole('checkbox', { name: `${COMB3.name} 선택`, exact: true }).check();
  await page.locator('#g-req').click();
  await page.locator('#rq-why').fill('세 단어 용어');
  await page.locator('#rq-go').click();
  await expect(toastWith(page, /결재 문서를 만들었습니다 — REQ-.+ \(1건\)/)).toBeVisible();
  const note = page.locator('#flow-slot [role="status"]');
  await expect(note).toHaveText(/용어 신청 REQ-[0-9-]+\(1건\)을 만들었습니다 — ⑤에서 모델에 반영하면 ‘남은 용어’가 끝납니다/);
  await expect(page.locator('#flow-slot .flowband')).toBeVisible();
  await expect(note.getByRole('link', { name: '모델에서 보기' })).toBeVisible();
});

// 용어 마법사 069행(T-P4-003 · F-1301): 처리 전에 /auth/me로 확인해 화면 문구 ‘다른 탭에서 사용자가 바뀌었습니다(지금 <이름>) — 새로고침한 뒤 다시 처리하세요’ + [새로고침]
// (예전에는 셸 공통 안내 D-077만 나와 태그를 뗐다 — G6F5-10)
test('[BH-term-wizard-069] ⑤ 처리 — 다른 탭에서 로그인 사용자가 바뀐 뒤 [모델에 반영] → ‘다른 탭에서 사용자가 바뀌었습니다(지금 <이름>) — 새로고침한 뒤 다시 처리하세요’ + [새로고침], 처리하지 않음', async ({ page, accountAuth, browser }) => {
  await analyzed(page, accountAuth);
  await to(page, 5);
  await expect(page.locator('#m-go')).toBeEnabled({ timeout: 20_000 });
  const before = await (async () => {
    const c = await apiLogin(base, 'tmod');
    const ver = (await ok<{ version: { ver: number } }>(await c.get(`/api/v1/areas/${area1}`), '영역')).version.ver;
    const l = await ok<{ items: Array<{ name: string; phys: string }> }>(await c.get(`/api/v1/areas/${area1}/versions/${ver}/std-align?limit=500`), '목록');
    await c.dispose();
    return l.items.find((x) => x.name === T.name)?.phys;
  })();
  // 다른 탭(같은 브라우저)에서 다른 계정으로 로그인 — 세션 쿠키가 바뀐다
  const other = await browser.newContext({ baseURL: base });
  const r = await other.request.post('/api/v1/auth/login', { data: { id: 'tmodin', password: testPassword() } });
  expect(r.status()).toBe(200);
  await page.context().addCookies(await other.cookies());
  await other.close();
  await page.locator('#m-go').click();
  // 바뀐 계정 안내(다른 탭에서 사용자가 바뀜) — 처리하지 않음
  const t = toastWith(page, '다른 탭에서 사용자가 바뀌었습니다(지금 ' + acct('tmodin').name + ') — 새로고침한 뒤 다시 처리하세요');
  await expect(t).toBeVisible({ timeout: 15_000 });
  await expect(t.getByRole('button', { name: '새로고침' })).toBeVisible();
  const c = await apiLogin(base, 'tmod');
  const ver = (await ok<{ version: { ver: number } }>(await c.get(`/api/v1/areas/${area1}`), '영역')).version.ver;
  const l = await ok<{ items: Array<{ name: string; phys: string }> }>(await c.get(`/api/v1/areas/${area1}/versions/${ver}/std-align?limit=500`), '목록');
  await c.dispose();
  expect(l.items.find((x) => x.name === T.name)?.phys, '반영되지 않음').toBe(before);
});

test('[BH-term-wizard-085][BH-term-wizard-084] ⑤ 그사이 바뀜 — 누르는 순간 또 바뀌면 반영하지 않음, 배너 · ‘그사이 바뀜’ 행 기본 해제 · 나머지만 반영 · 재검토로 남김', async ({ page, accountAuth, browser }) => {
  await analyzed(page, accountAuth);
  await to(page, 5);
  await expect(page.locator('#m-go')).toBeEnabled({ timeout: 20_000 });
  await expect(page.getByRole('checkbox', { name: `${ENT}.${T.name} 반영`, exact: true })).toBeChecked();
  // 다른 탭에서 대상 속성(T 행)을 저장
  await applyStd(browser, area1);
  await page.locator('#m-go').click();
  await expect(toastWith(page, /반영하기 직전에 다시 보니 분석한 뒤에 바뀐 대상 \d+건이 있습니다 — 빼 두었으니 ‘그사이 바뀜’ 행을 확인하고 다시 \[모델에 반영\]을 누르세요/)).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('#m-done')).not.toContainText('반영(');
  // 084 — 배너 · 행 표시 · 기본 해제
  await expect(page.locator('#p5')).toContainText(/분석한 뒤에 바뀐 대상 \d+건 — 재검토/);
  const row = page.locator('#m-rows tr').filter({ hasText: T.name }).first();
  await expect(row).toContainText('그사이 바뀜');
  await expect(row).toContainText('YGO_OLD');
  await expect(row.getByRole('checkbox')).not.toBeChecked();
  const others = page.locator('#m-rows input[type="checkbox"]:checked');
  if ((await others.count()) > 0) {
    await page.locator('#m-go').click();
    await expect(page.locator('#m-done')).toContainText(/\d+재검토로 남김\(그사이 바뀜\)/, { timeout: 30_000 });
    await expect(page.locator('#m-done')).not.toContainText('0재검토로 남김');
  }
});

test('[BH-term-wizard-074][BH-term-wizard-023][BH-term-wizard-050][BH-term-wizard-064] 이미 표준인 영역 — 이어서 0건 · 미준수 0건 · 등록할 것 없음 · 반영할 변경 없음', async ({ page, accountAuth, browser }) => {
  // 저장한 분석(미준수만 · 테이블명 제외) → 다른 탭에서 표준 맞추기로 그 항목을 표준으로 → 이어서
  await analyzed(page, accountAuth, { area: areaS, before: async (p) => p.locator('#o-entrow').uncheck() });
  await expect(resRows(page, T.name)).toHaveCount(1);
  const put = saved(page);
  await to(page, 3);
  await put;
  await page.waitForTimeout(1_200);
  await applyStd(browser, areaS);
  await gotoIdle(page, `/term-wizard?area=${areaS}`);
  await page.locator('#resume-go').click();
  await expect(toastWith(page, '저장한 분석의 항목이 모두 정리돼 이어서 할 것이 없습니다 — 옵션은 되살렸습니다')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#h-p1')).toBeVisible();
  await expect(page.locator('#o-entrow')).not.toBeChecked();
  // 023 — 미준수만 · 0건이면 ①에 머문다
  await page.locator('#next').click();
  await expect(toastWith(page, '선택한 테이블에 미준수 항목이 없습니다 — 대상 범위를 [전체]로 바꿔 다시 분석하세요')).toBeVisible();
  await expect(page.locator('#h-p1')).toBeVisible();
  await expect(page.locator('#p2')).toBeHidden();
  // 전체로 다시 — 표준 행 하나
  await page.getByRole('radio', { name: '전체' }).check();
  await page.locator('#next').click();
  await expect(page.locator('#h-p2')).toBeFocused();
  // 050 — 등록할 단어 · 용어 없음
  await to(page, 4);
  await expect(page.locator('#g-rows')).toContainText('등록할 단어·용어가 없습니다');
  await expect(page.locator('#g-rows')).toContainText('⑤에서 모델에 반영하세요.');
  // 064 — 반영할 변경 없음, [모델에 반영] 흐리게
  await to(page, 5);
  await expect(page.locator('#m-rows')).toContainText('반영할 변경이 없습니다포함한 항목이 이미 모델과 같습니다. ②에서 포함할 항목을 고르세요.', { timeout: 20_000 });
  await expect(page.locator('#m-go')).toBeDisabled();
});

test('[BH-term-wizard-050] ④ 등록할 것 없음 — 포함한 항목의 용어가 사전에 있으면 ‘포함한 항목의 용어 N개는 이미 사전에 있습니다.’', async ({ page, accountAuth }) => {
  await analyzed(page, accountAuth, { area: areaR, q: '&range=all', before: async (p) => p.locator('#o-entrow').uncheck() });
  await resRow(page, COMB.name).getByRole('checkbox').uncheck();
  await to(page, 4);
  await expect(page.locator('#g-rows')).toContainText('등록할 단어·용어가 없습니다');
  await expect(page.locator('#g-rows')).toContainText('포함한 항목의 용어 1개는 이미 사전에 있습니다. ⑤에서 모델에 반영하세요.');
});

test('[BH-term-wizard-067][BH-term-wizard-005][BH-term-wizard-081][BH-term-wizard-073] 확정 결재 — 누르는 순간 잠김 · 분석만 가능 · 열람 제한 · 버전이 바뀐 뒤 이어서', async ({ page, accountAuth, browser }) => {
  test.setTimeout(300_000);
  // 저장한 분석(③까지) → ⑤ — ‘사전에 있음’ 행(T)이 반영 대상
  await analyzed(page, accountAuth, { area: areaR });
  const put = saved(page);
  await to(page, 3);
  await put;
  await to(page, 5);
  await expect(page.locator('#m-go')).toBeEnabled({ timeout: 20_000 });
  const ver = (await versions(areaR)).find((x) => x.state === 'edit')!.ver;
  // 067 — 그사이 다른 탭에서 표준 맞추기(확정 신청이 모델 검증에 막히지 않게 — 산출물 시험과 같은 준비) → 확정 신청으로 잠김
  await applyStd(browser, areaR);
  const doc = await submit(areaR);
  await page.locator('#m-go').click();
  const t = toastWith(page, /지금은 반영할 수 없습니다 — /);
  await expect(t).toBeVisible({ timeout: 20_000 });
  await expect(t).toContainText(doc);
  await expect(t.getByRole('button', { name: '새로고침' })).toBeVisible();
  await expect(page.locator('#m-done')).not.toContainText('반영(');
  // 005 — 다시 열면 ‘분석만 가능 — <문서> 확정 결재 중이라 …’, ④ · ⑤ 처리 버튼 흐리게 + 같은 이유
  await analyzed(page, accountAuth, { area: areaR, q: '&range=all' });
  const why = `${doc} 확정 결재 중이라 모델을 고칠 수 없습니다`;
  await expect(page.locator('#ro-band')).toContainText(`분석만 가능 — ${why}`);
  await to(page, 4);
  await expect(page.locator('#g-req')).toHaveAttribute('aria-disabled', 'true');
  await expect(page.locator('#g-req')).toHaveAttribute('title', why);
  await to(page, 5);
  await expect(page.locator('#m-go')).toHaveAttribute('aria-disabled', 'true');
  await expect(page.locator('#m-go')).toHaveAttribute('title', why);
  // 081 — 결재선 밖 모델러는 분석 대상 없이 띠만
  await open(page, accountAuth, 'tmodin', `area=${areaR}`);
  await expect(page.locator('#ro-band')).toContainText(`v${ver}은 결재 중이라 신청자와 결재 담당자만 볼 수 있습니다. 용어 자동분석은 작업 중인 버전을 다루므로 보여 줄 내용이 없습니다.`);
  await expect(page.locator('#ro-band').getByRole('link', { name: '모델로' })).toBeVisible();
  await expect(page.locator('#o-ents input')).toHaveCount(0);
  // 073 — 승인 → 다음 작업 버전 → 이어서: 옵션 · 새 단어만 되살리고 ①
  await approveAll(doc);
  // 최종 승인이 다음 작업 버전을 함께 열지 않았으면 연다(산출물 시험과 같은 준비)
  if (!(await versions(areaR)).some((x) => x.state === 'edit')) {
    const mod = await apiLogin(base, 'tmod');
    const n = await mod.post(`/api/v1/areas/${areaR}/versions/${ver}/next`, { headers: key() });
    expect([200, 201], await n.text()).toContain(n.status());
    await mod.dispose();
  }
  await expect.poll(async () => (await versions(areaR)).some((x) => x.state === 'edit' && x.ver === ver + 1), { timeout: 30_000 }).toBe(true);
  await open(page, accountAuth, 'tmod', `area=${areaR}`);
  await page.locator('#resume-go').click();
  await expect(toastWith(page, `작업 버전이 v${ver}에서 v${ver + 1}로 바뀌어 입력 옵션과 새 단어만 되살렸습니다 — [분석]을 눌러 다시 분석하세요`)).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('#h-p1')).toBeVisible();
});

test('[BH-term-wizard-079] 표준 맞추기에서 넘겨받았는데 저장한 분석도 있을 때 — 고르는 배너, [새로 넘긴 N건으로 다시 분석] → 넘긴 행만 포함해 ②', async ({ page, accountAuth }) => {
  await analyzed(page, accountAuth);
  const put = saved(page);
  await to(page, 3);
  await put;
  await page.waitForTimeout(1_200);
  await gotoIdle(page, `/standardize?area=${area1}&f=comb`);
  const vis = await page.locator('#rows tr[data-id]').count();
  expect(vis).toBeGreaterThan(0);
  await page.locator('#to-wiz2').click();
  await expect(page).toHaveURL((u) => u.pathname === '/term-wizard' && !!u.searchParams.get('rows'));
  await expect(page.locator('#resume-t')).toContainText(new RegExp(`표준 맞추기에서 새로 넘긴 ${vis}건이 있습니다\\. .+에 저장한 분석도 있습니다 — 어느 쪽으로 할까요\\?`));
  await expect(page.locator('#resume-go')).toHaveText('하던 분석 이어서');
  await expect(page.locator('#resume-new')).toHaveText(`새로 넘긴 ${vis}건으로 다시 분석`);
  await page.locator('#resume-new').click();
  await expect(page.locator('#p2')).toBeVisible();
  await expect(page.locator('#foot-note')).toContainText(`포함 ${vis}건`);
});
