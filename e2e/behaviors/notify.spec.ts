// T-P3-703 상단 알림 센터 · SSE · 알림 설정 · 결재함 집계 — 행: BH-_shell-030 ~ 038 · BH-approvals-137 · 139 ~ 142(138은 단위 시험).
// 기대 근거(목업 = 사양): docs/ux/mockups/assets/app.js drawNotif(3703 ~ 3718) · mypage.html 70 ~ 75 · approvals.html drawStats(276 ~ 342).
// 알림은 결재 신청 · 반려(API)가 outbox에 쓰고 worker가 만든다 — DB 직접 쓰기 없음. Playwright webServer에는 worker가 없어 이 파일이 띄운다.
import type { ChildProcess } from 'node:child_process';
import { connect, createServer, type AddressInfo, type Socket } from 'node:net';
import { expect, test, type Page } from '@playwright/test';
import { M, readyBatch } from '../fixtures/dict-batch-data';
import { WORD_HEAD, smallXlsx } from '../fixtures/dict-batch-xlsx';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { apiLogin, ok, pageAs, requestDict, type Doc } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { loginWith, testPassword } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });

const BASE = `http://localhost:${process.env.WEB_PORT || 5173}`;
let worker: ChildProcess | null = null;
const pages: Page[] = [];
// afterAll은 등록 순서대로 — worker를 끈 뒤 DB 복원(resetScenarioBeforeAll의 afterAll)
test.afterAll('worker 끄기', async () => {
  stopImportWorker(worker);
  worker = null;
});
resetScenarioBeforeAll();
test.beforeEach(() => test.setTimeout(120_000));
test.beforeAll('준비 — worker', async () => {
  test.setTimeout(120_000);
  worker = await startImportWorker();
});
test.afterEach(async () => {
  for (const p of pages.splice(0)) await p.context().close();
});

const LIVE = { timeout: 20_000 };
let seq = 0;
/** 사전 신청 한 건(단어 하나) */
const submit = (title: string, by = 'tmodin'): Promise<Doc> => {
  const c = String.fromCharCode(65 + Math.floor(seq / 26), 65 + (seq++ % 26));
  return requestDict(BASE, title, [{ key: 'k', kind: 'word', op: 'add', name: `알림시험${c}`, abbr: `NTF${c}`, after: { eng: 'Notify Test' } }], 'none', by);
};
async function reject(d: Doc, why: string): Promise<void> {
  const c = await apiLogin(BASE, 'tda');
  try {
    await ok(await c.post(`/api/v1/approvals/${d.id}/reject`, { headers: { 'If-Match': String(d.rev) }, data: { why } }), `${d.id} 반려`);
  } finally {
    await c.dispose();
  }
}
async function as(browser: Parameters<typeof pageAs>[0], id: string, path = '/'): Promise<Page> {
  const p = await pageAs(browser, BASE, id);
  pages.push(p);
  await p.goto(path);
  await expect(p.getByRole('banner')).toBeVisible();
  return p;
}
const bell = (p: Page) => p.locator('#btn-bell');
const panel = (p: Page) => p.getByRole('dialog', { name: '알림', exact: true });
const row = (p: Page, text: string) => panel(p).locator('.ni').filter({ hasText: text });
/** 종 숫자(0이면 점 없음) — 이름 · 점이 같은 수인지도 본다 */
async function expectUnread(p: Page, n: number) {
  await expect(bell(p)).toHaveAttribute('aria-label', `알림 ${n}건`, LIVE);
  await expect(bell(p).locator('.dot')).toHaveCount(n ? 1 : 0);
  if (n) await expect(bell(p).locator('.dot')).toHaveText(String(n));
}
const unreadOf = async (p: Page): Promise<number> => ((await (await p.request.get('/api/v1/notifications?limit=1')).json()) as { unread: number }).unread;
async function openPanel(p: Page) {
  await bell(p).click();
  await expect(panel(p)).toBeVisible();
}

