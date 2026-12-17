// 설정 › 기관 · 결재 E2E 보강(T-P4-G6S4 — P4 G6 1회차 수정 ④) — 목업 docs/ux/mockups/settings.html 430 ~ 501줄(결재 · 저장 바 · 감사 · 알림) + behaviors/settings.json
// BH-settings-021 · 023 · 024 · 029 · 038 · 039 · 044 · 047(+ 못 만드는 행 016 · 051은 fixme — 사유는 각 시험).
// T-P5-005: 운영 목표 행(F-1508)이 생겨 024 · 039는 결재선 · 자기 승인 시험과 운영 목표 시험에 같은 행 태그를 둔다(둘 다 통과해야 행 통과 — TP4G6S7-04).
// - 실제 API · 실제 DB. 파일 시작 · 끝에 DB를 시드 TEMPLATE에서 다시 만든다(resetScenarioBeforeAll) — 앞 시험 파일이 남긴 결재 정책 · 계정 상태에 기대지 않는다.
// - DB 직접 insert 없음 — 준비(정책 끄기 확인 · 기관 담당자 중지)는 그 권한이 있는 시험 계정이 API로 한다.
// - 시작 상태(시드): 사전 최종 승인 켬 · 자기 승인 허용 · 정책 저장 기록 없음(updatedAt null), 사용 중 기관 담당자 = town · town2.
import { randomUUID } from 'node:crypto';
import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { test } from '../fixtures/account-auth';
import { apiAs } from '../fixtures/dict-changes-data';
import { testPassword } from '../fixtures/dict-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial' });

resetScenarioBeforeAll();

type Login = { login: (a: (typeof TEST_ACCOUNTS)[number]) => Promise<unknown> };
async function open(page: Page, auth: Login, id: string, url: string) {
  const account = TEST_ACCOUNTS.find((a) => a.id === id);
  if (!account) throw new Error(`시험 계정 없음: ${id}`);
  await auth.login(account);
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto(url);
  await page.waitForLoadState('networkidle');
}
const write = (who: string) => ({ 'idempotency-key': randomUUID(), 'x-neodb-actor': who });
const toast = (page: Page, text: string | RegExp) => page.locator('.toast').filter({ hasText: text });
const p2 = (n: number) => String(n).padStart(2, '0');
type Policy = { ver: number; finalDict: boolean; selfAppr: boolean; updatedAt: string | null; updatedBy: string | null };
async function policy(api: APIRequestContext): Promise<Policy> {
  const r = await api.get('/api/v1/approval-policy');
  if (!r.ok()) throw new Error(`결재 정책 읽기 실패 ${r.status()} ${await r.text()}`);
  return (await r.json()) as Policy;
}
type AuditItem = { id: string; at: string; act: string; target: string; why: string; actor: { id: string } };
async function auditItems(api: APIRequestContext): Promise<AuditItem[]> {
  const r = await api.get('/api/v1/audit/events?limit=100');
  if (!r.ok()) throw new Error(`감사 로그 읽기 실패 ${r.status()} ${await r.text()}`);
  return ((await r.json()) as { items: AuditItem[] }).items; // 최신이 앞
}
const auditMark = async (api: APIRequestContext) => (await auditItems(api))[0]?.id ?? null;
async function auditSince(api: APIRequestContext, mark: string | null): Promise<AuditItem[]> {
  const xs = await auditItems(api);
  const i = mark === null ? xs.length : xs.findIndex((x) => x.id === mark);
  if (i < 0) throw new Error(`표시한 감사 이벤트 ${mark}가 최근 100건 밖`);
  return xs.slice(0, i);
}
/** 그 사람의 ‘결재 정책이 바뀌었습니다’ 알림(최신이 앞) — 목업 settings.html 501 */
type Note = { title: string; body: string; href: string };
async function policyNotes(baseURL: string, who: string): Promise<Note[]> {
  const c = await apiAs(baseURL, who);
  try {
    const r = await c.get('/api/v1/notifications?limit=50');
    if (!r.ok()) throw new Error(`알림 읽기 실패 ${r.status()} ${await r.text()}`);
    return ((await r.json()) as { items: Note[] }).items.filter((x) => x.title === '결재 정책이 바뀌었습니다');
  } finally {
    await c.dispose();
  }
}
const finBox = (page: Page) => page.locator('#fin-dict');
const finText = (page: Page) => page.locator('#fin-dict-t');
const lastOf = (page: Page, row: '결재선' | '자기 승인' | '운영 목표') => page.locator(`.lastchg[data-last="${row}"]`);
const saveBar = (page: Page) => page.getByRole('region', { name: '저장하지 않은 변경' });

