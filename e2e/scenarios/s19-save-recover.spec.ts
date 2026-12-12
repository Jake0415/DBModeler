// S-19 저장 실패 · 연결 끊김 → ‘브라우저에 보관됨’ → 다른 모델로 이동(보관 위치 안내) → 복귀 → 복구 띠 [비교] · 일부 [적용] → 서버 저장 · 사본 정리
//   + 그 사이 동료 변경이면 비교 먼저 · 자동 덮어쓰기 없음, 보관도 실패하면 이동 전 확인, 다른 계정은 사본을 볼 수 없음(T-P2-706, 역할 시나리오 QA).
// 기대 근거(목업 = 사양 — 구현에서 베끼지 않음):
// - docs/ux/02-flows.md §5.6.1 저장 · 검사 원칙(412 ~ 426줄 — 규칙 3 · 저장 표시 4단계 · 복구 사본 · 이동 · 다시 열 때 · 연결 끊김) · 511줄(복구 사본 = 만든 사용자).
// - 목업 docs/ux/mockups/model.html 1736 ~ 1738줄(다시 연결 결과 문구) · 2220 ~ 2222줄(이동 — 보관 위치 토스트 + [복구 사본 보기]) ·
//   2262 ~ 2276줄(복구 띠 — ‘바뀐 항목 n개’ = 비교 창 행 수 · 서버본이 바뀌면 [적용] 숨김(2274줄 rec-apply.hidden = !applyOk) · 띠 버튼은 보조).
// - docs/impl/trace/behaviors/model.json BH-model-029 · 129 · 130 · 031 · 503 · 504 · 505 · 506 · 507 · 509 · 524, mypage.json BH-mypage-065 · 066 · 067 · 068.
// - 권한표 packages/rules PERMS: model.edit(modeler · biz, 담당 시스템). 복구 사본은 권한이 아니라 만든 사용자 · 지금 세션(02-flows 422줄).
// 계정: tmod(모델러 · 외주 · ERP — 편집 · 보관 · 복구) · tmodin(모델러 · 내부 · ERP — 그 사이 서버본 바꾸기 · 사본 못 봄) · tadm(준비 · 서버본 읽기 · 감사).
// 준비: tadm이 API로 시스템 ERP · 영역 ‘급여’(이동 대상)를 만든다(D-043). ‘인사관리’는 tmod가 엑셀 정의서 가져오기(새 업무 영역 — 화면)로 만든다
//   (기존 영역 ‘추가만’ 반영은 아직 막혀 있어(S-15 머리 주석 · D-038) 새 영역 가져오기로 만든다). E1 = 부서 · E2 = 사원(model-def-data okRows).
// collab: 웹은 vite 프록시(/collab → COLLAB_PORT)로 붙으므로 고정 포트로 띄운다(model-history.spec.ts startFixedCollab과 같은 꼴 — collab-server.ts는 끄기만 가져다 씀).
// 연결 끊김: tmod 컨텍스트의 collab WebSocket을 context.routeWebSocket으로 가로채 서버 · 페이지 양쪽을 닫고 새 연결을 바로 닫는다(실제 끊김 → BH-129 띠).
//   context.setOffline은 쓰지 않는다 — 이미 열린 WS를 닫지 않고 HTTP(API)까지 막아 ④ 이동 화면이 열리지 않는다.
// 보관도 실패(⑪): page.addInitScript로 IDBObjectStore.prototype.put(구현 저장소 — recover/store.ts IndexedDB)을 QuotaExceededError로 만든다(제품 코드 그대로).
// 서버 저장 실패(save-failed — BH-030)는 E2E에서 만들 방법이 없어 시험을 만들지 않는다(지시서 ‘미룬 칸’ — 406w 단위 시험 몫).
// 배정 단계로 미룬 칸(시험을 만들지 않음): BH-model-504 [버리고 이동]의 감사 기록 — 화면 사건 감사 API가 구현에 없어 D-067로 P3(조정자 판정 2026-12-08).
//   확인 창 · 이동 · 버린 편집이 서버에 없음은 ⑪에서 그대로 판정한다.
// 판정: 흐름에 꼭 필요한 값은 그 자리에서 단언하고, 목업 · 문서와 다른 점은 gapExpect로 모아 파일 끝 시험이 한꺼번에 판정한다(s15 · s25와 같은 방식).
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { expect, test, type APIRequestContext, type APIResponse, type Browser, type BrowserContext, type Locator, type Page, type WebSocketRoute } from '@playwright/test';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { XLSX_MIME, defXlsx, okRows } from '../fixtures/model-def-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { stopCollab, type CollabHandle } from './collab-server';
import { gapExpect, loginWith, testPassword } from './support';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test.describe.configure({ mode: 'serial' });

// afterAll은 등록 순서대로 돈다 — collab · worker 종료를 DB 복원보다 먼저 등록한다(TP2407-01)
test.afterAll('collab · worker 끄기 · 컨텍스트 닫기', async () => {
  stopImportWorker(worker);
  worker = null;
  for (const c of contexts) await c.close().catch(() => undefined);
  const h = collab;
  collab = null;
  await stopCollab(h);
});

resetScenarioBeforeAll();

const ROOT = resolve(__dirname, '../..');
const ENV = parseEnv(readFileSync(resolve(ROOT, '.env'), 'utf8'));
const BASE = `http://localhost:${process.env.WEB_PORT || ENV.WEB_PORT || 5173}`;
const VIEW = { width: 1920, height: 1080 };
const SHOT_DIR = resolve(ROOT, 'test-results/s706');
const W = { origin: BASE };

