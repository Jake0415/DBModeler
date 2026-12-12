// 묶음 ③ 끝 점검(T-P3-305) — 도메인 그룹 · 검수 기준이 다른 화면과 이어지는 길, 계정별 권한.
// - 기대 근거: docs/impl/trace/behaviors/domain-groups.json · rules.json · docs/ux/31-inspection-policy-v2.md §5 · packages/rules PERMS(dict.group = DA · dict.request = 모델러/업무/DA · rules.edit = DA/Admin).
// - 실제 API · worker · 공동 편집 서버 · DB. 자료는 API · 화면 · 공동 편집으로만 만든다(DB 직접 넣기 없음). 파일 시작 · 끝에 DB를 시드에서 다시 만든다.
import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { addEntity, addView, transactAtomic } from '../../packages/model-doc/src/index';
import { mkArea, mkSystem, startFixedCollab, submitArea } from '../fixtures/area-admin-data';
import { readyBatch, rowAt, submitApi } from '../fixtures/dict-batch-data';
import { WORD_HEAD, smallXlsx } from '../fixtures/dict-batch-xlsx';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { APPROVER, apiLogin, gotoIdle, ok, pageAs, requestDict, search, toastWith, type Doc, type Item, type Step } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { CollabClient, sidOf, stopCollab, waitUntil, type CollabHandle } from './collab-server';
import { approveInPanel, collabEnvProblem, openDoc, openNewForm, submitBasket } from './support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial' });
let worker: ChildProcess | null = null;
let collab: CollabHandle | null = null;
const api: Record<string, APIRequestContext> = {};
const pages = new Map<string, Page>();
// afterAll은 등록 순서대로 — worker · collab 끄기가 DB 되돌리기보다 먼저
test.afterAll('화면 · worker · collab 끄기', async () => {
  try {
    for (const p of pages.values()) await p.context().close().catch(() => undefined);
    for (const c of Object.values(api)) await c.dispose();
  } finally {
    stopImportWorker(worker);
    worker = null;
    const h = collab;
    collab = null;
    await stopCollab(h);
  }
});
resetScenarioBeforeAll();
test.beforeAll('worker · collab · 시스템', async () => {
  test.setTimeout(300_000);
  const problem = collabEnvProblem();
  expect(problem, problem ?? '').toBeNull();
  worker = await startImportWorker();
  collab = await startFixedCollab();
  await mkSystem(await as('tadm'), { code: 'ERP', name: '통합ERP', dbms: 'Oracle', ver: '19c', schema: 'ERP' });
});
test.beforeEach(() => test.setTimeout(240_000));

const BASE = `http://localhost:${process.env.WEB_PORT || 5173}`;
const as = async (id: string) => (api[id] ??= await apiLogin(BASE, id));
const pg = async (browser: Browser, id: string) => {
  if (!pages.has(id)) pages.set(id, await pageAs(browser, BASE, id));
  return pages.get(id)!;
};
const key = () => ({ 'Idempotency-Key': randomUUID() });

/* ---------- 도메인 그룹 ---------- */

interface Cls { id: string; ver: number; name: string; status: string; domainCount: number }
interface Grp { id: string; rev: number; name: string; src: string; status: string; classes: Cls[] }
const groups = async (): Promise<Grp[]> => (await ok<{ items: Grp[] }>(await (await as('tda')).get('/api/v1/domain-groups'), '그룹 목록')).items;
const GROUP = '이음그룹';
const CLASS = '이음가산';

