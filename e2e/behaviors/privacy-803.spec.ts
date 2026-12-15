// T-P3-803 — 개인정보 보호조치(R5 · LG-R10) 화면 E2E: 도메인 보안 값 → 모델 속성 표 · 상세 · 보안 탭 · ERD · 표 보기.
// 기대 근거(목업 = 사양): docs/ux/mockups/model.html 555(자물쇠) · 989(속성 표) · 1067(상세 ‘보안’) · 1219 ~ 1223(보안 탭) · 1604(표 보기 보안 칸),
//   docs/impl/trace/behaviors/model.json BH-model-251 · 276 · 295 · 296 · 371 · 372, 결정 D-111(속성은 더 강하게만 · 사유 필수).
// 데이터(DB 직접 쓰기 없음): 개인정보 도메인은 사전 신청 → 승인 API, 모델은 collab 원자 연산(model-g6b04와 같은 꼴). 서버 반영은 새 collab 연결로 다시 읽는다.
// 계정: tmod 모델러(model.edit) · tview 조회 전용(model.edit · dict.request 없음).
import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Browser, type Locator, type Page } from '@playwright/test';
import { addEntity, addView, liveItems, transactAtomic } from '../../packages/model-doc/src/index';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { CollabClient, sidOf, stopCollab, waitUntil, type CollabHandle } from '../scenarios/collab-server';
import { collabEnvProblem, loginWith, startFixedCollab, testPassword } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });

const BASE = `http://localhost:${process.env.WEB_PORT || 5173}`;
type Acc = 'tmod' | 'tview' | 'tda' | 'town' | 'tadm';
/** 고유식별정보 · 양방향 */
const UNIQ = '번호V86';
/** 일반 개인정보 · 암호화 없음 */
const GEN = '번호V84';
let collab: CollabHandle | null = null;
let areaId = '';
let ver = 0;
const pages = new Map<Acc, Page>();

test.afterAll('collab 끄기 · 컨텍스트 닫기', async () => {
  try {
    for (const p of pages.values()) await p.context().close().catch(() => undefined);
  } finally {
    const h = collab;
    collab = null;
    await stopCollab(h);
  }
});
resetScenarioBeforeAll();

async function pageOf(browser: Browser, id: Acc): Promise<Page> {
  let p = pages.get(id);
  if (!p) {
    p = await (await browser.newContext({ baseURL: BASE, viewport: { width: 1920, height: 1080 } })).newPage();
    expect((await loginWith(p, id, testPassword())).status(), `${id} 로그인`).toBe(200);
    pages.set(id, p);
  }
  return p;
}
const key = () => ({ 'idempotency-key': randomUUID() });

async function client(browser: Browser): Promise<CollabClient> {
  const mod = await pageOf(browser, 'tmod');
  return CollabClient.open({ url: collab!.url, name: `model:${areaId}:${ver}`, sid: await sidOf(mod.context()) });
}
/** 서버본의 속성 sec 칸 */
async function serverSec(browser: Browser, aid: string): Promise<unknown> {
  const c = await client(browser);
  try {
    return liveItems(c.doc).entities.find((e) => e.id === 'e-c')?.attrs.find((a) => a.id === aid)?.sec ?? null;
  } finally {
    c.destroy();
  }
}