const ERP = { code: 'ERP', name: '통합ERP' };
const HR = '인사관리';
const PAY = '급여';
const E1 = '부서';
const E2 = '사원';
const A1 = '부서명';
const A1_NEW = '부서명S19';
const E1_NEW = '부서S19';
const E2_MINE = '사원S19내편집';
const E2_PEER = '사원S19동료';
/** 목업 model.html 2273줄 · BH-505 */
const BAND = '서버에 저장되지 않은 편집이 이 브라우저에 있습니다';
const SAVED = /^저장됨\(서버\) · \d{2}:\d{2}/;

type Id = 'tadm' | 'tmod' | 'tmodin';
const C = {} as Record<Id, BrowserContext>;
const P = {} as Record<Id, Page>;
const contexts: BrowserContext[] = [];
let collab: CollabHandle | null = null;
let worker: ReturnType<typeof spawn> | null = null;
let hrId = '';
let payId = '';
let keyN = 0;
const idem = () => ({ ...W, 'idempotency-key': `s19-${Date.now()}-${keyN++}` });
const api = (id: Id): APIRequestContext => C[id].request;
const json = async <T>(r: APIResponse, status = 200): Promise<T> => {
  expect(r.status(), `${r.url()} — ${await r.text()}`).toBe(status);
  return (await r.json()) as T;
};

const gaps: string[] = [];
const sx = gapExpect(gaps);
const notes: string[] = [];
const note = (s: string) => {
  notes.push(s);
  test.info().annotations.push({ type: '관찰', description: s });
};

