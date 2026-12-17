// T-P4-003 사전 엑셀 일괄 · ERD 엑셀 가져오기 남은 화면 — 화면 · API로만(DB 직접 넣기 없음).
// 서버 계약이 T-P4-002 병합 뒤에 생긴 행 중 BH-excel-import-003(F-1272) · 052(F-1271)는 파일 끝(T-P5-952). BH-std-common-004 ~ 008은 여기 없다 — 단위 시험(apps/web/test/p4-003-*).
import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { M, getBatch, getRows, putFile, readyBatch, submitApi, toReview } from '../fixtures/dict-batch-data';
import { WORD_HEAD, readXlsx, smallXlsx } from '../fixtures/dict-batch-xlsx';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { acct, apiLogin, makeSystem, ok, requestDict } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial' });

let worker: ChildProcess | null = null;
test.afterAll('worker 끄기', () => {
  stopImportWorker(worker);
  worker = null;
});
resetScenarioBeforeAll();
test.beforeAll('worker · 시스템', async ({ baseURL }) => {
  test.setTimeout(240_000);
  worker = await startImportWorker();
  await makeSystem(baseURL!, 'ERP', '통합ERP');
});
test.beforeEach(() => test.setTimeout(150_000));

const login = async (page: Page, auth: { login: (a: ReturnType<typeof acct>) => Promise<unknown> }, id: string) => {
  await page.context().clearCookies();
  await auth.login(acct(id));
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
};
/** 모델 트리가 기록한 마지막 시스템(treeStore neodb-tree3-<사용자 id>.sys) */
const treeSys = (page: Page, uid: string) =>
  page.evaluate((k) => (JSON.parse(localStorage.getItem(k) ?? '{}') as { sys?: string }).sys ?? '', `neodb-tree3-${uid}`);
const NEXT = '사전이 준비되면(승인 뒤) 모델을 가져오세요.';

test('[BH-excel-import-139] ?resume={결재 중 묶음} — model.edit가 있는 모델러는 배너에 ‘사전이 준비되면(승인 뒤) 모델을 가져오세요.’ + [모델 엑셀 가져오기], 없는 DA는 그 줄 숨김', async ({ page, accountAuth, baseURL }) => {
  // 모델러(model.edit) — 결재 중 묶음
  const a = await apiLogin(baseURL!, 'tmodin');
  const b = await readyBatch(a, 'word', '이어서모델러.xlsx', await smallXlsx(WORD_HEAD, [[`${M}이어가`, 'PFTA', 'pft a', '이어서 작업']]));
  await submitApi(a, b.id, '결재 중 이어서');
  await a.dispose();
  await login(page, accountAuth, 'tmodin');
  await page.goto(`/excel-import?resume=${b.id}`);
  const banner = page.locator('#resume-banner');
  await expect(banner).toContainText(NEXT);
  await expect(banner.getByRole('link', { name: '모델 엑셀 가져오기' })).toHaveAttribute('href', '/import-excel');
  // DA(dict.request는 있고 model.edit는 없음) — 자기 결재 중 묶음이라도 다음 단계 줄은 숨김
  const d = await apiLogin(baseURL!, 'tda');
  const b2 = await readyBatch(d, 'word', '이어서DA.xlsx', await smallXlsx(WORD_HEAD, [[`${M}이어나`, 'PFTB', 'pft b', '이어서 작업']]));
  await submitApi(d, b2.id, '결재 중 이어서');
  await d.dispose();
  await login(page, accountAuth, 'tda');
  await page.goto(`/excel-import?resume=${b2.id}`);
  await expect(page.locator('#resume-banner')).toContainText(b2.no);
  await expect(page.locator('#resume-banner')).not.toContainText(NEXT);
  await expect(page.locator('#resume-banner').getByRole('link', { name: '모델 엑셀 가져오기' })).toHaveCount(0);
});

