// T-P5-406 모델 ② · 설정 — 시스템 컬럼 세트(PH-R05) · 공통 엔터티 라이브러리(RP-R03) · [+ UK] 묶기 · 보안 ‘변경’ 직접 지정 · 논리 변경 반영 미리보기 · W2 창 공통.
//   BH-settings-051 · 159 ~ 162 · BH-model-548 ~ 562 · PH-R05 · RP-R03.
// 기대 근거(목업 = 사양 — 구현에서 베끼지 않는다): docs/impl/trace/behaviors/model.json · settings.json 행 문장, docs/ux/mockups/settings.html 112 ~ 117 · 398 ~ 416,
//   model.html libState · libRow · openUk(1285) · openSec(1301) · openLib(1337) · openSyncPrev(1363) · nodeHTML 624 · 1404 · 2804, assets/w2.js, 33-w2-mockup §2 · §3-1 ~ §3-5.
// 데이터(DB 직접 쓰기 없음): tadm이 API로 시스템 · 영역, tmod가 사전 신청 → 승인으로 개인정보 도메인, 작업본은 tmod 세션의 공동 편집(collab — 서버 쓰기 검증 경로),
//   라이브러리 등록 · 확정은 API(등록 API · 확정 신청 · 결재 승인). 시험이 보는 편집은 화면으로 하고 저장은 새 접속(공동 편집 서버 문서) · API로 다시 읽어 확인한다.
//   흐리게(지금 막힘)는 확정 신청(결재 중) 영역, 숨김은 tview(편집 역할 없음).
import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Browser, type Locator, type Page } from '@playwright/test';
import { addAttr, addEntity, addView, liveItems, setEntityKeys, transactAtomic, type AttrInput, type EntityInput } from '../../packages/model-doc/src/index';
import { apiAs } from '../fixtures/dict-changes-data';
import { confirmArea } from '../fixtures/area-admin-data';
import { reflectPhysFor } from '../fixtures/phys-basis';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { CollabClient, sidOf, stopCollab, waitUntil, type CollabHandle } from '../scenarios/collab-server';
import { collabEnvProblem, openAs, startFixedCollab } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 }, actionTimeout: 10_000 });
test.describe.configure({ mode: 'serial', timeout: 180_000 });

const BASE = `http://localhost:${process.env.WEB_PORT || 5173}`;
const TAG = `W6${Math.floor(Math.random() * 9000 + 1000)}`;
let collab: CollabHandle | null = null;
let adm: APIRequestContext | null = null;
let mod: Page | null = null;
let src = '';
let use = '';
let rev = '';
const pages: Page[] = [];
/** 시험 안에서 연 화면 — 그 시험이 끝나면 닫는다(G6 P6 붕괴: 파일 끝까지 쌓이면 렌더러 · 작업 프로세스가 죽는다). beforeAll에서 연 공용 화면만 afterAll에서 닫는다 */
const testPages: Page[] = [];
let inTest = false;
const track = (p: Page): void => void (inTest ? testPages : pages).push(p);
test.beforeEach(() => { inTest = true; });
test.afterEach('시험에서 연 컨텍스트 닫기', async () => {
  inTest = false;
  for (const p of testPages.splice(0)) await p.context().close().catch(() => undefined);
});

test.afterAll('collab 끄기 · 컨텍스트 닫기(DB는 시나리오 훅이 되돌린다)', async () => {
  try {
    for (const p of pages.splice(0)) await p.context().close().catch(() => undefined);
    await mod?.context().close();
    await adm?.dispose();
  } finally {
    const h = collab;
    collab = null;
    await stopCollab(h);
  }
});
resetScenarioBeforeAll();

/* ---------------- 데이터 ---------------- */
const UNI = '번호V61'; // 고유식별정보 · 양방향
const GEN = '번호V62'; // 일반 개인정보 · 암호화 없음
const X = { s: 'ex' as const, exReason: '406 시험 — 표준 예외' };
const at = (id: string, name: string, phys: string, o: Partial<AttrInput> = {}): AttrInput => ({ id: `${id}-${TAG}`, name, phys, type: 'V', len: 10, scale: null, pk: false, nn: false, dom: null, desc: `${name}을(를) 나타내는 값입니다`, ...X, ...o });
const PK: Partial<AttrInput> = { pk: true, nn: true };
const id = (s: string) => `${s}-${TAG}`;
const ent = (k: string, name: string, phys: string, attrs: AttrInput[], o: Partial<EntityInput> = {}): EntityInput => ({ id: id(k), name, phys, desc: `${name} 정보를 관리한다`, attrs, ...X, ...o });
const LIBA = ent('liba', '고객기본', `${TAG}_CUST_M`, [at('la1', '고객번호', 'CUST_NO', PK), at('la2', '고객명', 'CUST_NM')]);
const LIBB = ent('libb', '상품기본', `${TAG}_PRD_M`, [at('lb1', '상품번호', 'PRD_NO', PK)]);
const LIBC = ent('libc', '지점기본', `${TAG}_BRN_M`, [at('lc1', '지점번호', 'BRN_NO', PK)]);
const ORD = ent('ord', '주문', `${TAG}_ORD_M`, [at('o1', '주문번호', 'ORD_NO', PK), at('o2', '주문일자', 'ORD_DT'), at('o3', '전화번호', 'TELNO', { dom: GEN, len: 62 }), at('o4', '주민번호', 'RRN', { dom: UNI, len: 61 })]);
const EXT = ent('ext', '외부연계', `${TAG}_EXT_M`, [at('x1', '연계번호', 'LNK_NO', PK)], { ty: 'external' });
const RV = ent('rv', '검토주문', `${TAG}_RV_M`, [at('r1', '검토번호', 'RV_NO', PK), at('r2', '검토일자', 'RV_DT')]);

