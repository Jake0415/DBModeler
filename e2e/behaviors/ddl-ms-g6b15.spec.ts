// T-P2-G6B15 — P2 끝 관문 보강: DDL 출력(ddl.json) · 로그인 복귀(login.json BH-login-018) E2E.
// 기대 근거: docs/impl/trace/behaviors/ddl.json · login.json 문장 + 목업 docs/ux/mockups/ddl.html · login.html. 실제 브라우저 · 실제 API(이 worktree 포트 · DB).
// 데이터: 화면 · API로만 만든다(DB 직접 쓰기 없음) — 엑셀 정의서 가져오기(model-imports) · 표준 맞추기(예외 유지) · 확정 신청 · 결재 · 회수 · 반려 ·
//   공동 편집(collab 원자 연산 — 서버 쓰기 검증 경로). 파일 시작에 DB를 시드 TEMPLATE으로 되돌린다(resetScenarioBeforeAll).
// 수정 1(TPG6B15-01): 직렬 묶음이 아니다 — 시험마다 자기 업무 영역(고유 물리명 접두어)을 만들고, 상태를 바꾸는 시험(회수 · 반려 · 지우기 · 스키마 변경)은
//   자기 영역만 바꾼다. 읽기만 하는 시험이 함께 쓰는 공용 영역(A · B)은 워커마다 처음 쓸 때 한 번 만든다(앞 시험이 실패해 워커가 다시 뜨면 DB 초기화 뒤 다시 만듦).
// BH-ddl-024(담당 시스템 밖 모델러)는 시험을 두지 않는다 — 시드에 RQMS 담당 모델러가 없고 담당 넓히기는 기관 담당자 확인(P4)이라 P2 데이터로 만들 수 없다.
// 기대와 구현이 다르면 시험을 실패로 둔다(skip · fixme · force 클릭 없음).
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { expect, test, type APIRequestContext, type APIResponse, type Browser, type BrowserContext, type Page, type WebSocketRoute } from '@playwright/test';
import * as Y from 'yjs';
import { addRelation, deleteEntity, entitiesMap, memosMap, transactAtomic } from '../../packages/model-doc/src/index';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { XLSX_MIME, defXlsx, type DefRow } from '../fixtures/model-def-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { CollabClient, sidOf, stopCollab, waitUntil, type CollabHandle } from '../scenarios/collab-server';
import { testPassword } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });

const ROOT = resolve(__dirname, '../..');
const ENV = parseEnv(readFileSync(resolve(ROOT, '.env'), 'utf8'));
const BASE = `http://localhost:${process.env.WEB_PORT || ENV.WEB_PORT || 5173}`;
const VIEW = { width: 1920, height: 1080 };
const W = { origin: BASE };
const SYS = { code: 'ERP', name: '통합ERP', schema: 'ERP' };
/** 이 실행에서 시스템 ERP의 실제 이름(준비 단계가 정함 — F-785 ②) */
let sysName = SYS.name;

type Id = 'tadm' | 'tmod' | 'tda' | 'town' | 'town2' | 'tview';
const ALL: Id[] = ['tadm', 'tmod', 'tda', 'town', 'town2', 'tview'];

// ── 상태(워커마다) ──
const C = {} as Record<Id, BrowserContext>;
const P = {} as Record<Id, Page>;
let worker: ChildProcess | null = null;
let collab: CollabHandle | null = null;

// afterAll은 등록 순서대로 돈다 — collab · worker 종료를 DB 복원(resetScenarioBeforeAll)보다 먼저 등록한다
test.afterAll('collab · worker 끄기 · 컨텍스트 닫기', async () => {
  const h = collab;
  collab = null;
  await stopCollab(h);
  stopImportWorker(worker);
  worker = null;
  for (const c of Object.values(C)) await c.close().catch(() => undefined);
});
resetScenarioBeforeAll();

// ── 데이터(영역마다 물리명 접두어 — 시스템 안 테이블명 유일 검사에 서로 걸리지 않게) ──
/** 정의 · 설명 칸까지 채운다 — 확정 신청의 모델 검증(정의 · 설명 빈칸 막음)을 넘기려고 */
const col = (t: string, tl: string, c: string, cl: string, type: string, o: DefRow = {}): DefRow => ({
  table_name: t, table_logical_name: tl, table_description: `${tl} 정보`, column_name: c, column_logical_name: cl, description: `${cl} 값`, data_type: type, ...o,
});
const N = (p: string) => ({ T1: `${p}_DEPT_M`, T2: `${p}_EMP_M`, T3: `${p}_CODE_M`, T4: `${p}_NEW_M`, T5: `${p}_TMP_M`, T6: `${p}_ASGN_M`, T7: `${p}_ADD_M` });
/** 테이블 논리명에도 영역 꼬리 — 같은 시스템 다른 영역의 같은 논리명이 다시 가져오기 계획에서 짝(‘skip’)으로 잡히지 않게 */
const L = (p: string, name: string) => `${name}${p.slice(3)}`;
const t1Rows = (p: string): DefRow[] => [
  col(N(p).T1, L(p, '부서'), 'DEPT_CD', '부서코드', 'V', { length: '10', pk_yn: 'Y', required: 'Y' }),
  col(N(p).T1, L(p, '부서'), 'DEPT_NM', '부서명', 'V', { length: '100' }),
];
const t2Rows = (p: string): DefRow[] => [
  col(N(p).T2, L(p, '직원'), 'EMP_NO', '직원번호', 'V', { length: '10', pk_yn: 'Y', required: 'Y' }),
  col(N(p).T2, L(p, '직원'), 'DEPT_CD', '부서코드', 'V', { length: '10' }),
];
const t3Rows = (p: string): DefRow[] => [
  col(N(p).T3, L(p, '공통코드'), 'CODE_ID', '코드아이디', 'V', { length: '10', pk_yn: 'Y', required: 'Y' }),
  col(N(p).T3, L(p, '공통코드'), 'CODE_NM', '코드명', 'V', { length: '100' }),
];
const oneTable = (t: string, logical: string): DefRow[] => [col(t, logical, 'ITEM_ID', '항목아이디', 'N', { length: '10', pk_yn: 'Y', required: 'Y' })];
const deptChild = (t: string, logical: string): DefRow[] => [
  col(t, logical, 'ROW_ID', '행아이디', 'N', { length: '10', pk_yn: 'Y', required: 'Y' }),
  col(t, logical, 'DEPT_CD', '부서코드', 'V', { length: '10' }),
];
const rows3 = (p: string): DefRow[] => [...t1Rows(p), ...t2Rows(p), ...t3Rows(p)];

// ── API 도우미 ──
const api = (id: Id): APIRequestContext => C[id].request;
let keyN = 0;
const idem = () => ({ ...W, 'idempotency-key': `g6b15-${randomUUID()}-${keyN++}` });
const json = async <T>(r: APIResponse, status = 200): Promise<T> => {
  expect(r.status(), `${r.url()} — ${(await r.text()).slice(0, 1500)}`).toBe(status);
  return (await r.json()) as T;
};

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

