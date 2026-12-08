// S-25 업무 검토 결재(FB-7, T-P2-606 — 역할 시나리오 QA)
// 흐름: tmod 인사관리 확정 신청(PN-38) → tda DA 승인 → tbiz 업무 검토 → town 최종 승인 → 확정본. 거부: 할당 밖 영역 · 할당자 없는 영역(3칸) ·
//   업무 담당자는 수정만(확정 신청 불가) · 업무 검토 승인자의 최종 승인 불가 · 업무 검토 반려 · 회수.
// 기대 근거(목업 = 사양 — 구현에서 베끼지 않는다): approvals.html 349 ~ 366(상세 스테퍼 4칸 · ‘업무 담당자(할당 영역)’ · ‘내 차례’) · 708(‘지금은 <역할> 차례입니다’) ·
//   756(승인 창 ‘승인하면 다음 단계 ‘업무 검토’(업무 담당자)로 넘어갑니다.’) · 904 ~ 919(다음 단계 · 토스트) · assets/app.js 2662 docSteps(미니 스테퍼) ·
//   behaviors/approvals.json BH-approvals-168 ~ 172 · 06-fb7-contract §3(23줄 — 할당자 한 명 이상일 때만 업무 검토 단계) · 02-flows §5.7(승인 = 확정 버전 · 반려 = 잠금 해제) ·
//   PERMS(packages/rules/src/perms.ts) model.edit 37 · model.submit 41 · appr.da 58 · appr.biz 59 · appr.final 60.
// 데이터: tadm이 API로 시스템 · 영역을 만들고(D-043), tbiz 할당은 시드 명령(D-044 — seedAreas 한 곳). 모델 내용 · 결재는 화면으로, API는 확인(GET) · 거부 경로에만.
// collab: 확정 신청은 collab 내부 RPC가 필요하다(Playwright webServer에는 collab이 없다). 조정자 결정(606 ask 답) — 이 파일이 collab을 띄우고,
//   API · 웹은 실행 환경 변수 COLLAB_PORT · COLLAB_RPC_URL · COLLAB_RPC_SECRET_FILE(test-results/ 아래)을 받는다. 변수가 없으면 ① 단계가 ‘환경: collab RPC 미설정’으로 실패한다.
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { apiAs } from '../fixtures/dict-changes-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { stopCollab, type CollabHandle } from './collab-server';
import { approveInPanel, auditRows, boxIds, boxRows, getDoc, lastToast, openAs, openDoc, rejectInPanel, testPassword } from './support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1600, height: 1000 } });
resetScenarioBeforeAll();

const ROOT = resolve(__dirname, '../..');
const SHOTS = resolve(ROOT, 'test-results/s25');

// ── collab — 끄기 · 핸들은 407 도우미(collab-server.ts) 그대로. 시작만 여기: 407 startCollab은 포트 0 · 임의 비밀 파일로 고정이라
//    API가 시작 때 받는 COLLAB_RPC_URL · COLLAB_RPC_SECRET_FILE(고정 값)과 맞출 수 없다(collab-server.ts는 407 몫이라 고치지 않음 — 보고) ──
/** 실행 환경 변수 확인 — 없거나 틀리면 이유 문장 */
function collabEnvProblem(): string | null {
  const url = process.env.COLLAB_RPC_URL, file = process.env.COLLAB_RPC_SECRET_FILE, ws = process.env.COLLAB_PORT;
  if (!url || !file || !ws) return '환경: collab RPC 미설정 — COLLAB_PORT · COLLAB_RPC_URL · COLLAB_RPC_SECRET_FILE을 실행 명령에 주어야 합니다(API · 웹이 같은 값을 받아야 함)';
  const u = new URL(url);
  if (!['127.0.0.1', 'localhost'].includes(u.hostname) || !u.port) return `환경: COLLAB_RPC_URL은 이 컴퓨터의 고정 포트여야 합니다(${u.host})`;
  const rel = relative(resolve(ROOT, 'test-results'), resolve(file));
  if (rel.startsWith('..') || resolve(file) === resolve(ROOT, 'test-results')) return '환경: COLLAB_RPC_SECRET_FILE은 test-results/ 아래여야 합니다';
  return null;
}
async function startFixedCollab(): Promise<CollabHandle> {
  const win = process.platform === 'win32';
  execFileSync(win ? 'npx.cmd' : 'npx', ['tsc', '-b', 'apps/collab'], { cwd: ROOT, stdio: 'ignore', shell: win });
  const secretFile = resolve(process.env.COLLAB_RPC_SECRET_FILE!);
  mkdirSync(resolve(secretFile, '..'), { recursive: true });
  writeFileSync(secretFile, `${randomBytes(24).toString('hex')}\n`, { mode: 0o600 });
  const proc = spawn(process.execPath, ['--env-file-if-exists=.env', 'apps/collab/dist/main.js'], {
    cwd: ROOT,
    env: { ...process.env, COLLAB_HOST: '127.0.0.1', COLLAB_RPC_PORT: new URL(process.env.COLLAB_RPC_URL!).port, COLLAB_RPC_SECRET_FILE: secretFile },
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
  const port = Number(process.env.COLLAB_PORT);
  return { proc, port, url: `ws://127.0.0.1:${port}`, secretFile };
}
// ── 시험 데이터 · 계정 ──
/** E2E 할당 시드(D-044) — 이 worktree DB에 npm run e2e:seed:areas(시드 명령 한 곳) */
function seedAreas(user: string, areas: string[]) {
  execFileSync(process.execPath, ['scripts/e2e-seed-user-areas.mjs', '--user', user, '--area', areas.join(',')], { cwd: ROOT, stdio: 'pipe' });
}
async function ensureSystem(api: APIRequestContext, code: string, name: string, dbms: string) {
  if ((await api.get(`/api/v1/systems/${code}`)).ok()) return;
  const r = await api.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code, name, dbms, dbmsVersion: '1', schema: code.toLowerCase() } });
  expect(r.status(), `시스템 ${code} 만들기 — ${await r.text()}`).toBe(201);
}
async function mkArea(api: APIRequestContext, code: string, name: string): Promise<string> {
  const r = await api.post(`/api/v1/systems/${code}/areas`, { headers: { 'idempotency-key': randomUUID() }, data: { name } });
  expect(r.status(), `영역 ${name} 만들기 — ${await r.text()}`).toBe(201);
  return ((await r.json()) as { id: string }).id;
}
/** 로그인 화면을 거치지 않고 로그인 상태(쿠키)만 가진 브라우저 컨텍스트 — 로그인 화면은 tmod 한 번만 실제로(역할 시나리오 §2) */
async function openWithState(browser: Browser, baseURL: string | undefined, id: string): Promise<Page> {
  const ctx = await browser.newContext({ baseURL, viewport: { width: 1600, height: 1000 } });
  const r = await ctx.request.post('/api/v1/auth/login', { data: { id, password: testPassword() } });
  expect(r.status(), `${id} 로그인 상태 만들기`).toBe(200);
  const page = await ctx.newPage();
  await page.goto('/approvals');
  await expect(page.getByRole('navigation', { name: '주 메뉴' })).toBeVisible();
  return page;
}
async function shot(page: Page, name: string): Promise<void> {
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: resolve(SHOTS, `${name}.png`) }).catch(() => undefined);
}

