// S-02 사전 신청 → DA 승인 → 최종 승인 → 반영 → 변경 내역 · 진행 중 문서는 신청자 · 결재선만 보임(T-P2-206, 역할 시나리오 QA)
// 계정: tmodin(모델러 내부 — 신청) → tda(DA 승인) → town(기관 담당자 — 최종 승인), tmod(모델러 외주 — 관찰), tadm(정책 확인 · 설정).
// 기대 근거: 목업 approvals.html 702 ~ 712(바닥 — ‘지금은 DA 차례입니다’) · 750 ~ 760(승인 MO-24) · BH-approvals-039(없거나 못 보는 문서 = ‘문서를 찾을 수 없습니다’),
// 설계 §13.2(숨길 대상은 404 한 가지) · 15-rbac §7 121 ~ 138(결재 중 열람 = 신청자 · 결재선 · viewall) · 02-flows §4.1(결재선 상태도),
// 권한표 packages/rules perms.ts — dict.request(47) · appr.da(58) · appr.final(60) · appr.viewall(61 · da · owner · auditor) · audit.view(63).
// 데이터는 화면 조작으로만 만든다(바구니 → 신청 · 결재함 처리 · 설정 › 기관 › 결재). API는 확인(GET)과 거부 경로 확인에만.
import { expect, test, type Page } from '@playwright/test';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import {
  approveInPanel,
  auditRows,
  boxIds,
  boxRows,
  getDoc,
  lastToast,
  openAs,
  openDoc,
  readPolicy,
  restorePolicy,
  requestWords,
  savePolicy,
  shot,
  type NewWord,
  type Policy,
} from './support';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
resetScenarioBeforeAll();

const WORDS: NewWord[] = [
  { name: 'E2E206A고객', abbr: 'XQAA', eng: 'Customer A' },
  { name: 'E2E206A주문', abbr: 'XQAB', eng: 'Order A' },
];
const WHY = 'E2E206A 시나리오 S-02 신청';

