// S-15 엑셀 정의서 가져오기 → 업무 영역 · 모델 초안(v1 작업본) 저장, 담당 밖 영역 · 조회만은 불가(T-P2-304, 역할 시나리오 QA)
// 기대 근거(구현에서 베끼지 않음):
// - 목업 docs/ux/mockups/import-excel.html: canImport = can('model.edit', 담당 시스템)(127줄) · 단계 show(405 ~ 408줄) · 아래 줄 이유(412줄 —
//   ‘모델러가 담당 시스템에서만 가져올 수 있습니다’) · 완료 done(649 ~ 662줄). system.html [+ 업무 영역] 창(51 ~ 52줄) · [엑셀로 만들기] → ?name=(136줄).
// - docs/impl/trace/behaviors/import-excel.json BH-001 · 003 · 014 · 020 · 049 · 060 · 068 · 073 · 074 · 079 · 096.
// - 권한표 packages/rules PERMS: model.edit = modeler · biz(담당 시스템) · area.create = modeler · da · admin(담당 시스템) · model.view = '*'
//   (내부 = 기관 전체, 외주 · 감리 = 담당 시스템만). 15-rbac 25 · 81줄: 역할이 없으면 숨김, 모델러가 지금만 못 하면 흐리게 + 이유.
// - 계약 packages/api-client/contract/fragments/model-imports.openapi.json(x-perm model.edit) · catalog · model-versions. T-P2-302 지시서 통합 ④(범위 밖 = FORBIDDEN_SCOPE).
// - 계정 packages/domain test-accounts: tmod(modeler · 외주 · ERP) · tview(역할 없음 · 내부) · tmodin(modeler · 내부 · ERP — 흐리게 + 이유 대조) · tadm(준비 · 감사).
// 준비: 시드에는 시스템 · 업무 영역이 없다 — 파일 시작에 tadm이 API로 ERP(통합ERP) · SCM(공급망 — 아무 시험 모델러의 담당도 아님) · SCM 영역 하나를 만든다(DB 직접 삽입 없음).
//   엑셀 파일은 실행 중에 만든다(model-def-data — 접두어 S15 · S15W). 읽기 작업 worker는 이 파일이 띄우고 끝에 끈다(import-worker).
// 배정 단계로 미룬 칸(시험을 만들지 않음): 기존 영역 ‘추가만’ 반영(서버 409 CONFLICT_STATE — T-P2-403b · D-038), [표준 맞추기] 뒤 표준 맞추기 · 검증(T-P2-504 · 505 / S-16),
//   [모델 열기] 캔버스에 가져온 테이블 표시(T-P2-406 계열), 가져온 v1의 확정 신청(T-P2-603 계열).
// 이미 넘긴 것(확인하지 않음): F-436 · F-443 · F-444 · F-445 · F-448 · [표준 맞추기] 버튼 연결(504 — 여기서는 주소 모양만).
// 판정 방식: 뒤 단계가 앞 단계 결과를 쓰므로 차례로(serial) 돈다. 흐름에 꼭 필요한 값(영역 id · 묶음 id)은 그 자리에서 단언하고,
//   목업 · 권한표 · 계약과 다른 점은 noteGap으로 모아 파일 끝 시험이 한꺼번에 판정한다(뒤 단계가 가려지지 않게 — s13 방식).
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import type { ChildProcess } from 'node:child_process';
import { expect, test, type APIRequestContext, type APIResponse, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { XLSX_MIME, defXlsx, okRows } from '../fixtures/model-def-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { auditRows, loginWith, noteGap, testPassword } from './support';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test.describe.configure({ mode: 'serial' });

resetScenarioBeforeAll();

const ROOT = resolve(__dirname, '../..');
const ENV = parseEnv(readFileSync(resolve(ROOT, '.env'), 'utf8'));
const BASE = `http://localhost:${process.env.WEB_PORT || ENV.WEB_PORT || 5173}`;
/** 목업 기준 스크린샷(e2e/baseline/mockups)과 같은 크기 */
const VIEW = { width: 1920, height: 1080 };
const SHOT_DIR = resolve(ROOT, 'test-results/s304');

const ERP = { code: 'ERP', name: '통합ERP' };
const SCM = { code: 'SCM', name: '공급망' };
const AREA = 'S15인사';
const FILE = 'S15인사_양식.xlsx';
const WAIT_AREA = 'S15대기';
/** 목업 412줄 · BH-060 */
const NO_IMPORT = '모델러가 담당 시스템에서만 가져올 수 있습니다';
/** 목업 405줄 STEPS */
const STEP_NAMES = ['파일', '가져올 위치', '검사 · 미리보기', '완료'];

type Id = 'tmod' | 'tview' | 'tmodin' | 'tadm';
const acct = (id: Id) => {
  const a = TEST_ACCOUNTS.find((x) => x.id === id);
  if (!a) throw new Error(`시험 계정 없음: ${id}`);
  return a;
};

const gaps: string[] = [];
const gap = (label: string, check: () => Promise<unknown>) => noteGap(gaps, label, check);
/** 기준이 없어 단언하지 않고 보고에 남기는 관찰값 */
const notes: string[] = [];
const note = (s: string) => {
  notes.push(s);
  test.info().annotations.push({ type: '관찰', description: s });
};

const P = {} as Record<Id, Page>;
const contexts: BrowserContext[] = [];
let worker: ChildProcess | null = null;
let scmAreaId = '';
/** 단계 4 결과 */
let areaId = '';
let impId = '';
/** 단계 8 대기 묶음 */
let waitId = '';

const api = (id: Id): APIRequestContext => P[id].context().request;
const W = { origin: BASE };
let keyN = 0;
const idem = () => ({ ...W, 'idempotency-key': `s15-${Date.now()}-${keyN++}` });
const json = async <T>(r: APIResponse, status = 200): Promise<T> => {
  expect(r.status(), `${r.url()} — ${await r.text()}`).toBe(status);
  return (await r.json()) as T;
};
/** 오류 응답 상태 · code(support expectApiError와 같은 판정 — 실패를 모으려고 본문까지 메시지에 넣는다) */
const apiErr = async (r: APIResponse, status: number, code: string) => {
  const body = await r.text();
  expect({ status: r.status(), code: (JSON.parse(body || '{}') as { code?: string }).code }, `${new URL(r.url()).pathname} — ${body.slice(0, 200)}`).toEqual({ status, code });
};

async function shot(id: Id, step: string): Promise<void> {
  await P[id].screenshot({ path: resolve(SHOT_DIR, `${step}-${id}.png`), fullPage: false }).catch(() => undefined);
}

interface Area { id: string; name: string; description: string; version: { ver: number; state: string } }
interface Batch { id: string; status: string; rev: number; areaId: string | null; fileName: string }
interface Hist { id: string; fileName: string; by: string; byName: string; status: string }
const areasOf = async (id: Id, sys: string) => (await json<{ items: Area[] }>(await api(id).get(`/api/v1/systems/${sys}/areas`))).items;
const batchOf = async (id: Id, b: string) => (await json<{ batch: Batch }>(await api(id).get(`/api/v1/model-imports/${b}`))).batch;

/** 엑셀 업로드(API) — multipart file · target · areaName */
const upload = async (id: Id, sys: string, name: string, areaName: string, prefix: string) =>
  api(id).post(`/api/v1/systems/${sys}/model-imports`, {
    headers: idem(),
    multipart: { target: 'new_area', areaName, file: { name, mimeType: XLSX_MIME, buffer: await defXlsx(okRows(prefix)) } },
  });

/** 시나리오에서 로그인 화면을 실제로 거치는 것은 tmod 한 번 — 나머지는 컨텍스트의 요청 문맥으로 로그인(쿠키를 브라우저와 함께 쓴다) */
async function openApi(browser: Browser, id: Id): Promise<void> {
  const ctx = await browser.newContext({ baseURL: BASE, viewport: VIEW });
  contexts.push(ctx);
  const r = await ctx.request.post('/api/v1/auth/login', { headers: W, data: { id, password: testPassword() } });
  expect(r.status(), `${id} 로그인`).toBe(200);
  P[id] = await ctx.newPage();
}

const step = (p: Page) => p.locator('#steps [aria-current="step"]');

test.beforeAll('worker · 시스템 ERP · SCM · 담당 밖 영역(API) · 역할별 컨텍스트', async ({ browser }) => {
  test.setTimeout(240_000);
  mkdirSync(SHOT_DIR, { recursive: true });
  worker = await startImportWorker();
  await openApi(browser, 'tadm');
  for (const s of [ERP, SCM]) {
    const r = await api('tadm').post('/api/v1/systems', { headers: idem(), data: { code: s.code, name: s.name, dbms: 'Oracle', dbmsVersion: '19c', schema: s.code } });
    expect(r.status(), `시스템 ${s.code} — ${await r.text()}`).toBe(201);
  }
  const a = await api('tadm').post(`/api/v1/systems/${SCM.code}/areas`, { headers: idem(), data: { name: '공급망 기준', description: '', owner: null } });
  scmAreaId = (await json<Area>(a, 201)).id;
  for (const id of ['tview', 'tmodin'] as const) await openApi(browser, id);
  const ctx = await browser.newContext({ baseURL: BASE, viewport: VIEW });
  contexts.push(ctx);
  P.tmod = await ctx.newPage();
});

test.afterAll('worker 끄기 · 컨텍스트 닫기', async () => {
  stopImportWorker(worker);
  worker = null;
  for (const c of contexts) await c.close().catch(() => undefined);
});

test('[S-15][SC-36a][BH-import-excel-001][BH-import-excel-003][BH-import-excel-079] 1 진입 — tmod: 로그인 화면 → 시스템 홈 [+ 업무 영역] ‘S15인사’ → [엑셀로 만들기]', async () => {
  const p = P.tmod;
  expect((await loginWith(p, 'tmod', testPassword())).status(), 'tmod 로그인').toBe(200);
  await p.goto(`/system?system=${ERP.code}`);
  await p.locator('#add-area').click();
  await expect(p.locator('#mo-area')).toBeVisible();
  await shot('tmod', '01-system');
  await p.locator('#ma-name').fill(AREA);
  await p.locator('#ma-xls').click();
  // 목업 136줄 — import-excel?name=<이름>
  await expect(p).toHaveURL((u) => u.pathname === '/import-excel' && u.searchParams.get('name') === AREA);
  await expect(p.locator('#xi-crumb')).toHaveText(ERP.name);
  await gap('1 경로 주소(BH-001)', () => expect(p.locator('#xi-crumb')).toHaveAttribute('href', `/system?system=${ERP.code}`));
  await gap('1 탭 제목(BH-001)', () => expect(p).toHaveTitle('모델 엑셀 가져오기(정의서) · NeoDB'));
  await gap('1 화면 제목(BH-001)', () => expect(p.getByRole('heading', { level: 1 })).toHaveText('모델 엑셀 가져오기(정의서)'));
  await gap('1 단계 표시 ‘1 파일’ aria-current(BH-003)', () => expect(step(p)).toHaveText(`1${STEP_NAMES[0]}`));
  await gap('1 올리기 영역 켜짐(model.edit 담당 시스템)', () => expect(p.locator('#xi-drop')).not.toHaveAttribute('aria-disabled', 'true'));
  await shot('tmod', '01-import');
});

test('[S-15][BH-import-excel-014][BH-import-excel-020][BH-import-excel-079] 2 파일 — tmod: ‘S15인사_양식.xlsx’ → ② 새 업무 영역 · 이름은 ?name= 그대로', async () => {
  const p = P.tmod;
  await p.locator('#xi-file').setInputFiles({ name: FILE, mimeType: XLSX_MIME, buffer: await defXlsx(okRows('S15')) });
  await expect(step(p)).toContainText(STEP_NAMES[1]);
  await gap('2 제목 옆 파일 이름(BH-014)', () => expect(p.locator('#xi-file-nm2')).toHaveText(`— ${FILE}`));
  await gap('2 ‘새 업무 영역’ 선택(BH-020 · 079)', () => expect(p.locator('#xi-dst-new')).toBeChecked());
  await gap('2 이름 칸 ?name= 우선 — 파일 이름으로 바뀌지 않음(BH-079)', () => expect(p.locator('#xi-new')).toHaveValue(AREA));
  await shot('tmod', '02-target');
});

test('[S-15][UIR-04][UIR-05][BH-import-excel-049] 3 검사 · 미리보기 — tmod: 읽는 중 → 요약 등록 가능 2 · 만들 관계 1 · [가져오기] 켜짐', async () => {
  test.setTimeout(120_000);
  const p = P.tmod;
  const sawReading = p.locator('#xi-foot', { hasText: '읽는 중…' }).waitFor({ timeout: 30_000 }).then(() => true, () => false);
  await p.locator('#xi-next').click();
  const reading = await sawReading;
  await expect(step(p)).toContainText(STEP_NAMES[2], { timeout: 60_000 });
  if (!reading) gaps.push('3 읽는 중 문구(‘읽는 중…’)를 보지 못함(UIR-04)');
  const card = (k: string) => p.locator('#xi-sum > div', { has: p.locator('.k', { hasText: k }) }).locator('.v');
  await expect(card('등록 가능')).toHaveText('2');
  await gap('3 만들 관계 1', () => expect(card('만들 관계')).toHaveText('1'));
  await gap('3 대상 줄(BH-049)', () => expect(p.locator('#xi-dst-line')).toHaveText(`${FILE} → 새 업무 영역 ‘${AREA}’`));
  await gap('3 상태 배지(BH-049)', () => expect(p.locator('#xi-state')).toContainText(/문제 없음|경고만 있음/));
  await gap('3 탭 ‘문제 n · 테이블 2 · 관계 1’', () => expect(p.locator('#xi-tabs [role="tab"]')).toHaveText([/^문제 \d+$/, '테이블 2', '관계 1']));
  await gap('3 아래 줄 ‘2개를 추가합니다’', () => expect(p.locator('#xi-foot')).toContainText('2개를 추가합니다'));
  await expect(p.locator('#xi-next')).toBeEnabled();
  await gap('3 [가져오기] 이름', () => expect(p.locator('#xi-next')).toHaveText('가져오기'));
  await shot('tmod', '03-preview');
});

test('[S-15][RV-R02][BH-import-excel-068][BH-import-excel-073][BH-import-excel-074][BH-import-excel-096] 4 반영 — tmod: [가져오기] → ④ ‘가져왔습니다 — S15인사 v1 작업 중’ · 링크 · 이력 1행', async () => {
  test.setTimeout(60_000);
  const p = P.tmod;
  await p.locator('#xi-next').click();
  await expect(step(p)).toContainText(STEP_NAMES[3], { timeout: 30_000 });
  await expect(p.locator('#xi-done-t')).toHaveText(`가져왔습니다 — ${AREA} v1 작업 중`);
  await gap('4 ‘새 업무 영역 · 테이블 2개 추가’(BH-073)', () => expect(p.locator('#xi-done')).toContainText('새 업무 영역 · 테이블 2개 추가'));
  const open = p.getByRole('link', { name: '모델 열기', exact: true });
  const std = p.getByRole('link', { name: '표준 맞추기', exact: true });
  const openHref = (await open.getAttribute('href')) ?? '';
  const stdHref = (await std.getAttribute('href')) ?? '';
  expect(openHref, '[모델 열기] 주소(BH-074)').toMatch(/^\/model\?area=[^&]+$/);
  areaId = new URL(openHref, BASE).searchParams.get('area') ?? '';
  await gap('4 [표준 맞추기] 주소 모양(BH-074 — 504 자리)', async () => expect(stdHref).toMatch(new RegExp(`^/standardize\\?area=${areaId}&from=import&imp=[^&]+$`)));
  impId = new URL(stdHref, BASE).searchParams.get('imp') ?? '';
  await gap('4 이력 1행(BH-096)', () => expect(p.locator('#xi-done-hist tbody tr')).toHaveCount(1));
  await shot('tmod', '04-done');
});

test('[S-15][BH-import-excel-068][BH-import-excel-096] 5 저장 확인 — tmod: 영역 S15인사 v1 작업 중 · 설명 · 버전 1 · 이력 1건 · 시스템 홈 목록', async () => {
  expect(areaId, '단계 4 영역 id').not.toBe('');
  const mine = (await areasOf('tmod', ERP.code)).filter((a) => a.name === AREA);
  expect(mine.map((a) => a.id), 'ERP 영역 목록의 S15인사 = [모델 열기] 주소의 area').toEqual([areaId]);
  const area = await json<Area>(await api('tmod').get(`/api/v1/areas/${areaId}`));
  await gap('5 버전 v1 작업 중', async () => expect({ ver: area.version.ver, state: area.version.state }).toEqual({ ver: 1, state: 'edit' }));
  note(`5 영역 설명 실제값 = ‘${area.description}’`);
  await gap('5 설명 ‘엑셀 ‘<파일>’에서 가져옴’(BH-068)', async () => expect(area.description).toBe(`엑셀 ‘${FILE}’에서 가져옴`));
  // [F-457] T-P2-602 병합 뒤 되살림 — 버전 목록(modelVersionsList GET /areas/{id}/versions)이 버전 1개 v1 작업 중 · 확정 없음
  const vers = await json<{ items: { ver: number; state: string }[]; latestConfirmed: number | null }>(await api('tmod').get(`/api/v1/areas/${areaId}/versions`));
  await gap('5 [F-457] 버전 목록 1개 v1 작업 중(modelVersionsList)', async () =>
    expect({ items: vers.items.map((v) => ({ ver: v.ver, state: v.state })), latestConfirmed: vers.latestConfirmed }).toEqual({ items: [{ ver: 1, state: 'edit' }], latestConfirmed: null }));
  const hist = await json<{ items: Hist[] }>(await api('tmod').get(`/api/v1/areas/${areaId}/model-imports`));
  await gap('5 가져오기 이력 1건(파일 · 올린 사람 tmod)', async () =>
    expect(hist.items.map((h) => ({ fileName: h.fileName, byName: h.byName, status: h.status }))).toEqual([{ fileName: FILE, byName: acct('tmod').name, status: 'applied' }]));
  note(`5 이력 by 값 = ${hist.items[0]?.by ?? '(없음)'} · 이력 id = ${hist.items[0]?.id ?? ''} · 완료 링크 imp = ${impId}`);
  const p = P.tmod;
  await p.goto(`/system?system=${ERP.code}`);
  await gap('5 시스템 홈 영역 목록에 S15인사', () => expect(p.locator(`#area-${areaId}`)).toContainText(AREA));
  await shot('tmod', '05-system');
});

test('[S-15] 6 조회만 보기 — tview: 시스템 홈에 S15인사 · 조회 API 200(model.view = *)', async () => {
  const p = P.tview;
  await p.goto(`/system?system=${ERP.code}`);
  await gap('6 tview 시스템 홈에 S15인사', () => expect(p.locator(`#area-${areaId}`)).toContainText(AREA));
  // [F-457] T-P2-602 병합 뒤 되살림 — `/api/v1/areas/${areaId}/versions`(modelVersionsList) 200 확인
  for (const path of [`/api/v1/areas/${areaId}`, `/api/v1/areas/${areaId}/model-imports`, `/api/v1/systems/${ERP.code}/areas`, `/api/v1/areas/${areaId}/versions`]) {
    const r = await api('tview').get(path);
    await gap(`6 tview GET ${path} 200`, async () => expect(r.status()).toBe(200));
  }
  const tvArea = await json<Area>(await api('tview').get(`/api/v1/areas/${areaId}`));
  await gap('6 tview 영역 버전 v1 작업 중(areasGet.version)', async () => expect({ ver: tvArea.version.ver, state: tvArea.version.state }).toEqual({ ver: 1, state: 'edit' }));
  await shot('tview', '06-system');
});

test('[S-15][BH-import-excel-060][F-014] 7 조회만 숨김 — tview: /import-excel 안내 문구 · 올리기 영역 · [다음] · [가져오기 취소] 없음', async () => {
  const p = P.tview;
  for (const [i, url] of [`/import-excel?system=${ERP.code}`, '/import-excel?name=S15조회'].entries()) {
    await p.goto(url);
    await expect(p.locator('#steps')).toBeVisible();
    await gap(`7 ${url} 안내 문구(목업 412줄)`, () => expect(p.locator('#xi-norole')).toHaveText(NO_IMPORT));
    await gap(`7 ${url} 올리기 영역 DOM에 없음(숨김 — 흐리게 아님)`, () => expect(p.locator('#xi-drop')).toHaveCount(0));
    await gap(`7 ${url} 파일 입력 없음`, () => expect(p.locator('#xi-file')).toHaveCount(0));
    await gap(`7 ${url} [다음] 숨김`, () => expect(p.locator('#xi-next')).toBeHidden());
    await gap(`7 ${url} [가져오기 취소] 없음`, () => expect(p.getByRole('button', { name: /가져오기 취소/ })).toHaveCount(0));
    await shot('tview', `07-import-${i + 1}`);
  }
});

test('[S-15] 8 조회만 403 — tview: 업로드 · 대기 묶음 선택 · 반영 · 버리기 · 가져오기 취소 모두 403 FORBIDDEN, 아무것도 바뀌지 않음', async () => {
  test.setTimeout(120_000);
  // tmod가 대기 묶음을 만든다(ready까지)
  const up = await upload('tmod', ERP.code, 'S15대기.xlsx', WAIT_AREA, 'S15W');
  waitId = (await json<Batch>(up, 202)).id;
  await expect.poll(async () => (await batchOf('tmod', waitId)).status, { timeout: 60_000 }).toBe('ready');
  const before = await batchOf('tmod', waitId);
  const plan = await json<{ planSeq: number }>(await api('tmod').get(`/api/v1/model-imports/${waitId}/plan`));
  const impRev = (await batchOf('tmod', impId)).rev;
  const histBefore = (await json<{ items: unknown[] }>(await api('tmod').get(`/api/v1/areas/${areaId}/model-imports`))).items.length;

  const v = api('tview');
  const tries: Array<[string, () => Promise<APIResponse>]> = [
    ['① 업로드(ERP)', () => upload('tview', ERP.code, 'S15조회.xlsx', 'S15조회', 'S15V')],
    ['② choices', () => v.put(`/api/v1/model-imports/${waitId}/choices`, { headers: { ...W, 'if-match': String(before.rev) }, data: { target: 'new_area', areaName: WAIT_AREA, choices: { skipBlocked: false, asReference: [], revive: {} } } })],
    ['② commit', () => v.post(`/api/v1/model-imports/${waitId}/commit`, { headers: { ...idem(), 'if-match': String(before.rev) }, data: { planSeq: plan.planSeq } })],
    ['② discard', () => v.post(`/api/v1/model-imports/${waitId}/discard`, { headers: { ...W, 'if-match': String(before.rev) } })],
    ['③ undo dryRun(단계 4 묶음)', () => v.post(`/api/v1/model-imports/${impId}/undo`, { headers: { ...idem(), 'if-match': String(impRev) }, data: { dryRun: true } })],
  ];
  for (const [label, call] of tries) {
    const r = await call();
    await gap(`8 tview ${label} 403 FORBIDDEN`, () => apiErr(r, 403, 'FORBIDDEN'));
  }
  // 거부가 아무것도 바꾸지 않았다(tmod로 확인)
  const after = await batchOf('tmod', waitId);
  await gap('8 대기 묶음 status · rev 그대로', async () => expect({ status: after.status, rev: after.rev }).toEqual({ status: 'ready', rev: before.rev }));
  const names = (await areasOf('tmod', ERP.code)).map((a) => a.name);
  await gap('8 S15대기 · S15조회 영역 없음', async () => expect(names.filter((n) => n === WAIT_AREA || n === 'S15조회')).toEqual([]));
  await gap('8 S15인사 가져오기 이력 수 그대로', async () => expect((await json<{ items: unknown[] }>(await api('tmod').get(`/api/v1/areas/${areaId}/model-imports`))).items.length).toBe(histBefore));
  const area = await json<Area>(await api('tmod').get(`/api/v1/areas/${areaId}`));
  await gap('8 S15인사 v1 작업 중 그대로', async () => expect({ ver: area.version.ver, state: area.version.state }).toEqual({ ver: 1, state: 'edit' }));
});

test('[S-15][BH-import-excel-060] 9 담당 밖 — tmod(외주): /import-excel?system=SCM 공통 403 화면 · API 403 FORBIDDEN_SCOPE · 새 영역 없음', async () => {
  const p = P.tmod;
  await p.goto(`/import-excel?system=${SCM.code}`);
  await p.waitForLoadState('networkidle');
  await gap('9 공통 403 화면(/error?code=403)', () => expect(p).toHaveURL(/\/error\?code=403/, { timeout: 10_000 }));
  await gap('9 올리기 영역 없음', () => expect(p.locator('#xi-drop')).toHaveCount(0));
  const err = p.locator('#err');
  if (await err.isVisible().catch(() => false)) {
    note(`9 공통 403 화면 문구 = ${(await err.innerText()).replace(/\s+/g, ' ').trim()}`);
  } else {
    note(`9 공통 403 화면이 아님 — 주소 ${new URL(p.url()).pathname}${new URL(p.url()).search} · 경로 ‘${(await p.locator('#xi-crumb').textContent().catch(() => '')) ?? ''}’`);
  }
  await shot('tmod', '09-scm');
  await gap('9 tmod 업로드(SCM) 403 FORBIDDEN_SCOPE', async () => apiErr(await upload('tmod', SCM.code, 'S15담당밖.xlsx', 'S15담당밖', 'S15X'), 403, 'FORBIDDEN_SCOPE'));
  await gap('9 tmod areasList(SCM) 403 FORBIDDEN_SCOPE', async () => apiErr(await api('tmod').get(`/api/v1/systems/${SCM.code}/areas`), 403, 'FORBIDDEN_SCOPE'));
  await gap('9 tmod ListByArea(SCM 영역) 403 FORBIDDEN_SCOPE', async () => apiErr(await api('tmod').get(`/api/v1/areas/${scmAreaId}/model-imports`), 403, 'FORBIDDEN_SCOPE'));
  await gap('9 SCM에 새 영역 없음(tadm)', async () => expect((await areasOf('tadm', SCM.code)).map((a) => a.name)).toEqual(['공급망 기준']));
});

test('[S-15][BH-import-excel-060] 10 담당 밖 대조 — tmodin(내부): SCM 화면은 열림 · 올리기 영역 흐리게 + 이유 · 업로드 요청 없음 · API 403 FORBIDDEN_SCOPE', async () => {
  const p = P.tmodin;
  const posts: string[] = [];
  p.on('request', (r) => {
    if (r.method() === 'POST' && /\/model-imports$/.test(new URL(r.url()).pathname)) posts.push(r.url());
  });
  await p.goto(`/import-excel?system=${SCM.code}`);
  await expect(p.locator('#steps')).toBeVisible();
  await gap('10 경로 SCM 이름', () => expect(p.locator('#xi-crumb')).toHaveText(SCM.name));
  await gap('10 올리기 영역 흐리게(aria-disabled)', () => expect(p.locator('#xi-drop')).toHaveAttribute('aria-disabled', 'true'));
  await gap('10 이유 문구(목업 412줄)', () => expect(p.locator('#xi-drop-why')).toHaveText(NO_IMPORT));
  await shot('tmodin', '10-scm');
  if ((await p.locator('#xi-file').count()) > 0) {
    await p.locator('#xi-file').setInputFiles({ name: 'S15담당밖.xlsx', mimeType: XLSX_MIME, buffer: await defXlsx(okRows('S15X')) });
    await p.waitForTimeout(1500);
    await gap('10 파일을 넣어도 ① 그대로', () => expect(step(p)).toHaveText(`1${STEP_NAMES[0]}`));
    // ②로 넘어갔다면 [다음]까지 눌러 업로드 요청이 나가는지 본다(나가면 결함)
    if (await p.locator('#xi-next').isVisible().catch(() => false)) {
      await p.locator('#xi-next').click().catch(() => undefined);
      await p.waitForTimeout(1500);
    }
    await gap('10 업로드 요청이 나가지 않음', async () => expect(posts).toEqual([]));
    await shot('tmodin', '10-scm-file');
  } else gaps.push('10 파일 입력(#xi-file)이 없음 — 흐리게 + 이유가 아니라 숨김');
  await gap('10 tmodin 업로드(SCM) 403 FORBIDDEN_SCOPE', async () => apiErr(await upload('tmodin', SCM.code, 'S15담당밖.xlsx', 'S15담당밖', 'S15X'), 403, 'FORBIDDEN_SCOPE'));
  await gap('10 SCM에 새 영역 없음(tadm)', async () => expect((await areasOf('tadm', SCM.code)).map((a) => a.name)).toEqual(['공급망 기준']));
});

test('[S-15][F-416] 11 감사 — tadm: 모델 엑셀 올리기 · 가져오기 행 actor tmod, tview · tmodin 성공 행 없음', async () => {
  const p = P.tadm;
  const rows = await auditRows(p, 'S15');
  const by = (id: Id) => (r: (typeof rows)[number]) => r.actor.id === id || r.actor.name === acct(id).name;
  for (const act of ['모델 엑셀 올리기', '모델 엑셀 가져오기']) {
    await gap(`11 ‘${act}’ 행 actor tmod`, async () => expect(rows.filter((r) => r.act === act && by('tmod')(r)).length).toBeGreaterThan(0));
    for (const id of ['tview', 'tmodin'] as const) {
      await gap(`11 ‘${act}’ 성공 행 actor ${id} 없음`, async () => expect(rows.filter((r) => r.act === act && by(id)(r) && r.result !== 'fail' && r.result !== 'denied')).toEqual([]));
    }
  }
  const imp = rows.find((r) => r.act === '모델 엑셀 가져오기' && by('tmod')(r));
  note(`11 ‘모델 엑셀 가져오기’ 행 = 대상 ‘${imp?.target ?? ''}’ · 사유 ‘${imp?.why ?? ''}’ · actor.id ${imp?.actor.id ?? ''}`);
  const denied = rows.filter((r) => by('tview')(r) || by('tmodin')(r) || (by('tmod')(r) && /SCM|담당밖/.test(`${r.target} ${r.why}`)));
  note(`11 거부 시도 감사 행 ${denied.length}건${denied.length ? ' — ' + denied.map((r) => `${r.actor.id}:${r.act}:${r.result ?? ''}`).join(' · ') : ''}`);
  await p.goto('/audit');
  await shot('tadm', '11-audit');
});

test('[S-15] 목업 · 권한표 · 계약 대조 판정 — 앞 단계에서 모은 차이가 없어야 한다', async () => {
  for (const n of notes) console.log(`[관찰] ${n}`);
  expect(gaps, gaps.join('\n')).toEqual([]);
});
