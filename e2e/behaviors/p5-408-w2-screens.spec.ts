// T-P5-408 W2 서버 보강(T-P5-407) 화면 연결 — 실제 서버 · 공동 편집으로 화면을 단언한다.
//   F-1690 시스템 컬럼 [되돌리기] = systemLifeRestoreColumn — 원래 자리 · 원래 값(옛 기본 줄 termId null) (BH-settings-161).
//   F-1689 · D-173 라이브러리 공통 행 — ‘공통’ 업무 영역의 부서기본 · 공통코드기본이 다른 영역 라이브러리 창에 ‘공통 … vN’으로, 가져오기 (BH-model-550).
//   F-1688 감사 화면 보안 값 — 직접 지정 · 도메인으로 되돌림 행의 내용 칸(BH-model-557 · 558).
// 자료는 모두 API · 공동 편집 접속으로 만든다(DB 직접 넣기 없음). DB는 시나리오 훅이 시드 TEMPLATE에서 되돌린다.
import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { ATTR_SECURITY_AUDIT } from '../../packages/domain/src/index';
import { addEntity, addView, setAttr, transactAtomic, type AttrInput } from '../../packages/model-doc/src/index';
import { apiAs } from '../fixtures/dict-changes-data';
import { confirmArea } from '../fixtures/area-admin-data';
import { reflectPhysFor } from '../fixtures/phys-basis';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { CollabClient, sidOf, stopCollab, waitUntil, type CollabHandle } from '../scenarios/collab-server';
import { collabEnvProblem, openAs, startFixedCollab } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', actionTimeout: 10_000 });
test.describe.configure({ mode: 'serial', timeout: 180_000 });

const BASE = `http://localhost:${process.env.WEB_PORT || 5173}`;
const TAG = `S8${Math.floor(Math.random() * 9000 + 1000)}`;
let collab: CollabHandle | null = null;
let adm: APIRequestContext | null = null;
let mod: Page | null = null;
/** 시험 안에서 연 컨텍스트 — 만든 직후 등록하고 그 시험이 끝나면 닫는다(G6 P6 붕괴: 파일 끝까지 쌓이면 렌더러 · 작업 프로세스가 죽는다. 로그인 실패 때도 닫힘). beforeAll의 공용 화면(mod)만 afterAll에서 닫는다 */
const testCtxs: BrowserContext[] = [];
test.afterEach('시험에서 연 컨텍스트 닫기', async () => {
  for (const c of testCtxs.splice(0)) await c.close().catch(() => undefined);
});

test.afterAll('collab 끄기 · 컨텍스트 닫기(DB는 시나리오 훅이 되돌린다)', async () => {
  try {
    await mod?.context().close();
    await adm?.dispose();
  } finally {
    const h = collab;
    collab = null;
    await stopCollab(h);
  }
});
resetScenarioBeforeAll();

/* ---------------- 도우미 ---------------- */
const key = () => ({ 'idempotency-key': randomUUID() });
async function ok<T>(r: Awaited<ReturnType<APIRequestContext['get']>>, what: string, want: number[] = [200]): Promise<T> {
  expect(want, `${what} — ${r.status()} ${await r.text()}`).toContain(r.status());
  return (await r.json()) as T;
}
async function verOf(req: APIRequestContext, area: string): Promise<number> {
  const items = (await ok<{ items: Array<{ ver: number; state: string }> }>(await req.get(`/api/v1/areas/${area}/versions`), '버전 목록')).items;
  return (items.find((x) => x.state === 'edit') ?? items.reduce((a, b) => (b.ver > a.ver ? b : a))).ver;
}
/** 편집자(tmod) 공동 편집 접속으로 갱신 하나 — 저장 ACK까지 */
async function edit(area: string, fn: (d: import('yjs').Doc) => void): Promise<void> {
  const c = await CollabClient.open({ url: collab!.url, name: `model:${area}:${await verOf(mod!.request, area)}`, sid: await sidOf(mod!.context()) });
  try {
    const before = c.acked;
    fn(c.doc);
    await waitUntil(() => c.acked > before || c.of('reject').length > 0, 20_000, '작업본 저장 ACK');
    expect(c.of('reject'), '공동 편집 쓰기 거부 없음').toEqual([]);
  } finally {
    c.destroy();
  }
}
async function mkArea(name: string): Promise<string> {
  return (await ok<{ id: string }>(await adm!.post('/api/v1/systems/ERP/areas', { headers: key(), data: { name } }), `영역 ${name}`, [201])).id;
}
async function newPage(browser: Browser, who: string): Promise<Page> {
  return openAs(browser, BASE, who, (c) => void testCtxs.push(c));
}
const toastWith = (p: Page, t: string | RegExp) => p.locator('#toasts .toast').filter({ hasText: t });
const X = { s: 'ex' as const, exReason: '408 시험 — 표준 예외' };
const at = (id: string, n: string, phys: string, pk = false): AttrInput => ({ id: `${id}-${TAG}`, name: n, phys, type: 'V', len: 10, scale: null, pk, nn: pk, dom: null, desc: `${n}을(를) 나타내는 값입니다`, ...X });

