// 모델 화면 ERD 이미지 내보내기(T-P3-033 — BH-model-042 · 046 · 047 · 049 ~ 052).
// 기대 근거(목업 = 사양): docs/ux/mockups/model.html 26(#mi-export) · 35 ~ 44(#b-export · #expmenu) · 2657 ~ 2704(열고 닫기 · 공식 산출물 · ex-go 토스트 · 감사),
//   docs/impl/trace/behaviors/model.json 행 문장, 감사 사건 model.erd_export(D-105).
// 데이터: tadm이 API로 시스템 · 영역을 만들고, 모델 내용은 tmod 세션의 공동 편집(collab WS) 쓰기, 확정은 결재 API(DB 직접 쓰기 없음). 이름에 ‘ERDX <RUN>’.
// 공식 산출물은 worker(헤드리스 Chromium)가 이 worktree의 웹 인쇄 화면을 열어 그린다 — 그 시험만 worker를 띄운다.
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { type ChildProcess } from 'node:child_process';
import { expect, test, type APIRequestContext, type Browser, type Download, type Locator, type Page } from '@playwright/test';
import type * as Y from 'yjs';
import { addEntity, addRelation, addView, transactAtomic, type AttrInput } from '../../packages/model-doc/src/index';
import { apiAs } from '../fixtures/dict-changes-data';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { CollabClient, sidOf, stopCollab, waitUntil, type CollabHandle } from '../scenarios/collab-server';
import { collabEnvProblem, startFixedCollab, testPassword } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1600, height: 1000 }, actionTimeout: 10_000 });

const BASE = `http://localhost:${process.env.WEB_PORT || 5173}`;
const SYS = 'ERP';
const OTHER = 'ERDX';
const RUN = randomUUID().slice(0, 6).toUpperCase();
const SCOPE_DENY = '담당 시스템의 ERD만 내보낼 수 있습니다';
const ROLE_DENY = 'ERD 내보내기는 모델러 · DA · 기관 담당자 · 감리만 할 수 있습니다';
let collab: CollabHandle | null = null;
let adm: APIRequestContext | null = null;
let sysName = '';
/** 확정본 없는 영역(작업 중) */
let area = { id: '', name: '' };
const pages: Page[] = [];
/** 시험 안에서 연 화면 — 그 시험이 끝나면 닫는다(G6 P6 붕괴: 파일 끝까지 쌓이면 렌더러 · 작업 프로세스가 죽는다). beforeAll에서 연 공용 화면만 afterAll에서 닫는다 */
const testPages: Page[] = [];
let inTest = false;
const track = (p: Page): void => void (inTest ? testPages : pages).push(p);
test.beforeEach(() => { inTest = true; });
test.afterEach('시험에서 연 컨텍스트 닫기', async () => {
  inTest = false;
  for (const p of testPages.splice(0)) await p.context().close().catch(() => undefined);
});

test.afterAll('collab 끄기 · 컨텍스트 닫기', async () => {
  try {
    for (const p of pages.splice(0)) await p.context().close().catch(() => undefined);
    await adm?.dispose();
    adm = null;
  } finally {
    const h = collab;
    collab = null;
    await stopCollab(h);
  }
});
resetScenarioBeforeAll();
test.beforeEach(() => test.setTimeout(150_000));

test.beforeAll('준비 — collab · 시스템 · 확정본 없는 영역', async ({ browser }) => {
  test.setTimeout(240_000);
  const problem = collabEnvProblem();
  expect(problem, problem ?? '').toBeNull();
  collab = await startFixedCollab();
  adm = await apiAs(BASE, 'tadm');
  for (const [code, name, schema] of [[SYS, '통합ERP', 'erp'], [OTHER, `ERDX 다른시스템 ${RUN}`, 'erdx']] as const) {
    if ((await adm.get(`/api/v1/systems/${code}`)).ok()) continue;
    const r = await adm.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code, name, dbms: 'Oracle', dbmsVersion: '19c', schema } });
    expect(r.status(), `시스템 ${code} 만들기 — ${await r.text()}`).toBe(201);
  }
  sysName = ((await (await adm.get(`/api/v1/systems/${SYS}`)).json()) as { name: string }).name;
  area = await mkArea('내보내기');
  await seedDoc(await newPage(browser, 'tmod'), area.id, (d) => model(d, 'EX'));
});