/* ---------------- 도우미 ---------------- */
const toastWith = (p: Page, t: string | RegExp): Locator => p.locator('#toasts .toast').filter({ hasText: t });
const node = (p: Page, n: string) => p.locator(`#cv [id^="n-"][role="group"][aria-label^="${n},"]`);
const rp = (p: Page) => p.locator('#rp');
const dlg = (p: Page, name: string | RegExp) => p.getByRole('dialog', { name });
async function newPage(browser: Browser, who: string): Promise<Page> {
  const p = await openAs(browser, BASE, who);
  track(p);
  return p;
}
/** 작업 판(없으면 — 결재 중 영역 — 가장 최근 판) */
async function verOf(req: APIRequestContext, area: string): Promise<number> {
  const items = ((await (await req.get(`/api/v1/areas/${area}/versions`)).json()) as { items: Array<{ ver: number; state: string }> }).items;
  return (items.find((x) => x.state === 'edit') ?? items.reduce((a, b) => (b.ver > a.ver ? b : a))).ver;
}
async function docClient(p: Page, area: string): Promise<CollabClient> {
  return CollabClient.open({ url: collab!.url, name: `model:${area}:${await verOf(p.request, area)}`, sid: await sidOf(p.context()) });
}
async function seed(p: Page, area: string, fn: (d: import('yjs').Doc) => void): Promise<number> {
  const c = await docClient(p, area);
  try {
    const before = c.acked;
    transactAtomic(c.doc, fn);
    await waitUntil(() => c.acked > before || c.of('reject').length > 0, 20_000, '작업본 저장 ACK');
    expect(c.of('reject'), '공동 편집 쓰기 거부 없음').toEqual([]);
    await waitUntil(() => c.of('seq').length > 0, 15_000, '반영 순번');
    return Math.max(...c.of('seq').map((x) => (x as unknown as { seq: number }).seq));
  } finally {
    c.destroy();
  }
}
/** 공동 편집 서버 문서의 지금 엔터티(새 접속 — 화면이 저장한 값 확인) */
async function serverEnt(p: Page, area: string, eid: string) {
  const c = await docClient(p, area);
  try {
    return liveItems(c.doc).entities.find((e) => e.id === eid) ?? null;
  } finally {
    c.destroy();
  }
}
async function mkArea(name: string): Promise<string> {
  const r = await adm!.post('/api/v1/systems/ERP/areas', { headers: { 'idempotency-key': randomUUID() }, data: { name } });
  expect(r.status(), `영역 ${name} — ${await r.text()}`).toBe(201);
  return ((await r.json()) as { id: string }).id;
}
async function openModel(p: Page, area: string, focus: string): Promise<void> {
  // 주소에 보기가 없으면 마지막 보기(앞 시험의 물리)를 타입 매핑을 읽은 뒤 복원한다(BH-model-012) — 논리 단추 확인 뒤 물리로 바뀌는 경합을 막으려 주소로 논리를 준다(T-P5-G6F4)
  await p.goto(`/model?area=${area}&view=all&mode=L&focus=${focus}`);
  const L = p.locator('#lp [data-v="L"]');
  await expect(L).toBeVisible({ timeout: 30_000 });
  await expect
    .poll(async () => {
      if ((await L.getAttribute('aria-pressed')) !== 'true') await L.click();
      return L.getAttribute('aria-pressed');
    }, { message: '논리 보기에서 시작', timeout: 15_000 })
    .toBe('true');
}
async function tab(p: Page, title: string, name: string): Promise<Locator> {
  await expect(rp(p).locator('#rp-title')).toHaveText(title, { timeout: 30_000 });
  await rp(p).getByRole('tab', { name }).click();
  return rp(p).locator('#rp-body');
}
async function saved(p: Page): Promise<void> {
  await expect(p.locator('#savest')).toContainText('저장됨', { timeout: 30_000 });
}
async function toView(p: Page, v: 'L' | 'P' | 'A'): Promise<void> {
  const b = p.locator(`#lp button[data-v="${v}"]`);
  await b.click();
  const go = p.locator('#gate-go');
  if (v !== 'L' && (await go.isVisible().catch(() => false))) await go.click();
  await expect(b).toHaveAttribute('aria-pressed', 'true');
}
type Cols = { rev: number; cols: Array<{ termId: string | null; term: string; name: string; type: string; req: boolean }>; excl: string[] };
const colsNow = async (): Promise<Cols> => (await (await adm!.get('/api/v1/system-columns')).json()) as Cols;
type Lib = { items: Array<{ areaId: string; entityId: string; name: string; base: number; reg: boolean; pending?: true; unreg?: true; uses: Array<{ areaId: string; ver: number; stale: boolean }>; stale: number }> };
const libNow = async (req: APIRequestContext): Promise<Lib['items']> => ((await (await req.get('/api/v1/systems/ERP/entity-library')).json()) as Lib).items;
async function auditOf(act: string): Promise<Array<{ act: string; why: string }>> {
  const r = await adm!.get('/api/v1/audit/events?limit=100');
  expect(r.status(), `감사 로그 — ${await r.text()}`).toBe(200);
  return ((await r.json()) as { items: Array<{ act: string; why: string }> }).items.filter((x) => x.act === act);
}
/** 영역 확정(물리 기준을 먼저 맞춘다 — 반영 대기가 있으면 신청이 막힘) → 다음 작업 버전 */
async function confirmAndNext(area: string, why: string): Promise<void> {
  await reflectPhysFor(mod!.request, area, await verOf(mod!.request, area));
  await confirmArea(BASE, mod!.request, area, why);
  const items = ((await (await mod!.request.get(`/api/v1/areas/${area}/versions`)).json()) as { items: Array<{ ver: number; state: string }> }).items;
  if (!items.some((x) => x.state === 'edit')) {
    const last = items.reduce((a, b) => (b.ver > a.ver ? b : a)).ver;
    const r = await mod!.request.post(`/api/v1/areas/${area}/versions/${last}/next`, { headers: { 'idempotency-key': randomUUID() } });
    expect([200, 201], `새 작업 버전 — ${await r.text()}`).toContain(r.status());
  }
}

test.beforeAll('준비 — collab · 시스템 · 개인정보 도메인 · 원본(라이브러리 v1 확정) · 사용처 · 결재 중 영역 · 제외 유형', async ({ browser }) => {
  test.setTimeout(600_000);
  const problem = collabEnvProblem();
  expect(problem, problem ?? '').toBeNull();
  collab = await startFixedCollab();
  adm = await apiAs(BASE, 'tadm');
  if (!(await adm.get('/api/v1/systems/ERP')).ok()) {
    const r = await adm.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code: 'ERP', name: '통합ERP', dbms: 'Oracle', dbmsVersion: '19c', schema: 'erp' } });
    expect(r.status(), `시스템 ERP — ${await r.text()}`).toBe(201);
  }
  mod = await openAs(browser, BASE, 'tmod');
  // 개인정보 도메인(사전 신청 → 승인 — privacy-803과 같은 꼴)
  const dom = (k: string, name: string, length: number, sec: Record<string, unknown>) => ({ key: k, kind: 'domain', op: 'add', name, after: { dataType: 'VARCHAR2', length, ...sec } });
  const ap = await mod.request.post('/api/v1/approvals', {
    headers: { 'idempotency-key': randomUUID() },
    data: { type: 'dict', basket: `P406-${randomUUID()}`, title: 'P406 도메인', why: 'P406 시험 자료', items: [dom('u', UNI, 61, { privacyKind: 'unique', personal: true, encrypted: true, encryptMethod: '양방향', privacyBasis: '개인정보보호법 제24조' }), dom('g', GEN, 62, { privacyKind: 'general', personal: true, encrypted: false })] },
  });
  expect(ap.status(), await ap.text()).toBe(201);
  const docId = ((await ap.json()) as { id: string }).id;
  for (const who of ['tda', 'town'] as const) {
    const c = await apiAs(BASE, who);
    const d = (await (await c.get(`/api/v1/approvals/${docId}`)).json()) as { rev: number };
    const a = await c.post(`/api/v1/approvals/${docId}/approve`, { headers: { 'If-Match': String(d.rev) }, data: { why: 'P406 준비 승인' } });
    expect(a.status(), `${who} 승인 — ${await a.text()}`).toBe(200);
    const step = ((await a.json()) as { step: string }).step;
    await c.dispose();
    if (step === 'done') break;
  }
  src = await mkArea(`원본 ${TAG}`);
  use = await mkArea(`사용 ${TAG}`);
  rev = await mkArea(`결재중 ${TAG}`);
  // 원본: 고객기본 · 지점기본을 등록(API)하고 v1 확정 → v2 작업 시작
  await seed(mod, src, (w) => {
    for (const e of [LIBA, LIBB, LIBC]) addEntity(w, e);
    addView(w, { id: 'all', name: '전체', pos: [LIBA, LIBB, LIBC].map((e, i) => ({ entity: e.id!, x: 160 + i * 460, y: 200 })) });
  });
  for (const e of [LIBA, LIBC]) {
    const r = await mod.request.put(`/api/v1/areas/${src}/entity-library/${e.id}`, { headers: { 'idempotency-key': randomUUID() } });
    expect(r.status(), `라이브러리 등록 ${e.name} — ${await r.text()}`).toBe(200);
  }
  await confirmAndNext(src, `406 원본 v1 ${TAG}`);
  // 사용처: 주문(개인정보 도메인 속성) · 외부연계(유형 외부 — 시스템 컬럼 제외)
  await seed(mod, use, (w) => {
    for (const e of [ORD, EXT]) addEntity(w, e);
    addView(w, { id: 'all', name: '전체', pos: [{ entity: ORD.id!, x: 160, y: 200 }, { entity: EXT.id!, x: 700, y: 200 }] });
  });
  // 결재 중 영역(흐리게 — 역할은 있는데 지금 막힘)
  const seq = await seed(mod, rev, (w) => {
    addEntity(w, RV);
    addView(w, { id: 'all', name: '전체', pos: [{ entity: RV.id!, x: 160, y: 200 }] });
  });
  const v = ((await (await mod.request.get(`/api/v1/areas/${rev}/versions`)).json()) as { items: Array<{ ver: number; rev: number }> }).items[0]!;
  const submit = (n: number) => mod!.request.post(`/api/v1/areas/${rev}/versions/${v.ver}/submit`, { headers: { 'idempotency-key': randomUUID() }, data: { expectedRev: v.rev, expectedSeq: n, title: '406 시험 확정 신청', why: '406 시험' } });
  let s = await submit(seq);
  if (s.status() === 409) s = await submit(((await s.json()) as { detail?: { frozenSeq?: number } }).detail?.frozenSeq ?? seq);
  expect(s.status(), `확정 신청 — ${await s.text()}`).toBe(201);
  // 설정 ‘제외할 테이블 유형’ = 외부
  const cols = await colsNow();
  const put = await adm.put('/api/v1/system-columns', { headers: { 'If-Match': String(cols.rev) }, data: { excl: ['external'] } });
  expect(put.status(), `제외 유형 — ${await put.text()}`).toBe(200);
});

/* ================= 설정 › 시스템 컬럼 세트(PH-R05) ================= */
async function openSys(p: Page): Promise<Locator> {
  await p.goto('/settings?sys=ERP#sys');
  const row = p.locator('.set-row').filter({ has: p.locator('#sc-tbl') });
  await expect(row.locator('#sc-body tr').first()).toBeVisible({ timeout: 30_000 });
  return row;
}
let added: { termId: string; term: string; name: string; type: string } | null = null;

