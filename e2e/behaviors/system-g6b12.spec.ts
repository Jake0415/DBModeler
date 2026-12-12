// 시스템 홈(SC-30 · system.html) 화면 동작 E2E — T-P2-G6B12(P2 끝 관문 보강, D-069).
// 기대 근거(목업 = 사양): docs/ux/mockups/system.html(머리 129 ~ 141 · 표 142 ~ 152 · 칩 39 · ⋯ 메뉴 175 ~ 200 · 영역 정보 수정 249 · 250 · 주소 345)
//   + assets/app.js(liveRoleChanged 1424 · staleRoleToast 1428 · areaActWhy 286 ~ 292 · workLabel 710 ~ 713) + behaviors/system.json.
// - 실제 브라우저 · 실제 API. 파일 시작 · 끝에 DB를 시드 TEMPLATE에서 다시 만든다(resetScenarioBeforeAll). 시험 자료는 tadm이 API로 만든다(D-043 — 시드에 catalog 없음).
// - 기대와 구현이 다르면 실패로 둔다(skip · fixme · 기대 완화 없음).
// - W1 밖 행(옮기기 · 복제 · 사용 중지 · 삭제 · 보관함 · 30일 보관 · 모두 옮기기 — T-P2-405 지시서 10줄 · T-P2-401 결정)은 이 파일에서 시험하지 않는다(보고 ‘배정 재검토’).
// - 수정 1(TPG6B12-02 ~ 08): collab(빈 영역 확인 · 확정 신청 고정)과 읽기 worker(엑셀 가져오기 — 엔터티 있는 ‘작업 중’ 영역)를 이 파일이 띄우고 끈다.
//   053 · 025와 023의 Admin · 요청 메뉴 단언은 목업과 충돌 · W1 밖이라 지웠다(배정 재검토). 013 · 032는 결정 (가) — 권한 회수는 세션을 끝낸다.
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';
import { expect, type APIRequestContext, type Browser, type Locator, type Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { apiAs } from '../fixtures/dict-changes-data';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { XLSX_MIME, defXlsx, okRows } from '../fixtures/model-def-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { CollabClient, sidOf, stopCollab, type CollabHandle } from '../scenarios/collab-server';
import { loginWith, openAs, testPassword } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1600, height: 1000 } });
// 계정마다 로그인 화면을 한 번 거치고 칸별 soft 판정이 있어 기본 30초보다 길게
test.describe.configure({ timeout: 90_000 });

const ROOT = resolve(__dirname, '../..');
let collab: CollabHandle | null = null;
// afterAll은 등록 순서대로 돈다 — collab 끄기를 DB 복원(resetScenarioBeforeAll의 afterAll)보다 먼저 등록한다(model-history와 같음)
test.afterAll('collab 끄기', async () => {
  const h = collab;
  collab = null;
  await stopCollab(h);
});
resetScenarioBeforeAll();

/** API · 웹이 시작 때 받은 고정 포트 · 비밀 파일로 collab을 띄운다(e2e/behaviors/model-history.spec.ts 59 ~ 95줄과 같은 방식 — 그 파일은 고치지 않음) */
async function startFixedCollab(): Promise<CollabHandle> {
  const url = process.env.COLLAB_RPC_URL, file = process.env.COLLAB_RPC_SECRET_FILE, ws = process.env.COLLAB_PORT;
  if (!url || !file || !ws) throw new Error('환경: collab RPC 미설정 — COLLAB_PORT · COLLAB_RPC_URL · COLLAB_RPC_SECRET_FILE');
  if (!isAbsolute(file) || relative(resolve(ROOT, 'test-results'), resolve(file)).startsWith('..')) throw new Error('환경: COLLAB_RPC_SECRET_FILE은 test-results/ 아래 절대 경로여야 합니다');
  const win = process.platform === 'win32';
  execFileSync(win ? 'npx.cmd' : 'npx', ['tsc', '-b', 'apps/collab'], { cwd: ROOT, stdio: 'ignore', shell: win });
  const secretFile = resolve(file);
  mkdirSync(resolve(secretFile, '..'), { recursive: true });
  writeFileSync(secretFile, `${randomBytes(24).toString('hex')}\n`, { mode: 0o600 });
  const proc: ChildProcess = spawn(process.execPath, ['--env-file-if-exists=.env', 'apps/collab/dist/main.js'], {
    cwd: ROOT,
    env: { ...process.env, COLLAB_HOST: '127.0.0.1', COLLAB_RPC_PORT: new URL(url).port, COLLAB_RPC_SECRET_FILE: secretFile },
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
  const port = Number(ws);
  return { proc, port, url: `ws://127.0.0.1:${port}`, secretFile };
}

const S =Date.now().toString(36).slice(-4).toUpperCase();
const ERP = { code: 'ERP', name: '통합ERP', dbms: 'Oracle', ver: '19c', schema: 'ERP' };
const RQ = { code: 'RQMS', name: '요구사항관리', dbms: 'PostgreSQL', ver: '16', schema: 'RQMS' };
const NOMO = { code: 'NOMO', name: '무담당시스템', dbms: 'Oracle', ver: '19c', schema: 'NOMO' };
const HR_DESC = '인사 정보 관리';
const PAY_DESC = '급여 기본';
const A = { hr: `인사${S}`, pay: `급여${S}`, rq: `요구${S}` };
const id = { hr: '', pay: '', rq: '' };
let adm: APIRequestContext;

async function mkSystem(api: APIRequestContext, s: typeof ERP) {
  const r = await api.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code: s.code, name: s.name, dbms: s.dbms, dbmsVersion: s.ver, schema: s.schema } });
  expect(r.status(), `시스템 ${s.code} 만들기 — ${await r.text()}`).toBe(201);
}
async function mkArea(api: APIRequestContext, code: string, data: { name: string; description?: string; owner?: string | null }): Promise<string> {
  const r = await api.post(`/api/v1/systems/${code}/areas`, { headers: { 'idempotency-key': randomUUID() }, data });
  expect(r.status(), `영역 ${data.name} 만들기 — ${await r.text()}`).toBe(201);
  return ((await r.json()) as { id: string }).id;
}
interface AreaRow { id: string; name: string; description: string; owner: string | null; off: boolean; systemCode: string; version: { ver: number; state: string } }
async function areasOf(code: string): Promise<AreaRow[]> {
  const r = await adm.get(`/api/v1/systems/${code}/areas`);
  expect(r.status(), `영역 목록 ${code}`).toBe(200);
  return ((await r.json()) as { items: AreaRow[] }).items;
}