test('[BH-excel-import-139] 지금 시스템이 담당 밖(MES)이면 — model.edit 역할이 있는 모델러라도 다음 단계 줄 · [모델 엑셀 가져오기]를 숨기고, 담당 시스템(ERP)으로 돌아오면 다시 보인다(TP4003-04)', async ({ page, baseURL, accountAuth }) => {
  await makeSystem(baseURL!, 'MES', '생산MES');
  const a = await apiLogin(baseURL!, 'tmodin');
  const b = await readyBatch(a, 'word', '담당밖모델러.xlsx', await smallXlsx(WORD_HEAD, [[`${M}담당밖`, 'PFTC', 'pft c', '담당 밖 시스템']]));
  await submitApi(a, b.id, '결재 중 담당 밖');
  await a.dispose();
  await login(page, accountAuth, 'tmodin');
  // 시스템 홈에서 MES를 연다 — 모델 트리가 지금 시스템을 MES로 기억한다(목업 curSys)
  await page.goto('/system?system=MES');
  await expect(page.locator('#content')).toContainText('생산MES');
  // 새로 읽기 전에 모델 트리가 그 시스템을 기록할 때까지(새로 읽은 화면은 이 기록으로 지금 시스템을 정한다)
  await expect.poll(() => treeSys(page, 'tmodin')).toBe('MES');
  await page.goto(`/excel-import?resume=${b.id}`);
  const banner = page.locator('#resume-banner');
  await expect(banner).toContainText(b.no);
  await expect(banner).not.toContainText(NEXT);
  await expect(banner.getByRole('link', { name: '모델 엑셀 가져오기' })).toHaveCount(0);
  // 담당 시스템(ERP)을 열고 돌아오면 안내 · 링크가 보인다
  await page.goto('/system?system=ERP');
  await expect(page.locator('#content')).toContainText('통합ERP');
  // 새로 읽기 전에 모델 트리가 그 시스템을 기록할 때까지(새로 읽은 화면은 이 기록으로 지금 시스템을 정한다)
  await expect.poll(() => treeSys(page, 'tmodin')).toBe('ERP');
  await page.goto(`/excel-import?resume=${b.id}`);
  await expect(banner).toContainText(NEXT);
  await expect(banner.getByRole('link', { name: '모델 엑셀 가져오기' })).toHaveAttribute('href', '/import-excel');
});

test('[BH-excel-import-139] 앱 안 이동 — ERP 시스템 홈 → MES 모델을 열고 사전 엑셀 일괄로 오면 지금 시스템은 가장 최근에 연 MES(다음 단계 줄 숨김, TP4003-R11)', async ({ page, accountAuth, baseURL }) => {
  // MES는 앞 시험이 만들었다(직렬). 내부 모델러(tmodin)는 MES 모델을 볼 수 있지만 편집은 ERP만
  const adm = await apiLogin(baseURL!, 'tadm');
  const mk = await adm.post('/api/v1/systems/MES/areas', { headers: { 'idempotency-key': randomUUID() }, data: { name: `${M}생산관리` } });
  expect(mk.status(), `MES 영역 만들기 — ${await mk.text()}`).toBe(201);
  await adm.dispose();
  const a = await apiLogin(baseURL!, 'tmodin');
  const b = await readyBatch(a, 'word', '앱안이동.xlsx', await smallXlsx(WORD_HEAD, [[`${M}앱안이`, 'PFTD', 'pft d', '앱 안 이동']]));
  await submitApi(a, b.id, '결재 중 앱 안 이동');
  await a.dispose();
  await login(page, accountAuth, 'tmodin');
  // 한 번만 주소로 연다 — 이후는 모두 앱 안 이동(링크 · 메뉴 클릭 · 앱 기록 이동). 새로 읽으면 이 표시가 사라진다
  await page.goto(`/excel-import?resume=${b.id}`);
  const banner = page.locator('#resume-banner');
  await expect(banner).toContainText(b.no);
  await page.evaluate(() => ((window as unknown as { __spa: number }).__spa = 1));
  const content = page.locator('main#content');
  const pickSys = async (name: string) => {
    await page.getByRole('button', { name: '시스템 바꾸기', exact: true }).click();
    await page.getByRole('menu', { name: '시스템 바꾸기' }).getByRole('menuitem', { name: new RegExp(name) }).click();
    await expect(content).toContainText(name);
  };
  // 기록: [0 엑셀 일괄] → [1 시스템 홈] → [2 ERP 시스템 홈] → [3 MES 시스템 홈] → [4 MES 모델]
  await page.getByRole('link', { name: '모델', exact: true }).first().click();
  await page.waitForURL(/\/system/);
  await pickSys('통합ERP');
  await pickSys('생산MES');
  await content.getByRole('link', { name: `${M}생산관리` }).first().click();
  await page.waitForURL(/\/model\?area=/);
  // ERP 시스템 홈으로 돌아가(셸의 지금 시스템 ERP) → MES 시스템 홈을 거치지 않고 MES 모델로 바로(앱 기록 +2)
  await page.evaluate(() => history.go(-2));
  await page.waitForURL(/\/system\?system=ERP/);
  await expect(content).toContainText('통합ERP');
  await page.evaluate(() => history.go(2));
  await page.waitForURL(/\/model\?area=/);
  await expect(page.locator('a[href="/system?system=MES"]').first()).toBeVisible();
  // 앱 기록으로 엑셀 일괄(결재 중 묶음)로 — 지금 시스템 MES는 담당 밖이라 다음 단계 줄 · 링크를 숨긴다
  await page.evaluate(() => history.go(-4));
  await page.waitForURL(/\/excel-import\?resume=/);
  await expect(banner).toContainText(b.no);
  await expect(banner).not.toContainText(NEXT);
  await expect(banner.getByRole('link', { name: '모델 엑셀 가져오기' })).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __spa?: number }).__spa), '새로 읽지 않은 앱 안 이동').toBe(1);
});