test('[PH-R05][BH-settings-159] 시스템 컬럼 표 — 저장된 기관 공통 세트(#, 용어, 컬럼명, 타입, 필수, 표준 검사 ‘비대상’, 빼기) + ‘제외할 테이블 유형’ 칸 · 도움말', async ({ browser }) => {
  const p = await newPage(browser, 'tadm');
  const row = await openSys(p);
  await expect(row.locator('#sc-tbl thead th')).toHaveText(['#', '용어', '컬럼명', '타입', '필수', '표준 검사', '빼기']);
  const cols = await colsNow();
  await expect(row.locator('#sc-body tr')).toHaveCount(cols.cols.length);
  for (const [i, c] of cols.cols.entries()) {
    const tr = row.locator('#sc-body tr').nth(i);
    await expect(tr.locator('td').nth(0)).toHaveText(String(i + 1));
    await expect(tr.locator('td').nth(1)).toHaveText(c.term);
    await expect(tr.locator('td').nth(2)).toHaveText(c.name);
    await expect(tr.locator('td').nth(3)).toHaveText(c.type);
    await expect(tr.locator('td').nth(4)).toHaveText(c.req ? '필수' : '');
    await expect(tr.locator('td').nth(5)).toHaveText('비대상');
    await expect(tr.getByRole('button', { name: `${c.term} 빼기` })).toBeVisible();
  }
  // 처음 네 줄(시드 기본 세트)
  expect(cols.cols.slice(0, 4).map((c) => c.term)).toEqual(['등록일시', '등록자ID', '수정일시', '수정자ID']);
  await expect(p.locator('#sc-excl option')).toHaveText(['없음', '외부', '외부 · 가상', '외부 · 가상 · 폐기']);
  await expect(p.locator('#sc-excl')).toHaveValue('external');
  await expect(p.locator('#sc-excl-h')).toHaveText('이 유형의 테이블(모델 › 엔터티 탭 › 유형)에는 시스템 컬럼을 붙이지 않습니다 · 유형별 세트는 두지 않습니다(기관 공통 세트 하나)');
});

test('[PH-R05][BH-settings-051] [용어로 추가] 창 — 찾기 · 사용 중 표준 용어(30개까지) · 고르기 전 [추가] 흐리게 + 이유 · 필수 체크 · 찾는 용어 없음', async ({ browser }) => {
  const p = await newPage(browser, 'tadm');
  await openSys(p);
  await p.locator('#sc-add').click();
  const d = dlg(p, '시스템 컬럼 추가 — 사전 표준 용어에서 고르기');
  await expect(d).toBeVisible();
  await expect(d.getByLabel('찾기')).toBeFocused();
  await expect(d.getByLabel('찾기')).toHaveAttribute('placeholder', '용어 · 물리명');
  const go = d.locator('#scd-go');
  await expect(go).toHaveAttribute('aria-disabled', 'true');
  await expect(go).toHaveAttribute('title', '추가할 용어를 고르세요');
  // 흐린 버튼(aria-disabled)도 누를 수 있다 — 누르면 이유(R-17)
  await go.click({ force: true });
  await expect(d.locator('#scd-msg')).toHaveText('추가할 용어를 고르세요');
  await expect(d.getByLabel('필수(NOT NULL)')).not.toBeChecked();
  const cand = ((await (await adm!.get('/api/v1/system-columns/candidates')).json()) as { items: Array<{ termId: string; term: string; name: string; domain: string; type: string; dup: boolean }> }).items;
  expect(cand.length, '사용 중 표준 용어 후보').toBeGreaterThan(0);
  expect(cand.length).toBeLessThanOrEqual(30);
  await expect(d.locator('#scd-list tbody tr')).toHaveCount(cand.length);
  await expect(d.locator('#scd-list thead th')).toHaveText(['고르기', '용어', '물리명', '도메인 · 타입']);
  const c0 = cand[0]!;
  const r0 = d.locator('#scd-list tbody tr').first();
  await expect(r0.locator('td').nth(2)).toHaveText(c0.name);
  await expect(r0.locator('td').nth(3)).toHaveText(`${c0.domain} · ${c0.type}`);
  await d.getByLabel('찾기').fill(`없는용어${TAG}`);
  await expect(d.locator('#scd-list')).toHaveText('찾는 표준 용어가 없습니다 — 새 용어는 표준 사전에서 신청합니다');
  // Esc = 닫고 [용어로 추가]로(BH-model-562와 같은 창 공통)
  await d.getByLabel('찾기').press('Escape');
  await expect(d).toHaveCount(0);
  await expect(p.locator('#sc-add')).toBeFocused();
});

test('[PH-R05][BH-settings-160] 용어를 고르고 [추가] — 표 끝에 행 · 바로 저장 · 감사 ‘설정 변경 — 시스템 컬럼 추가’(사전 용어 ID) · 토스트 문구, 다시 열면 ‘이미 있음’', async ({ browser }) => {
  const p = await newPage(browser, 'tadm');
  const row = await openSys(p);
  const before = await colsNow();
  const cand = ((await (await adm!.get('/api/v1/system-columns/candidates')).json()) as { items: Array<{ termId: string; term: string; name: string; type: string; dup: boolean }> }).items;
  const pick = cand.find((c) => !c.dup && !before.cols.some((x) => x.name === c.name))!;
  expect(pick, '고를 수 있는 후보').toBeTruthy();
  await p.locator('#sc-add').click();
  const d = dlg(p, '시스템 컬럼 추가 — 사전 표준 용어에서 고르기');
  await d.getByLabel('찾기').fill(pick.name);
  await d.getByRole('radio', { name: `${pick.term} 고르기` }).check();
  await expect(d.locator('#scd-go')).not.toHaveAttribute('aria-disabled', 'true');
  await d.getByLabel('필수(NOT NULL)').check();
  await d.locator('#scd-go').click();
  await expect(d).toHaveCount(0);
  const t = toastWith(p, `시스템 컬럼 ‘${pick.term}’`);
  await expect(t.locator('.tx')).toHaveText(`시스템 컬럼 ‘${pick.term}’(${pick.name})을(를) 추가했습니다 — 모든 시스템의 물리 보기에 바로 붙고, 다음 DDL 만들기부터 DDL에도 붙습니다 · 감사 로그에 기록`);
  const last = row.locator('#sc-body tr').last();
  await expect(last.locator('td').nth(1)).toHaveText(pick.term);
  await expect(last.locator('td').nth(2)).toHaveText(pick.name);
  await expect(last.locator('td').nth(3)).toHaveText(pick.type);
  await expect(last.locator('td').nth(4)).toHaveText('필수');
  // 바로 저장(저장 바 아님)
  await expect(p.locator('#sb-msg')).not.toContainText('저장하지 않은 변경');
  const after = await colsNow();
  expect(after.cols.at(-1)).toMatchObject({ termId: pick.termId, term: pick.term, name: pick.name, type: pick.type, req: true });
  expect((await auditOf('설정 변경 — 시스템 컬럼 추가')).some((x) => x.why.includes(`사전 용어 ${pick.termId}`))).toBe(true);
  added = { termId: pick.termId, term: pick.term, name: pick.name, type: pick.type };
  // 다시 열면 그 용어는 ‘이미 있음’ + 고를 수 없음
  await p.locator('#sc-add').click();
  await d.getByLabel('찾기').fill(pick.name);
  const tr = d.locator('#scd-list tbody tr').filter({ hasText: pick.term });
  await expect(tr.locator('.badge')).toHaveText('이미 있음');
  await expect(tr.getByRole('radio')).toBeDisabled();
  await d.getByRole('button', { name: '취소' }).click();
});

test('[PH-R05][BH-settings-161] 행 빼기(×) — 바로 저장 · 감사 ‘시스템 컬럼 빼기’ · 토스트 + [되돌리기] · 포커스 [용어로 추가]', async ({ browser }) => {
  expect(added, '160이 더한 행').toBeTruthy();
  const p = await newPage(browser, 'tadm');
  const row = await openSys(p);
  const n = await row.locator('#sc-body tr').count();
  await row.getByRole('button', { name: `${added!.term} 빼기` }).click();
  await expect(row.locator('#sc-body tr')).toHaveCount(n - 1);
  await expect(p.locator('#sc-add')).toBeFocused();
  const t = toastWith(p, `시스템 컬럼 ‘${added!.term}’`);
  await expect(t.locator('.tx')).toHaveText(`시스템 컬럼 ‘${added!.term}’(${added!.name})을(를) 뺐습니다 — 모든 시스템의 물리 보기에서 바로 빠지고, 다음 DDL 만들기부터 DDL에서도 빠집니다 · 감사 로그에 기록`);
  expect((await colsNow()).cols.some((c) => c.name === added!.name)).toBe(false);
  expect((await auditOf('설정 변경 — 시스템 컬럼 빼기')).length).toBeGreaterThan(0);
  await t.getByRole('button', { name: '되돌리기' }).click();
  await expect(row.locator('#sc-body tr')).toHaveCount(n);
  await expect.poll(async () => (await colsNow()).cols.find((c) => c.name === added!.name)?.req).toBe(true);
});

