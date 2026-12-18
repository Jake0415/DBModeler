// T-P3-904 — 개인정보(R5) E2E 보강: 도메인 보안 속성 변경 → 상속, 검수 기준 경고, 직접 지정이 다른 사람 화면에 보임, 정의서 미리보기 열, 용어 적용 토스트, 예외 창 · 비대상 사유.
// 기대 근거: docs/impl/trace/behaviors/model.json BH-model-165 · 325 · 380 · 295 · 296, 결정 D-111, docs/ux/mockups/model.html · outputs.html. 구현에서 기대를 베끼지 않는다.
// 기대와 구현이 다르면 실패로 둔다(skip · fixme 없음). 자료는 API(신청 → 승인) · 공동 편집 쓰기로만 만든다.
import type { ChildProcess } from 'node:child_process';
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { addEntity, addView, liveItems, setAttrStd, setEntityStd } from '../../packages/model-doc/src/index';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { physBasisReady } from '../fixtures/phys-basis';
import { applyDict, approveAll, attrOf, BASE, ensureSystem, findItem, idem, makeArea, mustFind, pageOf, readDoc, withApi, writeDoc } from '../fixtures/r5-code-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { stopCollab, type CollabHandle } from '../scenarios/collab-server';
import { collabEnvProblem, startFixedCollab, submitBasket } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });

/** 고유식별정보 · 양방향 / 일반 · 암호화 없음 / 고유식별정보인데 암호화 없음 */
const UNIQ = '번호V96';
const GEN = '번호V94';
const NOENC = '번호V95';
const PTERM = { w1: '쀍개인', a1: 'PQRA', w2: '쀍번호', a2: 'PQRB', name: '쀍개인쀍번호', abbr: 'PQRA_PQRB' };

let collab: CollabHandle | null = null;
let worker: ChildProcess | null = null;
let area = { id: '', ver: 0 };
let conf = { id: '', ver: 0 };
const pages = new Map<string, Page>();
const as = async (browser: Browser, id: string): Promise<Page> => {
  if (!pages.has(id)) pages.set(id, await pageOf(browser, id));
  return pages.get(id)!;
};

test.afterAll('collab · worker 끄기 · 화면 닫기', async () => {
  for (const p of pages.values()) await p.context().close().catch(() => undefined);
  stopImportWorker(worker);
  await stopCollab(collab);
});
resetScenarioBeforeAll();

