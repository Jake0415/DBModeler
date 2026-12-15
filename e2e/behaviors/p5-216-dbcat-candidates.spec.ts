// DB 카탈로그 ‘DB에만 있는 테이블’ 후보 = 서버 dbcatListImportCandidates(T-P5-216 · F-1665 FE 몫) — 계약 12-c3-contract §3-1.
// - 실제 API · 실제 DB · 실제 collab. 자료는 API로만 만든다(DB 직접 insert 금지): 영역 두 개(작업 중 · 결재 중)의 작업본에 엔터티 → CSV 판 저장.
// - 단언: 같은 시스템 다른 영역(결재 중 작업본 포함)에 있는 물리명은 판에 있어도 상자에 없고, 같은 이름 뒤 스키마는 서버 이유로 흐린 줄.
//   화면은 후보를 서버 operation 한 번으로 받는다(판 테이블 목록 · 작업본 기준 비교로 다시 계산하지 않음).
// - 사용 중지 영역은 API로 만들 수 없어(영역 사용 중지 operation 없음) 여기서 만들지 않는다 — 서버 판정은 T-P5-214 통합 시험, 화면 그리기는 단위 시험.
import { randomUUID } from 'node:crypto';
import type { APIRequestContext, Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { mkArea, startFixedCollab, submitArea } from '../fixtures/area-admin-data';
import { acct, apiLogin, expect, gotoIdle, ok } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { stopCollab, type CollabHandle } from '../scenarios/collab-server';
import { collabEnvProblem } from '../scenarios/support';
import { ENT_A1, putEntities } from './p5-206-db-catalog-c2-data';

resetScenarioBeforeAll();
test.describe.configure({ mode: 'serial', timeout: 180_000 });

const SYS = 'ERP';
const SCH = 'ERP';
const SCH2 = 'ERP_H'; // 뒤 스키마 — 같은 이름은 앞 스키마(ERP)만 후보
const RUN = randomUUID().slice(0, 6).toUpperCase();
const base = () => test.info().project.use.baseURL!;
const DUP = `같은 이름이 앞 스키마 ${SCH}에 있어 그 테이블만 가져옵니다`;
let collab: CollabHandle | null = null;
let SNAP = '';
let LIVE_AREA = '';
let REV_AREA = '';

const T = (s: string, n: string, ty: string, cm: string) => `${s},${n},${ty},${cm},1`;
const C = (s: string, t: string, id: number, c: string, cm: string) => `${s},${t},${id},${c},VARCHAR2,20,B,,,N,${cm}`;
const FILES = (): { name: string; text: string }[] => [
  {
    name: 'tables.csv',
    text: ['SCHEMA_NAME,TABLE_NAME,TABLE_TYPE,COMMENTS,NUM_ROWS', T(SCH, 'LIVE_T', 'TABLE', '작업 중 영역'), T(SCH, 'REVW_T', 'TABLE', '결재 중 영역'), T(SCH, 'NEW_T', 'TABLE', '새 테이블'), T(SCH2, 'NEW_T', 'TABLE', '이력'), T(SCH, 'V_T', 'VIEW', '뷰'), ''].join('\n'),
  },
  {
    name: 'columns.csv',
    text: [
      'SCHEMA_NAME,TABLE_NAME,COLUMN_ID,COLUMN_NAME,DATA_TYPE,DATA_LENGTH,CHAR_USED,DATA_PRECISION,DATA_SCALE,NULLABLE,COMMENTS',
      C(SCH, 'LIVE_T', 1, 'ID', 'ID'),
      C(SCH, 'REVW_T', 1, 'ID', 'ID'),
      C(SCH, 'NEW_T', 1, 'ID', 'ID'),
      C(SCH, 'NEW_T', 2, 'NM', '이름'),
      C(SCH2, 'NEW_T', 1, 'ID', 'ID'),
      C(SCH, 'V_T', 1, 'ID', 'ID'),
      '',
    ].join('\n'),
  },
  {
    name: 'constraints.csv',
    text: ['SCHEMA_NAME,TABLE_NAME,CONSTRAINT_NAME,CONSTRAINT_TYPE,COLUMN_NAME,POSITION,R_TABLE_NAME,R_COLUMN_NAME,DELETE_RULE', `${SCH},NEW_T,PK_NEW_T,P,ID,1,,,`, ''].join('\n'),
  },
];

const hdr = async (c: APIRequestContext) => ({ 'idempotency-key': randomUUID(), 'x-neodb-actor': (await ok<{ id: string }>(await c.get('/api/v1/auth/me'), '나')).id });
async function saveSnap(adm: APIRequestContext): Promise<string> {
  const s = await ok<{ id: string }>(await adm.post(`/api/v1/systems/${SYS}/dbcat/sources`, { headers: await hdr(adm), data: { env: '운영', schemas: [SCH, SCH2] } }), '원천 만들기');
  const fd = new FormData();
  for (const f of FILES()) fd.append('files', new Blob([Buffer.from(f.text, 'utf8')], { type: 'text/plain' }), f.name);
  let pv = await ok<{ id: string; fingerprint: string; status: string }>(await adm.post(`/api/v1/dbcat/sources/${s.id}/previews`, { headers: await hdr(adm), multipart: fd }), '미리보기');
  for (let i = 0; pv.status === 'reading' && i < 50; i++) {
    await new Promise((r) => setTimeout(r, 200));
    pv = await ok(await adm.get(`/api/v1/dbcat/previews/${pv.id}`), '미리보기 상태');
  }
  const saved = await ok<{ snapshot: { id: string } }>(await adm.post(`/api/v1/dbcat/sources/${s.id}/snapshots`, { headers: await hdr(adm), data: { previewId: pv.id, fingerprint: pv.fingerprint } }), '판 저장');
  return saved.snapshot.id;
}
async function editVer(c: APIRequestContext, area: string): Promise<number> {
  return (await ok<{ items: Array<{ ver: number; state: string }> }>(await c.get(`/api/v1/areas/${area}/versions`), '버전')).items.find((x) => x.state === 'edit')!.ver;
}
async function ensureSystem(adm: APIRequestContext) {
  if ((await adm.get(`/api/v1/systems/${SYS}`)).ok()) return;
  const r = await adm.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code: SYS, name: '통합ERP', dbms: 'Oracle', dbmsVersion: '19c', schema: SCH } });
  expect(r.status(), `시스템 ${SYS} — ${await r.text()}`).toBe(201);
}

