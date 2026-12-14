// S-03 사전 신청 반려 · 항목별 반려 · 회수 · 재신청(T-P2-206, 역할 시나리오 QA)
// 계정: tmodin(모델러 내부 — 신청 · 회수 · 다시 신청) · tda(DA — 반려 · 항목 반려 · 승인) · town(기관 담당자 — 최종 승인 · viewall 조회), tadm(정책).
// 기대 근거: 목업 approvals.html 702 ~ 712(바닥 — 모든 항목 반려 = ‘모든 항목을 반려해 문서 반려로 처리합니다’ · [문서 반려 (항목 n건)] · 신청자 [보완해서 다시 신청]) ·
// 783 ~ 847(항목 반려) · 761 · 945(회수 · 토스트 ‘회수했습니다’) · 941(반려 토스트) · dictionary.html 824 ~ 835(?redo= 다시 신청 — 항목 · 사유 채움 + ‘<번호> 보완해서 다시 신청’ 띠),
// 02-flows §4.1(상태도 — 반려 · 회수는 끝, 재신청 = 새 문서) · MD-21(재신청 허용 — 예약 풀림) · MD-28(항목별 반려) · 설계 §13.2(못 보는 문서 404) · 오류 코드 CONFLICT_STATE.
// 데이터는 화면 조작으로만 만든다. API는 확인(GET)과 거부 경로(403 · 404 · 409) 확인에만.
import { expect, test, type Page } from '@playwright/test';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import {
  approveInPanel,
  basketWords,
  boxIds,
  boxRows,
  expectApiError,
  getDoc,
  lastToast,
  noteGap,
  openAs,
  openDoc,
  readPolicy,
  rejectInPanel,
  restorePolicy,
  requestWords,
  savePolicy,
  shot,
  submitBasket,
  type NewWord,
  type Policy,
} from './support';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
resetScenarioBeforeAll();

const W = (n: string, abbr: string): NewWord => ({ name: `E2E206B${n}`, abbr, eng: `${abbr} Word` });
const DOC1 = [W('일', 'XQBA'), W('이', 'XQBB')];
const DOC2 = [W('삼', 'XQBC'), W('사', 'XQBD'), W('오', 'XQBE')];
const DOC3 = [W('육', 'XQBF'), W('칠', 'XQBG')];
const DOC4 = [W('팔', 'XQBH')];

async function searchNames(page: Page): Promise<string> {
  const s = await page.request.get(`/api/v1/dictionary/search?q=${encodeURIComponent('E2E206B')}&kind=word&limit=50`);
  expect(s.status()).toBe(200);
  return JSON.stringify(await s.json());
}

/** 상세 항목 탭에서 이름으로 항목 반려 표시(사유 · Enter) — 목업 783 ~ 847 */
async function markItem(page: Page, name: string, why: string): Promise<void> {
  const pn = page.getByRole('complementary', { name: '결재 문서' });
  await pn.locator('#dt-items').click();
  await pn.getByRole('button', { name: new RegExp(`${name} 항목 반려$`) }).click();
  await pn.locator('#rej-in').fill(why);
  await pn.locator('#rej-in').press('Enter');
  await expect(pn.getByRole('button', { name: new RegExp(`${name} 반려 취소$`) })).toBeVisible();
}

/**
 * 신청자가 사전 화면을 열면 반려된 항목이 바구니로 한 번 돌아온다(F-782 · BH-approvals-123 · 127 — 목업 approvals.html returnRejected 849줄 ·
 * dictionary.html 500줄 ‘반려되어 돌아옴 · 사유’, 웹 basketRestore). 돌아온 항목 · 알림을 확인한 뒤 바구니에서 빼 다음 문서에 섞이지 않게 한다.
 * (G6 1회차: 문서 ①의 2건이 돌아와 문서 ②가 5건이 되어 ‘4건 승인 · 1건 반려’로 실패 — 이 기능이 S-03보다 뒤에 들어옴)
 */
async function takeBack(page: Page, doc: string, words: readonly NewWord[], why: (w: NewWord) => string): Promise<void> {
  await page.goto('/dictionary');
  await expect(page.locator('#toasts .toast', { hasText: `반려된 항목 ${words.length}건이 바구니로 돌아왔습니다(${doc}) — 고쳐서 다시 신청하세요` })).toBeVisible({ timeout: 15_000 });
  const panel = page.getByRole('complementary', { name: '바구니 · 신청하기' });
  if (!(await panel.isVisible())) await page.locator('#b-req').click();
  await expect(panel).toBeVisible();
  const rows = page.locator('#q-body tr[data-key]');
  await expect(rows).toHaveCount(words.length);
  for (const w of words) {
    const row = rows.filter({ hasText: w.name });
    await expect(row).toContainText(`반려되어 돌아옴 · ${why(w)}`);
    await row.getByRole('button', { name: `${w.name} 바구니에서 빼기` }).click();
    await expect(row).toHaveCount(0);
  }
  await expect(rows).toHaveCount(0);
}

