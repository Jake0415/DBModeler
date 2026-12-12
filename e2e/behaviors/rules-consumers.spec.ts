// 저장된 검수 기준을 따르는 화면 E2E(T-P3-304 잇기) — 사전 엑셀 일괄 · 결재 재검사 · 사전 신청 · 직접 등록.
// - 실제 API · 실제 worker(영향 작업 · 엑셀 읽기) · 실제 DB. 자료는 API · 화면으로만 만든다(DB 직접 넣기 없음). 파일 시작 · 끝에 DB를 시드에서 다시 만든다.
// - 근거: docs/ux/31-inspection-policy-v2.md §5 — 검사 탭 · 승인 재검사는 최신 기준, 신청 때 판을 함께 보인다.
import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { approveAll, readyBatch, rowAt, submitApi } from '../fixtures/dict-batch-data';
import { WORD_HEAD, headerOf, smallXlsx } from '../fixtures/dict-batch-xlsx';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { apiLogin, gotoIdle, ok, pageAs, requestDict, search, toastWith } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { approveInPanel, openDoc } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial' });
let worker: ChildProcess | null = null;
// afterAll은 등록 순서대로 — worker 끄기가 DB 되돌리기보다 먼저
test.afterAll('worker 끄기', () => {
  stopImportWorker(worker);
  worker = null;
});
resetScenarioBeforeAll();
test.beforeAll('worker', async () => {
  test.setTimeout(240_000);
  worker = await startImportWorker();
});
test.beforeEach(() => test.setTimeout(180_000));

const BASE = `http://localhost:${process.env.WEB_PORT || 5173}`;
interface Body {
  fields: { word: { abbr: { max: number | null } }; domain: { name: { special: string[] | 'all' } } };
  naming: { scaleSep: string };
}
interface Policy { ver: number; body: Body }
const api: Record<string, APIRequestContext> = {};
const as = async (id: string) => (api[id] ??= await apiLogin(BASE, id));
const pages = new Map<string, Page>();
const pg = async (browser: Browser, id: string) => {
  if (!pages.has(id)) pages.set(id, await pageAs(browser, BASE, id));
  return pages.get(id)!;
};
/** DA가 검수 기준을 저장(바뀔 때만) — 영향 작업이 끝난 뒤 PUT. 지금 판 번호를 돌려준다 */
async function saveRules(fn: (b: Body) => void): Promise<number> {
  const c = await as('tda');
  const cur = await ok<Policy>(await c.get('/api/v1/rule-policy'), '검수 기준');
  const body = structuredClone(cur.body);
  fn(body);
  // 앞 시험이 이미 저장한 기준이면 다시 저장하지 않는다 — 서버는 같은 본문을 409(same)로 거절한다
  if (isDeepStrictEqual(body, cur.body)) return cur.ver;
  let imp = await ok<{ id: string; state: string }>(await c.post('/api/v1/rule-policy/impacts', { headers: { 'Idempotency-Key': randomUUID() }, data: { body } }), '영향 시작');
  for (let i = 0; i < 60 && imp.state !== 'done'; i++) {
    expect(imp.state, '영향 작업').not.toBe('failed');
    await new Promise((r) => setTimeout(r, 1_000));
    imp = await ok(await c.get(`/api/v1/rule-policy/impacts/${imp.id}`), '영향');
  }
  return (await ok<{ policy: Policy }>(await c.put('/api/v1/rule-policy', { headers: { 'If-Match': String(cur.ver) }, data: { body, impactId: imp.id, ack: true } }), '저장')).policy.ver;
}
const DOM_HEAD = headerOf('domain', ['dg', 'type', 'len', 'scale', 'name', 'desc']);