test.beforeAll('준비 — collab · 작업 중 영역(LIVE_T) · 결재 중 영역(REVW_T) · 두 스키마 CSV 판', async () => {
  test.setTimeout(400_000);
  const problem = collabEnvProblem();
  expect(problem, problem ?? '').toBeNull();
  collab = await startFixedCollab();
  const adm = await apiLogin(base(), 'tadm');
  const mod = await apiLogin(base(), 'tmod');
  try {
    await ensureSystem(adm);
    const sid = (await mod.storageState()).cookies.find((c) => c.name === 'neodb_sid')!.value;
    const ent = ENT_A1[1]!;
    LIVE_AREA = await mkArea(adm, SYS, { name: `후보작업 ${RUN}` });
    await putEntities(collab.url, sid, LIVE_AREA, await editVer(mod, LIVE_AREA), [{ ...ent, phys: 'LIVE_T', name: '작업중시험' }]);
    REV_AREA = await mkArea(adm, SYS, { name: `후보결재 ${RUN}` });
    await putEntities(collab.url, sid, REV_AREA, await editVer(mod, REV_AREA), [{ ...ent, phys: 'REVW_T', name: '결재시험' }]);
    await submitArea(mod, REV_AREA, `후보 결재 중 ${RUN}`);
    SNAP = await saveSnap(adm);
  } finally {
    await adm.dispose();
    await mod.dispose();
  }
});
test.afterAll('collab 끄기', async () => {
  const h = collab;
  collab = null;
  await stopCollab(h);
});

const rowsOf = (p: Page, sel: string) => p.locator(`${sel} tbody tr`).evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.textContent ?? '').trim())));