// ── collab(고정 포트) ──
async function startFixedCollab(): Promise<CollabHandle> {
  const url = process.env.COLLAB_RPC_URL, file = process.env.COLLAB_RPC_SECRET_FILE, port = process.env.COLLAB_PORT;
  if (!url || !file || !port) throw new Error('환경: collab 변수(COLLAB_PORT · COLLAB_RPC_URL · COLLAB_RPC_SECRET_FILE)가 없습니다 — playwright.config.ts applyCollabEnv');
  const win = process.platform === 'win32';
  execFileSync(win ? 'npx.cmd' : 'npx', ['tsc', '-b', 'apps/collab'], { cwd: ROOT, stdio: 'ignore', shell: win });
  const secretFile = resolve(file);
  mkdirSync(resolve(secretFile, '..'), { recursive: true });
  writeFileSync(secretFile, `${randomBytes(24).toString('hex')}\n`, { mode: 0o600 });
  const proc = spawn(process.execPath, ['--env-file-if-exists=.env', 'apps/collab/dist/main.js'], {
    cwd: ROOT,
    env: { ...process.env, COLLAB_HOST: '127.0.0.1', COLLAB_PORT: port, COLLAB_RPC_PORT: new URL(url).port, COLLAB_RPC_SECRET_FILE: secretFile },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let err = '';
  proc.stderr!.on('data', (b: Buffer) => (err = (err + b.toString()).slice(-2000)));
  try {
    await new Promise<void>((ok, bad) => {
      const t = setTimeout(() => bad(new Error(`collab이 90초 안에 듣기 시작하지 않았습니다 — ${err.slice(-300)}`)), 90_000);
      let out = '';
      proc.stdout!.on('data', (b: Buffer) => {
        out += b.toString();
        if (/COLLAB_LISTENING \d+/.test(out)) {
          clearTimeout(t);
          ok();
        }
      });
      proc.on('exit', (code) => {
        clearTimeout(t);
        bad(new Error(`collab이 끝났습니다(종료 코드 ${code}) — ${err.slice(-300)}`));
      });
    });
  } catch (e) {
    await stopCollab({ proc, port: 0, url: '', secretFile });
    throw e;
  }
  return { proc, port: Number(port), url: `ws://127.0.0.1:${port}`, secretFile };
}

/** 서버본 — tadm(조회)이 모델 화면을 새로 열어 읽은 값(편집본은 스냅숏 API가 계약상 404 — s05 TP2407-05).
 * Node 쪽 CollabClient는 고정 포트 collab에 붙지 못해(첫 실행 — 동기화 · 거부 없이 시간 초과) 화면으로 읽는다. */
async function server(): Promise<{ e1: string; e2: string; attrs1: string[]; names: string[] }> {
  const p = P.tadm;
  await p.goto(`/model?area=${hrId}`);
  await expect(p.locator('#cv [id^="n-"][role="group"]').first()).toBeVisible({ timeout: 30_000 });
  await expect(p.locator('#cv [id^="n-"][role="group"]')).toHaveCount(2);
  const ents = await p.locator('#cv [id^="n-"][role="group"]').evaluateAll((gs) =>
    gs.map((g) => ({ name: (g.getAttribute('aria-label') ?? '').split(',')[0]!, attrs: [...g.querySelectorAll('[data-a]')].map((a) => a.textContent ?? '') })));
  const e1 = ents.find((e) => e.name.startsWith(E1)), e2 = ents.find((e) => e.name.startsWith(E2));
  return { e1: e1?.name ?? '', e2: e2?.name ?? '', attrs1: e1?.attrs ?? [], names: ents.map((e) => e.name).sort() };
}

// ── tmod 연결 끊기(routeWebSocket) ──
const net = { off: false, routes: [] as Array<{ ws: WebSocketRoute; srv: WebSocketRoute }> };
async function offline(): Promise<void> {
  net.off = true;
  for (const r of net.routes.splice(0)) {
    await r.srv.close({ code: 1000, reason: 's19 끊김' }).catch(() => undefined);
    await r.ws.close({ code: 1000, reason: 's19 끊김' }).catch(() => undefined);
  }
}
const online = () => {
  net.off = false;
};

async function shot(p: Page, name: string): Promise<void> {
  await p.screenshot({ path: resolve(SHOT_DIR, `${name}.png`), fullPage: false }).catch(() => undefined);
}

const savest = (p: Page) => p.locator('#savest');
const node = (p: Page, name: string): Locator => p.locator(`#cv [id^="n-"][role="group"][aria-label^="${name},"]`);
const band = (p: Page) => p.locator('#ban-rec');
const lastToast = (p: Page) => p.locator('#toasts .toast').last();
/** 보조 띠가 ‘외 n건’으로 접혀 있으면 편다 */
async function openBanners(p: Page): Promise<void> {
  const more = p.locator('#cv-banner .ban-more');
  if (await more.isVisible().catch(() => false)) await more.click();
}

async function openModel(p: Page, area: string, q = ''): Promise<void> {
  await p.goto(`/model?area=${area}${q}`);
  await expect(p.locator('#cv')).toBeVisible();
  await expect(savest(p)).toHaveText(SAVED, { timeout: 30_000 });
}

async function renameEntity(p: Page, from: string, to: string): Promise<void> {
  await node(p, from).locator('.nh .title').dispatchEvent('dblclick');
  const input = p.locator('input.ren-in');
  await expect(input).toBeVisible();
  await input.fill(to);
  await input.press('Enter');
  await expect(node(p, to)).toBeVisible();
  await p.keyboard.press('Escape');
}

async function renameAttr(p: Page, ent: string, from: string, to: string): Promise<void> {
  await node(p, ent).locator('[data-a]', { hasText: from }).first().dispatchEvent('dblclick');
  const input = p.locator('input.attr-in');
  await expect(input).toBeVisible();
  await input.fill(to);
  await input.press('Enter');
  await expect(node(p, ent).locator('[data-a]', { hasText: to })).toHaveCount(1);
  await p.keyboard.press('Escape');
}

/** 저장 표시 글자의 변화를 페이지 안에서 모은다(‘저장 중’처럼 짧게 지나가는 단계 확인용) */
const SAVE_LOG = () => {
  const w = window as unknown as { __s19: string[] };
  w.__s19 = [];
  setInterval(() => {
    const t = document.querySelector('#savest')?.textContent?.trim() ?? '';
    if (t && w.__s19[w.__s19.length - 1] !== t) w.__s19.push(t);
  }, 30);
};
const saveLog = (p: Page) => p.evaluate(() => (window as unknown as { __s19?: string[] }).__s19 ?? []);

async function loginApi(browser: Browser, id: Id): Promise<void> {
  C[id] = await browser.newContext({ baseURL: BASE, viewport: VIEW });
  contexts.push(C[id]);
  const r = await C[id].request.post('/api/v1/auth/login', { headers: W, data: { id, password: testPassword() } });
  expect(r.status(), `${id} 로그인`).toBe(200);
  P[id] = await C[id].newPage();
}

async function logoutUi(p: Page): Promise<void> {
  await p.getByRole('button', { name: /^사용자 메뉴 · / }).click();
  await p.getByRole('menuitem', { name: '로그아웃', exact: true }).click();
  await expect(p).toHaveURL(/\/error\?code=logout|\/login/);
}

test.beforeAll('collab · worker · 시스템 ERP · 영역 급여(API) · 계정 컨텍스트 · 인사관리(엑셀 가져오기)', async ({ browser }) => {
  test.setTimeout(300_000);
  mkdirSync(SHOT_DIR, { recursive: true });
  collab = await startFixedCollab();
  worker = await startImportWorker();
  await loginApi(browser, 'tadm');
  const s = await api('tadm').post('/api/v1/systems', { headers: idem(), data: { code: ERP.code, name: ERP.name, dbms: 'Oracle', dbmsVersion: '19c', schema: ERP.code } });
  expect(s.status(), `시스템 ERP — ${await s.text()}`).toBe(201);
  payId = (await json<{ id: string }>(await api('tadm').post(`/api/v1/systems/${ERP.code}/areas`, { headers: idem(), data: { name: PAY, description: '', owner: null } }), 201)).id;
  await loginApi(browser, 'tmodin');
  // tmod: 로그인 화면을 실제로 한 번 거친다 · collab WS 가로채기 · 저장 표시 기록
  C.tmod = await browser.newContext({ baseURL: BASE, viewport: VIEW });
  contexts.push(C.tmod);
  await C.tmod.routeWebSocket(/\/collab/, (ws) => {
    if (net.off) {
      void ws.close({ code: 1000, reason: 's19 끊김' }).catch(() => undefined);
      return;
    }
    const srv = ws.connectToServer();
    net.routes.push({ ws, srv });
  });
  await C.tmod.addInitScript(SAVE_LOG);
  P.tmod = await C.tmod.newPage();
  expect((await loginWith(P.tmod, 'tmod', testPassword())).status(), 'tmod 로그인').toBe(200);
  // 인사관리 = 엑셀 정의서 가져오기(새 업무 영역 — S-15 화면 경로)
  const p = P.tmod;
  await p.goto(`/import-excel?system=${ERP.code}&name=${encodeURIComponent(HR)}`);
  await p.locator('#xi-file').setInputFiles({ name: 'S19인사.xlsx', mimeType: XLSX_MIME, buffer: await defXlsx(okRows('S19')) });
  await expect(p.locator('#xi-new')).toHaveValue(HR);
  await p.locator('#xi-next').click();
  await expect(p.locator('#xi-next')).toHaveText('가져오기', { timeout: 60_000 });
  await expect(p.locator('#xi-next')).toBeEnabled();
  await p.locator('#xi-next').click();
  await expect(p.locator('#xi-done-t')).toHaveText(`가져왔습니다 — ${HR} v1 작업 중`, { timeout: 30_000 });
  const href = (await p.getByRole('link', { name: '모델 열기', exact: true }).getAttribute('href')) ?? '';
  hrId = new URL(href, BASE).searchParams.get('area') ?? '';
  expect(hrId, '인사관리 영역 id').not.toBe('');
  stopImportWorker(worker);
  worker = null;
  const sv = await server();
  expect(sv.names, '가져온 엔터티 = 부서 · 사원').toEqual([E1, E2].sort());
});

test('[S-19][BH-model-029] ① 저장 표시 — tmod: 인사관리 E1 이름 고침 → ‘저장 중’ → ‘저장됨(서버) · HH:MM’', async () => {
  const p = P.tmod;
  await openModel(p, hrId);
  await expect(node(p, E1)).toBeVisible();
  await p.evaluate(() => ((window as unknown as { __s19: string[] }).__s19 = []));
  await renameEntity(p, E1, E1_NEW);
  await expect(savest(p)).toHaveText(SAVED, { timeout: 30_000 });
  const log = await saveLog(p);
  note(`① 저장 표시 변화 = ${log.join(' → ')}`);
  await sx(log.includes('저장 중'), '① 편집 뒤 ‘저장 중’ 단계를 거침(BH-029)').toBe(true);
  await sx(savest(p), '① 저장 표시 data-state ok').toHaveAttribute('data-state', 'ok');
  await expect.poll(async () => (await server()).e1, { timeout: 15_000 }).toBe(E1_NEW);
  await shot(p, '01-saved-tmod');
});

test('[S-19][BH-model-129] ② 연결 끊김 — tmod: 위험 띠 + [다시 연결] · 접속자 ‘연결 끊김 · 로컬 보관 중’', async () => {
  const p = P.tmod;
  await offline();
  const off = p.locator('#ban-off');
  await expect(off).toBeVisible({ timeout: 20_000 });
  await expect(off).toContainText('연결 끊김');
  await sx(off, '② 띠 문구(BH-129)').toContainText('서버에 저장되지 않은 편집은 이 브라우저에 복구 사본으로 보관합니다(마이페이지 › 복구 사본)');
  await sx(off, '② 띠 문구 뒤쪽(BH-129)').toContainText('다시 연결되면 서버본이 그대로일 때 바로 저장하고');
  await sx(p.locator('#ban-off-b'), '② [다시 연결]').toHaveText('다시 연결');
  await sx(p.locator('#avcap'), '② 접속자 ‘연결 끊김 · 로컬 보관 중’(BH-129)').toHaveText('연결 끊김 · 로컬 보관 중');
  note(`② 끊는 방법 = context.routeWebSocket(/collab) 서버 · 페이지 양쪽 close(1000) + 새 연결 즉시 close · 띠 문구 = ${(await off.innerText()).replace(/\s+/g, ' ').trim()}`);
  await shot(p, '02-offline-tmod');
});

test('[S-19][BH-model-029][BH-model-509] ③ 끊긴 채 편집 2건 — tmod: ‘브라우저에 보관됨 · 연결 끊김’ · [확정 신청] 흐리게 + 이유', async () => {
  const p = P.tmod;
  await renameAttr(p, E1_NEW, A1, A1_NEW);
  await renameEntity(p, E2, E2_MINE);
  await expect(savest(p)).toHaveText(/^브라우저에 보관됨/, { timeout: 15_000 });
  await sx(savest(p), '③ 저장 표시 ‘브라우저에 보관됨 · 연결 끊김’(BH-129 · 029)').toHaveText('브라우저에 보관됨 · 연결 끊김');
  await sx(savest(p).locator('.sdot'), '③ 빈 호박색 점(kept)').toHaveAttribute('class', /kept/);
  note(`③ 편집 뒤 연결 끊김 띠 = ${(await p.locator('#ban-off').innerText().catch(() => '(없음)')).replace(/\s+/g, ' ').trim()}`);
  const cb = p.locator('#confirm-btn');
  await sx(cb, '③ [확정 신청] 흐리게(BH-509)').toHaveAttribute('aria-disabled', 'true');
  const why = `${(await cb.getAttribute('aria-label').catch(() => '')) ?? ''} ${(await cb.getAttribute('data-tip').catch(() => '')) ?? ''}`;
  note(`③ [확정 신청] 이유 = ${why.trim()}`);
  // 목업 model.html 2212줄 submitHold: 끊긴 동안에는 ‘연결이 끊겨 있습니다 …’가 먼저(ERD-05), 서버 미저장 이유(BH-509 첫 문구)는 그다음
  await sx(why, '③ 이유(목업 2212줄 · BH-509)').toContain('연결이 끊겨 있습니다 — 다시 연결해 서버 저장이 확인된 뒤 신청하세요');
  await sx(p.locator('#toasts .toast', { hasText: '연결이 끊겨 있습니다' }), '③ 누르기 전 이유 토스트 없음').toHaveCount(0);
  await cb.click({ force: true });
  await sx(p.locator('#toasts .toast', { hasText: '연결이 끊겨 있습니다' }).last(), '③ 누르면 이유 토스트(BH-509)').toBeVisible();
  // 끊긴 동안의 편집은 서버에 쓰지 않는다
  const sv = await server();
  expect({ e2: sv.e2, attrs: sv.attrs1.some((a) => a.includes(A1_NEW)) }, '③ 서버본에 끊긴 동안 편집 없음').toEqual({ e2: E2, attrs: false });
  await shot(p, '03-kept-tmod');
});

test('[S-19][BH-model-503] ④ 이동 — tmod: 트리 링크 ‘시스템 전체 ERD’ → 확인 창 없이 이동 + 보관 위치 토스트 → 급여 영역(Enter)', async () => {
  const p = P.tmod;
  await p.locator('nav.mtree a.tl', { hasText: '시스템 전체 ERD' }).click();
  await expect(p).toHaveURL(/\/model\?sys=1/, { timeout: 15_000 });
  await sx(p.getByRole('alertdialog'), '④ 확인 창 없음').toHaveCount(0);
  const t = p.locator('#toasts .toast', { hasText: '이 브라우저에 보관했습니다' }).last();
  await expect(t).toBeVisible({ timeout: 10_000 });
  note(`④ 토스트 = ${(await t.innerText()).replace(/\s+/g, ' ').trim()}`);
  // 목업 model.html 2222줄 · BH-503: ‘… 2건 … 보관 위치: 마이페이지 › 복구 사본(인사관리 · v1)’ + [복구 사본 보기]
  await sx(t, '④ 토스트 문구(BH-503)').toContainText(`서버에 저장되지 않은 편집 2건을 이 브라우저에 보관했습니다 — 보관 위치: 마이페이지 › 복구 사본(${HR} · v1)`);
  const view = t.getByRole('button', { name: '복구 사본 보기' });
  await sx(view, '④ 토스트 [복구 사본 보기](BH-503)').toHaveCount(1);
  await shot(p, '04-moved-tmod');
  // 급여 영역으로 — 시스템 ERD 화면(/model?sys=1)에 영역 상자(.sys-area)가 없어(첫 실행 관찰) 그 화면의 영역 링크(/model?area=급여)로 간다
  note(`④ 시스템 ERD 화면 영역 상자(.sys-area) 수 = ${await p.locator('.sys-area').count()} · 머리 = ${(await p.locator('h1.crumb').innerText().catch(() => '')).trim()}`);
  // 급여 = 모델 트리의 영역 항목 메뉴(Shift+F10) ‘모델 열기’를 Enter로(영역 항목의 Enter는 펼치기 · 접기 — 공용 트리 T-P3-706).
  // 같은 주소의 아이콘 줄 링크(.tm-i — 트리를 접었을 때만 보임)는 고르지 않는다
  const pay = p.locator('#tr-obj .k-area').filter({ hasText: PAY }).first();
  await expect(pay).toBeVisible();
  await pay.focus();
  await p.keyboard.press('Shift+F10');
  const open = p.locator('#tr-ctx').getByRole('menuitem', { name: /^모델 열기/ });
  await expect(open).toBeVisible();
  await open.focus();
  await p.keyboard.press('Enter');
  await expect(p).toHaveURL(new RegExp(`/model\\?area=${payId}`));
  await sx(p.locator('h1.crumb'), '④ 급여 모델 화면').toHaveText(PAY);
  await sx(p.getByRole('alertdialog'), '④ 급여로 갈 때도 확인 창 없음').toHaveCount(0);
});

test('[S-19][BH-mypage-065][BH-mypage-066] ⑤ 마이페이지 › 복구 사본 — tmod: 1행(인사관리 · v1 · 시각 · 2건 · 이유) · [모델에서 열기]', async () => {
  const p = P.tmod;
  await p.goto('/mypage#recovery');
  const rows = p.locator('#rc-body tr:not(.none)');
  await expect(rows).toHaveCount(1, { timeout: 15_000 });
  const r = rows.first();
  await expect(r).toContainText(HR);
  await sx(r, '⑤ 버전 v1').toContainText('v1');
  await sx(r, '⑤ 보관 시각 YYYY-MM-DD HH:MM(BH-066)').toContainText(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}/);
  await sx(r, '⑤ 편집 2건').toContainText('2건');
  await sx(r.getByRole('link', { name: `${HR} v1 모델에서 열기` }), '⑤ [모델에서 열기] 이름(BH-068)').toHaveCount(1);
  await sx(p.locator('#recovery'), '⑤ 안내 문구(BH-065)').toContainText('이 브라우저에만 있습니다');
  note(`⑤ 행 = ${(await r.innerText()).replace(/\s+/g, ' ').trim()}`);
  await shot(p, '05-mypage-tmod');
});

test('[S-19] ⑥ 동료 변경 — tmodin: 그 사이 인사관리 E2 이름을 다른 값으로 → ‘저장됨(서버)’ · 서버본 = tmodin 값', async () => {
  const p = P.tmodin;
  await openModel(p, hrId);
  await renameEntity(p, E2, E2_PEER);
  await expect(savest(p)).toHaveText(SAVED, { timeout: 30_000 });
  await expect.poll(async () => (await server()).e2, { timeout: 15_000 }).toBe(E2_PEER);
  await shot(p, '06-peer-tmodin');
});

test('[S-19][BH-model-505][BH-model-507][BH-mypage-068] ⑦ 복귀 — tmod: 연결 복구 → [모델에서 열기](?recover=1) → 복구 띠 · 서버본 바뀜 = [적용] 없이 [비교] 먼저 · 자동 덮어쓰기 없음', async () => {
  const p = P.tmod;
  online();
  await p.goto('/mypage#recovery');
  const open = p.locator('#rc-body').getByRole('link', { name: `${HR} v1 모델에서 열기` });
  await expect(open).toBeVisible();
  await open.click();
  await expect(p).toHaveURL(new RegExp(`/model\\?area=${hrId}.*recover=1`));
  await expect(savest(p)).toHaveText(new RegExp(`${SAVED.source}`), { timeout: 30_000 });
  // BH-507: ?recover=1이면 복구 띠에 초점(적용이 없으면 [비교])
  // 초점은 띠를 그린 뒤 옮긴다(목업 1492줄 setTimeout 200 → drawRecover(focus)) — 한 번만 읽지 않고 5초까지 기다린다
  // openBanners()([자세히] #ban-toggle 클릭)가 초점을 가져가므로 그 앞에서 확인한다(F-923)
  const cmpFocused = await expect
    .poll(() => p.locator('#rec-cmp').evaluate((el) => el === document.activeElement), { timeout: 5_000 })
    .toBe(true)
    .then(() => true, () => false);
  const activeDesc = await p.evaluate(() => { const a = document.activeElement; return a ? `${a.tagName}#${a.id}` : '없음'; });
  await sx(cmpFocused, `⑦ ?recover=1 초점 = [비교](BH-507) — 지금 초점 ${activeDesc}`).toBe(true);
  await openBanners(p);
  const b = band(p);
  await expect(b).toBeVisible({ timeout: 15_000 });
  const txt = (await p.locator('#ban-rec-t').innerText()).replace(/\s+/g, ' ').trim();
  note(`⑦ 복구 띠 = ${txt}`);
  await expect(p.locator('#ban-rec-t')).toContainText(BAND);
  // 목업 model.html 2273줄: (M/D HH:MM · 바뀐 항목 n개 · 이유)
  await sx(/\(\d{1,2}\/\d{1,2} \d{2}:\d{2} · 바뀐 항목 2개 · [^)]+\)/.test(txt), '⑦ 띠 (시각 · 바뀐 항목 2개 · 이유)(목업 2273줄 · BH-505)').toBe(true);
  // 목업 2274줄: 서버본이 바뀌면 [적용]은 숨김(applyOk = state ok일 때만)
  await sx(p.locator('#rec-apply'), '⑦ 서버본 바뀜 — [적용] 숨김(목업 2274줄)').not.toBeVisible();
  for (const [sel, name] of [['#rec-cmp', '비교'], ['#rec-del', '버리기'], ['#rec-view', '복구 사본 보기']] as const) {
    await sx(p.locator(sel), `⑦ [${name}] 보임`).toBeVisible();
    await sx(p.locator(sel), `⑦ [${name}] 보조 버튼(primary 아님 — 목업 2274줄)`).not.toHaveAttribute('class', /\bprimary\b/);
  }
  // 자동 덮어쓰기 없음 — 화면 · 서버본 E2 = tmodin 값
  await expect(node(p, E2_PEER)).toBeVisible();
  const sv = await server();
  expect({ e2: sv.e2, attr: sv.attrs1.some((a) => a.includes(A1_NEW)) }, '⑦ 자동 덮어쓰기 없음 — 서버본 E2 = tmodin 값 · 보관본 속성 미적용').toEqual({ e2: E2_PEER, attr: false });
  await shot(p, '07-band-tmod');
});