test.beforeAll('준비 — 시스템 · 개인정보 도메인 · 용어 · 모델', async ({ browser }) => {
  test.setTimeout(300_000);
  const problem = collabEnvProblem();
  expect(problem, problem ?? '').toBeNull();
  collab = await startFixedCollab();
  worker = await startImportWorker();
  await ensureSystem('ERP', '통합ERP');
  const dom = (name: string, length: number, sec: Record<string, unknown>) => ({ key: name, kind: 'domain', op: 'add', name, after: { dataType: 'VARCHAR2', length, ...sec } });
  await applyDict('P904 도메인 · 단어', [
    dom(UNIQ, 96, { privacyKind: 'unique', personal: true, encrypted: true, encryptMethod: '양방향', privacyBasis: '개인정보보호법 제24조' }),
    dom(GEN, 94, { privacyKind: 'general', personal: true, encrypted: false }),
    dom(NOENC, 95, { privacyKind: 'unique', personal: true, encrypted: false, privacyBasis: '개인정보보호법 제24조' }),
    { key: 'w1', kind: 'word', op: 'add', name: PTERM.w1, abbr: PTERM.a1 },
    { key: 'w2', kind: 'word', op: 'add', name: PTERM.w2, abbr: PTERM.a2 },
  ]);
  await applyDict('P904 용어', [{ key: 't', kind: 'term', op: 'add', name: PTERM.name, abbr: PTERM.abbr, dom: UNIQ, parts: [PTERM.w1, PTERM.w2] }]);

  const mod = await as(browser, 'tmod');
  area = await makeArea('ERP', `P904-${Date.now().toString(36)}`);
  await writeDoc(collab, mod, area, (w) => {
    addEntity(w, { id: 'e-c', name: '회원', phys: 'MBR', desc: '회원 정보를 관리한다', attrs: [
      attrOf('a-no', '회원번호', 'MBR_NO', 10, { pk: true, nn: true }),
      attrOf('a-rrn', '주민번호', 'RRN', 96, { dom: UNIQ }),
      attrOf('a-tel', '전화번호', 'TELNO', 94, { dom: GEN }),
      attrOf('a-pass', '여권쀍번호', 'PASS_NO', 95, { dom: NOENC }),
    ] });
    addEntity(w, { id: 'e-t', name: '적용대상', phys: 'APLY', desc: '용어를 적용할 엔터티', attrs: [attrOf('t-no', '회원번호', 'MBR_NO', 10, { pk: true, nn: true })] });
    addView(w, { id: 'all', name: '전체', pos: [{ entity: 'e-c', x: 40, y: 40 }, { entity: 'e-t', x: 520, y: 40 }] });
  });
  // 처음 물리 기준(TP6R06-03) — 기준 없는 작업본을 편집자가 처음 열면 기준 응답까지 편집을 보류한다. 시험 본문(캔버스 Enter · [예외…])이
  // 그 보류에 걸리지 않게 여기서 한 번 열어 기준 · 본문이 서버에 잡힌 것을 확인한다(T-P6-G6R2 — G6 1회차 BH-model-165 · LG-R10 · 325 시간 초과)
  await mod.goto(`/model?area=${area.id}&mode=L&focus=e-c`);
  await expect(mod.locator('#rp-title')).toHaveText('회원', { timeout: 30_000 });
  await physBasisReady(mod.request, area.id);
});

async function open(p: Page, attr = 2): Promise<void> {
  await p.goto(`/model?area=${area.id}&mode=L&focus=e-c&attr=${attr}`);
  await expect(p.locator('#rp-title')).toHaveText('회원', { timeout: 30_000 });
}
const openSec = async (p: Page): Promise<void> => {
  await p.getByRole('tablist', { name: '엔터티 패널' }).getByRole('tab', { name: '보안' }).click();
  await expect(p.locator('#rpp-sec')).toBeVisible();
};
const secRow = (p: Page, name: string): Locator => p.locator('#rpp-sec tbody tr').filter({ has: p.getByRole('cell', { name, exact: true }) });
const lockOf = (p: Page, a: string): Locator => p.locator(`#rpp-attrs tr[data-a="${a}"]`).getByRole('img', { name: /^개인정보/ });

test('[BH-model-165] 캔버스 자동완성에서 개인정보 용어를 고르면 이름 · 물리명 · 도메인 · 보안 속성이 들어가고 토스트에 ‘ · 도메인 보안 속성(개인정보) 상속’', async ({ browser }) => {
  const p = await as(browser, 'tmod');
  await p.goto(`/model?area=${area.id}&mode=L&focus=e-t`);
  await expect(p.locator('#rp-title')).toHaveText('적용대상', { timeout: 30_000 });
  await p.locator('#cv').focus();
  await p.keyboard.press('Enter');
  const inp = p.getByRole('combobox', { name: '속성 이름' });
  await inp.fill(PTERM.name);
  await p.getByRole('listbox', { name: '용어 제안' }).getByRole('option').filter({ hasText: new RegExp(`^${PTERM.name}`) }).first().click({ timeout: 15_000 });
  await expect
    .poll(() => readDoc(collab!, p, area, (d) => liveItems(d).entities.find((e) => e.id === 'e-t')?.attrs.map((a) => [a.name, a.phys, a.dom]).at(-1)), { timeout: 15_000 })
    .toEqual([PTERM.name, PTERM.abbr, UNIQ]);
  // 보안 속성 — 도메인에서 상속(캔버스 자물쇠)
  await expect(p.locator('#n-e-t, [data-id="e-t"]').first().getByRole('img', { name: new RegExp(`고유식별정보.*도메인 상속\\(${UNIQ}\\)`) })).toBeVisible({ timeout: 15_000 });
  // 토스트(목업 · BH-model-165): ‘<용어>’ 용어를 적용했습니다 · <약어> · 도메인 보안 속성(개인정보) 상속
  const t = p.locator('#toasts .toast').filter({ hasText: `‘${PTERM.name}’ 용어를 적용했습니다 · ${PTERM.abbr}` }).first();
  await expect(t).toBeVisible();
  await expect(t).toContainText('도메인 보안 속성(개인정보) 상속');
});

