// T-P2-G6B15 — P2 끝 관문 보강: DDL 출력(ddl.json) · 로그인 복귀(login.json BH-login-018) E2E.
// 기대 근거: docs/impl/trace/behaviors/ddl.json · login.json 문장 + 목업 docs/ux/mockups/ddl.html · login.html. 실제 브라우저 · 실제 API(이 worktree 포트 · DB).
// 데이터: 화면 · API로만 만든다(DB 직접 쓰기 없음) — 엑셀 정의서 가져오기(model-imports) · 확정 신청(versions/submit) · 결재(approvals) ·
//   공동 편집(collab 원자 연산 — 서버 쓰기 검증 경로)으로 엔터티 지우기. 파일 시작에 DB를 시드 TEMPLATE으로 되돌린다(resetScenarioBeforeAll).
// - 영역 A(ERP): v1 확정(dA1 완료) → v2 작업 + 테이블 추가 → v2 확정 신청(dA2 결재 중) → 회수 → v2 작업 중(지우기 · 되살리기)
// - 영역 B(ERP): v1 확정 신청(dB 결재 중, 확정본 없음) → 반려
// BH-ddl-024(담당 시스템 밖 모델러)는 시험을 두지 않는다 — 시드에 RQMS 담당 모델러가 없고(확정본을 만들 사람 없음) 담당 시스템 넓히기는
//   기관 담당자 확인(409 needs_owner_confirm — P4:사업 · 두 사람 확인)이라 P2 화면 · API로 데이터를 만들 수 없다(보고 ‘배정 재검토’).
// 기대와 구현이 다르면 시험을 실패로 둔다(skip · fixme 없음).
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { expect, test, type APIRequestContext, type APIResponse, type Browser, type BrowserContext, type Page } from '@playwright/test';
import * as Y from 'yjs';
import { addRelation, deleteEntity, entitiesMap, transactAtomic } from '../../packages/model-doc/src/index';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { XLSX_MIME, defXlsx, type DefRow } from '../fixtures/model-def-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { CollabClient, sidOf, stopCollab, waitUntil, type CollabHandle } from '../scenarios/collab-server';
import { testPassword } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test.describe.configure({ mode: 'serial' });

resetScenarioBeforeAll();

const ROOT = resolve(__dirname, '../..');
const ENV = parseEnv(readFileSync(resolve(ROOT, '.env'), 'utf8'));
const BASE = `http://localhost:${process.env.WEB_PORT || ENV.WEB_PORT || 5173}`;
const VIEW = { width: 1920, height: 1080 };
const W = { origin: BASE };

type Id = 'tadm' | 'tmod' | 'tda' | 'town' | 'town2' | 'tview';
const ALL: Id[] = ['tadm', 'tmod', 'tda', 'town', 'town2', 'tview'];

// ── 데이터(물리명 접두어 G15 — 다른 시험과 겹치지 않게) ──
const T1 = 'G15_DEPT_M';
const T2 = 'G15_EMP_M';
const T3 = 'G15_CODE_M';
const T4 = 'G15_NEW_M';
const T5 = 'G15_TMP_M';
const BT = 'G15_B_M';
/** 정의 · 설명 칸까지 채운다 — 확정 신청의 모델 검증(정의 · 설명 빈칸 막음)을 넘기려고 */
const col = (t: string, tl: string, c: string, cl: string, type: string, o: DefRow = {}): DefRow => ({
  table_name: t, table_logical_name: tl, table_description: `${tl} 정보`, column_name: c, column_logical_name: cl, description: `${cl} 값`, data_type: type, ...o,
});
const t1Rows = (): DefRow[] => [
  col(T1, '부서', 'DEPT_CD', '부서코드', 'V', { length: '10', pk_yn: 'Y', required: 'Y' }),
  col(T1, '부서', 'DEPT_NM', '부서명', 'V', { length: '100' }),
];
const t2Rows = (): DefRow[] => [
  col(T2, '직원', 'EMP_NO', '직원번호', 'V', { length: '10', pk_yn: 'Y', required: 'Y' }),
  col(T2, '직원', 'DEPT_CD', '부서코드', 'V', { length: '10', fk_ref_table: T1, fk_ref_column: 'DEPT_CD' }),
];
const t3Rows = (): DefRow[] => [
  col(T3, '공통코드', 'CODE_ID', '코드아이디', 'V', { length: '10', pk_yn: 'Y', required: 'Y' }),
  col(T3, '공통코드', 'CODE_NM', '코드명', 'V', { length: '100' }),
];
const rowsA = (): DefRow[] => [...t1Rows(), ...t2Rows(), ...t3Rows()];
const rowsA2 = (): DefRow[] => [col(T4, '신규', 'NEW_ID', '신규아이디', 'N', { length: '10', pk_yn: 'Y', required: 'Y' })];
const rowsA3 = (): DefRow[] => [
  col(T5, '임시', 'TMP_ID', '임시아이디', 'N', { length: '10', pk_yn: 'Y', required: 'Y' }),
  col(T5, '임시', 'DEPT_CD', '부서코드', 'V', { length: '10', fk_ref_table: T1, fk_ref_column: 'DEPT_CD' }),
];
const rowsB = (): DefRow[] => [col(BT, '신규영역', 'B_ID', '신규아이디', 'N', { length: '10', pk_yn: 'Y', required: 'Y' })];

// ── 상태 ──
const C = {} as Record<Id, BrowserContext>;
const P = {} as Record<Id, Page>;
let worker: ChildProcess | null = null;
let collab: CollabHandle | null = null;
let areaA = '';
let areaB = '';
let dA1 = '';
let dA2 = '';
let dB = '';

const api = (id: Id): APIRequestContext => C[id].request;
let keyN = 0;
const idem = () => ({ ...W, 'idempotency-key': `g6b15-${randomUUID()}-${keyN++}` });
const json = async <T>(r: APIResponse, status = 200): Promise<T> => {
  expect(r.status(), `${r.url()} — ${(await r.text()).slice(0, 3000)}`).toBe(status);
  return (await r.json()) as T;
};