async function openCtx(browser: Browser, id: Id): Promise<void> {
  C[id] = await browser.newContext({ baseURL: BASE, viewport: VIEW, acceptDownloads: true });
  const r = await C[id].request.post('/api/v1/auth/login', { headers: W, data: { id, password: testPassword() } });
  expect(r.status(), `${id} 로그인`).toBe(200);
  P[id] = await C[id].newPage();
}
interface Batch { status: string; rev: number }
const batchOf = async (id: Id, b: string) => (await json<{ batch: Batch }>(await api(id).get(`/api/v1/model-imports/${b}`))).batch;
interface PlanTable { phys: string; action: string }
interface Plan { planSeq: number; plan: { tables: PlanTable[] } }
/** 엑셀 정의서 올리기 → 읽기 끝(ready). 묶음 id */
async function upload(rows: DefRow[], target: { areaName: string } | { areaId: string }, name: string): Promise<string> {
  const file = { name: `${name}.xlsx`, mimeType: XLSX_MIME, buffer: await defXlsx(rows) };
  const multipart: Record<string, string | typeof file> = 'areaName' in target ? { target: 'new_area', areaName: target.areaName, file } : { target: 'existing_area', areaId: target.areaId, file };
  const up = await api('tmod').post(`/api/v1/systems/${SYS.code}/model-imports`, { headers: idem(), multipart });
  const b = (await json<{ id: string }>(up, 202)).id;
  await expect.poll(async () => (await batchOf('tmod', b)).status, { timeout: 90_000, message: `${name} 읽기` }).toBe('ready');
  return b;
}
async function commit(b: string): Promise<{ areaId: string; ver: number }> {
  const plan = await json<Plan>(await api('tmod').get(`/api/v1/model-imports/${b}/plan`));
  const rev = (await batchOf('tmod', b)).rev;
  const r = await api('tmod').post(`/api/v1/model-imports/${b}/commit`, { headers: { ...idem(), 'if-match': String(rev) }, data: { planSeq: plan.planSeq } });
  if (r.status() !== 200) {
    const after = await json<Plan>(await api('tmod').get(`/api/v1/model-imports/${b}/plan`));
    expect(r.status(), `적용 ${b} — ${(await r.text()).slice(0, 400)} · 적용 직전 계획 ${JSON.stringify(plan.plan.tables.map((t) => [t.phys, t.action]))} · 적용 뒤 다시 읽은 계획 ${JSON.stringify(after.plan.tables.map((t) => [t.phys, t.action]))}`).toBe(200);
  }
  return (await r.json()) as { areaId: string; ver: number };
}
async function importNew(areaName: string, rows: DefRow[]): Promise<string> {
  const done = await commit(await upload(rows, { areaName }, areaName));
  expect(done.ver, `${areaName} v1`).toBe(1);
  return done.areaId;
}
const importInto = async (area: string, rows: DefRow[], name: string) => commit(await upload(rows, { areaId: area }, name));
interface Ver { ver: number; state: string; rev: number }
const versions = async (area: string) => (await json<{ items: Ver[] }>(await api('tmod').get(`/api/v1/areas/${area}/versions`))).items;
/** 표준 맞추기 — 사전에 없는 항목을 ‘예외로 유지’(keep_ex + 사유). 확정 신청의 모델 검증을 넘기는 준비일 뿐 시험 대상이 아니다 */
interface StdRow { itemId: string; kind: 'attr' | 'entity'; st: string; actions: string[] }
async function standardize(area: string, ver: number, attrs: number): Promise<void> {
  const path = (tail = '') => `/api/v1/areas/${area}/versions/${ver}/std-align${tail}`;
  let list: { head: { state: string; stale: boolean }; items: StdRow[] } | null = null;
  await expect.poll(async () => {
    list = await json<{ head: { state: string; stale: boolean }; items: StdRow[] }>(await api('tmod').get(path()));
    return list.head.state === 'fresh' && !list.head.stale && list.items.filter((r) => r.kind === 'attr').length >= attrs;
  }, { timeout: 60_000, message: `표준 판정 목록 최신 · 속성 ${attrs}개` }).toBe(true);
  const picks = list!.items.filter((r) => r.actions.includes('keep_ex') && r.st !== 'ex').map((r) => ({ itemId: r.itemId, kind: r.kind, action: 'keep_ex', why: 'G6B15 시험 준비 — 예외 유지' }));
  if (!picks.length) return;
  const pv = await json<{ basis: unknown; changes: Array<{ itemId: string; was: unknown }> }>(await api('tmod').post(path('/preview'), { headers: idem(), data: { picks } }));
  const body = { basis: pv.basis, picks: picks.map((p) => ({ ...p, was: pv.changes.find((c) => c.itemId === p.itemId)?.was ?? {} })) };
  const r = await api('tmod').post(path('/apply'), { headers: idem(), data: body });
  expect([200, 201], `표준 맞추기 적용 — ${(await r.text()).slice(0, 500)}`).toContain(r.status());
}
/** 확정 신청(tmod) — 저장 순번을 모르면 서버가 알려 준 고정 순번으로 한 번 더 */
async function submit(area: string, title: string, attrs: number): Promise<string> {
  const v0 = (await versions(area)).find((x) => x.state === 'edit');
  expect(v0, '작업 버전(edit)').toBeTruthy();
  await standardize(area, v0!.ver, attrs);
  const post = async (seq: number) => {
    const v = (await versions(area)).find((x) => x.state === 'edit')!;
    return api('tmod').post(`/api/v1/areas/${area}/versions/${v.ver}/submit`, { headers: idem(), data: { expectedRev: v.rev, expectedSeq: seq, title, why: title } });
  };
  let r = await post(0);
  if (r.status() === 409) {
    const b = (await r.json()) as { code?: string; detail?: { frozenSeq?: number } };
    if (b.code === 'CONFLICT_STALE_REVISION' && typeof b.detail?.frozenSeq === 'number') r = await post(b.detail.frozenSeq);
  }
  return (await json<{ docId: string }>(r, 201)).docId;
}
const docRev = async (id: Id, doc: string) => (await json<{ rev: number }>(await api(id).get(`/api/v1/approvals/${doc}`))).rev;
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
/** 작업 버전 확정(신청 → DA → 최종). 완료 문서 id */
async function confirm(area: string, title: string, attrs: number): Promise<string> {
  const d = await submit(area, title, attrs);
  await approveBy(['tda'], d, 'final');
  await approveBy(['town', 'town2'], d, 'done');
  return d;
}
async function nextVer(area: string, from: number): Promise<void> {
  const nx = await api('tmod').post(`/api/v1/areas/${area}/versions/${from}/next`, { headers: idem() });
  expect([200, 201], `v${from + 1} 열기 — ${await nx.text()}`).toContain(nx.status());
}
async function withdraw(doc: string): Promise<void> {
  const w = await api('tmod').post(`/api/v1/approvals/${doc}/withdraw`, { headers: { ...W, 'If-Match': String(await docRev('tmod', doc)) }, data: { why: 'G6B15 회수' } });
  expect(w.status(), `회수 — ${await w.text()}`).toBe(200);
}

