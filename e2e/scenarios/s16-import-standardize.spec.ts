// S-16 엑셀 정의서로 만든 초안 → 표준 맞추기 → 미리보기 → 적용 → 다른 사람 화면에서도 같은 판정, 조회만은 적용 불가(T-P2-505, 역할 시나리오 QA)
// 기대 근거(목업 = 사양 — 구현에서 베끼지 않는다):
// - 목업 docs/ux/mockups/standardize.html + assets/app.js 273 ~ 274줄(이름 · 물리명 한 칸 두 줄 — <s>현재</s> <b>제안</b>) · import-excel.html 완료 done([표준 맞추기]).
// - docs/impl/trace/behaviors/standardize.json BH-006 · 012 · 013 · 014 · 016 · 023 · 024 · 025 · 037 · 038 · 039 · 042 · 046 · 047 · 059 · 065 · 066 · 067.
// - 계약 packages/api-client/contract/fragments/std-align.openapi.json: stdAlignList(x-perm model.view) · stdAlignPreview · stdAlignApply(x-perm model.edit, 409 코드).
// - 권한표 packages/rules PERMS: model.edit = modeler · biz(담당 시스템) · model.view = '*'. 15-rbac: 역할이 없으면 숨김, 모델러가 지금만 못 하면 흐리게 + 이유.
// - 계정 packages/domain test-accounts: tmod(modeler · 외주 · ERP) · tmodin(modeler · 내부 · ERP) · tview(역할 없음) · tadm(준비만).
//   tmodin도 ERP 담당이라 같은 영역에서는 ‘담당 시스템 아님’이 될 수 없다 — ERP 영역에서는 ‘다른 모델러’(같은 판정 · 동시 편집 상대)로,
//   ‘담당 시스템 아님’(BH-047) 거부는 tadm이 만든 SCM(공급망 — 시험 모델러 누구의 담당도 아님) 영역에서 본다(스스로 정한 것 — 보고).
// 데이터: 시드에는 시스템이 없다 — tadm이 API로 ERP · SCM · SCM 영역을 만든다(D-043). 모델 내용은 엑셀 정의서 파일(실행 중에 만듦)을 화면으로 가져와서만.
//   사전(공통표준 2025.11)에 있는 용어(고객번호 · 등록일자 — 가져올 때 이미 표준) · 사전 단어로만 분해되는 이름(부서코드 = 부서 + 코드) ·
//   사전에 없는 단어가 든 이름(빙글코드 · 사원번호 — ‘빙글’ · ‘사원’ 미등록) · 물리명이 바뀌는 행(CUST_NAME → CUST_FLNM 등)을 섞었다.
//   가져온 속성의 표준 상태는 그때 사전 기준 이름 판정이다(목업 import.html 143 · 253 · import-excel stdOf — D-180: 용어 이름 그대로면 이미 표준).
//   그래서 ‘사전에 있음’ 행(고객성명 · 고객주문일자 · 고객주문금액)은 가져올 때 조합 가능(사전 단어로만 된 이름)이고, 가져온 뒤 ② 앞에서 그 용어를 사전에 넣는다(결재 API — 준비).
// collab: 엑셀 반영 · 표준 맞추기 적용은 collab 내부 RPC로 모델에 쓴다. s25와 같이 실행 환경 변수 COLLAB_PORT · COLLAB_RPC_URL · COLLAB_RPC_SECRET_FILE(test-results/ 아래)을
//   받아 이 파일이 collab을 띄운다. 변수가 없으면 준비 단계가 ‘환경: collab RPC 미설정’으로 실패한다(skip 아님).
// 배정 단계로 미룬 칸(시험을 만들지 않음): BH-standardize-054 진행 띠(‘처음 표준화’ 띠 — apps/web에 구현이 없음, 띠를 만드는 작업 배정이 없어 S-18 · T-P2-705에서 확인 예정 — 보고).
// 판정 방식: 뒤 단계가 앞 단계 결과를 쓰므로 차례로(serial). 흐름에 꼭 필요한 값은 그 자리에서 단언하고, 목업 · 권한표 · 계약과 다른 점은 gaps에 모아
//   파일 끝 시험이 한꺼번에 판정한다(뒤 단계가 가려지지 않게 — s13 · s15 방식).
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import type { ChildProcess } from 'node:child_process';
import { expect, test, type APIRequestContext, type APIResponse, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { attrsOf, liveItems, transactAtomic } from '../../packages/model-doc/src/index';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { XLSX_MIME, defXlsx, type DefRow } from '../fixtures/model-def-data';
import { requestDict } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { CollabClient, sidOf, stopCollab, waitUntil, type CollabHandle } from './collab-server';
import { collabEnvProblem, gapExpect, loginWith, startFixedCollab, testPassword } from './support';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test.describe.configure({ mode: 'serial' });

resetScenarioBeforeAll();

const ROOT = resolve(__dirname, '../..');
const ENV = parseEnv(readFileSync(resolve(ROOT, '.env'), 'utf8'));
const BASE = `http://localhost:${process.env.WEB_PORT || ENV.WEB_PORT || 5173}`;
/** 목업 기준 스크린샷과 같은 크기 */
const VIEW = { width: 1920, height: 1080 };
const SHOT_DIR = resolve(ROOT, 'test-results/s16');

const ERP = { code: 'ERP', name: '통합ERP' };
const SCM = { code: 'SCM', name: '공급망' };
const AREA = 'S16고객';
const FILE = 'S16고객_양식.xlsx';
const VER = 1;

const col = (t: string, tl: string, c: string, cl: string, type: string, o: DefRow = {}): DefRow => ({ table_name: t, table_logical_name: tl, column_name: c, column_logical_name: cl, data_type: type, ...o });
/** 시험 정의서 — 테이블 2 · 컬럼 8(등록일자는 사전 용어지만 비대상 규칙(X-NA-RULE)에 걸리는 행 — 판정은 단언하지 않고 관찰) */
const ROWS: DefRow[] = [
  col('S16_CUST_M', '고객', 'CUST_NO', '고객번호', 'VARCHAR2', { length: '10', pk_yn: 'Y', required: 'Y' }),
  col('S16_CUST_M', '고객', 'CUST_NAME', '고객성명', 'VARCHAR2', { length: '100' }),
  col('S16_CUST_M', '고객', 'ORD_DT', '고객주문일자', 'VARCHAR2', { length: '8' }),
  col('S16_CUST_M', '고객', 'ORD_AMT', '고객주문금액', 'NUMBER', { length: '15' }),
  col('S16_CUST_M', '고객', 'DEPT_CD', '부서코드', 'VARCHAR2', { length: '10' }),
  col('S16_CUST_M', '고객', 'BG_CD', '빙글코드', 'VARCHAR2', { length: '10' }),
  col('S16_EMP_M', '사원', 'EMP_NO', '사원번호', 'VARCHAR2', { length: '10', pk_yn: 'Y', required: 'Y' }),
  col('S16_EMP_M', '사원', 'REG_DT', '등록일자', 'VARCHAR2', { length: '8' }),
];
/**
 * 가져온 뒤 사전에 넣는 용어 — 사전 단어(고객 CUST · 성명 FLNM · 주문 ORDR · 일자 YMD · 금액 AMT)로만 된 이름이라 가져올 때는 조합 가능(comb),
 * 용어가 들어온 뒤 판정은 ‘사전에 있음’(T-HAVE). 도메인은 같은 끝 단어의 사전 용어(고객명 · 주문일자 · 주문금액)와 같게.
 */
const NEW_TERMS = [
  { name: '고객성명', abbr: 'CUST_FLNM', dom: '명V100', parts: ['고객', '성명'] },
  { name: '고객주문일자', abbr: 'CUST_ORDR_YMD', dom: '연월일C8', parts: ['고객', '주문', '일자'] },
  { name: '고객주문금액', abbr: 'CUST_ORDR_AMT', dom: '금액N15', parts: ['고객', '주문', '금액'] },
] as const;
/** 사전(공통표준) 근거 — 용어 고객번호 CUST_NO, 단어 부서 · 코드(용어 부서코드는 없음), ‘빙글’ · ‘사원’은 단어 없음 + 가져온 뒤 넣는 용어(NEW_TERMS) */
const HAVE_PHYS: Record<string, { cur: string; next: string }> = { 고객성명: { cur: 'CUST_NAME', next: 'CUST_FLNM' }, 고객주문일자: { cur: 'ORD_DT', next: 'CUST_ORDR_YMD' }, 고객주문금액: { cur: 'ORD_AMT', next: 'CUST_ORDR_AMT' } };
/** 동시 편집으로 tmodin이 바꿀 대상(⑤) */
const RACE = { name: '고객주문일자', phys: 'ORDER_DT' };

type Id = 'tmod' | 'tmodin' | 'tview' | 'tadm';
const gaps: string[] = [];
const sx = gapExpect(gaps);
const notes: string[] = [];
const note = (s: string) => {
  notes.push(s);
  test.info().annotations.push({ type: '관찰', description: s });
};

const P = {} as Record<Id, Page>;
const contexts: BrowserContext[] = [];
let worker: ChildProcess | null = null;
let collab: CollabHandle | null = null;
const clients: CollabClient[] = [];
let scmAreaId = '';
let areaId = '';

const api = (id: Id): APIRequestContext => P[id].context().request;
const W = { origin: BASE };
let keyN = 0;
const idem = () => ({ ...W, 'idempotency-key': `s16-${Date.now()}-${keyN++}` });
const json = async <T>(r: APIResponse, status = 200): Promise<T> => {
  expect(r.status(), `${r.url()} — ${(await r.text()).slice(0, 300)}`).toBe(status);
  return (await r.json()) as T;
};
const codeOf = async (r: APIResponse) => {
  const t = await r.text();
  try {
    return (JSON.parse(t) as { code?: string }).code ?? '';
  } catch {
    return t.slice(0, 80);
  }
};

async function shot(id: Id, step: string): Promise<void> {
  await P[id].screenshot({ path: resolve(SHOT_DIR, `${step}-${id}.png`), fullPage: false }).catch(() => undefined);
}

interface Counts { ok: number; okapply: number; comb: number; req: number; unreg: number; rule: number; ex: number; na: number; total: number; done: number; todo: number; left: number }
interface Row { itemId: string; kind: 'attr' | 'entity'; entityId: string; entityName: string; name: string; phys: string; st: string; code: string; cand: string | null; actions: string[]; proposal: { name: string; phys: string | null; domainId: string | null } | null }
interface List { head: { state: string; stale: boolean; counts: Counts; basis: unknown }; items: Row[] }
const stdPath = (area: string, tail = '') => `/api/v1/areas/${area}/versions/${VER}/std-align${tail}`;
/** 판정 목록 — 머리가 최신(fresh · stale 아님)이 될 때까지 다시 읽는다 */
async function freshList(id: Id, area = areaId): Promise<List> {
  let last: List | null = null;
  await expect
    .poll(
      async () => {
        last = await json<List>(await api(id).get(stdPath(area)));
        return last.head.state === 'fresh' && !last.head.stale;
      },
      { timeout: 60_000, message: `${id} 판정 목록 최신` },
    )
    .toBe(true);
  return last!;
}
const attrRows = (l: List) => l.items.filter((r) => r.kind === 'attr');
const byName = (l: List, name: string) => {
  const r = attrRows(l).find((x) => x.name === name);
  if (!r) throw new Error(`판정 목록에 속성 ‘${name}’ 없음 — ${attrRows(l).map((x) => x.name).join(', ')}`);
  return r;
};
/** 칩 수(목업 칩 ‘전체 · 할 일 · …’) — 화면 문자열 그대로 비교용 */
const chipTexts = (p: Page) => p.locator('#chips .chip').evaluateAll((els) => els.map((e) => (e.textContent ?? '').replace(/\s+/g, ' ').trim()));
/** 화면 표의 행별 판정(배지) — itemId → 라벨 */
const rowBadges = (p: Page) =>
  p.locator('#rows tr[data-id]').evaluateAll((trs) => Object.fromEntries(trs.map((t) => [t.getAttribute('data-id') ?? '', (t.querySelector('.badge')?.textContent ?? '').trim()])));
const trOf = (p: Page, itemId: string) => p.locator(`#rows tr[data-id="${itemId}"]`);

async function openApi(browser: Browser, id: Id): Promise<void> {
  const ctx = await browser.newContext({ baseURL: BASE, viewport: VIEW });
  contexts.push(ctx);
  const r = await ctx.request.post('/api/v1/auth/login', { headers: W, data: { id, password: testPassword() } });
  expect(r.status(), `${id} 로그인 상태 만들기`).toBe(200);
  P[id] = await ctx.newPage();
}
async function ws(id: Id): Promise<CollabClient> {
  const r = await CollabClient.tryOpen({ url: collab!.url, name: `model:${areaId}:${VER}`, sid: await sidOf(P[id].context()) });
  expect(r.denied, `${id} collab 연결`).toBeNull();
  clients.push(r.client);
  return r.client;
}
/** 서버본(새 collab 연결로 다시 읽음)의 속성 — 이름 → 물리명 */
async function serverAttrs(id: Id): Promise<Record<string, string>> {
  const c = await ws(id);
  const out: Record<string, string> = {};
  for (const e of liveItems(c.doc).entities) for (const a of e.attrs) out[a.name] = a.phys ?? '';
  c.destroy();
  return out;
}
const step = (p: Page) => p.locator('#steps [aria-current="step"]');

test.beforeAll('collab · worker · 시스템 ERP · SCM · SCM 영역(API) · 역할별 컨텍스트', async ({ browser }) => {
  test.setTimeout(300_000);
  const envProblem = collabEnvProblem();
  if (envProblem) throw new Error(envProblem);
  mkdirSync(SHOT_DIR, { recursive: true });
  collab = await startFixedCollab();
  worker = await startImportWorker();
  await openApi(browser, 'tadm');
  for (const s of [ERP, SCM]) {
    const r = await api('tadm').post('/api/v1/systems', { headers: idem(), data: { code: s.code, name: s.name, dbms: 'Oracle', dbmsVersion: '19c', schema: s.code } });
    expect(r.status(), `시스템 ${s.code} — ${await r.text()}`).toBe(201);
  }
  scmAreaId = (await json<{ id: string }>(await api('tadm').post(`/api/v1/systems/${SCM.code}/areas`, { headers: idem(), data: { name: '공급망 기준', description: '', owner: null } }), 201)).id;
  for (const id of ['tmodin', 'tview'] as const) await openApi(browser, id);
  const ctx = await browser.newContext({ baseURL: BASE, viewport: VIEW });
  contexts.push(ctx);
  P.tmod = await ctx.newPage();
});

test.afterAll('collab · worker 끄기 · 컨텍스트 닫기', async () => {
  for (const c of clients) c.destroy();
  for (const c of contexts) await c.close().catch(() => undefined);
  stopImportWorker(worker);
  worker = null;
  await stopCollab(collab);
  collab = null;
});

test('[S-16][BH-standardize-006] ① 가져오기 → 연결 — tmod: 로그인 화면 → 엑셀 정의서 가져오기 완료 [표준 맞추기] → ?from=import 배너', async () => {
  test.setTimeout(180_000);
  const p = P.tmod;
  expect((await loginWith(p, 'tmod', testPassword())).status(), 'tmod 로그인').toBe(200);
  await p.goto(`/system?system=${ERP.code}`);
  await p.locator('#add-area').click();
  await expect(p.locator('#mo-area')).toBeVisible();
  await p.locator('#ma-name').fill(AREA);
  await p.locator('#ma-xls').click();
  await expect(p).toHaveURL((u) => u.pathname === '/import-excel' && u.searchParams.get('name') === AREA);
  await p.locator('#xi-file').setInputFiles({ name: FILE, mimeType: XLSX_MIME, buffer: await defXlsx(ROWS) });
  await expect(step(p)).toContainText('가져올 위치');
  await p.locator('#xi-next').click();
  await expect(step(p)).toContainText('검사 · 미리보기', { timeout: 60_000 });
  await expect(p.locator('#xi-next')).toBeEnabled();
  await shot('tmod', '01-import-preview');
  await p.locator('#xi-next').click();
  await expect(step(p)).toContainText('완료', { timeout: 60_000 });
  await expect(p.locator('#xi-done-t')).toHaveText(`가져왔습니다 — ${AREA} v1 작업 중`);
  await shot('tmod', '01-import-done');
  // 완료 화면의 [표준 맞추기] 버튼으로 이동(주소 직접 진입 금지 — F-605)
  await p.getByRole('link', { name: '표준 맞추기', exact: true }).click();
  await expect(p).toHaveURL((u) => u.pathname === '/standardize' && u.searchParams.get('from') === 'import' && !!u.searchParams.get('imp') && !!u.searchParams.get('area'));
  areaId = new URL(p.url()).searchParams.get('area') ?? '';
  expect(areaId, '표준 맞추기 주소의 area').not.toBe('');
  await expect(p.locator('h1')).toHaveText('표준 맞추기');
  // BH-006 엑셀 문구 — ‘엑셀 정의서 가져오기가 끝나 열었습니다 — 테이블 N · 컬럼 M · 경고 K(모델 검증에서 처리). 사전에 있는 용어는 …’
  const band = p.locator('#from-import-t');
  await sx(band, '① 배너 머리(BH-006)').toContainText('엑셀 정의서 가져오기가 끝나 열었습니다 — 테이블 2 · 컬럼 8');
  await sx(band, '① 배너 경고 수 ‘· 경고 K’ — K가 있으면 ‘(모델 검증에서 처리)’(BH-006 · 목업 121줄)').toContainText(/· 경고 \d+(\(모델 검증에서 처리\))?\./);
  await sx(band, '① 배너 안내(BH-006)').toContainText('사전에 있는 용어는 여기서 한 번에 입히고, 사전에 없는 단어 · 용어는 용어 자동분석으로 넘기세요.');
  await shot('tmod', '01-standardize');
  // 배너 근거 — 목록 API의 가져오기 요약(importId = 주소의 imp). imp가 무엇의 id인지도 기록(엑셀 가져오기 묶음이면 model-imports 200)
  const imp = new URL(p.url()).searchParams.get('imp') ?? '';
  const withImp = await json<{ import: unknown }>(await api('tmod').get(`${stdPath(areaId)}?importId=${encodeURIComponent(imp)}`));
  const asBatch = await api('tmod').get(`/api/v1/model-imports/${imp}`);
  note(`① 목록 API import(importId=imp) = ${JSON.stringify(withImp.import)} · GET /model-imports/{imp} = ${asBatch.status()}`);
  await sx(withImp.import, '① 목록 API 가져오기 요약(importId = 완료 링크 imp) 있음(BH-006 근거)').not.toBeNull();
  // BH-006 ‘짝이 맞은 기록은 쓴 뒤 지운다 — 새로 고치면 중립 문구’
  await p.reload();
  await sx(p.locator('#from-import-t'), '① 새로 고침 뒤 중립 문구(BH-006 — 한 번만)').toContainText('가져오기가 끝나 열었습니다. 가져온 구조를');
  note(`① 새로 고침 뒤 배너 = ‘${((await p.locator('#from-import-t').textContent().catch(() => '')) ?? '').trim()}’`);
});

let before: List;
test('[S-16][BH-standardize-012][BH-standardize-013][BH-standardize-014][BH-standardize-016][BH-standardize-023][BH-standardize-024][BH-standardize-025] ② 판정 — tmod: 행별 판정 · 제안 · 기본 선택 · 일괄 처리 줄 계산', async () => {
  test.setTimeout(240_000);
  const p = P.tmod;
  // 가져올 때 판정(이름 기준 — D-180): 고객번호 = 사전 용어 이름 → 이미 표준, NEW_TERMS 이름 = 조합 가능(사전 단어로만)
  const imported = await freshList('tmod');
  await sx(byName(imported, '고객번호').st, '② 가져온 고객번호 = 이미 표준(목업 import-excel stdOf — 용어 이름 그대로)').toBe('ok');
  for (const t of NEW_TERMS) await sx(byName(imported, t.name).st, `② 가져온 ${t.name} = 조합 가능(용어 넣기 전)`).toBe('comb');
  // 준비 — 가져온 뒤 사전에 그 용어를 넣는다(사전 신청 → 결재 API). 판정은 지금 사전 기준이라 ‘사전에 있음’이 된다
  await requestDict(BASE, 'S-16 가져온 뒤 용어', NEW_TERMS.map((t, i) => ({ key: `t${i}`, kind: 'term' as const, op: 'add' as const, name: t.name, abbr: t.abbr, dom: t.dom, parts: [...t.parts] })));
  await expect
    .poll(async () => {
      const l = await freshList('tmod');
      return NEW_TERMS.map((t) => byName(l, t.name).st).join(',');
    }, { timeout: 120_000, message: '② 용어를 넣은 뒤 판정 — 사전에 있음' })
    .toBe(NEW_TERMS.map(() => 'okapply').join(','));
  before = await freshList('tmod');
  note(`② API 판정 = ${attrRows(before).map((r) => `${r.name}:${r.st}:${r.code}${r.proposal ? `→${r.proposal.name}/${r.proposal.phys ?? ''}` : ''}`).join(' · ')} · 엔터티 ${before.items.filter((r) => r.kind === 'entity').map((r) => `${r.name}:${r.st}`).join(' · ')}`);
  note(`② API 칩 수 = ${JSON.stringify(before.head.counts)}`);
  // 사전 근거로 정한 판정(BH-012 · 013) — API
  for (const n of Object.keys(HAVE_PHYS)) await sx(byName(before, n).st, `② API ${n} = 사전에 있음(BH-012 T-HAVE)`).toBe('okapply');
  await sx(byName(before, '부서코드').st, '② API 부서코드 = 조합 가능(BH-012 T-COMB)').toBe('comb');
  for (const n of ['빙글코드', '사원번호']) await sx(byName(before, n).st, `② API ${n} = 미등록 단어(BH-013)`).toBe('unreg');
  await p.goto(`/standardize?area=${areaId}`);
  await expect(p.locator('#rows tr[data-id]').first()).toBeVisible({ timeout: 30_000 });
  // 화면 — 행별 배지 · 진단 · 제안(BH-012 · 013 · 014)
  for (const n of Object.keys(HAVE_PHYS)) {
    const tr = trOf(p, byName(before, n).itemId);
    await sx(tr.locator('.badge'), `② ${n} 배지 ‘사전에 있음’(BH-012)`).toHaveText('사전에 있음');
    await sx(tr.locator('td.dx'), `② ${n} 진단 ‘T-HAVE 사전에 있음’(BH-012)`).toContainText(/T-HAVE\s*사전에 있음/);
    // BH-014 · 목업 app.js 274줄 — 물리명 칸 윗줄 현재(취소선) · 아랫줄 제안(굵게)
    await sx(tr.locator('td.mono s'), `② ${n} 물리명 현재 취소선(BH-014)`).toHaveText(`현재 ${HAVE_PHYS[n]!.cur}`);
    await sx(tr.locator('td.mono b'), `② ${n} 물리명 제안 굵게(BH-014)`).toHaveText(`제안 ${HAVE_PHYS[n]!.next}`);
    await sx(tr.getByRole('checkbox'), `② ${n} 기본 체크(BH-016 — 사전에 있음)`).toBeChecked();
  }
  const comb = trOf(p, byName(before, '부서코드').itemId);
  await sx(comb.locator('.badge'), '② 부서코드 배지 ‘조합 가능’(BH-012)').toHaveText('조합 가능');
  await sx(comb.locator('td.dx'), '② 부서코드 진단 ‘T-COMB 단어 조합 가능 — 용어 신청’(BH-012)').toContainText(/T-COMB\s*단어 조합 가능 — 용어 신청/);
  await sx(comb.getByRole('checkbox'), '② 부서코드 체크 가능(BH-016)').toBeEnabled();
  await sx(comb.getByRole('checkbox'), '② 부서코드 미리 고르지 않음(BH-016 — 조합 가능)').not.toBeChecked();
  for (const [n, w] of [
    ['빙글코드', '빙글'],
    ['사원번호', '사원'],
  ] as const) {
    const tr = trOf(p, byName(before, n).itemId);
    await sx(tr.locator('.badge'), `② ${n} 배지 ‘미등록 단어’(BH-013)`).toHaveText('미등록 단어');
    await sx(tr.locator('td.dx'), `② ${n} 진단 ‘W-UNREG 미등록 단어 ‘${w}’’(BH-013)`).toContainText(`W-UNREG 미등록 단어 ‘${w}’`);
    await sx(tr, `② ${n} 이름 칸 아랫줄 ‘‘${w}’ 미등록’(BH-013)`).toContainText(`‘${w}’ 미등록`);
    await sx(tr.getByRole('checkbox'), `② ${n} 미리 고르지 않음(BH-016)`).not.toBeChecked();
    // 목업 standardize.html 181줄 — 미등록 단어 행은 제안이 없다(pr term · phys 빈 값) → 물리명 칸은 값만(BH-014)
    await sx(tr.locator('td.mono b'), `② ${n} 물리명 제안 없음(목업 181줄 · BH-014)`).toHaveCount(0);
  }
  // 일괄 처리 줄(BH-024 · 025) — 기대값은 API 판정 + BH-025 식: 모델 변경 = 고른 용어 적용 수, 남는 미준수 = 처리하지 않는 조합 가능 · 미등록
  const have = attrRows(before).filter((r) => r.st === 'okapply');
  const entHave = before.items.filter((r) => r.kind === 'entity' && r.st === 'okapply');
  const nPick = have.length + entHave.length;
  const notPicked = before.items.filter((r) => ['comb', 'unreg'].includes(r.st)).length;
  const physN = [...have, ...entHave].filter((r) => r.proposal?.phys && r.proposal.phys !== r.phys).length;
  await sx(p.locator('#sd-n'), `② ‘${nPick}건 선택’(BH-024)`).toHaveText(`${nPick}건 선택`);
  const prev = p.locator('#sd-prev');
  await sx(prev, `② 미리보기 ‘${nPick}모델 변경 · 0결재 신청 · 0후보 등록 · ${notPicked}남는 미준수’(BH-024 · 025)`).toContainText(new RegExp(`${nPick}\\s*모델 변경.*0\\s*결재 신청.*0\\s*후보 등록.*${notPicked}\\s*남는 미준수`));
  await sx(prev.locator('span', { hasText: '모델 변경' }).first(), `② 툴팁 ‘물리명 변경 ${physN}건 포함’(BH-025)`).toHaveAttribute('title', new RegExp(`물리명 변경 ${physN}건 포함`));
  await sx(p.locator('#sd-apply'), '② [선택 적용](BH-037)').toHaveText('선택 적용');
  await sx(p.locator('#sd-apply'), '② [선택 적용] 켜짐(BH-037)').not.toHaveAttribute('aria-disabled', 'true');
  // BH-023 머리 체크 — 일부만 고름이면 중간 상태
  const all = p.locator('#sd-all');
  await sx(await all.evaluate((el: HTMLInputElement) => el.indeterminate), '② 머리 체크 중간 상태(BH-023)').toBe(true);
  await shot('tmod', '02-judge');
  // BH-025 — 부서코드(조합 가능)를 고르면 기본 처리 ‘용어 신청 묶음’ → 결재 신청 1(용어 1) · 남는 미준수 1 감소 · 되돌리면 원래대로
  await comb.getByRole('checkbox').check();
  await sx(prev, '② 조합 가능 고르면 ‘1결재 신청 (용어 1)’ · 남는 미준수 -1(BH-025)').toContainText(new RegExp(`${nPick + 1}\\s*모델 변경.*1\\s*결재 신청 \\(용어 1\\).*${notPicked - 1}\\s*남는 미준수`));
  await shot('tmod', '02-judge-comb');
  await comb.getByRole('checkbox').uncheck();
  await sx(p.locator('#sd-n'), '② 되돌림 뒤 선택 수').toHaveText(`${nPick}건 선택`);
  // BH-023 — 머리 체크 클릭 = 처리 가능한 행 모두 선택 → 다시 클릭 = 모두 해제(‘처리할 행을 고르세요’ · 적용 흐리게 BH-037)
  await all.click();
  await sx(all, '② 머리 체크 = 모두 선택(BH-023)').toBeChecked();
  await all.click();
  await sx(p.locator('#sd-n'), '② 모두 해제 ‘처리할 행을 고르세요’(BH-024)').toHaveText('처리할 행을 고르세요');
  await sx(p.locator('#sd-apply'), '② 선택 없음 → 적용 흐리게(BH-037)').toHaveAttribute('aria-disabled', 'true');
  // 다시 기본 선택(사전에 있음만) — 행 체크로
  for (const r of [...have, ...entHave]) await trOf(p, r.itemId).getByRole('checkbox').check();
  await expect(p.locator('#sd-n')).toHaveText(`${nPick}건 선택`);
  // 같은 영역을 tview · tmodin이 지금 열어 둔다(④에서 ‘새로고침 없이’ 기록)
  for (const id of ['tview', 'tmodin'] as const) {
    await P[id].goto(`/standardize?area=${areaId}`);
    await expect(P[id].locator('#rows tr[data-id]').first()).toBeVisible({ timeout: 30_000 });
  }
});

test('[S-16][BH-standardize-037][BH-standardize-038][BH-standardize-039] ③ 미리보기 — tmod: [선택 적용] → ‘표준 맞추기 적용’ 창 · 물리명 변경 경고', async () => {
  const p = P.tmod;
  const have = before.items.filter((r) => r.st === 'okapply');
  const physN = have.filter((r) => r.proposal?.phys && r.proposal.phys !== r.phys).length;
  const left = before.items.filter((r) => ['comb', 'unreg'].includes(r.st)).length;
  const previewed = p.waitForResponse((r) => new URL(r.url()).pathname === stdPath(areaId, '/preview') && r.request().method() === 'POST');
  await p.locator('#sd-apply').click();
  expect((await previewed).status(), '미리보기 응답').toBe(200);
  const dlg = p.locator('#mo-apply');
  await expect(dlg).toBeVisible();
  await sx(dlg.getByRole('heading').first(), '③ 창 제목(BH-038)').toHaveText('표준 맞추기 적용');
  const sum = dlg.locator('#ap-sum');
  await sx(sum, `③ ‘모델 변경 ${have.length}건’(BH-038)`).toContainText(`모델 변경 ${have.length}건`);
  await sx(sum.locator('tr', { hasText: '└ 물리명 변경 (운영 DB 영향)' }), `③ 물리명 변경 ${physN}(BH-038)`).toContainText(String(physN));
  await sx(sum, '③ ‘결재 신청 0건(용어 0) · 후보 등록 0건’(BH-038)').toContainText('결재 신청 0건(용어 0) · 후보 등록 0건');
  await sx(sum.locator('tr', { hasText: '적용 뒤 남는 미준수' }), `③ 남는 미준수 ${left}(BH-038)`).toContainText(String(left));
  await sx(dlg.locator('#ap-phys'), '③ 물리명 경고 배너(BH-039)').toContainText('물리명 변경은 운영 DB에 영향이 있습니다. 모델에는 바로 반영되고, 운영 DB는 다음 DDL 출력에서 변경분(ALTER)으로 바뀝니다.');
  await sx(dlg.locator('#ap-undo'), '③ 되돌리기 안내(BH-038)').toContainText('용어 신청 문서와 후보 등록은 되돌려도 남습니다');
  await shot('tmod', '03-preview');
});

test('[S-16][BH-standardize-065][BH-standardize-066] ⑤ 경합 — 미리보기를 연 뒤 tmodin(다른 연결)이 대상 속성 물리명을 저장 → [적용] 순간 빼 둠 · 재검토', async () => {
  test.setTimeout(90_000);
  const p = P.tmod;
  const race = byName(before, RACE.name);
  // tmodin — 같은 문서에 collab으로 접속해 대상 속성의 물리명만 바꾼다(서버의 쓰기 검증을 거치는 실제 경로)
  const c = await ws('tmodin');
  expect(c.readOnly, 'tmodin collab 쓰기 가능(ERP 담당 모델러)').toBe(false);
  transactAtomic(c.doc, (work) => attrsOf(work, race.entityId)!.get(race.itemId)!.set('phys', RACE.phys));
  await waitUntil(() => c.acked > 0 || c.of('reject').length > 0, 20_000, 'tmodin 저장 ACK');
  expect(c.of('reject'), 'tmodin 저장 거부 없음').toEqual([]);
  c.destroy();
  // [적용] — 적용 순간 바뀐 대상이 있으면 적용하지 않고 빼 둔다(BH-066)
  const dlg = p.locator('#mo-apply');
  await dlg.locator('#ap-go').click();
  const toast = p.locator('.toast', { hasText: '그사이 바뀐 대상' }).last();
  await sx(toast, '⑤ 토스트 ‘적용하기 직전에 다시 보니 그사이 바뀐 대상 1건이 더 있습니다 — 빼 두었으니 확인하고 다시 [적용]을 누르세요’(BH-066)').toContainText(
    '적용하기 직전에 다시 보니 그사이 바뀐 대상 1건이 더 있습니다 — 빼 두었으니 확인하고 다시 [적용]을 누르세요',
  );
  await expect(dlg).toBeVisible();
  const rev = dlg.locator('#ap-rev');
  await sx(rev, '⑤ 재검토 배너 ‘열어 둔 사이 바뀐 대상 1건 — 재검토’(BH-065)').toContainText('열어 둔 사이 바뀐 대상 1건 — 재검토');
  await sx(rev, `⑤ 바뀐 값 ‘${HAVE_PHYS[RACE.name]!.cur} → ${RACE.phys}’(BH-065)`).toContainText(RACE.phys);
  const revBox = rev.getByRole('checkbox');
  await sx(revBox, '⑤ 바뀐 대상 기본 해제(BH-065)').not.toBeChecked();
  note(`⑤ 재검토 표 = ${((await rev.textContent().catch(() => '')) ?? '').replace(/\s+/g, ' ').trim().slice(0, 300)}`);
  await shot('tmod', '05-review');
});

let applied: { counts: Counts; applied: number } | null = null;
test('[S-16][BH-standardize-042][BH-standardize-067] ③ 적용 → 결과 — tmod: 다시 [적용] → 모델 화면 · 결과 알림 · 이름 · 물리명 · API 판정 수치', async () => {
  test.setTimeout(120_000);
  const p = P.tmod;
  const have = before.items.filter((r) => r.st === 'okapply');
  const dlg = p.locator('#mo-apply');
  const applyRes = p.waitForResponse((r) => new URL(r.url()).pathname === stdPath(areaId, '/apply') && r.request().method() === 'POST', { timeout: 60_000 });
  await dlg.locator('#ap-go').click();
  const res = await applyRes;
  const body = (await res.json().catch(() => ({}))) as { applied?: number; counts?: Counts; review?: unknown[] };
  expect(res.status(), `적용 응답 — ${JSON.stringify(body).slice(0, 300)}`).toBe(200);
  applied = { counts: body.counts!, applied: body.applied ?? 0 };
  note(`③ 적용 응답 applied ${body.applied} · review ${body.review?.length ?? 0} · counts ${JSON.stringify(body.counts)}`);
  await sx(body.applied, `③ 적용 수 = 고른 ${have.length} - 재검토 1`).toBe(have.length - 1);
  // BH-042 — model.html?area=<영역>로 이동
  await expect(p).toHaveURL((u) => u.pathname === '/model' && u.searchParams.get('area') === areaId, { timeout: 30_000 });
  // BH-067 — 결과 토스트 ‘… · 적용 직전 시점을 작업본 기록에 남겼습니다’ · 재검토로 남긴 수 · 적용 수
  const toast = p.locator('.toast', { hasText: '표준 맞추기' }).last();
  await sx(toast, '③ 결과 알림 적용 · 재검토 수(BH-067)').toContainText(`표준 맞추기 — 적용 ${have.length - 1}건 · 재검토로 남김 1건`);
  await sx(toast, '③ 결과 알림 ‘적용 직전 시점을 작업본 기록에 남겼습니다’(BH-067)').toContainText('적용 직전 시점을 작업본 기록에 남겼습니다');
  note(`③ 결과 알림 = ‘${((await toast.textContent().catch(() => '')) ?? '').trim()}’`);
  // BH-067의 ‘적용 뒤 남는 미준수’는 목업 463줄 알림 문구에 없다(모델 화면 복귀 안내 left — BH-042) — 알림에서는 단언하지 않는다(보고)
  // BH-042 — 넘기는 결과 left(적용 뒤 공용 판정으로 다시 센 남는 할 일 todo)가 모델 화면 복귀 안내에 쓰인다
  await sx(p.getByText(/남은 할 일 \d+건/).first(), `③ 모델 화면 복귀 안내 ‘남은 할 일 ${body.counts?.todo}건’(BH-042 left)`).toContainText(`남은 할 일 ${body.counts?.todo}건`);
  await shot('tmod', '03-applied-model');
  // 서버본 — 이름 · 물리명이 바뀌어 있음(재검토로 남긴 고객주문일자는 tmodin 값 그대로)
  const srv = await serverAttrs('tmod');
  note(`③ 서버본 속성 = ${JSON.stringify(srv)}`);
  await sx(srv['고객성명'], '③ 서버본 고객성명 물리명 CUST_FLNM').toBe('CUST_FLNM');
  await sx(srv['고객주문금액'], '③ 서버본 고객주문금액 물리명 CUST_ORDR_AMT').toBe('CUST_ORDR_AMT');
  await sx(srv['등록일자'], '③ 서버본 등록일자 그대로(비대상 — 고르지 않음)').toBe('REG_DT');
  await sx(srv[RACE.name], `③ 서버본 ${RACE.name} = tmodin 저장값(재검토로 남김)`).toBe(RACE.phys);
  await sx(srv['부서코드'], '③ 서버본 부서코드 그대로(고르지 않음)').toBe('DEPT_CD');
  // 모델 화면(새로고침 없이) — 기본은 논리 보기라 [통합](논리 · 물리)으로 바꿔 바뀐 물리명을 본다
  const both = p.locator('#lp button[data-v="A"]');
  await expect(both).toBeEnabled({ timeout: 30_000 });
  await both.click();
  await sx(p.locator('body'), '③ 모델 화면(새로고침 없이 · 통합) CUST_FLNM').toContainText('CUST_FLNM', { timeout: 15_000 });
  await sx(p.locator('body'), '③ 모델 화면(새로고침 없이 · 통합) CUST_ORDR_AMT').toContainText('CUST_ORDR_AMT');
  await shot('tmod', '03-applied-model-both');
  // 새로 열어서
  await p.goto(`/model?area=${areaId}`);
  await expect(both).toBeEnabled({ timeout: 30_000 });
  if ((await both.getAttribute('aria-pressed')) !== 'true') await both.click();
  await sx(p.locator('body'), '③ 모델 화면(새로 열기 · 통합) CUST_FLNM').toContainText('CUST_FLNM', { timeout: 30_000 });
  await sx(p.locator('body'), '③ 모델 화면(새로 열기 · 통합) CUST_ORDR_AMT').toContainText('CUST_ORDR_AMT');
  await sx(p.locator('body'), `③ 모델 화면(새로 열기 · 통합) ${RACE.phys}(재검토로 남긴 행 = tmodin 값)`).toContainText(RACE.phys);
  await shot('tmod', '03-model-reopen');
  // API 판정 수치가 바뀜 — 사전에 있음 감소 · 표준 증가, 적용 응답 counts와 같음
  // 투영(판정 머리)이 적용 결과를 따라오는지 — 머리가 ‘최신’이면서 수가 적용 응답 counts와 같아질 때까지 60초 다시 읽는다(늦게 맞춰짐 · 끝내 안 맞음을 가른다)
  const t0 = Date.now();
  let after = await freshList('tmod');
  const trail: string[] = [`0s ${after.head.state}/${after.head.stale} okapply ${after.head.counts.okapply} ok ${after.head.counts.ok}`];
  // 계약 StdAlignHead.stale — ‘머리 세대 < 지금 세대면 stale’: 적용(세대 올림) 뒤에 옛 수를 돌려주면서 최신(fresh · stale false)이라고 하면 안 된다
  if (JSON.stringify(after.head.counts) !== JSON.stringify(body.counts))
    gaps.push(`③ 적용 뒤 목록 머리가 옛 수(okapply ${after.head.counts.okapply} · ok ${after.head.counts.ok})인데 state ${after.head.state} · stale ${after.head.stale}(계약 StdAlignHead.stale — 세대가 올랐으면 stale true)`);
  while (JSON.stringify(after.head.counts) !== JSON.stringify(body.counts) && Date.now() - t0 < 60_000) {
    await p.waitForTimeout(3000);
    after = await json<List>(await api('tmod').get(stdPath(areaId)));
    trail.push(`${Math.round((Date.now() - t0) / 1000)}s ${after.head.state}/${after.head.stale} okapply ${after.head.counts.okapply} ok ${after.head.counts.ok}`);
  }
  note(`③ 적용 뒤 API 칩 수 = ${JSON.stringify(after.head.counts)} · 다시 읽기 ${trail.length}회(${trail.slice(0, 3).join(' → ')}${trail.length > 3 ? ` … ${trail.at(-1)}` : ''})`);
  await sx(after.head.counts.okapply, '③ 적용 뒤 사전에 있음 수 감소').toBe(before.head.counts.okapply - (have.length - 1));
  await sx(after.head.counts.ok, '③ 적용 뒤 표준 수 증가').toBe(before.head.counts.ok + (have.length - 1));
  await sx(after.head.counts, '③ 목록 머리 수 = 적용 응답 counts(공용 판정)').toEqual(body.counts);
  for (const n of ['고객성명', '고객주문금액']) await sx(byName(after, n).st, `③ 적용 뒤 ${n} = 표준`).toBe('ok');
});

test('[S-16][BH-standardize-059] ④ 다른 사람 화면 같은 판정 — tview · tmodin: 열어 둔 화면(기록) · 새로 연 화면의 칩 수 · 행 판정 = tmod', async () => {
  test.setTimeout(120_000);
  const p = P.tmod;
  await p.goto(`/standardize?area=${areaId}`);
  await expect(p.locator('#rows tr[data-id]').first()).toBeVisible({ timeout: 30_000 });
  await expect(p.locator('#head-stale')).toHaveCount(0, { timeout: 30_000 });
  const modChips = await chipTexts(p);
  const modRows = await rowBadges(p);
  note(`④ tmod 칩 = ${modChips.join(' | ')}`);
  for (const id of ['tview', 'tmodin'] as const) {
    const q = P[id];
    // 새로고침 없이(②에서 열어 둔 화면) — 구현대로 기록만
    await q.waitForTimeout(3000);
    const live = await chipTexts(q);
    note(`④ ${id} 열어 둔 화면(새로고침 없이) 칩 = ${live.join(' | ')} — tmod와 ${JSON.stringify(live) === JSON.stringify(modChips) ? '같음' : '다름'}`);
    await shot(id, '04-live');
    // 새로 연 화면 — 반드시 같아야 한다
    await q.goto(`/standardize?area=${areaId}`);
    await expect(q.locator('#rows tr[data-id]').first()).toBeVisible({ timeout: 30_000 });
    await expect(q.locator('#head-stale')).toHaveCount(0, { timeout: 30_000 });
    const reopened = await chipTexts(q);
    note(`④ ${id} 새로 연 화면 칩 = ${reopened.join(' | ')}`);
    await sx(reopened, `④ ${id} 새로 연 화면 칩 수 = tmod(BH-059)`).toEqual(modChips);
    await sx(await rowBadges(q), `④ ${id} 새로 연 화면 행별 판정 = tmod(BH-059)`).toEqual(modRows);
    const l = await freshList(id);
    await sx(l.head.counts, `④ ${id} API 칩 수 = 적용 결과 counts(BH-059)`).toEqual(applied?.counts);
    await shot(id, '04-reopen');
  }
});

test('[S-16][BH-standardize-046][BH-standardize-047][BH-standardize-023][BH-standardize-037] ⑥ 거부 — tview(조회만) · tmodin(담당 시스템 아님 — SCM): 배너 · 편집 요소 숨김 · 미리보기 · 적용 API 거부', async () => {
  test.setTimeout(120_000);
  // tmod 미리보기(변경 없음 — 확인용)로 실제 본문 · basis · was를 얻어 거부 경로에 그대로 쓴다
  const cur = await freshList('tmod');
  const target = byName(cur, '부서코드');
  const pick = { itemId: target.itemId, kind: target.kind, action: 'keep_ex', why: 'S16 거부 확인' };
  const pv = await json<{ basis: unknown; changes: Array<{ itemId: string; was: unknown }> }>(await api('tmod').post(stdPath(areaId, '/preview'), { headers: idem(), data: { picks: [pick] } }));
  const was = pv.changes.find((c) => c.itemId === target.itemId)?.was ?? {};
  const applyBody = { basis: pv.basis, picks: [{ ...pick, was }] };
  const codes: Record<string, string> = {};

  // tview — BH-046 배너 + 판정 목록만(행 체크 · 처리 선택 · 일괄 처리 줄 숨김)
  const v = P.tview;
  await v.goto(`/standardize?area=${areaId}`);
  await expect(v.locator('#rows tr[data-id]').first()).toBeVisible({ timeout: 30_000 });
  await sx(v.locator('#ro-band'), '⑥ tview 배너 ‘조회 전용 — 표준 맞추기는 모델러 역할만 할 수 있습니다.’(BH-046)').toContainText('조회 전용 — 표준 맞추기는 모델러 역할만 할 수 있습니다.');
  await sx(v.locator('#ro-band').getByRole('link', { name: '모델로', exact: true }), '⑥ tview [모델로](BH-046)').toHaveAttribute('href', `/model?area=${areaId}`);
  await sx(v.locator('#rows input[type="checkbox"]'), '⑥ tview 행 체크 없음(BH-046)').toHaveCount(0);
  await sx(v.locator('#sd-all'), '⑥ tview 머리 체크 없음(BH-046 · 023)').toHaveCount(0);
  await sx(v.locator('#rows select'), '⑥ tview 처리 선택 없음(BH-046)').toHaveCount(0);
  await sx(v.locator('#sd-bar'), '⑥ tview 일괄 처리 줄 없음(BH-046)').toHaveCount(0);
  await sx(v.locator('#sd-apply'), '⑥ tview [선택 적용] 없음(BH-046 · 037)').toHaveCount(0);
  await shot('tview', '06-readonly');
  for (const [k, call] of [
    ['tview 미리보기', () => api('tview').post(stdPath(areaId, '/preview'), { headers: idem(), data: { picks: [pick] } })],
    ['tview 적용', () => api('tview').post(stdPath(areaId, '/apply'), { headers: idem(), data: applyBody })],
  ] as const) {
    const r = await call();
    codes[k] = `${r.status()} ${await codeOf(r)}`;
    await sx(r.status(), `⑥ ${k} API 403(model.edit 없음)`).toBe(403);
  }

  // tmodin — SCM 영역(담당 시스템 아님): BH-047 배너 + 담당 시스템 추가 요청 + 편집 요소 숨김
  const m = P.tmodin;
  await m.goto(`/standardize?area=${scmAreaId}`);
  await expect(m.locator('h1')).toHaveText('표준 맞추기');
  await sx(m.locator('#ro-band'), `⑥ tmodin(SCM) 배너 ‘조회 전용 — 내 담당 시스템에 ${SCM.name}이 없어 조회만 할 수 있습니다.’(BH-047)`).toContainText(`조회 전용 — 내 담당 시스템에 ${SCM.name}이 없어 조회만 할 수 있습니다.`);
  await sx(m.locator('#ro-band').getByRole('link', { name: '담당 시스템 추가 요청', exact: true }), '⑥ tmodin 담당 시스템 추가 요청 링크(BH-047)').toHaveAttribute('href', /^\/mypage\?req=sys&sys=/);
  await sx(m.locator('#ro-band').getByRole('link', { name: '모델로', exact: true }), '⑥ tmodin [모델로](BH-047)').toHaveAttribute('href', `/model?area=${scmAreaId}`);
  await sx(m.locator('#sd-all'), '⑥ tmodin 머리 체크 없음(BH-047 편집 요소 숨김)').toHaveCount(0);
  await sx(m.locator('#sd-bar'), '⑥ tmodin 일괄 처리 줄 없음(BH-047)').toHaveCount(0);
  await sx(m.locator('#sd-empty'), '⑥ tmodin ‘처리할 미준수가 없습니다’ 줄도 없음(BH-047 — 편집 요소)').toHaveCount(0);
  await shot('tmodin', '06-scm-readonly');
  const scmPick = { itemId: target.itemId, kind: 'attr', action: 'keep_ex', why: 'S16 담당 밖 확인' };
  for (const [k, call] of [
    ['tmodin(SCM) 미리보기', () => api('tmodin').post(stdPath(scmAreaId, '/preview'), { headers: idem(), data: { picks: [scmPick] } })],
    ['tmodin(SCM) 적용', () => api('tmodin').post(stdPath(scmAreaId, '/apply'), { headers: idem(), data: { basis: pv.basis, picks: [{ ...scmPick, was }] } })],
  ] as const) {
    const r = await call();
    codes[k] = `${r.status()} ${await codeOf(r)}`;
    await sx(r.status(), `⑥ ${k} API 403(담당 시스템 아님)`).toBe(403);
  }
  // 대조 — tmod는 SCM 영역 자체가 403(외주 · 범위 밖), tmodin은 SCM 목록 조회 200(model.view = 내부 기관 전체)
  const ml = await api('tmodin').get(stdPath(scmAreaId));
  codes['tmodin(SCM) 목록'] = `${ml.status()}`;
  await sx(ml.status(), '⑥ tmodin(SCM) 목록 조회 200(model.view)').toBe(200);
  const tl = await api('tmod').get(stdPath(scmAreaId));
  codes['tmod(SCM) 목록'] = `${tl.status()} ${await codeOf(tl)}`;
  // 거부가 아무것도 바꾸지 않았다
  const now = await freshList('tmod');
  await sx(byName(now, '부서코드').st, '⑥ 거부 뒤 부서코드 판정 그대로(예외 아님)').toBe('comb');
  await sx(now.head.counts, '⑥ 거부 뒤 칩 수 그대로').toEqual(cur.head.counts);
  note(`⑥ API 코드 = ${JSON.stringify(codes)}`);
});

test('[S-16] 목업 · 권한표 · 계약 대조 판정 — 앞 단계에서 모은 차이가 없어야 한다', async () => {
  for (const n of notes) console.log(`[관찰] ${n}`);
  expect(gaps, gaps.join('\n')).toEqual([]);
});
