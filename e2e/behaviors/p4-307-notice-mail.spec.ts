// ③ E2E — 관리자 비상 로그인 감사 · 공지 + 메일 수신 확인(관리 변경 확인 요청 · 결재선)(T-P4-307). 실제 브라우저 · 실제 API · worker · Mailpit.
// 기대 근거: behaviors/login.json BH-login-027(감사 ‘관리자 비상 로그인’(사유) + 다른 Admin 전원에게 공지 알림 ‘관리자 비상 로그인 — {이름}’(audit 링크)) ·
//   목업 login.html 94줄 · settings.html 90 ~ 92줄(메일 알림 — 결재선 담당자에게만: 결재 요청은 지금 차례 결재자에게, 승인 · 반려 · 회수는 신청자와 앞 단계 결재자에게) ·
//   N-07(확인 요청 메일) · 결정 D-148 · D-151(메일 재시도 · 미확인).
// - 공지 · 메일은 API가 outbox에 쓰고 worker가 만든다(DB 직접 쓰기 없음). Playwright webServer에는 worker가 없어 이 파일이 띄운다(e2e/fixtures/import-worker.ts).
// - 메일: 기관 SMTP를 로컬 수신기(Mailpit, infra/dev/compose.sso-mail.yml)로 설정 API로 켠다. 수신기는 다른 worktree와 같이 쓸 수 있어 비우지 않고
//   받는 사람 · 제목(요청 번호 · 문서 번호) · since로 좁힌다(e2e/fixtures/mailpit.ts).
// - 시험 전용 Admin(t307adm)은 등록 API로 만든다(높은 역할 → 기관 담당자 town이 확인 API로 적용). 파일 시작 · 끝에 DB를 시드 TEMPLATE으로(resetScenarioBeforeAll).
import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { expect, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { findMail, readMail, waitForMail, type MailSummary } from '../fixtures/mailpit';
import { apiLoginAs, auditItems, makeUser, MAIL_FROM, mailToMailpit, seedMail, setAuthMode } from '../fixtures/p4-307-data';
import { APPROVER, pageAs, requestDict, type Doc, type Step } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { testPassword } from '../fixtures/dict-data';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1600, height: 1000 } });

let worker: ChildProcess | null = null;
const pages: Page[] = [];
// afterAll은 등록 순서대로 — worker를 끈 뒤 DB 복원(resetScenarioBeforeAll의 afterAll)
test.afterAll('worker 끄기', async () => {
  stopImportWorker(worker);
  worker = null;
});
resetScenarioBeforeAll();

let admin: APIRequestContext;
let BASE = '';
test.beforeAll('준비 — worker · tadm API · 메일 켜기', async ({ baseURL }) => {
  test.setTimeout(240_000);
  BASE = baseURL!;
  worker = await startImportWorker();
  admin = await apiLoginAs(BASE, 'tadm');
  await mailToMailpit(admin);
  // F-1438: 메일 길(worker 깨우기 채널 · pg-boss · SMTP)이 준비됐는지 — 테스트 발송(받는 사람 = tadm, 업무 상태를 바꾸지 않음)이
  // Mailpit에 닿을 때까지 기다린다(worker 시작 직후 깨우기를 놓치면 1분 cron 안전망으로 밀려 첫 메일 시험의 30초를 넘긴다).
  const warmSince = new Date(Date.now() - 2_000);
  const t = await admin.post('/api/v1/org/mail/test', { headers: { 'idempotency-key': randomUUID() } });
  expect(t.status(), `테스트 발송 ${await t.text()}`).toBe(202);
  await waitForMail({ to: seedMail('tadm'), since: warmSince }, { timeoutMs: 90_000 });
});
test.afterAll(async () => {
  await admin?.dispose();
});
test.afterEach(async () => {
  for (const p of pages.splice(0)) await p.context().close();
});