test.describe('알림 센터', () => {
  test('[PN-52][BH-_shell-030][BH-_shell-031][BH-_shell-034] 신청 → 결재자 화면에 새로고침 없이 종 숫자 · 패널 · 항목 클릭은 그 알림만 읽음 + 문서로 이동', async ({ browser }) => {
    const p = await as(browser, 'tda');
    const n0 = await unreadOf(p);
    await expectUnread(p, n0);
    const a = await submit('알림 시험 가');
    const b = await submit('알림 시험 나');
    await expectUnread(p, n0 + 2);
    await openPanel(p);
    await expect(bell(p)).toHaveAttribute('aria-expanded', 'true');
    await expect(panel(p)).toContainText(`${n0 + 2} 안 읽음`);
    await expect(panel(p).getByRole('button', { name: '모두 읽음' })).toBeVisible();
    await expect(panel(p).locator('.nf .chip')).toHaveText(['전체', '결재', '후보', '작업', '참조', '공지']);
    await expect(panel(p)).toContainText('30일 보관 · 메일 알림은 결재선 담당자만');
    const r = row(p, `${a.id} 사전 신청 — DA 승인 차례`);
    await expect(r).toHaveClass(/unread/);
    await expect(r.locator('.m')).toHaveText(/^시험 모델러\(내부\) · 알림 시험 가 · \d\d\/\d\d \d\d:\d\d$/);
    // 최신이 위
    const ids = (await panel(p).locator('.ni .t').allTextContents()).map((t) => t.split(' ')[0]);
    expect(ids.indexOf(b.id)).toBeLessThan(ids.indexOf(a.id));
    await bell(p).click();
    await expect(panel(p)).toBeHidden();
    await openPanel(p);
    await r.click();
    await expect(p).toHaveURL(/\/approvals\?/);
    await expect(p.getByRole('complementary', { name: '결재 문서' })).toContainText(a.id);
    await expect(panel(p)).toBeHidden();
    await expectUnread(p, n0 + 1);
    await openPanel(p);
    await expect(r).not.toHaveClass(/unread/);
    await expect(row(p, `${b.id} 사전 신청`)).toHaveClass(/unread/);
  });

  test('[PN-52][BH-_shell-032][BH-_shell-033] 반려 → 신청자에게 결과 알림(글자 그대로) · 칩 ‘결재’는 결과 포함 · 없는 종류는 빈 문구', async ({ browser }) => {
    const p = await as(browser, 'tmodin');
    const d = await submit('알림 시험 반려');
    await reject(d, '약어 <b>규칙</b>에 맞지 않습니다');
    await openPanel(p);
    const r = row(p, `${d.id} 반려됨. 보완 필요`);
    await expect(r).toBeVisible(LIVE);
    await expect(r.locator('.m')).toContainText('약어 <b>규칙</b>에 맞지 않습니다');
    await panel(p).getByRole('button', { name: '결재', exact: true }).click();
    await expect(r).toBeVisible();
    await panel(p).getByRole('button', { name: '공지', exact: true }).click();
    await expect(panel(p)).toContainText('이 종류의 알림이 없습니다');
    await expect(panel(p).locator('.ni')).toHaveCount(0);
  });

  test('[PN-52] 엑셀 검증 같은 긴 작업 — 끝나면 칩 ‘작업’에 ‘엑셀 검증 완료 — {파일}’ 알림, 누르면 업로드 이력의 그 묶음으로 다시 들어온다', async ({ browser }) => {
    const p = await as(browser, 'tmodin');
    const n0 = await unreadOf(p);
    const file = 'PN52_검증재진입.xlsx';
    const c = await apiLogin(BASE, 'tmodin');
    const b = await readyBatch(c, 'word', file, await smallXlsx(WORD_HEAD, [[`${M}알림재진입`, 'NTFRE', 'ntfre word', '재진입 설명']]));
    await c.dispose();
    await expectUnread(p, n0 + 1);
    await openPanel(p);
    await panel(p).locator('.nf .chip').filter({ hasText: /^작업$/ }).click();
    const r = row(p, `엑셀 검증 완료 — ${file}`);
    await expect(r).toHaveClass(/unread/);
    await expect(r.locator('.m')).toContainText('신규 1');
    for (const t of await panel(p).locator('.ni .t').allTextContents()) expect(t, '칩 ‘작업’ — 작업 알림만').toMatch(/^(엑셀 검증|공통표준 새 판 비교|엑셀 정의서 읽기|산출물 만들기) /);
    await r.click();
    await expect(p).toHaveURL(/\/uploads\?/);
    await expect(panel(p)).toBeHidden();
    const pn = p.locator('#pn-up');
    await expect(pn).toContainText(b.no);
    await expect(pn).toContainText(file);
    await expect(p.locator(`#ub tr[data-b="${b.id}"]`)).toHaveClass(/sel/);
    await expectUnread(p, n0);
  });

  test('[PN-52][BH-_shell-035] 모두 읽음 → 강조 해제 · 점 사라짐 · 다른 탭의 종도 · 새로고침해도 그대로', async ({ browser }) => {
    const p = await as(browser, 'tda');
    const d = await submit('알림 시험 모두 읽음');
    const q = await p.context().newPage();
    await q.goto('/');
    await openPanel(p);
    await expect(row(p, d.id)).toBeVisible(LIVE);
    await expect(q.locator('#btn-bell .dot')).toHaveCount(1, LIVE);
    await panel(p).getByRole('button', { name: '모두 읽음' }).click();
    await expect(panel(p).locator('.ni.unread')).toHaveCount(0);
    await expect(panel(p).locator('.ni').first()).toBeVisible();
    await expectUnread(p, 0);
    await expectUnread(q, 0);
    await p.reload();
    await expectUnread(p, 0);
  });

  test('[BH-_shell-036][BH-_shell-037] 알림 설정 → 마이페이지 알림 설정 탭 · 바깥 누르기 · Esc로 알림 패널 · 사용자 메뉴가 닫힘', async ({ browser }) => {
    const p = await as(browser, 'tmodin');
    const menu = p.getByRole('menu', { name: '사용자 메뉴' });
    for (const [open, box, btn] of [[() => openPanel(p), panel(p), bell(p)], [() => p.locator('#btn-user').click(), menu, p.locator('#btn-user')]] as const) {
      await open();
      await expect(box).toBeVisible();
      await p.keyboard.press('Escape');
      await expect(box).toBeHidden();
      await expect(btn).toBeFocused();
      await open();
      await expect(box).toBeVisible();
      await p.mouse.click(600, 700);
      await expect(box).toBeHidden();
    }
    await openPanel(p);
    await panel(p).getByRole('link', { name: '알림 설정' }).click();
    await expect(p).toHaveURL(/\/mypage#notify$/);
    await expect(p.getByRole('tab', { name: '알림 설정' })).toHaveAttribute('aria-selected', 'true');
    await expect(panel(p)).toBeHidden();
  });

  test('[BH-_shell-038] 마이페이지에서 앱 알림을 끈 종류는 오지 않음 · 다시 켜면 그 뒤 것부터', async ({ browser }) => {
    const p = await as(browser, 'tmodin', '/mypage#notify');
    const res = p.getByRole('checkbox', { name: '내 신청 결과 (승인·반려·회수) 앱 알림' });
    await expect(p.getByRole('checkbox', { name: '결재 요청 (내 차례) 앱 알림' })).toBeDisabled();
    const save = async (on: boolean) => {
      await res.setChecked(on);
      await expect(p.locator('#sb-msg')).toContainText('저장하지 않은 변경 1건 · 알림 설정');
      await p.locator('#sb-save').click();
      await expect(p.locator('#sb-msg')).toContainText('저장됨');
    };
    await save(false);
    await p.reload();
    await expect(res).not.toBeChecked();
    await expect(p.locator('#nt-state')).toHaveText('앱 알림 끔: 내 신청 결과');
    // 끈 동안의 반려 — worker가 처리를 끝낸 것은 같은 문서의 결재자 쪽 화면 갱신이 아니라 다음 반려 알림이 온 것으로 안다(outbox는 차례대로)
    const off = await submit('알림 끈 동안');
    await reject(off, '끈 동안의 반려 사유입니다');
    // 끈 알림이 만들어졌다면 이 시점에 이미 있었어야 한다 — 다시 켜기 전에 처리되도록, 결재자에게 간 신청 알림(같은 outbox의 앞 · 뒤 행)을 기다린다
    const after = await submit('알림 끈 뒤 확인용');
    const da = await as(browser, 'tda');
    await openPanel(da);
    await expect(row(da, after.id)).toBeVisible(LIVE);
    await save(true);
    const on = await submit('알림 다시 켠 뒤');
    await reject(on, '다시 켠 뒤의 반려 사유입니다');
    await openPanel(p);
    await expect(row(p, `${on.id} 반려됨`)).toBeVisible(LIVE);
    await expect(row(p, off.id)).toHaveCount(0);
  });
});

test.describe('SSE 구독 · 계정', () => {
  test('탭마다 연결 하나 — 화면을 옮겨도 새로 열지 않고, 결재함은 새 신청을 새로고침 없이 보인다', async ({ browser }) => {
    const p = await as(browser, 'tda');
    await expect(bell(p)).toHaveAttribute('aria-label', /^알림 \d+건$/, LIVE); // 첫 연결이 붙은 뒤부터 센다
    let opened = 0;
    p.on('request', (r) => {
      if (r.resourceType() === 'eventsource') opened++;
    });
    await p.locator('#tm-appr').click();
    await expect(p.getByRole('heading', { level: 1, name: '결재함' })).toBeVisible();
    const d = await submit('결재함 실시간');
    await expect(p.locator(`#rows tr[data-id="${d.id}"]`)).toBeVisible(LIVE);
    expect(opened).toBe(0);
  });

  test('다른 탭에서 로그아웃하면 이 탭도 로그인 화면으로', async ({ browser }) => {
    const p = await as(browser, 'tmodin');
    await expect(bell(p)).toHaveAttribute('aria-label', /^알림 \d+건$/, LIVE);
    const q = await p.context().newPage();
    await q.goto('/');
    await q.locator('#btn-user').click();
    await q.getByRole('menuitem', { name: '로그아웃' }).click();
    await expect(q).toHaveURL(/code=logout/);
    await expect(p).toHaveURL(/\/login/, LIVE);
  });

  test('같은 브라우저에서 다른 사람이 로그인 → 앞 사람 화면은 남고 앞 사람 알림은 지워지며 새 알림도 오지 않는다', async ({ browser }) => {
    const p = await as(browser, 'tda');
    await submit('사용자 전환 앞');
    await expect(bell(p).locator('.dot')).toHaveCount(1, LIVE);
    await openPanel(p);
    await expect(panel(p).locator('.ni').first()).toBeVisible();
    const q = await p.context().newPage();
    await q.goto('/login');
    await loginWith(q, 'tmodin', testPassword());
    await expect(q.getByRole('banner')).toBeVisible();
    await expect(bell(p).locator('.dot')).toHaveCount(0, LIVE);
    await expect(panel(p)).toBeHidden();
    await expect(p.locator('#btn-user')).toHaveAttribute('aria-label', '사용자 메뉴 · 시험 DA');
    const d = await submit('사용자 전환 뒤', 'tmod');
    const other = await as(browser, 'tda');
    await openPanel(other);
    await expect(row(other, d.id)).toBeVisible(LIVE);
    await expect(bell(p).locator('.dot')).toHaveCount(0);
    await bell(p).click();
    await expect(p.getByText('다른 탭에서 사용자가 바뀌었습니다').last()).toBeVisible();
    await expect(panel(p)).toBeHidden();
  });
});

/** 웹 서버 앞의 TCP 중계기 — 열린 SSE를 실제로 끊는다(브라우저 오프라인 흉내는 이미 열린 연결을 끊지 않는다) */
async function cutter() {
  const socks = new Set<Socket>();
  let up = true;
  const srv = createServer((c) => {
    if (!up) return void c.destroy();
    const w = connect(Number(process.env.WEB_PORT || 5173), 'localhost');
    for (const [a, b] of [[c, w], [w, c]] as const) {
      socks.add(a);
      a.on('error', () => undefined);
      a.on('close', () => {
        socks.delete(a);
        b.destroy();
      });
      a.pipe(b);
    }
  });
  await new Promise<void>((done) => srv.listen(0, 'localhost', done));
  const cut = () => {
    up = false;
    for (const x of socks) x.destroy();
  };
  return { base: `http://localhost:${(srv.address() as AddressInfo).port}`, cut, restore: () => void (up = true), close: () => (cut(), srv.close()) };
}

test.describe('끊김 · 두 탭 · 로그아웃(T-P3-707)', () => {
  test('SSE가 끊긴 사이에 온 알림 — 다시 이어지면 새로고침 없이 종 숫자와 열어 둔 패널에 보인다', async ({ browser }) => {
    const net = await cutter();
    try {
      const p = await pageAs(browser, net.base, 'tda');
      pages.push(p);
      // 개발 서버의 HMR 소켓은 막는다 — 끊기면 vite가 화면을 새로고침해 알림 재연결을 가린다
      await p.routeWebSocket(/.*/, () => undefined);
      await p.goto('/');
      const n0 = await unreadOf(p);
      await expectUnread(p, n0);
      await openPanel(p);
      await expect(panel(p).locator('.nlist')).not.toHaveAttribute('aria-busy', 'true');
      await p.evaluate(() => void ((window as unknown as { __mark?: number }).__mark = 1));
      let tries = 0;
      p.on('request', (r) => {
        if (r.resourceType() === 'eventsource') tries++;
      });
      net.cut();
      await expect.poll(() => tries, { ...LIVE, message: '끊긴 것을 알고 다시 붙으려 한다' }).toBeGreaterThan(0);
      const d = await submit('알림 시험 끊김');
      // 서버에는 알림이 생겼다(브라우저 밖 세션으로 확인) — 이 탭은 아직 모른다
      const c = await apiLogin(BASE, 'tda');
      try {
        await expect.poll(async () => ((await (await c.get('/api/v1/notifications?limit=1')).json()) as { unread: number }).unread, LIVE).toBe(n0 + 1);
      } finally {
        await c.dispose();
      }
      await expect(bell(p)).toHaveAttribute('aria-label', `알림 ${n0}건`);
      await expect(row(p, d.id)).toHaveCount(0);
      net.restore();
      await expect(bell(p)).toHaveAttribute('aria-label', `알림 ${n0 + 1}건`, { timeout: 70_000 }); // 다시 여는 간격은 최대 60초
      await expect(row(p, `${d.id} 사전 신청`)).toHaveClass(/unread/, LIVE);
      await expect(row(p, d.id)).toHaveCount(1);
      expect(await p.evaluate(() => (window as unknown as { __mark?: number }).__mark), '새로고침하지 않음').toBe(1);
    } finally {
      net.close();
    }
  });

  test('두 탭 — 한 탭에서 알림 하나를 누르면 다른 탭의 종 숫자가 줄고 열어 둔 패널의 그 줄만 읽음', async ({ browser }) => {
    const p = await as(browser, 'tda');
    const n0 = await unreadOf(p);
    const a = await submit('두 탭 가');
    const b = await submit('두 탭 나');
    const q = await p.context().newPage();
    await q.goto('/');
    await expectUnread(p, n0 + 2);
    await expectUnread(q, n0 + 2);
    await openPanel(q);
    await expect(row(q, a.id)).toHaveClass(/unread/);
    await openPanel(p);
    await row(p, a.id).click();
    await expect(p).toHaveURL(/\/approvals\?/);
    await expectUnread(p, n0 + 1);
    await expectUnread(q, n0 + 1);
    await expect(row(q, a.id)).not.toHaveClass(/unread/, LIVE);
    await expect(row(q, b.id)).toHaveClass(/unread/);
  });

  test('로그아웃 → 같은 탭에서 다른 사람이 로그인 — 앞 사람의 알림 · 숫자가 남지 않고 앞 사람에게 온 새 알림도 오지 않는다', async ({ browser }) => {
    const p = await as(browser, 'tda');
    const d = await submit('로그아웃 앞', 'tmod');
    await openPanel(p);
    await expect(row(p, d.id)).toBeVisible(LIVE);
    await p.keyboard.press('Escape');
    await p.locator('#btn-user').click();
    await p.getByRole('menuitem', { name: '로그아웃' }).click();
    await expect(p).toHaveURL(/code=logout/);
    // 화면 안 이동으로 로그인 화면에 간다 — 새로고침이 앞 사람 것을 대신 지우지 않게
    await p.getByRole('link', { name: '다시 로그인' }).click();
    await p.getByLabel('ID', { exact: true }).fill('tview');
    await p.getByLabel('비밀번호', { exact: true }).fill(testPassword());
    await p.getByRole('button', { name: '로그인', exact: true }).click();
    await expect(p.locator('#btn-user')).toHaveAttribute('aria-label', /시험 조회만/);
    await expectUnread(p, 0);
    await openPanel(p);
    await expect(panel(p)).toContainText('이 종류의 알림이 없습니다');
    await expect(panel(p).locator('.ni')).toHaveCount(0);
    const later = await submit('로그아웃 뒤', 'tmod');
    const da = await as(browser, 'tda');
    await openPanel(da);
    await expect(row(da, later.id)).toBeVisible(LIVE);
    await expectUnread(p, 0);
    await expect(panel(p).locator('.ni')).toHaveCount(0);
  });
});

test.describe('결재함 집계', () => {
  const stats = (p: Page) => p.locator('#stats');
  const pick = (p: Page, n: string) => stats(p).getByRole('button', { name: n, exact: true });

  test('[BH-approvals-137][BH-approvals-142] 박스 ‘집계’ — 검색 · 목록 대신 집계 · 기간 · 유형 · 포커스 유지 · 문서 없음 문구 · 모델러에게는 없음', async ({ browser }) => {
    await submit('집계 시험');
    const p = await as(browser, 'tda', '/approvals');
    await p.locator('#boxes').getByRole('button', { name: '집계' }).click();
    await expect(p).toHaveURL(/box=stats/);
    await expect(stats(p)).toContainText(/\d+\/\d+ ~ 오늘 · 신청일 기준 · 문서 \d+건 \(전체 기간 \d+건\)/);
    await expect(p.locator('#f-q')).toHaveCount(0);
    await expect(p.locator('#rows')).toHaveCount(0);
    for (const n of ['이번 주', '이번 달', '전체']) await expect(stats(p).getByRole('group', { name: '집계 기간' }).getByRole('button', { name: n })).toBeVisible();
    await pick(p, '이번 주').click();
    await expect(pick(p, '이번 주')).toBeFocused();
    await expect(pick(p, '이번 주')).toHaveAttribute('aria-pressed', 'true');
    await pick(p, '모델 확정').click();
    await expect(stats(p)).toContainText('이번 주에 들어온 모델 확정 문서가 없습니다. 기간을 넓혀 보세요.');
    await expect(pick(p, '모델 확정')).toBeFocused();
    await p.goBack();
    await expect(p.locator('#rows')).toBeVisible();
    const m = await as(browser, 'tmodin', '/approvals?box=stats');
    await expect(m.locator('#boxes').getByRole('button', { name: '내 신청' })).toHaveAttribute('aria-pressed', 'true');
    await expect(m.locator('#boxes').getByRole('button', { name: '집계' })).toHaveCount(0);
  });

  test('[BH-approvals-138] 기간 · 유형 안에 문서가 있으면 카드 다섯 — 진행 중(기한 넘김) · 완료(승인율) · 반려 · 회수(항목 반려) · 평균 처리 시간 · 처리 항목, 서버 값 그대로', async ({ browser }) => {
    await submit('집계 카드 진행 중');
    await reject(await submit('집계 카드 반려'), '집계 카드 반려 사유');
    const p = await as(browser, 'tda', '/approvals?box=stats');
    const s = await ok<{ live: number; late: number; done: number; approvePct: number | null; rejected: number; withdrawn: number; itemRejected: number; avgMs: number | null; ended: number; items: number; total: number }>(
      await p.request.get('/api/v1/approval-stats?period=month'),
      '집계',
    );
    expect(s.total, '문서가 있음').toBeGreaterThan(0);
    expect(s.live, '진행 중 문서 있음').toBeGreaterThan(0);
    expect(s.rejected, '반려 있음').toBeGreaterThan(0);
    // 목업 approvals.html 집계 카드 — 평균 처리 시간은 1시간 미만 분 · 48시간 미만 시간(소수 1) · 그 이상 일(소수 1)
    const dur = (ms: number) => (ms < 36e5 ? `${Math.max(1, Math.round(ms / 6e4))}분` : ms < 48 * 36e5 ? `${(ms / 36e5).toFixed(1)}시간` : `${(ms / 864e5).toFixed(1)}일`);
    const cards = stats(p).locator('.kpi');
    await expect(cards).toHaveCount(5);
    const card = (i: number) => cards.nth(i);
    await expect(card(0).locator('.kpi-n')).toHaveText(String(s.live));
    await expect(card(0).locator('.kpi-l')).toHaveText('진행 중');
    await expect(card(0).locator('.kpi-s')).toHaveText(s.late ? `기한 넘김 ${s.late}` : '기한 넘김 없음');
    if (s.late) await expect(card(0), '기한 넘김 = 빨강 테두리').toHaveClass(/\bwarn\b/);
    else await expect(card(0), '기한 넘김 없음 = 보통 테두리').not.toHaveClass(/\bwarn\b/);
    await expect(card(1).locator('.kpi-n')).toHaveText(String(s.done));
    await expect(card(1).locator('.kpi-l')).toHaveText('완료');
    await expect(card(1).locator('.kpi-s')).toHaveText(s.approvePct === null ? '결정된 문서 없음' : `승인율 ${s.approvePct}%`);
    await expect(card(2).locator('.kpi-n')).toHaveText(`${s.rejected} · ${s.withdrawn}`);
    await expect(card(2).locator('.kpi-l')).toHaveText('반려 · 회수');
    await expect(card(2).locator('.kpi-s')).toHaveText(`항목 반려 ${s.itemRejected}건`);
    await expect(card(3).locator('.kpi-n')).toHaveText(s.avgMs === null ? '—' : dur(s.avgMs));
    await expect(card(3).locator('.kpi-l')).toHaveText('평균 처리 시간');
    await expect(card(3).locator('.kpi-s')).toHaveText(s.avgMs === null ? '끝난 문서 없음' : `끝난 문서 ${s.ended}건 기준`);
    await expect(card(4).locator('.kpi-n')).toHaveText(String(s.items));
    await expect(card(4).locator('.kpi-l')).toHaveText('처리 항목');
    await expect(card(4).locator('.kpi-s')).toHaveText(`문서 ${s.total}건에 든 항목`);
    // 반려가 하나 이상 끝났으므로 끝난 문서 기준 평균이 있다
    expect(s.avgMs, '끝난 문서가 있으면 평균 처리 시간이 있음').not.toBeNull();
  });

  test('[BH-approvals-139][BH-approvals-140][BH-approvals-141] 어디서 기다리나 · 오래된 문서 → 상세 · 상태 분포 · 반려 사유 · 요청자별 — 서버 값 그대로', async ({ browser }) => {
    // 진행 중 문서 5건을 이 시험 안에서 확보 — 집계가 5건을 주고 화면이 다섯 번째를 그리지 않는지 단독 실행에서도 가린다(TP4107-R06)
    const live5: Doc[] = [];
    for (let i = 1; i <= 5; i++) live5.push(await submit(`집계 진행 중 ${i}`));
    await reject(await submit('집계 반려'), '집계 시험 반려 사유');
    const p = await as(browser, 'tda', '/approvals?box=stats');
    const s = await ok<{ waiting: Array<{ step: string; n: number; late: number }>; oldest: Array<{ id: string; title: string }>; live: number; rejected: number; total: number; slaDays: number; requesters: Array<{ name: string; n: number; live: number; rejected: number; items: number }> }>(
      await p.request.get('/api/v1/approval-stats?period=month'),
      '집계',
    );
    expect(s.rejected).toBeGreaterThan(0);
    const w = p.getByRole('region', { name: '진행 중 — 어디서 기다리나' });
    const daRow = w.getByRole('row').filter({ hasText: 'DA 승인 대기' }).getByRole('cell');
    const da = s.waiting.find((x) => x.step === 'da')!;
    await expect(daRow).toHaveText(['DA 승인 대기', 'DA', String(da.n), String(da.late)]);
    await expect(w.getByRole('row').filter({ hasText: '최종 승인 대기' })).toContainText('기관 담당자');
    await expect(w).toContainText(`기한 = 설정 › 기관 › 운영 목표의 결재 기한(${s.slaDays}일)`);
    // ‘가장 오래 기다린 문서’ = 응답 앞 4건(집계는 홈용으로 5건까지 준다 — TP4107-02). 행 수 = min(4, 응답 길이), 순서대로 문서 번호 링크
    expect(s.live, '이 시험이 만든 진행 중 5건 이상').toBeGreaterThanOrEqual(live5.length);
    expect(s.oldest, '집계는 오래된 진행 중 문서를 5건까지 준다').toHaveLength(5);
    const old4 = s.oldest.slice(0, 4);
    await expect(w.locator('.st-old li')).toHaveCount(4);
    for (const [i, o] of old4.entries()) await expect(w.locator('.st-old li').nth(i).getByRole('link')).toHaveText(o.id);
    await expect(w.locator('.st-old').getByText(s.oldest[4]!.id, { exact: true }), '다섯 번째 문서는 화면에 없다').toHaveCount(0);
    const mix = p.getByRole('region', { name: '상태 분포' });
    await expect(mix.getByRole('img')).toHaveAttribute('aria-label', new RegExp(`진행 중 ${s.live}건, 완료 \\d+건, 반려 ${s.rejected}건`));
    await expect(mix.locator('.st-leg li').nth(2)).toHaveText(`반려${s.rejected}${Math.round((s.rejected * 100) / s.total)}%`);
    await expect(mix.getByRole('row').filter({ hasText: '집계 시험 반려 사유' })).toContainText('문서 반려');
    const req = p.getByRole('region', { name: '요청자별' });
    const top = s.requesters[0]!;
    await expect(req.locator('tbody tr').first().getByRole('cell').first()).toContainText(top.name);
    await expect(req.locator('tbody tr').first().getByRole('cell').nth(1)).toHaveText(String(top.n));
    await expect(req.locator('tbody tr')).toHaveCount(s.requesters.length);
    await w.getByRole('link', { name: s.oldest[0]!.id }).click();
    await expect(p.getByRole('complementary', { name: '결재 문서' })).toContainText(s.oldest[0]!.title);
  });
});
