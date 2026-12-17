// T-P2-G6B16 P2 끝 관문 보강 (C) — 표준 맞추기 · 모델 검증 · 확정 신청 · DDL · 산출물 · 시스템 홈 · 설정 행 E2E.
// 행: ST-R07 · MD-52 · MD-53 · MD-54 · PN-39 · DG-R04 · PN-38 · OUT-R01 · UIR-02 · ST-R09 · R-14 · SC-38 · OUT-R04 · ST-R08 · MD-55 · SC-30 · R-18 · R-19 · R-20 · SC-40 · SC-41 · MD-40 · ST-R02 · PH-R03.
// 기대 근거(목업 = 사양 — 구현에서 베끼지 않음):
// - standardize.html: 칩 · 진단 열 · 일괄 막대 56 ~ 60 · 적용 창 80 ~ 89(‘표준 맞추기 적용’ · 모델 변경 n건 · [적용]) · 적용 뒤 알림 463(‘표준 맞추기 — 적용 n건 · 재검토로 남김 m건’).
// - model.html: 모델 검증 패널 144 ~ 150 · 1284 · 확정 신청 패널(#pn-confirm — 결재선 · 참조자 · 예외 목록) 160 ~ 175 · 확정 신청 버튼 44 · 493.
// - ddl.html: 툴바 28 ~ 40(기준 · 범위 * · 프리셋 · 인코딩 UTF-8) · 출력 전 점검 · 내려받기 파일 이름 334(<스키마>_<영역>_v<판>.sql) · 토스트 338(‘… 줄 · UTF-8 · 감사 로그에 기록’).
// - outputs.html: 카드 7종 · 옵션 패널(범위 · 기준 버전 · 형식 · 양식) · 최근 산출물.
// - system.html: 이름 · DBMS 배지 · 요약(k-areas · k-final) · 업무 영역 목록 · [새 업무 영역](mo-area) · 영역 정보 수정(mo-aedit).
// - settings.html: 기관 탭 58 ~ 95(기관 정보 · 결재 · 결재선 템플릿 · 자기 승인 · 메일 · 도메인 그룹) · 시스템 탭 100 ~ 124(DBMS 읽기 전용 + 안내 · 명명 템플릿 · 미리보기 · 타입 매핑 · 모델 확정 최종 승인).
// - 권한: packages/rules PERMS(out.export = modeler · da · owner · auditor, area.create · area.manage · rules.edit) · docs/ux/review/resolution-rbac-r2.md R-14 · R-18 ~ R-20.
// collab · 읽기 worker는 이 파일이 띄우고 끈다(표준 맞추기 적용 = collab 묶음 · 가져오기 · 판정 · 산출물 작업). 데이터는 화면 · API로만(DB 직접 쓰기 없음).
// 구현이 기대와 다르면 실패로 둔다(skip · fixme 없음).
import { randomUUID } from 'node:crypto';
import type { ChildProcess } from 'node:child_process';
import ExcelJS from 'exceljs';
import { expect, request, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { XLSX_MIME, defXlsx, type DefRow } from '../fixtures/model-def-data';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { stopCollab, type CollabHandle } from '../scenarios/collab-server';
import { basketWords, collabEnvProblem, confirmAdminRequest, openAs, startFixedCollab, submitBasket, testPassword } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 }, acceptDownloads: true });

const BASE = `http://localhost:${process.env.WEB_PORT || 5173}`;
let collab: CollabHandle | null = null;
let worker: ChildProcess | null = null;
let cfArea = ''; // 표준 용어만 — 표준 맞추기 → 확정 신청 → 승인
let judgeArea = ''; // 판정 사유 확인용(사전에 없는 이름 · 엔터티 용어 없음)
let rqArea = '';

test.afterAll('collab · worker 끄기', async () => {
  stopImportWorker(worker);
  worker = null;
  const h = collab;
  collab = null;
  await stopCollab(h);
});
resetScenarioBeforeAll();

async function apiAs(id: string): Promise<APIRequestContext> {
  const ctx = await request.newContext({ baseURL: BASE, extraHTTPHeaders: { origin: BASE } });
  const r = await ctx.post('/api/v1/auth/login', { data: { id, password: testPassword() } });
  expect(r.status(), `${id} 로그인`).toBe(200);
  return ctx;
}
const key = () => ({ 'idempotency-key': randomUUID() });
const col = (t: string, tl: string, c: string, cl: string, type: string, o: DefRow = {}): DefRow => ({ table_name: t, table_logical_name: tl, column_name: c, column_logical_name: cl, data_type: type, ...o });
async function importArea(mod: APIRequestContext, name: string, rows: DefRow[]): Promise<string> {
  const up = await mod.post('/api/v1/systems/ERP/model-imports', { headers: key(), multipart: { target: 'new_area', areaName: name, file: { name: `${name}.xlsx`, mimeType: XLSX_MIME, buffer: await defXlsx(rows) } } });
  expect(up.status(), await up.text()).toBe(202);
  const id = ((await up.json()) as { id: string }).id;
  let b: { status: string; rev: number; areaId: string | null } = { status: 'reading', rev: 0, areaId: null };
  await expect.poll(async () => (b = ((await (await mod.get(`/api/v1/model-imports/${id}`)).json()) as { batch: typeof b }).batch).status, { timeout: 60_000 }).toBe('ready');
  const plan = (await (await mod.get(`/api/v1/model-imports/${id}/plan`)).json()) as { planSeq: number };
  const c = await mod.post(`/api/v1/model-imports/${id}/commit`, { headers: { 'if-match': String(b.rev), ...key() }, data: { planSeq: plan.planSeq } });
  expect(c.status(), await c.text()).toBe(200);
  b = ((await (await mod.get(`/api/v1/model-imports/${id}`)).json()) as { batch: typeof b }).batch;
  return b.areaId!;
}
async function judged(mod: APIRequestContext, area: string): Promise<void> {
  await expect
    .poll(async () => ((await (await mod.get(`/api/v1/areas/${area}/versions/1/std-align`)).json()) as { head: { state: string } }).head.state, { timeout: 90_000 })
    .toBe('fresh');
}
const D = '고객의 기본 정보를 관리한다';
const CF_ROWS: DefRow[] = [
  col('G16C_CUST_M', '고객', 'CUST_NO', '고객번호', 'V', { length: '10', pk_yn: 'Y', required: 'Y', table_description: D, description: '고객을 구별하는 번호' }),
  col('G16C_CUST_M', '고객', 'CUST_NM', '고객명', 'V', { length: '100', table_description: D, description: '고객의 이름' }),
  col('G16C_CUST_M', '고객', 'REG_YMD', '등록일자', 'V', { length: '8', table_description: D, description: '고객을 등록한 날짜' }),
];
const JG_ROWS: DefRow[] = [
  col('G16J_X_M', '뷁쀍', 'BW_ID', '뷁쀍아이디', 'V', { length: '10', pk_yn: 'Y', required: 'Y' }),
  col('G16J_X_M', '뷁쀍', 'CUST_AMT', '고객금액', 'N', { length: '15' }),
];

test.beforeAll('준비 — collab · worker · 시스템 ERP · RQMS · 가져오기 영역 둘 · 판정', async () => {
  test.setTimeout(300_000);
  const problem = collabEnvProblem();
  expect(problem, problem ?? '').toBeNull();
  collab = await startFixedCollab();
  worker = await startImportWorker();
  const adm = await apiAs('tadm');
  for (const [code, name] of [['ERP', '통합ERP'], ['RQMS', '요구사항관리']] as const) {
    const s = await adm.post('/api/v1/systems', { headers: key(), data: { code, name, dbms: 'Oracle', dbmsVersion: '19c', schema: code } });
    expect(s.status(), await s.text()).toBe(201);
  }
  const a = await adm.post('/api/v1/systems/RQMS/areas', { headers: key(), data: { name: '요구사항', description: '' } });
  expect(a.status(), await a.text()).toBe(201);
  rqArea = ((await a.json()) as { id: string }).id;
  await adm.dispose();
  const mod = await apiAs('tmod');
  cfArea = await importArea(mod, 'G16 고객', CF_ROWS);
  judgeArea = await importArea(mod, 'G16 판정', JG_ROWS);
  await judged(mod, cfArea);
  await judged(mod, judgeArea);
  await mod.dispose();
});

async function openModel(p: Page, area: string): Promise<void> {
  await p.goto(`/model?area=${area}`);
  await expect(p.locator('#ver')).toBeVisible({ timeout: 30_000 });
  await p.waitForLoadState('networkidle');
}
const rowOf = (p: Page, ent: string, attr: string) => p.locator('#rows tr').filter({ has: p.locator(`select[aria-label="${ent}.${attr} 처리 방법"]`) });

/**
 * ‘사전에 있음’(okapply · T-HAVE) 준비(D-180 결정 2) — 가져온 속성은 이름이 사전 용어와 같으면 이미 표준(s=ok — 목업 import.html 253 stdOf)이라
 * 사전에 있음 행이 생기지 않는다. 그래서 용어 이름 뒤에 DRAFT를 붙인 이름으로 가져온 뒤(draftRows), 모델 화면에서 그 속성 이름을
 * 용어를 고르지 않고 용어 이름으로 고쳐 입력한다(typeNames — 입력 칸에서 Tab으로 떠남 = 용어 없는 입력 → 미등록 s='unreg', 물리명 · 타입은 그대로:
 * ModelPage attrCommit · NameAssist onBlur · 목업 model.html commitAttr 1873 ‘용어 없이 입력’).
 * 판정(목업 app.js stdJudge · rules std-judge): 미등록 표시는 다시 분해 → 단어가 모두 있고 같은 이름 용어가 있으면 사전에 있음(T-HAVE).
 */
const DRAFT = '초안';
const draftRows = (rows: DefRow[]): DefRow[] => rows.map((r) => ({ ...r, column_logical_name: `${r.column_logical_name}${DRAFT}` }));
const attrRow = (p: Page, name: string) =>
  p.locator('.react-flow__node-entity .node .ar[data-a]').filter({ has: p.locator('.n', { hasText: new RegExp(`^${name}( \\(FK\\))?$`) }) });
