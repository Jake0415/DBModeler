// DB 카탈로그 연결 화면(T-P5-207) — 시스템 홈 ‘DB 카탈로그’ 버튼 · 요약 칸, ddl ‘DBMS 비교’ 패널(PN-37) · 출력 전 점검 띠 · 패널, 산출물 카탈로그 카드 2종.
// 기대 = 목업 system.html · ddl.html · outputs.html + docs/impl/trace/behaviors/{system,ddl,outputs}.json 문장.
// - 실제 API · 실제 DB · 실제 collab. 자료는 화면 · API로만 만든다(DB 직접 insert 금지) — 모델 · 판은 T-P5-206 자료(p5-206-db-catalog-c2-data.ts)를 그대로 쓴다.
// - 숫자(일치율 · 준수율 · 건수)는 서버 계산(dbcatGetSystemSummary · dbcatGetAreaSummary · dbcatListOutputs)과 화면이 같은지로 확인한다.
// - BH-settings-154(verify unit)는 단위 시험(apps/web/test/p5-207-catalog-links.test.ts)이 맡는다.
import { randomUUID } from 'node:crypto';
import type { APIRequestContext, Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { mkArea, startFixedCollab } from '../fixtures/area-admin-data';
import { acct, apiLogin, expect, gotoIdle, ok, toastWith } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { stopCollab, type CollabHandle } from '../scenarios/collab-server';
import { collabEnvProblem } from '../scenarios/support';
import { C2_FILES, SCH, buildModel, putEntities, type C2Model } from './p5-206-db-catalog-c2-data';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial', timeout: 180_000 });
resetScenarioBeforeAll();

const SYS = 'ERP';
const SYS_NAME = '통합ERP';
const EMPTY = 'HRS'; // 원천 · 판이 없는 시스템
const EMPTY_NAME = '인사급여';
const RUN = randomUUID().slice(0, 6).toUpperCase();
const base = () => test.info().project.use.baseURL!;
type Login = { login: (a: ReturnType<typeof acct>) => Promise<unknown> };
let collab: CollabHandle | null = null;
let M: C2Model;
let SRC = '';
let SNAP = '';
let EMPTY_AREA = '';
let CLEAN = ''; // 영역 C(확정본 없음) — 표준 준수(s=ok) 컬럼 8개 · 판에 없는 테이블: 점검 문제 없음(초록) · 비교 ‘모델에만’ 8건(앞 6행 + 외 n건)
const CLEAN_COLS = ['ITEM_CD', 'ITEM_NM', 'ITEM_DESC', 'UNIT_PRC', 'ITEM_SPEC', 'ITEM_GRP', 'MAKER_NM', 'SORT_SEQ']; // 시스템 컬럼(등록 · 수정 일시 등 — 비교 제외 규칙)은 쓰지 않는다

const pct = (r: number | null | undefined) => (r == null ? '—' : `${Number(r).toFixed(1)}%`);
const kstDay = (iso: string) => new Date(new Date(iso).getTime() + 9 * 3600_000).toISOString().slice(0, 10);
async function meId(c: APIRequestContext): Promise<string> {
  return (await ok<{ id: string }>(await c.get('/api/v1/auth/me'), '나')).id;
}
async function mkSystem(adm: APIRequestContext, code: string, name: string) {
  if ((await adm.get(`/api/v1/systems/${code}`)).ok()) return;
  const r = await adm.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code, name, dbms: 'Oracle', dbmsVersion: '19c', schema: code } });
  expect(r.status(), `시스템 ${code} — ${await r.text()}`).toBe(201);
}
async function mkSource(adm: APIRequestContext, code: string, schemas: string[]): Promise<string> {
  const actor = await meId(adm);
  return (await ok<{ id: string }>(await adm.post(`/api/v1/systems/${code}/dbcat/sources`, { headers: { 'idempotency-key': randomUUID(), 'x-neodb-actor': actor }, data: { env: '운영', schemas } }), '원천 만들기')).id;
}
/** 원천(운영 · ERP)과 판 하나(CSV) — T-P5-206과 같은 방식 */
async function buildSnap(adm: APIRequestContext): Promise<{ src: string; snap: string }> {
  const actor = await meId(adm);
  const src = await mkSource(adm, SYS, [SCH]);
  const fd = new FormData();
  for (const f of C2_FILES()) fd.append('files', new Blob([Buffer.from(f.text, 'utf8')], { type: 'text/csv' }), f.name);
  let pv = await ok<{ id: string; fingerprint: string; status: string }>(await adm.post(`/api/v1/dbcat/sources/${src}/previews`, { headers: { 'idempotency-key': randomUUID(), 'x-neodb-actor': actor }, multipart: fd }), '미리보기');
  for (let i = 0; pv.status === 'reading' && i < 50; i++) {
    await new Promise((r) => setTimeout(r, 200));
    pv = await ok(await adm.get(`/api/v1/dbcat/previews/${pv.id}`), '미리보기 상태');
  }
  const saved = await ok<{ snapshot: { id: string } }>(await adm.post(`/api/v1/dbcat/sources/${src}/snapshots`, { headers: { 'idempotency-key': randomUUID(), 'x-neodb-actor': actor }, data: { previewId: pv.id, fingerprint: pv.fingerprint } }), '판 저장');
  return { src, snap: saved.snapshot.id };
}

