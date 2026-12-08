// S-20 가져오기 → 지우기(가져오기 취소) → 다시 가져오기(되살리기) → 원복 — 반복 작업 흐름 W-1 ~ W-5를 실제 서버(API · worker · collab)로(T-P2-707, 역할 시나리오 QA)
// 기대 근거(구현에서 베끼지 않음):
// - docs/ux/02-flows.md §5.6.4 되돌리기 원칙(487 ~ 519줄): 원칙 1 작업 중에는 막지 않는다 · 원칙 2 되돌리기는 앞으로 가는 변경 · 원칙 4 안정 id(생성 · 가져오기 · 되살리기 ·
//   다시 가져오기 모두 같은 id, 되살린 테이블은 DDL에서 DROP/CREATE가 아니라 ALTER) · 표 ‘가져오기 취소(W-1) — 그 묶음이 만든 항목만, 확정 신청 전 언제든 · 다른 편집 뒤에도’.
// - docs/ux/26-erd-excel-import.md §8-1(178 ~ 191줄 — 묶음 하나 단위 · 살아 있는 것만 제자리 지움 · 기존 부모에 이은 관계 함께 · 실행 직전 다시 비교 · 상태 ‘취소됨’ ·
//   감사 ‘모델 엑셀 가져오기 취소’) · §8-2(193 ~ 204줄 — 살아 있음 → 건너뜀 + 파일과 다른 점, 지운 항목 → 같은 엔터티 id로 되살려 파일 값으로 · 속성은 물리명 짝 원래 id ·
//   새 속성만 새 id · 같은 부모 · 자식 · FK 짝의 지운 관계 id 되살림).
// - 목업 docs/ux/mockups/import-excel.html: 되살리기 라디오(513 ~ 521줄) · 건너뜀 배지 · 파일과 다른 점(462 ~ 466줄) · 완료 화면 [가져오기 취소](659 ~ 660 · 674줄) ·
//   이력(700 ~ 712줄 — 역할 없으면 취소 버튼 없음(683줄 R-17)) · ‘다시 가져온 테이블은 더 나중 묶음(imp)에 속한다’(699줄) · 역할 없음 안내(412줄).
// - 동작 목록 import-excel.json BH-075 · 076 · 077 · 093 · 094 · 096 · 097 · 021, ddl.json BH-ddl-032.
// - 계약 model-imports.openapi.json(modelImportsUpload · GetPlan · UpdateChoices · Commit · ListByArea · Undo — If-Match · Idempotency-Key, 실행 직전 다시 비교해 바뀌면
//   409 IMPORT_PLAN_CHANGED). 작업본(edit 버전) 스냅샷 API는 404(작업본은 WS /collab) — 엔터티 · 속성 · 관계 id는 collab 문서(@neodb/model-doc 모양)를 읽어 대조한다.
// - 권한 packages/rules PERMS: model.edit(modeler · biz, 담당 시스템) · area.create · model.view. 계정 tmod(외주 ERP) · tmodin(내부 ERP) · tview(역할 없음) · taud(감리 ERP).
// 준비: tadm이 API로 시스템 ERP · SCM과 SCM 영역 하나를 만든다(D-043). 모델 내용은 엑셀 가져오기로만(DB 직접 삽입 없음). worker · collab은 이 파일이 띄우고 끝에 끈다.
//   collab은 API가 시작 때 받은 COLLAB_RPC_URL · COLLAB_RPC_SECRET_FILE(playwright.config applyCollabEnv — T-P2-G6E)과 같은 고정 포트로 띄운다
//   (407 startCollab은 포트 0 · 임의 비밀이라 API와 이어지지 않는다 — s25와 같은 방식, collab-server.ts는 407 몫이라 고치지 않음).
// 배정 단계로 미룬 칸(시험을 만들지 않음 — 보고 목록): 모델 화면 지우기 · [지운 항목] · [되살리기](BH-model-512 ~ 515) · 모델 머리 띠 가져오기 취소 · 취소 창(BH-model-517 · 518 — F-590) ·
//   ‘가져온 뒤 고친 항목’ alsoRemove · 작업본 기록 시점 비교 · 선택 되돌리기(BH-model-519 ~ 523) · 확정본 기준 ALTER DDL · 결재 중 가져오기 취소 흐리게(602 · 603w 뒤).
// 판정 방식: 뒤 단계가 앞 단계 결과를 쓰므로 차례로(serial). 흐름에 꼭 필요한 값은 그 자리에서 단언하고, 사양과 다른 점은 noteGap으로 모아 파일 끝 시험이 판정한다(s13 · s15 방식).
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { expect, test, type APIRequestContext, type APIResponse, type Browser, type BrowserContext, type Page } from '@playwright/test';
import * as Y from 'yjs';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { entitiesMap, relationsMap, transactAtomic } from '../../packages/model-doc/src/index';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { XLSX_MIME, defXlsx, type DefRow } from '../fixtures/model-def-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { CollabClient, sidOf, stopCollab, waitUntil, type CollabHandle } from './collab-server';
import { auditRows, loginWith, noteGap, testPassword } from './support';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test.describe.configure({ mode: 'serial' });

// afterAll은 등록 순서대로 돈다 — collab · worker 종료를 DB 복원(resetScenarioBeforeAll)보다 먼저 등록한다(TP2407-01)
let collab: CollabHandle | null = null;
let worker: ChildProcess | null = null;
const contexts: BrowserContext[] = [];
test.afterAll('collab · worker 끄기 · 컨텍스트 닫기', async () => {
  stopImportWorker(worker);
  worker = null;
  const h = collab;
  collab = null;
  await stopCollab(h);
  for (const c of contexts) await c.close().catch(() => undefined);
});

resetScenarioBeforeAll();

const ROOT = resolve(__dirname, '../..');
const ENV = parseEnv(readFileSync(resolve(ROOT, '.env'), 'utf8'));
const BASE = `http://localhost:${process.env.WEB_PORT || ENV.WEB_PORT || 5173}`;
const VIEW = { width: 1920, height: 1080 };
const SHOT_DIR = resolve(ROOT, 'test-results/s20');