async function typeNames(p: Page, area: string, names: string[]): Promise<void> {
  await openModel(p, area);
  for (const n of names) {
    await attrRow(p, `${n}${DRAFT}`).dblclick();
    const inp = p.getByRole('combobox', { name: '속성 이름' });
    await expect(inp).toHaveValue(`${n}${DRAFT}`);
    await inp.fill(n);
    await inp.press('Tab');
    await expect(inp).toBeHidden();
    await expect(attrRow(p, n)).toHaveCount(1);
  }
  await dictRows(p, area, names);
}
/** 판정이 그 속성들(names)을 사전에 있음(okapply)으로 볼 때까지 기다린다(최신 판정) */
async function dictRows(p: Page, area: string, names: string[]): Promise<void> {
  await expect
    .poll(async () => {
      const r = (await (await p.request.get(`/api/v1/areas/${area}/versions/1/std-align?limit=200`)).json()) as { head: { state: string }; items: Array<{ name: string; st: string }> };
      return r.head.state === 'fresh' && names.every((n) => r.items.some((x) => x.name === n && x.st === 'okapply'));
    }, { timeout: 90_000, message: `사전에 있음 판정(${names.join(', ')})` })
    .toBe(true);
}

/** 표준 맞추기에서 ‘사전에 있음’ 행을 골라(attrs = ‘엔터티.속성’ 목록, 없으면 모두) 적용 → 모델로 돌아감 · 알림 글 */
async function applyDictRows(p: Page, area: string, attrs?: Array<[string, string]>): Promise<string> {
  await p.goto(`/standardize?area=${area}`);
  await p.locator('#chips').getByRole('button', { name: /^사전에 있음/ }).click();
  await expect(p.locator('#rows tr').first()).toBeVisible();
  if (attrs) {
    // 목업 standardize.html 288: ‘사전에 있음’ 행은 기본으로 체크돼 있다 — 먼저 모두 풀고 대상 행만 체크한다
    //   기본 체크는 행이 그려진 조금 뒤에 들어온다 — ‘고를 수 있는 행이 모두 체크됨’이 될 때까지 기다린 다음에 푼다
    const on = p.locator('#rows input[type="checkbox"]:checked');
    const can = p.locator('#rows input[type="checkbox"]:not([disabled])');
    await expect.poll(async () => [await can.count() > 0, (await on.count()) === (await can.count())], { timeout: 15_000, message: '사전에 있음 행 기본 체크' }).toEqual([true, true]);
    console.log(`[G6B16] 표준 맞추기(${area}) 사전에 있음 기본 체크 수 = ${await on.count()} / 고를 수 있는 행 ${await can.count()}`);
    for (let n = await on.count(); n > 0; n = await on.count()) await on.first().uncheck();
    await expect(on).toHaveCount(0);
    for (const [e, a] of attrs) await rowOf(p, e, a).locator('input[type="checkbox"]').check();
    await expect(on).toHaveCount(attrs.length);
    await expect(p.locator('#sd-n')).toContainText(new RegExp(`(^|\\D)${attrs.length}건 선택`));
  } else {
    await p.locator('#sd-all').click();
    if (!(await p.locator('#sd-all').isChecked())) for (const c of await p.locator('#rows input[type="checkbox"]:not([disabled])').all()) await c.check();
    await expect(p.locator('#sd-n')).toContainText(/[1-9]\d*건 선택/);
  }
  await p.locator('#sd-apply').click();
  const dlg = p.getByRole('dialog', { name: '표준 맞추기 적용' });
  await expect(dlg).toBeVisible();
  await expect(dlg).toContainText(/모델 변경 \d+건/);
  await dlg.getByRole('button', { name: '적용', exact: true }).click();
  const t = p.locator('.toast').filter({ hasText: '표준 맞추기 — 적용' }).last();
  await expect(t).toBeVisible({ timeout: 30_000 });
  return ((await t.textContent()) ?? '').trim();
}
/** 결재 승인(API — 준비 단계): tda → (남으면) town */
async function approveAll(id: string): Promise<void> {
  let step = '';
  for (const who of ['tda', 'town']) {
    const c = await apiAs(who);
    const g = await c.get(`/api/v1/approvals/${id}`);
    if (g.ok()) {
      const d = (await g.json()) as { rev: number; actions?: Record<string, boolean>; myTurn?: boolean };
      if (d.actions?.approve || d.myTurn) {
        const r = await c.post(`/api/v1/approvals/${id}/approve`, { headers: { 'If-Match': String(d.rev) }, data: { why: 'G6B16 준비 승인' } });
        expect(r.status(), `${who} 승인 — ${await r.text()}`).toBe(200);
        step = ((await r.json()) as { step: string }).step;
      }
    }
    await c.dispose();
    if (step === 'done') break;
  }
  expect(step, `문서 ${id} 승인 완료`).toBe('done');
}
/** 감사 로그(화면 /audit가 쓰는 API) — 찾는 말로 거른 행 */
type AuditEv = { act: string; target: string; why: string; actor: { id: string | null } };
async function auditRows(p: Page, q: string): Promise<AuditEv[]> {
  const r = await p.request.get(`/api/v1/audit/events?q=${encodeURIComponent(q)}&limit=50`);
  expect(r.status(), await r.text()).toBe(200);
  return ((await r.json()) as { items: AuditEv[] }).items;
}
/** 표준 용어만으로 된 영역(테이블 접두 prefix) — 가져오기 + 판정 */
const stdRows = (pre: string, withOrder = false): DefRow[] => [
  ...CF_ROWS.map((r) => ({ ...r, table_name: `${pre}_CUST_M` })),
  ...(withOrder
    ? [
        col(`${pre}_ORD_M`, '주문', 'ORDR_NO', '주문번호', 'V', { length: '50', pk_yn: 'Y', required: 'Y', table_description: '주문 정보를 관리한다', description: '주문을 구별하는 번호' }),
        col(`${pre}_ORD_M`, '주문', 'ORDR_YMD', '주문일자', 'V', { length: '8', table_description: '주문 정보를 관리한다', description: '주문한 날짜' }),
      ]
    : []),
];
/** draft = 속성 이름에 DRAFT를 붙여 가져온다(사전에 있음 준비 — typeNames로 용어 이름을 입력할 영역) */
async function stdArea(name: string, pre: string, withOrder = false, draft = false): Promise<string> {
  const mod = await apiAs('tmod');
  const area = await importArea(mod, name, draft ? draftRows(stdRows(pre, withOrder)) : stdRows(pre, withOrder));
  await judged(mod, area);
  await mod.dispose();
  return area;
}
/** 확정 신청(API — 저장 순번이 어긋나면 서버가 준 순번으로 한 번 더) → 결재 문서 */
async function submitApi(area: string, why: string): Promise<string> {
  const mod = await apiAs('tmod');
  const vs = ((await (await mod.get(`/api/v1/areas/${area}/versions`)).json()) as { items: Array<{ ver: number; rev: number; state: string }> }).items;
  const v = vs.find((x) => x.state === 'edit')!;
  const post = (seq: number) => mod.post(`/api/v1/areas/${area}/versions/${v.ver}/submit`, { headers: key(), data: { expectedRev: v.rev, expectedSeq: seq, title: why, why } });
  let r = await post(0);
  if (r.status() === 409) {
    const b = (await r.json()) as { code?: string; detail?: { frozenSeq?: number } };
    if (b.code === 'CONFLICT_STALE_REVISION' && typeof b.detail?.frozenSeq === 'number') r = await post(b.detail.frozenSeq);
  }
  expect(r.status(), `확정 신청 — ${await r.text()}`).toBe(201);
  const id = ((await r.json()) as { docId: string }).docId;
  await mod.dispose();
  return id;
}
/** 확정본이 있는 영역(테이블 2개 — 고객 · 주문) — 작업자마다 한 번 만든다(이 시험들의 전제 준비, 실패하면 그 시험이 실패) */
const confirmedBy = new Map<string, Promise<string>>();
/** pre = 테이블 접두 — 산출물을 만드는 시험은 자기 접두(자기 영역)를 써서 다른 시험의 최근 산출물 행과 섞이지 않게 한다 */
function confirmedArea(browser: Browser, pre = 'G16F'): Promise<string> {
  let made = confirmedBy.get(pre);
  if (!made) {
    made = (async () => {
      // 가져온 속성은 모두 사전 용어 이름이라 이미 표준(s=ok — D-180) — 표준 맞추기 없이 바로 확정 신청한다
      const area = await stdArea(`G16 확정 ${pre}`, pre, true);
      const p = await openAs(browser, BASE, 'tmod');
      const st = (await (await p.request.get(`/api/v1/areas/${area}/versions/1/std-align?limit=200`)).json()) as { items: Array<{ name: string; st: string }> };
      expect(st.items.filter((x) => ['고객번호', '고객명', '등록일자', '주문번호', '주문일자'].includes(x.name)).map((x) => x.st), '확정 준비 — 속성 5개 표준').toEqual(['ok', 'ok', 'ok', 'ok', 'ok']);
      await p.context().close();
      await approveAll(await submitApi(area, `G6B16 확정본 준비 ${pre}`));
      return area;
    })();
    confirmedBy.set(pre, made);
  }
  return made;
}

