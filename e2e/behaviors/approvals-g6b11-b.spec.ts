// T-P2-G6B11 P2 끝 관문 보강 — 결재함(approvals) 모델 확정 문서 동작 E2E(QA). 사전 문서 행은 approvals-g6b11.spec.ts.
// 기대 근거(목업 = 사양 — 구현에서 베끼지 않는다): docs/impl/trace/behaviors/approvals.json 각 행 expected ·
//   docs/ux/mockups/approvals.html(링크 줄 719 · 결재 중 안내 521 · 모델 검사 466 ~ 467 · 제출 사본 항목 586 ~ 606 · 변경 비교 620 ~ 628 ·
//   바닥 703 ~ 709 · 승인 창 확인 체크 755 · 승인 실행 889 ~ 895 · 결과 922).
// 데이터: 업무 영역(tadm API) · 모델 내용(tmod collab 연결 — 서버 쓰기 검증을 거치는 실제 편집 경로) · 용어 신청(tmod 사전 화면) · 확정 신청(신청자 세션 API) ·
//   준비 단계 결재(API). 화면 동작 행은 결재함 화면으로 확인한다. DB 직접 쓰기 없음.
// 단계가 이어진다(v1 신청 → 결재 → 확정 → v2 신청). 한 시험이 실패해도 뒤 시험이 돌게: 이 파일은 실행의 첫 작업자에서만 DB를 시드로 되돌리고,
//   준비 상태를 test-results/g6b11-b-state.json(같은 실행 = 같은 부모 프로세스)에 남겨 작업자가 다시 떠도 이어 쓴다. 준비 단계는 서버 상태를 다시 읽어 확인한다.
// 구현이 기대와 다르면 실패로 둔다(skip · fixme · 기대 완화 없음).
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { addAttr, addEntity, attrsOf, deleteEntity, type YMap } from '../../packages/model-doc/src/index';
import { acquireDbLock } from '../fixtures/db-lock';
import { databaseUrl, dbName, resetDbUnder } from '../fixtures/scenario-db';
import { CollabClient, sidOf, stopCollab, waitUntil, type CollabHandle } from '../scenarios/collab-server';
import { basketWords, collabEnvProblem, getDoc, openDoc, openNewForm, startFixedCollab, testPassword } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'only-on-failure', video: 'off', actionTimeout: 15_000 });
test.setTimeout(300_000);

const TAG = 'G6B11';
const ROOT = resolve(__dirname, '../..');
const STATE_FILE = resolve(ROOT, 'test-results/g6b11-b-state.json');
type Id = 'tadm' | 'tmod' | 'tda' | 'town' | 'tmodin';
interface State {
  run: number;
  area?: string;
  areaName?: string;
  t1?: string; // 용어 신청(부서코드) — v1 연결
  m1?: string; // v1 확정 신청
  ent?: Record<string, string>; // 엔터티 이름 → id(v1)
  t2?: string; // 용어 신청(부서구분코드) — v2 연결
  v2edit?: boolean; // v2 변경을 저장함
  m2?: string; // v2 확정 신청
  areaC?: string; // 영역 C — 신청 뒤 판정이 달라지는 문서(086 · 114 최종 단계)
  t3?: string; // 용어 신청(부서구분코드) — C 연결, DA 승인 뒤 반려
  mC?: string; // C v1 확정 신청
  cRejected?: boolean; // t3 반려함
}
const RUN = process.ppid; // 같은 실행의 작업자는 부모(러너)가 같다
let S: State = { run: RUN };
const loadState = () => {
  if (existsSync(STATE_FILE)) {
    const s = JSON.parse(readFileSync(STATE_FILE, 'utf8')) as State;
    if (s.run === RUN) S = s;
  }
};
const saveState = () => {
  mkdirSync(resolve(ROOT, 'test-results'), { recursive: true });
  writeFileSync(STATE_FILE, JSON.stringify(S, null, 2));
};

let collab: CollabHandle | null = null;
const P = {} as Record<Id, Page>;
const clients: CollabClient[] = [];

test.beforeAll('collab · 계정 컨텍스트 · 이어 쓸 준비 상태', async ({ browser, baseURL }) => {
  test.setTimeout(300_000);
  const problem = collabEnvProblem();
  expect(problem, problem ?? '').toBeNull();
  loadState();
  if (!S.area) {
    // 이 실행의 첫 작업자 — DB를 시드 TEMPLATE으로 한 번 되돌린다(앞 실행이 남긴 같은 이름의 신청과 겹치지 않게). 다시 뜬 작업자는 이어 쓴다.
    const url = databaseUrl();
    const l = await acquireDbLock({ url, db: dbName(url), owner: 'approvals-g6b11-b.spec.ts' });
    try {
      await resetDbUnder(l);
    } finally {
      await l.release();
    }
  }
  collab = await startFixedCollab();
  for (const id of ['tadm', 'tmod', 'tda', 'town', 'tmodin'] as const) P[id] = await login(browser, baseURL, id);
});
test.afterAll(async () => {
  for (const c of clients.splice(0)) c.destroy();
  for (const p of Object.values(P)) await p?.context().close().catch(() => undefined);
  await stopCollab(collab);
  collab = null;
});

async function login(browser: Browser, baseURL: string | undefined, id: Id): Promise<Page> {
  const ctx = await browser.newContext({ baseURL, viewport: { width: 1600, height: 1000 } });
  const r = await ctx.request.post('/api/v1/auth/login', { data: { id, password: testPassword() } });
  expect(r.status(), `${id} 로그인`).toBe(200);
  return ctx.newPage();
}
const idem = () => ({ 'idempotency-key': randomUUID() });
const panelOf = (p: Page) => p.getByRole('complementary', { name: '결재 문서' });
const foot = (p: Page) => panelOf(p).locator('.rp-foot');
const toastOf = (p: Page, text: string | RegExp) => p.locator('.toast', { hasText: text }).last();
const isAct = (id: string, act: string) => (r: { url(): string; request(): { method(): string } }) =>
  new URL(r.url()).pathname === `/api/v1/approvals/${id}/${act}` && r.request().method() === 'POST';
async function tab(p: Page, name: string | RegExp): Promise<Locator> {
  const t = panelOf(p).getByRole('tab', { name });
  await t.click();
  await expect(t).toHaveAttribute('aria-selected', 'true');
  return panelOf(p).getByRole('tabpanel');
}
async function step(p: Page, id: string): Promise<string> {
  return (await getDoc(p, id)).doc!.step;
}
async function approveApi(p: Page, id: string, why: string): Promise<number> {
  const d = (await getDoc(p, id)).doc!;
  const r = await p.request.post(`/api/v1/approvals/${id}/approve`, { headers: { 'If-Match': String(d.rev) }, data: { why } });
  return r.status();
}

