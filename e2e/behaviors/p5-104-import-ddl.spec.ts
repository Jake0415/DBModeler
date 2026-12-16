// T-P5-104 — DDL 가져오기 화면(import.html · SC-36) E2E: SC-36 · RV-R01 · RV-R03 · MS-import-1 · BH-import-001 ~ 028(BH-import-005 제외 — 목업 데모 예시 자동 채움).
// 기대 근거(목업 = 사양 — 구현에서 베끼지 않는다): docs/impl/trace/behaviors/import.json 행 문장 + docs/ux/mockups/import.html
//   29 · 73(경로 첫 칸 = 시스템) · 33 · 75(엑셀 정의서 · DDL 단추) · 38(도구줄 — .sql 파일 · 예시 · 잘못된 예시 · 읽기) · 45 · 86(빈 상태 · 결과 없음 · 빨간 행)
//   · 48 · 123(가져올 위치 ‘이름 · v버전 (이유)’) · 58(새 영역 이름 ‘현행 요구사항 DB’) · 61(아래 고정 줄 · 취소 · 가져오기) · 72(?area= → 취소 주소)
//   · 96(조회 전용 띠) · 139 ~ 146(요청한 시스템 막음) · 189 ~ 193(파일 읽기 — 2MB · 텍스트 아님 · 토스트) · 203 ~ 225(가져오기 — 이름 비움 · 편집 불가 · 다른 탭 사용자)
//   · 226 ~ 245(완료 화면 · 표준 맞추기 · 가져오기 취소) · 97 ~ 116(되살림 · 건너뜀 띠).
// - 실제 브라우저 · 실제 API(102 서버 — DDL 읽기는 동기라 worker가 필요 없다). 자료는 화면 · API로만(DB 직접 쓰기 없음). 파일 시작 · 끝에 DB를 시드 TEMPLATE으로 되돌린다.
// - 행 문장과 목업이 다른 곳은 목업 · 엑셀과 같은 규칙(BH-import-026)을 따른다: 019 · 020 [가져오기] 뒤 바로 표준 맞추기로 가지 않고 완료 화면의 [표준 맞추기](?area=&from=import&imp=<묶음 id>)로.
import { randomUUID } from 'node:crypto';
import { writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { liveItems, renameEntity } from '../../packages/model-doc/src/index';
import { mkArea, startFixedCollab, submitArea } from '../fixtures/area-admin-data';
import { writeDoc } from '../fixtures/r5-code-data';
import { stopCollab, type CollabHandle } from '../scenarios/collab-server';
import { apiAs } from '../fixtures/dict-changes-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { openAs, testPassword } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ timeout: 180_000 });

const SYS = { code: 'ERP', name: '통합ERP' };
const RUN = randomUUID().slice(0, 4).toUpperCase();
let n = 0;
/** 시험마다 겹치지 않는 물리명 앞붙이(물리명은 시스템 안에서 유일 — 새 영역 가져오기가 막히지 않게) */
const pre = () => `X${RUN}${++n}_`;
let BASEURL = '';
let adm: APIRequestContext | null = null;
let mod: APIRequestContext | null = null;

let collab: CollabHandle | null = null;

test.afterAll('API · collab 정리', async () => {
  await adm?.dispose();
  await mod?.dispose();
  adm = mod = null;
  const h = collab;
  collab = null;
  await stopCollab(h);
});
resetScenarioBeforeAll();

test.beforeAll('collab(확정 신청 준비) · 시스템 ERP · RQMS · API', async ({ baseURL }) => {
  test.setTimeout(300_000);
  BASEURL = baseURL!;
  collab = await startFixedCollab();
  adm = await apiAs(BASEURL, 'tadm');
  mod = await apiAs(BASEURL, 'tmod');
  // 시스템이 없으면 만든다(p5-106 · model-g6b01과 같은 준비 — API로) — ERP(담당) · RQMS(tmodin 담당 밖, BH-import-004)
  for (const s of [
    { code: SYS.code, name: SYS.name, schema: 'ERP' },
    { code: 'RQMS', name: '요구사항관리', schema: 'RQMS' },
  ]) {
    if ((await adm.get(`/api/v1/systems/${s.code}`)).ok()) continue;
    const r = await adm.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { ...s, dbms: 'Oracle', dbmsVersion: '19c' } });
    expect(r.status(), `시스템 ${s.code} — ${await r.text()}`).toBe(201);
  }
});

/** 테이블 논리명 — 같은 시스템에 논리명이 같은 테이블도 ‘이미 있음’이라 시험마다 앞붙이를 붙인다 */
const lg = (name: string, p: string) => `${name} ${p.slice(0, -1)}`;
/** 테이블 3(기본 · 내역 · PK 없는 로그) · FK 1 — 목업 SAMPLE과 같은 꼴 */
const ddl3 = (p: string) => `CREATE TABLE ERP.${p}PRJ_M ( -- ${lg('프로젝트기본', p)}
  PRJ_ID           VARCHAR2(10) NOT NULL, -- 프로젝트ID
  PRJ_NM           VARCHAR2(100), -- 프로젝트명
  CONSTRAINT ${p}PRJ_M_PK PRIMARY KEY (PRJ_ID)
);
CREATE TABLE ERP.${p}RQRM_D ( -- ${lg('요구사항내역', p)}
  RQ_ID            VARCHAR2(10) NOT NULL, -- 요구사항ID
  RQ_NM            VARCHAR2(100), -- 요구사항명
  PRJ_ID           VARCHAR2(10), -- 프로젝트ID
  CONSTRAINT ${p}RQRM_D_PK PRIMARY KEY (RQ_ID)
);
CREATE TABLE ERP.${p}TMP_LOG ( -- ${lg('임시로그', p)}
  LOG_TEXT         CLOB -- 로그내용
);
ALTER TABLE ERP.${p}RQRM_D ADD CONSTRAINT ${p}FK1 FOREIGN KEY (PRJ_ID) REFERENCES ERP.${p}PRJ_M (PRJ_ID);`;

const ddlBox = (p: Page) => p.getByLabel('DDL', { exact: true });
const go = (p: Page) => p.locator('#go');
const rowOf = (p: Page, phys: string) => p.locator('#prev tr').filter({ has: p.locator('td:first-child', { hasText: new RegExp(`^${phys}$`) }) });
const lastToast = (p: Page) => p.locator('#toasts .toast').last();
const openImport = async (p: Page, q = '') => {
  await p.goto(`/import${q ? `?${q}` : ''}`);
  await expect(p.locator('#dd-body')).toBeVisible({ timeout: 30_000 });
};
const readDdl = async (p: Page, text: string) => {
  await ddlBox(p).fill(text);
  await p.locator('#parse').click();
};
const areasOf = async (api: APIRequestContext) => ((await (await api.get(`/api/v1/systems/${SYS.code}/areas?limit=200`)).json()) as { items: Array<{ id: string; name: string; off: boolean; version: { ver: number; state: string } }> }).items;
const historyOf = async (api: APIRequestContext, area: string) => ((await (await api.get(`/api/v1/areas/${area}/model-imports?limit=50`)).json()) as { items: Array<{ id: string; kind?: string; fileName?: string; status?: string }> }).items;

/** API로 DDL 가져오기(올리기 → 계획 → 반영) — 준비 자료 · 서버 상태 읽기용(화면 판정은 화면으로) */
async function apiImport(api: APIRequestContext, sql: string, dst: { target: 'new_area'; areaName: string } | { target: 'existing_area'; areaId: string }): Promise<{ batchId: string; areaId: string; ver: number }> {
  const up = await api.post(`/api/v1/systems/${SYS.code}/model-imports/ddl`, { headers: { 'idempotency-key': randomUUID() }, data: { sql, ...dst } });
  expect(up.status(), `DDL 올리기 — ${await up.text()}`).toBe(201);
  const b = ((await up.json()) as { batch: { id: string; rev: number } }).batch;
  const pr = await api.get(`/api/v1/model-imports/${b.id}/plan`);
  expect(pr.status(), `계획 — ${await pr.text()}`).toBe(200);
  const planSeq = ((await pr.json()) as { planSeq: number }).planSeq;
  const cm = await api.post(`/api/v1/model-imports/${b.id}/commit`, { headers: { 'if-match': String(b.rev), 'idempotency-key': randomUUID() }, data: { planSeq } });
  expect(cm.status(), `반영 — ${await cm.text()}`).toBe(200);
  const r = (await cm.json()) as { areaId: string; ver: number };
  return { batchId: b.id, areaId: r.areaId, ver: r.ver };
}
type CkSnap = { entities: Array<{ id: string; phys: string; cls?: string; attrs: Array<{ id: string; phys: string; pk: boolean; nn: boolean; s?: string }> }>; relations: Array<{ from: string; to: string; kind: string; name: string; fk: Array<{ child: string; parent: string }> }>; views: Array<{ id: string; pos: Array<{ entity: string; x: number; y: number }> }> };
/** 작업 버전의 가져오기 직전(before_import) 시점 — 새 것부터 */
const importPoints = async (api: APIRequestContext, area: string, ver: number) =>
  ((await (await api.get(`/api/v1/areas/${area}/versions/${ver}/checkpoints`)).json()) as { items: Array<{ id: string; kind: string }> }).items.filter((x) => x.kind === 'before_import');