// ── collab(고정 포트 — playwright.config.ts가 COLLAB_* 를 채운다 · API의 COLLAB_RPC_URL과 같은 포트) ──
async function startFixedCollab(): Promise<CollabHandle> {
  const url = process.env.COLLAB_RPC_URL, file = process.env.COLLAB_RPC_SECRET_FILE, port = process.env.COLLAB_PORT;
  if (!url || !file || !port) throw new Error('환경: collab 변수(COLLAB_PORT · COLLAB_RPC_URL · COLLAB_RPC_SECRET_FILE)가 없습니다');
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

// ── API 도우미 ──
async function openCtx(browser: Browser, id: Id): Promise<void> {
  C[id] = await browser.newContext({ baseURL: BASE, viewport: VIEW, acceptDownloads: true });
  await C[id].grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
  const r = await C[id].request.post('/api/v1/auth/login', { headers: W, data: { id, password: testPassword() } });
  expect(r.status(), `${id} 로그인`).toBe(200);
  P[id] = await C[id].newPage();
}
async function createSystem(code: string, name: string): Promise<void> {
  const r = await api('tadm').post('/api/v1/systems', { headers: idem(), data: { code, name, dbms: 'Oracle', dbmsVersion: '19c', schema: code } });
  expect(r.status(), `시스템 ${code} — ${await r.text()}`).toBe(201);
}
interface Batch { status: string; rev: number }
const batchOf = async (id: Id, b: string) => (await json<{ batch: Batch }>(await api(id).get(`/api/v1/model-imports/${b}`))).batch;
interface PlanTable { phys: string; action: string; revive: { source: string; entityId: string } | null; reviveChoice: string | null }
interface Plan { planSeq: number; plan: { tables: PlanTable[] } }
/** 엑셀 정의서 올리기 → 읽기 끝(ready). 묶음 id */
async function upload(id: Id, sys: string, rows: DefRow[], target: { areaName: string } | { areaId: string }, name: string): Promise<string> {
  const file = { name: `${name}.xlsx`, mimeType: XLSX_MIME, buffer: await defXlsx(rows) };
  const multipart: Record<string, string | typeof file> = 'areaName' in target
    ? { target: 'new_area', areaName: target.areaName, file }
    : { target: 'existing_area', areaId: target.areaId, file };
  const up = await api(id).post(`/api/v1/systems/${sys}/model-imports`, { headers: idem(), multipart });
  const b = (await json<{ id: string }>(up, 202)).id;
  await expect.poll(async () => (await batchOf(id, b)).status, { timeout: 90_000, message: `${name} 읽기` }).toBe('ready');
  return b;
}
async function commit(id: Id, b: string): Promise<{ areaId: string; ver: number }> {
  const plan = await json<Plan>(await api(id).get(`/api/v1/model-imports/${b}/plan`));
  const rev = (await batchOf(id, b)).rev;
  return json<{ areaId: string; ver: number }>(await api(id).post(`/api/v1/model-imports/${b}/commit`, { headers: { ...idem(), 'if-match': String(rev) }, data: { planSeq: plan.planSeq } }));
}
async function importNew(id: Id, sys: string, areaName: string, rows: DefRow[]): Promise<string> {
  const done = await commit(id, await upload(id, sys, rows, { areaName }, areaName));
  expect(done.ver, `${areaName} v1`).toBe(1);
  return done.areaId;
}
interface Ver { ver: number; state: string; rev: number; docId: string | null }
const versions = async (id: Id, area: string) => (await json<{ items: Ver[] }>(await api(id).get(`/api/v1/areas/${area}/versions`))).items;
/** 확정 신청 — 저장 순번을 모르면 서버가 알려 준 고정 순번으로 한 번 더 */
async function submit(id: Id, area: string, title: string): Promise<string> {
  const post = async (seq: number) => {
    const v = (await versions(id, area)).find((x) => x.state === 'edit');
    expect(v, '작업 버전(edit)').toBeTruthy();
    return api(id).post(`/api/v1/areas/${area}/versions/${v!.ver}/submit`, { headers: idem(), data: { expectedRev: v!.rev, expectedSeq: seq, title, why: title } });
  };
  let r = await post(0);
  if (r.status() === 409) {
    const b = (await r.json()) as { code?: string; detail?: { frozenSeq?: number } };
    if (b.code === 'CONFLICT_STALE_REVISION' && typeof b.detail?.frozenSeq === 'number') r = await post(b.detail.frozenSeq);
  }
  return (await json<{ docId: string }>(r, 201)).docId;
}
const docRev = async (id: Id, doc: string) => (await json<{ rev: number }>(await api(id).get(`/api/v1/approvals/${doc}`))).rev;
/** 결재 — 후보 계정 가운데 처음 200을 받은 계정의 단계(결재선은 서버가 정한다) */
async function approveBy(ids: Id[], doc: string, step: string): Promise<void> {
  const tried: string[] = [];
  for (const id of ids) {
    const r = await api(id).post(`/api/v1/approvals/${doc}/approve`, { headers: { ...W, 'If-Match': String(await docRev(id, doc)) }, data: { why: `G6B15 ${id} 승인` } });
    if (r.status() === 200) {
      expect(((await r.json()) as { step: string }).step, `${doc} ${id} 승인 뒤 단계`).toBe(step);
      return;
    }
    tried.push(`${id} ${r.status()} ${(await r.text()).slice(0, 120)}`);
  }
  throw new Error(`${doc} 승인할 수 있는 계정 없음 — ${tried.join(' / ')}`);
}
/**
 * 표준 맞추기(std-align) — 사전에 없는 속성 · 엔터티를 ‘예외로 유지’(keep_ex + 사유)로 처리한다. 확정 신청의 모델 검증(표준 미적용 막음)을 넘기는 준비일 뿐
 * 시험 대상이 아니다(DDL은 표준 판정과 무관). 판정 목록이 최신이 될 때까지 기다린 뒤 미리보기 → 적용.
 */
interface StdRow { itemId: string; kind: 'attr' | 'entity'; st: string; actions: string[] }
async function standardize(id: Id, area: string, ver: number, attrs: number): Promise<void> {
  const path = (tail = '') => `/api/v1/areas/${area}/versions/${ver}/std-align${tail}`;
  let list: { head: { state: string; stale: boolean }; items: StdRow[] } | null = null;
  // 가져오기 직후에는 판정 목록이 새 속성을 아직 모를 수 있다 — 속성 수가 찰 때까지
  await expect.poll(async () => {
    list = await json<{ head: { state: string; stale: boolean }; items: StdRow[] }>(await api(id).get(path()));
    return list.head.state === 'fresh' && !list.head.stale && list.items.filter((r) => r.kind === 'attr').length >= attrs;
  }, { timeout: 60_000, message: `표준 판정 목록 최신 · 속성 ${attrs}개` }).toBe(true);
  const picks = list!.items.filter((r) => r.actions.includes('keep_ex') && r.st !== 'ex').map((r) => ({ itemId: r.itemId, kind: r.kind, action: 'keep_ex', why: 'G6B15 시험 준비 — 예외 유지' }));
  if (!picks.length) return;
  const pv = await json<{ basis: unknown; changes: Array<{ itemId: string; was: unknown }> }>(await api(id).post(path('/preview'), { headers: idem(), data: { picks } }));
  const body = { basis: pv.basis, picks: picks.map((p) => ({ ...p, was: pv.changes.find((c) => c.itemId === p.itemId)?.was ?? {} })) };
  const r = await api(id).post(path('/apply'), { headers: idem(), data: body });
  expect([200, 201], `표준 맞추기 적용 — ${(await r.text()).slice(0, 500)}`).toContain(r.status());
}
async function confirmV1(applicant: Id, area: string, title: string, attrs: number): Promise<string> {
  await standardize(applicant, area, 1, attrs);
  const d = await submit(applicant, area, title);
  await approveBy(['tda'], d, 'final');
  await approveBy(['town', 'town2'], d, 'done');
  expect((await versions(applicant, area)).find((x) => x.ver === 1)?.state, `${title} v1 확정`).toBe('confirmed');
  return d;
}

// ── 화면 도우미 ──
async function openDdl(id: Id, query: string, expectSql = true): Promise<Page> {
  const p = P[id];
  await p.goto(`/ddl?${query}`);
  await expect(p.getByRole('heading', { name: 'DDL 출력', exact: true })).toBeAttached({ timeout: 20_000 });
  if (expectSql) await expect(p.locator('#sql .ln').first()).toBeVisible({ timeout: 20_000 });
  await expect(p.locator('#sql')).not.toHaveAttribute('aria-busy', 'true', { timeout: 20_000 });
  return p;
}
/** 화면 SQL 본문(줄 번호 제외) */
const screenSql = (p: Page) =>
  p.evaluate(() => [...document.querySelectorAll('#sql .ln')].map((l) => {
    const c = l.cloneNode(true) as HTMLElement;
    c.querySelector('i')?.remove();
    return c.textContent ?? '';
  }));
const chip = (p: Page, name: RegExp) => p.locator('#scope-chips button.chip', { hasText: name });
/** 흐린 버튼의 이유 — title · aria-describedby 글 */
const reasonOf = (p: Page, sel: string) =>
  p.locator(sel).evaluate((el) => {
    const d = (el.getAttribute('aria-describedby') ?? '').split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' ');
    return `${el.getAttribute('title') ?? ''} ${d}`;
  });