/**
 * 바구니 신청(목업 rq-go) — 경고가 있으면 버튼이 ‘경고 확인 후 신청하기’로 바뀌고 한 번 더 눌러야 한다(중복 의심이면 사유 칸).
 * support.ts submitBasket은 0.5초 뒤 한 번만 다시 봐서 느린 화면에서 놓친다 — 여기서는 상태가 바뀔 때까지 기다렸다가 누른다(요청이 나간 뒤에는 다시 누르지 않음).
 */
async function submitDoc(page: Page, why: string): Promise<string> {
  await page.locator('#rq-why').fill(why);
  let res: import('@playwright/test').Response | null = null;
  const created = page
    .waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/approvals' && r.request().method() === 'POST', { timeout: 60_000 })
    .then((r) => (res = r));
  const go = page.locator('#rq-go');
  const dup = page.locator('#dup-why');
  /** 다시 눌러야 하는 상태 — 빈 중복 사유 칸이 떴거나 버튼이 ‘경고 확인 …’으로 바뀜 */
  const needsClick = async (before: string) => {
    if (res) return false;
    if ((await dup.isVisible().catch(() => false)) && !(await dup.inputValue({ timeout: 1_000 }).catch(() => 'x'))) return true;
    const t = (await go.textContent({ timeout: 1_000 }).catch(() => '')) ?? '';
    return t !== before && /경고 확인/.test(t) && (await go.isEnabled({ timeout: 1_000 }).catch(() => false));
  };
  for (let i = 0; i < 3 && !res; i++) {
    // 서버 미리 검사가 늦게 와서 중복 사유 칸이 나중에 뜰 수 있다 — 누를 수 있을 때까지 빈 칸이면 채운다
    await expect(async () => {
      if ((await dup.isVisible()) && !(await dup.inputValue())) await dup.fill('시험용 새 단어', { timeout: 2_000 });
      await expect(go).toBeEnabled({ timeout: 1_000 });
    }).toPass({ timeout: 15_000 });
    const before = (await go.textContent()) ?? '';
    await go.click();
    // 응답이 오거나 · 다시 눌러야 하는 상태가 될 때까지
    // 응답 · 결재함 이동(신청 성공 뒤 ?new=1&doc=) · 다시 눌러야 하는 상태 중 하나가 될 때까지
    await expect.poll(async () => !!res || /\/approvals\?/.test(page.url()) || (await needsClick(before)), { timeout: 30_000 }).toBe(true);
    if (/\/approvals\?/.test(page.url())) break;
  }
  // 신청 뒤 결재함 주소 — ?new=1&doc=ID(화면이 곧 ?sel=ID로 바꿔 끼움)
  await expect(page).toHaveURL(/\/approvals\?.*(doc|sel)=REQ-/);
  const q = new URL(page.url()).searchParams;
  const fromUrl = q.get('doc') ?? q.get('sel') ?? '';
  if (res) {
    expect((res as import('@playwright/test').Response).status(), '신청 POST').toBe(201);
    return ((await (res as import('@playwright/test').Response).json()) as { id: string }).id;
  }
  void created.catch(() => undefined);
  return fromUrl;
}
/** 용어 신청(사전 화면 · 용어 폼 — 이름을 넣으면 단어 분해로 약어가 채워짐) */
async function requestTerm(p: Page, name: string, abbr: string, dom: string, why: string): Promise<string> {
  // 앞에서 반려한 같은 이름(C의 t3 부서구분코드)이 바구니로 돌아와(basketRestore) 새로 담는 행과 합쳐지지 않게, 지금까지의 내 신청을 ‘돌려받음’으로 표시한다(신청자 = tmod)
  const mine = await p.request.get('/api/v1/approvals?box=mine&type=dict&limit=200');
  expect(mine.status(), '내 신청 목록').toBe(200);
  const list = ((await mine.json()) as { items: Array<{ id: string; rev: number }> }).items;
  const mark = JSON.stringify(Object.fromEntries(list.map((d) => [d.id, { rev: d.rev, keys: [] }])));
  await p.addInitScript(([k, v]) => localStorage.setItem(k!, v!), ['neodb-basket-restored:tmod', mark]);
  await p.goto('/dictionary');
  const panel = p.getByRole('complementary', { name: '바구니 · 신청하기' });
  if (!(await panel.isVisible())) await p.locator('#b-req').click();
  await expect(panel).toBeVisible();
  await openNewForm(p);
  const chip = panel.locator('[data-rq="term"].chip');
  if ((await chip.getAttribute('aria-pressed')) !== 'true') await chip.click();
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await p.locator('#tm-name').fill(name);
  // 약어는 자동 분석이 채운다(읽기 전용 — 목업 dictionary.html 172 `readonly` · 649 `$('tm-abbr').value = dc.ok ? dc.abbr : ''`).
  // 사전 단어 부서 DEPT · 구분 SE · 코드 CD를 _로 결합한 값이어야 한다.
  await expect(p.locator('#tm-abbr')).toHaveValue(abbr, { timeout: 10_000 });
  await p.locator('#tm-dom').selectOption(dom);
  const rows = p.locator('#q-body tr[data-key]');
  const before = await rows.count();
  await p.locator('#add-term').click();
  await expect(rows).toHaveCount(before + 1);
  return submitDoc(p, `${TAG} ${why}`);
}
async function versions(p: Page, area: string): Promise<Array<{ ver: number; state: string; rev: number }>> {
  const r = await p.request.get(`/api/v1/areas/${area}/versions`);
  expect(r.status()).toBe(200);
  return ((await r.json()) as { items: Array<{ ver: number; state: string; rev: number }> }).items;
}
async function submit(p: Page, area: string, why: string): Promise<string> {
  const post = async (seq: number) => {
    const v = (await versions(p, area)).find((x) => x.state === 'edit');
    expect(v, '작업 버전').toBeTruthy();
    return p.request.post(`/api/v1/areas/${area}/versions/${v!.ver}/submit`, { headers: idem(), data: { expectedRev: v!.rev, expectedSeq: seq, title: `${TAG} ${why}`, why: `${TAG} ${why}` } });
  };
  let r = await post(0);
  if (r.status() === 409) {
    const b = (await r.json()) as { code?: string; detail?: { frozenSeq?: number } };
    if (b.code === 'CONFLICT_STALE_REVISION' && typeof b.detail?.frozenSeq === 'number') r = await post(b.detail.frozenSeq);
  }
  expect(r.status(), `확정 신청 — ${await r.text()}`).toBe(201);
  return ((await r.json()) as { docId: string }).docId;
}
async function ws(ver: number, area = S.area): Promise<CollabClient> {
  const r = await CollabClient.tryOpen({ url: collab!.url, name: `model:${area}:${ver}`, sid: await sidOf(P.tmod.context()) });
  expect(r.denied, 'tmod collab 연결').toBeNull();
  clients.push(r.client);
  return r.client;
}
async function saved(c: CollabClient, before: number): Promise<void> {
  await waitUntil(() => c.acked > before || c.of('reject').length > 0, 20_000, '저장 ACK');
  expect(c.of('reject'), '저장 거부 없음').toEqual([]);
}
/** 속성 — 설명 필수(모델 검증 attrDef) */
const A = (name: string, phys: string, type: string, len: number, extra: Record<string, unknown> = {}) => ({ name, phys, type, len, desc: `${name} 설명`, ...extra });
/** 공통표준 용어에 연결한 속성(시드 사전 — 부서번호 T-C04594 · 부서명 T-C04592 · 부서설명 T-C04601 · 코드명 T-C11636 · 코드내용 T-C11633) */
const STD = {
  deptNo: () => A('부서번호', 'DEPT_NO', 'VARCHAR2', 10, { pk: true, nn: true, term: 'T-C04594', dom: '번호V10', s: 'ok' }),
  deptNm: () => A('부서명', 'DEPT_NM', 'VARCHAR2', 200, { term: 'T-C04592', dom: '명V200', s: 'ok' }),
  deptExpln: () => A('부서설명', 'DEPT_EXPLN', 'VARCHAR2', 4000, { term: 'T-C04601', dom: '내용V4000', s: 'ok' }),
  cdNm: () => A('코드명', 'CD_NM', 'VARCHAR2', 100, { pk: true, nn: true, term: 'T-C11636', dom: '명V100', s: 'ok' }),
  cdCn: () => A('코드내용', 'CD_CN', 'VARCHAR2', 4000, { pk: true, nn: true, term: 'T-C11633', dom: '내용V4000', s: 'ok' }),
};
const delMark = () => ({ at: new Date().toISOString(), by: 'tmod', grp: randomUUID() });