// 계정별 브라우저 컨텍스트(로그인 화면을 실제로 한 번) — 같은 작업자 안에서 다시 쓴다
const pages = new Map<string, Page>();
async function as(browser: Browser, baseURL: string | undefined, who: string): Promise<Page> {
  const p = pages.get(who);
  if (p && !p.isClosed()) return p;
  const np = await openAs(browser, baseURL, who);
  pages.set(who, np);
  return np;
}
/** 시스템 홈을 열고 다 그려질 때까지(머리 · 칩 · 표) */
async function home(page: Page, code: string, rest = ''): Promise<void> {
  await page.goto(`/system?system=${code}${rest}`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('group', { name: '작성 상태' })).toBeVisible();
  await page.waitForLoadState('networkidle');
}
const addBtn = (p: Page) => p.getByRole('button', { name: '업무 영역', exact: true });
// 머리의 [시스템 전체 ERD](왼쪽 모델 트리에도 같은 이름 링크가 있어 본문으로 좁힌다)
const erdLink = (p: Page) => p.locator('#content').getByRole('link', { name: '시스템 전체 ERD', exact: true });
const newDlg = (p: Page) => p.getByRole('dialog', { name: '새 업무 영역' });
const editDlg = (p: Page) => p.getByRole('dialog', { name: '영역 정보 수정' });
const toasts = (p: Page) => p.locator('#toasts');
const row = (p: Page, areaId: string) => p.locator(`#area-${areaId}`);
const menuBtn = (p: Page, areaId: string) => row(p, areaId).getByRole('button', { name: /관리$/ });
async function openMenu(p: Page, areaId: string): Promise<Locator> {
  await menuBtn(p, areaId).click();
  const m = p.getByRole('menu');
  await expect(m).toBeVisible();
  return m;
}
/** aria-describedby가 가리키는 글 */
async function describedText(el: Locator): Promise<string> {
  const ids = (await el.getAttribute('aria-describedby')) ?? '';
  expect(ids, 'aria-describedby').not.toBe('');
  return el.page().evaluate((list) => list.split(/\s+/).map((x) => document.getElementById(x)?.textContent?.trim() ?? '').join(' ').trim(), ids);
}

test.beforeAll(async ({ baseURL }) => {
  collab = await startFixedCollab();
  adm = await apiAs(baseURL!, 'tadm');
  await mkSystem(adm, ERP);
  await mkSystem(adm, RQ);
  await mkSystem(adm, NOMO);
  id.hr = await mkArea(adm, ERP.code, { name: A.hr, description: HR_DESC, owner: 'tmod' });
  id.pay = await mkArea(adm, ERP.code, { name: A.pay, description: PAY_DESC });
  id.rq = await mkArea(adm, RQ.code, { name: A.rq });
});
test.afterAll(async () => {
  for (const p of pages.values()) await p.context().close().catch(() => undefined);
  pages.clear();
  await adm?.dispose();
});

test.describe('시스템 홈 — 머리', () => {
  test('[BH-system-001] 주소 열기 — 제목 = 시스템 이름 · 배지 ‘DBMS 버전 · 스키마’ · 브라우저 제목 ‘<시스템> · 시스템 홈’', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    await home(p, ERP.code);
    await expect(p.getByRole('heading', { level: 1 })).toHaveText(ERP.name);
    await expect(p.locator('#sys-badge')).toHaveText(`${ERP.dbms} ${ERP.ver} · ${ERP.schema}`);
    await expect(p).toHaveTitle(new RegExp(`^${ERP.name} · 시스템 홈`));
    const a = await as(browser, baseURL, 'tadm');
    await home(a, RQ.code);
    await expect(a.getByRole('heading', { level: 1 })).toHaveText(RQ.name);
    await expect(a.locator('#sys-badge')).toHaveText(`${RQ.dbms} ${RQ.ver} · ${RQ.schema}`);
    await expect(a).toHaveTitle(new RegExp(`^${RQ.name} · 시스템 홈`));
  });

  test('[BH-system-002] settings 가진 Admin — [시스템 설정]이 보이고 누르면 설정 › 시스템(#sys)으로', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tadm');
    await home(p, ERP.code);
    const link = p.getByRole('link', { name: '시스템 설정', exact: true });
    await expect(link).toBeVisible();
    await link.click();
    await expect(p).toHaveURL((u) => u.pathname === '/settings' && u.hash === '#sys');
  });

  test('[BH-system-003] settings 없는 역할 — [시스템 설정] 링크 숨김(DA · 모델러 · 기관 담당자 · 감리 · 업무 담당자)', async ({ browser, baseURL }) => {
    for (const who of ['tda', 'tmod', 'town', 'taud', 'tbiz']) {
      const p = await as(browser, baseURL, who);
      await home(p, ERP.code);
      await expect(erdLink(p), `${who} 머리 그려짐`).toBeVisible();
      await expect(p.getByRole('link', { name: '시스템 설정', exact: true }), `${who} 시스템 설정 숨김`).toHaveCount(0);
    }
  });

  test('[BH-system-004] [시스템 전체 ERD] — model?sys=1로 이동해 영역 묶음 보기(이 시스템 영역 카드)가 열림', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    await home(p, ERP.code);
    await erdLink(p).click();
    await expect(p).toHaveURL((u) => u.pathname === '/model' && u.searchParams.get('sys') === '1');
    const view = p.getByRole('region', { name: '시스템 전체 ERD' });
    await expect(view).toBeVisible({ timeout: 20_000 });
    await expect(view).toContainText(A.hr);
    await expect(view).toContainText(A.pay);
  });

  test('[BH-system-005] [+ 업무 영역] — area.create 있는 담당 모델러 · DA · Admin: ‘새 업무 영역’ 창 · 이름 칸 포커스', async ({ browser, baseURL }) => {
    for (const who of ['tmod', 'tda', 'tadm']) {
      const p = await as(browser, baseURL, who);
      await home(p, ERP.code);
      await expect(addBtn(p), `${who} 버튼`).not.toHaveAttribute('aria-disabled', 'true');
      await addBtn(p).click();
      await expect(newDlg(p), `${who} 창`).toBeVisible();
      await expect(newDlg(p).getByLabel('이름')).toBeFocused();
      await newDlg(p).getByRole('button', { name: '취소', exact: true }).click();
      await expect(newDlg(p)).toBeHidden();
    }
  });

  test('[BH-system-006] [+ 업무 영역] — 역할은 있지만 담당 시스템이 아님: 흐리게 + 이유(툴팁 · aria-describedby) · 누르면 같은 토스트 · 창 안 열림', async ({ browser, baseURL }) => {
    // 모델러(내부 tmodin — 담당 ERP)가 요구사항관리를 열 때
    const p = await as(browser, baseURL, 'tmodin');
    await home(p, RQ.code);
    const why = `내 담당 시스템에 ${RQ.name}가 없어 업무 영역을 만들 수 없습니다`;
    await expect(addBtn(p)).toHaveAttribute('aria-disabled', 'true');
    await expect(addBtn(p)).toHaveAttribute('title', why);
    expect(await describedText(addBtn(p))).toBe(why);
    // aria-disabled 단추는 Playwright가 ‘사용 가능’을 기다리므로 force로 누른다(사용자 클릭과 같음)
    await addBtn(p).click({ force: true });
    await expect(toasts(p)).toContainText(why);
    await expect(newDlg(p)).toHaveCount(0);
    // DA(tda2 — 담당 요구사항관리)가 통합ERP를 열 때
    const d = await as(browser, baseURL, 'tda2');
    await home(d, ERP.code);
    const whyD = new RegExp(`^내 담당 시스템에 ${ERP.name}(이|가) 없어 업무 영역을 만들 수 없습니다$`);
    await expect(addBtn(d)).toHaveAttribute('aria-disabled', 'true');
    await expect(addBtn(d)).toHaveAttribute('title', whyD);
    expect(await describedText(addBtn(d))).toMatch(whyD);
    await addBtn(d).click({ force: true });
    await expect(toasts(d)).toContainText(`내 담당 시스템에 ${ERP.name}`);
    await expect(newDlg(d)).toHaveCount(0);
  });

  test('[BH-system-007] [+ 업무 영역] — 모델러 · DA · Admin 역할이 없음(기관 담당자 · 감리 · 조회만 · 업무 담당자): 버튼 숨김', async ({ browser, baseURL }) => {
    for (const who of ['town', 'taud', 'tview', 'tbiz']) {
      const p = await as(browser, baseURL, who);
      await home(p, ERP.code);
      await expect(p.getByRole('heading', { level: 1 }), `${who} 머리`).toHaveText(ERP.name);
      await expect(addBtn(p), `${who} [+ 업무 영역] 숨김`).toHaveCount(0);
    }
  });
});

