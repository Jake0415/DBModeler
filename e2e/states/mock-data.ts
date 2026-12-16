// 목업 상태(MS) 시험 데이터 — 목업 예시(요구사항·프로젝트 · 리스크 영역, 결재 문서, 기관 사전)를 실제 API로 만든다(T-P2-G6F13 · D-043 — DB 직접 넣기 없음).
// - 시드에는 시스템 · 영역이 없다(D-043). 시험 계정의 담당은 ERP라 목업의 요구사항관리(RQMS) 영역은 같은 이름으로 ERP에 만든다(README ‘목업 사용자와 시험 계정’).
// - 모델 확정 신청은 collab 고정(freeze RPC)을, 엑셀 가져오기 · 표준 판정 투영은 읽기 worker를 거친다 — Playwright webServer(api · web)에는 둘 다 없어
//   이 파일이 작업자 프로세스에서 한 번 띄우고(작업자 고정 fixture) 작업자가 끝날 때 끈다. 모델 화면(작업본 공동 편집)도 같은 collab을 쓴다.
// - 다시 돌려도 같은 결과(이름 · 제목으로 찾고 없을 때만 만든다). 만든 id는 생성기가 남긴 자리(?area= · ?doc= · ?snap=)에 들어간다(state-check.ts).
// 이 파일 이름에 .spec. · .test.을 쓰지 않는다(F-080).
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { request, type APIRequestContext, type APIResponse } from '@playwright/test';
import { readyBatch, submitApi } from '../fixtures/dict-batch-data';
import { WORD_HEAD, smallXlsx } from '../fixtures/dict-batch-xlsx';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { XLSX_MIME, defXlsx, type DefRow } from '../fixtures/model-def-data';
import { stopCollab, type CollabHandle } from '../scenarios/collab-server';
import names from './mock-names.json';

const ROOT = resolve(__dirname, '../..');
const ENV = parseEnv(readFileSync(resolve(ROOT, '.env'), 'utf8'));
const BASE = `http://localhost:${process.env.WEB_PORT || ENV.WEB_PORT || 5173}`;

/**
 * 목업 예시 이름(app.js 시드 · requirements.json) — 시험 계정 범위(ERP) 안에 같은 이름으로 만든다. 생성기(scripts/states-gen.mjs)도 같은 파일로 단언을 만든다.
 * 공통표준에 목업의 ‘산출물’ 단어(W-C1259) · ‘코드C2’ 도메인(D-C119)이 이미 있어 기관 추가 · 변경 신청이 막힌다(dict.commonLocked) —
 * 같은 모양의 기관 항목(‘산출물묶음’ — ‘산출’ 검색 예시, ‘코드C6’ — 도메인 신청 예시)으로 만든다.
 */
export const MOCK = names;

/** 주소 자리 이름 → 준비한 id. excel은 만들 수 없으면 null + 이유 */
export interface MockIds {
  area: { rq: string; risk: string; hr: string };
  doc: { 'risk-v2': string | null; 'final-turn': string; done: string; excel: string | null };
  snap: { 'rq-v4': string };
  /** 업로드 번호(UP-…) — ?resume= · ?verify= · ?b= 자리 */
  resume: { excel: string | null };
  verify: { excel: string | null };
  b: { excel: string | null };
  problems: Record<string, string>;
}

type Ctx = APIRequestContext;
const idem = () => ({ 'idempotency-key': randomUUID() });

async function body<T>(r: APIResponse, what: string, ok: number[] = [200, 201]): Promise<T> {
  if (!ok.includes(r.status())) throw new Error(`${what} — ${r.status()} ${(await r.text()).slice(0, 400)}`);
  return (await r.json()) as T;
}

async function apiAs(id: string): Promise<Ctx> {
  const ctx = await request.newContext({ baseURL: BASE, extraHTTPHeaders: { origin: BASE } });
  await body(await ctx.post('/api/v1/auth/login', { data: { id, password: ENV.TEST_PASSWORD } }), `${id} 로그인`);
  return ctx;
}