// ── 준비 단계(서버 상태를 다시 읽어 이미 된 것은 건너뜀) ──
/** v1: 영역 · 용어 신청 t1 · 모델(부서 · 코드 · 지울 임시 엔터티) · 확정 신청 m1 */
async function ensureV1(): Promise<void> {
  if (S.m1) return;
  if (!(await P.tadm.request.get('/api/v1/systems/ERP')).ok()) {
    const r = await P.tadm.request.post('/api/v1/systems', { headers: idem(), data: { code: 'ERP', name: '통합ERP', dbms: 'Oracle', dbmsVersion: '19c', schema: 'erp' } });
    expect(r.status(), `시스템 ERP — ${await r.text()}`).toBe(201);
  }
  if (!S.area) {
    S.areaName = `${TAG}모델-${RUN}-${Date.now() % 100000}`;
    const ar = await P.tadm.request.post('/api/v1/systems/ERP/areas', { headers: idem(), data: { name: S.areaName } });
    expect(ar.status(), `영역 — ${await ar.text()}`).toBe(201);
    S.area = ((await ar.json()) as { id: string }).id;
    saveState();
  }
  if (!S.t1) {
    S.t1 = await requestTerm(P.tmod, '부서코드', 'DEPT_CD', '코드C2', 'v1 연결 용어 — 부서코드');
    saveState();
  }
  if (S.ent) {
    S.m1 = await submit(P.tmod, S.area, 'v1 확정 신청');
    saveState();
    return;
  }
  const c = await ws(1);
  const n0 = c.acked;
  const dept = addEntity(c.doc, {
    name: `${TAG}부서`, phys: 'G6B11_DEPT', desc: '부서 기본',
    attrs: [STD.deptNo(), STD.deptNm(), A('부서코드', 'DEPT_CD', 'CHAR', 2, { dom: '코드C2', s: 'req', reqDoc: S.t1 }), STD.deptExpln()],
  } as never);
  const code = addEntity(c.doc, { name: `${TAG}코드`, phys: 'G6B11_CODE', desc: '코드 기본', attrs: [STD.cdNm()] } as never);
  // 지울 임시 엔터티 — 일부러 막음(PK 없음 · 정의 없음 · 설명 없음 · 표준 미연결)과 경고(관계 없음)가 생기게 만든다.
  // 지운 항목이 판정에 들어가면 신청이 막히고 경고 수가 3이 된다(165 — 지운 항목은 막음 · 경고 · 동기화 집계에서 빠짐).
  const tmp = addEntity(c.doc, { name: `${TAG}임시`, phys: 'G6B11_TMPX', desc: '', attrs: [A('임시값', 'TMP_VL', 'VARCHAR2', 10, { desc: '' })] } as never);
  await saved(c, n0);
  const n1 = c.acked;
  expect(deleteEntity(c.doc, tmp, { by: 'tmod' }).ok, '임시 엔터티 지움').toBe(true);
  await saved(c, n1);
  S.ent = { dept, code, tmp };
  saveState();
  S.m1 = await submit(P.tmod, S.area, 'v1 확정 신청');
  saveState();
}
/** v1 문서를 최종 승인 단계까지(연결 신청 확인 표시를 함께 보냄) */
async function ensureM1Final(): Promise<void> {
  await ensureV1();
  if ((await step(P.tda, S.m1!)) === 'da') expect(await approveApi(P.tda, S.m1!, `${TAG} v1 DA 승인(준비)`)).toBe(200);
  expect(await step(P.tda, S.m1!), 'v1 최종 승인 단계').toBe('final');
}
/** 연결 용어 신청 t1 완료(DA → 최종) */
async function ensureT1Done(): Promise<void> {
  await ensureV1();
  if ((await step(P.tda, S.t1!)) === 'da') expect(await approveApi(P.tda, S.t1!, `${TAG} 부서코드 DA(준비)`)).toBe(200);
  if ((await step(P.town, S.t1!)) === 'final') expect(await approveApi(P.town, S.t1!, `${TAG} 부서코드 최종(준비)`)).toBe(200);
  expect(await step(P.tda, S.t1!), '용어 신청 완료').toBe('done');
}
/** v1 확정 → v2 작업 버전 · 용어 신청 t2 · 변경(길이 변경 · 속성 지움 · 같은 컬럼명 재추가 · 새 속성 · 같은 테이블명 지우고 다시 만듦) · 확정 신청 m2 */
async function ensureV2(): Promise<void> {
  if (S.m2) return;
  await ensureV1();
  if ((await step(P.tda, S.m1!)) === 'da') expect(await approveApi(P.tda, S.m1!, `${TAG} v1 DA 승인(준비)`)).toBe(200);
  await ensureT1Done();
  if ((await step(P.town, S.m1!)) === 'final') expect(await approveApi(P.town, S.m1!, `${TAG} v1 최종(준비)`)).toBe(200);
  expect(await step(P.town, S.m1!), 'v1 확정').toBe('done');
  if (!(await versions(P.tmod, S.area!)).some((v) => v.ver === 2)) {
    const nx = await P.tmod.request.post(`/api/v1/areas/${S.area}/versions/1/next`, { headers: idem() });
    expect([200, 201], `v2 작업 버전 — ${await nx.text()}`).toContain(nx.status());
  }
  if (!S.t2) {
    S.t2 = await requestTerm(P.tmod, '부서구분코드', 'DEPT_SE_CD', '코드C2', 'v2 연결 용어 — 부서구분코드');
    saveState();
  }
  if (S.v2edit) {
    S.m2 = await submit(P.tmod, S.area!, 'v2 확정 신청');
    saveState();
    return;
  }
  const c = await ws(2);
  const attrs = attrsOf(c.doc, S.ent!.dept)!;
  const byPhys = (p: string) => [...attrs.entries()].find(([, a]) => (a as YMap).get('phys') === p)!;
  const n0 = c.acked;
  c.doc.transact(() => {
    (byPhys('DEPT_NM')[1] as YMap).set('len', 100);
    (byPhys('DEPT_EXPLN')[1] as YMap).set('del', delMark());
    (byPhys('DEPT_CD')[1] as YMap).set('del', delMark());
  });
  addAttr(c.doc, S.ent!.dept, A('부서코드', 'DEPT_CD', 'CHAR', 2, { dom: '코드C2', s: 'ex', exReason: `${TAG} 재추가 시험 예외` }) as never);
  addAttr(c.doc, S.ent!.dept, A('부서구분코드', 'DEPT_SE_CD', 'CHAR', 2, { dom: '코드C2', s: 'req', reqDoc: S.t2 }) as never);
  await saved(c, n0);
  const n1 = c.acked;
  expect(deleteEntity(c.doc, S.ent!.code, { by: 'tmod' }).ok).toBe(true);
  addEntity(c.doc, { name: `${TAG}코드`, phys: 'G6B11_CODE', desc: '코드 다시 만듦', attrs: [STD.cdNm()] } as never);
  await saved(c, n1);
  S.v2edit = true;
  saveState();
  S.m2 = await submit(P.tmod, S.area!, 'v2 확정 신청');
  saveState();
}
/**
 * 영역 C — 신청 시점과 지금 판정이 달라지는 문서: 연결 용어 신청(t3, 진행 중)에 기댄 속성으로 신청 → DA 승인 → t3 반려.
 * 신청 시점 막음 0건 · 지금은 연결 신청이 반려돼 막음이 생기고 ‘연결된 용어 신청’ 행이 ‘반려·회수 1건’(086), 최종 승인 재검사가 막아야 한다(114).
 * t3 이름(부서구분코드)은 v2의 t2와 같아 반려로 먼저 풀어 둔다(v2 준비보다 앞 시험에서 부름).
 */