test('승인은 최신 검수 기준으로 다시 판정한다 — 검사 결과 탭 · 재검사 실패에 신청 시점 · 현재 판', async ({ browser }) => {
  const doc = await requestDict(BASE, '기준이 바뀔 신청', [{ key: 'w', kind: 'word', op: 'add', name: '삼공사기준', abbr: 'ZQXWVK', after: { eng: 'policy word', description: '검수 기준이 바뀌기 전에 낸 단어' } }], 'none');
  const ver = await saveRules((b) => (b.fields.word.abbr.max = 5));
  expect(ver).toBe(4);
  const p = await pg(browser, 'tda');
  const pn = await openDoc(p, doc.id);
  await pn.getByRole('tab', { name: '검사 결과' }).click();
  await expect(pn).toContainText('검수 기준: 신청 시점 v3 · 현재 v4. 신청 뒤 기준이 바뀌어 현재 기준으로 다시 검사합니다');
  await expect(pn.getByRole('link', { name: '무엇이 바뀌었나' })).toHaveAttribute('href', '/rules?from=3');
  await expect(pn).toContainText('5자');
  // 신청할 때는 맞았지만 지금 기준으로는 막힌다 — 승인하지 않는다
  const res = await approveInPanel(p, doc.id);
  expect(res.status()).toBe(409);
  await expect(toastWith(p, /재검사 실패 1건\(검수 기준 신청 시점 v3 · 현재 v4\)\. 사전에 반영하지 않았습니다/)).toBeVisible();
  expect((await ok<{ step: string }>(await (await as('tda')).get(`/api/v1/approvals/${doc.id}`), '문서')).step).toBe('da');
});

test('사전 신청 · 직접 등록이 저장된 기준을 따른다', async ({ browser }) => {
  // 도메인명이 ‘_’를 허용하지 않으면 설정 충돌이라 저장되지 않는다(F-1186) — 함께 허용한다(쉼표는 옛 이름 때문에 둔다)
  await saveRules((b) => {
    b.naming.scaleSep = '_';
    b.fields.domain.name.special = [',', '_'];
  });
  const p = await pg(browser, 'tmod');
  await gotoIdle(p, '/dictionary?all=1&req=word');
  await expect(p.locator('#wd-lim')).toHaveText('5자 이내 · 영문 대문자 · 숫자');
  await gotoIdle(p, '/dictionary?all=1&req=domain');
  await p.locator('#dm-grp').selectOption({ label: '금액' });
  await p.locator('#dm-type').selectOption('N');
  await p.locator('#dm-len').fill('17');
  await p.locator('#dm-sc').fill('3');
  await expect(p.locator('#dm-name')).toHaveText(/N17_3$/);
  await gotoIdle(p, '/dict-grid');
  await p.locator('#ktabs [data-k="word"]').click(); // 첫 탭은 도메인분류(목업 fresh — F-1325) → 단어 탭으로
  await p.getByLabel('단어명 1행').fill('삼공사표');
  await p.getByLabel('영문약어명 1행').fill('ZQXWVK');
  await expect(p.locator('#gb tr.mrow .msg.er')).toContainText('5자');
});