test('[PH-R05][BH-settings-162] ‘제외할 테이블 유형’ — 저장 바 변경 1건(시스템) · [되돌리기]면 원래 값 · [저장]하면 남음', async ({ browser }) => {
  const p = await newPage(browser, 'tadm');
  await openSys(p);
  await p.locator('#sc-excl').selectOption('external,virtual');
  await expect(p.locator('#sb-msg')).toHaveText('저장하지 않은 변경 1건 · 시스템');
  await p.locator('#sb-revert').click();
  await expect(p.locator('#sc-excl')).toHaveValue('external');
  await p.locator('#sc-excl').selectOption('external,virtual');
  await p.locator('#sb-save').click();
  await expect(p.locator('#sb-msg')).toContainText('저장됨');
  expect((await colsNow()).excl).toEqual(['external', 'virtual']);
  await p.reload();
  await expect(p.locator('#sc-excl')).toHaveValue('external,virtual');
});

/* ================= 모델 › 시스템 컬럼 표시(BH-model-561) ================= */
test('[PH-R05][BH-model-561] 물리 · 통합 노드 ‘시스템 컬럼 <n> · <컬럼명>’ · 속성 그리드 시스템 행이 세트를 따르고, 제외 유형 엔터티는 ‘시스템 컬럼 제외 · 유형 외부’ · 이미 열린 모델도 세트 변경을 따름', async ({ browser }) => {
  const p = mod!;
  const cols = (await colsNow()).cols;
  const want = `시스템 컬럼 ${cols.length} · ${cols.map((c) => c.name).join(' · ')}`;
  await openModel(p, use, ORD.id!);
  await expect(node(p, '주문').locator('.sysc')).toHaveCount(0);
  await toView(p, 'P');
  await expect(node(p, '주문').locator('.sysc')).toHaveText(want);
  await expect(node(p, '외부연계').locator('.sysc')).toHaveText('시스템 컬럼 제외 · 유형 외부');
  await tab(p, `${TAG}_ORD_M`, `속성 ${ORD.attrs!.length}`);
  const sys = rp(p).locator('tr.ag-sys');
  await expect(sys).toHaveCount(cols.length);
  await expect(sys.first().locator('.badge')).toHaveText('시스템');
  await expect(sys.first().locator('.ag-n')).toHaveText(`${cols[0]!.name}${cols[0]!.term} · ${cols[0]!.type}`);
  await toView(p, 'A');
  await expect(node(p, '주문').locator('.sysc')).toHaveText(want);
  // 빼기가 이미 열린 모델에도 보임(TP5406-07) — 모델을 연 채로 다른 곳(API)에서 마지막 줄을 빼고 창으로 돌아오면(다시 열지 않음) n-1
  const lastCol = cols.at(-1)!;
  const cur = await colsNow();
  const del = await adm!.delete(`/api/v1/system-columns/cols/${lastCol.name}`, { headers: { 'If-Match': String(cur.rev) } });
  expect(del.status(), await del.text()).toBe(200);
  const less = cols.slice(0, -1);
  const lessText = `시스템 컬럼 ${less.length} · ${less.map((c) => c.name).join(' · ')}`;
  // 창으로 돌아옴 — 브라우저가 document에 쏘는 visibilitychange(bubbles — window까지)와 같게
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
  await expect(node(p, '주문').locator('.sysc')).toHaveText(lessText);
  await toView(p, 'P');
  await expect(node(p, '주문').locator('.sysc')).toHaveText(lessText);
  await tab(p, `${TAG}_ORD_M`, `속성 ${ORD.attrs!.length}`);
  await expect(rp(p).locator('tr.ag-sys')).toHaveCount(less.length);
  // 같은 브라우저의 다른 탭(설정)에서 [용어로 추가]하면 열린 모델이 바로 따른다(새로 고침 · 다시 열기 없음) — 방금 뺀 용어를 다시 더한다
  expect(lastCol.termId, '160이 사전 용어로 더한 줄').toBeTruthy();
  const a = await newPage(browser, 'tadm');
  await openModel(a, use, ORD.id!);
  await toView(a, 'P');
  await expect(node(a, '주문').locator('.sysc')).toHaveText(lessText);
  await tab(a, `${TAG}_ORD_M`, `속성 ${ORD.attrs!.length}`);
  await expect(rp(a).locator('tr.ag-sys')).toHaveCount(less.length);
  const s = await a.context().newPage();
  await openSys(s);
  await s.locator('#sc-add').click();
  const ad = dlg(s, '시스템 컬럼 추가 — 사전 표준 용어에서 고르기');
  await ad.getByLabel('찾기').fill(lastCol.name);
  await ad.getByRole('radio', { name: `${lastCol.term} 고르기` }).check();
  await ad.locator('#scd-go').click();
  await expect(ad).toHaveCount(0);
  await expect(node(a, '주문').locator('.sysc')).toHaveText(want);
  await expect(rp(a).locator('tr.ag-sys')).toHaveCount(cols.length);
  await s.close();
  // 제외 유형에서 ‘외부’를 빼면(없음) 외부연계에도 붙는다
  const c2 = await colsNow();
  expect((await adm!.put('/api/v1/system-columns', { headers: { 'If-Match': String(c2.rev) }, data: { excl: [] } })).status()).toBe(200);
  await openModel(p, use, EXT.id!);
  await toView(p, 'P');
  await expect(node(p, '외부연계').locator('.sysc')).toHaveText(`시스템 컬럼 ${c2.cols.length} · ${c2.cols.map((c) => c.name).join(' · ')}`);
  const c3 = await colsNow();
  expect((await adm!.put('/api/v1/system-columns', { headers: { 'If-Match': String(c3.rev) }, data: { excl: ['external'] } })).status()).toBe(200);
});

/* ================= 공통 엔터티 라이브러리(RP-R03) ================= */
test('[RP-R03][BH-model-548][BH-model-549] 엔터티 탭 라이브러리 줄 — 확정본 등록 · [공통 엔터티로 등록](확정 대기) · [등록 해제](해제 대기) · 토스트 + 실행 취소 · 서버 lib', async () => {
  const p = mod!;
  await openModel(p, src, LIBA.id!);
  await tab(p, '고객기본', '엔터티');
  await expect(rp(p).locator('#lib-st')).toHaveText('공통 엔터티 라이브러리: 등록됨 — 다른 업무 영역이 v1 확정본에서 참조로 가져올 수 있습니다');
  await expect(rp(p).locator('#lib-reg')).toHaveText('등록 해제');
  await expect(rp(p).locator('#lib-use')).toHaveText('사용처');
  // 등록 안 됨 → 등록(확정 대기)
  await openModel(p, src, LIBB.id!);
  await tab(p, '상품기본', '엔터티');
  await expect(rp(p).locator('#lib-st')).toHaveText('공통 엔터티 라이브러리: 등록 안 됨');
  await rp(p).locator('#lib-reg').click();
  const t = toastWith(p, '‘상품기본’을(를) 공통 엔터티로 등록했습니다');
  await expect(t.locator('.tx')).toHaveText('‘상품기본’을(를) 공통 엔터티로 등록했습니다 — 이 영역이 확정되면 다른 업무 영역이 라이브러리에서 참조로 가져올 수 있습니다');
  await expect(t.getByRole('button', { name: '실행 취소' })).toBeVisible();
  await expect(rp(p).locator('#lib-st')).toHaveText('공통 엔터티 라이브러리: 등록됨 확정 대기 — 이 영역이 확정되면 다른 업무 영역이 참조로 가져올 수 있습니다', { timeout: 15_000 });
  await expect(rp(p).locator('#lib-st .badge')).toHaveText('확정 대기');
  await expect(rp(p).locator('#lib-reg')).toHaveText('등록 해제');
  await expect.poll(async () => (await serverEnt(p, src, LIBB.id!))?.lib).toBe(true);
  // 확정본에 등록된 엔터티를 작업본에서 해제(사용처 없음) → 해제 대기
  await openModel(p, src, LIBC.id!);
  await tab(p, '지점기본', '엔터티');
  await rp(p).locator('#lib-reg').click();
  const u = toastWith(p, '‘지점기본’을(를) 공통 엔터티 라이브러리에서 뺐습니다');
  await expect(u.locator('.tx')).toHaveText('‘지점기본’을(를) 공통 엔터티 라이브러리에서 뺐습니다');
  await expect(u.getByRole('button', { name: '실행 취소' })).toBeVisible();
  await expect(rp(p).locator('#lib-st')).toHaveText('공통 엔터티 라이브러리: 등록 해제 확정 대기 — 이 영역이 확정될 때까지는 v1 확정본의 등록이 유지됩니다', { timeout: 15_000 });
  await expect.poll(async () => (await serverEnt(p, src, LIBC.id!))?.lib).toBeUndefined();
  const lib = await libNow(p.request);
  expect(lib.find((x) => x.entityId === LIBB.id)).toMatchObject({ pending: true, reg: false });
  expect(lib.find((x) => x.entityId === LIBC.id)).toMatchObject({ unreg: true, reg: true });
});