interface Ver { ver: number; state: string; rev: number; docId: string | null }
async function versions(page: Page, area: string): Promise<Ver[]> {
  const r = await page.request.get(`/api/v1/areas/${area}/versions`);
  expect(r.status(), `버전 목록 — ${await r.text()}`).toBe(200);
  return ((await r.json()) as { items: Ver[] }).items;
}
/** 거부 응답 — 상태 · code(출처 불일치 403이 거짓 통과하지 않게 code를 함께 본다) */
async function denied(r: Awaited<ReturnType<APIRequestContext['post']>>, statuses: number[]): Promise<string> {
  const body = (await r.json().catch(() => ({}))) as { code?: string };
  expect(statuses, `${r.url()} 상태 ${r.status()} ${body.code}`).toContain(r.status());
  expect(body.code, '출처 불일치가 아니라 권한 · 범위 거부').not.toBe('SESSION_ORIGIN_MISMATCH');
  return `${r.status()} ${body.code}`;
}

/** 머리 [확정 신청] 상태(보고용 — 글 · 흐리게 · 이유) */
async function confirmBtnState(page: Page): Promise<string> {
  return JSON.stringify(
    await page.locator('#confirm-btn').evaluate((b) => ({ text: b.textContent, dim: b.getAttribute('aria-disabled'), tip: b.getAttribute('data-tip') })),
  );
}

/**
 * 빈 작업본이면 화면으로 엔터티 하나를 그린다 — 목업 model.html 497줄: 엔터티가 없으면 [확정 신청]은 흐리게 ‘엔터티가 없어 확정 신청할 수 없습니다’.
 * 시작 안내 [직접 그리기] → 캔버스 클릭 → 이름 입력 → Enter(식별자 행은 Esc) → 저장 확인(서버).
 */
async function drawEntity(page: Page, name: string): Promise<void> {
  const draw = page.locator('#cv-start-draw');
  if (!(await draw.isVisible().catch(() => false))) return;
  await draw.click();
  const cv = page.locator('#cv');
  const box = (await cv.boundingBox())!;
  await cv.click({ position: { x: Math.round(box.width / 3), y: Math.round(box.height / 3) } });
  const input = page.getByLabel('엔터티 이름', { exact: true });
  await expect(input).toBeVisible();
  await input.fill(name);
  await input.press('Enter');
  await expect(page.locator('.toast').last()).toContainText(name);
  await page.keyboard.press('Escape');
  await expect(page.getByText(/저장됨\(서버\)/).first()).toBeVisible({ timeout: 30_000 });
}