/** 공용 영역(읽기만) — A: v1 확정(dA1) → v2 테이블 추가 → v2 확정 신청(dA2 결재 중), B: v1 확정 신청(dB 결재 중 · 확정본 없음) */
let shared: { areaA: string; dA1: string; dA2: string; areaB: string; dB: string } | null = null;
async function sharedAreas() {
  if (shared) return shared;
  const n = N('G15A');
  const areaA = await importNew('G15공용확정', rows3('G15A'));
  const dA1 = await confirm(areaA, 'G6B15 A v1', 6);
  await nextVer(areaA, 1);
  await importInto(areaA, oneTable(n.T4, '신규A'), 'G15A2');
  const dA2 = await submit(areaA, 'G6B15 A v2', 7);
  const areaB = await importNew('G15공용신규', oneTable(N('G15B').T1, '신규영역'));
  const dB = await submit(areaB, 'G6B15 B v1', 1);
  shared = { areaA, dA1, dA2, areaB, dB };
  return shared;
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
const screenSql = (p: Page) =>
  p.evaluate(() => [...document.querySelectorAll('#sql .ln')].map((l) => {
    const c = l.cloneNode(true) as HTMLElement;
    c.querySelector('i')?.remove();
    return c.textContent ?? '';
  }));
const sqlOf = async (p: Page) => (await screenSql(p)).join('\n');
const chip = (p: Page, name: RegExp) => p.locator('#scope-chips button.chip', { hasText: name });
const reasonOf = (p: Page, sel: string) =>
  p.locator(sel).evaluate((el) => {
    const d = (el.getAttribute('aria-describedby') ?? '').split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' ');
    return `${el.getAttribute('title') ?? ''} ${d}`;
  });
const navLink = (p: Page, label: string) => p.locator('nav.anav a', { hasText: new RegExp(`^${label}$`) });
const createRe = (t: string) => new RegExp(`CREATE TABLE[^\\n]*\\b${t}\\b`);
/** 클라이언트 이동(전체 새로고침 없이 — 화면 상태 유지) */
async function clientNav(p: Page, url: string): Promise<void> {
  await p.evaluate((u) => {
    history.pushState({}, '', u);
    dispatchEvent(new PopStateEvent('popstate', { state: {} }));
  }, url);
}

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
async function editDoc(area: string, ver: number, what: string, fn: (work: Y.Doc, ents: Ents) => void): Promise<void> {
  const c = await CollabClient.open({ url: collab!.url, name: `model:${area}:${ver}`, sid: await sidOf(C.tmod) });
  try {
    const ents = entsOf(c.doc);
    const before = c.acked;
    transactAtomic(c.doc, (work) => fn(work, ents));
    await waitUntil(() => c.acked > before, 15_000, `${what} 저장 ACK`);
  } finally {
    c.destroy();
  }
}
async function serverMemos(ctx: BrowserContext, area: string, ver: number): Promise<string[]> {
  const c = await CollabClient.open({ url: collab!.url, name: `model:${area}:${ver}`, sid: await sidOf(ctx) });
  try {
    const out: string[] = [];
    memosMap(c.doc).forEach((m) => { if (!m.get('del')) out.push(String(m.get('text') ?? '')); });
    return out;
  } finally {
    c.destroy();
  }
}

test.beforeAll('[F-785] worker · collab · 계정 컨텍스트 · 시스템 ERP', async ({ browser }) => {
  test.setTimeout(300_000);
  worker = await startImportWorker();
  collab = await startFixedCollab();
  for (const id of ALL) await openCtx(browser, id);
  // 시드(TEMPLATE)에 ERP가 이미 있을 수 있다 — 있으면 그대로 쓰고 없을 때만 만든다(F-755: 409 CONFLICT_DUPLICATE로 beforeAll이 멈추던 것)
  // F-785 ②: 다른 코드의 시스템이 같은 이름(통합ERP)을 쓰고 있으면 고정 이름 POST가 409 — 그때는 이 실행 전용 이름으로 만들고, 감사 문구 단언은 실제 이름(sysName)으로
  const got = await api('tadm').get(`/api/v1/systems/${SYS.code}`);
  if (got.ok()) sysName = ((await got.json()) as { name: string }).name;
  else {
    const post = (name: string) => api('tadm').post('/api/v1/systems', { headers: idem(), data: { code: SYS.code, name, dbms: 'Oracle', dbmsVersion: '19c', schema: SYS.schema } });
    let r = await post(SYS.name);
    if (r.status() === 409) {
      sysName = `${SYS.name}-${Date.now().toString(36)}`;
      r = await post(sysName);
    }
    expect(r.status(), `시스템 ${SYS.code}(${sysName}) — ${await r.text()}`).toBe(201);
  }
});

test('[BH-ddl-003] 영역 화면 메뉴 — ‘DDL’ 눌림 · 스냅숏이면 모델 · DDL · 산출물 링크에 &snap= 유지 · 표준 맞추기 툴팁 ‘· 작업본 기준’', async () => {
  test.setTimeout(300_000);
  const { areaA, dA1 } = await sharedAreas();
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
  test.setTimeout(300_000);
  const { areaA } = await sharedAreas();
  const n = N('G15A');
  const p = await openDdl('tmod', `area=${areaA}`);
  const area = chip(p, /^업무 영역 전체/);
  const sys = chip(p, /^시스템 전체/);
  await expect(area, '기본 = 업무 영역 전체').toHaveAttribute('aria-pressed', 'true');
  await expect(area).toHaveText('업무 영역 전체 (3)');
  await expect(sys).toHaveAttribute('aria-pressed', 'false');
  expect(await sqlOf(p)).toMatch(createRe(n.T1));
  await sys.click();
  await expect(sys).toHaveAttribute('aria-pressed', 'true');
  await expect(area).toHaveAttribute('aria-pressed', 'false');
  await expect(p.locator('#gb-body')).toContainText('시스템 전체는 조회용입니다 — 업무 영역별로 출력하세요');
  await expect(p.locator('#gb-body .badge.b-danger').first()).toHaveText('차단');
  await expect(p.locator('#sql')).not.toHaveAttribute('aria-busy', 'true');
  const lines = (await screenSql(p)).filter((l) => l.trim());
  expect(lines.length, '머리 주석이 있다').toBeGreaterThan(0);
  expect(lines.filter((l) => !l.trim().startsWith('--')), '시스템 전체 본문은 머리 주석만').toEqual([]);
  await expect(p.locator('#dl')).toHaveAttribute('aria-disabled', 'true');
  await area.click();
  await expect(area).toHaveAttribute('aria-pressed', 'true');
  await expect(p.locator('#gb-body')).not.toContainText('시스템 전체는 조회용입니다');
  await expect.poll(() => sqlOf(p)).toMatch(createRe(n.T3));
});