test('[BH-import-excel-100] model.edit 역할이 아예 없는 계정 — 끌어 놓기 영역 대신 ‘2. 파일 올리기’ 조회 전용 안내, [양식 내려받기]는 그대로', async ({ page, accountAuth }) => {
  for (const id of ['tview', 'tda']) {
    await login(page, accountAuth, id);
    await page.goto('/import-excel?system=ERP');
    const ro = page.locator('#xi-ro');
    await expect(ro.locator('.card-t')).toHaveText('2. 파일 올리기');
    await expect(ro.locator('.banner')).toHaveText('조회 전용 — ERD 엑셀 가져오기는 담당 시스템의 모델러 · 업무 담당자만 할 수 있습니다. 양식은 내려받을 수 있습니다.');
    await expect(page.locator('#xi-drop')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /양식 내려받기/ })).toBeVisible();
  }
  // 역할이 있는 모델러는 안내 없이 올리기 영역
  await login(page, accountAuth, 'tmodin');
  await page.goto('/import-excel?system=ERP');
  await expect(page.locator('#xi-drop')).toBeVisible();
  await expect(page.locator('#xi-ro')).toHaveCount(0);
});

/* ---------- 기준본(T-P5-952 — F-1272 · F-1271): 서버 계약(dict-baselines/latest · applyScope) 위 실제 화면 ---------- */

/** 이 묶음 전용 단어 — 갑 · 을은 ‘{P}범위’ 검색(좁힌 기준본) 안, 병은 밖. 약어는 서로 · 공통표준과 앞 3 ~ 4자가 겹치지 않게 */
const P = '구오이';
const BW = {
  a: { name: `${P}범위갑`, abbr: 'QZJA', description: '범위 안 단어 갑' },
  b: { name: `${P}범위을`, abbr: 'XKVB', description: '범위 안 단어 을' },
  c: { name: `${P}밖병`, abbr: 'JWQC', description: '범위 밖 단어 병' },
} as const;
const NARROW_Q = `${P}범위`;
const NARROW_LABEL = `단어 · 검색 결과(${NARROW_Q})`;
let bwReady = false;
/** 기관 단어 3건 반영(한 번만 — 파일 안 시험이 직렬) */
async function seedBaselineWords(baseURL: string): Promise<void> {
  if (bwReady) return;
  await requestDict(
    baseURL,
    `${P} 기준본 범위 단어`,
    (['a', 'b', 'c'] as const).map((k) => ({ key: k, kind: 'word' as const, op: 'add' as const, name: BW[k].name, abbr: BW[k].abbr, after: { eng: `${BW[k].abbr.toLowerCase()} word`, description: BW[k].description } })),
  );
  bwReady = true;
}
/** 편집용 내려받기(API — 사전 화면 [내려받기 › 편집용 엑셀]과 같은 계약) → 기준본 ID · 단어 시트(숨김 열 포함) */
async function exportWords(c: APIRequestContext, q: string): Promise<{ bl: string; sheet: string[][]; buf: Buffer }> {
  const ex = await c.post('/api/v1/dict-exports', { data: { kind: 'word', scope: 'org', ...(q ? { q } : {}) } });
  expect(ex.status(), ex.ok() ? '' : await ex.text()).toBe(200);
  const bl = ex.headers()['x-baseline-id'] ?? '';
  expect(bl).toMatch(/^BL-/);
  const buf = await ex.body();
  const sheet = (await readXlsx(buf))['단어'];
  expect(sheet, '편집용 파일의 단어 시트').toBeTruthy();
  return { bl, sheet: sheet!, buf };
}
const TAIL = ' 이 서버 기록으로 바뀐 것과 빠진 것을 판정합니다.';