test.beforeAll('준비 — 시스템 · 개인정보 도메인 신청 → 승인 · 모델', async ({ browser }) => {
  test.setTimeout(240_000);
  const problem = collabEnvProblem();
  expect(problem, problem ?? '').toBeNull();
  collab = await startFixedCollab();
  const api = async (id: Acc): Promise<APIRequestContext> => (await pageOf(browser, id)).request;
  const adm = await api('tadm');
  if (!(await adm.get('/api/v1/systems/ERP')).ok()) {
    const s = await adm.post('/api/v1/systems', { headers: key(), data: { code: 'ERP', name: '통합ERP', dbms: 'Oracle', dbmsVersion: '19c', schema: 'ERP' } });
    expect(s.status(), await s.text()).toBe(201);
  }
  const dom = (k: string, name: string, length: number, sec: Record<string, unknown>) => ({ key: k, kind: 'domain', op: 'add', name, after: { dataType: 'VARCHAR2', length, ...sec } });
  const r = await (await api('tmod')).post('/api/v1/approvals', {
    headers: key(),
    data: {
      type: 'dict', basket: `P803-${randomUUID()}`, title: 'P803 도메인', why: 'P803 시험 자료',
      items: [
        dom('u', UNIQ, 86, { privacyKind: 'unique', personal: true, encrypted: true, encryptMethod: '양방향', privacyBasis: '개인정보보호법 제24조' }),
        dom('g', GEN, 84, { privacyKind: 'general', personal: true, encrypted: false }),
      ],
    },
  });
  expect(r.status(), await r.text()).toBe(201);
  const id = ((await r.json()) as { id: string }).id;
  for (const who of ['tda', 'town'] as const) {
    const c = await api(who);
    const d = (await (await c.get(`/api/v1/approvals/${id}`)).json()) as { rev: number };
    const a = await c.post(`/api/v1/approvals/${id}/approve`, { headers: { 'If-Match': String(d.rev) }, data: { why: 'P803 준비 승인' } });
    expect(a.status(), `${who} 승인 — ${await a.text()}`).toBe(200);
    if (((await a.json()) as { step: string }).step === 'done') break;
  }
  const ar = await adm.post('/api/v1/systems/ERP/areas', { headers: key(), data: { name: `P803-${Date.now().toString(36)}` } });
  expect(ar.status(), await ar.text()).toBe(201);
  areaId = ((await ar.json()) as { id: string }).id;
  const vs = (await (await (await api('tmod')).get(`/api/v1/areas/${areaId}/versions`)).json()) as { items: Array<{ ver: number; state: string }> };
  ver = vs.items.find((x) => x.state === 'edit')!.ver;
  const A = (id2: string, name: string, phys: string, len: number, o: Record<string, unknown> = {}) => ({ id: id2, name, phys, type: 'V', len, scale: null, pk: false, nn: false, dom: null, desc: '', ...o });
  const c = await client(browser);
  try {
    transactAtomic(c.doc, (w) => {
      addEntity(w, { id: 'e-c', name: '회원', phys: 'MBR', attrs: [
        A('a-no', '회원번호', 'MBR_NO', 10, { pk: true, nn: true }),
        A('a-rrn', '주민번호', 'RRN', 86, { dom: UNIQ }),
        A('a-tel', '전화번호', 'TELNO', 84, { dom: GEN }),
        A('a-memo', '비고', 'RMK', 100),
      ] });
      addView(w, { id: 'all', name: '전체', pos: [{ entity: 'e-c', x: 40, y: 40 }] });
    });
    await waitUntil(() => c.acked > 0, 20_000, '시험 모델 저장 ACK');
  } finally {
    c.destroy();
  }
});

async function open(browser: Browser, id: Acc, attr = 2): Promise<Page> {
  const p = await pageOf(browser, id);
  await p.goto(`/model?area=${areaId}&mode=L&focus=e-c&attr=${attr}`);
  await expect(p.locator('#rp-title')).toHaveText('회원', { timeout: 30_000 });
  return p;
}
const secRow = (p: Page, name: string): Locator => p.locator('#rpp-sec tbody tr').filter({ has: p.getByRole('cell', { name, exact: true }) });
const openSec = async (p: Page): Promise<void> => {
  await p.getByRole('tablist', { name: '엔터티 패널' }).getByRole('tab', { name: '보안' }).click();
  await expect(p.locator('#rpp-sec')).toBeVisible();
};
const cells = async (p: Page, name: string): Promise<string[]> => (await secRow(p, name).getByRole('cell').allTextContents()).map((s) => s.trim());

test('[BH-model-251][BH-model-276][LG-R10] 속성 표 자물쇠(읽는 글 · 암호화 ‘암’) · 상세 ‘보안’ 줄 · ERD 자물쇠 — 지정 없는 속성에는 없음', async ({ browser }) => {
  const p = await open(browser, 'tmod');
  const row = (a: string) => p.locator(`#rpp-attrs tr[data-a="${a}"]`);
  const uniq = `개인정보 · 고유식별정보 · 암호화 양방향 · 도메인 상속(${UNIQ})`;
  const lk = row('a-rrn').getByRole('img', { name: uniq, exact: true });
  await expect(lk).toBeVisible({ timeout: 15_000 });
  await expect(lk).toContainText('암');
  const gen = row('a-tel').getByRole('img', { name: /^개인정보 · 일반 개인정보 · 암호화 없음/ });
  await expect(gen).toBeVisible();
  await expect(gen).not.toContainText('암');
  await expect(row('a-memo').locator('.lk')).toHaveCount(0);
  const det = p.locator('.ag-det');
  await expect(det.locator('dt', { hasText: /^보안$/ }).locator('xpath=following-sibling::dd[1]')).toHaveText('고유식별정보 · 양방향 · 도메인 상속');
  await expect(p.locator('#cv').getByRole('img', { name: uniq, exact: true })).toBeVisible();
  await expect(p.locator('#cv .lk')).toHaveCount(2);
});

test('[BH-model-371][BH-model-372][LG-R10] 표 보기 — 보안 칸 = 최종 구분 · 암호화, 지정 없으면 빈 칸, [보안] 칩은 개인정보 속성만', async ({ browser }) => {
  const p = await open(browser, 'tmod');
  await p.locator('#b-grid').click();
  const g = p.locator('#grid');
  const last = (a: string) => g.locator(`tr[data-a="${a}"] td`).last();
  await expect(last('a-rrn')).toHaveText('고유식별정보 · 암호화 양방향', { timeout: 15_000 });
  await expect(last('a-tel')).toHaveText('일반 개인정보');
  await expect(last('a-memo')).toHaveText('');
  const chip = g.locator('[data-gf="sec"]');
  await chip.click();
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await expect(g.locator('tbody tr[data-a]')).toHaveCount(2);
  await expect(p.locator('#g-count')).toHaveText(/^2개 \/ 전체 4개/);
});

