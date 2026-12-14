// S-04 자기 승인(겸임) → 최종 승인 자동 부착 · 비허용 정책이면 대기함에 안 뜸(T-P2-206, 역할 시나리오 QA)
// 계정: tmulti(모델러 + DA — 신청 · 자기 승인) · town(기관 담당자 — 최종 승인) · tadm(설정 › 기관 › 결재), 대조 tda(DA).
// 기대 근거: 15-rbac 69(자기 승인 = 허용이면 사유 필수 + 최종 승인 자동 부착 · 비허용이면 대기함에 없음) · 107 · 29-rbac-r2 84 ·
// 02-flows §4.2 254 ~ 256(겸임 신청은 바로 자기 대기함 · 자기 승인 배지 · 사유는 이력 · 감사) · 목업 approvals.html 903(이력 ‘자기 승인 — 최종 승인 단계 추가’) ·
// 1009(새 신청 띠 — ‘1단계를 내가 처리할 수 있어 바로 대기함에 들어왔습니다’) · MO-22(자기 승인 사유 1 ~ 1,000자) · settings.html 기관 › 결재(마지막 변경 · 감사 ‘설정 변경 — …’).
// 권한표 perms.ts — dict.request(47) · appr.da(58) · appr.final(60 · 신청자 · 1단계 승인자 불가) · settings(64 · admin).
// 데이터는 화면 조작으로만 만든다. API는 확인(GET)과 거부 경로(403) 확인에만.
import { expect, test, type Page } from '@playwright/test';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import {
  approveInPanel,
  auditRows,
  boxIds,
  boxRows,
  getDoc,
  lastToast,
  noteGap,
  openAs,
  openDoc,
  readPolicy,
  requestWords,
  restorePolicy,
  savePolicy,
  shot,
  type NewWord,
  type Policy,
} from './support';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
resetScenarioBeforeAll();

const WORD1: NewWord = { name: 'E2E206C자기', abbr: 'XQCA', eng: 'Self A' };
const WORD2: NewWord = { name: 'E2E206C분리', abbr: 'XQCB', eng: 'Split B' };
const SELF_WHY = 'E2E206C 자기 승인 사유 — 겸임 DA 직접 검토';
const ymd = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const sinceIso = () => new Date(Date.now() - 2000).toISOString();