test('[BH-model-296][LG-R10] 직접 지정하면 열어 둔 다른 사람(조회 전용) 화면의 자물쇠 · 보안 탭도 바뀐다', async ({ browser }) => {
  const mod = await as(browser, 'tmod');
  const view = await as(browser, 'tview');
  await open(view);
  await openSec(view);
  await expect(secRow(view, '전화번호')).toContainText('일반 개인정보', { timeout: 15_000 });
  await open(mod);
  await openSec(mod);
  await mod.getByRole('button', { name: '전화번호 보안 속성 변경' }).click();
  const form = mod.getByRole('group', { name: '전화번호 보안 속성 직접 지정' });
  await form.getByLabel('개인정보 구분').selectOption('sensitive');
  await form.getByLabel('암호화').selectOption('two');
  await form.getByLabel('사유').fill('진료 예약에 쓴다');
  await form.getByRole('button', { name: '저장', exact: true }).click();
  // 새로 고치지 않은 다른 사람 화면
  await expect(secRow(view, '전화번호')).toContainText('민감정보', { timeout: 15_000 });
  await expect(secRow(view, '전화번호')).toContainText('직접 지정');
  await expect(view.locator('#cv').getByRole('img', { name: /민감정보.*직접 지정/ })).toBeVisible();
});

test('[LG-R10] 모델 검증 — 고유식별정보인데 암호화가 없는 속성은 경고, 직접 지정으로 암호화하면 사라진다', async ({ browser }) => {
  const p = await as(browser, 'tmod');
  await open(p, 4);
  await p.locator('#confirm-btn').click();
  const pn = p.locator('#pn-check');
  await expect(pn).toBeVisible();
  await expect(pn.locator('#ck-privacy-wait')).toHaveCount(0, { timeout: 20_000 });
  const tbl = pn.getByRole('table', { name: '개인정보 암호화 없음' });
  await expect(tbl.locator('tr')).toHaveCount(1, { timeout: 20_000 });
  await expect(tbl).toContainText('회원.여권쀍번호');
  await expect(tbl).toContainText('고유식별정보인데 암호화가 없음');
  // 기본 검수 기준 = 경고(막음 아님)
  await pn.locator('[data-mcf="block"]').click();
  await expect(tbl).toHaveCount(0);
  await open(p, 4);
  await openSec(p);
  await p.getByRole('button', { name: '여권쀍번호 보안 속성 변경' }).click();
  const form = p.getByRole('group', { name: '여권쀍번호 보안 속성 직접 지정' });
  await form.getByLabel('암호화').selectOption('two');
  await form.getByLabel('사유').fill('시스템에서 암호화한다');
  await form.getByRole('button', { name: '저장', exact: true }).click();
  await expect(secRow(p, '여권쀍번호')).toContainText('직접 지정');
  await p.locator('#confirm-btn').click();
  await expect(pn).toBeVisible();
  await expect(pn.locator('#ck-privacy-wait')).toHaveCount(0, { timeout: 20_000 });
  await expect(pn.locator('details.mc-g[data-g="std"]')).toBeVisible();
  await expect(pn.getByRole('table', { name: '개인정보 암호화 없음' })).toHaveCount(0);
});