// ── collab(고정 포트 — API의 COLLAB_RPC_URL과 같은 값) ──
function collabEnvProblem(): string | null {
  const url = process.env.COLLAB_RPC_URL, file = process.env.COLLAB_RPC_SECRET_FILE, ws = process.env.COLLAB_PORT;
  if (!url || !file || !ws) return '환경: collab RPC 미설정 — COLLAB_PORT · COLLAB_RPC_URL · COLLAB_RPC_SECRET_FILE(playwright.config applyCollabEnv)';
  const u = new URL(url);
  if (!['127.0.0.1', 'localhost'].includes(u.hostname) || !u.port) return `환경: COLLAB_RPC_URL은 이 컴퓨터의 고정 포트여야 합니다(${u.host})`;
  if (relative(resolve(ROOT, 'test-results'), resolve(file)).startsWith('..')) return '환경: COLLAB_RPC_SECRET_FILE은 test-results/ 아래여야 합니다';
  return null;
}
async function startFixedCollab(): Promise<CollabHandle> {
  const win = process.platform === 'win32';
  execFileSync(win ? 'npx.cmd' : 'npx', ['tsc', '-b', 'apps/collab'], { cwd: ROOT, stdio: 'ignore', shell: win });
  const secretFile = resolve(process.env.COLLAB_RPC_SECRET_FILE!);
  // API가 이미 같은 파일을 읽으므로 있으면 그대로 쓴다(값은 출력하지 않음)
  if (!existsSync(secretFile)) {
    mkdirSync(resolve(secretFile, '..'), { recursive: true });
    writeFileSync(secretFile, `${randomBytes(24).toString('hex')}\n`, { mode: 0o600 });
  }
  const proc = spawn(process.execPath, ['--env-file-if-exists=.env', 'apps/collab/dist/main.js'], {
    cwd: ROOT,
    env: { ...process.env, COLLAB_HOST: '127.0.0.1', COLLAB_PORT: process.env.COLLAB_PORT!, COLLAB_RPC_PORT: new URL(process.env.COLLAB_RPC_URL!).port, COLLAB_RPC_SECRET_FILE: secretFile },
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
    await stopCollab({ proc, port: 0, url: '', secretFile: resolve(SHOT_DIR, 'none') });
    throw e;
  }
  // stopCollab은 secretFile을 지운다 — API가 쓰는 비밀 파일을 지우지 않게 가짜 경로를 넘긴다
  const port = Number(process.env.COLLAB_PORT);
  return { proc, port, url: `ws://127.0.0.1:${port}`, secretFile: resolve(SHOT_DIR, 'collab-secret-placeholder') };
}

// ── 계정 ──
type Id = 'tadm' | 'tmod' | 'tmodin' | 'tview' | 'taud';
const acct = (id: Id) => {
  const a = TEST_ACCOUNTS.find((x) => x.id === id);
  if (!a) throw new Error(`시험 계정 없음: ${id}`);
  return a;
};
const P = {} as Record<Id, Page>;
const api = (id: Id): APIRequestContext => P[id].context().request;
const W = { origin: BASE };
let keyN = 0;
const idem = () => ({ ...W, 'idempotency-key': `s20-${Date.now()}-${keyN++}` });
const json = async <T>(r: APIResponse, status = 200): Promise<T> => {
  expect(r.status(), `${new URL(r.url()).pathname} — ${(await r.text()).slice(0, 300)}`).toBe(status);
  return (await r.json()) as T;
};
const errOf = async (r: APIResponse) => {
  const t = await r.text();
  const b = JSON.parse(t || '{}') as { code?: string; detail?: { perm?: string } };
  return { status: r.status(), code: b.code, perm: b.detail?.perm, raw: t.slice(0, 200) };
};

const gaps: string[] = [];
const gap = (label: string, check: () => Promise<unknown>) => noteGap(gaps, label, check);
const notes: string[] = [];
const note = (s: string) => {
  notes.push(s);
  test.info().annotations.push({ type: '관찰', description: s });
};
async function shot(id: Id, name: string): Promise<void> {
  await P[id].screenshot({ path: resolve(SHOT_DIR, `${name}-${id}.png`), fullPage: false }).catch(() => undefined);
}

// ── 시험 데이터(엑셀) ──
const ERP = { code: 'ERP', name: '통합ERP' };
const SCM = { code: 'SCM', name: '공급망' };
const AREA = 'S20';
const T1 = 'S20_DEPT_M', T2 = 'S20_EMP_M', T3 = 'S20_PRJ_M', T4 = 'S20_ASGN_M', T5 = 'S20_CAL_M', T6 = 'S20_LOC_M';
const NONSTD = 'QZX_WK_FLG'; // 표준 사전에 없는 컬럼(원칙 1 — 경고가 있어도 막지 않음)
const col = (t: string, tl: string, c: string, cl: string, type: string, o: DefRow = {}): DefRow => ({ table_name: t, table_logical_name: tl, column_name: c, column_logical_name: cl, data_type: type, ...o });
const rowsT1 = (extra = false): DefRow[] => [
  col(T1, 'S20부서', 'DEPT_CD', '부서코드', 'VARCHAR2', { length: '10', pk_yn: 'Y', required: 'Y' }),
  col(T1, 'S20부서', 'DEPT_NM', '부서명', 'VARCHAR2', { length: '100' }),
  ...(extra ? [col(T1, 'S20부서', 'DEPT_TEL', '부서전화번호', 'VARCHAR2', { length: '20' })] : []),
];
const rowsT2: DefRow[] = [
  col(T2, 'S20사원', 'EMP_NO', '사원번호', 'VARCHAR2', { length: '10', pk_yn: 'Y', required: 'Y' }),
  col(T2, 'S20사원', 'EMP_NM', '사원명', 'VARCHAR2', { length: '100' }),
  col(T2, 'S20사원', NONSTD, '큐작업플래그', 'VARCHAR2', { length: '1' }),
  col(T2, 'S20사원', 'DEPT_CD', '부서코드', 'VARCHAR2', { length: '10', fk_ref_table: T1, fk_ref_column: 'DEPT_CD' }),
];
const rowsT3 = (extra = false): DefRow[] => [
  col(T3, 'S20과제', 'PRJ_CD', '과제코드', 'VARCHAR2', { length: '10', pk_yn: 'Y', required: 'Y' }),
  col(T3, 'S20과제', 'PRJ_NM', '과제명', 'VARCHAR2', { length: '100' }),
  ...(extra ? [col(T3, 'S20과제', 'PRJ_DESC', '과제설명', 'VARCHAR2', { length: '400' })] : []),
];
// T4: T1(기존 부모 — 다른 묶음) · T3(같은 파일) 두 곳을 참조
const rowsT4: DefRow[] = [
  col(T4, 'S20배정', 'ASGN_NO', '배정번호', 'VARCHAR2', { length: '10', pk_yn: 'Y', required: 'Y' }),
  col(T4, 'S20배정', 'DEPT_CD', '부서코드', 'VARCHAR2', { length: '10', fk_ref_table: T1, fk_ref_column: 'DEPT_CD' }),
  col(T4, 'S20배정', 'PRJ_CD', '과제코드', 'VARCHAR2', { length: '10', fk_ref_table: T3, fk_ref_column: 'PRJ_CD' }),
];
const rowsT6: DefRow[] = [
  col(T6, 'S20위치', 'LOC_CD', '위치코드', 'VARCHAR2', { length: '10', pk_yn: 'Y', required: 'Y' }),
  col(T6, 'S20위치', 'LOC_NM', '위치명', 'VARCHAR2', { length: '100' }),
];
const rowsT5: DefRow[] = [
  col(T5, 'S20달력', 'CAL_DT', '달력일자', 'VARCHAR2', { length: '8', pk_yn: 'Y', required: 'Y' }),
  col(T5, 'S20달력', 'HOLI_YN', '휴일여부', 'VARCHAR2', { length: '1' }),
];
const FILES = {
  F0: { name: 'S20_F0.xlsx', rows: () => [...rowsT1(), ...rowsT2] },
  F1: { name: 'S20_F1.xlsx', rows: () => [...rowsT3(), ...rowsT4] },
  F1b: { name: 'S20_F1b.xlsx', rows: () => [...rowsT3(true), ...rowsT4, ...rowsT6] },
  F0b: { name: 'S20_F0b.xlsx', rows: () => [...rowsT1(true), ...rowsT2] },
  F2: { name: 'S20_F2.xlsx', rows: () => rowsT5 },
} as const;
type FileKey = keyof typeof FILES;
const fileOf = async (k: FileKey) => ({ name: FILES[k].name, mimeType: XLSX_MIME, buffer: await defXlsx(FILES[k].rows()) });

// ── 계약 모양(필요한 칸만) ──
interface Batch { id: string; status: string; rev: number; areaId: string | null; fileName: string; changeBatchId: string | null }
interface PlanTable { phys: string; action: string; revive: { source: string; entityId: string } | null; reviveChoice: string | null; fileDiff: { items: string[] } | null }
interface Plan { planSeq: number; commitGate: string; plan: { tables: PlanTable[]; summary: { warns: number; errors: number; blocking: number; skipped: number; revived: number } } }
interface Hist { id: string; fileName: string; by: string; byName: string; status: string; tables: number; undoable: boolean; appliedAt: string }
interface Undo { dryRun: boolean; seq: number; remove: number; relations: number; areaDeleted: boolean; changeBatchId: string | null; edited: unknown[] }
interface Commit { areaId: string; ver: number; changeBatchId: string; created: { area: boolean; tables: number; columns: number; relations: number; revived: number } }
const batchOf = async (id: Id, b: string) => (await json<{ batch: Batch }>(await api(id).get(`/api/v1/model-imports/${b}`))).batch;
const histOf = async (id: Id) => (await json<{ items: Hist[] }>(await api(id).get(`/api/v1/areas/${areaId}/model-imports?limit=100`))).items;

// ── collab 문서 읽기(지운 항목 포함 — del 표시) ──
interface DAttr { id: string; phys: string; del: boolean }
interface DEnt { id: string; phys: string; imp: string | null; del: boolean; attrs: DAttr[] }
interface DRel { id: string; from: string; to: string; imp: string | null; del: boolean; fk: Array<{ child: string; parent: string }> }
interface DocView { ents: DEnt[]; rels: DRel[] }
const delOf = (m: Y.Map<unknown>) => m.get('del') !== undefined && m.get('del') !== null;
function viewOf(doc: Y.Doc): DocView {
  const ents: DEnt[] = [];
  entitiesMap(doc).forEach((e) => {
    const attrs: DAttr[] = [];
    const am = e.get('attrs');
    if (am instanceof Y.Map) (am as Y.Map<Y.Map<unknown>>).forEach((a) => attrs.push({ id: String(a.get('id')), phys: String(a.get('phys') ?? ''), del: delOf(a) }));
    ents.push({ id: String(e.get('id')), phys: String(e.get('phys') ?? ''), imp: (e.get('imp') as string | null) ?? null, del: delOf(e), attrs });
  });
  const rels: DRel[] = [];
  relationsMap(doc).forEach((r) => {
    const fk: Array<{ child: string; parent: string }> = [];
    const fm = r.get('fk');
    if (fm instanceof Y.Map) (fm as Y.Map<unknown>).forEach((parent, child) => fk.push({ child, parent: String(parent) }));
    fk.sort((a, b) => (a.child < b.child ? -1 : 1));
    rels.push({ id: String(r.get('id')), from: String(r.get('from')), to: String(r.get('to')), imp: (r.get('imp') as string | null) ?? null, del: delOf(r), fk });
  });
  return { ents, rels };
}
const docName = () => `model:${areaId}:${areaVer}`;
async function readDoc(id: Id = 'tmod'): Promise<DocView> {
  const c = await CollabClient.open({ url: collab!.url, name: docName(), sid: await sidOf(P[id].context()) });
  try {
    return viewOf(c.doc);
  } finally {
    c.destroy();
  }
}
const live = (v: DocView, phys: string) => v.ents.filter((e) => e.phys === phys && !e.del);
const anyEnt = (v: DocView, phys: string) => v.ents.filter((e) => e.phys === phys);
const one = (v: DocView, phys: string) => {
  const l = live(v, phys);
  expect(l.length, `살아 있는 ${phys} 엔터티 수`).toBe(1);
  return l[0]!;
};
const attrId = (e: DEnt, phys: string) => e.attrs.find((a) => a.phys === phys && !a.del)?.id ?? '';
const relBetween = (v: DocView, parent: string, child: string, liveOnly = true) => v.rels.filter((r) => r.from === parent && r.to === child && (!liveOnly || !r.del));

// ── 화면 가져오기 ──
const step = (p: Page) => p.locator('#steps [aria-current="step"]');
interface UiRun { batchId: string }
/** 화면 ① 파일 → ② 위치 → ③ 미리보기까지. 업로드 응답에서 묶음 id */
async function uiToPreview(p: Page, url: string, k: FileKey): Promise<UiRun> {
  await p.goto(url);
  await p.locator('#xi-file').setInputFiles(await fileOf(k));
  await expect(step(p)).toContainText('가져올 위치');
  const up = p.waitForResponse((r) => r.request().method() === 'POST' && /\/api\/v1\/systems\/[^/]+\/model-imports$/.test(new URL(r.url()).pathname));
  await p.locator('#xi-next').click();
  const res = await up;
  expect(res.status(), `업로드 ${FILES[k].name} — ${(await res.text()).slice(0, 200)}`).toBe(202);
  const batchId = ((await res.json()) as { id: string }).id;
  await expect(step(p)).toContainText('검사 · 미리보기', { timeout: 90_000 });
  return { batchId };
}
/** ③ → [가져오기] → ④ 완료. commit 응답 */
async function uiCommit(p: Page): Promise<Commit> {
  await expect(p.locator('#xi-next')).toBeEnabled();
  const cm = p.waitForResponse((r) => r.request().method() === 'POST' && /\/model-imports\/[^/]+\/commit$/.test(new URL(r.url()).pathname), { timeout: 60_000 });
  await p.locator('#xi-next').click();
  const res = await cm;
  expect(res.status(), `commit — ${(await res.text()).slice(0, 300)}`).toBe(200);
  await expect(step(p)).toContainText('완료', { timeout: 30_000 });
  return (await res.json()) as Commit;
}
/** API 가져오기(기존 영역) — 올리기 → ready → 계획 → 적용 */
async function apiImport(id: Id, k: FileKey): Promise<{ batchId: string; commit: Commit }> {
  const up = await api(id).post(`/api/v1/systems/${ERP.code}/model-imports`, { headers: idem(), multipart: { target: 'existing_area', areaId, file: await fileOf(k) } });
  const batchId = (await json<{ id: string }>(up, 202)).id;
  await expect.poll(async () => (await batchOf(id, batchId)).status, { timeout: 90_000 }).toBe('ready');
  const plan = await json<Plan>(await api(id).get(`/api/v1/model-imports/${batchId}/plan`));
  const rev = (await batchOf(id, batchId)).rev;
  const commit = await json<Commit>(await api(id).post(`/api/v1/model-imports/${batchId}/commit`, { headers: { ...idem(), 'if-match': String(rev) }, data: { planSeq: plan.planSeq } }));
  return { batchId, commit };
}

// ── 단계 사이 값 ──
let scmAreaId = '';
let areaId = '';
let areaVer = 1;
const B = { b1: '', b2: '', b3: '', b4: '', f0b: '' };
let warnsF0 = -1;
/** ② 뒤 id(T3 · T4 엔터티 · 속성 · 관계) */
const ID2 = { t3: '', t4: '', t3a: {} as Record<string, string>, t4a: {} as Record<string, string>, r41: '', r43: '', fk41: [] as DRel['fk'], fk43: [] as DRel['fk'], t1: '', t2: '', r21: '' };
/** ⑤ 뒤 id */
const ID5 = { t3: '', t4: '', t3a: {} as Record<string, string>, t4a: {} as Record<string, string>, r41: '', r43: '', fk41: [] as DRel['fk'], fk43: [] as DRel['fk'], t6: '', t3new: '' };
/** 원칙 1 — 각 동작이 막히지 않았는지(⑭) */
const notBlocked: Array<{ what: string; ok: boolean; why: string }> = [];
/** ⑩ 준비 — b4 dryRun 값 */
let b4Dry: { seq: number; rev: number } | null = null;
let t5Id = '';

async function openApi(browser: Browser, id: Id): Promise<void> {
  const ctx = await browser.newContext({ baseURL: BASE, viewport: VIEW });
  contexts.push(ctx);
  const r = await ctx.request.post('/api/v1/auth/login', { headers: W, data: { id, password: testPassword() } });
  expect(r.status(), `${id} 로그인`).toBe(200);
  P[id] = await ctx.newPage();
}

test.beforeAll('worker · collab · 시스템 ERP · SCM(API) · 역할별 컨텍스트', async ({ browser }) => {
  test.setTimeout(300_000);
  mkdirSync(SHOT_DIR, { recursive: true });
  const env = collabEnvProblem();
  if (env) throw new Error(env);
  collab = await startFixedCollab();
  worker = await startImportWorker();
  await openApi(browser, 'tadm');
  for (const s of [ERP, SCM]) {
    const r = await api('tadm').post('/api/v1/systems', { headers: idem(), data: { code: s.code, name: s.name, dbms: 'Oracle', dbmsVersion: '19c', schema: s.code } });
    expect(r.status(), `시스템 ${s.code} — ${await r.text()}`).toBe(201);
  }
  const a = await api('tadm').post(`/api/v1/systems/${SCM.code}/areas`, { headers: idem(), data: { name: '공급망 기준', description: '', owner: null } });
  scmAreaId = (await json<{ id: string }>(a, 201)).id;
  for (const id of ['tmodin', 'tview', 'taud'] as const) await openApi(browser, id);
  // tmod — 로그인 화면을 실제로 한 번 거친다
  const ctx = await browser.newContext({ baseURL: BASE, viewport: VIEW });
  contexts.push(ctx);
  P.tmod = await ctx.newPage();
  expect((await loginWith(P.tmod, 'tmod', testPassword())).status(), 'tmod 로그인 화면').toBe(200);
});

test('[S-20][BH-import-excel-096] ① tmod: F0을 새 영역 ‘S20’으로 화면 가져오기 — 묶음 b1 적용 · 이력 1행 · T1 · T2 id 기록 · 표준 미준수가 있어도 막히지 않음(원칙 1)', async () => {
  test.setTimeout(180_000);
  const p = P.tmod;
  const run = await uiToPreview(p, `/import-excel?system=${ERP.code}&name=${encodeURIComponent(AREA)}`, 'F0');
  B.b1 = run.batchId;
  const plan = await json<Plan>(await api('tmod').get(`/api/v1/model-imports/${B.b1}/plan`));
  warnsF0 = plan.plan.summary.warns;
  note(`① F0 계획 commitGate=${plan.commitGate} · 경고 ${plan.plan.summary.warns} · 오류 ${plan.plan.summary.errors} · 막음 ${plan.plan.summary.blocking}`);
  await shot('tmod', '01-preview');
  const c = await uiCommit(p);
  notBlocked.push({ what: '① 가져오기(표준 미준수 컬럼 포함)', ok: true, why: `경고 ${warnsF0}` });
  areaId = c.areaId;
  areaVer = c.ver;
  expect(c.created.area, '새 영역 생성').toBe(true);
  await expect(p.locator('#xi-done-t')).toHaveText(`가져왔습니다 — ${AREA} v${c.ver} 작업 중`);
  await shot('tmod', '01-done');
  const hist = await histOf('tmod');
  await gap('① 이력 1행(파일 · 가져온 사람 · 테이블 2 · 적용 — BH-096)', async () =>
    expect(hist.map((h) => ({ id: h.id, fileName: h.fileName, byName: h.byName, tables: h.tables, status: h.status }))).toEqual([{ id: B.b1, fileName: FILES.F0.name, byName: acct('tmod').name, tables: 2, status: 'applied' }]));
  await gap('① 완료 화면 이력 표 1행', () => expect(p.locator('#xi-done-hist tbody tr')).toHaveCount(1));
  const v = await readDoc();
  const t1 = one(v, T1), t2 = one(v, T2);
  ID2.t1 = t1.id;
  ID2.t2 = t2.id;
  const r21 = relBetween(v, t1.id, t2.id);
  await gap('① T2 → T1 관계 1개', async () => expect(r21.length).toBe(1));
  ID2.r21 = r21[0]?.id ?? '';
  await gap('① 만든 항목에 묶음 id(imp = b1 — BH-096)', async () => expect([t1.imp, t2.imp, r21[0]?.imp]).toEqual([B.b1, B.b1, B.b1]));
  note(`① T1=${t1.id} · T2=${t2.id} · T2→T1 관계=${ID2.r21}`);
});

test('[S-20][W-1] ② tmod: 같은 영역에 F1 가져오기(기존 영역 — collab 묶음) — b2 적용 · T3 · T4 · T4→T1 · T4→T3 관계 생김 · id 기록', async () => {
  test.setTimeout(180_000);
  const p = P.tmod;
  const run = await uiToPreview(p, `/import-excel?area=${areaId}`, 'F1');
  B.b2 = run.batchId;
  await gap('② 대상 = 기존 업무 영역(xi-dst-line)', () => expect(p.locator('#xi-dst-line')).toContainText(AREA));
  await shot('tmod', '02-preview');
  const c = await uiCommit(p);
  expect(c.areaId, '같은 영역').toBe(areaId);
  await gap('② created 테이블 2 · 관계 2', async () => expect({ t: c.created.tables, r: c.created.relations, area: c.created.area }).toEqual({ t: 2, r: 2, area: false }));
  await shot('tmod', '02-done');
  const v = await readDoc();
  const t3 = one(v, T3), t4 = one(v, T4);
  ID2.t3 = t3.id;
  ID2.t4 = t4.id;
  for (const a of t3.attrs) ID2.t3a[a.phys] = a.id;
  for (const a of t4.attrs) ID2.t4a[a.phys] = a.id;
  const r41 = relBetween(v, ID2.t1, t4.id), r43 = relBetween(v, t3.id, t4.id);
  expect(r41.length, 'T4 → T1(기존 부모) 관계').toBe(1);
  expect(r43.length, 'T4 → T3 관계').toBe(1);
  ID2.r41 = r41[0]!.id;
  ID2.r43 = r43[0]!.id;
  ID2.fk41 = r41[0]!.fk;
  ID2.fk43 = r43[0]!.fk;
  await gap('② T4→T1 FK 짝 = T4.DEPT_CD → T1.DEPT_CD', async () => expect(ID2.fk41).toEqual([{ child: ID2.t4a.DEPT_CD, parent: attrId(one(v, T1), 'DEPT_CD') }]));
  await gap('② 만든 항목 imp = b2', async () => expect([t3.imp, t4.imp, r41[0]!.imp, r43[0]!.imp]).toEqual([B.b2, B.b2, B.b2, B.b2]));
  note(`② T3=${ID2.t3} · T4=${ID2.t4} · T4→T1=${ID2.r41} · T4→T3=${ID2.r43} · T3 속성=${JSON.stringify(ID2.t3a)} · T4 속성=${JSON.stringify(ID2.t4a)}`);
});

test('[S-20][BH-import-excel-075][BH-import-excel-076][W-1] ③ tmod: 완료 화면 [가져오기 취소] → ‘취소 확인’ — b2가 만든 T3 · T4 · 관계만 지운 항목으로 · T1 · T2 그대로 · 이력 ‘취소됨’ · 감사', async () => {
  test.setTimeout(120_000);
  const p = P.tmod;
  const undoBtn = p.locator('#xi-undo');
  await expect(undoBtn).toHaveText('가져오기 취소');
  await gap('③ 안내 ‘확정 신청하기 전이면 언제든 · 다른 편집 뒤에도’(BH-097)', () => expect(p.locator('#xi-undo-t')).toContainText('다른 편집 뒤에도'));
  const dryP = p.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === `/api/v1/model-imports/${B.b2}/undo`);
  await undoBtn.click();
  const dry = (await (await dryP).json()) as Undo;
  await expect(undoBtn).toHaveText('취소 확인');
  note(`③ b2 dryRun 응답 = ${JSON.stringify(dry)} · 안내 ‘${((await p.locator('#xi-undo-t').textContent()) ?? '').trim()}’`);
  await gap('③ 첫 클릭 문구 ‘한 번 더 누르면 … 가져오기 전 상태로 돌립니다’(BH-075)', () => expect(p.locator('#xi-undo-t')).toContainText('한 번 더 누르면 가져오기 전 상태로 돌립니다'));
  await gap('③ 확인 요약 ‘지울 것 2 · 함께 지워지는 관계 2’(26 §8-1)', () => expect(p.locator('#xi-undo-t')).toContainText('지울 것 2 · 가져온 뒤 고친 항목 0(기본 남김) · 함께 지워지는 관계 2'));
  await gap('③ dryRun 응답 remove 2 · relations 2 · areaDeleted false', async () => expect({ dry: dry.dryRun, remove: dry.remove, rel: dry.relations, area: dry.areaDeleted }).toEqual({ dry: true, remove: 2, rel: 2, area: false }));
  await shot('tmod', '03-armed');
  const runP = p.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === `/api/v1/model-imports/${B.b2}/undo`);
  await undoBtn.click();
  const runR = await runP;
  const ran = (await runR.json()) as Undo;
  expect(runR.status(), `undo 실행 — ${JSON.stringify(ran).slice(0, 200)}`).toBe(200);
  note(`③ b2 실행 응답 = ${JSON.stringify(ran)}`);
  notBlocked.push({ what: '③ 가져오기 취소', ok: runR.status() === 200, why: String(runR.status()) });
  await gap('③ 실행 응답 areaDeleted false · remove 2', async () => expect({ dry: ran.dryRun, remove: ran.remove, area: ran.areaDeleted }).toEqual({ dry: false, remove: 2, area: false }));
  await gap('③ 완료 토스트 ‘가져오기를 취소했습니다’(BH-076)', () => expect(p.getByText(/가져오기를 취소했습니다/).first()).toBeVisible({ timeout: 10_000 }));
  await shot('tmod', '03-undone');
  const v = await readDoc();
  await gap('③ T3 · T4 스냅숏(살아 있는 항목)에서 사라짐', async () => expect([live(v, T3).length, live(v, T4).length]).toEqual([0, 0]));
  await gap('③ T3 · T4 제자리 지움(같은 id에 del 표시 — 지운 항목)', async () => expect(anyEnt(v, T3).concat(anyEnt(v, T4)).map((e) => ({ id: e.id, del: e.del })).sort((a, b) => (a.id < b.id ? -1 : 1))).toEqual([{ id: ID2.t3, del: true }, { id: ID2.t4, del: true }].sort((a, b) => (a.id < b.id ? -1 : 1))));
  await gap('③ T4→T1 · T4→T3 관계 지움', async () => expect(v.rels.filter((r) => r.id === ID2.r41 || r.id === ID2.r43).map((r) => r.del)).toEqual([true, true]));
  await gap('③ T1 · T2 · T2→T1 그대로', async () => expect([live(v, T1)[0]?.id, live(v, T2)[0]?.id, relBetween(v, ID2.t1, ID2.t2)[0]?.id]).toEqual([ID2.t1, ID2.t2, ID2.r21]));
  const hist = await histOf('tmod');
  await gap('③ 이력 b2 ‘undone’ · b1 ‘applied’', async () => expect(Object.fromEntries(hist.map((h) => [h.id, h.status]))).toEqual({ [B.b1]: 'applied', [B.b2]: 'undone' }));
  // BH-076 — 실행 뒤 ①로 돌아감. 들어온 영역(?area=)이 있으면 ① 아래 이력에 ‘취소됨’
  await gap('③ 실행 뒤 ① 파일 단계로 돌아감(BH-076)', () => expect(step(p)).toHaveText(/^1/));
  await gap('③ 화면 이력 b2 행 ‘취소됨’', () => expect(p.locator('#xi-hist tbody tr, #xi-done-hist tbody tr', { hasText: FILES.F1.name }).first()).toContainText('취소됨'));
  const rows = await auditRows(P.tadm, AREA);
  await gap('③ 감사 ‘모델 엑셀 가져오기 취소’ actor tmod', async () => expect(rows.some((r) => r.act === '모델 엑셀 가져오기 취소' && (r.actor.id === 'tmod' || r.actor.name === acct('tmod').name))).toBe(true));
});

