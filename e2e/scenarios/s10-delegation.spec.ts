// S-10 결재 위임 → 대리 승인 · 이력(T-P4-207, 역할 시나리오 QA) — town(기관 담당자)이 town2(기관 담당자)에게 위임.
// 정의: docs/impl/01-task-list.md S-10 — 결재 위임 → 대리 승인 · 이력 ‘대리(원 담당자)’ /
//   거부: 위임 기간 지남 · 대리인 자격 잃음 · 자기 신청 대리 승인 · 재위임.
// 기대 근거(목업 = 사양): mypage.html 297 ~ 311줄(결재 위임 — 저장 · ‘위임 중’ · 위임 종료 · 감사 ‘결재 위임’ · 대리인 알림),
//   approvals.html 709줄(‘{역할}로서’ 반려 · 승인) · 883줄(실행 순간 거절 문구) · 905줄(‘{역할} 승인 (대리 — 원 담당자)’) · 940줄(‘반려 (대리 — 원 담당자)’),
//   app.js 49줄 STEP_ROLE(final = ‘기관 담당자’) · 154 ~ 162줄(위임 판정), 29-rbac-r2 R-08, 판정 = packages/rules access.ts proxyDeny(not_delegated · agent_role · own_request).
// - 대리가 실제로 일어나려면 대리인이 자기 자격으로는 그 단계를 처리할 수 없어야 한다(rules delegAgentFits 주석 — 담당이 같으면 위임이 아무것도 주지 않는다).
//   그래서 준비에서 town2의 담당 시스템을 RQMS로 옮긴다(넓히기 = 기관 담당자 town 확인, 실제 API). 조회 범위는 내부 기본(기관 전체)이라 town2는 여전히 town의 대리인 후보다.
//   대리 대상 = 통합ERP 모델 확정 문서의 최종(기관 담당자) 단계 — 원 담당자 town 차례, town2는 위임으로만 처리한다.
// - 위임 기간 지남: API로 시작 · 종료일을 과거(오늘-3 ~ 오늘-1)로 등록한다(서버 저장은 날짜 순서만 본다) — DB 시각 칸 UPDATE 없음.
// - 위임 설정 · 대리 승인 · 반려는 실제 화면 조작, 결과는 화면 + API(문서 단계 · 이력 forId) + 감사 · 알림으로 본다. 자료 준비는 모두 API(DB 직접 쓰기 없음).
// - 시나리오는 한 흐름(위임 → 대리 → 거부 경로)이라 차례대로 돈다. 파일 시작 · 끝에 DB를 시드 TEMPLATE으로 되돌린다.
import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Browser, type Page, type Response } from '@playwright/test';
import { apiLogin, makeSystem, ok, requestDict } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { stopCollab } from './collab-server';
import { collabEnvProblem, openAs, shot, startFixedCollab } from './support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1600, height: 1000 } });
test.describe.configure({ mode: 'serial', timeout: 180_000 });
resetScenarioBeforeAll();