/* ───────── collab · worker ───────── */
function collabEnvProblem(): string | null {
  const url = process.env.COLLAB_RPC_URL, file = process.env.COLLAB_RPC_SECRET_FILE, ws = process.env.COLLAB_PORT;
  if (!url || !file || !ws) return '환경: collab RPC 미설정 — COLLAB_PORT · COLLAB_RPC_URL · COLLAB_RPC_SECRET_FILE(playwright.config applyCollabEnv)';
  const u = new URL(url);
  if (!['127.0.0.1', 'localhost'].includes(u.hostname) || !u.port) return `환경: COLLAB_RPC_URL은 이 컴퓨터의 고정 포트여야 합니다(${u.host})`;
  const rel = relative(resolve(ROOT, 'test-results'), resolve(file));
  if (rel.startsWith('..')) return '환경: COLLAB_RPC_SECRET_FILE은 test-results/ 아래여야 합니다';
  return null;
}

/** API의 COLLAB_RPC_URL과 같은 고정 포트로 collab을 띄운다(e2e/behaviors/model-g6f01.spec.ts와 같은 방식) */
async function startFixedCollab(): Promise<CollabHandle> {
  const problem = collabEnvProblem();
  if (problem) throw new Error(problem);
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

export interface MockServers { collab: CollabHandle; worker: ChildProcess }

export async function startMockServers(): Promise<MockServers> {
  const collab = await startFixedCollab();
  try {
    return { collab, worker: await startImportWorker() };
  } catch (e) {
    await stopCollab(collab);
    throw e;
  }
}

export async function stopMockServers(s: MockServers | null): Promise<void> {
  if (!s) return;
  stopImportWorker(s.worker);
  await stopCollab(s.collab);
}

/* ───────── 시스템 · 영역 ───────── */
async function ensureSystem(adm: Ctx, code: string, name: string) {
  if ((await adm.get(`/api/v1/systems/${code}`)).ok()) return;
  await body(await adm.post('/api/v1/systems', { headers: idem(), data: { code, name, dbms: 'Oracle', dbmsVersion: '19c', schema: code } }), `시스템 ${code} 만들기`);
}

/** 시스템만 준비(시드에는 시스템이 없다 — D-043) — 영역 · 문서가 필요 없는 상태(DB 카탈로그 원천 준비 — catalog-setup)가 쓴다(T-P5-G6F2) */
export async function ensureMockSystems(): Promise<void> {
  const adm = await apiAs('tadm');
  try {
    await ensureSystem(adm, 'ERP', '통합ERP');
    await ensureSystem(adm, 'RQMS', '요구사항관리');
  } finally {
    await adm.dispose();
  }
}

type Area = { id: string; name: string };
async function ensureArea(adm: Ctx, name: string): Promise<string> {
  const list = await body<{ items?: Area[] } | Area[]>(await adm.get('/api/v1/systems/ERP/areas'), 'ERP 영역 목록');
  const found = (Array.isArray(list) ? list : list.items ?? []).find((a) => a.name === name);
  if (found) return found.id;
  return (await body<Area>(await adm.post('/api/v1/systems/ERP/areas', { headers: idem(), data: { name, description: '' } }), `영역 ${name} 만들기`)).id;
}

/* ───────── 모델 버전 · 확정 결재 ───────── */
type Ver = { ver: number; state: 'edit' | 'review' | 'confirmed'; rev: number; docId: string | null };
type Doc = { id: string; rev: number; step: string; title: string };
const APPROVER: Record<string, string> = { da: 'tda', biz: 'tbiz', final: 'town' };

async function versions(c: Ctx, area: string): Promise<Ver[]> {
  return (await body<{ items: Ver[] }>(await c.get(`/api/v1/areas/${area}/versions`), '버전 목록')).items.sort((a, b) => a.ver - b.ver);
}

async function submit(c: Ctx, area: string, v: Ver, title: string): Promise<string> {
  const post = (seq: number) => c.post(`/api/v1/areas/${area}/versions/${v.ver}/submit`, {
    headers: idem(), data: { expectedRev: v.rev, expectedSeq: seq, title, why: title },
  });
  let r = await post(0);
  if (r.status() === 409) {
    const b = (await r.json()) as { code?: string; detail?: { frozenSeq?: number } };
    if (b.code === 'CONFLICT_STALE_REVISION' && typeof b.detail?.frozenSeq === 'number') r = await post(b.detail.frozenSeq);
  }
  return (await body<{ docId: string }>(r, `${title} 확정 신청`)).docId;
}

/** 문서를 stop 단계까지(없으면 끝까지) 결재선 계정으로 승인한다 */
async function approveUntil(as: (id: string) => Promise<Ctx>, id: string, stop: string | null, by: Record<string, string> = {}): Promise<Doc> {
  let doc = await body<Doc>(await (await as('tda')).get(`/api/v1/approvals/${id}`), `${id} 읽기`);
  for (let i = 0; i < 5 && doc.step !== stop && ['da', 'biz', 'final'].includes(doc.step); i++) {
    const who = by[doc.step] ?? APPROVER[doc.step];
    doc = await body<Doc>(await (await as(who)).post(`/api/v1/approvals/${id}/approve`, {
      headers: { 'If-Match': String(doc.rev) }, data: { why: 'MS 시험 데이터 준비' },
    }), `${id} ${doc.step} 승인(${who})`);
  }
  if (stop ? doc.step !== stop : doc.step !== 'done') throw new Error(`${id}: 기대 단계 ${stop ?? 'done'}, 지금 ${doc.step}`);
  return doc;
}

/** area를 ver까지 확정(confirmed)하고 그 확정 문서 id를 돌려준다 — 확정 뒤 다음 버전은 명시해서 연다(D-070) */
async function confirmThrough(as: (id: string) => Promise<Ctx>, area: string, name: string, ver: number): Promise<string> {
  const mod = await as('tmod');
  for (let i = 0; i < ver * 4 + 2; i++) {
    const vs = await versions(mod, area);
    const hit = vs.find((v) => v.ver === ver && v.state === 'confirmed');
    if (hit?.docId) return hit.docId;
    const cur = vs.at(-1)!;
    if (cur.state === 'edit') await submit(mod, area, cur, `${name} v${cur.ver} 확정`);
    else if (cur.state === 'review') await approveUntil(as, cur.docId!, null);
    else await body(await mod.post(`/api/v1/areas/${area}/versions/${cur.ver}/next`, { headers: idem() }), `${name} v${cur.ver + 1} 시작`);
  }
  throw new Error(`${name} v${ver} 확정 준비가 끝나지 않았습니다`);
}

/**
 * 리스크 v2 = 확정 신청 중(review) · DA 차례(목업 REQ-2026-0011). 이전 실행의 v2를 다시 쓸 때도 그 상태일 때만 쓴다 —
 * 이미 확정됐거나 다른 단계로 넘어갔으면 이유를 돌려주고(이 문서를 쓰는 시험만 그 이유로 실패) 다른 상태를 넘기지 않는다(TPG6F13-05)
 */
async function prepareRiskV2(as: (id: string) => Promise<Ctx>, risk: string): Promise<{ id: string | null; problem: string }> {
  const mod = await as('tmod');
  const reset = '이 worktree DB를 초기화(scripts/worktree-env.ps1 -Reset -Seed -TestAccounts)한 뒤 다시 실행하세요';
  let v2 = (await versions(mod, risk)).find((v) => v.ver === 2);
  if (!v2) {
    await confirmThrough(as, risk, MOCK.risk, 1);
    v2 = await openNext(mod, risk, MOCK.risk);
    if (v2.ver !== 2) return { id: null, problem: `${MOCK.risk} 다음 작업 버전이 v2가 아니라 v${v2.ver} — ${reset}` };
  }
  if (v2.state === 'edit') {
    await submit(mod, risk, v2, `${MOCK.risk} v2 확정`);
    v2 = (await versions(mod, risk)).find((v) => v.ver === 2)!;
  }
  if (v2.state !== 'review' || !v2.docId) {
    return { id: null, problem: `${MOCK.risk} v2가 검토 중(review)이 아니라 ${v2.state} — 목업의 ‘v2 확정 결재 · DA 차례’를 만들 수 없습니다. ${reset}` };
  }
  // 조회 실패(404 등)도 이 문서를 쓰는 시험만 실패하게 이유로 돌려준다 — 공용 준비는 멈추지 않는다
  let doc: Doc;
  try {
    doc = await body<Doc>(await (await as('tda')).get(`/api/v1/approvals/${v2.docId}`), `${v2.docId} 읽기`);
  } catch (error) {
    return { id: null, problem: `${MOCK.risk} v2 확정 문서 조회 실패 — ${(error as Error).message}. ${reset}` };
  }
  if (doc.step !== 'da') {
    return { id: null, problem: `${MOCK.risk} v2 확정 문서 ${doc.id}가 DA 차례가 아니라 ${doc.step} 단계 — ${reset}` };
  }
  return { id: v2.docId, problem: '' };
}

/** 확정본 다음 작업 버전(edit)을 연다 */
async function openNext(mod: Ctx, area: string, name: string): Promise<Ver> {
  const cur = (await versions(mod, area)).at(-1)!;
  if (cur.state !== 'confirmed') return cur;
  await body(await mod.post(`/api/v1/areas/${area}/versions/${cur.ver}/next`, { headers: idem() }), `${name} v${cur.ver + 1} 시작`);
  return (await versions(mod, area)).at(-1)!;
}

/* ───────── 사전 신청 ───────── */
async function findDoc(c: Ctx, title: string): Promise<Doc | null> {
  const page = await body<{ items: Doc[] }>(await c.get('/api/v1/approvals?box=mine&limit=100'), '내 신청 목록');
  return page.items.find((d) => d.title === title && !['withdrawn', 'rejected'].includes(d.step)) ?? null;
}

async function ensureDictDoc(c: Ctx, title: string, items: unknown[]): Promise<string> {
  const found = await findDoc(c, title);
  if (found) return found.id;
  return (await body<Doc>(await c.post('/api/v1/approvals', {
    headers: idem(), data: { type: 'dict', basket: `MS-${randomUUID()}`, title, why: 'MS 시험 데이터 — 목업 예시', cc: [], items },
  }), `${title} 신청`)).id;
}

/** 신청된 엑셀 일괄 묶음(DA 차례) — 결재 문서 번호와 업로드 번호(UP-…) */
async function ensureExcelDoc(c: Ctx): Promise<{ doc: string; no: string }> {
  const { items } = await body<{ items: Array<{ no: string; fileName: string; docs: Array<{ id: string; step: string }> }> }>(await c.get('/api/v1/dict-batches?limit=100'), '업로드 이력');
  const old = items.find((b) => b.fileName === MOCK.excelFile && b.docs.at(-1)?.step === 'da');
  if (old) return { doc: old.docs.at(-1)!.id, no: old.no };
  const b = await readyBatch(c, 'word', MOCK.excelFile,await smallXlsx(WORD_HEAD, [['엠에스일괄하나', 'QXMA', 'MS Batch One', 'MS 시험 데이터'], ['엠에스일괄둘', 'VZMB', 'MS Batch Two', 'MS 시험 데이터']]), { mode: 'init' });
  return { doc: await submitApi(c, b.id, 'MS 시험 데이터'), no: b.no };
}

/* ───────── 표준 맞추기(가져오기 → 판정 → 예외 기록) ───────── */
const IMPORT_ROWS: DefRow[] = [
  { table_name: 'QA_MS_REQ_M', table_logical_name: '요구사항', column_name: 'REQ_NO', column_logical_name: MOCK.keepAttr, data_type: 'VARCHAR2', length: '20', pk_yn: 'Y', required: 'Y' },
  { table_name: 'QA_MS_REQ_M', table_logical_name: '요구사항', column_name: 'BINGLE_CD', column_logical_name: MOCK.exAttr, data_type: 'VARCHAR2', length: '10' },
];
type StdRow = { itemId: string; kind: string; name: string; st: string };
type StdList = { head: { state: string; basis: unknown }; items: StdRow[] };

async function stdList(c: Ctx, area: string, ver: number): Promise<StdList> {
  return body<StdList>(await c.get(`/api/v1/areas/${area}/versions/${ver}/std-align?limit=200`), '표준 맞추기 목록');
}

async function waitFor<T>(what: string, read: () => Promise<T>, ok: (v: T) => boolean, ms = 90_000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = await read();
    if (ok(v)) return v;
    if (Date.now() > end) throw new Error(`${what} — ${ms / 1000}초 안에 되지 않았습니다(${JSON.stringify(v).slice(0, 300)})`);
    await new Promise((r) => setTimeout(r, 1_000));
  }
}