test('[BH-ddl-007][BH-ddl-009] 선택한 테이블 — 여러 개 선택 상자(물리명) · 고른 테이블만 · 칩 숫자 · 0개면 ‘출력할 테이블이 없습니다’ 차단', async () => {
  test.setTimeout(300_000);
  const { areaA } = await sharedAreas();
  const n = N('G15A');
  const p = await openDdl('tmod', `area=${areaA}`);
  const pick = chip(p, /^선택한 테이블/);
  await pick.click();
  await expect(pick).toHaveAttribute('aria-pressed', 'true');
  const box = p.locator('select[aria-label="테이블 선택"]');
  await expect(box).toBeVisible();
  await expect(box).toHaveAttribute('multiple', '');
  expect([...(await box.locator('option').allTextContents())].sort(), '선택지 = 물리명').toEqual([n.T3, n.T1, n.T2].sort());
  await expect(pick).toHaveText('선택한 테이블 (0)');
  await expect(p.locator('#gb-body')).toContainText('출력할 테이블이 없습니다 — 범위를 고르세요');
  await expect(p.locator('#dl')).toHaveAttribute('aria-disabled', 'true');
  await box.selectOption({ label: n.T3 });
  await expect(pick).toHaveText('선택한 테이블 (1)');
  await expect(p.locator('#gb-body')).not.toContainText('출력할 테이블이 없습니다');
  await expect.poll(() => sqlOf(p)).toMatch(createRe(n.T3));
  const sql = await sqlOf(p);
  expect(sql).not.toMatch(createRe(n.T1));
  expect(sql).not.toMatch(createRe(n.T2));
  await box.selectOption([{ label: n.T1 }, { label: n.T3 }]);
  await expect(pick).toHaveText('선택한 테이블 (2)');
  await expect.poll(() => sqlOf(p)).toMatch(createRe(n.T1));
});

test('[BH-ddl-026] 트리 선택(또는 ?focus) — 그 테이블 DDL 첫 줄 강조 · SQL 영역 가운데로 스크롤 · 범위를 좁힌 뒤 같은 테이블을 다시 고르면 토스트', async () => {
  test.setTimeout(300_000);
  // 가운데 스크롤을 볼 수 있게 테이블 12개(작업본 미리보기)
  const tabs = Array.from({ length: 12 }, (_, i) => `G15F_T${String(i + 1).padStart(2, '0')}`);
  const area = await importNew('G15포커스', tabs.flatMap((t, i) => oneTable(t, `포커스${i + 1}`)));
  const target = tabs[6]!;
  const ddl = await json<{ tables?: Array<{ id: string; phys: string; name: string }> }>(await api('tmod').get(`/api/v1/areas/${area}/ddl`));
  const ent = ddl.tables?.find((t) => t.phys === target);
  expect(ent, `${target} 엔터티 id(미리보기 응답 tables)`).toBeTruthy();
  const p = await openDdl('tmod', `area=${area}`);
  // 트리 — 목업은 이 화면에서 모델 트리(물리 · 읽기 전용)로 테이블을 고른다. 없으면 실패로 남기고 주소 ?focus로 나머지를 확인한다
  const treeRow = p.locator('#tr-tree').getByText(target, { exact: true });
  await expect.soft(treeRow, 'DDL 화면 모델 트리에 이 영역의 테이블(물리명)').toBeVisible({ timeout: 10_000 });
  const viaTree = await treeRow.isVisible().catch(() => false);
  const select = async () => {
    if (viaTree) await treeRow.click();
    else await clientNav(p, `/ddl?area=${area}&focus=${encodeURIComponent(ent!.id)}`);
  };
  await select();
  const hl = p.locator('#sql .ln.thl');
  await expect(hl).toHaveCount(1);
  await expect(hl).toContainText(target);
  const all = await screenSql(p);
  const idx = await p.locator('#sql .ln').evaluateAll((ls) => ls.findIndex((l) => l.classList.contains('thl')));
  expect(all.slice(idx).find((l) => /CREATE TABLE/.test(l)) ?? '', '강조 줄 = 그 테이블 블록 첫 줄').toMatch(createRe(target));
  expect(all.slice(0, idx).some((l) => createRe(target).test(l)), '강조 줄 앞에 그 테이블 CREATE 없음').toBe(false);
  // SQL 스크롤 영역 안에서 가운데(± 줄 높이 2개)
  await expect.poll(async () => hl.evaluate((el) => {
    let box: HTMLElement | null = el.parentElement;
    while (box && !(box.scrollHeight > box.clientHeight && getComputedStyle(box).overflowY !== 'visible')) box = box.parentElement;
    if (!box) return 'no-scroll-box';
    const r = el.getBoundingClientRect(), b = box.getBoundingClientRect();
    return Math.abs((r.top + r.bottom) / 2 - (b.top + b.bottom) / 2) <= r.height * 2 ? 'centered' : `off ${Math.round((r.top + r.bottom) / 2 - (b.top + b.bottom) / 2)}px`;
  }), { message: '강조 줄이 SQL 영역 가운데' }).toBe('centered');
  // 범위를 다른 테이블만으로 좁힌 뒤 같은 테이블을 다시 고른다 → 토스트
  await chip(p, /^선택한 테이블/).click();
  await p.locator('select[aria-label="테이블 선택"]').selectOption({ label: tabs[0]! });
  await expect.poll(() => sqlOf(p)).not.toMatch(createRe(target));
  if (!viaTree) await clientNav(p, `/ddl?area=${area}`);
  await select();
  await expect(p.locator('#toasts')).toContainText(new RegExp(`‘(${ent!.name}|${target})’은\\(는\\) 지금 범위의 DDL에 없습니다`));
  await expect(p.locator('#sql .ln.thl')).toHaveCount(0);
});