/**
 * 확정 신청(신청자 tmod의 API) — 화면 [확정 신청]은 빈 작업본이면 흐리게(목업 model.html 497)이고, 화면으로 그린 엔터티는 표준(사전 용어 · 정의 · PK)을
 * 다 갖추기 전에는 서버 재검사가 막는다(422). 결재 흐름을 이어 보려고 문서는 같은 operation(modelVersionsSubmit)을 신청자 세션으로 불러 만든다(빈 작업본 — 서버 막음 0건 ·
 * 저장 순번 0). 화면 경로(머리 버튼 · PN-38 · 422)는 파일 끝 시험이 따로 판정한다.
 */
async function submitApi(page: Page, area: string, why: string): Promise<string> {
  const v = (await versions(page, area)).find((x) => x.state === 'edit');
  expect(v, '작업 버전(edit)').toBeTruthy();
  const r = await page.request.post(`/api/v1/areas/${area}/versions/${v!.ver}/submit`, {
    headers: { 'idempotency-key': randomUUID() }, data: { expectedRev: v!.rev, expectedSeq: 0, title: why, why },
  });
  expect(r.status(), `확정 신청 API — ${await r.text()}`).toBe(201);
  return ((await r.json()) as { docId: string }).docId;
}

/** 결재함 상세 바닥 [회수](신청자로서) → 회수 창(사유 필수) → 200 */
async function withdrawInPanel(page: Page, id: string, why: string): Promise<void> {
  const pn = await openDoc(page, id);
  await pn.locator('#btn-wd').click();
  const dlg = page.locator('#mo-wd');
  await expect(dlg).toBeVisible();
  const ok = dlg.getByRole('button', { name: '회수', exact: true });
  await dlg.locator('#wd-why').fill('');
  expect(await ok.getAttribute('aria-disabled'), '사유가 비면 회수 막힘').toBe('true');
  await dlg.locator('#wd-why').fill(why);
  const [res] = await Promise.all([
    page.waitForResponse((r) => new URL(r.url()).pathname === `/api/v1/approvals/${id}/withdraw` && r.request().method() === 'POST'),
    ok.click(),
  ]);
  expect(res.status(), await res.text()).toBe(200);
}

/**
 * 목업 · 동작 목록과 다른 점을 기록한다(support noteGap과 같은 뜻 — 색 코드를 빼고 기대 · 실제 줄을 함께 남긴다). 흐름 뒤 단계를 막지 않고 끝 판정 시험이 판정한다.
 */