const navLink = (p: Page, label: string) => p.locator('nav.anav a', { hasText: new RegExp(`^${label}$`) });

test.beforeAll('worker · collab · 시스템 ERP · 영역 A(확정 v1 → v2 결재 중) · B(v1 결재 중)', async ({ browser }) => {
  test.setTimeout(600_000);
  worker = await startImportWorker();
  collab = await startFixedCollab();
  for (const id of ALL) await openCtx(browser, id);
  await createSystem('ERP', '통합ERP');
  // A: v1 확정(dA1) → 다음 작업 버전 v2 → 테이블 추가 → v2 확정 신청(dA2 결재 중)
  areaA = await importNew('tmod', 'ERP', 'G15확정영역', rowsA());
  dA1 = await confirmV1('tmod', areaA, 'G6B15 A v1', rowsA().length);
  const nx = await api('tmod').post(`/api/v1/areas/${areaA}/versions/1/next`, { headers: idem() });
  expect([200, 201], `A v2 열기 — ${await nx.text()}`).toContain(nx.status());
  await commit('tmod', await upload('tmod', 'ERP', rowsA2(), { areaId: areaA }, 'G15A2'));
  await standardize('tmod', areaA, 2, rowsA().length + rowsA2().length);
  dA2 = await submit('tmod', areaA, 'G6B15 A v2');
  // B: v1 확정 신청(dB 결재 중 · 확정본 없음)
  areaB = await importNew('tmod', 'ERP', 'G15신규영역', rowsB());
  await standardize('tmod', areaB, 1, rowsB().length);
  dB = await submit('tmod', areaB, 'G6B15 B v1');
});

test.afterAll('collab · worker 끄기 · 컨텍스트 닫기', async () => {
  const h = collab;
  collab = null;
  await stopCollab(h);
  stopImportWorker(worker);
  worker = null;
  for (const c of Object.values(C)) await c.close().catch(() => undefined);
});

