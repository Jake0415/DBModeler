// T-P4-107 — 홈 P4(SC-55): 오늘 할 일(확인 대기 · 결재 공백 · 만료 예정 계정 · 이름 · 부서 수정 요청) · 내 계정 사용 기한 D-n(N-04) ·
// 할 일 없는 역할(조회만 · 감리) 안내 · 긴급 배너 · 내 결재 · 내 신청 + F-1364 상단 바 기관명.
// 기대 근거(목업 = 사양): docs/impl/trace/behaviors/home.json(BH-home-004 · 005 · 009 · 010 · 014 · 015 · 016 · 018 · 019 · 022 · 033 · 045 · 053) +
//   docs/ux/mockups/home.html 93 ~ 133줄(할 일 표 · 긴급 배너) · 180 ~ 186줄(내 신청) · 211 ~ 222줄(내 결재 · 기한 넘김).
// - 실제 브라우저 · 실제 API. 자료는 API로만 만든다(DB 직접 쓰기 없음). 파일 시작에 DB를 시드 TEMPLATE으로 되돌린다(resetScenarioBeforeAll).
// - 기대와 구현이 다르면 시험을 실패로 둔다(skip · fixme 없음 — D-094 §6).
// - ‘7일 안 만료 계정’은 계정의 사용 기한(until)으로 센다 — worker 만료 처리(T-P4-303)가 붙으면 그 뒤 다시 돈다(보고서 ‘303 뒤 확인’).
import { randomUUID } from 'node:crypto';
import { expect, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { apiLogin, makeSystem, ok, pageAs, requestDict } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial', timeout: 120_000 });

resetScenarioBeforeAll();

const RUN = randomUUID().slice(0, 4).toUpperCase().replace(/[^A-Z]/g, 'Q');
const ctxs: APIRequestContext[] = [];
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
async function api(baseURL: string, id: string): Promise<APIRequestContext> {
  const c = await apiLogin(baseURL, id);
  ctxs.push(c);
  return c;
}
async function page(browser: Browser, baseURL: string, id: string): Promise<Page> {
  const p = await pageAs(browser, baseURL, id);
  track(p);
  return p;
}
test.afterAll(async () => {
  for (const p of pages.splice(0)) await p.context().close().catch(() => undefined);
  for (const c of ctxs.splice(0)) await c.dispose().catch(() => undefined);
});

/** 기관 기준 오늘(한국 시간) + n일 */
const kstDay = (n = 0) => new Date(Date.now() + n * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
async function openHome(p: Page): Promise<void> {
  await p.goto('/');
  await expect(p.getByRole('heading', { level: 1, name: '홈' })).toBeVisible();
  await p.waitForLoadState('networkidle');
  await expect(p.locator('#home [aria-busy="true"]')).toHaveCount(0);
}
const todo = (p: Page, name: string | RegExp) => p.locator('#home table.todo tbody tr').filter({ has: p.locator('td:first-child', { hasText: name }) });
const cells = async (p: Page, name: string | RegExp) => (await todo(p, name).locator('td').allTextContents()).map((x) => x.trim());
async function patchUser(adm: APIRequestContext, id: string, data: Record<string, unknown>): Promise<{ adminRequest?: unknown }> {
  const r = await adm.patch(`/api/v1/users/${id}`, { headers: { 'idempotency-key': randomUUID() }, data });
  return ok(r, `${id} 수정`);
}

test.describe('할 일 0건 — 접힘(BH-home-008)', () => {
  // 파일 첫 시험 — 시드 TEMPLATE으로 되돌린 직후(결재 문서 없음). 감리(taud)는 할 일이 모두 0건 → 섹션이 한 줄로 접힌다(펼친 표 · ‘문제 없음’ 줄 없음)
  test('[BH-home-008] 처리할 일이 모두 0건 — 섹션 한 줄 ‘처리할 일이 없습니다’ · 툴팁 ‘문제 없음: …’ · 표 없음', async ({ browser, baseURL }) => {
    const aud = await api(baseURL!, 'taud');
    const all = await ok<{ items: Array<{ step: string }> }>(await aud.get('/api/v1/approvals?box=all&limit=200'), '감리 결재함 전체');
    expect(all.items.filter((d) => d.step === 'done'), '전제 — 끝난 결재 문서 0건').toEqual([]);
    const mine = await ok<{ items: Array<{ step: string }> }>(await aud.get('/api/v1/approvals?box=mine&limit=200'), '감리 내 신청');
    expect(mine.items.filter((d) => d.step === 'rejected' || d.step === 'withdrawn'), '전제 — 보완 필요 0건').toEqual([]);
    const p = await page(browser, baseURL!, 'taud');
    await openHome(p);
    const sec = p.locator('#home .sec', { has: p.getByRole('heading', { name: '오늘 할 일' }) });
    await expect(sec).toHaveClass(/\bcalm\b/);
    await expect(sec.locator('.end')).toHaveText('처리할 일이 없습니다');
    const tip = await sec.locator('.end').getAttribute('title');
    expect(tip).toMatch(/^문제 없음: /);
    expect(tip).toContain('감리 — 끝난 결재 문서 0건');
    expect(tip).toContain('감리 — 감사 로그 · 산출물 0건');
    await expect(sec.locator('table')).toHaveCount(0);
    await expect(sec.locator('.ok-line')).toHaveCount(0);
  });
});

test.describe('Admin · 기관 담당자 할 일', () => {
  test('[BH-home-009][BH-home-015][BH-home-053][BH-home-014][BH-home-016] 높은 역할 부여 · 이름 수정 요청 · 사용 기한 · 결재할 사람 없는 시스템 → Admin 표 · 기관 담당자 확인 요청', async ({ browser, baseURL }) => {
    const adm = await api(baseURL!, 'tadm');
    // ① 높은 역할 부여(DA) → 기관 담당자 확인 대기(관리 변경 확인 요청)
    const g = await patchUser(adm, 'tmodin', { roles: ['modeler', 'da'] });
    expect(g.adminRequest, '높은 역할 부여는 확인 대기로 간다').toBeTruthy();
    // ② 다른 사용자의 이름 · 부서 수정 요청
    const mod = await api(baseURL!, 'tmod');
    await ok(await mod.post('/api/v1/me/profile-request', { headers: { 'idempotency-key': randomUUID() }, data: { name: `시험 모델러 ${RUN}`, org: '데이터정책팀', why: 'T-P4-107 시험' } }), '이름 수정 요청');
    // ③ 사용 기한 3일 남은 계정
    await patchUser(adm, 'tbiz', { until: kstDay(3) });
    // ④ 결재할 사람이 없는 시스템(새 시스템 + 영역 — 담당 DA가 없다)
    const code = `H${RUN}`;
    await makeSystem(baseURL!, code, `홈공백${RUN}`);
    await ok(await adm.post(`/api/v1/systems/${code}/areas`, { headers: { 'idempotency-key': randomUUID() }, data: { name: `영역${RUN}` } }), '영역 만들기');

    const p = await page(browser, baseURL!, 'tadm');
    await openHome(p);
    expect(await cells(p, '결재 공백 — 처리할 사람이 없는 시스템')).toEqual(['결재 공백 — 처리할 사람이 없는 시스템', expect.stringMatching(/^\d+$/), '—', expect.stringContaining(`홈공백${RUN}`), '사용자 · 역할']);
    expect(await cells(p, '7일 안 만료 계정')).toEqual(['7일 안 만료 계정', expect.stringMatching(/^\d+$/), '—', expect.stringContaining('D-3'), '사용자 · 역할']);
    await expect(todo(p, '7일 안 만료 계정').getByRole('link', { name: '사용자 · 역할' })).toHaveAttribute('href', '/settings?tab=users');
    const pr = todo(p, '이름 · 부서 수정 요청');
    await expect(pr.locator('td').nth(1)).toHaveText('1');
    await expect(pr.getByRole('link')).toHaveAttribute('href', '/settings?user=tmod');
    // 상태 칸이 비면 ‘—’(목업 home.html 128줄 `t.st || '<span class="faint">—</span>'` — 109줄 이 행은 st '')
    expect(await cells(p, '기관 담당자 확인 대기 · 내 신청')).toEqual(['기관 담당자 확인 대기 · 내 신청', '1', '—', '—', '확인 요청']);
    await expect(todo(p, '기관 담당자 확인 대기 · 내 신청').getByRole('link')).toHaveAttribute('href', '/approvals?box=confirm');
    // 급한 순서(목업 w) — 결재 공백 96 > 만료 93 > 이름 · 부서 92 > 내 신청 확인 대기 91
    const order = (await p.locator('#home table.todo tbody tr td:first-child').allTextContents()).filter((t) => /결재 공백|7일 안 만료|이름 · 부서|확인 대기 · 내 신청/.test(t));
    expect(order).toEqual(['결재 공백 — 처리할 사람이 없는 시스템', '7일 안 만료 계정', '이름 · 부서 수정 요청', '기관 담당자 확인 대기 · 내 신청']);

    // 기관 담당자(admin.confirm) — 관리 변경 확인 요청 N건 · 7일 안 확인 · [확인 요청]
    const own = await page(browser, baseURL!, 'town');
    await openHome(own);
    const c = await cells(own, '관리 변경 확인 요청');
    expect(c[0]).toBe('관리 변경 확인 요청');
    expect(Number(c[1])).toBeGreaterThanOrEqual(1);
    expect(c.slice(2)).toEqual(['—', '7일 안 확인', '확인 요청']);
    await expect(todo(own, '관리 변경 확인 요청').getByRole('link')).toHaveAttribute('href', '/approvals?box=confirm');
    // 권한 — 모델러(admin.confirm · users 없음)에게는 관리 변경 · 만료 · 공백 줄이 없다
    const m = await page(browser, baseURL!, 'tmod');
    await openHome(m);
    await expect(m.locator('#home')).not.toContainText('관리 변경 확인 요청');
    await expect(m.locator('#home')).not.toContainText('7일 안 만료 계정');
    await expect(m.locator('#home')).not.toContainText('결재 공백');
  });

  test('[BH-home-017][BH-home-006] Admin — 볼 수 있는 기한 넘김이 없으면 ‘기한 넘긴 결재 · 기관 전체 0건’은 문제 없음 줄 · 기관 전체 긴급 배너 없음', async ({ browser, baseURL }) => {
    const adm = await api(baseURL!, 'tadm');
    const st = await ok<{ late: number }>(await adm.get('/api/v1/approval-stats?period=all'), 'Admin 집계');
    expect(st.late, '전제 — 서버 시각 기준 기한 넘김 0(오늘 만든 문서뿐)').toBe(0);
    const p = await page(browser, baseURL!, 'tadm');
    await openHome(p);
    await expect(p.locator('#home .ok-line', { hasText: '문제 없음:' })).toContainText('기한 넘긴 결재 · 기관 전체 0건');
    await expect(todo(p, '기한 넘긴 결재 · 기관 전체')).toHaveCount(0);
    await expect(p.locator('#home > .urgent', { hasText: '기관 전체' })).toHaveCount(0);
  });
});

test.describe('결재 · 내 신청', () => {
  test('[BH-home-010][BH-home-045][BH-home-033][BH-home-022][BH-home-005] 진행 중 신청 → DA 결재 대기 · 기관 담당자 내 결재, 반려 → 신청자 보완 필요 · 긴급 배너', async ({ browser, baseURL }) => {
    const w1 = `홈대기${RUN}`;
    const w2 = `홈최종${RUN}`;
    const w3 = `홈반려${RUN}`;
    const atDa = await requestDict(baseURL!, `홈 시험 DA ${RUN}`, [{ key: 'k1', kind: 'word', op: 'add', name: w1, abbr: `HA${RUN}` }], 'none');
    const atFinal = await requestDict(baseURL!, `홈 시험 최종 ${RUN}`, [{ key: 'k1', kind: 'word', op: 'add', name: w2, abbr: `HB${RUN}` }], 'da');
    const rej = await requestDict(baseURL!, `홈 시험 반려 ${RUN}`, [{ key: 'k1', kind: 'word', op: 'add', name: w3, abbr: `HC${RUN}` }], 'none');
    const da = await api(baseURL!, 'tda');
    const cur = await ok<{ rev: number }>(await da.get(`/api/v1/approvals/${rej.id}`), '반려할 문서');
    await ok(await da.post(`/api/v1/approvals/${rej.id}/reject`, { headers: { 'if-match': String(cur.rev), 'idempotency-key': randomUUID() }, data: { why: 'T-P4-107 반려' } }), '반려');

    // DA — 결재 대기 · 내 차례(건수 ≥ 1, 결재함 링크)
    const pd = await page(browser, baseURL!, 'tda');
    await openHome(pd);
    const q = await cells(pd, '결재 대기 · 내 차례');
    expect(Number(q[1])).toBeGreaterThanOrEqual(1);
    await expect(todo(pd, '결재 대기 · 내 차례').getByRole('link', { name: '결재함' })).toHaveAttribute('href', '/approvals?box=queue');

    // 기관 담당자 — 모델 편집 권한이 없어 맨 앞 ‘내 결재 · 기한 넘김’에 최종 승인 대기 문서(내 차례)
    const po = await page(browser, baseURL!, 'town');
    await openHome(po);
    const appr = po.locator('#my-appr');
    const row = appr.locator('tbody tr').filter({ hasText: atFinal.id });
    await expect(row.locator('td').nth(2)).toHaveText('내 차례');
    await expect(row.locator('td.rt')).toHaveAttribute('title', `홈 시험 최종 ${RUN}`);
    await expect(row.getByRole('link', { name: atFinal.id })).toHaveAttribute('href', `/approvals?doc=${atFinal.id}`);

    // 신청자(tmod) — 내 신청: 보완 필요 먼저 · 진행 중 머문 일, 오늘 할 일 ‘보완 필요 · 내 신청’, 긴급 배너
    const pm = await page(browser, baseURL!, 'tmod');
    await openHome(pm);
    const mine = pm.locator('#mine');
    const ids = await mine.locator('tbody tr td:first-child').allTextContents();
    expect(ids.indexOf(rej.id), '반려 문서가 진행 중 문서보다 먼저').toBeLessThan(ids.indexOf(atDa.id));
    await expect(mine.locator('tbody tr').filter({ hasText: rej.id }).locator('td').nth(1)).toHaveText('반려됨');
    await expect(mine.locator('tbody tr').filter({ hasText: atDa.id }).locator('td').nth(2)).toHaveText(/^\d+일$/);
    const fix = await cells(pm, '보완 필요 · 내 신청');
    expect(fix.slice(2, 4)).toEqual(['—', '반려·회수']);
    const ban = pm.locator('#home > .urgent');
    await expect(ban).toContainText(/보완 필요한 내 신청 \d+건/);
  });

  test('[BH-home-004][BH-home-038][BH-home-039][BH-home-043] DA — 5일 뒤(브라우저 시계) 내 차례 기한 넘김 · 긴급 배너 · 결재 흐름 평균 · 병목 / 오늘 오래 머무는 결재 상위 5', async ({ browser, baseURL }) => {
    for (let i = 0; i < 4; i++) await requestDict(baseURL!, `홈 흐름 ${i} ${RUN}`, [{ key: 'k1', kind: 'word', op: 'add', name: `홈흐름${i}${RUN}`, abbr: `H${i}${RUN}` }], 'none');
    const da = await api(baseURL!, 'tda');
    type D = { id: string; step: string; myTurn: boolean };
    const queue = (await ok<{ items: D[] }>(await da.get('/api/v1/approvals?box=queue&limit=200'), 'DA 내 차례')).items.filter((d) => d.myTurn);
    const all = (await ok<{ items: D[] }>(await da.get('/api/v1/approvals?box=all&limit=200'), 'DA 전체')).items;
    const st = await ok<{ live: number; late: number; oldest: Array<{ id: string; days: number; late: boolean }> }>(await da.get('/api/v1/approval-stats?period=all'), 'DA 집계');
    expect(queue.length, '전제 — 내 차례 문서').toBeGreaterThanOrEqual(5);
    expect(st.live, '전제 — 진행 중 6건 이상(상위 5만 보인다)').toBeGreaterThanOrEqual(6);
    const n = (s: string) => all.filter((d) => d.step === s).length;

    // BH-home-043 — 오늘(서버 시각): 진행 중 상위 5건 · 단계 · 일수, 기한 넘김 없음
    const now = await page(browser, baseURL!, 'tda');
    await openHome(now);
    const stale = now.locator('#stale');
    await expect(stale.locator('tbody tr')).toHaveCount(5);
    expect(await stale.locator('tbody tr a.mono').allTextContents()).toEqual(st.oldest.slice(0, 5).map((o) => o.id));
    // 행마다 단계 칸 = API로 만든 문서의 지금 단계 이름(app.js STEP_NAME) · 일수
    const STEP: Record<string, string> = { da: 'DA 승인', biz: '업무 검토', final: '최종 승인' };
    for (const o of st.oldest.slice(0, 5)) {
      const step = all.find((d) => d.id === o.id)?.step;
      expect(step && STEP[step], `${o.id} — 진행 중 단계`).toBeTruthy();
      const tds = stale.locator('tbody tr', { hasText: o.id }).locator('td');
      await expect(tds.nth(1)).toHaveText(STEP[step!]!);
      await expect(tds.last()).toHaveText(`${o.days}일`);
    }
    await expect(stale.locator('.badge')).toHaveCount(0);
    await expect(stale.getByRole('link', { name: '결재함' })).toHaveAttribute('href', '/approvals');
    // BH-home-038 — 오늘: 막대 건수 · 대기 단계 평균 0.0일, 병목 없음
    const flow = now.locator('#home .sec', { has: now.getByRole('heading', { name: '결재 흐름' }) });
    const bar = (p: typeof flow, l: string) => p.locator('.hbar', { has: p.page().locator('span', { hasText: new RegExp(`^${l}$`) }) }).locator('.v');
    await expect(bar(flow, 'DA 승인 대기')).toHaveText(`${n('da')} · 0.0일`);
    await expect(bar(flow, '최종 승인 대기')).toHaveText(n('final') ? `${n('final')} · 0.0일` : '0');
    await expect(bar(flow, '완료')).toHaveText(String(n('done')));
    await expect(bar(flow, '반려·회수')).toHaveText(String(n('rejected') + n('withdrawn')));
    await expect(flow.locator('.sec-h')).not.toContainText('병목');
    await expect(now.locator('#home > .urgent', { hasText: '기한 넘긴 결재' })).toHaveCount(0);

    // 5일 뒤(브라우저 시계 — 오늘 단계에 들어온 문서가 모두 5일째 = 기한 3일 넘김)
    const later = await page(browser, baseURL!, 'tda');
    await later.clock.setFixedTime(Date.now() + 5 * 864e5);
    await openHome(later);
    // BH-home-004 — 긴급 배너 ‘기한 넘긴 결재 N건’ + [결재함 열기], 배너는 하나
    const ban = later.locator('#home > .urgent');
    await expect(ban).toHaveCount(1);
    await expect(ban).toContainText(`기한 넘긴 결재 ${queue.length}건`);
    await expect(ban.getByRole('link', { name: '결재함 열기' })).toHaveAttribute('href', '/approvals?box=queue');
    expect(await cells(later, '결재 대기 · 내 차례')).toEqual(['결재 대기 · 내 차례', String(queue.length), '5일', `기한 넘김 ${queue.length}`, '결재함']);
    // BH-home-038 · 039 — 평균 5.0일, 가장 느린 대기 단계(DA — 같은 값이면 앞 단계) 막대 강조 + 머리 ‘병목 DA 승인 5.0일’
    const flow5 = later.locator('#home .sec', { has: later.getByRole('heading', { name: '결재 흐름' }) });
    await expect(bar(flow5, 'DA 승인 대기')).toHaveText(`${n('da')} · 5.0일`);
    await expect(flow5.locator('.sec-h .badge')).toHaveText('병목 DA 승인 5.0일');
    await expect(flow5.locator('.hbar i.hi')).toHaveCount(1);
    await expect(flow5.locator('.hbar', { has: later.locator('span', { hasText: /^DA 승인 대기$/ }) }).locator('i')).toHaveClass(/\bhi\b/);
  });

  test('[TP4107-R01][BH-home-046][BH-home-045] Admin(+기관 담당자) — 나머지에 기관 전체 문서가 들어 있으면 ‘나머지 n건 결재함에서 보기’는 볼 수 있는 전체(box=all)를 열고, 홈에 없던 문서가 그 목록에 있다', async ({ browser, baseURL }) => {
    // Admin만으로는 진행 중 문서를 볼 수 없다(결재 문서 열람 = 신청자 · 결재선 — rules docVisibility, 집계도 같은 범위).
    // 기관 담당자 town2에게 Admin을 더한다(높은 역할 → 기관 담당자 town 확인, 실제 API) — 최종 승인 결재선이라 DA 승인 단계 문서는 보이지만 내 차례가 아니다(기관 전체)
    const adm = await api(baseURL!, 'tadm');
    // 기관 담당자 + Admin은 위험한 겸임(rules riskyCombo) — 사유가 필수(F-1496 · D-155)
    const g = await patchUser(adm, 'town2', { roles: ['owner', 'admin'], riskyWhy: 'TP4107-R01 시험 — 기관 전체 기한 넘김 확인' });
    const arId = (g.adminRequest as { id?: string } | null | undefined)?.id;
    if (arId) await ok(await (await api(baseURL!, 'town')).post(`/api/v1/admin-requests/${arId}/confirm`, { headers: { 'if-match': '1' } }), 'Admin 부여 확인');
    const t2 = await api(baseURL!, 'town2');
    type D = { id: string; step: string; myTurn: boolean };
    const me = await ok<{ roles: string[] }>(await t2.get('/api/v1/auth/me'), 'town2 나');
    expect(me.roles, '전제 — town2 = 기관 담당자 + Admin').toEqual(expect.arrayContaining(['owner', 'admin']));
    const queue = (await ok<{ items: D[] }>(await t2.get('/api/v1/approvals?box=queue&limit=200'), 'town2 내 차례')).items.filter((d) => d.myTurn);
    const live = (await ok<{ items: D[] }>(await t2.get('/api/v1/approvals?box=all&limit=200'), 'town2 전체')).items.filter((d) => ['da', 'biz', 'final'].includes(d.step));
    expect(live.length, '전제 — 볼 수 있는 진행 중 6건 이상(앞 시험이 만든 문서)').toBeGreaterThanOrEqual(6);
    expect(live.length - queue.length, '전제 — 내 차례가 아닌 기관 전체 문서가 있다').toBeGreaterThan(0);
    const p = await page(browser, baseURL!, 'town2');
    // 5일 뒤(브라우저 시계 — 내 차례 기한 넘김). 서버 시계는 옮길 수 없어 실제 집계 응답의 기한 판정만 ‘넘김’으로 바꾼다 — 문서 · 목록 · 이동은 실제 API
    await p.clock.setFixedTime(Date.now() + 5 * 864e5);
    await p.route('**/api/v1/approval-stats**', async (r) => {
      const res = await r.fetch();
      const body = (await res.json()) as { live: number; late: number; oldest: Array<{ late: boolean }> };
      body.late = body.live;
      for (const o of body.oldest) o.late = true;
      await r.fulfill({ response: res, json: body });
    });
    await openHome(p);
    const appr = p.locator('#my-appr');
    await expect(appr, 'Admin(모델러 아님) — 내 결재 · 기한 넘김 섹션').toBeVisible();
    await expect(appr.locator('.sec-h .badge')).toHaveText(`기한 넘김 ${live.length}`);
    await expect(appr.locator('tbody tr')).toHaveCount(5);
    const shown = (await appr.locator('tbody tr a.mono').allTextContents()).map((x) => x.trim());
    const hidden = live.map((d) => d.id).filter((id) => !shown.includes(id));
    expect(hidden.length, '홈에 없는 나머지 문서').toBe(live.length - 5);
    const more = appr.getByRole('link', { name: `나머지 ${live.length - 5}건 결재함에서 보기` });
    await expect(more).toHaveAttribute('href', '/approvals?box=all');
    await more.click();
    await expect(p).toHaveURL(/\/approvals\?box=all$/);
    // 실제 이동 결과 — 열린 목록에 홈에 없던 나머지 문서(기관 전체 포함)가 모두 있다
    for (const id of hidden) await expect(p.locator(`#rows tr[data-id="${id}"]`), `나머지 문서 ${id}`).toBeVisible();
  });

});

test.describe('내 계정 사용 기한 · 할 일 없는 역할', () => {
  test('[N-04][BH-home-018] 사용 기한이 14일 이하로 남은 계정 — ‘내 계정 사용 기한 D-n (날짜)’ · 남은 일: 진행 중 신청', async ({ browser, baseURL }) => {
    const adm = await api(baseURL!, 'tadm');
    const until = kstDay(10);
    await patchUser(adm, 'tmod', { until });
    await requestDict(baseURL!, `홈 기한 ${RUN}`, [{ key: 'k1', kind: 'word', op: 'add', name: `홈기한${RUN}`, abbr: `HD${RUN}` }], 'none');
    const p = await page(browser, baseURL!, 'tmod');
    await openHome(p);
    const c = await cells(p, `내 계정 사용 기한 D-10 (${until})`);
    expect(c[0]).toBe(`내 계정 사용 기한 D-10 (${until})`);
    expect(Number(c[1])).toBeGreaterThanOrEqual(1);
    expect(c.slice(2)).toEqual(['—', '남은 일: 진행 중 신청', '내 신청']);
    await expect(todo(p, '내 계정 사용 기한').getByRole('link')).toHaveAttribute('href', '/approvals?box=mine');
  });

  test('[BH-home-019] 조회만 — ‘조회 — 표준 사전’ 사전 항목 수 · [표준 사전] / 감리 — ‘감리 — 감사 로그 · 산출물’ 안내', async ({ browser, baseURL }) => {
    const v = await page(browser, baseURL!, 'tview');
    await openHome(v);
    const vc = await cells(v, '조회 — 표준 사전');
    expect(Number(vc[1])).toBeGreaterThan(0);
    await expect(todo(v, '조회 — 표준 사전').getByRole('link', { name: '표준 사전' })).toHaveAttribute('href', '/dictionary');
    const a = await page(browser, baseURL!, 'taud');
    await openHome(a);
    // 끝난 결재 문서가 있으면 표에, 없으면 ‘문제 없음’에 — 감사 로그 안내는 늘 ‘문제 없음’(목업 117줄 n: null).
    // 모두 0건이면 섹션이 한 줄로 접히고 ‘문제 없음: …’은 툴팁(BH-home-008)
    const calm = a.locator('#home .sec.calm .end');
    const quiet = (await calm.count()) ? await calm.getAttribute('title') : await a.locator('#home .ok-line', { hasText: '문제 없음:' }).textContent();
    expect(quiet).toContain('감리 — 감사 로그 · 산출물 0건');
    const shown = (await a.locator('#home table.todo').count()) ? await a.locator('#home table.todo').textContent() : '';
    expect(`${shown} ${quiet}`).toContain('감리 — 끝난 결재 문서');
  });
});

test.describe('F-1364 상단 바 기관명', () => {
  test('[F-1364] 상단 바 기관명은 기관 정보(orgGetInfo) — 설정 › 기관에서 저장하면 바로 바뀐다', async ({ browser, baseURL }) => {
    const adm = await api(baseURL!, 'tadm');
    // 시작 상태를 가정하지 않는다 — 기관명 · 기관 사전 이름을 API로 맞춘다(둘 다 필수, 처음엔 비어 있을 수 있다)
    const cur = await ok<{ name: string; dictName: string; rev: number }>(await adm.get('/api/v1/org/info'), '기관 정보');
    const start = `홈시작기관${RUN}`;
    await ok(await adm.put('/api/v1/org/info', { headers: { 'if-match': String(cur.rev) }, data: { name: start, dictName: cur.dictName || '기관 표준사전' } }), '기관 정보 준비');
    const p = await page(browser, baseURL!, 'tadm');
    await openHome(p);
    await expect(p.locator('.topbar .org')).toHaveText(start);
    const name = `홈시험기관${RUN}`;
    await p.goto('/settings#org');
    const field = p.getByLabel('기관명');
    await expect(field).toHaveValue(start);
    await field.fill(name);
    await p.getByRole('button', { name: '저장', exact: true }).click();
    await expect(p.locator('#toasts')).toContainText('저장했습니다 — 기관 정보');
    await expect(p.locator('.topbar .org')).toHaveText(name, { timeout: 15_000 });
  });
});

// 파일 맨 끝 — 직렬 실행이라 실패하면 뒤 시험이 건너뛰어진다. 결재함 확인 요청 탭(T-P4-106)이 main에 들어온 뒤 통과한다(TP4107-03)
test.describe('[확인 요청] → 결재함 확인 요청 탭', () => {
  test('[TP4107-03][BH-home-009][BH-home-015] [확인 요청]을 누르면 결재함 확인 요청 탭 — 실제 요청 행이 보인다(기관 담당자 · Admin)', async ({ browser, baseURL }) => {
    const adm = await api(baseURL!, 'tadm');
    const wait = await ok<{ items: Array<{ no: string; kind: string; requester: string; target: string | null }> }>(await adm.get('/api/v1/admin-requests?status=wait&limit=50'), '대기 요청');
    const req = wait.items.find((x) => x.kind === 'role_grant' && x.requester === 'tadm' && x.target === 'tmodin');
    expect(req, '앞 시험(Admin · 기관 담당자 할 일)이 만든 높은 역할 부여 요청').toBeTruthy();
    for (const [id, name] of [['town', '관리 변경 확인 요청'], ['tadm', '기관 담당자 확인 대기 · 내 신청']] as const) {
      const p = await page(browser, baseURL!, id);
      await openHome(p);
      await todo(p, name).getByRole('link', { name: '확인 요청' }).click();
      await expect(p).toHaveURL(/\/approvals\?box=confirm$/);
      await expect(p.locator('#boxes button[data-box="confirm"]'), `${id} — 확인 요청 탭`).toHaveAttribute('aria-pressed', 'true');
      await expect(p.locator(`#ar-rows tr[data-ar="${req!.no}"]`), `${id} — 요청 ${req!.no} 행`).toBeVisible();
    }
  });
});