let adm: APIRequestContext;

test.describe('설정 › 기관 · 결재(T-P4-G6S4)', () => {
  test.beforeAll(async ({ baseURL }) => {
    adm = await apiAs(baseURL!, 'tadm');
  });
  test.afterAll(async () => {
    await adm?.dispose();
  });

  test('[BH-settings-021] 사전 신청 최종 승인 체크 — 켬이면 ‘사용 · 기관 담당자 역할 n명’, 끔이면 ‘사용 안 함 — DA 승인으로 반영’ · 보조 글 @tadm', async ({ page, accountAuth: auth }) => {
    const p = await policy(adm);
    expect(p.finalDict, '시드 = 사전 최종 승인 켬').toBe(true);
    // 사용 중 기관 담당자 수(목업 ownersActive) — API 목록에서 센다
    const users = ((await (await adm.get('/api/v1/users')).json()) as { items: Array<{ roles: string[]; status: string }> }).items;
    const owners = users.filter((u) => u.roles.includes('owner') && u.status === 'active').length;
    expect(owners, '시드 기관 담당자 town · town2').toBe(2);
    await open(page, auth, 'tadm', '/settings#org');
    await expect(finBox(page)).toBeChecked();
    await expect(finText(page)).toHaveText(`사용 · 기관 담당자 역할 ${owners}명`);
    const row = page.locator('.set-row').filter({ has: finBox(page) });
    await expect(row).toContainText('저장하면 다음 신청부터 적용됩니다.');
    await expect(row).toContainText('진행 중인 결재는 신청 당시 결재선을 따릅니다.');
    await finBox(page).uncheck();
    await expect(finText(page)).toHaveText('사용 안 함 — DA 승인으로 반영');
    await finBox(page).check();
    await expect(finText(page)).toHaveText(`사용 · 기관 담당자 역할 ${owners}명`);
    // 저장하지 않았다 — 정책 그대로
    expect((await policy(adm)).finalDict).toBe(true);
  });

  test('[BH-settings-023] 자기 승인 — 라디오 둘 중 하나 · 허용(기본)/비허용 설명 · ‘자기 승인 기록 → 감사 로그’ 링크 @tadm', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', '/settings#org');
    const group = page.getByRole('radiogroup', { name: '자기 승인' });
    const radios = group.getByRole('radio');
    await expect(radios).toHaveCount(2);
    const on = page.locator('#self-on');
    const off = page.locator('#self-off');
    await expect(on).toBeChecked();
    await expect(off).not.toBeChecked();
    await expect(group).toContainText('허용(기본) — 사유 필수 · 자기 승인한 문서는 최종 승인을 반드시 거침');
    await expect(group).toContainText('비허용 — 자기 신청은 같은 단계의 다른 결재자가 승인(직무 분리) · 대기함에도 뜨지 않음');
    await off.check();
    await expect(off).toBeChecked();
    await expect(on).not.toBeChecked();
    await on.check();
    await expect(on).toBeChecked();
    await expect(off).not.toBeChecked();
    const link = page.getByRole('link', { name: '자기 승인 기록 → 감사 로그' });
    await expect(link).toHaveAttribute('href', '/audit');
    await link.click();
    await expect(page).toHaveURL((u) => u.pathname === '/audit');
  });

  test('[BH-settings-024] 마지막 변경 — 기록이 없으면 결재선 · 자기 승인 · 운영 목표 행이 비어 있음 @tadm', async ({ page, accountAuth: auth }) => {
    const p = await policy(adm);
    expect(p.updatedAt, '시드 = 정책 저장 기록 없음').toBeNull();
    await open(page, auth, 'tadm', '/settings#org');
    await expect(finBox(page)).toBeVisible();
    await expect(lastOf(page, '결재선')).toHaveText('');
    await expect(lastOf(page, '자기 승인')).toHaveText('');
    await expect(lastOf(page, '운영 목표')).toHaveText('');
  });

  test('[R-01][BH-settings-039] 조이는 변경(결재선 · 자기 승인 부분 — 최종 승인 켜기 · 자기 승인 비허용, 운영 목표 부분은 아래 운영 목표 시험) 저장 → 바로 적용 · 감사 ‘설정 변경 — 결재선’ · ‘설정 변경 — 자기 승인’ @tadm', async ({ page, accountAuth: auth, baseURL }) => {
    // 준비: 사전 최종 승인 끄기(느슨해지는 변경 → 기관 담당자 확인 요청) → town이 확인(API)
    const cur = await policy(adm);
    const r = await adm.put('/api/v1/approval-policy', { headers: { ...write('tadm'), 'if-match': String(cur.ver) }, data: { finalDict: false, selfAppr: true, why: 'E2E 준비 — 최종 승인 끄기' } });
    expect(r.status(), await r.text()).toBe(200);
    const ar = ((await r.json()) as { adminRequest: { id: string; rev?: number } | null }).adminRequest;
    expect(ar, '느슨해지는 변경은 확인 요청').not.toBeNull();
    const own = await apiAs(baseURL!, 'town');
    try {
      const c = await own.post(`/api/v1/admin-requests/${ar!.id}/confirm`, { headers: { ...write('town'), 'If-Match': String(ar!.rev ?? 1) } });
      expect(c.status(), await c.text()).toBe(200);
    } finally {
      await own.dispose();
    }
    expect((await policy(adm)).finalDict, '확인 뒤 최종 승인 끔').toBe(false);
    const mark = await auditMark(adm);
    const n0 = { town: (await policyNotes(baseURL!, 'town')).length, town2: (await policyNotes(baseURL!, 'town2')).length, tda: (await policyNotes(baseURL!, 'tda')).length };

    await open(page, auth, 'tadm', '/settings#org');
    await expect(finBox(page)).not.toBeChecked();
    await finBox(page).check();
    await page.locator('#self-off').check();
    await expect(saveBar(page)).toContainText('저장하지 않은 변경 2건 · 기관');
    await saveBar(page).getByRole('button', { name: '저장', exact: true }).click();
    const dlg = page.getByRole('dialog', { name: '결재 정책 저장' });
    await expect(dlg).toContainText('저장하면 다음 신청부터 적용됩니다. 사유는 감사 로그에 남습니다.');
    await dlg.getByLabel('변경 사유').fill('E2E 조이는 변경');
    await dlg.getByRole('button', { name: '저장', exact: true }).click();
    await expect(dlg).toBeHidden();
    await expect(toast(page, '자기 승인: 허용 → 비허용')).toBeVisible();
    // 바로 적용 — 확인 요청 없이 정책이 바뀌었다
    const after = await policy(adm);
    expect({ finalDict: after.finalDict, selfAppr: after.selfAppr }).toEqual({ finalDict: true, selfAppr: false });
    expect(after.updatedBy).toBe('tadm');
    const news = await auditSince(adm, mark);
    const line = news.find((x) => x.act === '설정 변경 — 결재선');
    const self = news.find((x) => x.act === '설정 변경 — 자기 승인');
    expect(line, '감사 ‘설정 변경 — 결재선’').toBeTruthy();
    expect(line!.why).toContain('결재선: 사전 최종 승인 켬');
    expect(line!.actor.id).toBe('tadm');
    expect(self, '감사 ‘설정 변경 — 자기 승인’').toBeTruthy();
    expect(self!.why).toContain('자기 승인: 허용 → 비허용');
    // 다른 기관 담당자(town · town2)에게 ‘결재 정책이 바뀌었습니다’ — 바뀐 내용 그대로. 저장한 본인 · 기관 담당자 아닌 사람은 받지 않음(목업 501)
    for (const o of ['town', 'town2'] as const) {
      const got = await policyNotes(baseURL!, o);
      expect(got.length, o).toBe(n0[o] + 1);
      expect(got[0], o).toEqual(expect.objectContaining({ body: '자기 승인: 허용 → 비허용 · 결재선: 사전 최종 승인 켬', href: '/audit' }));
    }
    expect((await policyNotes(baseURL!, 'tda')).length).toBe(n0.tda);
    expect(await policyNotes(baseURL!, 'tadm')).toEqual([]);
    // BH-settings-024(행마다 감사 기준)는 아래 한 행씩 바꾸는 시험이 본다 — 두 행을 같이 바꿔 같은 값을 기대하면 정책 전체 수정일로도 통과한다(TP4G6S4-01)
  });

  test('[R-01] 시스템 탭(BH-settings-039 결재선 부분) · 모델 확정 최종 승인 켜기(조이는 변경) → 바로 적용 · 감사 ‘설정 변경 — 결재선’ · 기관 담당자 알림 @tadm', async ({ page, accountAuth: auth, baseURL }) => {
    // 준비: 시험 전용 시스템을 ‘모델 확정 최종 승인 안 함’으로 등록(API — 시나리오 DB에는 시스템이 없다)
    type Sys = { code: string; name: string; finalModel: boolean; rev: number };
    const CODE = 'G6SF';
    const sys = async () => {
      const r = await adm.get(`/api/v1/systems/${CODE}`);
      expect(r.status(), await r.text()).toBe(200);
      return (await r.json()) as Sys;
    };
    const mk = await adm.post('/api/v1/systems', { headers: write('tadm'), data: { code: CODE, name: '알림시험', description: 'E2E 최종 승인 알림', dbms: 'PostgreSQL', dbmsVersion: '16', schema: 'g6sf', finalModel: false } });
    expect(mk.status(), await mk.text()).toBe(201);
    expect((await sys()).finalModel, '준비 = 끔').toBe(false);
    const mark = await auditMark(adm);
    const n0 = { town: (await policyNotes(baseURL!, 'town')).length, town2: (await policyNotes(baseURL!, 'town2')).length, tda: (await policyNotes(baseURL!, 'tda')).length };
    await open(page, auth, 'tadm', `/settings?sys=${CODE}#sys`);
    await page.locator('#fin-model-on').check();
    await page.locator('#sb-save').click();
    await expect(toast(page, '결재선: 모델 확정 최종 승인 켬')).toBeVisible();
    const s1 = await sys();
    expect(s1.finalModel, '켜기는 바로 적용').toBe(true);
    const line = (await auditSince(adm, mark)).find((x) => x.act === '설정 변경 — 결재선');
    expect(line, '감사 ‘설정 변경 — 결재선’').toBeTruthy();
    expect(line!.why).toContain('모델 확정 최종 승인 안 함 → 모델 확정 최종 승인 사용');
    expect(line!.actor.id).toBe('tadm');
    for (const o of ['town', 'town2'] as const) {
      const got = await policyNotes(baseURL!, o);
      expect(got.length, o).toBe(n0[o] + 1);
      expect(got[0], o).toEqual(expect.objectContaining({ body: `결재선: 모델 최종 승인 ${s1.name} 켬`, href: '/audit' }));
    }
    expect((await policyNotes(baseURL!, 'tda')).length).toBe(n0.tda);
    expect(await policyNotes(baseURL!, 'tadm')).toEqual([]);
  });

  test('[BH-settings-029][BH-settings-024][BH-settings-039] 운영 목표(준수율 · 결재 기한) 행 — 범위 밖 저장 오류(아무것도 저장 안 함 · 첫 칸 포커스) · 바로 적용 · 감사 ‘설정 변경 — 운영 목표’ · 마지막 변경 @tadm', async ({ page, accountAuth: auth }) => {
    type GoalPolicy = Policy & { goalPct: number; slaDays: number };
    const p0 = (await policy(adm)) as GoalPolicy;
    await open(page, auth, 'tadm', '/settings#org');
    const goal = page.locator('#org-goal');
    const sla = page.locator('#org-sla');
    await expect(goal).toHaveValue(String(p0.goalPct));
    await expect(sla).toHaveValue(String(p0.slaDays));
    await expect(page.locator('#org-goal-r')).toHaveText('허용 50~100 · 단위 %');
    // 안내 — D-144 ⑥ · OpsGoalUpdate 계약(저장 즉시 진행 중 문서 모두에 적용). 목업 89줄 ‘다음 신청부터 · 진행 중 기한은 그대로’는 계약과 달라 계약을 따른다(TP5005-02)
    const aside = lastOf(page, '운영 목표').locator('xpath=..');
    await expect(aside.locator('span:not(.lastchg)')).toHaveText(['저장하면 바로 적용됩니다.', '진행 중인 결재도 새 결재 기한으로 ‘기한 넘김’을 다시 셉니다.']);
    // 029 — 범위 밖 두 칸인 채 [저장] → 사유 창 없이 멈춤 · 첫 칸 포커스 · 정책 그대로
    await goal.fill('120');
    await expect(page.locator('#org-goal-e')).toHaveText('50~100% 사이로 입력하세요 — 지금 120%');
    await expect(goal).toHaveAttribute('aria-invalid', 'true');
    await sla.fill('0');
    await expect(page.locator('#org-sla-e')).toHaveText('1~30일 사이로 입력하세요 — 지금 0일');
    await saveBar(page).getByRole('button', { name: '저장', exact: true }).click();
    await expect(toast(page, '저장하지 않았습니다 — 허용 범위를 벗어난 값 2건을 고쳐 주세요')).toBeVisible();
    await expect(goal).toBeFocused();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(((await policy(adm)) as GoalPolicy).ver, '아무것도 저장하지 않음').toBe(p0.ver);
    // 039 — 바른 값으로 고쳐 저장 → 바로 적용 · 감사 ‘설정 변경 — 운영 목표’(준수율 · 결재 기한 전후)
    const g1 = p0.goalPct === 95 ? 96 : 95;
    const s1 = p0.slaDays === 5 ? 6 : 5;
    await goal.fill(String(g1));
    await sla.fill(String(s1));
    await expect(page.locator('#org-goal-e')).toHaveText('');
    const mark = await auditMark(adm);
    await saveBar(page).getByRole('button', { name: '저장', exact: true }).click();
    const dlg = page.getByRole('dialog', { name: '결재 정책 저장' });
    await dlg.getByLabel('변경 사유').fill('E2E 운영 목표 조정');
    await dlg.getByRole('button', { name: '저장', exact: true }).click();
    await expect(dlg).toBeHidden();
    const changed = `운영 목표: 준수율 ${p0.goalPct}% → ${g1}% · 결재 기한 ${p0.slaDays}일 → ${s1}일`;
    await expect(toast(page, `저장했습니다 — ${changed}. 진행 중인 결재에도 바로 적용되고 감사 로그에 남았습니다`)).toBeVisible();
    const p1 = (await policy(adm)) as GoalPolicy;
    expect({ goalPct: p1.goalPct, slaDays: p1.slaDays }, '바로 적용').toEqual({ goalPct: g1, slaDays: s1 });
    const ev = (await auditSince(adm, mark)).filter((x) => x.act === '설정 변경 — 운영 목표');
    expect(ev).toHaveLength(1);
    expect({ target: ev[0]!.target, actor: ev[0]!.actor.id }).toEqual({ target: '기관·시스템 설정', actor: 'tadm' });
    expect(ev[0]!.why).toContain(changed);
    // 024 — 운영 목표 행의 마지막 변경 = 방금 저장한 사람 · 날짜(아래 결재선 · 자기 승인 시험의 ymd와 같은 로컬 날짜)
    const d = new Date(ev[0]!.at);
    await expect(lastOf(page, '운영 목표')).toHaveText(`마지막 변경: 시험 Admin · ${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`);
  });

  test('[BH-settings-029][R-01] 기관 탭에 범위 밖 운영 목표를 둔 채 시스템 탭 [저장] → 시스템 변경도 저장하지 않고 기관 탭의 첫 오류 칸으로 · ‘허용 범위를 벗어난 값 n건’ @tadm', async ({ page, accountAuth: auth }) => {
    // 준비: 시험 전용 시스템을 ‘모델 확정 최종 승인 안 함’으로 등록(API) — 켜기(조이는 변경)는 사유 창 없이 바로 저장되는 변경이다
    const CODE = 'G6SR';
    const mk = await adm.post('/api/v1/systems', { headers: write('tadm'), data: { code: CODE, name: '저장검사', description: 'E2E 저장 전 검사', dbms: 'PostgreSQL', dbmsVersion: '16', schema: 'g6sr', finalModel: false } });
    expect(mk.status(), await mk.text()).toBe(201);
    const sysOf = async () => (await (await adm.get(`/api/v1/systems/${CODE}`)).json()) as { finalModel: boolean; rev: number };
    const s0 = await sysOf();
    const p0 = await policy(adm);
    await open(page, auth, 'tadm', `/settings?sys=${CODE}#org`);
    await page.locator('#org-sla').fill('45');
    await expect(page.locator('#org-sla-e')).toHaveText('1~30일 사이로 입력하세요 — 지금 45일');
    await page.getByRole('tab', { name: /시스템/ }).click();
    await page.locator('#fin-model-on').check();
    await page.locator('#sb-save').click();
    await expect(toast(page, '저장하지 않았습니다 — 허용 범위를 벗어난 값 1건을 고쳐 주세요')).toBeVisible();
    // 기관 탭이 열리고 첫 오류 칸에 포커스 · 입력 그대로
    await expect(page.getByRole('tab', { name: /기관/ })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#org-sla')).toBeFocused();
    await expect(page.locator('#org-sla')).toHaveValue('45');
    // 아무것도 저장하지 않음 — 시스템(최종 승인 · rev) · 결재 정책(판) 그대로
    const s1 = await sysOf();
    expect({ finalModel: s1.finalModel, rev: s1.rev }, '시스템 그대로').toEqual({ finalModel: false, rev: s0.rev });
    expect((await policy(adm)).ver, '정책 그대로').toBe(p0.ver);
  });

  test('[BH-settings-044][R-01] 느슨해지는 변경 · 나 말고 확인할 기관 담당자가 없을 때 → 오류 · 바꾸지 않음 @tadm', async ({ page, accountAuth: auth }) => {
    // 앞 시험 뒤 정책 = 최종 승인 켬 · 자기 승인 비허용. 기관 담당자(town · town2)를 모두 중지 → 확인할 사람이 없다
    const before = await policy(adm);
    expect(before.selfAppr).toBe(false);
    for (const id of ['town', 'town2']) {
      const r = await adm.post(`/api/v1/users/${id}/stop`, { headers: write('tadm'), data: { why: 'E2E 확인자 없음 시험' } });
      expect(r.status(), await r.text()).toBe(200);
    }
    try {
      await open(page, auth, 'tadm', '/settings#org');
      await page.locator('#self-on').check();
      await saveBar(page).getByRole('button', { name: '저장', exact: true }).click();
      await expect(toast(page, '최종 승인 끄기 · 자기 승인 허용은 기관 담당자 확인이 필요한데, 확인할 기관 담당자(나 말고)가 없습니다 — 바꾸지 않았습니다')).toBeVisible();
      // 느슨해지는 부분은 그대로(적용 중 값 = 비허용)
      await expect(page.locator('#self-off')).toBeChecked();
      const after = await policy(adm);
      expect({ ver: after.ver, selfAppr: after.selfAppr, finalDict: after.finalDict }).toEqual({ ver: before.ver, selfAppr: false, finalDict: true });
    } finally {
      for (const id of ['town', 'town2']) {
        const r = await adm.post(`/api/v1/users/${id}/resume`, { headers: write('tadm') });
        expect(r.status(), await r.text()).toBe(200);
      }
    }
  });

  // 목업 settings.html · BH-settings-024 = 행마다 그 행의 최신 감사 기준(T-P4-G6S7 — 정책 판 전체 저장자가 아니라)
  test('[BH-settings-024] 마지막 변경(결재선 · 자기 승인 — 운영 목표는 운영 목표 시험) — 결재선 · 자기 승인 행마다 그 행의 최신 감사(‘설정 변경 — 결재선’ · ‘설정 변경 — 자기 승인’)의 이름 · 날짜 @tadm', async ({ page, accountAuth: auth, baseURL }) => {
    // 준비(API): 한 번에 한 행만 바꾼다 — 결재선의 마지막 변경 = tadm(조이는 변경, 바로 적용), 자기 승인의 마지막 변경 = town(느슨해지는 변경을 town이 확인해 적용)
    const own = await apiAs(baseURL!, 'town');
    const put = async (next: { finalDict: boolean; selfAppr: boolean }, why: string) => {
      const cur = await policy(adm);
      const r = await adm.put('/api/v1/approval-policy', { headers: { ...write('tadm'), 'if-match': String(cur.ver) }, data: { ...next, why } });
      expect(r.status(), await r.text()).toBe(200);
      const ar = ((await r.json()) as { adminRequest: { id: string; rev?: number } | null }).adminRequest;
      if (ar) {
        const c = await own.post(`/api/v1/admin-requests/${ar.id}/confirm`, { headers: { ...write('town'), 'If-Match': String(ar.rev ?? 1) } });
        expect(c.status(), await c.text()).toBe(200);
      }
      const now = await policy(adm);
      expect({ finalDict: now.finalDict, selfAppr: now.selfAppr }, why).toEqual(next);
    };
    try {
      const s = await policy(adm);
      if (s.selfAppr) await put({ finalDict: s.finalDict, selfAppr: false }, 'E2E 024 준비 — 자기 승인 비허용');
      if ((await policy(adm)).finalDict) await put({ finalDict: false, selfAppr: false }, 'E2E 024 준비 — 최종 승인 끄기');
      await put({ finalDict: true, selfAppr: false }, 'E2E 024 — 결재선만(tadm)');
      await put({ finalDict: true, selfAppr: true }, 'E2E 024 — 자기 승인만(town 확인)');
    } finally {
      await own.dispose();
    }
    // 각 행의 기준 = 그 행의 최신 감사(기관 정책 대상 — 시스템 탭의 ‘설정 변경 — 결재선’(target = 시스템)은 빼고)
    const items = await auditItems(adm);
    const latest = (act: string) => items.find((x) => x.act === act && x.target === '기관·시스템 설정');
    const line = latest('설정 변경 — 결재선');
    const self = latest('설정 변경 — 자기 승인');
    expect(line?.actor.id, '결재선의 마지막 변경 = tadm').toBe('tadm');
    expect(self?.actor.id, '자기 승인의 마지막 변경 = town').toBe('town');
    const nameOf = (id: string) => TEST_ACCOUNTS.find((a) => a.id === id)!.name;
    const ymd = (iso: string) => {
      const d = new Date(iso);
      return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
    };

    await open(page, auth, 'tadm', '/settings#org');
    await expect(finBox(page)).toBeVisible();
    await expect(lastOf(page, '결재선')).toHaveText(`마지막 변경: ${nameOf('tadm')} · ${ymd(line!.at)}`);
    await expect(lastOf(page, '자기 승인')).toHaveText(`마지막 변경: ${nameOf('town')} · ${ymd(self!.at)}`);
  });

  // 목업 settings.html 저장 바(liveRoleChanged → staleRoleToast ‘다른 탭에서 사용자가 바뀌었습니다(지금 이름) — 새로고침한 뒤 다시 처리하세요’ + [새로고침]) — 화면이 저장 전에 지금 사용자를 다시 묻는다(T-P4-G6S7)
  test('[BH-settings-038] 다른 탭에서 로그인 사용자가 바뀐 뒤 저장 → ‘다른 탭에서 사용자가 바뀌었습니다(지금 이름) — 새로고침한 뒤 다시 처리하세요’ + [새로고침] · 저장 안 됨 @tadm', async ({ page, accountAuth: auth }) => {
    // 저장 바의 바로 저장되는 변경(기관 정보 — 사유 창 없음)으로 본다. 결재 정책 변경은 사유 창이 먼저 뜬다
    const info0 = (await (await adm.get('/api/v1/org/info')).json()) as { name: string; rev: number };
    await open(page, auth, 'tadm', '/settings#org');
    await page.locator('#org-name').fill('E2E 다른 탭 기관');
    await page.locator('#org-dict').fill('E2E 다른 탭 사전');
    await expect(saveBar(page)).toContainText(/저장하지 않은 변경 \d+건 · 기관/);
    // 같은 브라우저(쿠키)에서 다른 사용자로 로그인 = 다른 탭에서 사용자가 바뀜
    const login = await page.context().request.post('/api/v1/auth/login', { data: { id: 'tmulti', password: testPassword() } });
    expect(login.status()).toBe(200);
    await saveBar(page).getByRole('button', { name: '저장', exact: true }).click();
    const t = toast(page, '다른 탭에서 사용자가 바뀌었습니다(지금 시험 겸임(모델러+DA)) — 새로고침한 뒤 다시 처리하세요');
    await expect(t).toBeVisible();
    await expect(t.getByRole('button', { name: '새로고침' })).toBeVisible();
    const info1 = (await (await adm.get('/api/v1/org/info')).json()) as { name: string; rev: number };
    expect(info1, '저장 안 됨').toEqual(info0);
  });

  // TP4G6S7-01 — 사유 창을 연 뒤 다른 탭에서 계정이 바뀌면, 사유 창 [저장](쓰기 직전)에서 다시 묻고 보내지 않는다. 창 · 사유 · 편집값은 그대로
  test('[BH-settings-038] 결재 정책 사유 창을 연 뒤 다른 탭에서 사용자가 바뀜 → 사유 창 [저장]에서 안내 + [새로고침] · 정책 안 바뀜 · 입력 유지 @tadm', async ({ page, accountAuth: auth }) => {
    // 앞 시험(024) 뒤 정책 = 최종 승인 켬 · 자기 승인 허용 → 자기 승인 비허용 = 조이는 변경(사유 창)
    const before = await policy(adm);
    expect(before.selfAppr).toBe(true);
    await open(page, auth, 'tadm', '/settings#org');
    await page.locator('#self-off').check();
    await saveBar(page).getByRole('button', { name: '저장', exact: true }).click();
    const dlg = page.getByRole('dialog', { name: '결재 정책 저장' });
    await dlg.getByLabel('변경 사유').fill('E2E 다른 탭 사유 창');
    // 사유 창이 열린 채 같은 브라우저(쿠키)에서 다른 사용자로 로그인
    const login = await page.context().request.post('/api/v1/auth/login', { data: { id: 'tmulti', password: testPassword() } });
    expect(login.status()).toBe(200);
    await dlg.getByRole('button', { name: '저장', exact: true }).click();
    const t = toast(page, '다른 탭에서 사용자가 바뀌었습니다(지금 시험 겸임(모델러+DA)) — 새로고침한 뒤 다시 처리하세요');
    await expect(t).toBeVisible();
    await expect(t.getByRole('button', { name: '새로고침' })).toBeVisible();
    await expect(dlg).toBeVisible();
    await expect(dlg.getByLabel('변경 사유')).toHaveValue('E2E 다른 탭 사유 창');
    await expect(page.locator('#self-off')).toBeChecked();
    const after = await policy(adm);
    expect({ ver: after.ver, selfAppr: after.selfAppr }, '정책 안 바뀜').toEqual({ ver: before.ver, selfAppr: true });
  });

  test.fixme('[BH-settings-016] 사업 종료 창 · 고른 계정을 중지하면 Admin이 0명 → ‘마지막 Admin은 중지할 수 없습니다’', async () => {
    // D-177: 마지막 Admin 행은 E2E 제외 — 단위 시험(rules projectClosePlan last_admin)으로 판정한다(F-1714)
    // 실제 흐름으로 만들 수 없음: 사업 종료는 settings · users 권한(PERMS = admin만)이 있는 사용 중 Admin만 실행하고, 실행자 본인은 중지 목록에서 빠진다
    // (packages/rules org.ts projectClosePlan stoppable = 나 제외) → 고른 계정을 모두 중지해도 실행자가 사용 중 Admin으로 남아 last_admin(350줄)에 닿지 않는다.
    // 판정은 rules 단위 시험(projectClosePlan last_admin)이 본다 — 조정자 판단 필요(행을 단위 시험 행으로 돌릴지). 마지막 Admin 부분은 rules 단위 — D-160
  });

  test('[BH-settings-047] 시스템 탭 · 대상 DBMS [영향 미리보기] → 지금 편집 중인 명명 템플릿의 미리보기 창(D-159 ⑨ — naming-preview API, 목업 ‘(목업)’ 알림 대신) @tadm', async ({ page, accountAuth: auth }) => {
    // 준비: 시스템 등록(API — 시나리오 DB에는 카탈로그 시스템이 없다, DB insert 없음)
    if ((await adm.get('/api/v1/systems/E2EN')).status() === 404) {
      const mk = await adm.post('/api/v1/systems', { headers: write('tadm'), data: { code: 'E2EN', name: 'E2E 명명', description: 'E2E 영향 미리보기', dbms: 'Oracle', dbmsVersion: '19c', schema: 'E2EN' } });
      expect(mk.status(), await mk.text()).toBe(201);
    }
    const s = (await (await adm.get('/api/v1/systems/E2EN')).json()) as { naming: { table: string; pk: string; fk: string; index: string } };
    const template = { ...s.naming, table: `TB_${s.naming.table}` };
    // 기대값 = 같은 템플릿의 서버 미리보기(표본 없이)
    const pr = await adm.post('/api/v1/systems/E2EN/naming-preview', { headers: write('tadm'), data: { template } });
    expect(pr.status(), await pr.text()).toBe(200);
    const rows = ((await pr.json()) as { rows: { sample: number; before: string; after: string; changed: boolean }[] }).rows;
    const changed = rows.filter((r) => r.changed);
    const samples = new Set(rows.map((r) => r.sample)).size;
    expect(changed.length, '테이블 이름이 바뀌는 표본').toBeGreaterThan(0);
    await open(page, auth, 'tadm', '/settings?sys=E2EN#sys');
    await page.locator('#nm-table').fill(template.table);
    await page.getByRole('button', { name: '영향 미리보기' }).click();
    const dlg = page.getByRole('dialog', { name: '영향 미리보기 — 명명 템플릿' });
    await expect(dlg).toBeVisible();
    await expect(dlg.locator('#imp-sum')).toHaveText(`표본 ${samples}개 중 이름이 바뀌는 대상 ${changed.length}개`);
    await expect(dlg.locator('tbody tr')).toHaveCount(changed.length);
    await expect(dlg.locator('tbody tr').first().locator('td').nth(1)).toHaveText(changed[0]!.before);
    await expect(dlg.locator('tbody tr').first().locator('td').nth(2)).toHaveText(changed[0]!.after);
    await dlg.getByRole('button', { name: '닫기' }).click();
    await expect(dlg).toHaveCount(0);
    // 미리보기는 저장하지 않는다 — 시스템의 명명 템플릿 그대로
    expect(((await (await adm.get('/api/v1/systems/E2EN')).json()) as { naming: { table: string } }).naming.table).toBe(s.naming.table);
  });
  // BH-settings-051 옛 fixme(‘(목업)’ 알림)는 지웠다 — 실제 [용어로 추가] 창 시험 p5-406-model-w2.spec.ts [PH-R05][BH-settings-051]로 대체(D-177 · F-1714)
});