test('그룹 추가(DA) → 분류 · 도메인을 한 바구니로 신청(모델러) → 승인 두 단계 → 분류 · 도메인 · 그룹 상세에 반영', async ({ browser }) => {
  const da = await pg(browser, 'tda'), mod = await pg(browser, 'tmod');
  await gotoIdle(da, '/domain-groups');
  await da.locator('#b-gadd').click();
  await da.locator('#g-name').fill(GROUP);
  await da.locator('#g-desc').fill('이어서 쓰는 그룹');
  await da.locator('#g-why').fill('기관 도메인 정비');
  await da.locator('#g-go').click();
  await expect(toastWith(da, `도메인 그룹 ‘${GROUP}’을 추가했습니다`)).toBeVisible();
  const g = (await groups()).find((x) => x.name === GROUP)!;

  // 모델러는 그 그룹을 골라 분류를 담고, 사전 화면에서 그 분류로 도메인을 만든다
  await gotoIdle(mod, `/domain-groups?sel=${g.id}`);
  await mod.locator('#b-cadd').click();
  await expect(mod.locator('#c-group')).toHaveValue(g.id);
  await mod.locator('#c-name').fill(CLASS);
  await mod.locator('#c-fw').selectOption('가산금');
  await mod.locator('#c-desc').fill('이음 분류');
  await mod.locator('#c-go').click();
  await toastWith(mod, `분류 ‘${CLASS}’`).getByRole('button', { name: '바구니 열기' }).click();
  await expect(mod).toHaveURL(/\/dictionary\?basket=1/);
  await openNewForm(mod);
  await mod.locator('.chip[data-rq="domain"]').click();
  await mod.locator('#dm-grp').selectOption(GROUP);
  await expect(mod.locator('#dm-fw option')).toHaveText([`${CLASS} · 형식단어 가산금 (바구니)`]);
  await mod.locator('#dm-type').selectOption('V');
  await mod.locator('#dm-len').fill('20');
  await mod.locator('#dm-desc').fill('이음 도메인');
  await expect(mod.locator('#dm-name')).toHaveText(`${CLASS}V20`);
  await mod.locator('#add-domain').click();
  await expect(mod.locator('#q-body tr[data-key]')).toHaveCount(2);
  const id = await submitBasket(mod, '분류와 도메인을 함께 신청');

  // 신청 중 — 그룹은 사용 중지할 수 없고 분류는 흐린 행
  await gotoIdle(da, `/domain-groups?sel=${g.id}`);
  await expect(da.locator('#rows tr.pend').filter({ hasText: CLASS })).toContainText(`신청 중 ${id}`);
  await expect(da.locator('#g-unuse')).toBeDisabled();

  await openDoc(da, id);
  expect((await approveInPanel(da, id)).status()).toBe(200);
  expect((await groups()).find((x) => x.id === g.id)!.classes, '마지막 승인 전에는 반영하지 않음').toEqual([]);
  const own = await pg(browser, 'town');
  await openDoc(own, id);
  expect((await approveInPanel(own, id)).status()).toBe(200);

  const now = (await groups()).find((x) => x.id === g.id)!;
  expect(now.classes).toMatchObject([{ name: CLASS, status: 'active', domainCount: 1 }]);
  await gotoIdle(mod, `/domain-groups?sel=${now.classes[0]!.id}`);
  await expect(mod.locator('#pn-detail .rp-head .badge')).toHaveText(['기관', '도메인분류', '유효']);
  await mod.locator('#pn-detail').getByRole('link', { name: `${CLASS}V20` }).click();
  await expect(mod.getByRole('complementary', { name: '항목 상세' })).toContainText(`${CLASS}V20`);
  // 반영된 분류는 다음 도메인 신청의 목록에 ‘(바구니)’ 없이 나온다
  await gotoIdle(mod, '/dictionary?req=domain');
  await mod.locator('#dm-grp').selectOption(GROUP);
  await expect(mod.locator('#dm-fw option')).toHaveText([`${CLASS} · 형식단어 가산금`]);
  // 쓰는 그룹이 됐다 — 사용 중지할 수 없다
  await gotoIdle(da, `/domain-groups?sel=${g.id}`);
  await expect(da.locator('#g-unuse')).toBeDisabled();
  await expect(da.locator('#pn-detail .rp-foot')).toContainText(`사용 중인 분류 1개(${CLASS})가 있어 사용 중지로 바꿀 수 없습니다`);
});

/* ---------- 검수 기준 ---------- */