/* ───────── 도우미 ───────── */
async function mkArea(name: string, sys = SYS): Promise<{ id: string; name: string }> {
  const full = `ERDX ${name} ${RUN}`;
  const r = await adm!.post(`/api/v1/systems/${sys}/areas`, { headers: { 'idempotency-key': randomUUID() }, data: { name: full } });
  expect(r.status(), `영역 ${name} 만들기 — ${await r.text()}`).toBe(201);
  return { id: ((await r.json()) as { id: string }).id, name: full };
}
async function newPage(browser: Browser, id: string): Promise<Page> {
  const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 1600, height: 1000 } });
  const r = await ctx.request.post('/api/v1/auth/login', { data: { id, password: testPassword() } });
  expect(r.status(), `${id} 로그인 상태 만들기`).toBe(200);
  const p = await ctx.newPage();
  track(p);
  return p;
}
async function editVer(req: APIRequestContext, areaId: string): Promise<{ ver: number; rev: number }> {
  const r = await req.get(`/api/v1/areas/${areaId}/versions`);
  expect(r.status(), `버전 목록 — ${await r.text()}`).toBe(200);
  return ((await r.json()) as { items: Array<{ ver: number; state: string; rev: number }> }).items.find((x) => x.state === 'edit')!;
}
async function seedDoc(p: Page, areaId: string, fn: (d: Y.Doc) => void): Promise<void> {
  const { ver } = await editVer(p.request, areaId);
  const ws = await CollabClient.open({ url: collab!.url, name: `model:${areaId}:${ver}`, sid: await sidOf(p.context()) });
  try {
    const before = ws.acked;
    transactAtomic(ws.doc, fn);
    await waitUntil(() => ws.acked > before || ws.of('reject').length > 0, 20_000, '공동 편집 저장 ACK');
    expect(ws.of('reject').map((x) => x.reason), '공동 편집 쓰기 거부 없음').toEqual([]);
  } finally {
    ws.destroy();
  }
}
/** 확정 신청할 수 있는 엔터티 둘 + 관계 — 부모는 왼쪽 위, 자식은 화면 밖(멀리 오른쪽 아래) */
function model(d: Y.Doc, k: string): void {
  const A = (id: string, name: string, phys: string, o: Partial<AttrInput> = {}): AttrInput => ({ id, name, phys, type: 'V', len: 10, scale: null, pk: false, nn: false, dom: null, desc: `${name}을 나타낸다`, s: 'ex', exReason: 'ERDX 시험 — 표준 예외', ...o });
  const p = `e-${k}p-${RUN}`, c = `e-${k}c-${RUN}`;
  addEntity(d, { id: p, name: `${k}부모`, phys: `${k}_PRNT`, desc: `${k} 부모 정보를 관리한다`, attrs: [A(`a-${k}p1`, `${k}부모번호`, `${k}_PRNT_NO`, { pk: true, nn: true })] });
  addEntity(d, { id: c, name: `${k}자식`, phys: `${k}_CHLD`, desc: `${k} 자식 정보를 관리한다`, attrs: [A(`a-${k}c1`, `${k}자식번호`, `${k}_CHLD_NO`, { pk: true, nn: true }), A(`a-${k}c2`, `${k}부모번호`, `${k}_PRNT_NO`, { nn: true })] });
  addView(d, { id: 'all', name: '전체', pos: [{ entity: p, x: 60, y: 60 }, { entity: c, x: 4000, y: 3000 }] });
  addRelation(d, { id: `r-${k}-${RUN}`, from: p, to: c, kind: 'nonid', name: '가지다', card: '0n', opt: 'must', fk: [{ child: `a-${k}c2`, parent: `a-${k}p1` }] });
}
async function confirmModel(req: APIRequestContext, areaId: string): Promise<void> {
  const post = async (seq: number) => {
    const v = await editVer(req, areaId);
    return req.post(`/api/v1/areas/${areaId}/versions/${v.ver}/submit`, { headers: { 'idempotency-key': randomUUID() }, data: { expectedRev: v.rev, expectedSeq: seq, title: 'ERDX 확정', why: 'ERDX 확정' } });
  };
  let r = await post(0);
  if (r.status() === 409) {
    const b = (await r.json()) as { detail?: { frozenSeq?: number } };
    if (typeof b.detail?.frozenSeq === 'number') r = await post(b.detail.frozenSeq);
  }
  expect(r.status(), `확정 신청 — ${await r.text()}`).toBe(201);
  const { docId } = (await r.json()) as { docId: string };
  for (let i = 0; i < 5; i++) {
    const dd = (await (await req.get(`/api/v1/approvals/${docId}`)).json()) as { rev: number; step: string };
    if (dd.step === 'done') return;
    const api = await apiAs(BASE, dd.step === 'da' ? 'tda' : dd.step === 'biz' ? 'tbiz' : 'town');
    try {
      const a = await api.post(`/api/v1/approvals/${docId}/approve`, { headers: { 'If-Match': String(dd.rev) }, data: { why: 'ERDX 승인' } });
      expect(a.status(), `승인(${dd.step}) — ${await a.text()}`).toBe(200);
    } finally {
      await api.dispose();
    }
  }
  throw new Error('결재가 끝나지 않음');
}
async function openModel(p: Page, areaId: string): Promise<void> {
  await p.goto(`/model?area=${areaId}`);
  await expect(p.locator('#ver')).toBeVisible({ timeout: 30_000 });
  await p.waitForLoadState('networkidle');
}
/** 내보내기 메뉴 열기 — ⋯ ‘이미지로 내보내기’(머리 #b-export는 목업 model.css가 숨긴다 — ERD P2-11) */
async function openMenu(p: Page): Promise<Locator> {
  await p.getByRole('button', { name: '더 보기' }).first().click();
  await p.getByRole('menu', { name: '더 보기' }).getByRole('menuitem', { name: '이미지로 내보내기' }).click();
  const m = p.locator('#expmenu');
  await expect(m).toBeVisible();
  return m;
}
async function openExport(p: Page, areaId = area.id): Promise<Locator> {
  await openModel(p, areaId);
  return openMenu(p);
}
/** 엔터티가 그려진 뒤 메뉴를 연다(그림 시험용) */
async function openDrawn(p: Page, k: string, areaId = area.id): Promise<Locator> {
  await openModel(p, areaId);
  await expect(p.locator(`#cv [id="n-e-${k}p-${RUN}"]`)).toBeVisible({ timeout: 20_000 });
  return openMenu(p);
}
const toast = (p: Page, t: string | RegExp): Locator => p.locator('#toasts .toast').filter({ hasText: t }).last();
const fileBase = (a: string): string => `${sysName}_${a}`.replace(/\s*·\s*|\s+/g, '_');
const bytesOf = async (d: Download): Promise<Buffer> => readFileSync((await d.path())!);
/** 파일로 내려받기가 하나도 일어나지 않았는지 — 막음 시험용 */
function countDownloads(p: Page): () => number {
  let n = 0;
  p.on('download', () => n++);
  return () => n;
}
interface AuditRow { act: string; target: string | null; why: string | null; actorId?: string | null }
async function erdAudit(target: string): Promise<AuditRow[]> {
  const r = await adm!.get(`/api/v1/audit/events?q=${encodeURIComponent(target)}&limit=50`);
  expect(r.status(), `감사 읽기 — ${await r.text()}`).toBe(200);
  return ((await r.json()) as { items: AuditRow[] }).items.filter((x) => x.act === '내려받기 — ERD' && x.target === target);
}
/** PNG를 브라우저에서 풀어 크기 · 흰색 아닌 화소 수(빈 그림이 아닌지) */
const pngInfo = (p: Page, b: Buffer) =>
  p.evaluate(async (s) => {
    const img = new Image();
    await new Promise((ok, bad) => ((img.onload = ok), (img.onerror = bad), (img.src = `data:image/png;base64,${s}`)));
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext('2d')!;
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let ink = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i]! < 200) ink++;
    return { w: img.width, h: img.height, ink };
  }, b.toString('base64'));

