// 감사 로그 감리 범위(T-P4-206) — 목업 docs/ux/mockups/audit.html + docs/impl/trace/behaviors/audit.json(BH-audit-001 ~ 021) · MS-audit-1.
// - 실제 API · 실제 DB. 파일 시작 · 끝에 시드 TEMPLATE으로 되돌린다(resetScenarioBeforeAll). 자료는 API로만 만든다(DB 직접 insert 없음):
//   tmod 신청 → 결재선 승인(완료) · DA 반려 · 진행 중, 사용 중지 → 영구 삭제, 사전 공표, DA의 감사 로그 내보내기.
// - 감리 범위 비교(R-12 · R-15 · BH-audit-003): 같은 자료를 tda(전체)와 taud(감리 · 담당 ERP)로 열어 범위 밖(반려 · 진행 중 문서 · 계정 기록 · DA 내보내기 = 기관 관리)이
//   감리 화면 · API에 정말 없는지, 범위 안(완료 문서 · 공표 · 영구 삭제 · 감리 자신의 내보내기)은 보이는지 본다.
// - 빈 상태 017(기록 0건) · 019(기간 안 0건)는 실제 DB에서 만들 수 없다(로그인만 해도 기록이 생기고 모두 최근) — 목록 응답만 page.route로 바꿔 화면 갈래를 본다.
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { acct, apiLogin, expect, makeSystem, ok, requestDict, search, toastWith, type Doc } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial' });

resetScenarioBeforeAll();

const base = () => test.info().project.use.baseURL!;
const M = '이공육';
const W = { done: { name: `${M}가`, abbr: 'QZUA' }, gone: { name: `${M}나`, abbr: 'QZUB' }, rej: { name: `${M}다`, abbr: 'QZUC' }, wait: { name: `${M}라`, abbr: 'QZUD' } };
const ODD = `<i>반려</i> & "인용" '홑'`;
const S = { done: '', gone: '', rej: '', wait: '', goneId: '', round: 0 };

test.beforeAll(async () => {
  test.setTimeout(300_000);
  await makeSystem(base(), 'ERP', '통합ERP');
  // 범위 안: 승인 완료(done) 문서 둘(추가 · 삭제 보관)
  S.done = (await requestDict(base(), `${M} 완료`, [{ key: 'a', kind: 'word', op: 'add', name: W.done.name, abbr: W.done.abbr }, { key: 'b', kind: 'word', op: 'add', name: W.gone.name, abbr: W.gone.abbr }])).id;
  const g = (await search(base(), W.gone.name, '&src=org')).find((x) => x.name === W.gone.name);
  if (!g) throw new Error('시험 자료 없음');
  S.gone = (await requestDict(base(), `${M} 삭제`, [{ key: 'd', kind: 'word', op: 'delete', name: g.name, abbr: g.abbr, itemId: g.id, itemVer: g.ver }])).id;
  const da = await apiLogin(base(), 'tda');
  try {
    // 영구 삭제(삭제 보관 · 참조 없음)
    const h = (await search(base(), W.gone.name, '&src=org')).find((x) => x.name === W.gone.name) ?? g;
    S.goneId = h.id;
    const pr = await da.post(`/api/v1/dictionary/word/${h.id}/purge`, { headers: { 'If-Match': String(h.ver), 'Idempotency-Key': randomUUID() }, data: { confirmName: W.gone.name, why: `${M} 정리` } });
    if (!pr.ok()) throw new Error(`영구 삭제 실패 ${pr.status()} ${await pr.text()}`);
    // 사전 공표
    const st = await ok<{ round: number; pending: { targetHash: string } }>(await da.get('/api/v1/publication-state'), '공표 상태');
    const pb = await da.post('/api/v1/publications', { headers: { 'If-Match': String(st.round), 'Idempotency-Key': randomUUID() }, data: { why: `${M} 공표`, targetHash: st.pending.targetHash } });
    if (!pb.ok()) throw new Error(`공표 실패 ${pb.status()} ${await pb.text()}`);
    S.round = st.round + 1;
    // 범위 밖: DA 반려 문서 · 진행 중 문서
    const rej = await requestDict(base(), `${M} 반려`, [{ key: 'c', kind: 'word', op: 'add', name: W.rej.name, abbr: W.rej.abbr }], 'none');
    S.rej = rej.id;
    await ok<Doc>(await da.post(`/api/v1/approvals/${rej.id}/reject`, { headers: { 'If-Match': String(rej.rev) }, data: { why: ODD } }), '반려');
    S.wait = (await requestDict(base(), `${M} 진행`, [{ key: 'w', kind: 'word', op: 'add', name: W.wait.name, abbr: W.wait.abbr }], 'none')).id;
    // 범위 밖: DA(전체 범위)의 감사 로그 내보내기 = 기관 관리 기록
    const ex = await da.get('/api/v1/audit/events/export?period=30');
    if (!ex.ok()) throw new Error(`DA 내보내기 실패 ${ex.status()}`);
  } finally {
    await da.dispose();
  }
});