/** 시점 하나의 스냅샷(서버 checkpoint state → toSnapshot) */
async function pointSnap(api: APIRequestContext, area: string, ver: number, cpId: string): Promise<CkSnap> {
  const r = await api.get(`/api/v1/areas/${area}/versions/${ver}/checkpoints/${encodeURIComponent(cpId)}`);
  expect(r.status(), `시점 ${cpId} — ${await r.text()}`).toBe(200);
  // ModelCheckpointDetail — { id · seq · kind · … · snapshot(toSnapshot) }
  const j = (await r.json()) as { kind: string; snapshot: CkSnap };
  expect(j.kind).toBe('before_import');
  return j.snapshot;
}
/** 지금 작업본을 서버에서 읽는다 — 아무 테이블 하나를 API로 더 가져오면 그 직전(before_import) 시점이 지금 작업본이다 */
async function modelNow(api: APIRequestContext, area: string, ver: number, tag: string): Promise<CkSnap> {
  const before = new Set((await importPoints(api, area, ver)).map((x) => x.id));
  await apiImport(api, `CREATE TABLE ERP.${tag}PROBE_K ( -- 읽기용 ${tag}\n  K_ID VARCHAR2(10) NOT NULL, -- 키\n  CONSTRAINT ${tag}PROBE_PK PRIMARY KEY (K_ID)\n);`, { target: 'existing_area', areaId: area });
  const cp = (await importPoints(api, area, ver)).find((x) => !before.has(x.id));
  expect(cp, '새 가져오기 직전 시점').toBeTruthy();
  return pointSnap(api, area, ver, cp!.id);
}

test.describe('DDL 가져오기 — 읽기 · 미리보기', () => {
  test('[SC-36][MS-import-1][BH-import-001][BH-import-007][BH-import-008][BH-import-011][BH-import-012][BH-import-013][BH-import-014] tmod — 경로 첫 칸 = 시스템, 빈 상태, [읽기] → 테이블 · 논리명 · 컬럼 · PK · FK · 점검, 배지 ‘읽음’, 요약 · ‘3개 테이블 가져오기’', async ({ browser }) => {
    const p = await openAs(browser, BASEURL, 'tmod');
    await openImport(p);
    // 001: 경로 첫 칸 = 지금 시스템 이름 → 시스템 화면
    const crumb = p.locator('nav.crumbs a').first();
    await expect(crumb).toHaveText(SYS.name);
    await expect(crumb).toHaveAttribute('href', `/system?system=${SYS.code}`);
    await expect(p.getByRole('heading', { name: '가져오기', level: 1 })).toBeVisible();
    // 012: 처음 빈 상태 문구(목업 45 — [읽기])
    await expect(p.locator('#prev')).toHaveText('왼쪽에 DDL을 넣고 [읽기]를 누르세요');
    // 013: 읽기 전 — [가져오기] 흐리게 · 읽기가 주 버튼
    await expect(go(p)).toBeDisabled();
    await expect(go(p)).toHaveText('가져오기');
    await expect(p.locator('#parse')).toHaveClass(/primary/);
    // 014: 기본 = 새 업무 영역, 이름 칸 ‘현행 요구사항 DB’, 영역 고르기 흐리게
    await expect(p.getByRole('radio', { name: '새 업무 영역' })).toBeChecked();
    await expect(p.getByLabel('새 업무 영역 이름 *')).toHaveValue('현행 요구사항 DB');
    await expect(p.getByLabel('기존 업무 영역', { exact: true })).toBeDisabled();
    const P = pre();
    await readDdl(p, ddl3(P));
    // 011: 배지 · 요약
    await expect(p.locator('#pstate')).toHaveText('읽음');
    await expect(p.locator('#psum')).toHaveText('테이블 3 · 컬럼 6 · PK 2 · FK 1');
    // 008 · 012: 표 — 스키마 접두 무시, 여는 괄호 뒤 주석 = 논리명, 컬럼 수, PK 체크/—, FK 수, 점검(정상 / PK 없음 + 경고 색)
    await expect(p.locator('#prev tr')).toHaveCount(3);
    const r1 = rowOf(p, `${P}RQRM_D`);
    await expect(r1.locator('td')).toHaveText([`${P}RQRM_D`, lg('요구사항내역', P), '3', '있음', '1', '정상']);
    await expect(rowOf(p, `${P}PRJ_M`).locator('td')).toHaveText([`${P}PRJ_M`, lg('프로젝트기본', P), '2', '있음', '0', '정상']);
    const log = rowOf(p, `${P}TMP_LOG`);
    await expect(log.locator('td')).toHaveText([`${P}TMP_LOG`, lg('임시로그', P), '1', '—', '0', 'PK 없음']);
    await expect(log).toHaveClass(/row-warning/);
    // 013: 테이블이 있으면 ‘3개 테이블 가져오기’ 주 버튼, 읽기는 보통 · PK 없는 테이블 안내
    await expect(go(p)).toBeEnabled();
    await expect(go(p)).toHaveText('3개 테이블 가져오기');
    await expect(go(p)).toHaveClass(/primary/);
    await expect(p.locator('#parse')).not.toHaveClass(/primary/);
    await expect(p.locator('#foot-note')).toContainText('PK 없는 테이블 1개는 경고와 함께 가져옵니다');
    // 014: 기존 업무 영역에 추가 → 이름 칸 숨김 · 영역 고르기 사용, 다시 새 영역 → 이름 칸
    await p.getByRole('radio', { name: '기존 업무 영역에 추가' }).check();
    await expect(p.getByLabel('새 업무 영역 이름 *')).toHaveCount(0);
    await expect(p.getByLabel('기존 업무 영역', { exact: true })).toBeEnabled();
    await expect(p.locator('#dd-mode-t')).toContainText('추가만');
    await p.getByRole('radio', { name: '새 업무 영역' }).check();
    await expect(p.getByLabel('새 업무 영역 이름 *')).toBeVisible();
    await expect(p.locator('#dd-mode-t')).toContainText('업무 영역(v1 작업 버전)을 만듭니다');
    // 007: [읽기]는 칸 내용을 다시 읽는다 — 테이블 하나로 줄이면 표도 한 줄
    await readDdl(p, `CREATE TABLE ${P}ONE_M ( -- 하나\n  ID NUMBER NOT NULL, -- 아이디\n  PRIMARY KEY (ID)\n);`);
    await expect(p.locator('#prev tr')).toHaveCount(1);
    await expect(go(p)).toHaveText('1개 테이블 가져오기');
    await p.context().close();
  });

  test('[RV-R01][BH-import-009][BH-import-010][BH-import-011] 오류 줄 — CREATE TABLE 없음 ‘읽기 실패’, 문법 오류 · 모르는 문장 · 읽을 수 없는 줄은 줄 번호가 붙은 빨간 행(테이블은 읽은 만큼), ‘일부 경고’', async ({ browser }) => {
    const p = await openAs(browser, BASEURL, 'tmod');
    await openImport(p);
    // 010: ‘잘못된 예시’ — SELECT 한 줄 → 읽기 실패 · [가져오기] 흐리게
    await p.locator('#ex-bad').click();
    await expect(ddlBox(p)).toHaveValue('SELECT * FROM RQMS.RQRM_D;');
    await expect(p.locator('#pstate')).toHaveText('읽기 실패');
    await expect(p.locator('#prev tr.row-danger')).toContainText(['CREATE TABLE 문을 찾지 못했습니다']);
    await expect(p.locator('#prev tr.row-danger').first()).toContainText(/^1줄: /);
    await expect(go(p)).toBeDisabled();
    await expect(p.locator('#psum')).toHaveText('');
    // 009 · RV-R01: 테이블 1 + 같은 테이블 다시 만들기(오류) + 모르는 문장(경고) — 줄 번호
    const P = pre();
    await readDdl(p, `CREATE TABLE ${P}A_M ( -- 가\n  ID NUMBER NOT NULL, -- 아이디\n  PRIMARY KEY (ID)\n);\nGRANT SELECT ON ${P}A_M TO SOMEONE;\nCREATE TABLE ${P}A_M (\n  ID NUMBER\n);`);
    await expect(p.locator('#pstate')).toHaveText('일부 경고');
    await expect(rowOf(p, `${P}A_M`)).toHaveCount(1);
    const bad = p.locator('#prev tr.row-danger');
    await expect(bad.first()).toContainText(/^6줄: /);
    await expect(bad.filter({ hasText: /^5줄: / })).toHaveCount(1);
    await p.context().close();
  });

  test('[BH-import-023] 기호(< > & 따옴표)가 든 DDL 주석 논리명 · 새 업무 영역 이름은 글자 그대로', async ({ browser }) => {
    const p = await openAs(browser, BASEURL, 'tmod');
    await openImport(p);
    const P = pre();
    const nm = `<b>&"'${P}`;
    await readDdl(p, `CREATE TABLE ${P}SYM_M ( -- ${nm}\n  ID NUMBER NOT NULL, -- 아이디\n  PRIMARY KEY (ID)\n);`);
    await expect(rowOf(p, `${P}SYM_M`).locator('td').nth(1)).toHaveText(nm);
    await expect(p.locator('#prev b')).toHaveCount(0);
    const areaNm = `기호 <i>&"' ${P}`;
    await p.getByLabel('새 업무 영역 이름 *').fill(areaNm);
    await go(p).click();
    await expect(p.locator('#xi-done-t')).toHaveText(`가져왔습니다 — ${areaNm} v1 작업 중`, { timeout: 30_000 });
    await expect(p.locator('#xi-done-t i')).toHaveCount(0);
    await p.context().close();
  });
});