async function ensureC(): Promise<void> {
  await ensureV1();
  if (!S.areaC) {
    const ar = await P.tadm.request.post('/api/v1/systems/ERP/areas', { headers: idem(), data: { name: `${TAG}모델C-${RUN}-${Date.now() % 100000}` } });
    expect(ar.status(), `영역 C — ${await ar.text()}`).toBe(201);
    S.areaC = ((await ar.json()) as { id: string }).id;
    saveState();
  }
  if (!S.t3) {
    S.t3 = await requestTerm(P.tmod, '부서구분코드', 'DEPT_SE_CD', '코드C2', 'C 연결 용어 — 부서구분코드');
    saveState();
  }
  if (!S.mC) {
    const c = await ws(1, S.areaC);
    const n0 = c.acked;
    // 정의 5자 이상(entDefShort 경고가 나지 않게 — 경고는 관계 없음 1건만)
    addEntity(c.doc, { name: `${TAG}부서C`, phys: 'G6B11_DEPT', desc: '부서 C 기본', attrs: [STD.deptNo(), A('부서구분코드', 'DEPT_SE_CD', 'CHAR', 2, { dom: '코드C2', s: 'req', reqDoc: S.t3 })] } as never);
    await saved(c, n0);
    S.mC = await submit(P.tmod, S.areaC, 'C v1 확정 신청');
    saveState();
  }
  if ((await step(P.tda, S.mC)) === 'da') expect(await approveApi(P.tda, S.mC, `${TAG} C DA 승인(준비 — 연결 신청 진행 중)`)).toBe(200);
  if (!S.cRejected) {
    if ((await step(P.tda, S.t3)) === 'da') {
      const d = (await getDoc(P.tda, S.t3)).doc!;
      const r = await P.tda.request.post(`/api/v1/approvals/${S.t3}/reject`, { headers: { 'If-Match': String(d.rev) }, data: { why: `${TAG} C 연결 용어 반려(준비)` } });
      expect(r.status(), await r.text()).toBe(200);
    }
    S.cRejected = true;
    saveState();
  }
  expect(await step(P.tda, S.t3!), '연결 용어 신청 반려됨').toBe('rejected');
}
/** 표의 한 행(첫 칸 글자로 찾음)의 칸 글자들 */
async function rowCells(scope: Locator, first: string | RegExp): Promise<string[]> {
  const row = scope.locator('tbody tr').filter({ has: scope.page().locator('td:first-child', { hasText: first }) }).first();
  await expect(row, `행 ‘${String(first)}’`).toBeVisible();
  return (await row.locator('td').allTextContents()).map((s) => s.replace(/\s+/g, ' ').trim());
}

test('[BH-approvals-077] 항목 탭 · 모델 — ‘연결된 용어 신청 n’ 표(속성 · 신청 링크 · 단계) · DA 단계(최종 있음) 안내', async () => {
  await ensureV1();
  expect(await step(P.tda, S.m1!), 'v1 DA 단계').toBe('da');
  await openDoc(P.tda, S.m1!);
  const pane = await tab(P.tda, /^항목/);
  await expect(pane).toContainText('연결된 용어 신청 1');
  const t = pane.locator('table', { hasText: '부서코드' }).filter({ has: P.tda.getByRole('link', { name: S.t1! }) });
  await expect(t).toBeVisible();
  await expect(pane).toContainText('DA 단계는 확인 표시 후 넘길 수 있지만, 최종 승인(확정)은 연결 신청이 모두 완료돼야 합니다.');
});

test('[BH-approvals-167] 모델 확정 신청 상세 · 결재 중 — ‘결재 중에는 이 업무 영역의 편집 · 가져오기 취소 · 작업본 되돌리기가 막힙니다 …’', async () => {
  await ensureV1();
  expect(await step(P.tda, S.m1!), 'v1 결재 중').not.toBe('done');
  await openDoc(P.tda, S.m1!);
  await expect(panelOf(P.tda)).toContainText('결재 중에는 이 업무 영역의 편집 · 가져오기 취소 · 작업본 되돌리기가 막힙니다. 회수 · 반려되면 다시 할 수 있습니다.');
});

