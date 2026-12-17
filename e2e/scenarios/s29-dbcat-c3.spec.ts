// S-29 DB 카탈로그 C3 — DDL 수집 · 모델로 가져오기 · 보관(T-P5-212, 역할 시나리오) — 계약 docs/ux/review/customer-feedback-1201/12-c3-contract.md §7 초안 그대로.
// 흐름: tmod DDL 파일(.sql) 올리기 → 미리보기(이름 없는 제약 · 인덱스 · 읽지 않은 문장 경고) → 판 저장(방식 ‘DDL 파일’ · 감사) → 이전 판과 비교
//   → 모델 비교 ‘DB에만 있는 테이블’ 고르기 → [모델로 가져오기] 창(대상 영역 · 추가 · 건너뜀 · 뺌 · 관계) → 가져오기(작업 버전 · 이력 · 감사) → [표준 맞추기]로 이어짐
//   → 가져오기 이력에서 묶음 취소 → 같은 테이블 다시 가져오기는 ‘건너뜀’ 없이 다시 추가 · tbiz는 담당 시스템 안이면 할당 밖 업무 영역에도 가져옴
//   → tadm · taud가 [삭제한 시스템 보관]에서 영구 삭제한 시스템의 판 · 테이블을 읽기 전용으로 봄.
// 거부: 깨진 DDL(닫히지 않은 따옴표 · 같은 테이블 두 번 · 닫는 괄호 하나 더 · NUMBER(NOPE))은 줄 번호와 함께 막힘 · CSV와 DDL 함께 고르면 막힘 ·
//   town · taud는 가져오기 칸 숨김 · import API 403 · 담당 밖 시스템을 보는 모델러(tmodin) · 업무 담당자(tbiz)는 흐리게 + 이유 · API 403 ·
//   판과 다른 시스템 영역 422 · 결재 중 영역은 흐린 선택지 · 409 · 최신 판이 아니면 흐림 · 409 · 미리보기 뒤 영역이 바뀌면 409 STALE ·
//   스키마가 다른 같은 이름 테이블은 앞 스키마 하나만 · 보관 화면은 tmod에게 안내 · archive API 403.
// T-P5-214 · 216 병합 뒤 풀음(T-P5-217): 가져온 테이블 보기(TP5209-01) · 서버 기준 후보(F-1665 · F-1670) · 묶음 종류 import_dbcat · 시점 이름(F-1650).
// ‘사용 중지 영역’은 만들 길이 없다 — 업무 영역에는 사용 중지 상태 · API가 없다(지운 영역은 후보 기준에서 빠짐). 보고에 적음.
//   (F-1693) 스키마(areas.off)에는 있으나 공개 API로 off를 만들 수 없다 — 카탈로그 계약(12-c3-contract)이 영역 중지 API를 W1 밖으로 둠.
//   후보에서 빠지는 판정은 통합 시험 apps/api/test/integration/p5-209-dbcat-c3.test.ts(‘후보 사용중지 영역’ — off: true)가 검증한다.
//   ⑦ ‘사용 중지 영역’ 제외 E2E는 영역 중지 API가 생기면 이 파일에 추가한다.
// E2E로 만들 수 없는 것: ‘감사 실패면 모델 · 이력 · 시점 모두 되돌림(500)’ — 감사 저장을 실패시킬 길이 화면 · API에 없다(통합 시험 몫, 보고에 적음).
// 자료: 실제 API · DB · collab. 모델은 p5-206 자료 도우미, 원천 · CSV 판 · 보관 원천은 Admin API, DDL 판은 화면. 영구 삭제는 이 worktree 시험 DB에서만(파일 끝에 시드로 되돌림).
import { randomUUID } from 'node:crypto';
import type { Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { mkArea, startFixedCollab, submitArea } from '../fixtures/area-admin-data';
import { apiLogin, expect, gotoIdle, ok, toastWith } from '../fixtures/p3cov-data';
import pg from 'pg';
import { databaseUrl, resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { entitiesMap, relationsMap, viewsMap } from '../../packages/model-doc/src/index';
import { C2_FILES, ENT_A1, SCH, buildModel, putEntities, type C2Model } from '../behaviors/p5-206-db-catalog-c2-data';
import { CollabClient, stopCollab, type CollabHandle } from './collab-server';
import { collabEnvProblem } from './support';
import { asApi, audit, ensureSystem, errOf, hdr, mkSource, openAs, pickCompare, q, rowsOf, saveFiles } from './dbcat-support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial', timeout: 180_000 });

let collab: CollabHandle | null = null;
test.afterAll('collab 끄기', async () => {
  const h = collab;
  collab = null;
  await stopCollab(h);
});
resetScenarioBeforeAll();

const SYS = 'ERP';
const HRS = 'HRS'; // 담당 밖 시스템(tmodin · tbiz는 볼 수 있으나 담당이 아님)
const OLD = 'OLDC29';
const OLD_NAME = '구 민원관리29';
const RUN = randomUUID().slice(0, 6).toUpperCase();
const base = () => test.info().project.use.baseURL!;
let M: C2Model;
let REV = '';
let SRC = '';
let SNAP1 = ''; // CSV 판(API)
let SNAP2 = ''; // DDL 판(화면)
let HSNAP = '';
let HRS_AREA = '';
let OLD_SRC = '';
let OLD_SNAP = '';
let SID = '';
let IMP1 = ''; // 첫 가져오기 이력 id
let CB1 = ''; // 첫 가져오기 실행 응답의 changeBatchId(model.change_batches id)
let REV_DOC = ''; // 결재 중 영역 REV의 확정 신청 문서 id