test.describe.serial('S-02 사전 신청 → DA 승인 → 최종 승인 → 반영', () => {
  test.setTimeout(120_000);
  let adm: Page, modin: Page, mod: Page, da: Page, own: Page;
  let docId = '';
  let startPolicy: Policy;

  test.afterAll(async () => {
    try {
      await restorePolicy(adm, startPolicy, 'E2E206A S-02 — 시작 정책으로 되돌림');
    } finally {
      for (const p of [adm, modin, mod, da, own]) await p?.context().close();
    }
  });

  test('[S-02][MD-20] 0. tadm 시작 정책 읽기 · 사전 신청 최종 승인 켬', async ({ browser, baseURL }) => {
    adm = await openAs(browser, baseURL, 'tadm');
    startPolicy = await readPolicy(adm);
    test.info().annotations.push({ type: '시작 정책', description: JSON.stringify({ ver: startPolicy.ver, finalDict: startPolicy.finalDict, selfAppr: startPolicy.selfAppr }) });
    const st = await savePolicy(adm, { finalDict: true }, 'E2E206A S-02 — 최종 승인 켬');
    if (st !== null) expect(st, '정책 저장').toBe(200);
    await expect(adm.locator('#fin-dict')).toBeChecked();
    expect((await readPolicy(adm)).finalDict).toBe(true);
    await shot(adm, 's02-0-tadm');
    for (const id of ['tmodin', 'tmod', 'tda', 'town'] as const) {
      const p = await openAs(browser, baseURL, id);
      if (id === 'tmodin') modin = p;
      else if (id === 'tmod') mod = p;
      else if (id === 'tda') da = p;
      else own = p;
    }
  });

  test('[S-02][MD-20] 1. tmodin 바구니에 새 단어 2개 → 사유 → 신청: 201 · 새 신청 띠 · 내 신청 · 결재선 DA 차례', async () => {
    docId = await requestWords(modin, WORDS, WHY);
    expect(docId).toMatch(/^REQ-/);
    await expect(modin.locator('#new-banner')).toContainText(`${docId} 신청됨`);
    // 목업 approvals.html 1011줄: ‘1단계 담당 {n}명에게 알렸습니다.’(n = 1단계 처리 가능 인원)
    await expect(modin.locator('#new-banner')).toContainText(/1단계 담당 [1-9][0-9]*명에게 알렸습니다[.]/);
    expect(await boxRows(modin, 'mine')).toContain(docId);
    const pn = await openDoc(modin, docId);
    await expect(pn.locator('.al-step.cur')).toContainText('DA 승인');
    await expect(pn.locator('.approval-line')).toContainText('최종 승인');
    const { doc } = await getDoc(modin, docId);
    expect(doc).toMatchObject({ step: 'da', req: 'tmodin', line: { steps: expect.arrayContaining(['da', 'final']) } });
    expect(doc!.items.map((i) => i.name).sort()).toEqual(WORDS.map((w) => w.name).sort());
    await shot(modin, 's02-1-tmodin');
  });

  test('[S-02][R-07] 2. tmod(외주 관찰) — 목록 · box=all에 없음 · ?doc= 직접은 ‘문서를 찾을 수 없습니다’(API 404) · 사전 · 변경 내역에 아직 없음', async () => {
    for (const b of ['queue', 'mine', 'cc', 'all'] as const) {
      // tmod는 dict.view가 있어 모든 상자 200(볼 수 없는 문서만 빠짐) — 조회 성공을 단언한 뒤 부재를 본다(TP2206-03)
      expect(await boxIds(mod, b), `tmod box=${b}`).not.toContain(docId);
    }
    expect(await boxRows(mod, 'all')).not.toContain(docId);
    expect((await getDoc(mod, docId)).status, 'tmod 상세 API — 403이 아니라 404(§13.2)').toBe(404);
    const pn = await openDoc(mod, docId);
    await expect(pn.getByRole('heading', { name: '문서를 찾을 수 없습니다' })).toBeVisible();
    await shot(mod, 's02-2-tmod');
    const s = await mod.request.get(`/api/v1/dictionary/search?q=${encodeURIComponent('E2E206A')}&kind=word`);
    expect(s.status()).toBe(200);
    expect(JSON.stringify(await s.json())).not.toContain('E2E206A고객');
    await mod.goto(`/dictionary?q=${encodeURIComponent('E2E206A')}`);
    await mod.waitForLoadState('networkidle');
    await expect(mod.locator('main')).not.toContainText('E2E206A고객');
    await mod.goto('/dict-history');
    await mod.locator('#qq').fill('E2E206A');
    await mod.waitForLoadState('networkidle');
    await expect(mod.locator('#cb')).not.toContainText('E2E206A고객');
  });

  test('[S-02][R-07] 3. town(결재선 최종 담당) — 상세는 조회 전용(‘지금은 DA 차례’) · 대기함에 없음', async () => {
    const pn = await openDoc(own, docId);
    await expect(pn.locator('#foot-note')).toContainText('지금은 DA 차례입니다');
    await expect(pn.locator('#btn-apr')).toHaveCount(0);
    await expect(pn.locator('[data-open="mo-reject"]')).toHaveCount(0);
    expect(await boxIds(own, 'queue')).not.toContain(docId);
    await shot(own, 's02-3-town');
  });

  test('[S-02][MD-20] 4. tda 대기함 → 상세 → [승인](MO-24): 200 · 다음 단계 토스트 · 대기함에서 빠짐 · 최종 차례 · tmod 여전히 404', async () => {
    expect(await boxRows(da, 'queue')).toContain(docId);
    await da.locator(`#rows tr[data-id="${docId}"]`).click();
    await expect(da.getByRole('complementary', { name: '결재 문서' })).toContainText(docId);
    const res = await approveInPanel(da, docId, 'E2E206A DA 승인');
    expect(res.status(), await res.text()).toBe(200);
    // 목업 approvals.html 919줄: ‘{단계} 승인. 최종 승인 담당자 {n}명에게 알렸습니다’
    expect(await lastToast(da)).toMatch(/최종 승인 담당자 [1-9][0-9]*명에게 알렸습니다/);
    expect(await boxIds(da, 'queue')).not.toContain(docId);
    const { doc } = await getDoc(da, docId);
    expect(doc!.step).toBe('final');
    const pn = await openDoc(da, docId);
    await expect(pn.locator('.al-step.cur')).toContainText('최종 승인');
    await shot(da, 's02-4-tda');
    expect((await getDoc(mod, docId)).status, 'tmod 상세 API 404 유지').toBe(404);
  });

  test('[S-02][MD-20] 5. town 대기함 → [승인]: 완료(done) · 반영 토스트', async () => {
    expect(await boxRows(own, 'queue')).toContain(docId);
    await own.locator(`#rows tr[data-id="${docId}"]`).click();
    const res = await approveInPanel(own, docId);
    expect(res.status(), await res.text()).toBe(200);
    expect(((await res.json()) as { step: string }).step).toBe('done');
    expect(await lastToast(own)).toContain('사전에 2건 반영');
    await shot(own, 's02-5-town');
  });

  test('[S-02][R-07] 6. tmod — 사전 검색 · 상세 · 변경 내역 ‘추가’ 2행 · 끝난 문서도 ?doc= 404', async () => {
    const s = await mod.request.get(`/api/v1/dictionary/search?q=${encodeURIComponent('E2E206A')}&kind=word`);
    const body = JSON.stringify(await s.json());
    for (const w of WORDS) expect(body, `${w.name} 검색됨`).toContain(w.name);
    await mod.goto(`/dictionary?q=${encodeURIComponent('E2E206A')}`);
    for (const w of WORDS) await expect(mod.locator('main').getByText(w.name, { exact: true }).first()).toBeVisible();
    await mod.locator('main').getByText(WORDS[0]!.name, { exact: true }).first().click();
    await expect(mod.getByRole('complementary', { name: '항목 상세' })).toContainText(WORDS[0]!.abbr);
    await shot(mod, 's02-6-tmod-dict');
    const ch = await mod.request.get(`/api/v1/dictionary/changes?q=${encodeURIComponent('E2E206A')}&limit=50`);
    expect(ch.status()).toBe(200);
    const items = ((await ch.json()) as { items: Array<{ item: string; act: string; docId: string | null }> }).items.filter((x) => x.item.startsWith('E2E206A'));
    expect(items.map((x) => x.item).sort()).toEqual(WORDS.map((w) => w.name).sort());
    expect(items.every((x) => x.act === 'add')).toBe(true);
    test.info().annotations.push({ type: 'tmod 변경 내역 문서 번호', description: items.map((x) => `${x.item}=${x.docId}`).join(', ') });
    await mod.goto('/dict-history');
    await mod.locator('#qq').fill('E2E206A');
    const rows = mod.locator('#cb tr', { hasText: 'E2E206A' });
    await expect(rows).toHaveCount(2);
    for (let i = 0; i < 2; i++) await expect(rows.nth(i)).toContainText('추가');
    await shot(mod, 's02-6-tmod-history');
    expect((await getDoc(mod, docId)).status, '끝난 문서도 tmod는 404(품의자 · 참조 · viewall · 참여자 아님)').toBe(404);
  });

  test('[S-02] 7. town /audit 문서 번호로 좁힘 — 신청(tmodin) · DA 승인(tda) · 최종 승인(town) · 사전 반영 · 처리자 이름', async () => {
    const ev = (await auditRows(own, docId)).filter((e) => e.target.includes(docId));
    const pick = (act: string, who: string | null) => ev.find((e) => e.act === act && (who === null || e.actor.id === who));
    expect(pick('신청', 'tmodin'), `신청 행 — 본 행: ${ev.map((e) => `${e.act}/${e.actor.id}`).join(', ')}`).toBeTruthy();
    // 감사 내용은 단계 이름이 붙은 승인(domain apprActLabel — ‘DA 승인’ · 최종 단계는 목업 approvals.html 905줄 `${stepRole(d.step)} 승인` · app.js 49줄 STEP_ROLE.final = ‘기관 담당자 승인’)
    expect(pick('DA 승인', 'tda'), 'DA 승인(tda)').toBeTruthy();
    expect(pick('기관 담당자 승인', 'town'), '기관 담당자 승인(town)').toBeTruthy();
    expect(pick('사전 반영', null), '사전 반영').toBeTruthy();
    await own.goto('/audit');
    await own.locator('#aq').fill(docId);
    await own.waitForLoadState('networkidle');
    const ab = own.locator('#ab');
    await expect(ab).toContainText('사전 반영');
    await expect(ab.locator('tr', { hasText: '신청' }).first()).toContainText('시험');
    await expect(ab.locator('tr', { hasText: 'DA 승인' }).first()).toContainText('시험');
    await expect(ab.locator('tr', { hasText: '기관 담당자 승인' }).first()).toContainText('시험');
    await shot(own, 's02-7-town-audit');
  });
});