test('[BH-approvals-086] 검사 결과 탭 · 모델 — 신청 시점(문서에 고정한 check) · 제출 모델 재검사(오늘 판정) 두 열 실제 값 · 경고 · 묶음별 막음 · 연결 신청 행', async () => {
  // 신청 시점: 막음 0 · 경고 1(관계 없음). 지금: 연결 용어 신청이 반려돼 표준 막음 1 · ‘연결된 용어 신청’ 반려·회수 1건
  await ensureC();
  await openDoc(P.tda, S.mC!);
  const pane = await tab(P.tda, '검사 결과');
  // 검수 기준 판은 P2에서 바꿀 수 없어(검수 기준 화면 SC-43은 P3) 같은 판 갈래 — 두 값이 같고 ‘바뀌어’ 안내 없음
  await expect(pane).toContainText(/검수 기준: 신청 시점 v(\d+) · 현재 v\1/);
  await expect(pane).not.toContainText('신청 뒤 기준이 바뀌어');
  const head = pane.locator('thead').first();
  await expect(head).toHaveText(/검사\s*신청 시점 \(v\d+\)\s*제출 모델 재검사 \(현재 v\d+\)/);
  expect((await rowCells(pane, '모델 검증 막음')).slice(1), '막음 — 신청 시점 0건 · 재검사 1건').toEqual(['0건', '1건']);
  expect((await rowCells(pane, '모델 검증 경고')).slice(1), '경고 — 두 열 모두 1건(관계 없음)').toEqual(['1건', '1건']);
  expect((await rowCells(pane, '· 구조 막음')).slice(1), '구조 막음').toEqual(['0건', '통과']);
  expect((await rowCells(pane, '· 표준 막음')).slice(1), '표준 막음 — 지금 연결 신청 반려로 1건').toEqual(['0건', '1건']);
  expect((await rowCells(pane, '· 정의 막음')).slice(1), '정의 막음').toEqual(['0건', '통과']);
  expect((await rowCells(pane, '· 논리 · 물리 동기화 막음'))[2], '동기화 막음 재검사').toBe('통과');
  const linked = await rowCells(pane, '연결된 용어 신청');
  expect(linked[1]).toBe('—');
  expect(linked[2]).toContain('반려·회수 1건');
  expect(linked[2]).toContain(S.t3!);
  // TP3023-01 — 표준 예외 행(신청 시점 exList 수 · 제출 사본 s=ex 수, 영역 C 모델에는 예외 없음) · 제출 사본 재검사 안내(목업 approvals.html 467)
  await expect.poll(async () => (await rowCells(pane, '표준 예외 (사유 기록)')).slice(1), { message: '표준 예외 — 신청 시점 · 제출 사본 모두 0건' }).toEqual(['0건', '0건']);
  await expect(pane).toContainText('승인은 제출된 모델 사본으로 다시 검사합니다(지금 작업 중인 모델이 아님).');
});

/** v1 문서의 제출 사본 항목 탭 */
async function snapTabV1(): Promise<{ pane: Locator; tbl: Locator }> {
  await ensureV1();
  await openDoc(P.tda, S.m1!);
  const pane = await tab(P.tda, '제출 사본 항목');
  return { pane, tbl: pane.getByRole('table', { name: '제출 사본 항목' }) };
}

test('[BH-approvals-160] 제출 사본 항목 탭 — 직전 확정본(vN-1)이 없으면 ‘v0 확정본 사본이 없어 변경 표시는 하지 않습니다.’', async () => {
  const { pane } = await snapTabV1();
  await expect(pane).toContainText(new RegExp(`${V0} 확정본 사본이 없어 변경 표시는 하지 않습니다\\.`));
});

test('[BH-approvals-165] 제출 사본 · 항목 표는 지운 항목(지운 엔터티)을 보이지 않음', async () => {
  const { pane } = await snapTabV1();
  await expect(pane.getByRole('table', { name: '제출 사본 항목' })).toContainText('G6B11_DEPT');
  await expect(pane).not.toContainText('G6B11_TMPX');
  await expect(pane).not.toContainText(`${TAG}임시`);
  await expect(await tab(P.tda, /^항목/)).not.toContainText(`${TAG}임시`);
  // 지운 임시 엔터티는 막음 4건(PK · 정의 · 설명 · 표준)과 경고 1건(관계 없음)을 만들 내용이다 — 집계에서 빠져야 막음 0 · 경고 2(살아 있는 두 엔터티의 관계 없음)
  // (행 이름 ‘모델 검증 막음’ 문구 자체는 086이 본다 — 여기서는 지운 항목 제외만 보도록 ‘막음/차단’ 둘 다로 찾는다)
  const ck = await tab(P.tda, '검사 결과');
  await expect(ck).not.toContainText(`${TAG}임시`);
  const block = await rowCells(ck, /^모델 검증 (막음|차단)/);
  expect.soft(block[1], '막음 — 신청 시점').toBe('0건');
  expect.soft(block[2], '막음 — 제출 사본 재검사').toMatch(/^(통과|0건)$/);
  expect.soft((await rowCells(ck, '모델 검증 경고')).slice(1), '경고 — 지운 엔터티의 관계 없음은 빠짐').toEqual(['2건', '2건']);
  const sync = await rowCells(ck, /동기화/);
  expect.soft(sync[2], '동기화 막음 재검사').toMatch(/^(통과|0건)$/);
});

test('[BH-approvals-161] 제출 사본 항목 탭 · 거르기 — 물리명으로 줄 거름 · 포커스 유지 · 개수 줄 ‘· 보이는 행 n · 검색: …’ · Esc 지움 · 없음 문구 · 직전 확정본 없으면 변경분만 흐림 + 툴팁', async () => {
  const { pane, tbl } = await snapTabV1();
  const q = P.tda.locator('#si-q');
  await q.fill('DEPT_NM');
  await expect(q).toBeFocused();
  await expect(tbl.locator('tr:visible', { hasText: 'DEPT_NO' })).toHaveCount(0);
  await expect(tbl.locator('tr:visible', { hasText: 'DEPT_NM' })).toHaveCount(1);
  await expect(P.tda.locator('#si-m')).toContainText('· 보이는 행 1 · 검색: DEPT_NM');
  await q.press('Escape');
  await expect(q).toHaveValue('');
  await q.fill('없는이름ZZZ');
  await expect(pane.getByText('조건에 맞는 항목이 없습니다')).toBeVisible();
  await q.press('Escape');
  const only = P.tda.locator('#si-only');
  await expect(only).toBeDisabled();
  await expect(only).toHaveAttribute('title', new RegExp(`^${V0} 확정본 사본이 없어 비교할 수 없습니다$`));
});

