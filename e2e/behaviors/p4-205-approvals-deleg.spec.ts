// T-P4-205 — 결재함 대리 · 감리 E2E(BH-approvals-001 · 033 · 041 · 089 · 091 · 111 · 124).
// 기대 근거(목업 = 사양): docs/ux/mockups/approvals.html 204(hasQueue — 위임받은 대리인도 대기함) · 696(볼 수 없는 문서 = ‘문서를 찾을 수 없습니다’) ·
//   709(‘DA로서’ + 반려 · 승인 + KBD 단축키 안내) · 883(실행 순간 거절 ‘지금 역할(…)로는 ID의 (역할) 단계를 처리할 수 없습니다’) ·
//   905 · 940(이력 ‘DA 승인 (대리 — 원 담당자)’ · ‘반려 (대리 — 원 담당자)’), docs/impl/trace/behaviors/approvals.json 행 문장.
// - 실제 브라우저 · 실제 API. 위임 · 신청 · 결재는 API로만 만든다(DB 직접 쓰기 없음). 파일 시작 · 끝에 DB를 시드 TEMPLATE으로 되돌린다(resetScenarioBeforeAll).
// - 대리가 실제로 일어나는 문서 = 담당 시스템이 정해진 모델 확정 문서(사전 문서는 기관 전체라 DA 누구나 직접 처리 — PERMS appr.da 비고).
//   tda(DA · 통합ERP 담당)가 tda2(DA · RQMS 담당, 내부 — 조회 범위 기관 전체)에게 위임 → tda2는 위임으로만 ERP 모델 문서를 처리한다.
// - 기대와 구현이 다르면 시험을 실패로 둔다(skip · fixme 없음 — D-094 §6).
import { randomUUID } from 'node:crypto';
import { expect, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { apiLogin, makeSystem, ok, pageAs, requestDict } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { stopCollab } from '../scenarios/collab-server';
import { collabEnvProblem, startFixedCollab } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1600, height: 1000 } });
// 시험마다 자기 문서 · 위임을 스스로 준비한다(F-1440 — 직렬 모드 · 시험 사이 공유 자료 없음: 앞 시험이 실패해도 뒤 시험이 따로 판정된다)
test.describe.configure({ timeout: 180_000 });

resetScenarioBeforeAll();
// 시드에는 시스템이 없다 — tda · tmod의 담당 시스템(ERP)을 API로 만든다(파일 준비 — DB 복원 뒤. 이미 있으면 그대로)
test.beforeAll('준비 — 담당 시스템 ERP', async ({ baseURL }) => {
  const adm = await api(baseURL!, 'tadm');
  if ((await adm.get('/api/v1/systems/ERP')).status() !== 200) await makeSystem(baseURL!, 'ERP', '통합ERP');
});

const RUN = randomUUID().slice(0, 6).toUpperCase();
const actor = (id: string) => ({ 'X-NeoDB-Actor': id });
/** 서버 날짜(KST) — 위임 기간 */
const todayKst = (): string => new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);

const ctxs = new Map<string, APIRequestContext>();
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
  if (!ctxs.has(id)) ctxs.set(id, await apiLogin(baseURL, id));
  return ctxs.get(id)!;
}
async function page(browser: Browser, baseURL: string, id: string): Promise<Page> {
  const p = await pageAs(browser, baseURL, id);
  track(p);
  return p;
}
test.afterAll(async () => {
  for (const p of pages.splice(0)) await p.context().close().catch(() => undefined);
  for (const c of ctxs.values()) await c.dispose().catch(() => undefined);
  ctxs.clear();
});