test.describe('새 업무 영역 창', () => {
  test('[BH-system-010] 이름이 비었거나 공백만 — [만들기] 비활성, 글자가 있으면 활성', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    await home(p, ERP.code);
    await addBtn(p).click();
    const go = newDlg(p).getByRole('button', { name: '만들기', exact: true });
    await expect(go).toBeDisabled();
    await newDlg(p).getByLabel('이름').fill('   ');
    await expect(go).toBeDisabled();
    await newDlg(p).getByLabel('이름').fill('가');
    await expect(go).toBeEnabled();
  });

  test('[BH-system-011] 이름 입력 후 [만들기] — v1 작업 버전 빈 영역 · model?area=<새 id>로 이동 · 알림', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    await home(p, ERP.code);
    const nm = `새영역${S}`;
    await addBtn(p).click();
    await newDlg(p).getByLabel('이름').fill(nm);
    await newDlg(p).getByRole('button', { name: '만들기', exact: true }).click();
    await expect(p).toHaveURL((u) => u.pathname === '/model' && !!u.searchParams.get('area'));
    await expect(toasts(p)).toContainText(`업무 영역 ‘${nm}’을(를) 만들었습니다 — v1 작업 버전`);
    const made = (await areasOf(ERP.code)).find((a) => a.name === nm);
    expect(made, '만든 영역').toBeTruthy();
    expect(new URL(p.url()).searchParams.get('area')).toBe(made!.id);
    expect(made!.version).toMatchObject({ ver: 1, state: 'edit' });
    // 빈 영역 — 공동 편집 문서(작업본 v1)에 엔터티 · 관계가 없다(TPG6B12-02)
    const ws = await CollabClient.open({ url: collab!.url, name: `model:${made!.id}:1`, sid: await sidOf(p.context()) });
    try {
      expect(ws.doc.getMap('entities').size, '엔터티 0').toBe(0);
      expect(ws.doc.getMap('relations').size, '관계 0').toBe(0);
    } finally {
      ws.destroy();
    }
  });

  test('[BH-system-012] [만들기] — 다른 탭에서 사용자가 바뀐 뒤: 만들지 않고 역할 변경 안내 토스트(새로고침 요청)', async ({ browser, baseURL }) => {
    const p = await openAs(browser, baseURL, 'tmod');
    try {
      await home(p, ERP.code);
      const nm = `탭바뀜${S}`;
      await addBtn(p).click();
      await newDlg(p).getByLabel('이름').fill(nm);
      // 같은 브라우저(같은 세션 쿠키)의 다른 탭에서 다른 계정으로 로그인
      const other = await p.context().newPage();
      expect((await loginWith(other, 'tda', testPassword())).status()).toBe(200);
      await other.close();
      await newDlg(p).getByRole('button', { name: '만들기', exact: true }).click();
      await expect(toasts(p)).toContainText('다른 탭에서 사용자가 바뀌었습니다');
      await expect(toasts(p)).toContainText('새로고침');
      await expect(p).toHaveURL((u) => u.pathname === '/system');
      expect((await areasOf(ERP.code)).some((a) => a.name === nm), '만들지 않음').toBe(false);
    } finally {
      await p.context().close();
    }
  });

  test('[BH-system-014] [만들기] — 이 시스템을 맡은 모델러가 없음: 영역은 만들고 ‘담당 지정이 필요합니다’ 토스트', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tadm');
    await home(p, NOMO.code);
    const nm = `무담당영역${S}`;
    await addBtn(p).click();
    await newDlg(p).getByLabel('이름').fill(nm);
    await newDlg(p).getByRole('button', { name: '만들기', exact: true }).click();
    await expect(toasts(p)).toContainText(`${NOMO.name}을 맡은 모델러가 없어 아무도 이 영역을 편집할 수 없습니다 — 담당 지정이 필요합니다`);
    await expect.poll(async () => (await areasOf(NOMO.code)).some((a) => a.name === nm), { message: '영역은 만들어짐' }).toBe(true);
  });

  test('[BH-system-015] [엑셀로 만들기] — 입력한 이름으로 import-excel?name=<이름>, 이름이 비면 import-excel', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    await home(p, ERP.code);
    const nm = `엑셀${S}`;
    await addBtn(p).click();
    await newDlg(p).getByLabel('이름').fill(nm);
    await newDlg(p).getByRole('link', { name: '엑셀로 만들기', exact: true }).click();
    await expect(p).toHaveURL((u) => u.pathname === '/import-excel' && u.searchParams.get('name') === nm);
    await home(p, ERP.code);
    await addBtn(p).click();
    await newDlg(p).getByRole('link', { name: '엑셀로 만들기', exact: true }).click();
    await expect(p).toHaveURL((u) => u.pathname === '/import-excel' && !u.searchParams.has('name'));
  });

  test('[BH-system-016] [DDL로 만들기] — import로 이동', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    await home(p, ERP.code);
    await addBtn(p).click();
    await newDlg(p).getByRole('link', { name: 'DDL로 만들기', exact: true }).click();
    await expect(p).toHaveURL((u) => u.pathname === '/import');
  });

  test('[BH-system-017] [취소] 또는 Esc — 창이 닫힘', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    await home(p, ERP.code);
    await addBtn(p).click();
    await expect(newDlg(p)).toBeVisible();
    await newDlg(p).getByRole('button', { name: '취소', exact: true }).click();
    await expect(newDlg(p)).toBeHidden();
    await addBtn(p).click();
    await expect(newDlg(p)).toBeVisible();
    await p.keyboard.press('Escape');
    await expect(newDlg(p)).toBeHidden();
  });

  test('[BH-system-018] system#new — area.create 있으면 창 자동 열림 · #new 지워져 새로고침해도 안 열림, 숨김 · 흐리게면 창 없음', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    await home(p, ERP.code, '#new');
    await expect(newDlg(p)).toBeVisible();
    await expect(p).toHaveURL((u) => u.hash === '');
    await p.reload();
    await expect(p.getByRole('heading', { level: 1 })).toHaveText(ERP.name);
    await p.waitForLoadState('networkidle');
    await expect(newDlg(p)).toHaveCount(0);
    // 흐리게(담당 밖 모델러) · 숨김(기관 담당자)
    for (const [who, code] of [['tmodin', RQ.code], ['town', ERP.code]] as const) {
      const q = await as(browser, baseURL, who);
      await home(q, code, '#new');
      await expect(q.getByRole('heading', { level: 1 }), `${who} 머리`).toBeVisible();
      await expect(newDlg(q), `${who} 창 없음`).toHaveCount(0);
    }
  });
});