test('[BH-ddl-003] 영역 화면 메뉴 — ‘DDL’ 눌림 · 스냅숏이면 모델 · DDL · 산출물 링크에 &snap= 유지 · 표준 맞추기 툴팁 ‘· 작업본 기준’', async () => {
  const p = await openDdl('tmod', `area=${areaA}`);
  await expect(navLink(p, 'DDL')).toHaveAttribute('aria-current', 'page');
  for (const l of ['모델', '표준 맞추기', '산출물']) await expect(navLink(p, l)).not.toHaveAttribute('aria-current', 'page');
  await expect(navLink(p, '표준 맞추기')).not.toHaveAttribute('title', /작업본 기준/);
  await openDdl('tmod', `area=${areaA}&snap=${dA1}`);
  await expect(navLink(p, 'DDL')).toHaveAttribute('aria-current', 'page');
  for (const l of ['모델', 'DDL', '산출물']) await expect(navLink(p, l), `${l} 링크 &snap=`).toHaveAttribute('href', new RegExp(`[?&]snap=${dA1}(?:&|$)`));
  await expect(navLink(p, '표준 맞추기')).toHaveAttribute('title', /· 작업본 기준/);
});

test('[BH-ddl-006][BH-ddl-008] 범위 칩 — 기본 업무 영역 전체 · 고른 칩만 켜지고 미리보기 · 점검 다시 계산 · 시스템 전체 = 차단 + 머리 주석만', async () => {
  const p = await openDdl('tmod', `area=${areaA}`);
  const area = chip(p, /^업무 영역 전체/);
  const sys = chip(p, /^시스템 전체/);
  await expect(area, '기본 = 업무 영역 전체').toHaveAttribute('aria-pressed', 'true');
  await expect(area).toHaveText('업무 영역 전체 (3)');
  await expect(sys).toHaveAttribute('aria-pressed', 'false');
  expect((await screenSql(p)).join('\n')).toMatch(new RegExp(`CREATE TABLE[^\\n]*${T1}`));
  await sys.click();
  await expect(sys).toHaveAttribute('aria-pressed', 'true');
  await expect(area).toHaveAttribute('aria-pressed', 'false');
  // BH-ddl-008: 차단 문구 · 본문 머리 주석만
  await expect(p.locator('#gb-body')).toContainText('시스템 전체는 조회용입니다 — 업무 영역별로 출력하세요');
  await expect(p.locator('#gb-body .badge.b-danger').first()).toHaveText('차단');
  await expect(p.locator('#sql')).not.toHaveAttribute('aria-busy', 'true');
  const lines = (await screenSql(p)).filter((l) => l.trim());
  expect(lines.length, '머리 주석이 있다').toBeGreaterThan(0);
  expect(lines.filter((l) => !l.trim().startsWith('--')), '시스템 전체 본문은 머리 주석만').toEqual([]);
  await expect(p.locator('#dl')).toHaveAttribute('aria-disabled', 'true');
  // 다시 업무 영역 전체 — 미리보기 · 점검 다시 계산
  await area.click();
  await expect(area).toHaveAttribute('aria-pressed', 'true');
  await expect(p.locator('#gb-body')).not.toContainText('시스템 전체는 조회용입니다');
  await expect.poll(async () => (await screenSql(p)).join('\n')).toMatch(new RegExp(`CREATE TABLE[^\\n]*${T3}`));
});

test('[BH-ddl-007][BH-ddl-009] 선택한 테이블 — 여러 개 선택 상자(물리명) · 고른 테이블만 · 칩 숫자 · 0개면 ‘출력할 테이블이 없습니다’ 차단', async () => {
  const p = await openDdl('tmod', `area=${areaA}`);
  const pick = chip(p, /^선택한 테이블/);
  await pick.click();
  await expect(pick).toHaveAttribute('aria-pressed', 'true');
  const box = p.getByRole('listbox', { name: '테이블 선택' }).or(p.locator('select[aria-label="테이블 선택"]'));
  await expect(box).toBeVisible();
  await expect(box).toHaveAttribute('multiple', '');
  const opts = await box.locator('option').allTextContents();
  expect([...opts].sort(), '선택지 = 물리명').toEqual([T3, T1, T2].sort());
  // BH-ddl-009: 아무것도 안 고름 → 차단
  await expect(pick).toHaveText('선택한 테이블 (0)');
  await expect(p.locator('#gb-body')).toContainText('출력할 테이블이 없습니다 — 범위를 고르세요');
  await expect(p.locator('#dl')).toHaveAttribute('aria-disabled', 'true');
  // 하나 고르기 — 그 테이블만
  await box.selectOption({ label: T3 });
  await expect(pick).toHaveText('선택한 테이블 (1)');
  await expect(p.locator('#gb-body')).not.toContainText('출력할 테이블이 없습니다');
  await expect.poll(async () => (await screenSql(p)).join('\n')).toMatch(new RegExp(`CREATE TABLE[^\\n]*${T3}`));
  const sql = (await screenSql(p)).join('\n');
  expect(sql).not.toMatch(new RegExp(`CREATE TABLE[^\\n]*${T1}`));
  expect(sql).not.toMatch(new RegExp(`CREATE TABLE[^\\n]*${T2}`));
  // 둘 고르기 — 칩 숫자 2
  await box.selectOption([{ label: T1 }, { label: T3 }]);
  await expect(pick).toHaveText('선택한 테이블 (2)');
  await expect.poll(async () => (await screenSql(p)).join('\n')).toMatch(new RegExp(`CREATE TABLE[^\\n]*${T1}`));
});