type Ver = { ver: number; rev: number; state: string };
/** 시스템(sys)에 빈 영역을 만들고(tadm) 작업 버전을 확정 신청(by) — 반환 = DA 단계 모델 문서 id */
async function modelDoc(baseURL: string, name: string, sys = 'ERP', by = 'tmod'): Promise<string> {
  const adm = await api(baseURL, 'tadm');
  const ar = await ok<{ id: string }>(await adm.post(`/api/v1/systems/${sys}/areas`, { headers: { ...actor('tadm'), 'Idempotency-Key': randomUUID() }, data: { name } }), `영역 ${name}`);
  const mod = await api(baseURL, by);
  const post = async (seq: number) => {
    const v = (await ok<{ items: Ver[] }>(await mod.get(`/api/v1/areas/${ar.id}/versions`), '버전 목록')).items.find((x) => x.state === 'edit');
    if (!v) throw new Error(`작업 버전 없음: ${ar.id}`);
    return mod.post(`/api/v1/areas/${ar.id}/versions/${v.ver}/submit`, { headers: { ...actor(by), 'Idempotency-Key': randomUUID() }, data: { expectedRev: v.rev, expectedSeq: seq, title: name, why: `T-P4-205 ${name}` } });
  };
  let r = await post(0);
  if (r.status() === 409) {
    const b = (await r.json()) as { detail?: { frozenSeq?: number } };
    if (typeof b.detail?.frozenSeq === 'number') r = await post(b.detail.frozenSeq);
  }
  return (await ok<{ docId: string }>(r, `확정 신청 ${name}`)).docId;
}
const erpModelDoc = (baseURL: string, name: string) => modelDoc(baseURL, name);
/** 지금 rev로 승인(API) — 반환 = 승인 뒤 단계 */
async function approveApi(c: APIRequestContext, id: string, who: string): Promise<string> {
  const d = await docOf(c, id);
  return (await ok<{ step: string }>(await c.post(`/api/v1/approvals/${id}/approve`, { headers: { ...actor(who), 'If-Match': String(d.rev) }, data: {} }), `${id} 승인(${who})`)).step;
}
/** 관리 변경 확인 요청을 기관 담당자(town)가 확인 — 대기 요청 응답에는 rev가 없어 상세로 읽는다 */
async function confirmAr(baseURL: string, id: string, what: string): Promise<void> {
  const own = await api(baseURL, 'town');
  const x = await ok<{ id: string; rev: number }>(await own.get(`/api/v1/admin-requests/${id}`), `${what} 요청`);
  await ok(await own.post(`/api/v1/admin-requests/${x.id}/confirm`, { headers: { 'If-Match': String(x.rev) } }), what);
}
type ErrBody = { code?: string; message?: string; detail?: { reason?: string; step?: string } };
async function queueIds(c: APIRequestContext): Promise<string[]> {
  return (await ok<{ items: Array<{ id: string }> }>(await c.get('/api/v1/approvals?box=queue&limit=200'), '대기함')).items.map((x) => x.id);
}
async function docOf(c: APIRequestContext, id: string): Promise<{ step: string; rev: number; myTurn?: boolean; history: Array<{ act: string; who: string; forId: string | null; forName?: string | null }> }> {
  return ok(await c.get(`/api/v1/approvals/${id}`), `문서 ${id}`);
}

async function openAppr(p: Page, qs = ''): Promise<void> {
  await p.goto(`/approvals${qs}`);
  await expect(p.locator('#rows')).toBeVisible();
  await p.waitForLoadState('networkidle');
  await expect(p.locator('#rows')).not.toHaveAttribute('aria-busy', 'true');
}
const pn = (p: Page) => p.getByRole('complementary', { name: '결재 문서' });
const pressedBox = (p: Page) => p.locator('#boxes button[aria-pressed=true]');
const toastWith = (p: Page, t: string) => p.locator('#toasts .toast').filter({ hasText: t }).first();
async function histRows(p: Page): Promise<string[][]> {
  await pn(p).getByRole('tab', { name: /처리 이력/ }).click();
  const rows = pn(p).locator('[role=tabpanel] tr');
  await expect(rows.first()).toBeVisible();
  return rows.evaluateAll((trs) => trs.map((tr) => [...tr.children].slice(1, 3).map((td) => (td.textContent ?? '').trim())));
}