test.describe('업무 영역 표', () => {
  test('[BH-system-019] 표 — 영역마다 한 행: 이름 링크 · 설명 · 상태 배지 · ‘v1 (확정본 없음)’ · 테이블 수 · 준수율 · 미준수 · 예외 · 담당 · 수정일', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tadm');
    await home(p, ERP.code);
    const r = row(p, id.hr);
    await expect(r).toBeVisible();
    const td = r.locator('td');
    await expect(td.nth(0).getByRole('link', { name: A.hr })).toBeVisible();
    await expect(td.nth(0)).toContainText(HR_DESC);
    // 상태 배지: 엔터티 없는 작업 버전 = ‘작업 전’(app.js workLabel 713)
    // 칸마다 따로 판정(soft) — 어긋난 칸을 모두 보고에 남긴다
    await expect.soft(td.nth(1).locator('.badge'), '상태 배지').toHaveText('작업 전');
    await expect.soft(td.nth(2), '작업 버전').toHaveText('v1 (확정본 없음)');
    await expect.soft(td.nth(3), '테이블 수(빈 영역 0)').toHaveText('0');
    await expect.soft(td.nth(4), '준수율').toHaveText('—');
    await expect.soft(td.nth(5), '미준수').toHaveText('—');
    await expect.soft(td.nth(6), '예외').toHaveText('—');
    // 담당 = 사용자 이름(system.html 150 areaOwnerName)
    await expect.soft(td.nth(7), '담당 이름').toHaveText('시험 모델러(외주)');
    // 수정 = 결재 문서 날짜, 문서 없으면 ‘—’(system.html 150)
    await expect.soft(td.nth(8), '수정일').toHaveText('—');
    // 사용 중인 영역마다 한 행 — 통합ERP 영역 수와 표 행 수가 같다
    const live = (await areasOf(ERP.code)).filter((a) => !a.off);
    await expect(p.locator('#areas tr[id^="area-"]')).toHaveCount(live.length);
  });

  test('[BH-system-020] 아직 모델 화면을 열지 않은 영역 — 준수율 · 미준수 · 예외 ‘—’', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    await home(p, ERP.code);
    const td = row(p, id.pay).locator('td');
    await expect(td.nth(4)).toHaveText('—');
    await expect(td.nth(5)).toHaveText('—');
    await expect(td.nth(6)).toHaveText('—');
  });

  test('[BH-system-021] 이름 링크 · 행 빈 곳 클릭 → model?area=<id>, 행의 버튼(⋯)을 누르면 이동하지 않음', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    const atModel = (u: URL) => u.pathname === '/model' && u.searchParams.get('area') === id.hr;
    await home(p, ERP.code);
    await row(p, id.hr).getByRole('link', { name: A.hr }).click();
    await expect(p).toHaveURL(atModel);
    await home(p, ERP.code);
    await row(p, id.hr).locator('td').nth(3).click();
    await expect(p).toHaveURL(atModel);
    await home(p, ERP.code);
    await menuBtn(p, id.hr).click();
    await expect(p.getByRole('menu')).toBeVisible();
    await expect(p).toHaveURL((u) => u.pathname === '/system');
    // 글자를 끌어 선택 — 설명 글자 위에서 누른 채 끌어 놓는다(같은 칸 안이라 click 이벤트가 난다) → 선택이 있고 주소는 그대로(TPG6B12-04)
    await home(p, ERP.code);
    const desc = row(p, id.hr).getByText(HR_DESC, { exact: true });
    const box = await desc.boundingBox();
    expect(box, '설명 글자 위치').toBeTruthy();
    await p.mouse.move(box!.x + 1, box!.y + box!.height / 2);
    await p.mouse.down();
    await p.mouse.move(box!.x + box!.width - 1, box!.y + box!.height / 2, { steps: 8 });
    await p.mouse.up();
    expect(await p.evaluate(() => window.getSelection()?.toString() ?? ''), '끌어 선택한 글자').not.toBe('');
    await p.waitForTimeout(500);
    await expect(p).toHaveURL((u) => u.pathname === '/system' && u.searchParams.get('system') === ERP.code);
  });

  test('[BH-system-022] system#area-<id>로 도착 — 그 행이 강조 배경 · 왼쪽 띠', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    await home(p, ERP.code, `#area-${id.hr}`);
    await expect(row(p, id.hr)).toBeVisible();
    const style = (areaId: string) =>
      row(p, areaId).evaluate((tr) => {
        const c = tr.querySelectorAll('td');
        return { bg: getComputedStyle(c[1]).backgroundColor, band: getComputedStyle(c[0]).boxShadow + ' ' + getComputedStyle(c[0]).borderLeftWidth + ' ' + getComputedStyle(tr).boxShadow };
      });
    const hl = await style(id.hr), plain = await style(id.pay);
    expect(hl.bg, '강조 배경').not.toBe(plain.bg);
    expect(hl.bg).not.toBe('rgba(0, 0, 0, 0)');
    expect(hl.band, '왼쪽 띠').toMatch(/inset|[1-9]px/);
    expect(plain.band).not.toMatch(/inset/);
  });

});