test.describe('DDL 가져오기 — 파일 · 예시', () => {
  test('[BH-import-006] .sql 파일 → 칸 채움 · 바로 미리보기 · 토스트, 2MB 넘음 · 텍스트 아님 → ‘파일 읽기 실패’ + 오류 행 + 토스트 · [가져오기] 흐리게(칸 그대로), 예시 불러오기', async ({ browser }) => {
    const p = await openAs(browser, BASEURL, 'tmod');
    await openImport(p);
    const P = pre();
    const dir = resolve(__dirname, '../../test-results/p5-104');
    await mkdir(dir, { recursive: true });
    const good = resolve(dir, `${P}good.sql`);
    await writeFile(good, ddl3(P), 'utf8');
    await p.locator('#sql-file').setInputFiles(good);
    await expect(ddlBox(p)).toHaveValue(ddl3(P));
    await expect(p.locator('#pstate')).toHaveText('읽음');
    await expect(p.locator('#prev tr')).toHaveCount(3);
    await expect(lastToast(p)).toContainText(`‘${P}good.sql’을(를) 읽었습니다 — 미리보기를 확인하세요`);
    // 2MB 넘는 파일
    const big = resolve(dir, `${P}big.sql`);
    await writeFile(big, Buffer.alloc(2 * 1024 * 1024 + 10, 0x20));
    await p.locator('#sql-file').setInputFiles(big);
    await expect(p.locator('#pstate')).toHaveText('파일 읽기 실패');
    await expect(p.locator('#prev tr.row-danger')).toHaveText(`${P}big.sql — 2MB를 넘는 파일은 읽지 않습니다`);
    await expect(lastToast(p)).toContainText(`‘${P}big.sql’을(를) 읽지 못했습니다 — 2MB를 넘는 파일은 읽지 않습니다`);
    await expect(go(p)).toBeDisabled();
    await expect(ddlBox(p), '칸 내용은 그대로').toHaveValue(ddl3(P));
    // 텍스트가 아닌 파일
    const bin = resolve(dir, `${P}bin.sql`);
    await writeFile(bin, Buffer.from([0x43, 0x00, 0x52, 0x00, 0x45]));
    await p.locator('#sql-file').setInputFiles(bin);
    await expect(p.locator('#prev tr.row-danger')).toHaveText(`${P}bin.sql — 텍스트(.sql) 파일이 아닙니다`);
    await expect(go(p)).toBeDisabled();
    // 예시 불러오기 — 예시 DDL을 채우고 바로 읽는다(테이블 3 · FK 1)
    await p.locator('#ex-file').click();
    await expect(ddlBox(p)).toHaveValue(/CREATE TABLE RQMS\.RQRM_D/);
    await expect(p.locator('#pstate')).toHaveText('읽음');
    await expect(p.locator('#psum')).toHaveText(/^테이블 3 · .* · FK 1$/);
    await p.context().close();
  });
});