/** 이 시험이 쓸 ERP 모델 문서(DA 단계 — 원 담당자 tda 차례). 확정 신청은 collab에서 제출 사본을 받는다 — 신청하는 동안만 고정 collab을 띄운다 */
async function erpDocs(baseURL: string, names: string[]): Promise<string[]> {
  const envProblem = collabEnvProblem();
  expect(envProblem, envProblem ?? '').toBeNull();
  const collab = await startFixedCollab();
  try {
    const out: string[] = [];
    for (const n of names) out.push(await erpModelDoc(baseURL, `${n} ${RUN}`));
    return out;
  } finally {
    await stopCollab(collab);
  }
}
type Deleg = { id: string; rev: number; to: string; state: string };
/** tda → tda2 위임(오늘 하루)이 켜져 있게 — 이미 켜져 있으면 그대로, 없으면 API로 만든다. 반환 = 지금 위임 */
async function ensureDeleg(baseURL: string): Promise<Deleg> {
  const da = await api(baseURL, 'tda');
  const cur = (await ok<{ current: Deleg | null }>(await da.get('/api/v1/me/delegation'), '위임 상태')).current;
  if (cur && cur.to === 'tda2' && cur.state === 'active') return cur;
  const set = await ok<{ current: Deleg | null }>(await da.put('/api/v1/me/delegation', { headers: actor('tda'), data: { to: 'tda2', from: todayKst(), until: todayKst() } }), '위임');
  expect(set.current).toMatchObject({ to: 'tda2', state: 'active' });
  return set.current!;
}
/** tda의 위임이 있으면 끝낸다(위임 전 상태에서 시작하는 시험의 준비) */
async function endDeleg(baseURL: string): Promise<void> {
  const da = await api(baseURL, 'tda');
  const cur = (await ok<{ current: Deleg | null }>(await da.get('/api/v1/me/delegation'), '위임 상태')).current;
  if (cur) await ok(await da.post(`/api/v1/me/delegation/end?delegationId=${encodeURIComponent(cur.id)}`, { headers: { ...actor('tda'), 'If-Match': String(cur.rev) } }), '앞 위임 끝내기');
}

