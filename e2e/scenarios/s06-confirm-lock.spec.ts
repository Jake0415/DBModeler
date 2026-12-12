// S-06 확정 신청 → DA 승인 → 최종 승인 → 확정본 잠금 · 결재 중 비결재선 연결 끊김 · 확정본으로 열람 전환(T-P2-604 — 역할 시나리오 QA)
// 흐름: tmod(신청) → tda(DA 승인) → town(최종 승인). tview · taud = 결재선 밖 관찰. tadm = 시스템 · 영역 만들기만.
// 기대 근거(목업 = 사양 — 구현에서 베끼지 않는다):
//   model.html 104(#ban-lock) · 106(#ban-view) · 2634(배너 순서) · 2821 ~ 2850(잠금 띠 · 배지: 검토 중 · REVIEW_HIDDEN · SNAP_HIDDEN · 확정본) · 2419(되돌리기 이유) ·
//   approvals.html 692(열람 권한 없음) · 707(완료 바닥 ‘v<n> 확정본 보기’) · 717(머리 링크 ‘v<n> 모델 보기’ model.html?area&snap) ·
//   assets/app.js 209(STEP_NAME) · 710 ~ 713(workLabel — ‘검토 중(<단계>)’ · ‘확정 v<n>’) ·
//   behaviors model.json BH-model-007 · 008 · 301 · 493 · 499 · 523 · 529, approvals.json BH-approvals-030 · 040 · 048 ·
//   02-flows §5.7(승인 = 확정 버전 · 반려 = 잠금 해제) · 설계 §13.1(고정 → 검증 → 커밋, 결재 중 편집 막음) · §13.2(결재 중 = 신청자 · 결재선만) ·
//   PERMS(packages/rules/src/perms.ts) model.view 36 · model.submit 41 · appr.da 58 · appr.final 60 · appr.viewall 61.
// 데이터: tadm이 API로 시스템 ERP · 영역 2개(확정본 있는 영역 · 처음 신청하는 영역). 모델 내용은 화면(메모 — 엔터티는 표준 용어 · PK가 없으면 검사 막음이 생겨
//   신청할 수 없다)으로, 결재는 화면으로(⑥). 확정 신청은 신청자 세션의 API(머리 [확정 신청]은 엔터티가 없으면 흐리게 — 목업 model.html 497, S-25와 같은 방식).
//   준비 단계(v1 확정)의 승인만 API. DB 직접 쓰기 없음.
// collab: S-25(T-P2-606)와 같이 이 파일이 고정 포트로 collab을 띄운다 — 실행 환경 변수 COLLAB_PORT · COLLAB_RPC_URL · COLLAB_RPC_SECRET_FILE(test-results/ 아래).
// 판정: 흐름이 끊기는 실패는 그 자리에서, 목업 · 동작 목록과 다른 점은 단계별로 모았다가 파일 끝 ‘판정’ 시험이 단계마다 판정한다(S-25 · s04와 같은 꼴).
//   설계 §13.2(볼 수 없는 결재 문서 = 404로 존재를 숨김)와 목업 문구가 부딪는 칸은 conflicts에 따로 모아 보고만 한다(조정자 판단).
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { expect, test, type APIRequestContext, type APIResponse, type Browser, type Page } from '@playwright/test';
import { addEntity, transactAtomic } from '../../packages/model-doc/src/index';
import { apiAs } from '../fixtures/dict-changes-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { CollabClient, sidOf, stopCollab, waitUntil, type CollabHandle } from './collab-server';
import { approveInPanel, boxIds, boxRows, getDoc, openAs, openDoc, testPassword } from './support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1600, height: 1000 } });
resetScenarioBeforeAll();

const ROOT = resolve(__dirname, '../..');
const SHOTS = resolve(ROOT, 'test-results/s06');

// ── collab(S-25와 같은 고정 포트 띄우기 — collab-server.ts startCollab은 포트 0이라 API의 COLLAB_RPC_URL과 맞출 수 없다) ──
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
/** 로그인 화면을 거치지 않고 로그인 상태(쿠키)만 가진 컨텍스트 — 로그인 화면은 tmod 한 번만 실제로(역할 시나리오 §2) */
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
/** 거부 응답 — 상태 · code(출처 불일치 403이 거짓 통과하지 않게 code를 함께 본다). 표에 남길 ‘상태 code’ */
async function denied(r: APIResponse, statuses: number[]): Promise<string> {
  const body = (await r.json().catch(() => ({}))) as { code?: string };
  expect(statuses, `${r.url()} 상태 ${r.status()} ${body.code}`).toContain(r.status());
  expect(body.code, '출처 불일치가 아니라 권한 · 범위 · 상태 거부').not.toBe('SESSION_ORIGIN_MISMATCH');
  return `${r.status()} ${body.code ?? ''}`.trim();
}

/**
 * 확정 신청(신청자 세션 API — modelVersionsSubmit). 저장 순번(expectedSeq)은 화면이 본 마지막 ACK 순번인데 시험에서는 알 수 없어 0으로 보내고,
 * 서버가 409 CONFLICT_STALE_REVISION(detail.frozenSeq — submit-flow.ts ④ ‘고정 순번 > expectedSeq’)이면 화면처럼 다시 읽고 그 순번으로 한 번 더 보낸다.
 */
async function submitApi(page: Page, area: string, why: string): Promise<string> {
  const post = async (seq: number) => {
    const v = (await versions(page, area)).find((x) => x.state === 'edit');
    expect(v, '작업 버전(edit)').toBeTruthy();
    return page.request.post(`/api/v1/areas/${area}/versions/${v!.ver}/submit`, {
      headers: { 'idempotency-key': randomUUID() }, data: { expectedRev: v!.rev, expectedSeq: seq, title: why, why },
    });
  };
  let r = await post(0);
  if (r.status() === 409) {
    const b = (await r.json()) as { code?: string; detail?: { frozenSeq?: number } };
    if (b.code === 'CONFLICT_STALE_REVISION' && typeof b.detail?.frozenSeq === 'number') r = await post(b.detail.frozenSeq);
  }
  expect(r.status(), `확정 신청 API — ${await r.text()}`).toBe(201);
  return ((await r.json()) as { docId: string }).docId;
}
/** 준비 단계 승인(API) — ⑥은 화면으로 */
async function approveApi(page: Page, id: string, why: string): Promise<string> {
  const d = (await getDoc(page, id)).doc!;
  const r = await page.request.post(`/api/v1/approvals/${id}/approve`, { headers: { 'If-Match': String(d.rev) }, data: { why } });
  expect(r.status(), `승인 API — ${await r.text()}`).toBe(200);
  return ((await r.json()) as { step: string }).step;
}