test('[S-19][BH-model-506][BH-model-524] ⑧ [비교] — tmod: 3자 비교 창 · 행 수 = 띠 숫자(2) · E2 ‘양쪽 다 바뀜’ + 서버 쪽 변경 · 기본 해제', async () => {
  const p = P.tmod;
  await p.locator('#rec-cmp').click();
  const dlg = p.getByRole('dialog', { name: /^보관본 비교/ });
  await expect(dlg).toBeVisible();
  const title = (await p.locator('#rc-t').innerText()).trim();
  note(`⑧ 비교 창 제목 = ${title}`);
  await sx(/^보관본 비교 — \d{1,2}\/\d{1,2} \d{2}:\d{2} · v1 보관본 ↔ 지금 서버본 v1$/.test(title), '⑧ 제목 ‘보관본 비교 — <시각> · v1 보관본 ↔ 지금 서버본 v1’(BH-506)').toBe(true);
  const rows = p.locator('#rc-rows tr[data-key]');
  await expect(rows).toHaveCount(2);
  const e2Row = rows.filter({ hasText: E2_MINE });
  await expect(e2Row).toHaveCount(1);
  const e2Txt = (await e2Row.innerText()).replace(/\s+/g, ' ').trim();
  note(`⑧ E2 행 = ${e2Txt}`);
  await sx(e2Row.locator('.badge', { hasText: '양쪽 다 바뀜' }), '⑧ E2 ‘양쪽 다 바뀜’ 배지(BH-506)').toHaveCount(1);
  await sx(e2Txt, '⑧ E2 행에 서버 쪽 변경 값(BH-524 — 이름: A → B)').toContain(E2_PEER);
  await sx(await e2Row.locator('input[type="checkbox"]').isChecked(), '⑧ E2 행 기본 해제(BH-506 · Q-S3)').toBe(false);
  const aRow = rows.filter({ hasText: A1_NEW });
  await expect(aRow, '⑧ E1 속성 행').toHaveCount(1);
  await sx(await aRow.locator('input[type="checkbox"]').isChecked(), '⑧ E1 속성 행 기본 선택').toBe(true);
  await shot(p, '08-compare-tmod');
});