test.describe('표준 맞추기 · 확정 신청 · 확정본 DDL · 산출물(각 시험이 자기 영역을 준비)', () => {
  test('[ST-R07] 표준 맞추기 — 4상태 칩 · 진단 열, 사전에 있음 행을 모두 골라 미리보기(적용 창 · 모델 변경 n건) → [적용] → ‘적용 n건 · 재검토로 남김 0건’ 알림 · 사전에 있음 0', async ({ browser }) => {
    test.setTimeout(180_000);
    const cfArea = await stdArea('G16 맞추기', 'G16A', false, true);
    const p = await openAs(browser, BASE, 'tmod');
    await typeNames(p, cfArea, ['고객번호', '고객명', '등록일자']);
    await p.goto(`/standardize?area=${cfArea}`);
    for (const c of ['표준', '사전에 있음', '조합 가능', '미등록 단어']) await expect(p.locator('#chips').getByRole('button', { name: new RegExp(`^${c} \\d+`) })).toBeVisible();
    // 진단 열 — 행마다 진단 코드 · 문구(목업 standardize.html 178 · 187: T-HAVE ‘사전에 있음 <용어 id>’)
    await expect(rowOf(p, '고객', '고객번호')).toContainText('T-HAVE');
    const msg = await applyDictRows(p, cfArea);
    expect(msg).toMatch(/표준 맞추기 — 적용 [1-9]\d*건 · 재검토로 남김 0건/);
    await expect(p).toHaveURL(/\/model\?area=/);
    // 서버 판정 다시 — 사전에 있음 0
    await p.goto(`/standardize?area=${cfArea}`);
    // TP3025-02: 판정을 읽기 전에는 칩 수가 모두 0으로 그려진다(StandardizePage 칩 수 = head 없으면 0) — ‘사전에 있음 0’만 먼저 보면 로딩 중에 통과하고
    // ‘표준’ 건수는 기본 5초만 기다려 G6 부하에서 실패했다(D-093 실행). 판정이 읽혀 ‘표준’이 1 이상인 것부터 기다린 뒤, 최신 판정(진행 중 표시 없음)에서 둘 다 본다
    await expect(p.locator('#chips').getByRole('button', { name: /^표준 [1-9]/ })).toBeVisible({ timeout: 60_000 });
    await expect(p.locator('#chips').getByRole('button', { name: /^사전에 있음 0/ })).toBeVisible({ timeout: 60_000 });
    await expect(p.locator('#head-stale')).toBeHidden({ timeout: 60_000 });
    await expect(p.locator('#chips').getByRole('button', { name: /^사전에 있음 0/ })).toBeVisible();
    await expect(p.locator('#chips').getByRole('button', { name: /^표준 [1-9]/ })).toBeVisible();
    await p.context().close();
  });

  test('[MD-52] 선택한 변경 반영 — 사전에 있음 세 행 중 고객번호 하나만 골라 적용 → 그 속성만 용어 값(물리명 CUST_NO · 표준), 고르지 않은 두 행은 그대로(사전에 있음), 적용 직전 시점이 작업본 기록에 남는다', async ({ browser }) => {
    test.setTimeout(180_000);
    // 가져온 컬럼명은 일부러 사전 약어와 다르게 둔다(CUST_NUM · CUST_NAME · REG_DATE) — 적용 뒤 값이 입력값이 아니라 사전에서 왔는지 가른다
    const api = await apiAs('tmod');
    const area = await importArea(api, 'G16 일부적용', draftRows([
      col('G16B_CUST_M', '고객', 'CUST_NUM', '고객번호', 'V', { length: '10', pk_yn: 'Y', required: 'Y', table_description: D, description: '고객을 구별하는 번호' }),
      col('G16B_CUST_M', '고객', 'CUST_NAME', '고객명', 'V', { length: '100', table_description: D, description: '고객의 이름' }),
      col('G16B_CUST_M', '고객', 'REG_DATE', '등록일자', 'V', { length: '8', table_description: D, description: '고객을 등록한 날짜' }),
    ]));
    await judged(api, area);
    // 기대 물리명 = 사전(공통표준 용어 ‘고객번호’)의 영문약어명 — 사전 검색 API에서 읽는다
    const sr = await api.get(`/api/v1/dictionary/search?q=${encodeURIComponent('고객번호')}`);
    expect(sr.status(), await sr.text()).toBe(200);
    const term = ((await sr.json()) as { items: Array<{ kind: string; name: string; abbr: string }> }).items.find((x) => x.kind === 'term' && x.name === '고객번호');
    expect(term?.abbr, '사전 용어 고객번호의 약어').toBeTruthy();
    expect(term!.abbr).not.toBe('CUST_NUM');
    await api.dispose();
    const p = await openAs(browser, BASE, 'tmod');
    // 용어 이름으로 가져오면 이미 표준(s=ok — 목업 import.html 253 stdOf · D-180) — 다른 이름으로 가져와 모델 화면에서 용어를 고르지 않고 용어 이름을 입력해 사전에 있음으로 둔다
    await typeNames(p, area, ['고객번호', '고객명', '등록일자']);
    // 적용 전 기준: 세 행 모두 사전에 있음 · 물리명은 가져온 값
    type Row = { name: string; phys: string | null; st: string };
    const rows = async () => ((await (await p.request.get(`/api/v1/areas/${area}/versions/1/std-align?limit=200`)).json()) as { items: Row[] }).items;
    const pick = (list: Row[]) => list.filter((x) => ['고객명', '고객번호', '등록일자'].includes(x.name)).map((x) => [x.name, x.phys, x.st]).sort();
    expect(pick(await rows())).toEqual([['고객명', 'CUST_NAME', 'okapply'], ['고객번호', 'CUST_NUM', 'okapply'], ['등록일자', 'REG_DATE', 'okapply']]);
    const msg = await applyDictRows(p, area, [['고객', '고객번호']]);
    expect(msg).toMatch(/표준 맞추기 — 적용 1건 · 재검토로 남김 0건/);
    await expect.poll(async () => (await rows()).find((x) => x.name === '고객번호')?.st, { timeout: 60_000 }).toBe('ok');
    // 고른 행만 사전 값으로 · 고르지 않은 두 행은 값 · 상태 모두 그대로
    expect(pick(await rows())).toEqual([['고객명', 'CUST_NAME', 'okapply'], ['고객번호', term!.abbr, 'ok'], ['등록일자', 'REG_DATE', 'okapply']]);
    // 반영된 모델 상태를 다시 읽는다 — 모델 화면을 새로 열어 그 엔터티의 컬럼 이름
    await openModel(p, area);
    const ent = p.locator('.node').filter({ hasText: '고객번호' });
    await expect(ent).toHaveCount(1);
    await expect(ent).toContainText(term!.abbr);
    await expect(ent).not.toContainText('CUST_NUM');
    await expect(ent).toContainText('CUST_NAME');
    await expect(ent).toContainText('REG_DATE');
    // 반영된 판: 적용은 작업본에 한 묶음으로 들어가고 직전 시점(before_bulk)이 작업본 기록에 남는다(F-608 · standardize.html 87 ‘실행 취소로 한 번에 되돌림’)
    const cps = (await (await p.request.get(`/api/v1/areas/${area}/versions/1/checkpoints`)).json()) as { items: Array<{ kind: string }> };
    expect(cps.items.map((c) => c.kind)).toContain('before_bulk');
    await p.context().close();
  });

  test('[ST-R08] 준수율 — 속성 3(표준 1 · 사전에 있음 2) + 엔터티 1인 모델은 엔터티 용어가 없는 엔터티는 미준수(MD-54)라 25%(산출물 준수검사 요약 · 모델 화면 같은 값), 모델 화면 준수율 바에 미준수 3 바로가기', async ({ browser }) => {
    test.setTimeout(180_000);
    const area = await stdArea('G16 준수율', 'G16R', false, true);
    const p = await openAs(browser, BASE, 'tmod');
    await typeNames(p, area, ['고객번호', '고객명', '등록일자']);
    await applyDictRows(p, area, [['고객', '고객번호']]);
    // 설계 30-metadata-design.md 168 MD-54 · D-074(F-698 ②): 대상 = 엔터티 + 속성(비대상 제외), 준수 = 표준 · 예외 · 신청 중,
    //   엔터티 용어에 연결되지 않은 엔터티는 미준수 → floor(1 / 4 × 100) = 25 · 미준수 3(엔터티 1 + 속성 2)
    await p.goto(`/outputs?area=${area}`);
    await p.locator('#cards button.ocard').filter({ hasText: '표준 준수검사 결과' }).click();
    await expect(p.locator('#pn-out')).toContainText(/준수율\s*25%/, { timeout: 30_000 });
    await expect(p.locator('#pn-out')).toContainText(/미준수\s*3/);
    // 위반 바로가기(목업 50 #jump-bad ‘미준수 n’)
    await openModel(p, area);
    await expect(p.locator('#rate')).toHaveText('25%');
    await expect(p.locator('#jump-bad')).toContainText('미준수 3');
    // 목업 model.html 2186: 누르면 미준수 속성이 있는 첫 엔터티로 가고(선택 · 오른쪽 패널) 알림
    await p.locator('#jump-bad').click();
    await expect(p.locator('.toast').last()).toContainText('미준수 속성이 있는 ‘고객’으로 이동했습니다');
    await expect(p.locator('.node.sel')).toHaveCount(1);
    await expect(p.locator('.node.sel .nh .title')).toContainText('고객');
    await expect(p.locator('#rp-title')).toContainText('고객');
    await p.context().close();
  });

  test('[PN-38] 확정 신청 패널 — 결재선(DA → 최종) · 참조자 · 예외 목록 확인 → 사유 → 신청 201 · 검토 중', async ({ browser }) => {
    test.setTimeout(180_000);
    // 가져온 속성은 모두 사전 용어 이름이라 이미 표준(s=ok — D-180) — 확정 신청 준비에 표준 맞추기가 필요 없다
    const cfArea = await stdArea('G16 확정신청', 'G16Q');
    const p = await openAs(browser, BASE, 'tmod');
    await openModel(p, cfArea);
    await expect(p.locator('#confirm-btn')).toBeVisible();
    // 목업 model.html 497: 막음이 남으면 [확정 신청]은 모델 검증을 연다 — 첫 판정(PK 필수 자동 켬 · 표준 판정)이 끝나 막음 0이 된 뒤에 누른다
    await expect(p.locator('#confirm-btn')).toHaveAttribute('aria-label', '확정 신청', { timeout: 30_000 });
    await p.locator('#confirm-btn').click();
    const cf = p.locator('#pn-confirm');
    await expect(cf).toBeVisible();
    await expect(cf).toContainText('결재선');
    await expect(cf).toContainText('DA');
    await expect(cf).toContainText('참조');
    await expect(cf).toContainText('예외');
    await cf.getByLabel(/사유/).first().fill('G6B16 확정 신청');
    const [res] = await Promise.all([
      p.waitForResponse((r) => /\/versions\/\d+\/submit$/.test(new URL(r.url()).pathname) && r.request().method() === 'POST'),
      cf.getByRole('button', { name: /신청/ }).last().click(),
    ]);
    expect(res.status(), await res.text()).toBe(201);
    expect(((await res.json()) as { docId: string }).docId).toBeTruthy();
    await expect(p.locator('#ver')).toContainText(/검토/);
    await p.context().close();
  });

  test('[OUT-R01][UIR-02][ST-R09] DDL — 범위 *(업무 영역 전체 · 선택한 테이블 · 시스템 전체)를 칩으로 명시 · 프리셋 · 결과 요약 수 · UTF-8, 선택한 테이블 0개면 막음', async ({ browser }) => {
    test.setTimeout(300_000);
    const area = await confirmedArea(browser);
    const p = await openAs(browser, BASE, 'tmod');
    await p.goto(`/ddl?area=${area}`);
    await expect(p.locator('#vbadge')).toContainText(/v1 확정본/);
    await expect(p.getByText('범위 *', { exact: true })).toBeVisible();
    const chips = p.locator('#scope-chips button');
    await expect(chips).toHaveText([/^업무 영역 전체 \(2\)/, /^선택한 테이블 \(0\)/, /^시스템 전체 \(\d+\)/]);
    await expect(chips.first()).toHaveClass(/\bon\b/);
    await expect(p.locator('#preset option')).toHaveText(['신규 생성 (CREATE)', '변경분 (ALTER)']);
    await expect(p.getByText('인코딩 UTF-8', { exact: true })).toBeVisible();
    await expect(p.locator('#gb-body')).toContainText(/2\s*테이블/);
    await expect(p.locator('#sql')).toContainText('CREATE TABLE');
    await chips.nth(1).click();
    await expect(p.locator('#dl')).toHaveAttribute('aria-disabled', 'true');
    await p.context().close();
  });

  test('[R-14] out.export — 모델러는 확정본 DDL을 내려받고(파일 이름 · UTF-8 BOM) 감사 로그에 ‘내려받기 — DDL’ · 파일 · 판(결재 문서 · 스냅숏)이 남는다, 조회만(tview)은 흐리게 + 이유', async ({ browser }) => {
    test.setTimeout(300_000);
    const area = await confirmedArea(browser);
    const p = await openAs(browser, BASE, 'tmod');
    await p.goto(`/ddl?area=${area}`);
    await expect(p.locator('#dl')).not.toHaveAttribute('aria-disabled', 'true');
    const [dl] = await Promise.all([p.waitForEvent('download'), p.locator('#dl').click()]);
    const file = dl.suggestedFilename();
    expect(file).toMatch(/^ERP_.*_v1\.sql$/);
    const bytes = Buffer.concat((await (await dl.createReadStream()).toArray()) as Buffer[]);
    expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    await expect(p.locator('.toast').last()).toContainText(/UTF-8 · 감사 로그에 기록/);
    await p.context().close();
    // 감사(목업 ddl.html 337 pushAudit): act ‘내려받기 — DDL’ · target = 파일 이름 · why = 시스템 · 줄 · 결재 문서 · 스냅숏
    //   보안 컬럼 수는 개인정보 컬럼이 있을 때만 붙는다 — 시드에 개인정보 도메인이 없고 도메인 신청 폼 결함(G6F03)으로 만들 수 없어 판정하지 않는다
    const adm = await openAs(browser, BASE, 'tadm');
    const ev = (await auditRows(adm, file)).find((e) => e.target === file);
    expect(ev, `감사 행 ${file}`).toBeTruthy();
    expect(ev!.act).toBe('내려받기 — DDL');
    expect(ev!.why).toContain('통합ERP');
    expect(ev!.why).toMatch(/결재 REQ-\d{4}-\d+|v1 확정본/);
    expect(ev!.why).toMatch(/스냅숏 sha256:[0-9a-f]{64}/);
    expect(ev!.actor.id).toBe('tmod');
    await adm.context().close();
    const v = await openAs(browser, BASE, 'tview');
    await v.goto(`/ddl?area=${area}`);
    await expect(v.locator('#dl')).toHaveAttribute('aria-disabled', 'true');
    await expect(v.locator('#dl')).toHaveAttribute('title', /조회 전용|권한|모델러/);
    await v.context().close();
  });

  test('[SC-38] 산출물 — 카드 7종(테이블 정의서 · 준수검사 · 용어 사용 · 개인정보 · ERD · 모델 검토 · 변경 이력), 테이블 정의서 만들기(확정본) → 최근 산출물에 완료', async ({ browser }) => {
    test.setTimeout(300_000);
    const area = await confirmedArea(browser);
    const p = await openAs(browser, BASE, 'tmod');
    await p.goto(`/outputs?area=${area}`);
    await expect(p.locator('#cards button.ocard')).toHaveCount(7);
    await expect(p.locator('#cards button.ocard')).toHaveText([/^테이블 정의서/, /^표준 준수검사 결과/, /^용어 사용 현황/, /^개인정보 컬럼 목록/, /^ERD/, /^모델 검토 결과/, /^변경 이력/]);
    // OUT-R04 P2분(D-091 덧붙임 16 — 선택 테이블 산출만 P3): 유형 먼저 — 카드를 바꾸면 선택 표시(.on · aria-pressed)와 패널 제목이 그 유형으로
    // 근거: 목업 outputs.html 40 ~ 46(카드 = 버튼 aria-pressed) · 65(#o-title) · 185 ~ 187(제목 · on · aria-pressed 바꿈), BH-outputs-004
    const cards = p.locator('#cards button.ocard');
    const tblCard = cards.filter({ hasText: '테이블 정의서' });
    const cmpCard = cards.filter({ hasText: '표준 준수검사 결과' });
    await expect(tblCard).toHaveAttribute('aria-pressed', 'true');
    await expect(p.locator('#o-title')).toHaveText('테이블 정의서');
    await cmpCard.click();
    await expect(cmpCard).toHaveAttribute('aria-pressed', 'true');
    await expect(cmpCard).toHaveClass(/\bon\b/);
    await expect(tblCard).toHaveAttribute('aria-pressed', 'false');
    await expect(p.locator('#o-title')).toHaveText('표준 준수검사 결과');
    await expect(p.locator('#cards button.ocard[aria-pressed="true"]')).toHaveCount(1);
    await tblCard.click();
    await expect(tblCard).toHaveAttribute('aria-pressed', 'true');
    await expect(tblCard).toHaveClass(/\bon\b/);
    await expect(cmpCard).toHaveAttribute('aria-pressed', 'false');
    await expect(p.locator('#o-title')).toHaveText('테이블 정의서');
    await expect(p.locator('#o-ver')).toContainText(/v1 확정본/);
    await expect(p.locator('#o-go')).not.toHaveAttribute('aria-disabled', 'true');
    await p.locator('#o-go').click();
    const recent = p.locator('#recent tr').first();
    await expect(recent).toContainText('테이블 정의서', { timeout: 60_000 });
    await expect(recent).toContainText(/완료|받기|내려받기/, { timeout: 60_000 });
    await p.context().close();
  });

  // D-091 덧붙임 16(F-808): ‘선택한 테이블’ 범위 — P3에서 구현(T-P3-501 ~ 503), T-P3-504에서 fixme 해제.
  // 카드 전환 · 선택 표시 · 패널 제목(P2에서 되는 부분)은 활성 SC-38이 단언한다(TPG6F37-01) — 여기는 선택 테이블 산출만
  test('[OUT-R04] 정의서 산출 범위 별도(선택한 테이블 — 주문 하나) → 만든 파일에 주문 테이블 시트만(유형 전환은 SC-38)', async ({ browser }) => {
    test.setTimeout(300_000);
    // 이 시험만의 확정 영역(G16O) — SC-38이 만든 산출물 행과 섞이지 않는다
    const area = await confirmedArea(browser, 'G16O');
    const p = await openAs(browser, BASE, 'tmod');
    await p.goto(`/outputs?area=${area}`);
    await p.locator('#cards button.ocard').filter({ hasText: '테이블 정의서' }).click();
    // 이 영역(G16O — 이 시험만 씀)에는 아직 만든 산출물이 없다
    await expect(p.locator('#recent tr').filter({ hasText: '테이블 정의서' })).toHaveCount(0);
    // 범위: 선택한 테이블 → 주문(G16O_ORD_M)만
    await p.locator('#o-scope').selectOption({ label: '선택한 테이블' });
    await p.locator('#pn-out').getByText('G16O_ORD_M', { exact: true }).click();
    await p.locator('#o-go').click();
    // 방금 만든 작업의 행 — 이 영역의 테이블 정의서 행은 이것 하나뿐(첫 행을 집지 않는다)
    const recent = p.locator('#recent tr').filter({ hasText: '테이블 정의서' });
    await expect(recent).toHaveCount(1, { timeout: 60_000 });
    const get = recent.getByRole('link', { name: /받기|내려받기/ }).or(recent.getByRole('button', { name: /받기|내려받기/ }));
    await expect(get).toHaveCount(1, { timeout: 60_000 });
    const [dl] = await Promise.all([p.waitForEvent('download'), get.click()]);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.concat((await (await dl.createReadStream()).toArray()) as Buffer[]) as unknown as ArrayBuffer);
    const sheets = wb.worksheets.map((w) => w.name);
    expect(sheets.some((s) => s.startsWith('G16O_ORD_M')), `시트 ${sheets.join(',')}`).toBe(true);
    expect(sheets.some((s) => s.startsWith('G16O_CUST_M')), `시트 ${sheets.join(',')}`).toBe(false);
    await p.context().close();
  });

  test('[MD-55] 준수율 — 평가 대상이 없는 영역은 0%가 아니라 ‘미산정’', async ({ browser }) => {
    const adm = await apiAs('tadm');
    const a = await adm.post('/api/v1/systems/ERP/areas', { headers: key(), data: { name: 'G16 빈영역', description: '' } });
    expect(a.status()).toBe(201);
    const empty = ((await a.json()) as { id: string }).id;
    await adm.dispose();
    const p = await openAs(browser, BASE, 'tmod');
    await p.goto(`/outputs?area=${empty}`);
    await p.locator('#cards .ocard').filter({ hasText: '표준 준수검사 결과' }).click();
    await expect(p.locator('#pn-out')).toContainText('미산정');
    await openModel(p, empty);
    await expect(p.locator('.compbar')).toContainText('미산정');
    await p.context().close();
  });
});