interface Body {
  fields: { word: { abbr: { max: number | null } } };
  model: { entity: { phys: { max: number | null } } };
}
interface Policy { ver: number; body: Body }
const policy = async () => ok<Policy>(await (await as('tda')).get('/api/v1/rule-policy'), '검수 기준');
/** 저장된 기준을 바꾼다 — 영향 작업이 끝난 뒤 PUT */
async function saveRules(fn: (b: Body) => void): Promise<number> {
  const c = await as('tda');
  const cur = await policy();
  const body = structuredClone(cur.body);
  fn(body);
  let imp = await ok<{ id: string; state: string }>(await c.post('/api/v1/rule-policy/impacts', { headers: key(), data: { body } }), '영향 시작');
  for (let i = 0; i < 60 && imp.state !== 'done'; i++) {
    expect(imp.state, '영향 작업').not.toBe('failed');
    await new Promise((r) => setTimeout(r, 1_000));
    imp = await ok(await c.get(`/api/v1/rule-policy/impacts/${imp.id}`), '영향');
  }
  return (await ok<{ policy: Policy }>(await c.put('/api/v1/rule-policy', { headers: { 'If-Match': String(cur.ver) }, data: { body, impactId: imp.id, ack: true } }), '저장')).policy.ver;
}
/** 좁은 기준 — 단어 영문약어명 · 테이블 물리명 5자 / 푼 기준 — 처음 값 */
let first: Body | null = null;
const tight = (b: Body) => {
  b.fields.word.abbr.max = 5;
  b.model.entity.phys.max = 5;
};
const loose = (b: Body) => {
  b.fields.word.abbr.max = first!.fields.word.abbr.max;
  b.model.entity.phys.max = first!.model.entity.phys.max;
};
const getDoc = async (id: string) => ok<Doc>(await (await as('tda')).get(`/api/v1/approvals/${id}`), `${id} 조회`);
const approve = async (id: string) => {
  const d = await getDoc(id);
  return (await as(APPROVER[d.step as Step])).post(`/api/v1/approvals/${id}/approve`, { headers: { 'If-Match': String(d.rev) }, data: {} });
};
const compliance = async (areaId: string) => {
  const r = await ok<Record<string, unknown>>(await (await as('tmod')).get(`/api/v1/areas/${areaId}/compliance`), '산출물 준수검사');
  return JSON.stringify(r);
};
const WORD = { name: '이음여섯', abbr: 'ZQXWVK' };
const XL = { name: '이음엑셀', abbr: 'ZQXWJK' };
let area = '';
let docs: { word: string; excel: string; model: string };

/** 모델 화면 — 준수율 · 미준수 · [확정 신청]에 적힌 막음 수 */
async function modelState(p: Page): Promise<{ rate: string; bad: string }> {
  await p.goto(`/model?area=${area}`);
  await expect(p.locator('.react-flow__node')).toHaveCount(1, { timeout: 30_000 });
  await expect(p.locator('#rate')).toHaveText(/%$/);
  return { rate: await p.locator('#rate').innerText(), bad: await p.locator('#c-bad').innerText() };
}

test('준비 — 처음 기준에서 준수율 100% · 막음 없는 작업본', async ({ browser }) => {
  first = (await policy()).body;
  area = await mkArea(await as('tadm'), 'ERP', { name: '이음영역' });
  const p = await pg(browser, 'tmod');
  const v = (await ok<{ items: Array<{ ver: number; state: string }> }>(await p.request.get(`/api/v1/areas/${area}/versions`), '버전')).items.find((x) => x.state === 'edit')!;
  const c = await CollabClient.open({ url: collab!.url, name: `model:${area}:${v.ver}`, sid: await sidOf(p.context()) });
  try {
    transactAtomic(c.doc, (w) => {
      addEntity(w, {
        id: 'e-1', name: '공통코드', phys: 'CMN_CD', desc: '공통 코드 원본', ex: true, exReason: '이음 시험 예외',
        attrs: [{ id: 'a-1', name: '코드', phys: 'CD', type: 'V', len: 10, scale: null, pk: true, nn: true, dom: null, desc: '코드 값 설명', s: 'ex', exReason: '이음 시험 예외' }],
      });
      addView(w, { id: 'all', name: '전체', pos: [{ entity: 'e-1', x: 160, y: 320 }] });
    });
    await waitUntil(() => c.acked > 0, 20_000, '시험 모델 저장 ACK');
  } finally {
    c.destroy();
  }
  expect(await modelState(p)).toEqual({ rate: '100%', bad: '0' });
  await expect(p.locator('#confirm-btn')).toHaveText('확정 신청');
});

