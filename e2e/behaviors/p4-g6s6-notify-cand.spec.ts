// T-P4-G6S6 — 알림(v1.1) · 후보 승인 E2E(MD-27 · MD-43 — 단위 · 통합 시험만 있던 행, F-1274 · P4 G6 1회차).
// 기대 근거: docs/spec/da-feature-spec/30-metadata-design.md 139줄(MD-27 — 앱 내 알림: 대기함 배지 · 참조 · 후보 · 재검토, 메일은 결재선 담당자에게만)
//   · 158줄(MD-43 — DA가 후보 큐에서 확인 → 승인하면 MD-01/04 신청으로 전환되어 같은 결재 경로 → 승인 후 모델에 ‘재검토 가능’ 알림)
//   + 목업 candidates.html(칩 · 상태 배지 ‘신청 전환’ · ‘등록 완료’) · app.js 2593줄(알림 종류 — 결재 요청 · 내 신청 결과 · 후보).
// - 결재선 메일(받는 사람 집합 · 제목)은 p4-307-notice-mail.spec.ts ‘결재선 메일’ 시험이 Mailpit으로 본다 — 여기서는 앱 안 알림(알림 센터 · 대기함 배지)과 받는 사람 범위를 본다.
// - 실제 브라우저 · 실제 API · worker · DB. 자료는 API · 화면으로만(DB 직접 쓰기 없음). 파일 시작에 DB를 시드 TEMPLATE으로 되돌린다.
import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { mkArea, mkSystem } from '../fixtures/area-admin-data';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { apiLogin, gotoIdle, ok, pageAs, requestDict, toastWith, type Doc } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial', timeout: 180_000 });

let worker: ChildProcess | null = null;
const ctxs = new Map<string, APIRequestContext>();
const pages: Page[] = [];
let base = '';
const as = async (id: string): Promise<APIRequestContext> => {
  if (!ctxs.has(id)) ctxs.set(id, await apiLogin(base, id));
  return ctxs.get(id)!;
};
test.afterAll('worker · 세션 정리', async () => {
  for (const p of pages.splice(0)) await p.context().close().catch(() => undefined);
  for (const c of ctxs.values()) await c.dispose().catch(() => undefined);
  ctxs.clear();
  stopImportWorker(worker);
  worker = null;
});
resetScenarioBeforeAll();
test.beforeAll('worker', async ({ baseURL }) => {
  test.setTimeout(180_000);
  base = baseURL!;
  worker = await startImportWorker();
});

interface Notice {
  title: string;
  href: string;
  kind?: string;
}
async function notices(id: string): Promise<Notice[]> {
  return (await ok<{ items: Notice[] }>(await (await as(id)).get('/api/v1/notifications'), `${id} 알림`)).items;
}
/** 그 사람이 받은, 문서 번호가 든 알림 제목들 */
async function titlesOf(id: string, docId: string): Promise<string[]> {
  return (await notices(id)).filter((n) => n.title.includes(docId)).map((n) => n.title).sort();
}
async function eventually<T>(read: () => Promise<T>, good: (v: T) => boolean, what: string, ms = 30_000): Promise<T> {
  const end = Date.now() + ms;
  let v = await read();
  while (!good(v) && Date.now() < end) {
    await new Promise((r) => setTimeout(r, 500));
    v = await read();
  }
  expect(good(v), `${what} — 마지막 값 ${JSON.stringify(v)}`).toBe(true);
  return v;
}
async function approve(id: string, docId: string, why = 'G6S6 시험 승인'): Promise<Doc> {
  const c = await as(id);
  const cur = await ok<Doc>(await c.get(`/api/v1/approvals/${docId}`), `${docId} 조회`);
  return ok<Doc>(await c.post(`/api/v1/approvals/${docId}/approve`, { headers: { 'If-Match': String(cur.rev) }, data: { why }, timeout: 120_000 }), `${docId} ${cur.step} 승인(${id})`);
}

/** 사전 신청 DA 차례 결재자 전원(시드 — appr.da 기관 전체: tda · tda2 · tmulti, 임시 비밀번호 tdatmp 제외) · 최종 승인 차례(기관 담당자 town · town2) */
const DA_TURN = ['tda', 'tda2', 'tmulti'];
const FINAL_TURN = ['town', 'town2'];
/** 결재선 밖 — 결재 알림을 받지 않는다 */
const OUTSIDE = ['tadm', 'tview', 'taud', 'tmodin', 'tbiz'];