test('[BH-model-295] 조회 전용 — 보안 탭 표 · 요약은 보이고 [변경]은 숨김', async ({ browser }) => {
  const p = await open(browser, 'tview');
  await openSec(p);
  await expect(p.locator('#rpp-sec')).toContainText('도메인의 보안 속성을 상속합니다. 직접 바꾸면 사유가 남고 확정 결재에서 DA가 확인합니다.');
  await expect.poll(() => cells(p, '주민번호'), { timeout: 15_000 }).toEqual(['주민번호', '고유식별정보', '양방향', '도메인 상속']);
  await expect(p.locator('#rpp-sec')).toContainText('개인정보 2개 · 암호화 1개 — 산출물 ‘개인정보 컬럼 목록’에 포함됩니다.');
  await expect(p.locator('#rpp-sec').getByRole('button', { name: /보안 속성 변경/ })).toHaveCount(0);
});

test('[BH-model-295][BH-model-296][LG-R10] 보안 탭 [변경] — 사유 없음 · 약하게는 막힘, 더 강하게 + 사유는 직접 지정으로 저장, [도메인으로 되돌리기]', async ({ browser }) => {
  const p = await open(browser, 'tmod');
  await openSec(p);
  const form = p.getByRole('group', { name: '전화번호 보안 속성 직접 지정' });
  await p.getByRole('button', { name: '전화번호 보안 속성 변경' }).click();
  await expect(form.getByLabel('개인정보 구분')).toBeFocused();
  // 사유 없음
  await form.getByLabel('개인정보 구분').selectOption('sensitive');
  await form.getByLabel('암호화').selectOption('one');
  await form.getByRole('button', { name: '저장', exact: true }).click();
  await expect(form.getByLabel('사유')).toHaveAttribute('aria-invalid', 'true');
  // 도메인(일반 개인정보)보다 약하게
  await form.getByLabel('사유').fill('건강 기록과 함께 쓴다');
  await form.getByLabel('개인정보 구분').selectOption('none');
  await form.getByRole('button', { name: '저장', exact: true }).click();
  await expect(form.getByLabel('개인정보 구분')).toHaveAttribute('aria-invalid', 'true');
  expect(await serverSec(browser, 'a-tel'), '막힌 값은 저장되지 않는다').toBeNull();
  // Esc = 취소
  await form.getByLabel('사유').press('Escape');
  await expect(form).toHaveCount(0);
  // 더 강하게 + 사유 → 직접 지정
  await p.getByRole('button', { name: '전화번호 보안 속성 변경' }).click();
  await form.getByLabel('개인정보 구분').selectOption('sensitive');
  await form.getByLabel('암호화').selectOption('one');
  await form.getByLabel('사유').fill('건강 기록과 함께 쓴다');
  await form.getByRole('button', { name: '저장', exact: true }).click();
  await expect(p.locator('#toasts')).toContainText('‘전화번호’ 보안 속성을 직접 지정했습니다 — 확정 결재에서 DA가 확인합니다');
  await expect(secRow(p, '전화번호')).toContainText('민감정보');
  await expect(secRow(p, '전화번호')).toContainText('직접 지정');
  await expect(secRow(p, '전화번호')).toContainText('사유: 건강 기록과 함께 쓴다');
  await expect.poll(() => serverSec(browser, 'a-tel'), { timeout: 15_000 }).toMatchObject({ kind: 'sensitive', enc: 'one', why: '건강 기록과 함께 쓴다' });
  // 새로 열어도 그대로
  await open(browser, 'tmod');
  await expect(p.locator('#rpp-attrs tr[data-a="a-tel"]').getByRole('img', { name: /민감정보.*직접 지정/ })).toBeVisible({ timeout: 15_000 });
  await openSec(p);
  // T-P5-406(BH-model-558 · 목업 model.html openSec 1323 secd-back): [도메인으로 되돌리기]는 직접 지정 창 안에 있다(행에는 ‘변경’만 — secChg 1247)
  await p.getByRole('button', { name: '전화번호 보안 속성 변경' }).click();
  await form.getByRole('button', { name: '전화번호 도메인으로 되돌리기' }).click();
  await expect(secRow(p, '전화번호')).toContainText('일반 개인정보');
  await expect(secRow(p, '전화번호')).toContainText('도메인 상속');
  await expect.poll(() => serverSec(browser, 'a-tel'), { timeout: 15_000 }).toBeNull();
});