test('[S-20][W-3][BH-import-excel-093] ④ tmod: F1′ 다시 가져오기 → 미리보기 — T3 · T4 ‘지운 테이블’ + ‘원래 엔터티로 되살려 파일 값으로 채우기 · 권장’ 기본 · ‘새로 추가’ 고를 때만 DROP/CREATE 주의 · T6 새로 추가', async () => {
  test.setTimeout(180_000);
  const p = P.tmod;
  const run = await uiToPreview(p, `/import-excel?area=${areaId}`, 'F1b');
  B.b3 = run.batchId;
  const plan = await json<Plan>(await api('tmod').get(`/api/v1/model-imports/${B.b3}/plan`));
  const byPhys = Object.fromEntries(plan.plan.tables.map((t) => [t.phys, t]));
  await gap('④ 계획 T3 · T4 revive(지운 항목 · 원래 id) · 기본 선택 revive', async () =>
    expect([T3, T4].map((t) => ({ a: byPhys[t]?.action, src: byPhys[t]?.revive?.source, id: byPhys[t]?.revive?.entityId, ch: byPhys[t]?.reviveChoice }))).toEqual([
      { a: 'revive', src: 'deleted', id: ID2.t3, ch: 'revive' },
      { a: 'revive', src: 'deleted', id: ID2.t4, ch: 'revive' },
    ]));
  await gap('④ 계획 T6 add', async () => expect(byPhys[T6]?.action).toBe('add'));
  const box = p.locator('#xi-rev');
  await expect(box).toBeVisible();
  await gap('④ 띠 ‘지운 테이블은 원래 엔터티로 되살립니다’(목업 517줄)', () => expect(box).toContainText('지운 테이블은 원래 엔터티로 되살립니다'));
  const rv = box.locator('input[type=radio][value="revive"]'), nw = box.locator('input[type=radio][value="new"]');
  await expect(rv).toHaveCount(2);
  for (let i = 0; i < 2; i++) {
    await gap(`④ 라디오 ${i + 1} 기본 = 되살리기(BH-093)`, () => expect(rv.nth(i)).toBeChecked());
    await gap(`④ 라디오 ${i + 1} 이름 ‘원래 엔터티로 되살려 파일 값으로 채우기’ + 권장`, () => expect(rv.nth(i).locator('xpath=..')).toContainText(/원래 엔터티로 되살려 파일 값으로 채우기\s*권장/));
  }
  const warn0 = box.locator('[id^="xi-rv-w-"]').first();
  await gap('④ 되살리기 기본일 때 DROP/CREATE 문구는 주의(빨강)가 아님', async () => {
    await expect(warn0).not.toHaveClass(/u-danger/);
    await expect(warn0).not.toContainText('주의');
  });
  await gap('④ 표 T3 · T4 배지 ‘되살림 — 지운 테이블’', () => expect(p.locator('#xi-tbl tr', { hasText: T3 }).locator('.badge').first()).toHaveText('되살림 — 지운 테이블'));
  await gap('④ 표 T6 배지 정상(새로 추가)', () => expect(p.locator('#xi-tbl tr', { hasText: T6 }).locator('.badge').first()).toHaveText('정상'));
  await shot('tmod', '04-revive-default');
  // ‘새로 추가’를 고르면 DROP/CREATE 주의 — 확인 뒤 되살리기로 되돌린다(서버 선택도 왕복)
  const put1 = p.waitForResponse((r) => r.request().method() === 'PUT' && /\/choices$/.test(new URL(r.url()).pathname));
  await nw.first().check();
  await gap('④ ‘새로 추가’ 선택 PUT choices 200', async () => expect((await put1).status()).toBe(200));
  await gap('④ ‘새로 추가’를 고르면 ‘주의 — 운영 DB에는 DROP/CREATE로 나갈 수 있습니다’(BH-093)', async () => {
    await expect(warn0).toHaveClass(/u-danger/);
    await expect(warn0).toContainText('운영 DB에는 DROP/CREATE로 나갈 수 있습니다');
  });
  await shot('tmod', '04-pick-new');
  const put2 = p.waitForResponse((r) => r.request().method() === 'PUT' && /\/choices$/.test(new URL(r.url()).pathname));
  await rv.first().check();
  await gap('④ 되살리기로 되돌림 PUT choices 200', async () => expect((await put2).status()).toBe(200));
  await expect(rv.first()).toBeChecked();
  await gap('④ 아래 줄 ‘(그중 지운 테이블 2개는 원래 엔터티로 되살림)’(BH-093)', () => expect(p.locator('#xi-foot')).toContainText('그중 지운 테이블 2개는 원래 엔터티로 되살림'));
});