test('[BH-rules-036][BH-rules-055] 검수 기준을 화면에서 좁히면 준수율 · 모델 검증 · 확정 신청 · 사전 신청 검사 · 직접 등록 · 엑셀이 모두 새 기준을 따른다', async ({ browser }) => {
  // 바꾸기 전에 검증한 엑셀 묶음
  const before = await readyBatch(await as('tmodin'), 'word', '앞기준.xlsx', await smallXlsx(WORD_HEAD, [['이음앞기준', 'ZQXWQK', 'before word', '바꾸기 전에 검증한 단어']]));
  const da = await pg(browser, 'tda');
  await gotoIdle(da, '/rules');
  for (const id of ['word-abbr', 'entity-phys']) {
    await da.locator(`[data-tog="${id}"]`).click();
    await da.locator(`#mx-${id}`).fill('5');
  }
  // ③ 모델 정의 · 설명 영향도 같은 저장에서
  await da.locator('#mi-len').fill('9');
  await da.locator('[data-mi="defShort"][data-v="block"]').click();
  await da.locator('#r-save').click();
  const dlg = da.getByRole('dialog');
  await expect(dlg).toContainText('② 변경 규칙 4건');
  await expect(dlg).toContainText(/모델 정의 · 설명 신규 막음 [1-9]\d*개/, { timeout: 60_000 });
  await expect(dlg).toContainText(/재검증 대상 엑셀 묶음 1개/);
  const ack = da.locator('#rc-ack');
  await expect(da.locator('#rc-ok:enabled').or(ack)).toBeVisible({ timeout: 60_000 });
  if (await ack.isVisible()) await ack.check();
  await da.locator('#rc-ok').click();
  await expect(toastWith(da, '검수 기준 v4로 저장했습니다')).toBeVisible();

  // 모델 — 준수율 · 미준수 · 모델 검증 · 확정 신청
  const mod = await pg(browser, 'tmod');
  expect(await modelState(mod)).toEqual({ rate: '50%', bad: '1' });
  expect(await compliance(area), '산출물 준수검사도 같은 값').toContain('"rate":50');
  const btn = mod.locator('#confirm-btn');
  await expect(btn.locator('.cb-n')).toHaveText(/^[1-9]/);
  await btn.click();
  await expect(mod.locator('#ck-body')).toContainText('5자');
  await expect(mod.locator('#ck-basis')).toContainText('정의 · 설명 기준: 비어 있음 = 막음 · 이름과 같음 · 9자 미만 = 막음');
  // 서버도 같은 기준으로 거절한다
  const c = await as('tmod');
  const v = (await ok<{ items: Array<{ ver: number; rev: number; state: string }> }>(await c.get(`/api/v1/areas/${area}/versions`), '버전')).items.find((x) => x.state === 'edit')!;
  const submit = (seq: number) => c.post(`/api/v1/areas/${area}/versions/${v.ver}/submit`, { headers: key(), data: { expectedRev: v.rev, expectedSeq: seq, title: '좁은 기준', why: '시험' } });
  let sub = await submit(0);
  if (sub.status() === 409) sub = await submit(((await sub.json()) as { detail: { frozenSeq: number } }).detail.frozenSeq);
  expect(sub.status(), await sub.text()).toBe(422);
  expect(((await sub.json()) as { code: string }).code).toBe('VALIDATION_MODEL_CHECK');

  // 사전 신청 — 화면 안내와 서버 거절
  await gotoIdle(mod, '/dictionary?all=1&req=word');
  await expect(mod.locator('#wd-lim')).toContainText('5자 이내');
  const refused = await c.post('/api/v1/approvals', { headers: key(), data: { type: 'dict', basket: randomUUID(), title: '여섯 자 단어', why: '시험', items: [{ key: 'w', kind: 'word', op: 'add', ...WORD, after: { eng: 'six word', description: '여섯 자 단어 설명' } }] } });
  expect(refused.status(), await refused.text()).toBeGreaterThanOrEqual(400);
  expect(await refused.text()).toContain('5자');
  // 직접 등록
  await gotoIdle(mod, '/dict-grid');
  await mod.locator('#ktabs [data-k="word"]').click(); // 첫 탭은 도메인분류(목업 fresh — F-1325) → 단어 탭으로
  await mod.getByLabel('단어명 1행').fill(WORD.name);
  await mod.getByLabel('영문약어명 1행').fill(WORD.abbr);
  await expect(mod.locator('#gb tr.mrow .msg.er')).toContainText('5자');
  // 엑셀 — 새로 올리면 오류, 앞에 검증한 묶음은 다시 검증하라는 안내
  const xl = await pg(browser, 'tmodin');
  const b = await readyBatch(await as('tmodin'), 'word', '좁은기준.xlsx', await smallXlsx(WORD_HEAD, [[XL.name, XL.abbr, 'excel word', '엑셀로 올린 단어']]));
  await xl.goto(`/excel-import?resume=${b.id}`);
  await expect(rowAt(xl, 2).locator('.st .badge')).toHaveText('오류');
  await xl.goto(`/excel-import?resume=${before.id}`);
  await expect(xl.locator('#stale-banner')).toContainText('검수 기준이 v3 → v4로 바뀌었습니다');
});