let doc: Doc;
test('[MD-27] 앱 알림 — 신청하면 지금 차례 결재자 전원에게 ‘결재 요청’(알림 센터 · 결재함 대기 배지), 신청자 · 결재선 밖에는 없음', async ({ browser }) => {
  doc = await requestDict(base, 'G6S6 알림 시험', [{ key: 'k', kind: 'word', op: 'add', name: '알림시험육', abbr: 'NTG6S', after: { eng: 'Notice Test' } } as never], 'none', 'tmod');
  expect(doc.step).toBe('da');
  const want = `${doc.id} 사전 신청 — DA 승인 차례`;
  for (const id of DA_TURN) await eventually(() => titlesOf(id, doc.id), (t) => t.includes(want), `${id} 결재 요청 알림`);
  expect(await titlesOf('tmod', doc.id), '신청자에게 결재 요청 알림 없음').toEqual([]);
  for (const id of [...FINAL_TURN, ...OUTSIDE]) expect(await titlesOf(id, doc.id), `${id} — 아직 차례가 아니거나 결재선 밖`).toEqual([]);

  // 화면 — 결재자(tda2): 결재함 대기 배지 · 알림 센터 ‘결재’ 칩에 그 요청, 누르면 그 문서
  const p = await pageAs(browser, base, 'tda2');
  pages.push(p);
  await gotoIdle(p, '/');
  const pend = ((await ok<{ items: unknown[] }>(await (await as('tda2')).get('/api/v1/approvals?box=queue&limit=200'), 'tda2 대기함')).items).length;
  expect(pend, 'tda2 대기함').toBeGreaterThan(0);
  await expect(p.getByRole('navigation', { name: '주 메뉴' }).getByRole('link', { name: /결재함/ })).toContainText(String(pend));
  await p.locator('#btn-bell').click();
  const bell = p.getByRole('dialog', { name: '알림', exact: true });
  await bell.locator('.nf .chip').filter({ hasText: /^결재$/ }).click();
  const n = bell.locator('.ni').filter({ hasText: want });
  await expect(n).toBeVisible({ timeout: 20_000 });
  await n.click();
  await expect(p).toHaveURL((u) => u.pathname === '/approvals' && u.searchParams.get('doc') === doc.id);
});

test('[MD-27] 앱 알림 — 승인하면 다음 차례 결재자에게 요청 · 신청자에게 결과(알림 센터), 승인한 사람 · 결재선 밖에는 없음', async ({ browser }) => {
  const next = await approve('tda', doc.id);
  expect(next.step).toBe('final');
  for (const id of FINAL_TURN) await eventually(() => titlesOf(id, doc.id), (t) => t.includes(`${doc.id}. 최종 승인 차례`), `${id} 최종 승인 차례 알림`);
  const res = `${doc.id} DA 승인됨. 최종 승인 대기`;
  await eventually(() => titlesOf('tmod', doc.id), (t) => t.includes(res), '신청자 결과 알림');
  for (const id of OUTSIDE) expect(await titlesOf(id, doc.id), `${id} — 결재선 밖`).toEqual([]);
  // 화면 — 신청자(tmod) 알림 센터에 결과
  const p = await pageAs(browser, base, 'tmod');
  pages.push(p);
  await gotoIdle(p, '/');
  await p.locator('#btn-bell').click();
  const bell = p.getByRole('dialog', { name: '알림', exact: true });
  await expect(bell.locator('.ni').filter({ hasText: res })).toBeVisible({ timeout: 20_000 });
});

/* ───────────── MD-43 후보 승인 ───────────── */