/* ═════════════ 메뉴 ═════════════ */
test.describe('내보내기 메뉴', () => {
  test('[BH-model-042] ⋯ 더 보기 ‘이미지로 내보내기’ → ⋯ 메뉴가 닫히고 내보내기 메뉴가 열림', async ({ browser }) => {
    const p = await newPage(browser, 'tmod');
    await openModel(p, area.id);
    await p.getByRole('button', { name: '더 보기' }).first().click();
    const m = p.getByRole('menu', { name: '더 보기' });
    await m.getByRole('menuitem', { name: '이미지로 내보내기' }).click();
    await expect(m).toBeHidden();
    await expect(p.locator('#expmenu')).toBeVisible();
  });

  test('[BH-model-046] [내보내기 ▾] — 열고 닫힘 · 메뉴 밖 클릭 · Esc · [취소]면 닫힘', async ({ browser }) => {
    const p = await newPage(browser, 'tmod');
    const m = await openExport(p);
    await m.locator('.caption').last().click();
    await expect(m, '메뉴 안을 누르면 그대로').toBeVisible();
    await p.locator('#cv').click({ position: { x: 400, y: 600 } });
    await expect(m, '밖을 누르면 닫힘').toBeHidden();
    await openMenu(p);
    await p.keyboard.press('Escape');
    await expect(m, 'Esc').toBeHidden();
    await openMenu(p);
    await m.getByRole('button', { name: '취소' }).click();
    await expect(m, '[취소]').toBeHidden();
  });

  test('[BH-model-047] 범위(보이는 영역 · 전체) · 형식(PNG · SVG · PDF) — 누른 버튼 하나만 켜짐', async ({ browser }) => {
    const p = await newPage(browser, 'tmod');
    const m = await openExport(p);
    const scope = m.locator('#ex-scope'), fmt = m.locator('#ex-fmt');
    await expect(scope.locator('button')).toHaveText(['보이는 영역', '전체']);
    await expect(fmt.locator('button')).toHaveText(['PNG', 'SVG', 'PDF']);
    await expect(scope.locator('button.on')).toHaveText(['보이는 영역']);
    await expect(fmt.locator('button.on')).toHaveText(['PNG']);
    for (const n of ['전체', '보이는 영역']) {
      await scope.getByRole('button', { name: n }).click();
      await expect(scope.locator('button.on')).toHaveText([n]);
    }
    for (const n of ['SVG', 'PDF', 'PNG']) {
      await fmt.getByRole('button', { name: n }).click();
      await expect(fmt.locator('button.on')).toHaveText([n]);
    }
  });

  test('[BH-model-049] 확정본이 없는 영역 — ‘공식 산출물’ 확인란 비활성 · 설명', async ({ browser }) => {
    const p = await newPage(browser, 'tmod');
    const m = await openExport(p);
    await expect(m.locator('#ex-official')).toBeDisabled();
    await expect(m.locator('#ex-official-t')).toHaveText('이 업무 영역에는 아직 확정본이 없어 공식 산출물을 만들 수 없습니다');
  });
});