test('[BH-ddl-026] ?focus=<엔터티> — 그 테이블 DDL 첫 줄 강조 · 가운데로 스크롤 · 지금 범위에 없으면 토스트', async () => {
  const ddl = await json<{ tables?: Array<{ id: string; phys: string; name: string }> }>(await api('tmod').get(`/api/v1/areas/${areaA}/ddl`));
  const t2 = ddl.tables?.find((t) => t.phys === T2);
  expect(t2, `${T2} 엔터티 id(미리보기 응답 tables)`).toBeTruthy();
  const p = await openDdl('tmod', `area=${areaA}&focus=${encodeURIComponent(t2!.id)}`);
  const hl = p.locator('#sql .ln.thl');
  await expect(hl).toHaveCount(1);
  await expect(hl).toContainText(T2);
  // 강조 줄 = 그 테이블 블록의 첫 줄 — 그 뒤 처음 나오는 CREATE TABLE이 그 테이블
  const all = await screenSql(p);
  const idx = await p.locator('#sql .ln').evaluateAll((ls) => ls.findIndex((l) => l.classList.contains('thl')));
  const nextCreate = all.slice(idx).find((l) => /CREATE TABLE/.test(l)) ?? '';
  expect(nextCreate, '강조 줄 다음 CREATE TABLE').toContain(T2);
  expect(all.slice(0, idx).some((l) => new RegExp(`CREATE TABLE[^\\n]*${T2}`).test(l)), '강조 줄 앞에 그 테이블 CREATE 없음').toBe(false);
  await expect(hl).toBeInViewport();
  // 범위를 다른 테이블만으로 — 토스트
  await chip(p, /^선택한 테이블/).click();
  await p.locator('select[aria-label="테이블 선택"]').selectOption({ label: T3 });
  await expect(p.locator('#toasts')).toContainText(/‘[^’]+’은\(는\) 지금 범위의 DDL에 없습니다/);
  await expect(p.locator('#toasts')).toContainText(new RegExp(`‘(${t2!.name}|${T2})’은\\(는\\) 지금 범위의 DDL에 없습니다`));
  await expect(p.locator('#sql .ln.thl')).toHaveCount(0);
});

test('[BH-ddl-027][BH-ddl-023] ?snap=<완료 문서> — 그 사본(공식 확정본) DDL · 링크 &snap= 유지 · 내려받기 .sql(BOM · 출처 주석) · 감사 로그 · 토스트', async () => {
  const p = await openDdl('tmod', `area=${areaA}&snap=${dA1}`);
  // 027: 완료 문서 = 공식(확정본)
  await expect(p.locator('#vbadge')).toContainText('확정본');
  await expect(p.locator('#basis option:checked')).toContainText(/v1 확정본 \(공식\)/);
  for (const l of ['모델', 'DDL', '산출물']) await expect(navLink(p, l)).toHaveAttribute('href', new RegExp(`snap=${dA1}`));
  const sql = (await screenSql(p)).join('\n');
  for (const t of [T1, T2, T3]) expect(sql, `v1 사본에 ${t}`).toMatch(new RegExp(`CREATE TABLE[^\\n]*${t}`));
  expect(sql, 'v2에서 더한 테이블은 v1 사본에 없음').not.toContain(T4);
  // 023: 내려받기
  await expect(p.locator('#dl')).not.toHaveAttribute('aria-disabled', 'true');
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 30_000 }), p.locator('#dl').click()]);
  const name = dl.suggestedFilename();
  expect(name, '파일 이름 <스키마>_<영역>_v1.sql').toMatch(/^ERP_.+_v1\.sql$/);
  expect(name).not.toContain('_REVIEW');
  const buf = readFileSync(await dl.path());
  expect([...buf.subarray(0, 3)], 'UTF-8 BOM').toEqual([0xef, 0xbb, 0xbf]);
  const text = buf.subarray(3).toString('utf8');
  const head = text.split(/\r?\n/).filter((l) => l.startsWith('--')).join('\n');
  expect(head, '머리 주석에 결재 문서 ID').toContain(dA1);
  const lineN = text.split('\n').length;
  await expect(p.locator('#toasts')).toContainText(`${name}을(를) 내려받았습니다 — `);
  await expect(p.locator('#toasts')).toContainText(/\d+줄 · UTF-8 · 감사 로그에 기록/);
  // 감사 로그 ‘내려받기 — DDL’ · ‘<시스템> · N줄 · 결재 <문서> · 스냅숏 <해시>’ — 해시는 머리 주석과 같은 값
  const ev = await json<{ items: unknown[] }>(await api('tda').get(`/api/v1/audit/events?q=${encodeURIComponent(dA1)}`));
  const row = ev.items.map((x) => JSON.stringify(x)).find((s) => s.includes('내려받기 — DDL'));
  expect(row, `감사 로그 ‘내려받기 — DDL’(${dA1}) — ${JSON.stringify(ev.items).slice(0, 400)}`).toBeTruthy();
  expect(row).toContain(`결재 ${dA1}`);
  expect(row).toMatch(/\d+줄/);
  const hash = /스냅숏 ([^\s"·]+)/.exec(row!)?.[1];
  expect(hash, '감사 로그 스냅숏 해시').toBeTruthy();
  expect(head, '머리 주석의 스냅숏 해시 = 감사 로그 해시').toContain(hash!);
  expect(lineN).toBeGreaterThan(0);
});

test('[BH-ddl-035] 결재 중 제출 사본을 신청자 · 결재 담당자가 열 때 — 검토용 띠 + [v1 확정본으로 보기] · 내려받기 가능 · 파일 이름 _REVIEW', async () => {
  for (const id of ['tmod', 'tda'] as const) {
    const p = await openDdl(id, `area=${areaA}&snap=${dA2}`);
    await expect(p.locator('#src-banner'), `${id} 검토용 띠`).toContainText(`검토용 — 결재 중인 제출 사본(${dA2}). 신청자와 결재 담당자만 보고 내려받을 수 있습니다. 승인되면 이 사본이 확정본(공식)이 됩니다.`);
    await expect(p.locator('#src-banner').getByRole('link', { name: 'v1 확정본으로 보기' })).toBeVisible();
    expect((await screenSql(p)).join('\n'), '제출 사본(v2)에 더한 테이블').toContain(T4);
  }
  const p = P.tmod;
  await openDdl('tmod', `area=${areaA}&snap=${dA2}`);
  await expect(p.locator('#dl')).not.toHaveAttribute('aria-disabled', 'true');
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 30_000 }), p.locator('#dl').click()]);
  expect(dl.suggestedFilename()).toMatch(/^ERP_.+_v2_REVIEW\.sql$/);
});