test('[BH-model-325] 속성 상세 · 모델 검증의 [예외…]로 ‘표준 예외로 유지’ 창을 열면 대상 ‘<엔터티>.<속성>’이 보이고 ‘사유 *’에 포커스', async ({ browser }) => {
  const p = await as(browser, 'tmod');
  const dlg = p.getByRole('dialog', { name: '표준 예외로 유지' });
  // 모델 검증의 [예외…]
  await open(p, 4);
  await p.locator('#confirm-btn').click();
  const row = p.locator('#pn-check details.mc-g[data-g="std"] tr').filter({ hasText: '회원.여권쀍번호' }).filter({ has: p.getByRole('button', { name: /예외/ }) });
  await row.getByRole('button', { name: /예외/ }).click({ timeout: 60_000 });
  await expect(dlg.locator('#ex-target')).toContainText('회원.여권쀍번호');
  await expect(dlg.getByLabel('사유 *')).toBeFocused();
  await dlg.getByRole('button', { name: '취소' }).click();
  await expect(dlg).toHaveCount(0);
  // 속성 상세의 [예외로 유지]
  await open(p, 4);
  await p.locator('.ag-det').getByRole('button', { name: '예외로 유지' }).click({ timeout: 30_000 });
  await expect(dlg.locator('#ex-target')).toContainText('회원.여권쀍번호');
  await expect(dlg.getByLabel('사유 *')).toBeFocused();
  await p.keyboard.press('Escape');
});

test('[BH-model-380] 표 보기 일괄 편집 — 표준 ‘비대상’을 고르면 ‘비대상 사유 *’ 칸이 나오고 포커스', async ({ browser }) => {
  const p = await as(browser, 'tmod');
  await open(p);
  await p.locator('#b-grid').click();
  await p.locator('#grid tr[data-a="a-tel"] input[type="checkbox"]').first().check();
  const why = p.getByPlaceholder('비대상 사유 *');
  await expect(why).toBeHidden();
  await p.getByRole('combobox', { name: '표준', exact: true }).selectOption({ label: '비대상' });
  await expect(why).toBeVisible();
  await expect(why).toBeFocused();
});

test('[LG-R10] 도메인 보안 속성을 변경 신청 → 승인하면 상세와 그 도메인을 쓰는 모델 속성의 상속 값이 바뀐다', async ({ browser }) => {
  test.setTimeout(120_000);
  const p = await as(browser, 'tmod');
  await open(p, 2);
  await expect(lockOf(p, 'a-rrn')).toHaveAttribute('aria-label', /암호화 양방향/, { timeout: 15_000 });
  const d = await mustFind('domain', UNIQ);
  await p.goto(`/dictionary?sel=${encodeURIComponent(`domain/${d.id}`)}`);
  await p.getByRole('complementary', { name: '항목 상세' }).getByRole('button', { name: '변경 담기' }).click();
  const sec = p.locator('#chg-body .chgrow[data-l="보안 속성"]');
  await expect(sec).toBeVisible();
  await sec.getByLabel('암호화').selectOption('one');
  await expect(p.locator('#cf-n')).toHaveText('바뀐 칸 1개');
  await p.locator('#cf-ok').click();
  await expect(p.locator('#q-body tr[data-key]').filter({ hasText: UNIQ })).toHaveCount(1);
  await approveAll(await submitBasket(p, '단방향으로 바꾼다'));
  await open(p, 2);
  await expect(lockOf(p, 'a-rrn')).toHaveAttribute('aria-label', /고유식별정보 · 암호화 단방향/, { timeout: 15_000 });
  await openSec(p);
  await expect(secRow(p, '주민번호')).toContainText('단방향');
  await expect(secRow(p, '주민번호')).toContainText('도메인 상속');
});