test('[S-20][W-3][F-501] ⑤ tmod: 기본 그대로 적용(b3) — T3 · T4 엔터티 · 속성 · T4→T1 · T4→T3 관계 id = ②의 id(원칙 4 · 26 §8-2) · T3 새 컬럼 · T6만 새 id · FK 짝 유지', async () => {
  test.setTimeout(120_000);
  const p = P.tmod;
  const c = await uiCommit(p);
  notBlocked.push({ what: '⑤ 되살리기 적용', ok: true, why: '200' });
  await gap('⑤ created revived 2 · 테이블 3(T3 · T4 · T6)', async () => expect({ rev: c.created.revived, t: c.created.tables }).toEqual({ rev: 2, t: 3 }));
  await gap('⑤ 완료 문구 ‘(그중 원래 엔터티로 되살림 2)’', () => expect(p.locator('#xi-done')).toContainText('그중 원래 엔터티로 되살림 2'));
  await shot('tmod', '05-done');
  const v = await readDoc();
  const t3 = one(v, T3), t4 = one(v, T4), t6 = one(v, T6);
  ID5.t3 = t3.id;
  ID5.t4 = t4.id;
  ID5.t6 = t6.id;
  for (const a of t3.attrs.filter((x) => !x.del)) ID5.t3a[a.phys] = a.id;
  for (const a of t4.attrs.filter((x) => !x.del)) ID5.t4a[a.phys] = a.id;
  ID5.t3new = ID5.t3a.PRJ_DESC ?? '';
  const r41 = relBetween(v, ID2.t1, t4.id), r43 = relBetween(v, t3.id, t4.id);
  ID5.r41 = r41.map((r) => r.id).join(',');
  ID5.r43 = r43.map((r) => r.id).join(',');
  ID5.fk41 = r41[0]?.fk ?? [];
  ID5.fk43 = r43[0]?.fk ?? [];
  note(`⑤ T3=${ID5.t3} · T4=${ID5.t4} · T6=${ID5.t6} · T4→T1=${ID5.r41} · T4→T3=${ID5.r43} · T3 속성=${JSON.stringify(ID5.t3a)} · T4 속성=${JSON.stringify(ID5.t4a)}`);
  // 같은 id(막는 실패 — 지시서 ‘⑤ id가 바뀌면 막는 실패’)
  expect({ t3: t3.id, t4: t4.id }, '⑤ 되살린 T3 · T4 엔터티 id = ② id(원칙 4 · 26 §8-2 표 2행)').toEqual({ t3: ID2.t3, t4: ID2.t4 });
  await gap('⑤ T3 속성 id = ② 속성 id(물리명 짝)', async () => expect({ PRJ_CD: ID5.t3a.PRJ_CD, PRJ_NM: ID5.t3a.PRJ_NM }).toEqual({ PRJ_CD: ID2.t3a.PRJ_CD, PRJ_NM: ID2.t3a.PRJ_NM }));
  await gap('⑤ T4 속성 id = ② 속성 id(물리명 짝)', async () => expect(ID5.t4a).toEqual(ID2.t4a));
  await gap('⑤ T3 새 컬럼 PRJ_DESC만 새 id', async () => {
    expect(ID5.t3new).not.toBe('');
    expect(Object.values(ID2.t3a)).not.toContain(ID5.t3new);
  });
  await gap('⑤ T6 새 id(②의 어떤 id와도 다름)', async () => expect([ID2.t3, ID2.t4, ID2.t1, ID2.t2]).not.toContain(ID5.t6));
  await gap('[F-501] ⑤ T4→T1 관계 하나 · id = ② 관계 id(같은 부모 · 자식 · FK 짝 — 26 §8-2)', async () => expect(r41.map((r) => r.id)).toEqual([ID2.r41]));
  await gap('[F-501] ⑤ T4→T3 관계 하나 · id = ② 관계 id(함께 돌아온 관계 유지)', async () => expect(r43.map((r) => r.id)).toEqual([ID2.r43]));
  note(`⑤ ② 관계 id 상태 — ${v.rels.filter((r) => r.id === ID2.r41 || r.id === ID2.r43).map((r) => `${r.id}:${r.del ? '지움' : '살아 있음'}`).join(' · ') || '문서에 없음'}`);
  await gap('[F-501] ⑤ T4→T1 FK 짝(자식 FK 표시) = ② 짝', async () => expect(ID5.fk41).toEqual(ID2.fk41));
  await gap('[F-501] ⑤ T4→T3 FK 짝(자식 FK 표시) = ② 짝', async () => expect(ID5.fk43).toEqual(ID2.fk43));
  await gap('⑤ 같은 물리명의 살아 있는 엔터티가 하나씩(중복 추가 없음)', async () => expect([T3, T4, T6].map((t) => live(v, t).length)).toEqual([1, 1, 1]));
  await gap('⑤ T1 · T2 그대로', async () => expect([live(v, T1)[0]?.id, live(v, T2)[0]?.id]).toEqual([ID2.t1, ID2.t2]));
  note(`⑤ 되살린 T3 · T4 imp = ${t3.imp} · ${t4.imp}(b2 ${B.b2} · b3 ${B.b3}) · 관계 imp = ${r41[0]?.imp ?? ''} · ${r43[0]?.imp ?? ''}`);
});