// 작성 · 결재 상태가 서로 다른 영역(TPG6B12-03 · 05) — 작업 전(빈 영역) · 작업 중(엑셀 가져오기로 엔터티) · 검토 중(확정 신청) · 확정(DA → 최종 승인).
// 데이터는 실제 API로만: model-imports(읽기 worker) · modelVersionsSubmit(collab 고정) · approvalsApprove. ‘작업 완료 · 결재 전’은 작성 상태를 바꾸는 API · 화면이 아직 없어 준비하지 못한다(보고).
test.describe('작성 · 결재 상태 배지 · 칩', () => {
  const W = { doing: '', review: '', confirmed: '' };
  let reviewDoc = '';
  let reviewStep = '';
  const STEP_NAME: Record<string, string> = { da: 'DA 승인', biz: '업무 검토', final: '최종 승인' }; // app.js 209
  const APPROVER: Record<string, string> = { da: 'tda', biz: 'tbiz', final: 'town' };
  /** 한국 날짜 MM-DD(목업 workState 시작 · 완료일 slice(5)) */
  const mmdd = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()).slice(5);

  test.beforeAll(async ({ baseURL }) => {
    test.setTimeout(240_000);
    const mod = await apiAs(baseURL!, 'tmod');
    const worker = await startImportWorker();
    try {
      // 작업 중 — tmod가 엑셀 정의서를 새 영역으로 가져온다(엔터티 2개)
      const name = `작업중${S}`;
      const up = await mod.post(`/api/v1/systems/${ERP.code}/model-imports`, {
        headers: { 'idempotency-key': randomUUID() },
        multipart: { target: 'new_area', areaName: name, file: { name: `${name}.xlsx`, mimeType: XLSX_MIME, buffer: await defXlsx(okRows(`G12${S}`)) } },
      });
      expect(up.status(), `가져오기 올리기 — ${await up.text()}`).toBe(202);
      const imp = ((await up.json()) as { id: string }).id;
      let b = { status: '', rev: 0 };
      await expect.poll(async () => {
        b = ((await (await mod.get(`/api/v1/model-imports/${imp}`)).json()) as { batch: typeof b }).batch;
        return b.status;
      }, { timeout: 60_000, message: '가져오기 읽기' }).toBe('ready');
      const plan = (await (await mod.get(`/api/v1/model-imports/${imp}/plan`)).json()) as { planSeq: number };
      const done = await mod.post(`/api/v1/model-imports/${imp}/commit`, { headers: { 'idempotency-key': randomUUID(), 'if-match': String(b.rev) }, data: { planSeq: plan.planSeq } });
      expect(done.status(), `가져오기 반영 — ${await done.text()}`).toBe(200);
      W.doing = ((await done.json()) as { areaId: string }).areaId;
    } finally {
      stopImportWorker(worker);
    }
    // 검토 중 · 확정 — 빈 영역을 tmod가 확정 신청(서버가 collab으로 작업본을 고정)
    W.review = await mkArea(adm, ERP.code, { name: `검토${S}` });
    W.confirmed = await mkArea(adm, ERP.code, { name: `확정${S}` });
    const submit = async (area: string, title: string): Promise<{ id: string; step: string; rev: number }> => {
      const post = async (seq: number) => {
        const v = ((await (await mod.get(`/api/v1/areas/${area}/versions`)).json()) as { items: Array<{ ver: number; state: string; rev: number }> }).items.find((x) => x.state === 'edit')!;
        return mod.post(`/api/v1/areas/${area}/versions/${v.ver}/submit`, { headers: { 'idempotency-key': randomUUID() }, data: { expectedRev: v.rev, expectedSeq: seq, title, why: title } });
      };
      let r = await post(0);
      if (r.status() === 409) {
        const e = (await r.json()) as { code?: string; detail?: { frozenSeq?: number } };
        if (e.code === 'CONFLICT_STALE_REVISION' && typeof e.detail?.frozenSeq === 'number') r = await post(e.detail.frozenSeq);
      }
      expect(r.status(), `확정 신청 ${title} — ${await r.text()}`).toBe(201);
      const docId = ((await r.json()) as { docId: string }).docId;
      const d = (await (await mod.get(`/api/v1/approvals/${docId}`)).json()) as { step: string; rev: number };
      return { id: docId, step: d.step, rev: d.rev };
    };
    const rv = await submit(W.review, `G12 검토 ${S}`);
    reviewDoc = rv.id;
    reviewStep = rv.step;
    let doc = await submit(W.confirmed, `G12 확정 ${S}`);
    for (let i = 0; i < 4 && doc.step !== 'done'; i++) {
      const who = await apiAs(baseURL!, APPROVER[doc.step]);
      const r = await who.post(`/api/v1/approvals/${doc.id}/approve`, { headers: { 'If-Match': String(doc.rev) }, data: { why: 'G12 준비 승인' } });
      expect(r.status(), `${doc.step} 승인 — ${await r.text()}`).toBe(200);
      const n = (await r.json()) as { step: string; rev: number };
      doc = { id: doc.id, step: n.step, rev: n.rev };
      await who.dispose();
    }
    expect(doc.step, '확정 영역 결재 끝').toBe('done');
    await mod.dispose();
  });

  test('[BH-system-076] 상태 열 — 작성 · 결재 상태를 한 배지로(작업 전 · 작업 중 · 검토 중(단계) · 확정 v1), 검토 중이면 문서 번호, 아래에 완료 {월-일}', async ({ browser, baseURL }) => {
    // 문서 번호는 그 결재 문서를 볼 수 있는 사람에게만 온다(계약 reviewDocId — rules canUserSeeDoc: 결재 중 = 신청자 · 결재선) — 먼저 결재선 밖 tadm으로, 다음에 신청자 tmod로 본다
    const p = await as(browser, baseURL, 'tadm');
    await home(p, ERP.code);
    const cell = (a: string) => row(p, a).locator('td').nth(1);
    await expect.soft(cell(id.hr).locator('.badge'), '빈 영역 = 작업 전').toHaveText('작업 전');
    await expect.soft(cell(W.doing).locator('.badge'), '엔터티 있는 작업 버전 = 작업 중').toHaveText('작업 중');
    await expect.soft(cell(W.review).locator('.badge'), '검토 중(지금 결재 단계)').toHaveText(`검토 중(${STEP_NAME[reviewStep] ?? reviewStep})`);
    // 문서 번호는 그 결재를 볼 수 있는 사람에게만(F-856) — 결재 중에는 신청자 · 결재선만 보므로 tadm에게는 없고 신청자 tmod에게는 있다
    await expect.soft(cell(W.review), '검토 중 — 볼 수 없는 사람에게는 문서 번호 없음').not.toContainText(reviewDoc);
    const req = await as(browser, baseURL, 'tmod');
    await home(req, ERP.code);
    await expect.soft(row(req, W.review).locator('td').nth(1), '검토 중 — 문서 번호').toContainText(reviewDoc);
    // 결재 중 · 확정은 완료일 = 결재 문서 날짜(app.js workState 704 · docDay)
    await expect.soft(cell(W.review), '검토 중 — 완료일').toContainText(`완료 ${mmdd()}`);
    await expect.soft(cell(W.confirmed).locator('.badge'), '확정 v1').toHaveText('확정 v1');
    await expect.soft(cell(W.confirmed), '확정 — 완료일').toContainText(`완료 ${mmdd()}`);
    await expect.soft(cell(W.confirmed), '확정에는 검토 문서 번호 없음').not.toContainText(reviewDoc);
    await expect.soft(cell(id.hr), '작업 전 — 시작 · 완료일 없음').not.toContainText(/시작|완료/);
    // 결재선 밖(관리자) — 배지는 같고 번호는 없다
    const other = await as(browser, baseURL, 'tadm');
    await home(other, ERP.code);
    const oc = row(other, W.review).locator('td').nth(1);
    await expect.soft(oc.locator('.badge'), '결재선 밖 — 배지는 보임').toHaveText(`검토 중(${STEP_NAME[reviewStep] ?? reviewStep})`);
    await expect.soft(oc, '결재선 밖 — 문서 번호 없음').not.toContainText('REQ-');
  });

  test('[BH-system-077] 작성 상태 칩 · ?ws= — 그 상태의 영역만 보이고 칩 옆 ‘{n}개’, ?ws=로 열면 그 칩이 켜진 채', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    await home(p, ERP.code);
    const chips = p.getByRole('group', { name: '작성 상태' }).getByRole('button');
    const visibleIds = async () => (await p.locator('#areas tr[id^="area-"]:visible').evaluateAll((trs) => trs.map((t) => t.id.slice(5)))).sort();
    // system.html 39줄 칩 순서
    await expect.soft(chips, '칩 목록').toHaveText(['전체', '작업 전', '작업 중', '작업 완료 · 결재 전', '검토 중', '확정']);
    const live = (await areasOf(ERP.code)).filter((a) => !a.off).map((a) => a.id);
    const todo = live.filter((x) => ![W.doing, W.review, W.confirmed].includes(x)).sort();
    const cases: Array<[string, string, string[]]> = [
      ['doing', '작업 중', [W.doing]],
      ['review', '검토 중', [W.review]],
      ['confirmed', '확정', [W.confirmed]],
      ['todo', '작업 전', todo],
    ];
    // 칩 클릭 — 상태마다 보이는 행 id · 건수
    for (const [, label, ids] of cases) {
      await home(p, ERP.code);
      const chip = chips.filter({ hasText: new RegExp(`^${label}$`) });
      if ((await chip.count()) !== 1) {
        expect.soft(await chip.count(), `‘${label}’ 칩이 있어야 함`).toBe(1);
        continue;
      }
      await chip.click();
      await expect.soft(chip, `‘${label}’ 칩 켜짐`).toHaveAttribute('aria-pressed', 'true');
      await expect.poll(visibleIds, { message: `‘${label}’ 칩 — 보이는 행` }).toEqual([...ids].sort());
      await expect.soft(p.locator('#ws-n'), `‘${label}’ 건수`).toHaveText(`${ids.length}개`);
    }
    // ?ws= 로 열기
    for (const [ws, label, ids] of cases) {
      await home(p, ERP.code, `&ws=${ws}`);
      const chip = chips.filter({ hasText: new RegExp(`^${label}$`) });
      if ((await chip.count()) === 1) await expect.soft(chip, `?ws=${ws} — ‘${label}’ 칩 켜짐`).toHaveAttribute('aria-pressed', 'true');
      expect.soft(await visibleIds(), `?ws=${ws} — 보이는 행`).toEqual([...ids].sort());
      await expect.soft(p.locator('#ws-n'), `?ws=${ws} — 건수`).toHaveText(`${ids.length}개`);
    }
  });
});