test('[RP-R03][BH-model-550][BH-model-551][BH-model-562] 더 보기 › 라이브러리 창 — 표 · 확정 대기 · 해제 대기 · [참조로 가져오기] · Esc · 포커스 가둠 · [더 보기]로 복귀', async () => {
  const p = mod!;
  await openModel(p, use, ORD.id!);
  const lib = await libNow(p.request);
  const more = p.locator('#content .actions').getByRole('button', { name: '더 보기' });
  await more.click();
  await p.getByRole('menuitem', { name: '공통 엔터티 라이브러리' }).click();
  const d = dlg(p, `공통 엔터티 라이브러리 — ${lib.length}개`);
  await expect(d).toBeVisible();
  await expect(d.locator('thead th')).toHaveText(['엔터티', '원본 영역', '원본 확정본', '사용처', '변경 알림', '']);
  const row = (eid: string) => d.locator(`tr[data-lib="${src}|${eid}"]`);
  await expect(row(LIBA.id!).locator('td').nth(0)).toHaveText(`고객기본 ${TAG}_CUST_M`);
  await expect(row(LIBA.id!).locator('td').nth(1)).toHaveText(`원본 ${TAG}`);
  await expect(row(LIBA.id!).locator('td').nth(2)).toHaveText('v1');
  await expect(row(LIBA.id!).locator('td').nth(3)).toHaveText('없음');
  await expect(row(LIBA.id!).locator('td').nth(4)).toHaveText('—');
  await expect(row(LIBA.id!).getByRole('button', { name: '참조로 가져오기' })).toBeVisible();
  // 원본 작업본에서만 등록 = 확정 대기(가져오기 없음)
  await expect(row(LIBB.id!).locator('td').nth(5)).toHaveText('확정 대기');
  await expect(row(LIBB.id!).getByRole('button')).toHaveCount(0);
  // 작업본에서 해제 = 해제 대기 배지(확정 전까지 가져올 수 있음)
  await expect(row(LIBC.id!).locator('td').nth(0).locator('.badge')).toHaveText('해제 대기');
  await expect(row(LIBC.id!).getByRole('button', { name: '참조로 가져오기' })).toBeVisible();
  // 창 공통: Tab · Shift+Tab은 창 안에서만, Esc = 닫고 [더 보기]로(연 메뉴 항목은 사라짐)
  for (let i = 0; i < 6; i++) {
    await p.keyboard.press('Tab');
    expect(await d.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  }
  await p.keyboard.press('Shift+Tab');
  expect(await d.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await p.keyboard.press('Escape');
  await expect(d).toHaveCount(0);
  await expect(more).toBeFocused();
  // [참조로 가져오기] — 원본 최신 확정본(v1)에서
  await more.click();
  await p.getByRole('menuitem', { name: '공통 엔터티 라이브러리' }).click();
  await row(LIBA.id!).getByRole('button', { name: '참조로 가져오기' }).click();
  await expect(d).toHaveCount(0);
  await expect(toastWith(p, `‘고객기본’을(를) 원본 ${TAG} v1 확정본에서 참조로 가져왔습니다`)).toBeVisible();
  await saved(p);
  await expect.poll(async () => (await serverEnt(p, use, LIBA.id!))?.ref ?? (await serverEnt(p, use, `${LIBA.id}`))?.ref, { timeout: 15_000 }).toBeTruthy();
  await expect
    .poll(async () => (await libNow(p.request)).find((x) => x.entityId === LIBA.id)?.uses.map((x) => [x.areaId, x.ver]), { timeout: 15_000 })
    .toEqual([[use, 1]]);
  // 다시 열면 ‘참조 중’ + 사용처 ‘사용 <TAG> v1’
  await more.click();
  await p.getByRole('menuitem', { name: '공통 엔터티 라이브러리' }).click();
  await expect(row(LIBA.id!).locator('td').nth(5)).toHaveText('참조 중');
  await expect(row(LIBA.id!).locator('td').nth(3)).toHaveText(`사용 ${TAG} v1`);
  await d.getByRole('button', { name: '닫기' }).click();
  await expect(more).toBeFocused();
});

test('[RP-R03][BH-model-549][BH-model-550][BH-model-562] 사용처가 있으면 [등록 해제] 거부 토스트 · [사용처]로 열면 그 행 강조, 닫으면 [사용처]로', async () => {
  const p = mod!;
  await openModel(p, src, LIBA.id!);
  await tab(p, '고객기본', '엔터티');
  await rp(p).locator('#lib-reg').click();
  await expect(toastWith(p, '다른 업무 영역 1곳이 참조 중이라').locator('.tx')).toHaveText('다른 업무 영역 1곳이 참조 중이라 등록을 해제할 수 없습니다 — [사용처]에서 참조하는 영역을 확인하세요');
  expect((await serverEnt(p, src, LIBA.id!))?.lib).toBe(true);
  // 서버도 같은 판정(409 LIBRARY_IN_USE)
  const r = await p.request.delete(`/api/v1/areas/${src}/entity-library/${LIBA.id}`, { headers: { 'idempotency-key': randomUUID() } });
  expect(r.status()).toBe(409);
  expect(((await r.json()) as { code: string }).code).toBe('LIBRARY_IN_USE');
  const useBtn = rp(p).locator('#lib-use');
  await useBtn.click();
  const d = p.getByRole('dialog', { name: /^공통 엔터티 라이브러리 — \d+개$/ });
  await expect(d.locator(`tr[data-lib="${src}|${LIBA.id}"]`)).toHaveClass(/hl/);
  await expect(d.locator(`tr[data-lib="${src}|${LIBA.id}"] td`).nth(5)).toHaveText('이 영역의 원본');
  await expect(d.locator(`tr[data-lib="${src}|${LIBB.id}"] td`).nth(5)).toHaveText('이 영역의 원본 확정 대기');
  await p.keyboard.press('Escape');
  await expect(d).toHaveCount(0);
  await expect(useBtn).toBeFocused();
});

test('[RP-R03][BH-model-552][BH-model-551][BH-model-562] 원본 새 확정본 — 열 때 토스트 + [라이브러리 열기] · ‘갱신 필요’ · ‘알림 1곳’ · [원본 v2로 갱신] · 닫으면 [더 보기]로', async () => {
  const p = mod!;
  await confirmAndNext(src, `406 원본 v2 ${TAG}`);
  await openModel(p, use, ORD.id!);
  const t = toastWith(p, '공통 엔터티 1개(고객기본)의 원본에 새 확정본이 있습니다');
  await expect(t.locator('.tx')).toHaveText('공통 엔터티 1개(고객기본)의 원본에 새 확정본이 있습니다 — 갱신하면 속성이 새 확정본으로 바뀝니다', { timeout: 30_000 });
  await t.getByRole('button', { name: '라이브러리 열기' }).click();
  const d = p.getByRole('dialog', { name: /^공통 엔터티 라이브러리 — \d+개$/ });
  const row = (eid: string) => d.locator(`tr[data-lib="${src}|${eid}"]`);
  await expect(row(LIBA.id!).locator('td').nth(2)).toHaveText('v2');
  await expect(row(LIBA.id!).locator('td').nth(3)).toHaveText(`사용 ${TAG} v1 갱신 필요`);
  await expect(row(LIBA.id!).locator('td').nth(4)).toHaveText('알림 1곳');
  // 확정으로 상품기본은 가져올 수 있게, 지점기본(사용처 없음)은 라이브러리에서 빠짐
  await expect(row(LIBB.id!).getByRole('button', { name: '참조로 가져오기' })).toBeVisible();
  await expect(row(LIBC.id!)).toHaveCount(0);
  await p.keyboard.press('Escape');
  await expect(d).toHaveCount(0);
  await expect(p.locator('#content .actions').getByRole('button', { name: '더 보기' })).toBeFocused();
  // [원본 v2로 갱신] = 참조 갱신과 같음
  await p.locator('#content .actions').getByRole('button', { name: '더 보기' }).click();
  await p.getByRole('menuitem', { name: '공통 엔터티 라이브러리' }).click();
  await row(LIBA.id!).getByRole('button', { name: '원본 v2로 갱신' }).click();
  await expect(toastWith(p, '‘고객기본’ 참조를 v1 → v2 확정본으로 갱신했습니다')).toBeVisible();
  await expect.poll(async () => (await libNow(p.request)).find((x) => x.entityId === LIBA.id)?.uses.map((x) => [x.ver, x.stale]), { timeout: 15_000 }).toEqual([[2, false]]);
});

/* ================= [+ UK] 묶기(LG-R05) ================= */
test('[LG-R05][BH-model-553][BH-model-554][BH-model-562] UK 묶기 창 — 고른 컬럼 없음 · PK와 같음 · 같은 UK(순서 무관) 흐리게 + 이유, [UK 만들기] → UK 행 · 토스트 + 실행 취소 · 저장', async () => {
  const p = mod!;
  await openModel(p, use, ORD.id!);
  await toView(p, 'P');
  const body = await tab(p, `${TAG}_ORD_M`, '제약·인덱스');
  const add = body.locator('#uk-add');
  await add.click();
  const d = p.getByRole('dialog', { name: `UK 묶기 — ${TAG}_ORD_M` });
  await expect(d.getByRole('checkbox', { name: 'ORD_NO 고르기' })).toBeFocused();
  const go = d.locator('#ukd-go');
  await expect(go).toHaveAttribute('aria-disabled', 'true');
  await expect(go).toHaveAttribute('title', '컬럼을 하나 이상 고르세요');
  await expect(d.locator('#ukd-msg')).toHaveText('');
  await d.getByRole('checkbox', { name: 'ORD_NO 고르기' }).check();
  await expect(go).toHaveAttribute('title', 'PK와 같은 컬럼 묶음입니다 — UK로 따로 만들 필요가 없습니다');
  await expect(d.locator('#ukd-msg')).toHaveText('PK와 같은 컬럼 묶음입니다 — UK로 따로 만들 필요가 없습니다');
  await d.getByRole('checkbox', { name: 'ORD_NO 고르기' }).uncheck();
  await d.getByRole('checkbox', { name: 'TELNO 고르기' }).check();
  await d.getByRole('checkbox', { name: 'ORD_DT 고르기' }).check();
  await expect(d.locator('#ukd-cols')).toHaveText('TELNO, ORD_DT');
  await expect(go).not.toHaveAttribute('aria-disabled', 'true');
  await go.click();
  await expect(d).toHaveCount(0);
  const t = toastWith(p, /^UK .+_UK1\(TELNO, ORD_DT\)를 만들었습니다/);
  await expect(t.locator('.tx')).toHaveText(/^UK \S+_UK1\(TELNO, ORD_DT\)를 만들었습니다 · 이름은 명명 템플릿을 따릅니다$/);
  await expect(t.getByRole('button', { name: '실행 취소' })).toBeVisible();
  const ukName = ((await t.locator('.tx').textContent()) ?? '').match(/^UK (\S+)\(/)![1]!;
  const ukRow = body.locator('#cons tr[data-kind="UK"]').filter({ hasText: ukName });
  await expect(ukRow.locator('td').nth(2)).toHaveText('TELNO, ORD_DT');
  await saved(p);
  expect((await serverEnt(p, use, ORD.id!))?.uks).toEqual([[id('o3'), id('o2')]]);
  // 같은 묶음(순서 무관) — 이미 있는 UK
  await add.click();
  await d.getByRole('checkbox', { name: 'ORD_DT 고르기' }).check();
  await d.getByRole('checkbox', { name: 'TELNO 고르기' }).check();
  await expect(go).toHaveAttribute('title', `이미 같은 UK(${TAG}_ORD_M_UK1)가 있습니다`);
  await go.click({ force: true });
  await expect(d.locator('#ukd-msg')).toHaveText(`이미 같은 UK(${TAG}_ORD_M_UK1)가 있습니다`);
  // [취소] = 닫고 [+ UK]로
  await d.getByRole('button', { name: '취소' }).click();
  await expect(d).toHaveCount(0);
  await expect(add).toBeFocused();
});

/* ================= 보안 ‘변경’ 직접 지정(LG-R10) ================= */
test('[LG-R10][BH-model-555][BH-model-556][BH-model-557] 보안 탭 ‘변경’ → 창 — [저장] 때 칸별 오류(aria-invalid 함께) · 고친 칸만 지움 · 경고 글 · 저장하면 ‘직접 지정’ 배지(사유 제목) · 토스트', async () => {
  const p = mod!;
  await openModel(p, use, ORD.id!);
  const body = await tab(p, '주문', '보안');
  const tel = body.locator(`tr[data-sec-row="${id('o3')}"]`);
  await expect(tel).toContainText('일반 개인정보', { timeout: 15_000 });
  await expect(body.getByRole('button', { name: /보안 속성 변경$/ })).toHaveCount(ORD.attrs!.length);
  await tel.getByRole('button', { name: '전화번호 보안 속성 변경' }).click();
  const d = p.getByRole('dialog', { name: '전화번호 보안 속성 직접 지정' });
  await expect(d.locator('#secd-sec')).toBeFocused();
  await expect(d).toContainText('주문.전화번호 — 도메인 값: 개인정보 구분 일반 개인정보 · 암호화 없음');
  // 약하게 + 사유 없음 → 두 칸 오류, 첫 칸 포커스
  await d.locator('#secd-sec').selectOption('none');
  await expect(d.locator('#secd-basis')).toHaveAttribute('readonly', '');
  await d.locator('#secd-go').click();
  await expect(d.locator('#secd-sec')).toHaveAttribute('aria-invalid', 'true');
  await expect(d.locator('#secd-sec-e')).toHaveText('도메인보다 약하게 바꿀 수 없습니다 — 도메인 값: 일반 개인정보');
  await expect(d.locator('#secd-sec')).toBeFocused();
  // 버튼은 흐리게 하지 않는다
  await expect(d.locator('#secd-go')).not.toHaveAttribute('aria-disabled', 'true');
  // 그 칸을 고치면 그 칸의 문구 · aria-invalid만 함께 사라진다
  await d.locator('#secd-sec').selectOption('sensitive');
  await expect(d.locator('#secd-sec')).not.toHaveAttribute('aria-invalid', 'true');
  await expect(d.locator('#secd-sec-e')).toHaveCount(0);
  await expect(d.locator('#secd-warn')).toHaveText('민감정보인데 암호화가 없음 — 모델 검증에서 경고합니다');
  await d.locator('#secd-go').click();
  await expect(d.locator('#secd-why')).toHaveAttribute('aria-invalid', 'true');
  await expect(d.locator('#secd-why-e')).toHaveText('도메인과 다르게 정하는 사유를 적으세요');
  await expect(d.locator('#secd-why')).toBeFocused();
  await d.locator('#secd-basis').fill('가'.repeat(501));
  await d.locator('#secd-why').fill('나'.repeat(501));
  await d.locator('#secd-go').click();
  await expect(d.locator('#secd-basis-e')).toHaveText('법정 근거는 500자까지입니다');
  await expect(d.locator('#secd-why-e')).toHaveText('사유는 500자까지입니다');
  await d.locator('#secd-basis').fill('개인정보 보호법 제23조');
  await expect(d.locator('#secd-basis')).not.toHaveAttribute('aria-invalid', 'true');
  await expect(d.locator('#secd-why')).toHaveAttribute('aria-invalid', 'true');
  await d.locator('#secd-enc').selectOption('one');
  await expect(d.locator('#secd-warn')).toHaveText('');
  await d.locator('#secd-why').fill('건강 기록과 함께 쓴다');
  await d.locator('#secd-go').click();
  await expect(d).toHaveCount(0);
  const t = toastWith(p, '‘전화번호’ 보안 속성을 직접 지정했습니다');
  await expect(t.locator('.tx')).toHaveText('‘전화번호’ 보안 속성을 직접 지정했습니다 — 확정 결재에서 DA가 확인합니다');
  await expect(t.getByRole('button', { name: '실행 취소' })).toBeVisible();
  await expect(tel).toContainText('민감정보');
  const badge = tel.locator('.badge.b-warning');
  await expect(badge).toHaveText('직접 지정');
  await expect(badge).toHaveAttribute('title', '사유: 건강 기록과 함께 쓴다');
  await saved(p);
  expect((await serverEnt(p, use, ORD.id!))?.attrs.find((a) => a.id === id('o3'))?.sec).toEqual({ kind: 'sensitive', enc: 'one', basis: '개인정보 보호법 제23조', why: '건강 기록과 함께 쓴다' });
  // 고유식별 ↔ 민감 · 암호화 없애기
  const rrn = body.locator(`tr[data-sec-row="${id('o4')}"]`);
  await rrn.getByRole('button', { name: '주민번호 보안 속성 변경' }).click();
  const d2 = p.getByRole('dialog', { name: '주민번호 보안 속성 직접 지정' });
  await d2.locator('#secd-sec').selectOption('sensitive');
  await d2.locator('#secd-enc').selectOption('none');
  await d2.locator('#secd-why').fill('시험');
  await d2.locator('#secd-go').click();
  await expect(d2.locator('#secd-sec-e')).toHaveText('고유식별정보와 민감정보는 서로 바꿀 수 없습니다 — 도메인(고유식별정보)을 고치세요');
  await expect(d2.locator('#secd-enc-e')).toHaveText('도메인에서 정한 암호화를 없앨 수 없습니다 — 도메인 값: 양방향');
  // 도메인과 같은 값 = 직접 지정하지 않음
  await d2.locator('#secd-sec').selectOption('unique');
  await d2.locator('#secd-enc').selectOption('two');
  await d2.locator('#secd-why').fill('');
  await d2.locator('#secd-go').click();
  await expect(d2).toHaveCount(0);
  await expect(toastWith(p, '도메인 값과 같아 직접 지정하지 않았습니다')).toBeVisible();
  expect((await serverEnt(p, use, ORD.id!))?.attrs.find((a) => a.id === id('o4'))?.sec).toBeUndefined();
});

test('[LG-R10][BH-model-558][BH-model-562] [도메인으로 되돌리기] — 도메인 값 · 출처 · 배지 · 법정 근거 사라짐 · 토스트 + 실행 취소, Esc는 닫고 ‘변경’으로', async () => {
  const p = mod!;
  await openModel(p, use, ORD.id!);
  const body = await tab(p, '주문', '보안');
  const tel = body.locator(`tr[data-sec-row="${id('o3')}"]`);
  const chg = tel.getByRole('button', { name: '전화번호 보안 속성 변경' });
  await chg.click();
  const d = p.getByRole('dialog', { name: '전화번호 보안 속성 직접 지정' });
  await p.keyboard.press('Escape');
  await expect(d).toHaveCount(0);
  await expect(chg).toBeFocused();
  await chg.click();
  await d.locator('#secd-back').click();
  await expect(d).toHaveCount(0);
  const t = toastWith(p, '‘전화번호’ 보안 속성을 도메인 값으로 되돌렸습니다');
  await expect(t.locator('.tx')).toHaveText('‘전화번호’ 보안 속성을 도메인 값으로 되돌렸습니다');
  await expect(t.getByRole('button', { name: '실행 취소' })).toBeVisible();
  await expect(tel).toContainText('일반 개인정보');
  await expect(tel).toContainText('도메인 상속');
  await expect(tel.locator('.badge.b-warning')).toHaveCount(0);
  await saved(p);
  expect((await serverEnt(p, use, ORD.id!))?.attrs.find((a) => a.id === id('o3'))?.sec).toBeUndefined();
});

/* ================= 논리 변경 반영 미리보기(PH-R02) ================= */
test('[PH-R02][BH-model-560] 조회 역할(tview) — 미리보기는 보이고 [반영] 없음', async ({ browser }) => {
  // 물리 기준을 맞춘 뒤 논리 변경 한 건(속성 추가)을 공동 편집으로
  await reflectPhysFor(mod!.request, use, await verOf(mod!.request, use));
  await seed(mod!, use, (w) => addAttr(w, ORD.id!, at('o5', '배송메모', 'DLVR_MEMO', { len: 200 })));
  const v = await newPage(browser, 'tview');
  await openModel(v, use, ORD.id!);
  await toView(v, 'P');
  await expect(v.locator('#ban-sync')).toBeVisible({ timeout: 30_000 });
  await v.locator('#sync-prev').click();
  const d = v.getByRole('dialog', { name: /^물리에 반영 미리보기 — 논리 변경 \d+건$/ });
  await expect(d).toBeVisible();
  await expect(d.locator('#syp-go')).toHaveCount(0);
  await expect(d.getByRole('button', { name: '닫기' })).toBeVisible();
});

test('[PH-R02][BH-model-560] 편집 역할은 있는데 막힘(담당 시스템 밖 모델러 tmodin) — [반영] 흐리게(aria-disabled) + 이유, 누르면 창 아래 이유 · 반영하지 않음', async ({ browser }) => {
  // 막힘을 실제 흐름으로 — tadm이 tmodin(모델러)의 담당 시스템을 다른 시스템으로 바꾼다(높은 역할 아님 → 바로 적용, model-g6b05 362와 같은 꼴). 끝에 ERP로 되돌린다.
  // (결재 중 · 확정본은 반영 대기가 있으면 신청이 막혀(rules model-check syncPend block) 대기를 가진 채 만들 수 없다)
  if (!(await adm!.get('/api/v1/systems/RQMS')).ok()) {
    const r = await adm!.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code: 'RQMS', name: '품질관리', dbms: 'Oracle', dbmsVersion: '19c', schema: 'rqms' } });
    expect(r.status(), `시스템 RQMS — ${await r.text()}`).toBe(201);
  }
  const r = await adm!.patch('/api/v1/users/tmodin', { headers: { 'idempotency-key': randomUUID() }, data: { systems: ['RQMS'] } });
  expect(r.status(), `담당 시스템 바꿈 — ${await r.text()}`).toBe(200);
  try {
    const why = '담당 시스템이 아니라 편집할 수 없습니다';
    const v = await newPage(browser, 'tmodin');
    await openModel(v, use, ORD.id!);
    await toView(v, 'P');
    // 띠가 둘(조회 전용 — 담당 시스템 밖 · 논리 변경 대기)이라 접혀 있다 — 펼친다
    await expect(v.locator('#cv-banner')).toContainText(`조회 전용 — 내 담당 시스템(품질관리)에 통합ERP가 없습니다.`, { timeout: 30_000 });
    await expect(v.locator('#ban-sync')).toBeAttached({ timeout: 30_000 });
    if (!(await v.locator('#ban-sync').isVisible())) await v.locator('#ban-toggle').click();
    await expect(v.locator('#ban-sync')).toBeVisible();
    await v.locator('#sync-prev').click();
    const d = v.getByRole('dialog', { name: /^물리에 반영 미리보기 — 논리 변경 \d+건$/ });
    await expect(d).toBeVisible();
    const go = d.locator('#syp-go');
    await expect(go).toHaveAttribute('aria-disabled', 'true');
    await expect(go).toHaveAttribute('title', why);
    await expect(go).toHaveClass(/disabled/);
    await expect(d.locator('#syp-msg')).toHaveText('');
    await go.click({ force: true });
    await expect(d.locator('#syp-msg')).toHaveText(why);
    await expect(d).toBeVisible();
    await expect(toastWith(v, '물리에 반영했습니다')).toHaveCount(0);
    await v.keyboard.press('Escape');
    await expect(v.locator('#ban-sync')).toBeVisible();
  } finally {
    const back = await adm!.patch('/api/v1/users/tmodin', { headers: { 'idempotency-key': randomUUID() }, data: { systems: ['ERP'] } });
    expect(back.status(), `담당 시스템 되돌림 — ${await back.text()}`).toBe(200);
  }
});