const DDL = [
  '-- S-29 DDL(Oracle)',
  'CREATE TABLE ERP.CD_M (',
  '  CD VARCHAR2(20) NOT NULL,',
  '  CD_NM VARCHAR2(100),',
  '  PRIMARY KEY (CD)',
  ');',
  "COMMENT ON TABLE ERP.CD_M IS '공통코드';",
  'CREATE TABLE GRD_M (',
  '  GRD_CD VARCHAR2(10) PRIMARY KEY,',
  '  GRD_NM VARCHAR2(50)',
  ');',
  "COMMENT ON TABLE GRD_M IS '등급';",
  'CREATE TABLE ERP.EMP_M (EMP_NO VARCHAR2(20) NOT NULL, EMP_NM VARCHAR2(200), DEPT_CD VARCHAR2(10), REG_DT DATE, CONSTRAINT PK_EMP_M PRIMARY KEY (EMP_NO));',
  'CREATE TABLE ERP.DEPT_M (DEPT_CD VARCHAR2(10) NOT NULL, DEPT_NM VARCHAR2(100), CONSTRAINT PK_DEPT_M PRIMARY KEY (DEPT_CD));',
  'CREATE TABLE ERP.EMP_GRD_D (',
  '  EMP_NO VARCHAR2(20) NOT NULL,',
  '  GRD_CD VARCHAR2(10) NOT NULL,',
  '  PRIMARY KEY (EMP_NO, GRD_CD),',
  '  FOREIGN KEY (GRD_CD) REFERENCES GRD_M (GRD_CD),',
  '  FOREIGN KEY (EMP_NO) REFERENCES ERP.EMP_M (EMP_NO)',
  ');',
  "COMMENT ON TABLE ERP.EMP_GRD_D IS '사원등급';",
  'CREATE TABLE ERP.BIZ_T (BIZ_ID VARCHAR2(10) NOT NULL, BIZ_NM VARCHAR2(50), CONSTRAINT PK_BIZ_T PRIMARY KEY (BIZ_ID));',
  "COMMENT ON TABLE ERP.BIZ_T IS '업무시험';",
  // 결재 중 영역(REV)의 작업본에만 있는 이름 — 판에도 있어야 ‘같은 시스템 모든 영역 기준’ 후보 제외가 시험된다(F-1670)
  'CREATE TABLE ERP.REVW_M (DEPT_CD VARCHAR2(10) NOT NULL, DEPT_NM VARCHAR2(100), CONSTRAINT PK_REVW_M PRIMARY KEY (DEPT_CD));',
  'CREATE INDEX IX_EMP_NM ON ERP.EMP_M (EMP_NM);',
  'CREATE SEQUENCE SQ_EMP;',
  'CREATE VIEW ERP.V_EMP AS SELECT EMP_NO FROM ERP.EMP_M;',
  '',
].join('\n');
const sqlFile = (name: string, text: string) => ({ name, mimeType: 'application/sql', buffer: Buffer.from(text, 'utf8') });
const MATCH = (code = SYS, extra = '') => `/db-catalog?system=${code}&tab=match${extra}`;
const box = (p: Page) => p.locator('#dc-dbonly');
const panel = (p: Page) => p.locator('#pn-dc');
async function boxReady(p: Page) {
  await expect(p.locator('#dc-msum')).toBeVisible({ timeout: 20_000 });
  await expect(box(p)).toBeVisible({ timeout: 20_000 });
}
const ROLE_NO = '모델로 가져오기는 이 시스템 업무 영역의 편집 권한이 있는 사람(모델러 · 업무 담당자)이 합니다.';
const SCOPE_NO = '담당 시스템이 아니어서 가져올 수 없습니다 — 모델로 가져오기는 담당 시스템의 업무 영역에서만 합니다';
const NOT_LATEST = '최신 판에서만 가져올 수 있습니다 — 판을 최신으로 바꾸세요';
/** 상자에서 테이블을 골라 창을 열고 대상 영역을 고른다 — 건수 글을 기다린다 */
async function planInPanel(p: Page, tables: string[], area: string, counts: RegExp) {
  for (const t of tables) await box(p).getByRole('checkbox', { name: `${t} 고르기` }).check();
  await expect(p.locator('#dc-imp')).toHaveText(`모델로 가져오기 (${tables.length})`);
  await p.locator('#dc-imp').click();
  await expect(panel(p)).toHaveClass(/open/);
  await expect(p.locator('#im-area option').nth(1)).toBeAttached();
  await p.locator('#im-area').selectOption(area);
  await expect(p.locator('#im-counts')).toHaveText(counts, { timeout: 20_000 });
}
/** 이 실행의 시나리오 DB에서 변경 묶음 한 행의 종류를 읽는다(SELECT만 — 쓰기 없음) */
async function batchKind(id: string): Promise<string | null> {
  const c = new pg.Client({ connectionString: databaseUrl() });
  await c.connect();
  try {
    const r = await c.query<{ kind: string }>('select kind from model.change_batches where id = $1', [id]);
    expect(r.rowCount, `변경 묶음 ${id}`).toBe(1);
    return r.rows[0]?.kind ?? null;
  } finally {
    await c.end();
  }
}
async function runImport(p: Page) {
  await p.locator('#im-go').click();
  await p.getByRole('dialog', { name: '모델로 가져오기' }).getByRole('button', { name: '가져오기' }).click();
}
/** 가져오기 미리보기 API — [상태, 코드, 이유] */
async function importPreview(id: string, snap: string, areaId: string, tables: string[]): Promise<[number, string, string | undefined]> {
  return asApi(base(), id, async (c) => {
    const r = await c.post(`/api/v1/dbcat/snapshots/${snap}/import-preview`, { headers: await hdr(c), data: { areaId, tables } });
    const j = (await r.json()) as { code?: string; detail?: { why?: string } };
    return [r.status(), j.code ?? '', j.detail?.why];
  });
}
/** 가져오기 실행 API — 계획 없이(sig · rev 아무 값) 보내도 권한 판정이 먼저다. [상태, 코드, 이유] */
async function importRun(id: string, snap: string, areaId: string, tables: string[]): Promise<[number, string, string | undefined]> {
  return asApi(base(), id, async (c) => {
    const r = await c.post(`/api/v1/dbcat/snapshots/${snap}/import`, { headers: await hdr(c), data: { areaId, tables, sig: 'no-plan', rev: 0 } });
    const j = (await r.json()) as { code?: string; detail?: { why?: string } };
    return [r.status(), j.code ?? '', j.detail?.why];
  });
}
type YRead = { get(k: string): unknown; forEach(fn: (v: unknown, k: string) => void): void };
const alive = (m: YRead) => m.get('del') == null;
interface DocEnt { id: string; phys: string; name: string; cols: string[]; pk: string[] }
/** 서버(collab) 작업 버전 문서를 읽는다 — 살아 있는 엔터티(속성 순서 · PK) · 관계(부모 → 자식, FK 자식 컬럼 → 부모 컬럼) */
async function readModel(area: string): Promise<{ ents: DocEnt[]; rels: Array<{ from: string; to: string; fk: string[] }> }> {
  const ver = await editVer('tmod', area);
  const ws = await CollabClient.open({ url: collab!.url, name: `model:${area}:${ver}`, sid: SID });
  try {
    const ents: DocEnt[] = [];
    const col = new Map<string, string>();
    entitiesMap(ws.doc).forEach((e) => {
      if (!alive(e)) return;
      const at: Array<{ ord: number; phys: string; pk: boolean }> = [];
      (e.get('attrs') as YRead | undefined)?.forEach((v) => {
        const a = v as YRead;
        if (!alive(a)) return;
        at.push({ ord: Number(a.get('ord') ?? 0), phys: String(a.get('phys') ?? ''), pk: a.get('pk') === true });
        col.set(String(a.get('id')), `${String(e.get('phys'))}.${String(a.get('phys'))}`);
      });
      at.sort((x, y) => x.ord - y.ord);
      ents.push({ id: String(e.get('id')), phys: String(e.get('phys') ?? ''), name: String(e.get('name') ?? ''), cols: at.map((a) => a.phys), pk: at.filter((a) => a.pk).map((a) => a.phys) });
    });
    const physOf = new Map(ents.map((x) => [x.id, x.phys]));
    const rels: Array<{ from: string; to: string; fk: string[] }> = [];
    relationsMap(ws.doc).forEach((r) => {
      if (!alive(r)) return;
      const fk: string[] = [];
      (r.get('fk') as YRead | undefined)?.forEach((parent, child) => fk.push(`${col.get(child) ?? child} → ${col.get(String(parent)) ?? String(parent)}`));
      rels.push({ from: physOf.get(String(r.get('from'))) ?? String(r.get('from')), to: physOf.get(String(r.get('to'))) ?? String(r.get('to')), fk: fk.sort() });
    });
    return { ents, rels };
  } finally {
    ws.destroy();
  }
}
const editVer = async (id: string, area: string) =>
  asApi(base(), id, async (c) => (await ok<{ items: Array<{ ver: number; state: string }> }>(await c.get(`/api/v1/areas/${area}/versions`), '버전')).items.find((x) => x.state === 'edit')!.ver);
const sysRev = async (c: Awaited<ReturnType<typeof apiLogin>>, code: string) => String((await ok<{ rev: number }>(await c.get(`/api/v1/systems/${code}`), '시스템')).rev);