test.describe.serial('S-03 반려 · 항목별 반려 · 회수 · 재신청', () => {
  test.setTimeout(180_000);
  let adm: Page, modin: Page, da: Page, own: Page;
  let startPolicy: Policy;
  let d1 = '', d2 = '', d3 = '', d4 = '', d5 = '';
  const gaps: string[] = []; // 목업 · 문서와 다른 점 — 끝 시험에서 판정

  test.afterAll(async () => {
    try {
      await restorePolicy(adm, startPolicy, 'E2E206B S-03 — 시작 정책으로 되돌림');
    } finally {
      for (const p of [adm, modin, da, own]) await p?.context().close();
    }
  });

  test('[S-03] 준비: tadm 시작 정책 읽기 · 사전 신청 최종 승인 켬 · 계정별 창', async ({ browser, baseURL }) => {
    adm = await openAs(browser, baseURL, 'tadm');
    startPolicy = await readPolicy(adm);
    test.info().annotations.push({ type: '시작 정책', description: JSON.stringify({ ver: startPolicy.ver, finalDict: startPolicy.finalDict, selfAppr: startPolicy.selfAppr }) });
    const st = await savePolicy(adm, { finalDict: true }, 'E2E206B S-03 — 최종 승인 켬');
    if (st !== null) expect(st).toBe(200);
    expect((await readPolicy(adm)).finalDict).toBe(true);
    modin = await openAs(browser, baseURL, 'tmodin');
    da = await openAs(browser, baseURL, 'tda');
    own = await openAs(browser, baseURL, 'town');
  });

  test('[S-03][MD-20] A. 문서 ① 신청 → tda [반려] 빈 사유는 막힘 → 사유 입력 → 반려됨 · 신청자 내 신청에 사유 · [보완해서 다시 신청] · town 대기함 없음 · 승인 API 409', async () => {
    d1 = await requestWords(modin, DOC1, 'E2E206B 문서1 신청');
    const pn = await openDoc(da, d1);
    await expect(pn).toContainText(d1);
    const { res, blockedEmpty } = await rejectInPanel(da, d1, 'E2E206B 문서1 반려 — 설명 보완');
    expect(blockedEmpty, '빈 사유는 확인 막힘(aria-disabled)').toBe(true);
    expect(res.status(), await res.text()).toBe(200);
    expect(await lastToast(da)).toContain('반려했습니다. 신청자에게 의견과 함께 알렸습니다');
    await shot(da, 's03-A-tda');
    const { doc } = await getDoc(modin, d1);
    expect(doc!.step).toBe('rejected');
    expect(await boxRows(modin, 'mine')).toContain(d1);
    const mp = await openDoc(modin, d1);
    await expect(mp.locator('.approval-line')).toContainText('반려');
    await mp.locator('#dt-hist').click();
    await expect(mp.locator('#dp-hist')).toContainText('E2E206B 문서1 반려 — 설명 보완');
    await expect(mp.getByRole('link', { name: '보완해서 다시 신청' })).toHaveAttribute('href', `/dictionary?redo=${d1}`);
    await shot(modin, 's03-A-tmodin');
    expect(await boxIds(own, 'queue')).not.toContain(d1);
    await expectApiError(await da.request.post(`/api/v1/approvals/${d1}/approve`, { headers: { 'If-Match': String(doc!.rev) }, data: {} }), 409, 'CONFLICT_STATE');
  });

  test('[S-03][MD-28] B. 문서 ② 신청 → tda 한 항목 항목 반려 → 나머지 승인 → town 승인: 남은 2개만 반영 · 항목 탭 반려 표시 · 처리 이력', async () => {
    await takeBack(modin, d1, DOC1, () => '문서 반려 — E2E206B 문서1 반려 — 설명 보완');
    d2 = await requestWords(modin, DOC2, 'E2E206B 문서2 신청');
    await openDoc(da, d2);
    await markItem(da, DOC2[1]!.name, 'E2E206B 사 — 약어 다시');
    await expect(da.locator('#btn-apr')).toHaveText('2건 승인 · 1건 반려');
    const res = await approveInPanel(da, d2);
    expect(res.status(), await res.text()).toBe(200);
    const after = (await getDoc(da, d2)).doc!;
    expect(after.step).toBe('final');
    expect(after.items.find((i) => i.name === DOC2[1]!.name)!.status).toBe('rejected');
    await shot(da, 's03-B-tda');
    await openDoc(own, d2);
    const res2 = await approveInPanel(own, d2);
    expect(res2.status(), await res2.text()).toBe(200);
    expect(((await res2.json()) as { step: string }).step).toBe('done');
    expect(await lastToast(own)).toContain('사전에 2건 반영');
    const names = await searchNames(own);
    expect(names).toContain(DOC2[0]!.name);
    expect(names).toContain(DOC2[2]!.name);
    expect(names, '항목 반려한 단어는 사전에 없음').not.toContain(DOC2[1]!.name);
    // 상세 항목 탭 — 반려 항목 표시 · 사유 / 처리 이력 — 항목 반려 · DA 승인 · 최종 승인(대기함에서 처리하면 다음 문서로 넘어가므로 다시 연다)
    const pn = await openDoc(own, d2);
    await pn.locator('#dt-items').click();
    const row = pn.getByRole('listitem').filter({ hasText: DOC2[1]!.name });
    await expect(row).toContainText('반려');
    await expect(row).toContainText('E2E206B 사 — 약어 다시');
    await pn.locator('#dt-hist').click();
    // 목업 approvals.html 844줄 addHist: ‘항목 {n}건 반려’ — 한 항목만 반려
    await expect(pn.locator('#dp-hist')).toContainText('항목 1건 반려');
    await expect(pn.locator('#dp-hist')).toContainText('DA 승인');
    // 최종 단계 승인 문구 = 목업 approvals.html 905줄 `${stepRole(d.step)} 승인` · app.js 49줄 STEP_ROLE.final ‘기관 담당자’
    await expect(pn.locator('#dp-hist')).toContainText('기관 담당자 승인');
    await shot(own, 's03-B-town');
  });

  test('[S-03][MD-28] B2. 문서 ③ 신청 → tda 모든 항목 반려: 바닥 ‘모든 항목을 반려해 문서 반려로 처리합니다’ · [문서 반려 (항목 2건)] → 문서 반려', async () => {
    await takeBack(modin, d2, [DOC2[1]!], () => 'E2E206B 사 — 약어 다시');
    d3 = await requestWords(modin, DOC3, 'E2E206B 문서3 신청');
    await openDoc(da, d3);
    for (const w of DOC3) await markItem(da, w.name, `E2E206B ${w.name} 반려`);
    const foot = da.locator('#pn-doc .rp-foot');
    await expect(foot).toContainText('모든 항목을 반려해 문서 반려로 처리합니다');
    const btn = da.locator('#btn-rejall');
    await expect(btn).toHaveText(`문서 반려 (항목 ${DOC3.length}건)`);
    await expect(da.locator('#btn-apr')).toHaveCount(0);
    await shot(da, 's03-B2-tda');
    const { res } = await rejectInPanel(da, d3, 'E2E206B 문서3 전체 반려', btn);
    expect(res.status(), await res.text()).toBe(200);
    expect((await getDoc(modin, d3)).doc!.step).toBe('rejected');
  });

  test('[S-03][MD-21] C. 문서 ④ 신청 → tda 승인(최종 대기) → tmodin [회수](MO-25): 회수됨 · 토스트 · town 대기함에서 빠짐(조회만) · tda · town에 [회수] 없음 · 남의 회수 API 거부', async () => {
    await takeBack(modin, d3, DOC3, () => '문서 반려 — E2E206B 문서3 전체 반려'); // 모든 항목 반려 → 문서 반려: 문서 사유로 돌아온다
    d4 = await requestWords(modin, DOC4, 'E2E206B 문서4 신청');
    await openDoc(da, d4);
    expect((await approveInPanel(da, d4)).status()).toBe(200);
    expect(await boxIds(own, 'queue')).toContain(d4);
    // tda · town에 회수 버튼 없음(신청자만)
    await expect((await openDoc(da, d4)).locator('#btn-wd')).toHaveCount(0);
    await expect((await openDoc(own, d4)).locator('#btn-wd')).toHaveCount(0);
    const rev = (await getDoc(modin, d4)).doc!.rev;
    for (const p of [da, own]) {
      const r = await p.request.post(`/api/v1/approvals/${d4}/withdraw`, { headers: { 'If-Match': String(rev) }, data: { why: 'E2E206B 남의 회수' } });
      expect([403, 404], `남의 회수 API — ${await r.text()}`).toContain(r.status());
    }
    const mp = await openDoc(modin, d4);
    await mp.locator('#btn-wd').click();
    const dlg = modin.locator('#mo-wd');
    await expect(dlg).toBeVisible();
    await dlg.locator('#wd-why').fill('E2E206B 문서4 회수 — 다시 정리');
    const [res] = await Promise.all([
      modin.waitForResponse((r) => new URL(r.url()).pathname === `/api/v1/approvals/${d4}/withdraw` && r.request().method() === 'POST'),
      dlg.getByRole('button', { name: '회수', exact: true }).click(),
    ]);
    expect(res.status(), await res.text()).toBe(200);
    const t = await lastToast(modin);
    test.info().annotations.push({ type: '회수 토스트', description: t });
    expect(t).toContain('회수했습니다');
    expect((await getDoc(modin, d4)).doc!.step).toBe('withdrawn');
    await shot(modin, 's03-C-tmodin');
    expect(await boxIds(own, 'queue')).not.toContain(d4);
    const op = await openDoc(own, d4);
    await expect(op.locator('#btn-apr')).toHaveCount(0);
    await expect(op.locator('#btn-wd')).toHaveCount(0);
    await expect(op.locator('#foot-note')).toContainText('회수됨');
    await shot(own, 's03-C-town');
  });

  test('[S-03][MD-21] D. 문서 ① [보완해서 다시 신청] → /dictionary?redo= → 신청 → 승인 2회: 새 신청 번호 · 같은 이름 재신청 허용 · 반영', async () => {
    const mp = await openDoc(modin, d1);
    // 처리 뒤 화면이 주소에서 redo를 곧바로 지우므로 중간 주소를 기다리지 않는다 — 클릭 전에 링크 대상을 확인하고, 채워진 뒤 최종 주소를 본다(TP2206-05)
    const redoLink = mp.getByRole('link', { name: '보완해서 다시 신청' });
    await expect(redoLink).toHaveAttribute('href', new RegExp(`/dictionary\\?redo=${d1}$`));
    await redoLink.click();
    await expect(modin).toHaveURL(/\/dictionary/);
    // 목업 dictionary.html 824 ~ 835: 바구니 열림 · 항목 · 사유 채움 · ‘<번호> 보완해서 다시 신청’ 띠
    const panel = modin.getByRole('complementary', { name: '바구니 · 신청하기' });
    const G = '[S-03 D단계] 목업 dictionary.html 824 ~ 835 ?redo= —';
    if (await noteGap(gaps, `${G} 바구니 · 신청하기가 열림`, () => expect(panel).toBeVisible({ timeout: 5_000 }))) {
      await noteGap(gaps, `${G} ‘${d1} 보완해서 다시 신청’ 띠`, () => expect(modin.getByText(`${d1} 보완해서 다시 신청`)).toBeVisible({ timeout: 2_000 }));
      await noteGap(gaps, `${G} 신청했던 항목 ${DOC1.length}건이 바구니에`, () => expect(modin.locator('#q-body tr[data-key]')).toHaveCount(DOC1.length, { timeout: 2_000 }));
      await noteGap(gaps, `${G} 신청 사유가 채워짐`, () => expect(modin.locator('#rq-why')).toHaveValue('E2E206B 문서1 신청', { timeout: 2_000 }));
    }
    if ((await modin.locator('#q-body tr[data-key]').count()) > 0) await expect(modin, '채워진 뒤 주소에 redo가 남지 않음').not.toHaveURL(/redo=/);
    await shot(modin, 's03-D-tmodin-redo');
    // 채워지지 않았으면 손으로 다시 담아 흐름을 이어 간다(지시서)
    if ((await modin.locator('#q-body tr[data-key]').count()) === 0) await basketWords(modin, DOC1);
    d5 = await submitBasket(modin, 'E2E206B 문서1 보완해서 다시 신청');
    expect(d5, '새 신청 번호').not.toBe(d1);
    expect((await getDoc(modin, d1)).doc!.step, '옛 문서는 반려 그대로').toBe('rejected');
    await openDoc(da, d5);
    expect((await approveInPanel(da, d5)).status()).toBe(200);
    await openDoc(own, d5);
    const r2 = await approveInPanel(own, d5);
    expect(r2.status(), await r2.text()).toBe(200);
    expect(((await r2.json()) as { step: string }).step).toBe('done');
    const names = await searchNames(own);
    for (const w of DOC1) expect(names, `${w.name} 반영`).toContain(w.name);
    await shot(own, 's03-D-town');
  });

  test('[S-03][MD-21] E. 목업 · 문서 대조 판정 — 앞 단계에서 모은 차이가 없어야 한다', async () => {
    expect(gaps, gaps.join(' | ')).toEqual([]);
  });
});