test('[BH-ddl-027] ?snap=<제출 · 확정 문서> — 제출 당시 스키마 · 직전 확정본 대비 ALTER · 완료 = 공식 · 경로 영역 링크 · 기준 선택 &snap= 유지', async () => {
  test.setTimeout(420_000);
  const n = N('G15X');
  const area = await importNew('G15스냅숏', rows3('G15X'));
  const dX1 = await confirm(area, 'G6B15 X v1', 6);
  await nextVer(area, 1);
  await importInto(area, oneTable(n.T4, '신규X'), 'G15X2');
  const dX2 = await confirm(area, 'G6B15 X v2', 7);
  await nextVer(area, 2);
  await importInto(area, oneTable(n.T7, '추가X'), 'G15X3');
  // 제출 뒤 시스템 기본 스키마를 바꾼다(이 시험 끝에 되돌림)
  const NEW = 'G15NEW';
  const setSchema = async (schema: string) => {
    const g = await api('tadm').get(`/api/v1/systems/${SYS.code}`);
    const cur = (await g.json()) as { rev?: number };
    const tag = g.headers().etag ?? String(cur.rev ?? '');
    const r = await api('tadm').patch(`/api/v1/systems/${SYS.code}`, { headers: { ...idem(), 'if-match': tag }, data: { schema } });
    expect(r.status(), `스키마 ${schema} — ${await r.text()}`).toBe(200);
  };
  await setSchema(NEW);
  try {
    // 작업본(v3)은 지금 스키마
    let p = await openDdl('tmod', `area=${area}&src=work`);
    expect(await sqlOf(p), '작업본 = 지금 스키마').toMatch(new RegExp(`CREATE TABLE ${NEW}\\.${n.T7}\\b`));
    // 완료 문서 v2 사본 — 공식(확정본) · 제출 당시 스키마
    p = await openDdl('tmod', `area=${area}&snap=${dX2}`);
    await expect(p.locator('#vbadge')).toContainText('확정본');
    await expect(p.locator('#basis option:checked')).toContainText(/v2 확정본 \(공식\)/);
    let sql = await sqlOf(p);
    // 스키마 단언은 soft — 실패해도(실패로 남음) 아래 ALTER · 링크 · 기준 선택도 판정한다
    expect.soft(sql, '사본 = 제출 당시 스키마').toMatch(new RegExp(`CREATE TABLE ${SYS.schema}\\.${n.T4}\\b`));
    expect.soft(sql, '지금 스키마를 쓰지 않음').not.toContain(`${NEW}.`);
    expect(sql, 'v3 작업본 테이블 없음').not.toContain(n.T7);
    // ALTER — 그 사본 직전 버전 확정본(v1)과 비교: v2에서 더한 테이블만 CREATE
    await p.locator('#preset').selectOption('alter');
    await expect.poll(async () => (await screenSql(p))[0] ?? '', { message: '머리 줄 = 변경분(ALTER)' }).toContain('변경분');
    await expect(p.locator('#sql')).not.toHaveAttribute('aria-busy', 'true');
    sql = await sqlOf(p);
    expect(sql, 'v2에서 더한 테이블은 CREATE').toMatch(createRe(n.T4));
    for (const t of [n.T1, n.T2, n.T3]) expect(sql, `v1에 있던 ${t}는 다시 만들지 않음(직전 확정본 v1과 비교)`).not.toMatch(createRe(t));
    expect.soft(sql, 'ALTER도 제출 당시 스키마').not.toContain(`${NEW}.`);
    // 경로 영역 링크 · 기준 선택 — &snap= 유지
    for (const l of ['모델', 'DDL', '산출물']) await expect(navLink(p, l), `${l} 링크 &snap=`).toHaveAttribute('href', new RegExp(`snap=${dX2}`));
    const opt = p.locator('#basis option', { hasText: dX1 });
    await expect(opt, `기준 선택에 v1 확정본(${dX1})`).toHaveCount(1);
    await p.locator('#basis').selectOption({ label: (await opt.textContent()) ?? '' });
    await expect(p).toHaveURL(new RegExp(`[?&]snap=${dX1}(?:&|$)`));
    await expect(p.locator('#sql')).not.toHaveAttribute('aria-busy', 'true');
    await expect.poll(() => sqlOf(p)).not.toContain(n.T4);
    for (const l of ['모델', 'DDL', '산출물']) await expect(navLink(p, l)).toHaveAttribute('href', new RegExp(`snap=${dX1}`));
  } finally {
    await setSchema(SYS.schema);
  }
});

test('[BH-ddl-023] 내려받기 .sql — 진행 표시 · <스키마>_<영역>_v1.sql · BOM · 출처 주석 · 실제 줄 수 = 토스트 = 감사 로그 · 감사 ‘<시스템> · N줄 · 결재 · 스냅숏’', async () => {
  test.setTimeout(300_000);
  const { areaA, dA1 } = await sharedAreas();
  const p = await openDdl('tmod', `area=${areaA}&snap=${dA1}`);
  await expect(p.locator('#dl')).not.toHaveAttribute('aria-disabled', 'true');
  // 진행 표시 — 응답만 늦춘다(내용은 서버 그대로)
  let release: () => void = () => undefined;
  const gate = new Promise<void>((ok) => (release = ok));
  await p.route('**/ddl/download', async (route) => {
    await gate;
    await route.continue();
  });
  const dlP = p.waitForEvent('download', { timeout: 60_000 });
  await p.locator('#dl').click();
  await expect(p.locator('#dl'), '내려받는 동안 진행 표시').toHaveAttribute('aria-busy', 'true');
  release();
  const dl = await dlP;
  await p.unroute('**/ddl/download');
  await expect(p.locator('#dl')).not.toHaveAttribute('aria-busy', 'true');
  const name = dl.suggestedFilename();
  expect(name, '파일 이름 <스키마>_<영역>_v1.sql').toMatch(new RegExp(`^${SYS.schema}_.+_v1\\.sql$`));
  const buf = readFileSync(await dl.path());
  expect([...buf.subarray(0, 3)], 'UTF-8 BOM').toEqual([0xef, 0xbb, 0xbf]);
  const text = buf.subarray(3).toString('utf8');
  const lines = text.replace(/\r?\n$/, '').split(/\r?\n/);
  const head = lines.filter((l) => l.startsWith('--')).join('\n');
  expect(head, '머리 주석에 결재 문서 ID').toContain(dA1);
  const n = lines.length;
  await expect(p.locator('#toasts')).toContainText(`${name}을(를) 내려받았습니다 — ${n}줄 · UTF-8 · 감사 로그에 기록`);
  const ev = await json<{ items: unknown[] }>(await api('tda').get(`/api/v1/audit/events?q=${encodeURIComponent(dA1)}`));
  const row = ev.items.map((x) => JSON.stringify(x)).find((s) => s.includes('내려받기 — DDL'));
  expect(row, `감사 로그 ‘내려받기 — DDL’(${dA1}) — ${JSON.stringify(ev.items).slice(0, 400)}`).toBeTruthy();
  expect(row, '감사 ‘<시스템> · N줄 · 결재 <문서> · 스냅숏’ — N = 파일 실제 줄 수').toContain(`${sysName} · ${n}줄 · 결재 ${dA1} · 스냅숏 `);
  const hash = /스냅숏 ([^\s"·]+)/.exec(row!)?.[1];
  expect(hash, '감사 로그 스냅숏 해시').toBeTruthy();
  expect(head, '머리 주석의 스냅숏 해시 = 감사 로그 해시').toContain(hash!);
});

test('[BH-ddl-035] 결재 중 제출 사본을 신청자 · 결재 담당자가 열 때 — 검토용 띠 + [v1 확정본으로 보기] · 내려받기 가능 · 파일 이름 _REVIEW', async () => {
  test.setTimeout(300_000);
  const { areaA, dA2 } = await sharedAreas();
  for (const id of ['tmod', 'tda'] as const) {
    const p = await openDdl(id, `area=${areaA}&snap=${dA2}`);
    await expect(p.locator('#src-banner'), `${id} 검토용 띠`).toContainText(`검토용 — 결재 중인 제출 사본(${dA2}). 신청자와 결재 담당자만 보고 내려받을 수 있습니다. 승인되면 이 사본이 확정본(공식)이 됩니다.`);
    await expect(p.locator('#src-banner').getByRole('link', { name: 'v1 확정본으로 보기' })).toBeVisible();
    expect(await sqlOf(p), '제출 사본(v2)에 더한 테이블').toContain(N('G15A').T4);
  }
  const p = await openDdl('tmod', `area=${areaA}&snap=${dA2}`);
  await expect(p.locator('#dl')).not.toHaveAttribute('aria-disabled', 'true');
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 30_000 }), p.locator('#dl').click()]);
  expect(dl.suggestedFilename()).toMatch(/^ERP_.+_v2_REVIEW\.sql$/);
});