test('[BH-approvals-159] 제출 사본 항목 탭(처음 열 때) — ‘제출 사본(일시)의 항목입니다 — 조회 전용.’ · 엔터티 묶음 줄 · 속성 · 컬럼 · 타입 · 길이 · 소수점 · 설명 표 · 개수 줄 ‘엔터티 n · 속성 m · 변경 k’', async () => {
  const { pane } = await snapTabV1();
  await expect(pane).toContainText(/제출 사본\(.+\)의 항목입니다 — 조회 전용\./);
  const tbl = pane.getByRole('table', { name: '제출 사본 항목' });
  await expect(tbl.locator('thead')).toHaveText(/속성\s*컬럼\s*타입\s*길이\s*소수점\s*설명/);
  await expect(tbl.locator('tr', { hasText: 'G6B11_DEPT' }).first()).toContainText(`${TAG}부서`);
  const cd = tbl.locator('tr', { hasText: 'DEPT_CD' });
  await expect(cd.locator('td').nth(2)).toHaveText('CHAR');
  await expect(cd.locator('td').nth(3)).toHaveText('2');
  // 직전 확정본이 없으면 짝지을 대상이 없어 변경 0(목업 siRows: !prev → same)
  await expect(P.tda.locator('#si-m')).toContainText('엔터티 2 · 속성 5 · 변경 0');
});

/**
 * v1 문서의 ‘vN-1’ — 목업 식은 `v${ver - 1}`이라 v1이면 ‘v0’(있지 않은 판 이름)이 된다. 같은 뜻의 ‘직전’도 인정한다(스스로 정한 것 — 보고).
 * 판이 있는 v2 문서는 ‘v1’ 그대로 단언한다.
 */
const V0 = '(?:v0|직전)';
/** 링크 줄의 변경 비교 버튼(MO-26을 여는 것 — 이름은 133에서 따로 단언) */
const diffBtn = (p: Page) => panelOf(p).locator('[data-open="mo-diff"]').first();

test('[BH-approvals-134] 변경 비교 창 — 직전 확정본 사본이 없으면 ‘v0 확정본 사본이 없어 비교할 수 없습니다. 제출 사본은 [ERD로 보기]에서 확인하세요.’', async () => {
  await ensureV1();
  await openDoc(P.tda, S.m1!);
  await diffBtn(P.tda).click();
  const dlg = P.tda.locator('#mo-diff');
  await expect(dlg).toBeVisible();
  await expect(dlg).toContainText(new RegExp(`${V0} 확정본 사본이 없어 비교할 수 없습니다\\. 제출 사본은 \\[ERD로 보기\\]에서 확인하세요\\.`));
});

test('[BH-approvals-136] 변경 비교 창 — ×는 창을 닫고 · ‘ERD로 보기’는 model?area=…&snap=ID로 이동', async () => {
  await ensureV1();
  await openDoc(P.tda, S.m1!);
  await diffBtn(P.tda).click();
  const dlg = P.tda.locator('#mo-diff');
  await expect(dlg).toBeVisible();
  await dlg.getByRole('button', { name: '닫기' }).first().click();
  await expect(dlg).toBeHidden();
  await diffBtn(P.tda).click();
  await expect(dlg).toBeVisible();
  await dlg.getByRole('button', { name: 'ERD로 보기' }).or(dlg.getByRole('link', { name: 'ERD로 보기' })).click();
  await expect(P.tda).toHaveURL((u) => u.pathname === '/model' && u.searchParams.get('area') === S.area && u.searchParams.get('snap') === S.m1);
});

test('[BH-approvals-102][BH-approvals-103] 승인 창 · 진행 중 연결 용어 신청 — 확인 체크(열 때마다 해제) · 체크 없이 승인하면 오류 · 승인 안 됨', async () => {
  await ensureV1();
  expect(await step(P.tda, S.m1!), 'v1 DA 단계').toBe('da');
  await openDoc(P.tda, S.m1!);
  await panelOf(P.tda).locator('#btn-apr').click();
  const dlg = P.tda.locator('#mo-apr');
  await expect(dlg).toBeVisible();
  const ack = dlg.getByRole('checkbox', { name: `진행 중인 용어 신청 1건(${S.t1})을 확인했습니다. 반려되면 확정본에서 다시 맞춰야 합니다` });
  await expect(ack).toBeVisible();
  await expect(ack).not.toBeChecked();
  // 103 — 체크 없이 승인
  await dlg.getByRole('button', { name: '승인', exact: true }).click();
  await expect(toastOf(P.tda, '진행 중인 연결 용어 신청을')).toContainText('진행 중인 연결 용어 신청을 확인했다고 표시해야 승인할 수 있습니다');
  expect(await step(P.tda, S.m1!), '승인 안 됨').toBe('da');
  // 102 — 체크한 뒤 창을 닫았다가 다시 열면 해제된 채(열 때마다 해제 — 목업 755)
  await ack.check();
  await expect(ack).toBeChecked();
  await P.tda.keyboard.press('Escape');
  await expect(dlg).toBeHidden();
  await panelOf(P.tda).locator('#btn-apr').click();
  await expect(dlg).toBeVisible();
  await expect(dlg.getByRole('checkbox', { name: /진행 중인 용어 신청 1건/ })).not.toBeChecked();
  await P.tda.keyboard.press('Escape');
  expect(await step(P.tda, S.m1!), '승인 안 됨').toBe('da');
});

test('[BH-approvals-095][BH-approvals-113] 확정 단계 · 연결 용어 신청 진행 중 — 바닥 빨간 글 · 반려 · 흐린 승인(툴팁) · 승인 실행하면 오류 + ‘REQ 열기’', async () => {
  await ensureM1Final();
  expect(await step(P.town, S.t1!), '연결 용어 신청 진행 중').not.toBe('done');
  await P.town.goto(`/approvals?box=queue&doc=${S.m1}`);
  await expect(panelOf(P.town)).toBeVisible();
  const f = foot(P.town);
  await expect(f).toContainText(`${S.t1} 완료 전에는 확정할 수 없습니다`);
  await expect(f.getByRole('button', { name: '반려', exact: true })).toBeVisible();
  const apr = f.getByRole('button', { name: '승인', exact: true });
  await expect(apr).toBeDisabled();
  await expect(apr).toHaveAttribute('title', '연결 용어 신청이 끝나야 확정할 수 있습니다');
  // 113 — 승인 실행(단축키 A)
  await P.town.locator(`#rows tr[data-id="${S.m1}"]`).focus();
  await P.town.keyboard.press('a');
  const t = toastOf(P.town, '연결된 용어 신청이 아직 진행 중이라');
  await expect(t).toContainText(`연결된 용어 신청이 아직 진행 중이라 확정할 수 없습니다. ${S.t1}. 먼저 처리하거나 신청자에게 보완을 요청하세요`);
  await expect(t.getByRole('button', { name: `${S.t1} 열기` })).toBeVisible();
  expect(await step(P.town, S.m1!), '확정 안 됨').toBe('final');
});