test.describe.serial('S-04 자기 승인 → 최종 승인 자동 부착 · 비허용이면 대기함에 없음', () => {
  test.setTimeout(180_000);
  let adm: Page, multi: Page, own: Page, da: Page;
  let startPolicy: Policy;
  let d1 = '', d2 = '';
  const gaps: string[] = []; // 목업 · 문서와 다른 점 — 끝 시험에서 판정

  test.afterAll(async () => {
    try {
      await restorePolicy(adm, startPolicy, 'E2E206C S-04 — 시작 정책으로 되돌림');
    } finally {
      for (const p of [adm, multi, own, da]) await p?.context().close();
    }
  });

  test('[S-04][R-02] 0. tadm 자기 승인 허용 · 사전 신청 최종 승인 끔 · 사유 → 저장: 마지막 변경 · 판 · 감사 ‘설정 변경 — 자기 승인’ · ‘설정 변경 — 결재선’', async ({ browser, baseURL }) => {
    adm = await openAs(browser, baseURL, 'tadm');
    startPolicy = await readPolicy(adm);
    test.info().annotations.push({ type: '시작 정책', description: JSON.stringify({ ver: startPolicy.ver, finalDict: startPolicy.finalDict, selfAppr: startPolicy.selfAppr }) });
    // F-1513: 시작 정책을 명시적으로 준비 — 자기 승인 비허용 · 최종 승인 켬(조이는 변경이라 tadm이 바로 저장). 시드가 이미 목표값(허용)이면
    // 아래 저장에서 그 칸이 바뀌지 않아 ‘설정 변경 — 자기 승인’ 감사가 없고 ‘마지막 변경’이 빈 글이 된다(목업 settings.html 436 — 감사 없으면 빈 글)
    const pst = await savePolicy(adm, { selfAppr: false, finalDict: true }, 'E2E206C S-04 준비 — 자기 승인 비허용 · 최종 승인 켬');
    if (pst !== null) expect(pst, '준비 정책 저장').toBe(200);
    const prep = await readPolicy(adm);
    expect(prep, '준비된 시작 정책').toMatchObject({ selfAppr: false, finalDict: true });
    const since = sinceIso();
    const st = await savePolicy(adm, { selfAppr: true, finalDict: false }, 'E2E206C S-04 — 자기 승인 허용 · 최종 승인 끔');
    expect(st, '정책 저장(두 칸 모두 바뀐다)').toBe(200);
    const now = await readPolicy(adm);
    // 자기 승인 허용 · 최종 승인 끔은 느슨해지는 변경 — 기관 담당자(town)가 확인해 적용한다(목업 settings.html 478 ~ 506 · app.js applyAdminReq, R-01 · D-135).
    // 그래서 적용한 사람(정책 updatedBy · ‘마지막 변경’ · 설정 변경 감사의 행위자)은 확인한 town
    const applier = { id: 'town', name: '시험 기관 담당자' };
    expect(now).toMatchObject({ selfAppr: true, finalDict: false, updatedBy: applier.id });
    expect(now.ver, '새 판').toBe(prep.ver + 1);
    // 저장 결과 안내 — 느슨해지는 변경은 확인 요청 알림(목업 506)
    await expect(adm.locator('.toasts')).toContainText('기관 담당자 확인을 요청했습니다 — 확인되면 적용됩니다');
    // town이 확인해 적용한 값은 다시 열어야 보인다
    await adm.reload();
    await expect(adm.locator('[data-last="자기 승인"]')).toHaveText(`마지막 변경: ${applier.name} · ${ymd()}`);
    await expect(adm.locator('[data-last="결재선"]')).toHaveText(`마지막 변경: ${applier.name} · ${ymd()}`);
    await shot(adm, 's04-0-tadm');
    const ev = (await auditRows(adm, '설정 변경')).filter((e) => Date.parse(e.at) >= Date.parse(since) && e.actor.id === applier.id);
    expect(ev.find((e) => e.act === '설정 변경 — 자기 승인'), '감사 ‘설정 변경 — 자기 승인’').toBeTruthy();
    expect(ev.find((e) => e.act === '설정 변경 — 결재선'), '감사 ‘설정 변경 — 결재선’').toBeTruthy();
    for (const e of ev) expect(e.why, '감사 사유').toContain('E2E206C S-04');
    multi = await openAs(browser, baseURL, 'tmulti');
    own = await openAs(browser, baseURL, 'town');
    da = await openAs(browser, baseURL, 'tda');
  });

  test('[S-04][MD-25] 1. tmulti 단어 1 신청: 새 신청 띠(바로 대기함) · 내 대기함에 바로 있음', async () => {
    d1 = await requestWords(multi, [WORD1], 'E2E206C 자기 승인 신청');
    await expect(multi.locator('#new-banner')).toContainText(`${d1} 신청됨`);
    await expect(multi.locator('#new-banner')).toContainText('1단계를 내가 처리할 수 있어 바로 대기함에 들어왔습니다');
    expect(await boxRows(multi, 'queue')).toContain(d1);
    expect(await boxIds(multi, 'mine')).toContain(d1);
    await shot(multi, 's04-1-tmulti');
  });

  test('[S-04][MD-25][R-02] 2. tmulti [자기 승인] → MO-22 빈 사유 막힘 · 1,001자 막힘 → 사유 확인: 자기 승인 배지 · 최종 승인 단계 추가 · 최종 차례 · tmulti 버튼 없음', async () => {
    await openDoc(multi, d1);
    const btn = multi.locator('#btn-apr');
    await expect(btn).toHaveText('자기 승인');
    await btn.click();
    const dlg = multi.locator('#mo-self');
    await expect(dlg).toBeVisible();
    const ok = dlg.getByRole('button', { name: '사유 남기고 승인', exact: true });
    await expect(ok, '빈 사유는 막힘').toHaveAttribute('aria-disabled', 'true');
    await dlg.locator('#self-why').fill('가'.repeat(1001));
    await expect(ok, '1,001자는 막힘').toHaveAttribute('aria-disabled', 'true');
    await dlg.locator('#self-why').fill('가'.repeat(1000));
    await expect(ok, '1,000자는 허용').not.toHaveAttribute('aria-disabled', 'true');
    await dlg.locator('#self-why').fill(SELF_WHY);
    const [res] = await Promise.all([
      multi.waitForResponse((r) => new URL(r.url()).pathname === `/api/v1/approvals/${d1}/approve` && r.request().method() === 'POST'),
      ok.click(),
    ]);
    expect(res.status(), await res.text()).toBe(200);
    const doc = (await getDoc(multi, d1)).doc!;
    expect(doc.step).toBe('final');
    expect(doc.line.steps).toContain('final');
    expect(doc.history.find((h) => h.self && h.step === 'da'), '이력에 자기 승인 표시').toBeTruthy();
    const view = await openDoc(multi, d1);
    await expect(view.locator('.al-step', { hasText: 'DA 승인' }).locator('.badge')).toHaveText(/자기 승인/);
    await expect(view.locator('.al-step.cur')).toContainText('최종 승인');
    await expect(view.locator('#btn-apr')).toHaveCount(0);
    await view.locator('#dt-hist').click();
    await expect(view.locator('#dp-hist')).toContainText('(자기 승인)');
    await noteGap(gaps, '[S-04 2단계] 목업 approvals.html 903 — 처리 이력에 ‘자기 승인 — 최종 승인 단계 추가’ 행', () =>
      expect(view.locator('#dp-hist')).toContainText('자기 승인 — 최종 승인 단계 추가', { timeout: 2_000 }),
    );
    await shot(multi, 's04-2-tmulti');
  });

  test('[S-04][MD-25] 3. town 대기함 → [승인]: 완료 · 반영 · /audit 자기 승인 사유가 든 승인 행', async () => {
    expect(await boxRows(own, 'queue')).toContain(d1);
    await own.locator(`#rows tr[data-id="${d1}"]`).click();
    const res = await approveInPanel(own, d1);
    expect(res.status(), await res.text()).toBe(200);
    expect(((await res.json()) as { step: string }).step).toBe('done');
    expect(await lastToast(own)).toContain('사전에 1건 반영');
    const ev = (await auditRows(own, d1)).filter((e) => e.target.includes(d1));
    const self = ev.find((e) => e.actor.id === 'tmulti' && /승인/.test(e.act) && e.why.includes(SELF_WHY));
    expect(self, `자기 승인 사유가 든 승인 행 — 본 행: ${ev.map((e) => `${e.act}/${e.actor.id}/${e.why}`).join(' | ')}`).toBeTruthy();
    await own.goto('/audit');
    await own.locator('#aq').fill(d1);
    await expect(own.locator('#ab tr', { hasText: SELF_WHY }).first()).toBeVisible();
    await shot(own, 's04-3-town-audit');
  });

  test('[S-04][R-02] 4. tadm 자기 승인 비허용 · 사유 → 저장: 감사 행', async () => {
    const since = sinceIso();
    const st = await savePolicy(adm, { selfAppr: false }, 'E2E206C S-04 — 자기 승인 비허용');
    expect(st, '정책 저장').toBe(200);
    expect((await readPolicy(adm)).selfAppr).toBe(false);
    const ev = (await auditRows(adm, '설정 변경')).filter((e) => Date.parse(e.at) >= Date.parse(since));
    expect(ev.find((e) => e.act === '설정 변경 — 자기 승인' && e.actor.id === 'tadm'), '감사 ‘설정 변경 — 자기 승인’').toBeTruthy();
    await shot(adm, 's04-4-tadm');
  });

  test('[S-04][R-06] 5. tmulti 단어 2 신청 → 대기함에 없음(내 신청에는 있음) · 상세 승인 버튼 없음 · 승인 API 403(자기 승인 문구)', async () => {
    d2 = await requestWords(multi, [WORD2], 'E2E206C 비허용 신청');
    // 목업 approvals.html 1011줄: ‘1단계 담당 {n}명에게 알렸습니다.’(n = 1단계 처리 가능 인원)
    await expect(multi.locator('#new-banner')).toContainText(/1단계 담당 [1-9][0-9]*명에게 알렸습니다[.]/);
    expect(await boxIds(multi, 'queue')).not.toContain(d2);
    expect(await boxRows(multi, 'mine')).toContain(d2);
    const pn = await openDoc(multi, d2);
    await expect(pn.locator('#btn-apr')).toHaveCount(0);
    await expect(pn.locator('[data-open="mo-reject"]')).toHaveCount(0);
    await expect(pn.locator('#btn-wd'), '신청자 회수는 그대로').toBeVisible();
    await shot(multi, 's04-5-tmulti');
    const rev = (await getDoc(multi, d2)).doc!.rev;
    const r = await multi.request.post(`/api/v1/approvals/${d2}/approve`, { headers: { 'If-Match': String(rev) }, data: { why: 'E2E206C 우회 시도' } });
    expect(r.status(), await r.text()).toBe(403);
    const body = (await r.json()) as { code?: string; message?: string };
    test.info().annotations.push({ type: '자기 승인 거부 응답', description: `${body.code} — ${body.message}` });
    expect(body.message ?? '').toContain('자기 승인');
  });

  test('[S-04][R-06] 6. tda 대기함 → [승인]: 대기함에 있음 · 최종 꺼짐이라 바로 완료 · 결재선 ‘최종 승인 없음’', async () => {
    expect(await boxRows(da, 'queue')).toContain(d2);
    await da.locator(`#rows tr[data-id="${d2}"]`).click();
    const pn = da.getByRole('complementary', { name: '결재 문서' });
    await expect(pn.locator('.approval-line')).toContainText('최종 승인 없음');
    const res = await approveInPanel(da, d2);
    expect(res.status(), await res.text()).toBe(200);
    expect(((await res.json()) as { step: string }).step).toBe('done');
    expect(await lastToast(da)).toContain('사전에 1건 반영');
    const view = await openDoc(da, d2);
    await expect(view.locator('.approval-line')).toContainText('최종 승인 없음');
    await expect(view.locator('.al-note')).toContainText('최종 승인 없음, DA 승인으로 완료');
    await shot(da, 's04-6-tda');
  });

  test('[S-04][MD-25][R-02] 7. 목업 · 문서 대조 판정 — 앞 단계에서 모은 차이가 없어야 한다', async () => {
    expect(gaps, gaps.join(' | ')).toEqual([]);
  });
});