test('[BH-ddl-004][BH-ddl-005] 제출본을 볼 수 없는 사용자(tview) — 기본 = 확정본 · 기준에 제출 사본 없음 · 확정본 없으면 빈 모델 + 배지 / ?snap=<결재 중> 열람 제한', async () => {
  // 004: 확정본이 있는 영역(작업 버전 v2 결재 중) — 확정본 DDL, 기준에 제출 사본 없음
  let p = await openDdl('tview', `area=${areaA}`);
  await expect(p.locator('#basis option:checked')).toContainText('v1 확정본');
  const opts = await p.locator('#basis option').allTextContents();
  expect(opts.filter((o) => o.includes('제출 사본') || o.includes(dA2)), `기준 선택지 ${opts.join(' | ')}`).toEqual([]);
  const sql = (await screenSql(p)).join('\n');
  expect(sql).toMatch(new RegExp(`CREATE TABLE[^\\n]*${T1}`));
  expect(sql, '결재 중 v2 테이블 없음').not.toContain(T4);
  // 004: 확정본이 없는 영역 — 빈 모델 + 배지 ‘v1 결재 중 · 열람 제한’
  p = await openDdl('tview', `area=${areaB}`, false);
  await expect(p.locator('#vbadge')).toHaveText('v1 결재 중 · 열람 제한');
  expect((await screenSql(p)).join('\n'), '빈 모델').not.toMatch(/CREATE TABLE/);
  const optsB = await p.locator('#basis option').allTextContents();
  expect(optsB.filter((o) => o.includes('제출 사본') || o.includes(dB))).toEqual([]);
  // 005: ?snap=<결재 중 제출 문서>
  p = await openDdl('tview', `area=${areaA}&snap=${dA2}`, false);
  await expect(p.locator('#vbadge')).toHaveText(`${dA2} 결재 중 · 열람 제한`);
  await expect(p.locator('#src-banner')).toContainText(`${dA2} 결재 중 · 열람 제한. 결재 중인 제출본은 신청자와 결재 담당자만 볼 수 있습니다.`);
  await expect(p.locator('#src-banner').getByRole('link', { name: 'v1 확정본으로 보기' })).toBeVisible();
  await expect(p.locator('#toasts')).toContainText('결재 중인 제출본은 신청자와 결재 담당자만 볼 수 있습니다');
  expect((await screenSql(p)).join('\n'), '빈 모델').not.toMatch(/CREATE TABLE/);
  await expect(p.locator('#dl')).toHaveAttribute('aria-disabled', 'true');
  expect(await reasonOf(p, '#dl')).toContain('결재 중인 제출 사본은 신청자와 결재 담당자만 내려받을 수 있습니다');
});

test('[BH-ddl-039][BH-ddl-038] 연 뒤 사본이 회수되면 내려받지 않고 지금 상태로 다시 열기 · 회수 사본은 미리보기만', async () => {
  const p = await openDdl('tmod', `area=${areaA}&snap=${dA2}`);
  await expect(p.locator('#src-banner')).toContainText('검토용 — 결재 중인 제출 사본');
  // 다른 곳(API)에서 신청자가 회수
  const w = await api('tmod').post(`/api/v1/approvals/${dA2}/withdraw`, { headers: { ...W, 'If-Match': String(await docRev('tmod', dA2)) }, data: { why: 'G6B15 회수' } });
  expect(w.status(), `회수 — ${await w.text()}`).toBe(200);
  let downloaded = false;
  p.once('download', () => (downloaded = true));
  await p.locator('#dl').click();
  await expect(p.locator('#toasts')).toContainText(`${dA2}의 상태가 바뀌어(회수됨) 내려받지 않았습니다 — 지금 상태로 다시 열었습니다`);
  // 지금 상태로 다시 열림 — 회수된 제출 사본: 미리보기만(038 회수 갈래)
  await expect(p.locator('#src-banner')).toContainText(`회수됨 제출 사본(${dA2}) — 공식 DDL이 아닙니다. 미리보기만 할 수 있습니다.`);
  await expect(p.locator('#dl')).toHaveAttribute('aria-disabled', 'true');
  expect(await reasonOf(p, '#dl')).toContain('반려 · 회수된 제출 사본은 내려받을 수 없습니다 — 미리보기만');
  expect(downloaded, '내려받지 않음').toBe(false);
});

test('[BH-ddl-038] ?snap=<반려 문서> — 볼 수 있는 사람(신청자): 반려 띠 · 내려받기 흐리게 / 볼 수 없는 사람(tview): 열람 제한', async () => {
  const r = await api('tda').post(`/api/v1/approvals/${dB}/reject`, { headers: { ...W, 'If-Match': String(await docRev('tda', dB)) }, data: { why: 'G6B15 반려' } });
  expect(r.status(), `반려 — ${await r.text()}`).toBe(200);
  let p = await openDdl('tmod', `area=${areaB}&snap=${dB}`);
  await expect(p.locator('#src-banner')).toContainText(`반려됨 제출 사본(${dB}) — 공식 DDL이 아닙니다. 미리보기만 할 수 있습니다.`);
  expect((await screenSql(p)).join('\n'), '그 사본 미리보기').toContain(BT);
  await expect(p.locator('#dl')).toHaveAttribute('aria-disabled', 'true');
  expect(await reasonOf(p, '#dl')).toContain('반려 · 회수된 제출 사본은 내려받을 수 없습니다 — 미리보기만');
  // 그 결재 문서를 볼 수 없는 사람
  p = await openDdl('tview', `area=${areaB}&snap=${dB}`, false);
  await expect(p.locator('#vbadge')).toHaveText(`${dB} 반려됨 · 열람 제한`);
  await expect(p.locator('#src-banner')).toContainText('제출 사본은 그 결재 문서를 볼 수 있는 사람만 볼 수 있습니다');
  await expect(p.locator('#toasts')).toContainText('제출 사본은 그 결재 문서를 볼 수 있는 사람만 볼 수 있습니다');
  expect((await screenSql(p)).join('\n')).not.toContain(BT);
  await expect(p.locator('#dl')).toHaveAttribute('aria-disabled', 'true');
  expect(await reasonOf(p, '#dl')).toContain('그 결재 문서를 볼 수 있는 사람만 내려받을 수 있습니다');
});