test('사전 엑셀 도메인 — 이름의 소수점 기호가 저장된 기준을 따라 저장 · 반영된다', async ({ browser }) => {
  // 도메인명이 허용하는 기호에도 ‘_’를 더한다(쉼표는 옛 이름 때문에 둔다)
  await saveRules((b) => (b.fields.domain.name.special = [',', '_']));
  const p = await pg(browser, 'tmodin');
  const c = await as('tmodin');
  const file = await smallXlsx(DOM_HEAD, [
    ['금액', 'N', 17, 3, '금액N17,3', '파일에는 옛 기호로 적은 도메인'],
    ['금액', 'N', 16, 4, '', '이름을 비운 도메인'],
  ], '도메인');
  const b = await readyBatch(c, 'domain', '기호.xlsx', file);
  await p.goto(`/excel-import?resume=${b.id}`);
  for (const [r, name] of [[2, '금액N17_3'], [3, '금액N16_4']] as const) {
    await expect(rowAt(p, r).locator('.st .badge')).toHaveText('신규');
    await expect(rowAt(p, r)).toContainText(name);
  }
  // 이름은 계산 칸 — 이름을 보내면 건너뛰고, 구성 칸을 지금 값 그대로 보내면 다시 판정하며 저장된 기준으로 이름을 계산한다(화면 [제안 적용]이 보내는 본문)
  const fix = async (values: Record<string, string>) => {
    const at = (await ok<{ batch: { rev: number } }>(await c.get(`/api/v1/dict-batches/${b.id}`), '묶음')).batch.rev;
    return ok<{ rows: Array<{ n: number; st: string; values: Record<string, string> }>; skipped: unknown[] }>(
      await c.post(`/api/v1/dict-batches/${b.id}/fixes`, { headers: { 'If-Match': String(at) }, data: { source: 'suggest', edits: [{ n: 1, values }] } }), '고치기');
  };
  expect((await fix({ name: '금액N17,3' })).skipped).toHaveLength(1);
  const done = await fix({ dg: '금액' });
  expect(done.skipped).toHaveLength(0);
  expect(done.rows[0]).toMatchObject({ n: 1, st: 'new', values: { name: '금액N17_3' } });
  expect((await fix({ len: '15' })).rows[0]).toMatchObject({ st: 'new', values: { name: '금액N15_3' } });
  await p.reload();
  await expect(rowAt(p, 2)).toContainText('금액N15_3');
  // 신청 · 반영까지
  await approveAll(BASE, await submitApi(c, b.id, '소수점 기호 시험'));
  const names = (await search(BASE, '금액N1', '&kind=domain')).map((x) => x.name);
  expect(names).toEqual(expect.arrayContaining(['금액N15_3', '금액N16_4']));
});

test('사전 엑셀 — 검증한 뒤 검수 기준이 바뀌면 한 행 고치기 대신 [다시 검증]', async ({ browser }) => {
  const p = await pg(browser, 'tmodin');
  const c = await as('tmodin');
  const file = await smallXlsx(WORD_HEAD, [
    ['삼공사엑셀가', 'ZQXWJ', 'first word', '다섯 자라 지금은 통과'],
    ['삼공사엑셀나', 'zqxwp', 'second word', '소문자라 오류'],
  ]);
  const b = await readyBatch(c, 'word', '기준바뀜.xlsx', file);
  await p.goto(`/excel-import?resume=${b.id}`);
  await expect(rowAt(p, 2).locator('.st .badge')).toHaveText('신규');
  await expect(p.locator('#stale-banner')).toHaveCount(0);
  const ver = await saveRules((x) => (x.fields.word.abbr.max = 4));
  const td = rowAt(p, 3).locator('td[data-f="abbr"]');
  await td.fill('ZQXP');
  await td.press('Enter');
  await expect(toastWith(p, `검증한 뒤 검수 기준이 v${ver - 1} → v${ver}로 바뀌었습니다 — [다시 검증]한 뒤 고치세요`)).toBeVisible();
  await expect(p.locator('#stale-banner')).toContainText(`검수 기준이 v${ver - 1} → v${ver}로 바뀌었습니다`);
  await p.locator('#revalidate').click();
  await expect(toastWith(p, '현재 기준으로 다시 검증했습니다 — 고친 값은 유지')).toBeVisible({ timeout: 60_000 });
  await expect(p.locator('#stale-banner')).toHaveCount(0);
  // 새 기준(4자)으로 다시 판정됐고, 이제는 고칠 수 있다
  await expect(rowAt(p, 2).locator('.st .badge')).toHaveText('오류');
  await rowAt(p, 3).locator('td[data-f="abbr"]').fill('ZQXP');
  await rowAt(p, 3).locator('td[data-f="abbr"]').press('Enter');
  await expect(rowAt(p, 3).locator('.st .badge')).toHaveText('신규');
});