test('[S-19] ⑨ 일부 [적용] — tmod: E1 행만 → 서버 저장 · 서버본 E1 속성 = 보관본 값 · E2 = tmodin 값 · 띠 ‘바뀐 항목 1개’ 남음 · tmodin 화면에도', async () => {
  const p = P.tmod;
  const rows = p.locator('#rc-rows tr[data-key]');
  const aBox = rows.filter({ hasText: A1_NEW }).locator('input[type="checkbox"]');
  const eBox = rows.filter({ hasText: E2_MINE }).locator('input[type="checkbox"]');
  if (!(await aBox.isChecked())) await aBox.check();
  if (await eBox.isChecked()) await eBox.uncheck();
  await p.locator('#rc-ok').click();
  await expect(p.getByRole('dialog', { name: /^보관본 비교/ })).toBeHidden({ timeout: 15_000 });
  const t = p.locator('#toasts .toast', { hasText: '보관본' }).last();
  await expect(t).toBeVisible();
  note(`⑨ 적용 토스트 = ${(await t.innerText()).replace(/\s+/g, ' ').trim()}`);
  await sx(t, '⑨ ‘남은 1개 항목은 보관본에 그대로’(BH-506)').toContainText('남은 1개 항목은 보관본에 그대로');
  await expect(savest(p)).toHaveText(SAVED, { timeout: 30_000 });
  await expect.poll(async () => (await server()).attrs1.some((a) => a.includes(A1_NEW)), { timeout: 15_000 }).toBe(true);
  expect((await server()).e2, '⑨ 서버본 E2 = tmodin 값(고르지 않은 행은 그대로)').toBe(E2_PEER);
  await openBanners(p);
  await expect(band(p)).toBeVisible();
  await sx(p.locator('#ban-rec-t'), '⑨ 띠 ‘바뀐 항목 1개’로 남음(나머지 사본 유지)').toContainText('바뀐 항목 1개');
  await sx(node(P.tmodin, E1_NEW).locator('[data-a]', { hasText: A1_NEW }), '⑨ tmodin 화면에도 E1 속성 변경').toHaveCount(1);
  await shot(p, '09-partial-tmod');
  await shot(P.tmodin, '09-partial-tmodin');
});

