// T-P4-G6S5 — 관리 변경 확인(R2 RBAC) N-02 · N-05 E2E(P4 G6 1회차 수정 ⑤ — 시험 없음이던 행).
// 기대 근거: docs/ux/review/claude-r2rbac-agree.md 133 ~ 147줄
//   N-02 확인한 사람이 바꾼 사람과 같은 사람이 될 수 없게 — Admin과 기관 담당자를 겸한 사람이 바꾸면 다른 기관 담당자가 확인, 다른 기관 담당자가 없으면
//        저장 단계에서 ‘확인할 기관 담당자가 없습니다’를 먼저 알리고 저장하지 않음.
//   N-05 확인 대기 중인 역할이 결재 판정에 들어가지 않게 — 대기 역할은 canUser · approversFor · lineGaps에서 없는 것으로 친다.
// - 실제 API · 화면. 자료는 API로만(DB 직접 쓰기 없음). 파일 시작에 DB를 시드 TEMPLATE으로 되돌리고(resetScenarioBeforeAll),
//   이 파일이 중지한 기관 담당자는 종료 정리의 시드 복원이 되돌린다(뒤 시험이 기관 담당자 상태에 기대지 않게).
import { randomUUID } from 'node:crypto';
import { expect, type APIRequestContext, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { apiLogin, makeSystem, ok, pageAs, requestDict } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial', timeout: 180_000 });

resetScenarioBeforeAll();

const RUN = randomUUID().slice(0, 4).toUpperCase().replace(/[^A-Z]/g, 'Q');
const key = () => ({ 'idempotency-key': randomUUID() });
const ctxs: APIRequestContext[] = [];
/** 시험 안에서 연 컨텍스트 — 만든 직후 등록하고 그 시험이 끝나면 닫는다(G6 P6 붕괴: 파일 끝까지 쌓이면 렌더러 · 작업 프로세스가 죽는다. 로그인 실패 때도 닫힘) */
const testCtxs: BrowserContext[] = [];
test.afterEach('시험에서 연 컨텍스트 닫기', async () => {
  for (const c of testCtxs.splice(0)) await c.close().catch(() => undefined);
});

async function api(baseURL: string, id: string): Promise<APIRequestContext> {
  const c = await apiLogin(baseURL, id);
  ctxs.push(c);
  return c;
}
async function page(browser: Browser, baseURL: string, id: string): Promise<Page> {
  return pageAs(browser, baseURL, id, (c) => void testCtxs.push(c));
}
type Req = { id: string; rev: number; status: string; requester: string };
type User = { id: string; roles: string[]; pendingRoles?: string[]; systems: string[]; status: string };
async function patchUser(who: APIRequestContext, id: string, data: Record<string, unknown>): Promise<{ adminRequest: Req | null }> {
  return ok(await who.patch(`/api/v1/users/${id}`, { headers: key(), data }), `${id} 수정`);
}
const getUser = async (who: APIRequestContext, id: string) => ok<User>(await who.get(`/api/v1/users/${id}`), `${id} 읽기`);
async function confirm(who: APIRequestContext, id: string) {
  const r = await ok<Req>(await who.get(`/api/v1/admin-requests/${id}`), '확인 요청 읽기');
  return who.post(`/api/v1/admin-requests/${id}/confirm`, { headers: { 'if-match': String(r.rev) } });
}
async function openHome(p: Page): Promise<void> {
  await p.goto('/');
  await expect(p.getByRole('heading', { level: 1, name: '홈' })).toBeVisible();
  await p.waitForLoadState('networkidle');
  await expect(p.locator('#home [aria-busy="true"]')).toHaveCount(0);
}
/** 이 계정이 볼 수 있는 관리 변경 요청 전부(확인함 status=all + 내가 낸 · 나를 대상으로 한 요청) — 저장하지 않은 변경이 요청을 만들지 않았는지 비교 */
async function reqIds(who: APIRequestContext): Promise<{ all: string[]; mine: string[] }> {
  const all = await ok<{ items: Array<{ id: string }>; nextCursor: string | null }>(await who.get('/api/v1/admin-requests?status=all&limit=100'), '확인 요청 목록');
  expect(all.nextCursor, '한 쪽에 다 들어와야 비교가 된다').toBeNull();
  const mine = await ok<{ items: Array<{ id: string }> }>(await who.get('/api/v1/me/admin-requests'), '내 관리 변경 요청');
  return { all: all.items.map((x) => x.id).sort(), mine: mine.items.map((x) => x.id).sort() };
}
const gapRow = (p: Page) => p.locator('#home table.todo tbody tr').filter({ has: p.locator('td:first-child', { hasText: '결재 공백 — 처리할 사람이 없는 시스템' }) });

test.afterAll(async () => {
  // 이 파일이 중지한 기관 담당자(town) · 겸임 역할 · 담당은 종료 정리(resetScenarioBeforeAll)의 시드 복원이 되돌리고 지문을 검사한다
  // (F-1510 — 시드 복원 뒤에 도는 재개 요청은 중복이라 두지 않는다)
  for (const c of ctxs.splice(0)) await c.dispose().catch(() => undefined);
});

let town2: APIRequestContext;
let pendingReq = '';
const GAP = `G${RUN}`;

test('[N-02] Admin + 기관 담당자 겸임이 바꾼 역할은 자기가 확인할 수 없다(403 ‘내가 신청한 변경은 확인할 수 없습니다’) — 대기 그대로, 다른 기관 담당자만 확인', async ({ baseURL }) => {
  const adm = await api(baseURL!, 'tadm');
  const own = await api(baseURL!, 'town');
  // 준비: town2를 Admin + 기관 담당자 겸임(담당 전체 — 새 시스템의 최종 승인자도 되어 결재 공백의 원인이 DA 하나뿐이게)으로(높은 역할 — town 확인)
  // Admin + 기관 담당자 = 위험한 겸임(rules riskyCombo) — 사유 필수(F-1496 · iam-users 조각 RiskyWhy)
  const g = await patchUser(adm, 'town2', { roles: ['owner', 'admin'], systems: ['전체'], riskyWhy: 'N-02 결재 공백 시험 — 겸임 확인자' });
  expect(g.adminRequest, 'Admin 부여는 기관 담당자 확인').not.toBeNull();
  const c0 = await confirm(own, g.adminRequest!.id);
  expect(c0.status(), await c0.text()).toBe(200);
  expect((await getUser(adm, 'town2')).roles.sort()).toEqual(['admin', 'owner']);

  // 결재 공백 시스템(DA 없음) — N-05에서 대기 DA가 공백을 메우지 않는지 본다
  await makeSystem(baseURL!, GAP, `확인공백${RUN}`);
  await ok(await adm.post(`/api/v1/systems/${GAP}/areas`, { headers: key(), data: { name: `확인영역${RUN}` } }), '영역');

  // 겸임(town2)이 tmodin에게 DA(공백 시스템 담당 포함)를 준다 → 확인 대기, 신청자 = town2
  town2 = await api(baseURL!, 'town2');
  const r = await patchUser(town2, 'tmodin', { roles: ['modeler', 'da'], systems: ['ERP', GAP] });
  expect(r.adminRequest, 'DA 부여는 확인 대기').not.toBeNull();
  pendingReq = r.adminRequest!.id;
  expect((await ok<Req>(await town2.get(`/api/v1/admin-requests/${pendingReq}`), '요청 읽기')).requester, '신청자 = 겸임 본인').toBe('town2');

  // 신청한 겸임 본인은 기관 담당자여도 확인할 수 없다
  const self = await confirm(town2, pendingReq);
  expect(self.status(), await self.text()).toBe(403);
  const body = (await self.json()) as { code: string; message: string; detail?: { reason?: string } };
  expect(body).toMatchObject({ code: 'FORBIDDEN', message: '내가 신청한 변경은 확인할 수 없습니다', detail: { reason: 'self_request' } });
  const after = await ok<Req>(await town2.get(`/api/v1/admin-requests/${pendingReq}`), '요청 다시 읽기');
  expect(after.status, '거부 뒤에도 확인 대기 그대로').toBe('wait');
  const u = await getUser(adm, 'tmodin');
  expect(u.roles).toEqual(['modeler']);
  expect(u.pendingRoles).toEqual(['da']);
});

test('[N-05] 확인 대기 중인 DA는 결재 판정에 들어가지 않는다 — 결재 403 · 결재 공백 그대로, 다른 기관 담당자가 확인한 뒤에야 결재 · 공백 해소', async ({ browser, baseURL }) => {
  expect(pendingReq, '앞 시험(N-02)이 만든 확인 대기 요청').not.toBe('');
  // DA 단계 사전 신청(신청자 tmod)
  const doc = await requestDict(baseURL!, `확인대기 결재 ${RUN}`, [{ key: 'k1', kind: 'word', op: 'add', name: `확인대기${RUN}`, abbr: `NW${RUN}` }], 'none');
  const mi = await api(baseURL!, 'tmodin');
  const da = await api(baseURL!, 'tda');
  const rev = async () => (await ok<{ rev: number }>(await da.get(`/api/v1/approvals/${doc.id}`), '문서')).rev;
  // approversFor — 지금 단계(DA)를 처리할 수 있는 사람 수(stepApprovers). 대기 DA(tmodin)는 세지 않는다 → 확인 뒤에야 1 늘어난다
  const approvers = async () => (await ok<{ step: string; stepApprovers: number | null }>(await da.get(`/api/v1/approvals/${doc.id}`), '문서 결재자 수'));
  const a0 = await approvers();
  expect(a0.step, '사전 신청은 DA 단계에서 시작').toBe('da');
  expect(typeof a0.stepApprovers, '검토 단계라 결재자 수가 있다').toBe('number');

  // canUser — 대기 DA는 없는 역할: 승인 권한(appr.da)이 없다고 403, 결재 대기함에도 없음
  const deny = await mi.post(`/api/v1/approvals/${doc.id}/approve`, { headers: { 'if-match': String(await rev()) }, data: { why: 'N-05 대기 DA' } });
  expect(deny.status(), await deny.text()).toBe(403);
  expect(((await deny.json()) as { code: string; detail?: { perm?: string[] } })).toMatchObject({ code: 'FORBIDDEN', detail: { perm: expect.arrayContaining(['appr.da']) } });
  const q0 = await ok<{ items: Array<{ id: string }> }>(await mi.get('/api/v1/approvals?box=queue&limit=100'), '대기 DA의 결재 대기함');
  expect(q0.items.map((x) => x.id)).not.toContain(doc.id);
  // lineGaps — 대기 DA는 공백 시스템을 메우지 않는다(Admin 홈 ‘결재 공백’에 그대로)
  const pa = await page(browser, baseURL!, 'tadm');
  await openHome(pa);
  await expect(gapRow(pa).locator('td').nth(3)).toContainText(`확인공백${RUN}`);

  // 다른 기관 담당자(town)가 확인 → 역할 적용
  const own = await api(baseURL!, 'town');
  const c = await confirm(own, pendingReq);
  expect(c.status(), await c.text()).toBe(200);
  expect((await getUser(await api(baseURL!, 'tadm'), 'tmodin')).roles.sort()).toEqual(['da', 'modeler']);
  // approversFor — 확인된 DA가 이제 결재자 수에 든다(대기 중에 이미 셌다면 늘지 않는다 — 회귀 검출)
  const a1 = await approvers();
  expect(a1.step).toBe('da');
  expect(a1.stepApprovers, '확인 전 결재자 수 + tmodin 1명').toBe(a0.stepApprovers! + 1);
  // 이제 결재 판정에 들어간다 — 승인 · 공백 해소
  const mi2 = await api(baseURL!, 'tmodin');
  const q1 = await ok<{ items: Array<{ id: string }> }>(await mi2.get('/api/v1/approvals?box=queue&limit=100'), '확인 뒤 결재 대기함');
  expect(q1.items.map((x) => x.id)).toContain(doc.id);
  const approve = await mi2.post(`/api/v1/approvals/${doc.id}/approve`, { headers: { 'if-match': String(await rev()) }, data: { why: 'N-05 확인 뒤 DA' } });
  expect(approve.status(), await approve.text()).toBe(200);
  await openHome(pa);
  // 공백 해소 = ‘결재 공백’ 줄에서 이 시스템이 빠진다. 시스템 이름은 업무 영역 표(시스템 열)에는 그대로 남는다(목업 home.html 업무 영역) —
  // #home 전체가 아니라 그 줄만 본다(F-1535)
  await expect(gapRow(pa).filter({ hasText: `확인공백${RUN}` })).toHaveCount(0);
});

test('[N-02] 겸임이 바꿀 때 다른 기관 담당자가 없으면 — 저장 단계에서 ‘확인할 기관 담당자가 없습니다’ · 저장하지 않음(API 409 no_confirmer)', async ({ browser, baseURL }) => {
  const adm = await api(baseURL!, 'tadm');
  // 다른 기관 담당자(town)를 중지 — 남은 기관 담당자는 신청자 자신(town2)뿐
  const st = await adm.post('/api/v1/users/town/stop', { headers: key(), data: { why: 'G6S5 N-02 시험' } });
  expect(st.status(), await st.text()).toBe(200);

  // 화면: 겸임(town2)이 tbiz에게 DA를 주려 저장 → 먼저 알리고 저장하지 않음
  const p = await page(browser, baseURL!, 'town2');
  await p.goto('/settings?user=tbiz');
  await expect(p.locator('#pn-acct h2')).toHaveText('시험 업무 담당자');
  await p.waitForLoadState('networkidle');
  const before = await reqIds(town2);
  // 저장 단계에서 먼저 알리고 저장하지 않는다 — 계정 수정(PATCH /users/…)을 아예 보내지 않는다(목업 settings.html 684줄: 확인할 사람이 없으면 return)
  const sent: string[] = [];
  p.on('request', (q) => {
    const path = new URL(q.url()).pathname;
    if (q.method() !== 'GET' && (path.startsWith('/api/v1/users') || path.startsWith('/api/v1/admin-requests'))) sent.push(`${q.method()} ${path}`);
  });
  await p.locator('#pn-acct input[data-role="da"]').check();
  await p.getByRole('button', { name: '시험 업무 담당자 저장' }).click();
  await expect(p.locator('#uf-noconf')).toContainText('확인할 기관 담당자가 없습니다');
  await expect(p.locator('#uf-preview')).toHaveCount(0);
  await p.waitForLoadState('networkidle');
  expect(sent, '저장 클릭이 계정 수정 · 요청을 보내지 않음').toEqual([]);
  expect(await reqIds(town2), '화면 저장 뒤 요청 목록 그대로').toEqual(before);
  // API로 바로 보내도 요청을 만들지 않는다
  const r = await town2.patch('/api/v1/users/tbiz', { headers: key(), data: { roles: ['biz', 'da'] } });
  expect(r.status(), await r.text()).toBe(409);
  expect(((await r.json()) as { detail?: { reason?: string } }).detail?.reason).toBe('no_confirmer');
  const u = await getUser(adm, 'tbiz');
  expect(u.roles).toEqual(['biz']);
  expect(u.pendingRoles ?? []).toEqual([]);
  expect(await reqIds(town2), '409 뒤에도 대기 요청이 생기지 않음(직접 호출 전후 목록 같음)').toEqual(before);
});
