// T-P4-G6S6 — 알림(v1.1) · 후보 승인 E2E(MD-27 · MD-43 — 단위 · 통합 시험만 있던 행, F-1274 · P4 G6 1회차).
// 기대 근거: docs/spec/da-feature-spec/30-metadata-design.md 139줄(MD-27 — 앱 내 알림: 대기함 배지 · 참조 · 후보 · 재검토, 메일은 결재선 담당자에게만)
//   · 158줄(MD-43 — DA가 후보 큐에서 확인 → 승인하면 MD-01/04 신청으로 전환되어 같은 결재 경로 → 승인 후 모델에 ‘재검토 가능’ 알림)
//   + 목업 candidates.html(칩 · 상태 배지 ‘신청 전환’ · ‘등록 완료’) · app.js 2593줄(알림 종류 — 결재 요청 · 내 신청 결과 · 후보).
// - 결재선 메일(받는 사람 집합 · 제목)은 p4-307-notice-mail.spec.ts ‘결재선 메일’ 시험이 Mailpit으로 본다 — 여기서는 앱 안 알림(알림 센터 · 대기함 배지)과 받는 사람 범위를 본다.
// - 실제 브라우저 · 실제 API · worker · DB. 자료는 API · 화면으로만(DB 직접 쓰기 없음). 파일 시작에 DB를 시드 TEMPLATE으로 되돌린다.
import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { expect, type APIRequestContext, type BrowserContext, type Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { mkArea, mkSystem } from '../fixtures/area-admin-data';
import { startImportWorker, stopImportWorkerAndWait } from '../fixtures/import-worker';
import { mailpitUrl, waitForMail } from '../fixtures/mailpit';
import { mailToMailpit, seedMail } from '../fixtures/p4-307-data';
import { apiLogin, gotoIdle, ok, pageAs, requestDict, toastWith, type Doc } from '../fixtures/p3cov-data';
import pg from 'pg';
import { databaseUrl, resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial', timeout: 180_000 });

let worker: ChildProcess | null = null;
const ctxs = new Map<string, APIRequestContext>();
/** 시험 안에서 연 컨텍스트 — 만든 직후 등록하고 그 시험이 끝나면 닫는다(G6 P6 붕괴: 파일 끝까지 쌓이면 렌더러 · 작업 프로세스가 죽는다. 로그인 실패 때도 닫힘) */
const testCtxs: BrowserContext[] = [];
const track = (c: BrowserContext): void => void testCtxs.push(c);
test.afterEach('시험에서 연 컨텍스트 닫기', async () => {
  for (const c of testCtxs.splice(0)) await c.close().catch(() => undefined);
});
let base = '';
const as = async (id: string): Promise<APIRequestContext> => {
  if (!ctxs.has(id)) ctxs.set(id, await apiLogin(base, id));
  return ctxs.get(id)!;
};
test.afterAll('worker · 세션 정리', async () => {
  for (const c of ctxs.values()) await c.dispose().catch(() => undefined);
  ctxs.clear();
  // 다음 파일의 DB 되돌리기 전에 worker가 정말 끝났는지 기다린다(TP4G6S6-07 — 시나리오 정리 계약)
  await stopImportWorkerAndWait(worker);
  worker = null;
});
resetScenarioBeforeAll();
test.beforeAll('worker', async ({ baseURL }) => {
  test.setTimeout(180_000);
  base = baseURL!;
  worker = await startImportWorker();
  // MD-27 결과 · 회수 메일(결재선 담당자에게만)을 Mailpit으로 본다 — p4-307-notice-mail.spec.ts와 같은 설정
  await mailToMailpit(await as('tadm'));
});

interface Notice {
  title: string;
  href: string;
  kind?: string;
}
async function notices(id: string): Promise<Notice[]> {
  return (await ok<{ items: Notice[] }>(await (await as(id)).get('/api/v1/notifications'), `${id} 알림`)).items;
}
/** 그 사람이 받은, 문서 번호가 든 알림 제목들 */
async function titlesOf(id: string, docId: string): Promise<string[]> {
  return (await notices(id)).filter((n) => n.title.includes(docId)).map((n) => n.title).sort();
}
async function eventually<T>(read: () => Promise<T>, good: (v: T) => boolean, what: string, ms = 30_000): Promise<T> {
  const end = Date.now() + ms;
  let v = await read();
  while (!good(v) && Date.now() < end) {
    await new Promise((r) => setTimeout(r, 500));
    v = await read();
  }
  expect(good(v), `${what} — 마지막 값 ${JSON.stringify(v)}`).toBe(true);
  return v;
}
async function approve(id: string, docId: string, why = 'G6S6 시험 승인'): Promise<Doc> {
  const c = await as(id);
  const cur = await ok<Doc>(await c.get(`/api/v1/approvals/${docId}`), `${docId} 조회`);
  return ok<Doc>(await c.post(`/api/v1/approvals/${docId}/approve`, { headers: { 'If-Match': String(cur.rev) }, data: { why }, timeout: 120_000 }), `${docId} ${cur.step} 승인(${id})`);
}

/** 사전 신청 DA 차례 결재자 전원(시드 — appr.da 기관 전체: tda · tda2 · tmulti, 임시 비밀번호 tdatmp 제외) · 최종 승인 차례(기관 담당자 town · town2) */
const DA_TURN = ['tda', 'tda2', 'tmulti'];
const FINAL_TURN = ['town', 'town2'];
/** 결재선 밖 — 결재 알림을 받지 않는다 */
const OUTSIDE = ['tadm', 'tview', 'taud', 'tmodin', 'tbiz'];
/** 참조자(결재권 없음 — 결재선 밖이므로 결재 중 알림 · 메일은 없다) */
const CC_ID = 'tview';
const DOC_TITLE = 'G6S6 알림 시험';
interface MailRow { toUser: string; toAddr: string; subject: string; status: string }
/**
 * 그 결재 사건의 보낼 줄(notify.mails) 전체 — 제목이 아니라 업무 키로 모은다(TP4G6S9-03): 결재선 메일 biz_key = domain mailBizKey('appr.line', outbox 업무 키, 받는 사람)
 * = `mail:appr.line:appr:{문서}:{rev}:notify:{받는 사람}`(approvals.service putOutbox · worker queueMails). 같은 사건이면 제목이 달라도 모두 잡힌다.
 * 이 worktree 시나리오 DB에서 SELECT만(쓰기 없음, p4-204-mypage mailRowsOf와 같은 방식). LIKE 대신 앞부분 비교(문서 번호의 _ · %를 와일드카드로 읽지 않게).
 */
async function mailRowsOfEvent(docId: string, rev: number): Promise<MailRow[]> {
  const prefix = `mail:appr.line:appr:${docId}:${rev}:notify:`;
  const c = new pg.Client({ connectionString: databaseUrl() });
  await c.connect();
  try {
    return (
      await c.query<MailRow>(
        `select to_user as "toUser", to_addr as "toAddr", subject, status from notify.mails where topic = 'appr.line' and left(biz_key, char_length($1)) = $1 order by id`,
        [prefix],
      )
    ).rows;
  } finally {
    await c.end();
  }
}
/**
 * 그 결재 사건(문서 · rev) 메일의 받는 사람 전체 — 발송 작업이 모두 끝난 뒤(TP4G6S9-03 · MD-27 · D-094 §6):
 * 그 사건의 보낼 줄이 모두 보냄 · 실패로 확정되고(queued 없음 — 한 사건의 줄은 worker 한 트랜잭션에 함께 들어간다) 실패 줄이 없으며,
 * 보낸 줄의 사용자 집합과 Mailpit에 도착한 메일의 To · Cc · Bcc 주소 집합이 각각 기대값과 일치해야 한다.
 */
async function expectEventMail(docId: string, rev: number, since: Date, expectedUsers: string[]): Promise<void> {
  const what = `${docId} rev ${rev} 결재선 메일`;
  const rows = await eventually(() => mailRowsOfEvent(docId, rev), (rs) => rs.length > 0 && rs.every((r) => r.status === 'sent' || r.status === 'failed'), `${what} 발송 처리 끝`, 120_000);
  expect(rows.filter((r) => r.status !== 'sent'), `${what} — 실패한 보낼 줄 없음`).toEqual([]);
  expect(new Set(rows.map((r) => r.toUser)), `${what} 발송 대상`).toEqual(new Set(expectedUsers));
  const addresses = new Set<string>();
  for (const r of rows) {
    const mail = await waitForMail({ to: r.toAddr, subject: r.subject, since }, { timeoutMs: 30_000 });
    const response = await fetch(`${mailpitUrl()}/api/v1/message/${encodeURIComponent(mail.id)}`, { signal: AbortSignal.timeout(10_000) });
    expect(response.ok, `${what} Mailpit 상세 조회 (${response.status})`).toBe(true);
    const detail: Record<'To' | 'Cc' | 'Bcc', { Address: string }[] | null> = await response.json();
    for (const recipient of [...(detail.To ?? []), ...(detail.Cc ?? []), ...(detail.Bcc ?? [])]) addresses.add(recipient.Address);
  }
  expect(addresses, `${what} Mailpit To · Cc · Bcc`).toEqual(new Set(expectedUsers.map(seedMail)));
}

let doc: Doc;
test('[MD-27] 앱 알림 — 신청하면 지금 차례 결재자 전원에게 ‘결재 요청’(알림 센터 · 결재함 대기 배지), 신청자 · 결재선 밖에는 없음', async ({ browser }) => {
  // 참조자 CC_ID — 결재 중에는 알림이 없고, 끝나면 ‘참조’(아래 최종 승인 시험)
  doc = await ok<Doc>(
    await (await as('tmod')).post('/api/v1/approvals', {
      headers: { 'Idempotency-Key': randomUUID() },
      data: { type: 'dict', basket: `G6S9-${randomUUID()}`, title: DOC_TITLE, why: 'G6S6 알림 시험', cc: [CC_ID], items: [{ key: 'k', kind: 'word', op: 'add', name: '알림시험육', abbr: 'NTG6S', after: { eng: 'Notice Test' } }] },
      timeout: 120_000,
    }),
    '신청(참조자 포함)',
  );
  expect(doc.step).toBe('da');
  const want = `${doc.id} 사전 신청 — DA 승인 차례`;
  for (const id of DA_TURN) await eventually(() => titlesOf(id, doc.id), (t) => t.includes(want), `${id} 결재 요청 알림`);
  expect(await titlesOf('tmod', doc.id), '신청자에게 결재 요청 알림 없음').toEqual([]);
  for (const id of [...FINAL_TURN, ...OUTSIDE]) expect(await titlesOf(id, doc.id), `${id} — 아직 차례가 아니거나 결재선 밖`).toEqual([]);

  // 화면 — 결재자(tda2): 결재함 대기 배지 · 알림 센터 ‘결재’ 칩에 그 요청, 누르면 그 문서
  const p = await pageAs(browser, base, 'tda2', track);
  await gotoIdle(p, '/');
  const pend = ((await ok<{ items: unknown[] }>(await (await as('tda2')).get('/api/v1/approvals?box=queue&limit=200'), 'tda2 대기함')).items).length;
  expect(pend, 'tda2 대기함').toBeGreaterThan(0);
  await expect(p.getByRole('navigation', { name: '주 메뉴' }).getByRole('link', { name: /결재함/ })).toContainText(String(pend));
  await p.locator('#btn-bell').click();
  const bell = p.getByRole('dialog', { name: '알림', exact: true });
  await bell.locator('.nf .chip').filter({ hasText: /^결재$/ }).click();
  const n = bell.locator('.ni').filter({ hasText: want });
  await expect(n).toBeVisible({ timeout: 20_000 });
  await n.click();
  await expect(p).toHaveURL((u) => u.pathname === '/approvals' && u.searchParams.get('doc') === doc.id);
});

test('[MD-27] 앱 알림 — 승인하면 다음 차례 결재자에게 요청 · 신청자에게 결과(알림 센터), 승인한 사람 · 결재선 밖에는 없음', async ({ browser }) => {
  const next = await approve('tda', doc.id);
  expect(next.step).toBe('final');
  for (const id of FINAL_TURN) await eventually(() => titlesOf(id, doc.id), (t) => t.includes(`${doc.id}. 최종 승인 차례`), `${id} 최종 승인 차례 알림`);
  const res = `${doc.id} DA 승인됨. 최종 승인 대기`;
  await eventually(() => titlesOf('tmod', doc.id), (t) => t.includes(res), '신청자 결과 알림');
  for (const id of OUTSIDE) expect(await titlesOf(id, doc.id), `${id} — 결재선 밖`).toEqual([]);
  // 화면 — 신청자(tmod) 알림 센터에 결과
  const p = await pageAs(browser, base, 'tmod', track);
  await gotoIdle(p, '/');
  await p.locator('#btn-bell').click();
  const bell = p.getByRole('dialog', { name: '알림', exact: true });
  await expect(bell.locator('.ni').filter({ hasText: res })).toBeVisible({ timeout: 20_000 });
});

test('[MD-27] 최종 승인(반영) — 신청자에게 결과 · 참조자에게 참조(앱), 결과 메일은 신청자와 앞 단계 결재자에게만(30-metadata-design.md 139줄)', async () => {
  const since = new Date(Date.now() - 2_000);
  const done = await approve('town', doc.id);
  expect(done.step).toBe('done');
  const res = `${doc.id} 반영됨 — 반영 1`;
  // 앱 — 신청자 결과(res) · 참조자 참조(cc). 앞 단계 결재자(tda) · 승인한 사람(town)에게는 앱 알림이 더 생기지 않는다
  await eventually(() => titlesOf('tmod', doc.id), (t) => t.includes(res), '신청자 반영 결과 알림');
  const cc = `참조: ${doc.id} ${DOC_TITLE}`;
  await eventually(() => titlesOf(CC_ID, doc.id), (t) => t.includes(cc), '참조자 참조 알림');
  expect(await titlesOf(CC_ID, doc.id), '참조자 — 끝난 뒤 참조 한 건뿐').toEqual([cc]);
  expect(await titlesOf('tda', doc.id), '앞 단계 결재자 — 앱 알림은 결재 요청뿐').toEqual([`${doc.id} 사전 신청 — DA 승인 차례`]);
  expect((await titlesOf('town', doc.id)).filter((t) => !t.endsWith('최종 승인 차례')), '승인한 사람 — 결과 알림 없음').toEqual([]);
  for (const id of OUTSIDE.filter((x) => x !== CC_ID)) expect(await titlesOf(id, doc.id), `${id} — 결재선 밖`).toEqual([]);
  // 메일 — 결과는 신청자(tmod)와 앞 단계 결재자(tda)에게만. 승인한 사람 · 참조자 · 결재선 밖에는 없음
  await expectEventMail(doc.id, done.rev, since, ['tda', 'tmod']);
});

test('[MD-27] 회수 — 회수 메일은 앞 단계 결재자에게(신청자 본인이 회수 — 본인에게는 없음), 앱 결과 알림 없음 · 다음 차례 결재자 · 결재선 밖 없음', async () => {
  const d0 = await requestDict(base, 'G6S9 회수 시험', [{ key: 'k', kind: 'word', op: 'add', name: '회수시험구', abbr: 'WDG6S', after: { eng: 'Withdraw Test' } } as never], 'none', 'tmod');
  const d1 = await approve('tda', d0.id);
  expect(d1.step).toBe('final');
  await eventually(() => titlesOf('tmod', d0.id), (t) => t.includes(`${d0.id} DA 승인됨. 최종 승인 대기`), '신청자 DA 승인 결과');
  const since = new Date(Date.now() - 2_000);
  const before = await titlesOf('tmod', d0.id);
  const c = await as('tmod');
  const cur = await ok<Doc>(await c.get(`/api/v1/approvals/${d0.id}`), `${d0.id} 조회`);
  const w = await ok<Doc>(await c.post(`/api/v1/approvals/${d0.id}/withdraw`, { headers: { 'If-Match': String(cur.rev) }, data: { why: 'G6S9 회수 시험' } }), '회수');
  expect(w.step).toBe('withdrawn');
  await expectEventMail(d0.id, w.rev, since, ['tda']);
  // 앱 — 회수는 알림 없음(목업과 같음): 신청자 알림은 그대로, 다음 차례였던 최종 결재자 · 결재선 밖에도 새 알림 없음
  expect(await titlesOf('tmod', d0.id)).toEqual(before);
  for (const id of [...FINAL_TURN, ...OUTSIDE]) expect((await titlesOf(id, d0.id)).filter((t) => !t.endsWith('최종 승인 차례')), `${id} — 회수 알림 없음`).toEqual([]);
});

/* ───────────── MD-43 후보 승인 ───────────── */

let area = '';
let candId = '';
let areaName = '';
let candDoc = '';
const CAND = '후보승인육';
test('[MD-43] DA가 후보 큐에서 승인(단어 신청으로 전환) → 같은 결재 경로(DA · 최종) → 반영되면 후보 ‘등록 완료’ · 요청자에게 전환 알림', async ({ browser }) => {
  const adm = await as('tadm');
  if ((await adm.get('/api/v1/systems/ERP')).status() !== 200) await mkSystem(adm, { code: 'ERP', name: '통합ERP', dbms: 'Oracle', ver: '19c', schema: 'ERP' });
  areaName = `후보영역${Date.now().toString(36)}`;
  area = await mkArea(adm, 'ERP', { name: areaName, owner: 'tmod' });
  // 모델러(tmod)가 후보 등록(발생 위치 = 그 영역의 속성)
  const r = await ok<{ items: Array<{ candidate: { id: string } }> }>(
    await (await as('tmod')).post('/api/v1/candidates', {
      headers: { 'Idempotency-Key': randomUUID() },
      data: { items: [{ kind: 'word', name: CAND, places: [{ areaId: area, ver: 1, entId: 'e-후보', entName: '후보엔터티', attrId: 'a-후보', attrName: CAND }] }] },
    }),
    '후보 등록',
  );
  candId = r.items[0]!.candidate.id;

  // DA(tda) — 후보 큐에서 [단어 신청으로 전환] → 단어 폼 → 신청
  const p = await pageAs(browser, base, 'tda', track);
  await gotoIdle(p, `/candidates?c=${candId}`);
  await expect(p.locator('#cd-name')).toHaveText(CAND);
  await p.locator('#cd-foot').getByRole('link', { name: '단어 신청으로 전환' }).click();
  await expect(p.locator('#wd-name')).toHaveValue(CAND);
  await p.locator('#wd-abbr').fill('ZQHBS');
  await p.locator('#wd-eng').fill('ZQ candidate six');
  await p.locator('#wd-desc').fill('후보 승인 시험 단어');
  await p.locator('.rq-form:not([hidden])').getByRole('button', { name: '바구니에 담기' }).click();
  await expect(toastWith(p, /바구니에 담았습니다/)).toBeVisible();
  const [res] = await Promise.all([p.waitForResponse((x) => x.url().endsWith('/api/v1/approvals') && x.request().method() === 'POST', { timeout: 30_000 }), p.locator('#rq-go').click()]);
  expect(res.status()).toBe(201);
  const d = (await res.json()) as Doc;
  candDoc = d.id;
  // 같은 결재 경로 — 일반 사전 신청과 같이 DA 승인 차례에서 시작
  expect(d.step).toBe('da');
  await gotoIdle(p, `/candidates?c=${candId}`);
  await expect(p.locator('#cd-st')).toHaveText('신청 전환');
  // 요청자(tmod)에게 ‘신청으로 전환됐습니다’ 알림(목업 app.js 2599줄 n3)
  await eventually(() => notices('tmod'), (ns) => ns.some((n) => n.title === `후보 '${CAND}'가 단어 신청으로 전환됐습니다`), '요청자 전환 알림');

  // 결재 — DA(신청자 tda가 아닌 tda2) → 최종(town) → 반영
  expect((await approve('tda2', d.id)).step).toBe('final');
  expect((await approve('town', d.id)).step).toBe('done');
  await eventually(async () => (await ok<{ state: string }>(await (await as('tda')).get(`/api/v1/candidates/${candId}`), '후보')).state, (s) => s === 'done', '후보 등록 완료');
  await gotoIdle(p, `/candidates?c=${candId}`);
  await expect(p.locator('#cd-st')).toHaveText('등록 완료');
  // 사전에 반영된 단어
  const found = await ok<{ items: Array<{ name: string; kind: string }> }>(await (await as('tda')).get(`/api/v1/dictionary/search?q=${encodeURIComponent(CAND)}`), '사전 검색');
  expect(found.items.some((x) => x.name === CAND && x.kind === 'word'), '사전에 반영').toBe(true);
});

test('[MD-43] 반영 뒤 후보가 나온 업무 영역의 모델러에게 ‘재검토 가능’ 알림(rev) — 결재 문서를 열람할 수 없으면 문서 번호 · 상태 없이 ‘후보였던 n건이 표준이 됐습니다. {영역} 재검토 가능’ → 표준 맞추기', async ({ browser }) => {
  expect(area && candId && candDoc, 'MD-43 앞 시험(후보 승인 · 반영)이 먼저 돌아야 한다').toBeTruthy();
  const docId = candDoc;
  // tmod는 그 결재 문서(신청자 tda · 결재선 tda2 · town)를 열람할 수 없다 — 문서 번호 · 결재 상태 없는 문구(설계 §13.2 · TP4G6S9-01, 목업 model.html 2783줄 토스트)
  const want = `후보였던 1건이 표준이 됐습니다. ${areaName} 재검토 가능`;
  const ns = await eventually(() => notices('tmod'), (xs) => xs.some((n) => n.title === want), '영역 모델러 재검토 알림');
  const n = ns.find((x) => x.title === want)!;
  expect(n.href).toBe(`/standardize?area=${encodeURIComponent(area)}`);
  expect((await notices('tmod')).filter((x) => x.title.includes(docId) && x.title.endsWith('재검토 가능')), '열람 불가 문서의 번호가 든 재검토 알림 없음').toEqual([]);
  // 영역을 편집할 수 없는 사람(DA · 기관 담당 · 조회 · 감사 · 관리자)에게는 없다
  for (const id of ['tda', 'tda2', 'town', 'tview', 'taud', 'tadm']) expect((await notices(id)).filter((x) => x.title.endsWith('재검토 가능')).map((x) => x.title), `${id} — 재검토 알림 없음`).not.toContain(want);
  // 화면 — 알림 센터에 보이고 누르면 그 영역 표준 맞추기
  const p = await pageAs(browser, base, 'tmod', track);
  await gotoIdle(p, '/');
  await p.locator('#btn-bell').click();
  const bell = p.getByRole('dialog', { name: '알림', exact: true });
  const item = bell.locator('.ni').filter({ hasText: want });
  await expect(item).toBeVisible({ timeout: 20_000 });
  await item.click();
  await expect(p).toHaveURL((u) => u.pathname === '/standardize' && u.searchParams.get('area') === area);
});