test.beforeAll('준비 — collab · 시스템 ERP · 편집자 접속', async ({ browser }) => {
  test.setTimeout(300_000);
  const problem = collabEnvProblem();
  expect(problem, problem ?? '').toBeNull();
  collab = await startFixedCollab();
  adm = await apiAs(BASE, 'tadm');
  if (!(await adm.get('/api/v1/systems/ERP')).ok()) {
    await ok(await adm.post('/api/v1/systems', { headers: key(), data: { code: 'ERP', name: '통합ERP', dbms: 'Oracle', dbmsVersion: '19c', schema: 'erp' } }), '시스템 ERP', [201]);
  }
  mod = await openAs(browser, BASE, 'tmod');
});

/* ================= F-1690 시스템 컬럼 [되돌리기] ================= */
type Cols = { rev: number; cols: Array<{ termId: string | null; term: string; name: string; type: string; req: boolean }> };
test('[PH-R05][BH-settings-161] 화면 빼기(×) → 토스트 [되돌리기] — 복원 API로 원래 자리 · 원래 값(옛 기본 줄 termId null), 끝에 붙지 않는다', async ({ browser }) => {
  const s0 = await ok<Cols>(await adm!.get('/api/v1/system-columns'), '시스템 컬럼');
  expect(s0.cols.length, '시드 세트(가운데 줄을 빼야 자리가 보인다)').toBeGreaterThanOrEqual(3);
  const idx = Math.max(1, s0.cols.findIndex((c, i) => i > 0 && i < s0.cols.length - 1 && c.termId === null));
  const c = s0.cols[idx]!;
  const p = await newPage(browser, 'tadm');
  await p.goto('/settings?sys=ERP#sys');
  const box = p.locator('.set-row').filter({ has: p.locator('#sc-tbl') });
  const rows = box.locator('#sc-body tr');
  await expect(rows.first()).toBeVisible({ timeout: 30_000 });
  await expect(rows).toHaveCount(s0.cols.length);
  const names = async () => (await rows.locator('td:nth-child(3)').allTextContents()).map((t) => t.trim());
  expect(await names()).toEqual(s0.cols.map((x) => x.name));

  await box.getByRole('button', { name: `${c.term} 빼기` }).click();
  await expect(rows).toHaveCount(s0.cols.length - 1);
  const t = toastWith(p, `시스템 컬럼 ‘${c.term}’(${c.name})을(를) 뺐습니다`);
  await expect(t).toBeVisible();
  await t.getByRole('button', { name: '되돌리기' }).click();
  await expect(rows).toHaveCount(s0.cols.length);
  // 화면 · 서버 모두 원래 자리 · 원래 값(끝이 아니라 idx번째)
  await expect.poll(names).toEqual(s0.cols.map((x) => x.name));
  const s2 = await ok<Cols>(await adm!.get('/api/v1/system-columns'), '되돌린 뒤');
  expect(s2.cols).toEqual(s0.cols);
  expect(s2.cols[idx]!.termId).toBeNull();
  const a = await ok<{ items: Array<{ act: string; why: string }> }>(await adm!.get('/api/v1/audit/events?limit=50'), '감사');
  expect(a.items.some((x) => x.act === '설정 변경 — 시스템 컬럼 빼기 되돌림' && x.why.includes(`${idx + 1}번째 자리`))).toBe(true);
});