test('기준을 풀면 다시 통과한다 — 확정 신청 · 사전 신청 · 엑셀 신청을 낸다', async ({ browser }) => {
  await saveRules((b) => Object.assign(b, structuredClone(first!)));
  expect(await modelState(await pg(browser, 'tmod'))).toEqual({ rate: '100%', bad: '0' });
  const word = await requestDict(BASE, '여섯 자 단어', [{ key: 'w', kind: 'word', op: 'add', ...WORD, after: { eng: 'six word', description: '여섯 자 단어 설명' } }], 'none');
  const inn = await as('tmodin');
  const b = await readyBatch(inn, 'word', '푼기준.xlsx', await smallXlsx(WORD_HEAD, [[XL.name, XL.abbr, 'excel word', '엑셀로 올린 단어']]));
  const excel = await submitApi(inn, b.id, '푼 기준 엑셀 신청');
  const model = await submitArea(await as('tmod'), area, '푼 기준 확정 신청');
  docs = { word: word.id, excel, model: model.id };
});

test('승인 전에 기준을 다시 좁히면 세 신청 모두 승인 재검사에서 막힌다 — 반영 없음', async ({ browser }) => {
  const ver = await saveRules(tight);
  for (const [what, id] of Object.entries(docs)) {
    const r = await approve(id);
    expect(r.status(), `${what} — ${await r.text()}`).toBe(409);
    expect(await r.text(), what).toContain('5자');
    // 낸 때의 판(푼 기준)이 아니라 지금 판으로 판정했다
    expect(((await r.json()) as { detail: { rulesVer: number; rulesVerAtSubmit: number } }).detail, what).toMatchObject({ rulesVer: ver, rulesVerAtSubmit: ver - 1 });
    expect((await getDoc(id)).step, `${what} 단계 그대로`).toBe('da');
  }
  expect((await search(BASE, '이음')).filter((x) => x.kind === 'word')).toEqual([]);
  // 결재함 — 막은 이유를 화면에도 보인다
  const da = await pg(browser, 'tda');
  const pn = await openDoc(da, docs.word);
  await pn.getByRole('tab', { name: '검사 결과' }).click();
  await expect(pn).toContainText(`현재 v${ver}`);
  await expect(pn).toContainText('5자');
});