test('[BH-ddl-004][BH-ddl-005] 제출본을 볼 수 없는 사용자(tview) — 기본 = 확정본 · 기준에 제출 사본 없음 · 확정본 없으면 빈 모델 + 배지 / ?snap=<결재 중> 열람 제한', async () => {
  test.setTimeout(300_000);
  const { areaA, dA2, areaB, dB } = await sharedAreas();
  const n = N('G15A');
  let p = await openDdl('tview', `area=${areaA}`);
  await expect(p.locator('#basis option:checked')).toContainText('v1 확정본');
  const opts = await p.locator('#basis option').allTextContents();
  expect(opts.filter((o) => o.includes('제출 사본') || o.includes(dA2)), `기준 선택지 ${opts.join(' | ')}`).toEqual([]);
  const sql = await sqlOf(p);
  expect(sql).toMatch(createRe(n.T1));
  expect(sql, '결재 중 v2 테이블 없음').not.toContain(n.T4);
  p = await openDdl('tview', `area=${areaB}`, false);
  await expect(p.locator('#vbadge')).toHaveText('v1 결재 중 · 열람 제한');
  expect(await sqlOf(p), '빈 모델').not.toMatch(/CREATE TABLE/);
  const optsB = await p.locator('#basis option').allTextContents();
  expect(optsB.filter((o) => o.includes('제출 사본') || o.includes(dB))).toEqual([]);
  p = await openDdl('tview', `area=${areaA}&snap=${dA2}`, false);
  await expect(p.locator('#vbadge')).toHaveText(`${dA2} 결재 중 · 열람 제한`);
  await expect(p.locator('#src-banner')).toContainText(`${dA2} 결재 중 · 열람 제한. 결재 중인 제출본은 신청자와 결재 담당자만 볼 수 있습니다.`);
  await expect(p.locator('#src-banner').getByRole('link', { name: 'v1 확정본으로 보기' })).toBeVisible();
  await expect(p.locator('#toasts')).toContainText('결재 중인 제출본은 신청자와 결재 담당자만 볼 수 있습니다');
  expect(await sqlOf(p), '빈 모델').not.toMatch(/CREATE TABLE/);
  await expect(p.locator('#dl')).toHaveAttribute('aria-disabled', 'true');
  expect(await reasonOf(p, '#dl')).toContain('결재 중인 제출 사본은 신청자와 결재 담당자만 내려받을 수 있습니다');
});

test('[BH-ddl-039][BH-ddl-038] 연 뒤 사본이 회수되면 내려받지 않고 지금 상태로 다시 열기 · 회수 사본은 미리보기만', async () => {
  test.setTimeout(300_000);
  const area = await importNew('G15회수', oneTable(N('G15W').T1, '회수영역'));
  const doc = await submit(area, 'G6B15 W v1', 1);
  const p = await openDdl('tmod', `area=${area}&snap=${doc}`);
  await expect(p.locator('#src-banner')).toContainText('검토용 — 결재 중인 제출 사본');
  await expect(p.locator('#dl')).not.toHaveAttribute('aria-disabled', 'true');
  await withdraw(doc);
  let downloaded = false;
  p.once('download', () => (downloaded = true));
  await p.locator('#dl').click();
  await expect(p.locator('#toasts')).toContainText(`${doc}의 상태가 바뀌어(회수됨) 내려받지 않았습니다 — 지금 상태로 다시 열었습니다`);
  await expect(p.locator('#src-banner')).toContainText(`회수됨 제출 사본(${doc}) — 공식 DDL이 아닙니다. 미리보기만 할 수 있습니다.`);
  await expect(p.locator('#dl')).toHaveAttribute('aria-disabled', 'true');
  expect(await reasonOf(p, '#dl')).toContain('반려 · 회수된 제출 사본은 내려받을 수 없습니다 — 미리보기만');
  expect(downloaded, '내려받지 않음').toBe(false);
});

test('[BH-ddl-038] ?snap=<반려 문서> — 볼 수 있는 사람(신청자): 반려 띠 · 내려받기 흐리게 / 볼 수 없는 사람(tview): 열람 제한', async () => {
  test.setTimeout(300_000);
  const t = N('G15J').T1;
  const area = await importNew('G15반려', oneTable(t, '반려영역'));
  const doc = await submit(area, 'G6B15 J v1', 1);
  const r = await api('tda').post(`/api/v1/approvals/${doc}/reject`, { headers: { ...W, 'If-Match': String(await docRev('tda', doc)) }, data: { why: 'G6B15 반려' } });
  expect(r.status(), `반려 — ${await r.text()}`).toBe(200);
  let p = await openDdl('tmod', `area=${area}&snap=${doc}`);
  await expect(p.locator('#src-banner')).toContainText(`반려됨 제출 사본(${doc}) — 공식 DDL이 아닙니다. 미리보기만 할 수 있습니다.`);
  expect(await sqlOf(p), '그 사본 미리보기').toContain(t);
  await expect(p.locator('#dl')).toHaveAttribute('aria-disabled', 'true');
  expect(await reasonOf(p, '#dl')).toContain('반려 · 회수된 제출 사본은 내려받을 수 없습니다 — 미리보기만');
  p = await openDdl('tview', `area=${area}&snap=${doc}`, false);
  await expect(p.locator('#vbadge')).toHaveText(`${doc} 반려됨 · 열람 제한`);
  await expect(p.locator('#src-banner')).toContainText('제출 사본은 그 결재 문서를 볼 수 있는 사람만 볼 수 있습니다');
  await expect(p.locator('#toasts')).toContainText('제출 사본은 그 결재 문서를 볼 수 있는 사람만 볼 수 있습니다');
  expect(await sqlOf(p)).not.toContain(t);
  await expect(p.locator('#dl')).toHaveAttribute('aria-disabled', 'true');
  expect(await reasonOf(p, '#dl')).toContain('그 결재 문서를 볼 수 있는 사람만 내려받을 수 있습니다');
});