test('[S-19][BH-mypage-067] ⑩ 남은 1건 [버리기] — tmod: 띠 사라짐 · 마이페이지 목록 비어 있음 · 서버본 E2 = tmodin 값', async () => {
  const p = P.tmod;
  await p.locator('#rec-del').click();
  await expect(band(p)).toBeHidden({ timeout: 10_000 });
  await sx(p.locator('#toasts .toast', { hasText: '버렸습니다' }).last(), '⑩ ‘…을 버렸습니다’ + [되살리기](BH-505)').toContainText('되살리기');
  await p.goto('/mypage#recovery');
  await expect(p.locator('#rc-body tr.none')).toBeVisible({ timeout: 10_000 });
  await sx(p.locator('#rc-body tr.none'), '⑩ 빈 상태 문구(BH-067)').toContainText('이 브라우저에 보관된 복구 사본이 없습니다 — 서버에 저장되지 않은 편집이 생기면 여기에 보관됩니다');
  await expect(p.locator('#rc-body tr:not(.none)')).toHaveCount(0);
  expect((await server()).e2, '⑩ 서버본 E2 = tmodin 값').toBe(E2_PEER);
  await shot(p, '10-cleared-tmod');
});

test('[S-19][BH-model-504][BH-model-029] ⑪ 보관도 실패 — tmod: 저장소 쓰기 실패 + 끊긴 채 편집 1건 → 링크 · Enter 두 경로 모두 이동하지 않고 확인 창 → [버리고 이동](감사는 D-067 미룬 칸)', async () => {
  const p = await C.tmod.newPage();
  await p.addInitScript(() => {
    IDBObjectStore.prototype.put = function () {
      throw new DOMException('s19 저장 공간 초과', 'QuotaExceededError');
    };
  });
  try {
    await openModel(p, hrId);
    await offline();
    await expect(p.locator('#ban-off')).toBeAttached({ timeout: 20_000 });
    await renameEntity(p, E1_NEW, '부서S19보관실패');
    await expect(savest(p)).toHaveText(/^저장 안 됨/, { timeout: 15_000 });
    note(`⑪ 저장 표시 = ${(await savest(p).innerText()).trim()}`);
    const at = p.url();
    const dlg = p.getByRole('alertdialog');
    const paths: Array<[string, () => Promise<void>]> = [
      ['트리 링크 클릭', () => p.locator('nav.mtree a.tl', { hasText: '시스템 전체 ERD' }).click()],
      ['경로 링크 Enter', async () => {
        await p.locator('#crumb-sys').focus();
        await p.keyboard.press('Enter');
      }],
    ];
    for (const [label, go] of paths) {
      await go();
      await expect(dlg, `⑪ ${label} — 확인 창`).toBeVisible({ timeout: 10_000 });
      expect(p.url(), `⑪ ${label} — 이동하지 않음`).toBe(at);
      await sx(p.locator('#lv-t'), `⑪ ${label} 제목(BH-504)`).toHaveText('저장 안 된 편집을 두고 이동');
      const body = (await p.locator('#lv-d').innerText()).replace(/\s+/g, ' ').trim();
      note(`⑪ ${label} 본문 = ${body}`);
      await sx(/\(으\)로 가려고 합니다\. 서버에 저장하지 못했고 이 브라우저에도 보관하지 못했습니다\([^)]+\)\. 지금 떠나면 이 화면의 편집 1건이 사라집니다\./.test(body), `⑪ ${label} 본문(BH-504)`).toBe(true);
      for (const n of ['머무르기', '버리고 이동', '다시 시도']) await sx(dlg.getByRole('button', { name: n, exact: true }), `⑪ ${label} [${n}]`).toBeVisible();
      await sx(await dlg.getByRole('button', { name: '머무르기', exact: true }).evaluate((el) => el === document.activeElement), `⑪ ${label} 기본 초점 [머무르기](BH-504)`).toBe(true);
      if (label === '트리 링크 클릭') {
        await dlg.getByRole('button', { name: '머무르기', exact: true }).click();
        await expect(dlg).toBeHidden();
        expect(p.url(), '⑪ [머무르기] — 그대로').toBe(at);
      }
    }
    await shot(p, '11-leave-ask-tmod');
    await dlg.getByRole('button', { name: '버리고 이동', exact: true }).click();
    await expect(p).not.toHaveURL(at, { timeout: 10_000 });
    online();
    expect((await server()).e1, '⑪ 버린 편집은 서버에 없음').toBe(E1_NEW);
    // BH-504 [버리고 이동](감사 기록)은 배정 단계로 미룬 칸 — 화면 사건 감사 API가 구현에 없어 D-067로 P3(머리 주석 참고)
  } finally {
    online();
    await p.close().catch(() => undefined);
  }
});