test('[LG-R10] 산출물 미리보기 — 테이블 정의서에 개인정보 구분 · 암호화 · 출처 열, 개인정보 컬럼 목록에 지정 컬럼만', async ({ browser }) => {
  test.setTimeout(180_000);
  const mod = await as(browser, 'tmod');
  conf = await makeArea('ERP', `P904C-${Date.now().toString(36)}`);
  await writeDoc(collab!, mod, conf, (w) => {
    addEntity(w, { id: 'e-p', name: '개인쀍', phys: 'PSN', desc: '개인 정보를 관리한다', attrs: [
      attrOf('p-no', '개인쀍번', 'PSN_NO', 10, { pk: true, nn: true }),
      attrOf('p-tel', '전화쀍번', 'TELNO', 94, { dom: GEN }),
      attrOf('p-ill', '병력쀍', 'ILNS', 94, { dom: GEN, sec: { kind: 'sensitive', enc: 'one', basis: '', why: '진료에 쓴다' } }),
    ] });
    for (const a of ['p-no', 'p-tel', 'p-ill']) setAttrStd(w, 'e-p', a, { s: 'ex', exReason: '시험 자료라 그대로 둔다' });
    setEntityStd(w, 'e-p', { ex: true, exReason: '시험 자료라 그대로 둔다' });
    addView(w, { id: 'all', name: '전체', pos: [{ entity: 'e-p', x: 40, y: 40 }] });
  });
  // 확정(제출 → 승인)
  const doc = await withApi('tmod', async (c) => {
    const v = ((await (await c.get(`/api/v1/areas/${conf.id}/versions`)).json()) as { items: Array<{ ver: number; rev: number; state: string }> }).items.find((x) => x.state === 'edit')!;
    const post = (seq: number) => c.post(`/api/v1/areas/${conf.id}/versions/${v.ver}/submit`, { headers: idem(), data: { expectedRev: v.rev, expectedSeq: seq, title: 'P904 확정', why: 'P904 확정' } });
    let r = await post(0);
    if (r.status() === 409) {
      const seq = ((await r.json()) as { detail?: { frozenSeq?: number } }).detail?.frozenSeq;
      if (typeof seq === 'number') r = await post(seq);
    }
    expect(r.status(), await r.text()).toBe(201);
    return ((await r.json()) as { docId: string }).docId;
  });
  await approveAll(doc);
  const p = await as(browser, 'tda');
  await p.goto(`/outputs?area=${conf.id}`);
  // 목업 123줄 — 확정본 선택지는 ‘vN 확정본 (공식) · <결재 문서 | 결재 문서 기록 없음>’(열람 못 하는 문서면 번호 없이 — G6F5-03)
  await expect(p.locator('#o-ver option:checked')).toHaveText(/^v1 확정본 \(공식\)( · .+)?$/, { timeout: 30_000 });
  const prev = p.locator('#o-prev');
  const rows = async () => (await prev.locator('tbody tr').all()).length ? Promise.all((await prev.locator('tbody tr').all()).map(async (r) => (await r.locator('td').allInnerTexts()).map((s) => s.trim()))) : [];
  await p.locator('#cards button.ocard').filter({ has: p.locator('b', { hasText: /^개인정보 컬럼 목록$/ }) }).click();
  await expect(prev).toContainText('개인정보 2 · 암호화 1', { timeout: 20_000 });
  expect(await rows()).toEqual([
    ['PSN.TELNO', '일반 개인정보', '없음', `도메인 상속(${GEN})`],
    ['PSN.ILNS', '민감정보', '단방향', '직접 지정 · 사유 있음'],
  ]);
  // 테이블 정의서 — 트리에서 그 테이블을 고른 시트
  await p.locator('#cards button.ocard').filter({ has: p.locator('b', { hasText: /^테이블 정의서$/ }) }).click();
  await p.getByRole('tree').getByText('개인쀍', { exact: false }).last().click();
  await expect(prev.locator('th').filter({ hasText: '암호화' })).toHaveCount(1, { timeout: 20_000 });
  const L = await rows();
  expect(L.map((r) => [r[0], ...r.slice(-3)])).toEqual([
    ['PSN_NO', '없음', '없음', '—'],
    ['TELNO', '일반 개인정보', '없음', `도메인 상속(${GEN})`],
    ['ILNS', '민감정보', '단방향', '직접 지정 · 사유 있음'],
  ]);
  expect(await findItem('tda', 'domain', GEN), `${BASE} 도메인`).not.toBeNull();
});