test('[S-20][BH-import-excel-094] ⑥ tmod: F0′ 다시 가져오기 → 미리보기 — T1 · T2 중립 ‘건너뜀 — 이미 있음’ · T1 [파일과 다른 점 1] 펼침 · T2 ‘파일과 같음’ · 추가하지 않음', async () => {
  test.setTimeout(180_000);
  const p = P.tmod;
  const run = await uiToPreview(p, `/import-excel?area=${areaId}`, 'F0b');
  B.f0b = run.batchId;
  const plan = await json<Plan>(await api('tmod').get(`/api/v1/model-imports/${B.f0b}/plan`));
  const byPhys = Object.fromEntries(plan.plan.tables.map((t) => [t.phys, t]));
  await gap('⑥ 계획 T1 · T2 skip', async () => expect([byPhys[T1]?.action, byPhys[T2]?.action]).toEqual(['skip', 'skip']));
  note(`⑥ T1 파일과 다른 점 = ${JSON.stringify(byPhys[T1]?.fileDiff?.items ?? null)} · T2 = ${JSON.stringify(byPhys[T2]?.fileDiff?.items ?? null)} · commitGate=${plan.commitGate}`);
  const r1 = p.locator('#xi-tbl tr', { hasText: T1 }).first(), r2 = p.locator('#xi-tbl tr', { hasText: T2 }).first();
  for (const [r, t] of [[r1, T1], [r2, T2]] as const) {
    await gap(`⑥ ${t} 배지 ‘건너뜀 — 이미 있음’`, () => expect(r.locator('.badge').first()).toHaveText('건너뜀 — 이미 있음'));
    await gap(`⑥ ${t} 배지 중립(빨강 · 주황 아님)`, async () => expect((await r.locator('.badge').first().getAttribute('class')) ?? '').not.toMatch(/b-danger|b-warning/));
  }
  const diffBtn = r1.getByRole('button', { name: /파일과 다른 점/ });
  await gap('⑥ T1 [파일과 다른 점 1]', () => expect(diffBtn).toHaveText('파일과 다른 점 1'));
  if (await diffBtn.count()) {
    await diffBtn.click();
    await gap('⑥ T1 다른 점 펼침 — 추가 컬럼 DEPT_TEL', () => expect(r1.locator('ul.xi-diff')).toContainText('DEPT_TEL'));
  }
  await gap('⑥ T2 ‘파일과 같음’', () => expect(r2).toContainText('파일과 같음'));
  await shot('tmod', '06-skip');
  // 모두 건너뜀 — 추가할 것이 없다(목업 415줄: ‘추가할 테이블이 없습니다 — 모두 이 시스템에 이미 있습니다’)
  const can = await p.locator('#xi-next').isEnabled();
  note(`⑥ [가져오기] ${can ? '켜짐' : '꺼짐'} · 아래 줄 ‘${((await p.locator('#xi-foot').textContent()) ?? '').trim()}’`);
  if (can) {
    await uiCommit(p);
  } else {
    // 남은 ready 묶음은 버린다(화면 [취소]와 같은 결과 — 계약 discard)
    const rev = (await batchOf('tmod', B.f0b)).rev;
    expect((await api('tmod').post(`/api/v1/model-imports/${B.f0b}/discard`, { headers: { ...W, 'if-match': String(rev) } })).status(), 'F0′ 묶음 버리기').toBe(200);
  }
  const v = await readDoc();
  await gap('⑥ T1 · T2 그대로(같은 id · 하나씩)', async () => expect([live(v, T1).map((e) => e.id), live(v, T2).map((e) => e.id)]).toEqual([[ID2.t1], [ID2.t2]]));
  await gap('⑥ T1에 DEPT_TEL 추가 안 함', async () => expect(attrId(one(v, T1), 'DEPT_TEL')).toBe(''));
});

