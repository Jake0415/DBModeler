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
import { expect, request, test, type APIRequestContext, type Page } from '@playwright/test';
import { XLSX_MIME, defXlsx, type DefRow } from '../fixtures/model-def-data';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { stopCollab, type CollabHandle } from '../scenarios/collab-server';
import { basketWords, collabEnvProblem, openAs, startFixedCollab, testPassword } from '../scenarios/support';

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

/** 표준 맞추기에서 ‘사전에 있음’ 행을 모두 골라 적용 → 모델로 돌아감 */
async function applyDictRows(p: Page, area: string): Promise<string> {
  await p.goto(`/standardize?area=${area}`);
  await p.locator('#chips').getByRole('button', { name: /^사전에 있음/ }).click();
  await expect(p.locator('#rows tr').first()).toBeVisible();
  await p.locator('#sd-all').click();
  if (!(await p.locator('#sd-all').isChecked())) for (const c of await p.locator('#rows input[type="checkbox"]:not([disabled])').all()) await c.check();
  await expect(p.locator('#sd-n')).toContainText(/[1-9]\d*건 선택/);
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

test.describe.serial('표준 맞추기 → 모델 검증 → 확정 신청 → 확정본 DDL · 산출물', () => {
  let docId = '';
  test('[ST-R07][MD-52] 표준 맞추기 — 4상태 칩 · 진단 열, 사전에 있음 행을 골라 미리보기(적용 창 · 모델 변경 n건) → [적용] → ‘적용 n건’ 알림 · 모델 속성이 용어 물리명으로', async ({ browser }) => {
    test.setTimeout(120_000);
    const p = await openAs(browser, BASE, 'tmod');
    await p.goto(`/standardize?area=${cfArea}`);
    for (const c of ['표준', '사전에 있음', '조합 가능', '미등록 단어']) await expect(p.locator('#chips').getByRole('button', { name: new RegExp(`^${c} \\d+`) })).toBeVisible();
    // 진단 열 — 행마다 진단 코드 · 문구(목업 standardize.html 178 · 187: T-HAVE ‘사전에 있음 <용어 id>’)
    await expect(rowOf(p, '고객', '고객번호')).toContainText('T-HAVE');
    const msg = await applyDictRows(p, cfArea);
    expect(msg).toMatch(/표준 맞추기 — 적용 [1-9]\d*건 · 재검토로 남김 0건/);
    await expect(p).toHaveURL(/\/model\?area=/);
    // 서버 판정 다시 — 사전에 있음 0
    await p.goto(`/standardize?area=${cfArea}`);
    await expect(p.locator('#chips').getByRole('button', { name: /^사전에 있음 0/ })).toBeVisible({ timeout: 60_000 });
    await expect(p.locator('#chips').getByRole('button', { name: /^표준 [1-9]/ })).toBeVisible();
    await p.context().close();
  });

  test('[PN-38] 확정 신청 패널 — 결재선(DA → 최종) · 참조자 · 예외 목록 확인 → 사유 → 신청 201 · 검토 중', async ({ browser }) => {
    test.setTimeout(120_000);
    const p = await openAs(browser, BASE, 'tmod');
    await openModel(p, cfArea);
    await expect(p.locator('#confirm-btn')).toBeVisible();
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
    docId = ((await res.json()) as { docId: string }).docId;
    await expect(p.locator('#ver')).toContainText(/검토/);
    await p.context().close();
    await approveAll(docId);
  });

  test('[OUT-R01][UIR-02][ST-R09] DDL — 범위 *(업무 영역 전체 · 선택한 테이블 · 시스템 전체)를 칩으로 명시 · 프리셋 · 결과 요약 수 · UTF-8, 선택한 테이블 0개면 막음', async ({ browser }) => {
    const p = await openAs(browser, BASE, 'tmod');
    await p.goto(`/ddl?area=${cfArea}`);
    await expect(p.locator('#vbadge')).toContainText(/v1 확정본/);
    await expect(p.getByText('범위 *', { exact: true })).toBeVisible();
    const chips = p.locator('#scope-chips button');
    await expect(chips).toHaveText([/^업무 영역 전체 \(1\)/, /^선택한 테이블 \(0\)/, /^시스템 전체 \(\d+\)/]);
    await expect(chips.first()).toHaveClass(/\bon\b/);
    await expect(p.locator('#preset option')).toHaveText(['신규 생성 (CREATE)', '변경분 (ALTER)']);
    await expect(p.getByText('인코딩 UTF-8', { exact: true })).toBeVisible();
    await expect(p.locator('#gb-body')).toContainText(/1\s*테이블/);
    await expect(p.locator('#sql')).toContainText('CREATE TABLE');
    await chips.nth(1).click();
    await expect(p.locator('#dl')).toHaveAttribute('aria-disabled', 'true');
    await p.context().close();
  });

  test('[R-14] out.export — 모델러는 확정본 DDL을 내려받는다(파일 이름 · UTF-8 BOM · 감사 기록 토스트), 조회만(tview)은 내려받기 흐리게 + 이유', async ({ browser }) => {
    const p = await openAs(browser, BASE, 'tmod');
    await p.goto(`/ddl?area=${cfArea}`);
    await expect(p.locator('#dl')).not.toHaveAttribute('aria-disabled', 'true');
    const [dl] = await Promise.all([p.waitForEvent('download'), p.locator('#dl').click()]);
    expect(dl.suggestedFilename()).toMatch(/^ERP_.*_v1\.sql$/);
    const buf = await (await dl.createReadStream()).toArray();
    const bytes = Buffer.concat(buf as Buffer[]);
    expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    await expect(p.locator('.toast').last()).toContainText(/UTF-8 · 감사 로그에 기록/);
    await p.context().close();
    const v = await openAs(browser, BASE, 'tview');
    await v.goto(`/ddl?area=${cfArea}`);
    await expect(v.locator('#dl')).toHaveAttribute('aria-disabled', 'true');
    await expect(v.locator('#dl')).toHaveAttribute('title', /조회 전용|권한|모델러/);
    await v.context().close();
  });

  test('[SC-38][OUT-R04][ST-R08] 산출물 — 카드 7종, 테이블 정의서 만들기(확정본) → 최근 산출물 완료 · 받기, 표준 준수검사 결과는 준수율 %', async ({ browser }) => {
    test.setTimeout(120_000);
    const p = await openAs(browser, BASE, 'tmod');
    await p.goto(`/outputs?area=${cfArea}`);
    await expect(p.locator('#cards button.ocard')).toHaveCount(7);
    await expect(p.locator('#cards .ocard').first()).toContainText('테이블 정의서');
    await expect(p.locator('#o-ver')).toContainText(/v1 확정본/);
    await expect(p.locator('#o-go')).not.toHaveAttribute('aria-disabled', 'true');
    await p.locator('#o-go').click();
    const recent = p.locator('#recent tr').first();
    await expect(recent).toContainText('테이블 정의서', { timeout: 60_000 });
    await expect(recent).toContainText(/완료|받기/, { timeout: 60_000 });
    await p.locator('#cards .ocard').filter({ hasText: '표준 준수검사 결과' }).click();
    await expect(p.locator('#pn-out')).toContainText(/준수율\s*\d+(\.\d+)?%/);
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

/** 사전 바구니 신청(화면) — 사유 · 약어 중복 사유 · 경고 확인 → 문서 번호 */
async function submitBasket(p: Page, why: string): Promise<string> {
  await p.locator('#rq-why').fill(why);
  await p.locator('#dup-why').waitFor({ state: 'visible', timeout: 3_000 }).catch(() => undefined);
  if (await p.locator('#dup-why').isVisible()) await p.locator('#dup-why').fill('시험용 새 약어');
  const created = p.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/approvals' && r.request().method() === 'POST');
  const go = p.locator('#rq-go');
  await expect(go).toBeEnabled({ timeout: 15_000 });
  await go.click();
  await p.waitForTimeout(500);
  if ((await go.isVisible()) && (await go.textContent())?.includes('경고 확인')) await go.click();
  const res = await created;
  expect(res.status(), await res.text()).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

test.describe('상위 변경 재검토(MD-51)', () => {
  test('[MD-51] 속성에 건 기관 용어의 단어 약어가 바뀌면(사전 승인) — 모델은 자동으로 고치지 않고 판정이 ‘연결 기준 변경’(재검토 필요)', async ({ browser }) => {
    test.setTimeout(300_000);
    // 1) 기관 단어 둘 + 용어(화면 신청 → API 승인)
    const p = await openAs(browser, BASE, 'tmod');
    await p.goto('/dictionary');
    await basketWords(p, [{ name: '보강재검가', abbr: 'RVWKA' }, { name: '보강재검나', abbr: 'RVWKB' }]);
    await p.locator('#pn-request .chip[data-rq="term"]').click();
    await p.locator('#tm-name').fill('보강재검가보강재검나');
    if ((await p.locator('#tm-abbr').getAttribute('readonly')) === null) await p.locator('#tm-abbr').fill('RVWKA_RVWKB');
    await p.locator('#tm-dom').selectOption({ index: 1 });
    await p.locator('#add-term').click();
    await expect(p.locator('#q-body tr[data-key]')).toHaveCount(3);
    await approveAll(await submitBasket(p, 'MD-51 준비'));
    // 2) 그 용어 이름의 컬럼을 가져와 표준 맞추기로 용어 적용
    const mod = await apiAs('tmod');
    const area = await importArea(mod, 'G16 재검토', [
      col('G16R_X_M', '재검', 'RVWKA_RVWKB', '보강재검가보강재검나', 'V', { length: '10', pk_yn: 'Y', required: 'Y', table_description: '재검토 시험', description: '재검토 시험 컬럼' }),
    ]);
    await judged(mod, area);
    await applyDictRows(p, area);
    const row = async () => {
      const r = await mod.get(`/api/v1/areas/${area}/versions/1/std-align?limit=200`);
      return ((await r.json()) as { items: Array<{ name: string; st: string; reason: string | null }> }).items.find((x) => x.name === '보강재검가보강재검나');
    };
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

  test('[MD-54][MD-53] 판정 사유(SWS 12 + 엔터티 3) — 실제 판정 목록 API: 사전에 없는 단어 속성 = 용어 없음(term_missing), 엔터티 행 = 엔터티 사유, 표준 판정 행은 사유 없음', async ({ browser }) => {
    const p = await openAs(browser, BASE, 'tmod');
    await p.goto(`/standardize?area=${judgeArea}`);
    await expect(rowOf(p, '뷁쀍', '뷁쀍아이디')).toContainText('미등록');
    type Row = { kind: string; name: string; entityName?: string; st: string; reason: string | null };
    const r = await p.request.get(`/api/v1/areas/${judgeArea}/versions/1/std-align?limit=200`);
    expect(r.status(), await r.text()).toBe(200);
    const items = ((await r.json()) as { items: Row[] }).items;
    // MD-53(30-metadata-design 167): 사전에 없는 단어가 든 이름 = ‘용어 없음’
    expect(items.find((x) => x.name === '뷁쀍아이디')?.reason).toBe('term_missing');
    // MD-54(168): SWS 준수(테이블명 있음 · 미준수 컬럼 없음)에 더해 엔터티 용어 미지정 · 테이블명≠엔터티 용어 물리명 · 분류어 접미 불일치를 본다
    //   — 사전에 엔터티 용어가 없는 엔터티(뷁쀍)는 테이블명이 있어도 엔터티 판정 행(kind entity)이 ‘엔터티 용어 미지정’ 계열
    const ent = items.filter((x) => x.kind === 'entity');
    expect(ent.length, '엔터티 판정 행').toBeGreaterThan(0);
    expect(['entity_term_unset', 'table_ne_entity_term', 'class_suffix_mismatch']).toContain(ent[0]!.reason);
    // 속성 행 사유는 컬럼 12개 안 · 엔터티 행 사유는 엔터티 3개 안
    for (const x of items) if (x.reason) expect(x.kind === 'entity' ? x.reason.startsWith('entity_') || x.reason.startsWith('table_') || x.reason.startsWith('class_') : !/^(entity_|table_ne|class_suffix)/.test(x.reason), `${x.name} 사유 ${x.reason}`).toBe(true);
    await p.context().close();
  });

  test('[SC-30][R-19][R-20] 시스템 홈 — 이름 · DBMS 배지 · 요약 · 업무 영역 목록, DA도 [새 업무 영역]으로 영역을 만든다(201), 영역 이름 · 설명 · 담당 수정은 DA 403 · 담당 모델러 200', async ({ browser }) => {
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

  test('[R-19] DA가 설정을 열면 검수 기준 · 권한표 탭만 보인다(rules.edit)', async ({ browser }) => {
    const p = await openAs(browser, BASE, 'tda');
    await p.goto('/settings');
    await expect(p.getByRole('tablist', { name: '설정' }).getByRole('tab')).toHaveText([/검수 기준/, /권한표/]);
    await p.context().close();
  });

  test('[R-18] 첫 화면은 내 담당 시스템 — 영역 없이 표준 맞추기를 열면 담당 시스템의 영역으로 열린다(tmod → 통합ERP, tda2 → 요구사항관리)', async ({ browser }) => {
    const p = await openAs(browser, BASE, 'tmod');
    await p.goto('/standardize');
    await expect(p.locator('#crumb-sys')).toHaveText('통합ERP');
    await p.context().close();
    const q = await openAs(browser, BASE, 'tda2');
    await q.goto('/standardize');
    await expect(q.locator('#crumb-sys')).toHaveText('요구사항관리');
    await expect(q).toHaveURL(new RegExp(`area=${rqArea}`));
    await q.context().close();
  });

  test('[SC-40] 설정 › 기관 — 기관 정보 · 결재(사전 신청 최종 승인 · 결재선 템플릿 · 자기 승인) · 알림(메일) · 도메인 그룹', async ({ browser }) => {
    const p = await openAs(browser, BASE, 'tadm');
    await p.goto('/settings#org');
    const pane = p.locator('#st-pane-org');
    for (const t of ['기관 정보', '사전 신청 최종 승인', '결재선 템플릿', '자기 승인', '메일 알림', '도메인 그룹 · 분류']) await expect(pane).toContainText(t);
    await p.context().close();
  });

  test('[SC-41][MD-40][PH-R03] 설정 › 시스템 — DBMS 읽기 전용 + 안내 · 명명 템플릿(테이블 · PK · FK) + 전/후 미리보기 · 데이터 타입 매핑 · 모델 확정 최종 승인', async ({ browser }) => {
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