test('다시 풀면 같은 신청이 끝까지 승인된다 — 사전 반영 · 모델 확정', async () => {
  await saveRules(loose);
  for (const [what, id] of Object.entries(docs)) {
    for (let i = 0; i < 4 && (await getDoc(id)).step !== 'done'; i++) {
      const r = await approve(id);
      expect(r.status(), `${what} — ${await r.text()}`).toBe(200);
    }
    expect((await getDoc(id)).step, what).toBe('done');
  }
  expect((await search(BASE, '이음')).filter((x) => x.kind === 'word').map((x) => x.name).sort()).toEqual([XL.name, WORD.name].sort());
  const vs = await ok<{ items: Array<{ ver: number; state: string }> }>(await (await as('tmod')).get(`/api/v1/areas/${area}/versions`), '버전');
  expect(vs.items.find((x) => x.ver === 1)?.state).toBe('confirmed');
});

/* ---------- 권한 ---------- */

// 계정 → [그룹 관리, 사전 신청, 검수 기준 고치기]
const ROLES = [
  ['tda', true, true, true],
  ['tmod', false, true, false],
  ['tadm', false, false, true],
  ['tview', false, false, false],
] as const;

test('[BH-domain-groups-002][BH-domain-groups-003][BH-domain-groups-004][BH-domain-groups-018][BH-domain-groups-039][BH-rules-002][BH-rules-009] 네 계정 — 화면 단추(숨김 · 안내)', async ({ browser }) => {
  const g = (await groups()).find((x) => x.name === GROUP)!;
  for (const [who, group, request, rules] of ROLES) {
    const p = await pg(browser, who);
    await gotoIdle(p, `/domain-groups?sel=${g.id}`);
    await expect(p.locator('#pn-detail h2')).toHaveText(GROUP);
    await expect(p.locator('#b-gadd'), `${who} 그룹 추가`).toHaveCount(group ? 1 : 0);
    for (const s of ['#b-cadd', '#b-basket']) await expect(p.locator(s), `${who} ${s}`).toHaveCount(request ? 1 : 0);
    await expect(p.locator('#g-edit'), `${who} 그룹 수정`).toHaveCount(group ? 1 : 0);
    if (!group) await expect(p.locator('#pn-detail .rp-foot')).toHaveText('조회 전용 — 도메인 그룹 직접 관리는 DA만 할 수 있습니다');
    await gotoIdle(p, `/domain-groups?sel=${g.classes[0]!.id}`);
    await expect(p.locator('#pn-detail h2')).toHaveText(CLASS);
    if (request) await expect(p.locator('#c-chg')).toBeVisible();
    else await expect(p.locator('#pn-detail .rp-foot')).toHaveText('조회 전용 — 분류 변경 · 사용 중지 신청은 모델러 · 업무 담당자 · DA만 할 수 있습니다');
    await expect(p.locator('#c-chg')).toHaveCount(request ? 1 : 0);

    await gotoIdle(p, '/rules');
    await expect(p.locator('#pol-head')).toBeVisible();
    await expect(p.locator('#r-ro'), `${who} 조회 전용 배너`).toHaveCount(rules ? 0 : 1);
    await expect(p.locator('#t-def')).toHaveCount(rules ? 1 : 0);
    await expect(p.locator('[data-tog="word-abbr"]')).toHaveCount(rules ? 1 : 0);
    await expect(p.locator('[data-prop="word-abbr"]')).toHaveCount(rules ? 0 : 1);
    await expect(p.locator('#mi-len')).toBeEnabled({ enabled: rules });
  }
});