test('[S-20] ⑦ tmodin: 같은 영역에 F2 가져오기(b4 — 동료의 다른 편집) — T5 생김 · 이력에 tmodin 이름', async () => {
  test.setTimeout(180_000);
  const r = await apiImport('tmodin', 'F2');
  B.b4 = r.batchId;
  expect(r.commit.areaId).toBe(areaId);
  const v = await readDoc('tmodin');
  t5Id = one(v, T5).id;
  const h = (await histOf('tmodin')).find((x) => x.id === B.b4);
  await gap('⑦ 이력 b4 가져온 사람 = tmodin · 적용', async () => expect({ byName: h?.byName, status: h?.status }).toEqual({ byName: acct('tmodin').name, status: 'applied' }));
});

test('[S-20][BH-import-excel-097] ⑧ tmod: 이력에서 b3 [가져오기 취소](b4 · 동료 편집 뒤 — ‘다른 편집 뒤에도’) — 그 묶음만 · T6 지운 항목 · T5 · T1 · T2 남음', async () => {
  test.setTimeout(180_000);
  // ⑩ 준비: b4 계획(dryRun)을 먼저 받아 둔다 → 뒤에 동료 편집 · 다른 묶음
  const b4rev = (await batchOf('tmod', B.b4)).rev;
  const d4 = await json<Undo>(await api('tmod').post(`/api/v1/model-imports/${B.b4}/undo`, { headers: { ...idem(), 'if-match': String(b4rev) }, data: { dryRun: true } }));
  b4Dry = { seq: d4.seq, rev: b4rev };
  // 동료(tmodin)의 다른 편집 — collab 원자 연산으로 T5 설명 바꾸기(서버 쓰기 검증 경로)
  const c = await CollabClient.open({ url: collab!.url, name: docName(), sid: await sidOf(P.tmodin.context()) });
  try {
    transactAtomic(c.doc, (work) => entitiesMap(work).get(t5Id)!.set('desc', 'S20 동료가 고친 설명'));
    await waitUntil(() => c.acked > 0, 15_000, 'tmodin 편집 저장 ACK');
  } finally {
    c.destroy();
  }
  const p = P.tmod;
  await p.goto(`/import-excel?area=${areaId}`);
  const row = p.locator('#xi-hist tbody tr', { hasText: FILES.F1b.name });
  await expect(row).toHaveCount(1);
  await gap('⑧ 이력 안내 ‘다른 편집 뒤에도 묶음 단위로 취소’(BH-097)', () => expect(p.locator('#xi-hist')).toContainText('다른 편집 뒤에도 묶음 단위로 취소할 수 있습니다'));
  await gap('⑧ 이력 tmodin 행(T5) 가져온 사람 이름', () => expect(p.locator('#xi-hist tbody tr', { hasText: FILES.F2.name })).toContainText(acct('tmodin').name));
  const btn = row.getByRole('button', { name: /가져오기 취소|취소 확인/ });
  await expect(btn).toBeVisible();
  await gap('⑧ b3 [가져오기 취소] 켜짐(다른 편집 뒤에도)', async () => expect(await btn.getAttribute('aria-disabled')).toBeNull());
  await shot('tmod', '08-hist');
  const dryP = p.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === `/api/v1/model-imports/${B.b3}/undo`);
  await btn.click();
  const dryR = await dryP;
  const dry = (await dryR.json()) as Undo;
  note(`⑧ b3 dryRun ${dryR.status()} — remove ${dry.remove} · relations ${dry.relations} · edited ${dry.edited?.length ?? '-'} · areaDeleted ${dry.areaDeleted}`);
  await expect(btn).toHaveText('취소 확인');
  await gap('⑧ 첫 클릭 ‘한 번 더 누르면 가져오기 전 상태로 돌립니다’', () => expect(row).toContainText('한 번 더 누르면 가져오기 전 상태로 돌립니다'));
  await shot('tmod', '08-armed');
  const runP = p.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === `/api/v1/model-imports/${B.b3}/undo`);
  await btn.click();
  const runR = await runP;
  const ran = (await runR.json()) as Undo;
  expect(runR.status(), `b3 undo 실행 — ${JSON.stringify(ran).slice(0, 200)}`).toBe(200);
  notBlocked.push({ what: '⑧ 다른 편집 뒤 가져오기 취소', ok: true, why: '200' });
  note(`⑧ b3 실행 — remove ${ran.remove} · relations ${ran.relations} · areaDeleted ${ran.areaDeleted}`);
  await expect(p.locator('#xi-hist tbody tr', { hasText: FILES.F1b.name })).toContainText('취소됨', { timeout: 10_000 });
  await shot('tmod', '08-undone');
  const v = await readDoc();
  await gap('⑧ T6(b3이 만듦) 지운 항목으로(같은 id · del)', async () => expect(anyEnt(v, T6).map((e) => ({ id: e.id, del: e.del }))).toEqual([{ id: ID5.t6, del: true }]));
  await gap('⑧ T5(b4 — 동료 묶음) 남음', async () => expect(live(v, T5).map((e) => e.id)).toEqual([t5Id]));
  await gap('⑧ T1 · T2 남음', async () => expect([live(v, T1)[0]?.id, live(v, T2)[0]?.id]).toEqual([ID2.t1, ID2.t2]));
  await gap('⑧ areaDeleted false', async () => expect(ran.areaDeleted).toBe(false));
  // 확인 필요 2 — 되살린 T3 · T4의 처리(판정하지 않음, 기록만): 목업 699줄 ‘다시 가져온 테이블은 더 나중 묶음(imp)에 속한다’
  note(`⑧ [확인 필요 2] b3 취소 뒤 T3 = ${anyEnt(v, T3).map((e) => `${e.id}:${e.del ? '지움' : '살아 있음'}:imp=${e.imp}`).join(',')} · T4 = ${anyEnt(v, T4).map((e) => `${e.id}:${e.del ? '지움' : '살아 있음'}:imp=${e.imp}`).join(',')} · 서버 remove ${ran.remove}`);
  const hist = await histOf('tmod');
  await gap('⑧ 이력 b3 undone · b4 applied · b1 applied', async () => expect([B.b1, B.b3, B.b4].map((id) => hist.find((h) => h.id === id)?.status)).toEqual(['applied', 'undone', 'applied']));
});

