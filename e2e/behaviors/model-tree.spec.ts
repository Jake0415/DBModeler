// T-P3-706 공용 모델 트리 — BH-_shell-078 ~ 113(102 면제 · 080 = e2e/scenarios/s07-scope-403).
// 기대 근거(목업 = 사양): docs/ux/mockups/assets/app.js drawTree 3018 ~ 3548 · docs/impl/trace/behaviors/_shell.json.
// 데이터: tadm이 API로 시스템 · 영역을 만들고 모델 내용은 tmod 세션의 공동 편집(collab WS)으로 쓴다(DB 직접 쓰기 없음). DB는 파일 시작 때 시드로 되돌린다.
// 목업과 동작 목록이 다른 곳(목업을 따름): 112 토스트(지금 목업 ‘트리 폭을 기본 폭으로 되돌렸습니다’) · 096 역할 없음(29 R-17 — 편집 항목 숨김).
import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Browser, type Locator, type Page } from '@playwright/test';
import type * as Y from 'yjs';
import { addEntity, addRelation, addView, transactAtomic, viewsMap, type AttrInput, type EntityInput } from '../../packages/model-doc/src/index';
import { apiAs } from '../fixtures/dict-changes-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { CollabClient, sidOf, stopCollab, waitUntil, type CollabHandle } from '../scenarios/collab-server';
import { collabEnvProblem, startFixedCollab, testPassword } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 }, actionTimeout: 10_000 });

const BASE = `http://localhost:${process.env.WEB_PORT || 5173}`;
const RUN = randomUUID().slice(0, 5).toUpperCase();
const HR = `인사${RUN}`, FIN = `재무${RUN}`, RQ = `요구${RUN}`, REV = `검토${RUN}`;
let collab: CollabHandle | null = null;
let adm: APIRequestContext | null = null;
let hr = '', fin = '', rq = '', rev = '';
const pages: Page[] = [];

test.afterEach('컨텍스트 닫기', async () => {
  for (const p of pages.splice(0)) await p.context().close().catch(() => undefined);
});
test.afterAll('collab 끄기', async () => {
  try {
    await adm?.dispose();
  } finally {
    const h = collab;
    collab = null;
    await stopCollab(h);
  }
});
resetScenarioBeforeAll();
test.beforeEach(() => test.setTimeout(90_000));

/* ───────── 준비 ───────── */
const at = (id: string, name: string, phys: string, o: Partial<AttrInput> = {}): AttrInput => ({ id, name, phys, type: 'V', len: 10, scale: null, pk: false, nn: false, dom: null, desc: `${name} 값`, ...o });
const PK: Partial<AttrInput> = { pk: true, nn: true, s: 'ok', dom: '번호V10' };
async function newPage(browser: Browser, id: string, width = 1920): Promise<Page> {
  const ctx = await browser.newContext({ baseURL: BASE, viewport: { width, height: 1080 } });
  const r = await ctx.request.post('/api/v1/auth/login', { data: { id, password: testPassword() } });
  expect(r.status(), `${id} 로그인`).toBe(200);
  const p = await ctx.newPage();
  pages.push(p);
  return p;
}
async function mkArea(sys: string, name: string): Promise<string> {
  const r = await adm!.post(`/api/v1/systems/${sys}/areas`, { headers: { 'idempotency-key': randomUUID() }, data: { name } });
  expect(r.status(), `영역 ${name} — ${await r.text()}`).toBe(201);
  return ((await r.json()) as { id: string }).id;
}
async function seed(p: Page, area: string, ents: EntityInput[], more: (d: Y.Doc) => void = () => {}): Promise<number> {
  const ws = await CollabClient.open({ url: collab!.url, name: `model:${area}:1`, sid: await sidOf(p.context()) });
  try {
    const before = ws.acked;
    transactAtomic(ws.doc, (d) => {
      for (const e of ents) addEntity(d, e);
      const pos = ents.map((e, i) => ({ entity: e.id!, x: 60 + (i % 4) * 300, y: 60 + Math.floor(i / 4) * 260 }));
      const v = viewsMap(d).get('all');
      if (!v) addView(d, { id: 'all', name: '전체', pos });
      else for (const q of pos) (v.get('pos') as Y.Map<{ x: number; y: number }>).set(q.entity, { x: q.x, y: q.y });
      more(d);
    });
    await waitUntil(() => ws.acked > before || ws.of('reject').length > 0, 20_000, '저장 ACK');
    expect(ws.of('reject'), '공동 편집 쓰기 거부 없음').toEqual([]);
    await waitUntil(() => ws.of('seq').length > 0, 15_000, '반영 순번');
    return Math.max(...ws.of('seq').map((x) => (x as unknown as { seq: number }).seq));
  } finally {
    ws.destroy();
  }
}
test.beforeAll('시스템 · 영역 · 모델', async ({ browser }) => {
  test.setTimeout(240_000);
  const problem = collabEnvProblem();
  expect(problem, problem ?? '').toBeNull();
  collab = await startFixedCollab();
  adm = await apiAs(BASE, 'tadm');
  for (const [code, name] of [['ERP', '통합ERP'], ['RQMS', '요구사항관리']] as const) {
    if ((await adm.get(`/api/v1/systems/${code}`)).ok()) continue;
    const r = await adm.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code, name, dbms: 'Oracle', dbmsVersion: '19c', schema: code.toLowerCase() } });
    expect(r.status(), await r.text()).toBe(201);
  }
  hr = await mkArea('ERP', HR);
  fin = await mkArea('ERP', FIN);
  rq = await mkArea('RQMS', RQ);
  rev = await mkArea('ERP', REV);
  const p = await newPage(browser, 'tmod');
  await seed(p, fin, [{ id: 'f1', name: '계정과목', phys: 'ACNT_M', desc: '계정', attrs: [at('f1a', '계정번호', 'ACNT_NO', PK)] }]);
  await seed(
    p,
    hr,
    [
      { id: 'e1', name: '사원', phys: 'EMP_M', desc: '사원', cls: 'M', attrs: [at('a1', '사원번호', 'EMP_NO', PK), at('a2', '부서번호', 'DEPT_NO', { s: 'unreg' })] },
      { id: 'e2', name: '부서', phys: 'DEPT_M', desc: '부서', cls: 'M', attrs: [at('a3', '부서번호', 'DEPT_NO', PK), at('a4', '부서명칭', 'DEPT_NM', { s: 'ex', exReason: '시험' })] },
      { id: 'e3', name: '급여', phys: 'PAY_M', desc: '급여', cls: 'A', attrs: [at('a5', '급여번호', 'PAY_NO', PK)] },
      { id: 'e4', name: '근태', phys: 'ATT_M', desc: '근태', cls: 'A', attrs: [at('a6', '근태번호', 'ATT_NO', PK)] },
      { id: 'e5', name: '발령', phys: 'ORD_H', desc: '발령', cls: 'H', attrs: [at('a7', '발령번호', 'ORD_NO', PK)] },
      { id: 'e6', name: '직급', phys: 'RNK_C', desc: '직급', cls: 'K', attrs: [at('a8', '직급번호', 'RNK_NO', PK)] },
      { id: 'e7', name: '휴가', phys: 'VAC_M', desc: '휴가', cls: 'A', attrs: [at('a9', '휴가번호', 'VAC_NO', PK)] },
      { id: 'e8', name: '계정참조', phys: 'ACNT_M', desc: '참조', ref: { area: fin, id: 'f1', ver: 1 }, attrs: [at('a10', '계정번호', 'ACNT_NO', PK)] },
    ],
    (d) => {
      addRelation(d, { id: 'r1', from: 'e2', to: 'e1', kind: 'nonid', name: '소속된다', card: '0n', opt: 'may', fk: [{ child: 'a2', parent: 'a3' }] });
      addView(d, { id: 'v1', name: '급여 보기', pos: [{ entity: 'e3', x: 60, y: 60 }] });
    },
  );
  // 결재 중 영역(096) — 막음 없는 모델을 확정 신청
  const X = { s: 'ex' as const, exReason: '시험 — 표준 예외' };
  const seq = await seed(
    p,
    rev,
    [
      { id: 'g1', name: '검토부모', phys: 'RV_PRNT', desc: '검토 부모 정보를 관리한다', attrs: [at('g1a', '검토부모번호', 'RV_PRNT_NO', { pk: true, nn: true, desc: '검토부모번호를 나타내는 값입니다', ...X })] },
      { id: 'g2', name: '검토자식', phys: 'RV_CHLD', desc: '검토 자식 정보를 관리한다', attrs: [at('g2a', '검토자식번호', 'RV_CHLD_NO', { pk: true, nn: true, desc: '검토자식번호를 나타내는 값입니다', ...X }), at('g2b', '검토부모번호', 'RV_PRNT_NO', { nn: true, desc: '검토부모번호를 나타내는 값입니다', ...X })] },
    ],
    (d) => void addRelation(d, { id: 'gr', from: 'g1', to: 'g2', kind: 'nonid', name: '가지다', card: '0n', opt: 'must', fk: [{ child: 'g2b', parent: 'g1a' }] }),
  );
  const v = ((await (await p.request.get(`/api/v1/areas/${rev}/versions`)).json()) as { items: Array<{ ver: number; rev: number }> }).items[0]!;
  const submit = (n: number) => p.request.post(`/api/v1/areas/${rev}/versions/${v.ver}/submit`, { headers: { 'idempotency-key': randomUUID() }, data: { expectedRev: v.rev, expectedSeq: n, title: '트리 시험 확정 신청', why: '트리 시험' } });
  let s = await submit(seq);
  // 고정 순번이 다르면(저장이 더 진행됨) 서버가 알려 준 순번으로 다시(model-g6b07-b submitApi와 같음)
  if (s.status() === 409) s = await submit(((await s.json()) as { detail?: { frozenSeq?: number } }).detail?.frozenSeq ?? seq);
  expect(s.status(), `확정 신청 — ${await s.text()}`).toBe(201);
});

