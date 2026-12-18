// S-08 게이트 B 차단(타입 누락 · 예약어) → 고친 뒤 DDL 4종(DBMS), 조회만은 내려받기 불가(T-P2-704, 역할 시나리오 QA)
// 기대 근거(구현에서 베끼지 않음):
// - 목업 docs/ux/mockups/ddl.html: 기준 띠 146 ~ 152줄(작업본 · 확정본 없음) · 내려받기 이유 dlWhy 154 ~ 155줄(기준 먼저, 그다음 out.export) ·
//   출력 전 점검 72 ~ 77줄 · 300 ~ 310줄(요약 · 표 · [모델에서 열기] · [복사] 흐리게 + 툴팁 · [내려받기] 흐리게 + 이유) · 복사 토스트 314줄.
// - docs/impl/trace/behaviors/ddl.json BH-ddl-001 · 016 · 017 · 020 · 021 · 022 · 025 · 032 · 034 · 036.
// - 점검 문구: packages/domain outputs.ts GATE_B_MSG(GB-RESERVED · GB-COL-TYPE · GB-NAME-LEN) — rules 게이트 B가 쓰는 문구 그대로.
// - DDL 방언: rules 골든 packages/rules/test/fixtures/ddl/*.create.sql 의 특징 줄(Oracle · Tibero VARCHAR2 · NUMBER · DATE · COMMENT ON,
//   PostgreSQL VARCHAR · NUMERIC · TIMESTAMP(0) · COMMENT ON, MySQL VARCHAR · DECIMAL · DATETIME · 줄 안 COMMENT '…' · ) COMMENT='…').
// - 권한표 packages/rules PERMS: model.view = '*'(내부 = 기관 전체, 외주 = 담당 시스템) · out.export = modeler · da · owner · auditor(역할 없음 · admin 없음).
// - 계약 outputs.openapi.json outputsGetDdl · outputsGetDdlGate · outputsDownloadDdl, 설계 §5.5(공식 DDL = 확정 스냅샷, M-7) ·
//   702 내려받기 검사 순서(outputs.service.ts 282줄 — ① 본문 ② 범위 · out.export · 사본 열람 ③ 없음 ④ 기준 work · ended 409).
// - 계정 packages/domain test-accounts: tmod(modeler · 외주 · ERP) · tda(da · ERP · 내부) · tview(역할 없음 · 내부) · tadm(준비만).
// 준비: 시드에는 시스템이 없다 — tadm이 API로 ERP · SCM(아무 시험 모델러의 담당도 아님) + SCM 영역을 만들고, tmod가 엑셀 정의서를 실제
//   model-imports API로 가져와 v1 작업본을 만든다(DB 직접 삽입 없음). 읽기 worker는 이 파일이 띄우고 끈다(DB를 다시 만들면 다시 띄운다).
// 고치는 길: 모델 화면 편집은 공동 편집 서버가 E2E webServer에 없어 쓸 수 없다 → 고친 엑셀 파일로 새 영역을 가져온다(실제 API). 테이블 물리명은
//   시스템 안에서 유일해야 하므로 고친 파일은 접두어가 다르다(S08F).
// DDL 4종: DBMS는 시스템을 만들 때 고정되고 편집 담당 계정은 ERP뿐 → DBMS마다 describe를 나누고 시작에 DB를 시드로 되돌린 뒤(restoreSeed) ERP를 그 DBMS로 만든다.
// 배정 단계로 미룬 칸(시험을 만들지 않음 — T-P2-602 확정 신청 BE 병합 뒤, S-06 T-P2-604 · S-18 T-P2-705): 확정본 · 제출 사본 기준 내려받기 200 · 파일 이름 · BOM ·
//   머리 주석(결재 문서 · 스냅숏 해시) · 감사 행(BH-ddl-023 · R-14) · 개인정보 사유 창 · 사본 차단 배너 · 확정본 기준 tview 툴팁 ‘조회 전용 — …’ ·
//   차단만 있을 때 내려받기 툴팁 ‘차단 항목을 고쳐야 내려받을 수 있습니다’(BH-021 — 작업본에서는 dlWhy가 먼저) · 담당 밖 모델러 툴팁(BH-024) · 상태 바뀜 다시 열기(BH-039) · 검토용 열람 제한.
// 판정 방식(F-513 · T-P3-021): 사례마다 그 자리에서 판정한다 — gap()은 차이를 soft 단언으로 그 시험에 실패로 남기고(뒤 확인은 계속), 파일 끝에
//   모아 판정하지 않는다(동작 ID가 붙은 시험이 차이가 있는데 통과로 보이지 않게). 1 ~ 5 단계와 ① Oracle은 앞 단계 결과(영역 id)를 쓰므로
//   한 serial 묶음 — 묶음 안 실패 뒤 사례는 건너뜀(의존 — 통과로 세지 않음). DDL 4종 ② ~ ④는 묶음 밖(파일 기본 모드)이라 묶음이 실패해도
//   새 worker에서 파일 시작 준비 + 자기 준비(시드 복원 · ERP를 그 DBMS로)로 따로 돈다.
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import type { ChildProcess } from 'node:child_process';
import { expect, test, type APIRequestContext, type APIResponse, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { XLSX_MIME, defXlsx, type DefRow } from '../fixtures/model-def-data';
import { resetScenarioBeforeAll, restoreSeed } from '../fixtures/scenario-db';
import { loginWith, noteGap, testPassword } from './support';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
// F-512: 종료 정리 순서 — Playwright는 afterAll을 선언 순서대로 돈다. 그래서 worker 끄기 · 컨텍스트 닫기를 resetScenarioBeforeAll()보다 먼저 선언해
//   마지막 시드 복원(restoreSeed — DB를 다시 만든다)이 읽기 worker가 꺼진 뒤에 돌게 한다(worker가 DB 연결을 쥔 채 DROP 되지 않게).
test.afterAll('worker 끄기 · 컨텍스트 닫기(시드 복원보다 먼저)', async () => {
  stopImportWorker(worker);
  worker = null;
  for (const c of contexts) await c.close().catch(() => undefined);
  contexts.length = 0;
  for (const n of notes) console.log(`[관찰] ${n}`);
});

resetScenarioBeforeAll();

const ROOT = resolve(__dirname, '../..');
const ENV = parseEnv(readFileSync(resolve(ROOT, '.env'), 'utf8'));
const BASE = `http://localhost:${process.env.WEB_PORT || ENV.WEB_PORT || 5173}`;
/** 목업 기준 스크린샷(e2e/baseline/mockups)과 같은 크기 */
const VIEW = { width: 1920, height: 1080 };
const SHOT_DIR = resolve(ROOT, 'test-results/s704');

type Dbms = 'Oracle' | 'PostgreSQL' | 'MySQL' | 'Tibero';
const DBMS_VER: Record<Dbms, string> = { Oracle: '19c', PostgreSQL: '16', MySQL: '8.0', Tibero: '7' };
const ERP = { code: 'ERP', name: '통합ERP' };
const SCM = { code: 'SCM', name: '공급망' };
const AREA_BLOCK = 'S08주문';
const AREA_FIX = 'S08주문수정';
const AREA_DIFF = 'S08DB규칙';

/** 목업 148줄 — 작업본 · 확정본 없음 띠 */
const BANNER_HEAD = '미리보기 — 승인 전(비공식).';
const BANNER_NO_CONF = '아직 확정본이 없어 작업본 미리보기를 보여 줍니다 — 확정 신청이 승인되면 내려받을 수 있습니다.';
/** 목업 154줄 dlWhy — 기준(작업본)이 먼저 */
const WHY_WORK = '승인된 확정본만 내려받을 수 있습니다';
/** 목업 309줄 */
const COPY_BLOCKED = '차단 항목을 고쳐야 복사할 수 있습니다';
/** BH-ddl-036 작업본 머리 주석 둘째 줄 */
const HEAD_WORK = '-- 미리보기 — 승인 전(비공식) · 결재 문서 없음 — 운영에 반영하지 마세요';
/** F-488 — 목업에 없는 문구(DdlPage 조회 실패 툴팁) */
const F488_FAILED = '새 미리보기를 받지 못했습니다 — 다시 시도하세요';

const col = (t: string, tl: string, c: string, cl: string, type: string, o: DefRow = {}): DefRow => ({ table_name: t, table_logical_name: tl, column_name: c, column_logical_name: cl, data_type: type, ...o });
/** 타입은 논리 타입 약어(시스템 타입 매핑의 키 — V · N · D). 물리 타입 이름(VARCHAR2 등)으로 가져오면 모두 ‘매핑 없음’이 된다(관찰 — 보고) */
const blockRows = (p: string): DefRow[] => [
  col(`${p}_ORD_M`, '주문', 'ORD_NO', '주문번호', 'V', { length: '10', pk_yn: 'Y', required: 'Y' }),
  col(`${p}_ORD_M`, '주문', 'ORDER', '주문순서', 'V', { length: '10' }),
  col(`${p}_ORD_M`, '주문', 'ORD_DT', '주문일시', 'D'),
  col(`${p}_ITEM_M`, '품목', 'ITEM_ID', '품목아이디', 'N', { length: '10', pk_yn: 'Y', required: 'Y' }),
  col(`${p}_ITEM_M`, '품목', 'ITEM_LOC', '품목위치', 'GEO'),
  col(`${p}_ITEM_M`, '품목', 'ITEM_NM', '품목명', 'V'),
];
/** 고친 파일 — 예약어 ORDER → ORDR_SEQ, 매핑 없는 GEO → V(100), 길이 없는 V → V(100)
 *  D-182: 가져온 속성은 이름과 물리명이 모두 사전 용어(주문번호 · ORDR_NO, 주문순서 · ORDR_SEQ, 주문일시 · ORDR_DT)와 같아야 표준(s=ok) — 경고 수(미준수 2건) 유지 */
const fixRows = (p: string): DefRow[] => [
  col(`${p}_ORD_M`, '주문', 'ORDR_NO', '주문번호', 'V', { length: '10', pk_yn: 'Y', required: 'Y' }),
  col(`${p}_ORD_M`, '주문', 'ORDR_SEQ', '주문순서', 'N', { length: '5' }),
  col(`${p}_ORD_M`, '주문', 'ORDR_DT', '주문일시', 'D'),
  col(`${p}_ITEM_M`, '품목', 'ITEM_ID', '품목아이디', 'N', { length: '10', pk_yn: 'Y', required: 'Y' }),
  col(`${p}_ITEM_M`, '품목', 'ITEM_LOC', '품목위치', 'V', { length: '100' }),
  col(`${p}_ITEM_M`, '품목', 'ITEM_NM', '품목명', 'V', { length: '100' }),
];
/** DB별 규칙 파일 — LIMIT(PostgreSQL · MySQL 예약어, Oracle 표 아님) · XML(Oracle 전용 논리 타입) · 32자 컬럼명(Oracle · Tibero 30자 상한, PostgreSQL 63 · MySQL 64) */
const LONG = 'ORDER_RECEIPT_CONFIRMED_DATETIME';
const diffRows = (p: string): DefRow[] => [
  col(`${p}_DIFF_M`, '차이', 'DIFF_ID', '차이아이디', 'N', { length: '10', pk_yn: 'Y', required: 'Y' }),
  col(`${p}_DIFF_M`, '차이', 'LIMIT', '한도', 'N', { length: '5' }),
  col(`${p}_DIFF_M`, '차이', 'DIFF_XML', '차이문서', 'XML'),
  col(`${p}_DIFF_M`, '차이', LONG, '접수확정일시', 'D'),
];

type Id = 'tmod' | 'tview' | 'tda' | 'tadm';
/** 사례별 즉시 판정(F-513) — 차이는 soft 단언으로 지금 시험을 실패로 남기고 뒤 확인은 계속한다(파일 끝에 모으지 않음) */
const gap = async (label: string, check: () => Promise<unknown>): Promise<boolean> => {
  const found: string[] = [];
  const ok = await noteGap(found, label, check);
  expect.soft(ok, found[0] ?? label).toBe(true);
  return ok;
};
const notes: string[] = [];
const note = (s: string) => {
  notes.push(s);
  test.info().annotations.push({ type: '관찰', description: s });
};

const P = {} as Record<Id, Page>;
const contexts: BrowserContext[] = [];
let worker: ChildProcess | null = null;
let scmAreaId = '';
let blockAreaId = '';
let fixAreaId = '';
let blockCount = -1;

const api = (id: Id): APIRequestContext => P[id].context().request;
const W = { origin: BASE };
let keyN = 0;
const idem = () => ({ ...W, 'idempotency-key': `s08-${Date.now()}-${keyN++}` });
const json = async <T>(r: APIResponse, status = 200): Promise<T> => {
  expect(r.status(), `${r.url()} — ${(await r.text()).slice(0, 300)}`).toBe(status);
  return (await r.json()) as T;
};
/** 오류 응답 상태 · code(+ detail 일부) */
const apiErr = async (r: APIResponse, status: number, code: string, detail?: Record<string, unknown>) => {
  const body = await r.text();
  const j = JSON.parse(body || '{}') as { code?: string; detail?: Record<string, unknown> };
  const got: Record<string, unknown> = { status: r.status(), code: j.code };
  const want: Record<string, unknown> = { status, code };
  if (detail) for (const k of Object.keys(detail)) {
    got[k] = j.detail?.[k];
    want[k] = detail[k];
  }
  expect(got, `${new URL(r.url()).pathname} — ${body.slice(0, 200)}`).toEqual(want);
};

async function shot(id: Id, step: string): Promise<void> {
  await P[id].screenshot({ path: resolve(SHOT_DIR, `${step}-${id}.png`), fullPage: false }).catch(() => undefined);
}

interface Finding { id: string; lvl: string; msg: string; fix: string; entityId?: string; attrId?: string }
interface GateRes { basis: { kind: string; ver: number }; gate: { block: Finding[]; warn: Finding[]; counts: { tables: number; relations: number; block: number; warn: number } } }
interface DdlRes { basis: { kind: string; ver: number }; sql: string; lineCount: number; gate: GateRes['gate'] }
const gateOf = async (id: Id, area: string) => json<GateRes>(await api(id).get(`/api/v1/areas/${area}/ddl/gate`));
const ddlOf = async (id: Id, area: string) => json<DdlRes>(await api(id).get(`/api/v1/areas/${area}/ddl`));
/** 702 parseDownload — 기준 없이(기본 기준) · 꼴이 맞는 해시(작업본은 해시가 없지만 본문 형식 검사를 넘으려고) */
const ZERO_HASH = `sha256:${'0'.repeat(64)}`;
const download = (id: Id, area: string) => api(id).post(`/api/v1/areas/${area}/ddl/download`, { headers: W, data: { preset: 'create', scope: 'area', expectedHash: ZERO_HASH } });

/** 엑셀 정의서 가져오기(실제 model-imports API) — 올리기 → 읽기 끝(ready) → 계획 → 반영. 반영된 영역 id */
async function importArea(sys: string, areaName: string, rows: DefRow[]): Promise<string> {
  const up = await api('tmod').post(`/api/v1/systems/${sys}/model-imports`, {
    headers: idem(),
    multipart: { target: 'new_area', areaName, file: { name: `${areaName}.xlsx`, mimeType: XLSX_MIME, buffer: await defXlsx(rows) } },
  });
  const id = (await json<{ id: string }>(up, 202)).id;
  let b = { status: '', rev: 0 };
  await expect.poll(async () => {
    b = (await json<{ batch: typeof b }>(await api('tmod').get(`/api/v1/model-imports/${id}`))).batch;
    return b.status;
  }, { timeout: 60_000, message: `${areaName} 가져오기 읽기` }).toBe('ready');
  const plan = await json<{ planSeq: number }>(await api('tmod').get(`/api/v1/model-imports/${id}/plan`));
  const done = await json<{ areaId: string; ver: number }>(await api('tmod').post(`/api/v1/model-imports/${id}/commit`, { headers: { ...idem(), 'if-match': String(b.rev) }, data: { planSeq: plan.planSeq } }));
  expect(done.ver, `${areaName} v1`).toBe(1);
  return done.areaId;
}

async function apiLogin(id: Id): Promise<void> {
  const r = await P[id].context().request.post('/api/v1/auth/login', { headers: W, data: { id, password: testPassword() } });
  expect(r.status(), `${id} 로그인`).toBe(200);
}
async function openCtx(browser: Browser, id: Id, login: boolean): Promise<void> {
  const ctx = await browser.newContext({ baseURL: BASE, viewport: VIEW });
  contexts.push(ctx);
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
  P[id] = await ctx.newPage();
  if (login) await apiLogin(id);
}
async function createSystem(code: string, name: string, dbms: Dbms): Promise<void> {
  const r = await api('tadm').post('/api/v1/systems', { headers: idem(), data: { code, name, dbms, dbmsVersion: DBMS_VER[dbms], schema: code } });
  expect(r.status(), `시스템 ${code}(${dbms}) — ${await r.text()}`).toBe(201);
}

/** /ddl 화면을 열고 미리보기 · 점검이 그려질 때까지 */
async function openDdl(id: Id, area: string): Promise<Page> {
  const p = P[id];
  await p.goto(`/ddl?area=${area}`);
  await expect(p.locator('#sql .ln').first()).toBeVisible({ timeout: 20_000 });
  await expect(p.locator('#gb-text')).toBeVisible();
  return p;
}
/** 화면 SQL 본문(줄 번호 제외) — 목업 sqlText와 같은 방식 */
const screenSql = (p: Page) =>
  p.evaluate(() => [...document.querySelectorAll('#sql .ln')].map((l) => {
    const c = l.cloneNode(true) as HTMLElement;
    c.querySelector('i')?.remove();
    return c.textContent ?? '';
  }));
const countOf = (p: Page, k: string) => p.locator('#gb-body .mline span', { hasText: k }).locator('b');

test.beforeAll('worker · 시스템 ERP(Oracle) · SCM · SCM 영역(API) · 역할별 컨텍스트', async ({ browser }) => {
  test.setTimeout(240_000);
  mkdirSync(SHOT_DIR, { recursive: true });
  worker = await startImportWorker();
  await openCtx(browser, 'tadm', true);
  await createSystem(ERP.code, ERP.name, 'Oracle');
  await createSystem(SCM.code, SCM.name, 'Oracle');
  const a = await api('tadm').post(`/api/v1/systems/${SCM.code}/areas`, { headers: idem(), data: { name: '공급망 기준', description: '', owner: null } });
  scmAreaId = (await json<{ id: string }>(a, 201)).id;
  for (const id of ['tview', 'tda'] as const) await openCtx(browser, id, true);
  await openCtx(browser, 'tmod', false);
});

/** DB별 규칙 판정(BH-017) — 그 DBMS에서 막혀야 할 것 · 막히면 안 되는 것 */
const DIFF_EXPECT: Record<Dbms, { has: string[]; not: RegExp[] }> = {
  Oracle: { has: [`차이.접수확정일시: 이름 ${LONG} 32자 — Oracle 상한 30자를 넘습니다`], not: [/'LIMIT'/, /매핑 없음\(XML\)/] },
  Tibero: { has: [`차이.접수확정일시: 이름 ${LONG} 32자 — Tibero 상한 30자를 넘습니다`, '차이.차이문서: 타입 없음 — 매핑 없음(XML)'], not: [/'LIMIT'/] },
  PostgreSQL: { has: ["차이.한도: 물리명 'LIMIT'은(는) PostgreSQL 예약어", '차이.차이문서: 타입 없음 — 매핑 없음(XML)'], not: [/상한 \d+자/] },
  MySQL: { has: ["차이.한도: 물리명 'LIMIT'은(는) MySQL 예약어", '차이.차이문서: 타입 없음 — 매핑 없음(XML)'], not: [/상한 \d+자/] },
};
/** 고친 파일 DDL의 방언 특징 줄(rules 골든 *.create.sql) */
const DIALECT: Record<Dbms, Array<[string, RegExp]>> = {
  Oracle: [['VARCHAR2(10)', /^\s+ORDR_NO\s+VARCHAR2\(10\) NOT NULL,$/m], ['NUMBER(10)', /^\s+ITEM_ID\s+NUMBER\(10\) NOT NULL,$/m], ['DATE', /^\s+ORDR_DT\s+DATE,$/m], ['COMMENT ON COLUMN', /^COMMENT ON COLUMN ERP\.S08F_ORD_M\.ORDR_NO IS '주문번호';$/m]],
  Tibero: [['VARCHAR2(10)', /^\s+ORDR_NO\s+VARCHAR2\(10\) NOT NULL,$/m], ['NUMBER(10)', /^\s+ITEM_ID\s+NUMBER\(10\) NOT NULL,$/m], ['DATE', /^\s+ORDR_DT\s+DATE,$/m], ['COMMENT ON COLUMN', /^COMMENT ON COLUMN ERP\.S08F_ORD_M\.ORDR_NO IS '주문번호';$/m]],
  PostgreSQL: [['VARCHAR(10)', /^\s+ORDR_NO\s+VARCHAR\(10\) NOT NULL,$/m], ['NUMERIC(10)', /^\s+ITEM_ID\s+NUMERIC\(10\) NOT NULL,$/m], ['TIMESTAMP(0)', /^\s+ORDR_DT\s+TIMESTAMP\(0\),$/m], ['COMMENT ON COLUMN', /^COMMENT ON COLUMN ERP\.S08F_ORD_M\.ORDR_NO IS '주문번호';$/m]],
  MySQL: [['VARCHAR(10) + 줄 안 COMMENT', /^\s+ORDR_NO\s+VARCHAR\(10\) NOT NULL COMMENT '주문번호',$/m], ['DECIMAL(10)', /^\s+ITEM_ID\s+DECIMAL\(10\) NOT NULL COMMENT '품목아이디',$/m], ['DATETIME', /^\s+ORDR_DT\s+DATETIME COMMENT '주문일시',$/m], [") COMMENT='주문'", /^\) COMMENT='주문';$/m]],
};
const dbmsNames = (s: string) => (['Oracle', 'Tibero', 'PostgreSQL', 'MySQL'] as const).filter((x) => s.includes(x));

