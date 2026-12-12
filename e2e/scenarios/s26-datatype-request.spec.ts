// S-26 데이터 타입 요청(T-P3-405, 역할 시나리오): 모델러가 모델에서 타입 요청 → 담당 DA가 알림을 보고 등록 · 거절 → 요청자 알림 → 모델 속성에 쓰고 저장 → DDL 미리보기
// 계정: tmod(모델러 · 통합ERP) → tda(통합ERP 담당 DA). 거부: tview(조회만) · tmod(등록 권한 없음 · 담당 밖 시스템) · tda2(담당 밖 DA).
// 기대 근거: 목업 model.html 1070 ~ 1072(도메인 칸 목록 · 타입 안내) · 1102 ~ 1104(고르기 · 길이) · datatypes.html(요청 · 처리) · docs/impl/decisions/D-110 ·
//   권한표 packages/rules PERMS type.add = da · type.request = modeler(담당 시스템), R-27(요청 처리는 그 시스템의 담당 DA만).
// 데이터: 시스템 · 영역은 tadm이 API로, 모델은 tmod가 collab 원자 연산으로(g6b04와 같은 방식 — DB 직접 쓰기 없음). 요청 · 처리 · 타입 고르기는 화면으로만.
//   type-requests API는 확인(GET)과 거부 경로에만 쓴다.
import { randomUUID } from 'node:crypto';
import type { ChildProcess } from 'node:child_process';
import { expect, test, type APIResponse, type Page } from '@playwright/test';
import { addEntity, addView, liveItems, transactAtomic } from '../../packages/model-doc/src/index';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { apiLogin, gotoIdle, makeSystem, ok, pageAs, toastWith } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { CollabClient, sidOf, stopCollab, waitUntil, type CollabHandle } from './collab-server';
import { collabEnvProblem, startFixedCollab } from './support';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });

let collab: CollabHandle | null = null;
let worker: ChildProcess | null = null;
// afterAll은 등록 순서대로 — 서버를 끈 뒤 DB 복원
test.afterAll('collab · worker 끄기', async () => {
  try {
    const h = collab;
    collab = null;
    await stopCollab(h);
  } finally {
    stopImportWorker(worker);
    worker = null;
  }
});
resetScenarioBeforeAll();

const LIVE = { timeout: 20_000 };
const GOOD = { phys: 'NVARCHAR2', why: '다국어 이름 보관', ab: 'WV', name: '국가 문자' };
const BAD = { phys: 'BFILE', why: '외부 파일 연결', reject: '대용량 이진은 기존 타입으로 충분합니다' };

interface Req { id: string; rev: number; phys: string; state: string; rejectWhy: string | null }
const reqsOf = async (p: Page): Promise<{ items: Req[]; total: number }> => {
  const r = await p.request.get('/api/v1/type-requests');
  expect(r.status(), '타입 요청 목록(확인용 GET)').toBe(200);
  return (await r.json()) as { items: Req[]; total: number };
};
const notiTitles = async (p: Page): Promise<string[]> => {
  const r = await p.request.get('/api/v1/notifications?limit=50');
  expect(r.status()).toBe(200);
  return ((await r.json()) as { items: Array<{ title: string }> }).items.map((x) => x.title).filter((t) => t.startsWith('타입 추가 요청'));
};
const bell = (p: Page) => p.getByRole('dialog', { name: '알림', exact: true });
const noti = (p: Page, text: string) => bell(p).locator('.ni').filter({ hasText: text });
const det = (p: Page) => p.locator('.ag-det');
const option = (p: Page, ab: string) => det(p).locator(`#ag-dom option[value="@${ab}"]`);
const reqRow = (p: Page, phys: string) => p.locator('#rq-rows tr').filter({ hasText: phys });
async function expect403(r: APIResponse, what: string, code?: string): Promise<void> {
  const body = await r.text();
  expect(r.status(), `${what} — ${body.slice(0, 200)}`).toBe(403);
  if (code) expect((JSON.parse(body) as { code?: string }).code, what).toBe(code);
}