/* ───────── 도우미 ───────── */
const tree = (p: Page) => p.getByRole('navigation', { name: '모델 트리' });
const rows = (p: Page) => p.locator('#tr-obj [role="treeitem"]');
const areaRow = (p: Page, name: string) => p.locator('#tr-obj .k-area').filter({ hasText: name });
const ent = (p: Page, name: string) => p.locator('#tr-obj .k-entity').filter({ has: p.locator('.tn1', { hasText: new RegExp(`^${name}$`) }) });
const row = (p: Page, kind: string, text: string | RegExp) => p.locator(`#tr-obj .k-${kind}`).filter({ hasText: text });
const folder = (p: Page, label: string) => p.locator('#tr-obj .k-folder').filter({ has: p.locator('.tn1', { hasText: new RegExp(`^${label}`) }) });
const ctx = (p: Page) => p.locator('#tr-ctx');
const mi = (p: Page, label: string) => ctx(p).getByRole('menuitem', { name: new RegExp(`^${label.replace(/[()]/g, '\\$&')}`) });
const toast = (p: Page, t: string | RegExp): Locator => p.locator('#toasts .toast').filter({ hasText: t });
const widthOf = async (p: Page) => Math.round((await tree(p).boundingBox())!.width);
const appCls = (p: Page) => p.locator('#app');
async function expandRow(l: Locator): Promise<void> {
  await expect(l).toBeVisible({ timeout: 20_000 });
  if ((await l.getAttribute('aria-expanded')) !== 'true') await l.click();
  await expect(l).toHaveAttribute('aria-expanded', 'true');
}
/** 홈 — 인사 영역과 엔터티 묶음을 펼친 트리 */
async function home(browser: Browser, id = 'tmod', area = HR, first = '사원', path = '/'): Promise<Page> {
  const p = await newPage(browser, id);
  await p.goto(path);
  await expect(tree(p)).toBeVisible({ timeout: 20_000 });
  if ((await appCls(p).getAttribute('class'))?.includes('treemin')) await p.locator('#tr-exp').click();
  await openArea(p, area);
  await expect(ent(p, first)).toBeVisible({ timeout: 20_000 });
  return p;
}
async function openArea(p: Page, area: string): Promise<void> {
  await expect(areaRow(p, area)).toBeVisible({ timeout: 20_000 });
  for (const n of [HR, FIN, REV].filter((x) => x !== area)) {
    const r = areaRow(p, n);
    if ((await r.count()) && (await r.getAttribute('aria-expanded')) === 'true') await r.click();
  }
  await expandRow(areaRow(p, area));
  await expandRow(folder(p, '엔터티'));
}
async function model(browser: Browser, q = '', id = 'tmod', width = 1920): Promise<Page> {
  const p = await newPage(browser, id, width);
  await p.goto(`/model?area=${hr}${q}`);
  await expect(p.locator('#cv [id="n-e3"]')).toBeVisible({ timeout: 30_000 });
  return p;
}
const menuOn = async (p: Page, l: Locator) => {
  await l.click({ button: 'right' });
  await expect(ctx(p)).toBeVisible();
};
const url = (p: Page) => new URL(p.url());