test.describe('DDL 가져오기 — 권한 · 대상 시스템', () => {
  test('[BH-import-003] 모델러가 아닌 DA — 조회 전용 띠 · [가져오기] 흐리게, 읽기 · 미리보기는 된다', async ({ browser }) => {
    const p = await openAs(browser, BASEURL, 'tda');
    await openImport(p);
    await expect(p.locator('#dd-ro')).toHaveText('조회 전용 — DDL 가져오기는 모델러 역할만 할 수 있습니다.');
    await readDdl(p, ddl3(pre()));
    await expect(p.locator('#pstate')).toHaveText('읽음');
    await expect(p.locator('#prev tr')).toHaveCount(3);
    await expect(go(p)).toBeDisabled();
    await expect(go(p)).toHaveText('가져오기');
    await p.context().close();
  });

  test('[BH-import-004] 모델러인데 지금 시스템이 담당 시스템이 아님 — ‘내 담당 시스템에 요구사항관리가 없어…’ + 담당 시스템 추가 요청 링크, [가져오기] 흐리게', async ({ browser }) => {
    const p = await openAs(browser, BASEURL, 'tmodin');
    await openImport(p, 'system=RQMS');
    const ro = p.locator('#dd-ro');
    await expect(ro).toContainText('조회 전용 — 내 담당 시스템에 요구사항관리가 없어 가져오기를 할 수 없습니다.');
    await expect(ro.getByRole('link', { name: '담당 시스템 추가 요청' })).toHaveAttribute('href', `/mypage?req=sys&sys=${encodeURIComponent('요구사항관리')}`);
    await readDdl(p, ddl3(pre()));
    await expect(go(p)).toBeDisabled();
    await p.context().close();
  });

  test('[BH-import-028] 요청한 시스템과 다른 시스템으로 열림 — 막는 띠 ‘요청한 시스템(X)은 … — 가져올 수 없습니다. 지금 시스템은 통합ERP입니다’ · [가져오기] 막음(올리지 않음) · 이력의 [가져오기 취소]도 막음', async ({ browser }) => {
    const W = await mkArea(adm!, SYS.code, { name: `IMP028 ${RUN}` });
    // 이력에 취소할 수 있는 가져오기 한 건(API로 준비)
    const P0 = pre();
    const prior = await apiImport(mod!, `CREATE TABLE ERP.${P0}H_M ( -- 이력 ${P0}\n  H_ID VARCHAR2(10) NOT NULL, -- 이력ID\n  CONSTRAINT ${P0}H_PK PRIMARY KEY (H_ID)\n);`, { target: 'existing_area', areaId: W });
    // 주소의 시스템(RQMS)과 영역의 시스템(ERP)이 다르다 — 영역이 이겨 ERP로 열리고, 이 주소로는 쓰지 않는다(엑셀 가져오기 reqSysText와 같은 문구).
    // tmodin = 내부 조회 범위(기관 전체 — RQMS도 읽음) · ERP 모델러(권한으로 막힌 것이 아님을 보이려고)
    const p = await openAs(browser, BASEURL, 'tmodin');
    await openImport(p, `system=RQMS&area=${W}`);
    const want = `요청한 시스템(요구사항관리)은 지금 열 수 없음(담당 · 조회 범위 밖) — 가져올 수 없습니다. 지금 시스템은 ${SYS.name}입니다`;
    await expect(p.locator('nav.crumbs a').first()).toHaveText(SYS.name);
    await expect(p.locator('#sys-req')).toHaveText(`${want} — 이 주소로는 아무 곳에도 쓰지 않습니다.`);
    await readDdl(p, ddl3(pre()));
    await expect(p.locator('#foot-note')).toHaveText(want);
    await expect(go(p)).toBeDisabled();
    let posted = 0;
    p.on('request', (r) => {
      if (r.method() === 'POST' && /\/model-imports/.test(r.url())) posted++;
    });
    await go(p).click({ force: true });
    await expect(lastToast(p)).toContainText(want);
    // 두 번째 쓰기 경로 — 가져오기 이력의 [가져오기 취소]: 흐리게 + 이유, 눌러도 취소 요청을 보내지 않는다
    const hist = p.locator('#dd-hist');
    const undo = hist.getByRole('button', { name: '가져오기 취소' });
    await expect(undo).toHaveAttribute('aria-disabled', 'true', { timeout: 30_000 });
    await expect(p.locator(`#ih-why-${prior.batchId}`)).toContainText(want);
    // T-P5-215 — DDL 가져오기 행의 ‘종류’ 칸은 ‘DDL’(목업 import.html 389 KIND · ‘모델 엑셀’ 고정이 아님)
    await expect(hist.locator('tbody tr').filter({ has: p.locator(`#ih-why-${prior.batchId}`) }).locator('td').nth(1)).toHaveText('DDL');
    await undo.click({ force: true });
    await expect(lastToast(p)).toContainText(want);
    expect(posted, '가져오기 · 가져오기 취소 요청을 보내지 않는다').toBe(0);
    expect((await historyOf(mod!, W)).find((h) => h.id === prior.batchId)?.status, '이력은 그대로(적용)').toBe('applied');
    await p.context().close();
  });

  test('[BH-import-028][TP5104-06] 지금 시스템이 사용 중지됨 — 막는 띠 ‘이 시스템(X)은 사용 중지됨 — 가져올 수 없습니다’ · 시스템 설정에서 되살리기 · [가져오기] 막음(올리지 않음)', async ({ browser }) => {
    // 영역이 없는 새 시스템을 만들어 사용 중지(사용 중인 업무 영역이 있으면 멈출 수 없다 — 그래서 이 시스템에는 취소할 가져오기 이력도 없다)
    const code = `OFF${RUN}`;
    const name = `중지 시스템 ${RUN}`;
    const mk = await adm!.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code, name, schema: code, dbms: 'Oracle', dbmsVersion: '19c' } });
    expect(mk.status(), `시스템 만들기 — ${await mk.text()}`).toBe(201);
    const rev = String(((await (await adm!.get(`/api/v1/systems/${code}`)).json()) as { rev: number }).rev);
    const st = await adm!.post(`/api/v1/systems/${code}/stop`, { headers: { 'if-match': rev } });
    expect(st.status(), `사용 중지 — ${await st.text()}`).toBeLessThan(300);
    const want = `이 시스템(${name})은 사용 중지됨 — 가져올 수 없습니다`;
    // 화면 — Admin(시스템 설정에서 되살리기 안내)
    const p = await openAs(browser, BASEURL, 'tadm');
    await openImport(p, `system=${code}`);
    await expect(p.locator('nav.crumbs a').first()).toHaveText(name);
    await expect(p.locator('#sys-off')).toContainText(want);
    await expect(p.locator('#sys-off').getByRole('link', { name: '시스템 설정에서 되살리기' })).toHaveAttribute('href', '/settings?tab=sys');
    await readDdl(p, ddl3(pre()));
    await expect(p.locator('#foot-note')).toHaveText(want);
    await expect(go(p)).toHaveAttribute('aria-disabled', 'true');
    let posted = 0;
    p.on('request', (r) => {
      if (r.method() === 'POST' && /\/model-imports/.test(r.url())) posted++;
    });
    await go(p).click({ force: true });
    await expect(lastToast(p)).toContainText(want);
    // 가져올 위치 = 기존 업무 영역: 이 시스템에는 영역이 없어 이력(가져오기 취소)도 없다
    await p.locator('input[name="dst"][value="cur"]').check();
    await expect(p.locator('#dd-hist')).toHaveCount(0);
    expect(posted, '가져오기 요청을 보내지 않는다').toBe(0);
    await p.context().close();
  });

  test('[BH-import-028][TP5104-06] 시스템 중지 직후 이력 취소를 먼저 눌러도, 가져오기를 먼저 눌러도 POST 0건 · 이유 표시', async ({ browser }) => {
    test.setTimeout(240_000);
    // 이력 있는 영역이 있으면 서버가 사용 중지를 거절한다(사용 중인 영역 없음 — system-life stop). 그래서 화면을 연 채로
    // ① 화면으로 새 영역 가져오기(이력 한 건) → ② 그 영역을 연 화면(이력 · [가져오기 취소] 보임) → ③ API로 그 가져오기 취소(영역 삭제) + 시스템 사용 중지 → ④ 열린 화면에서 쓰기
    const code = `OFH${RUN}`;
    const name = `중지 이력 ${RUN}`;
    const mk = await adm!.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code, name, schema: code, dbms: 'Oracle', dbmsVersion: '19c' } });
    expect(mk.status(), `시스템 만들기 — ${await mk.text()}`).toBe(201);
    // tmodin을 이 시스템 모델러로(파일 끝 DB 복원 + finally로 원상)
    const pu = await adm!.patch('/api/v1/users/tmodin', { headers: { 'idempotency-key': randomUUID() }, data: { systems: ['ERP', code] } });
    expect(pu.status(), `담당 시스템 추가 — ${await pu.text()}`).toBe(200);
    const modin = await apiAs(BASEURL, 'tmodin');
    try {
      const tbl = (q: string) => `CREATE TABLE ${q}H_M ( -- 이력 ${q.slice(0, -1)}\n  H_ID VARCHAR2(10) NOT NULL, -- 이력ID\n  CONSTRAINT ${q}H_PK PRIMARY KEY (H_ID)\n);`;
      const p = await openAs(browser, BASEURL, 'tmodin');
      await openImport(p, `system=${code}`);
      await readDdl(p, tbl(pre()));
      const nm = `IMP028H ${RUN}`;
      await p.getByLabel('새 업무 영역 이름 *').fill(nm);
      await go(p).click();
      await expect(p.locator('#xi-done-t')).toHaveText(`가져왔습니다 — ${nm} v1 작업 중`, { timeout: 30_000 });
      const A = ((await (await modin.get(`/api/v1/systems/${code}/areas?limit=50`)).json()) as { items: Array<{ id: string; name: string }> }).items.find((x) => x.name === nm)!;
      const prior = (await historyOf(modin, A.id))[0]!;
      expect(prior.status).toBe('applied');
      // ② 그 영역을 연 화면 — 이력의 [가져오기 취소]는 지금 누를 수 있다
      await openImport(p, `area=${A.id}`);
      const undo = p.locator('#dd-hist').getByRole('button', { name: '가져오기 취소' });
      await expect(undo).toBeVisible({ timeout: 30_000 });
      await expect(undo).not.toHaveAttribute('aria-disabled', 'true');
      await expect(p.locator('#sys-off')).toHaveCount(0);
      const other = await p.context().newPage();
      await openImport(other, `area=${A.id}`);
      const firstUndo = other.locator('#dd-hist').getByRole('button', { name: '가져오기 취소' });
      await expect(firstUndo).toBeEnabled();
      // ③ 다른 곳(API)에서 가져오기 취소 → 영역 삭제(30일 보관) → 사용 중인 영역이 없어 시스템 사용 중지
      const rev = String(((await (await modin.get(`/api/v1/model-imports/${prior.id}`)).json()) as { batch: { rev: number } }).batch.rev);
      const dry = await modin.post(`/api/v1/model-imports/${prior.id}/undo`, { headers: { 'if-match': rev, 'idempotency-key': randomUUID() }, data: { dryRun: true } });
      expect(dry.status(), `취소 미리보기 — ${await dry.text()}`).toBe(200);
      const ud = await modin.post(`/api/v1/model-imports/${prior.id}/undo`, { headers: { 'if-match': rev, 'idempotency-key': randomUUID() }, data: { dryRun: false, seq: ((await dry.json()) as { seq: number }).seq } });
      expect(ud.status(), `가져오기 취소 — ${await ud.text()}`).toBe(200);
      const srev = String(((await (await adm!.get(`/api/v1/systems/${code}`)).json()) as { rev: number }).rev);
      const st = await adm!.post(`/api/v1/systems/${code}/stop`, { headers: { 'if-match': srev } });
      expect(st.status(), `사용 중지 — ${await st.text()}`).toBeLessThan(300);
      // ④ 별도 탭에서 [가져오기 취소]부터 누른다 — [가져오기]로 시스템 목록이 갱신되기 전
      const want = `이 시스템(${name})은 사용 중지됨 — 가져올 수 없습니다`;
      const sent: string[] = [];
      p.context().on('request', (r) => {
        if (r.method() === 'POST' && /\/model-imports/.test(r.url())) sent.push(new URL(r.url()).pathname);
      });
      await expect(other.locator('#sys-off')).toHaveCount(0);
      await firstUndo.click();
      await expect.poll(async () => sent.length > 0 || (await other.locator('#sys-off').isVisible())).toBe(true);
      expect(sent, '취소 미리보기 POST도 보내지 않는다').toEqual([]);
      await expect(other.locator('#sys-off')).toContainText(want);
      await expect(firstUndo).toHaveAttribute('aria-disabled', 'true');
      await expect(other.locator(`#ih-why-${prior.id}`)).toContainText(want);
      // 원래 탭에서는 [가져오기]부터 눌러 두 경로를 따로 확인한다
      await readDdl(p, tbl(pre()));
      // 토스트는 그 문구로 찾는다(다른 알림 토스트가 뒤에 붙을 수 있다)
      const offToast = p.locator('#toasts .toast', { hasText: want });
      // 화면은 아직 사용 중지를 모른다 — [가져오기]를 누를 수 있다(읽기가 끝난 뒤)
      await expect(go(p)).not.toHaveAttribute('aria-disabled', 'true', { timeout: 30_000 });
      await expect(p.locator('#sys-off')).toHaveCount(0);
      await go(p).click();
      await expect(offToast.first()).toBeVisible({ timeout: 30_000 });
      await expect(p.locator('#sys-off')).toContainText(want);
      await expect(undo).toHaveAttribute('aria-disabled', 'true', { timeout: 30_000 });
      await expect(p.locator(`#ih-why-${prior.id}`)).toContainText(want);
      // 앞 토스트를 닫은 뒤 눌러 [가져오기 취소]의 토스트임을 가린다
      await offToast.first().locator('button').last().click();
      await expect(offToast).toHaveCount(0, { timeout: 15_000 });
      await undo.click({ force: true });
      await expect(offToast.first()).toBeVisible({ timeout: 10_000 });
      expect(sent, '가져오기 · 가져오기 취소 요청을 보내지 않는다').toEqual([]);
      // 실제 서버: 이 시스템에 새 묶음이 생기지 않았다(가져오기 이력 = 처음 한 건, API로 취소한 상태 그대로)
      const after = await historyOf(adm!, A.id);
      expect(after.map((h) => [h.id, h.status]), '서버 이력 그대로').toEqual([[prior.id, 'undone']]);
      await p.context().close();
    } finally {
      await modin.dispose();
      await adm!.patch('/api/v1/users/tmodin', { headers: { 'idempotency-key': randomUUID() }, data: { systems: ['ERP'] } });
    }
  });
});