/** 공동 편집 문서의 엔터티 id · 속성 id(물리명 → id, 지운 항목 제외) */
type Ents = Record<string, { id: string; attrs: Record<string, string> }>;
function entsOf(doc: Y.Doc): Ents {
  const out: Ents = {};
  entitiesMap(doc).forEach((e) => {
    if (e.get('del')) return;
    const attrs: Record<string, string> = {};
    const am = e.get('attrs');
    if (am instanceof Y.Map) (am as Y.Map<Y.Map<unknown>>).forEach((a) => { if (!a.get('del')) attrs[String(a.get('phys'))] = String(a.get('id')); });
    out[String(e.get('phys'))] = { id: String(e.get('id')), attrs };
  });
  return out;
}
/** A v2 작업 문서에 원자 연산 하나(서버 쓰기 검증 경로) — 저장 ACK까지 */
async function editA(what: string, fn: (work: Y.Doc, ents: Ents) => void): Promise<void> {
  const c = await CollabClient.open({ url: collab!.url, name: `model:${areaA}:2`, sid: await sidOf(C.tmod) });
  try {
    const ents = entsOf(c.doc);
    const before = c.acked;
    transactAtomic(c.doc, (work) => fn(work, ents));
    await waitUntil(() => c.acked > before, 15_000, `${what} 저장 ACK`);
  } finally {
    c.destroy();
  }
}

test('[BH-ddl-043] 작업본 DDL — 지운 엔터티 · 관계(제자리 지움)는 나오지 않음 · 살아 있는 관계의 ON DELETE CASCADE는 그대로', async () => {
  test.setTimeout(240_000);
  expect((await versions('tmod', areaA)).find((x) => x.ver === 2)?.state, 'A v2 회수 뒤 작업 중').toBe('edit');
  await commit('tmod', await upload('tmod', 'ERP', rowsA3(), { areaId: areaA }, 'G15A3'));
  // 관계 둘 — T1 → T2(ON DELETE CASCADE) · T1 → T5. 그다음 T5를 지운다(T1 → T5 관계도 같은 묶음으로 지움)
  await editA('관계 만들기', (work, e) => {
    for (const t of [T1, T2, T5]) expect(e[t]?.attrs.DEPT_CD, `${t}.DEPT_CD`).toBeTruthy();
    addRelation(work, { from: e[T1]!.id, to: e[T2]!.id, kind: 'nonid', name: 'G15 부서-직원', onDelete: 'cascade', fk: [{ child: e[T2]!.attrs.DEPT_CD!, parent: e[T1]!.attrs.DEPT_CD! }] });
    addRelation(work, { from: e[T1]!.id, to: e[T5]!.id, kind: 'nonid', name: 'G15 부서-임시', fk: [{ child: e[T5]!.attrs.DEPT_CD!, parent: e[T1]!.attrs.DEPT_CD! }] });
  });
  let p = await openDdl('tmod', `area=${areaA}&src=work`);
  let sql = (await screenSql(p)).join('\n');
  expect(sql, '지우기 전 작업본에 T5').toMatch(new RegExp(`CREATE TABLE[^\\n]*${T5}`));
  expect(sql.split('\n').filter((l) => l.includes('REFERENCES')).length, `지우기 전 FK 둘 — ${sql}`).toBe(2);
  await editA('T5 지우기', (work, e) => {
    const r = deleteEntity(work, e[T5]!.id, { by: 'tmod' });
    expect(r.ok && r.relations.length, 'T5와 그 관계를 지움').toBe(1);
  });
  p = await openDdl('tmod', `area=${areaA}&src=work`);
  await expect.poll(async () => (await screenSql(p)).join('\n')).not.toContain(T5);
  sql = (await screenSql(p)).join('\n');
  const fks = sql.split('\n').filter((l) => l.includes('REFERENCES'));
  expect(fks.length, `지운 관계(T1 → T5) FK 없음 · 살아 있는 FK 하나 — ${fks.join(' / ')}`).toBe(1);
  // 살아 있는 관계의 ON DELETE CASCADE — FK 문장(여러 줄일 수 있음)에 그대로
  const stmt = sql.split(';').find((s) => s.includes('REFERENCES')) ?? '';
  expect(stmt, 'T2 FK').toContain(T2);
  expect(stmt, 'ON DELETE CASCADE 그대로').toContain('ON DELETE CASCADE');
  expect(sql).toMatch(new RegExp(`CREATE TABLE[^\\n]*${T4}`));
});