test('[BH-domain-groups-032][BH-rules-030] 네 계정 — 화면을 거치지 않은 요청은 서버가 403으로 거절하고 아무것도 바뀌지 않는다', async () => {
  const g = (await groups()).find((x) => x.name === GROUP)!, c = g.classes[0]!, p0 = await policy();
  for (const [who, group, request, rules] of ROLES) {
    const ctx = await as(who);
    const st = async (r: Promise<{ status(): number }>) => (await r).status();
    const denied: Array<[string, Promise<{ status(): number }>]> = [];
    if (!group)
      denied.push(
        ['그룹 추가', ctx.post('/api/v1/domain-groups', { headers: key(), data: { name: `거절${who}`, description: 'd', why: 'w' } })],
        ['그룹 수정', ctx.patch(`/api/v1/domain-groups/${g.id}`, { headers: { 'If-Match': String(g.rev) }, data: { name: g.name, description: '거절', why: 'w' } })],
        ['그룹 사용 중지', ctx.post(`/api/v1/domain-groups/${g.id}/status`, { headers: { 'If-Match': String(g.rev) }, data: { status: 'retired', why: 'w' } })],
      );
    if (!request)
      denied.push(['분류 신청', ctx.post('/api/v1/approvals', { headers: key(), data: { type: 'dict', basket: randomUUID(), title: '거절', why: 'w', items: [{ kind: 'class', op: 'change', id: c.id, ver: c.ver, name: c.name, after: { description: '거절' } }] as unknown as Item[] } })]);
    if (!rules)
      denied.push(
        ['영향 확인', ctx.post('/api/v1/rule-policy/impacts', { headers: key(), data: { body: p0.body } })],
        ['기준 저장', ctx.put('/api/v1/rule-policy', { headers: { 'If-Match': String(p0.ver) }, data: { body: p0.body, impactId: randomUUID() } })],
        ['제안 처리', ctx.post('/api/v1/rule-policy/proposals/1/decide', { headers: { 'If-Match': '1' }, data: { state: 'applied' } })],
      );
    for (const [what, r] of denied) expect(await st(r), `${who} ${what}`).toBe(403);
    // 조회는 누구나
    for (const u of ['/api/v1/domain-groups', `/api/v1/domain-groups/${g.id}`, '/api/v1/rule-policy']) expect(await st(ctx.get(u)), `${who} ${u}`).toBe(200);
  }
  const now = (await groups()).find((x) => x.id === g.id)!;
  expect([now.rev, now.status, now.classes[0]!.ver]).toEqual([g.rev, g.status, c.ver]);
  expect((await policy()).ver).toBe(p0.ver);
});

test('[BH-rules-041] 열람자도 기준 변경을 제안할 수 있고 DA · 관리자에게만 처리 단추가 보인다', async ({ browser }) => {
  const v = await pg(browser, 'tview');
  await gotoIdle(v, '/rules');
  await v.locator('[data-prop="word-abbr"]').click();
  await v.locator('#pp-w').fill('열람자 제안');
  await v.locator('#pp-y').fill('약어가 겹침');
  await v.locator('#pp-ok').click();
  await expect(toastWith(v, '제안을 보냈습니다 — 변경 제안에서 상태를 확인하세요')).toBeVisible();
  for (const [who, n] of [['tda', 3], ['tadm', 3]] as const) {
    const p = await pg(browser, who);
    await gotoIdle(p, '/rules');
    await expect(p.locator('#props tbody tr').filter({ hasText: '열람자 제안' }).getByRole('button')).toHaveCount(n);
  }
  const m = await pg(browser, 'tmod');
  await gotoIdle(m, '/rules');
  await expect(m.locator('#props'), '남의 제안은 보이지 않음').not.toContainText('열람자 제안');
});

test('[BH-domain-groups-016][BH-domain-groups-019][BH-rules-028] 권한이 있어도 지금 못 하는 일은 흐려지고 이유가 보인다', async ({ browser }) => {
  const p = await pg(browser, 'tda');
  const list = await groups();
  for (const [id, why] of [[list.find((x) => x.src === 'common')!.id, '공통(행안부) 표준은 조회 전용입니다'], [list.find((x) => x.name === GROUP)!.id, `사용 중인 분류 1개(${CLASS})가 있어 사용 중지로 바꿀 수 없습니다 — 분류를 먼저 정리하세요`]] as const) {
    await gotoIdle(p, `/domain-groups?sel=${id}`);
    await expect(p.locator('#g-unuse')).toBeDisabled();
    await expect(p.locator('#pn-detail .rp-foot')).toContainText(why);
  }
  await gotoIdle(p, '/rules');
  await p.locator('[data-nsep][value="-"]').check();
  await expect(p.locator('#r-save')).toHaveAttribute('aria-disabled', 'true');
  await expect(p.locator('#r-bar-t')).toContainText(/설정 충돌 \d+건 — 해결해야 저장할 수 있습니다/);
  await p.locator('#r-reset').click();
});