test('[S-20][W-1] ⑨ tmodin: 동료 묶음 b1 [가져오기 취소] dryRun만 — 200 · 계획 숫자(같은 담당 시스템 모델러 허용 · 실행하지 않음)', async () => {
  const rev = (await batchOf('tmodin', B.b1)).rev;
  const r = await api('tmodin').post(`/api/v1/model-imports/${B.b1}/undo`, { headers: { ...idem(), 'if-match': String(rev) }, data: { dryRun: true } });
  const body = await r.text();
  await gap('⑨ tmodin b1 dryRun 200(model.edit 담당 시스템)', async () => expect(r.status(), body.slice(0, 200)).toBe(200));
  if (r.status() === 200) {
    const d = JSON.parse(body) as Undo;
    note(`⑨ b1 dryRun — remove ${d.remove} · relations ${d.relations} · edited ${d.edited.length} · areaDeleted ${d.areaDeleted}`);
    await gap('⑨ 새 영역 b1이지만 다른 편집이 있어 영역째 취소가 아님(areaDeleted false — 계약 W-6 · W-7)', async () => expect(d.areaDeleted).toBe(false));
  }
  await gap('⑨ dryRun 뒤 b1 그대로 applied', async () => expect((await histOf('tmodin')).find((h) => h.id === B.b1)?.status).toBe('applied'));
});

test('[S-20] ⑩ tmod: 오래된 seq · If-Match로 b4 취소 실행(동료 편집 · 다른 묶음 뒤) — 409 · 아무것도 지우지 않음(실행 직전 다시 비교 — 26 §8-1)', async () => {
  expect(b4Dry, '⑧ 준비 dryRun').not.toBeNull();
  const oldIf = await api('tmod').post(`/api/v1/model-imports/${B.b4}/undo`, { headers: { ...idem(), 'if-match': String(b4Dry!.rev - 1) }, data: { dryRun: false, seq: b4Dry!.seq } });
  const e1 = await errOf(oldIf);
  note(`⑩ 오래된 If-Match → ${e1.status} ${e1.code ?? ''}`);
  await gap('⑩ 오래된 If-Match 409', async () => expect(e1.status, e1.raw).toBe(409));
  const oldSeq = await api('tmod').post(`/api/v1/model-imports/${B.b4}/undo`, { headers: { ...idem(), 'if-match': String(b4Dry!.rev) }, data: { dryRun: false, seq: b4Dry!.seq } });
  const e2 = await errOf(oldSeq);
  note(`⑩ 오래된 seq → ${e2.status} ${e2.code ?? ''}`);
  await gap('⑩ 오래된 seq 409 IMPORT_PLAN_CHANGED(계약 modelImportsUndo 설명)', async () => expect({ s: e2.status, c: e2.code }, e2.raw).toEqual({ s: 409, c: 'IMPORT_PLAN_CHANGED' }));
  const v = await readDoc();
  await gap('⑩ T5 그대로(지우지 않음)', async () => expect(live(v, T5).map((e) => e.id)).toEqual([t5Id]));
  await gap('⑩ b4 이력 applied 그대로', async () => expect((await histOf('tmod')).find((h) => h.id === B.b4)?.status).toBe('applied'));
});