/* ───────── 머리 · 찾기 · 거르기 ───────── */
test('[BH-_shell-078] 홈 · 시스템 홈 · 모델 화면에는 트리 — 사전 · 결재함 · 관리 · 마이페이지는 트리 없이 전체 폭', async ({ browser }) => {
  const p = await newPage(browser, 'tadm');
  for (const u of ['/', '/system', `/model?area=${hr}`]) {
    await p.goto(u);
    await expect(tree(p), u).toBeVisible({ timeout: 20_000 });
  }
  for (const u of ['/dictionary', '/approvals', '/settings', '/mypage']) {
    await p.goto(u);
    await expect(appCls(p), u).toHaveClass(/notree/);
    await expect(tree(p), u).toHaveCount(0);
    expect((await p.locator('#content').boundingBox())!.width, `${u} 전체 폭`).toBeGreaterThan(1900);
  }
});
test('[BH-_shell-079] 시스템 이름 — 툴팁에 이름 · DB · 코드, 누르면 시스템 홈', async ({ browser }) => {
  const p = await home(browser);
  const a = tree(p).locator('.tsys-a');
  await expect(a).toContainText('통합ERP');
  await expect(a).toHaveAttribute('title', /통합ERP · Oracle · ERP/);
  await a.click();
  await expect(p.getByRole('heading', { level: 1, name: '통합ERP' })).toBeVisible();
  expect(url(p).pathname).toBe('/system');
});
test('[BH-_shell-081] 찾기 — 맞는 것만 남고 강조, 2글자 이하는 앞부분 일치, ‘N건 찾음’', async ({ browser }) => {
  const p = await home(browser);
  const q = p.locator('#tr-q');
  await q.fill('소속된');
  await expect(row(p, 'rel', '부서 → 사원')).toBeVisible();
  await expect(p.locator('#tr-obj .k-entity')).toHaveCount(0);
  await q.fill('부서명칭');
  await expect(ent(p, '부서')).toBeVisible();
  await expect(row(p, 'attr', '부서명칭').locator('mark')).toHaveText('부서명칭');
  await expect(p.locator('#tr-obj .k-entity')).toHaveCount(1);
  await expect(p.locator('#tr-live')).toHaveText('1건 찾음');
  // 다른 영역의 엔터티도 찾는다
  await q.fill('계정과목');
  await expect(ent(p, '계정과목')).toBeVisible({ timeout: 20_000 });
  // 2글자 이하 — 앞부분만(‘명칭’은 ‘부서명칭’의 뒤라 없음)
  await q.fill('명칭');
  await expect(p.locator('#tr-tree .tempty')).toHaveText('맞는 객체가 없습니다', { timeout: 20_000 });
  await expect(p.locator('#tr-live')).toHaveText('맞는 객체가 없습니다');
  await q.fill('부서');
  await expect(ent(p, '부서').locator('mark').first()).toHaveText('부서');
});
test('[BH-_shell-082] 맞는 객체가 없으면 트리 자리에 ‘맞는 객체가 없습니다’', async ({ browser }) => {
  const p = await home(browser);
  await p.locator('#tr-q').fill('없는객체이름');
  await expect(p.locator('#tr-tree .tempty')).toHaveText('맞는 객체가 없습니다', { timeout: 20_000 });
  await expect(rows(p)).toHaveCount(0);
});
test('[BH-_shell-083] 찾기 칸 ↓ = 첫 행으로, Esc = 지우고 트리 원래대로', async ({ browser }) => {
  const p = await home(browser);
  const before = await rows(p).count();
  const q = p.locator('#tr-q');
  await q.fill('사원번호');
  await expect(row(p, 'attr', '사원번호')).toBeVisible();
  await q.press('ArrowDown');
  await expect(rows(p).first()).toBeFocused();
  await q.focus();
  await q.press('Escape');
  await expect(q).toHaveValue('');
  await expect(q).toBeFocused();
  await expect(rows(p)).toHaveCount(before);
});
test('[BH-_shell-084] 거르기 — 미준수만 · 예외 있는 것만 · 참조 숨기기 · 분류, 찾기 아래에 조건 요약', async ({ browser }) => {
  const p = await home(browser);
  const names = () => p.locator('#tr-obj .k-entity .tn1').allTextContents();
  await expandRow(folder(p, '다른 영역에서 참조'));
  await expect(ent(p, '계정참조')).toBeVisible();
  await tree(p).getByRole('button', { name: '거르기' }).click();
  const m = p.locator('#mn-tf');
  await m.getByLabel('미준수만').check();
  await expect.poll(names).toEqual(['사원']);
  await expect(p.locator('#tr-fbar')).toContainText('미준수만');
  await m.getByLabel('미준수만').uncheck();
  await m.getByLabel('예외 있는 것만').check();
  await expect.poll(names).toEqual(['부서']);
  await m.getByLabel('예외 있는 것만').uncheck();
  await m.getByLabel('참조 숨기기').check();
  await expect(ent(p, '계정참조')).toHaveCount(0);
  await m.getByRole('button', { name: '거래', exact: true }).click();
  await expect.poll(names).toEqual(['급여', '근태', '휴가']);
  await expect(p.locator('#tr-fbar')).toContainText('참조 숨김 · 거래만');
  await m.getByRole('button', { name: '전체', exact: true }).click();
  await m.getByLabel('참조 숨기기').uncheck();
  await expect(p.locator('#tr-fbar')).toHaveCount(0);
});
test('[BH-_shell-085] [지우기] — 모든 거르기 해제 · 찾기 칸으로 초점', async ({ browser }) => {
  const p = await home(browser);
  await tree(p).getByRole('button', { name: '거르기' }).click();
  await p.locator('#mn-tf').getByLabel('미준수만').check();
  await expect(p.locator('#tr-obj .k-entity')).toHaveCount(1);
  await p.keyboard.press('Escape'); // 메뉴가 요약 줄을 덮는다
  await p.locator('#tr-fclr').click();
  await expect(p.locator('#tr-q')).toBeFocused();
  await expect(p.locator('#tr-fbar')).toHaveCount(0);
  await expect(p.locator('#tr-obj .k-entity')).toHaveCount(7);
});
test('[BH-_shell-086] 행 간격 — 촘촘 24 · 기본 28 · 넓게 32, 다시 열어도 그대로', async ({ browser }) => {
  const p = await home(browser);
  const h = async () => Math.round((await ent(p, '사원').boundingBox())!.height);
  expect(await h()).toBe(28);
  await tree(p).getByRole('button', { name: '거르기' }).click();
  await p.locator('#mn-tf').getByRole('button', { name: '촘촘' }).click();
  expect(await h()).toBe(24);
  await p.locator('#mn-tf').getByRole('button', { name: '넓게' }).click();
  expect(await h()).toBe(32);
  await p.reload();
  await expect(ent(p, '사원')).toBeVisible({ timeout: 20_000 });
  expect(await h()).toBe(32);
});
test('[BH-_shell-087] ‘+ 새 업무 영역’ — area.create가 있는 사람(모델러 · Admin)만, 누르면 시스템 홈 #new', async ({ browser }) => {
  const p = await home(browser, 'taud');
  await expect(tree(p).getByRole('link', { name: '새 업무 영역' })).toHaveCount(0);
  // Admin은 모든 시스템을 본다 — 첫 시스템이 ERP가 아닐 수 있어 시스템을 열어 본다
  const a = await home(browser, 'tadm', HR, '사원', '/system?system=ERP');
  await expect(tree(a).getByRole('link', { name: '새 업무 영역' })).toBeVisible();
  const m = await home(browser);
  await tree(m).getByRole('link', { name: '새 업무 영역' }).click();
  await expect(m.getByRole('heading', { level: 1, name: '통합ERP' })).toBeVisible();
  // 시스템 홈이 #new를 받아 새 업무 영역 창을 열고 주소에서 지운다
  expect(url(m).pathname).toBe('/system');
  await expect(m.getByRole('dialog', { name: '새 업무 영역' })).toBeVisible();
});
test('[BH-_shell-088] 트리 보는 법 — 아이콘 12가지 뜻과 준수 상태 색', async ({ browser }) => {
  const p = await home(browser);
  await tree(p).getByRole('button', { name: '트리 보는 법' }).click();
  const m = tree(p).locator('.thelp');
  await expect(m).toBeVisible();
  await expect(m.locator('.thelp-r b')).toHaveText(['업무 영역', '다이어그램', '테이블(엔터티)', '컬럼(속성)', '기본키(PK)', 'FK · 관계', '서브타입', '표준 용어', '도메인', '제약조건', '인덱스', '참조']);
  await expect(m.locator('.thelp-st')).toContainText(/표준 준수.*미준수 있음\(숫자 = 개수\).*예외 있음/s);
});