test('[S-19] ⑫ 다른 계정 — tmod가 사본 1개를 남긴 같은 브라우저에서 tmodin 로그인: 띠 없음 · 목록 비어 있음 → tmod 다시 로그인하면 띠 보임', async () => {
  test.setTimeout(120_000);
  const p = P.tmod;
  await openModel(p, hrId);
  await offline();
  await expect(p.locator('#ban-off')).toBeAttached({ timeout: 20_000 });
  await renameEntity(p, E1_NEW, '부서S19사본');
  await expect(savest(p)).toHaveText(/^브라우저에 보관됨/, { timeout: 15_000 });
  await p.locator('nav.mtree a.tl', { hasText: '시스템 전체 ERD' }).click();
  await expect(p).toHaveURL(/\/model\?sys=1/, { timeout: 15_000 });
  online();
  await logoutUi(p);
  expect((await loginWith(p, 'tmodin', testPassword())).status(), 'tmodin 로그인(같은 컨텍스트)').toBe(200);
  await openModel(p, hrId);
  await p.waitForTimeout(1500);
  await openBanners(p);
  await expect(band(p), '⑫ tmodin — 복구 띠 없음(02-flows 422줄)').toHaveCount(0);
  await p.goto('/mypage#recovery');
  await expect(p.locator('#rc-body tr.none'), '⑫ tmodin — 목록 비어 있음').toBeVisible({ timeout: 10_000 });
  await expect(p.locator('#rc-body tr:not(.none)')).toHaveCount(0);
  await shot(p, '12-other-tmodin');
  await logoutUi(p);
  expect((await loginWith(p, 'tmod', testPassword())).status(), 'tmod 다시 로그인').toBe(200);
  await openModel(p, hrId);
  await openBanners(p);
  await expect(band(p), '⑫ tmod — 복구 띠 다시 보임').toBeVisible({ timeout: 15_000 });
  await shot(p, '12-back-tmod');
  // 정리 — 남긴 사본 버리기
  await p.locator('#rec-del').click();
  await expect(band(p)).toBeHidden({ timeout: 10_000 });
});