test('[PH-R02][BH-model-559][BH-model-562] [반영 미리보기] — 종류별 표(작업 배지 · <엔터티>.<속성> · 변경) · Esc는 [반영 미리보기]로 · [반영 (n건)] = [물리에 반영]', async () => {
  const p = mod!;
  await openModel(p, use, ORD.id!);
  await toView(p, 'P');
  await expect(p.locator('#ban-sync')).toBeVisible({ timeout: 30_000 });
  const n = Number(((await p.locator('#ban-sync-t b').textContent()) ?? '').match(/논리 변경 (\d+)건/)![1]);
  const prev = p.locator('#sync-prev');
  await prev.click();
  const d = p.getByRole('dialog', { name: `물리에 반영 미리보기 — 논리 변경 ${n}건` });
  await expect(d).toBeVisible();
  const g = d.locator('[data-g="A"]');
  await expect(g.locator('.section-t')).toHaveText('속성(컬럼) 1');
  await expect(g.locator('thead th')).toHaveText(['작업', '대상', '변경']);
  const r = g.locator('tbody tr').filter({ hasText: '주문.배송메모' });
  await expect(r.locator('.badge')).toHaveText('추가');
  await expect(r.locator('.badge')).toHaveClass(/b-success/);
  await expect(d.locator('#syp-go')).toHaveText(`반영 (${n}건)`);
  await p.keyboard.press('Escape');
  await expect(d).toHaveCount(0);
  await expect(prev).toBeFocused();
  await prev.click();
  await d.locator('#syp-go').click();
  await expect(d).toHaveCount(0);
  const t = toastWith(p, `논리 변경 ${n}건을 물리에 반영했습니다`);
  await expect(t.locator('.tx')).toHaveText(`논리 변경 ${n}건을 물리에 반영했습니다 — 물리 보기 · DDL이 지금 논리 모델과 같습니다`);
  await expect(t.getByRole('button', { name: '실행 취소' })).toBeVisible();
  await expect(p.locator('#ban-sync')).toHaveCount(0);
});