/* ═════════════ 내보내기 ═════════════ */
test.describe('[내보내기]', () => {
  test('[BH-model-050][R-14] 보이는 영역 · PNG — 메뉴 닫힘 · 파일(빈 그림 아님) · 토스트 · 감사 ‘내려받기 — ERD’(파일 이름 · 범위)', async ({ browser }) => {
    const p = await newPage(browser, 'tmod');
    const m = await openDrawn(p, 'EX');
    const name = `${fileBase(area.name)}_논리_ERD.png`;
    expect(await erdAudit(name), '내보내기 전에는 감사 없음').toEqual([]);
    const dl = p.waitForEvent('download');
    await m.locator('#ex-go').click();
    await expect(m).toBeHidden();
    const d = await dl;
    expect(d.suggestedFilename()).toBe(name);
    await expect(toast(p, `보이는 영역 · PNG로 내보냈습니다 — ${name}`)).toBeVisible();
    const b = await bytesOf(d);
    expect(b.subarray(1, 4).toString('latin1'), 'PNG 파일').toBe('PNG');
    const info = await pngInfo(p, b);
    expect(info.ink, '그려진 화소가 있음').toBeGreaterThan(200);
    expect(await erdAudit(name)).toEqual([expect.objectContaining({ act: '내려받기 — ERD', target: name, why: `${sysName} · 보이는 영역` })]);
  });

  test('[BH-model-050] 범위 — 전체 SVG에는 모든 엔터티, 보이는 영역 SVG에는 화면에 보이는 엔터티만', async ({ browser }) => {
    const p = await newPage(browser, 'tmod');
    const m = await openDrawn(p, 'EX');
    const name = `${fileBase(area.name)}_논리_ERD.svg`;
    await m.locator('#ex-fmt').getByRole('button', { name: 'SVG' }).click();
    const one = async (scope: string): Promise<string> => {
      await m.locator('#ex-scope').getByRole('button', { name: scope }).click();
      const dl = p.waitForEvent('download');
      await m.locator('#ex-go').click();
      const d = await dl;
      expect(d.suggestedFilename()).toBe(name);
      await expect(toast(p, `${scope} · SVG로 내보냈습니다 — ${name}`)).toBeVisible();
      return (await bytesOf(d)).toString('utf8');
    };
    const whole = await one('전체');
    for (const t of ['EX부모', 'EX자식', 'PK EX자식번호', 'FK EX부모번호', '가지다']) expect(whole).toContain(`>${t}</text>`);
    await openMenu(p);
    const seen = await one('보이는 영역');
    expect(seen).toContain('>EX부모</text>');
    expect(seen, '화면 밖 엔터티는 파일에 담지 않는다').not.toContain('EX자식');
    expect((await erdAudit(name)).map((x) => x.why).sort()).toEqual([`${sysName} · 보이는 영역`, `${sysName} · 전체`].sort());
  });

  test('[BH-model-050] 전체 · PDF — 한 쪽 PDF 파일', async ({ browser }) => {
    const p = await newPage(browser, 'tmod');
    const m = await openDrawn(p, 'EX');
    await m.locator('#ex-scope').getByRole('button', { name: '전체' }).click();
    await m.locator('#ex-fmt').getByRole('button', { name: 'PDF' }).click();
    const dl = p.waitForEvent('download');
    await m.locator('#ex-go').click();
    const name = `${fileBase(area.name)}_논리_ERD.pdf`;
    const d = await dl;
    expect(d.suggestedFilename()).toBe(name);
    await expect(toast(p, `전체 · PDF로 내보냈습니다 — ${name}`)).toBeVisible();
    const s = (await bytesOf(d)).toString('latin1');
    expect(s.startsWith('%PDF-')).toBe(true);
    expect(s).toContain('/Count 1');
    expect(s.trimEnd().endsWith('%%EOF')).toBe(true);
  });

  test('[BH-model-050] 감사에 남기지 못하면 저장하지 않고 안내', async ({ browser }) => {
    const p = await newPage(browser, 'tmod');
    const m = await openDrawn(p, 'EX');
    const n = countDownloads(p);
    await p.route('**/api/v1/audit/client-events', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ code: 'SERVER_AUDIT_FAILED', message: 'x' }) }));
    await m.locator('#ex-go').click();
    await expect(toast(p, 'ERD를 내보내지 않았습니다')).toBeVisible();
    expect(n()).toBe(0);
  });

  test('[BH-model-050] 공식 산출물 — 범위 전체 · 표제란 미리보기 → 산출물 API(확정본 ERD)로 만들어 내려받음 · 토스트 ‘공식 산출물(v1 확정본 배치·표제란) …’ · 감사 ‘내려받기 — ERD’', async ({ browser }) => {
    test.setTimeout(300_000);
    const a = await mkArea('공식');
    const p = await newPage(browser, 'tmod');
    await seedDoc(p, a.id, (d) => model(d, 'OF'));
    await confirmModel(p.request, a.id);
    let worker: ChildProcess | null = null;
    try {
      worker = await startImportWorker();
      const m = await openDrawn(p, 'OF', a.id);
      await expect(m.locator('#ex-official-t')).toHaveText('확정본(v1) 배치 기준 · 표제란에 버전·확정일·승인자');
      await m.locator('#ex-official').check();
      await expect(m.locator('#ex-scope button.on')).toHaveText(['전체']);
      await expect(m.locator('#ex-title-1')).toHaveText(`${sysName} › ${a.name} · 논리 ERD`);
      await expect(m.locator('#ex-title-2')).toHaveText(/^v1 · 확정 \d{4}-\d{2}-\d{2} · 승인 .+ · REQ-/);
      const clientEvents: string[] = [];
      p.on('request', (r) => {
        if (r.url().endsWith('/audit/client-events')) clientEvents.push(r.url());
      });
      const dl = p.waitForEvent('download', { timeout: 120_000 });
      await m.locator('#ex-go').click();
      await expect(m).toBeHidden();
      const d = await dl;
      // 저장 이름 = 서버가 준 산출물 이름(산출물 화면과 같은 규칙 — TP3033-03)
      const name = `${a.name}_ERD_v1.png`;
      expect(d.suggestedFilename()).toBe(name);
      await expect(toast(p, `공식 산출물(v1 확정본 배치·표제란) 전체 · PNG로 내보냈습니다 — ${name}`)).toBeVisible();
      expect((await pngInfo(p, await bytesOf(d))).ink, '그려진 화소가 있음').toBeGreaterThan(200);
      // 산출물 API 경로 — 감사는 서버가 남긴다(화면 사건은 보내지 않음)
      expect(clientEvents).toEqual([]);
      expect((await erdAudit(name)).map((x) => x.target), '감사 대상 = 저장한 파일 이름').toEqual([d.suggestedFilename()]);
    } finally {
      stopImportWorker(worker);
    }
  });

  test('[BH-model-051] 담당 시스템이 아닌 모델러(tmodin · 다른 시스템 영역) → 내보내지 않고 안내 · 서버도 403', async ({ browser }) => {
    const other = await mkArea('담당밖', OTHER);
    const p = await newPage(browser, 'tmodin');
    const m = await openExport(p, other.id);
    const n = countDownloads(p);
    const sent: string[] = [];
    p.on('request', (r) => {
      if (r.method() === 'POST' && /client-events|\/exports/.test(r.url())) sent.push(r.url());
    });
    await m.locator('#ex-go').click();
    await expect(m).toBeHidden();
    await expect(toast(p, SCOPE_DENY)).toBeVisible();
    expect([n(), sent]).toEqual([0, []]);
    const api = await apiAs(BASE, 'tmodin');
    try {
      const r = await api.post('/api/v1/audit/client-events', { data: { event: 'model.erd_export', areaId: other.id, ver: 1, scope: 'view', format: 'png', mode: 'logical' } });
      expect([r.status(), ((await r.json()) as { code: string }).code]).toEqual([403, 'FORBIDDEN_SCOPE']);
    } finally {
      await api.dispose();
    }
  });

  test('[BH-model-052] 내보내기 역할 없음(tadm — Admin만) → 내보내지 않고 안내 · 서버도 403', async ({ browser }) => {
    const p = await newPage(browser, 'tadm');
    const m = await openExport(p);
    const n = countDownloads(p);
    await m.locator('#ex-go').click();
    await expect(m).toBeHidden();
    await expect(toast(p, ROLE_DENY)).toBeVisible();
    expect(n()).toBe(0);
    const r = await adm!.post('/api/v1/audit/client-events', { data: { event: 'model.erd_export', areaId: area.id, ver: 1, scope: 'view', format: 'png', mode: 'logical' } });
    expect([r.status(), ((await r.json()) as { code: string }).code]).toEqual([403, 'FORBIDDEN']);
  });
});