test.describe('업무 영역 ⋯ 메뉴', () => {
  // W1 범위만: 모델러에게 ‘영역 정보 수정’이 보임 · 모델러 · Admin 역할이 없으면 ⋯ 없음. Admin 메뉴(옮기기 · 사용 중지)와 모델러 요청 메뉴는 W1 밖 — 배정 재검토(TPG6B12-07)
  test('[BH-system-023] ⋯ — 모델러에게 ‘영역 정보 수정’이 있고, 모델러 · Admin 역할이 없으면 ⋯ 자체가 없음', async ({ browser, baseURL }) => {
    const m = await as(browser, baseURL, 'tmod');
    await home(m, ERP.code);
    const mm = await openMenu(m, id.hr);
    await expect(mm.getByRole('menuitem', { name: '영역 정보 수정' })).toBeVisible();
    await m.keyboard.press('Escape');
    for (const who of ['tda', 'town', 'taud', 'tbiz']) {
      const p = await as(browser, baseURL, who);
      await home(p, ERP.code);
      await expect(row(p, id.hr), `${who} 행`).toBeVisible();
      await expect(menuBtn(p, id.hr), `${who} ⋯ 없음`).toHaveCount(0);
    }
  });

  test('[BH-system-024] ‘영역 정보 수정’ — 담당 밖 모델러: 흐리게 + 이유(툴팁 · aria-describedby) · 누르면 같은 토스트 · ⋯로 포커스', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmodin');
    await home(p, RQ.code);
    const why = '이 영역을 바꿀 권한이 없습니다(담당 모델러 · Admin)';
    const m = await openMenu(p, id.rq);
    const it = m.getByRole('menuitem', { name: '영역 정보 수정' });
    await expect(it).toHaveAttribute('aria-disabled', 'true');
    await expect(it).toHaveAttribute('title', why);
    expect(await describedText(it)).toBe(why);
    await it.click({ force: true });
    await expect(toasts(p)).toContainText(why);
    await expect(menuBtn(p, id.rq)).toBeFocused();
    await expect(editDlg(p)).toHaveCount(0);
  });

  test('[BH-system-026] ⋯ 항목 실행 — 다른 탭에서 사용자가 바뀐 뒤: ‘권한이 바뀌었습니다 — 새로고침한 뒤 다시 하세요’', async ({ browser, baseURL }) => {
    const p = await openAs(browser, baseURL, 'tmod');
    try {
      await home(p, ERP.code);
      const m = await openMenu(p, id.hr);
      const other = await p.context().newPage();
      expect((await loginWith(other, 'tmodin', testPassword())).status()).toBe(200);
      await other.close();
      await p.bringToFront();
      await m.getByRole('menuitem', { name: '영역 정보 수정' }).click();
      await expect(toasts(p)).toContainText('권한이 바뀌었습니다 — 새로고침한 뒤 다시 하세요');
      await expect(editDlg(p)).toHaveCount(0);
    } finally {
      await p.context().close();
    }
  });
});