/* ================= F-1689 · D-173 라이브러리 공통 행 ================= */
test('[RP-R03][BH-model-550] ‘공통’ 업무 영역의 부서기본 · 공통코드기본 — 다른 영역 라이브러리 창에 ‘공통 … vN’ 두 행 · [참조로 가져오기]', async () => {
  test.setTimeout(300_000);
  const cmnName = `공통 ${TAG}`;
  const cmn = await mkArea(cmnName);
  const DEPT = { id: `dept-${TAG}`, name: '부서기본', phys: `${TAG}_DEPT_M`, desc: '부서 정보를 관리한다', ...X, attrs: [at('d1', '부서코드', 'DEPT_CD', true), at('d2', '부서명', 'DEPT_NM')] };
  const CODE = { id: `code-${TAG}`, name: '공통코드기본', phys: `${TAG}_CMMN_CD_M`, desc: '공통코드 정보를 관리한다', ...X, attrs: [at('c1', '코드그룹ID', 'CD_GROUP_ID', true), at('c2', '코드값', 'CD_VAL')] };
  await edit(cmn, (d) => transactAtomic(d, (w) => {
    for (const e of [DEPT, CODE]) addEntity(w, e);
    addView(w, { id: 'all', name: '전체', pos: [{ entity: DEPT.id, x: 160, y: 200 }, { entity: CODE.id, x: 620, y: 200 }] });
  }));
  for (const e of [DEPT, CODE]) await ok(await mod!.request.put(`/api/v1/areas/${cmn}/entity-library/${e.id}`, { headers: key() }), `라이브러리 등록 ${e.name}`);
  await reflectPhysFor(mod!.request, cmn, await verOf(mod!.request, cmn));
  await confirmArea(BASE, mod!.request, cmn, `408 공통 영역 확정 ${TAG}`);
  type Lib = { items: Array<{ areaId: string; entityId: string; base: number }> };
  const lib = await ok<Lib>(await mod!.request.get('/api/v1/systems/ERP/entity-library'), '라이브러리');
  const base = lib.items.find((x) => x.areaId === cmn && x.entityId === DEPT.id)?.base ?? 0;
  expect(base, '공통 영역 확정 판').toBeGreaterThanOrEqual(1);

  // 다른 영역(사용 쪽) — 엔터티 하나를 두고 모델 화면에서 라이브러리 창
  const use = await mkArea(`사용 ${TAG}`);
  const ORD = { id: `ord-${TAG}`, name: '주문', phys: `${TAG}_ORD_M`, desc: '주문 정보를 관리한다', ...X, attrs: [at('o1', '주문번호', 'ORD_NO', true)] };
  await edit(use, (d) => transactAtomic(d, (w) => {
    addEntity(w, ORD);
    addView(w, { id: 'all', name: '전체', pos: [{ entity: ORD.id, x: 160, y: 200 }] });
  }));
  const p = mod!;
  await p.goto(`/model?area=${use}&view=all&focus=${ORD.id}`);
  await expect(p.locator('#lp [data-v="L"]')).toBeVisible({ timeout: 30_000 });
  const more = p.locator('#content .actions').getByRole('button', { name: '더 보기' });
  await more.click();
  await p.getByRole('menuitem', { name: '공통 엔터티 라이브러리' }).click();
  const d = p.getByRole('dialog', { name: /^공통 엔터티 라이브러리 — \d+개$/ });
  await expect(d).toBeVisible();
  const row = (eid: string) => d.locator(`tr[data-lib="${cmn}|${eid}"]`);
  for (const e of [DEPT, CODE]) {
    await expect(row(e.id).locator('td').nth(0)).toHaveText(`${e.name} ${e.phys}`);
    await expect(row(e.id).locator('td').nth(1)).toHaveText(cmnName);
    await expect(row(e.id).locator('td').nth(2)).toHaveText(`v${base}`);
    await expect(row(e.id).getByRole('button', { name: '참조로 가져오기' })).toBeVisible();
  }
  await expect(d).not.toContainText('공통 영역 기준');
  // 가져오기 — 원본 ‘공통’ 영역 확정본에서
  await row(DEPT.id).getByRole('button', { name: '참조로 가져오기' }).click();
  await expect(d).toHaveCount(0);
  await expect(toastWith(p, `‘부서기본’을(를) ${cmnName} v${base} 확정본에서 참조로 가져왔습니다`)).toBeVisible();
  type Uses = { items: Array<{ areaId: string; entityId: string; uses: Array<{ areaId: string; ver: number }> }> };
  await expect
    .poll(async () => (await ok<Uses>(await p.request.get('/api/v1/systems/ERP/entity-library'), '라이브러리')).items.find((x) => x.areaId === cmn && x.entityId === DEPT.id)?.uses.map((x) => [x.areaId, x.ver]), { timeout: 20_000 })
    .toEqual([[use, base]]);
  // 다시 열면 사용처 ‘사용 <TAG> vN’ · 참조 중
  await more.click();
  await p.getByRole('menuitem', { name: '공통 엔터티 라이브러리' }).click();
  await expect(row(DEPT.id).locator('td').nth(3)).toHaveText(`사용 ${TAG} v${base}`);
  await expect(row(DEPT.id).locator('td').nth(5)).toHaveText('참조 중');
  await d.getByRole('button', { name: '닫기' }).click();
});