let area = '';
let candId = '';
const CAND = '후보승인육';
test('[MD-43] DA가 후보 큐에서 승인(단어 신청으로 전환) → 같은 결재 경로(DA · 최종) → 반영되면 후보 ‘등록 완료’ · 요청자에게 전환 알림', async ({ browser }) => {
  const adm = await as('tadm');
  if ((await adm.get('/api/v1/systems/ERP')).status() !== 200) await mkSystem(adm, { code: 'ERP', name: '통합ERP', dbms: 'Oracle', ver: '19c', schema: 'ERP' });
  area = await mkArea(adm, 'ERP', { name: `후보영역${Date.now().toString(36)}`, owner: 'tmod' });
  // 모델러(tmod)가 후보 등록(발생 위치 = 그 영역의 속성)
  const r = await ok<{ items: Array<{ candidate: { id: string } }> }>(
    await (await as('tmod')).post('/api/v1/candidates', {
      headers: { 'Idempotency-Key': randomUUID() },
      data: { items: [{ kind: 'word', name: CAND, places: [{ areaId: area, ver: 1, entId: 'e-후보', entName: '후보엔터티', attrId: 'a-후보', attrName: CAND }] }] },
    }),
    '후보 등록',
  );
  candId = r.items[0]!.candidate.id;

  // DA(tda) — 후보 큐에서 [단어 신청으로 전환] → 단어 폼 → 신청
  const p = await pageAs(browser, base, 'tda');
  pages.push(p);
  await gotoIdle(p, `/candidates?c=${candId}`);
  await expect(p.locator('#cd-name')).toHaveText(CAND);
  await p.locator('#cd-foot').getByRole('link', { name: '단어 신청으로 전환' }).click();
  await expect(p.locator('#wd-name')).toHaveValue(CAND);
  await p.locator('#wd-abbr').fill('ZQHBS');
  await p.locator('#wd-eng').fill('ZQ candidate six');
  await p.locator('#wd-desc').fill('후보 승인 시험 단어');
  await p.locator('.rq-form:not([hidden])').getByRole('button', { name: '바구니에 담기' }).click();
  await expect(toastWith(p, /바구니에 담았습니다/)).toBeVisible();
  const [res] = await Promise.all([p.waitForResponse((x) => x.url().endsWith('/api/v1/approvals') && x.request().method() === 'POST', { timeout: 30_000 }), p.locator('#rq-go').click()]);
  expect(res.status()).toBe(201);
  const d = (await res.json()) as Doc;
  // 같은 결재 경로 — 일반 사전 신청과 같이 DA 승인 차례에서 시작
  expect(d.step).toBe('da');
  await gotoIdle(p, `/candidates?c=${candId}`);
  await expect(p.locator('#cd-st')).toHaveText('신청 전환');
  // 요청자(tmod)에게 ‘신청으로 전환됐습니다’ 알림(목업 app.js 2599줄 n3)
  await eventually(() => notices('tmod'), (ns) => ns.some((n) => n.title === `후보 '${CAND}'가 단어 신청으로 전환됐습니다`), '요청자 전환 알림');

  // 결재 — DA(신청자 tda가 아닌 tda2) → 최종(town) → 반영
  expect((await approve('tda2', d.id)).step).toBe('final');
  expect((await approve('town', d.id)).step).toBe('done');
  await eventually(async () => (await ok<{ state: string }>(await (await as('tda')).get(`/api/v1/candidates/${candId}`), '후보')).state, (s) => s === 'done', '후보 등록 완료');
  await gotoIdle(p, `/candidates?c=${candId}`);
  await expect(p.locator('#cd-st')).toHaveText('등록 완료');
  // 사전에 반영된 단어
  const found = await ok<{ items: Array<{ name: string; kind: string }> }>(await (await as('tda')).get(`/api/v1/dictionary/search?q=${encodeURIComponent(CAND)}`), '사전 검색');
  expect(found.items.some((x) => x.name === CAND && x.kind === 'word'), '사전에 반영').toBe(true);
});

test.fixme(
  '[MD-43] 반영 뒤 후보가 나온 업무 영역의 모델러에게 ‘재검토 가능’ 알림(rev) — {문서} 반영 — 후보였던 n건이 표준이 됐습니다. {영역} 재검토 가능 → 표준 맞추기',
  { annotation: { type: 'fixme', description: '제품 미구현(G6S6): 알림 문구 packages/domain notify.ts candReviewText(330줄 — T-P4-101)만 있고 api · worker 어디에서도 보내지 않음 — BE 작업 필요' } },
  async () => {
    const titles = (await notices('tmod')).map((n) => n.title);
    expect(titles.some((t) => t.includes('후보였던 1건이 표준이 됐습니다') && t.endsWith('재검토 가능'))).toBe(true);
    const n = (await notices('tmod')).find((x) => x.title.endsWith('재검토 가능'))!;
    expect(n.href).toBe(`/standardize?area=${encodeURIComponent(area)}`);
  },
);