test.describe('영역 정보 수정 창 · 창 공통', () => {
  test('[BH-system-027] ‘영역 정보 수정’ — 이름 · 설명 · 담당 모델러(편집 가능한 사용자 + ‘(정하지 않음)’)가 지금 값, 이름 칸 포커스', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    await home(p, ERP.code);
    await (await openMenu(p, id.hr)).getByRole('menuitem', { name: '영역 정보 수정' }).click();
    const d = editDlg(p);
    await expect(d).toBeVisible();
    await expect(d.getByLabel('이름')).toHaveValue(A.hr);
    await expect(d.getByLabel('이름')).toBeFocused();
    await expect(d.getByLabel('설명')).toHaveValue(HR_DESC);
    const owner = d.getByLabel('담당 모델러');
    await expect(owner).toHaveValue('tmod');
    // 후보는 창을 연 뒤 GET /areas/{id}/modeler-candidates로 채운다(SystemPage loadOwnerCandidates) — 응답 전에는 ‘지금 담당 + 나’만 있으니 채워질 때까지 기다린다
    const want = ['시험 모델러(외주)', '시험 모델러(내부)', '시험 겸임(모델러+DA)', '시험 업무 담당자'];
    const labelsNow = async () => (await owner.locator('option').allTextContents()).map((t) => t.trim());
    await expect.poll(async () => { const l = await labelsNow(); return want.filter((nm) => !l.some((x) => x.startsWith(nm))); }, { message: '담당 후보 — 빠진 사용자' }).toEqual([]);
    const labels = await labelsNow();
    expect(labels[0]).toBe('(정하지 않음)');
    // 통합ERP를 편집할 수 있는 사용자(model.edit — 모델러 · 업무 담당자)가 모두 나온다(system.html 197)
    for (const nm of want) expect.soft(labels.some((l) => l.startsWith(nm)), `담당 후보 ${nm} — 지금 목록 ${labels.join(' / ')}`).toBe(true);
    await d.getByRole('button', { name: '취소', exact: true }).click();
  });

  test('[BH-system-028] 이름을 비우고 [저장] — 칸 아래 ‘이름을 입력하세요’ · 오류 표시 · 포커스', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    await home(p, ERP.code);
    await (await openMenu(p, id.hr)).getByRole('menuitem', { name: '영역 정보 수정' }).click();
    const d = editDlg(p);
    const nm = d.getByLabel('이름');
    await nm.fill('');
    await d.getByRole('button', { name: '저장', exact: true }).click();
    await expect(d).toBeVisible();
    expect(await describedText(nm)).toBe('이름을 입력하세요');
    await expect(nm).toHaveAttribute('aria-invalid', 'true');
    await expect(nm).toBeFocused();
    await d.getByRole('button', { name: '취소', exact: true }).click();
  });

  test('[BH-system-029] 같은 시스템에 있는 이름으로 [저장] — ‘이 시스템에 같은 이름의 업무 영역이 있습니다(보관함 포함)’', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    await home(p, ERP.code);
    await (await openMenu(p, id.hr)).getByRole('menuitem', { name: '영역 정보 수정' }).click();
    const d = editDlg(p);
    await d.getByLabel('이름').fill(A.pay);
    await d.getByRole('button', { name: '저장', exact: true }).click();
    await expect(d).toBeVisible();
    await expect.poll(() => describedText(d.getByLabel('이름'))).toBe('이 시스템에 같은 이름의 업무 영역이 있습니다(보관함 포함)');
    expect((await areasOf(ERP.code)).find((a) => a.id === id.hr)?.name).toBe(A.hr);
    await d.getByRole('button', { name: '취소', exact: true }).click();
  });

  test('[BH-system-030] 아무것도 바꾸지 않고 [저장] — 창이 닫히고 ‘바뀐 내용이 없습니다’', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    await home(p, ERP.code);
    await (await openMenu(p, id.hr)).getByRole('menuitem', { name: '영역 정보 수정' }).click();
    await editDlg(p).getByRole('button', { name: '저장', exact: true }).click();
    await expect(editDlg(p)).toBeHidden();
    await expect(toasts(p)).toContainText('바뀐 내용이 없습니다');
  });

  test('[BH-system-051] 영역 창 Esc · [취소] — 창이 닫히고 포커스가 창을 연 ⋯로', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    await home(p, ERP.code);
    for (const how of ['Escape', '취소']) {
      await (await openMenu(p, id.hr)).getByRole('menuitem', { name: '영역 정보 수정' }).click();
      await expect(editDlg(p)).toBeVisible();
      if (how === 'Escape') await p.keyboard.press('Escape');
      else await editDlg(p).getByRole('button', { name: '취소', exact: true }).click();
      await expect(editDlg(p), how).toBeHidden();
      await expect(menuBtn(p, id.hr), `${how} 뒤 포커스`).toBeFocused();
    }
  });

  test('[BH-system-052] system?area=<id>&act=edit — 그 영역의 수정 창이 바로 열림, 항목이 흐리면 이유 토스트만', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    await p.goto(`/system?area=${id.hr}&act=edit`);
    await expect(editDlg(p)).toBeVisible();
    await expect(editDlg(p).getByLabel('이름')).toHaveValue(A.hr);
    await editDlg(p).getByRole('button', { name: '취소', exact: true }).click();
    const q = await as(browser, baseURL, 'tmodin');
    await q.goto(`/system?area=${id.rq}&act=edit`);
    await expect(toasts(q)).toContainText('이 영역을 바꿀 권한이 없습니다(담당 모델러 · Admin)');
    await expect(q.getByRole('heading', { level: 1 })).toHaveText(RQ.name);
    await expect(editDlg(q)).toHaveCount(0);
  });

  test('[BH-system-031] 바꾼 뒤 [저장] — 결재 없이 바로 반영 · ‘업무 영역 정보를 바꿨습니다 · <n>건 · 감사 로그에 기록’ · 감사 ‘업무 영역 정보 수정’(전/후)', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    await home(p, ERP.code);
    const desc = `급여 정산 ${S}`;
    await (await openMenu(p, id.pay)).getByRole('menuitem', { name: '영역 정보 수정' }).click();
    await editDlg(p).getByLabel('설명').fill(desc);
    await editDlg(p).getByRole('button', { name: '저장', exact: true }).click();
    await expect(editDlg(p)).toBeHidden();
    await expect(toasts(p)).toContainText('업무 영역 정보를 바꿨습니다 · 1건 · 감사 로그에 기록');
    await expect(row(p, id.pay).locator('td').first()).toContainText(desc);
    // 새로고침해도 바뀐 값이 남는다(TPG6B12-08)
    await p.reload();
    await expect(row(p, id.pay).locator('td').first()).toContainText(desc);
    await expect(row(p, id.pay).locator('td').first()).not.toContainText(PAY_DESC);
    expect((await areasOf(ERP.code)).find((a) => a.id === id.pay)?.description).toBe(desc);
    // 감사: 이 영역의 ‘업무 영역 정보 수정’ 한 건 — 바뀐 항목 전 → 후(app.js 299 ~ 301: ‘설명 <전> → <후>’)
    const r = await adm.get(`/api/v1/audit/events?period=30&q=${encodeURIComponent(A.pay)}`);
    expect(r.status(), `감사 로그 — ${await r.text()}`).toBe(200);
    const items = ((await r.json()) as { items: Array<{ act: string; target: string; why: string }> }).items;
    const hits = items.filter((e) => e.act === '업무 영역 정보 수정' && e.target.includes(id.pay));
    expect(hits, '이 영역의 감사 ‘업무 영역 정보 수정’ 1건').toHaveLength(1);
    expect(hits[0].target).toBe(`${A.pay} (${id.pay})`);
    expect(hits[0].why, '설명 변경 전 → 후').toBe(`설명 ${PAY_DESC} → ${desc}`);
  });
});

