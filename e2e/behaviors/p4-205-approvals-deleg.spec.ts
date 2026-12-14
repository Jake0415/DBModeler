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
test.describe.configure({ mode: 'serial', timeout: 180_000 });

resetScenarioBeforeAll();

const RUN = randomUUID().slice(0, 6).toUpperCase();
const actor = (id: string) => ({ 'X-NeoDB-Actor': id });
/** 서버 날짜(KST) — 위임 기간 */
const todayKst = (): string => new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);

const ctxs = new Map<string, APIRequestContext>();
const pages: Page[] = [];
async function api(baseURL: string, id: string): Promise<APIRequestContext> {
  if (!ctxs.has(id)) ctxs.set(id, await apiLogin(baseURL, id));
  return ctxs.get(id)!;
}
async function page(browser: Browser, baseURL: string, id: string): Promise<Page> {
  const p = await pageAs(browser, baseURL, id);
  pages.push(p);
  return p;
}
test.afterAll(async () => {
  for (const p of pages.splice(0)) await p.context().close().catch(() => undefined);
  for (const c of ctxs.values()) await c.dispose().catch(() => undefined);
  ctxs.clear();
});

type Ver = { ver: number; rev: number; state: string };
/** 통합ERP에 빈 영역을 만들고(tadm) 작업 버전을 확정 신청(tmod) — 반환 = DA 단계 모델 문서 id */
async function erpModelDoc(baseURL: string, name: string): Promise<string> {
  const adm = await api(baseURL, 'tadm');
  const ar = await ok<{ id: string }>(await adm.post('/api/v1/systems/ERP/areas', { headers: { ...actor('tadm'), 'Idempotency-Key': randomUUID() }, data: { name } }), `영역 ${name}`);
  const mod = await api(baseURL, 'tmod');
  const post = async (seq: number) => {
    const v = (await ok<{ items: Ver[] }>(await mod.get(`/api/v1/areas/${ar.id}/versions`), '버전 목록')).items.find((x) => x.state === 'edit');
    if (!v) throw new Error(`작업 버전 없음: ${ar.id}`);
    return mod.post(`/api/v1/areas/${ar.id}/versions/${v.ver}/submit`, { headers: { ...actor('tmod'), 'Idempotency-Key': randomUUID() }, data: { expectedRev: v.rev, expectedSeq: seq, title: name, why: `T-P4-205 ${name}` } });
  };
  let r = await post(0);
  if (r.status() === 409) {
    const b = (await r.json()) as { detail?: { frozenSeq?: number } };
    if (typeof b.detail?.frozenSeq === 'number') r = await post(b.detail.frozenSeq);
  }
  return (await ok<{ docId: string }>(r, `확정 신청 ${name}`)).docId;
}
async function queueIds(c: APIRequestContext): Promise<string[]> {
  return (await ok<{ items: Array<{ id: string }> }>(await c.get('/api/v1/approvals?box=queue&limit=200'), '대기함')).items.map((x) => x.id);
}
async function docOf(c: APIRequestContext, id: string): Promise<{ step: string; rev: number; history: Array<{ act: string; who: string; forId: string | null; forName?: string | null }> }> {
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

const S = { x: '', y: '', z: '', delegId: '', delegRev: 0 };

test.describe('결재함 대리 · 감리(T-P4-205)', () => {
  test('[BH-approvals-033][BH-approvals-001][R-08] 위임 기간 중 원 담당자 차례 문서가 대리인 대기함에 뜨고, 대리인은 대기함이 기본 · 첫 문서 자동 선택 — 결재 역할 없는 사람은 내 신청', async ({ browser, baseURL }) => {
    // 시드에는 시스템이 없다 — tda · tmod의 담당 시스템(ERP)을 API로 만든다
    await makeSystem(baseURL!, 'ERP', '통합ERP');
    // 확정 신청은 공동 편집 서버(collab)에서 제출 사본을 받는다 — 신청하는 동안만 띄운다(dictionary-p3cov와 같은 고정 collab)
    const envProblem = collabEnvProblem();
    expect(envProblem, envProblem ?? '').toBeNull();
    const collab = await startFixedCollab();
    try {
      S.x = await erpModelDoc(baseURL!, `P205 대리 승인 ${RUN}`);
      S.y = await erpModelDoc(baseURL!, `P205 대리 반려 ${RUN}`);
      S.z = await erpModelDoc(baseURL!, `P205 위임 끝 ${RUN}`);
    } finally {
      await stopCollab(collab);
    }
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
    expect(tmpSet.status(), `임시 비밀번호 대리인 거절 — ${await tmpSet.text()}`).toBeGreaterThanOrEqual(400);
    // 위임(오늘 하루) — API 경로
    const set = await ok<{ current: { id: string; rev: number; to: string; state: string } | null }>(
      await da.put('/api/v1/me/delegation', { headers: actor('tda'), data: { to: 'tda2', from: todayKst(), until: todayKst() } }),
      '위임',
    );
    expect(set.current).toMatchObject({ to: 'tda2', state: 'active' });
    S.delegId = set.current!.id;
    S.delegRev = set.current!.rev;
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
    // 이력 문구는 domain apprActLabel(서버 label — ‘DA 반려’) + 대리 표기. 목업 940줄은 ‘반려’ — 단계 이름 접두는 계약 문구(보고에 적음)
    const rj2 = rows.filter((r) => r[0] === '시험 DA2');
    expect(rj2, '대리 반려 이력 한 줄').toHaveLength(1);
    expect(rj2[0]![1]).toMatch(/^(DA )?반려 \(대리 — 시험 DA\)$/);
  });

  test('[BH-approvals-111][R-08] 실행 순간 위임이 끝나면 ‘지금 역할(DA)로는 ID의 DA 단계를 처리할 수 없습니다’ — 처리 안 됨', async ({ browser, baseURL }) => {
    const p = await page(browser, baseURL!, 'tda2');
    await openAppr(p, `?sel=${S.z}`);
    await expect(pn(p).locator('#btn-apr')).toBeEnabled();
    // 화면을 연 뒤 원 담당자가 위임을 끝낸다(API)
    const da = await api(baseURL!, 'tda');
    const cur = await ok<{ current: { id: string; rev: number } | null }>(await da.get('/api/v1/me/delegation'), '위임 상태');
    expect(cur.current?.id).toBe(S.delegId);
    await ok(await da.post(`/api/v1/me/delegation/end?delegationId=${encodeURIComponent(cur.current!.id)}`, { headers: { ...actor('tda'), 'If-Match': String(cur.current!.rev) } }), '위임 끝내기');
    await pn(p).locator('#btn-apr').click();
    const mo = p.locator('#mo-apr');
    await expect(mo).toBeVisible();
    await mo.getByRole('button', { name: '승인', exact: true }).click();
    await expect(toastWith(p, `지금 역할(DA)로는 ${S.z}의 DA 단계를 처리할 수 없습니다`)).toBeVisible();
    const z = await docOf(da, S.z);
    expect(z.step, '처리 안 됨').toBe('da');
    expect(z.history.filter((h) => h.act === 'approve')).toEqual([]);
    // 위임이 끝났으니 대기함에서도 빠진다
    expect(await queueIds(await api(baseURL!, 'tda2'))).not.toContain(S.z);
  });

  test('[BH-approvals-041][R-12] 감리는 조회 범위 안의 끝난 문서만 — 결재 중 문서는 ‘문서를 찾을 수 없습니다’, 끝난 문서는 읽기 전용(결재 버튼 없음)', async ({ browser, baseURL }) => {
    const done = await requestDict(baseURL!, `P205 감리 열람 ${RUN}`, [{ key: 'w1', kind: 'word', op: 'add', name: `감리${RUN.slice(0, 2)}`, abbr: `AUD${RUN.slice(0, 3)}` }], 'done');
    const aud = await api(baseURL!, 'taud');
    expect((await aud.get(`/api/v1/approvals/${S.x}`)).status(), '결재 중 문서 = 없는 문서와 같은 404').toBe(404);
    expect((await aud.get(`/api/v1/approvals/${done.id}`)).status(), '끝난 문서는 열람').toBe(200);

    const p = await page(browser, baseURL!, 'taud');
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
});