/** 고친 영역 · DB별 규칙 영역 — 화면 · API로 방언 · 차단 0 · DB별 판정 확인 */
async function checkDbms(dbms: Dbms, fixArea: string, diffArea: string): Promise<void> {
  const p = await openDdl('tmod', fixArea);
  const d = await ddlOf('tmod', fixArea);
  await gap(`${dbms} 고친 영역 차단 0(API) — ${d.gate.block.map((f) => f.msg).join(' / ')}`, async () => expect(d.gate.counts.block).toBe(0));
  await gap(`${dbms} 고친 영역 화면 요약 차단 0`, () => expect(countOf(p, '차단')).toHaveText('0'));
  await gap(`${dbms} [복사] 켜짐`, () => expect(p.locator('#copy')).not.toHaveAttribute('aria-disabled', 'true'));
  await gap(`${dbms} [내려받기] 흐리게 · 기준 먼저`, () => expect(p.locator('#dl')).toHaveAttribute('title', WHY_WORK));
  const lines = await screenSql(p);
  const sql = lines.join('\n');
  await gap(`${dbms} 화면 SQL = API sql`, async () => expect(sql).toBe(d.sql.replace(/\n$/, '')));
  await gap(`${dbms} 머리 둘째 줄(BH-036)`, async () => expect(lines[1]).toBe(HEAD_WORK));
  for (const [k, re] of DIALECT[dbms]) await gap(`${dbms} 방언 ${k}`, async () => expect(sql).toMatch(re));
  note(`${dbms} 고친 영역 DDL 앞 8줄 = ${lines.slice(2, 10).join(' ⏎ ')}`);
  await shot('tmod', `06-${dbms.toLowerCase()}-fixed`);
  const g = await gateOf('tmod', diffArea);
  const msgs = g.gate.block.map((f) => f.msg);
  note(`${dbms} DB별 규칙 영역 차단 ${msgs.length} — ${msgs.join(' / ')}`);
  for (const m of DIFF_EXPECT[dbms].has) await gap(`${dbms} DB별 규칙 차단 ‘${m}’(BH-017)`, async () => expect(msgs).toContain(m));
  for (const re of DIFF_EXPECT[dbms].not) await gap(`${dbms} DB별 규칙 — ${re} 차단 없음(BH-017)`, async () => expect(msgs.filter((m) => re.test(m))).toEqual([]));
  await gap(`${dbms} DB별 규칙 문구의 DBMS 이름 = ${dbms}`, async () => expect([...new Set(msgs.flatMap(dbmsNames))].filter((x) => x !== dbms)).toEqual([]));
  const q = await openDdl('tmod', diffArea);
  for (const m of DIFF_EXPECT[dbms].has) await gap(`${dbms} 화면 차단 행 ‘${m}’`, () => expect(q.locator('#gb-body tbody tr', { hasText: m })).toHaveCount(1));
  await shot('tmod', `06-${dbms.toLowerCase()}-diff`);
}