/* ───────── 행 ───────── */
test('[BH-_shell-089] 트리 구성 — 영역 배지 · 다이어그램 · 엔터티(종류 묶음) · 참조 · 관계 · 표준 용어, 미준수 수 · 물리 모드', async ({ browser }) => {
  const p = await home(browser);
  await expect(areaRow(p, HR)).toContainText('v1');
  await expect(areaRow(p, REV)).toContainText('검토');
  await expect(p.locator('#tr-obj .k-folder .tn1')).toHaveText(['다이어그램', '엔터티', '다른 영역에서 참조', '관계', '표준 용어 · 도메인']);
  await expect(p.locator('#tr-obj .tgrp')).toHaveText(['기준 정보2', '코드 · 분류1', '거래3', '이력1']);
  await expect(ent(p, '사원').locator('.tct.tbad')).toHaveText('1');
  await expect(ent(p, '사원').locator('.tico')).toHaveClass(/ti-bad/);
  await expect(ent(p, '부서').locator('.tico')).toHaveClass(/ti-ex/);
  await expect(ent(p, '급여').locator('.tico')).toHaveClass(/ti-ok/);
  await expandRow(folder(p, '다이어그램'));
  await expect(p.locator('#tr-obj .k-view .tn1')).toHaveText(['전체', '급여 보기']);
  await expandRow(folder(p, '표준 용어'));
  await expandRow(folder(p, '용어'));
  await expect(row(p, 'term', '사원번호')).toContainText('EMP_NO');
  // 물리 모드
  const m = await model(browser);
  await m.locator('#lp [data-v="P"]').click();
  await expect(folder(m, '테이블')).toBeVisible();
  await expect(m.locator('#tr-obj .k-folder .tn1').filter({ hasText: /^(관계 \(FK\)|제약조건 · PK|인덱스)/ })).toHaveCount(3);
  await expandRow(folder(m, '제약조건'));
  await expect(row(m, 'cons', /PK/).first()).toBeVisible();
});
test.fixme('[BH-_shell-089] 서브타입 묶음 — 모델 문서(@neodb/model-doc)에 서브타입 칸이 없음(계약 필요)', async ({ browser }) => {
  const p = await home(browser);
  await expect(folder(p, '서브타입')).toBeVisible();
});
test('[BH-_shell-090] 영역 · 묶음 행 클릭 = 펼침 · 접힘, 다시 열어도 기억', async ({ browser }) => {
  const p = await home(browser);
  await folder(p, '관계').click();
  await expect(row(p, 'rel', '부서 → 사원')).toBeVisible();
  await p.reload();
  await expect(row(p, 'rel', '부서 → 사원')).toBeVisible({ timeout: 20_000 });
  await folder(p, '관계').locator('.ttw').click();
  await expect(row(p, 'rel', '부서 → 사원')).toHaveCount(0);
  await areaRow(p, HR).click();
  await expect(areaRow(p, HR)).toHaveAttribute('aria-expanded', 'false');
  await expect(ent(p, '사원')).toHaveCount(0);
  await p.reload();
  await expect(areaRow(p, HR)).toHaveAttribute('aria-expanded', 'false', { timeout: 20_000 });
});
test('[BH-_shell-091] 홈에서 한 번 클릭 — 행만 고르고 이 탭에서 처음이면 여는 법 토스트', async ({ browser }) => {
  const p = await home(browser);
  await ent(p, '사원').click();
  await expect(ent(p, '사원')).toHaveAttribute('aria-selected', 'true');
  await expect(toast(p, '두 번 누르거나 Enter를 누르면 모델 화면에서 엽니다')).toHaveCount(1);
  expect(url(p).pathname).toBe('/');
  await p.waitForTimeout(600); // 두 번 누르기로 묶이지 않게
  await ent(p, '부서').click();
  await expect(ent(p, '부서')).toHaveAttribute('aria-selected', 'true');
  await expect(toast(p, '두 번 누르거나')).toHaveCount(1);
  // 용어가 처음이면 ‘사전에서’
  const t = await home(browser);
  await expandRow(folder(t, '표준 용어'));
  await expandRow(folder(t, '용어'));
  await row(t, 'term', '사원번호').click();
  await expect(toast(t, '두 번 누르거나 Enter를 누르면 사전에서 엽니다')).toBeVisible();
  expect(url(t).pathname).toBe('/');
});
test('[BH-_shell-092] 두 번 클릭 · Enter · Space — 엔터티 · 속성 · 다이어그램은 모델, 용어는 사전(두 번 = 쓰는 엔터티)', async ({ browser }) => {
  const p = await home(browser);
  const back = async () => {
    await p.goto('/');
    await expect(ent(p, '사원')).toBeVisible({ timeout: 20_000 });
  };
  const at = (o: Record<string, string>) => expect.poll(() => Object.fromEntries(Object.keys(o).map((k) => [k, k === 'path' ? url(p).pathname : url(p).searchParams.get(k)]))).toEqual(o);
  await ent(p, '사원').dblclick();
  await at({ path: '/model', area: hr, focus: 'e1', tree: '1' });
  await back();
  await ent(p, '사원').locator('.ttw').click();
  await row(p, 'attr', '부서번호').focus();
  await p.keyboard.press('Enter');
  await at({ path: '/model', area: hr, focus: 'e1', attr: '1', tree: '1' });
  await back();
  await expandRow(folder(p, '다이어그램'));
  await row(p, 'view', '급여 보기').focus();
  await p.keyboard.press(' ');
  await at({ path: '/model', area: hr, view: 'v1' });
  await back();
  await expandRow(folder(p, '표준 용어'));
  await expandRow(folder(p, '용어'));
  await row(p, 'term', '사원번호').focus();
  await p.keyboard.press('Enter');
  await at({ path: '/dictionary', q: '사원번호' });
  await back();
  await row(p, 'term', '사원번호').dblclick();
  await at({ path: '/model', area: hr, focus: 'e1' });
});
test('[BH-_shell-093] 키보드 — ↑ ↓ Home End ← → * 글자 키', async ({ browser }) => {
  const p = await home(browser);
  const on = (l: Locator) => expect(l).toBeFocused();
  const key = (k: string) => p.keyboard.press(k);
  await ent(p, '사원').focus();
  await key('ArrowDown');
  await on(ent(p, '부서'));
  await key('ArrowUp');
  await on(ent(p, '사원'));
  await key('ArrowRight'); // 펼치기
  await expect(ent(p, '사원')).toHaveAttribute('aria-expanded', 'true');
  await key('ArrowRight'); // 첫 자식
  await on(row(p, 'attr', '사원번호'));
  await key('ArrowLeft'); // 부모
  await on(ent(p, '사원'));
  await key('ArrowLeft'); // 접기
  await expect(ent(p, '사원')).toHaveAttribute('aria-expanded', 'false');
  await key('ArrowLeft');
  await on(folder(p, '엔터티'));
  await key('End');
  await on(rows(p).last());
  await key('Home');
  await on(rows(p).first());
  await ent(p, '사원').focus();
  await key('*');
  await expect(p.locator('#tr-obj .k-entity[aria-expanded="true"]')).toHaveCount(7);
  await ent(p, '사원').focus();
  await p.keyboard.insertText(''); // 한글 글자 키는 IME를 거친다 — 글자 키 사건을 직접 보낸다
  await ent(p, '사원').dispatchEvent('keydown', { key: '휴', bubbles: true });
  await on(ent(p, '휴가'));
});

