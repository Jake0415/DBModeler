// S-18 처음 표준화 완주(T-P2-705, 역할 시나리오 QA) — 한 데이터가 0단계(사전 준비)부터 승인본 DDL까지 간다. 조회만(tview)은 단계마다 바꿀 수 없다.
// 흐름(02-flows §5.6.1 387 ~ 411줄 · 진행 띠 429 ~ 440줄 · §5.7): ① 사전 신청(tmodin) → ② 사전 결재(tda) · 반영 → ③ 모델 엑셀 가져오기(tmodin) · 띠 ‘✓ 모델 등록’ →
//   ④ 표준 맞추기 적용 · 띠 ② → ⑤ 남은 용어 신청 → ⑥ 용어 승인(tda) → 반영 · 띠 ③ → ⑦ 모델 검증(일괄 처리 · 막음 0건) · 띠 ④ →
//   ⑧ 확정 신청(tmodin) → DA 승인(tda) → 최종 승인(town) → ⑨ 승인본 DDL(기본 = 최신 확정본) 내려받기 · 띠 끝 상태 → ⑩ 단계마다 tview 조회만.
// 기대 근거(목업 = 사양 — 구현에서 베끼지 않음):
// - 02-flows 333줄(사전 신청 결재 문서의 다음 단계 링크) · 429 ~ 440줄(진행 띠 모양 · 건수 · 지금 단계 · 권한 R-17 · 보이는 영역 = 한 번도 확정되지 않은 영역) ·
//   442 ~ 451줄(모델 검증 일괄 처리 A-5) · §5.7(확정 신청 → DA → 최종 → 확정 버전).
// - 동작 목록 docs/impl/trace/behaviors: model.json BH-model-472(모델 화면 띠) · 473(첫 확정 뒤 띠 사라짐) · 474(④ 모델 검증 = check=1로 패널) · 477(반영 뒤 남은 할 일 토스트) ·
//   481 · 482 · 485(일괄 처리 — FK 후보 [관계 한 번에 만들기] · 정의 [표로 한 번에 입력]) · 492(권한 없으면 ‘모델러가 처리할 단계’),
//   standardize.json BH-standardize-046(조회 전용) · 054(띠) · 057(승인 용어 [반영]) · 059(칩 수 = 띠 수), approvals.json BH-approvals-162(다음 단계 링크),
//   ddl.json BH-ddl-032(기본 기준 = 최신 확정본), import-excel.json BH-import-excel-040(참조 컬럼 빠짐 → FK 후보) · 073(완료 안내).
// - 권한표 packages/rules PERMS: dict.request · model.edit · model.submit = modeler, appr.da = da, appr.final = owner, out.export = modeler · da · owner · auditor,
//   model.view · dict.view = '*'. 15-rbac: 역할이 없으면 숨김, 모델러가 지금만 못 하면 흐리게 + 이유.
// 계정(packages/domain test-accounts): tmodin(모델러 · 내부 · ERP — 신청 · 가져오기 · 표준 맞추기 · 검증 · 확정 신청) · tda(사전 · 용어 결재 · DA 승인) ·
//   town(최종 승인) · tview(역할 없음 — 조회만) · tadm(준비: 시스템 ERP만 API로).
// 데이터: tadm이 API로 시스템 ERP(Oracle). 사전 · 모델 내용은 화면(사전 바구니 신청 · 엑셀 가져오기 · 표준 맞추기 · 결재함 · 확정 신청)으로만. 엑셀은 실행 중에 만든다
//   (model-def-data defXlsx — 접두어 S18). DB 직접 쓰기 없음. 로그인 화면은 tmodin 한 번만 실제로, 나머지는 로그인 상태(쿠키)만.
//   예외 하나(D-180 §3): ④ 앞 준비로 조합 이름 용어(LATE)를 결재 API로 사전에 넣는다 — 가져온 속성의 표준 상태가 가져올 때 사전 기준이라
//   ‘사전에 있음’은 가져온 뒤 사전이 바뀌어야 생긴다(0단계 사전 준비는 가져오기 앞이라 그 용어 이름은 가져올 때 이미 표준이 된다).
// tview 확인 방법: 단계마다 그 단계 화면 · API를 한 번씩(⑩을 따로 돌지 않고 단계 안에서) — 표 tv에 모아 끝에 출력.
// 배정 단계로 미룬 칸(판정에서 뺌 — 확인 결과는 deferred에 남긴다):
//   ① 사전 엑셀 일괄(/excel-import) = P3 ‘사전 엑셀 일괄’(01-task-list 31 · 182줄, assign.json excel-import.html P3) → 사전 바구니 신청(dictionary 화면)으로 0단계를 만든다.
//   ⑤ 용어 자동분석(/term-wizard) = P3 ‘용어 자동분석 · 공통표준 새 판’(01-task-list 36 · 187줄) → 표준 맞추기의 ‘용어 신청 묶음’(02-flows 330줄 — 1 ~ 2건용 빠른 처리)으로 신청한다.
//   표준 맞추기 [실행 취소](F-608) · 미등록 단어만 표시(F-636) — 확인하지 않는다.
// 판정: 흐름에 꼭 필요한 값(문서 번호 · 영역 · 버전 상태)은 그 자리에서 단언하고, 목업 · 동작 목록 · 권한표와 다른 점은 gapExpect로 모아 파일 끝 시험이 판정한다(s15 · s19 방식).
// 결함 뒤 우회(판정은 그대로 실패 — 뒤 단계를 보려고만): ⑤ 표준 맞추기 용어 신청이 실패하면 사전 바구니 용어 신청으로, ⑦ 일괄 처리 [표로 한 번에 입력]이 없으면
//   속성 패널 정의 칸(한 칸씩)으로 빈 정의를 채운다. 우회한 것은 허용 경로 표 allow에 ‘우회’로 남긴다.
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { expect, test, type APIRequestContext, type APIResponse, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { XLSX_MIME, defXlsx, type DefRow } from '../fixtures/model-def-data';
import { requestDict } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { stopCollab, type CollabHandle } from './collab-server';
import { approveInPanel, basketWords, gapExpect, getDoc, loginWith, openDoc, submitBasket, testPassword } from './support';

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
const SHOT_DIR = resolve(ROOT, 'test-results/s705');
const W = { origin: BASE };

const ERP = { code: 'ERP', name: '통합ERP' };
const AREA = 'S18고객주문';
const FILE = 'S18고객주문_정의서.xlsx';
/** 0단계에서 사전에 새로 넣는 단어 — 승인되면 ‘멤버십번호’가 조합 가능(③ 남은 용어)이 된다 */
const NEW_WORD = { name: '멤버십', abbr: 'MBSP', eng: 'Membership' };
/** ⑤ 우회(사전 바구니 용어 신청)에 쓰는 용어 — 도메인은 바구니 선택 목록(forms TERM_DOMAINS + 추천)에 있는 사전 도메인 */
const TERM = { name: '멤버십번호', abbr: 'MBSP_NO', dom: '명V100' };
/** 02-flows 433줄 · 목업 app.js flowBand — 단계 이름 */
const STEP_NAMES = ['모델 등록', '표준 입히기', '남은 용어', '검증 · 신청'];
/** 02-flows 436줄 · BH-model-492 */
const NO_ROLE_STEP = '모델러가 처리할 단계';

const col = (t: string, tl: string, c: string, cl: string, type: string, o: DefRow = {}): DefRow => ({ table_name: t, table_logical_name: tl, column_name: c, column_logical_name: cl, data_type: type, ...o });
/**
 * ④ ‘사전에 있음’을 만드는 조합 이름 — 사전 단어(주문 ORDR · 접수 RCPT · 일자 YMD)로만 되고 용어는 없는 이름. 가져온 속성의 표준 상태는 그때 사전 기준 이름 판정이라
 * (목업 import.html 143 · 253 · import-excel stdOf · app.js 1912 — D-180 §3: 이름이 사전 용어와 같으면 물리명이 달라도 표준) 가져올 때는 조합 가능,
 * 가져온 뒤(④ 앞) 이 용어를 사전에 넣으면(결재 API — 준비) ‘사전에 있음’ · 물리명 제안 ORDR_DT → ORDR_RCPT_YMD로 ② 표준 입히기를 거친다.
 */
const LATE = { name: '주문접수일자', abbr: 'ORDR_RCPT_YMD', dom: '연월일C8', parts: ['주문', '접수', '일자'] } as const;
/**
 * 고객 · 주문. 사전에 있는 용어(고객번호 CUST_NO · 고객명 CUST_NM · 주문번호 ORDR_NO · 주문금액 ORDR_AMT — 가져올 때 이미 표준) · 가져온 뒤 사전에 넣는 용어(LATE 주문접수일자) ·
 * 0단계 뒤 조합 가능(멤버십번호 = 멤버십(새 단어) + 번호) — 이름 끝 분류어(번호)로 도메인이 제안된다.
 * 주문.고객번호는 참조 테이블만 적어 FK 후보로 들어온다(BH-import-excel-040) · 정의(설명)가 빈 컬럼(멤버십번호) — ⑦ 일괄 처리 대상.
 */
const rows = (): DefRow[] => [
  col('S18_CUST_M', '고객', 'CUST_NO', '고객번호', 'VARCHAR2', { table_description: '고객 기본 정보', length: '20', pk_yn: 'Y', required: 'Y', description: '고객을 식별하는 번호' }),
  col('S18_CUST_M', '고객', 'CUST_NM', '고객명', 'VARCHAR2', { table_description: '고객 기본 정보', length: '100', description: '고객 이름' }),
  col('S18_CUST_M', '고객', 'MBSP_NO', '멤버십번호', 'VARCHAR2', { table_description: '고객 기본 정보', length: '20' }),
  col('S18_ORDR_M', '주문', 'ORDR_NO', '주문번호', 'VARCHAR2', { table_description: '주문 정보', length: '20', pk_yn: 'Y', required: 'Y', description: '주문을 식별하는 번호' }),
  col('S18_ORDR_M', '주문', 'ORDR_DT', LATE.name, 'VARCHAR2', { table_description: '주문 정보', length: '8', description: '주문을 접수한 날짜' }),
  col('S18_ORDR_M', '주문', 'ORDR_AMT', '주문금액', 'NUMBER', { table_description: '주문 정보', length: '15', description: '주문 총액' }),
  col('S18_ORDR_M', '주문', 'CUST_NO', '고객번호', 'VARCHAR2', { table_description: '주문 정보', length: '20', description: '주문한 고객', fk_ref_table: 'S18_CUST_M' }),
];

type Id = 'tadm' | 'tmodin' | 'tda' | 'town' | 'tview';
const C = {} as Record<Id, BrowserContext>;
const P = {} as Record<Id, Page>;
const contexts: BrowserContext[] = [];
let collab: CollabHandle | null = null;
let worker: ChildProcess | null = null;
let areaId = '';
let dictDoc = '';
let termDoc = '';
/** 용어 신청 경로 — std = 표준 맞추기(기본) · basket = 사전 바구니(표준 맞추기 신청이 제품 결함으로 실패했을 때) */
let termVia: 'std' | 'basket' = 'std';
let confDoc = '';
let keyN = 0;
const idem = () => ({ ...W, 'idempotency-key': `s18-${Date.now()}-${keyN++}` });
const api = (id: Id): APIRequestContext => C[id].request;
const json = async <T>(r: APIResponse, status = 200): Promise<T> => {
  expect(r.status(), `${r.url()} — ${await r.text()}`).toBe(status);
  return (await r.json()) as T;
};

const gaps: string[] = [];
const sx = gapExpect(gaps);
const deferred: string[] = [];
const dx = gapExpect(deferred);
const notes: string[] = [];
const note = (s: string) => {
  notes.push(s);
  console.log(`[관찰] ${s}`);
  test.info().annotations.push({ type: '관찰', description: s });
};
// 단계마다 새로 모인 차이 · 미룬 칸을 바로 출력(뒤 단계가 실행 안 돼도 보고에 남게)
let seenGap = 0;
let seenDef = 0;
test.afterEach(() => {
  for (const g of gaps.slice(seenGap)) console.log(`[차이] ${g}`);
  for (const d of deferred.slice(seenDef)) console.log(`[미룸] ${d}`);
  seenGap = gaps.length;
  seenDef = deferred.length;
});
/** tview 단계별 대조 표 — [단계, 확인, 결과] */
const tv: Array<[string, string, string]> = [];
/** tmodin 허용 경로 표 — [단계, 행동, 결과] */
const allow: Array<[string, string, string]> = [];

// ── collab(고정 포트 — s19와 같은 꼴: 웹은 vite 프록시 /collab → COLLAB_PORT) ──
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

async function loginApi(browser: Browser, id: Id): Promise<void> {
  C[id] = await browser.newContext({ baseURL: BASE, viewport: VIEW, acceptDownloads: true });
  contexts.push(C[id]);
  const r = await C[id].request.post('/api/v1/auth/login', { headers: W, data: { id, password: testPassword() } });
  expect(r.status(), `${id} 로그인`).toBe(200);
  P[id] = await C[id].newPage();
}

async function shot(id: Id, name: string): Promise<void> {
  await P[id].screenshot({ path: resolve(SHOT_DIR, `${name}-${id}.png`), fullPage: false }).catch(() => undefined);
}

/** 거부 응답의 ‘상태 code’(표에 남김) */
async function codeOf(r: APIResponse): Promise<string> {
  const b = (await r.json().catch(() => ({}))) as { code?: string };
  return `${r.status()} ${b.code ?? ''}`.trim();
}

interface Ver { ver: number; state: string; rev: number; docId: string | null }
async function versions(id: Id): Promise<Ver[]> {
  return (await json<{ items: Ver[] }>(await api(id).get(`/api/v1/areas/${areaId}/versions`))).items;
}

/** 진행 띠(목업 app.js flowBand — role=group ‘처음 표준화 진행 — 지금 n단계 …’) */
const flowband = (p: Page) => p.locator('.flowband');
/** 띠 단계 상태 넷(done · cur · todo) */
const bandStates = (p: Page) => flowband(p).locator('ol > li').evaluateAll((lis) => lis.map((li) => li.className.trim()));
const bandText = async (p: Page) => ((await flowband(p).textContent().catch(() => '')) ?? '').replace(/\s+/g, ' ').trim();

/** 표준 맞추기 화면 열기 — 목록이 그려질 때까지 */
async function openStd(p: Page, q = ''): Promise<void> {
  await p.goto(`/standardize?area=${areaId}${q}`);
  await expect(p.locator('#chips')).toBeVisible({ timeout: 30_000 });
  await expect(p.locator('#rows')).toBeVisible({ timeout: 30_000 });
  await expect.poll(async () => (await p.locator('#rows tr[data-id]').count()) > 0 || (await p.locator('#sd-empty').isVisible().catch(() => false)), { timeout: 60_000 }).toBe(true);
}
/** 표준 맞추기 목록 — [엔터티.이름, 상태(data-f 첫 낱말)] */
async function stdRows(p: Page): Promise<Array<[string, string]>> {
  return p.locator('#rows tr[data-id]').evaluateAll((trs) =>
    trs.map((tr) => {
      const cb = tr.querySelector('input[type="checkbox"]');
      const label = (cb?.getAttribute('aria-label') ?? tr.textContent ?? '').replace(/ 선택$/, '');
      return [label, (tr.getAttribute('data-f') ?? '').split(' ')[0] ?? ''] as [string, string];
    }),
  );
}

/**
 * 판정 투영은 적용 뒤 따로 다시 만들어진다(‘판정 만드는 중’) — 목록이 기대 상태가 될 때까지 표준 맞추기를 다시 연다(최대 60초).
 * 끝내 안 되면 마지막 목록을 돌려준다(판정은 부른 쪽이 gap으로).
 */
async function stdSettled(p: Page, done: (rows: Array<[string, string]>) => boolean): Promise<Array<[string, string]>> {
  let last: Array<[string, string]> = [];
  const until = Date.now() + 60_000;
  for (;;) {
    await openStd(p);
    last = await stdRows(p);
    if (done(last) || Date.now() > until) return last;
    await p.waitForTimeout(3_000);
  }
}

async function openModel(p: Page, q = ''): Promise<void> {
  await p.goto(`/model?area=${areaId}${q}`);
  await expect(p.locator('#cv')).toBeVisible({ timeout: 30_000 });
  await expect(p.locator('#ver')).toBeVisible({ timeout: 30_000 });
  await p.waitForLoadState('networkidle');
}

test.beforeAll('collab · worker · 시스템 ERP(API) · 계정 컨텍스트', async ({ browser }) => {
  test.setTimeout(300_000);
  mkdirSync(SHOT_DIR, { recursive: true });
  collab = await startFixedCollab();
  worker = await startImportWorker();
  await loginApi(browser, 'tadm');
  const s = await api('tadm').post('/api/v1/systems', { headers: idem(), data: { code: ERP.code, name: ERP.name, dbms: 'Oracle', dbmsVersion: '19c', schema: ERP.code } });
  expect(s.status(), `시스템 ERP — ${await s.text()}`).toBe(201);
  for (const id of ['tda', 'town', 'tview'] as const) await loginApi(browser, id);
  // tmodin: 로그인 화면을 실제로 한 번 거친다
  C.tmodin = await browser.newContext({ baseURL: BASE, viewport: VIEW, acceptDownloads: true });
  contexts.push(C.tmodin);
  P.tmodin = await C.tmodin.newPage();
  expect((await loginWith(P.tmodin, 'tmodin', testPassword())).status(), 'tmodin 로그인').toBe(200);
  await expect(P.tmodin.getByRole('navigation', { name: '주 메뉴' })).toBeVisible();
});

test('[S-18][BH-approvals-162] ① 0단계 사전 준비 — tmodin: 사전 신청(새 단어 ‘멤버십’) · 사전 엑셀 일괄은 P3로 미룸 · tview: 신청 단추 없음 · API 403', async () => {
  const p = P.tmodin;
  // 사전 엑셀 일괄(SC-13) — P3 묶음. 지금은 빈 자리인지만 남긴다(판정 제외)
  await p.goto('/excel-import');
  await dx(p.locator('#content input[type="file"]'), '① 사전 엑셀 일괄(/excel-import) 파일 올리기 — P3 ‘사전 엑셀 일괄’(01-task-list 31 · 182줄)').toHaveCount(1);
  note(`① /excel-import 화면 글 = ${((await p.locator('#content').textContent().catch(() => '')) ?? '').replace(/\s+/g, ' ').trim().slice(0, 120)}`);
  // 대신 사전 바구니로 새 단어 신청(SC-10 — s02와 같은 화면 경로)
  await p.goto('/dictionary');
  await basketWords(p, [NEW_WORD]);
  dictDoc = await submitBasket(p, 'S-18 처음 표준화 — 0단계 사전 준비(새 단어 멤버십)');
  expect(dictDoc, '사전 신청 문서 번호').not.toBe('');
  allow.push(['①', '사전 바구니 신청(POST /approvals)', `201 ${dictDoc}`]);
  // 02-flows 333줄 · BH-approvals-162: 그 밖의 사전 신청(사전 엑셀 일괄이 아님)은 다음 단계 링크를 숨긴다
  await sx(p.getByRole('link', { name: '모델 엑셀 가져오기', exact: true }), '① 바구니 사전 신청 완료 띠에 [모델 엑셀 가져오기] 없음(BH-approvals-162 — 사전 엑셀 일괄만)').toHaveCount(0);
  await shot('tmodin', '01-dict-request');

  // tview(역할 없음): 사전 화면은 열리지만 신청 단추(바구니)가 없다 · API 403
  const v = P.tview;
  await v.goto('/dictionary');
  await expect(v.getByRole('navigation', { name: '주 메뉴' })).toBeVisible();
  await v.waitForLoadState('networkidle');
  const bk = await v.locator('#b-req').count();
  await sx(bk, '① tview 사전 [바구니 · 신청하기](#b-req) DOM 없음(PERMS dict.request = modeler · da)').toBe(0);
  const r = await api('tview').post('/api/v1/approvals', { headers: idem(), data: { kind: 'dict', title: 'S18 tview', why: 'S18 tview', items: [{ op: 'add', kind: 'word', name: '조회만단어', abbr: 'TVW' }] } });
  const code = await codeOf(r);
  tv.push(['①', '사전 신청 단추(#b-req) · POST /approvals', `DOM ${bk}개 · ${code}`]);
  await sx(r.status(), '① tview POST /approvals 403').toBe(403);
  await shot('tview', '01-dictionary');
});

test('[S-18][BH-approvals-101] ② 사전 결재 — tda: 결재함에서 승인 → 완료(사전 반영) · tview: 승인 단추 없음 · API 거부', async () => {
  const p = P.tda;
  await openDoc(p, dictDoc);
  const res = await approveInPanel(p, dictDoc, 'S-18 사전 결재 승인');
  expect(res.status(), `사전 승인 — ${await res.text()}`).toBe(200);
  const step = ((await res.json()) as { step: string }).step;
  note(`② 사전 승인 뒤 단계 = ${step}(기본 정책 — 사전 최종 승인 꺼짐이면 done)`);
  if (step === 'final') {
    // 정책이 사전 최종 승인을 켠 경우 — town이 최종 승인
    await openDoc(P.town, dictDoc);
    const r2 = await approveInPanel(P.town, dictDoc, 'S-18 사전 최종 승인');
    expect(r2.status()).toBe(200);
  }
  await expect.poll(async () => (await getDoc(P.tmodin, dictDoc)).doc?.step, { message: '사전 문서 완료' }).toBe('done');
  allow.push(['②', 'tda 사전 승인(POST /approvals/{id}/approve)', `200 → ${step}`]);
  await shot('tda', '02-dict-approved');
  // 반영 확인은 ③에서 — 가져온 ‘멤버십번호’가 미등록 단어가 아니라 조합 가능으로 판정되면 새 단어가 사전에 들어간 것이다

  // tview: 문서를 열어도 승인 단추 없음 · 승인 API 거부
  const v = P.tview;
  await v.goto(`/approvals?doc=${encodeURIComponent(dictDoc)}`);
  await v.waitForLoadState('networkidle');
  const btn = await v.locator('#btn-apr').count();
  const d = (await getDoc(P.tmodin, dictDoc)).doc!;
  const r = await api('tview').post(`/api/v1/approvals/${dictDoc}/approve`, { headers: { ...W, 'If-Match': String(d.rev) }, data: { why: 'S18 tview' } });
  const code = await codeOf(r);
  tv.push(['②', '결재 문서 [승인](#btn-apr) · POST approve', `DOM ${btn}개 · ${code}`]);
  await sx(btn, '② tview [승인] DOM 없음').toBe(0);
  await sx([403, 404, 409].includes(r.status()), `② tview 승인 API 거부(403 · 404 · 409) — 실제 ${code}`).toBe(true);
  await shot('tview', '02-approvals');
});

test('[S-18][BH-import-excel-040][BH-import-excel-073][BH-model-472][BH-standardize-054] ③ 1단계 모델 등록 — tmodin: 모델 엑셀 가져오기 → 완료 · 진행 띠 ‘✓ 모델 등록’ · tview: 올리기 없음 · API 403', async () => {
  test.setTimeout(180_000);
  const p = P.tmodin;
  await p.goto(`/import-excel?system=${ERP.code}&name=${encodeURIComponent(AREA)}`);
  await p.locator('#xi-file').setInputFiles({ name: FILE, mimeType: XLSX_MIME, buffer: await defXlsx(rows()) });
  await expect(p.locator('#xi-new')).toHaveValue(AREA);
  await p.locator('#xi-next').click();
  await expect(p.locator('#xi-next')).toHaveText('가져오기', { timeout: 60_000 });
  note(`③ 미리보기 문제 탭 = ${((await p.locator('#xi-tabs').textContent().catch(() => '')) ?? '').replace(/\s+/g, ' ')} · 아래 줄 = ${((await p.locator('#xi-foot').textContent().catch(() => '')) ?? '').replace(/\s+/g, ' ').slice(0, 160)}`);
  await expect(p.locator('#xi-next')).toBeEnabled();
  await p.locator('#xi-next').click();
  await expect(p.locator('#xi-done-t')).toHaveText(`가져왔습니다 — ${AREA} v1 작업 중`, { timeout: 30_000 });
  const done = ((await p.locator('#xi-done').textContent()) ?? '').replace(/\s+/g, ' ').trim();
  note(`③ 완료 상자 = ${done.slice(0, 400)}`);
  await sx(done, '③ 완료 — ‘관계 없는 FK 후보 컬럼 1개 — 모델 검증에서 다시 보고 ERD에서 관계를 맺으세요’(BH-import-excel-073)').toContain('관계 없는 FK 후보 컬럼 1개');
  await sx(done, '③ 완료 — 다음 순서 안내(BH-import-excel-073)').toContain('다음 순서: 모델 등록 ✓ → 표준 입히기 → 남은 용어(용어 자동분석) → 검증 · 신청');
  const href = (await p.getByRole('link', { name: '모델 열기', exact: true }).getAttribute('href')) ?? '';
  areaId = new URL(href, BASE).searchParams.get('area') ?? '';
  expect(areaId, '가져온 영역 id').not.toBe('');
  allow.push(['③', '모델 엑셀 가져오기(화면 — model-imports)', `영역 ${AREA} v1 작업 중`]);
  await shot('tmodin', '03-import-done');

  // 모델 화면: 진행 띠(BH-model-472 — 머리 아래 ‘처음 표준화 ✓ 모델 등록 → ② …’)
  // 띠는 그 영역 판정 투영이 지어진 뒤 그려진다(짓는 중이면 숨김 · 화면이 3초 × 10번 다시 읽음 — ModelFlowBand).
  // 가져오기 직후 바로 연 같은 화면에서 띠가 나타나는지 본다 — API로 먼저 기다리면 화면의 재조회를 건너뛴다(G6F4E-04).
  // 화면 재조회(약 30초)가 끝날 때까지 투영이 안 지어지면 띠가 끝내 숨는다 — 그때 투영 머리를 관찰에 남긴다(조정자 판단용)
  await openModel(p);
  const headNow = async () => {
    const r = await api('tmodin').get(`/api/v1/areas/${areaId}/versions/1/std-align?limit=1`);
    if (r.status() !== 200) return `HTTP ${r.status()}`;
    const h = ((await r.json()) as { head: { state: string; stale: boolean } }).head;
    return `${h.state}${h.stale ? ' · stale' : ''}`;
  };
  const bandSeen = await flowband(p).waitFor({ state: 'visible', timeout: 40_000 }).then(() => true, () => false);
  if (!bandSeen) note(`③ 모델 화면 진행 띠 40초 안 안 보임 — 그때 투영 머리 ${await headNow()}`);
  await sx(flowband(p), '③ 모델 화면 진행 띠 보임(BH-model-472 — 02-flows 431줄 ‘모델 · 표준 맞추기 · 용어 자동분석 위에 같은 진행 띠’ · 가져오기 직후 연 같은 화면)').toBeVisible({ timeout: 1_000 });
  // 다음 표준 맞추기 건수 확인은 투영이 fresh인 뒤에
  await expect.poll(headNow, { timeout: 120_000, intervals: [1_000, 2_000, 3_000], message: '③ 가져온 영역 판정 투영 준비' }).toBe('fresh');
  // 물리 기준본(pm) — 편집할 수 있는 사람이 기준 없는 작업 버전을 열면 지금 저장본을 기준으로 삼는다(목업 model.html 2764 · 02-flows §5.6.1).
  // ④ 이후의 논리 편집이 ⑧ ‘물리 반영 대기’로 잡히려면 그 앞에 기준이 있어야 한다(TP6R03-01)
  const basisNow = async () => {
    const r = await api('tmodin').get(`/api/v1/areas/${areaId}/versions/1/phys-basis`);
    if (r.status() !== 200) return `HTTP ${r.status()}`;
    const b = (await r.json()) as { basis: { n: number } | null; model: { entities: unknown[] } | null };
    return b.basis && b.model ? `기준 ${b.basis.n} · 엔터티 ${b.model.entities.length}` : '기준 없음';
  };
  await expect.poll(basisNow, { timeout: 60_000, intervals: [1_000, 2_000, 3_000], message: '③ 가져온 모델의 물리 기준본 준비' }).toMatch(/^기준 \d+ · 엔터티 2$/);
  note(`③ 물리 기준본 = ${await basisNow()}`);
  await shot('tmodin', '03-model');
  // 표준 맞추기 화면 띠: ① 끝(✓) · 엔터티 2 · 속성 7
  await openStd(p);
  const states = await bandStates(p);
  note(`③ 표준 맞추기 띠 = ${await bandText(p)} · 상태 ${states.join(',')}`);
  await sx(states[0], '③ 띠 ① 모델 등록 끝(✓)').toBe('done');
  await sx(flowband(p).locator('ol > li').first(), '③ 띠 ① 건수 ‘엔터티 2 · 속성 7’(02-flows 434줄)').toContainText('엔터티 2 · 속성 7');
  note(`③ 표준 맞추기 목록 = ${(await stdRows(p)).map(([l, s]) => `${l}:${s}`).join(' · ')}`);
  await shot('tmodin', '03-standardize');

  // tview: 가져오기 화면 — 안내 문구 · 올리기 영역 없음 · 업로드 API 403
  const v = P.tview;
  await v.goto(`/import-excel?system=${ERP.code}`);
  await expect(v.locator('#steps')).toBeVisible();
  const drop = await v.locator('#xi-drop').count();
  await sx(drop, '③ tview 올리기 영역(#xi-drop) DOM 없음').toBe(0);
  await sx(v.locator('#xi-norole'), '③ tview 안내(목업 import-excel 412줄)').toHaveText('모델러가 담당 시스템에서만 가져올 수 있습니다');
  const up = await api('tview').post(`/api/v1/systems/${ERP.code}/model-imports`, {
    headers: idem(),
    multipart: { target: 'new_area', areaName: 'S18조회만', file: { name: 'S18조회만.xlsx', mimeType: XLSX_MIME, buffer: await defXlsx(rows().map((r) => ({ ...r, table_name: `${r.table_name}_V` }))) } },
  });
  const code = await codeOf(up);
  tv.push(['③', '가져오기 올리기 영역(#xi-drop) · POST model-imports', `DOM ${drop}개 · ${code}`]);
  await sx(code, '③ tview 업로드 403 FORBIDDEN').toBe('403 FORBIDDEN');
  // tview 모델 화면 — 조회 전용 · 띠는 ‘모델러가 처리할 단계’
  await openModel(v);
  await sx(v.locator('#savest'), '③ tview 모델 머리 ‘조회 전용’').toContainText('조회 전용');
  await sx(flowband(v), `③ tview 모델 화면 띠 ‘${NO_ROLE_STEP}’(BH-model-492)`).toContainText(NO_ROLE_STEP);
  tv.push(['③', '모델 화면 저장 표시 · 띠', `${((await v.locator('#savest').textContent()) ?? '').trim()} · 띠 ${(await flowband(v).count()) ? '있음' : '없음'}`]);
  await shot('tview', '03-model');
});

test('[S-18][BH-standardize-054][BH-standardize-059][BH-model-477] ④ 2단계 표준 입히기 — tmodin: 표준 맞추기 ‘사전에 있음’ 선택 적용 → 모델로 · 띠 ② 끝 · tview: 조회 전용 · 적용 API 403', async () => {
  test.setTimeout(300_000);
  const p = P.tmodin;
  // 준비 — 가져온 뒤 사전에 조합 이름의 용어를 넣는다(사전 신청 → 결재 API). 판정은 지금 사전 기준이라 그 속성이 ‘사전에 있음’이 된다(D-180 §3)
  const attrSt = async () => {
    const r = await api('tmodin').get(`/api/v1/areas/${areaId}/versions/1/std-align?limit=500`);
    if (r.status() !== 200) return `HTTP ${r.status()}`;
    const l = (await r.json()) as { head: { state: string; stale: boolean }; items: Array<{ kind: string; name: string; st: string }> };
    return l.head.state === 'fresh' && !l.head.stale ? (l.items.find((x) => x.kind === 'attr' && x.name === LATE.name)?.st ?? '없음') : `${l.head.state}${l.head.stale ? ' · stale' : ''}`;
  };
  await sx(await attrSt(), `④ 가져온 ${LATE.name} = 조합 가능(용어 넣기 전 — 사전 단어로만)`).toBe('comb');
  await requestDict(BASE, 'S-18 가져온 뒤 용어', [{ key: 't', kind: 'term', op: 'add', name: LATE.name, abbr: LATE.abbr, dom: LATE.dom, parts: [...LATE.parts] }], 'done', 'tmodin');
  await expect.poll(attrSt, { timeout: 120_000, intervals: [1_000, 2_000, 3_000], message: `④ 용어를 넣은 뒤 ${LATE.name} 판정 — 사전에 있음` }).toBe('okapply');
  await openStd(p);
  const before = await stdRows(p);
  const have = before.filter(([, s]) => s === 'okapply');
  note(`④ 적용 전 목록 = ${before.map(([l, s]) => `${l}:${s}`).join(' · ')}`);
  await sx(have.length > 0, `④ ‘사전에 있음’ 행이 있다(주문.${LATE.name} — 물리명 ORDR_DT ↔ 사전 ${LATE.abbr})`).toBe(true);
  const st = await bandStates(p);
  await sx(st[1], '④ 띠 지금 단계 = ② 표준 입히기(02-flows 435줄 — 사전에 있음이 남으면 ②)').toBe('cur');
  await sx(flowband(p).locator('ol > li').nth(1), `④ 띠 ② 건수 ‘사전에 있음 ${have.length}’`).toContainText(`사전에 있음 ${have.length}`);
  // 기본 선택 = 사전에 있는 것만(02-flows 328줄) — 선택이 없으면 그 행들을 고른다
  for (const [label] of have) {
    const cb = p.getByRole('checkbox', { name: `${label} 선택`, exact: true });
    if (!(await cb.isChecked())) await cb.check();
  }
  await p.locator('#sd-apply').click();
  const dlg = p.locator('#mo-apply');
  await expect(dlg).toBeVisible();
  note(`④ 적용 창 = ${((await dlg.textContent()) ?? '').replace(/\s+/g, ' ').slice(0, 300)}`);
  await p.locator('#ap-go').click();
  await expect(p).toHaveURL(/\/model\?/, { timeout: 60_000 });
  const toast = p.locator('#toasts .toast');
  await expect(toast.first()).toBeVisible({ timeout: 30_000 });
  await sx(toast.filter({ hasText: '남은 할 일' }), '④ 반영 뒤 ‘남은 할 일 n건(…) — …’ 토스트 + [용어 자동분석](BH-model-477 · 02-flows 440줄)').toBeVisible();
  note(`④ 적용 뒤 모델 토스트 = ${((await toast.allTextContents()).join(' | ')).replace(/\s+/g, ' ').slice(0, 300)}`);
  allow.push(['④', '표준 맞추기 선택 적용(std-align/apply)', `사전에 있음 ${have.length}건 → 모델`]);
  await shot('tmodin', '04-applied-model');
  const after = await stdSettled(p, (rs) => !rs.some(([, s]) => s === 'okapply'));
  note(`④ 적용 뒤 목록 = ${after.map(([l, s]) => `${l}:${s}`).join(' · ')}`);
  await sx(after.filter(([, s]) => s === 'okapply'), '④ 적용 뒤 ‘사전에 있음’ 0건').toEqual([]);
  const st2 = await bandStates(p);
  await sx(st2.slice(0, 3), '④ 띠 ①② 끝 · ③ 지금').toEqual(['done', 'done', 'cur']);
  await shot('tmodin', '04-standardize');

  // tview: 표준 맞추기 조회 전용(BH-standardize-046) · 일괄 막대 없음 · 띠 ‘모델러가 처리할 단계’ · 적용 API 403
  const v = P.tview;
  await openStd(v);
  await sx(v.locator('#ro-band'), '④ tview 조회 전용 띠(BH-standardize-046)').toContainText('조회 전용 — 표준 맞추기는 모델러 역할만 할 수 있습니다.');
  const bar = await v.locator('#sd-bar').count();
  const cbs = await v.locator('#rows input[type="checkbox"]').count();
  await sx(bar, '④ tview 일괄 처리 줄(#sd-bar) 없음').toBe(0);
  await sx(cbs, '④ tview 행 체크 칸 없음').toBe(0);
  await sx(flowband(v), `④ tview 띠 ‘${NO_ROLE_STEP}’(BH-model-492 · 02-flows 436줄)`).toContainText(NO_ROLE_STEP);
  const ver = (await versions('tview')).find((x) => x.state === 'edit')?.ver ?? 1;
  const r = await api('tview').post(`/api/v1/areas/${areaId}/versions/${ver}/std-align/apply`, { headers: idem(), data: { picks: [] } });
  const code = await codeOf(r);
  tv.push(['④', '표준 맞추기 일괄 줄(#sd-bar) · 체크 칸 · POST std-align/apply', `줄 ${bar} · 체크 ${cbs} · ${code}`]);
  await sx(r.status(), '④ tview std-align/apply 403').toBe(403);
  await shot('tview', '04-standardize');
});

test('[S-18][BH-standardize-060] ⑤ 3단계 남은 용어 신청 — tmodin: 조합 가능 행 ‘용어 신청 묶음’ → 결재 문서 · 용어 자동분석은 P3로 미룸', async () => {
  test.setTimeout(180_000);
  const p = P.tmodin;
  // 용어 자동분석(SC-35)은 P3 — 띠 ③ [용어 자동분석] 목적지가 열리는지만 남긴다(판정 제외)
  await openStd(p);
  const wiz = flowband(p).getByRole('link', { name: '용어 자동분석', exact: true });
  await sx(wiz, '⑤ 띠 ③ 주 버튼 [용어 자동분석](02-flows 435줄)').toBeVisible();
  await p.goto(`/term-wizard?area=${areaId}&from=standardize`);
  await dx(p, '⑤ 용어 자동분석(/term-wizard) — P3 ‘용어 자동분석 · 공통표준 새 판’(01-task-list 36 · 187줄)').not.toHaveURL(/\/error\?code=404/);
  // 대신 표준 맞추기 ‘용어 신청 묶음’(02-flows 330줄 — 1 ~ 2건용 빠른 처리)
  await openStd(p);
  const list = await stdRows(p);
  const comb = list.filter(([, s]) => s === 'comb');
  note(`⑤ 신청 전 목록 = ${list.map(([l, s]) => `${l}:${s}`).join(' · ')}`);
  expect(comb.length, '조합 가능 행(멤버십번호)').toBeGreaterThan(0);
  for (const [label] of comb) {
    const sel = p.getByRole('combobox', { name: `${label} 처리 방법`, exact: true });
    if (await sel.count()) await sel.selectOption('request_term');
    const cb = p.getByRole('checkbox', { name: `${label} 선택`, exact: true });
    if (!(await cb.isChecked())) await cb.check();
  }
  await p.locator('#sd-apply').click();
  const dlg = p.locator('#mo-apply');
  await expect(dlg).toBeVisible();
  if (await p.locator('#ap-why').isVisible().catch(() => false)) await p.locator('#ap-why').fill('S-18 처음 표준화 — 남은 용어 신청');
  note(`⑤ 적용 창 = ${((await dlg.textContent()) ?? '').replace(/\s+/g, ' ').slice(0, 400)}`);
  const created = p.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/approvals' && r.request().method() === 'POST', { timeout: 30_000 });
  await p.locator('#ap-go').click();
  const res = await created.catch(async (e: Error) => {
    const t = ((await p.locator('#toasts .toast').allTextContents().catch(() => [])).join(' | ')).replace(/\s+/g, ' ');
    throw new Error(`용어 신청 요청이 나가지 않음 — 토스트 ‘${t.slice(0, 400)}’ · 창 ‘${((await dlg.textContent().catch(() => '')) ?? '').replace(/\s+/g, ' ').slice(0, 300)}’ · ${e.message.split('\n')[0]}`);
  });
  const body = await res.text();
  // 제품 결함이면 그 자리에서 판정 실패로 모으고(파일 끝 판정이 실패), 흐름 뒤 단계를 보려고 사전 바구니 용어 신청으로 같은 용어를 신청한다
  const okReq = await sx(res.status(), `⑤ 표준 맞추기 ‘용어 신청 묶음’ POST /approvals 201(02-flows 330줄 · BH-standardize-025) — 응답 ${body.slice(0, 300)}`).toBe(201);
  if (okReq) {
    termDoc = (JSON.parse(body) as { id: string }).id;
    allow.push(['⑤', '표준 맞추기 용어 신청 묶음(POST /approvals)', `201 ${termDoc} · 조합 가능 ${comb.length}건`]);
    await expect(p).toHaveURL(/\/model\?/, { timeout: 60_000 });
    const reqd = await stdSettled(p, (rs) => !rs.some(([, s]) => s === 'comb'));
    note(`⑤ 신청 뒤 목록 = ${reqd.map(([l, s]) => `${l}:${s}`).join(' · ')} · 띠 = ${await bandText(p)}`);
    await sx(reqd.filter(([, s]) => s === 'comb'), '⑤ 신청 뒤 조합 가능 0건(신청 중으로)').toEqual([]);
    await sx(flowband(p).locator('ol > li').nth(2), '⑤ 띠 ③ ‘신청 중 n’(02-flows 434줄)').toContainText('신청 중');
  } else {
    allow.push(['⑤', '표준 맞추기 용어 신청 묶음(POST /approvals)', `실패 ${res.status()} — 사전 바구니 용어 신청으로 우회`]);
    await p.keyboard.press('Escape');
    await p.goto('/dictionary');
    const panel = p.getByRole('complementary', { name: '바구니 · 신청하기' });
    if (!(await panel.isVisible())) await p.locator('#b-req').click();
    await panel.locator('[data-rq="term"].chip').click();
    await p.locator('#tm-name').fill(TERM.name);
    await p.locator('#tm-name').press('Tab');
    // 분석 결과가 약어를 채우지 않으면(분석 대기 · 후보 없음) 직접 적는다
    await expect.poll(() => p.locator('#tm-abbr').inputValue(), { timeout: 5_000 }).toBe(TERM.abbr).catch(() => undefined);
    if (!(await p.locator('#tm-abbr').inputValue())) await p.locator('#tm-abbr').fill(TERM.abbr);
    note(`⑤ 우회 바구니 용어 — 분석 ${((await p.locator('#tm-n').textContent().catch(() => '')) ?? '').trim()} · 후보 ${((await p.locator('#tm-cands').textContent().catch(() => '')) ?? '').trim()} · 약어 ${await p.locator('#tm-abbr').inputValue()}`);
    if ((await p.locator('#tm-dom').inputValue()) !== TERM.dom) await p.locator('#tm-dom').selectOption(TERM.dom);
    await p.locator('#add-term').click();
    await expect(p.locator('#q-body tr[data-key]'), '바구니에 용어').toHaveCount(1);
    termDoc = await submitBasket(p, 'S-18 처음 표준화 — 남은 용어 신청(표준 맞추기 신청 실패로 사전 화면에서)');
    termVia = 'basket';
    allow.push(['⑤', '사전 바구니 용어 신청(우회 — POST /approvals)', `201 ${termDoc}`]);
  }
  await shot('tmodin', '05-requested');
  // tview: 이 단계의 바꾸는 단추(처리 방법 · [선택 적용])는 ④와 같은 화면 — 처리 방법 칸 없음
  const v = P.tview;
  await openStd(v);
  const proc = await v.locator('#rows select.sd-proc').count();
  tv.push(['⑤', '처리 방법 칸(select.sd-proc) · [선택 적용](#sd-apply)', `칸 ${proc} · 단추 ${await v.locator('#sd-apply').count()}`]);
  await sx(proc, '⑤ tview 처리 방법 칸 없음').toBe(0);
  await sx(v.locator('#sd-apply'), '⑤ tview [선택 적용] 없음').toHaveCount(0);
});

test('[S-18][BH-standardize-057][BH-approvals-162] ⑥ 용어 승인 → 반영 — tda 승인 · tmodin: 승인 용어 [반영] → 모델 · 띠 ③ 끝 · tview: 승인 · 반영 불가', async () => {
  test.setTimeout(180_000);
  const d = P.tda;
  await openDoc(d, termDoc);
  const res = await approveInPanel(d, termDoc, 'S-18 용어 승인');
  expect(res.status(), `용어 승인 — ${await res.text()}`).toBe(200);
  const step = ((await res.json()) as { step: string }).step;
  if (step === 'final') {
    await openDoc(P.town, termDoc);
    expect((await approveInPanel(P.town, termDoc, 'S-18 용어 최종 승인')).status(), '용어 최종 승인(town)').toBe(200);
  }
  await expect.poll(async () => (await getDoc(P.tmodin, termDoc)).doc?.step, { message: '용어 문서 완료' }).toBe('done');
  allow.push(['⑥', 'tda 용어 승인', `200 → ${step}`]);
  await shot('tda', '06-term-approved');
  const p = P.tmodin;
  const v = P.tview;
  if (termVia === 'std') {
    // 완료 상세의 다음 단계(02-flows 333줄 · BH-approvals-162): 모델에서 온 용어 신청 → [표준 맞추기에서 반영]
    const pn = await openDoc(p, termDoc);
    await sx(pn.getByRole('link', { name: '표준 맞추기에서 반영', exact: true }), '⑥ 완료 상세 [표준 맞추기에서 반영](02-flows 333줄 · BH-approvals-162)').toBeVisible();
    await shot('tmodin', '06-term-doc');
    // 표준 맞추기 — 승인 용어 띠 [반영](BH-standardize-057)
    const doneBand = p.locator('#done-band');
    await expect.poll(async () => {
      await openStd(p);
      return doneBand.isVisible();
    }, { message: '승인 용어 띠(#done-band)', timeout: 60_000, intervals: [3_000] }).toBe(true);
    note(`⑥ 승인 띠 = ${((await doneBand.textContent()) ?? '').replace(/\s+/g, ' ')} · 진행 띠 = ${await bandText(p)}`);
    await sx(doneBand, '⑥ 승인 띠 문구(BH-standardize-057)').toContainText('신청한 용어가 결재를 마쳤습니다. 모델에 반영하면 표준이 됩니다.');
    // 반영 전 tview: 승인 띠 [반영] 없음
    await openStd(v);
    const vApply = await v.locator('#done-apply').count();
    tv.push(['⑥', '승인 용어 띠 [반영](#done-apply)', `DOM ${vApply}개`]);
    await sx(vApply, '⑥ tview [반영] 없음').toBe(0);
    await p.locator('#done-apply').click();
    // 목업 standardize.html 471 ~ 490: 바뀐 대상이 없으면 창 없이 바로 모델로(go(backUrl)). 앱은 적용 창(#mo-apply)을 먼저 띄운다(F-834 보고 — 목업과 다름).
    // 창이 뜨는지는 클릭 직후 한 번만 보면 놓친다(G6 2회차) — 모델 이동 또는 창 중 먼저 오는 쪽을 기다린다
    // TP3025-01: 둘 다 제한 시간 안에 오지 않으면 실패. 창이 뜨면 목업과 다른 것이므로 gaps 에 실패로 남기고(F-860) 뒤 검증을 위해 창으로 진행한다
    const via = await Promise.any([
      p.waitForURL(/\/model\?/, { timeout: 30_000 }).then(() => 'model' as const),
      p.locator('#mo-apply').waitFor({ state: 'visible', timeout: 30_000 }).then(() => 'dialog' as const),
    ]).catch(() => 'none' as const);
    expect(via, '⑥ 승인 용어 [반영] 뒤 30초 안에 모델 이동도 적용 창도 열리지 않음(standardize.html 471 ~ 490)').not.toBe('none');
    if (via === 'dialog') {
      gaps.push('⑥ 승인 용어 [반영] — 앱이 적용 창(#mo-apply)을 띄움. 목업 standardize.html 471 ~ 490은 바뀐 대상이 없으면 창 없이 바로 모델로 반영(F-860)');
      await p.locator('#ap-go').click();
    }
    allow.push(['⑥', '승인 용어 [반영](std-align/apply)', '모델로 이동']);
  } else {
    // 우회 경로: 사전 바구니 용어가 사전에 들어가 ‘사전에 있음’이 된다 → 선택 적용. 승인 용어 띠 [반영](BH-057) · 완료 상세 링크(BH-162)는 표준 맞추기 신청이 막혀 확인할 수 없다
    note('⑥ 실행 안 함 — BH-standardize-057 승인 용어 띠 [반영] · BH-approvals-162 [표준 맞추기에서 반영]: ⑤ 표준 맞추기 용어 신청 결함으로 확인하지 못함');
    const rs = await stdSettled(p, (x) => x.some(([l, s]) => l.endsWith(`.${TERM.name}`) && s === 'okapply'));
    note(`⑥ 우회 승인 뒤 목록 = ${rs.map(([l, s]) => `${l}:${s}`).join(' · ')}`);
    const have = rs.filter(([, s]) => s === 'okapply');
    expect(have.length, `승인된 ‘${TERM.name}’이 사전에 있음으로`).toBeGreaterThan(0);
    await openStd(v);
    const vCb = await v.locator('#rows input[type="checkbox"]').count();
    tv.push(['⑥', '사전에 있음 행 체크 칸 · [선택 적용]', `체크 ${vCb} · 단추 ${await v.locator('#sd-apply').count()}`]);
    await sx(vCb, '⑥ tview 체크 칸 없음').toBe(0);
    for (const [label] of have) {
      const cb = p.getByRole('checkbox', { name: `${label} 선택`, exact: true });
      if (!(await cb.isChecked())) await cb.check();
    }
    await p.locator('#sd-apply').click();
    await expect(p.locator('#mo-apply')).toBeVisible();
    await p.locator('#ap-go').click();
    allow.push(['⑥', '승인 용어 선택 적용(std-align/apply — 우회)', `${have.length}건 → 모델`]);
  }
  await expect(p).toHaveURL(/\/model\?/, { timeout: 60_000 });
  note(`⑥ 반영 뒤 토스트 = ${((await p.locator('#toasts .toast').allTextContents()).join(' | ')).replace(/\s+/g, ' ').slice(0, 300)}`);
  const list = await stdSettled(p, (rs) => !rs.some(([, s]) => ['okapply', 'comb', 'unreg', 'rule', 'req'].includes(s)));
  note(`⑥ 반영 뒤 목록 = ${list.map(([l, s]) => `${l}:${s}`).join(' · ')} · 띠 = ${await bandText(p)}`);
  await sx(list.filter(([, s]) => ['okapply', 'comb', 'unreg', 'rule', 'req'].includes(s)), '⑥ 반영 뒤 할 일 · 신청 중 0건').toEqual([]);
  await sx(await bandStates(p), '⑥ 띠 ①②③ 끝 · ④ 지금').toEqual(['done', 'done', 'done', 'cur']);
  await sx(flowband(p).getByRole('link', { name: '모델 검증 · 확정 신청', exact: true }), '⑥ 띠 ④ 주 버튼 [모델 검증 · 확정 신청](02-flows 435줄)').toBeVisible();
  await shot('tmodin', '06-standardize');
});

test('[S-18][BH-model-474][BH-model-481][BH-model-482][BH-model-485] ⑦ 4단계 모델 검증 — tmodin: check=1로 패널 · 일괄 처리(FK 후보 · 정의) · 막음 0건 · tview: 처리 도구 · 확정 신청 없음', async () => {
  test.setTimeout(300_000);
  const p = P.tmodin;
  await openModel(p, '&check=1');
  const panel = p.locator('#pn-check');
  // BH-model-474: 다른 화면에서 model.html?area&check=1로 오면 모델 검증 패널이 열린다
  await sx(panel, '⑦ check=1로 열면 모델 검증 패널(BH-model-474)').toBeVisible();
  if (!(await panel.isVisible().catch(() => false))) {
    await p.locator('#confirm-btn').click();
    await expect(panel, '[확정 신청] → 모델 검증 패널').toBeVisible({ timeout: 30_000 });
  }
  await expect(p.locator('#ck-n')).not.toHaveText('막음 —', { timeout: 30_000 });
  note(`⑦ 모델 검증 = ${((await panel.textContent()) ?? '').replace(/\s+/g, ' ').slice(0, 600)}`);
  // 일괄 처리(02-flows 444 ~ 451줄 · BH-model-481): 구조 ‘FK 후보 n건 [관계 한 번에 만들기]’ · 이름 · 설명 ‘정의 · 설명 n건 [표로 한 번에 입력]’
  const fk = panel.getByRole('button', { name: '관계 한 번에 만들기', exact: true });
  const def = panel.getByRole('button', { name: '표로 한 번에 입력', exact: true });
  const hasFk = await sx(fk, '⑦ 구조 묶음 [관계 한 번에 만들기](BH-model-481 · 02-flows 448줄)').toBeVisible();
  const hasDef = await sx(def, '⑦ 이름 · 설명 묶음 [표로 한 번에 입력](BH-model-481 · 02-flows 450줄)').toBeVisible();
  if (hasFk) {
    await fk.click();
    await sx(p.locator('#toasts .toast').last(), '⑦ 관계 한 번에 만들기 토스트(BH-model-482)').toBeVisible();
    note(`⑦ 관계 한 번에 만들기 뒤 토스트 = ${((await p.locator('#toasts .toast').last().textContent().catch(() => '')) ?? '').replace(/\s+/g, ' ')}`);
  }
  if (hasDef) {
    await def.click();
    const dlg = p.getByRole('dialog');
    await expect(dlg).toBeVisible();
    const inputs = dlg.locator('input[type="text"], textarea');
    const n = await inputs.count();
    for (let i = 0; i < n; i++) if (!(await inputs.nth(i).inputValue())) await inputs.nth(i).fill(`S18 정의 ${i + 1}`);
    await dlg.getByRole('button', { name: '저장', exact: true }).click();
    await sx(p.locator('#toasts .toast').last(), '⑦ 정의 저장 토스트(BH-model-485)').toContainText('정의 · 설명');
  }
  // 일괄 처리 도구가 있으면 처리 뒤 차단 0을 판정한다. 없으면(위 차이) 남은 차단은 그 결과라 따로 세지 않고 우회한다
  const okBlock = hasDef ? await sx(p.locator('#ck-n'), '⑦ 일괄 처리 뒤 막음 0(02-flows 408줄 — 모델 검증 막음 0건 · 머리 배지 목업 1291 편집 중 ‘신청 전 풀 것 n’ · 제품 ‘막음 n’ = F-1164)').toHaveText(/^(막음|신청 전 풀 것) 0$/) : /^(막음|신청 전 풀 것) 0$/.test((await p.locator('#ck-n').textContent())?.trim() ?? '');
  if (!okBlock && !hasDef) {
    // 일괄 처리 도구가 없어(결함 — 위 차이) 흐름 뒤 단계를 보려고 속성 패널 정의 칸(PN-31 — 한 칸씩)으로 빈 정의를 채운다
    const empty = await panel.locator('tr', { hasText: '설명이 비어 있음' }).evaluateAll((trs) => trs.map((t) => (t.textContent ?? '').replace(/설명이 비어 있음.*$/, '').trim()));
    note(`⑦ 우회 — 속성 패널로 정의 채움: ${empty.join(', ')}`);
    for (const ref of empty) {
      const [ent, attr] = ref.split('.');
      if (!ent || !attr) continue;
      await openModel(p);
      // 엔터티를 고르면 우측 패널 속성 탭(AttrTab) — 그 행을 고르면 정의 칸(#ag-desc)
      await p.locator(`#cv [id^="n-"][role="group"][aria-label^="${ent},"]`).first().dispatchEvent('click');
      await p.locator(`tr[data-a][aria-label^="${attr}"]`).first().click({ timeout: 10_000 });
      const desc = p.locator('#ag-desc');
      await expect(desc, `${ref} 정의 칸`).toBeVisible({ timeout: 15_000 });
      await desc.fill(`S18 ${attr} 정의`);
      await desc.press('Tab');
      await expect(p.locator('#savest')).toContainText('저장됨(서버)', { timeout: 30_000 });
    }
    allow.push(['⑦', '속성 패널 정의 입력(우회 — 일괄 처리 없음)', empty.join(', ')]);
    await openModel(p);
    // 차단이 남으면 [확정 신청]이 모델 검증을, 없으면 PN-38을 연다(confirmRules buttonView)
    await p.locator('#confirm-btn').click();
    const cf = p.locator('#pn-confirm');
    await expect(panel.or(cf).first()).toBeVisible({ timeout: 30_000 });
    if (await panel.isVisible()) {
      await expect(p.locator('#ck-n')).not.toHaveText('막음 —', { timeout: 30_000 });
      note(`⑦ 우회 뒤 모델 검증 = ${((await panel.textContent()) ?? '').replace(/\s+/g, ' ').slice(0, 300)}`);
      await sx(p.locator('#ck-n'), '⑦ 우회(정의 입력) 뒤 막음 0').toHaveText(/^(막음|신청 전 풀 것) 0$/);
    } else note('⑦ 우회 뒤 [확정 신청] → PN-38이 바로 열림(차단 0)');
  }
  const ckn = (await p.locator('#ck-n').isVisible()) ? ((await p.locator('#ck-n').textContent()) ?? '').trim() : '막음 0(PN-38 바로 열림)';
  allow.push(['⑦', '모델 검증 패널 · 일괄 처리', `${ckn} · 관계 한 번에 ${hasFk ? '있음' : '없음'} · 표로 한 번에 ${hasDef ? '있음' : '없음'}`]);
  await shot('tmodin', '07-check');
  // 띠 ④ 지금 · 막음 0
  await openStd(p);
  note(`⑦ 표준 맞추기 띠 = ${await bandText(p)}`);
  await sx(await bandStates(p), '⑦ 띠 ④ 지금').toEqual(['done', 'done', 'done', 'cur']);

  // tview: 모델 검증 보기(열람) — 처리 도구 없음 · [확정 신청] DOM 없음
  const v = P.tview;
  await openModel(v, '&check=1');
  const vPanel = v.locator('#pn-check');
  const vTools = (await vPanel.getByRole('button', { name: /관계 한 번에 만들기|표로 한 번에 입력|부모 키 타입으로 맞추기|값 고르기/ }).count());
  const vConf = await v.locator('#confirm-btn').count();
  tv.push(['⑦', '모델 검증 일괄 처리 단추 · [확정 신청](#confirm-btn)', `패널 ${(await vPanel.count()) ? '열림' : '안 열림'} · 처리 단추 ${vTools} · 확정 신청 ${vConf}`]);
  await sx(vTools, '⑦ tview 일괄 처리 단추 없음(02-flows 455줄)').toBe(0);
  await sx(vConf, '⑦ tview [확정 신청] DOM 없음(PERMS model.submit = modeler)').toBe(0);
  await shot('tview', '07-check');
});

test('[S-18][BH-approvals-101] ⑧ 확정 신청 → DA 승인 → 최종 승인 — tmodin 신청 · tda · town 승인 → v1 확정 · tview: 신청 · 승인 API 거부', async () => {
  test.setTimeout(240_000);
  const p = P.tmodin;
  await openModel(p);
  await p.locator('#confirm-btn').click();
  const ck = p.locator('#pn-check');
  // ①~⑦에서 고친 논리 변경이 아직 물리에 반영되지 않아 [확정 신청]은 모델 검증을 열고 [확정 신청 계속]은 보류된다(BH-model-501 · 502 · 525) → 화면의 [물리에 반영]을 누른다
  await expect(ck, '물리 반영 대기 — 모델 검증이 열림').toBeVisible({ timeout: 30_000 });
  await expect(p.locator('#ck-go-why'), '보류 이유').toContainText('물리에 반영하지 않은 논리 변경', { timeout: 30_000 });
  note(`⑧ 확정 신청 보류 이유 = ${((await p.locator('#ck-go-why').textContent()) ?? '').trim()}`);
  await ck.locator('details[data-g="sync"]').getByRole('button', { name: '물리에 반영', exact: true }).click();
  await expect(p.locator('#toasts .toast').filter({ hasText: '물리에 반영했습니다' }).last()).toBeVisible({ timeout: 30_000 });
  allow.push(['⑧', '물리에 반영(모델 검증 · 동기화 묶음)', '반영 토스트']);
  if (await ck.isVisible().catch(() => false)) {
    await expect(p.locator('#ck-go')).not.toHaveAttribute('aria-disabled', 'true', { timeout: 30_000 });
    await p.locator('#ck-go').click();
  }
  const cf = p.locator('#pn-confirm');
  await expect(cf, 'PN-38 확정 신청').toBeVisible({ timeout: 30_000 });
  await p.locator('#cf-why').fill('S-18 처음 표준화 — 고객주문 v1 확정 신청');
  note(`⑧ PN-38 = ${((await cf.textContent()) ?? '').replace(/\s+/g, ' ').slice(0, 300)}`);
  const sub = p.waitForResponse((r) => /\/api\/v1\/areas\/[^/]+\/versions\/\d+\/submit$/.test(new URL(r.url()).pathname) && r.request().method() === 'POST', { timeout: 60_000 });
  await p.locator('#cf-go').click();
  const sres = await sub;
  expect(sres.status(), `확정 신청 — ${await sres.text()}`).toBe(201);
  confDoc = ((await sres.json()) as { docId: string }).docId;
  expect((await versions('tmodin')).find((x) => x.ver === 1)?.state, 'v1 검토 중').toBe('review');
  allow.push(['⑧', '확정 신청(POST versions/1/submit)', `201 ${confDoc}`]);
  await shot('tmodin', '08-submitted');
  // 결재 중 띠: ④ ‘확정 결재 중’ · 단추 흐리게 + 이유(BH-model-492)
  await openStd(p);
  note(`⑧ 결재 중 표준 맞추기 띠 = ${await bandText(p)}`);
  await sx(flowband(p).locator('ol > li').nth(3), '⑧ 결재 중 띠 ④ ‘확정 결재 중’').toContainText('확정 결재 중');
  await sx(p.locator('#fb-why'), '⑧ 결재 중 띠 이유(BH-model-492)').toHaveText('확정 결재 중이라 지금은 바꿀 수 없습니다');

  // tview: 결재 중 — 신청 API · 승인 API 거부
  const vSub = await api('tview').post(`/api/v1/areas/${areaId}/versions/1/submit`, { headers: idem(), data: { expectedRev: 0, expectedSeq: 0, title: 'S18 tview', why: 'S18 tview' } });
  const subCode = await codeOf(vSub);
  await sx(vSub.status(), '⑧ tview 확정 신청 API 403').toBe(403);
  // DA 승인(tda — 화면)
  const d = P.tda;
  await openDoc(d, confDoc);
  const r1 = await approveInPanel(d, confDoc, 'S-18 DA 승인');
  expect(r1.status(), `DA 승인 — ${await r1.text()}`).toBe(200);
  expect(((await r1.json()) as { step: string }).step, 'DA 승인 뒤 최종 승인 단계').toBe('final');
  allow.push(['⑧', 'tda DA 승인', '200 → final']);
  // tview: 최종 승인 차례에 승인 시도
  const doc = (await getDoc(P.tmodin, confDoc)).doc!;
  const vApr = await api('tview').post(`/api/v1/approvals/${confDoc}/approve`, { headers: { ...W, 'If-Match': String(doc.rev) }, data: { why: 'S18 tview' } });
  const aprCode = await codeOf(vApr);
  await sx([403, 404].includes(vApr.status()), `⑧ tview 최종 승인 API 403 · 404 — 실제 ${aprCode}`).toBe(true);
  tv.push(['⑧', 'POST versions/1/submit · POST approvals/{확정 문서}/approve', `${subCode} · ${aprCode}`]);
  // 최종 승인(town — 화면)
  const o = P.town;
  await openDoc(o, confDoc);
  const r2 = await approveInPanel(o, confDoc, 'S-18 최종 승인');
  expect(r2.status(), `최종 승인 — ${await r2.text()}`).toBe(200);
  expect(((await r2.json()) as { step: string }).step).toBe('done');
  allow.push(['⑧', 'town 최종 승인', '200 → done']);
  await expect.poll(async () => (await versions('tmodin')).find((x) => x.ver === 1)?.state, { message: 'v1 확정' }).toBe('confirmed');
  note(`⑧ 최종 승인 직후 버전 목록 = ${(await versions('tmodin')).map((x) => `v${x.ver}:${x.state}`).join(' · ')}`);
  await shot('town', '08-final');
});

test('[S-18][BH-ddl-032][BH-model-473] ⑨ 승인본 DDL — tmodin: 기본 기준 = 최신 확정본 v1 · 내려받기 · 띠 사라짐 · tview: 내려받기 흐리게 · API 403', async () => {
  test.setTimeout(120_000);
  const p = P.tmodin;
  await p.goto(`/ddl?area=${areaId}`);
  await expect(p.locator('#sql')).toBeVisible({ timeout: 30_000 });
  // ⑥ 엔터티 용어 반영 뒤 테이블명 = 엔터티 용어 물리명(목업 model.html apply_term phys = 용어 약어 · BH-standardize-057 · 069) — 가져온 S18_*_M이 아니다
  await expect(p.locator('#sql')).toContainText('CREATE TABLE ERP.CUST (', { timeout: 30_000 });
  const basis = await p.locator('#basis').evaluate((s) => {
    const el = s as HTMLSelectElement;
    return el.options[el.selectedIndex]?.text ?? el.value;
  }).catch(() => '');
  note(`⑨ DDL 기준 = ${basis} · 배지 = ${((await p.locator('#vbadge').textContent().catch(() => '')) ?? '').trim()} · 띠 = ${((await p.locator('#src-banner').textContent().catch(() => '')) ?? '').replace(/\s+/g, ' ').slice(0, 200)}`);
  await sx(basis, '⑨ 기본 기준 = 최신 확정본 v1(BH-ddl-032)').toContain('v1');
  await sx(basis, '⑨ 기본 기준 = 확정본').toContain('확정');
  note(`⑨ 검사 B 띠 = ${((await p.locator('#gb-text').textContent().catch(() => '')) ?? '').trim()} · 본문 = ${((await p.locator('#gb-body').textContent().catch(() => '')) ?? '').replace(/\s+/g, ' ').trim().slice(0, 400)}`);
  await expect(p.locator('#dl')).not.toHaveAttribute('aria-disabled', 'true', { timeout: 30_000 });
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 60_000 }), p.locator('#dl').click()]);
  const path = resolve(SHOT_DIR, dl.suggestedFilename() || 's18.sql');
  await dl.saveAs(path);
  const sql = readFileSync(path, 'utf8');
  note(`⑨ 내려받은 파일 = ${dl.suggestedFilename()} · ${sql.length}자 · 머리 = ${sql.split(/\r?\n/).slice(0, 4).join(' / ').slice(0, 300)}`);
  expect(sql, '승인본 DDL에 두 테이블(엔터티 용어 물리명)').toContain('CREATE TABLE ERP.CUST (');
  expect(sql).toContain('CREATE TABLE ERP.ORDR (');
  await sx(sql, '⑨ 승인본 DDL 머리에 결재 문서 번호').toContain(confDoc);
  allow.push(['⑨', 'DDL 내려받기(확정본 v1)', `${dl.suggestedFilename()} · ${sql.length}자`]);
  await shot('tmodin', '09-ddl');
  const vs = (when: string) => versions('tmodin').then((xs) => note(`⑨ 버전 목록(${when}) = ${xs.map((x) => `v${x.ver}:${x.state}`).join(' · ')}`));
  await vs('DDL 뒤');
  // 띠 끝 상태: 첫 확정 뒤 띠가 사라진다(02-flows 438줄 · BH-model-473)
  await openStd(p);
  await sx(flowband(p), '⑨ 첫 확정 뒤 표준 맞추기 띠 없음(BH-model-473 · 02-flows 438줄)').toHaveCount(0);
  await vs('표준 맞추기 연 뒤');
  await openModel(p);
  await sx(flowband(p), '⑨ 첫 확정 뒤 모델 화면 띠 없음(BH-model-473)').toHaveCount(0);
  // 다음 작업 버전을 서버가 만들었는지에 따라 배지가 ‘v1 확정본’ 또는 ‘v2 작업 중’ — 기준 문서가 정하지 않아 관찰만(버전 목록과 함께 보고)
  note(`⑨ 모델 배지 = ${((await p.locator('#ver').textContent()) ?? '').trim()}`);
  await vs('모델 연 뒤');
  await shot('tmodin', '09-model');

  // tview: DDL 화면 열람 · 내려받기 흐리게 · API 403 FORBIDDEN(out.export)
  const v = P.tview;
  await v.goto(`/ddl?area=${areaId}`);
  await expect(v.locator('#sql')).toContainText('CREATE TABLE ERP.CUST (', { timeout: 30_000 });
  await sx(v.locator('#dl'), '⑨ tview [내려받기] 흐리게').toHaveAttribute('aria-disabled', 'true');
  note(`⑨ tview [내려받기] 툴팁 = ${(await v.locator('#dl').getAttribute('title').catch(() => '')) ?? ''}`);
  const ver = (await versions('tview')).find((x) => x.ver === 1);
  const r = await api('tview').post(`/api/v1/areas/${areaId}/ddl/download`, { headers: W, data: { basis: 'confirmed', ver: 1, preset: 'create', scope: 'area', expectedHash: '' } });
  const code = await codeOf(r);
  tv.push(['⑨', 'DDL [내려받기](#dl) · POST ddl/download', `흐리게 ${(await v.locator('#dl').getAttribute('aria-disabled')) ?? '아님'} · ${code} · 버전 ${ver?.state ?? ''}`]);
  await sx(code, '⑨ tview DDL 내려받기 403 FORBIDDEN(out.export)').toBe('403 FORBIDDEN');
  await shot('tview', '09-ddl');
});

test('[S-18] 판정 — 목업 · 동작 목록 · 권한표와 다른 점이 없어야 한다(미룬 칸은 판정 제외 · 결과는 보고)', async () => {
  console.log(`[tmodin 허용 경로]\n${allow.map((r) => r.join(' | ')).join('\n')}`);
  console.log(`[tview 단계별 대조]\n${tv.map((r) => r.join(' | ')).join('\n')}`);
  for (const n of notes) console.log(`[관찰] ${n}`);
  expect(gaps, gaps.join('\n')).toEqual([]);
});

