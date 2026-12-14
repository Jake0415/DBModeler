// 사전 엑셀 일괄 — T-P4-008: G6F4 시간 상한으로 E2E를 못 쓴 행(F-1274) · 단위만이던 행(F-1284)을 실제 화면으로 단언한다.
// 기대 = docs/spec/da-feature-spec/30-metadata-design.md MD-08 · 09 · 38 + 목업 docs/ux/mockups/excel-import.html +
//   docs/impl/trace/behaviors/excel-import.json 문장. 구현에서 기대를 베끼지 않는다. 자료는 화면 · API(신청 → 승인)로만(DB 직접 쓰기 없음).
// 파일 시작 · 끝에 DB를 시드 TEMPLATE에서 다시 만든다. 읽기 작업(worker)은 이 파일이 띄우고 끈다.
import type { ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, type Download, type Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { W, M, chip, getRows, readyBatch, rowAt, seedWords, step, toReview, type Seed } from '../fixtures/dict-batch-data';
import { WORD_HEAD, TERM_HEAD, headerOf, readXlsx, smallXlsx } from '../fixtures/dict-batch-xlsx';
import { startImportWorker, stopImportWorker, stopImportWorkerAndWait } from '../fixtures/import-worker';
import { acct, apiLogin, ok, requestDict, toastWith } from '../fixtures/p3cov-data';
import { applyDict, findItem } from '../fixtures/r5-code-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });

let worker: ChildProcess | null = null;
let seed: Seed;
/** 기관 코드(코드값 판정용) — 도메인 코드C2(2자리) · 값 01 접수 · 02 처리 */
const CODE = { name: `${M}상태코드`, abbr: 'ZQSC', dom: '코드C2' };
// 이 파일이 띄운 worker 자식 전부 — 만든 즉시(준비 대기 전) 담는다(TP4008-R2a: MD-38 재기동 도중 시간 초과돼도 정리 훅이 놓치지 않게).
// 정리가 시작되면(closing) 띄우기 진입점(startImportWorker)이 worker:install · spawn 전에 멈춘다 — 버려진 시험 본문이 이어 돌아도 새 자식이 생기지 않는다.
// 그래도 정리 중에 담긴 자식은 담는 즉시 끄고, 정리는 그것까지 끝날 때까지 기다린다(TP4008-R2a 수정 4).
const spawned = new Set<ChildProcess>();
let closing = false;
const isClosing = () => closing;
const track = (w: ChildProcess) => {
  spawned.add(w);
  if (closing) stopImportWorker(w);
};
/** 이 파일이 띄운 worker 자식이 **모두 끝난 것**을 확인한다 — 정리 중에 더해진 자식까지 spawned가 빌 때까지.
 *  하나라도 끝난 것을 확인하지 못하면(taskkill 실패 · 종료 대기 시간 초과) 던진다 → 종료 정리가 DB를 되돌리지 않는다(아래 beforeRestore). */
async function stopAllWorkers(): Promise<void> {
  closing = true;
  while (spawned.size) {
    const batch = [...spawned];
    const res = await Promise.allSettled(batch.map((w) => stopImportWorkerAndWait(w)));
    const failed = res.flatMap((r) => (r.status === 'rejected' ? [r.reason instanceof Error ? r.reason.message : String(r.reason)] : []));
    if (failed.length) throw new Error(`worker ${failed.length}개가 끝난 것을 확인하지 못했습니다 — ${failed.join(' / ')}`);
    for (const w of batch) spawned.delete(w);
  }
  worker = null;
}
// worker 끄기는 별도 afterAll이 아니라 DB 되돌리기 훅 안의 관문으로 — 별도 afterAll이 실패해도 Playwright는 다음 afterAll(DB 되돌리기)을 돈다
resetScenarioBeforeAll({ beforeRestore: stopAllWorkers });
test.beforeAll('worker · 기관 단어 · 분해 후보 단어 · 기관 코드', async ({ baseURL }) => {
  test.setTimeout(300_000);
  worker = await startImportWorker(undefined, track, isClosing);
  seed = await seedWords(baseURL!);
  // ‘뷁톳숍뎅’은 같은 조각 수로 두 가지로 나뉜다: 뷁톳+숍뎅 / 뷁+톳숍뎅(MD-09)
  await requestDict(baseURL!, '분해 후보 단어', [['뷁톳', 'JXAQ'], ['숍뎅', 'KXBQ'], ['뷁', 'GXCQ'], ['톳숍뎅', 'HXDQ']].map(([name, abbr], i) => ({ key: `d${i}`, kind: 'word' as const, op: 'add' as const, name: name!, abbr: abbr! })));
  if (!(await findItem('tda', 'domain', CODE.dom))) await applyDict('P4-008 코드 도메인', [{ key: 'd', kind: 'domain', op: 'add', name: CODE.dom, after: { dataType: 'CHAR', length: 2 } }]);
  await applyDict('P4-008 기관 코드', [
    { key: 'c', kind: 'code', op: 'add', name: CODE.name, abbr: CODE.abbr, dom: CODE.dom, after: { codeType: '자체', values: [{ value: '01', meaning: '접수', sort: 1 }, { value: '02', meaning: '처리', sort: 2 }] } },
  ]);
});
test.beforeEach(() => test.setTimeout(150_000));

const login = async (page: Page, auth: { login: (a: ReturnType<typeof acct>) => Promise<unknown> }, id: string) => {
  await auth.login(acct(id));
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
};
const bytes = async (d: Download): Promise<Buffer> => readFileSync(await d.path());
const badge = (page: Page, r: number) => rowAt(page, r).locator('.st .badge');
const why = (page: Page, r: number) => rowAt(page, r).locator('td.why5');
/** 결과 표에서 머리글 이름(‘계산’ 표시 제외)으로 찾은 칸 — 오류 칸이 아니면 data-f가 없어 열 차례로 찾는다 */
async function colCell(page: Page, r: number, label: string) {
  const heads = (await page.locator('#grid-head th').allInnerTexts()).map((t) => t.replace(/\s*계산$/, '').trim());
  const i = heads.indexOf(label);
  expect(i, `결과 표 머리글 ‘${label}’: ${heads.join(' | ')}`).toBeGreaterThanOrEqual(0);
  return rowAt(page, r).locator('td').nth(i);
}
/** 오류 칸 고치기 — 칸에 쓰고 Enter(서버 재판정) */
async function fixCell(page: Page, r: number, f: string, v: string) {
  const cell = rowAt(page, r).locator(`td[data-f="${f}"]`);
  await cell.fill(v);
  await cell.press('Enter');
}
/** 6단계로 가서 사유를 쓰고 [신청] → 결재함 문서 ID */
async function submit6(page: Page, n: number, reason: string): Promise<string> {
  await page.locator('#next').click();
  await expect(step(page)).toContainText('신청');
  await page.locator('#why6').fill(reason);
  // 경고 행이 있으면 확인 표시(BH-excel-import-113)
  if (await page.locator('#ack6').isVisible()) await page.locator('#ack6').check();
  await expect(page.locator('#next')).toHaveText(`${n}건 신청`);
  await page.locator('#next').click();
  await expect(page).toHaveURL(/\/approvals\?(.*&)?(doc|sel)=/, { timeout: 60_000 });
  const u = new URL(page.url()).searchParams;
  return u.get('doc') ?? u.get('sel')!;
}
const docJson = async (baseURL: string, doc: string): Promise<string> => {
  const c = await apiLogin(baseURL, 'tmodin');
  const d = await ok<unknown>(await c.get(`/api/v1/approvals/${doc}`), `문서 ${doc}`);
  await c.dispose();
  return JSON.stringify(d);
};

/* ───────────── MD-08 · MD-38 엑셀 일괄 신청 ───────────── */

test('[MD-08] 엑셀 일괄 신청 — 올리기 → 검증 → 5색 상태(녹색 신청 가능 · 회색 동일 · 파랑 같은 내용 결재 중 · 주황 다른 내용 · 붉은 오류) · 행 단위 통계 → 정상 N건만 신청', async ({ page, accountAuth, baseURL }) => {
  await login(page, accountAuth, 'tmodin');
  await toReview(
    page,
    '단어',
    '일괄신청.xlsx',
    await smallXlsx(WORD_HEAD, [
      [`${M}팔새`, 'WPAN', 'new word', '새 단어'],
      [W.same.name, W.same.abbr, `${W.same.abbr} word`, W.same.description],
      [W.chg.name, W.chg.abbr, `${W.chg.abbr} word`, '파일에서 고친 설명 팔'],
      [`${M}팔겹침`, W.same.abbr, 'dup word', '약어 겹침'],
      [W.pend.name, W.pend.abbr, `${W.pend.abbr} word`, W.pend.description],
      [W.wait.name, W.wait.abbr, `${W.wait.abbr} word`, '파일에서 다르게 고친 설명'],
    ]),
  );
  // 5색 — 녹색(신규 · 변경) · 회색(동일 — 색 없는 배지) · 파랑(같은 내용 결재 중) · 주황(다른 내용 결재 중) · 붉은(오류)
  for (const [r, t, tone] of [[2, '신규', 'b-success'], [4, '변경', 'b-success'], [5, '오류', 'b-danger'], [6, '같은 내용 결재 중', 'b-info'], [7, '다른 내용 결재 중', 'b-warning']] as const) {
    await expect(badge(page, r)).toHaveText(t);
    await expect(badge(page, r)).toHaveClass(new RegExp(`\\b${tone}\\b`));
  }
  await expect(badge(page, 3)).toHaveText('동일');
  await expect(badge(page, 3)).toHaveAttribute('class', 'badge');
  // 통계는 행 단위 — 6행 = 신규 1 · 변경 1 · 오류 1 (나머지는 동일 · 결재 중)
  for (const [st, n] of [['', 6], ['new', 1], ['chg', 1], ['err', 1]] as const) await expect(chip(page, st).locator('.n')).toHaveText(String(n));
  // 정상 N건만 신청 — 신규 + 변경 2건
  const doc = await submit6(page, 2, 'MD-08 엑셀 일괄 신청');
  const body = await docJson(baseURL!, doc);
  expect(body).toContain(`${M}팔새`);
  expect(body).toContain(W.chg.name);
  for (const out of [`${M}팔겹침`, W.same.name, W.pend.name, W.wait.name]) expect(body, `${out}은 신청에 없다`).not.toContain(`"${out}"`);
});

test('[MD-38] 도메인 · 코드값도 같은 단계 — 올리기 → 매핑 → 검증 · 진행률 → 결과 검토, 오류 · 수정 가이드(원본 행 · 오류 칸 · 고치는 법) · 정상 행을 [바구니로 보내기]', async ({ page, accountAuth }) => {
  await login(page, accountAuth, 'tmodin');
  // 도메인 — 분류 · 타입 · 길이(도메인명은 계산), 3행은 타입이 잘못됨
  const DOM_HEAD = headerOf('domain', ['dg', 'type', 'len', 'desc']);
  const domFile = await smallXlsx(DOM_HEAD, [['명', 'V', '77', '팔공팔 이름'], ['명', '?', '78', '타입 틀림']], '도메인');
  const upToMap = async () => {
    await page.goto(`/excel-import?kind=${encodeURIComponent('도메인')}`);
    await page.locator('#next').click();
    await page.locator('#file-in').setInputFiles({ name: '도메인.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: domFile });
    await page.locator('#next').click();
    await expect(step(page)).toContainText('열 매핑');
    await expect(page.locator('#map-ok')).toBeVisible({ timeout: 60_000 });
  };
  // 검증 · 진행률 — 검증 응답(묶음 조회)을 ‘2행 중 1행 · 50%’ 진행 중으로 잡아 두면 진행률 · 단계 · [취소]가 보이고, [취소]는 열 매핑으로 돌아간다
  // 취소가 실제 검증 상태와 겨루지 않게(TP4008-R1): 열 매핑까지 온 뒤 worker를 끈다 — 서버 묶음은 reading · 같은 리비전에 머물고
  // (worker가 마감해 ready · rev+1이 되는 일 없음) 화면이 본 리비전으로 보낸 취소가 그 상태에 그대로 닿는다. 화면에 보이는 진행률만 응답에서 바꾼다.
  await upToMap();
  stopImportWorker(worker);
  worker = null;
  const held =/\/api\/v1\/dict-batches\/[^/?]+(\?[^/]*)?$/;
  await page.route(held, async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    const res = await route.fetch();
    const j = (await res.json()) as { batch: Record<string, unknown> };
    j.batch = { ...j.batch, status: 'reading', progress: 50, rowsDone: 1, rowsTotal: 2 };
    await route.fulfill({ response: res, json: j });
  });
  await page.locator('#next').click();
  await expect(step(page)).toContainText('검증');
  const bar = page.getByRole('progressbar', { name: '검증 진행률' });
  await expect(bar).toHaveAttribute('aria-valuenow', '50', { timeout: 30_000 });
  await expect(page.locator('#prog-t')).toHaveText('1 / 2행 확인 · 50% · 기준본·현재 사전 비교');
  await expect(page.locator('#stages span.on')).toHaveText('기준본·현재 사전 비교');
  const [cancelRes] = await Promise.all([page.waitForResponse((r) => /\/api\/v1\/dict-batches\/[^/]+\/discard$/.test(new URL(r.url()).pathname) && r.request().method() === 'POST'), page.locator('#cancel-val').click()]);
  expect(cancelRes.status(), '취소(버림) 요청 — 화면이 본 리비전 그대로 받아들여진다').toBe(200);
  expect(((await cancelRes.json()) as { status: string }).status, '취소된 묶음').toBe('discarded');
  await expect(toastWith(page, '검증을 취소했습니다 — 열 매핑으로 돌아왔습니다(저장한 것 없음)')).toBeVisible({ timeout: 30_000 });
  await expect(step(page)).toContainText('열 매핑');
  await expect(bar).toBeHidden();
  await page.unroute(held);
  // 취소된 묶음은 그 뒤 worker가 다시 떠도 건드리지 않는다(reading이 아니면 건너뜀) — 다시 띄워 끝까지 검증(파일 시작 때처럼 worker가 켜진 상태로 돌려놓기).
  // 새 자식은 만든 즉시 spawned에 담긴다 — 준비 대기 중 시간 초과 · 실패여도 종료 정리가 끄고 끝난 것을 확인한 뒤 DB를 되돌린다(TP4008-R2a)
  // 정리가 이미 시작됐으면(이 본문이 시간 초과로 버려진 뒤 이어 돈 경우) 설치 · spawn 전에 멈춘다(수정 4)
  worker = await startImportWorker(undefined, track, isClosing);
  await upToMap();
  await page.locator('#next').click();
  await expect(step(page)).toContainText('결과 검토', { timeout: 60_000 });
  await expect(rowAt(page, 2).getByRole('cell', { name: '명V77', exact: true })).toBeVisible();
  await expect(badge(page, 2)).toHaveText('신규');
  await expect(badge(page, 3)).toHaveText('오류');
  // 오류 · 수정 가이드 — 원본 행 번호 · 오류 칸 · 고치는 법
  const [g] = await Promise.all([page.waitForEvent('download'), page.locator('#dl-err').click()]);
  const sheets = await readXlsx(await bytes(g));
  const guide = sheets['오류 · 수정 가이드']!;
  expect(guide[0]!.slice(0, 6)).toEqual(['원본 행', '오류 칸', '규칙', '규칙 이름', '내용', '고치는 법']);
  const line = guide.find((x) => x[0] === '3');
  expect(line, '3행 오류가 가이드에 있다').toBeTruthy();
  expect(line![1], '오류 칸').toBeTruthy();
  expect(line![5], '고치는 법').toBeTruthy();
  // 정상 행을 바구니로 — 파일 행이 바구니(직접 입력과 같은 신청)에 담긴다
  await page.locator('#next').click();
  await expect(step(page)).toContainText('신청');
  await page.locator('#to-basket').click();
  const t = toastWith(page, '바구니에 1건 담음(중복 0건 제외)');
  await expect(t).toBeVisible();
  await t.getByRole('button', { name: '바구니 열기' }).click();
  await expect(page).toHaveURL(/\/dictionary\?.*basket=1/);
  await expect(page.locator('#q-body')).toContainText('명V77');

  // 코드값 — 같은 단계로 결과 검토까지
  const CODE_HEAD = headerOf('code', ['grp', 'v', 'nm', 'ord']);
  await toReview(page, '코드', '코드값.xlsx', await smallXlsx(CODE_HEAD, [[CODE.name, '03', '보류', '3']], '코드'));
  await expect(badge(page, 2)).toHaveText('신규');
});

/* ───────────── MD-09 분해 후보 선택 ───────────── */

test('[MD-09] 엑셀에서 분해 후보 선택 — 후보가 여러 개인 용어 행은 오류가 아니라 ‘후보 선택’, 행별로 고르면 그 분해로 신청', async ({ page, accountAuth, baseURL }) => {
  await login(page, accountAuth, 'tmodin');
  await toReview(page, '용어', '분해후보.xlsx', await smallXlsx(TERM_HEAD, [['뷁톳숍뎅', '여부C1', '분해 후보 둘']], '용어'));
  await expect(badge(page, 2)).toHaveText('후보 선택');
  await expect(chip(page, 'err').locator('.n')).toHaveText('0');
  await rowAt(page, 2).click();
  const cands = page.locator('#pn-row .cand');
  await expect(cands).toHaveCount(2);
  await cands.filter({ hasText: '뷁톳+숍뎅' }).click();
  await expect(page.locator('#pn-row input[name="pk"]:checked')).toHaveCount(1);
  await expect(rowAt(page, 2).getByRole('cell', { name: 'JXAQ_KXBQ', exact: true })).toBeVisible();
  const doc = await submit6(page, 1, 'MD-09 분해 후보 선택');
  const body = await docJson(baseURL!, doc);
  expect(body).toContain('JXAQ_KXBQ');
  expect(body).not.toContain('GXCQ_HXDQ');
});

/* ───────────── 3단계 열 매핑 ───────────── */

test('[BH-excel-import-033] 열 매핑 — ‘확인 필요’ 열의 처리 방식(‘(가져오지 않음)’ · ‘설명에 덧붙이기’)을 바꾸면 결과에 반영: 기본은 기존 설명만, 덧붙이기면 기존 설명 + 그 열 값', async ({ page, accountAuth, baseURL }) => {
  await login(page, accountAuth, 'tmodin');
  const head = [...headerOf('word', ['name', 'abbr', 'eng', 'desc']), '비고'];
  const upTo3 = async (name: string, abbr: string) => {
    await page.goto(`/excel-import?kind=${encodeURIComponent('단어')}`);
    await page.locator('#next').click();
    await page.locator('#file-in').setInputFiles({ name: `${name}.xlsx`, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: await smallXlsx(head, [[`${M}${name}`, abbr, 'memo word', `${name} 기존 설명`, `${name} 비고 값`]]) });
    await page.locator('#next').click();
    await expect(page.locator('#map-ok')).toBeVisible({ timeout: 60_000 });
    const tr = page.locator('#map-body tr').filter({ has: page.getByRole('cell', { name: '비고', exact: true }) });
    await expect(tr).toContainText('확인 필요');
    return tr.getByRole('combobox', { name: '비고 열 매핑' });
  };
  const toResult = async () => {
    await page.locator('#next').click();
    await expect(step(page)).toContainText('결과 검토', { timeout: 60_000 });
    const id = new URL(page.url()).searchParams.get('resume')!;
    const c = await apiLogin(baseURL!, 'tmodin');
    const rows = await getRows(c, id);
    await c.dispose();
    return rows.find((r) => r.r === 2)!;
  };
  // 기본 = (가져오지 않음) — 설명 열 값만 남고 비고는 버린다
  const sel1 = await upTo3('매핑기본', 'WPMA');
  await expect(sel1).toHaveValue('');
  await expect(sel1.locator('option:checked')).toHaveText('(가져오지 않음)');
  const row1 = await toResult();
  expect(row1.values.desc).toBe('매핑기본 기존 설명');
  expect(row1.values.desc).not.toContain('매핑기본 비고 값');
  // ‘설명에 덧붙이기’로 바꾸면 — 기존 설명을 덮어쓰지 않고 그 열 값을 덧붙인다(두 값 모두 남음)
  const sel2 = await upTo3('매핑덧붙', 'WPMB');
  await expect(sel2.getByRole('option', { name: '설명에 덧붙이기', exact: true }), '처리 방식 선택지 ‘설명에 덧붙이기’').toHaveCount(1);
  await sel2.selectOption({ label: '설명에 덧붙이기' });
  const row2 = await toResult();
  expect(row2.values.desc).toContain('매핑덧붙 기존 설명');
  expect(row2.values.desc).toContain('매핑덧붙 비고 값');
  expect(row2.values.desc!.indexOf('매핑덧붙 기존 설명'), '기존 설명 뒤에 덧붙임').toBeLessThan(row2.values.desc!.indexOf('매핑덧붙 비고 값'));
  await expect(rowAt(page, 2).locator('td').filter({ hasText: '매핑덧붙 기존 설명' }).filter({ hasText: '매핑덧붙 비고 값' })).toHaveCount(1);
});

/* ───────────── 5단계 행 판정 ───────────── */

test('[BH-excel-import-075] 도메인 — 분류 · 타입 · 길이를 고치면 도메인명과 영문약어명 끝(_{타입}{길이})이 자동으로 다시 계산되어 고친 칸으로 표시', async ({ page, accountAuth }) => {
  await login(page, accountAuth, 'tmodin');
  await toReview(page, '도메인', '도메인고침.xlsx', await smallXlsx(headerOf('domain', ['dg', 'type', 'len', 'desc', 'name']), [['명', 'V', '91', '고칠 도메인', '명V91']], '도메인'));
  await expect(rowAt(page, 2).getByRole('cell', { name: '명V91', exact: true })).toBeVisible();
  // 길이 칸을 찾아 바꾸기로 91 → 93
  await page.keyboard.press('Control+h');
  await page.locator('#fr-find').fill('91');
  await page.locator('#fr-rep').fill('93');
  await page.locator('#fr-col').selectOption('len');
  await expect(page.locator('#fr-go')).toHaveText('1칸 바꾸기', { timeout: 15_000 });
  await page.locator('#fr-go').click();
  await expect(toastWith(page, '찾아 바꾸기 — 1칸(1행) 바꿨습니다')).toBeVisible();
  // 도메인명 — 계산된 새 이름 + 고치기 전 이름
  const name = rowAt(page, 2).locator('td.cell-fix').filter({ hasText: '명V93' });
  // soft — 실패해도 시험은 실패로 끝나고, 아래 약어 단언까지 확인한다
  await expect.soft(name).toHaveCount(1);
  await expect.soft(name.locator('.old-v')).toHaveText('명V91');
  await expect.soft(name).toContainText('명V93');
  // 영문약어명 — 파일에 약어 열이 없어도(계산 값) 끝 _V91 → _V93. 결과 표에 약어 칸이 없어 행 상세 ‘값 비교’(파일 원본 · 보정 값)에서 이전 값 · 새 값
  await rowAt(page, 2).click();
  const abbr = page.locator('#pn-row tr').filter({ has: page.getByRole('cell', { name: '영문약어명', exact: true }) });
  await expect(abbr, '행 상세 값 비교의 영문약어명 줄').toHaveCount(1);
  await expect(abbr).toContainText(/_V91/);
  await expect(abbr).toContainText(/_V93/);
});

test('[BH-excel-import-086][F-1390][TP4002c-01] 도메인 목업 5행 — 파일 도메인명 건수N5 ≠ 분류+타입+길이면 D-NAMERULE, [제안 적용]으로 수량N5 · QTY_N5 → [되돌리기]로 건수N5 · 앞 약어 · D-NAMERULE 복원', async ({ page, accountAuth, baseURL }) => {
  await login(page, accountAuth, 'tmodin');
  // 자료는 업로드 파일로만(DB 직접 쓰기 없음). 도메인 파일 양식에는 영문약어명 열이 없어 약어는 적힌 이름의 분류 단어(건수)로 짓는다 — 공통 시드 건수 = NOCS(목업 CNT_N5 자리)
  const id = await toReview(page, '도메인', '도메인5행.xlsx', await smallXlsx(headerOf('domain', ['dg', 'type', 'len', 'desc', 'name']), [['수량', 'N', '5', '5자리 건수', '건수N5']], '도메인'));
  const c = await apiLogin(baseURL!, 'tmodin');
  const one = async () => (await getRows(c, id)).find((r) => r.r === 2)! as unknown as { st: string; rule: string | null; why: string; values: Record<string, string> };
  // 첫 판정 — 파일 이름을 덮어쓰지 않는다(목업 412: ‘도메인명 ‘건수N5’ ≠ 분류+타입+길이 ‘수량N5’’)
  await expect(badge(page, 2)).toHaveText('오류');
  // 이름 칸(오류 칸 — 접근 가능한 이름은 aria-label이라 표시 텍스트로 본다, ReviewStep 오류 칸 data-f)
  const nameCell = rowAt(page, 2).locator('td[data-f="name"]');
  await expect(nameCell).toHaveText('건수N5');
  const f0 = await one();
  expect([f0.values.name, f0.st, f0.rule, f0.why]).toEqual(['건수N5', 'err', 'D-NAMERULE', "도메인명 '건수N5' ≠ 분류+타입+길이 '수량N5'"]);
  // 첫 약어 = 적힌 이름의 분류 단어(공통 시드 건수 = NOCS) + _N5
  expect(f0.values.abbr).toBe('NOCS_N5');
  // 행 상세 수정 제안 → [제안 적용]
  await rowAt(page, 2).click();
  await page.locator('#pn-row #apply-fix').click();
  await expect(toastWith(page, /^2행을 보정했습니다 — /)).toBeVisible();
  await expect(rowAt(page, 2).locator('td').filter({ hasText: '수량N5' }).first()).toBeVisible();
  const f1 = await one();
  expect([f1.values.name, f1.values.abbr]).toEqual(['수량N5', 'QTY_N5']);
  // 도구 줄 [되돌리기] — 제안 적용 전 이름 · 약어 · 판정으로
  await page.locator('#undo-btn').click();
  await expect(toastWith(page, /되돌렸습니다 — 2행 수정 제안 적용/)).toBeVisible();
  await expect(nameCell).toHaveText('건수N5');
  await expect(badge(page, 2)).toHaveText('오류');
  const f2 = await one();
  await c.dispose();
  expect([f2.values.name, f2.values.abbr, f2.st, f2.rule]).toEqual(['건수N5', 'NOCS_N5', 'err', 'D-NAMERULE']);
});

test('[BH-excel-import-076] 용어 — 용어명을 고쳐 미등록 단어가 생기면 다시 분해해 오류 T-UNKWORD ‘미등록 단어: {단어명} — 단어부터 등록하세요’(처음부터 미등록인 행과 같은 사유)', async ({ page, accountAuth, baseURL }) => {
  await login(page, accountAuth, 'tmodin');
  // 공백이 든 이름(T-SPACE — 이름 칸 오류)으로 시작해 이름을 고친다. 3행 = 처음부터 같은 이름(비교 기준)
  const unk = `${W.same.name}없는말쀍`;
  const orig = `${W.same.name} ${W.chg.name}`;
  const id = await toReview(page, '용어', '용어고침.xlsx', await smallXlsx(TERM_HEAD, [[orig, '여부C1', '이름 고칠 용어'], [unk, '여부C1', '처음부터 미등록']], '용어'));
  await expect(badge(page, 2)).toHaveText('오류');
  await expect(badge(page, 3)).toHaveText('오류');
  // 처음 판정 — 미등록 단어명이 사유에 있다(쀍이 든 조각)
  await expect(why(page, 3)).toContainText('T-UNKWORD');
  // soft — 실패해도 시험은 실패로 끝나고, 아래 이름 고친 재판정까지 확인한다
  await expect.soft(why(page, 3)).toContainText(/미등록 단어: [^—]*쀍[^—]* — 단어부터 등록하세요/);
  const first = (await why(page, 3).innerText()).trim();
  expect(first.startsWith('T-UNKWORD '), `3행 사유 ‘${first}’`).toBe(true);
  const firstMsg = first.slice('T-UNKWORD '.length);
  // 이름을 고친 재판정 — 같은 이름이면 같은 사유(미등록 단어명 포함).
  // 목업 E-08(excel-import.html commitCell): 다시 분해한 결과가 같은 칸(용어명) 오류면 저장하지 않고 칸 메시지 · 칸 표시로 사유를 보인다(F-1395 — 행 사유 열은 그대로)
  // 저장 요청(미리보기가 아닌 POST fixes)이 하나라도 나가면 잡는다(TP4G6Q-01)
  const saves: string[] = [];
  page.on('request', (q) => {
    if (q.method() !== 'POST' || !/\/api\/v1\/dict-batches\/[^/]+\/fixes$/.test(new URL(q.url()).pathname)) return;
    const b = (q.postDataJSON() ?? {}) as { preview?: boolean; source?: string };
    if (b.preview !== true) saves.push(`source=${b.source} ${q.postData() ?? ''}`);
  });
  const [pre] = await Promise.all([
    // 칸 보정 미리보기만(행을 고르면 나가는 ‘수정 제안’ 미리보기 source=suggest는 제외)
    page.waitForResponse((r) => /\/api\/v1\/dict-batches\/[^/]+\/fixes$/.test(new URL(r.url()).pathname) && r.request().method() === 'POST' && (r.request().postDataJSON() as { source?: string }).source === 'cell'),
    fixCell(page, 2, 'name', unk),
  ]);
  expect(pre.status()).toBe(200);
  const preBody = pre.request().postDataJSON() as { preview?: boolean };
  expect(preBody.preview, '다시 분해는 미리보기(저장 없음) 판정').toBe(true);
  const sim = ((await pre.json()) as { rows: { n: number; st: string; rule: string | null; why: string; bad?: string }[] }).rows[0]!;
  // 서버 재판정 = 오류 T-UNKWORD · 용어명 칸 · 처음부터 미등록인 3행과 같은 사유
  expect([sim.st, sim.rule, sim.bad, sim.why]).toEqual(['err', 'T-UNKWORD', 'name', firstMsg]);
  expect(sim.why).toMatch(/미등록 단어: [^—]*쀍[^—]* — 단어부터 등록하세요/);
  // 화면 — 칸 메시지(role=alert)와 고친 칸(입력 값 확인 안 됨)에 같은 사유
  await expect(page.locator('#cellmsg')).toBeVisible();
  await expect(page.locator('#cellmsg')).toHaveText(`2행 용어명 ‘${unk}’ — ${firstMsg}. 저장하지 않았습니다 · 고친 뒤 Enter, 파일 값으로 되돌리려면 Esc`);
  const bad = rowAt(page, 2).locator('td[data-f="name"]');
  await expect(bad).toHaveAttribute('aria-invalid', 'true');
  await expect(bad).toHaveAttribute('title', firstMsg);
  await expect(bad).toHaveText(unk);
  // 저장하지 않았다 — 저장 요청이 없고, 서버에서 2행을 다시 읽으면 원래 용어명 · 처음 판정(T-SPACE 오류) 그대로(목업 E-08 · D-094 §6)
  const c = await apiLogin(baseURL!, 'tmodin');
  const row2 = (await getRows(c, id)).find((r) => r.r === 2) as unknown as { st: string; rule: string | null; values: Record<string, string> } | undefined;
  await c.dispose();
  expect(saves, '용어명 칸 오류 뒤 저장(미리보기 아님) POST fixes').toEqual([]);
  expect(row2, '서버 2행').toBeDefined();
  expect([row2!.values.name, row2!.st]).toEqual([orig, 'err']);
  expect(row2!.values.name).not.toBe(unk);
});

test('[BH-excel-import-076] 용어 — 용어명을 고치면 다시 분해해 약어를 다시 계산, 구성 단어가 다른 신청에서 승인 전이면 ‘선행 승인 필요’ 보류(‘단어 ‘{단어}’ 승인 후 재검증({신청})’)', async ({ page, accountAuth }) => {
  await login(page, accountAuth, 'tmodin');
  await toReview(page, '용어', '용어고침2.xlsx', await smallXlsx(TERM_HEAD, [[`${W.same.name} ${W.chg.name}`, '여부C1', '이름 고칠 용어']], '용어'));
  await expect(badge(page, 2)).toHaveText('오류');
  await fixCell(page, 2, 'name', `${W.pend.name}${W.same.name}`);
  await expect(badge(page, 2)).toHaveText('선행 승인 필요');
  await expect(why(page, 2)).toContainText(`단어 ‘${W.pend.name}’ 승인 후 재검증(${seed.pendDoc.id})`);
  // 다시 분해해 약어도 다시 계산된다
  await expect(await colCell(page, 2, '약어')).toContainText(`${W.pend.abbr}_${W.same.abbr}`);
});

test('[BH-excel-import-077] 행 판정 — 결재 재검사가 막을 행은 오류(실제 사유 · 규칙), 같은 항목을 다른 신청이 바꾸는 중이면 ‘다른 내용 결재 중’, 경고는 사유 끝 표시, 사전과 같으면 ‘동일’ — 고친 뒤에도 같은 규칙', async ({ page, accountAuth }) => {
  await login(page, accountAuth, 'tmodin');
  await toReview(
    page,
    '단어',
    '판정.xlsx',
    await smallXlsx(WORD_HEAD, [
      [`${M}판정겹침`, W.same.abbr, 'dup word', '약어 겹침'],
      [W.wait.name, W.wait.abbr, `${W.wait.abbr} word`, '파일에서 다르게 고친 설명 판정'],
      [W.same.name, W.same.abbr, `${W.same.abbr} word`, W.same.description],
    ]),
  );
  // 막을 행 — 신규로 보이지 않고 실제 사유 · 규칙
  await expect(badge(page, 2)).toHaveText('오류');
  await expect(why(page, 2)).toContainText('W-DUPABBR');
  await expect(badge(page, 3)).toHaveText('다른 내용 결재 중');
  await expect(why(page, 3)).toContainText(`${seed.waitDoc.id} 진행 중(같은 항목의 다른 변경) — 고친 값 보류`);
  await expect(badge(page, 4)).toHaveText('동일');
  // 고치기 뒤(자동 재판정) — 비슷한 약어(경고)면 신규 + 사유 끝 ‘경고 있음(신청 시 확인)’
  await fixCell(page, 2, 'abbr', `${W.same.abbr}X`);
  await expect(badge(page, 2)).toHaveText('신규');
  await expect(why(page, 2)).toContainText(/경고 있음\(신청 시 확인\)$/);
  // 같은 항목 · 동일 행은 고친 뒤 재판정에도 그대로
  await expect(badge(page, 3)).toHaveText('다른 내용 결재 중');
  await expect(badge(page, 4)).toHaveText('동일');
});

test('[BH-excel-import-078] 코드값 행 판정 — 길이가 다르면 CV-LEN, 같은 코드 안 중복이면 CV-DUP, 사전에 있으면 동일/변경, 없으면 신규', async ({ page, accountAuth }) => {
  await login(page, accountAuth, 'tmodin');
  await toReview(
    page,
    '코드',
    '코드판정.xlsx',
    await smallXlsx(
      headerOf('code', ['grp', 'v', 'nm', 'ord']),
      [
        [CODE.name, '01', '접수', '1'],
        [CODE.name, '02', '처리됨', '2'],
        [CODE.name, '03', '보류', '3'],
        [CODE.name, '004', '길이', '4'],
        [CODE.name, '03', '중복', '5'],
      ],
      '코드',
    ),
  );
  await expect(badge(page, 2)).toHaveText('동일');
  await expect(badge(page, 3)).toHaveText('변경');
  await expect(badge(page, 4)).toHaveText('신규');
  await expect(badge(page, 5)).toHaveText('오류');
  await expect(why(page, 5)).toContainText(`CV-LEN 코드값 '004'는 3자리 — 도메인 ${CODE.dom}은 2자리`);
  await expect(badge(page, 6)).toHaveText('오류');
  await expect(why(page, 6)).toContainText("CV-DUP 코드값 '03'가 4행(보류)에도 있음 — 한 코드 안에서 한 번만");
});

/* ───────────── 5단계 행 상세 · 기준 보기 ───────────── */

test('[BH-excel-import-085] 행 상세 · 검수 기준 오류의 ‘기준 보기 · vN’ — rules?k={종류}&f={칸}로 그 규칙을 연 채, T-ABBR는 &sec=naming(명명 규칙 절)', async ({ page, accountAuth, baseURL }) => {
  await login(page, accountAuth, 'tmodin');
  // P-CHARS(단어 영문약어명 — 전각 글자)
  const wide = (v: string) => [...v].map((c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0)).join('');
  await toReview(page, '단어', '기준보기.xlsx', await smallXlsx(WORD_HEAD, [[`${M}기준팔`, wide('WPKA'), 'ref word', '전각 약어']]));
  await rowAt(page, 2).click();
  const pn = page.locator('#pn-row');
  await expect(pn.locator('#pn-err')).toContainText('P-CHARS');
  const link = pn.getByRole('link', { name: /^기준 보기 · v\d+$/ });
  await expect(link).toHaveAttribute('href', '/rules?k=word&f=abbr');
  await link.click();
  await expect(page).toHaveURL((u) => u.pathname === '/rules' && u.searchParams.get('k') === 'word' && u.searchParams.get('f') === 'abbr');
  const row = page.locator('#row-word-abbr');
  await expect(row).toHaveClass(/\bhl\b/);
  await expect(row).toBeInViewport();

  // T-ABBR — 저장된 기관 용어의 약어가 지금 단어 약어 조합과 다르게 된 경우(구성 단어 약어를 바꿈)
  const w1 = { name: `${M}기준앞`, abbr: 'ZQPA' };
  const w2 = { name: `${M}기준뒤`, abbr: 'ZQPB' };
  const term = `${w1.name}${w2.name}`;
  await requestDict(baseURL!, 'T-ABBR 단어', [
    { key: 'a', kind: 'word', op: 'add', name: w1.name, abbr: w1.abbr },
    { key: 'b', kind: 'word', op: 'add', name: w2.name, abbr: w2.abbr },
  ]);
  await requestDict(baseURL!, 'T-ABBR 용어', [{ key: 't', kind: 'term', op: 'add', name: term, abbr: `${w1.abbr}_${w2.abbr}`, dom: '여부C1', parts: [w1.name, w2.name] }]);
  const c = await apiLogin(baseURL!, 'tmodin');
  const found = (await ok<{ items: Array<{ id: string; kind: string; name: string; ver: number; abbr: string }> }>(await c.get(`/api/v1/dictionary/search?q=${encodeURIComponent(w1.name)}`), '단어 찾기')).items;
  const hit = found.find((x) => x.kind === 'word' && x.name === w1.name)!;
  const tHit = found.find((x) => x.kind === 'term' && x.name === term)!;
  expect(tHit, '반영된 기관 용어').toBeTruthy();
  await c.dispose();
  await requestDict(baseURL!, 'T-ABBR 단어 약어 바꿈', [{ key: 'c', kind: 'word', op: 'change', name: w1.name, abbr: w1.abbr, itemId: hit.id, itemVer: hit.ver, after: { abbr: 'ZQPC' } }]);
  // 사전에 있는 그 용어를 [편집용 엑셀](숨김 열 항목 ID · 버전 · 기준본)로 받아 그대로 올린다 — 이름이 같아 다시 나누지 않고 저장된 약어를 지금 조합과 견준다
  await page.goto(`/dictionary?q=${encodeURIComponent(term)}&kind=term`);
  await page.locator('#b-dl').click();
  const [d] = await Promise.all([page.waitForEvent('download'), page.locator('#dl-menu [data-dl="filter"]').click()]);
  const buf = await bytes(d);
  const sheet = (await readXlsx(buf))['용어']!;
  const head = sheet[0]!;
  const line = sheet.find((x) => x[head.indexOf('항목 ID')] === tHit.id);
  expect(line, '받은 파일에 그 용어').toBeTruthy();
  // 설명만 고쳐(변경 행) 올린다 — 변경 신청은 결재 재검사와 같은 검사로 저장된 약어를 지금 단어 약어 조합과 견준다
  const edited = line!.map((v, i) => (head[i] === '설명' ? '조합 다름 — 설명 고침' : v));
  await toReview(page, '용어', '기준조합.xlsx', await smallXlsx(head, [edited], '용어'));
  await rowAt(page, 2).click();
  await expect(pn.locator('#pn-err')).toContainText('T-ABBR');
  const link2 = pn.getByRole('link', { name: /^기준 보기 · v\d+$/ });
  await expect(link2).toHaveAttribute('href', /^\/rules\?k=term&f=.*&sec=naming$/);
  await link2.click();
  await expect(page).toHaveURL((u) => u.pathname === '/rules' && u.searchParams.get('k') === 'term' && u.searchParams.get('sec') === 'naming');
  const sec = page.locator('#sec-naming');
  await expect(sec).toHaveClass(/\bhl\b/);
  await expect(sec).toBeInViewport();
});

/* ───────────── 항목 ID 단추 · 결재 재검사 막힘(T-P4-002b 수정 1 — TP4002b-04) ───────────── */

test('[BH-excel-import-087] 행 상세 · X-DUPID — [ID 지우고 새 항목으로] → 항목 ID를 지우고 새 항목으로 다시 판정, 토스트 ‘{행}행을 새 항목으로 바꿨습니다 — {판정}’, 짝 행은 같은 ID 겹침이 풀린다', async ({ page, accountAuth, baseURL }) => {
  // 편집용 내려받기(서명된 항목 ID) → 한 행을 복사해 이름 · 약어만 바꾼다(행 복사 — 같은 항목 ID 두 행)
  const c = await apiLogin(baseURL!, 'tmodin');
  const ex = await c.post('/api/v1/dict-exports', { data: { kind: 'word', scope: 'org' } });
  expect(ex.status(), ex.ok() ? '' : await ex.text()).toBe(200);
  const sheet = (await readXlsx(await ex.body()))['단어']!;
  const head = sheet[0]!;
  const [nameCol, abbrCol] = headerOf('word', ['name', 'abbr']).map((l) => head.indexOf(l));
  const orig = sheet.find((r) => r[nameCol!] === W.same.name)!;
  const copy = [...orig];
  copy[nameCol!] = `${M}복사새`;
  copy[abbrCol!] = 'ZQCPN';
  const b = await readyBatch(c, 'word', '행복사.xlsx', await smallXlsx(head, [orig, copy]));
  expect(b.counts?.err, JSON.stringify(b.counts)).toBe(2);
  await login(page, accountAuth, 'tmodin');
  await page.goto(`/excel-import?resume=${b.id}`);
  await expect(badge(page, 3)).toHaveText('오류');
  await rowAt(page, 3).click();
  const pn = page.locator('#pn-row');
  const btn = pn.locator('#as-new');
  await expect(btn).toHaveText('ID 지우고 새 항목으로');
  await btn.click();
  await expect(toastWith(page, /^3행을 새 항목으로 바꿨습니다 — 통과 · 신규/)).toBeVisible();
  await expect(badge(page, 3)).toHaveText('신규');
  // 짝 행(원본 — 사전과 같은 값)은 같은 ID 겹침이 풀려 ‘동일’
  await expect(badge(page, 2)).toHaveText('동일');
  // 새 항목 의도는 저장된다 — 다시 열어도 항목 ID 없음 · 신규
  const rows = await getRows(c, b.id);
  await c.dispose();
  expect(rows.find((r) => r.r === 3)).toMatchObject({ itemId: null, st: 'new' });
  await page.reload();
  await expect(badge(page, 3)).toHaveText('신규');
});

test('[BH-excel-import-088] 행 상세 · X-NAMEDUP(사전에 같은 이름) — [기존 항목({ID}) 변경으로] → 그 항목 변경으로 다시 판정, 토스트 ‘{행}행을 기존 항목 변경으로 바꿨습니다 — {판정}’', async ({ page, accountAuth }) => {
  await login(page, accountAuth, 'tmodin');
  await toReview(page, '단어', '같은이름.xlsx', await smallXlsx(headerOf('word', ['name', 'abbr', 'eng', 'desc']), [[W.same.name, 'ZQSMX', 'same name', '파일의 새 설명']]));
  await expect(badge(page, 2)).toHaveText('오류');
  await expect(why(page, 2)).toContainText(`같은 이름이 사전에 있음(${seed.found.same.id})`);
  await rowAt(page, 2).click();
  const btn = page.locator('#pn-row #as-chg');
  await expect(btn).toHaveText(`기존 항목(${seed.found.same.id}) 변경으로`);
  await btn.click();
  await expect(toastWith(page, /^2행을 기존 항목 변경으로 바꿨습니다 — 통과 · 변경/)).toBeVisible();
  await expect(badge(page, 2)).toHaveText('변경');
});

test('[BH-excel-import-123] 신청 — 결재 재검사에서 막힐 항목이 있으면 신청하지 않고 그 행을 오류로 돌려 5단계 오류 필터로 열고 토스트, 한 행을 고치면 짝 행도 다시 판정돼 바로 신청된다', async ({ page, accountAuth, baseURL }) => {
  await login(page, accountAuth, 'tmodin');
  const id = await toReview(page, '단어', '재검사.xlsx', await smallXlsx(headerOf('word', ['name', 'abbr', 'eng', 'desc']), [[`${M}재검가`, 'ZQRCK', 'recheck a', ''], [`${M}재검나`, 'ZQRCK', 'recheck b', '']]));
  await expect(badge(page, 2)).toHaveText('신규');
  await expect(badge(page, 3)).toHaveText('신규');
  await page.locator('#next').click();
  await expect(step(page)).toContainText('신청');
  await page.locator('#why6').fill('재검사 막힘 확인');
  if (await page.locator('#ack6').isVisible()) await page.locator('#ack6').check();
  await expect(page.locator('#next')).toHaveText('2건 신청');
  await page.locator('#next').click();
  // 행 사양 그대로(TP4002b-R04 · D-094 §6 · excel-import.json BH-excel-import-123): 건수 — {이름}: {문제} … 그 m행을 오류로 돌려 결과 검토를 열었습니다. 고친 뒤 신청하세요
  //   {문제} = 결재 재검사의 약어 중복 문구 그대로 — 각 항목에 상대 항목 이름(rules checkItem ‘약어 {약어}를 '{상대}'가 씀’). 느슨한 패턴 없이 전체 문장을 단언한다(TP4002b-R04)
  const dupWhy = (other: string) => `약어 ZQRCK를 '${M}${other}'가 씀`;
  const recheckToast = `결재 재검사에서 막힐 항목이 2건 있습니다 — ${M}재검가: ${dupWhy('재검나')} · ${M}재검나: ${dupWhy('재검가')}. 그 2행을 오류로 돌려 결과 검토를 열었습니다. 고친 뒤 신청하세요`;
  await expect(toastWith(page, recheckToast)).toBeVisible({ timeout: 30_000 });
  await expect(toastWith(page, recheckToast).locator('.tx')).toHaveText(recheckToast);
  await expect(step(page)).toContainText('결과 검토');
  await expect(chip(page, 'err')).toHaveAttribute('aria-pressed', 'true');
  await expect(badge(page, 2)).toHaveText('오류');
  await expect(badge(page, 3)).toHaveText('오류');
  await expect(why(page, 2)).toContainText(dupWhy('재검나'));
  await expect(why(page, 3)).toContainText(dupWhy('재검가'));
  // 한 행의 약어를 고치면 짝 행도 함께 다시 판정 — 둘 다 신규
  await fixCell(page, 3, 'abbr', 'ZQRCL');
  const c = await apiLogin(baseURL!, 'tmodin');
  await expect.poll(async () => (await getRows(c, id)).map((r) => r.st), { timeout: 15_000 }).toEqual(['new', 'new']);
  await c.dispose();
  await submit6(page, 2, '고친 뒤 신청');
});