/* ───────── 메뉴 ───────── */
test('[BH-_shell-094] 노드 메뉴 — 오른쪽 클릭 · ⋯ · Shift+F10으로 열고, 키로 움직이고, 닫으면 행으로', async ({ browser }) => {
  const p = await home(browser);
  const r = ent(p, '사원');
  await menuOn(p, r);
  await expect(ctx(p).locator('[role="menuitem"]:not([aria-disabled])').first()).toBeFocused();
  await p.keyboard.press('End');
  await expect(ctx(p).getByRole('menuitem').last()).toBeFocused();
  await p.keyboard.press('ArrowDown'); // 끝에서 처음으로
  await expect(ctx(p).getByRole('menuitem').first()).toBeFocused();
  await ctx(p).getByRole('menuitem').first().dispatchEvent('keydown', { key: '이', bubbles: true });
  await expect(mi(p, '이름 바꾸기')).toBeFocused();
  await p.keyboard.press('Escape');
  await expect(ctx(p)).toHaveCount(0);
  await expect(r).toBeFocused();
  for (const close of ['Tab', 'ArrowLeft']) {
    await p.keyboard.press('Shift+F10');
    await expect(ctx(p)).toBeVisible();
    await p.keyboard.press(close);
    await expect(ctx(p), close).toHaveCount(0);
    await expect(r, close).toBeFocused();
  }
  await r.hover();
  await r.locator('.tmore').click();
  await expect(ctx(p)).toBeVisible();
  await p.locator('#content').click({ position: { x: 900, y: 8 } });
  await expect(ctx(p), '바깥 클릭').toHaveCount(0);
  await menuOn(p, r);
  await p.setViewportSize({ width: 1900, height: 1000 });
  await expect(ctx(p), '창 크기').toHaveCount(0);
  await p.setViewportSize({ width: 1900, height: 420 });
  await menuOn(p, ent(p, '사원'));
  await p.locator('#tr-full').evaluate((e) => e.scrollBy(0, 60));
  await expect(ctx(p), '스크롤').toHaveCount(0);
});
test('[BH-_shell-095] 메뉴 구성 — 영역 · 엔터티 · 속성 · 관계 · 다이어그램 · 용어', async ({ browser }) => {
  const p = await home(browser);
  const has = async (l: Locator, labels: string[]) => {
    await menuOn(p, l);
    for (const x of labels) await expect(mi(p, x).first(), x).toBeVisible();
    await p.keyboard.press('Escape');
  };
  await has(areaRow(p, HR), ['모델 열기', '표준 맞추기', 'DDL 만들기', '산출물', '결재함 열기', '보기 추가', '영역 정보 수정…', '다른 시스템으로 옮기기 · 복제…', '삭제(30일 보관)…', '모두 펼치기', '모두 접기']);
  await has(ent(p, '사원'), ['선택', '위치 맞춤', '이름 바꾸기', '속성 추가', '표준 맞추기', 'DDL 미리보기', '사용처 (관계)', '보기에 배치', '보기에서 빼기', '다른 영역으로 옮기기', '엔터티 삭제']);
  await ent(p, '사원').locator('.ttw').click();
  await has(row(p, 'attr', '부서번호'), ['선택', '이름 바꾸기', '위로', '아래로', '식별자(PK)로 지정', '사전에서 보기', '표준 맞추기', '속성 삭제']);
  await expandRow(folder(p, '관계'));
  await has(row(p, 'rel', '부서 → 사원'), ['선택 · 관계 정보', '위치 맞춤', '식별로 전환', '관계선만 숨기기', '관계 삭제']);
  await expandRow(folder(p, '다이어그램'));
  await has(row(p, 'view', '급여 보기'), ['열기', '이름 바꾸기', '복제', '보기 삭제']);
  await expandRow(folder(p, '표준 용어'));
  await expandRow(folder(p, '용어'));
  await has(row(p, 'term', '사원번호'), ['사전에서 보기', '사용 엔터티 강조', '모델에 최신 표준 다시 적용', '사전 변경 신청']);
  // 모두 접기 · 펼치기
  await menuOn(p, areaRow(p, HR));
  await mi(p, '모두 접기').click();
  await expect(ent(p, '사원')).toHaveCount(0);
  await menuOn(p, areaRow(p, HR));
  await mi(p, '모두 펼치기').click();
  await expect(row(p, 'attr', '직급번호')).toBeVisible();
  await expect(row(p, 'rel', '부서 → 사원')).toBeVisible();
});
test('[BH-_shell-096] 편집 못 할 때 — 자물쇠 + 이유 툴팁, 누르면 이유 토스트(참조 · 결재 중 · 담당 밖), 역할이 없으면 숨김(R-17)', async ({ browser }) => {
  const locked = async (p: Page, l: Locator, label: string, why: string) => {
    await menuOn(p, l);
    const it = mi(p, label);
    await expect(it).toHaveAttribute('aria-disabled', 'true');
    await expect(it).toHaveAttribute('title', why);
    await expect(it.locator('svg')).toBeVisible();
    await it.click({ force: true }); // aria-disabled — Playwright는 사용 불가로 보고 기다린다
    await expect(toast(p, why).first()).toBeVisible();
    await p.keyboard.press('Escape');
  };
  const p = await home(browser);
  await expandRow(folder(p, '다른 영역에서 참조'));
  await locked(p, ent(p, '계정참조'), '이름 바꾸기', '다른 영역에서 참조한 객체 — 원본 영역에서만 고칠 수 있습니다');
  const r = await home(browser, 'tmod', REV, '검토부모');
  await locked(r, ent(r, '검토부모'), '이름 바꾸기', '결재 중이라 편집할 수 없습니다 — 회수하거나 결재가 끝난 뒤 편집하세요');
  const o = await newPage(browser, 'tmodin');
  await o.goto('/system?system=RQMS');
  await locked(o, areaRow(o, RQ), '보기 추가', '담당 시스템에 요구사항관리 영역이 없어 조회만 할 수 있습니다');
  const n = await home(browser, 'taud');
  await menuOn(n, ent(n, '사원'));
  await expect(mi(n, '이름 바꾸기')).toHaveCount(0);
  await expect(mi(n, '사용처 (관계)')).toBeVisible();
});
test('[BH-_shell-097] settings 권한 없이 — 옮기기 · 복제 · 사용 중지 · 삭제 잠김 ‘Admin만 할 수 있습니다’', async ({ browser }) => {
  const p = await home(browser);
  await menuOn(p, areaRow(p, HR));
  for (const l of ['다른 시스템으로 옮기기', '삭제(30일 보관)']) {
    await expect(mi(p, l)).toHaveAttribute('aria-disabled', 'true');
    await expect(mi(p, l)).toHaveAttribute('title', 'Admin만 할 수 있습니다');
  }
  await mi(p, '다른 시스템으로 옮기기').click({ force: true });
  await expect(toast(p, 'Admin만 할 수 있습니다')).toBeVisible();
  await expect(ctx(p), '메뉴는 그대로').toBeVisible();
});
test('[BH-_shell-098] 이동 항목 — 각 화면 주소로', async ({ browser }) => {
  const p = await home(browser);
  const go = async (l: () => Locator, label: string, want: string) => {
    await menuOn(p, l());
    await mi(p, label).first().click();
    await expect.poll(() => url(p).pathname + url(p).search).toBe(want);
    await p.goto('/');
    await expect(ent(p, '사원')).toBeVisible({ timeout: 20_000 });
  };
  const A = () => areaRow(p, HR);
  await go(A, '모델 열기', `/model?area=${hr}`);
  await go(A, '표준 맞추기', `/standardize?area=${hr}&f=todo`);
  await go(A, 'DDL 만들기', `/ddl?area=${hr}`);
  await go(A, '산출물', `/outputs?area=${hr}`);
  await go(A, '결재함 열기', '/approvals');
  await go(() => ent(p, '사원'), 'DDL 미리보기', `/ddl?area=${hr}&focus=e1`);
  await go(() => folder(p, '표준 용어'), '사전 화면 열기', '/dictionary');
  await go(() => folder(p, '표준 용어'), '후보 큐 보기', '/candidates');
  await expandRow(folder(p, '표준 용어'));
  await expandRow(folder(p, '용어'));
  await go(() => row(p, 'term', '사원번호'), '사전에서 보기', `/dictionary?q=${encodeURIComponent('사원번호')}`);
  await expandRow(folder(p, '다른 영역에서 참조'));
  await go(() => ent(p, '계정참조'), '원본 열기', `/model?area=${fin}&focus=f1`);
  await menuOn(p, A());
  await mi(p, '영역 정보 수정…').click();
  await expect(p.getByRole('dialog').getByRole('textbox').first()).toHaveValue(HR);
  expect(url(p).pathname).toBe('/system');
  // 모델 화면에서는 그 사전 탭에서 검색
  const m = await model(browser);
  await expandRow(folder(m, '표준 용어'));
  await expandRow(folder(m, '용어'));
  await menuOn(m, row(m, 'term', '사원번호'));
  await mi(m, '사전에서 보기').click();
  await expect(m.locator('#dict-q')).toHaveValue('사원번호');
  expect(url(m).pathname).toBe('/model');
});
test('[BH-_shell-099] 홈에서 고른 편집 명령 — 모델 화면을 열고 거기서 한 번만 실행(주소 · 새로고침은 편집하지 않음)', async ({ browser }) => {
  const p = await home(browser);
  await menuOn(p, ent(p, '근태'));
  await mi(p, '속성 추가').click();
  await expect.poll(() => url(p).pathname + url(p).search).toBe(`/model?area=${hr}&focus=e4`);
  const input = p.locator('[id="n-e4"] .attr-in, #rp .attr-in').first();
  await expect(input).toBeVisible({ timeout: 30_000 });
  expect(await p.evaluate(() => sessionStorage.getItem('neodb-tree-cmd'))).toBeNull();
  await p.reload();
  await expect(p.locator('#cv [id="n-e4"]')).toBeVisible({ timeout: 30_000 });
  await p.waitForTimeout(800);
  await expect(p.locator('.attr-in')).toHaveCount(0);
});
test('[BH-_shell-100] 사용처(관계) — 부모 · 자식 토스트, 모델 화면은 강조', async ({ browser }) => {
  const p = await home(browser);
  await menuOn(p, ent(p, '사원'));
  await mi(p, '사용처 (관계)').click();
  await expect(toast(p, '‘사원’ — 부모 1: 부서 · 자식 0: 없음')).toBeVisible();
  const m = await model(browser);
  await menuOn(m, ent(m, '부서'));
  await mi(m, '사용처 (관계)').click();
  await expect(m.locator('#cv .thl').first()).toBeVisible();
  await expect(toast(m, '‘부서’ — 부모 0: 없음 · 자식 1: 사원')).toBeVisible();
});
test('[BH-_shell-101] F2 · Delete인데 그 행에 명령이 없으면 토스트', async ({ browser }) => {
  const p = await home(browser);
  await folder(p, '관계').focus();
  await p.keyboard.press('F2');
  await expect(toast(p, '이 항목은 이름을 바꿀 수 없습니다')).toBeVisible();
  await p.keyboard.press('Delete');
  await expect(toast(p, '이 항목은 트리에서 지울 수 없습니다')).toBeVisible();
});
test('[BH-_shell-102] 관계 FK 메뉴의 목업 표시 항목 ‘이름 규칙 다시 적용’ — 누르면 목업 안내 토스트, 모델은 바꾸지 않음', async ({ browser }) => {
  // 목업 app.js 3396 prel 메뉴 I('rule', …, { mock }) · 3407 runCmd(mock → 토스트) · 3445 툴팁 = 안내 문구
  const MOCK = '제약조건 이름을 명명 템플릿대로 다시 만듭니다(목업) — 시스템 설정 › 명명 템플릿';
  const m = await model(browser);
  await m.locator('#lp [data-v="P"]').click();
  await expandRow(folder(m, '관계 \\(FK\\)'));
  const fk = m.locator('#tr-obj .k-prel').first();
  await expect(fk).toBeVisible();
  const url = m.url();
  await menuOn(m, fk);
  const it = mi(m, '이름 규칙 다시 적용');
  await expect(it).toBeVisible();
  await expect(it).toHaveAttribute('title', MOCK);
  await expect(it).not.toHaveAttribute('aria-disabled', 'true');
  // 목업 3445 — 항목 끝에 ‘목업’ 표지(.tctx-m), 다른 항목에는 없음(F-1261 08)
  await expect(it.locator('.tctx-m'), '목업 표지').toHaveText('목업');
  await expect(ctx(m).locator('.tctx-m'), '목업 표지는 그 항목에만').toHaveCount(1);
  await it.click();
  await expect(toast(m, MOCK)).toBeVisible();
  await expect(ctx(m), '메뉴 닫힘').toBeHidden();
  expect(m.url(), '주소 그대로(다른 화면으로 가지 않음)').toBe(url);
  await expect(m.locator('#savest'), '모델을 바꾸지 않음').not.toContainText('저장 중');
});