test.describe('상위 변경 재검토(MD-51)', () => {
  test('[MD-51] 속성에 건 기관 용어의 단어 약어가 바뀌면(사전 승인) — 모델은 자동으로 고치지 않고 판정이 ‘연결 기준 변경’(재검토 필요)', async ({ browser }) => {
    test.setTimeout(300_000);
    // 0) 사전에 아직 없는 이름의 컬럼을 먼저 가져온다(D-180 결정 2 — 가져올 때 단어가 없어 미등록(s=unreg), 표준 표시 ok가 아님)
    const mod = await apiAs('tmod');
    const area = await importArea(mod, 'G16 재검토', [
      col('G16R_X_M', '재검', 'RVWKA_RVWKB', '보강재검가보강재검나', 'V', { length: '10', pk_yn: 'Y', required: 'Y', table_description: '재검토 시험', description: '재검토 시험 컬럼' }),
    ]);
    await judged(mod, area);
    const row = async () => {
      const r = await mod.get(`/api/v1/areas/${area}/versions/1/std-align?limit=200`);
      return ((await r.json()) as { items: Array<{ name: string; st: string; reason: string | null }> }).items.find((x) => x.name === '보강재검가보강재검나');
    };
    expect((await row())?.st, '가져온 직후 — 미등록 단어').toBe('unreg');
    // 1) 기관 단어 둘 + 용어(화면 신청 → API 승인)
    const p = await openAs(browser, BASE, 'tmod');
    await p.goto('/dictionary');
    await basketWords(p, [{ name: '보강재검가', abbr: 'RVWKA' }, { name: '보강재검나', abbr: 'RVWKB' }]);
    await p.locator('#pn-request .chip[data-rq="term"]').click();
    await p.locator('#tm-name').fill('보강재검가보강재검나');
    // dictionary.html 659: 분석(0.5초)이 끝나 결합 약어가 찬 뒤에 [담기]
    await expect(p.locator('#tm-cands')).toContainText('보강재검나', { timeout: 10_000 });
    await expect(p.locator('#tm-abbr')).toHaveValue('RVWKA_RVWKB');
    await p.locator('#tm-dom').selectOption({ index: 1 });
    await p.locator('#add-term').click();
    await expect(p.locator('#q-body tr[data-key]')).toHaveCount(3);
    await approveAll(await submitBasket(p, 'MD-51 준비'));
    // 2) 승인으로 단어 · 용어가 사전에 생기면 미등록 속성은 다시 분해되어 사전에 있음(T-HAVE) → 표준 맞추기로 용어 적용
    await dictRows(p, area, ['보강재검가보강재검나']);
    await applyDictRows(p, area);
    await expect.poll(async () => (await row())?.st, { timeout: 90_000 }).toBe('ok');
    // 3) 단어 약어 변경(용어 약어도 함께) → 승인
    await p.goto(`/dictionary?q=${encodeURIComponent('보강재검가')}`);
    await p.locator('#rows tr').filter({ hasText: '보강재검가' }).first().click();
    await p.getByRole('complementary', { name: '항목 상세' }).getByRole('button', { name: '변경 담기' }).click();
    await p.locator('#chg-body').getByLabel('영문약어명').fill('RVWKZ');
    await p.locator('#cf-ok').click();
    await approveAll(await submitBasket(p, 'MD-51 상위 변경'));
    // 4) 모델 속성은 그대로(자동 수정 없음) · 판정은 재검토(연결 기준 변경)
    await expect.poll(async () => (await row())?.reason ?? null, { timeout: 120_000 }).toBe('link_basis_changed');
    await openModel(p, area);
    await expect(p.locator('.node').first()).toContainText('RVWKA_RVWKB');
    await mod.dispose();
    await p.context().close();
  });
});

