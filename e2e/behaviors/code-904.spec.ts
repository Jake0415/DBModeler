// T-P3-904 — 코드 · 코드값 E2E 보강: 신청 폼(BH-dictionary-164 ~ 172 · 112) · 신청 → 승인 반영(MD-30 · 31 · 33) · 컬럼 코드 그룹(MD-32) · 시스템 전용 코드 가림(R-28).
// 기대 근거: docs/impl/trace/behaviors/{dictionary,dict-grid,std-common}.json, docs/spec/da-feature-spec/30-metadata-design.md MD-30 ~ 33. 구현에서 기대를 베끼지 않는다.
// 기대와 구현이 다르면 실패로 둔다(skip · fixme 없음). 자료는 화면 · API(신청 → 승인) · 공동 편집 쓰기로만 만든다.
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { addEntity, addView, liveItems } from '../../packages/model-doc/src/index';
import { applyDict, approveAll, approveBy, attrOf, ensureSystem, findItem, makeArea, mustFind, pageOf, readDoc, requestDict, withApi, writeDoc } from '../fixtures/r5-code-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { stopCollab, type CollabHandle } from '../scenarios/collab-server';
import { collabEnvProblem, startFixedCollab, submitBasket } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });

const C = { name: '쀍상태코드', abbr: 'QZST', dom: '코드C2' };
const OTHER = { name: '쀍등급코드', abbr: 'QZGD', dom: '코드C3' };
const SECRET = { name: '쀍비밀코드', abbr: 'QZSC' };
let collab: CollabHandle | null = null;
let area = { id: '', ver: 0 };
const made: Page[] = [];
const pg = async (browser: Browser, id: string): Promise<Page> => {
  const p = await pageOf(browser, id);
  made.push(p);
  return p;
};
test.afterEach(async () => {
  for (const p of made.splice(0)) await p.context().close().catch(() => undefined);
});
test.afterAll('collab 끄기', async () => stopCollab(collab));
resetScenarioBeforeAll();

const val = (value: string, meaning: string, sort: number) => ({ value, meaning, sort });
test.beforeAll('준비 — 시스템 · 코드 · 모델', async ({ browser }) => {
  test.setTimeout(240_000);
  const problem = collabEnvProblem();
  expect(problem, problem ?? '').toBeNull();
  collab = await startFixedCollab();
  await ensureSystem('ERP', '통합ERP');
  await ensureSystem('RQMS', '요구사항관리');
  // 쓰는 코드 도메인 — 공통 사전에 없으면 만든다
  const need = [];
  for (const [name, n] of [['코드C2', 2], ['코드C3', 3]] as const) if (!(await findItem('tda', 'domain', name))) need.push({ key: name, kind: 'domain', op: 'add', name, after: { dataType: 'CHAR', length: n } });
  if (need.length) await applyDict('P904 코드 도메인', need);
  await applyDict('P904 코드', [
    { key: 'c', kind: 'code', op: 'add', name: C.name, abbr: C.abbr, dom: C.dom, after: { codeType: '자체', values: [val('01', '접수', 1), val('02', '처리', 2)] } },
    { key: 'o', kind: 'code', op: 'add', name: OTHER.name, abbr: OTHER.abbr, dom: OTHER.dom, after: { codeType: '자체', values: [val('001', '가', 1)] } },
  ]);
  const p = await pageOf(browser, 'tmod');
  try {
    area = await makeArea('ERP', `P904K-${Date.now().toString(36)}`);
    await writeDoc(collab, p, area, (w) => {
      addEntity(w, { id: 'e-o', name: '접수', phys: 'RCPT', desc: '접수 정보를 관리한다', attrs: [
        attrOf('a-no', '접수번호', 'RCPT_NO', 10, { pk: true, nn: true }),
        attrOf('a-st', '접수상태', 'RCPT_ST', 2, { dom: C.dom }),
      ] });
      addView(w, { id: 'all', name: '전체', pos: [{ entity: 'e-o', x: 40, y: 40 }] });
    });
  } finally {
    await p.context().close();
  }
});