test.describe.serial('흐름 — 차단 → 고친 뒤 → 조회만 → 범위 밖 → ① Oracle → F-488 관찰(앞 단계 영역을 쓰므로 차례로)', () => {
  test('[S-08][SC-37][BH-ddl-032][BH-ddl-016][BH-ddl-017][BH-ddl-021][BH-ddl-020] 1 차단 — tmod: 예약어 · 타입 매핑 없음 · 길이 없음 → 점검 차단 행 · [복사] · [내려받기] 흐리게 · [모델에서 열기]', async () => {
    test.setTimeout(120_000);
    const p = P.tmod;
    expect((await loginWith(p, 'tmod', testPassword())).status(), 'tmod 로그인(화면)').toBe(200);
    blockAreaId = await importArea(ERP.code, AREA_BLOCK, blockRows('S08'));
    await openDdl('tmod', blockAreaId);
    // BH-032 — 확정본 없음 → 작업본 미리보기 띠
    await gap('1 기준 띠 보임(BH-032)', () => expect(p.locator('#src-banner')).toBeVisible());
    await gap('1 띠 ‘미리보기 — 승인 전(비공식).’ + 확정본 없음 문구(목업 148줄)', async () => {
      await expect(p.locator('#src-banner')).toContainText(BANNER_HEAD);
      await expect(p.locator('#src-banner')).toContainText(BANNER_NO_CONF);
    });
    await gap('1 [vN 확정본으로 보기] 없음(확정본 없음)', () => expect(p.getByRole('link', { name: /확정본으로 보기/ })).toHaveCount(0));
    // API 게이트(outputsGetDdlGate) — 차단 건수 = 화면 숫자
    const g = await gateOf('tmod', blockAreaId);
    expect(g.basis.kind, '기본 기준 = 작업본(확정본 없음)').toBe('work');
    blockCount = g.gate.counts.block;
    note(`1 API 게이트 차단 ${blockCount} · 경고 ${g.gate.counts.warn} — ${g.gate.block.map((f) => `${f.id}:${f.msg}`).join(' / ')}`);
    await gap('1 화면 요약 차단 수 = API counts.block', () => expect(countOf(p, '차단')).toHaveText(String(blockCount)));
    await gap('1 화면 배너 ‘출력 전 점검: 차단 N · 경고 M.’(목업 300줄)', () => expect(p.locator('#gb-text')).toContainText(`출력 전 점검: 차단 ${blockCount} · 경고 ${g.gate.counts.warn}.`));
    await gap('1 차단 표 행 수 = API block 수', () => expect(p.locator('#gb-body tbody tr', { has: p.locator('.badge.b-danger') })).toHaveCount(g.gate.block.length));
    // BH-016 · 017 — 문구는 rules 게이트 B(GATE_B_MSG) 그대로
    const want = ["주문.주문순서: 물리명 'ORDER'은(는) Oracle 예약어", '품목.품목위치: 타입 없음 — 매핑 없음(GEO)', '품목.품목명: 타입 없음 — 길이 없음(V)'];
    for (const m of want) {
      await gap(`1 API 차단에 ‘${m}’`, async () => expect(g.gate.block.map((f) => f.msg)).toContain(m));
      await gap(`1 화면 차단 행 ‘${m}’`, () => expect(p.locator('#gb-body tbody tr', { hasText: m }).locator('.badge')).toHaveText('차단'));
    }
    // BH-021 — 차단 ≥ 1 → [복사] 흐리게 + 툴팁, [내려받기] 흐리게(작업본이라 이유는 기준 먼저 — 목업 154줄)
    await gap('1 [복사] 흐리게(aria-disabled)', () => expect(p.locator('#copy')).toHaveAttribute('aria-disabled', 'true'));
    await gap(`1 [복사] 툴팁 ‘${COPY_BLOCKED}’(목업 309줄)`, () => expect(p.locator('#copy')).toHaveAttribute('title', COPY_BLOCKED));
    await gap('1 [내려받기 .sql] 흐리게(aria-disabled)', () => expect(p.locator('#dl')).toHaveAttribute('aria-disabled', 'true'));
    await gap(`1 [내려받기] 툴팁 ‘${WHY_WORK}’(목업 154 · 310줄 — 기준 먼저)`, () => expect(p.locator('#dl')).toHaveAttribute('title', WHY_WORK));
    await gap('1 점검 안내 ‘내려받기: …’(목업 307줄)', () => expect(p.locator('#dl-why')).toHaveText(`내려받기: ${WHY_WORK}`));
    // 흐린 [복사]를 눌러도 클립보드 · 토스트 없음
    await p.locator('#copy').click({ force: true }); // 흐린 버튼(aria-disabled)은 Playwright가 클릭 가능해질 때까지 기다리므로 force
    await gap('1 흐린 [복사] 클릭 — 복사 토스트 없음', () => expect(p.locator('.toast', { hasText: '클립보드에 복사했습니다' })).toHaveCount(0));
    // BH-020 — [모델에서 열기] 주소(model?area=&focus=<엔터티>) — 주소만 확인
    const ord = g.gate.block.find((f) => f.msg.includes("'ORDER'"));
    const row = p.locator('#gb-body tbody tr', { hasText: "'ORDER'" });
    await gap('1 [모델에서 열기] 주소(BH-020)', async () => expect(row.getByRole('link', { name: '모델에서 열기', exact: true })).toHaveAttribute('href', `/model?area=${blockAreaId}&focus=${ord?.entityId ?? '?'}`));
    const stdLink = row.getByRole('link', { name: '표준 맞추기', exact: true });
    const stdHref = (await stdLink.count()) ? await stdLink.first().getAttribute('href') : null;
    note(`1 예약어 행 [표준 맞추기] 주소 = ${stdHref ?? '(없음)'} — 목업 302줄은 &a=<속성 이름>(x.a.n), BH-020은 &a=<속성>`);
    await gap('1 [표준 맞추기] 주소 앞부분(BH-020 — 작업본 · 표준 관련 항목)', async () => expect(stdHref ?? '').toMatch(new RegExp(`^/standardize\\?area=${blockAreaId}&f=todo&from=ddl&e=${ord?.entityId ?? '?'}(&a=.+)?$`)));
    const typ = p.locator('#gb-body tbody tr', { hasText: '매핑 없음(GEO)' });
    await gap('1 타입 행(fix model)은 [표준 맞추기] 없음', () => expect(typ.getByRole('link', { name: '표준 맞추기', exact: true })).toHaveCount(0));
    await shot('tmod', '01-block');
  });

  test('[S-08][OUT-R02][BH-ddl-022][BH-ddl-034][BH-ddl-036][BH-ddl-032] 2 고친 뒤 — tmod: 차단 0 → [복사] 켜짐 · 토스트 · ‘미리보기 — 승인 전’ 머리, [내려받기]는 흐리게 + 이유 · API 409', async () => {
    test.setTimeout(120_000);
    const p = P.tmod;
    fixAreaId = await importArea(ERP.code, AREA_FIX, fixRows('S08F'));
    await openDdl('tmod', fixAreaId);
    const d = await ddlOf('tmod', fixAreaId);
    expect(d.gate.counts.block, `고친 영역 차단 0 — ${d.gate.block.map((f) => f.msg).join(' / ')}`).toBe(0);
    await gap('2 화면 요약 차단 0', () => expect(countOf(p, '차단')).toHaveText('0'));
    // 가져온 속성의 표준 상태는 이름 기준(목업 import-excel stdOf — D-180): 사전 용어 이름(주문번호 · 주문순서 · 주문일시 · 품목명)은 표준(ok),
    // 사전 용어가 아닌 품목아이디 · 품목위치는 comb · unreg → 경고 GB-STD-NONCOMP ‘{엔터티}.{속성}: 미준수’(rules ddl.ts · 목업 ddl.html 307줄 경고 행)
    const nonComp = ['품목.품목아이디: 미준수', '품목.품목위치: 미준수'];
    expect(d.gate.counts.warn, `고친 영역 경고 = 표준 미준수 ${nonComp.length}건`).toBe(nonComp.length);
    for (const w of nonComp) await gap(`2 점검 표 경고 행 ‘${w}’(목업 307줄)`, () => expect(p.locator('#gb-body tbody tr', { hasText: w })).toContainText('경고'));
    await gap(`2 배너 ‘출력 전 점검: 차단 0 · 경고 ${nonComp.length}.’`, () => expect(p.locator('#gb-text')).toContainText(`출력 전 점검: 차단 0 · 경고 ${nonComp.length}.`));
    // BH-036 — 작업본 머리 주석
    const lines = await screenSql(p);
    await gap('2 화면 SQL = API sql(줄 번호 제외)', async () => expect(lines.join('\n')).toBe(d.sql.replace(/\n$/, '')));
    await gap(`2 머리 둘째 줄 ‘${HEAD_WORK}’(BH-036)`, async () => expect(lines[1]).toBe(HEAD_WORK));
    await gap('2 머리 첫 줄 ‘-- NeoDB · 통합ERP / S08주문수정 · v1 작업본 · 신규 생성(CREATE)’', async () => expect(lines[0]).toBe(`-- NeoDB · ${ERP.name} / ${AREA_FIX} · v1 작업본 · 신규 생성(CREATE)`));
    // Oracle 방언(골든 oracle.create.sql 특징 줄)
    const sql = lines.join('\n');
    for (const [k, re] of [['VARCHAR2(10) NOT NULL', /^\s+ORDR_NO\s+VARCHAR2\(10\) NOT NULL,$/m], ['NUMBER(5)', /^\s+ORDR_SEQ\s+NUMBER\(5\),$/m], ['DATE', /^\s+ORDR_DT\s+DATE,$/m], ['COMMENT ON COLUMN', /^COMMENT ON COLUMN ERP\.S08F_ORD_M\.ORDR_NO IS '주문번호';$/m]] as const) {
      await gap(`2 Oracle 방언 ${k}`, async () => expect(sql).toMatch(re));
    }
    // BH-022 · 034 — [복사] 켜짐 · 토스트 · 복사본 머리
    await gap('2 [복사] 켜짐(aria-disabled 없음 · 툴팁 없음)', async () => {
      await expect(p.locator('#copy')).not.toHaveAttribute('aria-disabled', 'true');
      await expect(p.locator('#copy')).not.toHaveAttribute('title', /.+/);
    });
    await p.locator('#copy').click();
    await gap(`2 복사 토스트 ‘SQL ${lines.length}줄을 클립보드에 복사했습니다’(목업 314줄 · BH-022)`, () => expect(p.locator('.toast', { hasText: '클립보드에 복사했습니다' }).last()).toHaveText(new RegExp(`SQL ${lines.length}줄을 클립보드에 복사했습니다`)));
    // Windows 클립보드는 줄바꿈을 CRLF로 바꿔 돌려준다(운영체제 동작) — 줄바꿈만 맞춰 비교
    const clip = (await p.evaluate(() => navigator.clipboard.readText()).catch((e: Error) => `(읽기 실패 ${e.message})`)).replace(/\r\n/g, '\n');
    note(`2 클립보드 ${clip.split('\n').length}줄 · 화면 ${lines.length}줄 — 클립보드 앞 2줄 ‘${clip.split('\n').slice(0, 2).join(' ⏎ ')}’ · 끝 ‘${clip.slice(-60)}’`);
    await gap('2 클립보드 = 화면 SQL', async () => expect(clip).toBe(sql));
    await gap('2 복사본 머리에 ‘미리보기 — 승인 전’(BH-034)', async () => expect(clip.split('\n').slice(0, 2).join('\n')).toContain('미리보기 — 승인 전'));
    // M-7 · 목업 154줄 — 작업본은 내려받기 흐리게 + 이유(기준 먼저)
    await gap('2 [내려받기] 흐리게(aria-disabled)', () => expect(p.locator('#dl')).toHaveAttribute('aria-disabled', 'true'));
    await gap(`2 [내려받기] 툴팁 ‘${WHY_WORK}’`, () => expect(p.locator('#dl')).toHaveAttribute('title', WHY_WORK));
    await gap(`2 안내 ‘내려받기: ${WHY_WORK}’(BH-034)`, () => expect(p.locator('#dl-why')).toHaveText(`내려받기: ${WHY_WORK}`));
    const posts: string[] = [];
    p.on('request', (r) => {
      if (r.method() === 'POST' && r.url().includes('/ddl/download')) posts.push(r.url());
    });
    await p.locator('#dl').click({ force: true });
    await gap(`2 흐린 [내려받기] 클릭 — 토스트 ‘${WHY_WORK} — 미리보기는 볼 수 있습니다’(목업 333줄 · BH-034)`, () => expect(p.locator('.toast').last()).toHaveText(new RegExp(`${WHY_WORK} — 미리보기는 볼 수 있습니다`)));
    await gap('2 흐린 [내려받기] — 내려받기 요청 없음', async () => expect(posts).toEqual([]));
    // API — 작업본 기준 내려받기 409 CONFLICT_STATE(④ reason work)
    await gap('2 tmod 내려받기 API 409 CONFLICT_STATE reason work', async () => apiErr(await download('tmod', fixAreaId), 409, 'CONFLICT_STATE', { reason: 'work' }));
    await gap('2 tmod 게이트 API 차단 0', async () => expect((await gateOf('tmod', fixAreaId)).gate.counts.block).toBe(0));
    await shot('tmod', '02-fixed');
  });

  test('[S-08][BH-ddl-025][BH-ddl-034] 3 조회만 — tview: 같은 영역 열림 · 미리보기 · 점검 · [복사]는 tmod와 같음, [내려받기]는 DOM에 있고 흐리게 · API 403 FORBIDDEN(out.export) / tda 409 대조', async () => {
    const p = await openDdl('tview', fixAreaId);
    await gap('3 tview 403 화면 아님', async () => expect(new URL(p.url()).pathname).toBe('/ddl'));
    const [mine, theirs] = [await screenSql(P.tmod), await screenSql(p)];
    await gap('3 tview 미리보기 = tmod 미리보기', async () => expect(theirs).toEqual(mine));
    await gap('3 tview 점검 요약 차단 0', () => expect(countOf(p, '차단')).toHaveText('0'));
    await gap('3 tview [복사] 켜짐', () => expect(p.locator('#copy')).not.toHaveAttribute('aria-disabled', 'true'));
    await p.locator('#copy').click();
    await gap('3 tview 복사 토스트', () => expect(p.locator('.toast', { hasText: '클립보드에 복사했습니다' }).last()).toHaveText(new RegExp(`SQL ${theirs.length}줄을 클립보드에 복사했습니다`)));
    // BH-025 — 숨김 아님(DOM에 있음) · 흐리게. 이유는 목업 154 ~ 155줄 순서 — 지금 기준(작업본)이 먼저
    await gap('3 tview [내려받기] DOM에 있고 보임(숨김 아님)', () => expect(p.locator('#dl')).toBeVisible());
    await gap('3 tview [내려받기] 흐리게', () => expect(p.locator('#dl')).toHaveAttribute('aria-disabled', 'true'));
    await gap(`3 tview [내려받기] 툴팁 ‘${WHY_WORK}’(기준 먼저 — 목업 154줄)`, () => expect(p.locator('#dl')).toHaveAttribute('title', WHY_WORK));
    await gap(`3 tview 안내 ‘내려받기: ${WHY_WORK}’`, () => expect(p.locator('#dl-why')).toHaveText(`내려받기: ${WHY_WORK}`));
    await shot('tview', '03-view');
    // API — 조회 200 · 내려받기 403 FORBIDDEN(detail.perm out.export) — 기준 409보다 먼저(② 다음 ④)
    await gap('3 tview DDL 조회 API 200', async () => expect((await api('tview').get(`/api/v1/areas/${fixAreaId}/ddl`)).status()).toBe(200));
    await gap('3 tview 게이트 API 200 · 차단 0', async () => expect((await gateOf('tview', fixAreaId)).gate.counts.block).toBe(0));
    await gap('3 tview 내려받기 API 403 FORBIDDEN perm out.export', async () => apiErr(await download('tview', fixAreaId), 403, 'FORBIDDEN', { perm: 'out.export' }));
    // tda(out.export 있음) — 같은 요청이 409(기준 work)
    await gap('3 tda 내려받기 API 409 CONFLICT_STATE reason work', async () => apiErr(await download('tda', fixAreaId), 409, 'CONFLICT_STATE', { reason: 'work' }));
    const q = await openDdl('tda', fixAreaId);
    await gap('3 tda [내려받기] 흐리게 · 툴팁 기준 먼저', async () => {
      await expect(q.locator('#dl')).toHaveAttribute('aria-disabled', 'true');
      await expect(q.locator('#dl')).toHaveAttribute('title', WHY_WORK);
    });
    await gap('3 tda [복사] 켜짐', () => expect(q.locator('#copy')).not.toHaveAttribute('aria-disabled', 'true'));
    await shot('tda', '03-da');
    // 차단 영역도 tview는 같은 점검을 본다
    const pb = await openDdl('tview', blockAreaId);
    await gap('3 tview 차단 영역 — 요약 차단 수 = tmod와 같음', () => expect(countOf(pb, '차단')).toHaveText(String(blockCount)));
    await gap('3 tview 차단 영역 — [복사] 흐리게', () => expect(pb.locator('#copy')).toHaveAttribute('aria-disabled', 'true'));
    await shot('tview', '03-view-block');
  });

  test('[S-08][BH-ddl-001] 4 범위 밖 — tmod(외주) → SCM 영역: 공통 403 화면 · API 3종 403 FORBIDDEN_SCOPE / tview · tda(내부)는 조회 200', async () => {
    const p = P.tmod;
    await p.goto(`/ddl?area=${scmAreaId}`);
    // BH-ddl-001 what = ‘<시스템> DDL’(목업)은 계약이 없어 화면이 알 수 없다 — 영역 읽기가 403 FORBIDDEN_SCOPE(detail = action뿐 · ‘존재를 알리지 않음’)라
    //   시스템 이름을 얻을 operation이 없다(T-P2-704 수정 1 확인). 지금은 what ‘DDL’을 받아들이고 차이는 관찰로 남긴다 — 필요한 계약: FORBIDDEN_SCOPE detail.sysName 등(followups).
    await p.waitForURL(/\/error\?code=403/).catch(() => undefined);
    const what403 = new URL(p.url()).searchParams.get('what');
    const whatOk = what403 === `${SCM.name} DDL` ? what403 : 'DDL';
    if (what403 !== `${SCM.name} DDL`) note(`[계약 없음] BH-ddl-001 what 시스템 이름 — 기대 ‘${SCM.name} DDL’ · 실제 ‘${what403}’(범위 밖 영역 읽기 403에 시스템 이름 없음)`);
    // 범위 밖 영역 = 빈 &scope=(목업 ddl.html 87 · F-502 · F-1769) — 역할 문구가 아니라 범위 문구 + [마이페이지] · [홈으로](error.html 48 ~ 50)
    await gap('4 공통 403 화면(BH-001 — 범위 문구 · what ‘공급망 DDL’ 또는 계약 없음 ‘DDL’ · [마이페이지] · [홈으로])', async () => {
      await expect(p).toHaveURL(/\/error\?code=403/);
      const box = p.locator('#err');
      await expect(box.locator('.code')).toHaveText('403 · 권한 없음');
      await expect(box.getByRole('heading', { level: 1 })).toHaveText('이 화면을 볼 권한이 없습니다');
      await expect(box.locator('p')).toHaveText(new RegExp(`^${whatOk}(은|는) 내 조회 범위 밖이라 볼 수 없습니다\\. 조회 범위: 내 담당 시스템\\(.+\\)\\.$`));
      const acts = box.locator('.acts a');
      await expect(acts).toHaveText(['마이페이지', '홈으로']);
      await expect(acts.nth(0)).toHaveAttribute('href', '/mypage#profile');
      await expect(box.getByRole('link', { name: '역할 변경 요청', exact: true })).toHaveCount(0);
      await expect(box.getByRole('link', { name: '담당 시스템 추가 요청', exact: true })).toHaveCount(0);
      await expect(box).not.toContainText(SCM.code);
    });
    await gap('4 403 주소 need · what · 빈 scope', async () => {
      const u = new URL(p.url());
      expect({ need: u.searchParams.get('need'), what: u.searchParams.get('what'), scope: u.searchParams.get('scope') }).toEqual({ need: '이 시스템 조회 범위', what: whatOk, scope: '' });
    });
    note(`4 403 주소 = ${new URL(p.url()).pathname}${new URL(p.url()).search}`);
    if (await p.locator('#err').isVisible().catch(() => false)) note(`4 403 화면 문구 = ${(await p.locator('#err').innerText()).replace(/\s+/g, ' ').trim()}`);
    await shot('tmod', '04-scm');
    await gap('4 tmod DDL 조회 API 403 FORBIDDEN_SCOPE', async () => apiErr(await api('tmod').get(`/api/v1/areas/${scmAreaId}/ddl`), 403, 'FORBIDDEN_SCOPE'));
    await gap('4 tmod 게이트 API 403 FORBIDDEN_SCOPE', async () => apiErr(await api('tmod').get(`/api/v1/areas/${scmAreaId}/ddl/gate`), 403, 'FORBIDDEN_SCOPE'));
    await gap('4 tmod 내려받기 API 403 FORBIDDEN_SCOPE', async () => apiErr(await download('tmod', scmAreaId), 403, 'FORBIDDEN_SCOPE'));
    for (const id of ['tview', 'tda'] as const) {
      await gap(`4 ${id} SCM DDL 조회 API 200(내부 — 기관 전체)`, async () => expect((await api(id).get(`/api/v1/areas/${scmAreaId}/ddl`)).status()).toBe(200));
      await gap(`4 ${id} SCM 게이트 API 200`, async () => expect((await api(id).get(`/api/v1/areas/${scmAreaId}/ddl/gate`)).status()).toBe(200));
    }
    const q = P.tview;
    await q.goto(`/ddl?area=${scmAreaId}`);
    await gap('4 tview SCM /ddl 열림(403 아님)', () => expect(q.locator('#gb-text')).toBeVisible({ timeout: 20_000 }));
    await shot('tview', '04-scm');
  });

  test('[S-08][BH-ddl-017][BH-ddl-036] 6 DDL 4종 ① Oracle — tmod: 고친 영역 방언 · 차단 0, DB별 규칙(30자 상한 · LIMIT · XML 타입)', async () => {
    test.setTimeout(120_000);
    const diff = await importArea(ERP.code, AREA_DIFF, diffRows('S08D'));
    await checkDbms('Oracle', fixAreaId, diff);
  });

  test('[S-08][F-488] 5 목업에 없는 문구 캡처 — tmod: 미리보기 다시 받기 실패 시 [복사] · [내려받기] 툴팁(문구는 고치지 않음 — UX 판정용)', async () => {
    test.setTimeout(60_000);
    const p = await openDdl('tmod', fixAreaId);
    // 이미 받은 미리보기를 다시 받는 요청만 실패시킨다 — 옵션을 바꿨다 되돌리면 캐시된 미리보기를 보여 주며 다시 조회(실패) → 화면이 실패를 어떻게 알리는지 캡처
    await p.locator('#o-cm').uncheck();
    await expect(p.locator('#sql')).not.toHaveAttribute('aria-busy', 'true', { timeout: 20_000 });
    // F-514: 이 문구는 목업에 없는 UX 판정용 캡처다 — 정확한 문구를 합격 조건으로 삼지 않고 관찰(annotation · 콘솔)로만 남긴다.
    //   그래서 문구가 달라도 이 시험은 실패하지 않고, 이 시험은 묶음 마지막이라 실패해도 뒤 DDL 4종(묶음 밖)은 건너뛰지 않는다.
    //   흐름 단언(화면이 다시 그려짐)은 그대로 둔다.
    await p.route(/\/api\/v1\/areas\/[^/]+\/ddl\?/, (r) => r.abort('failed'));
    await p.locator('#o-cm').check();
    const got = await expect(p.locator('#copy')).toHaveAttribute('title', F488_FAILED, { timeout: 30_000 }).then(() => true, () => false);
    note(`5 F-488 [복사] 툴팁 ‘${F488_FAILED}’ 나타남 = ${got ? '예' : '아니오'}`);
    note(`5 F-488 조회 실패 툴팁 — [복사] title = ‘${(await p.locator('#copy').getAttribute('title')) ?? ''}’ · [내려받기] title = ‘${(await p.locator('#dl').getAttribute('title')) ?? ''}’ (목업 309 · 310줄에는 없는 문구)`);
    await shot('tmod', '05-f488-failed');
    await p.unroute(/\/api\/v1\/areas\/[^/]+\/ddl\?/);
    await p.reload();
    await expect(p.locator('#sql .ln').first()).toBeVisible({ timeout: 20_000 });
  });
});