// 실행 시점 권한 — 열어 둔 화면에서 Admin이 그 사람의 담당 시스템을 뺀다(목업 settings.html 702줄 revokeSessions → app.js 77줄 revoked=1.
// 사용 기한 지남은 app.js 126줄 expired=1이라 다른 길이다). 장부 결정 (가): 권한을 빼는 변경은 그 사람의 세션을 끝내므로
// 열린 화면에서 실행하면 로그인 화면(‘계정 상태나 비밀번호가 바뀌어 로그아웃됐습니다’)으로 가고, 만들기 · 저장은 서버에 반영되지 않는다.
// 실시간 알림이 누르기 전에 먼저 로그아웃시켜도 결과 화면은 같다. 파일 끝 DB 복원이 되돌린다.
test.describe('실행 시점 권한 다시 판정', () => {
  test('[BH-system-013][BH-system-032] 열어 둔 창에서 권한이 회수된 뒤 [만들기] · [저장] — 로그인 화면(로그아웃 안내) · 만들기 · 저장 반영 안 됨', async ({ browser, baseURL }) => {
    const ctx = await browser.newContext({ baseURL });
    try {
      const a = await ctx.newPage();
      expect((await loginWith(a, 'tmod', testPassword())).status()).toBe(200);
      await home(a, ERP.code);
      const nm = `회수뒤${S}`;
      await addBtn(a).click();
      await newDlg(a).getByLabel('이름').fill(nm);
      const b = await ctx.newPage();
      await home(b, ERP.code);
      await (await openMenu(b, id.hr)).getByRole('menuitem', { name: '영역 정보 수정' }).click();
      await editDlg(b).getByLabel('설명').fill(`회수 뒤 ${S}`);
      // 담당 시스템 빼기(통합ERP → 요구사항관리만) — 열린 세션이 끝난다
      const up = await adm.patch('/api/v1/users/tmod', { headers: { 'idempotency-key': randomUUID() }, data: { systems: [RQ.code] } });
      expect(up.status(), `담당 시스템 빼기 — ${await up.text()}`).toBe(200);
      await a.bringToFront();
      /** 열린 창의 단추를 누른다 — 실시간 알림이 먼저 로그인 화면으로 보냈으면 누를 단추가 없다(결과 화면은 loggedOut이 똑같이 확인) */
      const press = async (pg: Page, btn: Locator) => {
        await btn.click({ timeout: 10_000 }).catch((e: unknown) => {
          if (new URL(pg.url()).pathname !== '/login') throw e;
        });
      };
      const loggedOut = async (pg: Page, what: string) => {
        await expect(pg, `${what} — 로그인 화면(회수)`).toHaveURL((u) => u.pathname === '/login' && u.searchParams.get('revoked') === '1');
        await expect(pg.getByRole('heading', { level: 1, name: '로그인' })).toBeVisible();
        await expect(pg.getByText('계정 상태나 비밀번호가 바뀌어 로그아웃됐습니다', { exact: false })).toBeVisible();
      };
      await press(a, newDlg(a).getByRole('button', { name: '만들기', exact: true }));
      await loggedOut(a, '013 [만들기]');
      expect((await areasOf(ERP.code)).some((x) => x.name === nm), '013 영역을 만들지 않음').toBe(false);
      await b.bringToFront();
      await press(b, editDlg(b).getByRole('button', { name: '저장', exact: true }));
      await loggedOut(b, '032 [저장]');
      expect((await areasOf(ERP.code)).find((x) => x.id === id.hr)?.description, '032 저장하지 않음').toBe(HR_DESC);
    } finally {
      await ctx.close();
    }
  });
});