// ───────── 신청 폼 ─────────
test.describe('코드 · 코드값 폼', () => {
  const panel = (p: Page) => p.getByRole('complementary', { name: '바구니 · 신청하기' });
  const rows = (p: Page) => p.locator('#q-body tr[data-key]');
  const toast = (p: Page, t: string | RegExp) => p.locator('#toasts .toast').filter({ hasText: t }).first();
  async function form(browser: Browser): Promise<Page> {
    const p = await pg(browser, 'tmod');
    await p.goto('/dictionary?basket=1');
    await panel(p).locator('button.chip[data-rq="code"]').click();
    await expect(p.locator('#cd-name')).toBeVisible();
    return p;
  }
  async function fill(p: Page, vals: string, dom = '코드C2'): Promise<void> {
    await p.locator('#cd-name').fill('쀍시험코드');
    await p.locator('#cd-abbr').fill('QZTS');
    await p.locator('#cd-dom').selectOption(dom);
    await p.locator('#cd-vals').fill(vals);
  }
  /** 막힘 — 알림 · 바구니 그대로 */
  async function blocked(p: Page, msg: string): Promise<void> {
    await p.locator('#add-code').click();
    await expect(toast(p, msg)).toBeVisible();
    await expect(rows(p)).toHaveCount(0);
  }

  test('[BH-dictionary-164][MD-33] 적용 범위가 ‘시스템’일 때만 대상 시스템 칸이 켜진다', async ({ browser }) => {
    const p = await form(browser);
    await p.locator('#cd-scope').selectOption({ label: '공통' });
    await expect(p.locator('#cd-sys')).toBeDisabled();
    await p.locator('#cd-scope').selectOption({ label: '시스템' });
    await expect(p.locator('#cd-sys')).toBeEnabled();
    await p.locator('#cd-scope').selectOption({ label: '공통' });
    await expect(p.locator('#cd-sys')).toBeDisabled();
  });

  test('[BH-dictionary-165] 코드값 · 도메인을 바꿀 때 바로 검사 — 빈 안내 · 초록 · 빨강', async ({ browser }) => {
    const p = await form(browser);
    const help = p.locator('#cd-chk');
    await expect(help).toHaveText('값을 입력하면 길이 · 중복을 바로 확인합니다 · 앞자리 0은 그대로 보존');
    await fill(p, '01 문서\n02 코드');
    await expect(help).toHaveText('코드값 2개 · 길이 · 중복 정상');
    await expect(help.locator('.u-success')).toHaveCount(1);
    await p.locator('#cd-dom').selectOption('코드C3');
    await expect(help).toContainText('와 다른 값: 01, 02'); // 문구 전체는 BH-dictionary-169가 본다
    await expect(help.locator('.u-danger')).toHaveCount(1);
    await p.locator('#cd-dom').selectOption('코드C2');
    await expect(help.locator('.u-success')).toHaveCount(1);
  });

  test('[BH-dictionary-167] 코드값이 없으면 ‘코드값을 한 줄에 하나씩 입력하세요’로 막힘', async ({ browser }) => {
    const p = await form(browser);
    await fill(p, '');
    await blocked(p, '코드값을 한 줄에 하나씩 입력하세요');
  });
  test('[BH-dictionary-168] 같은 코드값이 둘이면 ‘코드값 중복: 01’로 막힘', async ({ browser }) => {
    const p = await form(browser);
    await fill(p, '01 문서\n01 코드\n02 기타');
    await blocked(p, '코드값 중복: 01');
  });
  test('[BH-dictionary-169] 길이가 도메인과 다르면 ‘도메인 코드C2(길이 2자)와 다른 값: 1, 003’으로 막힘', async ({ browser }) => {
    const p = await form(browser);
    await fill(p, '1 문서\n02 코드\n003 기타');
    await blocked(p, '도메인 코드C2(길이 2자)와 다른 값: 1, 003');
  });
  test('[BH-dictionary-170] 이름 없는 코드값이 있으면 ‘이름이 없는 코드값이 있습니다’로 막힘', async ({ browser }) => {
    const p = await form(browser);
    await fill(p, '01 문서\n02');
    await blocked(p, '이름이 없는 코드값이 있습니다');
  });
  test('[BH-dictionary-171] 영문 코드명이 비면 ‘영문 코드명을 입력하세요’ + 그 칸 포커스', async ({ browser }) => {
    const p = await form(browser);
    await fill(p, '01 문서');
    await p.locator('#cd-abbr').fill('');
    await blocked(p, '영문 코드명을 입력하세요');
    await expect(p.locator('#cd-abbr')).toBeFocused();
  });

  test('[BH-dictionary-166][BH-dictionary-172][MD-30][MD-33] 담기 → 신청 → 승인하면 사전 상세에 적용 범위 · 코드 타입과 코드값(앞자리 0 · 미사용 · 줄 순서)이 그대로 나온다', async ({ browser }) => {
    test.setTimeout(120_000);
    const p = await form(browser);
    await fill(p, '02 둘째\n01 첫째\n09 옛값 (미사용)');
    await p.locator('#cd-scope').selectOption({ label: '시스템' });
    await p.locator('#cd-sys').selectOption('ERP');
    await p.locator('#cd-type').selectOption('기관');
    await p.locator('#add-code').click();
    await expect(rows(p)).toHaveCount(1);
    await expect(rows(p)).toContainText('신규 · 코드');
    await expect(rows(p)).toContainText('QZTS · 코드값 3개');
    await approveAll(await submitBasket(p, '코드 신청'));
    const f = await mustFind('code', '쀍시험코드');
    await p.goto(`/dictionary?sel=${encodeURIComponent(`code/${f.id}`)}`);
    const d = p.getByRole('complementary', { name: '항목 상세' });
    await expect(d.getByRole('heading', { level: 2, name: '쀍시험코드' })).toBeVisible();
    await expect(d).toContainText('시스템 · ERP · 기관 코드');
    const tr = d.locator('tr').filter({ has: p.locator('td.mono') });
    await expect(tr).toHaveCount(3);
    const got = await Promise.all((await tr.all()).map(async (r) => (await r.locator('td').allInnerTexts()).map((s) => s.trim())));
    expect(got.map((r) => [r[0], r[1], r[3]])).toEqual([['02', '둘째', '사용'], ['01', '첫째', '사용'], ['09', '옛값', '미사용']]);
  });

  test('[BH-dictionary-112] 변경 폼에서 같은 코드값이 둘이면 [바구니에 반영]이 ‘코드값 중복: 01’로 막힌다', async ({ browser }) => {
    const p = await pg(browser, 'tmod');
    const f = await mustFind('code', C.name);
    await p.goto(`/dictionary?sel=${encodeURIComponent(`code/${f.id}`)}`);
    await p.getByRole('complementary', { name: '항목 상세' }).getByRole('button', { name: '변경 담기' }).click();
    await p.locator('#chg-body').getByLabel('코드값', { exact: true }).fill('01 접수\n01 처리\n02 끝');
    await p.locator('#cf-ok').click();
    await expect(toast(p, '코드값 중복: 01')).toBeVisible();
    await expect(rows(p)).toHaveCount(0);
  });
});