test('[BH-excel-import-003] 1단계 ‘편집용 파일 다시 올리기’(기본 선택) — 2단계 기준본 배너가 내가 내려받은 가장 최근 편집용 파일(‘기준본 {ID} — {시각} {이름}이 내려받은 편집용 파일 기준입니다(범위 · n건)’) · 내려받은 기록이 없으면 먼저 내려받으라는 안내 (F-1272)', async ({ page, accountAuth, baseURL }) => {
  await seedBaselineWords(baseURL!);
  const file = await smallXlsx(WORD_HEAD, [[`${P}배너`, 'QJXZ', 'banner', '배너 시험']]);
  const toStep2 = async () => {
    await page.goto(`/excel-import?kind=${encodeURIComponent('단어')}`);
    const round = page.locator('.modecard[data-mode="round"]');
    // 기본 선택 = 편집용 파일 다시 올리기
    await expect(round).toHaveClass(/\bon\b/);
    await expect(round.getByRole('radio', { name: '편집용 파일 다시 올리기' })).toBeChecked();
    // 다른 방식을 골랐다가 카드를 눌러 되돌린다
    await page.locator('.modecard[data-mode="new"]').click();
    await expect(page.locator('#bl-t')).toHaveCount(0);
    await round.click();
    await expect(round.getByRole('radio', { name: '편집용 파일 다시 올리기' })).toBeChecked();
    await page.locator('#next').click();
    await putFile(page, '기준본배너.xlsx', file);
    return page.locator('#bl-t');
  };
  await login(page, accountAuth, 'tmod');
  // ① 내려받은 기준본 기록이 없음(204) — 먼저 내려받으라는 안내
  await expect(await toStep2()).toHaveText('편집용 파일을 먼저 내려받으세요 — 내가 내려받은 이 종류의 기준본 기록이 없습니다. 올린 파일은 편집용 파일의 숨김 열(항목 ID·버전·기준본)로 내려받은 기준본을 찾아 판정합니다.');
  // ② 기관 사전 전체 → 검색으로 좁혀 두 번 내려받으면 가장 최근(좁힌) 하나
  const c = await apiLogin(baseURL!, 'tmod');
  const whole = await exportWords(c, '');
  const narrowed = await exportWords(c, NARROW_Q);
  const latest = await ok<{ id: string; at: string; byName: string; itemsN: number; scopeLabel: string }>(await c.get('/api/v1/dict-baselines/latest?kind=word'), '최근 기준본');
  await c.dispose();
  expect(narrowed.bl).not.toBe(whole.bl);
  // F-1717: 이름은 같은 API 값이 아니라 시험 계정 이름(시드 정의)으로, 시각은 기준본 at을 화면 형식(목업 b.at ‘MM/DD HH:mm’ — 브라우저 시간대)으로 바꿔 비교
  const tmodName = TEST_ACCOUNTS.find((x) => x.id === 'tmod')!.name;
  expect(latest).toMatchObject({ id: narrowed.bl, itemsN: 2, scopeLabel: NARROW_LABEL, byName: tmodName });
  const atTxt = await page.evaluate((iso) => {
    const d = new Date(iso);
    const p2 = (n: number) => String(n).padStart(2, '0');
    return `${p2(d.getMonth() + 1)}/${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
  }, latest.at);
  expect(atTxt).toMatch(/^\d{2}\/\d{2} \d{2}:\d{2}$/);
  await expect(await toStep2()).toHaveText(`기준본 ${narrowed.bl} — ${atTxt} ${tmodName}이 내려받은 편집용 파일 기준입니다(${NARROW_LABEL} · 2건).${TAIL}`);
  // ③ 다른 사람(tmodin)은 내 기준본을 보지 않는다 — 기록 없음 안내
  await login(page, accountAuth, 'tmodin');
  await expect(await toStep2()).toContainText('편집용 파일을 먼저 내려받으세요');
});

test('[BH-excel-import-052] 필터를 걸어 내려받은 기준본으로 올리면 5단계에 ‘기준본 {ID} 범위({범위}) 밖 n행은 비교·신청에서 뺐습니다’ — 범위 밖 행은 목록 · 집계 · 신청에서 빠지고 빠짐 판정은 범위 안에서만 (F-1271)', async ({ page, accountAuth, baseURL }) => {
  await seedBaselineWords(baseURL!);
  const c = await apiLogin(baseURL!, 'tmod');
  // 범위 밖 행 = 다른(넓은) 편집용 파일에서 옮겨 온 행 — 먼저 넓게, 나중에 좁혀 내려받는다(파일 첫 행의 기준본 = 좁힌 기준본)
  const wide = await exportWords(c, P);
  const narrow = await exportWords(c, NARROW_Q);
  const head = narrow.sheet[0]!;
  expect(wide.sheet[0], '두 편집용 파일의 머리글(숨김 열 포함)이 같음').toEqual(head);
  const descAt = head.indexOf('설명');
  expect(descAt).toBeGreaterThan(-1);
  const rowOf = (s: string[][], name: string) => {
    const r = s.find((x) => x[0] === name);
    expect(r, `${name} 행`).toBeTruthy();
    return [...r!];
  };
  expect(narrow.sheet.slice(1).map((r) => r[0]).sort()).toEqual([BW.a.name, BW.b.name].sort());
  // 갑: 설명을 고침(범위 안 변경) · 을: 지움(범위 안 빠짐) · 병: 넓은 파일에서 옮겨 와 고침(범위 밖)
  const a = rowOf(narrow.sheet, BW.a.name);
  a[descAt] = '범위 안 설명 고침';
  const cOut = rowOf(wide.sheet, BW.c.name);
  cOut[descAt] = '범위 밖 설명 고침';
  await c.dispose();
  await login(page, accountAuth, 'tmod');
  const id = await toReview(page, '단어', '좁힌기준본.xlsx', await smallXlsx(head, [a, cOut]));
  // 5단계 도구 줄 안내 — 좁힌 기준본 · 범위 이름 · 밖 행 수
  await expect(page.locator('.scope-note')).toHaveText(`기준본 ${narrow.bl} 범위(${NARROW_LABEL}) 밖 1행은 비교·신청에서 뺐습니다`);
  // 범위 밖 행(병)은 결과 목록에 없다
  const grid = page.locator('#grid-body');
  await expect(grid).toContainText(BW.a.name);
  await expect(grid).not.toContainText(BW.c.name);
  // 빠짐 판정은 범위 안에서만 — 을만 빠짐(기관 사전의 다른 단어 · 범위 밖 병은 빠짐이 아님)
  await page.locator('#more-f').selectOption('missing');
  const tr = page.locator('#grid-body tr[data-n]');
  await expect(tr).toHaveCount(1);
  await expect(tr).toContainText(BW.b.name);
  // 서버 기록도 같은지 — 묶음 집계 · 행 목록 · 신청 계획
  const c2 = await apiLogin(baseURL!, 'tmod');
  const b = await getBatch(c2, id);
  expect(b).toMatchObject({ outOfScope: 1, baseline: { id: narrow.bl, narrowed: true, scopeLabel: NARROW_LABEL, itemsN: 2 } });
  expect(b.counts, JSON.stringify(b.counts)).toMatchObject({ chg: 1, missing: 1 });
  expect(Object.values(b.counts ?? {}).reduce((x, y) => x + y, 0), JSON.stringify(b.counts)).toBe(2);
  const rows = await getRows(c2, id);
  expect(rows).toHaveLength(2);
  expect(JSON.stringify(rows)).not.toContain(BW.c.name);
  const plan = await ok<{ items: Array<{ kind: string; op: string; name: string; desc?: string }> }>(await c2.get(`/api/v1/dict-batches/${id}/plan`), '신청 계획');
  expect(JSON.stringify(plan.items)).not.toContain(BW.c.name);
  // F-1716: 범위 밖 이름이 없다는 것만으로는 빈 계획도 통과한다 — 범위 안 갑의 설명 변경 1건이 계획에 있어야 한다
  const changes = plan.items.filter((x) => x.op === 'change');
  expect(changes, JSON.stringify(plan.items)).toHaveLength(1);
  expect(changes[0]).toMatchObject({ kind: 'word', name: BW.a.name, desc: '범위 안 설명 고침' });
  await c2.dispose();
});