test.beforeAll('준비 — collab · ERP 영역 A · B · 결재 중 영역 · CSV 판 · HRS 판 · 영구 삭제한 OLDC29 원천', async () => {
  test.setTimeout(400_000);
  const problem = collabEnvProblem();
  expect(problem, problem ?? '').toBeNull();
  collab = await startFixedCollab();
  const adm = await apiLogin(base(), 'tadm');
  const mod = await apiLogin(base(), 'tmod');
  try {
    await ensureSystem(adm, SYS, '통합ERP', SCH);
    SID = (await mod.storageState()).cookies.find((c) => c.name === 'neodb_sid')!.value;
    M = await buildModel(base(), collab.url, adm, mod, SID, SYS, RUN);
    REV = await mkArea(adm, SYS, { name: `S29결재 ${RUN}` });
    const vs = (await ok<{ items: Array<{ ver: number; state: string }> }>(await mod.get(`/api/v1/areas/${REV}/versions`), '버전')).items;
    await putEntities(collab.url, SID, REV, vs.find((x) => x.state === 'edit')!.ver, [{ ...ENT_A1[1]!, phys: 'REVW_M', name: '결재시험' }]);
    REV_DOC = (await submitArea(mod, REV, `S29 결재 중 ${RUN}`)).id;
    SRC = await mkSource(adm, SYS, [SCH]);
    SNAP1 = await saveFiles(adm, SRC, C2_FILES());
    await ensureSystem(adm, HRS, '인사급여', 'HRS');
    HSNAP = await saveFiles(adm, await mkSource(adm, HRS, ['HRS']), C2_FILES().map((f) => ({ name: f.name, text: f.text.replaceAll(`${SCH},`, 'HRS,') })));
    HRS_AREA = await mkArea(adm, HRS, { name: `S29인사 ${RUN}` });
    await ensureSystem(adm, OLD, OLD_NAME, OLD);
    OLD_SRC = await mkSource(adm, OLD, [OLD]);
    OLD_SNAP = await saveFiles(adm, OLD_SRC, C2_FILES().map((f) => ({ name: f.name, text: f.text.replaceAll(`${SCH},`, `${OLD},`) })));
    const del = await ok<{ system: { rev: number } }>(await adm.post(`/api/v1/systems/${OLD}/delete`, { headers: { ...(await hdr(adm)), 'if-match': await sysRev(adm, OLD) } }), '시스템 삭제');
    const pr = await adm.post(`/api/v1/systems/${OLD}/purge`, { headers: { ...(await hdr(adm)), 'if-match': String(del.system.rev) }, data: { confirm: true } });
    expect(pr.ok(), `영구 삭제 — ${await pr.text()}`).toBe(true);
  } finally {
    await adm.dispose();
    await mod.dispose();
  }
});