test('[BH-std-common-027] 담은 코드값 보완은 ‘이 화면을 떠나면 비워집니다’ 안내와 함께 보이고, 떠났다 돌아오면 비워진다', async ({ browser }) => {
  const p = await pg(browser, 'tda');
  await p.goto('/std-common?sel=C-S001');
  await p.locator('#b-sv').click();
  const t = p.locator('#sv-text');
  const len = ((await t.inputValue()).split('\n')[0] ?? '01').split(':')[0]!.trim().length || 2;
  await t.fill(`${await t.inputValue()}\n${'9'.repeat(len)} : 쀍시험값`);
  await p.locator('#sv-go').click();
  await expect(p.locator('#mo-sv')).toHaveCount(0);
  const tabNew = p.getByRole('tab', { name: /^새 판 반영/ });
  await tabNew.click();
  await expect(p.locator('#supp-band')).toContainText('이 화면을 떠나면 비워집니다');
  await expect(p.locator('#supp-band')).toContainText('1건');
  // 앱 안에서 다른 화면으로 갔다가 뒤로
  await p.evaluate(() => {
    history.pushState(null, '', '/dictionary');
    dispatchEvent(new PopStateEvent('popstate'));
  });
  await expect(p.locator('#kind-chips')).toBeVisible({ timeout: 15_000 });
  await p.goBack();
  await expect(tabNew).toBeVisible();
  await tabNew.click();
  await expect(p.locator('#supp-band')).toHaveCount(0);
});