test('[BH-ddl-043] 작업본 DDL — 지운 엔터티 · 관계(제자리 지움)는 나오지 않음 · 남은 관계의 ON DELETE CASCADE · SET NULL은 그대로', async () => {
  test.setTimeout(300_000);
  const n = N('G15D');
  const area = await importNew('G15지움', [...t1Rows('G15D'), ...t2Rows('G15D'), ...deptChild(n.T5, '임시'), ...deptChild(n.T6, '배치')]);
  // 관계 셋 — T1 → T2(CASCADE) · T1 → T6(SET NULL) · T1 → T5. 그다음 T5를 지운다(T1 → T5 관계도 같은 묶음으로 지움)
  await editDoc(area, 1, '관계 만들기', (work, e) => {
    for (const t of [n.T1, n.T2, n.T5, n.T6]) expect(e[t]?.attrs.DEPT_CD, `${t}.DEPT_CD`).toBeTruthy();
    const fk = (t: string) => [{ child: e[t]!.attrs.DEPT_CD!, parent: e[n.T1]!.attrs.DEPT_CD! }];
    addRelation(work, { from: e[n.T1]!.id, to: e[n.T2]!.id, kind: 'nonid', name: 'G15 부서-직원', onDelete: 'cascade', fk: fk(n.T2) });
    addRelation(work, { from: e[n.T1]!.id, to: e[n.T6]!.id, kind: 'nonid', name: 'G15 부서-배치', onDelete: 'setnull', opt: 'may', fk: fk(n.T6) });
    addRelation(work, { from: e[n.T1]!.id, to: e[n.T5]!.id, kind: 'nonid', name: 'G15 부서-임시', fk: fk(n.T5) });
  });
  let p = await openDdl('tmod', `area=${area}`);
  await expect.poll(async () => (await sqlOf(p)).split('\n').filter((l) => l.includes('REFERENCES')).length, { message: '지우기 전 FK 셋' }).toBe(3);
  await editDoc(area, 1, 'T5 지우기', (work, e) => {
    const r = deleteEntity(work, e[n.T5]!.id, { by: 'tmod' });
    expect(r.ok && r.relations.length, 'T5와 그 관계를 지움').toBe(1);
  });
  p = await openDdl('tmod', `area=${area}`);
  await expect.poll(() => sqlOf(p)).not.toContain(n.T5);
  const stmts = (await sqlOf(p)).split(';').filter((s) => s.includes('REFERENCES'));
  expect(stmts.length, `지운 관계(T1 → T5) FK 없음 · 남은 FK 둘 — ${stmts.join(' / ')}`).toBe(2);
  const of = (t: string) => stmts.find((s) => new RegExp(`\\b${t}\\b`).test(s.split('REFERENCES')[0] ?? '')) ?? '';
  expect(of(n.T2), 'T2 FK — ON DELETE CASCADE 그대로').toContain('ON DELETE CASCADE');
  expect(of(n.T6), 'T6 FK — ON DELETE SET NULL 그대로').toContain('ON DELETE SET NULL');
});

test('[BH-ddl-045] 변경분 DDL — 지운 항목을 다시 가져오기로 되살리면(원래 id) 재추가 경고 없음 · id가 다르고 물리명만 같으면 ‘-- 재추가’ + 게이트 경고', async () => {
  test.setTimeout(420_000);
  const n = N('G15R');
  const area = await importNew('G15되살림', rows3('G15R'));
  await confirm(area, 'G6B15 R v1', 6);
  await nextVer(area, 1);
  // v1 확정본에 있던 T2 · T3을 공동 편집으로 지운다(제자리 지움)
  await editDoc(area, 2, 'T2 · T3 지우기', (work, e) => {
    expect(deleteEntity(work, e[n.T2]!.id, { by: 'tmod' }).ok).toBe(true);
    expect(deleteEntity(work, e[n.T3]!.id, { by: 'tmod' }).ok).toBe(true);
  });
  // 서버 저장본에 지움이 반영될 때까지(작업본 DDL API) — 가져오기 계획이 저장본을 읽는다
  await expect.poll(async () => {
    const d = await json<{ sql: string }>(await api('tmod').get(`/api/v1/areas/${area}/ddl?basis=work`));
    return createRe(n.T2).test(d.sql) || createRe(n.T3).test(d.sql);
  }, { timeout: 60_000, message: '저장본에서 T2 · T3 지움' }).toBe(false);
  // 다시 가져오기 — T2는 되살리기(기본), T3은 ‘새로 추가’
  const b = await upload([...t2Rows('G15R'), ...t3Rows('G15R')], { areaId: area }, 'G15R3');
  const plan = await json<Plan>(await api('tmod').get(`/api/v1/model-imports/${b}/plan`));
  const byPhys = Object.fromEntries(plan.plan.tables.map((t) => [t.phys, t]));
  expect([n.T2, n.T3].map((t) => byPhys[t]?.action), `계획 ${JSON.stringify(plan.plan.tables)}`).toEqual(['revive', 'revive']);
  const ch = await api('tmod').put(`/api/v1/model-imports/${b}/choices`, {
    headers: { ...W, 'if-match': String((await batchOf('tmod', b)).rev) },
    data: { choices: { skipBlocked: false, asReference: [], revive: { [n.T3]: 'new' } } },
  });
  expect(ch.status(), `선택 — ${await ch.text()}`).toBe(200);
  const plan2 = await json<Plan & { commitGate?: string }>(await api('tmod').get(`/api/v1/model-imports/${b}/plan`));
  expect(plan2.commitGate ?? 'ok', `선택 뒤 계획 — ${JSON.stringify(plan2).slice(0, 1500)}`).toBe('ok');
  await commit(b);
  const p = await openDdl('tmod', `area=${area}&src=work`);
  await p.locator('#preset').selectOption('alter');
  await expect(p.locator('#sql')).not.toHaveAttribute('aria-busy', 'true');
  await expect.poll(() => sqlOf(p), { message: '변경분(ALTER) 미리보기 — ‘-- 재추가’' }).toContain('-- 재추가');
  const sql = await sqlOf(p);
  expect(sql, 'T2 DROP 없음').not.toMatch(new RegExp(`DROP TABLE[^\\n]*${n.T2}`));
  expect(sql, 'T2 CREATE 없음').not.toMatch(createRe(n.T2));
  expect(sql.split('\n').filter((l) => l.includes(n.T2) && l.includes('재추가')), 'T2 재추가 주석 없음').toEqual([]);
  expect(sql.split('\n').some((l, i, a) => l.includes('-- 재추가') && [l, a[i + 1] ?? '', a[i - 1] ?? ''].some((x) => x.includes(n.T3))), `T3 근처 ‘-- 재추가’ — ${sql.slice(0, 1500)}`).toBe(true);
  // 게이트 경고 — 목업 ddl.html 271줄 ‘<엔터티>: 같은 테이블명으로 다시 추가됨 — 운영 데이터 확인 필요’
  const reRow = p.locator('#gb-body tbody tr', { hasText: '같은 테이블명으로 다시 추가됨 — 운영 데이터 확인 필요' });
  await expect(reRow).toHaveCount(1);
  await expect(reRow).toContainText('공통코드');
  await expect(reRow.locator('.badge')).toHaveText('경고');
  await expect(p.locator('#gb-body tbody tr', { hasText: '직원' }).filter({ hasText: '다시 추가됨' }), 'T2(되살림)는 재추가 경고 없음').toHaveCount(0);
});