test.describe('판정 사유 · 시스템 · 설정', () => {
  test('[PN-39][DG-R04] 모델 검증 — [확정 신청]의 풀 것 수가 0이 아니면 검증 패널(표준 · 이름/설명 · 구조 묶음 · 막음 항목)이 열리고, 준수율 바의 [모델 검증 n]이 늘 보인다', async ({ browser }) => {
    const p = await openAs(browser, BASE, 'tmod');
    await openModel(p, judgeArea);
    const btn = p.locator('#confirm-btn');
    await expect(btn).toHaveAttribute('aria-label', /신청 전 풀 것 [1-9]\d*건/);
    await btn.click();
    const pn = p.getByRole('complementary', { name: '모델 검증' });
    await expect(pn).toBeVisible();
    await expect(pn).toContainText('표준 · 이름/설명 · 구조');
    await expect(pn).toContainText(/정의가 비어 있음|다른 엔터티와 관계 없음|미등록/);
    await expect(pn.getByRole('button', { name: /확정 신청 계속/ })).toBeDisabled();
    // DG-R04 상시 표시(목업 52): 준수율 바의 [모델 검증 <막음 · 경고 수>] — 패널을 닫아도 늘 보인다
    await expect(p.locator('#b-review')).toBeVisible();
    await expect(p.locator('#b-review')).toContainText(/모델 검증/);
    await p.context().close();
  });

  test('[MD-54][BH-standardize-069] 엔터티 판정 — 엔터티 용어가 없는 엔터티 = 엔터티 용어 미지정(E-NAME), 같은 이름 사용 중 엔터티 용어(고객기본 · CUST_M)가 있으면 테이블명 줄기 · 접미가 달라도 ‘사전에 있음’(T-HAVE · 사유 연결 전 · 제안 CUST_M — 목업 app.js 1899 ~ 1901, G6F4 수정 1)', async ({ browser }) => {
    test.setTimeout(300_000);
    // 1) 엔터티 용어 ‘고객기본’(공통 단어 고객 CUST + 분류어 기본 _M → 물리명 CUST_M)을 화면으로 신청 → 승인
    const p = await openAs(browser, BASE, 'tmod');
    await p.goto('/dictionary');
    await p.locator('#b-req').click();
    await p.locator('#pn-request .chip[data-rq="entity"]').click();
    await p.locator('#en-name').fill('고객기본');
    await expect(p.locator('#en-res')).toContainText('CUST_M', { timeout: 10_000 });
    await p.locator('#add-entity').click();
    await expect(p.locator('#q-body tr[data-key]')).toHaveCount(1);
    await approveAll(await submitBasket(p, 'MD-54 엔터티 용어 준비'));
    // 2) 대상별 영역: 미지정(용어 없는 이름) · 줄기 불일치(KOGAEK_M) · 접미 불일치(CUST_D)
    const mod = await apiAs('tmod');
    const one = (t: string, tl: string) => [col(t, tl, 'CUST_NO', '고객번호', 'V', { length: '10', pk_yn: 'Y', required: 'Y', table_description: D, description: '고객을 구별하는 번호' })];
    // [이름, 테이블, 논리명, 상태, 코드, 사유, 제안 물리명(T-HAVE일 때)] — 엔터티 T-HAVE의 보조 사유는 아직 연결 전이라 ‘엔터티 용어 미지정’(domain ENTITY_REASON T-HAVE)
    const cases: Array<[string, string, string, string, string, string | null, string | null]> = [
      ['G16 사유미지정', 'G16N_X_M', '뷁쀍', 'comb', 'E-NAME', 'entity_term_unset', null],
      ['G16 사유줄기', 'KOGAEK_M', '고객기본', 'okapply', 'T-HAVE', 'entity_term_unset', 'CUST_M'],
      ['G16 사유접미', 'CUST_D', '고객기본', 'okapply', 'T-HAVE', 'entity_term_unset', 'CUST_M'],
    ];
    const got: Array<[string, string, string, string | null, string | null]> = [];
    for (const [name, table, logical] of cases) {
      const area = await importArea(mod, name, one(table, logical));
      await judged(mod, area);
      const r = await mod.get(`/api/v1/areas/${area}/versions/1/std-align?limit=200`);
      expect(r.status(), await r.text()).toBe(200);
      const ent = ((await r.json()) as { items: Array<{ kind: string; name: string; st: string; code: string; reason: string | null; proposal: { phys: string } | null }> }).items.find((x) => x.kind === 'entity');
      expect(ent, `${name} 엔터티 판정 행`).toBeTruthy();
      got.push([name, ent!.st, ent!.code, ent!.reason, ent!.code === 'T-HAVE' ? (ent!.proposal?.phys ?? null) : null]);
    }
    await mod.dispose();
    // 30-metadata-design 168 · 장부 G6B16 결정 + 목업 1899 ~ 1901: 미지정은 사유, 같은 이름 엔터티 용어가 사전에 있으면 사전에 있음(그 용어 물리명 제안)
    expect(got).toEqual(cases.map(([name, , , st, code, reason, phys]) => [name, st, code, reason, phys]));
    await p.context().close();
  });

  test('[MD-53] 컬럼 판정 사유(SWS 12) — 실제 판정 목록 API: 사전에 없는 단어 속성 = 용어 없음(term_missing), 속성 행에는 엔터티 사유가 섞이지 않는다', async ({ browser }) => {
    const p = await openAs(browser, BASE, 'tmod');
    await p.goto(`/standardize?area=${judgeArea}`);
    await expect(rowOf(p, '뷁쀍', '뷁쀍아이디')).toContainText('미등록');
    type Row = { kind: string; name: string; entityName?: string; st: string; reason: string | null };
    const r = await p.request.get(`/api/v1/areas/${judgeArea}/versions/1/std-align?limit=200`);
    expect(r.status(), await r.text()).toBe(200);
    const items = ((await r.json()) as { items: Row[] }).items;
    // MD-53(30-metadata-design 167): 사전에 없는 단어가 든 이름 = ‘용어 없음’
    expect(items.find((x) => x.name === '뷁쀍아이디')?.reason).toBe('term_missing');
    // 속성 행 사유는 컬럼 12개 안 · 엔터티 행 사유는 엔터티 3개 안(엔터티 사유별 대상은 [MD-54] 시험)
    for (const x of items) if (x.reason) expect(x.kind === 'entity' ? x.reason.startsWith('entity_') || x.reason.startsWith('table_') || x.reason.startsWith('class_') : !/^(entity_|table_ne|class_suffix)/.test(x.reason), `${x.name} 사유 ${x.reason}`).toBe(true);
    await p.context().close();
  });

  // D-074(F-698 ⑤): R-20 area.manage(옮기기 · 복제 · 중지 · 삭제)는 W1 경로 밖이라 P6(P6:운영 준비)로 재배정 — 그 작업 때 fixme를 푼다.
  test.fixme('[R-20] P6: 업무 영역 권한 — area.info(이름 · 설명 · 담당): 담당 모델러 · Admin 200, DA · 조회만 403 / area.manage(옮기기 · 복제 · 중지 · 삭제): Admin만 ⋯ 메뉴에 보이고 실행된다, 모델러 · DA에게는 없다', async ({ browser }) => {
    test.setTimeout(180_000);
    const api = await apiAs('tadm');
    const mk = await api.post('/api/v1/systems/ERP/areas', { headers: key(), data: { name: 'G16 권한영역', description: '' } });
    expect(mk.status(), await mk.text()).toBe(201);
    const id = ((await mk.json()) as { id: string }).id;
    await api.dispose();
    const etag = async (pg: Page) => (await pg.request.get(`/api/v1/areas/${id}`)).headers()['etag'] ?? '';
    const patch = async (pg: Page, data: Record<string, string>) => (await pg.request.patch(`/api/v1/areas/${id}`, { headers: { 'If-Match': await etag(pg), ...key() }, data })).status();
    const menuOf = async (pg: Page) => {
      await pg.goto('/system?system=ERP');
      await expect(pg.locator('#areas')).toContainText('G16 권한', { timeout: 30_000 });
      return pg.locator('#areas tr').filter({ hasText: /G16 권한/ });
    };
    // area.info 거부: DA(역할 없음) · 조회만 — API 403 · 화면에는 ⋯ 메뉴가 없다(목업 system.html 177)
    for (const who of ['tda', 'tview'] as const) {
      const pg = await openAs(browser, BASE, who);
      expect(await patch(pg, { name: `G16 권한 ${who}` }), `${who} area.info`).toBe(403);
      const row = await menuOf(pg);
      await expect(row.getByRole('button', { name: /관리$/ })).toHaveCount(0);
      await pg.context().close();
    }
    // area.info 허용: 담당 모델러 — 이름 · 설명 200, ⋯ 메뉴는 [영역 정보 수정]만(옮기기 · 복제 · 중지 · 삭제는 Admin — 목업 181 ~ 183)
    const m = await openAs(browser, BASE, 'tmod');
    expect(await patch(m, { name: 'G16 권한 모델러', description: '모델러가 고친 설명' }), 'tmod area.info').toBe(200);
    const mrow = await menuOf(m);
    await mrow.getByRole('button', { name: 'G16 권한 모델러 관리' }).click();
    await expect(mrow.getByRole('menuitem', { name: '영역 정보 수정' })).toBeVisible();
    await expect(mrow.getByRole('menuitem', { name: /옮기기|복제/ })).toHaveCount(0);
    await expect(mrow.getByRole('menuitem', { name: /^(사용 중지…|삭제\(30일 보관\)…)$/ })).toHaveCount(0);
    // 담당 변경(area.info — 이름 · 설명 · 담당): [영역 정보 수정] 창에서 담당 모델러를 ‘정하지 않음’ → 시험 모델러(외주, tmod)로 → 저장 → 다시 읽은 영역의 담당
    const ownerOf = async (pg: Page) => ((await (await pg.request.get(`/api/v1/areas/${id}`)).json()) as { owner: string | null }).owner;
    expect(await ownerOf(m), '담당 변경 전').toBeNull();
    await mrow.getByRole('menuitem', { name: '영역 정보 수정' }).click();
    const ed = m.locator('#mo-aedit');
    await expect(ed).toBeVisible();
    const opt = ed.locator('#ae-owner option').filter({ hasText: '시험 모델러(외주)' });
    await expect(opt).toHaveCount(1);
    await ed.locator('#ae-owner').selectOption((await opt.getAttribute('value')) ?? '');
    const [sv] = await Promise.all([
      m.waitForResponse((r) => new URL(r.url()).pathname === `/api/v1/areas/${id}` && r.request().method() === 'PATCH'),
      ed.locator('#ae-go').click(),
    ]);
    expect(sv.status(), await sv.text()).toBe(200);
    expect(await ownerOf(m), '담당 변경 뒤').toBe('tmod');
    await expect(m.locator('#areas tr').filter({ hasText: 'G16 권한 모델러' })).toContainText('시험 모델러(외주)');
    await m.context().close();
    // 담당 변경 거부: DA는 담당도 바꿀 수 없다(403) — 담당은 그대로
    const d2 = await openAs(browser, BASE, 'tda');
    expect(await patch(d2, { owner: 'tmodin' }), 'tda 담당 변경').toBe(403);
    expect(await ownerOf(d2), 'DA 시도 뒤 담당').toBe('tmod');
    await d2.context().close();
    // Admin: area.info 200 + area.manage — ⋯ 메뉴에 [다른 시스템으로 옮기기 · 복제] · [삭제(30일 보관)…](이력 없는 영역)
    const a = await openAs(browser, BASE, 'tadm');
    expect(await patch(a, { name: 'G16 권한 관리자' }), 'tadm area.info').toBe(200);
    const arow = await menuOf(a);
    await arow.getByRole('button', { name: 'G16 권한 관리자 관리' }).click();
    await expect(arow.getByRole('menuitem', { name: '영역 정보 수정' })).toBeVisible();
    const move = arow.getByRole('menuitem', { name: '다른 시스템으로 옮기기 · 복제' });
    await expect(move).toBeVisible();
    await expect(arow.getByRole('menuitem', { name: '삭제(30일 보관)…' })).toBeVisible();
    // 옮기기(목업 70 ~ 75 · 200 ~ 203): 이력 없는 영역 = ‘다른 시스템으로 옮기기’ → 대상 요구사항관리 → [옮기기] → 통합ERP 목록에서 빠지고 요구사항관리 목록에
    await move.click();
    const dlg = a.locator('#mo-amove');
    await expect(dlg.locator('#am-t')).toHaveText('다른 시스템으로 옮기기');
    await dlg.locator('#am-sys').selectOption({ label: '요구사항관리' });
    await dlg.locator('#am-go').click();
    await expect(a.locator('#areas')).not.toContainText('G16 권한 관리자');
    await a.goto('/system?system=RQMS');
    const moved = a.locator('#areas tr').filter({ hasText: 'G16 권한 관리자' });
    await expect(moved).toHaveCount(1);
    // 삭제(목업 76 ~ 79 · 158): 사유 → 30일 보관 — 목록에서 빠지고 보관함(#arch)에 ‘삭제’로 남는다
    await moved.getByRole('button', { name: 'G16 권한 관리자 관리' }).click();
    await moved.getByRole('menuitem', { name: '삭제(30일 보관)…' }).click();
    const off = a.locator('#mo-aoff');
    await off.locator('#ao-why').fill('G6B16 권한 시험 — 중복 영역');
    await off.locator('#ao-go').click();
    await expect(a.locator('#areas')).not.toContainText('G16 권한 관리자');
    await expect(a.locator('#arch')).toContainText('G16 권한 관리자');
    await a.context().close();
  });

  test('[SC-30] 시스템 홈 — 이름 · DBMS 배지 · 요약 · 업무 영역 목록, DA도 [새 업무 영역]으로 영역을 만든다(201), 만든 영역의 이름 수정은 DA 403 · 담당 모델러 200', async ({ browser }) => {
    test.setTimeout(120_000);
    const p = await openAs(browser, BASE, 'tda');
    await p.goto('/system?sys=ERP');
    await expect(p.locator('#sys-name')).toHaveText('통합ERP');
    await expect(p.locator('#sys-badge')).toHaveText('Oracle 19c · ERP');
    await expect(p.locator('#k-areas')).toHaveText(/\d+/);
    await expect(p.locator('#areas')).toContainText('G16 고객');
    await p.locator('#add-area').click();
    await p.locator('#ma-name').fill('G16 DA 영역');
    const [res] = await Promise.all([
      p.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/systems/ERP/areas' && r.request().method() === 'POST'),
      p.locator('#ma-go').click(),
    ]);
    expect(res.status(), await res.text()).toBe(201);
    const newId = ((await res.json()) as { id: string }).id;
    await expect(p).toHaveURL(new RegExp(`/model\\?area=${newId}`));
    // R-20: area.manage(이름 · 설명 · 담당) — DA 403
    const etag = async (pg: Page) => (await pg.request.get(`/api/v1/areas/${newId}`)).headers()['etag'] ?? '';
    const da = await p.request.patch(`/api/v1/areas/${newId}`, { headers: { 'If-Match': await etag(p), ...key() }, data: { name: 'DA 바꿈' } });
    expect(da.status()).toBe(403);
    await p.context().close();
    const m = await openAs(browser, BASE, 'tmod');
    const ok = await m.request.patch(`/api/v1/areas/${newId}`, { headers: { 'If-Match': await etag(m), ...key() }, data: { name: 'G16 모델러 바꿈' } });
    expect(ok.status(), await ok.text()).toBe(200);
    await m.context().close();
  });

  // 최종 결정(resolution-rbac-r2 80줄)은 ‘검수 기준을 표준 사전 › 검수 기준 화면으로 옮긴다, 설정은 Admin 화면’이다. 목업도 같다 —
  // settings.html 161(검수 기준을 설정에서 삭제) · 203(settings 권한 없으면 403), rules.html 12(DA · Admin 수정, 모두 조회), app.js 83(DA의 영역 만들기)
  test('[R-19] DA에게 area.create(담당 시스템). 검수 기준은 ‘표준 사전 › 검수 기준’ 화면(DA · Admin 고침, 모두 읽기). 설정은 Admin 화면', async ({ browser }) => {
    test.setTimeout(120_000);
    const p = await openAs(browser, BASE, 'tda');
    await p.goto('/rules');
    await expect(p.getByRole('heading', { level: 1, name: '검수 기준' })).toBeVisible();
    await expect(p.locator('#r-who')).toBeVisible();
    await expect(p.locator('#r-ro'), 'DA는 조회 전용이 아니다').toHaveCount(0);
    // 실제 규칙 값(단어 영문약어명 최대 길이)을 7자로 바꾸면 [저장 영향 확인]에 그 변경 전 → 후가 나온다(저장은 하지 않고 되돌린다)
    await p.locator('[data-tog="word-abbr"]').click();
    await p.locator('#ex-word-abbr [data-maxnull]').setChecked(false);
    const max = p.locator('#ex-word-abbr [data-max]');
    await expect(max, '전제 — 지금 값은 7자가 아니다').not.toHaveValue('7');
    await max.fill('7');
    await p.locator('#r-save').click();
    const dlg = p.getByRole('dialog', { name: /^검수 기준 v\d+ 저장$/ });
    await expect(dlg).toContainText('② 변경 규칙 1건');
    const change = dlg.getByRole('listitem').filter({ hasText: /^단어 · 단어 영문약어명: .+ → 7자 · / });
    await expect(change).toHaveCount(1);
    await dlg.locator('#rc-no').click();
    await expect(dlg).toBeHidden();
    await p.locator('#r-reset').click();
    await expect(p.locator('#r-bar')).toHaveCount(0);
    await p.goto('/settings');
    await expect(p).toHaveURL(/\/error\?code=403/);
    await p.goto('/system?system=ERP');
    await p.locator('#add-area').click();
    await expect(p.getByRole('dialog', { name: '새 업무 영역' })).toBeVisible();
    const nm = `R19 영역 ${Date.now() % 100000}`;
    await p.locator('#ma-name').fill(nm);
    const [made] = await Promise.all([p.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/v1/systems/ERP/areas'), p.locator('#ma-go').click()]);
    expect(made.status(), await made.text()).toBe(201);
    await p.context().close();
    const v = await openAs(browser, BASE, 'tview');
    await v.goto('/rules');
    await expect(v.locator('#r-ro')).toContainText('DA · Admin만 수정할 수 있습니다');
    await v.context().close();
  });

  test('[R-18] 첫 화면은 내 담당 시스템 — 주소에 시스템 · 영역 없이 표준 맞추기 · 엑셀로 가져오기를 열면 두 곳 모두 담당 시스템 · 편집할 수 있는 첫 영역으로 열린다(tmod → 통합ERP, tda2 → 요구사항관리)', async ({ browser }) => {
    test.setTimeout(120_000);
    // resolution-rbac-r2 R-18 · 29-rbac-r2 60: 진입점의 기본 영역 = 담당 시스템의 영역(경로 표시 = 그 시스템 이름)
    //   표준 맞추기 #crumb-sys(standardize.html) · 엑셀로 가져오기 #xi-crumb(import-excel.html 45 · 124)
    //   기본 영역 값: 표준 맞추기 = 주소의 area · 엑셀로 가져오기 #xi-area(import-excel.html 89 · 420) — 모두 담당 시스템의 영역이어야 한다
    //   세 번째 진입점 DDL 가져오기(import.html)는 P5 화면이라 아래 [BH-import-001][BH-import-015] P5 시험으로 뗐다(G6F28 수정 2)
    // 준비(TPG6F28-04): 목록(이름순) 맨 앞에 편집할 수 없는 영역을 둔다 — 이름이 가장 앞인 새 영역을 만들고 확정 신청(작업 버전이 검토로 넘어가 state ≠ edit).
    //   그래야 ‘무조건 첫 영역’을 고르는 구현과 ‘편집할 수 있는 첫 영역’을 고르는 구현이 갈린다
    const adm = await apiAs('tadm');
    const lr0 = await adm.post('/api/v1/systems/ERP/areas', { headers: key(), data: { name: `000 R18 잠긴영역 ${Date.now() % 100000}`, description: '' } });
    expect(lr0.status(), await lr0.text()).toBe(201);
    const locked = ((await lr0.json()) as { id: string }).id;
    await adm.dispose();
    await submitApi(locked, 'R-18 앞 영역 잠금');
    for (const [who, code, sys] of [['tmod', 'ERP', '통합ERP'], ['tda2', 'RQMS', '요구사항관리']] as const) {
      const p = await openAs(browser, BASE, who);
      const lr = await p.request.get(`/api/v1/systems/${code}/areas`);
      expect(lr.status(), await lr.text()).toBe(200);
      const all = ((await lr.json()) as { items: Array<{ id: string; off?: boolean; version?: { state: string } }> }).items;
      const mine = all.map((x) => x.id);
      expect(mine.length, `${sys} 영역 수`).toBeGreaterThan(0);
      if (who === 'tda2') expect(mine).toEqual([rqArea]);
      // 29-rbac-r2 60 ‘담당 시스템 · 편집할 수 있는 첫 영역’(F-698 ④): 편집할 수 있는 영역 = 사용 중(off 아님) · 작업 버전(state edit).
      //   모델러(model.edit)는 목록 순서로 편집할 수 있는 첫 영역, DA(model.edit 없음 — tda2)는 볼 수 있는 첫 영역(요구사항관리의 영역은 하나)
      const editable = all.filter((x) => !x.off && x.version?.state === 'edit').map((x) => x.id);
      if (who === 'tmod') {
        expect(editable.length, `${sys} 편집할 수 있는 영역 수`).toBeGreaterThan(0);
        // 전제: 목록 맨 앞 = 준비한 편집 불가 영역, 편집할 수 있는 첫 영역은 그 뒤
        expect(mine[0], `${sys} 목록 맨 앞 = 준비한 잠긴 영역`).toBe(locked);
        expect(editable, `${sys} 맨 앞 영역은 편집할 수 없음`).not.toContain(locked);
        expect(editable[0], '편집할 수 있는 첫 영역 ≠ 목록 맨 앞').not.toBe(mine[0]);
      }
      const want = who === 'tmod' ? editable[0]! : mine[0]!;
      await p.goto('/standardize');
      await expect(p.locator('#crumb-sys'), `${who} 표준 맞추기`).toHaveText(sys);
      await expect(p, `${who} 표준 맞추기 기본 영역`).toHaveURL(/[?&]area=[^&]+/);
      expect(new URL(p.url()).searchParams.get('area'), `${who} 표준 맞추기 기본 영역 = ${sys}의 편집할 수 있는 첫 영역`).toBe(want);
      await p.goto('/import-excel');
      await expect(p.locator('#xi-crumb'), `${who} 엑셀로 가져오기`).toHaveText(sys);
      const opts = (sel: string) => () => p.locator(`${sel} option`).evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value).sort());
      await expect.poll(opts('#xi-area'), { message: `${who} 엑셀로 가져오기 영역 목록 = ${sys}의 영역`, timeout: 15_000 }).toEqual(mine.slice().sort());
      await expect(p.locator('#xi-area'), `${who} 엑셀로 가져오기 기본 영역 = 편집할 수 있는 첫 영역`).toHaveValue(want);
      await p.context().close();
    }
  });

  // D-074 후속(G6F28 수정 2): R-18의 세 번째 진입점 DDL 가져오기(import.html — T-P5-104에서 화면을 붙임). R-18에서 떼어 P5 행 태그(BH-import-001 · 015)로 둔다.
  test('[BH-import-001][BH-import-015] DDL 가져오기를 주소에 시스템 · 영역 없이 열면 경로 첫 칸 = 담당 시스템(통합ERP), 영역 목록 = 그 시스템 영역, 기본 = 편집할 수 있는 첫 영역(맨 앞 편집 불가 영역은 건너뜀)', async ({ browser }) => {
    test.setTimeout(120_000);
    // import.html 29 · 73(경로 첫 링크) · 48 · 123(#dst-area) · 29-rbac-r2 60 — 준비는 R-18과 같다: 이름순 맨 앞에 확정 신청한(편집 불가) 영역
    const adm = await apiAs('tadm');
    const lr0 = await adm.post('/api/v1/systems/ERP/areas', { headers: key(), data: { name: `000 IMP 잠긴영역 ${Date.now() % 100000}`, description: '' } });
    expect(lr0.status(), await lr0.text()).toBe(201);
    const locked = ((await lr0.json()) as { id: string }).id;
    await adm.dispose();
    await submitApi(locked, 'DDL 가져오기 앞 영역 잠금');
    const p = await openAs(browser, BASE, 'tmod');
    const all = ((await (await p.request.get('/api/v1/systems/ERP/areas')).json()) as { items: Array<{ id: string; off?: boolean; version?: { state: string } }> }).items;
    const mine = all.map((x) => x.id);
    const editable = all.filter((x) => !x.off && x.version?.state === 'edit').map((x) => x.id);
    expect(mine[0], '목록 맨 앞 = 준비한 잠긴 영역').toBe(locked);
    expect(editable.length, '편집할 수 있는 영역 수').toBeGreaterThan(0);
    await p.goto('/import');
    await expect(p.locator('nav.crumbs a').first(), 'DDL 가져오기 경로 첫 칸').toHaveText('통합ERP', { timeout: 15_000 });
    const opts = () => p.locator('#dst-area option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value).sort());
    await expect.poll(opts, { message: 'DDL 가져오기 영역 목록 = 통합ERP의 영역', timeout: 15_000 }).toEqual(mine.slice().sort());
    await expect(p.locator('#dst-area'), 'DDL 가져오기 기본 영역 = 편집할 수 있는 첫 영역').toHaveValue(editable[0]!);
    // F-791: 영역마다 ‘이름 · v버전’, 편집할 수 없는 맨 앞 영역은 흐리게 + 이유(목업 import.html 123)
    const lo = p.locator(`#dst-area option[value="${locked}"]`);
    await expect(lo, '잠긴 영역 = 흐리게').toBeDisabled();
    await expect(lo, '잠긴 영역 = 이름 · v버전 (결재 중)').toHaveText(/^000 IMP 잠긴영역 \d+ · v1 \(결재 중\)$/);
    await p.context().close();
  });

  test('[SC-40] 설정 › 기관 — 기관 정보 · 결재(사전 신청 최종 승인 · 결재선 템플릿 · 자기 승인) · 도메인 그룹', async ({ browser }) => {
    const p = await openAs(browser, BASE, 'tadm');
    await p.goto('/settings#org');
    const pane = p.locator('#st-pane-org');
    // F-799(T-P4-109): 결재선 템플릿(settings.html 65 ~ 78) · 도메인 그룹 · 분류(93)를 되살린다. 메일 알림(90 — SMTP · 발신 주소)은 T-P4-304 뒤에 다시 넣는다
    for (const t of ['기관 정보', '사전 신청 최종 승인', '결재선 템플릿', '자기 승인', '도메인 그룹 · 분류']) await expect(pane).toContainText(t);
    // 결재선 템플릿 두 장(settings.html 67 ~ 77) — 사전 신청 · 모델 확정, 단계 1 DA 승인(필수) · 2 최종 승인(기관 담당자)
    const cards = pane.locator('.tl-cards .card');
    await expect(cards).toHaveCount(2);
    await expect(cards.nth(0)).toContainText('사전 신청');
    await expect(cards.nth(0)).toContainText('등록·변경·미사용·삭제·후보 전환');
    await expect(cards.nth(1)).toContainText('모델 확정');
    await expect(cards.nth(1)).toContainText('신청 조건: 미준수 0건(사유 있는 예외 제외)');
    for (const c of [cards.nth(0), cards.nth(1)]) {
      await expect(c.locator('.tline').filter({ hasText: 'DA 승인' })).toContainText('필수');
      await expect(c.locator('.tline').filter({ hasText: '최종 승인' })).toContainText('기관 담당자');
    }
    // 도메인 그룹 · 분류 — 관리 화면 링크(settings.html 93)
    await expect(pane.getByRole('link', { name: '표준 사전 › 도메인 그룹 · 분류에서 관리합니다' })).toHaveAttribute('href', '/domain-groups');
    await p.context().close();
  });

  test('[MD-40] 시스템 표준 기준 지정 — [시스템 등록]에서 정한 DBMS(PostgreSQL) · 버전 · 기본 스키마가 그 시스템 설정에 그대로(읽기 전용), 모델 확정 최종 승인 사용을 바꿔 저장하면 다시 열어도 그 값', async ({ browser }) => {
    test.setTimeout(120_000);
    const p = await openAs(browser, BASE, 'tadm');
    await p.goto('/settings#sys');
    await expect(p.locator('#st-pane-sys')).toContainText('명명 템플릿', { timeout: 15_000 });
    // settings.html 99 · 165 ~ 175: 시스템 등록 창 — 이름 · 코드 · DBMS · 버전 · 기본 스키마 · 확인 체크
    await p.locator('#sys-reg').click();
    const dlg = p.locator('#mo-sysreg');
    await expect(dlg).toBeVisible();
    await dlg.locator('#sr-name').fill('보강기준시스템');
    await dlg.locator('#sr-code').fill('G16P');
    await dlg.locator('#sr-dbms').selectOption({ label: 'PostgreSQL' });
    await dlg.locator('#sr-ver').fill('16');
    await dlg.locator('#sr-schema').fill('G16PS');
    await dlg.locator('#sr-ok').check();
    const [res] = await Promise.all([
      p.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/systems' && r.request().method() === 'POST'),
      dlg.locator('#sr-go').click(),
    ]);
    expect(res.status(), await res.text()).toBe(201);
    // 등록한 기준이 그 시스템 설정에(settings.html 100 — DBMS 읽기 전용 · ‘버전 · 기본 스키마’)
    const opened = async () => {
      await expect(p.locator('#sys-pick')).toHaveValue('G16P');
      await expect(p.locator('#sys-dbms')).toBeDisabled();
      await expect(p.locator('#sys-dbms option:checked')).toHaveText('PostgreSQL');
      await expect(p.locator('#sys-ver')).toHaveValue('16 · G16PS');
      await expect(p.locator('#nm-fk')).toHaveValue('%(ChildTable)_%(ParentTable)_FK%(Seq)');
    };
    await opened();
    // 등록 직후에는 시스템 목록을 다시 받아 편집 칸을 새로 그린다 — 그 사이 토글이 사라지지 않게 서버 값으로 다시 연 뒤 바꾼다(상태 기반, 고정 대기 없음)
    await p.goto('/settings?sys=G16P#sys');
    await opened();
    // 모델 확정 최종 승인 사용 여부(settings.html 122) — 새 시스템은 켬으로 시작한다. 바꿔 저장 → 다시 열어 확인
    const fin = p.locator('#fin-model input[type="checkbox"]');
    await expect(fin).toBeChecked();
    const patch = () => p.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/systems/G16P' && r.request().method() === 'PATCH');
    // ① 끄기(켬 → 끔)는 느슨해지는 변경 — 목업 settings.html 479 ~ 506: 사유 창 ‘결재 정책 — 기관 담당자 확인 요청’ → 확인 요청 · 확인 전에는 켬 그대로
    await fin.setChecked(false);
    await expect(p.locator('#sb-msg')).toContainText('저장하지 않은 변경 1건');
    await p.locator('#sb-save').click();
    const ask = p.getByRole('dialog', { name: '결재 정책 — 기관 담당자 확인 요청' });
    await expect(ask).toContainText('모델 확정 최종 승인 끔');
    await ask.getByLabel('사유').fill('MD-40 모델 확정 최종 승인 끔');
    const [off] = await Promise.all([patch(), ask.getByRole('button', { name: '확인', exact: true }).click()]);
    expect(off.status(), await off.text()).toBe(200);
    const ar = ((await off.json()) as { adminRequest?: { id: string } | null }).adminRequest;
    expect(ar, '확인 요청').toBeTruthy();
    // 목업 506: ‘기관 담당자 확인을 요청했습니다 — 확인되면 적용됩니다(7일 안)’
    await expect(p.locator('.toasts')).toContainText('기관 담당자 확인을 요청했습니다 — 확인되면 적용됩니다');
    await expect(fin).toBeChecked();
    // 기관 담당자(town — 저장한 사람과 다른 계정)가 확인하면 적용 → 다시 열어도 끔
    await confirmAdminRequest(BASE, ar!.id, 'town');
    // 같은 주소 goto는 해시 이동이라 다시 읽지 않는다 — 새로 열어 서버 값을 본다
    await p.reload();
    await opened();
    await expect(fin).not.toBeChecked();
    // ② 켜기(끔 → 켬)는 조이는 변경 — 바로 저장. 목업 settings.html 499: ‘저장했습니다 — 결재선: … 모델 최종 승인 …’ + 저장 바 ‘저장됨’(429)
    await fin.setChecked(true);
    await expect(p.locator('#sb-msg')).toContainText('저장하지 않은 변경 1건');
    const [sv] = await Promise.all([patch(), p.locator('#sb-save').click()]);
    expect(sv.status(), await sv.text()).toBe(200);
    await expect(p.locator('.toast').last()).toContainText('저장했습니다 — 결재선: 모델 확정 최종 승인 켬');
    await expect(p.locator('#sb-msg')).toContainText('저장됨');
    await p.reload(); // 다시 열어 서버 값으로(같은 주소 goto는 다시 읽지 않음)
    await opened();
    await expect(p.locator('#fin-model input[type="checkbox"]')).toBeChecked();
    // 시스템 홈 배지도 등록한 기준(system.html — DBMS 버전 · 스키마)
    await p.goto('/system?system=G16P');
    await expect(p.locator('#sys-badge')).toHaveText('PostgreSQL 16 · G16PS');
    await p.context().close();
  });

  test('[SC-41][PH-R03] 설정 › 시스템 — DBMS 읽기 전용 + 안내 · 명명 템플릿(테이블 · PK · FK) + 전/후 미리보기 · 데이터 타입 매핑 · 모델 확정 최종 승인', async ({ browser }) => {
    const p = await openAs(browser, BASE, 'tadm');
    await p.goto('/settings#sys');
    const pane = p.locator('#st-pane-sys');
    await expect(pane).toBeVisible();
    await expect(pane.locator('#sys-dbms')).toBeDisabled();
    await expect(pane).toContainText('DBMS는 시스템을 등록할 때 정하고 바꿀 수 없습니다');
    await expect(pane.locator('#nm-table')).toHaveValue('%(EntityStdName)%(ClassSuffix)');
    await expect(pane.locator('#nm-pk')).toHaveValue('%(TableName)_PK');
    await expect(pane.locator('#nm-fk')).toHaveValue('%(ChildTable)_%(ParentTable)_FK%(Seq)');
    await expect(pane).toContainText('미리보기');
    await expect(pane).toContainText('DLVRBL_M_PK');
    await expect(pane).toContainText('데이터 타입 매핑');
    await expect(pane).toContainText('모델 확정 최종 승인');
    await p.context().close();
  });

  test('[ST-R02] 시스템 등록(분류체계 = 기관 사전 하나) — 설정 › 시스템 [시스템 등록] → 고르기 상자에 새 시스템 선택 · 안내, 사전 선택 칸 없음 · 상단 사전 판 고정', async ({ browser }) => {
    const p = await openAs(browser, BASE, 'tadm');
    await p.goto('/settings#sys');
    await expect(p.locator('#st-pane-sys')).toContainText('명명 템플릿', { timeout: 15_000 });
    // 목업 99: 시스템 고르기 상자 옆 [시스템 정보] · [시스템 등록]
    await p.getByRole('button', { name: /시스템 등록/ }).click();
    const dlg = p.getByRole('dialog', { name: '시스템 등록' });
    await expect(dlg).toBeVisible();
    await expect(dlg.getByLabel(/사전/)).toHaveCount(0);
    await dlg.getByLabel(/코드/).first().fill('G16S');
    await dlg.getByLabel(/이름/).first().fill('보강시스템');
    const ver = dlg.getByLabel(/버전/).first();
    if (await ver.isVisible().catch(() => false)) await ver.fill('16');
    const sch = dlg.getByLabel(/스키마/).first();
    if (await sch.isVisible().catch(() => false)) await sch.fill('G16S');
    // 목업 settings.html 165 ~ 175: 등록 창은 ‘DBMS를 바꿀 수 없다는 것을 확인’ 체크가 있어야 등록된다(MD-40 시험과 같은 창)
    await dlg.locator('#sr-ok').check();
    const [res] = await Promise.all([
      p.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/systems' && r.request().method() === 'POST'),
      dlg.getByRole('button', { name: /등록/ }).last().click(),
    ]);
    expect(res.status(), await res.text()).toBe(201);
    await expect(p.locator('#st-pane-sys select').first()).toContainText('보강시스템');
    await p.goto('/dictionary');
    await expect(p.locator('#dictver')).toHaveText('공통표준 8차(2025.11)');
    await p.context().close();
  });
});