const TOOLS = '[role=toolbar][aria-label="캔버스 도구"]';
/** 모델 화면 열기 — 버전 배지가 그려질 때까지 */
async function openModel(page: Page, area: string, snap?: string): Promise<void> {
  await page.goto(`/model?area=${area}${snap !== undefined ? `&snap=${encodeURIComponent(snap)}` : ''}`);
  await expect(page.locator('#ver')).toBeVisible({ timeout: 30_000 });
  await page.waitForLoadState('networkidle');
}
/** 화면으로 메모 하나 — 도구 [메모] → 캔버스 클릭 → 본문 입력 → Esc(칸 밖 = 저장) → 저장됨(서버) */
async function addMemo(page: Page, text: string): Promise<void> {
  const tool = page.locator(`${TOOLS} button[data-edit][title^="메모"]`);
  await expect(tool, '메모 도구').toBeVisible({ timeout: 30_000 });
  await expect(tool).not.toHaveAttribute('aria-disabled', 'true');
  const memos = page.locator('.memo');
  const before = await memos.count();
  await tool.click();
  const cv = page.locator('#cv');
  await cv.click({ position: { x: 160 + before * 260, y: 160 } });
  await expect(memos).toHaveCount(before + 1);
  const idx = (await memoTexts(page)).indexOf('');
  expect(idx, '새 메모(빈 본문)').toBeGreaterThanOrEqual(0);
  const ta = page.locator('.memo textarea').nth(idx);
  await ta.fill(text);
  await ta.press('Escape');
  await expect.poll(() => memoTexts(page), { message: `메모 ‘${text}’` }).toContain(text);
  await expect(page.locator('#savest')).toContainText('저장됨(서버)', { timeout: 30_000 });
}
const memoTexts = (page: Page) => page.locator('.memo textarea').evaluateAll((xs) => xs.map((x) => (x as HTMLTextAreaElement).value));
/** 글이 화면 어디에든(본문 HTML · 입력 칸 값 · 제목) 남아 있는지 */
const domHas = (page: Page, text: string) =>
  page.evaluate((t) => document.documentElement.outerHTML.includes(t) || [...document.querySelectorAll('textarea,input')].some((e) => (e as HTMLInputElement).value.includes(t)), text);
/** 영역 요약 패널의 엔터티 · 관계 수(BH-493 · 499 — 집계) */
async function summary(page: Page): Promise<string> {
  if (await page.locator('#rp-tab').isVisible().catch(() => false)) await page.locator('#rp-tab').click();
  const kv = page.locator('dl.kv').first();
  await kv.waitFor({ state: 'visible', timeout: 5_000 }).catch(() => undefined);
  return (await kv.isVisible().catch(() => false)) ? ((await kv.textContent()) ?? '').replace(/\s+/g, ' ').trim() : '(요약 없음)';
}
/** 결재함 목록 행의 미니 스테퍼 — 점 상태 · 화면 낭독(목업 app.js docSteps) */
async function miniOf(page: Page, box: 'queue' | 'mine' | 'all', id: string): Promise<{ dots: string[]; sr: string }> {
  expect(await boxRows(page, box), `${box}에 ${id}`).toContain(id);
  const row = page.locator(`#rows tr[data-id="${id}"]`);
  const dots = await row.locator('.mstep .ms-dot').evaluateAll((xs) => xs.map((x) => x.className.replace(/\bms-dot\b/, '').trim()));
  const sr = ((await row.locator('.mstep + .sr-only').textContent()) ?? '').trim();
  return { dots, sr };
}