test.describe('S-29 DB 카탈로그 C3', () => {
  test('[S-29][BH-db-catalog-060] ① 거부 — tmod: CSV와 DDL 함께 고르면 읽지 않음(화면 · 서버 422), 깨진 DDL은 줄 번호와 함께 막힘', async ({ page, accountAuth }) => {
    await openAs(page, accountAuth, 'tmod', `/db-catalog?system=${SYS}&src=${SRC}&tab=collect`);
    await page.locator('#dc-file').setInputFiles([{ name: 'tables.csv', mimeType: 'text/csv', buffer: Buffer.from(C2_FILES()[0]!.text) }, sqlFile('catalog.sql', DDL)]);
    await expect(toastWith(page, 'CSV와 DDL 파일을 함께 올릴 수 없습니다 — 한 가지 방식만 고르세요')).toBeVisible();
    await expect(page.locator('#dc-prev')).toHaveCount(0);
    await asApi(base(), 'tmod', async (c) => {
      const fd = new FormData();
      fd.append('files', new Blob([Buffer.from(C2_FILES()[0]!.text)], { type: 'text/csv' }), 'tables.csv');
      fd.append('files', new Blob([Buffer.from(DDL)], { type: 'application/sql' }), 'catalog.sql');
      expect(await errOf(await c.post(`/api/v1/dbcat/sources/${SRC}/previews`, { headers: await hdr(c), multipart: fd }))).toEqual([422, 'DBCAT_MIXED_FORMAT']);
    });
    const danger = page.locator('#dc-prev .banner.danger');
    const cases: Array<[string, string, RegExp]> = [
      ['quote.sql', ['CREATE TABLE ERP.Q_T (', '  Q_ID VARCHAR2(10) NOT NULL', ');', "COMMENT ON TABLE ERP.Q_T IS '닫히지 않음;", ''].join('\n'), /quote\.sql 4행: .*닫히지 않은 채 끝났습니다/],
      ['twice.sql', ['CREATE TABLE ERP.D_T (A NUMBER(1));', 'CREATE TABLE ERP.D_T (A NUMBER(1));', ''].join('\n'), /twice\.sql 2행: .*(D_T.*(이미 만들었습니다|두 번 만듭니다))/],
      ['paren.sql', ['CREATE TABLE ERP.P_T (A NUMBER(1)));', ''].join('\n'), /paren\.sql 1행: 괄호가 맞지 않습니다/],
      ['nope.sql', ['CREATE TABLE ERP.N_T (', '  A NUMBER(NOPE)', ');', ''].join('\n'), /nope\.sql 2행: N_T\.A의 타입을 읽을 수 없습니다/],
    ];
    for (const [name, text, re] of cases) {
      await page.locator('#dc-file').setInputFiles([sqlFile(name, text)]);
      await expect(danger, name).toContainText(re, { timeout: 20_000 });
      await expect(page.locator('#dc-save')).toHaveAttribute('aria-disabled', 'true');
    }
    await page.locator('#dc-cancel').click();
    expect((await asApi(base(), 'tmod', async (c) => ok<{ items: Array<{ id: string }> }>(await c.get(`/api/v1/dbcat/sources/${SRC}/snapshots`), '판'))).items.map((x) => x.id)).toEqual([SNAP1]);
  });

  test('[S-29][BH-db-catalog-058][BH-db-catalog-061][BH-db-catalog-022][MS-db-catalog-10] ② tmod — .sql 미리보기(배지 · 경고) → 판 저장(방식 ‘DDL 파일’ · 감사) → 이전 판과 비교', async ({ page, accountAuth }) => {
    await openAs(page, accountAuth, 'tmod', `/db-catalog?system=${SYS}&src=${SRC}&tab=collect`);
    await page.locator('#dc-file').setInputFiles([sqlFile('catalog.sql', DDL)]);
    const prev = page.locator('#dc-prev');
    await expect(prev.locator('#dc-ddlbadge')).toHaveText('DDL 파일', { timeout: 20_000 });
    await expect(prev.locator('.dc-kv')).toContainText('7테이블');
    await expect(prev.locator('.dc-kv')).toContainText(`이전 판(${SNAP1}) 대비`);
    const txt = (await prev.textContent()) ?? '';
    for (const w of ['이름 없는 제약', 'INDEX', '읽지 않은 문장']) expect(txt, `경고 ${w}`).toContain(w);
    await expect(prev.locator('.banner.danger')).toHaveCount(0);
    await page.getByRole('button', { name: '판으로 저장' }).click();
    await page.getByRole('dialog', { name: '판으로 저장' }).getByRole('button', { name: '판으로 저장' }).click();
    await expect(toastWith(page, /^판 .+을\(를\) 저장했습니다/)).toBeVisible({ timeout: 20_000 });
    await expect.poll(() => q(page).get('tab')).toBe('hist');
    await expect(page.locator('table.dc-hist tbody tr')).toHaveCount(2);
    const hist = await rowsOf(page, 'table.dc-hist');
    SNAP2 = hist[0]![0]!;
    expect([hist[0]![2], hist[0]![3], hist[0]![4]]).toEqual(['시험 모델러(외주)', 'DDL 파일', 'catalog.sql']);
    expect([hist[1]![0], hist[1]![3]]).toEqual([SNAP1, '파일']);
    const ev = (await audit(base(), SNAP2)).filter((e) => e.act === 'DB 카탈로그 판 저장');
    expect(ev.map((e) => e.actor.id)).toEqual(['tmod']);
    expect(JSON.stringify(ev)).toContain('DDL 파일');
    // 이전 판(CSV)과 비교 — 두 판을 화면에서 고른다. DDL 판에 새로 생긴 테이블 = 추가, DDL 판에 없는 테이블 = 삭제(행마다 구분)
    const C = await pickCompare(page, SNAP1, SNAP2);
    const kind = (k: string) => C.filter((r) => r[0] === k).map((r) => r[1]).sort();
    expect(kind('테이블 추가')).toEqual([`${SCH}.BIZ_T`, `${SCH}.EMP_GRD_D`, `${SCH}.GRD_M`, `${SCH}.REVW_M`]);
    expect(kind('테이블 삭제')).toEqual([`${SCH}.EMP_M_BAK`, `${SCH}.PRJ_M`, `${SCH}.V_EMP`]);
    // 컬럼 행은 두 판에 다 있는 테이블(CD_M · EMP_M · DEPT_M)만 — 추가 · 삭제한 테이블의 컬럼은 테이블 행에 묶인다
    // DDL 판에서 CD_M에 새로 생긴 CD_NM은 ‘컬럼 추가’ 행으로 직접 보인다(BH-db-catalog-022 · F-1677 — 아래 반복문이 0회여도 놓치지 않게)
    expect(C.filter((r) => r[0] === '컬럼 추가' && r[1] === `${SCH}.CD_M.CD_NM`), '컬럼 추가 ERP.CD_M.CD_NM').toHaveLength(1);
    for (const r of C.filter((x) => x[0]!.startsWith('컬럼'))) {
      expect(['컬럼 추가', '컬럼 삭제', '컬럼 변경'], r.join(' | ')).toContain(r[0]);
      expect(['CD_M', 'EMP_M', 'DEPT_M'], r.join(' | ')).toContain(r[1]!.split('.')[1]);
    }
    expect(C.every((r) => r[0]!.startsWith('테이블') || r[0]!.startsWith('컬럼'))).toBe(true);
  });

  test('[S-29][BH-db-catalog-063][BH-db-catalog-064][BH-db-catalog-065] ③ 거부 — town · taud 칸 숨김 · 403, 담당 밖(tmodin · tbiz) 흐림 + 이유 · 403, 옛 판 흐림 · 409, 다른 시스템 영역 422, 결재 중 영역 흐린 선택지 · 409', async ({ page, accountAuth }) => {
    for (const id of ['town', 'taud']) {
      await openAs(page, accountAuth, id, MATCH());
      await boxReady(page);
      await expect(box(page).locator('input[type=checkbox]')).toHaveCount(0);
      await expect(page.locator('#dc-imp')).toHaveCount(0);
      await expect(page.locator('#dc-improle')).toHaveText(ROLE_NO);
      expect((await importPreview(id, SNAP2, M.b, ['ERP.CD_M'])).slice(0, 2)).toEqual([403, 'DBCAT_IMPORT_FORBIDDEN']);
      expect((await importRun(id, SNAP2, M.b, ['ERP.CD_M'])).slice(0, 2), `${id} 실행`).toEqual([403, 'DBCAT_IMPORT_FORBIDDEN']);
    }
    for (const id of ['tmodin', 'tbiz']) {
      await openAs(page, accountAuth, id, MATCH(HRS));
      await boxReady(page);
      await expect(page.locator('#dc-impwhy')).toHaveText(SCOPE_NO);
      await expect(box(page).locator('input[type=checkbox]').first()).toBeDisabled();
      await expect(page.locator('#dc-imp')).toHaveAttribute('aria-disabled', 'true');
      expect(await importPreview(id, HSNAP, HRS_AREA, ['HRS.CD_M'])).toEqual([403, 'DBCAT_IMPORT_FORBIDDEN', SCOPE_NO]);
      expect(await importRun(id, HSNAP, HRS_AREA, ['HRS.CD_M']), `${id} 실행`).toEqual([403, 'DBCAT_IMPORT_FORBIDDEN', SCOPE_NO]);
    }
    // 거부된 실행은 아무것도 쓰지 않는다 — 두 영역 모두 DB 카탈로그 가져오기 이력 없음
    await asApi(base(), 'tadm', async (c) => {
      for (const a of [M.b, HRS_AREA]) expect((await ok<{ items: Array<{ kind: string }> }>(await c.get(`/api/v1/areas/${a}/model-imports`), '이력')).items.filter((x) => x.kind === 'dbcat'), a).toEqual([]);
    });
    // 옛 판(CSV) — 흐림 + 이유 · 409
    await openAs(page, accountAuth, 'tmod', MATCH(SYS, `&snap=${SNAP1}`));
    await boxReady(page);
    await expect(page.locator('#dc-impwhy')).toHaveText(NOT_LATEST);
    await expect(box(page).locator('input[type=checkbox]').first()).toBeDisabled();
    expect((await importPreview('tmod', SNAP1, M.b, ['ERP.CD_M'])).slice(0, 2)).toEqual([409, 'DBCAT_SNAPSHOT_NOT_LATEST']);
    // 판과 다른 시스템의 영역 — 422
    expect((await importPreview('tmod', SNAP2, HRS_AREA, ['ERP.CD_M'])).slice(0, 2)).toEqual([422, 'DBCAT_AREA_MISMATCH']);
    // 결재 중 영역 — 창의 흐린 선택지 · 서버 409(LOCK_HELD — D-167)
    await gotoIdle(page, MATCH());
    await boxReady(page);
    await expect(box(page).locator('h3')).toContainText('DB에만 있는 테이블 4개');
    await box(page).getByRole('checkbox', { name: 'CD_M 고르기' }).check();
    await page.locator('#dc-imp').click();
    await expect(page.locator('#im-area option', { hasText: M.aName })).toHaveCount(1);
    const opts = await page.locator('#im-area option').evaluateAll((os) => os.map((o) => [(o.textContent ?? '').trim(), (o as HTMLOptionElement).disabled]));
    expect(opts.find((o) => String(o[0]).startsWith(`S29결재 ${RUN}`))).toEqual([`S29결재 ${RUN} v1 — 결재 중에는 바꿀 수 없습니다 — 신청을 회수한 뒤 하세요`, true]);
    expect((await importPreview('tmod', SNAP2, REV, ['ERP.CD_M'])).slice(0, 2)).toEqual([409, 'LOCK_HELD']);
  });

  test('[S-29] ④ 거부 — 미리보기 뒤 대상 영역이 바뀌면 실행 409 STALE(쓰지 않음) — API · 화면(재계산 안내)', async ({ page, accountAuth }) => {
    await asApi(base(), 'tmod', async (c) => {
      const plan = await ok<{ sig: string; rev: number; counts: { add: number } }>(
        await c.post(`/api/v1/dbcat/snapshots/${SNAP2}/import-preview`, { headers: await hdr(c), data: { areaId: M.a, tables: ['ERP.BIZ_T'] } }),
        '계획',
      );
      expect(plan.counts.add).toBe(1);
      await putEntities(collab!.url, SID, M.a, await editVer('tmod', M.a), [{ ...ENT_A1[1]!, phys: 'STALE_X', name: '사이에 넣음' }]);
      const r = await c.post(`/api/v1/dbcat/snapshots/${SNAP2}/import`, { headers: await hdr(c), data: { areaId: M.a, tables: ['ERP.BIZ_T'], sig: plan.sig, rev: plan.rev } });
      expect(await errOf(r)).toEqual([409, 'DBCAT_IMPORT_STALE']);
      const h = await ok<{ items: Array<{ kind: string }> }>(await c.get(`/api/v1/areas/${M.a}/model-imports`), '이력');
      expect(h.items.filter((x) => x.kind === 'dbcat')).toEqual([]);
    });
    // 화면 — 가져오기 창에서 계획을 받은 뒤 다른 세션(공동 편집)이 작업본을 바꾸고, 창에서 실행
    await openAs(page, accountAuth, 'tmod', MATCH());
    await boxReady(page);
    await planInPanel(page, ['BIZ_T'], M.a, /^1추가0건너뜀0뺌0관계/);
    await expect(page.locator('#im-go')).not.toHaveAttribute('aria-disabled', 'true');
    await putEntities(collab!.url, SID, M.a, await editVer('tmod', M.a), [{ ...ENT_A1[1]!, phys: 'STALE_Y', name: '화면 사이에 넣음' }]);
    const [res] = await Promise.all([
      page.waitForResponse((x) => x.request().method() === 'POST' && new URL(x.url()).pathname === `/api/v1/dbcat/snapshots/${SNAP2}/import`),
      runImport(page),
    ]);
    const j = (await res.json()) as { code?: string; detail?: { why?: string } };
    expect([res.status(), j.code]).toEqual([409, 'DBCAT_IMPORT_STALE']);
    const STALE = j.detail?.why || '그사이 모델이나 판이 바뀌어 가져올 대상이 달라졌습니다 — 다시 확인한 뒤 누르세요';
    await expect(page.locator('#im-err')).toHaveText(STALE);
    await expect(toastWith(page, STALE)).toBeVisible();
    await expect(page.locator('#im-done-t')).toHaveCount(0);
    // 창은 계획을 다시 계산한다 — 새 계획을 받으면 다시 누를 수 있다(누르지 않음)
    await expect(page.locator('#im-counts')).toHaveText(/^1추가0건너뜀0뺌0관계/, { timeout: 20_000 });
    await expect(page.locator('#im-go')).not.toHaveAttribute('aria-disabled', 'true', { timeout: 20_000 });
    // 모델 · 이력에 가져오기 결과 없음(작업본에는 다른 세션이 넣은 STALE_Y만)
    await asApi(base(), 'tmod', async (c) => {
      const h = await ok<{ items: Array<{ kind: string }> }>(await c.get(`/api/v1/areas/${M.a}/model-imports`), '이력');
      expect(h.items.filter((x) => x.kind === 'dbcat')).toEqual([]);
    });
    const D = await readModel(M.a);
    expect(D.ents.map((e) => e.phys)).not.toContain('BIZ_T');
    expect(D.ents.map((e) => e.phys)).toContain('STALE_Y');
  });

  test('[S-29][BH-db-catalog-066][BH-db-catalog-067][BH-db-catalog-068][MS-db-catalog-11] ⑤ tmod — DB에만 3개 → 영역 B로 가져오기(창 · 완료 화면 · 이력 · 감사) → [표준 맞추기]로 이어짐', async ({ page, accountAuth }) => {
    await openAs(page, accountAuth, 'tmod', MATCH());
    await boxReady(page);
    await planInPanel(page, ['CD_M', 'GRD_M', 'EMP_GRD_D'], M.b, /^3추가0건너뜀0뺌1관계/);
    expect(await rowsOf(page, '#im-rows')).toEqual([
      ['CD_M', '공통코드', '2', '추가'],
      ['EMP_GRD_D', '사원등급', '2', '추가'],
      ['GRD_M', '등급', '2', '추가'],
    ]);
    // 실행 응답(201)의 changeBatchId — ⑥에서 저장된 변경 묶음 종류(import_dbcat)를 이 id로 확인한다(F-1650)
    const [runRes] = await Promise.all([
      page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === `/api/v1/dbcat/snapshots/${SNAP2}/import`),
      runImport(page),
    ]);
    expect(runRes.status(), '가져오기 실행').toBe(201);
    const run = (await runRes.json()) as { importId: string; changeBatchId: string };
    expect(run.changeBatchId, '실행 응답 changeBatchId').toMatch(/^[0-9a-f-]{36}$/);
    CB1 = run.changeBatchId;
    await expect(page.locator('#im-done-t')).toHaveText(`가져왔습니다 — ${M.bName} v1 작업 중`, { timeout: 30_000 });
    await expect(toastWith(page, `테이블 3개를 ‘${M.bName}’에 가져왔습니다 — 감사 로그에 남았습니다`)).toBeVisible();
    await expect(page.locator('#im-hist')).toHaveAttribute('href', `/import?area=${M.b}`);
    await asApi(base(), 'tmod', async (c) => {
      const h = await ok<{ items: Array<{ id: string; kind: string; fileName: string; status: string; changeBatchId: string | null }> }>(await c.get(`/api/v1/areas/${M.b}/model-imports`), '이력');
      const d = h.items.filter((x) => x.kind === 'dbcat');
      expect(d.map((x) => [x.fileName, x.status, x.changeBatchId])).toEqual([[`DB 카탈로그 ${SNAP2}`, 'applied', CB1]]);
      IMP1 = d[0]!.id;
      expect(run.importId, '실행 응답 importId = 이력 id').toBe(IMP1);
      const m = await ok<{ tables: Array<{ t: string; area: string | null }> }>(await c.get(`/api/v1/dbcat/snapshots/${SNAP2}/match?basis=work`), '비교');
      expect(m.tables.filter((t) => ['CD_M', 'GRD_M', 'EMP_GRD_D'].includes(t.t)).map((t) => t.area)).toEqual([M.b, M.b, M.b]);
    });
    // 작업 버전(서버 문서)에 실제로 저장된 것 — 엔터티(이름 = 테이블 코멘트) · 속성(순서 · PK) · 관계 GRD_M → EMP_GRD_D(FK GRD_CD)
    const NEW = ['CD_M', 'GRD_M', 'EMP_GRD_D'];
    const D = await readModel(M.b);
    expect(D.ents.filter((e) => NEW.includes(e.phys)).map((e) => [e.phys, e.name, e.cols.join(','), e.pk.join(',')]).sort()).toEqual([
      ['CD_M', '공통코드', 'CD,CD_NM', 'CD'],
      ['EMP_GRD_D', '사원등급', 'EMP_NO,GRD_CD', 'EMP_NO,GRD_CD'],
      ['GRD_M', '등급', 'GRD_CD,GRD_NM', 'GRD_CD'],
    ]);
    expect(D.rels.filter((r) => NEW.includes(r.from) || NEW.includes(r.to))).toEqual([{ from: 'GRD_M', to: 'EMP_GRD_D', fk: ['EMP_GRD_D.GRD_CD → GRD_M.GRD_CD'] }]);
    const ev = JSON.stringify(await audit(base(), M.bName));
    expect(ev).toContain('DB 카탈로그에서 모델로 가져오기');
    expect(ev).toContain(`${SNAP2}(${SRC}) → ${M.bName} v1 작업 중 · 테이블 3 · 건너뜀 0 · 뺌 0 · 관계 1`);
    // [표준 맞추기]로 이어짐
    await page.locator('#im-std').click();
    await page.waitForURL((u) => u.pathname === '/standardize' && u.searchParams.get('area') === M.b && u.searchParams.get('from') === 'import' && !!u.searchParams.get('imp'));
  });

  test('[S-29][TP5209-01][F-1650] ⑥ 가져오기 결과 — ‘가져온 테이블 (DB 카탈로그 <판>)’ 보기 · 묶음 종류 import_dbcat · 시점 이름 ‘DB 카탈로그 가져오기 전 — …’', async ({ page, accountAuth }) => {
    const VIEW = `가져온 테이블 (DB 카탈로그 ${SNAP2})`;
    const ver = await editVer('tmod', M.b);
    const D = await readModel(M.b);
    const ws = await CollabClient.open({ url: collab!.url, name: `model:${M.b}:${ver}`, sid: SID });
    let v!: { name: string; imp: string | null; pos: Record<string, { x: number; y: number }> };
    try {
      const views = [...viewsMap(ws.doc).values()].map((x) => x.toJSON() as typeof v & { del?: unknown }).filter((x) => x.del == null && x.name === VIEW);
      expect(views, '가져온 테이블 보기 하나').toHaveLength(1);
      v = views[0]!;
    } finally {
      ws.destroy();
    }
    // 보기에는 ⑤에서 가져온 세 엔터티만 — 가져오기 묶음 id(⑤의 이력 id)가 달린다(C3 §3-3)
    const physOf = new Map(D.ents.map((e) => [e.id, e.phys]));
    expect(Object.keys(v.pos).map((id) => physOf.get(id) ?? id).sort()).toEqual(['CD_M', 'EMP_GRD_D', 'GRD_M']);
    expect(v.imp).toBe(IMP1);
    await asApi(base(), 'tmod', async (c) => {
      // 시점 이름은 묶음 종류 import_dbcat만 쓰는 ‘DB 카탈로그 가져오기 전 — <파일명>’(엑셀 · DDL 종류는 다른 머리말)
      const cps = await ok<{ items: Array<{ kind: string; label: string | null }> }>(await c.get(`/api/v1/areas/${M.b}/versions/${ver}/checkpoints`), '시점');
      expect(cps.items.filter((x) => x.kind === 'before_import').map((x) => x.label)).toEqual([`DB 카탈로그 가져오기 전 — DB 카탈로그 ${SNAP2}`]);
      // 이 가져오기의 변경 묶음이 가져오기 종류(import_*)로 저장됐다 — 표준 맞추기 진입 요약은 그때만 나온다(엑셀이 아니면 src ddl)
      const sa = await ok<{ import: { id: string; src: string; tables: number; cols: number } | null }>(
        await c.get(`/api/v1/areas/${M.b}/versions/${ver}/std-align?importId=${IMP1}`),
        '표준 맞추기 요약',
      );
      expect(sa.import && [sa.import.id, sa.import.src, sa.import.tables, sa.import.cols]).toEqual([IMP1, 'ddl', 3, 6]);
      // 이력(API)의 변경 묶음 id = 실행 응답의 changeBatchId
      const h = await ok<{ items: Array<{ id: string; changeBatchId: string | null }> }>(await c.get(`/api/v1/areas/${M.b}/model-imports`), '이력');
      expect(h.items.find((x) => x.id === IMP1)?.changeBatchId).toBe(CB1);
    });
    // 저장된 변경 묶음 종류 — std-align 요약은 import_dbcat · import_ddl 모두 src 'ddl'이라 가리지 못한다(std-align.service.ts:248).
    // change_batches.kind를 돌려주는 공개 API가 없어(std-align · model-imports · checkpoints 모두 kind 미노출) 실행 응답의 changeBatchId 한 행을 읽기 전용으로 본다(쓰기 없음).
    expect(await batchKind(CB1)).toBe('import_dbcat');
    // 화면 — 모델 화면의 보기 고르기에 ‘가져온 테이블 (DB 카탈로그 <판>) · 3’
    await openAs(page, accountAuth, 'tmod', `/model?area=${M.b}`);
    await expect(page.locator('#viewsel option', { hasText: VIEW })).toHaveText(`${VIEW} · 3`, { timeout: 30_000 });
  });

  test('[S-29][F-1665][F-1670] ⑦ 후보는 서버가 정함 — 같은 시스템 모든 영역 기준(다른 영역 · 결재 중 작업본에만 있는 이름도 뺌, 영역 이름 · id 없음), 상자는 서버 후보 응답을 씀', async ({ page, accountAuth }) => {
    const REV_NAME = `S29결재 ${RUN}`;
    // 서버 — 판(DDL)에는 REVW_M이 있으나 결재 중 영역 REV의 작업본에만 있는 이름이라 후보가 아니다. EMP_M · DEPT_M(영역 A · B) · ⑤에서 영역 B로 가져온 셋도 아니다
    const cand = await asApi(base(), 'tmod', async (c) => {
      const r = await c.get(`/api/v1/dbcat/snapshots/${SNAP2}/import-candidates`);
      const text = await r.text();
      expect(r.status(), text).toBe(200);
      for (const w of [M.a, M.b, REV, M.aName, M.bName, REV_NAME]) expect(text, `후보 응답에 영역 ${w} 없음`).not.toContain(w);
      const plan = await ok<{ tables: Array<{ key: string; verdict: string; why: string | null }> }>(
        await c.post(`/api/v1/dbcat/snapshots/${SNAP2}/import-preview`, { headers: await hdr(c), data: { areaId: M.a, tables: [`${SCH}.REVW_M`, `${SCH}.BIZ_T`] } }),
        '계획',
      );
      expect(plan.tables.map((t) => [t.key, t.verdict, t.why]).sort()).toEqual([
        [`${SCH}.BIZ_T`, 'add', null],
        [`${SCH}.REVW_M`, 'skip', `같은 물리명이 업무 영역 ‘${REV_NAME}’에 있습니다`],
      ]);
      return JSON.parse(text) as { snapshotId: string; items: Array<{ key: string; t: string; dup: string }> };
    });
    expect(cand.snapshotId).toBe(SNAP2);
    expect(cand.items.map((x) => x.key)).toEqual([`${SCH}.BIZ_T`]);
    // 화면 — 상자는 서버 후보 응답 그대로(요청 1번 이상 · 그 응답의 줄만)
    const calls: string[] = [];
    page.on('request', (r) => {
      if (new URL(r.url()).pathname === `/api/v1/dbcat/snapshots/${SNAP2}/import-candidates`) calls.push(r.url());
    });
    await openAs(page, accountAuth, 'tmod', MATCH());
    await boxReady(page);
    expect(calls.length, '서버 후보 요청').toBeGreaterThan(0);
    await expect(box(page).locator('h3')).toContainText('DB에만 있는 테이블 1개');
    const cells = (await rowsOf(page, '#dc-dbonly')).flat();
    expect(cells).toContain('BIZ_T');
    for (const t of ['REVW_M', 'CD_M', 'GRD_M', 'EMP_GRD_D', 'EMP_M', 'DEPT_M']) expect(cells, `상자에 ${t} 없음`).not.toContain(t);
    await expect(box(page).getByRole('checkbox', { name: 'REVW_M 고르기' })).toHaveCount(0);

    // 열람 범위가 다른 계정(F-1665) — tbiz(업무 담당자)는 ERP 카탈로그는 보지만(dbcat.view) 결재선 밖이라 REV의 결재 사본(확정 신청 문서)을 열지 못한다.
    // 먼저 사본 열람 거부를 확인(신청자 tmod는 200) → 그 계정의 브라우저가 받은 후보 응답과 후보 상자 양쪽에서 REVW_M 제외 · 영역 이름 · id 비노출
    await asApi(base(), 'tmod', async (c) => expect((await c.get(`/api/v1/approvals/${REV_DOC}`)).status(), '신청자 tmod는 결재 사본을 연다').toBe(200));
    await asApi(base(), 'tbiz', async (c) => expect(await errOf(await c.get(`/api/v1/approvals/${REV_DOC}`)), 'tbiz 결재 문서 열람 거부').toEqual([404, 'NOT_FOUND']));
    // 사본 열람 경로(approvals.controller.ts — approvals/:docId/snapshot/items)를 직접 — 신청자 200, 결재선 밖 tbiz 거부
    await asApi(base(), 'tmod', async (c) => {
      const r = await c.get(`/api/v1/approvals/${REV_DOC}/snapshot/items`);
      expect(r.status(), `신청자 tmod는 결재 사본 항목을 연다 ${await r.text()}`).toBe(200);
    });
    await asApi(base(), 'tbiz', async (c) => expect(await errOf(await c.get(`/api/v1/approvals/${REV_DOC}/snapshot/items`)), 'tbiz 결재 사본 열람 거부').toEqual([404, 'NOT_FOUND']));
    await asApi(base(), 'tbiz', async (c) => expect((await c.get(`/api/v1/dbcat/snapshots/${SNAP2}/tables`)).status(), 'tbiz 카탈로그 조회').toBe(200));
    const bizCand = page.waitForResponse((r) => r.request().method() === 'GET' && new URL(r.url()).pathname === `/api/v1/dbcat/snapshots/${SNAP2}/import-candidates`);
    await openAs(page, accountAuth, 'tbiz', MATCH());
    const br = await bizCand;
    const btext = await br.text();
    expect(br.status(), btext).toBe(200);
    for (const w of [M.a, M.b, REV, M.aName, M.bName, REV_NAME]) expect(btext, `tbiz 후보 응답에 영역 ${w} 없음`).not.toContain(w);
    const bj = JSON.parse(btext) as { snapshotId: string; items: Array<{ key: string }> };
    expect(bj.snapshotId).toBe(SNAP2);
    expect(bj.items.map((x) => x.key), 'tbiz 후보 — REVW_M 제외').toEqual([`${SCH}.BIZ_T`]);
    await boxReady(page);
    await expect(box(page).locator('h3')).toContainText('DB에만 있는 테이블 1개');
    const bcells = (await rowsOf(page, '#dc-dbonly')).flat();
    expect(bcells).toContain('BIZ_T');
    for (const t of ['REVW_M', 'CD_M', 'GRD_M', 'EMP_GRD_D', 'EMP_M', 'DEPT_M']) expect(bcells, `tbiz 상자에 ${t} 없음`).not.toContain(t);
    await expect(box(page).getByRole('checkbox', { name: 'REVW_M 고르기' })).toHaveCount(0);
    const boxText = (await box(page).textContent()) ?? '';
    for (const w of [M.a, M.b, REV, M.aName, M.bName, REV_NAME]) expect(boxText, `tbiz 상자에 영역 ${w} 없음`).not.toContain(w);
  });

  test('[S-29][BH-import-excel-075] ⑧ tmod — 가져오기 이력에서 묶음 취소 → 같은 테이블 다시 가져오기는 건너뜀 없이 다시 추가', async ({ page, accountAuth }) => {
    await openAs(page, accountAuth, 'tmod', `/import?area=${M.b}`);
    const row = page.locator('#dd-hist tbody tr', { hasText: `DB 카탈로그 ${SNAP2}` });
    await expect(row).toHaveCount(1, { timeout: 20_000 });
    await expect(row).toContainText('적용');
    const btn = row.getByRole('button', { name: '가져오기 취소' });
    await btn.click();
    await expect(row.getByRole('button', { name: '취소 확인' })).toBeVisible({ timeout: 20_000 });
    const [res] = await Promise.all([
      page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === `/api/v1/model-imports/${IMP1}/undo`),
      row.getByRole('button', { name: '취소 확인' }).click(),
    ]);
    expect(res.status()).toBe(200);
    await expect(toastWith(page, '가져오기를 취소했습니다 — 가져오기 전 상태로 돌렸습니다')).toBeVisible();
    await expect(row).toContainText('취소됨');
    // 다시 가져오기 — 지운 테이블은 ‘건너뜀’이 아니라 다시 추가
    await gotoIdle(page, MATCH());
    await boxReady(page);
    await expect(box(page).locator('h3')).toContainText('DB에만 있는 테이블 4개');
    await planInPanel(page, ['CD_M', 'GRD_M', 'EMP_GRD_D'], M.b, /^3추가0건너뜀0뺌1관계/);
    await runImport(page);
    await expect(page.locator('#im-done-t')).toHaveText(`가져왔습니다 — ${M.bName} v1 작업 중`, { timeout: 30_000 });
    await asApi(base(), 'tmod', async (c) => {
      const h = await ok<{ items: Array<{ id: string; kind: string; status: string }> }>(await c.get(`/api/v1/areas/${M.b}/model-imports`), '이력');
      const d = h.items.filter((x) => x.kind === 'dbcat');
      expect(d).toHaveLength(2);
      expect(d.find((x) => x.id === IMP1)!.status).toBe('undone');
      expect(d.find((x) => x.id !== IMP1)!.status).toBe('applied');
    });
  });

  test('[S-29][BH-db-catalog-068] ⑨ tbiz(업무 담당자 — 할당 영역 인사관리) — 담당 시스템 ERP 안이면 할당 밖 영역 A에도 가져옴', async ({ page, accountAuth }) => {
    await openAs(page, accountAuth, 'tbiz', MATCH());
    await boxReady(page);
    await expect(box(page).locator('h3')).toContainText('DB에만 있는 테이블 1개');
    await planInPanel(page, ['BIZ_T'], M.a, /^1추가0건너뜀0뺌0관계/);
    await runImport(page);
    await expect(page.locator('#im-done-t')).toHaveText(`가져왔습니다 — ${M.aName} v2 작업 중`, { timeout: 30_000 });
    const ev = (await audit(base(), M.aName)).filter((e) => e.act === 'DB 카탈로그에서 모델로 가져오기');
    expect(ev.map((e) => e.actor.id)).toEqual(['tbiz']);
  });

  test('[S-29] ⑩ 스키마가 다른 같은 이름 테이블은 앞 스키마 하나만 가져옴(검증 원천 ERP · ERPB) — 뒤 스키마 행은 흐림 + 이유, 화면 실행 → 앞 스키마 컬럼만', async ({ page, accountAuth }) => {
    const { src, snap } = await asApi(base(), 'tadm', async (adm) => {
      const s = await mkSource(adm, SYS, [SCH, 'ERPB'], '검증');
      return { src: s, snap: await saveFiles(adm, s, [{ name: 'two.sql', text: ['CREATE TABLE ERP.SAME_T (A VARCHAR2(10) PRIMARY KEY);', 'CREATE TABLE ERPB.SAME_T (A VARCHAR2(10) PRIMARY KEY, B NUMBER(3));', ''].join('\n') }]) };
    });
    expect(src).toBe(`SRC-${SYS}-QA`);
    await asApi(base(), 'tmod', async (c) => {
      const plan = await ok<{ tables: Array<{ s: string; t: string; verdict: string; why: string | null }>; counts: { add: number; skip: number; out: number } }>(
        await c.post(`/api/v1/dbcat/snapshots/${snap}/import-preview`, { headers: await hdr(c), data: { areaId: M.b, tables: ['ERP.SAME_T', 'ERPB.SAME_T'] } }),
        '계획',
      );
      expect(plan.tables.filter((x) => x.verdict === 'add').map((x) => `${x.s}.${x.t}`)).toEqual(['ERP.SAME_T']);
      expect(plan.counts.add).toBe(1);
      expect(plan.counts.skip + plan.counts.out).toBe(1);
    });
    // 화면 — 상자에서 뒤 스키마(ERPB) 행은 흐리고 이유, 앞 스키마(ERP) 행만 고를 수 있다
    await openAs(page, accountAuth, 'tmod', MATCH(SYS, `&src=${src}`));
    await boxReady(page);
    await expect(page.locator('#dc-snap')).toHaveValue(snap);
    await expect(box(page).locator('h3')).toContainText('DB에만 있는 테이블 1개');
    const DUP = `같은 이름이 앞 스키마 ${SCH}에 있어 그 테이블만 가져옵니다`;
    const later = box(page).locator('[data-imk="ERPB.SAME_T"]');
    await expect(later).toBeDisabled();
    await expect(later).toHaveAttribute('title', DUP);
    await expect(box(page).locator('tr.dc-dup')).toHaveCount(1);
    await expect(box(page).locator('tr.dc-dup')).toContainText(`ERPB.SAME_T ${DUP}`);
    await box(page).locator('[data-imk="ERP.SAME_T"]').check();
    await expect(page.locator('#dc-imp')).toHaveText('모델로 가져오기 (1)');
    await page.locator('#dc-imp').click();
    await expect(panel(page)).toHaveClass(/open/);
    await expect(page.locator('#im-area option').nth(1)).toBeAttached();
    await page.locator('#im-area').selectOption(M.b);
    await expect(page.locator('#im-counts')).toHaveText(/^1추가0건너뜀0뺌0관계/, { timeout: 20_000 });
    expect((await rowsOf(page, '#im-rows')).map((r) => [r[0], r[2], r[3]])).toEqual([['SAME_T', '1', '추가']]);
    await runImport(page);
    await expect(page.locator('#im-done-t')).toHaveText(`가져왔습니다 — ${M.bName} v1 작업 중`, { timeout: 30_000 });
    // 작업 모델(서버 문서)에는 앞 스키마(ERP) SAME_T의 컬럼 A만 — 뒤 스키마의 B는 없다
    expect((await readModel(M.b)).ents.filter((e) => e.phys === 'SAME_T').map((e) => e.cols)).toEqual([['A']]);
  });

  test('[S-29][BH-db-catalog-070][BH-db-catalog-071][BH-db-catalog-072][MS-db-catalog-13][MS-db-catalog-14] ⑪ 보관 — tadm · taud는 영구 삭제한 시스템의 판 · 테이블을 읽기 전용으로, tmod는 안내 · archive API 403', async ({ page, accountAuth }) => {
    // Admin · 감리 둘 다 — 시스템 화면의 [삭제한 시스템 보관]으로 들어가 영구 삭제한 시스템의 판을 열고 테이블 상세는 읽기 전용
    for (const id of ['tadm', 'taud']) {
      await openAs(page, accountAuth, id, `/db-catalog?system=${SYS}`);
      await page.locator('#dc-arch').click();
      await expect(page.locator('h1'), id).toHaveText('DB 카탈로그 보관');
      await expect(page.locator('#dc-sys')).toHaveText('삭제한 시스템 보관 · 읽기 전용');
      await expect(page.locator('#dc-src option', { hasText: `${OLD_NAME}(${OLD})` })).toHaveCount(1);
      await page.locator('#dc-src').selectOption(OLD_SRC);
      await expect(page.locator('#dc-archw')).toContainText(`영구 삭제한 시스템 ‘${OLD_NAME}’(${OLD})의 카탈로그입니다`);
      await expect(page.locator('#dc-srcmgr')).toHaveCount(0);
      expect((await rowsOf(page, 'table.dc-hist')).map((r) => r[0]), id).toEqual([OLD_SNAP]);
      await page.locator(`[data-view="${OLD_SNAP}"]`).click();
      // 상세 요청(보관 판 테이블)이 200이고, 컬럼 표에 CD 셀이 실제로 보여야 한다 — 패널 제목 CD_M의 글자로 대신하지 않는다(C3 계약 §7)
      // 목록 경로(/tables)와 섞이지 않게 pathname을 상세 경로와 정확히 비교(F-1680)
      const detail = page.waitForResponse((r) => r.request().method() === 'GET' && new URL(r.url()).pathname === `/api/v1/dbcat/archive/snapshots/${OLD_SNAP}/table`);
      await page.locator('tr[data-t]').filter({ hasText: 'CD_M' }).first().click();
      expect((await detail).status(), `${id} 보관 테이블 상세`).toBe(200);
      await expect(panel(page)).toHaveClass(/open/);
      const colCells = panel(page).locator('table.dc-cols tbody tr td:nth-child(2)');
      await expect(colCells.filter({ hasText: /^CD(\s+PK)?$/ }), id).toHaveCount(1);
      await expect(colCells.filter({ hasText: /^CD(\s+PK)?$/ }).first(), id).toBeVisible();
      await expect(panel(page).getByRole('button', { name: /고치기|지우기|삭제|저장/ }), id).toHaveCount(0);
      await expect(panel(page).locator('input:not([type=hidden]):not([disabled]), textarea:not([disabled]), select:not([disabled])'), id).toHaveCount(0);
    }
    // 모델러는 보관 진입 단추가 없고, 주소로 열어도 안내
    await openAs(page, accountAuth, 'tmod', `/db-catalog?system=${SYS}`);
    await expect(page.locator('#dc-msum, #dc-pane').first()).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('#dc-arch')).toHaveCount(0);
    await gotoIdle(page, '/db-catalog?archive=1');
    await expect(page.locator('#dc-gate .et')).toHaveText('삭제한 시스템의 카탈로그 보관은 Admin · 감리만 봅니다');
    await expect(page.locator('#dc-src')).toHaveCount(0);
    await asApi(base(), 'tmod', async (c) => expect(await errOf(await c.get('/api/v1/dbcat/archive/sources'))).toEqual([403, 'DBCAT_ARCHIVE_FORBIDDEN']));
  });

  test('[S-29] ⑫ 가져오기 이력 표의 종류 — DB 카탈로그 가져오기는 ‘모델 엑셀’이 아님(목업 import.html KIND ddl = ‘DDL’)', async ({ page, accountAuth }) => {
    await openAs(page, accountAuth, 'tmod', `/import?area=${M.b}`);
    const rows = page.locator('#dd-hist tbody tr', { hasText: `DB 카탈로그 ${SNAP2}` });
    await expect(rows).toHaveCount(2, { timeout: 20_000 });
    for (const t of await rows.locator('td:nth-child(2)').allTextContents()) expect(t.trim()).toBe('DDL');
  });
});