test('[S-19][BH-model-130][BH-model-031] ⑬ [다시 연결] — tmod: 편집 없이 / 편집 1건 뒤 서버본 그대로 — 결과 문구 · ‘저장됨(서버)’', async () => {
  test.setTimeout(120_000);
  const p = P.tmod;
  await openModel(p, hrId);
  const reconnect = async () => {
    online();
    const b = p.locator('#ban-off-b');
    if (await b.isVisible().catch(() => false)) await b.click().catch(() => undefined);
  };
  // 편집 없이
  await offline();
  await expect(p.locator('#ban-off')).toBeAttached({ timeout: 20_000 });
  await reconnect();
  const t1 = p.locator('#toasts .toast', { hasText: '다시 연결했' }).last();
  await expect(t1).toBeVisible({ timeout: 40_000 });
  await sx(t1, '⑬ 편집 없이 다시 연결(BH-130 · 목업 1736줄)').toContainText('다시 연결했습니다 — 끊긴 동안 내 편집이 없어 그대로입니다');
  await expect(p.locator('#ban-off')).toHaveCount(0, { timeout: 15_000 });
  await expect(savest(p)).toHaveText(SAVED);
  // 편집 1건 뒤(서버본 그대로)
  await p.locator('#toasts .toast').evaluateAll((ts) => ts.forEach((t) => t.remove()));
  await offline();
  await expect(p.locator('#ban-off')).toBeAttached({ timeout: 20_000 });
  await renameEntity(p, E1_NEW, '부서S19재연결');
  await expect(savest(p)).toHaveText(/^브라우저에 보관됨/, { timeout: 15_000 });
  await reconnect();
  const t2 = p.locator('#toasts .toast', { hasText: '다시 연결했' }).last();
  await expect(t2).toBeVisible({ timeout: 40_000 });
  note(`⑬ 편집 1건 뒤 토스트 = ${(await t2.innerText()).replace(/\s+/g, ' ').trim()}`);
  await sx(t2, '⑬ 편집 1건 저장 · 보관본 지움(BH-130 · 목업 1738줄)').toContainText('다시 연결했습니다 — 끊긴 동안의 내 편집 1건을 서버에 저장했습니다 · 이 탭의 브라우저 보관본은 지웠습니다');
  await expect(savest(p)).toHaveText(SAVED, { timeout: 30_000 });
  await expect.poll(async () => (await server()).e1, { timeout: 15_000 }).toBe('부서S19재연결');
  await p.goto('/mypage#recovery');
  await sx(p.locator('#rc-body tr.none'), '⑬ 보관본 지움 — 목록 비어 있음').toBeVisible();
  await shot(p, '13-reconnect-tmod');
});

test('[S-19] 목업 · 문서 대조 판정 — 앞 단계에서 모은 차이가 없어야 한다', async () => {
  for (const n of notes) console.log(`[관찰] ${n}`);
  expect(gaps, gaps.join('\n')).toEqual([]);
});