test('[MD-31] 코드값 변경 — 승인 때 하나라도 규격에 걸리면 같은 문서 전체가 반영되지 않고 결재 화면에 이유가 보인다', async ({ browser }) => {
  test.setTimeout(150_000);
  await applyDict('P904 막힘 도메인', [{ key: 'd', kind: 'domain', op: 'add', name: '코드C6', after: { dataType: 'CHAR', length: 6 } }]);
  await applyDict('P904 막힘 코드', [{ key: 'c', kind: 'code', op: 'add', name: '쀍막힘코드', abbr: 'QZBK', dom: '코드C6', after: { codeType: '자체', values: [val('000001', '하나', 1)] } }]);
  const c = await mustFind('code', '쀍막힘코드');
  const d = await mustFind('domain', '코드C6');
  // 화면에서 코드값 변경 신청 — 앞자리 0 보존
  const p = await pg(browser, 'tmod');
  await p.goto(`/dictionary?sel=${encodeURIComponent(`code/${c.id}`)}`);
  await p.getByRole('complementary', { name: '항목 상세' }).getByRole('button', { name: '변경 담기' }).click();
  await p.locator('#chg-body').getByLabel('코드값', { exact: true }).fill('000001 하나\n000002 둘');
  await p.locator('#cf-ok').click();
  await expect(p.locator('#q-body tr[data-key]')).toHaveCount(1);
  // 같은 문서에 걸리지 않는 코드 하나 더
  await p.locator('button.chip[data-rq="code"]').click();
  await p.locator('#cd-name').fill('쀍동행코드');
  await p.locator('#cd-abbr').fill('QZWT');
  await p.locator('#cd-dom').selectOption('코드C2');
  await p.locator('#cd-scope').selectOption({ label: '공통' });
  await p.locator('#cd-vals').fill('01 하나');
  await p.locator('#add-code').click();
  await expect(p.locator('#q-body tr[data-key]')).toHaveCount(2);
  const doc = await submitBasket(p, '코드값 변경');
  expect((await approveBy('tda', doc)).status).toBe(200);
  // 그사이 허용값이 좁아짐
  await applyDict('P904 허용값', [{ key: 'd', kind: 'domain', op: 'change', name: '코드C6', itemId: d.id, itemVer: d.ver, after: { allowed: '000001:하나, 000003:셋' } }]);
  // 최종 승인 — 화면
  const own = await pg(browser, 'town');
  await own.goto(`/approvals?doc=${doc}`);
  await own.locator('#btn-apr').click();
  const dlg = own.locator('#mo-apr');
  const [res] = await Promise.all([
    own.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === `/api/v1/approvals/${doc}/approve`),
    dlg.getByRole('button', { name: '승인', exact: true }).click(),
  ]);
  expect(res.status()).toBe(409);
  await expect(own.locator('#toasts')).toContainText('재검사 실패 1건');
  await own.goto(`/approvals?doc=${doc}`);
  await own.locator('#pn-doc').getByRole('tab', { name: '검사 결과' }).click();
  await expect(own.locator('#pn-doc')).toContainText('허용값에 없는 값: 000002');
  // 전체 중단 — 코드값도 새 코드도 그대로
  expect(await findItem('tda', 'code', '쀍동행코드')).toBeNull();
  const vals = await withApi('tda', async (a) => ((await (await a.get(`/api/v1/dictionary/code/${c.id}`)).json()) as { code: { values: Array<{ value: string }> } }).code.values.map((x) => x.value));
  expect(vals).toEqual(['000001']);
});