/* ================= 권한(33-w2-mockup §2 · R-17) ================= */
test('[R-17][BH-model-548][BH-model-551][BH-model-553][BH-model-555] 결재 중(지금 막힘) — 등록 · ‘변경’ · [+ UK] · [참조로 가져오기] 흐리게 + 이유(누르면 이유)', async () => {
  const p = mod!;
  const why = '검토 중이라 편집할 수 없습니다';
  await openModel(p, rev, RV.id!);
  await tab(p, '검토주문', '엔터티');
  const reg = rp(p).locator('#lib-reg');
  await expect(reg).toHaveAttribute('aria-disabled', 'true');
  await expect(reg).toHaveAttribute('title', why);
  await reg.click({ force: true });
  await expect(toastWith(p, why)).toBeVisible();
  const sec = await tab(p, '검토주문', '보안');
  const chg = sec.getByRole('button', { name: '검토번호 보안 속성 변경' });
  await expect(chg).toHaveAttribute('aria-disabled', 'true');
  await expect(chg).toHaveAttribute('title', why);
  // 흐리게가 실제로 보인다(TP5406-05) — 공용 dim 규칙(비활성 글자 gray-700 · not-allowed · 밑줄 없음), 활성 링크 색(accent)이 아님
  await expect(chg).toHaveClass(/(^|\s)dim(\s|$)/);
  const look = await chg.evaluate((el) => {
    const s = getComputedStyle(el);
    const probe = (v: string) => {
      const x = document.createElement('span');
      x.style.color = `var(${v})`;
      document.body.append(x);
      const c = getComputedStyle(x).color;
      x.remove();
      return c;
    };
    return { cursor: s.cursor, deco: s.textDecorationLine, gray: s.color === probe('--ds-gray-700'), accent: s.color === probe('--accent') };
  });
  expect(look).toEqual({ cursor: 'not-allowed', deco: 'none', gray: true, accent: false });
  await chg.click({ force: true });
  await expect(p.getByRole('dialog', { name: '검토번호 보안 속성 직접 지정' })).toHaveCount(0);
  await toView(p, 'P');
  const cons = await tab(p, `${TAG}_RV_M`, '제약·인덱스');
  await expect(cons.locator('#uk-add')).toHaveAttribute('aria-disabled', 'true');
  await expect(cons.locator('#uk-add')).toHaveAttribute('title', why);
  await cons.locator('#uk-add').click({ force: true });
  await expect(toastWith(p, why).last()).toBeVisible();
  await expect(p.getByRole('dialog', { name: /^UK 묶기/ })).toHaveCount(0);
  await p.locator('#content .actions').getByRole('button', { name: '더 보기' }).click();
  await p.getByRole('menuitem', { name: '공통 엔터티 라이브러리' }).click();
  const d = p.getByRole('dialog', { name: /^공통 엔터티 라이브러리 — \d+개$/ });
  const imp = d.locator(`tr[data-lib="${src}|${LIBB.id}"]`).getByRole('button', { name: '참조로 가져오기' });
  await expect(imp).toHaveAttribute('aria-disabled', 'true');
  await expect(imp).toHaveAttribute('title', why);
  await imp.click({ force: true });
  await expect(d.locator('#libd-msg')).toHaveText(why);
  await expect(d).toBeVisible();
  await p.keyboard.press('Escape');
});