test.describe('결재함 대리 · 감리(T-P4-205)', () => {
  test('[BH-approvals-033][BH-approvals-001][R-08] 위임 기간 중 원 담당자 차례 문서가 대리인 대기함에 뜨고, 대리인은 대기함이 기본 · 첫 문서 자동 선택 — 결재 역할 없는 사람은 내 신청', async ({ browser, baseURL }) => {
    // 위임 전 상태에서 시작 — 이 시험의 문서 셋(원 담당자 tda 차례)
    await endDeleg(baseURL!);
    const S = { x: '', y: '', z: '' };
    [S.x, S.y, S.z] = await erpDocs(baseURL!, ['P205 대리 대기 1', 'P205 대리 대기 2', 'P205 대리 대기 3']);
    const da2 = await api(baseURL!, 'tda2');
    // 위임 전: RQMS 담당 DA는 ERP 모델 문서를 처리할 수 없다(대기함에 없음)
    const before = await queueIds(da2);
    expect(before.filter((id) => [S.x, S.y, S.z].includes(id)), '위임 전 tda2 대기함').toEqual([]);
    // 대리인 후보 — 같은 결재 역할 · 내부 · 임시 비밀번호 아님(tdatmp는 후보가 아니다)
    const da = await api(baseURL!, 'tda');
    const st = await ok<{ canDelegate: boolean; candidates: Array<{ id: string }> }>(await da.get('/api/v1/me/delegation'), '위임 상태');
    expect(st.canDelegate).toBe(true);
    expect(st.candidates.map((c) => c.id)).toContain('tda2');
    expect(st.candidates.map((c) => c.id), '임시 비밀번호 DA는 대리인이 될 수 없다').not.toContain('tdatmp');
    const tmpSet = await da.put('/api/v1/me/delegation', { headers: actor('tda'), data: { to: 'tdatmp', from: todayKst(), until: todayKst() } });
    const tmpBody = (await tmpSet.json()) as ErrBody;
    // 후보 밖 대리인(임시 비밀번호) = 409 CONFLICT_STATE · reason not_candidate(서버 me.service — 외주 DA와 같은 거절, p4-202 통합 시험 BH-mypage-028)
    expect([tmpSet.status(), tmpBody.code, tmpBody.detail?.reason], `임시 비밀번호 대리인 거절 — ${JSON.stringify(tmpBody)}`).toEqual([409, 'CONFLICT_STATE', 'not_candidate']);
    // 위임(오늘 하루) — API 경로
    const set = await ok<{ current: { id: string; rev: number; to: string; state: string } | null }>(
      await da.put('/api/v1/me/delegation', { headers: actor('tda'), data: { to: 'tda2', from: todayKst(), until: todayKst() } }),
      '위임',
    );
    expect(set.current).toMatchObject({ to: 'tda2', state: 'active' });
    // 위임 뒤: 원 담당자(tda) 차례 문서 셋이 대리인 대기함에
    expect((await queueIds(da2)).filter((id) => [S.x, S.y, S.z].includes(id)).sort()).toEqual([S.x, S.y, S.z].sort());

    const p = await page(browser, baseURL!, 'tda2');
    await openAppr(p);
    await expect(pressedBox(p)).toHaveAttribute('data-box', 'queue');
    for (const id of [S.x, S.y, S.z]) await expect(p.locator(`#rows tr[data-id="${id}"]`)).toBeVisible();
    // 첫 문서 자동 선택(주소 sel = 목록 첫 행)
    const first = await p.locator('#rows tr[data-id]').first().getAttribute('data-id');
    await expect(p).toHaveURL(new RegExp(`sel=${first}`));
    await expect(pn(p).locator('.mono').first()).toHaveText(first!);

    // 결재 역할이 없는 모델러는 ‘내 신청’이 기본
    const m = await page(browser, baseURL!, 'tmod');
    await openAppr(m);
    await expect(pressedBox(m)).toHaveAttribute('data-box', 'mine');
    await expect(m.locator('#boxes button[data-box="queue"]')).toHaveCount(0);
  });

  test('[BH-approvals-091][R-08] 대리인의 내 차례 문서 — ‘DA로서’ + 반려 + 승인, 왼쪽에 ‘J K 이동 A 승인 R 반려’', async ({ browser, baseURL }) => {
    const [x] = await erpDocs(baseURL!, ['P205 대리 버튼']);
    await ensureDeleg(baseURL!);
    const S = { x: x! };
    const p = await page(browser, baseURL!, 'tda2');
    await openAppr(p, `?sel=${S.x}`);
    const foot = pn(p).locator('.rp-foot');
    await expect(foot.getByText('DA로서', { exact: true })).toBeVisible();
    await expect(foot.getByRole('button', { name: '반려', exact: true })).toBeVisible();
    await expect(foot.locator('#btn-apr')).toHaveText('승인');
    await expect(foot.locator('#btn-apr')).toBeEnabled();
    await expect(foot.locator('.kbdh kbd')).toHaveText(['J', 'K', 'A', 'R']);
    await expect(foot.locator('.kbdh')).toHaveText(/J\s*K 이동 A 승인 R 반려/);
    // 결재 역할이 없는 감리에게는 결재 버튼이 없다(같은 모델 문서는 결재 중이라 볼 수도 없다 — BH-approvals-041)
  });

  test('[BH-approvals-124][BH-approvals-089][R-08] 대리인이 승인 · 반려하면 이력에 ‘DA 승인 (대리 — 시험 DA)’ · ‘반려 (대리 — 시험 DA)’', async ({ browser, baseURL }) => {
    const [x, y] = await erpDocs(baseURL!, ['P205 대리 승인', 'P205 대리 반려']);
    await ensureDeleg(baseURL!);
    const S = { x: x!, y: y! };
    const p = await page(browser, baseURL!, 'tda2');
    await openAppr(p, `?sel=${S.x}`);
    await pn(p).locator('#btn-apr').click();
    const mo = p.locator('#mo-apr');
    await expect(mo).toBeVisible();
    await mo.getByRole('button', { name: '승인', exact: true }).click();
    await expect(mo).toBeHidden();
    const da = await api(baseURL!, 'tda');
    await expect.poll(async () => (await docOf(da, S.x)).step).toBe('final');
    const hx = (await docOf(da, S.x)).history.find((h) => h.act === 'approve');
    expect(hx).toMatchObject({ who: 'tda2', forId: 'tda', forName: '시험 DA' });
    await openAppr(p, `?box=all&sel=${S.x}`);
    expect(await histRows(p)).toContainEqual(['시험 DA2', 'DA 승인 (대리 — 시험 DA)']);

    await openAppr(p, `?sel=${S.y}`);
    await pn(p).locator('.rp-foot').getByRole('button', { name: '반려', exact: true }).click();
    const rj = p.locator('#mo-reject');
    await expect(rj).toBeVisible();
    await rj.locator('textarea').first().fill('대리 반려 — 보완 필요');
    await rj.getByRole('button', { name: '반려', exact: true }).click();
    await expect(rj).toBeHidden();
    await expect.poll(async () => (await docOf(da, S.y)).step).toBe('rejected');
    await openAppr(p, `?box=all&sel=${S.y}`);
    const rows = await histRows(p);
    expect(rows[0]).toEqual(['시험 모델러(외주)', '신청']);
    const rj2 = rows.filter((r) => r[0] === '시험 DA2');
    expect(rj2, '대리 반려 이력 한 줄').toHaveLength(1);
    // 목업 940줄 글자 그대로 ‘반려 (대리 — 원 담당자)’(F-1439 — domain apprActLabel reject = ‘반려’)
    expect(rj2[0]![1]).toBe('반려 (대리 — 시험 DA)');
  });

  test('[BH-approvals-111][R-08] 실행 순간 위임이 끝나면 ‘지금 역할(DA)로는 ID의 DA 단계를 처리할 수 없습니다’ — 처리 안 됨', async ({ browser, baseURL }) => {
    const [zId] = await erpDocs(baseURL!, ['P205 위임 끝']);
    const deleg = await ensureDeleg(baseURL!);
    const S = { z: zId!, delegId: deleg.id };
    const p = await page(browser, baseURL!, 'tda2');
    await openAppr(p, `?sel=${S.z}`);
    await expect(pn(p).locator('#btn-apr')).toBeEnabled();
    // 화면을 연 뒤 원 담당자가 위임을 끝낸다(API)
    const da = await api(baseURL!, 'tda');
    const cur = await ok<{ current: { id: string; rev: number } | null }>(await da.get('/api/v1/me/delegation'), '위임 상태');
    expect(cur.current?.id).toBe(S.delegId);
    await ok(await da.post(`/api/v1/me/delegation/end?delegationId=${encodeURIComponent(cur.current!.id)}`, { headers: { ...actor('tda'), 'If-Match': String(cur.current!.rev) } }), '위임 끝내기');
    // 처리 전 상태(단계 · 리비전 · 이력 개수) — 거절 뒤 그대로여야 한다
    const pre = await docOf(da, S.z);
    const snap = (d: typeof pre) => ({ step: d.step, rev: d.rev, hist: d.history.length });
    expect(snap(pre).step).toBe('da');
    await pn(p).locator('#btn-apr').click();
    const mo = p.locator('#mo-apr');
    await expect(mo).toBeVisible();
    // 화면이 보낸 실제 승인 요청의 응답 — 403 · reason not_delegated(서버 proxyDenyError — 위임 끝 뒤 대리 실행)
    const resP = p.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === `/api/v1/approvals/${S.z}/approve`);
    await mo.getByRole('button', { name: '승인', exact: true }).click();
    const res = await resP;
    const body = (await res.json()) as ErrBody;
    expect([res.status(), body.code, body.detail?.reason, body.detail?.step], `대리 실행 거절 — ${JSON.stringify(body)}`).toEqual([403, 'FORBIDDEN', 'not_delegated', 'da']);
    await expect(toastWith(p, `지금 역할(DA)로는 ${S.z}의 DA 단계를 처리할 수 없습니다`)).toBeVisible();
    const z = await docOf(da, S.z);
    expect(snap(z), '처리 안 됨 — 단계 · 리비전 · 이력 개수 그대로').toEqual(snap(pre));
    expect(z.history.filter((h) => h.act === 'approve')).toEqual([]);
    // 위임이 끝났으니 대기함에서도 빠진다
    expect(await queueIds(await api(baseURL!, 'tda2'))).not.toContain(S.z);
  });

  test('[BH-approvals-041][R-12] 감리는 조회 범위 안의 끝난 문서만 — 결재 중 문서는 ‘문서를 찾을 수 없습니다’, 끝난 문서는 읽기 전용(결재 버튼 없음)', async ({ browser, baseURL }) => {
    const done = await requestDict(baseURL!, `P205 감리 열람 ${RUN}`, [{ key: 'w1', kind: 'word', op: 'add', name: `감리${RUN.slice(0, 2)}`, abbr: `AUD${RUN.slice(0, 3)}` }], 'done');
    // 끝난 모델 문서 둘 — 감리 조회 범위(담당 통합ERP) 안 · 밖(요구사항관리). 준비는 모두 API(29-rbac-r2.md:76 ‘조회 범위의 끝난 결재’)
    await makeSystem(baseURL!, 'RQMS', '요구사항관리');
    const adm = await api(baseURL!, 'tadm');
    // 요구사항관리는 최종 승인을 할 기관 담당자가 없다(시험 계정 모두 통합ERP) — 끝낼 문서를 위해 이 시스템의 최종 승인을 끈다(rbac/p3-approvals와 같은 준비)
    const sys = await ok<{ rev: number }>(await adm.get('/api/v1/systems/RQMS'), 'RQMS');
    const off = await ok<{ adminRequest?: { id: string } | null }>(
      await adm.patch('/api/v1/systems/RQMS', { headers: { 'If-Match': String(sys.rev), 'Idempotency-Key': randomUUID() }, data: { finalModel: false, why: 'T-P4-205 감리 범위 밖 끝난 문서 준비' } }),
      'RQMS 최종 승인 끔',
    );
    // 최종 승인 끄기 = 느슨해지는 관리 변경 — 확인 요청이면 기관 담당자가 확인
    if (off.adminRequest) await confirmAr(baseURL!, off.adminRequest.id, 'RQMS 최종 승인 끔 확인');
    const patchUser = async (id: string, data: Record<string, unknown>) => ok(await adm.patch(`/api/v1/users/${id}`, { headers: { 'Idempotency-Key': randomUUID() }, data }), `${id} 수정`);
    expect(collabEnvProblem(), collabEnvProblem() ?? '').toBeNull();
    const collab = await startFixedCollab();
    let inDoc = '', outDoc = '';
    // 결재 중(DA 단계) 모델 문서 — 감리 조회 범위(통합ERP) 안이지만 끝나지 않았다
    const S = { x: '' };
    try {
      S.x = await modelDoc(baseURL!, `P205 감리 결재 중 ${RUN}`);
      inDoc = await modelDoc(baseURL!, `P205 감리 범위 안 ${RUN}`);
      await patchUser('tmodin', { systems: ['ERP', 'RQMS'] });
      try {
        outDoc = await modelDoc(baseURL!, `P205 감리 범위 밖 ${RUN}`, 'RQMS', 'tmodin');
      } finally {
        await patchUser('tmodin', { systems: ['ERP'] });
      }
    } finally {
      await stopCollab(collab);
    }
    const da = await api(baseURL!, 'tda');
    expect(await approveApi(da, inDoc, 'tda')).toBe('final');
    expect(await approveApi(await api(baseURL!, 'town'), inDoc, 'town')).toBe('done');
    expect(await approveApi(await api(baseURL!, 'tda2'), outDoc, 'tda2'), 'RQMS = 최종 승인 없음 → 1단계로 끝').toBe('done');

    const aud = await api(baseURL!, 'taud');
    expect((await aud.get(`/api/v1/approvals/${S.x}`)).status(), '결재 중 문서 = 없는 문서와 같은 404').toBe(404);
    expect((await aud.get(`/api/v1/approvals/${done.id}`)).status(), '끝난 사전 문서는 열람').toBe(200);
    // 범위 안 끝난 모델 문서 = 열람(읽기 전용 — 결재 동작 없음)
    const inRes = await aud.get(`/api/v1/approvals/${inDoc}`);
    expect(inRes.status(), '범위 안 끝난 모델 문서는 열람').toBe(200);
    expect(((await inRes.json()) as { step: string }).step).toBe('done');
    // 범위 밖 끝난 모델 문서 = 없는 문서와 같은 404 상태 · 본문(문서 번호만 다름 — 존재 숨김)
    const ghost = outDoc.replace(/\d+$/, (m) => '9'.repeat(m.length));
    expect(ghost).not.toBe(outDoc);
    const outRes = await aud.get(`/api/v1/approvals/${outDoc}`);
    const ghostRes = await aud.get(`/api/v1/approvals/${ghost}`);
    const norm = (t: string, id: string) => t.split(id).join('<ID>');
    expect(outRes.status(), '범위 밖 끝난 모델 문서').toBe(404);
    expect(ghostRes.status(), '없는 문서').toBe(404);
    expect(norm(await outRes.text(), outDoc), '범위 밖 = 없는 문서와 같은 본문').toBe(norm(await ghostRes.text(), ghost));
    // 끝난 결재 목록에도 범위 안만
    const all = (await ok<{ items: Array<{ id: string }> }>(await aud.get('/api/v1/approvals?box=all&limit=200'), '감리 전체')).items.map((x) => x.id);
    expect(all).toContain(inDoc);
    expect(all).not.toContain(outDoc);

    const p = await page(browser, baseURL!, 'taud');
    await openAppr(p, `?box=all&sel=${outDoc}`);
    await expect(pn(p).getByRole('heading', { name: '문서를 찾을 수 없습니다' })).toBeVisible();
    await expect(pn(p)).toContainText(`${outDoc} 결재 문서가 없거나 볼 수 없습니다`);
    await openAppr(p, `?box=all&sel=${inDoc}`);
    await expect(pn(p).locator('.mono').first()).toHaveText(inDoc);
    await expect(pn(p).locator('#foot-note')).toContainText('완료');
    await expect(pn(p).locator('#btn-apr')).toHaveCount(0);
    await expect(pn(p).getByRole('button', { name: '반려', exact: true })).toHaveCount(0);

    await openAppr(p, `?sel=${S.x}`);
    await expect(pn(p).getByRole('heading', { name: '문서를 찾을 수 없습니다' })).toBeVisible();
    await expect(pn(p)).toContainText(`${S.x} 결재 문서가 없거나 볼 수 없습니다`);
    await expect(pn(p).locator('#btn-apr')).toHaveCount(0);

    await openAppr(p, `?box=all&sel=${done.id}`);
    await expect(pn(p).locator('.mono').first()).toHaveText(done.id);
    await expect(pn(p).locator('#foot-note')).toContainText('완료');
    await expect(pn(p).locator('#btn-apr')).toHaveCount(0);
    await expect(pn(p).getByRole('button', { name: '반려', exact: true })).toHaveCount(0);
    // 감리는 결재 역할이 없어 대기함이 없다(BH-approvals-001)
    await expect(p.locator('#boxes button[data-box="queue"]')).toHaveCount(0);
  });

  test('[BH-approvals-033][R-08] 최종 단계 위임(town → town2) — 대리인 자신의 신청과 대리인이 1단계를 승인한 문서는 원 담당자 차례여도 대리인 대기함에서 빠진다', async ({ baseURL }) => {
    // 대리인 town2가 1단계를 승인하고(DA) 사전을 신청하려면(모델러) 역할을 겸해야 한다 — tadm이 사용자 API로 더하고 기관 담당자 town이 확인(높은 역할 DA = 관리 변경 확인).
    const adm = await api(baseURL!, 'tadm');
    const saved = await ok<{ adminRequest: { id: string } | null }>(
      await adm.patch('/api/v1/users/town2', { headers: { 'Idempotency-Key': randomUUID() }, data: { roles: ['owner', 'da', 'modeler'], riskyWhy: 'BH-approvals-033 위임 시험 — 대리인 겸임' } }),
      'town2 역할 더하기',
    );
    const town = await api(baseURL!, 'town');
    if (saved.adminRequest) await confirmAr(baseURL!, saved.adminRequest.id, 'DA 역할 확인');
    const t2 = await api(baseURL!, 'town2');
    expect((await ok<{ roles: string[] }>(await t2.get('/api/v1/me/account'), '내 계정')).roles.sort(), 'town2 = 기관 담당자 + DA + 모델러').toEqual(['da', 'modeler', 'owner']);
    // 위임(오늘 하루) — 최종 승인자 town → 같은 결재 역할(기관 담당자) town2
    const set = await ok<{ current: { to: string; state: string } | null }>(
      await town.put('/api/v1/me/delegation', { headers: actor('town'), data: { to: 'town2', from: todayKst(), until: todayKst() } }),
      '위임 town → town2',
    );
    expect(set.current).toMatchObject({ to: 'town2', state: 'active' });
    const w = (k: string, n: number) => [{ key: k, kind: 'word' as const, op: 'add' as const, name: `대리${RUN.slice(0, 2)}${n}`, abbr: `DL${RUN.slice(0, 3)}${n}` }]; // 영문약어 6자 이하(검수 기준 v3)
    // ① 대리인 자신의 신청 — tda가 1단계 승인 → 최종(town 차례)
    const own = await requestDict(baseURL!, `P205 대리인 신청 ${RUN}`, w('o', 1), 'da', 'town2');
    expect(own.step).toBe('final');
    // ② 대리인이 1단계를 승인한 문서 — 최종(town 차례)
    const ind = await requestDict(baseURL!, `P205 대리인 1단계 ${RUN}`, w('i', 2), 'none');
    expect(await approveApi(t2, ind.id, 'town2'), '대리인 town2가 1단계(DA) 승인').toBe('final');
    // ③ 대조 — 다른 사람이 신청 · 1단계 승인한 최종 단계 문서는 대리인 대기함에 뜬다
    const ctl = await requestDict(baseURL!, `P205 대리 대조 ${RUN}`, w('c', 3), 'da');
    expect(ctl.step).toBe('final');

    const origQ = await queueIds(town);
    expect([own.id, ind.id, ctl.id].filter((id) => origQ.includes(id)).sort(), '셋 다 원 담당자(town) 차례').toEqual([own.id, ind.id, ctl.id].sort());
    const agentQ = await queueIds(t2);
    expect(agentQ, '대조 문서는 대리인 대기함에').toContain(ctl.id);
    expect(agentQ, '대리인 자신의 신청은 빠짐').not.toContain(own.id);
    expect(agentQ, '대리인이 1단계 승인한 문서는 빠짐').not.toContain(ind.id);
    expect((await docOf(t2, own.id)).myTurn, '자기 신청 — 차례 아님').toBe(false);
    expect((await docOf(t2, ind.id)).myTurn, '1단계 승인자 — 차례 아님').toBe(false);
  });
});