test('[BH-login-018] ?expired=1&from=<모델 화면>으로 로그인 — 서버가 받지 못한 편집(브라우저 보관)을 원래 화면에서 되살려 이어서 작업', async ({ browser }) => {
  test.setTimeout(300_000);
  const area = await importNew('G15복귀', oneTable(N('G15L').T1, '복귀영역'));
  const ctx = await browser.newContext({ baseURL: BASE, viewport: VIEW });
  try {
    const r = await ctx.request.post('/api/v1/auth/login', { headers: W, data: { id: 'tmod', password: testPassword() } });
    expect(r.status()).toBe(200);
    const p = await ctx.newPage();
    // 공동 편집 연결을 가운데서 잡는다 — cut이면 끊고 새 연결도 받지 않는다(서버는 그대로)
    let cut = false;
    const live: WebSocketRoute[] = [];
    await p.routeWebSocket(/\/collab/, (ws) => {
      if (cut) {
        void ws.close();
        return;
      }
      ws.connectToServer();
      live.push(ws);
    });
    const from = `/model?area=${area}`;
    await p.goto(from);
    await expect(p.locator('#ver')).toHaveText(/^v1 · 작업 중/, { timeout: 30_000 }); // 배지 = ‘v<n> · <작성 상태>’(목업 model.html 332 · FB-3 G6F12c)
    const tool = p.locator('[role=toolbar][aria-label="캔버스 도구"] button[data-edit][title^="메모"]');
    await expect(tool).toBeVisible({ timeout: 30_000 });
    await expect(p.locator('#savest')).toContainText('저장됨', { timeout: 30_000 });
    const memos = () => p.locator('.memo textarea').evaluateAll((xs) => xs.map((x) => (x as HTMLTextAreaElement).value));
    const addMemo = async (text: string, x: number) => {
      await tool.click();
      await p.locator('#cv').click({ position: { x, y: 300 } });
      const ta = p.locator('.memo textarea').last();
      await ta.fill(text);
      await ta.press('Escape');
      await expect.poll(memos).toContain(text);
    };
    // 연결 끊김 → 편집 — 서버는 이 편집을 받지 못한다
    cut = true;
    for (const ws of live.splice(0)) await ws.close();
    const memo = `G6B15 보관 편집 ${Date.now()}`;
    await addMemo(memo, 300);
    // 브라우저 보관(IndexedDB neodb-recover)에 사본이 생길 때까지 — DB가 이미 있을 때만 연다(없는 DB를 만들지 않게)
    await expect.poll(() => p.evaluate(async () => {
      const dbs = await indexedDB.databases();
      if (!dbs.some((d) => d.name === 'neodb-recover')) return 0;
      return new Promise<number>((ok) => {
        const req = indexedDB.open('neodb-recover');
        req.onerror = () => ok(-1);
        req.onsuccess = () => {
          const db = req.result;
          const names = [...db.objectStoreNames];
          if (!names.length) { db.close(); ok(0); return; }
          const tx = db.transaction(names, 'readonly');
          let n = 0, left = names.length;
          for (const s of names) {
            const c = tx.objectStore(s).count();
            c.onsuccess = () => { n += c.result; if (--left === 0) { db.close(); ok(n); } };
          }
        };
      });
    }), { timeout: 30_000, message: '브라우저 보관 사본' }).toBeGreaterThan(0);
    expect(await serverMemos(ctx, area, 1), '만료 전 서버는 이 편집을 받지 않았다').not.toContain(memo);
    // 세션 만료 → 로그인 화면(?expired=1&from=…) → 다시 로그인(이제 연결 허용)
    await ctx.clearCookies();
    await p.goto(`/login?from=${encodeURIComponent(from)}&expired=1`);
    await expect(p.getByRole('heading', { level: 1, name: '로그인' })).toBeVisible();
    cut = false;
    await p.getByLabel('ID', { exact: true }).fill('tmod');
    await p.getByLabel('비밀번호', { exact: true }).evaluate((input: HTMLInputElement, v) => {
      input.value = v;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, testPassword());
    await p.getByRole('button', { name: '로그인', exact: true }).click();
    await expect(p).toHaveURL(new RegExp(`/model\\?area=${area}$`), { timeout: 30_000 });
    await expect(p.locator('#ver')).toHaveText(/^v1 · 작업 중/, { timeout: 30_000 }); // 목업 model.html 332
    // 보관한 편집 — 복구 띠 [적용]으로 되살려 서버에 저장
    await expect(p.locator('#ban-rec'), '보관한 편집 복구 띠').toBeVisible({ timeout: 30_000 });
    await p.locator('#rec-apply').click();
    // 실행 직전 대조로 비교 창이 열리면(목업 WR-05) 모두 골라 [적용]
    const ok = p.locator('#rc-ok');
    if (await ok.waitFor({ state: 'visible', timeout: 5_000 }).then(() => true, () => false)) {
      const boxes = p.locator('#rc-rows tbody input[type=checkbox]:not([disabled])');
      for (const b of await boxes.all()) if (!(await b.isChecked())) await b.click();
      const dlgText = ((await p.locator('[role=dialog]').innerText().catch(() => '')) ?? '').replace(/\s+/g, ' ').slice(0, 600);
      await expect(ok, `비교 창 — ${dlgText}`).not.toHaveAttribute('aria-disabled', 'true');
      await ok.click();
    }
    // 진단 문구 — 창 · 띠가 없을 수 있다(적용 뒤 띠는 사라짐): 기다리지 않고 1초만 본다(없는 요소를 무한히 기다려 시험이 5분 시간 초과로 멈추던 원인)
    const seen = async () => `창 ‘${((await p.locator('[role=dialog]').innerText({ timeout: 1_000 }).catch(() => '')) ?? '').replace(/\s+/g, ' ').slice(0, 500)}’ · 띠 ‘${(await p.locator('#ban-rec').textContent({ timeout: 1_000 }).catch(() => '')) ?? ''}’ · 알림 ‘${(await p.locator('#toasts').textContent({ timeout: 1_000 }).catch(() => '')) ?? ''}’ · 저장 ‘${(await p.locator('#savest').textContent({ timeout: 1_000 }).catch(() => '')) ?? ''}’`;
    // 서버 저장 폴링을 바로 시작하고, 실패할 때만 진단(창 · 띠)을 모아 덧붙인다(TPG6F36-04 — 고정 대기 없음)
    try {
      await expect.poll(() => serverMemos(ctx, area, 1), { timeout: 30_000, message: '되살린 편집이 서버에' }).toContain(memo);
    } catch (err) {
      throw new Error(`${(err as Error).message}\n진단 — ${await seen()}`, { cause: err });
    }
    await expect.poll(memos).toContain(memo);
    // 이어서 작업 — 새 편집도 서버에 저장
    const memo2 = `G6B15 이어서 ${Date.now()}`;
    await addMemo(memo2, 700);
    await expect.poll(() => serverMemos(ctx, area, 1), { timeout: 30_000, message: '이어서 한 편집이 서버에' }).toContain(memo2);
  } finally {
    await ctx.close();
  }
});