// ───────── 컬럼 코드 그룹 ─────────
test.describe('컬럼 코드 그룹(MD-32)', () => {
  const pick = (p: Page): Locator => p.locator('#ag-code');
  async function open(p: Page): Promise<void> {
    await p.goto(`/model?area=${area.id}&mode=L&focus=e-o&attr=2`);
    await expect(p.locator('#rp-title')).toHaveText('접수', { timeout: 30_000 });
  }
  const linked = (p: Page) => readDoc(collab!, p, area, (d) => liveItems(d).entities.find((e) => e.id === 'e-o')?.attrs.find((a) => a.id === 'a-st')?.codeId ?? null);

  test('[MD-32] 도메인이 같은 코드가 먼저 — 고르면 저장되고, 열어 둔 조회 전용 화면에 보이며 [되돌리기]로 끊긴다', async ({ browser }) => {
    test.setTimeout(90_000);
    const f = await mustFind('code', C.name);
    const mod = await pg(browser, 'tmod');
    const view = await pg(browser, 'tview');
    await open(view);
    await expect(view.locator('.ag-det')).toBeVisible();
    await expect(view.locator('#ag-code')).toHaveCount(0);
    await open(mod);
    await expect(pick(mod).locator('optgroup').first()).toHaveAttribute('label', '도메인이 같은 코드', { timeout: 15_000 });
    await expect(pick(mod).locator('optgroup').first().locator(`option[value="${f.id}"]`)).toHaveText(`${C.name} · ${C.abbr} · ${C.dom} (2개)`);
    await pick(mod).selectOption(f.id);
    await expect(mod.locator('#toasts')).toContainText(`코드 그룹을 ‘${C.name}’(으)로 연결했습니다`);
    await expect.poll(() => linked(mod), { timeout: 15_000 }).toBe(f.id);
    // 다른 사람(조회 전용) — 새로 고치지 않아도 이름이 보이고 고르는 칸은 없다
    const ro = view.locator('dt', { hasText: /^코드 그룹$/ }).locator('xpath=following-sibling::dd[1]');
    await expect(ro).toHaveText(C.name, { timeout: 15_000 });
    await expect(view.locator('#ag-code')).toHaveCount(0);
    // 되돌리기
    await mod.locator('#b-undo').click();
    await expect(mod.locator('#toasts')).toContainText('내 편집 1건을 되돌렸습니다');
    await expect.poll(() => linked(mod), { timeout: 15_000 }).toBeNull();
    await expect(ro).toHaveCount(0, { timeout: 15_000 });
  });

  test('[MD-32] 도메인이 다른 코드를 연결하면 속성 상세와 모델 검증에 재검토 경고가 뜨고, 끊으면 사라진다', async ({ browser }) => {
    test.setTimeout(90_000);
    const f = await mustFind('code', OTHER.name);
    const p = await pg(browser, 'tmod');
    await open(p);
    await p.locator('#ag-code-q').fill(OTHER.name);
    await expect(pick(p).locator(`option[value="${f.id}"]`)).toHaveCount(1, { timeout: 15_000 });
    await pick(p).selectOption(f.id);
    const msg = `도메인이 다름 — 속성 ${C.dom} · 코드 그룹 ${OTHER.name}(${OTHER.dom})`;
    await expect(p.locator('#ag-code-warn')).toContainText(msg, { timeout: 15_000 });
    await p.locator('#b-review').click(); // 막음이 없으면 [확정 신청]은 신청 창을 연다 — 검증 패널은 머리의 [모델 검증]
    await expect(p.locator('#pn-check')).toBeVisible();
    const ck = p.locator('#pn-check');
    await expect(ck.locator('tr').filter({ hasText: '접수.접수상태' }).filter({ hasText: msg })).toHaveCount(1, { timeout: 20_000 });
    await open(p);
    await pick(p).selectOption('');
    await expect(p.locator('#ag-code-warn')).toHaveCount(0);
    await expect.poll(() => linked(p), { timeout: 15_000 }).toBeNull();
  });

  test('[R-28] 담당 밖 시스템 전용 코드 — 외주 모델러의 사전 검색 · 상세 · 컬럼 후보에 이름이 나오지 않고, 내부 모델러의 사전에는 나온다', async ({ browser }) => {
    test.setTimeout(120_000);
    const doc = await requestDict('P904 요구사항 전용', [{ key: 's', kind: 'code', op: 'add', name: SECRET.name, abbr: SECRET.abbr, dom: C.dom, after: { codeType: '자체', scope: 'system', targetSystem: 'RQMS', values: [val('01', '하나', 1)] } }], 'tda2');
    await approveAll(doc, ['tda', 'town']);
    const f = await mustFind('code', SECRET.name);
    const out = await pg(browser, 'tmod'); // 외주 · ERP
    const inn = await pg(browser, 'tmodin'); // 내부 · 기관 전체
    const url = `/dictionary?kind=code&q=${encodeURIComponent(SECRET.name)}`;
    await inn.goto(url);
    await expect(inn.locator('main')).toContainText(SECRET.abbr, { timeout: 15_000 });
    await out.goto(url);
    await out.waitForLoadState('networkidle');
    await expect(out.locator('main')).not.toContainText(SECRET.abbr);
    await out.goto(`/dictionary?sel=${encodeURIComponent(`code/${f.id}`)}`);
    await out.waitForLoadState('networkidle');
    await expect(out.locator('body')).not.toContainText(SECRET.name);
    // 컬럼 후보
    await open(out);
    await out.locator('#ag-code-q').fill(SECRET.name);
    await expect(out.getByText('맞는 코드가 없습니다')).toBeVisible({ timeout: 15_000 });
    await expect(pick(out).locator(`option[value="${f.id}"]`)).toHaveCount(0);
  });
});