for (const dbms of ['PostgreSQL', 'MySQL', 'Tibero'] as const) {
  test.describe(`DDL 4종 — ${dbms}`, () => {
    let fixA = '';
    let diffA = '';
    test.beforeAll(`DB를 시드로 되돌리고 ERP를 ${dbms}로 만든 뒤 고친 파일 · DB별 규칙 파일 가져오기`, async () => {
      test.setTimeout(240_000);
      // F-512: worker를 끄고 핸들을 비운 뒤 DB를 되돌린다 — 되돌리기 · 다시 띄우기가 실패해도 죽은 핸들이 남지 않고, 띄운 것은 파일 끝 정리가 끈다
      stopImportWorker(worker);
      worker = null;
      await restoreSeed();
      worker = await startImportWorker();
      for (const id of ['tadm', 'tmod'] as const) await apiLogin(id);
      await createSystem(ERP.code, ERP.name, dbms);
      fixA = await importArea(ERP.code, AREA_FIX, fixRows('S08F'));
      diffA = await importArea(ERP.code, AREA_DIFF, diffRows('S08D'));
    });
    test(`[S-08][BH-ddl-017][BH-ddl-036] 6 DDL 4종 — ${dbms}: tmod 고친 영역 방언 · 차단 0, DB별 규칙`, async () => {
      test.setTimeout(120_000);
      await checkDbms(dbms, fixA, diffA);
    });
  });
}