test('[BH-import-027][BH-import-028][TP5104-13] 이력 취소에서 항목 해제 뒤 시스템 재조회가 실패하면 삭제를 막고 마지막 선택으로만 다시 시도한다', async ({ browser }) => {
  const id = await mkArea(adm!, SYS.code, { name: `IMP013 ${RUN}` });
  const prefix = pre();
  const { batchId, ver } = await apiImport(mod!, ddl3(prefix), { target: 'existing_area', areaId: id });
  const p = await openAs(browser, BASEURL, 'tmod');
  const keep = `${prefix}PRJ_M`;
  const remove = `${prefix}TMP_LOG`;
  await writeDoc(collab!, p, { id, ver }, (doc) => {
    const entities = liveItems(doc).entities;
    renameEntity(doc, entities.find((e) => e.phys === keep)!.id, '남길 프로젝트');
    renameEntity(doc, entities.find((e) => e.phys === remove)!.id, '지울 로그');
  });
  await openImport(p, `area=${id}`);
  const hist = p.locator('#dd-hist');
  const undo = hist.getByRole('button', { name: /^(가져오기 취소|취소 확인)$/ });
  const project = hist.getByRole('checkbox', { name: '남길 프로젝트 지우기' });
  const log = hist.getByRole('checkbox', { name: '지울 로그 지우기' });
  const posts: { dryRun: boolean; alsoRemove?: string[]; seq?: number }[] = [];
  const path = `/api/v1/model-imports/${batchId}/undo`;
  p.on('request', (r) => {
    if (r.method() === 'POST' && new URL(r.url()).pathname === path) posts.push(r.postDataJSON());
  });
  await undo.click();
  await log.check();
  await expect(undo).toBeEnabled();
  const logOnly = posts.at(-1)!.alsoRemove!;
  expect(logOnly).toHaveLength(1);
  await project.check();
  await expect(undo).toBeEnabled();
  expect(posts.at(-1)!.alsoRemove).toHaveLength(2);

  await p.route(/\/api\/v1\/systems\?/, (route) => route.fulfill({ status: 500, json: { code: 'SERVER_INTERNAL' } }), { times: 1 });
  await project.uncheck();
  await expect(lastToast(p)).toContainText('시스템 상태를 확인하지 못했습니다');
  await expect(undo).toBeDisabled();
  await expect(undo).toHaveAccessibleDescription(/고른 항목으로 다시 세지 못했습니다/);
  await undo.click({ force: true });
  expect(posts.filter((r) => !r.dryRun)).toHaveLength(0);

  const plan = p.waitForResponse((r) => new URL(r.url()).pathname === path);
  await hist.getByRole('button', { name: '다시 시도' }).click();
  const { seq } = await (await plan).json();
  await expect(undo).toHaveText('취소 확인');
  await expect(project).not.toBeChecked();
  await expect(log).toBeChecked();
  expect(posts.at(-1)).toEqual({ dryRun: true, alsoRemove: logOnly });
  await undo.click();
  await expect(hist).toContainText('취소됨');
  expect(posts.filter((r) => !r.dryRun)).toEqual([{ dryRun: false, seq, alsoRemove: logOnly }]);
  const remaining = (await modelNow(mod!, id, ver, pre())).entities.map((e) => e.phys);
  expect(remaining).toEqual([keep]);
  await p.context().close();
});