type Login = { login: (a: ReturnType<typeof acct>) => Promise<unknown> };
async function open(page: Page, auth: Login, id: string, url: string) {
  await page.context().clearCookies();
  await auth.login(acct(id));
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto(url);
  await page.waitForLoadState('networkidle');
}
const main = (p: Page) => p.locator('main');
const rows = (p: Page) => p.locator('#ab tr:not(.er):not([aria-hidden="true"])');
const head = (p: Page) => p.locator('#alh');
const cell = (r: Locator, n: number) => r.locator(`td:nth-child(${n})`);
const withText = (p: Page, t: string | RegExp) => rows(p).filter({ hasText: t });
const xl = (p: Page) => p.locator('#axl');
const loaded = async (p: Page) => expect(xl(p)).toHaveText(/^내려받기 \(\d+건\)$/);
const params = (p: Page) => new URL(p.url()).searchParams;
const ALLOWED = /^(내려받기|.*공표|.*사전 반영|영구 삭제)/;

test.describe('감사 로그 감리 범위(T-P4-206)', () => {
  test('[BH-audit-001][R-15] audit.view 없는 tmod · tview는 /error?code=403(need · what — 목업 45줄), API 목록 · 내보내기도 403', async ({ page, accountAuth }) => {
    for (const id of ['tmod', 'tview']) {
      await open(page, accountAuth, id, '/audit');
      await expect(page).toHaveURL(/\/error\?code=403/);
      expect(params(page).get('need')).toBe('DA · 기관 담당자 · Admin · 감리');
      expect(params(page).get('what')).toBe('감사 로그');
      const c = await apiLogin(base(), id);
      expect((await c.get('/api/v1/audit/events')).status(), id).toBe(403);
      expect((await c.get('/api/v1/audit/events/export')).status(), id).toBe(403);
      await c.dispose();
    }
  });

  test('[MS-audit-1][BH-audit-002] DA(tda) — 제목 · 보존 5년(툴팁) · 기간 고르기, 머리 조작은 내려받기 · 화면 안내뿐 @tda', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/audit?as=tda');
    await expect(main(page).getByRole('heading', { name: '감사 로그', level: 1 })).toBeVisible();
    await expect(main(page).locator('.page-header .badge')).toHaveText('보존 5년');
    await expect(main(page).locator('.page-header .badge')).toHaveAttribute('title', '수정·삭제 불가 · 5년 보관');
    await expect(main(page).getByRole('combobox', { name: '기간' })).toHaveValue('30');
    await loaded(page);
    const btns = await main(page).locator('.page-header button').allInnerTexts();
    expect(btns.map((b) => b.trim())).toEqual([expect.stringMatching(/^내려받기 \(\d+건\)$/), '화면 안내']);
    await expect(rows(page).locator('button, input, [contenteditable]')).toHaveCount(0);
    await expect(main(page).locator('.banner.info')).toHaveCount(0);
  });

  test('[BH-audit-004][BH-audit-005][BH-audit-007] tda 표 — 7칸 · 최근 순, 결재 이력 = 문서 번호 링크 + 제목 · 반려 빨강, 계정 기록(로그인 · 시험 계정 재생성)도 한 표에', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/audit');
    await loaded(page);
    await expect(main(page).locator('thead th')).toHaveText(['일시', '사용자', '종류', '대상', '내용 (전 → 후)', '사유', 'IP']);
    const ats = await rows(page).locator('td:first-child').allInnerTexts();
    expect(ats.length).toBeGreaterThan(3);
    for (const a of ats) expect(a).toMatch(/^\d{4}-\d\d-\d\d \d\d:\d\d$/);
    expect([...ats].sort().reverse()).toEqual(ats);
    await expect(withText(page, '시험 계정 재생성').first()).toBeVisible();
    await expect(withText(page, '로그인').first()).toBeVisible();
    // 완료 문서의 결재 이력 — 대상 = 문서 번호(결재함 링크), 내용 = 문서 제목
    const done = withText(page, S.done);
    expect(await done.count()).toBeGreaterThanOrEqual(2);
    const link = cell(done.first(), 4).getByRole('link', { name: S.done, exact: true });
    await expect(link).toHaveAttribute('href', `/approvals?doc=${S.done}`);
    await expect(link).toHaveClass(/mono/);
    await expect(cell(done.first(), 5)).toHaveText(`${M} 완료`);
    // 반려 행 — 빨강 배지
    const rej = withText(page, S.rej).filter({ has: page.locator('.badge.b-danger') });
    await expect(rej).toHaveCount(1);
    await expect(cell(rej, 3)).toContainText('반려');
  });

  test('[BH-audit-006] 공표 행 — 보라 ‘공표’, 대상 ‘제정 n차 공표’ = 변경 내역 링크(?pub=n#pub-n · 툴팁), 내용 ‘기관 사전 제정차수 +1’', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/audit?f=dict');
    await loaded(page);
    const pub = withText(page, `제정 ${S.round}차 공표`);
    await expect(pub).toHaveCount(1);
    await expect(cell(pub, 3).locator('.badge')).toHaveText('공표');
    await expect(cell(pub, 3).locator('.badge')).toHaveClass(/b-violet/);
    const a = cell(pub, 4).getByRole('link', { name: `제정 ${S.round}차 공표` });
    await expect(a).toHaveAttribute('href', `/dict-history?pub=${S.round}#pub-${S.round}`);
    await expect(a).toHaveAttribute('title', `변경 내역에서 제정 ${S.round}차 보기`);
    await expect(cell(pub, 5)).toHaveText('기관 사전 제정차수 +1');
    await expect(cell(pub, 6)).toHaveText(`${M} 공표`);
  });

  test('[BH-audit-008] 영구 삭제 행 — 빨강 ‘영구 삭제’, 대상 ‘ID 이름’(ID 고정폭), 사유', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/audit?f=purge');
    await loaded(page);
    const r = withText(page, W.gone.name);
    await expect(r).toHaveCount(1);
    await expect(cell(r, 3).locator('.badge')).toHaveText('영구 삭제');
    await expect(cell(r, 3).locator('.badge')).toHaveClass(/b-danger/);
    await expect(cell(r, 4)).toHaveText(`${S.goneId} ${W.gone.name}`);
    await expect(cell(r, 4).locator('.mono')).toHaveText(S.goneId);
    await expect(cell(r, 6)).toHaveText(`${M} 정리`);
  });

  test('[BH-audit-003][R-12][R-15] 감리(taud) 범위 안 · 밖 비교 — tda에 보이는 반려 · 진행 중 문서 · 계정 기록 · DA 내보내기가 감리에게는 없다', async ({ page, accountAuth }) => {
    // 전체 범위(tda)에는 모두 있다
    await open(page, accountAuth, 'tda', '/audit');
    await loaded(page);
    for (const t of [S.done, S.rej, S.wait, '로그인', '시험 계정 재생성']) expect(await withText(page, t).count(), `tda ${t}`).toBeGreaterThan(0);
    await expect(withText(page, '내려받기 — 감사 로그').filter({ hasText: '시험 DA' })).not.toHaveCount(0);

    // 감리 — 띠(시스템 이름) · 범위 밖 없음 · 범위 안 있음
    await open(page, accountAuth, 'taud', '/audit');
    await loaded(page);
    await expect(main(page).locator('.banner.info')).toHaveText('감리 보기 — 조회 범위(통합ERP)의 끝난 결재 · 사전 반영 · 공표 · 영구 삭제 기록만 보입니다. 기관 관리 기록(설정 · 계정)은 기관 담당자에게 요청하세요.');
    for (const t of [S.rej, S.wait, '로그인', '시험 계정 재생성', '내려받기 — 감사 로그']) await expect(withText(page, t), `taud 범위 밖 ${t}`).toHaveCount(0);
    expect(await withText(page, S.done).count()).toBeGreaterThanOrEqual(2);
    await expect(withText(page, `제정 ${S.round}차 공표`)).toHaveCount(1);
    await expect(withText(page, W.gone.name).filter({ hasText: '영구 삭제' })).toHaveCount(1);
    // 감리에게 보이는 행 = 완료 문서의 결재 이력이거나 내려받기 · 공표 · 사전 반영 · 영구 삭제
    const doneIds = [S.done, S.gone];
    const n = await rows(page).count();
    expect(n).toBeGreaterThan(0);
    for (let i = 0; i < n; i++) {
      const r = rows(page).nth(i);
      const act = (await cell(r, 3).innerText()).trim();
      const tgt = (await cell(r, 4).innerText()).trim();
      expect(doneIds.includes(tgt) || ALLOWED.test(act), `${act} · ${tgt}`).toBe(true);
    }
    // 검색으로 범위 밖 문서를 찾아도 없다(빈 결과) — 같은 검색이 tda에는 걸린다
    await page.goto(`/audit?q=${S.rej}&per=0`);
    await expect(main(page).getByText('필터에 맞는 기록이 없습니다')).toBeVisible();

    // API 응답도 같다 — scope 칸 · 범위 밖 0건
    const aud = await apiLogin(base(), 'taud');
    const all = await apiLogin(base(), 'tda');
    try {
      const a = await ok<{ counts: { matched: number }; scope: unknown }>(await aud.get(`/api/v1/audit/events?period=all&q=${S.rej}`), '감리 목록');
      const b = await ok<{ counts: { matched: number }; scope: unknown }>(await all.get(`/api/v1/audit/events?period=all&q=${S.rej}`), 'DA 목록');
      expect(a.scope).toEqual({ kind: 'auditor', systems: ['ERP'] });
      expect(b.scope).toEqual({ kind: 'all', systems: null });
      expect(a.counts.matched).toBe(0);
      expect(b.counts.matched).toBeGreaterThan(0);
      const c = await ok<{ counts: { matched: number } }>(await aud.get('/api/v1/audit/events?period=all&q=로그인'), '감리 로그인 검색');
      expect(c.counts.matched).toBe(0);
    } finally {
      await aud.dispose();
      await all.dispose();
    }
  });

  test('[BH-audit-020][BH-audit-003] 내려받기 — 지금 조건 · 건수 그대로 CSV(첫 줄 필터), 감리는 범위 표기 · 감리 자신의 내보내기만 감리에게 보인다', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/audit?f=role&per=0');
    await loaded(page);
    const n = Number(/\((\d+)건\)/.exec(await xl(page).innerText())![1]);
    expect(n).toBeGreaterThan(0);
    await expect(head(page)).toContainText(`중 ${n}건`);
    let dl = page.waitForEvent('download');
    await xl(page).click();
    let file = await dl;
    expect(file.suggestedFilename()).toBe(`감사로그_전체기간_${n}건.csv`);
    let text = readFileSync((await file.path())!, 'utf8').replace(/^\ufeff/, '');
    expect(text.split('\r\n')[0]).toBe('필터: 전체 기간 · 종류 역할·권한');
    expect(text.trim().split('\r\n')).toHaveLength(n + 2);
    await expect(toastWith(page, `감사 로그 ${n}건을 엑셀로 내려받았습니다 — 필터: 전체 기간 · 종류 역할·권한 (파일 첫 줄에 기록)`)).toBeVisible();

    await open(page, accountAuth, 'taud', '/audit');
    await loaded(page);
    await expect(withText(page, '내려받기 — 감사 로그')).toHaveCount(0);
    const m = Number(/\((\d+)건\)/.exec(await xl(page).innerText())![1]);
    dl = page.waitForEvent('download');
    await xl(page).click();
    file = await dl;
    text = readFileSync((await file.path())!, 'utf8').replace(/^\ufeff/, '');
    expect(text.split('\r\n')[0]).toBe('필터: 최근 30일 · 감리 범위(ERP · 승인 완료 문서)');
    expect(text).not.toContain(S.rej);
    expect(text).not.toContain(S.wait);
    await expect(toastWith(page, `감사 로그 ${m}건을 엑셀로 내려받았습니다 — 필터: 최근 30일 · 감리 범위(ERP · 승인 완료 문서) (파일 첫 줄에 기록)`)).toBeVisible();
    // 감리 한 시스템 범위의 내보내기 = 그 시스템 업무 기록 → 감리 자신에게 보이고, DA의 내보내기(관리 기록)는 여전히 없다
    await page.reload();
    await loaded(page);
    const mine = withText(page, '내려받기 — 감사 로그');
    await expect(mine).toHaveCount(1);
    await expect(cell(mine, 2)).toHaveText('시험 감리');
  });

  test('[BH-audit-010][BH-audit-011][BH-audit-015] 검색 → 건수 줄 ‘N건 중 M건’ · 검색 칩 · 주소 q · 내려받기 건수, Esc로 지움, 모두 지우기', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/audit');
    await loaded(page);
    await expect(head(page)).toContainText('결재 이력 · 공표 · 설정 · 역할 · 영구 삭제를 한 곳에서');
    const total = Number(/^(\d+)건/.exec(await head(page).innerText())![1]);
    const q = main(page).getByRole('textbox', { name: '사용자, 대상, 내용, 사유 찾기' });
    await q.fill(S.done);
    await expect.poll(() => params(page).get('q')).toBe(S.done);
    const m = await withText(page, S.done).count();
    await expect(rows(page)).toHaveCount(m);
    await expect(head(page)).toContainText(`${total}건 중 ${m}건 · 최근 30일 · 최근 순`);
    await expect(head(page).getByRole('button', { name: `검색: ${S.done} 필터 지우기` })).toBeVisible();
    await expect(xl(page)).toHaveText(`내려받기 (${m}건)`);
    await q.press('Escape');
    await expect(q).toHaveValue('');
    await expect(page).not.toHaveURL(/[?&]q=/);
    await expect(head(page)).toContainText(`${total}건 · 최근 30일`);
    await q.fill(S.done);
    await main(page).getByRole('button', { name: '결재', exact: true }).click();
    await expect(head(page).getByRole('button', { name: '종류: 결재 필터 지우기' })).toBeVisible();
    await head(page).getByRole('button', { name: '모두 지우기' }).click();
    await expect(page).not.toHaveURL(/[?&](q|f|per)=/);
    await expect(q).toHaveValue('');
  });

  test('[BH-audit-009][BH-audit-012][BH-audit-013][BH-audit-014][BH-audit-016] 칩 · 더보기 · 기간 · 주소로 열기', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/audit');
    await loaded(page);
    const chip = (n: string) => main(page).getByRole('group', { name: '종류' }).getByRole('button', { name: n, exact: true });
    const more = main(page).getByRole('combobox', { name: '종류 더보기' });
    // 종류 분류(BH-audit-009) — 계정 기록은 역할·권한, 감사 로그 내보내기는 설정(목업 F2 기본)
    await chip('역할·권한').click();
    await expect(chip('역할·권한')).toHaveAttribute('aria-pressed', 'true');
    await expect(chip('전체')).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(() => params(page).get('f')).toBe('role');
    // 다시 받은 결과가 그려진 뒤(건수 줄 ‘N건 중 M건’ · 내려받기 건수)에 센다
    await expect(head(page)).toHaveText(/^\d+건 중 \d+건/);
    await loaded(page);
    const n = await rows(page).count();
    expect(n).toBeGreaterThan(0);
    for (let i = 0; i < n; i++) expect(await cell(rows(page).nth(i), 3).innerText()).toMatch(/역할|계정|사용자|인증|비밀번호|잠금|로그인|최초 관리자/);
    await expect(withText(page, S.done)).toHaveCount(0);
    await chip('설정').click();
    await expect(withText(page, '내려받기 — 감사 로그').first()).toBeVisible();
    // 더보기 — 사전 반영 → 칩 모두 꺼짐, 칩을 누르면 더보기는 ‘더보기…’
    await more.selectOption('dict');
    await expect.poll(() => params(page).get('f')).toBe('dict');
    for (const c of ['전체', '자기 승인', '영구 삭제', '결재', '역할·권한', '설정']) await expect(chip(c)).toHaveAttribute('aria-pressed', 'false');
    await expect(withText(page, `제정 ${S.round}차 공표`)).toHaveCount(1);
    await chip('전체').click();
    await expect(more).toHaveValue('');
    // 기간 — 365 · 0은 주소에, 30은 생략
    const per = main(page).getByRole('combobox', { name: '기간' });
    await per.selectOption('365');
    await expect.poll(() => params(page).get('per')).toBe('365');
    await expect(head(page)).toContainText('최근 1년');
    await per.selectOption('30');
    await expect(page).not.toHaveURL(/[?&]per=/);
    // 주소로 열기
    await page.goto(`/audit?f=self&per=0&q=${encodeURIComponent(M)}`);
    await expect(chip('자기 승인')).toHaveAttribute('aria-pressed', 'true');
    await expect(per).toHaveValue('0');
    await expect(main(page).getByRole('textbox', { name: '사용자, 대상, 내용, 사유 찾기' })).toHaveValue(M);
    await expect(head(page)).toContainText('전체 기간');
  });

  test('[BH-audit-012] 칩 ‘결재’ = 결재 문서의 처리 이력(신청 · 승인 · 반려 — 목업 56줄 f=appr)', async ({ page, accountAuth }) => {
    test.fixme(true, 'T-P4-206 BE 후속 — apps/api audit/kinds.ts ACT_KIND에 결재 이력 act(신청 · DA 승인 · 업무 승인 · 최종 승인 · 반려 · 회수 · 의견)가 없어 kind=appr 질의에 결재 이력이 걸리지 않는다(지금은 확정 신청 · 재검사 실패만)');
    await open(page, accountAuth, 'tda', '/audit?f=appr');
    await loaded(page);
    await expect(withText(page, S.done).first()).toBeVisible();
    await expect(withText(page, S.rej).first()).toBeVisible();
    const n = await rows(page).count();
    for (let i = 0; i < n; i++) await expect(cell(rows(page).nth(i), 4).locator('a[href^="/approvals?doc="]')).toHaveCount(1);
  });

  test('[BH-audit-017][BH-audit-018][BH-audit-019] 빈 상태 세 갈래 — 필터 때문(실제 DB) · 기록 없음 · 기간 때문(목록 응답만 바꿈)', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', `/audit?q=${encodeURIComponent('없는검색어zz')}`);
    const none = page.locator('#ab tr.er.none');
    await expect(none).toContainText('필터에 맞는 기록이 없습니다');
    await none.getByRole('button', { name: '모두 지우기' }).click();
    await expect(page).not.toHaveURL(/[?&]q=/);
    await expect(rows(page).first()).toBeVisible();

    const fake = (counts: { inPeriod: number; matched: number; older: number }) => (r: import('@playwright/test').Route) =>
      r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [], nextCursor: null, counts, scope: { kind: 'all', systems: null } }) });
    await page.route('**/api/v1/audit/events?*', fake({ inPeriod: 0, matched: 0, older: 0 }));
    await page.goto('/audit?f=role');
    await expect(page.locator('#ab tr.er.first')).toHaveText('아직 감사 기록이 없습니다결재 · 공표 · 설정 · 역할 변경 · 영구 삭제가 일어나면 시간순으로 쌓입니다.');
    await page.unroute('**/api/v1/audit/events?*');
    await page.route('**/api/v1/audit/events?*', fake({ inPeriod: 0, matched: 0, older: 7 }));
    await page.goto('/audit');
    const per = page.locator('#ab tr.er.none');
    await expect(per).toContainText('최근 30일 기록이 없습니다더 오래된 기록 7건이 있습니다.');
    await page.unroute('**/api/v1/audit/events?*');
    await per.getByRole('button', { name: '전체 기간 보기' }).click();
    await expect.poll(() => params(page).get('per')).toBe('0');
    await expect(rows(page).first()).toBeVisible();
  });

  test('[BH-audit-021][FC-07] 사유 · 이름의 기호(< > & 따옴표)는 글자 그대로 — 요소로 바뀌지 않는다', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', `/audit?q=${S.rej}`);
    await loaded(page);
    const r = withText(page, ODD);
    await expect(r).toHaveCount(1);
    await expect(cell(r, 6)).toHaveText(ODD);
    await expect(page.locator('#ab i')).toHaveCount(0);
  });
});