test('[F-1229] 알림 두 개가 함께 뜨면 위아래로 쌓이고 서로 겹치거나 글이 잘리지 않는다(목업 .toasts 세로 쌓기 · 간격 8)', async ({ browser }) => {
  const MOCK = '제약조건 이름을 명명 템플릿대로 다시 만듭니다(목업) — 시스템 설정 › 명명 템플릿';
  const m = await model(browser);
  await m.locator('#lp [data-v="P"]').click();
  await expandRow(folder(m, '관계 \\(FK\\)'));
  const fk = m.locator('#tr-obj .k-prel').first();
  for (let i = 0; i < 2; i++) {
    await menuOn(m, fk);
    await mi(m, '이름 규칙 다시 적용').click();
  }
  const ts = m.locator('#toasts .toast', { hasText: MOCK });
  await expect(ts).toHaveCount(2);
  const [a, b] = [(await ts.nth(0).boundingBox())!, (await ts.nth(1).boundingBox())!];
  expect(b.y, '둘째는 첫째 아래').toBeGreaterThanOrEqual(a.y + a.height + 7);
  for (const t of [ts.nth(0), ts.nth(1)]) {
    // 글 칸이 잘리지 않음(안 보이는 넘침 없음) · 알림 안에 들어 있음
    const fit = await t.evaluate((el) => {
      const tx = el.querySelector('.tx') as HTMLElement;
      const r = el.getBoundingClientRect(), q = tx.getBoundingClientRect();
      return { over: tx.scrollHeight - tx.clientHeight, inside: q.top >= r.top - 0.5 && q.bottom <= r.bottom + 0.5 };
    });
    expect(fit, '글이 알림 안에 다 보임').toEqual({ over: 0, inside: true });
    await expect(t).toBeInViewport({ ratio: 1 });
  }
});