test('[S-20][BH-import-excel-021][BH-import-excel-077] ⑪ tview · taud(거부): 가져오기 화면 — 역할 없음 안내 · 올리기 없음 · [가져오기 취소] 없음 · API upload · undo 403 FORBIDDEN(model.edit)', async () => {
  test.setTimeout(120_000);
  const b1rev = (await batchOf('tmod', B.b1)).rev;
  for (const id of ['tview', 'taud'] as const) {
    const p = P[id];
    await p.goto(`/import-excel?area=${areaId}`);
    await expect(p.locator('#steps')).toBeVisible();
    // 목업 412줄 — 역할이 없으면 ‘모델러가 담당 시스템에서만 가져올 수 있습니다’ · 올리기 숨김, 683줄 R-17 — 역할 없으면 취소 버튼 없음
    await gap(`⑪ ${id} 안내 ‘모델러가 담당 시스템에서만 가져올 수 있습니다’`, () => expect(p.locator('#xi-norole')).toHaveText('모델러가 담당 시스템에서만 가져올 수 있습니다'));
    await gap(`⑪ ${id} 올리기 영역 없음`, () => expect(p.locator('#xi-drop')).toHaveCount(0));
    await gap(`⑪ ${id} [가져오기 취소] 없음(이력 표 · 화면 전체)`, () => expect(p.getByRole('button', { name: /가져오기 취소|취소 확인/ })).toHaveCount(0));
    const histRows = await p.locator('#xi-hist tbody tr').count();
    note(`⑪ ${id} 화면 이력 행 ${histRows}(열람 model.view)`);
    await shot(id, '11-import');
    const up = await api(id).post(`/api/v1/systems/${ERP.code}/model-imports`, { headers: idem(), multipart: { target: 'existing_area', areaId, file: await fileOf('F2') } });
    const eu = await errOf(up);
    await gap(`⑪ ${id} upload 403 FORBIDDEN · perm model.edit`, async () => expect({ s: eu.status, c: eu.code, p: eu.perm }, eu.raw).toEqual({ s: 403, c: 'FORBIDDEN', p: 'model.edit' }));
    for (const dryRun of [true, false]) {
      const un = await api(id).post(`/api/v1/model-imports/${B.b1}/undo`, { headers: { ...idem(), 'if-match': String(b1rev) }, data: dryRun ? { dryRun } : { dryRun, seq: 0 } });
      const e = await errOf(un);
      await gap(`⑪ ${id} undo(dryRun ${dryRun}) 403 FORBIDDEN · perm model.edit`, async () => expect({ s: e.status, c: e.code, p: e.perm }, e.raw).toEqual({ s: 403, c: 'FORBIDDEN', p: 'model.edit' }));
    }
  }
  await gap('⑪ 거부 뒤 b1 applied 그대로', async () => expect((await histOf('tmod')).find((h) => h.id === B.b1)?.status).toBe('applied'));
  note('⑪ BH-import-excel-021 ‘(편집 권한 없음)’ 흐리게 영역 줄은 역할(모델러)은 있으나 그 영역을 못 고치는 계정이 필요 — 시험 계정에 없음(tview · taud는 역할 없음 → 목업 412줄 숨김 경로)');
});

test('[S-20] ⑫ tmod(거부): SCM 대상 upload(새 영역 · 기존 영역) 403 FORBIDDEN_SCOPE · SCM에 새 영역 없음', async () => {
  const a = await api('tmod').post(`/api/v1/systems/${SCM.code}/model-imports`, { headers: idem(), multipart: { target: 'new_area', areaName: 'S20담당밖', file: await fileOf('F2') } });
  const ea = await errOf(a);
  await gap('⑫ tmod SCM 새 영역 upload 403 FORBIDDEN_SCOPE', async () => expect({ s: ea.status, c: ea.code }, ea.raw).toEqual({ s: 403, c: 'FORBIDDEN_SCOPE' }));
  const b = await api('tmod').post(`/api/v1/systems/${SCM.code}/model-imports`, { headers: idem(), multipart: { target: 'existing_area', areaId: scmAreaId, file: await fileOf('F2') } });
  const eb = await errOf(b);
  await gap('⑫ tmod SCM 기존 영역 upload 403 FORBIDDEN_SCOPE', async () => expect({ s: eb.status, c: eb.code }, eb.raw).toEqual({ s: 403, c: 'FORBIDDEN_SCOPE' }));
  const list = await json<{ items: Array<{ name: string }> }>(await api('tadm').get(`/api/v1/systems/${SCM.code}/areas`));
  await gap('⑫ SCM 영역 그대로(새 영역 없음)', async () => expect(list.items.map((x) => x.name)).toEqual(['공급망 기준']));
  note('⑫ SCM 묶음 undo 403 FORBIDDEN_SCOPE는 시험 못 함 — SCM 담당 모델러 시험 계정이 없어 SCM 묶음을 만들 수 없음(DB 직접 삽입 금지)');
});

test('[S-20][BH-ddl-032] ⑬ tmod: /ddl 작업본 미리보기 — 확정본 없음 띠 · 살아 있는 T3 · T4는 CREATE TABLE 한 번씩 이름 그대로(‘_1’ 중복 없음) · 지운 T6 없음 · T5 있음', async () => {
  test.setTimeout(90_000);
  const p = P.tmod;
  await p.goto(`/ddl?area=${areaId}`);
  await gap('⑬ 기준 띠 ‘아직 확정본이 없어 작업본 미리보기를 보여 줍니다’(BH-ddl-032)', () => expect(p.locator('#src-banner')).toContainText('아직 확정본이 없어 작업본 미리보기를 보여 줍니다', { timeout: 20_000 }));
  const sql = p.locator('#sql');
  await expect(sql).toContainText('CREATE TABLE', { timeout: 30_000 });
  const text = (await sql.innerText()).replace(/"/g, '');
  const creates = (t: string) => (text.match(new RegExp(`CREATE TABLE\\s+(?:\\w+\\.)?${t}\\b`, 'g')) ?? []).length;
  const v = await readDoc();
  for (const t of [T1, T2, T3, T4, T5]) {
    const want = live(v, t).length;
    await gap(`⑬ ${t} CREATE TABLE ${want}번(작업본에 살아 있는 수와 같음)`, async () => expect(creates(t)).toBe(want));
  }
  await gap('⑬ T5 있음', async () => expect(creates(T5)).toBe(1));
  await gap('⑬ 지운 T6 없음', async () => expect(creates(T6)).toBe(0));
  await gap('⑬ ‘_1’ 같은 중복 테이블 이름 없음', async () => expect(text.match(/S20_\w+?_M_\d+\b/g) ?? []).toEqual([]));
  await gap('⑬ DROP TABLE 없음', async () => expect(/DROP\s+TABLE/i.test(text)).toBe(false));
  note(`⑬ DDL CREATE 수 — T1 ${creates(T1)} · T2 ${creates(T2)} · T3 ${creates(T3)} · T4 ${creates(T4)} · T5 ${creates(T5)} · T6 ${creates(T6)}`);
  await shot('tmod', '13-ddl');
});

test('[S-20] ⑭ 원칙 1 — 표준 미준수 · 검사 경고가 있어도 가져오기 · 취소 · 되살리기가 막히지 않음', async () => {
  note(`⑭ F0 경고 수 = ${warnsF0} · 동작 = ${notBlocked.map((x) => `${x.what}:${x.ok ? '통과' : '막힘'}(${x.why})`).join(' · ')}`);
  // 가져오기 계획의 경고는 파일 형식 경고만 센다(표준 검사는 가져온 뒤 모델 검증 몫 — 목업 import-excel.html 452줄 ‘가져온 뒤 모델 검증에서 다시 봅니다’). 표준 미준수 컬럼이 그대로 들어왔는지로 본다
  const v = await readDoc();
  await gap(`⑭ 표준 미준수 컬럼 ${NONSTD}이 막히지 않고 T2에 들어옴`, async () => expect(attrId(one(v, T2), NONSTD)).not.toBe(''));
  expect(notBlocked.map((x) => x.what), '가져오기 · 취소 · 되살리기 · 다른 편집 뒤 취소가 모두 진행됨').toEqual(['① 가져오기(표준 미준수 컬럼 포함)', '③ 가져오기 취소', '⑤ 되살리기 적용', '⑧ 다른 편집 뒤 가져오기 취소']);
  expect(notBlocked.every((x) => x.ok)).toBe(true);
});

test('[S-20] 사양 대조 판정 — 앞 단계에서 모은 차이가 없어야 한다', async () => {
  for (const n of notes) console.log(`[관찰] ${n}`);
  expect(gaps, gaps.join('\n')).toEqual([]);
});