/** 목업 · 동작 목록과 다른 점을 기록(S-25 noteDiff와 같은 뜻) — 흐름 뒤 단계를 막지 않고 끝 판정 시험이 단계별로 판정 */
async function note(list: string[], label: string, check: () => Promise<unknown>): Promise<boolean> {
  try {
    await check();
    return true;
  } catch (e) {
    const plain = String((e as Error).message ?? e).replace(new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g'), '');
    const all = plain.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const lines = all.filter((l) => /^(Expected|Received|Error: element|Timeout)/.test(l) || /^[-+] /.test(l));
    list.push(`${label} — ${(lines.slice(0, 6).join(' / ') || all[0]).split(' / ').map((l) => l.slice(0, 220)).join(' / ')}`);
    return false;
  }
}

type Step = '①' | '②' | '③' | '④' | '⑤' | '⑥' | '⑦' | '⑧';

test.describe.serial('S-06 확정 신청 → DA → 최종 → 확정본 잠금 · 결재 중 비결재선 열람 전환', () => {
  test.setTimeout(240_000);
  let collab: CollabHandle | null = null;
  let adm: APIRequestContext;
  let mod: Page, da: Page, own: Page, view: Page, aud: Page;
  let areaA = '', areaB = ''; // A = 확정본 있음(v1 확정 → v2 신청), B = 처음 신청(확정본 없음)
  let dA1 = '', dA2 = '', dB = '';
  const M1 = 'S06-v1-확정본-메모', M2 = 'S06-v2-제출본-메모', MB = 'S06-신규영역-제출본-메모';
  const gaps: Record<Step, string[]> = { '①': [], '②': [], '③': [], '④': [], '⑤': [], '⑥': [], '⑦': [], '⑧': [] };
  const conflicts: string[] = []; // 설계 §13.2(404 숨김) ↔ 목업 문구 — 보고만(판정 제외)
  /** 판정에서 뺀 칸 — 구현에 아직 없는 기능(배정 단계로 미룸) · 시험 데이터로 만들 수 없는 화면(못 덮음). 확인 결과는 그대로 남긴다 */
  const deferred: string[] = [];
  const codes: Record<string, string> = {}; // 계정 대조 표용 API 응답 코드

  test.afterAll(async () => {
    try {
      for (const p of [mod, da, own, view, aud]) await p?.context().close();
      await adm?.dispose();
    } finally {
      await stopCollab(collab); // DB 복원(파일 수준 afterAll)보다 먼저
    }
  });

  test('[S-06] 0. 준비 — tadm ERP · 영역 2개(API) · collab · 계정 5개 컨텍스트 · 영역 A v1을 화면(메모)으로 만들고 확정까지 · v2 작업 버전', async ({ browser, baseURL }) => {
    const problem = collabEnvProblem();
    expect(problem, problem ?? '').toBeNull();
    collab = await startFixedCollab();
    adm = await apiAs(baseURL!, 'tadm');
    await ensureSystem(adm, 'ERP', '통합ERP', 'Oracle');
    areaA = await mkArea(adm, 'ERP', 'S06 확정본 영역');
    areaB = await mkArea(adm, 'ERP', 'S06 신규 영역');
    mod = await openAs(browser, baseURL, 'tmod'); // 로그인 화면은 여기 한 번만
    da = await openWithState(browser, baseURL, 'tda');
    own = await openWithState(browser, baseURL, 'town');
    view = await openWithState(browser, baseURL, 'tview');
    aud = await openWithState(browser, baseURL, 'taud');
    // 영역 A v1: 메모 하나 → 신청 → DA → 최종(준비라 API 승인)
    await openModel(mod, areaA);
    await addMemo(mod, M1);
    dA1 = await submitApi(mod, areaA, 'S-06 준비 — 영역 A v1 확정 신청');
    expect(await approveApi(da, dA1, 'S-06 준비 DA 승인')).toBe('final');
    expect(await approveApi(own, dA1, 'S-06 준비 최종 승인')).toBe('done');
    expect((await versions(mod, areaA)).find((x) => x.ver === 1)?.state, 'A v1 확정').toBe('confirmed');
    const nx = await mod.request.post(`/api/v1/areas/${areaA}/versions/1/next`, { headers: { 'idempotency-key': randomUUID() } });
    expect([200, 201], `다음 작업 버전 v2 — ${await nx.text()}`).toContain(nx.status());
    expect((await versions(mod, areaA)).find((x) => x.ver === 2)?.state, 'A v2 작업 중').toBe('edit');
  });

  let tviewWs: CollabClient | null = null;
  test('[S-06] ① 열린 세션 — tmod가 A v2를 편집(메모 추가) · tview가 같은 영역 모델 화면을 연 채로 둔다(공동 편집 접속 확인)', async () => {
    const g = gaps['①'];
    await openModel(mod, areaA);
    await addMemo(mod, M2);
    // 목업 model.html 332줄 drawWorkBar: ‘v{n} · {작성 상태}’(편집 중 작업본은 2803줄 값을 덮어씀)
    await expect(mod.locator('#ver')).toHaveText('v2 · 작업 중');
    await openModel(view, areaA);
    // tview(역할 없음): 작업본을 조회 전용으로 — 새 메모가 실시간으로 보임(접속 확인) · 편집 도구 숨김 · [확정 신청] DOM 없음(model.submit 없음)
    await expect.poll(() => memoTexts(view), { message: 'tview에 tmod의 새 메모가 보임(공동 편집 접속)', timeout: 30_000 }).toContain(M2);
    // F-651: 목업 model.html 2873 ~ 2876 — 역할 없는 조회는 머리에서 한 번(상태 + 툴팁 이유)만 말하고 캔버스 위 #ban-view 띠는 없다(띠는 담당 시스템 밖 outOfScope일 때만)
    await note(gaps['①'], '[①] 목업 2873 ~ 2876 — tview(역할 없음) #ban-view 띠 없음(머리에서 한 번)', async () => expect(view.locator('#ban-view')).toBeHidden({ timeout: 3_000 }));
    await expect(view.locator('#savest'), '머리 ‘조회 전용’').toContainText('조회 전용');
    // 목업 2878 · 295(F-541) — 툴팁 = ‘조회 전용 — 모델 편집은 <PERMS model.edit 역할 이름> 역할만 할 수 있습니다 · 지금 역할: 없음’
    await note(gaps['①'], '[①] 목업 2878 — tview 머리 툴팁 ‘조회 전용 — 모델 편집은 모델러 · 업무 담당자 역할만 할 수 있습니다 · 지금 역할: 없음’', async () =>
      expect(view.locator('#savest')).toHaveAttribute('title', '조회 전용 — 모델 편집은 모델러 · 업무 담당자 역할만 할 수 있습니다 · 지금 역할: 없음', { timeout: 3_000 }));
    await expect(view.locator(`${TOOLS} button[data-edit]`), '편집 도구 숨김').toHaveCount(0);
    await expect(view.locator('#confirm-btn'), 'tview [확정 신청] DOM 없음(PERMS model.submit 41)').toHaveCount(0);
    // tmod 접속자 목록에 tview(조회)
    await expect(mod.locator('#av-list .av[title^="시험 조회만"]'), 'tmod 접속자에 tview').toHaveCount(1, { timeout: 30_000 });
    // 편집 가능한 작업 버전에서는 [작업 완료 표시]가 보여야 한다(BH-529 — 숨김 판정의 짝)
    await note(deferred, '[①] BH-model-529(미룸 — FB-3 [작업 완료 표시] 미구현) — 작업 버전 편집 중 [작업 완료 표시] 버튼', async () => expect(mod.getByRole('button', { name: /작업 완료 (표시|풀기)/ })).toBeVisible({ timeout: 3_000 }));
    // 서버 쪽 확인용 — tview의 WS 연결 하나를 열어 둔다(③에서 review-hidden으로 닫히는지)
    const r = await CollabClient.tryOpen({ url: collab!.url, name: `model:${areaA}:2`, sid: await sidOf(view.context()) });
    expect(r.denied, 'tview WS 접속(작업 중)').toBeNull();
    tviewWs = r.client;
    expect(tviewWs.readOnly, 'tview WS = 조회 전용').toBe(true);
    await shot(mod, 's06-1-tmod-edit');
    await shot(view, 's06-1-tview-open');
  });

  test('[S-06][BH-model-529] ② tmod 확정 신청 → 결재 문서 · 화면이 새로고침 없이 결재 중 조회 전용(ban-lock · 이유 · 숨김) · 편집 시도가 서버에 반영되지 않음', async () => {
    const g = gaps['②'];
    dA2 = await submitApi(mod, areaA, 'S-06 영역 A v2 확정 신청');
    const doc = (await getDoc(mod, dA2)).doc!;
    expect(doc.step, '결재 문서 DA 단계').toBe('da');
    expect(doc.line.steps, '결재선 = DA → 최종(업무 담당자 할당 없음)').toEqual(['da', 'final']);
    expect((await versions(mod, areaA)).find((x) => x.ver === 2)?.state, '버전 = 검토 중').toBe('review');
    // 새로고침 없이(열린 화면) — 목업 2843: ‘검토 중 · <문서> (DA 승인) — 확정 신청으로 이 업무 영역은 모든 접속자에게 조회 전용입니다.’
    const lock = mod.locator('#ban-lock');
    const live = await note(g, '[②] 목업 2843 — 열린 화면의 #ban-lock(새로고침 없이)', async () => {
      await expect(lock).toContainText(`검토 중 · ${dA2}`, { timeout: 30_000 });
      await expect(lock).toContainText('확정 신청으로 이 업무 영역은 모든 접속자에게 조회 전용입니다');
    });
    await shot(mod, 's06-2-tmod-review-live');
    if (!live) await openModel(mod, areaA);
    await expect(lock, '#ban-lock 결재 중 문구').toContainText(`검토 중 · ${dA2}`, { timeout: 30_000 });
    await note(g, '[②] 목업 2843 — ‘(DA 승인)’ 단계 이름', async () => expect(lock).toContainText('(DA 승인)'));
    await note(g, '[②] 목업 2842 · app.js 711 — 배지 ‘v2 · 검토 중(DA 승인)’', async () => expect(mod.locator('#ver')).toHaveText('v2 · 검토 중(DA 승인)'));
    await note(g, '[②] 목업 2821 — 저장 상태 ‘검토 중 · 조회 전용’', async () => expect(mod.locator('#savest')).toContainText('검토 중 · 조회 전용'));
    // 신청자에게 [회수](목업 2845)
    await note(g, '[②] 목업 2845 — 신청자 머리 버튼 [회수]', async () => expect(mod.locator('#confirm-btn')).toHaveText('회수'));
    // 편집 도구 흐리게 + 이유(조회 전용 이유 — 결재 중)
    const tool = mod.locator(`${TOOLS} button[data-edit][title^="메모"]`);
    await expect(tool, '메모 도구 흐리게').toHaveAttribute('aria-disabled', 'true');
    await note(deferred, '[②] BH-model-301(못 덮음 — 관계 패널은 관계가 있어야 열리는데 관계 · 엔터티는 검사 막음 0건으로 만들 수 없음) — 조회 전용 이유(결재 중인 제출본이라 고칠 수 없습니다)', async () =>
      expect(mod.locator('body')).toContainText('결재 중인 제출본이라 고칠 수 없습니다', { timeout: 3_000 }));
    // BH-523: 되돌리기(작업본 기록 · 지운 항목 · 가져오기 취소) 흐리게 + 이유
    await note(deferred, '[②] BH-model-523(미룸 — 작업본 기록 · 지운 항목 · 가져오기 취소 미구현, ModelHead.tsx 78 ‘603w · 후속’) — 되돌리기 흐리게 + ‘결재 중에는 되돌릴 수 없습니다 — 신청을 회수한 뒤 하세요’', async () =>
      expect(mod.locator('[aria-disabled="true"][title*="결재 중에는 되돌릴 수 없습니다"], [aria-disabled="true"][data-tip*="결재 중에는 되돌릴 수 없습니다"]').first()).toBeAttached({ timeout: 3_000 }));
    // BH-529: 결재 중에는 [작업 완료 표시] 숨김
    await expect(mod.getByRole('button', { name: /작업 완료 (표시|풀기)/ }), 'BH-529 결재 중 숨김').toHaveCount(0);
    // 편집 시도 — 화면: 메모 본문 입력 · 메모 도구 · 단축키 M
    const ta = mod.locator('.memo textarea').first();
    await ta.focus();
    await mod.keyboard.type('-결재중편집');
    await mod.keyboard.press('Escape');
    await tool.click({ force: true });
    await mod.locator('#cv').click({ position: { x: 900, y: 500 } });
    await mod.keyboard.press('m');
    await mod.locator('#cv').click({ position: { x: 1000, y: 600 } });
    // 공동 편집 쓰기(신청자 WS) — 서버가 read-only로 거부
    const ws = await CollabClient.tryOpen({ url: collab!.url, name: `model:${areaA}:2`, sid: await sidOf(mod.context()) });
    expect(ws.denied, 'tmod WS 접속(결재 중 — 신청자)').toBeNull();
    expect(ws.client.readOnly, 'tmod WS = 조회 전용').toBe(true);
    transactAtomic(ws.client.doc, (w) => addEntity(w, { name: 'S06결재중', phys: 'S06_REVIEW' }));
    await waitUntil(() => ws.client.of('reject').length > 0 || ws.client.acked > 0, 15_000, 'tmod 결재 중 쓰기 응답');
    codes['tmod 결재 중 WS 쓰기'] = ws.client.of('reject').map((x) => x.reason).join(',') || `ACK ${ws.client.acked}`;
    expect(ws.client.of('reject').map((x) => x.reason), '결재 중 쓰기 거부').toContain('read-only');
    expect(ws.client.acked, 'ACK 없음').toBe(0);
    ws.client.destroy();
    // 다시 열어 서버본 확인 — 메모 본문 그대로 · 새 메모 · 엔터티 없음
    await openModel(mod, areaA);
    await expect.poll(() => memoTexts(mod), { timeout: 30_000 }).toEqual(expect.arrayContaining([M1, M2]));
    expect((await memoTexts(mod)).sort(), '서버본 = 메모 2개 그대로(편집 반영 없음)').toEqual([M1, M2].sort());
    expect(await domHas(mod, 'S06결재중'), 'WS 쓰기 반영 없음').toBe(false);
    await shot(mod, 's06-2-tmod-review');
  });

  test('[S-06][BH-model-008][BH-model-493][BH-model-499] ③ tview 열린 화면이 새로고침 없이 제출본에서 떨어져 마지막 확정본(v1) 조회 전용 — 제출본 내용 없음 · 새로 열어도 같음 · 집계에 제출본 숫자 없음', async () => {
    const g = gaps['③'];
    // 서버: 결재선 밖 연결은 review-hidden(4403)으로 닫힌다(§13.2)
    await waitUntil(() => tviewWs!.closeReasons.includes('review-hidden'), 20_000, 'tview WS 닫힘').catch(() => undefined);
    codes['tview 열린 WS(결재 중)'] = tviewWs!.closeReasons.filter(Boolean).join(',') || '닫히지 않음';
    expect(tviewWs!.closeReasons, '서버가 tview 연결을 review-hidden으로 닫음').toContain('review-hidden');
    tviewWs!.destroy();
    // 새 WS 접속도 거부
    const again = await CollabClient.tryOpen({ url: collab!.url, name: `model:${areaA}:2`, sid: await sidOf(view.context()) });
    codes['tview 새 WS(결재 중)'] = again.denied ?? '접속됨';
    expect(again.denied, 'tview 새 WS 접속 거부').toBe('review-hidden');
    // 화면(새로고침 없이): 목업 2829 — 배지 ‘v1 확정본’ · 띠 ‘v2는 결재 중이라 … 마지막 확정본 v1을 조회 전용으로 보여 줍니다.’ · 제출본 메모 없음 · 확정본 메모 보임
    const BAN = 'v2는 결재 중이라 신청자와 결재 담당자만 볼 수 있습니다. 마지막 확정본 v1을 조회 전용으로 보여 줍니다.';
    const lv = await note(g, '[③] BH-model-008 — 열린 화면이 새로고침 없이 확정본 v1로 전환(배지 · 띠 · 내용)', async () => {
      await expect(view.locator('#ver')).toHaveText('v1 확정본', { timeout: 30_000 });
      await expect(view.locator('#ban-lock')).toContainText(BAN);
      await expect.poll(() => memoTexts(view), { timeout: 10_000 }).toEqual([M1]);
    });
    test.info().annotations.push({ type: '③ 열린 화면(새로고침 없이) 상태', description: `배지 ${await view.locator('#ver').textContent()} · 띠 ${(await view.locator('#ban-lock').textContent().catch(() => '')) || '없음'} · 메모 ${JSON.stringify(await memoTexts(view))} · 연결 띠 ${await view.locator('#ban-off').isVisible()}` });
    await note(g, '[③] BH-model-008 — 열린 화면에 제출본 내용(v2 메모)이 남지 않음', async () => expect(await domHas(view, M2)).toBe(false));
    await shot(view, `s06-3-tview-live${lv ? '' : '-FAIL'}`);
    // 새로 열기
    await openModel(view, areaA);
    await expect(view.locator('#ver'), '새로 열기 — 배지 v1 확정본').toHaveText('v1 확정본', { timeout: 30_000 });
    await expect(view.locator('#ban-lock'), '새로 열기 — 띠(BH-008)').toContainText(BAN);
    await note(g, '[③] BH-model-008 — 새로 열기: 마지막 확정본 v1 내용(메모)을 조회 전용으로 보여 줌', async () =>
      expect.poll(() => memoTexts(view), { timeout: 15_000 }).toEqual([M1]));
    expect(await domHas(view, M2), '새로 열기 — 제출본 내용 없음').toBe(false);
    {
      // 원인 구분용: v1 사본 API에 메모가 있는지 · 같은 확정본을 ?snap=으로 열면 그려지는지
      const b = (await (await view.request.get(`/api/v1/areas/${areaA}/versions/1/snapshot`)).json()) as { body?: { memos?: unknown } };
      const ms = b.body?.memos;
      const n = Array.isArray(ms) ? ms.length : ms && typeof ms === 'object' ? Object.keys(ms).length : 0;
      await openModel(mod, areaA, dA1);
      const snapMemos = await expect.poll(() => memoTexts(mod), { timeout: 15_000 }).toEqual([M1]).then(() => 'v1 메모 그려짐', () => 'v1 메모 안 그려짐');
      test.info().annotations.push({ type: '③ 원인 구분', description: `tview v1 사본 API 메모 ${n}개 · tmod ?snap=${dA1} 화면: ${snapMemos} · tview 화면 메모 ${JSON.stringify(await memoTexts(view))}` });
    }
    expect(await domHas(view, dA2), '결재 중 문서 번호도 드러나지 않음').toBe(false);
    // 집계 · 띠(BH-493 · 499): 볼 수 있는 모델(확정본 v1) 기준 — 확정본과 같은 값. 제출본 문서 · 사본 API는 거부
    test.info().annotations.push({ type: '③ tview 영역 요약', description: await summary(view) });
    await note(g, '[③] BH-model-493 · 499 — 영역 요약 = 확정본 v1 값(엔터티 0 · 관계 0)', async () => expect(await summary(view)).toMatch(/엔터티\s*0\s*관계\s*0/));
    const vs = (await versions(view, areaA)).find((x) => x.ver === 2) as (Ver & { snapshot?: unknown }) | undefined;
    expect(vs?.state, 'tview 버전 목록 — v2 검토 중').toBe('review');
    expect(vs?.docId ?? null, 'tview 버전 목록 — 결재 중 문서 번호 숨김').toBeNull();
    expect(vs?.snapshot ?? null, 'tview 버전 목록 — 제출 사본 숨김').toBeNull();
    const sn = await view.request.get(`/api/v1/areas/${areaA}/versions/2/snapshot`);
    codes['tview v2 사본 API'] = await denied(sn, [403, 404]);
    const s1 = await view.request.get(`/api/v1/areas/${areaA}/versions/1/snapshot`);
    expect(s1.status(), 'tview 확정본 v1 사본 API = 200(model.view)').toBe(200);
    await note(g, '[③] BH-model-008 — tview 조회 전용(편집 도구 없음 · [확정 신청] 없음)', async () => {
      await expect(view.locator(`${TOOLS} button[data-edit]`)).toHaveCount(0);
      await expect(view.locator('#confirm-btn')).toHaveCount(0);
    });
    await shot(view, 's06-3-tview-reopen');
    // 결재선(tda)은 제출본을 본다 — 짝 확인
    await openModel(da, areaA);
    await expect.poll(() => memoTexts(da), { message: 'tda(결재선)는 제출본(v2) 내용을 봄', timeout: 30_000 }).toEqual(expect.arrayContaining([M1, M2]));
    await shot(da, 's06-3-tda-model');
  });

  test('[S-06][BH-model-007][BH-model-008] ④ 확정본 없는 영역 B — tmod 첫 신청 뒤 tview가 열면 내용 없이 ‘열람 제한’ · 제출 사본 주소(?snap=) 직접 열기도 내용 없음', async () => {
    const g = gaps['④'];
    await openModel(mod, areaB);
    await addMemo(mod, MB);
    dB = await submitApi(mod, areaB, 'S-06 영역 B v1 첫 확정 신청');
    await openModel(view, areaB);
    await expect(view.locator('#ver'), 'BH-008 괄호 — 확정본 없으면 ‘열람 제한’').toHaveText('열람 제한', { timeout: 30_000 });
    await expect.poll(() => memoTexts(view), { message: '내용 없음', timeout: 10_000 }).toEqual([]);
    expect(await domHas(view, MB), '제출본 내용 없음').toBe(false);
    // F-651: 목업 2834 — `${josa('v' + VER, '은/는')} 결재 중` · app.js 118 josa는 끝 글자가 한글 받침일 때만 ‘은’ → ‘v1’은 ‘v1는’
    await note(g, "[④] 목업 2834 — 띠 ‘v1는 결재 중이라 신청자와 결재 담당자만 볼 수 있습니다. 아직 확정본이 없어 보여 줄 내용이 없습니다.’", async () =>
      expect(view.locator('#ban-lock')).toContainText('v1는 결재 중이라 신청자와 결재 담당자만 볼 수 있습니다. 아직 확정본이 없어 보여 줄 내용이 없습니다.'));
    await shot(view, 's06-4-tview-noconfirmed');
    // ?snap=<결재 중 문서> 직접 — BH-007: 배지 ‘열람 제한’ · 띠 ‘<문서>는 결재 중입니다 — …’ · [결재 보기] · [확정 신청] 숨김
    await openModel(view, areaB, dB);
    expect(await domHas(view, MB), '?snap= — 제출본 내용 없음').toBe(false);
    await expect.poll(() => memoTexts(view), { message: '?snap= — 내용 없음', timeout: 10_000 }).toEqual([]);
    await expect(view.locator('#confirm-btn'), '?snap= — [확정 신청] 숨김').toHaveCount(0);
    const link = (await view.locator('#ban-lock-a').count()) ? ((await view.locator('#ban-lock-a').textContent()) ?? '').trim() : null;
    expect(link, '?snap= — 결재 중 문서로 가는 [결재 보기] 없음').not.toBe('결재 보기');
    if (link !== null) conflicts.push(`[④] BH-model-007 — ?snap=${dB}: 목업은 띠 링크 숨김 / 실제 링크 ‘${link}’(‘열 수 없음’ 판정의 링크)`);
    const badge = ((await view.locator('#ver').textContent()) ?? '').trim();
    const ban = ((await view.locator('#ban-lock').textContent().catch(() => '')) ?? '').trim();
    test.info().annotations.push({ type: '④ tview ?snap=<결재 중 문서>', description: `배지 ${badge} · 띠 ${ban}` });
    if (badge !== '열람 제한' || !ban.includes(`${dB}는 결재 중입니다 — 결재 중인 제출본은 신청자와 결재 담당자만 볼 수 있습니다.`))
      conflicts.push(`[④] BH-model-007 — ?snap=${dB}(결재 중, 볼 수 없음): 목업 배지 ‘열람 제한’ · 띠 ‘<문서>는 결재 중입니다 — …’ / 실제 배지 ‘${badge}’ · 띠 ‘${ban}’ (상세 API가 404로 존재를 숨겨 화면이 ‘없는 문서’로 판정 — §13.2 · F-449)`);
    await shot(view, 's06-4-tview-snap');
    const sn = await view.request.get(`/api/v1/areas/${areaB}/versions/1/snapshot`);
    codes['tview B v1 사본 API'] = await denied(sn, [403, 404]);
    // taud(감리 — ERP 담당)도 같음
    await openModel(aud, areaB);
    await expect(aud.locator('#ver'), 'taud — 열람 제한').toHaveText('열람 제한', { timeout: 30_000 });
    expect(await domHas(aud, MB), 'taud — 제출본 내용 없음').toBe(false);
    await shot(aud, 's06-4-taud-noconfirmed');
  });

  test('[S-06][BH-approvals-030][BH-approvals-040] ⑤ 결재함 — taud · tview: 결재 중 문서가 목록 · 건수에 없음 · 상세는 열람 권한 없음(내용 없음) · API 직접 조회 거부', async () => {
    const g = gaps['⑤'];
    for (const [who, p] of [['taud', aud], ['tview', view]] as const) {
      for (const box of ['queue', 'mine', 'cc', 'all'] as const) {
        const ids = await boxIds(p, box);
        expect(ids, `${who} ${box} 목록에 결재 중 문서 없음`).not.toContain(dA2);
        expect(ids, `${who} ${box} 목록에 결재 중 문서 없음(B)`).not.toContain(dB);
      }
      const rows = await boxRows(p, 'all');
      expect(rows, `${who} 결재함 화면 목록`).not.toContain(dA2);
      // 건수(목록 응답의 상자 건수) — 결재 중 문서가 세지지 않음(대기함 0)
      const lr = await p.request.get('/api/v1/approvals?box=queue&limit=100');
      const lj = (await lr.json()) as { items: unknown[]; counts?: Record<string, number>; total?: number };
      test.info().annotations.push({ type: `⑤ ${who} 대기함 응답 건수`, description: JSON.stringify({ items: lj.items.length, counts: lj.counts ?? null, total: lj.total ?? null }) });
      expect(lj.items.length, `${who} 대기함 0건`).toBe(0);
      if (lj.counts?.queue !== undefined) expect(lj.counts.queue, `${who} 대기함 건수 0`).toBe(0);
      // API 직접 조회
      const gd = await getDoc(p, dA2);
      codes[`${who} 결재 중 상세 API`] = String(gd.status);
      expect([403, 404], `${who} 상세 API 거부`).toContain(gd.status);
      for (const sub of [`/api/v1/approvals/${dA2}/snapshot/items`]) {
        const r = await p.request.get(sub);
        codes[`${who} 결재 중 사본 항목 API`] = await denied(r, [403, 404]);
      }
      // 상세 화면(?doc=) — 내용 없음 · 처리 버튼 없음. 목업 692 문구는 conflicts(§13.2 404 숨김)
      const pn = await openDoc(p, dA2);
      await expect(pn.locator('#btn-apr'), `${who} [승인] 없음`).toHaveCount(0);
      expect(await domHas(p, 'S-06 영역 A v2 확정 신청'), `${who} 상세에 문서 제목 없음`).toBe(false);
      const h2 = ((await pn.locator('h2').first().textContent()) ?? '').trim();
      const txt = ((await pn.textContent()) ?? '').replace(/\s+/g, ' ');
      if (h2 !== '열람 권한이 없습니다' || !txt.includes('결재 중인 문서는 신청자와 이 문서의 결재 담당자만 볼 수 있습니다. 결재가 끝나면 참조자 · 결재 역할도 볼 수 있습니다.'))
        conflicts.push(`[⑤] BH-approvals-040 — ${who} 결재 중 문서 상세: 목업 692 ‘열람 권한이 없습니다’ + 결재 중 안내 / 실제 제목 ‘${h2}’ (API 404 — 존재 숨김 §13.2)`);
      await shot(p, `s06-5-${who}-detail`);
    }
    // 결재선 밖 다른 결재 역할 — tda2(DA, 담당 RQMS)는 대기함 · 상세 모두 없음은 범위 밖이라 생략(S-07 몫). 여기서는 taud(appr.viewall)도 결재 중은 못 봄을 위에서 확인
    await note(g, '[⑤] BH-approvals-030 — taud(appr.viewall)도 결재 중 문서는 전체 상자에 없음', async () => expect(await boxIds(aud, 'all')).not.toContain(dA2));
  });

  test('[S-06][BH-approvals-030][BH-approvals-048] ⑥ tda DA 승인(화면) → town 최종 승인(화면) — 단계마다 대기함 · 버튼 · 미니 스테퍼 · 최종 뒤 confirmed · 확정본 보기 링크', async () => {
    const g = gaps['⑥'];
    // DA 단계: tda 대기함에 있음 · town 대기함에 없음 · town 상세에 [승인] 없음
    expect(await boxIds(da, 'queue'), 'DA 단계 — tda 대기함').toContain(dA2);
    expect(await boxIds(own, 'queue'), 'DA 단계 — town 대기함에 없음').not.toContain(dA2);
    expect(await boxIds(mod, 'queue'), '신청자 대기함에 없음').not.toContain(dA2);
    expect(await miniOf(mod, 'mine', dA2), '미니 스테퍼 — 3단계 중 2단계').toEqual({ dots: ['done', 'cur', 'wait'], sr: '3단계 중 2단계,' });
    const op = await openDoc(own, dA2);
    await expect(op.locator('#btn-apr'), 'DA 단계 — town [승인] 없음').toHaveCount(0);
    await shot(own, 's06-6-town-da-step');
    // tda 화면 승인
    expect(await boxRows(da, 'queue')).toContain(dA2);
    await da.locator(`#rows tr[data-id="${dA2}"]`).click();
    const pn = da.getByRole('complementary', { name: '결재 문서' });
    await expect(pn.locator('#btn-apr'), 'tda [승인] 보임').toBeVisible();
    // BH-048 머리 링크(결재 중) — ‘v2 모델 보기’(model?area&snap) · ‘v1 대비 변경’ · 결재 중이면 ‘DDL (검토용)’
    await note(g, '[⑥] BH-approvals-048 — 결재 중 머리 링크 ‘v2 모델 보기’ → /model?area&snap', async () => {
      const a = pn.locator('.linkrow a', { hasText: 'v2 모델 보기' });
      await expect(a).toBeVisible();
      await expect(a).toHaveAttribute('href', `/model?area=${areaA}&snap=${dA2}`);
    });
    await note(g, '[⑥] BH-approvals-048 — ‘v1 대비 변경’ · ‘DDL (검토용)’', async () => {
      await expect(pn.locator('.linkrow')).toContainText('v1 대비 변경');
      await expect(pn.locator('.linkrow')).toContainText('DDL (검토용)');
    });
    await shot(da, 's06-6-tda-queue');
    const r1 = await approveInPanel(da, dA2);
    expect(r1.status(), await r1.text()).toBe(200);
    expect(((await r1.json()) as { step: string }).step).toBe('final');
    // 최종 단계: town 대기함에 있음 · tda 대기함에 없음 · tda 상세 [승인] 없음
    expect(await boxIds(own, 'queue'), '최종 단계 — town 대기함').toContain(dA2);
    expect(await boxIds(da, 'queue'), '최종 단계 — tda 대기함에 없음').not.toContain(dA2);
    expect(await miniOf(mod, 'mine', dA2), '미니 스테퍼 — 3단계 중 3단계').toEqual({ dots: ['done', 'done', 'cur'], sr: '3단계 중 3단계,' });
    const dp = await openDoc(da, dA2);
    await expect(dp.locator('#btn-apr'), '최종 단계 — tda [승인] 없음').toHaveCount(0);
    // 결재 중(최종 단계)에도 tview · taud는 여전히 못 봄
    expect((await getDoc(view, dA2)).status, '최종 단계 — tview 상세 거부').toBe(404);
    // town 화면 승인
    expect(await boxRows(own, 'queue')).toContain(dA2);
    await own.locator(`#rows tr[data-id="${dA2}"]`).click();
    await expect(own.getByRole('complementary', { name: '결재 문서' }).locator('#btn-apr'), 'town [승인] 보임').toBeVisible();
    await shot(own, 's06-6-town-queue');
    const r2 = await approveInPanel(own, dA2);
    expect(r2.status(), await r2.text()).toBe(200);
    expect(((await r2.json()) as { step: string }).step).toBe('done');
    expect((await versions(mod, areaA)).find((x) => x.ver === 2)?.state, '최종 승인 뒤 v2 confirmed').toBe('confirmed');
    expect(await miniOf(mod, 'mine', dA2), '미니 스테퍼 — 모두 완료').toEqual({ dots: ['done', 'done', 'done'], sr: '3단계 모두 완료,' });
    for (const [who, p] of [['tmod', mod], ['tda', da], ['town', own]] as const) expect(await boxIds(p, 'queue'), `완료 — ${who} 대기함에 없음`).not.toContain(dA2);
    // 완료 바닥 ‘v2 확정본 보기’(목업 707) · 머리 ‘v2 모델 보기’(BH-048)
    const done = await openDoc(own, dA2);
    await note(g, '[⑥] 목업 707 — 완료 바닥 ‘v2 확정본 보기’ → /model?area&snap', async () => expect(done.getByRole('link', { name: 'v2 확정본 보기' })).toHaveAttribute('href', `/model?area=${areaA}&snap=${dA2}`));
    await note(g, '[⑥] BH-approvals-048 — 완료 머리 링크 ‘v2 모델 보기’', async () => expect(done.locator('.linkrow a', { hasText: 'v2 모델 보기' })).toHaveAttribute('href', `/model?area=${areaA}&snap=${dA2}`));
    await shot(own, 's06-6-town-done');
    // 결재가 끝나면 결재 역할(taud — appr.viewall)은 볼 수 있다(BH-040 둘째 문장) · tview(appr.viewall 없음)는 그대로 못 봄
    const ta = await getDoc(aud, dA2);
    codes['taud 완료 문서 상세 API'] = String(ta.status);
    expect(ta.status, '완료 뒤 taud(appr.viewall) 상세 200').toBe(200);
    codes['tview 완료 문서 상세 API'] = String((await getDoc(view, dA2)).status);
  });

  test('[S-06][BH-model-529] ⑦ 확정본 잠금 — tmod가 v2를 열면 확정본 조회 전용 · 편집 API · 공동 편집 쓰기 거부 · tview가 다시 열면 새 확정본 v2', async () => {
    const g = gaps['⑦'];
    // 최종 승인은 확정만 한다 — 다음 작업 버전은 명시적 [v<n+1> 작업 시작]으로 연다(D-070 1 · BH-model-060 ~ 062 · model-effects.ts 104줄).
    // 그 뒤 영역 주소는 v3 작업본, 확정된 v2는 사본 주소(?snap=<문서>, 결재함 ‘v2 확정본 보기’와 같은 주소)로 연다
    const vs = await versions(mod, areaA);
    test.info().annotations.push({ type: '⑦ 최종 승인 뒤 버전', description: vs.map((x) => `v${x.ver} ${x.state}`).join(' · ') });
    expect(vs.find((x) => x.ver === 2)?.state, 'v2 확정').toBe('confirmed');
    expect(vs.find((x) => x.ver === 3), '최종 승인이 다음 작업 버전을 만들지 않음(D-070)').toBeUndefined();
    // 준비(준비 단계 v2와 같은 경로): tmod가 v3 작업 시작
    const nx = await mod.request.post(`/api/v1/areas/${areaA}/versions/2/next`, { headers: { 'idempotency-key': randomUUID() } });
    expect([200, 201], `다음 작업 버전 v3 — ${await nx.text()}`).toContain(nx.status());
    expect((await versions(mod, areaA)).find((x) => x.ver === 3)?.state, 'A v3 작업 중').toBe('edit');
    await openModel(mod, areaA, dA2);
    // 목업 2842 · 2843(SNAP · 완료) — 배지 ‘v2 확정본’ · 띠 ‘<문서> · v2 확정본 — 신청 시점에 저장된 사본 그대로 조회 전용으로 보여 줍니다. 지금 작업 버전은 v3입니다.’ · 버튼 [v3 작업 버전 열기]
    await expect(mod.locator('#ver'), '배지 ‘v2 확정본’').toHaveText('v2 확정본', { timeout: 30_000 });
    await expect(mod.locator('#ban-lock'), '확정본 사본 띠').toContainText(`${dA2} · v2 확정본`, { timeout: 30_000 });
    await note(g, '[⑦] 목업 2843 — 띠 ‘신청 시점에 저장된 사본 그대로 조회 전용으로 보여 줍니다. 지금 작업 버전은 v3입니다.’', async () =>
      expect(mod.locator('#ban-lock')).toContainText('신청 시점에 저장된 사본 그대로 조회 전용으로 보여 줍니다. 지금 작업 버전은 v3입니다.'));
    await note(g, '[⑦] 목업 2847 — 머리 버튼 [v3 작업 버전 열기]', async () => expect(mod.locator('#confirm-btn')).toHaveText('v3 작업 버전 열기'));
    await expect.poll(async () => (await memoTexts(mod)).sort(), { message: '확정본 내용 = v2 제출본', timeout: 30_000 }).toEqual([M1, M2].sort());
    const tool = mod.locator(`${TOOLS} button[data-edit][title^="메모"]`);
    expect((await tool.count()) === 0 || (await tool.getAttribute('aria-disabled')) === 'true', '확정본 — 메모 도구 숨김 또는 흐리게').toBe(true);
    await expect(mod.locator('.memo textarea').first(), '확정본 — 메모 본문 읽기 전용').toHaveAttribute('readonly', '');
    await note(deferred, "[⑦] BH-model-301(못 덮음 — 관계 패널) — 조회 전용 이유 ‘확정본이라 고칠 수 없습니다 · 새 버전에서 고치세요’", async () =>
      expect(mod.locator('body')).toContainText('확정본이라 고칠 수 없습니다 · 새 버전에서 고치세요', { timeout: 3_000 }));
    await note(deferred, "[⑦] BH-model-523(미룸 — 603w · 후속) — 되돌리기 흐리게 + ‘확정본은 고칠 수 없습니다 — 다음 작업 버전에서 하세요’", async () =>
      expect(mod.locator('[aria-disabled="true"][title*="확정본은 고칠 수 없습니다 — 다음 작업 버전에서 하세요"], [aria-disabled="true"][data-tip*="확정본은 고칠 수 없습니다 — 다음 작업 버전에서 하세요"]').first()).toBeAttached({ timeout: 3_000 }));
    await expect(mod.getByRole('button', { name: /작업 완료 (표시|풀기)/ }), 'BH-529 확정본 숨김').toHaveCount(0);
    await shot(mod, 's06-7-tmod-confirmed');
    // 편집 API — 확정 버전 신청(상태 거부)
    const v2 = (await versions(mod, areaA)).find((x) => x.ver === 2)!;
    const sr = await mod.request.post(`/api/v1/areas/${areaA}/versions/2/submit`, { headers: { 'idempotency-key': randomUUID() }, data: { expectedRev: v2.rev, expectedSeq: 0, title: 'S-06 확정본 재신청', why: 'S-06 확정본 재신청 우회' } });
    codes['tmod 확정본 신청 API'] = await denied(sr, [409, 422]);
    // 공동 편집 쓰기 — 확정본 문서는 모두 조회 전용, 쓰기 거부
    const ws = await CollabClient.tryOpen({ url: collab!.url, name: `model:${areaA}:2`, sid: await sidOf(mod.context()) });
    if (ws.denied) codes['tmod 확정본 WS'] = `접속 거부 ${ws.denied}`;
    else {
      expect(ws.client.readOnly, '확정본 WS = 조회 전용').toBe(true);
      transactAtomic(ws.client.doc, (w) => addEntity(w, { name: 'S06확정본', phys: 'S06_CONF' }));
      await waitUntil(() => ws.client.of('reject').length > 0 || ws.client.acked > 0, 15_000, '확정본 쓰기 응답');
      codes['tmod 확정본 WS 쓰기'] = ws.client.of('reject').map((x) => x.reason).join(',') || `ACK ${ws.client.acked}`;
      expect(ws.client.acked, '확정본 쓰기 ACK 없음').toBe(0);
      expect(ws.client.of('reject').length, '확정본 쓰기 거부').toBeGreaterThan(0);
      ws.client.destroy();
    }
    // 화면 편집 시도 → 다시 열어 그대로
    await mod.locator('.memo textarea').first().focus();
    await mod.keyboard.type('-확정본편집');
    await mod.keyboard.press('Escape');
    await openModel(mod, areaA, dA2);
    await expect.poll(async () => (await memoTexts(mod)).sort(), { message: '확정본 그대로', timeout: 30_000 }).toEqual([M1, M2].sort());
    expect(await domHas(mod, 'S06확정본'), 'WS 쓰기 반영 없음').toBe(false);
    // tview 다시 열기 — 결재가 끝나 새 확정본(v2)을 이어받은 작업 버전 v3가 보임(배지 판 번호가 올라감 · 제출본이던 v2 메모가 이제 보임)
    await openModel(view, areaA);
    await expect(view.locator('#ver'), 'tview 배지 판 번호 올라감(v3 작업 중)').toHaveText(/^v3 /, { timeout: 30_000 });
    await expect.poll(async () => (await memoTexts(view)).sort(), { message: 'tview — 새 확정본(v2) 내용', timeout: 30_000 }).toEqual([M1, M2].sort());
    await expect(view.locator('#ban-lock'), 'tview — 결재 중 띠 사라짐').toHaveCount(0);
    // 확정본 사본 주소 — BH-model-007: 승인된 확정본은 모델 조회 범위(canSeeModelDoc)로 판정 → tview도 v2 확정본을 본다
    await openModel(view, areaA, dA2);
    test.info().annotations.push({ type: '⑦ tview ?snap=<완료 문서>', description: `배지 ${await view.locator('#ver').textContent()} · 띠 ${(await view.locator('#ban-lock').textContent().catch(() => '')) || '없음'}` });
    await note(g, '[⑦] BH-model-007 — 승인된 확정본(?snap=<완료 문서>)은 모델 조회 범위로 열림: tview 배지 ‘v2 확정본’ · v2 내용', async () => {
      await expect(view.locator('#ver')).toHaveText('v2 확정본', { timeout: 15_000 });
      await expect.poll(async () => (await memoTexts(view)).sort(), { timeout: 10_000 }).toEqual([M1, M2].sort());
    });
    await shot(view, 's06-7-tview-new-confirmed');
  });

  test('[S-06] ⑧ 거부 — tview · taud 신청 API 403 · town의 DA 단계 승인 거부 · tda의 최종 승인 API 거부', async () => {
    // 신청 대상 작업 버전: A v3(최종 승인이 만든 다음 작업 버전)
    const v3 = (await versions(mod, areaA)).find((x) => x.state === 'edit')!;
    expect(v3.ver).toBe(3);
    for (const [who, p] of [['tview', view], ['taud', aud]] as const) {
      const r = await p.request.post(`/api/v1/areas/${areaA}/versions/3/submit`, { headers: { 'idempotency-key': randomUUID() }, data: { expectedRev: v3.rev, expectedSeq: 0, title: 'S-06 우회', why: `S-06 ${who} 신청 우회` } });
      codes[`${who} 신청 API`] = await denied(r, [403]);
      await openModel(p, areaA);
      await expect(p.locator('#confirm-btn'), `${who} [확정 신청] DOM 없음`).toHaveCount(0);
    }
    expect((await versions(mod, areaA)).find((x) => x.ver === 3)?.state, 'v3 그대로 edit').toBe('edit');
    // 영역 B 문서(DA 단계): town이 DA 단계 승인 → 거부
    let d = (await getDoc(mod, dB)).doc!;
    expect(d.step).toBe('da');
    const ob = await openDoc(own, dB);
    await expect(ob.locator('#btn-apr'), 'DA 단계 — town [승인] 없음').toHaveCount(0);
    const r1 = await own.request.post(`/api/v1/approvals/${dB}/approve`, { headers: { 'If-Match': String(d.rev) }, data: { why: 'S-06 town DA 단계 우회' } });
    codes['town DA 단계 승인 API'] = await denied(r1, [403]);
    expect((await getDoc(mod, dB)).doc!.step, '문서 그대로 da').toBe('da');
    // tda DA 승인(API) → 최종 단계에서 tda의 최종 승인 → 거부
    expect(await approveApi(da, dB, 'S-06 영역 B DA 승인')).toBe('final');
    d = (await getDoc(mod, dB)).doc!;
    const r2 = await da.request.post(`/api/v1/approvals/${dB}/approve`, { headers: { 'If-Match': String(d.rev) }, data: { why: 'S-06 tda 최종 우회' } });
    codes['tda 최종 승인 API'] = await denied(r2, [403]);
    expect((await getDoc(mod, dB)).doc!.step, '문서 그대로 final').toBe('final');
    // tview · taud의 승인 API(결재 중 — 존재 숨김)
    for (const [who, p] of [['tview', view], ['taud', aud]] as const) {
      const r = await p.request.post(`/api/v1/approvals/${dB}/approve`, { headers: { 'If-Match': String(d.rev) }, data: { why: `S-06 ${who} 승인 우회` } });
      codes[`${who} 결재 중 승인 API`] = await denied(r, [403, 404]);
    }
    expect((await getDoc(mod, dB)).doc!.step, '문서 그대로 final').toBe('final');
    await shot(own, 's06-8-town-da-denied');
  });

  // 판정 — serial이라 시험을 나누면 첫 실패 뒤가 돌지 않는다. 한 시험에서 단계마다 expect.soft로 모두 판정한다
  test('[S-06][BH-model-007][BH-model-008][BH-model-493][BH-model-499][BH-approvals-030][BH-approvals-040][BH-approvals-048] 판정 ①~⑧ — 앞 단계에서 모은 목업 · 동작 목록 차이가 단계마다 없어야 한다', () => {
    test.info().annotations.push({ type: 'API 응답 코드(계정 대조 표)', description: JSON.stringify(codes) });
    test.info().annotations.push({ type: '설계 충돌(§13.2 404 숨김 ↔ 목업 문구 — 판정 제외 · 조정자 판단)', description: conflicts.join(' | ') || '없음' });
    test.info().annotations.push({ type: '판정 제외 — 미룸 · 못 덮음(확인 결과)', description: deferred.join(' | ') || '없음' });
    for (const step of Object.keys(gaps) as Step[]) {
      test.info().annotations.push({ type: `차이 ${step}`, description: gaps[step].join(' | ') || '없음' });
      expect.soft(gaps[step], `${step} — ${gaps[step].join(' | ')}`).toEqual([]);
    }
  });
});