const RUN = randomUUID().slice(0, 6).toUpperCase();
const ORIG = '시험 기관 담당자';
const AGENT = '시험 기관 담당자2';
/** 서버 날짜(KST) ± n일 */
const kst = (n = 0): string => new Date(Date.now() + 9 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
const actor = (id: string) => ({ 'X-NeoDB-Actor': id });
const idem = () => ({ 'Idempotency-Key': randomUUID() });

const ctxs = new Map<string, APIRequestContext>();
const pages: Page[] = [];
async function api(baseURL: string, id: string): Promise<APIRequestContext> {
  if (!ctxs.has(id)) ctxs.set(id, await apiLogin(baseURL, id));
  return ctxs.get(id)!;
}
async function as(browser: Browser, baseURL: string, id: string): Promise<Page> {
  const p = await openAs(browser, baseURL, id);
  await p.setViewportSize({ width: 1600, height: 1000 });
  pages.push(p);
  return p;
}
test.afterEach(async () => {
  for (const p of pages.splice(0)) await p.context().close().catch(() => undefined);
});
test.afterAll(async () => {
  for (const c of ctxs.values()) await c.dispose().catch(() => undefined);
  ctxs.clear();
});

type ErrBody = { code?: string; message?: string; detail?: { reason?: string; step?: string; perm?: string[] } };
type Hist = { act: string; who: string; forId: string | null; forName?: string | null };
type DocDto = { id: string; step: string; rev: number; history: Hist[] };
type Deleg = { id: string; rev: number; to: string; from: string; until: string; state: string };

async function docOf(c: APIRequestContext, id: string): Promise<DocDto> {
  return ok(await c.get(`/api/v1/approvals/${id}`), `문서 ${id}`);
}
/** 거부 전후 비교용 — 단계 · 개정 번호 · 이력 길이 · 마지막 이력 행(TP4207-02) */
const snapOf = (d: DocDto) => ({ step: d.step, rev: d.rev, hist: d.history.length, last: d.history.at(-1) ?? null });
async function snap(c: APIRequestContext, id: string) {
  return snapOf(await docOf(c, id));
}
async function queueIds(c: APIRequestContext): Promise<string[]> {
  return (await ok<{ items: Array<{ id: string }> }>(await c.get('/api/v1/approvals?box=queue&limit=200'), '대기함')).items.map((x) => x.id);
}
/** 지금 rev로 승인(API) — 반환 = 응답(거부 단언용) */
async function approveRaw(c: APIRequestContext, id: string, who: string, rev: number) {
  return c.post(`/api/v1/approvals/${id}/approve`, { headers: { ...actor(who), 'If-Match': String(rev) }, data: {} });
}
/** 관리 변경 확인 요청을 기관 담당자 town이 확인(대기 요청 응답에는 rev가 없어 상세로 읽는다) */
async function confirmAr(baseURL: string, id: string, what: string): Promise<void> {
  const own = await api(baseURL, 'town');
  const x = await ok<{ id: string; rev: number }>(await own.get(`/api/v1/admin-requests/${id}`), `${what} 요청`);
  await ok(await own.post(`/api/v1/admin-requests/${x.id}/confirm`, { headers: { 'If-Match': String(x.rev) } }), what);
}
/** tadm이 사용자를 바꾸고, 확인 요청이 생기면 town이 확인 — 반환 = 바뀐 뒤 사용자 */
async function setUser(baseURL: string, id: string, data: Record<string, unknown>): Promise<{ roles: string[]; systems: string[]; viewScope: string | null }> {
  const adm = await api(baseURL, 'tadm');
  const r = await ok<{ adminRequest: { id: string } | null }>(await adm.patch(`/api/v1/users/${id}`, { headers: idem(), data }), `${id} 수정`);
  if (r.adminRequest) await confirmAr(baseURL, r.adminRequest.id, `${id} 수정 확인`);
  // 역할 · 담당 변경은 그 사람의 세션을 회수한다(SESSION_REVOKED) — 다음 API 호출은 새로 로그인
  await ctxs.get(id)?.dispose().catch(() => undefined);
  ctxs.delete(id);
  return ok(await adm.get(`/api/v1/users/${id}`), `${id} 읽기`);
}
async function delegOf(c: APIRequestContext): Promise<Deleg | null> {
  return (await ok<{ current: Deleg | null }>(await c.get('/api/v1/me/delegation'), '위임 상태')).current;
}
/** 열린 위임이 있으면 끝낸다(API) */
async function endDeleg(baseURL: string, id: string): Promise<void> {
  const c = await api(baseURL, id);
  const cur = await delegOf(c);
  if (cur) await ok(await c.post(`/api/v1/me/delegation/end?delegationId=${encodeURIComponent(cur.id)}`, { headers: { ...actor(id), 'If-Match': String(cur.rev) } }), `${id} 위임 끝`);
}
/** 감사 로그(tda — 기관 전체) 최근 행 */
type AuditEv = { act: string; target: string; why: string; actor: { id: string | null; name?: string | null }; for: string | null };
async function audit(baseURL: string): Promise<AuditEv[]> {
  return (await ok<{ items: AuditEv[] }>(await (await api(baseURL, 'tda')).get('/api/v1/audit/events?period=all&limit=200'), '감사 로그')).items;
}

type Ver = { ver: number; rev: number; state: string };
/** 통합ERP에 빈 영역을 만들고(tadm) tmod가 확정 신청 → tda가 DA 승인 — 반환 = 최종(기관 담당자) 단계 모델 문서 id */
async function finalStepDoc(baseURL: string, name: string): Promise<string> {
  const adm = await api(baseURL, 'tadm');
  const ar = await ok<{ id: string }>(await adm.post('/api/v1/systems/ERP/areas', { headers: { ...actor('tadm'), ...idem() }, data: { name } }), `영역 ${name}`);
  const mod = await api(baseURL, 'tmod');
  const post = async (seq: number) => {
    const v = (await ok<{ items: Ver[] }>(await mod.get(`/api/v1/areas/${ar.id}/versions`), '버전 목록')).items.find((x) => x.state === 'edit');
    if (!v) throw new Error(`작업 버전 없음: ${ar.id}`);
    return mod.post(`/api/v1/areas/${ar.id}/versions/${v.ver}/submit`, { headers: { ...actor('tmod'), ...idem() }, data: { expectedRev: v.rev, expectedSeq: seq, title: name, why: `S-10 ${name}` } });
  };
  let r = await post(0);
  if (r.status() === 409) {
    const b = (await r.json()) as { detail?: { frozenSeq?: number } };
    if (typeof b.detail?.frozenSeq === 'number') r = await post(b.detail.frozenSeq);
  }
  const id = (await ok<{ docId: string }>(r, `확정 신청 ${name}`)).docId;
  const da = await api(baseURL, 'tda');
  const d = await docOf(da, id);
  const st = await ok<{ step: string }>(await approveRaw(da, id, 'tda', d.rev), `${id} DA 승인`);
  expect(st.step, `${name} — DA 승인 뒤 최종 단계`).toBe('final');
  return id;
}

// 결재함 화면
async function openAppr(p: Page, qs = ''): Promise<void> {
  await p.goto(`/approvals${qs}`);
  await expect(p.locator('#rows')).toBeVisible();
  await p.waitForLoadState('networkidle');
  await expect(p.locator('#rows')).not.toHaveAttribute('aria-busy', 'true');
}
const pn = (p: Page) => p.getByRole('complementary', { name: '결재 문서' });
const toastWith = (p: Page, t: string) => p.locator('#toasts .toast').filter({ hasText: t }).first();
async function histRows(p: Page): Promise<string[][]> {
  await pn(p).getByRole('tab', { name: /처리 이력/ }).click();
  const rows = pn(p).locator('[role=tabpanel] tr');
  await expect(rows.first()).toBeVisible();
  return rows.evaluateAll((trs) => trs.map((tr) => [...tr.children].slice(1, 3).map((td) => (td.textContent ?? '').trim())));
}
const isApprove = (id: string) => (r: Response) => r.request().method() === 'POST' && new URL(r.url()).pathname === `/api/v1/approvals/${id}/approve`;
/** 화면에서 승인을 눌러 실제 요청의 응답을 받는다 */
async function approveInPanel(p: Page, id: string): Promise<Response> {
  await pn(p).locator('#btn-apr').click();
  const mo = p.locator('#mo-apr');
  await expect(mo).toBeVisible();
  const resP = p.waitForResponse(isApprove(id));
  await mo.getByRole('button', { name: '승인', exact: true }).click();
  return resP;
}
/** 실행 순간 거절 — 403 + 대리 거절 이유, 화면 알림(문구 판정은 ⑪ — 목업 883줄), 반환 = 알림 글 */
async function expectProxyDenied(p: Page, res: Response, id: string, reason: string): Promise<string> {
  const body = (await res.json()) as ErrBody;
  expect([res.status(), body.code, body.detail?.reason, body.detail?.step], `대리 실행 거절 — ${JSON.stringify(body)}`).toEqual([403, 'FORBIDDEN', reason, 'final']);
  const t = toastWith(p, `${id}의 `);
  await expect(t).toBeVisible();
  return (await t.innerText()).trim();
}

const S = { a: '', b: '', c: '', d: '', e: '', pastBadge: '', toast: '' };

test.beforeAll('준비 — 시스템 · town2 담당 옮김 · 최종 단계 모델 문서', async ({ baseURL }) => {
  test.setTimeout(420_000);
  await makeSystem(baseURL!, 'ERP', '통합ERP');
  await makeSystem(baseURL!, 'RQMS', '요구사항관리');
  // town2 담당 ERP → RQMS(넓히기 = 확인 요청 → town 확인). 그 뒤 town2는 자기 자격으로 통합ERP 문서를 처리할 수 없다
  const t2 = await setUser(baseURL!, 'town2', { roles: ['owner'], systems: ['RQMS'] });
  expect(t2.systems, '준비 — town2 담당 = RQMS').toEqual(['RQMS']);
  const envProblem = collabEnvProblem();
  expect(envProblem, envProblem ?? '').toBeNull();
  const collab = await startFixedCollab();
  try {
    S.a = await finalStepDoc(baseURL!, `S10 대리 승인 ${RUN}`);
    S.b = await finalStepDoc(baseURL!, `S10 대리 반려 ${RUN}`);
    S.c = await finalStepDoc(baseURL!, `S10 기간 지남 ${RUN}`);
    S.d = await finalStepDoc(baseURL!, `S10 자격 잃음 ${RUN}`);
    S.e = await finalStepDoc(baseURL!, `S10 재위임 ${RUN}`);
  } finally {
    await stopCollab(collab);
  }
});

test.describe('S-10 결재 위임 → 대리 승인 · 이력(town → town2)', () => {
  test('[S-10][R-08] ① 위임 전 — town2는 town 차례 문서를 대기함에서 못 보고 직접 승인하면 거절된다', async ({ baseURL }) => {
    const t2 = await api(baseURL!, 'town2');
    expect((await queueIds(t2)).filter((id) => [S.a, S.b].includes(id)), '위임 전 town2 대기함').toEqual([]);
    expect(await queueIds(await api(baseURL!, 'town')), '원 담당자 town 대기함').toEqual(expect.arrayContaining([S.a, S.b, S.c, S.d, S.e]));
    const own = await api(baseURL!, 'town');
    const pre = await snap(own, S.a);
    expect(pre.step).toBe('final');
    const r = await approveRaw(t2, S.a, 'town2', pre.rev);
    // F-1468: 차례가 아닌 사람에게 결재 문서는 없는 문서와 같다(존재 숨김) — 상태 · 오류 코드를 함께 단언
    const rb = (await r.json().catch(() => ({}))) as { code?: string };
    expect([r.status(), rb.code], `위임 전 직접 승인 거절 — ${JSON.stringify(rb)}`).toEqual([404, 'NOT_FOUND']);
    expect(await snap(own, S.a), '처리 안 됨 — 단계 · 개정 번호 · 이력').toEqual(pre);
  });

  test('[S-10][R-08] ② 마이페이지 › 결재 위임 — town이 town2에게 오늘 ~ +2일 위임(바로 적용 · 감사 · 대리인 알림)', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL!, 'town');
    await p.goto('/mypage');
    await p.waitForLoadState('networkidle');
    const to = p.getByLabel('대리인');
    await expect(to.locator('option')).toContainText([`${AGENT} · 기관 담당자`]);
    await to.selectOption('town2');
    await expect(p.getByLabel('시작일')).toHaveValue(kst());
    await p.getByLabel('종료일').fill(kst(2));
    await p.getByRole('button', { name: '위임 저장' }).click();
    await expect(toastWith(p, `${AGENT}님에게 ${kst()} ~ ${kst(2)} 결재를 위임했습니다 · 이력에 ‘대리’로 남습니다`)).toBeVisible();
    await expect(p.locator('#dg-state')).toHaveText(`위임 중 ${AGENT} · ${kst()} ~ ${kst(2)} 위임 종료`);
    await shot(p, 's10-town-deleg');
    const cur = await delegOf(await api(baseURL!, 'town'));
    expect(cur).toMatchObject({ to: 'town2', from: kst(), until: kst(2), state: 'active' });
    const acts = (await audit(baseURL!)).filter((e) => e.actor.id === 'town').map((e) => e.act);
    expect(acts, '감사 ‘결재 위임’').toContain('결재 위임');
    const notes = (await ok<{ items: Array<{ title: string }> }>(await (await api(baseURL!, 'town2')).get('/api/v1/notifications'), 'town2 알림')).items.map((n) => n.title);
    expect(notes, '대리인 알림').toContain(`결재 위임 — ${ORIG}`);
  });

  test('[S-10][R-08] ③ 대리 승인 — town2 대기함에 town 차례 문서, ‘기관 담당자로서’ 승인 → 완료 · 이력 ‘대리(원 담당자)’ · 감사', async ({ browser, baseURL }) => {
    expect((await queueIds(await api(baseURL!, 'town2'))).filter((id) => [S.a, S.b, S.c, S.d, S.e].includes(id)).sort(), '위임 뒤 town2 대기함').toEqual([S.a, S.b, S.c, S.d, S.e].sort());
    const p = await as(browser, baseURL!, 'town2');
    await openAppr(p, `?sel=${S.a}`);
    await expect(p.locator(`#rows tr[data-id="${S.a}"]`)).toBeVisible();
    const foot = pn(p).locator('.rp-foot');
    await expect(foot.getByText('기관 담당자로서', { exact: true })).toBeVisible();
    await expect(foot.getByRole('button', { name: '반려', exact: true })).toBeVisible();
    await expect(foot.locator('#btn-apr')).toBeEnabled();
    const res = await approveInPanel(p, S.a);
    expect(res.status(), await res.text()).toBe(200);
    await expect(p.locator('#mo-apr')).toBeHidden();
    const own = await api(baseURL!, 'town');
    await expect.poll(async () => (await docOf(own, S.a)).step).toBe('done');
    const h = (await docOf(own, S.a)).history.filter((x) => x.act === 'approve').at(-1);
    expect(h, '대리 승인 이력 — 처리자 town2 · 원 담당자 town').toMatchObject({ who: 'town2', forId: 'town', forName: ORIG });
    await openAppr(p, `?box=all&sel=${S.a}`);
    // 화면 이력 — 처리자 town2 한 줄, 끝에 ‘승인 (대리 — 원 담당자)’. 문구 전체(목업 905줄)는 ⑨에서 본다
    const mine = (await histRows(p)).filter((r) => r[0] === AGENT);
    expect(mine, '대리 승인 이력 한 줄').toHaveLength(1);
    expect(mine[0]![1].endsWith(` 승인 (대리 — ${ORIG})`), mine[0]![1]).toBe(true);
    await shot(p, 's10-town2-proxy-approved');
    // 감사 행 — 행위 · 문서 · 대리인(처리자) · 원 담당자(for) 모두(TP4207-03). 행위 이름 = `${STEP_ROLE.final} 승인`(목업 approvals.html 905줄 · app.js 49줄 STEP_ROLE.final ‘기관 담당자’,
    //   audit.html 55 ~ 56줄은 이력 act를 그대로 행으로 — 대리 꼬리 ‘(대리 — 원 담당자)’는 API에서 for로 따로 온다. F-1465 · main 2fd837f7 T-P4-207b)
    const ev = (await audit(baseURL!)).filter((e) => e.target.endsWith(`(${S.a})`) && e.actor.id === 'town2');
    expect(ev.map((e) => ({ act: e.act, actor: e.actor.id, for: e.for })), `대리 승인 감사 행(${S.a})`).toEqual([{ act: '기관 담당자 승인', actor: 'town2', for: 'town' }]);
  });

  test('[S-10][R-08] ④ 대리 반려 — 사유를 넣어 반려 → 반려됨 · 이력 ‘반려 (대리 — 원 담당자)’', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL!, 'town2');
    await openAppr(p, `?sel=${S.b}`);
    await pn(p).locator('.rp-foot').getByRole('button', { name: '반려', exact: true }).click();
    const rj = p.locator('#mo-reject');
    await expect(rj).toBeVisible();
    await rj.locator('textarea').first().fill('S-10 대리 반려 — 보완 필요');
    await rj.getByRole('button', { name: '반려', exact: true }).click();
    await expect(rj).toBeHidden();
    const own = await api(baseURL!, 'town');
    await expect.poll(async () => (await docOf(own, S.b)).step).toBe('rejected');
    expect((await docOf(own, S.b)).history.filter((x) => x.act === 'reject').at(-1)).toMatchObject({ who: 'town2', forId: 'town', forName: ORIG });
    await openAppr(p, `?box=all&sel=${S.b}`);
    const mine = (await histRows(p)).filter((r) => r[0] === AGENT);
    expect(mine, '대리 반려 이력 한 줄').toHaveLength(1);
    // 끝에 ‘반려 (대리 — 원 담당자)’. 문구 전체(목업 940줄 — 단계 이름 없음, F-1439)는 ⑨에서 본다
    expect(mine[0]![1].endsWith(`반려 (대리 — ${ORIG})`), mine[0]![1]).toBe(true);
    // 감사 행 — 행위 · 문서 · 대리인 · 원 담당자(for)(TP4207-03). 반려 행위 이름은 단계 접두 없이 ‘반려’(목업 approvals.html 940줄 · F-1439 — main c3db5707 T-P4-APL)
    const ev = (await audit(baseURL!)).filter((e) => e.target.endsWith(`(${S.b})`) && e.actor.id === 'town2');
    expect(ev.map((e) => ({ act: e.act, actor: e.actor.id, for: e.for })), `대리 반려 감사 행(${S.b})`).toEqual([{ act: '반려', actor: 'town2', for: 'town' }]);
  });

  test('[S-10][R-08] ⑤ 거부: 위임 기간 지남 — 화면을 연 뒤 위임 기간이 과거(오늘-3 ~ 오늘-1)로 바뀌면 대리 승인은 403 not_delegated · 문서 그대로 · 대기함에서 빠짐', async ({ browser, baseURL }) => {
    const own = await api(baseURL!, 'town');
    // 위임 중(②)일 때 town2가 문서를 연다 — 승인 버튼이 살아 있다
    const p = await as(browser, baseURL!, 'town2');
    await openAppr(p, `?sel=${S.c}`);
    await expect(pn(p).locator('#btn-apr')).toBeEnabled();
    // 원 담당자가 위임 기간을 과거로 다시 저장(API — 서버 저장은 날짜 순서만 본다, DB 시각 칸 UPDATE 없음)
    const set = await ok<{ current: Deleg | null }>(await own.put('/api/v1/me/delegation', { headers: actor('town'), data: { to: 'town2', from: kst(-3), until: kst(-1) } }), '과거 기간 위임');
    expect(set.current).toMatchObject({ to: 'town2', from: kst(-3), until: kst(-1) });
    const pre = await snap(own, S.c);
    const res = await approveInPanel(p, S.c);
    S.toast = await expectProxyDenied(p, res, S.c, 'not_delegated');
    expect(await snap(own, S.c), '처리 안 됨 — 단계 · 개정 번호 · 이력').toEqual(pre);
    expect(await queueIds(await api(baseURL!, 'town2')), '기간 지난 위임 — 대기함에 없음').not.toContain(S.c);
    // 화면 — town2 결재함에 이 문서 행이 없다 · 바로 열면 처리 버튼 없음
    await openAppr(p);
    await expect(p.locator(`#rows tr[data-id="${S.c}"]`)).toHaveCount(0);
    await openAppr(p, `?sel=${S.c}`);
    await expect(pn(p).locator('#btn-apr')).toHaveCount(0);
    await shot(p, 's10-town2-period-over');
    // 원 담당자 마이페이지 상태 줄 — 판정은 ⑨(직렬 흐름이 멈추지 않게 여기서는 읽기만)
    const o = await as(browser, baseURL!, 'town');
    await o.goto('/mypage');
    await o.waitForLoadState('networkidle');
    await expect(o.locator('#dg-state')).toContainText(`${AGENT} · ${kst(-3)} ~ ${kst(-1)}`);
    S.pastBadge = (await o.locator('#dg-state').innerText()).trim();
    await shot(o, 's10-town-deleg-past');
  });

  test('[S-10][R-08] ⑥ 거부: 자기 신청 대리 승인 — town2가 신청한 사전 문서는 town의 위임으로도 승인할 수 없다(403 own_request)', async ({ browser, baseURL }) => {
    // 다시 지금 기간 위임
    const own = await api(baseURL!, 'town');
    await ok(await own.put('/api/v1/me/delegation', { headers: actor('town'), data: { to: 'town2', from: kst(), until: kst(2) } }), '위임 다시');
    // town2가 사전 신청을 하려면 신청 역할(모델러)이 있어야 한다 — 더하기(낮은 역할)
    const u = await setUser(baseURL!, 'town2', { roles: ['owner', 'modeler'], systems: ['RQMS'] });
    expect(u.roles.sort()).toEqual(['modeler', 'owner']);
    const doc = await requestDict(baseURL!, `S10 자기 신청 ${RUN}`, [{ key: 'w', kind: 'word', op: 'add', name: `대리자기${RUN.slice(0, 2)}`, abbr: `SLF${RUN.slice(0, 3)}` }], 'da', 'town2');
    expect(doc.step, '자기 신청 문서 — 최종 단계').toBe('final');
    const t2 = await api(baseURL!, 'town2');
    expect(await queueIds(t2), '자기 신청 문서는 대기함에 없음').not.toContain(doc.id);
    expect(await queueIds(own), '원 담당자 town은 처리 가능').toContain(doc.id);
    const pre = await snap(own, doc.id);
    const r = await approveRaw(t2, doc.id, 'town2', pre.rev);
    const body = (await r.json()) as ErrBody;
    expect([r.status(), body.code, body.detail?.reason], `자기 신청 대리 승인 거절 — ${JSON.stringify(body)}`).toEqual([403, 'FORBIDDEN', 'own_request']);
    expect(await snap(own, doc.id), '처리 안 됨 — 단계 · 개정 번호 · 이력').toEqual(pre);
    // 화면 — 신청자로서만(승인 버튼 없음)
    const p = await as(browser, baseURL!, 'town2');
    await openAppr(p, `?box=mine&sel=${doc.id}`);
    await expect(pn(p).locator('.rp-foot').getByText('신청자로서', { exact: true })).toBeVisible();
    await expect(pn(p).locator('#btn-apr')).toHaveCount(0);
    await setUser(baseURL!, 'town2', { roles: ['owner'], systems: ['RQMS'] });
  });

  test('[S-10][R-08] ⑦ 거부: 재위임 — 대리인 town2가 다시 tda2에게 위임해도 tda2는 town 차례 문서를 처리할 수 없다', async ({ browser, baseURL }) => {
    // tda2에게 기관 담당자 역할(높은 역할 → town 확인) — town2의 대리인 후보가 되게
    // DA + 기관 담당자 = 위험한 겸임(rules riskyCombo) — 사유 필수(F-1496 · iam-users 조각 RiskyWhy)
    const u = await setUser(baseURL!, 'tda2', { roles: ['da', 'owner'], systems: ['RQMS'], riskyWhy: 'S-10 재위임 거부 시험 — 대리인 후보' });
    expect(u.roles.sort()).toEqual(['da', 'owner']);
    const t2 = await api(baseURL!, 'town2');
    const set = await ok<{ current: Deleg | null }>(await t2.put('/api/v1/me/delegation', { headers: actor('town2'), data: { to: 'tda2', from: kst(), until: kst(2) } }), 'town2 → tda2 위임');
    expect(set.current).toMatchObject({ to: 'tda2', state: 'active' });
    const x = await api(baseURL!, 'tda2');
    expect(await queueIds(x), '재위임 받은 tda2 대기함에 town 차례 문서 없음').not.toContain(S.e);
    expect(await queueIds(t2), 'town2(직접 대리인)는 그대로 처리 가능').toContain(S.e);
    const own = await api(baseURL!, 'town');
    const pre = await snap(own, S.e);
    const r = await approveRaw(x, S.e, 'tda2', pre.rev);
    const body = (await r.json()) as ErrBody;
    // tda2에게 위임한 town2 자신도 자기 자격으로는 이 단계를 못 한다 — 서버는 존재 숨김(404) 또는 403 대리 거절
    expect([r.status(), body.code, body.detail?.reason], `재위임 거절 — ${JSON.stringify(body)}`).toEqual([403, 'FORBIDDEN', 'orig_cannot']);
    expect(await snap(own, S.e), '처리 안 됨 — 단계 · 개정 번호 · 이력').toEqual(pre);
    // 화면(TP4207-01) — 재위임은 아무것도 주지 않는다: tda2(담당 RQMS)는 통합ERP 진행 문서의 결재선이 아니다(목업 app.js 1687 ~ 1688줄 onLine · canUserSeeDoc).
    //   대기함 · 전체에 행 없음 · 바로 열면 ‘문서를 찾을 수 없습니다’(approvals.html 696줄) — 승인 · 반려 버튼 없음
    const p = await as(browser, baseURL!, 'tda2');
    await openAppr(p);
    await expect(p.locator(`#rows tr[data-id="${S.e}"]`)).toHaveCount(0);
    await openAppr(p, `?box=all&sel=${S.e}`);
    await expect(p.locator(`#rows tr[data-id="${S.e}"]`)).toHaveCount(0);
    await expect(pn(p).getByRole('heading', { name: '문서를 찾을 수 없습니다' })).toBeVisible();
    await expect(pn(p)).toContainText(`${S.e} 결재 문서가 없거나 볼 수 없습니다`);
    await expect(pn(p).locator('#btn-apr')).toHaveCount(0);
    await expect(pn(p).getByRole('button', { name: '반려', exact: true })).toHaveCount(0);
    await shot(p, 's10-tda2-redeleg');
    expect(await snap(own, S.e), '화면을 열어도 그대로').toEqual(pre);
    await endDeleg(baseURL!, 'town2');
  });

  test('[S-10][R-08] ⑧ 거부: 대리인 자격 잃음 — 화면을 연 뒤 town2 조회 범위가 담당(RQMS)만으로 바뀌면 403 agent_role · 역할을 잃으면 대기함에서 빠진다', async ({ browser, baseURL }) => {
    const own = await api(baseURL!, 'town');
    expect(await delegOf(own)).toMatchObject({ to: 'town2', state: 'active' });
    expect(await queueIds(await api(baseURL!, 'town2')), '자격 잃기 전 — 대기함에 있음').toContain(S.d);
    const pre = await snap(own, S.d);
    // 담당 변경 — 조회 범위를 담당 시스템만으로(줄이기, 바로 적용 · 세션 회수): 대리인 조회 범위가 원 담당자 담당(통합ERP)을 못 덮는다(delegAgentFits)
    const u = await setUser(baseURL!, 'town2', { roles: ['owner'], systems: ['RQMS'], viewScope: 'sys', viewWhy: 'S-10 대리인 자격 잃음' });
    expect(u.viewScope).toBe('sys');
    const t2 = await api(baseURL!, 'town2');
    expect(await queueIds(t2), '담당 변경 뒤 대기함에서 빠짐').not.toContain(S.d);
    const r = await approveRaw(t2, S.d, 'town2', pre.rev);
    const body = (await r.json()) as ErrBody;
    // 위임은 아직 열려 있고 원 담당자는 이 문서를 볼 수 있다 → 존재 숨김이 아니라 403 + 대리 거절 이유(서버 approvals.service ③ · rules proxyDeny)
    expect([r.status(), body.code, body.detail?.reason], `담당 변경 거절 — ${JSON.stringify(body)}`).toEqual([403, 'FORBIDDEN', 'agent_role']);
    // 거부 직후(역할 회수 전) 비교 — 단계 · 개정 번호 · 이력 길이 · 마지막 이력 행 그대로(TP4207-R01)
    expect(await snap(own, S.d), '담당 변경 거절 직후 처리 안 됨 — 단계 · 개정 번호 · 이력').toEqual(pre);
    const p = await as(browser, baseURL!, 'town2');
    await openAppr(p);
    await expect(p.locator(`#rows tr[data-id="${S.d}"]`)).toHaveCount(0);
    await openAppr(p, `?sel=${S.d}`);
    await expect(pn(p).locator('#btn-apr')).toHaveCount(0);
    await shot(p, 's10-town2-agent-lost');
    // 역할 잃음 — 기관 담당자 역할을 뺀다(줄이기): 대기함에서 빠지고 API도 거절(결재 역할이 없어 agent_role)
    await setUser(baseURL!, 'town2', { roles: ['modeler'], systems: ['RQMS'], viewScope: null, viewWhy: null });
    const t3 = await api(baseURL!, 'town2');
    // 대기함 조회 오류는 실패로 둔다(빈 목록으로 바꾸지 않음 — TP4207-02)
    expect(await queueIds(t3), '역할 잃은 town2 대기함').not.toContain(S.d);
    const r2 = await approveRaw(t3, S.d, 'town2', pre.rev);
    const b2 = (await r2.json()) as ErrBody;
    // 결재 권한이 하나도 없으니 가드가 먼저 막는다 — 403 · 필요한 권한 목록(appr.final 포함)
    expect([r2.status(), b2.code, b2.detail?.perm?.includes('appr.final')], `역할 잃음 거절 — ${JSON.stringify(b2)}`).toEqual([403, 'FORBIDDEN', true]);
    expect(await snap(own, S.d), '처리 안 됨 — 단계 · 개정 번호 · 이력').toEqual(pre);
    // 화면(TP4207-01) — 결재 역할이 없는 town2는 진행 중 문서의 결재선이 아니다(목업 app.js 1687 ~ 1688줄 onLine · canUserSeeDoc):
    //   대기함에 행 없음 · 바로 열면 ‘문서를 찾을 수 없습니다’(approvals.html 696줄) — 승인 버튼 없음
    const q = await as(browser, baseURL!, 'town2');
    await openAppr(q);
    await expect(q.locator(`#rows tr[data-id="${S.d}"]`)).toHaveCount(0);
    await openAppr(q, `?box=all&sel=${S.d}`);
    await expect(pn(q).getByRole('heading', { name: '문서를 찾을 수 없습니다' })).toBeVisible();
    await expect(pn(q)).toContainText(`${S.d} 결재 문서가 없거나 볼 수 없습니다`);
    await expect(pn(q).locator('#btn-apr')).toHaveCount(0);
    await shot(q, 's10-town2-role-lost');
    expect(await snap(own, S.d), '화면을 열어도 그대로').toEqual(pre);
  });

  // 화면 문구 · 표시는 흐름과 따로 마지막에 한 번에 본다(직렬 흐름이 문구 차이로 멈추지 않게 — 단언은 목업 글자 그대로, 약하게 바꾸지 않음).
  // 셋 다 soft — 하나가 틀려도 나머지를 판정한다.
  test('[S-10][R-08] ⑨ 화면 문구 — 이력(목업 905 · 940줄) · 기간 지난 위임 표시(302줄) · 실행 순간 거절 알림(883줄)', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL!, 'town');
    const seen: string[] = [];
    for (const id of [S.a, S.b]) {
      await openAppr(p, `?box=all&sel=${id}`);
      seen.push(...(await histRows(p)).filter((r) => r[0] === AGENT).map((r) => r[1]!));
    }
    // STEP_ROLE.final = ‘기관 담당자’(app.js 49줄) — 승인은 `${stepRole} 승인 (대리 — …)`, 반려는 단계 이름 없이 ‘반려 (대리 — …)’(F-1439)
    expect.soft(seen[0], '대리 승인 이력(목업 905줄)').toBe(`기관 담당자 승인 (대리 — ${ORIG})`);
    expect.soft(seen[1], '대리 반려 이력(목업 940줄 · F-1439)').toBe(`반려 (대리 — ${ORIG})`);
    // ⑤ 기간이 지난 위임 — 목업 302줄: delegActive(오늘이 기간 안)일 때만 ‘위임 중’
    expect.soft(S.pastBadge, '⑤에서 읽은 상태 줄').not.toBe('');
    expect.soft(S.pastBadge.startsWith('위임 중'), `기간 지난 위임 상태 줄(목업 302줄): ${S.pastBadge}`).toBe(false);
    // ⑤ 실행 순간 거절 알림 — 목업 883줄 `지금 역할(${역할})로는 ${ID}의 ${stepRole} 단계를 처리할 수 없습니다`
    expect.soft(S.toast, '실행 순간 거절 알림(목업 883줄)').toContain(`지금 역할(기관 담당자)로는 ${S.c}의 기관 담당자 단계를 처리할 수 없습니다`);
  });
});
