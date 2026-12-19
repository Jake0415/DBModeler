// T-P5-405 모델 ① — 엔터티 분류 · 단계 · 유형(LG-R09) · 서브타입 표시 · 분할 미리보기(LG-R08) · 모델 트리 서브타입 묶음 · M:N 해소 미리보기 재확인(LG-R06).
//   BH-model-179 · 297 · 298 · 314(LG-R06 재확인) · 539 ~ 547 · 562(서브타입 창 몫) · BH-_shell-089(서브타입 묶음 — F-1232 · F-1245 · F-1283 몫).
// 기대 근거(목업 = 사양 — 구현에서 베끼지 않는다): docs/impl/trace/behaviors/model.json · _shell.json 행 문장, docs/ux/mockups/model.html entClsRows · w2Wire ·
//   openSubPrev(1226 ~ 1286) · 1414(엔터티 탭) · nodeHTML subL/subP(620 ~ 622), assets/w2.js(w2SubSplit · w2Dlg), assets/app.js drawTree 3124 ~ 3125, 33-w2-mockup §2 권한 표.
// 데이터: tadm이 API로 시스템 · 영역을 만들고, 작업본 엔터티 · 서브타입 · 관계는 tmod 세션의 공동 편집(collab — 서버 쓰기 검증을 거치는 실제 경로)으로 넣는다(DB 직접 쓰기 없음).
//   시험이 보는 편집(분류 · 단계 · 유형 · 물리 변환 전략 · M:N 해소)은 모두 화면으로 하고, 저장은 다시 열어(공동 편집 서버 문서) 확인한다.
//   흐리게(지금 막힘)는 확정 신청(결재 중) 영역으로 만든다. 설정 ‘제외할 테이블 유형’은 tadm이 API로 바꾸고 끝나면 되돌린다.
import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Browser, type Locator, type Page } from '@playwright/test';
import { addEntity, addRelation, addView, deleteEntity, entitiesMap, liveItems, restoreGroup, setEntitySubtype, setPositions, transactAtomic, type AttrInput, type EntityInput } from '../../packages/model-doc/src/index';
import { apiAs } from '../fixtures/dict-changes-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { CollabClient, sidOf, stopCollab, waitUntil, type CollabHandle } from '../scenarios/collab-server';
import { collabEnvProblem, openAs, startFixedCollab } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 }, actionTimeout: 10_000 });
test.describe.configure({ mode: 'serial', timeout: 120_000 });

const BASE = `http://localhost:${process.env.WEB_PORT || 5173}`;
const TAG = `W5${Math.floor(Math.random() * 9000 + 1000)}`;
let collab: CollabHandle | null = null;
let adm: APIRequestContext | null = null;
let mod: Page | null = null;
let areaId = '';
let revId = '';
let colsBefore: { excl: string[] } | null = null;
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