async function ensureStdRows(mod: Ctx, area: string, ver: number) {
  const now = await stdList(mod, area, ver);
  if (!now.items.some((r) => r.name === MOCK.exAttr)) {
    const up = await body<{ id: string }>(await mod.post('/api/v1/systems/ERP/model-imports', {
      headers: idem(),
      multipart: { target: 'existing_area', areaId: area, file: { name: 'MS-요구사항.xlsx', mimeType: XLSX_MIME, buffer: await defXlsx(IMPORT_ROWS) } },
    }), '엑셀 정의서 올리기', [202]);
    type Batch = { status: string; rev: number };
    const b = await waitFor('가져오기 읽기', async () => (await body<{ batch: Batch }>(await mod.get(`/api/v1/model-imports/${up.id}`), '가져오기 상태')).batch,
      (x) => x.status !== 'reading' && x.status !== 'queued');
    if (b.status !== 'ready') throw new Error(`가져오기 상태 ${b.status}`);
    const plan = await body<{ planSeq: number }>(await mod.get(`/api/v1/model-imports/${up.id}/plan`), '가져오기 계획');
    await body(await mod.post(`/api/v1/model-imports/${up.id}/commit`, { headers: { 'if-match': String(b.rev), ...idem() }, data: { planSeq: plan.planSeq } }), '가져오기 반영');
  }
  const list = await waitFor('판정 투영', () => stdList(mod, area, ver), (l) => l.head.state === 'fresh' && l.items.some((r) => r.name === MOCK.exAttr));
  const row = list.items.find((r) => r.name === MOCK.exAttr)!;
  if (row.st === 'ex') return;
  const why = 'MS 시험 데이터 — 업무 고유 코드';
  const pick = { itemId: row.itemId, kind: row.kind, action: 'keep_ex', why };
  const pv = await body<{ basis: unknown; changes: Array<{ itemId: string; was: unknown }> }>(
    await mod.post(`/api/v1/areas/${area}/versions/${ver}/std-align/preview`, { data: { picks: [pick] } }), '예외 미리보기');
  const was = pv.changes.find((x) => x.itemId === row.itemId)?.was ?? {};
  await body(await mod.post(`/api/v1/areas/${area}/versions/${ver}/std-align/apply`, {
    headers: idem(), data: { basis: pv.basis, picks: [{ ...pick, was }] },
  }), '예외 기록 적용');
  await waitFor('예외 판정 반영', () => stdList(mod, area, ver), (l) => l.items.some((r) => r.name === MOCK.exAttr && r.st === 'ex'));
}