async function noteDiff(list: string[], label: string, check: () => Promise<unknown>): Promise<boolean> {
  try {
    await check();
    return true;
  } catch (e) {
    const plain = String((e as Error).message ?? e).replace(new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g'), '');
    const all = plain.split(/\r?\n/).map((l) => l.trim());
    const lines = all.filter((l) => /^(Expected|Received|Error: element)/.test(l) || /^[-+] /.test(l));
    list.push(`${label} — ${lines.slice(0, 8).join(' / ') || all[0]}`);
    return false;
  }
}

const NAMES: Record<string, string> = { tmod: '시험 모델러(외주)', tda: '시험 DA', tbiz: '시험 업무 담당자', town: '시험 기관 담당자' };
/** 이력 who — 사용자 id 또는 이름 */
const isWho = (who: string | undefined, id: string) => who === id || who === NAMES[id];

/** 결재함 목록 행의 미니 스테퍼 — 점 상태 · 화면 낭독 */
async function miniOf(page: Page, box: 'queue' | 'mine' | 'all', id: string): Promise<{ dots: string[]; sr: string }> {
  expect(await boxRows(page, box), `${box}에 ${id}`).toContain(id);
  const row = page.locator(`#rows tr[data-id="${id}"]`);
  const dots = await row.locator('.mstep .ms-dot').evaluateAll((xs) => xs.map((x) => x.className.replace(/\bms-dot\b/, '').trim()));
  const sr = ((await row.locator('.mstep + .sr-only').textContent()) ?? '').trim();
  return { dots, sr };
}

test.describe.serial('S-25 업무 검토 결재(FB-7) — 신청 → DA → 업무 검토 → 최종 → 확정본 · 거부 경로', () => {
  test.setTimeout(240_000);
  let collab: CollabHandle | null = null;
  let adm: APIRequestContext;
  let mod: Page, da: Page, biz: Page, own: Page;
  let eHr = '', pay = '';
  let d1 = '', d6 = '', d9r = '', d9w = '';
  const gaps: string[] = []; // F-486(알려진 열린 결함 — 602a2 계약 · FE 수정 대기): 보고만, 판정에서 뺀다
  const diffs: string[] = []; // 그 밖의 목업 · 동작 목록 차이: 흐름 뒤 단계를 막지 않게 모았다가 끝 판정 시험에서 실패시킨다(s04와 같은 꼴)

  test.afterAll(async () => {
    // collab을 DB 복원(파일 수준 afterAll)보다 먼저 끈다 — 안쪽 describe의 afterAll이 먼저 돈다
    try {
      for (const p of [mod, da, biz, own]) await p?.context().close();
      await adm?.dispose();
    } finally {
      await stopCollab(collab);
    }
  });

  /** 각 계정의 대기함에 문서가 있는지(확인용 GET) */
  async function queues(id: string): Promise<Record<string, boolean>> {
    const out: Record<string, boolean> = {};
    for (const [k, p] of [['tmod', mod], ['tda', da], ['tbiz', biz], ['town', own]] as const) out[k] = (await boxIds(p, 'queue')).includes(id);
    return out;
  }

  test('[S-25][FB-7] 0. 준비 — tadm이 ERP(인사관리 · 급여) · RQMS(요구사항) 만들기 · tbiz 할당 = 인사관리(시드 명령) · 계정 4개 컨텍스트', async ({ browser, baseURL }) => {
    adm = await apiAs(baseURL!, 'tadm');
    await ensureSystem(adm, 'ERP', '통합ERP', 'Oracle');
    await ensureSystem(adm, 'RQMS', '요구사항관리', 'PostgreSQL');
    eHr = await mkArea(adm, 'ERP', '인사관리');
    pay = await mkArea(adm, 'ERP', '급여');
    await mkArea(adm, 'RQMS', '요구사항');
    seedAreas('tbiz', [eHr]);
    expect(((await (await adm.get('/api/v1/users/tbiz')).json()) as { areas: string[] }).areas, 'tbiz 할당 = 인사관리').toEqual([eHr]);
    mod = await openAs(browser, baseURL, 'tmod'); // 로그인 화면은 여기 한 번만
    da = await openWithState(browser, baseURL, 'tda');
    biz = await openWithState(browser, baseURL, 'tbiz');
    own = await openWithState(browser, baseURL, 'town');
  });

  test('[S-25][BH-approvals-168][FB-7] ① tmod 인사관리 확정 신청(신청자 API — PN-38 화면은 끝 시험) → 문서 · 상세 결재선 4칸 · 목록 미니 스테퍼 ‘4단계 중 2단계’', async () => {
    const problem = collabEnvProblem();
    expect(problem, problem ?? '').toBeNull();
    collab = await startFixedCollab();
    d1 = await submitApi(mod, eHr, 'S-25 인사관리 확정 신청');
    await shot(mod, 's25-1-tmod-submitted');
    const { doc } = await getDoc(mod, d1);
    expect(doc!.step).toBe('da');
    expect(doc!.line.steps, '결재선 = DA → 업무 검토 → 최종').toEqual(['da', 'biz', 'final']);
    expect((await versions(mod, eHr)).find((x) => x.docId === d1)?.state, '버전 = 검토 중').toBe('review');
    const pn = await openDoc(mod, d1);
    const line = pn.locator('ol.approval-line');
    await expect(line).toHaveAttribute('aria-label', '결재선 4단계');
    await expect(line.locator('.al-step b')).toHaveText(['신청', 'DA 승인', '업무 검토', '최종 승인']);
    await noteDiff(diffs, "[①] 목업 356 — 업무 검토 칸 아래 ‘업무 담당자(할당 영역)’", async () => expect(line.locator('.al-step').nth(2)).toContainText('업무 담당자(할당 영역)'));
    await expect(line.locator('.al-step').nth(1)).toHaveClass(/\bcur\b/);
    await shot(mod, 's25-1-tmod-detail');
    expect(await miniOf(mod, 'mine', d1)).toEqual({ dots: ['done', 'cur', 'wait', 'wait'], sr: '4단계 중 2단계,' });
    expect(await queues(d1), '대기함 — DA 단계는 tda만').toEqual({ tmod: false, tda: true, tbiz: false, town: false });
    // DA 단계에서 tbiz는 처리 버튼 없음(볼 수 있으면 조회만)
    const bv = await getDoc(biz, d1);
    test.info().annotations.push({ type: '① tbiz 상세 GET(DA 단계)', description: String(bv.status) });
    if (bv.status === 200) {
      const bp = await openDoc(biz, d1);
      await expect(bp.locator('#btn-apr')).toHaveCount(0);
    }
  });

  test('[S-25][BH-approvals-169][FB-7] ② tda 승인 창 ‘승인하면 다음 단계 ‘업무 검토’(업무 담당자)로 넘어갑니다.’ → 업무 검토 · 토스트 ‘업무 담당자 1명에게 알렸습니다’', async () => {
    expect(await boxRows(da, 'queue')).toContain(d1);
    await da.locator(`#rows tr[data-id="${d1}"]`).click();
    await da.locator('#btn-apr').click();
    const dlg = da.locator('#mo-apr');
    await expect(dlg).toBeVisible();
    await noteDiff(diffs, "[②] 목업 756 — DA 승인 창 다음 단계 문구(BH-169)", async () => expect(dlg.locator('#apr-sum')).toContainText('승인하면 다음 단계 ‘업무 검토’(업무 담당자)로 넘어갑니다.'));
    await shot(da, 's25-2-tda-dialog');
    await dlg.locator('[data-close="mo-apr"], button:has-text("취소")').first().click();
    const res = await approveInPanel(da, d1);
    expect(res.status(), await res.text()).toBe(200);
    expect(((await res.json()) as { step: string }).step).toBe('biz');
    await noteDiff(diffs, "[②] 목업 912 — DA 승인 토스트 ‘업무 담당자 n명에게 알렸습니다’(BH-169)", async () => expect(await lastToast(da)).toContain('DA 승인. 업무 담당자 1명에게 알렸습니다'));
    const view = await openDoc(da, d1);
    await expect(view.locator('ol.approval-line .al-step').nth(2)).toHaveClass(/\bcur\b/);
    await noteDiff(diffs, "[②] 목업 708 — ‘지금은 업무 담당자 차례입니다’", async () => expect(view, '목업 708 — 업무 담당자 차례 · 조회만').toContainText('지금은 업무 담당자 차례입니다'));
    await shot(da, 's25-2-tda-after');
    expect(await queues(d1), '대기함 — 업무 검토 단계는 tbiz만').toEqual({ tmod: false, tda: false, tbiz: true, town: false });
    const h = (await getDoc(da, d1)).doc!.history;
    expect(h.find((x) => x.step === 'da' && x.act === 'approve' && isWho(x.who, 'tda')), `DA 승인 이력 — ${JSON.stringify(h)}`).toBeTruthy();
    expect(h.find((x) => x.act === 'biz_unassigned'), '할당자 있음 — ‘할당 필요’ 이력 없음').toBeFalsy();
  });

  test('[S-25][BH-approvals-170][FB-7] ③ tbiz 대기함 ‘내 차례’ 1건 → [승인] → 최종 승인 · 토스트 · 이력 줄 · tbiz의 최종 승인 API 403', async () => {
    const q = await boxRows(biz, 'queue');
    expect(q, '대기함 = 이 문서 1건').toEqual([d1]);
    await noteDiff(diffs, "[③] 목업 docTag — 대기함 행 ‘내 차례’(BH-170)", async () => expect(biz.locator(`#rows tr[data-id="${d1}"]`)).toContainText('내 차례'));
    await biz.locator(`#rows tr[data-id="${d1}"]`).click();
    const pn = biz.getByRole('complementary', { name: '결재 문서' });
    await noteDiff(diffs, "[③] 목업 354 — 상세 스테퍼 업무 검토 칸 ‘내 차례’(BH-170)", async () => expect(pn.locator('ol.approval-line .al-step').nth(2)).toContainText('내 차례'));
    await shot(biz, 's25-3-tbiz-queue');
    const res = await approveInPanel(biz, d1);
    expect(res.status(), await res.text()).toBe(200);
    expect(((await res.json()) as { step: string }).step).toBe('final');
    await noteDiff(diffs, "[③] 목업 917 — 업무 검토 승인 토스트 ‘최종 승인 담당자 n명에게 알렸습니다’(BH-170)", async () => expect(await lastToast(biz)).toMatch(/^업무 담당자 승인\. 최종 승인 담당자 \d+명에게 알렸습니다/));
    const doc = (await getDoc(biz, d1)).doc!;
    const bh = doc.history.find((x) => x.step === 'biz' && x.act === 'approve');
    expect(isWho(bh?.who, 'tbiz'), `업무 검토 승인 이력 — ${JSON.stringify(doc.history)}`).toBe(true);
    const view = await openDoc(biz, d1);
    await view.locator('#dt-hist').click();
    await expect(view.locator('#dp-hist'), '이력 줄 = 서버 label').toContainText(bh!.label);
    await shot(biz, 's25-3-tbiz-after');
    expect(await queues(d1), '대기함 — 최종 단계는 town만').toEqual({ tmod: false, tda: false, tbiz: false, town: true });
    // ⑧ 일부: 업무 담당자(owner 아님)의 최종 승인 직접 호출
    const r = await biz.request.post(`/api/v1/approvals/${d1}/approve`, { headers: { 'If-Match': String(doc.rev) }, data: { why: 'S-25 최종 우회' } });
    test.info().annotations.push({ type: '⑧ tbiz 최종 승인 API', description: await denied(r, [403]) });
    expect((await getDoc(biz, d1)).doc!.step, '문서 그대로 final').toBe('final');
  });

  test('[S-25][FB-7] ④ town 최종 승인 → 완료 · 버전 confirmed · 확정본 보기 · 감사 행(신청 · DA · 업무 검토 · 최종)', async () => {
    expect(await boxRows(own, 'queue')).toContain(d1);
    await own.locator(`#rows tr[data-id="${d1}"]`).click();
    const pn = own.getByRole('complementary', { name: '결재 문서' });
    await expect(pn.locator('#btn-apr')).toBeVisible();
    const res = await approveInPanel(own, d1);
    expect(res.status(), await res.text()).toBe(200);
    expect(((await res.json()) as { step: string }).step).toBe('done');
    await noteDiff(diffs, "[④] 목업 919 — 최종 승인 토스트 ‘확정본(v1)이 만들어졌습니다’", async () => expect(await lastToast(own)).toContain('최종 승인. 확정본(v1)이 만들어졌습니다'));
    await shot(own, 's25-4-town-done');
    const v1 = (await versions(own, eHr)).find((x) => x.ver === 1);
    expect(v1?.state, '확정 버전').toBe('confirmed');
    expect(await queues(d1), '완료 — 누구의 대기함에도 없음').toEqual({ tmod: false, tda: false, tbiz: false, town: false });
    expect(await miniOf(mod, 'mine', d1)).toEqual({ dots: ['done', 'done', 'done', 'done'], sr: '4단계 모두 완료,' });
    await mod.goto(`/model?area=${eHr}&snap=${d1}`);
    await noteDiff(diffs, "[④] 확정본 보기 — 띠 ‘v1 확정본’", async () => expect(mod.locator('#ban-lock')).toContainText('v1 확정본', { timeout: 30_000 }));
    await shot(mod, 's25-4-tmod-snap');
    const ev = (await auditRows({ request: adm } as unknown as Page, d1)).filter((e) => e.target.includes(d1));
    const by = new Set(ev.map((e) => e.actor.id));
    for (const who of ['tmod', 'tda', 'tbiz', 'town']) expect(by.has(who), `감사 행 ${who} — 본 행: ${ev.map((e) => `${e.act}/${e.actor.id}`).join(' | ')}`).toBe(true);
  });

  test('[S-25][FB-7] ⑥ 할당자 없는 영역(급여)은 업무 검토 단계 없음 — 결재선 3칸 · DA 승인 뒤 바로 최종', async () => {
    d6 = await submitApi(mod, pay, 'S-25 급여 확정 신청');
    expect((await getDoc(mod, d6)).doc!.line.steps, '결재선 = DA → 최종').toEqual(['da', 'final']);
    const pn = await openDoc(mod, d6);
    await expect(pn.locator('ol.approval-line')).toHaveAttribute('aria-label', '결재선 3단계');
    await expect(pn.locator('ol.approval-line .al-step b')).toHaveText(['신청', 'DA 승인', '최종 승인']);
    expect(await miniOf(mod, 'mine', d6)).toEqual({ dots: ['done', 'cur', 'wait'], sr: '3단계 중 2단계,' });
    await shot(mod, 's25-6-tmod-3steps');
    expect(await boxRows(da, 'queue')).toContain(d6);
    await da.locator(`#rows tr[data-id="${d6}"]`).click();
    await da.locator('#btn-apr').click();
    await noteDiff(diffs, "[⑥] 목업 756 — DA 승인 창 다음 단계 ‘최종 승인’(기관 담당자)", async () => expect(da.locator('#mo-apr #apr-sum')).toContainText('승인하면 다음 단계 ‘최종 승인’(기관 담당자)로 넘어갑니다.'));
    await da.locator('#mo-apr').locator('[data-close="mo-apr"], button:has-text("취소")').first().click();
    const res = await approveInPanel(da, d6);
    expect(res.status(), await res.text()).toBe(200);
    expect(((await res.json()) as { step: string }).step, 'DA 승인 뒤 바로 최종').toBe('final');
    await noteDiff(diffs, "[⑥] 목업 917 — DA 승인 토스트 ‘최종 승인 담당자 n명에게 알렸습니다’", async () => expect(await lastToast(da)).toMatch(/^DA 승인\. 최종 승인 담당자 \d+명에게 알렸습니다/));
    expect(await queues(d6), '대기함 — 업무 검토 없이 town').toEqual({ tmod: false, tda: false, tbiz: false, town: true });
  });

  test('[S-25][BH-approvals-170][FB-7] ⑤ 할당 밖 영역(급여 — rq 대체) — tbiz 대기함에 없음 · [업무 검토 승인] 없음 · API 거부', async () => {
    expect(await boxRows(biz, 'queue')).not.toContain(d6);
    expect(await boxIds(biz, 'all')).not.toContain(d6);
    const g = await getDoc(biz, d6);
    test.info().annotations.push({ type: '⑤ tbiz 급여 문서 상세 GET', description: String(g.status) });
    expect([403, 404]).toContain(g.status);
    await biz.goto(`/approvals?doc=${d6}`);
    await biz.waitForLoadState('networkidle');
    await expect(biz.locator('#btn-apr')).toHaveCount(0);
    await shot(biz, 's25-5-tbiz-outside');
    const rev = (await getDoc(da, d6)).doc!.rev;
    const r = await biz.request.post(`/api/v1/approvals/${d6}/approve`, { headers: { 'If-Match': String(rev) }, data: { why: 'S-25 할당 밖 우회' } });
    test.info().annotations.push({ type: '⑤ tbiz 할당 밖 승인 API', description: await denied(r, g.status === 404 ? [404] : [403]) });
    const rj = await biz.request.post(`/api/v1/approvals/${d6}/reject`, { headers: { 'If-Match': String(rev) }, data: { why: 'S-25 할당 밖 반려 우회' } });
    test.info().annotations.push({ type: '⑤ tbiz 할당 밖 반려 API', description: await denied(rj, g.status === 404 ? [404] : [403]) });
    expect((await getDoc(da, d6)).doc!.step, '문서 그대로').toBe('final');
    // 다른 결재 역할에게 [업무 검토 승인] 없음 — 최종 단계 문서에서 tda는 버튼 없음
    const dp = await openDoc(da, d6);
    await expect(dp.locator('#btn-apr')).toHaveCount(0);
  });

  test('[S-25][BH-approvals-170][FB-7] ⑨ 반려 — 다음 작업 버전(v2)을 tbiz가 업무 검토에서 반려(사유 필수) → 반려 · 모델 편집 복귀 · 미니 스테퍼(F-486)', async () => {
    let vs = await versions(mod, eHr);
    if (!vs.some((x) => x.state === 'edit')) {
      const r = await mod.request.post(`/api/v1/areas/${eHr}/versions/1/next`, { headers: { 'idempotency-key': randomUUID() } });
      expect([200, 201], `다음 작업 버전 — ${await r.text()}`).toContain(r.status());
      vs = await versions(mod, eHr);
    }
    const v2 = vs.find((x) => x.state === 'edit');
    expect(v2?.ver, '다음 작업 버전 v2').toBe(2);
    d9r = await submitApi(mod, eHr, 'S-25 인사관리 v2 확정 신청(반려용)');
    await da.goto('/approvals?box=queue');
    expect(await boxRows(da, 'queue')).toContain(d9r);
    await da.locator(`#rows tr[data-id="${d9r}"]`).click();
    expect((await approveInPanel(da, d9r)).status()).toBe(200);
    expect(await boxRows(biz, 'queue')).toContain(d9r);
    await biz.locator(`#rows tr[data-id="${d9r}"]`).click();
    const { res, blockedEmpty } = await rejectInPanel(biz, d9r, 'S-25 업무 검토 반려 — 인사 코드 확인 필요');
    expect(blockedEmpty, '사유가 비면 반려 막힘').toBe(true);
    expect(res.status(), await res.text()).toBe(200);
    const doc = (await getDoc(mod, d9r)).doc!;
    expect(doc.step).toBe('rejected');
    expect(isWho(doc.history.find((x) => x.act === 'reject' && x.step === 'biz')?.who, 'tbiz'), '업무 검토 반려 이력').toBe(true);
    await shot(biz, 's25-9-tbiz-rejected');
    expect((await versions(mod, eHr)).find((x) => x.ver === 2)?.state, '반려 = 잠금 해제(편집 복귀)').toBe('edit');
    await mod.goto(`/model?area=${eHr}`);
    await expect(mod.locator('[role=toolbar][aria-label="캔버스 도구"] button[data-edit][title^="엔터티"]:not([aria-disabled=true])'), '편집 도구 다시 보임').toBeVisible({ timeout: 30_000 });
    await shot(mod, 's25-9-tmod-edit-again');
    const m = await miniOf(mod, 'mine', d9r);
    test.info().annotations.push({ type: '⑨ 반려 미니 스테퍼(실제)', description: JSON.stringify(m) });
    await noteDiff(gaps, '[F-486] 업무 검토 반려 문서 미니 스테퍼 — 목업 docSteps: 앞 단계 완료 · 멈춘 위치 ✕ · ‘4단계 중 3단계’', async () =>
      expect(m).toEqual({ dots: ['done', 'done', 'rej', 'skip'], sr: '4단계 중 3단계,' }),
    );
  });

  test('[S-25][FB-7] ⑨ 회수 — tmod v2 다시 신청 → DA 승인 → 업무 검토 중 결재함 [회수](사유 필수) → 회수됨 · 편집 복귀 · 미니 스테퍼(F-486)', async () => {
    d9w = await submitApi(mod, eHr, 'S-25 인사관리 v2 다시 신청(회수용)');
    expect(await boxRows(da, 'queue')).toContain(d9w);
    await da.locator(`#rows tr[data-id="${d9w}"]`).click();
    expect((await approveInPanel(da, d9w)).status()).toBe(200);
    expect((await getDoc(mod, d9w)).doc!.step).toBe('biz');
    await withdrawInPanel(mod, d9w, 'S-25 회수 — 인사 코드 다시 정리');
    expect((await getDoc(mod, d9w)).doc!.step).toBe('withdrawn');
    expect((await versions(mod, eHr)).find((x) => x.ver === 2)?.state, '회수 = 편집 복귀').toBe('edit');
    expect(await queues(d9w), '회수 — 누구의 대기함에도 없음').toEqual({ tmod: false, tda: false, tbiz: false, town: false });
    await shot(mod, 's25-9-tmod-withdrawn');
    const m = await miniOf(mod, 'mine', d9w);
    test.info().annotations.push({ type: '⑨ 회수 미니 스테퍼(실제)', description: JSON.stringify(m) });
    await noteDiff(gaps, '[F-486] 업무 검토 중 회수 문서 미니 스테퍼 — 목업 docSteps: 앞 단계 완료 · 멈춘 위치 · ‘4단계 중 3단계’', async () =>
      expect(m).toEqual({ dots: ['done', 'done', 'halt', 'skip'], sr: '4단계 중 3단계,' }),
    );
    test.info().annotations.push({ type: 'gaps(F-486 — 알려진 열린 결함)', description: gaps.join(' | ') || '없음' });
  });

  test('[S-25][FB-7] ⑦ 업무 담당자는 수정만 — tbiz 인사관리 모델(회수 뒤 v2 작업본): 편집 도구 있음(model.edit) · [확정 신청] DOM 없음(model.submit 역할 없음 R-17) · 신청 API 403', async () => {
    await biz.goto(`/model?area=${eHr}`);
    await expect(biz.locator('[role=toolbar][aria-label="캔버스 도구"] button[data-edit][title^="엔터티"]:not([aria-disabled=true])'), '편집 도구(엔터티) 보임 — model.edit biz').toBeVisible({ timeout: 30_000 });
    await expect(biz.locator('#confirm-btn'), '확정 신청 버튼은 숨김(흐리게 아님)').toHaveCount(0);
    await shot(biz, 's25-7-tbiz-model');
    const v = (await versions(biz, eHr)).find((x) => x.state === 'edit')!;
    const r = await biz.request.post(`/api/v1/areas/${eHr}/versions/${v.ver}/submit`, {
      headers: { 'idempotency-key': randomUUID() }, data: { expectedRev: v.rev, expectedSeq: 0, title: 'S-25 우회', why: 'S-25 업무 담당자 신청 우회' },
    });
    test.info().annotations.push({ type: '⑦ tbiz 신청 API', description: await denied(r, [403]) });
    expect((await versions(biz, eHr)).find((x) => x.ver === v.ver)?.state, '버전 그대로 edit').toBe('edit');
  });

  test('[S-25][FB-7] ① 화면 경로 — tmod 모델 머리 [확정 신청]: 빈 작업본은 흐리게 · 엔터티를 그리면 막음 수 표시 → 모델 검증, 서버 재검사 422(목업 model.html 486 ~ 497줄)', async () => {
    await mod.goto(`/model?area=${eHr}`);
    const btn = mod.locator('#confirm-btn');
    await expect(btn).toHaveText(/^확정 신청/, { timeout: 30_000 });
    // 목업 497줄: 엔터티가 없으면 흐리게 + 이유
    await expect(btn).toHaveAttribute('aria-disabled', 'true');
    await expect(btn).toHaveAttribute('data-tip', '엔터티가 없어 확정 신청할 수 없습니다 — 먼저 모델을 등록하세요');
    await drawEntity(mod, '사원'); // 사전에 없는 이름 · 정의 · PK 없음 → 막음 3건(서버 modelCheck 기준)
    await expect(btn).not.toHaveAttribute('aria-disabled', 'true', { timeout: 30_000 });
    test.info().annotations.push({ type: '머리 #confirm-btn(엔터티 그린 뒤)', description: await confirmBtnState(mod) });
    // 목업 486 ~ 488 · 493: 막음이 남으면 ‘확정 신청 <n>’ + 누르면 모델 검증(PN-38 아님)
    await noteDiff(diffs, '[① 화면] 목업 model.html 486 ~ 493 — 막음이 남으면 [확정 신청 <n>] · 누르면 모델 검증 패널', async () => {
      await expect(btn.locator('.cb-n')).toHaveText(/^\d+$/, { timeout: 5_000 });
      await btn.click();
      await expect(mod.locator('#pn-check')).toBeVisible({ timeout: 5_000 });
    });
    await shot(mod, 's25-1-tmod-confirm-head');
    // 서버 재검사(602) — 화면이 PN-38을 열면 신청까지 가서 422 VALIDATION_MODEL_CHECK여야 한다(작업본은 그대로 edit)
    const pnCf = mod.locator('#pn-confirm');
    if (!(await pnCf.isVisible()) && !(await mod.locator('#pn-check').isVisible())) await btn.click();
    const pnOpen = await pnCf.waitFor({ state: 'visible', timeout: 3_000 }).then(() => true, () => false);
    if (pnOpen) {
      await expect(mod.locator('#cf-go'), '사유가 비면 신청 막힘').toBeDisabled();
      await mod.locator('#cf-why').fill('S-25 화면 확정 신청 — 막음 남음');
      const [res] = await Promise.all([
        mod.waitForResponse((r) => /\/api\/v1\/areas\/[^/]+\/versions\/\d+\/submit$/.test(new URL(r.url()).pathname) && r.request().method() === 'POST'),
        mod.locator('#cf-go').click(),
      ]);
      const body = (await res.json()) as { code?: string; detail?: { block?: number } };
      test.info().annotations.push({ type: '① 화면 신청 응답', description: `${res.status()} ${body.code} 막음 ${body.detail?.block}` });
      expect(res.status()).toBe(422);
      expect(body.code).toBe('VALIDATION_MODEL_CHECK');
      expect(body.detail?.block, '막음 건수').toBeGreaterThan(0);
      await shot(mod, 's25-1-tmod-pn38-422');
    }
    expect((await versions(mod, eHr)).find((x) => x.ver === 2)?.state, '막음 — 작업본 그대로 edit').toBe('edit');
  });

  test('[S-25][BH-approvals-168][BH-approvals-169][BH-approvals-170][FB-7] 판정 — 앞 단계에서 모은 목업 차이가 없어야 한다(F-486 제외)', async () => {
    test.info().annotations.push({ type: 'gaps(F-486 — 판정 제외)', description: gaps.join(' | ') || '없음' });
    expect(diffs, diffs.join(' | ')).toEqual([]);
  });
});