test('[R-17][BH-model-548][BH-model-550][BH-model-551][BH-model-553][BH-model-555] 조회 역할(tview) — 등록 · ‘변경’ · [+ UK] · 가져오기 버튼 없음, [사용처] · 창은 보임 · 서버 거부 사유', async ({ browser }) => {
  const v = await newPage(browser, 'tview');
  await openModel(v, src, LIBB.id!);
  await tab(v, '상품기본', '엔터티');
  await expect(rp(v).locator('#lib-st')).toContainText('공통 엔터티 라이브러리: 등록됨');
  await expect(rp(v).locator('#lib-reg')).toHaveCount(0);
  await expect(rp(v).locator('#lib-use')).toBeVisible();
  await openModel(v, use, ORD.id!);
  const sec = await tab(v, '주문', '보안');
  await expect(sec.getByRole('button', { name: /보안 속성 변경$/ })).toHaveCount(0);
  await toView(v, 'P');
  const cons = await tab(v, `${TAG}_ORD_M`, '제약·인덱스');
  await expect(cons.locator('#uk-add')).toHaveCount(0);
  await v.locator('#content .actions').getByRole('button', { name: '더 보기' }).click();
  await v.getByRole('menuitem', { name: '공통 엔터티 라이브러리' }).click();
  const d = v.getByRole('dialog', { name: /^공통 엔터티 라이브러리 — \d+개$/ });
  await expect(d.locator('tbody tr').first()).toBeVisible();
  await expect(d.locator('tbody').getByRole('button')).toHaveCount(0);
  await v.keyboard.press('Escape');
  // 서버도 같은 권한을 다시 검사 — 등록 API 403 · 공동 편집 쓰기(UK) 거부 사유
  const r = await v.request.put(`/api/v1/areas/${use}/entity-library/${ORD.id}`, { headers: { 'idempotency-key': randomUUID() } });
  expect(r.status()).toBe(403);
  // F-1691: 넓은 ^FORBIDDEN 대신 정확한 거부 코드 · 안내 문구(권한 model.edit = 모델러 · 업무 담당자, PERMS 명사구 그대로 — guards.ts 판정 ②)
  expect(await r.json()).toMatchObject({ code: 'FORBIDDEN', message: '모델러 · 업무 담당자만 할 수 있습니다 — 모델 편집 · 표준 맞추기 · DDL 가져오기' });
  // 같은 역할(조회)은 시스템 설정도 열 수 없다 — 403 화면(need=Admin)
  const s = await newPage(browser, 'tview');
  await s.goto('/settings#sys');
  await expect(s).toHaveURL(/\/error\?code=403&need=Admin&what=/);
  await expect(s.locator('.st-pane')).toHaveCount(0);
  await s.close();
  const c = await docClient(v, use);
  try {
    transactAtomic(c.doc, (w) => setEntityKeys(w, ORD.id!, { uks: [[id('o2')]] }));
    await waitUntil(() => c.of('reject').length > 0, 15_000, '조회 역할 쓰기 거부');
    expect((c.of('reject')[0] as unknown as { reason: string }).reason).toBe('read-only');
  } finally {
    c.destroy();
  }
  expect((await serverEnt(mod!, use, ORD.id!))?.uks).toEqual([[id('o3'), id('o2')]]);
});

test('[R-17][BH-model-548][BH-model-553][BH-model-555] 참조 엔터티 — 라이브러리 줄 · ‘변경’ 없음, [+ UK]는 흐리게 + ‘원본(공통)에서만 수정’ 이유', async () => {
  const p = mod!;
  const refId = (await (async () => {
    const c = await docClient(p, use);
    try {
      return liveItems(c.doc).entities.find((e) => e.ref?.id === LIBA.id)!.id;
    } finally {
      c.destroy();
    }
  })());
  await openModel(p, use, refId);
  await tab(p, '고객기본', '엔터티');
  await expect(rp(p).locator('#lib-st')).toHaveCount(0);
  const sec = await tab(p, '고객기본', '보안');
  await expect(sec.getByRole('button', { name: /보안 속성 변경$/ })).toHaveCount(0);
  await toView(p, 'P');
  const cons = await tab(p, `${TAG}_CUST_M`, '제약·인덱스');
  await expect(cons.locator('#uk-add')).toHaveAttribute('title', '‘고객기본’은(는) 공통 영역의 참조 엔터티입니다 — 원본(공통)에서만 수정할 수 있습니다');
});

/* ================= 빈 세트(BH-settings-159) — 마지막(세트를 모두 뺀다 · DB는 시나리오 훅이 되돌린다) ================= */
test('[PH-R05][BH-settings-159] 모두 빼면 ‘시스템 컬럼이 없습니다 — [용어로 추가]로 사전 표준 용어를 고르세요’', async ({ browser }) => {
  for (const c of (await colsNow()).cols) {
    const cur = await colsNow();
    const r = await adm!.delete(`/api/v1/system-columns/cols/${c.name}`, { headers: { 'If-Match': String(cur.rev) } });
    expect(r.status(), await r.text()).toBe(200);
  }
  const p = await newPage(browser, 'tadm');
  await p.goto('/settings?sys=ERP#sys');
  await expect(p.locator('#sc-body tr')).toHaveText(['시스템 컬럼이 없습니다 — [용어로 추가]로 사전 표준 용어를 고르세요'], { timeout: 30_000 });
});