test('[BH-approvals-163] 완료된 용어 신청을 신청자(model.edit)가 열면 초록 띠 ‘승인된 용어를 모델에 반영하세요.’ + 표준 맞추기에서 반영 · model.edit 없는 사람은 숨김', async () => {
  // 띠는 업무 영역에서 낸 용어 신청(목업 approvals.html 679 `d.kind === 'std' && d.area` — 표준 맞추기 신청)에만 뜬다. 사전 화면 바구니 신청(t1 — area 없음)은
  // ‘다른 사전 신청’이라 숨김(행 expected). 표준 맞추기 신청이 보내는 본문(계약 ApprovalCreate.area — F-729)을 준비 단계 API로 만든다.
  await ensureV1();
  const cr = await P.tmod.request.post('/api/v1/approvals', {
    headers: idem(),
    data: { type: 'dict', basket: `std-${randomUUID()}`, title: `${TAG} 표준 맞추기 용어 신청`, why: `${TAG} 표준 맞추기 용어 신청`, area: S.area, cc: ['tmodin'], items: [{ key: 't1', kind: 'term', op: 'add', name: '구분코드', abbr: 'SE_CD', dom: '코드C2' }] },
  });
  expect(cr.status(), `표준 맞추기 용어 신청 — ${await cr.text()}`).toBe(201);
  const std = ((await cr.json()) as { id: string }).id;
  if ((await step(P.tda, std)) === 'da') expect(await approveApi(P.tda, std, `${TAG} 구분코드 DA(준비)`)).toBe(200);
  if ((await step(P.town, std)) === 'final') expect(await approveApi(P.town, std, `${TAG} 구분코드 최종(준비)`)).toBe(200);
  expect(await step(P.tda, std), '표준 맞추기 용어 신청 완료').toBe('done');
  await P.tmod.goto(`/approvals?box=mine&doc=${std}`);
  await expect(panelOf(P.tmod)).toBeVisible();
  const band = panelOf(P.tmod).locator('.banner', { hasText: '승인된 용어를 모델에 반영하세요.' });
  await expect(band).toBeVisible();
  const link = band.getByRole('link', { name: '표준 맞추기에서 반영' });
  await expect(link).toHaveAttribute('href', new RegExp(`/standardize\\?area=${S.area}&f=todo$`));
  // 숨김 — 남의 문서 · 같은 영역(통합ERP)에 model.edit가 있는 다른 모델러(tmodin — 참조자로 넣어 완료 문서를 본다). 목업 approvals.html 722 d.req === ME.id(TP3023-03)
  await openDoc(P.tmodin, std);
  await expect(panelOf(P.tmodin)).toContainText(`${TAG} 표준 맞추기 용어 신청`);
  await expect(panelOf(P.tmodin).getByText('승인된 용어를 모델에 반영하세요.')).toHaveCount(0);
  await expect(panelOf(P.tmodin).getByRole('link', { name: '표준 맞추기에서 반영' })).toHaveCount(0);
  // 숨김 — 남의 문서 · model.edit 없음(tda)
  await openDoc(P.tda, std);
  await expect(panelOf(P.tda).getByText('승인된 용어를 모델에 반영하세요.')).toHaveCount(0);
  // 숨김 — 다른 사전 신청(사전 화면 바구니 신청 — area 없음)
  await ensureT1Done();
  await P.tmod.goto(`/approvals?box=mine&doc=${S.t1}`);
  await expect(panelOf(P.tmod)).toBeVisible();
  await expect(panelOf(P.tmod).getByText('승인된 용어를 모델에 반영하세요.')).toHaveCount(0);
});

test('[BH-approvals-119] 모델 확정의 마지막 단계 승인 — 확정본(vN) · ‘최종 승인. 확정본(vN)이 만들어졌습니다 …’ + 이 확정본으로 DDL', async () => {
  await ensureM1Final();
  await ensureT1Done();
  expect(await step(P.town, S.m1!), 'v1 최종 승인 단계(앞 시험에서 확정되지 않음)').toBe('final');
  await P.town.goto(`/approvals?doc=${S.m1}`);
  await panelOf(P.town).locator('#btn-apr').click();
  const dlg = P.town.locator('#mo-apr');
  await expect(dlg).toBeVisible();
  const [res] = await Promise.all([P.town.waitForResponse(isAct(S.m1!, 'approve')), dlg.getByRole('button', { name: '승인', exact: true }).click()]);
  expect(res.status(), await res.text()).toBe(200);
  const t = toastOf(P.town, '확정본(v1)이 만들어졌습니다');
  await expect(t).toContainText('최종 승인. 확정본(v1)이 만들어졌습니다. 모델 화면에서 다음 작업 버전을 시작할 수 있습니다');
  expect((await versions(P.tmod, S.area!)).find((v) => v.ver === 1)?.state, '확정본 v1').toBe('confirmed');
  // 목업 approvals.html 950 ~ 956 — 대기함에서 처리한 최종 승인 알림에는 [이 확정본으로 DDL]만 남는다
  await expect(t.getByRole('button', { name: '이 확정본으로 DDL' })).toBeVisible();
});

test('[BH-approvals-097] 완료 모델 문서 바닥 — ‘완료 · 일시 이름’ + ‘이 확정본으로 DDL’(ddl?area&snap) · ‘vN 확정본 보기’(model?area&snap)', async () => {
  await ensureV1();
  if ((await step(P.tda, S.m1!)) === 'da') expect(await approveApi(P.tda, S.m1!, `${TAG} v1 DA 승인(준비)`)).toBe(200);
  await ensureT1Done();
  if ((await step(P.town, S.m1!)) === 'final') expect(await approveApi(P.town, S.m1!, `${TAG} v1 최종(준비)`)).toBe(200);
  expect(await step(P.town, S.m1!)).toBe('done');
  await openDoc(P.tda, S.m1!);
  const f = foot(P.tda);
  await expect(f).toContainText(/완료 · .*\d{2}:\d{2}.*시험 기관 담당자/);
  const ddl = f.getByRole('link', { name: '이 확정본으로 DDL' });
  await expect(ddl).toHaveAttribute('href', new RegExp(`/ddl\\?area=${S.area}&snap=${S.m1}`));
  await expect(f.getByRole('link', { name: 'v1 확정본 보기' })).toHaveAttribute('href', new RegExp(`/model\\?area=${S.area}&snap=${S.m1}`));
});

/** v2 문서의 제출 사본 항목 탭 */
async function snapTabV2(): Promise<{ pane: Locator; tbl: Locator }> {
  await ensureV2();
  await openDoc(P.tda, S.m2!);
  const pane = await tab(P.tda, '제출 사본 항목');
  return { pane, tbl: pane.getByRole('table', { name: '제출 사본 항목' }) };
}