test.beforeAll('준비 — collab · ERP 영역 A(v1 확정 · v2 작업) · B(확정본 없음 · 예약어 컬럼 = 차단) · 원천 · 판 · 판 없는 시스템 HRS', async () => {
  test.setTimeout(300_000);
  const problem = collabEnvProblem();
  expect(problem, problem ?? '').toBeNull();
  collab = await startFixedCollab();
  const adm = await apiLogin(base(), 'tadm');
  const mod = await apiLogin(base(), 'tmod');
  try {
    await mkSystem(adm, SYS, SYS_NAME);
    const sid = (await mod.storageState()).cookies.find((c) => c.name === 'neodb_sid')!.value;
    M = await buildModel(base(), collab.url, adm, mod, sid, SYS, RUN);
    // 영역 B 작업본에 예약어 컬럼(ORDER) — 출력 전 점검 ‘차단’ 사례(BH-ddl-018 빨강)
    const vers = await ok<{ items: Array<{ ver: number; state: string }> }>(await mod.get(`/api/v1/areas/${M.b}/versions`), 'B 버전');
    await putEntities(collab.url, sid, M.b, vers.items.find((x) => x.state === 'edit')!.ver, [
      { phys: 'ORD_X', name: '주문시험', attrs: [{ name: '주문순서', phys: 'ORDER', type: 'V', len: 10, scale: null, pk: true, nn: true, dom: null, desc: '예약어 컬럼 시험', s: 'ex', exReason: '차단 시험' }] },
    ]);
    // 영역 C — 차단 · 경고가 없는 자료(BH-ddl-019 초록)이자 차이 7건 이상 자료(BH-ddl-029 외 n건)
    CLEAN = await mkArea(adm, SYS, { name: `C2다수 ${RUN}` });
    const cv = await ok<{ items: Array<{ ver: number; state: string }> }>(await mod.get(`/api/v1/areas/${CLEAN}/versions`), 'C 버전');
    await putEntities(collab.url, sid, CLEAN, cv.items.find((x) => x.state === 'edit')!.ver, [
      {
        phys: 'ITEM_M',
        name: '품목',
        attrs: CLEAN_COLS.map((phys, i) => ({ name: `품목칸${i + 1}`, phys, type: 'V', len: 20, scale: null, pk: i === 0, nn: i === 0, dom: null, desc: `품목칸${i + 1} 시험 속성 설명`, s: 'ok' })),
      },
    ]);
    ({ src: SRC, snap: SNAP } = await buildSnap(adm));
    await mkSystem(adm, EMPTY, EMPTY_NAME);
    EMPTY_AREA = await mkArea(adm, EMPTY, { name: `빈영역 ${RUN}` });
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

async function open(page: Page, auth: Login, id: string, url: string) {
  await page.context().clearCookies();
  await auth.login(acct(id));
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await gotoIdle(page, url);
}
async function apiAs<T>(id: string, path: string): Promise<T> {
  const c = await apiLogin(base(), id);
  try {
    return await ok<T>(await c.get(path), path);
  } finally {
    await c.dispose();
  }
}
const hrefOf = async (p: Page, sel: string) => p.locator(sel).getAttribute('href');

// ───────────── 시스템 홈 ─────────────
test('[BH-system-074] [DB 카탈로그] — dbcat.view 있으면 보이고 누르면 db-catalog?system=<지금 시스템>, 없으면(역할 없음 tview) 버튼이 없음', async ({ page, accountAuth }) => {
  await open(page, accountAuth, 'tmod', `/system?system=${SYS}`);
  const b = page.locator('#sys-cat');
  await expect(b).toHaveText('DB 카탈로그');
  await b.click();
  await page.waitForURL((u) => u.pathname === '/db-catalog');
  expect(new URL(page.url()).searchParams.get('system')).toBe(SYS);
  await open(page, accountAuth, 'tview', `/system?system=${SYS}`);
  await expect(page.locator('#sys-name')).toHaveText(SYS_NAME);
  await expect(page.locator('#sys-cat')).toHaveCount(0);
});

test('[BH-system-075] 요약 ‘DB 카탈로그’ 칸 — 일치율(확정본) · DB 준수(전체 사전) · <환경> 판 <일자> + [비교] · [준수](원천 · 판), 14일 안이면 ‘지남’ 없음', async ({ page, accountAuth }) => {
  const S = await apiAs<{ snapshot: { id: string; collectedAt: string }; match: { rate: number | null }; conform: { rate: number | null }; stale: boolean; days: number }>('tmod', `/api/v1/systems/${SYS}/dbcat/summary`);
  expect(S.snapshot.id).toBe(SNAP);
  expect(S.stale).toBe(false);
  await open(page, accountAuth, 'tmod', `/system?system=${SYS}`);
  await expect(page.locator('#k-cat-t')).toHaveText('DB 카탈로그');
  const dd = page.locator('#k-cat');
  await expect(dd).toContainText(`일치율 ${pct(S.match.rate)} · DB 준수(전체 사전) ${pct(S.conform.rate)} · 운영 판 ${kstDay(S.snapshot.collectedAt)}`);
  await expect(dd).not.toContainText('일 지남');
  const q = `system=${SYS}&src=${SRC}&snap=${SNAP}`;
  await expect(dd.getByRole('link', { name: '비교' })).toHaveAttribute('href', `/db-catalog?${q}&tab=match`);
  await expect(dd.getByRole('link', { name: '준수' })).toHaveAttribute('href', `/db-catalog?${q}&tab=conform`);
  await dd.getByRole('link', { name: '준수' }).click();
  await page.waitForURL((u) => u.pathname === '/db-catalog' && u.searchParams.get('tab') === 'conform');
});

test('[BH-system-075] 원천 없음 ‘수집 원천 없음’ → 원천만 있음 ‘수집 없음 · DB 카탈로그에서 시작’, 볼 권한 없으면 칸을 숨김', async ({ page, accountAuth }) => {
  await open(page, accountAuth, 'tadm', `/system?system=${EMPTY}`);
  await expect(page.locator('#k-cat')).toHaveText('수집 원천 없음');
  const adm = await apiLogin(base(), 'tadm');
  let src = '';
  try {
    src = await mkSource(adm, EMPTY, [EMPTY]);
  } finally {
    await adm.dispose();
  }
  await gotoIdle(page, `/system?system=${EMPTY}`);
  await expect(page.locator('#k-cat')).toHaveText('수집 없음 · DB 카탈로그에서 시작');
  await expect(page.locator('#k-cat').getByRole('link', { name: 'DB 카탈로그에서 시작' })).toHaveAttribute('href', `/db-catalog?system=${EMPTY}&src=${src}`);
  await open(page, accountAuth, 'tview', `/system?system=${SYS}`);
  await expect(page.locator('#sys-name')).toHaveText(SYS_NAME);
  await expect(page.locator('#k-cat')).toHaveCount(0);
  await expect(page.locator('#k-cat-t')).toHaveCount(0);
});

// ───────────── ddl 출력 전 점검 ─────────────
type Finding = { lvl: 'block' | 'warn'; msg: string; entityId?: string | null; attrId?: string | null; fix?: string | null };
type DdlResp = { basis: { kind: string; docId?: string | null }; gate: { block: Finding[]; warn: Finding[]; counts: { tables: number; relations: number } } };
/** 화면이 부르는 미리보기(outputsGetDdl) 응답 — 그 영역 · 그 프리셋의 서버 판정을 기다려 받는다(이전 옵션의 결과로 단언하지 않게) */
async function ddlResp(page: Page, area: string, preset: 'create' | 'alter', act: () => Promise<unknown>): Promise<DdlResp> {
  const [r] = await Promise.all([
    page.waitForResponse((x) => {
      const u = new URL(x.url());
      return x.request().method() === 'GET' && u.pathname === `/api/v1/areas/${area}/ddl` && u.searchParams.get('preset') === preset;
    }),
    act(),
  ]);
  expect(r.status(), `미리보기 ${area} · ${preset}`).toBe(200);
  return (await r.json()) as DdlResp;
}
const BANNER = {
  danger: '차단 항목(물리명·타입 누락 · 이름 중복 · 이름 변경 순서 등)이 있어 내려받기가 막힙니다 — 오른쪽 점검 행의 [모델에서 열기] · [표준 맞추기]로 고치세요.',
  warning: '표준 위반은 경고로 남고 예외 사유와 함께 출력합니다.',
  success: '문제 없음.',
} as const;
/** 띠 · 패널 = 서버 판정 — 색 · 띠 문구(정한 분기), 요약 ‘N테이블 · N관계 · N차단 · N경고’, 표 행마다 구분 배지 · 항목 글 · 고칠 곳 링크(모델에서 열기 · 표준 맞추기) */
async function gateIs(page: Page, area: string, d: DdlResp, tone: keyof typeof BANNER) {
  const g = d.gate;
  const b = g.block.length;
  const w = g.warn.length;
  await expect(page.locator('#gb-text b')).toHaveText(`출력 전 점검: 차단 ${b} · 경고 ${w}.`);
  await expect(page.locator('#gb-banner')).toHaveClass(new RegExp(`\\b${tone}\\b`));
  await expect(page.locator('#gb-text')).toContainText(BANNER[tone]);
  const pn = page.locator('#pn-gateb');
  await expect(pn.locator('#gb-body .mline')).toHaveText(`${g.counts.tables}테이블${g.counts.relations}관계${b}차단${w}경고`);
  const rows = pn.locator('#gb-body tbody tr');
  const all = [...g.block, ...g.warn];
  if (!all.length) await expect(rows).toHaveText(['문제 없음']);
  else {
    await expect(rows).toHaveCount(all.length);
    const snap = d.basis.kind !== 'work' && d.basis.docId ? `&snap=${encodeURIComponent(d.basis.docId)}` : '';
    for (const [i, f] of all.entries()) {
      const row = rows.nth(i);
      await expect(row.locator('td').nth(0)).toHaveText(f.lvl === 'block' ? '차단' : '경고');
      await expect(row.locator('td .badge')).toHaveClass(f.lvl === 'block' ? /\bb-danger\b/ : /\bb-warning\b/);
      await expect(row.locator('td').nth(1)).toContainText(f.msg);
      const model = row.getByRole('link', { name: '모델에서 열기' });
      const std = row.getByRole('link', { name: '표준 맞추기' });
      if (!f.entityId) await expect(model).toHaveCount(0);
      else {
        await expect(model).toHaveAttribute('href', `/model?area=${encodeURIComponent(area)}&focus=${encodeURIComponent(f.entityId)}${snap}`);
        if (f.fix === 'std' && d.basis.kind === 'work') await expect(std).toHaveAttribute('href', `/standardize?area=${encodeURIComponent(area)}&f=todo&from=ddl&e=${encodeURIComponent(f.entityId)}${f.attrId ? `&a=${encodeURIComponent(f.attrId)}` : ''}`);
        else await expect(std).toHaveCount(0);
      }
    }
  }
  await expect(pn.locator('#gb-body')).toContainText('문법·물리명 누락은 차단, 표준 위반은 경고 + 예외 사유로 진행합니다.');
}

test('[BH-ddl-018][BH-ddl-019][PN-37] 출력 전 점검 띠 · 패널 — 차단(영역 B 예약어) 빨강 + 막힘 안내, 경고만(영역 A 확정본 · 표준 예외 5) 노랑, 문제 없음(영역 C) 초록 · 표 ‘구분 · 항목 · 고칠 곳’ · 요약 = 서버', async ({ page, accountAuth }) => {
  await page.context().clearCookies();
  await accountAuth.login(acct('tmod'));
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  // 빨강 — 영역 B 작업본(ORD_X.ORDER 예약어 = 차단)
  const B = await ddlResp(page, M.b, 'create', () => gotoIdle(page, `/ddl?area=${M.b}`));
  expect(B.gate.block.length, '영역 B(예약어 ORDER)는 차단이 있다').toBeGreaterThan(0);
  expect(B.gate.block.some((f) => f.msg.includes('ORDER')), '차단 항목에 예약어 ORDER').toBe(true);
  await gateIs(page, M.b, B, 'danger');
  // 노랑 — 영역 A 확정본(EMP_M 3 · DEPT_M 2 컬럼 모두 표준 예외 = 경고 5, 차단 0)
  const A = await ddlResp(page, M.a, 'create', () => gotoIdle(page, `/ddl?area=${M.a}`));
  expect([A.basis.kind, A.gate.block.length, A.gate.warn.length], '영역 A 확정본 = 경고만 5').toEqual(['confirmed', 0, 5]);
  await gateIs(page, M.a, A, 'warning');
  // 옵션 변경(프리셋 ALTER) — 새 옵션의 서버 응답을 기다린 뒤 그 판정으로 단언
  const A2 = await ddlResp(page, M.a, 'alter', () => page.locator('#preset').selectOption('alter'));
  await expect(page.locator('#preset')).toHaveValue('alter');
  expect(A2.gate.block.length, 'ALTER도 차단 없음').toBe(0);
  await gateIs(page, M.a, A2, A2.gate.warn.length ? 'warning' : 'success');
  // 초록 — 영역 C 작업본(표준 준수 컬럼만 · 관계 없음 = 차단 0 · 경고 0)
  const C = await ddlResp(page, CLEAN, 'create', () => gotoIdle(page, `/ddl?area=${CLEAN}`));
  expect([C.basis.kind, C.gate.block.length, C.gate.warn.length, C.gate.counts.tables], '영역 C = 문제 없음 · 1테이블').toEqual(['work', 0, 0, 1]);
  await gateIs(page, CLEAN, C, 'success');
});

// ───────────── ddl DBMS 비교 ─────────────
const cmp = (p: Page) => p.locator('#pn-cmp');
test('[BH-ddl-028][PN-37] [DBMS 비교] → 비교 패널 열림 · 점검 패널 닫힘, 닫기(×) → 점검 패널, 배지 ‘DB 카탈로그 판 기준’ · 비교 대상 ‘운영 · 판 <id> (<시각>)’ · 기준 확정본/작업본', async ({ page, accountAuth }) => {
  await open(page, accountAuth, 'tmod', `/ddl?area=${M.a}`);
  await expect(page.locator('#pn-gateb')).toBeVisible();
  await expect(cmp(page)).toBeHidden();
  await page.getByRole('button', { name: 'DBMS 비교', exact: true }).click();
  await expect(cmp(page)).toBeVisible();
  await expect(page.locator('#pn-gateb')).toBeHidden();
  await expect(cmp(page).locator('.rp-head .badge')).toHaveText('DB 카탈로그 판 기준');
  await expect(cmp(page).locator('#cmp-src option')).toHaveText([new RegExp(`^운영 · 판 ${SNAP} \\(\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}\\)$`)]);
  await expect(cmp(page).locator('#cmp-basis option')).toHaveText(['v1 확정본', 'v2 작업본']);
  await expect(cmp(page).locator('#cmp-basis')).toHaveValue('conf');
  await cmp(page).getByRole('button', { name: '닫기' }).click();
  await expect(cmp(page)).toBeHidden();
  await expect(page.locator('#pn-gateb')).toBeVisible();
  // 확정본이 없는 영역 B — 확정본 칸 흐림 · 작업본 기본
  await gotoIdle(page, `/ddl?area=${M.b}`);
  await page.getByRole('button', { name: 'DBMS 비교', exact: true }).click();
  await expect(cmp(page).locator('#cmp-basis option').first()).toHaveText('v— 확정본');
  await expect(cmp(page).locator('#cmp-basis option').first()).toBeDisabled();
  await expect(cmp(page).locator('#cmp-basis')).toHaveValue('work');
});

type AreaSum = { snapshotId: string | null; used: unknown; counts: { model: number; db: number; diff: number } | null; rate: number | null; rows: Array<{ t: string; c: string; kind: string; mt: string; dt: string; items: string[] }> };
test('[BH-ddl-029] 판이 있는 시스템 — 이 영역 일치율 · 모델에만 · DB에만 · 다름 · 차이 행(객체 · 모델 · DB(판) · 구분 + 다른 항목) · 영역 미배정 컬럼 안내 = 서버 비교', async ({ page, accountAuth }) => {
  const S = await apiAs<AreaSum>('tmod', `/api/v1/areas/${M.a}/dbcat/summary?sourceId=${SRC}&basis=conf`);
  const match = await apiAs<{ rows: Array<{ area: string | null; kind: string }> }>('tmod', `/api/v1/dbcat/snapshots/${SNAP}/match?basis=conf`);
  const un = match.rows.filter((r) => !r.area && r.kind === 'db').length;
  expect(S.snapshotId).toBe(SNAP);
  expect(S.rows.some((r) => r.t === 'EMP_M' && r.c === 'EMP_NM' && r.kind === 'diff'), 'EMP_M.EMP_NM 길이 다름').toBe(true);
  expect(un, '영역 미배정 DB에만 컬럼(CD_M 등)').toBeGreaterThan(0);
  await open(page, accountAuth, 'tmod', `/ddl?area=${M.a}`);
  await page.getByRole('button', { name: 'DBMS 비교', exact: true }).click();
  const c = S.counts!;
  await expect(cmp(page).locator('#cmp-line > span')).toHaveText([`${pct(S.rate)}이 영역 일치율`, `${c.model}모델에만`, `${c.db}DB에만`, `${c.diff}다름`]);
  const KB: Record<string, string> = { diff: '다름', model: '모델에만', db: 'DB에만' };
  const body = cmp(page).locator('#cmp-tbl tbody tr:not(.er)');
  await expect(body).toHaveCount(S.rows.length);
  for (const [i, r] of S.rows.entries()) {
    const cells = body.nth(i).locator('td');
    await expect(cells.nth(0)).toHaveText(`${r.t}.${r.c}`);
    await expect(cells.nth(1)).toHaveText(r.mt || '없음');
    await expect(cells.nth(2)).toHaveText(r.dt || '없음');
    await expect(cells.nth(3)).toHaveText(`${KB[r.kind]}${r.items.length ? ` ${r.items.join(' · ')}` : ''}`);
  }
  await expect(cmp(page).locator('#cmp-tbl tbody tr.er')).toContainText([`영역 미배정(DB에만 있는 테이블) 컬럼 ${un}개는 DB 카탈로그의 시스템 단위에서 봅니다`]);
  await expect(cmp(page).locator('#cmp-tbl tbody')).not.toContainText('외 ');
});

test('[BH-ddl-029] 차이 7건 이상(영역 C — 모델에만 8) — 앞 6행 + ‘외 n건 — [DB 카탈로그에서 자세히]’ = 서버 비교', async ({ page, accountAuth }) => {
  const S = await apiAs<AreaSum>('tmod', `/api/v1/areas/${CLEAN}/dbcat/summary?sourceId=${SRC}&basis=work`);
  const c = S.counts!;
  const total = c.model + c.db + c.diff;
  expect(c.model, '영역 C 컬럼 8개가 판에 없음(모델에만)').toBe(CLEAN_COLS.length);
  expect(S.rows, '서버도 앞 6행만').toHaveLength(6);
  await open(page, accountAuth, 'tmod', `/ddl?area=${CLEAN}`);
  await page.getByRole('button', { name: 'DBMS 비교', exact: true }).click();
  await expect(cmp(page).locator('#cmp-basis')).toHaveValue('work');
  await expect(cmp(page).locator('#cmp-line > span')).toHaveText([`${pct(S.rate)}이 영역 일치율`, `${c.model}모델에만`, `${c.db}DB에만`, `${c.diff}다름`]);
  const body = cmp(page).locator('#cmp-tbl tbody tr:not(.er)');
  await expect(body).toHaveCount(6);
  for (const [i, r] of S.rows.entries()) {
    await expect(body.nth(i).locator('td').nth(0)).toHaveText(`${r.t}.${r.c}`);
    await expect(body.nth(i).locator('td').nth(3)).toHaveText('모델에만');
  }
  await expect(cmp(page).locator('#cmp-tbl tbody tr.er').first()).toHaveText(`외 ${total - 6}건 — [DB 카탈로그에서 자세히]`);
  expect(total - 6, '나머지 건수').toBe(2);
});

test('[BH-ddl-029] 확정본 기준에서 이 영역이 빠지면(서버 used 없음) ‘이 업무 영역은 확정본이 없어 비교에서 빠졌습니다 …’ · 줄 머리 일치율 ‘—’', async ({ page, accountAuth }) => {
  // 확정본 없는 영역 B를 확정본 기준으로 — 서버는 판만 답하고 이 영역의 비교본(used)은 없다
  const S = await apiAs<AreaSum>('tmod', `/api/v1/areas/${M.b}/dbcat/summary?sourceId=${SRC}&basis=conf`);
  expect([S.snapshotId, S.used, S.rows.length]).toEqual([SNAP, null, 0]);
  // 화면의 기준 모델은 확정본 칸이 흐림(작업본 기본)이라 고를 수 없다 — 요청 쿼리만 basis=conf로 바꾸고 응답은 실제 서버 그대로 쓴다
  await page.route(`**/api/v1/areas/${M.b}/dbcat/summary?*`, (route) => {
    const u = new URL(route.request().url());
    u.searchParams.set('basis', 'conf');
    return route.continue({ url: u.toString() });
  });
  await open(page, accountAuth, 'tmod', `/ddl?area=${M.b}`);
  const [r] = await Promise.all([
    page.waitForResponse((x) => new URL(x.url()).pathname === `/api/v1/areas/${M.b}/dbcat/summary`),
    page.getByRole('button', { name: 'DBMS 비교', exact: true }).click(),
  ]);
  expect(((await r.json()) as AreaSum).used, '화면이 받은 실제 서버 응답도 used 없음').toBeNull();
  await expect(cmp(page).locator('#cmp-tbl tbody')).toHaveText('이 업무 영역은 확정본이 없어 비교에서 빠졌습니다 — [기준 모델]을 작업본으로 바꾸세요');
  await expect(cmp(page).locator('#cmp-line > span').first()).toHaveText('—이 영역 일치율');
  await page.unroute(`**/api/v1/areas/${M.b}/dbcat/summary?*`);
});

test('[TP5207-01][BH-ddl-029][BH-system-075][BH-outputs-033] 서버 403(볼 권한 회수 · 조회 범위 밖) — 비교 패널 · 시스템 홈 칸 · 산출물 카드 모두 권한 안내 + 액션 흐리게', async ({ page, accountAuth }) => {
  // tmod는 화면 권한(dbcat.view)이 있다 — 요청 사이에 권한이 회수된 경우를 서버 403 응답(계약 오류 꼴)으로 만든다
  const deny = { status: 403, contentType: 'application/json', body: JSON.stringify({ code: 'FORBIDDEN', message: 'DB 카탈로그를 볼 권한이 없습니다' }) };
  await page.route(`**/api/v1/areas/${M.a}/dbcat/summary?*`, (route) => route.fulfill(deny));
  await page.route(`**/api/v1/systems/${SYS}/dbcat/summary`, (route) => route.fulfill(deny));
  await page.route(`**/api/v1/systems/${SYS}/dbcat/outputs`, (route) => route.fulfill(deny));
  // DBMS 비교 — 원천 목록은 실제 서버(판 있음), 영역 요약만 403
  await open(page, accountAuth, 'tmod', `/ddl?area=${M.a}`);
  await page.getByRole('button', { name: 'DBMS 비교', exact: true }).click();
  await expect(cmp(page).locator('#cmp-src option')).toHaveText([new RegExp(`^운영 · 판 ${SNAP} `)]);
  await expect(cmp(page).locator('#cmp-tbl tbody')).toHaveText('DB 카탈로그를 볼 권한이 없어 비교 결과를 보여 줄 수 없습니다');
  await expect(cmp(page).getByRole('button', { name: '다시 시도' })).toHaveCount(0);
  await expect(cmp(page).locator('#cmp-line > span')).toHaveText(['—이 영역 일치율', '—모델에만', '—DB에만', '—다름']);
  for (const id of ['#cmp-detail', '#cmp-alter']) {
    await expect(cmp(page).locator(id)).toHaveAttribute('aria-disabled', 'true');
    await expect(cmp(page).locator(id)).toHaveAttribute('title', 'DB 카탈로그를 볼 권한이 없습니다');
  }
  await cmp(page).locator('#cmp-detail').click({ force: true });
  await cmp(page).locator('#cmp-alter').click({ force: true });
  await expect(page).toHaveURL((u) => u.pathname === '/ddl');
  await expect(page.locator('#preset')).toHaveValue('create');
  // 시스템 홈 — 칸에 권한 안내, 링크 없음
  await gotoIdle(page, `/system?system=${SYS}`);
  await expect(page.locator('#k-cat')).toHaveText('DB 카탈로그를 볼 권한이 없습니다');
  await expect(page.locator('#k-cat a')).toHaveCount(0);
  // 산출물 — 두 카드 설명 자리에 권한 안내 · 링크 흐리게(주소 없음)
  await gotoIdle(page, `/outputs?area=${M.a}`);
  for (const k of ['catm', 'catc']) {
    await expect(page.locator(`#${k}-c`)).toHaveText('DB 카탈로그를 볼 권한이 없어 산출물을 볼 수 없습니다');
    await expect(page.locator(`#${k}-a`)).toHaveAttribute('aria-disabled', 'true');
    await expect(page.locator(`#${k}-a`)).not.toHaveAttribute('href', /.*/);
  }
  await page.unrouteAll();
});

test('[TP5207-01][BH-system-075] 요약 성공 뒤 재조회가 403(권한 회수) — 이전 요약 · 링크 대신 권한 안내', async ({ page, accountAuth }) => {
  // 첫 응답은 실제 서버(판 있음) → 권한 회수 뒤 재조회가 403 — React Query가 유지하는 이전 요약 · 링크를 보이지 않는다(수정 2)
  await open(page, accountAuth, 'tmod', `/system?system=${SYS}`);
  const dd = page.locator('#k-cat');
  await expect(dd.getByRole('link', { name: '비교' })).toBeVisible();
  const deny = { status: 403, contentType: 'application/json', body: JSON.stringify({ code: 'FORBIDDEN', message: 'DB 카탈로그를 볼 권한이 없습니다' }) };
  let denied = 0;
  await page.route(`**/api/v1/systems/${SYS}/dbcat/summary`, (route) => {
    denied++;
    return route.fulfill(deny);
  });
  // 같은 화면에서 재조회 — 네트워크 끊김 → 다시 연결(React Query refetchOnReconnect)로 요약을 다시 부른다. 그 응답만 403
  await page.context().setOffline(true);
  await page.context().setOffline(false);
  await expect.poll(() => denied).toBeGreaterThan(0);
  await expect(dd).toHaveText('DB 카탈로그를 볼 권한이 없습니다');
  await expect(page.locator('#k-cat a')).toHaveCount(0);
  await page.unrouteAll();
});

test('[BH-ddl-029] 판이 없는 시스템 ‘<시스템>은(는) 아직 수집한 판이 없습니다 …’, 볼 권한이 없으면(tview) ‘DB 카탈로그를 볼 권한이 없어 …’ + [모델 변경분 ALTER] 흐리게', async ({ page, accountAuth }) => {
  await open(page, accountAuth, 'tadm', `/ddl?area=${EMPTY_AREA}`);
  await page.getByRole('button', { name: 'DBMS 비교', exact: true }).click();
  await expect(cmp(page).locator('#cmp-src option')).toHaveText(['수집한 판 없음']);
  await expect(cmp(page).locator('#cmp-line > span')).toHaveText(['—이 영역 일치율', '—모델에만', '—DB에만', '—다름']);
  await expect(cmp(page).locator('#cmp-tbl tbody')).toHaveText(`${EMPTY_NAME}은(는) 아직 수집한 판이 없습니다 — DB 카탈로그에서 추출 SQL을 내려받아 시작하세요`);
  await expect(cmp(page).locator('#cmp-alter')).toHaveAttribute('aria-disabled', 'true');
  await cmp(page).locator('#cmp-detail').click();
  await page.waitForURL((u) => u.pathname === '/db-catalog');
  expect(new URL(page.url()).search).toBe(`?system=${EMPTY}`);

  await open(page, accountAuth, 'tview', `/ddl?area=${M.a}`);
  await page.getByRole('button', { name: 'DBMS 비교', exact: true }).click();
  await expect(cmp(page).locator('#cmp-tbl tbody')).toHaveText('DB 카탈로그를 볼 권한이 없어 비교 결과를 보여 줄 수 없습니다');
  await expect(cmp(page).locator('#cmp-alter')).toHaveAttribute('aria-disabled', 'true');
  await expect(cmp(page).locator('#cmp-detail')).toHaveAttribute('aria-disabled', 'true');
  await cmp(page).locator('#cmp-alter').click({ force: true }); // 흐린 버튼(aria-disabled)을 눌러도 아무 일 없음
  await expect(cmp(page)).toBeVisible();
  await expect(page.locator('#preset')).toHaveValue('create');
});

test('[BH-ddl-030] ‘모델 변경분 ALTER(버전 사이)’(판 있음) → 프리셋 ‘변경분 (ALTER)’ · 점검 패널로 돌아감 · 토스트', async ({ page, accountAuth }) => {
  await open(page, accountAuth, 'tmod', `/ddl?area=${M.a}`);
  await expect(page.locator('#preset')).toHaveValue('create');
  await page.getByRole('button', { name: 'DBMS 비교', exact: true }).click();
  const ab = cmp(page).locator('#cmp-alter');
  await expect(ab).toHaveText('모델 변경분 ALTER(버전 사이)');
  await expect(ab).toHaveAttribute('title', '모델 버전 사이의 변경분 프리셋 — DB와의 차이를 맞추는 글은 [DB 카탈로그에서 자세히] › [ALTER 초안 내려받기]');
  await expect(cmp(page).locator('#cmp-line > span').first()).not.toHaveText('—이 영역 일치율');
  await ab.click();
  await expect(page.locator('#preset')).toHaveValue('alter');
  await expect(page.locator('#preset option:checked')).toHaveText('변경분 (ALTER)');
  await expect(cmp(page)).toBeHidden();
  await expect(page.locator('#pn-gateb')).toBeVisible();
  await expect(toastWith(page, '변경분(ALTER) 프리셋으로 바꿨습니다 — 미리보기에서 확인하고 내려받으세요')).toBeVisible();
});

test('[BH-ddl-031] ‘DB 카탈로그에서 자세히’ → db-catalog?system=<시스템>&src=<원천>&tab=match, 작업본이면 &basis=work', async ({ page, accountAuth }) => {
  await open(page, accountAuth, 'tmod', `/ddl?area=${M.a}`);
  await page.getByRole('button', { name: 'DBMS 비교', exact: true }).click();
  await expect(cmp(page).locator('#cmp-line > span').first()).not.toHaveText('—이 영역 일치율');
  await cmp(page).getByRole('button', { name: 'DB 카탈로그에서 자세히' }).click();
  await page.waitForURL((u) => u.pathname === '/db-catalog');
  expect(new URL(page.url()).search).toBe(`?system=${SYS}&src=${SRC}&tab=match`);
  await gotoIdle(page, `/ddl?area=${M.a}`);
  await page.getByRole('button', { name: 'DBMS 비교', exact: true }).click();
  await cmp(page).locator('#cmp-basis').selectOption('work');
  await expect(cmp(page).locator('#cmp-tbl tbody')).toContainText('EMP_ADDR_D');
  await cmp(page).getByRole('button', { name: 'DB 카탈로그에서 자세히' }).click();
  await page.waitForURL((u) => u.pathname === '/db-catalog');
  expect(new URL(page.url()).search).toBe(`?system=${SYS}&src=${SRC}&tab=match&basis=work`);
});

// ───────────── 산출물 ─────────────
test('[BH-outputs-033] ‘DB 카탈로그 산출물 — 시스템 단위 · 수집한 판 기준’ 카드 2종(판 · 일치율 / 판 · 기관 기준) · 링크, 판 없으면 안내, 볼 권한 없으면 묶음 숨김', async ({ page, accountAuth }) => {
  const O = await apiAs<{ items: Array<{ kind: string; summary: string; rate: number | null }> }>('tmod', `/api/v1/systems/${SYS}/dbcat/outputs`);
  const m = O.items.find((x) => x.kind === 'dbcat-match')!;
  const cf = O.items.find((x) => x.kind === 'dbcat-conform')!;
  expect(m.summary).toContain(`판 ${SNAP}(`);
  expect(m.summary).toContain(`일치율 ${pct(m.rate)}(확정본)`);
  expect(cf.summary).toContain(`전체 사전(공통 + 기관) 기준 ${pct(cf.rate)}`);
  await open(page, accountAuth, 'tmod', `/outputs?area=${M.a}`);
  const box = page.locator('#catout');
  await expect(box.locator('.section-t')).toHaveText('DB 카탈로그 산출물 시스템 단위 · 수집한 판 기준');
  await expect(box.locator('.ocard b')).toHaveText(['모델-DB 일치 검증 결과', 'DB 표준 준수 진단']);
  await expect(box.locator('#catm-c')).toHaveText(m.summary);
  await expect(box.locator('#catc-c')).toHaveText(cf.summary);
  const q = `system=${SYS}&src=${SRC}&snap=${SNAP}`;
  expect(await hrefOf(page, '#catm-a')).toBe(`/db-catalog?${q}&tab=match`);
  expect(await hrefOf(page, '#catc-a')).toBe(`/db-catalog?${q}&tab=conform`);
  await expect(box.locator('#catm-a')).toHaveText('DB 카탈로그 › 모델 비교');
  await expect(box.locator('#catc-a')).toHaveText('DB 카탈로그 › 표준 준수');

  await open(page, accountAuth, 'tadm', `/outputs?area=${EMPTY_AREA}`);
  await expect(page.locator('#catm-c')).toHaveText('아직 수집한 판이 없습니다 — DB 카탈로그에서 판을 저장하면 만들 수 있습니다');
  await expect(page.locator('#catc-c')).toHaveText('아직 수집한 판이 없습니다 — DB 카탈로그에서 판을 저장하면 만들 수 있습니다');

  await open(page, accountAuth, 'tview', `/outputs?area=${M.a}`);
  await expect(page.locator('#cards')).toBeVisible();
  await expect(page.locator('#catout')).toHaveCount(0);
});