test.afterAll('설정 되돌리기 · collab 끄기 · 컨텍스트 닫기', async () => {
  try {
    if (adm && colsBefore) {
      const cur = (await (await adm.get('/api/v1/system-columns')).json()) as { rev: number };
      await adm.put('/api/v1/system-columns', { headers: { 'If-Match': String(cur.rev) }, data: { excl: colsBefore.excl } });
    }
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
const at = (id: string, name: string, phys: string, o: Partial<AttrInput> = {}): AttrInput => ({ id: `${id}-${TAG}`, name, phys, type: 'V', len: 10, scale: null, pk: false, nn: false, dom: null, desc: `${name} 설명`, ...o });
const PK: Partial<AttrInput> = { pk: true, nn: true };
const id = (s: string) => `${s}-${TAG}`;
const SUP: EntityInput = {
  id: id('e-sup'), name: '산출물기본', phys: `${TAG}_DLVRBL_M`, desc: '산출물', cls: 'M',
  attrs: [at('s1', '산출물번호', 'DLVRBL_NO', PK), at('s2', '산출물유형코드', 'DLVRBL_TYPE_CD'), at('s3', '산출물명', 'DLVRBL_NM')],
};
const DOC: EntityInput = { id: id('e-doc'), name: '문서산출물', phys: `${TAG}_DOC_M`, desc: '문서', attrs: [at('d1', '산출물번호', 'DLVRBL_NO', PK), at('d2', '쪽수', 'PAGE_CNT', { type: 'N', len: 5 })] };
const COD: EntityInput = { id: id('e-cod'), name: '코드산출물', phys: `${TAG}_COD_M`, desc: '코드', attrs: [at('c1', '산출물번호', 'DLVRBL_NO', PK), at('c2', '저장소주소', 'REPO_URL', { len: 200 })] };
const PRJ: EntityInput = { id: id('e-prj'), name: '과제', phys: `${TAG}_PRJ_M`, desc: '과제', attrs: [at('p1', '과제번호', 'PRJ_NO', PK)] };
const CUST: EntityInput = { id: id('e-cust'), name: '고객', phys: `${TAG}_CUST_M`, desc: '고객', cls: 'M', attrs: [at('u1', '고객번호', 'CUST_NO', PK)] };
// LG-R06 M:N(학생기본 ↔ 과목 — 교차 엔터티 이름 제안 ‘학생과목관계’ · 물리 ‘<학생>_<과목>_R’)
const STU: EntityInput = { id: id('e-stu'), name: '학생기본', phys: `${TAG}_STU_M`, desc: '학생', attrs: [at('t1', '학생번호', 'STU_NO', PK)] };
const SBJ: EntityInput = { id: id('e-sbj'), name: '과목', phys: `${TAG}_SBJ_M`, desc: '과목', attrs: [at('j1', '과목코드', 'SBJ_CD', PK)] };
const R_SP = id('r-sp'); // 산출물기본 → 과제(슈퍼타입이 부모 — 분할 경고)
const R_MN = id('r-mn');
const SUBDEF = { kind: 'excl' as const, disc: id('s2'), kids: [DOC.id!, COD.id!] };

/* ---------------- 도우미 ---------------- */
const toastWith = (p: Page, t: string | RegExp): Locator => p.locator('#toasts .toast').filter({ hasText: t });
const node = (p: Page, n: string) => p.locator(`#cv [id^="n-"][role="group"][aria-label^="${n},"]`);
const rp = (p: Page) => p.locator('#rp');
async function newPage(browser: Browser, who: string): Promise<Page> {
  const p = await openAs(browser, BASE, who);
  track(p);
  return p;
}
/** 작업 판(없으면 — 결재 중 영역 — 가장 최근 판) */
async function verOf(p: Page, area: string): Promise<number> {
  const vr = await p.request.get(`/api/v1/areas/${area}/versions`);
  const items = ((await vr.json()) as { items: Array<{ ver: number; state: string }> }).items;
  return (items.find((x) => x.state === 'edit') ?? items.reduce((a, b) => (b.ver > a.ver ? b : a))).ver;
}
async function seed(p: Page, area: string, fn: (d: import('yjs').Doc) => void): Promise<number> {
  const c = await CollabClient.open({ url: collab!.url, name: `model:${area}:${await verOf(p, area)}`, sid: await sidOf(p.context()) });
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
/** 공동 편집 서버 문서의 지금 엔터티(새 접속으로 읽음 — 화면이 저장한 값 확인) */
async function serverEnt(p: Page, area: string, eid: string) {
  const c = await CollabClient.open({ url: collab!.url, name: `model:${area}:${await verOf(p, area)}`, sid: await sidOf(p.context()) });
  try {
    return liveItems(c.doc).entities.find((e) => e.id === eid)!;
  } finally {
    c.destroy();
  }
}
/** 공동 편집 서버 문서에 저장된 서브타입 칸 그대로(스냅샷이 거르기 전 — 지운 하위 포함) */
async function serverRawSub(p: Page, area: string, eid: string): Promise<unknown> {
  const c = await CollabClient.open({ url: collab!.url, name: `model:${area}:${await verOf(p, area)}`, sid: await sidOf(p.context()) });
  try {
    return entitiesMap(c.doc).get(eid)?.get('sub');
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
  await p.goto(`/model?area=${area}&view=all&focus=${focus}`);
  const L = p.locator('#lp [data-v="L"]');
  await expect(L).toBeVisible({ timeout: 30_000 });
  await expect
    .poll(async () => {
      if ((await L.getAttribute('aria-pressed')) !== 'true') await L.click();
      return L.getAttribute('aria-pressed');
    }, { message: '논리 보기에서 시작', timeout: 15_000 })
    .toBe('true');
}
async function entityTab(p: Page, name: string): Promise<Locator> {
  await expect(rp(p).locator('#rp-title')).toHaveText(name, { timeout: 30_000 });
  await rp(p).getByRole('tab', { name: '엔터티' }).click();
  return rp(p).locator('.kv');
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

test.beforeAll('준비 — collab · 시스템 · 영역 · 작업본(서브타입 · M:N) · 결재 중 영역', async ({ browser }) => {
  test.setTimeout(300_000);
  const problem = collabEnvProblem();
  expect(problem, problem ?? '').toBeNull();
  collab = await startFixedCollab();
  adm = await apiAs(BASE, 'tadm');
  if (!(await adm.get('/api/v1/systems/ERP')).ok()) {
    const r = await adm.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code: 'ERP', name: '통합ERP', dbms: 'Oracle', dbmsVersion: '19c', schema: 'erp' } });
    expect(r.status(), `시스템 ERP — ${await r.text()}`).toBe(201);
  }
  areaId = await mkArea(`산출물 ${TAG}`);
  revId = await mkArea(`결재중 ${TAG}`);
  mod = await openAs(browser, BASE, 'tmod');
  await seed(mod, areaId, (w) => {
    for (const e of [SUP, DOC, COD, PRJ, CUST, STU, SBJ]) addEntity(w, e);
    setEntitySubtype(w, SUP.id!, SUBDEF);
    addRelation(w, { id: R_SP, from: SUP.id!, to: PRJ.id!, kind: 'nonid', fk: [] });
    addRelation(w, { id: R_MN, from: STU.id!, to: SBJ.id!, kind: 'mn', fk: [] });
    const ents = [SUP, DOC, COD, PRJ, CUST, STU, SBJ];
    addView(w, { id: 'all', name: '전체', pos: ents.map((e, i) => ({ entity: e.id!, x: 160 + (i % 4) * 460, y: 200 + Math.floor(i / 4) * 420 })) });
  });
  // 결재 중 영역(BH-model-547 흐리게) — 막음 없는 모델(정의 · 설명 · 표준 예외)에 서브타입을 두고 확정 신청
  const X = { s: 'ex' as const, exReason: '시험 — 표준 예외' };
  const seq = await seed(mod, revId, (w) => {
    addEntity(w, { id: id('g1'), name: '검토부모', phys: `${TAG}_RV_PRNT`, desc: '검토 부모 정보를 관리한다', attrs: [at('g1a', '검토부모번호', 'RV_PRNT_NO', { pk: true, nn: true, desc: '검토부모번호를 나타내는 값입니다', ...X }), at('g1b', '검토구분코드', 'RV_SE_CD', { nn: true, desc: '검토구분코드를 나타내는 값입니다', ...X })] });
    addEntity(w, { id: id('g2'), name: '검토자식', phys: `${TAG}_RV_CHLD`, desc: '검토 자식 정보를 관리한다', attrs: [at('g2a', '검토부모번호', 'RV_PRNT_NO', { pk: true, nn: true, desc: '검토부모번호를 나타내는 값입니다', ...X })] });
    setEntitySubtype(w, id('g1'), { kind: 'excl', disc: id('g1b'), kids: [id('g2')] });
    addView(w, { id: 'all', name: '전체', pos: [{ entity: id('g1'), x: 160, y: 200 }, { entity: id('g2'), x: 700, y: 200 }] });
  });
  const v = ((await (await mod.request.get(`/api/v1/areas/${revId}/versions`)).json()) as { items: Array<{ ver: number; rev: number }> }).items[0]!;
  const submit = (n: number) => mod!.request.post(`/api/v1/areas/${revId}/versions/${v.ver}/submit`, { headers: { 'idempotency-key': randomUUID() }, data: { expectedRev: v.rev, expectedSeq: n, title: '405 시험 확정 신청', why: '405 시험' } });
  let s = await submit(seq);
  if (s.status() === 409) s = await submit(((await s.json()) as { detail?: { frozenSeq?: number } }).detail?.frozenSeq ?? seq);
  expect(s.status(), `확정 신청 — ${await s.text()}`).toBe(201);
  // 설정 ‘제외할 테이블 유형’ = 외부(BH-model-542) — 끝나면 되돌린다
  const cols = (await (await adm.get('/api/v1/system-columns')).json()) as { rev: number; excl?: string[] };
  colsBefore = { excl: cols.excl ?? [] };
  const put = await adm.put('/api/v1/system-columns', { headers: { 'If-Match': String(cols.rev) }, data: { excl: ['external'] } });
  expect(put.status(), `시스템 컬럼 제외 유형 — ${await put.text()}`).toBe(200);
});

/* ================= LG-R09 분류 · 단계 · 유형 ================= */
test('[LG-R09][BH-model-539][BH-model-540] 편집자 — 고르기 칸 셋 + 도움말, 분류를 행위로 바꾸면 단계가 실용적으로 따라오고 토스트 + 실행 취소 · 캔버스 분류 · 저장', async () => {
  const p = mod!;
  await openModel(p, areaId, CUST.id!);
  const kv = await entityTab(p, '고객');
  await expect(kv.locator('#ent-cls option')).toHaveText(['없음', '키(K)', '메인(M)', '행위(A)']);
  await expect(kv.locator('#ent-cls')).toHaveValue('M');
  await expect(kv.locator('#ent-lv option')).toHaveText(['정하지 않음', '본질적', '실용적']);
  await expect(kv.locator('#ent-lv')).toHaveValue('essential');
  await expect(kv.locator('#ent-ty option')).toHaveText(['일반', '가상', '추가', '외부', '폐기']);
  await expect(kv.locator('#ent-cls-h')).toHaveText('분류를 바꾸면 단계가 따라 바뀝니다 — 키 · 메인 → 본질적, 행위 → 실용적. 단계는 따로 고칠 수 있습니다');
  await kv.locator('#ent-cls').selectOption('A');
  const t = toastWith(p, '분류를 ‘행위(A)’(으)로 바꿨습니다');
  await expect(t.locator('.tx')).toHaveText('분류를 ‘행위(A)’(으)로 바꿨습니다 — 단계를 ‘실용적’(으)로 맞췄습니다(연동 규칙)');
  await expect(t.getByRole('button', { name: '실행 취소' })).toBeVisible();
  await expect(kv.locator('#ent-lv')).toHaveValue('practical');
  await expect(node(p, '고객').locator('.nh .cls')).toHaveText('A');
  await saved(p);
  expect(await serverEnt(p, areaId, CUST.id!)).toMatchObject({ cls: 'A', lv: 'practical' });
  // TP5405-03: ‘없음’으로 바꾸면 캔버스 분류 글자도 사라진다(목업 nodeHTML e.c — 이름 추정 없음), 다시 행위로 되돌린다(뒤 시험 · 543이 행위(A)를 본다)
  await kv.locator('#ent-cls').selectOption('');
  await expect(toastWith(p, '분류를 ‘없음’(으)로 바꿨습니다')).toBeVisible();
  await expect(node(p, '고객').locator('.nh .cls')).toHaveText('');
  await saved(p);
  expect((await serverEnt(p, areaId, CUST.id!)).cls).toBeUndefined();
  await kv.locator('#ent-cls').selectOption('A');
  await expect(node(p, '고객').locator('.nh .cls')).toHaveText('A');
  await saved(p);
  expect(await serverEnt(p, areaId, CUST.id!)).toMatchObject({ cls: 'A', lv: 'practical' });
});
test('[LG-R09][BH-model-541] 단계 바꾸기 — 분류의 기본 단계와 다르면 덧붙인 토스트 + 실행 취소 · 저장', async () => {
  const p = mod!;
  await openModel(p, areaId, CUST.id!);
  const kv = await entityTab(p, '고객');
  await expect(kv.locator('#ent-cls')).toHaveValue('A');
  await kv.locator('#ent-lv').selectOption('essential');
  const t = toastWith(p, '단계를 ‘본질적’(으)로 바꿨습니다');
  await expect(t.locator('.tx')).toHaveText('단계를 ‘본질적’(으)로 바꿨습니다 — 분류 ‘행위(A)’의 기본 단계(실용적)와 다릅니다');
  await expect(t.getByRole('button', { name: '실행 취소' })).toBeVisible();
  await saved(p);
  expect((await serverEnt(p, areaId, CUST.id!)).lv).toBe('essential');
});
test('[LG-R09][BH-model-542] 유형 바꾸기 — 제외할 테이블 유형(외부)이면 토스트 덧붙임 + ‘시스템 컬럼 제외’ 배지, 아니면 앞부분만', async () => {
  const p = mod!;
  await openModel(p, areaId, CUST.id!);
  const kv = await entityTab(p, '고객');
  await kv.locator('#ent-ty').selectOption('virtual');
  await expect(toastWith(p, '유형을 ‘가상’(으)로 바꿨습니다').locator('.tx')).toHaveText('유형을 ‘가상’(으)로 바꿨습니다');
  await expect(kv.locator('#ent-ty-x')).toHaveCount(0);
  await kv.locator('#ent-ty').selectOption('external');
  const t = toastWith(p, '유형을 ‘외부’(으)로 바꿨습니다');
  await expect(t.locator('.tx')).toHaveText('유형을 ‘외부’(으)로 바꿨습니다 — 이 유형은 시스템 컬럼을 붙이지 않습니다(설정 › 시스템 컬럼 › 제외할 테이블 유형)');
  await expect(t.getByRole('button', { name: '실행 취소' })).toBeVisible();
  await expect(kv.locator('#ent-ty-x')).toHaveText('시스템 컬럼 제외');
  await expect(kv.locator('#ent-ty-x')).toHaveAttribute('title', '설정 › 시스템 컬럼 › 제외할 테이블 유형');
  await saved(p);
  expect((await serverEnt(p, areaId, CUST.id!)).ty).toBe('external');
});
test('[LG-R09][BH-model-543] 조회 역할(tview) · 결재 중 — 분류 · 단계 · 유형이 글자로만, 고르기 칸 없음', async ({ browser }) => {
  const v = await newPage(browser, 'tview');
  await openModel(v, areaId, CUST.id!);
  const kv = await entityTab(v, '고객');
  await expect(kv.locator('select')).toHaveCount(0);
  await expect(kv.locator('dt')).toContainText(['분류', '단계', '유형']);
  await expect(kv).toContainText('분류행위(A)');
  await expect(kv).toContainText('단계본질적');
  await expect(kv).toContainText('유형외부');
  await expect(kv.locator('#ent-ty-x')).toHaveText('시스템 컬럼 제외');
  // 결재 중 영역(편집자도 지금 막힘) — 분류 없음 → ‘없음’, 단계 ‘—’, 유형 기본 ‘일반’
  await openModel(mod!, revId, id('g2'));
  const kv2 = await entityTab(mod!, '검토자식');
  await expect(kv2.locator('select')).toHaveCount(0);
  await expect(kv2).toContainText('분류없음');
  await expect(kv2).toContainText('단계—');
  await expect(kv2).toContainText('유형일반');
});

/* ================= LG-R08 서브타입 ================= */
test('[LG-R08][BH-model-179] 캔버스 — 논리 ‘X서브타입 · 배타 · 구분 <속성>’ + 하위 목록, 물리 ‘서브타입 → 한 테이블로 합침 · 구분 컬럼 <물리명>’, 통합은 둘 다', async () => {
  const p = mod!;
  await openModel(p, areaId, SUP.id!);
  const n = node(p, '산출물기본');
  await expect(n.locator('.subt .cap')).toHaveText(['X서브타입 · 배타 · 구분 산출물유형코드']);
  await expect(n.locator('.subt .kids span')).toHaveText(['문서산출물', '코드산출물']);
  await expect(node(p, '문서산출물').locator('.subt')).toHaveCount(0);
  await toView(p, 'P');
  await expect(n.locator('.subt .cap')).toHaveText(['서브타입 → 한 테이블로 합침 · 구분 컬럼 DLVRBL_TYPE_CD']);
  await toView(p, 'A');
  await expect(n.locator('.subt .cap')).toHaveText(['X서브타입 · 배타 · 구분 산출물유형코드', '물리: 한 테이블로 합침 · 구분 컬럼 DLVRBL_TYPE_CD']);
  await toView(p, 'L');
});
test('[BH-_shell-089] 모델 트리 — 논리 보기에 ‘서브타입 1’ 묶음, 펼치면 슈퍼타입 행 ‘산출물기본 · 배타 · 2’(툴팁 = 하위 이름) · 누르면 그 엔터티 선택, 물리 보기에는 없음', async () => {
  const p = mod!;
  await openModel(p, areaId, CUST.id!);
  const folder = p.locator('#tr-obj .k-folder').filter({ has: p.locator('.tn1', { hasText: /^서브타입$/ }) });
  await expect(folder).toBeVisible({ timeout: 30_000 });
  await expect(folder.locator('.tct')).toHaveText('1');
  await expect(folder).toHaveAttribute('title', '하나의 테이블을 종류별로 나눈 구조(예: 정규직 · 계약직)');
  await folder.click();
  const row = p.locator('#tr-obj [role="treeitem"]').filter({ has: p.locator('.tmeta', { hasText: /^배타 · 2$/ }) });
  await expect(row).toHaveCount(1);
  await expect(row.locator('.tn1')).toHaveText('산출물기본');
  await expect(row).toHaveAttribute('aria-label', /^산출물기본 서브타입 배타(, |$)/);
  await expect(row).toHaveAttribute('title', '문서산출물, 코드산출물');
  await row.click();
  await expect(rp(p).locator('#rp-title')).toHaveText('산출물기본');
  await toView(p, 'P');
  await expect(p.locator('#tr-obj .k-folder').filter({ has: p.locator('.tn1', { hasText: /^서브타입$/ }) })).toHaveCount(0);
  await toView(p, 'L');
});
test('[LG-R08][BH-model-297][BH-model-298][BH-model-544][BH-model-545] 엔터티 탭 서브타입 줄 → [분할 미리보기] 창: 전략 셋 · ‘지금’ · 표, 전략을 바꾸면 바로 바뀜 · 분할 경고', async () => {
  const p = mod!;
  await openModel(p, areaId, SUP.id!);
  const kv = await entityTab(p, '산출물기본');
  await expect(kv.locator('#ent-sub')).toContainText('배타 · 구분 산출물유형코드 · 문서산출물, 코드산출물');
  await expect(kv.locator('#sub-strat')).toContainText('물리 변환: 한 테이블로 합침(기본)');
  await kv.locator('#sub-prev').click();
  const dlg = p.getByRole('dialog', { name: '서브타입 물리 변환 — 산출물기본' });
  await expect(dlg).toBeVisible();
  await expect(dlg).toContainText('배타 서브타입 · 구분 산출물유형코드 · 문서산출물, 코드산출물. 고른 전략으로 물리 보기 · DDL에 만들어질 테이블을 미리 봅니다 — 논리 모델은 바뀌지 않습니다.');
  await expect(dlg.locator('label b')).toHaveText(['한 테이블로 합침', '서브타입별 테이블로 분할', '슈퍼 · 서브 각각 테이블']);
  await expect(dlg.locator('label').filter({ has: p.locator('.badge', { hasText: '지금' }) })).toContainText('한 테이블로 합침');
  await expect(dlg.getByRole('radio').first()).toBeFocused();
  // 합침: 슈퍼 테이블 하나 — 서브 고유 칸은 출처 · 널 허용
  await expect(dlg.locator('#subp-sum')).toHaveText('테이블 1개 · 컬럼 5개 (시스템 컬럼 제외)');
  await expect(dlg.locator('.subp-t b.mono')).toHaveText([`${TAG}_DLVRBL_M`]);
  await expect(dlg.locator('tbody tr td:last-child')).toHaveText(['', '', '', '문서산출물 · 널 허용', '코드산출물 · 널 허용']);
  // 분할: 서브마다 테이블(슈퍼 칸 복사) + 슈퍼가 부모인 관계 경고
  await dlg.getByRole('radio', { name: /서브타입별 테이블로 분할/ }).check();
  await expect(dlg.locator('#subp-sum')).toHaveText('테이블 2개 · 컬럼 8개 (시스템 컬럼 제외)');
  await expect(dlg.locator('.subp-t b.mono')).toHaveText([`${TAG}_DOC_M`, `${TAG}_COD_M`]);
  await expect(dlg.locator('.banner.warning')).toHaveText('슈퍼타입이 부모인 관계 1개는 분할하면 FK를 둘 테이블이 하나로 정해지지 않습니다 — ‘슈퍼 · 서브 각각 테이블’을 검토하세요');
  // 각각: 슈퍼 + 서브(슈퍼 PK를 PK · FK로)
  await dlg.getByRole('radio', { name: /슈퍼 · 서브 각각 테이블/ }).check();
  await expect(dlg.locator('#subp-sum')).toHaveText('테이블 3개 · 컬럼 7개 (시스템 컬럼 제외)');
  await expect(dlg.locator('table').nth(1).locator('tbody tr').first().locator('td')).toHaveText(['DLVRBL_NO', '산출물번호', 'V(10)', 'PK FK', '산출물기본']);
  await expect(dlg.locator('.banner.warning')).toHaveCount(0);
  // 논리 모델은 바뀌지 않음
  await dlg.getByRole('button', { name: '닫기' }).click();
  expect((await serverEnt(p, areaId, SUP.id!)).sub).toEqual(SUBDEF);
});
test('[BH-model-562] 서브타입 창 — Esc · [닫기]는 닫고 [분할 미리보기]로 포커스, 열린 동안 Tab · Shift+Tab은 창 안에서만', async () => {
  const p = mod!;
  await openModel(p, areaId, SUP.id!);
  const kv = await entityTab(p, '산출물기본');
  await kv.locator('#sub-prev').click();
  const dlg = p.getByRole('dialog', { name: '서브타입 물리 변환 — 산출물기본' });
  await expect(dlg).toBeVisible();
  for (let i = 0; i < 6; i++) {
    await p.keyboard.press('Tab');
    expect(await dlg.evaluate((d) => d.contains(document.activeElement)), `Tab ${i + 1}번째도 창 안`).toBe(true);
  }
  for (let i = 0; i < 6; i++) {
    await p.keyboard.press('Shift+Tab');
    expect(await dlg.evaluate((d) => d.contains(document.activeElement)), `Shift+Tab ${i + 1}번째도 창 안`).toBe(true);
  }
  await p.keyboard.press('Escape');
  await expect(dlg).toHaveCount(0);
  await expect(kv.locator('#sub-prev')).toBeFocused();
  await kv.locator('#sub-prev').click();
  await dlg.getByRole('button', { name: '닫기' }).click();
  await expect(dlg).toHaveCount(0);
  await expect(kv.locator('#sub-prev')).toBeFocused();
});
test('[LG-R08][BH-model-547] 권한 — 역할 없음(tview) = [이 전략으로 정하기] 없음(미리보기만) · 서버도 쓰기를 받지 않음, 결재 중 = 흐리게 + 이유 · 누르면 이유', async ({ browser }) => {
  const v = await newPage(browser, 'tview');
  await openModel(v, areaId, SUP.id!);
  const kv = await entityTab(v, '산출물기본');
  await kv.locator('#sub-prev').click();
  const dlg = v.getByRole('dialog', { name: '서브타입 물리 변환 — 산출물기본' });
  await expect(dlg.locator('#subp-sum')).toHaveText('테이블 1개 · 컬럼 5개 (시스템 컬럼 제외)');
  await expect(dlg.getByRole('button', { name: '이 전략으로 정하기' })).toHaveCount(0);
  // 서버 재검사 — tview의 공동 편집 연결은 조회 전용, 서브타입 칸을 써도 서버 문서는 그대로
  const ws = await CollabClient.tryOpen({ url: collab!.url, name: `model:${areaId}:${await verOf(mod!, areaId)}`, sid: await sidOf(v.context()) });
  expect(ws.denied, 'tview 접속').toBeNull();
  try {
    expect(ws.client.readOnly, 'tview = 조회 전용 연결').toBe(true);
    transactAtomic(ws.client.doc, (w) => setEntitySubtype(w, SUP.id!, { ...SUBDEF, phys: 'split' }));
    // TP5405-04 ②: 고정 대기 대신 서버의 거부 응답 · 사유 코드(read-only)를 기다려 단언 — ACK는 없음
    await waitUntil(() => ws.client.of('reject').length > 0, 15_000, 'tview 쓰기 거부 응답');
    expect(ws.client.of('reject').map((x) => x.reason), '거부 사유 = 조회 전용').toEqual(['read-only']);
    expect(ws.client.acked, '조회 전용 쓰기는 ACK 없음').toBe(0);
  } finally {
    ws.client.destroy();
  }
  expect((await serverEnt(mod!, areaId, SUP.id!)).sub, '조회 전용 쓰기는 서버 문서에 반영되지 않음').toEqual(SUBDEF);
  // 결재 중(편집 역할은 있는데 지금 막힘) — 흐리게 + 이유, 누르면 창 안에 이유
  const p = mod!;
  await openModel(p, revId, id('g1'));
  const kv2 = await entityTab(p, '검토부모');
  await kv2.locator('#sub-prev').click();
  const d2 = p.getByRole('dialog', { name: '서브타입 물리 변환 — 검토부모' });
  await d2.getByRole('radio', { name: /슈퍼 · 서브 각각 테이블/ }).check();
  const go = d2.getByRole('button', { name: '이 전략으로 정하기' });
  await expect(go).toHaveAttribute('aria-disabled', 'true');
  await expect(go).toHaveAttribute('title', '검토 중이라 편집할 수 없습니다');
  // 흐린 버튼(aria-disabled)은 누를 수 있다(R-17 — 이유를 알림). Playwright click은 aria-disabled를 기다리므로 클릭 이벤트로 누른다
  await go.dispatchEvent('click');
  await expect(d2.locator('#subp-msg')).toHaveText('검토 중이라 편집할 수 없습니다');
  await d2.getByRole('button', { name: '닫기' }).click();
  expect((await serverEnt(p, revId, id('g1'))).sub?.phys).toBeUndefined();
});
test('[LG-R08][LG-R09][BH-model-547] TP5405-04 ① 참조 엔터티(편집 역할이어도) — 분류 · 단계 · 유형은 글자로만(고르기 칸 없음), 서브타입 창은 미리보기만 · [이 전략으로 정하기] 없음(33 §2)', async () => {
  const p = mod!;
  // 참조 대상 영역 — 원본(산출물 영역의 산출물기본)을 가리키는 참조 사본에 분류 · 단계 · 유형 · 서브타입 정의가 실려 온 상태
  const refArea = await mkArea(`참조 ${TAG}`);
  const RSUP: EntityInput = {
    id: id('e-rsup'), name: '공통산출물', phys: `${TAG}_CMN_DLVRBL_M`, desc: '공통 산출물', ref: { area: areaId, id: SUP.id! }, cls: 'K', lv: 'essential', ty: 'virtual',
    attrs: [at('r1', '산출물번호', 'DLVRBL_NO', PK), at('r2', '산출물유형코드', 'DLVRBL_TYPE_CD')],
  };
  const RKID: EntityInput = { id: id('e-rkid'), name: '공통문서산출물', phys: `${TAG}_CMN_DOC_M`, desc: '공통 문서', attrs: [at('k1', '산출물번호', 'DLVRBL_NO', PK)] };
  await seed(p, refArea, (w) => {
    addEntity(w, { ...RSUP, sub: { kind: 'excl', disc: id('r2'), kids: [RKID.id!] } });
    addEntity(w, RKID);
    addView(w, { id: 'all', name: '전체', pos: [{ entity: RSUP.id!, x: 160, y: 200 }, { entity: RKID.id!, x: 700, y: 200 }] });
  });
  await openModel(p, refArea, RSUP.id!);
  const kv = await entityTab(p, '공통산출물');
  await expect(kv.locator('select')).toHaveCount(0);
  await expect(kv.locator('#ent-cls-v')).toHaveText('키(K)');
  await expect(kv).toContainText('단계본질적');
  await expect(kv).toContainText('유형가상');
  await kv.locator('#sub-prev').click();
  const dlg = p.getByRole('dialog', { name: '서브타입 물리 변환 — 공통산출물' });
  await expect(dlg.getByRole('radio')).toHaveCount(3);
  await dlg.getByRole('radio', { name: /슈퍼 · 서브 각각 테이블/ }).check();
  await expect(dlg.locator('#subp-sum')).toContainText('테이블 2개');
  await expect(dlg.getByRole('button', { name: '이 전략으로 정하기' })).toHaveCount(0);
  await dlg.getByRole('button', { name: '닫기' }).click();
  expect((await serverEnt(p, refArea, RSUP.id!)).sub?.phys, '참조 엔터티 전략 그대로').toBeUndefined();
});
test('[LG-R08][BH-model-546] [이 전략으로 정하기] — 지금 전략이면 흐리게 + ‘지금 전략과 같습니다’, 각각을 고르면 창이 닫히고 탭 줄 · 토스트 + 실행 취소 · 서버 저장', async () => {
  const p = mod!;
  await openModel(p, areaId, SUP.id!);
  const kv = await entityTab(p, '산출물기본');
  await kv.locator('#sub-prev').click();
  const dlg = p.getByRole('dialog', { name: '서브타입 물리 변환 — 산출물기본' });
  const go = dlg.getByRole('button', { name: '이 전략으로 정하기' });
  await expect(go).toHaveAttribute('aria-disabled', 'true');
  await expect(go).toHaveAttribute('title', '지금 전략과 같습니다');
  await go.dispatchEvent('click');
  await expect(dlg.locator('#subp-msg')).toHaveText('지금 전략과 같습니다');
  await dlg.getByRole('radio', { name: /슈퍼 · 서브 각각 테이블/ }).check();
  await expect(go).not.toHaveAttribute('aria-disabled', 'true');
  await go.click();
  await expect(dlg).toHaveCount(0);
  await expect(kv.locator('#sub-strat')).toContainText('물리 변환: 슈퍼 · 서브 각각 테이블');
  await expect(kv.locator('#sub-strat')).not.toContainText('(기본)');
  const t = toastWith(p, '서브타입 물리 변환을');
  await expect(t.locator('.tx')).toHaveText('‘산출물기본’ 서브타입 물리 변환을 ‘슈퍼 · 서브 각각 테이블’(으)로 정했습니다 — 물리 보기 · DDL은 [물리에 반영] 때 이 전략으로 만듭니다');
  await expect(t.getByRole('button', { name: '실행 취소' })).toBeVisible();
  await saved(p);
  expect((await serverEnt(p, areaId, SUP.id!)).sub).toEqual({ ...SUBDEF, phys: 'each' });
  // 다시 열면 ‘지금’ = 각각, 물리 캔버스 줄도 전략을 따름
  await p.reload();
  const kv2 = await entityTab(p, '산출물기본');
  await expect(kv2.locator('#sub-strat')).toContainText('물리 변환: 슈퍼 · 서브 각각 테이블');
  await toView(p, 'P');
  await expect(node(p, '산출물기본').locator('.subt .cap')).toHaveText(['서브타입 → 슈퍼 · 서브 각각 테이블']);
  await toView(p, 'L');
});
test('[LG-R08][BH-model-546] TP5405-01 하위 하나를 지운 뒤 전략을 바꿔도 저장된 하위 목록은 그대로(전략만) — 되살리면 서브타입 연결이 돌아옴', async () => {
  const p = mod!;
  // 다른 사람이 코드산출물을 지움(공동 편집 — 같은 묶음 grp로 되살린다)
  const grp = `g-${TAG}`;
  await seed(p, areaId, (w) => {
    expect(deleteEntity(w, COD.id!, { by: 'e2e', grp }).ok).toBe(true);
  });
  await openModel(p, areaId, SUP.id!);
  const kv = await entityTab(p, '산출물기본');
  await expect(kv.locator('#ent-sub')).toContainText('구분 산출물유형코드 · 문서산출물');
  await expect(kv.locator('#ent-sub')).not.toContainText('코드산출물');
  await expect(kv.locator('#ent-sub')).not.toContainText(COD.id!);
  await kv.locator('#sub-prev').click();
  const dlg = p.getByRole('dialog', { name: '서브타입 물리 변환 — 산출물기본' });
  await dlg.getByRole('radio', { name: /서브타입별 테이블로 분할/ }).check();
  await dlg.getByRole('button', { name: '이 전략으로 정하기' }).click();
  await expect(dlg).toHaveCount(0);
  await saved(p);
  expect(await serverRawSub(p, areaId, SUP.id!), '저장된 정의 = 지운 하위도 그대로 · 전략만 split').toEqual({ ...SUBDEF, phys: 'split' });
  // 되살리면 서브타입 연결이 돌아온다(화면 · 서버 문서)
  await seed(p, areaId, (w) => {
    expect(restoreGroup(w, grp).restored).toContain(COD.id!);
  });
  await expect(kv.locator('#ent-sub')).toContainText('문서산출물, 코드산출물');
  expect((await serverEnt(p, areaId, SUP.id!)).sub).toEqual({ ...SUBDEF, phys: 'split' });
});
test('[LG-R08][BH-model-546] TP5405-02 슈퍼타입 PK가 없으면 ‘각각’은 흐리게 + 공용 저장 검증 이유(창 안), 눌러도 저장 요청이 나가지 않음', async () => {
  const p = mod!;
  const NSUP: EntityInput = { id: id('e-nsup'), name: '무키상위', phys: `${TAG}_NOPK_M`, desc: '키 없는 슈퍼', attrs: [at('n1', '무키구분코드', 'NOPK_SE_CD'), at('n2', '무키명', 'NOPK_NM')] };
  const NKID: EntityInput = { id: id('e-nkid'), name: '무키하위', phys: `${TAG}_NOPK_S_M`, desc: '키 없는 서브', attrs: [at('m1', '무키하위명', 'NOPK_S_NM')] };
  await seed(p, areaId, (w) => {
    addEntity(w, NSUP);
    addEntity(w, NKID);
    setEntitySubtype(w, NSUP.id!, { kind: 'excl', disc: id('n1'), kids: [NKID.id!] });
    setPositions(w, 'all', new Map([[NSUP.id!, { x: 160, y: 1100 }], [NKID.id!, { x: 620, y: 1100 }]]));
  });
  await openModel(p, areaId, NSUP.id!);
  const kv = await entityTab(p, '무키상위');
  await kv.locator('#sub-prev').click();
  const dlg = p.getByRole('dialog', { name: '서브타입 물리 변환 — 무키상위' });
  await dlg.getByRole('radio', { name: /슈퍼 · 서브 각각 테이블/ }).check();
  const go = dlg.getByRole('button', { name: '이 전략으로 정하기' });
  const why = '슈퍼 · 서브 각각 테이블로 나누려면 슈퍼타입 PK가 필요합니다 — 슈퍼타입 PK를 정하거나 다른 전략을 고르세요';
  await expect(go).toHaveAttribute('aria-disabled', 'true');
  await expect(go).toHaveAttribute('title', why);
  const before = await serverRawSub(p, areaId, NSUP.id!);
  await go.dispatchEvent('click');
  await expect(dlg.locator('#subp-msg')).toHaveText(why);
  await expect(dlg, '창은 열린 채').toBeVisible();
  await expect(toastWith(p, '서브타입 물리 변환을')).toHaveCount(0);
  await expect(p.locator('#savest')).not.toContainText('저장 중');
  expect(await serverRawSub(p, areaId, NSUP.id!), '서버 문서 그대로(요청 없음)').toEqual(before);
  // 전제를 지키는 전략(분할)은 흐리지 않는다
  await dlg.getByRole('radio', { name: /서브타입별 테이블로 분할/ }).check();
  await expect(go).not.toHaveAttribute('aria-disabled', 'true');
  await dlg.getByRole('button', { name: '닫기' }).click();
});

/* ================= LG-R06 M:N 해소 미리보기(P2 구현 재확인 · 이름 제안) ================= */
test('[LG-R06][BH-model-314] 관계 패널 · M:N — 교차 엔터티 이름 제안(‘두 이름 + 관계’ · 물리 ‘_R’) · 식별 관계 2개 · PK, [교차 엔터티로 해소]는 제안 이름 그대로 식별 관계 2개를 만든다', async () => {
  const p = mod!;
  await openModel(p, areaId, STU.id!);
  await p.locator(`.react-flow__edge[data-id="${R_MN}"] path.hit`).dispatchEvent('click');
  const ban = rp(p).locator('#mn-ban');
  await expect(ban).toContainText('M:N 해소 필요');
  await expect(ban).toContainText(`교차 엔터티 제안: 학생과목관계 ${TAG}_STU_${TAG}_SBJ_R · 식별 관계 2개 · PK = 학생번호, 과목코드`);
  const before = await p.locator('.react-flow__edge').count();
  await rp(p).locator('#mn-go').click();
  await expect(toastWith(p, '‘학생과목관계’').locator('.tx')).toHaveText(/^M:N을 해소했습니다 — 교차 엔터티 ‘학생과목관계’ · 식별 관계 2개 · PK 2개/);
  await expect(p.locator(`.react-flow__edge[data-id="${R_MN}"]`)).toHaveCount(0);
  await expect(p.locator('.react-flow__edge')).toHaveCount(before + 1);
  const x = node(p, '학생과목관계');
  await expect(x).toBeVisible();
  await expect(x.locator('.pk .ar')).toHaveCount(2);
  await saved(p);
  const c = await CollabClient.open({ url: collab!.url, name: `model:${areaId}:${await verOf(p, areaId)}`, sid: await sidOf(p.context()) });
  try {
    const it = liveItems(c.doc);
    const cross = it.entities.find((e) => e.name === '학생과목관계')!;
    expect(cross.phys, '물리명 제안 그대로').toBe(`${TAG}_STU_${TAG}_SBJ_R`);
    const rels = it.relations.filter((r) => r.to === cross.id);
    expect(rels.map((r) => r.kind).sort(), '식별 관계 2개(기본)').toEqual(['id', 'id']);
    expect(rels.map((r) => r.from).sort()).toEqual([STU.id!, SBJ.id!].sort());
  } finally {
    c.destroy();
  }
});