test('[BH-approvals-166] 확정본 비교 — 같은 물리명을 지우고 다시 만든 테이블 ‘같은 테이블명을 지우고 다시 만듦 — 운영 데이터 확인 필요’ · 컬럼은 ‘재추가’ 배지', async () => {
  const { pane, tbl } = await snapTabV2();
  await expect(pane).toContainText('같은 테이블명을 지우고 다시 만듦 — 운영 데이터 확인 필요');
  await expect(tbl.locator('tr', { hasText: 'DEPT_CD' }).filter({ hasText: '재추가' })).toHaveCount(1);
});

test('[BH-approvals-161] 제출 사본 항목 탭 · 변경분만 — 켜고 끔(aria-pressed) · 추가 · 변경 · 삭제 줄만 · 개수 줄 ‘· 변경분만’', async () => {
  const { tbl } = await snapTabV2();
  const only = P.tda.locator('#si-only');
  await expect(only).toBeEnabled();
  await only.click();
  await expect(only).toHaveAttribute('aria-pressed', 'true');
  await expect(P.tda.locator('#si-m')).toContainText('· 변경분만');
  await expect(tbl.locator('tr:visible', { hasText: 'DEPT_NO' })).toHaveCount(0);
  await expect(tbl.locator('tr:visible', { hasText: 'DEPT_SE_CD' })).toHaveCount(1);
  await only.click();
  await expect(only).toHaveAttribute('aria-pressed', 'false');
});

test('[BH-approvals-160] 제출 사본 항목 탭(직전 확정본 있음) — ‘추가’ · ‘변경’ · ‘삭제’ 배지 · 바뀐 칸 새 값 + 툴팁 ‘v1: 값’ · 지운 속성은 취소선 줄', async () => {
  const { pane, tbl } = await snapTabV2();
  await expect(pane).toContainText('바뀐 칸은 강조하고 아래에 v1 확정본 값을 보입니다.');
  await expect(tbl.locator('tr', { hasText: 'DEPT_SE_CD' })).toContainText('추가');
  const nm = tbl.locator('tr', { hasText: 'DEPT_NM' });
  await expect(nm).toContainText('변경');
  await expect(nm.locator('td[title="v1: 200"]')).toContainText('100');
  const gone = tbl.locator('tr', { hasText: 'DEPT_EXPLN' });
  await expect(gone).toContainText('삭제');
  await expect(gone).toHaveClass(/si-del/);
});

test('[BH-approvals-133] 변경 비교 창 — 링크 ‘v1 대비 변경’ → 제목 ‘v1 확정본 대비 변경 · v2 (ID)’ · 구분 · 대상 · v1 · v2 표', async () => {
  await ensureV2();
  await openDoc(P.tda, S.m2!);
  await panelOf(P.tda).getByRole('button', { name: 'v1 대비 변경' }).click();
  const dlg = P.tda.locator('#mo-diff');
  await expect(dlg).toBeVisible();
  await expect(dlg.locator('#diff-t')).toHaveText(`v1 확정본 대비 변경 · v2 (${S.m2})`);
  await expect(dlg.locator('thead').first()).toHaveText(/구분\s*대상\s*v1\s*v2/);
  await expect(dlg).toContainText('DEPT_SE_CD');
  await expect(dlg).toContainText('DEPT_EXPLN');
});

/** 승인 재검사 실패 단언 — 알림과 이력이 같은 나눔(미준수 · 논리 · 물리 미동기화, 없는 쪽은 뺌). P2에는 물리 반영본이 없어 미동기화 0 → ‘미준수 n건’만 */
async function expectRecheckFail(p: Page, id: string, wantStep: string): Promise<void> {
  await p.locator('.toast').first().waitFor({ timeout: 10_000 }).catch(() => undefined);
  const seen = (await p.locator('.toast').allTextContents()).join(' | ');
  const t = toastOf(p, '재검사 실패');
  await expect(t, `본 알림: ${seen} · 문서 단계: ${await step(p, id)}`).toContainText(/^재검사 실패\. 제출된 모델에 미준수 (\d+)건이 있어 승인하지 않았습니다\. 이력에 남겼습니다/);
  await expect(t, '미동기화 0건은 나눔에서 뺀다').not.toContainText('미동기화');
  const n = /미준수 (\d+)건/.exec((await t.textContent()) ?? '')![1];
  expect(await step(p, id), '승인 안 됨').toBe(wantStep);
  await openDoc(p, id);
  const hist = await tab(p, '처리 이력');
  const line = hist.getByText('재검사 실패. 승인 취소').first().locator('..');
  await expect(line).toContainText(`제출 모델 미준수 ${n}건`);
  await expect(line, '이력도 알림과 같은 나눔').not.toContainText('미동기화');
}

test('[BH-approvals-114] 승인 실행 · 모델 · 최종 단계 — DA 승인 뒤 연결 신청이 반려된 제출 사본을 최종 승인에서도 재검사 → 실패 알림 · 이력(같은 나눔)', async () => {
  await ensureC();
  expect(await step(P.town, S.mC!), 'C 최종 승인 단계').toBe('final');
  await openDoc(P.town, S.mC!);
  await panelOf(P.town).locator('#btn-apr').click();
  const dlg = P.town.locator('#mo-apr');
  await expect(dlg).toBeVisible();
  await Promise.all([P.town.waitForResponse(isAct(S.mC!, 'approve')), dlg.getByRole('button', { name: '승인', exact: true }).click()]);
  await expectRecheckFail(P.town, S.mC!, 'final');
});

test('[BH-approvals-114] 승인 실행 · 모델 · DA 단계 — 반려된 연결 신청이 있는 제출 사본 재검사 실패 → 이력 ‘재검사 실패. 승인 취소’ + 오류(같은 나눔)', async () => {
  await ensureV2();
  if ((await step(P.tda, S.t2!)) === 'da') {
    const d = (await getDoc(P.tda, S.t2!)).doc!;
    const r = await P.tda.request.post(`/api/v1/approvals/${S.t2}/reject`, { headers: { 'If-Match': String(d.rev) }, data: { why: `${TAG} 연결 용어 반려(준비)` } });
    expect(r.status(), await r.text()).toBe(200);
  }
  expect(await step(P.tda, S.t2!)).toBe('rejected');
  await openDoc(P.tda, S.m2!);
  await panelOf(P.tda).locator('#btn-apr').click();
  const dlg = P.tda.locator('#mo-apr');
  await expect(dlg).toBeVisible();
  // 연결 신청(t2)은 반려돼 진행 중이 아니므로 확인 체크는 없다
  await Promise.all([P.tda.waitForResponse(isAct(S.m2!, 'approve')), dlg.getByRole('button', { name: '승인', exact: true }).click()]);
  await expectRecheckFail(P.tda, S.m2!, 'da');
});