/* ───────── 모델 화면 연동 ───────── */
test('[BH-_shell-103] 엔터티 행을 캔버스로 끌기 — 같은 영역은 지금 보기에 배치', async ({ browser }) => {
  const p = await model(browser, '&view=v1');
  await expect(p.locator('#cv [id="n-e7"]')).toHaveCount(0);
  const a = (await ent(p, '휴가').boundingBox())!, c = (await p.locator('#cv').boundingBox())!;
  await p.mouse.move(a.x + 60, a.y + a.height / 2);
  await p.mouse.down();
  await p.mouse.move(c.x + c.width / 2, c.y + c.height / 2, { steps: 12 });
  await expect(p.locator('#cv')).toHaveClass(/placing/);
  await p.mouse.move(c.x + c.width / 2 + 5, c.y + c.height / 2 + 5, { steps: 3 });
  await p.mouse.up();
  await expect(p.locator('#cv [id="n-e7"]')).toBeVisible();
});
test('[BH-_shell-103] 다른 영역 엔터티를 끌어 놓으면 참조로 추가 — 모델 화면이 참조 가져오기로 처리(T-P5-105 · BH-model-395)', async ({ browser }) => {
  test.setTimeout(300_000);
  // 확정본이 있는 원본 영역(같은 시스템) — 막음 없는 모델을 확정 신청 → 결재선 끝까지 승인
  const SRC = `공유${RUN}`;
  const src = await mkArea('ERP', SRC);
  const own = await newPage(browser, 'tmod');
  const X = { s: 'ex' as const, exReason: '시험 — 표준 예외' };
  const seq = await seed(own, src, [{ id: 's1', name: '공유코드', phys: 'SH_CD', desc: '공유 코드 정보를 관리한다', attrs: [at('s1a', '공유코드번호', 'SH_CD_NO', { pk: true, nn: true, desc: '공유코드번호를 나타내는 값입니다', ...X })] }]);
  const v = ((await (await own.request.get(`/api/v1/areas/${src}/versions`)).json()) as { items: Array<{ ver: number; rev: number }> }).items[0]!;
  const submit = (n: number) => own.request.post(`/api/v1/areas/${src}/versions/${v.ver}/submit`, { headers: { 'idempotency-key': randomUUID() }, data: { expectedRev: v.rev, expectedSeq: n, title: '트리 참조 원본 확정', why: '트리 참조 원본 확정' } });
  let s = await submit(seq);
  if (s.status() === 409) s = await submit(((await s.json()) as { detail?: { frozenSeq?: number } }).detail?.frozenSeq ?? seq);
  expect(s.status(), `확정 신청 — ${await s.text()}`).toBe(201);
  const docId = ((await s.json()) as { docId: string }).docId;
  for (let i = 0; i < 5; i++) {
    const dd = (await (await own.request.get(`/api/v1/approvals/${docId}`)).json()) as { rev: number; step: string };
    if (dd.step === 'done') break;
    const api = await apiAs(BASE, dd.step === 'da' ? 'tda' : dd.step === 'biz' ? 'tbiz' : 'town');
    try {
      const r = await api.post(`/api/v1/approvals/${docId}/approve`, { headers: { 'If-Match': String(dd.rev) }, data: { why: '트리 시험 승인' } });
      expect(r.status(), `승인(${dd.step}) — ${await r.text()}`).toBe(200);
    } finally {
      await api.dispose();
    }
  }
  const p = await model(browser);
  await expandRow(areaRow(p, SRC));
  await expandRow(p.locator(`[data-k="${src}|egrp"]`));
  await ent(p, '공유코드').dragTo(p.locator('#cv'));
  await expect(toast(p, `‘공유코드’을(를) ${SRC} v1 확정본에서 참조로 가져왔습니다 — 관계만 맺을 수 있고, 준수율에는 세지 않습니다`)).toBeVisible();
  await expect(p.locator('#cv [id="n-s1"]')).toBeVisible();
  // 지금 영역 트리의 ‘다른 영역에서 참조’ 묶음에 들어간다
  await expandRow(p.locator('[data-k="fgrp"]'));
  await expect(ent(p, '공유코드').first()).toBeVisible();
});
test('[BH-_shell-104] 캔버스에서 고르면 트리가 그 행을 펼쳐 강조 · 보이게 스크롤, 초점은 옮기지 않음', async ({ browser }) => {
  const p = await model(browser);
  await p.setViewportSize({ width: 1920, height: 640 });
  await expect(ent(p, '계정참조'), '참조 묶음은 접혀 시작').toHaveCount(0);
  const n = p.locator('#cv [id="n-e8"]');
  await n.focus();
  await n.dispatchEvent('click');
  await expect(ent(p, '계정참조')).toHaveAttribute('aria-selected', 'true');
  await expect(ent(p, '계정참조')).toBeInViewport();
  expect(await p.evaluate(() => !!document.activeElement?.closest('#tr-obj'))).toBe(false);
  // 속성 → 그 엔터티를 펼쳐 속성 행
  const e = p.locator('#cv [id="n-e1"]');
  await e.focus();
  await e.dispatchEvent('click');
  await expect(ent(p, '사원')).toHaveAttribute('aria-selected', 'true');
  await p.locator('#rp tr[data-a="a2"]').click();
  await expect(row(p, 'attr', '부서번호').first()).toHaveAttribute('aria-selected', 'true');
});
test('[BH-_shell-105] 아래 링크 — 시스템 전체 ERD · 모델 엑셀 가져오기 · DDL 가져오기(영역 유지), 지금 화면이면 강조', async ({ browser }) => {
  const p = await model(browser);
  const link = (name: string) => p.locator('nav.mtree a.tl', { hasText: name });
  await expect(link('시스템 전체 ERD')).toHaveAttribute('href', `/model?sys=1&area=${hr}`);
  await expect(link('모델 엑셀 가져오기')).toHaveAttribute('href', `/import-excel?area=${hr}`);
  await expect(link('DDL 가져오기')).toHaveAttribute('href', `/import?area=${hr}`);
  await expect(link('시스템 전체 ERD')).not.toHaveClass(/\bon\b/);
  await link('모델 엑셀 가져오기').click();
  await expect.poll(() => url(p).pathname).toBe('/import-excel');
  // 가져오기 화면에는 트리가 없다(screens.ts) — ‘지금 화면이면 강조’는 시스템 전체 ERD로 본다
  await expect(tree(p)).toHaveCount(0);
  await p.goto('/model?sys=1');
  await expect.poll(() => url(p).searchParams.get('sys')).toBe('1');
  await expect(link('시스템 전체 ERD')).toHaveAttribute('aria-current', 'page');
});
test('[BH-_shell-106] 최근 연 엔터티 — 없을 때 안내, 연 뒤 최근 3개 링크(엔터티 · 영역)', async ({ browser }) => {
  const p = await home(browser);
  await expect(p.locator('#tr-rec')).toHaveText('모델에서 엔터티를 열면 여기에 남습니다');
  for (const id of ['e1', 'e2', 'e3', 'e4']) {
    await p.goto(`/model?area=${hr}&focus=${id}`);
    await expect(p.locator('#rp')).toBeVisible({ timeout: 30_000 });
    await expect(p.locator('#tr-rec a')).not.toHaveCount(0);
  }
  await p.goto('/');
  await expect(p.locator('#tr-rec a .tt')).toHaveText(['근태', '급여', '부서']);
  await expect(p.locator('#tr-rec a .tn').first()).toHaveText(HR);
  await p.locator('#tr-rec a').nth(2).click();
  await expect.poll(() => url(p).pathname + url(p).search).toBe(`/model?area=${hr}&focus=e2`);
});
test('[BH-_shell-107] [«] · Ctrl+B — 아이콘 레일로 접고 펼침, 사용자별 저장 · 입력 칸에서는 안 됨', async ({ browser }) => {
  const p = await home(browser);
  await p.locator('#tr-col').click();
  await expect(appCls(p)).toHaveClass(/treemin/);
  await expect.poll(() => widthOf(p)).toBe(56);
  const rail = p.locator('.tmini');
  await expect(rail.getByRole('link', { name: '시스템 홈' })).toBeVisible();
  await expect(rail.getByRole('link', { name: `업무 영역 ${HR}` })).toContainText('인사');
  await expect(rail.getByRole('link', { name: '시스템 전체 ERD' })).toBeVisible();
  await expect(rail.getByRole('link', { name: /가져오기/ })).toBeVisible();
  await p.reload();
  await expect(appCls(p)).toHaveClass(/treemin/);
  await p.locator('body').press('Control+b');
  await expect(appCls(p)).not.toHaveClass(/treemin/);
  await p.locator('#tr-q').press('Control+b');
  await expect(appCls(p), '입력 칸에서는 접지 않음').not.toHaveClass(/treemin/);
});
test('[BH-_shell-108] 접힌 레일의 [»] — 트리 펼침, [«]로 초점', async ({ browser }) => {
  const p = await home(browser);
  await p.locator('#tr-col').click();
  await expect(p.locator('#tr-exp')).toBeFocused();
  await p.locator('#tr-exp').click();
  await expect(appCls(p)).not.toHaveClass(/treemin/);
  await expect(p.locator('#tr-col')).toBeFocused();
});
test('[BH-_shell-109] 고른 적 없이 모델 화면을 1920 미만으로 열면 접힌 채, &tree=1이면 펼친 채', async ({ browser }) => {
  const p = await model(browser, '', 'tmod', 1800);
  await expect(appCls(p)).toHaveClass(/treemin/);
  const t = await model(browser, '&tree=1', 'tmod', 1800);
  await expect(appCls(t)).not.toHaveClass(/treemin/);
  const w = await model(browser);
  await expect(appCls(w)).not.toHaveClass(/treemin/);
});
// 제품 최소 폭 1600(neodb.css :root.frame-fit #app) · 넓은 패널 480이라 남는 폭이 늘 360 이상 — 지금 화면에서는 이 상태를 만들 수 없다(D-091의 BH-model-237 760과 같은 사정).
// 판정 · 접힘은 단위 시험 apps/web/test/model-tree-p3-706.test.ts ‘[BH-_shell-110]’이 덮는다.
test.fixme('[BH-_shell-110] 캔버스 760 + 트리 240이 안 들어가면 트리가 먼저 접힘(기억하지 않음) — 제품 최소 폭에서 만들 수 없음', async ({ browser }) => {
  const p = await model(browser, '&tree=1', 'tmod', 1600);
  await expect(appCls(p)).not.toHaveClass(/treemin/);
  // 오른쪽 작업 패널이 넓어져 남는 폭이 1000보다 좁다 — 제품 최소 폭이 1600이라 패널로 만든다
  const n = p.locator('#cv [id="n-e1"]');
  await n.focus();
  await n.dispatchEvent('click');
  await expect(p.locator('#rp')).toBeVisible();
  await p.locator('#rp-wide').click();
  const panel = (await p.locator('.rpanel.open').first().boundingBox())!.width;
  expect(panel, `전제 — 넓은 패널 ${panel}px`).toBeGreaterThan(600);
  await expect(appCls(p)).toHaveClass(/treemin/);
  expect(await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('neodb-tree-min-'))), '기억하지 않음').toEqual([]);
});
test('[BH-_shell-111] 폭 조절 — 끌기 · ← → 키, 240 ~ 캔버스 760을 남기는 폭, 사용자별 저장(홈은 손잡이 없음 · 400까지)', async ({ browser }) => {
  const p = await model(browser);
  const rs = p.locator('#tr-rs');
  const drag = async (dx: number) => {
    const b = (await tree(p).boundingBox())!;
    const x = b.x + b.width - 2, y = b.y + 500;
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(x + dx, y, { steps: 8 });
    await p.mouse.up();
  };
  expect(await widthOf(p)).toBe(380);
  await drag(60);
  expect(Math.abs((await widthOf(p)) - 440)).toBeLessThanOrEqual(2);
  await drag(-600);
  expect(await widthOf(p)).toBe(240);
  await drag(1500);
  const cv = (await p.locator('#cv').boundingBox())!.width;
  expect(cv, '캔버스 760을 남김').toBeGreaterThanOrEqual(758);
  expect(cv).toBeLessThanOrEqual(764);
  await drag(-1500);
  await rs.focus();
  await p.keyboard.press('ArrowRight');
  await p.keyboard.press('ArrowRight');
  await p.keyboard.press('ArrowLeft');
  expect(await widthOf(p)).toBe(256);
  await expect(rs).toHaveAttribute('aria-valuenow', '256');
  await p.reload();
  await expect(p.locator('#cv [id="n-e3"]')).toBeVisible({ timeout: 30_000 });
  expect(await widthOf(p)).toBe(256);
  await drag(300);
  await p.goto('/');
  await expect(tree(p)).toBeVisible();
  await expect(rs).toBeHidden();
  await expect.poll(() => widthOf(p)).toBe(400);
});
test('[BH-_shell-112] 손잡이 두 번 클릭 — 기본 폭으로 + 토스트', async ({ browser }) => {
  const p = await model(browser);
  await p.locator('#tr-rs').focus();
  await p.keyboard.press('ArrowRight');
  expect(await widthOf(p)).toBe(396);
  const b = (await tree(p).boundingBox())!;
  await p.mouse.dblclick(b.x + b.width - 2, b.y + 500);
  await expect(toast(p, /^트리 폭을 기본 폭으로 되돌렸습니다 · 380px/)).toBeVisible();
  expect(await widthOf(p)).toBe(380);
});
test('[BH-_shell-113] [모델 | 사전] 탭 — 클릭 · ← →, 마지막 탭 기억, 접혀 있으면 펼침', async ({ browser }) => {
  const p = await model(browser);
  await p.locator('#lt-d').click();
  await expect(p.locator('#tp-dict')).toBeVisible();
  await expect(p.locator('#tp-model')).toBeHidden();
  await p.reload();
  await expect(p.locator('#lt-d')).toHaveAttribute('aria-selected', 'true', { timeout: 30_000 });
  await expect(p.locator('#dict-q')).toBeVisible();
  await p.locator('#lt-d').focus();
  await p.keyboard.press('ArrowLeft');
  await expect(p.locator('#lt-m')).toBeFocused();
  await expect(p.locator('#tp-model')).toBeVisible();
  await p.keyboard.press('ArrowRight');
  await expect(p.locator('#lt-d')).toHaveAttribute('aria-selected', 'true');
  await p.locator('#lt-m').click();
  await expandRow(folder(p, '표준 용어'));
  await expandRow(folder(p, '용어'));
  // Alt+1 · 2는 탭을 바꾸지 않는다
  await p.keyboard.press('Alt+2');
  await expect(p.locator('#lt-m')).toHaveAttribute('aria-selected', 'true');
});