const LIVE = { timeout: 30_000 };
/** 이 시험이 기다리는 메일 — 받는 사람 · 제목 조각 · since(30초 — worker 전달 + SMTP) */
const mailTo = (id: string, subject: string, since: Date) => waitForMail({ to: seedMail(id), subject, since }, { timeoutMs: 30_000 });
/** 그 제목 조각 메일의 받는 사람(시드 계정 id) 전부 */
async function recipientsOf(subject: string, since: Date): Promise<string[]> {
  const list = await findMail({ subject, since });
  return [...new Set(list.flatMap((m: MailSummary) => m.to).map((a) => a.replace(/@test\.localhost$/i, '')))].sort();
}
/** 사전 신청 DA 차례 결재자 전원(시드 — approvals-g6b10.spec.ts 255줄: appr.da 기관 전체 · 결재 가능한 tda · tda2 · tmulti, tdatmp는 임시 비밀번호라 없음) */
const DA_TURN = [APPROVER.da, 'tda2', 'tmulti'] as const;
/** 다음 차례 결재자 전원 — 최종 승인 = 기관 담당자 town · town2(위 N-07의 확인 요청 받는 사람과 같다). 업무 검토 단계가 오면 표에 없어 실패한다 */
const NEXT_TURN: Readonly<Record<string, readonly string[]>> = { final: [APPROVER.final, 'town2'] };
/** 결재 단계 대기 문구(packages/domain notify.ts STEP_WAIT — 목업 app.js 229 · approvals.html 913 · 918) */
const STEP_WAIT: Readonly<Record<string, string>> = { da: 'DA 승인', biz: '업무 검토', final: '최종 승인' };
/**
 * 제외 집합 — 시험 시작 전 이미 받은 메일 ID(pre) + 앞 사건에서 정확히 검증을 마친 메일 ID(ids). 사건마다 기준점을 새로 찍지 않는다(TP4307-R101):
 * 앞 사건 검증 뒤 늦게 도착한 잘못된 메일(예: 신청 직후 최종 결재자 town에게 간 것)은 제외 집합 밖이라 다음 사건 검사에서 잡힌다.
 */