test.describe('DB에만 있는 테이블 후보 = 서버 응답(F-1665)', () => {
  test('[BH-db-catalog-063] 다른 영역(작업 중 · 결재 중 작업본)에 있는 테이블은 후보에서 빠지고, 같은 이름 뒤 스키마는 서버 이유로 흐린 줄 — 화면은 후보 operation 하나만 부른다', async ({ page, accountAuth: auth }) => {
    // 서버 후보(같은 시스템 모든 영역 기준) — 결재 중 영역의 작업본 REVW_T도 뺀다, 영역 이름 · id는 응답에 없다
    const mod = await apiLogin(base(), 'tmod');
    let api: { snapshotId: string; items: Array<{ key: string; dup: string }> };
    try {
      api = await ok(await mod.get(`/api/v1/dbcat/snapshots/${SNAP}/import-candidates`), '후보');
    } finally {
      await mod.dispose();
    }
    expect(api.snapshotId).toBe(SNAP);
    expect(api.items.map((x) => [x.key, x.dup])).toEqual([
      [`${SCH}.NEW_T`, ''],
      [`${SCH2}.NEW_T`, DUP],
    ]);
    expect(JSON.stringify(api)).not.toContain(REV_AREA);
    expect(JSON.stringify(api)).not.toContain(`후보결재 ${RUN}`);

    const reqs: string[] = [];
    page.on('request', (r) => {
      if (r.url().includes('/api/v1/dbcat/snapshots/')) reqs.push(new URL(r.url()).pathname + new URL(r.url()).search);
    });
    await page.context().clearCookies();
    await auth.login(acct('tmod'));
    await page.waitForURL((u) => !u.pathname.startsWith('/login'));
    await gotoIdle(page, `/db-catalog?system=${SYS}&tab=match`);
    await expect(page.locator('#dc-msum')).toBeVisible({ timeout: 20_000 });
    const box = page.locator('#dc-dbonly');
    await expect(box).toBeVisible({ timeout: 20_000 });
    await expect(box.locator('h3')).toContainText('DB에만 있는 테이블 1개');
    expect((await rowsOf(page, '#dc-dbonly')).map((r) => r.slice(1))).toEqual([
      [`${SCH}.NEW_T`, '새 테이블', '2'],
      [`${SCH2}.NEW_T ${DUP}`, '이력', '1'],
    ]);
    const boxes = box.locator('input[type=checkbox]');
    await expect(boxes).toHaveCount(2);
    await expect(boxes.nth(0)).toBeEnabled();
    await expect(boxes.nth(1)).toBeDisabled();
    await expect(boxes.nth(1)).toHaveAttribute('title', DUP);
    await expect(box).not.toContainText('LIVE_T');
    await expect(box).not.toContainText('REVW_T');
    await expect(box).not.toContainText(`후보결재 ${RUN}`);
    // 후보는 서버 operation으로 — 판 테이블 목록 전부 · 작업본 기준 비교를 받아 화면에서 계산하지 않는다
    expect(reqs.filter((x) => x.endsWith('/import-candidates'))).toEqual([`/api/v1/dbcat/snapshots/${SNAP}/import-candidates`]);
    expect(reqs.some((x) => x.includes('/tables'))).toBe(false);
    expect(reqs.some((x) => x.includes('/match') && x.includes('basis=work'))).toBe(false);
    // 결재 중 영역의 테이블은 고를 수 없으니 미리보기로도 ‘건너뜀’(서버 판정 — 같은 기준)
    const m2 = await apiLogin(base(), 'tmod');
    try {
      const pv = await m2.post(`/api/v1/dbcat/snapshots/${SNAP}/import-preview`, { headers: await hdr(m2), data: { areaId: LIVE_AREA, tables: [`${SCH}.REVW_T`, `${SCH}.NEW_T`] } });
      const plan = (await pv.json()) as { tables: Array<{ t: string; verdict: string }> };
      expect(pv.status(), JSON.stringify(plan)).toBe(200);
      expect(Object.fromEntries(plan.tables.map((x) => [x.t, x.verdict]))).toEqual({ REVW_T: 'skip', NEW_T: 'add' });
    } finally {
      await m2.dispose();
    }
  });
});