test.describe.serial('S-26 데이터 타입 요청 → 등록 · 거절 → 모델 → DDL', () => {
  test.setTimeout(120_000);
  let mod: Page, da: Page, da2: Page, view: Page;
  let area = '', ver = 0;
  const id: Record<string, string> = {};

  test.beforeAll('준비 — 시스템 · 영역 · 모델 · 계정 로그인', async ({ browser, baseURL }) => {
    test.setTimeout(300_000);
    const problem = collabEnvProblem();
    expect(problem, problem ?? '').toBeNull();
    collab = await startFixedCollab();
    worker = await startImportWorker();
    const base = baseURL!;
    await makeSystem(base, 'ERP', '통합ERP');
    await makeSystem(base, 'RQMS', '요구사항관리');
    const adm = await apiLogin(base, 'tadm');
    try {
      area = (await ok<{ id: string }>(await adm.post('/api/v1/systems/ERP/areas', { headers: { 'idempotency-key': randomUUID() }, data: { name: 'S26영업' } }), '영역')).id;
    } finally {
      await adm.dispose();
    }
    mod = await pageAs(browser, base, 'tmod');
    da = await pageAs(browser, base, 'tda');
    da2 = await pageAs(browser, base, 'tda2');
    view = await pageAs(browser, base, 'tview');
    const vs = await ok<{ items: Array<{ ver: number; state: string }> }>(await mod.request.get(`/api/v1/areas/${area}/versions`), '버전 목록');
    ver = vs.items.find((x) => x.state === 'edit')!.ver;
    const c = await CollabClient.open({ url: collab.url, name: `model:${area}:${ver}`, sid: await sidOf(mod.context()) });
    try {
      transactAtomic(c.doc, (w) => {
        addEntity(w, {
          id: 'e-cust', name: '고객', phys: 'S26_CUST', attrs: [
            { id: 'a-no', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10, scale: null, pk: true, nn: true, dom: null, desc: '고객번호' },
            { id: 'a-nm', name: '고객명', phys: 'CUST_NM', type: 'V', len: null, scale: null, pk: false, nn: false, dom: null, desc: '고객명' },
          ],
        });
        addView(w, { id: 'all', name: '전체', pos: [{ entity: 'e-cust', x: 40, y: 40 }] });
      });
      await waitUntil(() => c.acked > 0, 20_000, '시험 모델 저장 ACK');
    } finally {
      c.destroy();
    }
  });
  test.afterAll(async () => {
    for (const p of [mod, da, da2, view]) await p?.context().close();
  });

  async function openModel(p: Page): Promise<void> {
    await p.goto(`/model?area=${area}&mode=L&focus=e-cust&attr=2`);
    await expect(p.locator('#rp-title')).toHaveText('고객', { timeout: 30_000 });
    await expect(det(p)).toContainText('고객명');
  }
  async function serverAttr(): Promise<{ type: string | null | undefined; len: number | null | undefined }> {
    const c = await CollabClient.open({ url: collab!.url, name: `model:${area}:${ver}`, sid: await sidOf(mod.context()) });
    try {
      const a = liveItems(c.doc).entities.find((e) => e.id === 'e-cust')?.attrs.find((x) => x.id === 'a-nm');
      return { type: a?.type, len: a?.len };
    } finally {
      c.destroy();
    }
  }
  async function ddlSql(p: Page): Promise<string> {
    await p.goto(`/ddl?area=${area}`);
    await expect(p.locator('#sql .ln').first()).toBeVisible(LIVE);
    await expect(p.locator('#sql')).not.toHaveAttribute('aria-busy', 'true', LIVE);
    return p.locator('#sql').innerText();
  }

  test('[S-26] 1. tmod — 모델의 ‘타입 추가 요청’에서 두 건을 요청한다(쓰려는 곳이 채워지고, 모델로 돌아갈 수 있다)', async () => {
    for (const r of [GOOD, BAD]) {
      await openModel(mod);
      await det(mod).getByRole('link', { name: '타입 추가 요청' }).click();
      const d = mod.getByRole('dialog', { name: '타입 추가 요청' });
      await expect(d.locator('#r-sys')).toHaveValue('ERP');
      await expect(d.locator('#r-where')).toHaveValue('S26영업 · 고객.고객명');
      await d.locator('#r-phys').fill(r.phys);
      await d.locator('#r-why').fill(r.why);
      await d.locator('#r-go').click();
      const t = toastWith(mod, /^TR-\d{4}-\d{4} 요청을 보냈습니다/);
      await expect(t).toBeVisible();
      await expect(reqRow(mod, r.phys)).toContainText('대기');
      await t.getByRole('button', { name: '모델로 돌아가기' }).click();
      await expect(mod).toHaveURL(/\/model\?/);
    }
    for (const x of (await reqsOf(mod)).items) id[x.phys] = x.id;
    expect(Object.keys(id).sort()).toEqual([BAD.phys, GOOD.phys].sort());
    // 등록되기 전에는 모델에서 고를 수 없다
    await openModel(mod);
    await expect(option(mod, GOOD.ab)).toHaveCount(0);
  });

  test('[S-26] 2. [거부] tview — 단추 · 요청 탭 · 모델의 타입 칸이 없고, API는 403 · 요청이 늘지 않는다', async () => {
    await gotoIdle(view, '/datatypes');
    await expect(view.locator('#rows tr[data-ab="V"]')).toBeVisible();
    await expect(view.locator('#b-req, #b-add')).toHaveCount(0);
    await expect(view.getByRole('tab', { name: /타입 추가 요청/ })).toHaveCount(0);
    await openModel(view);
    await expect(view.locator('#ag-dom')).toHaveCount(0);
    await expect(view.getByRole('link', { name: /타입 (추가 요청|등록)/ })).toHaveCount(0);
    const h = () => ({ 'idempotency-key': randomUUID() });
    const ask = { system: 'ERP', phys: 'ZVIEW', where: '', why: '거부 확인' };
    const add = { kind: 'add', dbms: null, scope: '공통', ab: 'ZV', name: '거부 타입', arg: '', phys: { Oracle: 'ZVIEW' }, description: '', why: '거부 확인', requestId: null, requestRev: null };
    await expect403(await view.request.get('/api/v1/type-requests'), 'tview 요청 목록');
    await expect403(await view.request.post('/api/v1/type-requests', { headers: h(), data: ask }), 'tview 요청');
    await expect403(await view.request.post('/api/v1/types', { headers: h(), data: add }), 'tview 등록');
    await expect403(await view.request.post(`/api/v1/type-requests/${id[GOOD.phys]}/reject`, { headers: { 'if-match': '1' }, data: { why: '거부' } }), 'tview 거절');
    // 모델러도 등록은 못 하고, 담당 밖 시스템은 요청도 못 한다
    await expect403(await mod.request.post('/api/v1/types', { headers: h(), data: add }), 'tmod 등록');
    await expect403(await mod.request.post('/api/v1/type-requests', { headers: h(), data: { ...ask, system: 'RQMS' } }), 'tmod 담당 밖 요청', 'FORBIDDEN_SCOPE');
    const now = await reqsOf(mod);
    expect(now.total).toBe(2);
    expect(now.items.every((x) => x.state === 'open')).toBe(true);
    const types = await ok<{ items: Array<{ ab: string }> }>(await mod.request.get('/api/v1/types'), '타입 목록');
    expect(types.items.map((x) => x.ab)).not.toContain('ZV');
  });

  test('[S-26] 3. [거부] tda2(담당 밖 DA) — 알림이 없고 처리 단추가 흐리며 이유가 보인다 · API 403', async () => {
    await gotoIdle(da2, '/datatypes#reqs');
    const r = reqRow(da2, GOOD.phys);
    for (const name of ['등록하기', '거절']) await expect(r.getByRole('button', { name })).toHaveAttribute('aria-disabled', 'true');
    await expect(r.locator('span[title]').first()).toHaveAttribute('title', '담당 시스템 밖이라 할 수 없습니다');
    const mine = (await reqsOf(da2)).items.find((x) => x.phys === GOOD.phys)!;
    await expect403(await da2.request.post(`/api/v1/type-requests/${mine.id}/reject`, { headers: { 'if-match': String(mine.rev) }, data: { why: '담당 밖' } }), 'tda2 거절', 'FORBIDDEN_SCOPE');
    expect(await notiTitles(da)).toHaveLength(2);
    for (const p of [da2, view]) expect(await notiTitles(p)).toEqual([]);
  });

  test('[S-26] 4. tda — 알림을 눌러 요청 목록으로 → 한 건은 등록(길이 인자), 한 건은 거절', async () => {
    await gotoIdle(da, '/home');
    await da.locator('#btn-bell').click();
    const n = noti(da, `타입 추가 요청 ${id[GOOD.phys]} — 시험 모델러(외주): ${GOOD.phys}`);
    await expect(n).toHaveClass(/unread/);
    await n.click();
    await expect(da).toHaveURL(/\/datatypes#reqs$/);
    await reqRow(da, GOOD.phys).getByRole('button', { name: '등록하기' }).click();
    await expect(da.locator('#t-scope')).toHaveValue('ERP');
    await da.locator('#t-ab').fill(GOOD.ab);
    await da.locator('#t-n').fill(GOOD.name);
    await da.locator('#t-arg').selectOption('n');
    await da.locator('#tp-Oracle').fill('NVARCHAR2(n)');
    await da.locator('#t-go').click();
    await expect(da.locator('#t-imp')).toBeVisible();
    await da.getByRole('button', { name: '확인하고 저장' }).click();
    await expect(toastWith(da, /^WV 국가 문자 등록 \(추가 · 통합ERP 전용\)/)).toBeVisible();
    await gotoIdle(da, '/datatypes#reqs');
    await expect(reqRow(da, GOOD.phys)).toContainText(`등록 · ${GOOD.ab}`);
    await reqRow(da, BAD.phys).getByRole('button', { name: '거절' }).click();
    await da.locator('#j-why').fill(BAD.reject);
    await da.locator('#j-go').click();
    await expect(toastWith(da, `${id[BAD.phys]}를 거절했습니다 — 요청자에게 알렸습니다`)).toBeVisible();
    await expect(reqRow(da, BAD.phys)).toContainText('거절');
  });

  test('[S-26] 5. tmod — 등록 · 거절 알림이 오고, 거절 사유를 본다', async () => {
    await gotoIdle(mod, '/home');
    await mod.locator('#btn-bell').click();
    await expect(noti(mod, `타입 추가 요청 ${id[GOOD.phys]} 등록됨 — WV 국가 문자`)).toHaveClass(/unread/);
    const no = noti(mod, `타입 추가 요청 ${id[BAD.phys]} 거절`);
    await expect(no).toHaveClass(/unread/);
    await no.click();
    await expect(mod).toHaveURL(/\/datatypes#reqs$/);
    await expect(reqRow(mod, BAD.phys)).toContainText(BAD.reject);
    await expect(reqRow(mod, GOOD.phys)).toContainText(`등록 · ${GOOD.ab}`);
  });

  test('[S-26] 6. tmod — 등록된 타입만 고를 수 있다 → 길이를 넣고 저장 → 다시 열어도 남는다', async () => {
    await openModel(mod);
    await expect(option(mod, GOOD.ab)).toHaveCount(1);
    await expect(option(mod, GOOD.ab)).toContainText('시스템 전용');
    expect((await det(mod).locator('#ag-dom option').allTextContents()).filter((t) => t.includes(BAD.phys)), '거절된 요청은 목록에 없음').toEqual([]);
    await det(mod).locator('#ag-dom').selectOption(`@${GOOD.ab}`);
    await expect(toastWith(mod, '‘고객명’ 타입을 WV(국가 문자)로 골랐습니다 — 표준 외 타입')).toBeVisible();
    await det(mod).getByLabel('길이', { exact: true }).fill('50');
    await det(mod).getByLabel('길이', { exact: true }).blur();
    await expect.poll(serverAttr, { message: '서버 저장', ...LIVE }).toEqual({ type: GOOD.ab, len: 50 });
    await openModel(mod);
    await expect(det(mod).locator('.badge', { hasText: '표준 외 타입 · WV' })).toBeVisible();
    await expect(det(mod).getByLabel('길이', { exact: true })).toHaveValue('50');
  });

  test('[S-26] 7. tmod [물리에 반영] → DDL 미리보기에 물리 타입이 나온다(tmod · 조회만 tview)', async () => {
    // 논리 변경은 물리에 저절로 반영되지 않는다(PH-R02) — 반영 전 DDL에는 빠졌다고 적힌다
    expect(await ddlSql(mod)).toContain('논리 변경 1건이 물리에 반영되지 않았습니다');
    await mod.goto(`/model?area=${area}&mode=P&focus=e-cust&attr=2`);
    const band = mod.locator('#ban-sync');
    await expect(band).toBeVisible({ timeout: 30_000 });
    await band.getByRole('button', { name: '물리에 반영', exact: true }).click();
    await expect(band).toBeHidden();
    await expect(mod.locator('tr[data-a="a-nm"] .s2')).toHaveText('고객명 · NVARCHAR2(50)');
    await expect.poll(() => ddlSql(mod), LIVE).not.toContain('물리에 반영되지 않았습니다');
    for (const p of [mod, view]) expect(await ddlSql(p)).toMatch(/CUST_NM\s+NVARCHAR2\(50\)/);
  });
});
