// T-P4-204 — 마이페이지 ② 내 신청 · 내 작업 · 알림 설정 · 환경 · 저장 막대 · 단축키 · 떠나기 · 복구 사본 + 모든 화면 표 밀도 · 테마 + 로그인 뒤 시작 화면 E2E.
// 기대 근거(목업 = 사양): docs/ux/mockups/mypage.html 50 ~ 60 · 70 ~ 75 · 96 ~ 110 · 150 ~ 166 · 205 ~ 283 · 315 ~ 353줄, login.html 63줄 go() +
//   docs/impl/trace/behaviors/mypage.json · _shell.json 077 · login.json 038 · 041 행 문장.
// - 실제 브라우저 · 실제 API. 서버 자료는 API로만 만든다(DB 직접 쓰기 없음). 파일 시작에 DB를 시드 TEMPLATE으로 되돌린다.
// - 복구 사본은 설계상 이 브라우저(IndexedDB neodb-recover)에만 있다 — 모델 화면이 보관하는 것과 같은 꼴의 사본을 브라우저 저장소에 넣어 둔다(서버 DB가 아님).
// - 연락처 · 표시 이름 저장(058 프로필 오류 · 060 연락처 감사 · 새 메일 주소)은 T-P4-203b(F-1441 · F-1461) 서버 API로.
import { randomUUID } from 'node:crypto';
import { expect, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { apiLogin, pageAs } from '../fixtures/p3cov-data';
import pg from 'pg';
import { databaseUrl, resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { mkArea, mkSystem } from '../fixtures/area-admin-data';
import { collabEnvProblem, loginWith, startFixedCollab, testPassword } from '../scenarios/support';
import { auditItems, eventually, mailToMailpit, seedMail } from '../fixtures/p4-307-data';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { findMail, waitForMail } from '../fixtures/mailpit';
import { CollabClient, sidOf, stopCollab, waitUntil, type CollabHandle } from '../scenarios/collab-server';
import { addEntity, addView, transactAtomic } from '../../packages/model-doc/src/index';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial', timeout: 150_000 });

// 복구 사본 상태(TP4204-04)가 지금 서버 작업본(공동 편집 문서)을 읽는다 — collab은 이 파일이 띄운다(global-search.spec과 같은 꼴).
// afterAll은 등록 순서대로 — collab 종료를 DB 복원(resetScenarioBeforeAll의 afterAll)보다 먼저
let collab: CollabHandle | null = null;
test.afterAll('collab 끄기', async () => {
  const h = collab;
  collab = null;
  await stopCollab(h);
});
resetScenarioBeforeAll();
test.beforeAll('collab 띄우기', async () => {
  test.setTimeout(150_000);
  expect(collabEnvProblem()).toBeNull();
  collab = await startFixedCollab();
});


const ctxs: APIRequestContext[] = [];
const pages: Page[] = [];
/** 시험 안에서 연 화면 — 그 시험이 끝나면 닫는다(G6 P6 붕괴: 파일 끝까지 쌓이면 렌더러 · 작업 프로세스가 죽는다). beforeAll에서 연 공용 화면만 afterAll에서 닫는다 */
const testPages: Page[] = [];
let inTest = false;
const track = (p: Page): void => void (inTest ? testPages : pages).push(p);
/** 다음 시험에 넘기는 화면 — 시험 끝에 닫지 않고 파일 끝(afterAll)까지 둔다 */
const keep = (p: Page): Page => {
  const i = testPages.indexOf(p);
  if (i >= 0) pages.push(...testPages.splice(i, 1));
  return p;
};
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
async function as(browser: Browser, baseURL: string, id: string, url = '/mypage'): Promise<Page> {
  const p = await pageAs(browser, baseURL, id);
  track(p);
  await p.goto(url);
  await p.waitForLoadState('networkidle');
  return p;
}
test.afterAll(async () => {
  for (const p of pages.splice(0)) await p.context().close().catch(() => undefined);
  for (const c of ctxs.splice(0)) await c.dispose().catch(() => undefined);
});

const toast = (p: Page, text: string | RegExp) => p.locator('#toasts .toast').filter({ hasText: text }).first();
const panel = (p: Page) => p.getByRole('tabpanel');
let seq = 0;
const LET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const S = Date.now().toString(36).slice(-3).toUpperCase();
function word(): { name: string; abbr: string } {
  const n = seq++;
  const a = LET[Math.floor(n / 26) % 26]! + LET[n % 26]!;
  return { name: `마이${S}${a}`, abbr: `M${S}${a}` }; // 영문약어 6자 이하(검수 기준 v3)
}
interface Doc {
  id: string;
  rev: number;
  step: string;
}
async function mkDoc(c: APIRequestContext, title: string): Promise<Doc> {
  const w = word();
  const r = await c.post('/api/v1/approvals', {
    headers: { 'Idempotency-Key': randomUUID() },
    data: { type: 'dict', basket: `p4204-${randomUUID()}`, title, why: 'T-P4-204 시험 신청', items: [{ key: 'k0', kind: 'word', op: 'add', name: w.name, abbr: w.abbr, after: { eng: 'My Word' } }] },
    timeout: 120_000,
  });
  expect(r.status(), `${title} 신청 — ${await r.text()}`).toBe(201);
  return (await r.json()) as Doc;
}
async function mineOf(c: APIRequestContext): Promise<Array<{ id: string; step: string; title: string; createdAt: string }>> {
  const r = await c.get('/api/v1/approvals?box=mine&limit=200');
  expect(r.status()).toBe(200);
  return ((await r.json()) as { items: Array<{ id: string; step: string; title: string; createdAt: string }> }).items;
}
async function noticesOf(c: APIRequestContext): Promise<Array<{ title: string; body: string; href: string }>> {
  const r = await c.get('/api/v1/notifications');
  expect(r.status(), await r.text()).toBe(200);
  return ((await r.json()) as { items: Array<{ title: string; body: string; href: string }> }).items;
}

/* ───────────── 내 신청 ───────────── */

const MARK = '<b>굵게</b>';
test('[BH-mypage-031][BH-mypage-032][BH-mypage-034][MS-mypage-2] 내 신청 — 요약(사용자 메뉴와 같은 셈) · 최근 5건 · 글자로만 · 나머지 안내 · [열기] · 모두 보기', async ({ browser, baseURL }) => {
  const c = await api(baseURL!, 'tmodin');
  for (let i = 0; i < 6; i++) await mkDoc(c, i === 5 ? `${MARK} 내 신청 ${i}` : `내 신청 ${i}`);
  const all = await mineOf(c);
  expect(all.length).toBeGreaterThanOrEqual(6);
  const n = (...s: string[]) => all.filter((d) => s.includes(d.step)).length;
  const p = await as(browser, baseURL!, 'tmodin', '/mypage#mine');
  await expect(p.getByRole('tab', { name: '내 신청' })).toHaveAttribute('aria-selected', 'true');
  await expect(p.locator('#mine-sum')).toHaveText(`내 신청 ${all.length}건 · 진행 중 ${n('da', 'biz', 'final')} · 보완 필요 ${n('rejected', 'withdrawn')} · 완료 ${n('done')} · 최근 신청 순`);
  await expect(p.locator('#mine-body tr')).toHaveCount(5);
  // 031 — 제목은 글자로만(마크업 그대로 보이고 요소가 생기지 않음)
  await expect(p.locator('#mine-body')).toContainText(`${MARK} 내 신청 5`);
  await expect(p.locator('#mine-body b')).toHaveCount(0);
  // 032
  await expect(p.locator('#mine-more')).toHaveText(`최근 5건만 보여 줍니다 — 나머지 ${all.length - 5}건은 결재함에서`);
  // 034
  await expect(p.getByRole('link', { name: '결재함 › 내 신청에서 모두 보기' })).toHaveAttribute('href', '/approvals?box=mine');
  const first = (await p.locator('#mine-body tr').first().locator('td').first().textContent())!.trim();
  await p.locator('#mine-body tr').first().getByRole('link', { name: `${first} 열기` }).click();
  await expect(p).toHaveURL((u) => u.pathname === '/approvals' && u.searchParams.get('box') === 'mine' && u.searchParams.get('doc') === first);
});

test('[BH-mypage-033][BH-mypage-036] 신청 · 작업이 없는 사람 — ‘신청한 문서가 없습니다’ · ‘아직 작업이 없습니다’', async ({ browser, baseURL }) => {
  const p = await as(browser, baseURL!, 'tview', '/mypage#mine');
  await expect(p.locator('#mine-body')).toHaveText('신청한 문서가 없습니다');
  await p.getByRole('tab', { name: '내 작업' }).click();
  await expect(p.locator('#work-body')).toHaveText('아직 작업이 없습니다');
});

/* ───────────── 내 작업 ───────────── */

test('[BH-mypage-035][BH-mypage-037] 내 작업 — 내가 만든 결재 문서 최신순(일시 · 구분 · 작업 · 상태 · [열기]) · 글자로만 · 안내의 ‘결재함’', async ({ browser, baseURL }) => {
  const c = await api(baseURL!, 'tmodin');
  const all = await mineOf(c);
  const newest = [...all].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]!;
  const p = await as(browser, baseURL!, 'tmodin', '/mypage#work');
  await expect(p.getByRole('tab', { name: '내 작업' })).toHaveAttribute('aria-selected', 'true');
  await expect(panel(p).getByText('내가 만든 결재 문서·엑셀 묶음·후보 등록·설정 변경을 시간순으로 모았습니다.')).toBeVisible();
  const rows = p.locator('#work-body tr');
  await expect(rows).toHaveCount(all.length);
  const top = rows.first();
  await expect(top.locator('td').nth(1)).toHaveText('사전 신청');
  await expect(top.locator('td').nth(2)).toHaveText(`${newest.title} ${newest.id}`);
  await expect(top.locator('td').nth(3)).toHaveText('DA 승인');
  await expect(top.getByRole('link')).toHaveAttribute('href', `/approvals?box=mine&doc=${newest.id}`);
  await expect(p.locator('#work-body b')).toHaveCount(0);
  await expect(p.locator('#work-body')).toContainText(MARK);
  await panel(p).getByRole('link', { name: '결재함', exact: true }).click();
  await expect(p).toHaveURL((u) => u.pathname === '/approvals');
});

/* ───────────── 알림 설정 ───────────── */

test('[BH-mypage-038][BH-mypage-039][MS-mypage-3] 알림 설정 — 종류별 행 · 필수 · ‘—’ · 끈 종류 안내 · 모두 켜면 ‘모든 앱 알림 받음’', async ({ browser, baseURL }) => {
  const p = await as(browser, baseURL!, 'tmodin', '/mypage#notify');
  await expect(p.getByRole('tab', { name: '알림 설정' })).toHaveAttribute('aria-selected', 'true');
  const row = (name: string) => p.locator('#nt-body tr').filter({ has: p.locator('td:first-child', { hasText: name }) });
  await expect(p.locator('#nt-body tr')).toHaveCount(6);
  // 메일 필수 종류 — 앱 · 메일 모두 체크 · 비활성 + ‘필수’
  const appr = row('결재 요청 (내 차례)');
  await expect(appr.getByRole('checkbox', { name: '결재 요청 (내 차례) 앱 알림' })).toBeChecked();
  await expect(appr.getByRole('checkbox', { name: '결재 요청 (내 차례) 앱 알림' })).toBeDisabled();
  await expect(appr.getByRole('checkbox', { name: '결재 요청 (내 차례) 메일(정책상 필수)' })).toBeDisabled();
  await expect(appr).toContainText('필수');
  // 메일 선택 — 체크 가능 · 메일 없음 — ‘—’
  await expect(row('내 신청 결과').getByRole('checkbox', { name: /^내 신청 결과.* 메일$/ })).toBeEnabled();
  await expect(row('참조').locator('td').nth(2)).toHaveText('—');
  // 039 — 끄고 저장 → ‘앱 알림 끔: 참조’
  await p.getByRole('checkbox', { name: '참조 앱 알림' }).uncheck();
  await p.locator('#sb-save').click();
  await expect(toast(p, '저장했습니다 — 알림 설정')).toBeVisible();
  await expect(p.locator('#nt-state')).toHaveText('앱 알림 끔: 참조');
  await p.reload();
  await expect(p.locator('#nt-state')).toHaveText('앱 알림 끔: 참조');
  await expect(p.getByRole('checkbox', { name: '참조 앱 알림' })).not.toBeChecked();
  await p.getByRole('checkbox', { name: '참조 앱 알림' }).check();
  await p.locator('#sb-save').click();
  await expect(p.locator('#nt-state')).toHaveText('모든 앱 알림 받음');
});

test('[BH-mypage-040] 앱 알림을 끈 종류(내 신청 결과)는 새 알림이 오지 않는다 — 다시 켜면 온다', async ({ browser, baseURL }) => {
  // ‘내 신청 결과’ 알림 = 내 역할 변경 요청을 Admin이 거절할 때(서버 orgNotify kind res). 지금 사양(T-P5-002 · BH-settings-122 · 목업 settings.html 772줄):
  // 제목 ‘역할 변경 요청 거절 — {역할}’ · href /mypage · 본문 = 요청 제목 · 거절 사유. 두 요청은 거절 사유(본문 끝)로 구분한다(T-P5-G6F3)
  const me = await api(baseURL!, 'tmodin');
  const adm = await api(baseURL!, 'tadm');
  const requestAndReject = async (why: string): Promise<string> => {
    const r = await me.post('/api/v1/me/role-request', { headers: { 'Idempotency-Key': randomUUID() }, data: { want: 'role', role: 'da', why } });
    expect(r.status(), `역할 변경 요청 — ${await r.text()}`).toBe(201);
    const req = ((await r.json()) as { request: { id: string; no: string; rev: number } }).request;
    const rejectWhy = `T-P4-204 거절 시험 ${req.no} ${randomUUID().slice(0, 8)}`;
    const x = await adm.post(`/api/v1/admin-requests/${req.id}/reject`, { headers: { 'If-Match': String(req.rev) }, data: { why: rejectWhy } });
    expect(x.status(), `${req.no} 거절 — ${await x.text()}`).toBe(200);
    return rejectWhy;
  };
  const p = await as(browser, baseURL!, 'tmodin', '/mypage#notify');
  const res = p.getByRole('checkbox', { name: '내 신청 결과 (승인·반려·회수) 앱 알림' });
  await res.uncheck();
  await p.locator('#sb-save').click();
  await expect(p.locator('#nt-state')).toHaveText('앱 알림 끔: 내 신청 결과');
  const off = await requestAndReject('알림 끔 동안의 요청');
  // 켜고 나서 거절된 것은 온다(대조) — 끈 동안의 것은 오지 않았다
  await res.check();
  await p.locator('#sb-save').click();
  await expect(p.locator('#nt-state')).toHaveText('모든 앱 알림 받음');
  const on = await requestAndReject('알림 켬 동안의 요청');
  // 거절 알림은 고유한 거절 사유(본문 끝)로 찾는다 — 켬 동안 1건 · 끔 동안 0건(F-1718)
  const byWhy = (list: Array<{ title: string; body: string; href: string }>, why: string) => list.filter((x) => x.body.endsWith(` · ${why}`));
  await expect.poll(async () => byWhy(await noticesOf(me), on).length, { timeout: 30_000 }).toBe(1);
  const [hit] = byWhy(await noticesOf(me), on);
  // 켬 알림 전체 제목(역할 DA 요청 — 목업 settings.html 772줄 ‘역할 변경 요청 거절 — {역할}’) · 링크를 따로 단언
  expect(hit!.title, '거절 알림 제목').toBe('역할 변경 요청 거절 — DA 추가');
  expect(hit!.href, '거절 알림 링크').toBe('/mypage');
  expect(byWhy(await noticesOf(me), off), '끈 동안 거절된 요청의 알림은 없다').toEqual([]);
  // 끈 동안의 요청 사유 · 거절 사유가 어떤 알림에도 없다(다른 모양으로 와도 잡는다)
  expect((await noticesOf(me)).filter((x) => x.body.includes(off)), '끈 동안 거절 사유가 담긴 알림 없음').toEqual([]);
});

test('[BH-mypage-035] 감사 로그를 볼 수 있는 사람(tda)의 설정 · 관리 기록 — 내가 한 것만 · [열기] = 감사 로그', async ({ browser, baseURL }) => {
  // tda가 남긴 감사 기록이 있게 — 신청 하나를 반려해 둔다(결재 처리도 감사 로그에 남는다)
  const tm = await api(baseURL!, 'tmodin');
  const d = await mkDoc(tm, '감사 기록용 반려 시험');
  const adm = await api(baseURL!, 'tda');
  const rj = await adm.post(`/api/v1/approvals/${d.id}/reject`, { headers: { 'If-Match': String(d.rev) }, data: { why: 'T-P4-204 반려 시험' } });
  expect(rj.status(), await rj.text()).toBe(200);
  const p = await as(browser, baseURL!, 'tda', '/mypage#work');
  const audits = await adm.get('/api/v1/audit/events?limit=100');
  expect(audits.status()).toBe(200);
  const mine = ((await audits.json()) as { items: Array<{ act: string; actor: { id: string | null }; target: string }> }).items.filter((x) => x.actor.id === 'tda');
  const rows = p.locator('#work-body tr').filter({ has: p.locator('td:nth-child(2)', { hasText: '설정·관리' }) });
  await expect(rows).toHaveCount(mine.length);
  expect(mine.length).toBeGreaterThan(0);
  await expect(rows.first().locator('td').nth(2)).toHaveText(`${mine[0]!.act} · ${mine[0]!.target}`);
  await expect(rows.first().locator('td').nth(3)).toHaveText('기록됨');
  await expect(rows.first().getByRole('link')).toHaveAttribute('href', '/audit');
  // 감사 로그 권한이 없는 tmodin은 감사 목록을 부르지 않는다(PERMS audit.view)
  const q = await as(browser, baseURL!, 'tmodin', '/');
  const asked: string[] = [];
  q.on('request', (r) => asked.push(new URL(r.url()).pathname));
  await q.goto('/mypage#work');
  await expect(q.locator('#work-body tr').first()).toBeVisible();
  expect(asked).not.toContain('/api/v1/audit/events');
});

/* ───────────── 저장 막대 · 단축키 · 떠나기 ───────────── */

test('[BH-mypage-055][BH-mypage-056][BH-mypage-057][BH-mypage-061] 저장 막대 — N건 · 탭 표시 · 주 버튼 하나 · 변경 보기 · Esc · 되돌리기 · Ctrl+S(없으면 안내)', async ({ browser, baseURL }) => {
  const p = await as(browser, baseURL!, 'tmodin', '/mypage#notify');
  const bar = p.locator('#setbar') /* 숨은 동안은 접근성 트리에 없다 */;
  await expect(bar).not.toHaveClass(/\bshow\b/);
  // 061 — 바뀐 값이 없으면 안내만
  await p.keyboard.press('Control+s');
  await expect(toast(p, '바뀐 내용이 없습니다')).toBeVisible();
  await p.getByRole('checkbox', { name: '참조 앱 알림' }).uncheck();
  await expect(bar).toHaveClass(/\bshow\b/);
  await expect(p.locator('#sb-msg')).toHaveText('저장하지 않은 변경 1건 · 알림 설정');
  const tab = p.getByRole('tab', { name: /^알림 설정/ });
  await expect(tab).toHaveAttribute('title', '저장하지 않은 변경 1건');
  // 원래 값으로 되돌리면 사라짐
  await p.getByRole('checkbox', { name: '참조 앱 알림' }).check();
  await expect(bar).not.toHaveClass(/\bshow\b/);
  await expect(tab).not.toHaveAttribute('title', /.+/);
  await p.getByRole('checkbox', { name: '참조 앱 알림' }).uncheck();
  // 055 — 막대가 떠 있는 동안 [비밀번호 변경]은 보조 버튼
  await p.getByRole('tab', { name: '보안' }).click();
  await expect(p.getByRole('button', { name: '비밀번호 변경' })).not.toHaveClass(/\bprimary\b/);
  // 056 — 변경 보기 · Esc(버튼으로 초점) · 바깥 클릭
  await p.locator('#sb-diff').click();
  const pop = p.getByRole('dialog', { name: '저장하지 않은 변경' });
  await expect(pop).toContainText('저장하지 않은 변경 1건');
  await expect(pop.locator('li')).toHaveText('알림 설정 · 알림 받기 · 참조 앱 알림 켬 → 끔');
  await p.keyboard.press('Escape');
  await expect(pop).toBeHidden();
  await expect(p.locator('#sb-diff')).toBeFocused();
  await p.locator('#sb-diff').click();
  await expect(pop).toBeVisible();
  await p.locator('.mp-head').click();
  await expect(pop).toBeHidden();
  // 057 — 되돌리기
  await p.locator('#sb-revert').click();
  await expect(toast(p, '마지막 저장값으로 되돌렸습니다')).toBeVisible();
  await expect(bar).not.toHaveClass(/\bshow\b/);
  await expect(p.getByRole('button', { name: '비밀번호 변경' })).toHaveClass(/\bprimary\b/);
  await p.getByRole('tab', { name: /^알림 설정/ }).click();
  await expect(p.getByRole('checkbox', { name: '참조 앱 알림' })).toBeChecked();
});

test('[BH-mypage-059][BH-mypage-061] Ctrl+S = [저장] — 토스트 · ‘저장됨 · HH:MM’ 2.5초 뒤 사라짐 · 열린 탭으로 초점', async ({ browser, baseURL }) => {
  const p = await as(browser, baseURL!, 'tmodin', '/mypage#notify');
  await p.getByRole('checkbox', { name: '참조 앱 알림' }).uncheck();
  await p.locator('#sb-save').focus();
  await p.keyboard.press('Control+s');
  await expect(toast(p, '저장했습니다 — 알림 설정')).toBeVisible();
  await expect(p.locator('#sb-msg')).toHaveText(/^저장됨 · \d\d:\d\d$/);
  await expect(p.getByRole('tab', { name: '알림 설정' })).toBeFocused();
  await expect(p.locator('#setbar') /* 숨은 동안은 접근성 트리에 없다 */).not.toHaveClass(/\bshow\b/, { timeout: 5000 });
  await p.getByRole('checkbox', { name: '참조 앱 알림' }).check();
  await p.locator('#sb-save').click();
  await expect(p.locator('#nt-state')).toHaveText('모든 앱 알림 받음');
});

test('[BH-mypage-062] 저장하지 않은 변경이 있는 채 떠나면 브라우저의 떠나기 확인 창', async ({ browser, baseURL }) => {
  const p = await as(browser, baseURL!, 'tmodin', '/mypage#notify');
  await p.getByRole('checkbox', { name: '참조 앱 알림' }).uncheck();
  await p.locator('body').click({ position: { x: 5, y: 5 } }); // 떠나기 확인은 사용자 동작이 있었던 페이지에서만 뜬다
  const dialog = p.waitForEvent('dialog');
  await p.close({ runBeforeUnload: true });
  const d = await dialog;
  expect(d.type()).toBe('beforeunload');
  await d.dismiss();
  await expect(p.getByRole('checkbox', { name: '참조 앱 알림' })).not.toBeChecked();
  await p.getByRole('checkbox', { name: '참조 앱 알림' }).check();
});

type Prof = { dispName: string; phone: string; mail: string; rev: number };
async function profOf(c: APIRequestContext): Promise<Prof> {
  const r = await c.get('/api/v1/me/profile');
  expect(r.status(), await r.text()).toBe(200);
  return (await r.json()) as Prof;
}

test('[BH-mypage-058] 저장 때 프로필 오류가 있으면 아무것도 저장하지 않고 프로필 첫 오류 칸에 초점 · 오류 N건 토스트', async ({ browser, baseURL }) => {
  const c = await api(baseURL!, 'tmodin');
  const before = await profOf(c);
  const prefs0 = await (await c.get('/api/v1/notify-prefs')).json() as { appOff: string[]; rev: number };
  const p = await as(browser, baseURL!, 'tmodin', '/mypage#notify');
  // 알림 설정도 바꿔 둔다 — 프로필 오류가 있으면 이것도 저장하지 않는다
  await p.getByRole('checkbox', { name: '참조 앱 알림' }).uncheck();
  await p.getByRole('tab', { name: '프로필' }).click();
  const disp = p.getByLabel('표시 이름', { exact: true });
  const phone = p.getByLabel('전화번호', { exact: true });
  await expect(disp).toHaveValue(before.dispName);
  await disp.fill('');
  await phone.fill('010-12');
  await expect(phone).toHaveValue('010-12');
  await p.getByRole('tab', { name: /^알림 설정/ }).click();
  await expect(p.locator('#sb-msg')).toHaveText('저장하지 않은 변경 3건 · 프로필, 알림 설정');
  await p.locator('#sb-save').click();
  await expect(toast(p, '저장하지 않았습니다 — 프로필의 오류 2건을 고쳐 주세요')).toBeVisible();
  // 프로필 탭을 열고 첫 오류 칸(표시 이름)에 초점 · 칸 아래 문구 · aria-invalid
  await expect(p.getByRole('tab', { name: /^프로필/ })).toHaveAttribute('aria-selected', 'true');
  await expect(disp).toBeFocused();
  await expect(p.locator('#p-disp-e')).toHaveText('표시 이름을 입력하세요');
  await expect(p.locator('#p-phone-e')).toHaveText('전화번호 형식이 맞지 않습니다 (예: 010-1234-5678, 02-123-4567)');
  await expect(disp).toHaveAttribute('aria-invalid', 'true');
  await expect(phone).toHaveAttribute('aria-describedby', 'p-phone-e');
  // 아무것도 저장하지 않음 — 서버 값 그대로(프로필 rev · 알림 설정)
  expect(await profOf(c)).toEqual(before);
  const prefs1 = await (await c.get('/api/v1/notify-prefs')).json() as { appOff: string[]; rev: number };
  expect(prefs1).toEqual(prefs0);
  // 막대는 그대로(3건), 되돌리기로 정리
  await expect(p.locator('#sb-msg')).toHaveText('저장하지 않은 변경 3건 · 프로필, 알림 설정');
  await p.locator('#sb-revert').click();
  await expect(p.locator('#p-disp-e')).toHaveText('');
  await expect(disp).toHaveValue(before.dispName);
});

/** 결재 알림 보낼 줄(notify.mails) 읽기 — 이 worktree 시나리오 DB에서 SELECT만(쓰기 없음). 그 문서 id로 시작하는 제목의 줄 */
async function mailRowsOf(docId: string): Promise<Array<{ toUser: string; toAddr: string; status: string }>> {
  const c = new pg.Client({ connectionString: databaseUrl() });
  await c.connect();
  try {
    const r = await c.query<{ toUser: string; toAddr: string; status: string }>(
      'select to_user as "toUser", to_addr as "toAddr", status from notify.mails where starts_with(subject, $1) order by id', [docId]);
    return r.rows;
  } finally {
    await c.end();
  }
}

test('[BH-mypage-060] 연락처가 바뀐 채 저장하면 감사 로그 ‘내 연락처 수정’ · 결재 알림 메일이 새 주소로', async ({ browser, baseURL }) => {
  test.setTimeout(300_000);
  // 결재 알림을 받는 사람 = 사전 신청 DA 차례 결재자(tda2 — p4-307 DA_TURN). tda2가 마이페이지에서 연락처를 바꾼 뒤 tmod가 신청하면 새 주소로만 와야 한다
  const who = 'tda2';
  const admin = await api(baseURL!, 'tadm'); // 감사 로그 보기(audit.view) · 메일 설정
  const me = await api(baseURL!, who);
  const before = await profOf(me);
  expect(before.mail, '시드 메일').toBe(seedMail(who));
  const newMail = `${who}.new${S.toLowerCase()}@test.localhost`;
  const p = await as(browser, baseURL!, who);
  const mail = p.getByLabel('이메일', { exact: true });
  await expect(mail).toHaveValue(before.mail);
  await p.getByLabel('전화번호', { exact: true }).fill('0212345678');
  await mail.fill(newMail.toUpperCase());
  await p.locator('#sb-save').click();
  await expect(toast(p, `저장했습니다 — 표시 이름 ‘${before.dispName}’ · 연락처`)).toBeVisible();
  // 저장값 그대로 화면에(메일 소문자)
  await expect(mail).toHaveValue(newMail);
  await expect(p.getByLabel('전화번호', { exact: true })).toHaveValue('02-1234-5678');
  // 감사 — ‘내 연락처 수정’ · 대상(누가 · 무엇)
  const a = (await auditItems(admin, '내 연락처 수정')).find((x) => x.act === '내 연락처 수정' && String(x.target).includes(`(${who})`));
  expect(a, '감사 ‘내 연락처 수정’').toBeTruthy();
  // 감사 목록은 바뀐 칸 이름만 싣는다(값 이전/이후는 서버 통합 시험 p4-203b가 본다) — 비밀 값 없음
  expect(a!.result).toBe('ok');
  expect([...(a!.changed as string[])].sort()).toEqual(['mail', 'phone']);
  // 화면 › 감사 로그에도 보인다(감사 로그를 볼 수 있는 tadm 화면)
  const ap = await as(browser, baseURL!, 'tadm', '/audit');
  await expect(ap.getByText('내 연락처 수정').first()).toBeVisible();
  // 실제 결재 알림 — worker(outbox → 메일) · Mailpit. 메일을 켜고 tmod가 사전 신청하면 DA 차례 결재자 tda2에게 ‘결재 요청’ 메일
  const worker = await startImportWorker();
  try {
    await mailToMailpit(admin);
    const since = new Date(Date.now() - 2_000);
    const tm = await api(baseURL!, 'tmod');
    const doc = await mkDoc(tm, '연락처 변경 뒤 결재 알림 시험');
    expect(doc.step).toBe('da');
    const subject = `${doc.id} 사전 신청 — DA 승인 차례`;
    // 새 주소로 왔다(worker 시작 직후 깨우기를 놓치면 1분 cron 안전망 — 90초)
    const got = await waitForMail({ to: newMail, subject, since }, { timeoutMs: 90_000 });
    expect(got.subject).toBe(subject);
    // 고정 대기 없이(TP4203b-03): 이 결재 사건의 보낼 줄(notify.mails — 사건 하나의 받는 사람 줄은 한 트랜잭션에 들어간다)이 모두
    // 보냄 · 실패로 확정될 때까지(재시도 대기 queued가 남지 않게) 읽기 전용으로 본 뒤에 옛 주소 0통을 단언한다
    const rows = await eventually(() => mailRowsOf(doc.id), (rs) => rs.length > 0 && rs.every((r) => r.status !== 'queued'), `${doc.id} 결재 알림 발송 처리 끝`, 120_000, 1_000);
    expect(rows.filter((r) => r.toUser === who).map((r) => [r.toAddr, r.status]), '바뀐 사람의 줄은 새 주소로 보냄').toEqual([[newMail, 'sent']]);
    expect(rows.filter((r) => r.toAddr === before.mail), '옛 주소로 넣은 줄').toEqual([]);
    // 보낸 줄은 모두 Mailpit에 도착(SMTP 수락 = 보냄) — 그 뒤 옛 주소로는 한 통도 없다
    const sent = rows.filter((r) => r.status === 'sent').length;
    await eventually(() => findMail({ subject: doc.id, since }), (ms) => ms.length >= sent, `${doc.id} 보낸 메일 ${sent}통 도착`, 30_000, 500);
    expect(await findMail({ to: before.mail, subject: doc.id, since }), '옛 주소로 간 결재 알림').toEqual([]);
  } finally {
    stopImportWorker(worker);
  }
  // 되돌린다(뒤 시험이 시드 메일을 본다)
  const now = await profOf(me);
  const back = await me.put('/api/v1/me/profile', { headers: { 'if-match': String(now.rev) }, data: { dispName: before.dispName, phone: before.phone, mail: before.mail } });
  expect(back.status(), await back.text()).toBe(200);
});

/* ───────────── 환경 · 모든 화면 표 밀도 · 테마 ───────────── */

test('[BH-mypage-051][BH-mypage-052][BH-mypage-063][BH-_shell-077] 테마 · 표 밀도 · 캔버스 밀도 — 바로 적용(입력 중 값 유지) · 저장 · 토스트 · 모든 화면에', async ({ browser, baseURL }) => {
  const p = await as(browser, baseURL!, 'tmod', '/mypage#notify');
  const html = p.locator('html');
  await p.getByRole('checkbox', { name: '참조 앱 알림' }).uncheck();
  await p.getByRole('tab', { name: '환경' }).click();
  await expect(panel(p).getByText('이 탭의 설정은 고르면 바로 적용됩니다. 저장할 필요가 없습니다.')).toBeVisible();
  const seg = (g: string, b: string) => p.getByRole('group', { name: g }).getByRole('button', { name: b });
  // 051
  await expect(seg('테마', '라이트')).toHaveAttribute('aria-pressed', 'true');
  await seg('테마', '다크').click();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await expect(seg('테마', '다크')).toHaveAttribute('aria-pressed', 'true');
  await expect(toast(p, '테마를 ‘다크’로 바꿨습니다')).toBeVisible();
  await expect(p.locator('#sb-msg'), '새로고침 없음 — 입력 중인 값 그대로').toHaveText('저장하지 않은 변경 1건 · 알림 설정');
  // 052
  await seg('표 밀도', '촘촘 32').click();
  await expect(html).toHaveAttribute('data-density', 'compact');
  await expect(seg('표 밀도', '촘촘 32')).toHaveAttribute('aria-pressed', 'true');
  await expect(toast(p, '표 밀도를 ‘촘촘 32’ 높이로 바꿨습니다 — 목록 · 표(모델 표 보기 · 속성 그리드 포함)에 바로 적용됩니다')).toBeVisible();
  // 063 — 표 밀도와 따로
  await seg('캔버스 밀도', '넓게 24').click();
  await expect(html).toHaveAttribute('data-cv-density', 'comfy');
  await expect(html).toHaveAttribute('data-density', 'compact');
  await expect(seg('캔버스 밀도', '넓게 24')).toHaveAttribute('aria-pressed', 'true');
  await expect(toast(p, '캔버스 밀도를 ‘넓게 24px’ 높이로 바꿨습니다 — 모델 화면의 엔터티 속성 줄에 적용됩니다')).toBeVisible();
  expect(await p.evaluate(() => localStorage.getItem('neodb-cv-density'))).toBe('comfy');
  await p.getByRole('tab', { name: /^알림 설정/ }).click();
  await p.locator('#sb-revert').click();
  // _shell-077 — 다른 화면 · 다음 방문에도 저장된 표 밀도 · 테마로(한 줄 높이 --row = 32px)
  for (const url of ['/', '/dictionary', '/approvals']) {
    await p.goto(url);
    await expect(html).toHaveAttribute('data-density', 'compact');
    await expect(html).toHaveAttribute('data-theme', 'dark');
    expect(await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--row').trim()), `${url} 한 줄 높이`).toBe('32px');
  }
  await p.goto('/mypage#env');
  await seg('표 밀도', '넓게 44').click();
  await p.goto('/dictionary');
  expect(await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--row').trim())).toBe('44px');
  await p.goto('/mypage#env');
  await seg('표 밀도', '기본 36').click();
  await expect(seg('표 밀도', '기본 36')).toHaveAttribute('aria-pressed', 'true');
  // _shell-077 — 기본 밀도도 저장돼 다른 화면에서 실제 한 줄 높이 --row = 36px(TP4G6S9-04 — data-density만 보지 않는다)
  await p.goto('/approvals');
  await expect(html).toHaveAttribute('data-density', 'default');
  expect(await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--row').trim()), '/approvals 기본 밀도 한 줄 높이').toBe('36px');
  await p.goto('/mypage#env');
  await seg('테마', '라이트').click();
  await expect(html).toHaveAttribute('data-theme', 'light');
  // 063 — 실제 모델 화면 엔터티 속성 줄 높이(F-1462). 영역 · 작업본은 API · 공동 편집 서버로 만든다(DB 직접 쓰기 없음)
  const adm = await api(baseURL!, 'tadm');
  await erp(adm);
  const area = await mkArea(adm, 'ERP', { name: `밀도${S}`, owner: 'tmod' });
  const vr = await p.request.get(`/api/v1/areas/${area}/versions`);
  expect(vr.status(), await vr.text()).toBe(200);
  const ver = ((await vr.json()) as { items: Array<{ ver: number; state: string }> }).items.find((x) => x.state === 'edit')!.ver;
  const cc = await CollabClient.open({ url: collab!.url, name: `model:${area}:${ver}`, sid: await sidOf(p.context()) });
  try {
    transactAtomic(cc.doc, (w) => {
      const at = (id: string, name: string, phys: string, pk = false) => ({ id, name, phys, type: 'V', len: 10, scale: null, pk, nn: pk, dom: null, desc: '' });
      addEntity(w, { id: 'e-den', name: '밀도', phys: 'DEN', attrs: [at('a-1', '번호', 'NO', true), at('a-2', '이름', 'NM'), at('a-3', '비고', 'RMK')] });
      addView(w, { id: 'all', name: '전체', pos: [{ entity: 'e-den', x: 160, y: 320 }] });
    });
    await waitUntil(() => cc.acked > 0, 20_000, '밀도 시험 모델 저장 ACK');
  } finally {
    cc.destroy();
  }
  /** 모델 화면을 열어 속성 줄 3개의 레이아웃 높이(캔버스 확대와 무관한 offsetHeight) */
  const rowHeights = async (): Promise<number[]> => {
    await p.goto(`/model?area=${area}&mode=L`);
    const rows = p.locator('.react-flow__node[data-id="e-den"] .node .ar');
    await expect(rows).toHaveCount(3, { timeout: 30_000 });
    return rows.evaluateAll((els) => els.map((e) => (e as HTMLElement).offsetHeight));
  };
  const heights: Record<string, number[]> = {};
  for (const [label, key, px] of [['촘촘 16', 'compact', 16], ['넓게 24', 'comfy', 24], ['기본 20', 'default', 20]] as const) {
    await p.goto('/mypage#env');
    await seg('캔버스 밀도', label).click();
    await expect(seg('캔버스 밀도', label)).toHaveAttribute('aria-pressed', 'true');
    heights[key] = await rowHeights();
    await expect(html, `${label} — 모델 화면 문서 속성`).toHaveAttribute('data-cv-density', key);
    await expect(html, `${label} — 표 밀도와 따로(기본 36 그대로)`).toHaveAttribute('data-density', 'default');
    expect(heights[key], `${label} — 모델 화면 엔터티 속성 줄 높이`).toEqual([px, px, px]);
  }
});

test('[BH-mypage-064][BH-mypage-054] 닫은 진행 띠 다시 켜기 · 한 글자 단축키 끄고 켜기', async ({ browser, baseURL }) => {
  const p = await as(browser, baseURL!, 'tmod', '/mypage#env');
  await p.getByRole('button', { name: '닫은 띠 다시 켜기' }).click();
  await expect(toast(p, '닫아 둔 진행 띠가 없습니다')).toBeVisible();
  // 모델 · 표준 맞추기 화면의 [닫기]가 남기는 값(사용자 · 영역별) — 두 영역을 닫아 둔 상태
  await p.evaluate(() => localStorage.setItem('neodb-flow-off-tmod', JSON.stringify({ a1: 1, a2: 1 })));
  await p.getByRole('button', { name: '닫은 띠 다시 켜기' }).click();
  await expect(toast(p, '닫았던 진행 띠 2개 영역을 다시 켰습니다 — 그 영역의 모델 · 표준 맞추기 · 용어 자동분석에 다시 보입니다')).toBeVisible();
  expect(await p.evaluate(() => localStorage.getItem('neodb-flow-off-tmod'))).toBeNull();
  // 054
  const k = p.getByRole('checkbox', { name: '한 글자 단축키(V·E·R·M) 사용' });
  await expect(k).toBeChecked();
  await k.uncheck();
  await expect(toast(p, '한 글자 단축키를 껐습니다')).toBeVisible();
  expect(await p.evaluate(() => localStorage.getItem('neodb-single-keys'))).toBe('0');
  await k.check();
  await expect(toast(p, '한 글자 단축키를 켰습니다')).toBeVisible();
  expect(await p.evaluate(() => localStorage.getItem('neodb-single-keys'))).toBe('1');
});

/* ───────────── 시작 화면 · 로그인 뒤 이동 ───────────── */

/** 시스템 ERP(tmod · 외주 모델러의 담당 시스템 — 영역 담당이 될 수 있다)가 없으면 만든다(시드에는 없다) */
async function erp(adm: APIRequestContext): Promise<void> {
  const r = await adm.get('/api/v1/systems/ERP');
  if (r.status() === 200) return;
  await mkSystem(adm, { code: 'ERP', name: '통합ERP', dbms: 'Oracle', ver: '19c', schema: 'ERP' });
}

async function setStart(p: Page, v: '홈' | '결재함' | '최근 업무 영역'): Promise<void> {
  await p.goto('/mypage#env');
  await p.getByLabel('로그인 후 첫 화면').selectOption({ label: v });
  await expect(toast(p, `시작 화면을 ‘${v}’(으)로 바꿨습니다 — 다음 로그인부터`)).toBeVisible();
}
async function relogin(p: Page, who: string): Promise<void> {
  await p.context().clearCookies();
  expect((await loginWith(p, who, testPassword())).status(), `${who} 로그인`).toBe(200);
}

test('[BH-mypage-053][BH-login-041] 시작 화면 = 결재함 — 다음 로그인 뒤 /approvals, ‘홈’으로 되돌리면 /', async ({ browser, baseURL }) => {
  const p = await as(browser, baseURL!, 'tda', '/mypage#env');
  await setStart(p, '결재함');
  await p.reload();
  await expect(p.getByLabel('로그인 후 첫 화면').locator('option:checked')).toHaveText('결재함');
  await relogin(p, 'tda');
  await expect(p).toHaveURL((u) => u.pathname === '/approvals');
  await setStart(p, '홈');
  await relogin(p, 'tda');
  await expect(p).toHaveURL((u) => u.pathname === '/');
});

test('[BH-login-038] 시작 화면 = 최근 업무 영역 — 최근 영역이 있으면 /model?area=<그 영역>, 없으면 /model', async ({ browser, baseURL }) => {
  const adm = await api(baseURL!, 'tadm');
  await erp(adm);
  const area = await mkArea(adm, 'ERP', { name: `최근${S}`, owner: 'tmod' });
  const fresh = await as(browser, baseURL!, 'tmod', '/mypage#env');
  await setStart(fresh, '최근 업무 영역');
  // G6S6 — 로그인이 보낸 주소(첫 이동)를 본다: 영역 없는 /model은 모델 화면이 곧 기본 영역(?area=)으로 바꾸므로 지금 주소만 보면 경합이다
  const navs: string[] = [];
  fresh.on('framenavigated', (f) => {
    if (f === fresh.mainFrame()) navs.push(f.url());
  });
  await relogin(fresh, 'tmod');
  await expect.poll(() => navs.map((u) => new URL(u)).find((u) => u.pathname !== '/login')?.toString() ?? '').toMatch(/\/model$/);
  await expect(fresh).toHaveURL((u) => u.pathname === '/model');
  await fresh.goto(`/model?area=${area}`);
  const tree = fresh.getByRole('navigation', { name: '모델 트리' });
  // 마지막에 연 영역으로 기억될 때까지(트리가 그 영역을 ‘지금 영역’으로 그림) 기다린 뒤 다시 로그인한다
  await expect(tree.locator('[role="treeitem"][aria-current="true"]')).toContainText(`최근${S}`);
  // F-1516 — 트리 강조가 저장보다 먼저 그려질 수 있다. 이 브라우저의 최근 영역(neodb-tree3-<사용자> .area, 로그인이 읽는 값)이 그 영역으로 저장될 때까지 기다린다
  await expect.poll(() => fresh.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('neodb-tree3-'))
    .map((k) => (JSON.parse(localStorage.getItem(k) ?? 'null') as { area?: unknown } | null)?.area)), { message: '최근 영역 저장' }).toEqual([area]);
  navs.length = 0;
  await relogin(fresh, 'tmod');
  // 첫 이동의 경로와 area를 함께 본다(다른 화면 ?area=… 로 가도 통과하지 않게)
  await expect.poll(() => { const u = navs.map((x) => new URL(x)).find((x) => x.pathname !== '/login'); return u ? `${u.pathname}${u.search}` : ''; }).toBe(`/model?area=${area}`);
  await expect(fresh).toHaveURL((u) => u.pathname === '/model' && u.searchParams.get('area') === area);
  await setStart(fresh, '홈');
});

/* ───────────── 복구 사본(이 브라우저 IndexedDB) ───────────── */

interface Ent {
  id: string;
  name: string;
  phys: string;
  desc: string;
  ref: null;
  imp: null;
  attrs: Array<Record<string, unknown>>;
}
const ent = (desc: string, attrs = 1): Ent => ({
  id: 'e-a',
  name: `<i>엔터티</i>`,
  phys: 'ENT_A',
  desc,
  ref: null,
  imp: null,
  attrs: Array.from({ length: attrs }, (_, i) => ({ id: `a-${i}`, name: `속성${i}`, phys: `ATTR_${i}`, type: 'V', len: 10, scale: null, pk: i === 0, nn: i === 0, dom: null, desc: '', imp: null })),
});
const snap = (area: string, ver: number, e: Ent) => ({ schemaVer: 1, meta: { systemCode: 'ERP', area, ver }, entities: [e], relations: [], views: [], memos: [] });
/** 모델 화면이 보관하는 것과 같은 꼴(recover/store RecoverCopy v1)로 이 브라우저 저장소에 사본을 둔다 */
async function putCopy(p: Page, c: { user: string; area: string; areaName: string; ver: number; at: number; load: string; why: string; emptyBase?: boolean }): Promise<string> {
  const key = `dbm-recover:${c.user}:${c.area}:v${c.ver}:${c.load}`;
  const value = { v: 1, key, user: c.user, area: c.area, areaName: c.areaName, ver: c.ver, at: c.at, why: c.why, n: 2, base: c.emptyBase ? { ...snap(c.area, c.ver, ent('처음')), entities: [] } : snap(c.area, c.ver, ent('처음')), copy: snap(c.area, c.ver, ent('고친 설명', 2)), update: [] as number[], touched: [] as string[] };
  await p.evaluate(
    async ({ key, value }) => {
      const db = await new Promise<IDBDatabase>((res, rej) => {
        const r = indexedDB.open('neodb-recover', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('copies');
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
      await new Promise<void>((res, rej) => {
        const tx = db.transaction('copies', 'readwrite');
        tx.objectStore('copies').put({ ...value, update: new Uint8Array(value.update) }, key);
        tx.oncomplete = () => res();
        tx.onerror = () => rej(tx.error);
      });
      db.close();
    },
    { key, value },
  );
  return key;
}
async function hasCopy(p: Page, key: string): Promise<boolean> {
  return p.evaluate(
    (key) =>
      new Promise<boolean>((res) => {
        const r = indexedDB.open('neodb-recover', 1);
        r.onsuccess = () => {
          const g = r.result.transaction('copies').objectStore('copies').get(key);
          g.onsuccess = () => {
            res(g.result !== undefined);
            r.result.close();
          };
        };
      }),
    key,
  );
}

let rcArea = '';
/** 복구 사본은 브라우저(컨텍스트)마다 따로 — 066 시험의 브라우저를 069 시험이 이어 쓴다 */
let rcPage: Page | null = null;
const rcName = `<b>복구</b>${S}`;
test('[BH-mypage-067][BH-mypage-072] 사본이 없을 때 안내 · 들어올 때 만료 사본(30일 지남) 정리 안내', async ({ browser, baseURL }) => {
  const adm = await api(baseURL!, 'tadm');
  await erp(adm);
  rcArea = await mkArea(adm, 'ERP', { name: rcName, owner: 'tmod' });
  const p = await as(browser, baseURL!, 'tmod', '/mypage#recovery');
  await expect(p.locator('#rc-body')).toHaveText('이 브라우저에 보관된 복구 사본이 없습니다 — 서버에 저장되지 않은 편집이 생기면 여기에 보관됩니다');
  await putCopy(p, { user: 'tmod', area: rcArea, areaName: rcName, ver: 1, at: Date.now() - 31 * 864e5, load: 'OLD', why: '연결 끊김' });
  await p.reload();
  await expect(p.locator('#rc-purged')).toHaveText('만료된 복구 사본 1개(30일 지남 · 그 버전 확정)를 정리했습니다.');
  await expect(p.locator('#rc-body')).toHaveText(/이 브라우저에 보관된 복구 사본이 없습니다/);
});

test('[BH-mypage-066][BH-mypage-068][BH-mypage-071] 표 — 같은 버전 사본 i/n(최신 순) · 바뀐 항목 · 상태 배지 · 글자로만 · [모델에서 열기] = 고른 사본의 키', async ({ browser, baseURL }) => {
  const p = await as(browser, baseURL!, 'tmod', '/mypage#recovery');
  rcPage = keep(p);
  const now = Date.now();
  const kOld = await putCopy(p, { user: 'tmod', area: rcArea, areaName: rcName, ver: 1, at: now - 3600_000, load: 'A', why: '연결 끊김', emptyBase: true });
  const kNew = await putCopy(p, { user: 'tmod', area: rcArea, areaName: rcName, ver: 1, at: now - 60_000, load: 'B', why: '서버 저장 실패' });
  await putCopy(p, { user: 'tmod', area: rcArea, areaName: rcName, ver: 9, at: now - 120_000, load: 'L', why: '버전 잠김' });
  await p.reload();
  const rows = p.locator('#rc-body tr');
  await expect(rows).toHaveCount(3);
  await expect(p.getByRole('tab', { name: /^복구 사본/ })).toHaveText('복구 사본 3');
  // 버전 큰 것 먼저(v9 — 다른 버전이라 적용 불가), 같은 버전은 최신 순
  await expect(rows.nth(0).locator('td').nth(1)).toHaveText('v9');
  await expect(rows.nth(0).locator('.badge')).toHaveText('적용 불가 — 새 버전에서 비교');
  await expect(rows.nth(0).locator('.badge')).toHaveClass(/b-warning/);
  await expect(rows.nth(1).locator('td').nth(2)).toContainText('같은 버전 사본 1/2');
  await expect(rows.nth(2).locator('td').nth(2)).toContainText('같은 버전 사본 2/2');
  // TP4204-04 — 새 영역의 서버 작업본은 비어 있다: 기준이 그와 다른 사본(kNew)은 ‘서버 작업본이 바뀜’, 기준이 같은 사본(kOld — 빈 기준)은 ‘보관 중’
  await expect(rows.nth(1).locator('.badge')).toHaveText('서버 작업본이 바뀜 — 모델에서 비교');
  await expect(rows.nth(1).locator('.badge')).toHaveClass(/b-warning/);
  await expect(rows.nth(2).locator('.badge')).toHaveText('보관 중');
  await expect(rows.nth(2).locator('.badge')).toHaveClass(/b-info/);
  await expect(rows.nth(1).locator('td').nth(2)).toHaveText(/^\d{4}-\d\d-\d\d \d\d:\d\d/);
  await expect(rows.nth(1).locator('td').nth(3)).toContainText('2건');
  await expect(rows.nth(1).locator('.rc-brk')).toHaveText('바뀐 항목: 엔터티 1 · 속성 1');
  // 업무 영역 이름은 글자로만
  await expect(rows.nth(1).locator('td').first()).toHaveText(rcName);
  await expect(p.locator('#rc-body b')).toHaveCount(0);
  // 068 · 071 — 같은 영역 · 버전이 둘이어도 고른 사본의 키로 연다
  const openNew = rows.nth(1).getByRole('link', { name: `${rcName} v1 모델에서 열기` });
  await expect(openNew).toHaveAttribute('href', `/model?area=${rcArea}&recover=1&rkey=${encodeURIComponent(kNew)}`);
  await expect(rows.nth(2).getByRole('link', { name: `${rcName} v1 모델에서 열기` })).toHaveAttribute('href', `/model?area=${rcArea}&recover=1&rkey=${encodeURIComponent(kOld)}`);
  await openNew.click();
  await expect(p).toHaveURL((u) => u.pathname === '/model' && u.searchParams.get('area') === rcArea && u.searchParams.get('recover') === '1' && u.searchParams.get('rkey') === kNew);
});

test('[BH-mypage-069][BH-mypage-070][BH-mypage-073] [지우기] 확인 창 · 지운 뒤 다음 [지우기]로 초점 · 저장소 실패 · 내 사본이 아님 · 창 초점에 다시 읽기', async () => {
  const p = rcPage!;
  await p.goto('/mypage#recovery');
  const rows = p.locator('#rc-body tr');
  await expect(rows).toHaveCount(3);
  // 069 — 확인 창 문구 · [취소]
  const t0 = (await rows.nth(1).locator('td').nth(2).textContent())!.slice(0, 16);
  const del1 = rows.nth(1).getByRole('button', { name: `${rcName} v1 ${t0} 복구 사본 지우기` });
  await del1.click();
  const dlg = p.getByRole('dialog', { name: '복구 사본 지우기' });
  await expect(dlg).toContainText(`${rcName} v1 · ${t0} 보관 · 편집 2건의 복구 사본을 이 브라우저에서 지웁니다. 되돌릴 수 없습니다.`);
  await dlg.getByRole('button', { name: '취소' }).click();
  await expect(rows).toHaveCount(3);
  // 저장소에 접근할 수 없음 — 행을 남기고 실패 토스트
  await p.evaluate(() => {
    const orig = IDBObjectStore.prototype.delete;
    (window as unknown as { __del: typeof orig }).__del = orig;
    IDBObjectStore.prototype.delete = function () {
      throw new DOMException('막힘', 'UnknownError');
    };
  });
  await del1.click();
  await dlg.getByRole('button', { name: '지우기' }).click();
  await expect(toast(p, '복구 사본을 지우지 못했습니다.')).toContainText('새로고침한 뒤 다시 하세요');
  await expect(rows).toHaveCount(3);
  await p.evaluate(() => {
    IDBObjectStore.prototype.delete = (window as unknown as { __del: IDBObjectStore['delete'] }).__del;
  });
  // 성공 — 토스트 · 다음 [지우기]로 초점
  await del1.click();
  await dlg.getByRole('button', { name: '지우기' }).click();
  await expect(toast(p, '복구 사본을 지웠습니다')).toBeVisible();
  await expect(rows).toHaveCount(2);
  await expect(p.locator('#rc-body [data-rcdel]').first()).toBeFocused();
  // 073 — 그사이 다른 계정의 사본이 됨(다른 탭에서 계정이 바뀜) → 지우지 않음
  const kLast = await p.evaluate(() => document.querySelectorAll<HTMLElement>('#rc-body [data-rcdel]')[1]!.dataset.rcdel!);
  await p.evaluate(
    (key) =>
      new Promise<void>((res) => {
        const r = indexedDB.open('neodb-recover', 1);
        r.onsuccess = () => {
          const s = r.result.transaction('copies', 'readwrite').objectStore('copies');
          const g = s.get(key);
          g.onsuccess = () => {
            const put = s.put({ ...g.result, user: 'tother' }, key);
            put.onsuccess = () => {
              r.result.close();
              res();
            };
          };
        };
      }),
    kLast,
  );
  await rows.nth(1).locator('[data-rcdel]').click();
  await dlg.getByRole('button', { name: '지우기' }).click();
  await expect(toast(p, '복구 사본을 지우지 못했습니다. 지금 로그인한 사람의 사본이 아니거나(다른 탭에서 계정이 바뀜) 브라우저 저장소에 접근할 수 없습니다. 새로고침한 뒤 다시 하세요')).toBeVisible();
  expect(await hasCopy(p, kLast), '지우지 않음').toBe(true);
  // 070 — 다른 탭이 사본을 만든 뒤 이 창으로 돌아오면 다시 읽는다
  const other = await p.context().newPage();
  await other.goto('/');
  await putCopy(other, { user: 'tmod', area: rcArea, areaName: rcName, ver: 1, at: Date.now(), load: 'TAB2', why: '이동 전 보관' });
  await other.close();
  await p.bringToFront();
  await p.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(rows.filter({ hasText: '이동 전 보관' })).toHaveCount(1);
});