/* ───────── 전체 준비 ───────── */
export async function prepareMockData(): Promise<MockIds> {
  const ctxs = new Map<string, Ctx>();
  const as = async (id: string) => {
    if (!ctxs.has(id)) ctxs.set(id, await apiAs(id));
    return ctxs.get(id)!;
  };
  const problems: Record<string, string> = {};
  try {
    const adm = await as('tadm');
    await ensureSystem(adm, 'ERP', '통합ERP');
    await ensureSystem(adm, 'RQMS', '요구사항관리');
    const rq = await ensureArea(adm, MOCK.rq);
    const risk = await ensureArea(adm, MOCK.risk);
    const hr = await ensureArea(adm, MOCK.hr);
    const mod = await as('tmod');

    // 리스크: v1 확정 → v2 확정 신청(DA 차례 — 목업 REQ-2026-0011 · 신청 박설계 = tmod)
    const riskV2 = await prepareRiskV2(as, risk);
    if (!riskV2.id) problems['risk-v2'] = riskV2.problem;
    // 요구사항·프로젝트: v4 확정본(목업 REQ-2026-0003) + v5 작업 중(편집) + 가져온 구조 · 예외 기록 1건
    const rqV4 = await confirmThrough(as, rq, MOCK.rq, 4);
    const v5 = await openNext(mod, rq, MOCK.rq);
    await ensureStdRows(mod, rq, v5.ver);

    // 기관 사전: 완료 문서(목업 REQ-2026-0007 — 단어 ‘산출물’ 외) — 반영돼 사전 최근 변경 · ‘산출’ 검색 결과가 된다
    const multi = await as('tmulti');
    const done = await ensureDictDoc(multi, MOCK.doneTitle, [
      { key: 'w1', kind: 'word', op: 'add', name: MOCK.doneWord, abbr: 'QMSA', after: { eng: 'Deliverable Bundle', description: '사업 수행 결과물 묶음' } },
      { key: 'w2', kind: 'word', op: 'add', name: '산출물양식', abbr: 'QMSB', after: { eng: 'Deliverable Form', description: '산출물 작성 양식' } },
      { key: 'w3', kind: 'word', op: 'add', name: '산출물목록', abbr: 'QMSC', after: { eng: 'Deliverable List', description: '산출물 목록' } },
    ]);
    await approveUntil(as, done, null);
    // 최종 승인 차례(목업 REQ-2026-0010 — 신청 이데이터 = tda, DA 승인 김모델 = tmulti)
    const finalTurn = await ensureDictDoc(await as('tda'), MOCK.finalTitle, [
      { key: 'd1', kind: 'domain', op: 'add', name: MOCK.finalDomain, abbr: 'CDC6', after: { dataType: 'CHAR', length: 6, allowed: '[A-Z0-9]{6}', description: '6자리 코드' } },
    ]);
    await approveUntil(as, finalTurn, 'final', { da: 'tmulti' });

    // 엑셀 일괄 문서(목업 REQ-2026-0016): 엑셀을 올려 검증한 묶음을 신청한다(DA 차례로 둔다 · 다시 돌리면 같은 파일 이름의 신청된 묶음을 쓴다)
    let excel: { doc: string; no: string } | null = null;
    try {
      excel = await ensureExcelDoc(multi);
    } catch (e) {
      problems.excel = `사전 엑셀 일괄 문서를 만들지 못함 — ${e instanceof Error ? e.message.slice(0, 300) : String(e)}`;
    }

    return { area: { rq, risk, hr }, doc: { 'risk-v2': riskV2.id, 'final-turn': finalTurn, done, excel: excel?.doc ?? null }, snap: { 'rq-v4': rqV4 },
      resume: { excel: excel?.no ?? null }, verify: { excel: excel?.no ?? null }, b: { excel: excel?.no ?? null }, problems };
  } finally {
    for (const c of ctxs.values()) await c.dispose();
  }
}