test.describe('DDL 가져오기 — 가져올 위치 · 실행 순간 검사', () => {
  test('[BH-import-015][F-791] 영역마다 ‘이름 · v버전’, 결재 중 영역은 흐리게 + ‘(결재 중)’, 들어온 영역(?area=)이 작업 중이면 미리 골라짐 · 기존 업무 영역에 추가', async ({ browser }) => {
    const W = await mkArea(adm!, SYS.code, { name: `IMP015 작업 ${RUN}` });
    const L = await mkArea(adm!, SYS.code, { name: `IMP015 잠김 ${RUN}` });
    await submitArea(mod!, L, 'DDL 가져오기 015 잠금');
    const p = await openAs(browser, BASEURL, 'tmod');
    await openImport(p, `area=${W}`);
    const sel = p.getByLabel('기존 업무 영역', { exact: true });
    await expect(p.getByRole('radio', { name: '기존 업무 영역에 추가' })).toBeChecked();
    await expect(sel).toHaveValue(W);
    await expect(sel.locator(`option[value="${W}"]`)).toHaveText(`IMP015 작업 ${RUN} · v1`);
    const lo = sel.locator(`option[value="${L}"]`);
    await expect(lo).toHaveText(`IMP015 잠김 ${RUN} · v1 (결재 중)`);
    await expect(lo).toBeDisabled();
    // 들어온 영역이 결재 중이면 미리 고르지 않는다(새 업무 영역 기본 · 고를 수 있는 첫 영역)
    await openImport(p, `area=${L}`);
    await expect(p.getByRole('radio', { name: '새 업무 영역' })).toBeChecked();
    await expect(sel).not.toHaveValue(L);
    await p.context().close();
  });

  test('[BH-import-016] 새 업무 영역 이름을 비우고 [가져오기] — 오류 토스트 ‘새 업무 영역 이름을 입력하세요’ · 이름 칸 초점', async ({ browser }) => {
    const p = await openAs(browser, BASEURL, 'tmod');
    await openImport(p);
    await readDdl(p, ddl3(pre()));
    await p.getByLabel('새 업무 영역 이름 *').fill('');
    await go(p).click();
    await expect(lastToast(p)).toContainText('새 업무 영역 이름을 입력하세요');
    await expect(p.getByLabel('새 업무 영역 이름 *')).toBeFocused();
    await expect(p.locator('#xi-done-t')).toHaveCount(0);
    await p.context().close();
  });

  test('[BH-import-017] 연 뒤 기존 영역이 결재 중이 되면 [가져오기] — ‘그 업무 영역은 지금 편집할 수 없습니다’ · 가져오지 않음', async ({ browser }) => {
    const W = await mkArea(adm!, SYS.code, { name: `IMP017 ${RUN}` });
    const p = await openAs(browser, BASEURL, 'tmod');
    await openImport(p, `area=${W}`);
    await readDdl(p, ddl3(pre()));
    await expect(go(p)).toBeEnabled();
    await submitArea(mod!, W, 'DDL 가져오기 017 잠금');
    await go(p).click();
    await expect(lastToast(p)).toContainText('그 업무 영역은 지금 편집할 수 없습니다');
    await expect(p.locator('#xi-done-t')).toHaveCount(0);
    expect(await historyOf(mod!, W), '가져오기 이력 없음').toHaveLength(0);
    await p.context().close();
  });

  test('[BH-import-018] 다른 탭에서 로그인 사용자가 바뀐 뒤 [가져오기] — ‘다른 탭에서 사용자가 바뀌었습니다(지금 <이름>) — 새로고침한 뒤 다시 처리하세요’ + [새로고침] · 가져오지 않음', async ({ browser }) => {
    const p = await openAs(browser, BASEURL, 'tmod');
    await openImport(p);
    await readDdl(p, ddl3(pre()));
    const nm = `IMP018 ${RUN}`;
    await p.getByLabel('새 업무 영역 이름 *').fill(nm);
    // 같은 브라우저 문맥(쿠키)에서 다른 계정으로 로그인 = 다른 탭
    expect((await p.request.post('/api/v1/auth/login', { data: { id: 'tmodin', password: testPassword() }, headers: { origin: BASEURL } })).status()).toBe(200);
    await go(p).click();
    const t = lastToast(p);
    await expect(t).toContainText('다른 탭에서 사용자가 바뀌었습니다(지금 시험 모델러(내부)) — 새로고침한 뒤 다시 처리하세요');
    await expect(t.getByRole('button', { name: '새로고침' })).toBeVisible();
    expect((await areasOf(adm!)).some((a) => a.name === nm), '영역을 만들지 않았다').toBe(false);
    await p.context().close();
  });

  test('[BH-import-022] [취소] — 들어온 영역이 있으면 model?area=, 없으면 model', async ({ browser }) => {
    const W = await mkArea(adm!, SYS.code, { name: `IMP022 ${RUN}` });
    const p = await openAs(browser, BASEURL, 'tmod');
    await openImport(p, `area=${W}`);
    await expect(p.getByRole('link', { name: '취소', exact: true })).toHaveAttribute('href', `/model?area=${W}`);
    await openImport(p);
    await expect(p.getByRole('link', { name: '취소', exact: true })).toHaveAttribute('href', '/model');
    // 002 짝: 엑셀 정의서 → import-excel(?area=), DDL 단추는 눌린 상태
    await openImport(p, `area=${W}`);
    await expect(p.getByRole('button', { name: 'DDL', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await p.getByRole('button', { name: '엑셀 정의서' }).click();
    await expect(p).toHaveURL((u) => u.pathname === '/import-excel' && u.searchParams.get('area') === W);
    await p.context().close();
  });

  test('[BH-import-002] ‘엑셀 정의서’ → import-excel(들어온 영역 없으면 주소 그대로) · ‘DDL’ 눌린 상태', async ({ browser }) => {
    const p = await openAs(browser, BASEURL, 'tmod');
    await openImport(p);
    await expect(p.getByRole('button', { name: 'DDL', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(p.getByRole('button', { name: '엑셀 정의서' })).toHaveAttribute('aria-pressed', 'false');
    await p.getByRole('button', { name: '엑셀 정의서' }).click();
    await expect(p).toHaveURL((u) => u.pathname === '/import-excel' && !u.searchParams.has('area'));
    await p.context().close();
  });
});

test.describe('DDL 가져오기 — 가져오기 · 완료 · 이력 · 취소', () => {
  test('[SC-36][MS-import-1][RV-R03][BH-import-019][BH-import-021][BH-import-026] 새 업무 영역으로 3개 테이블 가져오기 — 영역(v1 작업) 생성, 완료 화면(추가 수 · 관계 수 · 경고) · [표준 맞추기](?area=&from=import&imp=<묶음>) · 가져오기 이력 한 건', async ({ browser }) => {
    const p = await openAs(browser, BASEURL, 'tmod');
    await openImport(p);
    const P = pre();
    await readDdl(p, ddl3(P));
    const nm = `IMP019 ${RUN}`;
    await p.getByLabel('새 업무 영역 이름 *').fill(nm);
    const upP = p.waitForResponse((r) => r.url().endsWith(`/api/v1/systems/${SYS.code}/model-imports/ddl`) && r.request().method() === 'POST');
    await go(p).click();
    const up = await upP;
    expect(up.status()).toBe(201);
    const body = (await up.json()) as { batch: { id: string; kind: string }; ddl: { reverse: { counts: { no_pk: number } } } };
    expect(body.batch.kind).toBe('ddl');
    // RV-R03: 서버 리버스 점검 — PK 없음 1(TMP_LOG)
    expect(body.ddl.reverse.counts.no_pk).toBe(1);
    const done = p.locator('#xi-done-t');
    await expect(done).toHaveText(`가져왔습니다 — ${nm} v1 작업 중`, { timeout: 30_000 });
    // 021: FK마다 관계 — 부모가 이번 DDL에 있음 → 관계 1
    await expect(p.locator('#dd-done-wrap')).toContainText('새 업무 영역 · 테이블 3개 추가 · 만든 관계 1');
    const a = (await areasOf(mod!)).find((x) => x.name === nm)!;
    expect(a, '영역이 생겼다').toBeTruthy();
    expect(a.version).toMatchObject({ ver: 1, state: 'edit' });
    // 019: 표준 맞추기로 — 영역 · from=import · imp=<가져오기 묶음 id>
    await expect(p.getByRole('link', { name: '표준 맞추기' })).toHaveAttribute('href', `/standardize?area=${encodeURIComponent(a.id)}&from=import&imp=${encodeURIComponent(body.batch.id)}`);
    await expect(p.getByRole('link', { name: '모델 열기' })).toHaveAttribute('href', `/model?area=${encodeURIComponent(a.id)}`);
    // 026: 가져오기 이력에 한 건(완료 화면 아래)
    const hist = await historyOf(mod!, a.id);
    expect(hist.map((h) => h.id)).toContain(body.batch.id);
    await expect(p.locator('#xi-done-hist')).toContainText('가져오기 이력');
    // RV-R03: 서버 리버스 점검을 완료 화면에 — 종류별 수 + 점검 줄(PK 없는 TMP_LOG), 표준 맞추기로 잇는다
    const rc = p.locator('#dd-rcheck');
    const cnt = body.ddl.reverse.counts as unknown as Record<'no_pk' | 'no_type' | 'type_unmapped' | 'std_unmapped', number>;
    await expect(rc).toContainText(`PK 없음 ${cnt.no_pk} · 타입 없음 ${cnt.no_type} · 타입 매핑 없음 ${cnt.type_unmapped} · 표준용어 미매핑 ${cnt.std_unmapped}`);
    await expect(rc).toContainText(`${P}TMP_LOG — PK 없음`);
    await expect(rc).toContainText('[표준 맞추기]에서 확인한 뒤에만 바뀝니다');
    // 026: ‘가져오기 직전’ 시점(before_import — 새 영역은 seq 0)이 서버에 남았다
    expect((await importPoints(mod!, a.id, 1)).map((x) => x.id), '가져오기 직전 시점').toContain('0-before_import');
    // 021: 서버 작업본 — PK · NOT NULL, FK마다 비식별 관계(이름 비움) · FK 컬럼 짝
    const m = await modelNow(mod!, a.id, 1, `${P}N`);
    const ent = (phys: string) => m.entities.find((e) => e.phys === `${P}${phys}`)!;
    expect(m.entities.map((e) => e.phys).sort(), '가져온 테이블 3').toEqual([`${P}PRJ_M`, `${P}RQRM_D`, `${P}TMP_LOG`].sort());
    expect(ent('PRJ_M').attrs.map((x) => [x.phys, x.pk, x.nn])).toEqual([
      ['PRJ_ID', true, true],
      ['PRJ_NM', false, false],
    ]);
    expect(ent('RQRM_D').attrs.map((x) => [x.phys, x.pk, x.nn])).toEqual([
      ['RQ_ID', true, true],
      ['RQ_NM', false, false],
      ['PRJ_ID', false, false],
    ]);
    expect(ent('TMP_LOG').attrs.map((x) => [x.phys, x.pk, x.nn])).toEqual([['LOG_TEXT', false, false]]);
    expect(m.relations.map((r) => ({ from: r.from, to: r.to, kind: r.kind, name: r.name }))).toEqual([{ from: ent('PRJ_M').id, to: ent('RQRM_D').id, kind: 'nonid', name: '' }]);
    const aid = (phys: string, col: string) => ent(phys).attrs.find((x) => x.phys === col)!.id;
    expect(m.relations[0]!.fk).toEqual([{ child: aid('RQRM_D', 'PRJ_ID'), parent: aid('PRJ_M', 'PRJ_ID') }]);
    await p.getByRole('link', { name: '표준 맞추기' }).click();
    await expect(p).toHaveURL(new RegExp(`/standardize\\?area=${a.id}`));
    await p.context().close();
  });

  test('[BH-import-021] 부모가 이번 DDL에 없는 FK는 관계를 만들지 않는다 — 만든 관계 0, PK · NOT NULL은 계획 초안에 반영', async ({ browser }) => {
    const p = await openAs(browser, BASEURL, 'tmod');
    await openImport(p);
    const P = pre();
    await readDdl(p, `CREATE TABLE ${P}CHILD_D ( -- 자식\n  C_ID VARCHAR2(10) NOT NULL, -- 자식ID\n  P_ID VARCHAR2(10), -- 부모ID\n  CONSTRAINT ${P}C_PK PRIMARY KEY (C_ID)\n);\nALTER TABLE ${P}CHILD_D ADD CONSTRAINT ${P}FKX FOREIGN KEY (P_ID) REFERENCES NOWHERE_${P}M (P_ID);`);
    await p.getByLabel('새 업무 영역 이름 *').fill(`IMP021 ${RUN}`);
    const planP = p.waitForResponse((r) => /\/api\/v1\/model-imports\/[^/]+\/plan$/.test(new URL(r.url()).pathname));
    await go(p).click();
    const plan = (await (await planP).json()) as { draft: { tables: Array<{ phys: string; columns: Array<{ phys: string; pk: boolean; required: boolean }> }> } };
    const t = plan.draft.tables.find((x) => x.phys === `${P}CHILD_D`)!;
    expect(t.columns.map((c) => [c.phys, c.pk, c.required])).toEqual([
      ['C_ID', true, true],
      ['P_ID', false, false],
    ]);
    await expect(p.locator('#xi-done-t')).toHaveText(`가져왔습니다 — IMP021 ${RUN} v1 작업 중`, { timeout: 30_000 });
    await expect(p.locator('#dd-done-wrap')).toContainText('테이블 1개 추가 · 만든 관계 0');
    // 서버 작업본 — PK · NOT NULL 반영, 부모가 없는 FK는 관계 없음
    const a = (await areasOf(mod!)).find((x) => x.name === `IMP021 ${RUN}`)!;
    const m = await modelNow(mod!, a.id, 1, `${P}N`);
    expect(m.entities.find((e) => e.phys === `${P}CHILD_D`)!.attrs.map((x) => [x.phys, x.pk, x.nn])).toEqual([
      ['C_ID', true, true],
      ['P_ID', false, false],
    ]);
    expect(m.relations, '부모가 이번 DDL에 없으면 관계를 만들지 않음').toEqual([]);
    await p.context().close();
  });

  // BH-import-021의 나머지(분류 _M 기본 · _D 내역 · 그 밖 코드 계열, FK 깊이별 배치, 표준 상태 표준 · 조합 가능 · 미등록) — D-177: 서버 작업본 저장이 아니라
  // 가져온 뒤 모델 화면에 보이는 값으로 단언한다(목업 import.html 143 stdOf · 155 cls · 290 E.push — 노드 머리 분류 글자(model.html nodeHTML .cls) · 속성 상태 점 · 배치).
  // 배치는 D-178(T-P5-G6F6): 목업 import.html 305 ~ 307줄 — FK 깊이 L의 k번째 = 전체 보기 (60 + (k−1)·380, 60 + L·300), 물리 보기 x = 60 + (k−1)·400.
  // 영역 = 위 [BH-import-019] 시험이 화면으로 가져온 IMP019(PRJ_M · RQRM_D · TMP_LOG 3개 — RQRM_D.PRJ_ID → PRJ_M FK 하나: PRJ_M · TMP_LOG 깊이 0, RQRM_D 깊이 1).
  test('[BH-import-021] 가져온 모델을 모델 화면에서 — 분류 _M 기본(M) · _D 내역(A) · 그 밖 코드 계열(K), FK 깊이별 배치, 속성마다 표준 상태(표준 · 조합 가능 · 미등록)', async ({ browser }) => {
    const a = (await areasOf(mod!)).find((x) => x.name === `IMP019 ${RUN}`)!;
    expect(a, 'IMP019 영역(BH-import-019 시험이 만듦)').toBeTruthy();
    const m = await modelNow(mod!, a.id, 1, pre());
    const ent = (suffix: string) => m.entities.find((e) => e.phys.endsWith(suffix))!;
    const p = await openAs(browser, BASEURL, 'tmod');
    await p.goto(`/model?area=${encodeURIComponent(a.id)}`);
    const node = (suffix: string) => p.locator(`.node[data-id="${ent(suffix).id}"]`);
    await expect(node('PRJ_M')).toBeVisible({ timeout: 30_000 });
    // 분류 — 노드 머리 글자(_M → 기본 M · _D → 내역 A · 그 밖 → 코드 계열 K)
    await expect(node('PRJ_M').locator('.nh .cls'), 'PRJ_M = 기본(M)').toHaveText('M');
    await expect(node('RQRM_D').locator('.nh .cls'), 'RQRM_D = 내역(A)').toHaveText('A');
    await expect(node('TMP_LOG').locator('.nh .cls'), 'TMP_LOG = 코드 계열(K)').toHaveText('K');
    // FK 깊이별 배치(목업 import.html 305 ~ 307줄) — 서버 작업본의 전체 · 물리 보기 위치가 공식 그대로
    const posOf = (view: string, suffix: string) => m.views.find((v) => v.id === view)?.pos.find((x) => x.entity === ent(suffix).id);
    expect(posOf('all', 'PRJ_M'), 'PRJ_M = 깊이 0의 1번째').toMatchObject({ x: 60, y: 60 });
    expect(posOf('all', 'TMP_LOG'), 'TMP_LOG = 깊이 0의 2번째').toMatchObject({ x: 60 + 380, y: 60 });
    expect(posOf('all', 'RQRM_D'), 'RQRM_D = 깊이 1의 1번째').toMatchObject({ x: 60, y: 60 + 300 });
    expect(posOf('phys', 'TMP_LOG'), '물리 보기 x = 60 + (k−1)·400').toMatchObject({ x: 60 + 400, y: 60 });
    // 화면 — PRJ_M · TMP_LOG는 한 줄(같은 높이, TMP_LOG가 오른쪽), RQRM_D는 PRJ_M 바로 아래 줄(같은 열)
    const [bp, br, bt] = await Promise.all(['PRJ_M', 'RQRM_D', 'TMP_LOG'].map(async (s) => (await node(s).boundingBox())!));
    expect(Math.abs(bp!.y - bt!.y), '깊이 0 = 한 줄').toBeLessThanOrEqual(1);
    expect(bt!.x, 'TMP_LOG = 오른쪽 열').toBeGreaterThan(bp!.x + bp!.width);
    expect(Math.abs(br!.x - bp!.x), 'RQRM_D = PRJ_M과 같은 열').toBeLessThanOrEqual(1);
    expect(br!.y, 'RQRM_D = 아래 줄').toBeGreaterThan(bp!.y + bp!.height);
    // 표준 상태 — 속성마다 상태 점(표준 s-ok · 조합 가능 s-comb · 미등록 s-unreg)
    for (const s of ['PRJ_M', 'RQRM_D', 'TMP_LOG']) {
      for (const at of ent(s).attrs) {
        await expect(node(s).locator(`.ar[data-a="${at.id}"] .dot-i`), `${s}.${at.phys} 표준 상태 점`).toHaveClass(/\bs-(ok|comb|unreg)\b/);
      }
    }
    await p.context().close();
  });

  test('[BH-import-020][BH-import-025][BH-import-027][BH-import-024] 기존 영역에 추가 — 이미 있는 테이블은 ‘건너뜀 — 이미 있음’ 띠 · 다시 눌러 추가, [가져오기 취소] 뒤 같은 DDL은 ‘되살림 — 지운 테이블’(기본 되살림 · 새로 추가는 DROP/CREATE 주의)', async ({ browser }) => {
    test.setTimeout(240_000);
    const W = await mkArea(adm!, SYS.code, { name: `IMP020 ${RUN}` });
    const p = await openAs(browser, BASEURL, 'tmod');
    const P = pre();
    // 준비: W에 원래 있던 테이블 하나(API) — 가져오기 취소 뒤에도 남아야 한다(027)
    await apiImport(mod!, `CREATE TABLE ERP.${P}KEEP_M ( -- 원래 있던 ${P}\n  K_ID VARCHAR2(10) NOT NULL, -- 키\n  CONSTRAINT ${P}KEEP_PK PRIMARY KEY (K_ID)\n);`, { target: 'existing_area', areaId: W });
    // 준비: 같은 시스템 다른 영역에 P PRJ_M이 있다(새 영역 가져오기 — 화면으로)
    await openImport(p);
    await readDdl(p, `CREATE TABLE ${P}PRJ_M ( -- ${lg('프로젝트기본', P)}\n  PRJ_ID VARCHAR2(10) NOT NULL, -- 프로젝트ID\n  CONSTRAINT ${P}PRJ_M_PK PRIMARY KEY (PRJ_ID)\n);`);
    await p.getByLabel('새 업무 영역 이름 *').fill(`IMP020 앞 ${RUN}`);
    await go(p).click();
    await expect(p.locator('#xi-done-t')).toContainText('가져왔습니다', { timeout: 30_000 });
    const A0 = (await areasOf(mod!)).find((x) => x.name === `IMP020 앞 ${RUN}`)!;
    // 020 · 025: 기존 영역 W에 3개 — PRJ_M은 이미 있어 건너뜀, 나머지 2개 추가
    await openImport(p, `area=${W}`);
    await readDdl(p, ddl3(P));
    const planP = p.waitForResponse((r) => /\/api\/v1\/model-imports\/[^/]+\/plan$/.test(new URL(r.url()).pathname));
    await go(p).click();
    const plan20 = (await (await planP).json()) as { plan: { tables: Array<{ phys: string; action: string; fileDiff: { items: string[] } | null }> } };
    await expect(rowOf(p, `${P}PRJ_M`).locator('td').last()).toContainText('건너뜀 — 이미 있음', { timeout: 30_000 });
    // 025: [파일과 다른 점 n] — 서버 fileDiff 내용을 펼친다(DDL은 컬럼 2개, 기존 PRJ_M은 1개)
    const diff = plan20.plan.tables.find((t) => t.phys === `${P}PRJ_M`)!.fileDiff!.items;
    expect(diff.length, '서버가 찾은 다른 점').toBeGreaterThan(0);
    const dfb = rowOf(p, `${P}PRJ_M`).getByRole('button', { name: `파일과 다른 점 ${diff.length}` });
    await expect(dfb).toHaveAttribute('aria-expanded', 'false');
    const dfl = p.locator(`#${await dfb.getAttribute('aria-controls')}`);
    await expect(dfl).toBeHidden();
    await dfb.click();
    await expect(dfb).toHaveAttribute('aria-expanded', 'true');
    await expect(dfl.locator('li')).toHaveText(diff);
    await expect(p.locator('#dd-exist')).toContainText('이미 있는 테이블 1개는 건너뜁니다');
    await expect(p.locator('#foot-note')).toContainText('이미 있는 테이블 1개는 건너뛰고 2개를 추가합니다');
    await expect(go(p)).toHaveText('2개 테이블 가져오기');
    await go(p).click();
    await expect(p.locator('#xi-done-t')).toHaveText(`가져왔습니다 — IMP020 ${RUN} v1 작업 중`, { timeout: 30_000 });
    await expect(p.locator('#dd-done-wrap')).toContainText(`추가만 · 테이블 2개 추가 · 이미 있어 건너뜀 1(${P}PRJ_M)`);
    // 025: 기존 테이블은 바꾸지 않았다 — 앞 영역의 PRJ_M은 여전히 컬럼 1개(PRJ_ID)(서버 작업본)
    const a0 = await modelNow(mod!, A0.id, A0.version.ver, `${P}A`);
    expect(a0.entities.find((e) => e.phys === `${P}PRJ_M`)?.attrs.map((x) => x.phys), '앞 영역 PRJ_M 그대로').toEqual(['PRJ_ID']);
    // 027: [가져오기 취소] — 한 번 더 눌러 확인 → 그 묶음이 만든 것만 지운 항목으로
    const undo = p.locator('#xi-undo');
    await undo.click();
    await expect(undo).toHaveText('취소 확인', { timeout: 30_000 });
    await undo.click();
    await expect(lastToast(p)).toContainText('가져오기를 취소했습니다 — 가져오기 전 상태로 돌렸습니다', { timeout: 30_000 });
    await expect(p.locator('#dd-body'), '입력 화면으로 돌아온다').toBeVisible();
    const hist = await historyOf(mod!, W);
    expect(hist[0]?.status).toBe('undone');
    // 027: 감사 ‘모델 DDL 가져오기 취소’(그 묶음) — 서버 감사 로그
    const ev = (await (await adm!.get(`/api/v1/audit/events?q=${encodeURIComponent(hist[0]!.id)}`)).json()) as { items: Array<{ act: string; target: string }> };
    expect(ev.items.map((x) => x.act), '취소 감사').toContain('모델 DDL 가져오기 취소');
    // 027: 서버 작업본 — 이번에 가져온 테이블(RQRM_D · TMP_LOG)은 지운 항목으로(살아 있는 엔터티에서 빠짐), 원래 있던 KEEP_M은 그대로
    const wVer = (await areasOf(mod!)).find((x) => x.id === W)!.version.ver;
    const wNow = (await modelNow(mod!, W, wVer, `${P}U`)).entities.map((e) => e.phys);
    expect(wNow, '원래 있던 테이블은 남는다').toContain(`${P}KEEP_M`);
    expect(wNow, '이번에 가져온 테이블은 지운 항목으로').not.toContain(`${P}RQRM_D`);
    expect(wNow, '이번에 가져온 테이블은 지운 항목으로').not.toContain(`${P}TMP_LOG`);
    // 024: 같은 DDL을 다시 W로 — 지운 테이블과 물리명이 같다 → 되살림 띠 · 기본 되살림
    await openImport(p, `area=${W}`);
    await readDdl(p, ddl3(P));
    await go(p).click();
    const rev = p.locator('#dd-rev');
    await expect(rev).toContainText('지운 테이블은 원래 엔터티로 되살립니다', { timeout: 30_000 });
    const fs = rev.locator('fieldset').filter({ hasText: `${P}RQRM_D` });
    await expect(fs.getByRole('radio', { name: /원래 엔터티로 되살려 DDL 값으로 채우기/ })).toBeChecked();
    await expect(fs).toContainText('권장');
    await expect(rowOf(p, `${P}RQRM_D`).locator('td').last()).toContainText('되살림 — 지운 테이블');
    await fs.getByRole('radio', { name: '새로 추가(새 id)' }).check();
    await expect(fs).toContainText('주의 — 운영 DB에는 DROP/CREATE로 나갈 수 있습니다', { timeout: 30_000 });
    await expect(rowOf(p, `${P}RQRM_D`).locator('td').last()).toContainText('새로 추가 — DROP/CREATE 주의');
    await fs.getByRole('radio', { name: /원래 엔터티로 되살려/ }).check();
    await expect(rowOf(p, `${P}RQRM_D`).locator('td').last()).toContainText('되살림 — 지운 테이블', { timeout: 30_000 });
    await go(p).click();
    await expect(p.locator('#dd-done-wrap')).toContainText('그중 원래 엔터티로 되살림', { timeout: 30_000 });
    await p.context().close();
  });

  test('[BH-import-024][TP5104-12] 새로 추가 저장 뒤 계획 조회 실패 — 가져오기 차단 · 다시 시도 후 새 계획 확인', async ({ browser }) => {
    const area = await mkArea(adm!, SYS.code, { name: `IMP024 ${RUN}` });
    const phys = `${pre()}ITEM_M`;
    const sql = `CREATE TABLE ERP.${phys} (ID NUMBER PRIMARY KEY);`;
    await apiImport(mod!, sql, { target: 'existing_area', areaId: area });
    const p = await openAs(browser, BASEURL, 'tmod');
    await openImport(p, `area=${area}`);
    const hist = p.locator('#dd-hist');
    await hist.getByRole('button', { name: '가져오기 취소' }).click();
    await hist.getByRole('button', { name: '취소 확인' }).click();
    await expect(hist).toContainText('취소됨');
    await openImport(p, `area=${area}`);
    await readDdl(p, sql);
    await go(p).click();
    const cell = rowOf(p, phys).locator('td').last();
    await expect(cell).toContainText('되살림 — 지운 테이블');
    const add = p.getByRole('radio', { name: '새로 추가(새 id)' });
    const commits: string[] = [];
    p.on('request', (r) => {
      if (r.method() === 'POST' && r.url().endsWith('/commit')) commits.push(r.url());
    });
    await p.route('**/model-imports/*/plan', (route) => route.fulfill({ status: 500, json: { code: 'SERVER_INTERNAL' } }), { times: 1 });
    const saved = p.waitForResponse((r) => r.url().endsWith('/choices') && r.request().method() === 'PUT');
    await add.check();
    const response = await saved;
    expect(response.ok()).toBe(true);
    expect((await response.json()).batch.choices.revive[phys]).toBe('new');
    await expect(go(p)).not.toHaveAttribute('aria-busy', 'true');
    await expect(go(p)).toHaveAttribute('aria-disabled', 'true');
    await expect(go(p)).toHaveAttribute('aria-describedby', 'foot-note');
    await expect(p.locator('#foot-note')).toContainText('다시 시도');
    await expect(cell).not.toContainText('되살림');
    await go(p).click({ force: true });
    const retry = p.waitForResponse(response.url().replace(/choices$/, 'plan'));
    await p.getByRole('button', { name: '다시 시도', exact: true }).click();
    expect((await retry).ok()).toBe(true);
    await expect(add).toBeChecked();
    await expect(cell).toContainText('새로 추가 — DROP/CREATE 주의');
    await expect(go(p)).toBeEnabled();
    expect(commits, '새 계획을 보고 다시 누르기 전에는 반영하지 않는다').toEqual([]);
    await go(p).click();
    await expect(p.locator('#xi-done-t')).toContainText('가져왔습니다');
    expect(commits).toHaveLength(1);
    await p.context().close();
  });

  test('[BH-import-027] 새 영역 가져오기 취소 — 영역째 삭제됨(30일 보관)', async ({ browser }) => {
    const p = await openAs(browser, BASEURL, 'tmod');
    await openImport(p);
    await readDdl(p, ddl3(pre()));
    const nm = `IMP027 ${RUN}`;
    await p.getByLabel('새 업무 영역 이름 *').fill(nm);
    await go(p).click();
    await expect(p.locator('#xi-done-t')).toHaveText(`가져왔습니다 — ${nm} v1 작업 중`, { timeout: 30_000 });
    const undo = p.locator('#xi-undo');
    await undo.click();
    await expect(p.locator('#xi-undo-t')).toContainText(`업무 영역 ‘${nm}’을(를) 지웁니다`, { timeout: 30_000 });
    await undo.click();
    await expect(p.locator('#xi-done-t')).toHaveText(`가져오기를 취소했습니다 — 업무 영역 ‘${nm}’은(는) 삭제됨(30일 보관)`, { timeout: 30_000 });
    expect((await areasOf(mod!)).find((a) => a.name === nm)?.off ?? true, '영역이 보관(사용 중 목록에서 빠짐)').toBe(true);
    await p.context().close();
  });
});