interface MailSeen { pre: ReadonlySet<string>; ids: Set<string>; at: Date }
async function mailStart(): Promise<MailSeen> {
  const at = new Date(Date.now() - 2_000);
  const pre = new Set((await findMail({})).map((m) => m.id));
  return { pre, ids: new Set(pre), at };
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** 그 문서의 메일(제목이 ‘{문서 번호} ’ · ‘{문서 번호}.’로 시작) 가운데 시험 시작 뒤 도착하고 제외 집합 밖인 것 전부 */
const docMails = async (docId: string, at: Date, skip: ReadonlySet<string>) => (await findMail({ subject: docId, since: at }))
  .filter((m) => !skip.has(m.id) && (m.subject.startsWith(`${docId} `) || m.subject.startsWith(`${docId}.`)));
/** 받는 사람(시드 계정 id) | 제목 — 한 통에 받는 사람이 여럿이면 쌍도 여럿 */
const mailPairs = (list: MailSummary[]) => list.flatMap((m) => m.to.map((a) => `${a.replace(/@test\.localhost$/i, '')} | ${m.subject}`)).sort();
const wantPairs = (want: ReadonlyArray<readonly [string, string]>) => want.map(([id, s]) => `${id} | ${s}`).sort();
/**
 * 한 사건의 메일 — 제외 집합 밖의 그 문서 메일 전부. 기대(받는 사람 → 제목 전체)가 모두 올 때까지 폴링(30초)한 뒤, 3초 동안 새 도착이 없을 때까지
 * 안정 구간을 두고(최대 15초) 도착분 전체(받는 사람 · 제목 쌍)가 기대와 정확히 같은지 단언한다 — 잘못된 사람에게 간 것 · 빠진 것 · 다른 제목 ·
 * 앞 사건 뒤 늦게 온 것 모두 실패. 통과하면 이 사건 메일 ID만 제외 집합에 넣는다.
 */
async function eventMails(docId: string, seen: MailSeen, want: ReadonlyArray<readonly [string, string]>, what: string): Promise<MailSummary[]> {
  const mine = () => docMails(docId, seen.at, seen.ids);
  const expected = wantPairs(want);
  const until = Date.now() + 30_000;
  let got = await mine();
  while (!expected.every((e) => mailPairs(got).includes(e)) && Date.now() < until) {
    await sleep(500);
    got = await mine();
  }
  // 안정 구간 — 마지막 조회 뒤 3초 동안 새 도착이 없음을 확인해야 통과. 확인하지 못한 채 제한 시간(15초)에 닿으면 실패(TP4307-R202).
  // 확인한 조회가 끝난 시각까지 제한 안이어야 한다 — 조회가 늦게 끝나 15초를 넘기면 그 확인은 세지 않는다(F-1437)
  const SETTLE_MS = 15_000;
  const settleFrom = Date.now();
  let stable = false;
  let stableAt = -1;
  while (!stable && Date.now() - settleFrom < SETTLE_MS) {
    await sleep(3_000);
    const again = await mine();
    const doneAt = Date.now() - settleFrom;
    stable = doneAt <= SETTLE_MS && again.length === got.length && again.every((m) => got.some((g) => g.id === m.id));
    if (stable) stableAt = doneAt;
    got = again;
  }
  expect(stable, `${what} 뒤 메일이 15초 안에 멈추지 않음(3초 동안 새 도착 없음을 확인하지 못함)`).toBe(true);
  expect(stableAt, `${what} 안정 구간을 확인한 조회가 끝난 시각(ms) ≤ 15초`).toBeLessThanOrEqual(SETTLE_MS);
  expect(mailPairs(got), `${what} 뒤 메일(받는 사람 | 제목) 전체`).toEqual(expected);
  for (const m of got) seen.ids.add(m.id);
  return got;
}
async function as(browser: Browser, id: string, path = '/'): Promise<Page> {
  const p = await pageAs(browser, BASE, id);
  pages.push(p);
  await p.goto(path);
  await expect(p.getByRole('banner')).toBeVisible();
  return p;
}

test.describe('관리자 비상 로그인 — 감사 · 공지', () => {
  test('[BH-login-027] SSO만 모드에서 Admin 비상 로그인 — 감사 ‘관리자 비상 로그인’(사유 · 결과 ok) + 다른 Admin 화면에 공지 ‘관리자 비상 로그인 — 시험 Admin’(새로고침 없이 · 감사 화면 링크) · 본인에게는 없음', async ({ browser }) => {
    test.setTimeout(180_000);
    const why = `SSO 서버 응답 없음 ${Date.now()}`;
    // 받는 Admin(시험 전용) — 등록 → 기관 담당자 확인 → 비밀번호. ID · 비밀번호 모드에서 먼저 로그인해 화면을 열어 둔다(방식을 바꿔도 열린 세션은 그대로)
    await makeUser(BASE, admin, { id: 't307adm', name: '시험 Admin2', roles: ['admin'], systems: ['전체'] }, { confirmBy: 'town', setPassword: true });
    const recv = await as(browser, 't307adm');
    const bell = recv.locator('#btn-bell');
    const before = Number(((await bell.getAttribute('aria-label')) ?? '').replace(/\D/g, '') || '0');
    try {
      await setAuthMode(admin, 'sso');
      // 비상 로그인(화면) — 사유 · ID · 비밀번호
      const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
      const bg = await ctx.newPage();
      pages.push(bg);
      await bg.goto('/login');
      await bg.getByRole('button', { name: 'SSO 장애 · 관리자 비상 로그인' }).click();
      const fill = (label: string, v: string) => bg.getByLabel(label, { exact: true }).evaluate((i: HTMLInputElement, x) => {
        i.value = x;
        i.dispatchEvent(new Event('input', { bubbles: true }));
      }, v);
      await fill('비상 로그인 사유 *', why);
      await fill('ID', 'tadm');
      await fill('비밀번호', testPassword());
      const [res] = await Promise.all([
        bg.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/auth/break-glass'),
        bg.getByRole('button', { name: '로그인', exact: true }).click(),
      ]);
      expect(res.status()).toBe(200);
      await bg.waitForURL((u) => !u.pathname.startsWith('/login'));

      // 감사 — 행위자 tadm · 사유 · 결과 ok(받는 Admin의 감사 화면 API로 읽는다)
      const recvApi = recv.context().request;
      const hit = (await (async () => {
        const r = await recvApi.get('/api/v1/audit/events?limit=100');
        expect(r.status()).toBe(200);
        return ((await r.json()) as { items: Array<Record<string, unknown>> }).items;
      })()).find((x) => x.act === '관리자 비상 로그인' && x.why === why);
      expect(hit, `감사 ‘관리자 비상 로그인’(사유 ${why})`).toBeTruthy();
      expect(String(hit!.target)).toContain('tadm');
      expect(hit!.result).toBe('ok');

      // 공지 — 받는 Admin 화면에 새로고침 없이(SSE): 종 숫자 + 패널 ‘공지’ 칩의 항목(제목 · 사유) → 누르면 감사 화면
      await expect(bell).toHaveAttribute('aria-label', `알림 ${before + 1}건`, LIVE);
      await bell.click();
      const panel = recv.getByRole('dialog', { name: '알림', exact: true });
      await expect(panel).toBeVisible();
      await panel.getByRole('button', { name: '공지', exact: true }).click();
      const row = panel.locator('.ni').filter({ hasText: '관리자 비상 로그인 — 시험 Admin' });
      await expect(row).toHaveCount(1);
      await expect(row.locator('.m')).toContainText(why);
      await row.click();
      await expect(recv).toHaveURL((u) => u.pathname === '/audit');

      // 본인(tadm)에게는 공지가 가지 않는다
      const mine = await admin.get('/api/v1/notifications?limit=100');
      expect(mine.status()).toBe(200);
      expect(JSON.stringify(await mine.json())).not.toContain('관리자 비상 로그인 — 시험 Admin');
    } finally {
      await setAuthMode(admin, 'local');
    }
  });
});

test.describe('메일 수신 확인', () => {
  test('[N-07] 관리 변경 확인 요청(높은 역할 부여) — 기관 담당자 두 사람(town · town2)에게 확인 요청 메일(발신 주소 · 제목 = 요청 번호 · 본문) · 신청자에게는 없음', async () => {
    test.setTimeout(120_000);
    const since = new Date(Date.now() - 2_000);
    const made = await makeUser(BASE, admin, { id: 't307req', name: '시험 확인요청 대상', roles: ['admin'], systems: ['전체'] });
    expect(made.adminRequest?.no, '확인 요청이 생김').toMatch(/^AR-/);
    const no = made.adminRequest!.no;
    const m = await mailTo('town', `${no} 확인 요청`, since);
    await mailTo('town2', `${no} 확인 요청`, since);
    const body = await readMail(m.id);
    expect(body.from).toBe(MAIL_FROM);
    expect(body.subject).toMatch(new RegExp(`^${no} 확인 요청 — .+`));
    expect(body.text).toContain(body.subject);
    expect(body.text).toContain('NeoDB에서 확인하세요');
    // 받는 사람은 확인할 수 있는 기관 담당자만 — 신청자(tadm) · 대상 · 그 밖 계정 없음(전달이 끝날 시간을 둔 뒤 다시 센다)
    await new Promise((r) => setTimeout(r, 3_000));
    expect(await recipientsOf(no, since)).toEqual(['town', 'town2']);
  });

  test('결재선 메일 — 신청하면 지금 차례 결재자(DA)에게 · 승인하면 다음 차례 결재자에게 · 반려하면 신청자와 앞 단계 결재자에게, 결재선 밖에는 없음', async () => {
    test.setTimeout(180_000);
    // 제외 집합은 시험 시작 전 메일 + 검증을 마친 메일 ID뿐 — 사건마다 기준점을 새로 찍지 않는다(TP4307-03 · R101). 제목(정확히) · 받는 사람 전체 집합을 단언
    const seen = await mailStart();
    const doc: Doc = await requestDict(BASE, '메일 시험 신청 307', [{ key: 'k', kind: 'word', op: 'add', name: '메일시험삼공칠', abbr: 'ML307', after: { eng: 'Mail Test' } }], 'none', 'tmod');
    expect(doc.step).toBe('da');
    // 1) 신청 → 지금 차례 DA 결재자 전원(tda · tda2 · tmulti)에게만 ‘결재 요청’(제목 = 목업 app.js 229 꼴)
    const want1 = DA_TURN.map((id) => [id, `${doc.id} 사전 신청 — DA 승인 차례`] as const);
    const e1 = await eventMails(doc.id, seen, want1, '신청');
    const b1 = await readMail(e1[0].id);
    expect(b1.from).toBe(MAIL_FROM);
    expect(b1.text).toContain(b1.subject);
    // 2) DA 승인 → 다음 차례 결재자
    const tda = await apiLoginAs(BASE, APPROVER.da);
    let next: Doc;
    try {
      const r = await tda.post(`/api/v1/approvals/${doc.id}/approve`, { headers: { 'If-Match': String(doc.rev) }, data: {} });
      expect(r.status(), `DA 승인 ${await r.text()}`).toBe(200);
      next = (await r.json()) as Doc;
    } finally {
      await tda.dispose();
    }
    const nextWho = APPROVER[next.step as Step];
    expect(nextWho, `다음 단계 ${next.step}`).toBeTruthy();
    const wait = STEP_WAIT[next.step];
    expect(wait, `다음 단계 ${next.step}`).toBeTruthy();
    expect(NEXT_TURN[next.step], `다음 단계 ${next.step} 결재자 표`).toBeTruthy();
    // DA 승인 뒤 — 다음 차례 결재자 전원에게 ‘결재 요청’, 신청자(tmod)에게 승인 결과. DA(실행한 사람) · 그 밖에는 없음
    const want2 = [...(NEXT_TURN[next.step] ?? []).map((id) => [id, `${doc.id}. ${wait} 차례`] as const), ['tmod', `${doc.id} DA 승인됨. ${wait} 대기`] as const];
    await eventMails(doc.id, seen, want2, 'DA 승인');
    // 3) 다음 차례 결재자가 반려 → 신청자(tmod)와 앞 단계 결재자(tda)에게 결과 메일
    const nx = await apiLoginAs(BASE, nextWho);
    try {
      const r = await nx.post(`/api/v1/approvals/${doc.id}/reject`, { headers: { 'If-Match': String(next.rev) }, data: { why: '메일 시험 반려' } });
      expect(r.status(), `반려 ${await r.text()}`).toBe(200);
    } finally {
      await nx.dispose();
    }
    // 반려 뒤 — 신청자(tmod)와 앞 단계 결재자(tda)에게만 같은 결과 제목. 반려한 사람(실행한 사람) · 결재선 밖에는 없음
    const subj = `${doc.id} 반려됨. 보완 필요`;
    const want3 = [['tmod', subj], [APPROVER.da, subj]] as const;
    await eventMails(doc.id, seen, want3, '반려');
    // 세 사건 전체 — 시험 시작 뒤 제목 어디에든 문서 번호가 든 메일 전부(‘Re: {문서 번호} …’ 같은 접두어 포함 · 시작 전 메일만 제외)가
    // 세 사건 기대의 합과 정확히 같다(어느 사건 뒤 늦게 온 것 · 다른 제목 꼴로 잘못 간 것도 실패 — TP4307-R201)
    const all = mailPairs((await findMail({ subject: doc.id, since: seen.at })).filter((m) => !seen.pre.has(m.id)));
    expect(all, '세 사건 전체 메일(받는 사람 | 제목)').toEqual(wantPairs([...want1, ...want2, ...want3]));
    // 금지 수신자 — 결재선 밖(tadm · tview · taud · tmodin)에는 한 통도 없고, 최종 결재자 town은 ‘최종 승인 차례’ 한 통뿐(신청 · 반려 메일 없음)
    const who = all.map((p) => p.split(' | ')[0]);
    for (const out of ['tadm', 'tview', 'taud', 'tmodin']) expect(who, `결재선 밖 ${out}`).not.toContain(out);
    expect(all.filter((p) => p.startsWith(`${APPROVER.final} | `)), `최종 결재자 ${APPROVER.final}`).toEqual(wantPairs(want2.filter(([id]) => id === APPROVER.final)));
  });
});