/* ================= F-1688 감사 화면 보안 값 ================= */
test('[LG-R10][BH-model-557][BH-model-558] 보안 직접 지정 → 감사 화면 내용 칸에 새 구분 · 암호화 · 법정 근거, 되돌림은 ‘도메인 값으로 되돌림 (이전: …)’', async ({ browser }) => {
  const areaName = `보안 ${TAG}`;
  const area = await mkArea(areaName);
  const eid = `sec-${TAG}`;
  await edit(area, (d) => transactAtomic(d, (w) => addEntity(w, { id: eid, name: '주문', phys: `${TAG}_ORD_M`, desc: '주문 정보', attrs: [{ ...at('o1', '주문번호', 'ORD_NO', true) }, at('o2', '전화번호', 'TELNO')] })));
  const SEC = { kind: 'unique' as const, enc: 'two' as const, basis: '개인정보 보호법 제24조', why: '본인 확인에 쓴다' };
  await edit(area, (d) => setAttr(d, eid, `o2-${TAG}`, { sec: SEC }));
  await edit(area, (d) => setAttr(d, eid, `o2-${TAG}`, { sec: null }));

  const p = await newPage(browser, 'tadm');
  await p.goto(`/audit?q=${encodeURIComponent(areaName)}&per=30`);
  const target = `${areaName} › 주문 › 전화번호(TELNO)`;
  const rows = p.locator('#ab tr').filter({ hasText: target });
  await expect(rows).toHaveCount(2, { timeout: 30_000 });
  const cellsOf = async (act: string) => (await rows.filter({ hasText: act }).locator('td').allTextContents()).map((t) => t.trim());
  const set = await cellsOf(ATTR_SECURITY_AUDIT.set);
  expect(set.slice(2, 6)).toEqual([ATTR_SECURITY_AUDIT.set, target, '개인정보 구분 고유식별정보 · 암호화 양방향 · 법정 근거 개인정보 보호법 제24조', SEC.why]);
  const reset = await cellsOf(ATTR_SECURITY_AUDIT.reset);
  expect(reset.slice(2, 6)).toEqual([ATTR_SECURITY_AUDIT.reset, target, '도메인 값으로 되돌림 (이전: 개인정보 구분 고유식별정보 · 암호화 양방향 · 법정 근거 개인정보 보호법 제24조)', '']);
});