test('[BH-ddl-045] 변경분 DDL — 지운 항목을 다시 가져오기로 되살리면(원래 id) 재추가 경고 없음 · id가 다르고 물리명만 같으면 ‘-- 재추가’ + 게이트 경고', async () => {
  test.setTimeout(240_000);
  // v1 확정본에 있던 T2 · T3을 공동 편집으로 지운다(제자리 지움) — 작업 버전은 확정본과 같은 엔터티 id
  await editA('T2 · T3 지우기', (work, e) => {
    expect(deleteEntity(work, e[T2]!.id, { by: 'tmod' }).ok).toBe(true);
    expect(deleteEntity(work, e[T3]!.id, { by: 'tmod' }).ok).toBe(true);
  });
  // 다시 가져오기 — T2는 되살리기(기본), T3은 ‘새로 추가’
  const b = await upload('tmod', 'ERP', [...t2Rows(), ...t3Rows()], { areaId: areaA }, 'G15A4');
  const plan = await json<Plan>(await api('tmod').get(`/api/v1/model-imports/${b}/plan`));
  const byPhys = Object.fromEntries(plan.plan.tables.map((t) => [t.phys, t]));
  expect([T2, T3].map((t) => byPhys[t]?.action), `계획 ${JSON.stringify(plan.plan.tables)}`).toEqual(['revive', 'revive']);
  const ch = await api('tmod').put(`/api/v1/model-imports/${b}/choices`, {
    headers: { ...W, 'if-match': String((await batchOf('tmod', b)).rev) },
    data: { choices: { skipBlocked: false, asReference: [], revive: { [T3]: 'new' } } },
  });
  expect(ch.status(), `선택 — ${await ch.text()}`).toBe(200);
  await commit('tmod', b);
  // 작업본 변경분(ALTER) — v1 확정본과 id로 짝짓기
  const p = await openDdl('tmod', `area=${areaA}&src=work`);
  await p.locator('#preset').selectOption('alter');
  await expect(p.locator('#sql')).not.toHaveAttribute('aria-busy', 'true');
  await expect.poll(async () => (await screenSql(p)).join('\n')).toContain(T4);
  const sql = (await screenSql(p)).join('\n');
  // T2: 원래 id로 되살림 — DROP/CREATE · 재추가 경고 없음
  expect(sql, 'T2 DROP 없음').not.toMatch(new RegExp(`DROP TABLE[^\\n]*${T2}`));
  expect(sql, 'T2 CREATE 없음').not.toMatch(new RegExp(`CREATE TABLE[^\\n]*${T2}`));
  const t2Lines = sql.split('\n').filter((l) => l.includes(T2) && l.includes('재추가'));
  expect(t2Lines, 'T2 재추가 주석 없음').toEqual([]);
  // T3: 새 id · 같은 물리명 — ‘-- 재추가’ 주석 + 게이트 경고
  const t3Re = sql.split('\n').filter((l) => l.includes('-- 재추가'));
  expect(t3Re.length, `‘-- 재추가’ 주석 — ${sql.slice(0, 1500)}`).toBeGreaterThan(0);
  expect(sql.split('\n').some((l, i, a) => l.includes('-- 재추가') && (l.includes(T3) || (a[i + 1] ?? '').includes(T3) || (a[i - 1] ?? '').includes(T3))), 'T3 근처 ‘-- 재추가’').toBe(true);
  // 게이트 경고 — 목업 ddl.html 271줄 ‘<엔터티>: 같은 테이블명으로 다시 추가됨 — 운영 데이터 확인 필요’
  const reRow = p.locator('#gb-body tbody tr', { hasText: '같은 테이블명으로 다시 추가됨 — 운영 데이터 확인 필요' });
  await expect(reRow, `게이트 행 — ${(await p.locator('#gb-body').textContent()) ?? ''}`).toHaveCount(1);
  await expect(reRow).toContainText('공통코드');
  await expect(reRow.locator('.badge')).toHaveText('경고');
  await expect(p.locator('#gb-body tbody tr', { hasText: '직원' }).filter({ hasText: '다시 추가됨' }), 'T2(되살림)는 재추가 경고 없음').toHaveCount(0);
});

test('[BH-login-018] ?expired=1&from=<모델 화면>으로 로그인 — 원래 화면으로 돌아가 보관한 편집 내용을 이어서 작업', async ({ browser }) => {
  test.setTimeout(180_000);
  const ctx = await browser.newContext({ baseURL: BASE, viewport: VIEW });
  try {
    const r = await ctx.request.post('/api/v1/auth/login', { headers: W, data: { id: 'tmod', password: testPassword() } });
    expect(r.status()).toBe(200);
    const p = await ctx.newPage();
    const from = `/model?area=${areaA}`;
    await p.goto(from);
    await expect(p.locator('#ver')).toBeVisible({ timeout: 30_000 });
    await expect(p.locator('#ver')).toHaveText(/^v2 작업 중/);
    // 편집 — 메모 하나
    const memo = `G6B15 보관 편집 ${Date.now()}`;
    const tool = p.locator('[role=toolbar][aria-label="캔버스 도구"] button[data-edit][title^="메모"]');
    await expect(tool).toBeVisible({ timeout: 30_000 });
    await tool.click();
    await p.locator('#cv').click({ position: { x: 300, y: 300 } });
    const ta = p.locator('.memo textarea').last();
    await ta.fill(memo);
    await ta.press('Escape');
    const memos = () => p.locator('.memo textarea').evaluateAll((xs) => xs.map((x) => (x as HTMLTextAreaElement).value));
    await expect.poll(memos).toContain(memo);
    // 세션 만료 → 로그인 화면(?expired=1&from=…)
    await ctx.clearCookies();
    await p.goto(`/login?from=${encodeURIComponent(from)}&expired=1`);
    await expect(p.getByRole('heading', { level: 1, name: '로그인' })).toBeVisible();
    await p.getByLabel('ID', { exact: true }).fill('tmod');
    await p.getByLabel('비밀번호', { exact: true }).evaluate((input: HTMLInputElement, v) => {
      input.value = v;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, testPassword());
    await p.getByRole('button', { name: '로그인', exact: true }).click();
    // 원래 화면으로 — 편집 내용이 남아 있고 이어서 편집할 수 있다
    await expect(p).toHaveURL(new RegExp(`/model\\?area=${areaA}$`), { timeout: 30_000 });
    await expect(p.locator('#ver')).toHaveText(/^v2 작업 중/, { timeout: 30_000 });
    await expect.poll(memos, { timeout: 30_000 }).toContain(memo);
    await expect(tool).toBeVisible();
    await expect(tool).not.toHaveAttribute('aria-disabled', 'true');
  } finally {
    await ctx.close();
  }
});
